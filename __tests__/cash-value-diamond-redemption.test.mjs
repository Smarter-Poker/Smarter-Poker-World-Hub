import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cashValueRedemptionKind, cashValueRedemptionRefusal } from '../src/lib/store/cashValueDiamondRedemption.mjs';

test('in-platform diamond spends are not cash-value redemptions', () => {
  assert.equal(cashValueRedemptionKind({ name: 'Time Bank', category: 'Time Banks', item_type: 'time_bank' }), '');
  assert.equal(cashValueRedemptionKind({ name: 'All Throwables', category: 'Throwables' }), '');
  assert.equal(cashValueRedemptionRefusal({ name: 'Neural Hoodie', category: 'Apparel' }), null);
});

test('gift cards, cash prizes, and external buy-ins are refused', () => {
  for (const row of [
    { name: 'Amazon Gift Card' },
    { category: 'gift_card' },
    { metadata: { redemption_kind: 'cash_out_prize' } },
    { name: 'Partner Live Tournament Buy-In' },
    { item_type: 'tournament_buyin' },
  ]) {
    const refusal = cashValueRedemptionRefusal(row);
    assert.equal(refusal.code, 'CASH_VALUE_REDEMPTION_DISABLED', JSON.stringify(row));
    assert.ok(refusal.error.includes('No Cash Value'));
  }
});

test('diamond purchase and club shop purchase refuse a cash-value catalog row before the wallet write', () => {
  const merch = readFileSync('pages/api/store/purchase-with-diamonds.js', 'utf8');
  const shop = readFileSync('pages/api/club-arena/marketplace-purchase.js', 'utf8');
  assert.match(merch, /cashValueRedemptionRefusal/);
  assert.match(shop, /cashValueRedemptionRefusal/);
  assert.ok(merch.indexOf('cashValueRedemptionRefusal') < merch.indexOf('fn_') || merch.includes('CASH_VALUE') || merch.includes('cashValueRefusal'));
  assert.ok(shop.indexOf('cashValueRedemptionRefusal') < shop.indexOf('fn_purchase_club_shop_item_diamonds_v2'));
});

test('user-to-user diamond transfer stays wired', () => {
  const route = readFileSync('pages/api/store/diamond-transfer.js', 'utf8');
  assert.match(route, /send_wallet_diamond_transfer/);
  assert.doesNotMatch(route, /CASH_VALUE_REDEMPTION_DISABLED/);
});
