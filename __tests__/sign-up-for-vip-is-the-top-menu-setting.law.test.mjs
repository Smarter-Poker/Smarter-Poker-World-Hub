/**
 * SIGN UP FOR VIP IS THE TOP SETTING IN THE WORLD HUB HAMBURGER MENU, AND IT
 * ALWAYS SAYS THE TRUE THING FOR THE ACCOUNT LOOKING AT IT.
 *
 * Dan, 2026-12-17, verbatim: "the top setting under both the world hub page,
 * and the poker arena page in the hamburger menu's should be 'sign up for
 * vip'. where they are offered the $1 Monthly VIP for the first month 25 Chips
 * & 500 Diamonds." Then "THEY SHOULD BOTH SAY $1", and "FULLY BUILD, FIX AND
 * ENHANCE ALL OF THESE ... HARDEN EACH AND EVERY ONE".
 *
 * What these pins stop coming back:
 *  - a failed renewal offered "Sign Up For VIP" and then refused by Checkout
 *    (ACTIVE_SUBSCRIPTION_EXISTS): the row must say Update Your Card and lead
 *    to the card, because the server decides the state from the same records;
 *  - VIP access read as a VIP signup (Dan, 2026-12-17: "make sure if they
 *    have never signed up for the $1 vip it is never hidden"; CLAUDE.md
 *    10.46): a free-month member keeps the $1 row; only a Card or Lifetime
 *    member loses it; a paid term checkout refuses shows Keep Your VIP in its
 *    last week;
 *  - a row that sends a $1 buyer to Stripe before the $20 renewal terms
 *    (Dan, 2026-12-17: "they need to know that the following month, they will
 *    be charged the $20") have been shown;
 *  - a member flashed the plate while loading, or still shown it after paying;
 *  - two apps writing their own words: one module owns the copy, Club Arena
 *    mirrors it word for word (its own law pins the same table);
 *  - a row that decides a price or starts a checkout by itself.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import {
  fnv1a32,
  parseVipMenuOffer,
  readVipSignupEntry,
  resolveVipMenuOffer,
  vipMenuRowVisible,
  vipSignupCopyVariant,
  vipSignupRowCopy,
  vipSignupRowHref,
  VIP_TERM_ENDING_NOTICE_DAYS,
} from '../src/lib/store/vipMenuOffer.mjs';
import { VIP_SIGNUP_PROMO } from '../src/lib/store/vipSignupPromo.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const menu = read('src/components/ui/HamburgerMenu.jsx');
const row = read('src/components/ui/VipSignupMenuRow.jsx');
const route = read('pages/api/store/vip-membership-status.js');
const NOW = Date.parse('2026-12-17T22:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const intro = { eligible: true, reason: null };
const notIntro = (reason = 'already_subscribed') => ({ eligible: false, reason });

test('the drawer renders the VIP row once, ahead of Notifications and every other row', () => {
  assert.equal(menu.match(/<VipSignupMenuRow\b/g)?.length, 1, 'rendered once');
  const vip = menu.indexOf('<VipSignupMenuRow');
  const notifications = menu.indexOf('renderNavigation(NOTIFICATIONS_MENU_ROW');
  assert.ok(vip > 0 && notifications > vip, 'the VIP row is above Notifications');
  const searching = menu.indexOf('{searching ? (');
  assert.ok(vip > searching, 'it lives in the drawer body, not the header');
  assert.doesNotMatch(menu.slice(searching, vip).split(') : (').pop(), /renderMenuItem|renderNavigation\(/,
    'no menu row renders ahead of it');
});

test('the server decides the state in a fixed order from the records Checkout charges from', () => {
  const base = { introDecision: intro, now: NOW };
  assert.equal(resolveVipMenuOffer({ ...base, isLifetime: true }).state, 'member');
  assert.equal(resolveVipMenuOffer({ ...base, activeCardStatus: 'active' }).state, 'member');
  assert.equal(resolveVipMenuOffer({ ...base, activeCardStatus: 'trialing' }).state, 'member');
  // A failed renewal is never offered a checkout Checkout would refuse.
  for (const status of ['past_due', 'unpaid']) {
    assert.equal(resolveVipMenuOffer({ ...base, otherCardStatus: status }).state, 'update_card', status);
  }
  for (const status of ['incomplete', 'paused']) {
    assert.equal(resolveVipMenuOffer({ ...base, otherCardStatus: status }).state, 'member', status);
  }
  // A subscription read that failed is unknown, never a guess.
  assert.equal(resolveVipMenuOffer({ ...base, subscriptionsUnread: true }).state, 'unknown');
  // An undefined status is "none", never "could not read": the flag is explicit.
  assert.equal(resolveVipMenuOffer({ ...base, otherCardStatus: undefined }).state, 'intro');
  assert.equal(resolveVipMenuOffer(base).state, 'intro');
  assert.equal(resolveVipMenuOffer({ ...base, introDecision: notIntro('verify_contact') }).state, 'verify');
  // No $10 price (Dan, 2026-12-25): a used $1 month means the regular price,
  // whatever else a caller passes.
  assert.equal(resolveVipMenuOffer({ ...base, introDecision: notIntro() }).state, 'regular');
  assert.equal(
    resolveVipMenuOffer({ ...base, introDecision: notIntro(), comebackDecision: { eligible: true, reason: null } }).state,
    'regular',
  );
  assert.equal(resolveVipMenuOffer({ ...base, introDecision: { eligible: null } }).state, 'unknown');
});

test('VIP access is not a VIP signup: a free month keeps the $1 row, only Card or Lifetime loses it', () => {
  const ending = new Date(NOW + 3 * DAY).toISOString();
  const later = new Date(NOW + 20 * DAY).toISOString();
  const freeMonth = (introDecision, endsAt = later) =>
    resolveVipMenuOffer({ entitlementActive: true, entitlementEndsAt: endsAt, introDecision, now: NOW });
  assert.equal(freeMonth(intro).state, 'intro', 'a free-month member who never signed up keeps the $1 row');
  assert.equal(freeMonth(intro, ending).state, 'intro', 'even in the last week: the signup is still theirs');
  assert.equal(freeMonth(notIntro('verify_contact')).state, 'verify');
  assert.equal(vipMenuRowVisible(freeMonth(intro), true), true, 'shown although the live VIP flag is on');
  assert.equal(vipMenuRowVisible(freeMonth(notIntro('verify_contact')), true), true);
  assert.equal(resolveVipMenuOffer({ isLifetime: true, introDecision: intro, now: NOW }).state, 'member');
  assert.equal(resolveVipMenuOffer({ activeCardStatus: 'active', introDecision: intro, now: NOW }).state, 'member');
  assert.equal(vipMenuRowVisible(null, true), false, 'nothing is flashed while the answer loads');
});

test('a paid term checkout refuses shows Keep Your VIP only in its last week, priced by what follows it', () => {
  const ending = new Date(NOW + 3 * DAY).toISOString();
  const later = new Date(NOW + (VIP_TERM_ENDING_NOTICE_DAYS + 1) * DAY).toISOString();
  const running = notIntro('vip_term_running');
  const offer = resolveVipMenuOffer({
    entitlementActive: true, entitlementEndsAt: ending, introDecision: running, now: NOW,
  });
  assert.equal(offer.state, 'term_ending');
  assert.equal(offer.afterTermState, 'regular');
  assert.equal(offer.firstPeriodCents, 2000);
  assert.equal(offer.termEndsAt, ending);
  assert.equal(resolveVipMenuOffer({ entitlementActive: true, entitlementEndsAt: later, introDecision: running, now: NOW }).state, 'member');
  // An unread subscription may be the Card plan behind the entitlement: say nothing.
  assert.equal(
    resolveVipMenuOffer({ entitlementActive: true, entitlementEndsAt: ending, subscriptionsUnread: true, introDecision: running, now: NOW }).state,
    'unknown',
  );
  // An ending term is followed by the regular price, never a $10 one.
  assert.equal(
    resolveVipMenuOffer({
      entitlementActive: true, entitlementEndsAt: ending, introDecision: running,
      comebackDecision: { eligible: true, reason: null }, now: NOW,
    }).afterTermState,
    'regular',
  );
});

test('the reader refuses any answer it does not fully understand', () => {
  const ok = (menuOffer) => parseVipMenuOffer(true, { success: true, menuOffer });
  const good = resolveVipMenuOffer({ introDecision: intro, now: NOW });
  assert.equal(ok(good).state, 'intro');
  assert.equal(ok({ ...good, version: 2 }), null);
  assert.equal(ok({ ...good, state: 'free' }), null);
  assert.equal(ok({ ...good, state: 'comeback' }), null, 'the removed $10 state is not an answer');
  assert.equal(ok({ ...good, regularCents: 1500 }), null);
  assert.equal(ok({ ...good, state: 'term_ending', termEndsAt: null }), null);
  assert.equal(parseVipMenuOffer(false, { success: true, menuOffer: good }), null);
});

test('who sees it: nobody while loading, never a member, a paying member hidden at once, an ending term shown', () => {
  assert.equal(vipMenuRowVisible(null, false), false);
  assert.equal(vipMenuRowVisible({ state: 'member' }, false), false);
  assert.equal(vipMenuRowVisible({ state: 'intro' }, false), true);
  for (const state of ['regular', 'unknown', 'update_card']) {
    assert.equal(vipMenuRowVisible({ state }, true), false, `${state}: a payment that just landed hides it`);
  }
  assert.equal(vipMenuRowVisible({ state: 'update_card' }, false), true);
  assert.equal(vipMenuRowVisible({ state: 'term_ending', termEndsAt: '2026-12-20T00:00:00Z' }, true), true);
});

test('the words, exactly, with every price read from the offer terms', () => {
  assert.equal(VIP_SIGNUP_PROMO.chips, 25);
  assert.equal(VIP_SIGNUP_PROMO.diamonds, 500);
  const words = (offer, opts) => vipSignupRowCopy(offer, opts);
  assert.deepEqual(words({ state: 'intro' }, { variant: 'a' }),
    { label: 'Sign Up For VIP', line: 'Includes 25 Chips And 500 Diamonds', pill: '$1 First Month', tone: 'chrome' });
  assert.deepEqual(words({ state: 'intro' }, { variant: 'b' }),
    { label: 'Sign Up For VIP', line: 'Get 25 Chips And 500 Diamonds With VIP', pill: 'Just $1', tone: 'chrome' });
  // No phone free month exists (Dan, 2026-12-17: "its $1 VIP Only"): an
  // account whose email is not verified yet is still sold the $1 first month.
  assert.deepEqual(words({ state: 'verify' }),
    { label: 'Sign Up For VIP', line: 'Verify Your Email To Unlock It', pill: '$1 First Month', tone: 'chrome' });
  for (const state of ['intro', 'verify', 'regular', 'update_card', 'unknown']) {
    for (const variant of ['a', 'b']) {
      const all = Object.values(words({ state }, { variant })).join(' ');
      assert.doesNotMatch(all, /phone|free month|free vip/i, `${state}/${variant}`);
    }
  }
  assert.equal(words({ state: 'comeback' }).pill, null, 'no words exist for a $10 first month');
  assert.equal(words({ state: 'regular' }).line, '20 Promo Chips And 500 Diamonds Every Month');
  assert.equal(words({ state: 'regular' }).pill, '$20/Month');
  assert.deepEqual(words({ state: 'update_card' }), {
    label: 'Update Your Card',
    line: 'Renewal Failed. Update Your Card To Turn VIP Back On.',
    pill: 'Action Needed',
    tone: 'alert',
  });
  const ending = words({ state: 'term_ending', termEndsAt: '2026-12-24T18:00:00Z', afterTermState: 'intro' });
  assert.equal(ending.label, 'Keep Your VIP');
  assert.equal(ending.line, 'Your VIP Ends Dec 24. Keep It With 25 Chips And 500 Diamonds');
  assert.equal(ending.pill, '$1 First Month');
  assert.equal(words({ state: 'term_ending', termEndsAt: '2026-12-24T18:00:00Z', afterTermState: 'unknown' }).pill, null);
  // The price pill sits under the words, never beside them (a 375 px render
  // showed a right-hand pill cutting the label to "Sign Up ...").
  assert.match(row, /\{copy\.line\}<\/span>\s*\{copy\.pill \?/);
  assert.doesNotMatch(row, /max-width: 340px/);
  assert.equal(words({ state: 'unknown' }).pill, null);
  // An app store prices the membership inside the native app: no price at all.
  assert.equal(words({ state: 'intro' }, { native: true }).pill, null);
  assert.doesNotMatch(words({ state: 'intro' }, { native: true }).line, /\$/);
  for (const state of ['intro', 'verify', 'regular', 'update_card', 'unknown']) {
    const c = words({ state });
    assert.doesNotMatch(`${c.label} ${c.line} ${c.pill || ''}`, /\u2014/, `${state}: no em dash`);
  }
});

test('the wording test splits players the same way in both apps (shared vectors)', () => {
  assert.equal(fnv1a32('vip-signup-copy-v1:00000000-0000-4000-8000-000000000001'), 1862036236);
  assert.equal(vipSignupCopyVariant('00000000-0000-4000-8000-000000000001'), 'a');
  assert.equal(vipSignupCopyVariant('11111111-2222-4333-8444-555555555555'), 'a');
  assert.equal(vipSignupCopyVariant('b'), 'b');
  assert.equal(vipSignupCopyVariant('c'), 'a');
  assert.equal(vipSignupCopyVariant(null), 'a');
});

test('every state leads to the one page that can act on it; the row starts nothing itself', () => {
  // Never straight to Stripe: the $20 renewal terms are shown first.
  assert.equal(vipSignupRowHref({ state: 'intro' }, { entry: 'wh_menu' }), '/hub/vip-membership/monthly?entry=wh_menu');
  assert.equal(vipSignupRowHref({ state: 'update_card' }, { entry: 'wh_menu' }), '/hub/vip-membership/manage?entry=wh_menu');
  for (const state of ['intro', 'verify', 'regular', 'term_ending', 'unknown']) {
    assert.equal(vipSignupRowHref({ state }, { entry: 'wh_menu' }), '/hub/vip-membership/monthly?entry=wh_menu', state);
  }
  assert.equal(readVipSignupEntry('ca_menu'), 'ca_menu');
  assert.equal(readVipSignupEntry('evil'), null);
  assert.ok(existsSync(new URL('../pages/hub/vip-membership/[plan].js', import.meta.url)));
  assert.ok(existsSync(new URL('../pages/hub/vip-membership/manage.js', import.meta.url)));
  assert.doesNotMatch(row, /create-checkout-session|billing-portal|fetch\(/, 'the row starts no checkout of its own');
});

test('the status route reads the failed renewal and publishes the one decision', () => {
  assert.match(route, /\.in\('status', \['past_due', 'unpaid', 'incomplete', 'paused'\]\)/);
  assert.match(route, /startsWith\('sub_'\)/, 'only a Card subscription decides update_card');
  assert.match(route, /resolveVipMenuOffer\(\{/);
  assert.match(route, /subscriptionsUnread: Boolean\(subscriptionResult\.error \|\| settlingResult\.error\)/);
  assert.match(route, /success: true,\s*phoneOffer,\s*menuOffer,/);
  assert.match(route, /renewalFailed: menuOffer\.state === 'update_card'/);
});

test('the purchase page never starts a checkout on its own, and says when a refused term opens', () => {
  const page = read('pages/hub/diamond-store.js');
  const offer = read('src/lib/store/vipMenuOffer.mjs');
  assert.doesNotMatch(offer, /start=checkout/, 'the row never skips the renewal terms');
  assert.doesNotMatch(page, /query\??\.start\b|vipAutoStart/, 'no URL starts a checkout');
  assert.match(page, /\(Boolean\(vipTermRunningUntil\) && vipCardReady && !lifetimeSelected\) \|\|/);
  assert.match(page, /Card Checkout For This Plan Opens That Day/);
  // A verified Card VIP payment tells every open tab, like the diamond path,
  // and the row re-reads on it (a free-month member's live flag never moves).
  const done = page.slice(page.indexOf("captureStoreEvent('checkout_complete'"));
  assert.match(done.slice(0, done.indexOf('return;')), /broadcastSync\('smarter_poker_vip_sync', 'refresh_vip'\)/);
  const hook = read('src/lib/store/useVipIntroOffer.js');
  assert.match(hook, /listenBroadcast\('smarter_poker_vip_sync', reread\)/);
  assert.match(hook, /addEventListener\('vip-status-changed', reread\)/);
});

test('the plate carries no gold or yellow and the VIP page\'s own crest, never another crown', () => {
  /* Dan, 2026-12-17: "we don't use yellow anywhere on smarter.poker" and
     "crown is fine, you just need a more dynamic icon... that one is very
     generic", then, of a hand-drawn chrome crown, "use what we already use in
     the vip page". The first plate shipped a gold rim and a lucide line crown;
     the second a drawn SVG crown. Both are refused here. */
  const row = readFileSync(new URL('../src/components/ui/VipSignupMenuRow.jsx', import.meta.url), 'utf8');
  const crest = readFileSync(new URL('../src/components/store/StoreCards.js', import.meta.url), 'utf8');
  const css = row.match(/VIP_SIGNUP_PLATE_CSS = `([\s\S]*?)`;/)[1];
  const amber = (text) => {
    const hits = [];
    for (const m of text.matchAll(/#([0-9a-f]{6})\b/gi)) {
      const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
      if (r > 150 && g > 100 && b < g * 0.7 && r - b > 90 && !(r > 200 && g < 140)) hits.push(m[0]);
    }
    for (const m of text.matchAll(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/g)) {
      const [r, g, b] = m.slice(1, 4).map(Number);
      if (r > 150 && g > 100 && b < g * 0.7 && r - b > 90 && !(r > 200 && g < 140)) hits.push(m[0]);
    }
    return hits;
  };
  assert.deepEqual(amber(css), [], 'gold/yellow in the plate CSS');
  assert.doesNotMatch(row, /import \{[^}]*\bCrown\b[^}]*\} from 'lucide-react'/);
  // The row wears the exact crest the VIP plan cards wear, and nothing else.
  assert.match(row, /VIP_SIGNUP_CREST_SRC = '\/images\/smarterdesign\/headers\/vip-crest\.webp'/);
  assert.ok(crest.includes('/images/smarterdesign/headers/vip-crest.webp'), 'the VIP page no longer uses this crest');
  assert.match(row, /<img src=\{VIP_SIGNUP_CREST_SRC\}/);
  assert.doesNotMatch(row, /<svg|VipChromeCrown|from 'lucide-react';[\s\S]*\bCrown\b/);
  assert.ok(existsSync(new URL('../public/images/smarterdesign/headers/vip-crest.webp', import.meta.url)));
  assert.doesNotMatch(row, /tone: 'gold'|data-tone='gold'/);
});

test('the World drawer pixel references leave out the server-decided VIP row', () => {
  /* #4257 put the row in every World drawer and the Training drawer reference
     went red on main for every pull request (2026-12-17): the row's words and
     even its presence depend on the account and on a server answer that lands
     after the drawer opens, so no fixed image can hold it. */
  const spec = readFileSync(new URL('../e2e/022-world-menu-visual.spec.ts', import.meta.url), 'utf8');
  assert.match(spec, /style: '\[data-menu-top="vip-signup"\]\{display:none!important\}'/);
  const row = readFileSync(new URL('../src/components/ui/VipSignupMenuRow.jsx', import.meta.url), 'utf8');
  assert.match(row, /data-menu-top="vip-signup"/);
});
