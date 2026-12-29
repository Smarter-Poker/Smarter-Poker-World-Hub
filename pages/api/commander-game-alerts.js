/**
 * P5-25 — Opt-In "Game-Start & Mutual-Friend Seated" Push Alerts (With Strict RG Suppression)
 *
 * GET / POST / DELETE /api/commander-game-alerts
 *   (Kept outside `/api/commander/:path*` so Vercel never rewrites requests away from World Hub.)
 *
 * Security & Responsible Gaming Invariants:
 *   - Strictly authenticated via Supabase JWT (`Cache-Control: private, no-store`).
 *   - `mutual_friend_seated` alerts REQUIRE verified accepted mutual friendship in `friendships`
 *     before creation (`403 MUTUAL_FRIENDSHIP_REQUIRED`).
 *   - Enforces strict Responsible Gaming / Self-Exclusion suppression via `commander_self_exclusions`
 *     and `commander_members(membership_status = 'self_excluded')`:
 *     if globally excluded or excluded at the target venue, refuses creation (`403 RG_SUPPRESSED`)
 *     and suppresses delivery on `GET`.
 *   - Friend identity lookups select ONLY public profile fields (`id, display_name, username, avatar_url`).
 */
import { applyRateLimit, LIMITS } from '../../src/lib/apiRateLimit';
import { createClient } from '../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../src/lib/server/serviceRoleKey';
import { reportApiError } from '../../src/lib/apiErrorHandler';
import {
  ALLOWED_ALERT_TYPES,
  ALLOWED_GAME_TYPES,
  evaluateRgSuppression,
  filterAlertsByRgSuppression,
  sanitizeStakes,
} from '../../src/lib/commander/gameAlertsRg.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = requireServiceRoleKey('commander-game-alerts');
    _supabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return _supabase;
}

function extractBearerToken(req) {
  const header = req?.headers?.authorization || req?.headers?.Authorization || '';
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length >= 12 ? token : null;
}

async function loadUserRgState(supabase, userId, venueId = null) {
  const [exclusionsRes, membersRes] = await Promise.all([
    supabase
      .from('commander_self_exclusions')
      .select('id, scope, venue_id, expires_at, lifted_at')
      .eq('player_id', userId)
      .is('lifted_at', null)
      .limit(50),
    supabase
      .from('commander_members')
      .select('venue_id, membership_status')
      .eq('user_id', userId)
      .in('membership_status', ['self_excluded', 'banned', 'suspended'])
      .limit(50),
  ]);

  return evaluateRgSuppression({
    exclusions: Array.isArray(exclusionsRes?.data) ? exclusionsRes.data : [],
    restrictedMemberships: Array.isArray(membersRes?.data) ? membersRes.data : [],
    venueId,
  });
}

