/**
 * THE WALL KNOWS THE FREE WEEK (2026-12-23).
 *
 * The route answered `trial: null` to everybody, so a player on the free week was
 * shown the ordinary offer. These run the real route with its real readers and
 * the real state rule; only the database client is a double, answering in the
 * shape public.fn_vip_entitlement_report answers in production.
 *
 * ROUTE_SOURCE_REF=184918cd runs the route as it was before: the trial and the
 * expired cases fail there, the member and the switched-off cases do not.
 *
 * Run with: node --experimental-vm-modules --test <file>
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { fakeDb, fakeRes, loadRoute } from './helpers/route-harness.mjs';
import * as vipWall from '../src/data/vipWall.js';
import * as premiumPassPrices from '../src/lib/gates/premiumPassPrices.js';
import * as serverFeatureGate from '../src/lib/gates/serverFeatureGate.js';
import * as vipWallUsage from '../src/lib/store/vipWallUsage.mjs';
import { resolveVipWallState, trialDaysLeft } from '../src/lib/store/vipWallState.mjs';

const ME = '22222222-2222-4222-8222-222222222222';
const at = (days) => new Date(Date.now() + days * 86400000).toISOString();
const PASSES = [{ feature_key: 'lives', diamond_cost: 25, duration_hours: 24 }];

/** What fn_vip_entitlement_report says, for each of the four players. */
const NOT_AVAILABLE = { status: 'not_available', started_at: null, ends_at: null };
const report = (state, trial, more = {}) => ({
  user_id: ME, state, is_vip: state === 'vip' || state === 'lifetime', starts_at: null, ends_at: null, trial, ...more,
});
const RUNNING = { status: 'started', started_at: at(-4.4), ends_at: at(2.6) };
const ENDED = { status: 'ended', started_at: at(-9), ends_at: at(-2) };

/** What /api/store/vip-membership-status says beside it. The free week is not VIP. */
const NOT_A_MEMBER = { isVip: false, tier: null, recurring: false };
const CARD_MEMBER = { isVip: true, tier: 'monthly', recurring: true, currentPeriodEnd: at(12) };

async function page(entitlement, membership, { usage = [], throws = 0, errors = {} } = {}) {
  const db = fakeDb({
    feature_pricing: [
      // Production's rows, December 24, 2026: the member's price and the price without VIP.
      { feature: 'rabbit_hunt', diamond_cost: 5, diamond_cost_without_vip: 10, monthly_free_without_vip: null },
      { feature: 'time_bank_seconds', diamond_cost: 5, diamond_cost_without_vip: 15, monthly_free_without_vip: null },
      { feature: 'throwable', diamond_cost: 1, diamond_cost_without_vip: 2, monthly_free_without_vip: 10 },
      { feature: 'all_in_squeeze', diamond_cost: 0, diamond_cost_without_vip: 10, monthly_free_without_vip: null },
    ],
    vip_feature_usage_monthly: usage.map((row) => ({ user_id: ME, ...row })),
    throw_usage: Array.from({ length: throws }, (_, id) => ({ id, user_id: ME, paid_diamonds: false })),
    diamond_transactions: [],
  }, { errors });
  const asked = [];
  db.rpc = async (name, args) => {
    asked.push([name, args]);
    if (name === 'fn_premium_pass_catalog') return { data: PASSES, error: null };
    if (name === 'fn_vip_entitlement_report') return entitlement instanceof Error ? { data: null, error: entitlement } : { data: entitlement, error: null };
    throw new Error(`unexpected rpc ${name}`);
  };
  const route = await loadRoute('pages/api/store/vip-wall.js', {
    imports: {
      apiSupabase: { getServiceSupabase: () => db },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {} } },
      serverAuth: { getServerUserWithFallback: async () => ({ user: { id: ME }, error: null }) },
      apiErrorHandler: { reportApiError: (error) => { throw error; } },
      privateCommerceResponse: { setPrivateCommerceResponse: () => {} },
      vipWall, premiumPassPrices, serverFeatureGate, vipWallUsage,
    },
  });
  const res = fakeRes();
  await route.default({ method: 'GET', headers: { authorization: 'Bearer t' }, query: {} }, res);
  assert.equal(res.statusCode, 200);
  const now = res.body.asOf ? Date.parse(res.body.asOf) : Date.now();
  const view = resolveVipWallState({
    signedIn: true, statusLoaded: true, status: { success: true, membership }, wall: res.body, now,
  });
  return { view, now, body: res.body, asked };
}

