// Seabed and islands as a quadtree of tiles around the viewer: 1 m grid underfoot, coarser
// with distance, skirts to hide the seams. Tiles are built from the world's height function a
// few per frame and dropped when unused; dug or piled sediment rebuilds the tiles it touches.

import { M4 } from '../../../rendering/Geometry.js';
import { CHUNK } from '../sim/OceanWorld.js';

const CELLS = 32, ROOT = 2048, MIN = 32, IDENT = M4.I();

// display colours by ground type
const COLORS = {
  grass: [0.26, 0.40, 0.17], sand: [0.76, 0.67, 0.48], rock: [0.40, 0.37, 0.33], reef: [0.52, 0.42, 0.34],
  seagrass: [0.36, 0.46, 0.27], silt: [0.52, 0.50, 0.42], ooze: [0.34, 0.33, 0.31],
};

export function buildTile(world, x0, z0, size) {
  const n = CELLS + 1, step = size / CELLS, h = new Float32Array((n + 2) * (n + 2));
  for (let j = -1; j <= n; j++) for (let i = -1; i <= n; i++) h[(j + 1) * (n + 2) + i + 1] = world.surfaceHeight(x0 + i * step, z0 + j * step);
  const at = (i, j) => h[(j + 1) * (n + 2) + i + 1];
  const edge = [];
  for (let i = 0; i < CELLS; i++) edge.push([i, 0]);
  for (let j = 0; j < CELLS; j++) edge.push([CELLS, j]);
  for (let i = CELLS; i > 0; i--) edge.push([i, CELLS]);
  for (let j = CELLS; j > 0; j--) edge.push([0, j]);
  const data = new Float32Array((n * n + edge.length) * 9), idx = new Uint16Array(CELLS * CELLS * 6 + edge.length * 6);
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = x0 + i * step, z = z0 + j * step, y = at(i, j);
    let nx = at(i - 1, j) - at(i + 1, j), ny = 2 * step, nz = at(i, j - 1) - at(i, j + 1);
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const slope = Math.hypot(nx, nz) / Math.max(ny, 0.05);
    const col = COLORS[world.bathymetry.material(x, z, y, slope)];
    data.set([x, y, z, nx, ny, nz, col[0], col[1], col[2]], (j * n + i) * 9);
    lo = Math.min(lo, y); hi = Math.max(hi, y);
  }
  let m = 0;
  for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) { const a = j * n + i; idx.set([a, a + n, a + 1, a + 1, a + n, a + n + 1], m); m += 6; }
  // skirt
  const drop = Math.max(1.5, step * 1.5);
  edge.forEach(([i, j], k) => {
    const src = (j * n + i) * 9, dst = (n * n + k) * 9;
    data.copyWithin(dst, src, src + 9); data[dst + 1] -= drop;
  });
  edge.forEach(([i, j], k) => {
    const next = (k + 1) % edge.length, [i2, j2] = edge[next];
    idx.set([j * n + i, n * n + k, j2 * n + i2, j2 * n + i2, n * n + k, n * n + next], m); m += 6;
  });
  return { data, idx, lo, hi };
}

export class OceanTerrain {
  constructor(renderer, world, { budget = 3 } = {}) {
    this.r = renderer; this.world = world; this.budget = budget;
    this.tiles = new Map(); this.queue = []; this.frame = 0; this.version = world.version;
  }
  key(x, z, s) { return `${x},${z},${s}`; }
  make(x, z, size) {
    const t = buildTile(this.world, x, z, size);
    const tile = { mesh: this.r.mesh(t.data, t.idx), x, z, size, lo: t.lo, hi: t.hi, used: this.frame, built: this.frame };
    this.tiles.set(this.key(x, z, size), tile);
    return tile;
  }
  invalidate() {
    if (this.world.version === this.version) return;
    const changed = this.world.changedSince(this.version);
    this.version = this.world.version;
    for (const t of this.tiles.values()) for (const c of changed) {
      const [cx, cz] = c.split(',').map(Number);
      if (cx * CHUNK <= t.x + t.size && (cx + 1) * CHUNK >= t.x && cz * CHUNK <= t.z + t.size && (cz + 1) * CHUNK >= t.z) { t.dirty = true; break; }
    }
  }
  draw(eye, forward, mode) {
    this.frame++; this.invalidate();
    const first = !this.tiles.size, stale = []; let built = 0;
    const visit = (x, z, size) => {
      const cx = x + size / 2, cz = z + size / 2, dx = cx - eye[0], dz = cz - eye[2];
      const near = Math.max(0, Math.hypot(dx, dz) - size * 0.71);
      let tile = this.tiles.get(this.key(x, z, size)) || this.make(x, z, size);
      tile.used = this.frame;
      if (size > MIN && near < size * 0.9) {
        const h = size / 2, kids = [[x, z], [x + h, z], [x, z + h], [x + h, z + h]];
        const missing = kids.filter(([a, b]) => !this.tiles.has(this.key(a, b, h)));
        // split only when all four children exist, so there is never a hole or an overlap
        for (const [a, b] of missing) if (first || built < this.budget) { this.make(a, b, h); built++; }
        if (kids.every(([a, b]) => this.tiles.has(this.key(a, b, h)))) { for (const [a, b] of kids) visit(a, b, h); return; }
      }
      // skip tiles entirely behind the viewer
      if (dx * forward[0] + dz * forward[2] < -size * 0.9 && near > size * 0.5) return;
      if (tile.dirty) stale.push([tile, near]);
      this.r.draw(tile.mesh, IDENT, mode);
    };
    const gx = Math.floor(eye[0] / ROOT), gz = Math.floor(eye[2] / ROOT);
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) visit((gx + i) * ROOT, (gz + j) * ROOT, ROOT);
    // dug ground is rebuilt in place, the old mesh being drawn until its replacement exists;
    // the longest-waiting tile goes first, so none starves while the digging goes on
    stale.sort(([a, p], [b, q]) => a.built - b.built || p - q);
    for (const [t] of stale.slice(0, this.budget)) { this.r.deleteMesh(t.mesh); this.make(t.x, t.z, t.size); }
    if (this.tiles.size > 420) for (const [key, t] of this.tiles) if (this.frame - t.used > 240) { this.r.deleteMesh(t.mesh); this.tiles.delete(key); }
  }
  dispose() { for (const t of this.tiles.values()) this.r.deleteMesh(t.mesh); this.tiles.clear(); }
}
