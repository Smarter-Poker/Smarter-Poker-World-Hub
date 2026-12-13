import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

test('1. Public read-only poker API handlers emit bounded Cache-Control headers on 200 success', () => {
  const expectedHandlers = [
    ['pages/api/poker/checkins/activity.js', 'public, s-maxage=60, stale-while-revalidate=300'],
    ['pages/api/poker/venue-dedup.js', 'public, s-maxage=120, stale-while-revalidate=600'],
  ];

  for (const [rel, headerVal] of expectedHandlers) {
    const src = read(rel);
    assert.ok(
      src.includes(`res.setHeader('Cache-Control', '${headerVal}')`),
      `${rel} must set Cache-Control: ${headerVal} on 200 success`
    );
  }
});

test('2. vercel.json overrides /api/(.*) no-store for all 28 verified public read-only API routes', () => {
  const vercel = JSON.parse(read('vercel.json'));
  const headers = vercel.headers ?? [];

  const apiWildcardIdx = headers.findIndex((h) => h.source === '/api/(.*)');
  assert.ok(apiWildcardIdx >= 0, 'vercel.json must retain the /api/(.*) default no-store rule');

  const expectedApiRoutes = [
    '/api/news/calendar-ics',
    '/api/news/wire-rss',
    '/api/poker/activity',
    '/api/poker/calendar-feed',
    '/api/poker/checkins/activity',
    '/api/poker/checkins/batch-counts',
    '/api/poker/checkins/heatmap',
    '/api/poker/checkins/popular-hours',
    '/api/poker/checkins/trending',
    '/api/poker/events-calendar',
    '/api/poker/game-predictions',
    '/api/poker/game-trends',
    '/api/poker/live-tables',
    '/api/poker/peak-activity',
    '/api/poker/platform-counts',
    '/api/poker/results',
    '/api/poker/reviews',
    '/api/poker/scraper-health',
    '/api/poker/series',
    '/api/poker/series-calendar',
    '/api/poker/tour-schedule',
    '/api/poker/venue-dedup',
    '/api/poker/venue-schedules',
    '/api/poker/venue-tournament-calendar',
    '/api/trivia/championship',
    '/api/trivia/daily-ghost',
    '/api/trivia/nightly-calendar.ics',
    '/api/trivia/pvp/ratings',
  ];

  for (const route of expectedApiRoutes) {
    const clean = route.replace(/^\//, '');
    const routeExists = [
      `pages/${clean}.js`,
      `pages/${clean}.ts`,
      `pages/${clean}/index.js`,
      `pages/${clean}/index.ts`,
      `app/${clean}/route.js`,
      `app/${clean}/route.ts`,
    ].some((rel) => existsSync(join(ROOT, rel)));
    assert.ok(routeExists, `Route handler for ${route} must exist on disk`);

    const idx = headers.findIndex((h) => h.source === route);
    assert.ok(idx > apiWildcardIdx, `vercel.json must place ${route} AFTER /api/(.*)`);

    const entry = headers[idx];
    const cc = entry.headers.find((h) => h.key === 'Cache-Control')?.value || '';
    const pragma = entry.headers.find((h) => h.key === 'Pragma')?.value;
    const expires = entry.headers.find((h) => h.key === 'Expires')?.value;

    assert.match(cc, /^public,\s.*s-maxage=\d+/, `${route} Cache-Control must be public with s-maxage`);
    assert.equal(pragma, '', `${route} must clear Pragma header`);
    assert.equal(expires, '', `${route} must clear Expires header`);
  }

  for (const forbidden of ['/api/poker/engine', '/api/poker/venue-predictions-batch']) {
    const match = headers.find((h) => h.source === forbidden || h.source.startsWith(`${forbidden}/`));
    assert.equal(match, undefined, `vercel.json must NOT cache ${forbidden}`);
  }
});

test('3. vercel.json caches static public/ media directories and /ad-creatives/*', () => {
  const vercel = JSON.parse(read('vercel.json'));
  const headers = vercel.headers ?? [];

  const staticMediaDirs = [
    '/images/(.*)',
    '/assets/(.*)',
    '/icons/(.*)',
    '/brand/(.*)',
    '/audio/((?!announcements/).*)',
    '/sounds/(.*)',
    '/videos/(.*)',
    '/table-skins/(.*)',
    '/training-ui/(.*)',
    '/academy/((?!voice/).*)',
    '/rewards/(.*)',
    '/game/(.*)',
    '/start/(.*)',
  ];

  for (const source of staticMediaDirs) {
    const entry = headers.find((h) => h.source === source);
    assert.ok(entry, `vercel.json must define Cache-Control for ${source}`);
    const cc = entry.headers.find((h) => h.key === 'Cache-Control')?.value;
    assert.equal(
      cc,
      'public, max-age=2592000, stale-while-revalidate=604800',
      `${source} must use 30d max-age + 7d stale-while-revalidate`
    );
  }

  // The Academy voice manifests name the current recording of every page. They
  // are re-addressed whenever the voice is re-recorded, so a 30-day browser cache
  // kept returning learners on the old recordings for a month. They are a few KB
  // each, so a five-minute cache costs no meaningful egress.
  const voiceManifests = headers.find((h) => h.source === '/academy/voice/(.*)');
  assert.ok(voiceManifests, 'vercel.json must define Cache-Control for /academy/voice/(.*)');
  assert.equal(voiceManifests.headers.find((h) => h.key === 'Cache-Control')?.value,
    'public, max-age=300, stale-while-revalidate=86400');
  assert.ok(!headers.some((h) => h.source === '/academy/(.*)'), 'no 30-day rule may also match the voice manifests');

  const adCreatives = headers.find((h) => h.source === '/ad-creatives/(.*)');
  assert.ok(adCreatives, 'vercel.json must define Cache-Control for /ad-creatives/(.*)');
  assert.equal(
    adCreatives.headers.find((h) => h.key === 'Cache-Control')?.value,
    'public, max-age=2592000, s-maxage=31536000, stale-while-revalidate=604800'
  );
});

test('4. Remaining 9 Supabase Storage .upload() calls set cacheControl: 31536000', () => {
  const uploadFiles = [
    'src/components/sandbox/SandboxComponents.jsx',
    'src/components/social/GoLiveModal.jsx',
    'src/components/social/LiveStreamViewer.jsx',
    'src/components/social/MediaLibrary.js',
    'src/components/social/ScheduleLiveModal.jsx',
    'src/lib/horses/exportArtifactWorker.js',
    'src/components/bankroll/PlayerNotes.jsx',
    'src/components/club-arena/ClubArenaMessenger.jsx',
    'src/hooks/useMessengerService.js',
  ];

  for (const rel of uploadFiles) {
    const src = read(rel);
    assert.match(
      src,
      /\.upload\([^)]*cacheControl:\s*'31536000'[^)]*\)/s,
      `${rel} must pass cacheControl: '31536000' in its Supabase Storage .upload() call`
    );
    assert.doesNotMatch(
      src,
      /\.upload\([^)]*cacheControl:\s*'3600'[^)]*\)/s,
      `${rel} must not retain legacy 3600s cacheControl on .upload()`
    );
  }
});
