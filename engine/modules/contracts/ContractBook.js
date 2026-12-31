// Contracted ground: areas that pay for every kilogram of material that leaves them, measured as
// a mass balance (what was there + what has been added - what is there now), so hands, machines
// and anything else are paid the same way, and material put back is a debt worked off before pay
// resumes. An area kept clear also earns a bonus by the minute.
//
// A game subclasses this, calls claim() for each area, and calls settle() on its own clock.
// Contract: { id, rate, bonus?, start?, tech?, flag? }. Config: openFraction.
// Hooks: isClear(idx) is required; onSigned, onCleared, onOpened, whileOpen and measured are not.

const DUST = 1e-6;                      // kg: below this a change is rounding, not work

export class ContractBook {
  constructor(e, cfg) {
    this.e = e; this.cfg = cfg; this.acc = 0; this.list = []; this.byId = new Map();
    this.of = new Int16Array(e.world.NV).fill(-1);      // vertex -> index in list
    this.saved = ['active', 'mass', 'added', 'owed', 'debt', 'paid', 'removed', 'bonusPaid', 'open', 'clear', 'everOpen'];
  }
  // an area is the inner vertices `covers(x, z)` accepts that no earlier contract has
  claim(def, covers, extra = {}) {
    const w = this.e.world, ci = this.list.length, verts = [];
    for (let j = 1; j < w.N - 1; j++) for (let i = 1; i < w.N - 1; i++) {
      const idx = j * w.N + i;
      if (this.of[idx] < 0 && covers(-w.HALF + i * w.CELL, -w.HALF + j * w.CELL)) { verts.push(idx); this.of[idx] = ci; }
    }
    const c = { id: def.id, def, verts: Int32Array.from(verts), active: false, mass: 0, added: 0, owed: 0, debt: 0, paid: 0, removed: 0, bonusPaid: 0, open: 0, clear: 0, everOpen: false, ...extra };
    this.list.push(c); this.byId.set(c.id, c);
    return c;
  }
  isActive(c) { const d = c.def; return !!(d.start || (d.tech && this.e.tech.has(d.tech)) || (d.flag && this.e.flags[d.flag])); }
  massOf(c) { const s = this.e.world.sand; let m = 0; for (const i of c.verts) m += s[i]; return m; }
  pay() { return this.e.stats.get('contractPay') || 1; }
  contractAt(x, z) { const ci = this.of[this.e.world.vertexAt(x, z)]; return ci >= 0 ? this.list[ci] : null; }
  // material that arrived by itself (weather, growth) and so is work still to be done
  addedAt(idx, amount) { const ci = this.of[idx]; if (ci >= 0) this.list[ci].added += amount; }

  // measure every active contract and pay it; `seconds` since the last call
  settle(seconds) {
    const e = this.e;
    for (const c of this.list) {
      if (!c.active) {
        if (!this.isActive(c)) continue;
        c.active = true; c.mass = this.massOf(c); c.added = 0; this.onSigned(c);
      }
      const mass = this.massOf(c), removed = c.mass + c.added - mass;
      c.mass = mass; c.added = 0;
      if (removed > DUST) {
        const net = Math.max(0, removed - c.debt); c.debt = c.debt - removed > DUST ? c.debt - removed : 0;
        if (net > 0) { c.removed += net; c.owed += net * c.def.rate * this.pay(); this.onCleared(c, net); }
      } else if (removed < -DUST) c.debt += -removed;
      let clear = 0; for (const i of c.verts) if (this.isClear(i)) clear++;
      c.clear = c.verts.length ? clear / c.verts.length : 0;
      this.measured(c);
      if (c.clear >= (this.cfg.openFraction ?? 0.9)) {
        const bonus = (c.def.bonus || 0) / 60 * seconds * this.pay();
        c.open += seconds; c.owed += bonus; c.bonusPaid += bonus; this.whileOpen(c, seconds);
        if (!c.everOpen) { c.everOpen = true; this.onOpened(c); }
      }
      if (c.owed >= 0.01) { e.wallet.earn(c.owed, 'contracts'); e.count('contracts:earned', c.owed); c.paid += c.owed; c.owed = 0; }
    }
  }
  isOpen(c) { return c.active && c.clear >= (this.cfg.openFraction ?? 0.9); }
  isClear() { throw new Error('A contract book has to say what clear ground is'); }
  onSigned() {}
  onCleared() {}
  onOpened() {}
  whileOpen() {}
  measured() {}

  serialize() { return { acc: this.acc, contracts: Object.fromEntries(this.list.map(c => [c.id, Object.fromEntries(this.saved.map(k => [k, c[k]]))])) }; }
  restore(s) {
    if (!s) return;
    this.acc = s.acc || 0;
    for (const c of this.list) Object.assign(c, s.contracts?.[c.id] || {});
  }
}
