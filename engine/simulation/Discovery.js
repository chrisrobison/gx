// Discoveries: unique, persistent things with meaning (structures, artifacts, anomalies,
// transmissions, locations). Each moves through
//   hidden -> detected -> exposed -> accessible -> investigated -> understood
// A discovery only uses the stages it defines; undefined stages below its last defined stage are
// passed automatically. Rewards are keyed by state and applied exactly once (stored in the save).
//
// Stage types (definition `stages` keys: detect, expose, access, investigate, understand):
//   { type: 'visible' }                       already known at start
//   { type: 'proximity', range: 40 }          player within range (number, or stat name; a range of 0 detects nothing)
//   { type: 'scan' }                          player within stats.scanRange
//   { type: 'material-removed', fraction }    world reports that share of covering material removed
//   { type: 'dig', hits: 3 }                  extraction actions landing on the site
//   { type: 'when', when: condition }         any condition
//   { type: 'interact', when?, cost?, verb }  player must use the site (E) once conditions hold
//   { type: 'reveal' }                        only another discovery/effect can advance it
//
// Collectibles are the ordinary random finds (coins, bones, caches): spawned procedurally,
// valued by formula, counted, never story-critical.

import { evaluate, describe } from '../core/Conditions.js';
import { applyEffects } from '../core/Effects.js';
import { canPay, pay, formatCost } from './Economy.js';

export const STATES = ['hidden', 'detected', 'exposed', 'accessible', 'investigated', 'understood'];
export const STATE_INDEX = Object.fromEntries(STATES.map((s, i) => [s, i]));
const STAGE_FOR = { 1: 'detect', 2: 'expose', 3: 'access', 4: 'investigate', 5: 'understand' };
const dist = (a, b) => Math.hypot(a[0] - b[0], (a[1] ?? 0) - (b[1] ?? 0), a[2] - b[2]);
const dist2 = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

export class Discoveries {
  constructor(e, def = {}) {
    this.e = e;
    this.defs = new Map((def.discoveries || []).map(d => [d.id, { stages: {}, rewards: {}, unique: true, ...d }]));
    this.state = new Map(); this.sites = new Map(); this.timer = 0;
    for (const d of this.defs.values()) {
      let final = 0; for (const [i, k] of Object.entries(STAGE_FOR)) if (d.stages[k]) final = +i;
      d.final = d.finalState ? STATE_INDEX[d.finalState] : Math.max(final, 1);
      this.state.set(d.id, { s: 0, t: {}, rewarded: [], hits: 0 });
    }
  }
  def(id) { const d = this.defs.get(id); if (!d) throw new Error(`Unknown discovery "${id}"`); return d; }
  place(world) { for (const d of this.defs.values()) this.sites.set(d.id, world.placeDiscovery(d)); }
  initStates() { for (const d of this.defs.values()) { const v = d.stages.detect?.type === 'visible' || d.initialState; if (v) this.setState(d.id, STATE_INDEX[d.initialState || 'detected'], 'initial'); } }
  stateIndex(id) { return this.state.get(id)?.s ?? 0; }
  stateName(id) { return STATES[this.stateIndex(id)]; }
  identified(id) { const d = this.def(id); return this.stateIndex(id) >= STATE_INDEX[d.identifyAt || (d.type === 'structure' ? 'exposed' : 'investigated')]; }
  displayName(id) { const d = this.defs.get(id); if (!d) return id; return this.identified(id) ? d.name : d.unknownName || 'Something unidentified'; }
  site(id) { return this.sites.get(id); }
  position(id) { const s = this.sites.get(id); return s ? this.e.world.sitePosition(s) : null; }
  isComplete(id) { return this.stateIndex(id) >= this.def(id).final; }
  nextStage(id) { const s = this.stateIndex(id), d = this.def(id); if (s >= d.final) return null; return { index: s + 1, key: STAGE_FOR[s + 1], stage: d.stages[STAGE_FOR[s + 1]] }; }

  setState(id, s, cause) {
    const st = this.state.get(id); if (s <= st.s) return false;
    const d = this.def(id);
    for (let k = st.s + 1; k <= s; k++) {
      st.s = k; st.t[STATES[k]] = Math.round(this.e.time);
      const r = d.rewards[STATES[k]];
      if (r && !st.rewarded.includes(k)) { st.rewarded.push(k); applyEffects(r, this.e, `discovery:${id}:${STATES[k]}`); }
      this.e.events.emit('discovery:state', { id, state: STATES[k], def: d, cause });
    }
    return true;
  }
  advance(id, state, cause = 'effect') { return this.setState(id, typeof state === 'number' ? state : STATE_INDEX[state], cause); }
  reveal(id) { return this.advance(id, 'detected', 'revealed'); }

