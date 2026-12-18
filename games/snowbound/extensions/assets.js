// Snowbound procedural assets: Harrow's houses and public buildings (snow on every roof, warm
// windows), spruce forest and street furniture, first-person tools from a shovel to a rotary
// blower truck, sleds and trucks, crews and machines, and the things under the drifts. Flat
// vertex colour, no textures; lit windows and the story's glow are separate unlit parts.

import { MB, M4, trs, basis } from '../../../engine/rendering/Geometry.js';
import { mulberry32 } from '../../../engine/core/Random.js';

const C = {
  snow: [0.95, 0.97, 1], snowShade: [0.84, 0.88, 0.95], ice: [0.72, 0.86, 0.95], wood: [0.5, 0.36, 0.24], woodDark: [0.3, 0.22, 0.16], plank: [0.62, 0.48, 0.32],
  roof: [0.24, 0.22, 0.24], red: [0.62, 0.17, 0.14], blue: [0.3, 0.42, 0.62], cream: [0.9, 0.85, 0.72], green: [0.24, 0.4, 0.32], yellow: [0.92, 0.72, 0.18], ochre: [0.78, 0.58, 0.28],
  white: [0.92, 0.92, 0.9], grey: [0.52, 0.53, 0.55], dark: [0.12, 0.12, 0.14], steel: [0.66, 0.68, 0.72], iron: [0.25, 0.25, 0.28], orange: [0.95, 0.46, 0.1], brick: [0.6, 0.3, 0.22],
  spruce: [0.12, 0.27, 0.2], spruce2: [0.16, 0.33, 0.24], bark: [0.33, 0.24, 0.18], rock: [0.45, 0.45, 0.47], glass: [0.18, 0.24, 0.3], lit: [1, 0.8, 0.45], skin: [0.88, 0.7, 0.55],
  wool: [0.7, 0.14, 0.12], navy: [0.16, 0.2, 0.34], teal: [0.25, 0.55, 0.55], chrome: [0.82, 0.84, 0.88], alien: [0.14, 0.16, 0.2], frost: [0.55, 0.85, 1],
};
const A = {};
const R0 = s => mulberry32(s);
const tp = (M, v) => [M[0] * v[0] + M[4] * v[1] + M[8] * v[2] + M[12], M[1] * v[0] + M[5] * v[1] + M[9] * v[2] + M[13], M[2] * v[0] + M[6] * v[1] + M[10] * v[2] + M[14]];

