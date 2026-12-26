// Procedural models for Fathomless: boats, the wreck, plants, coral and fish. Presentation
// only: registries.assets is never touched by the simulation.

import { M4 } from '../../../engine/rendering/Geometry.js';

const { T, RX, RY, RZ, S, chain } = M4;
const PI = Math.PI;

// a hull lofted through stations [z, half beam, keel y, sheer y]
function hull(mb, m, stations, outer, inner) {
  const ring = ([z, b, keel, sheer]) => [[-b, sheer, z], [-b * 0.92, (sheer + keel) / 2 - 0.1, z], [-b * 0.55, keel + 0.12, z], [0, keel, z], [b * 0.55, keel + 0.12, z], [b * 0.92, (sheer + keel) / 2 - 0.1, z], [b, sheer, z]];
  const at = p => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
  for (let i = 0; i + 1 < stations.length; i++) {
    const a = ring(stations[i]).map(at), b = ring(stations[i + 1]).map(at);
    for (let k = 0; k < 6; k++) mb.quad(a[k], b[k], b[k + 1], a[k + 1], mb.jit(k < 2 || k > 3 ? outer : inner, 0.08));
  }
  const end = ring(stations[stations.length - 1]).map(at);
  for (let k = 1; k < 6; k++) mb.tri(end[0], end[k], end[k + 1], outer);
}

function boat(mb) {
  const white = [0.86, 0.85, 0.8], red = [0.55, 0.14, 0.09], wood = [0.55, 0.38, 0.22], trim = [0.14, 0.24, 0.34], steel = [0.55, 0.57, 0.6], dark = [0.12, 0.13, 0.15];
  const I = M4.I();
  hull(mb, I, [[-5.9, 0.02, 0.1, 1.45], [-4.8, 0.95, -0.35, 1.3], [-3, 1.75, -0.6, 1.1], [0, 2.0, -0.65, 1.02], [3, 1.95, -0.55, 1.02], [5.4, 1.75, -0.4, 1.05]], white, red);
  // deck planks
  for (let i = -5; i <= 5; i++) mb.box(T(0, 0.71, i), i < -4 ? 1.6 : i < -3 ? 2.8 : 3.6, 0.08, 0.98, wood, 0.18);
  // gunwale rails
  for (const s of [-1, 1]) {
    for (let z = -3; z <= 5; z += 1.6) mb.box(T(s * 1.88, 1.25, z), 0.06, 0.5, 0.06, steel);
    mb.beam([s * 1.88, 1.5, -3], [s * 1.88, 1.5, 5.3], 0.07, 0.07, trim);
    mb.beam([s * 0.05, 1.7, -5.9], [s * 1.88, 1.5, -3], 0.07, 0.07, trim);
  }
  // forward cabin, low so the helm can see over it
  mb.box(T(0, 1.15, -3.3), 2.0, 0.8, 1.8, white, 0.05);
  mb.box(T(0, 1.6, -3.3), 2.15, 0.1, 1.95, trim);
  for (const s of [-1, 1]) mb.box(T(s * 1.01, 1.25, -3.3), 0.02, 0.26, 1.2, dark);
  // helm console and wheel
  mb.box(T(0, 1.22, -1.75), 1.1, 0.95, 0.45, white, 0.05);
  mb.box(chain(T(0, 1.74, -1.7), RX(0.5)), 0.9, 0.06, 0.4, dark);
  mb.ring(chain(T(0, 1.55, -1.42), RX(PI / 2)), 0.26, 0.04, 12, wood);
  // canopy on four posts, well above eye height
  for (const s of [-1, 1]) for (const z of [-2.0, 0.6]) mb.box(T(s * 1.25, 2.15, z), 0.08, 2.85, 0.08, steel);
  mb.box(T(0, 3.6, -0.7), 2.9, 0.1, 3.0, trim, 0.05);
  mb.cyl(T(0, 3.6, -1.6), 0.05, 0.03, 1.8, 6, steel);
  // stern ladder and dive gear
  for (const s of [-1, 1]) mb.box(T(s * 0.35, 0.2, 5.55), 0.07, 1.6, 0.07, steel);
  for (let k = 0; k < 4; k++) mb.box(T(0, -0.45 + k * 0.34, 5.55), 0.7, 0.06, 0.08, steel);
  for (const x of [-1.45, -1.0]) { mb.cyl(T(x, 0.76, 4.3), 0.17, 0.17, 0.75, 9, [0.85, 0.66, 0.1]); mb.cyl(T(x, 1.51, 4.3), 0.06, 0.04, 0.12, 6, steel); }
  mb.box(T(1.25, 1.0, 3.2), 0.9, 0.5, 1.2, wood, 0.2);
  mb.ring(chain(T(-1.89, 1.28, 1.2), RZ(PI / 2)), 0.3, 0.1, 12, [0.85, 0.3, 0.1]);
}
// ---- salvage: small shapes with enough colour to be spotted on the sand
function findBrass(mb) { const g = [0.62, 0.48, 0.16]; mb.ring(chain(T(0, 0.1, 0), RX(0.25)), 0.2, 0.055, 12, g); mb.ring(chain(T(0, 0.1, 0), RX(0.25)), 0.12, 0.02, 8, [0.25, 0.4, 0.3]); mb.box(chain(T(0.24, 0.06, 0.05), RY(0.6)), 0.2, 0.08, 0.08, g, 0.2); }
function findPipe(mb) { const c = [0.66, 0.33, 0.18]; mb.beam([-0.42, 0.06, -0.08], [0.1, 0.09, 0.06], 0.1, 0.1, c); mb.beam([0.1, 0.09, 0.06], [0.34, 0.14, -0.16], 0.1, 0.1, c); mb.sphere(T(0.1, 0.09, 0.06), 0.075, 7, 5, [0.3, 0.55, 0.42]); }
function findShard(mb) { const w = [0.83, 0.84, 0.8], b = [0.14, 0.26, 0.55]; for (const [x, z, a] of [[-0.1, 0, 0.3], [0.13, 0.08, -0.7], [0.03, -0.14, 1.4]]) { mb.box(chain(T(x, 0.05, z), RY(a), RZ(0.25)), 0.17, 0.035, 0.12, w, 0.1); mb.box(chain(T(x, 0.072, z), RY(a), RZ(0.25)), 0.11, 0.012, 0.035, b); } }
function findLump(mb) { mb.sphere(chain(T(0, 0.14, 0), S(1.3, 0.8, 1)), 0.2, 7, 5, [0.3, 0.25, 0.18]); mb.sphere(T(0.18, 0.12, 0.08), 0.11, 6, 4, [0.45, 0.28, 0.15]); mb.sphere(T(-0.14, 0.18, -0.05), 0.09, 6, 4, [0.25, 0.42, 0.32]); }
function findCoins(mb) { const s = [0.7, 0.72, 0.7]; for (let i = 0; i < 9; i++) { const a = i * 2.4; mb.cyl(chain(T(Math.cos(a) * 0.11 * (i % 3), 0.04 + i * 0.014, Math.sin(a) * 0.1), RZ(Math.sin(i) * 0.7), RX(Math.cos(i * 2) * 0.5)), 0.09, 0.09, 0.025, 9, i % 4 ? s : [0.4, 0.3, 0.2]); } }
function findBell(mb) { const c = [0.55, 0.45, 0.18]; mb.cyl(T(0, 0, 0), 0.34, 0.2, 0.42, 12, c); mb.sphere(T(0, 0.42, 0), 0.2, 12, 6, c); mb.ring(chain(T(0, 0.66, 0), RX(PI / 2)), 0.09, 0.03, 10, c); }
function findBag(mb) { mb.sphere(chain(T(0, 0.22, 0), S(1, 0.85, 1)), 0.3, 8, 6, [0.85, 0.42, 0.08]); mb.cyl(T(0, 0.45, 0), 0.09, 0.05, 0.14, 8, [0.2, 0.2, 0.2]); }
// a dark hump with a corner of something poking out, over a buried find
function sandMark(mb) { const c = [0.34, 0.27, 0.15]; mb.sphere(chain(T(0, 0, 0), S(1, 0.34, 1)), 0.42, 11, 5, c); for (let i = 0; i < 9; i++) { const a = i * 0.7; mb.sphere(T(Math.cos(a) * (0.45 + 0.1 * (i % 3)), 0.03, Math.sin(a) * (0.45 + 0.08 * (i % 2))), 0.055, 5, 3, i % 3 ? [0.2, 0.18, 0.13] : [0.82, 0.76, 0.6]); } mb.box(chain(T(0.05, 0.16, 0), RZ(0.6), RY(0.5)), 0.16, 0.06, 0.09, [0.42, 0.34, 0.14]); }
// containers from the Halcyon Star's deck, burst where they landed
function cargoCrates(mb) {
  const colours = [[0.45, 0.14, 0.1], [0.12, 0.22, 0.4], [0.3, 0.34, 0.2]];
  [[-1.8, 0, 0.2, 0.1], [1.6, 0, -0.3, -0.35], [0.1, 1.55, 0, 0.55]].forEach(([x, y, z, a], i) => {
    const m = chain(T(x, y, z), RY(a), RZ(i === 2 ? 0.18 : 0.03));
    mb.box(chain(m, T(0, 0.75, 0)), 2.7, 1.45, 1.3, colours[i], 0.18);
    for (let k = -2; k <= 2; k++) mb.box(chain(m, T(k * 0.55, 0.75, 0)), 0.1, 1.55, 1.38, [0.2, 0.16, 0.12], 0.2);
  });
  for (let i = 0; i < 7; i++) mb.box(chain(T(Math.cos(i * 1.9) * (3 + (i % 3)), 0.15, Math.sin(i * 1.9) * (2.4 + (i % 2))), RY(i), RZ(0.2 * Math.sin(i))), 0.7, 0.3, 0.5, [0.34, 0.24, 0.14], 0.3);
}

