import { createHash } from 'node:crypto';
import { VIP_INTRO_CHECKOUT_LIMITS, readVipIntroOfferSwitch } from './vipIntroOffer.mjs';

/**
 * Server-side eligibility for the $1 first VIP month (see vipIntroOffer.mjs).
 *
 * An account is eligible when it has never held a Card VIP subscription.
 * `vip_subscriptions` keeps a row for every Stripe subscription the webhook
 * has ever admitted, including cancelled ones, so "no Card row at all" is the
 * durable answer to "is this their first subscription". Diamond-funded terms
 * use a `diamond_` reference and do not count: they were never a subscription.
 *
 * The answer is `null` when it could not be read. A caller must treat that as
 * unknown - never as eligible and never as ineligible.
 */
export async function readVipIntroEligibility(supabase, userId) {
  if (!supabase || typeof userId !== 'string' || !userId) return null;
  const { data, error } = await supabase
    .from('vip_subscriptions')
    .select('stripe_subscription_id')
    .eq('user_id', userId)
    .not('stripe_subscription_id', 'is', null)
    .not('stripe_subscription_id', 'like', 'diamond_%')
    .limit(1);
  if (error || !Array.isArray(data)) return null;
  return data.length === 0;
}

/**
 * Would Card checkout refuse this account because a VIP term is already
 * running? Asked of the database, never re-derived here:
 * public.vip_running_term_blocks_card_checkout is the SAME function
 * claim_vip_subscription_checkout and admit_vip_subscription_checkout call
 * (migration 20261218023611), so a display and checkout cannot disagree.
 *
 * Dan, 2026-12-17: "make sure if they have never signed up for the $1 vip it
 * is never hidden." A running term (a free month, Diamonds, a gift) never
 * blocks a member who has not subscribed by Card; only Lifetime, Lifetime
 * provenance, or an account that already holds or held a Card or in-app
 * subscription is refused.
 *
 * WHY THERE IS NO JAVASCRIPT COPY: the first fix mirrored the SQL condition
 * here. Two copies of one rule drift; the database is the one place it lives.
 *
 * true / false / null (could not be read; unknown stops a $1 checkout).
 */
export async function readVipRunningTermBlocksCard(supabase, userId) {
  if (!supabase || typeof userId !== 'string' || !userId) return null;
  try {
    const { data, error } = await supabase.rpc('vip_running_term_blocks_card_checkout', { p_user_id: userId });
    if (error || typeof data !== 'boolean') return null;
    return data;
  } catch (_error) {
    return null;
  }
}

/**
 * Is the running term a free one (phone verification, a promotional grant, no
 * paid record anywhere)? Labels only ("Free VIP Month" versus "Diamond Pass");
 * it decides nothing about checkout. true / false / null.
 */
export async function readVipRunningTermIsComplimentary(supabase, userId) {
  if (!supabase || typeof userId !== 'string' || !userId) return null;
  try {
    const { data, error } = await supabase.rpc('vip_running_term_is_complimentary', { p_user_id: userId });
    if (error || typeof data !== 'boolean') return null;
    return data;
  } catch (_error) {
    return null;
  }
}

/**
 * Does this account have a contact the platform has verified? For the $1
 * first month that is a PROVEN EMAIL ADDRESS (auth `email_confirmed_at`, plus
 * `profiles.email_verified` for an account marked unproven),
 * the same fact Card checkout already requires of every purchase
 * (emailVerifiedGate). A verified phone (`profiles.phone_verified`) does not
 * stand in for it: checkout would refuse that account at its email gate, and
 * a display must never promise a price checkout will not honour.
 *
 * true / false / null (could not be read).
 */
export async function readVipIntroContactVerified(supabase, user) {
  if (!supabase || typeof user?.id !== 'string' || !user.id) return null;
  /* The same mailbox proof checkout's email gate requires (2026-12-08, F2.1):
     an account confirmed without mail (app_metadata.email_ownership =
     'unproven', /api/reddit/start-signup) counts only once
     profiles.email_verified was set by the mailed link. A token decoded by
     the JWT fallback carries no email_confirmed_at: "not told", so the auth
     record is read. Unreadable is null. */
  let authUser = user;
  if (typeof user.email_confirmed_at === 'undefined') {
    try {
      const { data, error } = await supabase.auth.admin.getUserById(user.id);
      if (error || !data?.user) return null;
      authUser = data.user;
    } catch (_error) {
      return null;
    }
  }
  if (!authUser.email_confirmed_at) return false;
  if (authUser.app_metadata?.email_ownership !== 'unproven') return true;
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('email_verified')
      .eq('id', user.id)
      .maybeSingle();
    if (error) return null;
    return data?.email_verified === true;
  } catch (_error) {
    return null;
  }
}

/** A Lifetime term, or a term on an account that already subscribed; Card checkout refuses until it ends. */
export const VIP_TERM_RUNNING_REASON = 'vip_term_running';

/**
 * THE one decision every surface reads: is the $1 first month available to
 * this account right now?
 *
 *   { eligible: true,  reason: null }
 *   { eligible: false, reason: 'offer_off' | 'already_subscribed' | 'vip_term_running' | 'verify_contact' }
 *   { eligible: null,  reason: 'eligibility_unknown' | 'term_unknown' | 'contact_unknown' | 'switch_unknown' }
 *
 * Checkout charges from it and the membership status route displays from it,
 * so the two cannot disagree. `null` is unknown and stops a $1 checkout; it is
 * never rounded to either price.
 */
