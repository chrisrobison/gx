// Gold Fever procedural assets: the river surface and valley dressing (built from the world's own
// geometry), camp buildings and machinery, first-person tools for every tier, carts and vehicles,
// crews and machines, story structures, forest and relics. Simple parametrised low-poly pieces
// (planked sheds, gables, lathed pans, cone pines) are reused everywhere; smaller props live as
// declarative composites in assets.json. Everything is flat-shaded vertex colour: no textures.

import { MB, M4, trs, basis } from '../../../engine/rendering/Geometry.js';
import { mulberry32 } from '../../../engine/core/Random.js';
import { nearestOnPath } from './geology.js';

const C = {
  wood: [0.5, 0.35, 0.21], woodDark: [0.33, 0.22, 0.13], woodLight: [0.66, 0.5, 0.33], plank: [0.58, 0.42, 0.26], grey: [0.52, 0.5, 0.47],
  roof: [0.38, 0.29, 0.22], tin: [0.6, 0.62, 0.62], rust: [0.55, 0.3, 0.16], canvas: [0.87, 0.83, 0.71], stone: [0.56, 0.54, 0.51], stoneDark: [0.42, 0.41, 0.4],
  iron: [0.24, 0.24, 0.26], steel: [0.64, 0.66, 0.7], brick: [0.62, 0.31, 0.22], gold: [1, 0.8, 0.26], red: [0.66, 0.16, 0.12], green: [0.2, 0.36, 0.22],
  cream: [0.92, 0.86, 0.7], yellow: [0.95, 0.71, 0.12], orange: [0.92, 0.45, 0.12], skin: [0.86, 0.66, 0.5], denim: [0.25, 0.32, 0.48], shirt: [0.62, 0.22, 0.18],
  hat: [0.4, 0.3, 0.2], dark: [0.12, 0.11, 0.1], pine: [0.16, 0.33, 0.2], pine2: [0.2, 0.4, 0.22], bark: [0.36, 0.24, 0.16], quartz: [0.92, 0.91, 0.87], mule: [0.56, 0.43, 0.32],
  alien: [0.13, 0.14, 0.17], glow: [0.95, 0.78, 0.35],
};
const A = {};
const R0 = s => mulberry32(s);

// ---------------------------------------------------------------- natural rock
// An icosphere pushed in and out by 3D value noise, then sliced by a few random planes (the flat
// fracture faces), with mottled colour and a darker underside. `detail` 2 = 320 triangles, 1 = 80.
const ICO = [];
function ico(detail) {
  if (ICO[detail]) return ICO[detail];
  const t = (1 + Math.sqrt(5)) / 2, unit = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
  const v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(unit);
  let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let d = 0; d < detail; d++) {
    const mids = new Map(), mid = (a, b) => { const k = a < b ? a + ',' + b : b + ',' + a; if (!mids.has(k)) mids.set(k, v.push(unit(v[a].map((x, i) => x + v[b][i]))) - 1); return mids.get(k); };
    f = f.flatMap(([a, b, c]) => { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]]; });
  }
  return (ICO[detail] = { v, f });
}
const h3 = (x, y, z) => { const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return n - Math.floor(n); };
function noise3(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = t => t * t * (3 - 2 * t), u = f(x - i), v = f(y - j), w = f(z - k), mix = (a, b, t) => a + (b - a) * t;
  const plane = d => mix(mix(h3(i, j, k + d), h3(i + 1, j, k + d), u), mix(h3(i, j + 1, k + d), h3(i + 1, j + 1, k + d), u), v);
  return mix(plane(0), plane(1), w);
}
function rock(m, M, col, R, detail = 2) {
  const { v, f } = ico(detail), off = [R() * 50, R() * 50, R() * 50];
  const cuts = Array.from({ length: 5 }, () => { const a = R() * 6.283, y = R() * 1.6 - 0.6, r = Math.sqrt(1 - Math.min(1, y * y)); return { n: [Math.cos(a) * r, y, Math.sin(a) * r], d: 0.68 + R() * 0.3 }; });
  const pts = v.map(d => {
    const at = k => noise3(d[0] * k + off[0], d[1] * k + off[1], d[2] * k + off[2]) - 0.5;
    const r = 1 + at(1.3) * 0.75 + at(3) * 0.3 + (detail > 1 ? at(6.5) * 0.13 : 0);
    const p = d.map(x => x * r);
    for (const c of cuts) { const over = p[0] * c.n[0] + p[1] * c.n[1] + p[2] * c.n[2] - c.d; if (over > 0) for (let i = 0; i < 3; i++) p[i] -= c.n[i] * over; }
    const shade = 1 + at(2.2) * 0.35 + at(7) * 0.2 + Math.min(0, d[1]) * 0.3;
    return { p: tp(M, p), col: col.map(x => x * shade) };
  });
  for (const tri of f) {
    const n = m.v.length, [a, b, c] = tri.map(i => pts[i]);
    m.tri(a.p, b.p, c.p, col);
    [a, b, c].forEach((q, i) => { for (let k = 0; k < 3; k++) m.v[n + i * 9 + 6 + k] = q.col[k]; });
  }
}

