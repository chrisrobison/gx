// Loads a game folder (game.json + the definition files it names) and its extension modules.
// Works in the browser (fetch + dynamic import) and in Node (fs + file URLs).

import { createRegistries } from './Registry.js';
import { HeightfieldWorld } from '../world/HeightfieldWorld.js';
import { FreeSpaceWorld } from '../world/FreeSpaceWorld.js';
import { noiseField } from '../world/generators.js';
import { OceanWorld } from '../world/OceanWorld.js';
import { Sea } from '../simulation/Sea.js';
import { Expedition } from '../simulation/Expedition.js';
import { Water } from '../simulation/Water.js';
import { Survey } from '../simulation/Survey.js';
import { Marine } from '../simulation/Marine.js';
import { Fleet } from '../simulation/Fleet.js';
import { Salvage } from '../simulation/Salvage.js';
import { Air } from '../simulation/Air.js';

export const DEFINITION_FILES = ['resources', 'technology', 'recipes', 'discoveries', 'narrative', 'objectives', 'automation', 'assets'];
const EMPTY = { resources: [], technology: { tracks: [], nodes: [], equipment: [] }, recipes: { facilities: [], recipes: [] }, discoveries: { discoveries: [] }, narrative: {}, objectives: [], automation: { agents: [] }, assets: {} };

export const join = (base, rel) => (rel.startsWith('/') || /^[a-z]+:/i.test(rel) ? rel : base.replace(/\/?$/, '/') + rel.replace(/^\.\//, ''));

export async function loadBundle(base, readJSON) {
  const game = await readJSON(join(base, 'game.json'));
  const bundle = { game, base };
  for (const k of DEFINITION_FILES) {
    const rel = game.definitions?.[k];
    try { bundle[k] = rel ? await readJSON(join(base, rel)) : structuredClone(EMPTY[k]); }
    catch (err) { throw new Error(`${game.id}: could not load ${k} from ${rel}: ${err.message}`); }
  }
  return bundle;
}

// Registries with the engine's built-in world adapters, then each game extension's register().
// An extension module exports `register(api)`; api = { registries, saves, bundle }.
export async function loadExtensions(bundle, importer, extra = {}) {
  const registries = createRegistries();
  registries.worlds.register('heightfield', HeightfieldWorld);
  registries.worlds.register('free-space', FreeSpaceWorld);
  registries.generators.register('noise-field', noiseField);
  registries.worlds.register('ocean', OceanWorld);
  registries.systems.register('sea', Sea);
  registries.systems.register('expedition', Expedition);
  registries.systems.register('salvage', Salvage);
  registries.systems.register('air', Air);
  registries.systems.register('water', Water);
  registries.systems.register('chart', Survey);
  registries.systems.register('life', Marine);
  registries.systems.register('fleet', Fleet);
  const api = { registries, bundle, legacySaves: [], ...extra };
  for (const rel of bundle.game.extensions || []) {
    const mod = await importer(join(bundle.base, rel));
    if (typeof mod.register !== 'function') throw new Error(`${rel} does not export register(api)`);
    await mod.register(api);
  }
  return { registries, legacySaves: api.legacySaves };
}

export async function loadGameNode(dir) {
  const fs = await import('node:fs/promises'), url = await import('node:url'), path = await import('node:path');
  const base = path.resolve(dir);
  const bundle = await loadBundle(base, async p => JSON.parse(await fs.readFile(p, 'utf8')));
  const ext = await loadExtensions(bundle, p => import(url.pathToFileURL(p).href));
  return { bundle, ...ext };
}

export async function loadGameBrowser(base) {
  const bundle = await loadBundle(base, async p => {
    let response = await fetch(p);
    // Static hosting can briefly return a gateway or service error during startup.
    for (const delay of [250, 750]) {
      if (![502, 503, 504].includes(response.status)) break;
      await new Promise(resolve => setTimeout(resolve, delay));
      response = await fetch(p, { cache: 'reload' });
    }
    if (!response.ok) throw new Error(`${response.status} ${p}`);
    return response.json();
  });
  const ext = await loadExtensions(bundle, p => import(new URL(p, location.href).href));
  return { bundle, ...ext };
}
