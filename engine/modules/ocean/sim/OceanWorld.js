// World adapter for an unbounded sea. Terrain is the Bathymetry height function; the only
// stored state is what the player changes: sediment removed or piled, kept per 64 m chunk on a
// 2 m grid. Wrecks, caves and other shapes a heightfield cannot hold are `structures` with
// their own box colliders.
//
// game.json world: { "adapter": "ocean", "islands": [{ id, name, x, z, R, H, seed }],
//   "features": [...], "structures": [{ id, asset, position: [x, z], lift?, yaw?, roll?, pitch?,
//   colliders: [{ center: [x,y,z], half: [x,y,z] }] }], "resource"?: "sediment",
//   "current"?: CurrentField options }

import { Bathymetry } from './Bathymetry.js';

export const CHUNK = 64, CELL = 2, PER = CHUNK / CELL;   // vertices [0, PER) belong to a chunk
const DENSITY = 1500;                                     // kg of sediment per cubic metre

export const rotY = (x, z, a) => [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)];

export class OceanWorld {
  initialize(def, seed, ctx) {
    this.def = def; this.seed = seed; this.ctx = ctx;
    this.resource = def.resource || 'sediment';
    this.bathymetry = new Bathymetry({ seed, islands: def.islands || [], features: def.features || [] });
    this.mods = new Map();          // "cx,cz" -> Map(vertex index -> metres added, negative = dug)
    this.version = 0; this.changed = new Map();   // chunk key -> version it last changed
    this.structures = (def.structures || []).map(s => this.placeStructure(s));
  }
  placeStructure(s) {
    const [x, z] = s.position, y = this.bathymetry.height(x, z) + (s.lift ?? 0), yaw = s.yaw ?? 0;
    const boxes = (s.colliders || []).map(c => { const [dx, dz] = rotY(c.center[0], c.center[2], yaw); return { x: x + dx, y: y + c.center[1], z: z + dz, hx: c.half[0], hy: c.half[1], hz: c.half[2], yaw }; });
    return { ...s, x, y, z, yaw, boxes };
  }
  structure(id) { return this.structures.find(s => s.id === id); }
  update() {}
  dispose() { this.mods.clear(); }

  // ---- terrain ----
  modAt(ix, iz) {
    const cx = Math.floor(ix / PER), cz = Math.floor(iz / PER), m = this.mods.get(cx + ',' + cz);
    return m ? m.get((iz - cz * PER) * PER + (ix - cx * PER)) || 0 : 0;
  }
  surfaceHeight(x, z) {
    let h = this.bathymetry.height(x, z);
    if (!this.mods.size) return h;
    const fx = x / CELL, fz = z / CELL, i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
    h += (this.modAt(i, j) * (1 - tx) + this.modAt(i + 1, j) * tx) * (1 - tz) + (this.modAt(i, j + 1) * (1 - tx) + this.modAt(i + 1, j + 1) * tx) * tz;
    return h;
  }
  addMod(ix, iz, dh) {
    const cx = Math.floor(ix / PER), cz = Math.floor(iz / PER), key = cx + ',' + cz, idx = (iz - cz * PER) * PER + (ix - cx * PER);
    let m = this.mods.get(key); if (!m) this.mods.set(key, m = new Map());
    const v = (m.get(idx) || 0) + dh;
    if (Math.abs(v) < 1e-9) m.delete(idx); else m.set(idx, v);
    if (!m.size) this.mods.delete(key);
    this.changed.set(key, ++this.version);
  }
  // chunk keys changed after version `since`
  changedSince(since) { return [...this.changed].filter(([, v]) => v > since).map(([key]) => key); }
  raycast(o, d, maxD) {
    let prev = 0;
    for (let t = 0.2; t <= maxD; t += Math.max(0.2, t * 0.02)) {
      if (o[1] + d[1] * t <= this.surfaceHeight(o[0] + d[0] * t, o[2] + d[2] * t)) {
        let a = prev, b = t;
        for (let s = 0; s < 8; s++) { const m = (a + b) / 2; if (o[1] + d[1] * m <= this.surfaceHeight(o[0] + d[0] * m, o[2] + d[2] * m)) b = m; else a = m; }
        return { point: [o[0] + d[0] * b, o[1] + d[1] * b, o[2] + d[2] * b], distance: b, normal: [0, 1, 0], kind: 'ground' };
      }
      prev = t;
    }
    return null;
  }
  // push a sphere out of structure boxes; returns true if it touched one
  collideSphere(pos, vel, radius) {
    let hit = false;
    for (const s of this.structures) for (const b of s.boxes) {
      const [lx, lz] = rotY(pos[0] - b.x, pos[2] - b.z, -b.yaw), ly = pos[1] - b.y;
      const qx = Math.max(-b.hx, Math.min(b.hx, lx)), qy = Math.max(-b.hy, Math.min(b.hy, ly)), qz = Math.max(-b.hz, Math.min(b.hz, lz));
      let dx = lx - qx, dy = ly - qy, dz = lz - qz, d = Math.hypot(dx, dy, dz), push;
      if (d >= radius) continue;
      if (d > 1e-6) { push = radius - d; dx /= d; dy /= d; dz /= d; }
      else {
        // centre inside the box: leave by the nearest face
        const pen = [b.hx - Math.abs(lx), b.hy - Math.abs(ly), b.hz - Math.abs(lz)], k = pen.indexOf(Math.min(...pen));
        dx = k === 0 ? Math.sign(lx) || 1 : 0; dy = k === 1 ? Math.sign(ly) || 1 : 0; dz = k === 2 ? Math.sign(lz) || 1 : 0; push = pen[k] + radius;
      }
      const [wx, wz] = rotY(dx, dz, b.yaw);
      pos[0] += wx * push; pos[1] += dy * push; pos[2] += wz * push; hit = true;
      if (vel) { const vn = vel[0] * wx + vel[1] * dy + vel[2] * wz; if (vn < 0) { vel[0] -= vn * wx; vel[1] -= vn * dy; vel[2] -= vn * wz; } }
    }
    return hit;
  }

