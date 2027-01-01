const VALID_ERROR_CODE_RE = /^[A-Z0-9_]{3,64}$/;

function statusFallbackCode(status) {
  const numeric = Number(status);
  if (numeric === 429) return 'RATE_LIMITED';
  if (numeric === 401) return 'AUTH_REQUIRED';
  if (numeric === 403) return 'FORBIDDEN';
  if (numeric === 400) return 'INVALID_CHECKOUT_REQUEST';
  if (numeric === 404) return 'CHECKOUT_ROUTE_NOT_FOUND';
  if (numeric === 409) return 'CHECKOUT_CONFLICT';
  if (numeric === 413) return 'BODY_TOO_LARGE';
  if (numeric === 503) return 'CHECKOUT_TEMPORARILY_UNAVAILABLE';
  if (Number.isFinite(numeric) && numeric >= 500) return 'CHECKOUT_SERVER_ERROR';
  if (Number.isFinite(numeric) && numeric >= 400) return 'CHECKOUT_HTTP_ERROR';
  return null;
}

/**
 * Normalize an API or client error code to uppercase `^[A-Z0-9_]{3,64}$` so
 * flat gates (`email_not_verified`, 429 rate limiters) and nested store errors
 * (`{ error: { code, message } }`) converge on one typed contract with zero
 * `'unknown'` analytics blind spots.
 */
export function normalizeVipCheckoutErrorCode(rawCode, status = null) {
  if (typeof rawCode === 'string' && rawCode.trim()) {
    const normalized = rawCode
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 64);
    if (VALID_ERROR_CODE_RE.test(normalized)) {
      return normalized;
    }
  }
  return statusFallbackCode(status);
}

/**
 * Build a client-side Error stamped with a normalized uppercase `.code`.
 */
export function createCodedCheckoutError(code, message, extra = null) {
  const err = new Error(message || 'Checkout could not start. Please try again.');
  err.code = normalizeVipCheckoutErrorCode(code) || 'CLIENT_CHECKOUT_ERROR';
  if (extra && typeof extra === 'object') {
    Object.assign(err, extra);
  }
  return err;
}

/**
 * Extract normalized `{ code, message, status, retryable }` (and return a
 * coded `Error` instance) from any store checkout HTTP response + parsed JSON
 * body — supporting nested `{ error: { code, message } }`, flat
 * `emailVerifiedGate` (`{ error: '...', code: 'email_not_verified', message }`),
 * and flat `apiRateLimit` (`429 { error: 'Too many requests', message }`).
 */
export function extractStoreCheckoutError(response, data, fallbackMessage = null) {
  const status = Number(response?.status) || null;
  const rawCode = data?.error?.code || data?.code || null;
  const code = normalizeVipCheckoutErrorCode(rawCode, status) || 'CHECKOUT_HTTP_ERROR';
  const message =
    (typeof data?.error?.message === 'string' && data.error.message.trim()) ||
    (typeof data?.message === 'string' && data.message.trim()) ||
    (typeof data?.error === 'string' && data.error.trim()) ||
    fallbackMessage ||
    (status ? `Request Failed (${status})` : 'Failed to create checkout session');
  const err = new Error(message);
  err.code = code;
  err.status = status;
  err.retryable = Boolean(data?.retryable);
  return err;
}

/**
 * Guarantee a valid `^[A-Z0-9_]{3,64}$` failure reason for `checkout_failed`
 * analytics — never `'unknown'`.
 */
export function resolveCheckoutFailureReason(error) {
  const fromCode = normalizeVipCheckoutErrorCode(error?.code, error?.status);
  if (fromCode && VALID_ERROR_CODE_RE.test(fromCode)) {
    return fromCode;
  }
  if (error?.name === 'TimeoutError') {
    return 'COMMERCE_REQUEST_TIMEOUT';
  }
  if (error?.name === 'TypeError' || /network|fetch|load failed/i.test(String(error?.message || ''))) {
    return 'NETWORK_REQUEST_FAILED';
  }
  return 'CLIENT_CHECKOUT_ERROR';
}

export const FAILURE_FUNNEL_EVENTS = Object.freeze(
  new Set([
    'store_checkout_failed',
    'store_club_purchase_failed',
    'store_diamond_purchase_failed',
    'store_checkout_verification_failed',
  ])
);

/**
 * Guarantee every failure receipt stored in `marketplace_funnel_events` carries
 * a normalized non-empty uppercase `properties.reason` — never missing or `'unknown'`.
 */
export function normalizeFailureFunnelProperties(eventName, cleanedProperties) {
  const next =
    cleanedProperties && typeof cleanedProperties === 'object' && !Array.isArray(cleanedProperties)
      ? { ...cleanedProperties }
      : {};
  if (FAILURE_FUNNEL_EVENTS.has(eventName)) {
    const rawReason = typeof next.reason === 'string' ? next.reason.trim() : '';
    const normalized =
      rawReason && rawReason.toLowerCase() !== 'unknown'
        ? normalizeVipCheckoutErrorCode(rawReason) || rawReason.slice(0, 64)
        : null;
    next.reason = normalized || 'UNSPECIFIED_CLIENT_ERROR';
  }
  return next;
}
