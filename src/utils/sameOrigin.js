/** True for same-origin, blob: and data: URLs. Used to block off-device requests from workers (ADR-011). */
export function isSameOriginUrl(url, origin) {
  try {
    const parsed = new URL(url, origin);
    return parsed.protocol === 'blob:' || parsed.protocol === 'data:' || parsed.origin === origin;
  } catch {
    return false;
  }
}
