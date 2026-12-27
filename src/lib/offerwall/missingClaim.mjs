/**
 * 1-tap Missing Diamonds claim logic for `POST /api/offerwall/missing-claim`.
 * Pure ESM module so both Next.js API routes and `node --test` suites can import it directly.
 */
import { stableOfferwallUserId } from './providers.mjs';
import {
  MISSING_CLAIM_QUARANTINE_THRESHOLD,
  UNPAID_CLAIMS_REASON,
  clearSharedFeedCaches,
  parseClickReceipt,
  quarantineOffer,
} from './feedIntelligence.mjs';
import { openMissingCreditTicket } from './missingCreditTicket.mjs';

export const MISSING_CLAIM_MIN_AGE_MS = 24 * 60 * 60 * 1000;

function cleanOfferId(provider, rawOfferId) {
  const raw = String(rawOfferId || '').trim();
  if (!raw) return '';
  return provider && raw.startsWith(`${provider}:`)
    ? raw.slice(provider.length + 1).trim()
    : raw;
}

/**
 * Hide an offer once enough different players say it did not pay and it has
 * never paid anyone. A read that fails hides nothing.
 */
export async function quarantineUnpaidOffer(supabase, { provider, offerId }) {
  const { data, error } = await supabase
    .from('offerwall_user_activity')
    .select('user_id, event, diamonds')
    .eq('provider', provider)
    .in('offer_id', [offerId, `${provider}:${offerId}`]) // in-list: bounded 2-item raw and prefixed offer_id lookup
    .in('event', ['missing_claim', 'credit', 'completion', 'payout'])
    .limit(1000);
  if (error || !Array.isArray(data)) return false;
  // An operator closing a claim without paying writes a payout of 0.
  const claims = data.filter((row) => row.event !== 'payout' || Number(row.diamonds) > 0);
  if (claims.some((row) => row.event !== 'missing_claim')) return false;
  if (new Set(claims.map((row) => row.user_id)).size < MISSING_CLAIM_QUARANTINE_THRESHOLD) return false;
  const quarantined = await quarantineOffer(supabase, { provider, offerId, reason: UNPAID_CLAIMS_REASON });
  if (quarantined.ok) clearSharedFeedCaches();
  return quarantined.ok;
}

async function ticketForClaim(supabase, args) {
  const opened = await openMissingCreditTicket(supabase, args);
  if (!opened?.ok) {
    return {
      ticket: null,
      ticketStatus: null,
      ticketStatusWords: null,
      ticketError: opened?.error || 'Your Missing Credit Ticket Could Not Be Opened Right Now. Please Try Again.',
    };
  }
  return {
    ticket: opened.ticket,
    ticketId: opened.ticketId,
    ticketStatus: opened.ticketStatus,
    ticketStatusWords: opened.ticketStatusWords,
    routedTo: opened.routedTo || 'owner',
  };
}

