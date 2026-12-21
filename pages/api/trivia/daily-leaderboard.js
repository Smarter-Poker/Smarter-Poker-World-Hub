/**
 * GET / HEAD /api/trivia/daily-leaderboard?date=YYYY-MM-DD
 *
 * Returns the Daily Trivia leaderboard for a CST date (defaults to today CST),
 * ranking every player alike (horses are players, CLAUDE.md 10.5) and leaving
 * out deleted accounts, deduplicating each player to their best verified run.
 *
 * Caching & Privacy invariants:
 * - Anonymous requests (no Authorization header and no Supabase auth cookie)
 *   are edge-cached: `public, s-maxage=20, stale-while-revalidate=60`.
 * - Authenticated requests return `viewer` percentile/rank stats with
 *   `Cache-Control: private, no-store, max-age=0`.
 * - NEVER selects `full_name` on `profiles` and NEVER falls back to anon key.
 */

import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { serviceRoleKeyOrNull, SERVICE_ROLE_KEY_MISSING } from '../../../src/lib/server/serviceRoleKey.js';
import { getTodayCST } from '../../../src/lib/trivia/getTodayCST';
import { hasAuthCredentialHeader } from '../../../src/lib/trivia/authCookieHelper.mjs';
import { loadDailyLeaderboard } from '../../../src/lib/trivia/dailyLeaderboardHelper.mjs';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseLimit(raw) {
    if (raw === undefined || raw === null || raw === '') return 50;
    const parsed = Number.parseInt(String(raw), 10);
    if (!Number.isFinite(parsed)) return 50;
    return Math.min(100, Math.max(1, parsed));
}

function parseOffset(raw) {
    if (raw === undefined || raw === null || raw === '') return 0;
    const parsed = Number.parseInt(String(raw), 10);
    if (!Number.isFinite(parsed)) return 0;
    return Math.min(5000, Math.max(0, parsed));
}

let cachedServiceClient = null;
function getServiceClient() {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const key = serviceRoleKeyOrNull('api/trivia/daily-leaderboard');
    if (!url || !key) return null;
    if (!cachedServiceClient) {
        cachedServiceClient = createClient(url, key, {
            auth: { persistSession: false, autoRefreshToken: false },
        });
    }
    return cachedServiceClient;
}

export default async function handler(req, res) {
    const reqStartedAt = Date.now();
    res.setHeader('Allow', 'GET, HEAD');
    res.setHeader('Vary', 'Authorization, Cookie');

    if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Cache-Control', 'private, no-store, max-age=0');
        return res.status(405).json({ ok: false, success: false, error: 'method_not_allowed' });
    }

    if (!applyRateLimit(req, res, { ...LIMITS.read, scope: 'trivia-daily-leaderboard' })) {
        return undefined;
    }

    const rawDate = typeof req.query?.date === 'string' ? req.query.date.trim() : '';
    if (rawDate) {
        const parsed = DATE_RE.test(rawDate) ? new Date(`${rawDate}T00:00:00Z`) : null;
        if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== rawDate) {
            res.setHeader('Cache-Control', 'private, no-store, max-age=0');
            return res.status(400).json({ ok: false, success: false, error: 'invalid_date_format' });
        }
    }
    const playDate = rawDate || getTodayCST();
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
        if (hasAuthContext) {
            const { user } = await getServerUserWithFallback(req, sb).catch(() => ({ user: null }));
            if (user?.id) viewerId = user.id;
        }

        const result = await loadDailyLeaderboard(sb, playDate, viewerId, limit, offset);
        if (!result.ok) {
            try { reportApiError(result.error, { route: 'trivia/daily-leaderboard', playDate }); } catch (_) {}
            res.setHeader('Cache-Control', 'private, no-store, max-age=0');
            return res.status(503).json({ ok: false, success: false, error: 'daily_leaderboard_unavailable' });
        }

        if (hasAuthContext || viewerId) {
            res.setHeader('Cache-Control', 'private, no-store, max-age=0');
        } else {
            res.setHeader('Cache-Control', 'public, s-maxage=20, stale-while-revalidate=60');
        }
        res.setHeader('Server-Timing', `total;dur=${Math.max(0, Date.now() - reqStartedAt)}`);

        if (req.method === 'HEAD') {
            return res.status(200).end();
        }

        return res.status(200).json({
            ok: true,
            success: true,
            date: playDate,
            limit,
            offset,
            totalFinishers: result.snapshot.totalFinishers,
            medianScore: result.snapshot.medianScore,
            meanAccuracyPct: result.snapshot.meanAccuracyPct,
            entries: result.snapshot.entries,
            viewer: result.snapshot.viewer,
        });
    } catch (error) {
        try { reportApiError(error, { route: 'trivia/daily-leaderboard', playDate }); } catch (_) {}
        res.setHeader('Cache-Control', 'private, no-store, max-age=0');
        if (!res.headersSent) {
            return res.status(500).json({ ok: false, success: false, error: 'internal_error' });
        }
        return undefined;
    }
}
