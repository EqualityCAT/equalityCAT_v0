// Pure geometry for drawing a lexicon clip (roadmap 3.4 layout) as a 2D skeleton.

/** Upper-body bones (MediaPipe pose indices). Hips are only drawn when the clip has them. */
export const BODY_BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24]];
/** MediaPipe hand connections (21 points). */
export const HAND_BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11],
  [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]];
const L_WRIST = 15;
const R_WRIST = 16;

const has = (p) => Array.isArray(p) && p[0] !== null && p[1] !== null;

/** Bounding box of everything drawable in the whole clip, so the figure does not jump between frames. */
export function clipBounds(clip) {
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  const add = (p) => {
    if (!has(p)) return;
    minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
    minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
  };
  for (let t = 0; t < clip.frames; t += 1) {
    clip.pose[t].slice(0, 25).forEach(add);
    clip.left[t].forEach(add);
    clip.right[t].forEach(add);
  }
  if (!Number.isFinite(minX)) return { minX: -1, minY: -1, maxX: 1, maxY: 1 };
  return { minX, minY, maxX, maxY };
}

/** Uniform scale + offset that fits `bounds` (plus room for the head) inside width x height. */
export function fitTransform(bounds, width, height, padding = 0.08) {
  const top = Math.min(bounds.minY, -1.1); // keep the head (about one shoulder width above) in view
  const w = Math.max(bounds.maxX - bounds.minX, 1e-6);
  const h = Math.max(bounds.maxY - top, 1e-6);
  const scale = Math.min((width * (1 - 2 * padding)) / w, (height * (1 - 2 * padding)) / h);
  return {
    scale,
    x: (v) => (width - w * scale) / 2 + (v - bounds.minX) * scale,
    y: (v) => (height - h * scale) / 2 + (v - top) * scale,
  };
}

/** Frame to show after `elapsedMs` of playback. Loops when `loop`, otherwise holds the last frame. */
export function frameIndexAt(elapsedMs, fps, frames, loop = true) {
  if (frames <= 1) return 0;
  const index = Math.floor((Math.max(0, elapsedMs) * fps) / 1000);
  return loop ? index % frames : Math.min(index, frames - 1);
}

/** Hands in drawing order: the one farther from the camera first (larger pose-wrist z). */
export function handOrder(posePoints) {
  const zl = has(posePoints[L_WRIST]) ? posePoints[L_WRIST][2] ?? 0 : 0;
  const zr = has(posePoints[R_WRIST]) ? posePoints[R_WRIST][2] ?? 0 : 0;
  return zl > zr ? ['left', 'right'] : ['right', 'left'];
}

/** Lines (in clip coordinates) for one frame: [{ from, to, part }]. Missing points are skipped. */
export function frameLines(clip, t) {
  const pose = clip.pose[t];
  const lines = [];
  const hips = has(pose[23]) && has(pose[24]); // one lone hip line looks like a leg: draw the torso only when both are known
  for (const [a, b] of BODY_BONES) {
    if (!hips && (a >= 23 || b >= 23)) continue;
    if (has(pose[a]) && has(pose[b])) lines.push({ from: pose[a], to: pose[b], part: 'body' });
  }
  for (const side of handOrder(pose)) {
    const hand = clip[side][t];
    for (const [a, b] of HAND_BONES) if (has(hand[a]) && has(hand[b])) lines.push({ from: hand[a], to: hand[b], part: side });
  }
  return lines;
}

/** Head circle from the ears (7, 8), or the nose (0) and shoulder width when ears are missing. */
export function headCircle(pose) {
  if (has(pose[7]) && has(pose[8])) {
    const cx = (pose[7][0] + pose[8][0]) / 2;
    const cy = (pose[7][1] + pose[8][1]) / 2;
    return { cx, cy, r: Math.max(0.2, Math.hypot(pose[7][0] - pose[8][0], pose[7][1] - pose[8][1]) * 0.75) };
  }
  if (has(pose[0])) return { cx: pose[0][0], cy: pose[0][1], r: 0.3 };
  return null;
}

/** Shape check for a clip file. */
export function isValidClip(clip) {
  if (!clip || !Number.isInteger(clip.frames) || clip.frames < 1 || !(clip.fps > 0)) return false;
  const ok = (arr, n) => Array.isArray(arr) && arr.length === clip.frames && arr.every((f) => Array.isArray(f) && f.length === n);
  return ok(clip.pose, 33) && ok(clip.left, 21) && ok(clip.right, 21);
}
