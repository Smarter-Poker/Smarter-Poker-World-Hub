/**
 * GET /api/trivia/weekly-quests
 *
 * Returns server-verified Weekly Trivia Quests & Double-Header progress for the
 * authenticated player via `trivia_weekly_quests_summary_v1`.
 *
 * Security invariants:
 * - GET only (HTTP 405 + Allow: GET otherwise).
 * - Authenticated user required via getServerUserWithFallback.
 * - Strict service-role key via serviceRoleKeyOrNull (HTTP 503 if missing; NEVER anon fallback).
 * - `Cache-Control: private, no-store, max-age=0`.
 */

import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { serviceRoleKeyOrNull, SERVICE_ROLE_KEY_MISSING } from '../../../src/lib/server/serviceRoleKey.js';

let cachedServiceClient = null;
function getServiceClient() {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const key = serviceRoleKeyOrNull('api/trivia/weekly-quests');
    if (!url || !key) return null;
    if (!cachedServiceClient) {
        cachedServiceClient = createClient(url, key, {
            auth: { persistSession: false, autoRefreshToken: false },
        });
    }
    return cachedServiceClient;
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Allow', 'GET');

    if (req.method !== 'GET') {
        return res.status(405).json({ ok: false, success: false, error: 'method_not_allowed' });
    }

    if (!applyRateLimit(req, res, { ...LIMITS.read, scope: 'trivia-weekly-quests' })) {
        return undefined;
    }

    const sb = getServiceClient();
    if (!sb) {
        res.setHeader('Retry-After', '60');
        return res.status(503).json({
            ok: false,
            success: false,
            error: 'server_configuration_unavailable',
            code: SERVICE_ROLE_KEY_MISSING,
        });
    }

    let userId = null;
    try {
        const { user, error: authErr } = await getServerUserWithFallback(req, sb);
        if (authErr || !user?.id) {
            return res.status(401).json({ ok: false, success: false, error: 'authentication_required' });
        }
        userId = user.id;

        const { data, error: rpcErr } = await sb.rpc('trivia_weekly_quests_summary_v1', {
            p_user_id: user.id,
            p_week_start: null,
        });

        if (rpcErr) {
            try { reportApiError(rpcErr, { route: 'trivia/weekly-quests', userId }); } catch (_) {}
            return res.status(503).json({ ok: false, success: false, error: 'weekly_quests_unavailable' });
        }

        if (!data || typeof data !== 'object' || data.ok === false) {
            return res.status(400).json({
                ok: false,
                success: false,
                error: data?.error || 'weekly_quests_unavailable',
            });
        }

        return res.status(200).json({
            ok: true,
            success: true,
            ...data,
        });
    } catch (error) {
        try { reportApiError(error, { route: 'trivia/weekly-quests', userId }); } catch (_) {}
        if (!res.headersSent) {
            return res.status(500).json({ ok: false, success: false, error: 'internal_error' });
        }
        return undefined;
    }
}
