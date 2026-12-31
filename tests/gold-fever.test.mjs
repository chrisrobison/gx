// Gold Fever: geology, gold accounting, prospecting, machines, story and saves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { game, engine, step, clone } from './helpers.mjs';
import { Engine } from '../engine/core/Engine.js';
import { EconomySimulator } from '../engine/tools/EconomySimulator.js';
import { validateBundle } from '../engine/tools/GameValidator.js';
import { nearestOnPath, nearWater } from '../games/gold-fever/extensions/geology.js';

const GF = 'gold-fever';
const goldOf = (e, res) => Object.entries(res).reduce((t, [r, q]) => t + q * (e.catalog.get(r)?.contains?.gold || 0), 0);
const worldGold = e => goldOf(e, e.world.getRemainingResources());
const inv = (e, i) => goldOf(e, i.serialize());
const holds = e => [...e.processing.facilities.values()].reduce((t, f) => t + inv(e, f.input), 0);
// every gram is somewhere: in the ground, carried (by you or a machine), stored, waiting in a hold,
// sold, or declared lost by a recipe
const cargo = e => e.automation.agents.reduce((t, a) => t + inv(e, a.cargo), 0);
const soldGold = e => Object.entries(e.counters).filter(([k]) => k.startsWith('sold:')).reduce((t, [k, q]) => t + q * (e.catalog.get(k.slice(5))?.contains?.gold || 0), 0);
// inputs leave a hold when a job starts, so work in progress counts too
const inProcess = e => [...e.processing.facilities.values()].reduce((t, f) => t + f.queue.reduce((u, j) => u + (j.total - j.done) * goldOf(e, e.processing.recipes.get(j.recipe).inputs), 0), 0);
const ledger = e => worldGold(e) + inv(e, e.inventories.carried) + inv(e, e.inventories.storage) + holds(e) + cargo(e) + inProcess(e) + (e.__lost || 0) + soldGold(e);
function trackLosses(e) { e.__lost = 0; e.events.on('facility:produced', ({ recipe, batches }) => { const r = e.processing.recipes.get(recipe); e.__lost += (r.losses?.gold || 0) * batches; }); }
const unlimited = { quantity: 1e12, mass: 1e12, volume: 1e12 };
const vertexOf = (w, x, z) => w.vertexAt(x, z);
const pointOf = (w, i) => [-w.HALF + (i % w.N) * w.CELL, 0, -w.HALF + ((i / w.N) | 0) * w.CELL];
function findColumn(e, pred) { const w = e.world; for (let i = 0; i < w.NV; i++) { if (w.isEdge(i)) continue; const col = w.strata.column(i); if (pred(col, i)) return i; } return -1; }

test('the definitions validate, and every recipe balances its gold', async () => {
  const g = await game(GF);
  const r = validateBundle(g.bundle, g.registries);
  assert.deepEqual(r.errors, []);
  // the validator checks content accounting; check a sample by hand as well
  const rc = g.bundle.recipes.recipes.find(x => x.id === 'wash-pan-gravel-high'), R = id => g.bundle.resources.find(x => x.id === id);
  const content = list => Object.entries(list).reduce((t, [k, q]) => t + q * (R(k).contains?.gold || 0), 0);
  assert.ok(Math.abs(content(rc.inputs) - content(rc.outputs) - (rc.losses?.gold || 0)) < 1e-9);
  // evidence is never sellable
  for (const res of g.bundle.resources) if (res.keep) assert.equal(res.sellable, false, res.id);
});

