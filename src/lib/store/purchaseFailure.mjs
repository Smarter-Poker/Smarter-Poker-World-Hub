/**
 * WHY A CARD PURCHASE DID NOT COMPLETE (2026-12-22).
 *
 * Until this module a Diamond purchase that never settled was written as
 * `status = 'failed'` and nothing else. Twenty-six rows sat in production
 * with that word and no reason, and they read as twenty-six broken
 * checkouts. Every one of them was a Stripe Checkout page that the buyer
 * opened and left, closed by `checkout.session.expired` exactly 24 hours
 * later. The word was wrong and the reason was never asked for.
 *
 * One place now owns the reason. Every write of `status = 'failed'` to
 * `diamond_purchases` goes through `failedPurchasePatch`, which refuses to
 * build a patch without a code and one of three categories:
 *
 *   abandoned  the buyer never paid: the page expired with no payment
 *              attempt, or the bank's verification step was left unfinished;
 *   declined   a payment was attempted and Stripe or the bank refused it;
 *              the code is Stripe's own decline or error code;
 *   our_error  the purchase stopped on our side: Stripe refused to open the
 *              session, or the session we stored no longer exists.
 *
 * The database holds the same rule once migration 20261223044611 is installed
 * (constraint `diamond_purchases_failed_has_reason`), so a writer that
 * bypasses this module cannot leave a reasonless row either.
 * `__tests__/a-failed-purchase-says-why.law.test.mjs` pins both.
 */

export const PURCHASE_FAILURE_CATEGORIES = Object.freeze(['abandoned', 'declined', 'our_error']);

const CODE_PATTERN = /^[a-z0-9][a-z0-9_.:-]{1,79}$/;
const MESSAGE_LIMIT = 300;
const ATTEMPT_SEARCH_LIMIT = 10;
const ATTEMPT_VERIFY_LIMIT = 3;

function cleanText(value, limit = MESSAGE_LIMIT) {
  if (typeof value !== 'string') return null;
  const text = value.replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, limit) : null;
}

function cleanCode(value) {
  if (typeof value !== 'string') return null;
  const code = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.:-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  return CODE_PATTERN.test(code) ? code : null;
}

function objectId(value) {
  if (typeof value === 'string') return value.trim() || null;
  if (value && typeof value.id === 'string') return value.id.trim() || null;
  return null;
}

/**
 * The only constructor of a failure reason. Throws when the reason is not a
 * real one, so a caller cannot record "failed" and shrug.
 */
export function buildPurchaseFailure({ category, code, message, source, stripe, at } = {}) {
  if (!PURCHASE_FAILURE_CATEGORIES.includes(category)) {
    throw new Error(`purchase failure needs a category (got ${JSON.stringify(category)})`);
  }
  const safeCode = cleanCode(code);
  if (!safeCode) throw new Error('purchase failure needs a code');
  const safeMessage = cleanText(message);
  if (!safeMessage) throw new Error('purchase failure needs a message');
  const safeSource = cleanCode(source);
  if (!safeSource) throw new Error('purchase failure needs a source');
  const recordedAt = at instanceof Date ? at : new Date(at || Date.now());
  if (Number.isNaN(recordedAt.getTime())) throw new Error('purchase failure needs a valid time');

  const detail = {};
  for (const [key, value] of Object.entries(stripe || {})) {
    if (value === null || value === undefined || value === '') continue;
    detail[key] = typeof value === 'string' ? value.slice(0, 200) : value;
  }
  return Object.freeze({
    category,
    code: safeCode,
    message: safeMessage,
    source: safeSource,
    recorded_at: recordedAt.toISOString(),
    ...(Object.keys(detail).length ? { stripe: Object.freeze(detail) } : {}),
  });
}

export function isPurchaseFailure(value) {
  return Boolean(
    value &&
    typeof value === 'object' &&
    PURCHASE_FAILURE_CATEGORIES.includes(value.category) &&
    typeof value.code === 'string' &&
    CODE_PATTERN.test(value.code) &&
    typeof value.message === 'string' &&
    value.message.trim()
  );
}

