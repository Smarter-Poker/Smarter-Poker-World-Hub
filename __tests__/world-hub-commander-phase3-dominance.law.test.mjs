/**
 * PERMANENT BLOCKING CI LAW (LAW-RC25) - World Hub Commander Phase-3 Dominance
 *
 * Verifies:
 *   1. P3-01 & P3-05: `commanderCashierJobRelay.js` allows all 5 Commander internal jobs
 *      (`cashier-probe`, `cage-reconciliation`, `telemetry-retention`,
 *      `credential-expiry-watch`, `sandbox-lifecycle-canary`) via `COMMANDER_CASHIER_JOBS`
 *      and `COMMANDER_INTERNAL_JOBS`, signs with `mintProbeTicket`, sets `Cache-Control: no-store`,
 *      and refuses unauthorized/non-GET requests; all 3 new `/api/internal/commander-*`
 *      routes exist and delegate `no-store`; `openclaw-cron-dispatcher.py` schedules all 3
 *      with 90s `JOB_TIMEOUTS` without touching `vercel.json` `crons`.
 *   2. P3-23: `pages/clubs/[slug].js` exports `getServerSideProps`, sets
 *      `Cache-Control: public, s-maxage=30, stale-while-revalidate=60`, resolves numeric IDs,
 *      leading-ID slugs, and slugified `poker_venues` rows with `redactPublicVenue`,
 *      escapes `<` as `\u003c` in Schema.org JSON-LD (`LocalBusiness` / `EntertainmentBusiness` + `Event`),
 *      carries zero `noindex`, renders live cash tables, P50-P80 wait-time bands, live tournament
 *      clocks, and `"Join Live Waitlist"` CTA, and is unshadowed in `vercel.json` and `next.config.js`.
 *   3. P3-22 & P3-28: `InSeatServiceAndTransferPanel.jsx` (+ `inSeatPresenceClient.js`)
 *      validates rotating 5-minute `TBLPRES1` Table-Presence tokens client-side, calls
 *      `/api/commander/waitlist/table-transfer`, renders `Queued`, `Dispatched`, `Delivered`
 *      runner tracker stages, stays collapsed behind `"Open In-Seat Transfer & Runner Tracker"`
 *      unless `?presence=TBLPRES1` is present, and is wired into `pages/hub/commander/venues/[id].js`
 *      and `pages/hub/commander/services/index.js`.
 *   4. P3-24: `pages/hub/commander/rewards/index.js` integrates `/api/commander/loyalty/arena-flywheel`,
 *      renders combined online Club Arena volume points + live Club Commander table hours across
 *      `Bronze`, `Silver`, `Gold`, `Platinum`, `Diamond` VIP tiers, and displays the statutory
 *      real-money cage ring-fence invariant:
 *      `"VIP Tier Progression Only: Real-Money Cage Funds Remain Strictly Ring-Fenced Per Venue"`.
 *   5. Strict Hygiene Law: zero emojis, zero UI em/en-dashes, and zero forbidden
 *      `#22D3EE` / `#86DAFF` / `#38BDF8` / `#F59E0B` / `#EAB308` hex colors across all
 *      touched and created Phase-3 files.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import Module, { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import { verifyProbeTicket } from '../src/lib/probeTicket.js';
import {
  COMMANDER_CASHIER_JOBS,
  COMMANDER_INTERNAL_JOBS,
  relayCommanderCashierJob,
} from '../src/lib/commanderCashierJobRelay.js';
import telemetryRetentionHandler, {
  config as telemetryConfig,
} from '../pages/api/internal/commander-telemetry-retention.js';
import credentialExpiryWatchHandler, {
  config as credentialWatchConfig,
} from '../pages/api/internal/commander-credential-expiry-watch.js';
import sandboxCanaryHandler, {
  config as sandboxCanaryConfig,
} from '../pages/api/internal/commander-sandbox-canary.js';

import {
  mintTablePresenceToken,
  verifyTablePresenceToken,
} from '../vendor/commander-shared/src/lib/commander/physicalPresenceCrypto.js';
import {
  RUNNER_TRACKER_STAGES,
  extractPresenceTokenFromSearch,
  parseTablePresenceTokenClient,
  buildTableTransferPayload,
  normalizeTableTransferQueueRows,
  mapServiceStatusToRunnerStage,
  normalizeRunnerOrderTrackerRows,
} from '../src/lib/commander/inSeatPresenceClient.js';
import {
  parseClubSlugIdentifier,
  resolveClubVenueFromDb,
  normalizeLiveSnapshotPayload,
  buildClubMicrositeJsonLd,
  serializeClubMicrositeJsonLd,
} from '../src/lib/commander/publicClubMicrositeHelpers.mjs';
import {
  FLYWHEEL_VIP_TIERS,
  STATUTORY_RING_FENCE_BADGE,
  normalizeArenaLoyaltyFlywheel,
} from '../src/lib/commander/arenaFlywheelHelpers.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const ts = require('typescript');
const React = require('react');
const { act, create } = require('react-test-renderer');

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function deployedRewrite(pathname) {
  const { convertRewrites } = require('next/dist/compiled/@vercel/routing-utils');
  const rules = JSON.parse(read('vercel.json')).rewrites || [];
  for (const rule of convertRewrites(rules)) {
    const pattern = new RegExp(rule.src);
    if (pattern.test(pathname)) return pathname.replace(pattern, rule.dest);
  }
  return null;
}

function loadTranspiledReactModule(relPath, customMocks = {}) {
  const source = read(relPath);
  const { outputText } = ts.transpileModule(source, {
    fileName: path.basename(relPath),
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });

  const mod = { exports: {} };
  const stubIcon = (props) => React.createElement('span', props);
  const iconProxy = new Proxy({}, { get: () => stubIcon });

  vm.runInNewContext(outputText, {
    module: mod,
    exports: mod.exports,
    window: customMocks.window,
    document: customMocks.document || { visibilityState: 'visible' },
    fetch: customMocks.fetch || (async () => ({ ok: false, status: 404, json: async () => ({}) })),
    process: customMocks.process || process,
    AbortController,
    AbortSignal,
    URLSearchParams,
    URL,
    console: { warn() {}, error() {}, log() {} },
    setTimeout,
    clearTimeout,
    setInterval: () => 1,
    clearInterval: () => {},
    require(spec) {
      if (spec in customMocks) return customMocks[spec];
      if (spec === 'react' || spec === 'react/jsx-runtime') return require(spec);
      if (spec === 'lucide-react') return iconProxy;
      if (spec === 'next/link') {
        return {
          __esModule: true,
          default: ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children),
        };
      }
      if (spec === 'next/head') {
        return {
          __esModule: true,
          default: ({ children }) => React.createElement(React.Fragment, null, children),
        };
      }
      if (spec.endsWith('/UniversalHeader')) {
        return { __esModule: true, default: () => React.createElement('div', { 'data-testid': 'universal-header' }) };
      }
      if (spec.endsWith('/usePrefersReducedMotion') || spec.endsWith('/usePrefersReducedMotion.js')) {
        return {
          usePrefersReducedMotion: () =>
            Boolean(customMocks.window?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches),
        };
      }
      if (spec.endsWith('/authUtils')) {
        return {
          getAccessToken: customMocks.getAccessToken || (() => 'jwt-phase3-player'),
          getFreshAccessToken: customMocks.getFreshAccessToken || (async () => 'jwt-phase3-player'),
        };
      }
      if (spec.endsWith('/usePlayerLocale')) {
        return {
          usePlayerLocale: () => ({ locale: 'en', setLocale: () => {}, t: (k) => k }),
        };
      }
      if (spec.endsWith('/inSeatPresenceClient') || spec.endsWith('/inSeatPresenceClient.js')) {
        return {
          TABLE_PRESENCE_PREFIX: 'TBLPRES1',
          RUNNER_TRACKER_STAGES,
          TRANSFER_GAME_TYPES: ['NLH', 'PLO', 'PLO5', 'PLO8', 'MIXED', 'LHE', 'BIG-O'],
          TRANSFER_STAKES_PRESETS: ['$1/$2', '$1/$3', '$2/$5', '$5/$5', '$5/$10', '$10/$25'],
          extractPresenceTokenFromSearch,
          parseTablePresenceTokenClient,
          buildTableTransferPayload,
          normalizeTableTransferQueueRows,
          normalizeRunnerOrderTrackerRows,
        };
      }
      if (spec.endsWith('/supabaseServerClient.js')) {
        return {
          createClient: customMocks.createClient || (() => customMocks.db),
        };
      }
      if (spec.endsWith('/serviceRoleKey.js')) {
        return {
          serviceRoleKeyOrNull: customMocks.serviceRoleKeyOrNull || (() => 'sb_secret_phase3_test_key'),
        };
      }
      if (spec.endsWith('/safeExternalHttpUrl.mjs')) {
        return {
          safeExternalHttpUrl: (u) => (typeof u === 'string' && /^https?:\/\//i.test(u) ? u : null),
        };
      }
      if (spec.endsWith('/publicClubMicrositeHelpers.mjs')) {
        return {
          parseClubSlugIdentifier,
          resolveClubVenueFromDb,
          shapePublicClubVenue: (v) => v,
          normalizeLiveSnapshotPayload,
          buildClubMicrositeJsonLd,
        };
      }
      return require(spec);
    },
  });

  return mod.exports;
}

// ── 1. P3-01 & P3-05: Open Claw Internal Relay Routes & Schedules ───────────

test('P3-01 & P3-05: commanderCashierJobRelay allows all 5 Commander internal jobs, signs with mintProbeTicket, enforces no-store & CRON_SECRET, and Open Claw schedules all 3 new jobs', async () => {
  const expectedJobs = [
    'cashier-probe',
    'cage-reconciliation',
    'telemetry-retention',
    'credential-expiry-watch',
    'sandbox-lifecycle-canary',
  ];
  assert.deepEqual([...COMMANDER_CASHIER_JOBS], expectedJobs);
  assert.equal(COMMANDER_INTERNAL_JOBS, COMMANDER_CASHIER_JOBS);
  assert.equal(Object.isFrozen(COMMANDER_CASHIER_JOBS), true);

  const relaySrc = read('src/lib/commanderCashierJobRelay.js');
  assert.match(relaySrc, /mintProbeTicket/);
  assert.match(relaySrc, /res\.setHeader\('Cache-Control',\s*'no-store'\)/);

  assert.equal(telemetryConfig.maxDuration, 60);
  assert.equal(credentialWatchConfig.maxDuration, 60);
  assert.equal(sandboxCanaryConfig.maxDuration, 60);

  const newRoutes = [
    [telemetryRetentionHandler, 'telemetry-retention', 'pages/api/internal/commander-telemetry-retention.js'],
    [credentialExpiryWatchHandler, 'credential-expiry-watch', 'pages/api/internal/commander-credential-expiry-watch.js'],
    [sandboxCanaryHandler, 'sandbox-lifecycle-canary', 'pages/api/internal/commander-sandbox-canary.js'],
  ];

  const savedEnv = { ...process.env };
  const realFetch = globalThis.fetch;
  try {
    process.env.CRON_SECRET = 'phase3-cron-secret-test';
    process.env.SUPABASE_JWT_SECRET = 'phase3-jwt-secret-test-key-99999';

    for (const [handler, expectedJob, fileRel] of newRoutes) {
      assert.ok(fs.existsSync(path.join(ROOT, fileRel)), `${fileRel} must exist`);

      // Rejects unauthenticated GET with 401 and sets Cache-Control: no-store
      let upstreamHit = false;
      globalThis.fetch = async () => {
        upstreamHit = true;
        throw new Error('must not call upstream when unauthorized');
      };

      const unauthRes = {
        statusCode: 200,
        headers: {},
        body: null,
        setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
        status(c) { this.statusCode = c; return this; },
        json(b) { this.body = b; return this; },
      };
      await handler({ method: 'GET', headers: {} }, unauthRes);
      assert.equal(unauthRes.statusCode, 401);
      assert.equal(unauthRes.headers['cache-control'], 'no-store');
      assert.equal(upstreamHit, false);

      // Rejects POST with 405 and sets Cache-Control: no-store
      const postRes = {
        statusCode: 200,
        headers: {},
        body: null,
        setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
        status(c) { this.statusCode = c; return this; },
        json(b) { this.body = b; return this; },
      };
      await handler(
        { method: 'POST', headers: { authorization: 'Bearer phase3-cron-secret-test' } },
        postRes
      );
      assert.equal(postRes.statusCode, 405);
      assert.equal(postRes.headers['cache-control'], 'no-store');

      // Authorized GET mints a valid probe ticket, targets Commander internal job, and passes status through
      let capturedCall = null;
      globalThis.fetch = async (url, init) => {
        capturedCall = { url: String(url), init };
        return {
          status: 200,
          text: async () => JSON.stringify({ ok: true, job: expectedJob }),
        };
      };
      const okRes = {
        statusCode: 200,
        headers: {},
        body: null,
        setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
        status(c) { this.statusCode = c; return this; },
        json(b) { this.body = b; return this; },
      };
      await handler(
        { method: 'GET', headers: { authorization: 'Bearer phase3-cron-secret-test' } },
        okRes
      );
      assert.equal(okRes.statusCode, 200);
      assert.equal(okRes.headers['cache-control'], 'no-store');
      assert.equal(capturedCall.url, `https://commander.smarter.poker/api/internal/${expectedJob}`);
      assert.equal(
        verifyProbeTicket(capturedCall.init.headers['x-probe-ticket'], 'phase3-jwt-secret-test-key-99999').ok,
        true
      );
      assert.equal(okRes.body.relay, 'hub');
      assert.equal(okRes.body.commander_status, 200);
    }

    // Unknown job fails closed
    await assert.rejects(() =>
      relayCommanderCashierJob({ method: 'GET', headers: {} }, { setHeader() {} }, 'unknown-job')
    );
  } finally {
    globalThis.fetch = realFetch;
    process.env = savedEnv;
  }

  // Open Claw schedules & timeouts, and zero additions to vercel.json crons
  const dispatcherSrc = read('scripts/openclaw-cron-dispatcher.py');
  assert.match(dispatcherSrc, /'\/api\/internal\/commander-telemetry-retention':\s*90/);
  assert.match(dispatcherSrc, /'\/api\/internal\/commander-credential-expiry-watch':\s*90/);
  assert.match(dispatcherSrc, /'\/api\/internal\/commander-sandbox-canary':\s*90/);
  assert.match(
    dispatcherSrc,
    /\('\/api\/internal\/commander-telemetry-retention',\s*dict\(hour=10,\s*minute=17\)\)/
  );
  assert.match(
    dispatcherSrc,
    /\('\/api\/internal\/commander-credential-expiry-watch',\s*dict\(hour=10,\s*minute=23\)\)/
  );
  assert.match(
    dispatcherSrc,
    /\('\/api\/internal\/commander-sandbox-canary',\s*dict\(day_of_week='thu',\s*hour=11,\s*minute=15\)\)/
  );

  const vercelJson = JSON.parse(read('vercel.json'));
  const vercelCronPaths = (vercelJson.crons || []).map((c) => c.path);
  for (const internalPath of [
    '/api/internal/commander-telemetry-retention',
    '/api/internal/commander-credential-expiry-watch',
    '/api/internal/commander-sandbox-canary',
  ]) {
    assert.equal(vercelCronPaths.includes(internalPath), false, `${internalPath} must live in Open Claw, never vercel.json`);
  }
});

// ── 2. P3-23: SEO-Indexed Public Live Club Microsites (`pages/clubs/[slug].js`) ─

test('P3-23: pages/clubs/[slug].js exports getServerSideProps, sets s-maxage=30, escapes < as \\u003c in LocalBusiness/Event JSON-LD, carries zero noindex, and is unshadowed in vercel.json & next.config.js', async () => {
  const clubPageSrc = read('pages/clubs/[slug].js');
  assert.match(clubPageSrc, /export async function getServerSideProps/);
  assert.match(clubPageSrc, /public,\s*s-maxage=30,\s*stale-while-revalidate=60/);
  assert.match(clubPageSrc, /\.replace\(\/</);
  assert.match(clubPageSrc, /\\u003c/);
  assert.doesNotMatch(clubPageSrc, /noindex/i, 'public live club microsites must carry zero noindex');
  assert.match(clubPageSrc, /Join Live Waitlist/);
  assert.match(clubPageSrc, /\/hub\/commander\/venues\//);

  // Verify unshadowed in vercel.json
  assert.equal(deployedRewrite('/clubs/1828'), null, '/clubs/1828 must not be shadowed in vercel.json');
  assert.equal(
    deployedRewrite('/clubs/1828-lodge-card-club'),
    null,
    '/clubs/1828-lodge-card-club must not be shadowed in vercel.json'
  );

  // Verify single-segment /clubs/:slug is not redirected away by next.config.js while /clubs/:id/:subpath+ still redirects
  const { pathToRegexp } = require('next/dist/compiled/path-to-regexp');
  const origLoad = Module._load;
  Module._load = function patched(request, ...rest) {
    if (request === '@ducanh2912/next-pwa') return { default: () => (c) => c };
    if (request === 'botid/next/config') return { withBotId: (c) => c };
    return origLoad.call(this, request, ...rest);
  };
  let nextCfg;
  try {
    nextCfg = require('../next.config.js');
  } finally {
    Module._load = origLoad;
  }
  const redirects = await nextCfg.redirects();
  const shadowingRedirect = redirects.find(
    (r) => !r.has && !r.missing && pathToRegexp(r.source).test('/clubs/1828-lodge-card-club')
  );
  assert.equal(shadowingRedirect, undefined, 'next.config.js redirects must not shadow /clubs/1828-lodge-card-club');

  const arenaSubpathRedirect = redirects.find(
    (r) => !r.has && !r.missing && pathToRegexp(r.source).test('/clubs/club-123/cashier')
  );
  assert.ok(arenaSubpathRedirect, 'multi-segment /clubs/:id/cashier legacy Club Arena redirect remains intact');

  // Slug parser coverage: numeric ID, leading-ID slug, pure slug, and online UUID
  assert.equal(parseClubSlugIdentifier('1828').numericId, 1828);
  assert.equal(parseClubSlugIdentifier('1828-lodge-card-club').numericId, 1828);
  assert.equal(parseClubSlugIdentifier('1828-lodge-card-club').slugPart, 'lodge-card-club');
  assert.equal(parseClubSlugIdentifier('lodge-card-club').slugPart, 'lodge-card-club');
  assert.equal(parseClubSlugIdentifier('a41434bb-8d0c-400a-8f0d-e8b3d65afed4').isOnlineArenaSlug, true);

  // Execute getServerSideProps + React render on pages/clubs/[slug].js with XSS payload
  const fakeSupabase = {
    from(tbl) {
      assert.equal(tbl, 'poker_venues');
      return {
        select() {
          return {
            eq(col, val) {
              return {
                maybeSingle: async () => ({
                  data:
                    col === 'id' && val === 1828
                      ? {
                          id: 1828,
                          name: 'The Lodge Card Club </script><script>alert(1)</script>',
                          slug: 'lodge-card-club',
                          city: 'Round Rock',
                          state: 'TX',
                          country: 'US',
                          address: '105 E Old Settlers Blvd',
                          zip: '78664',
                          phone: '(512) 555-0199',
                          website: 'https://thelodgepokerclub.com',
                          hours: 'Open 24 Hours',
                          poker_tables: 65,
                          is_active: true,
                          source: 'canonical',
                          data_quality: 'canonical',
                          email: 'private-owner@example.com',
                          claimed_by: 'owner-uuid-secret',
                        }
                      : null,
                }),
              };
            },
          };
        },
      };
    },
  };

  let fetchedSnapshotUrl = '';
  const clubPageMod = loadTranspiledReactModule('pages/clubs/[slug].js', {
    db: fakeSupabase,
    process: {
      env: {
        NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.supabase.test',
        COMMANDER_ORIGIN: 'https://commander.smarter.poker',
      },
    },
    fetch: async (url) => {
      fetchedSnapshotUrl = String(url);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            active_games: [
              {
                id: 'g-1',
                table_number: 12,
                game_type: 'nlh',
                stakes: '$1/$3',
                player_count: 9,
                max_players: 9,
                waitlist_count: 7,
                p50_minutes: 15,
                p80_minutes: 28,
                status: 'running',
              },
            ],
            tournaments: [
              {
                id: 't-88',
                name: 'Nightly Monster </script>',
                game_type: 'NLH',
                status: 'running',
                scheduled_start: '2026-12-27T23:00:00Z',
                buyin_amount: 200,
                buyin_fee: 40,
                guaranteed_prize: 25000,
                current_level: 8,
                small_blind: 500,
                big_blind: 1000,
                seconds_remaining: 745,
                players_remaining: 48,
                current_entries: 112,
              },
            ],
          },
        }),
      };
    },
  });

  const headers = {};
  const ssrResult = await clubPageMod.getServerSideProps({
    params: { slug: '1828-lodge-card-club' },
    res: {
      setHeader(k, v) { headers[k.toLowerCase()] = v; },
    },
  });

  assert.equal(headers['cache-control'], 'public, s-maxage=30, stale-while-revalidate=60');
  assert.equal(
    fetchedSnapshotUrl,
    'https://commander.smarter.poker/api/commander/public/venue-live-snapshot?venue_id=1828'
  );
  assert.ok(ssrResult.props.venue);
  assert.equal('email' in ssrResult.props.venue, false, 'operator email redacted');
  assert.equal('claimed_by' in ssrResult.props.venue, false, 'operator claimed_by redacted');
  assert.equal(ssrResult.props.snapshot.cash_tables[0].wait_band_label, '15-28 Min');
  assert.equal(ssrResult.props.snapshot.tournaments[0].clock_display, '12:25');

  // Verify JSON-LD structure & XSS escaping
  const jsonLdObj = buildClubMicrositeJsonLd(ssrResult.props.venue, ssrResult.props.snapshot);
  const serializedLd = serializeClubMicrositeJsonLd(jsonLdObj);
  assert.equal(serializedLd.includes('<'), false, 'every < must be escaped as \\u003c');
  assert.equal(serializedLd.includes('\\u003c/script'), true);
  const reparsed = JSON.parse(serializedLd);
  assert.ok(reparsed['@graph'][0]['@type'].includes('LocalBusiness'));
  assert.ok(reparsed['@graph'][0]['@type'].includes('EntertainmentBusiness'));
  assert.equal(reparsed['@graph'][1]['@type'], 'Event');

  // Render microsite React tree and verify CTA + JSON-LD script element
  let tree;
  try {
    await act(async () => {
      tree = create(React.createElement(clubPageMod.default, ssrResult.props));
    });
    const cta = tree.root.findByProps({ 'data-testid': 'microsite-join-live-waitlist-cta' });
    assert.equal(cta.props.href, '/hub/commander/venues/1828');
    const jsonLdScript = tree.root.findByProps({ id: 'club-live-microsite-jsonld' });
    assert.equal(jsonLdScript.props.dangerouslySetInnerHTML.__html.includes('</script>'), false);
    assert.equal(jsonLdScript.props.dangerouslySetInnerHTML.__html.includes('\\u003c'), true);
  } finally {
    await act(async () => { tree?.unmount(); });
  }
});

// ── 3. P3-22 & P3-28: In-Seat Mobile Table-Transfer & Live Runner Tracker ───

test('P3-22 & P3-28: InSeatServiceAndTransferPanel validates TBLPRES1 tokens, calls /api/commander/waitlist/table-transfer, renders Queued/Dispatched/Delivered stages, and wires into venues/[id].js & services/index.js', async () => {
  const nowMs = Date.parse('2026-12-27T19:00:00Z');
  const secret = 'commander-table-presence-hmac-secret-2026';

  const minted = mintTablePresenceToken({
    venueId: 1828,
    tableNumber: 7,
    secret,
    nowMs,
  });
  assert.match(minted.token, /^TBLPRES1\.1828\.7\.\d+\.[0-9a-f]{24}$/);
  assert.equal(verifyTablePresenceToken(minted.token, { venueId: 1828, tableNumber: 7, secret, nowMs }).valid, true);

  // Client parser validates fresh token & rejects expired 5-minute windows and venue mismatches
  const freshParsed = parseTablePresenceTokenClient(minted.token, { expectedVenueId: 1828, nowMs });
  assert.equal(freshParsed.valid, true);
  assert.equal(freshParsed.venueId, 1828);
  assert.equal(freshParsed.tableNumber, 7);

  const expiredParsed = parseTablePresenceTokenClient(minted.token, {
    expectedVenueId: 1828,
    nowMs: nowMs + 15 * 60_000,
  });
  assert.equal(expiredParsed.valid, false);
  assert.equal(expiredParsed.reason, 'token_expired');

  const wrongVenueParsed = parseTablePresenceTokenClient(minted.token, {
    expectedVenueId: 1996,
    nowMs,
  });
  assert.equal(wrongVenueParsed.valid, false);
  assert.equal(wrongVenueParsed.reason, 'venue_mismatch');

  assert.equal(
    extractPresenceTokenFromSearch(`?presence=${encodeURIComponent(minted.token)}`),
    minted.token
  );

  // Build transfer payload
  const built = buildTableTransferPayload({
    venueId: 1828,
    fromTableNumber: 7,
    fromSeatNumber: 4,
    targetGameType: 'plo',
    targetStakes: '$5/$5',
    presenceToken: minted.token,
    notes: 'Main Game Seat',
    nowMs,
  });
  assert.equal(built.ok, true);
  assert.deepEqual(built.payload, {
    venue_id: 1828,
    from_table_number: 7,
    from_seat_number: 4,
    target_game_type: 'PLO',
    target_stakes: '$5/$5',
    presence_token: minted.token,
    notes: 'Main Game Seat',
  });

  // Queue rank & 3-stage Runner Tracker mapping
  const queueRows = normalizeTableTransferQueueRows({
    data: {
      transfers: [
        { id: 'tr-2', target_game_type: 'PLO', target_stakes: '$5/$5', queue_order: 2, status: 'queued', from_table_number: 7, from_seat_number: 4 },
        { id: 'tr-1', target_game_type: 'NLH', target_stakes: '$2/$5', queue_order: 1, status: 'called', from_table_number: 3, from_seat_number: 1 },
      ],
    },
  });
  assert.equal(queueRows.length, 2);
  assert.equal(queueRows[0].id, 'tr-1');
  assert.equal(queueRows[0].status_label, 'Called');
  assert.equal(queueRows[1].queue_order, 2);

  assert.deepEqual(
    RUNNER_TRACKER_STAGES.map((s) => s.label),
    ['Queued', 'Dispatched', 'Delivered']
  );
  assert.equal(mapServiceStatusToRunnerStage('pending').label, 'Queued');
  assert.equal(mapServiceStatusToRunnerStage('in_progress').label, 'Dispatched');
  assert.equal(mapServiceStatusToRunnerStage('dispatched').label, 'Dispatched');
  assert.equal(mapServiceStatusToRunnerStage('completed').label, 'Delivered');
  assert.equal(mapServiceStatusToRunnerStage('delivered').label, 'Delivered');

  // Render InSeatServiceAndTransferPanel collapsed by default, then auto-expanded with ?presence=TBLPRES1...
  const realNow = Date.now();
  const liveMinted = mintTablePresenceToken({ venueId: 1828, tableNumber: 7, secret, nowMs: realNow });

  const collapsedMod = loadTranspiledReactModule(
    'src/components/commander/player/InSeatServiceAndTransferPanel.jsx',
    { window: { location: { search: '' } } }
  );
  let collapsedTree;
  try {
    await act(async () => {
      collapsedTree = create(React.createElement(collapsedMod.default, { venueId: 1828 }));
    });
    const toggleBtn = collapsedTree.root.findByProps({ 'data-testid': 'toggle-in-seat-transfer-runner-btn' });
    assert.equal(toggleBtn.props['aria-expanded'], false);
    assert.equal(
      JSON.stringify(collapsedTree.toJSON()).includes('Open In-Seat Transfer & Runner Tracker'),
      true
    );
  } finally {
    await act(async () => { collapsedTree?.unmount(); });
  }

  // Auto-expands and loads queue + runner stages when ?presence=TBLPRES1... is in URL
  const apiHits = [];
  const autoOpenMod = loadTranspiledReactModule(
    'src/components/commander/player/InSeatServiceAndTransferPanel.jsx',
    {
      window: { location: { search: `?presence=${liveMinted.token}` } },
      fetch: async (url, init) => {
        apiHits.push({ url: String(url), method: init?.method || 'GET' });
        if (String(url).includes('/api/commander/waitlist/table-transfer')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              success: true,
              data: {
                transfers: [
                  { id: 'tr-live', from_table_number: 7, from_seat_number: 2, target_game_type: 'PLO', target_stakes: '$2/$5', queue_order: 1, status: 'queued' },
                ],
              },
            }),
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              requests: [
                { id: 'ord-1', request_type: 'chips', table_number: 7, seat_number: 2, status: 'in_progress', notes: '$500 Chip Runner' },
              ],
            },
          }),
        };
      },
    }
  );

  let openTree;
  try {
    await act(async () => {
      openTree = create(React.createElement(autoOpenMod.default, { venueId: 1828 }));
    });
    assert.ok(apiHits.some((h) => h.url.startsWith('/api/commander/waitlist/table-transfer?venue_id=1828')));
    assert.ok(apiHits.some((h) => h.url.startsWith('/api/commander/services/my?venue_id=1828')));
    const dispatchedStage = openTree.root.findByProps({ 'data-testid': 'runner-stage-ord-1-dispatched' });
    assert.equal(dispatchedStage.props['data-active'], 'true');
  } finally {
    await act(async () => { openTree?.unmount(); });
  }

  // Verify wiring in pages/hub/commander/venues/[id].js and pages/hub/commander/services/index.js
  const venueDetailSrc = read('pages/hub/commander/venues/[id].js');
  const servicesSrc = read('pages/hub/commander/services/index.js');
  assert.match(venueDetailSrc, /<InSeatServiceAndTransferPanel\b/);
  assert.match(servicesSrc, /<InSeatServiceAndTransferPanel\b/);
});

// ── 4. P3-24: Online-To-Live Club Arena <-> Club Commander Loyalty Flywheel ─

test('P3-24: rewards/index.js integrates /api/commander/loyalty/arena-flywheel across Bronze-Diamond tiers and displays the statutory real-money cage ring-fence invariant', () => {
  assert.deepEqual(
    FLYWHEEL_VIP_TIERS.map((t) => t.label),
    ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond']
  );
  assert.equal(
    STATUTORY_RING_FENCE_BADGE,
    'VIP Tier Progression Only: Real-Money Cage Funds Remain Strictly Ring-Fenced Per Venue'
  );

  // Graceful fallback on null/401/404 response
  const emptyFlywheel = normalizeArenaLoyaltyFlywheel(null, 12.5);
  assert.equal(emptyFlywheel.current_tier, 'Bronze');
  assert.equal(emptyFlywheel.live_table_hours, 12.5);
  assert.equal(emptyFlywheel.ring_fence_notice, STATUTORY_RING_FENCE_BADGE);

  // Gold -> Platinum progression normalization
  const goldFlywheel = normalizeArenaLoyaltyFlywheel({
    success: true,
    data: {
      arena_volume_points: 620,
      live_table_hours: 34,
      combined_tier_score: 1130,
      current_tier: 'Gold',
    },
  });
  assert.equal(goldFlywheel.current_tier, 'Gold');
  assert.equal(goldFlywheel.next_tier, 'Platinum');
  assert.equal(goldFlywheel.online_volume_points, 620);
  assert.equal(goldFlywheel.live_table_hours, 34);
  assert.ok(goldFlywheel.progress_pct > 0 && goldFlywheel.progress_pct < 100);

  const rewardsSrc = read('pages/hub/commander/rewards/index.js');
  assert.match(rewardsSrc, /\/api\/commander\/loyalty\/arena-flywheel/);
  assert.match(rewardsSrc, /Online-To-Live Loyalty Flywheel/);
  assert.match(
    rewardsSrc,
    /VIP Tier Progression Only: Real-Money Cage Funds Remain Strictly Ring-Fenced Per Venue/
  );
});

// ── 5. Strict Style, Copy & Palette Hygiene Law Across Phase-3 Files ────────

test('LAW-RC25 Hygiene: zero emojis, zero UI em/en-dashes, and zero forbidden #22D3EE / #F59E0B hex colors across all Phase-3 files', () => {
  const phase3AppFiles = [
    'src/lib/commanderCashierJobRelay.js',
    'pages/api/internal/commander-telemetry-retention.js',
    'pages/api/internal/commander-credential-expiry-watch.js',
    'pages/api/internal/commander-sandbox-canary.js',
    'src/lib/commander/inSeatPresenceClient.js',
    'src/components/commander/player/InSeatServiceAndTransferPanel.jsx',
    'src/lib/commander/publicClubMicrositeHelpers.mjs',
    'pages/clubs/[slug].js',
    'src/lib/commander/arenaFlywheelHelpers.js',
    'pages/hub/commander/venues/[id].js',
    'pages/hub/commander/services/index.js',
    'pages/hub/commander/rewards/index.js',
    'vendor/commander-shared/src/lib/commander/clubBrandingHelpers.js',
    'vendor/commander-shared/src/lib/commander/physicalPresenceCrypto.js',
    'vendor/commander-shared/src/lib/commander/venueRealtimePulse.js',
    'vendor/commander-shared/src/lib/commander/realtimeTabMultiplexer.js',
    'vendor/commander-shared/src/lib/commander/themeMode.js',
    'vendor/commander-shared/src/lib/commander/useClubBranding.js',
    'vendor/commander-shared/src/lib/commander/useCommanderSync.js',
  ];

  const emojiRe = /\p{Extended_Pictographic}/u;
  const dashRe = /[\u2012\u2013\u2014\u2015]/;
  const forbiddenHexRe = /#(?:22D3EE|86DAFF|38BDF8|F59E0B|EAB308)\b/i;

  for (const rel of phase3AppFiles) {
    const src = read(rel);
    assert.equal(emojiRe.test(src), false, `${rel} must contain zero emojis`);
    assert.equal(dashRe.test(src), false, `${rel} must contain zero em-dashes or en-dashes`);
    assert.equal(forbiddenHexRe.test(src), false, `${rel} must contain zero forbidden cyan/amber hex colors`);
    assert.equal(/\.single\s*\(/.test(src), false, `${rel} must never call .single()`);
  }
});
