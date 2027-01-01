import {
  STRIPE_VIP_AUTHORITY,
  classifyStripeSubscriptionForVip,
} from './vipPurchaseGuards.mjs';

export const NON_INCOMPLETE_BLOCKING_VIP_STATUSES = Object.freeze([
  'active',
  'trialing',
  'past_due',
  'unpaid',
  'paused',
]);

const IN_FLIGHT_PAYMENT_INTENT_STATUSES = new Set([
  'processing',
  'requires_capture',
  'succeeded',
]);

function stripeId(value) {
  if (typeof value === 'string') return value.trim() || null;
  if (value && typeof value.id === 'string') return value.id.trim() || null;
  return null;
}

function isMissingStripeResource(error) {
  return (
    error?.code === 'resource_missing' ||
    error?.raw?.code === 'resource_missing' ||
    (error?.type === 'StripeInvalidRequestError' && Number(error?.statusCode) === 404)
  );
}

/**
 * Extract subscription IDs and checkout_request_ids owned by currently open,
 * unpaid Stripe Checkout Sessions so an in-progress 60-minute Checkout Session
 * is never mistaken for an orphaned incomplete subscription.
 */
export function extractOpenSessionIdentities(openSessionsInput, { userId = null } = {}) {
  const list = Array.isArray(openSessionsInput)
    ? openSessionsInput
    : Array.isArray(openSessionsInput?.data)
      ? openSessionsInput.data
      : [];
  const openSessionSubscriptionIds = new Set();
  const openSessionRequestIds = new Set();

  for (const session of list) {
    if (!session || session.status !== 'open' || session.payment_status === 'paid') {
      continue;
    }
    const subId = stripeId(session.subscription);
    if (subId) openSessionSubscriptionIds.add(subId);

    const meta = session.metadata || {};
    const requestId =
      typeof meta.checkout_request_id === 'string' ? meta.checkout_request_id.trim() : '';
    if (
      requestId &&
      (session.mode === 'subscription' || meta.type === 'subscription') &&
      (!userId || !meta.user_id || meta.user_id === userId)
    ) {
      openSessionRequestIds.add(requestId);
    }
  }

  return { openSessionSubscriptionIds, openSessionRequestIds };
}

/**
 * Cancel an orphaned, unpaid, non-processing `incomplete` VIP subscription at
 * Stripe idempotently. Treats `resource_missing` as succeeded only when a
 * fresh retrieval confirms terminal (`canceled` / `incomplete_expired`) or 404.
 */
export async function cancelOrphanedIncompleteVipSubscription(stripe, subscriptionId) {
  const subId = stripeId(subscriptionId);
  if (!subId || typeof stripe?.subscriptions?.cancel !== 'function') {
    throw new Error('Stripe subscription cancel client is unavailable');
  }
  try {
    const canceled = await stripe.subscriptions.cancel(
      subId,
      { invoice_now: false, prorate: false },
      { idempotencyKey: `commerce:vip-incomplete-cleanup:${subId}` }
    );
    return canceled;
  } catch (error) {
    if (!isMissingStripeResource(error)) throw error;
    if (typeof stripe?.subscriptions?.retrieve === 'function') {
      try {
        const current = await stripe.subscriptions.retrieve(subId);
        if (
          current &&
          !['canceled', 'incomplete_expired'].includes(String(current.status || ''))
        ) {
          throw error;
        }
        return current;
      } catch (retrieveErr) {
        if (isMissingStripeResource(retrieveErr)) return { id: subId, status: 'canceled' };
        throw retrieveErr;
      }
    }
    return { id: subId, status: 'canceled' };
  }
}

/**
 * Inspect a Stripe Subscription in `status === 'incomplete'` to distinguish:
 *  - `'block'`: initial invoice is already paid OR PaymentIntent is in flight
 *    (`processing` / `requires_capture` / `succeeded`, e.g. ACH bank debit).
 *  - `'open_session'`: initial invoice is unpaid/non-processing AND an open
 *    Checkout Session still owns this subscription — defer to open-session
 *    resume rather than rejecting with `ACTIVE_SUBSCRIPTION_EXISTS` or
 *    canceling the live Checkout Session's backing subscription.
 *  - `'cancel'`: initial invoice is unpaid/non-processing AND no open Checkout
 *    Session owns it — auto-cancels the orphaned subscription at Stripe (when
 *    `autoCancel !== false`) so the player is not locked out for 23 hours.
 *  - `'unknown'`: invoice or payment_intent could not be verified — caller
 *    MUST fail closed with retryable `503 VIP_ELIGIBILITY_UNAVAILABLE`.
 */
