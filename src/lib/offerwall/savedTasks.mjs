/** Micro Tasks a player saved. They belong to the account, not to one browser. */

export const MAX_SAVED_TASKS = 200;
const TABLE = 'offerwall_saved_tasks';
const OFFER_KEY_RE = /^[a-z0-9][a-z0-9_-]{0,63}:[^\s:][^\s]{0,199}$/;

/** `<provider>:<offer id>` as the feed sends it, or '' when it is not one. */
export function savedOfferKey(raw) {
  const text = typeof raw === 'string' ? raw.trim() : '';
  const at = text.indexOf(':');
  if (at < 1) return '';
  const key = `${text.slice(0, at).toLowerCase()}${text.slice(at)}`;
  return OFFER_KEY_RE.test(key) ? key : '';
}

/** Newest first. Null when the list could not be read, which is not an empty list. */
export async function readSavedTasks(supabase, userId) {
  if (typeof supabase?.from !== 'function' || !userId) return null;
  try {
    const { data, error } = await supabase
      .from(TABLE)
      .select('offer_key')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(MAX_SAVED_TASKS);
    return !error && Array.isArray(data) ? data.map((row) => String(row.offer_key || '')).filter(Boolean) : null;
  } catch {
    return null;
  }
}

/** @returns {Promise<{ statusCode: number, body: object }>} */
export async function setTaskSaved(supabase, { userId, offerId, saved }) {
  const key = savedOfferKey(offerId);
  if (!userId || !key || typeof saved !== 'boolean') {
    return { statusCode: 400, body: { ok: false, error: 'Choose A Task To Save.' } };
  }
  const failed = { statusCode: 503, body: { ok: false, error: 'Could Not Save This Task Right Now. Please Try Again.' } };
  const before = await readSavedTasks(supabase, userId);
  if (before === null) return failed;
  if (before.includes(key) === saved) return { statusCode: 200, body: { ok: true, saved: before } };
  if (saved && before.length >= MAX_SAVED_TASKS) {
    return {
      statusCode: 409,
      body: { ok: false, error: `You Can Save Up To ${MAX_SAVED_TASKS} Tasks. Remove One First.`, saved: before },
    };
  }
  try {
    const { error } = saved
      ? await supabase.from(TABLE).upsert({ user_id: userId, offer_key: key }, { onConflict: 'user_id,offer_key', ignoreDuplicates: true })
      : await supabase.from(TABLE).delete().eq('user_id', userId).eq('offer_key', key);
    if (error) return failed;
  } catch {
    return failed;
  }
  return { statusCode: 200, body: { ok: true, saved: saved ? [key, ...before] : before.filter((item) => item !== key) } };
}
