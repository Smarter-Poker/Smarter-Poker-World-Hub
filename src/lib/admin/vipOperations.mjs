import { VIP_INTRO_OFFER, isVipIntroSubscription } from '../store/vipIntroOffer.mjs';
import { VIP_SIGNUP_PROMO } from '../store/vipSignupPromo.mjs';
import { fullVipPrice, verifiedVipIntentCharge } from '../store/vipPromoAwards.mjs';
import { vipAcquisitionSource } from '../store/vipCheckoutPreflight.mjs';
import { indexAwards, reference, buildVipReview } from './vipOperationsReview.mjs';
import { verifiedIntroRefund } from '../store/vipIntroRefund.mjs';

const DAY = 86400000;
const LIMIT = 400;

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

// A subscription's current price and dates may reflect later renewals or a
// plan switch. Only the historical invoice line can establish a paid term.
function historicalPeriod(invoice, line, tier, intro) {
  const { start, end } = line?.period || {};
  const paid = invoice.status_transitions?.paid_at;
  const price = line?.price;
  return Number.isSafeInteger(start) && start > 0 && Number.isSafeInteger(end) && end <= 8640000000000 &&
    Number.isSafeInteger(paid) && start <= paid && paid < end &&
    line.proration === false && line.quantity === 1 && id(line.subscription) === invoice.subscription.id &&
    price?.id && price.currency === 'usd' && price.unit_amount === line.amount &&
    price.recurring?.interval === (tier === 'monthly' ? 'month' : 'year') && price.recurring.interval_count === 1 &&
    (!intro || (tier === VIP_INTRO_OFFER.plan && line.amount === VIP_INTRO_OFFER.regularCents))
    ? line.period : null;
}

// Keep both sides of an ambiguous payment out of verified cash. Repeated
// pagination of the same invoice is already deduplicated by its provider ID.
function repeatedInvoices(rows, keys) {
  const first = new Map();
  const repeated = new Set();
  for (const row of rows) {
    for (const key of keys(row)) {
      if (!key) continue;
      if (first.has(key)) {
        repeated.add(first.get(key));
        repeated.add(row.id);
      } else first.set(key, row.id);
    }
  }
  return repeated;
}

function vipCheckouts(sessions) {
  return [...by(sessions.filter(vipOwner), 'id').values()].map(row => ({
    ...row, invoice: id(row.invoice), subscription: id(row.subscription), customer: id(row.customer),
  }));
}

// An invoice can have only one originating checkout. Never attach it to a
// later renewal or pick a winner when two distinct paid sessions claim it.
function uniquePaidCheckouts(sessions) {
  const matches = new Map();
  for (const session of sessions) {
    if (!session.invoice || session.payment_status !== 'paid') continue;
    matches.set(session.invoice, matches.has(session.invoice) ? null : session);
  }
  return matches;
}

function linkCheckouts(sessions, paid) {
  const initial = by(paid.filter(row => row.initial), 'invoice');
  for (const [invoice, session] of uniquePaidCheckouts(sessions)) {
    const row = initial.get(invoice);
    if (!row || !session?.id || row.user !== vipOwner(session) || row.sub !== session.subscription ||
        row.customer !== session.customer || session.mode !== 'subscription' || session.status !== 'complete' ||
        session.currency !== 'usd' || session.amount_total !== row.gross ||
        (session.metadata.vip_intro_offer === VIP_INTRO_OFFER.metadataValue) !== (row.type === '$1 Intro')) continue;
    row.session = session.id;
  }
  return sessions.filter(session => session.metadata.vip_intro_offer === VIP_INTRO_OFFER.metadataValue &&
    session.payment_status === 'paid' && (!session.id || initial.get(session.invoice)?.session !== session.id));
}

