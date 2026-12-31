// The modules a game can name in game.json "modules". This table is all the core knows about them:
// what each provides (so a missing one can be named) and how to load it. A module's code is
// imported only for games that list it.
//
// <id>/module.js exports register(registries), which must run in Node, and optionally
// browser() => import('./browser.js'), whose install(registries) adds views and controllers.

export const MODULES = {
  heightfield: { provides: { worlds: ['heightfield'], generators: ['noise-field'] }, load: () => import('./heightfield/module.js') },
  'free-space': { provides: { worlds: ['free-space'] }, load: () => import('./free-space/module.js') },
  ground: { provides: { controllers: ['ground'] }, load: () => import('./ground/module.js') },
  flight: { provides: { controllers: ['flight'] }, load: () => import('./flight/module.js') },
  water: { requires: ['heightfield'], provides: { systems: ['water'] }, load: () => import('./water/module.js') },
  contracts: { requires: ['heightfield'], provides: {}, load: () => import('./contracts/module.js') },
  ocean: { provides: { worlds: ['ocean'], controllers: ['ocean'], renderers: ['ocean'], systems: ['sea', 'expedition', 'salvage', 'air', 'chart', 'life', 'fleet'] }, load: () => import('./ocean/module.js') },
};

// the module that provides registries.<kind> id, if any
export const providerOf = (kind, id) => Object.keys(MODULES).find(m => MODULES[m].provides[kind]?.includes(id));

export async function loadModules(ids, registries, { browser = false } = {}) {
  for (const id of ids) {
    const entry = MODULES[id];
    if (!entry) throw new Error(`Unknown module "${id}" (${Object.keys(MODULES).join(', ')})`);
    for (const r of entry.requires || []) if (!ids.includes(r)) throw new Error(`Module "${id}" needs "${r}" listed in "modules" too`);
    const mod = await entry.load();
    mod.register(registries);
    if (browser && mod.browser) (await mod.browser()).install(registries);
  }
}
