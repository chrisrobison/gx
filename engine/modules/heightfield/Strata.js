// Strata: optional geological layers for a HeightfieldWorld.
//
// A plain heightfield holds one material (sand) as a depth over bedrock. With `materials` in the
// world definition, every vertex instead holds a short stack of slots, top to bottom, each a
// material (a resource id) and an amount. The heightfield's `sand` array stays the total of the
// stack, so terrain deformation, rendering and saving of heights work unchanged.
//
//   "world": { "adapter": "heightfield", "generator": "my-geology",
//              "materials": ["topsoil", "gravel-low", "clay", "quartz-ore"],
//              "layers": 6, "amountPerMeter": 16000, ... }
//
// The generator then provides `column(x, z, params, seed, world)` returning [[resourceId,
// thicknessInMeters], ...] from the top down (at most `layers` entries). Extraction digs from the
// top: a slot whose resource has `requires` (e.g. { "rockPower": 1 }) stops the dig at that
// vertex unless the digger's capabilities meet it, so tools decide which materials are reachable.
// Everything removed is reported per resource; nothing is created or lost.

import { Accumulator } from '../../core/Quantity.js';

export class Strata {
  constructor(world, def, catalog) {
    this.w = world; this.L = Math.max(1, Math.min(12, def.layers ?? 6));
    this.materials = def.materials.slice(); this.index = new Map(this.materials.map((r, i) => [r, i]));
    if (this.materials.length > 250) throw new Error('A heightfield supports at most 250 materials');
    const n = world.NV * this.L;
    this.amt = new Float64Array(n); this.mat = new Uint8Array(n); this.amt0 = null; this.mat0 = null;
    this.req = this.materials.map(r => catalog.get(r)?.requires || null);
    this.remaining = new Float64Array(this.materials.length);
    this.compactFull = !!def.compactLayers;
  }
  id(midx) { return this.materials[midx]; }
  meets(req, caps) { if (!req) return true; for (const [k, v] of Object.entries(req)) if (!(caps(k) >= v)) return false; return true; }
  static caps(c) { return typeof c === 'function' ? c : (k => c?.[k] ?? 0); }