// ---------------------------------------------------------------- reusable pieces
// a planked building box with a gable roof; front faces +z
function shed(m, M, w, d, h, { wall = C.wood, roof = C.roof, roofH = h * 0.45, over = 0.35, door = true, windows = 1, porch = 0 } = {}) {
  m.box(M4.chain(M, M4.T(0, h / 2, 0)), w, h, d, wall, 0.06);
  for (let k = 1; k < 6; k++) m.box(M4.chain(M, M4.T(0, h * k / 6, d / 2 + 0.01)), w + 0.02, 0.03, 0.02, C.woodDark);
  const hw = w / 2 + over, hd = d / 2 + over, top = h + roofH;
  const P = (x, y, z) => { const v = [x, y, z]; return [M[0] * v[0] + M[4] * v[1] + M[8] * v[2] + M[12], M[1] * v[0] + M[5] * v[1] + M[9] * v[2] + M[13], M[2] * v[0] + M[6] * v[1] + M[10] * v[2] + M[14]]; };
  m.quad(P(-hw, h - 0.1, hd), P(0, top, hd), P(0, top, -hd), P(-hw, h - 0.1, -hd), roof);
  m.quad(P(hw, h - 0.1, -hd), P(0, top, -hd), P(0, top, hd), P(hw, h - 0.1, hd), roof);
  m.tri(P(-w / 2, h, d / 2), P(w / 2, h, d / 2), P(0, top - 0.05, d / 2), wall); m.tri(P(w / 2, h, -d / 2), P(-w / 2, h, -d / 2), P(0, top - 0.05, -d / 2), wall);
  if (door) { m.box(M4.chain(M, M4.T(0, 1.05, d / 2 + 0.03)), 1, 2.1, 0.06, C.woodDark); m.box(M4.chain(M, M4.T(0.3, 1.05, d / 2 + 0.08)), 0.07, 0.07, 0.05, C.iron); }
  for (let i = 0; i < windows; i++) for (const sx of [-1, 1]) { const x = sx * w * (0.28 + i * 0.12); if (Math.abs(x) < 0.9) continue; m.box(M4.chain(M, M4.T(x, h * 0.55, d / 2 + 0.03)), 0.8, 0.7, 0.04, [0.2, 0.25, 0.28]); m.box(M4.chain(M, M4.T(x, h * 0.55, d / 2 + 0.05)), 0.9, 0.06, 0.04, C.woodLight); }
  if (porch) { m.box(M4.chain(M, M4.T(0, 0.12, d / 2 + porch / 2)), w, 0.24, porch, C.plank, 0.08); for (const sx of [-1, 1]) m.box(M4.chain(M, M4.T(sx * (w / 2 - 0.15), h / 2, d / 2 + porch - 0.15)), 0.18, h, 0.18, C.woodDark); m.box(M4.chain(M, M4.T(0, h - 0.05, d / 2 + porch / 2), M4.RX(-0.2)), w + 0.3, 0.08, porch + 0.3, C.tin); }
}
const sign = (m, M, w, h, col = C.cream) => { m.box(M, w, h, 0.06, col); m.box(M4.chain(M, M4.T(0, 0, -0.02)), w + 0.12, h + 0.12, 0.05, C.woodDark); };
// lettering as blocky bars (enough to read as a sign at a distance)
function letters(m, M, n, w, h, col = C.dark) { const R = R0(n * 7 + 3); for (let i = 0; i < n; i++) { const x = -w / 2 + (i + 0.5) * w / n; m.box(M4.chain(M, M4.T(x, 0, 0.04)), w / n * 0.62, h * (0.55 + R() * 0.3), 0.02, col); } }
function barrel(m, M, col = C.wood) { m.lathe(M, [[0, 0], [0.3, 0], [0.36, 0.45], [0.3, 0.9], [0, 0.9]], 10, col, 0.05); m.ring(M4.chain(M, M4.T(0, 0.2, 0)), 0.33, 0.025, 10, C.iron); m.ring(M4.chain(M, M4.T(0, 0.7, 0)), 0.33, 0.025, 10, C.iron); }
function pan(m, M, r = 0.2, col = C.steel) { m.lathe(M, [[0, 0], [r * 0.55, 0], [r, r * 0.3], [r * 1.02, r * 0.33], [r * 0.95, r * 0.33], [r * 0.5, r * 0.04], [0, r * 0.04]], 14, col); }
function person(m, M, { shirt = C.shirt, pants = C.denim, hat = C.hat, beard = false, pose = 0 } = {}) {
  for (const sx of [-1, 1]) m.box(M4.chain(M, M4.T(sx * 0.11, 0.42, 0), M4.RX(pose * sx * 0.4)), 0.15, 0.84, 0.17, pants);
  m.box(M4.chain(M, M4.T(0, 1.12, 0)), 0.44, 0.6, 0.25, shirt, 0.05);
  for (const sx of [-1, 1]) m.box(M4.chain(M, M4.T(sx * 0.29, 1.1, 0.05), M4.RX(-0.4 - pose * 0.5), M4.T(0, -0.2, 0)), 0.12, 0.55, 0.13, shirt);
  m.box(M4.chain(M, M4.T(0, 1.58, 0)), 0.24, 0.27, 0.24, C.skin);
  if (beard) m.box(M4.chain(M, M4.T(0, 1.5, 0.1)), 0.22, 0.14, 0.08, [0.35, 0.25, 0.18]);
  m.cyl(M4.chain(M, M4.T(0, 1.68, 0)), 0.3, 0.3, 0.04, 10, hat); m.cyl(M4.chain(M, M4.T(0, 1.7, 0)), 0.16, 0.14, 0.16, 10, hat);
}
// a smooth-ish tube through cross-sections [x, y, z, half width, half depth, colour], capped at
// both ends; used for animal bodies and limbs that run mostly in the y-z plane
function tube(m, M, nodes, seg = 9) {
  const rings = nodes.map((n, i) => {
    const a = nodes[Math.max(0, i - 1)], b = nodes[Math.min(nodes.length - 1, i + 1)], ty = b[1] - a[1], tz = b[2] - a[2], l = Math.hypot(ty, tz) || 1, up = [0, tz / l, -ty / l];
    return Array.from({ length: seg }, (_, k) => { const q = k / seg * 6.2832, c = Math.cos(q) * n[3], d = Math.sin(q) * n[4]; return tp(M, [n[0] + c, n[1] + up[1] * d, n[2] + up[2] * d]); });
  });
  for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < seg; k++) { const j = (k + 1) % seg; m.quad(rings[i][k], rings[i][j], rings[i + 1][j], rings[i + 1][k], nodes[i][5]); }
  for (const i of [0, nodes.length - 1]) { const n = nodes[i], c = tp(M, [n[0], n[1], n[2]]); for (let k = 0; k < seg; k++) m.tri(c, rings[i][k], rings[i][(k + 1) % seg], n[5]); }
}
// faces -z, about 1.3 m at the withers
function mule(m, M, col = C.mule) {
  const k = f => col.map(x => Math.min(1, x * f)), coat = col, shade = k(0.82), pale = [0.74, 0.66, 0.55], black = [0.1, 0.08, 0.07], hoof = [0.17, 0.14, 0.12];
  // barrel: rump, hips, belly, ribs, withers, chest
  tube(m, M, [[0, 1.08, 0.82, 0.1, 0.14, coat], [0, 1.1, 0.7, 0.25, 0.27, coat], [0, 1.08, 0.45, 0.31, 0.31, coat], [0, 1.0, 0.1, 0.32, 0.33, coat], [0, 1.02, -0.25, 0.3, 0.33, coat], [0, 1.08, -0.52, 0.26, 0.33, coat], [0, 1.04, -0.7, 0.19, 0.24, coat], [0, 1.02, -0.76, 0.08, 0.1, coat]], 12);
  // neck, then head: broad jaw tapering to a pale muzzle
  tube(m, M, [[0, 1.14, -0.52, 0.17, 0.25, coat], [0, 1.36, -0.8, 0.12, 0.2, coat], [0, 1.57, -0.99, 0.1, 0.14, coat], [0, 1.68, -1.08, 0.09, 0.11, coat]]);
  tube(m, M, [[0, 1.7, -0.99, 0.09, 0.09, coat], [0, 1.66, -1.12, 0.135, 0.15, coat], [0, 1.52, -1.29, 0.105, 0.12, coat], [0, 1.38, -1.43, 0.072, 0.082, shade]]);
  tube(m, M, [[0, 1.385, -1.425, 0.082, 0.09, pale], [0, 1.31, -1.5, 0.082, 0.088, pale], [0, 1.27, -1.54, 0.05, 0.055, pale]]);
  for (const sx of [-1, 1]) {
    m.sphere(trs(...tp(M, [sx * 0.125, 1.67, -1.16]), 0, 0, 0, 0.03), 1, 6, 4, black);
    m.sphere(trs(...tp(M, [sx * 0.055, 1.3, -1.535]), 0, 0, 0, 0.018), 1, 5, 3, black);
    // the long ears that make it a mule
    tube(m, M, [[sx * 0.08, 1.76, -1.08, 0.035, 0.03, coat], [sx * 0.12, 1.91, -1.05, 0.055, 0.025, coat], [sx * 0.155, 2.04, -1.02, 0.035, 0.018, shade], [sx * 0.17, 2.12, -1.0, 0.006, 0.006, black]], 7);
    // legs: forearm, knee, cannon, fetlock; thigh, hock, cannon, fetlock
    const x = sx * 0.19;
    tube(m, M, [[x, 1.02, -0.53, 0.11, 0.14, coat], [x, 0.76, -0.55, 0.075, 0.09, coat], [x, 0.52, -0.55, 0.055, 0.062, shade], [x, 0.46, -0.545, 0.04, 0.045, shade], [x, 0.17, -0.545, 0.038, 0.043, shade], [x, 0.1, -0.56, 0.048, 0.055, shade]], 7);
    tube(m, M, [[x, 1.08, 0.53, 0.12, 0.2, coat], [x, 0.82, 0.5, 0.085, 0.13, coat], [x, 0.54, 0.68, 0.052, 0.07, shade], [x, 0.44, 0.67, 0.04, 0.048, shade], [x, 0.17, 0.62, 0.038, 0.043, shade], [x, 0.1, 0.6, 0.048, 0.055, shade]], 7);
    for (const z of [-0.575, 0.585]) tube(m, M, [[x, 0.115, z, 0.05, 0.058, hoof], [x, 0.0, z - 0.02, 0.07, 0.082, hoof]], 7);
  }
  // mane, forelock and tail
  for (let i = 0; i < 11; i++) { const t = i / 10, y = 1.4 + 0.39 * t, z = -0.55 - 0.5 * t; m.tri(tp(M, [0, y - 0.05, z + 0.05]), tp(M, [0, y + 0.13, z + 0.01]), tp(M, [0, y + 0.02, z - 0.07]), black); }
  tube(m, M, [[0, 1.2, 0.8, 0.045, 0.045, coat], [0, 1.0, 0.93, 0.035, 0.035, shade], [0, 0.78, 0.96, 0.03, 0.03, black], [0, 0.6, 0.96, 0.08, 0.08, black], [0, 0.34, 0.95, 0.012, 0.012, black]], 7);
}
const tp = (M, v) => [M[0] * v[0] + M[4] * v[1] + M[8] * v[2] + M[12], M[1] * v[0] + M[5] * v[1] + M[9] * v[2] + M[13], M[2] * v[0] + M[6] * v[1] + M[10] * v[2] + M[14]];
function wheel(m, M, r, w, col = C.woodDark, spokes = 8) {
  m.cyl(M4.chain(M, M4.RZ(Math.PI / 2), M4.T(0, -w / 2, 0)), r * 0.18, r * 0.18, w, 8, C.iron);
  for (let k = 0; k < 14; k++) { const a = k / 14 * 6.283, b = (k + 1) / 14 * 6.283; m.beam(tp(M, [0, Math.cos(a) * r, Math.sin(a) * r]), tp(M, [0, Math.cos(b) * r, Math.sin(b) * r]), w, r * 0.14, col); }
  for (let k = 0; k < spokes; k++) { const a = k / spokes * 6.283; m.beam(tp(M, [0, 0, 0]), tp(M, [0, Math.cos(a) * r * 0.92, Math.sin(a) * r * 0.92]), w * 0.4, r * 0.07, col); }
}
function tyre(m, M, r, w) { m.cyl(M4.chain(M, M4.RZ(Math.PI / 2), M4.T(0, -w / 2, 0)), r, r, w, 12, [0.13, 0.12, 0.12], 0.05); m.cyl(M4.chain(M, M4.RZ(Math.PI / 2), M4.T(0, -w / 2 - 0.01, 0)), r * 0.55, r * 0.55, w + 0.02, 10, C.steel); }

