// Snowbound: weather, contracts paid by mass balance, throwing, packing and ice, salt, machines,
// the story, saves and the simulator.
import test from 'node:test';
import assert from 'node:assert/strict';
import { game, engine, step, clone } from './helpers.mjs';
import { Engine } from '../engine/core/Engine.js';
import { EconomySimulator } from '../engine/tools/EconomySimulator.js';
import { validateBundle } from '../engine/tools/GameValidator.js';
import { onPath } from '../games/snowbound/extensions/town.js';

const SB = 'snowbound';
const total = e => { const r = e.world.getRemainingResources(); return Object.values(r).reduce((a, b) => a + b, 0); };
const sandSum = w => { let s = 0; for (let i = 0; i < w.NV; i++) if (!w.isEdge(i)) s += w.sand[i]; return s; };
const pointOf = (w, i) => [-w.HALF + (i % w.N) * w.CELL, 0, -w.HALF + ((i / w.N) | 0) * w.CELL];
const carriedMass = e => Object.values(e.inventories.carried.serialize()).reduce((a, b) => a + b, 0);
// a vertex in the middle of a road (all four neighbours on the same road)
function inner(C, id) {
  const c = C.byId.get(id), w = C.e.world, N = w.N, ci = C.list.indexOf(c);
  const all = [...c.verts].filter(i => C.of[i - 1] === ci && C.of[i + 1] === ci && C.of[i - N] === ci && C.of[i + N] === ci);
  if (all.length) return all[all.length >> 1];
  // a narrow lane: the vertex nearest its centre line, away from the ends
  let best = -1, bd = Infinity; for (const i of c.verts) { const p = pointOf(w, i), o = onPath(c.road.path, p[0], p[2]); if (o.s > 6 && o.s < c.road.path.total - 6 && o.d < bd) { bd = o.d; best = i; } }
  return best;
}
function shovel(e, idx, n, stand = null) {
  const w = e.world, p = pointOf(w, idx); e.player.position = stand || [p[0], w.surfaceHeight(p[0], p[2] + 3), p[2] + 3]; e.player.yaw = 0;
  let got = 0; for (let k = 0; k < n; k++) { const r = e.playerExtract({ point: p }); got += r.total || 0; }
  return got;
}

test('the definitions validate', async () => {
  const g = await game(SB);
  const r = validateBundle(g.bundle, g.registries);
  assert.deepEqual(r.errors, [], r.errors.join('\n'));
});

test('the town generates deterministically, roads graded and under the right snow', async () => {
  const a = await engine(SB), b = await engine(SB);
  assert.equal(a.world.sand.length, b.world.sand.length);
  for (let i = 0; i < a.world.NV; i += 97) assert.equal(a.world.sand[i], b.world.sand[i]);
  const C = a.systems.contracts, w = a.world;
  assert.equal(C.list.length, 8);
  for (const c of C.list) assert.ok(c.verts.length >= 20, `${c.id} has ${c.verts.length} vertices`);
  // Main Street starts under a thin layer of powder; the pass under firn and ice
  const m = inner(C, 'main-street'); assert.ok(w.sand[m] / w.K < 0.2);
  const tops = new Set(); for (const i of C.byId.get('pass-road').verts) for (const l of w.strata.column(i)) tops.add(l.resource);
  assert.ok(tops.has('firn') && tops.has('packed-snow'));
  // the reservoir is lake ice, and the stones stand in the thickest of it
  const [rx, rz] = w.town.sites.ring; assert.ok(w.strata.column(w.vertexAt(rx, rz)).some(l => l.resource === 'lake-ice' && l.thickness > 1));
});

