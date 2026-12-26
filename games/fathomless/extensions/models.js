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
  add('boat', boat); add('boat-lamp', boatLamp); add('tender-wreck', wreck);
  add('coral-branch', coralBranch); add('coral-dome', coralDome); add('coral-fan', coralFan);
  add('kelp', kelp); add('seagrass', seagrass); add('palm', palm); add('bush', bush); add('rock', rock);
  add('fish', fish); add('field-camp', camp); add('resonant-disc', disc);
}
