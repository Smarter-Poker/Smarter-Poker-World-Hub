/**
 * POST /api/live/leave-stream
 * Keepalive endpoint to cleanly remove a viewer from a live stream
 * even when the user forcefully closes the tab.
 */
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { callerSupabase } from '../../../src/lib/server/callerSupabase';
// 2026-12-11 (security lane X3): this table holds the caller's own rows and its
// row policy allows the command below (pg_policies read 2026-12-11), so it is
// queried with the caller's token, not the service role.


const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
);

export default async function handler(req, res) {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    if (!applyRateLimit(req, res, LIMITS.write)) return;

    const { user } = await getServerUserWithFallback(req, supabase);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const { stream_id } = req.body || {};
    if (!stream_id) return res.status(400).json({ error: 'stream_id required' });

    try {
        // "Users can leave streams": auth.uid() = viewer_id.
        const { error: delErr } = await callerSupabase(req).from('live_viewers')
            .delete()
            .eq('stream_id', stream_id)
            .eq('viewer_id', user.id);
        if (delErr) throw new Error(delErr.message);
            
        return res.json({ success: true });
    } catch (err) {
        console.warn('[leave-stream] error:', err.message);
        return res.status(500).json({ error: 'Live Is Temporarily Unavailable. Try Again' });
    }
}
