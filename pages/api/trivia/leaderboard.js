/**
 * GET / HEAD /api/trivia/leaderboard?mode=...&period=...&limit=100
 *
 * Server-aggregated Trivia solo leaderboard replacing the client-side
 * 20,000-row browser scan in `pages/hub/trivia/leaderboard.js`.
 *
 * Uses the `idx_trivia_scores_mode_created_user` composite index, excludes
 * House Players (`profiles.is_horse === true`) and deleted accounts, never
 * selects `full_name`, and edge-caches anonymous requests.
 */

import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { serviceRoleKeyOrNull, SERVICE_ROLE_KEY_MISSING } from '../../../src/lib/server/serviceRoleKey.js';
import { getTodayCST, getTodayStartCST } from '../../../src/lib/trivia/getTodayCST';
import { hasAuthCredentialHeader } from '../../../src/lib/trivia/authCookieHelper.mjs';
import {
    fetchPublicProfilesBatched,
    isExcludedLeaderboardProfile,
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
        if (hasAuthContext) {
            const { user } = await getServerUserWithFallback(req, sb).catch(() => ({ user: null }));
            if (user?.id) viewerId = user.id;
        }

        const today = getTodayCST();
        const periodStartDate = triviaPeriodStart(period, today);
        const periodStartIso = periodStartDate ? getTodayStartCST(periodStartDate) : null;

        let query = sb
            .from('trivia_scores')
            .select('id, user_id, username, mode, score, correct_count, total_questions, time_spent, play_date, created_at, server_verified')
            .eq('server_verified', true);

        if (mode !== 'all') {
            query = query.eq('mode', mode);
        }
        if (periodStartIso) {
            query = query.gte('created_at', periodStartIso);
        }

        const { data: scoreRows, error: scoresErr } = await query
            .order('score', { ascending: false })
            .order('created_at', { ascending: false })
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
                const username = (typeof profile?.username === 'string' && profile.username.trim())
                    ? profile.username.trim().slice(0, 48)
                    : (typeof row.username === 'string' && row.username.trim()
                        ? row.username.trim().slice(0, 48)
                        : `Player ${String(row.user_id).slice(0, 6)}`);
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
        const entries = ranked.slice(0, limit);
        const viewer = viewerId
            ? (ranked.find((entry) => entry.userId === viewerId) || null)
            : null;

        if (hasAuthContext || viewerId) {
            res.setHeader('Cache-Control', 'private, no-store, max-age=0');
        } else {
            res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');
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
