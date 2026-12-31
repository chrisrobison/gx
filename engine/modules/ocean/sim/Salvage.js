// Extension system "salvage": things lying on or under the sea floor, fanning the sediment off
// them, picking them up and getting them home. Deterministic and headless.
//
// game.json systems.salvage: {
//   "finds":  [ { id, resource, "structure"?: id, "offset"?: [x,y,z], "position"?: [x,z],
//                 "buried"?: metres, "qty"?, "needs"?: ability } ],
//   "fields": [ { id, center: [x,z], radius, count, table: { resource: weight },
//                 "buried"?: [min,max], "respawn"?: seconds } ],
//   "locker"?: processing facility that takes raw finds when you come aboard }
// Stats: reach, fanRate (kg/s of sediment), fanRadius (m).

import { hash2 } from '../../../core/Random.js';
import { rotY } from './OceanWorld.js';

const round = v => Math.round(v * 1000) / 1000;
const SEEN = 0.1;                       // sediment may still lap this far up a visible find

export class Salvage {
  constructor(engine, config = {}) {
    this.e = engine; this.cfg = config;
    this.state = new Map();             // id -> { gen, gone: time taken } for finds that changed
    this.bags = [];                     // dropped loads: { id, x, y, z, load: {resource: qty} }
    this.nextBag = 1; this.fanning = null; this.cache = new Map();
    this.ids = [];
    for (const f of config.finds || []) this.ids.push({ id: f.id, fixed: f });
    for (const F of config.fields || []) for (let i = 0; i < F.count; i++) this.ids.push({ id: `${F.id}:${i}`, field: F, index: i });
    engine.events.on('expedition:mode', mode => { if (mode === 'deck') this.unload(); });
  }

  // A find other systems place while the game runs (a survey contact). The same id always
  // means the same find, so what has been taken stays taken across saves.
  addFind(fixed) { if (!this.ids.some(d => d.id === fixed.id)) this.ids.push({ id: fixed.id, fixed }); }
  // where find number `index` of a field lies in its generation `gen`
  spot({ id, fixed, field, index }, gen) {
    const w = this.e.world;
    if (fixed) {
      let x, y, z, deck = false;
      if (fixed.structure) {
        const s = w.structure(fixed.structure); if (!s) throw new Error(`Find "${id}": no structure "${fixed.structure}"`);
        const [ox, oy, oz] = fixed.offset || [0, 0, 0], [dx, dz] = rotY(ox, oz, s.yaw);
        x = s.x + dx; y = s.y + oy; z = s.z + dz; deck = true;
      } else { [x, z] = fixed.position; y = w.bathymetry.height(x, z) + 0.12 - (fixed.buried || 0); }
      return { id, resource: fixed.resource, qty: fixed.qty ?? 1, needs: fixed.needs || null, x, y, z, deck };
    }
    const seed = this.e.seed + 977 * (this.cfg.fields.indexOf(field) + 1) + 7919 * gen;
    const a = hash2(index, 1, seed) * Math.PI * 2, r = Math.sqrt(hash2(index, 2, seed)) * field.radius;
    const x = field.center[0] + Math.cos(a) * r, z = field.center[1] + Math.sin(a) * r;
    const [lo, hi] = field.buried || [0, 0];
    const total = Object.values(field.table).reduce((t, v) => t + v, 0);
    let pick = hash2(index, 3, seed) * total, resource;
    for (const [id2, weight] of Object.entries(field.table)) { resource = id2; if ((pick -= weight) <= 0) break; }
    return { id, resource, qty: 1, needs: null, x, z, y: w.bathymetry.height(x, z) + 0.12 - (lo + (hi - lo) * hash2(index, 4, seed)), deck: false };
  }
  // every find that has not been taken, plus dropped bags
  items() {
    const out = [];
    for (const d of this.ids) {
      const s = this.state.get(d.id), gen = s?.gen || 0;
      if (s?.gone != null) continue;
      let c = this.cache.get(d.id);
      if (!c || c.gen !== gen) { c = { gen, at: this.spot(d, gen) }; this.cache.set(d.id, c); }
      out.push(c.at);
    }
    return out.concat(this.bags);
  }
  uncovered(it) { return it.deck || !!it.load || this.e.world.surfaceHeight(it.x, it.z) <= it.y + SEEN; }
  near(radius) {
    const p = this.e.player.position;
    return this.items().filter(it => Math.abs(it.x - p[0]) < radius && Math.abs(it.z - p[2]) < radius && Math.hypot(it.x - p[0], it.y - p[1], it.z - p[2]) < radius);
  }
  // the uncovered find within reach, nearest first
  target() {
    const x = this.e.systems.expedition;
    if (!x || (x.mode !== 'swim' && x.mode !== 'walk' && x.mode !== 'sub')) return null;
    const p = this.e.player.position, d = it => Math.hypot(it.x - p[0], it.y - p[1], it.z - p[2]);
    return this.near(x.mode === 'sub' ? this.e.stats.get('armReach') || 6 : this.e.stats.get('reach')).filter(it => this.uncovered(it)).sort((a, b) => d(a) - d(b))[0] || null;
  }
  // something still under the sand close by (the diver sees disturbed ground)
  buriedNear(radius = 3.5) { return this.near(radius).find(it => !this.uncovered(it)) || null; }
  name(it) { return it.load ? 'your dropped bag' : this.e.catalog.name(it.resource); }

