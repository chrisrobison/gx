// Orbital Janitor extension module: procedural models for the station and its modules, debris,
// layered salvage (parts tagged with the salvage layer they belong to, so they vanish as that
// layer is stripped), the Custodian, tool viewmodels, cockpit frames and drones.

import { M4, trs, tp, MB, basis } from '../../../engine/rendering/Geometry.js';
import { mulberry32 } from '../../../engine/core/Random.js';

const C = {
  white: [0.88, 0.89, 0.9], grey: [0.55, 0.57, 0.6], dark: [0.14, 0.15, 0.17], foil: [0.85, 0.66, 0.26], solar: [0.12, 0.2, 0.48],
  orange: [0.95, 0.5, 0.15], copper: [0.75, 0.42, 0.2], alien: [0.05, 0.055, 0.07], blue: [0.2, 0.45, 0.85], glove: [0.9, 0.9, 0.92], teal: [0.2, 0.8, 0.85],
};
const A = {};
const RY = M4.RY, RX = M4.RX, RZ = M4.RZ, T = M4.T, S = M4.S, ch = M4.chain;
// the five-dot ring: the same mark that the Custodian leaves on everything it touched
function glyph(m, M, r, col) {
  m.ring(ch(M, RX(Math.PI / 2)), r, r * 0.12, 20, col);
  for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + k / 5 * Math.PI * 2; m.box(ch(M, T(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, 0)), r * 0.2, r * 0.2, r * 0.06, col); }
  m.beam(tp(M, [-r, 0, 0]), tp(M, [r, 0, 0]), r * 0.1, r * 0.06, col);
}
function panelGrid(m, M, w, h, col) {
  m.box(M, w, h, 0.06, col, 0.1);
  for (let i = 1; i < 4; i++) m.box(ch(M, T(-w / 2 + i * w / 4, 0, 0.035)), 0.04, h, 0.02, [0.55, 0.6, 0.7]);
}

