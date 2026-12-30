/**
 * GET / HEAD /api/trivia/leaderboard?mode=...&period=...&limit=100
 *
 * Server-aggregated Trivia solo leaderboard replacing the client-side
 * 20,000-row browser scan in `pages/hub/trivia/leaderboard.js`.
 *
 * Uses the `idx_trivia_scores_mode_created_user` composite index, ranks every
 * player alike, leaves out deleted accounts, names players by screen name,
 * never selects `full_name`, and rechecks eligibility on every request.
 */

import { latestVerifiedUsernames } from '../../../src/lib/trivia/publicLeaderboardNames.mjs';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { serviceRoleKeyOrNull, SERVICE_ROLE_KEY_MISSING } from '../../../src/lib/server/serviceRoleKey.js';
import { getTodayCST } from '../../../src/lib/trivia/getTodayCST';
import { hasAuthCredentialHeader } from '../../../src/lib/trivia/authCookieHelper.mjs';
import {
    fetchPublicProfilesBatched,
    isExcludedLeaderboardProfile,
    sanitizeUsername,
} from '../../../src/lib/trivia/dailyLeaderboardHelper.mjs';
import {
    TRIVIA_PERIOD_FILTERS,
    TRIVIA_SCORE_MODES,
    triviaPeriodStart,
} from '../../../src/lib/trivia/progressAccount.mjs';

const VALID_MODES = new Set(['all', ...TRIVIA_SCORE_MODES.map((m) => m.id)]);
const VALID_PERIODS = new Set(TRIVIA_PERIOD_FILTERS.map((p) => p.id));
const SCORE_FETCH_BOUND = 2000;

let cachedServiceClient = null;
function getServiceClient() {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const key = serviceRoleKeyOrNull('api/trivia/leaderboard');
    if (!url || !key) return null;
    if (!cachedServiceClient) {
        cachedServiceClient = createClient(url, key, {
            auth: { persistSession: false, autoRefreshToken: false },
        });
    }
    return cachedServiceClient;
}

function parseLimit(raw) {
    if (raw === undefined || raw === null || raw === '') return 100;
    const parsed = Number.parseInt(String(raw), 10);
    if (!Number.isFinite(parsed)) return 100;
    return Math.min(100, Math.max(1, parsed));
}

function parseOffset(raw) {
    if (raw === undefined || raw === null || raw === '') return 0;
    const parsed = Number.parseInt(String(raw), 10);
    if (!Number.isFinite(parsed)) return 0;
    return Math.min(5000, Math.max(0, parsed));
}

function isMissingRpcError(err) {
    if (!err) return false;
    const code = String(err.code || '').toUpperCase();
    const msg = String(err.message || err || '');
    return code === '42883'
        || code === 'PGRST202'
        || /Could not find the function|Unexpected rpc|does not exist/i.test(msg);
}

function mapRpcLeaderboardEntry(row, fallbackMode) {
    const username = typeof row?.username === 'string' && row.username.trim()
        ? row.username.trim().slice(0, 48)
        : `Player ${String(row?.userId || '').slice(0, 6)}`;
    return {
        rank: Math.max(1, Math.trunc(Number(row?.rank) || 1)),
        userId: row?.userId || null,
        user_id: row?.userId || null,
        username,
        displayName: username,
        avatarUrl: typeof row?.avatarUrl === 'string' && row.avatarUrl.trim()
            ? row.avatarUrl.trim()
            : null,
        mode: fallbackMode,
        score: Math.max(0, Math.trunc(Number(row?.score) || 0)),
        totalScore: Math.max(0, Math.trunc(Number(row?.totalScore) || 0)),
        bestScore: Math.max(0, Math.trunc(Number(row?.bestScore) || 0)),
        correctCount: Math.max(0, Math.trunc(Number(row?.correctCount) || 0)),
        totalQuestions: Math.max(0, Math.trunc(Number(row?.totalQuestions) || 0)),
        accuracy: row?.accuracy !== null && row?.accuracy !== undefined && Number.isFinite(Number(row.accuracy))
            ? Math.trunc(Number(row.accuracy))
            : null,
        gamesPlayed: Math.max(0, Math.trunc(Number(row?.gamesPlayed) || 0)),
        diamondsEarned: Math.max(0, Math.trunc(Number(row?.diamondsEarned) || 0)),
        timeSpent: Math.max(0, Math.trunc(Number(row?.timeSpent) || 0)),
        isViewer: row?.isViewer === true,
    };
}