function timbers(mb) {
  const w = [0.24, 0.17, 0.11], d = [0.16, 0.12, 0.09];
  mb.beam([0, 0.2, -4.5], [0.3, 0.25, 4.5], 0.3, 0.3, d, 0.2);
  for (let k = -4; k <= 4; k++) for (const s of [-1, 1]) mb.beam([0.03 * k, 0.15, k], [s * (1.6 - Math.abs(k) * 0.18), 0.5 + 0.5 * Math.abs(Math.sin(k * 2 + s)), k + 0.15], 0.16, 0.16, w, 0.25);
}
function amphorae(mb) {
  const c = [0.6, 0.34, 0.2], g = [0.34, 0.4, 0.26];
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4, r = 0.3 + 0.19 * i, m = chain(T(Math.cos(a) * r, 0.2 + (i < 5 ? 0.3 : 0), Math.sin(a) * r), RY(a), RZ(PI / 2 - 0.25 * Math.sin(i)));
    mb.cyl(chain(m, T(0, -0.35, 0)), 0.09, 0.26, 0.4, 9, i % 4 ? c : g, 0.15); mb.cyl(chain(m, T(0, 0.05, 0)), 0.26, 0.11, 0.35, 9, c, 0.15); mb.cyl(chain(m, T(0, 0.4, 0)), 0.08, 0.1, 0.18, 8, c);
  }
}
// MV Halcyon Star herself: eighty metres of cargo ship, upright on the slope
function halcyon(mb) {
  const hullc = [0.2, 0.14, 0.12], red = [0.3, 0.12, 0.09], deck = [0.26, 0.22, 0.17], white = [0.5, 0.52, 0.48], growth = [0.2, 0.36, 0.28], dark = [0.05, 0.06, 0.08];
  hull(mb, M4.I(), [[-40, 0.1, 2, 9], [-33, 3.6, 0, 8], [-22, 5.6, -0.8, 6.4], [0, 6, -1, 6], [24, 5.8, -0.8, 6], [34, 4.6, 0, 7], [39, 3, 1, 7.4]], hullc, red);
  for (let z = -32; z <= 32; z += 2) mb.box(T(0, 5.7, z), 10.6, 0.2, 1.9, deck, 0.25);
  // open hatches
  for (const z of [-22, -9, 4]) { mb.box(T(0, 6.1, z), 6, 0.7, 8, growth, 0.2); mb.box(T(0, 6.5, z), 4.8, 0.1, 6.8, dark); mb.box(chain(T(4.4, 7, z), RZ(0.9)), 0.3, 4.6, 7, hullc, 0.2); }
  // bridge castle aft
  mb.box(T(0, 8.5, 18), 9, 5, 9, white, 0.18); mb.box(T(0, 12, 18.5), 7.4, 2.2, 6.6, white, 0.18);
  for (let k = -3; k <= 3; k++) mb.box(T(k * 1.0, 12.2, 15.16), 0.7, 0.9, 0.1, dark);
  mb.cyl(T(0, 13, 21), 1.4, 1.2, 4, 10, red, 0.15);
  for (const z of [-30, -15.5, -2.5]) { mb.beam([0, 6, z], [0.4, 17, z + 0.5], 0.35, 0.35, hullc, 0.2); mb.beam([0.3, 13, z + 0.3], [-4, 8, z + 6], 0.18, 0.18, hullc); }
  for (let i = 0; i < 60; i++) mb.sphere(T((mb.rand() - 0.5) * 11, 5.9 + mb.rand() * 0.6, (mb.rand() - 0.5) * 66), 0.15 + mb.rand() * 0.45, 6, 4, growth, 0.35);
}
// ---- animals, all facing -z and about a metre long before scaling
function creature(body, fin) {
  return mb => {
    mb.sphere(S(0.16, 0.24, 0.5), 1, 9, 6, body, 0.08);
    mb.tri([0, 0, 0.42], [0, 0.26, 0.78], [0, -0.26, 0.78], fin); mb.tri([0, 0.2, -0.05], [0, 0.42, 0.15], [0, 0.18, 0.25], fin);
    for (const s of [-1, 1]) { mb.tri([s * 0.13, -0.05, -0.1], [s * 0.36, -0.14, 0.1], [s * 0.12, -0.1, 0.12], fin); mb.sphere(T(s * 0.11, 0.05, -0.34), 0.035, 5, 3, [0.03, 0.03, 0.04]); }
  };
}
function turtle(mb) {
  const shell = [0.3, 0.36, 0.18], skin = [0.42, 0.5, 0.3];
  mb.sphere(S(0.42, 0.18, 0.5), 1, 11, 6, shell, 0.2); mb.sphere(T(0, 0.02, -0.6), 0.14, 8, 5, skin);
  for (const s of [-1, 1]) { mb.quad([s * 0.32, 0, -0.3], [s * 0.85, -0.04, -0.12], [s * 0.7, -0.04, 0.08], [s * 0.36, 0, -0.04], skin); mb.tri([s * 0.3, 0, 0.3], [s * 0.6, -0.03, 0.58], [s * 0.18, 0, 0.45], skin); }
}
function ray(mb) {
  const top = [0.2, 0.22, 0.28], belly = [0.8, 0.8, 0.76];
  for (const s of [-1, 1]) { mb.tri([0, 0.08, -0.4], [s * 0.95, 0.04, 0.1], [0, 0.08, 0.35], top); mb.tri([0, -0.02, -0.4], [0, -0.02, 0.35], [s * 0.95, 0.04, 0.1], belly); }
  mb.sphere(T(0, 0.05, -0.38), 0.1, 7, 5, top); mb.beam([0, 0.05, 0.3], [0, 0.03, 1.15], 0.03, 0.03, top);
}
function shark(mb) {
  const c = [0.42, 0.46, 0.5];
  mb.sphere(S(0.13, 0.17, 0.62), 1, 10, 7, c, 0.06); mb.tri([0, 0.14, -0.05], [0, 0.45, 0.16], [0, 0.12, 0.22], c);
  mb.tri([0, 0, 0.55], [0, 0.34, 0.95], [0, 0.02, 0.72], c); mb.tri([0, 0, 0.55], [0, 0.02, 0.72], [0, -0.18, 0.84], c);
  for (const s of [-1, 1]) mb.tri([s * 0.1, -0.06, -0.2], [s * 0.46, -0.18, 0.1], [s * 0.1, -0.08, 0.05], c);
}
function octopus(mb) {
  const c = [0.62, 0.25, 0.18];
  mb.sphere(chain(T(0, 0.28, 0.1), S(1, 1.2, 1.1)), 0.2, 9, 7, c, 0.15);
  for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2, x = Math.cos(a), z = Math.sin(a); mb.beam([x * 0.1, 0.16, z * 0.1], [x * 0.38, 0.03, z * 0.38], 0.07, 0.07, c, 0.2); mb.beam([x * 0.38, 0.03, z * 0.38], [x * 0.6 - z * 0.14, 0.02, z * 0.6 + x * 0.14], 0.04, 0.04, c, 0.2); }
}
function jellyfish(mb) {
  const bell = [0.72, 0.78, 0.95];
  mb.cyl(T(0, 0.12, 0), 0.32, 0.1, 0.2, 12, bell, 0.1); mb.sphere(T(0, 0.3, 0), 0.1, 10, 5, bell);
  for (let i = 0; i < 9; i++) { const a = i * 0.7; mb.beam([Math.cos(a) * 0.24, 0.12, Math.sin(a) * 0.24], [Math.cos(a) * 0.3, -0.45 - 0.1 * (i % 3), Math.sin(a) * 0.3], 0.015, 0.015, [0.85, 0.7, 0.85]); }
}
function squid(mb) {
  const c = [0.75, 0.45, 0.6];
  mb.cyl(chain(T(0, 0, 0.45), RX(-PI / 2)), 0.02, 0.17, 0.75, 9, c, 0.15); mb.sphere(T(0, 0, -0.34), 0.15, 8, 6, c);
  for (const s of [-1, 1]) { mb.tri([s * 0.08, 0, 0.2], [s * 0.34, 0, 0.42], [0, 0, 0.48], c); mb.sphere(T(s * 0.12, 0.05, -0.36), 0.05, 6, 4, [0.05, 0.05, 0.08]); }
  for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2; mb.beam([Math.cos(a) * 0.08, Math.sin(a) * 0.08, -0.42], [Math.cos(a) * 0.14, Math.sin(a) * 0.14, -0.95], 0.025, 0.025, c); }
}
function angler(mb) {
  const c = [0.17, 0.11, 0.1], tooth = [0.85, 0.84, 0.72];
  mb.sphere(S(0.3, 0.32, 0.4), 1, 10, 7, c, 0.2); mb.tri([0, 0, 0.36], [0, 0.22, 0.66], [0, -0.22, 0.66], c);
  for (let i = -3; i <= 3; i++) { mb.tri([i * 0.06, -0.08, -0.38], [i * 0.06 + 0.02, -0.08, -0.37], [i * 0.06 + 0.01, 0.02, -0.42], tooth); mb.tri([i * 0.06, -0.16, -0.36], [i * 0.06 + 0.02, -0.16, -0.36], [i * 0.06 + 0.01, -0.09, -0.41], tooth); }
  mb.beam([0, 0.28, -0.2], [0, 0.55, -0.5], 0.02, 0.02, c); mb.sphere(T(0, 0.55, -0.52), 0.05, 6, 4, [0.8, 1, 0.6]);
}
function isopod(mb) {
  const c = [0.6, 0.55, 0.62];
  for (let i = 0; i < 6; i++) mb.sphere(chain(T(0, 0.12, -0.36 + i * 0.14), S(1.3 - Math.abs(i - 2.5) * 0.12, 0.7, 0.6)), 0.17, 8, 5, c, 0.1);
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) mb.beam([s * 0.18, 0.08, -0.3 + i * 0.13], [s * 0.34, 0, -0.32 + i * 0.13], 0.025, 0.025, c);
}
function tubeWorms(mb) { for (let i = 0; i < 9; i++) { const a = i * 2.4, x = Math.cos(a) * 0.09 * i * 0.5, z = Math.sin(a) * 0.09 * i * 0.5, h = 0.6 + 0.6 * ((i * 7) % 5) / 5; mb.cyl(T(x, 0, z), 0.05, 0.04, h, 7, [0.9, 0.9, 0.85]); mb.sphere(T(x, h + 0.05, z), 0.08, 7, 5, [0.85, 0.12, 0.1]); } }
function crab(mb) {
  const c = [0.9, 0.88, 0.82];
  mb.sphere(chain(T(0, 0.14, 0), S(1.3, 0.6, 1)), 0.18, 8, 5, c);
  for (const s of [-1, 1]) { for (let i = 0; i < 4; i++) mb.beam([s * 0.18, 0.13, -0.1 + i * 0.07], [s * 0.42, 0, -0.16 + i * 0.12], 0.03, 0.03, c); mb.beam([s * 0.12, 0.14, -0.14], [s * 0.2, 0.12, -0.36], 0.05, 0.05, c); mb.sphere(T(s * 0.2, 0.12, -0.39), 0.07, 6, 4, c); }
}
function whale(mb) {
  const top = [0.14, 0.18, 0.26], belly = [0.7, 0.72, 0.74];
  mb.sphere(S(0.14, 0.15, 0.5), 1, 14, 10, top, 0.05); mb.sphere(chain(T(0, -0.05, -0.08), S(0.12, 0.11, 0.38)), 1, 10, 7, belly, 0.05);
  mb.tri([0, 0, 0.44], [-0.24, 0.02, 0.64], [0, 0, 0.55], top); mb.tri([0, 0, 0.44], [0, 0, 0.55], [0.24, 0.02, 0.64], top);
  for (const s of [-1, 1]) mb.tri([s * 0.12, -0.05, -0.14], [s * 0.46, -0.16, 0.08], [s * 0.11, -0.08, -0.02], top);
  mb.tri([0, 0.13, 0.12], [0, 0.2, 0.22], [0, 0.12, 0.24], top);
}
// ---- deep places
function rockArch(mb) {
  const c = [0.33, 0.3, 0.27], g = [0.26, 0.36, 0.24];
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) mb.sphere(T(s * (4.9 + mb.rand() * 0.8), 0.4 + (i % 4) * 1.3, -4.2 + i * 1.05), 1.3 + mb.rand() * 0.7, 7, 5, i % 4 ? c : g, 0.25);
  for (let i = 0; i < 22; i++) mb.sphere(T(-5 + (i % 6) * 2 + mb.rand() * 0.6, 5.5 + mb.rand() * 0.9, -3.6 + Math.floor(i / 6) * 2.3), 1.2 + mb.rand() * 0.7, 7, 5, i % 5 ? c : g, 0.25);
}
function ventChimney(mb) {
  const rock = [0.2, 0.16, 0.14], crust = [0.55, 0.4, 0.14], white = [0.75, 0.72, 0.65];
  let y = 0, r = 1.5;
  for (let i = 0; i < 6; i++) { const h = 0.8 + mb.rand() * 0.6, x = (mb.rand() - 0.5) * 0.35; mb.cyl(T(x, y, (mb.rand() - 0.5) * 0.35), r, r * 0.78, h, 9, i % 3 === 2 ? crust : rock, 0.3); y += h; r *= 0.78; }
  for (let i = 0; i < 18; i++) mb.sphere(T((mb.rand() - 0.5) * 3.4, mb.rand() * 0.5, (mb.rand() - 0.5) * 3.4), 0.15 + mb.rand() * 0.4, 6, 4, i % 3 ? rock : white, 0.3);
  mb.sphere(T(0, y, 0), r * 0.9, 8, 5, [1, 0.45, 0.15]);
}
// a stone ring broken in five places, half sunk in the sand
function keystone(mb) {
  const stone = [0.42, 0.45, 0.4], glow = [0.35, 0.9, 0.7];
  for (let k = 0; k < 5; k++) for (let i = 0; i < 6; i++) { const a = (k + 0.08 + i * 0.14) / 5 * PI * 2; mb.box(chain(T(Math.cos(a) * 2.4, 0.35, Math.sin(a) * 2.4), RY(-a)), 0.7, 0.6, 0.5, stone, 0.12); if (i === 3) mb.box(chain(T(Math.cos(a) * 2.4, 0.68, Math.sin(a) * 2.4), RY(-a)), 0.4, 0.05, 0.08, glow); }
}
// ---- the submersible
function submersible(mb) {
  const y = [0.95, 0.72, 0.1], dark = [0.1, 0.12, 0.15], steel = [0.5, 0.53, 0.56];
  mb.sphere(T(0, 0.6, 0), 0.95, 14, 10, y, 0.04); mb.sphere(T(0, 0.65, -0.55), 0.62, 12, 8, [0.3, 0.55, 0.65]);
  for (const s of [-1, 1]) { mb.cyl(chain(T(s * 1.05, 0.4, 0.3), RX(PI / 2)), 0.26, 0.26, 0.5, 9, dark); mb.beam([s * 0.6, -0.3, -0.8], [s * 0.6, -0.3, 0.9], 0.1, 0.1, steel); mb.beam([s * 0.45, 0.15, -0.6], [s * 0.6, -0.3, -0.5], 0.08, 0.08, steel); }
  mb.cyl(T(0, 1.45, 0.1), 0.34, 0.3, 0.3, 10, dark);
}
// what the pilot sees of their own craft
function subArms(mb) {
  const steel = [0.06, 0.07, 0.08], tip = [0.22, 0.15, 0.02];
  for (const s of [-1, 1]) {
    mb.beam([s * 1.35, -1.15, -1.3], [s * 1.0, -0.95, -2.2], 0.07, 0.07, steel); mb.beam([s * 1.0, -0.95, -2.2], [s * 0.7, -0.98, -2.8], 0.05, 0.05, steel);
    mb.beam([s * 0.7, -0.98, -2.8], [s * 0.62, -0.92, -3.0], 0.025, 0.025, tip); mb.beam([s * 0.7, -0.98, -2.8], [s * 0.62, -1.04, -3.0], 0.025, 0.025, tip);
  }
}
function findCrate(mb) { mb.box(T(0, 0.3, 0), 0.8, 0.55, 0.6, [0.42, 0.28, 0.14], 0.1); for (const x of [-0.25, 0.25]) mb.box(T(x, 0.3, 0), 0.07, 0.6, 0.64, [0.2, 0.2, 0.22]); mb.box(T(0, 0.585, 0), 0.34, 0.02, 0.2, [0.8, 0.75, 0.6]); }
function findNodule(mb) { for (let i = 0; i < 4; i++) mb.sphere(T((mb.rand() - 0.5) * 0.3, 0.1, (mb.rand() - 0.5) * 0.3), 0.1 + mb.rand() * 0.07, 7, 5, [0.16, 0.13, 0.12], 0.3); }
function findSulphide(mb) { for (let i = 0; i < 6; i++) mb.box(chain(T((mb.rand() - 0.5) * 0.3, 0.1 + mb.rand() * 0.12, (mb.rand() - 0.5) * 0.3), RY(i), RZ(mb.rand())), 0.18, 0.14, 0.14, i % 2 ? [0.75, 0.6, 0.18] : [0.25, 0.22, 0.2], 0.3); }
// ---- crew and robots
function crewDiver(mb) {
  const suit = [0.08, 0.09, 0.12], tank = [0.85, 0.66, 0.1], skin = [0.75, 0.55, 0.42];
  mb.beam([0, 0, 0.35], [0, 0.08, -0.35], 0.3, 0.2, suit); mb.sphere(T(0, 0.14, -0.55), 0.14, 8, 6, skin); mb.box(T(0, 0.14, -0.66), 0.18, 0.09, 0.04, [0.3, 0.6, 0.7]);
  mb.cyl(chain(T(0, 0.26, 0.25), RX(-PI / 2)), 0.1, 0.1, 0.55, 8, tank);
  for (const s of [-1, 1]) { mb.beam([s * 0.1, -0.02, 0.35], [s * 0.14, -0.08, 0.95], 0.12, 0.12, suit); mb.tri([s * 0.05, -0.08, 0.95], [s * 0.3, -0.1, 1.35], [s * 0.02, -0.1, 1.35], [0.9, 0.4, 0.1]); mb.beam([s * 0.18, 0, -0.25], [s * 0.26, -0.2, -0.7], 0.08, 0.08, suit); }
}
function robot(colour, size) {
  return mb => {
    const dark = [0.1, 0.11, 0.13], steel = [0.55, 0.57, 0.6];
    mb.box(T(0, 0.3 * size, 0), 0.9 * size, 0.3 * size, 1.2 * size, colour, 0.06); mb.box(T(0, 0, 0), 0.85 * size, 0.28 * size, 1.05 * size, dark, 0.1);
    for (const x of [-1, 1]) for (const z of [-1, 1]) mb.cyl(chain(T(x * 0.52 * size, 0.1 * size, z * 0.45 * size), RX(PI / 2)), 0.13 * size, 0.13 * size, 0.14 * size, 8, steel);
    for (const x of [-1, 1]) { mb.sphere(T(x * 0.25 * size, 0.08 * size, -0.62 * size), 0.09 * size, 8, 5, [1, 0.95, 0.75]); mb.beam([x * 0.3 * size, -0.15 * size, -0.5 * size], [x * 0.16 * size, -0.3 * size, -0.95 * size], 0.07 * size, 0.07 * size, steel); }
  };
}
function auv(mb) {
  const y = [0.95, 0.75, 0.1], dark = [0.12, 0.13, 0.16];
  mb.cyl(chain(T(0, 0, 0.9), RX(-PI / 2)), 0.22, 0.22, 1.8, 12, y); mb.sphere(T(0, 0, -0.9), 0.22, 12, 8, dark);
  for (const s of [-1, 1]) { mb.tri([s * 0.2, 0, 0.55], [s * 0.6, 0, 0.95], [s * 0.2, 0, 0.9], dark); } mb.tri([0, 0.2, 0.55], [0, 0.6, 0.95], [0, 0.2, 0.9], dark);
}
function greatRing(mb) {
  const stone = [0.36, 0.4, 0.36], dark = [0.24, 0.27, 0.26], glow = [0.35, 0.95, 0.75];
  for (let i = 0; i < 40; i++) {
    const a = i / 40 * PI * 2, socket = i % 10 === 0;
    mb.box(chain(T(Math.cos(a) * 9, socket ? 0.25 : 0.7, Math.sin(a) * 9), RY(-a)), 2, socket ? 0.5 : 1.4, 1.45, socket ? dark : stone, 0.1);
    if (!socket && i % 2) mb.box(chain(T(Math.cos(a) * 9, 1.43, Math.sin(a) * 9), RY(-a)), 1.2, 0.05, 0.12, glow);
  }
  for (const r of [5.5, 2.8]) for (let i = 0; i < 24; i++) { const a = i / 24 * PI * 2 + r; mb.box(chain(T(Math.cos(a) * r, 0.2, Math.sin(a) * r), RY(-a)), 0.7, 0.4, r * 0.24, stone, 0.12); }
  mb.cyl(T(0, 0, 0), 1.1, 0.8, 0.7, 12, dark); mb.sphere(T(0, 0.9, 0), 0.35, 10, 7, glow);
  for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2 + 0.4, h = 2 + (i * 5 % 3) * 1.6; mb.cyl(T(Math.cos(a) * 13, -0.3, Math.sin(a) * 13), 0.6, 0.45, h, 8, stone, 0.2); }
}
function findResonator(mb) { const c = [0.3, 0.42, 0.36]; mb.box(chain(T(0, 0.3, 0), RY(0.4)), 0.7, 0.55, 0.45, c, 0.1); for (const y of [0.18, 0.33, 0.48]) mb.box(chain(T(0, y, 0), RY(0.4)), 0.72, 0.03, 0.47, [0.4, 1, 0.75]); }
function boatLamp(mb) { mb.sphere(T(0, 3.78, -0.7), 0.14, 8, 5, [1, 0.92, 0.7]); }

