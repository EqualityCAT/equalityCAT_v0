import { useCallback, useEffect, useRef, useState } from 'react';
import { hasHands } from '../utils/featurize.js';
import { createSegmenter, segmentSequence } from '../utils/signSegmenter.js';
import { addResult, clearTranscript, EMPTY_TRANSCRIPT, undoWord } from '../utils/transcript.js';
import { createLandmarkSession } from '../services/landmarkService.js';
import { loadPolicy, readThreshold } from '../services/policyService.js';
import { warmUpAslRecognition } from './useAslRecognition.js';

const MAX_SIDE = 640; // same frame size as the recorded-camera path

/**
 * Live ASL PoC transcript, fully on this device: frames from `video` (camera or a local test file) ->
 * landmarks (workers) -> single-sign segments -> model -> transcript. Frames are never stored or sent.
 * onFrame(points) is called for every tracked frame (for the landmark overlay).
 */
export function useAslLiveTranscript({ onFrame } = {}) {
  const [status, setStatus] = useState('off'); // off | loading | running | error
  const [error, setError] = useState('');
  const [phase, setPhase] = useState('idle'); // segmenter state
  const [transcript, setTranscript] = useState(EMPTY_TRANSCRIPT);
  const [threshold, setThreshold] = useState(null);
  const [fps, setFps] = useState(0);
  const runRef = useRef(null);
  const onFrameRef = useRef(onFrame);
  onFrameRef.current = onFrame;

  const stop = useCallback(() => {
    runRef.current?.stop();
    runRef.current = null;
  }, []);

  useEffect(() => stop, [stop]);

  /**
   * Start reading `video`. `timeFrom` = 'media' for files, so pauses and seeks do not count.
   * `onReady` runs once the model and trackers are loaded (a test file starts playing only then).
   */
  const start = useCallback(async (video, { timeFrom = 'clock', onReady } = {}) => {
    stop();
    let stopped = false;
    let session = null;
    let handle = null;
    const segmenter = createSegmenter();
    let queue = Promise.resolve();
    const run = {
      stop() {
        if (stopped) return;
        stopped = true;
        if (handle !== null) (video.cancelVideoFrameCallback ? video.cancelVideoFrameCallback(handle) : clearTimeout(handle));
        session?.close();
        setStatus('off');
        setPhase('idle');
        setFps(0);
      },
      /** End the sign in progress (e.g. the test video ended) and recognise it. */
      flush(t) {
        const seg = segmenter.flush(t);
        if (seg) recognise(seg);
        setPhase(segmenter.state);
        return queue;
      },
    };
    runRef.current = run;
    setError('');
    setStatus('loading');

    let recognizer;
    let cut = null;
    const recognise = (seg) => {
      queue = queue.then(async () => {
        if (stopped && !run.flushing) return;
        const sequence = segmentSequence(seg.frames, recognizer.maxFrames);
        if (sequence.length / (65 * 3) < 2 || !hasHands(sequence)) return;
        const t0 = performance.now();
        const result = await recognizer.predict(sequence);
        // Opt-in parity check for testers (set window.__aslLiveDebug = [] in the console): landmarks only, never video.
        if (Array.isArray(globalThis.__aslLiveDebug)) globalThis.__aslLiveDebug.push({ frames: sequence.length / (65 * 3), landmarks: Array.from(sequence, (v) => (Number.isNaN(v) ? null : v)), top5: result.top5 });
        console.info(`ASL PoC live segment: ${seg.frames.length} frames (${Math.round(seg.endMs - seg.startMs)} ms, ended by ${seg.reason}) -> ${result.top5.slice(0, 3).map((r) => `${r.gloss} ${(r.prob * 100).toFixed(1)}%`).join(', ')} (model ${Math.round(performance.now() - t0)} ms)`);
        setTranscript((t) => addResult(t, { top: result.top5, startMs: seg.startMs, endMs: seg.endMs }, cut ?? Infinity));
      }).catch((err) => console.error('ASL PoC live recognition failed:', err));
    };

    try {
      const [[loaded], policy] = await Promise.all([warmUpAslRecognition(), loadPolicy()]);
      recognizer = loaded;
      cut = readThreshold(policy);
      setThreshold(cut);
      if (stopped) return run;
      session = await createLandmarkSession({ frameStepMs: recognizer.frameStepMs });
      if (stopped) { session.close(); return run; }
    } catch (err) {
      if (!stopped) {
        setStatus('error');
        setError(err?.message || 'The ASL model could not be loaded.');
      }
      return run;
    }
    setStatus('running');
    try {
      await onReady?.();
    } catch (err) {
      run.stop();
      setStatus('error');
      setError(err?.message || 'The video could not be played.');
      return run;
    }

    let busy = false;
    let frames = 0;
    let since = performance.now();
    const schedule = () => {
      handle = video.requestVideoFrameCallback ? video.requestVideoFrameCallback(tick) : setTimeout(() => tick(performance.now(), null), 1000 / 30);
    };
    const tick = async (now, meta) => {
      if (stopped) return;
      schedule();
      if (busy || !video.videoWidth || video.paused || video.ended) return; // drop frames while the last is tracked
      busy = true;
      const t = timeFrom === 'media' ? (meta?.mediaTime ?? video.currentTime) * 1000 : performance.now();
      try {
        const scale = Math.min(1, MAX_SIDE / Math.max(video.videoWidth, video.videoHeight));
        const bitmap = await createImageBitmap(video, {
          resizeWidth: Math.round(video.videoWidth * scale),
          resizeHeight: Math.round(video.videoHeight * scale),
        });
        if (stopped) { bitmap.close(); return; }
        const points = await session.detect(bitmap);
        if (stopped) return;
        onFrameRef.current?.(points);
        const seg = segmenter.push(points, t);
        if (seg) recognise(seg);
        setPhase(segmenter.state);
        frames += 1;
        if (performance.now() - since >= 1000) {
          setFps(Math.round((frames * 1000) / (performance.now() - since)));
          frames = 0;
          since = performance.now();
        }
      } catch (err) {
        if (!stopped) {
          console.error('ASL PoC live tracking failed:', err);
          setError('Hand tracking stopped. Press Start again.');
          setStatus('error');
          run.stop();
          setStatus('error');
        }
      } finally {
        busy = false;
      }
    };
    schedule();
    return run;
  }, [stop]);

  /** Recognise the sign in progress, then stop. Resolves when its result is in the transcript. */
  const finish = useCallback(async (t) => {
    const run = runRef.current;
    if (!run) return;
    run.flushing = true;
    await run.flush(t);
    stop();
  }, [stop]);

  return {
    status, error, phase, transcript, threshold, fps,
    start, stop, finish,
    undo: () => setTranscript(undoWord),
    clear: () => setTranscript(clearTranscript()),
  };
}
