export async function copyText(value) {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
    const error = new Error('Clipboard access is unavailable in this browser.');
    error.code = 'CLIPBOARD_UNAVAILABLE';
    throw error;
  }

  await navigator.clipboard.writeText(String(value ?? ''));
}
