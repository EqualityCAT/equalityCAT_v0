import { useCallback, useEffect, useRef, useState } from 'react';
import { hasHands } from '../utils/featurize.js';
import { createLandmarkSession, loadLandmarkAssets } from '../services/landmarkService.js';
import { loadRecognizer } from '../services/recognizerService.js';
import { extractSequence, openBitmaps, openVideoFile, recordCamera } from '../services/sequenceService.js';

const IDLE = { status: 'idle', progress: 0, count: 0, result: null, error: '' };

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
  });
}

/** Runs one ASL PoC recognition at a time, fully on this device. */
export function useAslRecognition() {
  const [state, setState] = useState(IDLE);
  const runRef = useRef(null);
  const stopRef = useRef(null);

  const cancel = useCallback(() => {
    runRef.current?.abort();
    runRef.current = null;
    setState(IDLE);
  }, []);

  useEffect(() => () => runRef.current?.abort(), []);

  const run = async (openClip) => {
    runRef.current?.abort();
    const controller = new AbortController();
    const { signal } = controller;
    runRef.current = controller;
    const update = (patch) => { if (!signal.aborted) setState({ ...IDLE, ...patch }); };
    let clip;
    let landmarks;
    try {
      update({ status: 'loading' });
      const [recognizer] = await Promise.all([loadRecognizer(), loadLandmarkAssets()]);
      signal.throwIfAborted();
      clip = await openClip({ recognizer, signal, update });
      signal.throwIfAborted();
      if (clip.count < 2) throw new Error('This clip is too short to recognise.');
      update({ status: 'analyzing' });
      landmarks = await createLandmarkSession();
      const sequence = await extractSequence(clip, landmarks, {
        frameStepMs: recognizer.frameStepMs,
        signal,
        onProgress: (progress) => update({ status: 'analyzing', progress }),
      });
      if (!hasHands(sequence)) throw new Error('No hands were found in this clip. Keep your hands and upper body in view and try again.');
      const result = await recognizer.predict(sequence);
      update({ status: 'done', result });
    } catch (error) {
      if (!signal.aborted) console.error('ASL PoC recognition failed:', error);
      update({ status: 'error', error: error?.message || 'Recognition failed. Please try again.' });
    } finally {
      landmarks?.close();
      clip?.close();
    }
  };

  const recognizeFile = (file) => run(({ recognizer, update }) => {
    update({ status: 'reading' });
    return openVideoFile(file, recognizer.maxFrames);
  });

  const recognizeCamera = (video) => run(async ({ recognizer, signal, update }) => {
    for (let count = 2; count > 0; count -= 1) {
      update({ status: 'countdown', count });
      await wait(1000, signal);
    }
    stopRef.current = new AbortController();
    update({ status: 'recording' });
    const bitmaps = await recordCamera(video, {
      signal,
      stopSignal: stopRef.current.signal,
      onProgress: (progress) => update({ status: 'recording', progress }),
    });
    return openBitmaps(bitmaps, recognizer.maxFrames);
  });

  return {
    ...state,
    busy: !['idle', 'done', 'error'].includes(state.status),
    recognizeFile,
    recognizeCamera,
    finishRecording: () => stopRef.current?.abort(),
    cancel,
  };
}
