// Extension system "fleet": hired divers and unmanned vehicles that do what the player does.
// Salvage hands recover finds through the salvage system (fanning the same sand, lifting the
// same things); survey vehicles chart through the chart system. They work around a station the
// player chooses, and what they bring up goes aboard. Deterministic and headless.
//
// game.json systems.fleet: { "locker"?: processing facility for raw finds,
//   "types": { id: { name, description, stat (how many the player has), work: "salvage"|"survey",
//     speed (m/s), range (m round the station), depth (m), hold?, lift?, heavy?, sonar?, asset } },
//   "tender"?: { stat, interval, facility, market } }  runs the workbench and sells for you

const round = v => Math.round(v * 100) / 100;
const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export class Fleet {
  constructor(engine, config = {}) {
    this.e = engine; this.cfg = { types: {}, ...config };
    this.agents = [];                   // { type, n, x, y, z, task, load: {}, count, leg }
    this.stations = {};                 // type -> [x, z]; a type with no station stays aboard
    this.tenderTimer = 0; this.scan = 0;
  }
  newGame() {}
  owned(type) { return Math.floor(this.e.stats.get(this.cfg.types[type].stat) || 0); }
  working(type) { return this.agents.filter(a => a.type === type); }

  // send every one of a type to work around (x, z); returns false if there are none to send
  deploy(type, x, z) {
    if (!this.cfg.types[type] || !this.owned(type)) return false;
    this.stations[type] = [Math.round(x), Math.round(z)];
    for (const a of this.working(type)) { a.task = null; a.leg = 0; }
    this.sync();
    this.e.events.emit('fleet:deployed', { type });
    return true;
  }
  // call them home: they bring what they are holding
  recall(type) {
    if (!this.stations[type]) return;
    for (const a of this.working(type)) this.unload(a);
    delete this.stations[type];
    this.agents = this.agents.filter(a => a.type !== type);
  }
  sync() {
    for (const [type, at] of Object.entries(this.stations)) {
      for (let n = this.working(type).length; n < this.owned(type); n++) {
        this.agents.push({ type, n, x: at[0] + n * 2.5, y: -1, z: at[1] + 2, task: null, load: {}, count: 0, leg: 0 });
      }
    }
  }

  // ---- work ----
  // heavy things need a machine that can lift them, or the lift bag you bought your divers
  lifts(T, needs) {
    if (!needs) return true;
    if (needs === 'deep') return !!T.heavy;
    return !!T.lift || !!this.e.flags['ability:' + needs];
  }
  // the nearest find this agent can reach that nobody else is after
  choose(a, T, items) {
    const at = this.stations[a.type], claimed = new Set(this.agents.map(b => b.task?.id).filter(Boolean)), w = this.e.world;
    let best = null, bd = Infinity;
    for (const it of items) {
      if (it.load || claimed.has(it.id) || !this.lifts(T, it.needs)) continue;
      if (Math.hypot(it.x - at[0], it.z - at[1]) > T.range || -it.y > T.depth) continue;
      if (!it.deck && -w.surfaceHeight(it.x, it.z) > T.depth) continue;
      const d = d3(a, it); if (d < bd) { bd = d; best = it; }
    }
    return best && { id: best.id, x: best.x, y: best.y, z: best.z };
  }
  // move toward a point, never through the sea floor; true when there
  go(a, p, speed, dt) {
    const dx = p.x - a.x, dy = p.y - a.y, dz = p.z - a.z, d = Math.hypot(dx, dy, dz), step = speed * dt;
    if (d <= step + 0.6) { a.x = p.x; a.y = p.y; a.z = p.z; return true; }
    a.x += dx / d * step; a.y += dy / d * step; a.z += dz / d * step;
    a.y = Math.min(-0.5, Math.max(a.y, this.e.world.surfaceHeight(a.x, a.z) + 0.5));
    return false;
  }
  unload(a) {
    const e = this.e;
    for (const [r, q] of Object.entries(a.load)) {
      const f = this.cfg.locker && e.processing.facility(this.cfg.locker);
      const takes = f && (!f.def.accepts || f.def.accepts.includes(r));
      (takes ? f.input : e.inventories.storage).add(r, q, { force: true });
      e.count('fleet:delivered', q);
    }
    if (Object.keys(a.load).length) e.events.emit('fleet:delivery', { type: a.type, load: a.load });
    a.load = {}; a.count = 0;
  }
  salvageStep(a, T, dt, items) {
    const e = this.e, salvage = e.systems.salvage, at = this.stations[a.type], home = { x: at[0], y: -1, z: at[1] };
    if (a.task?.id && !items.some(it => it.id === a.task.id)) a.task = null;     // someone else got it
    if (!a.task) {
      a.task = a.count >= (T.hold ?? 3) ? { home: true } : this.choose(a, T, items);
      if (!a.task && a.count) a.task = { home: true };
      if (!a.task) { this.go(a, home, T.speed, dt); return; }
    }
    if (a.task.home) { if (this.go(a, home, T.speed, dt)) { this.unload(a); a.task = null; } return; }
    if (!this.go(a, { x: a.task.x, y: a.task.y + 0.6, z: a.task.z }, T.speed, dt)) return;
    const it = items.find(i => i.id === a.task.id);
    if (!salvage.uncovered(it)) {                 // waft the sand off it first, as the player would
      e.world.extract({ point: [it.x, it.y, it.z], radius: 1.5, amount: 300 * dt, limit: {} });
      return;
    }
    if (salvage.take(it)) { a.load[it.resource] = (a.load[it.resource] || 0) + it.qty; a.count++; }
    a.task = null;
  }
  // mow the area round the station, one strip at a time
  surveyStep(a, T, dt) {
    const at = this.stations[a.type], R = T.range, gap = (T.sonar || 60) * 1.5, strips = Math.ceil(2 * R / gap) + 1, mine = this.owned(a.type);
    const strip = a.n + Math.floor(a.leg / 2) * mine;
    if (strip >= strips) { this.go(a, { x: at[0], y: -3, z: at[1] }, T.speed, dt); return; }
    const x = at[0] - R + strip * gap, end = (a.leg % 2 === 0) === (Math.floor(a.leg / 2) % 2 === 0) ? -R : R;
    const target = { x, y: -3, z: at[1] + end };
    const there = this.go(a, target, T.speed, dt);
    if (there) a.leg++;
    if (a.leg % 2 === 1) { a.mapT = (a.mapT || 0) - dt; if (a.mapT <= 0) { a.mapT = 1; this.e.systems.chart?.map(a.x, a.z, T.sonar || 60, 2); } }
  }
  // the support ship keeps the workbench busy and the radio open
  tender(dt) {
    const c = this.cfg.tender; if (!c || !(this.e.stats.get(c.stat) > 0)) return;
    this.tenderTimer -= dt; if (this.tenderTimer > 0) return; this.tenderTimer = c.interval ?? 20;
    const P = this.e.processing;
    for (const r of P.availableRecipesFor(c.facility)) P.enqueue(c.facility, r.id);
    P.sellList(c.market, 'all', P.researchReserve());
  }
  update(dt) {
    this.tender(dt);
    if (!Object.keys(this.stations).length) return;
    this.sync();
    const items = this.e.systems.salvage?.items() || [];
    for (const a of this.agents) {
      const T = this.cfg.types[a.type];
      if (T.work === 'survey') this.surveyStep(a, T, dt); else this.salvageStep(a, T, dt, items);
    }
  }
  status(type) {
    const list = this.working(type), T = this.cfg.types[type];
    if (!this.stations[type]) return 'aboard';
    const strips = Math.ceil(2 * T.range / ((T.sonar || 60) * 1.5)) + 1;
    if (T.work === 'survey') return list.every(a => a.n + Math.floor(a.leg / 2) * list.length >= strips) ? 'survey finished' : 'surveying';
    return list.every(a => !a.task && !a.count) ? 'nothing left within reach' : 'working';
  }

  serialize() {
    return { stations: { ...this.stations }, tender: round(this.tenderTimer), agents: this.agents.map(a => ({ type: a.type, n: a.n, x: round(a.x), y: round(a.y), z: round(a.z), task: a.task ? { ...a.task } : null, load: { ...a.load }, count: a.count, leg: a.leg })) };
  }
  restore(s) {
    if (!s) return;
    if (!Array.isArray(s.agents) || !s.stations) throw new Error('Saved fleet is damaged');
    this.stations = Object.fromEntries(Object.entries(s.stations).filter(([t]) => this.cfg.types[t]));
    this.agents = s.agents.filter(a => this.cfg.types[a.type]).map(a => ({ ...a, load: { ...a.load } }));
    this.tenderTimer = s.tender || 0;
  }
}
