/**
 * LAW: a paid VIP reward is never silently unpaid (Dan, 2026-12-17: "make sure
 * all other accounts get the chips automatically in the future").
 *
 * Two silent holes: an award that landed in an engine break answered 'frozen',
 * the webhook told Stripe 200, and nothing ever paid it; and the daily digest
 * counted only the status 'failed', so a refusal never showed up.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { applyVipPromoAward } from '../src/lib/store/vipPromoAwards.mjs';
import { VIP_INTRO_OFFER } from '../src/lib/store/vipIntroOffer.mjs';
import { summarizeFailedVipPromoAwards } from '../src/lib/store/vipPromoReconciliation.mjs';

const SUB = 'sub_paid1';
const outcome = {
  projected: true,
  userId: '11111111-2222-4333-8444-555555555555',
  tier: 'monthly',
  status: 'active',
  subscription: { id: SUB, status: 'active', metadata: { vip_tier: 'monthly', vip_intro_offer: VIP_INTRO_OFFER.metadataValue } },
};
const invoice = (billing_reason) => ({
  id: 'in_paid1', subscription: SUB, billing_reason, status: 'paid', paid: true,
  amount_paid: billing_reason === 'subscription_create' ? 100 : 2000,
  status_transitions: { paid_at: 1_800_000_000 },
});
const apply = (reason, data) =>
  applyVipPromoAward({ rpc: async () => ({ data, error: null }) }, outcome, invoice(reason), () => {});
const signup = (chips_status, diamonds_status = 'granted') =>
  apply('subscription_create', { success: true, status: 'qualified', chips_status, diamonds_status });

test('a signup whose chips or Diamonds could not finish yet fails the event, so Stripe sends it again', async () => {
  for (const status of ['frozen', 'error', 'disburse_refused']) await assert.rejects(signup(status), /not finished/, status);
  for (const status of ['refused', 'error']) await assert.rejects(signup('granted', status), /not finished/, status);
});

test('a renewal that could not finish yet fails the event, so Stripe sends it again', async () => {
  for (const status of ['frozen', 'disburse_refused: locked', 'disburse_error: timeout']) {
    await assert.rejects(apply('subscription_cycle', { success: false, status }), /not finished/, status);
  }
});

test('a paid award, a waiting player and a final refusal are answers: the event completes', async () => {
  for (const status of ['granted', 'phone_not_verified', 'waiting_for_club_join', 'chip_dumping_disqualified']) {
    assert.equal((await signup(status)).status, 'qualified', status);
  }
  for (const data of [{ success: true, status: 'awarded' }, { success: true, status: 'already_awarded' }, { success: false, status: 'no_union_club' }]) {
    assert.equal((await apply('subscription_cycle', data)).status, data.status);
  }
});

test('the daily digest counts every paid reward that was not delivered, not only "failed"', () => {
  const row = (chips_status, diamonds_status = 'granted') => ({ chips_status, diamonds_status });
  const bad = summarizeFailedVipPromoAwards({
    signupAwards: [row('existing_player'), row('frozen'), row('pending'), row('granted', 'refused')],
    renewalAwards: [{ status: 'chip_dumping_disqualified' }, { status: 'frozen' }, { status: 'no_union_club' }],
  });
  assert.equal(bad.failedSignup.length, 4);
  assert.equal(bad.failedRenewal.length, 3);
  const good = summarizeFailedVipPromoAwards({
    signupAwards: [row('granted'), row('phone_not_verified'), row('waiting_for_club_join')],
    renewalAwards: [{ status: 'awarded' }],
  });
  assert.equal(good.ok, true);
});
