import test from 'node:test';
import assert from 'node:assert/strict';
import { engine, game, clone } from './helpers.mjs';
import { Engine } from '../engine/core/Engine.js';
import { SaveManager, SaveError } from '../engine/core/SaveManager.js';

function storage() {
  const data = new Map();
  return { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
}

test('startup recovers from parse and world restoration errors without overwriting the save', async () => {
  const g = await game('grass-roots'), original = await engine('grass-roots');
  const store = storage(), manager = new SaveManager({ gameId: original.id, seed: original.seed, storage: store });
  const factory = state => new Engine(g.bundle, { registries: g.registries, state });
  for (const corrupt of ['{bad-json', JSON.stringify({ ...original.makeSave(), state: { ...original.serialize(), world: { kind: 'heightfield', size: -1 } } })]) {
    store.setItem(manager.key(), corrupt);
    const loaded = manager.loadEngine(factory);
    assert.equal(loaded.hasSave, false);
    assert.equal(loaded.engine.time, 0);
    assert.equal(loaded.recovery.text, corrupt);
    assert.ok(loaded.recovery.message);
    assert.equal(store.getItem(manager.key()), corrupt);
    assert.ok(manager.preserveRecovery(corrupt));
    manager.write(loaded.engine);
    assert.equal(store.getItem(manager.key('recovery')), corrupt);
    assert.equal(manager.loadEngine(factory).hasSave, true);
  }
});

test('save validation rejects invalid time, versions and technology levels', async () => {
  const e = await engine('trillion-grains'), manager = new SaveManager({ gameId: e.id, seed: e.seed });
  for (const mutate of [s => s.state.time = -1, s => s.state.time = Infinity, s => s.formatVersion = NaN, s => s.state.tech.levels = null, s => s.state.tech.levels = { 'tool-1': -2 }]) {
    const save = clone(e.makeSave()); mutate(save);
    assert.throws(() => manager.parse(save), SaveError);
  }
});

test('recovery backup reports unavailable or full storage', () => {
  const manager = new SaveManager({ storage: { setItem() { throw new Error('quota'); } } });
  assert.equal(manager.preserveRecovery('original'), false);
});
