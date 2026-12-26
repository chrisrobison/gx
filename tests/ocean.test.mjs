// Headless tests for the ocean modules and Fathomless: waves, seabed, the world adapter,
// vehicles, the expedition's transitions, saves and renderer capability detection.
import test from 'node:test';
import assert from 'node:assert/strict';
import { engine, game, step, clone, sink } from './helpers.mjs';
import { Engine } from '../engine/core/Engine.js';
import { dominantModes, WaveModel, specParams, generateCascade, depthAttenuation } from '../engine/math/WaveSpectrum.js';
import { skyState } from '../engine/math/Celestial.js';
import { Bathymetry } from '../engine/world/Bathymetry.js';
import { CurrentField } from '../engine/world/CurrentField.js';
import { assertWorldAdapter } from '../engine/world/WorldContract.js';
import { validateBundle } from '../engine/tools/GameValidator.js';
import { chooseTier } from '../engine/rendering/ocean/capabilities.js';
import { buildTile } from '../engine/rendering/ocean/OceanTerrain.js';

const sea = { wind: 7, windTh: 0.3, swellH: 0.9, swellT: 12, swellTh: 1.1 };
const fresh = () => engine('fathomless');

test('the wave spectrum is deterministic and keeps the sea state it was asked for', () => {
  const a = dominantModes(sea, 64, 128), b = dominantModes(sea, 64, 128);
  assert.deepEqual(a, b);
  assert.equal(a.modes.length, 64);
  assert.ok(a.stats.hs > 0.8 && a.stats.hs < 2.5, `significant height ${a.stats.hs}`);
  assert.ok(dominantModes({ ...sea, wind: 20, swellH: 2.4 }, 64, 128).stats.hs > a.stats.hs * 2);
});

test('CPU waves are the same waves as the FFT surface', () => {
  // the inverse FFT of one cascade at time 0, at a few texels, against the same modes summed directly
  const N = 32, c = 1, L = 187, dk = 2 * Math.PI / L, g = generateCascade(specParams(sea), c, N);
  const shift = L / (2 * N);
  for (const [px, pz] of [[0, 0], [5, 9], [31, 17]]) {
    let fft = 0, direct = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4, kx = (x - N / 2) * dk, kz = (y - N / 2) * dk;
      const h = [g.data[i] + g.data[i + 2], g.data[i + 1] + g.data[i + 3]], ph = 2 * Math.PI * (x * px + y * pz) / N, sign = (px + pz) % 2 ? -1 : 1;
      fft += sign * (h[0] * Math.cos(ph) - h[1] * Math.sin(ph));
      const a = 2 * Math.hypot(g.re[y * N + x], g.im[y * N + x]);
      if (a) direct += a * Math.cos(kx * (px * L / N + shift) + kz * (pz * L / N + shift) + Math.atan2(g.im[y * N + x], g.re[y * N + x]) - (kx + kz) * shift);
    }
    assert.ok(Math.abs(fft - direct) < 1e-4, `${fft} vs ${direct}`);
  }
});

test('wave motion dies away with depth, short waves first', () => {
  assert.ok(depthAttenuation(10, 10) < 0.01 && depthAttenuation(10, 200) > 0.7);
  const m = new WaveModel({ N: 128 }); m.set(sea);
  const speed = d => { let s = 0; for (let t = 0; t < 20; t++) s += Math.hypot(...m.orbitalVelocity(3, d, 4, t)); return s; };
  assert.ok(speed(0) > speed(5) && speed(5) > speed(30) && speed(200) < speed(0) * 0.05);
});

test('currents are deterministic, divergence free in the plane and weaker at depth', () => {
  const c = new CurrentField({ mean: [0, 0], seed: 5 }), d = new CurrentField({ mean: [0, 0], seed: 5 });
  assert.deepEqual(c.at(40, 3, 90), d.at(40, 3, 90));
  const e = 1, x = 130, z = -77, div = (c.at(x + e, 0, z)[0] - c.at(x - e, 0, z)[0] + c.at(x, 0, z + e)[2] - c.at(x, 0, z - e)[2]) / (2 * e);
  assert.ok(Math.abs(div) < 2e-3, `divergence ${div}`);
  assert.ok(Math.hypot(...c.at(x, 300, z)) < Math.hypot(...c.at(x, 0, z)));
});

test('the sun is up at noon and gone at midnight', () => {
  assert.ok(skyState(12).sun[1] > 0.9 && skyState(12).night < 0.01);
  assert.ok(skyState(0).sun[1] < 0 && skyState(0).night > 0.99);
});