export async function inspectIncompleteVipSubscription({
  stripe,
  subscription,
  openSessionSubscriptionIds = null,
  openSessionRequestIds = null,
  autoCancel = true,
} = {}) {
  if (!subscription || subscription.status !== 'incomplete') {
    return { action: 'block', reason: 'not_incomplete' };
  }

  const subscriptionId = stripeId(subscription);
  if (!subscriptionId) {
    return { action: 'unknown', reason: 'missing_subscription_id' };
  }

  const subRequestId =
    typeof subscription?.metadata?.checkout_request_id === 'string'
      ? subscription.metadata.checkout_request_id.trim()
      : '';
  const ownedByOpenSession = Boolean(
    openSessionSubscriptionIds?.has?.(subscriptionId) ||
      (subRequestId && openSessionRequestIds?.has?.(subRequestId))
  );

  let invoice =
    subscription.latest_invoice && typeof subscription.latest_invoice === 'object'
      ? subscription.latest_invoice
      : null;
  const invoiceId = stripeId(subscription.latest_invoice);

  if (!invoice && invoiceId) {
    if (typeof stripe?.invoices?.retrieve !== 'function') {
      return { action: 'unknown', reason: 'invoice_retrieve_unavailable' };
    }
    try {
      invoice = await stripe.invoices.retrieve(invoiceId, { expand: ['payment_intent'] });
    } catch (error) {
      return { action: 'unknown', reason: 'invoice_retrieve_failed', error };
    }
  }

  if (!invoice) {
    if (ownedByOpenSession) {
      return { action: 'open_session', reason: 'missing_invoice_on_open_session' };
    }
    return { action: 'unknown', reason: 'missing_invoice' };
  }

  if (invoice.paid === true || invoice.status === 'paid') {
    return { action: 'block', reason: 'invoice_paid', invoice };
  }

  let paymentIntent =
    invoice.payment_intent && typeof invoice.payment_intent === 'object'
      ? invoice.payment_intent
      : null;

  if (!paymentIntent && typeof invoice.payment_intent === 'string' && invoice.payment_intent.trim()) {
    const paymentIntentId = invoice.payment_intent.trim();
    if (typeof stripe?.invoices?.retrieve === 'function' && (invoiceId || stripeId(invoice))) {
      try {
        const expanded = await stripe.invoices.retrieve(invoiceId || stripeId(invoice), {
          expand: ['payment_intent'],
        });
        if (!expanded) {
          return { action: 'unknown', reason: 'invoice_expand_empty' };
        }
        invoice = expanded;
        if (invoice.paid === true || invoice.status === 'paid') {
          return { action: 'block', reason: 'invoice_paid', invoice };
        }
        paymentIntent =
          invoice.payment_intent && typeof invoice.payment_intent === 'object'
            ? invoice.payment_intent
            : null;
      } catch (error) {
        return { action: 'unknown', reason: 'invoice_expand_failed', error };
      }
    } else if (typeof stripe?.paymentIntents?.retrieve === 'function') {
      try {
        paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);
      } catch (error) {
        return { action: 'unknown', reason: 'payment_intent_retrieve_failed', error };
      }
    }

    if (!paymentIntent) {
      return { action: 'unknown', reason: 'payment_intent_unverified' };
    }
  }

  const piStatus = typeof paymentIntent?.status === 'string' ? paymentIntent.status.trim() : '';
  if (piStatus && IN_FLIGHT_PAYMENT_INTENT_STATUSES.has(piStatus)) {
    return { action: 'block', reason: `payment_intent_${piStatus}`, invoice, paymentIntent };
  }

  if (ownedByOpenSession) {
    return { action: 'open_session', reason: 'checkout_session_open', invoice, paymentIntent };
  }

  if (autoCancel) {
    try {
      await cancelOrphanedIncompleteVipSubscription(stripe, subscriptionId);
    } catch (error) {
      return { action: 'unknown', reason: 'cancel_failed', error };
    }
  }

  return {
    action: 'cancel',
    canceled: Boolean(autoCancel),
    subscriptionId,
    reason: 'orphaned_unpaid_incomplete',
    invoice,
    paymentIntent,
  };
}

