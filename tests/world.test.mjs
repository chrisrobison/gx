// World adapters, extraction, automation, determinism.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { assertWorldAdapter, WORLD_METHODS } from '../engine/world/WorldContract.js';
import { ROOT, engine, sink, step, total } from './helpers.mjs';

test('both world adapters implement the full contract', async () => {
  for (const id of ['trillion-grains', 'orbital-janitor']) {
    const e = await engine(id);
    assert.ok(assertWorldAdapter(e.world));
    for (const m of WORLD_METHODS) assert.equal(typeof e.world[m], 'function', `${id}: ${m}`);
    const res = e.world.queryResources({ center: e.def.player.spawn, radius: 200 });
    assert.equal(typeof res, 'object');
    assert.ok(Array.isArray(e.world.getDiscoverableEntities({ center: e.def.player.spawn, radius: 5000 })));
    const r = e.world.extract({ point: [0, 0, 0], amount: 0, radius: 1, limit: { quantity: 0, mass: 0, volume: 0 }, capabilities: () => 0 });
    assert.ok(r && typeof r.removed === 'object', 'extract returns a response object');
  }
});

test('desert terrain is bit-identical to the original game', async () => {
  const fx = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/original-terrain.json')));
  const e = await engine('trillion-grains'), w = e.world;
  const { depth, K } = w.depthField(w.mounds.filter(m => m.id !== 'great-furnace'));
  let sum = 0, h = 0;
  for (let i = 0; i < depth.length; i++) { const s = depth[i] * K; sum += s; h = (h * 31 + Math.round(s)) % 2147483647; }
  assert.equal(K, fx.K); assert.equal(sum, fx.sum); assert.equal(h, fx.hash);
  for (const [i, , bed] of fx.samples) assert.equal(Math.fround(w.bed[i]), Math.fround(bed));
  assert.equal(Math.round(w.getRemainingResources().sand), 1.08e12);
});

test('heightfield extraction conserves sand and respects carried capacity', async () => {
  const e = await engine('trillion-grains'), w = e.world;
  const before = w.getRemainingResources().sand, carried = e.inventories.carried;
  const pt = [20, w.surfaceHeight(20, -42), -42];
  for (let i = 0; i < 40; i++) e.playerExtract({ point: pt });
  assert.equal(carried.amount('sand'), 10);                       // capacity 10
  assert.equal(e.playerExtract({ point: pt }).reason, 'full');
  assert.ok(Math.abs(before - w.getRemainingResources().sand - 10) < 1e-3);
  const s = sink(), r = e.extractInto(s, { point: pt, amount: 5e5, radius: 3, capabilities: {} });
  assert.ok(r.total > 0); assert.ok(Math.abs(before - w.getRemainingResources().sand - 10 - total(s.got)) < 1);
  // deposit puts material back
  const now = w.getRemainingResources().sand; w.deposit(pt, { sand: 100 });
  assert.ok(Math.abs(w.getRemainingResources().sand - now - 100) < 1e-3);
});

test('free-space extraction: layers strip in order, capabilities block, hidden finds are revealed', async () => {
  const e = await engine('orbital-janitor'), w = e.world;
  const rs = w.byId.get('rs-3'), s = sink();
  const pull = (id, caps, amount = 50) => e.extractInto(s, { point: w.byId.get(id).pos, entityId: id, amount, radius: 0.5, capabilities: caps });
  let r; do r = pull('rs-3', {}); while (r.total > 0);
  assert.equal(rs.layers[0].mass, 0);                             // copper stripped
  assert.equal(rs.layers[1].mass, 0);                             // propellant drained (no tool needed)
  assert.equal(r.reason, 'blocked');                              // the steel hull needs a cutting laser
  assert.deepEqual(r.blocked.requires, { cuttingPower: 1 });
  assert.ok(pull('rs-3', { cuttingPower: 1 }).total > 0);
  assert.ok(Math.abs(total(s.got) - (rs.mass0 - rs.mass)) < 1e-6, 'everything removed was received');
  // the hidden transponder inside DS-07 appears once enough of the satellite is gone
  const child = w.byId.get('disc:unknown-transponder'); assert.ok(child.hidden);
  const revealed = []; e.events.on('world:revealed', id => revealed.push(id));
  do r = pull('halcyon', {}, 40); while (r.total > 0 && w.byId.get('halcyon').mass > 0);
  assert.ok(!child.hidden); assert.ok(revealed.includes('disc:unknown-transponder'));
  // capacity-limited: a 10 kg suit never receives more than 10 kg
  const e2 = await engine('orbital-janitor'), c = e2.world.byId.get('c-04');
  for (let i = 0; i < 100; i++) e2.playerExtract({ point: c.pos, entityId: 'c-04' });
  assert.ok(Math.abs(e2.inventories.carried.used({ type: 'mass' }) - 10) < 1e-9);
});

test('automation agents use the same extraction and deliver what they collect', async () => {
  for (const [id, type] of [['trillion-grains', 'digger'], ['orbital-janitor', 'collector-drone']]) {
    const e = await engine(id);
    e.world.def = { ...e.world.def, influx: null };              // count only the original material
    e.automation.add(type, 3);
    const before = e.world.getRemainingResources();
    step(e, 240, 1 / 10);
    const after = e.world.getRemainingResources(), removed = total(before) - total(after);
    const delivered = Object.entries(e.counters).filter(([k]) => k.startsWith('delivered:')).reduce((a, [, v]) => a + v, 0);
    const inCargo = e.automation.agents.reduce((a, ag) => a + total(ag.cargo.serialize()), 0);
    assert.ok(delivered > 0, `${id}: agents delivered something`);
    assert.ok(Math.abs(removed - delivered - inCargo) < 1e-3 * Math.max(1, removed), `${id}: conservation ${removed} vs ${delivered}+${inCargo}`);
    assert.ok(e.automation.agents.every(a => ['idle', 'travel', 'collect', 'return', 'unload', 'recharge'].includes(a.state)));
  }
});

