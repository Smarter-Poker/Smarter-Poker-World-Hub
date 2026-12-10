/**
 * What this browser keeps about the signed-in account, and how it is put away
 * when the account changes.
 *
 * WHY (security review F6.5, 2026-12-08, the owner's shared-device case).
 * Sign-out removed the session and six named keys and nothing else. The next
 * person to use the same phone or installed app could open the assistant and
 * read the previous player's conversation, see who they last sent Diamonds
 * to, and be served their cached profile and venue-manager answers from the
 * request cache and the service worker's Cache Storage. Only one of several
 * sign-out paths ran even that much, and a sign-out done in another tab ran
 * none of it.
 *
 * The approach is Club Arena's (src/core/IdentityDNA.ts, clearUserCaches):
 *   1. everything account-shaped is cleared from ONE function;
 *   2. that function runs from the auth state listener, so every sign-out
 *      path, a sign-out in another tab and an account switch all reach it;
 *   3. the data is stamped with its owner (ACCOUNT_OWNER_KEY) and a mismatch
 *      at boot clears it, which covers a sign-out that happened while this
 *      tab was closed.
 *
 * Nothing a player WROTE is destroyed. Notes, journals, drafts and the
 * assistant thread exist only in this browser, so they are parked under the
 * owner's id and handed back when that same account signs in again. Copies of
 * server data are simply removed.
 *
 * HOW IT IS LOADED. pages/_app.js has a budget of static modules
 * (otc-tier8 law) and src/lib/authUtils.js is loaded by tests that list its
 * imports, so nothing imports this file statically. The request-cache
 * provider, mounted on every page, loads it right after first paint and it
 * publishes itself on `globalThis.__spAccountState`; clearAuth(true) and the
 * request cache reach it there. Things that must forget the account register
 * on `globalThis.__spAccountResetters`, which exists before this file loads.
 *
 * This module has no imports, so the browser bundle, the server render and a
 * Node test can all load it.
 */

export const AUTH_STORAGE_KEY = 'smarter-poker-auth';
export const ACCOUNT_OWNER_KEY = 'sp-account-owner';
export const ACCOUNT_CLEARED_MARK = 'sp-account-cleared-at';
export const PARKED_PREFIX = 'sp-acct:';
export const SWR_STORAGE_KEY = 'sp_swr_cache_v1';

/** Written by the player and stored only here: parked per owner, never destroyed. */
export const PARKED_KEYS = Object.freeze([
  'jarvis_messenger_history',
  'jarvis_hand_history',
  'jarvis_tilt_journal',
  'sp-wallet-recent-recipients',
  'sp-user-settings',
  'session-notes',
  'poker_player_notes',
  'bankroll_staker_names',
  'bankroll_swap_names',
  'sp-post-draft',
  'sp-search-history',
  'hh_sessions',
  'pokeriq_detected_leaks',
]);

/** Copies of server data and identity hints: removed. */
export const REMOVED_KEYS = Object.freeze([
  SWR_STORAGE_KEY,
  'sp-profile-username',
  'sp-profile-diamonds',
  'sp-profile-admin',
  'diamond_balance',
  'commander_staff',
  'commander_subscription',
  'sp-social-user',
  'sp-vip-status',
  'sp-cached-header-user',
  'sp-cached-settings-profile',
  'sp-notif-count',
  'sp-notif-cache',
]);

/** Session-scoped flags that must not outlive the account. */
export const REMOVED_SESSION_KEYS = Object.freeze([SWR_STORAGE_KEY, 'sp_auth_confirmed']);

/**
 * Cache Storage entries that hold API answers. The un-versioned names are the
 * ones the service worker used before 2026-12-08, when it stored signed-in
 * answers by URL; they are deleted wherever they are still found.
 */
export const API_CACHE_NAMES = Object.freeze([
  'public-api', 'venues-api', 'pnm-offline-catalog', 'apis',
  'public-api-v2', 'venues-api-v2', 'pnm-offline-catalog-v2',
]);

