import { paymentTest } from './helpers/vip-payment-fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { vipCancelTerms } from '../src/lib/store/vipCancelTerms.mjs';
import { readFileSync } from 'node:fs';
import { readVipMemberHistory } from '../src/lib/store/vipMemberHistory.mjs';
import {
  buildVipIntroConfirmationNotice, buildVipRenewalRewardNotice, deliverVipLifecycleNotice,
} from '../src/lib/store/vipLifecycleNotices.mjs';
import { VIP_INTRO_OFFER } from '../src/lib/store/vipIntroOffer.mjs';

const reference = '89abdeff-27aa-47d7-9922-888877774444';
const signup = {
  paid_at: '2024-02-29T12:00:00Z', amount_paid_cents: 100, diamonds_status: 'granted',
  diamonds: 500, chips_status: 'granted', chips_detail: { success: true, amount: 25, id: 'PRIVATE' },
  reversed_at: null,
};
const renewal = {
  paid_at: '2025-01-30T12:00:00Z', amount_paid_cents: 2000, status: 'awarded',
  chips: 25, diamonds: 500, reversed_at: null,
};
const now = new Date('2025-02-28T12:00:00Z');
function fixture(overrides = {}) {
  const calls = [];
  const records = {
    vip_signup_promo_awards: [signup],
    vip_renewal_promo_awards: [renewal],
    vip_subscriptions: [{ id: reference, created_at: signup.paid_at }],
    vip_plan_switches: [{ to_tier: 'yearly', created_at: '2025-01-31T12:01:01Z' }],
    vip_feature_usage_monthly: [
      { feature: 'time_bank_seconds', usage_count: 15 },
      { feature: 'PRIVATE', usage_count: 99 },
    ],
    ...overrides,
  };
  return {
    calls,
    from(table) {
      const filters = {};
      calls.push(filters);
      return {
        select(columns) { filters.columns = columns; return this; },
        eq(key, value) { filters[key] = value; return this; },
        order() { return this; },
        limit(n) { filters.limit = n; return this; },
        abortSignal(signal) {
          filters.bounded = signal instanceof AbortSignal;
          const data = records[table];
          if (data instanceof Error) throw data;
          return Array.isArray(data) ? { data } : { error: 'unavailable' };
        },
      };
    },
  };
}
test('authenticated Manage alone requests bounded account history and hides provider and other private data', async () => {
  const db = fixture();
  const result = await readVipMemberHistory(db, 'owner', now);
  assert.equal(result.partial, false);
  assert.equal(result.reference, reference);
  assert.equal(result.signupAnniversary, 1);
  assert.deepEqual(result.usage, [{ label: 'Time Bank Seconds', count: 15 }]);
  assert.deepEqual(result.events.map(row => row.kind), ['Switched To Yearly', 'Renewal', 'Membership Record Created', 'Signup']);
  assert.deepEqual(result.events.filter(row => row.cents).map(row => [row.cents, row.chips, row.diamonds]),
    [[2000, 25, 500], [100, 25, 500]]);
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE|owner/);
  assert.equal(db.calls.length, 5);
  for (const call of db.calls) {
    assert.equal(call.user_id, 'owner');
    assert.ok(call.bounded && call.limit > 0 && call.limit <= 32);
    assert.doesNotMatch(call.columns, /stripe_|email|phone|\*/);
  }
  assert.ok(db.calls.some(call => call.month === '2025-02'));
  await assert.rejects(readVipMemberHistory(db, null));
  const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  assert.match(read('pages/api/store/vip-membership-status.js'),
    /req.headers\['x-vip-history'\] === '1' \? readVipMemberHistory\(getSupabase\(\), user.id\) : undefined/);
  const page = read('pages/hub/vip-membership/manage.js');
  assert.match(page, /'X-VIP-History': '1'/);
  assert.match(page, /<VipMemberHistory\s+accountId=\{committedAccountId\}\s+history=\{membership.history\}/);
  assert.match(page, /window.addEventListener\('pageshow', onReturn\)/);
  assert.match(read('src/components/vip/VipMemberHistory.jsx'), /href="\/hub\/vip-membership#vip-checkout-recovery"/);
  assert.match(read('pages/hub/diamond-store.js'), /id="vip-checkout-recovery"/);
  assert.match(page, /useState\('unspecified'\)/);
});
test('failed reads never mask remaining history or infer awards, including pending phone and club steps', async () => {
  for (const [chips_status, action] of [['phone_not_verified', 'phone'], ['waiting_for_club_join', 'club'], ['review_denied', null]]) {
    const result = await readVipMemberHistory(fixture({
      vip_signup_promo_awards: [{ ...signup, chips_status, diamonds_status: 'error' }],
      vip_renewal_promo_awards: [{ ...renewal, status: 'no_union_club' }],
      vip_plan_switches: new Error('offline'),
      vip_feature_usage_monthly: null,
      vip_subscriptions: [{ id: 'sub_PRIVATE', created_at: signup.paid_at }],
    }), 'owner', new Date('2025-03-01T12:00:00Z'));
    assert.equal(result.partial, true);
    assert.equal(result.signupAnniversary, 0);
    assert.equal(result.reference, null);
    assert.equal(result.usage, null);
    assert.deepEqual(result.events.filter(row => row.cents).map(row => [row.chips, row.diamonds]), [[0, 500], [0, 0]]);
    assert.equal(result.events.find(row => row.cents === 100).followUp, action);
  }
});
test('pending signup actions survive the recent activity limit and use the Central billing anniversary', async () => {
  const result = await readVipMemberHistory(fixture({
    vip_signup_promo_awards: [{ ...signup, chips_status: 'waiting_for_club_join' }],
    vip_renewal_promo_awards: Array.from({ length: 12 }, (_, i) =>
      ({ ...renewal, paid_at: new Date(Date.UTC(2024, 2 + i, 10)).toISOString() })),
  }), 'owner', new Date('2025-03-01T00:30:00Z'));
  assert.equal(result.signupAnniversary, 1);
  assert.equal(result.events.length, 13);
  assert.equal(result.events.at(-1).followUp, 'club');
});
test('reversed payments are events only, never positive totals or anniversaries', async () => {
  const reversed_at = now.toISOString();
  const result = await readVipMemberHistory(fixture({
    vip_signup_promo_awards: [{ ...signup, reversed_at }],
    vip_renewal_promo_awards: [{ ...renewal, reversed_at }],
  }), 'owner', now);
  assert.equal(result.events.filter(row => row.kind.endsWith('Payment Reversed')).length, 2);
  assert.equal(result.events.some(row => row.chips || row.diamonds), false);
  assert.equal(result.signupAnniversary, 0);
});
const paid = {
  subscription: {
    id: 'sub_private', current_period_end: 1825632000, metadata: { vip_intro_offer: VIP_INTRO_OFFER.metadataValue },
    items: { data: [{ price: { currency: 'usd', unit_amount: 2000, recurring: { interval: 'month' } } }] },
  },
  tier: 'monthly', status: 'active',
  invoice: { id: 'in_private', paid: true, amount_paid: 100, subscription: 'sub_private', billing_reason: 'subscription_create' },
};
test('notice copy is based on actual settlements and respects a scheduled cancellation', () => {
  assert.equal(buildVipIntroConfirmationNotice(paid), null);
  const intro = buildVipIntroConfirmationNotice({ ...paid, award: {
    success: true, status: 'qualified', chips_status: 'phone_not_verified', chips: 0,
    diamonds_status: 'granted', diamonds: 500,
  } });
  assert.match(intro.message, /500 Diamonds Posted. Verify Your Phone/);
  assert.doesNotMatch(intro.email.text, /25 Chips Posted/);
  const cycle = {
    ...paid, subscription: { ...paid.subscription, cancel_at_period_end: true },
    invoice: { ...paid.invoice, billing_reason: 'subscription_cycle', amount_paid: 2000 },
  };
  assert.equal(buildVipRenewalRewardNotice(cycle), null);
  const notice = buildVipRenewalRewardNotice({
    ...cycle, award: { success: false, status: 'no_union_club', diamonds: 500, amount: 0 },
  });
  assert.match(notice.message, /500 Diamonds Posted. Promo Chips Were Not Added/);
  assert.match(notice.email.text, /Will Not Renew/);
  assert.doesNotMatch(notice.email.text, /Next Renewal Is Scheduled|25 Promo Chips/);
  assert.equal(notice.data.renewal_promo_chips, 0);
});
test('concurrent duplicate delivery uses the same notification primary key and one email', async () => {
  const notice = buildVipIntroConfirmationNotice({ ...paid, award: {
    success: true, status: 'qualified', chips_status: 'granted', chips: 25,
    diamonds_status: 'granted', diamonds: 500,
  } });
  const seen = new Map();
  let sends = 0;
  const supabase = {
    from(table) {
      return {
        select() { return this; }, eq() { return this; }, in() { return this; },
        limit() { return { data: [] }; }, // both reads happen before the write
        update() { return this; },
        insert(row) { this.row = row; return this; },
        maybeSingle() {
          if (table === 'profiles') return { data: { email: 'member@example.com' } };
          if (seen.has(this.row.id)) return { error: { code: '23505', message: 'notifications_pkey' } };
          seen.set(this.row.id, this.row);
          return { data: { id: this.row.id } };
        },
      };
    },
  };
  const deliver = () => deliverVipLifecycleNotice({
    supabase, userId: 'owner', notice, sendEmail: async () => { sends++; return { ok: true }; },
  });
  assert.deepEqual((await Promise.all([deliver(), deliver()])).sort(), ['duplicate', 'sent']);
  assert.equal(seen.size, 1);
  assert.equal(sends, 1);
  assert.doesNotMatch(JSON.stringify([...seen.values()]), /sub_private|in_private/);
});