// ---------------------------------------------------------------- pieces
// a house: box walls, gable roof with a snow blanket, windows (unlit panes in `win`, glow in `lit`)
function house(m, M, w, d, h, wall, { roof = C.roof, roofH = h * 0.55, over = 0.45, door = true, chimney = true, win = null, lit = null, rows = 1, porch = 0, R = R0(1) } = {}) {
  m.box(M4.chain(M, M4.T(0, h / 2, 0)), w, h, d, wall, 0.04);
  m.box(M4.chain(M, M4.T(0, 0.15, 0)), w + 0.1, 0.3, d + 0.1, C.grey);
  const hw = w / 2 + over, hd = d / 2 + over, top = h + roofH, P = v => tp(M, v);
  m.quad(P([-hw, h - 0.15, hd]), P([0, top, hd]), P([0, top, -hd]), P([-hw, h - 0.15, -hd]), roof);
  m.quad(P([hw, h - 0.15, -hd]), P([0, top, -hd]), P([0, top, hd]), P([hw, h - 0.15, hd]), roof);
  const s = 0.18; // snow blanket on the roof
  m.quad(P([-hw + 0.05, h - 0.15 + s, hd + 0.02]), P([0, top + s, hd + 0.02]), P([0, top + s, -hd - 0.02]), P([-hw + 0.05, h - 0.15 + s, -hd - 0.02]), C.snow);
  m.quad(P([hw - 0.05, h - 0.15 + s, -hd - 0.02]), P([0, top + s, -hd - 0.02]), P([0, top + s, hd + 0.02]), P([hw - 0.05, h - 0.15 + s, hd + 0.02]), C.snow);
  m.tri(P([-w / 2, h, d / 2]), P([w / 2, h, d / 2]), P([0, top - 0.05, d / 2]), wall); m.tri(P([w / 2, h, -d / 2]), P([-w / 2, h, -d / 2]), P([0, top - 0.05, -d / 2]), wall);
  if (chimney) { m.box(M4.chain(M, M4.T(w * 0.25, top - roofH * 0.2, -d * 0.2)), 0.6, roofH * 1.1, 0.6, C.brick); m.box(M4.chain(M, M4.T(w * 0.25, top + roofH * 0.37, -d * 0.2)), 0.66, 0.12, 0.66, C.snow); }
  if (door) { m.box(M4.chain(M, M4.T(0, 1.05, d / 2 + 0.03)), 1, 2.1, 0.06, C.woodDark); }
  if (porch) { m.box(M4.chain(M, M4.T(0, 0.2, d / 2 + porch / 2)), w * 0.6, 0.4, porch, C.plank); m.box(M4.chain(M, M4.T(0, 2.6, d / 2 + porch / 2), M4.RX(-0.25)), w * 0.66, 0.1, porch + 0.3, roof); m.box(M4.chain(M, M4.T(0, 2.78, d / 2 + porch / 2), M4.RX(-0.25)), w * 0.62, 0.1, porch + 0.2, C.snow); }
  for (let r = 0; r < rows; r++) for (const sx of [-1, 1]) {
    const x = sx * w * 0.28, y = h * (rows > 1 ? 0.3 + r * 0.42 : 0.55);
    (win || m).box(M4.chain(M, M4.T(x, y, d / 2 + 0.03)), 0.9, 0.85, 0.04, C.glass);
    if (lit && R() < 0.75) lit.box(M4.chain(M, M4.T(x, y, d / 2 + 0.05)), 0.78, 0.72, 0.02, C.lit);
    m.box(M4.chain(M, M4.T(x, y - 0.48, d / 2 + 0.08)), 1.05, 0.08, 0.14, C.snow);
  }
}
function litParts(build) { const m = new MB(), lit = new MB(); build(m, lit); return [{ mb: m }, { mb: lit, mode: 3 }]; }
function spruce(m, M, h = 7, col = C.spruce, tiers = 5) {
  m.cyl(M, 0.22, 0.14, h * 0.3, 6, C.bark);
  for (let k = 0; k < tiers; k++) {
    const t = k / tiers, y = h * (0.18 + t * 0.7), r = h * 0.3 * (1 - t * 0.8);
    m.cyl(M4.chain(M, M4.T(0, y, 0)), r, 0.05, h * 0.32, 7, k % 2 ? C.spruce2 : col, 0.06);
    m.cyl(M4.chain(M, M4.T(0, y + h * 0.1, 0)), r * 0.72, 0.02, h * 0.12, 7, C.snow, 0.03);
  }
}
function person(m, M, { coat = C.wool, pants = C.navy, hat = C.navy, pose = 0, small = 1 } = {}) {
  const S = M4.chain(M, M4.S(small));
  for (const sx of [-1, 1]) m.box(M4.chain(S, M4.T(sx * 0.11, 0.42, 0), M4.RX(pose * sx * 0.4)), 0.16, 0.84, 0.18, pants);
  m.box(M4.chain(S, M4.T(0, 1.12, 0)), 0.5, 0.66, 0.3, coat, 0.05);
  for (const sx of [-1, 1]) m.box(M4.chain(S, M4.T(sx * 0.31, 1.1, 0.05), M4.RX(-0.5 - pose * 0.4), M4.T(0, -0.2, 0)), 0.14, 0.56, 0.15, coat);
  m.box(M4.chain(S, M4.T(0, 1.6, 0)), 0.25, 0.27, 0.25, C.skin);
  m.cyl(M4.chain(S, M4.T(0, 1.68, 0)), 0.15, 0.1, 0.22, 8, hat); m.sphere(M4.chain(S, M4.T(0, 1.92, 0)), 0.06, 6, 4, C.white);
  m.box(M4.chain(S, M4.T(0, 1.44, 0.02)), 0.3, 0.1, 0.3, C.white);
}
function tyre(m, M, r, w) { m.cyl(M4.chain(M, M4.RZ(Math.PI / 2), M4.T(0, -w / 2, 0)), r, r, w, 10, C.dark); m.cyl(M4.chain(M, M4.RZ(Math.PI / 2), M4.T(0, -w / 2 - 0.01, 0)), r * 0.5, r * 0.5, w + 0.02, 8, C.steel); }
// a pickup / truck body: front faces -z
function truck(m, M, { col = C.orange, len = 5, wid = 2.1, cabH = 1.3, bed = true, wheelR = 0.42 } = {}) {
  m.box(M4.chain(M, M4.T(0, 0.95, -len * 0.3)), wid, 0.8, len * 0.38, col, 0.03);
  m.box(M4.chain(M, M4.T(0, 1.35 + cabH / 2, -len * 0.05)), wid * 0.95, cabH, len * 0.3, col, 0.03);
  m.box(M4.chain(M, M4.T(0, 1.45 + cabH / 2, -len * 0.2)), wid * 0.9, cabH * 0.7, 0.05, C.glass);
  m.box(M4.chain(M, M4.T(0, 1.38 + cabH, -len * 0.05)), wid * 0.96, 0.12, len * 0.31, C.snow);
  m.box(M4.chain(M, M4.T(0, 2.75, -len * 0.05)), 0.5, 0.18, 0.2, C.orange); // beacon
  if (bed) { m.box(M4.chain(M, M4.T(0, 1.05, len * 0.3)), wid, 0.4, len * 0.38, C.dark); for (const sx of [-1, 1]) m.box(M4.chain(M, M4.T(sx * wid / 2, 1.45, len * 0.3)), 0.08, 0.6, len * 0.38, col); }
  for (const [x, z] of [[-wid / 2, -len * 0.33], [wid / 2, -len * 0.33], [-wid / 2, len * 0.3], [wid / 2, len * 0.3]]) tyre(m, M4.chain(M, M4.T(x, wheelR, z)), wheelR, 0.32);
}
function vBlade(m, M, w = 3, col = C.yellow) { for (const s of [-1, 1]) m.box(M4.chain(M, M4.T(s * w * 0.24, 0.5, -0.1 * 1), M4.RY(s * 0.35)), w * 0.52, 0.85, 0.1, col); m.box(M4.chain(M, M4.T(0, 0.12, 0)), w, 0.08, 0.2, C.steel); }

// ---------------------------------------------------------------- scenery (batched)
A['spruce'] = m => spruce(m, M4.I(), 7.5);
A['spruce-tall'] = m => spruce(m, M4.I(), 11, C.spruce, 6);
A['spruce-small'] = m => spruce(m, M4.I(), 4, C.spruce2, 4);
A['rock-snow'] = m => { m.sphere(trs(0, 0.2, 0, 0, 0, 0, 1, 0.7, 0.85), 1, 7, 4, C.rock, 0.2); m.sphere(trs(0, 0.75, 0, 0, 0, 0, 0.8, 0.25, 0.65), 1, 7, 3, C.snow, 0.05); };
A['bush-snow'] = m => { const R = R0(3); for (let k = 0; k < 4; k++) { const x = (R() - 0.5) * 0.9, z = (R() - 0.5) * 0.9; m.sphere(trs(x, 0.35, z, 0, 0, 0, 0.55, 0.45, 0.55), 1, 6, 4, C.spruce2, 0.15); m.sphere(trs(x, 0.62, z, 0, 0, 0, 0.42, 0.18, 0.42), 1, 6, 3, C.snow, 0.05); } };
A['stump-snow'] = m => { m.cyl(M4.I(), 0.35, 0.3, 0.6, 7, C.bark, 0.1); m.cyl(M4.T(0, 0.6, 0), 0.34, 0.28, 0.14, 7, C.snow); };
A['lamp-post'] = m => { m.cyl(M4.I(), 0.09, 0.06, 4.2, 6, C.dark); m.beam([0, 4.1, 0], [0, 4.1, 0.9], 0.06, 0.06, C.dark); m.box(M4.T(0, 3.95, 0.9), 0.35, 0.25, 0.35, C.lit); m.box(M4.T(0, 4.12, 0.9), 0.45, 0.08, 0.45, C.snow); };

