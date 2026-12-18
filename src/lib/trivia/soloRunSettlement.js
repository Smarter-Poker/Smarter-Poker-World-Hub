/**
 * soloRunSettlement - the ONE place a solo Trivia run's reward is decided.
 * ===========================================================================
 * Solo runs on engine 'trivia-engine/3' (every mode except 'pvp' and
 * 'tournaments') used to be paid only when the browser called
 * POST /api/trivia/session-submit before the session's deadline. A player who
 * closed the page, lost the connection or submitted late was never paid: the
 * hourly sweep expired the session and the answers were thrown away (no
 * diamonds, and for Daily no streak, no daily bonus, no seat ticket).
 *
 * The rule now (ledger row 182): a solo run is settled on the answers it
 * recorded before its deadline, exactly as if the player had submitted at the
 * deadline. Submitting on time, submitting late and never coming back give the
 * same payout. Two callers settle runs and BOTH go through this module:
 *
 *   - pages/api/trivia/session-submit.js   the player's own submit (on time
 *                                           or late), RPC trivia_session_settle_solo_v5
 *   - pages/api/cron/trivia-pool-guard.js  the existing hourly sweep, which
 *                                           settles every overdue run BEFORE
 *                                           trivia_expire_stale_sessions_v1
 *                                           runs, RPC
 *                                           trivia_session_settle_solo_at_deadline_v1
 *
 * The formula (calculateDiamonds, the arcade stake pot and the daily caps) is
 * only ever applied here. The database stays the authority on the grade: it
 * re-grades under the session lock and refuses a stale basis ('grade_changed'),
 * clamps to the daily cap of the run's own Chicago play day, and credits once
 * per session through the reference 'trivia_session_<id>'.
 *
 * Arcade follows the live rules: an unfinished arcade run pays only on a
 * legitimate cash-out, so a run nobody came back to (no cash-out) that would
 * pay 0 on submit also pays 0 at the deadline.
 * ===========================================================================
 */

import { getDailyDiamondsEarned, clampToCap } from './diamondCap';
import { getTodayCST, getTodayStartCST } from './getTodayCST';
import { calculateDiamonds, DAILY_DIAMOND_CAPS, getModeConfig } from './triviaEngine';
import { computeStakePot, ARCADE_MAX_RUN_PAYOUT, CASH_OUT_MIN_ANSWERED } from './arcadeStakes';

/** Modes this module settles; the competitive modes settle through their own engines. */
export const COMPETITIVE_MODES = Object.freeze(['pvp', 'tournaments']);

export const isSoloEngineV3Session = session => Boolean(session?.engine_version)
    && typeof session?.mode === 'string'
    && !COMPETITIVE_MODES.includes(session.mode);

/** RPC for the player's own submit. */
export const SUBMIT_SETTLE_RPC = 'trivia_session_settle_solo_v5';
/** RPC for a run settled at its deadline by the hourly sweep. */
export const DEADLINE_SETTLE_RPC = 'trivia_session_settle_solo_at_deadline_v1';
/** RPC listing overdue solo runs with recorded answers. */
export const DUE_RUNS_RPC = 'trivia_solo_runs_due_at_deadline_v1';

/**
 * Seconds left on a timed mode's clock for a run of the given age. A run settled
 * at (or after) its deadline has none: pass ageMs = Infinity.
 */
export function soloRunTimeRemainingSec(mode, ageMs) {
    const limit = Number(getModeConfig(mode)?.timeLimit);
    if (!Number.isFinite(limit) || limit <= 0) return 0;
    if (!Number.isFinite(ageMs)) return 0;
    const elapsedSec = Math.max(0, Math.floor(ageMs / 1000));
    return Math.max(0, limit - elapsedSec);
}

/**
 * The uncapped reward for a graded run. Pure: the same grade always gives the
 * same number. `grade` is the database grade (trivia_session_grade_v3).
 */
