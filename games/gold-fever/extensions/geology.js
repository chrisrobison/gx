// Alder Valley: the Gold Fever terrain and geology generator ("alder-valley").
//
// One coherent model drives everything. A seeded river course runs down the valley (north to
// south) with two waterfalls; Alder Creek comes in from the mountain to the north-east and Mill
// Creek from the west hills. The designed *surface* follows those waterways (a canyon upstream, a
// broad floodplain downstream) and every vertex gets a column of materials from the same
// geometry: topsoil on the meadows, sand on the banks, gravel graded by how much gold the water
// dropped there (inside bends, gravel bars, below the quartz country of Alder Creek, richest just
// above bedrock), clay lenses that hide richer gravel, black-sand pockets in bedrock crevices,
// weathered rock and quartz veins. Bedrock = surface minus column, so terrain and geology agree.
//
// The camp is pinned to the same place for every seed (the river passes it at x = -22), so
// facility positions in recipes.json stay fixed; everything else (sites, deposits, forests) moves
// with the seed. Named sites are placed from the river geometry, so every seed has all of them.

import { fbm, mulberry32, hashString } from '../../../engine/core/Random.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// `radius` keeps forests and story sites clear; the ground is level out to `flat`, which covers
// every camp building
export const CAMP = { x: 16, z: 224, riverX: -22, radius: 42, flat: 48 };

