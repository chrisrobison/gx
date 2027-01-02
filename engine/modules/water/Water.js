// Surface water on a heightfield world: the "virtual pipes" shallow-water model. Each grid point
// holds a depth, and pipes to its four neighbours carry water towards lower surfaces. Because the
// ground is the world's live heightfield, digging a channel leads water into it and piling spoil
// across a stream dams it.
//
//   "systems": { "water": {} }      // { settle?: steps run before a new game, soak?: m/s, flow?: speed-up }
//
// The world generator says where the water comes from:
//   water(world) -> { fill(x, z) -> surface level or null,   // what is wet at the start
//                     heads:   [{ x, z, level }],            // held at a level (river in and out)
//                     springs: [{ x, z, rate, id? }] }        // cubic metres a second; spring(id).off stops one
// Water is not mass-conserving at heads (they are the rest of the river); everywhere else it is,
// apart from a slow soak that dries up stray films.

import { b64, unb64 } from '../../core/base64.js';

const DT = 0.1, G = 9.8, DAMP = 0.86, FILM = 0.004, SOAK = 0.0015;
export const WET = 0.06; // metres of water worth seeing, panning in or listening to

export class Water {
  constructor(engine, cfg = {}) {
    const w = engine.world;
    if (!w.gen?.water) throw new Error('The "water" system needs a world generator with water()');
    this.e = engine; this.w = w; this.cfg = cfg;
    this.d = new Float32Array(w.NV); this.f = new Float32Array(w.NV * 4);
    this.acc = 0; this.version = 0;
    const src = w.gen.water(w);
    this.fillAt = src.fill;
    const at = p => w.vertexAt(p.x, p.z);
    this.heads = (src.heads || []).map(p => ({ i: at(p), level: p.level }));
    this.springs = (src.springs || []).map(p => ({ i: at(p), rate: p.rate, id: p.id, off: false }));
    w.water = this;
  }
  newGame() {
    const { w, d } = this, { N, CELL, HALF } = w;
    d.fill(0); this.f.fill(0);
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
      const idx = j * N + i, level = this.fillAt(-HALF + i * CELL, -HALF + j * CELL);
      if (level !== null) d[idx] = Math.max(0, level - w.H[idx]);
    }
    for (let k = 0; k < (this.cfg.settle ?? 300); k++) this.step();
  }
  update(dt) {
    this.acc += dt;
    while (this.acc >= DT) { this.acc -= DT; this.step(); }
  }
  step() {
    const { w, d, f } = this, { N, CELL, H } = w, area = CELL * CELL, push = DT * G * CELL * (this.cfg.flow ?? 1), off = [-1, 1, -N, N];
    for (const h of this.heads) d[h.i] = Math.max(0, h.level - H[h.i]);
    for (const s of this.springs) if (!s.off) d[s.i] += s.rate * DT / area;
    // how much each wet point wants to send each way
    for (let j = 1; j < N - 1; j++) for (let i = 1, c = j * N + 1; i < N - 1; i++, c++) {
      const q = c * 4;
      if (d[c] <= FILM) { f[q] = f[q + 1] = f[q + 2] = f[q + 3] = 0; continue; }
      // deeper water carries more, so a stream settles to a steady depth
      const top = H[c] + d[c], g = push * Math.min(2, d[c]);
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        const n = c + off[k], x = n % N, edge = x === 0 || x === N - 1 || n < N || n >= N * (N - 1);
        const v = edge ? 0 : Math.max(0, f[q + k] * DAMP + g * (top - H[n] - d[n]));
        f[q + k] = v; sum += v;
      }
      const have = d[c] * area / DT; // never send more than is there
      if (sum > have) { const s = have / sum; f[q] *= s; f[q + 1] *= s; f[q + 2] *= s; f[q + 3] *= s; }
    }
    for (let j = 1; j < N - 1; j++) for (let i = 1, c = j * N + 1; i < N - 1; i++, c++) {
      const q = c * 4;
      for (let k = 0; k < 4; k++) if (f[q + k] > 0) { const m = f[q + k] * DT / area; d[c] -= m; d[c + off[k]] += m; }
    }
    const soak = (this.cfg.soak ?? SOAK) * DT;
    for (let c = 0; c < d.length; c++) if (d[c] > 0 && d[c] < 0.12) d[c] = Math.max(0, d[c] - soak);
    this.version++;
  }
  // ---- taking and putting water, in cubic metres (buckets, pumps, siphons) ----
  cellsNear(x, z, radius) {
    const { N, CELL, HALF } = this.w, r = Math.max(radius, CELL * 0.75), out = [];
    for (let j = Math.max(1, Math.ceil((z - r + HALF) / CELL)); j <= Math.min(N - 2, Math.floor((z + r + HALF) / CELL)); j++)
      for (let i = Math.max(1, Math.ceil((x - r + HALF) / CELL)); i <= Math.min(N - 2, Math.floor((x + r + HALF) / CELL)); i++)
        if (Math.hypot(-HALF + i * CELL - x, -HALF + j * CELL - z) <= r) out.push(j * N + i);
    return out;
  }
  // takes up to `volume` from the deepest water within `radius`; returns what came out
  take(x, z, volume, radius = 1) {
    const d = this.d, area = this.w.CELL * this.w.CELL;
    let left = volume;
    for (const c of this.cellsNear(x, z, radius).sort((a, b) => d[b] - d[a])) {
      if (!(left > 0)) break;
      const before = d[c]; d[c] = Math.max(0, before - left / area);
      left -= (before - d[c]) * area;
    }
    if (left < volume) this.version++;
    return volume - Math.max(0, left);
  }
  add(x, z, volume) {
    if (!(volume > 0)) return 0;
    this.d[this.w.vertexAt(x, z)] += volume / (this.w.CELL * this.w.CELL); this.version++;
    return volume;
  }
  // ---- queries ----
  spring(id) { return this.springs.find(s => s.id === id); }
  depthAt(x, z) { return this.d[this.w.vertexAt(x, z)]; }
  near(x, z, within) {
    const { N, CELL, HALF } = this.w, r = Math.max(within, CELL * 0.75);
    for (let j = Math.max(0, Math.ceil((z - r + HALF) / CELL)); j <= Math.min(N - 1, Math.floor((z + r + HALF) / CELL)); j++)
      for (let i = Math.max(0, Math.ceil((x - r + HALF) / CELL)); i <= Math.min(N - 1, Math.floor((x + r + HALF) / CELL)); i++)
        if (this.d[j * N + i] > WET && Math.hypot(-HALF + i * CELL - x, -HALF + j * CELL - z) <= r) return true;
    return false;
  }
  // current at a grid point, metres a second
  flow(c, out = [0, 0]) {
    const { f, w } = this, N = w.N, q = c * 4, d = this.d[c];
    const i = c % N, j = (c / N) | 0;
    if (d < WET || i === 0 || j === 0 || i === N - 1 || j === N - 1) { out[0] = out[1] = 0; return out; }
    const k = 0.5 / (w.CELL * d);
    out[0] = (f[q + 1] - f[q] + f[(c - 1) * 4 + 1] - f[(c + 1) * 4]) * k;
    out[1] = (f[q + 3] - f[q + 2] + f[(c - N) * 4 + 3] - f[(c + N) * 4 + 2]) * k;
    return out;
  }
  // ---- persistence: depths and currents of the wet points, so a restored game carries on exactly
  serialize() {
    const { d, f } = this, at = [];
    for (let c = 0; c < d.length; c++) if (d[c] > 0 || f[c * 4] || f[c * 4 + 1] || f[c * 4 + 2] || f[c * 4 + 3]) at.push(c);
    const v = new Float32Array(at.length * 5);
    at.forEach((c, k) => { v[k * 5] = d[c]; v.set(f.subarray(c * 4, c * 4 + 4), k * 5 + 1); });
    return { acc: this.acc, at: b64(new Uint32Array(at).buffer), v: b64(v.buffer) };
  }
  restore(s) {
    if (!s) return this.newGame(); // a save from before the water flowed
    this.d.fill(0); this.f.fill(0); this.acc = s.acc || 0;
    const at = new Uint32Array(unb64(s.at)), v = new Float32Array(unb64(s.v));
    at.forEach((c, k) => { if (c < this.d.length) { this.d[c] = v[k * 5]; this.f.set(v.subarray(k * 5 + 1, k * 5 + 5), c * 4); } });
    this.version++;
  }
}