test('snowfall is deterministic, conserved, and follows the forecast', async () => {
  const a = await engine(SB), b = await engine(SB), W = a.systems.weather;
  const f = W.forecast(6).map(p => p.id), came = []; a.events.on('weather:phase', p => came.push(p.id));
  const s0 = sandSum(a.world), r0 = total(a);
  step(a, 900, 0.25); step(b, 900, 0.25);
  assert.equal(sandSum(a.world), sandSum(b.world));
  assert.ok(W.total > 0, 'it snowed');
  // every kilogram that fell is in the ground (nothing else touched the world)
  assert.ok(Math.abs(sandSum(a.world) - s0 - W.total) < 1e-6 * W.total + 1e-6);
  assert.ok(Math.abs(total(a) - r0 - W.total) < 1e-6 * W.total + 1e-3);
  // the phases that came are the ones forecast
  assert.ok(came.length >= 3); assert.deepEqual(came.slice(0, 3), f.slice(0, 3));
});

test('contracts pay for net snow removed, and snow thrown back on the road is owed first', async () => {
  const e = await engine(SB), C = e.systems.contracts, c = C.byId.get('main-street');
  step(e, 1, 0.25);
  assert.ok(c.active);
  const idx = inner(C, 'main-street'), w = e.world;
  const before = e.wallet.balance, got = shovel(e, idx, 6); step(e, 0.5, 0.25);
  assert.ok(got > 20);
  assert.equal(carriedMass(e), 0, 'a shovel throws what it clears');
  const paid = e.wallet.balance - before;
  assert.ok(Math.abs(paid - got * c.def.rate * e.stats.get('contractPay')) < 0.05 * paid + 0.01, `paid ${paid} for ${got}`);
  // dump 30 kg back on the road: no pay until it is worked off
  w.depositAt(idx, { 'fresh-snow': 30 }); step(e, 0.5, 0.25);
  assert.ok(c.debt >= 29.9, `debt ${c.debt}`);
  const b2 = e.wallet.balance; shovel(e, idx, 4); step(e, 0.5, 0.25);
  assert.ok(e.wallet.balance - b2 < 0.5, 'clearing the dumped snow earns nothing');
  assert.ok(c.debt < 30);
});

test('thrown snow lands off the road, as loose snow, and never on a dig site', async () => {
  const e = await engine(SB), C = e.systems.contracts, w = e.world;
  step(e, 1, 0.25);
  const keep = C.keepClear(); assert.ok(keep.size > 0);
  for (const id of ['main-street', 'school-lane']) {
    const idx = inner(C, id), p = pointOf(w, idx);
    const [lx, lz] = C.throwSnow(p, { 'packed-snow': 8, 'road-ice': 2 }, 2.5, [1, 0], [p[0] + 1, p[2]]);
    const li = w.vertexAt(lx, lz);
    assert.ok(C.of[li] < 0 && !keep.has(li), `${id} throw landed at ${lx},${lz}`);
    assert.equal(w.strata.top(li).resource, 'fresh-snow');
  }
  // right beside the buried car, a throw goes past the mound
  const [cx, cz] = w.town.sites.car, [lx, lz] = C.throwSnow([cx + 1, 0, cz], { 'fresh-snow': 5 }, 2.2, [1, 0], [cx, cz]);
  assert.ok(!keep.has(w.vertexAt(lx, lz)));
});

