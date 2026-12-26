import { useCallback, useEffect, useRef, useState } from 'react';
import { hasHands } from '../utils/featurize.js';
import { createStopwatch } from '../utils/stopwatch.js';
import { createLandmarkSession, warmUpLandmarks } from '../services/landmarkService.js';
import { loadRecognizer } from '../services/recognizerService.js';
import { createLiveExtractor, extractSequence, openVideoFile, recordCamera } from '../services/sequenceService.js';

const IDLE = { status: 'idle', progress: 0, count: 0, result: null, error: '' };

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
  });
}

/** Console only, in every build: step durations, never frames or landmarks. */
function logTiming(watch, source, delegates) {
  const after = source === 'camera' ? 'recording' : 'load files';
  const from = source === 'camera' ? 'end of recording' : 'loaded files';
  console.info(`ASL PoC timing (${source}, pose ${delegates?.pose}, hands ${delegates?.hand}): ${watch.since(after)} ms from ${from} to result`);
  console.table(watch.steps);
}

/** Load the ASL model and start the tracking workers ahead of the first recognition. */
export function warmUpAslRecognition() {
  return Promise.all([loadRecognizer(), warmUpLandmarks()]);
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

  /** `capture` turns the clip into a landmark sequence: { sequence, source }. */
  const run = async (capture) => {
    runRef.current?.abort();
    const controller = new AbortController();
    const { signal } = controller;
    runRef.current = controller;
    const update = (patch) => { if (!signal.aborted) setState({ ...IDLE, ...patch }); };
    const watch = createStopwatch();
    const cleanup = [];
    try {
      update({ status: 'loading' });
      const [recognizer] = await warmUpAslRecognition();
      watch.lap('load files');
      signal.throwIfAborted();
      const session = createLandmarkSession({ frameStepMs: recognizer.frameStepMs });
      cleanup.push(() => session.then((s) => s.close(), () => {}));
      const { sequence, source } = await capture({ recognizer, session, signal, update, watch, cleanup });
      if (!hasHands(sequence)) throw new Error('No hands were found in this clip. Keep your hands and upper body in view and try again.');
      const result = await recognizer.predict(sequence);
      watch.lap('features + model');
      update({ status: 'done', result });
      logTiming(watch, source, (await session).delegates);
    } catch (error) {
      if (!signal.aborted) console.error('ASL PoC recognition failed:', error);
      update({ status: 'error', error: error?.message || 'Recognition failed. Please try again.' });
    } finally {
      cleanup.reverse().forEach((fn) => fn());
    }
  };

  const recognizeFile = (file) => run(async ({ recognizer, session, signal, update, watch, cleanup }) => {
    update({ status: 'reading' });
    const clip = await openVideoFile(file, recognizer.maxFrames);
    cleanup.push(() => clip.close());
    watch.lap('open video');
    signal.throwIfAborted();
    if (clip.count < 2) throw new Error('This clip is too short to recognise.');
    const trackers = await session;
    watch.lap('create trackers');
    update({ status: 'analyzing' });
    const sequence = await extractSequence(clip, trackers, {
      signal,
      onProgress: (progress) => update({ status: 'analyzing', progress }),
    });
    watch.lap('landmarks', clip.count);
    return { sequence, source: 'upload' };
  });

  const recognizeCamera = (video) => run(async ({ recognizer, session, signal, update, watch, cleanup }) => {
    for (let count = 2; count > 0; count -= 1) {
      update({ status: 'countdown', count });
      await wait(1000, signal);
    }
    watch.lap('countdown');
    const trackers = await session; // usually ready: made during warm-up or the countdown
    watch.lap('create trackers');
    const live = createLiveExtractor(trackers, recognizer.maxFrames);
    cleanup.push(() => live.close());
    stopRef.current = new AbortController();
    update({ status: 'recording' });
    const captured = await recordCamera(video, {
      signal,
      stopSignal: stopRef.current.signal,
      onFrame: (bitmap) => live.push(bitmap),
      onProgress: (progress) => update({ status: 'recording', progress }),
    });
    watch.lap('recording', captured);
    const trackedLive = live.tracked;
    if (captured < 2) throw new Error('This clip is too short to recognise.');
    update({ status: 'analyzing' });
    const { sequence, remaining } = await live.finish({
      signal,
      onProgress: (progress) => update({ status: 'analyzing', progress }),
    });
    watch.steps.at(-1).trackedLive = trackedLive;
    watch.lap('landmarks after recording', remaining || undefined);
    return { sequence, source: 'camera' };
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
