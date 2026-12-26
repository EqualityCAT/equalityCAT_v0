import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as ort from 'onnxruntime-web';

import { createRecognizer } from '../src/services/recognizerService.js';
import { pickVoice } from '../src/services/ttsService.js';
import { ASL_MODEL_VERSION } from '../src/config/features.js';

const read = (name) => readFile(new URL(`../public/models/${ASL_MODEL_VERSION}/${name}`, import.meta.url));
const json = async (name) => JSON.parse(await read(name));
ort.env.wasm.numThreads = 1;

const [model, labels, preprocessing, { fixtures }] = await Promise.all([
  read('model.onnx'), json('labels.json'), json('preprocessing.json'), json('parity_fixtures.json'),
]);
const recognizer = await createRecognizer({ ort, model: new Uint8Array(model), labels, preprocessing });
const toSequence = (values) => Float32Array.from(values, (value) => (value === null ? NaN : value));

for (const fixture of fixtures) {
  test(`logits match PyTorch for clip ${fixture.video_id} (${fixture.gloss})`, async () => {
    const logits = await recognizer.logits(toSequence(fixture.landmarks));
    assert.equal(logits.length, 2000);
    let worst = 0;
    logits.forEach((value, i) => { worst = Math.max(worst, Math.abs(value - fixture.logits[i])); });
    assert.ok(worst < 1e-3, `max abs diff ${worst}`);
  });
}

test('predict returns five sorted glosses and never claims acceptance without a policy', async () => {
  const result = await recognizer.predict(toSequence(fixtures[0].landmarks));
  assert.equal(result.top5.length, 5);
  assert.ok(result.top5.every((item, i, all) => item.gloss && (i === 0 || item.prob <= all[i - 1].prob)));
  assert.equal(result.accepted, null);
  assert.equal(result.modelVersion, ASL_MODEL_VERSION);
});

test('clips longer than the model limit are refused', async () => {
  await assert.rejects(recognizer.predict(new Float32Array(65 * 65 * 3)), /at most 64/);
});

test('only on-device voices are used', () => {
  const online = { lang: 'en-US', localService: false };
  const local = { lang: 'en_GB', localService: true };
  assert.equal(pickVoice([online, local], 'en-US'), local);
  assert.equal(pickVoice([online], 'en-US'), null);
});
