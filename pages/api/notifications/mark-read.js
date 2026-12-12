import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { invalidateFeedCache } from './feed';
import { invalidateUnreadCache } from './unread-count';
import { callerSupabase } from '../../../src/lib/server/callerSupabase';


let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('notifications/mark-read');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

export default async function handler(req, res) {
  try {
    if (!applyRateLimit(req, res, LIMITS.write)) return;
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
    res.setHeader('Cache-Control', 'private, no-store');

    // PERF-FIX: Local HMAC JWT validation — eliminates ~1.5s GoTrue network round-trip
    const { user } = await getServerUserWithFallback(req, getSupabase());
    if (!user) return res.status(401).json({ error: 'Auth required' });


    try {
      const { notificationId, ids } = req.body || {};

      if (ids && Array.isArray(ids) && ids.length > 0) {
        // BUG-32 FIX: Batch mark specific IDs as read (sent by social-media dropdown).
        const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        const safeIds = ids.filter(id => typeof id === 'string' && uuidRe.test(id)).slice(0, 200);
        if (safeIds.length === 0) {
          return res.status(400).json({ success: false, error: 'Invalid notification IDs' });
        }
        // AUDIT-FIX: capture { error } — Supabase SDK never throws on query errors
        const { error: batchErr } = await callerSupabase(req)
          .from('notifications')
          .update({ read: true, is_read: true })
          .in('id', safeIds)
          .eq('user_id', user.id);
        if (batchErr) throw new Error('[mark-read] batch update failed: ' + batchErr.message);
      } else if (notificationId) {
        // AUDIT-FIX: capture { error } on single-ID update
        const { error: singleErr } = await callerSupabase(req)
          .from('notifications')
          .update({ read: true, is_read: true })
          .eq('id', notificationId)
          .eq('user_id', user.id);
        if (singleErr) throw new Error('[mark-read] single update failed: ' + singleErr.message);
      } else {
        // AUDIT-FIX: capture { error } on mark-all update
        const { error: allErr } = await callerSupabase(req)
          .from('notifications')
          .update({ read: true, is_read: true })
          .eq('user_id', user.id)
          .or('read.eq.false,read.is.null,is_read.eq.false,is_read.is.null');
        if (allErr) throw new Error('[mark-read] mark-all update failed: ' + allErr.message);
      }

      // Invalidate server-side feed cache so next fetch reflects updated read state
      invalidateFeedCache(user.id);
      invalidateUnreadCache(user.id);

      return res.json({ success: true });

    } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      console.warn('[mark-read]', err);
      return res.status(500).json({ error: 'Failed to mark notifications' });
    }

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