// ---------------------------------------------------------------- town (buildings with lit windows)
A['house-a'] = () => litParts((m, lit) => house(m, M4.I(), 7, 6, 3.4, C.red, { lit, porch: 1.6, R: R0(11) }));
A['house-b'] = () => litParts((m, lit) => house(m, M4.I(), 8, 7, 5.4, C.blue, { lit, rows: 2, R: R0(12) }));
A['house-c'] = () => litParts((m, lit) => house(m, M4.I(), 6, 6, 3.2, C.cream, { lit, roof: C.green, R: R0(13) }));
A['house-d'] = () => litParts((m, lit) => house(m, M4.I(), 7.5, 6.5, 3.6, C.yellow, { lit, porch: 1.4, roof: C.dark, R: R0(14) }));
A['town-hall'] = () => litParts((m, lit) => {
  house(m, M4.I(), 12, 9, 6, C.cream, { lit, rows: 2, chimney: false, roof: C.red, R: R0(21) });
  m.box(M4.T(0, 10.5, 0), 2.2, 3, 2.2, C.white); m.cyl(M4.T(0, 12, 0), 1.6, 0.05, 2.4, 4, C.red); m.cyl(M4.T(0, 12.3, 0), 1.2, 0.05, 1.2, 4, C.snow);
  m.cyl(M4.chain(M4.T(0, 10.6, 1.12), M4.RX(Math.PI / 2)), 0.8, 0.8, 0.05, 14, C.white); m.box(M4.T(0, 10.75, 1.16), 0.06, 0.6, 0.02, C.dark); m.box(M4.T(0.2, 10.6, 1.16), 0.4, 0.06, 0.02, C.dark);
  for (const sx of [-2.5, 2.5]) m.cyl(M4.T(sx, 0, 5.2), 0.25, 0.25, 4.2, 8, C.white); m.box(M4.T(0, 4.3, 5.2), 6.4, 0.4, 1.6, C.white); m.box(M4.T(0, 4.6, 5.2), 6.4, 0.2, 1.6, C.snow);
});
A['mercantile'] = () => litParts((m, lit) => {
  m.box(M4.T(0, 3, 0), 10, 6, 8, C.green, 0.03); m.box(M4.T(0, 6.4, 3.9), 10.4, 1.6, 0.3, C.green); m.box(M4.T(0, 7.25, 3.9), 10.4, 0.15, 0.4, C.snow); m.box(M4.T(0, 6.15, 0), 10.2, 0.3, 8.2, C.snow);
  m.box(M4.T(0, 6.4, 4.06), 6, 0.8, 0.05, C.cream); for (let k = 0; k < 10; k++) m.box(M4.T(-2.7 + k * 0.6, 6.4, 4.1), 0.36, 0.45, 0.02, C.dark);
  for (const sx of [-3, 3]) { m.box(M4.T(sx, 1.8, 4.02), 2.6, 2, 0.05, C.glass); lit.box(M4.T(sx, 1.8, 4.05), 2.4, 1.8, 0.02, C.lit); }
  m.box(M4.T(0, 1.1, 4.03), 1.3, 2.2, 0.06, C.woodDark); m.box(M4.chain(M4.T(0, 3.2, 4.8), M4.RX(-0.3)), 10, 0.1, 1.8, C.red); m.box(M4.chain(M4.T(0, 3.37, 4.8), M4.RX(-0.3)), 9.8, 0.1, 1.6, C.snow);
});
A['garage'] = () => litParts((m, lit) => {
  m.box(M4.T(0, 3, 0), 16, 6, 12, [0.55, 0.56, 0.6], 0.02); m.box(M4.T(0, 6.25, 0), 16.4, 0.5, 12.4, C.snow);
  for (const sx of [-4.5, 0, 4.5]) { m.box(M4.T(sx, 2.2, 6.02), 3.6, 4.2, 0.06, [0.38, 0.4, 0.44]); for (let k = 0; k < 6; k++) m.box(M4.T(sx, 0.5 + k * 0.7, 6.06), 3.6, 0.04, 0.02, C.dark); lit.box(M4.T(sx, 3.6, 6.08), 3, 0.4, 0.02, C.lit); }
  m.box(M4.T(0, 5.2, 6.05), 7, 1, 0.08, C.orange); for (let k = 0; k < 6; k++) m.box(M4.T(-2.5 + k, 5.2, 6.1), 0.6, 0.6, 0.02, C.dark);
});
A['melter'] = m => { m.cyl(M4.T(0, 0, 0), 3.2, 3.2, 4, 14, [0.6, 0.62, 0.66], 0.02); m.cyl(M4.T(0, 4, 0), 3.3, 3.3, 0.25, 14, C.snow); m.box(M4.T(0, 1.2, 3.4), 3, 2.4, 1.6, C.orange); m.cyl(M4.T(2.2, 4, -1), 0.35, 0.3, 3.2, 8, C.iron); for (let k = 0; k < 3; k++) m.box(M4.chain(M4.T(-4 + k * 0.4, 2.5 + k * 0.6, 0), M4.RZ(-0.6)), 0.5, 0.1, 3, C.steel); };
A['ski-lodge'] = () => litParts((m, lit) => {
  const P = v => v, h = 9, w = 12, d = 10;
  m.box(M4.T(0, 1.2, 0), w, 2.4, d, C.wood); m.quad(P([-w / 2 - 0.4, 0.2, d / 2]), P([0, h, d / 2]), P([0, h, -d / 2]), P([-w / 2 - 0.4, 0.2, -d / 2]), C.roof); m.quad(P([w / 2 + 0.4, 0.2, -d / 2]), P([0, h, -d / 2]), P([0, h, d / 2]), P([w / 2 + 0.4, 0.2, d / 2]), C.roof);
  m.quad(P([-w / 2, 0.5, d / 2 + 0.05]), P([0, h + 0.2, d / 2 + 0.05]), P([0, h + 0.2, -d / 2 - 0.05]), P([-w / 2, 0.5, -d / 2 - 0.05]), C.snow);
  m.tri(P([-w / 2 + 0.4, 0.3, d / 2]), P([w / 2 - 0.4, 0.3, d / 2]), P([0, h - 0.3, d / 2]), C.glass); lit.tri(P([-w / 2 + 1.4, 0.5, d / 2 + 0.03]), P([w / 2 - 1.4, 0.5, d / 2 + 0.03]), P([0, h - 1.6, d / 2 + 0.03]), C.lit);
  m.box(M4.T(0, 3, d / 2 + 0.06), 0.15, 5, 0.04, C.woodDark); m.box(M4.T(0, 3, d / 2 + 0.06), w * 0.6, 0.15, 0.04, C.woodDark);
});
A['ski-lift'] = (m, _p, ctx) => { const ski = ctx.world?.town?.ski; if (!ski) return; const w = ctx.world; let prev = null; for (let k = 0; k <= 5; k++) { const x = ski.x + 10 + k * 14, z = ski.z - 8, y = w.bedFn(x, z); m.cyl(M4.T(x, y, z), 0.25, 0.2, 7, 6, C.steel); m.box(M4.T(x, y + 7, z), 3, 0.25, 0.3, C.steel); const t = [x, y + 6.8, z]; if (prev) for (const s of [-1.3, 1.3]) m.beam([prev[0], prev[1], prev[2] + s], [t[0], t[1], t[2] + s], 0.04, 0.04, C.dark); prev = t; } };
A['icehouse'] = () => litParts((m, lit) => { house(m, M4.I(), 7, 14, 4, C.wood, { lit, chimney: false, roof: C.dark, R: R0(41) }); for (let k = 0; k < 4; k++) m.box(M4.T(5, 0.4 + k * 0.55, -3 + k * 0.1), 1.4, 0.5, 1, C.ice); });
A['depot-station'] = () => litParts((m, lit) => { house(m, M4.I(), 14, 7, 4.2, C.ochre, { lit, rows: 1, roof: C.dark, over: 1.6, R: R0(51) }); m.box(M4.T(0, 0.4, 6), 22, 0.8, 4, C.grey); m.box(M4.T(0, 0.85, 6), 22, 0.1, 4, C.snow); m.box(M4.T(0, 4.9, 3.8), 4, 0.8, 0.1, C.white); });
A['school'] = () => litParts((m, lit) => { house(m, M4.I(), 12, 8, 4.4, C.red, { lit, rows: 1, R: R0(61) }); m.box(M4.T(-4, 8, 0), 1.6, 2.4, 1.6, C.white); m.cyl(M4.T(-4, 9.2, 0), 1.2, 0.05, 1.6, 4, C.roof); m.sphere(M4.T(-4, 8.2, 0), 0.35, 8, 5, C.ochre); });
A['clinic'] = () => litParts((m, lit) => { house(m, M4.I(), 10, 8, 4, C.white, { lit, roof: C.grey, R: R0(71) }); m.box(M4.T(0, 3.3, 4.04), 1.4, 0.4, 0.04, C.red); m.box(M4.T(0, 3.3, 4.05), 0.4, 1.4, 0.04, C.red); });
A['church'] = () => litParts((m, lit) => { house(m, M4.I(), 8, 14, 5, C.white, { lit, chimney: false, roof: C.dark, R: R0(81) }); m.box(M4.T(0, 6, 7.5), 3, 12, 3, C.white); m.cyl(M4.T(0, 12, 7.5), 2.2, 0.02, 6, 4, C.dark); m.cyl(M4.T(0, 13.2, 7.5), 1.6, 0.02, 2.5, 4, C.snow); });
A['water-tower'] = m => { for (const [x, z] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) m.beam([x, 0, z], [x * 0.7, 10, z * 0.7], 0.25, 0.25, C.iron); m.cyl(M4.T(0, 10, 0), 2.8, 2.8, 4, 14, [0.55, 0.6, 0.62]); m.cyl(M4.T(0, 14, 0), 2.9, 0.1, 1.6, 14, C.snow); };
A['salt-shed'] = m => { m.lathe(M4.T(0, 0, 0), [[0, 0], [5, 0], [4.6, 2.5], [3, 4.5], [0, 5.6]], 12, [0.5, 0.5, 0.52]); m.lathe(M4.T(0, 0.12, 0), [[3.2, 4.5], [0, 5.72]], 12, C.snow); m.box(M4.T(0, 1.6, 4.7), 3, 3.2, 0.5, C.dark); m.cyl(M4.T(7, 0, 0), 2.2, 0.2, 2, 10, C.white); };
A['fuel-pump'] = m => { m.box(M4.T(0, 0.9, 0), 0.8, 1.8, 0.5, C.red); m.box(M4.T(0, 1.5, 0.26), 0.5, 0.4, 0.02, C.white); m.box(M4.T(0, 3.4, 0), 4, 0.3, 3, C.white); m.box(M4.T(0, 3.6, 0), 4, 0.12, 3, C.snow); for (const sx of [-1.8, 1.8]) m.cyl(M4.T(sx, 0, 0), 0.1, 0.1, 3.3, 6, C.white); };
A['plow-shed'] = m => { m.box(M4.T(0, 2.5, 0), 12, 5, 9, [0.42, 0.46, 0.4]); m.box(M4.T(0, 5.2, 0), 12.4, 0.4, 9.4, C.snow); for (const sx of [-3, 3]) m.box(M4.T(sx, 2, 4.52), 4.4, 4, 0.06, C.dark); };
A['snow-gauge'] = m => { m.box(M4.T(0, 1, 0), 0.1, 2, 0.1, C.white); for (let k = 0; k < 10; k++) m.box(M4.T(0, 0.2 * k, 0.06), 0.16, 0.03, 0.02, k % 5 ? C.dark : C.red); };

