/**
 * Phase 58 Hardening Law Test:
 * 1. Top-10 U.S. Club Commander City/Metro B2B Pages (/club-commander/cities/[city])
 *    - 10 distinct metro markets with <= 44c unique titles and zero em/en dashes.
 *    - Dynamic SSR page with Vary: Accept .md mirror, JSON-LD, dynamic OG, and ROI calculator.
 *    - Wired in next.config.js (.md rewrite), sitemapBuilders.mjs, pages/sitemap.js,
 *      pages/club-commander/index.js, public/llms.txt, and pages/api/ai/facts.js.
 * 2. Post-Deploy Live Sitemap Zero-Redirect Canary (scripts/seo/verify-sitemap-zero-redirects.mjs)
 *    - Exists, uses redirect: 'manual', checks sitemap_index.xml, child sitemaps, and Club Commander routes.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { COMMANDER_CITY_MARKETS, findCommanderCityMarket } from '../src/content/commander/cityMarkets.mjs';

const ROOT = process.cwd();

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

const EXPECTED_CITY_SLUGS = [
  'las-vegas',
  'austin',
  'houston',
  'los-angeles',
  'miami',
  'tampa',
  'dallas',
  'san-antonio',
  'detroit',
  'atlantic-city',
];

test('Phase 58: 10 Club Commander city markets have <= 44c unique titles and zero em/en dashes', () => {
  assert.equal(COMMANDER_CITY_MARKETS.length, 10);
  const seenTitles = new Set();
  const seenSlugs = new Set();

  for (const slug of EXPECTED_CITY_SLUGS) {
    const market = findCommanderCityMarket(slug);
    assert.ok(market, `Missing Club Commander city market: ${slug}`);
    assert.ok(!seenSlugs.has(market.slug), `Duplicate slug: ${market.slug}`);
    seenSlugs.add(market.slug);

    assert.ok(
      market.title.length <= 44,
      `City market ${slug} title exceeds 44c (${market.title.length}): ${market.title}`
    );
    assert.ok(!seenTitles.has(market.title), `Duplicate city market title: ${market.title}`);
    seenTitles.add(market.title);

    assert.ok(Array.isArray(market.highlights) && market.highlights.length >= 4);
  }

  const raw = read('src/content/commander/cityMarkets.mjs');
  assert.ok(!raw.includes('\u2014') && !raw.includes('\u2013'), 'cityMarkets.mjs must contain zero em/en dashes');
});

test('Phase 58: /club-commander/cities/[city] supports Vary: Accept .md mirror, JSON-LD, and dynamic OG', () => {
  const pageSrc = read('pages/club-commander/cities/[city].js');
  assert.ok(pageSrc.includes('Vary'), 'Missing Vary: Accept header');
  assert.ok(pageSrc.includes('text/markdown'), 'Missing text/markdown mirror');
  assert.ok(pageSrc.includes('SoftwareApplication'), 'Missing SoftwareApplication JSON-LD');
  assert.ok(pageSrc.includes('BreadcrumbList'), 'Missing BreadcrumbList JSON-LD');
  assert.ok(pageSrc.includes('/api/og/club-commander'), 'Missing dynamic Club Commander OG image');
  assert.ok(pageSrc.includes('CommanderRoiCalculator'), 'Missing CommanderRoiCalculator');
  assert.ok(pageSrc.includes('SmarterScheduleEmbedBox'), 'Missing SmarterScheduleEmbedBox');
});

test('Phase 58: all 10 city routes are wired in next.config.js, sitemaps, hub, llms.txt, and ai/facts', () => {
  const nextConfig = read('next.config.js');
  assert.ok(
    nextConfig.includes("source: '/club-commander/cities/:city.md'") &&
      nextConfig.includes("destination: '/club-commander/cities/:city?format=md'"),
    'Missing /club-commander/cities/:city.md rewrite in next.config.js'
  );

  const sitemapBuilders = read('src/lib/seo/sitemapBuilders.mjs');
  const htmlSitemap = read('pages/sitemap.js');
  const commanderHub = read('pages/club-commander/index.js');
  const aiFacts = read('pages/api/ai/facts.js');
  const llmsTxt = read('public/llms.txt');

  for (const slug of EXPECTED_CITY_SLUGS) {
    const route = `/club-commander/cities/${slug}`;
    assert.ok(sitemapBuilders.includes(route), `Missing ${route} in sitemapBuilders.mjs`);
    assert.ok(htmlSitemap.includes(route), `Missing ${route} in pages/sitemap.js`);
    assert.ok(commanderHub.includes(slug), `Missing ${slug} link in pages/club-commander/index.js`);
    assert.ok(aiFacts.includes(route), `Missing ${route} in pages/api/ai/facts.js`);
  }

  assert.ok(llmsTxt.includes('https://smarter.poker/club-commander/cities/las-vegas'), 'Missing city markets in llms.txt');
});

test('Phase 58: live sitemap zero-redirect canary script enforces redirect: manual across sitemaps and hubs', () => {
  const canarySrc = read('scripts/seo/verify-sitemap-zero-redirects.mjs');
  assert.ok(canarySrc.includes("redirect: 'manual'"), 'Canary must use redirect: manual');
  assert.ok(canarySrc.includes('/sitemap_index.xml'), 'Canary must verify /sitemap_index.xml');
  assert.ok(canarySrc.includes('/club-commander/cities/las-vegas'), 'Canary must verify Club Commander city routes');
  assert.ok(canarySrc.includes('/daily-tournaments/tonight'), 'Canary must verify daily tournament hubs');
});