test('the same seed produces the same world and the same simulation', async () => {
  for (const id of ['trillion-grains', 'orbital-janitor']) {
    const run = async () => { const e = await engine(id); e.automation.add(e.automation.types.keys().next().value, 2); step(e, 60, 1 / 10); return JSON.stringify(e.serialize()); };
    assert.equal(await run(), await run(), id);
  }
  const a = await engine('orbital-janitor'), b = await engine('orbital-janitor', { seed: 99 });
  assert.notDeepEqual(a.world.byId.get('scrap-0').pos, b.world.byId.get('scrap-0').pos);
});

test('debris influx keeps the orbit supplied without touching the designated survey', async () => {
  const e = await engine('orbital-janitor'), w = e.world, m0 = w.metric('removedFraction');
  step(e, 65, 0.5);
  const fresh = w.entities.filter(x => x.influx);
  assert.ok(fresh.length >= 5);
  assert.equal(w.metric('removedFraction'), m0);
  const save = e.serialize(), e2 = await engine('orbital-janitor'); e2.restore(save);
  assert.equal(e2.world.entities.filter(x => x.influx).length, fresh.length);
});

test('layered worlds: accrete, depositAt, convert (below and above), compaction and dense saves', async () => {
  const e = await engine('snowbound'), w = e.world, st = w.strata, M = r => st.index.get(r);
  const sum = () => { let s = 0; for (let i = 0; i < w.NV; i++) if (!w.isEdge(i)) s += w.sand[i]; return s; };
  const rem = () => Object.values(w.getRemainingResources()).reduce((a, b) => a + b, 0);
  // accrete: a little everywhere, reported per vertex, conserved in sand and in the material totals
  const s0 = sum(), r0 = rem(); let seen = 0;
  const put = w.accrete('fresh-snow', () => 0.5, (idx, a) => { seen += a; });
  assert.ok(put > 0 && Math.abs(put - seen) < 1e-6);
  assert.ok(Math.abs(sum() - s0 - put) < 1e-6 * put && Math.abs(rem() - r0 - put) < 1e-6 * put);
  // depositAt: one vertex only
  const idx = w.vertexAt(-150, 60), before = w.sand[idx], d = w.depositAt(idx, { 'packed-snow': 7 });
  assert.equal(d['packed-snow'], 7); assert.equal(w.sand[idx], before + 7); assert.equal(st.top(idx).resource, 'packed-snow');
  // convert below: the converted part goes under what is left; above: on top
  const j = w.vertexAt(-150, 66); st.take(j, 1e9, () => 9, null, {}); w.sand[j] = 0;
  w.depositAt(j, { 'packed-snow': 10 }); w.depositAt(j, { 'fresh-snow': 20 });
  const m0 = w.sand[j];
  assert.equal(st.convert(j, M('fresh-snow'), M('packed-snow'), 5), 5);
  let col = st.column(j).map(l => l.resource); assert.equal(col[0], 'fresh-snow'); assert.equal(col[1], 'packed-snow');
  st.take(j, 15, () => 9, null, {}); w.sand[j] -= 15;
  assert.equal(st.top(j).resource, 'packed-snow');
  assert.equal(st.convert(j, M('packed-snow'), M('road-ice'), 3, true), 3);
  assert.equal(st.top(j).resource, 'road-ice'); assert.ok(Math.abs(st.top(j).amount - 3) < 1e-9);
  assert.ok(Math.abs(w.sand[j] - (m0 - 15)) < 1e-9, 'conversion keeps the mass');
  // compaction squeezes out slivers so a full stack takes snow again
  const k = w.vertexAt(-150, 72), L = st.L, b = k * L;
  for (let s = 0; s < L; s++) { st.amt[b + s] = s % 2 ? 1e-12 : 3; st.mat[b + s] = 1 + (s % 2 ? M('packed-snow') : M('fresh-snow')); }
  assert.ok(st.cover(k, M('firn'), 2) === 2, 'a stack full of slivers takes new material');
  // dense saves (most slots changed) round-trip exactly
  w.accrete('fresh-snow', () => 0.2);
  const sparse = JSON.parse(JSON.stringify(w.serialize())); assert.ok(!sparse.strata.dense && sparse.strata.ix);
  const keep = st.amt0; st.amt0 = st.amt0.map(v => v + 1);        // pretend every slot changed
  const s = JSON.parse(JSON.stringify(w.serialize())); st.amt0 = keep;
  assert.ok(s.strata.dense && !s.strata.ix, 'a mostly changed world saves densely');
  const e3 = await engine('snowbound'); e3.world.restore(sparse);
  for (let i = 0; i < w.NV; i += 41) assert.deepEqual(e3.world.strata.column(i), st.column(i));
  const e2 = await engine('snowbound'); e2.world.restore(s);
  for (let i = 0; i < w.NV; i += 37) assert.deepEqual(e2.world.strata.column(i), st.column(i));
  assert.ok(Math.abs(e2.world.sand[j] - w.sand[j]) < 1e-9);
});
