// One Trillion Grains extension module: the dune generator, every procedural model, and the
// converter for saves from the original single-file game. Registered through register(api).
// The terrain functions are numerically identical to the original so seed 1337 reproduces it.

import { M4, trs, tp, MB, basis } from '../../../engine/rendering/Geometry.js';
import { fbm, mulberry32 } from '../../../engine/core/Random.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const C = {
  brick: [0.72, 0.34, 0.2], stone: [0.68, 0.62, 0.54], dark: [0.12, 0.07, 0.05], wood: [0.56, 0.37, 0.2], woodL: [0.7, 0.52, 0.32],
  red: [0.8, 0.2, 0.15], cream: [0.96, 0.9, 0.78], palm: [0.42, 0.3, 0.18], leaf: [0.3, 0.55, 0.2], gold: [1, 0.76, 0.25],
  bone: [0.93, 0.9, 0.8], steel: [0.62, 0.64, 0.68], ruin: [0.84, 0.72, 0.54], skin: [0.85, 0.63, 0.47], blue: [0.25, 0.4, 0.62],
  glassOld: [0.62, 0.82, 0.68], clay: [0.72, 0.45, 0.3], carve: [0.42, 0.32, 0.22],
};

// ---------------------------------------------------------------- terrain generator
function duneRaw(x, z, seed) {
  const w = 0.5, u = x * Math.cos(w) + z * Math.sin(w), v = -x * Math.sin(w) + z * Math.cos(w);
  const warp = fbm(x * 0.006, z * 0.006, 3, seed) * 7;
  let ridge = 1 - Math.abs(Math.sin(u * 0.03 + warp));
  ridge = ridge * ridge * ridge;
  return 1.0 + 6.5 * ridge * (0.45 + 0.9 * fbm(v * 0.01 + 9, u * 0.004, 3, seed)) + 1.8 * fbm(x * 0.03 + 3, z * 0.03, 3, seed);
}
export const sandDunes = {
  bed(x, z, p, seed) {
    const r = Math.hypot(x, z), P = p.pond;
    let b = (fbm(x * 0.012 + 40, z * 0.012 - 17, 3, seed) - 0.5) * 2.4;
    b *= ss(16, 34, r);
    b -= 1.7 * ss(P.r + 2.5, P.r - 2.5, Math.hypot(x - P.x, z - P.z));
    return b;
  },
  depth(x, z, p, seed) {
    const r = Math.hypot(x, z);
    let d = duneRaw(x, z, seed) * ss(p.oasisInner, p.oasisOuter, r);
    d *= 1 + 1.3 * ss(175, 238, Math.max(Math.abs(x), Math.abs(z)));
    return d;
  },
  bedNoise: (x, z, seed) => fbm(x * 0.08, z * 0.08, 2, seed),
  far: (x, z, seed) => duneRaw(x, z, seed),
  decor(world) {
    const r = mulberry32(7), out = [], H = world.HALF;
    const blocked = (x, z) => Math.hypot(x, z) < 48 || world.mounds.some(m => Math.hypot(m.x - x, m.z - z) < m.r);
    for (let k = 0; k < 110; k++) {
      let x, z, t = 0; do { x = (r() - 0.5) * (2 * H - 20); z = (r() - 0.5) * (2 * H - 20); t++; } while (blocked(x, z) && t < 50);
      const type = r() < 0.3 ? (r() < 0.5 ? 0 : 1) : r() < 0.55 ? 2 + Math.floor(r() * 3) : r() < 0.75 ? 5 : 6;
      out.push({ asset: DECOR[type], x, z, rotation: r() * 6.28, scale: 0.7 + r() * 0.7, sink: type >= 2 && type <= 4 ? 0.35 : 0.08 });
    }
    for (let k = 0; k < 6; k++) { const a = r() * 6.28, rr = 20 + r() * 9; out.push({ asset: DECOR[2 + (k % 3)], x: Math.cos(a) * rr, z: Math.sin(a) * rr, rotation: r() * 6, scale: 0.5 + r() * 0.4, sink: 0.3 }); }
    return out;
  },
  colliders: () => PALMS.map(([x, z]) => ({ x, z, r: 0.5 })),
};
const DECOR = ['cactus-0', 'cactus-1', 'rock-1', 'rock-2', 'rock-3', 'shrub', 'skull'];
const PALMS = [[-21, 6], [-19, -3.5], [-8, 9.5], [-12, -4.6], [-23, 0.5]];

// ---------------------------------------------------------------- shared Sandwright motifs
// five dots in a ring: the sign that ties every ruin, artifact and the kiln together
function glyph(m, M, size = 0.5, col = C.carve) {
  for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + k / 5 * Math.PI * 2; m.box(M4.chain(M, M4.T(Math.cos(a) * size, Math.sin(a) * size, 0)), size * 0.32, size * 0.32, 0.06, col); }
  m.beam(tp(M, [-size * 1.3, 0, 0]), tp(M, [size * 1.3, 0, 0]), size * 0.12, 0.05, col);
}
function shards(m, n, rad, rnd, M = M4.I()) {
  for (let k = 0; k < n; k++) { const a = rnd() * 6.28, r = rnd() * rad; m.box(M4.mul(M, trs(Math.cos(a) * r, 0.08, Math.sin(a) * r, rnd() * 3, rnd() * 0.6, rnd() * 0.6)), 0.25 + rnd() * 0.4, 0.02, 0.2 + rnd() * 0.3, C.glassOld, 0.25); }
}

