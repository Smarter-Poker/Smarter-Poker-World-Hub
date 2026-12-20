import { VIP_INTRO_OFFER, isVipIntroSubscription } from '../store/vipIntroOffer.mjs';
import { VIP_SIGNUP_PROMO } from '../store/vipSignupPromo.mjs';
import { fullVipPrice } from '../store/vipPromoAwards.mjs';
import { vipAcquisitionSource } from '../store/vipCheckoutPreflight.mjs';
import { verifiedIntroRefund } from '../store/vipIntroRefund.mjs';

const DAY = 86400000;
const LIMIT = 400;
const reference = (value) => value?.slice(-12);
const id = (value) => typeof value === 'string' ? value : value?.id;
const sum = (rows, field) => rows.reduce((n, row) => n + row[field], 0);
const by = (rows, key) => new Map(rows.map(row => [row[key], row]));
const known = (value, options) => options.includes(value) ? value : 'Other';
const reasons = ['not_using', 'too_expensive', 'found_alternative', 'missing_features', 'technical_issues'];
const vipOwner = (item) => item?.metadata?.type === 'subscription' &&
  ['monthly', 'yearly'].includes(item.metadata.vip_tier) && item.metadata.user_id;
const paidStatus = (row, now) => {
  if (['canceled', 'cancelled'].includes(row.status)) return 'Canceled';
  if (['unpaid', 'past_due'].includes(row.status)) return 'Past Due';
  if (row.status === 'expired' || Date.parse(row.current_period_end) <= now) return 'Expired';
  return row.status === 'active' && Date.parse(row.current_period_end) > now ? 'Active' : 'Review';
};

export function validVipLookup(query) {
  return typeof query === 'string' && query.length <= 128 && !/[\x00-\x1f\x7f]/.test(query);
}

function cohorts(purchases, key, now) {
  const groups = new Map();
  for (const history of purchases.values()) {
    const label = key(history[0]);
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(history);
  }
  return Array.from(groups, ([label, members]) => {
    const net = members.flat().map(row => row.net);
    const retained = [30, 60, 90, 180, 365].map(day => {
      const target = history => history[0].start + day * DAY;
      const mature = members.filter(history => target(history) <= now);
      const covered = mature.filter(history => history.some(row =>
        row.start <= target(history) && row.end > target(history)));
      return [covered.length, mature.length];
    });
    return { label, members: members.length, net: net.includes(null) ? null : net.reduce((a, b) => a + b, 0), retained };
  });
}

