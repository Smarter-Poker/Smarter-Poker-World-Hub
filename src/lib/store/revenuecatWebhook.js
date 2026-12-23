/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  RevenueCat webhook: the store-billing half of the Club Arena app (2026-09-08)
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Inside the iOS and Android apps, diamonds and VIP are sold through StoreKit
 * and Play Billing (Apple 3.1.1, Play Payments policy), fronted by RevenueCat.
 * RevenueCat POSTs one event per store transaction to
 * /api/store/webhooks/revenuecat with an Authorization header whose value is
 * whatever was typed into its dashboard (REVENUECAT_WEBHOOK_AUTH here; Dan's
 * to set, 10.84).
 *
 * This module is the pure part: authenticate the request, shape the event,
 * hand it to the database. Every money decision lives in
 * public.fn_iap_settle_event (Club Arena migration
 * 20260908000009_in_app_purchases_settle_through_the_same_idempotent_diamond_),
 * which settles a diamond purchase through the SAME idempotent path a Stripe
 * purchase takes and applies the SAME VIP tier/expiry rules the Stripe webhook
 * applies. A replayed event returns its stored result and moves nothing.
 *
 * app_user_id: the Club Arena client logs in to RevenueCat with the Supabase
 * user id (src/lib/native/purchases.ts), so it arrives here as a uuid. An
 * anonymous RevenueCat id ($RCAnonymousID:...) is a purchase made before
 * sign-in; the database records it as unknown_user and this returns 200 so
 * RevenueCat stops retrying - the transfer event that follows the sign-in
 * carries the real id.
 */

const { timingSafeEqual } = require('crypto');

const MAX_TIMESTAMP_SKEW_SECONDS = 300;
const MAX_EVENT_ID_LENGTH = 128;
const MAX_EVENT_TYPE_LENGTH = 80;

function isFreshOptionalTimestamp(rawTs, nowMs = Date.now()) {
  if (rawTs === undefined || rawTs === null || rawTs === '') return true;
  let tsMs = NaN;
  if (typeof rawTs === 'number') {
    tsMs = rawTs > 1e12 ? rawTs : rawTs * 1000;
  } else if (typeof rawTs === 'string') {
    const t = rawTs.trim();
    if (!t) return true;
    tsMs = /^\d+(?:\.\d+)?$/.test(t)
      ? (Number(t) > 1e12 ? Number(t) : Number(t) * 1000)
      : Date.parse(t);
  }
  if (!Number.isFinite(tsMs) || tsMs <= 0) return false;
  return Math.abs(Math.floor((nowMs - tsMs) / 1000)) <= MAX_TIMESTAMP_SKEW_SECONDS;
}