test('islands continue below the waterline into a shelf and the deep', async () => {
  const { bundle } = await game('fathomless');
  const w = bundle.game.world, b = new Bathymetry({ seed: 1961, islands: w.islands, features: w.features }), I = w.islands[0];
  assert.ok(b.height(I.x, I.z) > 6, 'hill');
  const south = d => b.height(I.x, I.z + I.R + d);
  assert.ok(south(20) < -1 && south(20) > -8, 'lagoon');
  assert.ok(south(300) < south(40), 'shelf falls away');
  assert.ok(b.height(0, 9000) < -1000, 'deep sea');
  // the narrative sites are level and reachable whatever the seed
  for (const seed of [1, 7, 1961, 123456]) {
    const s = new Bathymetry({ seed, islands: w.islands, features: w.features }), y = s.height(46, 26);
    assert.ok(y < -14 && y > -18, `wreck site at ${y} for seed ${seed}`);
  }
  const again = new Bathymetry({ seed: 1961, islands: w.islands, features: w.features });
  for (let i = 0; i < 50; i++) assert.equal(again.height(i * 37, i * -53), b.height(i * 37, i * -53));
});

test('terrain tiles are deterministic and fit 16-bit indices', async () => {
  const e = await fresh(), a = buildTile(e.world, 0, 0, 64), b = buildTile(e.world, 0, 0, 64);
  assert.deepEqual(a.data, b.data);
  assert.ok(a.data.length / 9 < 65536 && Math.max(...a.idx) < a.data.length / 9);
});

test('the ocean world honours the world contract and only stores what changed', async () => {
  const e = await fresh(), w = e.world;
  assertWorldAdapter(w);
  assert.deepEqual(w.serialize(), { kind: 'ocean', chunks: {} });
  const hit = w.raycast([10, 5, 10], [0, -1, 0], 100);
  assert.ok(hit && Math.abs(hit.point[1] - w.surfaceHeight(10, 10)) < 0.1);
  const before = w.surfaceHeight(100, 100), r = w.extract({ point: [100, before, 100], radius: 3, amount: 500 }), out = sink();
  assert.ok(r.removed.sediment > 499 && w.surfaceHeight(100, 100) < before);
  out.add('sediment', r.removed.sediment);
  w.deposit([140, 0, 100], out.got);
  assert.ok(w.surfaceHeight(140, 100) > -100);
  const saved = clone(w.serialize()), h = w.surfaceHeight(100, 100);
  w.restore({ kind: 'ocean', chunks: {} });
  assert.equal(w.surfaceHeight(100, 100), before);
  w.restore(saved);
  assert.ok(Math.abs(w.surfaceHeight(100, 100) - h) < 1e-9);
  assert.throws(() => w.restore({ kind: 'heightfield' }));
  assert.throws(() => w.restore({ kind: 'ocean', chunks: { '0,0': [[99999, 1]] } }));
});

test('the Fathomless definitions validate', async () => {
  const g = await game('fathomless'), r = validateBundle(g.bundle, g.registries);
  assert.deepEqual(r.errors, []);
});

test('the expedition moves between helm, deck, water and shore', async () => {
  const e = await fresh(), x = e.systems.expedition, p = e.player.position;
  assert.equal(x.mode, 'helm');
  const start = [...p];
  x.intent.forward = 1; step(e, 3); x.intent.forward = 0;
  assert.ok(p[2] < start[2] - 5, 'the boat goes forward (north)');
  x.interact(); assert.equal(x.mode, 'deck'); assert.equal(x.boat.anchored, true);
  x.intent.yaw = Math.PI; x.intent.forward = 1; step(e, 3); x.intent.forward = 0;
  assert.equal(x.action().id, 'dive');
  x.interact(); assert.equal(x.mode, 'swim'); assert.equal(e.counters.dives, 1);
  x.intent.vertical = -1; step(e, 3); x.intent.vertical = 0;
  assert.ok(x.depth() > 3, `depth ${x.depth()}`);
  const deep = x.depth(); step(e, 2);
  assert.ok(Math.abs(x.depth() - deep) < 1.5, 'depth hold keeps the diver roughly level');
  x.intent.homing = true; step(e, 40); x.intent.homing = false;
  assert.equal(x.action()?.id, 'board', 'the return assist reaches the ladder');
  x.interact(); assert.equal(x.mode, 'deck');
});

test('a diver stops at the depth rating and at the sea floor, and cannot swim through the wreck', async () => {
  const e = await fresh(), x = e.systems.expedition, w = e.world;
  x.enterSwim(300, -1, 600); e.stats.base.depthRating = 30;
  assert.ok(w.surfaceHeight(300, 600) < -35);
  x.intent.vertical = -1; step(e, 40);
  assert.ok(x.depth() <= e.stats.get('depthRating') + 0.01 && x.depth() > e.stats.get('depthRating') - 1.5, `depth ${x.depth()}`);
  x.enterSwim(60, -3, 60); step(e, 20);
  assert.ok(x.diver.y >= w.surfaceHeight(x.diver.x, x.diver.z) + 0.44);
  const wreck = w.structure('petrel'), box = wreck.boxes[0], pos = [box.x, box.y, box.z];
  assert.equal(w.collideSphere(pos, null, 0.45), true);
  assert.equal(w.collideSphere(pos, null, 0.449), false, 'pushed clear');
});