// ---------------------------------------------------------------- the story
A['buried-car'] = m => {
  const M = M4.RY(0.3);
  m.box(M4.chain(M, M4.T(0, 0.7, 0)), 1.9, 0.6, 4.8, C.teal, 0.02); m.sphere(M4.chain(M, M4.T(0, 1.15, 0.2), M4.S(0.85, 0.42, 1.25)), 1, 10, 6, C.teal);
  m.box(M4.chain(M, M4.T(0, 1.3, -0.65)), 1.5, 0.45, 0.05, C.glass); m.box(M4.chain(M, M4.T(0, 0.65, -2.42)), 1.7, 0.25, 0.1, C.chrome); m.box(M4.chain(M, M4.T(0, 0.65, 2.42)), 1.7, 0.2, 0.1, C.chrome);
  for (const [x, z] of [[-0.95, -1.5], [0.95, -1.5], [-0.95, 1.5], [0.95, 1.5]]) tyre(m, M4.chain(M, M4.T(x, 0.36, z)), 0.36, 0.22);
  m.sphere(M4.chain(M, M4.T(0, 1.62, 0.3), M4.S(0.7, 0.12, 1)), 1, 8, 3, C.snow);
};
A['weather-station'] = () => litParts((m, lit) => {
  house(m, M4.I(), 5, 4, 2.8, C.white, { lit, roof: C.red, chimney: true, R: R0(91) });
  m.box(M4.T(4.5, 1.6, 1), 1, 0.8, 0.8, C.white); for (let k = 0; k < 5; k++) m.box(M4.T(4.5, 1.3 + k * 0.15, 1.41), 1, 0.04, 0.02, C.grey); for (const [x, z] of [[4.1, 0.7], [4.9, 0.7], [4.1, 1.3], [4.9, 1.3]]) m.box(M4.T(x, 0.6, z), 0.06, 1.2, 0.06, C.white);
  m.cyl(M4.T(-3.5, 0, -1), 0.08, 0.05, 7, 6, C.grey); for (let k = 0; k < 3; k++) { const a = k / 3 * 6.283; m.beam([-3.5, 7, -1], [-3.5 + Math.cos(a) * 0.5, 7, -1 + Math.sin(a) * 0.5], 0.03, 0.03, C.grey); m.sphere(M4.T(-3.5 + Math.cos(a) * 0.55, 7, -1 + Math.sin(a) * 0.55), 0.1, 6, 4, C.grey); }
});
A['rotary-plow'] = m => {
  m.box(M4.T(0, 2.2, 1.5), 3.1, 3.2, 9, [0.12, 0.12, 0.13], 0.02); m.box(M4.T(0, 3.95, 1.5), 3.2, 0.3, 9.2, C.snow);
  m.box(M4.T(0, 2.4, -3.6), 3.4, 3.6, 1.4, C.red); m.cyl(M4.chain(M4.T(0, 2.4, -4.35), M4.RX(Math.PI / 2)), 1.6, 1.6, 0.3, 14, C.red);
  for (let k = 0; k < 8; k++) m.box(M4.chain(M4.T(0, 2.4, -4.55), M4.RZ(k * Math.PI / 8)), 3, 0.18, 0.08, C.dark);
  m.box(M4.T(0, 4.6, -3.2), 0.7, 1.4, 0.7, C.dark); for (const s of [-1, 1]) for (const z of [-2, 0.5, 3, 5]) m.cyl(M4.chain(M4.T(s * 1.3, 0.5, z), M4.RZ(Math.PI / 2)), 0.5, 0.5, 0.3, 10, C.iron);
  m.box(M4.T(1.6, 2.6, 4.5), 0.06, 0.8, 1.6, C.glass); m.box(M4.T(-1.6, 2.6, 4.5), 0.06, 0.8, 1.6, C.glass); m.box(M4.T(0, 2.9, 6.05), 1.6, 0.9, 0.05, C.white);
};
A['stone-ring'] = m => { for (let k = 0; k < 5; k++) { const a = k / 5 * 6.283 - Math.PI / 2; m.box(trs(Math.cos(a) * 5, 0.6, Math.sin(a) * 5, 0, -a, 0, 1), 1, 1.2, 0.7, [0.2, 0.22, 0.26], 0.08); } m.cyl(M4.T(0, 0.02, 0), 1.2, 1.2, 0.2, 10, [0.2, 0.22, 0.26]); };
A['ring-glow'] = m => { for (let k = 0; k < 5; k++) { const a = k / 5 * 6.283 - Math.PI / 2; m.box(trs(Math.cos(a) * 4.9, 0.7, Math.sin(a) * 4.9, 0, -a, 0, 1), 0.1, 0.9, 0.74, C.frost); } m.cyl(M4.T(0, 0.24, 0), 0.6, 0.6, 0.04, 10, C.frost); };
A['summit-engine'] = m => {
  m.cyl(M4.T(0, -1, 0), 9, 7.5, 5, 18, C.alien, 0.02);
  for (let k = 0; k < 5; k++) { const a = k / 5 * 6.283 - Math.PI / 2, x = Math.cos(a) * 8, z = Math.sin(a) * 8; m.beam([x, 0, z], [x * 0.35, 9, z * 0.35], 0.9, 0.9, C.alien); }
  m.cyl(M4.T(0, 4, 0), 3.2, 2.6, 1.6, 10, C.alien); m.box(M4.T(0, 1.4, 7.6), 2.2, 3, 0.6, [0.06, 0.07, 0.09]);
};
A['engine-glow'] = m => { for (let k = 0; k < 5; k++) { const a = k / 5 * 6.283 - Math.PI / 2; m.sphere(M4.T(Math.cos(a) * 2.8, 5.8, Math.sin(a) * 2.8), 0.4, 8, 5, C.frost); } m.cyl(M4.T(0, 5.6, 0), 2.4, 2.4, 0.1, 14, C.frost); m.box(M4.T(0, 1.4, 7.92), 1.6, 2.4, 0.04, C.frost); };
A['ida-cache'] = m => { m.cyl(M4.T(0, 0, 0), 0.09, 0.09, 0.38, 10, C.green); m.cyl(M4.T(0, 0.38, 0), 0.07, 0.07, 0.06, 10, C.steel); m.box(M4.T(0.35, 0.1, 0), 0.35, 0.2, 0.25, C.red); };