// Report paid periods independently of the current subscription row. That row
// can be reused on a comeback and a profile can have a pre-existing VIP term.
export function vipReport({ invoices, sessions, subscriptions, profiles, signup, renewal, grants,
  reused = new Set(), query = '', now = Date.now() }) {
  const orders = by(subscriptions, 'stripe_subscription_id');
  const players = by(profiles, 'id');
  const awards = by([...signup, ...renewal], 'stripe_invoice_id');
  const initial = by(sessions.filter(row => row.subscription && vipOwner(row)), 'subscription');
  const paid = [];
  const history = new Map();
  let unverifiable = 0;
  for (const invoice of [...by(invoices, 'id').values()].sort((a, b) => a.created - b.created)) {
    const sub = invoice.subscription;
    if (!vipOwner(sub) || invoice.status !== 'paid' || !invoice.amount_paid) continue;
    const user = sub.metadata.user_id;
    const charge = invoice.charge;
    const gross = invoice.amount_paid;
    if (!id(charge) || !invoice.paid || invoice.paid_out_of_band || !Number.isSafeInteger(gross) ||
      charge.status !== 'succeeded' || !charge.paid || !charge.captured || charge.amount !== gross ||
      charge.amount_captured !== gross || id(charge.invoice) !== invoice.id ||
      !id(invoice.payment_intent) || id(charge.payment_intent) !== id(invoice.payment_intent) ||
      !id(invoice.customer) || id(invoice.customer) !== id(charge.customer) ||
      id(invoice.customer) !== id(sub.customer) || charge.currency !== 'usd' || invoice.currency !== 'usd' ||
      typeof charge.disputed !== 'boolean' || !Number.isInteger(charge.amount_refunded) || charge.amount_refunded < 0 || charge.amount_refunded > gross) {
      unverifiable++;
      continue;
    }
    const refund = charge.amount_refunded;
    const disputed = charge.disputed;
    const balance = charge.balance_transaction;
    const fee = balance?.currency === 'usd' && Number.isInteger(balance.fee) ? balance.fee : null;
    const intro = invoice.billing_reason === 'subscription_create' && isVipIntroSubscription(sub) &&
      gross === VIP_INTRO_OFFER.firstPeriodCents;
    const cycle = invoice.billing_reason === 'subscription_cycle' &&
      fullVipPrice(sub.metadata.vip_tier, sub, gross);
    const period = invoice.lines?.data?.find(line => line.type === 'subscription' && !line.proration)?.period;
    const start = period?.start * 1000;
    const end = period?.end * 1000;
    const order = orders.get(sub.id);
    const award = awards.get(invoice.id);
    const match = award && award.user_id === user && award.stripe_subscription_id === sub.id &&
      Number(award.amount_paid_cents) === gross;
    const eligible = match && !refund && !disputed && award.reversed_at === null;
    const chips = eligible && (intro ? award.chips_status === 'granted' && award.chips_detail?.success === true :
      cycle && ['granted', 'awarded', 'already_awarded'].includes(award.status))
      ? Number(intro ? award.chips_detail?.amount : award.chips) : 0;
    const diamonds = eligible && (intro ? award.diamonds_status === 'granted' : cycle && award.stipend_reference_id)
      ? Number(award.diamonds) : 0;
    const issues = [];
    if (refund || disputed) {
      if (award && !award.reversed_at) issues.push('Reversal With Award');
    } else {
      if (!(start < end)) issues.push('Unknown Period');
      if (order && (order.user_id !== user || order.stripe_customer_id !== id(sub.customer))) issues.push('Order Mismatch');
      if (end > now && (!order || order.status !== 'active' || !(Date.parse(order.current_period_end) >= end) ||
        !players.get(user)?.is_vip || (players.get(user)?.vip_tier !== 'lifetime' &&
          !(Date.parse(players.get(user)?.vip_expires_at) >= end)))) issues.push('Check VIP Access');
      if (intro || cycle) {
        if (!match) issues.push(award ? 'Award Mismatch' : 'Missing Award');
        else if (award.reversed_at) issues.push('Reversed Award');
        else {
          if (chips !== (intro ? VIP_SIGNUP_PROMO.chips : VIP_SIGNUP_PROMO.renewalChips)) issues.push(
            award.chips_status === 'phone_not_verified' ? 'Verify Phone' :
            award.chips_status === 'waiting_for_club_join' ? 'Join Club' : 'Check Chips');
          if (diamonds !== (intro ? VIP_SIGNUP_PROMO.diamonds : VIP_SIGNUP_PROMO.renewalDiamonds)) issues.push('Check Diamonds');
        }
      }
    }
    const row = {
      user, sub: sub.id, invoice: invoice.id, charge: charge.id, session: initial.get(sub.id)?.id,
      paidAt: (invoice.status_transitions?.paid_at || invoice.created) * 1000, start, end,
      source: sub.metadata.vip_acquisition_source ? (vipAcquisitionSource(sub.metadata.vip_acquisition_source) || 'Other') : 'Unknown',
      type: intro ? '$1 Intro' : cycle ? (sub.metadata.vip_tier === 'monthly' ? 'Monthly Renewal' : 'Yearly Renewal') : 'Other VIP',
      gross, fee, refund, disputed, net: fee === null || disputed ? null : gross - refund - fee,
      outcome: disputed ? 'Disputed' : refund === gross && reused.has(invoice.id) ? 'Reuse Refunded' :
        refund === gross ? 'Refunded' : refund ? 'Partial Refund' : 'Paid',
      chips, diamonds, issues, reversed: Boolean(award?.reversed_at)
    };
    paid.push(row);
    if (!refund && !disputed && !award?.reversed_at && start < end) {
      if (!history.has(user)) history.set(user, []);
      history.get(user).push(row);
    }
  }
  const intro = paid.filter(row => row.type === '$1 Intro');
  const due = intro.filter(row => row.outcome === 'Paid' && !row.reversed && row.end <= now);
  const renewed = due.filter(row => history.get(row.user)?.some(next => next.sub === row.sub &&
    next.type === 'Monthly Renewal' && next.start === row.end));
  const statuses = {};
  const cancellations = {};
  let mrr = 0;
  for (const order of subscriptions) {
    const status = paidStatus(order, now);
    statuses[status] = (statuses[status] || 0) + 1;
    if (order.cancel_at_period_end || status === 'Canceled' || order.cancel_reason) {
      const reason = order.cancel_reason ? known(order.cancel_reason, reasons) : 'Unspecified';
      cancellations[reason] = (cancellations[reason] || 0) + 1;
    }
    if (status === 'Active' && !order.cancel_at_period_end) {
      mrr += order.price_usd > 0 ? Number(order.price_usd) * 100 / (order.tier === 'yearly' ? 12 : 1) : NaN;
    }
  }

  const refs = new Set();
  if (query) {
    for (const order of subscriptions) if (query === order.id || query === order.stripe_subscription_id) refs.add(order.user_id);
    for (const row of paid) if ([row.invoice, row.charge, row.session].some(value => value === query || reference(value) === query)) refs.add(row.user);
    for (const session of sessions) if (vipOwner(session) && [session.id, reference(session.id)].includes(query)) refs.add(session.metadata.user_id);
    for (const player of profiles) if (player.username?.toLowerCase() === query.toLowerCase()) refs.add(player.id);
  }
  const describe = row => ({
    invoice: reference(row.invoice), checkout: reference(row.session), paidAt: row.paidAt, end: row.end || null,
    type: row.type, gross: row.gross, refund: row.refund, outcome: row.outcome, chips: row.chips,
    diamonds: row.diamonds, issues: row.issues
  });
  let results = null;
  if (refs.size === 1) {
    const [user] = refs;
    const player = players.get(user);
    results = {
      name: player?.username || 'Unavailable', vip: player?.is_vip ?? null, expires: player?.vip_expires_at,
      subscriptions: subscriptions.filter(row => row.user_id === user).map(row => ({
        status: paidStatus(row, now), end: row.current_period_end, cancel: row.cancel_at_period_end
      })),
      payments: paid.filter(row => row.user === user).map(describe),
      sessions: sessions.filter(row => vipOwner(row) === user).map(row => ({
        reference: reference(row.id), date: row.created * 1000, status: row.status, payment: row.payment_status
      }))
    };
  }
  const checkouts = sessions.filter(row => vipOwner(row) && row.metadata.vip_intro_offer === VIP_INTRO_OFFER.metadataValue);
  // A checkout can say paid even when the invoice could not be verified.
  // Keep these separate from charged sales until the ownership chain matches.
  const verified = by(paid, 'invoice');
  const unmatched = checkouts.filter(session => {
    if (session.payment_status !== 'paid') return false;
    const row = verified.get(id(session.invoice));
    return !row || row.user !== vipOwner(session) || row.sub !== id(session.subscription);
  });
  const granted = new Set(paid.filter(row => row.chips > 0).map(row => row.invoice));
  const linked = grants.filter(row => granted.has(row.invoice));
  const alerts = paid.filter(row => row.issues.length);
  return {
    now, statuses, cancellations, mrr: Number.isFinite(mrr) ? Math.round(mrr) : null,
    canceling: subscriptions.filter(row => row.cancel_at_period_end && paidStatus(row, now) === 'Active').length,
    invoices: paid.length, gross: sum(paid, 'gross'), refunds: sum(paid, 'refund'),
    fees: paid.some(row => row.fee === null) ? null : sum(paid, 'fee'),
    net: paid.some(row => row.net === null) ? null : sum(paid, 'net'),
    refunded: paid.filter(row => row.refund > 0).length, disputed: paid.filter(row => row.disputed).length,
    chips: sum(paid, 'chips'), diamonds: sum(paid, 'diamonds'),
    linked: sum(linked, 'amount'), used: sum(linked, 'used'),
    intro: intro.length, introRefunds: intro.filter(row => row.refund > 0).length, delivered: intro.filter(row => row.outcome === 'Paid' && !row.issues.length).length,
    unmatched: unmatched.map(session => reference(session.id)),
    reused: intro.filter(row => row.outcome === 'Reuse Refunded').length, attempts: checkouts.length, expired: checkouts.filter(row => row.status === 'expired').length,
    open: checkouts.filter(row => row.status === 'open').length,
    renewal: [renewed.length, due.length], members: history.size, unverifiable,
    months: cohorts(history, row => new Date(row.start).toISOString().slice(0, 7), now),
    channels: cohorts(history, row => row.source, now),
    alerts: alerts.map(describe), ambiguous: refs.size > 1, results
  };
}

