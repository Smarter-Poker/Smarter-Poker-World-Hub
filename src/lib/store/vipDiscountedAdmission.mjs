/**
 * The webhook's last word on a DISCOUNTED first month before it admits a new
 * VIP subscription (pages/api/store/webhooks/stripe.js).
 *
 * 1. ONE $1 MONTH PER CARD. The $1 first month is once per account, and one
 *    person can open a second account. So the card that paid the first $1
 *    invoice is recorded by its Stripe card fingerprint in
 *    `vip_intro_card_fingerprints`. A $1 subscription whose card already paid
 *    a $1 month for a DIFFERENT account is not admitted: the webhook refunds
 *    the $1 and ends the subscription through its existing denied-subscription
 *    compensation. The same account seen again (a Stripe retry, or a retried
 *    checkout after a refusal) is admitted as before.
 *
 *    Limit, stated rather than defeated: Apple Pay and Google Pay pay with a
 *    device token, and Stripe's fingerprint for a wallet payment belongs to
 *    that token, not to the underlying card. The same card through two
 *    different phones, or once by wallet and once typed in, reads as two
 *    cards. The account limit, the verified email and the checkout limits
 *    still apply to those.
 *
 * 2. ONE COMEBACK MONTH PER ACCOUNT. vip_subscriptions recycles one row per
 *    user, so the comeback subscription is recorded in
 *    `vip_comeback_redemptions` (user_id is the key). A second comeback
 *    subscription for the same account is not admitted.
 *
 *    The ledger key is the paying instrument, not only a card: a card
 *    fingerprint, a hashed Link email, or a bank or Cash App identity (see
 *    readInitialInvoicePaymentInstrument). A paid first month with no such
 *    identity is admitted on the account limit.
 *
 * Unknown is its own outcome: a charge that cannot be fetched or a failed
 * ledger write THROWS, so Stripe retries the event. A paid charge that carries
 * no card fingerprint is NOT unknown (retries can never change it) and never
 * throws. Nothing is admitted or denied on a guess.
 */
import { createHash } from 'node:crypto';
import { isVipIntroSubscription } from './vipIntroOffer.mjs';
import { isVipComebackSubscription } from './vipComebackOffer.mjs';

export const VIP_DISCOUNTED_ADMISSION_DENIALS = Object.freeze({
  cardReused: 'vip_intro_card_reused',
  comebackUsed: 'vip_comeback_already_used',
  combined: 'vip_offers_combined',
});

function objectId(value) {
  if (typeof value === 'string') return value;
  return typeof value?.id === 'string' ? value.id : null;
}

function usableFingerprint(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 255 ? value : null;
}

/* The payment-method kinds whose charge carries a stable identity of the
   paying instrument, and where to read it. A card's fingerprint is stored
   bare (the rows written before 2026-12-14 are bare card fingerprints); every
   other kind is stored under its own prefix so two kinds can never collide. */
const CHARGE_INSTRUMENT_IDENTITY = Object.freeze({
  card: (details) => details?.card?.fingerprint,
  card_present: (details) => details?.card_present?.fingerprint,
  us_bank_account: (details) => details?.us_bank_account?.fingerprint,
  sepa_debit: (details) => details?.sepa_debit?.fingerprint,
  bacs_debit: (details) => details?.bacs_debit?.fingerprint,
  au_becs_debit: (details) => details?.au_becs_debit?.fingerprint,
  acss_debit: (details) => details?.acss_debit?.fingerprint,
  cashapp: (details) => details?.cashapp?.buyer_id,
});

function instrumentKey(type, value) {
  const raw = typeof value === 'string' && value.length > 0 ? value : null;
  if (!raw) return null;
  const key = type === 'card' ? raw : `${type}:${raw}`;
  return key.length <= 255 ? key : null;
}

