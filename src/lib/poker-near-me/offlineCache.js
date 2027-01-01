import { calendarDay, cancelledEvent, privateCalendarEntry } from './calendarSchedule.mjs';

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
export const STATE_PACK_TTL_MS = 48 * 60 * 60 * 1000; // 48 hours

export function normalizeOfflineStateCode(stateCode) {
  const s = String(stateCode || '').trim().toUpperCase();
  return /^[A-Z]{2}$/.test(s) ? s : '';
}

export function getSavedOfflineState(stateCode) {
  const st = normalizeOfflineStateCode(stateCode);
  if (!st) return null;
  return readPnmOfflineCache(`state_pack:${st}`, { allowExpiredWhenOffline: true });
}

export function removeSavedOfflineState(stateCode) {
  const st = normalizeOfflineStateCode(stateCode);
  if (!st) return;
  clearPnmOfflineCache(`state_pack:${st}`);
}

export function listSavedOfflineStates() {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  const prefix = `${PREFIX}state_pack:`;
  const states = [];
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (!k || !k.startsWith(prefix)) continue;
      const st = k.slice(prefix.length);
      const entry = readPnmOfflineCache(`state_pack:${st}`, { allowExpiredWhenOffline: true });
      if (entry && entry.data) {
        states.push({
          stateCode: st,
          cachedAt: entry.cachedAt,
          expired: entry.expired,
          venueCount: Array.isArray(entry.data.venues) ? entry.data.venues.length : 0,
          tournamentCount: Array.isArray(entry.data.tournaments) ? entry.data.tournaments.length : 0,
        });
      }
    }
  } catch {
    // Ignore storage access errors
  }
  return states.sort((a, b) => a.stateCode.localeCompare(b.stateCode));
}

export async function prewarmStateOffline(stateCode, { fetchImpl = globalThis.fetch } = {}) {
  const st = normalizeOfflineStateCode(stateCode);
  if (!st || typeof fetchImpl !== 'function') {
    return { ok: false, error: 'Invalid State Code' };
  }
  try {
    const [venuesRes, tourneysRes] = await Promise.all([
      fetchImpl(`/api/poker/venues?state=${encodeURIComponent(st)}&limit=200&compact=1`),
      fetchImpl(`/api/poker/daily-tournaments?state=${encodeURIComponent(st)}&limit=200&compact=1`),
    ]);
    const venuesOk = Boolean(venuesRes && venuesRes.ok);
    const tourneysOk = Boolean(tourneysRes && tourneysRes.ok);
    if (!venuesOk && !tourneysOk) {
      return { ok: false, stateCode: st, error: 'Offline Save Failed: Upstream Unavailable' };
    }
    const venuesJson = venuesOk ? await venuesRes.json() : null;
    const tourneysJson = tourneysOk ? await tourneysRes.json() : null;
    const venues = Array.isArray(venuesJson?.data)
      ? venuesJson.data
      : Array.isArray(venuesJson?.venues)
        ? venuesJson.venues
        : [];
    const tournaments = Array.isArray(tourneysJson?.tournaments)
      ? tourneysJson.tournaments
      : Array.isArray(tourneysJson?.data)
        ? tourneysJson.data
        : [];
    const compactPack = {
      stateCode: st,
      venues: venues.slice(0, 200).map((v) => ({
        id: v.id,
        slug: v.slug || null,
        name: v.name || '',
        city: v.city || '',
        state: v.state || st,
        phone: v.phone || null,
        hours: v.hours || null,
        stakes_cash: v.stakes_cash || null,
        commander_enabled: v.commander_enabled === true,
        commander_venue_id: v.commander_venue_id || null,
      })),
      tournaments: tournaments.filter(t => t?.state === st && !privateCalendarEntry(t) && !cancelledEvent(t)).slice(0, 200).map((t) => ({
        state: t.state,
        city: t.city || null,
        event_date: calendarDay(t.event_date),
        timezone: t.timezone || t.venue_timezone || null,
        game_type: t.game_type || null,
        format: t.format || null,
        id: t.id || null,
        venue_id: t.venue_id || null,
        venue_name: t.venue_name || '',
        tournament_name: t.tournament_name || t.name || '',
        day_of_week: t.day_of_week || '',
        start_time: t.start_time || '',
        buy_in: t.buy_in ?? null,
        guaranteed: t.guaranteed ?? null,
      })),
    };
    const written = writePnmOfflineCache(`state_pack:${st}`, compactPack, STATE_PACK_TTL_MS);
    return {
      ok: written,
      stateCode: st,
      venueCount: compactPack.venues.length,
      tournamentCount: compactPack.tournaments.length,
      cachedAt: Date.now(),
    };
  } catch (err) {
    return { ok: false, stateCode: st, error: err?.message || 'Offline Save Failed' };
  }
}

export function isBrowserOffline() {
  if (typeof navigator === 'undefined') return false;
  return navigator.onLine === false;
}

