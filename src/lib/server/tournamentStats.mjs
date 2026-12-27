/**
 * LIVE weekly tournament counts, read from the same served daily tournament
 * directory the site shows players. Server-only.
 *
 * A week is the next seven calendar dates starting today in UTC. Each date is
 * qualified and de-duplicated with the same rules as
 * /api/poker/daily-tournaments?exact_date=YYYY-MM-DD. The public label is the
 * exact sum, never a rounded marketing floor.
 *
 * When the database cannot answer, the snapshot in
 * src/lib/research/tournamentDirectoryFacts.mjs is used.
 */
import { serviceRoleKeyOrNull } from './serviceRoleKey.js';
import { applyListedRoomFilter } from '../poker-near-me/listedRooms.mjs';
import {
  fetchAllDailyTournamentRows,
  combineDailyTournamentQueryResults,
} from '../poker-near-me/dailyTournamentData.mjs';
import {
  qualifyDailyTournamentRows,
  collapseDuplicateDailyTournaments,
} from '../poker-near-me/dailyTournamentServing.mjs';
import {
  DIRECTORY_WEEK_EVENTS,
  DIRECTORY_WEEK_READ_AT,
  WEEKLY_TOURNAMENT_LABEL,
} from '../research/tournamentDirectoryFacts.mjs';

export const TOURNAMENT_STATS_CACHE_MS = 5 * 60 * 1000;
export const TOURNAMENT_STATS_TIMEOUT_MS = 8000;

export const SNAPSHOT_TOURNAMENT_STATS = Object.freeze({
  source: 'snapshot',
  readAt: DIRECTORY_WEEK_READ_AT,
  weekEvents: DIRECTORY_WEEK_EVENTS,
  label: WEEKLY_TOURNAMENT_LABEL,
});

let cache = null;
let inflight = null;
let clientOverride = null;

export function resetTournamentStatsCache() {
  cache = null;
  inflight = null;
}

export function setTournamentStatsClientForTests(client) {
  clientOverride = client || null;
  resetTournamentStatsCache();
}

async function defaultClient() {
  if (clientOverride) return clientOverride;
  const { createClient } = await import('../supabaseServerClient.js');
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = serviceRoleKeyOrNull('src/lib/server/tournamentStats');
  if (!url || !key) throw new Error('tournamentStats: no Supabase URL or key in this environment');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function withTimeout(promise, ms) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`tournamentStats: no answer in ${ms} ms`)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

function isoDateUtc(date) {
  return date.toISOString().slice(0, 10);
}

function addUtcDays(iso, days) {
  const d = new Date(`${iso}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return isoDateUtc(d);
}

async function fetchListedVenues(client) {
  const rows = [];
  for (let from = 0; from < 10000; from += 1000) {
    const { data, error } = await applyListedRoomFilter(
      client.from('poker_venues').select('id,state,city,timezone'),
    )
      .order('id', { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(`tournamentStats: ${error.message || error.code || 'venue query failed'}`);
    const page = Array.isArray(data) ? data : [];
    rows.push(...page);
    if (page.length < 1000) break;
  }
  if (rows.length === 0) throw new Error('tournamentStats: the listed venue set came back empty');
  return rows;
}

async function fetchTournamentRows(client) {
  const result = await fetchAllDailyTournamentRows(
    () => client.from('venue_daily_tournaments')
      .select('*')
      .eq('is_active', true)
      .in('data_quality', ['scraped_verified', 'scraped_inferred', 'manual_research'])
      .or('is_suppressed.is.null,is_suppressed.eq.false')
      .order('id', { ascending: true }),
    { concurrency: 4 },
  );
  const combined = combineDailyTournamentQueryResults({ all: result });
  if (combined.error || combined.truncated) {
    throw new Error('tournamentStats: daily tournament read incomplete');
  }
  return combined.rows || [];
}

export function countServedWeekEvents(tournamentRows, venues, { now = new Date() } = {}) {
  const venuesById = new Map(venues.map((v) => [Number(v.id), v]));
  const start = isoDateUtc(now);
  let weekEvents = 0;
  for (let i = 0; i < 7; i += 1) {
    const date = addUtcDays(start, i);
    const qualified = qualifyDailyTournamentRows(tournamentRows, {
      anchor: { kind: 'date', date },
      venuesById,
      now,
    });
    const collapsed = collapseDuplicateDailyTournaments(qualified.rows);
    weekEvents += collapsed.rows.length;
  }
  return weekEvents;
}

async function readLive(client) {
  const c = client || (await defaultClient());
  const [venues, rows] = await withTimeout(
    Promise.all([fetchListedVenues(c), fetchTournamentRows(c)]),
    TOURNAMENT_STATS_TIMEOUT_MS,
  );
  const weekEvents = countServedWeekEvents(rows, venues);
  if (weekEvents <= 0) throw new Error('tournamentStats: the served week came back empty');
  return {
    source: 'live',
    readAt: new Date().toISOString(),
    weekEvents,
    label: String(weekEvents),
  };
}

async function load({ client, now = Date.now() } = {}) {
  if (!client && cache && now - cache.at < TOURNAMENT_STATS_CACHE_MS) return cache.stats;
  if (!client && inflight) return inflight;
  const p = readLive(client)
    .then((stats) => {
      if (!client) cache = { at: now, stats };
      return stats;
    })
    .finally(() => { if (!client) inflight = null; });
  if (!client) inflight = p;
  return p;
}

export async function getTournamentStats({ client, onFallback } = {}) {
  try {
    return await load({ client });
  } catch (error) {
    if (typeof onFallback === 'function') onFallback(error);
    return SNAPSHOT_TOURNAMENT_STATS;
  }
}

export async function getTournamentStatsProps(opts) {
  return JSON.parse(JSON.stringify(await getTournamentStats(opts)));
}
