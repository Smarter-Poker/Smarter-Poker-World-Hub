/**
 * SWR CACHE PROVIDER — Persistent cross-navigation cache
 * ═══════════════════════════════════════════════════════
 * Wraps the SWR in-memory cache with storage persistence so that
 * display-only data (leaderboards, news, friends, venue lists, etc.)
 * survives Next.js page navigation without re-fetching.
 *
 * Storage strategy:
 *   1. Try localStorage (persists across sessions)
 *   2. Fall back to sessionStorage (survives navigation, works in incognito)
 *   3. Fall back to in-memory only (always works)
 *
 * SAFETY RULES — keys containing these strings are NEVER cached to storage:
 *   balance, cashout, game-state, session, auth, transaction, payout, chip
 *
 * Usage: wrap <SWRConfig value={{ provider: swrLocalStorageProvider }}> in _app.js
 */

import LZString from 'lz-string';

// SHARED DEVICES (security review F6.5, 2026-12-08). This cache holds answers
// fetched for the signed-in account (the profile, Commander notifications and
// limits, squads) and used to be written to storage with no owner and left
// there by sign-out, so the next account on the device was shown them. Now:
//   - the stored copy is stamped with its owner and discarded at load when the
//     stamp is not the account that is signed in;
//   - when the account changes (src/lib/accountState.mjs) the in-memory map is
//     emptied and nothing more is written from this page, so an answer still
//     in flight for the previous account cannot be saved for the next one.
const OWNER_KEY = 'sp_swr_cache_owner';

// src/lib/accountState.mjs is loaded lazily below, not imported: pages/_app.js
// has a budget of static modules. The two values this file needs before that
// load are read straight from storage here, under the same key names.
const AUTH_STORAGE_KEY = 'smarter-poker-auth';
const ACCOUNT_OWNER_KEY = 'sp-account-owner';

function sessionUserId() {
  try {
    const id = JSON.parse(localStorage.getItem(AUTH_STORAGE_KEY) || 'null')?.user?.id;
    return typeof id === 'string' && id ? id : null;
  } catch {
    return null;
  }
}
function accountOwner() {
  try { return localStorage.getItem(ACCOUNT_OWNER_KEY) || null; } catch { return null; }
}

const STORAGE_KEY = 'sp_swr_cache_v1';
const MAX_AGE_MS = 15 * 60 * 1000; // 15 minutes — stale entries auto-expire on load
const PERIODIC_SAVE_MS = 30 * 1000; // Save to storage every 30 seconds
const COMPRESS_THRESHOLD = 10 * 1024; // Compress payloads > 10KB

/** Keys that must never be written to persistent storage */
const UNSAFE_KEY_PATTERNS = [
  'balance', 'cashout', 'game-state', 'game_state', 'gamestate',
  'session', 'auth', 'transaction', 'payout', 'chip', 'clawback',
  'settlement', 'wallet', 'withdrawal', 'deposit',
];

function isSafeToCache(key) {
  if (typeof key !== 'string') return false;
  const lower = key.toLowerCase();
  return !UNSAFE_KEY_PATTERNS.some(p => lower.includes(p));
}

/** Returns the best available storage backend, or null if none available */
function getBestStorage() {
  if (typeof window === 'undefined') return null;

  // Try localStorage first (persists across browser sessions)
  try {
    localStorage.setItem('_sp_test', '1');
    localStorage.removeItem('_sp_test');
    return localStorage;
  } catch {
    // localStorage blocked (incognito strict mode, quota, security policy)
  }

  // Fall back to sessionStorage (works in incognito, survives page nav)
  try {
    sessionStorage.setItem('_sp_test', '1');
    sessionStorage.removeItem('_sp_test');
    return sessionStorage;
  } catch {
    // sessionStorage also blocked — in-memory only
  }

  return null;
}

