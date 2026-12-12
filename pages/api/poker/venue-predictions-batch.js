/**
 * API: /api/poker/venue-predictions-batch
 * Returns compact prediction summaries for multiple venues in a single request.
 * Designed for the Poker Near Me venue card list — avoids N+1 API calls.
 *
 * Query params:
 *   venue_ids  - comma-separated venue IDs (max 50)
 *
 * Response shape per venue:
 *   { venue_id, best_time, quiet_hours, game_eta[], peak_days[], data_quality, has_data }
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import directorySnapshotData from '../../../data/poker-venue-directory-snapshot.json';
import { gameShortLabel } from '../../../src/components/poker-near-me/normalize-game';
import { resolveVenueTimeZone } from '../../../src/components/poker-near-me/pnm-utils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { sendJsonWithEtag } from '../../../src/lib/poker-near-me/httpCache.mjs';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import {
  PNM_TRUTH_CONTRACT_VERSION,
  QUALIFIED_OBSERVED_SOURCES,
  historicalCoverage,
  tableCountFromRow,
} from '../../../src/lib/poker-near-me/dataTruth';

/**
 * Bucket a snapshot by the VENUE's local hour/day instead of UTC.
 *
 * Snapshots are stored in UTC and were bucketed with getUTCHours()/getUTCDay()
 * and then formatted as bare local times ("Fri at 7 PM", "Usually opens Sat
 * 6 PM"). For a Las Vegas venue a 7 PM PT peak was published as 2 AM the next
 * day, and Friday-night traffic was attributed to Saturday. The sibling
 * game-predictions.js was already fixed for this; the batch endpoint was not.
 */
