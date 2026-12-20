/**
 * Route factory for /api/trivia/nightly/[action] (Phase 6 nightly tournament).
 *
 * Order of checks: method -> server-only release control (private 503 while
 * TRIVIA_TOURNAMENTS_ENABLED is off) -> rate limit -> identity from the verified
 * token/cookie (never from the body) -> ONE service-role RPC -> answer-free DTO.
 * No route grades, schedules, chooses horses, moves diamonds or decides a match;
 * the trivia_tournament_* database functions own all of that.
 */
import { getServerUserWithFallback } from '../serverAuth';
import { applyRateLimit, LIMITS } from '../apiRateLimit';
import { NIGHTLY_PLAY_LIMIT } from './requestBudget.mjs';
import { reportApiError } from '../apiErrorHandler';
import {
    areTriviaTournamentsReleased,
    rejectUnavailableTriviaTournament,
} from './tournamentReleaseControl.mjs';
import {
    NIGHTLY_ACTIONS,
    buildNightlyRpc,
    findForbiddenKeys,
    isRetryableNightlyError,
    nightlyErrorStatus,
    normalizeNightlyError,
    projectNightlyDto,
} from './nightlyTournamentPolicy.mjs';
import { emitTriviaRealtimeBroadcast } from './realtimeBroadcast.mjs';
import { hasAuthCredentialHeader } from './authCookieHelper.mjs';

/**
 * Records a player's request to open or view their round (2026-12-06), so a
 * no-show the platform caused can be told apart from a player who stayed away
 * (trivia_nightly_noshow_review_v1). Awaited so serverless never drops it;
 * a failure here never changes the player's answer.
 *
 * Every authenticated open/view is recorded, including a request the server
 * refused before or while asking the database (invalid input, a thrown RPC, a
 * refused response): those are exactly the platform-side failures the review
 * must see (2026-12-06 audit; Nov 28 was a request the server could not use).
 */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const OK_VIEW_ATTEMPT_DEDUP_MS = 60_000;
const MAX_OK_VIEW_DEDUP_KEYS = 2048;
const recentOkViewAttempts = new Map();

export async function recordPlayAttempt(sb, action, input, userId, built, outcome) {
    if (action !== 'play' || !userId) return;
    const playAction = typeof input?.action === 'string' ? input.action.trim().toLowerCase() : '';
    if (playAction !== 'open' && playAction !== 'view') return;
    const raw = String(input?.tournamentId ?? input?.tournament_id ?? '').trim();
    const tournamentId = built?.args?.p_tournament_id || (UUID_RE.test(raw) ? raw : null);
    if (!tournamentId) return;
    // Always record every `open` attempt and every failed/refused/thrown `view`
    // attempt. Deduplicate only redundant successful mid-round `view` polls
    // within 60 seconds (scoped per round) so hot polling never multiplies DB
    // writes while still recording presence for no-show review.
    let dedupKey = null;
    if (playAction === 'view' && outcome === 'ok') {
        const now = Date.now();
        dedupKey = `${tournamentId}:${built?._projectedRound ?? 'unknown'}:${userId}`;
        const lastRecordedAt = recentOkViewAttempts.get(dedupKey);
        if (lastRecordedAt !== undefined && now - lastRecordedAt < OK_VIEW_ATTEMPT_DEDUP_MS) {
            return;
        }
    }
    try {
        const { error } = await sb.rpc('trivia_tournament_record_play_attempt_v1', {
            p_tournament_id: tournamentId,
            p_participant_id: userId,
            p_play_action: playAction,
            p_outcome: String(outcome || 'unknown').slice(0, 64),
        });
        if (error) {
            console.warn('[trivia nightly] play attempt not recorded:', error.message || error);
        } else if (dedupKey) {
            if (recentOkViewAttempts.size >= MAX_OK_VIEW_DEDUP_KEYS) {
                const oldestKey = recentOkViewAttempts.keys().next().value;
                if (oldestKey !== undefined) recentOkViewAttempts.delete(oldestKey);
            }
            recentOkViewAttempts.set(dedupKey, Date.now());
        }
    } catch (e) {
        console.warn('[trivia nightly] play attempt not recorded:', e?.message || e);
    }
}

