/**
 * API: /api/poker/peak-activity
 * Returns peak activity analysis per venue from venue_live_history.
 * Shows busiest hours, busiest days, and optimal visit times.
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { normalizeGameName } from '../../../src/components/poker-near-me/normalize-game';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { sendJsonWithEtag } from '../../../src/lib/poker-near-me/httpCache.mjs';
import {
  PNM_TRUTH_CONTRACT_VERSION,
  QUALIFIED_OBSERVED_SOURCES,
  historicalCoverage,
  tableCountFromRow,
} from '../../../src/lib/poker-near-me/dataTruth';

// NOTE: Removed edge runtime — this handler uses Node.js Pages Router API (req.query/res.status/etc)
// and cannot run on Vercel Edge Runtime. Keep as Node.js runtime.

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey('poker/peak-activity');
    _supabase = createClient(url, key);
  }
  return _supabase;
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// State -> IANA timezone (same table the DailyTournamentsPanel uses client-side).
const IANA_TZ = {
  'AL': 'America/Chicago', 'AK': 'America/Anchorage', 'AZ': 'America/Phoenix',
  'AR': 'America/Chicago', 'CA': 'America/Los_Angeles', 'CO': 'America/Denver',
  'CT': 'America/New_York', 'DE': 'America/New_York', 'FL': 'America/New_York',
  'GA': 'America/New_York', 'HI': 'Pacific/Honolulu', 'ID': 'America/Denver',
  'IL': 'America/Chicago', 'IN': 'America/Indiana/Indianapolis', 'IA': 'America/Chicago',
  'KS': 'America/Chicago', 'KY': 'America/New_York', 'LA': 'America/Chicago',
  'ME': 'America/New_York', 'MD': 'America/New_York', 'MA': 'America/New_York',
  'MI': 'America/Detroit', 'MN': 'America/Chicago', 'MS': 'America/Chicago',
  'MO': 'America/Chicago', 'MT': 'America/Denver', 'NE': 'America/Chicago',
  'NV': 'America/Los_Angeles', 'NH': 'America/New_York', 'NJ': 'America/New_York',
  'NM': 'America/Denver', 'NY': 'America/New_York', 'NC': 'America/New_York',
  'ND': 'America/Chicago', 'OH': 'America/New_York', 'OK': 'America/Chicago',
  'OR': 'America/Los_Angeles', 'PA': 'America/New_York', 'RI': 'America/New_York',
  'SC': 'America/New_York', 'SD': 'America/Chicago', 'TN': 'America/Chicago',
  'TX': 'America/Chicago', 'UT': 'America/Denver', 'VT': 'America/New_York',
  'VA': 'America/New_York', 'WA': 'America/Los_Angeles', 'WV': 'America/New_York',
  'WI': 'America/Chicago', 'WY': 'America/Denver',
};

/**
 * Bucket a timestamp by the VENUE's local hour/day instead of UTC.
 * Snapshots are stored in UTC; bucketing them with getUTCHours() reported a
 * Las Vegas 7 PM peak as 2 AM and pushed Friday nights onto Saturday.
 */
function getLocalParts(value, timeZone) {
  const dt = new Date(value);
  if (isNaN(dt.getTime())) return null;
  try {
    const local = new Date(dt.toLocaleString('en-US', { timeZone }));
    if (!isNaN(local.getTime())) return { hour: local.getHours(), day: local.getDay() };
  } catch (_tzErr) { /* fall through to UTC */ }
  return { hour: dt.getUTCHours(), day: dt.getUTCDay() };
}

// The Supabase project row cap is 1000; `.limit(5000)` is silently truncated
// (see live-tables.js / events-calendar.js / leaderboards.js). Combined with the
// old ASCENDING order that meant the heatmap was built from the OLDEST 1000
// snapshots in the 14-day window — roughly days 14-12 ago — while `data_points`
// reported 1000 as if it were the whole window. Page with .range() over a
// DESCENDING order so the ceiling drops stale rows, not current ones.
const SNAPSHOT_PAGE_SIZE = 1000;
const SNAPSHOT_MAX_PAGES = 5; // 5,000-snapshot ceiling (the old nominal limit)

/**
 * Fetch every row for a query by paging with .range().
 * `buildQuery` must return a FRESH query builder on each call.
 */