function getLocalParts(value, timeZone) {
  const dt = new Date(value);
  if (isNaN(dt.getTime())) return null;
  if (timeZone) {
    try {
      const local = new Date(dt.toLocaleString('en-US', { timeZone }));
      if (!isNaN(local.getTime())) return { hour: local.getHours(), day: local.getDay() };
    } catch (_tzErr) { /* fall through to UTC */ }
  }
  return { hour: dt.getUTCHours(), day: dt.getUTCDay() };
}

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey('poker/venue-predictions-batch');
    _supabase = createClient(url, key);
  }
  return _supabase;
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatHour(h) {
  if (h === 0) return '12 AM';
  if (h === 12) return '12 PM';
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

/**
 * Analyze a set of snapshot rows and produce a compact prediction summary.
 */
function analyzeVenueData(rows, timeZone) {
  const coverage = historicalCoverage(rows);
  if (!coverage.sufficientForPrediction) return null;
  const historyRows = coverage.qualifiedRows;

  // === Aggregate by game type ===
  const gameTypeBuckets = {};
  const hourCounts = {};  // Global hour aggregation for quiet/peak hours
  const dayCounts = {};   // Global day aggregation

  historyRows.forEach(row => {
    const parts = getLocalParts(row.snapshot_time, timeZone);
    if (!parts) return;
    const { hour, day } = parts;
    const gameType = gameShortLabel(row.game_type || 'Unknown');
    const tables = tableCountFromRow(row);

    // Global hour/day tracking
    if (!hourCounts[hour]) hourCounts[hour] = { count: 0, tables: 0 };
    hourCounts[hour].count++;
    hourCounts[hour].tables += tables;

    if (!dayCounts[day]) dayCounts[day] = { count: 0, tables: 0 };
    dayCounts[day].count++;
    dayCounts[day].tables += tables;

    // Per-game tracking
    if (!gameTypeBuckets[gameType]) {
      gameTypeBuckets[gameType] = { hourCounts: {}, dayCounts: {}, totalSnapshots: 0 };
    }
    const bucket = gameTypeBuckets[gameType];
    bucket.totalSnapshots++;
    if (!bucket.hourCounts[hour]) bucket.hourCounts[hour] = { count: 0, tables: 0 };
    bucket.hourCounts[hour].count++;
    bucket.hourCounts[hour].tables += tables;
    if (!bucket.dayCounts[day]) bucket.dayCounts[day] = { count: 0, tables: 0 };
    bucket.dayCounts[day].count++;
    bucket.dayCounts[day].tables += tables;
  });

  // === Peak time (global) ===
  const peakHourEntries = Object.entries(hourCounts || {})
    .map(([h, v]) => ({ hour: parseInt(h), freq: v.count, avgTables: v.tables / v.count }))
    .sort((a, b) => b.avgTables - a.avgTables || b.freq - a.freq);
  const peakDayEntries = Object.entries(dayCounts || {})
    .map(([d, v]) => ({ day: parseInt(d), freq: v.count, avgTables: v.tables / v.count }))
    .sort((a, b) => b.avgTables - a.avgTables || b.freq - a.freq);

  const bestHour = peakHourEntries[0] || null;
  const bestDay = peakDayEntries[0] || null;
  const best_time = bestDay && bestHour
    ? `${DAY_SHORT[bestDay.day]} at ${formatHour(bestHour.hour)}`
    : null;

  // === Peak days (top 3) ===
  const peak_days = peakDayEntries.slice(0, 3).map(d => DAY_SHORT[d.day]);

  // === Day activity scores for mini bar chart (7 values, 0-100) ===
  const maxDayAverage = Math.max(...Object.values(dayCounts || {}).map(d => d.tables / d.count), 1);
  const day_scores = [];
  for (let d = 0; d < 7; d++) {
    const dc = dayCounts[d];
    day_scores.push(dc ? Math.round(((dc.tables / dc.count) / maxDayAverage) * 100) : 0);
  }

  // === Quiet hours analysis ===
  // Find contiguous blocks of low activity
  const quietThreshold = peakHourEntries.length > 4
    ? peakHourEntries[Math.floor(peakHourEntries.length * 0.7)]?.freq || 0
    : 0;

  // Identify quiet days (bottom 40% of day frequency)
  const quietDayThreshold = peakDayEntries.length > 3
    ? peakDayEntries[Math.floor(peakDayEntries.length * 0.6)]?.freq || 0
    : 0;
  const quietDays = peakDayEntries
    .filter(d => d.freq <= quietDayThreshold)
    .map(d => d.day)
    .sort((a, b) => a - b);

  // Identify quiet hours (bottom 40%)
  const quietHours = peakHourEntries
    .filter(h => h.freq <= quietThreshold)
    .map(h => h.hour)
    .sort((a, b) => a - b);

  let quiet_hours = null;
  if (quietDays.length > 0 && quietHours.length > 0) {
    // Build natural language: "Mon-Wed before 4 PM"
    const dayRanges = buildDayRanges(quietDays);
    const hourDesc = describeQuietHours(quietHours);
    if (dayRanges && hourDesc) {
      quiet_hours = `${dayRanges} ${hourDesc}`;
    }
  } else if (quietHours.length > 0) {
    quiet_hours = describeQuietHours(quietHours);
  }

  // === Game-specific ETA (non-NLH predictions) ===
  const game_eta = [];
  Object.entries(gameTypeBuckets || {}).forEach(([gameType, bucket]) => {
    if (bucket.totalSnapshots < 5) return; // Need minimum data
    const gamePeakDays = Object.entries(bucket.dayCounts || {})
      .map(([d, v]) => ({ day: parseInt(d), freq: v.count }))
      .sort((a, b) => b.freq - a.freq);
    const gamePeakHours = Object.entries(bucket.hourCounts || {})
      .map(([h, v]) => ({ hour: parseInt(h), freq: v.count }))
      .sort((a, b) => b.freq - a.freq);

    if (gamePeakDays.length > 0 && gamePeakHours.length > 0) {
      const confidence = Math.min(Math.round((bucket.totalSnapshots / 50) * 100), 100);
      // Only include non-NLH game ETAs on cards (NLH is always running)
      // But always include if it's the only game type
      const isOnlyGame = Object.keys(gameTypeBuckets || {}).length === 1;
      if (gameType !== 'NLH' || isOnlyGame) {
        game_eta.push({
          game: gameType,
          label: `Usually opens ${DAY_SHORT[gamePeakDays[0].day]} ${formatHour(gamePeakHours[0].hour)}`,
          confidence,
        });
      }
    }
  });
  // Sort by confidence desc, limit to 2 for card display
  game_eta.sort((a, b) => b.confidence - a.confidence);

  // === Data quality ===
  const totalPoints = historyRows.length;
  const data_quality = coverage.observedDays >= 21 ? 'Excellent' : coverage.observedDays >= 14 ? 'Good' : 'Limited';

  return {
    best_time,
    quiet_hours,
    game_eta: game_eta.slice(0, 2),
    peak_days,
    day_scores,
    data_quality,
    data_points: totalPoints,
    observed_days: coverage.observedDays,
    data_mode: 'observed_history',
    data_basis: 'positive_observed_tables',
    truth_contract_version: PNM_TRUTH_CONTRACT_VERSION,
    has_data: true,
  };
}

/**
 * Convert array of day indices [1,2,3] into "Mon-Wed"
 */
function buildDayRanges(days) {
  if (days.length === 0) return null;
  if (days.length === 1) return DAY_SHORT[days[0]] + 's';

  // Check if contiguous
  let isContiguous = true;
  for (let i = 1; i < days.length; i++) {
    if (days[i] - days[i - 1] !== 1) { isContiguous = false; break; }
  }

  if (isContiguous && days.length >= 2) {
    return `${DAY_SHORT[days[0]]}-${DAY_SHORT[days[days.length - 1]]}`;
  }
  return days.map(d => DAY_SHORT[d]).join(', ');
}

/**
 * Convert array of quiet hours into natural language description.
 */
function describeQuietHours(hours) {
  if (hours.length === 0) return null;
  // Find the dominant pattern
  const morningHours = hours.filter(h => h < 12);
  const afternoonHours = hours.filter(h => h >= 12 && h < 17);
  const eveningHours = hours.filter(h => h >= 17);

  if (morningHours.length > afternoonHours.length && morningHours.length > eveningHours.length) {
    const maxMorning = Math.max(...morningHours);
    return `before ${formatHour(maxMorning + 1)}`;
  }
  if (afternoonHours.length > 0 && morningHours.length > 0) {
    return `before ${formatHour(Math.max(...afternoonHours) + 1)}`;
  }
  if (eveningHours.length > morningHours.length) {
    return `after ${formatHour(Math.min(...eveningHours))}`;
  }
  // Default: use first and last
  return `${formatHour(hours[0])}-${formatHour(hours[hours.length - 1])}`;
}

// Cache the venue ID→name map from static JSON (loaded once per cold start)
let _venueIdToName = null;
function getVenueIdToNameMap() {
  if (_venueIdToName) return _venueIdToName;
  _venueIdToName = {};
  (directorySnapshotData?.venues || []).forEach(v => {
    if (v.id && v.name) _venueIdToName[v.id] = v.name;
  });
  return _venueIdToName;
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  const safeQ = (v) => v ? (Array.isArray(v) ? String(v[0]) : typeof v === 'object' ? null : String(v)) : v;
  const venue_ids = safeQ(req.query.venue_ids);
  if (!venue_ids) {
    return res.status(400).json({ success: false, error: 'venue_ids required (comma-separated)' });
  }

  const ids = venue_ids.split(',').map(s => s.trim()).filter(Boolean).slice(0, 50);
  if (ids.length === 0) {
    return res.status(400).json({ success: false, error: 'No valid venue IDs provided' });
  }

  try {
    const supabase = getSupabase();
    const fourWeeksAgo = new Date(Date.now() - 28 * 24 * 60 * 60 * 1000).toISOString();

    // Resolve venue IDs → names from static JSON (same source as frontend)
    const idToNameMap = getVenueIdToNameMap();
    const nameToId = {};
    const venueNamesArray = [];

    ids.forEach(id => {
      const intId = parseInt(id, 10);
      const name = idToNameMap[intId];
      if (name) {
        nameToId[name.toLowerCase()] = intId;
        venueNamesArray.push(name);
      }
    });

    if (venueNamesArray.length === 0) {
      res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
      return res.status(200).json({
        success: true,
        predictions: {},
        data_mode: 'none',
        data_basis: 'positive_observed_tables',
        truth_contract_version: PNM_TRUTH_CONTRACT_VERSION,
      });
    }

    // Resolve each venue's timezone so the buckets below are venue-local.
    // Prefers poker_venues.timezone, falls back to the state map.
    const tzByVenueId = {};
    try {
      const numericIds = ids.map(id => parseInt(id, 10)).filter(n => !isNaN(n) && n > 0);
      if (numericIds.length > 0) {
        const { data: venueRows } = await supabase
          .from('poker_venues')
          .select('id, state, timezone')
          .in('id', numericIds);
        (venueRows || []).forEach(v => {
          const tz = resolveVenueTimeZone(v);
          if (tz) tzByVenueId[Number(v.id)] = tz;
        });
      }
    } catch (tzErr) {
      console.warn('venue-predictions-batch: timezone lookup failed (non-fatal):', tzErr?.message || tzErr);
    }

    // Fetch history for all these venues by name from game_live_history
    let historyData = [];
    // Batch venue names in chunks. `.limit(10000)` was silently truncated to the
    // project's 1000-row cap, so 20 venues shared a single 1000-row budget over
    // a 28-day window: one busy venue consumed nearly all of it and starved the
    // other 19 into `has_data: false`. Page each chunk with .range() and halve
    // the chunk size so every venue gets a usable share of the row budget.
    const HISTORY_CHUNK = 10;
    const HISTORY_PAGE_SIZE = 1000;
    const HISTORY_MAX_PAGES = 5; // 5,000 rows per chunk of 10 venues
    let anyChunkFailed = false;
    for (let i = 0; i < venueNamesArray.length; i += HISTORY_CHUNK) {
      const batch = venueNamesArray.slice(i, i + HISTORY_CHUNK);
      let chunkFailed = false;

      for (let page = 0; page < HISTORY_MAX_PAGES; page++) {
        const { data, error } = await supabase
          .from('game_live_history')
          .select('venue_name, game_type, tables, waiting, source, batch_id, snapshot_time')
          .gte('snapshot_time', fourWeeksAgo)
          .in('venue_name', batch)
          .in('source', QUALIFIED_OBSERVED_SOURCES)
          .gt('tables', 0)
          // DESCENDING: with ascending order the row cap discarded the most
          // RECENT snapshots first, so once a venue set exceeded the cap inside
          // the 28-day window "best time to go" was computed entirely from the
          // oldest data and stopped responding to current traffic patterns.
          .order('snapshot_time', { ascending: false })
          .range(page * HISTORY_PAGE_SIZE, (page + 1) * HISTORY_PAGE_SIZE - 1);

        if (error) {
          if (error.code === '42P01' || error.code === '42703') {
            // Table not ready — return empty state for all
            const predictions = {};
            ids.forEach(id => { predictions[id] = { has_data: false }; });
            return res.status(200).json({
              success: true,
              predictions,
              data_mode: 'none',
              data_basis: 'positive_observed_tables',
              truth_contract_version: PNM_TRUTH_CONTRACT_VERSION,
            });
          }
          console.warn('venue-predictions-batch: history query error:', error.message);
          chunkFailed = true;
          anyChunkFailed = true;
          break;
        }
        if (!data || data.length === 0) break;
        historyData = historyData.concat(data);
        if (data.length < HISTORY_PAGE_SIZE) break;
      }
      if (chunkFailed) continue;
    }

    // Group history by venue ID
    const byVenue = {};
    historyData.forEach(row => {
      const venueName = (row.venue_name || '').toLowerCase();
      const venueId = nameToId[venueName];
      if (!venueId) return;
      if (!byVenue[venueId]) byVenue[venueId] = [];
      byVenue[venueId].push(row);
    });

    // Analyze each venue
    const predictions = {};
    ids.forEach(id => {
      const intId = parseInt(id, 10);
      const rows = byVenue[intId];
      if (!rows || rows.length < 5) {
        predictions[id] = { has_data: false };
        return;
      }
      const analysis = analyzeVenueData(rows, tzByVenueId[intId] || null);
      predictions[id] = analysis || { has_data: false };
      if (analysis) {
        predictions[id].venue_id = intId;
        predictions[id].timezone = tzByVenueId[intId] || null;
      }
    });

    // Cache aggressively when complete; never pin partial/errored batch responses.
    const batchPayload = {
      success: true,
      predictions,
      data_mode: Object.values(predictions).some((prediction) => prediction?.has_data)
        ? 'observed_history'
        : 'none',
      data_basis: 'positive_observed_tables',
      truth_contract_version: PNM_TRUTH_CONTRACT_VERSION,
      analyzed_at: new Date().toISOString(),
    };
    const { analyzed_at: _omitBatchTs, ...batchHashBase } = batchPayload;
    return sendJsonWithEtag(req, res, batchPayload, {
      prefix: 'vpredb',
      cacheControl: anyChunkFailed ? 'private, no-store' : 'public, s-maxage=300, stale-while-revalidate=600',
      skipEtag: Boolean(anyChunkFailed),
      hashSource: batchHashBase,
    });
  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('venue-predictions-batch error:', err);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
