// The sign-up promo check after the server says "not now" (HTTP 429).
//
// PROMO-CHECK-LOCKOUT-1 (2026-12-21). What a person saw: after a run of wrong
// codes from one network, /api/promo/validate-promo-code locks the address
// out for 15 minutes (src/lib/promo/promoGuessLimits.mjs) and says so with a
// Retry-After. The sign-up form printed "Try Again In A Few Minutes" with no
// number, and every further edit of the code field checked again: each check
// was refused, counted against the network, and showed the same vague line.
//
// Cause: the promo effect in pages/auth/signup.js read only `result.error`
// and kept no memory of a refusal, so nothing stopped the next check.
//
// This holds the refusal for exactly the wait the server named: while it
// holds, no check is sent and the form shows one Title Case sentence with the
// time left, worded by describeRefusal (src/lib/refusedRequest.mjs). The clock
// is passed in; nothing here reads a global timer.

import { describeRefusal, statedRefusalWaitMs } from '../refusedRequest.mjs';

export const PROMO_REFUSAL_LEAD = 'Too Many Promo Code Checks From This Network.';

export function createPromoCheckLockout({ now = () => Date.now() } = {}) {
    let lockedUntil = 0;
    const remainingMs = () => Math.max(0, lockedUntil - now());
    return {
        /** Record a refusal. Returns the sentence to show, or '' when `response` is not a 429. */
        refuse(response, payload = null) {
            const refusal = describeRefusal(response, payload, { lead: PROMO_REFUSAL_LEAD });
            if (!refusal.refused) return '';
            lockedUntil = Math.max(lockedUntil, now() + statedRefusalWaitMs(response, payload));
            return refusal.message;
        },
        /** True while a check would only be refused again. */
        isLocked: () => remainingMs() > 0,
        remainingMs,
        /** The sentence for the time still left, or '' when checks may resume. */
        message() {
            const left = remainingMs();
            return left > 0 ? describeRefusal({ status: 429, retryAfterMs: left }, null, { lead: PROMO_REFUSAL_LEAD }).message : '';
        },
    };
}