test('geology is deterministic from the seed, and every seed has every story site within reach', async () => {
  const a = await engine(GF, { seed: 7 }), b = await engine(GF, { seed: 7 }), c = await engine(GF, { seed: 8 });
  assert.deepEqual(Array.from(a.world.strata.amt.subarray(0, 50000)), Array.from(b.world.strata.amt.subarray(0, 50000)));
  assert.deepEqual(Array.from(a.world.strata.mat), Array.from(b.world.strata.mat));
  assert.notDeepEqual(Array.from(a.world.strata.mat), Array.from(c.world.strata.mat));
  for (const seed of [1, 2, 3, 1849, 99991]) {
    const e = await engine(GF, { seed }), w = e.world;
    // the camp is pinned: facilities sit on level ground beside the river
    assert.ok(Math.abs(w.surfaceHeight(6, 207)) < 0.3, `assay office level (seed ${seed})`);
    assert.ok(w.valley.dist(-11, 226) < w.valley.width(226) / 2 + 6, `wash station by the water (seed ${seed})`);
    for (const d of e.discoveries.defs.values()) {
      const s = e.discoveries.site(d.id); assert.ok(s, `${d.id} placed (seed ${seed})`);
      assert.ok(w.inBounds(s.x, s.z, 12), `${d.id} inside the valley (seed ${seed})`);
    }
    // the mother lode holds high-grade ore for every seed
    const ml = e.discoveries.site('mother-lode'), col = w.strata.column(w.vertexAt(ml.x, ml.z));
    assert.ok(col.some(l => l.resource === 'high-grade-ore' && l.thickness > 1), `mother lode ore (seed ${seed})`);
    assert.ok(worldGold(e) > 1000000, `enough gold for the economic victory (seed ${seed})`);
  }
});

test('gold follows the river: bends and Alder Creek are rich, much of the valley is barren', async () => {
  const e = await engine(GF), w = e.world, v = w.valley, gold = id => e.catalog.get(id).contains?.gold || 0;
  let near = 0, nearN = 0, far = 0, farN = 0, barren = 0, floor = 0, creek = 0, creekN = 0;
  for (let i = 0; i < w.NV; i++) {
    if (w.isEdge(i)) continue;
    const [x, , z] = pointOf(w, i), col = w.strata.column(i), d = v.dist(x, z) - v.width(z) / 2;
    const placer = col.filter(l => ['gravel-low', 'gravel-medium', 'gravel-high', 'black-sand', 'river-sand'].includes(l.resource));
    const m = placer.reduce((t, l) => t + l.thickness, 0), g = placer.reduce((t, l) => t + l.thickness * gold(l.resource), 0);
    if (m <= 0) continue;
    const grade = g / m;
    const creekD = Math.min(nearestOnPath(v.alder, x, z).d, nearestOnPath(v.mill, x, z).d);
    if (d < 25) { near += grade; nearN++; } else if (d > 60 && creekD > 20) { far += grade; farN++; }
    if (d < 60) { floor++; if (grade <= 0.06) barren++; }
    if (e.world.valley.alder && d > 30) { const q = Math.hypot(x - v.sites.cabin[0], z - v.sites.cabin[1]); if (q < 40) { creek += grade; creekN++; } }
  }
  assert.ok(near / nearN > 3 * (far / farN), `richer by the river (${(near / nearN).toFixed(3)} vs ${(far / farN).toFixed(3)})`);
  assert.ok(barren / floor > 0.15, `much of the valley floor is poor (${(barren / floor * 100).toFixed(0)}%)`);
  assert.ok(creek / creekN > 0.2, 'Alder Creek carries rich gravel');
});