// ---------------------------------------------------------------- buildings
const A = {};
A.kiln = m => {
  m.cyl(trs(0, -0.4, 0), 3.7, 3.55, 1.0, 16, C.stone, 0.12);
  m.lathe(M4.T(0, 0.6, 0), [[3.35, 0], [3.3, 0.8], [3.05, 1.6], [2.6, 2.4], [1.9, 3.0], [1.0, 3.4], [0, 3.52]], 18, C.brick, 0.18);
  for (const y of [1.25, 2.3]) m.cyl(M4.T(0, y, 0), 3.33 - (y - 1) * 0.35, 3.3 - (y - 1) * 0.38, 0.16, 18, [0.55, 0.24, 0.14], 0, false);
  m.cyl(M4.T(0.9, 3.0, -1.5), 0.7, 0.55, 5.6, 10, C.brick, 0.2);
  m.cyl(M4.T(0.9, 8.5, -1.5), 0.68, 0.72, 0.3, 10, C.stone);
  m.box(trs(0, 1.35, 3.05), 2.1, 2.1, 0.9, C.stone, 0.08);
  m.box(trs(0, 1.3, 3.4), 1.5, 1.5, 0.25, C.dark);
  m.box(trs(0, 2.55, 3.25), 2.4, 0.35, 1.05, [0.6, 0.55, 0.48]);
  for (const dx of [-0.6, 0.6]) for (const dz of [-0.6, 0.6]) m.box(trs(-4.6 + dx, 1.2, 0.4 + dz), 0.14, 2.4, 0.14, C.wood);
  m.cyl(M4.T(-4.6, 2.1, 0.4), 0.35, 1.15, 1.2, 8, C.woodL, 0.15);
  m.beam([-4.2, 2.4, 0.4], [-2.7, 2.0, 0.2], 0.5, 0.15, C.wood);
  for (let i = 0; i < 9; i++) m.cyl(trs(3.9 + (i % 3) * 0.02, 0.2 + Math.floor(i / 3) * 0.36, 1.0 + (i % 3) * 0.38, 0, 0, Math.PI / 2), 0.17, 0.17, 1.4, 7, C.palm, 0.25);
  // five weathered stones ring the kiln: it stands on an older foundation
  for (let k = 0; k < 5; k++) { const a = Math.PI / 2 + k / 5 * Math.PI * 2; m.box(trs(Math.cos(a) * 4.6, 0.12, Math.sin(a) * 4.6, a), 0.7, 0.35, 0.6, [0.58, 0.5, 0.42], 0.1); }
};
A['kiln-mouth'] = m => m.box(trs(0, 1.3, 3.53), 1.3, 1.25, 0.04, [0.25, 0.08, 0.02]);
A.stall = m => {
  m.box(trs(0, 0.55, 1.2), 4.4, 1.1, 1.0, C.wood, 0.1);
  m.box(trs(0, 1.13, 1.25), 4.6, 0.08, 1.2, C.woodL);
  for (const dx of [-2.2, 2.2]) for (const [dz, hh] of [[1.75, 2.7], [-1.45, 3.2]]) m.box(trs(dx, hh / 2, dz), 0.16, hh, 0.16, C.wood);
  m.box(trs(0, 1.6, -1.5), 4.4, 3.2, 0.12, [0.5, 0.33, 0.18], 0.08);
  for (let i = 0; i < 8; i++) m.box(M4.chain(M4.T(-2.2 + 0.275 + i * 0.55, 2.98, 0.15), M4.RX(0.16)), 0.55, 0.06, 3.6, i % 2 ? C.cream : C.red);
  m.box(trs(0, 2.98, 1.98), 2.8, 0.55, 0.08, [0.32, 0.2, 0.1]);
  for (let i = 0; i < 2; i++) m.box(trs(0, 0.9 + i * 0.8, -1.25), 4.0, 0.06, 0.4, C.woodL);
  for (let i = 0; i < 12; i++) m.box(trs(-1.8 + (i % 6) * 0.7, 1.1 + Math.floor(i / 6) * 0.8, -1.25, 0, 0.1), 0.3, 0.36, 0.03, [0.6, 0.85, 0.9]);
  m.cyl(trs(0.6, 0, -0.2), 0.32, 0.36, 1.2, 10, [0.25, 0.42, 0.6], 0.1);
  m.sphere(trs(0.6, 1.42, -0.2), 0.24, 10, 6, C.skin);
  m.sphere(trs(0.6, 1.6, -0.2, 0, 0, 0, 1, 0.6, 1), 0.3, 10, 5, [0.95, 0.88, 0.7]);
  for (let i = 0; i < 4; i++) m.box(trs(3.1 + (i % 2) * 0.05, 0.38 + Math.floor(i / 2) * 0.75, 0.6 - (i % 2) * 0.8, i * 0.3), 0.75, 0.75, 0.75, [0.62, 0.45, 0.26], 0.15);
};
A['glass-rack'] = m => {
  m.box(trs(0, 0.08, 0), 2.6, 0.16, 0.9, C.wood);
  for (const dx of [-1.2, 1.2]) { m.beam([dx, 0, 0.4], [dx, 1.6, -0.1], 0.12, 0.12, C.wood); m.beam([dx, 0, -0.5], [dx, 1.6, -0.1], 0.12, 0.12, C.wood); }
  m.box(trs(0, 1.6, -0.1), 2.6, 0.1, 0.1, C.wood);
};
A.pane = m => m.box(M4.T(0, 0.65, 0), 0.03, 1.25, 0.85, [0.7, 0.9, 0.95]);
A.pond = m => m.lathe(M4.I(), [[0, 0], [7.7, 0]], 32, [0.1, 0.4, 0.45]);
A.oasis = (m, p, ctx) => {
  const R = mulberry32(42), bed = (x, z) => ctx.world.bedFn(x, z);
  for (const [px, pz] of PALMS) {
    let pt = [px, bed(px, pz) - 0.2, pz]; const lean = R() * Math.PI * 2, amt = 0.08 + R() * 0.08;
    for (let k = 0; k < 8; k++) { const q = [pt[0] + Math.cos(lean) * amt * (k + 1) * 0.25, pt[1] + 0.95, pt[2] + Math.sin(lean) * amt * (k + 1) * 0.25]; m.beam(pt, q, 0.42 - k * 0.025, 0.42 - k * 0.025, C.palm, 0.2); pt = q; }
    for (let f = 0; f < 9; f++) {
      const a = f / 9 * Math.PI * 2 + R(); let s = pt.slice();
      for (let k = 0; k < 4; k++) { const q = [s[0] + Math.cos(a) * 0.95, s[1] + 0.35 - k * 0.38, s[2] + Math.sin(a) * 0.95]; m.beam(s, q, 0.5 - k * 0.08, 0.05, C.leaf, 0.25); s = q; }
    }
    for (let k = 0; k < 3; k++) m.sphere(M4.T(pt[0] + Math.cos(k * 2.1) * 0.25, pt[1] - 0.25, pt[2] + Math.sin(k * 2.1) * 0.25), 0.16, 6, 4, [0.4, 0.26, 0.12]);
  }
  const P = { x: -14, z: 3, r: 6.5 };
  for (let i = 0; i < 70; i++) {
    const a = R() * Math.PI * 2, r = P.r + 0.6 + R() * 6, x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r, y = bed(x, z);
    if (Math.hypot(x, z + 12) < 5) continue;
    for (let b = 0; b < 3; b++) m.cyl(trs(x + (R() - 0.5) * 0.3, y - 0.05, z + (R() - 0.5) * 0.3, 0, (R() - 0.5) * 0.5, (R() - 0.5) * 0.5), 0.07, 0, 0.5 + R() * 0.9, 4, [0.45 + R() * 0.15, 0.6, 0.22], 0.2);
  }
  for (let i = 0; i < 10; i++) { const a = R() * Math.PI * 2, x = P.x + Math.cos(a) * (P.r - 0.2), z = P.z + Math.sin(a) * (P.r - 0.2); m.sphere(trs(x, bed(x, z), z, R() * 3, 0, 0, 0.5 + R() * 0.5, 0.35, 0.6), 1, 6, 4, [0.6, 0.56, 0.5], 0.2); }
};

