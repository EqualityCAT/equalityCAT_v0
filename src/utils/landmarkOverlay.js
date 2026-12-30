// Geometry for drawing one recognition frame (roadmap 3.1 layout, x already scaled by width/height)
// over the video it came from. Pure; the canvas drawing lives in the component.

import { N_POINTS } from './featurize.js';
import { HAND_BONES } from './skeleton.js';

const POSE_BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [15, 17], [15, 19], [16, 18], [16, 20],
  [0, 7], [0, 8], [9, 10]];
const HAND_START = { left: 23, right: 44 };

/** Lines and points in canvas pixels: { lines: [{x1,y1,x2,y2,part}], points: [{x,y,part}] }. */
export function overlayShapes(points, width, height) {
  if (!points || points.length < N_POINTS * 3 || !(width > 0) || !(height > 0)) return { lines: [], points: [] };
  const aspect = width / height;
  const at = (i) => {
    const x = points[i * 3];
    const y = points[i * 3 + 1];
    return Number.isFinite(x) && Number.isFinite(y) ? { x: (x / aspect) * width, y: y * height } : null;
  };
  const lines = [];
  const dots = [];
  const add = (a, b, part) => {
    const p = at(a);
    const q = at(b);
    if (p && q) lines.push({ x1: p.x, y1: p.y, x2: q.x, y2: q.y, part });
  };
  POSE_BONES.forEach(([a, b]) => add(a, b, 'body'));
  for (const [part, start] of Object.entries(HAND_START)) {
    HAND_BONES.forEach(([a, b]) => add(start + a, start + b, part));
    for (let i = 0; i < 21; i += 1) {
      const p = at(start + i);
      if (p) dots.push({ ...p, part });
    }
  }
  return { lines, points: dots };
}
