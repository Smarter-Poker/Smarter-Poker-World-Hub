/**
 * Authoritative Batched Live Club Snapshot Aggregator
 *
 * Single source of truth for live poker floor state across:
 *   - Club Commander venues (commander_tables, commander_table_sessions,
 *     commander_dealer_rotations, commander_waitlist, commander_tournaments,
 *     commander_high_hands, commander_venue_settings, venue_checkins)
 *   - Social-native club pages (club_live_games, club_game_seats)
 *   - Club Arena clubs (tables when linked_entity_type === 'club')
 *
 * Security & Privacy:
 *   - All Commander seated player names, waitlist player names, and dealer
 *     names are redacted server-side via redactName() to "First L." format.
 *   - Never exposes player_id, player_phone, email, or full last names from
 *     venue member tables.
 *   - Auto-excludes expired un-checked-in web waitlist entries (> 60 minutes).
 *   - All batch reads execute in parallel (zero N+1 queries).
 */

const ACTIVE_SESSION_STATUSES = ['active', 'paused', 'meal_break'];
const ACTIVE_WAITLIST_STATUSES = ['waiting', 'called'];
const ACTIVE_TOURNAMENT_STATUSES = [
    'running',
    'registering',
    'registration',
    'scheduled',
    'paused',
    'break',
    'hand_for_hand',
    'final_table',
];
const WEB_WAITLIST_EXPIRY_MS = 60 * 60 * 1000; // 60 minutes
export const MAX_ACTIVE_WEB_WAITLISTS = 3;

const SYNTHETIC_CLUB_PATTERNS = [
    /^Poker Club [0-9a-f]{6,}$/i,
    /^Crest Cert \d+/i,
    /^Test (Poker )?Club\b/i,
    /^QA[\s_-]+/i,
    /^Synthetic[\s_-]+/i,
];

/**
 * Identify synthetic, QA, sandbox, or certification club pages so they never
 * leak into public social media discovery feeds.
 */
export function isSyntheticTestClub(page) {
    if (!page || typeof page !== 'object') return false;
    if (page.is_test === true) return true;
    const meta = page.metadata && typeof page.metadata === 'object' ? page.metadata : null;
    if (meta && (meta.is_test === true || meta.sandbox === true || meta.synthetic === true)) {
        return true;
    }
    const name = String(page.name || '').trim();
    if (!name) return false;
    return SYNTHETIC_CLUB_PATTERNS.some((re) => re.test(name));
}

/**
 * Compute live tournament prize pool and overlay amount using real Commander columns.
 */
export function computeTournamentOverlay(tournament) {
    if (!tournament || typeof tournament !== 'object') {
        return { guaranteed_pool: 0, prize_pool: 0, overlay_amount: 0 };
    }
    const guaranteed = Math.max(0, Number(tournament.guaranteed_pool || 0));
    const entries = Math.max(0, Number(tournament.current_entries || 0));
    const buyin = Math.max(0, Number(tournament.buyin_amount || 0));
    const actual = Number(tournament.actual_prizepool || 0);
    const prizePool = actual > 0 ? actual : entries * buyin;
    const overlayAmount = guaranteed > 0 ? Math.max(0, guaranteed - prizePool) : 0;
    return {
        guaranteed_pool: guaranteed,
        prize_pool: prizePool,
        overlay_amount: overlayAmount,
    };
}

/**
 * Build a live High Hand ticker object from today's qualifying high hands.
 */
export function buildHighHandTicker(highHands, nowMs = Date.now()) {
    const list = Array.isArray(highHands) ? highHands : [];
    const active = list.find((h) => h && h.status !== 'voided' && h.status !== 'cancelled') || null;
    if (!active) return null;
    // Next 30-minute boundary for live countdown display
    const thirtyMinMs = 30 * 60 * 1000;
    const nextBoundaryMs = Math.ceil((nowMs + 1000) / thirtyMinMs) * thirtyMinMs;
    return {
        id: active.id || null,
        player_name: redactName(active.player_name),
        hand_description: active.hand_description || active.notes || active.hand_rank || 'Qualifying High Hand',
        prize_amount: active.prize_amount != null ? Number(active.prize_amount) : null,
        table_number: active.table_number ?? null,
        status: active.status || 'active',
        created_at: active.created_at || null,
        next_payout_at: new Date(nextBoundaryMs).toISOString(),
    };
}

/**
 * Extract safe, deduplicated Table Rule Tags (Bomb Pot, Double Board, Straddle,
 * Stand-Up, Must-Move, etc.) from Commander `commander_tables.features` and
 * `commander_games.settings`.
 */
