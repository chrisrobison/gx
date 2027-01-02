// The floor of Lowmere: ground falling gently south, two flooded hollows, and the old main drain
// that everything can be let into. Plan view (x east, z south):
//
//        meadow (-42, 6)            home puddle (0, 22)
//        ~~~~~~~~~~~                    ~~~
//        ---- low bank (z 26) ----
//   ============================ main drain (z 38) ============================
import { fbm } from '../../../engine/core/Random.js';

export const HOLLOWS = {
  home: { x: 0, z: 22, rx: 5.5, rz: 5.5, depth: 0.5, freeboard: 0.1, spring: { x: -1.5, z: 20.25, rate: 0.0015 } },
  meadow: { x: -42, z: 6, rx: 15, rz: 11, depth: 0.6, freeboard: 0.12, spring: { x: -46.5, z: 3, rate: 0.003 } },
};
export const DRAIN = { z: 38, depth: 1.6, half: 2, slope: 2, reach: 68 };
const BASIN = { radius: 1.6, depth: 0.35 };
const BANK = { z: 26, from: -62, to: -24, height: 0.35, width: 3 };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = t => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
const base = z => 3 - 0.012 * z;
const inHollow = (h, x, z) => Math.hypot((x - h.x) / h.rx, (z - h.z) / h.rz);
const drainCut = (x, z) => (Math.abs(x) > DRAIN.reach ? 0 : DRAIN.depth * smooth((DRAIN.half + DRAIN.slope - Math.abs(z - DRAIN.z)) / DRAIN.slope));
export const drainFloor = () => base(DRAIN.z) - DRAIN.depth;

function surface(x, z, seed) {
  let y = base(z) + 0.05 * (fbm(x / 7, z / 7, 2, seed + 4) - 0.5);
  // far from the workings the valley sides rise
  y += 9 * smooth((Math.hypot(x, z - 10) - 64) / 30);
  for (const h of Object.values(HOLLOWS)) y -= h.depth * smooth((1 - inHollow(h, x, z)) / 0.35);
  // the spring rises in a small basin, which holds a bucketful or a hundred after the ground drains
  for (const { spring: s } of Object.values(HOLLOWS)) y -= BASIN.depth * smooth(1 - Math.hypot(x - s.x, z - s.z) / BASIN.radius);
  if (x > BANK.from - 4 && x < BANK.to + 4) y += BANK.height * smooth(1 - Math.abs(z - BANK.z) / BANK.width) * smooth((Math.min(x - BANK.from, BANK.to - x) + 4) / 4);
  return y - drainCut(x, z);
}

const SOIL = 4;   // metres of diggable soil everywhere
export const valley = {
  bed: (x, z, _p, seed) => surface(x, z, seed) - SOIL,
  column: () => [['soil', SOIL]],
  bedNoise: (x, z, seed) => fbm(x / 6, z / 6, 2, seed + 3),
  water(world) {
    const heads = [];
    for (let x = -DRAIN.reach + 4; x <= DRAIN.reach - 4; x += world.CELL) heads.push({ x, z: DRAIN.z, level: drainFloor() + 0.2 });
    return {
      // heads hold the drain at this level: whatever runs into it leaves the valley
      heads,
      // each hollow is fed from below (rate in m³/s) until the "parcels" system caps its spring
      springs: Object.entries(HOLLOWS).map(([id, h]) => ({ id, ...h.spring })),
      fill(x, z) {
        for (const h of Object.values(HOLLOWS)) if (inHollow(h, x, z) < 1) return base(h.z + h.rz) - h.freeboard;
        return Math.abs(z - DRAIN.z) < DRAIN.half + 1 && Math.abs(x) < DRAIN.reach ? drainFloor() + 0.2 : null;
      },
    };
  },
  decor(world, rng) {
    const out = [];
    for (let i = 0; i < 160; i++) {
      const a = rng.range(0, Math.PI * 2), r = rng.range(52, world.HALF - 4), x = Math.cos(a) * r, z = 10 + Math.sin(a) * r;
      if (Math.abs(z - DRAIN.z) > 8 && Math.abs(x) < world.HALF - 2 && Math.abs(z) < world.HALF - 2) out.push({ x, z, asset: rng.float() < 0.7 ? 'pine' : 'dead-tree', scale: rng.range(0.8, 1.4), rotation: a });
    }
    for (let x = -60; x <= 60; x += 6) out.push({ x: x + rng.range(-1, 1), z: DRAIN.z + 5.2, asset: 'reeds', scale: rng.range(0.7, 1.2), rotation: rng.range(0, 6.28) });
    return out;
  },
};

export function register({ registries }) { registries.generators.register('lowmere-valley', valley); }
