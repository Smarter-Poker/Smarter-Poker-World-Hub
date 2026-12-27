/**
 * Evaluate, record and enforce Micro Tasks fraud decisions.
 *
 * Every decision is written to abuse_logs with a hashed IP and device id.
 * A start that cannot be checked is allowed and recorded as check_unavailable,
 * so a lookup failure never silently drops a legitimate player. A verified
 * partner credit is never discarded: high-risk credits are held for review.
 */
import { decideMicroTaskFraud, FRAUD_ACTION, PLAYER_BLOCK_MESSAGE } from './fraudPolicy.mjs';
import { collectRequestSignals, lookupIpReputation } from './fraudSignals.mjs';
import { stableOfferwallUserId } from './providers.mjs';

const LOG = '[offerwall/fraud]';

async function countStartsLastHour(supabase, userId) {
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from('offerwall_user_activity')
    .select('id')
    .eq('user_id', userId)
    .eq('event', 'start')
    .gte('created_at', since)
    .limit(START_SCAN);
  if (error) throw error;
  return Array.isArray(data) ? data.length : 0;
}

const START_SCAN = 40;
const CREDIT_SCAN = 40;
const DEVICE_SCAN = 50;

async function countCreditsLastDay(supabase, userId) {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from('offerwall_ledger')
    .select('id')
    .eq('user_id', userId)
    .eq('kind', 'credit')
    .gte('created_at', since)
    .limit(CREDIT_SCAN);
  if (error) throw error;
  return Array.isArray(data) ? data.length : 0;
}

async function countDeviceAccounts(supabase, deviceHash, userId) {
  if (!deviceHash) return 0;
  const { data, error } = await supabase
    .from('abuse_logs')
    .select('user_id')
    .eq('action', FRAUD_ACTION.MICRO_TASK)
    .eq('fingerprint', deviceHash)
    .limit(DEVICE_SCAN);
  if (error) throw error;
  const accounts = new Set((data || []).map((row) => row.user_id).filter(Boolean));
  if (userId) accounts.add(userId);
  return accounts.size;
}

async function countLinkedAccounts(supabase, userId) {
  if (typeof supabase?.rpc !== 'function') return 0;
  const linked = await supabase.rpc('fn_ca_promo_linked_accounts', { p_user_id: userId });
  if (linked.error) throw linked.error;
  return [...new Set((linked.data || []).map(String))].filter((id) => id && id !== userId).length;
}

export async function readLatestFraudDecision(supabase, userId) {
  const { data, error } = await supabase
    .from('abuse_logs')
    .select('details, created_at, fingerprint')
    .eq('user_id', userId)
    .eq('action', FRAUD_ACTION.MICRO_TASK)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data?.details && typeof data.details === 'object' ? data.details : null;
}

export async function recordFraudDecision(supabase, {
  userId,
  decision,
  signals,
  stage,
  provider = '',
  offerId = '',
}) {
  const row = {
    user_id: userId,
    action: FRAUD_ACTION.MICRO_TASK,
    severity: decision.action === 'allow' ? 'info' : decision.action === 'hold_credit' ? 'warning' : 'high',
    fingerprint: signals.deviceHash || null,
    ip_address: signals.ipHash || null,
    resolved: decision.action === 'allow',
    details: {
      stage,
      action: decision.action,
      reasons: decision.reasons,
      holdCredit: decision.holdCredit === true,
      provider,
      offerId,
      country: signals.country || '',
      ipClass: signals.ipClass || '',
      userAgentFamily: String(signals.userAgent || '').slice(0, 80),
    },
  };
  const { error } = await supabase.from('abuse_logs').insert(row);
  if (error) console.error(LOG, 'decision was not recorded', error.message);
  return !error;
}

export async function evaluateMicroTaskFraud(supabase, {
  userId,
  req,
  stage = 'start',
  provider = '',
  offerId = '',
  partnerFraudFlags = [],
  env = process.env,
  lookup,
  fetchImpl,
} = {}) {
  const uid = stableOfferwallUserId(userId);
  const signals = collectRequestSignals(req || {}, env);
  if (!uid) {
    return {
      action: 'allow',
      reasons: ['unknown_user'],
      holdCredit: false,
      signals,
      unavailable: true,
    };
  }

  try {
    const [ipReputation, startsLastHour, creditsLastDay, deviceAccountCount, linkedAccountCount, priorDecision] = await Promise.all([
      lookupIpReputation(signals.ip, { lookup, env, fetchImpl }),
      stage === 'credit' ? Promise.resolve(0) : countStartsLastHour(supabase, uid),
      countCreditsLastDay(supabase, uid),
      countDeviceAccounts(supabase, signals.deviceHash, uid),
      countLinkedAccounts(supabase, uid),
      stage === 'credit' ? readLatestFraudDecision(supabase, uid) : Promise.resolve(null),
    ]);
    signals.ipClass = ipReputation?.mobile ? 'mobile' : (ipReputation?.proxy || ipReputation?.hosting ? 'anonymized' : (ipReputation?.status || 'unknown'));
    const decision = decideMicroTaskFraud({
      stage,
      userAgent: signals.userAgent,
      clientSignals: signals.clientSignals,
      ipReputation: ipReputation?.status === 'unavailable' || ipReputation?.status === 'skipped' ? null : ipReputation,
      deviceAccountCount,
      linkedAccountCount,
      startsLastHour,
      creditsLastDay,
      partnerFraudFlags,
      priorDecision,
    });
    await recordFraudDecision(supabase, { userId: uid, decision, signals, stage, provider, offerId });
    return { ...decision, signals, unavailable: false };
  } catch (error) {
    console.error(LOG, 'check unavailable', error?.message || error);
    const decision = {
      action: stage === 'credit' ? 'allow' : 'allow',
      reasons: ['check_unavailable'],
      holdCredit: false,
    };
    await recordFraudDecision(supabase, { userId: uid, decision, signals, stage, provider, offerId }).catch(() => {});
    return { ...decision, signals, unavailable: true };
  }
}

export function startBlockedResponse(decision) {
  return {
    ok: false,
    code: 'micro_task_fraud_blocked',
    error: PLAYER_BLOCK_MESSAGE,
    reasons: decision?.reasons || [],
  };
}

export async function fraudHoldForCredit(supabase, event, env = process.env) {
  const userId = stableOfferwallUserId(event?.userId);
  if (!userId || event?.test) return { hold: false, reasons: [] };
  const flags = Array.isArray(event?.fraudFlags) ? event.fraudFlags : [];
  try {
    const prior = await readLatestFraudDecision(supabase, userId);
    const creditsLastDay = await countCreditsLastDay(supabase, userId);
    // Linked-account identity is checked when a task is opened, never again at
    // settlement: a partner payout is never refused here.
    const decision = decideMicroTaskFraud({
      stage: 'credit',
      partnerFraudFlags: flags,
      creditsLastDay,
      priorDecision: prior,
    });
    if (decision.holdCredit) {
      await recordFraudDecision(supabase, {
        userId,
        decision,
        signals: { deviceHash: '', ipHash: '', country: '', userAgent: '', ipClass: 'postback' },
        stage: 'credit',
        provider: event.provider || '',
        offerId: event.offerId || '',
      });
    }
    return { hold: decision.holdCredit === true, reasons: decision.reasons, envUsed: Boolean(env) };
  } catch (error) {
    console.error(LOG, 'credit check unavailable', error?.message || error);
    return { hold: false, reasons: ['check_unavailable'] };
  }
}
