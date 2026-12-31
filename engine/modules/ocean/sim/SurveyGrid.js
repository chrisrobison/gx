// What the player has found out about a large map: a sparse grid of cells, each with the best
// quality it has been surveyed at (0 unknown, 1 sounded, 2 imaged, 3 detailed) and the depth
// measured there. Only surveyed ground takes memory or save space. Generic: it knows nothing
// about water or ships.

const CHUNK = 32;                       // cells per chunk side
const bytes = a => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
const b64 = a => { let s = ''; const b = bytes(a); for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
const fromB64 = (s, into) => { const t = atob(s), b = bytes(into); if (t.length !== b.length) throw new Error('Saved chart is damaged'); for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i); return into; };

export class SurveyGrid {
  constructor(cell = 16) { this.cell = cell; this.chunks = new Map(); this.version = 0; this.known = 0; }
  chunk(cx, cz, make) {
    const key = cx + ',' + cz; let c = this.chunks.get(key);
    if (!c && make) this.chunks.set(key, c = { cx, cz, level: new Uint8Array(CHUNK * CHUNK), depth: new Int16Array(CHUNK * CHUNK) });
    return c;
  }
  // cell indices for a world position
  index(x, z) { return [Math.floor(x / this.cell), Math.floor(z / this.cell)]; }
  get(i, j) {
    const c = this.chunk(Math.floor(i / CHUNK), Math.floor(j / CHUNK));
    if (!c) return null;
    const k = (j - c.cz * CHUNK) * CHUNK + (i - c.cx * CHUNK);
    return c.level[k] ? { level: c.level[k], depth: c.depth[k] } : null;
  }
  levelAt(x, z) { return this.get(...this.index(x, z))?.level || 0; }

  // Raise every cell whose centre is within r of (x, z) to `level`. heightAt(x, z) supplies the
  // ground height for cells measured for the first time. Returns how many cells were new.
  reveal(x, z, r, level, heightAt) {
    const s = this.cell; let fresh = 0, raised = false;
    for (let j = Math.floor((z - r) / s); j <= Math.floor((z + r) / s); j++) for (let i = Math.floor((x - r) / s); i <= Math.floor((x + r) / s); i++) {
      const px = (i + 0.5) * s, pz = (j + 0.5) * s;
      if (Math.hypot(px - x, pz - z) > r) continue;
      const c = this.chunk(Math.floor(i / CHUNK), Math.floor(j / CHUNK), true), k = (j - c.cz * CHUNK) * CHUNK + (i - c.cx * CHUNK);
      if (c.level[k] >= level) continue;
      if (!c.level[k]) { c.depth[k] = Math.max(-32000, Math.min(32000, Math.round(-heightAt(px, pz)))); fresh++; }
      c.level[k] = level; raised = true;
    }
    if (raised) { this.version++; this.known += fresh; }
    return fresh;
  }
  // share of the cells within r of (x, z) surveyed at `level` or better
  coverage(x, z, r, level = 1) {
    const s = this.cell; let all = 0, done = 0;
    for (let j = Math.floor((z - r) / s); j <= Math.floor((z + r) / s); j++) for (let i = Math.floor((x - r) / s); i <= Math.floor((x + r) / s); i++) {
      if (Math.hypot((i + 0.5) * s - x, (j + 0.5) * s - z) > r) continue;
      all++; if ((this.get(i, j)?.level || 0) >= level) done++;
    }
    return all ? done / all : 0;
  }
  // every surveyed cell as (worldX, worldZ, level, depth), for drawing
  forEach(fn) {
    for (const c of this.chunks.values()) for (let k = 0; k < c.level.length; k++) if (c.level[k]) fn((c.cx * CHUNK + k % CHUNK) * this.cell, (c.cz * CHUNK + Math.floor(k / CHUNK)) * this.cell, c.level[k], c.depth[k]);
  }
  serialize() { return { cell: this.cell, chunks: [...this.chunks.values()].map(c => [c.cx, c.cz, b64(c.level), b64(c.depth)]) }; }
  restore(s) {
    if (!s) return;
    if (s.cell !== this.cell || !Array.isArray(s.chunks)) throw new Error('Saved chart does not match this map');
    this.chunks.clear(); this.known = 0;
    for (const [cx, cz, level, depth] of s.chunks) {
      const c = this.chunk(cx, cz, true);
      fromB64(level, c.level); fromB64(depth, c.depth);
      for (const v of c.level) if (v) this.known++;
    }
    this.version++;
  }
}
