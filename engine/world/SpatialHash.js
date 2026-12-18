// Uniform grid hash for 2D (y ignored) or 3D lookups. Items carry their own position via getPos.
export class SpatialHash {
  constructor(cell = 50, { dims = 3, getPos = it => it.pos } = {}) {
    this.cell = cell; this.dims = dims; this.getPos = getPos; this.map = new Map(); this.where = new Map();
  }
  key(ix, iy, iz) { return ((ix + 2048) * 4096 + (this.dims === 3 ? iy + 2048 : 0)) * 4096 + (iz + 2048); }
  cellOf(p) { const c = this.cell; return [Math.floor(p[0] / c), this.dims === 3 ? Math.floor(p[1] / c) : 0, Math.floor(p[2] / c)]; }
  insert(it) {
    const [x, y, z] = this.cellOf(this.getPos(it)), k = this.key(x, y, z);
    let b = this.map.get(k); if (!b) this.map.set(k, b = []);
    b.push(it); this.where.set(it, k);
  }
  remove(it) {
    const k = this.where.get(it); if (k === undefined) return;
    const b = this.map.get(k), i = b.indexOf(it); if (i >= 0) b.splice(i, 1);
    if (!b.length) this.map.delete(k);
    this.where.delete(it);
  }
  rebuild(items) { this.map.clear(); this.where.clear(); for (const it of items) this.insert(it); }
  // Items whose position lies within radius + pad of center (pad covers object size and drift).
  query(center, radius, out = [], pad = 0) {
    const c = this.cell, r = radius + pad;
    const [x0, y0, z0] = this.cellOf([center[0] - r, center[1] - r, center[2] - r]);
    const [x1, y1, z1] = this.cellOf([center[0] + r, center[1] + r, center[2] + r]);
    const ys = this.dims === 3 ? [y0, y1] : [0, 0];
    // a huge query box would visit more empty cells than there are occupied ones: walk the
    // occupied cells instead (same result, the caller filters by exact distance anyway)
    if ((x1 - x0 + 1) * (ys[1] - ys[0] + 1) * (z1 - z0 + 1) > this.map.size * 2) {
      for (const b of this.map.values()) for (const it of b) {
        const p = this.getPos(it);
        if (Math.abs(p[0] - center[0]) <= r + c && Math.abs(p[2] - center[2]) <= r + c && (this.dims !== 3 || Math.abs(p[1] - center[1]) <= r + c)) out.push(it);
      }
      return out;
    }
    for (let x = x0; x <= x1; x++) for (let y = ys[0]; y <= ys[1]; y++) for (let z = z0; z <= z1; z++) {
      const b = this.map.get(this.key(x, y, z)); if (!b) continue;
      for (const it of b) out.push(it);
    }
    void c; return out;
  }
}