/**
 * What paid the subscription's INITIAL invoice, as
 *   { key, type }
 * where `key` is the stable identity the one-$1-month ledger records, or null
 * when the payment carries no such identity.
 *
 * WHY THIS IS NOT "CARD FINGERPRINT OR THROW" (2026-12-14). Monthly VIP
 * Checkout runs in subscription mode with Stripe's dynamic payment methods,
 * so a first $1 month can be paid with Link, Cash App Pay, Amazon Pay or a
 * bank debit, none of which has a card fingerprint. The earlier reader threw
 * on all of them as if the answer were temporarily unknown. It was not: the
 * paid charge never changes, so every Stripe retry failed the same way, the
 * player paid $1 and never received VIP, and Stripe gave up after three days.
 *
 * Only a TRANSIENT unknown throws now: the invoice is not the initial one, the
 * charge cannot be fetched, or a paid invoice shows no charge at all. A paid
 * charge is final, so it always yields an answer:
 *   - card, Apple Pay, Google Pay and Link-in-card-mode: the card fingerprint;
 *   - Link: the Link account's email on the PaymentMethod, hashed
 *     (`link:<sha256>`), so one Link account is one $1 month;
 *   - Cash App Pay and bank debits: their own stable identity;
 *   - anything else (and a card without a fingerprint): key null, admitted
 *     under the one-per-account limit, the same stated limit as wallets.
 */
export async function readInitialInvoicePaymentInstrument(stripe, invoice) {
  if (!invoice || invoice.billing_reason !== 'subscription_create') {
    throw new Error('VIP first-month card check has no exact initial invoice; Stripe will retry');
  }
  const chargeId = objectId(invoice.charge);
  const paymentIntentId = objectId(invoice.payment_intent);
  let charge = null;
  if (chargeId) {
    charge = await stripe.charges.retrieve(chargeId);
    if (charge?.id !== chargeId) charge = null;
  } else if (paymentIntentId) {
    const intent = await stripe.paymentIntents.retrieve(paymentIntentId, {
      expand: ['latest_charge'],
    });
    charge = intent?.id === paymentIntentId && typeof intent.latest_charge === 'object'
      ? intent.latest_charge
      : null;
  } else if (Number(invoice.amount_paid) === 0) {
    /* Settled without a charge (a customer credit balance covered it):
       no instrument paid, so there is no instrument to record. */
    return { key: null, type: 'none' };
  }
  if (!charge || typeof charge !== 'object') {
    throw new Error('VIP first-month payment charge is unreadable; Stripe will retry');
  }

  const details = charge.payment_method_details;
  const type = typeof details?.type === 'string' && details.type
    ? details.type
    : (details?.card ? 'card' : 'unknown');

  if (type === 'link') {
    const paymentMethodId = objectId(charge.payment_method);
    if (!paymentMethodId) return { key: null, type };
    const paymentMethod = await stripe.paymentMethods.retrieve(paymentMethodId);
    if (paymentMethod?.id !== paymentMethodId) {
      throw new Error('VIP first-month Link payment method is unreadable; Stripe will retry');
    }
    const email = typeof paymentMethod?.link?.email === 'string'
      ? paymentMethod.link.email.trim().toLowerCase()
      : '';
    return {
      key: email ? `link:${createHash('sha256').update(email).digest('hex')}` : null,
      type,
    };
  }

  const read = CHARGE_INSTRUMENT_IDENTITY[type];
  return { key: read ? instrumentKey(type, read(details)) : null, type };
}

/**
 * The card fingerprint of the payment that paid the subscription's INITIAL
 * invoice. Throws when the payment is not a card with a fingerprint. Kept for
 * callers that need a card; the admission guard reads the instrument above.
 */
export async function readInitialInvoiceCardFingerprint(stripe, invoice) {
  const instrument = await readInitialInvoicePaymentInstrument(stripe, invoice);
  const fingerprint = instrument.type === 'card' ? usableFingerprint(instrument.key) : null;
  if (!fingerprint) {
    throw new Error('VIP first-month card fingerprint is unreadable');
  }
  return fingerprint;
}

