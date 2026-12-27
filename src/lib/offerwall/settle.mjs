/**
 * Apply one verified offerwall event.
 *
 * The database function fn_offerwall_settle owns idempotency, optional daily
 * caps, out-of-pocket screen-out consolation caps, journal-before-balance
 * writes, and the ledger row. This module resolves missing screen-out
 * listedDiamonds metadata and forwards verified events to that function.
 */

import {
  DEFAULT_SCREENOUT_CONSOLATION_CAP,
  readDailyCap,
  readScreenoutConsolationCap,
  readShare,
} from './money.mjs';
import { HOLD_DAYS, HOLD_THRESHOLD_DIAMONDS } from './holdPolicy.mjs';
import { stableOfferwallUserId } from './providers.mjs';
import { fraudHoldForCredit } from './fraudGate.mjs';
import {
  offerIdFromPostback,
  readListedDiamonds,
  screenoutCredit,
} from './screenout.mjs';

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

function positiveDailyCap(cap) {
  if (cap === undefined || cap === null) return null;
  const num = Number(cap);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.floor(num);
}

/**
 * In-memory settlement used by tests. Production uses the SQL function, which
 * applies the same rules under a row lock.
 */
export function createMemoryLedger() {
  const rows = new Map();
  const balances = new Map();
  const daily = new Map();
  const dailyConsolation = new Map();
  const activity = [];
  const catalogOffers = new Map();

  function key(provider, transactionId, kind) {
    return `${provider}|${transactionId}|${kind}`;
  }

  function lookupListedDiamonds(userId, provider, offerId) {
    if (!provider || !offerId) return 0;
    for (let i = activity.length - 1; i >= 0; i -= 1) {
      const row = activity[i];
      const uid = row.userId || row.user_id;
      const oid = row.offerId || row.offer_id;
      const listed = Number(row.listedDiamonds ?? row.listed_diamonds ?? 0);
      if (uid === userId && row.provider === provider && oid === offerId && listed > 0) {
        return Math.floor(listed);
      }
    }
    const cat = catalogOffers.get(`${provider}:${offerId}`);
    const catPayout = Number(cat?.payoutDiamonds ?? cat?.payout_diamonds ?? cat ?? 0);
    if (Number.isFinite(catPayout) && catPayout > 0) return Math.floor(catPayout);
    return 0;
  }

  return {
    rows,
    balances,
    activity,
    catalogOffers,
    recordStart(entry) {
      const userId = stableOfferwallUserId(entry.userId || entry.user_id);
      const listed = Math.max(0, Math.floor(Number(
        entry.listedDiamonds ?? entry.listed_diamonds ?? entry.payoutDiamonds ?? entry.diamonds ?? 0,
      ) || 0));
      activity.push({
        userId,
        user_id: userId,
        provider: entry.provider,
        offerId: entry.offerId || entry.offer_id,
        offer_id: entry.offerId || entry.offer_id,
        event: entry.event === 'click' ? 'click' : 'start',
        listedDiamonds: listed || null,
        listed_diamonds: listed || null,
        category: entry.category || null,
        claimed_minutes: entry.claimedMinutes ?? entry.claimed_minutes ?? null,
        title: entry.title || null,
        repeatable: Boolean(entry.repeatable),
      });
    },
    async settle(event) {
      const userId = stableOfferwallUserId(event.userId);
      if (!userId || !event.knownUsers?.has(userId)) {
        return { ok: false, status: 'unknown_user', diamonds: 0 };
      }
      if (event.kind === 'pending' || event.test) {
        const id = key(event.provider, event.transactionId, event.test ? 'test' : event.kind || 'note');
        const duplicate = rows.has(id);
        if (!duplicate) {
          rows.set(id, { ...event, userId, status: event.test ? 'test' : event.kind, diamonds: 0 });
        }
        return { ok: true, status: event.test ? 'test' : event.kind, diamonds: 0, duplicate };
      }
      if (event.kind === 'screenout') {
        const id = key(event.provider, event.transactionId, 'screenout');
        if (rows.has(id)) {
          return { ok: true, status: 'duplicate', diamonds: 0, duplicate: true };
        }
        const dayKey = `${userId}|${event.day}`;
        const used = daily.get(dayKey) || 0;
        const cap = positiveDailyCap(event.dailyCap);
        const room = cap === null ? null : Math.max(0, cap - used);

        const explicitConsolationCap = event.consolationDailyCap ?? event.raw?.consolationDailyCap;
        const consolationCap = explicitConsolationCap !== undefined && explicitConsolationCap !== null
          ? Math.max(0, Math.floor(Number(explicitConsolationCap) || 0))
          : (cap !== null ? cap : DEFAULT_SCREENOUT_CONSOLATION_CAP);
        const consolationUsed = dailyConsolation.get(dayKey) || 0;
        const consolationRoom = Math.max(0, consolationCap - consolationUsed);

        const offerId = event.offerId
          || offerIdFromPostback(event.provider, event.raw?.query, event.raw?.body)
          || event.transactionId;
        let listedDiamonds = Math.max(0, Math.floor(Number(event.listedDiamonds) || 0))
          || readListedDiamonds({ ...(event.raw?.query || {}), ...(event.raw?.body || {}) }, event.share);
        if (listedDiamonds <= 0) {
          listedDiamonds = lookupListedDiamonds(userId, event.provider, offerId);
        }

        const providerPaid = Math.max(0, event.diamonds || 0) > 0 || Math.max(0, event.payoutUsd || 0) > 0;
        const award = screenoutCredit({
          listedDiamonds,
          providerDiamonds: event.diamonds,
          providerPaid,
          dailyRoom: room,
          consolationRoom,
        });
        const awardedProvider = Math.min(award.providerDiamonds, award.diamonds);
        const awardedConsolation = Math.max(0, award.diamonds - awardedProvider);

        if (award.diamonds > 0) daily.set(dayKey, used + award.diamonds);
        if (awardedConsolation > 0) dailyConsolation.set(dayKey, consolationUsed + awardedConsolation);
        balances.set(userId, (balances.get(userId) || 0) + award.diamonds);
        rows.set(id, {
          ...event,
          userId,
          status: 'screened_out',
          diamonds: award.diamonds,
          consolation: awardedConsolation,
          providerDiamonds: awardedProvider,
        });
        activity.push({
          userId,
          provider: event.provider,
          offerId,
          transactionId: event.transactionId,
          event: 'screened_out',
          diamonds: award.diamonds,
          listed_diamonds: listedDiamonds || null,
        });
        return {
          ok: true,
          status: 'screened_out',
          diamonds: award.diamonds,
          consolation: awardedConsolation,
          provider_diamonds: awardedProvider,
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
        const cap = positiveDailyCap(event.dailyCap);
        const want = Math.max(0, Math.trunc(Number(event.diamonds) || 0));
        const diamonds = cap === null ? want : Math.min(want, Math.max(0, cap - used));
        if (diamonds <= 0) {
          const status = want <= 0 ? 'below_one_diamond' : 'daily_cap';
          rows.set(id, { ...event, userId, status, diamonds: 0 });
          return { ok: true, status, diamonds: 0 };
        }
        daily.set(dayKey, used + diamonds);
        if (event.fraudHold || (diamonds >= HOLD_THRESHOLD_DIAMONDS && !event.startedBeforeHolds)) {
          const releaseAt = new Date(new Date(event.day || Date.now()).getTime() + HOLD_DAYS * 86_400_000).toISOString();
          rows.set(id, { ...event, userId, status: 'held', diamonds, releaseAt, fraudHold: Boolean(event.fraudHold) });
          return { ok: true, status: 'held', diamonds, release_at: releaseAt };
        }
        balances.set(userId, (balances.get(userId) || 0) + diamonds);
        rows.set(id, { ...event, userId, status: 'credited', diamonds });
        return { ok: true, status: 'credited', diamonds };
      }
      if (event.kind === 'reversal') {
        const credit = rows.get(key(event.provider, event.referenceId || event.transactionId, 'credit'));
        if (!credit || !['credited', 'held'].includes(credit.status)) {
          rows.set(id, { ...event, userId, status: 'reversal_without_credit', diamonds: 0 });
          return { ok: true, status: 'reversal_without_credit', diamonds: 0 };
        }
        const want = credit.status === 'held' ? 0 : Math.abs(credit.diamonds);
        const have = balances.get(userId) || 0;
        const debited = Math.min(want, have);
        balances.set(userId, have - debited);
        credit.status = 'reversed';
        rows.set(id, { ...event, userId, status: 'reversed', diamonds: 0 - debited, unrecovered: want - debited });
        return { ok: true, status: 'reversed', diamonds: 0 - debited, unrecovered: want - debited };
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

export async function lookupListedDiamondsFallback(supabase, { userId, provider, offerId }) {
  if (!supabase || typeof supabase.from !== 'function' || !provider || !offerId) return 0;
  // The catalog first: it is what the feed listed. A player's own activity row
  // only answers for an offer the catalog does not hold.
  try {
    const { data: offerRow } = await supabase
      .from('micro_task_offers')
      .select('payout_diamonds')
      .eq('provider', provider)
      .eq('offer_id', offerId)
      .gt('payout_diamonds', 0)
      .limit(1)
      .maybeSingle();
    if (Number(offerRow?.payout_diamonds) > 0) {
      return Math.trunc(Number(offerRow.payout_diamonds));
    }
  } catch { /* SQL fn_offerwall_settle performs the same lookup atomically */ }
  if (userId) {
    try {
      const { data: actRow } = await supabase
        .from('offerwall_user_activity')
        .select('listed_diamonds')
        .eq('user_id', userId)
        .eq('provider', provider)
        .eq('offer_id', offerId)
        .gt('listed_diamonds', 0)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (Number(actRow?.listed_diamonds) > 0) {
        return Math.trunc(Number(actRow.listed_diamonds));
      }
    } catch { /* SQL fn_offerwall_settle performs the same lookup atomically */ }
  }
  return 0;
}

// MyLead can approve a conversion after it rejected it.
const APPROVES_AFTER_REJECTING = new Set(['mylead']);

/**
 * Why a message may not pay, or ''. The ledger keeps one row per transaction AND
 * kind, and partners do not sign the kind, so a paid task sent again as a
 * screen-out was a second payment. A reversal can also arrive before its credit.
 */
async function alreadyDecided(supabase, event) {
  if (event.test || !['credit', 'screenout'].includes(event.kind)) return '';
  const { data, error } = await supabase
    .from('offerwall_ledger')
    .select('kind, status')
    .eq('provider', event.provider)
    .eq('transaction_id', String(event.transactionId))
    .limit(10);
  if (error) throw new Error(`earlier rows unread: ${error.message}`);
  const rows = data || [];
  if (rows.some((row) => row.kind === (event.kind === 'credit' ? 'screenout' : 'credit'))) return 'duplicate';
  if (event.kind === 'credit' && !APPROVES_AFTER_REJECTING.has(event.provider)
    && rows.some((row) => row.status === 'reversal_without_credit')) return 'already_reversed';
  return '';
}

/**
 * Torox sends a reversal as a new postback with a different `id` from the
 * credit it takes back (Torox publisher guide, "Reversal Postbacks"). The
 * ledger finds the credit by transaction id, so the reversal is pointed at the
 * credit for the same player and offer (`oid`) that is still credited or held.
 * When the reversed amount matches one of them, that one is chosen; otherwise
 * the newest. A reversal whose own id is a credit is left alone.
 */
export async function resolveToroxReversalReference(supabase, event) {
  if (event?.provider !== 'torox' || event?.kind !== 'reversal') return event;
  const userId = stableOfferwallUserId(event.userId);
  const reversalId = String(event.transactionId || '');
  const oid = String(event.raw?.query?.oid ?? event.raw?.body?.oid ?? event.offerId ?? '').trim();
  if (!userId || !reversalId || !oid) return event;

  const { data, error } = await supabase
    .from('offerwall_ledger')
    .select('transaction_id, status, diamonds, raw_payload, created_at')
    .eq('provider', 'torox')
    .eq('user_id', userId)
    .eq('kind', 'credit')
    .limit(500);
  if (error) throw new Error(`torox credits unread: ${error.message}`);
  const credits = data || [];
  if (credits.some((row) => String(row.transaction_id) === reversalId)) return event;

  const oidOf = (row) => String(
    row?.raw_payload?.query?.oid ?? row?.raw_payload?.body?.oid ?? row?.raw_payload?.offerId ?? '',
  ).trim();
  const open = credits
    .filter((row) => ['credited', 'held'].includes(row.status) && oidOf(row) === oid)
    .sort((a, b) => (Date.parse(b.created_at || '') || 0) - (Date.parse(a.created_at || '') || 0));
  if (!open.length) return event;
  const want = Math.abs(Math.trunc(Number(event.diamonds) || 0));
  const match = (want > 0 && open.find((row) => Math.abs(Math.trunc(Number(row.diamonds) || 0)) === want)) || open[0];
  return { ...event, referenceId: String(match.transaction_id) };
}

export async function settleWithDatabase(supabase, event, env = process.env) {
  const userId = stableOfferwallUserId(event.userId);
  if (!userId) return { ok: false, status: 'unknown_user', diamonds: 0 };

  try {
    event = await resolveToroxReversalReference(supabase, event);
  } catch (error) {
    // The partner is asked to send it again, and the stored message waits.
    return { ok: false, status: 'db_error', error: error.message, diamonds: 0 };
  }

  let decided;
  try {
    decided = await alreadyDecided(supabase, event);
  } catch (error) {
    // The partner is asked to send it again, and the stored message waits.
    return { ok: false, status: 'db_error', error: error.message, diamonds: 0 };
  }
  if (decided) return { ok: true, status: decided, diamonds: 0, duplicate: true };

  const share = readShare(env, event.provider || '');
  const offerId = event.offerId
    || offerIdFromPostback(event.provider || '', event.raw?.query, event.raw?.body)
    || '';
  let listedDiamonds = Math.max(0, Math.trunc(Number(event.listedDiamonds) || 0))
    || readListedDiamonds({
      ...((event.raw && event.raw.query) || {}),
      ...((event.raw && event.raw.body) || {}),
    }, share);

  if (!event.test && event.kind === 'screenout' && listedDiamonds <= 0 && offerId) {
    listedDiamonds = await lookupListedDiamondsFallback(supabase, {
      userId,
      provider: event.provider,
      offerId,
    });
  }

  const fraud = event.kind === 'credit' || event.kind === 'screenout'
    ? await fraudHoldForCredit(supabase, { ...event, userId, offerId }, env)
    : { hold: false, reasons: [] };
  const fraudFlags = [...new Set([...(event.fraudFlags || []), ...(fraud.hold ? fraud.reasons : [])])];

  const { data, error } = await supabase.rpc('fn_offerwall_settle', {
    p_provider: event.provider,
    p_transaction_id: event.transactionId,
    p_reference_id: event.referenceId || event.transactionId,
    p_user_id: userId,
    p_kind: event.test ? 'test' : event.kind,
    p_diamonds: Math.trunc(event.diamonds || 0),
    p_payout_usd: event.payoutUsd || 0,
    p_daily_cap: readDailyCap(env),
    p_fraud_flags: fraudFlags,
    p_raw: {
      ...(event.raw || {}),
      ...(offerId ? { offerId } : {}),
      listedDiamonds,
      consolationDailyCap: readScreenoutConsolationCap(env),
      ...(fraud.hold ? { fraudHold: 'true', fraudReasons: fraud.reasons } : {}),
    },
  });
  if (error) return { ok: false, status: 'db_error', error: error.message, diamonds: 0 };
  return data || { ok: false, status: 'db_error', diamonds: 0 };
}
