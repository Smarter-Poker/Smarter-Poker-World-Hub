import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { operatorHoldsPermission } from '../../../src/lib/horses/operatorGate.js';
import { PERMISSIONS } from '../../../src/lib/horses/permissions.js';
/**
 * /api/admin/scraper-health.js
 *
 * Returns health data for the Smarter.Poker scraping daemons, and is careful
 * to distinguish "broken" from "we have no telemetry for this".
 *
 * HEARTBEAT SOURCE (fixed 2026-08-26): heartbeats are read from the
 * `scraper_metrics` table in Supabase, NOT from the filesystem. The previous
 * implementation read JSON files under a hardcoded macOS path
 * (/Users/smarter.poker/Documents/...) which never exists on Vercel, so
 * readHeartbeat() always returned null and the healthy/warning/dead counts
 * were permanently 0.
 *
 * HONEST STATUSES (fixed 2026-08-26, round two). Only ONE source publishes
 * into scraper_metrics in production: `pokeratlas` (1,156 rows, last cycle
 * 2026-08-23). Nothing writes `bravo`, and the seven non-live daemons were
 * never instrumented at all. The route nevertheless scored all nine on the
 * same scale, so seven sat permanently at 'unknown', bravo sat permanently at
 * 'unknown', and the /horses nav carried a permanent red alarm for daemons
 * that were never reporting in the first place.
 *
 * The instrumented set is now DISCOVERED from the distinct `source` values in
 * scraper_metrics rather than hardcoded, and each daemon lands in exactly one
 * of five states:
 *
 *   healthy | warning | dead   — instrumented, scored on heartbeat staleness.
 *                                 Only these can be 'dead'.
 *   not_instrumented           — publishes no scraper_metrics row. Not a
 *                                 fault: there is simply no signal. Never
 *                                 counts toward deadCount.
 *   disabled                   — deliberately switched off. Bravo is the only
 *                                 one: the live Bravo scraper is INTENTIONALLY
 *                                 off per .agent/workflows/live-cash-games-policy.md,
 *                                 and Cash Games Running is published from
 *                                 modelled history instead. Reporting that as
 *                                 a failure is reporting a decision as a bug.
 *
 * Uses the shared src/lib/supabaseServerClient (project rule: never import
 * @supabase/supabase-js raw in an API route).
 */

import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { classifyScraperHealth } from '../../../src/lib/poker-near-me/dailyTournamentData.mjs';


let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    // [2026-12-10, WH-E2] The service key or nothing. The anon key fallback
    // made an operator console read as a public client when the service key
    // was unset, which then failed in ways that looked like empty data.
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!key) throw new Error('Supabase service credentials are not configured');
    _supabase = createClient(url, key);
  }
  return _supabase;
}

// Upper bound on the ordered scraper_metrics scan used to discover recently
// active sources; supplemented by per-daemon heartbeat probes so low-frequency
// (24h / 72h) daemons are never evicted by high-frequency 15-minute slices.
const SOURCE_SCAN_CAP = 1000;

// Daemons that are OFF ON PURPOSE, with the reason a human needs to read.
// These are never scored and never counted as a fault.
const DISABLED_DAEMONS = {
  bravo: 'Intentionally disabled. The Bravo live scraper is switched off by policy (.agent/workflows/live-cash-games-policy.md); Cash Games Running is published from modelled history, not a live Bravo scrape. Absence of Bravo heartbeats is the expected state, not a fault.',
};

// hasOwnProperty, not a bare lookup: daemon ids partly come from a DB column,
// and a source literally named "constructor" would otherwise resolve to a
// truthy inherited property and be reported as deliberately disabled.
function disabledReason(id) {
  return Object.prototype.hasOwnProperty.call(DISABLED_DAEMONS, id) ? DISABLED_DAEMONS[id] : null;
}

// Explanation attached to any daemon that simply does not report telemetry.
const NOT_INSTRUMENTED_REASON =
  'Not instrumented. This daemon writes no rows into scraper_metrics, so there is no heartbeat to score. Its status is unknown-by-design rather than unhealthy, and it is excluded from the dead count. Add a scraper_metrics write to its cycle loop to bring it under monitoring.';

