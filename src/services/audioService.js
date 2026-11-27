let activeAudio = null;

export function stopAudio() {
  if (!activeAudio) return;
  activeAudio.pause();
  activeAudio.currentTime = 0;
  activeAudio = null;
}

/**
 * Play a same-origin, locally bundled audio file. This deliberately never
 * synthesizes speech or falls back to a remote service.
 */
export async function playLocalAudio(src) {
  if (!src) {
    const error = new Error('No local audio file is available for this phrase.');
    error.code = 'AUDIO_NOT_AVAILABLE';
    throw error;
  }

  if (typeof Audio === 'undefined') {
    const error = new Error('Audio playback is unavailable in this browser.');
    error.code = 'AUDIO_UNSUPPORTED';
    throw error;
  }

  stopAudio();
  const audio = new Audio(src);
  activeAudio = audio;

  try {
    await audio.play();
  } catch (cause) {
    activeAudio = null;
    const error = new Error('The local audio file could not be played.');
    error.code = 'AUDIO_PLAYBACK_FAILED';
    error.cause = cause;
    throw error;
  }
}
