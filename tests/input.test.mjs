import test from 'node:test';
import assert from 'node:assert/strict';
import { Input } from '../engine/input/Input.js';

// Pointer lock is asynchronous both ways, so fake it: tests decide when each change lands.
function setup() {
  const on = {};
  globalThis.addEventListener = () => {};
  globalThis.document = { pointerLockElement: null, addEventListener: (t, fn) => { on[t] = fn; }, exitPointerLock() { this.released = true; } };
  const canvas = { addEventListener() {}, requestPointerLock() {} }, lost = [];
  const input = new Input(canvas, { onLockLost: why => lost.push(why || 'lost') });
  const land = held => { document.pointerLockElement = held ? canvas : null; on.pointerlockchange(); };
  return { input, land, lost };
}

test('a capture that lands after play has stopped is released, not left on the menu', () => {
  const { input, land } = setup();
  input.active = true; input.lock(); input.active = false;
  land(true);
  assert.equal(document.released, true);
});

test('the late release of an old capture does not pause the game that asked for a new one', () => {
  const { input, land, lost } = setup();
  input.active = true; input.lock(); land(true);
  input.lock();                    // closed a panel before the release arrived
  land(false);
  assert.deepEqual(lost, []);
  assert.equal(input.pending, true);
  land(true);
  assert.equal(input.locked, true);
  assert.equal(document.released, undefined);
});

test('losing the capture while playing still pauses', () => {
  const { input, land, lost } = setup();
  input.active = true; input.lock(); land(true); land(false);
  assert.deepEqual(lost, ['lost']);
});
