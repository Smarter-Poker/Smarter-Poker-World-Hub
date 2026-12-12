import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
/* ═══════════════════════════════════════════════════════════════════════════
   TRACK ANALYTICS — Track Live Help usage analytics
   ═══════════════════════════════════════════════════════════════════════════ */

import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('live-help/track-analytics');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

export default async function handler(req, res) {
  try {
    if (['POST','PUT','PATCH','DELETE'].includes(req.method)) {
      if (!applyRateLimit(req, res, LIMITS.write)) return;
    }

      if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
      }

      try {
          // Get auth token
          const authHeader = req.headers.authorization;
          if (!authHeader || !authHeader.startsWith('Bearer ')) {
              return res.status(401).json({ success: false, error: 'Unauthorized' });
          }

          const token = authHeader.substring(7);
          const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
          const user = authData?.user;

          if (authErr || !user) {
              return res.status(401).json({ success: false, error: 'Invalid token' });
          }

          const { event_type, conversation_id, metadata } = req.body;

          if (!event_type) {
              return res.status(400).json({ success: false, error: 'Event type required' });
          }

          // Insert analytics event
          const { error: insertError } = await getSupabase()
              .from('live_help_analytics')
              // 2026-08-15 CHECK 13: real columns are session_id/details
              // (conversation_id/metadata do not exist — insert 42703'd always).
              .insert({
                  user_id: user.id,
                  session_id: conversation_id,
                  event_type,
                  details: metadata || {}
              });

          if (insertError) {
              throw insertError;
          }

          return res.status(200).json({ success: true });

      } catch (error) {
          if (sendServiceKeyMissing(res, error)) return;
          console.warn('[Track Analytics] Error:', error);
          return res.status(500).json({ success: false, error: 'Internal server error' });
      }

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
