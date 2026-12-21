// This report can flag inconsistencies. It cannot establish eligibility or
// authorize a payout. In particular, each bounded source can truncate separately.
import { vipAcquisitionSource } from '../store/vipCheckoutPreflight.mjs';

const DAY = 86400000;
const timestamp = value => Number.isFinite(Date.parse(value)) ? Date.parse(value) : null;
export function reference(value) {
  return typeof value === 'string' && /^[a-z\d_]+$/i.test(value) ? value.slice(-12) : null;
}

export function indexAwards(signup, renewal) {
  const rows = [...signup, ...renewal];
  const signups = new Set(signup);
  const seen = new Map();
  const duplicate = new Set();
  const byInvoice = new Map();
  for (const row of rows) {
    const invoice = row.stripe_invoice_id;
    // Also flag an identical grant operation presented as two different
    // payments. Do not choose a winning owner or count a grant twice.
    const op = row.op_id || row.chips_detail?.op_id;
    const ledger = row.postedLedgerId || row.chips_detail?.chip_ledger_id;
    const keys = ['invoice:' + invoice];
    if (op) keys.push('operation:' + op);
    if (ledger) keys.push('ledger:' + ledger);
    const diamondRef = row.diamond_op || row.stipend_reference_id;
    if (diamondRef) keys.push('diamond:' + diamondRef);
    if (signups.has(row)) keys.push('signup:' + row.user_id);
    for (const key of keys) {
      if (seen.has(key)) {
        duplicate.add(seen.get(key));
        duplicate.add(invoice);
      }
      seen.set(key, invoice);
    }
    byInvoice.set(invoice, row);
  }
  return { byInvoice, duplicate, signups };
}

function age(now, at) {
  return Number.isFinite(at) && at > 0 && at <= now ? Math.floor((now - at) / 60000) : null;
}

