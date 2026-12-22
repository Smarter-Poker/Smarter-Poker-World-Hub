// update_hub_preferences replaces the whole saved object. Every writer goes
// through here, so saving one choice can never erase another.
let queue = Promise.resolve();

export function saveHubPreferences(db, userId, patch) {
  if (!db || !userId) return Promise.resolve({ ok: false, error: null });
  const run = async () => {
    const { data, error } = await db.from('profiles').select('hub_preferences').eq('id', userId).maybeSingle();
    // Unknown current value: writing now could erase it, so keep the device copy.
    if (error) return { ok: false, error };
    const current = data?.hub_preferences;
    const next = { ...(current && typeof current === 'object' && !Array.isArray(current) ? current : {}), ...patch };
    const result = await db.rpc('update_hub_preferences', { p_user_id: userId, p_preferences: next });
    return result?.error ? { ok: false, error: result.error } : { ok: true, error: null, preferences: next };
  };
  // One at a time: two quick choices must not both start from the old value.
  const task = queue.then(run, run).catch(error => ({ ok: false, error }));
  queue = task;
  return task;
}

export async function readHubPreferences(db, userId) {
  if (!db || !userId) return null;
  const { data, error } = await db.from('profiles').select('hub_preferences').eq('id', userId).maybeSingle();
  return error ? null : data?.hub_preferences ?? {};
}
