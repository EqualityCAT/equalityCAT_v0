/** Feature switches. `track: 'ksl-draft'` hides every ASL proof-of-concept feature. */
export const FEATURES = Object.freeze({
  track: 'asl-poc', // 'asl-poc' | 'ksl-draft'
  backend: false,
});

export const ASL_ENABLED = FEATURES.track === 'asl-poc';
/** Khmer to Sign and Phrasebook (KSL draft content) are hidden in the ASL track; the code and data are kept. */
export const KSL_PHRASE_PAGES = !ASL_ENABLED;
export const ASL_MODEL_VERSION = 'asl-wlasl2000-v2';
export const ASL_LEXICON_VERSION = 'asl-wlasl-v1';
export const MEDIAPIPE_VERSION = '1.2.3';