/** Constant-time compare of the Authorization header against the configured value. */
function isAuthorized(headerValue, configured) {
  if (!configured || typeof configured !== 'string' || configured.length < 16) return false;
  if (typeof headerValue !== 'string' || !headerValue) return false;
  // RevenueCat sends the value verbatim; some operators type "Bearer <x>".
  const presented = headerValue.replace(/^Bearer\s+/i, '');
  const expected = configured.replace(/^Bearer\s+/i, '');
  const a = Buffer.from(presented, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** The fields fn_iap_settle_event reads, picked out of RevenueCat's event body. */
function shapeEvent(body) {
  const ev = body && typeof body === 'object' && body.event && typeof body.event === 'object' ? body.event : null;
  if (!ev) return null;
  const str = (v) => (v === undefined || v === null ? undefined : String(v));
  const aliases = Array.isArray(ev.aliases)
    ? ev.aliases.filter((a) => a !== undefined && a !== null && String(a).trim() !== '').map((a) => String(a))
    : undefined;
  return {
    id: str(ev.id),
    type: str(ev.type),
    app_user_id: str(ev.app_user_id),
    original_app_user_id: str(ev.original_app_user_id),
    ...(aliases ? { aliases } : {}),
    product_id: str(ev.product_id),
    transaction_id: str(ev.transaction_id),
    original_transaction_id: str(ev.original_transaction_id),
    store: str(ev.store),
    environment: str(ev.environment),
    price: ev.price === undefined || ev.price === null ? undefined : String(ev.price),
    currency: str(ev.currency),
    purchased_at_ms: str(ev.purchased_at_ms),
    expiration_at_ms: str(ev.expiration_at_ms),
    cancel_reason: str(ev.cancel_reason),
    period_type: str(ev.period_type),
    api_version: str(body.api_version),
  };
}

const BILLABLE_IAP_EVENT_TYPES = new Set([
  'INITIAL_PURCHASE',
  'RENEWAL',
  'NON_RENEWING_PURCHASE',
  'PRODUCT_CHANGE',
  'UNCANCELLATION',
]);

function isBillableProductionIapEvent(event) {
  if (!event || typeof event !== 'object') return false;
  const env = String(event.environment || 'PRODUCTION').toUpperCase();
  if (env !== 'PRODUCTION') return false;
  const type = String(event.type || '').toUpperCase();
  if (!BILLABLE_IAP_EVENT_TYPES.has(type)) return false;
  if (String(event.period_type || '').toUpperCase() === 'TRIAL' && Number(event.price || 0) === 0) {
    return false;
  }
  return true;
}

function hasAnonymousOnlyUserIds(event) {
  const candidates = [
    event?.app_user_id,
    event?.original_app_user_id,
    ...(Array.isArray(event?.aliases) ? event.aliases : []),
  ]
    .map((v) => (typeof v === 'string' ? v.trim() : ''))
    .filter(Boolean);
  if (!candidates.length) return false;
  return candidates.every((id) => id.startsWith('$RCAnonymousID:'));
}

/**
 * Handle one webhook. `settle(eventJson)` is injected so the route and the
 * tests share this logic; in the route it calls the RPC with the service role.
 * Returns { status, body, retryAfter? }.
 */
async function handleRevenueCatWebhook({
  method,
  authorization,
  timestamp,
  body,
  configuredAuth,
  settle,
  onSettlementAlert,
  onSettlementResolved,
  nowMs = Date.now(),
}) {
  if (method !== 'POST') return { status: 405, body: { error: 'Method not allowed' } };
  if (!configuredAuth) {
    // Refusing loudly beats accepting silently: an unconfigured secret must
    // never become "every request is welcome".
    return { status: 503, body: { error: 'REVENUECAT_WEBHOOK_AUTH is not configured' } };
  }
  if (!isAuthorized(authorization, configuredAuth)) return { status: 401, body: { error: 'Unauthorized' } };
  if (!isFreshOptionalTimestamp(timestamp, nowMs)) {
    return { status: 401, body: { error: 'Stale or invalid webhook timestamp' } };
  }

  const event = shapeEvent(body);
  if (
    !event
    || !event.id
    || !event.type
    || event.id.length > MAX_EVENT_ID_LENGTH
    || event.type.length > MAX_EVENT_TYPE_LENGTH
  ) return { status: 400, body: { error: 'Malformed event' } };

  const result = await settle(event);
  if (!result || result.success !== true) {
    const errCode = (result && result.error) || 'settlement_failed';
    if (errCode === 'lease_active') {
      return {
        status: 409,
        retryAfter: 5,
        body: { received: false, error: 'lease_active', retryable: true },
      };
    }
    if (errCode === 'diamond_issuance_frozen' || errCode === 'frozen') {
      return {
        status: 503,
        retryAfter: 120,
        body: { received: false, deferred: true, error: errCode },
      };
    }
    // unknown_user / unknown_product / settlement_refused are terminal for THIS
    // event: a retry cannot change them, and the database has recorded them.
    const terminal = errCode === 'unknown_user' || errCode === 'unknown_product' || errCode === 'settlement_refused';
    if (terminal) {
      if (
        typeof onSettlementAlert === 'function'
        && isBillableProductionIapEvent(event)
        && (errCode === 'settlement_refused' || (errCode === 'unknown_user' && !hasAnonymousOnlyUserIds(event)))
      ) {
        try { await onSettlementAlert(event, errCode, result); } catch { /* alert best-effort */ }
      }
      return { status: 200, body: { received: true, ...result } };
    }
    if (typeof onSettlementAlert === 'function' && isBillableProductionIapEvent(event)) {
      try { await onSettlementAlert(event, errCode, result); } catch { /* alert best-effort */ }
    }
    return { status: 500, body: { received: false, error: errCode, result } };
  }
  if (typeof onSettlementResolved === 'function' && isBillableProductionIapEvent(event) && !result.ignored) {
    try { await onSettlementResolved(event, result); } catch { /* resolution best-effort */ }
  }
  return { status: 200, body: { received: true, ...result } };
}

module.exports = { isAuthorized, shapeEvent, isBillableProductionIapEvent, handleRevenueCatWebhook };
