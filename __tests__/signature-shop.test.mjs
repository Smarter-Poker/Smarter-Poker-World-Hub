import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signatureArt } from '../src/lib/store/signatureArt.mjs';
import {
  clearSignatureIntent,
  confirmedSignatureOrder,
  pendingSignatureOrder,
  signatureDesigns,
  signatureIntent,
  signaturePrice,
  validSignatureCatalog,
  validSignatureOrder,
} from '../src/lib/store/signatureShop.mjs';

const account = 'test-buyer';
const requestId = 'c463c63f-301a-45fe-a9f2-99e8049739b4';
const prices = { 'high-roller': 150, 'royal-crest': 250, 'ace-of-ice': 200 };
const free = Object.fromEntries(Object.keys(prices).map((sku) => [sku, 0]));
const catalog = { account, lifetime: false, balance: 600, prices, owned: {} };
const order = { requestId, cart: prices, engraving: 'JD' };

test('Signature checkout accepts only confirmed Lifetime VIP zero quotes and displays the full $0.00', () => {
  assert.deepEqual(Object.keys(signatureDesigns).sort(), Object.keys(prices).sort());
  assert.ok(validSignatureCatalog(catalog, account));
  assert.ok(validSignatureCatalog({ ...catalog, lifetime: true, prices: free }, account));
  assert.equal(signaturePrice(0), '$0.00');
  assert.equal(signaturePrice(150), '150 Diamonds');
  for (const invalid of [
    { prices: free },
    { lifetime: true },
    { lifetime: null },
    { account: 'another buyer' },
    { balance: null },
    { prices: { ...prices, 'ace-of-ice': 0 } },
  ]) {
    assert.equal(validSignatureCatalog({ ...catalog, ...invalid }, account), false);
  }
});

test('Signature order confirmation requires a matching receipt for every paid or free item', () => {
  for (const cart of [prices, free]) {
    const owned = Object.fromEntries(
      Object.entries(cart).map(([sku, paid]) => [sku, { requestId, paid, engraving: 'JD' }])
    );
    const result = { ...catalog, lifetime: cart === free, prices: cart, owned, requestId };
    const matches = (data) => confirmedSignatureOrder(data, account, { ...order, cart });
    assert.ok(matches(result));
    assert.equal(matches({ ...result, requestId: null }), false);
    for (const bad of [{ engraving: 'EF' }, { paid: 99 }, { requestId: 'wrong' }]) {
      assert.equal(
        matches({
          ...result,
          owned: { ...owned, 'high-roller': { ...owned['high-roller'], ...bad } },
        }),
        false
      );
    }
    delete owned['royal-crest'];
    assert.equal(matches(result), false);
  }
});

test('Signature rejects invalid design names, engraving and non-integer quotes', () => {
  for (const cart of [
    {},
    [],
    { bad: 0 },
    { 'high-roller': 3.5 },
    { 'high-roller': -1 },
    { constructor: 0 },
    { 'royal-crest': '0' },
  ]) {
    assert.equal(validSignatureOrder({ ...order, cart }), false);
  }
  for (const engraving of ['<a/>', 'ABC!', 'AAAAA', '', 'jd', null]) {
    assert.equal(validSignatureOrder({ ...order, engraving }), false);
    assert.throws(() => signatureArt('high-roller', engraving, 1200));
  }
  assert.throws(() => signatureArt('__proto__', 'JD', 240));
});

test('Signature preserves the original account and request across interruptions and cart reordering', () => {
  const cache = new Map();
  const storage = {
    getItem: (k) => cache.get(k),
    setItem: (k, v) => cache.set(k, v),
    removeItem: (k) => cache.delete(k),
  };
  assert.deepEqual(
    signatureIntent(storage, account, prices, 'JD', () => requestId),
    order
  );
  assert.deepEqual(pendingSignatureOrder(storage, account), order);
  assert.equal(pendingSignatureOrder(storage, 'other'), null);
  const shuffled = Object.fromEntries(Object.entries(prices).reverse());
  assert.deepEqual(
    signatureIntent(storage, account, shuffled, 'JD', () =>
      assert.fail('unexpected second request')
    ),
    order
  );
  const replacement = signatureIntent(storage, account, prices, 'JA', () =>
    requestId.replace('c4', 'b4')
  );
  clearSignatureIntent(storage, account, order);
  assert.deepEqual(pendingSignatureOrder(storage, account), replacement);
  clearSignatureIntent(storage, account, replacement);
  assert.equal(pendingSignatureOrder(storage, account), null);
  assert.throws(() =>
    signatureIntent({ ...storage, setItem: () => {} }, account, prices, 'JD', () => requestId)
  );
});

test('Signature monograms produce distinct full size artwork and low resolution previews', () => {
  const assets = new Set();
  for (const sku of Object.keys(prices)) {
    const full = signatureArt(sku, 'JD', 1200);
    assert.match(full, /width="1200" height="1200"/);
    assert.match(signatureArt(sku, 'SP', 240), /width="240" height="240"/);
    assert.notEqual(full, signatureArt(sku, 'J0D9', 1200));
    assert.doesNotMatch(full, /undefined|NaN|script|<image|<foreignObject/);
    assets.add(full);
  }
  assert.equal(assets.size, 3);
});
