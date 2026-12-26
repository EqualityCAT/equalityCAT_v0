import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { ASL_LEXICON_VERSION, ASL_MODEL_VERSION } from '../src/config/features.js';
import { isValidClip } from '../src/utils/skeleton.js';
import { resolveGloss } from '../src/services/lexiconService.js';

const dir = new URL(`../public/lexicon/${ASL_LEXICON_VERSION}/`, import.meta.url);
const read = (name) => JSON.parse(readFileSync(new URL(name, dir), 'utf8'));
const labels = JSON.parse(readFileSync(new URL(`../public/models/${ASL_MODEL_VERSION}/labels.json`, import.meta.url), 'utf8'));

test('lexicon index only lists model glosses, and every file exists', () => {
  const index = read('index.json');
  assert.equal(index.version, ASL_LEXICON_VERSION);
  const glosses = Object.keys(index.glosses);
  assert.ok(glosses.length > 0);
  const known = new Set(labels);
  for (const gloss of glosses) {
    assert.ok(known.has(gloss), `${gloss} is not a model label`);
    assert.ok(existsSync(new URL(index.glosses[gloss].file, dir)), `missing ${index.glosses[gloss].file}`);
  }
  const files = readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'index.json');
  assert.equal(files.length, glosses.length, 'every clip file is listed in index.json');
});

test('every clip has the right shape: numbers or null only', () => {
  const index = read('index.json');
  for (const [gloss, entry] of Object.entries(index.glosses)) {
    const clip = read(entry.file);
    assert.ok(isValidClip(clip), `${gloss} has a bad shape`);
    assert.equal(clip.frames, entry.frames);
    for (const key of ['pose', 'left', 'right']) {
      for (const frame of clip[key]) for (const point of frame) {
        assert.equal(point.length, 3);
        for (const v of point) assert.ok(v === null || Number.isFinite(v), `${gloss} ${key} has ${v}`);
      }
    }
  }
});

test('aliases point to real glosses and never shadow one', () => {
  const index = read('index.json');
  assert.ok(Object.keys(index.aliases).length > 0);
  for (const [alias, gloss] of Object.entries(index.aliases)) {
    assert.ok(index.glosses[gloss], `${alias} -> ${gloss} is not in the lexicon`);
    assert.ok(!index.glosses[alias], `${alias} shadows a real gloss`);
  }
  assert.equal(resolveGloss(index, 'Books'), 'book');
  assert.equal(resolveGloss(index, 'book'), 'book');
  assert.equal(resolveGloss(index, 'cards'), 'cards'); // a gloss of its own, not an alias of CARD
  assert.equal(resolveGloss(index, 'zzzz'), null);
});

test('clips are rounded to 3 decimals (pose_world to 2)', () => {
  const index = read('index.json');
  const entry = index.glosses.book;
  const clip = read(entry.file);
  const decimals = (v) => (String(v).split('.')[1] || '').length;
  for (const [key, max] of [['pose', 3], ['left', 3], ['right', 3], ['pose_world', 2]]) {
    for (const frame of clip[key]) for (const point of frame) for (const v of point) {
      if (v !== null) assert.ok(decimals(v) <= max, `${key} has ${v}`);
    }
  }
});