// ---------------------------------------------------------------- station
A['station-core'] = m => {
  m.cyl(T(0, -8, 0), 6, 6, 16, 16, C.white, 0.05);
  m.cyl(T(0, 8, 0), 6, 3, 3, 16, C.grey);
  m.cyl(T(0, -11, 0), 3, 6, 3, 16, C.grey);
  for (let k = 0; k < 24; k++) { const a = k / 24 * 6.283, b = (k + 1) / 24 * 6.283; m.beam([Math.cos(a) * 15, 0, Math.sin(a) * 15], [Math.cos(b) * 15, 0, Math.sin(b) * 15], 3.2, 3.2, k % 6 === 0 ? C.orange : C.white, 0.04); }
  for (let k = 0; k < 4; k++) { const a = k / 4 * 6.283 + 0.4; m.beam([Math.cos(a) * 6, 0, Math.sin(a) * 6], [Math.cos(a) * 13.5, 0, Math.sin(a) * 13.5], 1.2, 1.2, C.grey); }
  m.cyl(ch(T(0, -4, 6), RX(Math.PI / 2)), 2.6, 2.6, 18, 12, C.white, 0.05);
  m.cyl(ch(T(0, -4, 23), RX(Math.PI / 2)), 3.2, 3.2, 1, 12, C.dark);
  m.box(T(0, -4, 24.2), 4.5, 4.5, 0.3, C.orange);
  m.cyl(T(0, 11, 0), 0.25, 0.15, 14, 6, C.grey); m.sphere(T(0, 25, 0), 0.6, 8, 5, C.white);
  for (const sx of [-1, 1]) m.cyl(ch(T(sx * 5, 3, 0), RZ(sx * Math.PI / 2)), 2, 2, 9, 12, C.white, 0.05);
};
A['station-lights'] = m => { for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; m.box(T(Math.cos(a) * 3.4, -4 + Math.sin(a) * 3.4, 24.45), 0.35, 0.35, 0.1, [0.2, 0.5, 0.6]); } for (let k = 0; k < 12; k++) { const a = k / 12 * 6.283; m.box(T(Math.cos(a) * 15, 1.7, Math.sin(a) * 15), 0.4, 0.2, 0.4, [0.2, 0.5, 0.6]); } };
A['mod-separator'] = m => { m.box(T(17, 6, 0), 6, 5, 5, C.white, 0.05); for (let k = 0; k < 3; k++) m.cyl(ch(T(20.2, 4.4 + k * 1.6, 0), RZ(Math.PI / 2)), 0.7, 0.7, 1.2, 10, C.copper); m.beam([12, 3, 0], [14, 5, 0], 1, 1, C.grey); };
A['mod-recycler'] = m => { m.cyl(ch(T(-14, 6, 0), RZ(Math.PI / 2)), 3.2, 3.2, 8, 14, C.grey, 0.05); m.cyl(ch(T(-22.5, 6, 0), RZ(Math.PI / 2)), 1.5, 3.2, 0.6, 14, C.orange); };
A['mod-refinery'] = m => { m.cyl(T(0, 11, -6), 2.4, 2, 10, 12, C.grey, 0.05); m.cyl(T(0, 21, -6), 2.6, 2.6, 0.8, 12, C.orange); m.beam([0, 9, -2], [0, 12, -4.5], 1.2, 1.2, C.grey); };
A['mod-fab'] = m => { m.box(T(0, -4, -20), 10, 7, 16, C.white, 0.05); for (let k = 0; k < 4; k++) m.box(T(5.05, -2.5, -26 + k * 4), 0.1, 1.2, 2.5, [0.2, 0.45, 0.6]); m.beam([0, -4, -6], [0, -4, -12], 2.4, 2.4, C.grey); };
A['mod-advfab'] = m => { m.box(T(0, 1.2, -20), 4, 3, 4, [0.15, 0.5, 0.55]); glyph(m, T(0, 1.2, -17.95), 1.2, [0.4, 1, 1]); };
A['mod-sorter'] = m => { for (const sx of [-1, 1]) { m.beam([sx * 3, -4, 14], [sx * 6, -1, 19], 0.6, 0.6, C.orange); m.beam([sx * 6, -1, 19], [sx * 4, -3, 23], 0.5, 0.5, C.orange); m.box(T(sx * 4, -3.4, 23.4), 1.2, 0.5, 0.9, C.dark); } };
A['mod-complex'] = m => { for (let k = 0; k < 32; k++) { const a = k / 32 * 6.283, b = (k + 1) / 32 * 6.283; m.beam([Math.cos(a) * 26, -9, Math.sin(a) * 26], [Math.cos(b) * 26, -9, Math.sin(b) * 26], 2.4, 3.6, k % 4 === 0 ? C.orange : C.grey, 0.05); } for (let k = 0; k < 4; k++) { const a = k / 4 * 6.283; m.beam([Math.cos(a) * 15, 0, Math.sin(a) * 15], [Math.cos(a) * 26, -9, Math.sin(a) * 26], 0.8, 0.8, C.grey); } };
A['mod-hangar'] = m => { m.box(T(0, -16, 4), 14, 5, 10, C.white, 0.05); m.box(T(0, -16, 9.1), 10, 3.6, 0.2, C.dark); m.beam([0, -11, 0], [0, -13.5, 2], 2, 2, C.grey); };
A['mod-network'] = m => { m.cyl(T(0, 25.5, 0), 0.12, 0.12, 8, 6, C.grey); for (let k = 0; k < 3; k++) m.ring(ch(T(0, 27 + k * 2, 0)), 2.5 - k * 0.6, 0.12, 16, [0.4, 0.8, 1]); };
const wing = (side, y, ang) => m => { const M = ch(T(0, y, 0), RY(ang)); m.beam(tp(M, [side * 6, 0, 0]), tp(M, [side * 12, 0, 0]), 0.5, 0.5, C.grey); for (let k = 0; k < 4; k++) panelGrid(m, ch(M, T(side * (14 + k * 5.2), 0, 0), RX(-Math.PI / 2 + 0.25)), 5, 6, C.solar); };
A['solar-wing-1'] = wing(1, 3, 0); A['solar-wing-2'] = wing(-1, 3, 0); A['solar-wing-3'] = wing(1, -1, Math.PI / 2); A['solar-wing-4'] = wing(-1, -1, Math.PI / 2);
const bay = (a) => m => { const x = Math.cos(a) * 15, z = Math.sin(a) * 15; m.cyl(ch(T(x, -2.5, z), RY(-a)), 2.4, 2.4, 5, 12, C.white, 0.05); m.box(T(x * 1.2, -0.5, z * 1.2), 3, 2, 3, C.orange); };
A['bay-1'] = bay(0.8); A['bay-2'] = bay(2.4); A['bay-3'] = bay(4.0);
A['custodian-wake'] = m => { m.ring(RX(0.15), 190, 6, 64, [0.3, 0.9, 1]); };