export async function resolveVipIntroOffer(supabase, user, { env = process.env } = {}) {
  const offerSwitch = readVipIntroOfferSwitch(env);
  if (offerSwitch === 'off') return { eligible: false, reason: 'offer_off' };

  const firstSubscription = await readVipIntroEligibility(supabase, user?.id);
  if (firstSubscription === null) return { eligible: null, reason: 'eligibility_unknown' };
  if (firstSubscription === false) return { eligible: false, reason: 'already_subscribed' };

  // The same running-term rule Card checkout enforces (see above).
  const termBlocks = await readVipRunningTermBlocksCard(supabase, user?.id);
  if (termBlocks === null) return { eligible: null, reason: 'term_unknown' };
  if (termBlocks === true) return { eligible: false, reason: VIP_TERM_RUNNING_REASON };

  const contactVerified = await readVipIntroContactVerified(supabase, user);
  if (contactVerified === false) return { eligible: false, reason: 'verify_contact' };
  if (contactVerified === null) return { eligible: null, reason: 'contact_unknown' };

  if (offerSwitch !== 'on') return { eligible: null, reason: 'switch_unknown' };
  return { eligible: true, reason: null };
}

function requestNetworkAddress(req) {
  const realIp = req?.headers?.['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) return realIp.trim();
  const forwarded = req?.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    const parts = forwarded.split(',');
    return parts[parts.length - 1].trim() || null;
  }
  return null;
}

function vipIntroCheckoutBuckets(userId, req) {
  /* One scope and one set of limits: the $1 first month is the only
     discounted first month there is. v3 (2026-12-30) follows the fix for
     StripeIdempotencyError parameter-mismatch loops (expires_at drift inside
     Stripe's 24h idempotency window), so affected accounts start clean. */
  const scope = 'vip-intro-checkout-v3';
  const limits = VIP_INTRO_CHECKOUT_LIMITS;
  const buckets = [{ key: `store:${scope}:user:${userId}`, ...limits.account }];
  const address = requestNetworkAddress(req);
  if (address) {
    const hash = createHash('sha256').update(`${scope}:${address}`).digest('hex');
    buckets.push({
      key: `store:${scope}:net:${hash}`,
      ...limits.network,
    });
  }
  return buckets;
}

/**
 * Read-only pre-Stripe cap check against the durable `rate_limit_buckets`
 * table for the current fixed UTC window (same window math as
 * `check_rate_limit_strict`). Runs BEFORE `stripe.checkout.sessions.create` so
 * accounts already at cap are refused without calling Stripe, while transient
 * Stripe 5xx/timeouts never burn a slot because incrementing happens only after
 * Stripe returns a live session.
 *
 *   'allowed'      both counters are strictly below their limits
 *   'limited'      at least one counter is already at or above its limit
 *   'unavailable'  the limiter could not be read; fail closed
 */
export async function checkVipIntroCheckoutAllowance(
  supabase,
  userId,
  req,
  nowMs = Date.now()
) {
  if (!supabase || typeof userId !== 'string' || !userId) return 'unavailable';
  const buckets = vipIntroCheckoutBuckets(userId, req);
  const windowSeconds = VIP_INTRO_CHECKOUT_LIMITS.account.windowSeconds;
  const nowSec = Math.floor((Number.isFinite(nowMs) ? nowMs : Date.now()) / 1000);
  const windowStartIso = new Date(
    Math.floor(nowSec / windowSeconds) * windowSeconds * 1000
  ).toISOString();
  try {
    const { data, error } = await supabase
      .from('rate_limit_buckets')
      .select('bucket_key, request_count')
      .in('bucket_key', buckets.map((b) => b.key))
      .eq('window_start', windowStartIso);
    if (error || !Array.isArray(data)) return 'unavailable';
    const countsByKey = new Map(data.map((row) => [row.bucket_key, Number(row.request_count || 0)]));
    for (const bucket of buckets) {
      if ((countsByKey.get(bucket.key) || 0) >= bucket.max) return 'limited';
    }
    return 'allowed';
  } catch (_error) {
    return 'unavailable';
  }
}

/**
 * Count one NEW $1 Checkout Session against this account and this network,
 * through the durable limiter (`check_rate_limit_strict`).
 *
 *   'allowed'      both counters are inside their limits
 *   'limited'      a counter is over its limit
 *   'unavailable'  the limiter could not be asked; the caller must stop
 *
 * The network address is stored only as a hash.
 */
export async function consumeVipIntroCheckoutAllowance(
  supabase,
  userId,
  req
) {
  if (!supabase || typeof userId !== 'string' || !userId) return 'unavailable';
  const buckets = vipIntroCheckoutBuckets(userId, req);
  let limited = false;
  for (const bucket of buckets) {
    let result;
    try {
      result = await supabase.rpc('check_rate_limit_strict', {
        p_key: bucket.key,
        p_limit: bucket.max,
        p_window_seconds: bucket.windowSeconds,
      });
    } catch (_error) {
      return 'unavailable';
    }
    if (result?.error) return 'unavailable';
    if (result?.data !== true) limited = true;
  }
  return limited ? 'limited' : 'allowed';
}
