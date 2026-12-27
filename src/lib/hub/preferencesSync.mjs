// update_hub_preferences replaces the whole saved object. Every writer goes
// through here, so saving one choice can never erase another.
const LOCK = 'sp:hub-preferences';
// A tab the phone has put to sleep can hold the lock and never let go.
const PATIENCE_MS = 5000;
/** @type {Promise<any>} */
let queue = Promise.resolve();

/** One tab at a time where the browser can say so.
 * @template T @param {() => Promise<T>} run @returns {Promise<T>} */
async function acrossTabs(run) {
  const locks = globalThis.navigator?.locks;
  if (!locks) return run();
  const waiting = new AbortController();
  const timer = setTimeout(() => waiting.abort(), PATIENCE_MS);
  let started = false;
  const begin = () => { started = true; clearTimeout(timer); return run(); };
  try {
    return await locks.request(LOCK, { signal: waiting.signal }, begin);
  } catch (error) {
    if (started) throw error;
    return begin();
  }
}

/** One at a time, whether it reads or saves.
 * @template T @param {() => Promise<T>} run @returns {Promise<T>} */
function inTurn(run) {
  const task = queue.then(() => acrossTabs(run));
  queue = task.catch(() => {});
  return task;
}

/** `patch` is the new values, or a function of what the account holds right now.
 *  `saved` runs in the same turn, once the account has them.
 * @param {any} db @param {string | null | undefined} userId @param {any} patch @param {(next: any) => void} [saved] */
export function saveHubPreferences(db, userId, patch, saved) {
  if (!db || !userId) return Promise.resolve({ ok: false, error: null });
  const run = async () => {
    const { data, error } = await db.from('profiles').select('hub_preferences').eq('id', userId).maybeSingle();
    // Unknown current value: writing now could erase it, so keep the device copy.
    if (error) return { ok: false, error };
    const current = data?.hub_preferences;
    const kept = current && typeof current === 'object' && !Array.isArray(current) ? current : {};
    const next = { ...kept, ...(typeof patch === 'function' ? patch(kept) : patch) };
    const result = await db.rpc('update_hub_preferences', { p_user_id: userId, p_preferences: next });
    if (result?.error) return { ok: false, error: result.error };
    saved?.(next);
    return { ok: true, error: null, preferences: next };
  };
  // One at a time: two quick choices must not both start from the old value.
  return inTurn(run).catch(error => ({ ok: false, error }));
}

/** Waits for any save under way, so an answer is never older than this device's own save.
 *  `use` runs in the same turn, and only on a real answer.
 * @param {any} db @param {string | null | undefined} userId @param {(preferences: any) => any} [use] */
export function readHubPreferences(db, userId, use = preferences => preferences) {
  if (!db || !userId) return Promise.resolve(null);
  return inTurn(async () => {
    const { data, error } = await db.from('profiles').select('hub_preferences').eq('id', userId).maybeSingle();
    return error ? null : use(data?.hub_preferences ?? {});
  });
}
