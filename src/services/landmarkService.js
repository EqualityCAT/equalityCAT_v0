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

async function fetchModel(name) {
  const response = await fetch(`${BASE}/${name}`);
  if (!response.ok || (response.headers.get('content-type') || '').includes('text/html')) {
    throw new Error(`Missing hand/body tracking file: ${name}`);
  }
  return new Uint8Array(await response.arrayBuffer());
}

let loading = null;

export function loadLandmarkAssets() {
  if (!loading) {
    loading = (async () => {
      const vision = await import('@mediapipe/tasks-vision');
      const [fileset, hand, pose] = await Promise.all([
        vision.FilesetResolver.forVisionTasks(`${BASE}/wasm`),
        fetchModel('hand_landmarker.task'),
        fetchModel('pose_landmarker_lite.task'),
      ]);
      return { vision, fileset, hand, pose };
    })();
    loading.catch(() => { loading = null; });
  }
  return loading;
}

/** New trackers for one clip, so nothing carries over from the previous clip. Call close() when done. */
export async function createLandmarkSession() {
  const { vision, fileset, hand, pose } = await loadLandmarkAssets();
  const handLandmarker = await vision.HandLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetBuffer: hand.slice(), delegate: 'CPU' },
    runningMode: 'VIDEO',
    numHands: 2,
    minHandDetectionConfidence: 0.3,
    minHandPresenceConfidence: 0.3,
    minTrackingConfidence: 0.3,
  });
  let poseLandmarker;
  try {
    poseLandmarker = await vision.PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetBuffer: pose.slice(), delegate: 'CPU' },
      runningMode: 'VIDEO',
      numPoses: 1,
    });
  } catch (error) {
    handLandmarker.close();
    throw error;
  }
  return {
    /** `source` must be un-mirrored: a <video>, canvas or ImageBitmap. */
    detect(source, timestampMs) {
      const width = source.videoWidth || source.width;
      const height = source.videoHeight || source.height;
      return packLandmarks(
        poseLandmarker.detectForVideo(source, timestampMs),
        handLandmarker.detectForVideo(source, timestampMs),
        width / height,
      );
    },
    close() {
      handLandmarker.close();
      poseLandmarker.close();
    },
  };
}