// ---------------------------------------------------------------- debris
A['debris-bolt'] = m => { m.cyl(T(0, -0.4, 0), 0.12, 0.12, 0.8, 6, C.grey); m.cyl(T(0, 0.3, 0), 0.25, 0.25, 0.18, 6, C.grey); };
A['debris-panel'] = m => { m.box(ch(RZ(0.2)), 1.6, 0.06, 1.1, C.foil, 0.2); m.box(ch(T(0.9, 0.18, 0), RZ(0.7)), 0.6, 0.06, 1.1, C.foil, 0.2); };
A['debris-tank'] = m => { m.sphere(I(), 0.6, 10, 6, C.white, 0.08); m.cyl(T(0, 0.55, 0), 0.12, 0.08, 0.35, 6, C.grey); };
A['debris-strut'] = m => { m.beam([-1.2, 0, 0], [1.2, 0.2, 0], 0.18, 0.18, C.grey); m.beam([-1.2, 0, 0], [-1.1, 0.7, 0.3], 0.12, 0.12, C.grey); };
A['debris-box'] = m => { m.box(I(), 0.8, 0.5, 0.6, C.dark, 0.1); m.beam([0.4, 0, 0], [0.9, 0.3, 0.2], 0.05, 0.05, C.copper); m.box(T(0, 0.26, 0), 0.5, 0.03, 0.4, [0.1, 0.4, 0.2]); };
A['debris-shard'] = m => { m.box(ch(RX(0.6), RZ(0.3)), 0.7, 0.05, 0.45, [0.68, 0.7, 0.74], 0.3); m.box(ch(T(0.3, 0.1, 0), RY(1)), 0.25, 0.25, 0.25, [0.5, 0.52, 0.56]); };
A['cluster'] = A['debris-shard'];
function I() { return M4.I(); }

