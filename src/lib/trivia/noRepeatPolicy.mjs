/**
 * Owner direction 2026-11-29: "QUESTIONS SHOULD NEVER REPEAT FOR AT LEAST 60 DAYS."
 *
 * The database selector (trivia_p3_candidates_v1) never offers a player a question they
 * were served in the last 60 days. When a player has genuinely seen every eligible
 * question for a mode inside that window, the start RPC refuses with
 * insufficient_eligible_pool, which /api/trivia/session-start reports as
 * no_questions_available. This module turns that refusal into an honest message instead
 * of a generic connection error.
 */

export const NO_REPEAT_WINDOW_DAYS = 60;

export const NO_REPEAT_EXHAUSTED_MESSAGE =
    'You Have Played Every Question In This Mode In The Last 60 Days, And Questions Never Repeat Within 60 Days. Try Another Mode While New Questions Are Added.';

export function isNoRepeatExhausted(error) {
    if (!error) return false;
    const code = error.code || error.message || error?.payload?.error;
    return code === 'no_questions_available' || error?.payload?.error === 'no_questions_available';
}

/**
 * A refused entry charge is the other start refusal that proves no session was
 * created (runRecoveryPolicy.mjs). Start paths show their Not Enough Diamonds
 * panel on a 402 before they ask for this message; a resume of a 'starting'
 * pointer can receive the same refusal, and must not call it a connection
 * problem.
 */
export const START_INSUFFICIENT_DIAMONDS_MESSAGE =
    'You Do Not Have Enough Diamonds To Start This Run. Nothing Was Charged.';

function errorCode(error) {
    return error?.payload?.error || error?.code || error?.message || null;
}

export function startErrorMessage(error, fallback) {
    if (isNoRepeatExhausted(error)) return NO_REPEAT_EXHAUSTED_MESSAGE;
    if (error && errorCode(error) === 'insufficient_diamonds') return START_INSUFFICIENT_DIAMONDS_MESSAGE;
    return fallback;
}