async function deleteExpiredClaimRow(supabase, userId, requestId) {
  const { data, error } = await supabase
    .from('vip_subscription_checkout_claims')
    .delete()
    .eq('user_id', userId)
    .eq('request_id', requestId)
    .in('state', ['open', 'initializing'])
    .select('request_id');
  if (error) return false;
  return Array.isArray(data) ? data.length > 0 : true;
}

/**
 * Verify or re-establish the `vip_subscription_checkout_claims` mutex row for
 * an already-open, unpaid, same-intent Stripe Checkout Session without
 * overwriting the session's original `checkout_request_id` (which webhook
 * admission validates on payment).
 */
export async function ensureSameIntentOpenSessionClaim({
  supabase,
  userId,
  sessionRequestId,
  intentHash,
  sessionId,
  sessionUrl,
  leaseSeconds,
  claimExpiresAt,
  existingClaim,
} = {}) {
  if (!supabase || !userId || !intentHash || !sessionId || !sessionUrl) return false;
  if (existingClaim?.state === 'admitting') return false;

  if (
    existingClaim &&
    existingClaim.state === 'open' &&
    existingClaim.session_id === sessionId &&
    existingClaim.intent_hash === intentHash &&
    (!sessionRequestId || existingClaim.request_id === sessionRequestId)
  ) {
    return true;
  }

  if (
    !sessionRequestId ||
    (existingClaim &&
      (existingClaim.request_id !== sessionRequestId ||
        existingClaim.intent_hash !== intentHash ||
        existingClaim.state !== 'initializing'))
  ) {
    return false;
  }

  const claimRpc = ['claim', 'vip', 'subscription', 'checkout'].join('_');
  const completeRpc = ['complete', 'vip', 'subscription', 'checkout'].join('_');
  const { data: reboundClaim, error: reboundErr } = await supabase.rpc(claimRpc, {
    p_user_id: userId,
    p_request_id: sessionRequestId,
    p_intent_hash: intentHash,
    p_lease_seconds: leaseSeconds,
  });
  if (reboundErr) return false;
  if (reboundClaim?.claimed || reboundClaim?.state === 'initializing') {
    const { data: completed, error: completeErr } = await supabase.rpc(completeRpc, {
      p_user_id: userId,
      p_request_id: sessionRequestId,
      p_session_id: sessionId,
      p_session_url: sessionUrl,
      p_expires_at: claimExpiresAt,
    });
    return !completeErr && completed === true;
  }
  return reboundClaim?.state === 'open' && reboundClaim?.session_id === sessionId;
}

/**
 * Sweep expired non-admitting rows from `vip_subscription_checkout_claims` and
 * auto-cancel any orphaned, unpaid, non-processing `incomplete` VIP
 * subscriptions left behind by declined card attempts on expired Checkout
 * Sessions. Never touches `state = 'admitting'` or claims backed by a
 * still-open or paid Checkout Session.
 */
