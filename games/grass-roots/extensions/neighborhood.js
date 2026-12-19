import { fbm } from '../../../engine/core/Random.js';

const inside = (l, x, z, margin = 0) => Math.abs(x - l.x) <= l.w / 2 + margin && Math.abs(z - l.z) <= l.d / 2 + margin;

function prepare(world) {
  world.lawns = (world.params.lawns || []).map(l => ({ ...l }));
  world.sites = Object.fromEntries(world.lawns.map(l => [l.id, [l.x, l.z]]));
}

function bed(x, z, _p, seed) {
  return 0.18 * fbm(x / 38, z / 38, 3, seed + 9) + 0.04 * Math.sin(x / 17);
}

function column(x, z, _p, seed, world) {
  const lawn = world.lawns.find(l => inside(l, x, z));
  if (!lawn) return [];
  const variation = 0.82 + 0.28 * fbm(x / 9, z / 9, 2, seed + 27);
  return [['grass-clippings', (lawn.depth || 0.24) * variation]];
}

function decor(world, rng) {
  const out = [];
  for (const l of world.lawns) {
    if (l.house !== false) out.push({ x: l.x, z: l.z + l.d / 2 + 7, asset: 'suburban-house', rotation: Math.PI, scale: l.houseScale || 1, onBed: true });
    if (l.trees) for (let i = 0; i < l.trees; i++) {
      const x = l.x + rng.range(-l.w * 0.42, l.w * 0.42), z = l.z + rng.range(-l.d * 0.38, l.d * 0.38);
      out.push({ x, z, asset: 'tree', scale: rng.range(0.72, 1.15), rotation: rng.range(0, Math.PI * 2), onBed: true });
    }
  }
  for (let i = 0; i < 32; i++) {
    const a = rng.range(0, Math.PI * 2), r = rng.range(world.HALF * 0.72, world.HALF * 0.93);
    out.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, asset: 'tree', scale: rng.range(0.8, 1.35), rotation: a, onBed: true });
  }
  for (const [x, z] of [[10, 22], [23, 22], [-7, 21], [26, 20]]) out.push({ x, z, asset: 'planter', onBed: true });
  for (const [x, z, rotation] of [[-84, -24, Math.PI / 2], [-84, -44, Math.PI / 2], [17, -91, 0], [43, -91, 0]]) out.push({ x, z, asset: 'bench', rotation, onBed: true });
  for (const z of [-87, -49]) out.push({ x: 30, z, asset: 'goal', rotation: z < -60 ? Math.PI : 0, onBed: true });
  return out;
}

function colliders(world) {
  return [
    ...world.lawns.filter(l => l.house !== false).map(l => ({ box: [l.x - 5, l.z + l.d / 2 + 3, l.x + 5, l.z + l.d / 2 + 11] })),
    { box: [-4.5, 12.5, 4.5, 19.5] }, { box: [11, 12, 28, 20] },
    { box: [-98.5, -39.5, -89.5, -34.5] }, { box: [22, -101.5, 38, -94.5] },
  ];
}

export const neighborhood = { prepare, bed, column, decor, colliders, sites: w => w.sites };

export function register({ registries }) {
  registries.generators.register('maple-neighborhood', neighborhood);
}
