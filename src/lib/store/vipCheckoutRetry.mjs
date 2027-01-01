/**
 * Shared transient retry & UTC-window Retry-After helpers for VIP checkout.
 *
 * Client-side transient retry: only genuinely transient, idempotent server
 * states are auto-retried (once, reusing the exact same X-Checkout-Request-ID):
 *   - 503 with `{ retryable: true }`
 *   - 409 with `error.code === 'CHECKOUT_RECOVERY_PENDING'`
 *
 * Never auto-retries 429 (rate limit), 400/401/403, or definitive 409s
 * (such as SUBSCRIPTION_CHECKOUT_EXISTS, VIP_ENTITLEMENT_ACTIVE, or
 * BANKROLL_CHALLENGE_VIP_CONFIRMATION_REQUIRED).
 */
export const VIP_CHECKOUT_AUTO_RETRY_DELAY_MS = 1500;
const DEFAULT_RATE_LIMIT_WINDOW_SECONDS = 24 * 60 * 60;

/**
 * Remaining seconds until the current fixed UTC window rolls over for
 * `check_rate_limit_strict`, clamped to [1, windowSeconds].
 */
export function vipIntroCheckoutRetryAfterSeconds(
  nowMs = Date.now(),
  windowSeconds = DEFAULT_RATE_LIMIT_WINDOW_SECONDS
) {
  const win = Math.max(1, Math.trunc(Number(windowSeconds) || DEFAULT_RATE_LIMIT_WINDOW_SECONDS));
  const nowSec = Math.floor((Number.isFinite(nowMs) ? nowMs : Date.now()) / 1000);
  const elapsed = ((nowSec % win) + win) % win;
  const remaining = win - elapsed;
  return remaining >= 1 && remaining <= win ? remaining : win;
}

/**
 * Truthful player-facing copy for 429 VIP_INTRO_CHECKOUT_LIMIT based on the
 * actual seconds remaining in the current UTC rate-limit window.
 */
export function formatVipIntroCheckoutLimitMessage(retryAfterSeconds) {
  const secs = Math.max(1, Math.trunc(Number(retryAfterSeconds) || 0));
  if (secs <= 3600) {
    const mins = Math.max(1, Math.ceil(secs / 60));
    return `Too Many VIP Checkout Attempts. Please Try Again In About ${mins} ${mins === 1 ? 'Minute' : 'Minutes'}.`;
  }
  if (secs < 18 * 3600) {
    const hours = Math.max(1, Math.ceil(secs / 3600));
    return `Too Many VIP Checkout Attempts Today. Please Try Again In About ${hours} ${hours === 1 ? 'Hour' : 'Hours'}.`;
  }
  return 'Too Many VIP Checkout Attempts Today. Please Try Again Tomorrow.';
}

export function isStripeIdempotencyParamMismatch(error) {
  if (error?.type !== 'StripeIdempotencyError') return false;
  if (error?.code === 'idempotency_key_in_use') return false;
  if (Number(error?.statusCode) === 409) return false;
  const message = String(error?.message || '');
  if (/in progress|currently being|concurrent/i.test(message)) return false;
  return true;
}

export function isConcurrentStripeReplayError(error) {
  if (error?.code === 'idempotency_key_in_use') return true;
  if (error?.type === 'StripeIdempotencyError' && !isStripeIdempotencyParamMismatch(error)) {
    return true;
  }
  return false;
}

/**
 * Execute stripe.checkout.sessions.create with safe recovery when Stripe's
 * 24-hour idempotency cache either rejects a stale key due to parameter drift
 * (HTTP 400 StripeIdempotencyError, e.g., changed `expires_at`) or replays an
 * already-expired session.
 *
 * Never recovers from true concurrent replays (`idempotency_key_in_use` / 409)
 * or when `canRecoverStaleKey` is false.
 */
export async function createStripeCheckoutSessionWithIdempotencyRecovery({
  createSession,
  sessionConfig,
  idempotencyKey,
  canRecoverStaleKey = false,
  nowSeconds = () => Math.floor(Date.now() / 1000),
  onRecover = null,
}) {
  const options = idempotencyKey ? { idempotencyKey } : undefined;
  const buildRecoveryKey = () =>
    `${idempotencyKey}:r${Number.isSafeInteger(sessionConfig?.expires_at) ? sessionConfig.expires_at : nowSeconds()}`;

  try {
    const session = await createSession(sessionConfig, options);
    if (canRecoverStaleKey && idempotencyKey && session?.status === 'expired') {
      const recoveryKey = buildRecoveryKey();
      onRecover?.({ reason: 'expired_replay', expiredSessionId: session.id, recoveryKey });
      return await createSession(sessionConfig, { idempotencyKey: recoveryKey });
    }
    return session;
  } catch (firstError) {
    if (canRecoverStaleKey && idempotencyKey && isStripeIdempotencyParamMismatch(firstError)) {
      const recoveryKey = buildRecoveryKey();
      onRecover?.({ reason: 'param_mismatch', recoveryKey });
      return await createSession(sessionConfig, { idempotencyKey: recoveryKey });
    }
    throw firstError;
  }
}

export function shouldAutoRetryVipCheckout(status, payload) {
  if (status === 503 && payload?.retryable === true) return true;
  if (status === 409 && payload?.error?.code === 'CHECKOUT_RECOVERY_PENDING') return true;
  return false;
}

export function waitForCheckoutRetry(delayMs = VIP_CHECKOUT_AUTO_RETRY_DELAY_MS, signal = null) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const abortErr = new Error('Aborted');
      abortErr.name = 'AbortError';
      reject(abortErr);
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      const abortErr = new Error('Aborted');
      abortErr.name = 'AbortError';
      reject(abortErr);
    };
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve();
    }, Math.max(0, Number(delayMs) || 0));
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Read-only pre-Stripe cap check against the durable `rate_limit_buckets`
 * table for the current fixed UTC window (same window math as
 * `check_rate_limit_strict`). Runs BEFORE `stripe.checkout.sessions.create` so
 * accounts already at cap are refused without calling Stripe, while transient
 * Stripe 5xx/timeouts never burn a slot because incrementing happens only after
 * Stripe returns a live session.
 *
 *   'allowed'      every bucket is strictly below its cap
 *   'limited'      at least one bucket is already at or above its cap
 *   'unavailable'  the limiter could not be read; fail closed
 */
export async function checkVipIntroCheckoutAllowance(
  supabase,
  buckets,
  nowMs = Date.now()
) {
  if (!supabase || !Array.isArray(buckets) || buckets.length === 0) return 'unavailable';
  const nowSec = Math.floor((Number.isFinite(nowMs) ? nowMs : Date.now()) / 1000);
  try {
    for (const bucket of buckets) {
      const win = Math.max(1, Math.trunc(Number(bucket.windowSeconds) || DEFAULT_RATE_LIMIT_WINDOW_SECONDS));
      const windowStartIso = new Date(Math.floor(nowSec / win) * win * 1000).toISOString();
      const { data, error } = await supabase
        .from('rate_limit_buckets')
        .select('request_count')
        .eq('bucket_key', bucket.key)
        .eq('window_start', windowStartIso)
        .maybeSingle();
      if (error) return 'unavailable';
      if (Number(data?.request_count || 0) >= bucket.max) return 'limited';
    }
    return 'allowed';
  } catch (_error) {
    return 'unavailable';
  }
}