test('a boat does not drive up the beach, and the player can land and walk back', async () => {
  const e = await fresh(), x = e.systems.expedition, I = e.world.def.islands[0];
  x.boat.x = I.x; x.boat.z = I.z + I.R + 60; x.intent.yaw = x.boat.yaw = 0; x.intent.forward = 1;
  step(e, 40); x.intent.forward = 0;
  assert.ok(e.world.surfaceHeight(x.boat.x, x.boat.z) < -0.6, 'still afloat');
  assert.ok(x.boat.z < I.z + I.R + 25, 'but close in');
  x.interact(); assert.equal(x.mode, 'deck');
  x.local = [0, -4]; assert.equal(x.action().id, 'ashore');
  x.interact(); assert.equal(x.mode, 'walk'); assert.equal(e.counters.landings, 1);
  x.intent.forward = 1; step(e, 6); x.intent.forward = 0;
  assert.ok(e.world.surfaceHeight(x.walker.x, x.walker.z) > 1, 'walked up the beach');
  x.intent.yaw = Math.PI; x.intent.forward = 1; step(e, 20); x.intent.forward = 0;
  assert.equal(x.mode, 'swim', 'walking into deep water becomes swimming');
});

test('the wreck story can be completed from the water and the shore', async () => {
  const e = await fresh(), x = e.systems.expedition, D = e.discoveries;
  const visit = (id, off = [0, 0.3, 0]) => {
    const p = e.world.sitePosition(D.site(id));
    if (id === 'camp') x.enterWalk(p[0] + 1, p[2] + 1);
    else { x.enterSwim(p[0] + off[0], p[1] + off[1], p[2] + off[2]); }
    step(e, 0.5);
    assert.ok(D.interactables(e.player.position).some(i => i.id === id), `${id} is in reach at ${e.player.position}`);
    assert.equal(D.interact(id).ok, true);
  };
  visit('logbook'); visit('disc'); visit('petrel'); visit('camp');
  step(e, 1);
  assert.equal(D.stateName('petrel'), 'understood');
  assert.equal(e.counters.dives, 3);
});

test('saving and loading restores the boat, the diver, the weather and the sea floor', async () => {
  const g = await game('fathomless'), e = await fresh(), x = e.systems.expedition;
  x.intent.forward = 1; x.intent.strafe = 0.5; step(e, 4); x.intent.forward = x.intent.strafe = 0;
  e.systems.sea.change('squall'); step(e, 5);
  e.world.extract({ point: [20, 0, 20], radius: 3, amount: 300 });
  x.enterSwim(30, -4, 10); step(e, 1);
  const save = JSON.parse(JSON.stringify(e.makeSave())), r = new Engine(g.bundle, { registries: g.registries, state: save.state, seed: e.seed });
  assert.deepEqual(r.systems.expedition.serialize(), x.serialize());
  assert.equal(r.systems.sea.state.cur, 'squall');
  assert.ok(Math.abs(r.systems.sea.height(10, 10) - e.systems.sea.height(10, 10)) < 1e-6);
  assert.ok(Math.abs(r.world.surfaceHeight(20, 20) - e.world.surfaceHeight(20, 20)) < 1e-9);
  // and both carry on identically
  step(e, 5); step(r, 5);
  e.player.position.forEach((v, i) => assert.ok(Math.abs(v - r.player.position[i]) < 0.02, `axis ${i}: ${v} vs ${r.player.position[i]}`));
});

test('the same seed gives the same expedition', async () => {
  const run = async () => { const e = await fresh(), x = e.systems.expedition; x.intent.forward = 1; x.intent.strafe = 0.3; step(e, 700, 0.1); return [e.player.position, e.systems.sea.serialize()]; };
  assert.deepEqual(await run(), await run());
});

test('the renderer tier follows what the device can do', () => {
  const good = { webgl2: true, floatTargets: true, floatLinear: true, maxTextures: 16 };
  assert.equal(chooseTier(good).tier, 'full');
  assert.equal(chooseTier(good).fft, 256);
  assert.equal(chooseTier({ ...good, touch: true }).fft, 128);
  assert.equal(chooseTier({ ...good, floatTargets: false }).tier, 'lite');
  assert.equal(chooseTier({ ...good, webgl2: false }).tier, 'lite');
  assert.equal(chooseTier(good, 'lite').tier, 'lite');
});
