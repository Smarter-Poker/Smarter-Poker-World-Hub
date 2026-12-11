/**
 * Reddit welcome offer.
 *
 * A visitor who arrives with utm_source=reddit, ?ref=reddit, or promo code
 * REDDIT, then creates an account, is owed one play-chip grant. First-touch
 * attribution already stores acquisition_utm_source. This module only decides
 * whether the offer applies. The grant itself is server-side and idempotent.
 *
 * Chips are play chips. This copy never states a cash value.
 */

export const REDDIT_WELCOME_CHIPS = 25;
export const REDDIT_CHALLENGE_TARGET_CHIPS = 1000;
export const REDDIT_CHALLENGE_BONUS_CHIPS = 2500;
export const REDDIT_BADGE_KEY = 'reddit_founder';
export const REDDIT_BADGE_NAME = 'Reddit Founder';
export const REDDIT_WELCOME_SOURCE = 'reddit_welcome';
export const REDDIT_WELCOME_BANNER =
    `Start With ${REDDIT_WELCOME_CHIPS} Free Chips. Grow Those Chips To ${REDDIT_CHALLENGE_TARGET_CHIPS.toLocaleString('en-US')} Through Play To Earn A ${REDDIT_CHALLENGE_BONUS_CHIPS.toLocaleString('en-US')}-Chip Bonus.`;

function firstQuery(value) {
    if (Array.isArray(value)) return value[0];
    return value;
}

/** Exact token REDDIT, any case, with surrounding space ignored. */
export function isRedditOfferToken(value) {
    return String(value == null ? '' : value).trim().toLowerCase() === 'reddit';
}

/**
 * The offer applies when this visit, the saved first touch, or the typed
 * promo code is the Reddit token. Later campaigns do not erase a saved
 * Reddit first touch; firstTouchMetadata already keeps the first tag.
 */
export function redditOfferApplies({ query = {}, firstTouch = {}, promoCode = '' } = {}) {
    if (isRedditOfferToken(firstQuery(query.utm_source))) return true;
    if (isRedditOfferToken(firstQuery(query.ref))) return true;
    if (isRedditOfferToken(firstQuery(query.promo))) return true;
    if (isRedditOfferToken(firstQuery(query.code))) return true;
    if (isRedditOfferToken(promoCode)) return true;
    const saved = firstTouch.acquisition_utm_source || firstTouch.utm_source || '';
    return isRedditOfferToken(saved);
}

/** Account metadata written at sign-up so the grant survives another device. */
export function redditWelcomeMetadata({ query = {}, firstTouch = {}, promoCode = '' } = {}) {
    if (!redditOfferApplies({ query, firstTouch, promoCode })) return {};
    return { growth_reddit_welcome: '1' };
}

/**
 * Server-side eligibility. The flag, the saved first-touch source, or an
 * explicit REDDIT promo token on the account all qualify. Anything else does not.
 */
export function accountQualifiesForRedditWelcome(metadata = {}) {
    const meta = metadata && typeof metadata === 'object' ? metadata : {};
    if (String(meta.growth_reddit_welcome || '') === '1') return true;
    if (isRedditOfferToken(meta.acquisition_utm_source)) return true;
    if (isRedditOfferToken(meta.promo_code)) return true;
    return false;
}

export function redditGrantKey(userId) {
    return `reddit_welcome:${String(userId || '').toLowerCase()}`;
}
