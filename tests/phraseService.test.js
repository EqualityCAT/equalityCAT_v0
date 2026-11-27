import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_PHRASE_ID,
  PHRASES,
  PHRASE_CATEGORIES,
} from '../src/data/phrases.js';
import {
  ALL_CATEGORY_ID,
  filterPhrases,
  findExactPhrase,
  getCategoryFilters,
  getCategoryLabel,
  getDefaultPhrase,
  getMediaReadinessSummary,
  getPhraseById,
  getPhrasesByIds,
  hasAudio,
  hasSignVideo,
  normalizeSearchText,
} from '../src/services/phraseService.js';

test('catalogue contains 20 phrases with unique, stable IDs', () => {
  assert.equal(PHRASES.length, 20);
  const ids = PHRASES.map((phrase) => phrase.id);
  assert.equal(new Set(ids).size, ids.length);
  ids.forEach((id) => assert.match(id, /^[a-z][a-z0-9_]*$/));
});

test('every phrase has the required draft fields and a valid category', () => {
  const categoryIds = new Set(PHRASE_CATEGORIES.map((category) => category.id));

  PHRASES.forEach((phrase) => {
    assert.ok(phrase.en.trim(), `${phrase.id} is missing English text`);
    assert.ok(phrase.km.trim(), `${phrase.id} is missing Khmer text`);
    assert.ok(phrase.intent.trim(), `${phrase.id} is missing an intent`);
    assert.ok(categoryIds.has(phrase.categoryId), `${phrase.id} has an unknown category`);
    assert.equal(phrase.reviewStatus, 'draft');
    assert.ok(phrase.media && typeof phrase.media === 'object');
    assert.equal(phrase.media.audio, null);
    assert.equal(phrase.media.signVideo, null);
  });
});

test('media paths, when present, must be local same-origin paths', () => {
  PHRASES.forEach((phrase) => {
    [phrase.media.audio, phrase.media.signVideo]
      .filter(Boolean)
      .forEach((src) => assert.match(src, /^\/(?!\/)/, `${phrase.id} uses a non-local media path`));
  });
});

test('default phrase and ID lookup are safe', () => {
  assert.equal(DEFAULT_PHRASE_ID, 'help');
  assert.equal(getDefaultPhrase().id, 'help');
  assert.equal(getPhraseById('help').id, 'help');
  assert.equal(getPhraseById('missing-phrase'), null);
  assert.deepEqual(
    getPhrasesByIds(['hello', 'missing-phrase', 'thanks']).map((phrase) => phrase.id),
    ['hello', 'thanks'],
  );
});

test('category labels and filters include All plus every catalogue category', () => {
  assert.equal(getCategoryLabel('social'), 'Social');
  assert.equal(getCategoryLabel('unknown'), 'unknown');

  const filters = getCategoryFilters();
  assert.equal(filters[0].id, ALL_CATEGORY_ID);
  assert.equal(filters.length, PHRASE_CATEGORIES.length + 1);
});

test('search matches English, Khmer, intent, and category text', () => {
  assert.ok(filterPhrases({ query: 'hello' }).some((phrase) => phrase.id === 'hello'));
  assert.ok(filterPhrases({ query: 'សួស្តី' }).some((phrase) => phrase.id === 'hello'));
  assert.ok(filterPhrases({ query: 'greeting' }).some((phrase) => phrase.id === 'hello'));
  assert.ok(filterPhrases({ query: 'directions' }).every((phrase) => phrase.categoryId === 'directions'));
  assert.deepEqual(filterPhrases({ query: 'not-in-the-catalogue' }), []);
});

test('category, favorites, and combined filters work', () => {
  const social = filterPhrases({ categoryId: 'social' });
  assert.equal(social.length, 4);
  assert.ok(social.every((phrase) => phrase.categoryId === 'social'));

  const favorites = filterPhrases({
    onlyFavorites: true,
    favorites: ['hello', 'help', 'not-a-phrase'],
  });
  assert.deepEqual(favorites.map((phrase) => phrase.id), ['hello', 'help']);

  const combined = filterPhrases({
    categoryId: 'help',
    query: 'doctor',
    onlyFavorites: true,
    favorites: ['doctor'],
  });
  assert.deepEqual(combined.map((phrase) => phrase.id), ['doctor']);
});

test('exact phrase matching is whitespace/case tolerant and Khmer-safe', () => {
  assert.equal(findExactPhrase('  HELLO  ').id, 'hello');
  assert.equal(findExactPhrase('help').id, 'help');
  assert.equal(findExactPhrase('សួស្តី').id, 'hello');
  assert.equal(findExactPhrase('I need help').id, 'help');
  assert.equal(findExactPhrase('not a supported phrase'), null);
  assert.equal(findExactPhrase('   '), null);
});

test('search normalization collapses whitespace and lowercases', () => {
  assert.equal(normalizeSearchText('  I   Need   Help  '), 'i need help');
});

test('media readiness summary reflects the current unverified asset state', () => {
  assert.deepEqual(getMediaReadinessSummary(), {
    total: 20,
    withAudio: 0,
    withSignVideo: 0,
    reviewed: 0,
  });

  PHRASES.forEach((phrase) => {
    assert.equal(hasAudio(phrase), false);
    assert.equal(hasSignVideo(phrase), false);
  });
});
