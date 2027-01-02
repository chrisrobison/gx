// Renders a HeightfieldWorld: the deformable terrain (localised row uploads from the world's
// dirty regions), the outer ring of dunes past the edge, decor entities, the dig reticle and a
// minimap layer of remaining material.

import { M4, trs } from '../../rendering/Geometry.js';
import { SceneCommon } from '../../rendering/SceneCommon.js';
import { evaluate } from '../../core/Conditions.js';
import { fbm } from '../../core/Random.js';

export class HeightfieldView {
  constructor(game) {
    this.g = game; this.e = game.engine; this.w = game.engine.world; this.r = game.renderer;
    this.common = new SceneCommon(game, this);
    const { N, NV } = this.w;
    // layered worlds colour the surface by its top material
    const T = this.e.def.presentation?.terrain || {};
    if (this.w.strata) this.r.setMaterialPalette(this.w.strata.materials.map(r => T.materials?.[r] || this.e.catalog.get(r).color || [0.6, 0.52, 0.42]));
    if (this.w.strata) this.r.setMaterialTextures?.(this.w.strata.materials.map(r => (T.textures || []).findIndex(t => t.materials.includes(r))));
    this.outerMat = this.w.strata && T.outerMaterial ? this.w.strata.index.get(T.outerMaterial) + 1 : 0;
    this.decorChunks = null; this.decorDirty = new Set();
    this.layers = [];          // extra things to draw with the terrain ({ draw(model) }), added by modules
    // a game that shades dug and heaped ground (presentation.terrain.dug) gets the change in height
    this.dug = !!T.dug;
    this.TV = new Float32Array(NV * 9);
    for (let i = 0; i < NV; i++) this.fill(i);
    const ix = new Uint16Array((N - 1) * (N - 1) * 6); let k = 0;
    for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const a = j * N + i; ix[k++] = a; ix[k++] = a + 1; ix[k++] = a + N + 1; ix[k++] = a; ix[k++] = a + N + 1; ix[k++] = a + N; }
    this.terrain = this.r.mesh(this.TV, ix, true);
    this.seen = this.w.version;
    if (this.e.def.presentation?.terrain?.outerRing !== false) this.outer = this.buildOuter();
    this.ringBuf = this.r.mesh(new Float32Array(48 * 6 * 9), null, true);
    this.ringData = new Float32Array(48 * 6 * 9);
    // minimap layer
    this.mapCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    if (this.mapCanvas) { this.mapCanvas.width = this.mapCanvas.height = N; this.mapCtx = this.mapCanvas.getContext('2d'); this.mapImg = this.mapCtx.createImageData(N, N); }
    this.mapSeen = -1; this.mapAt = 0;
  }
  ground(x, z) { return this.w.surfaceHeight(x, z); }
  anchor(b) {
    const w = this.w;
    // discovery buildings sit on bedrock (the default), on the original ground ("onGround") or on
    // the current surface ("onSurface")
    if (b.discovery) {
      const s = this.e.discoveries.site(b.discovery), x = s.x + (b.offset?.[0] ?? 0), z = s.z + (b.offset?.[2] ?? 0), up = b.offset?.[1] ?? 0;
      if (b.onGround) return this.resting(b, x, w.groundFn(x, z), z, up);
      if (b.onSurface) return this.resting(b, x, w.originalHeight(x, z), z, up);
      return [x, w.bedFn(s.x, s.z) + up, z];
    }
    // a named site from the world generator (river crossings, waterfalls...), on the ground
    if (b.site) {
      const [x, z] = w.placementXZ({ site: b.site, offset: b.offset }), up = b.offset?.[1] ?? 0;
      if (b.onBedrock) return [x, w.bedFn(x, z) + up, z];
      return this.resting(b, x, b.onGround ? w.groundFn(x, z) : w.originalHeight(x, z), z, up);
    }
    // position y is absolute unless the building stands on the bedrock or on the ground
    const p = b.position || [0, 0, 0];
    if (b.onSurface) return this.resting(b, p[0], w.originalHeight(p[0], p[2]), p[2], p[1]);
    return [p[0], b.onBedrock ? w.bedFn(p[0], p[2]) : p[1], p[2]];
  }
  // something standing on the ground at `base` falls by the deepest digging under its footprint
  resting(b, x, base, z, up = 0) {
    const [x0, x1, z0, z1] = this.g.assets.footprint(b.asset), a = b.rotation?.[1] || 0, c = Math.cos(a), s = Math.sin(a), k = (b.scale || 1) * 0.8;
    const nx = Math.max(2, Math.ceil((x1 - x0) * k / this.w.CELL)), nz = Math.max(2, Math.ceil((z1 - z0) * k / this.w.CELL));
    let drop = this.w.dugBelow(x, z, base);
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
      const lx = (x0 + (x1 - x0) * i / nx) * k, lz = (z0 + (z1 - z0) * j / nz) * k;
      drop = Math.max(drop, this.w.dugBelow(x + lx * c + lz * s, z - lx * s + lz * c, base));
    }
    return [x, base - drop + up, z];
  }
  fill(idx) {
    const w = this.w, { N, CELL, HALF, H } = w, i = idx % N, j = (idx / N) | 0, o = idx * 9, TV = this.TV;
    const hl = H[i > 0 ? idx - 1 : idx], hr = H[i < N - 1 ? idx + 1 : idx], hd = H[j > 0 ? idx - N : idx], hu = H[j < N - 1 ? idx + N : idx];
    const sx = (i > 0 && i < N - 1) ? 2 * CELL : CELL, sz = (j > 0 && j < N - 1) ? 2 * CELL : CELL;
    const nx = (hl - hr) / sx, nz = (hd - hu) / sz, l = Math.hypot(nx, 1, nz);
    TV[o] = -HALF + i * CELL; TV[o + 1] = H[idx]; TV[o + 2] = -HALF + j * CELL;
    TV[o + 3] = nx / l; TV[o + 4] = 1 / l; TV[o + 5] = nz / l;
    TV[o + 6] = w.sand[idx] / w.K; TV[o + 7] = this.dug ? w.originalHeight(TV[o], TV[o + 2]) - H[idx] : w.bedN[idx]; TV[o + 8] = w.strata ? (w.strata.top(idx)?.material ?? -1) + 1 : 0;
  }
  syncTerrain() {
    const w = this.w, N = w.N;
    const changed = w.changedSince(this.seen);
    if (!changed.length) return;
    this.seen = w.version;
    let J0 = N, J1 = -1;
    for (const [i0, i1, j0, j1] of changed) {
      if (this.decorChunks) this.markDecor(i0, i1, j0, j1);
      const a0 = Math.max(0, i0 - 1), a1 = Math.min(N - 1, i1 + 1), b0 = Math.max(0, j0 - 1), b1 = Math.min(N - 1, j1 + 1);
      for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) this.fill(j * N + i);
      J0 = Math.min(J0, b0); J1 = Math.max(J1, b1);
    }
    this.common.groundChanged();
    this.r.updateMesh(this.terrain, this.TV.subarray(J0 * N * 9, (J1 + 1) * N * 9), J0 * N * 9);
  }
  buildOuter() {
    const w = this.w, { N, CELL, HALF } = w, per = [];
    for (let i = 0; i < N - 1; i++) per.push(i);
    for (let j = 0; j < N - 1; j++) per.push(j * N + N - 1);
    for (let i = N - 1; i > 0; i--) per.push((N - 1) * N + i);
    for (let j = N - 1; j > 0; j--) per.push(j * N);
    const OFF = [0, 8, 20, 40, 70, 110, 170, 260, 400, 600, 900, 1400], P = per.length, R = OFF.length;
    const pos = new Float32Array(P * R * 3), nor = new Float32Array(P * R * 3);
    // Layered generators can supply column() without a depth() function.
    const far = w.gen.far ?? ((x, z) => w.gen.depth?.(x, z, w.params, w.seed) ?? 0);
    for (let k = 0; k < R; k++) for (let p = 0; p < P; p++) {
      const idx = per[p], bx = -HALF + (idx % N) * CELL, bz = -HALF + ((idx / N) | 0) * CELL, s = (HALF + OFF[k]) / HALF;
      const x = bx * s, z = bz * s, t = Math.min(1, OFF[k] / 90), tt = t * t * (3 - 2 * t);
      const f = (fbm(x * 0.004, z * 0.004, 3, w.seed) - 0.5) * 6 + far(x, z, w.seed) * (1.6 + Math.min(OFF[k], 500) / 160);
      const o = (k * P + p) * 3; pos[o] = x; pos[o + 1] = k === 0 ? w.H[idx] : w.H[idx] + (f - w.H[idx]) * tt; pos[o + 2] = z;
    }
    const ix = [];
    for (let k = 0; k < R - 1; k++) for (let p = 0; p < P; p++) { const p1 = (p + 1) % P, a = k * P + p, b = k * P + p1, c = (k + 1) * P + p1, d = (k + 1) * P + p; ix.push(a, b, c, a, c, d); }
    for (let t = 0; t < ix.length; t += 3) {
      const [a, b, c] = [ix[t] * 3, ix[t + 1] * 3, ix[t + 2] * 3];
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
      for (const q of [a, b, c]) { nor[q] += nx; nor[q + 1] += ny; nor[q + 2] += nz; }
    }
    const v = new Float32Array(P * R * 9);
    for (let q = 0; q < P * R; q++) { const l = Math.hypot(nor[q * 3], nor[q * 3 + 1], nor[q * 3 + 2]) || 1; v.set([pos[q * 3], pos[q * 3 + 1], pos[q * 3 + 2], nor[q * 3] / l, nor[q * 3 + 1] / l, nor[q * 3 + 2] / l, 6, this.dug ? 0 : 0.5, this.outerMat || 0], q * 9); }
    return this.r.mesh(v, new Uint16Array(ix));
  }
  update(dt) { this.common.update(dt); }
  draw(dt, target, targetOk) {
    const r = this.r, I = M4.I(), cam = r.cam.pos;
    this.syncTerrain();
    r.draw(this.terrain, I, 1); if (this.outer) r.draw(this.outer, I, 1);
    this.common.drawBuildings(false);
    if (this.w.entities.length > 60) this.drawDecorBatched(cam);
    else for (const d of this.w.entities) {
      if (Math.abs(d.x - cam[0]) > 380 || Math.abs(d.z - cam[2]) > 380) continue;
      this.g.assets.draw(d.asset, trs(d.x, (d.onBed ? this.w.bedFn(d.x, d.z) : this.w.surfaceHeight(d.x, d.z)) - (d.sink || 0) * (d.scale ?? 1), d.z, d.rotation ?? d.rot ?? 0, 0, 0, d.scale));
    }
    this.common.drawCollectibles((x, z) => this.ground(x, z));
    this.common.drawAgents(dt);
    this.g.drawRide();
    for (const l of this.layers) l.draw(I);
    this.common.drawBuildings(true);
    if (target) this.drawRing(target, targetOk);
    this.common.drawParticles();
    return this.common.drawGlints((x, z) => this.ground(x, z));
  }
  // Many static decor objects (forests, boulders) are merged into one mesh per 48 m chunk, rebuilt
  // only when the ground under a chunk changes: a few draw calls instead of hundreds.
  buildDecor() {
    const w = this.w, S = 48, cpu = new Map(), chunks = new Map();
    const parts = id => { if (!cpu.has(id)) cpu.set(id, this.g.assets.buildParts(id).filter(p => p.mb?.count && !p.kind).map(p => ({ data: p.mb.data(), mode: p.mode ?? 0, emis: p.emis || [0, 0, 0], alpha: p.alpha ?? 1 }))); return cpu.get(id); };
    for (const d of w.entities) { const k = Math.floor((d.x + w.HALF) / S) + ',' + Math.floor((d.z + w.HALF) / S); if (!chunks.has(k)) chunks.set(k, { items: [], meshes: new Map(), x: 0, z: 0 }); chunks.get(k).items.push(d); }
    // items anchored to the ground under the deposit (`onBed`, e.g. trees in falling snow) never
    // move, so their chunks are never rebuilt when the surface changes
    for (const c of chunks.values()) { c.x = c.items.reduce((a, d) => a + d.x, 0) / c.items.length; c.z = c.items.reduce((a, d) => a + d.z, 0) / c.items.length; c.fixed = c.items.every(d => d.onBed); }
    this.decorParts = parts; this.decorChunks = chunks; this.decorSize = S;
    for (const c of chunks.values()) this.buildDecorChunk(c);
  }
  buildDecorChunk(c) {
    // one mesh for each way of drawing: parts that glow or are see-through cannot be merged with the rest
    const groups = new Map();
    for (const d of c.items) for (const p of this.decorParts(d.asset)) {
      const key = `${p.mode}|${p.emis}|${p.alpha}`;
      if (!groups.has(key)) groups.set(key, { style: p, arrays: [], n: 0 });
      const g = groups.get(key); g.arrays.push([d, p.data]); g.n += p.data.length;
    }
    for (const [key, g] of groups) {
      const out = this.mergeDecor(g.arrays, g.n), have = c.meshes.get(key);
      if (have) this.r.replaceMesh(have.mesh, out); else c.meshes.set(key, { mesh: this.r.mesh(out, null, true), style: g.style });
    }
  }
  mergeDecor(arrays, n) {
    const w = this.w, out = new Float32Array(n); let o = 0;
    for (const [d, a] of arrays) {
      const M = trs(d.x, (d.onBed ? w.bedFn(d.x, d.z) : w.surfaceHeight(d.x, d.z)) - (d.sink || 0) * (d.scale ?? 1), d.z, d.rotation ?? d.rot ?? 0, 0, 0, d.scale);
      for (let i = 0; i < a.length; i += 9, o += 9) {
        const x = a[i], y = a[i + 1], z = a[i + 2], nx = a[i + 3], ny = a[i + 4], nz = a[i + 5];
        out[o] = M[0] * x + M[4] * y + M[8] * z + M[12]; out[o + 1] = M[1] * x + M[5] * y + M[9] * z + M[13]; out[o + 2] = M[2] * x + M[6] * y + M[10] * z + M[14];
        const l = Math.hypot(M[0] * nx + M[4] * ny + M[8] * nz, M[1] * nx + M[5] * ny + M[9] * nz, M[2] * nx + M[6] * ny + M[10] * nz) || 1;
        out[o + 3] = (M[0] * nx + M[4] * ny + M[8] * nz) / l; out[o + 4] = (M[1] * nx + M[5] * ny + M[9] * nz) / l; out[o + 5] = (M[2] * nx + M[6] * ny + M[10] * nz) / l;
        out[o + 6] = a[i + 6]; out[o + 7] = a[i + 7]; out[o + 8] = a[i + 8];
      }
    }
    return out;
  }
  markDecor(i0, i1, j0, j1) {
    const w = this.w, S = this.decorSize, x0 = -w.HALF + i0 * w.CELL, x1 = -w.HALF + i1 * w.CELL, z0 = -w.HALF + j0 * w.CELL, z1 = -w.HALF + j1 * w.CELL;
    for (let a = Math.floor((x0 + w.HALF) / S); a <= Math.floor((x1 + w.HALF) / S); a++) for (let b = Math.floor((z0 + w.HALF) / S); b <= Math.floor((z1 + w.HALF) / S); b++) this.decorDirty.add(a + ',' + b);
  }
  drawDecorBatched(cam) {
    if (!this.decorChunks) this.buildDecor();
    for (const k of this.decorDirty) { const c = this.decorChunks.get(k); if (c && !c.fixed) this.buildDecorChunk(c); }
    this.decorDirty.clear();
    const I = M4.I(), far = (this.e.def.presentation?.decorDistance ?? 420) + this.decorSize;
    const near = [...this.decorChunks.values()].filter(c => Math.hypot(c.x - cam[0], c.z - cam[2]) < far);
    // solid parts first, then the see-through ones over them
    for (const seeThrough of [false, true]) {
      if (seeThrough) this.r.transparent?.(true);
      for (const c of near) for (const { mesh, style } of c.meshes.values()) if ((style.alpha < 1) === seeThrough) this.r.draw(mesh, I, style.mode, style.emis, style.alpha);
      if (seeThrough) this.r.transparent?.(false);
    }
  }
  drawRing(target, ok) {
    const r = Math.max(0.22, this.e.stats.get('extractionRadius')), col = ok ? [1, 0.97, 0.85] : [1, 0.35, 0.25], d = this.ringData, w = this.w; let k = 0;
    for (let s = 0; s < 48; s++) {
      const a = s / 48 * 6.283, b = (s + 1) / 48 * 6.283;
      const pts = [[a, r], [b, r], [b, r * 0.88], [a, r * 0.88]].map(([an, rr]) => { const x = target.point[0] + Math.cos(an) * rr, z = target.point[2] + Math.sin(an) * rr; return [x, w.surfaceHeight(x, z) + 0.03 + r * 0.01, z]; });
      for (const q of [0, 1, 2, 0, 2, 3]) { d.set([...pts[q], 0, 1, 0, ...col], k); k += 9; }
    }
    this.r.replaceMesh(this.ringBuf, d);
    this.r.transparent(true); this.r.draw(this.ringBuf, M4.I(), 3, [0, 0, 0], ok ? 0.75 : 0.6); this.r.transparent(false);
  }
  agentWorkFx(a) { this.g.particles.burst(0, [a.pos[0], this.w.surfaceHeight(a.pos[0], a.pos[2]) + 0.1, a.pos[2] - 0.6], 3, { speed: 2, up: 2.5, life: 0.8, size: 0.08, col: [0.93, 0.78, 0.5], spread: 1 }); }
  // minimap: one pixel per vertex
  mapLayer() {
    // redrawn whenever the ground has changed, but not more than twice a second
    if (this.mapCtx && this.mapSeen !== this.w.version && performance.now() - this.mapAt >= 500) {
      this.mapSeen = this.w.version; this.mapAt = performance.now(); const w = this.w, d = this.mapImg.data, P = this.e.def.presentation?.terrain || {}, gc = P.grassCenter || [1e9, 1e9];
      // map colours (0-255), overridable with presentation.map
      const MC = { material: [246, 214, 150], deep: [196, 144, 80], bare: [150, 96, 70], center: [150, 140, 80], centerRadius: 34, water: [60, 150, 165], ...(this.e.def.presentation?.map || {}) };
      for (let i = 0; i < w.NV; i++) {
        const dep = w.sand[i] / w.K, o = i * 4, x = -w.HALF + (i % w.N) * w.CELL, z = -w.HALF + ((i / w.N) | 0) * w.CELL;
        let c;
        if (w.strata) { const t = w.strata.top(i); const col = t ? (P.materials?.[t.resource] || this.e.catalog.get(t.resource).color || [0.6, 0.52, 0.42]) : (P.rock || [0.5, 0.48, 0.45]); const k = t ? 1 - Math.min(0.25, (w.sand[i] / w.K) * 0.03) : 0.8; c = col.map(v => v * 255 * k); }
        else if (dep < 0.03) c = Math.hypot(x - gc[0], z - gc[1]) < (P.grassRadius || 0) ? MC.water : Math.hypot(x, z) < MC.centerRadius ? MC.center : MC.bare;
        else { const t = Math.min(1, dep / 10); c = [0, 1, 2].map(k => MC.material[k] + (MC.deep[k] - MC.material[k]) * t); }
        d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2];
        d[o + 3] = 255;
      }
      this.mapCtx.putImageData(this.mapImg, 0, 0);
    }
    const H = this.w.HALF;
    return { canvas: this.mapCanvas, project: (x, z) => [(x + H) / (2 * H), (z + H) / (2 * H)], roads: evaluate({ flag: 'map-roads' }, this.e) };
  }
}
