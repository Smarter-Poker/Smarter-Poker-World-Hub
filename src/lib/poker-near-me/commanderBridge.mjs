/**
 * Shared Poker Near Me <-> Club Commander Live Floor & Home-Game Privacy Bridge.
 *
 * Centralizes:
 *   1. shieldPublicHomeGameAddress() - strips exact street addresses & gate codes
 *      from public home_game records, rounds coordinates to ~0.01 deg, and flags
 *      address_redacted: true.
 *   2. matchesStakesFilter() - normalized stakes/game filter (e.g. "2/5 PLO").
 *   3. sortVenuesByLiveMetric() - live sorting (most_tables, shortest_wait, starting_soon).
 *   4. fetchCommanderLiveBridge() - bounded, zero-N+1 reader of live Commander
 *      cash floors (commander_tables, commander_table_sessions, commander_waitlist)
 *      and public upcoming/live commander_home_games for /api/poker/live-tables
 *      and /api/poker/live-games.
 */
import {
  estimateWaitMinutes,
  formatGameLabel,
  isExpiredWebWaitlistEntry,
  isTournamentTable,
  normalizeGameKey,
  redactName,
} from '../social/clubLiveSnapshot.mjs';
import { parseCanonicalCashGame } from './gameTaxonomy.mjs';
import { LIVE_FLOOR_FRESH_MS, liveCashTables } from '../social/clubLiveSnapshot.mjs';
import { publicLocationFilter } from '../home-games/memberPrivacy.mjs';
import { homeListingHidden, publicHomeGameSettings } from '../home-games/publicVenueProjection.mjs';
import { isListedRoom } from './listedRooms.mjs';

function roundApproxCoord(val) {
  if (val == null || String(val).trim() === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100) / 100;
}

/**
 * Public Home-Game Exact-Address Privacy Shield.
 * Strips exact street address and gate code fields, exposes only city/state/neighborhood
 * and ~0.01 degree approximate coordinates, and marks address_redacted: true.
 */
export function shieldPublicHomeGameAddress(row) {
  if (!row || typeof row !== 'object') return row;
  if (row.venue_type !== 'home_game') return row;

  const out = publicLocationFilter(row);
  if (row.settings) out.settings = publicHomeGameSettings(row.settings);
  delete out.full_address;
  delete out._rawDistanceMi;
  delete out._rawDistanceMiles;
  delete out.gate_code;
  delete out.exact_address;
  delete out.street_address;
  delete out.home_address;
  delete out.private_address;
  delete out.entry_code;

  out.address = null;
  out.zip = null;
  out.zip_code = null;
  out.address_redacted = true;
  if (out.neighborhood === undefined) {
    out.neighborhood = publicLocationFilter(row.settings?.neighborhood, 'neighborhood') || null;
  }

  const approxLat = roundApproxCoord(out.approximate_lat ?? out.latitude ?? out.lat);
  const approxLng = roundApproxCoord(out.approximate_lng ?? out.longitude ?? out.lng);
  if (approxLat === null || approxLng === null || Math.abs(approxLat)>90 || Math.abs(approxLng)>180) {
    for (const key of ['latitude','longitude','approximate_lat','approximate_lng','lat','lng']) {
      if (key in out) out[key] = null;
    }
    return out;
  }
  if (approxLat !== null) {
    out.latitude = approxLat;
    out.approximate_lat = approxLat;
    if ('lat' in out) out.lat = approxLat;
  }
  if (approxLng !== null) {
    out.longitude = approxLng;
    out.approximate_lng = approxLng;
    if ('lng' in out) out.lng = approxLng;
  }
  return out;
}

