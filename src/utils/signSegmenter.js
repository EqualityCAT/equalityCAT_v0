// Splits a continuous stream of landmark frames (roadmap 3.1 layout) into single-sign segments. Pure.
// The ASL PoC model only knows isolated signs, so live signing is cut where the hands appear/move and
// where they drop out of view or pause.

import { N_POINTS, sampleIndices } from './featurize.js';

const STRIDE = N_POINTS * 3;
const L_SHOULDER = 11;
const R_SHOULDER = 12;
const HAND_SLOTS = [23, 44]; // wrist of the "Left" and "Right" hand slots

export const SEGMENTER_DEFAULTS = Object.freeze({
  startFrames: 3, // hands up this many frames in a row before a sign starts
  dropMs: 300, // hands out of view (or lowered) this long ends a sign
  pauseMs: 450, // hands this still for this long ends a sign
  stillSpeed: 0.35, // shoulder widths per second below which the hands count as still
  moveSpeed: 0.7, // after a pause, a new sign starts only above this speed
  minSignMs: 300, // shorter segments are dropped (a twitch, not a sign)
  maxSignMs: 4000, // a sign longer than this is cut here
  preRollMs: 250, // frames kept from before the start, like the lead-in of a WLASL clip
  loweredBelow: 1.6, // a wrist this many shoulder widths below the shoulders counts as lowered (resting)
  smoothing: 0.5, // weight of the newest speed sample (exponential moving average)
});

const finite = (v) => Number.isFinite(v);

/** Shoulder centre y and width of one frame, or null without both shoulders. */
function shoulders(points) {
  const o = L_SHOULDER * 3;
  const p = R_SHOULDER * 3;
  if (![points[o], points[o + 1], points[p], points[p + 1]].every(finite)) return null;
  return { y: (points[o + 1] + points[p + 1]) / 2, width: Math.hypot(points[o] - points[p], points[o + 1] - points[p + 1]) };
}

/** Wrists of the detected hands: [{slot, x, y}]. */
function wrists(points) {
  return HAND_SLOTS
    .map((slot) => ({ slot, x: points[slot * 3], y: points[slot * 3 + 1] }))
    .filter((w) => finite(w.x) && finite(w.y));
}

/** Hands that are in view and not resting low. */
export function raisedHands(points, loweredBelow = SEGMENTER_DEFAULTS.loweredBelow) {
  const hands = wrists(points);
  const body = shoulders(points);
  if (!body || body.width < 1e-3) return hands;
  return hands.filter((w) => w.y < body.y + loweredBelow * body.width);
}

/**
 * createSegmenter(options).push(points, timeMs) -> a finished segment or null.
 * A segment is { frames: Float32Array[], startMs, endMs, reason: 'drop' | 'pause' | 'max' }.
 * flush() ends a sign in progress (e.g. when the camera stops). state is 'idle' | 'signing' | 'holding'.
 */
export function createSegmenter(options = {}) {
  const o = { ...SEGMENTER_DEFAULTS, ...options };
  let state = 'idle';
  let history = []; // recent frames while idle/holding: { points, t }
  let frames = [];
  let startMs = 0;
  let goMs = 0; // when the hands were first seen up for this sign (startMs includes the pre-roll)
  let upRun = 0;
  let lastUpMs = 0;
  let stillSinceMs = null;
  let prev = null; // { t, wrists, width }
  let speed = 0;

  const measure = (points, t) => {
    const hands = raisedHands(points, o.loweredBelow);
    const body = shoulders(points);
    const width = body && body.width > 1e-3 ? body.width : (prev?.width ?? 0.25);
    let sample = null;
    if (prev && t > prev.t) {
      const moves = hands
        .map((w) => ({ w, before: prev.wrists.find((p) => p.slot === w.slot) }))
        .filter(({ before }) => before)
        .map(({ w, before }) => Math.hypot(w.x - before.x, w.y - before.y) / width / ((t - prev.t) / 1000));
      if (moves.length) sample = Math.max(...moves);
    }
    if (sample !== null) speed = o.smoothing * sample + (1 - o.smoothing) * speed;
    else if (!hands.length) speed = 0;
    prev = { t, wrists: hands, width };
    return hands.length > 0;
  };

  const finish = (endMs, reason) => {
    const segment = { frames, startMs, endMs, reason };
    frames = [];
    history = [];
    stillSinceMs = null;
    upRun = 0;
    const kept = lastUpMs - goMs >= o.minSignMs; // time with hands up, not the drop wait or pre-roll
    return kept ? segment : null;
  };

  return {
    get state() { return state; },
    get speed() { return speed; },
    push(points, t) {
      const up = measure(points, t);
      const entry = { points, t };

      if (state === 'signing') {
        frames.push(points);
        if (up) lastUpMs = t;
        stillSinceMs = up && speed < o.stillSpeed ? (stillSinceMs ?? t) : null;
        if (!up && t - lastUpMs >= o.dropMs) {
          state = 'idle';
          // keep the lowering frames up to the drop, as a WLASL clip ends with the hands going down
          return finish(t, 'drop');
        }
        if (stillSinceMs !== null && t - stillSinceMs >= o.pauseMs && t - goMs >= o.minSignMs) {
          state = 'holding';
          return finish(t, 'pause');
        }
        if (t - startMs >= o.maxSignMs) {
          state = up ? 'holding' : 'idle';
          return finish(t, 'max');
        }
        return null;
      }

      history.push(entry);
      while (history.length && t - history[0].t > o.preRollMs) history.shift();
      upRun = up ? upRun + 1 : 0;
      if (!up) {
        state = 'idle'; // hands dropped: the next raise starts a new sign
        return null;
      }
      const go = state === 'idle' ? upRun >= o.startFrames : speed >= o.moveSpeed;
      if (go) {
        state = 'signing';
        frames = history.map((h) => h.points);
        startMs = history[0].t;
        goMs = t;
        lastUpMs = t;
        stillSinceMs = null;
      }
      return null;
    },
    flush(t) {
      if (state !== 'signing') return null;
      state = 'idle';
      return finish(t ?? lastUpMs, 'drop');
    },
    reset() {
      state = 'idle';
      history = []; frames = []; upRun = 0; stillSinceMs = null; prev = null; speed = 0; goMs = 0; lastUpMs = 0;
    },
  };
}

/** Flat Float32Array of `frames` uniformly sampled to at most `maxFrames` (the training sampler). */
export function segmentSequence(frames, maxFrames) {
  const picks = sampleIndices(frames.length, maxFrames);
  const out = new Float32Array(picks.length * STRIDE);
  picks.forEach((index, k) => out.set(frames[index], k * STRIDE));
  return out;
}
