/**
 * API: /api/poker/scraper-health
 * Health check endpoint for venue data scraper daemons.
 * 
 * Returns:
 *   - Status of each scraper (healthy/stale/dead)
 *   - Last scrape timestamp
 *   - Record counts
 *   - Minutes since last scrape
 *   - Any detected issues
 *
 * Thresholds (must match the code below and scraper-watchdog):
 *   - healthy, stale and dead limits: src/lib/poker-near-me/scraperCadence.mjs
 *
 * Source: the PokerAtlas catalog. The direct Bravo scraper is off by owner
 * policy (2026-08-01), and the Bravo saved-data estimator that depended on its
 * history was switched off on 2026-12-26: see
 * src/lib/poker-near-me/disabledScrapers.mjs. A scraper listed there is never
 * scored here (law: a-switched-off-scraper-is-never-scored).
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { collectorStatus, POKERATLAS_HEALTH } from '../../../src/lib/poker-near-me/scraperCadence.mjs';
import { reliableVenueHours } from '../../../src/lib/poker-near-me/venueHours.mjs';
import directorySnapshot from '../../../data/poker-venue-directory-snapshot.json';
import {
  classifyScraperHealth,
  fetchAllRows,
  parseScraperStatusReason,
} from '../../../src/lib/poker-near-me/dailyTournamentData.mjs';
import {
  authorizePokerOpsRead,
  sanitizePublicScraperHealth,
} from '../../../src/lib/poker-near-me/opsReadAuth';

// NOTE: Removed edge runtime — this handler uses Node.js Pages Router API (req.query/res.status/etc)
// and cannot run on Vercel Edge Runtime. Keep as Node.js runtime.

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('poker/scraper-health');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

async function readLatestMetric(supabase, source, nowIso) {
  const legacyColumns = 'source, cycle_start, records_saved, venues_scraped, venues_with_data, errors';
  const truthColumns = `${legacyColumns}, run_status, records_attempted, records_rejected, status_reason`;
  let result = await supabase
    .from('scraper_metrics')
    .select(truthColumns)
    .eq('source', source)
    .lte('cycle_start', nowIso)
    .order('cycle_start', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (result.error && ['42703', 'PGRST204'].includes(result.error.code)) {
    result = await supabase
      .from('scraper_metrics')
      .select(legacyColumns)
      .eq('source', source)
      .lte('cycle_start', nowIso)
      .order('cycle_start', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (result.data) result.data = { ...result.data, run_status: 'legacy' };
  }
  if (result.error) throw new Error(`Failed to fetch scraper metric: ${result.error.message}`);
  return result.data || null;
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // Unauthenticated and uncacheable, this used to be a full-table read that
  // anyone could hammer. Rate-limit it and let the edge hold the answer briefly.
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  try {
    const supabase = getSupabase();
    const access = await authorizePokerOpsRead(req, supabase);
    const now = new Date();
    const nowIso = now.toISOString();
    const issues = [];

    // 'bravo' is no longer scraped (removed 2026-05-23) — monitoring it emitted a
    // permanent "bravo: NO DATA FOUND" issue that could never clear.
    // DO NOT RETIRE POKERATLAS WITHOUT CHECKING scraper_metrics FIRST.
    // It was removed on 2026-08-29 on the belief that it was decommissioned.
    // It was not - it was six days into an outage, and it recovered the same
    // evening (watchdog: "ALL CLEAR ... recovered! Data is now 7 min fresh."
    // at 20:00:06 UTC). An empty sources list makes this endpoint report
    // "healthy" while monitoring nothing, which is worse than no endpoint.
    // A silent scraper and a retired scraper look identical from here; the
    // difference is visible in scraper_metrics.cycle_start. Check that.
    const sources = [{
      key: 'pokeratlas',
      metricSource: 'pokeratlas',
      dataSource: 'pokeratlas',
      observationKind: 'catalog',
      dataMode: 'catalog',
      isCatalog: true,
    }];
    const health = {};

    for (const sourceConfig of sources) {
      const {
        key: sourceKey,
        metricSource,
        dataSource,
        observationKind,
        dataMode,
        isCatalog: isCatalogSource,
      } = sourceConfig;
      // Read persisted data and its write-cycle metric together. Fresh source
      // rows alone cannot prove the latest scraper cycle succeeded.
      const [latestDataResult, latestMetric] = await Promise.all([
        supabase
          .from('venue_live_tables')
          .select('scrape_timestamp, scrape_batch_id')
          .eq('source', dataSource)
          .eq('observation_kind', observationKind)
          .lte('scrape_timestamp', nowIso)
          .order('scrape_timestamp', { ascending: false })
          .limit(1),
        readLatestMetric(supabase, metricSource, nowIso),
      ]);
      const { data: latestRows, error: latestErr } = latestDataResult;
      if (latestErr) {
        throw new Error(`Failed to fetch live tables: ${latestErr.message}`);
      }
      const latestRecord = (latestRows || [])[0] || null;
      const metricMinutesAgo = latestMetric?.cycle_start
        ? Math.round((now - new Date(latestMetric.cycle_start)) / 60000)
        : null;
      const runStatus = latestMetric?.run_status || null;
      const isHealthyCheckpoint = ['valid_empty', 'progress', 'maintenance'].includes(runStatus);

      // Total rows for the source, straight from Postgres.
      const totalResult = await supabase
        .from('venue_live_tables')
        .select('bravo_slug', { count: 'exact', head: true })
        .eq('source', dataSource)
        .eq('observation_kind', observationKind);
      if (totalResult.error) {
        throw new Error(`Failed to count ${sourceKey} rows: ${totalResult.error.message}`);
      }
      const totalRecords = totalResult.count;

      // Only the CURRENT batch is aggregated — that is the set the health of the
      // scraper is actually about, and it is a fraction of the table.
      let sourceData = [];
      if (latestRecord?.scrape_batch_id) {
        const batchResult = await fetchAllRows(() => supabase
          .from('venue_live_tables')
          .select('id, bravo_slug, tables_running, players_waiting')
          .eq('source', dataSource)
          .eq('observation_kind', observationKind)
          .eq('scrape_batch_id', latestRecord.scrape_batch_id)
          .order('id', { ascending: true }), { maxRows: 50000 });
        if (batchResult.error || batchResult.truncated) {
          throw new Error(`Failed to read complete ${sourceKey} batch: ${batchResult.error?.message || 'row ceiling reached'}`);
        }
        sourceData = batchResult.rows;
      }

      if (!latestRecord) {
        const checkpoint = classifyScraperHealth({
          heartbeat: latestMetric,
          heartbeatStaleMinutes: metricMinutesAgo,
          dataStaleMinutes: null,
          healthyMinutes: POKERATLAS_HEALTH.healthyMinutes,
          deadMinutes: POKERATLAS_HEALTH.deadMinutes,
        });
        // A fresh durable progress/maintenance checkpoint is meaningful even
        // before a catalog row exists. Every other no-data state stays dead.
        const status = isHealthyCheckpoint && checkpoint.status === 'healthy'
          ? 'healthy'
          : 'dead';
        if (status !== 'healthy') {
          issues.push(`${sourceKey}: ${checkpoint.reason || 'NO DATA FOUND'}`);
        }
        health[sourceKey] = {
          status,
          last_scrape: null,
          minutes_ago: null,
          records: 0,
          total_records: typeof totalRecords === 'number' ? totalRecords : null,
          venues: 0,
          tables_running: null,
          players_waiting: null,
          live_count_known: false,
          data_mode: dataMode,
          batch_id: null,
          last_cycle: latestMetric?.cycle_start || null,
          cycle_minutes_ago: metricMinutesAgo,
          run_status: runStatus,
          effective_run_status: checkpoint.status,
          records_attempted: latestMetric?.records_attempted ?? null,
          records_saved: latestMetric?.records_saved ?? null,
          records_rejected: latestMetric?.records_rejected ?? null,
          metric_status_reason: latestMetric?.status_reason || null,
          status_reason: checkpoint.reason || latestMetric?.status_reason || null,
          coverage: parseScraperStatusReason(latestMetric?.status_reason),
        };
        continue;
      }

      const lastScrape = new Date(latestRecord.scrape_timestamp);
      const minutesAgo = Math.round((now - lastScrape) / 60000);
      // `records` is now the size of the LATEST BATCH, which is what the anomaly
      // rule is meant to judge. It used to be every live row for the source.
      const records = sourceData.length;

      // Count unique venues + aggregate stats
      const venues = new Set(sourceData.map(r => r.bravo_slug)).size;
      // PokerAtlas rows are catalog identity, never a current table/waiting
      // observation. Keep their operational row count, but publish live counts
      // as unknown instead of aggregating legacy numeric fields.
      const tablesRunning = isCatalogSource
        ? null
        : sourceData.reduce((sum, r) => sum + (r.tables_running || 0), 0);
      const playersWaiting = isCatalogSource
        ? null
        : sourceData.reduce((sum, r) => sum + (r.players_waiting || 0), 0);

      const classification = classifyScraperHealth({
        heartbeat: latestMetric,
        heartbeatStaleMinutes: metricMinutesAgo,
        dataStaleMinutes: minutesAgo,
        healthyMinutes: POKERATLAS_HEALTH.healthyMinutes,
        deadMinutes: POKERATLAS_HEALTH.deadMinutes,
      });
      let status = classification.status;
      if (classification.reason && status !== 'healthy') {
        issues.push(`${sourceKey}: ${classification.reason}`);
      }

      const activeCatalogCount = typeof totalRecords === 'number' ? totalRecords : records;
      const lowRowAnomaly = isCatalogSource
        ? (records < 10 && activeCatalogCount < 10)
        : (records < 10);

      if (status !== 'dead' && !isHealthyCheckpoint && lowRowAnomaly) {
        // The old rule also fired on `records > 5000`. That ceiling was measured
        // against EVERY live row for the source, so as venue coverage expanded
        // the endpoint would permanently report 'anomaly' and return HTTP 503 —
        // paging whatever external monitor watches it, forever, over growth.
        // Only the low side (a batch that produced almost nothing) is a real
        // scraper failure signal. For multi-slice catalog sweeps (`pokeratlas`),
        // Slice #1 of a new sweep_batch_id holds only one slice while prior
        // slices remain active in `venue_live_tables`, so require the active
        // catalog itself to be depleted before raising an anomaly.
        status = 'anomaly';
        issues.push(`${sourceKey}: anomaly detected structurally compromised table counts (${records} rows)`);
      } else if (status !== 'dead' && !isHealthyCheckpoint) {
        // Completeness floor: for single-batch sources,
        // compare `venues` against 60% of trailing `venues_with_data` median;
        // for multi-slice catalog sources (`pokeratlas`), check active catalog
        // row count across `venue_live_tables` rather than penalizing a sparse
        // regional 9-minute slice.
        try {
          const { data: metricsData } = await supabase
            .from('scraper_metrics')
            .select('venues_scraped, venues_with_data, records_saved')
            .eq('source', metricSource)
            .lte('cycle_start', nowIso)
            .not('venues_scraped', 'is', null)
            .order('cycle_start', { ascending: false })
            .limit(15);

          if (metricsData && metricsData.length > 0) {
            if (isCatalogSource) {
              const trailingSaved = metricsData
                .map((m) => Number(m.records_saved))
                .filter((v) => Number.isFinite(v) && v > 0)
                .sort((a, b) => a - b);
              if (trailingSaved.length > 0) {
                const medianSaved = trailingSaved[Math.floor(trailingSaved.length / 2)];
                if (medianSaved >= 50 && activeCatalogCount < 50) {
                  status = 'anomaly';
                  issues.push(`${sourceKey}: anomaly detected poor catalog completeness (${activeCatalogCount} active rows vs trailing slice median ${medianSaved})`);
                }
              }
            } else {
              const trailingVenues = metricsData
                .map((m) => {
                  const withData = Number(m.venues_with_data);
                  if (Number.isFinite(withData) && withData > 0) return withData;
                  const scraped = Number(m.venues_scraped);
                  return Number.isFinite(scraped) && scraped > 0 ? scraped : null;
                })
                .filter((v) => v !== null)
                .sort((a, b) => a - b);
              if (trailingVenues.length > 0) {
                const medianVenues = trailingVenues[Math.floor(trailingVenues.length / 2)];
                const floor = Math.round(medianVenues * 0.6);
                const venuesWithData = Number.isFinite(Number(latestMetric?.venues_with_data)) && Number(latestMetric.venues_with_data) > 0
                  ? Math.min(venues, Number(latestMetric.venues_with_data))
                  : venues;
                if (venuesWithData < floor) {
                  status = 'anomaly';
                  issues.push(`${sourceKey}: anomaly detected poor completeness (${venuesWithData} venues vs trailing median ${medianVenues})`);
                }
              }
            }
          }
        } catch (metricsErr) {
          console.warn('[scraper-health] completeness check failed:', metricsErr?.message || metricsErr);
        }
      }

      health[sourceKey] = {
        status,
        last_scrape: latestRecord.scrape_timestamp,
        minutes_ago: minutesAgo,
        records,
        total_records: typeof totalRecords === 'number' ? totalRecords : null,
        venues,
        tables_running: tablesRunning,
        players_waiting: playersWaiting,
        live_count_known: !isCatalogSource,
        data_mode: dataMode,
        catalog_games: isCatalogSource ? records : 0,
        batch_id: latestRecord.scrape_batch_id,
        last_cycle: latestMetric?.cycle_start || null,
        cycle_minutes_ago: metricMinutesAgo,
        run_status: runStatus,
        effective_run_status: classification.status,
        records_attempted: latestMetric?.records_attempted ?? null,
        records_saved: latestMetric?.records_saved ?? null,
        records_rejected: latestMetric?.records_rejected ?? null,
        metric_status_reason: latestMetric?.status_reason || null,
        status_reason: classification.reason || latestMetric?.status_reason || null,
        coverage: parseScraperStatusReason(latestMetric?.status_reason),
      };
    }

    // Alert history contains internal operator messages. Never read or return it
    // for the unauthenticated compatibility response.
    let alertHistory = [];
    if (access.authorized) {
      try {
        const { data: ahData } = await supabase
          .from('scraper_watchdog_state')
          .select('value')
          .eq('key', 'alert_history')
          .maybeSingle();
        if (ahData && ahData.value) {
          alertHistory = typeof ahData.value === 'string' ? JSON.parse(ahData.value) : ahData.value;
        }
      } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
    }

    // Authenticated ops view also surfaces catalog collector freshness across
    // daily tournaments, tournament series, and poker tours without altering
    // the 30-minute live-table critical HTTP 503 contract.
    let catalogCollectors = null;
    if (access.authorized) {
      catalogCollectors = {};
      try {
        const [tournRes, seriesRes, toursRes] = await Promise.all([
          supabase
            .from('venue_daily_tournaments')
            .select('scrape_timestamp', { count: 'exact' })
            .eq('is_active', true)
            .not('scrape_timestamp', 'is', null)
            .order('scrape_timestamp', { ascending: false, nullsFirst: false })
            .limit(1),
          supabase
            .from('poker_series')
            .select('scrape_timestamp', { count: 'exact' })
            .not('scrape_timestamp', 'is', null)
            .order('scrape_timestamp', { ascending: false, nullsFirst: false })
            .limit(1),
          supabase
            .from('tour_source_registry')
            .select('tour_code, scrape_status, last_checked_at, events_count')
            .eq('is_active', true)
            .not('last_checked_at', 'is', null)
            .order('last_checked_at', { ascending: false, nullsFirst: false })
            .limit(40),
        ]);
        if (tournRes?.error) {
          catalogCollectors.tournaments = { status: 'error', reason: 'query_failed' };
        } else {
          const tLast = tournRes?.data?.[0]?.scrape_timestamp || null;
          const tHours = tLast ? Number(((now - new Date(tLast)) / 3600000).toFixed(1)) : null;
          catalogCollectors.tournaments = {
            status: tHours === null ? 'unknown' : tHours <= 36 ? 'healthy' : tHours <= 72 ? 'stale' : 'dead',
            last_scrape: tLast,
            hours_ago: tHours,
            active_rows: tournRes?.count ?? null,
          };
        }
        if (seriesRes?.error) {
          catalogCollectors.series = { status: 'error', reason: 'query_failed' };
        } else {
          const sLast = seriesRes?.data?.[0]?.scrape_timestamp || null;
          const sHours = sLast ? Number(((now - new Date(sLast)) / 3600000).toFixed(1)) : null;
          catalogCollectors.series = {
            status: sHours === null ? 'unknown' : sHours <= 24 ? 'healthy' : sHours <= 72 ? 'stale' : 'dead',
            last_scrape: sLast,
            hours_ago: sHours,
            total_series: seriesRes?.count ?? null,
          };
        }
        if (toursRes?.error) {
          catalogCollectors.tours = { status: 'error', reason: 'query_failed' };
        } else {
          const tourRows = Array.isArray(toursRes?.data) ? toursRes.data : [];
          const activeTours = tourRows.filter((r) => r.scrape_status === 'active').length;
          const errorTours = tourRows.filter((r) => r.scrape_status === 'error').map((r) => r.tour_code);
          const tourLast = tourRows.find((r) => r.last_checked_at)?.last_checked_at || null;
          const tourHours = tourLast ? Number(((now - new Date(tourLast)) / 3600000).toFixed(1)) : null;
          catalogCollectors.tours = {
            status: tourHours === null ? 'unknown' : errorTours.length > 3 ? 'stale' : tourHours <= 48 ? 'healthy' : 'stale',
            last_checked: tourLast,
            hours_ago: tourHours,
            tours_tracked: tourRows.length,
            tours_active: activeTours,
            tours_in_error: errorTours,
          };
        }
      } catch (_) {
        catalogCollectors = null;
      }
    }

    // The three collectors that run on one Mac. Public, as a status word and an
    // age only, because the hourly check that raises the alarm runs elsewhere
    // (openclaw pnm-collectors): a stopped machine cannot report itself.
    const [roomRead, seriesRun, tourRun] = await Promise.all([
      supabase.from('poker_venues').select('schedule_last_scraped_at')
        .not('schedule_last_scraped_at', 'is', null).lte('schedule_last_scraped_at', nowIso)
        .order('schedule_last_scraped_at', { ascending: false }).limit(1),
      ...['series-scraper', 'tour-scraper'].map((source) => supabase.from('scraper_metrics')
        .select('created_at').eq('source', source).lte('created_at', nowIso)
        .order('created_at', { ascending: false }).limit(1)),
    ]);
    const collectors = {
      tournaments: collectorStatus('tournaments', roomRead.data?.[0]?.schedule_last_scraped_at, now.getTime()),
      series: collectorStatus('series', seriesRun.data?.[0]?.created_at, now.getTime()),
      tours: collectorStatus('tours', tourRun.data?.[0]?.created_at, now.getTime()),
    };

    // A source with zero rows is the WORST failure mode (scraper dead long enough
    // that cleanup purged its rows), so it must escalate to critical/503 too.
    const scraperStatuses = Object.values(health).map(item => item.status);
    const overallStatus = scraperStatuses.some(status => ['dead', 'anomaly'].includes(status))
      ? 'critical'
      : scraperStatuses.some(status => ['warning', 'stale', 'unknown'].includes(status))
        ? 'warning'
        : 'healthy';

    let directoryHygiene = null;
    if (access.authorized) {
      const snapVenues = Array.isArray(directorySnapshot)
        ? directorySnapshot
        : (directorySnapshot?.venues || []);
      directoryHygiene = {
        total_venues: snapVenues.length,
        missing_logo: snapVenues.filter((v) => !v?.logo_url).length,
        missing_hours: snapVenues.filter((v) => !reliableVenueHours(v)).length,
        missing_stakes: snapVenues.filter((v) => !(Array.isArray(v?.games_offered) && v.games_offered.length > 0) && !v?.stakes_cash).length,
        missing_phone: snapVenues.filter((v) => !v?.phone).length,
        missing_website: snapVenues.filter((v) => !v?.website).length,
        missing_tables: snapVenues.filter((v) => !v?.poker_tables).length,
      };
    }

    // Return 200 for healthy/stale (operational), 503 only for dead/critical
    // This prevents external monitors from flagging normal staleness as outages
    const httpStatus = overallStatus === 'critical' ? 503 : 200;
    const detailedPayload = {
      status: overallStatus,
      checked_at: now.toISOString(),
      scrapers: health,
      collectors,
      ...(catalogCollectors ? { catalog_collectors: catalogCollectors } : {}),
      ...(directoryHygiene ? { directory_hygiene: directoryHygiene } : {}),
      issues,
      alert_history: alertHistory,
      thresholds: {
        healthy: `< ${POKERATLAS_HEALTH.healthyMinutes} minutes`,
        stale: `${POKERATLAS_HEALTH.healthyMinutes}-${POKERATLAS_HEALTH.deadMinutes} minutes`,
        dead: `> ${POKERATLAS_HEALTH.deadMinutes} minutes`,
      },
    };
    res.setHeader('Vary', 'Authorization, x-cron-secret, x-admin-secret');
    if (!access.authorized) {
      // Keep the simple uptime/freshness probe stable, but withhold batch ids,
      // reasons, alert history, counts, and raw cycle metrics.
      res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');
      return res.status(httpStatus).json(sanitizePublicScraperHealth(detailedPayload));
    }

    // Authenticated operations data must never enter a shared CDN cache.
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(httpStatus).json(detailedPayload);
  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('Scraper health check error:', err);
    return res.status(500).json({ error: 'Health check failed' });
  }
}