// ---------------------------------------------------------------- the Sandwright ruins
A['ruin-obelisk'] = m => {
  m.box(trs(0, 0.5, 0), 3, 1, 3, C.ruin, 0.08);
  m.cyl(trs(0, 1, 0), 1.35, 0.95, 14, 4, C.ruin, 0.08);
  m.cyl(trs(0, 15, 0), 0.95, 0, 1.6, 4, C.gold);
  for (let k = 0; k < 6; k++) glyph(m, M4.T(0, 3 + k * 2, 1.2 - k * 0.026), 0.28 - k * 0.012);
  for (const ry of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) glyph(m, M4.chain(M4.RY(ry), M4.T(0, 0.55, 1.52)), 0.3);
  shards(m, 14, 5, mulberry32(11));
};
A['ruin-colonnade'] = m => {
  m.box(trs(0, 0.2, 0), 22, 0.4, 22, C.ruin, 0.05);
  for (let k = 0; k < 10; k++) {
    const a = k / 10 * Math.PI * 2, cx = Math.cos(a) * 8.5, cz = Math.sin(a) * 8.5, hh = k === 3 ? 2.2 : k === 7 ? 3.4 : 5.2;
    m.box(trs(cx, 0.6, cz), 1.6, 0.4, 1.6, C.ruin); m.cyl(trs(cx, 0.8, cz), 0.6, 0.55, hh, 10, C.ruin, 0.06);
    if (hh > 5) { m.box(trs(cx, 0.8 + hh + 0.2, cz), 1.5, 0.4, 1.5, C.ruin); m.box(trs(cx, 0.8 + hh - 0.2, cz, -a), 1.3, 0.22, 1.3, C.blue); }
  }
  m.cyl(trs(2, 1.0, -3, 0.4, 0, Math.PI / 2), 0.6, 0.55, 5, 10, C.ruin, 0.06);
  m.box(trs(0, 1.2, 0), 3, 1.6, 2, [0.7, 0.6, 0.45]);
  glyph(m, M4.chain(M4.T(0, 2.02, 0), M4.RX(-Math.PI / 2)), 0.45);
  // the mural wall: a river band with boats, a five-rayed sun
  m.box(trs(0, 1.6, -10.4), 7, 2.8, 0.35, [0.86, 0.8, 0.68]);
  m.box(trs(0, 1.0, -10.2), 7, 0.5, 0.06, [0.25, 0.48, 0.72]);
  for (let k = 0; k < 3; k++) { m.box(trs(-2 + k * 2, 1.35, -10.15), 0.9, 0.18, 0.05, C.wood); m.box(trs(-1.85 + k * 2, 1.55, -10.15), 0.28, 0.28, 0.05, [0.7, 0.92, 0.95]); }
  m.box(trs(2.5, 2.5, -10.17), 0.45, 0.45, 0.05, C.gold);
  for (let k = 0; k < 5; k++) { const a = k / 5 * 6.283; m.beam([2.5 + Math.cos(a) * 0.35, 2.5 + Math.sin(a) * 0.35, -10.16], [2.5 + Math.cos(a) * 0.75, 2.5 + Math.sin(a) * 0.75, -10.16], 0.08, 0.04, C.gold); }
  shards(m, 40, 9, mulberry32(12));
};
A['ruin-giant'] = m => {
  m.box(trs(0, 1, 0), 7, 2, 6, C.ruin, 0.06);
  m.box(trs(0, 5, 0), 5.2, 6, 4.6, C.ruin, 0.06);
  m.box(trs(0, 4.6, 2.6, 0, 0.3), 1, 2.2, 1, C.ruin);
  for (const dx of [-1.2, 1.2]) m.box(trs(dx, 6.1, 2.32), 1.1, 0.5, 0.2, [0.3, 0.22, 0.16]);
  m.box(trs(0, 3.2, 2.35), 2.2, 0.35, 0.2, [0.45, 0.33, 0.24]);
  m.lathe(M4.T(0, 7.6, 0), [[3.6, 0], [3.2, 1.2], [1.6, 2.0], [0, 2.2]], 4, C.blue, 0.1, Math.PI / 4);
  for (const dx of [-3, 3]) { m.box(trs(dx, 5, 0.5), 1.2, 5, 3.5, C.blue); for (let k = 0; k < 4; k++) m.box(trs(dx * 1.005, 3 + k * 1.2, 0.5), 1.22, 0.3, 3.52, C.gold); }
  glyph(m, M4.T(0, 7.25, 2.33), 0.42);
  m.box(trs(3.62, 3.2, -1.2), 0.1, 1.8, 1.0, C.dark); // chamber door behind the ear
};
A['ruin-ship'] = m => {
  const wd = [0.38, 0.27, 0.17];
  m.beam([0, 0.6, -8], [0, 0.4, 8], 0.8, 0.8, wd, 0.2);
  for (let k = 0; k < 9; k++) {
    const zz = -6 + k * 1.5, hh = 3 + Math.sin(k / 8 * Math.PI) * 1.5, wid = 1.6 + Math.sin(k / 8 * Math.PI) * 1.6;
    for (const sd of [-1, 1]) { let p = [0, 0.6, zz]; for (let s = 1; s <= 4; s++) { const t = s / 4, q = [sd * wid * Math.sin(t * 1.4), 0.6 + hh * t, zz]; m.beam(p, q, 0.25, 0.3, wd, 0.25); p = q; } }
  }
  m.cyl(trs(0, 0.8, -1, 0, 0.25), 0.3, 0.25, 5.5, 8, wd, 0.2);
  m.beam([0, 0.6, -8], [0, 3.2, -9.4], 0.5, 0.6, wd, 0.2);
  m.box(trs(0, 3.3, -9.5), 0.7, 0.7, 0.7, C.blue); glyph(m, M4.T(0, 3.3, -9.86), 0.22, C.gold);
  for (let k = 0; k < 14; k++) m.box(trs(-0.6 + (k % 4) * 0.4, 0.95 + Math.floor(k / 4) * 0.06, 1.5 + (k % 3) * 0.3, 0.1), 0.38, 0.03, 0.5, C.glassOld);
};
A['ruin-pyramid'] = m => {
  m.cyl(trs(0, 0, 0), 12.5, 1.6, 10.4, 4, [0.86, 0.75, 0.55], 0.06);
  m.cyl(trs(0, 10.4, 0), 1.6, 0, 1.8, 4, C.gold);
  for (let k = 0; k < 4; k++) m.cyl(trs(0, 2 + k * 2.2, 0), 12.5 - (2 + k * 2.2) * 1.05, 12.5 - (2.25 + k * 2.2) * 1.05, 0.25, 4, C.blue, 0, false);
  m.box(trs(0, 1.3, 8.6, 0, -0.84), 2.4, 2.6, 0.6, [0.35, 0.27, 0.2]);
  m.sphere(trs(0, 1.5, 8.85, 0, 0, 0, 0.55, 0.85, 0.2), 1, 10, 6, C.gold);
  glyph(m, M4.chain(M4.T(0, 3.4, 7.45), M4.RX(-0.84)), 0.5);
};
A['ruin-furnace'] = m => {
  m.cyl(trs(0, 0, 0), 7, 6.6, 0.8, 20, C.ruin, 0.06);
  m.lathe(M4.T(0, 0.8, 0), [[4.6, 0], [4.4, 1.2], [3.6, 2.2], [2.0, 2.9], [0, 3.1]], 15, C.clay, 0.15);
  m.box(trs(0, 1.6, 4.4), 1.8, 1.6, 0.6, C.dark);
  glyph(m, M4.T(0, 3.1, 4.25), 0.4, C.gold);
  for (let k = 0; k < 5; k++) {
    const a = -Math.PI / 2 + k / 5 * Math.PI * 2, x = Math.cos(a) * 5.4, z = Math.sin(a) * 5.4;
    m.cyl(trs(x, 0.8, z), 0.85, 0.6, 6.4, 10, C.clay, 0.15);
    m.box(trs(Math.cos(a + 0.63) * 6.4, 1.4, Math.sin(a + 0.63) * 6.4, -a - 0.63, -0.5), 1.8, 1.2, 0.08, [0.85, 0.88, 0.9]);
  }
};
A['furnace-fire'] = m => {
  m.box(trs(0, 1.6, 4.72), 1.4, 1.2, 0.05, [0.5, 0.2, 0.05]);
  for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + k / 5 * Math.PI * 2; m.cyl(trs(Math.cos(a) * 5.4, 7.15, Math.sin(a) * 5.4), 0.55, 0.3, 0.6, 8, [0.6, 0.25, 0.05]); }
};
A['lens-beam'] = m => m.cyl(trs(0, 12, 0), 0.9, 2.5, 140, 12, [1, 0.95, 0.75]);
// old roads radiating from the oasis: visible on bare ground at first, then lost under the dunes
const ROADS = [[[0, -26], [0, -80], [128, -96]], [[0, -80], [-128, -150]], [[-26, 4], [-150, 112]], [[26, 8], [176, 44], [96, 156]], [[-150, 112], [-128, -150]]];
A['sandwright-roads'] = (m, p, ctx) => {
  const R = mulberry32(5);
  for (const path of p.paths || ROADS) for (let s = 0; s < path.length - 1; s++) {
    const [ax, az] = path[s], [bx, bz] = path[s + 1], L = Math.hypot(bx - ax, bz - az), n = Math.floor(L / 2.6), ang = Math.atan2(bx - ax, bz - az);
    for (let k = 0; k < n; k++) {
      if (R() < 0.12) continue;
      const x = ax + (bx - ax) * (k + 0.5) / n + (R() - 0.5) * 0.3, z = az + (bz - az) * (k + 0.5) / n + (R() - 0.5) * 0.3;
      m.box(trs(x, ctx.world.bedFn(x, z) + 0.04, z, ang + (R() - 0.5) * 0.08), 3.0, 0.2, 2.4, [0.72, 0.64, 0.52], 0.2);
    }
  }
};
// house foundations around the colonnade and the obelisk, only where the dunes hide them
A['sandwright-district'] = (m, p, ctx) => {
  const R = mulberry32(9), w = ctx.world, centers = [[-150, 112, 34], [128, -96, 18], [176, 44, 14], [0, -80, 12]];
  for (const [cx, cz, n] of centers) for (let k = 0; k < n; k++) {
    const a = R() * 6.283, r = 18 + R() * 34, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    if (!w.inBounds(x, z, 12) || w.depthAt(x, z) < 1.6 || Math.hypot(x, z) < 50) continue;
    const y = w.bedFn(x, z), W = 4 + R() * 3, D = 3.5 + R() * 2.5, rot = R() * 6.283, M = trs(x, y, z, rot), hgt = 0.7 + R() * 0.6, col = [0.76, 0.66, 0.52];
    m.box(M4.chain(M, M4.T(0, hgt / 2, -D / 2)), W, hgt, 0.4, col, 0.1); m.box(M4.chain(M, M4.T(-W / 2, hgt / 2, 0)), 0.4, hgt, D, col, 0.1);
    m.box(M4.chain(M, M4.T(W / 2, hgt / 2, 0)), 0.4, hgt, D, col, 0.1);
    m.box(M4.chain(M, M4.T(-W / 4 - 0.4, hgt / 2, D / 2)), W / 2 - 0.8, hgt, 0.4, col, 0.1); m.box(M4.chain(M, M4.T(W / 4 + 0.4, hgt / 2, D / 2)), W / 2 - 0.8, hgt, 0.4, col, 0.1);
    if (R() < 0.4) shards(m, 4, 1.5, R, M);
  }
};