export function swrLocalStorageProvider() {
  if (typeof window === 'undefined') {
    // SSR: return empty in-memory map
    return new Map();
  }

  const storage = getBestStorage();

  // The auth listener that puts an account's state away on sign-out and on
  // account switch. This provider is mounted once on every page (_app.js), so
  // every page gets it. The client is loaded lazily: this module also runs
  // during server render.
  Promise.all([import('./accountState.mjs'), import('./supabase')])
    .then(([account, client]) => account.installAccountStateGuard(client.supabase || client.default))
    .catch(() => { /* without the client there is no session to guard */ });

  const currentOwner = () => sessionUserId() || '';

  // ── Hydrate from storage ───────────────────────────────────────────────
  let initialEntries = [];
  if (storage) {
    try {
      let raw = storage.getItem(STORAGE_KEY);
      // Written for a different account (or before owners were recorded):
      // never shown to this one.
      const storedOwner = storage.getItem(OWNER_KEY);
      const stamped = accountOwner() || '';
      if (raw && (storedOwner === null || storedOwner !== currentOwner() || (stamped && stamped !== currentOwner()))) {
        storage.removeItem(STORAGE_KEY);
        storage.removeItem(OWNER_KEY);
        raw = null;
      }
      if (raw) {
        // Decompress if LZ-compressed
        if (raw.startsWith('lz:')) {
          try { raw = LZString.decompressFromUTF16(raw.slice(3)); } catch { raw = null; }
        }
        if (raw) {
          const parsed = JSON.parse(raw);
          const now = Date.now();
          // Only restore entries that are still fresh
          // Storage format: [[key, { data, _ts }], ...]
          initialEntries = parsed
            .filter(([, wrapper]) => wrapper && wrapper._ts && (now - wrapper._ts) < MAX_AGE_MS)
            .map(([key, wrapper]) => [key, wrapper.data]);
        }
      }
    } catch {
      // Corrupt storage — start fresh
      try { storage.removeItem(STORAGE_KEY); storage.removeItem(OWNER_KEY); } catch { /* noop */ }
    }
  }

  const map = new Map(initialEntries);

  // When the account changes this page forgets what it fetched and stops
  // writing. The next full page load starts a fresh cache for whoever is
  // signed in then.
  const owner = currentOwner();
  let persistBlocked = false;
  if (!globalThis.__spAccountResetters) globalThis.__spAccountResetters = new Set();
  globalThis.__spAccountResetters.add(() => {
    persistBlocked = true;
    map.clear();
    if (storage) {
      try { storage.removeItem(STORAGE_KEY); storage.removeItem(OWNER_KEY); } catch { /* noop */ }
    }
  });

  // ── Persist to storage on page unload + visibility change + periodic ──
  if (storage) {
    const persistCache = () => {
      // Never write after an account change, and never write one account's
      // answers under another's stamp.
      if (persistBlocked || currentOwner() !== owner) return;
      try {
        const now = Date.now();
        // Wrap each entry with a timestamp for TTL on next hydration
        const safeEntries = [...map.entries()]
          .filter(([key]) => isSafeToCache(key))
          .map(([key, data]) => [key, { data, _ts: now }]);
        const serialized = JSON.stringify(safeEntries);
        // Compress large payloads to fit more data in localStorage
        if (serialized.length > COMPRESS_THRESHOLD) {
          storage.setItem(STORAGE_KEY, 'lz:' + LZString.compressToUTF16(serialized));
        } else {
          storage.setItem(STORAGE_KEY, serialized);
        }
        storage.setItem(OWNER_KEY, owner);
      } catch {
        // Quota exceeded or security error — silently skip
      }
    };

    // Save on page unload (desktop)
    window.addEventListener('beforeunload', persistCache);

    // Save on tab-switch / app-switch (critical for mobile — beforeunload is unreliable)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') persistCache();
    });

    // Periodic background save every 30s (survives unexpected crashes)
    const periodicSaveInterval = setInterval(persistCache, PERIODIC_SAVE_MS);

    // Cleanup interval on page teardown
    window.addEventListener('pagehide', () => clearInterval(periodicSaveInterval), { once: true });
  }

  return map;
}

/** Default SWR config applied globally */
export const SWR_DEFAULTS = {
  // 60s dedup — prevents re-fetch when switching tabs back within a minute
  dedupingInterval: 60_000,
  // 5 min stale TTL — data older than 5min triggers background revalidation
  focusThrottleInterval: 300_000,
  // Don't revalidate on window focus for display-only data
  revalidateOnFocus: false,
  // Keep last known data while revalidating (no flash-to-empty)
  keepPreviousData: true,
  // Surface errors to console but don't throw
  onError: (err, key) => {
    if (process.env.NODE_ENV !== 'production') {
      console.warn(`[SWR] Error fetching "${key}":`, err?.message || err);
    }
  },
};
