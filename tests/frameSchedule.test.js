import test from 'node:test';
import assert from 'node:assert/strict';
import { nextFrame } from '../src/utils/frameSchedule.js';
import { isSameOriginUrl } from '../src/utils/sameOrigin.js';

test('while recording, frames are tracked in capture order', () => {
  assert.equal(nextFrame({ done: -1, captured: 0, sample: null }), null);
  assert.equal(nextFrame({ done: -1, captured: 3, sample: null }), 0);
  assert.equal(nextFrame({ done: 2, captured: 3, sample: null }), null);
});

test('after recording, only untracked sampled frames remain', () => {
  const sample = [0, 2, 4, 6, 8];
  assert.equal(nextFrame({ done: 3, captured: 9, sample }), 4);
  assert.equal(nextFrame({ done: 4, captured: 9, sample }), 6);
  assert.equal(nextFrame({ done: 8, captured: 9, sample }), null);
  assert.equal(nextFrame({ done: 8, captured: 20, sample: [0, 19] }), 19);
});

test('only same-origin, blob and data URLs pass the worker request guard', () => {
  const origin = 'http://localhost:5173';
  assert.ok(isSameOriginUrl('/mediapipe/1.2.3/hand_landmarker.task', origin));
  assert.ok(isSameOriginUrl('http://localhost:5173/x.wasm', origin));
  assert.ok(isSameOriginUrl('blob:http://localhost:5173/abc', origin));
  assert.ok(!isSameOriginUrl('https://odml.pa.googleapis.com/v1/log', origin));
  assert.ok(!isSameOriginUrl('http://localhost:9999/x', origin));
});
