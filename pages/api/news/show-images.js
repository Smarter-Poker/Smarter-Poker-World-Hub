/**
 * Show what images are actually stored in the database
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { authorizedAlert } from '../../../src/lib/operationalAlerts.mjs';
import { refuseIfDecoy } from '../../../src/lib/security/decoyCredentials.mjs';

// NOTE: Removed edge runtime — this handler uses Node.js Pages Router API (req.query/res.status/etc)
// and cannot run on Vercel Edge Runtime. Keep as Node.js runtime.

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('news/show-images');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

// Debug/introspection guard: CRON_SECRET bearer, x-admin-key, or non-production.
function isAuthorized(req) {
    const cronSecret = process.env.CRON_SECRET;
    if (authorizedAlert(req, cronSecret)) return true;
    const adminKey = process.env.ADMIN_API_KEY;
    if (authorizedAlert(req, adminKey, 'x-admin-key')) return true;
    return process.env.NODE_ENV !== 'production';
}

export default async function handler(req, res) {
  // A planted decoy credential gets the normal 401 and is recorded (src/lib/security/decoyCredentials.mjs).
  if (await refuseIfDecoy(req, res, '/api/news/show-images')) return;
    if (req.method !== 'GET') {
        return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    // Debug endpoint — hidden in production unless an admin key is presented
    // (matches debug-extraction.js behavior).
    if (!isAuthorized(req)) {
        return res.status(404).json({ error: 'Not found' });
    }
    try {
        const { data: articles } = await getSupabase()
            .from('poker_news')
            .select('id, title, image_url, source_name, source_url')
            .order('published_at', { ascending: false })
            .limit(10);

        const summary = (articles || []).map(a => ({
            title: a.title?.substring(0, 50),
            source: a.source_name,
            image: a.image_url?.substring(0, 80),
            isDefault: a.image_url?.includes('unsplash') || a.image_url?.includes('pexels') || a.image_url?.includes('googleusercontent'),
            sourceUrl: a.source_url?.substring(0, 60)
        }));

        // Never let a shared/CDN cache serve this gated debug payload to an
        // unauthenticated caller (the edge keys on URL only, not credentials).
        res.setHeader('Cache-Control', 'private, no-store');
        return res.status(200).json({ articles: summary });

    } catch (err) {
        if (sendServiceKeyMissing(res, err)) return;
        try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
        console.warn('[news/show-images] Error:', err?.message || err);
        if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
    }
}
