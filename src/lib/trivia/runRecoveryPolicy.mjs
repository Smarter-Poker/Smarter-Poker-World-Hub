const RETIRED_RECOVERY_ERRORS = new Set([
    'session_not_found',
    'not_your_session',
    'session_closed',
    'session_expired',
    'session_not_resumable',
    'session_mode_conflict',
]);

/**
 * Start refusals that prove the start nonce never became a session.
 *
 * /api/trivia/session-start looks the nonce up FIRST and resumes any session
 * that already carries it; trivia_start_solo_session_v3 repeats that lookup
 * under a per-session advisory lock before it builds a roster or charges. So
 * each code below can only come back after both lookups found nothing, and it
 * is returned before create_trivia_session_v2 inserts a row or takes the
 * entry fee:
 *
 *   no_questions_available  the 60-day no-repeat pool is exhausted
 *                           (insufficient_eligible_pool in the database)
 *   insufficient_diamonds   the entry charge was refused, nothing was taken
 *   invalid_survival_continuation, survival_continuation_used,
 *   survival_complete, survival_level_not_passed
 *                           the parent Survival level cannot be continued
 *
 * A 'starting' pointer that receives one of them has nothing to resume, and
 * retrying the same nonce is refused the same way, so keeping it only offers
 * a "Resume Run" that fails for up to 24 hours. An 'active' or 'settling'
 * pointer was confirmed by the server earlier and is never retired by these
 * codes. Ambiguous failures (network loss, session_create_failed, a 5xx) are
 * deliberately absent: the request may have committed, and the nonce is the
 * only key that stops a second charge.
 */
const NO_SESSION_START_REFUSALS = new Set([
    'no_questions_available',
    'insufficient_diamonds',
    'invalid_survival_continuation',
    'survival_continuation_used',
    'survival_complete',
    'survival_level_not_passed',
]);

export function triviaRunErrorCode(error) {
    return error?.payload?.error || error?.code || error?.message || null;
}

export function isRetiredTriviaRunError(error) {
    const code = triviaRunErrorCode(error);
    return code === 'no_open_session' || RETIRED_RECOVERY_ERRORS.has(code);
}

export function isAuthoritativeRetirementCode(code) {
    return RETIRED_RECOVERY_ERRORS.has(code);
}

export function isNoSessionStartRefusal(code) {
    return NO_SESSION_START_REFUSALS.has(code);
}

/**
 * Whether a failed session-start must clear the durable recovery pointer it
 * was sent with. `phase` is the phase of that pointer when the request left.
 */
export function retiresRecoveryAfterStartFailure(code, phase) {
    if (isAuthoritativeRetirementCode(code)) return true;
    return phase === 'starting' && isNoSessionStartRefusal(code);
}
