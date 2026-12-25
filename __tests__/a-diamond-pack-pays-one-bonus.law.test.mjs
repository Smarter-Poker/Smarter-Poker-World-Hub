/**
 * LAW: A DIAMOND PACK PAYS ONE BONUS, DECIDED BY THE DATABASE.
 *
 * Owner-approved 2026-12-22: 5 percent from $25, 10 percent from $50, 10
 * percent on every pack for a VIP (the better, never both), and the first card
 * purchase doubled once per person, 2,500 extra at most, or the percentage when
 * that is more. The rules are
 * one database row, smarter_private.diamond_pack_bonus_terms (Club Arena
 * migration 20261223112304). The store shows the database's answer, freezes it
 * on the pending purchase before Stripe can take a payment, and works out no
 * bonus of its own.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  freezeDiamondPackBonus,
  loadDiamondPackOffers,
  withAccountPackBonus,
} from '../src/lib/store/diamondPackOffers.mjs';
import {
  DIAMOND_STOREFRONT_FALLBACK_PACKAGES as VISITOR,
  betterDiamondStorefrontOffer,
  personalizeDiamondStorefrontPackages,
} from '../src/lib/store/diamondStorefrontCatalog.mjs';
import { normalizeVerifiedDiamondPackages } from '../src/lib/store/verifiedStoreCatalog.mjs';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const answering = (data, error = null) => ({ rpc: async () => ({ data, error }) });
/** The database's answer for one kind of buyer, in the shape fn_diamond_pack_offers returns. */
const offersOf = (bonus, who) =>
  loadDiamondPackOffers(
    answering({
      version: 1,
      vip: false,
      first_purchase: false,
      vip_percent: 10,
      ...who,
      packages: Object.fromEntries(
        VISITOR.map((p) => [p.id, { diamonds: p.diamonds, percent_bonus: 0, ...bonus(p) }])
      ),
    }),
    'user'
  );

test('the offline copy is the ladder a visitor sees', () => {
  for (const pkg of VISITOR) {
    const percent = pkg.price >= 50 ? 10 : pkg.price >= 25 ? 5 : 0;
    assert.equal(pkg.bonus, (pkg.diamonds * percent) / 100, pkg.id);
  }
});

const percent = (rate) => (p) => ({ percent_bonus: rate(p), bonus: rate(p) });
/** What the database answers for a first purchase by a VIP. */
const firstVip = (p) => {
  const percentBonus = p.diamonds / 10;
  const double = Math.min(p.diamonds, 2500);
  return {
    percent_bonus: percentBonus,
    bonus: Math.max(percentBonus, double),
    first_purchase: double > percentBonus,
  };
};

test('a VIP, a first purchase and everyone else see their own number and its reason', async () => {
  const vip = personalizeDiamondStorefrontPackages(
    VISITOR,
    await offersOf(
      percent((p) => p.diamonds / 10),
      { vip: true }
    )
  );
  assert.ok(
    vip.every((p) => p.bonus === p.diamonds / 10 && p.bonusLabel === '+10% VIP' && p.hasDiscount)
  );
  const first = personalizeDiamondStorefrontPackages(
    VISITOR,
    await offersOf(firstVip, { vip: true })
  );
  assert.deepEqual(
    first.map((p) => [p.id, p.bonus, p.bonusLabel]),
    [
      ['micro', 100, 'First Pack'],
      ['small', 500, 'First Pack'],
      ['medium', 1000, 'First Pack'],
      ['standard', 2500, 'First Pack'],
      ['large', 2500, 'First Pack'],
      ['value', 2500, 'First Pack'],
      ['premium', 2500, '+10% VIP'],
      ['whale', 5000, '+10% VIP'],
    ]
  );
  // One double covers a whole cart, so no pack in a cart promises it.
  const cart = withAccountPackBonus(VISITOR, await offersOf(firstVip, { vip: true }), {
    cart: true,
  });
  assert.ok(cart.every((p) => p.bonus === p.diamonds / 10));
  const other = personalizeDiamondStorefrontPackages(
    VISITOR,
    await offersOf(
      percent((p) => p.bonus),
      {}
    )
  );
  assert.ok(other.every((p) => p.bonusLabel === undefined));
  // The label survives the browser's own check of the catalog.
  const sent = vip.map((p) => ({ ...p, cardCheckoutReady: true, diamondCheckoutReady: false }));
  assert.equal(normalizeVerifiedDiamondPackages(sent)[0].bonusLabel, '+10% VIP');
  assert.equal(normalizeVerifiedDiamondPackages([{ ...sent[0], bonusLabel: 5 }]), null);
});

