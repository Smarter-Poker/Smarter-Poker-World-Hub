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
 * running? The JavaScript twin of the check inside
 * public.claim_vip_subscription_checkout and admit_vip_subscription_checkout
 * (migration 20261127074620):
 *
 *   vip_tier = 'lifetime'
 *   OR (vip_expires_at > now() AND vip_running_term_is_complimentary(user) IS NOT TRUE)
 *
 * A free month (phone verification, a promotional grant, no paid VIP record)
 * is complimentary and does NOT block: that member may take the $1 signup and
 * keeps the later of the two end dates (Dan, 2026-12-17). A running term that
 * was paid for on another rail (Diamonds, a redeemed gift) does block, and the
 * $1 month opens when it ends.
 *
 * WHY THIS EXISTS: the menus and the store decided "can this member take the
 * $1 month?" from the first-subscription and email checks alone, while
 * checkout also refused a paid running term. The two answers could disagree,
 * so a player could be shown a $1 button that checkout then refused. Every
 * surface now reads this same rule through resolveVipIntroOffer.
 *
 * true / false / null (could not be read).
 */
export async function readVipRunningTermBlocksCard(supabase, userId) {
  if (!supabase || typeof userId !== 'string' || !userId) return null;
  let profile;
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('vip_tier, vip_expires_at')
      .eq('id', userId)
      .limit(1);
    if (error || !Array.isArray(data) || !data[0]) return null;
    profile = data[0];
  } catch (_error) {
    return null;
  }
  if (profile.vip_tier === 'lifetime') return true;
  if (profile.vip_expires_at == null) return false;
  const expiresAt = Date.parse(profile.vip_expires_at);
  if (!Number.isFinite(expiresAt)) return null;
  if (expiresAt <= Date.now()) return false;
  try {
    const { data, error } = await supabase.rpc('vip_running_term_is_complimentary', { p_user_id: userId });
    if (error || typeof data !== 'boolean') return null;
    return data !== true;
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

/** A Diamond-paid, gift or Lifetime term is running; Card checkout refuses until it ends. */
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
  req,
  { scope = 'vip-intro-checkout', limits = VIP_INTRO_CHECKOUT_LIMITS } = {}
) {
  if (!supabase || typeof userId !== 'string' || !userId) return 'unavailable';
  /* `scope` keeps another discounted first month (the comeback price) on its
     own counters; the $1 month's keys are exactly what they always were. */
  const buckets = [{ key: `store:${scope}:user:${userId}`, ...limits.account }];
  const address = requestNetworkAddress(req);
  if (address) {
    const hash = createHash('sha256').update(`${scope}:${address}`).digest('hex');
    buckets.push({
      key: `store:${scope}:net:${hash}`,
      ...limits.network,
    });
  }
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