/* `table` is a function returning a fresh query builder, so each table name
   stays a literal `.from('...')` that the phantom-table check can see. */
async function recordOnce(table, row, conflictColumn, keyColumn, keyValue, columns) {
  const write = await table().upsert(row, { onConflict: conflictColumn, ignoreDuplicates: true });
  if (write?.error) throw new Error(`ledger write failed: ${write.error.message || 'unknown'}`);
  const read = await table().select(columns).eq(keyColumn, keyValue).maybeSingle();
  if (read?.error || !read?.data) {
    throw new Error('ledger row could not be read back; Stripe will retry');
  }
  return read.data;
}

/**
 * { admit: true } or { admit: false, reason } for a subscription the webhook
 * is about to admit for the first time. Throws when the answer is unknown.
 * { admit: false, awaitingPayment: true } while Stripe itself holds the
 * subscription incomplete with an open first invoice: neither admit nor deny.
 * A subscription that is neither offer is admitted with no read and no write.
 */
export async function vipDiscountedAdmissionDecision({
  supabase,
  stripe,
  subscription,
  userId,
  paymentContext,
}) {
  const intro = isVipIntroSubscription(subscription);
  const comeback = isVipComebackSubscription(subscription);
  if (!intro && !comeback) return { admit: true };
  if (intro && comeback) return { admit: false, reason: VIP_DISCOUNTED_ADMISSION_DENIALS.combined };

  const subscriptionId = objectId(subscription);
  if (!subscriptionId || typeof userId !== 'string' || !userId) {
    throw new Error('VIP first-month admission has no exact subscription or account');
  }

  if (paymentContext?.error) throw paymentContext.error;
  if (paymentContext?.kind !== 'initial' || !paymentContext?.invoice) {
    throw new Error('VIP first-month card check has no initial payment context; Stripe will retry');
  }
  if (objectId(paymentContext.invoice.subscription) !== subscriptionId) {
    throw new Error('VIP first-month initial invoice does not match its subscription');
  }
  /* Only a PAID first invoice is recorded: an unpaid attempt must not use up
     the account's comeback month or claim a card. Stripe sends the payment
     events, and the retry reads the paid invoice. */
  if (subscription.status === 'incomplete'
      && paymentContext.invoice.paid === false && paymentContext.invoice.status === 'open') {
    return { admit: false, awaitingPayment: true };
  }
  if (paymentContext.invoice.paid !== true || paymentContext.invoice.status !== 'paid') {
    throw new Error('VIP first-month initial invoice is not paid yet; Stripe will retry');
  }

  if (comeback) {
    const recorded = await recordOnce(
      () => supabase.from('vip_comeback_redemptions'),
      { user_id: userId, stripe_subscription_id: subscriptionId },
      'user_id',
      'user_id',
      userId,
      'user_id, stripe_subscription_id'
    );
    return recorded.stripe_subscription_id === subscriptionId
      ? { admit: true }
      : { admit: false, reason: VIP_DISCOUNTED_ADMISSION_DENIALS.comebackUsed };
  }

  const instrument = await readInitialInvoicePaymentInstrument(stripe, paymentContext.invoice);
  if (!instrument.key) {
    /* A paid first month whose payment has no stable instrument identity is
       final, not unknown: admit it under the one-per-account limit rather than
       fail every Stripe retry on a player who paid. */
    console.warn(
      `[vip-first-month] ${subscriptionId} paid by ${instrument.type} with no instrument identity; admitted on the account limit`
    );
    return { admit: true };
  }
  const fingerprint = instrument.key;
  const recorded = await recordOnce(
    () => supabase.from('vip_intro_card_fingerprints'),
    { fingerprint, first_user_id: userId, first_subscription_id: subscriptionId },
    'fingerprint',
    'fingerprint',
    fingerprint,
    'first_user_id, first_subscription_id'
  );
  return recorded.first_user_id === userId
    ? { admit: true }
    : { admit: false, reason: VIP_DISCOUNTED_ADMISSION_DENIALS.cardReused };
}