function normToken(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/\$/g, '')
    .replace(/\bno[\s-]*limit\s*hold['’]?em\b/g, 'nlh')
    .replace(/\bnlhe\b/g, 'nlh')
    .replace(/\bpot[\s-]*limit\s*omaha\b/g, 'plo')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Check whether a venue (or home game) matches an exact/normalized stakes filter
 * such as "2/5 PLO", "$1/$3 NLH", or "2/5".
 */
export function matchesStakesFilter(venue, stakesQuery) {
  const q = normToken(stakesQuery);
  if (!q) return true;
  if (!venue || typeof venue !== 'object') return false;

  const parts = q.split(' ').filter(Boolean);
  const candidates = [];

  if (Array.isArray(venue.live_summary?.games_summary)) {
    for (const g of venue.live_summary.games_summary) {
      candidates.push(normToken(`${g.stakes || ''} ${g.game_type || ''}`));
      candidates.push(normToken(g.label || ''));
    }
  }
  if (Array.isArray(venue.stakes_cash)) {
    const gamesStr = Array.isArray(venue.games_offered) ? venue.games_offered.join(' ') : '';
    for (const s of venue.stakes_cash) {
      candidates.push(normToken(`${s} ${gamesStr}`));
      candidates.push(normToken(s));
    }
  }
  if (venue.default_stakes || venue.default_game_type) {
    candidates.push(normToken(`${venue.default_stakes || ''} ${venue.default_game_type || ''}`));
  }

  return candidates.some((cand) => cand && parts.every((p) => cand.includes(p)));
}

/**
 * Sort venues by live operational metrics:
 *   - most_tables: highest live tables_running first
 *   - shortest_wait: active rooms with lowest estimated wait / open seats first
 *   - starting_soon: forming games, upcoming tournaments, or today's events first
 */
export function sortVenuesByLiveMetric(venues, sortKey) {
  if (!Array.isArray(venues)) return [];
  const key = String(sortKey || '').toLowerCase().trim();
  if (!['most_tables', 'shortest_wait', 'starting_soon'].includes(key)) {
    return venues;
  }

  const list = [...venues];
  if (key === 'most_tables') {
    return list.sort((a, b) => {
      const ta = Number(a?.live_summary?.tables_running ?? 0);
      const tb = Number(b?.live_summary?.tables_running ?? 0);
      if (tb !== ta) return tb - ta;
      const sa = Number(a?.live_summary?.total_seated ?? 0);
      const sb = Number(b?.live_summary?.total_seated ?? 0);
      if (sb !== sa) return sb - sa;
      return (Number(b?.trust_score) || 0) - (Number(a?.trust_score) || 0);
    });
  }

  if (key === 'shortest_wait') {
    const waitScore = (v) => {
      const ls = v?.live_summary;
      if (!ls || (!ls.room_open && (ls.tables_running || 0) === 0)) return 999999;
      if ((ls.open_seats || 0) > 0 && (ls.total_waiting || 0) === 0) return 0;
      return estimateWaitMinutes(ls.total_waiting || 0, ls.tables_running || 1);
    };
    return list.sort((a, b) => {
      const wa = waitScore(a);
      const wb = waitScore(b);
      if (wa !== wb) return wa - wb;
      const oa = Number(a?.live_summary?.open_seats ?? 0);
      const ob = Number(b?.live_summary?.open_seats ?? 0);
      if (ob !== oa) return ob - oa;
      return Number(b?.live_summary?.tables_running ?? 0) - Number(a?.live_summary?.tables_running ?? 0);
    });
  }

  // starting_soon
  const soonScore = (v) => {
    let score = 0;
    if (v?.is_today) score += 100;
    if (Array.isArray(v?.daily_tournaments) && v.daily_tournaments.length > 0) score += 60;
    if (Number(v?.live_summary?.active_tournaments_count || 0) > 0) score += 80;
    const hasForming = Array.isArray(v?.live_summary?.games_summary)
      && v.live_summary.games_summary.some((g) => g.forming);
    if (hasForming) score += 70;
    if (v?.next_game_date) score += 50;
    if (v?.next_event?.days_away != null) score += Math.max(0, 40 - Number(v.next_event.days_away) * 5);
    if (Number(v?.live_summary?.tables_running || 0) > 0) score += 20;
    return score;
  };
  return list.sort((a, b) => {
    const sa = soonScore(a);
    const sb = soonScore(b);
    if (sb !== sa) return sb - sa;
    return Number(b?.live_summary?.tables_running ?? 0) - Number(a?.live_summary?.tables_running ?? 0);
  });
}

async function safeQuery(fn, fallback = [], onError = null) {
  try {
    const res = await fn();
    if (res && res.error) {
      if (typeof onError === 'function') onError(res.error);
      return fallback;
    }
    return res?.data ?? fallback;
  } catch (err) {
    if (typeof onError === 'function') onError(err);
    return fallback;
  }
}

/**
 * Read live Club Commander floor state AND active/upcoming public Commander
 * home games for merging into /api/poker/live-tables and /api/poker/live-games.
 *
 * Strictly redacts all player names to "First L." and never selects or emits
 * private home-game street addresses or gate codes.
 */
export async function fetchCommanderLiveBridge(supabase, options = {}) {
  let degraded = false;
  const markDegraded = () => { degraded = true; };
  const runBridgeQuery = (fn, fallback = []) => safeQuery(fn, fallback, markDegraded);
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const todayDate = new Date(nowMs - 12 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const filterVenueId = options.venueId ? parseInt(String(options.venueId), 10) : null;
  // Live means now: see LIVE_FLOOR_FRESH_MS in src/lib/social/clubLiveSnapshot.mjs.
  const freshSinceIso = new Date(nowMs - LIVE_FLOOR_FRESH_MS).toISOString();

  if (!supabase || typeof supabase.from !== 'function') {
    return { commanderVenues: [], commanderGamesFlat: [], homeGameVenues: [], homeGamesFlat: [], degraded: true };
  }

  const [cmdTables, cmdSessions, cmdWaitlist, upcomingHomeGames] = await Promise.all([
    runBridgeQuery(() => {
      let q = supabase
        .from('commander_tables')
        .select('id, venue_id, table_number, table_name, max_seats, status, mode, table_purpose, game_type, stakes, tournament_id')
        .eq('status', 'in_use')
        .limit(500);
      if (Number.isFinite(filterVenueId) && filterVenueId > 0) q = q.eq('venue_id', filterVenueId);
      return q;
    }, null),
    runBridgeQuery(() => {
      let q = supabase
        .from('commander_table_sessions')
        .select('id, venue_id, table_number, seat_number, player_name, status, started_at')
        .in('status', ['active', 'paused', 'meal_break'])
        .gte('started_at', freshSinceIso)
        .limit(1000);
      if (Number.isFinite(filterVenueId) && filterVenueId > 0) q = q.eq('venue_id', filterVenueId);
      return q;
    }, null),
    runBridgeQuery(() => {
      let q = supabase
        .from('commander_waitlist')
        .select('id, venue_id, game_type, stakes, player_name, status, signup_method, created_at, checked_in_at, position')
        .in('status', ['waiting', 'called'])
        .gte('created_at', freshSinceIso)
        .order('created_at', { ascending: true })
        .limit(1000);
      if (Number.isFinite(filterVenueId) && filterVenueId > 0) q = q.eq('venue_id', filterVenueId);
      return q;
    }, null),
    filterVenueId
      ? Promise.resolve([])
      : runBridgeQuery(() => {
          const maxDate = new Date(nowMs + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
          return supabase
            .from('commander_home_games')
            .select('id, group_id, title, scheduled_date, start_time, game_type, stakes, rsvp_yes, max_players, status')
            .gte('scheduled_date', todayDate)
            .lte('scheduled_date', maxDate)
            .in('status', ['scheduled', 'confirmed', 'in_progress', 'active'])
            .order('scheduled_date', { ascending: true })
            .limit(100);
        }),
  ]);

  // Capped reads and request failures cannot prove empty seats or a zero queue.
  // Callers may still show positive observations without claiming availability.
  const floorComplete = Array.isArray(cmdTables) && cmdTables.length < 500
    && Array.isArray(cmdSessions) && cmdSessions.length < 1000;
  const queueComplete = Array.isArray(cmdWaitlist) && cmdWaitlist.length < 1000;
  if (!floorComplete || !queueComplete) markDegraded();
  const freshByVenue = new Map();
  for (const sess of cmdSessions || []) {
    const vid = Number(sess.venue_id);
    if (!freshByVenue.has(vid)) freshByVenue.set(vid, []);
    freshByVenue.get(vid).push(sess);
  }
  const cashTables = (cmdTables || [])
    .filter((t) => !isTournamentTable(t))
    .filter((t) => liveCashTables([t], freshByVenue.get(Number(t.venue_id)) || []).length > 0);
  const validWaitlist = (floorComplete && queueComplete ? cmdWaitlist : []).filter((w) => !isExpiredWebWaitlistEntry(w, nowMs));

  const venueIds = [
    ...new Set([
      ...cashTables.map((t) => Number(t.venue_id)),
      ...validWaitlist.map((w) => Number(w.venue_id)),
    ].filter((id) => Number.isFinite(id) && id > 0)),
  ];

  const homeGroupIds = [
    ...new Set((upcomingHomeGames || []).map((g) => g.group_id).filter(Boolean)),
  ];

  const [venueRows, homeGroupRows, homeGroupSocialPages] = await Promise.all([
    venueIds.length > 0
      ? runBridgeQuery(() =>
          supabase
            .from('poker_venues')
            .select('id, name, slug, city, state, latitude, longitude, venue_type, commander_enabled, is_active, is_suppressed, canonical_venue_id, source, data_quality')
            // in-list: bounded to 100 active Commander venues
            .in('id', venueIds.slice(0, 100))
            .eq('is_active', true)
            .limit(100)
        )
      : Promise.resolve([]),
    homeGroupIds.length > 0
      ? runBridgeQuery(() =>
          supabase
            .from('commander_home_groups')
            .select('id, name, city, state, latitude, longitude, default_game_type, default_stakes, is_active, is_private, last_activity_at, created_at, visibility_override_until')
            // in-list: bounded to 100 public home groups
            .in('id', homeGroupIds.slice(0, 100))
            .eq('is_active', true)
            .eq('is_private', false)
            .limit(100)
        )
      : Promise.resolve([]),
    homeGroupIds.length > 0
      ? runBridgeQuery(() =>
          supabase
            .from('social_pages')
            .select('linked_entity_id, is_public, slug, home_listing:metadata->home_listing')
            .eq('linked_entity_type', 'home_group')
            .in('linked_entity_id', homeGroupIds.slice(0, 100).map(String))
            .limit(101),
          null
        )
      : Promise.resolve([]),
  ]);

  const venueById = new Map();
  for (const v of venueRows || []) {
    if (isListedRoom(v)) venueById.set(Number(v.id), v);
  }

  const sessionsByVenueTable = new Map();
  for (const s of cmdSessions || []) {
    const key = `${s.venue_id}::${s.table_number}`;
    if (!sessionsByVenueTable.has(key)) sessionsByVenueTable.set(key, []);
    sessionsByVenueTable.get(key).push(redactName(s.player_name));
  }

  // Group tables and waitlists per venue_id -> per normalized game key
  const byVenue = new Map();
  const ensureVenueBucket = (vid) => {
    if (!byVenue.has(vid)) {
      const meta = venueById.get(vid) || {};
      byVenue.set(vid, {
        venue_id: vid,
        venue_name: meta.name || `Commander Room #${vid}`,
        venue_slug: meta.slug || null,
        bravo_slug: `commander-${vid}`,
        city: meta.city || null,
        state: meta.state || null,
        latitude: meta.latitude ?? null,
        longitude: meta.longitude ?? null,
        venue_type: meta.venue_type || 'poker_club',
        source: 'commander',
        is_commander_live: true,
        gamesByKey: new Map(),
      });
    }
    return byVenue.get(vid);
  };

  for (const t of cashTables) {
    const vid = Number(t.venue_id);
    if (!Number.isFinite(vid) || vid <= 0) continue;
    // Skip suppressed, inactive, or aliased rooms that isListedRoom() excluded.
    if (!venueById.has(vid)) continue;
    const vb = ensureVenueBucket(vid);
    const gKey = normalizeGameKey(t.game_type, t.stakes);
    if (!vb.gamesByKey.has(gKey)) {
      vb.gamesByKey.set(gKey, {
        game_type: String(t.game_type || 'NLH').toUpperCase(),
        stakes: String(t.stakes || ''),
        label: formatGameLabel(t.game_type || 'NLH', t.stakes || ''),
        tables_running: 0,
        players_seated: 0,
        max_seats: 0,
        players_waiting: 0,
        redacted_players: [],
      });
    }
    const g = vb.gamesByKey.get(gKey);
    const seatedNames = sessionsByVenueTable.get(`${vid}::${t.table_number}`) || [];
    g.tables_running += 1;
    g.players_seated += seatedNames.length;
    const capacity = Number(t.max_seats);
    if (g.max_seats === null || !Number.isSafeInteger(capacity) || capacity < 1 || capacity < seatedNames.length) {
      g.max_seats = null;
    } else {
      g.max_seats += capacity;
    }
    g.redacted_players.push(...seatedNames.slice(0, 9));
  }

  for (const w of validWaitlist) {
    const vid = Number(w.venue_id);
    if (!Number.isFinite(vid) || vid <= 0) continue;
    // Skip suppressed, inactive, or aliased rooms that isListedRoom() excluded.
    if (!venueById.has(vid)) continue;
    const vb = ensureVenueBucket(vid);
    const gKey = normalizeGameKey(w.game_type, w.stakes);
    if (!vb.gamesByKey.has(gKey)) {
      vb.gamesByKey.set(gKey, {
        game_type: String(w.game_type || 'NLH').toUpperCase(),
        stakes: String(w.stakes || ''),
        label: formatGameLabel(w.game_type || 'NLH', w.stakes || ''),
        tables_running: 0,
        players_seated: 0,
        max_seats: 0,
        players_waiting: 0,
        redacted_players: [],
      });
    }
    vb.gamesByKey.get(gKey).players_waiting += 1;
  }

  const commanderVenues = [];
  const commanderGamesFlat = [];

  for (const vb of byVenue.values()) {
    const games = Array.from(vb.gamesByKey.values()).map((g) => {
      const waitMinutes = queueComplete && floorComplete && g.tables_running > 0
        ? estimateWaitMinutes(g.players_waiting, g.tables_running) : null;
      return {
        game: g.label,
        game_type: g.game_type,
        stakes: g.stakes,
        canonical: parseCanonicalCashGame(g.label, null),
        tables_running: g.tables_running,
        players_waiting: queueComplete ? g.players_waiting : null,
        players_seated: floorComplete ? g.players_seated : null,
        open_seats: floorComplete && g.max_seats > 0 ? g.max_seats - g.players_seated : null,
        estimated_wait_minutes: waitMinutes,
        source: 'commander',
        is_commander_live: true,
        is_simulated: false,
        observation_kind: 'observed',
        data_quality: 'commander_live',
        live_count_known: true,
        scraped_at: nowIso,
        age_minutes: 0,
        seated_players: g.redacted_players.slice(0, 18),
      };
    });

    const totalRunning = games.reduce((sum, g) => sum + (g.tables_running || 0), 0);
    commanderVenues.push({
      venue_id: vb.venue_id,
      venue_slug: vb.venue_slug,
      venue_name: vb.venue_name,
      bravo_slug: vb.bravo_slug,
      city: vb.city,
      state: vb.state,
      latitude: vb.latitude,
      longitude: vb.longitude,
      venue_type: vb.venue_type,
      source: 'commander',
      is_commander_live: true,
      last_updated: nowIso,
      last_activity_updated: nowIso,
      last_catalog_updated: null,
      age_minutes: 0,
      catalog_age_minutes: null,
      is_stale: false,
      is_simulated: false,
      has_simulated_data: false,
      has_catalog_data: false,
      has_stale_activity: false,
      live_count_known: true,
      tables_running_observed: totalRunning,
      tables_running_simulated: 0,
      tables_running_total: totalRunning,
      tables_running_last_known: totalRunning,
      data_mode: 'live',
      games,
    });

    for (const g of games) {
      commanderGamesFlat.push({
        id: `cmd-${vb.venue_id}-${normalizeGameKey(g.game_type, g.stakes)}`,
        venue_id: String(vb.venue_id),
        venue_name: vb.venue_name,
        city: vb.city,
        state: vb.state,
        game_type: g.game_type,
        stakes: g.stakes,
        table_count: g.tables_running,
        players_waiting: g.players_waiting,
        players_seated: g.players_seated,
        open_seats: g.open_seats,
        wait_time: g.estimated_wait_minutes,
        source: 'commander',
        is_commander_live: true,
        created_at: nowIso,
      });
    }
  }

  // Public upcoming/live Commander home games (address-redacted, 45-day active, public social page)
  const inactivityCutoffMs = nowMs - 45 * 24 * 60 * 60 * 1000;
  // A failed or truncated visibility read must never look like an unlinked group.
  const complete = Array.isArray(homeGroupSocialPages) && homeGroupSocialPages.length <= 100;
  if (!complete) markDegraded();
  const hiddenHomeGroupIds = new Set();
  for (const sp of complete ? homeGroupSocialPages : []) {
    if (sp && homeListingHidden(sp)) hiddenHomeGroupIds.add(String(sp.linked_entity_id));
  }
  const groupById = new Map();
  for (const g of complete ? homeGroupRows || [] : []) {
    if (!g || g.is_private || !g.is_active) continue;
    if (hiddenHomeGroupIds.has(String(g.id))) continue;
    const hasActivityMeta = Boolean(g.last_activity_at || g.created_at || g.visibility_override_until);
    if (hasActivityMeta) {
      const lastActMs = g.last_activity_at ? Date.parse(g.last_activity_at) : 0;
      const createdMs = g.created_at ? Date.parse(g.created_at) : 0;
      const overrideMs = g.visibility_override_until ? Date.parse(g.visibility_override_until) : 0;
      if (!(lastActMs >= inactivityCutoffMs || createdMs >= inactivityCutoffMs || overrideMs > nowMs)) {
        continue;
      }
    }
    groupById.set(String(g.id), g);
  }
  const homeGameVenues = [];
  const homeGamesFlat = [];
  for (const hg of upcomingHomeGames || []) {
    const grp = groupById.get(String(hg.group_id));
    if (!grp) continue; // private, hidden, stale, or inactive group — never emit
    const gameType = String(hg.game_type || grp.default_game_type || 'NLH').toUpperCase();
    const stakes = String(hg.stakes || grp.default_stakes || '');
    const label = formatGameLabel(gameType, stakes);
    const point = shieldPublicHomeGameAddress({venue_type:'home_game', latitude:grp.latitude, longitude:grp.longitude});
    const approxLat = point.latitude;
    const approxLng = point.longitude;
    const isLiveNow = ['in_progress', 'active'].includes(String(hg.status || '').toLowerCase());

    homeGameVenues.push({
      venue_id: null,
      home_group_id: grp.id,
      home_game_id: hg.id,
      venue_name: grp.name,
      bravo_slug: `commander-hg-${hg.id}`,
      venue_type: 'home_game',
      city: grp.city || null,
      state: grp.state || null,
      latitude: approxLat,
      longitude: approxLng,
      address: null,
      address_redacted: true,
      source: 'commander',
      is_commander_live: true,
      scheduled_date: hg.scheduled_date,
      start_time: hg.start_time || null,
      rsvp_yes: Number(hg.rsvp_yes || 0),
      max_players: Number(hg.max_players || 9),
      last_updated: nowIso,
      last_activity_updated: nowIso,
      age_minutes: 0,
      is_stale: false,
      is_simulated: false,
      live_count_known: true,
      tables_running_observed: isLiveNow ? 1 : 0,
      tables_running_simulated: 0,
      tables_running_total: isLiveNow ? 1 : 0,
      data_mode: 'live',
      games: [
        {
          game: hg.title || label,
          game_type: gameType,
          stakes,
          canonical: parseCanonicalCashGame(label, null),
          tables_running: isLiveNow ? 1 : 0,
          players_waiting: 0,
          rsvp_yes: Number(hg.rsvp_yes || 0),
          max_players: Number(hg.max_players || 9),
          source: 'commander',
          is_commander_live: true,
          is_simulated: false,
          observation_kind: 'observed',
          data_quality: 'commander_live',
          live_count_known: true,
          scraped_at: nowIso,
          age_minutes: 0,
        },
      ],
    });

    homeGamesFlat.push({
      id: `cmd-hg-${hg.id}`,
      venue_id: `hg-${grp.id}`,
      home_group_id: grp.id,
      home_game_id: hg.id,
      venue_name: grp.name,
      venue_type: 'home_game',
      city: grp.city || null,
      state: grp.state || null,
      address: null,
      address_redacted: true,
      game_type: gameType,
      stakes,
      title: hg.title || label,
      scheduled_date: hg.scheduled_date,
      start_time: hg.start_time || null,
      rsvp_yes: Number(hg.rsvp_yes || 0),
      max_players: Number(hg.max_players || 9),
      table_count: isLiveNow ? 1 : 0,
      source: 'commander',
      is_commander_live: true,
      created_at: nowIso,
    });
  }

  return { commanderVenues, commanderGamesFlat, homeGameVenues, homeGamesFlat, degraded };
}