// Daemon display metadata, cadence thresholds, and persisted output tables
const DAEMON_META = [
  { id: 'bravo',                      label: 'Bravo Live Scraper',        type: 'live',       interval: '15 min' },
  { id: 'bravo-simulator',            label: 'Modeled Cash Activity',     type: 'model',      interval: '15 min',   healthyMinutes: 30,   deadMinutes: 60,   dataTable: 'venue_live_tables',       timestampCol: 'scrape_timestamp' },
  { id: 'pokeratlas',                 label: 'PokerAtlas Live Scraper',   type: 'live',       interval: '15 min',   healthyMinutes: 30,   deadMinutes: 60,   dataTable: 'venue_live_tables',       timestampCol: 'scrape_timestamp' },
  { id: 'series-scraper',             label: 'Series Scraper',            type: 'tournament', interval: '6 hours',  healthyMinutes: 420,  deadMinutes: 900,  dataTable: 'poker_series',            timestampCol: 'scrape_timestamp' },
  { id: 'tournament-schedule-daemon', label: 'Tournament Schedule',       type: 'tournament', interval: '24 hours', healthyMinutes: 1800, deadMinutes: 2880, dataTable: 'venue_daily_tournaments', timestampCol: 'scrape_timestamp' },
  { id: 'tour-scraper',               label: 'Poker Tour Scraper',        type: 'tour',       interval: '72 hours', healthyMinutes: 4500, deadMinutes: 8640, dataTable: 'tour_source_registry',    timestampCol: 'last_checked_at' },
  { id: 'pokeratlas-tournaments',     label: 'PokerAtlas Tournaments',    type: 'tournament', interval: '24 hours', healthyMinutes: 1800, deadMinutes: 2880 },
  { id: 'charity-scraper',            label: 'Charity Scraper',           type: 'charity',    interval: '72 hours', healthyMinutes: 4500, deadMinutes: 8640 },
  { id: 'completeness-scraper',       label: 'Completeness Scraper',      type: 'tournament', interval: '6 hours',  healthyMinutes: 420,  deadMinutes: 900 },
  // scraper-watchdog (the Mac launchd job) was retired 2026-10-17: see
  // docs/changelog/2026-10-17-printful-status-and-the-retired-scraper-watchdog.md
  { id: 'memory-watchdog',            label: 'Memory Watchdog',           type: 'monitor',    interval: '5 min',    healthyMinutes: 15,   deadMinutes: 30 },
];

/**
 * Reads the most recent scrape-cycle row for a source and shapes it like the
 * old heartbeat JSON so the response contract is unchanged for the frontend.
 * Returns null when there is no row (daemon then reports 'unknown').
 */
