/**
 * Offline-Resilient Casino Mode Cache for Poker Near Me.
 *
 * Poker rooms and casino floors frequently sit in cell dead zones. This small,
 * versioned localStorage SWR cache keeps saved rooms, today's local daily
 * tournament schedule, and recently viewed venue/series details readable when
 * offline, always stamping `cachedAt` so the UI clearly identifies offline copy.
 */

const PREFIX = 'sp_pnm_offline_v1:';
const DEFAULT_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

export function isBrowserOffline() {
  if (typeof navigator === 'undefined') return false;
  return navigator.onLine === false;
}

export function writePnmOfflineCache(key, data, ttlMs = DEFAULT_TTL_MS) {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    const payload = {
      v: 1,
      cachedAt: Date.now(),
      expiresAt: Date.now() + Math.max(60_000, Number(ttlMs) || DEFAULT_TTL_MS),
      data,
    };
    window.localStorage.setItem(`${PREFIX}${key}`, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function readPnmOfflineCache(key, { allowExpiredWhenOffline = true } = {}) {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(`${PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.v !== 1 || parsed.data === undefined) return null;
    const expired = Date.now() > Number(parsed.expiresAt || 0);
    if (expired && !(allowExpiredWhenOffline && isBrowserOffline())) {
      return null;
    }
    return {
      data: parsed.data,
      cachedAt: parsed.cachedAt,
      expired,
    };
  } catch {
    return null;
  }
}

export function clearPnmOfflineCache(key) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (key) {
      window.localStorage.removeItem(`${PREFIX}${key}`);
    } else {
      const toRemove = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const k = window.localStorage.key(i);
        if (k && k.startsWith(PREFIX)) toRemove.push(k);
      }
      toRemove.forEach((k) => window.localStorage.removeItem(k));
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}