export async function sweepExpiredVipClaimsAndIncompleteSubscriptions({
  stripe = null,
  supabase,
  limit = 15,
  now = new Date(),
  knownVipPriceIds = [],
} = {}) {
  const summary = {
    scanned: 0,
    deletedClaims: 0,
    canceledSubscriptions: 0,
    skipped: 0,
  };
  if (!supabase || typeof supabase.from !== 'function') return summary;

  const boundedLimit = Math.max(1, Math.min(50, Math.trunc(Number(limit) || 15)));
  const nowIso = (now instanceof Date ? now : new Date(now)).toISOString();

  const { data: expiredClaims, error: claimsError } = await supabase
    .from('vip_subscription_checkout_claims')
    .select('user_id, request_id, state, session_id, expires_at')
    .in('state', ['open', 'initializing'])
    .lt('expires_at', nowIso)
    .order('expires_at', { ascending: true })
    .limit(boundedLimit);

  if (claimsError || !Array.isArray(expiredClaims) || expiredClaims.length === 0) {
    return summary;
  }

  summary.scanned = expiredClaims.length;
  const userIds = [...new Set(expiredClaims.map((row) => row?.user_id).filter(Boolean))];
  const { data: profiles, error: profilesError } = userIds.length
    ? await supabase
        .from('profiles')
        .select('id, stripe_customer_id')
        .in('id', userIds.slice(0, boundedLimit))
    : { data: [], error: null };

  if (profilesError) {
    summary.skipped = expiredClaims.length;
    return summary;
  }

  const customerByUserId = new Map(
    (Array.isArray(profiles) ? profiles : []).map((row) => [
      row?.id,
      typeof row?.stripe_customer_id === 'string' && row.stripe_customer_id.trim()
        ? row.stripe_customer_id.trim()
        : null,
    ])
  );

  for (const claimRow of expiredClaims) {
    if (!claimRow?.user_id || !claimRow?.request_id) {
      summary.skipped += 1;
      continue;
    }
    if (!['open', 'initializing'].includes(String(claimRow.state || ''))) {
      summary.skipped += 1;
      continue;
    }

    const customerId = customerByUserId.get(claimRow.user_id) || null;
    const sessionId = stripeId(claimRow.session_id);

    if (!customerId && !sessionId) {
      const deleted = await deleteExpiredClaimRow(supabase, claimRow.user_id, claimRow.request_id);
      if (deleted) summary.deletedClaims += 1;
      else summary.skipped += 1;
      continue;
    }

    if (!stripe) {
      summary.skipped += 1;
      continue;
    }

    try {
      let openSessionsList = [];
      let allIncompleteSafe = true;

      if (customerId) {
        const [openSessionsRes, incompleteSubsRes] = await Promise.all([
          stripe.checkout.sessions.list({ customer: customerId, status: 'open', limit: 100 }),
          stripe.subscriptions.list({ customer: customerId, status: 'incomplete', limit: 100 }),
        ]);

        if (openSessionsRes?.has_more || incompleteSubsRes?.has_more) {
          summary.skipped += 1;
          continue;
        }

        openSessionsList = Array.isArray(openSessionsRes?.data) ? openSessionsRes.data : [];
        const { openSessionSubscriptionIds, openSessionRequestIds } = extractOpenSessionIdentities(
          openSessionsList,
          { userId: claimRow.user_id }
        );

        const incompleteSubs = Array.isArray(incompleteSubsRes?.data)
          ? incompleteSubsRes.data
          : [];
        for (const sub of incompleteSubs) {
          const authority = classifyStripeSubscriptionForVip(sub, { knownVipPriceIds });
          if (authority === STRIPE_VIP_AUTHORITY.COMMANDER) continue;
          if (authority !== STRIPE_VIP_AUTHORITY.VIP) {
            allIncompleteSafe = false;
            continue;
          }
          const outcome = await inspectIncompleteVipSubscription({
            stripe,
            subscription: sub,
            openSessionSubscriptionIds,
            openSessionRequestIds,
            autoCancel: true,
          });
          if (outcome.action === 'cancel') {
            summary.canceledSubscriptions += 1;
          } else if (outcome.action === 'unknown') {
            allIncompleteSafe = false;
          }
        }
      }

      if (!allIncompleteSafe) {
        summary.skipped += 1;
        continue;
      }

      if (sessionId) {
        if (openSessionsList.some((s) => s?.id === sessionId && s?.status === 'open')) {
          summary.skipped += 1;
          continue;
        }
        let claimedSession = null;
        try {
          claimedSession = await stripe.checkout.sessions.retrieve(sessionId);
        } catch (sessionErr) {
          if (!isMissingStripeResource(sessionErr)) {
            summary.skipped += 1;
            continue;
          }
        }
        if (
          claimedSession &&
          (claimedSession.status === 'open' ||
            claimedSession.payment_status === 'paid' ||
            claimedSession.status === 'complete')
        ) {
          summary.skipped += 1;
          continue;
        }
        const sessionSubId = stripeId(claimedSession?.subscription);
        if (sessionSubId && !customerId && typeof stripe?.subscriptions?.retrieve === 'function') {
          try {
            const sub = await stripe.subscriptions.retrieve(sessionSubId);
            if (sub?.status === 'incomplete') {
              const outcome = await inspectIncompleteVipSubscription({
                stripe,
                subscription: sub,
                openSessionSubscriptionIds: new Set(),
                autoCancel: true,
              });
              if (outcome.action === 'cancel') {
                summary.canceledSubscriptions += 1;
              } else if (outcome.action === 'unknown') {
                summary.skipped += 1;
                continue;
              }
            }
          } catch (subErr) {
            if (!isMissingStripeResource(subErr)) {
              summary.skipped += 1;
              continue;
            }
          }
        }
      }

      const deleted = await deleteExpiredClaimRow(supabase, claimRow.user_id, claimRow.request_id);
      if (deleted) summary.deletedClaims += 1;
      else summary.skipped += 1;
    } catch (_err) {
      summary.skipped += 1;
    }
  }

  return summary;
}

