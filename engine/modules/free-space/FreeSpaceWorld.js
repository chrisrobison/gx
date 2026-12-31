// A genuinely three-dimensional world of free-floating entities.
//
// Entity kinds
//   piece    small object, collected whole or in a few grabs
//   cluster  aggregated debris cloud: one entity holding mass + composition, drawn as fragments
//   salvage  large object stripped layer by layer; layers may need capabilities (cuttingPower ...)
//   structure / artifact / station   no extractable mass; used for discoveries and scenery
// Entities follow a playable approximation of orbital motion: everything circles the station's
// vertical axis with a slow, radius-dependent shear (closer objects drift less), and tumbles.
// Positions are a pure function of time, so they are never saved — only what was removed is.
//
// world definition (game.json):
//   { adapter: 'free-space', gravity: 0, bounds: 5000, orbit: { drift, refRadius },
//     populations: [ { id, kind, count, distance:[a,b] | center+spread, height:[a,b], mass:[a,b],
//                      radius:[a,b], composition:{res:f}, layers:[{resource, mass:[a,b], requires}],
//                      assets:[...], fragments:[a,b], designated:true, static:false, requires } ],
//     fixed: [ { id, kind, asset, position, mass|layers, composition, label, static, ... } ],
//     colliders: [ { position, radius } ] }