import { readVipMemberBilling, vipInvoicePdf } from '../src/lib/store/vipMemberBilling.mjs';
import { vipDeadline, vipHistoryCsv, vipReminder, withVerifiedBilling } from '../src/lib/store/vipMemberTools.mjs';

const customer = 'cus_private';
const subscription = 'sub_private';
const second = Math.floor(now.getTime() / 1000);
const period = 30 * 86400;
const pdf = 'https://pay.stripe.com/invoice/acct_example/example/pdf?s=private';
function paidRow(start, end, id) {
  return {
    id, subscription, customer, livemode: false, payment_intent: 'pi_paid', created: start, amount_paid: 2000, amount_remaining: 0,
    status: 'paid', paid: true, invoice_pdf: pdf, currency: 'usd', billing_reason: 'subscription_cycle',
    lines: { data: [{ type: 'subscription', subscription, period: { start, end } }] },
    charge: {
      id: 'ch_paid', livemode: false, payment_intent: 'pi_paid', amount_captured: 2000,
      paid: true, captured: true, status: 'succeeded', invoice: id, currency: 'usd', customer,
      amount: 2000, refunded: false, amount_refunded: 0, disputed: false,
    },
  };
}
const card = {
  id: subscription, customer, status: 'active', current_period_end: second + period,
  start_date: second - 3 * period, cancel_at_period_end: false,
  metadata: { user_id: 'member', type: 'subscription', vip_tier: 'monthly' },
};
const latest = paidRow(second - 100, second + period, 'in_latest');
async function billing({ live = card, rows = [latest], preview, offline = false } = {}) {
  const api = {
    subscriptions: { retrieve: async () => live },
    invoices: {
      list: async (params, options) => {
        if (offline) throw new Error('Offline');
        assert.deepEqual(params, { customer, subscription, limit: 24, expand: ['data.charge', 'data.payment_intent.latest_charge'] });
        assert.equal(options.maxNetworkRetries, 0);
        return { data: rows };
      },
      createPreview: async () => preview || { customer, subscription, currency: 'usd', amount_due: 1995 },
    },
  };
  return readVipMemberBilling(api, 'member', customer, subscription, now.getTime());
}
paymentTest('only the verified subscription owner can see invoices, including signed PDF downloads', async () => {
  for (const live of [{ ...card, customer: 'cus_other' }, { ...card, id: 'sub_other' },
    { ...card, metadata: { ...card.metadata, user_id: 'other' } }]) {
    assert.equal(await billing({ live }), null);
  }
  assert.equal(await billing({ offline: true }), null);
  const data = await billing({ rows: [latest, { ...latest, customer: 'cus_other' }] });
  assert.equal(data.invoices.length, 1);
  assert.equal(data.invoices[0].pdf, pdf);
  assert.equal(data.partial, true);
  assert.equal(data.nextAmountCents, 1995);
  assert.doesNotMatch(JSON.stringify(data), /cus_private|sub_private|in_latest/);
  assert.equal((await billing({ preview: { customer, subscription: 'sub_other', amount_due: 3, currency: 'usd' } })).nextAmountCents, null);
  for (const url of ['http://pay.stripe.com/invoice/a/pdf','https://pay.stripe.com.attacker.test/invoice/a/pdf',
    'https://pay.stripe.com:444/invoice/a/pdf', 'https://user@pay.stripe.com/invoice/a/pdf',
    'https://pay.stripe.com/unrelated/pdf', 'javascript:alert(1)']) assert.equal(vipInvoicePdf(url), null);
});
paymentTest('coverage requires the full captured amount and also accepts a bound intent-only charge', async () => {
  const partial = await billing({ rows: [{ ...latest, charge: { ...latest.charge, amount_captured: 1 } }] });
  assert.equal(partial.currentSince, null);
  const payment_intent = { id: latest.payment_intent, invoice: latest.id, livemode: false, latest_charge: latest.charge };
  const intent = await billing({ rows: [{ ...latest, charge: null, payment_intent }] });
  assert.equal(intent.currentSince, new Date((second - 100) * 1000).toISOString());
});
paymentTest('verified coverage does not bridge a gap or include reversed charges', async () => {
  const earlier = paidRow(second - period, second - 100, 'in_prior');
  const old = paidRow(second - 3 * period, second - 2 * period, 'in_older');
  const complete = await billing({ rows: [old, latest, earlier] });
  assert.equal(complete.currentSince, new Date((second - period) * 1000).toISOString());
  const reversed = await billing({ rows: [latest, { ...earlier, charge: { ...earlier.charge, refunded: true } }] });
  assert.equal(reversed.currentSince, new Date((second - 100) * 1000).toISOString());
  assert.equal(reversed.invoices.at(-1).status, 'Refunded');
  const open = { ...latest, status: 'open', paid: false, amount_remaining: 2000, next_payment_attempt: second + 102 };
  const failed = await billing({ live: { ...card, status: 'past_due', latest_invoice: open.id }, rows: [open] });
  assert.equal(failed.currentSince, null);
  assert.equal(failed.nextAttempt, new Date((second + 102) * 1000).toISOString());
});
paymentTest('calendar, billing state and exports never imply a payment after cancellation and omit private links', async () => {
  const member = { isVip: true, recurring: true, history: { billing: await billing() } };
  const current = withVerifiedBilling(member);
  assert.equal(vipDeadline(current, +now).amount, 1995);
  assert.match(vipReminder(current, +now), /TRIGGER:-P2D/);
  const canceled = withVerifiedBilling({ ...member, history: {
    billing: await billing({ live: { ...card, cancel_at_period_end: true } }),
  } });
  assert.equal(canceled.canResume, true);
  assert.equal(canceled.canSwitch, false);
  assert.equal(vipDeadline(canceled, +now).amount, null);
  const ics = vipReminder(canceled, +now);
  assert.match(ics, /Card Term Ends/);
  assert.doesNotMatch(ics, /Renewal|private|invoice|1995/);
  assert.equal(vipReminder({ ...current, paymentDue: true }, +now), null);
  assert.equal(vipReminder({ ...current, currentPeriodEnd: now.toISOString() }, +now), null);
  const csv = vipHistoryCsv({ ...member.history, events: [{ at: now.toISOString(), kind: '=BAD', diamonds: 500, chips: 25 }] });
  assert.match(csv, /Chips Recorded,Diamonds Recorded/);
  assert.match(csv, /Paid,20.00/);
  assert.match(csv, /25,500/);
  assert.doesNotMatch(csv, /private|BAD|https:/);
});

