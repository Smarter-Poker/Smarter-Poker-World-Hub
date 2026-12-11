import { getServerUserWithFallback } from '../../../../src/lib/serverAuth';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { sanitizeSessionStats, validSessionIds } from '../../../../src/lib/poker/sessionStatsBounds.mjs';

// NOTE: Removed edge runtime — this handler uses Node.js Pages Router API (req.query/res.status/etc)
// and cannot run on Vercel Edge Runtime. Keep as Node.js runtime.

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        // Service role only: never an anon-key fallback (2026-12-10, W3-C).
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not configured');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    if (!applyRateLimit(req, res, LIMITS.write)) return;
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return res.status(503).json({ error: 'Service temporarily unavailable' });

    const token = (req.headers.authorization || '').replace('Bearer ', '');
    if (!token) return res.status(401).json({ error: 'Unauthorized' });

    const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
    const user = authData?.user;
    if (authErr || !user) return res.status(401).json({ error: 'Invalid token' });

    const { stats, tableId, clubId } = req.body || {};
    if (!stats || !tableId) return res.status(400).json({ error: 'stats and tableId required' });
    if (!validSessionIds(tableId, clubId)) return res.status(400).json({ error: 'Invalid tableId or clubId' });

    try {
      const { error: err_poker_session_stats_dip45 } = await getSupabase().from('poker_session_stats').upsert({
        user_id: user.id,
        table_id: tableId,
        club_id: clubId || null,
        ...sanitizeSessionStats(stats),
        session_end: new Date().toISOString(),
      }, { onConflict: 'user_id,table_id' });
      if (err_poker_session_stats_dip45) console.warn('[Supabase] Silent mutation failed in poker_session_stats:', err_poker_session_stats_dip45.message);

      return res.status(200).json({ ok: true });
    } catch (err) {
      console.warn('[session-stats] Error:', err);
      return res.status(500).json({ error: 'Failed to save session stats' });
    }

  } catch (err) {
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
