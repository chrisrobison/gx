// The live surface of the "water" system: a mesh over the wet part of the terrain grid, rebuilt as
// the water moves. Vertex colour = (flow x, flow z, depth 0..1) for the flowing-water shader mode.

const SHOW = 0.03; // metres

export function waterMesh(w, W) {
  const { N, CELL, HALF, H } = w, d = W.d, out = [], flow = [0, 0];
  const corner = [0, N + 1, 1, 0, N, N + 1]; // the two triangles the terrain uses
  for (let j = 1; j < N - 2; j++) for (let i = 1; i < N - 2; i++) {
    const a = j * N + i;
    let n = 0, level = 0;
    for (const o of [0, 1, N, N + 1]) if (d[a + o] > SHOW) { n++; level += H[a + o] + d[a + o]; }
    if (!n) continue;
    level /= n;
    const at = corner.map(o => {
      const c = a + o, wet = d[c] > SHOW;
      // dry corners carry the water level into the bank, or follow ground that falls away
      const y = wet ? H[c] + d[c] : H[c] < level - 0.4 ? H[c] - 0.05 : Math.min(level, H[c] + 0.02);
      if (wet) W.flow(c, flow); else flow[0] = flow[1] = 0;
      return [-HALF + (c % N) * CELL, y, -HALF + ((c / N) | 0) * CELL, Math.max(-3, Math.min(3, flow[0])), Math.max(-3, Math.min(3, flow[1])), wet ? Math.min(1, d[c] / 0.9) : 0];
    });
    for (let t = 0; t < 6; t += 3) {
      const [p, q, r] = [at[t], at[t + 1], at[t + 2]];
      const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = (Math.hypot(nx, ny, nz) || 1) * (ny < 0 ? -1 : 1);
      for (const s of [p, q, r]) out.push(s[0], s[1], s[2], nx / l, ny / l, nz / l, s[3], s[4], s[5]);
    }
  }
  return new Float32Array(out);
}

export class WaterSurface {
  constructor(renderer, world, water) { this.r = renderer; this.w = world; this.W = water; this.mesh = null; this.seen = -1; this.wait = -Infinity; }
  draw(model) {
    // at most ten rebuilds a second, however fast the frames come
    const now = performance.now();
    if (this.seen !== this.W.version && now - this.wait >= 100) {
      this.seen = this.W.version; this.wait = now;
      const data = waterMesh(this.w, this.W);
      if (!this.mesh) this.mesh = this.r.mesh(data, null, true); else this.r.replaceMesh(this.mesh, data);
    }
    if (!this.mesh?.n) return;
    this.r.transparent(true); this.r.draw(this.mesh, model, 5, [0, 0, 0], 0.86); this.r.transparent(false);
  }
}