// ---------------------------------------------------------------- tools in hand (tiers 0-8)
function mitt(m, M) { m.box(M, 0.1, 0.07, 0.13, C.wool); m.box(M4.chain(M, M4.T(0, 0, 0.1)), 0.11, 0.08, 0.1, C.white); }
A['vm-sb-tool'] = (_m, p) => {
  const t = p.tool ?? 0, parts = [], add = (mb, o) => parts.push({ mb, ...o });
  const grip = M4.chain(M4.T(0.06, 0.035, 0), M4.RY(Math.PI / 2));
  if (t <= 2) { // snow shovel, wide pusher, steel scoop with an ice-chipping edge
    const m = new MB(), bw = t === 1 ? 0.62 : t === 2 ? 0.4 : 0.44, col = t === 0 ? C.blue : t === 1 ? C.orange : C.steel;
    mitt(m, grip); m.cyl(M4.chain(M4.T(0, 0, 0.1), M4.RX(-Math.PI / 2)), 0.017, 0.017, 1, 8, t === 2 ? C.wood : C.dark);
    m.box(M4.T(0, -0.01, -1.02), bw, 0.02, 0.36, col); m.box(M4.T(0, 0.07, -1.18), bw, 0.16, 0.02, col); for (const s of [-1, 1]) m.box(M4.T(s * bw / 2, 0.04, -1.02), 0.02, 0.1, 0.36, col);
    if (t === 2) m.box(M4.T(0, -0.02, -1.21), bw, 0.012, 0.04, C.chrome);
    add(m, { kind: 'held', M0: basis([-0.1, -0.25, -0.96], [0, 1, -0.3], [0.32, -0.3, -0.6]) });
  } else if (t === 3) { // walk-behind snowblower
    const m = new MB(); m.box(M4.T(0, -0.15, -0.9), 0.7, 0.45, 0.5, C.red, 0.03); m.cyl(M4.chain(M4.T(0, -0.2, -1.12), M4.RZ(Math.PI / 2), M4.T(0, -0.33, 0)), 0.2, 0.2, 0.66, 10, C.dark);
    m.cyl(M4.chain(M4.T(0.18, 0.05, -0.95), M4.RZ(-0.35)), 0.07, 0.07, 0.55, 8, C.red); m.box(M4.T(0.37, 0.56, -0.92), 0.14, 0.1, 0.2, C.red);
    for (const s of [-1, 1]) { m.beam([s * 0.28, -0.05, -0.7], [s * 0.26, 0.05, -0.1], 0.03, 0.03, C.dark); mitt(m, M4.chain(M4.T(s * 0.26, 0.06, -0.08), M4.RY(Math.PI / 2))); }
    m.beam([-0.26, 0.05, -0.1], [0.26, 0.05, -0.1], 0.03, 0.03, C.dark);
    add(m, { kind: 'shake', pos: [0, -0.42, -0.15], rot: [-0.3, 0, 0] });
  } else { // seats: ATV (4), pickup (5), grader (6), rotary truck (7), autonomous rotary (8)
    const col = t === 4 ? C.red : t === 5 ? C.blue : t === 6 ? C.yellow : t === 7 ? C.orange : C.white;
    const cab = new MB();
    if (t === 4) { cab.box(M4.T(0, -0.55, -0.6), 0.8, 0.3, 0.7, col, 0.03); cab.beam([-0.4, -0.25, -0.55], [0.4, -0.25, -0.55], 0.04, 0.04, C.dark); for (const s of [-1, 1]) mitt(cab, M4.chain(M4.T(s * 0.42, -0.24, -0.53), M4.RY(Math.PI / 2))); }
    else {
      for (const s of [-1, 1]) cab.beam([s * 0.95, -1, -0.65], [s * 0.85, 0.9, -0.7], 0.07, 0.07, C.dark);
      cab.beam([-0.95, 0.85, -0.7], [0.95, 0.85, -0.7], 0.08, 0.08, C.dark); cab.box(M4.T(0, -0.7, -0.75), 1.9, 0.3, 0.2, col);
      cab.cyl(M4.chain(M4.T(-0.35, -0.45, -0.5), M4.RX(-0.9)), 0.17, 0.17, 0.03, 12, C.dark);
      if (t === 8) for (const s of [-1, 1]) cab.box(M4.T(s * 0.5, -0.5, -0.66), 0.4, 0.24, 0.03, [0.08, 0.14, 0.18]);
      cab.box(M4.T(0, 0.88, -0.6), 1.9, 0.05, 0.4, C.snow);
    }
    add(cab, { kind: 'fixed', pos: [0, 0, 0], rot: [0, 0, 0] });
    if (t === 8) add(new MB().box(M4.T(-0.5, -0.5, -0.64), 0.34, 0.18, 0.01, [0.3, 0.8, 1]).box(M4.T(0.5, -0.5, -0.64), 0.34, 0.18, 0.01, [0.95, 0.7, 0.3]), { kind: 'fixed', pos: [0, 0, 0], rot: [0, 0, 0], mode: 3 });
    const blade = new MB(), sc = t === 4 ? 0.7 : t === 5 ? 1 : 1.3, by = t === 4 ? -1.05 : -1.5, bz = t === 4 ? -1.6 : -3.2;
    if (t <= 6) { blade.box(M4.T(0, 0.3, 0), 2.6 * sc * (t === 6 ? 1.4 : 1), 0.6 * sc, 0.1, t === 6 ? C.dark : C.yellow); blade.box(M4.T(0, 0, 0.05), 2.6 * sc * (t === 6 ? 1.4 : 1), 0.06, 0.16, C.steel); add(blade, { kind: 'fixed', pos: [0, by, bz], rot: [0, t === 6 ? 0.35 : 0, 0] }); if (t !== 4) add(new MB().box(M4.T(0, 0, 0), 1.9, 0.5, 2.2, col).box(M4.T(0, 0.27, 0), 1.9, 0.06, 2.2, C.snow), { kind: 'fixed', pos: [0, -1.4, -1.9], rot: [0.05, 0, 0] }); }
    else {
      add(new MB().box(M4.T(0, 0, 0), 2.4, 1.4, 1.4, col).box(M4.T(0, 0.72, 0), 2.4, 0.06, 1.4, C.snow), { kind: 'fixed', pos: [0, -1.75, -2.6], rot: [0, 0, 0] });
      const d = new MB(); for (let k = 0; k < 6; k++) d.box(M4.chain(M4.RX(k * Math.PI / 6)), 2.2, 0.08, 1.3, C.steel); d.cyl(M4.chain(M4.RZ(Math.PI / 2), M4.T(0, -1.15, 0)), 0.15, 0.15, 2.3, 8, C.dark);
      add(d, { kind: 'wheel', pos: [0, -1.55, -3.45] });
    }
  }
  return parts;
};

