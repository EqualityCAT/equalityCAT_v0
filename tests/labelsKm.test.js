import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import { khmerLookup, topK } from '../src/services/recognizerService.js';
import { ASL_MODEL_VERSION } from '../src/config/features.js';

const json = async (name) => JSON.parse(await readFile(new URL(`../public/models/${ASL_MODEL_VERSION}/${name}`, import.meta.url)));
const [labels, kmBundle] = await Promise.all([json('labels.json'), json('labels_km.json')]);

test('labels_km.json keeps every English gloss unchanged and in class order', () => {
  assert.equal(kmBundle.labels.length, labels.length);
  kmBundle.labels.forEach((entry, i) => {
    assert.equal(entry.id, i);
    assert.equal(entry.gloss, labels[i]);
    assert.ok(typeof entry.km === 'string' && entry.km.trim().length > 0, `empty Khmer for ${entry.gloss}`);
  });
});

test('khmerLookup refuses a file that does not line up with labels.json', () => {
  assert.equal(khmerLookup(labels, kmBundle).length, labels.length);
  const shifted = { labels: kmBundle.labels.slice(1) };
  assert.equal(khmerLookup(labels, shifted), null);
  const renamed = { labels: kmBundle.labels.map((e, i) => (i === 5 ? { ...e, gloss: 'other' } : e)) };
  assert.equal(khmerLookup(labels, renamed), null);
  assert.equal(khmerLookup(labels, null), null);
});

test('topK attaches Khmer by class index, or null without a lookup', () => {
  const logits = new Float32Array(labels.length);
  logits[0] = 10; // "book"
  assert.deepEqual(topK(logits, labels, 1, khmerLookup(labels, kmBundle))[0].km, 'សៀវភៅ');
  assert.equal(topK(logits, labels, 1)[0].km, null);
});
