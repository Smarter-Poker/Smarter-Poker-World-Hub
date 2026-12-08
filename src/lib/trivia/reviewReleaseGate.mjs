/**
 * When may a player read the answer key for a Trivia session?
 *
 * The database review function (trivia_post_settlement_review_v1) releases a
 * Nightly tournament session once the player's own matchup is resolved. Every
 * matchup in a Nightly round plays the same questions (one roster round per
 * event round), so a player whose matchup finished early could read the round's
 * answer key while other matchups were still answering it. The engine's own
 * rule for tournament verdicts is "after the round's scope closes": a row in
 * trivia_roster_scope_closures for the session's roster snapshot and round
 * (round 0 closes every round). /api/trivia/session-review is the only path to
 * that function, so the route applies the same rule before calling it.
 *
 * Pure decision over rows the route read. Sessions that are not Nightly
 * tournament seats are untouched.
 */
export const REVIEW_LOCKED_UNTIL_ROUND_CLOSES = 'review_not_available_until_round_closes';

export function reviewReleaseDecision({ seat = null, tournamentState = null, session = null, closures = [] } = {}) {
    if (!seat) return { allowed: true, reason: 'not_a_tournament_seat' };
    if (tournamentState === 'settled' || tournamentState === 'cancelled') return { allowed: true, reason: 'tournament_terminal' };
    const snapshotId = session?.roster_snapshot_id || null;
    const roundNo = Number(session?.roster_round_no);
    if (!snapshotId || !Number.isInteger(roundNo)) return { allowed: false, reason: REVIEW_LOCKED_UNTIL_ROUND_CLOSES };
    const closed = (Array.isArray(closures) ? closures : []).some(row => row
        && row.snapshot_id === snapshotId
        && (Number(row.round_no) === 0 || Number(row.round_no) === roundNo));
    return closed
        ? { allowed: true, reason: 'round_scope_closed' }
        : { allowed: false, reason: REVIEW_LOCKED_UNTIL_ROUND_CLOSES };
}
