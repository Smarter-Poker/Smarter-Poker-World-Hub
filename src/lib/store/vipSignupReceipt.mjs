import { VIP_INTRO_OFFER } from './vipIntroOffer.mjs';
import { VIP_SIGNUP_PROMO } from './vipSignupPromo.mjs';

const id = value => typeof value === 'string' ? value : value?.id;
const date = value => typeof value === 'string' && Number.isFinite(Date.parse(value))
  ? new Date(value).toISOString() : null;

export function paidVipIntro(session) {
  return session?.mode === 'subscription' && session.metadata?.type === 'subscription'
    && session.metadata.vip_intro_offer === VIP_INTRO_OFFER.metadataValue
    && session.payment_status === 'paid' && session.status === 'complete'
    && session.currency === 'usd' && session.amount_total === VIP_INTRO_OFFER.firstPeriodCents;
}

// Only report grants on this invoice. Existing VIP time, wallet balances and
// earlier phone rewards are not evidence that the signup was fulfilled.
export function vipSignupReceipt(session, membership, profile, award, now = Date.now(), postings = null) {
  const owner = session.metadata?.user_id;
  const sub = id(session.subscription);
  const invoice = id(session.invoice);
  const bound = Boolean(paidVipIntro(session) && owner && sub && invoice && id(session.customer)
    && membership?.user_id === owner && membership.stripe_subscription_id === sub
    && membership.stripe_customer_id === id(session.customer));
  const start = date(membership?.current_period_start);
  const end = date(membership?.current_period_end);
  const expires = date(profile?.vip_expires_at);
  const active = !award?.reversed_at && bound && membership.status === 'active' && membership.tier === 'monthly'
    && profile?.id === owner && profile.is_vip === true
    && Date.parse(start) <= now && Date.parse(end) > now && Date.parse(expires) >= Date.parse(end);
  const matched = bound && award?.user_id === owner && award.stripe_subscription_id === sub
    && award.stripe_invoice_id === invoice && award.amount_paid_cents === session.amount_total;
  const valid = matched && award.reversed_at === null;
  const diamonds = valid && postings?.diamonds === VIP_SIGNUP_PROMO.diamonds
    && award.diamonds_status === 'granted' && award.diamonds === VIP_SIGNUP_PROMO.diamonds;
  const chips = valid && postings?.chips === VIP_SIGNUP_PROMO.chips
    && award.chips_status === 'granted' && award.chips_detail?.success === true
    && award.chips_detail.amount === VIP_SIGNUP_PROMO.chips;
  const club = chips && award.chips_detail.club;
  let action = 'verify';
  if (matched && award.reversed_at) action = 'support';
  else if (active && diamonds && chips) action = 'none';
  else if (valid && !chips && award.chips_status === 'phone_not_verified') action = 'phone';
  else if (valid && !chips && award.chips_status === 'waiting_for_club_join') action = 'club';
  else if ((membership && (!bound || membership.status !== 'active')) ||
    (award && (!valid || (!chips && !['pending','error','granted'].includes(award.chips_status))))) action = 'support';
  return {
    vipThrough: active ? expires : null,
    renewsAt: active && membership.cancel_at_period_end === false
      && Number(membership.price_usd) * 100 === VIP_INTRO_OFFER.regularCents ? end : null,
    diamonds: diamonds ? VIP_SIGNUP_PROMO.diamonds : 0,
    chips: chips ? VIP_SIGNUP_PROMO.chips : 0,
    club: typeof club === 'string' && club.trim() ? club.trim().slice(0, 80) : null,
    action,
  };
}

export function normalizeVipReceipt(data) {
  const value = data.vipSignup;
  if (!value || data.type !== 'subscription' || data.paymentStatus !== 'paid'
      || data.sessionStatus !== 'complete' || data.amountTotal !== VIP_INTRO_OFFER.firstPeriodCents
      || !['pending','complete'].includes(data.status)) return null;
  const { vipThrough, renewsAt, diamonds, chips, club, action } = value;
  if (date(vipThrough) !== vipThrough || date(renewsAt) !== renewsAt
      || (renewsAt && (!vipThrough || renewsAt > vipThrough))
      || ![0,VIP_SIGNUP_PROMO.diamonds].includes(diamonds)
      || ![0,VIP_SIGNUP_PROMO.chips].includes(chips)
      || (club !== null && (!chips || typeof club !== 'string' || club.length > 80))
      || !['verify','phone','club','support','none'].includes(action)
      || (chips && ['phone','club'].includes(action))
      || (data.status === 'complete') !== Boolean(vipThrough && diamonds && chips)
      || (data.status === 'complete') !== (action === 'none')
      || (!data.orderId && (vipThrough || diamonds || chips))) return null;
  return Object.freeze({ vipThrough, renewsAt, diamonds, chips, club, action });
}