// ---------------------------------------------------------------- decor, treasures, artifacts
const cactus = s => m => { const g = [0.3 + s * 0.05, 0.5, 0.24]; m.cyl(M4.T(0, -0.5, 0), 0.34, 0.3, 3.6, 8, g, 0.12); m.sphere(M4.T(0, 3.1, 0), 0.3, 8, 4, g);
  for (const sd of s ? [-1] : [-1, 1]) { m.beam([0, 1.5 + sd * 0.2, 0], [sd * 0.9, 1.5 + sd * 0.2, 0], 0.32, 0.32, g, 0.12); m.cyl(M4.T(sd * 0.9, 1.35 + sd * 0.2, 0), 0.22, 0.2, 1.3 + s * 0.5, 7, g, 0.12); m.sphere(M4.T(sd * 0.9, 2.65 + s * 0.5 + sd * 0.2, 0), 0.2, 7, 3, g); } };
A['cactus-0'] = cactus(0); A['cactus-1'] = cactus(1);
const rock = seed => m => { const r = mulberry32(seed + 9); for (let k = 0; k < 3; k++) m.sphere(trs((r() - 0.5) * 1.4, 0, (r() - 0.5) * 1.4, r() * 3, 0, 0, 0.6 + r() * 0.9, 0.4 + r() * 0.6, 0.7 + r() * 0.6), 1, 6, 4, [0.6, 0.45, 0.35], 0.25); };
A['rock-1'] = rock(1); A['rock-2'] = rock(2); A['rock-3'] = rock(3);
A.shrub = m => { for (let k = 0; k < 9; k++) { const a = k / 9 * 6.28; m.beam([0, 0, 0], [Math.cos(a) * 0.7, 0.5 + (k % 3) * 0.2, Math.sin(a) * 0.7], 0.05, 0.05, [0.48, 0.36, 0.22]); } m.sphere(M4.S(1, 0.5, 1), 0.45, 6, 3, [0.55, 0.5, 0.3], 0.3); };
A.skull = m => { m.box(M4.T(0, 0.18, 0), 0.4, 0.35, 0.7, C.bone, 0.05); for (const sd of [-1, 1]) m.beam([sd * 0.2, 0.3, -0.2], [sd * 0.8, 0.6, -0.1], 0.08, 0.08, C.bone); };
A['treasure-coin'] = m => m.cyl(trs(0, 0.23, 0, 0, Math.PI / 2), 0.22, 0.22, 0.05, 14, C.gold).cyl(trs(0, 0.23, -0.01, 0, Math.PI / 2), 0.15, 0.15, 0.07, 8, [0.85, 0.6, 0.15]);
A['treasure-bone'] = m => { m.beam([-0.4, 0.1, 0], [0.4, 0.1, 0], 0.09, 0.09, C.bone); for (const x of [-0.45, 0.45]) for (const z of [0.05, -0.06]) m.sphere(M4.T(x, 0.1, z), 0.11, 6, 4, C.bone); };
A['treasure-bottle'] = m => m.cyl(trs(0, 0.1, 0, 0, 0, 0.9), 0.13, 0.13, 0.35, 10, [0.3, 0.65, 0.45]).cyl(trs(-0.31, 0.34, 0, 0, 0, 0.9), 0.06, 0.05, 0.16, 8, [0.3, 0.65, 0.45]).cyl(trs(-0.44, 0.43, 0, 0, 0, 0.9), 0.05, 0.05, 0.06, 6, [0.6, 0.45, 0.3]);
A['treasure-pot'] = m => m.lathe(M4.I(), [[0, 0], [0.16, 0], [0.28, 0.15], [0.3, 0.3], [0.2, 0.48], [0.12, 0.55], [0.16, 0.62], [0, 0.62]], 12, [0.75, 0.4, 0.22], 0.1);
A['treasure-skull'] = m => { m.sphere(trs(0, 0.22, 0, 0, 0, 0, 1, 0.8, 1.3), 0.22, 8, 5, C.bone); m.box(M4.T(0, 0.12, -0.3), 0.22, 0.14, 0.3, C.bone); for (const sd of [-1, 1]) { m.beam([sd * 0.18, 0.3, 0], [sd * 0.55, 0.45, -0.15], 0.08, 0.08, C.bone); m.box(M4.T(sd * 0.09, 0.27, -0.27), 0.07, 0.06, 0.04, C.dark); } };
A['treasure-fossil'] = m => m.cyl(trs(0, 0.36, 0, 0, Math.PI / 2), 0.36, 0.36, 0.12, 12, [0.72, 0.66, 0.55], 0.15).cyl(trs(0, 0.36, -0.02, 0, Math.PI / 2), 0.22, 0.22, 0.17, 10, [0.6, 0.52, 0.42]).cyl(trs(0, 0.36, -0.04, 0, Math.PI / 2), 0.1, 0.1, 0.22, 8, [0.72, 0.66, 0.55]);
A['treasure-ring'] = m => { m.ring(M4.chain(M4.T(0, 0.2, 0), M4.RX(Math.PI / 2)), 0.16, 0.05, 12, C.gold); m.sphere(M4.T(0, 0.39, 0), 0.06, 6, 3, [0.9, 0.1, 0.2]); };
A['treasure-scarab'] = m => m.sphere(trs(0, 0.1, 0, 0, 0, 0, 1, 0.55, 1.4), 0.2, 8, 5, [0.2, 0.68, 0.5], 0.1).sphere(M4.T(0, 0.1, -0.3), 0.08, 6, 4, [0.15, 0.5, 0.38]);
A['treasure-gem'] = m => m.sphere(trs(0, 0.25, 0, 0.4), 0.25, 4, 2, [0.92, 0.12, 0.25], 0.2);
A['treasure-chest'] = m => { m.box(M4.T(0, 0.25, 0), 0.9, 0.5, 0.6, [0.5, 0.3, 0.14], 0.1); m.cyl(trs(-0.45, 0.5, 0, 0, 0, -Math.PI / 2), 0.3, 0.3, 0.9, 8, [0.55, 0.33, 0.15]); for (const dx of [-0.3, 0.3]) m.box(M4.T(dx, 0.42, 0), 0.07, 0.86, 0.64, C.gold); m.box(M4.T(0, 0.48, -0.31), 0.14, 0.18, 0.04, C.gold); };
A['treasure-meteor'] = m => m.sphere(trs(0, 0.32, 0, 0.5, 0.3, 0, 1, 0.85, 1.1), 0.34, 7, 5, [0.3, 0.27, 0.27], 0.35);
A['treasure-idol'] = m => { m.box(M4.T(0, 0.1, 0), 0.36, 0.2, 0.3, C.gold); m.cyl(M4.T(0, 0.2, 0), 0.14, 0.11, 0.4, 8, C.gold); m.sphere(M4.T(0, 0.72, 0), 0.14, 8, 5, C.gold); for (const sd of [-1, 1]) m.beam([sd * 0.1, 0.52, 0], [sd * 0.26, 0.38, -0.08], 0.06, 0.06, C.gold); };
A['treasure-mask'] = m => { m.sphere(trs(0, 0.45, 0, 0, 0, 0, 1, 1.3, 0.5), 0.3, 10, 6, C.gold); for (const sd of [-1, 1]) { m.box(trs(sd * 0.32, 0.4, 0.05), 0.12, 0.7, 0.2, C.blue); m.box(M4.T(sd * 0.1, 0.55, -0.14), 0.09, 0.04, 0.03, C.dark); } m.box(M4.T(0, 0.45, -0.16), 0.06, 0.12, 0.05, [0.9, 0.65, 0.2]); };
A['artifact-seal'] = m => { m.cyl(M4.I(), 0.32, 0.3, 0.12, 14, [0.68, 0.42, 0.28], 0.1); glyph(m, M4.chain(M4.T(0, 0.125, 0), M4.RX(-Math.PI / 2)), 0.17, [0.35, 0.2, 0.12]); };
A['artifact-tablet'] = m => { m.box(trs(0, 0.06, 0, 0.3), 0.9, 0.1, 0.6, C.glassOld, 0.15); for (let k = 0; k < 3; k++) glyph(m, M4.chain(M4.T(-0.25 + k * 0.25, 0.115, 0), M4.RX(-Math.PI / 2)), 0.07, [0.2, 0.4, 0.3]); };
A['artifact-lens-key'] = m => { m.ring(M4.T(0, 0.3, 0), 0.25, 0.07, 16, C.gold); m.sphere(trs(0, 0.3, 0, 0, 0, 0, 1, 0.25, 1), 0.22, 12, 6, [0.8, 0.95, 1]); };