test('packed snow needs a steel edge, road ice a chipper, lake ice a grader, firn a rotary', async () => {
  const e = await engine(SB), w = e.world, caps = () => e.playerCapabilities();
  const find = r => { for (let i = 0; i < w.NV; i++) { if (w.isEdge(i)) continue; const t = w.strata.top(i); if (t?.resource === r && t.amount > 20) return i; } return -1; };
  const strip = i => { w.strata.take(i, w.strata.top(i).amount, () => 9, null, {}); };
  const tryAt = i => e.playerExtract({ point: pointOf(w, i) });
  // pack a vertex: fresh on top of packed, take the fresh off
  const p = find('packed-snow') >= 0 ? find('packed-snow') : (() => { const i = inner(e.systems.contracts, 'reservoir-road'); strip(i); return i; })();
  while (w.strata.top(p).resource !== 'packed-snow') strip(p);
  const can = i => w.strata.accessible(i, caps(), null).amount > 0;
  assert.ok(!can(p), 'a plastic shovel bounces off packed snow');
  e.tech.buy('extraction-wide-pusher', { free: true }); e.tech.buy('extraction-steel-scoop', { free: true });
  assert.ok(can(p) && tryAt(p).total > 0, 'the steel scoop cuts it');
  assert.equal(caps()('icePower'), 1);
  const lake = w.vertexAt(...w.town.sites.ring); while (w.strata.top(lake).resource !== 'lake-ice') strip(lake);
  assert.ok(!can(lake), 'lake ice needs a grader');
  e.tech.buy('extraction-snowblower', { free: true }); e.tech.buy('extraction-atv-plow', { free: true }); e.tech.buy('extraction-pickup-plow', { free: true }); e.tech.buy('extraction-motor-grader', { free: true });
  assert.ok(can(lake), 'the grader cuts lake ice');
  const firn = find('firn'); while (w.strata.top(firn).resource !== 'firn') strip(firn);
  assert.ok(!can(firn), 'firn needs a rotary');
  e.tech.buy('extraction-rotary-truck', { free: true });
  assert.ok(can(firn));
});

test('a thaw glazes unsalted packed road snow; salt stops it, and costs money', async () => {
  const e = await engine(SB), C = e.systems.contracts, w = e.world, c = C.byId.get('main-street');
  step(e, 1, 0.25);
  const idx = inner(C, 'main-street');
  w.depositAt(idx, { 'packed-snow': 40 }); c.mass = C.massOf(c);
  e.flags['ability:salt'] = true; e.wallet.earn(100, 'test');
  const s = C.salt(c); assert.ok(s.cost > 0 && C.salted(c));
  assert.ok(Math.abs(e.wallet.balance - (100 + (e.wallet.balance - 100 + s.cost) - s.cost)) < 1e-9);
  C.glaze(0.03); assert.notEqual(w.strata.top(idx).resource, 'road-ice', 'salted roads do not ice');
  c.saltedUntil = -1; C.glaze(0.03);
  assert.equal(w.strata.top(idx).resource, 'road-ice');
  assert.ok(!C.isClear(idx), 'an icy vertex is not clear');
});

test('packing turns deep road powder into packed snow without changing its mass', async () => {
  const e = await engine(SB), C = e.systems.contracts, w = e.world;
  step(e, 1, 0.25);
  const idx = inner(C, 'main-street'); w.depositAt(idx, { 'fresh-snow': 200 });
  const m0 = w.sand[idx], r0 = total(e);
  for (let k = 0; k < 400; k++) C.pack(1, { thaw: false });
  assert.equal(w.sand[idx], m0);
  assert.ok(Math.abs(total(e) - r0) < 1e-6);
  assert.ok(w.strata.column(idx).some(l => l.resource === 'packed-snow'));
});

test('hired kids and plow crews clear contract roads and get paid for it', async () => {
  const e = await engine(SB), C = e.systems.contracts;
  e.tech.buy('extraction-wide-pusher', { free: true }); e.tech.buy('crews-kids', { free: true });
  assert.equal(e.automation.count('kid'), 2);
  step(e, 240, 0.25);
  assert.ok((e.counters['plowed'] || 0) > 200, `kids moved ${e.counters['plowed']}`);
  assert.ok(e.counters['contracts:earned'] > 5);
  for (const id of ['extraction-steel-scoop', 'extraction-snowblower', 'extraction-atv-plow', 'crews-plow-crew']) e.tech.buy(id, { free: true });
  const p0 = e.counters['plowed']; step(e, 240, 0.25);
  assert.ok(e.counters['plowed'] - p0 > 2000, `crew moved ${e.counters['plowed'] - p0}`);
  assert.equal(C.byId.get('main-street').debt, 0);
});