/** Per-account Cache Storage: a Course 2 unit saved for offline study (src/lib/academy/course2OfflinePack.mjs). */
export const ACCOUNT_CACHE_PREFIX = 'sp-academy-c2-account-v1:';
/** Its receipt in localStorage. */
export const ACCOUNT_RECEIPT_PREFIX = 'sp_academy_c2_unit_pack_v1:';

export const ACCOUNT_INDEXED_DBS = Object.freeze(['sp_cache']);

function storageOf(name) {
  try {
    return typeof window !== 'undefined' ? window[name] : null;
  } catch {
    return null; // storage blocked
  }
}
const read = (storage, key) => { try { return storage ? storage.getItem(key) : null; } catch { return null; } };
const write = (storage, key, value) => { try { if (storage) storage.setItem(key, value); return true; } catch { return false; } };
const drop = (storage, key) => { try { if (storage) storage.removeItem(key); } catch { /* blocked */ } };

const parkedName = (ownerId, key) => `${PARKED_PREFIX}${ownerId}:${key}`;

/** The signed-in user's id as the stored session states it, or null. */
export function sessionUserId(local = storageOf('localStorage')) {
  try {
    const id = JSON.parse(read(local, AUTH_STORAGE_KEY) || 'null')?.user?.id;
    return typeof id === 'string' && id ? id : null;
  } catch {
    return null;
  }
}

export function accountOwner(local = storageOf('localStorage')) {
  const owner = read(local, ACCOUNT_OWNER_KEY);
  return owner || null;
}

// Things that live in memory and must forget the account too (the request
// cache registers itself here, possibly before this module has loaded).
function resetters() {
  if (!globalThis.__spAccountResetters) globalThis.__spAccountResetters = new Set();
  return globalThis.__spAccountResetters;
}
export function onAccountStateCleared(fn) {
  if (typeof fn !== 'function') return () => {};
  resetters().add(fn);
  return () => resetters().delete(fn);
}

/**
 * The synchronous half: storage only. Safe to call from a click handler right
 * before a navigation. `ownerId` names whose data is being put away; when it
 * is not known the data is parked under 'unknown' rather than shown to the
 * next person.
 */
export function clearAccountStorage({
  ownerId,
  local = storageOf('localStorage'),
  session = storageOf('sessionStorage'),
} = {}) {
  const owner = ownerId || accountOwner(local) || sessionUserId(local) || 'unknown';
  for (const key of PARKED_KEYS) {
    const value = read(local, key);
    if (value !== null) {
      // If it cannot be parked (quota), it is still removed: the next person
      // must not see it.
      write(local, parkedName(owner, key), value);
      drop(local, key);
    }
    drop(session, key);
  }
  for (const key of REMOVED_KEYS) { drop(local, key); drop(session, key); }
  for (const key of REMOVED_SESSION_KEYS) drop(session, key);
  try {
    for (let i = (local?.length || 0) - 1; i >= 0; i--) {
      const key = local.key(i);
      if (key?.startsWith(ACCOUNT_RECEIPT_PREFIX)) drop(local, key);
    }
  } catch { /* storage blocked */ }
  drop(local, ACCOUNT_OWNER_KEY);
  write(local, ACCOUNT_CLEARED_MARK, String(Date.now()));
  for (const reset of resetters()) {
    try { reset(); } catch { /* one consumer must not stop the rest */ }
  }
  return owner;
}

/** The asynchronous half: Cache Storage, IndexedDB and realtime channels. */
export async function clearAccountCaches({
  cacheStorage = typeof caches !== 'undefined' ? caches : null,
  idb = typeof indexedDB !== 'undefined' ? indexedDB : null,
  supabase = null,
} = {}) {
  const work = [];
  if (cacheStorage?.delete) {
    for (const name of API_CACHE_NAMES) work.push(Promise.resolve().then(() => cacheStorage.delete(name)).catch(() => false));
    // Course 2 units saved for offline study hold that account's lessons.
    if (cacheStorage.keys) {
      work.push(Promise.resolve().then(() => cacheStorage.keys()).then((names) => Promise.all((names || [])
        .filter((name) => String(name).startsWith(ACCOUNT_CACHE_PREFIX))
        .map((name) => cacheStorage.delete(name)))).catch(() => false));
    }
  }
  if (idb?.deleteDatabase) {
    for (const name of ACCOUNT_INDEXED_DBS) {
      work.push(new Promise((resolve) => {
        try {
          const request = idb.deleteDatabase(name);
          request.onsuccess = request.onerror = request.onblocked = () => resolve(true);
        } catch {
          resolve(false);
        }
      }));
    }
  }
  if (supabase?.removeAllChannels) {
    // A signed-out browser must not keep the account's realtime channels open.
    work.push(Promise.resolve().then(() => supabase.removeAllChannels()).catch(() => false));
  }
  await Promise.all(work);
}

