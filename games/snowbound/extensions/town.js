// Harrow: the Snowbound terrain and snowpack generator ("harrow-valley").
//
// The town's layout (roads, lots, the reservoir, the rail cut, named places) is data in
// game.json (world.params.town), so the contract system, the generator and the content scripts
// all read the same roads. This module turns it into ground and snow:
//
//   * the ground: a wide flat valley floor for the town, rising north to Harrow Pass between
//     mountain walls, with a bench for the old weather station on the west ridge and a ski slope
//     to the east. Roads are graded along their length (a smoothed profile of the ground under
//     them), the reservoir is a flat basin, the rail cut a level shelf.
//   * the snowpack: fresh powder over older packed snow everywhere, deeper with altitude and in
//     drifts; firn (old, granular snow) high on the pass; ice on the reservoir. Roads carry what
//     the last plowing left: a thin fresh layer in town, packed snow and ice further out.
//
// Bedrock here is simply the ground: snow is the only thing that moves.

import { fbm } from '../../../engine/core/Random.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// polyline with cumulative lengths
export function path(pts) {
  const p = pts.map(q => [q[0], q[1]]); p.seg = []; let L = 0;
  for (let i = 0; i < p.length - 1; i++) { const s = Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]); p.seg.push(s); L += s; }
  p.total = L; return p;
}
// distance to a polyline, position along it (metres) and the unit direction there
export function onPath(p, x, z) {
  let best = Infinity, bs = 0, acc = 0, dir = [1, 0];
  for (let i = 0; i < p.length - 1; i++) {
    const [ax, az] = p[i], [bx, bz] = p[i + 1], dx = bx - ax, dz = bz - az, L = p.seg[i] || 1e-9;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (L * L), 0, 1), d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < best) { best = d; bs = acc + L * t; dir = [dx / L, dz / L]; }
    acc += L;
  }
  return { d: best, s: bs, dir };
}
export function pointAt(p, s) {
  let acc = 0;
  for (let i = 0; i < p.length - 1; i++) { const L = p.seg[i]; if (s <= acc + L || i === p.length - 2) { const t = clamp((s - acc) / (L || 1), 0, 1); return [lerp(p[i][0], p[i + 1][0], t), lerp(p[i][1], p[i + 1][1], t)]; } acc += L; }
  return p[p.length - 1];
}

// ---------------------------------------------------------------- the ground
function valleyCenter(z) { return 34 * sstep(40, -200, z); }
function valleyHalf(z) { return z > 80 ? 175 : z > -60 ? lerp(70, 175, sstep(-60, 80, z)) : lerp(44, 70, sstep(-200, -60, z)); }
function floorH(z) { return z >= 60 ? 0 : (60 - z) * 0.26 * (1 - 0.15 * sstep(-120, -220, z)); }

function natural(x, z, seed, T) {
  const cx = valleyCenter(z), hw = valleyHalf(z), dx = Math.abs(x - cx) - hw;
  let h = floorH(z) + (fbm(x / 70, z / 70, 3, seed + 5) - 0.5) * 3 * sstep(60, 20, z);
  // the town floor is level, with a gentle roll
  h += (fbm(x / 45, z / 45, 2, seed + 9) - 0.5) * 1.2 * sstep(40, 90, z);
  // mountain walls, rugged
  if (dx > 0) h += dx * 0.42 + Math.pow(dx / 30, 1.4) * 6 * fbm(x / 38, z / 38, 3, seed + 17) + (fbm(x / 18, z / 18, 2, seed + 23) - 0.5) * 4 * sstep(0, 20, dx);
  // the ski slope east of town: a long even hill
  const ski = T.ski; if (ski) { const d = Math.hypot(x - ski.x, (z - ski.z) * 0.7); h += Math.max(0, (x - ski.x + 10)) * 0.32 * sstep(ski.r, ski.r * 0.4, d); }
  // the weather-station bench on the west ridge
  return h;
}

