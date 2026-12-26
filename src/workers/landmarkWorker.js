// One MediaPipe landmarker (pose or hands) off the main thread. Two of these run in parallel.
import { FilesetResolver, HandLandmarker, PoseLandmarker } from '@mediapipe/tasks-vision';
import { isSameOriginUrl } from '../utils/sameOrigin.js';

// A worker does not inherit the page's Content-Security-Policy, so block MediaPipe's
// usage logging here instead (ADR-011): only same-origin requests are allowed.
const ownFetch = self.fetch.bind(self);
self.fetch = (input, init) => {
  const url = typeof input === 'string' ? input : (input?.url ?? String(input));
  if (!isSameOriginUrl(url, self.location.origin)) return Promise.reject(new TypeError('Off-device request blocked'));
  return ownFetch(input, init);
};

// Roadmap 3.1: the same settings as the Python extraction that made the training data.
const OPTIONS = {
  hand: { numHands: 2, minHandDetectionConfidence: 0.3, minHandPresenceConfidence: 0.3, minTrackingConfidence: 0.3 },
  pose: { numPoses: 1 },
};
const N_POSE = 23;

let task;
let fileset;
let model;
let preferred;
let delegate;
let landmarker = null;
let moduleFactory;
let warmedUp = false;

const plain = (points) => points.map(({ x, y, z }) => ({ x, y, z }));

async function create() {
  const Task = task === 'hand' ? HandLandmarker : PoseLandmarker;
  const order = preferred === 'GPU' ? ['GPU', 'CPU'] : ['CPU'];
  // MediaPipe clears this global after each use and expects its loader script to run again;
  // a module import is cached and does not, so put the factory back before every tracker.
  for (const candidate of order) {
    self.ModuleFactory = moduleFactory;
    try {
      const created = await Task.createFromOptions(fileset, {
        baseOptions: { modelAssetBuffer: model.slice(), delegate: candidate },
        runningMode: 'VIDEO',
        ...OPTIONS[task],
      });
      delegate = candidate;
      return created;
    } catch (error) {
      if (candidate === order[order.length - 1]) throw error;
    }
  }
  return null;
}

async function handle(message) {
  switch (message.type) {
    case 'init': {
      ({ task, preferred } = message);
      const [resolved, response] = await Promise.all([
        FilesetResolver.forVisionTasks(message.wasmBase, true), // ES-module loader: this is a module worker
        fetch(message.modelUrl),
      ]);
      if (!response.ok || (response.headers.get('content-type') || '').includes('text/html')) {
        throw new Error(`Missing hand/body tracking file: ${message.modelUrl.split('/').pop()}`);
      }
      fileset = resolved;
      moduleFactory = (await import(/* @vite-ignore */ fileset.wasmLoaderPath)).default;
      model = new Uint8Array(await response.arrayBuffer());
      return {};
    }
    case 'reset': // fresh tracker per clip, as in the Python extraction
      landmarker?.close();
      landmarker = null;
      if (!warmedUp) {
        // The first detection compiles GPU shaders (seconds on a slow laptop). Do it now on a blank
        // frame with a throwaway tracker, so it never lands in the middle of a recording.
        const scratch = await create();
        const blank = new OffscreenCanvas(256, 256);
        blank.getContext('2d').fillRect(0, 0, 256, 256);
        try { scratch.detectForVideo(blank.transferToImageBitmap(), 1); } finally { scratch.close(); }
        warmedUp = true;
      }
      landmarker = await create();
      return { delegate };
    case 'detect': {
      const { bitmap, timestampMs } = message;
      try {
        const result = landmarker.detectForVideo(bitmap, timestampMs);
        if (task === 'pose') {
          return { landmarks: result.landmarks?.[0] ? [plain(result.landmarks[0].slice(0, N_POSE))] : [] };
        }
        return {
          landmarks: (result.landmarks || []).map(plain),
          handedness: (result.handedness || []).map((h) => [{ categoryName: h[0].categoryName }]),
        };
      } finally {
        bitmap.close();
      }
    }
    default:
      throw new Error(`Unknown message ${message.type}`);
  }
}

// One message at a time, in order, so a reset never overlaps a detection.
let queue = Promise.resolve();
self.onmessage = ({ data }) => {
  queue = queue.then(async () => {
    try {
      self.postMessage({ id: data.id, ok: true, value: await handle(data) });
    } catch (error) {
      data.bitmap?.close?.();
      self.postMessage({ id: data.id, ok: false, error: error?.message || String(error) });
    }
  });
};