// ---------------------------------------------------------------- the river (built from the world's own geometry)
// vertex colour = (flow x, flow z, depth 0..1) for the flowing-water shader mode
A['river-water'] = (m, _p, ctx) => {
  const w = ctx.world, v = w?.valley; if (!v) return;
  const H = v.H + 12, cols = [-1, -0.55, 0, 0.55, 1];
  // Water never hangs in the air: it is at most `over` above the ground as it was before digging
  // (it keeps its level, and fills holes dug beside it). The creeks are narrower
  // than the terrain grid, so they also stay `under` above it, or the ground would cut them apart.
  const lie = (x, y, z, under, over) => {
    if (!w.inBounds(x, z, 0)) return y;
    const g = w.originalHeight(x, z);
    return Math.max(g + under, Math.min(y, g + over));
  };
  const strip = (pts, speed, under = -Infinity, over = 0.1) => {
    for (let k = 0; k < pts.length - 1; k++) {
      const row = q => { const [x, z, hw, y, dx, dz] = pts[q]; return cols.map(c => { const d = 1 - c * c; const px = x - dz * c * hw, pz = z + dx * c * hw; return { p: [px, lie(px, y, pz, under, over), pz], col: [dx * speed * (0.6 + 0.4 * d), dz * speed * (0.6 + 0.4 * d), 0.15 + 0.85 * d] }; }); };
      const a = row(k), b = row(k + 1);
      for (let c = 0; c < cols.length - 1; c++) { const tri = (P, Q, R) => { const n = m.v.length; m.tri(P.p, Q.p, R.p, [0, 0, 0]); for (let i = 0; i < 3; i++) { const s = [P, Q, R][i]; m.v[n + i * 9 + 6] = s.col[0]; m.v[n + i * 9 + 7] = s.col[1]; m.v[n + i * 9 + 8] = s.col[2]; } }; tri(a[c], b[c], b[c + 1]); tri(a[c], b[c + 1], a[c + 1]); }
    }
  };
  const pts = [];
  for (let z = -H; z <= H; z += (Math.abs(z - v.zf1) < 8 || Math.abs(z - v.zf2) < 8) ? 0.7 : 2.5) {
    const x = v.x(z), x2 = v.x(z + 1), dx0 = x2 - x, l = Math.hypot(dx0, 1), dx = dx0 / l, dz = 1 / l;
    // faster, white water for some metres below each waterfall (water flows towards +z)
    const rush = v.falls.reduce((t, f) => t + Math.exp(-(((z - f - 5) / 7) ** 2)), 0);
    pts.push([x, z, v.width(z) / 2 + 0.9, v.level(z) - 0.12, dx * (1 + 1.3 * rush), dz * (1 + 1.3 * rush)]);
  }
  strip(pts, 1.2);
  for (const c of [v.alder, v.mill]) {
    const cp = []; const n = 360;
    for (let i = 0; i <= n; i++) {
      const s = i / n, j = Math.min(c.length - 2, Math.floor(s * (c.length - 1))), f = s * (c.length - 1) - j, a = c[j], b = c[j + 1];
      const x = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      // creeks flow towards their mouth (index 0)
      cp.push([x, z, 1.9 - 0.5 * s, v.creekLevel(c, s) - 0.08, -(b[0] - a[0]) / L, -(b[1] - a[1]) / L]);
    }
    strip(cp, 0.8, 0.08, 0.35);
  }
};
// bridges, waterfall pools and rocks, stepping stones: world-space dressing built from the sites
A['valley-dressing'] = (m, _p, ctx) => {
  const w = ctx.world, v = w?.valley; if (!v) return;
  const S = v.sites, R = R0(w.seed + 5), g = (x, z) => w.groundFn(x, z);
  // where something designed to sit at y actually sits: not above the ground, and down with digging
  const rest = (x, z, y, clear = 0.25) => { const at = Math.min(y, w.originalHeight(x, z) + clear); return at - w.dugBelow(x, z, at); };
  const span = (ax, az, bx, bz, y) => Math.min(y, Math.max(w.originalHeight(ax, az), w.originalHeight(bx, bz)) + 0.3) - Math.max(w.dugBelow(ax, az, y), w.dugBelow(bx, bz, y));
  // footbridge across the river below the camp
  { const [x, z] = S['bridge-camp'], hw = v.width(z) / 2 + 3.5, ang = Math.atan2(v.x(z + 1) - v.x(z - 1), 2), y = span(x - Math.cos(ang) * hw, z + Math.sin(ang) * hw, x + Math.cos(ang) * hw, z - Math.sin(ang) * hw, v.level(z) + 1.0);
    const M = M4.chain(M4.T(x, y, z), M4.RY(ang));
    for (let k = -Math.ceil(hw / 0.5); k <= Math.ceil(hw / 0.5); k++) m.box(M4.chain(M, M4.T(k * 0.5, 0, 0)), 0.46, 0.1, 2.2, R() < 0.1 ? C.woodDark : C.plank, 0.12);
    for (const sz of [-1, 1]) { m.box(M4.chain(M, M4.T(0, -0.15, sz * 0.9)), hw * 2 + 0.6, 0.22, 0.25, C.woodDark); m.box(M4.chain(M, M4.T(0, 0.85, sz * 1.0)), hw * 2, 0.1, 0.1, C.wood); for (let k = -2; k <= 2; k++) m.box(M4.chain(M, M4.T(k * hw / 2.2, 0.4, sz * 1.0)), 0.12, 0.9, 0.12, C.woodDark); }
    for (const sx of [-1, 0, 1]) { const bx = sx * hw * 0.55; m.box(M4.chain(M, M4.T(bx, -1.4, 0)), 0.3, 2.6, 0.3, C.woodDark); } }
  // log bridge over Alder Creek
  { const [x, z] = S['alder-bridge'], q = nearestOnPath(v.alder, x, z); const i = Math.round(q.s * (v.alder.length - 1)), a = v.alder[Math.max(0, i - 1)], b = v.alder[Math.min(v.alder.length - 1, i + 1)], ang = Math.atan2(b[0] - a[0], b[1] - a[1]) + Math.PI / 2;
    const y = span(x - Math.sin(ang) * 3.5, z - Math.cos(ang) * 3.5, x + Math.sin(ang) * 3.5, z + Math.cos(ang) * 3.5, v.creekLevel(v.alder, q.s) + 0.7);
    for (const o of [-0.35, 0.35]) m.cyl(M4.chain(M4.T(x, y, z), M4.RY(ang), M4.T(o, 0, 0), M4.RX(Math.PI / 2), M4.T(0, -3.5, 0)), 0.26, 0.24, 7, 8, C.bark, 0.08);
    m.box(M4.chain(M4.T(x, y + 0.75, z), M4.RY(ang), M4.T(0.75, 0, 0)), 0.08, 0.08, 6.6, C.wood); }
  // below each waterfall: a pool rim of boulders, and white water
  for (const zf of v.falls) {
    const x = v.x(zf), hw = v.width(zf) / 2;
    for (let k = 0; k < 16; k++) { const a = R() * 6.28, r = hw + 1.5 + R() * 3, bx = x + Math.cos(a) * r, bz = zf + 2 + Math.sin(a) * r * 0.7; rock(m, trs(bx, rest(bx, bz, g(bx, bz) - 0.2), bz, R() * 3, 0, 0, 0.8 + R() * 1.2, 0.5 + R() * 0.7, 0.8 + R()), R() < 0.5 ? C.stone : C.stoneDark, R); }
    for (let k = 0; k < 6; k++) { const bx = x + (R() - 0.5) * hw * 1.6, bz = zf - 1 - R() * 2; rock(m, trs(bx, rest(bx, bz, v.level(zf) + 2.5 + R()), bz, R() * 6.28, 0, 0, 0.7 + R(), 0.5 + R() * 0.5, 0.7), C.stoneDark, R); }
  }
  // stepping stones across Mill Creek mouth and a cairn at the creek
  { const [x, z] = S['mill-mouth']; for (let k = 0; k < 5; k++) { const bx = x - 2 + k * 0.9, bz = z + (R() - 0.5); m.cyl(M4.T(bx, rest(bx, bz, v.level(z) - 0.25, 0), bz), 0.35, 0.3, 0.4, 7, C.stone, 0.2); } }
};

// ---------------------------------------------------------------- forest and stone
// ---------------------------------------------------------------- plants
// a triangle with its own colour at each corner
function leaf(m, a, b, c, ca, cb = ca, cc = ca) {
  const n = m.v.length; m.tri(a, b, c, ca);
  [ca, cb, cc].forEach((col, i) => { for (let k = 0; k < 3; k++) m.v[n + i * 9 + 6 + k] = col[k]; });
}
const tint = (col, k) => col.map(x => x * k);
// a conifer: tiers of separate drooping boughs, shorter towards the top, dark inside and light at
// the tips, over a thin dark core that keeps the crown from looking hollow
function conifer(m, R, { base, top, radius, tiers, boughs, trunk }) {
  m.cyl(M4.T(0, 0, 0), trunk, trunk * 0.25, top - 0.6, 7, C.bark, 0.12);
  for (let k = 0; k < tiers; k++) {
    const t = k / (tiers - 1), y = base + (top - base - 0.9) * t, r = radius * (1 - 0.82 * t) * (0.9 + R() * 0.2), col = tint(k % 2 ? C.pine : C.pine2, 0.9 + R() * 0.25), spin = R() * 6.283;
    m.cyl(M4.T(0, y - 0.15, 0), r * 0.52, 0.04, 1.15, 6, tint(col, 0.6), 0.08);
    for (let j = 0; j < boughs; j++) {
      const a = spin + (j + (R() - 0.5) * 0.45) / boughs * 6.283, len = r * (0.75 + R() * 0.45), w = 4.6 / boughs, droop = len * (0.22 + R() * 0.16);
      const at = (ang, d, h) => [Math.cos(ang) * d, h, Math.sin(ang) * d];
      const root = [0, y + 0.55, 0], mid = at(a, len * 0.6, y + 0.12), tip = at(a, len, y + 0.12 - droop), left = at(a - w * 0.55, len * 0.68, y - droop * 0.75), right = at(a + w * 0.55, len * 0.68, y - droop * 0.75);
      const dark = tint(col, 0.65), light = tint(col, 1.3);
      leaf(m, root, left, mid, dark, col, col); leaf(m, root, mid, right, dark, col, col);
      leaf(m, mid, left, tip, col, col, light); leaf(m, mid, tip, right, col, light, col);
    }
  }
  m.cyl(M4.T(0, top - 1.2, 0), 0.32, 0.01, 1.3, 6, C.pine2, 0.1);
}
A.pine = m => conifer(m, R0(11), { base: 1.3, top: 7.4, radius: 2.1, tiers: 8, boughs: 9, trunk: 0.24 });
A['pine-tall'] = m => conifer(m, R0(12), { base: 2.6, top: 11.8, radius: 2.5, tiers: 11, boughs: 9, trunk: 0.34 });
A['pine-dead'] = m => { m.cyl(M4.T(0, 0, 0), 0.25, 0.08, 7, 6, [0.45, 0.4, 0.35], 0.1); const R = R0(4); for (let k = 0; k < 7; k++) { const y = 2 + k * 0.7, a = R() * 6.28, l = 1.4 - k * 0.15; m.beam([0, y, 0], [Math.cos(a) * l, y + 0.4, Math.sin(a) * l], 0.07, 0.07, [0.45, 0.4, 0.35]); } };
// a bush of many small leaves scattered over three overlapping clumps
A.shrub = m => {
  const R = R0(3);
  for (let k = 0; k < 3; k++) {
    const cx = (R() - 0.5) * 0.8, cz = (R() - 0.5) * 0.8, rad = 0.38 + R() * 0.2, cy = rad * 0.75, col = [0.24 + R() * 0.09, 0.39 + R() * 0.1, 0.18];
    m.sphere(trs(cx, cy, cz, 0, 0, 0, rad * 0.62), 1, 6, 4, tint(col, 0.6), 0.1);
    for (let j = 0; j < 70; j++) {
      const a = R() * 6.283, up = R() * 1.5 - 0.5, f = Math.sqrt(1 - Math.min(1, up * up)), d = rad * (0.75 + R() * 0.4);
      const x = cx + Math.cos(a) * f * d, y = cy + up * d * 0.85, z = cz + Math.sin(a) * f * d, b = R() * 6.283, l = 0.08 + R() * 0.05;
      const c = tint(col, 0.8 + 0.3 * Math.max(0, up) + R() * 0.25);
      leaf(m, [x - Math.cos(b) * l, y, z - Math.sin(b) * l], [x, y + l * 0.9, z], [x + Math.cos(b) * l, y + l * 0.2, z + Math.sin(b) * l], c);
    }
  }
};
// curved blades: a wide lower segment and a pointed, bent tip
function blades(m, R, count, spread, height) {
  for (let k = 0; k < count; k++) {
    const a = R() * 6.283, d = R() * spread, x = Math.cos(a) * d, z = Math.sin(a) * d, h = height * (0.6 + R() * 0.6), lean = 0.08 + R() * 0.2, w = 0.018 + R() * 0.012;
    const sx = -Math.sin(a) * w, sz = Math.cos(a) * w, mx = x + Math.cos(a) * lean * 0.45, mz = z + Math.sin(a) * lean * 0.45;
    const low = [0.3 + R() * 0.08, 0.42, 0.17], mid = [0.44 + R() * 0.12, 0.58, 0.24], tip = [0.66 + R() * 0.1, 0.68, 0.34];
    leaf(m, [x - sx, 0, z - sz], [x + sx, 0, z + sz], [mx + sx * 0.7, h * 0.65, mz + sz * 0.7], low, low, mid);
    leaf(m, [x - sx, 0, z - sz], [mx + sx * 0.7, h * 0.65, mz + sz * 0.7], [mx - sx * 0.7, h * 0.65, mz - sz * 0.7], low, mid, mid);
    leaf(m, [mx - sx * 0.7, h * 0.65, mz - sz * 0.7], [mx + sx * 0.7, h * 0.65, mz + sz * 0.7], [x + Math.cos(a) * lean * 1.4, h * (0.85 + R() * 0.15), z + Math.sin(a) * lean * 1.4], mid, mid, tip);
  }
}
A['grass-tuft'] = m => blades(m, R0(8), 22, 0.18, 0.62);
// one flower head: a ring of petals around a domed centre, on a stem with two leaves
function bloom(m, R, x, z, h, petals, size, cup, col, eye) {
  const green = [0.3, 0.5, 0.2], x1 = x + (R() - 0.5) * 0.1, z1 = z + (R() - 0.5) * 0.1;
  m.beam([x, 0, z], [x1, h, z1], 0.014, 0.014, green);
  for (const s of [-1, 1]) { const y = h * (0.25 + R() * 0.25); leaf(m, [x, y, z], [x + s * 0.06, y + 0.07, z + 0.025], [x + s * 0.13, y + 0.05, z], green, [0.38, 0.58, 0.24], [0.42, 0.62, 0.26]); }
  const spin = R() * 6.283, at = (a, d, y) => [x1 + Math.cos(a) * d, h + y, z1 + Math.sin(a) * d];
  for (let k = 0; k < petals; k++) {
    const a = spin + k / petals * 6.283, w = 2.5 / petals, tip = at(a, size, size * cup), l = at(a - w, size * 0.65, size * cup * 0.6), r = at(a + w, size * 0.65, size * cup * 0.6), c = [x1, h, z1];
    leaf(m, c, l, tip, tint(col, 0.75), col, col); leaf(m, c, tip, r, tint(col, 0.75), col, col);
  }
  m.sphere(trs(x1, h + size * 0.1, z1, 0, 0, 0, size * 0.28, size * 0.2, size * 0.28), 1, 6, 3, eye);
}
// a lupine: a spike of small blossoms, tapering upwards
function lupine(m, R, x, z, h) {
  m.beam([x, 0, z], [x, h, z], 0.016, 0.016, [0.3, 0.5, 0.2]);
  for (let k = 0; k < 16; k++) { const t = k / 15, a = k * 2.4, d = 0.045 * (1 - t * 0.7), y = h * (0.5 + 0.52 * t), s = 0.03 * (1 - t * 0.5); m.sphere(trs(x + Math.cos(a) * d, y, z + Math.sin(a) * d, a, 0, 0, s), 1, 5, 3, [0.45 + t * 0.3, 0.35 + t * 0.3, 0.85], 0.12); }
}
// a Sierra meadow patch: poppies, daisies and lupines among grass
A.flowers = m => {
  const R = R0(9), spot = () => [(R() - 0.5) * 0.75, (R() - 0.5) * 0.75];
  blades(m, R, 16, 0.35, 0.36);
  for (let k = 0; k < 4; k++) bloom(m, R, ...spot(), 0.3 + R() * 0.18, 5, 0.085, 0.75, [0.98, 0.55, 0.08], [0.95, 0.75, 0.15]);
  for (let k = 0; k < 4; k++) bloom(m, R, ...spot(), 0.25 + R() * 0.2, 9, 0.072, 0.15, [0.98, 0.97, 0.92], [0.98, 0.76, 0.1]);
  for (let k = 0; k < 3; k++) lupine(m, R, ...spot(), 0.42 + R() * 0.18);
};
A.boulder = m => { const R = R0(21); for (let k = 0; k < 3; k++) rock(m, trs((R() - 0.5) * 1.3, 0.2, (R() - 0.5) * 1.3, R() * 3, R() * 0.3, 0, 0.7 + R() * 0.9, 0.5 + R() * 0.6, 0.7 + R() * 0.7), R() < 0.5 ? C.stone : C.stoneDark, R); };
A['river-stone'] = m => { rock(m, trs(0, 0.05, 0, 0, 0, 0, 0.45, 0.22, 0.35), [0.5, 0.49, 0.46], R0(5), 1); };
A.log = m => { m.cyl(M4.chain(M4.T(0, 0.28, 0), M4.RZ(Math.PI / 2), M4.T(0, -2.2, 0)), 0.3, 0.26, 4.4, 7, C.bark, 0.12); m.beam([0.8, 0.4, 0], [1.1, 0.9, 0.3], 0.08, 0.08, C.bark); };
A['quartz-outcrop'] = m => { const R = R0(17); for (let k = 0; k < 6; k++) { const x = (R() - 0.5) * 1.6, z = (R() - 0.5) * 1.2, h = 0.5 + R() * 1.1; m.cyl(M4.chain(M4.T(x, 0, z), M4.RZ((R() - 0.5) * 0.5), M4.RX((R() - 0.5) * 0.5)), 0.22 + R() * 0.15, 0.03, h, 5, C.quartz, 0.05); } m.box(M4.T(0, 0.15, 0), 1.6, 0.4, 1.1, [0.8, 0.79, 0.75], 0.1); };