// ---------------------------------------------------------------- layered salvage
// part.layer = index into the entity's layers; a part disappears once that layer is empty
const parts = (...list) => list.filter(p => p.mb.count);
function satellite(dish, big = 1) {
  return () => {
    const body = new MB(), elec = new MB(), pan = new MB();
    body.box(I(), 2.2 * big, 2.2 * big, 2.6 * big, C.foil, 0.15); body.box(T(0, 0, 1.35 * big), 2, 2, 0.1, C.grey);
    elec.box(T(0, 1.4 * big, 0), 1, 0.6, 1, C.dark); elec.cyl(T(0.6, 1.1 * big, 0.6), 0.05, 0.05, 1.6, 6, C.grey); elec.box(T(-0.7, -1.3 * big, 0.4), 0.8, 0.5, 0.8, C.grey);
    if (dish) elec.lathe(ch(T(0, 1.8 * big, -0.2), RX(-0.4)), [[0, 0], [0.8 * big, 0.25 * big], [1.5 * big, 0.7 * big]], 14, C.white);
    for (const sx of [-1, 1]) { pan.beam([sx * 1.1 * big, 0, 0], [sx * 2 * big, 0, 0], 0.15, 0.15, C.grey); for (let k = 0; k < 3; k++) panelGrid(pan, ch(T(sx * (3.2 + k * 2.4) * big, 0, 0), RX(-Math.PI / 2)), 2.3 * big, 1.8 * big, C.solar); }
    return parts({ mb: pan, layer: 0 }, { mb: elec, layer: 1 }, { mb: body, layer: 2 });
  };
}
A['satellite-box'] = satellite(false); A['satellite-dish'] = satellite(true); A['satellite-halcyon'] = satellite(true, 1.25);
function rocket(withGlyph) {
  return () => {
    const paint = new MB(), hull = new MB(), eng = new MB();
    paint.cyl(T(0, -7, 0), 2.12, 2.12, 14, 16, C.white, 0.05); paint.cyl(T(0, 7, 0), 2.12, 1.4, 1.2, 16, C.white);
    for (let k = 0; k < 3; k++) paint.cyl(T(0, -5 + k * 4, 0), 2.14, 2.14, 0.5, 16, [0.15, 0.15, 0.17], 0, false);
    hull.cyl(T(0, -7, 0), 2, 2, 14, 16, [0.48, 0.5, 0.54], 0.08); hull.cyl(T(0, 7, 0), 2, 1.3, 1.1, 16, [0.48, 0.5, 0.54]);
    if (withGlyph) glyph(hull, ch(T(0, 0, 2.03)), 1.1, [0.2, 0.75, 0.8]);
    eng.lathe(T(0, -9.5, 0), [[0.6, 2.5], [1.0, 1.2], [1.7, 0]], 14, C.dark); for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283; eng.beam([Math.cos(a) * 1.9, -6.8, Math.sin(a) * 1.9], [Math.cos(a) * 0.8, -7.4, Math.sin(a) * 0.8], 0.12, 0.12, C.copper); }
    return parts({ mb: paint, layer: 0 }, { mb: eng, layer: 1 }, { mb: hull, layer: 2 });
  };
}
A['rocket-stage'] = rocket(false); A['rocket-stage-glyph'] = rocket(true);
function solarArray(withGlyph) {
  return () => {
    const pan = new MB(), truss = new MB();
    truss.beam([-14, 0, 0], [14, 0, 0], 0.5, 0.5, C.grey); for (let k = -6; k <= 6; k++) truss.beam([k * 2.2, -0.3, 0], [k * 2.2 + 1.1, 0.3, 0], 0.15, 0.15, C.grey);
    if (withGlyph) glyph(truss, ch(T(0, 0, 0.3)), 0.9, [0.2, 0.75, 0.8]);
    for (let k = -3; k <= 3; k++) for (const sz of [-1, 1]) panelGrid(pan, ch(T(k * 3.8, 0, sz * 2.4), RX(-Math.PI / 2)), 3.6, 4.2, C.solar);
    return parts({ mb: pan, layer: 0 }, { mb: truss, layer: 1 });
  };
}
A['solar-array'] = solarArray(false); A['solar-array-glyph'] = solarArray(true);
A['station-module'] = () => {
  const skin = new MB(), elec = new MB(), frame = new MB();
  skin.cyl(ch(T(0, 0, -9), RX(Math.PI / 2)), 4.2, 4.2, 18, 14, C.white, 0.06); for (let k = 0; k < 5; k++) skin.box(T(4.25, 1, -6 + k * 3), 0.1, 0.8, 1.2, [0.2, 0.35, 0.5]);
  elec.box(T(0, 0, 0), 4, 4, 14, C.dark, 0.1); for (let k = 0; k < 6; k++) elec.beam([-1.5, 1.5, -6 + k * 2.4], [1.5, -1.5, -5 + k * 2.4], 0.1, 0.1, C.copper);
  frame.cyl(ch(T(0, 0, -9.5), RX(Math.PI / 2)), 4.5, 4.5, 0.6, 14, C.grey); frame.cyl(ch(T(0, 0, 8.9), RX(Math.PI / 2)), 4.5, 4.5, 0.6, 14, C.grey);
  for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283; frame.beam([Math.cos(a) * 4, Math.sin(a) * 4, -9], [Math.cos(a) * 4, Math.sin(a) * 4, 9], 0.35, 0.35, C.grey); }
  return parts({ mb: skin, layer: 0 }, { mb: elec, layer: 1 }, { mb: frame, layer: 2 });
};
A['lander'] = () => {
  const shell = new MB(), elec = new MB(), frame = new MB();
  shell.lathe(T(0, 0, 0), [[0, 6], [1.8, 5], [3.4, 2], [3.6, 0]], 14, C.white, 0.06); shell.box(T(0, 3, 2.9), 1.2, 1.6, 0.2, [0.2, 0.3, 0.45]);
  elec.box(T(0, 1.5, 0), 3.2, 2.6, 3.2, C.dark); elec.cyl(T(0, 6, 0), 0.08, 0.08, 3, 6, C.grey);
  frame.cyl(T(0, -2.2, 0), 4.2, 4, 2.2, 8, C.foil, 0.15);
  for (let k = 0; k < 4; k++) { const a = k / 4 * 6.283 + 0.78; frame.beam([Math.cos(a) * 3.5, -1, Math.sin(a) * 3.5], [Math.cos(a) * 6, -4.5, Math.sin(a) * 6], 0.25, 0.25, C.grey); frame.cyl(T(Math.cos(a) * 6, -4.7, Math.sin(a) * 6), 0.8, 0.8, 0.2, 8, C.grey); }
  return parts({ mb: shell, layer: 0 }, { mb: elec, layer: 1 }, { mb: frame, layer: 2 });
};

