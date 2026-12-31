// The smaller defects from the project review.
import test from 'node:test';
import assert from 'node:assert/strict';
import { game, engine, step, total } from './helpers.mjs';
import { evaluate, progress } from '../engine/core/Conditions.js';
import { EventBus } from '../engine/core/EventBus.js';
import { Random } from '../engine/core/Random.js';
import { applyEffects, isKnownEffect } from '../engine/core/Effects.js';
import { Marine } from '../engine/modules/ocean/sim/Marine.js';
import { Water } from '../engine/modules/water/Water.js';
import { Bathymetry } from '../engine/modules/ocean/sim/Bathymetry.js';

test('a condition with two bounds checks both, and progress suits an upper bound', () => {
  const e = { counters: { x: 9 } };
  assert.equal(evaluate({ counter: 'x', gte: 2, lte: 5 }, e), false);
  assert.equal(evaluate({ counter: 'x', gte: 2, lte: 10 }, e), true);
  assert.equal(progress({ counter: 'x', lte: 20 }, e), 1);
  assert.equal(progress({ counter: 'x', lt: 5 }, e), 0);
  assert.equal(progress({ counter: 'x', eq: 90 }, e), 0);
  assert.equal(progress({ counter: 'x', gte: 18 }, e), 0.5);
});

test('an event reaches every listener once, and once() can be cancelled', () => {
  const bus = new EventBus(), seen = [];
  bus.on('a', () => { throw new Error('boom'); }); bus.on('a', () => seen.push('second'));
  assert.throws(() => bus.emit('a'), /boom/);
  assert.deepEqual(seen, ['second']);
  let all = 0; bus.on('*', () => all++); bus.emit('*'); assert.equal(all, 1);
  let once = 0; const fn = () => once++; bus.once('b', fn); bus.off('b', fn); bus.emit('b'); assert.equal(once, 0);
});

test('an item with no weight is never picked, and forked streams do not cancel out', () => {
  const r = new Random(7); r.next = () => 0;
  assert.equal(r.weighted([{ id: 'never', weight: 0 }, { id: 'yes', weight: 1 }]).id, 'yes');
  const a = new Random(7);
  assert.notEqual(a.fork('a').fork('a').seed, a.seed);
  assert.notEqual(a.fork('a').fork('b').seed, a.fork('b').fork('a').seed);
});

test('a name from Object.prototype is not an effect', () => {
  const e = { registries: { effects: new Map() }, effects: [] };
  assert.equal(!!isKnownEffect('constructor', e.registries), false);
  assert.throws(() => applyEffects([{ type: 'toString' }], e, 'x'), /Unknown effect/);
});

test('a full bag neither picks up a dropped load nor says it did', async () => {
  const e = await engine('fathomless'), s = e.systems.salvage, bag = e.inventories.carried;
  const load = { id: 'bag:1', x: 0, y: 0, z: 0, load: { [e.catalog.ids()[0]]: 3 }, resource: 'bag' };
  s.bags = [load]; s.target = () => load; bag.room = () => 0; bag.add = () => 0;
  let collected = 0; e.events.on('salvage:collected', () => collected++);
  assert.equal(s.interact().ok, false); assert.equal(collected, 0); assert.equal(s.bags.length, 1);
});

test('unloading reports everything moved, locker and storage together', async () => {
  const e = await engine('fathomless'), s = e.systems.salvage, id = e.catalog.ids()[0];
  e.inventories.carried.add(id, 2, { force: true });
  e.processing.deposit = (f, bag) => { bag.remove(id, 1); return { [id]: 1 }; };
  let moved; e.events.on('salvage:unloaded', x => moved = x.moved);
  s.unload();
  assert.equal(moved[id], 2);
});

test('water has no current on the border of the map', async () => {
  const w = (await engine('gold-fever')).world, water = w.water, N = w.N;
  assert.ok(water instanceof Water);
  for (const c of [0, N - 1, N * (N - 1), N * N - 1, N * 5, N * 5 + N - 1, 5]) { water.d[c] = 1; const v = water.flow(c); assert.ok(v.every(Number.isFinite), `vertex ${c}: ${v}`); }
});

