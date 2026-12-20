import test from 'node:test';
import assert from 'node:assert/strict';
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
  chips: 20, diamonds: 500, reversed_at: null,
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
    [[2000, 20, 500], [100, 25, 500]]);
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
  assert.doesNotMatch(notice.email.text, /Next Renewal Is Scheduled|20 Promo Chips/);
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