/**
 * The single patch that marks a purchase failed. The existing metadata is
 * kept; only `failure` is added. A missing or malformed reason throws.
 */
export function failedPurchasePatch(existingMetadata, failure) {
  if (!isPurchaseFailure(failure)) {
    throw new Error('a purchase cannot be marked failed without a reason');
  }
  const base =
    existingMetadata && typeof existingMetadata === 'object' && !Array.isArray(existingMetadata)
      ? existingMetadata
      : {};
  return { status: 'failed', metadata: { ...base, failure } };
}

/**
 * Finds the payment attempt, if any, made inside one Checkout Session.
 *
 * Stripe creates the PaymentIntent only when the buyer submits the form, so
 * "no PaymentIntent" is the evidence of an untouched page. The session
 * normally names its PaymentIntent. When it does not, the customer's intents
 * created during the session's life are checked, and one is accepted only if
 * Stripe itself says it belongs to this session.
 *
 * Returns the PaymentIntent or null. A Stripe error is thrown to the caller,
 * which decides whether to retry or to record that the lookup was unavailable.
 */
export async function findCheckoutPaymentAttempt(stripe, session) {
  if (!stripe) throw new Error('Stripe is not configured');
  if (!session?.id) return null;

  const embedded = session.payment_intent;
  if (embedded && typeof embedded === 'object' && embedded.id) return embedded;
  const linkedId = objectId(embedded);
  if (linkedId) return stripe.paymentIntents.retrieve(linkedId);

  const customerId = objectId(session.customer);
  const created = Number(session.created);
  if (!customerId || !Number.isSafeInteger(created) || created <= 0) return null;

  const listed = await stripe.paymentIntents.list({
    customer: customerId,
    created: { gte: created },
    limit: ATTEMPT_SEARCH_LIMIT,
  });
  const candidates = (listed?.data || [])
    .filter(
      (intent) =>
        intent?.id &&
        intent.status !== 'succeeded' &&
        (session.amount_total == null || Number(intent.amount) === Number(session.amount_total))
    )
    .slice(0, ATTEMPT_VERIFY_LIMIT);
  for (const intent of candidates) {
    const owners = await stripe.checkout.sessions.list({ payment_intent: intent.id, limit: 1 });
    if (owners?.data?.[0]?.id === session.id) return intent;
  }
  return null;
}

/**
 * Reads the reason out of an unpaid Checkout Session and its payment attempt.
 * Pure: the caller supplies what Stripe returned.
 */
export function classifyUnpaidCheckout({
  session,
  paymentIntent = null,
  eventType = 'checkout.session.expired',
  source,
  attemptLookup = 'verified',
  at,
} = {}) {
  const error = paymentIntent?.last_payment_error || null;
  const paymentIntentId = objectId(paymentIntent) || objectId(session?.payment_intent);
  const stripe = {
    checkout_session: objectId(session),
    session_status: session?.status || null,
    payment_status: session?.payment_status || null,
    payment_intent: paymentIntentId,
    payment_intent_status: paymentIntent?.status || null,
    event_type: eventType,
    attempt_lookup: attemptLookup,
  };

  if (error) {
    return buildPurchaseFailure({
      category: 'declined',
      code: error.decline_code || error.code || 'payment_attempt_failed',
      message: error.message || 'The payment attempt was refused.',
      source,
      at,
      stripe: {
        ...stripe,
        error_code: error.code || null,
        decline_code: error.decline_code || null,
        error_type: error.type || null,
        payment_method_type: error.payment_method?.type || null,
        card_brand: error.payment_method?.card?.brand || null,
        card_funding: error.payment_method?.card?.funding || null,
        card_country: error.payment_method?.card?.country || null,
        wallet: error.payment_method?.card?.wallet?.type || null,
      },
    });
  }

  if (eventType === 'checkout.session.async_payment_failed') {
    return buildPurchaseFailure({
      category: 'declined',
      code: 'async_payment_failed',
      message: 'The delayed payment method reported that the payment failed.',
      source,
      at,
      stripe,
    });
  }

  if (paymentIntent?.status === 'requires_action') {
    return buildPurchaseFailure({
      category: 'abandoned',
      code: 'authentication_not_completed',
      message: 'The buyer submitted a card and left the bank verification step unfinished.',
      source,
      at,
      stripe,
    });
  }

  if (attemptLookup !== 'verified') {
    return buildPurchaseFailure({
      category: 'abandoned',
      code: 'checkout_session_expired',
      message:
        'The Stripe Checkout page expired unpaid. Stripe could not be asked whether a payment was attempted.',
      source,
      at,
      stripe,
    });
  }

  return buildPurchaseFailure({
    category: 'abandoned',
    code: paymentIntent ? 'checkout_session_expired_after_attempt' : 'checkout_session_expired',
    message: paymentIntent
      ? 'The Stripe Checkout page expired unpaid after a payment attempt that left no error.'
      : 'The Stripe Checkout page expired unpaid. No payment was attempted.',
    source,
    at,
    stripe,
  });
}