test('two sanders do not salt the same road', async () => {
  const e = await engine('snowbound'), C = e.systems.contracts, A = e.automation;
  e.wallet.earn(1e6); e.stats.addModifier({ stat: 'contractPay', op: 'set', value: 1, source: 't' });
  e.tech.buy('contracts-school-lane', { free: true }); step(e, 2, 0.25);
  const id = [...A.types.values()].find(t => t.behavior === 'sander').id;
  A.add(id, 2); step(e, 1, 0.25);
  const targets = A.agents.filter(a => a.type === id && a.target).map(a => a.target.contract);
  assert.equal(targets.length, new Set(targets).size, targets.join(' '));
});

test('an animal that roams out of its cell is still seen', async () => {
  const e = await engine('fathomless'), m = new Marine(e, { cell: 48, species: [{ id: 'whale', density: 1, size: 2, speed: 1, roam: 200, depth: [0, 9999] }] });
  e.world.surfaceHeight = () => -100;
  const g = m.cell(0, 0)[0], a = m.animal(g, 0, 0);
  assert.ok(Math.hypot(a.x - g.x, a.z - g.z) > 80, 'it is well outside its cell');
  assert.ok(m.near(a.x, a.y, a.z, 10, 0).some(x => Math.hypot(x.x - a.x, x.z - a.z) < 1), 'not seen where it is');
});

test('washing tailings again does not count their gold as fed twice', async () => {
  const e = await engine('gold-fever');
  const emit = recipe => { const r = e.processing.recipes.get(recipe); e.events.emit('facility:produced', { facility: r.facility, recipe, batches: 1 }); };
  emit('wash-sluice-gravel-high'); const fed = e.counters['gold:fed'], rec = e.counters['gold:recovered'];
  emit('rewash-sluice-tailings');
  assert.equal(e.counters['gold:fed'], fed);
  assert.ok(e.counters['gold:recovered'] > rec);
});

test('the submersible stays outside solid things while shedding weight', async () => {
  const e = await engine('fathomless'), x = e.systems.expedition, w = e.world;
  let pushed = 0; const real = w.collideSphere.bind(w); w.collideSphere = (p, v, r) => { pushed++; return real(p, v, r); };
  const c = { x: 500, y: -200, z: 500, vx: 0, vy: 0, vz: 0 };
  w.surfaceHeight = () => -3000;
  x.ballast(c, -1, 6000, 0.1);
  assert.ok(pushed > 0);
});

test('the sea floor has no step around islands, and canyons meander', async () => {
  const b = (await engine('fathomless')).world.bathymetry;
  for (const I of b.islands) for (let th = 0; th < 6.28; th += 0.1) {
    const R = I.R * 1.15 + 60, at = r => b.shoreDistance(I.x + Math.cos(th) * r, I.z + Math.sin(th) * r);
    assert.ok(Math.abs(at(R + 0.01) - at(R - 0.01)) < 0.1, `step of ${Math.abs(at(R + 0.01) - at(R - 0.01)).toFixed(2)} m`);
  }
  const f = { type: 'canyon', from: [0, 0], to: [1000, 0], width: 60, depth: 100 }, c = new Bathymetry({ seed: 3 });
  // the bottom of the cut, across it, at several points along it
  const floor = u => { let best = 0, at = 0; for (let z = -80; z <= 80; z += 0.5) { const h = c.apply(f, u, z, 0); if (h < best - 1e-9) { best = h; at = z; } } return { at, depth: -best }; };
  const line = [200, 300, 400, 500, 600, 700, 800].map(floor);
  assert.ok(line.every(p => p.depth > 99), 'the canyon keeps its depth: ' + line.map(p => p.depth.toFixed(0)).join(' '));
  assert.ok(line.some(p => Math.abs(p.at) > 3), 'and wanders: ' + line.map(p => p.at).join(' '));
});

import { waterMesh } from '../engine/modules/water/WaterSurface.js';
import { generateCascade, specParams } from '../engine/modules/ocean/sim/WaveSpectrum.js';
import { Renderer } from '../engine/rendering/Renderer.js';
import { Game } from '../engine/Game.js';
import { Input } from '../engine/input/Input.js';
import { HeightfieldView } from '../engine/modules/heightfield/HeightfieldView.js';
import { validateBundle } from '../engine/tools/GameValidator.js';

