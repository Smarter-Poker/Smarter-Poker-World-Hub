/**
 * THE 500 DIAMONDS AND 25 CHIPS ARE EARNED BY THE PAID $1 VIP SIGNUP, NOT BY
 * THE PHONE; EVERY PAID RENEWAL EARNS 25 PROMO CHIPS (Dan, 2026-12-14).
 *
 *   "they need to actually sign up for vip, with a credit card and $1 cost to
 *    get this promo."
 *   "if they verify there phone number they will still get 1 month vip, but
 *    only vip. no diamonds, no 25 chips."
 *   "recurring billing should award 20 promo chips and 500 diamonds."
 *
 * Dan, 2026-12-17, superseding the phone half: "eliminate the 'verify your
 * phone number' for one month free vip, that doesn't exist anymore, its $1
 * VIP Only." then "no don't retire it completly, they can still get 500
 * diamonds for verifying there phone number... make that the promo and thing
 * to do to get more phone number validations." The phone now pays its own
 * 500 Diamonds (op signup:<uid>) and no VIP; the $1 signup's 500 Diamonds
 * (op vip-signup:<uid>) and 25 chips are separate and unchanged. Pinned by
 * __tests__/phone-verification-pays-diamonds-not-vip.law.test.mjs.
 *
 * The database side (the gate on both signup-chip doors and the two awards)
 * is pinned in Club Arena:
 * tests/vip-signup-promo-is-earned-by-the-dollar-signup.law.test.ts.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { paymentTest as test } from './helpers/vip-payment-fixtures.mjs';
import { paidCharge, vipItem, vipLine } from './helpers/vip-payment-fixtures.mjs';

import { vipPromoAwardFor, applyVipPromoAward } from '../src/lib/store/vipPromoAwards.mjs';
import { VIP_SIGNUP_PROMO, VIP_SIGNUP_PROMO_COPY } from '../src/lib/store/vipSignupPromo.mjs';
import { VIP_INTRO_OFFER } from '../src/lib/store/vipIntroOffer.mjs';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
/** JavaScript with comments removed, so prose cannot satisfy or trip a pin. */
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const USER = '11111111-2222-4333-8444-555555555555';
const SUB = 'sub_promo';
const intro = (extra = {}) => ({
  id: SUB, livemode: false, current_period_start: 1_800_000_000, current_period_end: 1_802_592_000, customer: 'cus_exact', latest_invoice: 'in_promo1',
  items: { data: [vipItem()] },
  status: 'active',
  metadata: { vip_tier: 'monthly', vip_intro_offer: VIP_INTRO_OFFER.metadataValue },
  ...extra,
});
const outcome = (extra = {}) => ({ projected: true, userId: USER, tier: 'monthly', status: 'active', subscription: intro(), ...extra });
const invoice = (extra = {}) => ({
  id: 'in_promo1', livemode: false, lines: vipLine(SUB, extra.amount_paid === 20000 ? 20000 : 2000), customer: 'cus_exact', currency: 'usd', payment_intent: 'pi_exact',
  charge: paidCharge(extra.id || 'in_promo1', extra.amount_paid ?? 100),
  subscription: SUB,
  billing_reason: 'subscription_create',
  status: 'paid',
  paid: true,
  amount_paid: 100,
  status_transitions: { paid_at: 1_800_000_000 },
  ...extra,
});

test('the terms: $1 buys 500 Diamonds, 25 chips and a VIP month; the phone buys 500 Diamonds and no VIP', () => {
  assert.equal(VIP_SIGNUP_PROMO.priceUsd, 1);
  assert.equal(VIP_SIGNUP_PROMO.diamonds, 500);
  assert.equal(VIP_SIGNUP_PROMO.chips, 25);
  assert.equal(VIP_SIGNUP_PROMO.renewalChips, 25);
  assert.equal(VIP_SIGNUP_PROMO.renewalDiamonds, 500);
  assert.match(VIP_SIGNUP_PROMO_COPY.offerLine, /\$1 First Month.*500 Diamonds.*25 Chips/);
  assert.equal(VIP_SIGNUP_PROMO.phoneDiamonds, 500);
  assert.equal(VIP_SIGNUP_PROMO.phoneVipDays, 0);
  for (const key of ['phoneTitle', 'phoneLine', 'phoneShort', 'phoneMenu']) {
    assert.match(VIP_SIGNUP_PROMO_COPY[key], /500 Free Diamonds/, `${key} must promise the 500 Diamonds`);
    assert.doesNotMatch(VIP_SIGNUP_PROMO_COPY[key], /VIP|Chip|Month/i, `${key} must promise no VIP and no chips`);
  }
});

test('the paid $1 first invoice earns the signup award', () => {
  const award = vipPromoAwardFor(outcome(), invoice());
  assert.equal(award.kind, 'signup');
  assert.equal(award.rpc, 'fn_sp_settle_vip_paid_invoice');
  assert.equal(award.args.p_stripe_invoice_id, 'in_promo1');
  assert.equal(award.args.p_amount_paid_cents, 100);
});

test('a paid monthly renewal earns the 20 promo chip award, once per invoice id', () => {
  const award = vipPromoAwardFor(outcome({ subscription: intro({ latest_invoice: 'in_renew1' }) }), invoice({ id: 'in_renew1', billing_reason: 'subscription_cycle', amount_paid: 2000 }));
  assert.equal(award.kind, 'renewal');
  assert.equal(award.rpc, 'fn_sp_settle_vip_paid_invoice');
  assert.equal(award.args.p_stripe_invoice_id, 'in_renew1');
});