function rowAccuracy(row) {
    const total = Math.max(0, Number(row?.total_questions) || 0);
    const correct = Math.max(0, Number(row?.correct_count) || 0);
    return total > 0 ? Math.round((correct / total) * 100) : null;
}

function isBetterLeaderboardRow(candidate, current) {
    if (!current) return true;
    const cScore = Number(candidate?.score) || 0;
    const curScore = Number(current?.score) || 0;
    if (cScore !== curScore) return cScore > curScore;
    const cAcc = rowAccuracy(candidate) ?? -1;
    const curAcc = rowAccuracy(current) ?? -1;
    if (cAcc !== curAcc) return cAcc > curAcc;
    return String(candidate?.play_date || '') > String(current?.play_date || '');
}

async function streakBoard(sb) {
    const { data: streakData, error: streakError } = await sb
        .from('hub_listed_trivia_streaks')
        .select('user_id, current_streak, best_streak')
        .order('current_streak', { ascending: false })
        .order('user_id', { ascending: true })
        .limit(10);
    if (streakError) throw streakError;

    const rows = streakData || [];
    if (rows.length === 0) return [];
    const userIds = rows.map(s => s.user_id);
    const scores = [];
    for (let start = 0; ; start += 1000) {
        const { data, error } = await sb
            .from('hub_listed_trivia_scores')
            .select('user_id, username, correct_count, total_questions, play_date, created_at')
            .eq('mode', 'daily')
            .eq('server_verified', true)
            // in-list: bounded by the ten leading streaks
            .in('user_id', userIds)
            .order('id', { ascending: true })
            .range(start, start + 999);
        if (error) throw error;
        scores.push(...data);
        if (data.length < 1000) break;
    }
    const usernameMap = latestVerifiedUsernames(scores);
    const accuracyMap = {};
    const gamesMap = {};
    scores.forEach(score => {
        if (!accuracyMap[score.user_id]) {
            accuracyMap[score.user_id] = { correct: 0, total: 0 };
            gamesMap[score.user_id] = 0;
        }
        accuracyMap[score.user_id].correct += Number(score.correct_count) || 0;
        accuracyMap[score.user_id].total += Number(score.total_questions) || 0;
        gamesMap[score.user_id] += 1;
    });

    return rows.map(streakRow => {
        const aggregate = accuracyMap[streakRow.user_id];
        return {
            userId: streakRow.user_id,
            username: usernameMap[streakRow.user_id] || 'Player',
            streak: streakRow.current_streak || 0,
            bestStreak: streakRow.best_streak || 0,
            accuracy: aggregate?.total > 0 ? Math.round((aggregate.correct / aggregate.total) * 100) : 0,
            gamesPlayed: gamesMap[streakRow.user_id] || 0,
        };
    });
}

async function timeAttackBoard(sb) {
    const best = new Map();
    for (let start = 0; best.size < 10; start += 100) {
        const { data, error } = await sb.from('hub_listed_trivia_scores')
            .select('correct_count, user_id, username')
            .eq('mode', 'time-attack')
            .eq('server_verified', true)
            .order('correct_count', { ascending: false })
            .order('id', { ascending: true })
            .range(start, start + 99);
        if (error) throw error;
        for (const entry of data) {
            if (entry.user_id && !best.has(entry.user_id)) best.set(entry.user_id, entry);
            if (best.size >= 10) break;
        }
        if (data.length < 100) break;
    }
    return [...best.values()].map((entry, idx) => ({
        rank: idx + 1,
        username: entry.username || 'Anonymous',
        score: entry.correct_count,
    }));
}

