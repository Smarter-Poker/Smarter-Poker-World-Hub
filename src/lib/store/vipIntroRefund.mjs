import { withVipInvoiceCharge } from './vipPromoAwards.mjs';
import { VIP_INTRO_OFFER } from './vipIntroOffer.mjs';
import { VIP_DISCOUNTED_ADMISSION_DENIALS } from './vipDiscountedAdmission.mjs';

const id = (value) => typeof value === 'string' ? value : value?.id;
const cents = VIP_INTRO_OFFER.firstPeriodCents;

// A paid Checkout Session stays paid after compensation. Never infer a refund
// from a missing ledger row, a cancellation, or the return URL.
export async function verifiedIntroRefundReason(stripe, session, expectedCharge = null) {
  const meta = session?.metadata;
  if (session?.mode !== 'subscription' || meta?.type !== 'subscription' ||
      meta.vip_intro_offer !== VIP_INTRO_OFFER.metadataValue ||
      !meta.user_id || !meta.checkout_request_id || !meta.checkout_intent_hash ||
      session.status !== 'complete' || session.payment_status !== 'paid' ||
      session.amount_total !== cents || session.currency !== 'usd' ||
      !session.id || !id(session.customer) || !id(session.invoice) || !id(session.subscription)) return null;

  const invoice = await stripe.invoices.retrieve(id(session.invoice), { expand: ['subscription'] });
  const sub = invoice?.subscription;
  if (invoice?.id !== id(session.invoice) || invoice.billing_reason !== 'subscription_create' ||
      invoice.paid !== true || invoice.amount_paid !== cents || invoice.currency !== 'usd' ||
      id(invoice.customer) !== id(session.customer) || id(sub?.customer) !== id(session.customer) ||
      sub.id !== id(session.subscription) || sub.status !== 'canceled' ||
      ['type', 'user_id', 'vip_intro_offer', 'checkout_request_id', 'checkout_intent_hash']
        .some((key) => sub.metadata?.[key] !== meta[key])) return null;

  const charge = id((await withVipInvoiceCharge(stripe, invoice)).charge);
  if (!charge || (expectedCharge && expectedCharge !== charge)) return null;
  const refunds = await stripe.refunds.list({ charge, limit: 100 });
  if (refunds.has_more !== false || !Array.isArray(refunds.data)) return null;
  const successful = refunds.data.filter(refund => refund.status === 'succeeded');
  if (successful.length !== 1) return null;
  const [refund] = successful;
  if (refund.amount !== cents || refund.currency !== 'usd' || id(refund.charge) !== charge ||
      refund.metadata?.stripe_invoice_id !== invoice.id ||
      refund.metadata?.stripe_subscription_id !== sub.id) return null;
  const reason = refund.metadata.smarter_poker_reason;
  if (reason === VIP_DISCOUNTED_ADMISSION_DENIALS.cardReused || reason === VIP_DISCOUNTED_ADMISSION_DENIALS.prepaidCard) return 'card_reused';
  return reason === 'vip_acquisition_overlap' ? 'overlap' : null;
}

// Claim release and card-reuse reporting must never treat an overlapping
// subscription as permission to retry a discounted purchase.
export async function verifiedIntroRefund(stripe, session, expectedCharge = null) {
  return (await verifiedIntroRefundReason(stripe, session, expectedCharge)) === 'card_reused';
}

export async function compensatedIntro(stripe, subscription, charge = null) {
  if (!subscription) return null;
  const sessions = await stripe.checkout.sessions.list({ subscription, limit: 2 });
  if (sessions.has_more !== false || sessions.data.length !== 1) return null;
  const [session] = sessions.data;
  if (id(session.subscription) !== subscription) return null;
  const reason = await verifiedIntroRefundReason(stripe, session, charge);
  return reason ? { reason, session } : null;
}

export async function refundedIntroSession(stripe, subscription, charge = null) {
  const verified = await compensatedIntro(stripe, subscription, charge);
  return verified?.reason === 'card_reused' ? verified.session : null;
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