// ---------------------------------------------------------------- camp
A['camp-wash-station'] = m => {
  // a plank deck at the bank with two washing tubs, a flume from upstream and a pan rack
  for (let k = -4; k <= 4; k++) m.box(M4.T(k * 0.5, 0.18, 0), 0.47, 0.1, 4.2, C.plank, 0.12);
  for (const [x, z] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) m.box(M4.T(x, -0.4, z), 0.2, 1.2, 0.2, C.woodDark);
  for (const z of [-1.1, 1.1]) { m.lathe(M4.T(-0.8, 0.25, z), [[0, 0], [0.55, 0], [0.62, 0.5], [0.56, 0.5], [0.5, 0.06], [0, 0.06]], 12, C.wood, 0.05); m.cyl(M4.T(-0.8, 0.62, z), 0.5, 0.5, 0.02, 12, [0.35, 0.55, 0.55]); }
  pan(m, trs(0.9, 0.25, -1.3, 0.3), 0.22); pan(m, trs(1.3, 0.25, 0.9, 1.1), 0.2);
  // flume on trestles
  for (let k = 0; k < 4; k++) { const z = -6 + k * 2.2; m.box(M4.T(-1.9, 0.75, z), 0.5, 0.1, 2.2, C.plank); m.box(M4.T(-2.12, 0.88, z), 0.06, 0.25, 2.2, C.woodDark); m.box(M4.T(-1.68, 0.88, z), 0.06, 0.25, 2.2, C.woodDark); m.box(M4.T(-1.9, 0.35, z), 0.12, 0.8, 0.12, C.woodDark); }
  m.box(M4.T(-1.9, 0.84, -3.2), 0.36, 0.04, 6.6, [0.4, 0.62, 0.62]);
  sign(m, trs(1.8, 1.6, 2.05, 0), 1.6, 0.5); letters(m, trs(1.8, 1.6, 2.05), 5, 1.3, 0.3); m.box(M4.T(1.8, 0.8, 2.05), 0.1, 1.6, 0.1, C.woodDark);
};
A['camp-assay-office'] = m => {
  shed(m, M4.I(), 8, 6, 3.4, { wall: [0.62, 0.48, 0.32], porch: 1.8, windows: 1 });
  // false front with the sign
  m.box(M4.T(0, 4.3, 3.05), 8.4, 2.2, 0.15, [0.62, 0.48, 0.32], 0.05); sign(m, M4.T(0, 4.6, 3.16), 5.2, 0.9, C.cream); letters(m, M4.T(0, 4.6, 3.16), 12, 4.6, 0.55, C.red);
  m.box(M4.T(0, 5.45, 3.1), 8.6, 0.15, 0.3, C.woodDark);
  // scales on a stand by the door and a lantern
  m.box(M4.T(2.6, 0.9, 3.6), 0.8, 0.8, 0.5, C.wood); m.beam([2.6, 1.3, 3.6], [2.6, 1.9, 3.6], 0.05, 0.05, [0.7, 0.55, 0.2]); m.beam([2.3, 1.9, 3.6], [2.9, 1.9, 3.6], 0.04, 0.04, [0.7, 0.55, 0.2]); for (const x of [2.3, 2.9]) m.cyl(M4.T(x, 1.55, 3.6), 0.12, 0.14, 0.05, 8, [0.75, 0.6, 0.22]);
  barrel(m, M4.T(-3.3, 0.24, 3.9));
};
A['camp-outfitter'] = m => {
  shed(m, M4.I(), 7, 8, 3.2, { wall: [0.45, 0.34, 0.24], porch: 2, windows: 1 });
  m.box(M4.T(0, 4.1, 4.05), 7.4, 1.9, 0.15, [0.45, 0.34, 0.24]); sign(m, M4.T(0, 4.3, 4.15), 4.4, 0.8, C.green); letters(m, M4.T(0, 4.3, 4.15), 9, 3.8, 0.5, C.cream);
  // tools and stock on the porch
  for (const [x, a] of [[-2.8, 0.15], [-2.4, -0.1], [-2.0, 0.2]]) { m.beam([x, 0.25, 5.6], [x + a, 1.6, 5.9], 0.05, 0.05, C.wood); m.box(trs(x, 0.3, 5.55, 0, 0.2), 0.25, 0.32, 0.03, C.steel); }
  barrel(m, M4.T(2.6, 0.24, 5.4)); barrel(m, M4.T(2.0, 0.24, 5.7), C.woodDark);
  for (const [x, z] of [[-3.6, 3], [-3.6, 2.2]]) m.box(M4.T(x, 0.35, z), 0.7, 0.7, 0.7, C.woodLight, 0.12);
  pan(m, trs(1.0, 1.7, 4.15, 0, Math.PI / 2), 0.24); pan(m, trs(1.6, 1.7, 4.15, 0, Math.PI / 2), 0.2);
};
A['camp-spoil-heap'] = m => { const R = R0(31); m.cyl(M4.T(0, 0, 0), 4.2, 1.2, 2.2, 9, [0.5, 0.48, 0.44], 0.15); for (let k = 0; k < 14; k++) { const a = R() * 6.28, r = R() * 3.5; m.sphere(trs(Math.cos(a) * r, 0.3 + (3.6 - r) * 0.45, Math.sin(a) * r, R() * 3, 0, 0, 0.4 + R() * 0.4, 0.3 + R() * 0.3, 0.4 + R() * 0.3), 1, 6, 3, R() < 0.5 ? C.stone : [0.4, 0.4, 0.38], 0.2); } };
A['camp-tailings-pile'] = m => { m.cyl(M4.T(0, -0.2, 0), 3, 0.6, 1.5, 9, [0.62, 0.6, 0.55], 0.12); m.cyl(M4.T(2.2, -0.2, 1), 1.6, 0.3, 0.9, 8, [0.58, 0.56, 0.52], 0.12); };
A['camp-campfire'] = m => { const R = R0(2); for (let k = 0; k < 9; k++) { const a = k / 9 * 6.28; m.sphere(trs(Math.cos(a) * 0.7, 0.1, Math.sin(a) * 0.7, R() * 3, 0, 0, 0.22, 0.16, 0.2), 1, 6, 3, C.stone, 0.2); } for (let k = 0; k < 4; k++) { const a = k * 1.57 + 0.3; m.beam([Math.cos(a) * 0.5, 0.05, Math.sin(a) * 0.5], [0, 0.45, 0], 0.1, 0.1, C.bark); } m.beam([-0.8, 1.2, 0], [0.8, 1.2, 0], 0.04, 0.04, C.dark); for (const s of [-1, 1]) m.beam([s * 0.8, 0, -0.2], [s * 0.8, 1.25, 0], 0.05, 0.05, C.woodDark); m.cyl(M4.T(0, 0.75, 0), 0.18, 0.16, 0.3, 8, C.iron); return [{ mb: m }, { mb: new MB().cyl(M4.T(0, 0.04, 0), 0.32, 0.05, 0.4, 6, [1, 0.5, 0.15]), emis: [1.4, 0.55, 0.12] }]; };
A['rocker-box'] = m => {
  for (const sx of [-1, 1]) m.box(M4.T(sx * 0.32, 0.55, 0), 0.05, 0.45, 1.5, C.wood); m.box(M4.T(0, 0.33, 0), 0.7, 0.05, 1.5, C.wood); m.box(M4.T(0, 0.55, -0.74), 0.7, 0.45, 0.05, C.wood);
  m.box(M4.T(0, 0.85, -0.35), 0.72, 0.18, 0.7, C.woodLight); for (let k = 0; k < 3; k++) m.box(M4.T(0, 0.38, 0.1 + k * 0.25), 0.62, 0.05, 0.04, C.woodDark);
  for (const z of [-0.5, 0.5]) m.cyl(M4.chain(M4.T(0, 0.12, z), M4.RZ(Math.PI / 2), M4.T(0, -0.42, 0)), 0.16, 0.16, 0.84, 8, C.woodDark); m.beam([0.35, 0.6, -0.6], [0.6, 1.2, -0.7], 0.05, 0.05, C.woodDark);
};
A['sluice-box'] = m => {
  // a long riffled trough on trestles, fed from upstream
  const L = 6;
  m.box(M4.chain(M4.T(0, 0.75, 0), M4.RX(0.07)), 0.7, 0.05, L, C.wood);
  for (const sx of [-1, 1]) m.box(M4.chain(M4.T(sx * 0.36, 0.92, 0), M4.RX(0.07)), 0.05, 0.36, L, C.wood);
  for (let k = 0; k < 14; k++) m.box(M4.chain(M4.T(0, 0.82, -L / 2 + 0.4 + k * 0.4), M4.RX(0.07)), 0.66, 0.06, 0.04, C.woodDark);
  m.box(M4.chain(M4.T(0, 0.92, 0), M4.RX(0.07)), 0.62, 0.02, L, [0.45, 0.66, 0.68]);
  for (let k = 0; k < 3; k++) { const z = -L / 2 + 0.8 + k * 2.2; m.box(M4.T(0, 0.36 - (k - 1) * 0.15, z), 0.9, 0.1, 0.1, C.woodDark); for (const sx of [-1, 1]) m.box(M4.T(sx * 0.4, 0.3 - (k - 1) * 0.15, z), 0.1, 0.8, 0.1, C.woodDark); }
};
A['long-tom'] = m => { A['sluice-box'](m); m.box(M4.T(0, 1.1, -3.5), 1, 0.6, 1, C.wood); m.box(M4.chain(M4.T(0, 1.15, -3.5)), 0.9, 0.04, 0.9, [0.3, 0.3, 0.32]); for (let k = 0; k < 5; k++) m.box(M4.T(0, 1.42, -3.9 + k * 0.2), 0.9, 0.03, 0.03, C.iron); };
A.trommel = m => {
  m.cyl(M4.chain(M4.T(0, 1.6, 0), M4.RX(Math.PI / 2 - 0.08), M4.T(0, -2.2, 0)), 0.75, 0.75, 4.4, 12, C.steel, 0.05);
  for (let k = 0; k < 5; k++) m.ring(M4.chain(M4.T(0, 1.6 + (k - 2) * 0.17, -2 + k), M4.RX(Math.PI / 2)), 0.78, 0.05, 14, C.iron);
  m.box(M4.T(0, 0.45, 0), 1.9, 0.18, 5, C.iron); for (const [x, z] of [[-0.8, -2], [0.8, -2], [-0.8, 2], [0.8, 2]]) m.box(M4.T(x, 0.9, z), 0.15, 1.1, 0.15, C.iron);
  m.box(M4.T(0, 2.2, -2.6), 1.6, 0.9, 1.2, C.yellow, 0.05); m.box(M4.T(1.3, 0.9, 1), 0.9, 0.8, 1.2, [0.3, 0.32, 0.3]); m.cyl(M4.T(1.3, 1.3, 1.2), 0.08, 0.08, 1.2, 6, C.dark);
};
A['mechanical-sluice'] = m => { A['sluice-box'](m); m.box(M4.T(0.9, 0.5, -3.2), 0.8, 0.7, 0.8, [0.3, 0.33, 0.32]); m.cyl(M4.T(0.9, 0.9, -3.2), 0.25, 0.25, 0.3, 8, C.red); m.beam([0.9, 1.0, -3.2], [0.1, 1.3, -3.0], 0.12, 0.12, C.iron); };
A['stamp-mill'] = m => {
  // a tall timber mill: stamps under a gable, an ore bin up the ramp, a chimney
  shed(m, M4.I(), 9, 7, 6.5, { wall: [0.46, 0.34, 0.22], roofH: 2.4, door: false, windows: 0 });
  m.box(M4.T(0, 1.6, 3.6), 5, 3.2, 0.3, C.dark);
  for (let k = 0; k < 5; k++) { const x = -1.8 + k * 0.9; m.box(M4.T(x, 3.5 - (k % 2) * 0.3, 3.75), 0.18, 3.4, 0.18, C.iron); m.box(M4.T(x, 1.6 - (k % 2) * 0.3, 3.75), 0.32, 0.5, 0.32, C.steel); }
  m.box(M4.T(0, 5.4, 3.75), 5.2, 0.3, 0.4, C.woodDark); m.box(M4.T(0, 0.6, 4.3), 5.4, 1.2, 1.2, C.wood);
  m.cyl(M4.T(-2.2, 6.4, -2.5), 0.45, 0.4, 2.2, 8, C.brick, 0.05);
  // ore bin and ramp at the back
  m.box(M4.T(0, 7, -4.5), 4, 2.4, 2.4, C.wood); for (let k = 0; k < 8; k++) m.box(M4.chain(M4.T(4.2 + k * 0.01, 3.4 + 0, -4.5), M4.RZ(0.6), M4.T(k * 0.7 - 2.5, 0, 0)), 0.65, 0.12, 2, C.plank);
};
A['ore-bin'] = m => { m.box(M4.T(0, 0.9, -0.5), 3.6, 1.8, 2.4, C.wood, 0.08); m.box(M4.T(0, 1.85, -0.5), 3.8, 0.1, 2.6, C.woodDark); for (const s of [-1, 1]) m.box(M4.T(s * 1.75, 0.9, 1.2), 0.15, 1.8, 1.2, C.woodDark); m.box(M4.chain(M4.T(0, 0.5, 1.3), M4.RX(-0.5)), 3.2, 0.08, 1.4, C.plank); sign(m, M4.T(0, 2.3, 0.75), 1.8, 0.45); letters(m, M4.T(0, 2.3, 0.75), 7, 1.5, 0.28); };
A['steam-shed'] = m => { shed(m, M4.I(), 5, 4, 3, { wall: C.woodDark, roof: C.tin, windows: 1 }); m.cyl(M4.T(1.5, 3.5, 0.5), 0.3, 0.26, 2.9, 8, C.iron); m.cyl(M4.chain(M4.T(-0.5, 1.1, 2.6), M4.RZ(Math.PI / 2), M4.T(0, -1.1, 0)), 0.65, 0.65, 2.2, 10, [0.25, 0.27, 0.28]); wheel(m, M4.T(1.6, 1.4, 2.6), 1.1, 0.15, C.iron, 6); };
A.refinery = m => {
  m.box(M4.T(0, 2.2, 0), 8, 4.4, 6, C.brick, 0.08); m.box(M4.T(0, 4.6, 0), 8.4, 0.4, 6.4, [0.5, 0.25, 0.18]);
  for (const x of [-2.6, 0, 2.6]) m.box(M4.T(x, 2.4, 3.02), 1, 1.8, 0.05, [0.2, 0.22, 0.25]); m.box(M4.T(0, 1.1, 3.05), 1.4, 2.2, 0.06, C.woodDark);
  m.cyl(M4.T(1.5, 4.8, -1.5), 0.55, 0.45, 4.4, 10, C.brick, 0.05); sign(m, M4.T(0, 4.1, 3.08), 4, 0.6, C.cream); letters(m, M4.T(0, 4.1, 3.08), 8, 3.4, 0.4, C.red);
};
A['centrifuge-plant'] = m => { m.box(M4.T(0, 0.3, 0), 6, 0.6, 6, [0.45, 0.45, 0.47]); for (const [x, z] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) { m.lathe(M4.T(x, 0.6, z), [[0, 0], [0.4, 0], [1, 1.4], [1.1, 2.2], [0, 2.2]], 12, C.steel, 0.04); m.cyl(M4.T(x, 2.8, z), 0.2, 0.2, 0.6, 8, C.orange); } m.box(M4.T(0, 3.4, 0), 4.2, 0.15, 0.3, C.yellow); m.box(M4.T(0, 3.4, 0), 0.3, 0.15, 4.2, C.yellow); };
A['mobile-plant'] = m => { m.box(M4.T(0, 1.4, 0), 7, 1.6, 3.2, C.yellow, 0.04); for (const sz of [-1, 1]) m.box(M4.T(0, 0.35, sz * 1.5), 7.4, 0.7, 0.6, C.dark); m.cyl(M4.chain(M4.T(-1, 2.9, 0), M4.RZ(Math.PI / 2 - 0.1), M4.T(0, -2, 0)), 0.8, 0.8, 4, 12, C.steel); m.beam([2.5, 2.2, 0], [4.8, 4, 0], 0.6, 0.4, C.yellow); m.box(M4.T(3, 3.2, 1.2), 1.2, 1, 1, [0.3, 0.32, 0.34]); };
A['machine-shed'] = m => { shed(m, M4.I(), 8, 10, 4.5, { wall: C.tin, roof: [0.5, 0.52, 0.52], door: false, windows: 0 }); m.box(M4.T(0, 1.9, 5.02), 5, 3.8, 0.06, C.dark); };
A['power-pole-line'] = (m, _p, ctx) => { const w = ctx.world; if (!w) return; let prev = null; for (let k = 0; k <= 9; k++) { const x = 300 - k * 30, z = 190 + Math.sin(k) * 6, at = w.groundFn(x, z), y = at - w.dugBelow(x, z, at); m.cyl(M4.T(x, y, z), 0.14, 0.11, 8, 6, C.woodDark); m.box(M4.T(x, y + 7.6, z), 0.1, 0.12, 1.8, C.woodDark); const top = [x, y + 7.75, z]; if (prev) for (const o of [-0.8, 0.8]) m.beam([prev[0], prev[1], prev[2] + o], [top[0], top[1], top[2] + o], 0.03, 0.03, C.dark); prev = top; } };

