/**
 * VIP HAS NO $10 PRICE.
 *
 * Dan, the owner, 2026-12-25, verbatim: "THERE IS NO $10 VIP PRICE".
 *
 * Dan, the same day, 1:30 PM Chicago, verbatim: "THEY PAY $20 OR DON'T GET IT,
 * THEY CAN QUIT ANYTIME THEY WANT, BUT WE AREN'T REDUCING THE PRICE EVER."
 *
 * VIP by card is the $1 first month (once, for an account that never used
 * it), then $20 a month. Nothing else. A returning or lapsed member is
 * offered the regular $20 month and nothing cheaper. Cancel anytime stays.
 *
 * Why it broke. On 2026-11-27, PR #3135 added a "comeback price": a lapsed
 * card member was offered a one-time $10 first month through a second Stripe
 * coupon. The owner never ordered it. It was built as a sibling of the $1
 * first month (its own offer module, eligibility decision, coupon, checkout
 * branch, menu state, store card, stipend skip and ledger table), so every
 * rule about "the discounted first month" quietly became a rule about two
 * prices. No law said how many first-month prices exist, so a second one
 * passed every check.
 *
 * What was removed on 2026-12-25: the two offer modules, the coupon and its
 * checkout branch, the `comeback` menu state, the status route field, the
 * "Welcome Back" store card and wall offer, the stipend skip, the webhook's
 * second ledger and the digest note. Nobody was ever charged $10: the ledger
 * had no rows and no card subscription had ever been cancelled.
 *
 * This law is the count: one discounted first month, the $1 one.
 *
 * Run: node --test __tests__/vip-has-no-ten-dollar-price.law.test.mjs
 * Against another tree: VIP_LAW_ROOT=/path/to/checkout node --test ...
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = process.env.VIP_LAW_ROOT
  ? path.resolve(process.env.VIP_LAW_ROOT)
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));
const load = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);

const OWNER_RULING = 'THERE IS NO $10 VIP PRICE';
const OWNER_FOLLOW_UP =
  "THEY PAY $20 OR DON'T GET IT, THEY CAN QUIT ANYTIME THEY WANT, BUT WE AREN'T REDUCING THE PRICE EVER.";

/* The identifiers are assembled from parts so this file never contains one
   of the names it forbids. */
const WORD = ['come', 'back'].join('');
const CAP = WORD[0].toUpperCase() + WORD.slice(1);

const REMOVED_FILES = Object.freeze([
  `src/lib/store/vip${CAP}Offer.mjs`,
  `src/lib/store/vip${CAP}Eligibility.js`,
  `__tests__/vip-${WORD}-price.test.mjs`,
]);

const FORBIDDEN = Object.freeze([
  { name: 'the removed ledger and metadata names', pattern: new RegExp(`vip_${WORD}`, 'i') },
  { name: 'the removed offer modules', pattern: new RegExp(`vip${CAP}`) },
  { name: 'the removed offer field', pattern: new RegExp(`${WORD}Offer`) },
  { name: 'the removed confirmation key', pattern: new RegExp(`${WORD}Cents`) },
  { name: 'the removed decision', pattern: new RegExp(`${WORD}Decision`) },
  { name: 'the removed Stripe coupon', pattern: new RegExp(`sp-vip-${WORD}`, 'i') },
  { name: 'the removed stipend counter', pattern: new RegExp(`${WORD}PeriodSkipped`) },
  { name: 'a $10 first month', pattern: /\$10(?:\.00)?\s+(?:First\s+Month|Today,\s+Then|For\s+One\s+Month)/i },
  { name: 'a first month for $10', pattern: /First\s+(?:VIP\s+)?Month\s+(?:Is|For|At)\s+\$10\b/i },
  { name: `a $10 ${WORD}`, pattern: new RegExp(`\\$10\\s+${WORD}`, 'i') },
  { name: 'a welcome back price', pattern: /Welcome\s+Back\s+Price/i },
]);

const SOURCE_ROOTS = Object.freeze(['pages', 'src', 'scripts']);
const SOURCE_EXT = /\.(m?jsx?|tsx?|cjs|json|css)$/;
const SKIP_DIRS = new Set(['node_modules', '__tests__', '__mocks__', 'tests', 'test', '.next']);
/* The installed schema is recorded as it is: the table the removed price
   created stays until a database migration of its own drops it. */