async function readHeartbeat(source) {
  try {
    const baseColumns = 'source, cycle_start, duration_seconds, venues_scraped, venues_with_data, errors, records_saved, created_at';
    const truthColumns = `${baseColumns}, run_status, records_attempted, records_rejected, status_reason`;
    let result = await getSupabase()
      .from('scraper_metrics')
      .select(truthColumns)
      .eq('source', source)
      .order('cycle_start', { ascending: false })
      .limit(1)
      .maybeSingle();

    // Deployment compatibility only: code can run while the truth migration is
    // propagating, but legacy rows are explicitly marked and cannot earn a
    // zero-output healthy state.
    if (result.error && ['42703', 'PGRST204'].includes(result.error.code)) {
      result = await getSupabase()
        .from('scraper_metrics')
        .select(baseColumns)
        .eq('source', source)
        .order('cycle_start', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (result.data) result.data = { ...result.data, run_status: 'legacy' };
    }
    const { data, error } = result;

    if (error) {
      console.warn('[scraper-health] scraper_metrics read failed for', source, error.message || error);
      return null;
    }
    if (!data || Array.isArray(data) || typeof data !== 'object') return null;
    if (!data.cycle_start && !data.created_at && data.source === undefined) return null;

    return {
      status: (data.errors || 0) > 0 ? 'errors' : 'ok',
      pid: null,
      cycle: null,
      records_saved: data.records_saved,
      venues_with_data: data.venues_with_data,
      progress: data.venues_scraped != null && data.venues_with_data != null
        ? `${data.venues_with_data}/${data.venues_scraped}`
        : null,
      regions_scraped: null,
      errors: data.errors,
      run_status: data.run_status || 'legacy',
      records_attempted: data.records_attempted ?? null,
      records_rejected: data.records_rejected ?? null,
      status_reason: data.status_reason || null,
      duration_seconds: data.duration_seconds,
      timestamp: data.cycle_start || data.created_at,
    };
  } catch (err) {
    console.warn('[scraper-health] heartbeat lookup threw for', source, err?.message || err);
    return null;
  }
}

// Latest persisted output timestamp for a daemon's own target table (data freshness, not liveness).
async function readLastSave(daemonMeta) {
  const source = typeof daemonMeta === 'string' ? daemonMeta : daemonMeta?.id;
  const dataTable = typeof daemonMeta === 'object' ? daemonMeta?.dataTable : null;
  const timestampCol = typeof daemonMeta === 'object' ? daemonMeta?.timestampCol : null;
  if (!dataTable || !timestampCol) return null;

  try {
    let query = getSupabase()
      .from(dataTable)
      .select(timestampCol)
      .not(timestampCol, 'is', null);
    if (dataTable === 'venue_live_tables') {
      if (source === 'bravo-simulator') {
        query = query.eq('source', 'bravo').like('scrape_batch_id', 'sim-%');
      } else {
        query = query.eq('source', source);
      }
    } else if (dataTable === 'venue_daily_tournaments' || dataTable === 'tour_source_registry') {
      query = query.eq('is_active', true);
    }
    const { data, error } = await query
      .order(timestampCol, { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) {
      console.warn(`[scraper-health] ${dataTable} read failed for`, source, error.message || error);
      return null;
    }
    if (!data || Array.isArray(data) || typeof data !== 'object') return null;
    return data[timestampCol] || null;
  } catch (err) {
    console.warn('[scraper-health] last-save lookup threw for', source, err?.message || err);
    return null;
  }
}

/**
 * Which sources actually publish telemetry. PostgREST cannot express
 * SELECT DISTINCT and this project has aggregate functions disabled
 * (`source.count()` returns PGRST123), so the source column is pulled from
 * the most recent rows and de-duplicated here. Returns null — not an empty set —
 * when the read fails, so a broken query is never mistaken for "nothing is instrumented".
 */
async function readInstrumentedSources() {
  try {
    const { data, error } = await getSupabase()
      .from('scraper_metrics')
      .select('source')
      .not('source', 'is', null)
      .order('cycle_start', { ascending: false })
      .limit(1000);

    if (error) {
      console.warn('[scraper-health] scraper_metrics source scan failed:', error.message || error);
      return null;
    }
    return new Set((data || []).map(r => r.source).filter(Boolean));
  } catch (err) {
    console.warn('[scraper-health] source scan threw:', err?.message || err);
    return null;
  }
}

function staleness(isoTimestamp) {
  if (!isoTimestamp) return null;
  const diff = (Date.now() - new Date(isoTimestamp).getTime()) / 1000 / 60;
  return Math.round(diff);
}

async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  // The dashboard polls this every 60 seconds — bound it.
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  // Auth check — require valid Supabase session token
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'Not authenticated' });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return res.status(503).json({ error: 'Scraper health is not configured' });

  // Verify the JWT and resolve canonical console.read, including named grants.
  // A legacy profile role alone cannot express an enforced narrowed grant.
  let user = null;
  try {
    const { data: authData, error: authErr } = await getSupabase().auth.getUser(token);
    user = authData?.user || null;
    if (authErr || !user) return res.status(401).json({ error: 'Invalid session' });
  } catch (err) {
    console.warn('[scraper-health] auth check threw:', err?.message || err);
    return res.status(401).json({ error: 'Auth failed' });
  }

  const { data: profile } = await getSupabase()
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();

  const gate = await operatorHoldsPermission(getSupabase(), { userId: user.id, profileRole: profile?.role || null }, PERMISSIONS.CONSOLE_READ);
  if (!gate.ok) {
    return res.status(403).json({ error: 'Admin access required' });
  }

  // Which daemons actually report telemetry, discovered rather than assumed.
  // Also probe each non-disabled DAEMON_META entry directly so a 24h or 72h
  // daemon is never evicted from `instrumentedSet` by 1,000+ 15-minute rows.
  const instrumented = await readInstrumentedSources();
  const scanFailed = instrumented === null;
  const instrumentedSet = instrumented || new Set();
  const preloadedHeartbeats = new Map();

  if (!scanFailed) {
    const metaProbes = await Promise.all(
      DAEMON_META
        .filter((d) => !disabledReason(d.id))
        .map(async (d) => [d.id, await readHeartbeat(d.id)]),
    );
    for (const [id, hb] of metaProbes) {
      preloadedHeartbeats.set(id, hb);
      if (hb) instrumentedSet.add(id);
    }
  }

  // Anything writing scraper_metrics that has no DAEMON_META entry is still
  // shown, so a newly instrumented scraper appears without a code change.
  const knownIds = new Set(DAEMON_META.map(d => d.id));
  const meta = [
    ...DAEMON_META,
    ...[...instrumentedSet]
      .filter(id => !knownIds.has(id))
      .map(id => ({ id, label: id, type: 'unclassified', interval: 'unknown', healthyMinutes: 30, deadMinutes: 60 })),
  ];

  // Score only what can be scored. A disabled daemon is never read, and an
  // uninstrumented one has nothing to read.
  const scored = meta.filter(d => !disabledReason(d.id) && instrumentedSet.has(d.id));

  const readings = await Promise.all(scored.map(async (d) => {
    const heartbeatPromise = preloadedHeartbeats.has(d.id)
      ? Promise.resolve(preloadedHeartbeats.get(d.id))
      : readHeartbeat(d.id);
    const [heartbeat, lastSave] = await Promise.all([heartbeatPromise, readLastSave(d)]);
    return [d.id, { heartbeat, lastSave }];
  }));
  const byId = new Map(readings);

  const daemons = meta.map((d) => {
    const reading = byId.get(d.id) || { heartbeat: null, lastSave: null };
    const heartbeat = reading.heartbeat;
    const hbStaleMin = staleness(heartbeat?.timestamp);
    const dbStaleMin = staleness(reading.lastSave);
    const daemonHealthyMin = Number.isFinite(d.healthyMinutes) ? d.healthyMinutes : 30;
    const daemonDeadMin = Number.isFinite(d.deadMinutes) ? d.deadMinutes : 60;

    // DISABLED         = off on purpose. Not a fault, never scored.
    // NOT_INSTRUMENTED = writes no scraper_metrics row. No signal, so no
    //                    verdict. Never counts as dead.
    // HEALTHY          = heartbeat within daemon's cadence healthyMinutes
    // WARNING          = between healthyMinutes and deadMinutes
    // DEAD             = >deadMinutes. Reachable ONLY when the daemon is genuinely
    //                    instrumented and its heartbeat is genuinely stale.
    // UNKNOWN          = instrumented, but the heartbeat read came back empty
    //                    or the source scan itself failed.
    let status;
    let statusReason = null;

    const offByPolicy = disabledReason(d.id);
    if (offByPolicy) {
      status = 'disabled';
      statusReason = offByPolicy;
    } else if (scanFailed) {
      status = 'unknown';
      statusReason = 'The scraper_metrics source scan failed, so no daemon could be classified on this request.';
    } else if (!instrumentedSet.has(d.id)) {
      status = 'not_instrumented';
      statusReason = NOT_INSTRUMENTED_REASON;
    } else if (heartbeat && hbStaleMin !== null) {
      const classification = classifyScraperHealth({
        heartbeat,
        heartbeatStaleMinutes: hbStaleMin,
        dataStaleMinutes: dbStaleMin,
        healthyMinutes: daemonHealthyMin,
        deadMinutes: daemonDeadMin,
      });
      status = classification?.status || 'unknown';
      statusReason = classification?.reason || heartbeat.status_reason || null;
    } else {
      status = 'unknown';
      statusReason = 'This source appears in scraper_metrics but its latest cycle row could not be read.';
    }

    return {
      id: d.id,
      label: d.label,
      type: d.type,
      interval: d.interval,
      healthyMinutes: daemonHealthyMin,
      deadMinutes: daemonDeadMin,
      status,
      statusReason,
      instrumented: !offByPolicy && instrumentedSet.has(d.id),
      disabled: Boolean(offByPolicy),
      heartbeat: heartbeat ? {
        daemonStatus: heartbeat.status,
        pid: heartbeat.pid,
        cycle: heartbeat.cycle,
        recordsSaved: heartbeat.records_saved,
        venuesWithData: heartbeat.venues_with_data,
        progress: heartbeat.progress,
        regionsScraped: heartbeat.regions_scraped,
        errors: heartbeat.errors,
        runStatus: heartbeat.run_status,
        recordsAttempted: heartbeat.records_attempted,
        recordsRejected: heartbeat.records_rejected,
        statusReason: heartbeat.status_reason,
        durationSeconds: heartbeat.duration_seconds,
        timestamp: heartbeat.timestamp,
        staleMinutes: hbStaleMin,
      } : null,
      database: {
        lastSaveTimestamp: reading.lastSave,
        staleMinutes: dbStaleMin,
      },
    };
  });

  const countOf = (s) => daemons.filter(d => d.status === s).length;
  const notInstrumentedCount = countOf('not_instrumented');
  const disabledCount = countOf('disabled');
  const unknownCount = countOf('unknown');
  const deadCount = countOf('dead');

  const paDaemon = daemons.find(d => d.id === 'pokeratlas');
  const paStaleMin = paDaemon?.heartbeat?.staleMinutes ?? null;
  const paDbStaleMin = paDaemon?.database?.staleMinutes ?? null;

  const summary = {
    healthyCount: countOf('healthy'),
    warningCount: countOf('warning'),
    // Only genuinely instrumented-and-stale daemons land here. Disabled and
    // uninstrumented daemons cannot inflate this number, which is what the
    // /horses nav badge counts.
    deadCount,
    notInstrumentedCount,
    disabledCount,
    unknownCount,
    instrumentedCount: daemons.filter(d => d.instrumented).length,
    totalCount: daemons.length,
    // Bravo is off by policy, so it has no freshness to report.
    bravoFresh: null,
    pokeratlasFresh: paStaleMin !== null && paStaleMin <= (paDaemon?.healthyMinutes || 30),
    dataFresh: paDbStaleMin !== null && paDbStaleMin <= (paDaemon?.healthyMinutes || 30),
  };

  const noticeParts = [];
  if (scanFailed) {
    noticeParts.push('The scraper_metrics source scan failed on this request, so no daemon could be classified.');
  }
  if (disabledCount > 0) {
    noticeParts.push(`${disabledCount} daemon(s) are switched off on purpose and are not scored.`);
  }
  if (notInstrumentedCount > 0) {
    noticeParts.push(`${notInstrumentedCount} of ${daemons.length} daemons publish no heartbeat into scraper_metrics, so they are reported as not instrumented rather than as failing. They are excluded from the dead count.`);
  }
  if (deadCount > 0) {
    noticeParts.push(`${deadCount} instrumented daemon(s) are stale and need attention.`);
  }

  return res.status(200).json({
    success: true,
    timestamp: new Date().toISOString(),
    heartbeatSource: 'scraper_metrics',
    instrumentedSources: [...instrumentedSet].sort(),
    notice: noticeParts.length > 0 ? noticeParts.join(' ') : null,
    summary,
    daemons,
  });
}

// adminSession 'handler': this route authorises its own callers. operatorHoldsPermission(console.read): a console operator need not be a platform admin.
// Listed in __tests__/admin-wrapper-requires-the-admin-role.law.test.mjs.
export default withAdminSecondFactor(handler, { adminSession: 'handler' });
