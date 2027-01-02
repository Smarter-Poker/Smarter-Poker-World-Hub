/**
 * "Send To My Phone" for one Micro Task: a push to the player's own devices that
 * opens the task there. No text message is ever sent.
 *
 * `sent: false` with the link means no phone of theirs gets pushes (or they have
 * switched pushes off), and the page shows the link as a QR code instead.
 */
import { cleanMicroTaskTitle } from './ratings.mjs';
import { savedOfferKey } from './savedTasks.mjs';
import { PARTNER_KILLED, loadPartnerKillState, partnerIsKilled } from './partnerKillSwitch.mjs';

export const TO_PHONE_TYPE = 'micro_task_to_phone';
export const TO_PHONE_PER_HOUR = 10;
const PHONE_BROWSER_RE = /iphone|ipad|ipod|android/i;

/** Opens one task on the Club Arena Promotions page. */
export function microTaskLink(offerKey) {
  return `/hub/club-arena/promotions?view=micro&task=${encodeURIComponent(offerKey)}`;
}

const PARTNER_PRIZE_RE = /[$\u20ac\u00a3]\s*\d|\bgift\s*-?cards?\b|\bvouchers?\b|\bcash\s?app\b|\bapple\s(?:cash|pay)\b|\bpaypal\b|\bvenmo\b|\bsweep(?:s|stakes?)\b|\bwin\s(?:an?|up\sto|free|cash|prizes?)\b|\bfree\s(?:samples?|cash|money|gifts?)\b|\bclaim\s(?:your|an?)\b|\b(?:rewarded|earn|real)\s(?:real\s)?(?:cash|money)\b/i;

/** Words that read as a prize from the partner. We cannot prove one, so nothing we send or record for a player repeats it. */
export function namesPartnerPrize(text) {
  return PARTNER_PRIZE_RE.test(String(text || ''));
}

/** A task's name in the player's own list, where "Paid" beside a partner's prize would read as the prize. */
export function historyTitle(title) {
  return namesPartnerPrize(title) ? 'Micro Task' : cleanMicroTaskTitle(title);
}

/** What a player reads as the task's name in a notice, without partner dashes or a partner's prize. */
export function taskWords(title) {
  if (namesPartnerPrize(title)) return 'Your Micro Task';
  return cleanMicroTaskTitle(title).replace(/\s*[\u2013\u2014]\s*/g, ' - ').slice(0, 80);
}

async function platformNotify(supabase, args) {
  const { notify } = await import('../notify.js');
  return notify(supabase, args);
}

async function hasPhone(supabase, userId) {
  const { data, error } = await supabase
    .from('push_subscriptions')
    .select('transport, platform, user_agent')
    .eq('user_id', userId)
    .eq('is_active', true)
    .limit(50);
  if (error) throw new Error(error.message);
  return (data || []).some((row) => row.transport === 'fcm' || ['ios', 'android'].includes(row.platform) || PHONE_BROWSER_RE.test(row.user_agent || ''));
}

/**
 * @param {{ maySend?: () => Promise<boolean> }} options asked just before a push;
 *   when it answers false it has already answered the request
 * @returns {Promise<{ statusCode: number, body: object } | null>} null after maySend said no
 */
export async function sendTaskToPhone(supabase, { userId, offerId }, { maySend = async () => true, notify = platformNotify } = {}) {
  const key = savedOfferKey(offerId);
  if (!userId || !key) return { statusCode: 400, body: { ok: false, sent: false, error: 'Choose A Task To Send.' } };
  const provider = key.slice(0, key.indexOf(':'));
  const killState = await loadPartnerKillState(supabase);
  if (partnerIsKilled(provider, killState)) {
    return { statusCode: 403, body: { ok: false, sent: false, ...PARTNER_KILLED } };
  }
  const link = microTaskLink(key);
  const answer = (sent) => ({ statusCode: 200, body: { ok: true, sent, link } });
  try {
    if (!(await hasPhone(supabase, userId))) return answer(false);
    if (!(await maySend())) return null;
    // The words come from our own list, never from the request.
    const { data } = await supabase.from('micro_task_offers').select('title').eq('id', key).maybeSingle();
    const result = await notify(supabase, {
      userId,
      type: TO_PHONE_TYPE,
      title: 'Your Micro Task Is Ready',
      body: data?.title ? `Tap To Open ${taskWords(data.title)}.` : 'Tap To Open It On This Phone.',
      url: link,
      tag: `micro-task:${key}`.slice(0, 200),
      data: { source: 'micro_tasks', kind: 'to_phone', offer_key: key },
    });
    return answer(result?.push?.sent === true);
  } catch (error) {
    console.error('[offerwall/send-to-phone] not sent', error?.message || error);
    return answer(false);
  }
}
