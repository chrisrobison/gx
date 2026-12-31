// Nothing valuable appears or vanishes, and a save loads back as exactly what was saved.
import test from 'node:test';
import assert from 'node:assert/strict';
import { game, engine, step, clone, total } from './helpers.mjs';
import { Engine } from '../engine/core/Engine.js';
import { Inventory, ResourceCatalog } from '../engine/simulation/Inventory.js';
import { Random } from '../engine/core/Random.js';
import { SaveManager } from '../engine/core/SaveManager.js';

const unlimited = { quantity: 1e12, mass: 1e12, volume: 1e12 };
const sum = w => total(w.getRemainingResources());
const columns = w => { let s = 0; for (let j = 1; j < w.N - 1; j++) for (let i = 1; i < w.N - 1; i++) s += w.sand[j * w.N + i]; return s; };

test('digging a heap to nothing loses no sand and never exceeds what was asked', async () => {
  const e = await engine('trillion-grains'), w = e.world;
  const before = columns(w); let got = 0;
  for (let i = 0; i < 4000; i++) {
    const r = w.extract({ point: [30, 0, 30], radius: 1, amount: 997.3, limit: unlimited, capabilities: () => 0 });
    const n = total(r.removed); assert.ok(n <= 997.3 * (1 + 1e-9), `${n} asked for 997.3`);
    if (!(n > 0)) break; got += n;
  }
  assert.ok(Math.abs(before - columns(w) - got) < 1e-6, `${before - columns(w)} left the ground, ${got} reported`);
});

test('a request that all but empties the ground reports everything it takes', async () => {
  const w = (await engine('trillion-grains')).world, k = w.kernel(30, 30, 1), before = w.sand.slice();
  const r = w.extract({ point: [30, 0, 30], radius: 1, amount: k.avail - 1e-8, limit: unlimited, capabilities: () => 0 });
  let gone = 0; for (let i = 0; i < w.NV; i++) gone += before[i] - w.sand[i];
  assert.ok(Math.abs(gone - total(r.removed)) < 2e-9, `${gone - total(r.removed)} unaccounted for`);
});

test('layered ground: random digging, dumping and snowfall stay balanced', async () => {
  const e = await engine('snowbound'), w = e.world, rng = new Random(5);
  const start = sum(w), at = () => [(rng.float() - 0.5) * 60, 0, (rng.float() - 0.5) * 60];
  let out = 0, inn = 0;
  for (let i = 0; i < 1500; i++) {
    const p = at();
    if (rng.float() < 0.7) { const amount = rng.float() * 500, r = w.extract({ point: p, radius: 1 + rng.float() * 2, amount, limit: unlimited, capabilities: () => 9 }); const n = total(r.removed || {}); assert.ok(n <= amount * (1 + 1e-9), `${n} asked for ${amount}`); out += n; }
    else inn += w.accrete('fresh-snow', idx => (rng.float() < 0.01 ? rng.float() * 3 : 0));
  }
  assert.ok(Math.abs(sum(w) - (start - out + inn)) < 1e-3, `${sum(w) - (start - out + inn)}`);
  // the ground and the strata agree vertex by vertex
  let drift = 0; for (let i = 0; i < w.NV; i++) drift = Math.max(drift, Math.abs(w.sand[i] - w.strata.total(i)));
  assert.ok(drift < 1e-6, `drift ${drift}`);
});

test('compaction keeps the ground in step with the layers', async () => {
  const w = (await engine('snowbound')).world, st = w.strata, idx = w.N * 40 + 40, L = st.L;
  for (let k = 0; k < L; k++) { st.amt[idx * L + k] = 0; st.mat[idx * L + k] = 0; }
  st.amt[idx * L] = 5; st.mat[idx * L] = 1; st.amt[idx * L + 1] = 5e-7; st.mat[idx * L + 1] = 2; w.sand[idx] = st.total(idx);
  st.compact(idx);
  assert.equal(w.sand[idx], st.total(idx));
});

test('a limit that covers one resource stops at it and leaves the rest alone', () => {
  const catalog = new ResourceCatalog([{ id: 'gold', name: 'Gold' }, { id: 'dirt', name: 'Dirt' }]);
  const inv = new Inventory({ id: 'x', catalog, rules: [{ type: 'quantity', resources: ['gold'], limit: 5 }] });
  assert.deepEqual(inv.freeCapacity(['gold']).quantity, 5);
  assert.deepEqual(inv.freeCapacity(['dirt']).quantity, Infinity);
  inv.add('gold', 9);
  assert.equal(inv.amount('gold'), 5);
  assert.equal(inv.isFull(), false, 'dirt still fits');
});

