/**
 * API: /api/poker/live-tables
 * Returns live table data from Smarter.Poker Intelligence.
 * Refresh cadence is driven by the daemons: pokeratlas-live-daemon 15 min,
 * bravo-live-daemon 30 min (SCRAPE_INTERVAL=1800). The response reports the
 * ACTUAL age of the newest row rather than a hardcoded freshness promise.
 *
 * DEDUP LAYERS (v2.0 — Pipeline Remediation):
 *   Layer 1: Batch-aware — only latest scrape_batch_id per source wins
 *   Layer 2: Cross-source alias merge — Bravo "Bellagio" + PA "Bellagio Hotel & Casino" → single venue
 *   Layer 3: Evidence priority; current observed data wins over current
 *            modeled data, and stale counts yield to current evidence
 *   Layer 4: Game-name dedup — first occurrence per venue wins (ordered by timestamp desc)
 *
 * PROVENANCE: rows written by bravo-simulator-daemon.py carry
 * scrape_batch_id LIKE 'sim-%'. They are MODELLED, not scraped. They are
 * tagged is_simulated on every game, never counted as live tables, never
 * allowed to purge real PokerAtlas rows, and counted separately in metadata.
 *
 * Query params:
 *   ?venue=slug       — Filter by specific bravo_slug
 *   ?search=term      — Search venue names (fuzzy ilike)
 *   ?list=true        — Return venue name list only (for search dropdown)
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import {
  matchesCanonicalGameFilter,
  parseCanonicalCashGame,
} from '../../../src/lib/poker-near-me/gameTaxonomy.mjs';
import { resolveStateAbbrev } from '../../../src/lib/poker-near-me/venueQueryHelpers.mjs';
import allVenuesSnapshot from '../../../data/poker-venue-directory-snapshot.json';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import {
  normalizeForMatch,
  normalizeVenueName,
  resolveVenueName,
} from '../../../src/lib/poker-near-me/venueMatching';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import {
  PNM_TRUTH_CONTRACT_VERSION,
  activityRowBasis,
  activityRowWins,
  isCurrentActivityRow,
  latestActivityRowsByVenueAndBasis,
} from '../../../src/lib/poker-near-me/dataTruth';
import { operatorRows } from '../../../src/lib/poker-near-me/operatorRows.server.mjs';
import { fetchCommanderLiveBridge } from '../../../src/lib/poker-near-me/commanderBridge.mjs';
import { withSavedListings } from '../../../src/lib/poker-near-me/listingsBackup.mjs';
import { PICK_DAYS, roomsThatMiss } from '../../../src/lib/poker-near-me/pickAnswers.mjs';
import { LEARN_DAYS, learnedScales } from '../../../src/lib/poker-near-me/learnedTables.mjs';
import { SHUT_WORDS, estimateBasis, usualTablesThroughTheDay, usualWeek, withUsualTables } from '../../../src/lib/poker-near-me/usualTables.mjs';

// Decode HTML entities and fix pipe separators in venue names
function cleanVenueName(str) {
    if (!str || typeof str !== 'string') return str || '';
    let result = str.replace(/&amp;amp;/gi, '&amp;');
    result = result
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/g, "'")
        .replace(/&#x27;/g, "'")
        .replace(/&#x2F;/g, '/');
    result = result.replace(/\|/g, ' ');
    result = result.replace(/\s{2,}/g, ' ').trim();
    return result;
}

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('poker/live-tables');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

// POLICY: Never drop data just because the scraper is down.
// Retain rows up to 24 hours, but ALWAYS tell the client how old they are.
const MAX_AGE_MS = 24 * 60 * 60 * 1000;          // 24 hours — last known data always shows
const STALE_THRESHOLD_MS = 3 * 60 * 60 * 1000;   // 3 hours — after this, flagged is_stale

// Supabase project-level cap is 1000 rows per query; .limit(n>1000) is
// silently truncated. Paginate with .range() instead (same pattern as
// events-calendar.js / daily-tournaments.js).
const PAGE_SIZE = 1000;
const MAX_PAGES = 50; // 50,000-row safety ceiling

/**
 * Fetch every row for a query by paging with .range().
 * `buildQuery` must return a FRESH query builder on each call.
 * Returns { rows, error, truncated } — truncated:true means the page
 * ceiling was hit and the result set is incomplete (never silent).
 */
async function fetchAllPages(buildQuery) {
    let rows = [];
    for (let page = 0; page < MAX_PAGES; page++) {
        const { data, error } = await buildQuery().range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
        if (error) return { rows, error, truncated: false };
        if (!data || data.length === 0) return { rows, error: null, truncated: false };
        rows = rows.concat(data);
        if (data.length < PAGE_SIZE) return { rows, error: null, truncated: false };
    }
    // Filled every page — more rows almost certainly exist beyond the ceiling.
    console.warn(`[live-tables] Result set hit the ${MAX_PAGES * PAGE_SIZE}-row page ceiling; response is TRUNCATED`);
    return { rows, error: null, truncated: true };
}

const SNAPSHOT_VENUES = Array.isArray(allVenuesSnapshot)
  ? allVenuesSnapshot
  : (allVenuesSnapshot?.venues || []);
const VENUE_META_BY_ID = new Map();
const VENUE_META_BY_SLUG = new Map();
const VENUE_META_BY_NORM = new Map();
const VENUE_META_BY_CORE = new Map();
const _coreNameCounts = new Map();
for (const sv of SNAPSHOT_VENUES) {
  if (!sv || sv.id == null) continue;
  VENUE_META_BY_ID.set(String(sv.id), sv);
  for (const rawSlug of [sv.pokeratlas_slug, sv.slug]) {
    if (!rawSlug) continue;
    const low = String(rawSlug).toLowerCase();
    VENUE_META_BY_SLUG.set(low, sv);
    if (!low.startsWith('pa-')) VENUE_META_BY_SLUG.set(`pa-${low}`, sv);
  }
  if (sv.name) {
    for (const nm of [normalizeForMatch(sv.name), normalizeForMatch(resolveVenueName(sv.name))]) {
      if (nm && !VENUE_META_BY_NORM.has(nm)) VENUE_META_BY_NORM.set(nm, sv);
    }
    const core = normalizeVenueName(sv.name);
    if (core) _coreNameCounts.set(core, (_coreNameCounts.get(core) || 0) + 1);
  }
}
for (const sv of SNAPSHOT_VENUES) {
  if (!sv || sv.id == null || !sv.name) continue;
  const core = normalizeVenueName(sv.name);
  if (core && _coreNameCounts.get(core) === 1 && !VENUE_META_BY_CORE.has(core)) {
    VENUE_META_BY_CORE.set(core, sv);
  }
}

