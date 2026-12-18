// Shared helpers for the node:test suites.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGameNode } from '../engine/core/GameLoader.js';
import { Engine } from '../engine/core/Engine.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cache = new Map();

// Loads a game's definitions once per test file; returns a fresh Engine every call.
export async function game(id) {
  if (!cache.has(id)) cache.set(id, await loadGameNode(path.join(ROOT, 'games', id)));
  return cache.get(id);
}
export async function engine(id, opts = {}) {
  const g = await game(id);
  return new Engine(g.bundle, { registries: g.registries, ...opts });
}
export const clone = o => JSON.parse(JSON.stringify(o));
export const step = (e, seconds, dt = 1 / 30) => { for (let t = 0; t < seconds; t += dt) e.update(dt); };
// an inventory-like sink with unlimited room
export const sink = () => { const got = {}; return { got, freeCapacity: () => ({ quantity: Infinity, mass: Infinity, volume: Infinity }), add: (r, q) => { got[r] = (got[r] || 0) + q; return q; } }; };
export const total = o => Object.values(o).reduce((a, b) => a + b, 0);