import { Accumulator } from '../../core/Quantity.js';
import { SpatialHash } from '../../world/SpatialHash.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = v => Math.hypot(v[0], v[1], v[2]);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export class FreeSpaceWorld {
  initialize(def, seed, ctx) {
    this.def = def; this.seed = seed; this.ctx = ctx; this.time = 0;
    this.orbit = { drift: 0.0006, refRadius: 1500, ...(def.orbit || {}) };
    this.entities = []; this.byId = new Map();
    this.index = new SpatialHash(def.cellSize || 120, { dims: 3, getPos: e => e.pos });
    this.indexTimer = 0; this.pad = 40;
    const rng = ctx.rng.fork('populate');
    if (def.generator && ctx.registries.generators.has(def.generator)) {
      const g = ctx.registries.generators.get(def.generator);
      for (const e of g.populate?.(def, rng.fork('generator'), this) || []) this.addEntity(e);
    }
    for (const pop of def.populations || []) this.populate(pop, rng.fork(pop.id));
    for (const f of def.fixed || []) this.addEntity({ ...f, layers: f.layers?.map(l => ({ ...l })), static: f.static ?? true });
    this.designated0 = new Accumulator(); for (const e of this.entities) if (e.designated) this.designated0.add(e.mass0);
    this.initialDesignated = this.designated0.value;
    this.colliders = (def.colliders || []).map(c => ({ ...c }));
    this.sites = new Map(); this.dynamicCount = 0;
    this.updatePositions(0); this.index.rebuild(this.visible());
  }
  rangeOf(rng, r, fallback) { return Array.isArray(r) ? rng.range(r[0], r[1]) : r ?? fallback; }
  // `group: { size: [min, max], spread }` places `count` groups of objects that drift together,
  // so collecting has a rhythm: fly to a patch, work through it, fly home.
  populate(pop, rng) {
    let n = 0;
    for (let i = 0; i < pop.count; i++) {
      let r, theta, y, pos = null;
      if (pop.center) { const p = rng.inSphere(), s = pop.spread ?? 100; pos = [pop.center[0] + p[0] * s, pop.center[1] + p[1] * s * (pop.flatten ?? 1), pop.center[2] + p[2] * s]; }
      else { r = this.rangeOf(rng, pop.distance, 300); theta = rng.float() * Math.PI * 2; y = this.rangeOf(rng, pop.height, 0); }
      const members = pop.group ? Math.round(this.rangeOf(rng, pop.group.size, 5)) : 1;
      for (let k = 0; k < members; k++) {
        let mr = r, mth = theta, my = y, mpos = pos;
        if (pop.group && k > 0) {
          const o = rng.inSphere(), s = pop.group.spread ?? 10;
          if (pos) mpos = [pos[0] + o[0] * s, pos[1] + o[1] * s, pos[2] + o[2] * s];
          else { mr = r + o[0] * s; mth = theta + (o[2] * s) / Math.max(1, r); my = y + o[1] * s * 0.6; }
        }
        this.addEntity(this.makeEntity(pop, rng, `${pop.id}-${n++}`, mr, mth, my, mpos));
      }
    }
  }
  makeEntity(pop, rng, id, r, theta, y, pos) {
      const e = {
        id, kind: pop.kind, pop: pop.id, asset: pop.assets ? rng.pick(pop.assets) : pop.asset,
        designated: pop.designated ?? true, static: pop.static ?? !!pop.center, requires: pop.requires,
        scale: this.rangeOf(rng, pop.scale, 1), radius: this.rangeOf(rng, pop.radius, 1),
        composition: pop.composition ? { ...pop.composition } : null,
        layers: pop.layers ? pop.layers.map(l => ({ resource: l.resource, mass: Math.round(this.rangeOf(rng, l.mass, 10)), requires: l.requires, part: l.part })) : null,
        mass: pop.layers ? undefined : Math.round(this.rangeOf(rng, pop.mass, 1) * 100) / 100,
        fragments: pop.fragments ? Math.round(this.rangeOf(rng, pop.fragments, 20)) : 0,
        tags: pop.tags || [], spinRate: rng.range(-0.4, 0.4) * (pop.spin ?? 1), spinAxis: rng.inSphere(), spinPhase: rng.float() * 6.283,
        color: rng.float(),
      };
      if (pos) e.basePos = pos; else Object.assign(e, { r, theta0: theta, y });
      return e;
  }
  addEntity(e) {
    if (e.layers) { e.layers.forEach(l => { l.mass0 = l.mass0 ?? l.mass; }); e.mass = e.layers.reduce((s, l) => s + l.mass, 0); }
    e.mass = e.mass ?? 0; e.mass0 = e.mass0 ?? e.mass;
    if (!e.basePos && e.position) e.basePos = [...e.position];
    if (e.basePos && e.r === undefined && !e.static) { e.r = Math.hypot(e.basePos[0], e.basePos[2]); e.theta0 = Math.atan2(e.basePos[2], e.basePos[0]); e.y = e.basePos[1]; }
    e.spinAxis = e.spinAxis || [0, 1, 0]; e.spinRate = e.spinRate ?? 0.05; e.spinPhase = e.spinPhase ?? 0;
    e.radius = e.radius ?? 1; e.scale = e.scale ?? 1; e.hidden = !!e.hidden; e.pos = [0, 0, 0];
    if (this.byId.has(e.id)) throw new Error(`Duplicate entity id "${e.id}"`);
    this.entities.push(e); this.byId.set(e.id, e); this.placeEntity(e, this.time);
    return e;
  }
  omega(r) { const o = this.orbit; return o.drift * (1 - r / o.refRadius) / Math.max(1, r / 200); }
  placeEntity(e, t) {
    if (e.parent) { const p = this.byId.get(e.parent); if (p) { const o = e.offset || [0, 0, 0]; e.pos[0] = p.pos[0] + o[0]; e.pos[1] = p.pos[1] + o[1]; e.pos[2] = p.pos[2] + o[2]; } return; }
    if (e.static || e.r === undefined) { const b = e.basePos || [0, 0, 0]; e.pos[0] = b[0]; e.pos[1] = b[1]; e.pos[2] = b[2]; return; }
    const th = e.theta0 + this.omega(e.r) * t;
    e.pos[0] = e.r * Math.cos(th); e.pos[1] = e.y; e.pos[2] = e.r * Math.sin(th);
  }
  updatePositions(t) { for (const e of this.entities) if (!e.parent) this.placeEntity(e, t); for (const e of this.entities) if (e.parent) this.placeEntity(e, t); }
  visible() { return this.entities.filter(e => !e.hidden && !e.gone); }
  update(dt) {
    this.time += dt; this.updatePositions(this.time);
    if (this.def.influx) this.updateInflux(dt);
    this.indexTimer -= dt;
    if (this.indexTimer <= 0) { this.indexTimer = 2; this.index.rebuild(this.visible()); }
  }
  // `influx`: collisions keep producing new junk. Every `interval` seconds a new cloud appears
  // (up to `maxActive` at once). It is not part of the designated survey, but machines and the
  // player can collect it, so the economy never runs dry once the original debris is gone.
  updateInflux(dt) {
    const f = this.def.influx; this.influxT = (this.influxT ?? f.interval ?? 30) - dt;
    if (this.influxT > 0) return; this.influxT = f.interval ?? 30;
    let active = 0; for (const e of this.entities) if (e.influx && !e.gone) active++;
    if (active >= (f.maxActive ?? 30)) return;
    const rng = this.influxRng || (this.influxRng = this.ctx.rng.fork('influx'));
    const r = this.rangeOf(rng, f.distance, 1000), th = rng.float() * Math.PI * 2, y = this.rangeOf(rng, f.height, 0);
    this.addDynamic({ id: `influx-${++this.dynamicCount}`, basePos: [r * Math.cos(th), y, r * Math.sin(th)], mass: Math.round(this.rangeOf(rng, f.mass, 500)), composition: { ...f.composition }, radius: Math.round(this.rangeOf(rng, f.radius, 8)), fragments: Math.round(this.rangeOf(rng, f.fragments, 20)), influx: true });
  }
  addDynamic(d) {
    const e = this.addEntity({ kind: 'cluster', asset: 'cluster', static: true, radius: 4, fragments: 12, designated: false, ...d, dynamic: true });
    this.index.insert(e); return e;
  }
  dispose() { this.entities = []; this.byId.clear(); }
  entityPosition(id) { return this.byId.get(id)?.pos || null; }
  anchorPosition(id) { const e = this.byId.get(id); return e && !e.gone ? e.pos : null; }
  fraction(e) { return e.mass0 > 0 ? e.mass / e.mass0 : 1; }
  extractable(e) { return !e.hidden && !e.gone && e.mass > 1e-9; }

  // Push a moving sphere out of the station and large solid objects (debris clouds are passable).
  collideSphere(pos, vel, r) {
    const hit = (c, rad) => {
      const d = [pos[0] - c[0], pos[1] - c[1], pos[2] - c[2]], l = len(d), m = rad + r;
      if (l >= m || l < 1e-6) return;
      const n = d.map(v => v / l); for (let i = 0; i < 3; i++) pos[i] = c[i] + n[i] * m;
      const vn = vel[0] * n[0] + vel[1] * n[1] + vel[2] * n[2]; if (vn < 0) for (let i = 0; i < 3; i++) vel[i] -= n[i] * vn * 1.3;
    };
    for (const c of this.colliders) hit(c.position, c.radius);
    for (const e of this.index.query(pos, 80, [], this.pad + 60)) if (!e.hidden && !e.gone && (e.kind === 'salvage' || e.kind === 'structure' || e.kind === 'station') && e.radius * e.scale > 3) hit(e.pos, e.radius * e.scale * (e.solid ?? 0.8));
  }

  // ---- queries ----
  findEntities(region, filter = null) {
    const out = [];
    for (const e of this.index.query(region.center, region.radius, [], this.pad + 60)) {
      if (e.hidden || e.gone) continue;
      if (dist(e.pos, region.center) <= region.radius + e.radius * e.scale && (!filter || filter(e))) out.push(e);
    }
    return out;
  }
  raycast(o, d, maxD) {
    let best = null;
    const cands = new Set();
    const step = Math.max(20, this.index.cell * 0.5);
    for (let t = 0; t <= maxD + step; t += step) this.index.query([o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t], step, [], this.pad + 60).forEach(e => cands.add(e));
    for (const e of cands) {
      if (e.hidden || e.gone) continue;
      const rr = e.radius * e.scale, oc = sub(o, e.pos), b = oc[0] * d[0] + oc[1] * d[1] + oc[2] * d[2], c = len(oc) ** 2 - rr * rr, disc = b * b - c;
      if (disc < 0) continue;
      let t = -b - Math.sqrt(disc); if (t < 0) t = -b + Math.sqrt(disc);
      if (t < 0 || t > maxD) continue;
      if (!best || t < best.distance) best = { distance: t, entityId: e.id, kind: e.kind, point: [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t] };
    }
    if (best) { const e = this.byId.get(best.entityId); const n = sub(best.point, e.pos), l = len(n) || 1; best.normal = n.map(v => v / l); }
    return best;
  }
  composition(e) {
    if (e.layers) { const l = e.layers.find(l => l.mass > 1e-9); return l ? { [l.resource]: 1 } : {}; }
    return e.composition || {};
  }
  queryResources(region) {
    const out = {};
    for (const e of this.findEntities(region, x => this.extractable(x))) {
      if (e.layers) for (const l of e.layers) out[l.resource] = (out[l.resource] || 0) + l.mass;
      else for (const [r, f] of Object.entries(e.composition || {})) out[r] = (out[r] || 0) + e.mass * f;
    }
    return out;
  }
  meets(req, caps) { if (!req) return true; for (const [k, v] of Object.entries(req)) if ((caps?.(k) ?? 0) < v) return false; return true; }
  extract(req) {
    const out = { removed: {}, affected: [], depleted: [], revealed: [] };
    const cat = this.ctx.catalog, lim = req.limit || {};
    let budgetMass = lim.mass ?? Infinity, budgetQty = Math.min(req.amount, lim.quantity ?? Infinity), budgetVol = lim.volume ?? Infinity;
    let cands;
    if (req.entityId) { const e = this.byId.get(req.entityId); cands = e ? [e] : []; if (req.radius > 2) for (const x of this.findEntities({ center: req.point, radius: req.radius })) if (x !== e) cands.push(x); }
    else cands = this.findEntities({ center: req.point, radius: req.radius });
    cands = cands.filter(e => this.extractable(e)).sort((a, b) => dist(a.pos, req.point) - dist(b.pos, req.point));
    if (!cands.length) return { ...out, reason: 'empty' };
    const add = (r, q) => { out.removed[r] = (out.removed[r] || 0) + q; };
    for (const e of cands) {
      if (budgetQty <= 1e-9 || budgetMass <= 1e-9 || budgetVol <= 1e-9) break;
      if (!this.meets(e.requires, req.capabilities)) { out.blocked = out.blocked || { entityId: e.id, requires: e.requires }; continue; }
      const before = e.mass;
      if (e.layers) {
        for (const l of e.layers) {
          if (l.mass <= 1e-9) continue;
          if (req.resources && !req.resources.includes(l.resource)) break;
          if (!this.meets(l.requires, req.capabilities)) { out.blocked = out.blocked || { entityId: e.id, requires: l.requires }; break; }
          const m = cat.measure(l.resource, 'mass'), v = cat.measure(l.resource, 'volume');
          const take = Math.min(l.mass, budgetQty, m > 0 ? budgetMass / m : Infinity, v > 0 ? budgetVol / v : Infinity);
          if (!(take > 0)) break;
          l.mass -= take; if (l.mass < 1e-9) l.mass = 0;
          add(l.resource, take); budgetQty -= take; budgetMass -= take * m; budgetVol -= take * v;
          if (l.mass > 0) break;
        }
        e.mass = e.layers.reduce((s, l) => s + l.mass, 0);
      } else {
        const comp = Object.entries(e.composition || {});
        if (req.resources && !comp.some(([r]) => req.resources.includes(r))) continue;
        let mBar = 0, vBar = 0; for (const [r, f] of comp) { mBar += f * cat.measure(r, 'mass'); vBar += f * cat.measure(r, 'volume'); }
        const take = Math.min(e.mass, budgetQty, mBar > 0 ? budgetMass / mBar : Infinity, vBar > 0 ? budgetVol / vBar : Infinity);
        if (!(take > 0)) continue;
        e.mass -= take; if (e.mass < 1e-9) e.mass = 0;
        for (const [r, f] of comp) add(r, take * f);
        budgetQty -= take; budgetMass -= take * mBar; budgetVol -= take * vBar;
      }
      if (e.mass === before) continue;
      out.affected.push({ kind: 'entity', id: e.id, fraction: this.fraction(e) });
      this.checkReveals(e, out);
      if (e.mass <= 0) { e.gone = true; this.index.remove(e); out.depleted.push(e.id); }
    }
    for (const k of Object.keys(out.removed)) if (!(out.removed[k] > 0)) delete out.removed[k];
    if (!Object.keys(out.removed).length) out.reason = out.blocked ? 'blocked' : 'empty';
    return out;
  }
  checkReveals(e, out) {
    const removed = 1 - this.fraction(e);
    for (const c of this.entities) if (c.parent === e.id && c.hidden && removed >= (c.revealAt ?? 1)) { c.hidden = false; this.index.insert(c); out.revealed.push(c.id); }
  }
  deposit(pos, resources) {
    let mass = 0; for (const q of Object.values(resources)) mass += q;
    if (!(mass > 0)) return {};
    const comp = {}; for (const [r, q] of Object.entries(resources)) comp[r] = q / mass;
    this.addDynamic({ id: `dropped-${++this.dynamicCount}-${Math.round(this.time)}`, basePos: [...pos], mass, composition: comp });
    return { ...resources };
  }
  getRemainingResources() {
    const out = {};
    for (const e of this.entities) {
      if (e.gone) continue;
      if (e.layers) for (const l of e.layers) out[l.resource] = (out[l.resource] || 0) + l.mass;
      else for (const [r, f] of Object.entries(e.composition || {})) out[r] = (out[r] || 0) + e.mass * f;
    }
    return out;
  }
  designatedRemaining() { const a = new Accumulator(); for (const e of this.entities) if (e.designated && !e.gone) a.add(e.mass); return a.value; }
  metric(name) {
    if (name === 'removedFraction') return this.initialDesignated > 0 ? 1 - this.designatedRemaining() / this.initialDesignated : 1;
    if (name === 'remaining') return this.designatedRemaining();
    return 0;
  }

  // ---- discoveries ----
  placeDiscovery(d) {
    const p = d.placement || {};
    if (p.strategy === 'inside-entity') {
      const parent = this.byId.get(p.target);
      if (!parent) throw new Error(`Discovery "${d.id}" targets missing entity "${p.target}"`);
      const child = this.addEntity({ id: 'disc:' + d.id, kind: 'artifact', asset: d.asset || 'artifact', parent: parent.id, offset: p.offset || [0, 0, 0], hidden: true, revealAt: p.revealAt ?? 0.65, mass: 0, radius: p.radius ?? 1.5, static: true, designated: false, discovery: d.id });
      return { id: d.id, kind: 'inside', parent: parent.id, entity: child.id, radius: p.radius ?? 2, revealAt: child.revealAt };
    }
    if (p.strategy === 'entity') {
      const e = this.byId.get(p.target); if (!e) throw new Error(`Discovery "${d.id}" targets missing entity "${p.target}"`);
      e.discovery = d.id; return { id: d.id, kind: 'entity', entity: e.id, radius: p.radius ?? e.radius * e.scale };
    }
    if (p.strategy === 'region' || p.strategy === 'fixed') {
      const pos = p.position || [0, 0, 0], cover = [];
      if (p.strategy === 'region') for (const e of this.entities) if (e.designated && e.static && dist(e.basePos || e.pos, pos) <= (p.radius ?? 200)) cover.push(e);
      let init = 0; for (const e of cover) init += e.mass0;
      return { id: d.id, kind: p.strategy, pos: [...pos], radius: p.radius ?? 10, cover, initial: init };
    }
    return null;
  }
  sitePosition(s) {
    if (s.entity) return this.byId.get(s.entity)?.pos || [0, 0, 0];
    return s.pos;
  }
  siteExposure(s) {
    if (!s) return 0;
    if (s.kind === 'inside') { const p = this.byId.get(s.parent); return p ? 1 - this.fraction(p) : 1; }
    if (s.kind === 'entity') { const e = this.byId.get(s.entity); return e ? 1 - this.fraction(e) : 1; }
    if (s.cover && s.initial > 0) { let now = 0; for (const e of s.cover) now += e.mass; return 1 - now / s.initial; }
    return 1;
  }
  getDiscoverableEntities(region) { return [...this.ctx.engine.discoveries.sites.values()].filter(s => s && dist(this.sitePosition(s), region.center) <= region.radius + (s.radius || 0)); }

  // ---- automation & collectibles ----
  // Machines and the economy simulator ask for somewhere to work. Options:
  //   resources: only objects that yield these (deep: also deeper layers that can be reached)
  //   capacity:  prefer objects worth the trip: min(mass, capacity) / (distance + 40)
  //   avoid:     ids already claimed by someone else (skipped unless big enough to share)
  findExtractionTarget(from, { range = Infinity, resources, capabilities, rng, home, deep = false, capacity = 0, avoid = null } = {}) {
    const h = home || from, caps = typeof capabilities === 'function' ? capabilities : (k => capabilities?.[k] ?? 0);
    const ok = e => {
      if (!this.extractable(e) || !(e.designated || e.influx)) return false;
      if (avoid?.has(e.id) && e.mass < Math.max(capacity, 1) * 3) return false;   // big objects can share
      if (!this.meets(e.requires, caps)) return false;
      if (e.layers) {
        const i = e.layers.findIndex(l => l.mass > 1e-9); if (i < 0 || !this.meets(e.layers[i].requires, caps)) return false;
        if (resources) {
          if (!deep) return resources.includes(e.layers[i].resource);
          for (let k = i; k < e.layers.length; k++) { const l = e.layers[k]; if (l.mass > 1e-9 && !this.meets(l.requires, caps)) return false; if (l.mass > 1e-9 && resources.includes(l.resource)) return true; }
          return false;
        }
      } else if (resources && !Object.keys(e.composition || {}).some(r => resources.includes(r))) return false;
      return true;
    };
    for (const R of [250, 600, 1200, 2500, 5000, 10000]) {
      const r = Math.min(R, range); const list = this.findEntities({ center: h, radius: r }, ok);
      if (list.length) {
        if (capacity > 0) list.sort((a, b) => Math.min(b.mass, capacity) / (dist(b.pos, from) + 40) - Math.min(a.mass, capacity) / (dist(a.pos, from) + 40));
        else list.sort((a, b) => dist(a.pos, h) - dist(b.pos, h));
        const e = list[Math.floor((rng ? rng.float() : 0) * Math.min(capacity > 0 ? 3 : 5, list.length))];
        return { point: [...e.pos], entityId: e.id };
      }
      if (r >= range) break;
    }
    return null;
  }

  randomSpawnPoint(near, rng, cfg = {}) {
    const list = this.findEntities({ center: near, radius: cfg.near?.[1] ?? 500 }, e => e.kind === 'cluster' && this.extractable(e) && dist(e.pos, near) >= (cfg.near?.[0] ?? 60));
    if (!list.length) return null;
    const e = rng.pick(list);
    return { pos: [...e.pos], anchor: e.id };
  }

  // ---- persistence ----
  serialize() {
    const changed = {}, dyn = [];
    for (const e of this.entities) {
      if (e.dynamic) { if (!e.gone) dyn.push({ id: e.id, basePos: e.basePos, mass: e.mass, mass0: e.mass0, composition: e.composition, radius: e.radius, fragments: e.fragments, ...(e.influx ? { influx: true } : {}) }); continue; }
      const state = e.layers ? e.layers.map(l => +l.mass.toFixed(6)) : +e.mass.toFixed(6);
      const dirty = e.layers ? e.layers.some(l => l.mass !== l.mass0) : e.mass !== e.mass0;
      if (dirty || (e.revealAt !== undefined && !e.hidden)) changed[e.id] = { m: state, h: e.hidden ? 1 : 0 };
    }
    return { kind: 'free-space', time: this.time, entities: this.entities.filter(e => !e.dynamic).length, changed, dynamic: dyn, dynamicCount: this.dynamicCount, influxT: this.influxT, influxRng: this.influxRng?.state ?? null };
  }
  restore(s) {
    if (!s) return;
    if (s.kind !== 'free-space') throw new Error('Saved world is not a free-space world');
    this.time = s.time || 0;
    // start from the world as generated, so restoring twice is restoring once
    for (const e of this.entities) if (e.dynamic) this.byId.delete(e.id);
    this.entities = this.entities.filter(e => !e.dynamic);
    for (const e of this.entities) {
      e.gone = false; e.hidden = e.revealAt !== undefined;
      if (e.layers) { for (const l of e.layers) l.mass = l.mass0; e.mass = e.layers.reduce((a, l) => a + l.mass, 0); } else e.mass = e.mass0;
    }
    for (const [id, st] of Object.entries(s.changed || {})) {
      const e = this.byId.get(id); if (!e) continue;
      if (e.layers && Array.isArray(st.m)) { e.layers.forEach((l, i) => { l.mass = st.m[i] ?? l.mass; }); e.mass = e.layers.reduce((a, l) => a + l.mass, 0); }
      else if (typeof st.m === 'number') e.mass = st.m;
      if (st.h === 0) e.hidden = false;
      if (e.mass0 > 0 && e.mass <= 0) e.gone = true;
    }
    for (const d of s.dynamic || []) this.addDynamic(d);
    this.dynamicCount = s.dynamicCount || 0; this.influxT = s.influxT;
    this.influxRng = null;
    if (s.influxRng != null) (this.influxRng = this.ctx.rng.fork('influx')).state = s.influxRng;
    this.updatePositions(this.time); this.index.rebuild(this.visible());
  }
}
