/**
 * GET /api/trivia/pvp/ratings
 *
 * Rate-limited (LIMITS.read) endpoint returning the top Trivia PvP Elo
 * leaderboard (every player, horses included, sanitized display name, Elo,
 * tier, W-L-T) plus the current authenticated viewer's PvP Elo rating when
 * signed in.
 *
 * Horses are players (CLAUDE.md 10.5): they are rated by the same settled
 * matches and rank on the same board. Only an explicit includeHorses=false
 * narrows the view to human accounts; an absent or any other value keeps
 * every player.
 */

import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { getServerUserWithFallback } from '../../../../src/lib/serverAuth';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { serviceRoleKeyOrNull } from '../../../../src/lib/server/serviceRoleKey.js';
import {
    DEFAULT_PVP_ELO,
    DEFAULT_PVP_TIER,
    eloTierForRating,
    sanitizeDisplayName,
} from '../../../../src/lib/trivia/integrityAndElo.mjs';
import {
    isTriviaPvpReleased,
    rejectUnavailableTriviaPvp,
} from '../../../../src/lib/trivia/pvpReleaseControl.mjs';
import { hasAuthCredentialHeader } from '../../../../src/lib/trivia/authCookieHelper.mjs';

let cachedClient = null;
function serviceClient() {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const key = serviceRoleKeyOrNull('api/trivia/pvp/ratings');
    if (!url || !key) return null;
    if (!cachedClient) cachedClient = createClient(url, key, { auth: { persistSession: false } });
    return cachedClient;
}

function includeHorsesFromQuery(raw) {
    return String(raw ?? '').trim().toLowerCase() !== 'false';
}

function parseLimit(raw) {
    const parsed = Number.parseInt(String(raw ?? '50'), 10);
    if (!Number.isFinite(parsed) || parsed < 1) return 50;
    return Math.min(100, parsed);
}

function parseOffset(raw) {
    if (raw === undefined || raw === null || raw === '') return 0;
    const parsed = Number.parseInt(String(raw), 10);
    if (!Number.isFinite(parsed) || parsed < 0) return 0;
    return Math.min(5000, parsed);
}

function isMissingRpcError(err) {
    if (!err) return false;
    const code = String(err.code || '').toUpperCase();
    const msg = String(err.message || err || '');
    return code === '42883'
        || code === 'PGRST202'
        || /Could not find the function|Unexpected rpc|does not exist/i.test(msg);
}

function unratedViewerDto(userId) {
    return {
        rank: null,
        userId,
        elo: DEFAULT_PVP_ELO,
        peakElo: DEFAULT_PVP_ELO,
        tier: DEFAULT_PVP_TIER,
        gamesPlayed: 0,
        wins: 0,
        losses: 0,
        ties: 0,
        updatedAt: null,
        unrated: true,
    };
}

