// Headless tests for the ocean modules and Fathomless: waves, seabed, the world adapter,
// vehicles, the expedition's transitions, saves and renderer capability detection.
import test from 'node:test';
import assert from 'node:assert/strict';
import { engine, game, step, clone, sink } from './helpers.mjs';
import { Engine } from '../engine/core/Engine.js';
import { dominantModes, WaveModel, specParams, generateCascade, depthAttenuation } from '../engine/modules/ocean/sim/WaveSpectrum.js';
import { skyState } from '../engine/modules/ocean/sim/Celestial.js';
import { Bathymetry } from '../engine/modules/ocean/sim/Bathymetry.js';
import { CurrentField } from '../engine/modules/ocean/sim/CurrentField.js';
import { assertWorldAdapter } from '../engine/world/WorldContract.js';
import { validateBundle } from '../engine/tools/GameValidator.js';
import { chooseTier } from '../engine/modules/ocean/render/capabilities.js';
import { buildTile, OceanTerrain } from '../engine/modules/ocean/render/OceanTerrain.js';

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

const items = (e, prefix) => e.systems.salvage.items().filter(i => i.id.startsWith(prefix));
const swimTo = (e, it, dy = 0.8) => e.systems.expedition.enterSwim(it.x, it.y + dy, it.z + 0.6);

test('finds are placed by the seed, and buried ones have to be fanned free', async () => {
  const e = await fresh(), x = e.systems.expedition, S = e.systems.salvage;
  assert.deepEqual(S.items(), (await fresh()).systems.salvage.items());
  const it = items(e, 'petrel-debris').find(i => e.world.surfaceHeight(i.x, i.z) - i.y > 0.25);
  assert.ok(it && !S.uncovered(it));
  swimTo(e, it, 1.2); x.intent.yaw = 0; x.intent.pitch = -0.95; x.intent.dig = true;
  const sediment = () => [...e.world.mods.values()].reduce((t, m) => t + [...m.values()].reduce((a, b) => a + b, 0), 0);
  for (let i = 0; i < 600 && !S.uncovered(it); i++) e.update(1 / 30);
  x.intent.dig = false;
  assert.ok(S.uncovered(it), 'uncovered within 20 s by hand');
  assert.ok(Math.abs(sediment()) < 1e-6, 'sand is moved, not destroyed');
});

test('a find goes from the sand to the bag, the workbench, the buyer and the wallet', async () => {
  const e = await fresh(), x = e.systems.expedition, S = e.systems.salvage;
  const it = items(e, 'reef-drift')[0]; swimTo(e, it);
  assert.equal(S.interact().ok, true);
  assert.equal(e.inventories.carried.amount(it.resource), 1);
  assert.ok(!S.items().some(i => i.id === it.id));
  x.enterDeck([0, 4]);
  assert.ok(e.inventories.carried.isEmpty(), 'unloaded on boarding');
  const recipe = [...e.processing.recipes.values()].find(r => it.resource in r.inputs);
  const workbench = e.processing.facility('workbench');
  assert.equal(workbench.input.amount(it.resource), 1);
  if (recipe.inputs[it.resource] === 1) { assert.equal(e.processing.enqueue('workbench', recipe.id), 1); step(e, recipe.duration + 1); }
  const money = e.wallet.balance;
  e.processing.sellList('buyer', 'all');
  for (const [r, q] of workbench.input.entries()) e.processing.sell('buyer', r, q, workbench.input);
  assert.ok(e.wallet.balance > money);
});

test('gear changes what the diver can do', async () => {
  const e = await fresh(), x = e.systems.expedition, S = e.systems.salvage;
  const bell = items(e, 'petrel-bell')[0]; swimTo(e, bell, 0.6);
  assert.match(S.interact().reason, /lift bag/);
  e.wallet.earn(100000); e.inventories.storage.add('brass', 50, { force: true }); e.inventories.storage.add('copper', 50, { force: true });
  assert.equal(e.tech.buy('liftbag'), false, 'the dredge comes first');
  for (const id of ['dredge', 'liftbag', 'mesh-bag', 'tank', 'wetsuit']) assert.equal(e.tech.buy(id), true, id);
  assert.equal(S.interact().ok, true);
  assert.equal(e.inventories.carried.amount('ships-bell'), 1);
  assert.equal(e.stats.get('depthRating'), 48);
  assert.equal(e.stats.get('airSupply'), 200);
});

test('the first suit does not reach the cargo spill; the wetsuit does', async () => {
  const e = await fresh(), x = e.systems.expedition;
  const it = items(e, 'cargo-spill').sort((a, b) => a.y - b.y)[0];
  assert.ok(-it.y > 38, `spill at ${-it.y} m`);
  x.enterSwim(it.x, -20, it.z); x.intent.vertical = -1; step(e, 25);
  assert.ok(x.depth() <= 30.1);
  e.wallet.earn(1000); e.inventories.storage.add('brass', 3, { force: true }); e.tech.buy('wetsuit'); e.gauges.air = 1000;
  x.enterSwim(it.x, -20, it.z);
  step(e, 25);
  assert.ok(x.depth() > 37, `depth ${x.depth()}`);
});