export function soloRunRawDiamonds({ mode, grade, timeRemainingSec = 0, cashedOut = false }) {
    const seq = Array.isArray(grade?.sequence) ? grade.sequence : [];
    if (mode === 'arcade' && seq.length > 0) {
        const { pot, answered } = computeStakePot(seq);
        const runComplete = seq.length >= Number(grade?.graded_total || 0);
        const legitimateCashOut = cashedOut === true && answered >= CASH_OUT_MIN_ANSWERED;
        return (runComplete || legitimateCashOut)
            ? Math.min(ARCADE_MAX_RUN_PAYOUT, Math.max(0, Math.floor(pot)))
            : 0;
    }
    return Math.max(0, Math.floor(calculateDiamonds(
        mode, Number(grade?.correct) || 0, Number(grade?.graded_total) || 0,
        Number.isFinite(timeRemainingSec) ? timeRemainingSec : 0) || 0));
}

function nextChicagoDate(chicagoDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(chicagoDate || ''))) return null;
    const [year, month, day] = chicagoDate.split('-').map(Number);
    const next = new Date(Date.UTC(year, month - 1, day + 1, 12));
    if (Number.isNaN(next.getTime())) return null;
    return [next.getUTCFullYear(), String(next.getUTCMonth() + 1).padStart(2, '0'),
        String(next.getUTCDate()).padStart(2, '0')].join('-');
}

/**
 * Diamonds already banked on the session's immutable Chicago play day from
 * server-graded sessions. getDailyDiamondsEarned() reads trivia_scores; this
 * reads the sessions themselves, and the caller takes the LARGER so the cap
 * holds whichever ledger a mode writes. Fails closed (Infinity = cap reached).
 */
export async function sessionDiamondsForDay(sb, userId, mode, chicagoDate) {
    try {
        const nextDate = nextChicagoDate(chicagoDate);
        if (!nextDate) return Number.POSITIVE_INFINITY;
        const { data, error } = await sb
            .from('trivia_sessions')
            .select('diamonds_awarded')
            .eq('user_id', userId)
            .eq('mode', mode)
            .eq('status', 'submitted')
            .gte('created_at', getTodayStartCST(chicagoDate))
            .lt('created_at', getTodayStartCST(nextDate))
            .limit(1000);
        if (error) {
            console.warn('[trivia solo settlement] cap query failed, treating the day as full:', error.message || error);
            return Number.POSITIVE_INFINITY;
        }
        return (data || []).reduce((sum, r) => sum + (r.diamonds_awarded || 0), 0);
    } catch (e) {
        console.warn('[trivia solo settlement] cap query threw, treating the day as full:', e?.message || e);
        return Number.POSITIVE_INFINITY;
    }
}

/** The reward for a graded run, clamped to the mode's cap on the run's play day. */
export async function soloRunRewardDiamonds(sb, { userId, mode, grade, timeRemainingSec = 0, cashedOut = false, playDate }) {
    const raw = soloRunRawDiamonds({ mode, grade, timeRemainingSec, cashedOut });
    const cap = DAILY_DIAMOND_CAPS[mode];
    // No configured cap (pvp/tournaments pay through their own engines): pay nothing here.
    if (!Number.isFinite(cap)) return 0;
    const [fromScores, fromSessions] = await Promise.all([
        getDailyDiamondsEarned(sb, userId, mode, playDate),
        sessionDiamondsForDay(sb, userId, mode, playDate),
    ]);
    return Math.max(0, Math.floor(clampToCap(Math.max(fromScores || 0, fromSessions || 0), raw, cap)));
}