// ---------------------------------------------------------------- hired help
A['agent-digger'] = m => {
  m.cyl(M4.T(0, 0, 0), 0.22, 0.26, 1.1, 8, [0.55, 0.42, 0.3]); m.sphere(M4.T(0, 1.32, 0), 0.2, 8, 5, C.skin); m.cyl(M4.T(0, 1.42, 0), 0.34, 0.1, 0.18, 10, [0.9, 0.85, 0.7]);
  m.box(trs(0, 0.55, -0.9), 0.7, 0.3, 0.9, [0.45, 0.47, 0.5]); m.cyl(trs(0, 0.25, -1.35, 0, 0, Math.PI / 2), 0.22, 0.22, 0.1, 8, C.dark);
  m.beam([0.2, 0.75, -0.5], [0.25, 0.6, 0.1], 0.05, 0.05, C.wood); m.beam([-0.2, 0.75, -0.5], [-0.25, 0.6, 0.1], 0.05, 0.05, C.wood);
};
A['agent-caravan'] = m => {
  const cm = [0.76, 0.57, 0.35];
  for (let k = 0; k < 3; k++) {
    const z = k * 3.2;
    m.sphere(trs(0, 1.3, z, 0, 0, 0, 0.6, 0.5, 1.1), 1, 8, 5, cm, 0.08); m.sphere(trs(0, 1.75, z + 0.35, 0, 0, 0, 0.4, 0.4, 0.5), 1, 7, 4, cm);
    m.beam([0, 1.4, z - 0.6], [0, 2.0, z - 1.2], 0.28, 0.3, cm); m.box(trs(0, 2.05, z - 1.45, 0, 0.3), 0.28, 0.26, 0.5, cm);
    for (const [dx, dz] of [[-0.35, -0.6], [0.35, -0.6], [-0.35, 0.9], [0.35, 0.9]]) m.cyl(M4.T(dx, 0, z + dz), 0.08, 0.1, 1.05, 6, cm);
    for (const sd of [-1, 1]) m.box(trs(sd * 0.75, 1.15, z, 0, 0, sd * 0.2), 0.35, 0.6, 0.8, [0.6, 0.35, 0.2], 0.1);
  }
};
A['agent-drone'] = m => {
  m.sphere(trs(0, 0, 0, 0, 0, 0, 1.2, 0.45, 1.2), 1, 12, 6, [0.85, 0.55, 0.2], 0.06);
  for (const [dx, dz] of [[1.5, 1.5], [-1.5, 1.5], [1.5, -1.5], [-1.5, -1.5]]) { m.beam([0, 0, 0], [dx, 0.1, dz], 0.15, 0.1, [0.3, 0.3, 0.32]); m.ring(M4.T(dx, 0.2, dz), 0.7, 0.08, 12, [0.25, 0.25, 0.28]); }
  m.cyl(M4.T(0, -1.6, 0), 0.25, 0.18, 1.3, 8, [0.4, 0.4, 0.42]);
};

