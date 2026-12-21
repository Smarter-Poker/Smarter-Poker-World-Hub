/**
 * Route factory for /api/trivia/pvp/{quote,join,status,heartbeat,resume,cancel,history}.
 *
 * Order of checks: method -> server-only release control (private 503 while
 * TRIVIA_PVP_ENABLED is off) -> rate limit -> authenticated identity from the
 * token/cookie (never from the body) -> ONE service-role RPC -> allowlisted,
 * user-scoped DTO. No route reads a queue row, chooses an opponent, touches a
 * wallet or decides an outcome; the versioned trivia_pvp_* RPCs own all of
 * that. Join v3 binds the submitted rules version to the confirmed quote.
 *
 * Status and heartbeat also align the House Player claim with the stored
 * deadline: when a live searching ticket's horse_eligible_at is at most a few
 * seconds away, the request waits for it and polls once more, so fallback
 * happens at the persisted 15-30 s instant instead of at the next client poll.
 */
import { getServerUserWithFallback } from '../serverAuth';
import { applyRateLimit, LIMITS } from '../apiRateLimit';
import { reportApiError } from '../apiErrorHandler';
import {
    areTriviaPvpHorsesReleased,
    isTriviaPvpReleased,
    rejectUnavailableTriviaPvp,
} from './pvpReleaseControl.mjs';
import {
    pvpSearchAlignDelayMs,
    parsePvpHistoryQuery,
    parseJoinBody,
    parseTicketId,
    pvpErrorStatus,
    toPvpDto,
    toPvpHistoryDto,
    toPvpQuoteDto,
} from './pvpMatchmakingPolicy.mjs';
import { runbackArgs, runbackView } from './pvpRunback.mjs';
import { emitTriviaRealtimeBroadcasts } from './realtimeBroadcast.mjs';

