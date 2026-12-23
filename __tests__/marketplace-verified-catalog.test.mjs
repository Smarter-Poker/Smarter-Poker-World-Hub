import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  normalizeVerifiedDiamondPackages,
} from '../src/lib/store/verifiedStoreCatalog.mjs';

const ROOT = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, ROOT), 'utf8');

test('Diamond package verification rejects coerced, drifted, and duplicate offers', () => {
  const offer = {
    id: 'starter',
    name: 'Starter Diamonds',
    diamonds: 1000,
    bonus: 0,
    price: 10,
    priceCents: 1000,
    popular: false,
    hasDiscount: false,
    cardCheckoutReady: true,
    diamondCheckoutReady: false,
  };
  assert.equal(normalizeVerifiedDiamondPackages([offer])?.length, 1);
  assert.equal(normalizeVerifiedDiamondPackages([{ ...offer, diamonds: '1000' }]), null);
  assert.equal(normalizeVerifiedDiamondPackages([{ ...offer, priceCents: 999 }]), null);
  assert.equal(normalizeVerifiedDiamondPackages([{ ...offer, hasDiscount: true }]), null);
  assert.equal(normalizeVerifiedDiamondPackages([offer, offer]), null);
});

test('strict catalog drift is refused by both the API and Marketplace client', async () => {
  const [api, store] = await Promise.all([
    read('pages/api/club-arena/store-catalog.js'),
    read('pages/hub/diamond-store.js'),
  ]);
  assert.match(api, /if \(strict\)[\s\S]*STORE_CATALOG_DRIFT/);
  assert.match(store, /body\.warnings\.length > 0/);
  assert.match(store, /normalizeVerifiedDiamondPackages\(body\.diamondPackages\)/);
});

test('the Diamond-for-VIP receipt and refusal helpers are gone with the purchase', async () => {
  // VIP is bought with money only (Dan, 2026-12-22).
  const lib = await import('../src/lib/store/verifiedStoreCatalog.mjs');
  assert.equal(lib.normalizeVerifiedVipDiamondPurchase, undefined);
  assert.equal(lib.classifyVipDiamondPurchaseRefusal, undefined);
  const urls = await import('../src/lib/store/verifiedCheckoutUrl.mjs');
  assert.equal(urls.vipDiamondOfferConfirmation, undefined);
});
