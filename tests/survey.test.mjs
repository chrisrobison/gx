// The survey chart: instruments, contacts, contracts, chart sheets and the search for the
// Halcyon Star. All headless.
import test from 'node:test';
import assert from 'node:assert/strict';
import { engine, game, step, clone } from './helpers.mjs';
import { Engine } from '../engine/core/Engine.js';
import { SurveyGrid } from '../engine/modules/ocean/sim/SurveyGrid.js';

const fresh = () => engine('fathomless');
const fit = (e, ...ids) => { for (const id of ids) assert.ok(e.tech.buy(id, { free: true }), id); };
// put the boat somewhere and let the instruments look
const sail = (e, x, z) => { Object.assign(e.systems.expedition.boat, { x, z, v: 0 }); e.systems.expedition.mode = 'helm'; e.systems.chart.sweep(); };
const lawnmower = (e, cx, cz, r, gap) => { for (let z = cz - r; z <= cz + r; z += gap) for (let x = cx - r; x <= cx + r; x += gap) sail(e, x, z); };

test('the survey grid keeps the best look at each cell and survives a round trip', () => {
  const g = new SurveyGrid(10), flat = () => -25;
  const n = g.reveal(0, 0, 30, 1, flat);
  assert.ok(n > 20 && g.levelAt(0, 0) === 1 && g.levelAt(100, 0) === 0);
  assert.equal(g.reveal(0, 0, 30, 1, flat), 0, 'nothing new the second time');
  g.reveal(0, 0, 12, 3, flat);
  assert.equal(g.levelAt(0, 0), 3); assert.equal(g.known, n, 'looking better is not looking further');
  assert.equal(g.coverage(0, 0, 25, 1), 1); assert.ok(g.coverage(0, 0, 25, 2) < 0.6);
  g.reveal(-900, -900, 15, 2, flat);
  const h = new SurveyGrid(10); h.restore(clone(g.serialize()));
  assert.equal(h.known, g.known); assert.equal(h.levelAt(-900, -900), 2); assert.deepEqual(h.get(0, 0), { level: 3, depth: 25 });
});

test('a better sounder maps a wider strip and only sonar shows what lies on the bottom', async () => {
  const e = await fresh(), S = e.systems.chart;
  const start = S.grid.known;
  sail(e, 400, 0); const lead = S.grid.known - start;
  fit(e, 'echo-sounder'); sail(e, 400, 200); const echo = S.grid.known - start - lead;
  assert.ok(echo > lead * 4, `${echo} cells against ${lead}`);
  lawnmower(e, 0, 0, 700, 80);
  assert.equal(S.contacts.size, 0, 'soundings alone show depths, not shapes');
  fit(e, 'side-scan'); lawnmower(e, 0, 0, 700, 130);
  assert.ok(S.contacts.size >= 8, `${S.contacts.size} contacts`);
  for (const c of S.contacts.values()) assert.ok(c.depth > 5, 'nothing turns up on dry land');
});

test('a contact is the same for the same seed, holds finds, and diving on it marks it visited', async () => {
  const a = await fresh(), b = await fresh();
  for (const e of [a, b]) { fit(e, 'echo-sounder', 'side-scan'); lawnmower(e, 0, 0, 500, 130); }
  assert.deepEqual([...a.systems.chart.contacts], [...b.systems.chart.contacts]);
  const c = [...a.systems.chart.contacts.values()].find(c => c.depth < 30), x = a.systems.expedition;
  assert.ok(c, 'something within a first diver\'s reach');
  const finds = a.systems.salvage.items().filter(i => i.id.startsWith(c.id + '/'));
  assert.ok(finds.length >= 3);
  sail(a, c.x + 40, c.z);
  x.enterSwim(c.x, a.world.surfaceHeight(c.x, c.z) + 3, c.z); a.systems.chart.sweep();
  assert.ok(a.systems.chart.contacts.get(c.id).visited);
  assert.equal(a.counters.visited, 1);
  // what was taken stays taken after a save, and the chart comes back
  const it = finds[0]; a.systems.salvage.state.set(it.id, { gen: 0, gone: a.time });
  const g = await game('fathomless'), r = new Engine(g.bundle, { registries: g.registries, state: clone(a.serialize()) });
  assert.equal(r.systems.chart.contacts.size, a.systems.chart.contacts.size);
  assert.equal(r.systems.chart.grid.known, a.systems.chart.grid.known);
  const left = r.systems.salvage.items().filter(i => i.id.startsWith(c.id + '/'));
  assert.equal(left.length, finds.length - 1);
});

test('charting pays: sheets to sell and contracts from the harbour office', async () => {
  const e = await fresh(), before = e.wallet.balance;
  fit(e, 'echo-sounder');
  lawnmower(e, 20, 20, 130, 40);
  step(e, 1);
  assert.ok(e.counters['contract:anchorage'] === 1, 'the anchorage contract');
  assert.equal(e.wallet.balance, before + 180);
  step(e, 2); assert.equal(e.wallet.balance, before + 180, 'paid once');
  const sheets = e.inventories.storage.amount('chart-sheet');
  assert.ok(sheets >= 1);
  e.processing.sell('buyer', 'chart-sheet', Infinity, e.inventories.storage);
  assert.equal(e.wallet.balance, before + 180 + sheets * 35);
});

test('the metal detector finds what is under the sand', async () => {
  const e = await fresh(), x = e.systems.expedition, s = e.systems.salvage;
  const it = s.items().find(i => !s.uncovered(i));
  x.enterSwim(it.x + 5, it.y + 2, it.z);
  assert.equal(e.systems.chart.ping(), null, 'no detector, no ping');
  fit(e, 'detector');
  const hit = e.systems.chart.ping();
  assert.ok(hit && hit.distance < 8 && hit.strength > 0);
});

test('the search for the Halcyon Star: the Petrel points the way and sonar finds her', async () => {
  const e = await fresh();
  e.dev().reveal('petrel'); e.dev().reveal('logbook'); e.dev().reveal('disc'); e.dev().reveal('camp'); step(e, 2);
  assert.ok(e.narrative.isResolved('petrel'));
  assert.ok(e.narrative.hasEntry('soundings'), 'the clue that says where to look');
  fit(e, 'echo-sounder'); sail(e, 620, 610); step(e, 1);
  assert.equal(e.discoveries.stateName('halcyon'), 'hidden', 'soundings are not enough');
  fit(e, 'side-scan'); sail(e, 600, 600); step(e, 2);
  assert.ok(e.discoveries.stateIndex('halcyon') >= 1 && e.discoveries.stateName('halcyon') !== 'investigated');
  assert.ok(e.narrative.isResolved('halcyon') && e.objectives.isComplete('find-halcyon'));
  assert.ok(-e.world.surfaceHeight(620, 610) > e.stats.get('depthRating') && -e.world.surfaceHeight(620, 610) > 75, 'beyond any diver');
});

test('a save from before there was a chart still loads', async () => {
  const e = await fresh(), state = clone(e.serialize()); delete state.systems.chart;
  const g = await game('fathomless'), r = new Engine(g.bundle, { registries: g.registries, state });
  assert.ok(r.systems.chart.grid.known > 0);
});