export function buildVipReview({ now, invoices, subscriptions, awards, paid, sessions, unmatched,
  checkoutUsers, support, partial, owner, repeatedPayments, repeatedTerms }) {
  const current = new Map(paid.map(row => [row.invoice, row]));
  const observed = new Set(invoices.map(row => row.id));
  const queue = [];
  const timeline = [];
  const addEvent = (user, at, label, ref) => {
    if (owner && owner === user && at > 0) timeline.push({ at, label, reference: reference(ref) });
  };
  const flag = (ref, at, severity, reason, action) => {
    queue.push({ reference: reference(ref), ageMinutes: age(now, at), severity, reason, action });
  };
  let outstanding = 0;
  let failedAttempts = 0;
  let recovered = 0;
  let uncollectible = 0;
  let renewalDue = 0;
  let overdue = 0;
  let orphans = 0;
  const issuedAt = [];
  const reusedAccounts = new Set();
  const chargesByUser = new Map();
  const active = new Map();
  const track = (user, sub, at) => {
    if (!user || !sub) return;
    if (!active.has(user)) active.set(user, new Map());
    active.get(user).set(sub, at);
  };
  for (const invoice of invoices) {
    const row = current.get(invoice.id);
    const user = invoice.subscription?.metadata?.user_id;
    // The local membership row can be replaced by a later subscription.
    // Compare distinct current provider subscriptions as well as local rows.
    if (invoice.subscription?.status === 'active' && invoice.subscription.current_period_end * 1000 > now)
      track(user, invoice.subscription.id, invoice.subscription.created * 1000);
    const created = invoice.created * 1000;
    if (!row && invoice.status === 'paid' && invoice.amount_paid > 0) {
      flag(invoice.id, created, 'High', repeatedPayments.has(invoice.id) ? 'Repeated Payment Reference' :
        'Unverified Charge', 'Verify Charge Ownership');
    }
    if (invoice.status === 'paid' && invoice.attempt_count > 1 && row && created >= now - 30 * DAY) recovered++;
    if (!['open', 'uncollectible'].includes(invoice.status) || !invoice.attempted ||
        !(invoice.amount_remaining > 0) || invoice.currency !== 'usd') continue;
    if (invoice.status === 'uncollectible') uncollectible++;
    else outstanding += invoice.amount_remaining;
    if (created >= now - 30 * DAY) failedAttempts++;
    flag(invoice.id, created, 'Review', 'Unpaid After Attempt', 'Check Invoice And Retry State');
    addEvent(user, created, 'Unpaid Invoice Created', invoice.id);
  }
  for (const row of paid) {
    addEvent(row.user, row.paidAt, row.type + ' · ' + row.outcome, row.invoice);
    if (row.issues.length && !awards.duplicate.has(row.invoice)) {
      const followUp = row.issues.every(issue => ['Verify Phone', 'Join Club'].includes(issue));
      flag(row.invoice, row.paidAt, followUp ? 'Player Step' : 'High', row.issues.join(', '),
        followUp ? 'Confirm Player Instructions' : 'Compare Payment And Ledger');
    }
    if (row.disputed) flag(row.invoice, row.paidAt, 'High', 'Disputed Charge', 'Check Dispute Status');
    if (row.outcome === 'Reuse Refunded') reusedAccounts.add(row.user);
    if (row.type === '$1 Intro' && row.outcome === 'Paid' && !row.reversed) {
      chargesByUser.set(row.user, (chargesByUser.get(row.user) || 0) + 1);
    }
    const award = awards.byInvoice.get(row.invoice);
    const created = timestamp(award?.created_at);
    if (created >= row.paidAt && !row.issues.length && row.outcome === 'Paid') issuedAt.push(created - row.paidAt);
  }
  for (const [invoice, award] of awards.byInvoice) {
    const at = timestamp(award.created_at);
    if (awards.duplicate.has(invoice)) flag(invoice, at, 'High', 'Duplicate Award Evidence', 'Check Invoice And Grant IDs');
    if (!observed.has(invoice) || (!current.has(invoice) && !award.reversed_at)) {
      if (!partial.invoices && !observed.has(invoice)) orphans++;
      flag(invoice, at, partial.invoices ? 'Review' : 'High',
        partial.invoices ? 'Invoice Outside Verified History' : 'Award Without Verified Payment',
        'Verify Original Invoice');
    }
    addEvent(award.user_id, at, 'Award Record Created', invoice);
    addEvent(award.user_id, timestamp(award.reversed_at), 'Award Reversal Recorded', invoice);
    addEvent(award.user_id, timestamp(award.awarded_at), 'Renewal Chips Granted', invoice);
  }
  for (const session of unmatched) {
    flag(session.id, session.created * 1000, 'High', 'Checkout Without Verified Invoice', 'Trace Payment Before Credit');
  }
  for (const session of sessions) {
    addEvent(session.metadata.user_id, session.created * 1000, 'Checkout Started', session.id);
    if (session.status === 'expired') addEvent(session.metadata.user_id, session.expires_at * 1000, 'Checkout Expired', session.id);
  }
  for (const order of subscriptions) {
    addEvent(order.user_id, timestamp(order.created_at), 'Membership Record Created', order.id);
    addEvent(order.user_id, timestamp(order.canceled_at), 'Cancellation Recorded', order.id);
    const end = timestamp(order.current_period_end);
    if (order.status !== 'active' || !end) continue;
    if (end <= now) {
      overdue++;
      flag(order.stripe_subscription_id, end, 'Review', 'Active Order Past Term', 'Check Current Subscription');
    } else {
      track(order.user_id, order.stripe_subscription_id, timestamp(order.created_at));
      if (!order.cancel_at_period_end && end <= now + 7 * DAY) renewalDue++;
    }
  }
  let conflictingMembers = 0;
  for (const orders of active.values()) {
    if (orders.size < 2) continue;
    conflictingMembers++;
    for (const [sub, at] of orders) flag(sub, at, 'High', 'Multiple Active Subscriptions', 'Check Concurrent Billing');
  }
  for (const ticket of support || []) {
    addEvent(ticket.user_id, timestamp(ticket.created_at), 'VIP Subject Support Request', null);
    addEvent(ticket.user_id, timestamp(ticket.resolved_at), 'Support Request Resolved', null);
  }
  const priority = { High: 0, Review: 1, 'Player Step': 2 };
  queue.sort((a, b) => priority[a.severity] - priority[b.severity] || (b.ageMinutes ?? -1) - (a.ageMinutes ?? -1));
  issuedAt.sort((a, b) => a - b);
  timeline.sort((a, b) => b.at - a.at);
  const cash = new Map();
  for (const row of paid) {
    if (!Number.isFinite(row.paidAt)) continue;
    const month = new Date(row.paidAt).toISOString().slice(0, 7);
    const metrics = cash.get(month) || { month, payments: 0, gross: 0, refunds: 0, fees: 0, net: 0 };
    metrics.payments++;
    metrics.gross += row.gross;
    metrics.refunds += row.refund;
    metrics.fees = metrics.fees === null || row.fee === null ? null : metrics.fees + row.fee;
    metrics.net = metrics.net === null || row.net === null ? null : metrics.net + row.net;
    cash.set(month, metrics);
  }
  const verified = sessions.filter(row => row.payment_status === 'paid' && !unmatched.includes(row));
  const funnel = new Map();
  for (const row of sessions) {
    const source = vipAcquisitionSource(row.metadata.vip_acquisition_source) || 'Unknown';
    const metrics = funnel.get(source) || { source, attempts: 0, open: 0, expired: 0, paid: 0, fulfilled: 0 };
    metrics.attempts++;
    if (row.status === 'expired') metrics.expired++;
    if (row.status === 'open') metrics.open++;
    if (verified.includes(row)) {
      metrics.paid++;
      const payment = current.get(row.invoice);
      if (payment?.type === '$1 Intro' && payment.outcome === 'Paid' && !payment.issues.length) metrics.fulfilled++;
    }
    funnel.set(source, metrics);
  }
  const expired = sessions.filter(row => row.status === 'expired');
  const retryUsers = new Set(expired.filter(row => verified.some(success =>
    success.metadata.user_id === row.metadata.user_id && success.created >= row.expires_at)).map(row => row.metadata.user_id));
  return {
    queue, timeline, funnel: [...funnel.values()], cash: [...cash.values()].sort((a, b) => b.month.localeCompare(a.month)),
    outstanding, failedAttempts, recovered, uncollectible, renewalDue, overdue, orphans: partial.invoices ? null : orphans,
    duplicates: awards.duplicate.size, reuses: reusedAccounts.size,
    repeatedPayments: repeatedPayments.size, repeatedTerms: repeatedTerms.size, conflictingMembers,
    pendingAwards: paid.filter(row => row.issues.includes('Award Pending')).length,
    duplicateIntros: [...chargesByUser.values()].filter(n => n > 1).length,
    distinctStarters: checkoutUsers.size, verifiedCheckouts: verified.length, recoveredCheckouts: retryUsers.size,
    overDay: queue.filter(row => row.ageMinutes >= DAY / 60000).length,
    p95RecordSeconds: issuedAt.length ? Math.round(issuedAt[Math.ceil(issuedAt.length * 0.95) - 1] / 1000) : null,
    timedRecords: issuedAt.length,
    support: support ? support.length : null,
    supportOpen: support ? support.filter(row => ['open', 'in_progress'].includes(row.status)).length : null,
  };
}

