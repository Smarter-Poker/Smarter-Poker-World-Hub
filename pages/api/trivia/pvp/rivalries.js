/**
 * GET /api/trivia/pvp/rivalries
 *
 * Authenticated, rate-limited endpoint returning a player's server-aggregated
 * human-only head-to-head PvP rivalry summaries across up to 100 settled
 * matches (5 pages x 20 via the authoritative trivia_pvp_history_v1 RPC).
 *
 * Keeps all sanitization, privacy, and House Player exclusion invariants
 * identical to /api/trivia/pvp/history by routing every page through
 * toPvpHistoryDto and buildPvpRivalryCards.
 */

import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { getServerUserWithFallback } from '../../../../src/lib/serverAuth';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { toPvpHistoryDto } from '../../../../src/lib/trivia/pvpMatchmakingPolicy.mjs';
import {
    isTriviaPvpReleased,
    rejectUnavailableTriviaPvp,
} from '../../../../src/lib/trivia/pvpReleaseControl.mjs';
import { buildPvpRivalryCards } from '../../../../src/lib/trivia/pvpRivalriesModel.mjs';

const PAGE_LIMIT = 20;
const MAX_PAGES = 5;

let cachedClient = null;
function serviceClient() {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    if (!url || !key) return null;
    if (!cachedClient) cachedClient = createClient(url, key, { auth: { persistSession: false } });
    return cachedClient;
}

function parseMaxCards(raw) {
    const parsed = Number.parseInt(String(raw ?? '8'), 10);
    if (!Number.isFinite(parsed) || parsed < 1) return 8;
    return Math.min(12, parsed);
}

export default async function handler(req, res) {
    if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        return res.status(405).json({ success: false, error: 'method_not_allowed' });
    }
    if (!isTriviaPvpReleased(process.env)) {
        return rejectUnavailableTriviaPvp(res);
    }
    if (!applyRateLimit(req, res, { ...LIMITS.read, scope: 'trivia-pvp-rivalries' })) return undefined;

    const startedAt = Date.now();
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');

    const sb = serviceClient();
    if (!sb) {
        return res.status(503).json({ success: false, error: 'server_misconfigured' });
    }

    try {
        const { user, error: authError } = await getServerUserWithFallback(req, sb);
        if (authError || !user?.id) {
            return res.status(401).json({ success: false, error: 'authentication_required' });
        }

        const maxCards = parseMaxCards(req.query?.limit);
        const pageOffsets = Array.from({ length: MAX_PAGES }, (_, page) => page * PAGE_LIMIT);
        const pageResults = await Promise.all(
            pageOffsets.map((offset) => sb.rpc('trivia_pvp_history_v1', {
                p_user_id: user.id,
                p_limit: PAGE_LIMIT,
                p_offset: offset,
            })),
        );

        const allItems = [];
        let totalMatches = 0;
        for (let page = 0; page < pageResults.length; page += 1) {
            const { data, error: rpcError } = pageResults[page];
            if (rpcError || !data || data.success !== true) {
                if (page === 0) {
                    console.warn('[trivia/pvp/rivalries] history rpc failed:', rpcError?.message || data?.error || 'unknown');
                    return res.status(503).json({ success: false, error: 'rivalries_unavailable' });
                }
                console.warn('[trivia/pvp/rivalries] partial history page failed:', page, rpcError?.message || data?.error || 'unknown');
                break;
            }
            const dto = toPvpHistoryDto(data);
            const items = Array.isArray(dto.items) ? dto.items : [];
            totalMatches = Math.max(totalMatches, Number(dto.total) || 0);
            allItems.push(...items);
            if (items.length < PAGE_LIMIT || allItems.length >= totalMatches) {
                break;
            }
        }

        const rivalries = buildPvpRivalryCards(allItems, { maxCards });
        res.setHeader('Server-Timing', `total;dur=${Date.now() - startedAt}`);
        return res.status(200).json({
            success: true,
            generatedAt: new Date().toISOString(),
            matchesScanned: allItems.length,
            totalMatches,
            truncated: totalMatches > allItems.length,
            rivalries,
        });
    } catch (err) {
        console.warn('[trivia/pvp/rivalries] unexpected error:', err?.message || err);
        try { reportApiError(err, req); } catch (_reportErr) { /* best effort */ }
        if (!res.headersSent) {
            return res.status(500).json({ success: false, error: 'rivalries_unavailable' });
        }
        return undefined;
    }
}