// ---------------------------------------------------------------- story structures
A['claim-wreck'] = m => {
  // a split sluice, a rusted pan, a fallen tent frame and an old rocker
  m.box(M4.chain(M4.T(-1, 0.3, 0), M4.RY(0.3), M4.RZ(0.25)), 0.7, 0.05, 4, C.woodDark); m.box(M4.chain(M4.T(-0.6, 0.45, 0.2), M4.RY(0.35), M4.RZ(-0.5)), 0.05, 0.36, 3.6, [0.3, 0.22, 0.15]);
  for (let k = 0; k < 6; k++) m.box(M4.chain(M4.T(-1, 0.36, -1.5 + k * 0.55), M4.RY(0.3)), 0.6, 0.06, 0.05, [0.25, 0.18, 0.12]);
  pan(m, trs(1.2, 0.05, 1.3, 0.4, 0.3), 0.22, C.rust);
  for (const [a, b] of [[[1.5, 0, -1.5], [2.2, 1.6, -0.6]], [[3, 0, 0.3], [2.2, 1.6, -0.6]], [[1.6, 0, -1.4], [3.1, 0.1, 0.1]]]) m.beam(a, b, 0.08, 0.08, C.woodDark);
  m.box(M4.chain(M4.T(2.7, 0.25, 1.7), M4.RY(0.8), M4.RZ(1.2)), 0.6, 0.4, 1.2, C.woodDark); m.cyl(M4.chain(M4.T(-2.2, 0.15, 1.4), M4.RZ(1.4)), 0.25, 0.25, 0.6, 8, C.rust);
};
A['miners-cabin'] = m => {
  // log walls, the roof fallen in on one side
  const logs = (x0, z0, x1, z1, n) => { for (let k = 0; k < n; k++) { const y = 0.2 + k * 0.38; m.beam([x0, y, z0], [x1, y, z1], 0.36, 0.36, k % 2 ? C.bark : [0.42, 0.29, 0.18]); } };
  logs(-2.4, -2, 2.4, -2, 7); logs(-2.4, 2, -0.6, 2, 7); logs(0.6, 2, 2.4, 2, 7); logs(-2.2, -2.2, -2.2, 2.2, 7); logs(2.2, -2.2, 2.2, 2.2, 5);
  m.box(M4.T(0, 2.4, 2), 1.4, 0.3, 0.4, C.bark);
  m.box(M4.chain(M4.T(-1.1, 3.0, 0), M4.RZ(0.55)), 3.2, 0.12, 5.2, C.roof); m.box(M4.chain(M4.T(1.6, 1.4, 0.4), M4.RZ(-1.0)), 3, 0.12, 4.4, [0.3, 0.24, 0.18]);
  m.box(M4.chain(M4.T(0.2, 1, 2.2), M4.RY(-0.7)), 1, 2, 0.08, C.woodDark); m.cyl(M4.T(-1.8, 2.6, -1.6), 0.3, 0.25, 1.4, 6, C.stone);
};
A['settlement-ruins'] = m => {
  const R = R0(77);
  const wall = (x0, z0, x1, z1, h) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(L / 0.7); for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, hh = h * (0.4 + R() * 0.6); m.box(M4.chain(M4.T(x0 + (x1 - x0) * t, hh / 2 - 0.1, z0 + (z1 - z0) * t), M4.RY(Math.atan2(x1 - x0, z1 - z0) + Math.PI / 2)), 0.72, hh, 0.5, R() < 0.5 ? C.stone : C.stoneDark, 0.12); } };
  const houses = [[-7, -6, 4, 3.5], [-1, -7, 5, 4], [6, -5, 4, 4], [-8, 2, 4, 4], [-1, 1, 6, 4.5], [7, 2, 4, 3.5], [-4, 8, 4, 3], [4, 8, 5, 3]];
  for (const [x, z, w, d] of houses) { wall(x - w / 2, z - d / 2, x + w / 2, z - d / 2, 0.9); wall(x + w / 2, z - d / 2, x + w / 2, z + d / 2, 0.9); wall(x + w / 2, z + d / 2, x - w / 2 + 1.2, z + d / 2, 0.9); wall(x - w / 2, z + d / 2, x - w / 2, z - d / 2, 0.9); }
  m.box(M4.T(-1, 0.45, 1), 1.2, 0.7, 0.6, C.woodDark); for (const x of [-1.4, -0.6]) m.box(M4.T(x, 0.82, 1), 0.3, 0.04, 0.3, [0.85, 0.85, 0.82]);
  m.cyl(M4.T(6, 0, 2), 0.6, 0.5, 0.9, 8, C.iron); m.box(M4.T(7, 0.5, 2.5), 1, 0.9, 0.6, C.iron);
};
A['settlement-restored'] = m => { const H = [[-7, -6, 4, 3.5], [-1, -7, 5, 4], [6, -5, 4, 4], [-8, 2, 4, 4], [-1, 1, 6, 4.5], [7, 2, 4, 3.5], [-4, 8, 4, 3], [4, 8, 5, 3]]; H.forEach(([x, z, w, d], i) => shed(m, M4.chain(M4.T(x, 0, z), M4.RY(i % 2 ? Math.PI : 0)), w - 0.2, d - 0.2, 2.6, { wall: i % 3 ? C.woodLight : C.wood, roof: i % 2 ? C.tin : C.roof, windows: 1 })); };
A['quartz-vein-face'] = m => { const R = R0(5); for (let k = 0; k < 9; k++) m.box(M4.chain(M4.T((k - 4) * 0.8, 1.2 + R() * 0.6, (R() - 0.5) * 0.4), M4.RY((R() - 0.5) * 0.4), M4.RZ((R() - 0.5) * 0.2)), 0.85, 2.4 + R() * 1.2, 1 + R() * 0.6, C.quartz, 0.06); for (let k = 0; k < 7; k++) m.box(M4.T(-3.3 + k * 1.1, 1.6, 0.62), 0.05, 2.6, 0.03, C.gold); };
A['vein-lattice'] = m => { for (let k = 0; k < 7; k++) m.box(M4.T(-3.3 + k * 1.1, 1.6, 0.66), 0.035, 2.8, 0.02, C.glow); for (let k = 0; k < 5; k++) m.box(M4.T(0, 0.6 + k * 0.5, 0.67), 7, 0.03, 0.02, C.glow); };
A['mine-adit'] = m => { m.box(M4.T(0, 1.4, 0.2), 3.4, 3.2, 0.8, [0.38, 0.37, 0.36], 0.12); m.box(M4.T(0, 1.1, 0.62), 1.6, 2.2, 0.1, C.dark); for (const s of [-1, 1]) m.box(M4.T(s * 0.95, 1.15, 0.7), 0.22, 2.3, 0.22, C.woodDark); m.box(M4.T(0, 2.35, 0.7), 2.2, 0.24, 0.26, C.woodDark); m.beam([-1.4, 0, 2], [1.4, 0, 2.2], 0.1, 0.1, C.rust); m.beam([-1.2, 0.05, 1.4], [-1.2, 0.05, 4], 0.08, 0.06, C.rust); m.beam([1.2, 0.05, 1.4], [1.2, 0.05, 4], 0.08, 0.06, C.rust); m.box(trs(2, 0.5, 2.5, 0.5, 0, 0.4), 1, 0.7, 1.4, C.rust); };
A['ancient-structure'] = m => {
  // a seamless dark dome ringed by five pillars, lattice lines in gold
  const prof = []; for (let k = 0; k <= 10; k++) { const a = k / 10 * Math.PI / 2; prof.push([Math.cos(a) * 8, Math.sin(a) * 7.5]); } prof.push([0, 7.5]);
  m.lathe(M4.I(), prof, 20, C.alien, 0.02);
  for (let k = 0; k < 5; k++) { const a = k / 5 * 6.283; m.cyl(M4.T(Math.cos(a) * 9.6, 0, Math.sin(a) * 9.6), 0.6, 0.35, 8.2, 6, C.alien); }
  for (let k = 0; k < 10; k++) { const a = k / 10 * 3.1416; m.beam([Math.cos(a) * 7.9, 0.2, Math.sin(a) * 7.9], [Math.cos(a + 3.1416) * 7.9, 0.2, Math.sin(a + 3.1416) * 7.9], 0.04, 0.04, [0.5, 0.42, 0.2]); }
  m.box(M4.T(0, 3, 7.5), 2.2, 3.6, 1.4, [0.07, 0.07, 0.08]);
};
A['ancient-glow'] = m => { for (let k = 0; k < 5; k++) { const a = k / 5 * 6.283 - Math.PI / 2; m.sphere(M4.T(Math.cos(a) * 1.6, 4.8 + Math.sin(a) * 1.6, 8.25), 0.32, 8, 5, C.glow); } m.ring(M4.T(0, 4.8, 8.22), 2.3, 0.06, 24, C.glow); };