paymentTest('failed or settling Card terms can be canceled without claiming paid access or enabling changes', async () => {
  for (const status of ['past_due', 'unpaid', 'paused', 'incomplete']) {
    for (const recurring of [true, false]) {
      const projected = { isVip: false, recurring, canSwitch: recurring, paymentDue: !recurring };
      for (const ending of [false, true]) {
        const verified = await billing({ live: { ...card, status, cancel_at_period_end: ending } });
        const member = withVerifiedBilling({ ...projected, history: { billing: verified } });
        assert.equal(member.canCancel, !ending, status);
        assert.equal(member.cancelAtPeriodEnd, ending);
        assert.equal(member.currentPeriodEnd, verified.periodEnd);
        assert.equal(member.isVip, false);
        assert.equal(member.recurring, false);
        assert.equal(member.canSwitch, false);
        assert.equal(member.canResume, false);
        assert.equal(vipDeadline(member, +now), null);
      }
    }
  }
  const terminal = await billing({ live: { ...card, status: 'canceled' } });
  assert.equal(withVerifiedBilling({ recurring: true, history: { billing: terminal } }).canCancel, false);
  const page = readFileSync(new URL('../pages/hub/vip-membership/manage.js', import.meta.url), 'utf8');
  assert.ok(page.includes('membership.recurring || (billingProblem && membership.canCancel)'));
  assert.match(vipCancelTerms({ paymentDue: true, currentPeriodEnd: '2027-02-11T21:30:37Z' }).note, /Already Open May Still Be Charged/);
  const history = readFileSync('src/components/vip/VipMemberHistory.jsx', 'utf8');
  assert.ok(history.includes('const invoicesAvailable = Array.isArray(billing?.invoices)'));
  assert.match(history, /invoicesAvailable && \(\s+<details/);
  assert.ok(history.includes('billing && !invoicesAvailable'));
  assert.ok(history.includes('billing: invoicesAvailable ? billing : null'));
});

test('Check Missing Rewards only verifies the signed-in account and confirms an exact reward once', async () => {
  const page = readFileSync('pages/hub/vip-membership/manage.js', 'utf8');
  const source = page.slice(page.indexOf('  const runAction ='), page.indexOf('  const switchPlan ='));
  assert.match(page, /onClick=\{checkRewards\}[\s\S]{0,100}Check Missing Rewards/);
  const accountId = 'signed-in-member';
  let signedIn = accountId;
  let fireDeadline;
  let result;
  let action;
  const requests = [], signals = [];
  const ref = current => ({ current });
  const scope = {
    setTimeout: callback => { fireDeadline = callback; return 1; }, clearTimeout: () => {},
    committedAccountId: accountId, activeAccountIdRef: ref(accountId), viewOwnerId: accountId,
    actionBusyRef: ref(false), portalControllerRef: ref(null), actionGenerationRef: ref(0),
    actionControllerRef: ref(null), accountView: { status: 'ready' }, membership: {},
    getAuthUser: () => ({ id: signedIn }), MEMBERSHIP_ACTION_TIMEOUT_MS: 1000,
    retainedMembershipAction: () => ({ identity: 'test', key: 'test' }),
    clearRetainedMembershipAction() {},
    setAction: next => { action = typeof next === 'function' ? next(action) : next; },
    setView: () => assert.fail('Reward checks must not update local entitlement'),
    authedFetch: async (path, options) => {
      requests.push([path, options.method, JSON.parse(options.body)]);
      if (result === 'timeout') return new Promise(() => {});
      if (result instanceof Error) throw result;
      return { ok: result.ok ?? true, json: () => Promise.resolve(result) };
    },
    loadMembership: () => signals.push('history'),
    broadcastSync: channel => signals.push(channel),
    window: { dispatchEvent: e => signals.push(e.type) },
    CustomEvent: class { constructor(type) { this.type = type; } },
    VIP_SIGNUP_PROMO: { chips: 25, diamonds: 500, renewalChips: 25, renewalDiamonds: 500 },
  };
  const check = Function(...Object.keys(scope), source + '\nreturn checkRewards;')(...Object.values(scope));
  const valid = { success: true, accountId, status: 'verified', kind: 'renewal', chips: 25, diamonds: 500 };
  result = valid;
  await Promise.all([check(), check()]);
  assert.deepEqual(requests, [['/api/store/check-vip-rewards','POST',{ action: 'check_current_rewards', accountId }]]);
  assert.equal(action.status, 'success');
  assert.match(action.message, /25 Promo Chips And 500 Diamonds/);
  for (const signal of ['history', 'vip-status-changed', 'diamond-balance-refresh', 'smarter_poker_vip_sync', 'smarter_poker_diamond_sync']) {
    assert.equal(signals.filter(s => s === signal).length, 1, signal);
  }
  result = { ...valid, kind: 'signup', chips: 25 };
  await check();
  assert.match(action.message, /25 Promo Chips And 500 Diamonds/);
  for (const change of [{accountId:'other'}, {kind:'gift'}, {chips:19}, {chips:20}, {diamonds:1000}, {status:'pending'},
    {status:'reversed'}, {status:'unavailable'}, {status:'unknown'}, {success:false}, {ok:false}, new Error('offline')]) {
    result = change instanceof Error ? change : { ...valid, ...change };
    await check();
    assert.notEqual(action.status, 'success');
    assert.match(action.message, /Support|Try Again/);
  }
  result = 'timeout';
  const waiting = check();
  fireDeadline();
  await waiting;
  assert.equal(action.status, 'error');
  assert.match(action.message, /Do Not Pay Again/);
  assert.equal(scope.actionBusyRef.current, false);
  const count = signals.length;
  result = valid;
  const late = check();
  signedIn = 'changed';
  await late;
  assert.equal(signals.length, count);
  assert.notEqual(action.status, 'success');
});

test('the VIP storefront refreshes eligibility on payment and reentry without treating every active term as free', () => {
  const store = readFileSync('pages/hub/diamond-store.js','utf8');
  const hook = readFileSync('src/lib/store/useVipIntroOffer.js','utf8');
  assert.doesNotMatch(store, /Your Free VIP Runs Until/);
  assert.match(store, /useVipIntroOffer\(committedStoreAccountId, \{ sync: activeTab === 'vip' \}\)/);
  assert.match(store, /href="\/hub\/vip-membership\/manage"[^>]*>Check Missing Rewards/);
  assert.match(hook, /addEventListener\('online'/);
  assert.match(hook, /removeEventListener\('visibilitychange'/);
});
