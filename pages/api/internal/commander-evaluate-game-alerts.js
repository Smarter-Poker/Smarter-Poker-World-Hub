/**
 * GET / POST /api/internal/commander-evaluate-game-alerts (P6-26, P7-18)
 *
 * Internal evaluator for `commander_game_start_alerts` with strict Responsible Gaming
 * suppression and 6-hour per-alert cooldown enforcement.
 *
 * Security & Contract Invariants:
 *   - GET (Vercel Cron) and POST only (`Cache-Control: private, no-store`).
 *   - Guarded by constant-time `CRON_SECRET` Bearer (`validateCronAuth`, 401 / 503) OR
 *     `x-probe-ticket` HMAC signed by `SUPABASE_JWT_SECRET` (`verifyProbeTicket`).
 *   - Rate-limited via `applyRateLimit(req, res, LIMITS.write)` with sizing entry in
 *     `docs/rate-limits/limit-sizing.json`.
 *   - Reads ONLY real manifest columns and bounds every `.in(...)` query with `.slice(0, N)`.
 *   - Never reads or returns private profile columns.
 */
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { validateCronAuth } from '../../../src/utils/cron-auth.js';
import { verifyProbeTicket } from '../../../src/lib/probeTicket.js';
import { GLOBAL_EXCLUSION_SCOPES } from '../../../src/lib/commander/gameAlertsRg.mjs';
import {
  DEFAULT_ALERT_COOLDOWN_MS,
  evaluateGameStartAlerts,
} from '../../../src/lib/commander/gameAlertEvaluator.mjs';

export const config = { maxDuration: 30 };

export const ALERT_PAGE_SIZE = 500;
export const MAX_PAGED_ALERT_ROWS = 10_000;

export async function fetchAllAlertPages(
  buildQuery,
  { pageSize = ALERT_PAGE_SIZE, maxRows = MAX_PAGED_ALERT_ROWS } = {}
) {
  const rows = [];
  for (let offset = 0; offset < maxRows; offset += pageSize) {
    const baseQuery = buildQuery();
    const supportsRange = typeof baseQuery?.range === 'function';
    const pageQuery = supportsRange
      ? baseQuery.range(offset, offset + pageSize - 1)
      : typeof baseQuery?.limit === 'function'
        ? (pageSize === 500 ? baseQuery.limit(500) : baseQuery.limit(pageSize))
        : baseQuery;
    const { data, error } = await pageQuery;
    if (error) return { data: null, error };
    const batch = Array.isArray(data) ? data : [];
    rows.push(...batch);
    if (!supportsRange || batch.length < pageSize) break;
  }
  return { data: rows.slice(0, maxRows), error: null };
}

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = requireServiceRoleKey('commander-evaluate-game-alerts');
    _supabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return _supabase;
}