// ---------------------------------------------------------------- first-person tools (tiers 0-8)
function hand(m, M, col = C.skin, glove = false, cuff = true) {
  const c = glove ? [0.55, 0.4, 0.26] : col;
  m.box(M4.chain(M, M4.T(0, 0, -0.05)), 0.09, 0.034, 0.1, c); m.box(M4.chain(M, M4.T(0, 0.004, 0.02)), 0.084, 0.044, 0.06, c);
  [-0.032, -0.011, 0.011, 0.032].forEach(x => { const B = M4.chain(M, M4.T(x, 0, -0.098), M4.RX(-1.3)); m.box(M4.chain(B, M4.T(0, 0, -0.025)), 0.02, 0.022, 0.05, c); m.box(M4.chain(B, M4.T(0, 0, -0.05), M4.RX(-1.2), M4.T(0, 0, -0.02)), 0.019, 0.02, 0.042, c); });
  m.box(M4.chain(M, M4.T(-0.05, -0.006, -0.03), M4.RY(-0.6), M4.RX(-0.9), M4.T(0, 0, -0.033)), 0.024, 0.024, 0.066, c);
  if (cuff) m.box(M4.chain(M, M4.T(0, 0, 0.1)), 0.1, 0.06, 0.12, [0.55, 0.22, 0.16]);
}
A['vm-gf-tool'] = (_m, p) => {
  const t = p.tool ?? 0, parts = [], add = (mb, o) => parts.push({ mb, ...o });
  const grip = M4.chain(M4.T(0.06, 0.035, 0), M4.RY(Math.PI / 2));
  if (t === 0) { // gold pan held low in both hands, tipped towards you so you see into it
    const m = new MB(); pan(m, M4.I(), 0.115); m.cyl(M4.T(0, 0.008, 0), 0.085, 0.085, 0.01, 10, [0.36, 0.35, 0.33]);
    hand(m, M4.chain(M4.T(0.13, 0.02, 0.07), M4.RY(Math.PI / 2 + 0.5), M4.RZ(-0.5), M4.S(0.75)), C.skin, false, false); hand(m, M4.chain(M4.T(-0.13, 0.02, 0.07), M4.RY(-Math.PI / 2 - 0.5), M4.RZ(0.5), M4.S(0.75)), C.skin, false, false);
    add(m, { kind: 'tool', pos: [0.07, -0.28, -0.45], rot: [0.3, 0, 0] });
  } else if (t === 1) { // hand trowel
    const m = new MB(); hand(m, grip); m.cyl(M4.chain(M4.T(0, 0, 0.02), M4.RX(-Math.PI / 2)), 0.016, 0.018, 0.14, 8, C.woodLight); m.box(M4.T(0, -0.01, -0.2), 0.11, 0.012, 0.17, C.steel); m.box(M4.T(0, 0.012, -0.2), 0.012, 0.03, 0.15, C.steel);
    add(m, { kind: 'tool', pos: [0.24, -0.24, -0.46], rot: [-0.6, 0.35, 0.25] });
  } else if (t === 2) { // long-handled shovel
    const m = new MB(); hand(m, grip); m.cyl(M4.chain(M4.T(0, 0, 0.1), M4.RX(-Math.PI / 2)), 0.017, 0.017, 0.9, 8, C.wood); m.box(M4.T(0, -0.005, -0.88), 0.16, 0.012, 0.22, C.steel); m.box(M4.T(0, 0.01, -0.77), 0.05, 0.03, 0.06, C.steel);
    add(m, { kind: 'held', M0: basis([-0.42, 0.36, -0.84], [0.25, 0.4, 1], [0.34, -0.36, -0.48]) });
  } else if (t === 3) { // pickaxe, swung overhead
    const m = new MB(); hand(m, grip, C.skin, true); m.cyl(M4.chain(M4.T(0, 0, 0.12), M4.RX(-Math.PI / 2)), 0.02, 0.02, 0.8, 8, C.wood);
    const H = M4.T(0, 0, -0.68); m.beam(tp(H, [0, 0.28, 0.06]), tp(H, [0, 0, 0]), 0.035, 0.03, C.iron); m.beam(tp(H, [0, 0, 0]), tp(H, [0, -0.28, 0.06]), 0.035, 0.03, C.iron); m.box(H, 0.06, 0.07, 0.07, C.iron);
    add(m, { kind: 'swing', pivot: [0.28, -0.42, -0.25], M0: basis([-0.25, 0.25, -0.95], [0, 1, 0.2], [0, 0, 0]) });
  } else if (t === 4) { // powered auger: engine block held at waist, spinning flight
    const m = new MB(); m.box(M4.T(0, 0.05, 0), 0.32, 0.22, 0.26, C.red, 0.05); m.box(M4.T(0, 0.2, 0.02), 0.3, 0.08, 0.2, C.dark); for (const s of [-1, 1]) { m.beam([s * 0.32, 0.05, 0.05], [s * 0.2, 0.05, 0.05], 0.03, 0.03, C.iron); hand(m, M4.chain(M4.T(s * 0.36, 0.05, 0.05), M4.RY(s * Math.PI / 2))); }
    add(m, { kind: 'shake', pos: [0.05, -0.42, -0.62], rot: [-0.45, 0, 0] });
    const b = new MB(); b.cyl(M4.T(0, 0, 0), 0.025, 0.025, 0.95, 6, C.steel); for (let k = 0; k < 14; k++) { const a = k * 1.1; b.box(M4.chain(M4.T(0, 0.08 + k * 0.06, 0), M4.RY(a), M4.T(0.06, 0, 0)), 0.11, 0.012, 0.05, C.steel); }
    add(b, { kind: 'wheel', pos: [0.05, -0.5, -0.66] });
  } else { // cabs: excavator (5), rock drill (6), heavy excavator (7), autonomous rig (8)
    const sc = t === 7 ? 1.45 : t === 8 ? 1.7 : 1, col = t === 8 ? [0.85, 0.87, 0.9] : t === 6 ? C.orange : C.yellow;
    const cab = new MB();
    for (const s of [-1, 1]) cab.beam([s * 0.95, -1, -0.55], [s * 0.85, 0.9, -0.6], 0.07, 0.07, C.dark);
    cab.beam([-0.95, 0.85, -0.6], [0.95, 0.85, -0.6], 0.07, 0.07, C.dark); cab.box(M4.T(0, -0.72, -0.62), 1.9, 0.25, 0.12, col);
    if (t === 8) { cab.box(M4.T(-0.55, -0.48, -0.55), 0.42, 0.26, 0.03, [0.08, 0.14, 0.18]); cab.box(M4.T(0.55, -0.48, -0.55), 0.42, 0.26, 0.03, [0.08, 0.14, 0.18]); }
    add(cab, { kind: 'fixed', pos: [0, 0, 0], rot: [0, 0, 0] });
    if (t === 8) add(new MB().box(M4.T(-0.55, -0.48, -0.53), 0.36, 0.2, 0.01, [0.2, 0.8, 0.6]).box(M4.T(0.55, -0.48, -0.53), 0.36, 0.2, 0.01, [0.9, 0.7, 0.2]), { kind: 'fixed', pos: [0, 0, 0], rot: [0, 0, 0], mode: 3, emis: [0.2, 0.5, 0.4] });
    const arm = new MB(), a = [1.25 * sc, 0.4, -0.9], b = [1.05 * sc, -0.05, -1.9 * sc], c = [0.85 * sc, -0.95, -2.3 * sc];
    arm.beam(a, b, 0.24 * sc, 0.3 * sc, col); arm.beam(b, c, 0.18 * sc, 0.22 * sc, col); arm.beam([a[0] - 0.1, a[1] - 0.22, a[2]], [b[0] + 0.05, b[1] + 0.08, b[2] + 0.2], 0.06, 0.06, C.steel);
    if (t === 6) { arm.cyl(M4.chain(M4.T(c[0], c[1], c[2]), M4.RX(-0.4)), 0.12, 0.06, -0.9, 8, C.steel); add(arm, { kind: 'arm', pivot: a }); add(new MB().cyl(M4.chain(M4.RX(Math.PI / 2)), 0.1, 0.03, 0.6, 6, [0.4, 0.4, 0.42]), { kind: 'wheel', pos: [c[0], c[1] - 0.3, c[2] - 0.3] }); }
    else {
      const B = M4.chain(M4.T(c[0], c[1] - 0.15 * sc, c[2]), M4.RX(0.4), M4.S(sc));
      arm.box(B, 0.75, 0.05, 0.55, [0.3, 0.3, 0.32]); arm.box(M4.chain(B, M4.T(0, 0.22, 0.27)), 0.75, 0.45, 0.05, [0.3, 0.3, 0.32]); for (const s of [-1, 1]) arm.box(M4.chain(B, M4.T(s * 0.37, 0.22, 0)), 0.05, 0.45, 0.55, col);
      for (let k = 0; k < 5; k++) arm.box(M4.chain(B, M4.T(-0.3 + k * 0.15, -0.03, -0.32)), 0.07, 0.05, 0.14, C.dark);
      add(arm, { kind: 'arm', pivot: a });
    }
  }
  return parts;
};

