import test from 'node:test';
import assert from 'node:assert/strict';
import { clipBounds, fitTransform, frameIndexAt, frameLines, handOrder, headCircle, isValidClip } from '../src/utils/skeleton.js';

const empty = (n) => Array.from({ length: n }, () => [null, null, null]);
function makeClip(frames = 2) {
  const pose = Array.from({ length: frames }, () => empty(33));
  const left = Array.from({ length: frames }, () => empty(21));
  const right = Array.from({ length: frames }, () => empty(21));
  pose.forEach((p) => { p[11] = [0.5, 0, 0]; p[12] = [-0.5, 0, 0]; p[13] = [0.7, 0.6, 0]; p[15] = [0.6, 1, 0.2]; p[16] = [-0.6, 1, -0.1]; });
  left[0][0] = [0.6, 1, 0]; left[0][1] = [0.65, 1.1, 0];
  return { fps: 25, frames, pose, left, right };
}

test('isValidClip checks frame counts and point counts', () => {
  assert.ok(isValidClip(makeClip()));
  const bad = makeClip(); bad.left.pop();
  assert.ok(!isValidClip(bad));
  assert.ok(!isValidClip({ ...makeClip(), fps: 0 }));
});

test('frameIndexAt loops or holds the last frame', () => {
  assert.equal(frameIndexAt(0, 25, 10), 0);
  assert.equal(frameIndexAt(200, 25, 10), 5);
  assert.equal(frameIndexAt(480, 25, 10), 2);
  assert.equal(frameIndexAt(480, 25, 10, false), 9);
  assert.equal(frameIndexAt(100, 25, 1), 0);
});

test('bounds and fit keep the figure and head inside the canvas', () => {
  const b = clipBounds(makeClip());
  assert.deepEqual(b, { minX: -0.6, minY: 0, maxX: 0.7, maxY: 1.1 });
  const f = fitTransform(b, 300, 300);
  for (const [x, y] of [[b.minX, -1.1], [b.maxX, b.maxY]]) {
    assert.ok(f.x(x) >= 0 && f.x(x) <= 300 && f.y(y) >= 0 && f.y(y) <= 300);
  }
});

test('lines skip missing points; the farther hand is drawn first', () => {
  const clip = makeClip();
  const lines = frameLines(clip, 0);
  assert.equal(lines.filter((l) => l.part === 'body').length, 3); // 11-12, 11-13, 13-15; nothing touching missing 14
  assert.equal(lines.filter((l) => l.part === 'left').length, 1);
  assert.deepEqual(handOrder(clip.pose[0]), ['left', 'right']); // left wrist z 0.2 is farther
  assert.equal(headCircle(clip.pose[0]), null);
  clip.pose[0][24] = [-0.5, 2, 0]; // one hip only: no torso lines
  assert.equal(frameLines(clip, 0).filter((l) => l.part === 'body').length, 3);
  clip.pose[0][23] = [0.5, 2, 0]; // both hips: 11-23, 12-24, 23-24 added
  assert.equal(frameLines(clip, 0).filter((l) => l.part === 'body').length, 6);
});