// ---------------------------------------------------------------- the Custodian
function custodianBody(m, glow) {
  const R = mulberry32(66), ring = 160, tube = 13, segs = 30;
  for (let k = 0; k < segs; k++) {
    if (k === 7 || k === 8 || k === 19) continue; // broken segments
    const a = k / segs * Math.PI * 2, b = (k + 0.86) / segs * Math.PI * 2, wob = (R() - 0.5) * 6;
    const p = [Math.cos(a) * ring, wob, Math.sin(a) * ring], q = [Math.cos(b) * ring, wob * 0.6, Math.sin(b) * ring];
    if (!glow) { m.beam(p, q, tube * 2, tube * 1.6, C.alien, 0.25); m.beam([p[0] * 1.02, p[1] + tube * 0.9, p[2] * 1.02], [q[0] * 1.02, q[1] + tube * 0.9, q[2] * 1.02], tube * 1.2, 2, [0.08, 0.085, 0.1]); }
    else { m.beam([p[0] * 1.075, p[1], p[2] * 1.075], [q[0] * 1.075, q[1], q[2] * 1.075], 0.8, 0.8, [0.2, 0.6, 0.7]); if (k % 3 === 0) glyph(m, ch(T((p[0] + q[0]) / 2 * 1.085, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2 * 1.085), RY(-(a + b) / 2 + Math.PI / 2)), 5, [0.3, 0.8, 0.9]); }
  }
  if (!glow) {
    m.sphere(I(), 28, 14, 10, C.alien, 0.15);
    for (let k = 0; k < 3; k++) { const a = k / 3 * 6.283 + 0.3; m.beam([Math.cos(a) * 26, 0, Math.sin(a) * 26], [Math.cos(a) * 150, 0, Math.sin(a) * 150], 6, 4, C.alien, 0.2); }
    for (const o of [[150, 10, 0], [-80, 70, 95], [-20, -75, -130]]) m.box(trs(o[0], o[1], o[2], Math.atan2(o[0], o[2])), 22, 18, 22, [0.07, 0.075, 0.09], 0.2);
  } else {
    m.ring(I(), 30, 0.8, 40, [0.25, 0.7, 0.8]); m.ring(RX(Math.PI / 2), 30, 0.8, 40, [0.25, 0.7, 0.8]);
    for (const o of [[150, 10, 0], [-80, 70, 95], [-20, -75, -130]]) glyph(m, ch(T(o[0], o[1], o[2]), RY(Math.atan2(o[0], o[2])), T(0, 0, 11.2)), 6, [0.3, 0.8, 0.9]);
  }
}
A['custodian'] = m => custodianBody(m, false);
A['custodian-glow'] = m => custodianBody(m, true);
A['artifact-alloy'] = m => { m.sphere(trs(0, 0, 0, 0.4, 0.3, 0, 1, 0.5, 0.8), 0.5, 7, 5, [0.1, 0.1, 0.12], 0.3); glyph(m, T(0, 0, 0.42), 0.25, [0.3, 0.8, 0.9]); };
A['artifact-transponder'] = m => { m.cyl(ch(RX(Math.PI / 2)), 0.6, 0.6, 0.15, 18, [0.08, 0.08, 0.1]); glyph(m, T(0, 0, 0.16), 0.4, [0.3, 0.85, 0.95]); };
A['artifact-component'] = m => { m.box(I(), 1.4, 0.9, 0.6, [0.1, 0.1, 0.12]); for (let k = 0; k < 5; k++) m.beam([-0.6 + k * 0.3, -0.4, 0.31], [-0.45 + k * 0.3, 0.4, 0.31], 0.06, 0.04, [0.3, 0.8, 0.9]); };

