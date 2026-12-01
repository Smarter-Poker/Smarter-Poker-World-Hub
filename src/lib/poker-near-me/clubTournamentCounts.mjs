/**
 * WHICH CLUB TOURNAMENTS A VENUE CARD COUNTS (2026-11-30).
 *
 * /api/poker/venues marks a club's social page "has tournaments" when the
 * club has a tournament a player can still join or watch. It asked for
 * status ANNOUNCED, RUNNING or SCHEDULED with start_time in the future.
 * Two things were wrong, read against public.tournaments on 2026-11-30:
 *
 *   - a RUNNING tournament has already started, so "start_time >= now"
 *     excluded every one of them, which is exactly the tournament a player
 *     walking in tonight can still late-register for;
 *   - 'SCHEDULED' is not a status the table allows. Its CHECK constraint is
 *     ANNOUNCED, REGISTERING, LATE_REG, RUNNING, COMPLETING, COMPLETED,
 *     CANCELLED, BAGGED, and REGISTERING (the status of every open upcoming
 *     tournament) was never asked for.
 *
 * So a club counted almost nothing. The rule now: an upcoming tournament
 * (ANNOUNCED or REGISTERING) counts while its start is still ahead; one in
 * progress (LATE_REG, RUNNING or BAGGED between days) counts whatever its
 * start time, because starting is what put it in progress.
 *
 * Pure: no imports.
 */

export const UPCOMING_CLUB_TOURNAMENT_STATUSES = Object.freeze(['ANNOUNCED', 'REGISTERING']);
export const IN_PROGRESS_CLUB_TOURNAMENT_STATUSES = Object.freeze(['LATE_REG', 'RUNNING', 'BAGGED']);
export const COUNTED_CLUB_TOURNAMENT_STATUSES = Object.freeze([
  ...UPCOMING_CLUB_TOURNAMENT_STATUSES,
  ...IN_PROGRESS_CLUB_TOURNAMENT_STATUSES,
]);

/** PostgREST or() expression for the rule above, evaluated at `nowIso`. */
export function clubTournamentCountFilter(nowIso) {
  const at = new Date(nowIso || Date.now()).toISOString();
  return [
    `and(status.in.(${UPCOMING_CLUB_TOURNAMENT_STATUSES.join(',')}),start_time.gte.${at})`,
    `status.in.(${IN_PROGRESS_CLUB_TOURNAMENT_STATUSES.join(',')})`,
  ].join(',');
}

/** The same rule for one row already in memory. */
export function isCountedClubTournament(row, nowMs = Date.now()) {
  const status = String(row?.status || '').toUpperCase();
  if (IN_PROGRESS_CLUB_TOURNAMENT_STATUSES.includes(status)) return true;
  if (!UPCOMING_CLUB_TOURNAMENT_STATUSES.includes(status)) return false;
  const start = Date.parse(String(row?.start_time || ''));
  return Number.isFinite(start) && start >= nowMs;
}
