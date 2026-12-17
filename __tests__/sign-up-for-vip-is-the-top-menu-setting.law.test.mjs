/**
 * SIGN UP FOR VIP IS THE TOP SETTING IN THE WORLD HUB HAMBURGER MENU.
 *
 * Dan, 2026-12-17, verbatim: "the top setting under both the world hub page,
 * and the poker arena page in the hamburger menu's should be 'sign up for
 * vip'. where they are offered the $1 Monthly VIP for the first month 25 Chips
 * & 500 Diamonds."
 *
 * The row renders above Notifications for everyone who is not a member, leads
 * to the one page where a card subscription starts, and promises the $1 first
 * month only when the server says the account qualifies.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { VIP_SIGNUP_PROMO } from '../src/lib/store/vipSignupPromo.mjs';
import { VIP_MONTHLY_PURCHASE_PATH } from '../src/lib/store/vipIntroPrompt.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const menu = read('src/components/ui/HamburgerMenu.jsx');
const row = read('src/components/ui/VipSignupMenuRow.jsx');

test('the drawer renders the VIP row once, ahead of Notifications and everything after it', () => {
  assert.equal(menu.match(/<VipSignupMenuRow\b/g)?.length, 1, 'rendered once');
  const vip = menu.indexOf('<VipSignupMenuRow');
  const notifications = menu.indexOf('renderNavigation(NOTIFICATIONS_MENU_ROW');
  assert.ok(vip > 0 && notifications > vip, 'the VIP row is above Notifications');
  const searching = menu.indexOf('{searching ? (');
  assert.ok(vip > searching, 'it lives in the drawer body, not the header');
  assert.doesNotMatch(menu.slice(searching, vip).split(') : (').pop(), /renderMenuItem|renderNavigation\(/,
    'no menu row renders ahead of it');
});

test('the row says Sign Up For VIP and offers the first month with 25 Chips and 500 Diamonds', () => {
  assert.match(row, /VIP_SIGNUP_MENU_LABEL = 'Sign Up For VIP'/);
  assert.equal(VIP_SIGNUP_PROMO.priceUsd, 1);
  assert.equal(VIP_SIGNUP_PROMO.chips, 25);
  assert.equal(VIP_SIGNUP_PROMO.diamonds, 500);
  // The figures are read from the promo terms, never typed into the row.
  assert.match(row, /pill: `\$\$\{VIP_SIGNUP_PROMO\.priceUsd\} First Month`/);
  assert.match(row, /Includes \$\{VIP_SIGNUP_PROMO\.chips\} Chips And \$\{VIP_SIGNUP_PROMO\.diamonds\} Diamonds/);
  assert.doesNotMatch(row, /\u2014/, 'no em dash in player-facing copy');
});

test('it opens the monthly purchase page, where the card subscription starts', () => {
  assert.equal(VIP_MONTHLY_PURCHASE_PATH, '/hub/vip-membership/monthly');
  assert.ok(existsSync(new URL('../pages/hub/vip-membership/[plan].js', import.meta.url)));
  assert.match(row, /: VIP_MONTHLY_PURCHASE_PATH;/);
  assert.match(row, /vipSignInHref\('vip-monthly', VIP_MONTHLY_PURCHASE_PATH\)/, 'a visitor signs in and lands on the same page');
  assert.doesNotMatch(row, /create-checkout-session|fetch\(/, 'the row starts no checkout of its own');
});

test('the price it promises is the server answer, and a member never sees the row', () => {
  assert.match(row, /useVipIntroPrompt\(userId, \{ enabled: Boolean\(isOpen\) && shown \}\)/);
  assert.match(row, /VIP_SIGNUP_MENU_COPY\[prompt\.state\] \|\| VIP_SIGNUP_MENU_COPY\.regular/, 'unknown falls back to the regular price');
  assert.match(row, /if \(isVip === true\) return 'member';/);
  assert.match(row, /return vipResolved === true \? 'player' : 'unknown';/, 'an unanswered VIP check is unknown, not not-VIP');
  assert.match(row, /if \(!shown\) return null;/);
});
