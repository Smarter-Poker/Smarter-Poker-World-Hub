/**
 * Every verified partner message is stored before it is settled.
 *
 * On 2026-12-22 the database refused a real reward six times. The partner gave
 * up, and the message existed nowhere else, so the player could not be paid. A
 * stored message outlives the partner's retries: the next time that player's
 * feed loads, or another message for that player arrives, the live path settles
 * it through the same idempotent fn_offerwall_settle. Nothing runs on a clock.
 *
 * If the inbox cannot be written the message is still settled.
 */
import { getMicroTaskProvider } from './engine/registry.mjs';
import { surveyStartFor } from './surveyMatch.mjs';
import { activityDiamonds, activityEventFromSettle, offerIdFromPostback, recordOfferwallActivity } from './activity.mjs';
import { catalogOfferIdFor } from './listedTerms.mjs';
import { notifyTaskPaid } from './paidNotice.mjs';
import { stableOfferwallUserId } from './providers.mjs';
import { settleWithDatabase } from './settle.mjs';
import { reportHeldConversion, reportSettlement, reportStreakBonusFailure } from './settlementAlert.mjs';
import { payStreakBonuses } from './streakBonus.mjs';
import { payFeaturedDayBonus } from './featuredOfferOfTheDay.mjs';

const TABLE = 'offerwall_postback_inbox';
const BATCH = 20;

const messageOf = (error) => String(error?.message || error || 'unknown').slice(0, 300);

function thisMessage(query, { provider, transactionId, kind }) {
  return query.eq('provider', provider).eq('transaction_id', transactionId).eq('kind', kind);
}

// A player could read a payment's row. AdMantum, Offery and Offerwall.GG sign only
// part of what they send, so a stored signature could be sent again with the rest changed.
const PROOF = /^(?:hash|secure_?hash|sig|signature|secret|secret_?key|token|api_?(?:token|key))$/i;
function withoutProof(value) {
  if (Array.isArray(value)) return value.map(withoutProof);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => !PROOF.test(key)).map(([key, item]) => [key, withoutProof(item)]));
}

/** Store one verified message. A repeat of it changes nothing. Returns whether it is stored. */
export async function storeMessage(supabase, event) {
  // What proved the sender is not needed to settle the message.
  const { ipAllowlist: _ipAllowlist, verified: _verified, ...payload } = event;
  try {
    const { error } = await supabase.from(TABLE).upsert({
      provider: event.provider,
      transaction_id: String(event.transactionId),
      kind: event.kind,
      user_id: stableOfferwallUserId(event.userId) || null,
      event: payload,
    }, { onConflict: 'provider,transaction_id,kind', ignoreDuplicates: true });
    if (!error) return true;
    console.error('[offerwall] partner message not stored', event.provider, event.transactionId, messageOf(error));
  } catch (error) {
    console.error('[offerwall] partner message not stored', event.provider, event.transactionId, messageOf(error));
  }
  return false;
}

async function closeMessage(supabase, event, result) {
  try {
    const settled = result.status !== 'db_error';
    let change = { settled_at: new Date().toISOString(), outcome: result.status, last_error: null };
    if (!settled) {
      const { data } = await thisMessage(supabase.from(TABLE).select('attempts'), event).maybeSingle();
      change = { attempts: (Number(data?.attempts) || 0) + 1, last_error: messageOf(result.error) };
    }
    const { error } = await thisMessage(supabase.from(TABLE).update(change), event).is('settled_at', null);
    if (error) throw error;
  } catch (error) {
    // The message stays unsettled, and settling it again changes nothing.
    console.error('[offerwall] partner message not marked', event.provider, event.transactionId, messageOf(error));
  }
}

/** The name a player knows the task by: the catalog's, else the partner's, else ''. */
export async function taskTitle(supabase, { provider, offerId, fallback = '' }) {
  try {
    const { data } = await supabase.from('micro_task_offers').select('title').eq('id', `${provider}:${offerId}`).maybeSingle();
    return String(data?.title || fallback || '');
  } catch {
    return String(fallback || '');
  }
}

/** A notice that cannot be sent never undoes or delays a payment. */
export async function tellPlayerPaid(supabase, paid, notify = notifyTaskPaid) {
  try {
    await notify(supabase, paid);
  } catch (error) {
    console.error('[offerwall] paid notice not sent', messageOf(error));
  }
}

const LIVE = {
  settle: settleWithDatabase,
  report: reportSettlement,
  reportHeld: reportHeldConversion,
  reportStreakFailure: reportStreakBonusFailure,
  record: recordOfferwallActivity,
  payStreak: payStreakBonuses,
  payFeatured: payFeaturedDayBonus,
  notify: notifyTaskPaid,
};

/**
 * Settle one message and do everything that follows from it. The postback route
 * and settleUnfinishedFor both come through here, so a message settled late has
 * the same results as one settled at once.
 */