test('extraction keeps grades apart, respects tools and capacity, and conserves everything', async () => {
  const e = await engine(GF), w = e.world;
  // a column with high-grade gravel at the surface
  const i = findColumn(e, col => col[0]?.resource === 'gravel-high' && col[0].thickness > 0.3);
  assert.ok(i >= 0);
  const p = pointOf(w, i), before = w.remainingTotal(), g0 = worldGold(e);
  const r = e.extractInto(e.inventories.carried, { point: p, amount: 50, radius: 0.5, capabilities: e.playerCapabilities() });
  const carried = e.inventories.carried.serialize();
  assert.ok(r.total > 0 && r.total <= 8 + 1e-9, 'never more than the small sack holds');
  assert.ok((carried['gravel-high'] || 0) > 0, 'the grade is kept');
  assert.ok(Math.abs(before - w.remainingTotal() - r.total) < 1e-6, 'mass conserved');
  assert.ok(Math.abs(g0 - worldGold(e) - inv(e, e.inventories.carried)) < 1e-9, 'gold conserved');
  // clay needs a shovel, rock a pick, high-grade ore a rock drill (checked on the vertex itself;
  // a scoop's kernel also reaches its neighbours)
  for (const [mat, stat, need] of [['clay', 'digPower', 2], ['rock', 'rockPower', 1], ['high-grade-ore', 'rockPower', 2]]) {
    const j = findColumn(e, col => col.some(l => l.resource === mat));
    assert.ok(j >= 0, mat);
    // clear what lies above it
    while (w.strata.top(j).resource !== mat) w.strata.take(j, w.strata.top(j).amount, () => 9, null, {});
    const weak = w.strata.accessible(j, () => 0, null);
    assert.equal(weak.amount, 0, `${mat} blocks a pan`);
    assert.deepEqual(weak.blocked, { [stat]: need });
    assert.deepEqual(w.materialAt(pointOf(w, j)).requires, { [stat]: need }, 'the HUD readout names the requirement');
    const removed = {}; w.strata.take(j, 5, k => (k === stat ? need : 9), null, removed);
    assert.ok((removed[mat] || 0) > 0, `${mat} with the right tool`);
    const less = {}; w.strata.take(j, 5, k => (k === stat ? need - 1 : 9), null, less);
    assert.equal(less[mat] || 0, 0, `${mat} not with a lesser tool`);
  }
});

test('digging depletes a deposit: what is gone stays gone', async () => {
  const e = await engine(GF), w = e.world;
  const i = findColumn(e, col => col.length >= 2 && col[0].resource === 'gravel-medium'), p = pointOf(w, i);
  let n = 0; for (; n < 2000; n++) { const r = w.extract({ point: p, amount: 30, radius: 0.5, capabilities: () => 9, limit: unlimited }); if (!r.removed || !Object.keys(r.removed).length) break; }
  assert.ok(n < 2000);
  assert.equal(w.strata.total(i), 0);
  assert.equal(w.extract({ point: p, amount: 30, radius: 0.5, capabilities: () => 9, limit: unlimited }).reason, 'empty');
  const s = e.makeSave(), e2 = new Engine((await game(GF)).bundle, { registries: (await game(GF)).registries, state: clone(s.state) });
  assert.equal(e2.world.strata.total(i), 0, 'a reload does not regenerate depleted ground');
});

test('processing: yields per method, tailings caught once, creek panning declares its losses', async () => {
  const e = await engine(GF); trackLosses(e);
  const P = e.processing, st = e.inventories.storage;
  st.add('gravel-high', 20, { force: true });
  P.enqueue('wash-station', 'wash-pan-gravel-high', 10); step(e, 10);
  const gold = st.amount('gold-dust') + st.amount('gold-nuggets');
  assert.ok(Math.abs(gold - 20 * 1.2 * 0.6) < 1e-6, `pan recovers 60% (${gold})`);
  assert.ok(Math.abs(st.amount('tailings') * 2 - 20 * 1.2 * 0.4) < 1e-6, 'the rest stays in the tailings');
  // tailings rewash: half recovered once, half declared lost, nothing left to rewash
  e.tech.buy('processing-rocker-box', { free: true }); e.tech.buy('processing-sluice-box', { free: true });
  st.add('tailings', 80 - st.amount('tailings'), { force: true });
  const before = st.amount('gold-dust');
  P.enqueue('wash-station', 'rewash-sluice-tailings', 2); step(e, 5);
  assert.ok(Math.abs(st.amount('gold-dust') - before - 80) < 1e-6, 'rewash recovers half of 160 g');
  assert.equal(st.amount('tailings'), 0);
  assert.ok(Math.abs(e.__lost - 80) < 1e-6, 'the other half is a declared loss');
  const rewash = P.recipes.get('rewash-sluice-tailings');
  assert.ok(!('tailings' in rewash.outputs), 'rewashing cannot feed itself');
  // creek panning: same recovery, no tailings, the miss is a declared loss
  const creek = P.recipes.get('creek-pan-gravel-high');
  assert.ok(creek.losses.gold > 0 && !('tailings' in creek.outputs));
});