const SCHEMA_RECORDS = new Set([
  'scripts/ci/world-hub-schema-manifest.json',
  'scripts/ci/unbatched-in-baseline.json',
]);

function walk(relDir, out = []) {
  const abs = path.join(ROOT, relDir);
  if (!fs.existsSync(abs)) return out;
  for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
    const rel = path.posix.join(relDir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(rel, out);
    } else if (SOURCE_EXT.test(entry.name) && !/\.test\.[a-z]+$/.test(entry.name) && !SCHEMA_RECORDS.has(rel)) {
      out.push(rel);
    }
  }
  return out;
}

test(`the owner's ruling: "${OWNER_RULING}"`, () => {
  const prose = (rel) => read(rel).replace(/\s+/g, ' ');
  assert.ok(prose('CLAUDE.md').includes(OWNER_RULING), 'CLAUDE.md states the ruling');
  assert.ok(prose('CLAUDE.md').includes(OWNER_FOLLOW_UP), 'CLAUDE.md states the follow-up ruling');
  const note = prose('docs/changelog/2026-12-25-vip-has-no-ten-dollar-price.md');
  assert.ok(note.includes(OWNER_RULING) && note.includes(OWNER_FOLLOW_UP), 'the change note quotes both rulings');
});

test('the removed $10 price files do not come back', () => {
  for (const rel of REMOVED_FILES) {
    assert.equal(exists(rel), false, `${rel} was removed on 2026-12-25 and must not return`);
  }
  for (const rel of ['package.json', '.vercelignore', '__tests__/helpers/shared-run-exclusions.json']) {
    assert.doesNotMatch(read(rel), new RegExp(`vip-${WORD}-price`), `${rel} names the removed test`);
  }
});

test('no app or script source names the $10 price', () => {
  const files = SOURCE_ROOTS.flatMap((dir) => walk(dir));
  assert.ok(files.length > 1000, `the scan must see the source tree (saw ${files.length} files)`);
  const hits = [];
  for (const rel of files) {
    const lines = read(rel).split('\n');
    lines.forEach((line, index) => {
      for (const { name, pattern } of FORBIDDEN) {
        if (pattern.test(line)) hits.push(`${rel}:${index + 1} ${name}`);
      }
    });
  }
  assert.deepEqual(hits, [], `"${OWNER_RULING}" (Dan, 2026-12-25)`);
});

test('the scan catches each thing it forbids', () => {
  const samples = [
    `.from('vip_${WORD}_redemptions')`,
    `metadata.vip_${WORD}_offer`,
    `VIP_${WORD.toUpperCase()}_OFFER.firstPeriodCents`,
    `import { x } from './vip${CAP}Offer.mjs'`,
    `body.${WORD}Offer?.eligible`,
    `offer.${WORD}Cents`,
    `const ${WORD}Decision = null`,
    `couponId: 'sp-vip-${WORD}-month-10usd'`,
    `stats.${WORD}PeriodSkipped += 1`,
    'Subscribe With Card: $10 First Month, Then $20/Month',
    'Welcome Back. $10 Today, Then $20/Month.',
    'Come Back For $10 For One Month.',
    'Your First VIP Month Is $10, Then $20/Month.',
    `the $10 ${WORD} and $20 monthly`,
    'The Welcome Back Price Is Not Available',
  ];
  for (const sample of samples) {
    assert.ok(FORBIDDEN.some(({ pattern }) => pattern.test(sample)), `not caught: ${sample}`);
  }
  // The real prices and the unrelated welcome-back promotions are not caught.
  for (const allowed of [
    'Subscribe With Card: $1 First Month, Then $20/Month',
    '$100 diamond package',
    'welcomeBackOffer.mjs',
    'Welcome Back Offer: 500 Diamonds',
    `${WORD.toUpperCase()}25`,
    `${WORD}_kid`,
  ]) {
    assert.ok(!FORBIDDEN.some(({ pattern }) => pattern.test(allowed)), `wrongly caught: ${allowed}`);
  }
});

