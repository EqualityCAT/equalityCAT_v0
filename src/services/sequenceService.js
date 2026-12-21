import { N_POINTS, sampleIndices } from '../utils/featurize.js';

export const MAX_UPLOAD_SECONDS = 15;
export const MAX_RECORD_SECONDS = 4;
const FALLBACK_FRAME_SECONDS = 1 / 30;

const UNPLAYABLE = 'This browser cannot play that video format. Use an H.264 MP4 or a WebM file (older WLASL dataset clips must be converted first).';

const nextTask = () => new Promise((resolve) => { setTimeout(resolve, 0); });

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

/** Keep camera frames in memory only, until `signal` aborts, stop() resolves, or the time limit. */
export function recordCamera(video, { signal, stopSignal, onProgress } = {}) {
  return new Promise((resolve, reject) => {
    const pending = [];
    const started = performance.now();
    let finished = false;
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
      const settled = await Promise.allSettled(pending);
      const bitmaps = settled.filter((item) => item.status === 'fulfilled').map((item) => item.value);
      if (signal?.aborted) {
        bitmaps.forEach((bitmap) => bitmap.close());
        reject(new DOMException('Cancelled', 'AbortError'));
      } else resolve(bitmaps);
    };
    const timer = setTimeout(finish, MAX_RECORD_SECONDS * 1000);
    signal?.addEventListener('abort', finish, { once: true });
    stopSignal?.addEventListener('abort', finish, { once: true });
    const tick = () => {
      if (finished) return;
      pending.push(createImageBitmap(video, size));
      onProgress?.(Math.min(1, (performance.now() - started) / (MAX_RECORD_SECONDS * 1000)));
      schedule(tick);
    };
    schedule(tick);
  });
}

export function openBitmaps(bitmaps, maxFrames) {
  const indices = sampleIndices(bitmaps.length, maxFrames);
  return {
    total: bitmaps.length,
    count: indices.length,
    frame: async (i) => bitmaps[indices[i]],
    close: () => bitmaps.forEach((bitmap) => bitmap.close()),
  };
}

/** Sampled frames -> one flat landmark sequence. Yields between frames so the page stays usable. */
export async function extractSequence(clip, landmarks, { frameStepMs, signal, onProgress } = {}) {
  const sequence = new Float32Array(clip.count * N_POINTS * 3);
  for (let i = 0; i < clip.count; i += 1) {
    signal?.throwIfAborted();
    const source = await clip.frame(i);
    signal?.throwIfAborted();
    sequence.set(landmarks.detect(source, (i + 1) * frameStepMs), i * N_POINTS * 3);
    onProgress?.((i + 1) / clip.count);
    await nextTask();
  }
  return sequence;
}
