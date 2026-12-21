import { recordJoinInteraction } from '../../../src/lib/notifications/recordJoinInteraction.mjs';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { invalidateFeedCache } from './feed';
import { invalidateUnreadCache } from './unread-count';
import { callerSupabase } from '../../../src/lib/server/callerSupabase';
import { FEED_VISIBLE_TYPE_OR_FILTER } from '../../../src/lib/notificationVisibility.mjs';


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
      const { notificationId, ids, opened } = req.body || {};
      if (opened !== undefined && (opened !== true || ids !== undefined || !notificationId)) {
        return res.status(400).json({ success: false, error: 'Expected One Opened Notification' });
      }

      const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      let updatedCount = 0;

      if (ids && Array.isArray(ids) && ids.length > 0) {
        // BUG-32 FIX: Batch mark specific IDs as read (sent by social-media dropdown).
        const safeIds = ids.filter(id => typeof id === 'string' && uuidRe.test(id)).slice(0, 200);
        if (safeIds.length === 0) {
          return res.status(400).json({ success: false, error: 'Invalid notification IDs' });
        }
        // AUDIT-FIX: capture { data, error } — refuse silent 0-row updates (e.g. RLS mismatch)
        const { data: batchRows, error: batchErr } = await callerSupabase(req)
          .from('notifications')
          .update({ read: true, is_read: true })
          .in('id', safeIds)
          .eq('user_id', user.id)
          .select('id');
        if (batchErr) throw new Error('[mark-read] batch update failed: ' + batchErr.message);
        updatedCount = batchRows?.length ?? 0;
        if (updatedCount === 0) {
          return res.status(404).json({ success: false, updated: 0, error: 'Notifications could not be marked read' });
        }
      } else if (notificationId) {
        if (typeof notificationId !== 'string' || !uuidRe.test(notificationId)) {
          return res.status(400).json({ success: false, error: 'Invalid notification ID' });
        }
        // AUDIT-FIX: capture { data, error } on single-ID update — refuse silent 0-row updates
        const { data: singleRows, error: singleErr } = await callerSupabase(req)
          .from('notifications')
          .update({ read: true, is_read: true })
          .eq('id', notificationId)
          .eq('user_id', user.id)
          .select('id');
        if (singleErr) throw new Error('[mark-read] single update failed: ' + singleErr.message);
        updatedCount = singleRows?.length ?? 0;
        if (updatedCount === 0) {
          return res.status(404).json({ success: false, updated: 0, error: 'Notification could not be marked read' });
        }
        if (opened === true) await recordJoinInteraction(getSupabase(), user.id, singleRows, 'opened');
      } else {
        // AUDIT-FIX: capture { data, error } on mark-all update and verify 0 visible unread remain.
        // Scope mark-all to feed-visible types so hidden messenger/chat rows are not altered.
        const callerDb = callerSupabase(req);
        const { data: allRows, error: allErr } = await callerDb
          .from('notifications')
          .update({ read: true, is_read: true })
          .eq('user_id', user.id)
          .or(FEED_VISIBLE_TYPE_OR_FILTER)
          .or('read.eq.false,read.is.null,is_read.eq.false,is_read.is.null')
          .select('id');
        if (allErr) throw new Error('[mark-read] mark-all update failed: ' + allErr.message);
        updatedCount = allRows?.length ?? 0;

        const { count: remainingUnread, error: verifyErr } = await callerDb
          .from('personal_notifications')
          .select('*', { count: 'exact', head: true })
          .eq('user_id', user.id)
          .or(FEED_VISIBLE_TYPE_OR_FILTER)
          .not('read', 'is', true)
          .not('is_read', 'is', true);
        if (verifyErr) throw new Error('[mark-read] mark-all verify failed: ' + verifyErr.message);
        if ((remainingUnread || 0) > 0) {
          return res.status(500).json({
            success: false,
            updated: updatedCount,
            remainingUnread,
            error: 'Some notifications could not be marked read',
          });
        }
      }

      // Invalidate server-side feed cache so next fetch reflects updated read state
      invalidateFeedCache(user.id);
      invalidateUnreadCache(user.id);

      return res.json({ success: true, updated: updatedCount });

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