// ---------------------------------------------------------------- first-person tools
function hand(m, M, col, pose) {
  m.box(M4.chain(M, M4.T(0, 0, -0.048)), 0.09, 0.032, 0.098, col);
  m.box(M4.chain(M, M4.T(0, 0.004, 0.004)), 0.082, 0.042, 0.03, col);
  const curl = { point: [[0.25, 0.1], [1.25, 1.3], [1.25, 1.3], [1.2, 1.3]], pinch: [[0.75, 0.7], [1.1, 1.2], [1.2, 1.3], [1.2, 1.3]], cup: [[0.5, 0.55], [0.45, 0.5], [0.45, 0.5], [0.5, 0.55]], grip: [[1.45, 1.4], [1.45, 1.4], [1.45, 1.4], [1.4, 1.4]] }[pose];
  [-0.032, -0.011, 0.011, 0.032].forEach((x, k) => {
    const [c1, c2] = curl[3 - k], l1 = (k === 0 || k === 3 ? 0.043 : 0.05), l2 = (k === 0 || k === 3 ? 0.036 : 0.042);
    const B = M4.chain(M, M4.T(x, 0, -0.094), M4.RX(-c1));
    m.box(M4.chain(B, M4.T(0, 0, -l1 / 2)), 0.021, 0.022, l1, col);
    m.box(M4.chain(B, M4.T(0, 0, -l1), M4.RX(-c2), M4.T(0, 0, -l2 / 2)), 0.019, 0.02, l2, col);
  });
  const th = pose === 'pinch' ? [-0.9, -0.5] : pose === 'grip' ? [-0.6, -1.0] : [-0.5, -0.4];
  m.box(M4.chain(M, M4.T(-0.05, -0.008, -0.03), M4.RY(th[0]), M4.RX(th[1]), M4.T(0, 0, -0.033)), 0.024, 0.024, 0.066, col);
}
// returns viewmodel parts; animation per `kind` lives in engine/rendering/Viewmodel.js
A['vm-tool'] = (_m, p) => {
  const ti = p.tool ?? 0, gc = p.gloveColor || C.skin, parts = [];
  const add = (mb, o) => parts.push({ mb, ...o });
  const grip = M4.chain(M4.T(0.06, 0.035, 0), M4.RY(Math.PI / 2));
  if (ti <= 3) {
    const m = new MB(); hand(m, M4.I(), gc, ['point', 'pinch', 'cup', 'cup'][ti]);
    add(m, { kind: 'hand', pos: [0.22, -0.2, -0.44], rot: [-0.5, 0.4, 0.3] });
    if (ti === 3) { const l = new MB(); hand(l, M4.S(-1, 1, 1), gc, 'cup'); add(l, { kind: 'hand', pos: [-0.22, -0.2, -0.44], rot: [-0.5, -0.4, -0.3], mirror: true }); }
  } else if (ti <= 8) {
    const m = new MB(), sc = ti === 5 ? 1.3 : ti === 7 ? 1.25 : 1, steel = ti === 8 ? [0.82, 0.84, 0.88] : C.steel;
    hand(m, grip, gc, 'grip');
    if (ti <= 5) {
      m.cyl(M4.chain(M4.T(0, 0, 0.09), M4.RX(-Math.PI / 2)), 0.017, 0.017, 0.42, 8, C.wood);
      m.box(M4.T(0, 0, -0.36), 0.045, 0.03, 0.07, steel); m.box(M4.T(0, 0, -0.38 - 0.1 * sc), 0.13 * sc, 0.012, 0.2 * sc, steel); m.box(M4.T(0, 0.004, -0.38 - 0.2 * sc), 0.1 * sc, 0.012, 0.03, steel);
    } else {
      m.cyl(M4.chain(M4.T(0, 0, 0.5), M4.RX(-Math.PI / 2)), 0.02, 0.02, 0.95, 8, C.wood); m.box(M4.T(0, 0, 0.53), 0.13, 0.028, 0.028, [0.2, 0.2, 0.2]);
      const bw = (ti === 8 ? 0.44 : 0.25) * sc, bl = (ti === 8 ? 0.38 : 0.3) * sc, B = M4.T(0, 0, -0.47 - bl / 2);
      m.box(B, bw, 0.014, bl, steel);
      if (ti === 8) { for (const sd of [-1, 1]) m.box(M4.chain(B, M4.T(sd * bw / 2, 0.04, 0)), 0.014, 0.08, bl, steel); m.box(M4.chain(B, M4.T(0, 0.04, bl / 2)), bw, 0.08, 0.014, steel); }
      else m.box(M4.T(0, 0.006, -0.47), 0.06, 0.03, 0.08, steel);
    }
    add(m, { kind: 'held', M0: ti <= 5 ? basis([-0.42, 0.36, -0.84], [0.25, 0.4, 1], [0.37, -0.35, -0.5]) : basis([-0.46, 0.42, -0.8], [0.25, 0.4, 1], [0.37, -0.37, -0.48]) });
  } else if (ti <= 10) {
    const col = ti === 9 ? [0.85, 0.15, 0.12] : [0.95, 0.72, 0.1], sc = ti === 9 ? 1 : 1.3, m = new MB();
    hand(m, grip, gc, 'grip');
    m.cyl(M4.chain(M4.T(0, 0, 0.04), M4.RX(-Math.PI / 2)), 0.026 * sc, 0.024 * sc, 0.74, 10, [0.75, 0.76, 0.8]);
    m.box(M4.T(0, -0.01, -0.72), 0.3 * sc, 0.05, 0.1, [0.25, 0.25, 0.28]); m.box(M4.T(0, -0.035, -0.72), 0.28 * sc, 0.01, 0.06, [0.1, 0.1, 0.1]);
    add(m, { kind: 'held', M0: basis([-0.32, -0.3, -0.9], [0, 1, 0.3], [0.3, -0.24, -0.42]) });
    const c = new MB(); c.cyl(M4.I(), 0.16 * sc, 0.14 * sc, 0.4 * sc, 12, col, 0.08); c.cyl(M4.T(0, 0.4 * sc, 0), 0.14 * sc, 0.06, 0.07, 12, [0.25, 0.25, 0.28]);
    let pp = [0, 0.47 * sc, 0]; for (let k = 1; k <= 8; k++) { const t = k / 8, q = [-0.55 * t, 0.47 * sc + Math.sin(t * Math.PI) * 0.25 + 0.2 * t, 0.35 * t]; c.beam(pp, q, 0.05, 0.05, [0.18, 0.18, 0.2]); pp = q; }
    add(c, { kind: 'fixed', pos: [1.0, -0.95, -1.5], rot: [0.15, 0.5, 0.1] });
  } else if (ti <= 12) {
    const sc = ti === 11 ? 1 : 1.4, yel = ti === 11 ? [0.96, 0.74, 0.12] : [0.95, 0.55, 0.1], m = new MB();
    const a = [0.95 * sc, 0.75, -0.8], b = [0.35 * sc, 0.05, -1.6 * sc], c = [0.08, -0.65, -2.0 * sc];
    m.beam(a, b, 0.24 * sc, 0.3 * sc, yel); m.beam(b, c, 0.18 * sc, 0.22 * sc, yel);
    m.beam([a[0] - 0.1, a[1] - 0.2, a[2]], [b[0] + 0.05, b[1] + 0.1, b[2] + 0.2], 0.06, 0.06, [0.8, 0.82, 0.86]);
    const B = M4.chain(M4.T(c[0], c[1] - 0.15 * sc, c[2]), M4.RX(0.4), M4.S(sc));
    m.box(B, 0.7, 0.05, 0.5, [0.3, 0.3, 0.32]); m.box(M4.chain(B, M4.T(0, 0.2, 0.25)), 0.7, 0.4, 0.05, [0.3, 0.3, 0.32]);
    for (const sd of [-1, 1]) m.box(M4.chain(B, M4.T(sd * 0.35, 0.2, 0)), 0.05, 0.4, 0.5, yel);
    for (let k = 0; k < 5; k++) m.box(M4.chain(B, M4.T(-0.28 + k * 0.14, -0.03, -0.3)), 0.06, 0.05, 0.14, [0.2, 0.2, 0.2]);
    add(m, { kind: 'arm', pivot: a });
  } else if (ti === 13) {
    const m = new MB(), yel = [0.95, 0.6, 0.12];
    m.beam([1.6, 1.0, -0.6], [0.98, -0.85, -2.65], 0.35, 0.4, yel); m.beam([1.3, 1.1, -0.3], [0.92, -0.7, -2.55], 0.08, 0.08, [0.7, 0.7, 0.72]);
    add(m, { kind: 'fixed', pos: [0, 0, 0], rot: [0, 0, 0] });
    const wl = new MB();
    for (let k = 0; k < 10; k++) { const an = k / 10 * 6.28, pt = [0, Math.sin(an) * 0.95, Math.cos(an) * 0.95]; wl.beam([0, 0, 0], pt, 0.07, 0.07, [0.4, 0.4, 0.42]); wl.box(M4.chain(M4.T(0, pt[1], pt[2]), M4.RX(-an)), 0.42, 0.24, 0.32, [0.85, 0.35, 0.1], 0.1); }
    wl.cyl(M4.chain(M4.RZ(Math.PI / 2), M4.T(0, -0.3, 0)), 0.2, 0.2, 0.6, 10, [0.3, 0.3, 0.32]);
    add(wl, { kind: 'wheel', pos: [0.95, -1.0, -2.8] });
  } else {
    const m = new MB(); hand(m, M4.I(), gc, 'cup');
    add(m, { kind: 'hand', pos: [0.22, -0.22, -0.44], rot: [-0.45, 0.4, 0.3] });
    add(new MB().sphere(M4.I(), 0.075, 12, 8, [0.5, 0.25, 0.9]), { kind: 'orb', pos: [0.24, -0.2, -0.66], emis: [0.55, 0.3, 1.0] });
    add(new MB().ring(M4.I(), 0.14, 0.012, 16, [0.8, 0.7, 1]), { kind: 'ring', pos: [0.24, -0.2, -0.66], emis: [0.5, 0.4, 0.9] });
  }
  return parts;
};
// rides are drawn in world space at the player's feet
const ride = f => (m) => {
  const parts = [{ mb: m }];
  if (f === 4) for (const sd of [-1, 1]) { m.box(M4.T(sd * 0.2, 0.04, -0.35), 0.13, 0.04, 1.9, [0.85, 0.15, 0.1]); m.box(trs(sd * 0.2, 0.1, -1.28, 0, -0.5), 0.13, 0.04, 0.2, [0.85, 0.15, 0.1]); }
  else if (f === 5) {
    const cm = [0.76, 0.57, 0.35];
    m.sphere(trs(0, 1.55, 0.25, 0, 0, 0, 0.75, 0.62, 1.35), 1, 10, 6, cm, 0.08); m.sphere(trs(0, 2.05, 0.75, 0, 0, 0, 0.5, 0.5, 0.6), 1, 8, 5, cm);
    m.beam([0, 1.7, -0.75], [0, 2.35, -1.45], 0.32, 0.36, cm); m.box(trs(0, 2.42, -1.75, 0, 0.3), 0.32, 0.3, 0.6, cm);
    for (const sd of [-1, 1]) { m.box(M4.T(sd * 0.1, 2.6, -1.55), 0.06, 0.12, 0.06, cm); m.box(M4.T(sd * 0.17, 2.48, -1.85), 0.03, 0.05, 0.05, C.dark); }
    for (const [dx, dz] of [[-0.4, -0.7], [0.4, -0.7], [-0.4, 1.1], [0.4, 1.1]]) m.cyl(M4.T(dx, 0, dz), 0.1, 0.13, 1.25, 6, cm);
    m.box(trs(0, 2.12, 0.1), 1.1, 0.12, 0.9, [0.75, 0.15, 0.15]); m.box(trs(0, 2.06, 0.1), 1.3, 0.04, 1.0, [0.95, 0.8, 0.2]);
  } else if (f === 6 || f === 7) {
    const col = f === 6 ? [0.95, 0.45, 0.1] : [0.15, 0.45, 0.85], L = f === 6 ? 1 : 1.2, bar = [0.15, 0.15, 0.17];
    m.box(M4.T(0, 0.55, 0), 1.6, 0.18, 2.6 * L, bar); m.box(trs(0, 0.75, -1.35 * L, 0, -0.35), 1.4, 0.12, 1.1, col);
    m.box(M4.T(0, 0.78, -1.0), 1.3, 0.22, 0.12, col);
    for (const [a, b] of [[[-0.75, 0.6, 0.4], [-0.7, 1.95, 0.2]], [[0.75, 0.6, 0.4], [0.7, 1.95, 0.2]], [[-0.7, 1.95, 0.2], [0.7, 1.95, 0.2]], [[-0.75, 0.6, -0.8], [-0.6, 1.7, -0.3]], [[0.75, 0.6, -0.8], [0.6, 1.7, -0.3]], [[-0.6, 1.7, -0.3], [-0.7, 1.95, 0.2]], [[0.6, 1.7, -0.3], [0.7, 1.95, 0.2]]]) m.beam(a, b, 0.07, 0.07, bar);
    m.beam([0, 0.85, -0.95], [0, 1.02, -0.66], 0.05, 0.05, bar);
    for (let k = 0; k < 10; k++) { const a = k / 10 * 6.28, b = (k + 1) / 10 * 6.28; m.beam([Math.cos(a) * 0.17, 1.04 + Math.sin(a) * 0.14, -0.64 + Math.sin(a) * 0.08], [Math.cos(b) * 0.17, 1.04 + Math.sin(b) * 0.14, -0.64 + Math.sin(b) * 0.08], 0.035, 0.035, bar); }
    for (const [dx, dz] of [[-0.95, -1.05 * L], [0.95, -1.05 * L], [-0.95, 1.0 * L], [0.95, 1.0 * L]]) m.cyl(M4.chain(M4.T(dx, 0.48, dz), M4.RZ(Math.PI / 2), M4.T(0, -0.18, 0)), 0.48, 0.48, 0.36, 10, [0.12, 0.11, 0.1], 0.1);
  } else if (f === 8) {
    m.box(M4.T(0, 0.38, -0.1), 0.75, 0.08, 1.7, [0.15, 0.17, 0.25]); m.box(M4.T(0, 0.43, -0.1), 0.6, 0.02, 1.5, [0.95, 0.4, 0.6]);
    parts.push({ mb: new MB().box(M4.T(0, 0.32, -0.1), 0.6, 0.03, 1.5, [0.2, 0.8, 1]), emis: [0.3, 1.2, 1.6] });
  }
  return parts;
};
['sand-skis', 'camel', 'dune-buggy', 'sand-rail', 'hoverboard'].forEach((n, i) => { A['ride-' + n] = ride(i + 4); });