// ---------------------------------------------------------------- what you pull or drive (rides)
const load = (pos, r = 0.3, h = 0.2) => ({ mb: new MB().sphere(M4.chain(M4.S(1, h / r, 1)), r, 8, 4, C.snow), kind: 'load', pos });
A['carry-bucket'] = m => { m.lathe(M4.T(0.7, 0, 0.15), [[0, 0], [0.13, 0], [0.16, 0.3], [0.15, 0.3], [0.12, 0.02], [0, 0.02]], 10, C.red); return [{ mb: m }, load([0.7, 0.3, 0.15], 0.14, 0.08)]; };
A['carry-sled'] = m => { for (const s of [-1, 1]) m.beam([s * 0.3, 0.05, -0.4], [s * 0.3, 0.05, -1.5], 0.04, 0.04, C.dark); m.box(M4.T(0, 0.15, -0.95), 0.65, 0.05, 1.1, C.red); m.beam([0, 0.2, -0.4], [0.25, 0.7, 0.1], 0.02, 0.02, C.dark); return [{ mb: m }, load([0, 0.3, -0.95], 0.3, 0.15)]; };
A['carry-toboggan'] = m => { m.box(M4.T(0, 0.08, -1.3), 0.8, 0.06, 2.2, C.plank); m.cyl(M4.chain(M4.T(0, 0.3, -2.4), M4.RZ(Math.PI / 2), M4.T(0, -0.4, 0)), 0.25, 0.25, 0.8, 8, C.plank); for (const s of [-1, 1]) m.box(M4.T(s * 0.4, 0.25, -1.3), 0.04, 0.3, 2.2, C.wood); return [{ mb: m }, load([0, 0.35, -1.3], 0.45, 0.25)]; };
A['carry-atv-trailer'] = m => { m.box(M4.T(1.6, 0.7, -0.4), 1.4, 0.5, 2.2, [0.3, 0.32, 0.36]); for (const s of [-1, 1]) tyre(m, M4.T(1.6 + s * 0.8, 0.32, -0.4), 0.32, 0.22); return [{ mb: m }, load([1.6, 1.05, -0.4], 0.6, 0.35)]; };
A['carry-pickup-bed'] = m => { truck(m, M4.T(3.2, 0, 1.5), { col: C.blue }); return [{ mb: m }, load([3.2, 1.55, 3], 0.8, 0.4)]; };
A['carry-dump-truck'] = m => { truck(m, M4.T(4, 0, 2), { col: C.yellow, len: 8, wid: 2.6, cabH: 1.6, wheelR: 0.7 }); m.box(M4.T(4, 2.2, 4.4), 2.8, 1.4, 3.2, C.yellow); return [{ mb: m }, load([4, 3, 4.4], 1.2, 0.5)]; };
A['carry-hauler'] = m => { truck(m, M4.T(7, 0, 4), { col: C.white, len: 11, wid: 3.4, cabH: 1.8, wheelR: 1 }); m.box(M4.T(7, 2.9, 7.2), 3.6, 2, 4.6, [0.85, 0.86, 0.88]); return [{ mb: m }, load([7, 4, 7.2], 1.6, 0.6)]; };

