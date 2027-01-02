/**
 * LAW (Dan, 2026-12-31): a player who can take the $1 VIP is never told they
 * "already have" it.
 *
 * Felted84, on a free VIP term, tapped Join VIP For $1 eleven times in five
 * minutes and each time read "A VIP subscription checkout is already open for
 * this account". He had opened Checkout two minutes earlier in another
 * browser and not paid; Stripe keeps that one Checkout open for about an hour
 * and the server refuses a second. That day 18 of 32 VIP checkout starts ended
 * this way. The account was never ineligible: the database rule
 * (vip_running_term_blocks_card_checkout) answered false for all 366 members
 * on a free term who had not taken the $1.
 *
 * So an already-open Checkout is continued, not refused, and the page says
 * "already a member" only on the server's known answer.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const STORE = readFileSync(new URL('../pages/hub/diamond-store.js', import.meta.url), 'utf8');
const between = (from, to) => STORE.slice(STORE.indexOf(from), STORE.indexOf(to, STORE.indexOf(from)));

test('an already-open Checkout shows no error and counts no failure', () => {
  const branch = between("if (error?.code === 'SUBSCRIPTION_CHECKOUT_EXISTS' && !resume) {", "console.warn('VIP subscription error:'");
  assert.match(branch, /shouldLookupOpenCheckout = true;/);
  assert.match(branch, /return false;\s*\}\s*$/, 'the branch must leave before the error toast');
  assert.doesNotMatch(branch, /showStoreToast\('error'/);
  assert.doesNotMatch(branch, /checkout_failed/);
});

test('the tap continues into that same open Checkout, and only for the terms just reviewed', () => {
  assert.match(STORE, /if \(shouldLookupOpenCheckout && attemptIsCurrent\(\)\) \{\s*return continueOpenVipCheckout\(offerConfirmation\);/);
  const body = between('const continueOpenVipCheckout = async (reviewed) => {', '// Merchandise checkout lives in');
  assert.match(body, /await findVipCheckout\(\)/, 'the strict server lookup decides what is open');
  assert.match(body, /found\.state === 'open' &&\s*found\.plan === reviewed\?\.plan &&\s*found\.due === reviewed\?\.totalCents/);
  assert.match(body, /return startStripeCheckout\(VIP_MEMBERSHIP\[found\.plan\], found\);/, 'it resumes; it never creates a second Checkout');
  assert.match(body, /getElementById\('vip-checkout-recovery'\)/, 'any other answer leads to the recovery panel, not a dead end');
  assert.doesNotMatch(body, /showStoreToast\('error'/);
});

test('a resumed Checkout that fails cannot loop back into itself', () => {
  assert.match(STORE, /error\?\.code === 'SUBSCRIPTION_CHECKOUT_EXISTS' && !resume\)/);
});

test('the lookup answers its caller', () => {
  const lookup = between('async function findVipCheckout() {', 'const vipEntryFromUrl');
  for (const answer of ["return { owner, state: 'empty' };", "return { owner, state: 'receipt', sessionId: result.sessionId };", 'return { ...result, owner };']) {
    assert.ok(lookup.includes(answer), answer);
  }
});

test('"You Are Already A VIP Member" is said only on the server\'s known answer', () => {
  assert.match(
    STORE,
    /const vipNothingToBuy = vipTier === 'lifetime' \|\| vipWallHasCard\s*\|\| \(vipIntro\.eligible === false && vipIntro\.reason !== VIP_INTRO_VERIFY_REASON\);/
  );
  assert.match(STORE, /!vipProduct\.gift && vipNothingToBuy && \(\s*<section className=\{vipStyles\.memberStatus\} aria-label="Your VIP Membership">/);
});

test('a real checkout failure says why', () => {
  assert.match(STORE, /captureStoreEvent\('checkout_failed', \{ route: 'vip', type: 'subscription', reason: failureReason \}\);/);
});
