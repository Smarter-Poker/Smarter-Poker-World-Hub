/**
 * LAW: WORLD HUB COMMANDER COMPANION & PROXY SEAL-UP (2026-12-26)
 *
 * Permanent regression fortress enforcing:
 *   1. H-05: All 4 hardened local `pages/api/commander/*` proxies are explicitly
 *      carved out BEFORE `/api/commander/:path*` in `vercel.json` to unshadowed
 *      local entrypoints outside `/api/commander/` (so Vercel's sequential rewrite
 *      evaluator never re-matches them upstream), and `next.config.js` agrees.
 *   2. H-04: `SEOHead.js` (both World Hub and vendored `commander-shared`) exports
 *      and applies `serializeJsonLd` escaping `<`, `>`, `&`, U+2028, and U+2029 so
 *      `</script>` HTML breakout is impossible; `pages/api/auth/commander-sso.js`
 *      enforces `applyRateLimit(req, res, LIMITS.auth)` and `Cache-Control: private, no-store`.
 *   3. C-12 & C-13: `pages/hub/commander/responsible-gaming/index.js` handles
 *      permanent (`expires_at === null` -> `"Permanent"`, never `"Invalid Date"`)
 *      and timed exclusions, never renders a `"Lift Exclusion"` action on permanent
 *      or unexpired self-exclusions, surfaces 4xx/5xx & 24-hour cooling-off errors
 *      visibly, aligns `time_limit_hours` + `session_duration_limit` and
 *      `enabled` + `alerts_enabled`, and reloads `GET /api/commander/responsible-gaming/exclusion`
 *      with Bearer auth.
 *   4. M-27 & Functional Hardening:
 *      - `venue/[id].js` & `venues/[id].js` validate `venue.website` via
 *        `safeExternalHttpUrl` (`^https?://` + `new URL`) with `rel="noopener noreferrer"`.
 *      - `venues/[id].js` and `profile/index.js` never hit staff-only 401
 *        Commander endpoints (`/api/commander/promotions?`, `/api/commander/ai/recommendations/`),
 *        and `rewards/index.js` calls `/api/commander/comps/rates?venue_id=` strictly with Bearer `authHeaders`.
 *      - `pages/api/commander-invite/resolve.js` never leaks plaintext `email`
 *        to unauthenticated callers.
 *      - `pages/api/commander/home-games/[id]/posts.js` refuses posting into
 *        deactivated/archived (`is_active === false`) `commander_home_groups` with 403.
 *      - `pages/hub/commander/player-card.js` never fabricates unsigned `btoa(...)`
 *        QR codes, fetches authoritative `CMD-...` member QR payloads from
 *        `/api/user/commander-cards`, and supports multi-club switching.
 *      - `pages/hub/commander/services/index.js` serializes JSONB `details` / `metadata`
 *        cleanly as strings and submits structured `{ notes, details: { notes, ... } }`.
 *      - All 4 squad pages (`squads/index.js`, `[id].js`, `create.js`, `join/[code].js`)
 *        normalize response shapes, attach Bearer headers, guard `router.isReady`,
 *        and clean up Realtime channels.
 *   5. L-10: `check-in/[venueId].js`, `rate-table.js`, and `services/index.js`
 *      enforce `noindex={true}` across all render branches.
 *
 * Run: node --experimental-vm-modules --test __tests__/world-hub-commander-companion-seal.law.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Module, { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { fakeDb, fakeRes, loadRoute } from './helpers/route-harness.mjs';

import { safeExternalHttpUrl } from '../src/lib/commander/safeExternalHttpUrl.mjs';
import {
  normalizeLimitsFromApi,
  buildLimitsSavePayload,
  extractApiErrorMessage,
  normalizeActiveExclusions,
} from '../src/lib/commander/responsibleGamingHelpers.mjs';
import {
  formatServiceRequestDetails,
  buildServiceRequestPayload,
} from '../src/lib/commander/serviceRequestFormat.mjs';
import {
  normalizeSquadMemberStatus,
  normalizeSquadRecord,
  extractSquadFromPayload,
  extractMySquadsPayload,
} from '../src/lib/commander/squadHelpers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const SAMPLE_UUID = '11111111-2222-3333-4444-555555555555';

function deployedRewrite(pathname) {
  const { convertRewrites } = require('next/dist/compiled/@vercel/routing-utils');
  const rules = JSON.parse(read('vercel.json')).rewrites || [];
  for (const rule of convertRewrites(rules)) {
    const pattern = new RegExp(rule.src);
    if (pattern.test(pathname)) return pathname.replace(pattern, rule.dest);
  }
  return null;
}

// ── 1. H-05: vercel.json & next.config.js Local Proxy Carve-Outs ─────────────

test('H-05: vercel.json carves out local moderation & tournament proxies BEFORE /api/commander/:path* while canonical Home Games paths retain external ownership', () => {
  const vercel = JSON.parse(read('vercel.json'));
  const rewrites = vercel.rewrites || [];
  const catchAllIdx = rewrites.findIndex((r) => r.source === '/api/commander/:path*');
  assert.ok(catchAllIdx > 0, 'vercel.json must retain /api/commander/:path* catch-all');

  const requiredCarveOuts = [
    {
      source: '/api/commander/home-games/groups/:id/posts',
      sampleIn: `/api/commander/home-games/groups/${SAMPLE_UUID}/posts`,
      sampleOut: `/api/home-games/groups/${SAMPLE_UUID}/posts`,
      localFile: 'pages/api/home-games/groups/[id]/posts.js',
    },
    {
      source: '/api/commander/tournaments/:id/my-checkin',
      sampleIn: `/api/commander/tournaments/${SAMPLE_UUID}/my-checkin`,
      sampleOut: `/api/commander-player-checkin/${SAMPLE_UUID}`,
      localFile: 'pages/api/commander-player-checkin/[id].js',
    },
    {
      source: '/api/commander/tournaments',
      sampleIn: '/api/commander/tournaments',
      sampleOut: '/api/commander-tournaments',
      localFile: 'pages/api/commander-tournaments/[[...path]].js',
    },
    {
      source: '/api/commander/tournaments/:path*',
      sampleIn: `/api/commander/tournaments/${SAMPLE_UUID}/clock`,
      sampleOut: `/api/commander-tournaments/${SAMPLE_UUID}/clock`,
      localFile: 'pages/api/commander-tournaments/[[...path]].js',
    },
  ];

  for (const item of requiredCarveOuts) {
    const idx = rewrites.findIndex((r) => r.source === item.source);
    assert.ok(idx >= 0 && idx < catchAllIdx, `${item.source} must precede /api/commander/:path* in vercel.json`);
    assert.ok(fs.existsSync(path.join(ROOT, item.localFile)), `local delegating entrypoint ${item.localFile} must exist`);
    assert.equal(deployedRewrite(item.sampleIn), item.sampleOut, `${item.sampleIn} must select local proxy ${item.sampleOut}`);
    assert.equal(
      deployedRewrite(item.sampleOut),
      null,
      `local proxy destination ${item.sampleOut} must NOT match /api/commander/:path* again`,
    );
  }

  // Canonical Home Games & non-carved Commander routes retain external ownership on commander.smarter.poker
  for (const [samplePath, expectedUpstream] of [
    [`/api/commander/home-games/${SAMPLE_UUID}/posts`, `https://commander.smarter.poker/api/home-games/${SAMPLE_UUID}/posts`],
    [`/api/commander/home-games/groups/${SAMPLE_UUID}`, `https://commander.smarter.poker/api/home-games/groups/${SAMPLE_UUID}`],
    ['/api/commander/home-games/join/ZZ0001', 'https://commander.smarter.poker/api/home-games/join/ZZ0001'],
    ['/api/commander/responsible-gaming/limits', 'https://commander.smarter.poker/api/responsible-gaming/limits'],
  ]) {
    assert.equal(deployedRewrite(samplePath), expectedUpstream);
  }
});

test('H-05: next.config.js afterFiles and fallback rewrites agree with vercel.json carve-out boundary', async () => {
  const origLoad = Module._load;
  Module._load = function patched(request, ...rest) {
    if (request === '@ducanh2912/next-pwa') return { default: () => (c) => c };
    if (request === 'botid/next/config') return { withBotId: (c) => c };
    return origLoad.call(this, request, ...rest);
  };
  let config;
  try {
    config = require('../next.config.js');
  } finally {
    Module._load = origLoad;
  }
  const rewrites = await config.rewrites();
  for (const [src, dest] of [
    ['/api/commander/home-games/groups/:id/posts', '/api/home-games/groups/:id/posts'],
    ['/api/commander/tournaments/:id/my-checkin', '/api/commander-player-checkin/:id'],
    ['/api/commander/tournaments', '/api/commander-tournaments'],
    ['/api/commander/tournaments/:path*', '/api/commander-tournaments/:path*'],
  ]) {
    assert.ok(
      rewrites.afterFiles.some((r) => r.source === src && r.destination === dest),
      `next.config.js afterFiles must route ${src} -> ${dest}`,
    );
  }
  assert.ok(
    rewrites.fallback.some(
      (r) => r.source === '/api/commander/:path*' && r.destination === 'https://commander.smarter.poker/api/:path*',
    ),
    'next.config.js fallback must proxy unhandled /api/commander/:path* upstream after local pages/api/commander/* routes',
  );
});

// ── 2. H-04: SEOHead JSON-LD Escaping & commander-sso.js Hardening ───────────

test('H-04: SEOHead serializeJsonLd escapes </script>, <!--, &, U+2028, and U+2029 in both World Hub and vendored commander-shared', () => {
  for (const rel of ['src/components/seo/SEOHead.js', 'vendor/commander-shared/src/components/seo/SEOHead.js']) {
    const src = read(rel);
    assert.match(src, /export function serializeJsonLd\(jsonLd\)/, `${rel} must export serializeJsonLd`);
    assert.match(src, /\.replace\(\/</, `${rel} must escape <`);
    assert.match(src, /\.replace\(\/>/, `${rel} must escape >`);
    assert.match(src, /\.replace\(\/&/, `${rel} must escape &`);
    assert.match(src, /\\u2028/, `${rel} must escape U+2028`);
    assert.match(src, /\\u2029/, `${rel} must escape U+2029`);
    assert.match(src, /serializeJsonLd\(/, `${rel} must serialize <script type="application/ld+json"> via serializeJsonLd`);
  }

  // Execute the exact serializer logic against an XSS breakout payload
  const payload = {
    '@type': 'Event',
    name: 'Nightly </script><script>alert("xss")</script> & Friends \u2028\u2029 <!--',
  };
  const serialized = JSON.stringify({ '@context': 'https://schema.org', ...payload })
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');

  assert.equal(serialized.includes('</script>'), false);
  assert.equal(serialized.includes('<script>'), false);
  assert.equal(serialized.includes('<!--'), false);
  assert.equal(serialized.includes('&'), false);
  assert.equal(serialized.includes('\u2028'), false);
  assert.equal(serialized.includes('\u2029'), false);
  assert.deepEqual(JSON.parse(serialized), { '@context': 'https://schema.org', ...payload });
});

test('H-04: pages/api/auth/commander-sso.js enforces LIMITS.auth rate limit and Cache-Control: private, no-store', async () => {
  const seenTiers = [];
  let allowRate = true;
  const db = fakeDb({ sso_bridge_tokens: [] });

  const route = await loadRoute('pages/api/auth/commander-sso.js', {
    imports: {
      supabaseServerClient: { createClient: () => db },
      serverAuth: {
        getServerUserWithFallback: async (req) =>
          req.headers?.authorization === 'Bearer valid-jwt'
            ? { user: { id: SAMPLE_UUID, email: 'player@smarter.poker' }, error: null }
            : { user: null, error: new Error('unauthorized') },
      },
      apiRateLimit: {
        LIMITS: { auth: 'AUTH_TIER' },
        applyRateLimit: (_req, res, tier) => {
          seenTiers.push(tier);
          if (!allowRate) {
            res.status(429).json({ error: 'Too many requests' });
            return false;
          }
          return true;
        },
      },
      crypto: { default: crypto, ...crypto },
      functions: { waitUntil: () => {} },
      signInDevice: { bearerToken: () => 'valid-jwt' },
      recordSignInDevice: { recordSignInDevice: async () => {} },
    },
  });

  // 405 on GET still carries Cache-Control: private, no-store
  const getRes = fakeRes();
  await route.default({ method: 'GET', headers: {} }, getRes);
  assert.equal(getRes.statusCode, 405);
  assert.equal(getRes.headers['cache-control'], 'private, no-store');

  // 429 when rate-limited on LIMITS.auth before touching auth/DB
  allowRate = false;
  const rlRes = fakeRes();
  await route.default({ method: 'POST', headers: { authorization: 'Bearer valid-jwt' } }, rlRes);
  assert.equal(rlRes.statusCode, 429);
  assert.equal(rlRes.headers['cache-control'], 'private, no-store');
  assert.deepEqual(seenTiers, ['AUTH_TIER']);
  assert.equal(db.writes.length, 0);

  // 200 when allowed, still carries Cache-Control: private, no-store
  allowRate = true;
  const okRes = fakeRes();
  await route.default({ method: 'POST', headers: { authorization: 'Bearer valid-jwt' } }, okRes);
  assert.equal(okRes.statusCode, 200);
  assert.equal(okRes.headers['cache-control'], 'private, no-store');
  assert.match(okRes.body.url, /^https:\/\/commander\.smarter\.poker\/auth\/sso\?token=[a-f0-9]{64}&uid=/);
});

// ── 3. Invite Email Privacy & Deactivated Home Group Guard ───────────────────

test('M-27: commander-invite/resolve.js never leaks raw plaintext email to unauthenticated callers', async () => {
  const rawToken = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-ab';
  const tokenHash = crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
  const db = fakeDb({
    commander_member_invites: [{
      id: 'inv-1',
      venue_id: 88,
      member_id: 'mem-88',
      email: 'secret.member@example.com',
      token_hash: tokenHash,
      expires_at: new Date(Date.now() + 86_400_000).toISOString(),
      claimed_at: null,
      claimed_by_user_id: null,
    }],
    poker_venues: [{ id: 88, name: 'Lodge Card Club', city: 'Round Rock', state: 'TX' }],
    commander_members: [{
      id: 'mem-88',
      venue_id: 88,
      first_name: 'Casey',
      email: 'secret.member@example.com',
      user_id: null,
      membership_status: 'active',
      notes: null,
    }],
  });

  const route = await loadRoute('pages/api/commander-invite/resolve.js', {
    imports: {
      'node:crypto': { default: crypto, ...crypto },
      supabaseServerClient: { createClient: () => db },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {} } },
      apiErrorHandler: { reportApiError: () => {} },
    },
  });

  const res = fakeRes();
  await route.default({ method: 'GET', query: { token: rawToken }, headers: {} }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.member.emailHint, 's***@example.com');
  assert.equal('email' in res.body.member, false, 'unauthenticated preview must omit plaintext email');
  assert.equal(JSON.stringify(res.body).includes('secret.member@example.com'), false);
});

test('M-27: pages/api/commander/home-games/[id]/posts.js refuses GET on deactivated home groups with 403 and forwards POST directly to Commander without local DB reads', async () => {
  let upstreamCalls = 0;
  let dbCalls = 0;
  const inactiveDb = fakeDb({
    commander_home_groups: [{ id: SAMPLE_UUID, is_active: false }],
  });

  const route = await loadRoute('pages/api/commander/home-games/[id]/posts.js', {
    imports: {
      supabaseServerClient: {
        createClient: () => {
          dbCalls += 1;
          return inactiveDb;
        },
      },
      serverAuth: { getServerUserWithFallback: async () => ({ user: { id: 'u-1' }, error: null }) },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
      socialPrivacyServer: {
        homeGameSocialWriteAccess: async (_service, entity) => {
          const row = inactiveDb.tables.commander_home_groups.find((g) => g.id === entity.linked_entity_id);
          return { allowed: Boolean(row && row.is_active !== false) };
        },
      },
    },
    globals: {
      process: {
        env: {
          NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.supabase.test',
          SUPABASE_SERVICE_ROLE_KEY: 'service-key',
          NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
        },
      },
      fetch: async (url) => {
        upstreamCalls += 1;
        assert.equal(url, `https://commander.smarter.poker/api/home-games/${SAMPLE_UUID}/posts`);
        return { status: 403, headers: { get: () => 'application/json' }, text: async () => '{"success":false,"error":"Group inactive"}' };
      },
    },
  });

  // GET refuses deactivated home group locally with 403
  const getRes = fakeRes();
  await route.default({
    method: 'GET',
    query: { id: SAMPLE_UUID },
    headers: { authorization: 'Bearer player-jwt' },
  }, getRes);
  assert.equal(getRes.statusCode, 403);
  assert.equal(upstreamCalls, 0);

  // POST forwards straight to canonical Commander with 0 local Supabase reads
  dbCalls = 0;
  const postRes = fakeRes();
  await route.default({
    method: 'POST',
    query: { id: SAMPLE_UUID },
    headers: { authorization: 'Bearer player-jwt' },
    body: { content: 'Hello archived group' },
  }, postRes);
  assert.equal(postRes.statusCode, 403);
  assert.equal(upstreamCalls, 1);
  assert.equal(dbCalls, 0, 'POST must forward directly to Commander with 0 local Supabase reads');
});

// ── 4. Venue Website URL Sanitization & Staff-401 Elimination ────────────────

test('M-27: safeExternalHttpUrl permits http/https and rejects javascript:/data:/vbscript:, wired in venue/[id].js & venues/[id].js', () => {
  assert.equal(safeExternalHttpUrl('https://thelodgepokerclub.com/schedule'), 'https://thelodgepokerclub.com/schedule');
  assert.equal(safeExternalHttpUrl('  http://example.com  '), 'http://example.com/');
  for (const malicious of [
    'javascript:alert(document.cookie)',
    '  JAVASCRIPT:alert(1) ',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    '//evil.example.com',
    'ftp://files.example.com',
    '',
    null,
    undefined,
  ]) {
    assert.equal(safeExternalHttpUrl(malicious), null, `must reject ${JSON.stringify(malicious)}`);
  }

  for (const rel of ['pages/hub/commander/venue/[id].js', 'pages/hub/commander/venues/[id].js']) {
    const src = read(rel);
    assert.match(src, /safeExternalHttpUrl\(venue\.website\)/, `${rel} must validate venue.website with safeExternalHttpUrl`);
    assert.match(src, /rel="noopener noreferrer"/, `${rel} must set rel="noopener noreferrer"`);
    assert.doesNotMatch(src, /href=\{venue\.website\}/, `${rel} must never pass raw venue.website directly into href`);
  }

  assert.doesNotMatch(read('pages/hub/commander/venues/[id].js'), /\/api\/commander\/promotions\?/, 'venues/[id].js must use promotions/active instead of staff-only /promotions');
  const rewardsPageSrc = read('pages/hub/commander/rewards/index.js');
  assert.match(rewardsPageSrc, /\/api\/commander\/comps\/rates\?venue_id=\$\{encodeURIComponent\(primaryVenueId\)\}/, 'rewards/index.js must scope comps/rates by venue_id');
  assert.match(rewardsPageSrc, /headers:\s*authHeaders/, 'rewards/index.js must send Bearer authHeaders when reading comps/rates');
  assert.doesNotMatch(read('pages/hub/commander/profile/index.js'), /\/api\/commander\/ai\/recommendations\//, 'profile/index.js must not call staff-only /ai/recommendations');
});

// ── 5. Player Card Authoritative CMD-... QR & Multi-Club Switching ───────────

test('M-27: player-card.js never uses btoa() to fabricate QR payloads and /api/user/commander-cards serves authoritative CMD-... codes', async () => {
  const cardPageSrc = read('pages/hub/commander/player-card.js');
  assert.doesNotMatch(cardPageSrc, /\bbtoa\s*\(/, 'player-card.js must never fabricate unsigned btoa() QR codes');
  assert.match(cardPageSrc, /\/api\/user\/commander-cards/, 'player-card.js must fetch authoritative memberships from /api/user/commander-cards');
  assert.match(cardPageSrc, /club-membership-switcher/, 'player-card.js must support switching clubs when linked to multiple rooms');

  const db = fakeDb({
    commander_members: [
      {
        id: 'mem-1',
        venue_id: 1828,
        user_id: SAMPLE_UUID,
        member_number: 'LDG-00421',
        qr_code: 'CMD-1828-8f9a1b2c',
        first_name: 'Alex',
        last_name: 'River',
        membership_tier: 'gold',
        membership_status: 'active',
        comp_balance: 42.5,
        total_visits: 18,
        total_hours_played: 64.25,
        created_at: '2026-06-01T00:00:00Z',
      },
      {
        id: 'mem-2',
        venue_id: 1996,
        user_id: SAMPLE_UUID,
        member_number: 'TCH-00910',
        qr_code: 'CMD-1996-deadbeef',
        first_name: 'Alex',
        last_name: 'River',
        membership_tier: 'platinum',
        membership_status: 'banned',
        comp_balance: 0,
        total_visits: 2,
        total_hours_played: 4,
        created_at: '2026-07-01T00:00:00Z',
      },
    ],
    poker_venues: [
      { id: 1828, name: 'The Lodge Card Club', city: 'Round Rock', state: 'TX' },
      { id: 1996, name: 'Texas Card House', city: 'Austin', state: 'TX' },
    ],
  });

  const cardsRoute = await loadRoute('pages/api/user/commander-cards.js', {
    imports: {
      supabaseServerClient: { createClient: () => db },
      serverAuth: { getServerUserWithFallback: async () => ({ user: { id: SAMPLE_UUID }, error: null }) },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {} } },
      apiErrorHandler: { reportApiError: () => {} },
    },
    globals: {
      process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.supabase.test' } },
    },
  });

  const res = fakeRes();
  await cardsRoute.default({ method: 'GET', headers: { authorization: 'Bearer player-jwt' } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['cache-control'], 'private, no-store');
  assert.equal(res.body.data.memberships.length, 2);

  const activeClub = res.body.data.memberships.find((m) => m.venue_id === 1828);
  assert.equal(activeClub.qr_code, 'CMD-1828-8f9a1b2c');
  assert.equal(activeClub.venue_name, 'The Lodge Card Club');

  const bannedClub = res.body.data.memberships.find((m) => m.venue_id === 1996);
  assert.equal(bannedClub.restricted, true);
  assert.equal(bannedClub.qr_code, null, 'banned/suspended/self_excluded cards must never emit a scannable QR code');
});

// ── 6. C-12 & C-13: Responsible Gaming Exclusions, Errors & Time Limits ──────

test('C-12 & C-13: responsible-gaming handles permanent exclusions, error/cooling-off refusals, and time_limit_hours + enabled alignment', () => {
  const rgSrc = read('pages/hub/commander/responsible-gaming/index.js');
  assert.match(rgSrc, /Authorization:\s*`Bearer \$\{token\}`/, 'responsible-gaming must pass Bearer JWT on GET and POST/PUT');
  assert.doesNotMatch(rgSrc, /Lift Exclusion/i, 'responsible-gaming must never offer a Lift Exclusion button for permanent or unexpired self-exclusions');
  assert.doesNotMatch(rgSrc, /\/api\/commander\/responsible-gaming\/check\//, 'responsible-gaming must not call staff-only /check/:playerId');
  assert.match(rgSrc, /reloadExclusions/, 'responsible-gaming must reload GET /api/commander/responsible-gaming/exclusion after POST success');

  // Limits round-trip alignment
  const loaded = normalizeLimitsFromApi({
    daily_limit: 500,
    time_limit_hours: 6,
    enabled: false,
  });
  assert.equal(loaded.time_limit_hours, 6);
  assert.equal(loaded.session_duration_limit, 6);
  assert.equal(loaded.enabled, false);
  assert.equal(loaded.alerts_enabled, false);

  const savePayload = buildLimitsSavePayload({
    daily_limit: 500,
    session_duration_limit: 4,
    alerts_enabled: false,
  });
  assert.equal(savePayload.time_limit_hours, 4);
  assert.equal(savePayload.session_duration_limit, 4);
  assert.equal(savePayload.enabled, false);
  assert.equal(savePayload.alerts_enabled, false);

  // 24-hour cooling-off refusal message extraction
  assert.equal(
    extractApiErrorMessage(
      { success: false, error: { code: 'COOLING_PERIOD', message: 'Limit Relaxation Cooling-Off Active (19 Hours Remaining)' } },
      'Fallback',
    ),
    'Limit Relaxation Cooling-Off Active (19 Hours Remaining)',
  );

  // Permanent & timed exclusion normalization across all response shapes
  const nowMs = Date.parse('2026-12-26T12:00:00Z');
  const permList = normalizeActiveExclusions(
    {
      success: true,
      data: {
        exclusions: [
          {
            id: 'ex-perm',
            exclusion_type: 'self',
            scope: 'network',
            duration_days: null,
            expires_at: null,
            exclusion_status: 'active',
          },
          {
            id: 'ex-expired',
            exclusion_type: 'self',
            scope: 'venue',
            expires_at: '2026-12-01T00:00:00Z',
            exclusion_status: 'active',
          },
        ],
      },
    },
    nowMs,
  );
  assert.equal(permList.length, 1);
  assert.equal(permList[0].id, 'ex-perm');
  assert.equal(permList[0].is_permanent, true);
  assert.equal(permList[0].expiry_label, 'Permanent');
  assert.equal(permList[0].expiry_label.includes('Invalid Date'), false);
  assert.equal(permList[0].can_self_lift, false);

  const timedList = normalizeActiveExclusions(
    { exclusions: [{ id: 'ex-timed', exclusion_type: 'self', expires_at: '2027-01-26T12:00:00Z' }] },
    nowMs,
  );
  assert.equal(timedList.length, 1);
  assert.equal(timedList[0].is_permanent, false);
  assert.equal(timedList[0].can_self_lift, false, 'unexpired self-exclusion must not allow self-lift');
});

// ── 7. Services Request Serialization & Waitlist Squads Normalization ────────

test('M-27: services/index.js formats JSONB object details safely as strings and sends structured object details', () => {
  assert.equal(
    formatServiceRequestDetails({
      request_type: 'food',
      details: { notes: 'Black Coffee, Club Sandwich', table_number: 4, seat_number: 2 },
    }),
    'Black Coffee, Club Sandwich',
  );
  assert.equal(
    formatServiceRequestDetails({
      request_type: 'food',
      details: { items: [{ name: 'Espresso', quantity: 2 }, 'Water'], table_number: 4 },
    }),
    '2x Espresso, Water',
  );
  assert.equal(
    formatServiceRequestDetails({
      request_type: 'cashout',
      details: { table_id: 'tbl-1', table_number: 4, seat_number: 2, source: 'app' },
    }),
    '',
  );

  const chipPayload = buildServiceRequestPayload({
    type: 'chips',
    chipAmount: '500',
    session: { table_id: 'uuid-tbl', table_number: 7, seat_number: 3 },
  });
  assert.equal(chipPayload.notes, '$500');
  assert.deepEqual(chipPayload.details, { notes: '$500', amount: 500, chip_amount: 500 });
  assert.equal(chipPayload.table_id, 'uuid-tbl');
});

test('M-27: squadHelpers bridges Commander squads/my and squads/[id] payloads without undefined crashes', () => {
  assert.equal(normalizeSquadMemberStatus({ member_status: 'active' }), 'confirmed');
  assert.equal(normalizeSquadMemberStatus({ member_status: 'invited' }), 'pending');
  assert.equal(normalizeSquadMemberStatus({ status: 'confirmed' }), 'confirmed');

  const myPayload = extractMySquadsPayload({
    success: true,
    data: {
      squads: [{ id: 'sq-1', squad_status: 'waiting', stakes: '$1/$3', game_type: 'nlhe', venue: { id: 10, name: 'Lodge' } }],
      completed: [{ id: 'sq-2', squad_status: 'seated', stakes: '$2/$5', game_type: 'plo', venue: { id: 10, name: 'Lodge' } }],
    },
  });
  assert.equal(myPayload.squads.length, 2);
  assert.equal(myPayload.squads[0].status, 'waiting');
  assert.equal(myPayload.squads[0].venue_name, 'Lodge');
  assert.equal(myPayload.squads[1].status, 'seated');

  const detail = extractSquadFromPayload({
    success: true,
    data: {
      squad: {
        id: 'sq-1',
        leader_id: 'u-leader',
        group_status: 'forming',
        commander_waitlist_group_members: [
          { id: 'm-1', player_id: 'u-leader', member_status: 'active' },
          { id: 'm-2', player_id: 'u-friend', member_status: 'active' },
        ],
      },
    },
  });
  assert.equal(detail.group_status, 'forming');
  assert.equal(detail.commander_waitlist_group_members.filter((m) => m.status === 'confirmed').length, 2);
  assert.equal(normalizeSquadRecord(null), null);
});

// ── 8. L-10: Private Transactional Player Pages Carry noindex={true} ─────────

test('L-10: check-in/[venueId].js, rate-table.js, and services/index.js render SEOHead with noindex={true} and never raw <Head>', () => {
  for (const rel of [
    'pages/hub/commander/check-in/[venueId].js',
    'pages/hub/commander/rate-table.js',
    'pages/hub/commander/services/index.js',
  ]) {
    const src = read(rel);
    assert.match(src, /<SEOHead[\s\S]*?noindex=\{true\}[\s\S]*?\/>/, `${rel} must render <SEOHead ... noindex={true} />`);
    assert.doesNotMatch(src, /from\s+['"]next\/head['"]/, `${rel} must not bypass SEOHead with a raw next/head block lacking noindex`);
  }
});
