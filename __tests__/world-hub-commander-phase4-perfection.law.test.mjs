/**
 * PERMANENT BLOCKING CI LAW (LAW-RC33) - World Hub Commander Phase-4 Perfection
 *
 * Verifies:
 *   1. P4-25: `src/lib/seo/buildClubMicrositeUrls.mjs` indexes active eligible
 *      `/clubs/[slug]` microsites (`priority: '0.8'`, `changefreq: 'hourly'`) in
 *      `pages/sitemap-venues.xml.js` without touching `src/lib/seo/sitemapBuilders.mjs`
 *      and returns `[]` on DB failure; `pages/api/og/club/[slug].js` (`GET` only, `405`
 *      otherwise, `s-maxage=60, stale-while-revalidate=300`, `nosniff`) renders a
 *      1200x630 Royal Cobalt & Satin SVG with strict XML entity escaping (`&`, `<`, `>`,
 *      `"`, `'`); `pages/clubs/[slug].js` emits `og:image` and `twitter:image`.
 *   2. P4-26: `src/lib/commander/expressPayQr.js` mints and verifies
 *      `EXPR1.<base64urlPayload>.<hmacSha256Hex>` tokens with `crypto.timingSafeEqual`,
 *      rejecting tampered payloads, bad signatures, and expired windows;
 *      `pages/api/commander-express-register.js` (`private, no-store`, rate-limited,
 *      Bearer JWT via `supabase.auth.getUser`, unshadowed in `vercel.json`) enforces
 *      `registering`/`running` tournament status, 1 active `reserved` hold per
 *      `(tournament_id, user_id)`, 30-minute hold creation, and zero-PII
 *      `commander-venue-pulse:<venueId>` broadcast; `ExpressPreRegisterModal` and
 *      `MysteryBountyRevealFeed` (honoring `prefers-reduced-motion`) are wired into
 *      `pages/clubs/[slug].js` and `pages/hub/commander/venues/[id].js`.
 *   3. P4-27: `src/lib/commander/offlineMemberPassCache.js` stores/loads/clears
 *      per-user cached member QR passes (`commander_offline_member_pass_v1:<userId>`,
 *      30-day max TTL, strict user-ID isolation, `clearAllOfflineMemberPasses()`),
 *      wired into `pages/hub/commander/player-card.js` and
 *      `pages/hub/commander/check-in/[venueId].js` with
 *      `"Offline Casino Floor Mode - Cached Member Pass"` and `"Max Scan Contrast"`.
 *   4. P4-14 & P4-23: `pages/hub/commander/tax-center.js` unites Tracked Carded
 *      Cash-Game Sessions (`[member:<uuid>]` buy-ins, cash-outs, net cash result),
 *      Tournament Entries/Payouts, W-2G Reportable Filings Summary, and Printable CPA
 *      Tax Notice; `pages/hub/commander/venues/[id].js` triggers Prepaid Time Low
 *      Warning (`<= 15m Left`) with 1-tap `"Request Time Top-Up"` and
 *      `"Apply Comp Balance"` posting to `/api/commander/services/request`.
 *   5. Hygiene Law: zero emojis, zero em/en-dashes, zero forbidden `#22D3EE` /
 *      `#86DAFF` / `#38BDF8` / `#F59E0B` / `#EAB308` hex colors, and zero `.single()`
 *      calls across all created and touched Phase-4 files.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { fakeDb, fakeRes, loadRoute } from './helpers/route-harness.mjs';

import { buildClubMicrositeUrls } from '../src/lib/seo/buildClubMicrositeUrls.mjs';
import * as publicClubMicrositeHelpers from '../src/lib/commander/publicClubMicrositeHelpers.mjs';
import * as expressPayQrModule from '../src/lib/commander/expressPayQr.js';
import {
  EXPRESS_PAY_TOKEN_PREFIX,
  EXPRESS_PAY_HOLD_TTL_MS,
  mintExpressPayToken,
  verifyExpressPayToken,
  extractExpressPayHmac,
  isMysteryBountyTournament,
  normalizeMysteryBountyReveals,
} from '../src/lib/commander/expressPayQr.js';
import {
  OFFLINE_MEMBER_PASS_KEY_PREFIX,
  OFFLINE_MEMBER_PASS_MAX_TTL_MS,
  buildOfflineMemberPassKey,
  saveOfflineMemberPass,
  loadOfflineMemberPass,
  clearOfflineMemberPass,
  clearAllOfflineMemberPasses,
} from '../src/lib/commander/offlineMemberPassCache.js';
import {
  PREPAID_TIME_LOW_THRESHOLD_MINUTES,
  resolvePrepaidTimeLowState,
  buildPrepaidTimeServicePayload,
} from '../src/lib/commander/prepaidTimeTopUpHelpers.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const ts = require('typescript');
const React = require('react');
const { act, create } = require('react-test-renderer');

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const USER_A_UUID = '11111111-2222-4333-8444-555555555555';
const USER_B_UUID = '22222222-3333-4444-8555-666666666666';
const MEMBER_UUID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const TOURN_UUID = '99999999-8888-4777-8666-555555555555';
const RES_UUID = '77777777-6666-4555-8444-333333333333';

function deployedRewrite(pathname) {
  const { convertRewrites } = require('next/dist/compiled/@vercel/routing-utils');
  const rules = JSON.parse(read('vercel.json')).rewrites || [];
  for (const rule of convertRewrites(rules)) {
    const pattern = new RegExp(rule.src);
    if (pattern.test(pathname)) return pathname.replace(pattern, rule.dest);
  }
  return null;
}

function createMemoryStorage() {
  const map = new Map();
  return {
    get length() {
      return map.size;
    },
    key(idx) {
      return Array.from(map.keys())[idx] ?? null;
    },
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(String(k), String(v));
    },
    removeItem(k) {
      map.delete(String(k));
    },
  };
}

function loadTranspiledModule(relPath, customMocks = {}) {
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
    navigator: customMocks.navigator,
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
      if (spec === 'react' || spec === 'react/jsx-runtime' || spec === 'qrcode') return require(spec);
      if (spec === 'lucide-react') return iconProxy;
      if (spec === 'next/router') {
        return {
          useRouter: () => ({
            isReady: true,
            query: customMocks.routerQuery || {},
            push: () => {},
            back: () => {},
          }),
        };
      }
      if (spec === 'swr') {
        return {
          __esModule: true,
          default: customMocks.useSWR || (() => ({ data: null, isLoading: false, error: null })),
        };
      }
      if (spec.endsWith('/SEOHead')) {
        return { __esModule: true, default: () => null };
      }
      if (spec.endsWith('/CommanderPageShell')) {
        return {
          __esModule: true,
          default: ({ children }) => React.createElement('div', null, children),
          commanderPageLayout: (p) => p,
        };
      }
      if (spec.endsWith('/PlayerLocaleSwitcher')) {
        return { __esModule: true, default: () => null };
      }
      if (spec.endsWith('/usePlayerLocale')) {
        return { usePlayerLocale: () => ({ locale: 'en', t: (k) => k }) };
      }
      if (spec.endsWith('/useTrainingBus')) {
        return { __esModule: true, default: () => ({ emit: () => {} }) };
      }
      if (spec.endsWith('/usePrefersReducedMotion') || spec.endsWith('/usePrefersReducedMotion.js')) {
        return {
          usePrefersReducedMotion: () =>
            Boolean(customMocks.window?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches),
        };
      }
      if (spec.endsWith('/authUtils')) {
        return {
          useRequireAuth: () => ({ user: customMocks.authUser || { id: USER_A_UUID }, checking: false }),
          getAuthUser: () => customMocks.authUser || { id: USER_A_UUID },
          getAccessToken: customMocks.getAccessToken || (() => 'jwt-phase4-player'),
          getFreshAccessToken: customMocks.getFreshAccessToken || (async () => 'jwt-phase4-player'),
        };
      }
      if (
        spec.endsWith('/expressPayQr')
        || spec.endsWith('/expressPayQr.js')
        || spec.endsWith('/mysteryBountyClientHelpers')
        || spec.endsWith('/mysteryBountyClientHelpers.js')
      ) {
        return {
          EXPRESS_PAY_TOKEN_PREFIX,
          EXPRESS_PAY_HOLD_TTL_MS,
          mintExpressPayToken,
          verifyExpressPayToken,
          extractExpressPayHmac,
          isMysteryBountyTournament,
          normalizeMysteryBountyReveals,
        };
      }
      return require(spec);
    },
  });

  return mod.exports;
}

// ── 1. P4-25: Club Microsite Sitemap + /api/og/club/[slug] + OG Meta Wiring ─

test('P4-25: buildClubMicrositeUrls indexes eligible canonical /clubs/[slug] entries, returns [] on DB error, and wires cleanly into pages/sitemap-venues.xml.js', async () => {
  const entries = await buildClubMicrositeUrls([
    { id: 1828, name: 'The Lodge Card Club', slug: 'lodge-card-club', city: 'Round Rock', state: 'TX', is_active: true },
    { id: 1996, name: 'Texas Card House Austin', slug: '', city: 'Austin', state: 'TX', is_active: true },
    // Duplicate alias pointing to canonical 1828 must be excluded so sitemap emits zero 301 redirects
    { id: 9001, name: 'Lodge Duplicate', slug: 'lodge-dup', is_active: true, canonical_venue_id: 1828 },
    // Inactive, sandbox, suppressed, and home_game rows must be excluded
    { id: 9002, name: 'Closed Room', is_active: false },
    { id: 9003, name: 'Sandbox Room', is_active: true, is_sandbox: true },
    { id: 9004, name: 'Suppressed Room', is_active: true, is_suppressed: true },
    { id: 9005, name: 'Private Home Game', is_active: true, venue_type: 'home_game' },
  ]);

  assert.deepEqual(entries, [
    { path: '/clubs/1828-lodge-card-club', priority: '0.8', changefreq: 'hourly' },
    { path: '/clubs/1996-texas-card-house-austin', priority: '0.8', changefreq: 'hourly' },
  ]);

  // DB error gracefully returns [] instead of crashing sitemap generation
  const failingDb = {
    from() {
      return {
        select() {
          return {
            eq() {
              return {
                order() {
                  return {
                    limit: async () => ({ data: null, error: new Error('db_down') }),
                  };
                },
              };
            },
          };
        },
      };
    },
  };
  assert.deepEqual(await buildClubMicrositeUrls(failingDb), []);

  const throwingDb = {
    from() {
      throw new Error('unexpected_connection_crash');
    },
  };
  assert.deepEqual(await buildClubMicrositeUrls(throwingDb), []);

  // Verify pages/sitemap-venues.xml.js imports buildClubMicrositeUrls and spreads into sitemap XML
  const sitemapVenuesSrc = read('pages/sitemap-venues.xml.js');
  assert.match(sitemapVenuesSrc, /buildClubMicrositeUrls/);
  let writtenXml = '';
  const sitemapMod = loadTranspiledModule('pages/sitemap-venues.xml.js', {
    '../src/lib/seo/sitemapBuilders.mjs': {
      buildHomeGameUrls: async () => [{ path: '/hub/home-games/austin-friday', priority: '0.7', changefreq: 'daily' }],
      buildPokerVenueUrls: async () => [{ path: '/hub/venues/1828', priority: '0.8', changefreq: 'daily' }],
      generateSitemapXml: (urls) =>
        urls.map((u) => `<url><loc>https://smarter.poker${u.path}</loc><changefreq>${u.changefreq}</changefreq><priority>${u.priority}</priority></url>`).join('\n'),
      sendSitemapXmlResponse: (_req, _res, xml) => {
        writtenXml = xml;
      },
    },
    '../src/lib/poker-near-me/intentPagesServer.mjs': {
      fetchTournamentIntentInventory: async () => ({ complete: true, pages: [] }),
      requestOrigin: () => 'https://smarter.poker',
    },
    '../src/lib/seo/buildClubMicrositeUrls.mjs': {
      buildClubMicrositeUrls: async () => [
        { path: '/clubs/1828-lodge-card-club', priority: '0.8', changefreq: 'hourly' },
      ],
    },
  });

  await sitemapMod.getServerSideProps({
    req: { headers: {} },
    res: { setHeader() {}, write() {}, end() {} },
  });
  assert.match(writtenXml, /<loc>https:\/\/smarter\.poker\/clubs\/1828-lodge-card-club<\/loc>/);
  assert.match(writtenXml, /<changefreq>hourly<\/changefreq>/);
});

test('P4-25: /api/og/club/[slug] enforces GET-only 405, s-maxage=60, nosniff, unshadowed routing, XSS XML escaping, and pages/clubs/[slug].js og:image + twitter:image wiring', async () => {
  assert.equal(
    deployedRewrite('/api/og/club/1828-lodge-card-club'),
    null,
    '/api/og/club/[slug] must not be shadowed by vercel.json rewrites'
  );

  // Execute route handler + exported SVG helpers via route-harness
  const db = fakeDb({
    poker_venues: [
      {
        id: 1828,
        name: `The Lodge </text><script>alert('xss')</script> & "Club"`,
        slug: 'lodge-card-club',
        city: 'Round Rock',
        state: 'TX',
        is_active: true,
      },
    ],
  });

  const ogRoute = await loadRoute('pages/api/og/club/[slug].js', {
    imports: {
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {} } },
      supabaseServerClient: { createClient: () => db },
      serviceRoleKey: { serviceRoleKeyOrNull: () => 'sb-secret-test' },
      publicClubMicrositeHelpers,
    },
    globals: {
      process: {
        env: {
          NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.supabase.test',
          COMMANDER_ORIGIN: 'https://commander.smarter.poker',
        },
      },
      fetch: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            total_active_tables: 14,
            total_waiting: 22,
            tournaments: [
              { id: 't-1', name: 'Nightly Freezeout <script>', status: 'running' },
            ],
          },
        }),
      }),
    },
  });

  assert.equal(ogRoute.CLUB_OG_CACHE_CONTROL, 'public, s-maxage=60, stale-while-revalidate=300');

  // Direct unit check on XML entity escaping (&, <, >, ", ')
  const rawXss = `<script>alert("xss" & 'pwn')</script>`;
  const escaped = ogRoute.escapeOgXml(rawXss);
  assert.equal(escaped, '&lt;script&gt;alert(&quot;xss&quot; &amp; &#39;pwn&#39;)&lt;/script&gt;');

  const svgUnit = ogRoute.renderClubOgSvg({
    clubName: `Lodge <svg onload="alert(1)"> & 'Club'`,
    locationLabel: `Round Rock <script> & "TX"`,
    activeTablesCount: 19,
    waitlistCount: 34,
    activeTournamentCount: 2,
    featuredTournamentName: `Monster Stack <img src=x onerror=alert(1)>`,
    liveSync: true,
  });
  assert.match(svgUnit, /width="1200" height="630"/);
  assert.equal(svgUnit.includes('<script>'), false);
  assert.equal(svgUnit.includes('<svg onload='), false);
  assert.equal(svgUnit.includes('<img '), false);
  assert.match(svgUnit, /&lt;svg onload=&quot;alert\(1\)&quot;&gt; &amp; &#39;Club&#39;/);
  assert.match(svgUnit, /&gt;19&lt;|>19</);
  assert.match(svgUnit, />34</);
  assert.match(svgUnit, /2 Active Clocks/);

  // Non-GET methods return 405
  for (const method of ['POST', 'PUT', 'DELETE', 'HEAD']) {
    const methodRes = fakeRes();
    await ogRoute.default({ method, query: { slug: '1828-lodge-card-club' }, headers: {} }, methodRes);
    assert.equal(methodRes.statusCode, 405, `${method} must be rejected with 405`);
    assert.equal(methodRes.headers['x-content-type-options'], 'nosniff');
  }

  // Valid GET returns 200 image/svg+xml with escaped entities and telemetry counts
  const getRes = fakeRes();
  await ogRoute.default({ method: 'GET', query: { slug: '1828-lodge-card-club' }, headers: {} }, getRes);
  assert.equal(getRes.statusCode, 200);
  assert.match(String(getRes.headers['content-type']), /^image\/svg\+xml/);
  assert.equal(getRes.headers['cache-control'], 'public, s-maxage=60, stale-while-revalidate=300');
  assert.equal(getRes.headers['x-content-type-options'], 'nosniff');
  assert.equal(String(getRes.body).includes('<script>'), false);
  assert.match(String(getRes.body), /&lt;\/text&gt;&lt;script&gt;/);
  assert.match(String(getRes.body), />14</);
  assert.match(String(getRes.body), />22</);
  assert.match(String(getRes.body), /1 Active Clock/);

  // Verify pages/clubs/[slug].js wires og:image and twitter:image pointing to /api/og/club/${canonicalSlug}
  const clubMicrositeSrc = read('pages/clubs/[slug].js');
  assert.match(clubMicrositeSrc, /property="og:image"\s+content=\{ogImageUrl\}/);
  assert.match(clubMicrositeSrc, /name="twitter:image"\s+content=\{ogImageUrl\}/);
  assert.match(clubMicrositeSrc, /\/api\/og\/club\/\$\{encodeURIComponent\(canonicalSlug\)\}/);
});

// ── 2. P4-26: EXPR1 Express Pay QR + /api/commander-express-register + UI ───

test('P4-26: expressPayQr mints EXPR1.<base64url>.<hmac> and rejects tampered payloads, bad secrets, and expired windows using crypto.timingSafeEqual', () => {
  const qrSrc = read('src/lib/commander/expressPayQr.js');
  assert.match(qrSrc, /timingSafeEqual/);

  const secret = 'phase4-express-jwt-secret-key-2026';
  const nowMs = Date.parse('2026-12-28T15:00:00Z');
  const expiresAtMs = nowMs + EXPRESS_PAY_HOLD_TTL_MS;

  const token = mintExpressPayToken(
    {
      reservationId: RES_UUID,
      venueId: 1828,
      tournamentId: TOURN_UUID,
      buyinCents: 20000,
      feeCents: 4000,
      expiresAtMs,
    },
    secret
  );

  assert.ok(token.startsWith(`${EXPRESS_PAY_TOKEN_PREFIX}.`));
  const parts = token.split('.');
  assert.equal(parts.length, 3);
  assert.match(parts[2], /^[0-9a-f]{64}$/);
  assert.equal(extractExpressPayHmac(token), parts[2]);

  const verified = verifyExpressPayToken(token, secret, nowMs + 60_000);
  assert.equal(verified.valid, true);
  assert.deepEqual(verified.payload, {
    reservationId: RES_UUID,
    venueId: '1828',
    tournamentId: TOURN_UUID,
    buyinCents: 20000,
    feeCents: 4000,
    expiresAtMs,
  });

  // Tamper payload (alter buyin from 20000 to 0 while keeping original HMAC)
  const forgedPayload = Buffer.from(
    JSON.stringify({
      v: 1,
      rid: RES_UUID,
      vid: '1828',
      tid: TOURN_UUID,
      buyin: 0,
      fee: 0,
      exp: expiresAtMs,
    }),
    'utf8'
  ).toString('base64url');
  const tamperedPayloadToken = `EXPR1.${forgedPayload}.${parts[2]}`;
  const tamperedCheck = verifyExpressPayToken(tamperedPayloadToken, secret, nowMs);
  assert.equal(tamperedCheck.valid, false);
  assert.equal(tamperedCheck.reason, 'invalid_signature');

  // Tamper HMAC last hex char
  const flippedChar = parts[2].endsWith('a') ? 'b' : 'a';
  const tamperedHmacToken = `EXPR1.${parts[1]}.${parts[2].slice(0, -1)}${flippedChar}`;
  assert.equal(verifyExpressPayToken(tamperedHmacToken, secret, nowMs).reason, 'invalid_signature');

  // Wrong secret
  assert.equal(verifyExpressPayToken(token, 'wrong-secret', nowMs).reason, 'invalid_signature');

  // Expired window
  const expiredCheck = verifyExpressPayToken(token, secret, expiresAtMs);
  assert.equal(expiredCheck.valid, false);
  assert.equal(expiredCheck.reason, 'token_expired');
});

test('P4-26: /api/commander-express-register is unshadowed, enforces Bearer auth, tournament status, 1 active hold per user, 30m EXPR1 minting, and zero-PII broadcast pulse', async () => {
  assert.equal(
    deployedRewrite('/api/commander-express-register'),
    null,
    '/api/commander-express-register must not be shadowed by /api/commander/:path* rewrite'
  );

  const jwtSecret = 'unit-test-supabase-jwt-secret-987654321';
  const closedTournUuid = '88888888-7777-4666-8555-444444444444';
  const pulseCalls = [];

  const db = fakeDb({
    commander_tournaments: [
      {
        id: TOURN_UUID,
        venue_id: 1828,
        name: 'Sunday Mystery Bounty $25K GTD',
        status: 'registering',
        buyin_amount: 200,
        buyin_fee: 40,
      },
      {
        id: closedTournUuid,
        venue_id: 1828,
        name: 'Completed Freezeout',
        status: 'completed',
        buyin_amount: 100,
        buyin_fee: 20,
      },
    ],
    profiles: [
      { id: USER_A_UUID, display_name: 'Jordan Stacks', full_name: 'Jordan River' },
    ],
    commander_members: [
      {
        id: MEMBER_UUID,
        venue_id: 1828,
        user_id: USER_A_UUID,
        first_name: 'Jordan',
        last_name: 'River',
        membership_status: 'active',
      },
    ],
    commander_tournament_express_reservations: [],
  });

  db.auth = {
    getUser: async (tok) =>
      tok === 'valid-player-bearer-jwt'
        ? { data: { user: { id: USER_A_UUID, email: 'jordan@smarter.poker' } }, error: null }
        : { data: { user: null }, error: new Error('invalid_jwt') },
  };

  const expressRoute = await loadRoute('pages/api/commander-express-register.js', {
    imports: {
      'node:crypto': { default: crypto, ...crypto },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
      supabaseServerClient: { createClient: () => db },
      serviceRoleKey: {
        requireServiceRoleKey: () => 'sb-service-key',
        sendServiceKeyMissing: () => false,
        serviceRoleKeyOrNull: () => 'sb-service-key',
      },
      apiErrorHandler: { reportApiError: () => {} },
      expressPayQr: expressPayQrModule,
      venueRealtimePulse: {
        emitServerVenuePulse: async (args) => {
          pulseCalls.push(args);
          return { ok: true, status: 202 };
        },
      },
    },
    globals: {
      process: {
        env: {
          NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.supabase.test',
          SUPABASE_JWT_SECRET: jwtSecret,
        },
      },
    },
  });

  // Unauthenticated request rejected with 401 and private, no-store
  const unauthRes = fakeRes();
  await expressRoute.default({ method: 'GET', query: { tournament_id: TOURN_UUID }, headers: {} }, unauthRes);
  assert.equal(unauthRes.statusCode, 401);
  assert.equal(unauthRes.headers['cache-control'], 'private, no-store');

  // Completed tournament rejected with 409
  const closedRes = fakeRes();
  await expressRoute.default(
    {
      method: 'POST',
      headers: { authorization: 'Bearer valid-player-bearer-jwt' },
      body: { tournament_id: closedTournUuid, entry_type: 'initial' },
    },
    closedRes
  );
  assert.equal(closedRes.statusCode, 409);

  // First POST creates 30-minute reservation, signs EXPR1 token, and fires zero-PII pulse
  const createRes = fakeRes();
  await expressRoute.default(
    {
      method: 'POST',
      headers: { authorization: 'Bearer valid-player-bearer-jwt' },
      body: { tournament_id: TOURN_UUID, entry_type: 'initial' },
    },
    createRes
  );
  assert.equal(createRes.statusCode, 201);
  assert.equal(createRes.headers['cache-control'], 'private, no-store');
  const mintedToken = createRes.body.data.express_qr_token;
  const reservationRow = createRes.body.data.reservation;
  assert.equal(reservationRow.venue_id, 1828);
  assert.equal(reservationRow.member_id, MEMBER_UUID);
  assert.equal(reservationRow.buyin_cents, 20000);
  assert.equal(reservationRow.fee_cents, 4000);
  assert.equal(reservationRow.status, 'reserved');

  const checkToken = verifyExpressPayToken(mintedToken, jwtSecret);
  assert.equal(checkToken.valid, true);
  assert.equal(checkToken.hmac, reservationRow.express_qr_hmac);

  // Zero-PII pulse emitted on entity 'tournaments'
  assert.equal(pulseCalls.length, 1);
  assert.equal(pulseCalls[0].venueId, 1828);
  assert.equal(pulseCalls[0].entity, 'tournaments');

  // Second POST for same (tournament_id, user_id) enforces 1 active hold with 409 and zero duplicate DB rows
  const dupRes = fakeRes();
  await expressRoute.default(
    {
      method: 'POST',
      headers: { authorization: 'Bearer valid-player-bearer-jwt' },
      body: { tournament_id: TOURN_UUID, entry_type: 'reentry' },
    },
    dupRes
  );
  assert.equal(dupRes.statusCode, 409);
  assert.equal(db.tables.commander_tournament_express_reservations.length, 1);
  assert.ok(dupRes.body.data.express_qr_token.startsWith('EXPR1.'));

  // GET returns the active reservation + valid EXPR1 token
  const getActiveRes = fakeRes();
  await expressRoute.default(
    {
      method: 'GET',
      query: { tournament_id: TOURN_UUID },
      headers: { authorization: 'Bearer valid-player-bearer-jwt' },
    },
    getActiveRes
  );
  assert.equal(getActiveRes.statusCode, 200);
  assert.equal(getActiveRes.body.data.reservation.id, reservationRow.id);
  assert.equal(verifyExpressPayToken(getActiveRes.body.data.express_qr_token, jwtSecret).valid, true);
});

test('P4-26 UI: ExpressPreRegisterModal & MysteryBountyRevealFeed render QR + countdown, honor prefers-reduced-motion, and wire into pages/clubs/[slug].js and pages/hub/commander/venues/[id].js', async () => {
  const secret = 'modal-qr-secret-key';
  const expIso = new Date(Date.now() + 28 * 60_000).toISOString();
  const sampleToken = mintExpressPayToken(
    {
      reservationId: RES_UUID,
      venueId: 1828,
      tournamentId: TOURN_UUID,
      buyinCents: 20000,
      feeCents: 4000,
      expiresAtMs: Date.parse(expIso),
    },
    secret
  );

  const uiMod = loadTranspiledModule(
    'src/components/commander/player/TournamentExpressAndMysteryBounty.jsx',
    {
      window: {
        matchMedia: (q) => ({
          matches: q.includes('prefers-reduced-motion'),
          addEventListener() {},
          removeEventListener() {},
        }),
      },
      fetch: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            reservation: {
              id: RES_UUID,
              tournament_id: TOURN_UUID,
              buyin_cents: 20000,
              fee_cents: 4000,
              status: 'reserved',
              expires_at: expIso,
            },
            express_qr_token: sampleToken,
          },
        }),
      }),
    }
  );

  let modalTree;
  try {
    await act(async () => {
      modalTree = create(
        React.createElement(uiMod.ExpressPreRegisterModal, {
          tournament: { id: TOURN_UUID, name: 'Nightly Mystery Bounty', buyin_amount: 200, buyin_fee: 40 },
          venueName: 'The Lodge Card Club',
          onClose: () => {},
        })
      );
    });
    const countdownNode = modalTree.root.findByProps({ 'data-testid': 'express-qr-countdown' });
    assert.ok(countdownNode, '30-minute countdown rendered');
    const qrNode = modalTree.root.findByProps({ 'data-testid': 'scannable-qr-container' });
    assert.ok(qrNode, 'scannable QR SVG rendered inside modal');
  } finally {
    await act(async () => { modalTree?.unmount(); });
  }

  let bountyTree;
  try {
    await act(async () => {
      bountyTree = create(
        React.createElement(uiMod.MysteryBountyRevealFeed, {
          tournaments: [
            {
              id: TOURN_UUID,
              name: '$25K Mystery Bounty Special',
              tournament_type: 'mystery_bounty',
              mystery_bounty_top_prize: 10000,
              mystery_bounty_reveals: [
                {
                  id: 'rev-1',
                  player_name: 'Casey Ace',
                  envelope_number: 7,
                  prize_amount: 10000,
                  is_top_prize: true,
                },
              ],
            },
          ],
        })
      );
    });
    const feedSection = bountyTree.root.findByProps({ 'data-testid': 'live-mystery-bounty-reveal-feed' });
    assert.equal(feedSection.props['data-reduced-motion'], 'true');
    const revealRow = bountyTree.root.findByProps({ 'data-testid': 'mystery-bounty-reveal-row-rev-1' });
    assert.ok(revealRow);
    assert.match(JSON.stringify(bountyTree.toJSON()), /10,000/);
    assert.match(JSON.stringify(bountyTree.toJSON()), /Casey Ace/);
  } finally {
    await act(async () => { bountyTree?.unmount(); });
  }

  assert.match(read('pages/clubs/[slug].js'), /Express Pre-Register \(Cage Fast-Lane QR\)/);
  assert.match(read('pages/clubs/[slug].js'), /Live Mystery-Bounty Envelope Reveal Feed/);
  assert.match(read('pages/hub/commander/venues/[id].js'), /Express Pre-Register \(Cage Fast-Lane QR\)/);
  assert.match(read('pages/hub/commander/venues/[id].js'), /<MysteryBountyRevealFeed\b/);
});

// ── 3. P4-27: Offline Concrete-Casino-Floor Member QR Pass Cache ─────────────

test('P4-27: offlineMemberPassCache enforces strict cross-user isolation, 30-day max TTL, restricted-card exclusion, clearAllOfflineMemberPasses, and offline UI wiring', () => {
  const storage = createMemoryStorage();
  const baseNow = Date.parse('2026-12-28T15:00:00Z');

  assert.equal(
    buildOfflineMemberPassKey(USER_A_UUID),
    `${OFFLINE_MEMBER_PASS_KEY_PREFIX}${USER_A_UUID}`
  );

  // Restricted (banned/self_excluded) memberships are never cached
  const saved = saveOfflineMemberPass(
    USER_A_UUID,
    {
      memberships: [
        {
          venue_id: 1828,
          venue_name: 'The Lodge Card Club',
          member_number: 'LDG-4410',
          qr_code: 'CMD-1828-4410ABCD',
          first_name: 'Alex',
          last_name: 'Stacks',
          membership_tier: 'gold',
          membership_status: 'active',
        },
        {
          venue_id: 1996,
          venue_name: 'Restricted Club',
          member_number: 'TCH-9999',
          qr_code: 'CMD-1996-BANNED',
          membership_status: 'banned',
          restricted: true,
        },
      ],
    },
    { storage, nowMs: baseNow }
  );

  assert.ok(saved);
  assert.equal(saved.memberships.length, 1);
  assert.equal(saved.qr_code, 'CMD-1828-4410ABCD');

  // User A loads own cached pass inside 30-day window
  const loadedA = loadOfflineMemberPass(USER_A_UUID, {
    storage,
    nowMs: baseNow + 10 * 86_400_000,
  });
  assert.ok(loadedA);
  assert.equal(loadedA.user_id, USER_A_UUID);
  assert.equal(loadedA.qr_code, 'CMD-1828-4410ABCD');
  assert.equal(loadedA.player_name, 'Alex Stacks');

  // Cross-user isolation: User B never sees User A's cached card
  assert.equal(loadOfflineMemberPass(USER_B_UUID, { storage, nowMs: baseNow }), null);

  // Even if User B's key is poisoned with User A's record, strict user_id match rejects and purges it
  storage.setItem(
    buildOfflineMemberPassKey(USER_B_UUID),
    storage.getItem(buildOfflineMemberPassKey(USER_A_UUID))
  );
  assert.equal(loadOfflineMemberPass(USER_B_UUID, { storage, nowMs: baseNow }), null);
  assert.equal(storage.getItem(buildOfflineMemberPassKey(USER_B_UUID)), null);

  // Expired beyond 30-day max TTL returns null and purges entry
  assert.equal(
    loadOfflineMemberPass(USER_A_UUID, {
      storage,
      nowMs: baseNow + OFFLINE_MEMBER_PASS_MAX_TTL_MS + 1000,
    }),
    null
  );
  assert.equal(storage.getItem(buildOfflineMemberPassKey(USER_A_UUID)), null);

  // clearAllOfflineMemberPasses clears all cached member passes without deleting unrelated keys
  saveOfflineMemberPass(
    USER_A_UUID,
    { qr_code: 'CMD-1828-AAA', venue_name: 'Lodge' },
    { storage, nowMs: baseNow }
  );
  saveOfflineMemberPass(
    USER_B_UUID,
    { qr_code: 'CMD-1996-BBB', venue_name: 'TCH' },
    { storage, nowMs: baseNow }
  );
  storage.setItem('unrelated_hub_pref', 'keep-me');
  const clearedCount = clearAllOfflineMemberPasses({ storage });
  assert.equal(clearedCount, 2);
  assert.equal(loadOfflineMemberPass(USER_A_UUID, { storage, nowMs: baseNow }), null);
  assert.equal(loadOfflineMemberPass(USER_B_UUID, { storage, nowMs: baseNow }), null);
  assert.equal(storage.getItem('unrelated_hub_pref'), 'keep-me');

  clearOfflineMemberPass(USER_A_UUID, { storage });

  // Verify offline mode wiring in both player-card.js and check-in/[venueId].js
  for (const rel of [
    'pages/hub/commander/player-card.js',
    'pages/hub/commander/check-in/[venueId].js',
  ]) {
    const src = read(rel);
    assert.match(src, /saveOfflineMemberPass/, `${rel} must persist live member pass to offline cache`);
    assert.match(src, /loadOfflineMemberPass/, `${rel} must load cached member pass when offline`);
    assert.match(src, /Offline Casino Floor Mode - Cached Member Pass/, `${rel} must render Offline Casino Floor Mode badge`);
    assert.match(src, /Max Scan Contrast/, `${rel} must render Max Scan Contrast toggle`);
  }
});

// ── 4. P4-14 & P4-23: Tax Center Cash+MTT+W2G Union & Venues 15m Time Top-Up ─

test('P4-14: tax-center.js unites [member:<uuid>] tracked carded cash sessions, tournament entries/payouts, W-2G filings summary, and printable CPA tax notice', () => {
  const taxMod = loadTranspiledModule('pages/hub/commander/tax-center.js');

  const united = taxMod.normalizeTaxStatement(
    {
      data: {
        year: 2026,
        player_id: USER_A_UUID,
        verification_code: 'VER-TAX-2026-ABCD1234',
        tournament_entries: [
          {
            id: 'te-1',
            tournament_name: 'Texas Poker Open Main Event',
            venue_name: 'The Lodge Card Club',
            entry_date: '2026-11-15T18:00:00Z',
            buyin_amount: 1000,
            buyin_fee: 100,
            payout_amount: 4500,
          },
        ],
        w2g_events: [
          {
            id: 'w2g-1',
            event_name: 'Main Event Final Table',
            venue_name: 'The Lodge Card Club',
            gross_winnings: 8500,
            buyin_amount: 1100,
            net_reportable: 7400,
            federal_withholding: 1776,
            tin_last4: '4829',
            ssn: '999-88-4829',
            tin_ciphertext: 'secret-cipher',
          },
        ],
      },
    },
    2026,
    [
      {
        id: 'cs-1',
        venue_id: 1828,
        venue_name: 'The Lodge Card Club',
        session_date: '2026-12-10T02:00:00Z',
        game_type: 'plo',
        stakes: '$2/$5',
        buyin_amount: 1500,
        cashout_amount: 2450,
        notes: `Cage verified [member:${MEMBER_UUID}] checkout`,
      },
      {
        id: 'cs-2',
        venue_id: 1828,
        venue_name: 'The Lodge Card Club',
        session_date: '2026-12-12T04:00:00Z',
        game_type: 'nlh',
        stakes: '$1/$3',
        buyin_amount: 600,
        cashout_amount: 350,
        member_id: MEMBER_UUID,
      },
    ]
  );

  // Carded cash sessions: (2450 - 1500) + (350 - 600) = +950 - 250 = +700
  assert.equal(united.tracked_cash_sessions.length, 2);
  assert.equal(united.tracked_cash_sessions[0].member_tag, `[member:${MEMBER_UUID}]`);
  assert.equal(united.cash_buyins, 2100);
  assert.equal(united.cash_cashouts, 2800);
  assert.equal(united.cash_net, 700);

  // Tournament entries: 4500 - 1100 = +3400
  assert.equal(united.tournament_entries.length, 1);
  assert.equal(united.tournament_buyins, 1100);
  assert.equal(united.tournament_payouts, 4500);
  assert.equal(united.tournament_net, 3400);

  // Unified annual total: cash (+700) + tournament (+3400) = +4100
  assert.equal(united.total_buyins, 3200);
  assert.equal(united.total_payouts, 7300);
  assert.equal(united.net_win_loss, 4100);
  assert.equal(united.net_cents, 410000);

  // W-2G filings summary & zero raw TIN exposure
  assert.deepEqual({ ...united.w2g_summary }, {
    filings_count: 1,
    total_gross_winnings: 8500,
    total_buyin_deducted: 1100,
    total_net_reportable: 7400,
    total_federal_withholding: 1776,
  });
  assert.equal('ssn' in united.w2g_events[0], false);
  assert.equal('tin_ciphertext' in united.w2g_events[0], false);
  assert.equal(united.w2g_events[0].tin_last4, '4829');

  const taxSrc = read('pages/hub/commander/tax-center.js');
  assert.match(taxSrc, /data-testid="tracked-carded-cash-sessions-section"/);
  assert.match(taxSrc, /data-testid="w2g-filings-summary-strip"/);
  assert.match(taxSrc, /data-testid="printable-cpa-tax-notice"/);
});

test('P4-23: prepaidTimeTopUpHelpers triggers <= 15m warning and builds /api/commander/services/request top-up & comp payloads wired in venues/[id].js', () => {
  assert.equal(PREPAID_TIME_LOW_THRESHOLD_MINUTES, 15);

  // 12 minutes remaining on seated session -> triggers low warning
  const lowSeated = resolvePrepaidTimeLowState({
    session: {
      venue_id: 1828,
      table_id: 'tbl-9',
      table_number: 9,
      seat_number: 4,
      time_remaining_minutes: 12,
    },
    memberships: [{ venue_id: 1828, time_balance_minutes: 12, comp_balance: 35 }],
    venueId: 1828,
  });
  assert.equal(lowSeated.isLow, true);
  assert.equal(lowSeated.remainingMinutes, 12);
  assert.equal(lowSeated.tableNumber, 9);
  assert.equal(lowSeated.seatNumber, 4);

  // Boundary: exactly 15 minutes remaining -> triggers low warning
  assert.equal(
    resolvePrepaidTimeLowState({
      session: { venue_id: 1828, time_balance_minutes: 15 },
      venueId: 1828,
    }).isLow,
    true
  );

  // 16 minutes remaining -> does not trigger warning
  assert.equal(
    resolvePrepaidTimeLowState({
      session: { venue_id: 1828, time_balance_minutes: 16 },
      venueId: 1828,
    }).isLow,
    false
  );

  // Different venue session -> does not trigger on venue 1828
  assert.equal(
    resolvePrepaidTimeLowState({
      session: { venue_id: 1996, time_remaining_minutes: 5 },
      venueId: 1828,
    }).isLow,
    false
  );

  const topupPayload = buildPrepaidTimeServicePayload({
    mode: 'topup',
    venueId: 1828,
    session: { table_id: 'tbl-9', table_number: 9, seat_number: 4 },
    remainingMinutes: 12,
  });
  assert.equal(topupPayload.request_type, 'time_topup');
  assert.equal(topupPayload.venue_id, 1828);
  assert.equal(topupPayload.table_number, 9);
  assert.equal(topupPayload.seat_number, 4);
  assert.equal(topupPayload.details.action, 'request_time_topup');

  const compPayload = buildPrepaidTimeServicePayload({
    mode: 'comp',
    venueId: 1828,
    session: { table_id: 'tbl-9', table_number: 9, seat_number: 4 },
    remainingMinutes: 12,
  });
  assert.equal(compPayload.request_type, 'comp_time');
  assert.equal(compPayload.details.action, 'apply_comp_balance');
  assert.equal(compPayload.details.payment_source, 'comp_balance');

  const venueSrc = read('pages/hub/commander/venues/[id].js');
  assert.match(venueSrc, /Prepaid Time Low Warning/);
  assert.match(venueSrc, /Request Time Top-Up/);
  assert.match(venueSrc, /Apply Comp Balance/);
  assert.match(venueSrc, /\/api\/commander\/services\/request/);
});

// ── 5. Strict Style, Copy & Palette Hygiene Law Across Phase-4 Files ────────

test('LAW-RC33 Hygiene: zero emojis, zero em/en-dashes, zero forbidden #22D3EE / #F59E0B hex colors, and zero .single() across all Phase-4 files', () => {
  const phase4Files = [
    'src/lib/seo/buildClubMicrositeUrls.mjs',
    'pages/sitemap-venues.xml.js',
    'pages/api/og/club/[slug].js',
    'pages/clubs/[slug].js',
    'src/lib/commander/publicClubMicrositeHelpers.mjs',
    'src/lib/commander/expressPayQr.js',
    'pages/api/commander-express-register.js',
    'src/components/commander/player/TournamentExpressAndMysteryBounty.jsx',
    'src/lib/commander/offlineMemberPassCache.js',
    'src/lib/commander/prepaidTimeTopUpHelpers.js',
    'pages/api/user/commander-cards.js',
    'pages/hub/commander/player-card.js',
    'pages/hub/commander/check-in/[venueId].js',
    'pages/hub/commander/tax-center.js',
    'pages/hub/commander/venues/[id].js',
  ];

  const emojiRe = /\p{Extended_Pictographic}/u;
  const dashRe = /[\u2012\u2013\u2014\u2015]/;
  const forbiddenHexRe = /#(?:22D3EE|86DAFF|38BDF8|F59E0B|EAB308)\b/i;

  for (const rel of phase4Files) {
    const src = read(rel);
    assert.equal(emojiRe.test(src), false, `${rel} must contain zero emojis`);
    assert.equal(dashRe.test(src), false, `${rel} must contain zero em-dashes or en-dashes`);
    assert.equal(forbiddenHexRe.test(src), false, `${rel} must contain zero forbidden cyan/amber hex colors`);
    assert.equal(/\.single\s*\(/.test(src), false, `${rel} must never call .single()`);
  }
});
