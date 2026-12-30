import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  VIP_INTRO_CHECKOUT_LIMITS,
} from '../src/lib/store/vipIntroOffer.mjs';
import {
  VIP_CHECKOUT_AUTO_RETRY_DELAY_MS,
  formatVipIntroCheckoutLimitMessage,
  isConcurrentStripeReplayError,
  isStripeIdempotencyParamMismatch,
  shouldAutoRetryVipCheckout,
  vipIntroCheckoutRetryAfterSeconds,
  waitForCheckoutRetry,
} from '../src/lib/store/vipCheckoutRetry.mjs';

const read = (rel) => fs.readFile(path.resolve(process.cwd(), rel), 'utf8');

test('vipIntroCheckoutRetryAfterSeconds computes exact remaining seconds in the current UTC window', () => {
  // 2026-12-30T20:31:00Z -> 3h 29m (12540s) until 2026-12-31T00:00:00Z
  const rolandoMs = Date.parse('2026-12-30T20:31:00Z');
  assert.equal(vipIntroCheckoutRetryAfterSeconds(rolandoMs), 12540);

  // Exact midnight UTC -> full 86400s window
  assert.equal(vipIntroCheckoutRetryAfterSeconds(Date.parse('2026-12-30T00:00:00Z')), 86400);

  // 1 second before midnight UTC -> 1s
  assert.equal(vipIntroCheckoutRetryAfterSeconds(Date.parse('2026-12-30T23:59:59Z')), 1);

  // Never exceeds windowSeconds or drops below 1
  const win = VIP_INTRO_CHECKOUT_LIMITS.account.windowSeconds;
  assert.ok(vipIntroCheckoutRetryAfterSeconds(Date.now()) >= 1);
  assert.ok(vipIntroCheckoutRetryAfterSeconds(Date.now()) <= win);
});

test('formatVipIntroCheckoutLimitMessage returns truthful reset window copy', () => {
  assert.equal(
    formatVipIntroCheckoutLimitMessage(45),
    'Too Many VIP Checkout Attempts. Please Try Again In About 1 Minute.'
  );
  assert.equal(
    formatVipIntroCheckoutLimitMessage(1800),
    'Too Many VIP Checkout Attempts. Please Try Again In About 30 Minutes.'
  );
  assert.equal(
    formatVipIntroCheckoutLimitMessage(12540),
    'Too Many VIP Checkout Attempts Today. Please Try Again In About 4 Hours.'
  );
  assert.equal(
    formatVipIntroCheckoutLimitMessage(3601),
    'Too Many VIP Checkout Attempts Today. Please Try Again In About 2 Hours.'
  );
  assert.equal(
    formatVipIntroCheckoutLimitMessage(20 * 3600),
    'Too Many VIP Checkout Attempts Today. Please Try Again Tomorrow.'
  );
});

test('shouldAutoRetryVipCheckout only retries transient 503 retryable or 409 CHECKOUT_RECOVERY_PENDING', () => {
  assert.equal(shouldAutoRetryVipCheckout(503, { retryable: true }), true);
  assert.equal(
    shouldAutoRetryVipCheckout(409, { error: { code: 'CHECKOUT_RECOVERY_PENDING' } }),
    true
  );

  // Never auto-retry rate limits, auth/validation failures, or definitive conflicts
  assert.equal(shouldAutoRetryVipCheckout(429, { error: { code: 'VIP_INTRO_CHECKOUT_LIMIT' } }), false);
  assert.equal(shouldAutoRetryVipCheckout(503, { retryable: false }), false);
  assert.equal(shouldAutoRetryVipCheckout(503, null), false);
  assert.equal(
    shouldAutoRetryVipCheckout(409, { error: { code: 'SUBSCRIPTION_CHECKOUT_EXISTS' } }),
    false
  );
  assert.equal(
    shouldAutoRetryVipCheckout(409, { error: { code: 'BANKROLL_CHALLENGE_VIP_CONFIRMATION_REQUIRED' } }),
    false
  );
  assert.equal(shouldAutoRetryVipCheckout(400, { error: { code: 'BAD_REQUEST' } }), false);
  assert.equal(shouldAutoRetryVipCheckout(401, { error: { code: 'UNAUTHORIZED' } }), false);
});