  // build the initial stacks; mounds (buried structures) add a cover slot of their material
  build(mounds) {
    const w = this.w, { N, CELL, HALF, L } = w.strataDims(), gen = w.gen, K = w.K;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const idx = j * N + i, x = -HALF + i * CELL, z = -HALF + j * CELL;
      const col = gen.column(x, z, w.params, w.seed, w) || [];
      let k = 0;
      for (const [rid, th] of col) {
        if (k >= L) break;
        const m = this.index.get(rid); if (m === undefined) throw new Error(`Generator produced unknown material "${rid}"`);
        if (!(th > 0)) continue;
        this.mat[idx * L + k] = m + 1; this.amt[idx * L + k] = th * K; k++;
      }
      for (const md of mounds) {
        const t = Math.max(0, Math.min(1, 1 - Math.hypot(x - md.x, z - md.z) / md.r)); if (t <= 0) continue;
        const h = md.h * t * t * (3 - 2 * t), m = this.index.get(md.material ?? this.materials[0]) ?? 0;
        this.cover(idx, m, h * K);
      }
    }
    this.amt0 = this.amt.slice(); this.mat0 = this.mat.slice();
    this.recount();
  }
  // put an amount of material on top of a vertex's stack
  cover(idx, m, amount) {
    const L = this.L, b = idx * L;
    if (this.mat[b] === m + 1 || this.amt[b] <= 0) { this.mat[b] = m + 1; this.amt[b] += amount; return amount; }
    if (this.compactFull && this.amt[b + L - 1] > 0) this.compact(idx);   // slivers left by digging take slots: squeeze them out (world.compactLayers)
    if (this.mat[b] === m + 1 || this.amt[b] <= 0) { this.mat[b] = m + 1; this.amt[b] += amount; return amount; }
    if (this.amt[b + L - 1] > 0) return 0;           // stack full: nothing deposited here
    for (let k = L - 1; k > 0; k--) { this.amt[b + k] = this.amt[b + k - 1]; this.mat[b + k] = this.mat[b + k - 1]; }
    this.mat[b] = m + 1; this.amt[b] = amount; return amount;
  }
  // drop near-empty slots (rounding residue from digging) and merge neighbours of the same
  // material; the dropped residue is far below anything a tool can see and is not counted
  compact(idx, eps = 1e-6) {
    const L = this.L, b = idx * L; let w = 0;
    for (let k = 0; k < L; k++) {
      const a = this.amt[b + k], m = this.mat[b + k]; if (!m) continue; if (!(a > eps)) { this.drop(idx, m - 1, a); continue; }
      if (w > 0 && this.mat[b + w - 1] === m) this.amt[b + w - 1] += a; else { this.amt[b + w] = a; this.mat[b + w] = m; w++; }
    }
    for (let k = w; k < L; k++) { this.amt[b + k] = 0; this.mat[b + k] = 0; }
  }
  // a sliver leaves every total that counted it
  drop(idx, m, a) {
    const w = this.w; if (!w.isEdge(idx)) this.remaining[m] -= a;
    w.sand[idx] -= a; if (w.chunks) w.chunks[w.chunkOf(idx)] -= a;
  }
  // turn some of one material into another in place (snow packing into ice, sediment
  // compacting): the mass stays, only what it is changes; returns the amount converted
  // `above`: the converted part goes on top of what is left instead (a thaw's glaze forms on the
  // surface; packing happens from below)
  convert(idx, from, to, amount, above = false) {
    const L = this.L, b = idx * L; let left = amount;
    for (let k = 0; k < L && left > 0; k++) {
      if (this.mat[b + k] !== from + 1 || !(this.amt[b + k] > 0)) continue;
      const t = Math.min(this.amt[b + k], left); left -= t;
      if (t >= this.amt[b + k]) this.mat[b + k] = to + 1;       // the whole slot changes
      else {
        if (above) {
          if (k > 0 && this.mat[b + k - 1] === to + 1) { this.amt[b + k] -= t; this.amt[b + k - 1] += t; continue; }
          if (this.amt[b + L - 1] > 0) { left += t; break; }
          for (let j = L - 1; j > k; j--) { this.amt[b + j] = this.amt[b + j - 1]; this.mat[b + j] = this.mat[b + j - 1]; }
          this.amt[b + k + 1] -= t; this.amt[b + k] = t; this.mat[b + k] = to + 1; break;
        }
        // split the slot: the converted part goes underneath (packing happens from below)
        const below = k + 1 < L && this.amt[b + k + 1] > 0 ? k + 1 : -1;
        if (below >= 0 && this.mat[b + below] === to + 1) { this.amt[b + k] -= t; this.amt[b + below] += t; }
        else if (this.amt[b + L - 1] > 0) { left += t; break; }  // stack full: leave it
        else { for (let j = L - 1; j > k + 1; j--) { this.amt[b + j] = this.amt[b + j - 1]; this.mat[b + j] = this.mat[b + j - 1]; } this.amt[b + k] -= t; this.amt[b + k + 1] = t; this.mat[b + k + 1] = to + 1; }
      }
    }
    const done = amount - left; this.remaining[from] -= done; this.remaining[to] += done;
    return done;
  }
  total(idx) { let s = 0; const b = idx * this.L; for (let k = 0; k < this.L; k++) s += this.amt[b + k]; return s; }
  recount() {
    const w = this.w; this.remaining.fill(0);
    const acc = this.materials.map(() => new Accumulator());
    for (let idx = 0; idx < w.NV; idx++) {
      w.sand[idx] = this.total(idx);
      if (w.isEdge(idx)) continue;
      const b = idx * this.L; for (let k = 0; k < this.L; k++) if (this.amt[b + k] > 0) acc[this.mat[b + k] - 1].add(this.amt[b + k]);
    }
    acc.forEach((a, i) => { this.remaining[i] = a.value; });
  }
  // what a digger with these capabilities can reach at a vertex, from the top down; materials in
  // `skip` (overburden) can be dug through but do not count towards the amount
  accessible(idx, caps, filter, skip = null) {
    const L = this.L, b = idx * L; let s = 0, blocked = null;
    for (let k = 0; k < L; k++) {
      const a = this.amt[b + k]; if (a <= 0) continue;
      const m = this.mat[b + k] - 1;
      if (!this.meets(this.req[m], caps)) { blocked = this.req[m]; break; }
      if (filter && !filter.includes(this.materials[m])) break;
      if (!skip || !skip.includes(this.materials[m])) s += a;
    }
    return { amount: s, blocked };
  }
  // remove up to `amount` from the top of a vertex; tallies what was removed
  take(idx, amount, caps, filter, removed) {
    const L = this.L, b = idx * L; let left = amount;
    for (let k = 0; k < L && left > 0; k++) {
      const a = this.amt[b + k]; if (a <= 0) continue;
      const m = this.mat[b + k] - 1;
      if (!this.meets(this.req[m], caps) || (filter && !filter.includes(this.materials[m]))) break;
      let t = Math.min(a, left); if (a - t < 1e-7 && a <= left) t = a;     // as in the plain heightfield: dust only within the request
      const nv = a - t;
      this.amt[b + k] = nv; if (nv === 0) this.mat[b + k] = 0;
      left -= t; this.remaining[m] -= t;
      const rid = this.materials[m]; removed[rid] = (removed[rid] || 0) + t;
    }
    // keep the stack packed so slot 0 is always the surface
    if (this.amt[b] <= 0) this.pack(idx);
    return amount - left;
  }
  pack(idx) {
    const L = this.L, b = idx * L; let w = 0;
    for (let k = 0; k < L; k++) if (this.amt[b + k] > 0) { if (w !== k) { this.amt[b + w] = this.amt[b + k]; this.mat[b + w] = this.mat[b + k]; } w++; }
    for (let k = w; k < L; k++) { this.amt[b + k] = 0; this.mat[b + k] = 0; }
  }
  top(idx) { const b = idx * this.L; for (let k = 0; k < this.L; k++) if (this.amt[b + k] > 0) return { slot: k, resource: this.materials[this.mat[b + k] - 1], amount: this.amt[b + k], material: this.mat[b + k] - 1 }; return null; }
  // the stack at a vertex as [{ resource, top, thickness }] in metres below the surface
  column(idx) {
    const out = [], b = idx * this.L, K = this.w.K; let d = 0;
    for (let k = 0; k < this.L; k++) { const a = this.amt[b + k]; if (a <= 0) continue; const th = a / K; out.push({ resource: this.materials[this.mat[b + k] - 1], top: d, thickness: th }); d += th; }
    return out;
  }
  // persistence: changed slots only
  // (when most slots have changed, as when snow falls everywhere, the whole arrays are cheaper
  // than indices: `dense` saves them without indices)
  serialize() {
    let changed = 0; for (let s = 0; s < this.amt.length; s++) if (this.amt[s] !== this.amt0[s] || this.mat[s] !== this.mat0[s]) changed++;
    if (changed > this.amt.length * 0.6) return { slots: this.L, materials: this.materials.length, dense: true, am: this.amt, mt: this.mat };
    const ix = [], am = [], mt = [];
    for (let s = 0; s < this.amt.length; s++) if (this.amt[s] !== this.amt0[s] || this.mat[s] !== this.mat0[s]) { ix.push(s); am.push(this.amt[s]); mt.push(this.mat[s]); }
    return { slots: this.L, materials: this.materials.length, ix, am, mt };
  }
  restore(s, unpack) {
    if (!s) return;
    const damaged = () => { throw new Error('Saved geology is damaged'); };
    if (s.slots !== this.L || s.materials !== this.materials.length) throw new Error('Saved geology does not match this world');
    const check = (am, mt) => { if (am.some(v => !(v >= 0) || v === Infinity) || mt.some(v => v > this.materials.length)) damaged(); };
    const read = (Type, text) => { try { return new Type(unpack(text)); } catch { return damaged(); } };
    this.amt.set(this.amt0); this.mat.set(this.mat0);
    if (s.dense) {
      const am = read(Float64Array, s.am), mt = read(Uint8Array, s.mt);
      if (am.length !== this.amt.length || mt.length !== this.mat.length) damaged();
      check(am, mt); this.amt.set(am); this.mat.set(mt); this.recount(); return;
    }
    const ix = read(Uint32Array, s.ix), am = read(Float64Array, s.am), mt = read(Uint8Array, s.mt);
    if (am.length !== ix.length || mt.length !== ix.length || ix.some(i => i >= this.amt.length)) damaged();
    check(am, mt);
    for (let k = 0; k < ix.length; k++) { this.amt[ix[k]] = am[k]; this.mat[ix[k]] = mt[k]; }
    this.recount();
  }
}
