import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
const { applyCors } = require('../../../src/lib/cors');
import { reportApiError } from '../../../src/lib/apiErrorHandler';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('poker/notifications');
        _supabase = createClient(url, key);
    }
    return _supabase;
}



// page_id is arbitrary caller-chosen text — POST /api/poker/follow accepts any
// string for a valid page_type — and it is interpolated verbatim into the raw
// PostgREST .or() filters below. A page_id containing ')' or ',' (e.g.
// `1),or(id.gt.0`) reshapes the filter into one that reads every row of
// page_notifications; a benign comma simply 500s the endpoint for that user
// permanently. Only ids matching this charset are queryable.
const SAFE_PAGE_ID = /^[A-Za-z0-9_-]{1,64}$/;
const SAFE_PAGE_TYPE = /^[A-Za-z0-9_]{1,32}$/;

/** Build the PostgREST .or() filter for a follow set, skipping unsafe rows. */
function buildFollowFilter(follows) {
    const safe = (follows || []).filter(
        (f) => SAFE_PAGE_TYPE.test(String(f.page_type || '')) && SAFE_PAGE_ID.test(String(f.page_id || ''))
    );
    if (safe.length === 0) return null;
    return safe.map((f) => `and(page_type.eq.${f.page_type},page_id.eq.${f.page_id})`).join(',');
}

/**
 * Can this user publish official notifications for a page?
 * Venue permissions come exclusively from the participant access RPC, which
 * reconciles explicit manager denials and revoked grants with historical claims.
 * Other page families retain their existing admin/approved-claim policy.
 */
async function canPublishForPage(req, userId, pageType, pageId) {
    if (!userId || !pageType || !pageId) return false;

    if (pageType === 'venue') {
        const venueId = Number(pageId);
        if (!/^[1-9]\d*$/.test(String(pageId)) || !Number.isSafeInteger(venueId)) return false;
        const authorization = req.headers?.authorization;
        const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
        if (!anonKey || typeof authorization !== 'string' || !/^Bearer\s+\S+$/i.test(authorization)) {
            throw new Error('Venue participant authorization unavailable');
        }
        // Identity was verified by the handler. Never substitute a service key
        // for the participant RPC: its auth.uid() must be the original caller.
        const participant = createClient(undefined, anonKey, {
            auth: { persistSession: false, autoRefreshToken: false },
            global: { headers: { Authorization: authorization } },
        });
        const { data: access, error } = await participant.rpc('pnm_venue_contribution_access', { p_venue_id: venueId });
        if (error || !access) throw error || new Error('Venue permissions unavailable');
        return access.permissions?.can_post_updates === true;
    }

    try {
        const { data: profile } = await getSupabase()
            .from('profiles')
            .select('role')
            .eq('id', userId)
            .maybeSingle();
        if (profile && (profile.role === 'admin' || profile.role === 'superadmin')) return true;
    } catch (_err) { /* continue to claim checks */ }

    try {
        const { data: claim } = await getSupabase()
            .from('page_claims')
            .select('id')
            .eq('page_type', pageType)
            .eq('page_id', String(pageId))
            .eq('user_id', userId)
            .eq('status', 'approved')
            .limit(1)
            .maybeSingle();
        if (claim) return true;
    } catch (_err) { /* continue to manager check */ }

    return false;
}

