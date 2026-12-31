// Seeded, deterministic randomness and noise. hash2/vnoise/fbm are bit-identical to the
// original One Trillion Grains implementation so that seed 1337 regenerates the same desert.

export function hash2(i, j, seed) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed, 144665)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function vnoise(x, z, seed) {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash2(i, j, seed), b = hash2(i + 1, j, seed), c = hash2(i, j + 1, seed), d = hash2(i + 1, j + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm(x, z, octaves = 4, seed = 0) {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let k = 0; k < octaves; k++) { s += a * vnoise(x * f, z * f, seed); n += a; a *= 0.5; f *= 2.03; }
  return s / n;
}

// mulberry32
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// Convenience wrapper. Derive independent streams with fork('name') so that adding a new
// consumer never shifts the numbers another system receives.
export class Random {
  // mulberry32 with its state kept on the object, so a stream can be saved and resumed
  constructor(seed) { this.seed = seed >>> 0; this.a = this.seed | 0; }
  next() {
    const a = this.a = (this.a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  get state() { return this.a >>> 0; }
  set state(v) { this.a = v | 0; }
  fork(name) { return new Random(hashString(`${this.seed}/${name}`)); }
  float() { return this.next(); }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return a + Math.floor(this.next() * (b - a + 1)); }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  chance(p) { return this.next() < p; }
  weighted(items, weightKey = 'weight') {
    let total = 0; for (const it of items) total += it[weightKey] ?? 1;
    let r = this.next() * total, last = items[items.length - 1];
    for (const it of items) { const w = it[weightKey] ?? 1; if (!(w > 0)) continue; last = it; r -= w; if (r <= 0) return it; }
    return last;
  }
  // point inside unit ball
  inSphere() { for (;;) { const x = this.range(-1, 1), y = this.range(-1, 1), z = this.range(-1, 1); if (x * x + y * y + z * z <= 1) return [x, y, z]; } }
}