test('a whole delivery is accounted for, gram by gram, through washing, milling, refining and sale', async () => {
  const e = await engine(GF); trackLosses(e);
  for (const id of ['processing-rocker-box', 'processing-sluice-box', 'processing-long-tom', 'power-steam-engine', 'processing-stamp-mill', 'processing-refinery']) e.tech.buy(id, { free: true });
  const w = e.world, start = ledger(e);
  // dig with a strong tool everywhere near camp and on the mother lode, deliver everything
  const caps = k => 9, pts = [[-16, 0, 166], [-10, 0, 150], [3, 0, 140], [w.sites['mother-lode'][0], 0, w.sites['mother-lode'][1]]];
  for (const p of pts) for (let k = 0; k < 40; k++) { const r = e.extractInto(e.inventories.carried, { point: p, amount: 400, radius: 2, capabilities: caps }); if (e.inventories.carried.isFull() || !r.total) { e.processing.deposit('wash-station', e.inventories.carried); e.processing.deposit('ore-bin', e.inventories.carried); e.processing.deposit('spoil-heap', e.inventories.carried); } }
  e.stats.addModifier({ stat: 'capacity', op: 'set', value: 1e9, source: 't', priority: 99 });
  for (let k = 0; k < 6; k++) { step(e, 60, 0.5); e.visitFacility('assay-office'); }
  const end = ledger(e);
  assert.ok(Math.abs(end - start) < 1e-6 * start, `gold conserved (${start} -> ${end})`);
  assert.ok((e.counters['gold:recovered'] || 0) > 100, 'gold was recovered');
});

test('surveys know only what was sampled; better instruments are more accurate; results persist', async () => {
  const e = await engine(GF), S = e.systems.survey, w = e.world;
  assert.equal([...S.count].reduce((a, b) => a + b, 0), 0, 'nothing known at the start');
  assert.equal(S.weight(-16, 166, null), S.cfg.unknownWeight, 'unsampled ground weighs the same everywhere');
  const cells = []; for (let c = 0; c < S.prec.length; c++) { const [x, z] = S.center(c); if (w.valley.dist(x, z) < 30 && Math.abs(z) < 250) cells.push(c); }
  const err = inst => { let t = 0; for (const c of cells.slice(0, 120)) { S.mu[c] = 0; S.prec[c] = 0; S.count[c] = 0; S.depth[c] = 0; const [x, z] = S.center(c); const r = S.sample([x, 0, z], inst); const truth = S.probe(c, inst.depth).best?.grade || 0.002; t += Math.abs(Math.log(r.grade) - Math.log(Math.max(truth, 0.002))); } return t / 120; };
  const eye = err({ sigma: 1.1, radius: 0, depth: 0.45, report: 0 }), assay = err({ sigma: 0.22, radius: 0, depth: 0.45, report: 3 });
  assert.ok(assay < eye * 0.6, `assay (${assay.toFixed(2)}) beats eyeballing (${eye.toFixed(2)})`);
  // persistence
  const s1 = clone(e.serialize().systems.survey);
  const e2 = new Engine((await game(GF)).bundle, { registries: (await game(GF)).registries, state: clone(e.serialize()) });
  assert.deepEqual(clone(e2.serialize().systems.survey), s1);
  // a worked-out cell must be sampled again
  const c = cells[0], [x, z] = S.center(c);
  S.sample([x, 0, z], { sigma: 0.2, radius: 0, depth: 1, report: 3 });
  for (let k = 0; k < 400 && S.count[c]; k++) e.extractInto(e.inventories.carried, { point: [x, 0, z], amount: 50, radius: 1, capabilities: () => 9 }), e.inventories.carried.restore({});
  assert.equal(S.count[c], 0, 'dug-out cell forgotten');
  assert.ok(S.worked(c));
});