test('a wallet cannot be paid by spending a negative amount', async () => {
  const e = await engine('example-snowfield');
  assert.equal(e.wallet.spend(-50), false);
  assert.equal(e.wallet.balance, 0);
});

test('a job pays energy only for the batches it has left', async () => {
  const e = await engine('orbital-janitor'), P = e.processing;
  const r = [...P.recipes.values()].find(x => x.energy > 0 && x.duration > 0), f = P.facility(r.facility);
  f.unlocked = true; f.queue = [{ recipe: r.id, total: 1, done: 0, progress: 0 }];
  P.energy.stored = 1e9; e.stats.addModifier({ stat: 'energyCapacity', op: 'override', value: 1e12, source: 't' });
  e.stats.addModifier({ stat: 'energyGeneration', op: 'override', value: 0, source: 't' });
  P.update(r.duration * 100);
  assert.ok(Math.abs((1e9 - P.energy.stored) - r.energy) < 1e-6, `${1e9 - P.energy.stored} for one batch of ${r.energy}`);
});

test('no resource can be bought for less than a market pays for it', async () => {
  for (const id of ['trillion-grains', 'gold-fever', 'snowbound', 'fathomless', 'orbital-janitor']) {
    const e = await engine(id), P = e.processing;
    e.stats.addModifier({ stat: 'sellPrice', op: 'override', value: 50, source: 't' });
    for (const [fid] of P.facilities) for (const rid of e.catalog.ids()) {
      const buy = P.buyPrice(fid, rid); if (!buy) continue;
      for (const [other] of P.facilities) assert.ok(P.price(other, rid) <= buy + 1e-9, `${id}: ${rid} bought at ${fid} for ${buy}, sold at ${other} for ${P.price(other, rid)}`);
    }
  }
});

test('a market that is not built yet neither buys nor sells', async () => {
  for (const id of ['trillion-grains', 'gold-fever', 'snowbound', 'orbital-janitor']) {
    const e = await engine(id), P = e.processing;
    for (const [fid, f] of P.facilities) {
      if (f.def.kind !== 'market') continue;
      f.unlocked = false; e.wallet.earn(1e9);
      for (const rid of e.catalog.ids()) { e.inventories.storage.add(rid, 10, { force: true }); assert.equal(P.sell(fid, rid), 0); assert.equal(P.buy(fid, rid, 1), 0); }
    }
  }
});

test('robots fanning a find put the sediment back', async () => {
  const e = await engine('fathomless'), fleet = e.systems.fleet, salvage = e.systems.salvage, w = e.world;
  const it = salvage.items().find(x => !salvage.uncovered(x));
  const type = Object.keys(fleet.cfg.types).find(t => fleet.cfg.types[t].work === 'salvage');
  let out = 0, back = 0;
  const extract = w.extract.bind(w), deposit = w.deposit.bind(w);
  fleet.stations[type] = [it.x, it.z];
  w.extract = q => { const r = extract(q); out += total(r.removed); return r; };
  w.deposit = (p, res) => { back += total(res); return deposit(p, res); };
  fleet.salvageStep({ type, x: it.x, y: it.y + 0.6, z: it.z, task: { id: it.id, x: it.x, y: it.y, z: it.z }, load: {}, count: 0 }, fleet.cfg.types[type], 1, salvage.items());
  assert.ok(out > 0 && Math.abs(out - back) < 1e-9, `${out} out, ${back} back`);
});

test('robots go round islands, not through them', async () => {
  const e = await engine('fathomless'), fleet = e.systems.fleet, w = e.world, I = e.def.world.islands[0];
  const a = { x: I.x - I.R - 80, y: -2, z: I.z }, to = { x: I.x + I.R + 80, y: -2, z: I.z };
  let there = false;
  for (let i = 0; i < 4000 && !there; i++) { there = fleet.go(a, to, 4, 0.5); assert.ok(a.y >= w.surfaceHeight(a.x, a.z) && a.y <= -0.5, `inside the island at ${a.x.toFixed(0)}, ${a.z.toFixed(0)}`); }
  assert.ok(there, `stuck at ${a.x.toFixed(0)}, ${a.z.toFixed(0)}`);
});