function resolveSnapshotMetaForLiveVenue(v) {
  if (!v) return null;
  if (v.venue_id != null && VENUE_META_BY_ID.has(String(v.venue_id))) {
    return VENUE_META_BY_ID.get(String(v.venue_id));
  }
  const slugKey = String(v.bravo_slug || '').toLowerCase();
  if (slugKey) {
    if (VENUE_META_BY_SLUG.has(slugKey)) return VENUE_META_BY_SLUG.get(slugKey);
    const strippedSlug = slugKey.replace(/^pa-/, '');
    if (strippedSlug && VENUE_META_BY_SLUG.has(strippedSlug)) return VENUE_META_BY_SLUG.get(strippedSlug);
  }
  const rawName = v.venue_name || '';
  const nameKey = normalizeForMatch(rawName);
  if (nameKey && VENUE_META_BY_NORM.has(nameKey)) return VENUE_META_BY_NORM.get(nameKey);
  const aliasKey = normalizeForMatch(resolveVenueName(rawName));
  if (aliasKey && VENUE_META_BY_NORM.has(aliasKey)) return VENUE_META_BY_NORM.get(aliasKey);
  const coreKey = normalizeVenueName(rawName);
  if (coreKey && VENUE_META_BY_CORE.has(coreKey)) return VENUE_META_BY_CORE.get(coreKey);
  return null;
}

// Rooms that report their own count keep it; every other listed room gets the estimate.
// What players reported, read at most every five minutes. Without it every room keeps its plain estimate.
let playerReports = { at: 0, rows: [] };
// Rooms closed now. The directory above is saved at each release, and a room that closed since must not show tables.
let shutRooms = new Map();
async function readShutRooms(supabase) {
  const { data, error } = await supabase.from('poker_venues').select('id, hours')
    .or(SHUT_WORDS.map((words) => `hours.ilike.*${words}*`).join(',')).limit(500);
  if (!error && Array.isArray(data)) shutRooms = new Map(data.map((room) => [String(room.id), room.hours]));
}
async function recentPlayerReports(supabase, now) {
  if (now - playerReports.at < 5 * 60 * 1000) return playerReports.rows;
  const shut = readShutRooms(supabase).catch(() => {});
  const { data, error } = await supabase.from('live_games').select('venue_id, user_id, stakes, game_type, table_count, created_at')
    .gte('created_at', new Date(now - LEARN_DAYS * 86400000).toISOString()).order('created_at', { ascending: false }).limit(1000);
  await shut;
  playerReports = { at: now, rows: error ? playerReports.rows : data || [] };
  return playerReports.rows;
}
// Rooms where the players we sent found no game. Unreadable answers keep the last list and never hide a room on their own.
let missing = { at: 0, rooms: new Set() };
async function roomsPlayersMissed(supabase, now) {
  if (now - missing.at < 5 * 60 * 1000) return missing.rooms;
  const { data, error } = await supabase.from('pnm_pick_answers').select('venue_id, user_id, was_running, created_at')
    .gte('answered_on', new Date(now - PICK_DAYS * 86400000).toISOString().slice(0, 10)).order('created_at', { ascending: false }).limit(1000);
  missing = { at: now, rooms: error ? missing.rooms : roomsThatMiss(data) };
  return missing.rooms;
}
const withLearned = (scales) => (row) => {
  const room = resolveSnapshotMetaForLiveVenue(row);
  const id = String(room?.id);
  if (!room || !(id in scales || shutRooms.has(id))) return room;
  return { ...room, ...(id in scales && { usual_scale: scales[id] }), ...(shutRooms.has(id) && { hours: shutRooms.get(id) }) };
};

function estimateListedRooms(rows, reports, now, scales = {}) {
  const reporting = new Set(reports.map((row) => String(row.venue_id ?? resolveSnapshotMetaForLiveVenue(row)?.id ?? '')));
  return withUsualTables(rows, withLearned(scales), now, (_row, room) => reporting.has(String(room.id)));
}

function parseBoundingBox(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const parts = raw.split(',').map((s) => Number(s.trim()));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return null;
  const [west, south, east, north] = parts;
  if (south < -90 || north > 90 || west < -180 || east > 180 || south > north || west > east) return null;
  return { west, south, east, north };
}