// MV Halcyon Star's survey tender, broken open on the sand
function wreck(mb) {
  const rust = [0.36, 0.2, 0.12], paint = [0.36, 0.42, 0.4], deck = [0.3, 0.24, 0.18], growth = [0.22, 0.4, 0.3], dark = [0.08, 0.09, 0.1];
  const bow = chain(T(0, 0, -1.5), RY(0.06));
  hull(mb, bow, [[-10, 0.05, 0.4, 3.8], [-8, 1.6, -0.2, 3.5], [-5, 2.6, -0.5, 3.0], [0, 3.0, -0.6, 2.8]], paint, rust);
  hull(mb, chain(T(0.9, -0.3, 1.4), RY(-0.16), RZ(0.12)), [[0, 3.0, -0.6, 2.8], [4, 2.85, -0.5, 2.7], [8, 2.4, -0.3, 2.8]], rust, paint);
  for (let z = -8; z <= -2; z += 1.1) mb.box(chain(bow, T(0, 2.55, z)), 3.6, 0.1, 0.95, deck, 0.3);
  // broken frames where she parted
  for (let k = 0; k < 7; k++) { const x = -2.7 + k * 0.9; mb.beam([x, -0.4, -0.5 + (k % 3) * 0.4], [x * 1.12, 1.6 + (k % 4) * 0.55, 0.6 - (k % 2) * 0.7], 0.14, 0.14, rust, 0.3); }
  // wheelhouse with empty windows
  const h = chain(T(0.7, 2.6, 4.6), RY(-0.16), RZ(0.1));
  mb.box(chain(h, T(0, 0.9, 0)), 3.2, 1.8, 3.0, paint, 0.2);
  for (const x of [-0.95, 0, 0.95]) mb.box(chain(h, T(x, 1.2, -1.52)), 0.7, 0.6, 0.04, dark);
  mb.box(chain(h, T(0, 1.9, 0)), 3.6, 0.14, 3.4, rust, 0.2);
  mb.box(chain(h, T(1.61, 0.75, 0.4)), 0.04, 1.4, 0.9, dark);
  // fallen mast and davit
  mb.cyl(chain(T(-1.2, 2.5, -4), RZ(1.35), RY(0.3)), 0.14, 0.09, 7.5, 7, rust);
  mb.cyl(T(2.3, 2.4, -3), 0.12, 0.12, 2.2, 7, rust);
  mb.beam([2.3, 4.6, -3], [3.6, 4.2, -3], 0.16, 0.16, rust);
  // crates spilled on the sand
  for (const [x, z, a, s] of [[5.2, -1, 0.4, 1], [6.1, 1.3, 1.1, 0.8], [-4.8, 3.6, 0.2, 0.9], [4.4, 6.8, 2.0, 0.7]]) mb.box(chain(T(x, 0.3 * s, z), RY(a), RZ(0.08)), 1.2 * s, 0.7 * s, 0.9 * s, deck, 0.3);
  // encrusting life
  for (let i = 0; i < 70; i++) {
    const z = -8 + mb.rand() * 15, side = mb.rand() < 0.5 ? -1 : 1, x = side * (1.4 + mb.rand() * 1.5) * (z < -6 ? 0.4 : 1);
    mb.sphere(chain(T(x, 0.3 + mb.rand() * 2.4, z), S(1, 0.55, 1)), 0.12 + mb.rand() * 0.28, 6, 4, i % 4 ? growth : [0.55, 0.3, 0.34], 0.3);
  }
}