test('waitForCheckoutRetry respects AbortSignal immediately', async () => {
  assert.equal(VIP_CHECKOUT_AUTO_RETRY_DELAY_MS, 1500);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    () => waitForCheckoutRetry(5000, controller.signal),
    (err) => err?.name === 'AbortError'
  );
  await waitForCheckoutRetry(1, null);
});

test('LAW: create-checkout-session wires truthful Retry-After, first-party refusal recording, and initializing-claim observability', async () => {
  const src = await read('pages/api/store/create-checkout-session.js');

  // 1. Dynamic UTC-window Retry-After + truthful message on 429 VIP_INTRO_CHECKOUT_LIMIT
  assert.match(src, /const retryAfterSeconds = vipIntroCheckoutRetryAfterSeconds\(\);/);
  assert.match(src, /res\.setHeader\('Retry-After', String\(retryAfterSeconds\)\);/);
  assert.match(src, /message: formatVipIntroCheckoutLimitMessage\(retryAfterSeconds\),/);

  // 2. First-party refusal trail recording on 429 VIP_INTRO_CHECKOUT_LIMIT
  assert.match(src, /import \{ noteRefusal \} from '\.\.\/\.\.\/\.\.\/src\/lib\/rateLimitRefusals\.mjs';/);
  assert.match(
    src,
    /noteRefusal\(\s*'\/api\/store\/create-checkout-session',\s*'vip-intro-checkout-v3',[\s\S]{0,160}account:\s*user\.id/
  );

  // 3. Structured diagnostic logging for orphaned initializing claim recovery and ambiguous Stripe failures
  assert.match(src, /Recovered orphaned initializing VIP subscription claim/);
  assert.match(src, /Preserving initializing VIP subscription claim after ambiguous Stripe create failure/);

  // 4. Stale Stripe idempotency parameter-mismatch & expired-replay recovery
  assert.match(src, /isStripeIdempotencyParamMismatch\(firstCreateError\)/);
  assert.match(src, /session\?\.status === 'expired'/);
  assert.match(src, /Recovering from stale Stripe idempotency parameter mismatch with zero open VIP sessions/);
});

test('isStripeIdempotencyParamMismatch separates HTTP 400 param mismatch from concurrent 409/idempotency_key_in_use replays', () => {
  const paramMismatch = {
    type: 'StripeIdempotencyError',
    statusCode: 400,
    message: 'Keys for idempotent requests can only be used with the same parameters they were first used with.',
  };
  assert.equal(isStripeIdempotencyParamMismatch(paramMismatch), true);
  assert.equal(isConcurrentStripeReplayError(paramMismatch), false);

  const inProgress = {
    type: 'StripeIdempotencyError',
    statusCode: 409,
    code: 'idempotency_key_in_use',
    message: 'There is currently another in-progress request using this idempotent key.',
  };
  assert.equal(isStripeIdempotencyParamMismatch(inProgress), false);
  assert.equal(isConcurrentStripeReplayError(inProgress), true);

  const concurrentMsgOnly = {
    type: 'StripeIdempotencyError',
    message: 'Request is currently being processed',
  };
  assert.equal(isStripeIdempotencyParamMismatch(concurrentMsgOnly), false);
  assert.equal(isConcurrentStripeReplayError(concurrentMsgOnly), true);

  const apiErr = { type: 'StripeAPIError', statusCode: 500 };
  assert.equal(isStripeIdempotencyParamMismatch(apiErr), false);
  assert.equal(isConcurrentStripeReplayError(apiErr), false);
});

test('LAW: both VIP checkout UI surfaces auto-retry transient failures once with the same request id', async () => {
  const [storePage, preflopUpsell] = await Promise.all([
    read('pages/hub/diamond-store.js'),
    read('src/components/memory-games/PreflopVipUpsell.jsx'),
  ]);
  for (const [name, src] of [
    ['pages/hub/diamond-store.js', storePage],
    ['src/components/memory-games/PreflopVipUpsell.jsx', preflopUpsell],
  ]) {
    assert.match(src, /shouldAutoRetryVipCheckout\(/, `${name} must guard transient auto-retry`);
    assert.match(src, /waitForCheckoutRetry\(/, `${name} must use abort-aware retry delay`);
  }
});