test('a paid yearly renewal earns the same 25 promo chips the store promises', async () => {
  const award = vipPromoAwardFor(outcome({ tier: 'yearly', subscription: intro({ items: { data: [vipItem(20000)] } }) }), invoice({ billing_reason: 'subscription_cycle', amount_paid: 20000 }));
  assert.equal(award.rpc, 'fn_sp_settle_vip_paid_invoice');
  assert.match(await read('pages/hub/diamond-store.js'), /a: VIP_RENEWAL_BONUS_ANSWER,/);
  assert.match(await read('src/lib/promo/promoChipRules.mjs'), /25 Promo Chips Credited On Every Paid Monthly And Yearly Renewal/);
});

test('nothing is earned by a failed, open, retrying, free or unprojected invoice', () => {
  const cases = [
    [outcome(), invoice({ status: 'open', paid: false })],
    [outcome(), invoice({ billing_reason: 'subscription_cycle', status: 'open', paid: false, amount_paid: 0 })],
    [outcome(), invoice({ amount_paid: 0 })],
    [outcome(), invoice({ status: 'void' })],
    [outcome(), invoice({ paid: false })],
    [outcome(), invoice({ subscription: 'sub_other' })],
    [outcome(), invoice({ billing_reason: 'subscription_update' })],
    [outcome({ projected: false }), invoice()],
    [undefined, invoice()],
    [outcome({ tier: 'yearly' }), invoice()],
    [outcome({ tier: 'lifetime' }), invoice({ billing_reason: 'subscription_cycle', amount_paid: 20000 })],
  ];
  for (const [o, i] of cases) assert.equal(vipPromoAwardFor(o, i), null, JSON.stringify(i));
  // A returning member's $20 first month is not the $1 signup offer. It is a
  // $20 charge, and the page promises every one of those the same (2026-12-25).
  const first = vipPromoAwardFor(outcome({ subscription: intro({ metadata: { vip_tier: 'monthly' } }) }), invoice({ amount_paid: 2000 }));
  assert.deepEqual([first.kind, first.args.p_kind, first.args.p_amount_paid_cents], ['renewal', 'renewal', 2000]);
});

test('database failures and missing award functions both require a retry', async () => {
  const db = (answer) => ({ rpc: async () => answer });
  await assert.rejects(
    applyVipPromoAward(db({ data: null, error: { code: '08006', message: 'connection lost' } }), outcome(), invoice(), () => {}),
    /failed/
  );
  await assert.rejects(applyVipPromoAward(
    db({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }), outcome(), invoice(), () => {}
  ), /Could not find the function/);
  const refused = await applyVipPromoAward(
    db({ data: { success: false, status: 'no_union_club', amount: 0, diamonds: 500 }, error: null }), outcome(), invoice({ billing_reason: 'subscription_cycle', amount_paid: 2000 }), () => {}
  );
  assert.equal(refused.status, 'no_union_club');
});

test('the webhook asks for the award after the membership is projected and before the notice', async () => {
  const webhook = code(await read('pages/api/store/webhooks/stripe.js'));
  const handler = webhook.slice(webhook.indexOf('async function handleInvoicePaymentSucceeded('));
  const projected = handler.indexOf('await handleStripeSubscriptionEvent(subscriptionId, { triggerInvoice: invoice })');
  const award = handler.indexOf('await applyVipPromoAward(getSupabase(), outcome, invoice)');
  const notice = handler.indexOf('await sendVipLifecycleNotice(outcome');
  assert.ok(projected > -1 && award > projected && notice > award);
});

test('verifying a phone pays 500 Diamonds under the welcome op, no VIP and no chips of its own', async () => {
  const route = code(await read('pages/api/sms/verify-otp.js'));
  assert.doesNotMatch(route, /award_diamonds_v2/);
  assert.equal((route.match(/rpc\('fn_ca_mint'/g) || []).length, 1, 'one mint: the 500 phone Diamonds');
  assert.match(route, /p_op_id: `signup:\$\{authedUserId\}`/, 'the phone mint uses the lifetime-once welcome op, never vip-signup:');
  assert.doesNotMatch(route, /vip-signup:/);
  assert.doesNotMatch(route, /rpc\('fn_sp_grant_promo_signup_chips'/);
  assert.doesNotMatch(route, /rpc\('fn_ca_signup_bonus'/);
  // The only money call left asks for the chips of an already-paid $1 signup.
  assert.match(route, /requestVipSignupChips\(supabase, authedUserId\)/);
  assert.doesNotMatch(route, /updateFields\.(is_vip|vip_expires_at|vip_tier)/);
});

test('a login never pays welcome Diamonds any more', async () => {
  const route = code(await read('pages/api/auth/ensure-profile.js'));
  assert.doesNotMatch(route, /rpc\('fn_ca_mint'/);
  assert.doesNotMatch(route, /signup:\$\{user_id\}/);
});

test('the chips after a later phone verification come only through the recorded claim door', async () => {
  const lib = code(await read('src/lib/store/vipSignupPromo.mjs'));
  assert.match(lib, /rpc\('fn_sp_vip_signup_promo_claim_chips'/);
  assert.doesNotMatch(lib, /rpc\('fn_ca_signup_bonus'/);
});
