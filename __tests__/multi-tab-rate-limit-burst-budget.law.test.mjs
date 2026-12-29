/**
 * MULTI-TAB & CONCURRENT-BURST RATE-LIMIT BUDGET CI GATE
 * (MULTI-TAB-BURST-BUDGET-1, 2026-12-29)
 *
 * Deterministically proves against the real `rateLimit`, `nearMissAt`,
 * `mostCallsInWindow`, and client/server coalescing & batching modules that
 * multi-tab boot storms, multi-panel mounts, 50-stop road-trip shares,
 * Printful catalog reconciliations, and 60-card Earn Diamonds scroll bursts
 * stay strictly below their 80% near-miss and 100% refusal ceilings.
 *
 * Shared-process hygiene (TEST-HYGIENE-LEAK-1):
 *   - Zero top-level `process.env`, `globalThis.fetch`, `Date.now`, or root hooks.
 *   - `resetRateLimitCountsForTest()` + `resetRefusalsForTest()` in every test
 *     body AND `t.after(...)`.
 *   - Explicit / relative timestamps so shifted-clock runs (+400 days) pass.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  LIMITS,
  applyRateLimit,
  rateLimit,
  resetRateLimitCountsForTest,
} from '../src/lib/apiRateLimit.js';
import { buildVenueIndex, cleanScrapedCity } from '../src/lib/poker-near-me/cityFromScrape.js';
import { getTodayCST } from '../src/lib/trivia/getTodayCST.js';
import {
  nearMissAt,
  pendingNearMisses,
  pendingRefusals,
  resetRefusalsForTest,
} from '../src/lib/rateLimitRefusals.mjs';
import { mostCallsInWindow } from '../src/lib/requestPace/windowCeiling.mjs';
import {
  fetchPokerSeriesJson,
  normalizePokerSeriesUrl,
  resetPokerSeriesClientCacheForTests,
} from '../src/lib/poker-near-me/seriesClientCache.mjs';
import {
  etagFetchJson,
  __resetEtagFetchCache,
} from '../src/lib/poker-near-me/offlineCache.js';
import {
  hydrateAcademyStudyNotes,
  clearUserScopedStudyNotesOnSignOut,
} from '../src/lib/academy/studyNotesSync.js';
import {
  AVATAR_IMAGE_MODEL_MAX_PER_MIN,
  claimAvatarImageModelSlot,
} from '../src/lib/avatars/avatarImageModelSlotGuard.mjs';
import {
  OFFERWALL_VIEW_BATCH_SIZE,
  OFFERWALL_VIEW_MIN_GAP_MS,
  createOfferwallViewBatcher,
} from '../src/lib/offerwall/viewImpressionBatcher.mjs';
import { buildPostbackHealth } from '../src/lib/offerwall/postbackHealth.mjs';
import { createRequire } from 'node:module';
import { createRouteContext, fakeSupabase, loadModule } from './helpers/api-route-vm.mjs';
import { fakeReq, fakeRes, loadRoute as loadOfferwallRoute } from './helpers/admin-second-factor-harness.mjs';
import * as apiEnvelope from '../src/lib/horses/apiEnvelope.js';
import * as validate from '../src/lib/horses/validate.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function attachLimiterCleanup(t) {
  resetRateLimitCountsForTest();
  resetRefusalsForTest();
  t.after(() => {
    resetRateLimitCountsForTest();
    resetRefusalsForTest();
  });
}

test('Burst Law 1: 35 simultaneous tabs mounting /api/auth/ensure-profile stay far below nearMissAt(30) = 24 via synchronous cross-tab lease', async (t) => {
  attachLimiterCleanup(t);

  const avatarCtx = read('src/contexts/AvatarContext.jsx');
  assert.match(avatarCtx, /const ensureKey = `sp_ensure_profile_ok:\$\{user\.id\}`;/);
  assert.match(avatarCtx, /const inflightKey = `sp_ensure_profile_inflight:\$\{user\.id\}`;/);
  assert.match(avatarCtx, /ENSURE_PROFILE_INFLIGHT_TTL_MS\s*=\s*20\s*\*\s*1000/);
  assert.match(avatarCtx, /ENSURE_PROFILE_RETRY_BACKOFF_MS\s*=\s*60\s*\*\s*1000/);

  const writeCap = LIMITS.write.max;
  assert.equal(writeCap, 30);
  assert.equal(nearMissAt(writeCap), 24);

  // Shared browser localStorage + 35 distinct per-tab sessionStorage maps.
  const sharedLocal = new Map();
  const uid = '11111111-2222-4333-8444-555555555555';
  const ensureKey = `sp_ensure_profile_ok:${uid}`;
  const inflightKey = `sp_ensure_profile_inflight:${uid}`;
  const ENSURE_PROFILE_TTL_MS = 10 * 60 * 1000;
  const ENSURE_PROFILE_INFLIGHT_TTL_MS = 20 * 1000;
  const baseNow = Date.now();

  let serverHits = 0;
  const simulateTabBoot = async (tabIndex, nowMs) => {
    const tabSession = new Map();
    const lastSessionOk = Number(tabSession.get(ensureKey) || 0);
    const lastLocalOk = Number(sharedLocal.get(ensureKey) || 0);
    if (
      (lastSessionOk > 0 && nowMs - lastSessionOk < ENSURE_PROFILE_TTL_MS)
      || (lastLocalOk > 0 && nowMs - lastLocalOk < ENSURE_PROFILE_TTL_MS)
    ) {
      return { dispatched: false };
    }
    const leaseUntil = Number(sharedLocal.get(inflightKey) || 0);
    if (leaseUntil > nowMs) {
      return { dispatched: false };
    }
    // Synchronous lease write BEFORE awaiting network fetch.
    sharedLocal.set(inflightKey, String(nowMs + ENSURE_PROFILE_INFLIGHT_TTL_MS));
    serverHits += 1;
    const rl = rateLimit(
      {
        url: '/api/auth/ensure-profile',
        headers: {
          'x-real-ip': '198.51.100.10',
          authorization: `Bearer ${'e'.repeat(40)}${uid.replace(/-/g, '')}`,
        },
      },
      LIMITS.write,
    );
    assert.equal(rl.ok, true, `tab ${tabIndex} ensure-profile must be accepted`);
    await Promise.resolve();
    sharedLocal.set(ensureKey, String(nowMs + 25));
    tabSession.set(ensureKey, String(nowMs + 25));
    sharedLocal.delete(inflightKey);
    return { dispatched: true };
  };

  // All 35 tabs boot in the exact same millisecond before the first response resolves.
  const outcomes = await Promise.all(
    Array.from({ length: 35 }, (_, idx) => simulateTabBoot(idx, baseNow)),
  );
  assert.equal(outcomes.filter((o) => o.dispatched).length, 1);
  assert.equal(serverHits, 1, '35 simultaneous tabs must collapse to 1 ensure-profile POST');
  assert.ok(serverHits < nearMissAt(writeCap), 'must stay strictly below nearMissAt(30) = 24');
  assert.equal(pendingRefusals().size, 0);
  assert.equal(pendingNearMisses().size, 0);
});

test('Burst Law 2: multi-tool Training workspace per-tool GET scopes + study-notes in-flight coalescing never approach nearMissAt(180) = 144', async (t) => {
  attachLimiterCleanup(t);

  const toolRecordsSrc = read('pages/api/training/tool-records.js');
  assert.match(toolRecordsSrc, /scope:\s*`tool-records:read:\$\{readToolScope\.toLowerCase\(\)\}`/);

  const toolCap = 180;
  assert.equal(nearMissAt(toolCap), 144);

  const tools = [
    'study_notes',
    'tournament_planner',
    'leak_finder',
    'range_builder',
    'hand_journal',
    'bankroll_coach',
    'preflop_drill',
    'icm_lab',
  ];

  // 8 tools * 25 reads each = 200 total workspace reads in one 60s window
  // (would have tripped near-miss 144 and 429 refusal 180 under a shared bucket!).
  for (const tool of tools) {
    for (let i = 0; i < 25; i += 1) {
      const rl = rateLimit(
        {
          url: `/api/training/tool-records?tool=${tool}`,
          headers: {
            'x-real-ip': '198.51.100.20',
            authorization: `Bearer ${'t'.repeat(40)}${'9'.repeat(32)}`,
          },
        },
        { max: toolCap, windowMs: 60_000, scope: `tool-records:read:${tool}` },
      );
      assert.equal(rl.ok, true, `${tool} read #${i + 1} must succeed`);
      assert.ok(toolCap - rl.remaining < nearMissAt(toolCap));
    }
  }

  // Concurrent study-notes hydrations coalesce to 1 upstream GET.
  const prevWindow = globalThis.window;
  const store = new Map();
  t.after(() => {
    clearUserScopedStudyNotesOnSignOut();
    globalThis.window = prevWindow;
  });
  globalThis.window = {
    localStorage: {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    addEventListener: () => {},
  };

  let studyGets = 0;
  let release;
  const barrier = new Promise((r) => { release = r; });
  const authedFetchFn = async () => {
    studyGets += 1;
    await barrier;
    return {
      ok: true,
      status: 200,
      json: async () => ({ records: [{ record_key: 'study_notes_snapshot', payload: { bookmarks: [], notes: [] } }] }),
    };
  };

  const hydrations = Array.from({ length: 10 }, () => (
    hydrateAcademyStudyNotes({ userId: 'u-training-burst', getAccessTokenFn: () => 'tok', authedFetchFn })
  ));
  release();
  const settled = await Promise.all(hydrations);
  assert.equal(studyGets, 1, '10 simultaneous study-notes mounts must share 1 GET');
  assert.ok(settled.every((r) => r.synced === true));
  assert.equal(pendingRefusals().size, 0);
  assert.equal(pendingNearMisses().size, 0);
});

test('Burst Law 3: rapid multi-tab clicks on /api/avatar/* block the 4th call client-side with 0 server 429 refusals', (t) => {
  attachLimiterCleanup(t);

  const prevLS = globalThis.localStorage;
  const ls = new Map();
  globalThis.localStorage = {
    getItem: (k) => (ls.has(k) ? ls.get(k) : null),
    setItem: (k, v) => ls.set(k, String(v)),
    removeItem: (k) => ls.delete(k),
  };
  t.after(() => {
    globalThis.localStorage = prevLS;
  });

  const t0 = Date.now();
  const uid = 'u-multi-tab-avatar';
  let serverCalls = 0;
  let server429s = 0;

  // Simulate 10 clicks across 3 tabs within 25 seconds (including an overlapping double-click).
  const clickSchedule = [
    { at: t0, holdMs: 500 },
    { at: t0 + 100, holdMs: 0 }, // overlapping double-click while #1 is in flight
    { at: t0 + 2_000, holdMs: 300 },
    { at: t0 + 5_000, holdMs: 300 },
    { at: t0 + 8_000, holdMs: 300 }, // 4th in 60s -> blocked client-side
    { at: t0 + 12_000, holdMs: 300 },
    { at: t0 + 18_000, holdMs: 300 },
    { at: t0 + 25_000, holdMs: 300 },
  ];

  let activeRelease = null;
  let activeReleaseAt = 0;

  for (const click of clickSchedule) {
    if (activeRelease && click.at >= activeReleaseAt) {
      activeRelease();
      activeRelease = null;
    }
    const slot = claimAvatarImageModelSlot(uid, click.at);
    if (!slot.allowed) continue;

    serverCalls += 1;
    if (serverCalls > AVATAR_IMAGE_MODEL_MAX_PER_MIN) {
      server429s += 1;
    }
    activeRelease = slot.release;
    activeReleaseAt = click.at + click.holdMs;
  }
  if (activeRelease) activeRelease();

  assert.equal(serverCalls, 3, 'at most 3 requests in 60s may reach /api/avatar/*');
  assert.equal(server429s, 0, 'client slot guard must prevent all server 429 refusals');
});

test('Burst Law 4: /api/poker/series normalizes dead GPS params, coalesces concurrent reads, batches 50 RoadTripPlanner stops in 1 GET, and skips mount double-fetches', async (t) => {
  attachLimiterCleanup(t);
  resetPokerSeriesClientCacheForTests();
  __resetEtagFetchCache();
  t.after(() => {
    resetPokerSeriesClientCacheForTests();
    __resetEtagFetchCache();
  });

  // 1. Canonical URL normalization strips dead lat/lng/radius/stakes/types and orders params.
  const u1 = normalizePokerSeriesUrl('/api/poker/series?limit=200&lat=36.1699&lng=-115.1398&radius=25&upcoming=true&stakes=1/2&types=casino');
  const u2 = normalizePokerSeriesUrl('/api/poker/series?upcoming=true&radius=100&lat=34.05&lng=-118.24&limit=200');
  assert.equal(u1, '/api/poker/series?limit=200&upcoming=true');
  assert.equal(u2, '/api/poker/series?limit=200&upcoming=true');

  // 2. Concurrent multi-caller reads (with one caller aborting mid-flight) coalesce to 1 fetch,
  //    and subsequent reads within 30s hit memory cache (0 extra fetches).
  let upstreamSeriesCalls = 0;
  let releaseSeries;
  const seriesGate = new Promise((r) => { releaseSeries = r; });
  const nowBase = Date.now();
  const fakeSeriesFetch = async (url) => {
    upstreamSeriesCalls += 1;
    const rl = rateLimit(
      { url, headers: { 'x-real-ip': '198.51.100.44' } },
      LIMITS.read,
    );
    assert.equal(rl.ok, true);
    await seriesGate;
    return {
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: [{ id: 101, name: 'WSOP' }], total: 1, meta: { degraded: false } }),
    };
  };

  const aborter = new AbortController();
  const abortedCall = fetchPokerSeriesJson(
    '/api/poker/series?upcoming=true&limit=200&lat=36.1&lng=-115.1&radius=5',
    { signal: aborter.signal, fetchImpl: fakeSeriesFetch, now: () => nowBase },
  );
  const liveCalls = Array.from({ length: 15 }, (_, idx) => fetchPokerSeriesJson(
    `/api/poker/series?limit=200&upcoming=true&radius=${(idx + 1) * 10}&lat=36.${idx}&lng=-115.${idx}`,
    { fetchImpl: fakeSeriesFetch, now: () => nowBase },
  ));
  aborter.abort();
  await assert.rejects(abortedCall, (err) => err?.name === 'AbortError');
  releaseSeries();
  const livePayloads = await Promise.all(liveCalls);
  assert.equal(upstreamSeriesCalls, 1, '16 concurrent normalized reads must coalesce into 1 upstream GET');
  assert.ok(livePayloads.every((p) => p?.data?.[0]?.id === 101));

  // Repeat call 10s later hits the 30s memory cache without touching fetchImpl.
  const cachedPayload = await fetchPokerSeriesJson(
    '/api/poker/series?upcoming=true&limit=200&radius=50',
    { fetchImpl: fakeSeriesFetch, now: () => nowBase + 10_000 },
  );
  assert.equal(cachedPayload.data[0].id, 101);
  assert.equal(upstreamSeriesCalls, 1);

  // 3. etagFetchJson coalesces concurrent identical GETs using default globalThis.fetch.
  const prevFetch = globalThis.fetch;
  let etagNetworkHits = 0;
  let releaseEtag;
  const etagGate = new Promise((r) => { releaseEtag = r; });
  globalThis.fetch = async () => {
    etagNetworkHits += 1;
    await etagGate;
    return {
      ok: true,
      status: 200,
      headers: { get: (k) => (k.toLowerCase() === 'etag' ? 'W/"sl-1"' : null) },
      json: async () => ({ success: true, data: [{ id: 1 }] }),
    };
  };
  t.after(() => {
    globalThis.fetch = prevFetch;
  });

  const etagPromises = Array.from({ length: 12 }, () => etagFetchJson('/api/poker/series?upcoming=true&limit=999'));
  releaseEtag();
  const etagResults = await Promise.all(etagPromises);
  assert.equal(etagNetworkHits, 1, '12 concurrent etagFetchJson GETs must share 1 network request');
  assert.ok(etagResults.every((r) => r?.data?.[0]?.id === 1));
  globalThis.fetch = prevFetch;

  // 4. Server batch ?ids= contract, RoadTripPlanner single-batch wiring, and mount double-fetch guards.
  const seriesApiSrc = read('pages/api/poker/series.js');
  assert.match(seriesApiSrc, /uniqueBatchIds\.length > 50/, 'series API caps ?ids= batch at 50 IDs');
  assert.match(seriesApiSrc, /public, max-age=30, s-maxage=300, stale-while-revalidate=600/);
  assert.match(seriesApiSrc, /public, max-age=30, s-maxage=900, stale-while-revalidate=86400/);

  const roadTripSrc = read('src/components/poker-near-me/RoadTripPlanner.jsx');
  assert.match(roadTripSrc, /\/api\/poker\/series\?ids=\$\{seriesIds\.map\(encodeURIComponent\)\.join\(','\)\}/);
  assert.doesNotMatch(roadTripSrc, /readIds\('planSeries'\)\.map/);

  const seriesDetailSrc = read('pages/hub/series/[id].js');
  assert.match(seriesDetailSrc, /venueRealtimeMountedRef/);
  assert.match(seriesDetailSrc, /updateFollowState\(\{\s*revalidate:\s*false\s*\}\)/);
  assert.match(seriesDetailSrc, /dedupingInterval:\s*15000/);
  assert.match(seriesDetailSrc, /focusThrottleInterval:\s*30000/);

  const seriesDirSrc = read('pages/hub/poker-series.js');
  assert.match(seriesDirSrc, /venueRealtimeMountedRef/);
  assert.match(seriesDirSrc, /focusThrottleInterval:\s*30000/);

  const lobbySrc = read('pages/hub/poker-near-me/lobby.js');
  assert.doesNotMatch(lobbySrc, /\/api\/poker\/series\?upcoming=true&limit=200[\s\S]{0,120}&lat=/);

  // 5. Runtime execution of pages/api/poker/series.js ?ids= batching:
  //    - 400 + private, no-store on empty, non-numeric, or >50 IDs
  //    - tournament_series precedence, withheld suppressed legacy row skipped without
  //      falling through to poker_series, namespaced poker_series resolved, missing skipped
  const observedIso = new Date(Date.now() - 86_400_000).toISOString();
  const seriesTables = {
    tournament_series: [
      {
        id: 10,
        name: 'WSOP Summer',
        series_uid: 'wsop-summer-2026',
        city: 'Las Vegas',
        state: 'NV',
        start_date: '2026-05-26',
        end_date: '2026-07-15',
        data_quality: 'scraped_verified',
        source_url: 'https://www.wsop.com/2026',
        scrape_html_hash: 'a'.repeat(64),
        scrape_batch_id: 'batch-wsop-1',
        scrape_timestamp: observedIso,
        is_suppressed: false,
      },
      {
        id: 20,
        name: 'Retired Legacy Stop',
        series_uid: 'retired-stop',
        city: 'Reno',
        state: 'NV',
        data_quality: 'scraped_verified',
        source_url: 'https://example.com/retired',
        scrape_html_hash: 'b'.repeat(64),
        scrape_batch_id: 'batch-retired-1',
        scrape_timestamp: observedIso,
        is_suppressed: true,
      },
    ],
    poker_series: [
      // PK 20 in poker_series must NOT be served when legacy ID 20 was owned & suppressed by tournament_series!
      {
        id: 20,
        series_name: 'Collision Series Must Not Leak',
        series_uid: 'collision-20',
        city: 'Miami',
        state: 'FL',
        data_quality: 'scraped_verified',
        source_url: 'https://example.com/collision',
        scrape_html_hash: 'c'.repeat(64),
        scrape_batch_id: 'batch-collision-1',
        scrape_timestamp: observedIso,
        is_suppressed: false,
      },
      {
        id: 99,
        series_name: 'WPT Wynn Fall Classic',
        series_uid: 'wpt-wynn-99',
        city: 'Las Vegas',
        state: 'NV',
        start_date: '2026-10-01',
        end_date: '2026-10-20',
        data_quality: 'scraped_verified',
        source_url: 'https://www.worldpokertour.com/wynn',
        scrape_html_hash: 'd'.repeat(64),
        scrape_batch_id: 'batch-wpt-1',
        scrape_timestamp: observedIso,
        is_suppressed: false,
      },
    ],
    poker_events: [],
  };

  function makeSeriesSb() {
    return {
      from(table) {
        const filters = [];
        const q = {
          select: () => q,
          or: () => q,
          order: () => q,
          limit: () => q,
          range: async () => ({ data: (seriesTables[table] || []).filter((r) => filters.every((f) => f(r))), error: null }),
          eq: (col, val) => { filters.push((r) => r[col] === val); return q; },
          in: (col, vals) => { filters.push((r) => vals.includes(r[col])); return q; },
          maybeSingle: async () => {
            const found = (seriesTables[table] || []).filter((r) => filters.every((f) => f(r)));
            return { data: found[0] || null, error: null };
          },
          then: (ok, bad) => Promise.resolve({
            data: (seriesTables[table] || []).filter((r) => filters.every((f) => f(r))),
            error: null,
          }).then(ok, bad),
        };
        return q;
      },
    };
  }

  const seriesRoute = await loadOfferwallRoute('pages/api/poker/series.js', {
    doubles: {
      '../../../src/lib/server/serviceRoleKey': { requireServiceRoleKey: () => 'srv-key', sendServiceKeyMissing: () => false },
      '../../../src/lib/supabaseServerClient': { createClient: () => makeSeriesSb() },
      '../../../src/lib/apiErrorHandler': { reportApiError: () => {} },
      '../../../src/lib/apiRateLimit': { applyRateLimit, LIMITS },
      '../../../src/lib/poker-near-me/cityFromScrape': { buildVenueIndex, cleanScrapedCity },
      '../../../src/lib/trivia/getTodayCST': { getTodayCST },
      '../../../data/poker-tour-series-2026.json': { default: [] },
      '../../../data/series_source_registry.json': { default: {} },
      '../../../data/poker-venue-directory-snapshot.json': { default: [] },
      '../../../data/wsop-2026-events.json': { default: {} },
      '../../../data/wpt-2026-events.json': { default: {} },
      '../../../data/wsopc-2026-events.json': { default: {} },
      '../../../data/mspt-2026-events.json': { default: {} },
      '../../../data/rgps-2026-events.json': { default: {} },
      '../../../data/venetian-2026-events.json': { default: {} },
    },
    real: [
      '../../../src/lib/poker-near-me/seriesWindow.mjs',
      '../../../src/lib/poker-near-me/seriesDirectory.mjs',
      '../../../src/lib/poker-near-me/seriesVenueMatch.mjs',
      '../../../src/lib/poker-near-me/dailyTournamentData.mjs',
      '../../../src/lib/poker-near-me/seriesRouteIdentity.mjs',
    ],
  });

  for (const badIds of ['', '1,abc', '1,,2', '0,5', Array.from({ length: 51 }, (_, i) => i + 1).join(',')]) {
    const badRes = fakeRes();
    await seriesRoute.default(
      { ...fakeReq({ method: 'GET', url: `/api/poker/series?ids=${badIds}` }), query: { ids: badIds } },
      badRes,
    );
    assert.equal(badRes.statusCode, 400, `ids=${badIds.slice(0, 20)} must 400`);
    assert.equal(badRes.headers['cache-control'], 'private, no-store');
  }

  const okRes = fakeRes();
  await seriesRoute.default(
    { ...fakeReq({ method: 'GET', url: '/api/poker/series?ids=10,10,20,5000099,404999' }), query: { ids: '10,10,20,5000099,404999' } },
    okRes,
  );
  assert.equal(okRes.statusCode, 200);
  assert.equal(okRes.headers['cache-control'], 'public, max-age=30, s-maxage=300, stale-while-revalidate=600');
  assert.deepEqual(
    okRes.body.data.map((row) => row.id),
    [10, 5000099],
    'deduplicates ID 10, skips suppressed ID 20 without collision, resolves namespaced 5000099, skips missing 404999',
  );
  assert.equal(okRes.body.total, 2);

  assert.equal(pendingRefusals().size, 0);
  assert.equal(pendingNearMisses().size, 0);
});

test('Burst Law 5: MerchCatalogAdmin batches Printful option checks (<=4 garments / <=8 groups) and 3200ms floor holds writes <= 19/min < nearMissAt(30) = 24', (t) => {
  attachLimiterCleanup(t);

  const adminSrc = read('src/components/admin/MerchCatalogAdmin.jsx');
  const routeSrc = read('pages/api/horses/merch-catalog-admin.js');

  assert.match(routeSrc, /limit:\s*\{\s*GET:\s*'read',\s*POST:\s*'write',\s*PATCH:\s*'write',\s*DELETE:\s*'write'\s*\}/);
  assert.match(routeSrc, /PRINTFUL_BATCH_MAX_TASKS\s*=\s*4/);
  assert.match(routeSrc, /PRINTFUL_BATCH_MAX_GROUPS\s*=\s*8/);
  assert.match(routeSrc, /reconcileGarmentBatch/);

  assert.match(adminSrc, /MERCH_PRINTFUL_MIN_REQUEST_FLOOR_MS\s*=\s*3200/);
  assert.match(adminSrc, /inFlightLoadRef/);
  assert.match(adminSrc, /applyMutationPayload/);

  const writeCap = LIMITS.write.max; // 30
  const nearMiss = nearMissAt(writeCap); // 24
  const floorMs = 3200;
  const maxPerMinute = mostCallsInWindow(floorMs, 60_000);
  assert.equal(maxPerMinute, 19);
  assert.ok(maxPerMinute < nearMiss, `19/min must stay strictly below nearMissAt(30) = ${nearMiss}`);

  // Drive a full 60s closed window of paced writes at 3200ms spacing against the real limiter.
  for (let call = 0; call < maxPerMinute; call += 1) {
    const rl = rateLimit(
      {
        url: '/api/horses/merch-catalog-admin',
        headers: {
          'x-real-ip': '198.51.100.77',
          authorization: `Bearer ${'m'.repeat(40)}${'a'.repeat(32)}`,
        },
      },
      LIMITS.write,
    );
    assert.equal(rl.ok, true);
  }
  assert.equal(pendingRefusals().size, 0);
  assert.equal(pendingNearMisses().size, 0, '19 writes/min must trigger 0 near-misses on a 30/min write cap');

  // Runtime execution of pages/api/horses/merch-catalog-admin.js batch printful_options:
  return (async () => {
    const localRequire = createRequire(new URL('../pages/api/horses/merch-catalog-admin.js', import.meta.url));
    const context = createRouteContext({
      console,
      require: (p) => (p.endsWith('/printfulStatus')
        ? {
          readGarmentOptions: async (item, group) => [{
            item_id: item.id,
            sku: `PF-${item.id.toUpperCase()}-${group.toUpperCase()}`,
            size: 'M',
            color: `${group} - Black`,
            price_usd: 39,
            stock: 0,
            is_active: false,
            metadata: { external_variant_id: `ext-${item.id}-${group}`, printful_product_id: item.metadata.printful_product_ids[group] },
          }],
        }
        : localRequire(p)),
    });
    const merchRoute = await loadModule('pages/api/horses/merch-catalog-admin.js', {
      operatorRoute: { withOperatorRoute: (_spec, handler) => handler },
      permissions: { PERMISSIONS: { CONSOLE_READ: 'r', CATALOG_WRITE: 'w' } },
      apiEnvelope: { ...apiEnvelope },
      operatorAudit: { auditOperatorAction: async () => ({ ok: true }) },
      dbErrors: { mapDbError: (error) => error },
      validate: { ...validate },
    }, context);

    const db = fakeSupabase({
      tables: {
        merchandise_items: [
          { id: 'graphic-tee-r01', is_active: false, metadata: { printful_product_ids: { Midnight: 101, Slate: 102 } } },
          { id: 'graphic-pullover-h02', is_active: false, metadata: { printful_product_ids: { Obsidian: 201 } } },
        ],
        merchandise_item_variants: [],
      },
    });

    const batchOutcome = await merchRoute.namespace.handle({
      method: 'POST',
      db,
      req: {},
      op: {},
      body: {
        entity: 'printful_options',
        tasks: [
          { item_id: 'graphic-tee-r01', groups: ['Midnight', 'Slate'] },
          { item_id: 'graphic-pullover-h02', groups: ['Obsidian'] },
        ],
      },
    });
    assert.equal(batchOutcome.verified, 3);
    assert.equal(batchOutcome.inserted, 3);
    assert.equal(batchOutcome.results.length, 2);
    assert.ok(batchOutcome.results.every((r) => r.ok === true));

    // >4 tasks or >8 groups in a single POST is rejected with 400 CatalogInputError.
    await assert.rejects(
      () => merchRoute.namespace.handle({
        method: 'POST',
        db,
        req: {},
        op: {},
        body: {
          entity: 'printful_options',
          tasks: Array.from({ length: 5 }, (_, i) => ({ item_id: `graphic-tee-r0${i + 1}`, groups: ['Midnight'] })),
        },
      }),
      /1 to 4 garment tasks/,
    );
  })();
});

test('Burst Law 6: scrolling 60 offer cards batches view events under <= 18/min < nearMissAt(30) = 24, and postbackHealth normalizes completion + provider:offerId', async (t) => {
  attachLimiterCleanup(t);

  assert.equal(OFFERWALL_VIEW_BATCH_SIZE, 25);
  assert.equal(OFFERWALL_VIEW_MIN_GAP_MS, 3500);
  const viewCeiling = mostCallsInWindow(OFFERWALL_VIEW_MIN_GAP_MS, 60_000);
  assert.equal(viewCeiling, 18);
  assert.ok(viewCeiling < nearMissAt(LIMITS.write.max), '18/min must stay strictly below 24/min near-miss');

  // Deterministic fake scheduler driving 60 offer card impressions into the real batcher + limiter.
  let clock = Date.now();
  let nextTimerId = 1;
  const timers = new Map();
  const sentBatches = [];

  const batcher = createOfferwallViewBatcher({
    now: () => clock,
    setTimer: (fn, ms) => {
      const id = nextTimerId++;
      timers.set(id, { fn, runAt: clock + ms });
      return id;
    },
    clearTimer: (id) => {
      timers.delete(id);
    },
    sendBatch: (views) => {
      sentBatches.push({ at: clock, count: views.length, views });
      const rl = rateLimit(
        {
          url: '/api/offerwall/activity',
          headers: {
            'x-real-ip': '198.51.100.88',
            authorization: `Bearer ${'o'.repeat(40)}${'b'.repeat(32)}`,
          },
        },
        LIMITS.write,
      );
      assert.equal(rl.ok, true);
    },
  });

  // Player rapidly scrolls past 60 distinct offer cards (plus 10 duplicate intersection callbacks).
  for (let i = 1; i <= 60; i += 1) {
    batcher.enqueue({ provider: 'offery', offerId: String(i), title: `Offer ${i}`, category: 'games' });
  }
  for (let i = 1; i <= 10; i += 1) {
    batcher.enqueue({ provider: 'offery', offerId: String(i), title: `Offer ${i}`, category: 'games' });
  }

  while (timers.size > 0) {
    const [nextId, nextEntry] = [...timers.entries()].sort((a, b) => a[1].runAt - b[1].runAt)[0];
    timers.delete(nextId);
    clock = nextEntry.runAt;
    nextEntry.fn();
  }

  assert.deepEqual(
    sentBatches.map((b) => b.count),
    [25, 25, 10],
    '60 offer card impressions must coalesce into 3 batched POSTs of [25, 25, 10]',
  );
  for (let i = 1; i < sentBatches.length; i += 1) {
    assert.ok(
      sentBatches[i].at - sentBatches[i - 1].at >= OFFERWALL_VIEW_MIN_GAP_MS,
      `batches ${i - 1} and ${i} must be spaced >= ${OFFERWALL_VIEW_MIN_GAP_MS}ms apart`,
    );
  }
  assert.equal(pendingRefusals().size, 0);
  assert.equal(pendingNearMisses().size, 0);

  const activityRouteSrc = read('pages/api/offerwall/activity.js');
  assert.match(activityRouteSrc, /viewing && Array\.isArray\(body\.views\)/);
  assert.match(activityRouteSrc, /body\.views\.length > 50/);

  // Runtime execution of pages/api/offerwall/activity.js batched views + single-offer backward compatibility:
  const recordedRows = [];
  const activityDb = {
    from(table) {
      const q = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => ({
          data: table === 'micro_task_offers'
            ? { title: 'Catalog Offer', category: 'games', payout_diamonds: 120, claimed_minutes: 5 }
            : null,
          error: null,
        }),
        insert: async (row) => {
          recordedRows.push(row);
          return { error: null };
        },
      };
      return q;
    },
  };
  const activityRoute = await loadOfferwallRoute('pages/api/offerwall/activity.js', {
    doubles: {
      '../../../src/lib/server/serviceRoleKey': { requireServiceRoleKey: () => 'srv-key', sendServiceKeyMissing: () => false },
      '../../../src/lib/supabaseServerClient': { createClient: () => activityDb },
      '../../../src/lib/rewards/auth': { requireAuth: async () => '11111111-1111-4111-8111-111111111111' },
      '../../../src/lib/apiRateLimit': { applyRateLimit, LIMITS },
    },
    real: [
      '../../../src/lib/offerwall/activity.mjs',
      '../../../src/lib/offerwall/providers.mjs',
      '../../../src/lib/offerwall/listedTerms.mjs',
      '../../../src/lib/offerwall/fraudGate.mjs',
      '../../../src/lib/offerwall/offerLaunchGate.mjs',
    ],
  });

  const batchViewRes = fakeRes();
  await activityRoute.default(
    {
      ...fakeReq({ method: 'POST', url: '/api/offerwall/activity', headers: { 'x-real-ip': '198.51.100.89' } }),
      body: {
        event: 'view',
        views: [
          { provider: 'offery', offerId: 'v1', title: 'Offer 1', category: 'games' },
          { provider: 'offery', offerId: 'v2', title: 'Offer 2', category: 'games' },
        ],
      },
    },
    batchViewRes,
  );
  assert.equal(batchViewRes.statusCode, 200);
  assert.deepEqual(batchViewRes.body, { ok: true, count: 2 });
  assert.equal(recordedRows.length, 2);
  assert.ok(recordedRows.every((r) => r.event === 'view'));

  const tooManyViewsRes = fakeRes();
  await activityRoute.default(
    {
      ...fakeReq({ method: 'POST', url: '/api/offerwall/activity', headers: { 'x-real-ip': '198.51.100.89' } }),
      body: {
        event: 'view',
        views: Array.from({ length: 51 }, (_, i) => ({ provider: 'offery', offerId: `v${i}` })),
      },
    },
    tooManyViewsRes,
  );
  assert.equal(tooManyViewsRes.statusCode, 400);

  // Item #6b: postbackHealth.mjs recognizes 'completion' AND normalizes mixed-case provider + 'provider:offerId' prefixes.
  const healthNow = Date.now();
  const tenDaysAgo = new Date(healthNow - 10 * 24 * 3_600_000).toISOString();
  const fourDaysAgo = new Date(healthNow - 4 * 24 * 3_600_000).toISOString();
  const threeDaysAgo = new Date(healthNow - 3 * 24 * 3_600_000).toISOString();

  const report = buildPostbackHealth({
    now: healthNow,
    providers: [{ id: 'offerwallgg', name: 'Offerwall.GG' }],
    activityRows: [
      // Paid via 'completion' event: must NOT flag overdueStart or overdueClaim!
      { user_id: 'u1', provider: 'offerwallgg', offer_id: '101', event: 'start', created_at: tenDaysAgo },
      { user_id: 'u1', provider: 'offerwallgg', offer_id: '101', event: 'missing_claim', created_at: fourDaysAgo },
      { user_id: 'u1', provider: 'offerwallgg', offer_id: '101', event: 'completion', created_at: threeDaysAgo },

      // Paid via prefixed 'OfferwallGG:202' against raw '202' start & missing_claim: must NOT flag overdue!
      { user_id: 'u2', provider: 'offerwallgg', offer_id: '202', event: 'start', created_at: tenDaysAgo },
      { user_id: 'u2', provider: 'offerwallgg', offer_id: '202', event: 'missing_claim', created_at: fourDaysAgo },
      { user_id: 'u2', provider: 'OfferwallGG', offer_id: 'OfferwallGG:202', event: 'credit', created_at: threeDaysAgo },

      // Control: genuinely unpaid overdue missing_claim MUST still be reported.
      { user_id: 'u3', provider: 'offerwallgg', offer_id: '303', event: 'missing_claim', created_at: fourDaysAgo },
    ],
  });

  const gg = report.byProvider.find((p) => p.provider === 'offerwallgg');
  assert.ok(gg, 'offerwallgg provider row must exist');
  assert.equal(gg.overdueStarts, 0, 'completion and prefixed credit must clear overdueStarts');
  assert.equal(gg.overdueClaims, 1, 'only genuinely unpaid claim 303 may remain overdue');
  assert.equal(gg.overdueClaimRows[0].offerId, '303');
});
