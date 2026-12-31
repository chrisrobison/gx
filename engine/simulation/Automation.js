// Automated agents use exactly the same world extraction, inventories and facilities as the
// player: they find material, travel, extract into their own cargo inventory, fly home and
// deposit into a facility, which then processes it like any delivery.
//
//   idle -> travel -> collect -> return -> unload -> (recharge) -> idle
//
// Agent type: { id, name, asset, movement: 'ground'|'air'|'space', speed, capacity (units) or
//   capacityMass, extraction: { amount, interval, radius }, energy?: { capacity, drain, recharge },
//   home: facilityId, deliverTo?: facilityId, resources?: [ids], range?, cruise?: height,
//   capabilities?: { stat: value }, maxCount?, overburden?: [ids], targeting?, behavior? }
// overburden: materials a machine may dig through to reach its `resources` (layered worlds).
// They are never carried home: each scoop of them is put back beside the pit (world.deposit).
// Global stat multipliers: agentSpeed, agentCapacity, agentYield, agentRate.
// Agents far from the player are stepped less often with the accumulated time ("aggregated"
// simulation) — same logic, fewer, larger steps.

import { Inventory } from './Inventory.js';

const LOD_RADIUS = 160, FAR_STEP = 0.5;

export class Automation {
  constructor(e, def = {}) {
    this.e = e; this.types = new Map((def.agents || []).map(a => [a.id, { movement: 'ground', speed: 5, extraction: { amount: 1, interval: 1, radius: 1 }, ...a }]));
    this.agents = []; this.nextId = 1; this.rng = e.rng.fork('automation');
    this.totals = { delivered: 0, trips: 0 };
    // how each machine type picks work: 'nearest' (default), 'richest' (uses engine.hooks.targetWeight,
    // e.g. survey results) or 'area' (only inside workArea). Saved with the game.
    this.modes = {}; this.workArea = null;
  }
  setMode(type, mode) { this.modes[type] = mode; this.e.events.emit('automation:changed', { type }); }
  mode(type) { return this.modes[type] || this.types.get(type)?.targeting || 'nearest'; }
  // capabilities may name a stat ("digPower") so research improves every machine
  caps(t) { const c = t.capabilities || {}; return k => { const v = c[k]; return typeof v === 'string' ? this.e.stats.get(v) : v ?? 0; }; }
  targetOptions(a, t) {
    const free = a.cargo.freeCapacity(), cap = Math.min(free.quantity, free.mass, free.volume), m = this.mode(t.id);
    const o = { range: t.range, resources: this.digList(t), skip: t.overburden, capabilities: this.caps(t), rng: this.rng, home: this.homePos(t), capacity: Number.isFinite(cap) ? cap : 0, avoid: this.claimed(a), avoidPoints: this.claimedPoints(a) };
    const W = this.e.hooks.targetWeight;
    if (m === 'richest' && W) o.weigh = (x, z) => W(x, z, t);
    if (m === 'area' && this.workArea) { const A = this.workArea; o.home = [A.center[0], 0, A.center[2]]; o.range = A.radius; if (W) o.weigh = (x, z) => (Math.hypot(x - A.center[0], z - A.center[2]) <= A.radius ? Math.max(0.05, W(x, z, t)) : 0); }
    return o;
  }
  digList(t) { return t.resources && t.overburden ? [...t.resources, ...t.overburden] : t.resources; }
  type(id) { const t = this.types.get(id); if (!t) throw new Error(`Unknown agent type "${id}"`); return t; }
  name(id) { return this.types.get(id)?.name || this.crews().find(s => s.agentName(id))?.agentName(id) || id; }
  // systems that employ machines of their own (the ocean fleet) count and name them here
  crews() { return Object.values(this.e.systems || {}).filter(s => s.agentCount); }
  count(type = null) {
    let n = type ? this.agents.filter(a => a.type === type).length : this.agents.length;
    for (const s of this.crews()) n += s.agentCount(type);
    return n;
  }
  makeCargo(t) {
    const rules = [];
    if (t.capacity) rules.push({ type: 'quantity', limit: t.capacity });
    if (t.capacityMass) rules.push({ type: 'mass', limit: t.capacityMass });
    const inv = new Inventory({ id: 'agent', catalog: this.e.catalog, rules });
    const k = this.e.stats.get('agentCapacity'); for (const r of rules) r.limit *= k;
    return inv;
  }
  homePos(t) { const f = this.e.processing.facility(t.home); return f.def.dock || f.def.position; }
  add(typeId, n = 1) {
    const t = this.type(typeId);
    for (let i = 0; i < n; i++) {
      if (t.maxCount && this.count(typeId) >= t.maxCount) break;
      const h = this.homePos(t), a = this.rng.float() * Math.PI * 2;
      const pos = [h[0] + Math.cos(a) * 3, h[1] ?? 0, h[2] + Math.sin(a) * 3];
      this.agents.push({ id: this.nextId++, type: typeId, pos, state: 'idle', target: null, timer: this.rng.float(), cargo: this.makeCargo(t), energy: t.energy?.capacity ?? 0, pending: 0, delivered: 0, heading: 0 });
    }
    this.e.events.emit('automation:changed', { type: typeId, count: this.count(typeId) });
  }
  // keeps capacity in step with agentCapacity upgrades
  refreshCapacity() {
    const k = this.e.stats.get('agentCapacity');
    for (const a of this.agents) { const t = this.type(a.type); a.cargo.rules.forEach(r => { r.limit = (r.type === 'mass' ? t.capacityMass : t.capacity) * k; }); }
  }
  update(dt) {
    const p = this.e.player.position;
    for (const a of this.agents) {
      const near = Math.hypot(a.pos[0] - p[0], a.pos[1] - p[1], a.pos[2] - p[2]) < LOD_RADIUS;
      a.pending += dt;
      if (near || a.pending >= FAR_STEP) { this.step(a, a.pending); a.pending = 0; }
    }
  }
  groundY(t, x, z) {
    const w = this.e.world;
    if (t.movement === 'ground') return w.surfaceHeight ? w.surfaceHeight(x, z) : 0;
    if (t.movement === 'air') return (w.surfaceHeight ? w.surfaceHeight(x, z) : 0) + (t.cruise ?? 6);
    return null;
  }
  moveTo(a, t, dest, dt) {
    const sp = t.speed * this.e.stats.get('agentSpeed');
    const dx = dest[0] - a.pos[0], dy = t.movement === 'space' ? dest[1] - a.pos[1] : 0, dz = dest[2] - a.pos[2];
    const d = Math.hypot(dx, dy, dz);
    if (d > 1e-6) a.heading = Math.atan2(-dx, -dz);
    const s = sp * dt;
    if (d <= s) { a.pos[0] = dest[0]; a.pos[2] = dest[2]; if (t.movement === 'space') a.pos[1] = dest[1]; }
    else { a.pos[0] += dx / d * s; a.pos[2] += dz / d * s; if (t.movement === 'space') a.pos[1] += dy / d * s; }
    const gy = this.groundY(t, a.pos[0], a.pos[2]); if (gy !== null) a.pos[1] = gy;
    const used = d <= s ? d / sp : dt;
    if (t.energy) a.energy = Math.max(0, a.energy - t.energy.drain * used);
    return { arrived: d <= s, used };
  }
  step(a, dt) {
    const t = this.type(a.type), e = this.e;
    // a registered behaviour replaces the collect-and-deliver cycle (e.g. a survey drone)
    if (t.behavior) { const B = e.registries.behaviors.get(t.behavior); return B.step(a, t, dt, this); }
    for (let guard = 0; guard < 8 && dt > 1e-6; guard++) {
      switch (a.state) {
        case 'idle': {
          a.timer -= dt; if (a.timer > 0) return; a.timer = 0;
          const tg = e.world.findExtractionTarget(a.pos, this.targetOptions(a, t));
          if (!tg) { a.timer = 3; return; }
          a.target = tg; a.state = 'travel'; break;
        }
        case 'travel': {
          const dest = a.target.point, m = this.moveTo(a, t, dest, dt); dt -= m.used;
          if (m.arrived) { a.state = 'collect'; a.timer = 0; } else return;
          break;
        }
        case 'collect': {
          const interval = t.extraction.interval / e.stats.get('agentRate');
          a.timer += dt; dt = 0;
          let empty = false;
          while (a.timer >= interval) {
            a.timer -= interval;
            const res = e.extractInto(a.cargo, { point: a.target.point, entityId: a.target.entityId, amount: t.extraction.amount * e.stats.get('agentYield'), radius: t.extraction.radius, capabilities: this.caps(t), actor: 'agent', resources: this.digList(t) });
            if (t.overburden) this.spoil(a, t);
            if (t.energy) a.energy = Math.max(0, a.energy - t.energy.drain * interval);
            if (res.total <= 0) { empty = true; break; }
            if (a.cargo.isFull()) break;
          }
          if (a.cargo.isFull() || (t.energy && a.energy <= 0) || (empty && !a.cargo.isEmpty())) { a.state = 'return'; a.timer = 0; }
          else if (empty) { a.state = 'idle'; a.timer = 0.5; }
          return;
        }
        case 'return': {
          const m = this.moveTo(a, t, this.homePos(t), dt); dt -= m.used;
          if (m.arrived) a.state = 'unload'; else return;
          break;
        }
        case 'unload': {
          const moved = e.processing.deposit(t.deliverTo || t.home, a.cargo);
          let q = 0; for (const v of Object.values(moved)) q += v;
          a.delivered += q; this.totals.delivered += q; this.totals.trips++;
          e.count('automation:delivered', q);
          if (!a.cargo.isEmpty()) a.cargo.transferAll(e.inventories.storage); // anything the facility refused goes to storage
          a.state = t.energy && a.energy < t.energy.capacity * 0.3 ? 'recharge' : 'idle'; a.timer = 0.3;
          break;
        }
        case 'recharge': {
          a.energy = Math.min(t.energy.capacity, a.energy + t.energy.recharge * dt); dt = 0;
          if (a.energy >= t.energy.capacity) a.state = 'idle';
          return;
        }
        default: a.state = 'idle';
      }
    }
  }
  // overburden goes back on the ground a few metres from the pit; whatever does not fit there
  // stays in the cargo and is delivered like anything else (nothing is lost)
  spoil(a, t) {
    const w = this.e.world, put = {}; let any = false;
    for (const r of t.overburden) { const q = a.cargo.amount(r); if (q > 0) { put[r] = q; any = true; } }
    if (!any || !w.deposit) return;
    const ang = a.id * 2.4, p = a.target.point, at = [p[0] + Math.cos(ang) * 7, 0, p[2] + Math.sin(ang) * 7];
    const done = w.deposit(at, put);
    for (const [r, q] of Object.entries(done)) a.cargo.remove(r, q);
  }
  // ground spots other machines are already working, so a fleet spreads over a deposit
  claimedPoints(except = null) {
    const out = [];
    for (const b of this.agents) if (b !== except && b.target?.point && !b.target.entityId && (b.state === 'travel' || b.state === 'collect')) out.push(b.target.point);
    return out;
  }
  // objects other machines are already heading for or working on, so the fleet spreads out
  claimed(except = null) {
    const out = new Set();
    for (const b of this.agents) if (b !== except && b.target?.entityId && (b.state === 'travel' || b.state === 'collect')) out.add(b.target.entityId);
    return out;
  }
  serialize() {
    return { nextId: this.nextId, totals: this.totals, modes: this.modes, workArea: this.workArea, agents: this.agents.map(a => ({ id: a.id, type: a.type, pos: a.pos.map(v => Math.round(v * 100) / 100), state: a.state, target: a.target, timer: a.timer, energy: a.energy, delivered: a.delivered, cargo: a.cargo.serialize() })) };
  }
  restore(o = {}) {
    this.nextId = o.nextId || 1; this.totals = o.totals || this.totals; this.modes = { ...(o.modes || {}) }; this.workArea = o.workArea || null;
    this.agents = (o.agents || []).filter(a => this.types.has(a.type)).map(a => {
      const cargo = this.makeCargo(this.type(a.type)); cargo.restore(a.cargo);
      return { ...a, cargo, pending: 0, heading: 0 };
    });
  }
}