export default async function handler(req, res) {
    const reqStartedAt = Date.now();
    res.setHeader('Allow', 'GET, HEAD');
    res.setHeader('Vary', 'Authorization, Cookie');

    if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Cache-Control', 'private, no-store, max-age=0');
        return res.status(405).json({ ok: false, success: false, error: 'method_not_allowed' });
    }

    if (!applyRateLimit(req, res, { ...LIMITS.read, scope: 'trivia-leaderboard' })) {
        return undefined;
    }

    const rawMode = typeof req.query?.mode === 'string' ? req.query.mode.trim().toLowerCase() : 'all';
    const mode = rawMode || 'all';
    if (!VALID_MODES.has(mode)) {
        res.setHeader('Cache-Control', 'private, no-store, max-age=0');
        return res.status(400).json({ ok: false, success: false, error: 'invalid_mode' });
    }

    const rawPeriod = typeof req.query?.period === 'string' ? req.query.period.trim().toLowerCase() : 'all';
    const period = rawPeriod || 'all';
    if (!VALID_PERIODS.has(period)) {
        res.setHeader('Cache-Control', 'private, no-store, max-age=0');
        return res.status(400).json({ ok: false, success: false, error: 'invalid_period' });
    }

    const limit = parseLimit(req.query?.limit);
    const offset = parseOffset(req.query?.offset);

    const sb = getServiceClient();
    if (!sb) {
        res.setHeader('Cache-Control', 'private, no-store, max-age=0');
        res.setHeader('Retry-After', '60');
        return res.status(503).json({
            ok: false,
            success: false,
            error: 'server_configuration_unavailable',
            code: SERVICE_ROLE_KEY_MISSING,
        });
    }

    const hasAuthContext = hasAuthCredentialHeader(req);
    let viewerId = null;

    try {
        if (req.query?.panel === 'time-attack' || req.query?.panel === 'streaks') {
            res.setHeader('Cache-Control', 'private, no-store');
            const entries = req.query.panel === 'time-attack' ? await timeAttackBoard(sb) : await streakBoard(sb);
            if (req.method === 'HEAD') return res.status(200).end();
            return res.status(200).json({ success: true, entries });
        }
        if (hasAuthContext) {
            const { user } = await getServerUserWithFallback(req, sb).catch(() => ({ user: null }));
            if (user?.id) viewerId = user.id;
        }

        const today = getTodayCST();

        if (typeof sb.rpc === 'function') {
            try {
                const { data: rpcData, error: rpcErr } = await sb.rpc('trivia_mode_leaderboard_v1', {
                    p_mode: mode,
                    p_period: period,
                    p_play_date: today,
                    p_limit: limit,
                    p_offset: offset,
                    p_viewer_id: viewerId || null,
                });
                if (!rpcErr && rpcData && typeof rpcData === 'object') {
                    const entries = (Array.isArray(rpcData.entries) ? rpcData.entries : [])
                        .map((row) => mapRpcLeaderboardEntry(row, mode));
                    const totalPlayers = Math.max(0, Math.trunc(Number(rpcData.totalPlayers) || 0));
                    const viewer = rpcData.viewer && typeof rpcData.viewer === 'object'
                        ? {
                            rank: Math.max(1, Math.trunc(Number(rpcData.viewer.rank) || 1)),
                            totalPlayers: Math.max(0, Math.trunc(Number(rpcData.viewer.totalPlayers ?? totalPlayers) || 0)),
                            userId: viewerId,
                            score: Math.max(0, Math.trunc(Number(rpcData.viewer.score) || 0)),
                            totalScore: Math.max(0, Math.trunc(Number(rpcData.viewer.totalScore) || 0)),
                            bestScore: Math.max(0, Math.trunc(Number(rpcData.viewer.bestScore) || 0)),
                            correctCount: Math.max(0, Math.trunc(Number(rpcData.viewer.correctCount) || 0)),
                            gamesPlayed: Math.max(0, Math.trunc(Number(rpcData.viewer.gamesPlayed) || 0)),
                        }
                        : null;

                    if (hasAuthContext || viewerId) {
                        res.setHeader('Cache-Control', 'private, no-store, max-age=0');
                    } else {
                        res.setHeader('Cache-Control', 'public, no-store');
                    }
                    res.setHeader('Server-Timing', `total;dur=${Math.max(0, Date.now() - reqStartedAt)}`);
                    if (req.method === 'HEAD') {
                        return res.status(200).end();
                    }
                    return res.status(200).json({
                        ok: true,
                        success: true,
                        mode,
                        period,
                        limit,
                        offset,
                        totalPlayers,
                        entries,
                        viewer,
                    });
                }
                if (rpcErr && !isMissingRpcError(rpcErr)) {
                    try { reportApiError(rpcErr, { route: 'trivia/leaderboard', mode, period }); } catch (_) {}
                    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
                    return res.status(503).json({ ok: false, success: false, error: 'leaderboard_unavailable' });
                }
            } catch (rpcThrown) {
                if (!isMissingRpcError(rpcThrown)) {
                    throw rpcThrown;
                }
            }
        }

        const periodStartDate = triviaPeriodStart(period, today);

        let query = sb
            .from('hub_listed_trivia_scores')
            .select('id, user_id, username, mode, score, correct_count, total_questions, time_spent, play_date, created_at, server_verified')
            .eq('server_verified', true);

        if (mode !== 'all') {
            query = query.eq('mode', mode);
        }
        if (periodStartDate) {
            query = query.gte('play_date', periodStartDate);
        }

        const { data: scoreRows, error: scoresErr } = await query
            .order('score', { ascending: false })
            .order('created_at', { ascending: false })
            .order('id', { ascending: true })
            .limit(SCORE_FETCH_BOUND);

        if (scoresErr) {
            try { reportApiError(scoresErr, { route: 'trivia/leaderboard', mode, period }); } catch (_) {}
            res.setHeader('Cache-Control', 'private, no-store, max-age=0');
            return res.status(503).json({ ok: false, success: false, error: 'leaderboard_unavailable' });
        }

        const safeRows = Array.isArray(scoreRows) ? scoreRows : [];
        const userIds = safeRows.map((row) => row.user_id).filter(Boolean);
        const { profileMap, error: profErr } = await fetchPublicProfilesBatched(sb, userIds);
        if (profErr) {
            try { reportApiError(profErr, { route: 'trivia/leaderboard', operation: 'profiles', mode, period }); } catch (_) {}
            res.setHeader('Cache-Control', 'private, no-store, max-age=0');
            return res.status(503).json({ ok: false, success: false, error: 'leaderboard_unavailable' });
        }

        const bestByUser = new Map();
        for (const row of safeRows) {
            if (!row?.user_id) continue;
            const profile = profileMap.get(row.user_id) || null;
            if (isExcludedLeaderboardProfile(profile)) continue;
            const current = bestByUser.get(row.user_id);
            if (isBetterLeaderboardRow(row, current)) {
                bestByUser.set(row.user_id, row);
            }
        }

        const sorted = Array.from(bestByUser.values())
            .map((row) => {
                const profile = profileMap.get(row.user_id) || null;
                const username = sanitizeUsername(profile, row.username, row.user_id);
                return {
                    userId: row.user_id,
                    user_id: row.user_id,
                    username,
                    displayName: username,
                    avatarUrl: typeof profile?.avatar_url === 'string' && profile.avatar_url.trim()
                        ? profile.avatar_url.trim()
                        : null,
                    mode: row.mode,
                    score: Math.max(0, Math.trunc(Number(row.score) || 0)),
                    correctCount: Math.max(0, Math.trunc(Number(row.correct_count) || 0)),
                    totalQuestions: Math.max(0, Math.trunc(Number(row.total_questions) || 0)),
                    accuracy: rowAccuracy(row),
                    timeSpent: Math.max(0, Math.trunc(Number(row.time_spent) || 0)),
                    playDate: row.play_date || null,
                    play_date: row.play_date || null,
                };
            })
            .sort((left, right) => (
                (right.score - left.score)
                || ((right.accuracy ?? -1) - (left.accuracy ?? -1))
                || left.username.localeCompare(right.username)
                || left.userId.localeCompare(right.userId)
            ));

        let prevScore = null;
        let sharedRank = 0;
        const ranked = sorted.map((entry, idx) => {
            if (prevScore === null || entry.score !== prevScore) sharedRank = idx + 1;
            prevScore = entry.score;
            return { ...entry, rank: sharedRank };
        });

        const totalPlayers = ranked.length;
        const entries = ranked.slice(offset, offset + limit);
        const viewer = viewerId
            ? (ranked.find((entry) => entry.userId === viewerId) || null)
            : null;

        if (hasAuthContext || viewerId) {
            res.setHeader('Cache-Control', 'private, no-store, max-age=0');
        } else {
            res.setHeader('Cache-Control', 'public, no-store');
        }
        res.setHeader('Server-Timing', `total;dur=${Math.max(0, Date.now() - reqStartedAt)}`);

        if (req.method === 'HEAD') {
            return res.status(200).end();
        }

        return res.status(200).json({
            ok: true,
            success: true,
            mode,
            period,
            limit,
            offset,
            totalPlayers,
            entries,
            viewer,
        });
    } catch (error) {
        try { reportApiError(error, { route: 'trivia/leaderboard', mode, period }); } catch (_) {}
        res.setHeader('Cache-Control', 'private, no-store, max-age=0');
        if (!res.headersSent) {
            return res.status(500).json({ ok: false, success: false, error: 'internal_error' });
        }
        return undefined;
    }
}