  // ---- resources: sediment on the 2 m grid ----
  kernel(x, z, r) {
    const R = Math.max(r, CELL * 1.05), out = [];
    for (let j = Math.floor((z - R) / CELL); j <= Math.ceil((z + R) / CELL); j++) for (let i = Math.floor((x - R) / CELL); i <= Math.ceil((x + R) / CELL); i++) {
      const d = Math.hypot(i * CELL - x, j * CELL - z); if (d > R) continue;
      const w = 1 - d / R; out.push([i, j, w * w + 0.02]);
    }
    return out;
  }
  // sediment above the deepest a point can be dug (2 m below the generated surface)
  available(i, j) { return Math.max(0, 2 + this.modAt(i, j)) * CELL * CELL * DENSITY; }
  queryResources(region) {
    let t = 0; for (const [i, j] of this.kernel(region.center[0], region.center[2], region.radius)) t += this.available(i, j);
    return { [this.resource]: t };
  }
  extract(req) {
    const out = { removed: {}, affected: [], depleted: [], revealed: [] };
    const k = this.kernel(req.point[0], req.point[2], req.radius);
    let W = 0, avail = 0; for (const [i, j, w] of k) { const a = this.available(i, j); avail += a; if (a > 0) W += w; }
    if (avail <= 1e-9) return { ...out, reason: 'empty' };
    const lim = req.limit || {}, meta = this.ctx.catalog;
    const perUnit = q => (meta.measure(this.resource, q) || 0);
    const cap = Math.min(lim.quantity ?? Infinity, perUnit('mass') > 0 ? (lim.mass ?? Infinity) / perUnit('mass') : Infinity, perUnit('volume') > 0 ? (lim.volume ?? Infinity) / perUnit('volume') : Infinity);
    const amt = Math.min(req.amount, cap, avail); if (!(amt > 0)) return { ...out, reason: 'full' };
    let taken = 0;
    for (const [i, j, w] of k) {
      const got = Math.min(this.available(i, j), amt * w / W);
      if (got > 0) { this.addMod(i, j, -got / (CELL * CELL * DENSITY)); taken += got; }
    }
    if (taken > 0) out.removed[this.resource] = taken;
    return out;
  }
  deposit(position, resources) {
    const q = resources?.[this.resource]; if (!(q > 0)) return {};
    const k = this.kernel(position[0], position[2], 2); let W = 0; for (const [, , w] of k) W += w;
    for (const [i, j, w] of k) this.addMod(i, j, q * w / W / (CELL * CELL * DENSITY));
    return { [this.resource]: q };
  }
  findEntities(region, filter = null) {
    return this.structures.filter(s => Math.hypot(s.x - region.center[0], s.z - region.center[2]) <= region.radius && (!filter || filter(s)));
  }
  getRemainingResources() { return {}; }   // the sea floor is effectively unbounded

  // ---- discoveries ----
  placeDiscovery(d) {
    const p = d.placement || {};
    let x, y, z;
    if (p.structure) {
      const s = this.structure(p.structure); if (!s) throw new Error(`Discovery "${d.id}": no structure "${p.structure}" in this world`);
      const [ox, oy, oz] = p.offset || [0, 0, 0], [dx, dz] = rotY(ox, oz, s.yaw);
      x = s.x + dx; y = s.y + oy; z = s.z + dz;
    } else if (p.position) { x = p.position[0]; z = p.position[p.position.length - 1]; y = this.surfaceHeight(x, z) + (p.height ?? 0); }
    else return null;
    return { id: d.id, x, y, z, radius: p.radius ?? 2, kind: d.type };
  }
  sitePosition(site) { return [site.x, site.y, site.z]; }
  siteExposure() { return 1; }
  getDiscoverableEntities(region) {
    return [...this.ctx.engine.discoveries.sites.values()].filter(s => s && Math.hypot(s.x - region.center[0], s.z - region.center[2]) <= region.radius + s.radius);
  }
  findExtractionTarget() { return null; }
  randomSpawnPoint() { return null; }
  metric() { return 0; }

  // ---- persistence ----
  serialize() {
    const chunks = {};
    for (const [key, m] of this.mods) chunks[key] = [...m.entries()].sort((a, b) => a[0] - b[0]);
    return { kind: 'ocean', chunks };
  }
  restore(s) {
    if (!s) return;
    if (s.kind !== 'ocean' || !s.chunks || typeof s.chunks !== 'object') throw new Error('Saved world does not match this ocean');
    const before = [...this.mods.keys()];     // ground that goes back to how it was changes too
    this.mods.clear();
    for (const [key, list] of Object.entries(s.chunks)) {
      if (!Array.isArray(list) || list.some(([i, v]) => !Number.isInteger(i) || i < 0 || i >= PER * PER || !Number.isFinite(v))) throw new Error('Saved sea floor is damaged');
      this.mods.set(key, new Map(list));
    }
    this.version++;
    for (const key of [...before, ...this.mods.keys()]) this.changed.set(key, this.version);
  }
}
