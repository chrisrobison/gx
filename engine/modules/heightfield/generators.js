// Built-in terrain generator for heightfield worlds, so a new game can have rolling ground
// without writing any JavaScript. Games with special terrain register their own (see the desert).
//
// "noise-field" params (all optional):
//   bedHeight 0, bedAmplitude 4, bedScale 90      bedrock shape
//   depth 1.5, depthAmplitude 1.2, depthScale 40  material on top of it
//   clearRadius 0                                  no material within this distance of the origin
//   flatRadius = clearRadius                       level ground around the origin for buildings
//   decor: { count, assets: [...], minDistance, scale: [min, max] }

import { fbm } from '../../core/Random.js';

export const noiseField = {
  // the ground eases to bedHeight inside flatRadius (default clearRadius) so buildings sit level
  bed(x, z, p, seed) {
    const flat = p.flatRadius ?? p.clearRadius ?? 0, r = Math.hypot(x, z);
    const t = flat > 0 ? Math.min(1, Math.max(0, (r - flat) / (flat + 10))) : 1, k = t * t * (3 - 2 * t);
    return (p.bedHeight ?? 0) + (fbm(x / (p.bedScale ?? 90), z / (p.bedScale ?? 90), 4, seed) - 0.5) * 2 * (p.bedAmplitude ?? 4) * k;
  },
  depth(x, z, p, seed) {
    const r = Math.hypot(x, z), clear = p.clearRadius ?? 0;
    const fade = clear > 0 ? Math.min(1, Math.max(0, (r - clear) / (clear * 0.6 + 1))) : 1;
    const d = (p.depth ?? 1.5) + (fbm(x / (p.depthScale ?? 40) + 17, z / (p.depthScale ?? 40) - 9, 4, seed + 7) - 0.5) * 2 * (p.depthAmplitude ?? 1.2);
    return Math.max(0, d) * fade;
  },
  bedNoise: (x, z, seed) => fbm(x / 6, z / 6, 2, seed + 3),
  decor(world, rng) {
    const d = world.params.decor; if (!d) return [];
    const out = [];
    for (let i = 0; i < (d.count ?? 0); i++) {
      const x = rng.range(-world.HALF, world.HALF), z = rng.range(-world.HALF, world.HALF);
      if (Math.hypot(x, z) < (d.minDistance ?? 30)) continue;
      out.push({ x, z, asset: rng.pick(d.assets), scale: rng.range(...(d.scale || [0.8, 1.3])), rot: rng.float() * 6.283 });
    }
    return out;
  },
};
