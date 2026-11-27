export const CAMERA_CONSTRAINTS = Object.freeze({
  video: {
    facingMode: 'user',
    width: { ideal: 1280 },
    height: { ideal: 720 },
  },
  audio: false,
});

export function isCameraSupported() {
  return Boolean(
    typeof navigator !== 'undefined'
    && navigator.mediaDevices
    && typeof navigator.mediaDevices.getUserMedia === 'function',
  );
}

export async function startCameraStream() {
  if (!isCameraSupported()) {
    const error = new Error('Camera access is unavailable in this browser context.');
    error.code = 'CAMERA_UNSUPPORTED';
    throw error;
  }

  try {
    return await navigator.mediaDevices.getUserMedia(CAMERA_CONSTRAINTS);
  } catch (cause) {
    const error = new Error('Unable to start the camera.');
    error.code = cause?.name === 'NotAllowedError'
      ? 'CAMERA_PERMISSION_DENIED'
      : 'CAMERA_START_FAILED';
    error.cause = cause;
    throw error;
  }
}

export function stopCameraStream(stream) {
  if (!stream) return;
  stream.getTracks().forEach((track) => track.stop());
}