test('water is split along the same diagonal as the ground under it', () => {
  const N = 6, w = { N, CELL: 1, HALF: 2.5, H: new Float32Array(N * N) }, d = new Float32Array(N * N).fill(1);
  const v = waterMesh(w, { d, flow: (c, out) => out }), stride = v.length / (9 * 6);
  assert.ok(stride >= 1);
  // each triangle of a cell uses the corners (0,0) and (1,1)
  for (let t = 0; t < 2; t++) {
    const corners = [0, 1, 2].map(k => [v[(t * 3 + k) * 9], v[(t * 3 + k) * 9 + 2]]);
    const lo = [Math.min(...corners.map(c => c[0])), Math.min(...corners.map(c => c[1]))];
    for (const off of [0, 1]) assert.ok(corners.some(c => c[0] === lo[0] + off && c[1] === lo[1] + off), JSON.stringify(corners));
  }
});

test('a coarser sea is the same sea', () => {
  const sp = specParams({ wind: 9, windTh: 1, swellH: 1, swellT: 9, swellTh: 2 });
  for (const c of [0, 1]) {
    const big = generateCascade(sp, c, 256), small = generateCascade(sp, c, 128);
    let compared = 0;
    for (let y = 0; y < 128; y += 7) for (let x = 0; x < 128; x += 7) {
      const a = small.re[y * 128 + x], b = big.re[(y + 64) * 256 + x + 64];
      assert.equal(a, b); if (a) compared++;
    }
    assert.ok(compared > 0);
  }
});

test('placing a label on screen does not force a layout', () => {
  const r = { PV: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], cssW: 200, cssH: 100, canvas: { getBoundingClientRect() { throw new Error('layout'); } } };
  assert.deepEqual(Renderer.prototype.project.call(r, [0, 0, 0]), [100, 50]);
});

test('leaving play silences the loops of tools and vehicles', () => {
  const set = {}, el = { hidden: false };
  const g = { def: { audio: { ambient: 'wind', loops: { wind: {}, engine: {} } } }, audio: { set: (id, v) => set[id] = v }, $: () => el, hud: el, input: { reset() {}, unlock() {} } };
  Game.prototype.setState.call(g, 'pause');
  assert.deepEqual(set, { engine: 0 });
});

test('giving up the mouse cancels a capture still on its way, and one finger owns each control', () => {
  const on = {}, listen = target => ({ addEventListener: (type, fn) => (on[target + type] ||= []).push(fn), setPointerCapture() {} });
  const old = { addEventListener: globalThis.addEventListener, document: globalThis.document };
  globalThis.addEventListener = () => {}; globalThis.document = { ...listen('doc:'), pointerLockElement: null, exitPointerLock() {} };
  try {
    const canvas = listen('canvas:'), stick = { ...listen('stick:'), firstElementChild: { style: {} }, getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) };
    const input = new Input(canvas, { touch: true }); input.active = true;
    input.pending = true; input.unlock(); assert.equal(input.pending, false);
    input.bindTouch(stick, {});
    const fire = (name, e) => on[name].forEach(fn => fn({ pointerType: 'touch', ...e }));
    fire('stick:pointerdown', { pointerId: 1, clientX: 100, clientY: 50 }); fire('stick:pointerdown', { pointerId: 2, clientX: 0, clientY: 50 });
    assert.equal(input.stick.x, 1, 'a second finger took the stick');
    fire('canvas:pointerdown', { pointerId: 3, clientX: 0, clientY: 0 }); fire('canvas:pointerdown', { pointerId: 4, clientX: 500, clientY: 0 });
    fire('canvas:pointermove', { pointerId: 3, clientX: 10, clientY: 0 });
    assert.ok(input.dx > 0, 'a second finger took over looking');
    input.reset(); assert.equal(stick.firstElementChild.style.transform, '');
  } finally { Object.assign(globalThis, old); }
});