// ---------------------------------------------------------------- first-person equipment
function glove(m, M0) {
  const M = ch(M0, S(0.7, 0.7, 0.7));
  m.box(ch(M, T(0, 0, -0.048)), 0.095, 0.04, 0.1, C.glove);
  for (let k = 0; k < 4; k++) { const B = ch(M, T(-0.033 + k * 0.022, 0, -0.098), RX(-1.3)); m.box(ch(B, T(0, 0, -0.025)), 0.022, 0.026, 0.05, C.glove); }
  m.box(ch(M, T(0, 0.004, 0.02)), 0.1, 0.06, 0.06, [0.75, 0.76, 0.8]);
}
const grip = ch(T(0.06, 0.035, 0), RY(Math.PI / 2));
A['vm-grabber'] = (_m, p) => {
  const ti = p.tool ?? 0, out = [];
  if (ti <= 1) {
    const m = new MB(), L = ti === 0 ? 0.7 : 1.1; glove(m, grip);
    m.cyl(ch(T(0, 0, 0.1), RX(-Math.PI / 2)), 0.016, 0.014, L, 8, C.grey); if (ti === 1) m.cyl(ch(T(0, 0, -0.3), RX(-Math.PI / 2)), 0.022, 0.022, 0.05, 8, C.orange);
    for (let k = 0; k < 3; k++) { const a = k / 3 * 6.283; m.beam([0, 0, -L + 0.1], [Math.cos(a) * 0.05, Math.sin(a) * 0.05, -L - 0.03], 0.012, 0.012, C.dark); m.beam([Math.cos(a) * 0.05, Math.sin(a) * 0.05, -L - 0.03], [Math.cos(a) * 0.02, Math.sin(a) * 0.02, -L - 0.09], 0.012, 0.012, C.dark); }
    out.push({ mb: m, kind: 'held', M0: basis([-0.2, 0.17, -0.96], [0.2, 0.4, 1], [0.36, -0.36, -0.7]) });
  } else if (ti <= 3) {
    const m = new MB(); glove(m, grip);
    m.box(T(0, -0.02, -0.12), 0.08, 0.07, 0.24, ti === 2 ? C.orange : C.grey);
    if (ti === 2) m.ring(ch(T(0, -0.02, -0.26), RX(Math.PI / 2)), 0.07, 0.02, 14, C.dark);
    else for (const sx of [-1, 1]) m.box(ch(T(sx * 0.07, -0.02, -0.26), RY(sx * 0.3)), 0.01, 0.12, 0.16, [0.2, 0.5, 0.6]);
    out.push({ mb: m, kind: 'held', M0: basis([-0.25, 0.12, -1], [0, 1, 0.2], [0.3, -0.3, -0.62]) });
    out.push({ mb: new MB().ring(I(), 0.05, 0.008, 12, [0.4, 0.9, 1]), kind: 'ring', pos: [0.24, -0.25, -0.95], emis: [0.3, 0.7, 0.9] });
  } else if (ti <= 5) {
    const m = new MB(); glove(m, grip);
    m.box(T(0, -0.02, -0.1), 0.07, 0.09, 0.26, ti === 4 ? C.dark : C.white); m.cyl(ch(T(0, -0.01, -0.23), RX(-Math.PI / 2)), 0.03, 0.02, 0.08, 10, C.grey);
    out.push({ mb: m, kind: 'held', M0: basis([-0.22, 0.08, -1], [0, 1, 0.2], [0.28, -0.28, -0.6]) });
    if (ti === 4) out.push({ mb: new MB().beam([0, 0, 0], [0, 0, -4], 0.01, 0.01, [1, 0.2, 0.1]), kind: 'beam', pos: [0.23, -0.25, -0.9], emis: [2, 0.3, 0.2], mode: 3 });
    else out.push({ mb: new MB().cyl(ch(RX(-Math.PI / 2)), 0.03, 1.2, 6, 16, [0.5, 0.8, 1]), kind: 'beam', pos: [0.23, -0.25, -0.9], emis: [0.3, 0.6, 0.9], alpha: 0.18, mode: 3 });
  } else if (ti === 6) {
    const m = new MB(); m.box(T(0.55, -0.42, -0.55), 0.25, 0.18, 0.5, C.grey); m.cyl(ch(T(0.5, -0.35, -0.82), RX(-Math.PI / 2)), 0.09, 0.12, 0.1, 12, C.dark);
    out.push({ mb: m, kind: 'fixed', pos: [0, 0, 0], rot: [0, 0, 0] });
    out.push({ mb: new MB().ring(I(), 0.16, 0.012, 24, [0.5, 0.8, 1]), kind: 'ring', pos: [0.42, -0.3, -0.95], emis: [0.4, 0.8, 1.1] });
    out.push({ mb: new MB().sphere(I(), 0.05, 10, 6, [0.4, 0.7, 1]), kind: 'orb', pos: [0.42, -0.3, -0.95], emis: [0.4, 0.8, 1.1] });
  } else {
    const sw = new MB(); for (let k = 0; k < 7; k++) { const a = k / 7 * 6.283; sw.box(trs(Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3, a), 0.05, 0.02, 0.07, [0.85, 0.85, 0.9]); }
    out.push({ mb: sw, kind: 'ring', pos: [0.2, -0.25, -0.9], emis: [0.4, 0.7, 1] });
    out.push({ mb: new MB().sphere(I(), 0.025, 8, 5, [0.4, 0.8, 1]), kind: 'orb', pos: [0.2, -0.25, -0.9], emis: [0.5, 0.9, 1.2] });
  }
  return out;
};
// cockpit frames are drawn locked to the camera
A.helmet = m => {
  const c = [0.85, 0.86, 0.9];
  m.beam([-0.9, 0.52, -0.6], [0.9, 0.52, -0.6], 0.14, 0.08, c); m.beam([-0.95, -0.5, -0.6], [0.95, -0.5, -0.6], 0.12, 0.08, c);
  for (const sx of [-1, 1]) m.beam([sx * 0.96, 0.55, -0.6], [sx * 0.98, -0.55, -0.6], 0.1, 0.08, c);
};
A['cockpit-pmv'] = m => { for (const sx of [-1, 1]) { m.beam([sx * 0.6, -0.55, -0.2], [sx * 0.55, -0.48, -1.2], 0.05, 0.05, C.grey); m.box(T(sx * 0.7, -0.6, -0.6), 0.2, 0.15, 0.3, C.orange); } m.beam([-0.55, -0.46, -1.15], [0.55, -0.46, -1.15], 0.04, 0.04, C.grey); };
A['cockpit-shuttle'] = m => { const c = [0.75, 0.77, 0.8]; for (const sx of [-1, 1]) m.beam([sx * 0.62, 0.42, -0.62], [sx * 0.8, -0.4, -0.6], 0.07, 0.05, c); m.beam([-0.75, 0.43, -0.6], [0.75, 0.43, -0.6], 0.1, 0.05, c); m.box(T(0, -0.52, -0.62), 1.7, 0.22, 0.25, C.dark); for (let k = 0; k < 3; k++) m.box(T(-0.3 + k * 0.3, -0.42, -0.5), 0.18, 0.1, 0.02, [0.15, 0.45, 0.55]); };
A['cockpit-tug'] = m => { for (const sx of [-1, 1]) m.beam([sx * 0.55, 0.42, -0.6], [sx * 0.85, -0.42, -0.6], 0.1, 0.06, C.orange); m.beam([-0.7, 0.44, -0.6], [0.7, 0.44, -0.6], 0.12, 0.06, C.orange); m.box(T(0, -0.53, -0.6), 1.8, 0.24, 0.3, C.dark); };
A['cockpit-ship'] = m => { const c = [0.3, 0.33, 0.38]; m.beam([-1, 0.45, -0.7], [1, 0.45, -0.7], 0.08, 0.05, c); m.beam([0, 0.45, -0.7], [0, 0.32, -0.75], 0.03, 0.03, c); m.box(T(0, -0.52, -0.65), 2, 0.25, 0.4, [0.12, 0.13, 0.16]); for (let k = 0; k < 5; k++) m.box(T(-0.6 + k * 0.3, -0.41, -0.55), 0.2, 0.08, 0.02, [0.15, 0.45, 0.55]); };

