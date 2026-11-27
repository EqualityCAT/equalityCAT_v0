import { useEffect, useState } from 'react';

export function readStoredBoolean(key, fallback = false) {
  try {
    const value = window.localStorage.getItem(key);
    return value === null ? fallback : value === 'true';
  } catch {
    return fallback;
  }
}

export function usePersistentBoolean(key, fallback = false) {
  const [value, setValue] = useState(() => readStoredBoolean(key, fallback));

  useEffect(() => {
    try {
      window.localStorage.setItem(key, String(value));
    } catch {
      // Storage can be unavailable in private modes. The setting still works
      // for the current session.
    }
  }, [key, value]);

  return [value, setValue];
}