/** Runs one already-gated nightly action. Exported for the legacy entry alias. */
export async function runNightlyAction(action, req, res, sb) {
    const requestStartMs = Date.now();
    const spec = NIGHTLY_ACTIONS[action];
    const hasAuthHeaders = hasAuthCredentialHeader(req);
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    const { user } = await getServerUserWithFallback(req, sb).catch(() => ({ user: null }));
    if (spec.auth === 'required' && !user?.id) {
        return res.status(401).json({ success: false, error: 'authentication_required' });
    }
    const isPublicEdgeCacheable = req.method === 'GET'
        && spec.auth === 'optional'
        && !user?.id
        && !hasAuthHeaders;
    const input = req.method === 'GET' ? (req.query || {}) : (req.body || {});
    const built = buildNightlyRpc(action, input, user?.id || null);
    if (!built.ok) {
        await recordPlayAttempt(sb, action, input, user?.id, built, `refused_${built.error}`);
        return res.status(nightlyErrorStatus(built.error)).json({ success: false, error: built.error });
    }
    const rpcStartMs = Date.now();
    let rpcResult;
    try {
        rpcResult = await sb.rpc(built.rpc, built.args);
    } catch (e) {
        await recordPlayAttempt(sb, action, input, user?.id, built, 'rpc_threw');
        throw e;
    }
    const { data, error } = rpcResult;
    const rpcMs = Math.max(0, Date.now() - rpcStartMs);
    const totalMs = Math.max(rpcMs, Date.now() - requestStartMs);
    res.setHeader('Server-Timing', `rpc;dur=${rpcMs}, total;dur=${totalMs}`);
    if (error) {
        console.warn('[trivia nightly] rpc failed:', action, error.message || error);
        await recordPlayAttempt(sb, action, input, user?.id, built, 'rpc_error');
        return res.status(500).json({ success: false, error: 'internal_error' });
    }
    if (!data || data.success !== true) {
        const code = normalizeNightlyError(data?.error);
        await recordPlayAttempt(sb, action, input, user?.id, built, code);
        const body = { success: false, error: code };
        if (data?.opens_at) body.opensAt = data.opens_at;
        if (data?.registration_opens_at) body.registrationOpensAt = data.registration_opens_at;
        if (isRetryableNightlyError(code)) {
            body.retryable = true;
            res.setHeader('Retry-After', '1');
        }
        return res.status(nightlyErrorStatus(code)).json(body);
    }
    const leaked = findForbiddenKeys(data);
    if (leaked.length > 0) {
        console.error('[trivia nightly] refused to forward forbidden keys:', action, leaked.slice(0, 5));
        await recordPlayAttempt(sb, action, input, user?.id, built, 'forbidden_keys');
        return res.status(500).json({ success: false, error: 'internal_error' });
    }
    const projected = projectNightlyDto(action, data);
    if (built && typeof built === 'object') {
        built._projectedRound = projected?.round ?? null;
    }
    await recordPlayAttempt(sb, action, input, user?.id, built, 'ok');
    if (isPublicEdgeCacheable) {
        res.setHeader('Cache-Control', 'public, s-maxage=3, stale-while-revalidate=10');
        res.setHeader('Vary', 'Authorization, Cookie');
    }
    if (action === 'enter' || action === 'play') {
        const tournamentId = built.args?.p_tournament_id
            || projected?.tournament?.tournamentId
            || projected?.tournament?.id
            || null;
        if (tournamentId) {
            const playAction = typeof input?.playAction === 'string'
                ? input.playAction.trim().toLowerCase()
                : typeof input?.action === 'string'
                    ? input.action.trim().toLowerCase()
                    : '';
            // Only emit realtime broadcasts on actual shared state mutations
            // (new entry, round finish, seat completion, matchup resolution, or
            // tournament settlement). Read-only view/open/question calls and
            // mid-round individual answers never mutate shared bracket state and
            // previously caused a broadcast storm plus unnecessary answer latency.
            const shouldBroadcast = action === 'enter'
                || playAction === 'finish'
                || projected?.seat_finished === true
                || projected?.matchup_resolved === true
                || projected?.tournament?.state === 'settled';
            if (shouldBroadcast) {
                const state = projected?.tournament?.state
                    || (projected?.seat_finished === true ? 'seat_finished' : null)
                    || projected?.session?.status
                    || (action === 'enter' ? 'entered' : playAction || 'play_updated');
                const eventName = state === 'settled'
                    ? 'settlement_update'
                    : action === 'enter'
                        ? 'tournament_update'
                        : (playAction === 'finish' || projected?.seat_finished === true)
                            ? 'round_update'
                            : 'bracket_update';
                await emitTriviaRealtimeBroadcast({
                    channel: `trivia:tournament:${tournamentId}`,
                    event: eventName,
                    payload: {
                        type: 'state_change',
                        entityId: tournamentId,
                        tournamentId,
                        state,
                        action,
                    },
                });
            }
        }
    }
    return res.status(200).json(projected);
}

export function createNightlyTournamentApi({ serviceClient, env = process.env } = {}) {
    if (typeof serviceClient !== 'function') throw new Error('serviceClient is required');
    return async function triviaNightlyRoute(req, res) {
        const action = String(req.query?.action || '');
        const spec = NIGHTLY_ACTIONS[action];
        try {
            if (!spec) return res.status(404).json({ success: false, error: 'not_found' });
            if (!spec.methods.includes(req.method)) {
                res.setHeader('Allow', spec.methods.join(', '));
                return res.status(405).json({ success: false, error: 'method_not_allowed' });
            }
            if (!areTriviaTournamentsReleased(env)) {
                return rejectUnavailableTriviaTournament(res);
            }
            const limit = spec.limit === 'play'
                ? NIGHTLY_PLAY_LIMIT
                : spec.limit === 'write' ? LIMITS.write : LIMITS.read;
            if (!applyRateLimit(req, res, { ...limit, scope: `trivia-nightly-${spec.limit}` })) return undefined;
            return await runNightlyAction(action, req, res, serviceClient());
        } catch (e) {
            console.warn('[trivia nightly] unexpected:', action, e?.message || e);
            try { reportApiError(e, req); } catch (_reportError) { /* best effort */ }
            if (!res.headersSent) return res.status(500).json({ success: false, error: 'internal_error' });
            return undefined;
        }
    };
}
