// Technology dependency graph and equipment slots.
//
// Node: { id, name, description, track?, tier?, branch?, requires?: [techIds], conditions?: condition,
//         cost: { currencyOrResource: n }, costScale? (repeatables), repeatable?, maxLevel?,
//         exclusiveGroup?, locked? (needs an unlock-technology effect), hidden? (not listed until
//         available), effects: [...] }
// Tracks with ladder:true are presented as the original linear upgrade ladders; the data is the
// same graph (each tier requires the previous one).

import { evaluate, describe } from '../core/Conditions.js';
import { applyEffects, describeEffects } from '../core/Effects.js';
import { canPay, pay, formatCost } from './Economy.js';

export class TechTree {
  constructor(e, def = {}) {
    this.e = e;
    this.tracks = def.tracks || [];
    this.nodes = new Map((def.nodes || []).map(n => [n.id, { requires: [], effects: [], cost: {}, ...n }]));
    this.levels = new Map(); this.unlocked = new Set(); this.history = [];
  }
  node(id) { const n = this.nodes.get(id); if (!n) throw new Error(`Unknown technology "${id}"`); return n; }
  name(id) { return this.nodes.get(id)?.name || id; }
  level(id) { return this.levels.get(id) || 0; }
  has(id) { return this.level(id) > 0; }
  maxLevel(n) { return n.repeatable ? n.maxLevel ?? Infinity : 1; }
  cost(id) {
    const n = this.node(id), k = Math.pow(n.costScale ?? 1, this.level(id)), out = {};
    for (const [r, v] of Object.entries(n.cost)) out[r] = Math.round(v * k * 100) / 100;
    return out;
  }
  isUnlocked(id) { return !this.node(id).locked || this.unlocked.has(id); }
  excludedBy(id) {
    const g = this.node(id).exclusiveGroup;
    if (!g) return null;
    for (const [oid, l] of this.levels) if (l > 0 && oid !== id && this.nodes.get(oid)?.exclusiveGroup === g) return oid;
    return null;
  }
  prereqsMet(id) {
    const n = this.node(id);
    return this.isUnlocked(id) && !this.excludedBy(id) && n.requires.every(r => this.has(r)) && evaluate(n.conditions, this.e);
  }
  // owned | available | locked | hidden | excluded
  status(id) {
    const n = this.node(id);
    if (this.level(id) >= this.maxLevel(n)) return 'owned';
    if (this.excludedBy(id)) return 'excluded';
    if (this.prereqsMet(id)) return 'available';
    if ((n.locked && !this.unlocked.has(id)) || n.hidden) return 'hidden';
    return 'locked';
  }
  canBuy(id) { return this.status(id) === 'available' && canPay(this.cost(id), this.e.wallet, this.e.stock()); }
  missing(id) {
    const n = this.node(id), out = n.requires.filter(r => !this.has(r)).map(r => this.name(r));
    if (n.conditions && !evaluate(n.conditions, this.e)) out.push(describe(n.conditions, this.e));
    return out;
  }
  buy(id, { free = false } = {}) {
    if (this.status(id) !== 'available') return false;
    const cost = this.cost(id);
    if (!free && !pay(cost, this.e.wallet, this.e.stock(), 'tech:' + id)) return false;
    const lvl = this.level(id) + 1;
    this.levels.set(id, lvl);
    this.history.push({ id, level: lvl, t: Math.round(this.e.time * 10) / 10 });
    applyEffects(this.node(id).effects, this.e, `tech:${id}#${lvl}`);
    this.e.count('tech:bought', 1);
    this.e.events.emit('tech:acquired', { id, level: lvl, node: this.node(id), cost: free ? {} : cost });
    return true;
  }
  unlock(id) { if (!this.unlocked.has(id)) { this.unlocked.add(id); this.e.events.emit('tech:unlocked', id); } }
  ladder(track) { return [...this.nodes.values()].filter(n => n.track === track).sort((a, b) => (a.tier ?? 0) - (b.tier ?? 0)); }
  ladderPosition(track) {
    const l = this.ladder(track); let cur = null;
    for (const n of l) if (this.has(n.id)) cur = n;
    return { current: cur, next: l.find(n => !this.has(n.id)) || null, all: l };
  }
  describeEffects(id) { return describeEffects(this.node(id).effects, this.e); }
  costText(id) { return formatCost(this.cost(id), this.e.wallet, this.e.catalog); }
  serialize() { return { levels: Object.fromEntries(this.levels), unlocked: [...this.unlocked], history: this.history }; }
  // Persistent effects are re-derived from purchase history in order.
  restore(o = {}) {
    this.levels = new Map(Object.entries(o.levels || {}).filter(([id]) => this.nodes.has(id)));
    this.unlocked = new Set(o.unlocked || []); this.history = (o.history || []).filter(h => this.nodes.has(h.id));
    for (const h of this.history) applyEffects(this.node(h.id).effects, this.e, `tech:${h.id}#${h.level}`, { persistentOnly: true });
  }
}

// Equipment items fill slots. Equipping replaces the previous item's stat modifiers.
// Item: { id, name, slot, tier?, description, stats: {stat: value}, effects?: [...], visual?: {...} }
export class Equipment {
  constructor(e, items = []) {
    this.e = e; this.items = new Map(items.map(i => [i.id, i])); this.slots = {};
  }
  item(id) { const i = this.items.get(id); if (!i) throw new Error(`Unknown equipment "${id}"`); return i; }
  name(id) { return this.items.get(id)?.name || id; }
  equipped(slot) { const id = this.slots[slot]; return id ? this.items.get(id) : null; }
  equip(id) {
    const it = this.item(id), src = 'equip:' + it.slot;
    this.e.stats.removeSource(src);
    for (const [stat, value] of Object.entries(it.stats || {})) this.e.stats.addModifier({ stat, op: 'set', value, source: src, priority: it.tier ?? 0 });
    applyEffects((it.effects || []).filter(x => x.type.endsWith('-stat')), this.e, src);
    this.slots[it.slot] = id;
    this.e.events.emit('equipment:changed', { slot: it.slot, item: it });
  }
  serialize() { return { ...this.slots }; }
}