export function extractClubTableRuleTags(table = null, game = null) {
    const raw = [];
    if (table && table.features) {
        if (Array.isArray(table.features)) {
            raw.push(...table.features);
        } else if (typeof table.features === 'object') {
            if (Array.isArray(table.features.rule_tags)) raw.push(...table.features.rule_tags);
            if (Array.isArray(table.features.tags)) raw.push(...table.features.tags);
        }
    }
    if (game && game.settings && typeof game.settings === 'object') {
        if (Array.isArray(game.settings.rule_tags)) raw.push(...game.settings.rule_tags);
        if (game.settings.bomb_pot) raw.push('Bomb Pot');
        if (game.settings.double_board) raw.push('Double Board');
        if (game.settings.straddle) raw.push('Straddle');
    }
    if (game && game.is_must_move) {
        raw.push('Must-Move');
    }
    const seen = new Set();
    const out = [];
    for (const item of raw) {
        const s = String(typeof item === 'object' ? (item?.label || item?.id || '') : item || '')
            .replace(/[<>{}[\]`~]/g, '')
            .trim()
            .slice(0, 36);
        if (!s) continue;
        const key = s.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(s);
        if (out.length >= 8) break;
    }
    return out;
}

/**
 * Resolve a public social_page by UUID, exact slug, OR computed canonical slug
 * (so slugless clubs like "Midway Union" resolve cleanly at /display/midway-union).
 */
export async function resolveSocialPageBySlugOrId(supabase, slugOrId, selectCols = 'id, name, slug, page_type, avatar_url, cover_url, location_city, location_state, is_public, linked_venue_id, linked_entity_type, linked_entity_id, metadata') {
    if (!supabase || typeof supabase.from !== 'function' || !slugOrId) return null;
    const raw = String(slugOrId).trim();
    if (!raw) return null;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw);
    if (isUuid) {
        const res = await safeQuery(() => supabase.from('social_pages').select(selectCols).eq('id', raw).maybeSingle(), null);
        if (res) return res;
    }
    const bySlug = await safeQuery(() => supabase.from('social_pages').select(selectCols).eq('slug', raw).maybeSingle(), null);
    if (bySlug) return bySlug;

    // Fallback: match computed canonical slug across public club/venue/charity pages (bounded)
    const normalizedTarget = raw.toLowerCase();
    const candidates = await safeQuery(() =>
        supabase
            .from('social_pages')
            .select(selectCols)
            .eq('is_public', true)
            .in('page_type', ['venue', 'club', 'charity'])
            .limit(120)
    );
    return (candidates || []).find((p) => resolveCanonicalClubSlug(p).toLowerCase() === normalizedTarget) || null;
}

/**
 * Pure helper to estimate waitlist wait time in minutes based on queue length
 * and number of running tables for that stake.
 */
export function estimateWaitMinutes(waitlistCount, tablesRunning = 0) {
    const wl = Number(waitlistCount);
    const tables = Number(tablesRunning);
    if (!Number.isFinite(wl) || wl <= 0) return 0;
    if (Number.isFinite(tables) && tables > 0) {
        return Math.min(180, Math.max(5, Math.round((wl * 15) / tables)));
    }
    // Forming list (0 running tables yet)
    return Math.min(120, Math.max(15, Math.round(wl * 10)));
}

/**
 * Resolve a canonical URL-safe slug for a club/page record, providing a clean
 * fallback for slugless clubs (e.g. "Midway Union" -> "midway-union").
 */
export function resolveCanonicalClubSlug(page) {
    if (!page || typeof page !== 'object') return '';
    if (page.slug && String(page.slug).trim()) {
        return String(page.slug).trim();
    }
    if (page.name && String(page.name).trim()) {
        const slugified = String(page.name)
            .toLowerCase()
            .trim()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '');
        if (slugified) return slugified;
    }
    if (page.id !== null && page.id !== undefined && String(page.id).trim()) {
        return String(page.id).trim();
    }
    return '';
}

/**
 * Build a reliable /hub/social-pages/<segment> href for a club page.
 */
export function resolveClubPageHref(page) {
    if (!page || typeof page !== 'object') return '/hub/social-pages';
    const segment = (page.slug && String(page.slug).trim())
        || (page.social_page_slug && String(page.social_page_slug).trim())
        || (page.social_page_id && String(page.social_page_id).trim())
        || (page.id && String(page.id).trim())
        || resolveCanonicalClubSlug(page);
    return segment ? `/hub/social-pages/${encodeURIComponent(segment)}` : '/hub/social-pages';
}

/**
 * Redact a full name to "First L." for public display surfaces.
 * Never exposes full last names.
 */
export function redactName(name) {
    if (!name || typeof name !== 'string' || !name.trim()) return 'Player';
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0];
    return `${parts[0]} ${parts[parts.length - 1].charAt(0).toUpperCase()}.`;
}

/**
 * Identify tournament tables so they are never mixed into the cash floor.
 */
export function isTournamentTable(table) {
    if (!table) return false;
    return (
        (table.mode || table.table_purpose || 'cash') === 'tournament' ||
        table.table_purpose === 'tournament' ||
        Boolean(table.tournament_id)
    );
}

/**
 * Normalize (game_type, stakes) into a stable grouping key so waitlists
 * and running tables align even when stakes have/omit '$' or NLH vs NLHE.
 */
export function normalizeGameKey(gameType, stakes) {
    const rawGame = String(gameType || 'NLH').trim().toUpperCase();
    const normGame = rawGame === 'NLHE' || rawGame === 'HOLDEM' || rawGame === 'NO LIMIT HOLDEM'
        ? 'NLH'
        : rawGame;
    const normStakes = String(stakes || '')
        .trim()
        .replace(/^\$/, '')
        .replace(/\s+/g, '');
    return `${normGame}::${normStakes}`;
}

export function formatGameLabel(gameType, stakes) {
    const g = String(gameType || 'NLH').trim().toUpperCase();
    const s = String(stakes || '').trim();
    if (!s) return g;
    const stakesDisplay = s.startsWith('$') ? s : `$${s}`;
    return `${g} ${stakesDisplay}`;
}

/**
 * Parse a positive integer Commander venue_id from a social_page or venue record.
 */
export function extractLinkedVenueId(page) {
    if (!page || typeof page !== 'object') return null;
    const raw =
        page.linked_venue_id ??
        page.metadata?.linked_venue_id ??
        (page.commander_enabled ? page.id : null);
    if (raw === null || raw === undefined || raw === '') return null;
    const parsed = parseInt(String(raw), 10);
    if (!Number.isFinite(parsed) || parsed <= 0 || String(parsed) !== String(raw).trim()) {
        return null;
    }
    return parsed;
}

/**
 * Determine whether a waitlist row is an expired un-checked-in web entry (> 60m).
 */
export function isExpiredWebWaitlistEntry(entry, nowMs = Date.now()) {
    if (!entry) return true;
    if (entry.expires_at) {
        const expMs = Date.parse(entry.expires_at);
        if (Number.isFinite(expMs) && expMs < nowMs) return true;
    }
    const method = String(entry.signup_method || entry.source || '').toLowerCase();
    const isWeb = method === 'web' || method === 'online' || method === 'app';
    if (!isWeb) return false;
    if (entry.checked_in_at) return false;
    const createdMs = Date.parse(entry.created_at || '');
    if (!Number.isFinite(createdMs)) return false;
    return nowMs - createdMs > WEB_WAITLIST_EXPIRY_MS;
}

async function safeQuery(fn, fallback = []) {
    try {
        const result = await fn();
        if (result && result.error) {
            return fallback;
        }
        return result?.data ?? fallback;
    } catch {
        return fallback;
    }
}

function startOfTodayIso(nowMs = Date.now()) {
    const d = new Date(nowMs);
    d.setUTCHours(0, 0, 0, 0);
    return d.toISOString();
}

function emptyLiveSummary(pageId, venueId = null, nowIso = new Date().toISOString()) {
    return {
        page_id: pageId,
        venue_id: venueId,
        source: venueId ? 'commander' : null,
        room_open: false,
        tables_running: 0,
        total_seated: 0,
        open_seats: 0,
        total_waiting: 0,
        checkins_24h: 0,
        games_summary: [],
        waitlists: [],
        active_tournaments_count: 0,
        high_hands_count: 0,
        updated_at: nowIso,
    };
}

function buildCommanderWaitlistGroups(waitlistRows, nowMs) {
    const valid = (waitlistRows || []).filter(
        (w) => ACTIVE_WAITLIST_STATUSES.includes(w.status) && !isExpiredWebWaitlistEntry(w, nowMs)
    );
    const byKey = new Map();
    for (const row of valid) {
        const key = normalizeGameKey(row.game_type, row.stakes);
        if (!byKey.has(key)) {
            byKey.set(key, {
                key,
                game_type: (row.game_type || 'NLH').toUpperCase(),
                stakes: row.stakes || '',
                label: formatGameLabel(row.game_type, row.stakes),
                players: [],
            });
        }
        const bucket = byKey.get(key);
        bucket.players.push({
            id: row.id,
            position: row.position || bucket.players.length + 1,
            player_name: redactName(row.player_name),
            status: row.status || 'waiting',
            created_at: row.created_at || null,
        });
    }
    return byKey;
}

function buildSummaryForEntities({
    pageId,
    venueId,
    cashTables,
    sessions,
    waitlistRows,
    tournaments,
    highHands,
    venueSetting,
    checkins24hCount,
    socialGames,
    socialSeatsByGame,
    arenaTables,
    nowMs,
}) {
    const nowIso = new Date(nowMs).toISOString();
    const wlByKey = buildCommanderWaitlistGroups(waitlistRows, nowMs);

    // Count sessions per table_number
    const sessionsByTable = new Map();
    for (const s of sessions || []) {
        const tn = s.table_number;
        if (tn === null || tn === undefined) continue;
        if (!sessionsByTable.has(tn)) sessionsByTable.set(tn, []);
        sessionsByTable.get(tn).push(s);
    }

    // Group games_summary by normalized game key
    const groupMap = new Map();
    const ensureGroup = (gameType, stakes, source) => {
        const key = normalizeGameKey(gameType, stakes);
        if (!groupMap.has(key)) {
            groupMap.set(key, {
                key,
                game_type: String(gameType || 'NLH').toUpperCase(),
                stakes: String(stakes || ''),
                label: formatGameLabel(gameType, stakes),
                tables_running: 0,
                seated_count: 0,
                max_seats: 0,
                open_seats: 0,
                waitlist_count: 0,
                forming: false,
                source,
            });
        }
        return groupMap.get(key);
    };

    let tablesRunning = 0;
    let totalSeated = 0;
    let openSeats = 0;

    // 1. Commander cash tables
    for (const t of cashTables || []) {
        const maxSeats = Number(t.max_seats) || 9;
        const seated = (sessionsByTable.get(t.table_number) || []).length;
        const open = Math.max(0, maxSeats - seated);
        tablesRunning += 1;
        totalSeated += seated;
        openSeats += open;
        const grp = ensureGroup(t.game_type, t.stakes, 'commander');
        grp.tables_running += 1;
        grp.seated_count += seated;
        grp.max_seats += maxSeats;
        grp.open_seats += open;
    }

    // Attach Commander waitlist counts (including forming games with 0 running tables)
    let totalWaiting = 0;
    const waitlists = [];
    for (const [key, wl] of wlByKey.entries()) {
        const count = wl.players.length;
        totalWaiting += count;
        const grp = ensureGroup(wl.game_type, wl.stakes, 'commander');
        grp.waitlist_count += count;
        if (grp.tables_running === 0) grp.forming = true;
        waitlists.push({
            key,
            game_type: wl.game_type,
            stakes: wl.stakes,
            label: wl.label,
            count,
            tables_running: grp.tables_running,
            estimated_wait_minutes: estimateWaitMinutes(count, grp.tables_running),
            forming: grp.tables_running === 0,
            source: 'commander',
            players: wl.players,
        });
    }

    // 2. Social-native club_live_games
    for (const g of socialGames || []) {
        const seats = socialSeatsByGame.get(g.id) || [];
        const seatedSeats = seats.filter((s) => s.status !== 'waitlist');
        const wlSeats = seats
            .filter((s) => s.status === 'waitlist')
            .sort((a, b) => (a.waitlist_position || 0) - (b.waitlist_position || 0));
        const maxSeats = Number(g.max_seats) || 9;
        const seated = seatedSeats.length;
        const open = Math.max(0, maxSeats - seated);
        const wlCount = wlSeats.length;
        const isRunning = g.status === 'running' || seated > 0;
        if (isRunning) tablesRunning += 1;
        totalSeated += seated;
        openSeats += open;
        totalWaiting += wlCount;

        const grp = ensureGroup(g.game_type || 'NLH', g.stakes || '', 'social');
        if (isRunning) grp.tables_running += 1;
        grp.seated_count += seated;
        grp.max_seats += maxSeats;
        grp.open_seats += open;
        grp.waitlist_count += wlCount;
        if (grp.tables_running === 0 && wlCount > 0) grp.forming = true;

        if (wlCount > 0) {
            waitlists.push({
                key: `${grp.key}::social::${g.id}`,
                game_id: g.id,
                game_type: grp.game_type,
                stakes: grp.stakes,
                label: g.game_name || grp.label,
                count: wlCount,
                tables_running: isRunning ? 1 : 0,
                estimated_wait_minutes: estimateWaitMinutes(wlCount, isRunning ? 1 : 0),
                forming: !isRunning,
                source: 'social',
                players: wlSeats.map((s, idx) => ({
                    id: s.id,
                    position: s.waitlist_position || idx + 1,
                    player_name: redactName(s.player_name),
                    status: 'waiting',
                    created_at: s.created_at || null,
                })),
            });
        }
    }

    // 3. Club Arena tables
    for (const at of arenaTables || []) {
        const maxSeats = Number(at.max_players) || 9;
        const seated = Number(at.current_players) || 0;
        const open = Math.max(0, maxSeats - seated);
        const stakesStr = at.stakes || (at.small_blind && at.big_blind ? `${at.small_blind}/${at.big_blind}` : '');
        tablesRunning += 1;
        totalSeated += seated;
        openSeats += open;
        const grp = ensureGroup(at.game_type || 'NLH', stakesStr, 'club_arena');
        grp.tables_running += 1;
        grp.seated_count += seated;
        grp.max_seats += maxSeats;
        grp.open_seats += open;
    }

    const gamesSummary = Array.from(groupMap.values())
        .map((grp) => ({
            ...grp,
            estimated_wait_minutes: estimateWaitMinutes(grp.waitlist_count, grp.tables_running),
        }))
        .sort((a, b) => {
            if (b.tables_running !== a.tables_running) return b.tables_running - a.tables_running;
            if (b.waitlist_count !== a.waitlist_count) return b.waitlist_count - a.waitlist_count;
            return a.label.localeCompare(b.label);
        });

    const hasCommander = (cashTables || []).length > 0 || (waitlistRows || []).length > 0 || Boolean(venueId);
    const hasSocial = (socialGames || []).length > 0;
    const hasArena = (arenaTables || []).length > 0;
    const source =
        hasCommander && hasSocial
            ? 'hybrid'
            : hasCommander
              ? 'commander'
              : hasArena
                ? 'club_arena'
                : hasSocial
                  ? 'social'
                  : null;

    const activeTournamentsCount = (tournaments || []).length;
    const highHandsCount = (highHands || []).filter(
        (hh) => !['voided', 'cancelled', 'rejected'].includes(String(hh?.status || '').toLowerCase())
    ).length;
    const roomOpen =
        venueSetting?.room_open === true ||
        tablesRunning > 0 ||
        totalWaiting > 0 ||
        activeTournamentsCount > 0;

    return {
        page_id: pageId,
        venue_id: venueId || null,
        source,
        room_open: roomOpen,
        tables_running: tablesRunning,
        total_seated: totalSeated,
        open_seats: openSeats,
        total_waiting: totalWaiting,
        checkins_24h: checkins24hCount || 0,
        games_summary: gamesSummary,
        waitlists,
        active_tournaments_count: activeTournamentsCount,
        high_hands_count: highHandsCount,
        updated_at: nowIso,
    };
}

/**
 * Batch-fetch live club snapshots for an array of social_pages (or venue objects).
 * Executes all database queries in parallel with zero N+1 round trips.
 *
 * @param {object} supabase - Supabase server client
 * @param {Array<object>} pages - Array of social_page rows
 * @param {object} [options] - Optional { nowMs }
 * @returns {Promise<Map<string, object>>} Map keyed by page.id (or String(page.page_id))
 */
/**
 * Live means now. A seat, a waitlist name or a dealer push older than this is
 * not shown to players as live play, whatever its status says. 2026-12-07: a
 * real room's public page showed 96 "seated" sessions and 19 waitlist names
 * from February 28 as games running right now, because nothing ever ended them
 * and the public read trusted the status alone. Staff screens still show the
 * room's own records; only the public live view applies this horizon.
 */
export const LIVE_FLOOR_FRESH_MS = 24 * 60 * 60 * 1000;

/** Keep the cash tables that are live now: a fresh seat, or an open Commander game on them. */
export function liveCashTables(tables, freshSessions, openGameTableIds = new Set(), openGameIds = new Set()) {
    const seatedTables = new Set((freshSessions || []).map((s) => s && s.table_number).filter((n) => n !== null && n !== undefined));
    return (tables || []).filter((t) => t && (
        seatedTables.has(t.table_number)
        || openGameTableIds.has(String(t.id))
        || (t.current_game_id && openGameIds.has(String(t.current_game_id)))
    ));
}

export async function fetchLiveSnapshotsForPages(supabase, pages, options = {}) {
    const result = new Map();
    if (!supabase || typeof supabase.from !== 'function' || !Array.isArray(pages) || pages.length === 0) {
        return result;
    }

    const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const todayIso = startOfTodayIso(nowMs);
    const twentyFourHoursAgoIso = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
    const freshSinceIso = new Date(nowMs - LIVE_FLOOR_FRESH_MS).toISOString();

    const normalizedPages = pages
        .filter((p) => p && (p.id || p.page_id))
        .map((p) => ({
            raw: p,
            id: String(p.id || p.page_id),
            venueId: extractLinkedVenueId(p),
            clubId: p.linked_entity_type === 'club' && p.linked_entity_id ? String(p.linked_entity_id) : null,
        }));

    if (normalizedPages.length === 0) return result;

    const pageIds = [...new Set(normalizedPages.map((p) => p.id))];
    const venueIds = [...new Set(normalizedPages.map((p) => p.venueId).filter(Boolean))];
    const venueIdStrings = venueIds.map(String);
    const clubIds = [...new Set(normalizedPages.map((p) => p.clubId).filter(Boolean))];

    const [
        cmdTables,
        cmdSessions,
        cmdWaitlist,
        cmdTournaments,
        cmdHighHands,
        cmdSettings,
        recentCheckins,
        socialGames,
        arenaTables,
    ] = await Promise.all([
        venueIds.length > 0
            ? safeQuery(() =>
                  supabase
                      .from('commander_tables')
                      .select('id, venue_id, table_number, table_name, max_seats, status, mode, table_purpose, game_type, stakes, tournament_id')
                      .in('venue_id', venueIds.slice(0, 100))
                      .eq('status', 'in_use')
                      .limit(1000)
              )
            : Promise.resolve([]),

        venueIds.length > 0
            ? safeQuery(() =>
                  supabase
                      .from('commander_table_sessions')
                      .select('id, venue_id, table_number, seat_number, player_name, started_at, status, time_allocated_minutes, time_added_minutes')
                      .in('venue_id', venueIds.slice(0, 100))
                      .in('status', ['active', 'paused', 'meal_break'])
                      .gte('started_at', freshSinceIso)
                      .limit(2000)
              )
            : Promise.resolve([]),

        venueIds.length > 0
            ? safeQuery(() =>
                  supabase
                      .from('commander_waitlist')
                      .select('id, venue_id, game_type, stakes, player_name, status, signup_method, created_at, checked_in_at, position')
                      .in('venue_id', venueIds.slice(0, 100))
                      .in('status', ['waiting', 'called'])
                      .gte('created_at', freshSinceIso)
                      .order('created_at', { ascending: true })
                      .limit(2000)
              )
            : Promise.resolve([]),

        venueIds.length > 0
            ? safeQuery(() =>
                  supabase
                      .from('commander_tournaments')
                      .select('id, venue_id, name, tournament_type, buyin_amount, buyin_fee, scheduled_start, status, current_entries, max_entries, guaranteed_pool, actual_prizepool, players_remaining, current_level, level_time_remaining, late_reg_open, late_registration_levels, broadcast_to_smarter, settings')
                      .in('venue_id', venueIds.slice(0, 100))
                      .is('settings->>test_batch', null)
                      .in('status', ['running', 'registering', 'registration', 'scheduled', 'paused', 'break', 'hand_for_hand', 'final_table'])
                      .order('scheduled_start', { ascending: true })
                      .limit(500)
              )
            : Promise.resolve([]),

        venueIds.length > 0
            ? safeQuery(() =>
                  supabase
                      .from('commander_high_hands')
                      .select('id, venue_id, player_name, hand_rank, cards, notes, prize_amount, table_number, status, created_at')
                      .in('venue_id', venueIds.slice(0, 100))
                      .gte('created_at', todayIso)
                      .order('created_at', { ascending: false })
                      .limit(200)
              )
            : Promise.resolve([]),

        venueIds.length > 0
            ? safeQuery(() =>
                  supabase
                      .from('commander_venue_settings')
                      .select('venue_id, room_open, venue_type, show_player_names_on_display')
                      .in('venue_id', venueIds.slice(0, 100))
                      .limit(500)
              )
            : Promise.resolve([]),

        venueIdStrings.length > 0
            ? safeQuery(() =>
                  supabase
                      .from('venue_checkins')
                      .select('venue_id, user_id, created_at')
                      .in('venue_id', venueIdStrings.slice(0, 100))
                      .gte('created_at', twentyFourHoursAgoIso)
                      .limit(2000)
              )
            : Promise.resolve([]),

        pageIds.length > 0
            ? safeQuery(() =>
                  supabase
                      .from('club_live_games')
                      .select('id, page_id, game_name, game_type, stakes, max_seats, status, table_number, notes, started_at, created_at')
                      .in('page_id', pageIds.slice(0, 100))
                      .in('status', ['open', 'running'])
                      .limit(500)
              )
            : Promise.resolve([]),

        clubIds.length > 0
            ? safeQuery(() =>
                  supabase
                      .from('tables')
                      .select('id, club_id, name, game_type, stakes, small_blind, big_blind, max_players, current_players, status')
                      .in('club_id', clubIds.slice(0, 100))
                      .in('status', ['active', 'running', 'open', 'playing'])
                      .limit(500)
              )
            : Promise.resolve([]),
    ]);

    // Fetch club_game_seats in one batch if any social games exist
    const socialGameIds = (socialGames || []).map((g) => g.id).filter(Boolean);
    const socialSeats =
        socialGameIds.length > 0
            ? await safeQuery(() =>
                  supabase
                      .from('club_game_seats')
                      .select('id, game_id, seat_number, player_id, player_name, status, waitlist_position')
                      .in('game_id', socialGameIds.slice(0, 100))
                      .limit(1000)
              )
            : [];

    // Index all datasets by venue_id / page_id / club_id / game_id
    const tablesByVenue = new Map();
    for (const t of cmdTables || []) {
        if (isTournamentTable(t)) continue;
        const vid = Number(t.venue_id);
        if (!tablesByVenue.has(vid)) tablesByVenue.set(vid, []);
        tablesByVenue.get(vid).push(t);
    }

    const sessionsByVenue = new Map();
    for (const s of cmdSessions || []) {
        const vid = Number(s.venue_id);
        if (!sessionsByVenue.has(vid)) sessionsByVenue.set(vid, []);
        sessionsByVenue.get(vid).push(s);
    }

    for (const [vid, list] of tablesByVenue) {
        tablesByVenue.set(vid, liveCashTables(list, sessionsByVenue.get(vid) || []));
    }

    const waitlistByVenue = new Map();
    for (const w of cmdWaitlist || []) {
        const vid = Number(w.venue_id);
        if (!waitlistByVenue.has(vid)) waitlistByVenue.set(vid, []);
        waitlistByVenue.get(vid).push(w);
    }

    const tourneysByVenue = new Map();
    for (const tr of cmdTournaments || []) {
        if (tr?.broadcast_to_smarter === false || tr?.settings?.is_test_data === true || tr?.settings?.test_batch != null) continue;
        const { settings: _s, ...pubTr } = tr;
        const vid = Number(pubTr.venue_id);
        if (!tourneysByVenue.has(vid)) tourneysByVenue.set(vid, []);
        tourneysByVenue.get(vid).push(pubTr);
    }

    const highHandsByVenue = new Map();
    for (const hh of cmdHighHands || []) {
        if (['voided', 'cancelled', 'rejected'].includes(String(hh?.status || '').toLowerCase())) continue;
        const vid = Number(hh.venue_id);
        if (!highHandsByVenue.has(vid)) highHandsByVenue.set(vid, []);
        highHandsByVenue.get(vid).push(hh);
    }

    const settingsByVenue = new Map();
    for (const st of cmdSettings || []) {
        settingsByVenue.set(Number(st.venue_id), st);
    }

    const checkinsByVenue = new Map();
    for (const ci of recentCheckins || []) {
        const vid = parseInt(String(ci.venue_id), 10);
        if (!Number.isFinite(vid)) continue;
        if (!checkinsByVenue.has(vid)) checkinsByVenue.set(vid, new Set());
        checkinsByVenue.get(vid).add(ci.user_id || `${vid}-${checkinsByVenue.get(vid).size}`);
    }

    const socialGamesByPage = new Map();
    for (const g of socialGames || []) {
        const pid = String(g.page_id);
        if (!socialGamesByPage.has(pid)) socialGamesByPage.set(pid, []);
        socialGamesByPage.get(pid).push(g);
    }

    const socialSeatsByGame = new Map();
    for (const s of socialSeats || []) {
        if (!socialSeatsByGame.has(s.game_id)) socialSeatsByGame.set(s.game_id, []);
        socialSeatsByGame.get(s.game_id).push(s);
    }

    const arenaTablesByClub = new Map();
    for (const at of arenaTables || []) {
        const cid = String(at.club_id);
        if (!arenaTablesByClub.has(cid)) arenaTablesByClub.set(cid, []);
        arenaTablesByClub.get(cid).push(at);
    }

    for (const item of normalizedPages) {
        const vid = item.venueId;
        const summary = buildSummaryForEntities({
            pageId: item.id,
            venueId: vid,
            cashTables: vid ? tablesByVenue.get(vid) || [] : [],
            sessions: vid ? sessionsByVenue.get(vid) || [] : [],
            waitlistRows: vid ? waitlistByVenue.get(vid) || [] : [],
            tournaments: vid ? tourneysByVenue.get(vid) || [] : [],
            highHands: vid ? highHandsByVenue.get(vid) || [] : [],
            venueSetting: vid ? settingsByVenue.get(vid) || null : null,
            checkins24hCount: vid ? checkinsByVenue.get(vid)?.size || 0 : 0,
            socialGames: socialGamesByPage.get(item.id) || [],
            socialSeatsByGame,
            arenaTables: item.clubId ? arenaTablesByClub.get(item.clubId) || [] : [],
            nowMs,
        });
        result.set(item.id, summary || emptyLiveSummary(item.id, vid, nowIso));
    }

    return result;
}

/**
 * Fetch complete live floor detail for a single club page or Commander venue.
 * Merges Commander tables + social-native club_live_games + Club Arena tables
 * (never lets a stale club_live_games row hide active Commander tables).
 * Redacts all Commander seated players, waitlist names, and dealer names to "First L.".
 */
export async function fetchLiveClubFloorDetail(supabase, page, options = {}) {
    const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const todayIso = startOfTodayIso(nowMs);
    const twentyFourHoursAgoIso = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
    const freshSinceIso = new Date(nowMs - LIVE_FLOOR_FRESH_MS).toISOString();

    const pageId = page?.id ? String(page.id) : null;
    const venueId = extractLinkedVenueId(page);
    const clubId = page?.linked_entity_type === 'club' && page?.linked_entity_id ? String(page.linked_entity_id) : null;

    if (!supabase || typeof supabase.from !== 'function') {
        return {
            games: [],
            waitlists: [],
            summary: emptyLiveSummary(pageId, venueId, nowIso),
            high_hands: [],
            active_tournaments: [],
            room_open: false,
            source: venueId ? 'commander' : null,
            venue_id: venueId,
            venue_type: 'texas',
            show_player_names: true,
            checkins_24h: 0,
        };
    }

    const [
        socialGames,
        cmdTables,
        cmdSessions,
        cmdRotations,
        cmdWaitlist,
        cmdTournaments,
        cmdHighHands,
        cmdSettingsRows,
        recentCheckins,
        arenaTables,
        cmdGames,
        cmdJackpots,
    ] = await Promise.all([
        pageId
            ? safeQuery(() =>
                  supabase
                      .from('club_live_games')
                      .select('*')
                      .eq('page_id', pageId)
                      .in('status', ['open', 'running'])
                      .order('created_at', { ascending: false })
                      .limit(100)
              )
            : Promise.resolve([]),

        venueId
            ? safeQuery(() =>
                  supabase
                      .from('commander_tables')
                      .select('id, venue_id, table_number, table_name, max_seats, status, mode, table_purpose, game_type, stakes, tournament_id, features, current_game_id')
                      .eq('venue_id', venueId)
                      .eq('status', 'in_use')
                      .order('table_number', { ascending: true })
                      .limit(100)
              )
            : Promise.resolve([]),

        venueId
            ? safeQuery(() =>
                  supabase
                      .from('commander_table_sessions')
                      .select('id, table_number, seat_number, player_name, member_id, started_at, status, time_allocated_minutes, time_added_minutes')
                      .eq('venue_id', venueId)
                      .in('status', ['active', 'paused', 'meal_break'])
                      .gte('started_at', freshSinceIso)
                      .order('seat_number', { ascending: true })
                      .limit(500)
              )
            : Promise.resolve([]),

        venueId
            ? safeQuery(() =>
                  supabase
                      .from('commander_dealer_rotations')
                      .select('table_number, dealer_name, started_at')
                      .eq('venue_id', venueId)
                      .is('ended_at', null)
                      .gte('started_at', freshSinceIso)
                      .order('started_at', { ascending: false })
                      .limit(500)
              )
            : Promise.resolve([]),

        venueId
            ? safeQuery(() =>
                  supabase
                      .from('commander_waitlist')
                      .select('id, venue_id, game_type, stakes, player_name, status, signup_method, created_at, checked_in_at, position, notes')
                      .eq('venue_id', venueId)
                      .in('status', ['waiting', 'called'])
                      .gte('created_at', freshSinceIso)
                      .order('created_at', { ascending: true })
                      .limit(500)
              )
            : Promise.resolve([]),

        venueId
            ? safeQuery(() =>
                  supabase
                      .from('commander_tournaments')
                      .select('id, venue_id, name, tournament_type, buyin_amount, buyin_fee, scheduled_start, status, current_entries, max_entries, guaranteed_pool, actual_prizepool, players_remaining, current_level, level_time_remaining, late_reg_open, late_registration_levels, broadcast_to_smarter, settings')
                      .eq('venue_id', venueId)
                      .is('settings->>test_batch', null)
                      .in('status', ['running', 'registering', 'registration', 'scheduled', 'paused', 'break', 'hand_for_hand', 'final_table'])
                      .order('scheduled_start', { ascending: true })
                      .limit(50)
              )
            : Promise.resolve([]),

        venueId
            ? safeQuery(() =>
                  supabase
                      .from('commander_high_hands')
                      .select('id, venue_id, player_name, hand_rank, cards, notes, prize_amount, table_number, status, created_at')
                      .eq('venue_id', venueId)
                      .gte('created_at', todayIso)
                      .order('created_at', { ascending: false })
                      .limit(20)
              )
            : Promise.resolve([]),

        venueId
            ? safeQuery(() =>
                  supabase
                      .from('commander_venue_settings')
                      .select('venue_id, room_open, venue_type, show_player_names_on_display, club_logo_url, desk_customization')
                      .eq('venue_id', venueId)
                      .limit(1)
              )
            : Promise.resolve([]),

        venueId
            ? safeQuery(() =>
                  supabase
                      .from('venue_checkins')
                      .select('venue_id, user_id, created_at')
                      .eq('venue_id', String(venueId))
                      .gte('created_at', twentyFourHoursAgoIso)
                      .limit(500)
              )
            : Promise.resolve([]),

        clubId
            ? safeQuery(() =>
                  supabase
                      .from('tables')
                      .select('id, club_id, name, game_type, stakes, small_blind, big_blind, max_players, current_players, status')
                      .eq('club_id', clubId)
                      .in('status', ['active', 'running', 'open', 'playing'])
                      .limit(500)
              )
            : Promise.resolve([]),

        venueId
            ? safeQuery(() =>
                  supabase
                      .from('commander_games')
                      .select('id, table_id, is_must_move, parent_game_id, settings, status, created_at')
                      .eq('venue_id', venueId)
                      .in('status', ['waiting', 'running'])
                      .order('created_at', { ascending: false })
                      .limit(100)
              )
            : Promise.resolve([]),

        venueId
            ? safeQuery(() =>
                  supabase
                      .from('commander_progressive_jackpots')
                      .select('id, name, current_amount, seed_amount, status')
                      .eq('venue_id', venueId)
                      .eq('status', 'active')
                      .limit(20)
              )
            : Promise.resolve([]),
    ]);

    const cmdGameFreshCutoffMs = nowMs - LIVE_FLOOR_FRESH_MS;
    const cmdGameById = new Map();
    const cmdGameByTableId = new Map();
    for (const cg of cmdGames || []) {
        if (!cg) continue;
        const tsRaw = cg.created_at;
        if (tsRaw) {
            const tsMs = Date.parse(tsRaw);
            if (Number.isFinite(tsMs) && tsMs < cmdGameFreshCutoffMs) continue;
        }
        if (cg.id) cmdGameById.set(String(cg.id), cg);
        if (cg.table_id) cmdGameByTableId.set(String(cg.table_id), cg);
    }
    const progressiveJackpots = (cmdJackpots || [])
        .filter((j) => j && String(j.status || 'active').toLowerCase() === 'active')
        .map((j) => ({
            id: j.id,
            name: j.name || 'Bad Beat Jackpot',
            current_amount: Number(j.current_amount ?? j.seed_amount ?? 0),
        }))
        .sort((a, b) => b.current_amount - a.current_amount);

    const venueSetting = Array.isArray(cmdSettingsRows) ? cmdSettingsRows[0] || null : cmdSettingsRows || null;
    const venueType = venueSetting?.venue_type || 'texas';
    const showPlayerNames = venueSetting?.show_player_names_on_display !== false;
    const clubLogoUrl =
        venueSetting?.club_logo_url ||
        venueSetting?.desk_customization?.logoUrl ||
        page?.avatar_url ||
        null;

    // Fetch active tournament entries (seated tables + live chip stacks) when tournaments are running/registering
    const activeTournamentIds = (cmdTournaments || []).map((tr) => tr?.id).filter(Boolean);
    const cmdTournamentEntries =
        venueId && activeTournamentIds.length > 0
            ? await safeQuery(() =>
                  supabase
                      .from('commander_tournament_entries')
                      .select('id, tournament_id, player_id, player_name, table_number, seat_number, current_chips, status')
                      // in-list: bounded by active tournaments (<= 50)
                      .in('tournament_id', activeTournamentIds.slice(0, 50))
                      .in('status', ['registered', 'seated', 'active'])
                      .order('table_number', { ascending: true, nullsFirst: false })
                      .order('seat_number', { ascending: true, nullsFirst: false })
                      .limit(1500)
              )
            : [];

    // Batch-hydrate player photos/avatars for BOTH Commander cash sessions AND tournament entries (zero N+1)
    const cmdMemberIds = [
        ...new Set((cmdSessions || []).map((s) => s?.member_id).filter(Boolean)),
    ];
    const cmdMemberPhotoMap = new Map();
    const cmdMemberUserMap = new Map();
    if (cmdMemberIds.length > 0) {
        const memberRows = await safeQuery(() =>
            supabase
                .from('commander_members')
                .select('id, user_id, photo_url')
                // in-list: bounded to 300 member ids
                .in('id', cmdMemberIds.slice(0, 300))
                .limit(300)
        );
        for (const m of memberRows || []) {
            if (!m || !m.id) continue;
            if (m.photo_url) cmdMemberPhotoMap.set(String(m.id), m.photo_url);
            if (m.user_id) cmdMemberUserMap.set(String(m.id), String(m.user_id));
        }
    }
    const cmdProfileUserIds = [
        ...new Set([
            ...Array.from(cmdMemberUserMap.values()),
            ...(cmdTournamentEntries || []).map((e) => e?.player_id).filter(Boolean).map(String),
        ]),
    ];
    const cmdProfileAvatarMap = new Map();
    if (cmdProfileUserIds.length > 0) {
        const profRows = await safeQuery(() =>
            supabase
                .from('profiles')
                .select('id, avatar_url')
                // in-list: bounded to 300 profile ids
                .in('id', cmdProfileUserIds.slice(0, 300))
                .limit(300)
        );
        for (const p of profRows || []) {
            if (p && p.id && p.avatar_url) cmdProfileAvatarMap.set(String(p.id), p.avatar_url);
        }
    }
    const resolveCmdAvatar = (memberId, playerId = null) => {
        const mKey = memberId ? String(memberId) : null;
        const uKey = (playerId ? String(playerId) : null) || (mKey ? cmdMemberUserMap.get(mKey) : null);
        return (mKey && cmdMemberPhotoMap.get(mKey)) || (uKey && cmdProfileAvatarMap.get(uKey)) || null;
    };

    // Fetch club_game_seats + avatars for social-native games
    const socialGameIds = (socialGames || []).map((g) => g.id).filter(Boolean);
    let socialSeats = [];
    let socialProfilePicMap = {};
    if (socialGameIds.length > 0) {
        socialSeats = await safeQuery(() =>
            supabase
                .from('club_game_seats')
                .select('*')
                .in('game_id', socialGameIds.slice(0, 100))
                .order('seat_number', { ascending: true, nullsFirst: false })
                .limit(500)
        );
        const socialPlayerIds = [...new Set(socialSeats.map((s) => s.player_id).filter(Boolean))];
        if (socialPlayerIds.length > 0) {
            const profiles = await safeQuery(() =>
                supabase.from('profiles').select('id, avatar_url').in('id', socialPlayerIds.slice(0, 150)).limit(200)
            );
            for (const p of profiles || []) {
                socialProfilePicMap[p.id] = p.avatar_url || null;
            }
        }
    }

    const socialSeatsByGame = new Map();
    for (const s of socialSeats || []) {
        if (!socialSeatsByGame.has(s.game_id)) socialSeatsByGame.set(s.game_id, []);
        socialSeatsByGame.get(s.game_id).push(s);
    }

    // Dealer rotation map (most recent active rotation per table_number)
    const dealerRotationMap = {};
    for (const r of cmdRotations || []) {
        if (r.dealer_name && r.table_number !== null && r.table_number !== undefined && dealerRotationMap[r.table_number] === undefined) {
            dealerRotationMap[r.table_number] = r.dealer_name;
        }
    }

    const cashTables = liveCashTables(
        (cmdTables || []).filter((t) => !isTournamentTable(t)),
        cmdSessions,
        new Set([...cmdGameByTableId.keys()]),
        new Set([...cmdGameById.keys()]),
    );
    const wlByKey = buildCommanderWaitlistGroups(cmdWaitlist, nowMs);

    // Map Commander cash tables
    const commanderGames = cashTables.map((t) => {
        const tableSessions = (cmdSessions || []).filter((s) => s.table_number === t.table_number);
        const rawDealerName = dealerRotationMap[t.table_number] || null;
        const dealerName = rawDealerName && rawDealerName.trim() ? redactName(rawDealerName) : null;
        const gameKey = normalizeGameKey(t.game_type, t.stakes);
        const wlGroup = wlByKey.get(gameKey);

        const mappedSessions = tableSessions.map((s) => {
            const totalAllocatedSeconds = ((s.time_allocated_minutes || 0) + (s.time_added_minutes || 0)) * 60;
            const elapsedSeconds = s.started_at ? Math.max(0, Math.floor((nowMs - Date.parse(s.started_at)) / 1000)) : 0;
            const timeRemaining = Math.max(0, totalAllocatedSeconds - elapsedSeconds);
            return {
                seat_number: s.seat_number,
                player_name: showPlayerNames ? redactName(s.player_name) : 'Seated Player',
                started_at: s.started_at,
                status: s.status || 'active',
                time_allocated_minutes: s.time_allocated_minutes || 0,
                time_added_minutes: s.time_added_minutes || 0,
                time_remaining: timeRemaining,
                elapsed_seconds: elapsedSeconds,
                is_low: timeRemaining <= 900 && timeRemaining > 0,
                is_critical: timeRemaining <= 300 && timeRemaining > 0,
                is_expired: totalAllocatedSeconds > 0 && timeRemaining <= 0,
            };
        });

        const mappedSeats = tableSessions
            .filter((s) => s.seat_number !== null && s.seat_number !== undefined)
            .map((s) => ({
                id: s.id,
                game_id: t.id,
                seat_number: s.seat_number,
                player_name: s.player_name ? (showPlayerNames ? redactName(s.player_name) : 'Seated Player') : null,
                player_id: null,
                avatar_url: resolveCmdAvatar(s.member_id, null),
                status: s.status === 'meal_break' ? 'meal_break' : 'reserved',
            }));

        const startedAt = tableSessions.reduce((earliest, s) => {
            if (!s.started_at) return earliest;
            return !earliest || s.started_at < earliest ? s.started_at : earliest;
        }, null);

        const tableName = t.table_name || `Table ${t.table_number}`;
        const maxSeats = Number(t.max_seats) || 9;
        const linkedCmdGame =
            (t.current_game_id && cmdGameById.get(String(t.current_game_id))) ||
            cmdGameByTableId.get(String(t.id)) ||
            null;
        const ruleTags = extractClubTableRuleTags(t, linkedCmdGame);

        return {
            id: t.id,
            venue_id: venueId,
            game_name: formatGameLabel(t.game_type || 'NLH', t.stakes || ''),
            game_type: (t.game_type || 'NLH').toUpperCase(),
            stakes: t.stakes || '',
            max_seats: maxSeats,
            max_players: maxSeats,
            current_players: mappedSeats.length,
            player_count: mappedSeats.length,
            open_seats: Math.max(0, maxSeats - mappedSeats.length),
            status: 'running',
            started_at: startedAt,
            source: 'commander',
            table_number: tableName,
            raw_table_number: t.table_number,
            is_must_move: Boolean(linkedCmdGame?.is_must_move),
            rule_tags: ruleTags,
            seats: mappedSeats,
            seated_count: mappedSeats.length,
            waitlist_count: wlGroup ? wlGroup.players.length : 0,
            estimated_wait_minutes: estimateWaitMinutes(
                wlGroup ? wlGroup.players.length : 0,
                cashTables.filter((ct) => normalizeGameKey(ct.game_type, ct.stakes) === gameKey).length || 1
            ),
            waitlist_players: wlGroup ? wlGroup.players : [],
            dealer_name: dealerName,
            venue_type: venueType,
            sessions: mappedSessions,
        };
    });

    // Map social-native club_live_games (with redacted player names)
    const enrichedSocialGames = (socialGames || []).map((g) => {
        const seats = (socialSeatsByGame.get(g.id) || []).map((s) => ({
            ...s,
            player_name: redactName(s.player_name),
            avatar_url: s.player_id ? socialProfilePicMap[s.player_id] || null : null,
        }));
        const seatedSeats = seats.filter((s) => s.status !== 'waitlist');
        const wlSeats = seats
            .filter((s) => s.status === 'waitlist')
            .sort((a, b) => (a.waitlist_position || 0) - (b.waitlist_position || 0));
        const maxSeats = Number(g.max_seats) || 9;
        return {
            ...g,
            source: 'social',
            max_seats: maxSeats,
            max_players: maxSeats,
            current_players: seatedSeats.length,
            player_count: seatedSeats.length,
            open_seats: Math.max(0, maxSeats - seatedSeats.length),
            seats,
            seated_count: seatedSeats.length,
            waitlist_count: wlSeats.length,
            estimated_wait_minutes: estimateWaitMinutes(wlSeats.length, g.status === 'running' ? 1 : 0),
            waitlist_players: wlSeats.map((s, idx) => ({
                id: s.id,
                position: s.waitlist_position || idx + 1,
                player_name: redactName(s.player_name),
                status: 'waiting',
                created_at: s.created_at || null,
            })),
        };
    });

    // Hydrate redacted seated players for displayed Club Arena tables (bounded batch)
    const arenaDisplayLimit = Number.isFinite(options.arenaDisplayLimit) && options.arenaDisplayLimit > 0
        ? Math.min(500, Math.floor(options.arenaDisplayLimit))
        : 100;
    const displayedArenaTables = (arenaTables || []).slice(0, arenaDisplayLimit);
    const arenaTableIds = displayedArenaTables.map((at) => at.id).filter(Boolean);
    const arenaSeatsByTable = new Map();
    if (arenaTableIds.length > 0) {
        const [liveTableSeats, fallbackClubSeats] = await Promise.all([
            safeQuery(() =>
                supabase
                    .from('table_seats')
                    .select('id, table_id, user_id, seat_number, left_at')
                    // in-list: bounded by displayedArenaTables (<= 100)
                    .in('table_id', arenaTableIds.slice(0, 100))
                    .is('left_at', null)
                    .limit(1000)
            ),
            safeQuery(() =>
                supabase
                    .from('club_game_seats')
                    .select('id, game_id, seat_number, player_id, player_name, status')
                    // in-list: bounded by displayedArenaTables (<= 100)
                    .in('game_id', arenaTableIds.slice(0, 100))
                    .neq('status', 'waitlist')
                    .limit(1000)
            ),
        ]);

        const arenaUserIds = [
            ...new Set([
                ...(liveTableSeats || []).map((s) => s.user_id).filter(Boolean),
                ...(fallbackClubSeats || []).map((s) => s.player_id).filter(Boolean),
            ]),
        ];
        const arenaProfileMap = new Map();
        if (arenaUserIds.length > 0) {
            const arenaProfiles = await safeQuery(() =>
                supabase
                    .from('profiles')
                    .select('id, full_name, display_name, username, avatar_url')
                    // in-list: bounded to 200 player profiles
                    .in('id', arenaUserIds.slice(0, 200))
                    .limit(200)
            );
            for (const p of arenaProfiles || []) {
                if (p && p.id) arenaProfileMap.set(String(p.id), p);
            }
        }

        for (const s of liveTableSeats || []) {
            if (!s || !s.table_id) continue;
            const tid = String(s.table_id);
            const prof = s.user_id ? arenaProfileMap.get(String(s.user_id)) : null;
            const rawName = prof?.full_name || prof?.display_name || prof?.username || 'Player';
            if (!arenaSeatsByTable.has(tid)) arenaSeatsByTable.set(tid, []);
            arenaSeatsByTable.get(tid).push({
                id: s.id,
                game_id: s.table_id,
                seat_number: s.seat_number,
                player_name: redactName(rawName),
                player_id: null,
                avatar_url: prof?.avatar_url || null,
                status: 'reserved',
            });
        }
        for (const s of fallbackClubSeats || []) {
            if (!s || !s.game_id) continue;
            const tid = String(s.game_id);
            const existing = arenaSeatsByTable.get(tid) || [];
            if (existing.some((x) => Number(x.seat_number) === Number(s.seat_number))) continue;
            const prof = s.player_id ? arenaProfileMap.get(String(s.player_id)) : null;
            const rawName = prof?.full_name || prof?.display_name || prof?.username || s.player_name || 'Player';
            existing.push({
                id: s.id,
                game_id: s.game_id,
                seat_number: s.seat_number,
                player_name: redactName(rawName),
                player_id: null,
                avatar_url: prof?.avatar_url || null,
                status: s.status || 'reserved',
            });
            arenaSeatsByTable.set(tid, existing);
        }
    }

    // Map Club Arena tables (display slice; summary uses ALL arenaTables up to 500)
    const enrichedArenaTables = displayedArenaTables.map((at) => {
        const maxSeats = Number(at.max_players) || 9;
        const hydratedSeats = arenaSeatsByTable.get(String(at.id)) || [];
        const seated = Math.max(Number(at.current_players) || 0, hydratedSeats.length);
        const stakesStr = at.stakes || (at.small_blind && at.big_blind ? `${at.small_blind}/${at.big_blind}` : '');
        return {
            id: at.id,
            club_id: at.club_id,
            game_name: at.name || formatGameLabel(at.game_type || 'NLH', stakesStr),
            game_type: String(at.game_type || 'NLH').toUpperCase(),
            stakes: stakesStr,
            max_seats: maxSeats,
            max_players: maxSeats,
            current_players: seated,
            player_count: seated,
            open_seats: Math.max(0, maxSeats - seated),
            status: 'running',
            source: 'club_arena',
            table_number: at.name || 'Club Arena Table',
            seats: hydratedSeats,
            seated_count: seated,
            waitlist_count: 0,
            waitlist_players: [],
            dealer_name: null,
        };
    });

    // Merge Commander tables FIRST, then social-native games, then Club Arena tables
    const mergedGames = [...commanderGames, ...enrichedSocialGames, ...enrichedArenaTables];

    // Check-in count (distinct users in last 24h)
    const uniqueCheckins = new Set((recentCheckins || []).map((c) => c.user_id || c.created_at));
    const checkins24h = uniqueCheckins.size;

    const cleanCmdTournaments = (cmdTournaments || [])
        .filter((tr) => tr?.broadcast_to_smarter !== false && tr?.settings?.is_test_data !== true && tr?.settings?.test_batch == null)
        .map(({ settings: _s, ...pubTr }) => pubTr);
    const validCmdHighHands = (cmdHighHands || []).filter(
        (hh) => !['voided', 'cancelled', 'rejected'].includes(String(hh?.status || '').toLowerCase())
    );

    const summary = buildSummaryForEntities({
        pageId,
        venueId,
        cashTables,
        sessions: cmdSessions,
        waitlistRows: cmdWaitlist,
        tournaments: cleanCmdTournaments,
        highHands: validCmdHighHands,
        venueSetting,
        checkins24hCount: checkins24h,
        socialGames,
        socialSeatsByGame,
        arenaTables,
        nowMs,
    });

    const redactedHighHands = validCmdHighHands.map((hh) => ({
        id: hh.id,
        player_name: redactName(hh.player_name),
        hand_description: hh.hand_description || hh.notes || hh.hand_rank || null,
        cards: hh.cards || null,
        table_number: hh.table_number ?? null,
        prize_amount: hh.prize_amount ?? null,
        status: hh.status || 'active',
        created_at: hh.created_at || null,
    }));

    const tournamentTablesAll = (cmdTables || []).filter((t) => isTournamentTable(t));
    const entriesByTournament = new Map();
    for (const entry of cmdTournamentEntries || []) {
        if (!entry || !entry.tournament_id) continue;
        const tid = String(entry.tournament_id);
        if (!entriesByTournament.has(tid)) entriesByTournament.set(tid, []);
        entriesByTournament.get(tid).push(entry);
    }

    const highHandTicker = buildHighHandTicker(redactedHighHands, nowMs);
    const enrichedTournaments = cleanCmdTournaments.map((tr) => {
        const overlay = computeTournamentOverlay(tr);
        const trEntries = entriesByTournament.get(String(tr.id)) || [];
        const trTablesMeta = tournamentTablesAll.filter(
            (t) => t.tournament_id && String(t.tournament_id) === String(tr.id)
        );
        const tableMetaByNum = new Map();
        for (const tm of trTablesMeta) {
            if (tm.table_number != null) tableMetaByNum.set(Number(tm.table_number), tm);
        }

        const seatsByTableNum = new Map();
        const unassignedPlayers = [];
        for (const e of trEntries) {
            const chipsNum = Number(e.current_chips);
            const seatItem = {
                id: e.id,
                seat_number: e.seat_number != null ? Number(e.seat_number) : null,
                player_name: e.player_name ? (showPlayerNames ? redactName(e.player_name) : 'Seated Player') : 'Seated Player',
                player_id: null,
                avatar_url: resolveCmdAvatar(null, e.player_id),
                current_chips: Number.isFinite(chipsNum) && chipsNum > 0 ? Math.round(chipsNum) : null,
                status: e.status || 'seated',
            };
            const tNum = Number(e.table_number);
            if (Number.isFinite(tNum) && tNum > 0 && seatItem.seat_number != null && seatItem.seat_number > 0) {
                if (!seatsByTableNum.has(tNum)) seatsByTableNum.set(tNum, []);
                seatsByTableNum.get(tNum).push(seatItem);
            } else {
                unassignedPlayers.push(seatItem);
            }
        }

        const tableNums = [
            ...new Set([
                ...Array.from(tableMetaByNum.keys()),
                ...Array.from(seatsByTableNum.keys()),
            ]),
        ].sort((a, b) => a - b);

        const liveTables = tableNums.map((tNum) => {
            const tm = tableMetaByNum.get(tNum) || null;
            const tableSeats = (seatsByTableNum.get(tNum) || []).sort((a, b) => (a.seat_number || 0) - (b.seat_number || 0));
            const maxSeats = Number(tm?.max_seats) || 9;
            const rawDealer = dealerRotationMap[tNum] || null;
            return {
                id: tm?.id || `${tr.id}-t${tNum}`,
                tournament_id: tr.id,
                table_number: tm?.table_name || `Table ${tNum}`,
                raw_table_number: tNum,
                max_seats: maxSeats,
                seated_count: tableSeats.length,
                open_seats: Math.max(0, maxSeats - tableSeats.length),
                dealer_name: rawDealer && rawDealer.trim() ? redactName(rawDealer) : null,
                seats: tableSeats,
            };
        });

        const totalSeatedInTourney = liveTables.reduce((sum, lt) => sum + lt.seated_count, 0);

        return {
            ...tr,
            prize_pool: overlay.prize_pool,
            overlay_amount: overlay.overlay_amount,
            live_tables: liveTables,
            total_seated: totalSeatedInTourney,
            unassigned_players: unassignedPlayers.slice(0, 60),
        };
    });

    // Interest signals ("Request A Game Tonight") & waitlist fairness transparency
    const validCmdWaitlist = (cmdWaitlist || []).filter(
        (w) => ACTIVE_WAITLIST_STATUSES.includes(w.status) && !isExpiredWebWaitlistEntry(w, nowMs)
    );
    const interestMap = new Map();
    let checkedInWlCount = 0;
    for (const w of validCmdWaitlist) {
        if (w.checked_in_at) checkedInWlCount += 1;
        if (String(w.notes || '').startsWith('INTEREST_SIGNAL')) {
            const key = normalizeGameKey(w.game_type, w.stakes);
            if (!interestMap.has(key)) {
                interestMap.set(key, {
                    key,
                    game_type: String(w.game_type || 'NLH').toUpperCase(),
                    stakes: String(w.stakes || ''),
                    label: formatGameLabel(w.game_type, w.stakes),
                    count: 0,
                    ready_to_launch: false,
                });
            }
            const item = interestMap.get(key);
            item.count += 1;
            item.ready_to_launch = item.count >= 5;
        }
    }
    const interestSignals = Array.from(interestMap.values()).sort((a, b) => b.count - a.count);
    const waitlistFairness = {
        total_active: validCmdWaitlist.length,
        checked_in_count: checkedInWlCount,
        web_pending_count: Math.max(0, validCmdWaitlist.length - checkedInWlCount),
        checked_in_priority_pct: validCmdWaitlist.length > 0 ? Math.round((checkedInWlCount / validCmdWaitlist.length) * 100) : 100,
    };

    const summaryWithPromos = {
        ...summary,
        high_hand_ticker: highHandTicker,
        progressive_jackpots: progressiveJackpots,
        max_tournament_overlay: enrichedTournaments.reduce((mx, t) => Math.max(mx, Number(t.overlay_amount || 0)), 0),
    };

    const latestActivityMs = [
        ...mergedGames.map((g) => Date.parse(g.updated_at || g.started_at || g.created_at || '')),
        ...(summary.waitlists || []).map((w) => Date.parse(w.updated_at || w.created_at || '')),
        ...enrichedTournaments.map((t) => Date.parse(t.updated_at || t.scheduled_start || '')),
    ].reduce((max, ms) => (Number.isFinite(ms) && ms > max ? ms : max), 0);

    return {
        games: mergedGames,
        waitlists: summary.waitlists,
        summary: summaryWithPromos,
        high_hands: redactedHighHands,
        high_hand_ticker: highHandTicker,
        progressive_jackpots: progressiveJackpots,
        active_tournaments: enrichedTournaments,
        interest_signals: interestSignals,
        waitlist_fairness: waitlistFairness,
        room_open: summary.room_open,
        source: summary.source,
        venue_id: venueId,
        venue_type: venueType,
        club_logo_url: clubLogoUrl,
        show_player_names: showPlayerNames,
        checkins_24h: checkins24h,
        arena_tables_total: (arenaTables || []).length,
        arena_tables_displayed: displayedArenaTables.length,
        updated_at: latestActivityMs > 0 ? new Date(latestActivityMs).toISOString() : null,
    };
}

/**
 * Batch-hydrate Poker Near Me venue records with live Commander floor summaries
 * and linked social_page_id / social_page_slug in parallel with zero N+1.
 *
 * @param {object} supabase - Supabase server client
 * @param {Array<object>} venues - Array of venue rows (numeric poker_venues.id)
 * @param {object} [options] - Optional { nowMs }
 * @returns {Promise<{ liveByVenueId: Map<string, object>, socialByVenueId: Map<string, { id: string, slug: string | null }> }>}
 */
export async function fetchLiveSummariesForVenues(supabase, venues, options = {}) {
    const liveByVenueId = new Map();
    const socialByVenueId = new Map();
    if (!supabase || typeof supabase.from !== 'function' || !Array.isArray(venues) || venues.length === 0) {
        return { liveByVenueId, socialByVenueId };
    }

    const numericIds = [
        ...new Set(
            venues
                .filter((v) => v && /^\d+$/.test(String(v.id ?? '')))
                .map((v) => parseInt(String(v.id), 10))
                .filter((id) => Number.isFinite(id) && id > 0)
        ),
    ];
    if (numericIds.length === 0) return { liveByVenueId, socialByVenueId };

    // Fetch linked social pages in bounded chunks of 100
    const socialPages = [];
    for (let i = 0; i < numericIds.length; i += 100) {
        const chunk = numericIds.slice(i, i + 100).map(String);
        const rows = await safeQuery(() =>
            supabase
                .from('social_pages')
                .select('id, slug, name, linked_venue_id, linked_entity_type, linked_entity_id, is_public')
                // in-list: bounded chunk of <= 100 venue IDs
                .in('linked_venue_id', chunk)
                .eq('is_public', true)
                .limit(200)
        );
        socialPages.push(...(rows || []));
    }
    for (const sp of socialPages) {
        if (!sp || !sp.linked_venue_id) continue;
        const vidKey = String(sp.linked_venue_id);
        if (!socialByVenueId.has(vidKey)) {
            socialByVenueId.set(vidKey, {
                id: sp.id,
                slug: sp.slug || resolveCanonicalClubSlug(sp) || null,
            });
        }
    }

    // Hydrate Commander venues in bounded batches of 100
    const commanderVenues = venues.filter((v) => v && (v.commander_enabled === true || socialByVenueId.has(String(v.id))));
    const syntheticPages = commanderVenues
        .filter((v) => /^\d+$/.test(String(v.id ?? '')))
        .map((v) => {
            const linked = socialByVenueId.get(String(v.id));
            return {
                id: linked?.id || `venue-${v.id}`,
                linked_venue_id: parseInt(String(v.id), 10),
                commander_enabled: true,
            };
        });

    for (let i = 0; i < syntheticPages.length; i += 100) {
        const batch = syntheticPages.slice(i, i + 100);
        const snapMap = await fetchLiveSnapshotsForPages(supabase, batch, options);
        for (const page of batch) {
            const snap = snapMap.get(String(page.id));
            if (snap) {
                liveByVenueId.set(String(page.linked_venue_id), snap);
            }
        }
    }

    return { liveByVenueId, socialByVenueId };
}
