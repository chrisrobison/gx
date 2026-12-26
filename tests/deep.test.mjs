// The deep: the submersible, the basins, the animals and the story down to the keystone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { engine, game, step, clone } from './helpers.mjs';
import { Engine } from '../engine/core/Engine.js';
import { validateBundle } from '../engine/tools/GameValidator.js';

const fresh = () => engine('fathomless');
const fit = (e, ...ids) => { for (const id of ids) assert.ok(e.tech.buy(id, { free: true }), id); };
const moor = (e, x, z) => { Object.assign(e.systems.expedition.boat, { x, z, v: 0, anchored: true }); };
// from the deck, walk to the crane and go down
function board(e) {
  const x = e.systems.expedition;
  x.enterDeck([-x.spec.beam / 2 + 0.6, 2]);
  assert.equal(x.action()?.id, 'launch-sub'); x.interact();
  assert.equal(x.mode, 'sub');
}
const descend = (e, seconds) => { const x = e.systems.expedition; x.intent.vertical = -1; step(e, seconds); x.intent.vertical = 0; };

test('the game still validates', async () => {
  const g = await game('fathomless'), r = validateBundle(g.bundle, g.registries);
  assert.deepEqual(r.errors, []); assert.deepEqual(r.warnings, []);
});

test('the basins put the story sites at their depths without moving the anchorage', async () => {
  const e = await fresh(), depth = (x, z) => -e.world.surfaceHeight(x, z);
  assert.ok(Math.abs(depth(-850, 1050) - 1320) < 8, `vents ${depth(-850, 1050)}`);
  assert.ok(Math.abs(depth(1250, 1300) - 3400) < 12, `trench ${depth(1250, 1300)}`);
  assert.ok(Math.abs(depth(46, 26) - 16) < 2 && Math.abs(depth(620, 610) - 96) < 2);
});

test('the submersible goes where a diver cannot, needs no air and stops at its rating', async () => {
  const e = await fresh(), x = e.systems.expedition;
  x.enterDeck([-x.spec.beam / 2 + 0.6, 2]);
  assert.notEqual(x.action()?.id, 'launch-sub', 'no submersible yet');
  fit(e, 'submersible'); moor(e, -850, 1050); board(e);
  descend(e, 220);
  assert.ok(Math.abs(x.depth() - 450) < 1, `${x.depth()}`);
  assert.ok(x.craft.limited);
  assert.equal(e.gauges.air, e.gaugeMax(e.gaugeDefs[0]));
  assert.equal(e.counters.rescues || 0, 0);
  // hoisted only near the boat and near the surface
  assert.equal(x.action(), null);
  x.intent.homing = true; step(e, 200); x.intent.homing = false;
  assert.equal(x.action()?.id, 'recover-sub'); x.interact(); assert.equal(x.mode, 'deck');
});

test('ballast makes the trench a short trip, down and back', async () => {
  const e = await fresh(), x = e.systems.expedition;
  fit(e, 'submersible', 'pressure-hull', 'bathyscaphe'); moor(e, 1250, 1300); board(e);
  descend(e, 110);
  assert.ok(x.depth() > 3300, `${x.depth()}`);
  assert.ok(x.craft.y > e.world.surfaceHeight(x.craft.x, x.craft.z), 'without hitting the floor');
  x.intent.homing = true; step(e, 140);
  assert.ok(x.depth() < 4, `${x.depth()}`);
});

test('a dive in the submersible survives a save', async () => {
  const e = await fresh(), x = e.systems.expedition;
  fit(e, 'submersible'); moor(e, 620, 640); board(e); descend(e, 30);
  const g = await game('fathomless'), r = new Engine(g.bundle, { registries: g.registries, state: clone(e.serialize()) });
  assert.equal(r.systems.expedition.mode, 'sub');
  assert.ok(Math.abs(r.systems.expedition.depth() - x.depth()) < 0.5);
});

test('animals live at their own depths, the same ones for the same seed, and are recorded once', async () => {
  const a = await fresh(), b = await fresh(), L = a.systems.life;
  const shallow = L.near(40, -8, 30, 60, 5), deep = L.near(-850, -1300, 1050, 60, 5);
  assert.deepEqual(shallow.map(s => [s.species.id, s.x, s.y]), b.systems.life.near(40, -8, 30, 60, 5).map(s => [s.species.id, s.x, s.y]));
  assert.ok(shallow.length > 10 && deep.length > 5);
  for (const c of [...shallow, ...deep]) {
    assert.ok(c.y < 0 && c.y >= a.world.surfaceHeight(c.x, c.z) - 0.01, `${c.species.id} is in the water`);
  }
  assert.ok(deep.some(c => c.species.id === 'tube-worm'), 'the vents have their own life');
  assert.ok(!shallow.some(c => ['angler', 'tube-worm', 'squid'].includes(c.species.id)));
  // point the camera at one and take its picture
  const x = a.systems.expedition, c = L.near(40, -8, 30, 60, a.time)[0];
  x.enterSwim(c.x, c.y, c.z + 4);
  x.intent.yaw = 0; x.intent.pitch = 0;
  const before = a.wallet.balance, first = L.photograph();
  assert.ok(first.ok && first.fresh, first.reason);
  assert.equal(a.wallet.balance, before + first.species.reward);
  const again = L.photograph();
  if (again.ok && again.species.id === first.species.id) assert.equal(a.wallet.balance, before + first.species.reward);
  const g = await game('fathomless'), r = new Engine(g.bundle, { registries: g.registries, state: clone(a.serialize()) });
  assert.deepEqual([...r.systems.life.documented], [...L.documented]);
});

