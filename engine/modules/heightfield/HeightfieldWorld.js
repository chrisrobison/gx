// A deformable heightfield with one resource stored as a depth layer over bedrock, ported from
// the original desert. Float64 grains per vertex, weighted excavation kernels, dirty regions for
// localised GPU updates, structures buried under generated mounds and uncovered by digging.
//
// world definition (game.json):
//   { adapter: 'heightfield', generator: 'sand-dunes', resource: 'sand', size: 161, cell: 3,
//     total: 1.08e12, params: {...generator params}, decor: {...}, colliders: [...], spawnRules }
// generator (registries.generators): { bed(x,z,params,seed), depth(x,z,params,seed),
//     decor?(world, rng) -> [{asset,x,z,rotation,scale,sink}], colliders?(world) -> [...] }

import { b64, unb64 } from '../../core/base64.js';
import { Accumulator } from '../../core/Quantity.js';
import { SpatialHash } from '../../world/SpatialHash.js';
import { Strata } from './Strata.js';
import { evaluate } from '../../core/Conditions.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const CH = 8; // chunk size in vertices for resource summaries

export class HeightfieldWorld {
  initialize(def, seed, ctx) {
    this.def = def; this.seed = seed; this.ctx = ctx;
    this.resource = def.resource || 'sand';
    this.N = def.size || 161; this.CELL = def.cell || 3; this.HALF = (this.N - 1) * this.CELL / 2; this.NV = this.N * this.N;
    this.gen = ctx.registries.generators.get(def.generator);
    this.params = def.params || {};
    this.bed = new Float32Array(this.NV); this.bedN = new Float32Array(this.NV);
    this.sand = new Float64Array(this.NV); this.sand0 = new Float64Array(this.NV); this.H = new Float32Array(this.NV);
    // optional: generators can precompute shared features (a river course) and name places
    if (this.gen.prepare) this.gen.prepare(this);
    this.sites = this.gen.sites ? this.gen.sites(this) || {} : {};
    if (def.materials) this.strata = new Strata(this, def, ctx.catalog);
    this.mounds = [];
    for (const d of ctx.discoveries || []) if (d.placement?.mound) { const [x, z] = this.placementXZ(d.placement); this.mounds.push({ x, z, h: d.placement.mound.height, r: d.placement.mound.radius, material: d.placement.mound.material, id: d.id }); }
    for (const m of def.mounds || []) this.mounds.push(m);
    this.generate(this.mounds);
    this.version = 0; this.changes = [];   // [version, [i0, i1, j0, j1]], newest last
    this.nc = Math.ceil(this.N / CH); this.chunks = new Float64Array(this.nc * this.nc);
    this.rebuildChunks();
    this.entities = []; this.index = new SpatialHash(24, { dims: 2, getPos: e => [e.x, 0, e.z] });
    if (this.gen.decor) for (const it of this.gen.decor(this, ctx.rng.fork('decor'))) { const e = { id: 'decor-' + this.entities.length, kind: 'decor', ...it }; this.entities.push(e); this.index.insert(e); }
    this.colliders = [...(def.colliders || []), ...(this.gen.colliders ? this.gen.colliders(this) : [])];
    for (const d of ctx.discoveries || []) for (const c of d.placement?.colliders || []) this.colliders.push({ ...c, x: d.placement.position[0] + (c.dx || 0), z: d.placement.position[2] + (c.dz || 0), top: c.top != null ? this.bedFn(d.placement.position[0], d.placement.position[2]) + c.top : undefined });
    this.KI = new Int32Array(4096); this.KW = new Float64Array(4096);
  }
  bedFn(x, z) { return this.gen.bed(x, z, this.params, this.seed, this); }
  // the ground as generated, before buried structures were covered (generators may provide
  // ground(); otherwise bedrock plus the generated depth)
  groundFn(x, z) { return this.gen.ground ? this.gen.ground(x, z, this.params, this.seed, this) : this.bedFn(x, z) + (this.gen.depth ? this.gen.depth(x, z, this.params, this.seed) : 0); }
  strataDims() { return { N: this.N, CELL: this.CELL, HALF: this.HALF, L: this.strata.L }; }
  // a placement's ground position: explicit, or a named site from the generator (plus offset)
  placementXZ(p) {
    if (p.site) { const s = this.sites[p.site]; if (!s) throw new Error(`No site "${p.site}" in this world (${Object.keys(this.sites).join(', ') || 'none'})`); return [s[0] + (p.offset?.[0] ?? 0), s[1] + (p.offset?.[2] ?? 0)]; }
    return [p.position[0], p.position[2]];
  }
  isEdge(idx) { const i = idx % this.N, j = (idx / this.N) | 0; return i === 0 || j === 0 || i === this.N - 1 || j === this.N - 1; }
  // Returns the initial depth field for a mound list; used for generation and legacy-save migration.
  depthField(mounds) {
    const { N, CELL, HALF } = this, out = new Float64Array(this.NV);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = -HALF + i * CELL, z = -HALF + j * CELL;
      let d = this.gen.depth(x, z, this.params, this.seed);
      for (const m of mounds) { const t = clamp(1 - Math.hypot(x - m.x, z - m.z) / m.r, 0, 1); d = Math.max(d, m.h * t * t * (3 - 2 * t)); }
      out[j * N + i] = d;
    }
    let sum = 0; for (let i = 0; i < this.NV; i++) if (!this.isEdge(i)) sum += out[i];
    return { depth: out, K: (this.def.total || 1e12) / sum };
  }
  generate(mounds) {
    const { N, CELL, HALF } = this;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const idx = j * N + i, x = -HALF + i * CELL, z = -HALF + j * CELL;
      this.bed[idx] = this.bedFn(x, z);
      this.bedN[idx] = this.gen.bedNoise ? this.gen.bedNoise(x, z, this.seed) : 0;
    }
    if (this.strata) {
      this.K = this.def.amountPerMeter ?? 1000;
      this.strata.build(mounds);
      for (let i = 0; i < this.NV; i++) { this.sand0[i] = this.sand[i]; this.H[i] = this.bed[i] + this.sand[i] / this.K; }
      const a = new Accumulator(); for (let i = 0; i < this.NV; i++) if (!this.isEdge(i)) a.add(this.sand0[i]);
      this.initialTotal = a.value;
      return;
    }
    const { depth, K } = this.depthField(mounds);
    this.K = K;
    for (let i = 0; i < this.NV; i++) { this.sand[i] = depth[i] * K; this.sand0[i] = this.sand[i]; this.H[i] = this.bed[i] + this.sand[i] / K; }
    const acc = new Accumulator(); for (let i = 0; i < this.NV; i++) if (!this.isEdge(i)) acc.add(this.sand0[i]);
    this.initialTotal = acc.value;
  }
  rebuildChunks() {
    this.chunks.fill(0);
    for (let idx = 0; idx < this.NV; idx++) if (!this.isEdge(idx)) this.chunks[this.chunkOf(idx)] += this.sand[idx];
  }
  chunkOf(idx) { const i = idx % this.N, j = (idx / this.N) | 0; return ((j / CH) | 0) * this.nc + ((i / CH) | 0); }
  update() {}
  dispose() { this.sand = this.sand0 = this.H = null; }

  // ---- geometry queries ----
  surfaceHeight(x, z) { return this.heightIn(this.H, x, z); }
  // the surface before anybody dug
  originalHeight(x, z) {
    if (!this.H0) { this.H0 = new Float32Array(this.NV); for (let i = 0; i < this.NV; i++) this.H0[i] = this.bed[i] + this.sand0[i] / this.K; }
    return this.heightIn(this.H0, x, z);
  }
  // how far something resting at height `base` has to fall because of digging at (x, z). Zero until
  // the ground is dug below both where it was and where the thing rests, so buried things stay put.
  dugBelow(x, z, base = Infinity) { return Math.max(0, Math.min(base, this.originalHeight(x, z)) - this.surfaceHeight(x, z)); }
  heightIn(H, x, z) {
    const { N, CELL, HALF } = this;
    const fx = (x + HALF) / CELL, fz = (z + HALF) / CELL;
    const i = clamp(Math.floor(fx), 0, N - 2), j = clamp(Math.floor(fz), 0, N - 2);
    const tx = clamp(fx - i, 0, 1), tz = clamp(fz - j, 0, 1), a = j * N + i;
    const h00 = H[a], h10 = H[a + 1], h01 = H[a + N], h11 = H[a + N + 1];
    return tx > tz ? h00 + tx * (h10 - h00) + tz * (h11 - h10) : h00 + tz * (h01 - h00) + tx * (h11 - h01);
  }
  depthAt(x, z) { const { N, CELL, HALF } = this, i = clamp(Math.round((x + HALF) / CELL), 0, N - 1), j = clamp(Math.round((z + HALF) / CELL), 0, N - 1); return this.sand[j * N + i] / this.K; }
  inBounds(x, z, margin = 1) { return Math.abs(x) <= this.HALF - margin && Math.abs(z) <= this.HALF - margin; }
  raycast(o, d, maxD) {
    let prev = 0;
    for (let t = 0.1; t <= maxD; t += 0.1) {
      const x = o[0] + d[0] * t, y = o[1] + d[1] * t, z = o[2] + d[2] * t;
      if (!this.inBounds(x, z)) return null;
      if (y <= this.surfaceHeight(x, z)) {
        let a = prev, b = t;
        for (let s = 0; s < 7; s++) { const m = (a + b) / 2; if (o[1] + d[1] * m <= this.surfaceHeight(o[0] + d[0] * m, o[2] + d[2] * m)) b = m; else a = m; }
        return { point: [o[0] + d[0] * b, o[1] + d[1] * b, o[2] + d[2] * b], distance: b, normal: [0, 1, 0], kind: 'ground' };
      }
      prev = t;
    }
    return null;
  }
  collide(pos, radius, feetY) {
    for (const c of this.colliders) {
      if (c.when && !evaluate(c.when, this.ctx.engine)) continue;    // not built yet
      if (c.top !== undefined && feetY > c.top - 0.3) continue;
      if (c.r !== undefined) {
        const dx = pos[0] - c.x, dz = pos[2] - c.z, d = Math.hypot(dx, dz), rr = c.r + radius;
        if (d < rr && d > 1e-4) { pos[0] = c.x + dx / d * rr; pos[2] = c.z + dz / d * rr; }
      } else if (c.box) {
        const [x0, z0, x1, z1] = c.box, a0 = x0 - radius, a1 = x1 + radius, b0 = z0 - radius, b1 = z1 + radius;
        if (pos[0] > a0 && pos[0] < a1 && pos[2] > b0 && pos[2] < b1) {
          const pen = [pos[0] - a0, a1 - pos[0], pos[2] - b0, b1 - pos[2]], m = Math.min(...pen), k = pen.indexOf(m);
          if (k === 0) pos[0] = a0; else if (k === 1) pos[0] = a1; else if (k === 2) pos[2] = b0; else pos[2] = b1;
        }
      }
    }
    const m = this.HALF - (this.def.edgeMargin ?? 4);
    pos[0] = clamp(pos[0], -m, m); pos[2] = clamp(pos[2], -m, m);
  }

  // ---- resources ----
  kernel(x, z, r) {
    const { N, CELL, HALF } = this, Rk = Math.max(r, CELL * 1.05);
    const i0 = Math.max(1, Math.floor((x - Rk + HALF) / CELL)), i1 = Math.min(N - 2, Math.ceil((x + Rk + HALF) / CELL));
    const j0 = Math.max(1, Math.floor((z - Rk + HALF) / CELL)), j1 = Math.min(N - 2, Math.ceil((z + Rk + HALF) / CELL));
    let n = 0, avail = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d = Math.hypot(-HALF + i * CELL - x, -HALF + j * CELL - z); if (d > Rk || n >= this.KI.length) continue;
      const w = 1 - d / Rk; this.KI[n] = j * N + i; this.KW[n] = w * w + 0.02; avail += this.sand[j * N + i]; n++;
    }
    return { n, avail, i0, i1, j0, j1 };
  }
  queryResources(region) {
    if (this.strata) {
      const k = this.kernel(region.center[0], region.center[2], region.radius), out = {}, st = this.strata;
      for (let q = 0; q < k.n; q++) { const b = this.KI[q] * st.L; for (let l = 0; l < st.L; l++) if (st.amt[b + l] > 0) { const r = st.materials[st.mat[b + l] - 1]; out[r] = (out[r] || 0) + st.amt[b + l]; } }
      return out;
    }
    return { [this.resource]: this.kernel(region.center[0], region.center[2], region.radius).avail };
  }
  vertexAt(x, z) { const { N, CELL, HALF } = this; return clamp(Math.round((z + HALF) / CELL), 0, N - 1) * N + clamp(Math.round((x + HALF) / CELL), 0, N - 1); }
  // layered worlds: the surface material at a point, and what lies beneath it
  materialAt(point) { if (!this.strata) return { resource: this.resource, thickness: this.depthAt(point[0], point[2]) }; const i = this.vertexAt(point[0], point[2]), t = this.strata.top(i); return t ? { resource: t.resource, thickness: t.amount / this.K, requires: this.strata.req[t.material] } : null; }
  // material within `depth` metres below the surface around a point: { resources, column }
  sample({ point, radius = 1, depth = 0.5 }) {
    const out = { resources: {}, column: [] };
    if (!this.strata) { out.resources[this.resource] = Math.min(this.depthAt(point[0], point[2]), depth) * this.K; return out; }
    const k = this.kernel(point[0], point[2], radius), st = this.strata, lim = depth * this.K;
    for (let q = 0; q < k.n; q++) {
      const b = this.KI[q] * st.L; let left = lim;
      for (let l = 0; l < st.L && left > 0; l++) { const a = st.amt[b + l]; if (a <= 0) continue; const t = Math.min(a, left), r = st.materials[st.mat[b + l] - 1]; out.resources[r] = (out.resources[r] || 0) + t * this.KW[q]; left -= t; }
    }
    out.column = st.column(this.vertexAt(point[0], point[2]));
    return out;
  }
  // Spade work (world.dig: "level"): the vertices within reach come down from the highest first
  // to a common level, so a trench gets a flat floor and advances at the depth it has.
  extractLevel(req) {
    const out = { removed: {}, affected: [], depleted: [], revealed: [] }, st = this.strata, caps = Strata.caps(req.capabilities), filter = req.resources || null;
    const { N, CELL, HALF, K } = this, [x, , z] = req.point, r = req.radius, at = [];
    for (let j = Math.max(1, Math.ceil((z - r + HALF) / CELL)); j <= Math.min(N - 2, Math.floor((z + r + HALF) / CELL)); j++)
      for (let i = Math.max(1, Math.ceil((x - r + HALF) / CELL)); i <= Math.min(N - 2, Math.floor((x + r + HALF) / CELL)); i++)
        if (Math.hypot(-HALF + i * CELL - x, -HALF + j * CELL - z) <= r) at.push([i, j]);
    if (!at.length) { const v = this.vertexAt(x, z); if (!this.isEdge(v)) at.push([v % N, (v / N) | 0]); }
    let blocked = null, avail = 0;
    const cells = at.map(([i, j]) => { const idx = j * N + i, a = st.accessible(idx, caps, filter); avail += a.amount; if (!a.amount && a.blocked) blocked ||= a.blocked; return { i, j, idx, a: a.amount, h: this.H[idx] }; });
    if (avail < Math.max(1e-9, (req.amount || 0) * 1e-6)) return blocked ? { ...out, reason: 'blocked', blocked: { requires: blocked } } : { ...out, reason: 'empty' };
    const amt = Math.min(req.amount, req.limit?.quantity ?? Infinity, req.limit?.mass ?? Infinity, avail); if (!(amt > 0)) return { ...out, reason: 'full' };
    const above = level => cells.reduce((s, c) => s + Math.min(c.a, Math.max(0, (c.h - level) * K)), 0);
    let lo = Math.min(...cells.map(c => c.h - c.a / K)), hi = Math.max(...cells.map(c => c.h));
    for (let n = 0; n < 50; n++) { const mid = (lo + hi) / 2; if (above(mid) > amt) lo = mid; else hi = mid; }
    let i0 = N, i1 = 0, j0 = N, j1 = 0;
    for (const c of cells) {
      const want = Math.min(c.a, Math.max(0, (c.h - hi) * K)); if (!(want > 0)) continue;
      const got = st.take(c.idx, want, caps, filter, out.removed);
      this.sand[c.idx] -= got; this.chunks[this.chunkOf(c.idx)] -= got; if (this.sand[c.idx] < 1e-9) this.sand[c.idx] = st.total(c.idx);
      i0 = Math.min(i0, c.i); i1 = Math.max(i1, c.i); j0 = Math.min(j0, c.j); j1 = Math.max(j1, c.j);
    }
    if (i1 >= i0) { this.touch(i0, i1, j0, j1); out.affected.push({ kind: 'region', bounds: [i0, i1, j0, j1] }); }
    return out;
  }
  extractStrata(req) {
    const out = { removed: {}, affected: [], depleted: [], revealed: [] }, st = this.strata, caps = Strata.caps(req.capabilities), filter = req.resources || null;
    const cat = this.ctx.catalog, lim = req.limit || {};
    const k = this.kernel(req.point[0], req.point[2], req.radius);
    let avail = 0, blocked = null; const acc = this.KACC || (this.KACC = new Float64Array(4096));
    for (let q = 0; q < k.n; q++) { const a = st.accessible(this.KI[q], caps, filter); acc[q] = a.amount; avail += a.amount; if (!a.amount && a.blocked && !blocked) blocked = a.blocked; }
    // a trace of material (a millionth of a scoop) counts as nothing to dig
    if (avail < Math.max(1e-9, (req.amount || 0) * 1e-6)) return blocked ? { ...out, reason: 'blocked', blocked: { requires: blocked } } : { ...out, reason: 'empty' };
    // capacity: the heaviest / bulkiest reachable material decides how much fits
    let mm = 0, vv = 0; for (let m = 0; m < st.materials.length; m++) { mm = Math.max(mm, cat.measure(st.materials[m], 'mass')); vv = Math.max(vv, cat.measure(st.materials[m], 'volume')); }
    const cap = Math.min(lim.quantity ?? Infinity, mm > 0 ? (lim.mass ?? Infinity) / mm : Infinity, vv > 0 ? (lim.volume ?? Infinity) / vv : Infinity);
    const amt = Math.min(req.amount, cap, avail); if (!(amt > 0)) return { ...out, reason: 'full' };
    let left = amt;
    for (let pass = 0; pass < 5 && left > 1e-9; pass++) {
      let W = 0; for (let q = 0; q < k.n; q++) if (acc[q] > 0) W += this.KW[q] * acc[q];
      if (W <= 0) break; const L0 = left;
      for (let q = 0; q < k.n; q++) {
        if (acc[q] <= 0) continue; const id = this.KI[q];
        const want = Math.min(acc[q], L0 * this.KW[q] * acc[q] / W), got = st.take(id, want, caps, filter, out.removed);
        acc[q] -= got; left -= got; this.chunks[this.chunkOf(id)] -= got; this.sand[id] -= got; if (this.sand[id] < 1e-9) this.sand[id] = st.total(id);
      }
    }
    if (left > 0 && left <= amt * 1e-9 + 1e-9) {
      let bi = -1, bv = 0; for (let q = 0; q < k.n; q++) if (acc[q] > bv) { bv = acc[q]; bi = q; }
      if (bi >= 0 && bv >= left) { const id = this.KI[bi], got = st.take(id, left, caps, filter, out.removed); this.sand[id] -= got; this.chunks[this.chunkOf(id)] -= got; left -= got; }
    }
    this.touch(k.i0, k.i1, k.j0, k.j1);
    out.affected.push({ kind: 'region', bounds: [k.i0, k.i1, k.j0, k.j1] });
    return out;
  }
  extract(req) {
    if (this.strata) return this.def.dig === 'level' ? this.extractLevel(req) : this.extractStrata(req);
    const out = { removed: {}, affected: [], depleted: [], revealed: [] };
    if (req.resources && !req.resources.includes(this.resource)) return { ...out, reason: 'empty' };
    const cat = this.ctx.catalog, res = this.resource;
    const lim = req.limit || {}, m = cat.measure(res, 'mass'), v = cat.measure(res, 'volume');
    const cap = Math.min(lim.quantity ?? Infinity, m > 0 ? (lim.mass ?? Infinity) / m : Infinity, v > 0 ? (lim.volume ?? Infinity) / v : Infinity);
    const k = this.kernel(req.point[0], req.point[2], req.radius);
    if (k.avail < 1e-6) return { ...out, reason: 'empty' };
    const amt = Math.min(req.amount, cap, k.avail); let left = amt;
    if (!(amt > 0)) return { ...out, reason: cap > 0 ? 'empty' : 'full' };
    const { KI, KW, sand } = this;
    for (let pass = 0; pass < 5 && left > 1e-9; pass++) {
      let W = 0; for (let q = 0; q < k.n; q++) { const s = sand[KI[q]]; if (s > 0) W += KW[q] * s; }
      if (W <= 0) break; const L = left;
      for (let q = 0; q < k.n; q++) {
        const id = KI[q], s = sand[id]; if (s <= 0) continue;
        let take = L * KW[q] * s / W; if (take > s) take = s;
        // take the dust left behind too, but only if what is still wanted covers it
        if (s - take < 1e-7 && s <= left) take = s;
        const nv = s - take, actual = take;
        sand[id] = nv; left -= actual; this.chunks[this.chunkOf(id)] -= actual;
      }
    }
    // floating-point residue: take it from the richest vertex so integer requests stay integers
    if (left > 0 && left <= amt * 1e-9 + 1e-9) {
      let bi = -1, bv = 0; for (let q = 0; q < k.n; q++) if (sand[KI[q]] > bv) { bv = sand[KI[q]]; bi = KI[q]; }
      if (bi >= 0 && bv >= left) { sand[bi] -= left; this.chunks[this.chunkOf(bi)] -= left; left = 0; }
    }
    const got = Math.max(0, amt - Math.max(0, left));
    this.touch(k.i0, k.i1, k.j0, k.j1);
    out.removed[res] = got;
    out.affected.push({ kind: 'region', bounds: [k.i0, k.i1, k.j0, k.j1] });
    return out;
  }
  touch(i0, i1, j0, j1) {
    const { N, H, bed, sand, K } = this;
    i0 = Math.max(0, i0); j0 = Math.max(0, j0); i1 = Math.min(N - 1, i1); j1 = Math.min(N - 1, j1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const idx = j * N + i; H[idx] = bed[idx] + sand[idx] / K; }
    this.markChanged([i0, i1, j0, j1]);
  }
  markChanged(region) { this.changes.push([++this.version, region]); if (this.changes.length > 256) this.changes.shift(); }
  // Vertex regions changed after version `since`. Every consumer keeps its own `since`, so any
  // number of them can follow the world; one too far behind is given the whole grid.
  changedSince(since) {
    if (since >= this.version) return [];
    if (!this.changes.length || this.changes[0][0] > since + 1) return [[0, this.N - 1, 0, this.N - 1]];
    return this.changes.filter(([v]) => v > since).map(([, region]) => region);
  }
  // Put material back (used when cargo is dropped). Only this world's resource is accepted.
  deposit(pos, resources) {
    if (this.strata) {
      const st = this.strata, k = this.kernel(pos[0], pos[2], 4), done = {};
      // spread over the kernel, but never as dust: vertices that would get under 2% of the heap
      // get nothing (their share goes to the others), so dumping cannot leave paper-thin layers
      let W = 0; for (let i = 0; i < k.n; i++) W += this.KW[i];
      let W2 = 0; for (let i = 0; i < k.n; i++) if (this.KW[i] / W >= 0.02) W2 += this.KW[i];
      for (const [r, q0] of Object.entries(resources)) {
        const m = st.index.get(r); if (m === undefined || !(q0 > 0)) continue;
        let put = 0; for (let i = 0; i < k.n; i++) { if (this.KW[i] / W < 0.02) continue; const a = st.cover(this.KI[i], m, q0 * this.KW[i] / W2); put += a; this.sand[this.KI[i]] += a; this.chunks[this.chunkOf(this.KI[i])] += a; }
        st.remaining[m] += put; if (put > 0) done[r] = put;
      }
      this.touch(k.i0, k.i1, k.j0, k.j1);
      return done;
    }
    const q = resources[this.resource] || 0; if (!(q > 0)) return {};
    const k = this.kernel(pos[0], pos[2], 4); let W = 0; for (let i = 0; i < k.n; i++) W += this.KW[i];
    for (let i = 0; i < k.n; i++) { const add = q * this.KW[i] / W; this.sand[this.KI[i]] += add; this.chunks[this.chunkOf(this.KI[i])] += add; }
    this.touch(k.i0, k.i1, k.j0, k.j1);
    return { [this.resource]: q };
  }
  // Add material on top of many vertices at once (falling snow, ash, silt): `amountAt(idx, x, z)`
  // gives the amount per vertex. Layered worlds only. Edge vertices are skipped (they are not
  // part of the playable world), and a full stack takes nothing, so the return value is exactly
  // what entered the world. One dirty region covers the whole touched area.
  accrete(resource, amountAt, placed = null) {
    const st = this.strata; if (!st) return 0;
    const m = st.index.get(resource); if (m === undefined) return 0;
    const { N, CELL, HALF } = this; let put = 0, i0 = N, i1 = -1, j0 = N, j1 = -1;
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
      const idx = j * N + i, q = amountAt(idx, -HALF + i * CELL, -HALF + j * CELL);
      if (!(q > 0)) continue;
      const a = st.cover(idx, m, q); if (!(a > 0)) continue;
      put += a; this.sand[idx] += a; this.chunks[this.chunkOf(idx)] += a; if (placed) placed(idx, a);
      if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j;
    }
    st.remaining[m] += put;
    if (i1 >= 0) this.touch(i0, i1, j0, j1);
    return put;
  }
  // Put material on one vertex (a thrown shovelful, a plow's bank). Layered worlds only; returns
  // what was placed (a full stack takes nothing).
  depositAt(idx, resources) {
    const st = this.strata; if (!st || this.isEdge(idx)) return {};
    const done = {};
    for (const [r, q] of Object.entries(resources)) {
      const m = st.index.get(r); if (m === undefined || !(q > 0)) continue;
      const a = st.cover(idx, m, q); if (!(a > 0)) continue;
      st.remaining[m] += a; this.sand[idx] += a; this.chunks[this.chunkOf(idx)] += a; done[r] = a;
    }
    const i = idx % this.N, j = (idx / this.N) | 0; this.touch(i, i, j, j);
    return done;
  }
  getRemainingResources() {
    if (this.strata) { const o = {}; this.strata.materials.forEach((r, i) => { o[r] = Math.max(0, this.strata.remaining[i]); }); return o; }
    const a = new Accumulator(); for (let i = 0; i < this.NV; i++) if (!this.isEdge(i)) a.add(this.sand[i]); return { [this.resource]: a.value };
  }
  remainingTotal() { return Object.values(this.getRemainingResources()).reduce((a, b) => a + b, 0); }
  metric(name) {
    if (name === 'removedFraction') return 1 - this.remainingTotal() / this.initialTotal;
    if (name === 'remaining') return this.remainingTotal();
    return 0;
  }
  findEntities(region, filter = null) {
    const out = this.index.query(region.center, region.radius, [], 4);
    return out.filter(e => Math.hypot(e.x - region.center[0], e.z - region.center[2]) <= region.radius + (e.radius || 0) && (!filter || filter(e)));
  }

  // ---- discoveries ----
  placeDiscovery(d) {
    const p = d.placement || {}, rng = this.ctx.rng.fork('site:' + d.id);
    let x, z;
    if (p.strategy === 'site' || p.site) [x, z] = this.placementXZ(p);
    else if (p.strategy === 'random') {
      for (let t = 0; t < 200; t++) {
        x = rng.range(-this.HALF + 20, this.HALF - 20); z = rng.range(-this.HALF + 20, this.HALF - 20);
        if (Math.hypot(x, z) >= (p.minDistance ?? 50) && this.depthAt(x, z) >= (p.minDepth ?? 0.5)) break;
      }
    } else if (p.position) { x = p.position[0]; z = p.position[2]; }
    else return null;
    const radius = p.radius ?? 2, idx = [];
    const { N, CELL, HALF } = this, er = p.exposureRadius ?? radius;
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) if (Math.hypot(-HALF + i * CELL - x, -HALF + j * CELL - z) <= Math.max(er, CELL * 0.75)) idx.push(j * N + i);
    let init = 0; for (const i of idx) init += this.sand0[i];
    return { id: d.id, x, z, radius, vertices: idx, initial: init, base: this.bedFn(x, z), kind: d.type };
  }
  sitePosition(site) { return [site.x, this.surfaceHeight(site.x, site.z), site.z]; }
  siteExposure(site) {
    if (!site?.vertices.length || site.initial <= 0) return 1;
    let now = 0; for (const i of site.vertices) now += this.sand[i];
    return Math.max(0, 1 - now / site.initial);
  }
  getDiscoverableEntities(region) {
    const out = [];
    for (const s of this.ctx.engine.discoveries.sites.values()) if (s && Math.hypot(s.x - region.center[0], s.z - region.center[2]) <= region.radius + s.radius) out.push(s);
    return out;
  }

  // ---- automation & collectibles ----
  // Options for layered worlds: capabilities (what the digger can reach), resources (only these
  // materials), weigh(x, z) -> preference (e.g. known gold grade from surveys; 0 = avoid).
  findExtractionTarget(from, opts = {}) {
    if (this.strata) return this.findStrataTarget(from, opts);
    const { range = Infinity, rng, home } = opts;
    const h = home || from, cands = [];
    const { nc, HALF, CELL } = this, span = CH * CELL;
    for (let cj = 0; cj < nc; cj++) for (let ci = 0; ci < nc; ci++) {
      const s = this.chunks[cj * nc + ci]; if (s < 1e-3) continue;
      const cx = -HALF + (ci + 0.5) * span, cz = -HALF + (cj + 0.5) * span, d = Math.hypot(cx - h[0], cz - h[2]);
      if (d <= range) cands.push({ ci, cj, d });
    }
    if (!cands.length) return null;
    cands.sort((a, b) => a.d - b.d);
    const c = cands[Math.floor((rng ? rng.float() : 0) * Math.min(6, cands.length))];
    let best = -1, bi = 0;
    for (let j = c.cj * CH; j < Math.min(this.N - 1, (c.cj + 1) * CH); j++) for (let i = c.ci * CH; i < Math.min(this.N - 1, (c.ci + 1) * CH); i++) {
      const idx = j * this.N + i; if (this.isEdge(idx)) continue;
      if (this.sand[idx] > best) { best = this.sand[idx]; bi = idx; }
    }
    if (best <= 0) return null;
    const x = -HALF + (bi % this.N) * CELL, z = -HALF + ((bi / this.N) | 0) * CELL;
    return { point: [x, this.surfaceHeight(x, z), z] };
  }
  findStrataTarget(from, { range = Infinity, rng, home, capabilities, resources, weigh, skip = null, avoidPoints = null, capacity = 0 } = {}) {
    const h = home || from, st = this.strata, caps = Strata.caps(capabilities), filter = resources || null;
    const { nc, HALF, CELL, N } = this, span = CH * CELL, cands = [];
    for (let cj = 0; cj < nc; cj++) for (let ci = 0; ci < nc; ci++) {
      if (this.chunks[cj * nc + ci] < 1e-3) continue;
      const cx = -HALF + (ci + 0.5) * span, cz = -HALF + (cj + 0.5) * span, d = Math.hypot(cx - h[0], cz - h[2]);
      if (d > range) continue;
      // a chunk is as good as the best spot in it (a rich bar need not sit at its centre): sampled
      // on a 4 x 4 grid, every second vertex
      let wgt = 1; if (weigh) { wgt = 0; for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) wgt = Math.max(wgt, weigh(cx + (a - 1.5) * span / 4, cz + (b - 1.5) * span / 4)); }
      if (!(wgt > 0)) continue;
      cands.push({ ci, cj, d, s: wgt / (d + 40) });
    }
    cands.sort((a, b) => (weigh ? b.s - a.s : a.d - b.d));
    const pick = Math.floor((rng ? rng.float() : 0) * Math.min(4, cands.length));
    for (let t = 0; t < Math.min(16, cands.length); t++) {
      const c = cands[(pick + t) % Math.min(16, cands.length)];
      let best = 0, bi = -1;
      for (let j = c.cj * CH; j < Math.min(N - 1, (c.cj + 1) * CH); j++) for (let i = c.ci * CH; i < Math.min(N - 1, (c.ci + 1) * CH); i++) {
        const idx = j * N + i; if (this.isEdge(idx)) continue;
        const x = -HALF + i * CELL, z = -HALF + j * CELL, a = st.accessible(idx, caps, filter, skip).amount; if (a <= 0) continue;
        // with a preference, more material than one load is no better (thick cover must not win)
        let sc = (weigh && capacity > 0 ? Math.min(a, capacity) : a) * (weigh ? Math.max(0, weigh(x, z)) : 1);
        if (avoidPoints) for (const p of avoidPoints) if (Math.abs(p[0] - x) < 6 && Math.abs(p[2] - z) < 6) { sc *= 0.02; break; }
        if (sc > best) { best = sc; bi = idx; }
      }
      if (bi >= 0) { const x = -HALF + (bi % N) * CELL, z = -HALF + ((bi / N) | 0) * CELL; return { point: [x, this.surfaceHeight(x, z), z] }; }
    }
    return null;
  }
  randomSpawnPoint(near, rng, cfg = {}) {
    for (let t = 0; t < 40; t++) {
      let x, z;
      if (rng.float() < (cfg.nearChance ?? 0.7)) { const a = rng.float() * Math.PI * 2, r = (cfg.near?.[0] ?? 22) + rng.float() * ((cfg.near?.[1] ?? 92) - (cfg.near?.[0] ?? 22)); x = near[0] + Math.cos(a) * r; z = near[2] + Math.sin(a) * r; }
      else { x = (rng.float() - 0.5) * (2 * this.HALF - 20); z = (rng.float() - 0.5) * (2 * this.HALF - 20); }
      if (!this.inBounds(x, z, 8)) continue;
      if (Math.hypot(x, z) < (cfg.exclusionRadius ?? 44) || Math.hypot(x - near[0], z - near[2]) < (cfg.minPlayerDistance ?? 16)) continue;
      if (this.depthAt(x, z) < (cfg.minDepth ?? 0.4)) continue;
      return [Math.round(x * 10) / 10, 0, Math.round(z * 10) / 10];
    }
    return null;
  }

  // ---- persistence: sparse diff against the deterministic initial world ----
  serialize() {
    if (this.strata) {
      const g = this.strata.serialize();
      if (g.dense) return { kind: 'heightfield', size: this.N, K: this.K, strata: { slots: g.slots, materials: g.materials, dense: true, am: b64(new Float64Array(g.am).buffer), mt: b64(new Uint8Array(g.mt).buffer) } };
      return { kind: 'heightfield', size: this.N, K: this.K, strata: { slots: g.slots, materials: g.materials, ix: b64(new Uint32Array(g.ix).buffer), am: b64(new Float64Array(g.am).buffer), mt: b64(new Uint8Array(g.mt).buffer) } };
    }
    const idx = [], val = [];
    for (let i = 0; i < this.NV; i++) { const d = this.sand0[i] - this.sand[i]; if (d !== 0) { idx.push(i); val.push(d); } }
    return { kind: 'heightfield', size: this.N, K: this.K, indices: b64(new Uint32Array(idx).buffer), removed: b64(new Float64Array(val).buffer) };
  }
  restore(s) {
    if (!s) return;
    if (s.kind !== 'heightfield' || s.size !== this.N) throw new Error('Saved world does not match this heightfield');
    if (Math.abs(s.K - this.K) > this.K * 1e-9) throw new Error('Saved world was generated with different terrain settings');
    if (this.strata) {
      if (!s.strata) throw new Error('Saved world has no geology for this layered world');
      this.strata.restore(s.strata, unb64);
      for (let i = 0; i < this.NV; i++) this.H[i] = this.bed[i] + this.sand[i] / this.K;
      this.rebuildChunks(); this.markChanged([0, this.N - 1, 0, this.N - 1]);
      return;
    }
    this.sand.set(this.sand0);
    const idx = new Uint32Array(unb64(s.indices)), val = new Float64Array(unb64(s.removed));
    if (idx.length !== val.length || idx.some(i => i >= this.NV) || val.some(v => !Number.isFinite(v))) throw new Error('Saved terrain is damaged');
    for (let k = 0; k < idx.length; k++) this.sand[idx[k]] = Math.max(0, this.sand0[idx[k]] - val[k]);
    for (let i = 0; i < this.NV; i++) this.H[i] = this.bed[i] + this.sand[i] / this.K;
    this.rebuildChunks(); this.markChanged([0, this.N - 1, 0, this.N - 1]);
  }
}
