import test from 'node:test';
import assert from 'node:assert/strict';
import { engine, step } from './helpers.mjs';
import { HOLLOWS } from '../games/lowmere/extensions/valley.js';

const water = (e, id) => { const P = e.systems.parcels; return P.massOf(P.byId.get(id)); };
const dry = async () => { const e = await engine('lowmere'); step(e, 1, 0.1); return e; };
const soilTotal = e => { let s = 0; for (let i = 0; i < e.world.NV; i++) if (!e.world.isEdge(i)) s += e.world.sand[i]; return s; };
// dig the surveyed ditch of a parcel by hand, then let it run
function cutDitch(e, id, limit = 3000) {
  const H = e.systems.hands, c = e.systems.parcels.byId.get(id);
  e.tech.buy('spade-shovel', { free: true }); H.setTool('spade');
  let strokes = 0;
  for (let cut = H.nextCut(c); cut && strokes < limit; cut = H.nextCut(c)) {
    e.player.yaw = cut.yaw; e.player.position = [cut.point[0], cut.point[1], cut.point[2]];
    assert.ok(e.playerExtract({ point: cut.point }).total > 0, 'the shovel bites'); strokes++; step(e, 0.5, 0.1);
  }
  return strokes;
}

test('both parcels start under water and stay there', async () => {
  const e = await dry(), before = [water(e, 'home'), water(e, 'meadow')];
  assert.ok(before[0] > 8000, `home holds ${before[0]} L`);
  assert.ok(before[1] > 60000, `meadow holds ${before[1]} L`);
  step(e, 120, 0.1);
  assert.ok(water(e, 'home') > before[0] && water(e, 'meadow') > before[1], 'nothing drains by itself, and the springs add to it');
});

test('a bucket takes exactly what it carries, and the pump house pays for it', async () => {
  const e = await dry(), before = water(e, 'home');
  const got = e.playerExtract({ point: [0, 2.3, 22] });
  assert.ok(Math.abs(got.total - 10) < 0.01, `filled ${got.total}`);
  assert.ok(Math.abs(before - water(e, 'home') - got.total) < 0.2);
  assert.equal(e.playerExtract({ point: [0, 2.3, 22] }).reason, 'full');
  e.player.position = [...e.processing.facility('pump-house').def.position]; step(e, 0.2, 0.1);
  assert.equal(e.inventories.carried.amount('water'), 0);
  assert.ok(e.wallet.balance >= 1, `paid ${e.wallet.balance}`);
});

test('spoil is thrown clear and no soil is lost', async () => {
  const e = await dry(), H = e.systems.hands;
  e.tech.buy('spade-shovel', { free: true }); H.setTool('spade');
  const before = soilTotal(e), y = e.world.surfaceHeight(0, 30); e.player.yaw = Math.PI;
  for (let i = 0; i < 10; i++) e.playerExtract({ point: [0, y, 30] });
  assert.ok(e.world.surfaceHeight(0, 30) < y - 0.1, 'a hole');
  assert.ok(Math.abs(soilTotal(e) - before) < 1e-3);
  assert.equal(e.inventories.carried.amount('soil'), 0);
});

const dryness = (e, id) => { const c = e.systems.parcels.byId.get(id); return `${id} ${Math.round(c.clear * 100)}% dry, ${Math.round(water(e, id))} L`; };
// dig the spring head out and let the cap go in
function cap(e, id) {
  const P = e.systems.parcels, c = P.byId.get(id);
  e.systems.hands.setTool('spade');
  for (let cut = P.headCut(c), n = 0; cut && n < 100; cut = P.headCut(c), n++) {
    e.player.position = [...cut.point]; assert.ok(e.playerExtract(cut).total > 0); step(e, 0.5, 0.1);
  }
  for (const node of ['spade-drainer', 'cap-home', 'cap-' + id]) if (!e.tech.has(node)) e.tech.buy(node, { free: true });
  step(e, 1, 0.1);
}

test('a ditch holds the puddle down, but the spring keeps running until it is capped', async () => {
  const e = await dry(), strokes = cutDitch(e, 'home');
  assert.ok(strokes > 50 && strokes < 300, `${strokes} strokes`);
  step(e, 180, 0.1);
  assert.equal(e.flags['held:home'], true, dryness(e, 'home'));
  assert.ok(!e.flags['drained:home'], 'not finished while the spring runs');
  assert.ok(e.systems.parcels.byId.get('meadow').active, 'the estate offers the meadow');
  assert.ok(e.discoveries.stateIndex('boundary-post') >= 2);
  const W = e.systems.water, at = W.spring('home');
  assert.ok(W.d[at.i] > 0, 'water at the spring head');
  cap(e, 'home'); step(e, 60, 0.1);
  assert.equal(at.off, true);
  assert.equal(e.flags['drained:home'], true, dryness(e, 'home'));
});

test('the spring basin still fills a bucket after the ditch has done its work', async () => {
  const e = await dry(); cutDitch(e, 'home'); step(e, 180, 0.1);
  e.systems.hands.setTool('pail');
  const { x, z } = HOLLOWS.home.spring;
  for (let i = 0; i < 3; i++) {
    assert.ok(e.playerExtract({ point: [x, 2, z] }).total > 5, `bucket ${i + 1}`);
    e.inventories.carried.remove('water', 10); step(e, 10, 0.1);
  }
});

test('without a ditch the cap will not go in', async () => {
  const e = await dry();
  e.tech.buy('spade-shovel', { free: true }); cap(e, 'home');
  assert.equal(e.systems.parcels.byId.get('home').capped, false);
});

test('bailing a sprung puddle does not earn estate money twice', async () => {
  const e = await dry(), c = e.systems.parcels.byId.get('home');
  for (let i = 0; i < 20; i++) { e.playerExtract({ point: [0, 2.3, 22] }); e.inventories.carried.remove('water', 10); step(e, 10, 0.1); }
  assert.ok(c.paid < 0.05, `paid ${c.paid}`);
});

test('a longer ditch and a cap drain the meadow', async () => {
  const e = await dry(); cutDitch(e, 'home'); step(e, 180, 0.1);
  e.tech.buy('spade-drainer', { free: true });
  const strokes = cutDitch(e, 'meadow');
  assert.ok(strokes > 80 && strokes < 900, `${strokes} strokes`);
  step(e, 700, 0.1);
  assert.equal(e.flags['held:meadow'], true, dryness(e, 'meadow'));
  cap(e, 'meadow'); step(e, 120, 0.1);
  assert.equal(e.flags['drained:meadow'], true, dryness(e, 'meadow'));
});

test('a saved game keeps its water, ditch and tool', async () => {
  const e = await dry(); cutDitch(e, 'home'); step(e, 5, 0.1);
  e.systems.parcels.byId.get('home').capped = true; e.systems.parcels.plug();
  const save = JSON.parse(JSON.stringify(e.makeSave()));
  const f = await engine('lowmere', { state: save.state });
  assert.equal(f.systems.hands.tool, 'spade');
  assert.equal(f.systems.water.spring('home').off, true, 'a capped spring stays capped');
  assert.ok(Math.abs(water(f, 'home') - water(e, 'home')) < 1);
  step(e, 30, 0.1); step(f, 30, 0.1);
  assert.ok(Math.abs(water(f, 'home') - water(e, 'home')) < 5, 'runs on the same way');
});