// ---------------------------------------------------------------- crews and machines
A['agent-kid'] = m => { person(m, M4.I(), { coat: [0.3, 0.5, 0.75], hat: C.wool, pose: 1, small: 0.78 }); m.beam([0.25, 0.9, 0.2], [0.1, 0.05, 0.7], 0.03, 0.03, C.dark); m.box(M4.T(0.08, 0.06, 0.78), 0.38, 0.03, 0.28, C.blue); };
A['agent-plow-truck'] = m => { truck(m, M4.I(), { col: C.orange }); vBlade(m, M4.T(0, 0, -3), 3); };
A['agent-sander'] = m => { truck(m, M4.I(), { col: C.yellow, len: 6.5, wid: 2.4, cabH: 1.4, wheelR: 0.55, bed: false }); m.lathe(M4.T(0, 1.2, 1.4), [[0, 0], [0.4, 0], [1.2, 1.4], [0, 1.4]], 4, C.grey); m.cyl(M4.T(0, 0.5, 3.3), 0.4, 0.4, 0.15, 10, C.dark); };
A['agent-loader'] = m => { m.box(M4.T(0, 1.2, 0.5), 2.2, 1.2, 3.2, C.yellow); m.box(M4.T(0, 2.6, 0.9), 1.8, 1.6, 1.6, C.yellow); m.box(M4.T(0, 2.7, 0.08), 1.6, 1, 0.05, C.glass); m.box(M4.T(0, 3.45, 0.9), 1.9, 0.1, 1.7, C.snow); for (const [x, z] of [[-1.2, -0.6], [1.2, -0.6], [-1.2, 1.8], [1.2, 1.8]]) tyre(m, M4.T(x, 0.7, z), 0.7, 0.5); for (const s of [-1, 1]) m.beam([s * 0.9, 1.6, -0.6], [s * 0.9, 1.0, -2.2], 0.15, 0.2, C.yellow); m.box(M4.T(0, 0.7, -2.6), 2.6, 1, 0.8, C.dark); };
A['agent-ice-crew'] = m => { person(m, M4.I(), { coat: C.green, pose: 0.5 }); m.beam([0.3, 1.1, 0.3], [0.3, 0.1, 0.8], 0.04, 0.12, C.steel); m.box(M4.T(-0.8, 0.25, 0.4), 0.8, 0.5, 0.6, C.ice); };
A['agent-grader'] = m => { m.box(M4.T(0, 1.1, 1.5), 2.2, 1, 3, C.yellow); m.box(M4.T(0, 2.4, 1.6), 1.8, 1.6, 1.8, C.yellow); m.box(M4.T(0, 3.25, 1.6), 1.9, 0.1, 1.9, C.snow); m.beam([0, 1.1, 0], [0, 1.0, -4], 0.4, 0.4, C.yellow); m.box(trs(0, 0.5, -1.5, 0, 0.4, 0), 4.2, 0.7, 0.12, C.dark); for (const [x, z] of [[-1.1, 2.5], [1.1, 2.5], [-1.1, 1], [1.1, 1], [-1, -4], [1, -4]]) tyre(m, M4.T(x, 0.6, z), 0.6, 0.4); };
A['agent-rotary'] = m => { truck(m, M4.I(), { col: C.orange, len: 7, wid: 2.6, cabH: 1.6, wheelR: 0.75, bed: false }); m.box(M4.T(0, 1.4, -4.2), 3.2, 2.2, 1.4, C.orange); m.cyl(M4.chain(M4.T(0, 1.3, -4.95), M4.RX(Math.PI / 2)), 1, 1, 0.2, 12, C.dark); m.cyl(M4.chain(M4.T(1.1, 2.6, -4), M4.RZ(-0.5)), 0.35, 0.3, 2.2, 8, C.orange); };

