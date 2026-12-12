/**
 * Authenticated Active Waitlist API
 *
 * GET /api/social/my-active-waitlist
 *   Returns the signed-in user's active Commander and social-native waitlist
 *   entries with live position, estimated wait (ETA), and club/venue metadata.
 *
 * Strictly JWT-authenticated and never cached in shared storage.
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireAuth } from '../../../src/lib/auth-middleware';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import {
  estimateWaitMinutes,
  formatGameLabel,
  isExpiredWebWaitlistEntry,
  isTournamentTable,
  MAX_ACTIVE_WEB_WAITLISTS,
  normalizeGameKey,
  resolveClubPageHref,
} from '../../../src/lib/social/clubLiveSnapshot.mjs';

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey('social/my-active-waitlist');
    _supabase = createClient(url, key);
  }
  return _supabase;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('Vary', 'Authorization, Cookie');

  try {
    if (req.method !== 'GET') {
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    if (!applyRateLimit(req, res, LIMITS.read)) return;

    const authUser = await requireAuth(req, res);
    if (!authUser) return;

    const supabase = getSupabase();
    const nowMs = Date.now();

    const [cmdWlRes, socialWlRes] = await Promise.all([
      supabase
        .from('commander_waitlist')
        .select('id, venue_id, game_type, stakes, position, signup_method, status, created_at, checked_in_at, notes')
        .eq('player_id', authUser.id)
        .in('status', ['waiting', 'called'])
        .order('created_at', { ascending: true })
        .limit(20),
      supabase
        .from('club_game_seats')
        .select('id, game_id, status, waitlist_position, reserved_at, notes')
        .eq('player_id', authUser.id)
        .eq('status', 'waitlist')
        .order('reserved_at', { ascending: true })
        .limit(20),
    ]);

    const activeCmd = (cmdWlRes?.data || []).filter((w) => !isExpiredWebWaitlistEntry(w, nowMs));
    const activeSocial = socialWlRes?.data || [];

    const venueIds = [...new Set(activeCmd.map((w) => Number(w.venue_id)).filter((n) => Number.isFinite(n) && n > 0))];
    const socialGameIds = [...new Set(activeSocial.map((s) => s.game_id).filter(Boolean))];

    const [venuesRes, venuePagesRes, cmdTablesRes, socialGamesRes] = await Promise.all([
      venueIds.length > 0
        ? supabase
            .from('poker_venues')
            .select('id, name, city, state')
            // in-list: bounded to <= 20 active venues for this user
            .in('id', venueIds.slice(0, 20))
            .limit(20)
        : Promise.resolve({ data: [] }),
      venueIds.length > 0
        ? supabase
            .from('social_pages')
            .select('id, slug, name, linked_venue_id')
            // in-list: bounded to <= 20 active venues for this user
            .in('linked_venue_id', venueIds.slice(0, 20).map(String))
            .eq('is_public', true)
            .limit(20)
        : Promise.resolve({ data: [] }),
      venueIds.length > 0
        ? supabase
            .from('commander_tables')
            .select('venue_id, game_type, stakes, mode, table_purpose, tournament_id')
            // in-list: bounded to <= 20 active venues for this user
            .in('venue_id', venueIds.slice(0, 20))
            .eq('status', 'in_use')
            .limit(200)
        : Promise.resolve({ data: [] }),
      socialGameIds.length > 0
        ? supabase
            .from('club_live_games')
            .select('id, page_id, game_name, game_type, stakes, status')
            // in-list: bounded to <= 20 active social games for this user
            .in('id', socialGameIds.slice(0, 20))
            .limit(20)
        : Promise.resolve({ data: [] }),
    ]);

    const socialPageIds = [...new Set((socialGamesRes?.data || []).map((g) => g.page_id).filter(Boolean))];
    const socialPagesRes = socialPageIds.length > 0
      ? await supabase
          .from('social_pages')
          .select('id, slug, name')
          // in-list: bounded to <= 20 active social pages for this user
          .in('id', socialPageIds.slice(0, 20))
          .limit(20)
      : { data: [] };

    const venueById = new Map((venuesRes?.data || []).map((v) => [String(v.id), v]));
    const pageByVenueId = new Map((venuePagesRes?.data || []).map((p) => [String(p.linked_venue_id), p]));
    const gameById = new Map((socialGamesRes?.data || []).map((g) => [String(g.id), g]));
    const pageById = new Map((socialPagesRes?.data || []).map((p) => [String(p.id), p]));

    // Running table counts per (venue_id, normalized game key) for ETA
    const tableCounts = new Map();
    for (const t of cmdTablesRes?.data || []) {
      if (isTournamentTable(t)) continue;
      const k = `${t.venue_id}::${normalizeGameKey(t.game_type, t.stakes)}`;
      tableCounts.set(k, (tableCounts.get(k) || 0) + 1);
    }

    const entries = [];

    for (const w of activeCmd) {
      const venue = venueById.get(String(w.venue_id)) || null;
      const page = pageByVenueId.get(String(w.venue_id)) || null;
      const running = tableCounts.get(`${w.venue_id}::${normalizeGameKey(w.game_type, w.stakes)}`) || 0;
      const pos = Number(w.position) || 1;
      entries.push({
        id: w.id,
        source: 'commander',
        venue_id: Number(w.venue_id) || null,
        page_id: page?.id || null,
        club_name: page?.name || venue?.name || `Room #${w.venue_id}`,
        club_href: page ? resolveClubPageHref(page) : `/hub/venues/${w.venue_id}`,
        game_type: String(w.game_type || 'NLH').toUpperCase(),
        stakes: String(w.stakes || ''),
        label: formatGameLabel(w.game_type || 'NLH', w.stakes || ''),
        position: pos,
        tables_running: running,
        estimated_wait_minutes: estimateWaitMinutes(pos, running),
        status: w.status || 'waiting',
        checked_in_at: w.checked_in_at || null,
        notes: w.notes || null,
        created_at: w.created_at || null,
      });
    }

    for (const s of activeSocial) {
      const game = gameById.get(String(s.game_id)) || null;
      const page = game?.page_id ? pageById.get(String(game.page_id)) || null : null;
      const pos = Number(s.waitlist_position) || 1;
      const running = game?.status === 'running' ? 1 : 0;
      entries.push({
        id: s.id,
        source: 'social',
        venue_id: null,
        page_id: game?.page_id || null,
        game_id: s.game_id,
        club_name: page?.name || 'Poker Club',
        club_href: page ? resolveClubPageHref(page) : '/hub/social-pages',
        game_type: String(game?.game_type || 'NLH').toUpperCase(),
        stakes: String(game?.stakes || ''),
        label: game?.game_name || formatGameLabel(game?.game_type || 'NLH', game?.stakes || ''),
        position: pos,
        tables_running: running,
        estimated_wait_minutes: estimateWaitMinutes(pos, running),
        status: 'waiting',
        checked_in_at: (s.notes && String(s.notes).includes('Checked in')) ? s.reserved_at : null,
        notes: s.notes || null,
        created_at: s.reserved_at || null,
      });
    }

    return res.status(200).json({
      success: true,
      entries,
      total: entries.length,
      max_active: MAX_ACTIVE_WEB_WAITLISTS,
    });
  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    try { reportApiError(err, req); } catch (_e) { /* non-fatal */ }
    console.warn('[my-active-waitlist] Error:', err?.message || err);
    if (!res.headersSent) {
      return res.status(500).json({ success: false, error: 'Unable to load active waitlists' });
    }
  }
}
