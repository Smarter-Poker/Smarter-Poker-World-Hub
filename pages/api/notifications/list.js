/**
 * GET /api/notifications/list — Fetch user's social notifications (service role, bypasses RLS)
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { FEED_VISIBLE_TYPE_OR_FILTER } from '../../../src/lib/notificationVisibility.mjs';
import { enrichOperationalResolution } from '../../../src/lib/notifications/operationalResolution.mjs';
import { loadTurnedOffKeys, withTurnedOffFilters } from '../../../src/lib/notifications/turnedOff.mjs';
import { callerSupabase } from '../../../src/lib/server/callerSupabase';

// NOTE: Removed edge runtime — this handler uses Node.js Pages Router API (req.query/res.status/etc)
// and cannot run on Vercel Edge Runtime. Keep as Node.js runtime.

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

      // Auth: local ES256 verification against the project's cached JWKS
      // first (no network call), then the SDK/GoTrue fallback. There is no
      // SUPABASE_JWT_SECRET involved — this comment used to say "local HMAC
      // ... if SUPABASE_JWT_SECRET is not configured", which described the
      // pre-2026-09-01 symmetric design. No symmetric key exists on this
      // project. See src/lib/serverAuth.js.
      const supabase = getSupabase();
      const { user: serverUser } = await getServerUserWithFallback(req, supabase);
      if (!serverUser) {
          return res.status(401).json({ success: false, error: 'Auth required' });
      }
      const userId = serverUser.id;
      // User-specific notification list must never serve stale read state.
      res.setHeader('Cache-Control', 'private, no-store');

      try {
          const parsedLimit = Number.parseInt(req.query.limit || '50', 10);
          const limit = Math.min(Math.max(Number.isFinite(parsedLimit) ? parsedLimit : 50, 1), 100);
          // BUG-31 FIX: Validate ?blocked= param against allowlist to prevent PostgREST injection.
          // Previously: blockedTypes were passed unsanitized into .not('type', 'in', '(type1,type2)')
          // A malicious value like "like),user_id.eq.(select..." could leak other users' notifications.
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

          // Fetch notifications through callerSupabase so list matches mark-read/delete RLS.
          // Fold blockedTypes into a null-safe OR filter so rows with type IS NULL are not
          // dropped by SQL `type NOT IN (...)` evaluating to UNKNOWN.
          // A type the player turned off is never listed (data.turned_off rows
          // and older rows of that type), filtered in SQL so the limit is not
          // spent on hidden rows. type IS NULL rows stay visible.
          const turnedOffKeys = await loadTurnedOffKeys(supabase, userId);

          const { data, error } = await withTurnedOffFilters(callerSupabase(req)
              .from('personal_notifications')
              .select('*')
              .eq('user_id', userId), FEED_VISIBLE_TYPE_OR_FILTER, turnedOffKeys, blockedTypes)
              .order('created_at', { ascending: false })
              .limit(limit);

          if (error) {
              console.warn('[Notifications List] Error:', error);
              return res.status(503).json({ success: false, error: 'Notifications Unavailable' });
          }

          const normalized = await enrichOperationalResolution(
              supabase,
              (data || []).map((n) => ({
                  ...n,
                  read: n.read === true || n.is_read === true,
              })),
              userId
          );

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