// ---------------------------------------------------------------- legacy save converter
const TRACK_OF = { bag: 'carry', tool: 'tool', glove: 'gloves', feet: 'feet', eye: 'sight' };
const RUIN_OF = { obelisk: 'sunken-obelisk', temple: 'buried-colonnade', head: 'stone-giant', ship: 'desert-ship', pyramid: 'golden-pyramid' };
const COLLECTIBLES = ['coin', 'bone', 'bottle', 'pot', 'skull', 'fossil', 'ring', 'scarab', 'gem', 'chest', 'meteor', 'idol', 'mask'];
function convertLegacy(raw, { makeEngine, unb64 }) {
  const o = JSON.parse(raw);
  if (!o || o.v !== 1 || !o.G || !o.sand) throw new Error('Not a One Trillion Grains v1 save');
  const e = makeEngine(), G = o.G, w = e.world;
  for (const [k, track] of Object.entries(TRACK_OF)) { const ladder = e.tech.ladder(track); for (let i = 1; i <= (G.tier?.[k] | 0) && i < ladder.length; i++) e.tech.buy(ladder[i].id, { free: true }); }
  e.wallet.balance = G.money || 0; e.wallet.totalEarned = G.earned || 0;
  e.inventories.carried.add('sand', G.carried || 0, { force: true });
  e.inventories.storage.add('glass-pane', G.panes || 0, { force: true });
  e.processing.facility('kiln').input.add('sand', G.hopper || 0, { force: true });
  Object.assign(e.counters, { 'delivered:sand': G.delivered || 0, 'produced:glass-pane': Math.floor((G.delivered || 0) / 5), trips: G.stats?.trips || 0, extracted: G.stats?.dug || 0, 'extracted:sand': G.stats?.dug || 0, finds: G.stats?.finds || 0, 'sold:glass-pane': Math.max(0, Math.floor((G.delivered || 0) / 5) - (G.panes || 0)), 'tech:bought': 6 });
  e.time = G.stats?.time || 0;
  for (const [id, n] of Object.entries(G.found || {})) e.collectibles.found[id] = n;
  e.collectibles.active = (G.treasures || []).filter(t => COLLECTIBLES[t.t]).map((t, i) => ({ id: i + 1, type: COLLECTIBLES[t.t], pos: [t.x, 0, t.z], progress: t.p || 0, age: t.age || 0, spin: t.ry || 0 }));
  e.collectibles.nextId = e.collectibles.active.length + 1;
  for (const [ruin, id] of Object.entries(RUIN_OF)) if (G.ruins?.[ruin]) { const st = e.discoveries.state.get(id); st.rewarded.push(2); e.discoveries.setState(id, 2, 'legacy'); }
  // terrain: what the player removed relative to the ORIGINAL world (which lacked the furnace mound)
  const legacy = new Float64Array(unb64(o.sand));
  if (legacy.length !== w.NV) throw new Error('Saved desert has the wrong size');
  const { depth, K } = w.depthField(w.mounds.filter(m => m.id !== 'great-furnace'));
  for (let i = 0; i < w.NV; i++) { const removed = depth[i] * K - legacy[i]; if (removed !== 0) w.sand[i] = Math.max(0, w.sand0[i] - removed); }
  w.touch(0, w.N - 1, 0, w.N - 1); w.rebuildChunks();
  if (o.P) Object.assign(e.player, { position: [o.P.x, w.surfaceHeight(o.P.x, o.P.z), o.P.z], yaw: o.P.yaw || 0, pitch: o.P.pitch || 0 });
  return e.makeSave();
}

