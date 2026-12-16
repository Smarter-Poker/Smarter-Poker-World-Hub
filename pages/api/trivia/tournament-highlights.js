/**
 * GET /api/trivia/tournament-highlights?tournamentId=<uuid>
 *
 * Returns the settled tournament highlight reel via the service-role RPC
 * `public.trivia_tournament_highlights_v1`:
 *   - Toughest Question Of The Night (lowest accuracy % with >= 5 answers)
 *   - Fastest Draw (lowest average tiebreak ms per correct across >= 3 wins)
 *   - Biggest Upset (largest underdog seed gap victory)
 *   - Double-Header player count (humans in both 1 PM Matinee and 8 PM Nightly)
 *
 * Strict server-only service client (never falls back to anon key; returns 503
 * if server credentials are absent).
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { serviceRoleKeyOrNull } from '../../../src/lib/server/serviceRoleKey.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { isValidTriviaUuid } from '../../../src/lib/trivia/socialGrowthHelpers.mjs';

let cachedServiceClient = null;
function getSupabaseServiceClient() {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const key = serviceRoleKeyOrNull('api/trivia/tournament-highlights');
    if (!url || !key) return null;
    if (!cachedServiceClient) {
        cachedServiceClient = createClient(url, key, {
            auth: { persistSession: false, autoRefreshToken: false },
        });
    }
    return cachedServiceClient;
}

function isMissingRpcError(err) {
    if (!err) return false;
    const code = String(err.code || '').toUpperCase();
    const msg = String(err.message || err || '');
    return code === '42883'
        || code === 'PGRST202'
        || /Could not find the function|Unexpected rpc|does not exist/i.test(msg);
}

function sanitizeHighlightName(rawName, participantKind) {
    const clean = typeof rawName === 'string'
        ? rawName.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 48)
        : '';
    if (participantKind === 'horse') {
        if (!clean || /horse|^house player$/i.test(clean)) return 'Player';
        return clean;
    }
    if (clean && !/\bhorse\b/i.test(clean)) return clean;
    return 'Player';
}

function sanitizeFastestDraw(fastestDraw) {
    if (!fastestDraw || typeof fastestDraw !== 'object' || Array.isArray(fastestDraw)) return null;
    return {
        ...fastestDraw,
        displayName: sanitizeHighlightName(fastestDraw.displayName, fastestDraw.participantKind),
    };
}

function sanitizeBiggestUpset(biggestUpset) {
    if (!biggestUpset || typeof biggestUpset !== 'object' || Array.isArray(biggestUpset)) return null;
    const sanitizedWinner = sanitizeHighlightName(
        biggestUpset.winnerName ?? biggestUpset.displayName,
        biggestUpset.winnerKind ?? biggestUpset.participantKind,
    );
    const sanitizedLoser = sanitizeHighlightName(
        biggestUpset.loserName,
        biggestUpset.loserKind,
    );
    return {
        ...biggestUpset,
        winnerName: sanitizedWinner,
        loserName: sanitizedLoser,
        ...(Object.prototype.hasOwnProperty.call(biggestUpset, 'displayName')
            ? { displayName: sanitizeHighlightName(biggestUpset.displayName, biggestUpset.participantKind) }
            : {}),
    };
}

export default async function handler(req, res) {
    const reqStartedAt = Date.now();
    res.setHeader('Allow', 'GET');

    if (req.method !== 'GET') {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(405).json({ success: false, error: 'method_not_allowed' });
    }

    if (!applyRateLimit(req, res, { ...LIMITS.read, scope: 'trivia-tournament-highlights' })) {
        return undefined;
    }

    const rawId = typeof req.query?.tournamentId === 'string'
        ? req.query.tournamentId.trim()
        : (typeof req.query?.tournament_id === 'string' ? req.query.tournament_id.trim() : '');

    if (!isValidTriviaUuid(rawId)) {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(400).json({ success: false, error: 'invalid_tournament_id' });
    }
    const tournamentId = rawId.toLowerCase();

    const client = getSupabaseServiceClient();
    if (!client) {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(503).json({ success: false, error: 'server_configuration_unavailable' });
    }

    try {
        const { data: tournamentRow, error: tournamentErr } = await client
            .from('trivia_tournaments')
            .select('id, lifecycle_state')
            .eq('id', tournamentId)
            .maybeSingle();

        if (tournamentErr) {
            try { reportApiError(tournamentErr, { route: 'trivia/tournament-highlights', operation: 'state_check', tournamentId }); } catch (_) {}
            res.setHeader('Cache-Control', 'private, no-store');
            return res.status(503).json({ success: false, error: 'tournament_highlights_unavailable' });
        }

        if (!tournamentRow) {
            res.setHeader('Cache-Control', 'private, no-store');
            return res.status(404).json({ success: false, error: 'tournament_not_found' });
        }

        if (tournamentRow.lifecycle_state !== 'settled') {
            res.setHeader('Cache-Control', 'private, no-store');
            return res.status(409).json({
                ok: false,
                success: false,
                error: 'tournament_not_settled',
                lifecycleState: tournamentRow.lifecycle_state || null,
            });
        }

        const rpcStartedAt = Date.now();
        let rpcRes;
        try {
            rpcRes = await client.rpc('trivia_tournament_highlights_v2', {
                p_tournament_id: tournamentId,
            });
            if (rpcRes?.error && isMissingRpcError(rpcRes.error)) {
                rpcRes = await client.rpc('trivia_tournament_highlights_v1', {
                    p_tournament_id: tournamentId,
                });
            }
        } catch (err) {
            if (isMissingRpcError(err)) {
                rpcRes = await client.rpc('trivia_tournament_highlights_v1', {
                    p_tournament_id: tournamentId,
                });
            } else {
                throw err;
            }
        }
        const { data, error } = rpcRes || {};
        const rpcDur = Math.max(0, Date.now() - rpcStartedAt);

        if (error) {
            try { reportApiError(error, { route: 'trivia/tournament-highlights', tournamentId }); } catch (_) {}
            res.setHeader('Cache-Control', 'private, no-store');
            return res.status(503).json({ ok: false, success: false, error: 'tournament_highlights_unavailable' });
        }

        if (!data || data.found !== true) {
            res.setHeader('Cache-Control', 'private, no-store');
            return res.status(404).json({ ok: false, success: false, error: 'tournament_not_found' });
        }

        if (data.settled === false || (data.lifecycleState && data.lifecycleState !== 'settled')) {
            res.setHeader('Cache-Control', 'private, no-store');
            return res.status(409).json({
                ok: false,
                success: false,
                error: 'tournament_not_settled',
                lifecycleState: data.lifecycleState || tournamentRow.lifecycle_state || null,
            });
        }

        const totalDur = Math.max(0, Date.now() - reqStartedAt);
        res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
        res.setHeader('Server-Timing', `rpc;dur=${rpcDur}, total;dur=${totalDur}`);

        return res.status(200).json({
            success: true,
            tournamentId: data.tournamentId || tournamentId,
            localDate: data.localDate || null,
            slotKey: data.slotKey === 'matinee' ? 'matinee' : 'nightly',
            lifecycleState: data.lifecycleState || tournamentRow.lifecycle_state,
            toughestQuestion: data.toughestQuestion || null,
            fastestDraw: sanitizeFastestDraw(data.fastestDraw),
            biggestUpset: sanitizeBiggestUpset(data.biggestUpset),
            doubleHeaderCount: Math.max(0, Number(data.doubleHeaderCount) || 0),
        });
    } catch (error) {
        try { reportApiError(error, { route: 'trivia/tournament-highlights', tournamentId }); } catch (_) {}
        res.setHeader('Cache-Control', 'no-store');
        if (!res.headersSent) {
            return res.status(500).json({ success: false, error: 'internal_error' });
        }
        return undefined;
    }
}
