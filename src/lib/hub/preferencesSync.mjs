// update_hub_preferences replaces the whole saved object. Every writer goes
// through here, so saving one choice can never erase another.
/** @type {Promise<any>} */
let queue = Promise.resolve();

/** One at a time, whether it reads or saves.
 * @template T @param {() => Promise<T>} run @returns {Promise<T>} */
function inTurn(run) {
  const task = queue.then(run, run);
  queue = task.catch(() => {});
  return task;
}

/** `patch` is the new values, or a function of what the account holds right now. */
export function saveHubPreferences(db, userId, patch) {
  if (!db || !userId) return Promise.resolve({ ok: false, error: null });
  const run = async () => {
    const { data, error } = await db.from('profiles').select('hub_preferences').eq('id', userId).maybeSingle();
    // Unknown current value: writing now could erase it, so keep the device copy.
    if (error) return { ok: false, error };
    const current = data?.hub_preferences;
    const kept = current && typeof current === 'object' && !Array.isArray(current) ? current : {};
    const next = { ...kept, ...(typeof patch === 'function' ? patch(kept) : patch) };
    const result = await db.rpc('update_hub_preferences', { p_user_id: userId, p_preferences: next });
    return result?.error ? { ok: false, error: result.error } : { ok: true, error: null, preferences: next };
  };
  // One at a time: two quick choices must not both start from the old value.
  return inTurn(run).catch(error => ({ ok: false, error }));
}

/** Waits for any save under way, so an answer is never older than this device's own save. */
export function readHubPreferences(db, userId) {
  if (!db || !userId) return Promise.resolve(null);
  return inTurn(async () => {
    const { data, error } = await db.from('profiles').select('hub_preferences').eq('id', userId).maybeSingle();
    return error ? null : data?.hub_preferences ?? {};
  });
}
