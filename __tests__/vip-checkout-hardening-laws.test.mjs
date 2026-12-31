import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  VIP_INTRO_CHECKOUT_LIMITS,
} from '../src/lib/store/vipIntroOffer.mjs';
import {
  vipIntroCheckoutBuckets,
} from '../src/lib/store/vipIntroEligibility.js';
import {
  VIP_CHECKOUT_AUTO_RETRY_DELAY_MS,
  checkVipIntroCheckoutAllowance,
  createStripeCheckoutSessionWithIdempotencyRecovery,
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

  // 4. Stale Stripe idempotency parameter-mismatch & expired-replay recovery across all checkout rails
  assert.match(src, /createStripeCheckoutSessionWithIdempotencyRecovery\(/);
  assert.match(src, /canRecoverStaleKey/);
  assert.match(src, /Recovering from stale Stripe idempotency parameter mismatch/);
});

test('Stripe 24h idempotency simulator: recovers from expires_at drift and expired replays, never from concurrent 409 replays', async () => {
  const stripeStore = new Map();
  let seq = 0;
  const fakeStripeCreate = async (config, opts) => {
    const key = opts?.idempotencyKey;
    const serialized = JSON.stringify(config);
    if (key && stripeStore.has(key)) {
      const prior = stripeStore.get(key);
      if (prior.inFlight) {
        const err = new Error('There is currently another in-progress request using this idempotent key.');
        err.type = 'StripeIdempotencyError';
        err.statusCode = 409;
        err.code = 'idempotency_key_in_use';
        throw err;
      }
      if (prior.serialized !== serialized) {
        const err = new Error('Keys for idempotent requests can only be used with the same parameters they were first used with.');
        err.type = 'StripeIdempotencyError';
        err.statusCode = 400;
        throw err;
      }
      return prior.session;
    }
    const session = { id: `cs_sim_${++seq}`, status: 'open', url: `https://checkout.stripe.com/c/pay/cs_sim_${seq}` };
    if (key) stripeStore.set(key, { serialized, session, inFlight: false });
    return session;
  };

  const baseKey = 'commerce:vip-subscription:user-1:vip-vip-monthly-original';
  // 1. Original attempt at T0
  const first = await createStripeCheckoutSessionWithIdempotencyRecovery({
    createSession: fakeStripeCreate,
    sessionConfig: { mode: 'subscription', expires_at: 1_700_003_600 },
    idempotencyKey: baseKey,
    canRecoverStaleKey: true,
  });
  assert.equal(first.id, 'cs_sim_1');

  // 2. Retry 18h later with SAME request_id and NEW expires_at -> Stripe throws 400 StripeIdempotencyError -> recovers seamlessly
  const recoveries = [];
  const recovered = await createStripeCheckoutSessionWithIdempotencyRecovery({
    createSession: fakeStripeCreate,
    sessionConfig: { mode: 'subscription', expires_at: 1_700_068_400 },
    idempotencyKey: baseKey,
    canRecoverStaleKey: true,
    onRecover: (ev) => recoveries.push(ev),
  });
  assert.equal(recovered.id, 'cs_sim_2');
  assert.equal(recovered.status, 'open');
  assert.equal(recoveries.length, 1);
  assert.equal(recoveries[0].reason, 'param_mismatch');

  // 3. Replayed expired session with identical params -> recovers seamlessly
  stripeStore.get(baseKey).session.status = 'expired';
  const refreshed = await createStripeCheckoutSessionWithIdempotencyRecovery({
    createSession: fakeStripeCreate,
    sessionConfig: { mode: 'subscription', expires_at: 1_700_003_600 },
    idempotencyKey: baseKey,
    canRecoverStaleKey: true,
    onRecover: (ev) => recoveries.push(ev),
  });
  assert.equal(refreshed.id, 'cs_sim_3');
  assert.equal(recoveries[1].reason, 'expired_replay');

  // 4. Concurrent 409 idempotency_key_in_use -> MUST NOT mint a recovery key
  const concurrentKey = 'commerce:vip-subscription:user-1:concurrent';
  stripeStore.set(concurrentKey, { inFlight: true });
  await assert.rejects(
    () =>
      createStripeCheckoutSessionWithIdempotencyRecovery({
        createSession: fakeStripeCreate,
        sessionConfig: { mode: 'subscription', expires_at: 1_700_099_999 },
        idempotencyKey: concurrentKey,
        canRecoverStaleKey: true,
      }),
    (err) => err?.code === 'idempotency_key_in_use'
  );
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
  assert.match(storePage, /error\?\.code === 'CHECKOUT_EXPIRED'[\s\S]{0,120}shouldRetryExpired = true/, 'diamond-store must rotate in catch and auto-retry once on CHECKOUT_EXPIRED');
  assert.match(storePage, /SUBSCRIPTION_CHECKOUT_EXISTS[\s\S]{0,120}shouldLookupOpenCheckout = true/, 'diamond-store must trigger findVipCheckout on SUBSCRIPTION_CHECKOUT_EXISTS');
  assert.match(preflopUpsell, /'SUBSCRIPTION_CHECKOUT_EXISTS'[\s\S]{0,160}router\.push\('\/hub\/vip-membership'\)/, 'PreflopVipUpsell must route to /hub/vip-membership on SUBSCRIPTION_CHECKOUT_EXISTS');
});

