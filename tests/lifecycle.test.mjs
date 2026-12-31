// Every consumer can follow a world's changes, and a renderer gives back what an engine used.
import test from 'node:test';
import assert from 'node:assert/strict';
import { engine } from './helpers.mjs';
import { Renderer } from '../engine/rendering/Renderer.js';

test('two consumers both see the same heightfield change', async () => {
  const w = (await engine('example-snowfield')).world, a = w.version, b = w.version;
  w.touch(2, 5, 3, 7);
  assert.deepEqual(w.changedSince(a), [[2, 5, 3, 7]]);
  assert.deepEqual(w.changedSince(b), [[2, 5, 3, 7]]);
  assert.deepEqual(w.changedSince(w.version), []);
});

test('a consumer left far behind is given the whole grid', async () => {
  const w = (await engine('example-snowfield')).world, since = w.version;
  for (let i = 0; i < 400; i++) w.touch(1, 1, 1, 1);
  assert.deepEqual(w.changedSince(since), [[0, w.N - 1, 0, w.N - 1]]);
});

test('restoring a sea floor marks ground that was dug since the save', async () => {
  const w = (await engine('fathomless')).world, saved = w.serialize();
  w.addMod(3, 4, -1);
  const since = w.version;
  w.restore(saved);
  assert.deepEqual(w.changedSince(since), ['0,0']);
});

test('release frees every mesh and buffer once', () => {
  let live = 0;
  const gl = new Proxy({}, { get: (_, k) => (k === 'createBuffer' ? () => ({ id: ++live }) : k === 'deleteBuffer' ? () => { live--; } : () => {}) });
  const r = Object.assign(Object.create(Renderer.prototype), { gl, live: { meshes: new Set(), buffers: new Set() } });
  const kept = r.mesh(new Float32Array(9), new Uint16Array(3));
  r.deleteMesh(r.mesh(new Float32Array(9))); r.buffer();
  r.release(); r.deleteMesh(kept);
  assert.equal(live, 0);
});
