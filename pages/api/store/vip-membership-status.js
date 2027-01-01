/**
 * Private VIP membership read model.
 * GET /api/store/vip-membership-status
 *
 * The browser receives only the authenticated member's entitlement and the
 * minimum subscription fields needed to render safe controls. Stripe IDs and
 * customer IDs never leave the server.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { setPrivateCommerceResponse } from '../../../src/lib/store/privateCommerceResponse';
import { vipIntroOfferPublicTerms } from '../../../src/lib/store/vipIntroOffer.mjs';
import {
  resolveVipIntroOffer,
  readVipRunningTermBlocksCard,
  readVipRunningTermIsComplimentary,
} from '../../../src/lib/store/vipIntroEligibility';
import { resolvePhoneWelcomeOffer } from '../../../src/lib/store/phoneWelcomeOffer';
import { resolveVipMenuOffer } from '../../../src/lib/store/vipMenuOffer.mjs';
import { readVipMemberHistory } from '../../../src/lib/store/vipMemberHistory.mjs';
import { earliestVipActivation, evaluateVipCancelEligibility } from '../../../src/lib/store/vipPurchaseGuards.mjs';

import Stripe from 'stripe';
import { readVipMemberBilling } from '../../../src/lib/store/vipMemberBilling.mjs';
import {
  healUserExpiredVipClaimAndIncompleteSubscriptions,
  sweepExpiredVipClaimsAndIncompleteSubscriptions,
} from '../../../src/lib/store/vipIncompleteSubscriptionRecovery.mjs';
const { inspectStripeRuntime } = require('../../../src/lib/store/stripeRuntimeMode');

const VIP_SWEEP_TIMEOUT_MS = 3500;

function withBoundedTimeout(promise, ms = VIP_SWEEP_TIMEOUT_MS) {
  let timer = null;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
    if (timer?.unref) timer.unref();
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

async function getBilling(userId, profile, row) {
  try {
    if (!row?.stripe_customer_id || row.stripe_customer_id !== profile?.stripe_customer_id ||
        !inspectStripeRuntime(process.env, { requirePublishable: false, requireWebhook: false }).ready) return null;
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
      apiVersion: '2023-10-16', telemetry: false, timeout: 3500, maxNetworkRetries: 0,
    });
    return await readVipMemberBilling(stripe, userId, row.stripe_customer_id, row.stripe_subscription_id);
  } catch { return null; }
}

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error('VIP membership database is not configured');
    _supabase = createClient(url, key);
  }
  return _supabase;
}

function entitlementIsActive(profile, now = new Date()) {
  if (profile?.is_vip !== true) return false;
  if (profile?.vip_tier === 'lifetime') return true;
  if (!profile?.vip_expires_at) return false;
  const expiresAt = new Date(profile.vip_expires_at);
  return Number.isFinite(expiresAt.getTime()) && expiresAt.getTime() > now.getTime();
}

export default async function handler(req, res) {
  try {
    setPrivateCommerceResponse(res);
    if (req.method !== 'GET') {
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    if (!applyRateLimit(req, res, LIMITS.read)) return;

    // Reject anonymous reads before constructing the database client. Besides
    // keeping the private boundary explicit, this guarantees a stable 401
    // even when a local or recovery environment is missing Supabase secrets.
    // An absent session must never be misreported as a server failure.
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ success: false, error: 'Authorization required' });
    }

    const { user, error: authError } = await getServerUserWithFallback(req, getSupabase());
    if (authError || !user?.id) {
      return res.status(401).json({ success: false, error: 'Authorization required' });
    }

    const [profileResult, subscriptionResult, settlingResult, history, past, challengeResult] = await Promise.all([
      getSupabase()
        .from('profiles')
        .select('is_vip, vip_tier, vip_expires_at, phone_verified, created_at, stripe_customer_id')
        .eq('id', user.id)
        .maybeSingle(),
      getSupabase()
        .from('vip_subscriptions')
        .select('tier, status, current_period_start, current_period_end, cancel_at_period_end, stripe_subscription_id, stripe_customer_id, created_at')
        .eq('user_id', user.id)
        .in('status', ['active', 'trialing'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      /* A Card subscription that still blocks Checkout but serves no VIP: a
         failed renewal (past_due, unpaid) or one still settling (incomplete,
         paused). Read so the Sign Up For VIP row can send a failed renewal to
         its card instead of to a checkout that refuses it (2026-12-17). */
      getSupabase()
        .from('vip_subscriptions')
        .select('status, stripe_subscription_id, stripe_customer_id, current_period_start, current_period_end, cancel_at_period_end, created_at')
        .eq('user_id', user.id)
        .in('status', ['past_due', 'unpaid', 'incomplete', 'paused'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      // The menus and storefront do not need the member's private history.
      req.headers['x-vip-history'] === '1' ? readVipMemberHistory(getSupabase(), user.id) : undefined,
      req.headers['x-vip-history'] === '1' ? getSupabase().from('vip_subscriptions')
        .select('stripe_subscription_id, stripe_customer_id')
        .eq('user_id', user.id).eq('status', 'canceled').order('created_at', { ascending: false })
        .limit(1).maybeSingle() : undefined,
      /* Active 25 To 1,000 Bankroll Challenge check (Dan, 2026-12-21): notify
         and require player confirmation before accepting the $1 VIP promo,
         which raises their challenge payout target from 1,000 to 1,500 chips. */
      Promise.resolve(
        getSupabase()
          .from('ca_bankroll_challenge_entries')
          .select('status, target_amount, bonus_amount')
          .eq('user_id', user.id)
          .eq('status', 'active')
          .maybeSingle()
      ).catch(() => ({ data: null, error: null })),
    ]);

    if (profileResult.error) {
      console.warn('[vip-membership-status] profile read failed:', profileResult.error.message);
      return res.status(500).json({ success: false, error: 'Could not read your VIP entitlement' });
    }

    const profile = profileResult.data || null;
    const subscription = subscriptionResult.error ? null : subscriptionResult.data;
    const subscriptionRef = String(subscription?.stripe_subscription_id || '');
    const isCardSubscription = subscriptionRef.startsWith('sub_');
    const billingRow = [subscription, settlingResult.data, past?.data]
      .find(row => row?.stripe_subscription_id?.startsWith('sub_'));
    const billingRead = history && billingRow ? getBilling(user.id, profile, billingRow) : null;
    const isLifetime = profile?.vip_tier === 'lifetime';
    /* Whether Card checkout would refuse because a term is running: the
       database function checkout itself calls
       (vip_running_term_blocks_card_checkout). Asked only for a running term
       that no Card subscription or Lifetime explains. */
    const runningNonCardTerm = !isLifetime && !isCardSubscription && entitlementIsActive(profile);
    const [termBlocksCard, termIsComplimentary] = runningNonCardTerm
      ? await Promise.all([
          readVipRunningTermBlocksCard(getSupabase(), user.id),
          readVipRunningTermIsComplimentary(getSupabase(), user.id),
        ])
      : [null, null];
    /* A running term with no paid record anywhere is a free month (phone
       verification, a promotional grant). It was reported as a Diamond pass,
       so the Manage page and Settings told a free-month member their VIP was
       "Paid With Diamonds". Only a positive answer makes it complimentary;
       unknown keeps the old wording. */
    const isComplimentary =
      termIsComplimentary === true && !subscriptionRef.startsWith('diamond_');
    const isDiamondPass = !isComplimentary && (subscriptionRef.startsWith('diamond_') || (
      entitlementIsActive(profile) && !isCardSubscription && !isLifetime
    ));
    const tier = isLifetime ? 'lifetime' : subscription?.tier || profile?.vip_tier || null;

    /* The $1 first month, for THIS account, from the same decision Checkout
       charges from (resolveVipIntroOffer: off switch, first Card subscription,
       verified contact). `eligible` is null when it could not be read: a
       display must then show the regular price. `reason` says why the offer
       is not on the table so a display can explain it:
         offer_off | already_subscribed | vip_term_running | verify_contact | lifetime
         (unknown:) eligibility_unknown | term_unknown | contact_unknown | switch_unknown
       `checkoutOpensAt` is set only while Card checkout would actually refuse
       (VIP_ENTITLEMENT_ACTIVE): Lifetime, or a running term on an account that
       already subscribed. A member who never subscribed is never refused
       (migration 20261218023611). Same database rule as the checkout claim. */
    const introDecision = isLifetime
      ? { eligible: false, reason: 'lifetime' }
      : await resolveVipIntroOffer(getSupabase(), user);
    const checkoutOpensAt = termBlocksCard === true ? profile.vip_expires_at : null;
    const activeChallenge = !challengeResult?.error && challengeResult?.data?.status === 'active'
      ? challengeResult.data
      : null;
    const challengeTarget = Number(activeChallenge?.target_amount);
    const bankrollChallenge = activeChallenge && (challengeTarget === 1000 || challengeTarget === 1500)
      ? {
          active: true,
          requiresTargetIncreaseConfirmation: challengeTarget === 1000 && introDecision.eligible === true,
          currentTarget: challengeTarget,
          newTarget: 1500,
          bonusAmount: Number(activeChallenge.bonus_amount) || 2500,
          promoDiamonds: 500,
          promoChips: 25,
        }
      : null;

    /* The phone verification offer (500 Diamonds, never VIP, since
       2026-12-17), shown BEFORE any VIP or Diamond prompt to an account that
       has not claimed it (Dan, 2026-11-27). Mirrors what verify-otp pays.
       Fails closed: unknown is `eligible: false`, so the existing prompt
       shows and nothing stands in front of a purchase. Additive field. */
    let phoneOffer;
    try {
      phoneOffer = await resolvePhoneWelcomeOffer(getSupabase(), user, profile);
    } catch (_phoneOfferError) {
      phoneOffer = { eligible: false, reason: 'unknown' };
    }

    /* What the Sign Up For VIP row says (2026-12-17): one decision from the
       same records and the same $1 first month answer Checkout charges
       from, read by both menus. See src/lib/store/vipMenuOffer.mjs. */
    const settlingRow = settlingResult.error ? null : settlingResult.data || null;
    const rawSettlingCardStatus = String(settlingRow?.stripe_subscription_id || '').startsWith('sub_')
      ? settlingRow.status
      : null;

    let incompleteHasPaymentInFlight = false;
    if (
      process.env.STRIPE_SECRET_KEY &&
      inspectStripeRuntime(process.env, { requirePublishable: false, requireWebhook: false }).ready
    ) {
      const knownVipPriceIds = [
        process.env.STRIPE_VIP_MONTHLY_PRICE_ID,
        process.env.STRIPE_VIP_YEARLY_PRICE_ID,
      ].filter(Boolean);
      const boundedStripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
        apiVersion: '2023-10-16',
        telemetry: false,
        timeout: VIP_SWEEP_TIMEOUT_MS,
        maxNetworkRetries: 0,
      });

      if (profile?.stripe_customer_id) {
        try {
          const healOutcome = await withBoundedTimeout(
            healUserExpiredVipClaimAndIncompleteSubscriptions({
              stripe: boundedStripe,
              supabase: getSupabase(),
              userId: user.id,
              stripeCustomerId: profile.stripe_customer_id,
              hasLocalIncompleteRow: rawSettlingCardStatus === 'incomplete',
              knownVipPriceIds,
            }),
            VIP_SWEEP_TIMEOUT_MS
          );
          if (healOutcome?.hasBlockingPaymentInFlight === true) {
            incompleteHasPaymentInFlight = true;
          }
        } catch (_healError) {
          // Opportunistic self-heal is strictly fail-open.
        }
      }

      if (typeof getSupabase()?.rpc === 'function') {
        try {
          const { data: allowSweep, error: sweepLimitError } = await getSupabase().rpc(
            'check_rate_limit_strict',
            {
              p_key: 'sweep:vip_expired_claims_90s',
              p_limit: 1,
              p_window_seconds: 90,
            }
          );
          if (!sweepLimitError && allowSweep === true) {
            await withBoundedTimeout(
              sweepExpiredVipClaimsAndIncompleteSubscriptions({
                stripe: boundedStripe,
                supabase: getSupabase(),
                limit: 10,
                knownVipPriceIds,
              }),
              VIP_SWEEP_TIMEOUT_MS
            );
          }
        } catch (_sweepError) {
          // Rate-limited background drain is strictly fail-open.
        }
      }
    }

    const settlingCardStatus =
      rawSettlingCardStatus === 'incomplete' && !incompleteHasPaymentInFlight
        ? null
        : rawSettlingCardStatus;
    // Failed and paused Card terms still block checkout and can be canceled.
    // Their billing deadline is distinct from any remaining profile access.
    const settlingCard = !isCardSubscription && settlingCardStatus ? settlingRow : null;
    const cancelAtPeriodEnd = Boolean((settlingCard || subscription)?.cancel_at_period_end);
    const cancelEligibility = evaluateVipCancelEligibility({
      activatedAt: earliestVipActivation(settlingCard || subscription),
    });
    const menuOffer = resolveVipMenuOffer({
          isLifetime,
          activeCardStatus: isCardSubscription ? subscription?.status || null : null,
          otherCardStatus: settlingCardStatus,
          subscriptionsUnread: Boolean(subscriptionResult.error || settlingResult.error),
          entitlementActive: !isLifetime && !isCardSubscription && entitlementIsActive(profile),
          entitlementEndsAt: profile?.vip_expires_at || null,
          introDecision,
        });

    if (history && billingRow) {
      history.billing = await billingRead;
      history.billingUnavailable = !history.billing;
    }
    return res.status(200).json({
      success: true,
      phoneOffer,
      menuOffer,
      introOffer: {
        ...vipIntroOfferPublicTerms(),
        eligible: introDecision.eligible,
        reason: introDecision.reason,
        checkoutOpensAt,
        bankrollChallenge,
      },
      membership: {
        isVip: entitlementIsActive(profile),
        tier,
        expiresAt: profile?.vip_expires_at || subscription?.current_period_end || null,
        source: isLifetime
          ? 'lifetime'
          : isCardSubscription
            ? 'card'
            : isComplimentary
              ? 'complimentary'
              : isDiamondPass
                ? 'diamonds'
                : 'none',
        subscriptionStatus: subscription?.status || null,
        currentPeriodEnd: settlingCard
          ? settlingCard.current_period_end || null
          : subscription?.current_period_end || profile?.vip_expires_at || null,
        cancelAtPeriodEnd,
        recurring: !isLifetime && isCardSubscription,
        canSwitch: !isLifetime && isCardSubscription && !cancelAtPeriodEnd && ['monthly', 'yearly'].includes(tier),
        canCancel: !isLifetime && (isCardSubscription || Boolean(settlingCard)) && !cancelAtPeriodEnd && cancelEligibility.eligible,
        cancelableAt: cancelEligibility.cancelableAt,
        cancelLockDaysRemaining: cancelEligibility.daysRemaining,
        cancelMinActiveDays: cancelEligibility.minActiveDays,
        partial: Boolean(subscriptionResult.error || settlingResult.error),
        ...(history ? { history } : {}),
        billingPending: ['incomplete', 'paused'].includes(settlingCardStatus),
        paymentDue: ['past_due', 'unpaid'].includes(settlingCardStatus),
        // A Card renewal failed and VIP is off until it is paid (2026-12-17).
        renewalFailed: menuOffer.state === 'update_card',
      },
    });
  } catch (error) {
    try { reportApiError(error, req); } catch (_reportError) { /* telemetry must not shadow response */ }
    console.warn('[vip-membership-status] failed:', error?.message || error);
    if (!res.headersSent) {
      return res.status(500).json({ success: false, error: 'Could not read your membership record' });
    }
  }
}
