/**
 * Apply one verified offerwall event.
 *
 * The database function fn_offerwall_settle owns idempotency, the daily cap,
 * the balance write, and the ledger row. This module only decides whether the
 * event is allowed to reach that function.
 */

import { readDailyCap, readShare } from './money.mjs';
import { stableOfferwallUserId } from './providers.mjs';
import { readListedDiamonds, screenoutCredit } from './screenout.mjs';

export function publicRequestUrl(req) {
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'smarter.poker';
  const proto = req.headers['x-forwarded-proto'] || 'https';
  return `${proto}://${host}${req.url}`;
}

export async function readRawBody(req) {
  if (typeof req.body === 'string') return req.body;
  if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

export function normalizeQuery(query) {
  const out = {};
  for (const [key, value] of Object.entries(query || {})) {
    out[key] = Array.isArray(value) ? value[0] : value;
  }
  return out;
}

/**
 * In-memory settlement used by tests. Production uses the SQL function, which
 * applies the same rules under a row lock.
 */
export function createMemoryLedger() {
  const rows = new Map();
  const balances = new Map();
  const daily = new Map();
  const activity = [];

  function key(provider, transactionId, kind) {
    return `${provider}|${transactionId}|${kind}`;
  }

  return {
    rows,
    balances,
    activity,
    async settle(event) {
      const userId = stableOfferwallUserId(event.userId);
      if (!userId || !event.knownUsers?.has(userId)) {
        return { ok: false, status: 'unknown_user', diamonds: 0 };
      }
      if (event.kind === 'pending' || event.test) {
        const id = key(event.provider, event.transactionId, event.test ? 'test' : event.kind || 'note');
        if (!rows.has(id)) {
          rows.set(id, { ...event, userId, status: event.test ? 'test' : event.kind, diamonds: 0 });
        }
        return { ok: true, status: event.test ? 'test' : event.kind, diamonds: 0, duplicate: rows.has(id) };
      }
      if (event.kind === 'screenout') {
        const id = key(event.provider, event.transactionId, 'screenout');
        if (rows.has(id)) {
          return { ok: true, status: 'duplicate', diamonds: 0, duplicate: true };
        }
        const dayKey = `${userId}|${event.day}`;
        const used = daily.get(dayKey) || 0;
        const cap = event.dailyCap;
        const room = cap === undefined || cap === null ? null : Math.max(0, cap - used);
        const listedDiamonds = event.listedDiamonds ?? readListedDiamonds(event.raw?.query || event.raw?.body || {}, event.share);
        const providerPaid = Math.max(0, event.diamonds || 0) > 0 || Math.max(0, event.payoutUsd || 0) > 0;
        const award = screenoutCredit({
          listedDiamonds,
          providerDiamonds: event.diamonds,
          providerPaid,
          dailyRoom: room,
        });
        if (award.diamonds > 0) daily.set(dayKey, used + award.diamonds);
        balances.set(userId, (balances.get(userId) || 0) + award.diamonds);
        rows.set(id, {
          ...event,
          userId,
          status: 'screened_out',
          diamonds: award.diamonds,
          consolation: award.consolation,
          providerDiamonds: award.providerDiamonds,
        });
        activity.push({
          userId,
          provider: event.provider,
          transactionId: event.transactionId,
          event: 'screened_out',
          diamonds: award.diamonds,
        });
        return {
          ok: true,
          status: 'screened_out',
          diamonds: award.diamonds,
          consolation: award.consolation,
          provider_diamonds: award.providerDiamonds,
        };
      }
      const id = key(event.provider, event.transactionId, event.kind);
      if (rows.has(id)) {
        return { ok: true, status: 'duplicate', diamonds: 0, duplicate: true };
      }
      if (event.kind === 'credit') {
        const reversed = rows.get(key(event.provider, event.referenceId || event.transactionId, 'reversal'));
        if (reversed) return { ok: true, status: 'already_reversed', diamonds: 0 };
        const dayKey = `${userId}|${event.day}`;
        const used = daily.get(dayKey) || 0;
        const cap = event.dailyCap;
        const room = Math.max(0, cap - used);
        const diamonds = Math.min(Math.max(0, event.diamonds), room);
        if (diamonds <= 0) {
          rows.set(id, { ...event, userId, status: 'daily_cap', diamonds: 0 });
          return { ok: true, status: 'daily_cap', diamonds: 0 };
        }
        balances.set(userId, (balances.get(userId) || 0) + diamonds);
        daily.set(dayKey, used + diamonds);
        rows.set(id, { ...event, userId, status: 'credited', diamonds });
        return { ok: true, status: 'credited', diamonds };
      }
      if (event.kind === 'reversal') {
        const credit = rows.get(key(event.provider, event.referenceId || event.transactionId, 'credit'));
        if (!credit || credit.status !== 'credited') {
          rows.set(id, { ...event, userId, status: 'reversal_without_credit', diamonds: 0 });
          return { ok: true, status: 'reversal_without_credit', diamonds: 0 };
        }
        const want = Math.abs(credit.diamonds);
        const have = balances.get(userId) || 0;
        const debited = Math.min(want, have);
        balances.set(userId, have - debited);
        credit.status = 'reversed';
        rows.set(id, { ...event, userId, status: 'reversed', diamonds: -debited, unrecovered: want - debited });
        return { ok: true, status: 'reversed', diamonds: -debited, unrecovered: want - debited };
      }
      return { ok: false, status: 'ignored', diamonds: 0 };
    },
  };
}

export function rapidoreachPostbackStatus(result) {
  const status = result?.status;
  if (!result || status === 'db_error') return 500;
  if (result.ok === false || status === 'unknown_user' || status === 'invalid' || status === 'invalid_kind') return 422;
  return 200;
}

export async function settleWithDatabase(supabase, event, env = process.env) {
  const userId = stableOfferwallUserId(event.userId);
  if (!userId) return { ok: false, status: 'unknown_user', diamonds: 0 };
  const { data, error } = await supabase.rpc('fn_offerwall_settle', {
    p_provider: event.provider,
    p_transaction_id: event.transactionId,
    p_reference_id: event.referenceId || event.transactionId,
    p_user_id: userId,
    p_kind: event.test ? 'test' : event.kind,
    p_diamonds: Math.trunc(event.diamonds || 0),
    p_payout_usd: event.payoutUsd || 0,
    p_daily_cap: readDailyCap(env),
    p_fraud_flags: event.fraudFlags || [],
    p_raw: {
      ...(event.raw || {}),
      listedDiamonds: event.listedDiamonds || readListedDiamonds({
        ...((event.raw && event.raw.query) || {}),
        ...((event.raw && event.raw.body) || {}),
      }, readShare(env, event.provider || '')),
    },
  });
  if (error) return { ok: false, status: 'db_error', error: error.message, diamonds: 0 };
  return data || { ok: false, status: 'db_error', diamonds: 0 };
}