// compatibility with the original window.OTG test hooks
function installTestHooks(g) {
  const track = { bag: 'carry', tool: 'tool', glove: 'gloves', feet: 'feet', eye: 'sight' };
  globalThis.OTG = {
    G: () => { const e = g.engine; return { money: e.wallet.balance, panes: e.inventories.storage.amount('glass-pane'), carried: e.inventories.carried.amount('sand'), delivered: e.counters['delivered:sand'] || 0, tier: Object.fromEntries(Object.entries(track).map(([k, t]) => [k, Math.max(0, e.tech.ladder(t).filter(n => e.tech.has(n.id)).length - 1)])), stats: { trips: e.counters.trips || 0, finds: e.counters.finds || 0 } }; },
    P: () => g.engine.player, update: dt => g.step(dt), render: () => g.render(0.016), setState: s => g.setState(s === 'shop' ? 'panel' : s), startPlay: () => g.play(),
    deposit: () => g.engine.visitFacility('kiln'), sell: () => g.engine.visitFacility('glass-gear'),
    buy: k => { const nx = g.engine.tech.ladderPosition(track[k] || k).next; return nx ? g.engine.tech.buy(nx.id) : false; },
    attemptDig: () => { const t = g.frameInfo?.target; return t ? g.engine.playerExtract(t) : null; },
    get target() { return g.frameInfo?.target; }, set digHeld(v) { g.input.primary = v; }, save: () => g.saveNow(),
  };
}

export function register(api) {
  const { registries } = api;
  registries.generators.register('sand-dunes', sandDunes);
  for (const [id, fn] of Object.entries(A)) registries.assets.register(id, fn);
  registries.ui.register('otg-hooks', { install: installTestHooks });
  api.legacySaves.push({ key: 'one-trillion-grains-v1', label: 'One Trillion Grains (original version)', convert: convertLegacy });
}