test('hired miners dig placer ground, put overburden back, and deliver to the wash station', async () => {
  const e = await engine(GF); trackLosses(e);
  e.automation.add('hired-miner', 2);
  const g0 = ledger(e), m0 = e.world.remainingTotal();
  step(e, 600, 0.25);
  const delivered = e.counters['automation:delivered'] || 0;
  assert.ok(delivered > 50, `delivered ${delivered} kg`);
  // they never take rock and never carry topsoil home
  assert.equal(e.counters['delivered:rock'] || 0, 0);
  assert.equal(e.counters['delivered:topsoil'] || 0, 0);
  for (const a of e.automation.agents) assert.ok(!a.cargo.amount('rock'));
  // mass taken from the world is carried, delivered or back on the ground (nothing vanishes)
  let held = 0; for (const a of e.automation.agents) for (const [, q] of a.cargo.entries()) held += q;
  for (const f of e.processing.facilities.values()) for (const [, q] of f.input.entries()) held += q;
  assert.ok(m0 - e.world.remainingTotal() <= delivered + held + 1e-6);
  assert.ok(Math.abs(ledger(e) - g0) < 1e-6 * g0, 'gold accounted');
});

test('story: clues unlock in order, rewards are granted once, evidence cannot be sold', async () => {
  const e = await engine(GF), D = e.discoveries;
  assert.equal(D.stateIndex('broken-sluice'), 0, 'nothing revealed at the start');
  assert.equal(D.displayName('alder-cabin'), 'A cabin up the creek');
  const s = D.site('broken-sluice'); e.player.position = [s.x + 3, e.world.surfaceHeight(s.x, s.z), s.z]; step(e, 1);
  assert.equal(D.stateName('broken-sluice'), 'accessible', 'spotted; stages it does not define pass on their own');
  assert.ok(D.interact('broken-sluice').ok);
  assert.equal(e.inventories.storage.amount('historical-coin'), 1);
  assert.equal(D.stateName('map-fragment'), 'detected', 'the wreck points at the buried map');
  assert.equal(D.interact('map-fragment').ok, false, 'it has to be dug out first');
  // digging on the map fragment exposes it
  const m = D.site('map-fragment');
  for (let k = 0; k < 8; k++) e.extractInto(e.inventories.carried, { point: [m.x, 0, m.z], amount: 1, radius: 0.6, capabilities: () => 9 });
  step(e, 1);
  assert.ok(D.interact('map-fragment').ok);
  assert.equal(D.stateName('alder-cabin'), 'detected', 'the map reveals the cabin');
  // reload: no second coin, states kept
  const e2 = new Engine((await game(GF)).bundle, { registries: (await game(GF)).registries, state: clone(e.serialize()) });
  step(e2, 2);
  assert.equal(e2.inventories.storage.amount('historical-coin'), 1);
  assert.equal(e2.discoveries.stateName('map-fragment'), 'investigated');
  // the assayer will not buy relics
  e.visitFacility('assay-office'); e.processing.sellList('assay-office', 'all');
  assert.equal(e.inventories.storage.amount('historical-coin'), 1);
  // the mother lode cannot be seen without radar, nor entered without a rock drill
  const ml = D.site('mother-lode'); e.player.position = [ml.x, e.world.surfaceHeight(ml.x, ml.z), ml.z]; step(e, 1);
  assert.equal(D.stateIndex('mother-lode'), 0);
  e.stats.addModifier({ stat: 'gprRange', op: 'set', value: 90, source: 't', priority: 99 }); step(e, 1);
  assert.equal(D.stateName('mother-lode'), 'detected');
});

