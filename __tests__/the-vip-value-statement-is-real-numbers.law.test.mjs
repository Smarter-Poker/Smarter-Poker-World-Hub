/**
 * THE VALUE STATEMENT ON THE VIP PAGE IS REAL NUMBERS (2026-12-24).
 *
 * What a member used this month, what it would have cost at the prices the
 * server charges, the next card charge, and when the allowances reset. A
 * figure that was not read is left out. The page used to fill a missing price
 * from a copy in the app, print $20 from a constant and call the reset
 * "January 1" when it happens on the evening of December 31 in Central time.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement, loadJsx, renderToStaticMarkup } from './helpers/render-jsx.mjs';
import { vipSavings, vipUsageMeters, vipUsageNudge } from '../src/lib/store/vipWallState.mjs';
import { readVipNextCharge } from '../src/lib/store/vipWallUsage.mjs';

const RESET = '2027-01-01T00:00:00.000Z';
const NOW = Date.parse('2026-12-24T18:00:00Z');
const PRICES = { rabbit_hunt: 10, time_bank_seconds: 15, throwable: 2, throwable_free: 10 };
const USAGE = { rabbitHunts: 20, timeBanks: 38, throwables: 142, resetsAt: RESET };
const CHARGE = { at: '2027-01-11T21:30:37.000Z', cents: 2000, first: true };
const MEMBER = { state: 'member', lifetime: false, recurring: true, ending: false, tier: 'monthly', until: CHARGE.at };

const { VipWallStatus } = await loadJsx('src/components/vip/VipWall.jsx');
const draw = (wall, view = {}, now = NOW) => renderToStaticMarkup(createElement(VipWallStatus, {
  view: { ...MEMBER, ...view }, wall, offer: { kind: 'regular', plate: {} }, offerOpen: false, now,
})).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('the statement: used, what it would have cost, the charge, the reset', () => {
  const text = draw({ usage: USAGE, prices: PRICES, nextCharge: CHARGE });
  assert.match(text, /Your First \$20 Charge Is On January 11, 2027\. Cancel Anytime After The First 10 Days Of Activation\./);
  assert.match(text, /1,034 Diamonds Your Use This Month Would Have Cost Without VIP/); // 20*10 + 38*15 + (142-10)*2
  assert.match(text, /20 Of 500 Used/);
  assert.match(text, /Allowances Reset December 31 At 6:00 PM Central/);
  assert.match(draw({ usage: USAGE, prices: PRICES, nextCharge: { ...CHARGE, first: false } }), /Your Next \$20 Charge Is On/);
});

test('a price, a meter or a charge that was not read is left out, never zero and never a stand-in', () => {
  for (const missing of Object.keys(PRICES)) {
    const { [missing]: _, ...rest } = PRICES;
    assert.equal(vipSavings(USAGE, rest), null, missing);
  }
  assert.equal(vipSavings(USAGE, null), null);
  assert.equal(vipSavings({ ...USAGE, throwables: null }, PRICES), null);
  assert.deepEqual(vipUsageMeters({ ...USAGE, throwables: null }).map((meter) => meter.id), ['rabbitHunts', 'timeBanks']);
  const text = draw({ usage: { ...USAGE, throwables: null }, prices: null, nextCharge: null });
  assert.doesNotMatch(text, /Would Have Cost|Throwables|\$|null|NaN|Invalid/);
  assert.match(text, /Renews January 11, 2027\. Cancel Anytime After The First 10 Days Of Activation\./);
});

const ME = 'me';
const database = ({ row, signup = null, renewals = [], errors = {} }) => ({
  from(table) {
    const answer = { data: { vip_subscriptions: row, vip_signup_promo_awards: signup, vip_renewal_promo_awards: renewals }[table], error: errors[table] || null };
    const chain = new Proxy({}, { get: (_, name) => (name === 'then' ? (done) => done(answer)
      : (...args) => { if (name === 'eq' && args[0] === 'user_id') assert.equal(args[1], ME); return chain; }) });
    return chain;
  },
});
const CARD = { stripe_subscription_id: 'sub_1', status: 'active', price_usd: 20, current_period_end: CHARGE.at, cancel_at_period_end: false };
const SIGNUP = { stripe_subscription_id: 'sub_1', amount_paid_cents: 100 };

test('the charge is the member\'s own record: first after the $1 month, next after a renewal, none when it will not renew', async () => {
  const now = new Date(NOW);
  const ask = (input) => readVipNextCharge(database(input), ME, now);
  assert.deepEqual(await ask({ row: CARD, signup: SIGNUP }), CHARGE);
  assert.equal((await ask({ row: CARD, signup: SIGNUP, renewals: [{ stripe_subscription_id: 'sub_1' }] })).first, false);
  // A later subscription is not the one the $1 was paid on.
  assert.equal((await ask({ row: { ...CARD, stripe_subscription_id: 'sub_2' }, signup: SIGNUP })).first, false);
  assert.equal((await ask({ row: CARD, signup: SIGNUP, errors: { vip_renewal_promo_awards: {} } })).first, false);
  assert.equal((await ask({ row: { ...CARD, price_usd: null }, signup: SIGNUP })).cents, null);
  for (const row of [null, { ...CARD, cancel_at_period_end: true }, { ...CARD, stripe_subscription_id: 'diamond_1' },
    { ...CARD, current_period_end: '2026-12-01T00:00:00Z' }]) assert.equal(await ask({ row }), null);
  assert.equal(await ask({ row: CARD, errors: { vip_subscriptions: {} } }), null);
});

test('the quiet line: last ten days, one barely used allowance, not for Lifetime or an unread meter', () => {
  const day = (iso) => Date.parse(`${iso}T18:00:00Z`);
  assert.deepEqual(vipUsageNudge(USAGE, { now: NOW }), { label: 'Rabbit Hunts', left: 480, until: RESET });
  assert.equal(vipUsageNudge(USAGE, { now: day('2026-12-21') }), null);
  assert.ok(vipUsageNudge(USAGE, { now: day('2026-12-22') }));
  assert.equal(vipUsageNudge(USAGE, { now: Date.parse(RESET) }), null);
  assert.equal(vipUsageNudge({ ...USAGE, rabbitHunts: 50 }, { now: NOW }), null, 'a tenth used is used');
  assert.equal(vipUsageNudge({ ...USAGE, rabbitHunts: null }, { now: NOW }), null);
  assert.equal(vipUsageNudge(USAGE, { now: NOW, lifetime: true }), null);
  assert.equal(vipUsageNudge(USAGE, { now: NOW, accessEnds: '2026-12-28T00:00:00Z' }).until, '2026-12-28T00:00:00Z');
  assert.match(draw({ usage: USAGE, prices: PRICES, nextCharge: CHARGE }), /You Have 480 Rabbit Hunts Left Until December 31 At 6:00 PM Central\./);
  assert.doesNotMatch(draw({ usage: USAGE, prices: PRICES }, {}, day('2026-12-10')), /Rabbit Hunts Left Until/);
});
