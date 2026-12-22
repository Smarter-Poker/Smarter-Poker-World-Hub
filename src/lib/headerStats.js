// Shared /api/user/get-header-stats single-flight coalescer + wallet balance epoch authority.
const DEFAULT_MAX_AGE_MS = 5000;
const FORCE_COALESCE_MS = 300;

// HEADER-STATS-PACE-1: why, and the cap: requestPace/pacedRouteBudget.mjs
export const HEADER_STATS_VISIBLE_GAP_MS = 1_500;
export const HEADER_STATS_HIDDEN_GAP_MS = 10_000;
let lastReadAt = null;

export function headerStatsDelay(ownDelayMs = 0, { hidden = false, now = Date.now() } = {}) {
  if (lastReadAt === null) return ownDelayMs;
  const gap = hidden ? HEADER_STATS_HIDDEN_GAP_MS : HEADER_STATS_VISIBLE_GAP_MS;
  return Math.max(ownDelayMs, lastReadAt + gap - now);
}

let inflight = null;
let inflightAt = 0;
let inflightForced = false;
let cached = null;
let cachedAt = 0;
let cacheOwner = null;

function readAccessToken() {
  if (typeof window === 'undefined') return null;
  try {
    return JSON.parse(localStorage.getItem('smarter-poker-auth') || '{}')?.access_token || null;
  } catch (_) { return null; }
}

