import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
/**
 * MARK ALL READ (owner, 2026-12-05): "message notifications need to disappear
 * after you read them, even if they are invoice notifications. or add a mark
 * as read button." Reads every conversation the Messages badge counts, private
 * invoice threads included, each through its own newest live message, by the
 * same visibility rules the badge uses. Service role, JWT identity only.
 */

import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { listUnreadMessengerConversationIds } from '../../../src/lib/messengerWorkspace.mjs';
import { markConversationsReadToNewest } from '../../../src/lib/messengerIssuerReads.mjs';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY not configured');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

export default async function handler(req, res) {
    try {
        if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' });
        if (!applyRateLimit(req, res, LIMITS.write)) return;
        const token = req.headers.authorization?.replace('Bearer ', '');
        if (!token) return res.status(401).json({ success: false, error: 'Auth required' });
        const { user, error: authErr } = await getServerUserWithFallback(req, getSupabase());
        if (authErr || !user) return res.status(401).json({ success: false, error: 'Invalid token' });

        const ids = await listUnreadMessengerConversationIds(getSupabase(), user.id);
        const { marked, failed } = await markConversationsReadToNewest(getSupabase(), user.id, ids);
        if (failed > 0 && marked === 0) {
            return res.status(503).json({ success: false, error: 'Read Status Could Not Be Saved' });
        }
        return res.json({ success: true, conversations: marked, failed });
    } catch (err) {
        try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
        console.warn('[MARK-ALL-READ]', err?.status || '', err?.message || err);
        if (!res.headersSent) return res.status(err?.status || 500).json({ success: false, error: 'Read Status Could Not Be Saved' });
    }
}
