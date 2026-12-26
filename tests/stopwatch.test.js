import test from 'node:test';
import assert from 'node:assert/strict';
import { createStopwatch } from '../src/utils/stopwatch.js';

test('laps record step durations and per-frame cost', () => {
  let t = 0;
  const watch = createStopwatch(() => t);
  t = 100; watch.lap('load');
  t = 400; watch.lap('landmarks', 60);
  assert.deepEqual(watch.steps, [
    { step: 'load', ms: 100 },
    { step: 'landmarks', ms: 300, frames: 60, msPerFrame: 5 },
  ]);
  t = 450;
  assert.equal(watch.since('load'), 350);
  assert.equal(watch.since('missing'), 450);
});