// ---------------------------------------------------------------- what you carry (drawn at your feet)
A['carry-bucket'] = m => { m.lathe(M4.T(0.42, 0.0, -0.35), [[0, 0], [0.13, 0], [0.16, 0.3], [0.15, 0.3], [0.12, 0.02], [0, 0.02]], 10, C.tin); m.ring(M4.chain(M4.T(0.42, 0.45, -0.35), M4.RZ(Math.PI / 2)), 0.15, 0.01, 10, C.iron); return [{ mb: m }, { mb: new MB().cyl(M4.I(), 0.14, 0.1, 0.1, 8, [0.5, 0.48, 0.44]), kind: 'load', pos: [0.42, 0.22, -0.35] }]; };
A['carry-backpack'] = () => [];
A['carry-wheelbarrow'] = m => {
  const M = M4.T(0, 0, 0);
  m.lathe(M4.chain(M, M4.T(0, 0.45, -1.15), M4.S(1, 0.7, 1.3)), [[0, 0], [0.3, 0], [0.42, 0.38], [0.4, 0.4], [0.27, 0.03], [0, 0.03]], 10, [0.33, 0.45, 0.36], 0.04);
  for (const s of [-1, 1]) { m.beam([s * 0.28, 0.85, -0.25], [s * 0.18, 0.42, -1.75], 0.05, 0.05, C.wood); m.beam([s * 0.22, 0.42, -0.75], [s * 0.24, 0, -0.7], 0.04, 0.04, C.iron); }
  wheel(m, M4.T(0, 0.22, -1.8), 0.22, 0.08, C.iron, 6);
  return [{ mb: m }, { mb: new MB().cyl(M4.I(), 0.42, 0.12, 0.3, 9, [0.5, 0.48, 0.44], 0.1), kind: 'load', pos: [0, 0.6, -1.15] }];
};
A['carry-handcart'] = m => {
  m.box(M4.T(0, 0.75, -1.6), 1.2, 0.08, 1.4, C.plank, 0.08); for (const s of [-1, 1]) { m.box(M4.T(s * 0.6, 0.95, -1.6), 0.06, 0.4, 1.4, C.wood); wheel(m, M4.T(s * 0.72, 0.6, -1.6), 0.6, 0.08); m.beam([s * 0.45, 0.85, -0.3], [s * 0.45, 0.78, -0.9], 0.05, 0.05, C.wood); }
  m.box(M4.T(0, 0.95, -0.9), 1.2, 0.4, 0.06, C.wood); m.box(M4.T(0, 0.95, -2.3), 1.2, 0.4, 0.06, C.wood); m.beam([-0.45, 0.85, -0.3], [0.45, 0.85, -0.3], 0.05, 0.05, C.wood);
  return [{ mb: m }, { mb: new MB().cyl(M4.I(), 0.75, 0.25, 0.4, 9, [0.5, 0.48, 0.44], 0.1), kind: 'load', pos: [0, 0.8, -1.6] }];
};
A['carry-mule-cart'] = m => {
  mule(m, M4.chain(M4.T(1.7, 0, -2.4))); m.beam([1.7, 1.1, -1.8], [0.9, 0.8, -1.0], 0.05, 0.05, C.woodDark);
  m.box(M4.T(0.3, 0.85, -0.1), 1.5, 0.08, 1.8, C.plank, 0.08); for (const s of [-1, 1]) { m.box(M4.T(0.3 + s * 0.75, 1.1, -0.1), 0.06, 0.5, 1.8, C.wood); wheel(m, M4.T(0.3 + s * 0.88, 0.7, -0.1), 0.7, 0.1); }
  return [{ mb: m }, { mb: new MB().cyl(M4.I(), 0.85, 0.3, 0.5, 9, [0.5, 0.48, 0.44], 0.1), kind: 'load', pos: [0.3, 0.9, -0.1] }];
};
A['carry-minecart'] = m => {
  m.lathe(M4.chain(M4.T(0, 0.35, -1.8), M4.S(1.1, 1, 1.4)), [[0, 0], [0.45, 0], [0.62, 0.7], [0.6, 0.72], [0.42, 0.03], [0, 0.03]], 4, [0.4, 0.28, 0.2], 0.04);
  for (const sz of [-1, 1]) for (const sx of [-1, 1]) m.cyl(M4.chain(M4.T(sx * 0.48, 0.2, -1.8 + sz * 0.5), M4.RZ(Math.PI / 2), M4.T(0, -0.05, 0)), 0.18, 0.18, 0.1, 8, C.iron);
  for (const sx of [-1, 1]) m.box(M4.T(sx * 0.48, 0.03, -2), 0.06, 0.06, 4, C.steel); for (let k = 0; k < 7; k++) m.box(M4.T(0, 0.0, -0.4 - k * 0.6), 1.3, 0.06, 0.18, C.woodDark);
  m.beam([0, 0.75, -0.9], [0, 0.9, -0.4], 0.05, 0.05, C.iron); m.beam([-0.3, 0.9, -0.4], [0.3, 0.9, -0.4], 0.05, 0.05, C.iron);
  return [{ mb: m }, { mb: new MB().cyl(M4.I(), 0.7, 0.3, 0.45, 8, [0.5, 0.48, 0.44], 0.1), kind: 'load', pos: [0, 1.05, -1.8] }];
};
A['carry-utility'] = m => {
  m.box(M4.T(0, 0.85, -1.6), 1.7, 0.3, 1.2, [0.36, 0.42, 0.3]); m.box(M4.T(0, 0.55, 0.2), 1.7, 0.3, 3, [0.3, 0.33, 0.28]);
  for (const s of [-1, 1]) { m.beam([s * 0.8, 0.7, -0.5], [s * 0.75, 2, -0.2], 0.06, 0.06, C.dark); m.beam([s * 0.8, 0.7, 0.9], [s * 0.75, 2, 0.6], 0.06, 0.06, C.dark); }
  m.box(M4.T(0, 2.02, 0.2), 1.6, 0.06, 1, C.dark); m.box(M4.T(0, 0.95, 1.6), 1.6, 0.6, 1.6, [0.36, 0.42, 0.3]);
  for (const [x, z] of [[-0.95, -1.4], [0.95, -1.4], [-0.95, 0.4], [0.95, 0.4], [-0.95, 1.8], [0.95, 1.8]]) tyre(m, M4.T(x, 0.38, z), 0.38, 0.3);
  m.cyl(M4.chain(M4.T(0, 1.05, -0.65), M4.RX(-0.9)), 0.16, 0.16, 0.03, 10, C.dark);
  return [{ mb: m }, { mb: new MB().cyl(M4.I(), 0.75, 0.3, 0.4, 8, [0.5, 0.48, 0.44], 0.1), kind: 'load', pos: [0, 1.25, 1.6] }];
};
A['carry-dump-truck'] = m => {
  m.box(M4.T(0, 1.3, -1.8), 2.6, 0.9, 1.4, C.yellow); m.box(M4.T(0, 0.9, 0), 2.6, 0.5, 5, C.dark);
  for (const s of [-1, 1]) m.beam([s * 1.2, 1.6, -1.0], [s * 1.15, 3.1, -0.9], 0.1, 0.1, C.dark); m.box(M4.T(0, 1.65, -1.05), 2.4, 0.2, 0.3, [0.3, 0.3, 0.3]);
  m.box(M4.T(0, 2.2, 2.6), 3, 1.6, 4, C.yellow, 0.04);
  for (const [x, z] of [[-1.3, -1.6], [1.3, -1.6], [-1.3, 2], [1.3, 2], [-1.3, 3.4], [1.3, 3.4]]) tyre(m, M4.T(x, 0.75, z), 0.75, 0.55);
  return [{ mb: m }, { mb: new MB().cyl(M4.I(), 1.4, 0.4, 0.8, 8, [0.5, 0.48, 0.44], 0.1), kind: 'load', pos: [0, 2.9, 2.6] }];
};
A['carry-hauler'] = m => {
  // an autonomous truck that drives beside you
  const M = M4.T(7.5, 0, 4);
  m.box(M4.chain(M, M4.T(0, 1.4, 0)), 3.4, 1.4, 8, [0.85, 0.86, 0.88]); m.box(M4.chain(M, M4.T(0, 3, 1)), 3.8, 1.8, 6, [0.25, 0.27, 0.3]);
  m.box(M4.chain(M, M4.T(0, 2.2, -3.8)), 3, 0.4, 0.3, [0.2, 0.8, 0.9]);
  for (const [x, z] of [[-1.6, -3], [1.6, -3], [-1.6, 2.6], [1.6, 2.6]]) tyre(m, M4.chain(M, M4.T(x, 1, z)), 1, 0.8);
  return [{ mb: m }, { mb: new MB().cyl(M4.I(), 1.8, 0.5, 1.1, 8, [0.5, 0.48, 0.44], 0.1), kind: 'load', pos: [7.5, 3.6, 5] }];
};

