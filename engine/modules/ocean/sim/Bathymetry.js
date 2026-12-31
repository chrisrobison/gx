// Continuous, seeded seabed: an unbounded height function h(x, z) in metres (0 = mean sea
// level). Islands use Adrift's wobbling shoreline and hill profile, but keep going below the
// waterline into a lagoon, a shelf, a continental slope and the deep sea. Declarative
// `features` shape particular places (canyons, seamounts, and level ground under narrative
// sites, so a seed can never bury or sink the story).

import { fbm } from '../../../core/Random.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// depth (m) against distance offshore (m)
const PROFILE = [[0, 0], [6, 0.9], [22, 3.5], [45, 7], [90, 13], [150, 19], [320, 32], [600, 55], [900, 110], [1400, 240], [2400, 620], [4200, 1500], [7000, 2900], [12000, 4400]];
function profile(d) {
  if (d <= 0) return 0;
  for (let i = 1; i < PROFILE.length; i++) if (d <= PROFILE[i][0]) { const [a, ya] = PROFILE[i - 1], [b, yb] = PROFILE[i]; return ya + (yb - ya) * (d - a) / (b - a); }
  return PROFILE[PROFILE.length - 1][1];
}

export function shoreRadius(I, th) {
  const s = I.seed ?? 3;
  return I.R * (1 + 0.05 * Math.sin(th * 3 + s) + 0.03 * Math.sin(th * 5 + s * 2.1) + 0.02 * Math.sin(th * 9 + s));
}

export class Bathymetry {
  constructor({ seed = 1, islands = [], features = [] } = {}) { this.seed = seed; this.islands = islands; this.features = features; }

  // signed distance offshore of the nearest island (negative on land)
  shoreDistance(x, z) {
    let m = 1e9;
    for (const I of this.islands) {
      const rx = x - I.x, rz = z - I.z, d = Math.hypot(rx, rz);
      m = Math.min(m, d - shoreRadius(I, Math.atan2(rz, rx)));
    }
    return m;
  }
  // surface waves fade out over the shallows (matches the renderers' GLSL)
  waveDamping(x, z) { return 1 - 0.88 * (1 - smooth(-6, 45, this.shoreDistance(x, z))); }

  height(x, z) {
    const s = this.seed, d = this.shoreDistance(x, z);
    let h;
    if (d < 0) {
      // on an island: the nearest one supplies the hill and beach
      let I = this.islands[0], q = 1e9;
      for (const J of this.islands) { const rx = x - J.x, rz = z - J.z, k = Math.hypot(rx, rz) / shoreRadius(J, Math.atan2(rz, rx)); if (k < q) { q = k; I = J; } }
      const lx = x - I.x, lz = z - I.z, H = I.H ?? 12;
      if (q < 0.82) {
        const t = 1 - q / 0.82;
        h = 1.4 + H * Math.pow(t, 1.6) * (0.7 + 0.6 * fbm(lx * 0.02, lz * 0.02, 3, s + (I.seed ?? 0))) + (fbm(lx * 0.09, lz * 0.09, 2, s) - 0.5) * 2.8 * t;
      } else h = 1.4 * (1 - (q - 0.82) / 0.18);
      h = Math.max(h, 0);
    } else {
      const depth = profile(d);
      const rough = 0.15 + 0.85 * smooth(4, 60, d);
      h = -depth
        + (fbm(x / 34, z / 34, 4, s + 5) - 0.5) * (0.8 + Math.min(depth, 300) * 0.09) * rough * 2
        + (fbm(x / 7, z / 7, 2, s + 11) - 0.5) * 0.7 * smooth(2, 20, d);
      // patch reefs on the shallow shelf
      const reef = smooth(0.56, 0.72, fbm(x / 22, z / 22, 3, s + 23)) * smooth(20, 45, d) * (1 - smooth(150, 260, d));
      h += reef * Math.min(3.5, depth * 0.35);
      if (depth > 400) h += (fbm(x / 420, z / 420, 4, s + 31) - 0.5) * depth * 0.22;
    }
    for (const f of this.features) h = this.apply(f, x, z, h);
    return h;
  }
  apply(f, x, z, h) {
    if (f.type === 'level') {
      const t = 1 - smooth(f.radius * 0.6, f.radius, Math.hypot(x - f.x, z - f.z));
      return t > 0 ? h + (-f.depth + (fbm(x / 6, z / 6, 2, this.seed + 41) - 0.5) * 0.5 - h) * t : h;
    }
    if (f.type === 'seamount') {
      const t = 1 - smooth(0, f.radius, Math.hypot(x - f.x, z - f.z));
      return t > 0 && h < -8 ? Math.min(-8, h + f.height * t * t) : h;
    }
    if (f.type === 'basin') {
      const d = Math.hypot(x - f.x, z - f.z) * (1 + (fbm(x / 130, z / 130, 3, this.seed + 81) - 0.5) * 0.35);
      const t = 1 - smooth(f.radius * 0.3, f.radius, d);
      return t > 0 && h < -10 ? h + Math.min(0, -f.depth - h) * t : h;
    }
    if (f.type === 'canyon') {
      const [ax, az] = f.from, [bx, bz] = f.to, vx = bx - ax, vz = bz - az, len2 = vx * vx + vz * vz || 1;
      const u = clamp(((x - ax) * vx + (z - az) * vz) / len2, 0, 1);
      const wobble = (fbm(u * 9, 0.5, 3, this.seed + 51) - 0.5) * f.width * 1.6;
      // signed distance from the straight line, so the wobble bends the canyon instead of pinching it
      const len = Math.sqrt(len2), side = ((x - ax) * vz - (z - az) * vx) / len;
      const past = ((x - ax - vx * u) * vx + (z - az - vz * u) * vz) / len;
      const d = Math.hypot(side + wobble * 0.5, past);
      const t = 1 - smooth(f.width * 0.25, f.width, d);
      return h - f.depth * t * smooth(0, 0.15, u) * (1 - smooth(0.9, 1, u));
    }
    throw new Error(`Unknown bathymetry feature "${f.type}"`);
  }
  // ground type for colouring and footsteps
  material(x, z, h, slope) {
    if (h > 2.2) return slope > 0.75 ? 'rock' : 'grass';
    if (h > -0.3) return slope > 0.8 ? 'rock' : 'sand';
    if (slope > 0.85) return 'rock';
    if (h > -45 && fbm(x / 22, z / 22, 3, this.seed + 23) > 0.6) return 'reef';
    if (h > -30) return fbm(x / 15, z / 15, 3, this.seed + 61) > 0.57 ? 'seagrass' : 'sand';
    if (h > -200) return 'silt';
    return fbm(x / 90, z / 90, 3, this.seed + 71) > 0.6 ? 'rock' : 'ooze';
  }
}