// Report paid periods independently of the current subscription row. That row
// can be reused when a member resubscribes and a profile can have a pre-existing VIP term.
export function vipReport({ invoices, sessions, subscriptions, profiles, signup, renewal, grants,
  reused = new Set(), support = null, partial = {}, query = '', now = Date.now() }) {
  const orders = by(subscriptions, 'stripe_subscription_id');
  const players = by(profiles, 'id');
  const awards = indexAwards(signup, renewal);
  // A lost metadata field must not erase a known VIP charge from review.
  const provider = [...by(invoices.filter(row => vipOwner(row.subscription) || vipOwner(row.subscription_details) ||
    (id(row.subscription) && orders.has(id(row.subscription))) || awards.byInvoice.has(row.id)), 'id').values()];
  const repeatedPayments = repeatedInvoices(provider.filter(row => row.status === 'paid' && row.amount_paid > 0),
    row => [id(row.charge), id(row.payment_intent)]);
  const vipSessions = vipCheckouts(sessions);
  const paid = [];
  const history = new Map();
  let unverifiable = 0;
  for (const invoice of provider.sort((a, b) => a.created - b.created)) {
    const sub = invoice.subscription;
    if (invoice.status !== 'paid' || !invoice.amount_paid) continue;
    if (!vipOwner(sub) || repeatedPayments.has(invoice.id)) {
      unverifiable++;
      continue;
    }
    const user = sub.metadata.user_id;
    const charge = invoice.charge;
    const gross = invoice.amount_paid;
    const paidAt = invoice.status_transitions?.paid_at ?? invoice.created;
    if (!Number.isSafeInteger(paidAt) || paidAt <= 0 || paidAt > 8640000000000 ||
      !id(sub) || !id(invoice) || (invoice.subscription_details?.metadata?.user_id && invoice.subscription_details.metadata.user_id !== user) ||
      !id(charge) || !invoice.paid || invoice.paid_out_of_band || !Number.isSafeInteger(gross) ||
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
    // The current plan can have changed since the billed period.
    const lines = invoice.lines?.data?.filter(line => line.type === 'subscription' && !line.proration) || [];
    const line = lines.length === 1 && invoice.lines?.has_more === false ? lines[0] : null;
    const interval = line?.price?.recurring?.interval;
    const tier = interval === 'year' ? 'yearly' : interval === 'month' ? 'monthly' : sub.metadata.vip_tier;
    const period = historicalPeriod(invoice, line, tier, intro);
    const billedSubscription = { items: { data: [{ price: line?.price }] } };
    const cycle = invoice.billing_reason === 'subscription_cycle' && fullVipPrice(tier, billedSubscription, gross);
    const start = period?.start * 1000;
    const end = period?.end * 1000;
    const order = orders.get(sub.id);
    const award = awards.byInvoice.get(invoice.id);
    const match = award && !awards.duplicate.has(invoice.id) && awards.signups.has(award) === intro && award.user_id === user && award.stripe_subscription_id === sub.id &&
      Number(award.amount_paid_cents) === gross;
    const eligible = match && !refund && !disputed && award.reversed_at === null;
    const chips = eligible && award.postedChips === 1 && (intro ? award.chips_status === 'granted' && award.chips_detail?.success === true :
      cycle && ['granted', 'awarded', 'already_awarded'].includes(award.status))
      ? Number(intro ? award.chips_detail?.amount : award.chips) : 0;
    const diamonds = eligible && award.postedDiamonds === 1 && (intro ? award.diamonds_status === 'granted' : cycle && award.stipend_reference_id)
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
        if (awards.duplicate.has(invoice.id)) issues.push('Duplicate Award Evidence');
        else if (!match) issues.push(award ? 'Award Mismatch' : 'Missing Award');
        else if (award.reversed_at) issues.push('Reversed Award');
        else {
          if (intro ? [award.chips_status, award.diamonds_status].includes('pending') : award.status === 'pending')
            issues.push('Award Pending');
          if (award.postedChips > 1 || award.postedDiamonds > 1) issues.push('Duplicate Wallet Credits');
          if ((award.chips_status === 'granted' || award.status === 'awarded') && !award.postedChips)
            issues.push('Chip Ledger Match Missing');
          if ((award.diamonds_status === 'granted' || award.stipend_reference_id) && !award.postedDiamonds)
            issues.push('Diamond Ledger Match Missing');
          if (chips !== (intro ? VIP_SIGNUP_PROMO.chips : VIP_SIGNUP_PROMO.renewalChips)) issues.push(
            award.chips_status === 'phone_not_verified' ? 'Verify Phone' :
            award.chips_status === 'waiting_for_club_join' ? 'Join Club' : 'Check Chips');
          if (diamonds !== (intro ? VIP_SIGNUP_PROMO.diamonds : VIP_SIGNUP_PROMO.renewalDiamonds)) issues.push('Check Diamonds');
        }
      }
    }
    if (!cycle && invoice.billing_reason === 'subscription_cycle') issues.push('Review Renewal Price');
    if (award && !intro && !cycle) issues.push('Award On Unrecognized Invoice');
    const row = {
      cycle, user, sub: sub.id, invoice: invoice.id, charge: charge.id, intent: id(invoice.payment_intent), customer: id(invoice.customer), initial: invoice.billing_reason === 'subscription_create',
      paidAt: paidAt * 1000, start, end,
      source: sub.metadata.vip_acquisition_source ? (vipAcquisitionSource(sub.metadata.vip_acquisition_source) || 'Other') : 'Unknown',
      type: intro ? '$1 Intro' : cycle ? (tier === 'monthly' ? 'Monthly Renewal' : 'Yearly Renewal') : 'Other VIP',
      gross, fee, refund, disputed, net: fee === null || disputed ? null : gross - refund - fee,
      outcome: disputed ? 'Disputed' : refund === gross && reused.has(invoice.id) ? 'Reuse Refunded' :
        refund === gross ? 'Refunded' : refund ? 'Partial Refund' : 'Paid',
      chips, diamonds, issues, reversed: Boolean(award?.reversed_at)
    };
    paid.push(row);
  }
  // Distinct captured payments are real cash even when they claim one term.
  // Require review before using either to infer retention or a conversion.
  const terms = paid.filter(row => row.outcome === 'Paid' && !row.reversed && row.start < row.end &&
    (row.initial || row.cycle));
  const repeatedTerms = repeatedInvoices(terms.map(row => ({ id: row.invoice, sub: row.sub, start: row.start })),
    row => [row.sub + ':' + row.start]);
  for (const row of paid) {
    if (repeatedTerms.has(row.invoice)) row.issues.push('Multiple Payments For One Term');
    else if (row.outcome === 'Paid' && !row.reversed && row.start < row.end) {
      if (!history.has(row.user)) history.set(row.user, []);
      history.get(row.user).push(row);
    }
  }
  const intro = paid.filter(row => row.type === '$1 Intro');
  const due = intro.filter(row => row.outcome === 'Paid' && !row.reversed && !repeatedTerms.has(row.invoice) && row.end <= now);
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

  const checkouts = vipSessions.filter(row => row.metadata.vip_intro_offer === VIP_INTRO_OFFER.metadataValue);
  const unmatched = linkCheckouts(vipSessions, paid);
  const refs = new Set();
  if (query) {
    for (const order of subscriptions) if ([order.id, order.stripe_subscription_id, reference(order.stripe_subscription_id)].includes(query)) refs.add(order.user_id);
    for (const row of [...signup, ...renewal]) {
      if ([row.stripe_invoice_id, reference(row.stripe_invoice_id)].includes(query)) refs.add(row.user_id);
    }
    for (const invoice of provider) {
      const owner = vipOwner(invoice.subscription);
      const subscriptionId = id(invoice.subscription);
      if (owner && [invoice.id, reference(invoice.id), subscriptionId, reference(subscriptionId)].includes(query))
        refs.add(owner);
    }
    for (const row of paid) if ([row.invoice, row.charge, row.intent, row.session].some(value => value === query || reference(value) === query)) refs.add(row.user);
    for (const session of vipSessions) if ([session.id, reference(session.id)].includes(query)) refs.add(session.metadata.user_id);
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
      sessions: vipSessions.filter(row => vipOwner(row) === user).map(row => ({
        reference: reference(row.id), date: row.created * 1000, status: row.status, payment: row.payment_status
      }))
    };
  }
  const granted = new Set(paid.filter(row => row.chips > 0).map(row => row.invoice));
  const linked = grants.filter(row => granted.has(row.invoice));
  const alerts = paid.filter(row => row.issues.length);
  const review = buildVipReview({
    now, invoices: provider, subscriptions, awards, paid, sessions: checkouts, unmatched, repeatedPayments, repeatedTerms,
    checkoutUsers: new Set(checkouts.map(vipOwner)), support, partial, owner: results ? [...refs][0] : null,
  });
  const activeLinked = linked.filter(row => row.remaining > 0);
  const grantUsers = new Set(linked.map(row => row.user).filter(Boolean));
  const usage = {
    members: grantUsers.size, membersUsing: new Set(linked.filter(row => row.user && row.used > 0).map(row => row.user)).size,
    remaining: sum(activeLinked, 'remaining'),
    closing: sum(activeLinked.filter(row => row.expires > now && row.expires <= now + 7 * DAY), 'remaining')
  };
  return {
    now, review, usage, statuses, cancellations, mrr: Number.isFinite(mrr) ? Math.round(mrr) : null,
    canceling: subscriptions.filter(row => row.cancel_at_period_end && paidStatus(row, now) === 'Active').length,
    invoices: paid.length, gross: sum(paid, 'gross'), refunds: sum(paid, 'refund'),
    fees: unverifiable || paid.some(row => row.fee === null) ? null : sum(paid, 'fee'),
    net: unverifiable || paid.some(row => row.net === null) ? null : sum(paid, 'net'),
    refunded: paid.filter(row => row.refund > 0).length, disputed: paid.filter(row => row.disputed).length,
    chips: sum(paid, 'chips'), diamonds: sum(paid, 'diamonds'),
    linked: Math.round(sum(linked, 'amount') * 100) / 100, used: Math.round(sum(linked, 'used') * 100) / 100,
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

// An award journal is a receipt, not proof a wallet entry was posted. Match
// both historic direct ledger IDs and newer operation IDs. A play-through
// record is optional and is never used to establish a credit.
async function readUsage(db, awards, signal) {
  const op = award => award.op_id || award.chips_detail?.op_id;
  const direct = award => award.chips_detail?.chip_ledger_id;
  const diamondRef = award => award.diamond_op || award.stipend_reference_id;
  const chipFields = 'id,correlation_id,status,category,amount,to_type,to_entity_id';
  const [operations, originals, diamonds] = await Promise.all([
    matching(db, 'chip_ledger', chipFields, 'correlation_id', awards.map(op), signal),
    matching(db, 'chip_ledger', chipFields, 'id', awards.map(direct), signal),
    matching(db, 'diamond_transactions', 'user_id,reference_id,transaction_type,amount',
      'reference_id', awards.map(diamondRef), signal)
  ]);
  const ledger = [...by([...operations, ...originals], 'id').values()];
  const owners = new Map();
  for (const award of awards) {
    const posted = ledger.filter(entry => (direct(award) ? entry.id === direct(award) :
      op(award) && entry.correlation_id === op(award)) && entry.status === 'posted' &&
      ['promo', 'promo_send'].includes(entry.category) && entry.to_type === 'player_wallet' &&
      entry.to_entity_id === award.user_id && Number(entry.amount) === Number(award.chips_detail?.amount ?? award.chips));
    const credits = diamonds.filter(entry => diamondRef(award) && entry.reference_id === diamondRef(award) &&
      entry.user_id === award.user_id && Number(entry.amount) === Number(award.diamonds) &&
      entry.transaction_type === (award.diamond_op ? 'mint' : 'vip_stipend'));
    award.postedChips = posted.length;
    award.postedDiamonds = credits.length;
    if (posted.length === 1) {
      // Legacy direct ledger references and newer correlation references
      // can resolve to the very same posted entry.
      award.postedLedgerId = posted[0].id;
      owners.set(posted[0].id, award);
    }
  }
  const grants = await matching(db, 'ca_promo_play_through_grants', 'source_ledger_id,user_id,amount,remaining,close_reason,expires_at',
    'source_ledger_id', [...owners.keys()], signal);
  return grants.filter(row => owners.get(row.source_ledger_id)?.user_id === row.user_id)
    .map(row => ({
      invoice: owners.get(row.source_ledger_id).stripe_invoice_id, user: row.user_id,
      amount: Number(row.amount), expires: Date.parse(row.expires_at),
      remaining: row.close_reason ? 0 : Number(row.remaining),
      used: !row.close_reason || row.close_reason === 'spent' ? Number(row.amount) - Number(row.remaining) : 0,
    }));
}

// Report a failed optional data source as unknown. It must not erase payment
// history or make zero events look verified.
async function optionalRead(request) {
  try { return await records(request); } catch { return null; }
}

function storeSignals(events) {
  if (!events) return null;
  const sessionIds = name => new Set(events.filter(row => row.event_name === 'store_checkout_' + name)
    .map(row => row.session_id).filter(Boolean));
  const started = sessionIds('started');
  const created = sessionIds('session_created');
  const completed = sessionIds('complete');
  return {
    started: started.size,
    created: [...started].filter(key => created.has(key)).length,
    completed: [...started].filter(key => completed.has(key)).length,
    canceled: sessionIds('canceled').size,
    failed: sessionIds('failed').size,
  };
}

// Read the award journals independently. An invoice-filtered query alone can
// never find orphan awards. If the independent window is full, also fetch
// exact matches for observed invoices outside that window.
async function awardJournal(db, table, fields, data, ids, signal) {
  if (data.length <= LIMIT) return data;
  const seen = new Set(data.map(row => row.stripe_invoice_id));
  const missing = ids.filter(invoice => !seen.has(invoice));
  return data.concat(await matching(db, table, fields, 'stripe_invoice_id', missing, signal));
}

export async function loadVipOperations({ db, stripe, query = '', now = Date.now() }) {
  const signal = AbortSignal.timeout(20000);
  const list = request => request.autoPagingToArray({ limit: LIMIT + 1 });
  const read = (table, fields) => db.from(table).select(fields).order('created_at', { ascending: false }).limit(LIMIT + 1);
  const head = table => db.from(table).select('*', { count: 'exact', head: true });
  const since = new Date(now - 30 * DAY).toISOString();
  const activity = vip => count(head('profiles').eq('is_vip', vip).gte('last_active', since).abortSignal(signal));
  const fields = 'user_id,stripe_invoice_id,stripe_subscription_id,amount_paid_cents,reversed_at,created_at';
  const signupFields = fields + ',chips_detail,chips_status,diamonds,diamonds_status,diamond_op:diamonds_detail->>op_id';
  const renewalFields = fields + ',op_id,status,chips,diamonds,stipend_reference_id,awarded_at';
  const orderFields = 'id,user_id,stripe_subscription_id,stripe_customer_id,status,current_period_end,tier,price_usd,cancel_reason,cancel_at_period_end,created_at,canceled_at';
  const [invoices, sessions, subscriptions, unresolved, vipActive, otherActive, failures,
    signups, renewals, tickets, events] = await Promise.all([
    list(stripe.invoices.list({ limit: 100, expand: [
      'data.subscription', 'data.charge.balance_transaction', 'data.payment_intent.latest_charge.balance_transaction',
    ] })),
    list(stripe.checkout.sessions.list({ limit: 100 })),
    records(read('vip_subscriptions', orderFields)
      .like('stripe_subscription_id', 'sub_%').abortSignal(signal)),
    count(head('financial_alerts').eq('resolved', false).ilike('source', '%vip%').abortSignal(signal)),
    activity(true), activity(false),
    count(head('marketplace_funnel_events').eq('route', 'vip').eq('event_name', 'store_checkout_failed')
      .gte('created_at', since).abortSignal(signal)),
    records(read('vip_signup_promo_awards', signupFields).abortSignal(signal)),
    records(read('vip_renewal_promo_awards', renewalFields).abortSignal(signal)),
    optionalRead(read('live_help_tickets', 'created_at,resolved_at,user_id,status')
      .ilike('subject', '%vip%').gte('created_at', since).abortSignal(signal)),
    optionalRead(read('marketplace_funnel_events', 'session_id,event_name').eq('route', 'vip')
      .in('event_name', ['store_checkout_started', 'store_checkout_session_created', 'store_checkout_complete',
        'store_checkout_canceled', 'store_checkout_failed']).gte('created_at', since).abortSignal(signal))
  ]);
  const partial = Object.fromEntries(Object.entries({ invoices, sessions, subscriptions, signups, renewals, tickets, events })
    .map(([name, rows]) => [name, rows === null || rows.length > LIMIT]));
  const knownSubscriptions = new Set(subscriptions.map(row => row.stripe_subscription_id).filter(Boolean));
  const knownAwards = new Set([...signups, ...renewals].map(row => row.stripe_invoice_id));
  const payments = invoices.filter(row => vipOwner(row.subscription) || vipOwner(row.subscription_details) ||
    knownSubscriptions.has(id(row.subscription)) || knownAwards.has(row.id)).map(row =>
    row.charge || !row.paid ? row : { ...row, charge: verifiedVipIntentCharge(row, row.payment_intent) });
  const ids = payments.map(row => row.id);
  const refunded = payments.filter(row => vipOwner(row.subscription) && row.charge?.amount_refunded === VIP_INTRO_OFFER.firstPeriodCents &&
    row.billing_reason === 'subscription_create' && isVipIntroSubscription(row.subscription));
  const attempts = uniquePaidCheckouts(vipCheckouts(sessions));
  const users = [...subscriptions.map(row => row.user_id), ...payments.map(row => vipOwner(row.subscription)),
    ...sessions.map(vipOwner), ...signups.map(row => row.user_id), ...renewals.map(row => row.user_id)]
    .filter(user => typeof user === 'string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(user));
  // A recent paid invoice may belong to a subscription created years ago.
  // Fetch missing exact orders just as for award journals, keeping the
  // partial-history warning for everything outside this report.
  const missingOrders = partial.subscriptions ? payments.map(row => id(row.subscription))
    .filter(sub => typeof sub === 'string' && sub.startsWith('sub_') && !knownSubscriptions.has(sub)) : [];
  const [profiles, signup, renewal, historicalOrders, reasonsVerified] = await Promise.all([
    matching(db, 'profiles', 'id,username,is_vip,vip_expires_at,vip_tier', 'id', users, signal),
    awardJournal(db, 'vip_signup_promo_awards', signupFields, signups, ids, signal),
    awardJournal(db, 'vip_renewal_promo_awards', renewalFields, renewals, ids, signal),
    matching(db, 'vip_subscriptions', orderFields, 'stripe_subscription_id', missingOrders, signal),
    Promise.all(refunded.slice(0, 10).map(async row => {
      const session = attempts.get(row.id);
      return session && await verifiedIntroRefund(stripe, session, row.charge.id) ? row.id : null;
    }))
  ]);
  const grants = await readUsage(db, [...signup, ...renewal], signal);
  const report = vipReport({ invoices: payments, sessions, subscriptions: subscriptions.concat(historicalOrders),
    profiles, signup, renewal, grants,
    reused: new Set(reasonsVerified.filter(Boolean)), query: query.trim(), now, support: tickets, partial });
  return {
    ...report, partial, capped: Object.values(partial).some(Boolean), limit: LIMIT + 1,
    signals: storeSignals(events), unresolved, vipActive, otherActive, failures,
    refundReviewLimited: refunded.length > 10
  };
}