function evictOldestOfflineCacheEntries(maxToRemove = 3) {
  if (typeof window === 'undefined' || !window.localStorage) return 0;
  const entries = [];
  const now = Date.now();
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (!k || !k.startsWith(PREFIX)) continue;
      let cachedAt = 0;
      let expired = false;
      try {
        const parsed = JSON.parse(window.localStorage.getItem(k) || 'null');
        cachedAt = Number(parsed?.cachedAt || 0);
        expired = Number(parsed?.expiresAt || 0) < now;
      } catch {
        expired = true;
      }
      entries.push({ key: k, cachedAt, expired });
    }
    entries.sort((a, b) => (a.expired === b.expired ? a.cachedAt - b.cachedAt : a.expired ? -1 : 1));
    let removed = 0;
    for (const item of entries.slice(0, maxToRemove)) {
      window.localStorage.removeItem(item.key);
      removed += 1;
    }
    return removed;
  } catch {
    return 0;
  }
}

export function writePnmOfflineCache(key, data, ttlMs = DEFAULT_TTL_MS) {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  const serialized = JSON.stringify({
    v: 1,
    cachedAt: Date.now(),
    expiresAt: Date.now() + Math.max(60_000, Number(ttlMs) || DEFAULT_TTL_MS),
    data,
  });
  try {
    window.localStorage.setItem(`${PREFIX}${key}`, serialized);
    return true;
  } catch {
    if (evictOldestOfflineCacheEntries(4) > 0) {
      try {
        window.localStorage.setItem(`${PREFIX}${key}`, serialized);
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }
}

// One bar in a card room still reports "online", so a caller whose own request has
// failed passes allowExpired: an old copy, marked as one, beats an empty page.
export function readPnmOfflineCache(key, { allowExpiredWhenOffline = true, allowExpired = false } = {}) {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(`${PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.v !== 1 || parsed.data === undefined) return null;
    const expired = Date.now() > Number(parsed.expiresAt || 0);
    if (expired && !allowExpired && !(allowExpiredWhenOffline && isBrowserOffline())) {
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

const MAX_ETAG_ENTRIES = 120;
const etagMemoryCache = new Map();
const etagInflightRequests = new Map();

export function __resetEtagFetchCache() {
  etagMemoryCache.clear();
  etagInflightRequests.clear();
}

export async function etagFetchJson(url, options = {}, fetchImpl = globalThis.fetch) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('fetch implementation unavailable');
  }
  const key = String(url || '');
  const method = String(options.method || 'GET').toUpperCase();
  const useCache = method === 'GET';

  let headers;
  let callerSuppliedInm = false;
  if (typeof Headers === 'function' && options.headers instanceof Headers) {
    headers = {};
    options.headers.forEach((v, k) => { headers[k] = v; });
    callerSuppliedInm = options.headers.has('If-None-Match');
  } else {
    headers = { ...(options.headers || {}) };
    callerSuppliedInm = Object.keys(headers).some((k) => k.toLowerCase() === 'if-none-match');
  }

  const canCoalesce = useCache && fetchImpl === globalThis.fetch && !options.signal && !callerSuppliedInm;
  if (canCoalesce && etagInflightRequests.has(key)) {
    return etagInflightRequests.get(key);
  }

  const execute = async () => {
    const cached = useCache ? etagMemoryCache.get(key) : undefined;
    const reqHeaders = { ...headers };
    const sentCachedEtag = Boolean(useCache && cached?.etag && !callerSuppliedInm);
    if (sentCachedEtag) {
      reqHeaders['If-None-Match'] = cached.etag;
    }

    let res = await fetchImpl(key, { ...options, headers: reqHeaders });
    if (res.status === 304) {
      if (sentCachedEtag && cached) {
        etagMemoryCache.delete(key);
        etagMemoryCache.set(key, cached);
        return cached.data;
      }
      if (useCache && !callerSuppliedInm) {
        const retryHeaders = { ...reqHeaders };
        delete retryHeaders['If-None-Match'];
        delete retryHeaders['if-none-match'];
        res = await fetchImpl(key, { ...options, headers: retryHeaders, cache: 'no-store' });
      }
    }

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const err = new Error(data?.error || `Request failed with HTTP ${res.status}`);
      err.status = res.status;
      err.payload = data;
      throw err;
    }
    if (useCache) {
      const nextEtag = typeof res.headers?.get === 'function' ? res.headers.get('etag') : null;
      if (nextEtag && data != null) {
        if (etagMemoryCache.has(key)) {
          etagMemoryCache.delete(key);
        } else if (etagMemoryCache.size >= MAX_ETAG_ENTRIES) {
          const oldestKey = etagMemoryCache.keys().next().value;
          if (oldestKey !== undefined) etagMemoryCache.delete(oldestKey);
        }
        etagMemoryCache.set(key, { etag: nextEtag, data });
      } else {
        etagMemoryCache.delete(key);
      }
    }
    return data;
  };

  if (!canCoalesce) {
    return execute();
  }

  const pending = execute().finally(() => {
    if (etagInflightRequests.get(key) === pending) {
      etagInflightRequests.delete(key);
    }
  });
  etagInflightRequests.set(key, pending);
  return pending;
}
