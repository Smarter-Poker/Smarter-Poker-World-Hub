/**
 * The phone verification welcome offer, as every upgrade prompt shows it.
 * Pure: shared by the status route, the client hook, the prompt step and
 * the tests. The reward is paid by pages/api/sms/verify-otp.js; these
 * figures must match what that route pays (pinned by
 * __tests__/vip-phone-offer-first.test.mjs).
 */

/* PHONE VERIFICATION PAYS 500 DIAMONDS, NEVER VIP (Dan, 2026-12-17).
 *   "eliminate the 'verify your phone number' for one month free vip, that
 *    doesn't exist anymore, its $1 VIP Only."
 *   "no don't retire it completly, they can still get 500 diamonds for
 *    verifying there phone number... make that the promo and thing to do to
 *    get more phone number validations."
 * History: until 2026-12-14 the phone paid a 30-day VIP card plus 500
 * Diamonds; from 2026-12-14 to 2026-12-17 it paid the VIP month only ("if
 * they verify there phone number they will still get 1 month vip, but only
 * vip"). VIP now starts only with the paid $1 first month
 * (src/lib/store/vipSignupPromo.mjs), whose own 500 Diamonds are separate. */
export const PHONE_WELCOME_VIP_DAYS = 0;
export const PHONE_WELCOME_DIAMONDS = 500;
export const PHONE_VERIFY_PATH = '/hub/verify-phone';

/** Session key: the member tapped Skip on the phone step this session. */
export const PHONE_OFFER_SKIP_KEY = 'sp_phone_offer_skipped';

const NOT_ELIGIBLE = Object.freeze({ eligible: false, reason: null, vipDays: 0, diamonds: 0 });

/**
 * Read `phoneOffer` from the membership status route. Only an explicit
 * `eligible: true` from a successful response is eligible; anything else
 * (an error, an older route without the field, a malformed body) is not,
 * so the existing prompt shows and nothing stands in front of a purchase.
 */
export function parsePhoneWelcomeOffer(ok, body) {
  const offer = body?.phoneOffer;
  if (ok !== true || body?.success !== true || !offer || offer.eligible !== true) {
    const reason = typeof offer?.reason === 'string' ? offer.reason : null;
    return { ...NOT_ELIGIBLE, reason };
  }
  // Phone verification pays 500 Diamonds and never VIP, whatever an older
  // route says.
  return { eligible: true, reason: null, vipDays: 0, diamonds: PHONE_WELCOME_DIAMONDS };
}

/**
 * A safe same-origin hub path to come back to after verifying, or null.
 * Never an absolute URL, never a protocol-relative one, no dot segments.
 */
export function safeHubReturnPath(path) {
  if (typeof path !== 'string' || !path.startsWith('/hub') || path.startsWith('//')) return null;
  if (path !== '/hub' && !/^\/hub[/?#]/.test(path)) return null;
  if (/[\u0000- \u007f\\]/.test(path)) return null;
  if (/(^|\/)(\.|%2e){2}(\/|\?|#|$)/i.test(path)) return null;
  if (path.startsWith(PHONE_VERIFY_PATH)) return null;
  try {
    const url = new URL(path, 'https://same.origin.invalid');
    if (url.origin !== 'https://same.origin.invalid') return null;
  } catch {
    return null;
  }
  return path;
}

/** Where "Verify Phone Number" goes: the verification page, then back here. */
export function phoneVerifyHref(returnPath) {
  const back = safeHubReturnPath(returnPath);
  return back ? `${PHONE_VERIFY_PATH}?next=${encodeURIComponent(back)}` : PHONE_VERIFY_PATH;
}

/** The prompt step's words for one eligible answer. Never a VIP month. */
export function phoneOfferCopy({ diamonds = PHONE_WELCOME_DIAMONDS } = {}) {
  const amount = (Number.isInteger(diamonds) && diamonds > 0 ? diamonds : PHONE_WELCOME_DIAMONDS).toLocaleString('en-US');
  return {
    tag: 'Phone Verification Reward',
    title: `Verify Your Phone For ${amount} Free Diamonds`,
    copy: `Verify Your Phone Number To Get ${amount} Free Diamonds And Secure Your Account.`,
    amount,
    unit: 'Diamonds',
    bonus: null,
    note: 'No Card Needed. Takes Under A Minute. Once Per Account.',
    cta: 'Verify Phone Number',
    skip: 'Skip',
    skipSub: 'See VIP Plans',
  };
}

export function readPhoneOfferSkipped(storage, accountId) {
  if (!storage || !accountId) return false;
  try { return storage.getItem(`${PHONE_OFFER_SKIP_KEY}:${accountId}`) === '1'; } catch { return false; }
}

export function rememberPhoneOfferSkipped(storage, accountId) {
  if (!storage || !accountId) return;
  try { storage.setItem(`${PHONE_OFFER_SKIP_KEY}:${accountId}`, '1'); } catch { /* storage unavailable */ }
}

/**
 * The decision, pure. Mirrors pages/api/sms/verify-otp.js exactly:
 *   - the 500 Diamonds are paid on the FIRST verification only
 *   - never to a temporary email domain (verify-otp withholds them)
 *   - never twice: an account the welcome ledger already paid is not offered
 *   - VIP status does not matter: the phone grants no VIP, so a VIP or
 *     lifetime member is offered the Diamonds like anyone else
 * `paid` is welcomePackageAlreadyPaid's answer; reason 'unknown' fails closed.
 */
export function decidePhoneWelcomeOffer({ profile, email, disposable, paid } = {}) {
  if (!profile || typeof profile !== 'object') return { eligible: false, reason: 'unknown' };
  if (profile.phone_verified === true) return { eligible: false, reason: 'already_verified' };
  if (profile.phone_verified !== false) return { eligible: false, reason: 'unknown' };
  if (typeof email !== 'string' || !email) return { eligible: false, reason: 'unknown' };
  if (disposable === true) return { eligible: false, reason: 'disposable_email' };
  if (disposable !== false) return { eligible: false, reason: 'unknown' };
  if (!paid || typeof paid !== 'object' || paid.reason === 'unknown') return { eligible: false, reason: 'unknown' };
  if (paid.paid === true) return { eligible: false, reason: 'already_claimed' };
  return {
    eligible: true,
    reason: null,
    vipDays: PHONE_WELCOME_VIP_DAYS,
    diamonds: PHONE_WELCOME_DIAMONDS,
  };
}

// An abandoned checkout must not carry an earlier login's destination into a new one.
export function vipPriorKey(user) {
  return user?.id && user.last_sign_in_at ? 'vip-prior:' + user.id + ':' + user.last_sign_in_at : null;
}
