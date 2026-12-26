import test from 'node:test';
import assert from 'node:assert/strict';
import { filterKhmerLabels } from '../src/services/aslLabelService.js';

const entries = [
  { id: 0, gloss: 'book', km: 'សៀវភៅ', note: null },
  { id: 1, gloss: 'drink', km: 'ផឹក', note: 'Verb "to drink".' },
  { id: 2, gloss: 'thank you', km: 'អរគុណ', note: null },
];

test('empty query returns everything', () => {
  assert.equal(filterKhmerLabels(entries).length, 3);
});

test('matches English gloss, Khmer and note text, case and space tolerant', () => {
  assert.deepEqual(filterKhmerLabels(entries, { query: '  BOOK ' }).map((e) => e.id), [0]);
  assert.deepEqual(filterKhmerLabels(entries, { query: 'អរគុណ' }).map((e) => e.id), [2]);
  assert.deepEqual(filterKhmerLabels(entries, { query: 'verb' }).map((e) => e.id), [1]);
  assert.deepEqual(filterKhmerLabels(entries, { query: 'thank   you' }).map((e) => e.id), [2]);
});

test('an alias finds the gloss it points to', () => {
  assert.deepEqual(filterKhmerLabels(entries, { query: 'Books', aliases: { books: 'book' } }).map((e) => e.id), [0]);
  assert.deepEqual(filterKhmerLabels(entries, { query: 'books' }).map((e) => e.id), []);
  assert.deepEqual(filterKhmerLabels(entries, { query: 'constructor', aliases: {} }).map((e) => e.id), []);
});

test('onlyNotes keeps entries that need a check', () => {
  assert.deepEqual(filterKhmerLabels(entries, { onlyNotes: true }).map((e) => e.id), [1]);
  assert.deepEqual(filterKhmerLabels(entries, { query: 'book', onlyNotes: true }), []);
});
