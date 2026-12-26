import { N_POINTS, sampleIndices } from '../utils/featurize.js';
import { nextFrame } from '../utils/frameSchedule.js';

export const MAX_UPLOAD_SECONDS = 15;
export const MAX_RECORD_SECONDS = 4;
const FALLBACK_FRAME_SECONDS = 1 / 30;

const UNPLAYABLE = 'This browser cannot play that video format. Use an H.264 MP4 or a WebM file (older WLASL dataset clips must be converted first).';


function once(target, event, timeoutMs, message) {
  return new Promise((resolve, reject) => {
    const finish = (callback, value) => {
      clearTimeout(timer);
      target.removeEventListener(event, onEvent);
      target.removeEventListener('error', onError);
      callback(value);
    };
    const onEvent = () => finish(resolve);
    const onError = () => finish(reject, new Error(message));
    const timer = setTimeout(onError, timeoutMs);
    target.addEventListener(event, onEvent);
    target.addEventListener('error', onError);
  });
}

export function medianFrameSeconds(mediaTimes) {
  const gaps = [];
  for (let i = 1; i < mediaTimes.length; i += 1) {
    const gap = mediaTimes[i] - mediaTimes[i - 1];
    if (gap > 0.001) gaps.push(gap);
  }
  if (!gaps.length) return FALLBACK_FRAME_SECONDS;
  gaps.sort((a, b) => a - b);
  return gaps[Math.floor(gaps.length / 2)];
}

/** Browsers do not expose the frame rate, so play a moment of the clip and time its frames. */
async function measureFrameSeconds(video) {
  if (!video.requestVideoFrameCallback) return FALLBACK_FRAME_SECONDS;
  const times = [];
  let handle = 0;
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, 1500);
    const done = () => { clearTimeout(timer); resolve(); };
    const onFrame = (_, metadata) => {
      times.push(metadata.mediaTime);
      if (times.length >= 14) done();
      else handle = video.requestVideoFrameCallback(onFrame);
    };
    handle = video.requestVideoFrameCallback(onFrame);
    video.addEventListener('ended', done, { once: true });
    video.playbackRate = 0.5; // slower playback drops fewer frames on a busy laptop
    video.play().catch(done);
  });
  video.cancelVideoFrameCallback(handle);
  video.pause();
  return medianFrameSeconds(times);
}

/** Open an uploaded video and expose the same sampled frames the training code used. */
export async function openVideoFile(file, maxFrames) {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  const close = () => {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  };
  try {
    const ready = once(video, 'loadeddata', 15000, UNPLAYABLE);
    video.src = url;
    await ready;
    if (!video.videoWidth || !Number.isFinite(video.duration)) {
      throw new Error(UNPLAYABLE);
    }
    if (video.duration > MAX_UPLOAD_SECONDS) {
      throw new Error(`Please use a clip of one sign, ${MAX_UPLOAD_SECONDS} seconds or shorter.`);
    }
    const frameSeconds = await measureFrameSeconds(video);
    const total = Math.max(1, Math.round(video.duration / frameSeconds));
    const indices = sampleIndices(total, maxFrames);
    return {
      total,
      count: indices.length,
      async frame(i) {
        const target = Math.min((indices[i] + 0.5) * frameSeconds, video.duration - 0.001);
        const seeked = once(video, 'seeked', 5000, 'This video could not be read frame by frame.');
        video.currentTime = Math.max(0, target);
        await seeked;
        return video;
      },
      close,
    };
  } catch (error) {
    close();
    throw error;
  }
}

/**
 * Hand camera frames to `onFrame` (in order, as ImageBitmaps) until `signal` aborts, `stopSignal` fires,
 * or the time limit. Frames stay in memory only. Resolves with the number of frames delivered.
 */