function branch(mb, base, dir, len, r, depth, col) {
  const end = [base[0] + dir[0] * len, base[1] + dir[1] * len, base[2] + dir[2] * len];
  mb.beam(base, end, r, r, col, 0.2);
  if (depth <= 0) return;
  for (let k = 0; k < 3; k++) {
    const d = [dir[0] + (mb.rand() - 0.5) * 1.3, dir[1] + mb.rand() * 0.5, dir[2] + (mb.rand() - 0.5) * 1.3], l = Math.hypot(...d);
    branch(mb, end, d.map(v => v / l), len * 0.72, r * 0.68, depth - 1, col);
  }
}
const coralBranch = mb => branch(mb, [0, 0, 0], [0, 1, 0], 0.5, 0.2, 2, [0.86, 0.42, 0.3]);
function coralDome(mb) {
  mb.sphere(chain(T(0, 0.15, 0), S(1, 0.6, 1)), 0.85, 12, 8, [0.62, 0.52, 0.22], 0.25);
  mb.sphere(chain(T(0.75, 0.05, 0.3), S(1, 0.7, 1)), 0.42, 9, 6, [0.42, 0.56, 0.38], 0.25);
  mb.sphere(chain(T(-0.6, 0.0, -0.5), S(1, 0.8, 1)), 0.34, 9, 6, [0.55, 0.3, 0.5], 0.25);
}
function coralFan(mb) {
  const c = [0.62, 0.2, 0.48];
  for (let i = -5; i <= 5; i++) {
    const a = i * 0.19;
    mb.beam([0, 0, 0], [Math.sin(a) * 1.3, Math.cos(a) * 1.3, (mb.rand() - 0.5) * 0.12], 0.06, 0.03, c, 0.2);
    mb.beam([Math.sin(a) * 0.7, Math.cos(a) * 0.7, 0], [Math.sin(a + 0.19) * 1.0, Math.cos(a + 0.19) * 1.0, 0], 0.03, 0.02, c, 0.2);
  }
}
// ribbon blades; the ocean renderer sways them with the swell
function blades(mb, { count, height, width, spread, color, segs }) {
  for (let i = 0; i < count; i++) {
    const x = (mb.rand() - 0.5) * spread, z = (mb.rand() - 0.5) * spread, a = mb.rand() * PI, h = height * (0.55 + mb.rand() * 0.6), cx = Math.cos(a) * width, cz = Math.sin(a) * width;
    const col = mb.jit(color, 0.35);
    for (let k = 0; k < segs; k++) {
      const y0 = h * k / segs, y1 = h * (k + 1) / segs, w0 = 1 - 0.7 * k / segs, w1 = 1 - 0.7 * (k + 1) / segs, o0 = Math.sin(k * 1.3 + i) * width * 0.6, o1 = Math.sin((k + 1) * 1.3 + i) * width * 0.6;
      mb.quad([x + o0 - cx * w0, y0, z - cz * w0], [x + o0 + cx * w0, y0, z + cz * w0], [x + o1 + cx * w1, y1, z + cz * w1], [x + o1 - cx * w1, y1, z - cz * w1], col);
    }
  }
}
const kelp = mb => blades(mb, { count: 7, height: 8, width: 0.2, spread: 1.8, color: [0.34, 0.4, 0.1], segs: 9 });
const seagrass = mb => blades(mb, { count: 46, height: 0.55, width: 0.025, spread: 5, color: [0.3, 0.52, 0.2], segs: 3 });