test('a used $1 month means the regular $20 price, in the menu and after an ending term', async () => {
  const menu = await load('src/lib/store/vipMenuOffer.mjs');
  const { VIP_INTRO_OFFER } = await load('src/lib/store/vipIntroOffer.mjs');
  assert.equal(VIP_INTRO_OFFER.firstPeriodCents, 100);
  assert.equal(VIP_INTRO_OFFER.regularCents, 2000);

  assert.equal(menu.VIP_MENU_OFFER_VERSION, 1);
  assert.deepEqual(
    [...menu.VIP_MENU_OFFER_STATES],
    ['member', 'intro', 'verify', 'regular', 'update_card', 'term_ending', 'unknown'],
  );

  const now = Date.parse('2026-12-25T18:00:00Z');
  const day = 24 * 60 * 60 * 1000;
  // What a caller written for the removed price would still pass in.
  const stale = { [`${WORD}Decision`]: { eligible: true, reason: null } };
  const usedReasons = ['already_subscribed', 'offer_off', 'vip_term_running'];

  for (const reason of usedReasons) {
    for (const extra of [{}, stale]) {
      const offer = menu.resolveVipMenuOffer({ introDecision: { eligible: false, reason }, now, ...extra });
      assert.equal(offer.state, 'regular', reason);
      assert.equal(offer.firstPeriodCents, 2000, reason);
      assert.equal(offer.regularCents, 2000, reason);
      assert.equal(offer.afterTermState, null, reason);

      const ending = menu.resolveVipMenuOffer({
        entitlementActive: true,
        entitlementEndsAt: new Date(now + 2 * day).toISOString(),
        introDecision: { eligible: false, reason },
        now,
        ...extra,
      });
      assert.equal(ending.state, 'term_ending', reason);
      assert.equal(ending.afterTermState, 'regular', reason);
      assert.equal(ending.firstPeriodCents, 2000, reason);
    }
  }

  // Every answer the resolver can give, over every input it reads.
  const decisions = [
    null,
    { eligible: true, reason: null },
    { eligible: null, reason: 'eligibility_unknown' },
    { eligible: false, reason: 'verify_contact' },
    ...usedReasons.map((reason) => ({ eligible: false, reason })),
  ];
  const statuses = [null, 'active', 'trialing', 'past_due', 'unpaid', 'incomplete', 'paused'];
  const ends = [null, new Date(now + 2 * day).toISOString(), new Date(now + 20 * day).toISOString()];
  const amounts = new Set();
  for (const introDecision of decisions) {
    for (const activeCardStatus of [null, 'active', 'trialing']) {
      for (const otherCardStatus of statuses) {
        for (const entitlementEndsAt of ends) {
          for (const flags of [0, 1, 2, 3, 4, 5, 6, 7]) {
            const offer = menu.resolveVipMenuOffer({
              isLifetime: Boolean(flags & 1),
              subscriptionsUnread: Boolean(flags & 2),
              entitlementActive: Boolean(flags & 4),
              activeCardStatus,
              otherCardStatus,
              entitlementEndsAt,
              introDecision,
              now,
              ...stale,
            });
            assert.ok(menu.VIP_MENU_OFFER_STATES.includes(offer.state), offer.state);
            assert.notEqual(offer.state, WORD);
            assert.notEqual(offer.afterTermState, WORD);
            assert.ok([null, 'intro', 'regular', 'unknown'].includes(offer.afterTermState), String(offer.afterTermState));
            amounts.add(offer.firstPeriodCents);
          }
        }
      }
    }
  }
  assert.deepEqual([...amounts].sort((a, b) => Number(a) - Number(b)), [null, 100, 2000], 'only $1 and $20 are ever quoted');

  // The reader both apps share refuses the removed state, and no words exist for it.
  const good = menu.resolveVipMenuOffer({ introDecision: { eligible: false, reason: 'already_subscribed' }, now });
  assert.equal(menu.parseVipMenuOffer(true, { success: true, menuOffer: good }).state, 'regular');
  assert.equal(menu.parseVipMenuOffer(true, { success: true, menuOffer: { ...good, state: WORD } }), null);
  const termEnding = { ...good, state: 'term_ending', termEndsAt: new Date(now + day).toISOString(), afterTermState: WORD };
  assert.equal(menu.parseVipMenuOffer(true, { success: true, menuOffer: termEnding }).afterTermState, 'unknown');
  for (const state of menu.VIP_MENU_OFFER_STATES) {
    for (const afterTermState of ['intro', 'regular', 'unknown']) {
      const copy = menu.vipSignupRowCopy({ state, termEndsAt: new Date(now + day).toISOString(), afterTermState });
      assert.doesNotMatch(`${copy.label} ${copy.line} ${copy.pill || ''}`, /\$10\b/, `${state}/${afterTermState}`);
    }
  }
});