  checkStage(id, stage) {
    const e = this.e, site = this.sites.get(id), p = e.player.position;
    switch (stage.type) {
      case 'visible': return true;
      case 'proximity': { const r = typeof stage.range === 'string' ? e.stats.get(stage.range) : stage.range ?? 30; return !!site && r > 0 && dist(p, e.world.sitePosition(site)) <= r + (site.radius || 0); }
      case 'scan': return !!site && dist(p, e.world.sitePosition(site)) <= e.stats.get('scanRange') + (site.radius || 0);
      case 'material-removed': return !!site && e.world.siteExposure(site) >= (stage.fraction ?? 0.5);
      // digging counts hits on the spot; if the material there is already gone there is nothing
      // left to dig through, so the find is simply exposed (never a dead end)
      case 'dig': return this.state.get(id).hits >= (stage.hits ?? 1) || (!!site && e.world.siteExposure(site) >= 0.98);
      case 'when': return evaluate(stage.when, e);
      default: return false; // interact, reveal
    }
  }
  update(dt) {
    this.timer -= dt; if (this.timer > 0) return; this.timer = 0.25;
    for (const d of this.defs.values()) {
      for (let guard = 0; guard < 6; guard++) {
        const nx = this.nextStage(d.id); if (!nx) break;
        if (!nx.stage) { this.setState(d.id, nx.index, 'auto'); continue; }
        if (this.checkStage(d.id, nx.stage)) this.setState(d.id, nx.index, nx.stage.type); else break;
      }
    }
  }
  // Called for every extraction (player and machines) to drive 'dig' stages.
  onExtraction(point, radius) {
    for (const d of this.defs.values()) {
      const nx = this.nextStage(d.id);
      if (!nx?.stage || nx.stage.type !== 'dig') continue;
      const site = this.sites.get(d.id); if (!site) continue;
      if (dist2(point, this.e.world.sitePosition(site)) <= (site.radius || 1.5) + radius) this.state.get(d.id).hits++;
    }
  }
  // What happens if the player uses this site now.
  interaction(id) {
    const nx = this.nextStage(id);
    if (!nx?.stage || !['interact', 'collect'].includes(nx.stage.type)) return null;
    const st = nx.stage, ok = evaluate(st.when, this.e), afford = !st.cost || canPay(st.cost, this.e.wallet, this.e.stock());
    return {
      id, verb: st.verb || (nx.key === 'investigate' ? 'Investigate' : 'Use'), range: st.range ?? this.def(id).interactRange ?? 8,
      ready: ok && afford, reason: !ok ? 'Needs ' + describe(st.when, this.e) : !afford ? 'Costs ' + formatCost(st.cost, this.e.wallet, this.e.catalog) : '',
      cost: st.cost ? formatCost(st.cost, this.e.wallet, this.e.catalog) : '',
    };
  }
  interact(id) {
    const it = this.interaction(id); if (!it) return { ok: false, reason: 'Nothing to do here' };
    if (!it.ready) return { ok: false, reason: it.reason };
    const st = this.nextStage(id).stage;
    if (st.cost && !pay(st.cost, this.e.wallet, this.e.stock(), 'discovery:' + id)) return { ok: false, reason: 'Cannot pay' };
    this.setState(id, this.stateIndex(id) + 1, 'interact');
    return { ok: true };
  }
  // Sites the player could use right now, nearest first.
  interactables(pos) {
    const out = [];
    for (const d of this.defs.values()) {
      const it = this.interaction(d.id); if (!it) continue;
      const site = this.sites.get(d.id); if (!site) continue;
      const dd = dist(pos, this.e.world.sitePosition(site)) - (site.radius || 0);
      if (dd <= it.range) out.push({ ...it, distance: dd, name: this.displayName(d.id) });
    }
    return out.sort((a, b) => a.distance - b.distance);
  }
  list() { return [...this.defs.values()].map(d => ({ id: d.id, def: d, state: this.stateName(d.id), index: this.stateIndex(d.id), name: this.displayName(d.id), identified: this.identified(d.id), complete: this.isComplete(d.id) })); }
  serialize() { const o = {}; for (const [id, st] of this.state) if (st.s > 0 || st.hits) o[id] = st; return o; }
  restore(o = {}) {
    for (const [id, st] of Object.entries(o)) if (this.state.has(id)) this.state.set(id, { s: st.s | 0, t: st.t || {}, rewarded: st.rewarded || [], hits: st.hits || 0 });
    // re-derive persistent effects of rewards already granted
    for (const [id, st] of this.state) for (const k of st.rewarded) applyEffects(this.def(id).rewards[STATES[k]], this.e, `discovery:${id}:${STATES[k]}`, { persistentOnly: true });
  }
}

