import { VIP_INTRO_OFFER } from './vipIntroOffer.mjs';
import { VIP_DISCOUNTED_ADMISSION_DENIALS } from './vipDiscountedAdmission.mjs';

const id = (value) => typeof value === 'string' ? value : value?.id;
const cents = VIP_INTRO_OFFER.firstPeriodCents;

// A paid Checkout Session stays paid after compensation. Never infer a refund
// from a missing ledger row, a cancellation, or the return URL.
export async function verifiedIntroRefund(stripe, session, expectedCharge = null) {
  const meta = session?.metadata;
  if (session?.mode !== 'subscription' || meta?.type !== 'subscription' ||
      meta.vip_intro_offer !== VIP_INTRO_OFFER.metadataValue ||
      !meta.user_id || !meta.checkout_request_id || !meta.checkout_intent_hash ||
      session.status !== 'complete' || session.payment_status !== 'paid' ||
      session.amount_total !== cents || session.currency !== 'usd' ||
      !session.id || !id(session.customer) || !id(session.invoice) || !id(session.subscription)) return false;

  const invoice = await stripe.invoices.retrieve(id(session.invoice), { expand: ['subscription'] });
  const sub = invoice?.subscription;
  const charge = id(invoice?.charge);
  if (!charge || (expectedCharge && expectedCharge !== charge) ||
      invoice.id !== id(session.invoice) || invoice.billing_reason !== 'subscription_create' ||
      invoice.paid !== true || invoice.amount_paid !== cents || invoice.currency !== 'usd' ||
      id(invoice.customer) !== id(session.customer) || id(sub?.customer) !== id(session.customer) ||
      sub.id !== id(session.subscription) || sub.status !== 'canceled' ||
      ['type', 'user_id', 'vip_intro_offer', 'checkout_request_id', 'checkout_intent_hash']
        .some((key) => sub.metadata?.[key] !== meta[key])) return false;

  const refunds = await stripe.refunds.list({ charge, limit: 100 });
  return refunds.has_more === false && refunds.data.some((refund) =>
    refund.status === 'succeeded' && refund.amount === cents && refund.currency === 'usd' &&
    id(refund.charge) === charge && refund.metadata?.stripe_invoice_id === invoice.id &&
    refund.metadata.stripe_subscription_id === sub.id &&
    refund.metadata.smarter_poker_reason === VIP_DISCOUNTED_ADMISSION_DENIALS.cardReused);
}

export async function refundedIntroSession(stripe, subscription, charge = null) {
  if (!subscription) return null;
  const sessions = await stripe.checkout.sessions.list({ subscription, limit: 2 });
  if (sessions.has_more !== false || sessions.data.length !== 1) return null;
  const [session] = sessions.data;
  return id(session.subscription) === subscription && await verifiedIntroRefund(stripe, session, charge)
    ? session : null;
}

// The issuing webhook or a later explicit checkout attempt may arrive first.
// Zero matches means the claim is already gone or belongs to a different attempt.
export async function releaseRefundedIntro(db, session) {
  const { error } = await db.from('vip_subscription_checkout_claims').delete()
    .eq('state', 'open')
    .eq('user_id', session.metadata.user_id)
    .eq('request_id', session.metadata.checkout_request_id)
    .eq('intent_hash', session.metadata.checkout_intent_hash)
    .eq('session_id', session.id);
  if (error) throw error;
}
