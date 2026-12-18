// Discoveries, narrative, unique rewards, saves, migration and definition validation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateBundle } from '../engine/tools/GameValidator.js';
import { Engine, DefinitionError } from '../engine/core/Engine.js';
import { SaveManager, SaveError } from '../engine/core/SaveManager.js';
import { b64, unb64 } from '../engine/world/HeightfieldWorld.js';
import { STATES } from '../engine/simulation/Discovery.js';
import { engine, game, clone, sink, step } from './helpers.mjs';

const memoryStorage = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), key: i => [...m.keys()][i], get length() { return m.size; } }; };

test('discovery states move forward only, in order, and rewards are granted once', async () => {
  const e = await engine('orbital-janitor'), D = e.discoveries, w = e.world;
  assert.deepEqual(STATES, ['hidden', 'detected', 'exposed', 'accessible', 'investigated', 'understood']);
  const seen = []; e.events.on('discovery:state', x => { if (x.id === 'odd-alloy') seen.push(x.state); });
  const c = w.byId.get('c-04'), s = sink();
  while (c.mass > c.mass0 * 0.45) e.extractInto(s, { point: c.pos, entityId: 'c-04', amount: 20, radius: 0.5, capabilities: {} });
  e.player.position = [...c.pos]; step(e, 1);
  assert.equal(D.stateName('odd-alloy'), 'accessible');            // detected -> exposed -> accessible (auto)
  assert.equal(D.interaction('odd-alloy').ready, true);
  assert.ok(D.interact('odd-alloy').ok);
  assert.equal(D.stateName('odd-alloy'), 'investigated');
  assert.equal(e.stock().amount('unknown-alloy'), 1);
  assert.equal(D.advance('odd-alloy', 'detected'), false);          // never goes backwards
  D.advance('odd-alloy', 'investigated');                           // re-entering a state grants nothing
  assert.equal(e.stock().amount('unknown-alloy'), 1);
  assert.deepEqual(seen, ['detected', 'exposed', 'accessible', 'investigated']);
  assert.ok(e.narrative.hasEntry('odd-alloy'));
  // requirements are explained, not just refused
  e.player.position = [...w.byId.get('halcyon').pos]; step(e, 1);
  const it = D.interaction('halcyon-signal'); assert.equal(it.ready, false); assert.match(it.reason, /Short-range radar/);
});

test('narrative: entries unlock from conditions, mysteries resolve, sets complete once', async () => {
  const e = await engine('orbital-janitor'), N = e.narrative;
  for (const id of ['impossible-signal', 'signal-decoded', 'transponder', 'glyph-one', 'glyph-two']) N.addEntry(id);
  step(e, 1);
  assert.ok(N.hasEntry('signal-pattern'));                          // auto-unlocks from a `when`
  assert.ok(!N.hasEntry('coordinates'));                            // also needs advanced decoding
  const grant = id => { if (e.tech.has(id)) return; for (const r of e.tech.node(id).requires || []) grant(r); e.tech.unlock(id); assert.ok(e.tech.buy(id, { free: true }), id); };
  grant('advanced-signal-decoding'); step(e, 1);
  assert.ok(N.hasEntry('coordinates'));
  assert.equal(e.discoveries.stateName('quiet-cluster'), 'detected'); // its reward revealed a location
  assert.ok(N.isResolved('the-signal'));
  assert.ok(N.hasEntry('a-place'));                                  // resolution entry
  // set: lost property
  const before = e.wallet.balance; let completions = 0; e.events.on('set:complete', () => completions++);
  for (const t of e.collectibles.types.keys()) e.collectibles.found[t] = 1;
  step(e, 2);
  assert.equal(completions, 1); assert.ok(e.wallet.balance > before);
});

test('save and load round-trips both games with progress in every system', async () => {
  for (const id of ['trillion-grains', 'orbital-janitor']) {
    const e = await engine(id);
    e.wallet.earn(1e6);
    for (const n of [...e.tech.nodes.values()].slice(0, 12)) e.tech.buy(n.id);
    e.automation.add(e.automation.types.keys().next().value, 2);
    const spot = id === 'trillion-grains' ? [30, e.world.surfaceHeight(30, 40), 40] : e.world.byId.get('c-04').pos;
    for (let i = 0; i < 30; i++) e.playerExtract({ point: spot, entityId: id === 'orbital-janitor' ? 'c-04' : null });
    step(e, 30, 0.1);
    e.discoveries.revealAllForTest?.();
    const save = clone(e.makeSave());
    const sm = new SaveManager({ gameId: e.id, contentVersion: e.def.version, seed: e.seed, storage: memoryStorage() });
    const parsed = sm.parse(JSON.stringify(save));
    const g = await game(id), e2 = new Engine(g.bundle, { registries: g.registries, state: parsed.state });
    assert.deepEqual(clone(e2.serialize()), clone(e.serialize()), id);
    assert.equal(e2.stats.get('movementSpeed'), e.stats.get('movementSpeed'));   // derived stats rebuilt
    assert.deepEqual(e2.world.getRemainingResources(), e.world.getRemainingResources());
    // persisted through storage too
    sm.write(e); assert.deepEqual(clone(sm.read().state), clone(e.serialize()));
  }
});