export class Collectibles {
  constructor(e, def = {}) {
    this.e = e; this.cfg = { spawn: {}, types: [], ...def };
    this.types = new Map(this.cfg.types.map(t => [t.id, t]));
    this.active = []; this.found = {}; this.nextId = 1; this.spawnTimer = 0;
    this.rng = e.rng.fork('collectibles');
  }
  name(id) { return this.types.get(id)?.name || id; }
  value(t) { const v = t.value || {}; return Math.min(v.max ?? Infinity, Math.max(v.min ?? 0, Math.round((v.factor ?? 0) * (v.stat ? this.e.stats.get(v.stat) : 1) + (v.base ?? 0)))); }
  max() { return this.e.stats.get('collectibleSlots') || this.cfg.spawn.max || 0; }
  spawn() {
    if (!this.cfg.types.length) return false;
    const p = this.e.world.randomSpawnPoint?.(this.e.player.position, this.rng, this.cfg.spawn);
    if (!p) return false;
    const t = this.rng.weighted(this.cfg.types);
    const pos = Array.isArray(p) ? p : p.pos, anchor = Array.isArray(p) ? null : p.anchor;
    this.active.push({ id: this.nextId++, type: t.id, pos: [...pos], anchor, progress: 0, age: 0, spin: Math.round(this.rng.float() * 628) / 100 });
    return true;
  }
  update(dt) {
    const s = this.cfg.spawn;
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) { this.spawnTimer = s.interval ?? 6; if (this.active.length < this.max()) this.spawn(); }
    const p = this.e.player.position;
    for (let i = this.active.length - 1; i >= 0; i--) {
      const c = this.active[i]; c.age += dt;
      if (c.anchor) { const ap = this.e.world.anchorPosition?.(c.anchor); if (!ap) { this.active.splice(i, 1); this.collect(c.type, c.pos, 'player'); continue; } c.pos[0] = ap[0]; c.pos[1] = ap[1]; c.pos[2] = ap[2]; }
      if (s.despawnAfter && c.age > s.despawnAfter && c.progress === 0 && dist(c.pos, p) > (s.despawnDistance ?? 120)) this.active.splice(i, 1);
    }
  }
  fill() { let g = 0; while (this.active.length < this.max() && g++ < 200) if (!this.spawn()) break; }
  onExtraction(point, radius, power = 1, actor = 'player') {
    const h = this.cfg.hit || {};
    for (let i = this.active.length - 1; i >= 0; i--) {
      const c = this.active[i];
      if ((c.anchor ? dist(c.pos, point) : dist2(c.pos, point)) < (h.base ?? 1.3) + radius * (h.radiusFactor ?? 0.6)) {
        c.progress += power; this.e.events.emit('collectible:hit', c);
        if (c.progress >= (this.types.get(c.type).need ?? 1)) { this.active.splice(i, 1); this.collect(c.type, c.pos, actor); }
      }
    }
    const lucky = this.cfg.lucky;
    if (lucky && actor === 'player' && this.rng.float() < lucky.chance) this.collect(this.rng.pick(lucky.types), point, actor, true);
  }
  collect(type, pos, actor, lucky = false) {
    const t = this.types.get(type), v = this.value(t);
    this.e.wallet.earn(v, 'finds:' + type);
    this.found[type] = (this.found[type] || 0) + 1;
    this.e.count('finds', 1);
    if (t.rewards) applyEffects(t.rewards, this.e, 'collectible:' + type);
    this.e.events.emit('collectible:found', { type, def: t, value: v, pos, lucky, actor });
  }
  serialize() { return { active: this.active, found: this.found, nextId: this.nextId }; }
  restore(o = {}) { this.active = (o.active || []).filter(c => this.types.has(c.type)); this.found = o.found || {}; this.nextId = o.nextId || this.active.length + 1; }
}