  interact() {
    const it = this.target(); if (!it) return null;
    const e = this.e, bag = e.inventories.carried;
    if (it.needs && !this.canLift(it.needs)) return { ok: false, reason: it.needs === 'liftbag' ? 'Too heavy to raise: you need a lift bag' : 'Far too heavy: it needs the abyssal arm, or a heavy recovery robot' };
    if (it.load) {
      let left = 0, taken = 0;
      for (const [r, q] of Object.entries(it.load)) { const got = bag.add(r, q); taken += got; it.load[r] = q - got; left += it.load[r]; }
      if (!(taken > 0)) return { ok: false, reason: 'Your bag is full: take it back to the boat' };
      if (left <= 1e-9) this.bags = this.bags.filter(b => b !== it);
      e.events.emit('salvage:collected', { item: it, resource: null });
      return { ok: true };
    }
    if (bag.room(it.resource) < it.qty - 1e-9) return { ok: false, reason: 'Your bag is full: take it back to the boat' };
    bag.add(it.resource, it.qty);
    this.take(it);
    e.events.emit('salvage:collected', { item: it, resource: it.resource, qty: it.qty });
    return { ok: true };
  }
  // Mark a find as lifted, by the player or by anyone working for them.
  take(it) {
    if (it.load || this.state.get(it.id)?.gone != null) return false;
    const e = this.e;
    this.state.set(it.id, { gen: this.state.get(it.id)?.gen || 0, gone: e.time });
    e.count('salvaged', 1); e.count(`salvaged:${it.resource}`, it.qty);
    return true;
  }
  // can the player, as equipped right now, lift something that needs `needs`?
  canLift(needs) {
    const x = this.e.systems.expedition, sub = x.mode === 'sub';
    if (needs === 'deep') return sub && this.e.stats.get('subDepth') >= 4000;    // the heavy arm
    return !!this.e.flags['ability:' + needs] || (needs === 'liftbag' && sub);
  }

  // Everything carried goes into one bag on the sea floor, to be fetched later.
  drop(x, z) {
    const inv = this.e.inventories.carried, load = Object.fromEntries(inv.entries());
    if (!Object.keys(load).length) return null;
    for (const [r, q] of Object.entries(load)) inv.remove(r, q);
    const bag = { id: 'bag:' + this.nextBag++, x, z, y: this.e.world.surfaceHeight(x, z) + 0.2, load, resource: 'bag' };
    this.bags.push(bag);
    return bag;
  }
  unload() {
    const e = this.e, bag = e.inventories.carried;
    if (bag.isEmpty()) return;
    const moved = this.cfg.locker ? e.processing.deposit(this.cfg.locker, bag) : {};
    for (const [r, q] of Object.entries(bag.transferAll(e.inventories.storage))) moved[r] = (moved[r] || 0) + q;
    e.count('unloads', 1);
    e.events.emit('salvage:unloaded', { moved });
  }

  // Waft sediment away from where the diver is looking. What is removed settles downstream.
  fan(dt) {
    const e = this.e, x = e.systems.expedition, p = e.player.position, i = x.intent;
    const eye = [p[0], p[1] + 0.22, p[2]], cp = Math.cos(i.pitch);
    const dir = [-Math.sin(i.yaw) * cp, Math.sin(i.pitch), -Math.cos(i.yaw) * cp];
    const sub = x.mode === 'sub', hit = e.world.raycast(eye, dir, sub ? 7 : 3.5);
    if (!hit) return null;
    const radius = (e.stats.get('fanRadius') || 1.2) * (sub ? 1.6 : 1);
    const r = e.world.extract({ point: hit.point, radius, amount: (e.stats.get('fanRate') || 300) * dt, limit: {} });
    const amount = r.removed[e.world.resource] || 0;
    if (!(amount > 0)) return null;
    const flat = Math.hypot(dir[0], dir[2]) || 1, away = radius + 3;
    e.world.deposit([hit.point[0] + dir[0] / flat * away, hit.point[1], hit.point[2] + dir[2] / flat * away], { [e.world.resource]: amount });
    return { point: hit.point, amount };
  }
  update(dt) {
    const x = this.e.systems.expedition;
    this.fanning = x.intent.dig && x.under ? this.fan(dt) : null;
    for (const d of this.ids) {
      const wait = d.field?.respawn; if (!wait) continue;
      const s = this.state.get(d.id);
      if (s?.gone != null && this.e.time - s.gone >= wait) this.state.set(d.id, { gen: s.gen + 1, gone: null });
    }
  }

  serialize() {
    return { taken: Object.fromEntries([...this.state].map(([k, v]) => [k, [v.gen, v.gone == null ? null : round(v.gone)]])), bags: this.bags.map(b => ({ ...b, load: { ...b.load } })), nextBag: this.nextBag };
  }
  restore(s) {
    if (!s) return;
    if (!s.taken || typeof s.taken !== 'object' || !Array.isArray(s.bags)) throw new Error('Saved salvage is damaged');
    this.state = new Map(Object.entries(s.taken).map(([k, [gen, gone]]) => [k, { gen, gone }]));
    this.bags = s.bags.map(b => ({ ...b, load: { ...b.load } })); this.nextBag = s.nextBag || 1; this.cache.clear();
  }
}