// ---------------------------------------------------------------- drones and ships
A['agent-collector'] = m => { m.sphere(S(1, 0.7, 1), 0.7, 10, 6, C.white, 0.05); m.ring(T(0, 0, 0), 1.1, 0.1, 14, C.orange); for (const sx of [-1, 1]) m.beam([sx * 0.5, -0.2, -0.4], [sx * 0.6, -0.6, -1.1], 0.08, 0.08, C.grey); m.box(T(0, 0.1, -0.68), 0.3, 0.15, 0.05, [0.3, 0.7, 0.8]); };
A['agent-cargo'] = m => { m.box(I(), 2.2, 1.6, 3.2, C.white, 0.05); m.box(T(0, 0, -1.8), 1.4, 1.2, 0.5, C.orange); for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.cyl(ch(T(sx * 1.3, 0, sz * 1.2), RZ(Math.PI / 2)), 0.35, 0.25, 0.5, 8, C.grey); };
A['agent-tug'] = m => { m.box(I(), 3, 2.4, 6, C.orange, 0.05); m.box(T(0, 1.5, -1.5), 2, 1, 2, C.white); m.beam([1.2, 0, -3], [2.2, -1, -6], 0.3, 0.3, C.grey); m.cyl(ch(T(2.2, -1, -6), RX(-Math.PI / 2)), 0.25, 0.15, 0.6, 8, C.dark); for (const sx of [-1, 1]) m.cyl(ch(T(sx * 1, 0, 3.2), RX(Math.PI / 2)), 0.6, 0.8, 1, 10, C.dark); };
A['agent-barge'] = m => { m.box(I(), 5, 3, 14, C.grey, 0.06); m.box(T(0, 2.4, 5), 3, 2, 3, C.white); for (let k = 0; k < 3; k++) m.cyl(T(0, 1.5, -4 + k * 3), 1.1, 1.1, 1.5, 10, C.orange); m.cyl(ch(T(0, 0, 7.2), RX(Math.PI / 2)), 1.2, 1.6, 1.2, 12, C.dark); };
A['agent-reclaimer'] = m => { m.ring(I(), 9, 1.2, 28, C.white); m.ring(I(), 6, 0.6, 20, C.orange); m.sphere(I(), 2.5, 12, 8, C.grey); for (let k = 0; k < 4; k++) { const a = k / 4 * 6.283; m.beam([Math.cos(a) * 2.4, 0, Math.sin(a) * 2.4], [Math.cos(a) * 8.6, 0, Math.sin(a) * 8.6], 0.5, 0.5, C.grey); } };
A['agent-custodian'] = m => { m.sphere(S(1, 0.5, 1.6), 2, 10, 6, C.alien, 0.2); glyph(m, ch(T(0, 1.05, 0), RX(-Math.PI / 2)), 1.1, [0.3, 0.85, 0.95]); m.ring(I(), 3.2, 0.2, 20, [0.25, 0.7, 0.8]); };

export function register(api) {
  for (const [id, fn] of Object.entries(A)) api.registries.assets.register(id, fn);
}