test('narrative: the mysteries resolve from discoveries, and the ending can be reached', async () => {
  const e = await engine(GF), D = e.discoveries;
  e.flags.microscopy = true; e.flags.crystallography = true;
  for (const id of D.defs.keys()) D.advance(id, 'understood');
  step(e, 3);
  assert.ok(e.narrative.isResolved('alder-creek'));
  assert.ok(e.narrative.isResolved('under-the-mountain'));
  assert.ok(!e.narrative.isResolved('five-points'), 'one question stays open');
  assert.ok(e.objectives.isComplete('narrative-victory'));
  assert.ok(e.objectives.isComplete('geological-victory'));
  assert.ok(e.narrative.setsDone.has('relics'));
});

test('save and restore reproduce the game exactly, without regranting or regenerating anything', async () => {
  const g = await game(GF), e = await engine(GF);
  e.automation.add('hired-miner', 1); e.automation.add('hired-prospector', 1);
  const S = e.systems.survey; for (let k = 0; k < 20; k++) S.sample([-16 + k, 0, 160], S.playerInstrument());
  for (let k = 0; k < 30; k++) e.extractInto(e.inventories.carried, { point: [-14, 0, 150 + k], amount: 1, radius: 0.6, capabilities: e.playerCapabilities() });
  step(e, 120, 0.25);
  const s = clone(e.makeSave()), e2 = new Engine(g.bundle, { registries: g.registries, state: clone(s.state) });
  assert.deepEqual(clone(e2.serialize()), clone(s.state));
  // saves store changes, not the whole valley
  assert.ok(JSON.stringify(s).length < 200000, `compact save (${JSON.stringify(s).length} bytes)`);
  // both copies continue identically
  step(e, 30, 0.25); step(e2, 30, 0.25);
  assert.deepEqual(clone(e2.serialize()), clone(e.serialize()));
});

// A player who follows the tutorial at walking pace, with a few seconds for aiming and menus:
// the first pan, sale and purchase must land inside the design targets on every seed.
test('the first minutes: gold within 20 s, a sale within 45 s, an upgrade within 90 s', async () => {
  for (const seed of [1849, 7, 2026, 31337]) {
    const e = await engine(GF, { seed }), W = e.world, P = e.player, t = {};
    const run = s => { const n = Math.ceil(s / 0.05); for (let i = 0; i < n; i++) e.update(s / n); };
    const walk = (x, z) => { run(Math.hypot(x - P.position[0], z - P.position[2]) / e.stats.get('movementSpeed')); P.position = [x, W.surfaceHeight(x, z), z]; };
    let bar = null;   // "the grey gravel bar by the river" nearest the camp
    for (let j = 0; j < W.N; j++) for (let i = 0; i < W.N; i++) {
      const x = -W.HALF + i * W.CELL, z = -W.HALF + j * W.CELL, d = Math.hypot(x - P.position[0], z - P.position[2]);
      if (d > 60 || (bar && d >= bar.d) || !/gravel/.test(W.materialAt([x, 0, z])?.resource || '') || !nearWater(W, x, z, 2.5)) continue;
      bar = { x, z, d };
    }
    assert.ok(bar && bar.d < 35, `seed ${seed}: a gravel bar close to camp`);
    const shop = e.processing.facility('outfitter').def.position, assay = e.processing.facility('assay-office').def.position;
    const cheapest = () => [...e.tech.nodes.values()].filter(n => e.tech.status(n.id) === 'available').sort((a, b) => (a.cost?.dollars ?? 1e9) - (b.cost?.dollars ?? 1e9))[0];
    for (let trip = 0; trip < 6 && !t.upgrade; trip++) {
      walk(bar.x, bar.z);
      for (let k = 0; !e.inventories.carried.isFull() && k < 400; k++) { const a = k * 0.7, r = 0.4 * Math.sqrt(k); e.playerExtract({ point: [bar.x + Math.cos(a) * r, 0, bar.z + Math.sin(a) * r] }); run(e.actionInterval() / 0.92); }
      run(1); e.processing.deposit('pan', e.inventories.carried);
      for (let k = 0; k < 100 && (e.processing.facility('pan').queue.length || !t.gold); k++) { run(0.2); if (!t.gold && e.counters['produced:gold-dust'] > 0) t.gold = e.time; }
      walk(assay[0], assay[2]); run(3); e.processing.sellList('assay-office', 'all'); if (!t.sale && e.wallet.balance > 0) t.sale = e.time;
      if (e.wallet.balance >= (cheapest().cost?.dollars ?? 0)) { walk(shop[0], shop[2]); run(6); assert.ok(e.tech.buy(cheapest().id)); t.upgrade = e.time; }
    }
    assert.ok(t.gold <= 20, `seed ${seed}: first gold at ${t.gold?.toFixed(1)} s`);
    assert.ok(t.sale <= 45, `seed ${seed}: first sale at ${t.sale?.toFixed(1)} s`);
    assert.ok(t.upgrade <= 90, `seed ${seed}: first upgrade at ${t.upgrade?.toFixed(1)} s`);
  }
});

