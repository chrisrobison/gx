// Persistent, spatially varying ocean currents, separate from surface-wave motion. A mean
// drift plus the curl of a noise stream function (so eddies swirl without sources or sinks),
// weakening with depth. Deterministic from the world seed.

import { fbm } from '../../../core/Random.js';

export class CurrentField {
  constructor({ mean = [0.12, -0.03], eddy = 0.25, scale = 260, depthScale = 120, seed = 1 } = {}) {
    Object.assign(this, { mean, eddy, scale, depthScale, seed });
  }
  stream(x, z) { return fbm(x / this.scale, z / this.scale, 3, this.seed + 91); }
  // m/s at (x, depth below the surface, z)
  at(x, depth, z, out = [0, 0, 0]) {
    const e = this.scale * 0.02, k = this.eddy * this.scale / (2 * e) * 0.5;
    const dx = (this.stream(x + e, z) - this.stream(x - e, z)) * k, dz = (this.stream(x, z + e) - this.stream(x, z - e)) * k;
    const fall = 0.25 + 0.75 * Math.exp(-Math.max(0, depth) / this.depthScale);
    out[0] = (this.mean[0] + dz) * fall; out[1] = 0; out[2] = (this.mean[1] - dx) * fall;
    return out;
  }
}