export async function settlePartnerMessage(supabase, message, env = process.env, { stored = false, refusal = '', deps = {} } = {}) {
  const act = { ...LIVE, ...deps };
  const query = message.raw?.query || {};
  const body = message.raw?.body || null;
  let event = message;
  // Offerwall.GG calls back with the ad network's offer id. Everything stored
  // here uses the id the catalog and the player's start use.
  if (event.provider === 'offerwallgg' && event.offerId) {
    event = { ...event, offerId: await catalogOfferIdFor(supabase, { provider: event.provider, offerId: event.offerId }) };
  }
  // RapidoReach and CPX do not say which survey they are paying for.
  if (getMicroTaskProvider(event.provider)?.perPlayer && !event.offerId && offerIdFromPostback(event.provider, query, body) === 'wall'
    && (event.kind === 'credit' || event.kind === 'screenout')) {
    const offerId = await surveyStartFor(supabase, { ...event, userId: stableOfferwallUserId(event.userId) });
    if (offerId) event = { ...event, offerId };
  }

  let result;
  try {
    result = refusal
      ? { ok: false, status: 'db_error', error: refusal, diamonds: 0 }
      : await act.settle(supabase, event, env);
  } catch (error) {
    result = { ok: false, status: 'db_error', error: messageOf(error), diamonds: 0 };
  }
  await act.report(event, result, { stored });
  if (event.held && result.ok && !result.duplicate) await act.reportHeld(event);
  if (result.status === 'db_error') {
    if (stored) await closeMessage(supabase, event, result);
    return result;
  }

  const userId = stableOfferwallUserId(event.userId);
  const offerId = (event.provider === 'offerwallgg' && event.offerId)
    || offerIdFromPostback(event.provider, query, body, event.offerId || event.transactionId);
  const partnerTitle = query.offer_name || query.of_name || query.campaign_name || '';
  const activityEvent = activityEventFromSettle(event, result);
  if (activityEvent && userId) {
    await act.record(supabase, {
      userId,
      provider: event.provider,
      offerId,
      event: activityEvent,
      transactionId: event.transactionId,
      diamonds: activityDiamonds(event, result),
      title: partnerTitle,
    });
  }

  // A repeat of a paid conversion is checked too, so an award that failed is
  // paid the next time the partner calls.
  if (event.kind === 'credit' && userId && ['credited', 'held', 'duplicate'].includes(result.status)) {
    try {
      await act.payStreak(supabase, { userId });
    } catch (error) {
      await act.reportStreakFailure({ provider: event.provider, transactionId: event.transactionId, userId }, error);
    }
    try {
      const offerKey = `${String(event.provider || '').toLowerCase()}:${event.offerId || ''}`;
      await act.payFeatured(supabase, { userId, offerKey });
    } catch (error) {
      console.error('[offerwall] featured day bonus not paid', error?.message || error);
    }
  }
  if (event.kind === 'credit' && result.status === 'credited') {
    const title = await taskTitle(supabase, { provider: event.provider, offerId, fallback: partnerTitle });
    await tellPlayerPaid(supabase, {
      userId, title, diamonds: result.diamonds, provider: event.provider, transactionId: event.transactionId,
    }, act.notify);
  }
  if (stored) await closeMessage(supabase, event, result);
  return result;
}

/**
 * Settle what is stored and unsettled for one player, oldest first. Never
 * throws. `waiting` names each provider with a credit that is still unsettled:
 * a reversal from that provider must not be settled before it, or the credit
 * would be paid after it was taken back.
 */
export async function settleUnfinishedFor(supabase, userId, env = process.env, { except = null, deps = {} } = {}) {
  const answer = { ok: true, settled: 0, waiting: [] };
  const uid = stableOfferwallUserId(userId);
  if (!uid) return answer;
  try {
    const { data, error } = await supabase
      .from(TABLE)
      .select('provider, transaction_id, kind, event')
      .eq('user_id', uid)
      .is('settled_at', null)
      .order('received_at', { ascending: true })
      .limit(BATCH);
    if (error) throw error;
    for (const row of data || []) {
      if (except && row.provider === except.provider && row.kind === except.kind
        && row.transaction_id === String(except.transactionId)) continue;
      if (row.kind === 'reversal' && answer.waiting.includes(row.provider)) continue;
      const result = await settlePartnerMessage(supabase, row.event, env, { stored: true, deps });
      if (result.status !== 'db_error') answer.settled += 1;
      else if (row.kind === 'credit' && !answer.waiting.includes(row.provider)) answer.waiting.push(row.provider);
    }
  } catch (error) {
    console.error('[offerwall] stored partner messages could not be settled', messageOf(error));
    answer.ok = false;
  }
  return answer;
}

/**
 * The postback route's one call: store the message, finish what is older for
 * that player, then settle this one.
 */
export async function receivePartnerMessage(supabase, received, env = process.env, { deps = {} } = {}) {
  const event = { ...received, raw: withoutProof(received.raw) };
  if (event.test) return settlePartnerMessage(supabase, event, env, { deps });
  const stored = await storeMessage(supabase, event);
  const earlier = await settleUnfinishedFor(supabase, event.userId, env, { except: event, deps });
  const refusal = event.kind === 'reversal' && earlier.waiting.includes(event.provider)
    ? 'a credit from this partner for this player is still unsettled'
    : '';
  return settlePartnerMessage(supabase, event, env, { stored, refusal, deps });
}
