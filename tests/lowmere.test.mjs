import test from 'node:test';
import assert from 'node:assert/strict';
import { engine, step } from './helpers.mjs';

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
  assert.ok(water(e, 'home') > before[0] * 0.95 && water(e, 'meadow') > before[1] * 0.95, 'nothing drains by itself');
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

test('a ditch to the drain empties the puddle, opens the meadow and uncovers the post', async () => {
  const e = await dry(), strokes = cutDitch(e, 'home');
  assert.ok(strokes > 20 && strokes < 200, `${strokes} strokes`);
  step(e, 120, 0.1);
  assert.equal(e.flags['drained:home'], true, `home ${Math.round(e.systems.parcels.byId.get('home').clear * 100)}% dry, ${Math.round(water(e, 'home'))} L left`);
  assert.ok(e.wallet.balance > 30, `paid ${e.wallet.balance}`);
  assert.ok(e.systems.parcels.byId.get('meadow').active);
  assert.ok(e.discoveries.stateIndex('boundary-post') >= 2);
});

test('a longer ditch drains the meadow', async () => {
  const e = await dry(); cutDitch(e, 'home'); step(e, 120, 0.1);
  const strokes = cutDitch(e, 'meadow');
  assert.ok(strokes > 100 && strokes < 900, `${strokes} strokes`);
  step(e, 300, 0.1);
  assert.equal(e.flags['drained:meadow'], true, `meadow ${Math.round(e.systems.parcels.byId.get('meadow').clear * 100)}% dry, ${Math.round(water(e, 'meadow'))} L left`);
});

test('a saved game keeps its water, ditch and tool', async () => {
  const e = await dry(); cutDitch(e, 'home'); step(e, 5, 0.1);
  const save = JSON.parse(JSON.stringify(e.makeSave()));
  const f = await engine('lowmere', { state: save.state });
  assert.equal(f.systems.hands.tool, 'spade');
  assert.ok(Math.abs(water(f, 'home') - water(e, 'home')) < 1);
  step(e, 30, 0.1); step(f, 30, 0.1);
  assert.ok(Math.abs(water(f, 'home') - water(e, 'home')) < 5, 'runs on the same way');
});
