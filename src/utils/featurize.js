/**
 * Port of fix_hands() and featurize() from ml/kaggle_run_source.py. The model was trained on exactly
 * these numbers: change nothing here without retraining, and keep tests/featurize.test.js passing.
 *
 * A sequence is a flat array of T * 65 * 3 values (x, y, z), NaN when a point is missing.
 */
export const N_POINTS = 65;
export const FEAT_DIM = 431;
const STRIDE = N_POINTS * 3;
const LEFT_HAND = 23;
const RIGHT_HAND = 44;
const HAND_POINTS = 21;
const POS_DIM = 214;

/** Round to the nearest half-precision float (ties to even), as the training landmarks were stored. */
export function toFloat16(value) {
  if (!Number.isFinite(value) || value === 0) return value;
  const exponent = Math.max(-14, Math.floor(Math.log2(Math.abs(value))));
  const step = 2 ** (exponent - 10);
  return roundHalfEven(value / step) * step;
}

/** numpy's round(): halves go to the even neighbour. */
export function roundHalfEven(value) {
  const floor = Math.floor(value);
  const diff = value - floor;
  if (diff !== 0.5) return Math.round(value);
  return floor % 2 === 0 ? floor : floor + 1;
}

/** Same as numpy linspace(0, total - 1, max).round(); every index when the clip is short enough. */
export function sampleIndices(total, max) {
  if (total <= max) return Array.from({ length: total }, (_, i) => i);
  return Array.from({ length: max }, (_, i) => roundHalfEven((i * (total - 1)) / (max - 1)));
}

/** Put each hand in the slot of the nearest pose wrist (pose 15 = left, 16 = right). */
export function fixHands(sequence) {
  const out = Float32Array.from(sequence);
  for (let base = 0; base < out.length; base += STRIDE) {
    const dist = (p, q) => {
      const d = Math.hypot(out[base + p * 3] - out[base + q * 3], out[base + p * 3 + 1] - out[base + q * 3 + 1]);
      return Number.isNaN(d) ? 0 : d;
    };
    const keep = dist(LEFT_HAND, 15) + dist(RIGHT_HAND, 16);
    const swap = dist(LEFT_HAND, 16) + dist(RIGHT_HAND, 15);
    if (swap < keep) {
      const left = out.slice(base + LEFT_HAND * 3, base + RIGHT_HAND * 3);
      out.copyWithin(base + LEFT_HAND * 3, base + RIGHT_HAND * 3, base + STRIDE);
      out.set(left, base + RIGHT_HAND * 3);
    }
  }
  return out;
}

function nanMean(values) {
  let sum = 0;
  let count = 0;
  for (const value of values) {
    if (!Number.isNaN(value)) { sum += value; count += 1; }
  }
  return count ? sum / count : NaN;
}

/** Returns a Float32Array of T * 431 features. */
export function featurize(sequence) {
  const frames = sequence.length / STRIDE;
  if (!Number.isInteger(frames) || frames < 1) throw new Error('Landmark sequence has the wrong shape.');
  const X = (t, p) => sequence[t * STRIDE + p * 3];
  const Y = (t, p) => sequence[t * STRIDE + p * 3 + 1];
  const eachFrame = (fn) => Array.from({ length: frames }, (_, t) => fn(t));

  let cx = nanMean(eachFrame((t) => (X(t, 11) + X(t, 12)) / 2));
  let cy = nanMean(eachFrame((t) => (Y(t, 11) + Y(t, 12)) / 2));
  let width = nanMean(eachFrame((t) => Math.hypot(X(t, 11) - X(t, 12), Y(t, 11) - Y(t, 12))));
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) {
    cx = nanMean(sequence.filter((_, i) => i % 3 === 0));
    cy = nanMean(sequence.filter((_, i) => i % 3 === 1));
  }
  if (!Number.isFinite(width) || width < 1e-3) width = 0.3;
  if (!Number.isFinite(cx)) cx = 0;
  if (!Number.isFinite(cy)) cy = 0;

  const out = new Float32Array(frames * FEAT_DIM);
  const orZero = (value) => (Number.isNaN(value) ? 0 : value);
  for (let t = 0; t < frames; t += 1) {
    const row = t * FEAT_DIM;
    let k = row;
    for (let p = 0; p < N_POINTS; p += 1) {
      out[k++] = orZero((X(t, p) - cx) / width);
      out[k++] = orZero((Y(t, p) - cy) / width);
    }
    for (const hand of [LEFT_HAND, RIGHT_HAND]) {
      const rel = [];
      let size = 0;
      for (let p = hand; p < hand + HAND_POINTS; p += 1) {
        const dx = (X(t, p) - X(t, hand)) / width;
        const dy = (Y(t, p) - Y(t, hand)) / width;
        const length = Math.hypot(dx, dy);
        if (length > size) size = length;
        rel.push(dx, dy);
      }
      const scale = size > 1e-4 ? size : 1;
      for (const value of rel) out[k++] = orZero(value / scale);
    }
    if (t > 0) {
      for (let i = 0; i < POS_DIM; i += 1) out[row + POS_DIM + i] = out[row + i] - out[row - FEAT_DIM + i];
    }
    [LEFT_HAND, RIGHT_HAND, 0].forEach((p, i) => {
      out[row + 2 * POS_DIM + i] = Number.isFinite(X(t, p)) ? 1 : 0;
    });
  }
  return out;
}

/** True when at least one frame contains a hand. */
export function hasHands(sequence) {
  for (let base = 0; base < sequence.length; base += STRIDE) {
    if (!Number.isNaN(sequence[base + LEFT_HAND * 3]) || !Number.isNaN(sequence[base + RIGHT_HAND * 3])) return true;
  }
  return false;
}