test('merged decor keeps the parts that glow or are see-through apart', () => {
  const tri = new Float32Array(27), drawn = [];
  const view = Object.assign(Object.create(HeightfieldView.prototype), {
    w: { entities: [{ x: 0, z: 0, asset: 'lamp' }], HALF: 10, surfaceHeight: () => 0 },
    g: { assets: { buildParts: () => [{ mb: { count: 3, data: () => tri } }, { mb: { count: 3, data: () => tri }, emis: [1, 1, 0] }, { mb: { count: 3, data: () => tri }, alpha: 0.4, mode: 3 }] } },
    r: { mesh: () => ({}), replaceMesh() {}, draw: (mesh, I, mode, emis, alpha) => drawn.push([mode, emis?.[0], alpha]), transparent() {} },
    e: { def: {} }, decorChunks: null, decorDirty: new Set(),
  });
  view.drawDecorBatched([0, 0, 0]);
  assert.deepEqual(drawn.sort(), [[0, 0, 1], [0, 1, 1], [3, 0, 0.4]].sort());
});

test('a heightfield too big for its indices, or with too many materials, is refused', async () => {
  const { bundle, registries } = await game('snowbound'), b = structuredClone(bundle);
  b.game.world.size = 300;
  b.game.world.materials = Array.from({ length: 17 }, (_, i) => b.game.world.materials[i % b.game.world.materials.length]);
  const errors = validateBundle(b, registries).errors.map(x => JSON.stringify(x)).join('\n');
  assert.match(errors, /at most 256/); assert.match(errors, /at most 16/);
});

import { execFileSync } from 'node:child_process';
import { ROOT } from './helpers.mjs';

test('the validator catches misspelled keys and references to things that do not exist', async () => {
  const { bundle, registries } = await game('snowbound');
  const found = change => { const b = structuredClone(bundle); change(b); const r = validateBundle(b, registries); return [...r.errors, ...r.warnings].join('\n'); };
  const node = b => b.technology.nodes[0];
  assert.match(found(b => node(b).repeatble = true), /repeatble/);
  assert.match(found(b => b.game.world.generator = 'nope'), /nope/);
  assert.match(found(b => b.game.ui.hud.home = 'nope'), /nope/);
  assert.match(found(b => b.game.ui.hud.goal = 'nope'), /nope/);
  assert.match(found(b => b.game.ui.hud.storage = ['nope']), /nope/);
  assert.match(found(b => (b.game.audio ||= {}).ambient = 'nope'), /nope/);
  assert.match(found(b => node(b).track = 'nope'), /nope/);
  assert.match(found(b => b.resources[0].looksLike = 'nope'), /nope/);
  assert.match(found(b => b.recipes.facilities[0].outputTo = 'nope'), /nope/);
  assert.match(found(b => node(b).conditions = { countr: 'x', gte: 1 }), /countr/);
  assert.match(found(b => { const [a, c, d] = b.technology.nodes; a.exclusiveGroup = c.exclusiveGroup = 'g'; a.requires = c.requires = []; d.requires = [a.id, c.id]; }), /can never be bought/);
});

test('the three worlds answer alike', async () => {
  for (const id of ['orbital-janitor', 'snowbound', 'fathomless']) {
    const w = (await engine(id)).world;
    for (const s of w.getDiscoverableEntities({ center: [0, 0, 0], radius: 1e9 })) assert.ok('radius' in s && !('composition' in s), `${id} returns ${Object.keys(s)}`);
  }
  const ocean = (await engine('fathomless')).world;
  assert.deepEqual(ocean.deposit([500, 0, 500], { [ocean.resource]: 5 }), { [ocean.resource]: 5 });
  const flat = (await engine('trillion-grains')).world;
  assert.equal(flat.extract({ point: [30, 0, 30], radius: 1, amount: 5, limit: { quantity: 0 }, capabilities: () => 0 }).reason, 'full');
});

test('the simulator takes its flags in any order', () => {
  const out = execFileSync('node', ['tools/simulate.mjs', '--quiet', 'games/example-snowfield', '--hours', '0.01', '--strategy', 'all'], { cwd: ROOT }).toString();
  assert.match(out, /Summary/);
});