test('the simulator reaches the mother lode and recovers real gold without deadlocks', { timeout: 600000 }, async () => {
  const g = await game(GF);
  const sim = new EconomySimulator(g.bundle, g.registries, { strategy: 'balanced', maxHours: 1.6 });
  const r = sim.run();
  const t = id => r.milestones.find(m => m.id === id);
  assert.ok(sim.e.counters['gold:recovered'] > 20000, `gold recovered ${sim.e.counters['gold:recovered']}`);
  assert.ok(t('goal-sluice') || sim.e.tech.has('processing-sluice-box'));
  assert.ok(sim.e.discoveries.stateIndex('mother-lode') >= 1, 'mother lode found');
  assert.ok(sim.e.discoveries.stateIndex('settlement-ruins') >= 4, 'settlement found');
  assert.ok(r.timeline.length > 30, 'kept buying');
});

test('the river bed stays under the water surface, falls included, on every seed', async () => {
  for (const seed of [1, 2, 3, 1849, 99991]) {
    const w = (await engine(GF, { seed })).world, v = w.valley;
    for (let z = -v.H + 2; z <= v.H - 2; z++) {
      if (v.falls.some(f => Math.abs(z - f) <= 5)) continue; // the grid cannot follow the step exactly
      const water = v.level(z) - 0.12, bed = w.surfaceHeight(v.x(z), z);
      assert.ok(bed < water, `dry river at z=${z} (seed ${seed}): ground ${bed.toFixed(2)}, water ${water.toFixed(2)}`);
    }
  }
});

test('camp buildings stand on the ground, and unbuilt buildings do not block the way', async () => {
  const e = await engine(GF), w = e.world;
  for (const b of e.def.buildings.filter(b => b.onSurface)) {
    const [x, , z] = b.position;
    assert.ok(Math.abs(w.surfaceHeight(x, z)) < 0.3, `${b.asset} stands ${w.surfaceHeight(x, z).toFixed(2)} m off the camp terrace`);
  }
  const walk = () => { const p = [38, 0, 206]; w.collide(p, 0.4, 0); return p[0] === 38 && p[2] === 206; };
  assert.ok(walk(), 'the unbuilt refinery blocks nothing');
  e.tech.levels.set('processing-refinery', 1);
  assert.ok(!walk(), 'the built refinery is solid');
});

test('what stands on the ground falls as it is dug away', async () => {
  const e = await engine(GF), w = e.world, { AssetLibrary } = await import('../engine/rendering/Assets.js'), { HeightfieldView } = await import('../engine/modules/heightfield/HeightfieldView.js');
  const assets = new AssetLibrary(null, e.registries.assets, (await game(GF)).bundle.assets || {}, { world: w, engine: e });
  const view = Object.assign(Object.create(HeightfieldView.prototype), { w, e, g: { assets } });
  const dig = (x, z) => { const before = w.surfaceHeight(x, z); for (let i = 0; i < 40; i++) w.extract({ point: [x, before, z], radius: 4, amount: 400, capabilities: { hardness: 99, tools: ['pick', 'shovel', 'drill', 'blast'] } }); return before - w.surfaceHeight(x, z); };
  const tent = e.def.buildings.find(b => b.asset === 'camp-tent'), bridge = () => { const m = assets.buildParts('valley-dressing')[0].mb.data(); let y = 0; for (let i = 1; i < m.length; i += 9) y += m[i]; return y; };
  const stood = view.anchor(tent)[1];
  const fell = dig(tent.position[0] + 1, tent.position[2]);
  assert.ok(fell > 0.2, `dug ${fell}`);
  assert.ok(stood - view.anchor(tent)[1] > fell * 0.8, 'the tent came down');
  const [bx, bz] = w.valley.sites['bridge-camp'], deck = bridge(), hw = w.valley.width(bz) / 2 + 3.5;
  dig(bx + hw, bz);
  assert.ok(bridge() < deck, 'the footbridge settles when its end is undermined');
});