export default async function handler(req, res) {
    const reqStartedAt = Date.now();
    if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        return res.status(405).json({ success: false, error: 'method_not_allowed' });
    }
    if (!isTriviaPvpReleased(process.env)) {
        return rejectUnavailableTriviaPvp(res);
    }
    if (!applyRateLimit(req, res, { ...LIMITS.read, scope: 'trivia-pvp-ratings' })) return;

    const hasAuthContext = hasAuthCredentialHeader(req);
    res.setHeader('Vary', 'Authorization, Cookie');
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');

    const sb = serviceClient();
    if (!sb) {
        return res.status(503).json({ success: false, error: 'server_misconfigured' });
    }

    try {
        const limit = parseLimit(req.query?.limit);
        const offset = parseOffset(req.query?.offset);
        const includeHorses = includeHorsesFromQuery(req.query?.includeHorses);

        let viewerId = null;
        if (hasAuthContext) {
            const { user } = await getServerUserWithFallback(req, sb).catch(() => ({ user: null }));
            if (user?.id) viewerId = user.id;
        }

        let leaderboard = [];
        let totalRated = 0;
        let viewer = null;
        let usedRpc = false;

        // Primary single-query SQL path: trivia_pvp_ratings_leaderboard_v1
        if (typeof sb.rpc === 'function') {
            try {
                const { data: rpcData, error: rpcErr } = await sb.rpc('trivia_pvp_ratings_leaderboard_v1', {
                    p_include_horses: includeHorses,
                    p_limit: limit,
                    p_offset: offset,
                    p_viewer_id: viewerId || null,
                });
                if (!rpcErr && rpcData && typeof rpcData === 'object') {
                    usedRpc = true;
                    leaderboard = (Array.isArray(rpcData.entries) ? rpcData.entries : []).map((row) => {
                        const elo = Number.isInteger(row?.elo) ? row.elo : DEFAULT_PVP_ELO;
                        const displayName = sanitizeDisplayName({ username: row?.username });
                        return {
                            rank: Math.max(1, Math.trunc(Number(row?.rank) || 1)),
                            userId: row?.userId || null,
                            displayName,
                            username: displayName,
                            avatarUrl: typeof row?.avatarUrl === 'string' && row.avatarUrl.trim() ? row.avatarUrl.trim() : null,
                            elo,
                            peakElo: Number.isInteger(row?.peakElo) ? row.peakElo : elo,
                            tier: row?.tier || eloTierForRating(elo),
                            gamesPlayed: Math.max(0, Math.trunc(Number(row?.gamesPlayed) || 0)),
                            wins: Math.max(0, Math.trunc(Number(row?.wins) || 0)),
                            losses: Math.max(0, Math.trunc(Number(row?.losses) || 0)),
                            ties: Math.max(0, Math.trunc(Number(row?.ties) || 0)),
                            isViewer: row?.isViewer === true,
                            updatedAt: null,
                        };
                    });
                    totalRated = Math.max(0, Math.trunc(Number(rpcData.totalRated) || leaderboard.length));
                    if (viewerId) {
                        if (rpcData.viewer && typeof rpcData.viewer === 'object') {
                            const vr = rpcData.viewer;
                            const vElo = Number.isInteger(vr.elo) ? vr.elo : DEFAULT_PVP_ELO;
                            viewer = {
                                rank: Number.isInteger(vr.rank) ? vr.rank : null,
                                totalRated: Math.max(0, Math.trunc(Number(vr.totalRated ?? totalRated) || 0)),
                                userId: viewerId,
                                elo: vElo,
                                peakElo: Number.isInteger(vr.peakElo) ? vr.peakElo : vElo,
                                tier: vr.tier || eloTierForRating(vElo),
                                gamesPlayed: Math.max(0, Math.trunc(Number(vr.gamesPlayed) || 0)),
                                wins: Math.max(0, Math.trunc(Number(vr.wins) || 0)),
                                losses: Math.max(0, Math.trunc(Number(vr.losses) || 0)),
                                ties: Math.max(0, Math.trunc(Number(vr.ties) || 0)),
                                updatedAt: null,
                                unrated: vr.unrated === true,
                            };
                        } else {
                            viewer = unratedViewerDto(viewerId);
                        }
                    }
                } else if (rpcErr && !isMissingRpcError(rpcErr)) {
                    console.warn('[trivia/pvp/ratings] ratings rpc failed:', rpcErr.code || rpcErr.message);
                    return res.status(503).json({ success: false, error: 'ratings_unavailable' });
                }
            } catch (rpcThrown) {
                if (!isMissingRpcError(rpcThrown)) {
                    throw rpcThrown;
                }
            }
        }

        // Fallback for unit test mocks lacking trivia_pvp_ratings_leaderboard_v1.
        if (!usedRpc) {
            const fetchLimit = Math.min(500, offset + limit + 50);
            const { data: ratingRows, error: ratingsErr } = await sb
                .from('trivia_pvp_ratings')
                .select('user_id, elo, peak_elo, games_played, wins, losses, ties, tier, updated_at')
                .order('elo', { ascending: false })
                .order('games_played', { ascending: false })
                .order('user_id', { ascending: true })
                .limit(fetchLimit);

            if (ratingsErr) {
                console.warn('[trivia/pvp/ratings] ratings read failed:', ratingsErr.code || ratingsErr.message);
                return res.status(503).json({ success: false, error: 'ratings_unavailable' });
            }

            const safeRows = Array.isArray(ratingRows) ? ratingRows : [];
            const userIds = safeRows.map((row) => row.user_id).filter(Boolean);
            const profileMap = new Map();

            if (userIds.length > 0) {
                const chunks = [];
                for (let start = 0; start < userIds.length; start += 50) {
                    chunks.push(userIds.slice(start, start + 50));
                }
                const profileResults = await Promise.all(
                    chunks.map((chunk) => sb
                        .from('profiles')
                        .select('id, display_name, username, is_horse, status')
                        .in('id', chunk)),
                );
                for (const { data: profiles, error: profilesErr } of profileResults) {
                    if (profilesErr) {
                        console.warn('[trivia/pvp/ratings] profiles hydration failed:', profilesErr.code || profilesErr.message);
                        return res.status(503).json({ success: false, error: 'ratings_unavailable' });
                    }
                    for (const profile of Array.isArray(profiles) ? profiles : []) {
                        profileMap.set(profile.id, profile);
                    }
                }
            }

            // Deleted and test accounts never appear on a public board (Dan,
            // 2026-10-25: "REMOVE ALL OF THE DELETED AND TEST ACCOUNT COMPLETLY").
            // A rating row whose profile is missing is treated the same way.
            const filtered = safeRows.filter((row) => {
                const profile = profileMap.get(row.user_id);
                if (!profile) return false;
                if (String(profile.status || '').toLowerCase() === 'deleted') return false;
                if (/^deleted-/i.test(String(profile.username || ''))) return false;
                if (!includeHorses && profile?.is_horse === true) return false;
                return true;
            });

            const rankedAll = [];
            let lastElo = null;
            let lastRank = 0;
            for (let idx = 0; idx < filtered.length; idx += 1) {
                const row = filtered[idx];
                const profile = profileMap.get(row.user_id);
                const elo = Number.isInteger(row.elo) ? row.elo : DEFAULT_PVP_ELO;
                const rank = lastElo === elo ? lastRank : idx + 1;
                lastElo = elo;
                lastRank = rank;
                rankedAll.push({
                    rank,
                    userId: row.user_id,
                    displayName: sanitizeDisplayName(profile),
                    elo,
                    peakElo: Number.isInteger(row.peak_elo) ? row.peak_elo : elo,
                    tier: row.tier || eloTierForRating(elo),
                    gamesPlayed: Math.max(0, Number(row.games_played) || 0),
                    wins: Math.max(0, Number(row.wins) || 0),
                    losses: Math.max(0, Number(row.losses) || 0),
                    ties: Math.max(0, Number(row.ties) || 0),
                    updatedAt: row.updated_at || null,
                });
            }
            leaderboard = rankedAll.slice(offset, offset + limit);
            totalRated = rankedAll.length;

            if (viewerId) {
                const listed = rankedAll.find((entry) => entry.userId === viewerId);
                if (listed) {
                    viewer = { ...listed, unrated: listed.gamesPlayed === 0 };
                } else {
                    const { data: ownRow } = await sb
                        .from('trivia_pvp_ratings')
                        .select('user_id, elo, peak_elo, games_played, wins, losses, ties, tier, updated_at')
                        .eq('user_id', viewerId)
                        .maybeSingle();
                    if (ownRow) {
                        const ownElo = Number.isInteger(ownRow.elo) ? ownRow.elo : DEFAULT_PVP_ELO;
                        const ownGamesPlayed = Math.max(0, Number(ownRow.games_played) || 0);
                        let computedRank = null;
                        if (ownGamesPlayed > 0) {
                            const { data: higherRows, error: rankErr } = await sb
                                .from('trivia_pvp_ratings')
                                .select('user_id')
                                .gt('elo', ownElo)
                                .limit(1000);
                            if (!rankErr && Array.isArray(higherRows)) {
                                const higherIds = higherRows.map((r) => r.user_id).filter(Boolean);
                                if (higherIds.length === 0) {
                                    computedRank = 1;
                                } else {
                                    const missingHigherIds = higherIds.filter((id) => !profileMap.has(id));
                                    let higherChunkFailed = false;
                                    if (missingHigherIds.length > 0) {
                                        const higherChunks = [];
                                        for (let start = 0; start < missingHigherIds.length; start += 50) {
                                            higherChunks.push(missingHigherIds.slice(start, start + 50));
                                        }
                                        const higherProfRes = await Promise.all(
                                            higherChunks.map((chunk) => sb
                                                .from('profiles')
                                                .select('id, display_name, username, is_horse, status')
                                                .in('id', chunk)),
                                        );
                                        for (const resChunk of higherProfRes) {
                                            if (resChunk.error) {
                                                higherChunkFailed = true;
                                                break;
                                            }
                                            if (Array.isArray(resChunk.data)) {
                                                for (const p of resChunk.data) {
                                                    profileMap.set(p.id, p);
                                                }
                                            }
                                        }
                                    }
                                    if (!higherChunkFailed) {
                                        let eligibleAbove = 0;
                                        for (const hid of higherIds) {
                                            const prof = profileMap.get(hid);
                                            if (!prof) continue;
                                            if (String(prof.status || '').toLowerCase() === 'deleted') continue;
                                            if (/^deleted-/i.test(String(prof.username || ''))) continue;
                                            if (!includeHorses && prof.is_horse === true) continue;
                                            eligibleAbove += 1;
                                        }
                                        computedRank = eligibleAbove + 1;
                                    }
                                }
                            }
                        }
                        viewer = {
                            rank: computedRank,
                            userId: viewerId,
                            elo: ownElo,
                            peakElo: Number.isInteger(ownRow.peak_elo) ? ownRow.peak_elo : ownElo,
                            tier: ownRow.tier || eloTierForRating(ownElo),
                            gamesPlayed: ownGamesPlayed,
                            wins: Math.max(0, Number(ownRow.wins) || 0),
                            losses: Math.max(0, Number(ownRow.losses) || 0),
                            ties: Math.max(0, Number(ownRow.ties) || 0),
                            updatedAt: ownRow.updated_at || null,
                            unrated: ownGamesPlayed === 0,
                        };
                    } else {
                        viewer = unratedViewerDto(viewerId);
                    }
                }
            }
        }

        const totalDur = Math.max(0, Date.now() - reqStartedAt);
        res.setHeader('Server-Timing', `total;dur=${totalDur}`);
        if (!hasAuthContext && !viewerId) {
            res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');
        }
        return res.status(200).json({
            success: true,
            generatedAt: new Date().toISOString(),
            scope: includeHorses ? 'all' : 'human',
            limit,
            offset,
            totalRated,
            total: leaderboard.length,
            leaderboard,
            viewer,
        });
    } catch (err) {
        console.warn('[trivia/pvp/ratings] unexpected error:', err?.message || err);
        try { reportApiError(err, req); } catch (_) { /* best effort */ }
        if (!res.headersSent) {
            return res.status(500).json({ success: false, error: 'ratings_request_failed' });
        }
        return undefined;
    }
}
