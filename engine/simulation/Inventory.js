// Resource catalog and inventories. Quantities are numbers keyed by resource id; nothing
// is instantiated per unit, so an inventory can hold 1e15 grains as cheaply as 1.

import { clampQ } from '../core/Quantity.js';

export class ResourceCatalog {
  constructor(list = []) {
    this.map = new Map();
    for (const r of list) this.map.set(r.id, { unit: '', mass: 1, volume: 1, value: 0, rarity: 'common', category: 'raw', sellable: true, ...r });
  }
  get(id) { const r = this.map.get(id); if (!r) throw new Error(`Unknown resource "${id}"`); return r; }
  has(id) { return this.map.has(id); }
  name(id) { return this.map.get(id)?.name || id; }
  ids() { return [...this.map.keys()]; }
  // how much of a capacity measure one unit of a resource uses
  measure(id, type) { const r = this.get(id); return type === 'mass' ? r.mass : type === 'volume' ? r.volume : 1; }
  value(id) { return this.get(id).value || 0; }
}

// rules: [{ type: 'quantity'|'mass'|'volume', limit?: number, stat?: string, resources?: [ids], category?: string }]
// A rule without limit/stat is unbounded. Rules scoped by resources/category only count those.
export class Inventory {
  constructor({ id, catalog, rules = [], stats = null, accepts = null }) {
    this.id = id; this.catalog = catalog; this.rules = rules; this.stats = stats;
    this.accepts = accepts ? new Set(accepts) : null;
    this.amounts = new Map();
  }
  amount(id) { return this.amounts.get(id) || 0; }
  entries() { return [...this.amounts.entries()].filter(([, q]) => q > 0); }
  isEmpty() { for (const q of this.amounts.values()) if (q > 0) return false; return true; }
  applies(rule, id) {
    if (rule.resources && !rule.resources.includes(id)) return false;
    if (rule.category && this.catalog.get(id).category !== rule.category) return false;
    return true;
  }
  limit(rule) { return rule.stat ? (this.stats ? this.stats.get(rule.stat) : Infinity) : rule.limit ?? Infinity; }
  used(rule) {
    let s = 0;
    for (const [id, q] of this.amounts) if (q > 0 && this.applies(rule, id)) s += q * this.catalog.measure(id, rule.type);
    return s;
  }
  // Max quantity of `id` that still fits.
  room(id) {
    if (this.accepts && !this.accepts.has(id)) return 0;
    let r = Infinity;
    for (const rule of this.rules) {
      if (!this.applies(rule, id)) continue;
      const m = this.catalog.measure(id, rule.type);
      if (m > 0) r = Math.min(r, Math.max(0, this.limit(rule) - this.used(rule)) / m);
    }
    return r;
  }
  // Free capacity per measure, used to bound extraction requests: { quantity, mass, volume }.
  // A limit scoped to some resources counts when `ids` (what is about to come in) include one.
  freeCapacity(ids = null) {
    const out = { quantity: Infinity, mass: Infinity, volume: Infinity };
    for (const rule of this.rules) if (!this.scoped(rule) || ids?.some(id => this.applies(rule, id))) out[rule.type] = Math.min(out[rule.type], Math.max(0, this.limit(rule) - this.used(rule)));
    return out;
  }
  scoped(rule) { return !!(rule.resources || rule.category); }
  fillFraction() {
    let f = 0;
    for (const rule of this.rules) { const L = this.limit(rule); if (Number.isFinite(L) && L > 0) f = Math.max(f, this.used(rule) / L); }
    return Math.min(1, f);
  }
  // full means nothing more fits at all, so a limit on only some resources does not count
  isFull(eps = 1e-9) { return this.rules.some(rule => { const L = this.limit(rule); return !this.scoped(rule) && Number.isFinite(L) && this.used(rule) >= L * (1 - eps) - 1e-9; }); }
  // Returns the quantity actually added. force ignores capacity (used for explicit grants).
  add(id, q, { force = false } = {}) {
    if (!(q > 0)) return 0;
    this.catalog.get(id);
    const take = force ? q : Math.min(q, this.room(id));
    if (take > 0) this.amounts.set(id, clampQ(this.amount(id) + take));
    return take;
  }
  remove(id, q) {
    const have = this.amount(id), take = Math.min(have, Math.max(0, q));
    if (take > 0) { const left = have - take; if (left <= have * 1e-15) this.amounts.delete(id); else this.amounts.set(id, left); }
    return take;
  }
  // Conserving transfer; returns the quantity moved.
  transfer(to, id, q = Infinity) {
    const n = Math.min(this.amount(id), q, to.room(id));
    if (!(n > 0)) return 0;
    const removed = this.remove(id, n), added = to.add(id, removed, { force: true });
    return added;
  }
  transferAll(to, filter = null) {
    const moved = {};
    for (const [id] of this.entries()) {
      if (filter && !filter(id)) continue;
      const n = this.transfer(to, id); if (n > 0) moved[id] = n;
    }
    return moved;
  }
  // Explicit consumption (recipes, selling, losses). Returns what was removed.
  take(cost) {
    for (const [id, q] of Object.entries(cost)) if (this.amount(id) < q - 1e-9) return null;
    for (const [id, q] of Object.entries(cost)) this.remove(id, q);
    return cost;
  }
  has(cost) { return Object.entries(cost).every(([id, q]) => this.amount(id) >= q - 1e-9); }
  serialize() { return Object.fromEntries(this.entries()); }
  restore(o = {}) { this.amounts.clear(); for (const [id, q] of Object.entries(o)) if (this.catalog.has(id) && q > 0 && q < Infinity) this.amounts.set(id, q); }
}