export const PVP_ROUTE_ACTIONS = Object.freeze({
    quote: { methods: ['GET'], limit: { ...LIMITS.read, scope: 'trivia-pvp-quote' } },
    join: { methods: ['POST'], limit: { ...LIMITS.write, scope: 'trivia-pvp-join' } },
    status: { methods: ['GET', 'POST'], limit: { ...LIMITS.read, scope: 'trivia-pvp-status' } },
    heartbeat: { methods: ['POST'], limit: { ...LIMITS.read, scope: 'trivia-pvp-status' } },
    resume: { methods: ['GET', 'POST'], limit: { ...LIMITS.read, scope: 'trivia-pvp-status' } },
    cancel: { methods: ['POST'], limit: { ...LIMITS.write, scope: 'trivia-pvp-cancel' } },
    runback: { methods: ['GET','POST'], limit: { ...LIMITS.write, scope: 'trivia-pvp-runback' } },
    history: { methods: ['GET'], limit: { ...LIMITS.read, scope: 'trivia-pvp-history' } },
});

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function createPvpRoute(action, { serviceClient, env = process.env, sleep = defaultSleep } = {}) {
    const spec = PVP_ROUTE_ACTIONS[action];
    if (!spec || typeof serviceClient !== 'function') {
        throw new Error(`invalid PvP route configuration: ${action}`);
    }
    return async function triviaPvpRoute(req, res) {
        const started = Date.now();
        try {
            if (!spec.methods.includes(req.method)) {
                res.setHeader('Allow', spec.methods.join(', '));
                return res.status(405).json({ success: false, error: 'method_not_allowed' });
            }
            if (!isTriviaPvpReleased(env)) {
                return rejectUnavailableTriviaPvp(res);
            }
            const limit = action === 'runback' && req.method === 'GET'
                ? { ...LIMITS.read, scope: 'trivia-pvp-runback-status' } : spec.limit;
            if (!applyRateLimit(req, res, limit)) return undefined;
            res.setHeader('Cache-Control', 'private, no-store, max-age=0');

            const sb = serviceClient();
            const { user, error: authError } = await getServerUserWithFallback(req, sb);
            if (authError || !user?.id) {
                return res.status(401).json({ success: false, error: 'authentication_required' });
            }
            const input = req.method === 'GET' ? (req.query || {}) : (req.body || {});
            const horsesAllowed = areTriviaPvpHorsesReleased(env);

            let rpc;
            let args;
            if (action === 'runback') {
                const parsed = runbackArgs(req.method, input);
                if (!parsed) return res.status(400).json({success:false,error:'invalid_request'});
                rpc = 'trivia_pvp_runback_v1';
                args = {...parsed, p_user_id:user.id, p_horses_allowed:horsesAllowed};
            } else if (action === 'quote') {
                rpc = 'trivia_pvp_quote_v3';
                args = { p_user_id: user.id };
            } else if (action === 'join') {
                const parsed = parseJoinBody(input);
                if (!parsed.ok) return res.status(400).json({ success: false, error: parsed.error });
                rpc = 'trivia_pvp_join_v3';
                args = {
                    p_user_id: user.id,
                    p_stake: parsed.stake,
                    p_client_nonce: parsed.clientNonce,
                    p_horses_allowed: horsesAllowed,
                    p_expected_rules_version: parsed.rulesVersion,
                };
            } else if (action === 'history') {
                const parsed = parsePvpHistoryQuery(input);
                if (!parsed.ok) return res.status(400).json({ success: false, error: parsed.error });
                rpc = 'trivia_pvp_history_v2';
                args = {
                    p_user_id: user.id, p_limit: parsed.limit, p_offset: parsed.offset,
                    p_search: parsed.q ?? null, p_opponent_key: parsed.opponentKey ?? null,
                };
            } else if (action === 'cancel') {
                const ticketId = parseTicketId(input.ticketId);
                if (ticketId === undefined) return res.status(400).json({ success: false, error: 'invalid_ticket_id' });
                rpc = 'trivia_pvp_cancel_v2';
                args = { p_user_id: user.id, p_ticket_id: ticketId };
            } else {
                const ticketId = action === 'resume' ? null : parseTicketId(input.ticketId);
                if (ticketId === undefined || (action === 'heartbeat' && !ticketId)) {
                    return res.status(400).json({ success: false, error: 'invalid_ticket_id' });
                }
                rpc = 'trivia_pvp_status_v2';
                args = { p_user_id: user.id, p_ticket_id: ticketId, p_horses_allowed: horsesAllowed };
            }

            const rpcStarted = Date.now();
            const { data, error: rpcError } = await sb.rpc(rpc, args);
            const rpcMs = Date.now() - rpcStarted;
            if (rpcError) {
                console.warn('[trivia pvp] rpc failed:', action, rpcError.message || rpcError);
                return res.status(500).json({ success: false, error: 'pvp_unavailable' });
            }
            if (!data || data.success !== true) {
                const code = typeof data?.error === 'string' ? data.error : 'pvp_unavailable';
                return res.status(pvpErrorStatus(code)).json({ success: false, error: code });
            }
            if (action === 'runback') {
                return res.status(200).json({ success:true, runback:runbackView(data.runback) });
            }
            // The server log keeps the operator's match kind; the client DTO never carries it.
            let operatorMatchKind = typeof data.match?.kind === 'string' ? data.match.kind : undefined;
            let dto = action === 'quote'
                ? toPvpQuoteDto(data)
                : action === 'history'
                    ? toPvpHistoryDto(data)
                    : toPvpDto(data);
            if (rpc === 'trivia_pvp_status_v2') {
                const delay = pvpSearchAlignDelayMs(data, { horsesAllowed });
                if (delay > 0) {
                    await sleep(delay);
                    const again = await sb.rpc(rpc, args);
                    if (!again.error && again.data?.success === true) {
                        dto = toPvpDto(again.data);
                        operatorMatchKind = typeof again.data.match?.kind === 'string' ? again.data.match.kind : undefined;
                    }
                }
            }
            if (dto?.state === 'result' && dto?.match?.id) {
                try {
                    const { data: eloData, error: eloErr } = await sb.rpc('trivia_pvp_update_rating_v1', {
                        p_match_id: dto.match.id,
                    });
                    if (eloErr) {
                        console.warn('[trivia pvp] elo update rpc error:', dto.match.id, eloErr.message || eloErr);
                    } else if (eloData && eloData.success === false && eloData.skipped !== true) {
                        console.warn('[trivia pvp] elo update rejected:', dto.match.id, eloData.error || 'unknown');
                    }
                } catch (eloError) {
                    console.warn('[trivia pvp] elo update threw:', dto.match.id, eloError?.message || eloError);
                }
            }
            // Restoring a result listens on the same user channel. Echoing that
            // read recursively restores the same result and races confirmation.
            if (action === 'join' || action === 'cancel'
                || (action !== 'resume' && dto?.state === 'result')) {
                const broadcastEntries = [];
                const entityId = dto?.match?.id || dto?.ticket?.id || user.id;
                const safePayload = {
                    type: 'state_change',
                    entityId,
                    state: dto?.state || action,
                    action,
                    matchId: dto?.match?.id || null,
                };
                if (dto?.match?.id) {
                    broadcastEntries.push({
                        channel: `trivia:pvp:match:${dto.match.id}`,
                        event: dto.state === 'result' ? 'settlement_update' : 'match_update',
                        payload: safePayload,
                    });
                }
                if (dto?.ticket?.id) {
                    broadcastEntries.push({
                        channel: `trivia:pvp:ticket:${dto.ticket.id}`,
                        event: 'ticket_update',
                        payload: safePayload,
                    });
                }
                broadcastEntries.push({
                    channel: `trivia:pvp:user:${user.id}`,
                    event: dto?.state === 'result' ? 'settlement_update' : 'state_update',
                    payload: safePayload,
                });
                await emitTriviaRealtimeBroadcasts(broadcastEntries, { env });
            }
            const totalMs = Date.now() - started;
            res.setHeader('Server-Timing', `rpc;dur=${rpcMs}, total;dur=${totalMs}`);
            console.log(JSON.stringify({
                event: 'trivia_pvp_api', action, state: dto.state,
                join: dto.join || undefined, cancel: dto.cancel || undefined,
                matchKind: operatorMatchKind, ms: totalMs,
            }));
            return res.status(200).json(dto);
        } catch (e) {
            console.warn('[trivia pvp] unexpected:', action, e?.message || e);
            try { reportApiError(e, req); } catch (_reportError) { /* reporting is best effort */ }
            if (!res.headersSent) return res.status(500).json({ success: false, error: 'internal_error' });
            return undefined;
        }
    };
}
