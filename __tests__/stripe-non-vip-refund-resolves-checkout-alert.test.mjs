import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import {
  isPaidStripeCheckoutAlreadySettled,
  PAID_CHECKOUT_UNCONFIRMED_ALERT,
  resolvePaidStripeCheckoutAlerts,
  VIP_WEBHOOK_ALERT_SOURCE,
} from '../src/lib/store/vipPromoAwards.mjs';
import { reverseVipGift } from '../src/lib/store/vipGiftStripe.js';

const STRIPE_WEBHOOK_SRC = readFileSync(
  resolve(process.cwd(), 'pages/api/store/webhooks/stripe.js'),
  'utf8',
);

test('resolvePaidStripeCheckoutAlerts emits refunded summary when resolution is refunded', async () => {
  const recorded = [];
  const res = await resolvePaidStripeCheckoutAlerts({
    checkoutKeys: ['diamonds:purch_123', 'session:cs_live_123'],
    eventId: 'evt_refund_1',
    resolution: 'refunded',
    nowMs: Date.parse('2026-12-23T14:00:00.000Z'),
    findOpen: async ({ value }) => (value === 'diamonds:purch_123' ? [501] : []),
    record: async (rows) => {
      recorded.push(...rows);
      return rows;
    },
  });

  assert.equal(res.length, 1);
  assert.equal(recorded.length, 1);
  assert.equal(recorded[0].source, VIP_WEBHOOK_ALERT_SOURCE);
  assert.equal(recorded[0].alertname, PAID_CHECKOUT_UNCONFIRMED_ALERT);
  assert.equal(recorded[0].status, 'resolved');
  assert.equal(recorded[0].severity, 'info');
  assert.deepEqual(recorded[0].payload.resolves_event_ids, [501]);
  assert.equal(recorded[0].payload.resolved_by_event_id, 'evt_refund_1');
  assert.match(recorded[0].payload.summary, /refunded and reconciled/i);
});

test('isPaidStripeCheckoutAlreadySettled suppresses firing when any non-VIP product is already refunded', async () => {
  const makeDb = (table, status) => ({
    from(name) {
      assert.equal(name, table);
      return {
        select() {
          return {
            eq() {
              return {
                async maybeSingle() {
                  return { data: { status }, error: null };
                },
              };
            },
          };
        },
      };
    },
  });

  assert.equal(
    await isPaidStripeCheckoutAlreadySettled(makeDb('diamond_purchases', 'refunded'), {
      product: 'diamonds',
      recordId: 'd-1',
    }),
    true,
  );
  assert.equal(
    await isPaidStripeCheckoutAlreadySettled(makeDb('vip_lifetime_purchases', 'refunded'), {
      product: 'vip_lifetime',
      recordId: 'l-1',
    }),
    true,
  );
  assert.equal(
    await isPaidStripeCheckoutAlreadySettled(makeDb('vip_gifts', 'refunded'), {
      product: 'vip_gift',
      recordId: 'g-1',
    }),
    true,
  );
  assert.equal(
    await isPaidStripeCheckoutAlreadySettled(makeDb('merchandise_orders', 'refunded'), {
      product: 'merchandise',
      recordId: 'm-1',
    }),
    true,
  );
});

test('reverseVipGift succeeds on full charge.refunded and wires checkout alert resolution', async () => {
  const rpcCalls = [];
  const db = {
    from() {
      return {
        select() {
          return {
            eq() {
              return {
                async maybeSingle() {
                  return {
                    data: { id: 'gift_abc', amount: 1999, session_id: 'cs_gift_1' },
                    error: null,
                  };
                },
              };
            },
          };
        },
      };
    },
    async rpc(fn, args) {
      rpcCalls.push({ fn, args });
      return { data: { success: true }, error: null };
    },
  };

  const ok = await reverseVipGift(
    db,
    {},
    { payment_intent: 'pi_gift_1', amount: 1999, amount_refunded: 1999 },
    'charge.refunded',
    { eventId: 'evt_gift_refund_1' },
  );
  assert.equal(ok, true);
  assert.equal(rpcCalls.length, 1);
  assert.equal(rpcCalls[0].fn, 'reverse_vip_gift_atomic');

  const giftSrc = readFileSync(resolve(process.cwd(), 'src/lib/store/vipGiftStripe.js'), 'utf8');
  assert.match(giftSrc, /resolvePaidStripeCheckoutAlerts\(/);
  assert.match(giftSrc, /resolution:\s*'refunded'/);
});

test('handleRefund resolves StripePaidCheckoutUnconfirmed across all non-VIP refund paths', () => {
  const start = STRIPE_WEBHOOK_SRC.indexOf('async function handleRefund(');
  const end = STRIPE_WEBHOOK_SRC.indexOf('const COMMANDER_SOCIAL_UUID_RE', start);
  assert.ok(start > 0 && end > start, 'handleRefund block must exist');
  const body = STRIPE_WEBHOOK_SRC.slice(start, end);

  assert.match(body, /reverseVipGift\(getSupabase\(\),\s*stripe,\s*charge,\s*'charge\.refunded',\s*\{\s*eventId\s*\}\)/);
  // This test used to spell the keys out, and pinned `diamonds:<id>`, a key no
  // alert is raised under. The key now has one builder; the next test uses it.
  for (const [product, id] of [['diamonds', 'purchase.id'], ['vip_lifetime', 'lifetimePurchaseId'],
    ['diamonds', 'pendingPurchase.id'], ['vip_lifetime', 'pendingLifetime.id'], ['merchandise', 'order.id']]) {
    assert.ok(body.includes(`paidCheckoutAlertKey('${product}', ${id})`), `${product} ${id}`);
  }
  assert.doesNotMatch(body, /checkoutKeys:\s*\[\s*`/, 'no refund path spells an alert key by hand');
  const refundedMatches = body.match(/resolution:\s*'refunded'/g) || [];
  assert.ok(
    refundedMatches.length >= 5,
    `Expected >= 5 non-VIP refund alert resolutions in handleRefund, found ${refundedMatches.length}`,
  );
});