test('saves are validated: wrong game, bad format and corrupt state are rejected clearly', async () => {
  const e = await engine('orbital-janitor');
  const sm = new SaveManager({ gameId: 'orbital-janitor', contentVersion: e.def.version, seed: e.seed, storage: memoryStorage() });
  const good = e.makeSave();
  assert.throws(() => sm.parse('{not json'), SaveError);
  assert.throws(() => sm.parse(JSON.stringify({ ...good, gameId: 'trillion-grains' })), /trillion-grains/);
  assert.throws(() => sm.parse(JSON.stringify({ ...good, format: 'other' })), SaveError);
  assert.throws(() => sm.parse(JSON.stringify({ ...good, state: { wallet: 5 } })), SaveError);
  assert.ok(sm.parse(JSON.stringify(good)));
});

test('an original One Trillion Grains save converts into the new engine', async () => {
  const g = await game('trillion-grains'), legacy = g.legacySaves.find(l => l.key === 'one-trillion-grains-v1');
  const make = () => new Engine(g.bundle, { registries: g.registries });
  const ref = make(), w = ref.world, { depth, K } = w.depthField(w.mounds.filter(m => m.id !== 'great-furnace'));
  const sand = new Float64Array(depth.length); for (let i = 0; i < sand.length; i++) sand[i] = depth[i] * K;
  const dug = [3000, 3001, 3162, 9000]; for (const i of dug) sand[i] *= 0.25;
  const raw = JSON.stringify({ v: 1, sand: b64(sand.buffer), P: { x: 4, z: 9, yaw: 1 }, G: { money: 1234, earned: 5000, carried: 7, panes: 3, hopper: 2, delivered: 4000, tier: { bag: 3, tool: 2, glove: 1, feet: 1, eye: 1 }, stats: { trips: 50, dug: 4100, finds: 2, time: 900 }, found: { coin: 2 }, ruins: { obelisk: true } } });
  const save = legacy.convert(raw, { makeEngine: make, unb64 });
  const e = new Engine(g.bundle, { registries: g.registries, state: save.state });
  assert.equal(e.wallet.balance, 1234);
  assert.equal(e.inventories.carried.amount('sand'), 7);
  assert.equal(e.inventories.storage.amount('glass-pane'), 3);
  assert.equal(e.tech.ladder('carry').filter(n => e.tech.has(n.id)).length, 4);   // starting tier + 3
  assert.equal(e.tech.ladderPosition('tool').current.id, e.tech.ladder('tool')[2].id);
  assert.equal(e.counters['delivered:sand'], 4000);
  assert.ok(e.discoveries.stateIndex('sunken-obelisk') >= 2);
  for (const i of dug) assert.ok(Math.abs(e.world.sand[i] - (e.world.sand0[i] - depth[i] * K * 0.75)) < 1e-3);
  assert.throws(() => legacy.convert('{"v":2}', { makeEngine: make, unb64 }), /v1/);
});

test('invalid game definitions are rejected with meaningful errors', async () => {
  const g = await game('orbital-janitor');
  assert.deepEqual(validateBundle(g.bundle, g.registries).errors, []);
  const bad = clone(g.bundle);
  bad.technology.nodes.find(n => n.id === 'collection-drone').requires = ['no-such-tech'];
  bad.technology.nodes.find(n => n.id === 'trade-contract').effects.push({ type: 'unlock-recipe', id: 'missing-recipe' });
  bad.recipes.recipes[0].inputs = { 'unobtainium': 1 };
  bad.technology.nodes.find(n => n.id === 'cargo-drone').requires = ['autonomous-salvage-tug'];       // cycle
  bad.discoveries.discoveries[0].stages.detect.type = 'telepathy';
  bad.technology.nodes.push({ id: 'collection-drone', name: 'Duplicate', cost: {}, effects: [] });
  const { errors } = validateBundle(bad, g.registries), all = errors.join('\n');
  for (const needle of ['no-such-tech', 'missing-recipe', 'unobtainium', 'cycle', 'telepathy', 'collection-drone']) assert.match(all, new RegExp(needle), needle);
  assert.throws(() => new Engine(bad, { registries: g.registries }), DefinitionError);
  // unreachable technology is reported
  const unreach = clone(g.bundle);
  unreach.technology.nodes.push({ id: 'orphan', name: 'Orphan', locked: true, cost: { credits: 1 }, effects: [] });
  assert.match(validateBundle(unreach, g.registries).warnings.concat(validateBundle(unreach, g.registries).errors).join('\n'), /orphan/);
});
