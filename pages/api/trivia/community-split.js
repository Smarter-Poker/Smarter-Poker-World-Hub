/**
 * GET /api/trivia/community-split?ids=<uuid1,uuid2,...>
 *
 * Public read-only endpoint returning real aggregate player answer splits for
 * up to 25 trivia question UUIDs. Questions with fewer than 25 real answers
 * are omitted so low-sample noise is never surfaced.
 *
 * Security invariants:
 * - Strictly requires server-side SUPABASE_SERVICE_ROLE_KEY via patched
 *   supabaseServerClient; never falls back to NEXT_PUBLIC_SUPABASE_ANON_KEY.
 * - Returns HTTP 503 when server configuration is missing.
 * - Rejects array query parameters or invalid UUIDs with HTTP 400.
 * - Strips canonical `optionPcts` from public GET responses (returns only
 *   `{ totalAnswers, correctPct }`) so pre-answer requests can never infer
 *   `correct_index` or mismatch shuffled client option orders.
 * - Never leaks user identities, raw answer keys, or individual attempts.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { serviceRoleKeyOrNull, SERVICE_ROLE_KEY_MISSING } from '../../../src/lib/server/serviceRoleKey.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { isValidTriviaUuid } from '../../../src/lib/trivia/socialGrowthHelpers.mjs';

const MAX_QUESTION_IDS = 25;
const MIN_COMMUNITY_ANSWERS = 25;

let cachedServiceClient = null;
function getServiceClient() {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const key = serviceRoleKeyOrNull('api/trivia/community-split');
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

export function parseCommunitySplitIds(rawIds) {
    if (Array.isArray(rawIds) || typeof rawIds !== 'string') {
        return { ok: false, error: 'invalid_question_ids', ids: [] };
    }
    const tokens = rawIds
        .split(',')
        .map((token) => token.trim())
        .filter(Boolean);

    if (tokens.length === 0 || tokens.length > MAX_QUESTION_IDS) {
        return { ok: false, error: 'invalid_question_ids', ids: [] };
    }

    const seen = new Set();
    const ids = [];
    for (const token of tokens) {
        if (!isValidTriviaUuid(token)) {
            return { ok: false, error: 'invalid_question_ids', ids: [] };
        }
        const normalized = token.toLowerCase();
        if (!seen.has(normalized)) {
            seen.add(normalized);
            ids.push(normalized);
        }
    }

    return { ok: true, error: null, ids };
}

export function normalizeCommunitySplitRows(rows) {
    const splits = {};
    if (!Array.isArray(rows)) return splits;

    for (const row of rows) {
        const qid = typeof row?.question_id === 'string' ? row.question_id.trim().toLowerCase() : '';
        if (!isValidTriviaUuid(qid)) continue;
        const totalAnswers = Math.trunc(Number(row?.total_answers) || 0);
        if (totalAnswers < MIN_COMMUNITY_ANSWERS) continue;

        const rawCorrectPct = Number(row?.correct_pct);
        const correctPct = Number.isFinite(rawCorrectPct)
            ? Math.max(0, Math.min(100, Math.round(rawCorrectPct * 10) / 10))
            : 0;

        splits[qid] = {
            totalAnswers,
            correctPct,
        };
    }

    return splits;
}

export default async function handler(req, res) {
    res.setHeader('Allow', 'GET');
    if (req.method !== 'GET') {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(405).json({ ok: false, error: 'method_not_allowed' });
    }
    if (!applyRateLimit(req, res, { ...LIMITS.read, scope: 'trivia-community-split' })) return undefined;

    const parsed = parseCommunitySplitIds(req.query?.ids);
    if (!parsed.ok) {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(400).json({ ok: false, error: parsed.error });
    }

    const client = getServiceClient();
    if (!client) {
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Retry-After', '60');
        return res.status(503).json({
            ok: false,
            error: 'server_configuration_unavailable',
            code: SERVICE_ROLE_KEY_MISSING,
        });
    }

    try {
        let { data, error } = await client.rpc('trivia_question_community_split_v2', {
            p_question_ids: parsed.ids,
        });
        if (error && isMissingRpcError(error)) {
            ({ data, error } = await client.rpc('trivia_question_community_split_v1', {
                p_question_ids: parsed.ids,
            }));
        }

        if (error) {
            try { reportApiError(error, { route: 'trivia/community-split', operation: 'rpc', count: parsed.ids.length }); } catch (_) {}
            res.setHeader('Cache-Control', 'no-store');
            return res.status(500).json({ ok: false, error: 'community_split_lookup_failed' });
        }

        const splits = normalizeCommunitySplitRows(data);
        res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=600');
        return res.status(200).json({ ok: true, splits });
    } catch (error) {
        try { reportApiError(error, { route: 'trivia/community-split', operation: 'handler' }); } catch (_) {}
        if (!res.headersSent) {
            res.setHeader('Cache-Control', 'no-store');
            return res.status(500).json({ ok: false, error: 'community_split_lookup_failed' });
        }
        return undefined;
    }
}
