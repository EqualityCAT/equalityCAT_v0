import { MEDIAPIPE_VERSION } from '../config/features.js';
import { N_POINTS, toFloat16 } from '../utils/featurize.js';

const BASE = `/mediapipe/${MEDIAPIPE_VERSION}`;
const N_POSE = 23;
const N_HAND = 21;

/** Roadmap 3.1 layout: pose 0-22, "Left" hand slot, "Right" hand slot; x scaled by width / height. */
export function packLandmarks(poseResult, handResult, aspect) {
  const out = new Float32Array(N_POINTS * 3).fill(NaN);
  const write = (points, count, start) => {
    for (let i = 0; i < count; i += 1) {
      const at = (start + i) * 3;
      out[at] = toFloat16(Math.fround(Math.fround(points[i].x) * aspect));
      out[at + 1] = toFloat16(points[i].y);
      out[at + 2] = toFloat16(points[i].z);
    }
  };
  if (poseResult.landmarks?.[0]) write(poseResult.landmarks[0], N_POSE, 0);
  (handResult.landmarks || []).forEach((points, i) => {
    const side = handResult.handedness[i][0].categoryName === 'Left' ? 0 : 1;
    let start = N_POSE + side * N_HAND;
    if (!Number.isNaN(out[start * 3])) start = N_POSE + (1 - side) * N_HAND;
    write(points, N_HAND, start);
  });
  return out;
}

const SESSION_LOST = 'Hand/body tracking stopped. Please try again.';

/** A landmark worker with request/response messaging. */
function spawn(task) {
  const worker = new Worker(new URL('../workers/landmarkWorker.js', import.meta.url), { type: 'module' });
  const pending = new Map();
  let nextId = 0;
  const failAll = (message) => {
    pending.forEach(({ reject }) => reject(new Error(message)));
    pending.clear();
  };
  worker.onmessage = ({ data }) => {
    const waiter = pending.get(data.id);
    if (!waiter) return;
    pending.delete(data.id);
    if (data.ok) waiter.resolve(data.value);
    else waiter.reject(new Error(data.error));
  };
  worker.onerror = (event) => { event.preventDefault?.(); failAll(SESSION_LOST); };
  const call = (message, transfer = []) => new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    worker.postMessage({ ...message, id }, transfer);
  });
  const ready = call({
    type: 'init',
    task,
    preferred: 'GPU',
    wasmBase: new URL(`${BASE}/wasm`, location.href).href,
    modelUrl: new URL(`${BASE}/${task === 'hand' ? 'hand_landmarker.task' : 'pose_landmarker_lite.task'}`, location.href).href,
  });
  return { call, ready, terminate: () => { failAll(SESSION_LOST); worker.terminate(); } };
}

let workers = null;
let prepared = null;

function getWorkers() {
  if (!workers) {
    const pair = [spawn('pose'), spawn('hand')];
    workers = Promise.all(pair.map((w) => w.ready)).then(() => pair);
    workers.catch(() => {
      pair.forEach((w) => w.terminate());
      workers = null;
    });
  }
  return workers;
}

/** Fresh trackers for the next clip, made ahead of time so a recording does not wait for them. */
function prepare() {
  if (!prepared) {
    prepared = getWorkers().then(async (pair) => {
      const [pose, hand] = await Promise.all(pair.map((w) => w.call({ type: 'reset' })));
      return { pair, delegates: { pose: pose.delegate, hand: hand.delegate } };
    });
    prepared.catch(() => { prepared = null; });
  }
  return prepared;
}

/** Start the tracking workers and the first trackers. Safe to call often. */
export function warmUpLandmarks() {
  return prepare();
}

/**
 * Trackers for one clip. detect() takes an ImageBitmap (un-mirrored) and transfers it away.
 * Pose and hands run in parallel in two workers. close() prepares fresh trackers for the next clip.
 */
export async function createLandmarkSession({ frameStepMs = 33 } = {}) {
  const { pair: [pose, hand], delegates } = await prepare();
  prepared = null;
  let frame = 0;
  let closed = false;
  return {
    delegates,
    async detect(bitmap) {
      if (closed) throw new Error(SESSION_LOST);
      const aspect = bitmap.width / bitmap.height;
      const timestampMs = (frame += 1) * frameStepMs;
      let copy;
      try {
        copy = await createImageBitmap(bitmap);
      } catch (error) {
        bitmap.close();
        throw error;
      }
      const [poseResult, handResult] = await Promise.all([
        pose.call({ type: 'detect', bitmap, timestampMs }, [bitmap]),
        hand.call({ type: 'detect', bitmap: copy, timestampMs }, [copy]),
      ]);
      return packLandmarks(poseResult, handResult, aspect);
    },
    close() {
      if (closed) return;
      closed = true;
      prepare().catch(() => {});
    },
  };
}