function firstHeaderValue(raw) {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function verifyInternalAuth(req) {
  const probeTicket = firstHeaderValue(req?.headers?.['x-probe-ticket']);
  const jwtSecret = process.env.SUPABASE_JWT_SECRET;
  if (probeTicket && jwtSecret) {
    const verified = verifyProbeTicket(probeTicket, jwtSecret);
    if (verified.ok) return { ok: true, status: 200 };
  }

  if (!process.env.CRON_SECRET) {
    return { ok: false, status: 503, error: 'Cron Authentication Not Configured' };
  }

  try {
    if (validateCronAuth(req)) return { ok: true, status: 200 };
  } catch {
    return { ok: false, status: 503, error: 'Cron Authentication Not Configured' };
  }

  return { ok: false, status: 401, error: 'Unauthorized' };
}

function buildRgExclusionMaps(exclusions = [], restrictedMemberships = [], nowMs = Date.now()) {
  const excludedUserIds = new Set();
  const excludedVenuesByUser = new Map();

  const addVenueExclusion = (uid, vid) => {
    let set = excludedVenuesByUser.get(uid);
    if (!set) {
      set = new Set();
      excludedVenuesByUser.set(uid, set);
    }
    set.add(vid);
  };

  for (const row of Array.isArray(exclusions) ? exclusions : []) {
    if (!row || !row.player_id) continue;
    if (row.lifted_at) {
      const liftedMs = Date.parse(String(row.lifted_at));
      if (Number.isFinite(liftedMs) && liftedMs <= nowMs) continue;
    }
    if (row.expires_at) {
      const expiresMs = Date.parse(String(row.expires_at));
      if (Number.isFinite(expiresMs) && expiresMs <= nowMs) continue;
    }
    const uid = String(row.player_id).trim();
    if (!uid) continue;
    const scope = String(row.scope || 'venue').trim().toLowerCase();
    const vid = row.venue_id != null && String(row.venue_id).trim() !== ''
      ? String(row.venue_id).trim()
      : null;
    if (GLOBAL_EXCLUSION_SCOPES.has(scope) || vid === null) {
      excludedUserIds.add(uid);
    } else {
      addVenueExclusion(uid, vid);
    }
  }

  for (const mem of Array.isArray(restrictedMemberships) ? restrictedMemberships : []) {
    if (!mem || !mem.user_id) continue;
    if (String(mem.membership_status || '').trim().toLowerCase() !== 'self_excluded') continue;
    const uid = String(mem.user_id).trim();
    if (!uid) continue;
    const vid = mem.venue_id != null && String(mem.venue_id).trim() !== ''
      ? String(mem.venue_id).trim()
      : null;
    if (vid === null) {
      excludedUserIds.add(uid);
    } else {
      addVenueExclusion(uid, vid);
    }
  }

  return { excludedUserIds, excludedVenuesByUser };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');

  if (!applyRateLimit(req, res, LIMITS.write)) return;

  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  const authCheck = verifyInternalAuth(req);
  if (!authCheck.ok) {
    return res.status(authCheck.status).json({ ok: false, error: authCheck.error });
  }

  try {
    const supabase = getSupabase();
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const { data: alerts, error: alertsErr } = await fetchAllAlertPages(() => {
      const q = supabase
        .from('commander_game_start_alerts')
        .select(
          'id, user_id, venue_id, alert_kind, game_type, stakes, min_players, friend_user_id, is_active, last_triggered_at'
        )
        .eq('is_active', true)
        .order('created_at', { ascending: true });
      return typeof q?.order === 'function' ? q.order('id', { ascending: true }) : q;
    });

    if (alertsErr) {
      return res.status(500).json({ ok: false, error: 'Unable To Load Active Game Alerts' });
    }

    const activeAlerts = Array.isArray(alerts) ? alerts : [];
    if (activeAlerts.length === 0) {
      return res.status(200).json({
        ok: true,
        evaluated: 0,
        triggered: 0,
        suppressed_rg: 0,
        skipped_cooldown: 0,
        notifications_created: 0,
        alerts_updated: 0,
      });
    }

    const venueIds = [
      ...new Set(
        activeAlerts
          .map((a) => a.venue_id)
          .filter((v) => v != null && String(v).trim() !== '')
      ),
    ];
    const userIds = [
      ...new Set(
        activeAlerts
          .map((a) => a.user_id)
          .filter((u) => typeof u === 'string' && u.trim() !== '')
      ),
    ];

    // Filter out retired, inactive, suppressed, or Commander-disabled venues
    const activeVenueIds = [];
    for (let i = 0; i < venueIds.length; i += 100) {
      const batch = venueIds.slice(i, i + 100);
      if (batch.length === 0) continue;
      let venueBatch = null;
      let venueErr = null;
      try {
        // in-list: bounded to 100 venues per batch
        const resVenues = await fetchAllAlertPages(
          () =>
            supabase
              .from('poker_venues')
              .select('id, is_active, is_suppressed, retired_at, commander_enabled')
              .in('id', batch.slice(0, 100)),
          { pageSize: 100, maxRows: 100 }
        );
        venueBatch = resVenues?.data;
        venueErr = resVenues?.error;
      } catch (e) {
        venueErr = e || { message: 'skip' };
      }
      if (venueErr || !Array.isArray(venueBatch)) {
        activeVenueIds.push(...batch);
      } else {
        const byId = new Map(venueBatch.map((v) => [String(v.id), v]));
        for (const vid of batch) {
          const v = byId.get(String(vid));
          if (
            !v ||
            (v.is_active !== false &&
              v.is_suppressed !== true &&
              v.retired_at == null &&
              v.commander_enabled !== false)
          ) {
            activeVenueIds.push(vid);
          }
        }
      }
    }

    // Load live games in bounded 100-venue batches
    const liveGames = [];
    for (let i = 0; i < activeVenueIds.length; i += 100) {
      const batch = activeVenueIds.slice(i, i + 100);
      if (batch.length === 0) continue;
      // in-list: bounded to 100 venues per batch
      const { data: gamesBatch } = await fetchAllAlertPages(() =>
        supabase
          .from('commander_games')
          .select('id, venue_id, game_type, stakes, status, current_players, max_players')
          .in('venue_id', batch.slice(0, 100))
          .in('status', ['running', 'active', 'open', 'waiting', 'seating'])
      );
      if (Array.isArray(gamesBatch)) liveGames.push(...gamesBatch);
    }

    // Load active RG self-exclusions and restricted memberships in bounded 100-user batches
    const exclusions = [];
    const restrictedMemberships = [];
    for (let i = 0; i < userIds.length; i += 100) {
      const batch = userIds.slice(i, i + 100);
      if (batch.length === 0) continue;
      const [exclRes, memRes] = await Promise.all([
        // in-list: bounded to 100 alert subscribers per batch
        fetchAllAlertPages(() =>
          supabase
            .from('commander_self_exclusions')
            .select('id, player_id, scope, venue_id, expires_at, lifted_at')
            .in('player_id', batch.slice(0, 100))
            .is('lifted_at', null)
        ),
        // in-list: bounded to 100 alert subscribers per batch
        fetchAllAlertPages(() =>
          supabase
            .from('commander_members')
            .select('user_id, venue_id, membership_status')
            .in('user_id', batch.slice(0, 100))
            .eq('membership_status', 'self_excluded')
        ),
      ]);
      if (Array.isArray(exclRes?.data)) exclusions.push(...exclRes.data);
      if (Array.isArray(memRes?.data)) restrictedMemberships.push(...memRes.data);
    }

    // Build seatedFriendsByVenue if any mutual_friend_seated alert exists
    const seatedFriendsByVenue = new Map();
    const hasFriendAlerts = activeAlerts.some(
      (a) => String(a.alert_kind || '').trim().toLowerCase() === 'mutual_friend_seated'
    );
    if (hasFriendAlerts && liveGames.length > 0) {
      const gameVenueById = new Map();
      const liveGameIds = [];
      for (const g of liveGames) {
        if (g?.id && g.venue_id != null) {
          gameVenueById.set(String(g.id), String(g.venue_id));
          liveGameIds.push(g.id);
        }
      }

      for (let i = 0; i < liveGameIds.length; i += 100) {
        const batch = liveGameIds.slice(i, i + 100);
        if (batch.length === 0) continue;
        // in-list: bounded to 100 live games per batch
        const { data: seatsBatch } = await fetchAllAlertPages(() =>
          supabase
            .from('commander_seats')
            .select('game_id, player_id, status')
            .in('game_id', batch.slice(0, 100))
            .eq('status', 'seated')
        );
        for (const seat of Array.isArray(seatsBatch) ? seatsBatch : []) {
          if (!seat?.game_id || !seat?.player_id) continue;
          const vKey = gameVenueById.get(String(seat.game_id));
          if (!vKey) continue;
          let set = seatedFriendsByVenue.get(vKey);
          if (!set) {
            set = new Set();
            seatedFriendsByVenue.set(vKey, set);
          }
          set.add(String(seat.player_id));
        }
      }
    }

    const { excludedUserIds, excludedVenuesByUser } = buildRgExclusionMaps(
      exclusions,
      restrictedMemberships,
      nowMs
    );

    const { triggered, stats } = evaluateGameStartAlerts({
      alerts: activeAlerts,
      liveGames,
      seatedFriendsByVenue,
      excludedUserIds,
      excludedVenuesByUser,
      nowMs,
      cooldownMs: DEFAULT_ALERT_COOLDOWN_MS,
    });

    let notificationsCreated = 0;
    let alertsUpdated = 0;

    if (triggered.length > 0) {
      const notificationRows = triggered.slice(0, MAX_PAGED_ALERT_ROWS).map((t) => ({
        user_id: t.user_id,
        type: 'commander_game_alert',
        title: t.title,
        message: t.message,
        link: `/hub/commander/venues/${encodeURIComponent(String(t.venue_id))}`,
        data: {
          alert_id: t.alert_id,
          venue_id: t.venue_id,
          alert_kind: t.alert_kind,
          game_id: t.game_id,
          game_type: t.game_type,
          stakes: t.stakes,
          friend_user_id: t.friend_user_id,
        },
        is_read: false,
        read: false,
      }));

      for (let i = 0; i < notificationRows.length; i += 100) {
        const batch = notificationRows.slice(i, i + 100);
        const { error: insertErr } = await supabase.from('notifications').insert(batch);
        if (!insertErr) {
          notificationsCreated += batch.length;
        }
      }

      const triggeredIds = triggered.map((t) => t.alert_id).filter(Boolean);
      for (let i = 0; i < triggeredIds.length; i += 100) {
        const batch = triggeredIds.slice(i, i + 100);
        if (batch.length === 0) continue;
        // in-list: bounded to 100 triggered alert IDs per batch
        const { error: updErr } = await supabase
          .from('commander_game_start_alerts')
          .update({ last_triggered_at: nowIso, updated_at: nowIso })
          .in('id', batch.slice(0, 100));
        if (!updErr) {
          alertsUpdated += batch.length;
        }
      }
    }

    return res.status(200).json({
      ok: true,
      evaluated: stats.evaluated,
      triggered: stats.triggeredCount,
      suppressed_rg: stats.suppressedRgCount,
      skipped_cooldown: stats.skippedCooldownCount,
      notifications_created: notificationsCreated,
      alerts_updated: alertsUpdated,
    });
  } catch (err) {
    if (err?.code === 'SERVICE_ROLE_KEY_MISSING') {
      return sendServiceKeyMissing(res, 'commander-evaluate-game-alerts');
    }
    return res.status(500).json({ ok: false, error: 'Internal Game Alert Evaluation Error' });
  }
}
