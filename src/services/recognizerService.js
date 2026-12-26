import { ASL_MODEL_VERSION } from '../config/features.js';
import { FEAT_DIM, featurize, fixHands } from '../utils/featurize.js';

/**
 * Khmer meaning per class index from labels_km.json (draft, unreviewed).
 * Returns null unless the file lines up exactly with labels.json, so a stale file never shows a wrong word.
 */
export function khmerLookup(labels, kmBundle) {
  const entries = kmBundle?.labels;
  if (!Array.isArray(entries) || entries.length !== labels.length) return null;
  if (!entries.every((entry, i) => entry.id === i && entry.gloss === labels[i] && entry.km)) return null;
  return entries.map((entry) => entry.km);
}

export function topK(logits, labels, k = 5, km = null) {
  const max = logits.reduce((a, b) => Math.max(a, b), -Infinity);
  const exps = Array.from(logits, (value) => Math.exp(value - max));
  const total = exps.reduce((a, b) => a + b, 0);
  return exps
    .map((value, index) => ({ gloss: labels[index], km: km?.[index] ?? null, prob: value / total }))
    .sort((a, b) => b.prob - a.prob)
    .slice(0, k);
}

/** UI-independent recognizer. `ort` is passed in so Node tests and the browser share this code. */
export async function createRecognizer({ ort, model, labels, preprocessing, kmBundle = null }) {
  if (preprocessing.feat_dim !== FEAT_DIM) throw new Error('The model bundle does not match this app version.');
  const km = khmerLookup(labels, kmBundle);
  const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });

  async function logits(sequence) {
    const features = featurize(fixHands(sequence));
    const frames = features.length / FEAT_DIM;
    if (frames < 2) throw new Error('This clip is too short to recognise.');
    if (frames > preprocessing.max_frames) throw new Error(`The model accepts at most ${preprocessing.max_frames} frames.`);
    const output = await session.run({
      x: new ort.Tensor('float32', features, [1, frames, FEAT_DIM]),
      pad: new ort.Tensor('bool', new Uint8Array(frames), [1, frames]),
    });
    return output.logits.data;
  }

  return {
    maxFrames: preprocessing.max_frames,
    frameStepMs: preprocessing.frame_step_ms,
    logits,
    async predict(sequence) {
      return {
        top5: topK(await logits(sequence), labels, 5, km),
        accepted: null, // no validation-derived rejection policy exists yet (policy.json)
        modelVersion: preprocessing.version,
      };
    },
  };
}

async function fetchAsset(url, type) {
  const response = await fetch(url);
  // Dev servers and SPA hosts answer a missing file with index.html and status 200.
  if (!response.ok || (response.headers.get('content-type') || '').includes('text/html')) {
    throw new Error(`Missing model file: ${url}`);
  }
  return response[type]();
}

let loading = null;

/** Load the bundled ASL model once. A failed load can be retried. */
export function loadRecognizer() {
  if (!loading) {
    loading = (async () => {
      const base = `/models/${ASL_MODEL_VERSION}`;
      const [ort, wasm, model, labels, preprocessing, kmBundle] = await Promise.all([
        import('onnxruntime-web/wasm'),
        import('onnxruntime-web/ort-wasm-simd-threaded.wasm?url'),
        fetchAsset(`${base}/model.onnx`, 'arrayBuffer'),
        fetchAsset(`${base}/labels.json`, 'json'),
        fetchAsset(`${base}/preprocessing.json`, 'json'),
        // Optional: without it the app shows English glosses only.
        fetchAsset(`${base}/labels_km.json`, 'json').catch(() => null),
      ]);
      ort.env.wasm.wasmPaths = { wasm: wasm.default };
      ort.env.wasm.numThreads = 1; // threads need cross-origin isolation headers
      return createRecognizer({ ort, model: new Uint8Array(model), labels, preprocessing, kmBundle });
    })();
    loading.catch(() => { loading = null; });
  }
  return loading;
}