const USED_IN_THE_WEEK = [
  { feature: 'rabbit_hunt', month: 'trial', usage_count: 34 },
  { feature: 'time_bank_seconds', month: 'trial', usage_count: 420 },
  // Another count of the same player's: never part of the week.
  { feature: 'rabbit_hunt', month: '2026-12', usage_count: 900 },
];

test('a player on the free week sees the trial, with the days that are really left', async () => {
  const { view, now, asked } = await page(report('trial', RUNNING), NOT_A_MEMBER, { usage: USED_IN_THE_WEEK, throws: 46 });
  assert.equal(view.state, 'trial');
  assert.equal(trialDaysLeft(view.trial, now), 3);
  assert.equal(view.trial.totalDays, 7);
  assert.equal(view.trial.endsAt, RUNNING.ends_at);
  assert.deepEqual(view.trial.recap, { rabbitHunts: 34, timeBanks: 21, throwables: 46, handsWithHud: null, diamondCost: null });
  assert.deepEqual(asked.find(([name]) => name === 'fn_vip_entitlement_report')[1], { p_user_id: ME });
});

test('a player whose week ended sees the expired view and what the week was worth', async () => {
  const { view } = await page(report('none', ENDED), NOT_A_MEMBER, { usage: USED_IN_THE_WEEK, throws: 46 });
  assert.equal(view.state, 'trial_expired');
  // 34 hunts at 10, 21 time banks at 15, and 36 throws past the 10 everyone gets at 2.
  assert.deepEqual(view.trial.recap, { rabbitHunts: 34, timeBanks: 21, throwables: 46, handsWithHud: null, diamondCost: 727 });
});

test('the Without VIP column is what a player without VIP is charged, not the member price', async () => {
  // 2026-12-24: the wall went live reading diamond_cost, and printed 5 where the server charged 10.
  const { body } = await page(report('none', NOT_AVAILABLE), NOT_A_MEMBER);
  const without = Object.fromEntries(body.groups.flatMap((group) => group.rows).map((row) => [row.id, row.without]));
  assert.equal(without['rabbit-hunt'], '10 Diamonds Each');
  assert.equal(without['time-bank'], '15 Diamonds Each');
  assert.equal(without.squeeze, '10 Diamonds A Session');
  assert.equal(without.throwables, '10 Free A Month, Then 2 Diamonds Each');
});

test('a paying member always sees the member view, week or no week', async () => {
  for (const trial of [NOT_AVAILABLE, RUNNING, ENDED]) {
    const { view, body } = await page(report('vip', trial), CARD_MEMBER);
    assert.equal(view.state, 'member');
    assert.equal(body.trial, null, 'a member is sent no trial at all');
  }
  const lifetime = await page(report('lifetime', ENDED), { isVip: true, tier: 'lifetime', recurring: false });
  assert.equal(lifetime.view.state, 'member');
  assert.equal(lifetime.view.lifetime, true);
});

test('while the switch is off everyone sees what they saw before', async () => {
  const { view, body } = await page(report('none', NOT_AVAILABLE), NOT_A_MEMBER);
  assert.equal(view.state, 'non_member');
  assert.equal(body.trial, null);
});

test('a week that has not begun, a pass and a failed read are not a trial', async () => {
  for (const answer of [
    report('none', { ...NOT_AVAILABLE, status: 'not_started' }),
    report('pass', NOT_AVAILABLE),
    report('none', undefined),
    null,
    new Error('statement timeout'),
  ]) {
    const { view, body } = await page(answer, NOT_A_MEMBER);
    assert.equal(view.state, 'non_member');
    assert.equal(body.trial, null);
  }
});

test('a week nobody used, or whose use could not be read, shows its dates and no figures', async () => {
  const unused = await page(report('none', ENDED), NOT_A_MEMBER);
  assert.equal(unused.view.state, 'trial_expired');
  assert.equal(unused.view.trial.recap, null);
  const unread = await page(report('trial', RUNNING), NOT_A_MEMBER, { errors: { throw_usage: { message: 'timeout' } } });
  assert.equal(unread.view.state, 'trial');
  assert.equal(unread.view.trial.recap, null, 'never zeroes');
});
