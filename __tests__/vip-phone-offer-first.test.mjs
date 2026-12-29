/**
 * PHONE VERIFICATION REWARD FIRST (Dan, 2026-11-27).
 *
 * "If a user hasn't already verified their phone number and received their
 * 1st month free and 500 diamonds, they should do that now (if they try to
 * use any feature or game or anything else that requires diamonds or a VIP
 * membership). If they haven't used the free one, they should be prompted to
 * do that first, or skip and sign up."
 *
 * PHONE VERIFICATION PAYS 500 DIAMONDS, NEVER VIP (Dan, 2026-12-17):
 *   "eliminate the 'verify your phone number' for one month free vip, that
 *    doesn't exist anymore, its $1 VIP Only."
 *   "no don't retire it completly, they can still get 500 diamonds for
 *    verifying there phone number... make that the promo and thing to do to
 *    get more phone number validations."
 * History: 2026-11-27 to 2026-12-14 the step offered the free VIP month and
 * 500 Diamonds; 2026-12-14 to 2026-12-17 the VIP month only. The step now
 * offers 500 Diamonds once per account and never a VIP month.
 *
 * Pins: the eligibility decision mirrors what verify-otp pays, unknown is
 * never eligible, every VIP / Diamond prompt shows the phone step first, Skip
 * reveals the existing prompt, and the verify page returns the member to
 * where they were (same-origin /hub paths only).
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  PHONE_VERIFY_PATH,
  PHONE_WELCOME_DIAMONDS,
  PHONE_WELCOME_VIP_DAYS,
  decidePhoneWelcomeOffer,
  parsePhoneWelcomeOffer,
  phoneOfferCopy,
  phoneVerifyHref,
  readPhoneOfferSkipped,
  rememberPhoneOfferSkipped,
  safeHubReturnPath,
} from '../src/lib/store/phoneWelcomeOfferTerms.mjs';

const ROOT = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, ROOT), 'utf8');
const NOW = new Date('2026-11-27T12:00:00Z');
const unverified = { phone_verified: false, is_vip: false, vip_tier: null, vip_expires_at: null, created_at: '2026-11-01T00:00:00Z' };
const facts = (over = {}) => ({ profile: unverified, email: 'p@example.com', disposable: false, paid: { paid: false }, now: NOW, ...over });

// Dan, 2026-12-17: phone verification pays 500 Diamonds once, never VIP.
test('an unverified account is offered 500 Diamonds and no VIP month', () => {
  assert.equal(PHONE_WELCOME_DIAMONDS, 500);
  assert.equal(PHONE_WELCOME_VIP_DAYS, 0);
  assert.deepEqual(decidePhoneWelcomeOffer(facts()), { eligible: true, reason: null, vipDays: 0, diamonds: 500 });
});

test('an account the welcome ledger already paid is not offered the Diamonds again', () => {
  assert.deepEqual(decidePhoneWelcomeOffer(facts({ paid: { paid: true, reason: 'paid_at_birth' } })), { eligible: false, reason: 'already_claimed' });
  assert.deepEqual(decidePhoneWelcomeOffer(facts({ paid: { paid: true, reason: 'recorded' } })), { eligible: false, reason: 'already_claimed' });
});

test('verified and temporary-email accounts are not offered it', () => {
  assert.equal(decidePhoneWelcomeOffer(facts({ profile: { ...unverified, phone_verified: true } })).reason, 'already_verified');
  assert.equal(decidePhoneWelcomeOffer(facts({ disposable: true })).reason, 'disposable_email');
});

test('VIP status does not matter: the phone grants no VIP, so VIP and lifetime members are offered the Diamonds too', () => {
  for (const profile of [
    { ...unverified, is_vip: true, vip_expires_at: '2026-12-20T00:00:00Z' },
    { ...unverified, is_vip: true, vip_tier: 'lifetime' },
    { ...unverified, is_vip: true, vip_tier: 'monthly', vip_expires_at: '2026-11-01T00:00:00Z' },
  ]) {
    assert.deepEqual(decidePhoneWelcomeOffer(facts({ profile })), { eligible: true, reason: null, vipDays: 0, diamonds: 500 });
  }
});

test('anything unknown fails closed: never eligible', () => {
  for (const over of [
    { profile: null },
    { profile: { ...unverified, phone_verified: null } },
    { email: '' },
    { disposable: undefined },
    { paid: null },
    { paid: { paid: true, reason: 'unknown' } },
  ]) {
    const answer = decidePhoneWelcomeOffer(facts(over));
    assert.equal(answer.eligible, false, JSON.stringify(over));
  }
});

test('the client reads only an explicit eligible answer from a successful response', () => {
  const body = { success: true, phoneOffer: { eligible: true, reason: null, vipDays: 30, diamonds: 0 } };
  // A stale route that still reports a VIP month is read as 500 Diamonds, no VIP.
  assert.deepEqual(parsePhoneWelcomeOffer(true, body), { eligible: true, reason: null, vipDays: 0, diamonds: 500 });
  assert.equal(parsePhoneWelcomeOffer(false, body).eligible, false);
  assert.equal(parsePhoneWelcomeOffer(true, { success: false, phoneOffer: body.phoneOffer }).eligible, false);
  assert.equal(parsePhoneWelcomeOffer(true, { success: true }).eligible, false);
  assert.equal(parsePhoneWelcomeOffer(true, { success: true, phoneOffer: { eligible: 'yes' } }).eligible, false);
  assert.equal(parsePhoneWelcomeOffer(true, null).eligible, false);
  assert.equal(parsePhoneWelcomeOffer(true, { success: true, phoneOffer: { eligible: true, diamonds: -5 } }).diamonds, 500);
});

test('the return path is a same-origin hub path only', () => {
  assert.equal(safeHubReturnPath('/hub/trivia/endless'), '/hub/trivia/endless');
  assert.equal(safeHubReturnPath('/hub/diamond-store?tab=vip#vip-plans'), '/hub/diamond-store?tab=vip#vip-plans');
  assert.equal(safeHubReturnPath('/hub'), '/hub');
  for (const bad of ['https://evil.example/hub', '//evil.example/hub', '/hubx', '/auth/login', '/hub/../admin', '/hub/%2e%2e/admin', '/hub\\x', '/hub/verify-phone', null, 7]) {
    assert.equal(safeHubReturnPath(bad), null, String(bad));
  }
  assert.equal(phoneVerifyHref('/hub/trivia/endless'), `${PHONE_VERIFY_PATH}?next=%2Fhub%2Ftrivia%2Fendless`);
  assert.equal(phoneVerifyHref('https://evil.example'), PHONE_VERIFY_PATH);
});

test('the words are Title Case with no em dash, and promise 500 Diamonds, never a VIP month', () => {
  const owed = phoneOfferCopy({ diamonds: 500 });
  assert.equal(owed.title, 'Verify Your Phone For 500 Free Diamonds');
  assert.equal(owed.amount, '500');
  assert.equal(owed.unit, 'Diamonds');
  assert.equal(owed.bonus, null);
  assert.equal(owed.cta, 'Verify Phone Number');
  assert.equal(owed.skip, 'Skip');
  assert.deepEqual(phoneOfferCopy({ vipDays: 30, diamonds: 0 }), owed, 'a stale offer shape still says 500 Diamonds');
  for (const key of ['tag', 'title', 'copy', 'amount', 'unit', 'note']) assert.doesNotMatch(owed[key], /VIP|Month/, key);
  for (const value of Object.values(owed).filter(Boolean)) {
    assert.ok(!value.includes('\u2014'), value);

    for (const word of value.split(/\s+/)) {
      if (/^[a-z]/.test(word)) assert.fail(`not Title Case: "${word}" in "${value}"`);
    }
  }
});

test('Skip is remembered per account for the session only', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.equal(readPhoneOfferSkipped(storage, 'a'), false);
  rememberPhoneOfferSkipped(storage, 'a');
  assert.equal(readPhoneOfferSkipped(storage, 'a'), true);
  assert.equal(readPhoneOfferSkipped(storage, 'b'), false);
  assert.equal(readPhoneOfferSkipped(null, 'a'), false);
});

test('the figures match what verify-otp actually pays', async () => {
  const otp = await read('pages/api/sms/verify-otp.js');
  assert.match(otp, new RegExp(`PHONE_VERIFY_DIAMONDS = ${PHONE_WELCOME_DIAMONDS};`));
  assert.match(otp, /firstVerification = profile\.phone_verified !== true/);
  assert.match(otp, /welcomePackageAlreadyPaid\(supabase, authedUserId, profile\.created_at\)/, 'the route and the offer read the same ledger');
  assert.doesNotMatch(otp, /PHONE_VIP_TRIAL_DAYS|updateFields\.is_vip/);
});

test('the membership status route publishes phoneOffer from the shared decision', async () => {
  const route = await read('pages/api/store/vip-membership-status.js');
  assert.match(route, /select\('is_vip, vip_tier, vip_expires_at, phone_verified, created_at, stripe_customer_id'\)/);
  assert.match(route, /resolvePhoneWelcomeOffer\(getSupabase\(\), user, profile\)/);
  assert.match(route, /phoneOffer = \{ eligible: false, reason: 'unknown' \}/);
  assert.match(route, /success: true,\s*phoneOffer,/);
  const adapter = await read('src/lib/store/phoneWelcomeOffer.js');
  assert.match(adapter, /decidePhoneWelcomeOffer/);
  assert.match(adapter, /welcomePackageAlreadyPaid/);
  assert.match(adapter, /catch \(_error\) \{\s*return \{ eligible: false, reason: 'unknown' \};/);
});

test('every VIP and Diamond prompt shows the phone step first', async () => {
  const kit = await read('src/components/vip/VipKit.jsx');
  const prompt = kit.slice(kit.indexOf('export function VipUpgradePrompt'));
  assert.ok(prompt.indexOf('usePhoneOfferStep(') > 0 && prompt.indexOf('usePhoneOfferStep(') < prompt.indexOf('data-vip-upgrade-prompt'),
    'VipUpgradePrompt asks for the phone step before rendering the VIP price');
  assert.match(kit, /data-vip-phone-offer="verify"/);
  assert.match(kit, /data-vip-phone-offer="skip"/);

  const wired = {
    'src/components/gates/OutOfDiamondsModal.jsx': /phoneStep\.show/,
    'src/components/gates/GameCostPopup.jsx': /phoneStep\.show/,
    'src/components/trivia/StrategyTrivia.jsx': /<VipUpgradePrompt/,
    'src/components/memory-games/PreflopVipUpsell.jsx': /<VipPhoneOfferGate/,
    'pages/hub/diamond-store.js': /<VipPhoneOfferGate/,
  };
  for (const [path, pattern] of Object.entries(wired)) {
    assert.match(await read(path), pattern, path);
  }
  // Pages that render the shared VipUpgradePrompt inherit the step.
  for (const path of [
    // The Bankroll Manager's dashboard view (2026-11-28 page split).
    'src/components/bankroll/sections/DashboardSection.jsx',
    'pages/hub/settings.js',
    'pages/hub/trivia/[mode].js',
    'pages/hub/trivia/endless.js',
    'pages/hub/trivia/mixed.js',
    'pages/hub/trivia/survival-game.js',
    'pages/hub/trivia/time-attack.js',
  ]) {
    assert.match(await read(path), /<VipUpgradePrompt/, path);
  }
});

test('the verify page returns the member to the hub page they came from', async () => {
  // The page's own ?next= path (same-origin, relative only) carries the return.
  const page = await read('pages/hub/verify-phone.js');
  assert.match(page, /router\.query\.next/);
  assert.match(page, /const nextPath = queryNext \|\| pendingNext;/);
});

test('the stacked VIP phone offer can wrap within the mobile card', async () => {
  const css = await read('src/components/vip/VipKit.module.css');
  const title = css.match(/\.promptHeadStacked \.promptTitle\s*\{([^}]+)\}/)?.[1];
  assert.match(title, /white-space:\s*normal;/);
  assert.match(css, /\.prompt\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\);/);
});