// polyline helpers for creeks: distance to the line and position along it (0 at the mouth)
function nearestOnPath(pts, x, z) {
  let best = Infinity, bs = 0, acc = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], dx = bx - ax, dz = bz - az, L = pts.seg[i];
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (L * L), 0, 1), d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < best) { best = d; bs = (acc + L * t) / pts.total; }
    acc += L;
  }
  return { d: best, s: bs };
}
function curve(p0, p1, p2, n) {
  const pts = [];
  for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; pts.push([u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]]); }
  pts.seg = []; let L = 0; for (let i = 0; i < pts.length - 1; i++) { const s = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); pts.seg.push(s); L += s; }
  pts.total = L; return pts;
}
// a point beside a creek: fraction s along it, offset metres to its left (negative: right)
function beside(p, s, off) {
  const i = clamp(Math.round(s * (p.length - 1)), 1, p.length - 2), a = p[i - 1], b = p[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
  return [p[i][0] - dz / L * off, p[i][1] + dx / L * off];
}

export function prepare(world) {
  const H = world.HALF, seed = world.seed, R = mulberry32((seed ^ hashString('alder-valley')) >>> 0), ph = [R() * 6.283, R() * 6.283, R() * 6.283];
  const Z0 = -H - 80, n = Math.ceil(2 * H + 160), rx = new Float32Array(n + 1);
  const amp = 0.85 + 0.3 * R();
  for (let k = 0; k <= n; k++) { const z = Z0 + k; rx[k] = amp * (40 * Math.sin(z / 97 + ph[0]) + 17 * Math.sin(z / 43 + ph[1]) + 6 * Math.sin(z / 19 + ph[2])); }
  // pin the river beside the camp, keep it straight-ish there so the wash site stays on the bank
  const kc = Math.round(CAMP.z - Z0), off = CAMP.riverX - rx[kc];
  for (let k = 0; k <= n; k++) { const z = Z0 + k, pin = Math.exp(-(((z - CAMP.z) / 55) ** 2)); rx[k] = clamp(rx[k] + off, -H + 70, H - 150) * (1 - pin) + CAMP.riverX * pin; }
  const zf1 = -0.3 * H, zf2 = -0.66 * H, zJ = -0.05 * H, zM = 0.42 * H;
  const v = {
    H, Z0, rx, zf1, zf2, zJ, zM, seed, falls: [zf1, zf2],
    x(z) { const f = clamp(z - Z0, 0, n - 1), k = Math.floor(f), t = f - k; return rx[k] + (rx[k + 1] - rx[k]) * t; },
    slope(z) { return (this.x(z + 2) - this.x(z - 2)) / 4; },
    curv(z) { return (this.x(z + 12) - 2 * this.x(z) + this.x(z - 12)) / 144; },
    width(z) { return lerp(6, 13, sstep(-H, H, z)); },
    // water surface: falls downstream, with two waterfall steps; 0 at the camp terrace edge
    level(z) { return this.base(z) - this.base(CAMP.z) - 0.9; },
    base(z) { return (H - z) * 0.03 + 5 * sstep(zf1 + 2.5, zf1 - 2.5, z) + 4 * sstep(zf2 + 2.5, zf2 - 2.5, z); },
    valley(z) { return lerp(36, 115, sstep(-0.45 * H, 0.6 * H, z)); },
    wall(z) { return lerp(30, 15, sstep(-0.5 * H, 0.7 * H, z)); },
    dist(x, z) { const s = this.slope(z); return Math.abs(x - this.x(z)) / Math.sqrt(1 + s * s); },
  };
  // creeks: Alder Creek from the north-east mountain, Mill Creek from the west hills
  const jx = v.x(zJ), mx = v.x(zM);
  const src = [clamp(0.62 * H, jx + 130, H - 45), -0.8 * H];
  v.alder = curve([jx + v.width(zJ) / 2, zJ], [lerp(jx, src[0], 0.78), lerp(zJ, src[1], 0.22)], src, 48);
  v.alder.top = v.level(zJ) + 24;
  const msrc = [-0.84 * H, clamp(zM - 0.15 * H, -H + 40, H - 40)];
  v.mill = curve([mx - v.width(zM) / 2, zM], [lerp(mx, msrc[0], 0.5), zM + 0.08 * H], msrc, 30);
  v.mill.top = v.level(zM) + 12;
  v.mountain = beside(v.alder, 0.8, -58);
  v.creekLevel = (c, s) => lerp(v.level(c === v.alder ? zJ : zM), c.top, Math.pow(s, 1.15));
  v.sites = {
    camp: [CAMP.x, CAMP.z], 'wash-site': [-11, 226], 'bridge-camp': [v.x(CAMP.z - 46), CAMP.z - 46],
    'old-claim': [v.x(0.5 * H) + v.width(0.5 * H) / 2 + 9, 0.5 * H], 'claim-river': [v.x(0.5 * H) + v.width(0.5 * H) / 2 + 1, 0.5 * H + 4],
    'alder-mouth': [jx + v.width(zJ) / 2 + 2, zJ], 'mill-mouth': [mx - v.width(zM) / 2 - 2, zM],
    cabin: beside(v.alder, 0.3, 12), 'alder-bridge': beside(v.alder, 0.18, 0), settlement: beside(v.alder, 0.6, -17),
    vein: beside(v.alder, 0.86, 13), 'mine-adit': beside(v.alder, 0.8, -30), 'mother-lode': v.mountain.slice(),
    'falls-lower': [v.x(zf1), zf1], 'falls-upper': [v.x(zf2), zf2], 'river-north': [v.x(-H + 30), -H + 30],
  };
  world.valley = v;
  // benches: level ground at the places people built on
  v.benches = [];
  for (const [k, r, dy] of [['cabin', 15, 0.3], ['settlement', 25, 0.3], ['vein', 9, 0], ['mine-adit', 10, 0], ['mother-lode', 24, 0], ['old-claim', 10, 0.2]]) {
    const [x, z] = v.sites[k]; v.benches.push({ x, z, r, level: surfaceRaw(x, z, world) + dy });
  }
}

// the designed ground surface (before any digging): the raw valley, with flat benches where
// people once built (the cabin, the settlement, the adit) so story sites are never on a cliff
function surface(x, z, world) {
  let h = surfaceRaw(x, z, world);
  for (const b of world.valley.benches || []) { const d = Math.hypot(x - b.x, z - b.z); if (d < b.r) h = lerp(h, b.level, sstep(b.r, b.r * 0.45, d)); }
  return h;
}
function surfaceRaw(x, z, world) {
  const v = world.valley, s = v.seed, d = v.dist(x, z), w2 = v.width(z) / 2, hR = v.level(z), VW = v.valley(z);
  let h;
  if (d < w2) h = hR - (0.3 + 0.8 * (1 - (d / w2) ** 2));
  else {
    const t = (d - w2) / VW;
    h = hR + 0.3 + 0.55 * sstep(0, 5, d - w2) + v.wall(z) * Math.pow(sstep(0.14, 1.0, t), 1.35) + (fbm(x / 60, z / 60, 4, s) - 0.5) * 12 * sstep(0.3, 1.1, t) + 34 * sstep(1.15, 2.7, t) + (fbm(x / 9, z / 9, 2, s + 9) - 0.5) * 0.25;
  }
  // creek valleys cut down to their own water levels
  for (const c of [v.alder, v.mill]) {
    const q = nearestOnPath(c, x, z), wl = v.creekLevel(c, q.s), cw = 1.7;
    const ch = q.d < cw ? wl - 0.25 - 0.45 * (1 - (q.d / cw) ** 2) : wl + 0.25 + 9 * Math.pow(sstep(cw, 32, q.d), 1.3) + (fbm(x / 30, z / 30, 3, s + 5) - 0.5) * 4 * sstep(8, 30, q.d);
    h = Math.min(h, lerp(h, ch, sstep(42, 14, q.d)));
  }
  // the mountain over the mother lode (kept off Alder Creek and out of the river canyon)
  const [mx, mz] = v.mountain, md = Math.hypot(x - mx, z - mz);
  h += 30 * Math.exp(-(md * md) / (90 * 90)) * sstep(6, 30, nearestOnPath(v.alder, x, z).d) * sstep(w2, w2 + 30, d);
  // camp terrace at height 0 (never filling the river)
  const cd = Math.hypot(x - CAMP.x, z - CAMP.z);
  h = lerp(h, 0, sstep(CAMP.flat + 14, CAMP.flat, cd) * sstep(w2, w2 + 2.5, d));
  return h;
}

// how much gold the water left here (0 = none, ~1 = medium, 2+ = rich)
export function richness(x, z, world) {
  const v = world.valley, s = world.seed, d = v.dist(x, z), w2 = v.width(z) / 2;
  let r = 0;
  if (d < w2) r = 0.32;
  // inside of bends: the gravel bars
  const side = Math.sign(x - v.x(z)), cv = v.curv(z);
  if (d >= w2 - 2 && d < w2 + 26 && side === Math.sign(cv)) r = Math.max(r, Math.min(2.6, Math.abs(cv) * 420) * sstep(w2 + 26, w2 + 3, d));
  if (d < w2 + 36) r = Math.max(r, 0.2 * sstep(w2 + 36, w2, d));
  // gold comes down Alder Creek from the quartz country: richer below the confluence
  r *= z > v.zJ ? 0.55 + 1.7 * Math.exp(-(z - v.zJ) / 210) : 0.4;
  const a = nearestOnPath(v.alder, x, z);
  if (a.d < 10) r = Math.max(r, (0.9 + 1.8 * a.s) * sstep(10, 2, a.d));
  const m = nearestOnPath(v.mill, x, z);
  if (m.d < 7) r = Math.max(r, 0.22 * sstep(7, 1, m.d));
  // patchiness, and barren stretches with no recoverable gold
  r *= 0.3 + 1.4 * fbm(x / 30 + 3, z / 30 - 8, 3, s + 11);
  if (fbm(x / 64 - 5, z / 64 + 2, 2, s + 23) < 0.38) r *= 0.1;
  // a fair bar just below the camp, bare at the surface, so the first pans pay
  const ws = v.sites['wash-site'], cd = Math.hypot(x - ws[0] + 1, z - ws[1] - 14);
  if (cd < 16) r = Math.max(r, 0.82 * sstep(16, 7, cd));
  return r;
}
const grade = r => (r < 0.3 ? 'gravel-low' : r < 1.05 ? 'gravel-medium' : 'gravel-high');

// the material column at a point, top down: [[material, metres], ...]
export function column(x, z, P, seed, world) {
  const v = world.valley, S = v.sites, d = v.dist(x, z), w2 = v.width(z) / 2, VW = v.valley(z), t = Math.max(0, (d - w2) / VW);
  const n1 = fbm(x / 23, z / 23, 3, seed + 31), n2 = fbm(x / 41 + 7, z / 41, 3, seed + 37), n3 = fbm(x / 13, z / 13, 2, seed + 41);
  const a = nearestOnPath(v.alder, x, z), m = nearestOnPath(v.mill, x, z), creek = Math.min(a.d, m.d);
  const near = (k, r) => Math.hypot(x - S[k][0], z - S[k][1]) < r, out = [];
  // the camp terrace: trodden earth
  if (Math.hypot(x - CAMP.x, z - CAMP.z) < CAMP.radius - 14 && d > w2 + 8) return [['topsoil', 0.3], ['gravel-low', 0.6], ['rock', 1.2]];
  // the impossible vein: a bare quartz face above the creek
  if (near('vein', 7)) return [['quartz-ore', 1.0 + n3 * 0.8], ['high-grade-ore', 0.7], ['quartz-ore', 1.0], ['rock', 1.5]];
  const inCh = d < w2 || creek < 1.7, floor = t < 0.42 || creek < 16;
  const r = richness(x, z, world);
  const bar = !inCh && d < w2 + 22 && r > 0.7;   // gravel bars lie bare at the surface
  // meadows keep their turf; steep walls and the high country show bare rock and scree
  const bare = (t > 1.0 && n1 < 0.45) || (t > 1.4 && n1 < 0.56) || (z < v.zf1 && t > 0.6 && n3 < 0.4);
  if (!inCh && !bar && !bare && d > w2 + 3.5 && creek > 3.5) out.push(['topsoil', 0.18 + 0.32 * n1]);
  if (!inCh && !bar && (d < w2 + 11 || creek < 5)) out.push(['river-sand', 0.15 + 0.35 * n2]);
  const allu = inCh ? 0.6 : floor ? 0.7 + 1.6 * n2 * (1 - Math.min(1, t)) : Math.max(0, 0.7 - t * 0.9) * n2;
  if (allu > 0.06) {
    const clay = floor && !inCh && !bar && n1 > 0.58 ? 0.3 + (n1 - 0.58) * 3 : 0;
    const upper = allu * (clay > 0 ? 0.4 : 0.55), lower = allu - upper;
    // bars are washed clean by every flood: their surface gravel is as rich as the spot
    out.push([grade(r * (bar ? 1 : 0.75)), upper]);
    if (clay > 0) out.push(['clay', clay]);
    // heavy minerals settle just above bedrock; crevices hold black sand
    const rr = r * (clay > 0 ? 2.3 : 1.6);
    out.push([rr > 1.3 && n3 > 0.56 ? 'black-sand' : grade(rr), lower]);
  }
  // weathered bedrock, with quartz veins in the north-east quartz country
  const vq = Math.abs(Math.sin((x * 0.8 + z * 0.6) / 17 + n2 * 2.2));
  const qz = sstep(-0.15 * v.H, 0.5 * v.H, x - z * 0.4) * sstep(0.25 * v.H, -0.35 * v.H, z);
  if (vq < 0.1 * qz + (near('settlement', 45) ? 0.06 : 0)) out.push(['quartz-ore', 0.45 + n1 * 1.1], ['rock', 0.9]);
  else out.push(['rock', 0.7 + n3 * 1.4]);
  // the mother lode: rich ore under a cap of rock beneath the mountain
  const ml = Math.hypot(x - S['mother-lode'][0], z - S['mother-lode'][1]);
  if (ml < 36) { const k = out.length - 1; out.splice(k, 0, ['rock', 0.6 + 1.2 * sstep(36, 14, ml)], ['high-grade-ore', 0.5 + 2.6 * sstep(36, 10, ml)]); }
  return out;
}

function bed(x, z, P, seed, world) {
  let th = 0; for (const [, t] of column(x, z, P, seed, world)) th += t;
  return surface(x, z, world) - th;
}

// forests on the slopes, boulders, logs, river stones and shrubs: placed from the same geometry
function decor(world, rng) {
  const v = world.valley, out = [], H = world.HALF, S = v.sites;
  const clear = (x, z) => Math.hypot(x - CAMP.x, z - CAMP.z) < CAMP.radius + 4 || Object.entries(S).some(([k, p]) => Math.hypot(x - p[0], z - p[1]) < (k.includes('bridge') || k.includes('falls') ? 9 : k === 'mother-lode' ? 30 : 16));
  for (let i = 0; i < 2600 && out.length < 1300; i++) {
    const x = rng.range(-H + 5, H - 5), z = rng.range(-H + 5, H - 5), d = v.dist(x, z), w2 = v.width(z) / 2, t = (d - w2) / v.valley(z);
    if (clear(x, z)) continue;
    const c = Math.min(nearestOnPath(v.alder, x, z).d, nearestOnPath(v.mill, x, z).d);
    if (d < w2 + 1.2 || c < 2.6) continue;
    const forest = fbm(x / 52, z / 52, 3, world.seed + 77) + (t > 0.9 ? 0.12 : 0);
    if (t > 0.2 && forest > 0.46 && c > 9) out.push({ x, z, asset: rng.chance(0.2) ? 'pine-tall' : rng.chance(0.12) ? 'pine-dead' : 'pine', scale: rng.range(0.75, 1.35), rotation: rng.range(0, 6.283), sink: 0.25 });
    else if (rng.chance(0.3)) out.push({ x, z, asset: rng.pick(['shrub', 'shrub', 'grass-tuft', 'grass-tuft', 'grass-tuft', 'boulder', 'boulder', 'log', 'flowers']), scale: rng.range(0.7, 1.4), rotation: rng.range(0, 6.283), sink: 0.12 });
  }
  for (let i = 0; i < 220; i++) { const z = rng.range(-H + 8, H - 8), side = rng.chance(0.5) ? 1 : -1, x = v.x(z) + side * (v.width(z) / 2 + rng.range(-1, 3)); if (!clear(x, z)) out.push({ x, z, asset: 'river-stone', scale: rng.range(0.5, 1.5), rotation: rng.range(0, 6.283), sink: 0.15 }); }
  // white quartz outcrops in the quartz country
  for (let i = 0; i < 400 && out.length < 1500; i++) { const x = rng.range(-H + 10, H - 10), z = rng.range(-H + 10, H - 10); const col = column(x, z, {}, world.seed, world); if (col[0]?.[0] === 'quartz-ore' || (col.length && col[col.length - 2]?.[0] === 'quartz-ore' && v.dist(x, z) > 40 && rng.chance(0.4))) if (!clear(x, z)) out.push({ x, z, asset: 'quartz-outcrop', scale: rng.range(0.6, 1.2), rotation: rng.range(0, 6.283), sink: 0.3 }); }
  return out;
}

// the hills beyond the edge of the map
function far(x, z, seed) { return 5 + fbm(x * 0.006, z * 0.006, 3, seed + 3) * 11; }

// where the water comes from: the river is held at its level where it enters and leaves the map,
// and each creek has a spring at its head.
// The extra half metre upstream is the discharge that keeps the lower river full.
function water(world) {
  const v = world.valley, H = world.HALF, heads = [], springs = [];
  for (const z of [-H + world.CELL, H - world.CELL]) for (let x = v.x(z) - v.width(z) / 2; x <= v.x(z) + v.width(z) / 2; x += world.CELL) heads.push({ x, z, level: v.level(z) + (z < 0 ? 0.5 : 0) });
  for (const c of [v.alder, v.mill]) { const [x, z] = c[c.length - 1]; springs.push({ x: clamp(x, -H + 8, H - 8), z: clamp(z, -H + 8, H - 8), rate: c === v.alder ? 5 : 3 }); }
  const fill = (x, z) => {
    if (v.dist(x, z) < v.width(z) / 2 + 1) return v.level(z) - 0.12;
    // the creeks start already running, so they need not trickle all the way down first
    for (const c of [v.alder, v.mill]) { const q = nearestOnPath(c, x, z); if (q.d < 2.5) return v.creekLevel(c, q.s) + 0.1; }
    return null;
  };
  return { heads, springs, fill };
}

export const alderValley = { water, prepare, bed, column, decor, far, ground: (x, z, P, seed, world) => surface(x, z, world), bedNoise: (x, z, seed) => fbm(x / 6, z / 6, 2, seed + 3), sites: w => w.valley.sites };

// near the river or a creek (for panning)
export function nearWater(world, x, z, within = 2.5) {
  if (world.water) return world.water.near(x, z, within);
  const v = world.valley; if (!v) return false;
  if (v.dist(x, z) < v.width(z) / 2 + within) return true;
  return nearestOnPath(v.alder, x, z).d < 1.7 + within || nearestOnPath(v.mill, x, z).d < 1.7 + within;
}
export { nearestOnPath, surface };

export function register({ registries }) { registries.generators.register('alder-valley', alderValley); }
