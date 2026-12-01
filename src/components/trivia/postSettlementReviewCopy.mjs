/**
 * Player copy for a question review the server refused.
 *
 * /api/trivia/session-review answers with machine codes (session_not_found,
 * not_your_session, ...). Those codes are for logs, never for the screen; an
 * unknown code or a network failure gets the plain retry message.
 */

const REVIEW_ERROR_COPY = Object.freeze({
    session_not_found: 'This Run Could Not Be Found, So Its Question Review Is Not Available.',
    not_your_session: 'This Question Review Belongs To Another Account. Sign In With The Account That Played This Run.',
    invalid_session_id: 'This Review Link Is Not Valid. Open The Review From Your Results Screen.',
    authentication_required: 'Your Sign In Expired. Sign In Again To See This Question Review.',
});

export const REVIEW_ERROR_FALLBACK = 'Could Not Load Question Review Right Now. Please Try Again.';

export function postSettlementReviewErrorMessage(code) {
    const key = typeof code === 'string' ? code : '';
    return Object.prototype.hasOwnProperty.call(REVIEW_ERROR_COPY, key)
        ? REVIEW_ERROR_COPY[key]
        : REVIEW_ERROR_FALLBACK;
}