/**
 * Opportunistic single-user self-heal when a signed-in user loads VIP status:
 * checks if THIS user has an expired non-admitting claim (or an incomplete
 * subscription row) and cleans up any orphaned unpaid incomplete Stripe
 * subscription + expired claim immediately.
 */
export async function healUserExpiredVipClaimAndIncompleteSubscriptions({
  stripe,
  supabase,
  userId,
  stripeCustomerId,
  hasLocalIncompleteRow = false,
  now = new Date(),
  knownVipPriceIds = [],
} = {}) {
  if (!stripe || !supabase || !userId || !stripeCustomerId) {
    return { healed: false, deletedClaim: false, canceledSubscriptions: 0 };
  }

  const nowIso = (now instanceof Date ? now : new Date(now)).toISOString();
  const { data: expiredClaim, error: claimErr } = await supabase
    .from('vip_subscription_checkout_claims')
    .select('user_id, request_id, state, session_id, expires_at')
    .eq('user_id', userId)
    .in('state', ['open', 'initializing'])
    .lt('expires_at', nowIso)
    .maybeSingle();

  if (claimErr || (!expiredClaim && !hasLocalIncompleteRow)) {
    return { healed: false, deletedClaim: false, canceledSubscriptions: 0 };
  }

  const [openSessionsRes, incompleteSubsRes] = await Promise.all([
    stripe.checkout.sessions.list({ customer: stripeCustomerId, status: 'open', limit: 100 }),
    stripe.subscriptions.list({ customer: stripeCustomerId, status: 'incomplete', limit: 100 }),
  ]);
  if (openSessionsRes?.has_more || incompleteSubsRes?.has_more) {
    return { healed: false, deletedClaim: false, canceledSubscriptions: 0 };
  }

  const openSessionsList = Array.isArray(openSessionsRes?.data) ? openSessionsRes.data : [];
  const { openSessionSubscriptionIds, openSessionRequestIds } = extractOpenSessionIdentities(
    openSessionsList,
    { userId }
  );

  let canceledSubscriptions = 0;
  let hasBlockingPaymentInFlight = false;
  let allIncompleteSafe = true;

  for (const sub of Array.isArray(incompleteSubsRes?.data) ? incompleteSubsRes.data : []) {
    const authority = classifyStripeSubscriptionForVip(sub, { knownVipPriceIds });
    if (authority === STRIPE_VIP_AUTHORITY.COMMANDER) continue;
    if (authority !== STRIPE_VIP_AUTHORITY.VIP) {
      allIncompleteSafe = false;
      continue;
    }
    const outcome = await inspectIncompleteVipSubscription({
      stripe,
      subscription: sub,
      openSessionSubscriptionIds,
      openSessionRequestIds,
      autoCancel: true,
    });
    if (outcome.action === 'cancel') {
      canceledSubscriptions += 1;
    } else if (outcome.action === 'block') {
      hasBlockingPaymentInFlight = true;
    } else if (outcome.action === 'unknown') {
      allIncompleteSafe = false;
    }
  }

  let deletedClaim = false;
  if (expiredClaim && allIncompleteSafe) {
    const sessionId = stripeId(expiredClaim.session_id);
    let safeToDelete = true;
    if (sessionId) {
      if (openSessionsList.some((s) => s?.id === sessionId && s?.status === 'open')) {
        safeToDelete = false;
      } else {
        try {
          const claimedSession = await stripe.checkout.sessions.retrieve(sessionId);
          if (
            claimedSession &&
            (claimedSession.status === 'open' ||
              claimedSession.payment_status === 'paid' ||
              claimedSession.status === 'complete')
          ) {
            safeToDelete = false;
          }
        } catch (sessionErr) {
          if (!isMissingStripeResource(sessionErr)) {
            safeToDelete = false;
          }
        }
      }
    }
    if (safeToDelete) {
      deletedClaim = await deleteExpiredClaimRow(supabase, userId, expiredClaim.request_id);
    }
  }

  return {
    healed: deletedClaim || canceledSubscriptions > 0,
    deletedClaim,
    canceledSubscriptions,
    hasBlockingPaymentInFlight,
  };
}