// An explicit aggregate allowlist. Never export raw metadata, player names,
// references, issue text or any other untrusted spreadsheet content.
export function vipSummaryCsv(report) {
  const rows = {
    report_unix_ms: report.now, live: Number(report.mode === 'live'),
    partial_history: Number(report.capped || report.unverifiable > 0 || report.refundReviewLimited),
    invoices: report.invoices, collected_cents: report.gross, refunded_cents: report.refunds,
    processing_fees_cents: report.fees, net_cents: report.net, mrr_cents: report.mrr,
    paid_intros: report.intro, verified_intros: report.delivered,
    intro_refunds: report.introRefunds, disputes: report.disputed, reuse_refunds: report.reused,
    promo_chips: report.chips, diamonds: report.diamonds, chips_used: report.used,
    renewal_conversions: report.renewal[0], renewal_eligible: report.renewal[1],
    review_items: report.review.queue.length, duplicate_awards: report.review.duplicates,
    unpaid_open_cents: report.review.outstanding, conflicting_members: report.review.conflictingMembers,
    repeated_payment_invoices: report.review.repeatedPayments, repeated_term_invoices: report.review.repeatedTerms,
    pending_award_invoices: report.review.pendingAwards
  };
  return ['metric,value', ...Object.entries(rows).map(([key, value]) =>
    key + ',' + (Number.isFinite(value) ? value : 'unknown'))].join('\r\n') + '\r\n';
}