function palm(mb) {
  const trunk = [0.46, 0.35, 0.22], leaf = [0.2, 0.46, 0.16];
  let p = [0, 0, 0];
  for (let k = 0; k < 7; k++) { const q = [p[0] + 0.05 * k, p[1] + 0.85, p[2]]; mb.beam(p, q, 0.34 - k * 0.025, 0.34 - k * 0.025, trunk, 0.2); p = q; }
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * PI * 2 + mb.rand() * 0.4, dx = Math.cos(a), dz = Math.sin(a);
    let prev = p;
    for (let k = 1; k <= 4; k++) {
      const r = k * 0.75, y = p[1] + Math.sin(k / 4 * PI) * 0.75 - k * k * 0.09, next = [p[0] + dx * r, y, p[2] + dz * r], w = 0.55 * (1 - k / 5);
      mb.quad([prev[0] - dz * w, prev[1], prev[2] + dx * w], [next[0] - dz * w * 0.7, next[1] - 0.12, next[2] + dx * w * 0.7], next, prev, mb.jit(leaf, 0.25));
      mb.quad(prev, next, [next[0] + dz * w * 0.7, next[1] - 0.12, next[2] - dx * w * 0.7], [prev[0] + dz * w, prev[1], prev[2] - dx * w], mb.jit(leaf, 0.25));
      prev = next;
    }
  }
}
function bush(mb) { for (let i = 0; i < 6; i++) mb.sphere(T((mb.rand() - 0.5) * 1.4, 0.25 + mb.rand() * 0.4, (mb.rand() - 0.5) * 1.4), 0.35 + mb.rand() * 0.35, 7, 5, [0.2, 0.38, 0.14], 0.35); }
function rock(mb) {
  mb.sphere(chain(T(0, 0.25, 0), S(1.2, 0.75, 1)), 0.8, 8, 5, [0.38, 0.36, 0.33], 0.35);
  mb.sphere(chain(T(0.8, 0.05, -0.3), RY(1), S(1, 0.7, 1.2)), 0.42, 7, 4, [0.34, 0.33, 0.3], 0.35);
}
// nose along -z
function fish(mb) {
  const back = [0.2, 0.42, 0.55], belly = [0.82, 0.84, 0.72], fin = [0.9, 0.68, 0.18];
  mb.sphere(chain(T(0, 0, 0), S(0.09, 0.17, 0.34)), 1, 8, 6, back, 0.15);
  mb.sphere(chain(T(0, -0.06, -0.02), S(0.085, 0.11, 0.3)), 1, 8, 4, belly);
  mb.tri([0, 0, 0.28], [0, 0.17, 0.52], [0, -0.17, 0.52], fin);
  mb.tri([0, 0.15, -0.08], [0, 0.29, 0.1], [0, 0.14, 0.16], fin);
}
// the island's abandoned field station
function camp(mb) {
  const canvas = [0.62, 0.56, 0.4], wood = [0.42, 0.3, 0.18], steel = [0.5, 0.52, 0.54];
  mb.tri([-1.6, 0, -1], [0, 1.5, -1], [0, 1.5, 1], canvas); mb.tri([-1.6, 0, -1], [0, 1.5, 1], [-1.6, 0, 1], canvas);
  mb.tri([0, 1.5, -1], [1.1, 0.35, -1], [1.1, 0.35, 1], canvas); mb.tri([0, 1.5, -1], [1.1, 0.35, 1], [0, 1.5, 1], canvas);
  mb.box(chain(T(2.2, 0.35, 0.3), RY(0.3)), 0.9, 0.7, 0.6, wood, 0.25);
  mb.box(chain(T(2.2, 0.8, 0.3), RY(0.3)), 0.5, 0.2, 0.35, steel);
  for (let k = 0; k < 3; k++) mb.beam([-2.6, 1.3, 0.8], [-2.6 + Math.cos(k * 2.1) * 0.55, 0, 0.8 + Math.sin(k * 2.1) * 0.55], 0.05, 0.05, steel);
  mb.cyl(T(-2.6, 1.3, 0.8), 0.14, 0.14, 0.16, 8, [0.8, 0.62, 0.2]);
}
// something that is not from the ship
function disc(mb) {
  const bronze = [0.45, 0.62, 0.5], glow = [0.55, 0.95, 0.85];
  mb.cyl(chain(RX(PI / 2.6)), 0.34, 0.34, 0.07, 24, bronze, 0.15);
  for (const [r, n] of [[0.3, 24], [0.2, 18], [0.09, 10]]) mb.ring(chain(RX(PI / 2.6), T(0, 0.085, 0)), r, 0.018, n, glow);
}

