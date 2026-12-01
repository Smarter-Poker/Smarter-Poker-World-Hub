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

export function startErrorMessage(error, fallback) {
    return isNoRepeatExhausted(error) ? NO_REPEAT_EXHAUSTED_MESSAGE : fallback;
}
