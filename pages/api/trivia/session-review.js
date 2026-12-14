import { createClient } from '../../../src/lib/supabaseServerClient';
import { serviceRoleKeyOrNull } from '../../../src/lib/server/serviceRoleKey.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { resolveTrainingSpotForCategory } from '../../../src/lib/trivia/socialGrowthHelpers.mjs';
import { REVIEW_LOCKED_UNTIL_ROUND_CLOSES, reviewReleaseDecision } from '../../../src/lib/trivia/reviewReleaseGate.mjs';
import {
    buildPostAnswerCommunitySplit,
    fetchCommunitySplitRowsBatched,
    resolveSessionPermutation,
} from '../../../src/lib/trivia/communitySplitRemap.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let cachedServiceClient = null;
function serviceClient() {
    if (!cachedServiceClient) {
        const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
        const key = serviceRoleKeyOrNull('api/trivia/session-review');
        if (!url || !key) throw new Error('session review server configuration unavailable');
        cachedServiceClient = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    }
    return cachedServiceClient;
}

export default async function handler(req, res) {
    const startedAt = Date.now();
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Allow', 'GET');

    if (req.method !== 'GET') {
        return res.status(405).json({ success: false, error: 'method_not_allowed' });
    }
    if (!applyRateLimit(req, res, LIMITS.read)) return undefined;

    let client;
    try {
        client = serviceClient();
    } catch (error) {
        try { reportApiError(error, { route: 'trivia/session-review', operation: 'service_client' }); } catch (_) {}
        return res.status(503).json({ success: false, error: 'server_configuration_unavailable' });
    }

    let userId = null;
    let sessionId = '';
    try {
        const { user, error: authError } = await getServerUserWithFallback(req, client);
        if (authError || !user?.id) {
            return res.status(401).json({ success: false, error: 'authentication_required' });
        }
        userId = user.id;

        sessionId = typeof req.query?.sessionId === 'string' ? req.query.sessionId.trim() : '';
        if (!UUID_RE.test(sessionId)) {
            return res.status(400).json({ success: false, error: 'invalid_session_id' });
        }

        // Nightly tournament sessions: the answer key stays locked until the
        // round closes for every matchup (see reviewReleaseGate.mjs).
        const { data: seatRows, error: seatError } = await client
            .from('trivia_tournament_seats')
            .select('tournament_id,round_number')
            .eq('session_id', sessionId)
            .limit(1);
        if (seatError) {
            try { reportApiError(seatError, { route: 'trivia/session-review', operation: 'seat_lookup', sessionId }); } catch (_) {}
            return res.status(503).json({ success: false, error: 'session_review_unavailable' });
        }
        const seat = Array.isArray(seatRows) && seatRows.length > 0 ? seatRows[0] : null;
        if (seat) {
            const [{ data: sessionRow, error: sessionError }, { data: tournamentRow, error: tournamentError }] = await Promise.all([
                client.from('trivia_sessions').select('user_id,roster_snapshot_id,roster_round_no').eq('id', sessionId).maybeSingle(),
                client.from('trivia_tournaments').select('lifecycle_state').eq('id', seat.tournament_id).maybeSingle(),
            ]);
            if (sessionError || tournamentError) {
                try { reportApiError(sessionError || tournamentError, { route: 'trivia/session-review', operation: 'release_gate', sessionId }); } catch (_) {}
                return res.status(503).json({ success: false, error: 'session_review_unavailable' });
            }
            if (sessionRow && sessionRow.user_id !== user.id) {
                return res.status(403).json({ success: false, error: 'not_your_session' });
            }
            let closures = [];
            if (sessionRow?.roster_snapshot_id) {
                const { data: closureRows, error: closureError } = await client
                    .from('trivia_roster_scope_closures')
                    .select('snapshot_id,round_no')
                    .eq('snapshot_id', sessionRow.roster_snapshot_id)
                    .in('round_no', [0, Number(sessionRow.roster_round_no) || 0]);
                if (closureError) {
                    try { reportApiError(closureError, { route: 'trivia/session-review', operation: 'scope_closure', sessionId }); } catch (_) {}
                    return res.status(503).json({ success: false, error: 'session_review_unavailable' });
                }
                closures = closureRows || [];
            }
            const decision = reviewReleaseDecision({
                seat,
                tournamentState: tournamentRow?.lifecycle_state || null,
                session: sessionRow,
                closures,
            });
            if (!decision.allowed) {
                return res.status(409).json({ success: false, error: REVIEW_LOCKED_UNTIL_ROUND_CLOSES });
            }
        }

        const rpcStartedAt = Date.now();
        const { data, error } = await client.rpc('trivia_post_settlement_review_v1', {
            p_user_id: user.id,
            p_session_id: sessionId,
        });
        const rpcMs = Date.now() - rpcStartedAt;
        if (error) {
            try { reportApiError(error, { route: 'trivia/session-review', userId: user.id, sessionId }); } catch (_) {}
            return res.status(500).json({ success: false, error: 'session_review_failed' });
        }
        if (!data || data.success !== true) {
            const code = data?.error || 'session_review_failed';
            const status = code === 'review_not_available_before_settlement'
                ? 409
                : code === 'not_your_session'
                    ? 403
                    : code === 'session_not_found'
                        ? 404
                        : 400;
            return res.status(status).json({ success: false, error: code });
        }

        const rawItems = Array.isArray(data.items) ? data.items : [];
        let sessionPermutations = null;
        let splitMap = new Map();
        if (rawItems.length > 0) {
            const qids = rawItems.map((item) => item?.questionId).filter(Boolean);
            const [permRes, fetchedSplits] = await Promise.all([
                Promise.resolve(
                    client
                        .from('trivia_sessions')
                        .select('permutations')
                        .eq('id', sessionId)
                        .maybeSingle(),
                ).catch(() => ({ data: null, error: null })),
                fetchCommunitySplitRowsBatched(client, qids),
            ]);
            sessionPermutations = permRes?.data?.permutations || null;
            splitMap = fetchedSplits;
        }

        const items = rawItems.map((item) => {
            const qid = typeof item?.questionId === 'string' ? item.questionId.trim().toLowerCase() : '';
            const rawSplit = qid ? splitMap.get(qid) : null;
            const permutation = resolveSessionPermutation(sessionPermutations, item?.questionId);
            const optionCount = Array.isArray(item?.options) ? item.options.length : null;
            return {
                ...item,
                trainingSpot: resolveTrainingSpotForCategory(item.category),
                communitySplit: buildPostAnswerCommunitySplit(rawSplit, permutation, {
                    optionCount,
                    includeCanonical: true,
                }),
            };
        });

        res.setHeader('Server-Timing', `rpc;dur=${rpcMs}, total;dur=${Date.now() - startedAt}`);
        return res.status(200).json({
            ...data,
            items,
        });
    } catch (error) {
        try { reportApiError(error, { route: 'trivia/session-review', userId, sessionId }); } catch (_) {}
        if (!res.headersSent) {
            return res.status(500).json({ success: false, error: 'internal_error' });
        }
        return undefined;
    }
}
