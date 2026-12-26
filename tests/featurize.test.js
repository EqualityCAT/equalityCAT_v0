import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import { featurize, fixHands, hasHands, sampleIndices, toFloat16 } from '../src/utils/featurize.js';
import { packLandmarks } from '../src/services/landmarkService.js';
import { medianFrameSeconds } from '../src/services/sequenceService.js';
import { ASL_MODEL_VERSION } from '../src/config/features.js';

const { fixtures } = JSON.parse(await readFile(new URL(`../public/models/${ASL_MODEL_VERSION}/parity_fixtures.json`, import.meta.url), 'utf8'));
const toSequence = (values) => Float32Array.from(values, (value) => (value === null ? NaN : value));

for (const fixture of fixtures) {
  test(`features match Python for clip ${fixture.video_id} (${fixture.gloss})`, () => {
    const features = featurize(fixHands(toSequence(fixture.landmarks)));
    assert.equal(features.length, fixture.frames * 431);
    let worst = 0;
    features.forEach((value, i) => { worst = Math.max(worst, Math.abs(value - fixture.features[i])); });
    assert.ok(worst < 1e-4, `max abs diff ${worst}`);
  });
}

test('frame sampling matches numpy linspace().round()', () => {
  assert.deepEqual(sampleIndices(3, 64), [0, 1, 2]);
  assert.deepEqual(sampleIndices(6, 3), [0, 2, 5]); // 2.5 rounds to even
  const long = sampleIndices(118, 64);
  assert.equal(long.length, 64);
  assert.equal(long[0], 0);
  assert.equal(long[63], 117);
});

test('float16 rounding matches half precision', () => {
  assert.equal(toFloat16(0.1), 0.0999755859375);
  assert.equal(toFloat16(-1.2345), -1.234375);
  assert.ok(Number.isNaN(toFloat16(NaN)));
});

test('hands are moved to the nearest wrist and missing hands stay missing', () => {
  const sequence = new Float32Array(65 * 3).fill(NaN);
  const put = (p, x, y) => sequence.set([x, y, 0], p * 3);
  put(15, 1, 0); put(16, 0, 0); put(23, 0, 0); // hand in the left slot sits on the right wrist
  const fixed = fixHands(sequence);
  assert.ok(Number.isNaN(fixed[23 * 3]));
  assert.equal(fixed[44 * 3], 0);
  assert.equal(hasHands(fixed), true);
  assert.equal(hasHands(new Float32Array(65 * 3).fill(NaN)), false);
  assert.ok(featurize(new Float32Array(65 * 3 * 2).fill(NaN)).every((value) => value === 0));
});

test('two hands with the same label use both slots', () => {
  const hand = (x) => Array.from({ length: 21 }, () => ({ x, y: 0.5, z: 0 }));
  const label = [{ categoryName: 'Left' }];
  const packed = packLandmarks({ landmarks: [] }, { landmarks: [hand(0.25), hand(0.5)], handedness: [label, label] }, 2);
  assert.equal(packed[23 * 3], 0.5);
  assert.equal(packed[44 * 3], 1);
  assert.ok(Number.isNaN(packed[0]));
});

test('frame duration ignores a dropped frame', () => {
  assert.ok(Math.abs(medianFrameSeconds([0, 0.04, 0.08, 0.16, 0.2]) - 0.04) < 1e-9);
});