/** Stripe refused to open the Checkout Session, or we could not ask it to. */
export function classifyCheckoutCreateFailure(error, { source, at } = {}) {
  return buildPurchaseFailure({
    category: 'our_error',
    code: `checkout_create_failed:${cleanCode(error?.code) || cleanCode(error?.type) || 'unknown'}`,
    message: cleanText(error?.message) || 'Stripe did not open a Checkout Session.',
    source,
    at,
    stripe: {
      error_code: error?.code || null,
      error_type: error?.type || null,
      status_code: Number.isFinite(Number(error?.statusCode)) ? Number(error.statusCode) : null,
      request_id: error?.requestId || null,
      param: error?.param || null,
    },
  });
}

/** The session id we stored is unknown to the Stripe account now in use. */
export function classifyMissingCheckoutSession(sessionId, { source, at } = {}) {
  return buildPurchaseFailure({
    category: 'our_error',
    code: 'checkout_session_missing',
    message: 'The stored Stripe Checkout Session does not exist on the Stripe account now in use.',
    source,
    at,
    stripe: { checkout_session: objectId(sessionId) },
  });
}

/** A Stripe failure that a later delivery of the same event can get past. */
function isTransientStripeError(error) {
  return (
    ['StripeConnectionError', 'StripeAPIError', 'StripeRateLimitError'].includes(error?.type) ||
    Number(error?.statusCode) >= 500 ||
    Number(error?.statusCode) === 429
  );
}

/**
 * Asks Stripe about the attempt and returns the reason.
 * `strict: true` (webhook): a transient Stripe error is thrown so the event is
 * retried. A permanent one (a key that may not read PaymentIntents, say) is
 * not: retrying it forever would leave the purchase pending and the webhook
 * failing, so the reason is recorded as an expiry whose attempt lookup was
 * unavailable, with Stripe's error code beside it.
 * `strict: false` (a buyer is waiting): no Stripe error blocks the close.
 */
export async function describeUnpaidCheckout(
  stripe,
  session,
  { eventType, source, strict = true, at } = {}
) {
  let paymentIntent = null;
  let attemptLookup = 'verified';
  let lookupError = null;
  try {
    paymentIntent = await findCheckoutPaymentAttempt(stripe, session);
  } catch (error) {
    if (strict && (isTransientStripeError(error) || !stripe)) throw error;
    attemptLookup = 'unavailable';
    lookupError = cleanCode(error?.code) || cleanCode(error?.type) || 'unknown';
  }
  const failure = classifyUnpaidCheckout({
    session,
    paymentIntent,
    eventType,
    source,
    attemptLookup,
    at,
  });
  if (!lookupError) return failure;
  return Object.freeze({
    ...failure,
    stripe: Object.freeze({ ...failure.stripe, attempt_lookup_error: lookupError }),
  });
}