export async function submitMissingDiamondsClaim(supabase, {
  userId,
  provider,
  offerId,
  title = '',
  category = '',
  now = Date.now(),
  env = process.env,
  fetchImpl = fetch,
} = {}) {
  const uid = stableOfferwallUserId(userId);
  const prov = String(provider || '').trim().toLowerCase();
  const oid = cleanOfferId(prov, offerId);
  if (!uid || !prov || !oid) {
    return { statusCode: 400, body: { ok: false, error: 'Missing Provider Or Offer ID', code: 'invalid_input' } };
  }

  const { data: rows, error: readErr } = await supabase
    .from('offerwall_user_activity')
    .select('offer_id, event, transaction_id, diamonds, title, category, repeatable, created_at')
    .eq('user_id', uid)
    .eq('provider', prov)
    .in('offer_id', [oid, `${prov}:${oid}`]) // in-list: bounded 2-item raw and prefixed offer_id lookup
    .order('created_at', { ascending: true });

  if (readErr) {
    return { statusCode: 500, body: { ok: false, error: 'Could Not Read Offer Activity', code: 'read_failed' } };
  }

  const activity = Array.isArray(rows) ? rows : [];
  const alreadyCredited = activity.some((row) => (
    row?.event === 'credit'
    || row?.event === 'completion'
    || row?.event === 'payout'
    || row?.event === 'screened_out'
  ));
  if (alreadyCredited) {
    return {
      statusCode: 409,
      body: { ok: false, error: 'This Offer Has Already Been Credited.', code: 'already_credited' },
    };
  }

  const existingClaim = activity.find((row) => row?.event === 'missing_claim');
  if (existingClaim) {
    const ticket = await ticketForClaim(supabase, {
      userId: uid,
      provider: prov,
      offerId: oid,
      title: title || existingClaim.title || '',
      activity,
      claimedAt: existingClaim.created_at,
      env,
      fetchImpl,
    });
    return {
      statusCode: 200,
      body: { ok: true, duplicate: true, status: 'claim_submitted', ...ticket },
    };
  }

  const startRow = activity.find((row) => row?.event === 'start' || row?.event === 'click');
  if (!startRow) {
    return {
      statusCode: 400,
      body: {
        ok: false,
        error: 'Offer Must Be Started Before Submitting A Missing Diamonds Claim.',
        code: 'not_started',
      },
    };
  }

  const startedMs = Date.parse(startRow.created_at);
  const ageMs = Number.isFinite(startedMs) ? now - startedMs : 0;
  if (ageMs < MISSING_CLAIM_MIN_AGE_MS) {
    const hoursRemaining = Math.max(1, Math.ceil((MISSING_CLAIM_MIN_AGE_MS - ageMs) / 3_600_000));
    return {
      statusCode: 400,
      body: {
        ok: false,
        error: `Partner Confirmations Can Take Up To 24 Hours. You Can Submit A Claim In ${hoursRemaining} Hours.`,
        code: 'too_early',
        hoursRemaining,
      },
    };
  }

  const receiptRow = [...activity].reverse().find((row) => parseClickReceipt(row));
  const receipt = receiptRow ? parseClickReceipt({ ...receiptRow, provider: prov, offer_id: oid }) : null;
  const claimTxId = `missing_claim:${uid}:${prov}:${oid}`;
  const insertRow = {
    user_id: uid,
    provider: prov,
    offer_id: oid,
    event: 'missing_claim',
    transaction_id: claimTxId,
    // What the server recorded when the task was started, never the request.
    diamonds: activity.reduce((most, row) => (
      row?.event === 'start' || row?.event === 'click' ? Math.max(most, Math.floor(Number(row.diamonds) || 0)) : most
    ), 0),
    title: String(title || startRow.title || '').trim().slice(0, 200) || null,
    category: String(category || startRow.category || '').trim().slice(0, 60) || null,
    repeatable: Boolean(startRow.repeatable),
  };

  const { error: insertErr } = await supabase
    .from('offerwall_user_activity')
    .insert(insertRow);

  if (insertErr) {
    if (String(insertErr.code || '') === '23505' || /duplicate key/i.test(String(insertErr.message || ''))) {
      const ticket = await ticketForClaim(supabase, {
        userId: uid,
        provider: prov,
        offerId: oid,
        title: title || startRow.title || '',
        activity,
        env,
        fetchImpl,
      });
      return { statusCode: 200, body: { ok: true, duplicate: true, status: 'claim_submitted', ...ticket } };
    }
    return {
      statusCode: 500,
      body: { ok: false, error: 'Could Not Record Missing Diamonds Claim.', code: 'write_failed' },
    };
  }

  // The claim is already recorded, so a failed check never fails the claim.
  await quarantineUnpaidOffer(supabase, { provider: prov, offerId: oid }).catch((error) => {
    console.warn('[offerwall] claim quarantine check failed', prov, oid, error?.message || error);
  });

  const ticket = await ticketForClaim(supabase, {
    userId: uid,
    provider: prov,
    offerId: oid,
    title: title || startRow.title || '',
    activity: [...activity, insertRow],
    claimedAt: new Date(now).toISOString(),
    env,
    fetchImpl,
  });

  return {
    statusCode: 200,
    body: {
      ok: true,
      duplicate: false,
      status: 'claim_submitted',
      provider: prov,
      offerId: oid,
      receipt,
      ...ticket,
    },
  };
}