const hold = (e, seconds) => { for (let t = 0; t < seconds * 10; t++) e.systems.water.step(); };

test('the river flows, the camp stays dry, and you can pan where there is water', async () => {
  const e = await engine(GF), w = e.world, W = e.systems.water, v = w.valley;
  hold(e, 300);
  for (const z of [-300, -150, 0, 137, 226, 300]) {
    let deepest = 0; for (let x = v.x(z) - 12; x <= v.x(z) + 12; x += w.CELL) deepest = Math.max(deepest, W.depthAt(x, z));
    assert.ok(deepest > 0.25, `river at z ${z} holds ${deepest.toFixed(2)} m`);
  }
  for (let x = 0; x <= 48; x += 3) for (let z = 200; z <= 255; z += 3) assert.ok(W.depthAt(x, z) < 0.06, `camp flooded at ${x}, ${z}`);
  assert.ok(nearWater(w, v.x(226), 226, 2.5));
  assert.ok(!nearWater(w, 16, 224, 2.5));
});

test('water follows a channel you dig, a dam backs it up, and both survive a save', async () => {
  const e = await engine(GF), w = e.world, W = e.systems.water, { N, CELL, HALF } = w;
  hold(e, 200);
  const j = Math.round((226 + HALF) / CELL), east = Math.round((w.valley.x(226) + HALF) / CELL);
  let bank = east; while (W.d[j * N + bank] > 0.06) bank++;
  const end = bank + 6, x = i => -HALF + i * CELL, z = -HALF + j * CELL;
  assert.ok(W.depthAt(x(end), z) < 0.06, 'dry before digging');
  // cut a trench from the river, deeper than the river bed
  const floor = w.H[j * N + east] - 0.2;
  for (let i = bank - 1; i <= end; i++) { const c = j * N + i; w.sand[c] = Math.max(0, w.sand[c] - Math.max(0, w.H[c] - floor) * w.K); w.touch(i, i, j, j); }
  hold(e, 200);
  assert.ok(W.depthAt(x(end), z) > 0.2, `the trench fills: ${W.depthAt(x(end), z)}`);
  const saved = W.d.slice(), f = await engine(GF, { state: JSON.parse(JSON.stringify(e.serialize())) });
  assert.ok(Math.abs(f.systems.water.depthAt(x(end), z) - saved[j * N + end]) < 0.01);
  // a dam across the river below the camp: deeper above it, shallower below
  const zd = 260, jd = Math.round((zd + HALF) / CELL), mid = Math.round((w.valley.x(zd) + HALF) / CELL);
  const depth = dz => { let m = 0; for (let i = mid - 4; i <= mid + 4; i++) m = Math.max(m, W.depthAt(x(i), zd + dz)); return m; };
  const above = depth(-10), below = depth(10);
  for (let i = mid - 6; i <= mid + 6; i++) for (const row of [jd, jd + 1]) w.depositAt(row * N + i, { clay: 2.5 * w.K });
  hold(e, 60);
  assert.ok(depth(-10) > above + 0.15, `behind the dam ${above.toFixed(2)} -> ${depth(-10).toFixed(2)}`);
  assert.ok(depth(10) < below - 0.15, `below the dam ${below.toFixed(2)} -> ${depth(10).toFixed(2)}`);
});