test('the checkout confirmation has one discounted key, and it is the $1 one', async () => {
  const { subscriptionCheckoutOfferConfirmation } = await load('src/lib/store/verifiedCheckoutUrl.mjs');
  const account = '11111111-2222-4333-8444-555555555555';
  const monthly = { id: 'vip-monthly', interval: 'month', price: 20 };
  assert.equal(subscriptionCheckoutOfferConfirmation(account, monthly).totalCents, 2000);
  assert.equal(subscriptionCheckoutOfferConfirmation(account, { ...monthly, introCents: 100 }).totalCents, 100);
  assert.equal(subscriptionCheckoutOfferConfirmation(account, { ...monthly, introCents: 1000 }), null, 'a $10 first month is not a reviewable offer');
  const stale = subscriptionCheckoutOfferConfirmation(account, { ...monthly, [`${WORD}Cents`]: 1000 });
  assert.equal(stale.totalCents, 2000, 'the removed key buys nothing');
  assert.equal(Object.hasOwn(stale, `${WORD}Cents`), false);
});

test('checkout creates and applies exactly one discounted first-month coupon, the $1 one', async () => {
  const { VIP_INTRO_OFFER, vipIntroCouponParams } = await load('src/lib/store/vipIntroOffer.mjs');
  const params = vipIntroCouponParams();
  assert.equal(params.id, VIP_INTRO_OFFER.couponId);
  assert.equal(params.duration, 'once');
  assert.equal(params.currency, 'usd');
  assert.equal(params.amount_off, 1900, '$20 less $19 is the $1 first month');

  const checkout = read('pages/api/store/create-checkout-session.js').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
  assert.deepEqual(checkout.match(/stripe\.coupons\.create\(\w+\(\)\)/g), ['stripe.coupons.create(vipIntroCouponParams())']);
  assert.equal(checkout.match(/stripe\.coupons\.create\(/g).length, 1);
  const retrieved = [...checkout.matchAll(/stripe\.coupons\.retrieve\(([^)]*)\)/g)].map((match) => match[1]);
  assert.ok(retrieved.length >= 1);
  assert.deepEqual([...new Set(retrieved)], ['VIP_INTRO_OFFER.couponId']);
  assert.deepEqual(
    checkout.match(/sessionConfig\.discounts\s*=[^;]*;/g),
    ['sessionConfig.discounts = [{ coupon: preparedCheckout.intro.couponId }];'],
    'one discount is ever applied to a VIP Checkout Session',
  );
  assert.doesNotMatch(checkout, /allow_promotion_codes\s*:\s*true/, 'no typed-in code can make another first-month price');
  assert.deepEqual(
    [...new Set(checkout.match(/async function ensureVip\w*Coupon\b/g))],
    ['async function ensureVipIntroCoupon'],
  );
  // Every first-month amount the route can put on an offer is the $1 one.
  const firstPeriod = [...checkout.matchAll(/(\w+)\.firstPeriodCents/g)].map((match) => match[1]);
  assert.deepEqual([...new Set(firstPeriod)].sort(), ['VIP_INTRO_OFFER', 'intro']);
  assert.deepEqual(
    [...new Set(checkout.match(/preparedCheckout\??\.(?!intro\b)\w+\.firstPeriodCents/g) || [])],
    [],
  );
  assert.match(checkout, /hasIntro \? \[\.\.\.subscriptionOfferKeys, 'introCents'\] : subscriptionOfferKeys/);

  // The webhook admits on one discounted month. The stipend reads none: every
  // monthly charge, first or later, is paid through its own invoice.
  const { VIP_DISCOUNTED_ADMISSION_DENIALS } = await load('src/lib/store/vipDiscountedAdmission.mjs');
  assert.deepEqual(Object.values(VIP_DISCOUNTED_ADMISSION_DENIALS), ['vip_intro_card_reused']);
  assert.equal(read('pages/api/cron/vip-stipend.js').match(/\b(\w+)PeriodSkipped: 0/g), null);
});