async function fetchSnapshotPages(buildQuery) {
  let rows = [];
  for (let page = 0; page < SNAPSHOT_MAX_PAGES; page++) {
    const { data, error } = await buildQuery()
      .range(page * SNAPSHOT_PAGE_SIZE, (page + 1) * SNAPSHOT_PAGE_SIZE - 1);
    if (error) return { rows, error, truncated: false };
    if (!data || data.length === 0) return { rows, error: null, truncated: false };
    rows = rows.concat(data);
    if (data.length < SNAPSHOT_PAGE_SIZE) return { rows, error: null, truncated: false };
  }
  return { rows, error: null, truncated: true };
}

// A venue name is matched literally in an ILIKE: backslash-escape the LIKE
// wildcards (% and _) and the escape itself, and drop `*`, which PostgREST
// turns into a wildcard and cannot be escaped (security review WH-D7,
// 2026-12-10). Stripping them instead changed the name being matched.
function likeLiteral(value) {
  return String(value || '').replace(/\*/g, '').replace(/[%_\\]/g, '\\$&').trim().slice(0, 200);
}

/** Best-effort venue timezone from poker_venues.state; defaults to Eastern. */
async function resolveVenueTimezone(supabase, venueName) {
  if (!likeLiteral(venueName)) return 'America/New_York';
  try {
    const { data } = await supabase
      .from('poker_venues')
      .select('state')
      .ilike('name', `%${likeLiteral(venueName)}%`)
      .limit(1)
      .maybeSingle();
    const st = (data?.state || '').toUpperCase();
    if (IANA_TZ[st]) return IANA_TZ[st];
  } catch (_err) { /* default below */ }
  return 'America/New_York';
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  // This was the only route in this directory with no rate limit, while it runs
  // a 5,000-row history scan plus in-process aggregation on every hit.
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  const safeQ = (v) => v ? (Array.isArray(v) ? String(v[0]) : typeof v === 'object' ? null : String(v)) : v;
  const venue = safeQ(req.query.venue);
  const venue_id = safeQ(req.query.venue_id);
  const game_type = safeQ(req.query.game_type);
  const safeVenue = venue ? venue.replace(/[()'",.;%_\\]/g, '').trim().slice(0, 100) : null;
  const safeVenueId = venue_id ? venue_id.replace(/[()'",.;%_\\]/g, '').trim().slice(0, 100) : null;
  const safeGameType = game_type ? game_type.replace(/[()'",.;%_\\]/g, '').trim().slice(0, 50) : null;
  
  // Default to non-cacheable until DB queries succeed so error/degraded
  // responses can never poison the CDN cache.
  res.setHeader('Cache-Control', 'private, no-store');
  
  try {
    const supabase = getSupabase();

    // Get last 14 days of history
    const twoWeeksAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();

    // Resolve a NUMERIC venue_id to the venue's name. venue_live_history and
    // game_live_history are keyed on bravo_slug (a slug string); matching a
    // numeric poker_venues id against it never hit, and the `ilike %id%` half
    // could match an unrelated slug containing that digit run.
    let resolvedVenueName = safeVenue;
    const numericVenueId = safeVenueId && /^\d+$/.test(safeVenueId) ? parseInt(safeVenueId, 10) : null;
    if (numericVenueId) {
      const { data: venueRow } = await supabase
        .from('poker_venues')
        .select('id, name')
        .eq('id', numericVenueId)
        .maybeSingle();
      if (venueRow?.name) resolvedVenueName = venueRow.name;
    }
    const venueNameLike = resolvedVenueName
      ? (likeLiteral(resolvedVenueName) || null)
      : null;

    const applyVenueFilter = (query) => {
      if (venueNameLike) return query.ilike('venue_name', venueNameLike);
      // Non-numeric venue_id: treat it as a literal bravo_slug, exact match only.
      if (safeVenueId) return query.eq('bravo_slug', safeVenueId);
      return query;
    };

    let data, error, truncated = false;

    // If game_type is specified, use game_live_history for per-game heatmaps
    if (safeGameType) {
      const result = await fetchSnapshotPages(() => applyVenueFilter(
        supabase
          .from('game_live_history')
          .select('venue_name, game_type, tables, source, batch_id, snapshot_time')
          .gte('snapshot_time', twoWeeksAgo)
          .in('source', QUALIFIED_OBSERVED_SOURCES)
          .gt('tables', 0)
          .order('snapshot_time', { ascending: false })
      ));
      data = result.rows;
      error = result.error;
      truncated = result.truncated;

      // Filter by game type and map columns to match expected shape.
      //
      // This used to compare gameShortLabel(row.game_type) — which is the
      // CANONICAL label and carries stakes ("NLH 1/3") — against the caller's
      // raw, unsanitised `game_type` parameter. Unless the two strings happened
      // to agree byte for byte the filter emptied `data` and the widget showed
      // its "not enough data" state. Compare on the normalized type instead, and
      // only compare stakes when the caller actually asked for a stake level.
      if (data) {
        const wanted = normalizeGameName(safeGameType || '');
        const wantedCanonical = (wanted.canonical || '').toLowerCase();
        const matchesWanted = (raw) => {
          const rowNorm = normalizeGameName(raw || '');
          if (wanted.stakes) return (rowNorm.canonical || '').toLowerCase() === wantedCanonical;
          if (wanted.type && wanted.type !== 'Unknown') return rowNorm.type === wanted.type;
          // Unrecognised parameter: fall back to a plain substring comparison
          // rather than silently returning nothing.
          return (raw || '').toLowerCase().includes((safeGameType || '').toLowerCase());
        };
        data = data
          .filter(row => matchesWanted(row.game_type))
          .map(row => ({
            venue_name: row.venue_name,
            total_tables: tableCountFromRow(row),
            source: row.source,
            batch_id: row.batch_id,
            snapshot_time: row.snapshot_time,
          }));
      }
    } else {
      // Default: use venue_live_history (aggregate venue-level data).
      // venue_live_history is keyed on bravo_slug — it has no venue_id column.
      // A numeric venue_id is resolved to the venue name above.
      const result = await fetchSnapshotPages(() => applyVenueFilter(
        supabase
          .from('venue_live_history')
          .select('venue_name, total_tables, source, batch_id, snapshot_time')
          .gte('snapshot_time', twoWeeksAgo)
          .in('source', QUALIFIED_OBSERVED_SOURCES)
          .gt('total_tables', 0)
          .order('snapshot_time', { ascending: false })
      ));
      data = result.rows;
      error = result.error;
      truncated = result.truncated;
    }
    
    if (error) {
      res.setHeader('Cache-Control', 'private, no-store');
      // Handle missing table gracefully
      if (error.code === '42P01' || error.code === '42703') {
        console.warn('Peak activity: table not ready yet:', error.message);
        return res.status(200).json({ 
          message: 'Historical data not available yet.',
          heatmap: [],
          peak_hours: [],
          peak_days: [],
          data_mode: 'none',
          data_basis: 'positive_observed_tables',
          truth_contract_version: PNM_TRUTH_CONTRACT_VERSION,
        });
      }
      console.warn('Peak activity query failed:', error.message);
      return res.status(200).json({ 
        message: 'Historical data not available yet.',
        heatmap: [],
        peak_hours: [],
        peak_days: [],
        data_mode: 'none',
        data_basis: 'positive_observed_tables',
        truth_contract_version: PNM_TRUTH_CONTRACT_VERSION,
      });
    }
    
    const coverage = historicalCoverage(data);
    if (!coverage.sufficientForPrediction) {
      return res.status(200).json({ 
        message: 'Activity patterns require positive observed tables across at least 7 distinct days.',
        heatmap: [],
        peak_hours: [],
        peak_days: [],
        data_points: coverage.dataPoints,
        observed_days: coverage.observedDays,
        data_mode: 'none',
        data_basis: 'positive_observed_tables',
        truth_contract_version: PNM_TRUTH_CONTRACT_VERSION,
      });
    }
    data = coverage.qualifiedRows;
    
    // Build hour-of-day / day-of-week aggregation
    const hourBuckets = {}; // { hour: { totalTables, count } }
    const dayBuckets = {};  // { day: { totalTables, count } }
    const heatmap = {};     // { "day-hour": { totalTables, count } }
    
    // Bucket in venue-local time (falls back to Eastern for multi-venue queries)
    const venueTz = await resolveVenueTimezone(supabase, resolvedVenueName || data[0]?.venue_name);

    data.forEach(row => {
      const parts = getLocalParts(row.snapshot_time, venueTz);
      if (!parts) return;
      const { hour, day } = parts;
      const tables = tableCountFromRow(row);
      
      // Hour buckets
      if (!hourBuckets[hour]) hourBuckets[hour] = { totalTables: 0, count: 0 };
      hourBuckets[hour].totalTables += tables;
      hourBuckets[hour].count += 1;
      
      // Day buckets  
      if (!dayBuckets[day]) dayBuckets[day] = { totalTables: 0, count: 0 };
      dayBuckets[day].totalTables += tables;
      dayBuckets[day].count += 1;
      
      // Heatmap (day x hour)
      const key = `${day}-${hour}`;
      if (!heatmap[key]) heatmap[key] = { totalTables: 0, count: 0 };
      heatmap[key].totalTables += tables;
      heatmap[key].count += 1;
    });
    
    // Calculate averages
    const peakHours = Object.entries(hourBuckets || {})
      .map(([hour, b]) => ({
        hour: parseInt(hour),
        label: formatHour(parseInt(hour)),
        avg_tables: Math.round(b.totalTables / b.count * 10) / 10,
        samples: b.count,
      }))
      .sort((a, b) => b.avg_tables - a.avg_tables);
    
    const peakDays = Object.entries(dayBuckets || {})
      .map(([day, b]) => ({
        day: parseInt(day),
        label: DAY_NAMES[parseInt(day)],
        avg_tables: Math.round(b.totalTables / b.count * 10) / 10,
        samples: b.count,
      }))
      .sort((a, b) => b.avg_tables - a.avg_tables);
    
    // Full heatmap grid (7 days x 24 hours)
    const heatmapGrid = [];
    for (let d = 0; d < 7; d++) {
      for (let h = 0; h < 24; h++) {
        const key = `${d}-${h}`;
        const bucket = heatmap[key];
        heatmapGrid.push({
          day: d,
          day_label: DAY_NAMES[d],
          hour: h,
          hour_label: formatHour(h),
          avg_tables: bucket ? Math.round(bucket.totalTables / bucket.count * 10) / 10 : 0,
          samples: bucket?.count || 0,
        });
      }
    }

    // Find max for normalization
    const maxAvg = Math.max(...heatmapGrid.map(c => c.avg_tables), 1);
    heatmapGrid.forEach(c => {
      c.intensity = Math.round((c.avg_tables / maxAvg) * 100);
    });
    
    // Best time to visit
    const bestSlot = heatmapGrid
      .filter((cell) => cell.samples > 0)
      .sort((a, b) => b.avg_tables - a.avg_tables || b.samples - a.samples)[0] || null;
    
    const peakPayload = {
      venue_filter: resolvedVenueName || safeVenueId || 'all',
      data_points: data.length,
      // true when the 5,000-snapshot page ceiling was hit — the aggregate covers
      // only the most recent slice of the 14-day window, not all of it.
      truncated,
      period: '14 days',
      timezone: venueTz,
      observed_days: coverage.observedDays,
      data_mode: 'observed_history',
      data_basis: 'positive_observed_tables',
      truth_contract_version: PNM_TRUTH_CONTRACT_VERSION,
      peak_hours: peakHours.slice(0, 6),
      peak_days: peakDays,
      heatmap: heatmapGrid,
      best_time: bestSlot ? `${bestSlot.day_label} at ${bestSlot.hour_label}` : null,
      analyzed_at: new Date().toISOString(),
    };
    const { analyzed_at: _omitPeakTs, ...peakHashBase } = peakPayload;
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    return sendJsonWithEtag(req, res, peakPayload, { prefix: 'peak', hashSource: peakHashBase });
  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('Peak activity error:', err);
    res.setHeader('Cache-Control', 'private, no-store');
    // Never echo the raw DB/driver message back to the client.
    res.status(500).json({ error: 'Internal server error' });
  }
}

function formatHour(h) {
  if (h === 0) return '12am';
  if (h === 12) return '12pm';
  return h < 12 ? `${h}am` : `${h - 12}pm`;
}