test('air runs down with depth, comes back at the surface, and running out leaves the bag behind', async () => {
  const e = await fresh(), x = e.systems.expedition, S = e.systems.salvage, A = e.systems.air;
  assert.ok(A.rate(25, false) > A.rate(5, false) && A.rate(5, true) > A.rate(5, false) && A.rate(0.5, false) === 0);
  e.inventories.carried.add('brass-fitting', 2);
  x.enterSwim(46, -10, 30); step(e, 10);
  const low = e.gauges.air; assert.ok(low < 70, `air ${low}`);
  x.enterSwim(46, -0.2, 30); step(e, 5);
  assert.equal(e.gauges.air, e.stats.get('airSupply'));
  x.enterSwim(46, -12, 30); e.gauges.air = 0.5; step(e, 1);
  assert.equal(x.mode, 'deck'); assert.equal(e.counters.rescues, 1);
  assert.ok(e.inventories.carried.isEmpty()); assert.equal(S.bags.length, 1);
  swimTo(e, S.bags[0]); assert.equal(S.interact().ok, true);
  assert.equal(e.inventories.carried.amount('brass-fitting'), 2); assert.equal(S.bags.length, 0);
});

test('a load slows the diver', async () => {
  const run = async load => { const e = await fresh(), x = e.systems.expedition; e.inventories.carried.add('brass-fitting', load); x.enterSwim(200, -5, 200); x.intent.forward = 1; step(e, 4); return 200 - x.diver.z; };
  assert.ok(await run(9) < await run(0) * 0.85);
});

test('renewable finds come back somewhere else; the wreck debris does not', async () => {
  const e = await fresh(), S = e.systems.salvage;
  const a = items(e, 'reef-drift')[0], b = items(e, 'petrel-debris').find(i => S.uncovered(i));
  swimTo(e, a); S.interact(); swimTo(e, b); assert.equal(S.interact().ok, true);
  e.systems.expedition.enterDeck([0, 4]);
  step(e, 500, 1);
  const again = items(e, a.id).find(i => i.id === a.id);
  assert.ok(again && Math.hypot(again.x - a.x, again.z - a.z) > 0.5);
  assert.ok(!items(e, b.id).some(i => i.id === b.id));
});

test('salvage, air, gear and money survive a save', async () => {
  const g = await game('fathomless'), e = await fresh(), x = e.systems.expedition, S = e.systems.salvage;
  const it = items(e, 'reef-drift')[1]; swimTo(e, it); S.interact();
  e.wallet.earn(500); e.tech.buy('tank');
  x.enterSwim(46, -12, 30); step(e, 8); S.drop(46, 30); e.inventories.carried.add('copper-pipe', 1);
  const save = JSON.parse(JSON.stringify(e.makeSave())), r = new Engine(g.bundle, { registries: g.registries, state: save.state, seed: e.seed });
  assert.deepEqual(r.systems.salvage.items(), S.items());
  assert.equal(r.gauges.air, e.gauges.air);
  assert.equal(r.wallet.balance, e.wallet.balance);
  assert.equal(r.stats.get('airSupply'), 200);
  assert.equal(r.inventories.carried.amount('copper-pipe'), 1);
});

test('the sea floor holds enough to buy every piece of gear', async () => {
  const e = await fresh(), price = id => e.catalog.value(id), chart = e.systems.chart;
  // chart a kilometre around the anchorage with sonar, as a player buying the gear would
  for (let z = -700; z <= 700; z += 120) for (let x = -700; x <= 700; x += 120) chart.map(x, z, 75, 2);
  let worth = chart.contacts.size ? e.inventories.storage.amount('chart-sheet') * price('chart-sheet') : 0;
  for (const it of e.systems.salvage.items()) {
    const r = [...e.processing.recipes.values()].find(q => it.resource in q.inputs);
    const out = r ? Object.entries(r.outputs).reduce((t, [id, q]) => t + q * price(id), 0) / r.inputs[it.resource] : price(it.resource);
    worth += Math.max(out, price(it.resource)) * it.qty;
  }
  // survey contracts are paid once, on top of what lies in the sand
  const contracts = e.systems.chart.cfg.contracts.reduce((t, c) => t + c.reward, 0);
  const cost = [...e.tech.nodes.values()].reduce((t, n) => t + Object.entries(n.cost || {}).reduce((s, [k, v]) => s + (k === 'credits' ? v : v * price(k)), 0), 0);
  console.log(`# one sweep of the sea floor is worth ${Math.round(worth)}, all gear costs ${cost}, contracts pay ${contracts}`);
  assert.ok(worth * 2 + contracts + 250 > cost, 'two sweeps are enough');
});

test('digging rebuilds terrain in place, without ever falling back to coarser ground', async () => {
  const e = await fresh(), drawn = [], r = { mesh: data => ({ data }), deleteMesh() {}, draw: m => drawn.push([...T.tiles.values()].find(t => t.mesh === m).size) };
  const T = new OceanTerrain(r, e.world), eye = [46, -12, 30], sizes = () => [...drawn].sort((a, b) => a - b);
  for (let i = 0; i < 40; i++) T.draw(eye, [0, 0, -1], 0);
  drawn.length = 0; T.draw(eye, [0, 0, -1], 0); const settled = sizes();
  for (let i = 0; i < 30; i++) {                      // the ground changes before every frame
    e.world.extract({ point: [46, e.world.surfaceHeight(46, 30), 30], radius: 2, amount: 20 });
    drawn.length = 0; T.draw(eye, [0, 0, -1], 0);
    assert.deepEqual(sizes(), settled, `frame ${i}`);
  }
  // and the tile under the digging keeps up
  const under = [...T.tiles.values()].find(t => t.size === 32 && t.x <= 46 && 46 < t.x + 32 && t.z <= 30 && 30 < t.z + 32);
  assert.ok(T.frame - under.built < 10, `rebuilt ${T.frame - under.built} frames ago`);
});

test('a better suit brings word of the cargo spill', async () => {
  const e = await fresh(); step(e, 1);
  assert.ok(!e.narrative.hasEntry('spill'));
  e.wallet.earn(1000); e.inventories.storage.add('brass', 3, { force: true }); e.tech.buy('wetsuit'); step(e, 1);
  assert.ok(e.narrative.hasEntry('spill'));
});
