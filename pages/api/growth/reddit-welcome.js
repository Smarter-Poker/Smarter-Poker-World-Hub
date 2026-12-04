/**
 * POST /api/growth/reddit-welcome
 * One play-chip welcome grant for an account whose first touch is Reddit.
 * The database function decides eligibility and refuses a second grant.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { grantRedditWelcome } from '../../../src/lib/growth/growthServer.mjs';

let _supabase = null;
function getSupabase() {
    if (!_supabase) _supabase = createClient();
    return _supabase;
}

export default async function handler(req, res) {
    try {
        res.setHeader('Cache-Control', 'private, no-store');
        if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method not allowed' });
        if (!applyRateLimit(req, res, LIMITS.write)) return undefined;

        const supabase = getSupabase();
        const { user, error: authErr } = await getServerUserWithFallback(req, supabase);
        if (authErr || !user?.id) return res.status(401).json({ ok: false, error: 'Not authenticated' });

        const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
        const outcome = await grantRedditWelcome(supabase, user.id, token);
        if (!outcome.ok) {
            return res.status(outcome.status || 500).json({ ok: false, reason: outcome.reason, error: outcome.error || null });
        }
        return res.status(200).json({ ok: true, ...outcome.result });
    } catch (err) {
        try { reportApiError(err, req); } catch (_e) { console.warn('[growth] reddit welcome:', _e?.message || _e); }
        if (!res.headersSent) return res.status(500).json({ ok: false, error: 'Grant failed' });
        return undefined;
    }
}
