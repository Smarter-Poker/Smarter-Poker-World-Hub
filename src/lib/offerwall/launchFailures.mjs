/**
 * A task is hidden for a failing partner only on real evidence.
 *
 * Until 2026-12-25 one 5xx, met by one player, hid a task from everybody, and no
 * later sync looked again. Now a failure is written down with the player who met
 * it. The task is hidden when MIN_PLAYERS different players failed, at least
 * MIN_SPAN_MS apart, with no launch that worked in between. A page that is gone
 * (404 or 410) is proof by itself. Either way the refresh looks at the link again
 * (recheckHiddenLinks in engine/sync.mjs) and the task returns when it answers.
 */
import { clearSharedFeedCaches, LAUNCH_FAILED_REASON, quarantineOffer } from './feedIntelligence.mjs';
import { rawOfferId } from './listedTerms.mjs';

export const MIN_PLAYERS = 3;
export const MIN_SPAN_MS = 60 * 60 * 1000;
export const REMEMBER_MS = 24 * 60 * 60 * 1000;

/** `failures` maps a player to the time of their first failure. */
export function addFailure(failures, { userId, now = Date.now() }) {
  const recent = Object.entries(failures && typeof failures === 'object' ? failures : {})
    .filter(([, at]) => now - Date.parse(at) < REMEMBER_MS);
  const next = Object.fromEntries(recent);
  next[userId] ||= new Date(now).toISOString();
  const times = Object.values(next).map(Date.parse);
  return { failures: next, hide: times.length >= MIN_PLAYERS && now - Math.min(...times) >= MIN_SPAN_MS };
}

const idOf = ({ provider, offerId }) => `${provider}:${rawOfferId(provider, offerId)}`;

/** Never throws: what could not be written down is simply not evidence. */
export async function noteLaunchFailed(supabase, { provider, offerId, userId }, { now = Date.now() } = {}) {
  try {
    const id = idOf({ provider, offerId });
    const { data, error } = await supabase.from('micro_task_offers').select('launch_failures').eq('id', id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return false;
    const { failures, hide } = addFailure(data.launch_failures, { userId, now });
    const saved = await supabase.from('micro_task_offers').update({ launch_failures: failures }).eq('id', id);
    if (saved.error) throw new Error(saved.error.message);
    if (!hide) return false;
    await quarantineOffer(supabase, { provider, offerId, reason: LAUNCH_FAILED_REASON, now: new Date(now) });
    clearSharedFeedCaches();
    return true;
  } catch (error) {
    console.error('[offerwall/launch] a failed launch was not written down', error?.message || error);
    return false;
  }
}

/** A launch that works ends the count. */
export async function noteLaunchWorked(supabase, { provider, offerId }) {
  try {
    const { error } = await supabase.from('micro_task_offers').update({ launch_failures: null })
      .eq('id', idOf({ provider, offerId })).not('launch_failures', 'is', null);
    if (error) throw new Error(error.message);
  } catch (error) {
    console.error('[offerwall/launch] old launch failures were not cleared', error?.message || error);
  }
}