// ---------------------------------------------------------------- lost and found
A['lost-mitten'] = m => { m.box(M4.T(0, 0.04, 0), 0.12, 0.06, 0.2, C.wool); m.box(M4.T(0.07, 0.04, -0.04), 0.05, 0.05, 0.08, C.wool); m.box(M4.T(0, 0.04, 0.12), 0.13, 0.07, 0.07, C.white); };
A['lost-keys'] = m => { m.ring(M4.chain(M4.RX(Math.PI / 2)), 0.04, 0.008, 10, C.chrome); m.box(M4.T(0.07, 0.01, 0), 0.08, 0.01, 0.025, C.chrome); m.box(M4.T(0.05, 0.01, 0.06), 0.06, 0.01, 0.025, [0.85, 0.7, 0.3]); };
A['dog-tag'] = m => { m.box(M4.T(0, 0.01, 0), 0.06, 0.01, 0.09, C.chrome); };
A['old-dime'] = m => { m.cyl(M4.I(), 0.03, 0.03, 0.006, 12, C.chrome); };
A['ski-pass'] = m => { m.box(M4.T(0, 0.005, 0), 0.08, 0.004, 0.12, C.orange); m.box(M4.T(0, 0.008, 0.02), 0.06, 0.003, 0.05, C.white); };
A['lunchbox'] = m => { m.box(M4.T(0, 0.1, 0), 0.3, 0.2, 0.15, C.red); m.box(M4.T(0, 0.22, 0), 0.14, 0.04, 0.03, C.dark); };
A['toy-sled'] = m => { for (const s of [-1, 1]) m.beam([s * 0.12, 0.02, -0.25], [s * 0.12, 0.02, 0.25], 0.02, 0.02, C.dark); m.box(M4.T(0, 0.06, 0), 0.3, 0.03, 0.45, C.red); };

export function register({ registries }) { for (const [id, fn] of Object.entries(A)) registries.assets.register(id, fn); }
