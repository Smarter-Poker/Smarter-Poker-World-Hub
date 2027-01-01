import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeFailureFunnelProperties } from '../src/lib/store/vipCheckoutError.mjs';
import { recordServerVipCheckoutRefusal } from '../src/lib/store/vipServerRefusalTelemetry.mjs';

const analyticsEventsSrc = readFileSync(
  new URL('../pages/api/store/analytics-events.js', import.meta.url),
  'utf8'
);

const diamondStoreSrc = readFileSync(
  new URL('../pages/hub/diamond-store.js', import.meta.url),
  'utf8'
);
const merchStoreSrc = readFileSync(
  new URL('../src/components/store/MerchStore.jsx', import.meta.url),
  'utf8'
);
const createCheckoutSrc = readFileSync(
  new URL('../pages/api/store/create-checkout-session.js', import.meta.url),
  'utf8'
);

describe('store checkout failure attribution and active VIP handling law', () => {
  test('every client checkout/purchase failure event carries an explicit reason property (no blind unknown drops)', () => {
    for (const [label, src] of [
      ['pages/hub/diamond-store.js', diamondStoreSrc],
      ['src/components/store/MerchStore.jsx', merchStoreSrc],
    ]) {
      const matches =
        src.match(
          /captureStoreEvent\(\s*['"](?:checkout_failed|club_purchase_failed|diamond_purchase_failed)['"]\s*,\s*\{[\s\S]*?\}\s*\)/g
        ) || [];
      assert.ok(matches.length >= 2, `${label} must emit typed failure telemetry`);
      for (const call of matches) {
        assert.match(
          call,
          /\breason\s*:/,
          `${label} emitted a failure event without a reason property:\n${call}`
        );
      }
    }
  });

  test('ACTIVE_SUBSCRIPTION_EXISTS refreshes VIP state across tabs and returns before checkout_failed', () => {
    const fnStart = diamondStoreSrc.indexOf('const startStripeCheckout = async');
    const fnEnd = diamondStoreSrc.indexOf('const continueOpenVipCheckout = async', fnStart);
    assert.ok(fnStart > 0 && fnEnd > fnStart, 'startStripeCheckout block must exist');
    const block = diamondStoreSrc.slice(fnStart, fnEnd);

    const activeIdx = block.indexOf("error?.code === 'ACTIVE_SUBSCRIPTION_EXISTS'");
    const failIdx = block.indexOf("captureStoreEvent('checkout_failed'");
    assert.ok(activeIdx > 0, 'ACTIVE_SUBSCRIPTION_EXISTS branch must exist in startStripeCheckout');
    assert.ok(failIdx > activeIdx, 'ACTIVE_SUBSCRIPTION_EXISTS must return before checkout_failed');

    const activeBranch = block.slice(activeIdx, activeIdx + 700);
    assert.match(activeBranch, /vipIntro\.refresh\?\.\(\)/);
    assert.match(activeBranch, /broadcastSync\(['"]smarter_poker_vip_sync['"],\s*['"]refresh_vip['"]\)/);
    assert.match(activeBranch, /vip-status-changed/);
    assert.match(activeBranch, /return false;/);
  });

  test('VIP checkout_session_created uses checkoutType and non-subscription checkout_failed preserves lifetime type', () => {
    const fnStart = diamondStoreSrc.indexOf('const startStripeCheckout = async');
    const fnEnd = diamondStoreSrc.indexOf('const continueOpenVipCheckout = async', fnStart);
    const block = diamondStoreSrc.slice(fnStart, fnEnd);
    assert.doesNotMatch(
      block,
      /captureStoreEvent\(\s*['"]checkout_session_created['"][\s\S]{0,120}type:\s*['"]subscription['"]/
    );
    assert.match(
      block,
      /captureStoreEvent\('checkout_failed', \{ route: 'vip', type: checkoutType, product: plan\?\.id, reason: failureReason \}\);/
    );
  });

  test('analytics-events wires normalizeFailureFunnelProperties and normalizes missing or unknown failure reasons to UNSPECIFIED_CLIENT_ERROR', () => {
    assert.match(analyticsEventsSrc, /normalizeFailureFunnelProperties\(eventName,\s*cleanProperties\(value\)\)/);
    assert.deepEqual(normalizeFailureFunnelProperties('store_checkout_failed', { type: 'diamonds' }), {
      type: 'diamonds',
      reason: 'UNSPECIFIED_CLIENT_ERROR',
    });
    assert.deepEqual(
      normalizeFailureFunnelProperties('store_checkout_failed', {
        type: 'subscription',
        reason: 'unknown',
      }),
      {
        type: 'subscription',
        reason: 'UNSPECIFIED_CLIENT_ERROR',
      }
    );
    assert.deepEqual(
      normalizeFailureFunnelProperties('store_club_purchase_failed', { reason: 'rate_limited' }),
      {
        reason: 'RATE_LIMITED',
      }
    );
    assert.deepEqual(normalizeFailureFunnelProperties('store_viewed', { source: 'hub' }), {
      source: 'hub',
    });
  });

  test('server VIP checkout refusal telemetry covers both subscription and vip_lifetime', async () => {
    assert.match(
      createCheckoutSrc,
      /req\?\.body\?\.type === 'subscription' \|\| req\?\.body\?\.type === 'vip_lifetime'/
    );
    let inserted = null;
    const mockSb = {
      from(table) {
        assert.equal(table, 'marketplace_funnel_events');
        return {
          async upsert(row) {
            inserted = row;
            return { error: null };
          },
        };
      },
    };
    const res = await recordServerVipCheckoutRefusal(mockSb, {
      userId: '00000000-0000-4000-8000-000000000001',
      status: 409,
      code: 'ACTIVE_SUBSCRIPTION_EXISTS',
      checkoutType: 'vip_lifetime',
      env: { VERCEL_ENV: 'production', NEXT_PUBLIC_SITE_URL: 'https://smarter.poker' },
    });
    assert.equal(res.recorded, true);
    assert.equal(inserted?.properties?.type, 'vip_lifetime');
    assert.equal(inserted?.properties?.reason, 'ACTIVE_SUBSCRIPTION_EXISTS');
  });
});
