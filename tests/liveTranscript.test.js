import test from 'node:test';
import assert from 'node:assert/strict';
import { createSegmenter, raisedHands, segmentSequence } from '../src/utils/signSegmenter.js';
import { addResult, clearTranscript, EMPTY_TRANSCRIPT, transcriptText, undoWord } from '../src/utils/transcript.js';
import { overlayShapes } from '../src/utils/landmarkOverlay.js';

const STRIDE = 65 * 3;
/** One frame: shoulders at y 0.5 (width 0.2); `hand` = [x, y] of the left-slot wrist, or null. */
function frame(hand) {
  const f = new Float32Array(STRIDE).fill(NaN);
  f.set([0.4, 0.5, 0], 11 * 3);
  f.set([0.6, 0.5, 0], 12 * 3);
  if (hand) f.set([hand[0], hand[1], 0], 23 * 3);
  return f;
}

/** Feed frames at 30 fps; returns finished segments. */
function run(segmenter, hands, t0 = 0) {
  const out = [];
  hands.forEach((hand, i) => {
    const seg = segmenter.push(frame(hand), t0 + i * 33);
    if (seg) out.push(seg);
  });
  return out;
}
const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
const moving = (n, x0 = 0.5) => repeat(n, (i) => [x0 + 0.03 * Math.sin(i / 2), 0.55 + 0.02 * i % 0.1]);

test('raisedHands ignores a wrist resting far below the shoulders', () => {
  assert.equal(raisedHands(frame([0.5, 0.6])).length, 1);
  assert.equal(raisedHands(frame([0.5, 0.5 + 0.2 * 1.7])).length, 0);
  assert.equal(raisedHands(frame(null)).length, 0);
});

test('one sign between hands appearing and dropping out of view is one segment', () => {
  const s = createSegmenter();
  const segs = run(s, [...repeat(10, () => null), ...moving(40), ...repeat(15, () => null)]);
  assert.equal(segs.length, 1);
  assert.equal(segs[0].reason, 'drop');
  assert.ok(segs[0].frames.length >= 40, 'keeps every signing frame');
  assert.equal(s.state, 'idle');
});

test('a short twitch is not a sign', () => {
  const segs = run(createSegmenter(), [...moving(5), ...repeat(15, () => null)]);
  assert.equal(segs.length, 0);
});

test('holding still ends the sign, and holding longer does not repeat it', () => {
  const s = createSegmenter();
  const segs = run(s, [...moving(20), ...repeat(60, () => [0.5, 0.6])]);
  assert.equal(segs.length, 1);
  assert.equal(segs[0].reason, 'pause');
  assert.equal(s.state, 'holding');
});

test('after a pause, new movement starts the next sign', () => {
  const s = createSegmenter();
  const segs = run(s, [...moving(20), ...repeat(20, () => [0.5, 0.6]), ...repeat(25, (i) => [0.5 + 0.04 * i, 0.6]), ...repeat(15, () => null)]);
  assert.equal(segs.length, 2);
  assert.deepEqual(segs.map((x) => x.reason), ['pause', 'drop']);
});

test('a very long sign is cut at maxSignMs', () => {
  const segs = run(createSegmenter({ maxSignMs: 1000 }), moving(60));
  assert.equal(segs[0].reason, 'max');
  assert.ok(segs[0].endMs - segs[0].startMs >= 1000);
});

test('flush ends a sign in progress; segmentSequence samples to the model length', () => {
  const s = createSegmenter();
  run(s, moving(100).slice(0, 100).map((h, i) => [h[0] + 0.01 * i, h[1]]), 0);
  const seg = s.flush(5000) || null;
  const frames = seg ? seg.frames : repeat(100, () => frame([0.5, 0.6]));
  const seq = segmentSequence(frames, 64);
  assert.equal(seq.length, Math.min(64, frames.length) * STRIDE);
});

const top = (gloss, prob) => [{ gloss, km: 'ខ', prob }, { gloss: 'b', km: null, prob: 0.1 }, { gloss: 'c', km: null, prob: 0.05 }, { gloss: 'd', prob: 0.01 }];

test('transcript adds confident words, marks unsure ones, and does not repeat a held sign', () => {
  let t = EMPTY_TRANSCRIPT;
  t = addResult(t, { top: top('book', 0.9), startMs: 0, endMs: 900 }, 0.5);
  assert.equal(t.last.status, 'added');
  assert.equal(t.last.top.length, 3);
  t = addResult(t, { top: top('drink', 0.3), startMs: 1500, endMs: 2200 }, 0.5);
  assert.equal(t.last.status, 'unsure');
  t = addResult(t, { top: top('book', 0.8), startMs: 1300, endMs: 1800 }, 0.5);
  assert.equal(t.last.status, 'repeat');
  assert.equal(t.words.length, 1);
  t = addResult(t, { top: top('book', 0.8), startMs: 6000, endMs: 6500 }, 0.5);
  assert.equal(t.words.length, 2, 'the same sign again later is a new word');
  assert.equal(transcriptText(t), 'BOOK BOOK');
  assert.equal(t.words[0].km, 'ខ');
});

test('undo and clear', () => {
  let t = addResult(EMPTY_TRANSCRIPT, { top: top('book', 0.9), startMs: 0, endMs: 1 }, 0.5);
  t = addResult(t, { top: top('drink', 0.9), startMs: 5000, endMs: 5001 }, 0.5);
  assert.equal(transcriptText(undoWord(t)), 'BOOK');
  assert.equal(undoWord(EMPTY_TRANSCRIPT), EMPTY_TRANSCRIPT);
  assert.deepEqual(clearTranscript().words, []);
});

test('overlay maps landmarks to canvas pixels and skips missing points', () => {
  const f = frame([0.5, 0.6]);
  f.set([0.55, 0.65, 0], 24 * 3);
  const { lines, points } = overlayShapes(f, 400, 300);
  const shoulder = lines.find((l) => l.part === 'body');
  assert.ok(Math.abs(shoulder.x1 - (0.4 / (4 / 3)) * 400) < 1e-3);
  assert.ok(Math.abs(shoulder.y1 - 150) < 1e-3);
  assert.equal(points.filter((p) => p.part === 'left').length, 2);
  assert.equal(lines.filter((l) => l.part === 'left').length, 1);
  assert.deepEqual(overlayShapes(null, 400, 300), { lines: [], points: [] });
});
