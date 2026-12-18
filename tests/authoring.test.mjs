// A third game made only from definition files (no extension module) runs on the same engine.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateBundle } from '../engine/tools/GameValidator.js';
import { EconomySimulator } from '../engine/tools/EconomySimulator.js';
import { game, engine } from './helpers.mjs';

test('example-snowfield: definitions only, valid, playable headlessly to its story ending', async () => {
  const g = await game('example-snowfield');
  assert.equal(g.bundle.game.extensions, undefined);
  assert.deepEqual(validateBundle(g.bundle, g.registries).errors, []);
  const e = await engine('example-snowfield');
  assert.ok(e.world.getRemainingResources().snow > 1e6);
  const r = new EconomySimulator(g.bundle, g.registries, { strategy: 'balanced', maxHours: 0.75 }).run();
  assert.ok(r.timeline[0].t < 120, 'first upgrade within two minutes');
  assert.ok(r.milestones.some(m => m.kind === 'mystery' && m.id === 'the-hump'));
});
