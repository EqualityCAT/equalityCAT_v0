/** Feature switches. `track: 'ksl-draft'` hides every ASL proof-of-concept feature. */
export const FEATURES = Object.freeze({
  track: 'asl-poc', // 'asl-poc' | 'ksl-draft'
  backend: false,
});

export const ASL_ENABLED = FEATURES.track === 'asl-poc';
export const ASL_MODEL_VERSION = 'asl-wlasl2000-v1';
export const MEDIAPIPE_VERSION = '1.2.3';