export function prepare(world) {
  const T = world.params.town, seed = world.seed;
  const town = world.town = { ...T, roads: [], rail: null, seed };
  const nat = (x, z) => natural(x, z, seed, T);
  // grade each road: sample the ground along it and smooth the profile
  const grade = (pts, width, id, extra = {}) => {
    const p = path(pts), n = Math.max(2, Math.ceil(p.total / 3)), prof = [];
    for (let k = 0; k <= n; k++) { const [x, z] = pointAt(p, p.total * k / n); prof.push(nat(x, z)); }
    for (let pass = 0; pass < 4; pass++) { const c = prof.slice(); for (let k = 0; k <= n; k++) { let s = 0, w = 0; for (let j = -4; j <= 4; j++) { const q = clamp(k + j, 0, n); s += c[q]; w++; } prof[k] = s / w; } }
    return { id, path: p, width, prof, step: p.total / n, ...extra };
  };
  for (const r of T.roads) town.roads.push(grade(r.pts, r.width, r.id, { snow: r.snow, name: r.name }));
  if (T.rail) town.rail = grade(T.rail.pts, T.rail.width, 'rail', { snow: T.rail.snow });
  // benches for places that must be level (the station, the summit, the lodge)
  town.benches = (T.benches || []).map(b => ({ ...b, h: b.h ?? nat(b.x, b.z) }));
  const L = T.lake; if (L) town.lake = { ...L, level: L.level ?? nat(L.x, L.z) - 1.5 };
}
function roadHeight(r, s) { const k = clamp(s / r.step, 0, r.prof.length - 1), i = Math.floor(k), t = k - i; return lerp(r.prof[i], r.prof[Math.min(r.prof.length - 1, i + 1)], t); }

export function surface(x, z, world) {
  const t = world.town; let h = natural(x, z, world.seed, t);
  // benches: level pads that blend into the slope
  for (const b of t.benches) { const d = Math.hypot(x - b.x, z - b.z); if (d < b.r + 14) h = lerp(b.h, h, sstep(b.r, b.r + 14, d)); }
  // the reservoir basin
  const L = t.lake; if (L) { const d = Math.hypot(x - L.x, z - L.z); if (d < L.r + 12) h = lerp(L.level, h, sstep(L.r - 2, L.r + 12, d)); }
  // roads and the rail shelf cut and fill to their grade
  for (const r of t.rail ? [...t.roads, t.rail] : t.roads) {
    const o = onPath(r.path, x, z), half = r.width / 2; if (o.d > half + 9) continue;
    h = lerp(roadHeight(r, o.s), h, sstep(half + 0.5, half + 9, o.d));
  }
  return h;
}

// what lies where: the road (with its corridor test) nearest a point, if any
export function roadAt(world, x, z, margin = 0) {
  let best = null;
  for (const r of world.town.roads) { const o = onPath(r.path, x, z); if (o.d <= r.width / 2 + margin && (!best || o.d < best.o.d)) best = { road: r, o }; }
  return best;
}

// ---------------------------------------------------------------- the snowpack
function column(x, z, P, seed, world) {
  const t = world.town;
  const n1 = fbm(x / 40, z / 40, 3, seed + 31), n2 = fbm(x / 11, z / 11, 2, seed + 37), n3 = fbm(x / 23, z / 23, 2, seed + 41);
  const h = surface(x, z, world), e = 3.5;
  const slope = Math.hypot(surface(x + e, z, world) - surface(x - e, z, world), surface(x, z + e, world) - surface(x, z - e, world)) / (2 * e);
  const alt = Math.max(0, h) / 70;
  // the reservoir: ice under a skin of powder
  // (thickest over the stones in the middle, which stand a metre and more off the bottom)
  const L = t.lake; if (L && Math.hypot(x - L.x, z - L.z) < L.r - 1) { const rs = t.sites.ring, dr = rs ? Math.hypot(x - rs[0], z - rs[1]) : 99; return [['fresh-snow', 0.1 + n2 * 0.08], ['lake-ice', L.ice + n1 * 0.2 + 1.2 * sstep(12, 6, dr)]]; }
  // roads keep what the last plowing left, banks along them hold what the plows threw
  const r = roadAt(world, x, z, 0);
  if (r) { const lay = r.road.snow.map(([m, th], k) => [m, th * (0.85 + 0.3 * (k ? n1 : n2))]); return merge(lay); }
  let depth = (0.5 + 0.45 * n1 + 0.3 * (n2 - 0.5) + alt * 1.1) * clamp(1.15 - slope * 0.9, 0.25, 1);
  // plow banks beside the roads
  const nr = roadAt(world, x, z, 6); if (nr) depth += 0.5 * sstep(nr.road.width / 2 + 6, nr.road.width / 2 + 1.5, nr.o.d);
  // the rail cut drifts in deep
  if (t.rail) { const o = onPath(t.rail.path, x, z); if (o.d < t.rail.width / 2 + 3) depth = Math.max(depth, 1.3 + n3 * 0.6); }
  const fresh = Math.min(depth, 0.22 + 0.16 * n2), rest = depth - fresh, out = [['fresh-snow', fresh]];
  // high on the pass the old snow has turned to firn
  const firnK = sstep(-100, -170, z) * sstep(30, 60, h);
  if (rest > 0) { const f = rest * firnK * 0.7; out.push(['packed-snow', rest - f]); if (f > 0.05) out.push(['firn', f + 0.6 * firnK]); }
  return merge(out);
}
function merge(lay) { const out = []; for (const [m, th] of lay) { if (!(th > 0.001)) continue; if (out.length && out[out.length - 1][0] === m) out[out.length - 1][1] += th; else out.push([m, th]); } return out; }

