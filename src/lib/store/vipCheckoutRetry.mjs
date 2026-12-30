/**
 * Shared client-side transient retry rules for VIP subscription checkout.
 *
 * Only genuinely transient, idempotent server states are auto-retried (once,
 * reusing the exact same X-Checkout-Request-ID):
 *   - 503 with `{ retryable: true }`
 *   - 409 with `error.code === 'CHECKOUT_RECOVERY_PENDING'`
 *
 * Never auto-retries 429 (rate limit), 400/401/403, or definitive 409s
 * (such as SUBSCRIPTION_CHECKOUT_EXISTS, VIP_ENTITLEMENT_ACTIVE, or
 * BANKROLL_CHALLENGE_VIP_CONFIRMATION_REQUIRED).
 */
export const VIP_CHECKOUT_AUTO_RETRY_DELAY_MS = 1500;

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
