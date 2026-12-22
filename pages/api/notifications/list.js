/**
 * GET /api/notifications/list — Fetch user's social notifications (caller RLS + enriched parity with feed.js)
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { FEED_VISIBLE_TYPE_OR_FILTER } from '../../../src/lib/notificationVisibility.mjs';
import { enrichOperationalResolution } from '../../../src/lib/notifications/operationalResolution.mjs';
import {
    enforceNotificationTitleCase,
    formatNotificationDisplayText,
} from '../../../src/lib/notifications/operationalCopy.mjs';
import { resolveNotificationRoute } from '../../../src/lib/notificationRoute';
import { loadTurnedOffKeys, withTurnedOffFilters } from '../../../src/lib/notifications/turnedOff.mjs';
import { callerSupabase } from '../../../src/lib/server/callerSupabase';

// NOTE: Removed edge runtime — this handler uses Node.js Pages Router API (req.query/res.status/etc)
// and cannot run on Vercel Edge Runtime. Keep as Node.js runtime.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('notifications/list');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

export default async function handler(req, res) {
  try {
      if (req.method !== 'GET') {
          return res.status(405).json({ error: 'Method not allowed' });
      }

      const supabase = getSupabase();
      const { user: serverUser } = await getServerUserWithFallback(req, supabase);
      if (!serverUser) {
          return res.status(401).json({ success: false, error: 'Auth required' });
      }
      const userId = serverUser.id;
      res.setHeader('Cache-Control', 'private, no-store');

      try {
          let ids = null;
          if (req.query.ids !== undefined) {
              const raw = typeof req.query.ids === 'string' ? req.query.ids.split(',') : [];
              if (!raw.length || raw.length > 30 || raw.some(id => !UUID_RE.test(id))) {
                  return res.status(400).json({ success: false, error: 'Invalid Notification IDs' });
              }
              ids = [...new Set(raw)];
          }
          const parsedLimit = Number.parseInt(req.query.limit || '50', 10);
          const limit = ids?.length || Math.min(Math.max(Number.isFinite(parsedLimit) ? parsedLimit : 50, 1), 100);

          const VALID_NOTIFICATION_TYPES = new Set([
              'like', 'comment', 'mention', 'reply', 'share', 'tag', 'hand_reaction',
              'friend_request', 'friend_accept', 'friend_accepted',
              'new_follow', 'home_group_friend_joined', 'home_group_announcement', 'home_game_new',
              'home_game_update', 'home_game_invite', 'venue_claim_approved', 'venue_claim_rejected',
              'system', 'achievement', 'bonus', 'tournament', 'training', 'trivia', 'live',
              'poker_news', 'poker_hand', 'daily_challenge', 'diamond', 'vip',
          ]);
          const blockedParam = req.query.blocked;
          const blockedTypes = blockedParam
              ? [...new Set(String(blockedParam).split(',').map(t => t.trim()).filter(t => VALID_NOTIFICATION_TYPES.has(t)))]
              : [];

          const turnedOffKeys = await loadTurnedOffKeys(supabase, userId);

          let personalQuery = withTurnedOffFilters(callerSupabase(req)
              .from('personal_notifications')
              .select('*')
              .eq('user_id', userId), FEED_VISIBLE_TYPE_OR_FILTER, turnedOffKeys, blockedTypes);
          if (ids) {
              // in-list: bounded by 30 validated notification UUIDs
              personalQuery = personalQuery.in('id', ids);
          }
          const { data, error } = await personalQuery
              .order('created_at', { ascending: false })
              .limit(limit);

          if (error) {
              console.warn('[Notifications List] Error:', error);
              return res.status(503).json({ success: false, error: 'Notifications Unavailable' });
          }

          const rows = data || [];
          const actorIds = [...new Set(
              rows
                  .map(n => n.actor_id || n.data?.actor_id || n.data?.sender_id || n.data?.friend_id || n.data?.liker_id || n.data?.commenter_id)
                  .filter(id => typeof id === 'string' && UUID_RE.test(id))
          )];
          const profileById = {};
          if (actorIds.length > 0) {
              const { data: profiles } = await supabase
                  .from('profiles')
                  .select('id, username, display_name, avatar_url')
                  // in-list: bounded by limit (at most 100 notification rows)
                  .in('id', actorIds)
                  .limit(actorIds.length);
              (profiles || []).forEach(p => { profileById[p.id] = p; });
          }

          const enrichedRows = rows.map((n) => {
              const actorId = n.actor_id || n.data?.actor_id || n.data?.sender_id || n.data?.friend_id || n.data?.liker_id || n.data?.commenter_id;
              const profile = actorId ? profileById[actorId] : null;
              const formattedTitle = typeof n.title === 'string'
                  ? enforceNotificationTitleCase(formatNotificationDisplayText(n.title, n.type, n.data))
                  : n.title;
              const formattedMessage = typeof n.message === 'string'
                  ? enforceNotificationTitleCase(formatNotificationDisplayText(n.message, n.type, n.data))
                  : n.message;
              const row = {
                  ...n,
                  read: n.read === true || n.is_read === true,
                  title: formattedTitle,
                  message: formattedMessage,
                  actor_avatar_url: profile?.avatar_url || n.actor_avatar_url || null,
                  actor_username: profile?.username || n.actor_username || null,
              };
              return { ...row, link: resolveNotificationRoute(row) };
          });

          const normalized = await enrichOperationalResolution(supabase, enrichedRows, userId);

          return res.status(200).json({
              success: true,
              notifications: normalized,
              count: normalized.length,
          });

      } catch (err) {
          if (sendServiceKeyMissing(res, err)) return;
          console.warn('[Notifications List] Error:', err);
          return res.status(503).json({ success: false, error: 'Notifications Unavailable' });
      }

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