async function records(request) {
  const { data, error } = await request;
  if (error || !Array.isArray(data)) throw new Error('VIP Records Unavailable');
  return data;
}

async function count(request) {
  const result = await request;
  return result.error ? null : result.count;
}

async function matching(db, table, fields, column, values, signal) {
  const keys = [...new Set(values.filter(Boolean))];
  const rows = [];
  for (let i = 0; i < keys.length; i += 70) {
    rows.push(...await records(db.from(table).select(fields)
      .in(column, keys.slice(i, i + 70)).abortSignal(signal)));
  }
  return rows;
}

async function readUsage(db, awards, signal) {
  const op = award => award.op_id || award.chips_detail?.op_id;
  const ledger = await matching(db, 'chip_ledger', 'id,correlation_id,status,category', 'correlation_id',
    awards.map(op), signal);
  const ids = by(ledger.filter(row => row.status === 'posted' && row.category === 'promo'), 'correlation_id');
  const owners = new Map(awards.map(row => [row.chips_detail?.chip_ledger_id || ids.get(op(row))?.id, row]));
  const grants = await matching(db, 'ca_promo_play_through_grants', 'source_ledger_id,user_id,amount,remaining,close_reason',
    'source_ledger_id', [...owners.keys()], signal);
  return grants.filter(row => owners.get(row.source_ledger_id)?.user_id === row.user_id)
    .map(row => ({ invoice: owners.get(row.source_ledger_id).stripe_invoice_id, amount: Number(row.amount), used: !row.close_reason || row.close_reason === 'spent' ?
      Number(row.amount) - Number(row.remaining) : 0 }));
}