export function register({ registries }) {
  const add = (id, fn) => registries.assets.register(id, (mb, params) => { fn(mb, params); });
  add('fish-blue', creature([0.12, 0.4, 0.9], [0.2, 0.7, 0.95])); add('fish-gold', creature([0.95, 0.75, 0.12], [0.1, 0.1, 0.12])); add('fish-silver', creature([0.68, 0.74, 0.8], [0.35, 0.45, 0.55]));
  add('turtle', turtle); add('ray', ray); add('shark', shark); add('octopus', octopus); add('jellyfish', jellyfish); add('squid', squid); add('angler', angler); add('isopod', isopod); add('tube-worms', tubeWorms); add('crab', crab); add('whale', whale);
  add('rock-arch', rockArch); add('vent-chimney', ventChimney); add('keystone', keystone); add('submersible', submersible); add('sub-arms', subArms);
  add('find-crate', findCrate); add('find-nodule', findNodule); add('find-sulphide', findSulphide);
  add('crew-diver', crewDiver); add('rov', robot([0.9, 0.35, 0.1], 1)); add('rov-heavy', robot([0.75, 0.12, 0.1], 1.5)); add('auv', auv); add('great-ring', greatRing); add('find-resonator', findResonator);
  add('timbers', timbers); add('amphorae', amphorae); add('halcyon', halcyon);
  add('boat', boat); add('boat-lamp', boatLamp); add('tender-wreck', wreck);
  add('coral-branch', coralBranch); add('coral-dome', coralDome); add('coral-fan', coralFan);
  add('kelp', kelp); add('seagrass', seagrass); add('palm', palm); add('bush', bush); add('rock', rock);
  add('fish', fish); add('field-camp', camp); add('resonant-disc', disc);
  add('find-brass', findBrass); add('find-pipe', findPipe); add('find-shard', findShard); add('find-lump', findLump);
  add('find-coins', findCoins); add('find-bell', findBell); add('find-bag', findBag); add('sand-mark', sandMark); add('cargo-crates', cargoCrates);
}
