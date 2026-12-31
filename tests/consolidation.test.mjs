// What two games or two subsystems do alike is done in one place.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { game, engine, step, ROOT } from './helpers.mjs';
import { ContractBook } from '../engine/modules/contracts/ContractBook.js';
import { evaluate, describe } from '../engine/core/Conditions.js';
import { validateBundle } from '../engine/tools/GameValidator.js';

test('both road and lawn contracts are contract books, and only their games load the module', async () => {
  for (const [id, system] of [['snowbound', 'contracts'], ['grass-roots', 'lawns']]) {
    assert.ok((await game(id)).bundle.game.modules.includes('contracts'), id);
    assert.ok((await engine(id)).systems[system] instanceof ContractBook, id);
  }
});

test('material thrown back onto a lawn is owed before it pays again', async () => {
  const e = await engine('grass-roots'), L = e.systems.lawns, c = L.byId.get('starter'), w = e.world;
  e.newGame?.(); step(e, 2, 0.5);
  const idx = c.verts[Math.floor(c.verts.length / 2)], move = kg => w.sand[idx] += kg;
  L.grow = () => {};
  move(-20); step(e, 1, 0.5); const paid = e.wallet.balance; assert.ok(paid > 0);
  move(20); step(e, 1, 0.5);
  move(-20); step(e, 1, 0.5);
  assert.ok(e.wallet.balance - paid < 0.05, `paid again for the same clippings: ${e.wallet.balance - paid}`);
});

test('robots and drones count as machines', async () => {
  const e = await engine('fathomless'), T = e.systems.fleet.cfg.types;
  for (const [type, t] of Object.entries(T)) e.stats.addModifier({ stat: t.stat, op: 'override', value: 2, source: 't' + type });
  assert.equal(e.automation.count(), 2 * Object.keys(T).length);
  assert.equal(e.automation.count('auv'), 2);
  assert.ok(evaluate({ agents: '*', gte: 8 }, e));
  assert.match(describe({ agents: 'auv', gte: 2 }, e), /Survey drones/);
});

test('a condition may name a fleet unit', async () => {
  const { bundle, registries } = await game('fathomless'), b = structuredClone(bundle);
  b.objectives.push({ id: 'fleet-check', name: 'x', when: { agents: 'auv', gte: 1 } });
  assert.deepEqual(validateBundle(b, registries).errors.filter(x => /auv/.test(JSON.stringify(x))), []);
});

test('there is one esc() and one copy of each shared shader snippet', () => {
  const grep = re => execSync(`grep -rhE '${re}' engine games --include='*.js' || true`, { cwd: ROOT }).toString().trim().split('\n').filter(Boolean);
  for (const re of ['(const|function) esc\\b', '^vec2 cmul', '^float shoreDist', '^float rWin']) assert.equal(grep(re).length, 1, re);
});

test('the ocean view does not ask which renderer it has', () => {
  assert.doesNotMatch(readFileSync(`${ROOT}/engine/modules/ocean/render/OceanView.js`, 'utf8'), /\.tier\b/);
});