test('the story runs from the Halcyon Star to the keystone', async () => {
  const e = await fresh(), x = e.systems.expedition, D = e.discoveries;
  e.dev().reveal('petrel'); step(e, 1);
  fit(e, 'echo-sounder', 'side-scan', 'submersible');
  moor(e, 620, 640); e.systems.chart.map(620, 610, 80, 2); step(e, 1);
  board(e);
  const use = (id, at) => {
    Object.assign(x.craft, { x: at[0], y: at[1], z: at[2], vx: 0, vy: 0, vz: 0 }); x.sync(); step(e, 1);
    const got = D.interact(id); assert.ok(got.ok, `${id}: ${got.reason}`); step(e, 1);
  };
  const s = D.position('halcyon'), safe = D.position('safe');
  use('halcyon', [s[0], s[1] + 8, s[2]]);
  use('safe', [safe[0], safe[1] + 2, safe[2]]);
  assert.ok(e.narrative.hasEntry('manifest'));
  assert.ok(x.depth() < 450);
  fit(e, 'pressure-hull');
  moor(e, -850, 1050);
  for (const id of ['vents', 'keystone']) { const p = D.position(id); use(id, [p[0], p[1] + 3, p[2]]); }
  assert.ok(e.narrative.isResolved('cargo') && e.objectives.isComplete('keystone'));
  assert.ok(x.depth() > 1200 && x.depth() < 1600);
});

test('hired divers fan and recover the same finds, and deliver them once', async () => {
  const e = await fresh(), F = e.systems.fleet, salvage = e.systems.salvage;
  assert.equal(F.deploy('diver', 46, 26), false, 'nobody hired');
  fit(e, 'hire-diver', 'hire-diver');
  const near = () => salvage.items().filter(it => Math.hypot(it.x - 46, it.z - 26) <= 90 && !it.needs && !it.load);
  const before = near().length;
  assert.ok(F.deploy('diver', 46, 26));
  step(e, 420, 1 / 10);
  const taken = before - near().length;
  assert.ok(taken >= 12, `${taken} recovered`);
  F.recall('diver');
  assert.equal(F.agents.length, 0);
  const lifted = Object.entries(e.counters).filter(([k]) => k.startsWith('salvaged:')).reduce((t, [, v]) => t + v, 0);
  assert.equal(e.counters['fleet:delivered'], lifted, 'everything lifted came aboard, once');
  assert.ok(salvage.items().some(it => it.id === 'petrel-bell'), 'the bell still needs a lift bag, or the player');
});

test('survey drones chart an area on their own', async () => {
  const e = await fresh(), C = e.systems.chart;
  fit(e, 'echo-sounder', 'side-scan', 'survey-drone');
  const before = C.grid.known;
  e.systems.fleet.deploy('auv', -300, 500);
  step(e, 1300, 1 / 10);
  assert.equal(e.systems.fleet.status('auv'), 'survey finished');
  assert.ok(C.grid.coverage(-300, 500, 250, 2) > 0.9, `${C.grid.coverage(-300, 500, 250, 2)}`);
  assert.ok(C.grid.known > before + 1000);
});

test('the support ship runs the workbench and sells, keeping what the story needs', async () => {
  const e = await fresh(), before = e.wallet.balance;
  e.wallet.earn(3000, 'test'); fit(e, 'support-ship');
  e.inventories.storage.add('resonator', 4, { force: true });
  e.processing.facility('workbench').input.add('copper-pipe', 5, { force: true });
  step(e, 90, 1 / 10);
  assert.ok(e.wallet.balance > before, 'it sold what it made');
  assert.equal(e.inventories.storage.amount('resonator'), 4);
  assert.equal(e.processing.facility('workbench').input.amount('copper-pipe'), 0);
});

test('the ending: four resonators raised by heavy robots, set in the Sounding', async () => {
  const e = await fresh(), x = e.systems.expedition, D = e.discoveries, F = e.systems.fleet;
  e.dev().reveal('keystone'); step(e, 1);
  fit(e, 'echo-sounder', 'side-scan', 'submersible', 'pressure-hull', 'bathyscaphe', 'support-ship', 'heavy-robot', 'heavy-robot');
  e.systems.chart.map(1250, 1300, 80, 2); step(e, 1);
  assert.ok(e.systems.chart.contacts.has('ring'));
  moor(e, 1250, 1300); F.deploy('heavy', 1250, 1300);
  step(e, 3600, 1 / 5);
  F.recall('heavy');
  assert.equal(e.inventories.storage.amount('resonator'), 4, 'all four raised');
  board(e);
  const p = D.position('sounding');
  Object.assign(x.craft, { x: p[0], y: p[1] + 4, z: p[2] + 4 }); x.sync(); step(e, 2);
  assert.ok(x.depth() > 3300 && x.depth() < 4200);
  const got = D.interact('sounding'); assert.ok(got.ok, got.reason); step(e, 2);
  assert.ok(e.narrative.isResolved('sounding') && e.objectives.isComplete('sounding'));
  assert.equal(e.inventories.storage.amount('resonator'), 0);
});

test('the fleet survives a save and carries on the same', async () => {
  const a = await fresh();
  fit(a, 'hire-diver'); a.systems.fleet.deploy('diver', 46, 26); step(a, 30);
  const g = await game('fathomless'), b = new Engine(g.bundle, { registries: g.registries, state: clone(a.serialize()) });
  assert.equal(b.systems.fleet.agents.length, 1);
  step(a, 120); step(b, 120);
  assert.equal(b.counters.salvaged || 0, a.counters.salvaged || 0);
});
