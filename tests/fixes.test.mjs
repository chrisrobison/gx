// Regressions for the crash and player-visible bugs in docs/REMEDIATION-PLAN.md, phase 1.
import test from 'node:test';
import assert from 'node:assert/strict';
import { engine, game } from './helpers.mjs';
import { stepVessel, toWorld } from '../engine/modules/ocean/sim/Vessel.js';
import { AudioEngine } from '../engine/audio/AudioEngine.js';
import { Input } from '../engine/input/Input.js';
import { FlightController } from '../engine/modules/flight/FlightController.js';
import { OceanController } from '../engine/modules/ocean/OceanController.js';
import { siteShown } from '../engine/ui/Minimap.js';
import { msaaSamples } from '../engine/modules/ocean/render/OceanRenderer.js';

test('an unanchored boat drifts the way the wind waves travel', async () => {
  const e = await engine('fathomless'), sea = e.systems.sea;
  for (const bearing of [0, 70, 180, 290]) {
    sea.state.windB = bearing;
    const b = { x: 0, z: 0, yaw: 0, v: 0, anchored: false };
    const still = { current: { at: () => [0, 0, 0] }, look: () => ({ wind: 10 }), state: sea.state };
    stepVessel(b, {}, 1, { sea: still, world: { surfaceHeight: () => -100 }, spec: { length: 8 } });
    const th = sea.spectrum('fair', bearing).windTh;
    assert.ok((b.x * Math.cos(th) + b.z * Math.sin(th)) / Math.hypot(b.x, b.z) > 0.99, `bearing ${bearing}`);
  }
});

test('turning cannot swing a boat onto the shallows', () => {
  const world = { surfaceHeight: (x, z) => (z > 3 ? 0 : -10) }, spec = { length: 10 };
  const b = { x: 0, z: 0, yaw: Math.PI / 2, v: 2, anchored: true };
  for (let i = 0; i < 300; i++) {
    stepVessel(b, { turn: 1, throttle: 0.5 }, 1 / 30, { world, spec });
    for (const l of [-5, 0, 5]) assert.ok(world.surfaceHeight(...toWorld(b, 0, l)) < -0.7, `step ${i}`);
  }
});

// energy used in two seconds by a machine that is working, stepped at a given size
async function drained(id, type, dt, prepare) {
  const e = await engine(id), A = e.automation, t = A.type(type), B = e.registries.behaviors.get(t.behavior);
  const a = { id: 1, pos: [0, 0, 0], state: 'collect', timer: -1e9, energy: t.energy.capacity, target: { point: [0, 0, 0], idx: 0 }, delivered: 0, heading: 0 };
  prepare?.(a);
  for (let i = 0; i < Math.round(2 / dt); i++) B.step(a, t, dt, A);
  return t.energy.capacity - a.energy;
}

for (const [id, type] of [['gold-fever', 'survey-drone'], ['snowbound', 'plow-crew']]) {
  test(`${type} drains the same energy near the player and far away`, async () => {
    const near = await drained(id, type, 1 / 30), far = await drained(id, type, 0.5);
    assert.ok(near > 0 && Math.abs(near - far) < 1e-6, `${near} near, ${far} far`);
  });
}

test('a machine pays travel energy only for the time it travelled', async () => {
  const e = await engine('snowbound'), A = e.automation, t = A.type('plow-crew');
  const a = { pos: [0, 0, 0], energy: 100 };
  const { used } = A.moveTo(a, t, [1, 0, 0], 10);
  assert.ok(Math.abs((100 - a.energy) - t.energy.drain * used) < 1e-9);
});

test('a shallow reading leaves what a deeper one found', async () => {
  const e = await engine('gold-fever'), S = e.systems.survey;
  const c = [...Array(S.prec.length).keys()].find(i => { const deep = S.probe(i, 4).best; return deep && deep.cover > 1.2; });
  assert.ok(c !== undefined, 'a cell with buried ore');
  S.read(c, { sigma: 0.2, depth: 4 });
  const before = [S.mat[c], S.cover[c], S.thick[c], S.mu[c], S.prec[c], S.depth[c]];
  S.read(c, { sigma: 0.3, depth: 1, weight: 0.5, salt: 'det' });
  assert.deepEqual([S.mat[c], S.cover[c], S.thick[c], S.mu[c], S.prec[c], S.depth[c]], before);
});

test('a sound longer than the noise buffer is not cut off', () => {
  const made = [], node = () => ({ connect() {}, frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, Q: {}, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } });
  const audio = new AudioEngine();
  audio.ctx = { currentTime: 0, createBiquadFilter: node, createGain: node, createBufferSource: () => { const s = { ...node(), start() {}, stop() {} }; made.push(s); return s; } };
  audio.burst({ burst: 500, dur: 1.4, gain: 0.1 });
  assert.equal(made[0].loop, true);
});

test('typing in a text box does not reach the game', () => {
  const on = {}, saved = [globalThis.addEventListener, globalThis.document];
  globalThis.addEventListener = (type, fn) => { on[type] = fn; };
  globalThis.document = { addEventListener() {} };
  try {
    const input = new Input({ addEventListener() {} }), heard = [];
    input.onKey(ev => heard.push(ev.code));
    const key = (code, target) => on.keydown({ code, target, preventDefault() {} });
    key('KeyE', { tagName: 'TEXTAREA' }); key('KeyJ', { tagName: 'INPUT', type: 'text' });
    assert.deepEqual(heard, []); assert.equal(input.down('KeyE'), false);
    key('KeyE', { tagName: 'INPUT', type: 'range' }); key('Escape', { tagName: 'TEXTAREA' }); key('KeyM', { tagName: 'BODY' });
    assert.deepEqual(heard, ['KeyE', 'Escape', 'KeyM']);
  } finally { [globalThis.addEventListener, globalThis.document] = saved; }
});

test('each vehicle names its own settings toggles', () => {
  const ocean = OceanController.prototype.toggles.call({ x: { assist: { depthHold: true, currentAssist: false } } });
  assert.deepEqual(ocean.map(t => [t.kind, t.value]), [['assist', 'On'], ['stabilize', 'Off']]);
  assert.ok(ocean.every(t => !/flight|view/i.test(t.label)));
  const flight = FlightController.prototype.toggles.call({ assist: false, stabilized: true });
  assert.deepEqual(flight.map(t => t.value), ['Off', 'Stabilised']);
});

test('a discovery marked for the map is shown as soon as it is detected', async () => {
  const { bundle } = await game('gold-fever'), d = bundle.discoveries.discoveries.find(x => x.map === true);
  assert.equal(siteShown(d, 1, false), true);
  assert.equal(siteShown(d, 0, true), false);
  assert.equal(siteShown({}, 1, false), false);
  assert.equal(siteShown({}, 2, false), true);
});

test('multisampling follows what the float format supports', () => {
  const gl = supported => ({ getInternalformatParameter: (_, format) => (format === 'RGBA16F' ? supported : [8, 4, 2]), RENDERBUFFER: 'rb', SAMPLES: 's', RGBA16F: 'RGBA16F', DEPTH_COMPONENT24: 'd24' });
  assert.equal(msaaSamples(gl([8, 4]), 4), 4);
  assert.equal(msaaSamples(gl([2]), 4), 2);
  assert.equal(msaaSamples(gl([]), 4), 0);
});