export function recordCamera(video, { signal, stopSignal, onProgress, onFrame } = {}) {
  return new Promise((resolve, reject) => {
    const started = performance.now();
    let finished = false;
    let delivered = 0;
    let chain = Promise.resolve();
    const scale = Math.min(1, 640 / video.videoWidth);
    const size = {
      resizeWidth: Math.round(video.videoWidth * scale),
      resizeHeight: Math.round(video.videoHeight * scale),
    };
    const schedule = (fn) => (video.requestVideoFrameCallback
      ? video.requestVideoFrameCallback(fn)
      : setTimeout(fn, 1000 / 30));
    const finish = async () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      await chain;
      if (signal?.aborted) reject(new DOMException('Cancelled', 'AbortError'));
      else resolve(delivered);
    };
    const timer = setTimeout(finish, MAX_RECORD_SECONDS * 1000);
    signal?.addEventListener('abort', finish, { once: true });
    stopSignal?.addEventListener('abort', finish, { once: true });
    const tick = () => {
      if (finished) return;
      const capture = createImageBitmap(video, size);
      chain = chain.then(() => capture).then((bitmap) => { delivered += 1; onFrame(bitmap); }, () => {});
      onProgress?.(Math.min(1, (performance.now() - started) / (MAX_RECORD_SECONDS * 1000)));
      schedule(tick);
    };
    schedule(tick);
  });
}

/**
 * Track camera frames while they are being recorded (in capture order), then finish only the
 * sampled frames still untracked. The model sees the same uniform 64-frame sample as before.
 */
export function createLiveExtractor(session, maxFrames) {
  const frames = [];
  const results = new Map();
  let done = -1;
  let sample = null;
  let running = null;
  let failure = null;
  let stopped = false;
  let tracked = 0;
  let onTracked = null;

  const pump = async () => {
    for (;;) {
      if (stopped) return;
      const index = nextFrame({ done, captured: frames.length, sample });
      if (index === null) return;
      for (let skip = done + 1; skip < index; skip += 1) {
        frames[skip]?.close();
        frames[skip] = null;
      }
      const bitmap = frames[index];
      frames[index] = null;
      results.set(index, await session.detect(bitmap));
      done = index;
      tracked += 1;
      onTracked?.();
    }
  };
  const kick = () => {
    if (running || failure || stopped) return;
    if (nextFrame({ done, captured: frames.length, sample }) === null) return; // nothing to track (yet)
    running = pump()
      .catch((error) => { failure = error; })
      .finally(() => { running = null; });
  };
  const close = () => {
    stopped = true;
    frames.forEach((bitmap) => bitmap?.close());
    frames.length = 0;
  };

  return {
    push(bitmap) {
      if (stopped) { bitmap.close(); return; }
      frames.push(bitmap);
      kick();
    },
    get tracked() { return tracked; },
    /** Resolves with { sequence, count, remaining }: remaining = frames tracked after recording ended. */
    async finish({ signal, onProgress } = {}) {
      sample = sampleIndices(frames.length, maxFrames);
      const remaining = sample.filter((index) => index > done).length;
      const before = tracked;
      onTracked = () => onProgress?.(remaining ? (tracked - before) / remaining : 1);
      kick();
      while (running) {
        await running;
        signal?.throwIfAborted();
        kick();
      }
      if (failure) throw failure;
      signal?.throwIfAborted();
      const sequence = new Float32Array(sample.length * N_POINTS * 3);
      sample.forEach((index, k) => sequence.set(results.get(index), k * N_POINTS * 3));
      close();
      return { sequence, count: sample.length, remaining };
    },
    close,
  };
}

/** Sampled video frames -> one flat landmark sequence. Seeks the next frame while the last is tracked. */
export async function extractSequence(clip, session, { signal, onProgress } = {}) {
  const sequence = new Float32Array(clip.count * N_POINTS * 3);
  let inFlight = null;
  try {
    for (let i = 0; i < clip.count; i += 1) {
      signal?.throwIfAborted();
      const bitmap = await createImageBitmap(await clip.frame(i));
      if (inFlight) await inFlight;
      if (signal?.aborted) { bitmap.close(); signal.throwIfAborted(); }
      inFlight = session.detect(bitmap).then((points) => {
        sequence.set(points, i * N_POINTS * 3);
        onProgress?.((i + 1) / clip.count);
      });
    }
    await inFlight;
  } catch (error) {
    await inFlight?.catch(() => {});
    throw error;
  }
  return sequence;
}