async function requestHeaderStats() {
  lastReadAt = Date.now();
  const accessToken = readAccessToken();
  const response = await fetch('/api/user/get-header-stats', {
    method: 'GET',
    cache: 'no-store',
    headers: { ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
  });
  return response.json();
}

export function getHeaderStats(options = {}) {
  const { userId = null, force = false, maxAgeMs = DEFAULT_MAX_AGE_MS } = options;
  const now = Date.now();
  if (cacheOwner !== userId) {
    inflight = null; inflightForced = false; cached = null; cachedAt = 0; cacheOwner = userId;
  }
  if (inflight) {
    if (!force || inflightForced || now - inflightAt < FORCE_COALESCE_MS) return inflight;
  } else if (!force && cached && now - cachedAt < maxAgeMs) {
    return Promise.resolve(cached);
  }
  const requestedFor = userId;
  const pending = requestHeaderStats().then(
    (result) => {
      if (inflight === pending) {
        inflight = null; inflightForced = false;
        if (cacheOwner === requestedFor && result && result.success !== false && !result.error) {
          cached = result; cachedAt = Date.now();
        }
      }
      return result;
    },
    (err) => {
      if (inflight === pending) { inflight = null; inflightForced = false; }
      throw err;
    }
  );
  inflight = pending; inflightAt = now; inflightForced = force;
  return pending;
}

export function invalidateHeaderStats() {
  cached = null; cachedAt = 0; inflight = null; inflightAt = 0; inflightForced = false; cacheOwner = null;
}

const userEpochs = new Map();
const invalidationListeners = new Set();
const normUid = (u) => (typeof u === 'string' && u.trim() ? u.trim() : null);
const getEntry = (uid) => {
  let e = userEpochs.get(uid);
  if (!e) { e = { epoch: 0, balance: null, updatedAt: 0 }; userEpochs.set(uid, e); }
  return e;
};

export function onWalletBalanceInvalidated(listener) {
  if (typeof listener !== 'function') return () => {};
  invalidationListeners.add(listener);
  return () => { invalidationListeners.delete(listener); };
}

export function getWalletMutationEpoch(userId) {
  const uid = normUid(userId);
  return uid ? (userEpochs.get(uid)?.epoch ?? 0) : 0;
}

export function getLatestAuthoritativeBalance(userId) {
  const uid = normUid(userId);
  return uid ? (userEpochs.get(uid)?.balance ?? null) : null;
}

export function recordWalletBalanceMutation(userId, nextBalance = null, { externalEpoch = null, now = Date.now() } = {}) {
  const uid = normUid(userId);
  if (!uid) return { epoch: 0, balance: null };
  const entry = getEntry(uid);
  const parsed = Number(externalEpoch);
  entry.epoch = Number.isSafeInteger(parsed) && parsed > entry.epoch ? parsed : entry.epoch + 1;
  if (nextBalance !== null && nextBalance !== undefined) {
    const n = Number(nextBalance);
    if (Number.isFinite(n) && n >= 0) entry.balance = n;
  }
  entry.updatedAt = Number.isFinite(now) ? now : Date.now();
  invalidateHeaderStats();
  for (const fn of invalidationListeners) { try { fn(uid); } catch { /* isolate */ } }
  return { epoch: entry.epoch, balance: entry.balance };
}

export function shouldAcceptWalletFetchResult({ currentUserId, fetchUserId, startEpoch, fetchSeq = 0, latestAppliedSeq = 0 } = {}) {
  const activeUid = normUid(currentUserId);
  const reqUid = normUid(fetchUserId);
  if (!activeUid || !reqUid || activeUid !== reqUid) return false;
  if (getWalletMutationEpoch(reqUid) !== startEpoch) return false;
  return fetchSeq >= latestAppliedSeq;
}

export function createWalletSyncEnvelope({ userId, balance = null, action = 'refresh', tabId = null, now = Date.now() } = {}) {
  const uid = normUid(userId);
  const hasBal = balance !== null && balance !== undefined && Number.isFinite(Number(balance)) && Number(balance) >= 0;
  const normBal = hasBal ? Number(balance) : null;
  const { epoch } = uid ? recordWalletBalanceMutation(uid, normBal, { now }) : { epoch: 0 };
  return { type: 'wallet_balance_sync', action, userId: uid, balance: normBal, epoch, ts: Number.isFinite(now) ? now : Date.now(), tabId: tabId || null };
}

export function readStoredAuthUserId(storage) {
  const store = storage !== undefined ? storage : (typeof window !== 'undefined' ? (() => { try { return window.localStorage; } catch { return null; } })() : null);
  if (!store || typeof store.getItem !== 'function') return null;
  try {
    const raw = store.getItem('smarter-poker-auth');
    return raw ? normUid(JSON.parse(raw)?.user?.id) : null;
  } catch { return null; }
}

export function evaluateWalletSyncMessage(msg, { activeUserId, currentTabId = null, authUserIdReader = readStoredAuthUserId } = {}) {
  const uid = normUid(activeUserId);
  if (!uid) return { accept: false, reason: 'no_active_user' };
  if (msg && typeof msg === 'object' && !Array.isArray(msg)) {
    if (msg.tabId && currentTabId && msg.tabId === currentTabId) return { accept: false, reason: 'same_tab' };
    const msgUid = normUid(msg.userId);
    if (!msgUid || msgUid !== uid) return { accept: false, reason: 'account_mismatch' };
    const storedUid = typeof authUserIdReader === 'function' ? normUid(authUserIdReader()) : uid;
    if (storedUid && storedUid !== uid) return { accept: false, reason: 'stored_account_mismatch' };
    const curEpoch = getWalletMutationEpoch(uid);
    const inEpoch = Number(msg.epoch);
    const validEpoch = Number.isSafeInteger(inEpoch) && inEpoch > 0;
    const hasBal = msg.balance !== null && msg.balance !== undefined && Number.isFinite(Number(msg.balance)) && Number(msg.balance) >= 0;
    if (hasBal) {
      if (validEpoch && curEpoch > 0 && inEpoch < curEpoch) return { accept: false, reason: 'stale_epoch' };
      const next = recordWalletBalanceMutation(uid, Number(msg.balance), { externalEpoch: validEpoch ? Math.max(inEpoch, curEpoch + 1) : null });
      return { accept: true, mode: 'direct', balance: Number(msg.balance), epoch: next.epoch };
    }
    const next = recordWalletBalanceMutation(uid, null, { externalEpoch: validEpoch ? Math.max(inEpoch, curEpoch + 1) : null });
    return { accept: true, mode: 'refresh', balance: null, epoch: next.epoch };
  }
  if (msg === 'refresh' || msg === 'refresh_vip') {
    const storedUid = typeof authUserIdReader === 'function' ? normUid(authUserIdReader()) : uid;
    if (storedUid && storedUid !== uid) return { accept: false, reason: 'stored_account_mismatch' };
    const next = recordWalletBalanceMutation(uid, null);
    return { accept: true, mode: 'refresh', balance: null, epoch: next.epoch };
  }
  return { accept: false, reason: 'unrecognized_message' };
}

export function resetWalletBalanceAuthorityForTests() {
  userEpochs.clear();
}

export default getHeaderStats;