export default async function handler(req, res) {
    if (!applyCors(req, res, { methods: 'GET, POST, PUT, DELETE, OPTIONS', headers: 'Content-Type, x-user-id, Authorization' })) return;
    res.setHeader('Cache-Control', 'private, no-store');
try {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      if (!applyRateLimit(req, res, LIMITS.write)) return;
    } else if (req.method === 'GET') {
      if (!applyRateLimit(req, res, LIMITS.read)) return;
    }

    // ── HARDENED Auth: local HMAC verify first, GoTrue network fallback if JWT secret missing ──
    const supabase = getSupabase();
    const { user: localUser } = await getServerUserWithFallback(req, supabase);
    if (!localUser) return res.status(401).json({ success: false, error: 'Auth required' });
    const authenticatedUserId = localUser.id;

    try {
      if (req.method === 'POST') {
        const { page_type, page_id, title, message, notification_type } = req.body;

        if (!page_type || !page_id || !title || !message || !notification_type) {
          return res.status(400).json({
            success: false,
            error: 'Missing required fields: page_type, page_id, title, message, notification_type',
          });
        }

        const validTypes = ['new_event', 'schedule_change', 'promotion', 'result'];
        if (!validTypes.includes(notification_type)) {
          return res.status(400).json({
            success: false,
            error: `Invalid notification_type. Must be one of: ${validTypes.join(', ')}`,
          });
        }

        // SECURITY: notifications are pushed to every follower of the page, so only
        // page owners/managers (or admins) may publish them.
        const allowed = await canPublishForPage(req, authenticatedUserId, page_type, page_id);
        if (!allowed) {
          return res.status(403).json({
            success: false,
            error: 'Unauthorized: you must own or manage this page to publish notifications',
          });
        }

        const { data, error } = await getSupabase()
          .from('page_notifications')
          .insert({
            page_type,
            page_id,
            title,
            message,
            notification_type,
            created_at: new Date().toISOString(),
          })
          .select()
          .maybeSingle();

        if (error) {
          console.warn('Error creating notification:', error);
          return res.status(500).json({ success: false, error: 'Internal server error' });
        }

        return res.status(201).json({ success: true, notification: data });
      }

      if (req.method === 'GET') {
        const { unread, limit = '20', offset = '0' } = req.query;
        const user_id = authenticatedUserId; // Use JWT identity, not query param

        // `.range(NaN, NaN)` 500s, `limit=0` produces an inverted range, and
        // `limit=100000` used to be honoured. Clamp both.
        const parsedLimit = parseInt(limit, 10);
        const parsedOffset = parseInt(offset, 10);
        const limitNum = Math.min(Math.max(Number.isFinite(parsedLimit) ? parsedLimit : 20, 1), 100);
        const offsetNum = Math.max(Number.isFinite(parsedOffset) ? parsedOffset : 0, 0);

        // Get pages the user follows
        const { data: follows, error: followError } = await getSupabase()
          .from('page_followers')
          .select('page_type, page_id')
          .eq('user_id', user_id)
          .limit(100);

        if (followError) {
          console.warn('Error fetching follows:', followError);
          return res.status(500).json({ success: false, error: 'Internal server error' });
        }

        if (!follows || follows.length === 0) {
          return res.status(200).json({ success: true, notifications: [], total: 0 });
        }

        // Build OR filter for all followed pages
        const orConditions = buildFollowFilter(follows);
        if (!orConditions) {
          return res.status(200).json({ success: true, notifications: [], total: 0 });
        }

        const wantUnreadOnly = unread === 'true';

        // Read ids are needed BEFORE pagination when filtering to unread.
        // Filtering after the slice meant a page whose 20 notifications were all
        // read came back empty even though unread ones existed further down —
        // an unread badge built on this read 0.
        let readIdsForFilter = null;
        let readListComplete = true;
        if (wantUnreadOnly) {
          // The read ids travel in the URL as a NOT IN list (~38 bytes each
          // quoted). 1000 made a ~38KB URL that the gateway refuses past ~25KB,
          // so the unread view failed for anyone with ~650+ reads. 300 is
          // ~11KB; past it the truncation safety net below filters instead.
          const READ_ID_CAP = 300;
          const { data: allReads, error: allReadsErr } = await getSupabase()
            .from('notification_reads')
            .select('notification_id')
            .eq('user_id', user_id)
            .limit(READ_ID_CAP);
          if (allReadsErr) {
            console.warn('Error fetching read ids:', allReadsErr);
            return res.status(500).json({ success: false, error: 'Internal server error' });
          }
          readIdsForFilter = (allReads || []).map((r) => r.notification_id).filter(Boolean);
          readListComplete = readIdsForFilter.length < READ_ID_CAP;
        }

        // Get notifications for followed pages
        let notifQuery = getSupabase()
          .from('page_notifications')
          .select('*', { count: 'exact' })
          .or(orConditions);

        if (wantUnreadOnly && readListComplete && readIdsForFilter.length > 0) {
          // ids are UUIDs from our own table — quoted for PostgREST list syntax.
          // in-list: bounded by READ_ID_CAP (300)
          notifQuery = notifQuery.not('id', 'in', `(${readIdsForFilter.map((id) => `"${id}"`).join(',')})`);
        }

        const { data: notifications, error: notifError, count: notifCount } = await notifQuery
          .order('created_at', { ascending: false })
          .range(offsetNum, offsetNum + limitNum - 1);

        if (notifError) {
          console.warn('Error fetching notifications:', notifError);
          return res.status(500).json({ success: false, error: 'Internal server error' });
        }

        if (!notifications || notifications.length === 0) {
          return res.status(200).json({ success: true, notifications: [], total: notifCount || 0 });
        }

        // Get read status for these notifications
        const notificationIds = notifications.map((n) => n.id);

        const { data: reads, error: readError } = await getSupabase()
          .from('notification_reads')
          .select('notification_id')
          .eq('user_id', user_id)
          // in-list: bounded by the page (limitNum, at most 100 ids)
          .in('notification_id', notificationIds)
          .limit(notificationIds.length);

        if (readError) {
          console.warn('Error fetching read status:', readError);
          return res.status(500).json({ success: false, error: 'Internal server error' });
        }

        const readSet = new Set((reads || []).map((r) => r.notification_id));

        // Add is_read flag
        let result = notifications.map((n) => ({
          ...n,
          is_read: readSet.has(n.id),
        }));

        // Safety net for the (rare) case where the read list was truncated and
        // so could not be pushed into the query.
        if (wantUnreadOnly && !readListComplete) {
          result = result.filter((n) => !n.is_read);
        }

        // `total` is now returned on the success path too — it used to appear
        // only on the two empty-state responses.
        return res.status(200).json({ success: true, notifications: result, total: notifCount || result.length });
      }

      if (req.method === 'PUT') {
        const { notification_id, notification_ids, mark_all } = req.body;
        const user_id = authenticatedUserId; // Use JWT identity, not body param

        // Mark all as read
        if (mark_all === true) {
          // Get pages the user follows
          const { data: follows, error: followError } = await getSupabase()
            .from('page_followers')
            .select('page_type, page_id')
            .eq('user_id', user_id)
            .limit(100);

          if (followError) {
            console.warn('Error fetching follows:', followError);
            return res.status(500).json({ success: false, error: followError.message });
          }

          if (!follows || follows.length === 0) {
            return res.status(200).json({ success: true, marked: 0 });
          }

          // Get all notifications for followed pages
          const orConditions = buildFollowFilter(follows);
          if (!orConditions) {
            return res.status(200).json({ success: true, marked: 0 });
          }

          // Paginate with a deterministic secondary order up to 100 batches (10,000 rows)
          // and use idempotent upsert so concurrent clicks/tabs cannot collide on 23505.
          const MAX_BATCHES = 100;
          const BATCH_SIZE = 100;
          let totalMarked = 0;
          for (let page = 0; page < MAX_BATCHES; page += 1) {
            const { data: notifications, error: notifError } = await getSupabase()
              .from('page_notifications')
              .select('id')
              .or(orConditions)
              .order('created_at', { ascending: false })
              .order('id', { ascending: false })
              .range(page * BATCH_SIZE, page * BATCH_SIZE + BATCH_SIZE - 1);

            if (notifError) {
              console.warn('Error fetching notifications:', notifError);
              return res.status(500).json({ success: false, error: notifError.message });
            }

            if (!notifications || notifications.length === 0) break;

            const allNotifIds = notifications.map((n) => n.id);

            const { data: existingReads, error: existingError } = await getSupabase()
              .from('notification_reads')
              .select('notification_id')
              .eq('user_id', user_id)
              // in-list: bounded by the BATCH_SIZE (100) page read above
              .in('notification_id', allNotifIds)
              .limit(BATCH_SIZE);

            if (existingError) {
              console.warn('Error fetching existing reads:', existingError);
              return res.status(500).json({ success: false, error: existingError.message });
            }

            const alreadyRead = new Set((existingReads || []).map((r) => r.notification_id));
            const unreadIds = allNotifIds.filter((id) => !alreadyRead.has(id));

            if (unreadIds.length > 0) {
              const nowIso = new Date().toISOString();
              const inserts = unreadIds.map((notification_id) => ({
                notification_id,
                user_id,
                read_at: nowIso,
              }));

              const { error: insertError } = await getSupabase()
                .from('notification_reads')
                .upsert(inserts, { onConflict: 'notification_id,user_id', ignoreDuplicates: true });

              if (insertError) {
                console.warn('Error marking all read:', insertError);
                return res.status(500).json({ success: false, error: insertError.message });
              }
              totalMarked += unreadIds.length;
            }

            if (notifications.length < BATCH_SIZE) break;
          }

          res.setHeader('Cache-Control', 'private, no-store');
          return res.status(200).json({ success: true, marked: totalMarked });
        }

        // Mark batch of notifications as read (up to 200 per PUT)
        const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (Array.isArray(notification_ids)) {
          const uniqueIds = [...new Set(notification_ids.filter((id) => typeof id === 'string' && uuidRe.test(id)))].slice(0, 200);
          if (uniqueIds.length === 0) {
            return res.status(400).json({ success: false, error: 'At least one valid notification_id is required' });
          }
          const nowIso = new Date().toISOString();
          const inserts = uniqueIds.map((id) => ({
            notification_id: id,
            user_id,
            read_at: nowIso,
          }));
          const { error } = await getSupabase()
            .from('notification_reads')
            .upsert(inserts, { onConflict: 'notification_id,user_id', ignoreDuplicates: true });
          if (error) {
            console.warn('Error marking notifications read in batch:', error);
            return res.status(500).json({ success: false, error: 'Internal server error' });
          }
          res.setHeader('Cache-Control', 'private, no-store');
          return res.status(200).json({ success: true, marked: uniqueIds.length });
        }

        // Mark single notification as read
        if (!notification_id || typeof notification_id !== 'string' || !uuidRe.test(notification_id)) {
          return res.status(400).json({ success: false, error: 'Valid notification_id is required (or set mark_all: true)' });
        }

        const { data, error } = await getSupabase()
          .from('notification_reads')
          .upsert(
            {
              notification_id,
              user_id,
              read_at: new Date().toISOString(),
            },
            { onConflict: 'notification_id,user_id', ignoreDuplicates: true }
          )
          .select()
          .maybeSingle();

        if (error) {
          console.warn('Error marking notification read:', error);
          return res.status(500).json({ success: false, error: 'Internal server error' });
        }

        res.setHeader('Cache-Control', 'private, no-store');
        return res.status(200).json({ success: true, read: data || null });
      }

      return res.status(405).json({ success: false, error: `Method ${req.method} not allowed` });
    } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      console.warn('Notifications API error:', err);
      return res.status(500).json({ success: false, error: 'Internal server error' });
    }

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