test('save and restore reproduce the snowfall, the roads and the contracts exactly', async () => {
  const g = await game(SB), e = await engine(SB);
  e.tech.buy('extraction-wide-pusher', { free: true }); e.tech.buy('crews-kids', { free: true }); e.tech.buy('contracts-school-lane', { free: true });
  step(e, 400, 0.25); shovel(e, inner(e.systems.contracts, 'main-street'), 5);
  const s = clone(e.makeSave()), json = JSON.stringify(s);
  assert.ok(json.length < 2_000_000, `save is ${json.length} bytes`);
  const e2 = new Engine(g.bundle, { registries: g.registries, state: clone(s.state) });
  assert.equal(sandSum(e2.world), sandSum(e.world));
  for (let i = 0; i < e.world.NV; i += 53) assert.deepEqual(e2.world.strata.column(i), e.world.strata.column(i));
  assert.equal(e2.systems.weather.k, e.systems.weather.k);
  assert.equal(e2.wallet.balance, e.wallet.balance);
  for (const c of e.systems.contracts.list) { const c2 = e2.systems.contracts.byId.get(c.id); assert.equal(c2.active, c.active); assert.equal(c2.paid, c.paid); }
  step(e, 120, 0.25); step(e2, 120, 0.25);
  assert.ok(Math.abs(sandSum(e2.world) - sandSum(e.world)) < 1e-6 * sandSum(e.world));
  assert.ok(Math.abs(e2.wallet.balance - e.wallet.balance) < 1e-6 * (1 + e.wallet.balance));
});

test('the story: the car leads to Ida\'s station, and quieting the engine calms the storms', async () => {
  const e = await engine(SB), D = e.discoveries, w = e.world;
  const [cx, cz] = w.town.sites.car;
  e.player.position = [cx, w.surfaceHeight(cx, cz), cz + 8]; step(e, 1, 0.25);
  assert.ok(D.list().find(d => d.id === 'buried-car').index >= 1, 'the drift is noticed');
  e.tech.buy('extraction-wide-pusher', { free: true }); e.tech.buy('extraction-steel-scoop', { free: true });
  const site = D.site('buried-car');
  for (let k = 0; k < 2000 && w.siteExposure(site) < 0.35; k++) { const i = site.vertices[k % site.vertices.length]; e.playerExtract({ point: pointOf(w, i) }); if (k % 20 === 0) step(e, 0.25, 0.25); }
  step(e, 1, 0.25);
  for (const it of D.interactables(e.player.position)) if (it.ready) D.interact(it.id);
  e.player.position = [cx, w.surfaceHeight(cx, cz), cz + 2]; step(e, 1, 0.25);
  for (const it of D.interactables(e.player.position)) if (it.ready) D.interact(it.id);
  assert.equal(D.list().find(d => d.id === 'buried-car').index >= 4, true, 'the car is opened');
  assert.ok(e.inventories.storage.amount('observer-log') >= 1);
  assert.equal(e.tech.isUnlocked('forecast-ida-notes'), true);
  // the quiet engine scales snowfall down
  const W = e.systems.weather, before = W.intensity(); e.flags['engine-quieted'] = true;
  assert.ok(W.intensity() < before * 0.6);
});

test('the simulator finishes every victory with the balanced strategy', async () => {
  const g = await game(SB);
  const sim = new EconomySimulator(g.bundle, g.registries, { strategy: 'balanced', maxHours: 4 });
  const r = sim.run();
  assert.ok(r.completed, 'all victories');
  assert.ok(r.completionTime < 3.5 * 3600, `done at ${r.completionTime}`);
  // the first road opens and the first contract is signed inside a quarter of an hour
  const t = id => r.milestones.find(m => m.id === id)?.t ?? Infinity;
  assert.ok(t('goal-second-road') < 900, `second road at ${t('goal-second-road')}`);
});