function bed(x, z, P, seed, world) { return surface(x, z, world); }

// ---------------------------------------------------------------- scenery
function decor(world, rng) {
  const t = world.town, H = world.HALF, out = [];
  const keep = (x, z, m = 4) => {
    if (roadAt(world, x, z, m + 2)) return false;
    if (t.rail && onPath(t.rail.path, x, z).d < t.rail.width / 2 + m) return false;
    if (t.lake && Math.hypot(x - t.lake.x, z - t.lake.z) < t.lake.r + m) return false;
    for (const lot of t.lots || []) if (Math.abs(x - lot.x) < lot.w / 2 + m && Math.abs(z - lot.z) < lot.d / 2 + m) return false;
    for (const b of t.benches) if (Math.hypot(x - b.x, z - b.z) < b.r + m) return false;
    for (const s of Object.values(t.sites)) if (Math.hypot(x - s[0], z - s[1]) < 12) return false;
    return true;
  };
  for (let i = 0; i < 3200 && out.length < 1400; i++) {
    const x = rng.range(-H + 4, H - 4), z = rng.range(-H + 4, H - 4); if (!keep(x, z)) continue;
    const cx = valleyCenter(z), wall = Math.abs(x - cx) - valleyHalf(z), forest = fbm(x / 60, z / 60, 3, world.seed + 77) + (wall > -30 ? 0.15 : 0) - (z > 60 && wall < -40 ? 0.12 : 0);
    if (forest > 0.5 && surface(x, z, world) < 120) out.push({ x, z, asset: rng.chance(0.25) ? 'spruce-tall' : rng.chance(0.2) ? 'spruce-small' : 'spruce', scale: rng.range(0.75, 1.3), rotation: rng.range(0, 6.283), sink: 0.1, onBed: true });
    else if (rng.chance(0.18)) out.push({ x, z, asset: rng.pick(['rock-snow', 'rock-snow', 'bush-snow', 'bush-snow', 'stump-snow']), scale: rng.range(0.7, 1.4), rotation: rng.range(0, 6.283), sink: 0.1, onBed: true });
  }
  // street lamps and mailboxes along the town roads
  for (const r of t.roads) {
    if (!['main-street', 'school-lane', 'clinic-drive', 'depot-road', 'ski-road'].includes(r.id)) continue;
    for (let s = 6; s < r.path.total - 4; s += 22) {
      const [x, z] = pointAt(r.path, s), o = onPath(r.path, x, z), nx = -o.dir[1], nz = o.dir[0], side = (s / 22) % 2 < 1 ? 1 : -1, off = r.width / 2 + 1.6;
      out.push({ x: x + nx * off * side, z: z + nz * off * side, asset: 'lamp-post', scale: 1, rotation: Math.atan2(o.dir[0], o.dir[1]), sink: 0, onBed: true });
    }
  }
  return out;
}

function far(x, z, seed) { const n = fbm(x * 0.005, z * 0.005, 3, seed + 3); return 14 + n * 30 + Math.max(0, -z - 150) * 0.12; }

export const harrowValley = { prepare, bed, column, decor, far, sites: w => w.town.sites, bedNoise: (x, z, seed) => fbm(x / 7, z / 7, 2, seed + 3) };

export function register({ registries }) { registries.generators.register('harrow-valley', harrowValley); }
