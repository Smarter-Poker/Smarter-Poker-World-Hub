import { applyVipPromoAward, vipPromoAwardFor, vipPaymentModeMatches, withVipInvoiceCharge } from './vipPromoAwards.mjs';
import { readVipRewardPostings } from './vipRewardPostings.mjs';
import { BLOCKING_RECURRING_VIP_STATUSES } from './vipPurchaseGuards.mjs';

const id = value => typeof value === 'string' ? value : value?.id;
const empty = status => ({ status, kind: null, chips: 0, diamonds: 0 });

async function read(request) {
  const { data, error } = await request;
  if (error) throw error;
  return data;
}

// Verify ledger postings, including the original cashier credit on historical signups.
// Never infer payment from VIP status, a wallet balance, or a previous month's award.
async function receipt(db, userId, invoice, kind) {
  const signup = kind === 'signup';
  const table = signup ? 'vip_signup_promo_awards' : 'vip_renewal_promo_awards';
  const fields = signup ? 'chips_status,chips_detail,diamonds_status,diamonds_detail' : 'status,chips,op_id,stipend_reference_id';
  const award = await read(db.from(table).select('reversed_at,diamonds,' + fields)
    .eq('user_id', userId).eq('stripe_subscription_id', id(invoice.subscription))
    .eq('stripe_invoice_id', invoice.id).eq('amount_paid_cents', invoice.amount_paid).maybeSingle());
  if (award?.reversed_at) return empty('reversed');
  if (award?.reversed_at !== null) return empty('pending');
  return readVipRewardPostings(db, userId, award, kind);
}

export async function checkCurrentVipRewards(db, stripe, userId, now = Date.now()) {
  if (!userId) return empty('unavailable');
  const [profile, cards] = await Promise.all([
    read(db.from('profiles').select('stripe_customer_id,is_vip,vip_tier,vip_expires_at').eq('id', userId).maybeSingle()),
    read(db.from('vip_subscriptions')
      .select('stripe_subscription_id,stripe_customer_id,tier,status,current_period_start,current_period_end')
      .eq('user_id', userId).like('stripe_subscription_id', 'sub_%')
      // in-list: bounded by the six frozen server-side subscription statuses in vipPurchaseGuards.
      .in('status', BLOCKING_RECURRING_VIP_STATUSES).limit(2)),
  ]);
  const card = cards?.[0];
  if (cards?.length !== 1 || !/^sub_[a-z0-9]+$/i.test(card?.stripe_subscription_id) ||
      !/^cus_[a-z0-9]+$/i.test(profile?.stripe_customer_id) ||
      profile.stripe_customer_id !== card.stripe_customer_id) return empty('unavailable');
  const start = Date.parse(card.current_period_start);
  const end = Date.parse(card.current_period_end);
  if (card.status !== 'active' || !(start <= now && now < end) || profile.is_vip !== true ||
      (profile.vip_tier !== 'lifetime' && !(Date.parse(profile.vip_expires_at) >= end))) return empty('pending');
  const sub = await stripe.subscriptions.retrieve(card.stripe_subscription_id);
  if (sub?.id !== card.stripe_subscription_id || id(sub.customer) !== card.stripe_customer_id ||
      sub.metadata?.user_id !== userId || sub.metadata.type !== 'subscription' || sub.metadata.venue_id ||
      sub.metadata.vip_tier !== card.tier || !vipPaymentModeMatches(sub)) return empty('unavailable');
  if (sub.status !== 'active' || sub.current_period_start * 1000 !== start ||
      sub.current_period_end * 1000 !== end || !/^in_[a-z0-9]+$/i.test(id(sub.latest_invoice))) return empty('pending');
  const raw = await stripe.invoices.retrieve(id(sub.latest_invoice), { expand: ['charge'] });
  if (raw?.id !== id(sub.latest_invoice) || id(raw.subscription) !== sub.id ||
      id(raw.customer) !== card.stripe_customer_id || !vipPaymentModeMatches(sub, raw)) return empty('unavailable');
  const invoice = await withVipInvoiceCharge(stripe, raw);
  if (invoice.charge?.refunded || invoice.charge?.amount_refunded > 0 || invoice.charge?.disputed) return empty('reversed');
  if (invoice.status !== 'paid' || !invoice.paid) return empty('pending');
  const outcome = { projected: true, userId, subscription: sub, tier: card.tier, status: card.status };
  const award = vipPromoAwardFor(outcome, invoice);
  if (!award) return empty('unavailable');
  // Use the webhook's single atomic settlement, including its owner and period recheck under lock.
  // No new admission, subscription update, credit calculation or charge is possible here.
  const result = await applyVipPromoAward(db, outcome, invoice);
  if (result.status === 'payment_reversed') return empty('reversed');
  if (result.kind !== award.kind) return empty('unavailable');
  return receipt(db, userId, invoice, award.kind);
}