const LT_ROUTE_CACHE_TTL_MS = 15 * 1000;
const ltRouteCache = new Map();

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!applyRateLimit(req, res, LIMITS.read)) return;

  try {
    const supabase = getSupabase();
    const safeParam = (v) => Array.isArray(v) ? v[0] : v;
    const venue = safeParam(req.query.venue);
    const search = safeParam(req.query.search);
    const list = safeParam(req.query.list);
    const stateParam = safeParam(req.query.state);
    const gameParam = safeParam(req.query.game);
    const venueIdParam = safeParam(req.query.venue_id);
    const limitParam = safeParam(req.query.limit);
    const bboxParam = safeParam(req.query.bbox);
    const compactParam = safeParam(req.query.compact);
    const countsOnlyParam = safeParam(req.query.countsOnly);
    const parsedState = stateParam ? resolveStateAbbrev(stateParam) : null;
    if (stateParam !== undefined && String(stateParam).trim() !== '' && !parsedState) {
      res.setHeader('Cache-Control', 'private, no-store');
      return res.status(400).json({ error: 'Invalid state parameter' });
    }
    const parsedBbox = bboxParam !== undefined && String(bboxParam).trim() !== ''
      ? parseBoundingBox(String(bboxParam).trim())
      : null;
    if (bboxParam !== undefined && String(bboxParam).trim() !== '' && !parsedBbox) {
      res.setHeader('Cache-Control', 'private, no-store');
      return res.status(400).json({ error: 'Invalid bbox parameter (expected west,south,east,north)' });
    }
    if (venueIdParam !== undefined && String(venueIdParam).trim() !== '' && (!/^\d{1,12}$/.test(String(venueIdParam).trim()) || Number(String(venueIdParam).trim()) < 1)) {
      res.setHeader('Cache-Control', 'private, no-store');
      return res.status(400).json({ error: 'Invalid venue_id parameter (must be positive numeric)' });
    }
    let parsedLimit = null;
    if (limitParam !== undefined && String(limitParam).trim() !== '') {
      const rawLim = String(limitParam).trim();
      if (!/^\d+$/.test(rawLim) || parseInt(rawLim, 10) < 1) {
        res.setHeader('Cache-Control', 'private, no-store');
        return res.status(400).json({ error: 'Invalid limit parameter (must be positive integer)' });
      }
      parsedLimit = Math.min(500, parseInt(rawLim, 10));
    }
    const compactMode = compactParam === '1' || compactParam === 'true';
    const countsOnlyMode = countsOnlyParam === '1' || countsOnlyParam === 'true';
    const weekMode = safeParam(req.query.week) === '1';
    const targetVenueMeta = venueIdParam && /^\d+$/.test(String(venueIdParam).trim())
      ? VENUE_META_BY_ID.get(String(venueIdParam).trim()) || null
      : null;

    const ltCacheKey = (req.method === 'GET' || req.method === 'HEAD') && !req.query._rt
      ? JSON.stringify([
          list === 'true' ? 1 : 0,
          venue || '',
          search || '',
          parsedState || '',
          gameParam || '',
          venueIdParam || '',
          parsedLimit ?? '',
          parsedBbox ? `${parsedBbox.west},${parsedBbox.south},${parsedBbox.east},${parsedBbox.north}` : '',
          compactMode ? 1 : 0,
          countsOnlyMode ? 1 : 0,
          weekMode ? 1 : 0,
        ])
      : null;
    if (ltCacheKey && ltRouteCache.has(ltCacheKey)) {
      const cached = ltRouteCache.get(ltCacheKey);
      if (Math.abs(Date.now() - cached.time) < LT_ROUTE_CACHE_TTL_MS) {
        if (countsOnlyMode && !req.query?._rt) {
          res.setHeader('Cache-Control', 'public, max-age=15, s-maxage=30, stale-while-revalidate=60');
          res.setHeader('CDN-Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');
          res.setHeader('Vercel-CDN-Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');
        } else {
          res.setHeader('Cache-Control', 'private, no-store, max-age=0');
        }
        res.setHeader('Vary', 'Accept-Encoding');
        if (cached.etag) {
          res.setHeader('ETag', cached.etag);
          const inmEarly = String(req.headers?.['if-none-match'] || '').trim();
          if (inmEarly && inmEarly === cached.etag && typeof res.end === 'function') {
            return res.status(304).end();
          }
        }
        if (req.method === 'HEAD' && typeof res.end === 'function') {
          return res.status(200).end();
        }
        return res.status(200).json(cached.payload);
      }
      ltRouteCache.delete(ltCacheKey);
    }

    // Mode 1: Return searchable venue list (name + slug only)
    if (list === 'true') {
      // Apply the SAME retention window as Mode 2 so the dropdown cannot offer
      // venues whose only rows are days old (selecting one returned an empty view).
      let listNow = Date.now();
      const listCutoffIso = new Date(listNow - MAX_AGE_MS).toISOString();
      const { rows, error, truncated } = await fetchAllPages(() => supabase
        .from('venue_live_tables')
        .select('id, bravo_slug, venue_name, game_name, runs_schedule, scrape_timestamp, scrape_batch_id, source, data_quality, observation_kind')
        .gte('scrape_timestamp', listCutoffIso)
        .lte('scrape_timestamp', new Date(listNow).toISOString())
        .order('venue_name')
        .order('id', { ascending: true }));

      if (error) {
        console.warn('Live tables list error:', error);
        res.setHeader('Cache-Control', 'private, no-store');
        return res.status(500).json({ error: 'Database query failed' });
      }
      if (truncated) {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(503).json({
          error: 'Live table directory exceeded the safe query window',
          venues: [],
          truncated: true,
        });
      }

      // Summarize every retained basis for a venue. A stale observation must
      // not make a fresh modeled row look live, and it must not hide catalog
      // identity in the search list.
      const liveRooms = await operatorRows(supabase, VENUE_META_BY_ID, {}).catch(() => []);
      listNow = Date.now();
      const { rows: listed } = await withSavedListings(supabase, rows, { nowMs: listNow, since: listCutoffIso }).catch(() => ({ rows }));
      const bySlug = new Map();
      const learned = learnedScales(await recentPlayerReports(supabase, listNow).catch(() => []), listed, resolveSnapshotMetaForLiveVenue);
      for (const row of [...liveRooms, ...estimateListedRooms(listed, liveRooms, listNow, learned)]) {
        if (!row.bravo_slug) continue;
        const basis = activityRowBasis(row);
        if (basis === 'unqualified') continue;
        const isCurrent = isCurrentActivityRow(row, {
          now: listNow,
          maxCurrentAgeMs: STALE_THRESHOLD_MS,
        });
        const existing = bySlug.get(row.bravo_slug);
        if (!existing) {
          bySlug.set(row.bravo_slug, {
            slug: row.bravo_slug,
            name: resolveVenueName(cleanVenueName(row.venue_name)),
            _hasCurrentObserved: basis === 'observed' && isCurrent,
            _hasCurrentEstimated: basis === 'estimated' && isCurrent,
            _hasCatalog: basis === 'catalog',
            _hasRetainedActivity: basis === 'observed' || basis === 'estimated',
          });
        } else {
          if (basis === 'observed' && isCurrent) existing._hasCurrentObserved = true;
          if (basis === 'estimated' && isCurrent) existing._hasCurrentEstimated = true;
          if (basis === 'catalog') existing._hasCatalog = true;
          if (basis === 'observed' || basis === 'estimated') existing._hasRetainedActivity = true;
        }
      }
      const venues = Array.from(bySlug.values()).map((item) => {
        const dataMode = item._hasCurrentObserved
          ? (item._hasCurrentEstimated ? 'mixed' : 'live')
          : item._hasCurrentEstimated
            ? 'estimated'
            : item._hasCatalog
              ? 'catalog'
              : 'none';
        return {
          slug: item.slug,
          name: item.name,
          data_mode: dataMode,
          is_simulated: dataMode === 'estimated',
          has_simulated_data: item._hasCurrentEstimated,
          has_catalog_data: item._hasCatalog,
          live_count_known: item._hasCurrentObserved || item._hasCurrentEstimated,
          is_stale: item._hasRetainedActivity
            && !item._hasCurrentObserved
            && !item._hasCurrentEstimated,
        };
      });

      res.setHeader('Cache-Control', liveRooms.length ? 'private, no-store' : 'public, s-maxage=300, stale-while-revalidate=600');
      res.setHeader('Vary', 'Accept-Encoding');
      const listBody = { venues, truncated, rows_scanned: rows.length };
      const rawList = JSON.stringify(listBody);
      let lh1 = 0x811c9dc5;
      let lh2 = 5381;
      for (let i = 0; i < rawList.length; i += 1) {
        const c = rawList.charCodeAt(i);
        lh1 = Math.imul(lh1 ^ c, 0x01000193);
        lh2 = ((lh2 << 5) + lh2) ^ c;
      }
      const listEtag = `W/"ltl-${(lh1 >>> 0).toString(36)}${(lh2 >>> 0).toString(36)}-${rawList.length}"`;
      res.setHeader('ETag', listEtag);
      const listInm = String(req.headers?.['if-none-match'] || '').trim();
      if (listInm && listInm === listEtag && typeof res.end === 'function') {
        return res.status(304).end();
      }
      return res.status(200).json(listBody);
    }

    // Mode 2: Get live games for specific venue(s)
    // Push the 24h retention window into the query so the page ceiling is spent
    // on rows we will actually keep (previously the newest 1000 rows won and
    // whole regions silently vanished).
    let responseNow = Date.now();
    const cutoffIso = new Date(responseNow - MAX_AGE_MS).toISOString();
    const responseNowIso = new Date(responseNow).toISOString();
    const buildQuery = () => {
      let q = supabase
        .from('venue_live_tables')
        .select('id, bravo_slug, venue_name, game_name, tables_running, players_waiting, scrape_timestamp, scrape_batch_id, source, data_quality, observation_kind, buyin_range, runs_schedule')
        .gte('scrape_timestamp', cutoffIso)
        .lte('scrape_timestamp', responseNowIso)
        .order('scrape_timestamp', { ascending: false })
        .order('id', { ascending: false });

      if (venue) {
        q = q.eq('bravo_slug', venue);
      } else if (search) {
        // Escape Postgres wildcard characters to prevent pattern injection
        const safeSearch = String(search).replace(/[%_]/g, '\\$&').slice(0, 100);
        q = q.ilike('venue_name', `%${safeSearch}%`);
      }
      return q;
    };

    const { rows: readRows, error, truncated } = await fetchAllPages(buildQuery);

    if (error) {
      console.warn('Live tables query error:', error);
      res.setHeader('Cache-Control', 'private, no-store');
        return res.status(500).json({ error: 'Database query failed' });
    }
    if (truncated) {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(503).json({
        error: 'Live table activity exceeded the safe query window',
        metadata: { truncated: true, contract_version: PNM_TRUTH_CONTRACT_VERSION },
        venues: [],
      });
    }

    // Listings that stopped being read keep their last good copy, dated when it was read.
    const wanted = venue ? (row) => row.bravo_slug === venue
      : search ? (row) => String(row.venue_name || '').toLowerCase().includes(String(search).trim().toLowerCase()) : null;
    const { rows: data, saved: listingsSaved } = await withSavedListings(supabase, readRows || [], { nowMs: responseNow, since: cutoffIso, only: wanted })
      .catch(() => ({ rows: readRows || [], saved: false }));

    // ══════════════════════════════════════════════════════════
    // LAYER 1: VENUE- AND PROVENANCE-AWARE BATCH FILTERING
    // When a scrape cycle partially fails, some venues don't receive
    // new batch records. Grouping strictly by global `source` drops them.
    // Instead, find the latest batch_id per venue and provenance class.
    // ═══════════════════════════════════════════════════════════
    // Keep the newest observed and modeled batch independently for each venue.
    // A newer estimate must never suppress an older valid observation.
    let dedupedRows = 0;
    const reports = await operatorRows(supabase, VENUE_META_BY_ID, {
      venue, venueIdParam, parsedState, parsedBbox, search,
    }).catch(() => []);
    responseNow = Date.now();
    const learned = learnedScales(await recentPlayerReports(supabase, responseNow).catch(() => []), data || [], resolveSnapshotMetaForLiveVenue);
    const batchFiltered = latestActivityRowsByVenueAndBasis([...reports, ...estimateListedRooms(data || [], reports, responseNow, learned)]);
    const batchFilteredRows = Math.max(0, reports.length + (data || []).length - batchFiltered.length);

    // ═══════════════════════════════════════════════════════════
    // LAYER 2: CROSS-SOURCE ALIAS MERGE
    // Build a canonical slug resolver so "Bellagio" (Bravo) and 
    // "Bellagio Hotel & Casino" (PokerAtlas) merge into one venue.
    // Uses the alias registry from venue-dedup.js + normalized matching.
    // ═══════════════════════════════════════════════════════════
    
    // First pass: build index of Bravo slugs by normalized venue name
    const bravoSlugsByIdentity = {};  // normalized identity → unique bravo_slug
    const indexBravoIdentity = (identity, slug) => {
      if (!identity || !slug) return;
      if (!Object.prototype.hasOwnProperty.call(bravoSlugsByIdentity, identity)) {
        bravoSlugsByIdentity[identity] = slug;
      } else if (bravoSlugsByIdentity[identity] !== slug) {
        // Never guess when two distinct Bravo rooms collapse to one generic
        // identity key. Keeping the PA slug is safer than merging live counts
        // into the wrong venue.
        bravoSlugsByIdentity[identity] = null;
      }
    };
    for (const row of batchFiltered) {
      if ((row.source || 'bravo') === 'bravo') {
        const normName = normalizeForMatch(cleanVenueName(row.venue_name));
        if (normName) indexBravoIdentity(`exact:${normName}`, row.bravo_slug);
        // Also index by alias-resolved canonical name
        const canonical = resolveVenueName(cleanVenueName(row.venue_name));
        const normCanonical = normalizeForMatch(canonical);
        if (normCanonical) indexBravoIdentity(`exact:${normCanonical}`, row.bravo_slug);
        const coreCanonical = normalizeVenueName(canonical);
        if (coreCanonical) indexBravoIdentity(`core:${coreCanonical}`, row.bravo_slug);
      }
    }

    // Resolve each row's canonical slug (PA records may get remapped to a Bravo slug)
    function resolveSlug(row) {
      const slug = row.bravo_slug;
      const src = row.source || 'bravo';
      
      // Bravo records always keep their own slug
      if (src === 'bravo') return slug;
      
      // For PA records, try to find a matching Bravo venue
      const cleanName = cleanVenueName(row.venue_name);
      const canonical = resolveVenueName(cleanName);
      const normName = normalizeForMatch(cleanName);
      const normCanonical = normalizeForMatch(canonical);
      const coreCanonical = normalizeVenueName(canonical);

      // Check if any uniquely identified Bravo venue matches this PA venue.
      // Exact aliases are preferred; generic core matches are a final fallback.
      const identities = [
        normCanonical ? `exact:${normCanonical}` : null,
        normName ? `exact:${normName}` : null,
        coreCanonical ? `core:${coreCanonical}` : null,
      ].filter(Boolean);
      for (const identity of identities) {
        if (bravoSlugsByIdentity[identity]) return bravoSlugsByIdentity[identity];
      }
      
      // No Bravo match — keep original PA slug
      return slug;
    }

    // ═══════════════════════════════════════════════════════════
    // LAYER 3 & 4: GROUP + DEDUP + EVIDENCE PRIORITY
    // Group by resolved slug, dedup games by name.
    // Observed evidence wins over a model, and a model wins over a catalog
    // listing for the same game. Catalog games remain visible when neither
    // count-bearing source covers them.
    // ═══════════════════════════════════════════════════════════
    const grouped = {};
    let crossSourceMerges = 0;
    
    for (const row of batchFiltered) {
      // Skip rows with no game name — these crash .toUpperCase() in the frontend
      if (!row.game_name || typeof row.game_name !== 'string' || !row.game_name.trim()) continue;
      const resolvedSlug = resolveSlug(row);
      const gameName = row.game_name.trim();
      const src = row.source || 'bravo';
      const basis = activityRowBasis(row);
      const isSim = basis === 'estimated';
      const isCatalog = basis === 'catalog';
      if (!isCatalog && (!Number.isSafeInteger(row.tables_running) || row.tables_running < 0)) continue;
      // Only qualified direct observations carry real-time authority.
      const isRealBravo = basis === 'observed';

      // Track cross-source merges for diagnostics
      if (resolvedSlug !== row.bravo_slug) {
        crossSourceMerges++;
      }

      if (!grouped[resolvedSlug]) {
        grouped[resolvedSlug] = {
          venue_name: resolveVenueName(cleanVenueName(row.venue_name)),
          bravo_slug: resolvedSlug,
          last_updated: row.scrape_timestamp,
          games: [],
          _hasLiveIndicators: false, // true if any game has waitlist or is real scraped bravo
          _hasSimulatedData: false,
          _hasRealData: false,
          _sources: new Set([src]),
        };
      }

      const venueData = grouped[resolvedSlug];
      venueData._sources.add(src);
      const rowStamp = new Date(row.scrape_timestamp).getTime();
      const currentStamp = new Date(venueData.last_updated).getTime();
      if (Number.isFinite(rowStamp) && (!Number.isFinite(currentStamp) || rowStamp > currentStamp)) {
        venueData.last_updated = row.scrape_timestamp;
      }
      if (isRealBravo) {
        venueData.venue_name = resolveVenueName(cleanVenueName(row.venue_name));
      }

      // Dedup within the normalized game only. An observation replaces an
      // estimate for that game, while estimates for other games remain valid
      // supplements. The input is newest-first, so equal-basis duplicates keep
      // the newest row.
      const gameKey = gameName.toLowerCase().replace(/\s+/g, ' ').trim();
      const existingIndex = venueData.games.findIndex((game) => game._gameKey === gameKey);
      const existing = existingIndex >= 0 ? venueData.games[existingIndex] : null;
      const gameEntry = {
          _gameKey: gameKey,
          game: gameName,  // use sanitized variable, never raw row.game_name
          canonical: parseCanonicalCashGame(gameName, row.buyin_range || null),
          // A PokerAtlas catalog row is game identity, not a zero-table
          // observation. Keep the count unknown all the way to the client.
          tables_running: isCatalog ? null : row.tables_running,
          players_waiting: !isCatalog && Number.isSafeInteger(row.players_waiting) && row.players_waiting >= 0
            ? row.players_waiting : null,
          source: src,
          ...(src === 'operator' && row.source_url ? { source_url: row.source_url } : {}),
          buyin: row.buyin_range || null,
          runs: row.runs_schedule || null,
          // PROVENANCE: simulator rows are modelled, not observed. The row's own
          // data_quality says 'scraped_verified' — do not repeat that claim.
          is_simulated: isSim,
          observation_kind: basis,
          data_quality: isSim
            ? 'modeled_estimate'
            : isCatalog
              ? (row.data_quality || 'catalog_verified')
              : (row.data_quality || null),
          live_count_known: !isCatalog,
          scraped_at: row.scrape_timestamp || null,
          age_minutes: Number.isFinite(rowStamp) ? Math.round((responseNow - rowStamp) / 60000) : null,
      };
      if (existing && !activityRowWins(existing, gameEntry, {
        now: responseNow,
        maxCurrentAgeMs: STALE_THRESHOLD_MS,
      })) {
        dedupedRows++;
        continue;
      }
      if (existingIndex >= 0) {
        venueData.games[existingIndex] = gameEntry;
        dedupedRows++;
      } else {
        venueData.games.push(gameEntry);
      }
    }

    // Separate count-bearing activity from catalog identity. Catalog rows can
    // carry game names and schedules, but never a current table/waiting count.
    const venuesWithMeta = Object.values(grouped || {});
    const now = responseNow;

    // STALENESS: emit a per-venue signal the frontend can actually key off.
    // Previously STALE_THRESHOLD_MS was computed and never used, so a 20-hour-old
    // row rendered identically to a 2-minute-old one.
    let newestStamp = null;
    let oldestStamp = null;
    let newestCatalogStamp = null;
    for (const vd of venuesWithMeta) {
      vd.games = vd.games.map(({ _gameKey, ...game }) => game);
      const activityGames = vd.games.filter((game) => game.observation_kind !== 'catalog');
      const activityStamps = activityGames
        .map(g => new Date(g.scraped_at).getTime())
        .filter(t => Number.isFinite(t) && now - t >= 0);
      const catalogStamps = vd.games
        .filter((game) => game.observation_kind === 'catalog')
        .map(g => new Date(g.scraped_at).getTime())
        .filter(t => Number.isFinite(t) && now - t >= 0);
      const venueActivityNewest = activityStamps.length ? Math.max(...activityStamps) : null;
      const venueCatalogNewest = catalogStamps.length ? Math.max(...catalogStamps) : null;
      vd.last_activity_updated = venueActivityNewest === null
        ? null
        : new Date(venueActivityNewest).toISOString();
      vd.last_catalog_updated = venueCatalogNewest === null
        ? null
        : new Date(venueCatalogNewest).toISOString();
      if (venueActivityNewest !== null) {
        vd.age_minutes = Math.round((now - venueActivityNewest) / 60000);
        if (newestStamp === null || venueActivityNewest > newestStamp) newestStamp = venueActivityNewest;
        if (oldestStamp === null || venueActivityNewest < oldestStamp) oldestStamp = venueActivityNewest;
      } else {
        vd.age_minutes = null;
      }
      if (venueCatalogNewest !== null) {
        vd.catalog_age_minutes = Math.round((now - venueCatalogNewest) / 60000);
        if (newestCatalogStamp === null || venueCatalogNewest > newestCatalogStamp) {
          newestCatalogStamp = venueCatalogNewest;
        }
      } else {
        vd.catalog_age_minutes = null;
      }

      // Freshness is a per-game claim, not a venue-wide claim. If one modeled
      // game was just refreshed, a different four-hour-old observed game must
      // remain diagnostic-only instead of leaking into the published total.
      const lastKnownSimulated = activityGames.reduce((sum, game) => (
        sum + (game.observation_kind === 'estimated' ? (game.tables_running || 0) : 0)
      ), 0);
      const lastKnownObserved = activityGames.reduce((sum, game) => (
        sum + (game.observation_kind === 'observed' ? (game.tables_running || 0) : 0)
      ), 0);
      vd.games = vd.games.map((game) => {
        if (game.observation_kind === 'catalog') return game;
        if (isCurrentActivityRow(game, {
          now,
          maxCurrentAgeMs: STALE_THRESHOLD_MS,
        })) return game;
        return {
          ...game,
          last_known_tables_running: game.tables_running || 0,
          last_known_players_waiting: game.players_waiting || 0,
          tables_running: 0,
          players_waiting: 0,
          live_count_known: false,
          is_stale: true,
        };
      });
      const currentActivityGames = vd.games.filter((game) => (
        game.observation_kind !== 'catalog'
        && game.live_count_known !== false
        && game.is_stale !== true
      ));
      vd._hasSimulatedData = currentActivityGames.some((game) => game.observation_kind === 'estimated');
      vd._hasRealData = currentActivityGames.some((game) => game.observation_kind === 'observed');
      vd._hasCatalogData = vd.games.some((game) => game.observation_kind === 'catalog');
      vd._hasLiveIndicators = vd._hasRealData;
      vd.is_stale = activityGames.length > 0 && currentActivityGames.length === 0;
      vd.is_simulated = vd._hasSimulatedData && !vd._hasRealData;
      vd.has_simulated_data = vd._hasSimulatedData;
      vd.has_catalog_data = vd._hasCatalogData;
      vd.has_stale_activity = activityGames.length > currentActivityGames.length;

      // Per-venue provenance split, pre-summed.
      // Consumers were doing `v.games.reduce((s, g) => s + (g.tables_running || 0), 0)`
      // with no is_simulated check and rendering the result as "LIVE NOW: N Tables".
      // Publishing the split (and a per-venue data_mode mirroring the top-level
      // one) means a consumer no longer has to reconstruct provenance from the
      // per-game flags to label the number honestly.
      const vSim = currentActivityGames.reduce((s, g) => (
        s + (g.observation_kind === 'estimated' ? (g.tables_running || 0) : 0)
      ), 0);
      const vReal = currentActivityGames.reduce((s, g) => (
        s + (g.observation_kind === 'observed' ? (g.tables_running || 0) : 0)
      ), 0);
      vd.tables_running_last_known = activityGames.length > 0
        ? lastKnownObserved + lastKnownSimulated
        : null;
      vd.live_count_known = currentActivityGames.length > 0;
      vd.tables_running_observed = vReal;
      vd.tables_running_simulated = vSim;
      vd.tables_running_total = vd.live_count_known ? vReal + vSim : null;
      vd.data_mode = !vd.live_count_known
        ? (vd._hasCatalogData ? 'catalog' : 'none')
        : vd._hasRealData
          ? (vd._hasSimulatedData ? 'mixed' : 'live')
          : vd._hasSimulatedData
            ? 'estimated'
            : 'none';
      // Do not let a fresh catalog refresh masquerade as the timestamp of an
      // older observed/modelled count. The compatibility field follows the
      // evidence mode currently being presented.
      vd.last_updated = vd.data_mode === 'catalog'
        ? vd.last_catalog_updated
        : (vd.last_activity_updated || vd.last_catalog_updated);
    }

    const venues = venuesWithMeta.map(({
      _hasLiveIndicators,
      _hasSimulatedData,
      _hasRealData,
      _hasCatalogData,
      _sources,
      ...v
    }) => v);

    // Bridge live Club Commander cash floors AND public upcoming/live Commander home games
    let commanderBridge = { commanderVenues: [], homeGameVenues: [] };
    let commanderDegraded = false;
    try {
      commanderBridge = await fetchCommanderLiveBridge(supabase, {
        nowMs: responseNow,
        venueId: venueIdParam && /^\d+$/.test(String(venueIdParam).trim()) ? String(venueIdParam).trim() : null,
      });
      if (commanderBridge?.degraded) commanderDegraded = true;
    } catch (cmdErr) {
      commanderDegraded = true;
      console.warn('[live-tables] Commander live bridge skipped (non-fatal):', cmdErr?.message || cmdErr);
    }

    // Merge Commander venues into output list (deduped by venue_id; Commander real-time wins over scraped rows)
    const commanderByVenueId = new Map();
    for (const cv of commanderBridge.commanderVenues || []) {
      if (cv.venue_id != null) commanderByVenueId.set(String(cv.venue_id), cv);
    }
    const mergedBaseVenues = [];
    const seenVenueIds = new Set();
    for (const v of venues) {
      const meta = resolveSnapshotMetaForLiveVenue(v);
      const vid = v.venue_id ?? meta?.id ?? null;
      if (vid != null && commanderByVenueId.has(String(vid))) {
        const cmdVenue = commanderByVenueId.get(String(vid));
        seenVenueIds.add(String(vid));
        mergedBaseVenues.push({
          ...cmdVenue,
          bravo_slug: v.bravo_slug || cmdVenue.bravo_slug,
          venue_slug: cmdVenue.venue_slug || v.venue_slug || meta?.slug || null,
          source: 'commander',
          is_commander_live: true,
        });
      } else {
        if (vid != null) seenVenueIds.add(String(vid));
        mergedBaseVenues.push(v);
      }
    }
    if (!venue) {
      for (const cv of commanderBridge.commanderVenues || []) {
        if (venueIdParam && String(cv.venue_id) !== String(venueIdParam)) continue;
        if (cv.venue_id != null && !seenVenueIds.has(String(cv.venue_id))) {
          seenVenueIds.add(String(cv.venue_id));
          mergedBaseVenues.push(cv);
        }
      }
    }
    for (const hgv of commanderBridge.homeGameVenues || []) {
      if (!venue && !venueIdParam) {
        mergedBaseVenues.push(hgv);
      }
    }

    // Count observed and modeled activity independently. Catalog rows are
    // counted only as listed venues/games because their live table count is
    // unknown by definition.
    let totalLiveTables = 0;
    let totalSimulatedTables = 0;
    let simulatedVenueCount = 0;
    let staleVenueCount = 0;
    let catalogVenueCount = 0;
    let catalogGameCount = 0;
    let venuesWithObservedEvidence = 0;
    let venuesWithEstimatedEvidence = 0;
    for (const vd of mergedBaseVenues) {
      const games = Array.isArray(vd.games) ? vd.games : [];
      const catalogGames = games.filter((game) => game.observation_kind === 'catalog');
      if (catalogGames.length > 0) {
        catalogVenueCount++;
        catalogGameCount += catalogGames.length;
      }
      if (vd.is_stale) {
        staleVenueCount++;
        continue;
      }
      const currentGames = games.filter((game) => (
        game.live_count_known !== false && game.is_stale !== true
      ));
      const simGames = currentGames.filter((game) => game.observation_kind === 'estimated');
      const realGames = currentGames.filter((game) => game.observation_kind === 'observed');
      const simTables = simGames.reduce((s, g) => s + (g.tables_running || 0), 0);
      const realTables = realGames.reduce((s, g) => s + (g.tables_running || 0), 0);
      totalSimulatedTables += simTables;
      totalLiveTables += realTables;
      if (simGames.length > 0) {
        simulatedVenueCount++;
        venuesWithEstimatedEvidence++;
      }
      if (realGames.length > 0) venuesWithObservedEvidence++;
    }

    const dataIsLive = venuesWithObservedEvidence > 0;

    // ─────────────────────────────────────────────────────────────────────────
    // PUBLISHING POLICY (owner, 2027-01-01)
    // Live and active cash games show about how many tables are going, worked out from
    // what was collected about each room (usualTables.mjs). An estimate is published and
    // always called one:
    //   total_tables_live      - reported by a room or Club Commander
    //   total_tables_simulated - the estimate
    //   total_tables_running   - what the UI shows
    //   data_mode              - 'live' | 'mixed' | 'estimated' | 'catalog' | 'none'
    //   data_is_live           - true only for a reported count
    // ─────────────────────────────────────────────────────────────────────────
    // A partial feed cannot establish a total waitlist, even when all
    // available reports say zero. Keep unknown distinct in every API shape.
    const waitingTotal = games => games.length && games.every(game =>
      Number.isSafeInteger(game.players_waiting) && game.players_waiting >= 0)
      ? games.reduce((total, game) => total + game.players_waiting, 0) : null;
    const currentRows = games => games.filter(game => game.live_count_known !== false &&
      !game.is_stale && ['observed', 'estimated'].includes(game.observation_kind));
    const currentActivity = currentRows(mergedBaseVenues.flatMap(v => v.games || []));
    const liveWaiting = waitingTotal(currentActivity.filter(game => game.observation_kind === 'observed'));
    const simulatedWaiting = waitingTotal(currentActivity.filter(game => game.observation_kind === 'estimated'));

    const dataMode = venuesWithObservedEvidence > 0
      ? (venuesWithEstimatedEvidence > 0 ? 'mixed' : 'live')
      : (venuesWithEstimatedEvidence > 0
        ? 'estimated'
        : catalogVenueCount > 0
          ? 'catalog'
          : 'none');

    // Live wins when present; otherwise publish the modelled estimate.
    const totalTablesPublished = dataMode === 'catalog'
      ? null
      : totalLiveTables > 0
        ? totalLiveTables + totalSimulatedTables
        : totalSimulatedTables;
    const totalPlayersWaiting = waitingTotal(currentActivity);

    const dataAgeMinutes = newestStamp === null ? null : Math.round((now - newestStamp) / 60000);
    const oldestDataAgeMinutes = oldestStamp === null ? null : Math.round((now - oldestStamp) / 60000);
    const venuesWithCurrentActivity = mergedBaseVenues.filter((venueData) => (
      !venueData.is_stale && venueData.tables_running_total > 0
    ));
    const observedVenueCount = venuesWithCurrentActivity.filter((venueData) => (
      venueData.tables_running_observed > 0
    )).length;
    const estimatedVenueCount = venuesWithCurrentActivity.filter((venueData) => (
      venueData.tables_running_simulated > 0
    )).length;

    // Apply optional server-side filters (?venue_id=, ?state=, ?game=, ?bbox=, ?compact=1, ?limit=)
    // after provenance deduplication so truth-contract counts remain intact and
    // mobile clients can request bounded, pre-filtered slices.
    let outputVenues = mergedBaseVenues.map((v) => {
      const meta = resolveSnapshotMetaForLiveVenue(v);
      return meta
        ? {
            ...v,
            venue_id: v.venue_id ?? meta.id,
            venue_slug: v.venue_slug || meta.slug || null,
            state: v.state || meta.state || null,
            city: v.city || meta.city || null,
            latitude: v.latitude ?? meta.latitude ?? null,
            longitude: v.longitude ?? meta.longitude ?? null,
          }
        : v;
    });
    if (search && String(search).trim()) {
      const qLower = String(search).trim().toLowerCase();
      outputVenues = outputVenues.filter((v) =>
        String(v.venue_name || '').toLowerCase().includes(qLower)
        || String(v.city || '').toLowerCase().includes(qLower)
        || String(v.state || '').toLowerCase().includes(qLower)
      );
    }
    if (venueIdParam && /^\d+$/.test(String(venueIdParam).trim())) {
      const wantId = String(venueIdParam).trim();
      const targetNorm = targetVenueMeta?.name ? normalizeForMatch(targetVenueMeta.name) : null;
      const targetSlug = targetVenueMeta?.pokeratlas_slug ? String(targetVenueMeta.pokeratlas_slug).toLowerCase() : null;
      outputVenues = outputVenues.filter((v) => (
        String(v.venue_id || '') === wantId
        || (targetSlug && String(v.bravo_slug || '').toLowerCase().replace(/^pa-/, '') === targetSlug)
        || (targetNorm && normalizeForMatch(v.venue_name || '') === targetNorm)
      ));
    }
    if (parsedState) {
      outputVenues = outputVenues.filter((v) => String(v.state || '').toUpperCase() === parsedState);
    }
    if (parsedBbox) {
      outputVenues = outputVenues.filter((v) => {
        const lat = Number(v.latitude);
        const lng = Number(v.longitude);
        return Number.isFinite(lat) && Number.isFinite(lng)
          && lat >= parsedBbox.south && lat <= parsedBbox.north
          && lng >= parsedBbox.west && lng <= parsedBbox.east;
      });
    }
    if (gameParam && String(gameParam).trim()) {
      const wantGame = String(gameParam).trim();
      outputVenues = outputVenues
        .map((v) => {
          const matchedGames = (v.games || []).filter((g) => matchesCanonicalGameFilter(g.canonical || g.game || '', { family: wantGame }));
          if (matchedGames.length === 0) return null;
          const observedTables = matchedGames.reduce((sum, g) => sum + (!g.is_simulated && g.live_count_known && Number(g.tables_running) > 0 ? Number(g.tables_running) : 0), 0);
          const simulatedTables = matchedGames.reduce((sum, g) => sum + (g.is_simulated && g.live_count_known && Number(g.tables_running) > 0 ? Number(g.tables_running) : 0), 0);
          const anyKnown = matchedGames.some((g) => g.live_count_known);
          const scopedMode = observedTables > 0
            ? (simulatedTables > 0 ? 'mixed' : 'live')
            : (simulatedTables > 0 ? 'estimated' : (anyKnown ? v.data_mode : 'catalog'));
          return {
            ...v,
            games: matchedGames,
            tables_running_observed: observedTables,
            tables_running_simulated: simulatedTables,
            tables_running_total: anyKnown ? (observedTables + simulatedTables) : null,
            live_count_known: anyKnown,
            is_simulated: anyKnown && observedTables === 0 && simulatedTables > 0,
            data_mode: scopedMode,
          };
        })
        .filter(Boolean);
    }
    const totalVenuesMatching = outputVenues.length;
    if (parsedLimit && parsedLimit > 0) {
      outputVenues = outputVenues.slice(0, parsedLimit);
    }
    // The usual week at every listed room. It is made of listings, so it may be kept for an hour.
    if (weekMode) {
      const week = usualWeek(outputVenues.map((v) => ({ games: v.games || [], room: withLearned(learned)(v) })).filter(({ room }) => room), now);
      res.setHeader('Cache-Control', week ? 'public, s-maxage=3600, stale-while-revalidate=86400' : 'private, no-store');
      return res.status(200).json({ data_mode: week ? 'estimated' : 'none', week });
    }
    // One room asked for by name also says how its day usually goes.
    if ((venue || venueIdParam) && !countsOnlyMode && !compactMode) {
      outputVenues = outputVenues.map((v) => (v.data_mode === 'estimated'
        ? { ...v, usual_tables_by_hour: usualTablesThroughTheDay(v.games || [], withLearned(learned)(v), now),
          estimate_basis: estimateBasis(v.games || [], withLearned(learned)(v)) }
        : v));
    }
    const missed = countsOnlyMode || compactMode ? new Set() : await roomsPlayersMissed(supabase, now).catch(() => new Set());
    if (missed.size) outputVenues = outputVenues.map((v) => (missed.has(String(v.venue_id)) ? { ...v, often_no_game: true } : v));
    if (countsOnlyMode) {
      outputVenues = outputVenues.map((v) => {
        const knownLive = Boolean(v.live_count_known);
        return {
          venue_id: v.venue_id ?? null,
          live_count_known: knownLive,
          is_simulated: Boolean(v.is_simulated),
          tables_running_total: knownLive ? (v.tables_running_total ?? 0) : null,
          tables_running_observed: knownLive ? (v.tables_running_observed ?? 0) : null,
          tables_running_simulated: knownLive ? (v.tables_running_simulated ?? 0) : null,
          data_mode: v.data_mode || null,
        };
      });
    } else if (compactMode) {
      outputVenues = outputVenues.map((v) => {
        const gamesList = Array.isArray(v.games) ? v.games : [];
        const knownLive = Boolean(v.live_count_known);
        const totalWaiting = knownLive ? waitingTotal(currentRows(gamesList)) : null;
        return {
          venue_id: v.venue_id ?? null,
          venue_slug: v.venue_slug || null,
          venue_name: v.venue_name,
          venue_type: v.venue_type || null,
          is_commander_live: Boolean(v.is_commander_live),
          bravo_slug: v.bravo_slug || null,
          state: v.state || null,
          city: v.city || null,
          latitude: v.latitude ?? null,
          longitude: v.longitude ?? null,
          live_count_known: knownLive,
          is_simulated: Boolean(v.is_simulated),
          tables_running_total: knownLive ? (v.tables_running_total ?? 0) : null,
          players_waiting_total: totalWaiting,
          games_count: gamesList.length,
          top_games: gamesList.slice(0, 4).map((g) => (g.canonical?.canonicalLabel || g.game)),
          is_stale: Boolean(v.is_stale),
          data_mode: v.data_mode || null,
          age_minutes: v.age_minutes ?? null,
        };
      });
    }

    // Live Commander floor data updates in real time — never serve stale cached floor counts.
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');

    const payloadMetadata = {
        contract_version: PNM_TRUTH_CONTRACT_VERSION,
        commander_live_venues: (commanderBridge.commanderVenues || []).length,
        commander_home_games: (commanderBridge.homeGameVenues || []).length,
        total_venues_matching: totalVenuesMatching,
        limit_applied: parsedLimit || null,
        filters_applied: {
          state: parsedState || null,
          game: gameParam ? String(gameParam).trim() : null,
          venue_id: venueIdParam ? String(venueIdParam).trim() : null,
          bbox: parsedBbox || null,
          compact: compactMode,
          countsOnly: countsOnlyMode,
        },
        venues_with_live_data: observedVenueCount,
        venues_with_activity_rows: venues.length,
        venues_with_current_activity: venuesWithCurrentActivity.length,
        venues_with_estimated_activity: estimatedVenueCount,
        venues_with_observed_evidence: venuesWithObservedEvidence,
        venues_with_estimated_evidence: venuesWithEstimatedEvidence,
        catalog_venue_count: catalogVenueCount,
        catalog_game_count: catalogGameCount,
        catalog_live_counts_known: false,
        live_count_known: venuesWithObservedEvidence > 0 || venuesWithEstimatedEvidence > 0,
        // What the UI displays. Live when observed, otherwise the modelled
        // estimate. Never back-filled with catalog capacity. Read data_mode
        // (and per-game is_simulated) to label it correctly.
        total_tables_running: totalTablesPublished,
        // The honest split behind that single number.
        total_tables_live: totalLiveTables,
        // Catalog rows have no current table count. Null is intentional and
        // must not be normalized to zero by clients.
        total_tables_catalog: null,
        total_tables_simulated: totalSimulatedTables,
        total_players_waiting: totalPlayersWaiting,
        total_players_waiting_live: liveWaiting,
        total_players_waiting_simulated: simulatedWaiting,
        // 'live' | 'mixed' | 'estimated' | 'catalog' | 'none'
        data_mode: dataMode,
        estimated: dataMode === 'estimated',
        // Promoted out of dedup_stats: this qualifies the number above it.
        // Strictly observation-only — an estimate never sets this true.
        data_is_live: dataIsLive,
        simulated_venue_count: simulatedVenueCount,
        stale_venue_count: staleVenueCount,
        data_age_minutes: dataAgeMinutes,
        oldest_data_age_minutes: oldestDataAgeMinutes,
        stale: dataAgeMinutes === null
          ? catalogVenueCount === 0
          : (now - newestStamp) > STALE_THRESHOLD_MS,
        stale_threshold_hours: STALE_THRESHOLD_MS / 3600000,
        truncated,
        // True while the listings source is quiet and its last good copy stands in.
        listings_saved: listingsSaved,
        data_source: 'Smarter.Poker Intelligence',
        // Slowest feed in the pipeline: bravo-live-daemon SCRAPE_INTERVAL=1800s.
        // (pokeratlas-live-daemon runs at 900s.) Was wrongly advertised as 15 minutes.
        refresh_interval: '30 minutes',
        // Derived from the actual newest row, not a hardcoded freshness promise.
        last_scrape: newestStamp === null ? null : new Date(newestStamp).toISOString(),
        last_catalog_scrape: newestCatalogStamp === null ? null : new Date(newestCatalogStamp).toISOString(),
        dedup_stats: {
          raw_rows: (data || []).length,
          batch_filtered: batchFilteredRows,
          cross_source_merges: crossSourceMerges,
          duplicate_rows_removed: dedupedRows,
          final_venues: venues.length,
          filtered_venues: outputVenues.length,
          filtered_tables: outputVenues.reduce((acc, v) => acc + (Number(v.tables_running_total ?? v.total_tables_running ?? v.tables_running ?? 0) || 0), 0),
          live_tables: totalLiveTables,
          published_tables: totalTablesPublished,
          data_mode: dataMode,
          catalog_estimate_tables: null,
          catalog_venues: catalogVenueCount,
          catalog_games: catalogGameCount,
          simulated_tables: totalSimulatedTables,
          data_is_live: dataIsLive,
          truncated,
          stale_threshold_hours: STALE_THRESHOLD_MS / 3600000,
        },
      };
      const livePayload = {
        metadata: payloadMetadata,
        venues: outputVenues,
      };
      res.setHeader('Vary', 'Accept-Encoding');
      // Keep the default private response and skip ETag replay for host-controlled listings.
      if (commanderBridge.homeGameVenues?.length) {
        res.setHeader('CDN-Cache-Control', 'private, no-store');
        res.setHeader('Vercel-CDN-Cache-Control', 'private, no-store');
        if (req.method === 'HEAD' && typeof res.end === 'function') return res.status(200).end();
        return res.status(200).json(livePayload);
      }
      // An operator snapshot can change between two requests for the same room.
      // Do not extend its lifetime through the shared CDN, ETag or route cache.
      if (reports.length) {
        res.setHeader('CDN-Cache-Control', 'private, no-store');
        res.setHeader('Vercel-CDN-Cache-Control', 'private, no-store');
        if (req.method === 'HEAD') return res.status(200).end();
        return res.status(200).json(livePayload);
      }
      if (countsOnlyMode && !req.query?._rt && !payloadMetadata.degraded && !commanderDegraded && !truncated) {
        res.setHeader('Cache-Control', 'public, max-age=15, s-maxage=30, stale-while-revalidate=60');
        res.setHeader('CDN-Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');
        res.setHeader('Vercel-CDN-Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');
      }
      // Deterministic weak ETag excluding volatile age_minutes / data_age_minutes
      const stableSig = JSON.stringify({
        last_scrape: payloadMetadata.last_scrape,
        last_catalog_scrape: payloadMetadata.last_catalog_scrape,
        data_mode: payloadMetadata.data_mode,
        filters_applied: payloadMetadata.filters_applied,
        venues: outputVenues.map((v) => ({
          id: v.venue_id ?? v.venue_name,
          m: v.data_mode,
          t: v.tables_running_total ?? v.total_tables ?? null,
          w: v.players_waiting_total ?? v.total_waiting ?? null,
          gc: v.games_count ?? (Array.isArray(v.games) ? v.games.length : 0),
        })),
      });
      let mh1 = 0x811c9dc5;
      let mh2 = 5381;
      for (let i = 0; i < stableSig.length; i += 1) {
        const c = stableSig.charCodeAt(i);
        mh1 = Math.imul(mh1 ^ c, 0x01000193);
        mh2 = ((mh2 << 5) + mh2) ^ c;
      }
      const liveEtag = `W/"lt-${(mh1 >>> 0).toString(36)}${(mh2 >>> 0).toString(36)}-${stableSig.length}"`;
      res.setHeader('ETag', liveEtag);
      if (ltCacheKey && !payloadMetadata.degraded && !commanderDegraded && !truncated) {
        if (!ltRouteCache.has(ltCacheKey) && ltRouteCache.size >= 60) {
          const oldest = ltRouteCache.keys().next().value;
          if (oldest !== undefined) ltRouteCache.delete(oldest);
        }
        ltRouteCache.set(ltCacheKey, { time: Date.now(), etag: liveEtag, payload: livePayload });
      }
      const liveInm = String(req.headers?.['if-none-match'] || '').trim();
      if (liveInm && liveInm === liveEtag && typeof res.end === 'function') {
        return res.status(304).end();
      }
      if (req.method === 'HEAD' && typeof res.end === 'function') {
        return res.status(200).end();
      }
      return res.status(200).json(livePayload);
  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('Live tables API error:', err);
    if (!res.headersSent) res.setHeader('Cache-Control', 'private, no-store');
    return res.status(500).json({ error: 'Internal server error' });
  }
}