// ---------------------------------------------------------------- crews and machines
A['agent-prospector'] = m => { person(m, M4.I(), { shirt: [0.3, 0.3, 0.45], beard: true }); pan(m, M4.chain(M4.T(0, 0.95, 0.4), M4.RX(-0.3)), 0.2); };
A['agent-miner'] = m => { person(m, M4.I(), { shirt: C.shirt, pose: 1 }); m.beam([0.35, 1.2, 0.2], [0.1, 0.1, 0.6], 0.04, 0.04, C.wood); m.box(trs(0.08, 0.08, 0.65, 0, 0.4), 0.16, 0.02, 0.2, C.steel); m.box(M4.T(-0.1, 1.2, -0.25), 0.42, 0.5, 0.25, C.canvas); };
A['agent-mule'] = m => { mule(m, M4.I()); tube(m, M4.I(), [[0, 1.03, 0.32, 0.335, 0.34, C.red], [0, 1.03, -0.3, 0.325, 0.36, C.red]], 12);
  for (const s of [-1, 1]) { m.box(M4.T(s * 0.43, 1.08, 0.02), 0.24, 0.42, 0.56, C.canvas, 0.06); m.box(M4.T(s * 0.44, 1.3, 0.02), 0.27, 0.07, 0.6, C.woodDark); for (const z of [-0.15, 0.19]) m.box(M4.T(s * 0.555, 1.1, z), 0.02, 0.4, 0.05, C.woodDark); }
  m.cyl(M4.chain(M4.T(-0.34, 1.46, 0.02), M4.RZ(-Math.PI / 2)), 0.12, 0.12, 0.68, 9, C.woodLight, 0.06); person(m, M4.T(1.1, 0, 0.6), { shirt: [0.45, 0.42, 0.3] }); };
A['agent-dredge'] = m => { m.box(M4.T(0, 0.4, 0), 3.2, 0.6, 5, [0.6, 0.2, 0.15]); m.box(M4.T(0, 1.4, 0.8), 2.2, 1.4, 2, C.tin); m.cyl(M4.T(0.6, 2.1, 0.3), 0.15, 0.15, 1.4, 6, C.dark); m.beam([0, 0.8, -2.4], [0, -0.6, -4.6], 0.35, 0.35, C.iron); m.box(M4.T(0, 1, -1.6), 0.5, 0.6, 1, C.yellow); };
A['agent-excavator'] = m => {
  for (const s of [-1, 1]) m.box(M4.T(s * 1.1, 0.4, 0), 0.7, 0.8, 4, C.dark); m.box(M4.T(0, 1.2, 0.3), 2.6, 0.8, 3, C.yellow); m.box(M4.T(-0.6, 2.1, 0.8), 1.2, 1.2, 1.3, [0.25, 0.3, 0.33]);
  m.beam([0.5, 1.6, -0.8], [0.6, 3.6, -3], 0.4, 0.5, C.yellow); m.beam([0.6, 3.6, -3], [0.6, 1, -4.6], 0.3, 0.35, C.yellow); m.box(trs(0.6, 0.7, -4.8, 0, 0.6), 1.2, 0.8, 0.9, [0.3, 0.3, 0.32]);
};
A['agent-drill'] = m => { for (const s of [-1, 1]) m.box(M4.T(s * 1.2, 0.45, 0), 0.7, 0.9, 4.4, C.dark); m.box(M4.T(0, 1.3, 0.4), 2.8, 0.9, 3.4, C.orange); m.box(M4.T(0, 2.3, 1.2), 1.4, 1.1, 1.4, [0.25, 0.3, 0.33]); m.beam([0, 1.8, -1.2], [0, 5.5, -2.2], 0.35, 0.35, C.orange); m.cyl(M4.T(0, 0.2, -2.4), 0.12, 0.12, 5.3, 6, C.steel); };
A['agent-survey-drone'] = m => { m.box(M4.T(0, 0, 0), 0.8, 0.25, 0.8, [0.9, 0.9, 0.92]); for (const [x, z] of [[0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) { m.beam([0, 0, 0], [x, 0.05, z], 0.08, 0.06, C.dark); m.ring(M4.T(x, 0.12, z), 0.35, 0.03, 12, [0.3, 0.3, 0.32]); } m.box(M4.T(0, -0.3, 0), 0.3, 0.3, 0.3, C.orange); m.cyl(M4.T(0, -0.55, 0.05), 0.08, 0.08, 0.1, 6, [0.2, 0.8, 0.9]); };

// ---------------------------------------------------------------- relics (collectibles)
A['relic-nails'] = m => { for (let k = 0; k < 5; k++) m.beam([(k - 2) * 0.05, 0.02, -0.08], [(k - 2) * 0.06, 0.03, 0.08], 0.018, 0.018, C.rust); };
A['relic-bottle'] = m => { m.lathe(M4.chain(M4.RZ(1.4)), [[0, 0], [0.06, 0], [0.065, 0.18], [0.025, 0.24], [0.02, 0.3], [0, 0.3]], 8, [0.45, 0.3, 0.15]); };
A['relic-pipe'] = m => { m.cyl(M4.I(), 0.04, 0.05, 0.08, 8, C.cream); m.beam([0, 0.03, 0], [0.22, 0.05, 0], 0.025, 0.025, C.cream); };
A['relic-horseshoe'] = m => { for (let k = 0; k < 7; k++) { const a = -0.3 + k / 6 * 3.7, b = -0.3 + (k + 1) / 6 * 3.7; if (k < 6) m.beam([Math.cos(a) * 0.08, 0.01, Math.sin(a) * 0.1], [Math.cos(b) * 0.08, 0.01, Math.sin(b) * 0.1], 0.025, 0.012, C.rust); } };
A['relic-watch'] = m => { m.cyl(M4.I(), 0.07, 0.07, 0.02, 12, [0.95, 0.8, 0.35]); m.cyl(M4.T(0, 0.021, 0), 0.06, 0.06, 0.002, 12, C.cream); m.ring(M4.T(0, 0.01, -0.085), 0.02, 0.006, 8, [0.95, 0.8, 0.35]); };
A['relic-cash-coin'] = m => { for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283, b = (k + 1) / 8 * 6.283; m.beam([Math.cos(a) * 0.06, 0, Math.sin(a) * 0.06], [Math.cos(b) * 0.06, 0, Math.sin(b) * 0.06], 0.035, 0.012, [0.55, 0.45, 0.25]); } };
A['relic-pick-head'] = m => { m.beam([-0.2, 0.03, 0], [0.2, 0.05, 0.03], 0.04, 0.035, C.rust); m.box(M4.T(0, 0.04, 0), 0.07, 0.06, 0.07, C.rust); };

export function register({ registries }) { for (const [id, fn] of Object.entries(A)) registries.assets.register(id, fn); }
export { A as GOLD_FEVER_ASSETS };
