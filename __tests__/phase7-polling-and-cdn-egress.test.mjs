/**
 * Phase 7 Stream 2: World Hub Background-Tab Polling Guards & Remaining Public CDN/Static Egress Overrides
 *
 * Verifies:
 *  1. All 11 previously unguarded client network pollers skip ticks when
 *     `typeof document !== 'undefined' && document.hidden` is true, and the
 *     5s/30s/60s pollers also register + clean up `visibilitychange` resume.
 *  2. `pages/api/poker/venue-predictions-batch.js` and `pages/api/og/tool.js`
 *     set explicit `Cache-Control` headers on 200 GET responses.
 *  3. `vercel.json` has zero duplicate header sources, places all new public
 *     GET API overrides after `/api/(.*)`, preserves `/api/seo/submit-indexing`
 *     and `?event=record` beacons as uncached, sets `/cards/(.*)`, `/data/(.*)`,
 *     and `/vendor/(.*)` static CDN headers, and never publicly caches any
 *     forbidden auth/commerce/club-arena route.
 *
 * Zero node_modules dependencies so CHECK 8 runs this suite without npm ci.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const POLLERS_WITH_VISIBILITY_RESUME = [
  'src/hooks/useTranscodeStatus.js',
  'src/components/club-arena/NotificationBell.js',
  'src/components/club-arena/BBJDisplay.js',
  'pages/hub/commander/waitlist/[venueId].js',
  'pages/hub/commander/venue/[id].js',
  'pages/hub/my-venues.js',
  'src/components/social/LiveActivityFeed.js',
  'src/components/horses/IntegrityPanel.jsx',
];

const LOW_FREQ_POLLERS = [
  'pages/hub/poker-near-me/lobby.js',
  'pages/hub/poker-near-me/[pnmTab].js',
  'src/components/poker-near-me/PokerNearMeLocationPage.jsx',
];

test('all 11 client pollers guard setInterval ticks against background tabs (document.hidden)', () => {
  for (const rel of [...POLLERS_WITH_VISIBILITY_RESUME, ...LOW_FREQ_POLLERS]) {
    const src = read(rel);
    assert.match(
      src,
      /setInterval\(\(\)\s*=>\s*\{\s*if\s*\(typeof document !== 'undefined' && document\.hidden\)\s*return;/,
      `${rel} must skip background-tab polling ticks via typeof document !== 'undefined' && document.hidden`
    );
  }

  // lobby.js has BOTH a 15m live-data poll and a 5m platform-counts poll — both must be guarded.
  const lobbySrc = read('pages/hub/poker-near-me/lobby.js');
  const guardedLobbyIntervals = lobbySrc.match(
    /setInterval\(\(\)\s*=>\s*\{\s*if\s*\(typeof document !== 'undefined' && document\.hidden\)\s*return;/g
  ) || [];
  assert.ok(
    guardedLobbyIntervals.length >= 2,
    `pages/hub/poker-near-me/lobby.js must guard both its 15m and 5m pollers (found ${guardedLobbyIntervals.length})`
  );
});

test('high/medium-frequency pollers register and remove visibilitychange foreground resume listeners', () => {
  for (const rel of POLLERS_WITH_VISIBILITY_RESUME) {
    const src = read(rel);
    assert.match(
      src,
      /document\.addEventListener\('visibilitychange',/,
      `${rel} must register a visibilitychange listener for foreground resume`
    );
    assert.match(
      src,
      /document\.removeEventListener\('visibilitychange',/,
      `${rel} must clean up its visibilitychange listener on unmount`
    );
  }
});

test('venue-predictions-batch.js and og/tool.js set explicit public Cache-Control headers on 200 GET', () => {
  const vpb = read('pages/api/poker/venue-predictions-batch.js');
  assert.match(
    vpb,
    /res\.setHeader\('Cache-Control',\s*'public, s-maxage=300, stale-while-revalidate=600'\)/,
    'venue-predictions-batch.js early 200 response must set explicit Cache-Control'
  );
  assert.match(
    vpb,
    /cacheControl:\s*anyChunkFailed\s*\?\s*'private, no-store'\s*:\s*'public, s-maxage=300, stale-while-revalidate=600'/,
    'venue-predictions-batch.js main 200 response must retain explicit Cache-Control'
  );

  const ogTool = read('pages/api/og/tool.js');
  assert.match(
    ogTool,
    /res\.setHeader\('Cache-Control',\s*'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400'\)/,
    'pages/api/og/tool.js must explicitly set Cache-Control on 200 GET'
  );
});

test('vercel.json public GET API and static media CDN overrides are valid, non-duplicated, and safe', () => {
  const vercel = JSON.parse(read('vercel.json'));
  const headers = vercel.headers || [];

  // Zero duplicate header sources
  const seen = new Set();
  const duplicates = [];
  for (const entry of headers) {
    if (seen.has(entry.source)) duplicates.push(entry.source);
    seen.add(entry.source);
  }
  assert.deepEqual(duplicates, [], `vercel.json has duplicate header source(s): ${duplicates.join(', ')}`);

  const blanketIdx = headers.findIndex((e) => e.source === '/api/(.*)');
  assert.ok(blanketIdx >= 0, 'vercel.json must retain /api/(.*) blanket no-store rule');

  const cacheOf = (entry) => (entry?.headers || []).find((h) => h.key === 'Cache-Control')?.value || '';
  const hasBlank = (entry, key) => (entry?.headers || []).some((h) => h.key === key && h.value === '');

  const requiredApiOverrides = [
    '/api/og/:path*',
    '/api/datasets/:path*',
    '/api/seo/badge',
    '/api/seo/indexnow',
    '/api/seo/oembed',
    '/api/seo/outreach-generator',
    '/api/seo/qr',
    '/api/seo/research-chart',
    '/api/seo/series-calendar',
    '/api/seo/referral-stats',
    '/api/training/nodelock-diff',
    '/api/training/preflop-multistack',
    '/api/training/pushfold-chart-library',
    '/api/training/rake-comparison',
    '/api/training/spot-of-the-day',
    '/api/training/texture-aggregate',
    '/api/trivia/quiz-feed.json',
    '/api/trivia/quiz-feed.xml',
    '/api/trivia/og-result-card',
    '/api/news/email-image',
    '/api/news/extract-article',
    '/api/calendar/freerolls.ics',
    '/api/feeds/research',
    '/api/search/suggest',
  ];

  for (const source of requiredApiOverrides) {
    const idx = headers.findIndex((e) => e.source === source);
    assert.ok(idx > blanketIdx, `${source} must exist and sit AFTER /api/(.*)`);
    assert.match(cacheOf(headers[idx]), /^public,/, `${source} must set a public Cache-Control header`);
    assert.ok(hasBlank(headers[idx], 'Pragma'), `${source} must clear Pragma`);
    assert.ok(hasBlank(headers[idx], 'Expires'), `${source} must clear Expires`);
  }

  // /api/og/:path* sits before /api/og/chart/:type so chart keeps its 7d override
  const ogWildcardIdx = headers.findIndex((e) => e.source === '/api/og/:path*');
  const ogChartIdx = headers.findIndex((e) => e.source === '/api/og/chart/:type');
  assert.ok(ogWildcardIdx < ogChartIdx, '/api/og/:path* must precede /api/og/chart/:type');

  // Authenticated POST /api/seo/submit-indexing must NOT be covered by a public wildcard
  assert.equal(
    headers.findIndex((e) => e.source === '/api/seo/:path*'),
    -1,
    '/api/seo/:path* wildcard must not exist because /api/seo/submit-indexing is a Bearer-authenticated POST route'
  );
  assert.equal(
    headers.findIndex((e) => e.source === '/api/seo/submit-indexing'),
    -1,
    '/api/seo/submit-indexing must stay under /api/(.*) no-store'
  );

  // /api/seo/referral-stats must not cache ?event=record beacons
  const referralStats = headers.find((e) => e.source === '/api/seo/referral-stats');
  assert.deepEqual(referralStats?.missing, [{ type: 'query', key: 'event' }]);

  // Static media CDN rules
  const expectedStatic = {
    '/cards/(.*)': 'public, max-age=2592000, stale-while-revalidate=604800',
    '/data/(.*)': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
    '/vendor/(.*)': 'public, max-age=2592000, stale-while-revalidate=604800',
  };
  for (const [source, expectedCache] of Object.entries(expectedStatic)) {
    const entry = headers.find((e) => e.source === source);
    assert.ok(entry, `${source} static CDN header entry must exist`);
    assert.equal(cacheOf(entry), expectedCache);
  }

  // Forbidden route safety invariant
  const forbidden = /order-ledger|checkout|cart|diamond|vip|club-arena|fulfillment|wishlist|user\//;
  for (const entry of headers) {
    if (!String(entry.source).startsWith('/api/')) continue;
    if (!cacheOf(entry).startsWith('public')) continue;
    assert.doesNotMatch(entry.source, forbidden, `${entry.source} must never be publicly cached`);
  }
});