test('a second survey craft bought mid-mission does not leave strips unmapped', async () => {
  for (const bought of [120, 210, 320, 430]) {
    const e = await engine('fathomless'), fleet = e.systems.fleet;
    const type = Object.keys(fleet.cfg.types).find(t => fleet.cfg.types[t].work === 'survey'), T = fleet.cfg.types[type];
    const own = n => e.stats.addModifier({ stat: T.stat, op: 'override', value: n, source: 't' + n, priority: n });
    const mapped = []; e.systems.chart.map = x => mapped.push(x);
    own(1); fleet.deploy(type, 400, 400);
    for (let i = 0; i < bought; i++) fleet.update(1);
    own(2);
    for (let i = 0; i < 3000; i++) fleet.update(1);
    const gap = (T.sonar || 60) * 1.5, strips = Math.ceil(2 * T.range / gap) + 1;
    // a full sweep takes a reading a second; crossing over to another strip takes a few
    for (let k = 0; k < strips; k++) { const n = mapped.filter(x => Math.abs(x - (400 - T.range + k * gap)) <= 3).length; assert.ok(n >= 0.9 * 2 * T.range / T.speed, `bought at ${bought} s: ${n} readings on strip ${k}`); }
  }
});

const GAMES = ['trillion-grains', 'orbital-janitor', 'gold-fever', 'snowbound', 'grass-roots', 'fathomless', 'lowmere', 'example-snowfield'];
const played = async id => {
  const e = await engine(id), d = e.dev();
  d.grant(1e9); for (const r of e.catalog.ids()) d.give(r, 100);
  d.unlockAll(); d.revealAll();
  for (const [fid, f] of e.processing.facilities) if (f.def.kind === 'processor') e.processing.setFacility(fid, 'auto', false);   // a player's own choice
  step(e, 30, 0.1);
  return e;
};
const stable = s => clone({ ...s, savedAt: null });

for (const id of GAMES) test(`${id}: save, load, save gives the same save, stats and equipment`, async () => {
  const g = await game(id), a = await played(id);
  const save = clone(a.makeSave());
  const manager = new SaveManager({ gameId: id, contentVersion: g.bundle.game.version, seed: a.seed, storage: null });
  const b = new Engine(g.bundle, { registries: g.registries, state: manager.parse(JSON.stringify(save)).state });
  assert.deepEqual(b.stats.snapshot(), a.stats.snapshot());
  assert.deepEqual(b.equipment.serialize(), a.equipment.serialize());
  assert.deepEqual(stable(b.makeSave()), stable(save));
});

test('restoring a world twice leaves it as restoring once', async () => {
  for (const id of GAMES) {
    const a = await played(id), saved = clone(a.world.serialize()), b = await engine(id);
    b.world.restore(clone(saved)); const once = clone(b.world.serialize());
    b.world.restore(clone(saved));
    assert.deepEqual(clone(b.world.serialize()), once, id);
  }
});

test('a damaged or old save is refused', async () => {
  const g = await game('snowbound'), e = await engine('snowbound'); e.dev().grant(100); e.dev().unlockAll();
  const manager = new SaveManager({ gameId: 'snowbound', contentVersion: g.bundle.game.version, seed: e.seed, storage: null });
  const bad = change => { const save = clone(e.makeSave()); change(save); return () => manager.parse(JSON.stringify(save).replace('"__inf__"', '1e999')); };
  manager.parse(JSON.stringify(e.makeSave()));
  assert.throws(bad(s => { s.formatVersion = 1; }), /format v1/);
  assert.throws(bad(s => { s.state.tech.history = []; }), /tech/);
  assert.throws(bad(s => { s.state.effects = null; }), /effects/);
  assert.throws(bad(s => { s.state.player.yaw = null; }), /player/);
  assert.throws(bad(s => { s.state.wallet.balance = -1; }), /wallet/);
  assert.throws(bad(s => { s.state.inventories.storage = { 'fresh-snow': '__inf__' }; }), /inventories/);
  const save = clone(e.makeSave()); save.state.world.strata.ix = 'AAAA'; save.state.world.strata.dense = false;
  assert.throws(() => new Engine(g.bundle, { registries: g.registries, state: save.state }), /geology/);
});
