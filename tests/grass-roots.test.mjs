import test from 'node:test';
import assert from 'node:assert/strict';
import { game, engine, step, clone } from './helpers.mjs';
import { Engine } from '../engine/core/Engine.js';
import { HeightfieldView } from '../engine/rendering/HeightfieldView.js';
import { EconomySimulator } from '../engine/tools/EconomySimulator.js';
import { validateBundle } from '../engine/tools/GameValidator.js';

const GR = 'grass-roots';
const pointOf = (w, i) => [-w.HALF + (i % w.N) * w.CELL, 0, -w.HALF + ((i / w.N) | 0) * w.CELL];
const sandSum = w => { let n = 0; for (let i = 0; i < w.NV; i++) if (!w.isEdge(i)) n += w.sand[i]; return n; };

test('grass-roots definitions validate', async () => {
  const g = await game(GR);
  const result = validateBundle(g.bundle, g.registries);
  assert.deepEqual(result.errors, [], result.errors.join('\n'));
});

test('the Grass Roots view builds finite outer terrain with a column-only generator', async () => {
  const e = await engine(GR);
  const renderer = {
    buffer() {},
    setMaterialPalette() {},
    mesh(vertices) { return vertices; },
  };
  const view = new HeightfieldView({ engine: e, renderer });
  assert.ok(view.outer.length > 0);
  assert.ok(view.outer.every(Number.isFinite));
});

test('the neighborhood is deterministic and every contract owns a real lawn', async () => {
  const a = await engine(GR), b = await engine(GR);
  assert.equal(a.world.lawns.length, 5);
  assert.equal(a.systems.lawns.list.length, 5);
  for (let i = 0; i < a.world.NV; i += 17) assert.equal(a.world.sand[i], b.world.sand[i]);
  for (const c of a.systems.lawns.list) {
    assert.ok(c.verts.length >= 30, `${c.def.id} only has ${c.verts.length} lawn vertices`);
    assert.ok(c.mass > 0, `${c.def.id} has no grass`);
  }
});

test('mowing an active lawn pays by the kilogram and fills the clipping bag', async () => {
  const e = await engine(GR), L = e.systems.lawns, c = L.byId.get('starter'), w = e.world;
  assert.ok(c.active);
  const idx = c.verts[c.verts.length >> 1], p = pointOf(w, idx);
  e.player.position = [p[0], w.surfaceHeight(p[0], p[2] + 3), p[2] + 3];
  let got = 0;
  for (let i = 0; i < 30; i++) got += e.playerExtract({ point: p }).total || 0;
  assert.ok(got > 20);
  assert.ok(e.inventories.carried.amount('grass-clippings') > 20);
  const before = e.wallet.balance;
  step(e, 0.6, 0.2);
  const paid = e.wallet.balance - before;
  assert.ok(paid > got * c.def.rate * 0.95, `paid ${paid} for ${got}`);
  assert.ok(paid < got * c.def.rate * 1.08 + 0.1, `overpaid ${paid} for ${got}`);
  assert.ok(e.counters['grass:mowed'] >= got * 0.95);
});

test('grass regrows but never exceeds the configured lawn height', async () => {
  const e = await engine(GR), L = e.systems.lawns, c = L.byId.get('starter'), w = e.world;
  const idx = c.verts[c.verts.length >> 1], p = pointOf(w, idx);
  e.player.position = [p[0], w.surfaceHeight(p[0], p[2] + 2), p[2] + 2];
  for (let i = 0; i < 20; i++) e.playerExtract({ point: p });
  const low = w.sand[idx];
  step(e, 120, 0.5);
  assert.ok(w.sand[idx] > low, 'the cut lawn grew');
  step(e, 7200, 1);
  assert.ok(w.sand[idx] <= c.lawn.depth * w.K + 1e-6, 'growth is capped');
});

test('buying route contracts activates new lawns', async () => {
  const e = await engine(GR), L = e.systems.lawns;
  assert.equal(L.byId.get('corner').active, false);
  e.tech.buy('mower-gas', { free: true });
  e.tech.buy('contract-corner', { free: true });
  step(e, 1, 0.25);
  assert.equal(L.byId.get('corner').active, true);
});

test('a hired crew mows an active lawn and delivers clippings', async () => {
  const e = await engine(GR);
  for (const id of ['mower-gas', 'mower-commercial', 'hire-crew']) e.tech.buy(id, { free: true });
  assert.equal(e.automation.count('crew-member'), 1);
  step(e, 240, 0.25);
  assert.ok((e.counters['grass:mowed'] || 0) > 40, 'the crew mowed grass');
  assert.ok((e.counters['contracts:earned'] || 0) > 0, 'crew work earned contract revenue');
});

test('save and restore preserve grass, contracts and revenue', async () => {
  const g = await game(GR), e = await engine(GR);
  e.tech.buy('mower-gas', { free: true });
  e.tech.buy('contract-corner', { free: true });
  step(e, 20, 0.25);
  const save = clone(e.makeSave());
  const e2 = new Engine(g.bundle, { registries: g.registries, state: clone(save.state) });
  assert.ok(Math.abs(sandSum(e2.world) - sandSum(e.world)) < 1e-6);
  assert.equal(e2.systems.lawns.byId.get('corner').active, true);
  assert.equal(e2.wallet.balance, e.wallet.balance);
  step(e, 30, 0.25); step(e2, 30, 0.25);
  assert.ok(Math.abs(sandSum(e2.world) - sandSum(e.world)) < 1e-5);
  assert.ok(Math.abs(e2.wallet.balance - e.wallet.balance) < 1e-6);
});

test('the balanced simulator reaches powered mowing and a second contract without deadlocking', async () => {
  const g = await game(GR);
  const sim = new EconomySimulator(g.bundle, g.registries, { strategy: 'balanced', maxHours: 2 });
  const report = sim.run();
  const at = id => report.milestones.find(m => m.id === id)?.t ?? Infinity;
  assert.ok(at('first-cut') < 120, `first cut at ${at('first-cut')}`);
  assert.ok(at('first-upgrade') < 3700, `gas mower at ${at('first-upgrade')}`);
  assert.ok(report.firstBought['contract-corner'] < 4200, 'second contract purchased');
});
