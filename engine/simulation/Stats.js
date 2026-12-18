// Player (and global) statistics with ordered modifiers.
//
// Order of application, for one stat:
//   1. base value from the game definition (player.stats)
//   2. "set"      replaces the base. If several exist, the highest priority wins; ties go to
//                 the most recently added. (Equipment ladders use set with priority = tier.)
//   3. "add"      all summed
//   4. "multiply" all multiplied
//   5. "override" forces the final value (highest priority, then most recent). Rare.
//   6. clamp to the stat definition's min/max
// value = override ?? clamp((set ?? base + Σadd) × Πmultiply)

export class StatBlock {
  constructor(base = {}, defs = {}) {
    this.base = { ...base }; this.defs = defs;
    this.mods = []; this.seq = 0; this.cache = new Map(); this.listeners = new Set();
  }
  addModifier({ stat, op, value, source, priority = 0 }) {
    if (!['set', 'add', 'multiply', 'override'].includes(op)) throw new Error(`Bad stat op ${op}`);
    this.mods.push({ stat, op, value, source, priority, seq: this.seq++ });
    this.cache.delete(stat); this.changed(stat);
  }
  removeSource(source) {
    const hit = new Set();
    this.mods = this.mods.filter(m => (m.source === source ? (hit.add(m.stat), false) : true));
    for (const s of hit) { this.cache.delete(s); this.changed(s); }
  }
  clearModifiers() { this.mods = []; this.cache.clear(); this.changed('*'); }
  changed(stat) { for (const fn of this.listeners) fn(stat); }
  get(stat) {
    if (this.cache.has(stat)) return this.cache.get(stat);
    let set = null, ovr = null, add = 0, mul = 1;
    for (const m of this.mods) {
      if (m.stat !== stat) continue;
      if (m.op === 'set') { if (!set || m.priority > set.priority || (m.priority === set.priority && m.seq > set.seq)) set = m; }
      else if (m.op === 'override') { if (!ovr || m.priority > ovr.priority || (m.priority === ovr.priority && m.seq > ovr.seq)) ovr = m; }
      else if (m.op === 'add') add += m.value;
      else mul *= m.value;
    }
    let v = ovr ? ovr.value : ((set ? set.value : (this.base[stat] ?? this.defs[stat]?.default ?? 0)) + add) * mul;
    const d = this.defs[stat];
    if (d) { if (d.min != null && v < d.min) v = d.min; if (d.max != null && v > d.max) v = d.max; }
    this.cache.set(stat, v);
    return v;
  }
  label(stat) { return this.defs[stat]?.label || stat; }
  names() { return [...new Set([...Object.keys(this.base), ...Object.keys(this.defs), ...this.mods.map(m => m.stat)])]; }
  snapshot() { const o = {}; for (const n of this.names()) o[n] = this.get(n); return o; }
}