test('checkVipIntroCheckoutAllowance reads current UTC window read-only and fails closed', async () => {
  const mkClient = ({ counts = {}, error = null, throws = false } = {}) => ({
    from: (table) => {
      assert.equal(table, 'rate_limit_buckets');
      return {
        select: () => ({
          eq: (_kCol, key) => ({
            eq: (_wCol, windowStart) => ({
              maybeSingle: async () => {
                assert.equal(windowStart, '2026-12-31T00:00:00.000Z');
                if (throws) throw new Error('network');
                if (error) return { data: null, error };
                return {
                  data: Object.prototype.hasOwnProperty.call(counts, key)
                    ? { request_count: counts[key] }
                    : null,
                  error: null,
                };
              },
            }),
          }),
        }),
      };
    },
  });
  const nowMs = Date.parse('2026-12-31T15:20:00Z');
  const buckets = vipIntroCheckoutBuckets('u-1', { headers: { 'x-real-ip': '198.51.100.7' } });
  const userKey = 'store:vip-intro-checkout-v3:user:u-1';

  assert.equal(await checkVipIntroCheckoutAllowance(mkClient({}), buckets, nowMs), 'allowed');
  assert.equal(
    await checkVipIntroCheckoutAllowance(mkClient({ counts: { [userKey]: 4 } }), buckets, nowMs),
    'allowed'
  );
  assert.equal(
    await checkVipIntroCheckoutAllowance(mkClient({ counts: { [userKey]: 5 } }), buckets, nowMs),
    'limited'
  );
  assert.equal(
    await checkVipIntroCheckoutAllowance(mkClient({ error: new Error('db down') }), buckets, nowMs),
    'unavailable'
  );
  assert.equal(
    await checkVipIntroCheckoutAllowance(mkClient({ throws: true }), buckets, nowMs),
    'unavailable'
  );
  assert.equal(await checkVipIntroCheckoutAllowance(null, buckets, nowMs), 'unavailable');
});

test('LAW: inline VipVerifyEmailButton is wired into both VIP surfaces on VIP_INTRO_VERIFY_REASON', async () => {
  const [btnSrc, storePage, preflopUpsell] = await Promise.all([
    read('src/components/vip/VipVerifyEmailButton.jsx'),
    read('pages/hub/diamond-store.js'),
    read('src/components/memory-games/PreflopVipUpsell.jsx'),
  ]);
  assert.match(btnSrc, /\/api\/email\/send-verification/);
  assert.match(btnSrc, /Authorization:\s*`Bearer \$\{auth\.accessToken\}`/);
  assert.match(btnSrc, /body\.alreadyVerified === true[\s\S]{0,120}onVerified\?\.\(\)/);
  assert.match(storePage, /<VipVerifyEmailButton[\s\S]{0,140}onVerified=\{\(\) => vipIntro\.refresh\(\)\}/);
  assert.match(preflopUpsell, /<VipVerifyEmailButton[\s\S]{0,140}onVerified=\{\(\) => vipIntro\.refresh\(\)\}/);
});
