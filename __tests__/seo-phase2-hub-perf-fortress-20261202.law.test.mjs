/**
 * Permanent CI Fortress Law - Phase 2 Hub Performance, Dynamic OG, Edge Caching,
 * Final ?format=md Parity, and On-Demand IndexNow CLI (2026-12-02)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runPhase2LiveSeoCanary } from '../scripts/seo/verify-live-seo-surface.mjs';
import { collectIndexNowUrls, DEFAULT_PRIORITY_PATHS } from '../scripts/seo/ping-indexnow.mjs';
import { getStartingHand } from '../src/content/learn/hands.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('1. /hub/events-calendar wires Edge CDN caching on healthy responses and compacts null event keys', () => {
  const src = read('pages/hub/events-calendar.js');
  assert.match(src, /'Cache-Control',\s*'public, max-age=0, s-maxage=300, stale-while-revalidate=1800'/);
  assert.match(src, /const compactEvents = Array\.isArray\(data\.events\)/);
});

test('2. /hub/poker-tours trims internal scraper columns and ops notes from SSR props and tours/series emit dynamic OG cards', () => {
  const tours = read('pages/hub/poker-tours.js');
  assert.match(tours, /function sanitizeTourForSsr\(/);
  assert.match(tours, /function sanitizeTourStopForSsr\(/);
  assert.match(tours, /scrape_method:/);
  assert.match(tours, /notes:/);
  assert.match(tours, /schedule_source:/);
  assert.match(tours, /property="og:image" content="https:\/\/smarter\.poker\/api\/og\/tool-card\?tool=series/);

  const series = read('pages/hub/poker-series.js');
  assert.match(series, /property="og:image" content="https:\/\/smarter\.poker\/api\/og\/tool-card\?tool=series/);
});

test('3. /search caps unfiltered SSR category grids to top 8 cards with an explicit Show All expansion button', () => {
  const src = read('pages/search.js');
  assert.match(src, /const \[expandedGroups, setExpandedGroups\] = useState\(\{\}\)/);
  assert.match(src, /group\.items\.slice\(0, 8\)/);
  assert.match(src, /Show All \{group\.items\.length\} \{group\.category\}/);
});

test('4. SEOHead.js maps the remaining 7 Hub/search/tour verticals into PUBLIC_DYNAMIC_OG_VERTICALS', () => {
  const src = read('src/components/seo/SEOHead.js');
  for (const prefix of [
    '/search',
    '/hub/daily-tournaments',
    '/hub/events-calendar',
    '/hub/tours',
    '/hub/video-library',
    '/hub/news',
    '/hub/preflop-charts',
  ]) {
    assert.ok(src.includes(`prefix: '${prefix}'`), `SEOHead must register dynamic OG for ${prefix}`);
  }
  assert.match(src, /props\.ogImage \|\| productOgImage\(pathname\)/);
});

test('5. Feeds, oEmbed, video watch Vary: Accept, and static discovery Cache-Control headers are hardened', () => {
  for (const rel of ['pages/feed.xml.js', 'pages/api/feeds/research.js', 'pages/api/seo/oembed.js']) {
    const src = read(rel);
    assert.match(src, /public, max-age=300, s-maxage=3600, stale-while-revalidate=86400/, `${rel} must set max-age=300`);
  }
  assert.match(read('pages/feed.xml.js'), /cacheControl:\s*'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400'/);
  const watchSrc = read('pages/hub/video-library/watch/[videoId]/[[...slug]].js');
  assert.match(watchSrc, /res\.setHeader\('Vary', 'Accept'\);\s*res\.setHeader\('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=3600'\);\s*const indexable/);

  const cfg = read('next.config.js');
  assert.match(cfg, /source:\s*'\/:file\(manifest\.json\|opensearch\.xml\|llms\.txt\|llms-full\.txt\)'/);
  assert.match(cfg, /public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400/);
});

test('6. Final ?format=md rewrites cover /compare/*, /learn/hands/*, and /press, and hand aliases resolve cleanly', () => {
  const cfg = read('next.config.js');
  for (const dest of [
    '/api/compare-markdown?slug=:slug',
    '/api/learn-markdown?hand=:hand',
    '/api/hub-tool-markdown?path=/press',
  ]) {
    assert.ok(cfg.includes(dest), `next.config.js must include destination ${dest}`);
  }
  const pocketAces = getStartingHand('pocket-aces');
  assert.ok(pocketAces && pocketAces.slug === 'pocket-aces');
});

test('7. On-demand IndexNow push CLI collects priority + sitemap URLs with verified 32-hex key', async () => {
  assert.ok(DEFAULT_PRIORITY_PATHS.length >= 20);
  const mockFetch = async () => ({
    ok: true,
    text: async () => '<urlset><url><loc>https://smarter.poker/tools/pot-odds-calculator</loc></url><url><loc>https://smarter.poker/rules/texas-holdem</loc></url></urlset>',
  });
  const payload = await collectIndexNowUrls({ includeSitemaps: true, fetchImpl: mockFetch });
  assert.equal(payload.host, 'smarter.poker');
  assert.match(payload.key, /^[a-f0-9]{32}$/);
  assert.equal(payload.keyLocation, `https://smarter.poker/${payload.key}.txt`);
  assert.ok(payload.urlList.includes('https://smarter.poker/rules/texas-holdem'));
});

test('8. Phase 2 live SEO canary validates all 5 Phase 2 invariants cleanly', async () => {
  const mockHeaders = (map) => ({
    get(k) {
      return map[String(k).toLowerCase()] ?? null;
    },
  });
  const mockFetch = async (url) => {
    const u = new URL(url);
    if (u.searchParams.get('format') === 'md') {
      return { status: 200, headers: mockHeaders({ 'content-type': 'text/markdown; charset=utf-8' }), text: async () => '# MD' };
    }
    if (['/manifest.json', '/opensearch.xml', '/llms.txt', '/llms-full.txt'].includes(u.pathname)) {
      return { status: 200, headers: mockHeaders({ 'cache-control': 'public, max-age=3600, s-maxage=86400' }), text: async () => '{}' };
    }
    return {
      status: 200,
      headers: mockHeaders({ 'cache-control': 'public, max-age=0, s-maxage=300' }),
      text: async () =>
        '<html><head><meta property="og:image" content="https://smarter.poker/api/og/tool-card?tool=series&title=Test"></head><body><button>Show All 52 Calculators</button><script id="__NEXT_DATA__" type="application/json">{"props":{}}</script></body></html>',
    };
  };
  const report = await runPhase2LiveSeoCanary({ fetchImpl: mockFetch });
  assert.equal(report.ok, true, JSON.stringify(report.results));
  assert.equal(report.passed, 5);
});

test('IndexNow and visibility CLI links point to serving drill briefings', async () => {
  const { isFixedFlopGame } = await import('../src/lib/training/pioV31GameIds.mjs');
  const { reviewedGameId } = await import('../src/lib/training/trainingReviewCoverage.mjs');
  const { TRAINING_LIBRARY } = await import('../src/data/TRAINING_LIBRARY.js');
  for (const file of ['scripts/seo/ping-indexnow.mjs', 'scripts/seo/visibility-audit.mjs']) {
    const links = read(file).match(/\/hub\/training\/drills\/[a-z0-9-]+/g) || [];
    assert.ok(links.length, file);
    for (const url of links) {
      const id = url.split('/').pop();
      assert.ok(TRAINING_LIBRARY.some(g => g.id === id) && reviewedGameId(id) && isFixedFlopGame(id), file + ' advertises ' + url);
    }
  }
});
