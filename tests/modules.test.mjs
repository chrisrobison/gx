// The engine is composed per game: the core never imports a module, and a game gets only what
// its "modules" list names.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { game, ROOT, clone } from './helpers.mjs';
import { MODULES } from '../engine/modules/index.js';
import { validateBundle } from '../engine/tools/GameValidator.js';

const games = JSON.parse(fs.readFileSync(path.join(ROOT, 'games/index.json'), 'utf8')).map(g => g.id);

test('the core reaches no module through static imports', () => {
  const seen = new Set(), queue = ['engine/Game.js', 'engine/core/Engine.js', 'engine/core/GameLoader.js'].map(f => path.join(ROOT, f));
  while (queue.length) {
    const file = queue.pop(); if (seen.has(file)) continue; seen.add(file);
    for (const [, spec] of fs.readFileSync(file, 'utf8').matchAll(/^\s*(?:import|export)\s+(?:[^'"(]*?\sfrom\s+)?['"](\.[^'"]+)['"]/gm)) queue.push(path.resolve(path.dirname(file), spec));
  }
  const inModules = [...seen].map(f => path.relative(ROOT, f)).filter(f => /^engine\/modules\/[^/]+\//.test(f));
  assert.deepEqual(inModules, []);
  assert.ok(seen.size > 20, `walked only ${seen.size} files`);
});

test('each game gets the worlds and systems of its listed modules and no others', async () => {
  for (const id of games) {
    const { bundle, registries } = await game(id), mods = bundle.game.modules;
    const provided = kind => mods.flatMap(m => MODULES[m].provides[kind] || []);
    assert.deepEqual(registries.worlds.ids(), provided('worlds'), id);
    assert.ok(provided('worlds').includes(bundle.game.world.adapter), id);
    assert.ok(provided('controllers').includes(bundle.game.player.controller), id);
    for (const system of provided('systems')) assert.ok(registries.systems.has(system), `${id}: ${system}`);
  }
});

test('a missing module is reported by name', async () => {
  const { bundle, registries } = await game('example-snowfield');
  const b = { ...bundle, game: clone(bundle.game) };
  b.game.modules = ['heightfield'];
  assert.match(validateBundle(b, registries).errors.join('\n'), /add "ground" to "modules"/);
});
