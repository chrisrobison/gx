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
    this.tenderTimer = 0;
    this.strips = {};                   // type -> strips handed out since it was deployed
  }
  newGame() {}
  owned(type) { return Math.floor(this.e.stats.get(this.cfg.types[type].stat) || 0); }
  // what `automation.count()` and `{ agents }` conditions see: every unit owned, at sea or aboard
  agentCount(type) { return (type ? [type] : Object.keys(this.cfg.types)).reduce((n, t) => n + (this.cfg.types[t] ? this.owned(t) : 0), 0); }
  agentName(type) { return this.cfg.types[type]?.name; }
  working(type) { return this.agents.filter(a => a.type === type); }

  // send every one of a type to work around (x, z); returns false if there are none to send
  deploy(type, x, z) {
    if (!this.cfg.types[type] || !this.owned(type)) return false;
    this.stations[type] = [Math.round(x), Math.round(z)];
    for (const a of this.working(type)) { a.task = null; a.leg = 0; a.strip = null; }
    this.strips[type] = 0;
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
  // move toward a point, round any land in the way; true when there
  go(a, p, speed, dt) {
    const w = this.e.world, dx = p.x - a.x, dy = p.y - a.y, dz = p.z - a.z, d = Math.hypot(dx, dy, dz), step = speed * dt;
    if (d <= step + 0.6) { a.x = p.x; a.y = p.y; a.z = p.z; a.side = 0; return true; }
    const flat = Math.hypot(dx, dz), run = Math.min(step, d) * (flat / d), heading = Math.atan2(dz, dx);
    const at = turn => [a.x + Math.cos(heading + turn) * run, a.z + Math.sin(heading + turn) * run];
    const wet = ([x, z]) => w.surfaceHeight(x, z) < -1;
    let next = at(0);
    if (run > 0 && !wet(next) && wet([p.x, p.z])) {
      // keep turning the same way until past it, so it cannot dither on a headland
      a.side ||= wet(at(0.8)) ? 1 : -1;
      for (const turn of [0.4, 0.8, 1.2, 1.6, 2, 2.4, 2.8]) if (wet(next = at(turn * a.side))) break;
    }
    a.x = next[0]; a.z = next[1]; a.y += dy / d * step;
    a.y = Math.max(Math.min(a.y, -0.5), w.surfaceHeight(a.x, a.z) + 0.5);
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
      const r = e.world.extract({ point: [it.x, it.y, it.z], radius: 1.5, amount: 300 * dt, limit: {} });
      // it settles a few metres off, as when the player fans
      const lifted = r.removed[e.world.resource] || 0;
      if (lifted > 0) e.world.deposit([it.x + 4.5, it.y, it.z], { [e.world.resource]: lifted });
      return;
    }
    if (salvage.take(it)) { a.load[it.resource] = (a.load[it.resource] || 0) + it.qty; a.count++; }
    a.task = null;
  }
  // mow the area round the station, one strip at a time: each craft takes the next unswept one
  surveyStep(a, T, dt) {
    const at = this.stations[a.type], R = T.range, gap = (T.sonar || 60) * 1.5, strips = this.stripCount(T);
    if (a.strip == null) { a.strip = this.strips[a.type] || 0; this.strips[a.type] = a.strip + 1; }
    if (a.strip >= strips) { this.go(a, { x: at[0], y: -3, z: at[1] }, T.speed, dt); return; }
    // even legs cross to the start of the strip, odd legs sweep it, back and forth by turns
    const x = at[0] - R + a.strip * gap, end = (a.leg % 2 === 0) === (Math.floor(a.leg / 2) % 2 === 0) ? -R : R;
    if (this.go(a, { x, y: -3, z: at[1] + end }, T.speed, dt)) { a.leg++; if (a.leg % 2 === 0) a.strip = null; }
    if (a.leg % 2 === 1) { a.mapT = (a.mapT || 0) - dt; if (a.mapT <= 0) { a.mapT = 1; this.e.systems.chart?.map(a.x, a.z, T.sonar || 60, 2); } }
  }
  stripCount(T) { return Math.ceil(2 * T.range / ((T.sonar || 60) * 1.5)) + 1; }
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
    if (T.work === 'survey') return list.every(a => a.strip >= this.stripCount(T)) ? 'survey finished' : 'surveying';
    return list.every(a => !a.task && !a.count) ? 'nothing left within reach' : 'working';
  }

  serialize() {
    return { stations: { ...this.stations }, strips: { ...this.strips }, tender: round(this.tenderTimer), agents: this.agents.map(a => ({ type: a.type, n: a.n, x: round(a.x), y: round(a.y), z: round(a.z), task: a.task ? { ...a.task } : null, load: { ...a.load }, count: a.count, leg: a.leg, strip: a.strip ?? null, side: a.side || 0, mapT: round(a.mapT || 0) })) };
  }
  restore(s) {
    if (!s) return;
    if (!Array.isArray(s.agents) || !s.stations) throw new Error('Saved fleet is damaged');
    this.stations = Object.fromEntries(Object.entries(s.stations).filter(([t]) => this.cfg.types[t]));
    this.agents = s.agents.filter(a => this.cfg.types[a.type]).map(a => ({ ...a, load: { ...a.load } }));
    this.tenderTimer = s.tender || 0; this.strips = { ...s.strips };
  }
}