test('a bonus that cannot be read leaves the visitor catalog, never a blocked store', async () => {
  assert.equal(await loadDiamondPackOffers(answering(null, new Error('offline')), 'user'), null);
  assert.equal(
    await loadDiamondPackOffers(
      answering({ packages: { micro: { diamonds: 100, percent_bonus: 0, bonus: -1 } } }),
      'user'
    ),
    null
  );
  assert.equal(await loadDiamondPackOffers(answering({}), null), null);
  assert.equal(personalizeDiamondStorefrontPackages(VISITOR, null), VISITOR);
  const offers = await offersOf(firstVip, {});
  assert.equal(
    withAccountPackBonus([{ id: 'micro', diamonds: 99, bonus: 0 }], offers),
    null,
    'repriced between reads'
  );
});

test('a purchase that would pay less than was shown is stopped before payment', async () => {
  assert.equal(
    await freezeDiamondPackBonus(answering({ success: true, bonus: 100 }), 'p', 'u', 1000),
    false
  );
  assert.equal(
    await freezeDiamondPackBonus(answering({ success: true, bonus: 1000 }), 'p', 'u', 1000),
    true
  );
  assert.equal(
    await freezeDiamondPackBonus(
      answering({ success: false, error: 'value_mismatch' }),
      'p',
      'u',
      0
    ),
    false
  );
  assert.equal(
    await freezeDiamondPackBonus(answering(null, new Error('offline')), 'p', 'u', 0),
    true,
    'settlement decides'
  );
  const [micro] = VISITOR;
  assert.equal(betterDiamondStorefrontOffer(micro, { ...micro, bonus: 100 }), true);
  assert.equal(
    betterDiamondStorefrontOffer(micro, { ...micro, bonus: 100, priceCents: 200 }),
    false
  );
  assert.equal(betterDiamondStorefrontOffer({ ...micro, bonus: 100 }, micro), false);
});

test('checkout freezes the bonus before Stripe opens and before an open checkout is handed back', async () => {
  const route = await read('pages/api/store/create-checkout-session.js');
  const freezes = [...route.matchAll(/await freezeDiamondPackBonus\(/g)].map((m) => m.index);
  assert.equal(freezes.length, 3, 'a reused checkout, a recovered one and a new one');
  assert.ok(freezes[0] < route.indexOf('session_id: existingCheckout.sessionId'));
  assert.ok(freezes[1] < route.indexOf('session_id: recovered.sessionId'));
  assert.ok(freezes[2] < route.indexOf('sessionConfig.metadata.purchase_id = purchase.id;'));
  assert.ok(freezes[2] < route.indexOf('stripe.checkout.sessions.create('));
  // A Club Shop quote never rests on a bonus another purchase can use up.
  assert.match(route, /accountCheckout && !redemptionIntent/);
});

test('nothing in the store works a bonus out for itself', async () => {
  for (const path of [
    'src/lib/store/diamondPackOffers.mjs',
    'src/lib/store/diamondStorefrontCatalog.mjs',
    'pages/api/store/create-checkout-session.js',
    'pages/api/club-arena/store-catalog.js',
    'src/components/diamond-store/SmarterStoreShowcase.jsx',
  ])
    assert.doesNotMatch(
      await read(path),
      /diamonds\s*\*\s*0?\.\d|diamonds\s*\/\s*(?:10|20)\b/,
      path
    );
});