async function verifyMutualFriendship(supabase, callerId, friendUserId) {
  const [forwardRes, reverseRes] = await Promise.all([
    supabase
      .from('friendships')
      .select('user_id, friend_id, status')
      .eq('status', 'accepted')
      .eq('user_id', callerId)
      .eq('friend_id', friendUserId)
      .limit(1)
      .maybeSingle(),
    supabase
      .from('friendships')
      .select('user_id, friend_id, status')
      .eq('status', 'accepted')
      .eq('user_id', friendUserId)
      .eq('friend_id', callerId)
      .limit(1)
      .maybeSingle(),
  ]);

  return Boolean(forwardRes?.data || reverseRes?.data);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization');

  try {
    if (!applyRateLimit(req, res, req.method === 'GET' ? LIMITS.read : LIMITS.write)) return;

    if (!['GET', 'POST', 'DELETE'].includes(req.method)) {
      res.setHeader('Allow', 'GET, POST, DELETE');
      return res.status(405).json({ success: false, error: 'Method Not Allowed' });
    }

    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ success: false, error: 'Authentication Required' });
    }

    const supabase = getSupabase();
    if (typeof supabase?.auth?.getUser !== 'function') {
      return res.status(503).json({ success: false, error: 'Auth Verification Unavailable' });
    }

    const { data: authData, error: authErr } = await supabase.auth.getUser(token);
    const user = authData?.user || null;
    if (authErr || !user?.id) {
      return res.status(401).json({ success: false, error: 'Invalid Or Expired Session Token' });
    }

    if (req.method === 'GET') {
      const rawVenueId = Array.isArray(req.query?.venue_id)
        ? req.query.venue_id[0]
        : req.query?.venue_id;
      const filterVenueId = rawVenueId != null && String(rawVenueId).trim() !== ''
        ? String(rawVenueId).trim()
        : null;

      let alertsQuery = supabase
        .from('commander_game_start_alerts')
        .select('id, user_id, venue_id, alert_kind, game_type, stakes, min_players, friend_user_id, is_active, created_at')
        .eq('user_id', user.id);

      if (filterVenueId) {
        alertsQuery = alertsQuery.eq('venue_id', filterVenueId);
      }

      const [rgState, alertsRes] = await Promise.all([
        loadUserRgState(supabase, user.id, filterVenueId),
        alertsQuery.order('created_at', { ascending: false }).limit(50),
      ]);

      if (alertsRes.error) {
        return res.status(500).json({ success: false, error: 'Unable To Load Game Alerts' });
      }

      const rawAlerts = Array.isArray(alertsRes.data) ? alertsRes.data : [];
      const deliverableAlerts = filterAlertsByRgSuppression(rawAlerts, rgState);

      const friendIds = [
        ...new Set(
          deliverableAlerts
            .map((a) => a.friend_user_id)
            .filter((id) => typeof id === 'string' && UUID_RE.test(id))
        ),
      ].slice(0, 50);

      const friendProfilesById = {};
      if (friendIds.length > 0) {
        // Strictly public profile fields only — never select private fields
        // in-list: bounded to 50 friend IDs
        const { data: profiles } = await supabase
          .from('profiles')
          .select('id, display_name, username, avatar_url')
          .in('id', friendIds.slice(0, 50));

        for (const p of Array.isArray(profiles) ? profiles : []) {
          if (p?.id) friendProfilesById[String(p.id)] = p;
        }
      }

      const alerts = deliverableAlerts.map((a) => {
        const friend = a.friend_user_id ? friendProfilesById[String(a.friend_user_id)] : null;
        return {
          ...a,
          alert_type: a.alert_kind,
          friend_display_name: friend?.display_name || friend?.username || null,
          friend_avatar_url: friend?.avatar_url || null,
        };
      });

      return res.status(200).json({
        success: true,
        data: {
          alerts,
          rg_suppressed: rgState.suppressed || rgState.excludedVenueIds.length > 0,
          global_rg_suppressed: rgState.globalExcluded,
          excluded_venue_ids: rgState.excludedVenueIds,
        },
      });
    }

    if (req.method === 'POST') {
      const body = typeof req.body === 'string'
        ? JSON.parse(req.body || '{}')
        : (req.body && typeof req.body === 'object' ? req.body : {});

      const alertType = String(body.alert_kind || body.alert_type || 'game_start').trim().toLowerCase();
      if (!ALLOWED_ALERT_TYPES.has(alertType)) {
        return res.status(400).json({
          success: false,
          error: 'Alert Type Must Be game_start Or mutual_friend_seated',
        });
      }

      const venueId = body.venue_id != null && String(body.venue_id).trim() !== ''
        ? String(body.venue_id).trim()
        : null;

      // Mandatory Responsible Gaming / Self-Exclusion check before creating any alert
      const rgState = await loadUserRgState(supabase, user.id, venueId);
      if (rgState.suppressed) {
        return res.status(403).json({
          success: false,
          code: 'RG_SUPPRESSED',
          error: rgState.reason || 'Responsible Gaming Self-Exclusion Active - Game Alerts Are Suppressed',
        });
      }

      let insertRow;

      if (alertType === 'game_start') {
        if (!venueId) {
          return res.status(400).json({ success: false, error: 'Venue ID Required For Game-Start Alerts' });
        }
        const gameType = String(body.game_type || 'NLH').trim().toUpperCase();
        if (!ALLOWED_GAME_TYPES.has(gameType)) {
          return res.status(400).json({ success: false, error: 'Unsupported Game Type' });
        }
        const stakes = sanitizeStakes(body.stakes);
        if (!stakes) {
          return res.status(400).json({ success: false, error: 'Stakes Required (For Example 1/3 Or 2/5)' });
        }
        const minPlayersRaw = Number(body.min_players ?? 4);
        const minPlayers = Number.isInteger(minPlayersRaw) && minPlayersRaw >= 2 && minPlayersRaw <= 10
          ? minPlayersRaw
          : 4;

        insertRow = {
          user_id: user.id,
          venue_id: venueId,
          alert_kind: 'game_start',
          game_type: gameType,
          stakes,
          min_players: minPlayers,
          friend_user_id: null,
          is_active: true,
        };
      } else {
        // mutual_friend_seated
        const friendUserId = String(body.friend_user_id || '').trim();
        if (!UUID_RE.test(friendUserId)) {
          return res.status(400).json({ success: false, error: 'Valid Friend User ID Required' });
        }
        if (friendUserId === user.id) {
          return res.status(400).json({ success: false, error: 'Cannot Create A Friend Alert For Yourself' });
        }

        const isMutualFriend = await verifyMutualFriendship(supabase, user.id, friendUserId);
        if (!isMutualFriend) {
          return res.status(403).json({
            success: false,
            code: 'MUTUAL_FRIENDSHIP_REQUIRED',
            error: 'Verified Mutual Friendship Is Required Before Enabling Friend Seated Alerts',
          });
        }

        insertRow = {
          user_id: user.id,
          venue_id: venueId,
          alert_kind: 'mutual_friend_seated',
          game_type: null,
          stakes: null,
          min_players: null,
          friend_user_id: friendUserId,
          is_active: true,
        };
      }

      const { data: created, error: insertErr } = await supabase
        .from('commander_game_start_alerts')
        .insert(insertRow)
        .select('id, user_id, venue_id, alert_kind, game_type, stakes, min_players, friend_user_id, is_active, created_at')
        .maybeSingle();

      if (insertErr) {
        if (String(insertErr.code || '') === '23505') {
          return res.status(409).json({
            success: false,
            error: 'An Identical Game Alert Already Exists',
          });
        }
        return res.status(500).json({ success: false, error: 'Unable To Create Game Alert' });
      }

      return res.status(201).json({
        success: true,
        data: { alert: created || insertRow },
      });
    }

    // DELETE
    const rawId = Array.isArray(req.query?.id) ? req.query.id[0] : (req.query?.id || req.body?.id);
    const alertId = String(rawId || '').trim();
    if (!UUID_RE.test(alertId)) {
      return res.status(400).json({ success: false, error: 'Valid Alert ID Required' });
    }

    const { data: deleted, error: delErr } = await supabase
      .from('commander_game_start_alerts')
      .delete()
      .eq('id', alertId)
      .eq('user_id', user.id)
      .select('id')
      .maybeSingle();

    if (delErr) {
      return res.status(500).json({ success: false, error: 'Unable To Delete Game Alert' });
    }
    if (!deleted) {
      return res.status(404).json({ success: false, error: 'Game Alert Not Found' });
    }

    return res.status(200).json({
      success: true,
      data: { deleted: true, id: deleted.id },
    });
  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    try { reportApiError(err, req); } catch { /* ignore */ }
    if (!res.headersSent) {
      return res.status(500).json({ success: false, error: 'Internal Server Error' });
    }
  }
}