/** The Chicago play day of a session, from its immutable created_at. */
export function soloRunPlayDate(session) {
    const createdMs = session?.created_at ? new Date(session.created_at).getTime() : NaN;
    if (!Number.isFinite(createdMs)) return null;
    const day = getTodayCST(new Date(createdMs));
    return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

/**
 * Grade, price and settle one solo run. `atDeadline` settles it as of its
 * deadline through the sweep's RPC (no clock left, no cash-out); otherwise it
 * is the player's own submit. Retries once when the database reports the grade
 * moved between the read and the lock. Returns { settled, playDate } or { error, refusal }.
 */
export async function settleSoloRun(sb, session, {
    requestId: requestedId, cashedOut = false, atDeadline = false, nowMs = Date.now(),
} = {}) {
    if (!isSoloEngineV3Session(session)) return { error: 'not_solo_engine_v3' };
    const requestId = requestedId || session.id;
    const playDate = soloRunPlayDate(session);
    if (!playDate) return { error: 'invalid_session_time' };
    const createdMs = new Date(session.created_at).getTime();
    const timeRemainingSec = atDeadline
        ? 0
        : soloRunTimeRemainingSec(session.mode, nowMs - createdMs);
    let settled = null;
    for (let attempt = 0; attempt < 2; attempt++) {
        const { data: grade, error: gradeErr } = await sb.rpc('trivia_session_grade_v3', { p_session_id: session.id });
        if (gradeErr || !grade || grade.success !== true) return { error: 'grading_failed' };
        const diamonds = session.status === 'open'
            ? await soloRunRewardDiamonds(sb, {
                userId: session.user_id, mode: session.mode, grade, timeRemainingSec,
                cashedOut: atDeadline ? false : cashedOut === true, playDate,
            })
            : 0;
        const { data, error } = atDeadline
            ? await sb.rpc('trivia_session_settle_solo_at_deadline_v1', {
                p_session_id: session.id, p_diamonds: diamonds,
                p_grade_basis: grade, p_request_id: requestId,
            })
            : await sb.rpc('trivia_session_settle_solo_v5', {
                p_session_id: session.id, p_user_id: session.user_id, p_diamonds: diamonds,
                p_grade_basis: grade, p_request_id: requestId,
            });
        if (error) return { error: 'award_failed' };
        settled = data;
        if (data?.error !== 'grade_changed') break;
    }
    if (!settled || settled.success !== true) return { error: settled?.error || 'award_failed', refusal: settled || null };
    return { settled, playDate };
}

/**
 * The hourly sweep's settlement step: every solo run whose deadline has passed
 * with recorded answers is settled on them, before the stale-session sweep
 * runs. Never throws; one run's failure never stops the next.
 */
export async function settleOverdueSoloRuns(sb, { limit = 50, nowMs = Date.now() } = {}) {
    const out = { due: 0, settled: 0, diamonds: 0, dailyBonus: 0, expired: 0, failed: 0, errors: [], error: null };
    try {
        const { data, error } = await sb.rpc('trivia_solo_runs_due_at_deadline_v1', { p_limit: limit });
        if (error) throw new Error(String(error.message || 'due_runs_failed'));
        const due = Array.isArray(data) ? data : [];
        out.due = due.length;
        for (const session of due) {
            try {
                const result = await settleSoloRun(sb, session, {
                    requestId: session.id, atDeadline: true, nowMs,
                });
                if (result.settled) {
                    out.settled += 1;
                    out.diamonds += Number(result.settled.diamonds_awarded) || 0;
                    out.dailyBonus += Number(result.settled.daily_bonus_awarded) || 0;
                } else if (result.refusal?.expired === true) {
                    out.expired += 1;
                } else {
                    out.failed += 1;
                    if (out.errors.length < 10) out.errors.push(`${session.id}:${result.error}`);
                }
            } catch (e) {
                out.failed += 1;
                if (out.errors.length < 10) out.errors.push(`${session.id}:${String(e?.message || e).slice(0, 80)}`);
            }
        }
    } catch (e) {
        out.error = String(e?.message || e).slice(0, 200);
        console.warn('[trivia solo settlement] overdue settlement failed:', out.error);
    }
    return out;
}
