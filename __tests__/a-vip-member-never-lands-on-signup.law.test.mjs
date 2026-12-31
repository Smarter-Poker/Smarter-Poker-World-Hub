/**
 * A PAYING VIP MEMBER NEVER LANDS ON SIGN UP FOR VIP (Dan, 2026-12-30).
 * "JOEMAMA HAS VIP, AND IT STILL BROUGHT HIM TO THE SIGN UP FOR VIP PAGE."
 * The plan pages never asked who was looking, so every link had to.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { VIP_MEMBER_HOME, hasVipMembershipToManage, memberOpenedSignup } from '../src/lib/store/vipMemberLanding.mjs';

const card = { membership: { isVip: true, tier: 'monthly', recurring: true } };
const lifetime = { membership: { isVip: true, tier: 'lifetime', recurring: false } };
const failed = { membership: { isVip: false, tier: 'monthly', recurring: false, renewalFailed: true } };
const freeMonth = { membership: { isVip: true, tier: 'monthly', recurring: false, source: 'complimentary' } };
const monthly = { plan: 'monthly', gift: false };

test('a Card, Lifetime or failed-renewal member is taken from every plan address to their membership', () => {
  for (const status of [card, lifetime, failed]) {
    assert.equal(hasVipMembershipToManage(status), true);
    for (const plan of ['monthly', 'yearly', 'lifetime'])
      assert.equal(memberOpenedSignup({ status, product: { plan, gift: false }, query: {} }), true);
    for (const plan of ['vip-monthly', ['vip-yearly'], 'vip-lifetime'])
      assert.equal(memberOpenedSignup({ status, product: null, query: { plan } }), true);
  }
});

test('nobody else is moved: no answer, not a member, or a free month that may still take the $1', () => {
  for (const status of [null, undefined, {}, freeMonth, { membership: { isVip: false, recurring: false } }])
    assert.equal(memberOpenedSignup({ status, product: monthly, query: { plan: 'vip-monthly' } }), false);
});

test('a member keeps their receipt, gifts and the VIP page itself', () => {
  assert.equal(memberOpenedSignup({ status: card, product: monthly, query: {}, receipt: { status: 'complete' } }), false);
  assert.equal(memberOpenedSignup({ status: card, product: monthly, query: { session_id: 'cs_live_x' } }), false);
  assert.equal(memberOpenedSignup({ status: card, product: { plan: 'monthly', gift: true }, query: {} }), false);
  assert.equal(memberOpenedSignup({ status: card, product: null, query: {} }), false);
});

test('the store page asks, draws no plan to buy for a member, and Manage never sends them back', () => {
  const store = readFileSync('pages/hub/diamond-store.js', 'utf8');
  assert.match(store, /if \(memberAtSignup\) router\.replace\(VIP_MEMBER_HOME\);/);
  assert.match(store, /!vipWallHasCard && <section id="vip-plans"/);
  assert.equal(VIP_MEMBER_HOME, '/hub/vip-membership/manage');
  assert.doesNotMatch(readFileSync('pages/hub/vip-membership/manage.js', 'utf8'), /router\.(push|replace)\([^)]*vip-membership['"`?/]/);
});

test('the VIP button in the header, shown to members only, opens their membership', () => {
  for (const file of ['src/components/ui/UniversalHeader.js', 'src/components/commander/CommanderLayout.jsx'])
    assert.match(readFileSync(file, 'utf8'), /onVip=\{\(\) => router\.push\('\/hub\/vip-membership\/manage'\)\}/, file);
});