/** Everything, in order: storage first so nothing can be read while the rest runs. */
export async function clearAccountState(options = {}) {
  const owner = clearAccountStorage(options);
  await clearAccountCaches(options);
  return owner;
}

/** Hand a returning owner back what was parked for them. */
export function restoreParkedFor(userId, local = storageOf('localStorage')) {
  if (!userId) return;
  for (const key of PARKED_KEYS) {
    const parked = read(local, parkedName(userId, key));
    if (parked === null) continue;
    if (read(local, key) === null) write(local, key, parked);
    drop(local, parkedName(userId, key));
  }
}

/**
 * Make what is in storage agree with who is signed in. Returns true when the
 * previous account's state had to be cleared.
 *   - signed in as the stamped owner: nothing to do;
 *   - signed in as someone else: the stamped owner's state is put away;
 *   - signed in with no stamp: after a sign-out, whatever a signed-out visitor
 *     left is put away; on the first run after this shipped, what is there is
 *     the account's own and is kept;
 *   - not signed in but stamped: the sign-out happened somewhere this tab did
 *     not see (another tab, Club Arena, an expired session), so it is cleared.
 */
export function reconcileAccountOwner(userId, { local = storageOf('localStorage'), session = storageOf('sessionStorage') } = {}) {
  const stamped = accountOwner(local);
  if (!userId) {
    if (!stamped) return false;
    clearAccountStorage({ ownerId: stamped, local, session });
    return true;
  }
  if (stamped === userId) return false;
  let cleared = false;
  if (stamped) {
    clearAccountStorage({ ownerId: stamped, local, session });
    cleared = true;
  } else if (read(local, ACCOUNT_CLEARED_MARK) !== null) {
    clearAccountStorage({ ownerId: 'guest', local, session });
    cleared = true;
  }
  restoreParkedFor(userId, local);
  write(local, ACCOUNT_OWNER_KEY, userId);
  drop(local, ACCOUNT_CLEARED_MARK);
  return cleared;
}

let guardInstalled = false;
/**
 * Bind the above to the auth client, once per page. `supabase` is the browser
 * client. Runs on every sign-in, sign-out, token refresh and cross-tab change.
 */
export function installAccountStateGuard(supabase) {
  if (guardInstalled || typeof window === 'undefined' || !supabase?.auth?.onAuthStateChange) return () => {};
  guardInstalled = true;
  const settle = (event, session) => {
    const userId = session?.user?.id || null;
    if (event === 'SIGNED_OUT' || (!userId && event === 'INITIAL_SESSION')) {
      // Only an account this browser knew about has anything to put away. A
      // sign-out event with nobody stamped (a hygiene signOut() on the login
      // page, a visitor who never signed in) leaves a visitor's own data alone.
      if (accountOwner()) {
        clearAccountStorage({});
        void clearAccountCaches({ supabase });
      }
      return;
    }
    if (userId && reconcileAccountOwner(userId)) void clearAccountCaches({ supabase });
  };
  // Storage is settled before the listener is attached, so a mismatch found at
  // boot is cleared before any component reads it.
  if (reconcileAccountOwner(sessionUserId())) void clearAccountCaches({});
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    // Never call back into the auth client from inside its own callback.
    queueMicrotask(() => settle(event, session));
  });
  return () => { guardInstalled = false; data?.subscription?.unsubscribe?.(); };
}

// Published for the callers that cannot import this file statically.
globalThis.__spAccountState = {
  accountOwner, sessionUserId, clearAccountStorage, clearAccountCaches, clearAccountState, reconcileAccountOwner,
};