// Explicit bounded snapshots. Never mutate a payment or replay fulfillment from
// a support lookup. A cap is visible to the operator, as are missing fee records.
export async function loadVipOperations({ db, stripe, query = '', now = Date.now() }) {
  const signal = AbortSignal.timeout(20000);
  const list = request => request.autoPagingToArray({ limit: LIMIT + 1 });
  const read = (table, fields) => db.from(table).select(fields).order('created_at', { ascending: false }).limit(LIMIT + 1);
  const head = table => db.from(table).select('*', { count: 'exact', head: true });
  const since = new Date(now - 30 * DAY).toISOString();
  const activity = vip => count(head('profiles').eq('is_vip', vip).gte('last_active', since).abortSignal(signal));
  const [invoices, sessions, subscriptions, unresolved, vipActive, otherActive, failures] = await Promise.all([
    list(stripe.invoices.list({ limit: 100, status: 'paid', expand: ['data.subscription', 'data.charge.balance_transaction'] })),
    list(stripe.checkout.sessions.list({ limit: 100 })),
    records(read('vip_subscriptions', 'id,user_id,stripe_subscription_id,stripe_customer_id,status,current_period_end,tier,price_usd,cancel_reason,cancel_at_period_end')
      .like('stripe_subscription_id', 'sub_%').abortSignal(signal)),
    count(head('financial_alerts').eq('resolved', false).ilike('source', '%vip%').abortSignal(signal)),
    activity(true), activity(false),
    count(head('marketplace_funnel_events').eq('route', 'vip').eq('event_name', 'store_checkout_failed')
      .gte('created_at', since).abortSignal(signal))
  ]);
  const capped = [invoices, sessions, subscriptions].some(rows => rows.length > LIMIT);
  const payments = invoices.filter(row => vipOwner(row.subscription));
  const ids = payments.map(row => row.id);
  const refunded = payments.filter(row => row.charge?.amount_refunded === VIP_INTRO_OFFER.firstPeriodCents &&
    row.billing_reason === 'subscription_create' && isVipIntroSubscription(row.subscription));
  const attempts = by(sessions.filter(vipOwner), 'subscription');
  const users = [...subscriptions.map(row => row.user_id), ...payments.map(row => vipOwner(row.subscription)),
    ...sessions.map(vipOwner)].filter(user => typeof user === 'string' &&
    /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(user));
  const fields = 'user_id,stripe_invoice_id,stripe_subscription_id,amount_paid_cents,reversed_at';
  const [profiles, signup, renewal, reasonsVerified] = await Promise.all([
    matching(db, 'profiles', 'id,username,is_vip,vip_expires_at,vip_tier', 'id', users, signal),
    matching(db, 'vip_signup_promo_awards', fields + ',chips_detail,chips_status,diamonds,diamonds_status', 'stripe_invoice_id', ids, signal),
    matching(db, 'vip_renewal_promo_awards', fields + ',op_id,status,chips,diamonds,stipend_reference_id', 'stripe_invoice_id', ids, signal),
    Promise.all(refunded.slice(0, 10).map(async row => {
      const session = attempts.get(row.subscription.id);
      return session?.invoice === row.id && await verifiedIntroRefund(stripe, session, row.charge.id) ? row.id : null;
    }))
  ]);
  const grants = await readUsage(db, [...signup, ...renewal], signal);
  const report = vipReport({ invoices: payments, sessions, subscriptions, profiles, signup, renewal, grants,
    reused: new Set(reasonsVerified.filter(Boolean)), query: query.trim(), now });
  return { ...report, capped, unresolved, vipActive, otherActive, failures, refundReviewLimited: refunded.length > 10 };
}
