/**
 * GET /api/trivia/pvp/rivalries
 *
 * Aggregate the authenticated viewer's full settled record. If the aggregate
 * RPC is unavailable, return a bounded history sample with explicit coverage.
 */

import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { getServerUserWithFallback } from '../../../../src/lib/serverAuth';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { serviceRoleKeyOrNull } from '../../../../src/lib/server/serviceRoleKey.js';
import { opponentDisplayName } from '../../../../src/lib/trivia/opponentLabel.mjs';
import { isPvpOpponentKey, pvpAvatarUrl, toPvpHistoryDto } from '../../../../src/lib/trivia/pvpMatchmakingPolicy.mjs';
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
    const key = serviceRoleKeyOrNull('api/trivia/pvp/rivalries');
    if (!url || !key) return null;
    if (!cachedClient) cachedClient = createClient(url, key, { auth: { persistSession: false } });
    return cachedClient;
}

function isMissingRpcError(err) {
    if (!err) return false;
    const code = String(err.code || '').toUpperCase();
    const msg = String(err.message || err || '');
    return code === '42883'
        || code === 'PGRST202'
        || /Could not find the function|function .* does not exist/i.test(msg);
}

function mapRpcRivalryCard(row) {
    if (!row || typeof row !== 'object') return null;
    if (!isPvpOpponentKey(row.opponentKey)) return null;
    const rawName = opponentDisplayName(row);
    const played = Math.max(0, Math.trunc(Number(row.matchesPlayed) || 0));
    const wins = Math.max(0, Math.trunc(Number(row.wins) || 0));
    const losses = Math.max(0, Math.trunc(Number(row.losses) || 0));
    const ties = Math.max(0, Math.trunc(Number(row.ties) || 0));
    const rawStake = Number(row.lastStakeAmount);
    const lastStakeAmount = Number.isInteger(rawStake) && rawStake > 0 ? rawStake : null;
    const lastMatchId = typeof row.lastMatchId === 'string' && row.lastMatchId.trim() ? row.lastMatchId.trim() : null;
    return {
        opponentKey: row.opponentKey,
        isHorse: row.isHorse === true,
        opponentName: rawName,
        displayName: rawName,
        avatarUrl: pvpAvatarUrl(row.avatarUrl),
        played,
        matchesPlayed: played,
        wins,
        losses,
        ties,
        netDiamonds: Math.trunc(Number(row.netDiamonds) || 0),
        lastStake: lastStakeAmount,
        lastStakeAmount,
        lastMatchId,
        lastPlayedAt: typeof row.lastPlayedAt === 'string' ? row.lastPlayedAt : null,
    };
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

        // Primary single-query SQL path: trivia_pvp_rivalries_v2
        if (typeof sb.rpc === 'function') {
            try {
                const { data: rpcData, error: rpcErr } = await sb.rpc('trivia_pvp_rivalries_v2', {
                    p_user_id: user.id,
                    p_limit: maxCards,
                });
                if (!rpcErr && rpcData && rpcData.ok === true) {
                    const rivalries = (Array.isArray(rpcData.rivalries) ? rpcData.rivalries : [])
                        .map(mapRpcRivalryCard)
                        .filter(Boolean);
                    const sampleSize = Math.max(0, Math.trunc(Number(rpcData.sampleSize) || 0));
                    res.setHeader('Server-Timing', `total;dur=${Date.now() - startedAt}`);
                    return res.status(200).json({
                        success: true,
                        generatedAt: new Date().toISOString(),
                        matchesScanned: sampleSize,
                        totalMatches: sampleSize,
                        truncated: false,
                        rivalries,
                    });
                }
                if (rpcErr && !isMissingRpcError(rpcErr)) {
                    console.warn('[trivia/pvp/rivalries] rivalries rpc failed:', rpcErr?.message || 'unknown');
                    return res.status(503).json({ success: false, error: 'rivalries_unavailable' });
                }
            } catch (rpcThrown) {
                if (!isMissingRpcError(rpcThrown)) {
                    throw rpcThrown;
                }
            }
        }

        // A missing aggregate RPC can still serve bounded, explicitly partial history.
        // fetch page 0 first, only fetch remaining pages when needed, and deduplicate by
        // settlementReference / matchId so shifting pagination windows never double-count.
        const firstPage = await sb.rpc('trivia_pvp_history_v2', {
            p_user_id: user.id,
            p_limit: PAGE_LIMIT,
            p_offset: 0,
        });
        if (firstPage?.error || !firstPage?.data || firstPage.data.success !== true) {
            console.warn('[trivia/pvp/rivalries] history rpc failed:', firstPage?.error?.message || firstPage?.data?.error || 'unknown');
            return res.status(503).json({ success: false, error: 'rivalries_unavailable' });
        }

        const seenMatchKeys = new Set();
        const allItems = [];
        const addUniqueItems = (items) => {
            for (const item of items) {
                const dedupKey = item?.matchId || item?.settlementReference || null;
                if (dedupKey) {
                    if (seenMatchKeys.has(dedupKey)) continue;
                    seenMatchKeys.add(dedupKey);
                }
                allItems.push(item);
            }
        };

        const firstDto = toPvpHistoryDto(firstPage.data);
        const firstItems = Array.isArray(firstDto.items) ? firstDto.items : [];
        let totalMatches = Math.max(0, Number(firstDto.total) || firstItems.length);
        addUniqueItems(firstItems);

        if (firstItems.length === PAGE_LIMIT && allItems.length < totalMatches) {
            const extraOffsets = [];
            for (let page = 1; page < MAX_PAGES; page += 1) {
                const offset = page * PAGE_LIMIT;
                if (offset >= totalMatches) break;
                extraOffsets.push(offset);
            }
            if (extraOffsets.length > 0) {
                const extraResults = await Promise.all(
                    extraOffsets.map((offset) => sb.rpc('trivia_pvp_history_v2', {
                        p_user_id: user.id,
                        p_limit: PAGE_LIMIT,
                        p_offset: offset,
                    })),
                );
                for (let idx = 0; idx < extraResults.length; idx += 1) {
                    const { data, error: rpcError } = extraResults[idx] || {};
                    if (rpcError || !data || data.success !== true) {
                        console.warn('[trivia/pvp/rivalries] partial history page failed:', idx + 1, rpcError?.message || data?.error || 'unknown');
                        break;
                    }
                    const dto = toPvpHistoryDto(data);
                    const items = Array.isArray(dto.items) ? dto.items : [];
                    totalMatches = Math.max(totalMatches, Number(dto.total) || 0);
                    addUniqueItems(items);
                    if (items.length < PAGE_LIMIT || allItems.length >= totalMatches) {
                        break;
                    }
                }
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
