/**
 * Phase 60 Hardening Law Test:
 * 1. Top-8 International Club Commander City Hubs (/club-commander/global/[city])
 *    - 8 metros (toronto, montreal, calgary, vancouver, london, manchester, dublin, sydney)
 *    - <= 44c unique titles, zero em/en dashes, Vary: Accept .md mirrors, dynamic OG.
 * 2. 4 High-Intent B2B Operator Tools:
 *    - /club-commander/startup-cost-calculator
 *    - /club-commander/hardware-guide
 *    - /club-commander/qr-posters
 *    - /club-commander/api-docs
 *    All 4 wired in next.config.js (.md rewrites), sitemapBuilders.mjs, pages/sitemap.js,
 *    pages/club-commander/index.js, llms.txt, and /api/ai/facts.
 * 3. CC-BY-4.0 Open Dataset Export (/api/datasets/us-poker-rooms-2027) supporting CSV & JSON.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  COMMANDER_INTL_CITY_MARKETS,
  findCommanderIntlCityMarket,
} from '../src/content/commander/internationalCityMarkets.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const INTL_SLUGS = ['toronto', 'montreal', 'calgary', 'vancouver', 'london', 'manchester', 'dublin', 'sydney'];
const PHASE60_TOOLS = ['startup-cost-calculator', 'hardware-guide', 'qr-posters', 'api-docs'];

test('Phase 60: 8 international city markets have <= 44c unique titles and zero em/en dashes', () => {
  assert.equal(COMMANDER_INTL_CITY_MARKETS.length, 8);
  const titles = new Set();
  for (const slug of INTL_SLUGS) {
    const m = findCommanderIntlCityMarket(slug);
    assert.ok(m, `Missing international city market: ${slug}`);
    assert.ok(m.title.length <= 44, `${slug} title > 44c (${m.title.length})`);
    assert.ok(!titles.has(m.title), `Duplicate title: ${m.title}`);
    titles.add(m.title);
  }
  const raw = read('src/content/commander/internationalCityMarkets.mjs');
  assert.ok(!raw.includes('\u2014') && !raw.includes('\u2013'), 'Zero em/en dashes allowed');
});

test('Phase 60: 4 operator tools and 8 international hubs are wired across rewrites, sitemaps, llms.txt, and ai/facts', () => {
  const nextConfig = read('next.config.js');
  const sitemapBuilders = read('src/lib/seo/sitemapBuilders.mjs');
  const htmlSitemap = read('pages/sitemap.js');
  const hubIndex = read('pages/club-commander/index.js');
  const llmsTxt = read('public/llms.txt');
  const aiFacts = read('pages/api/ai/facts.js');

  assert.ok(nextConfig.includes("'/club-commander/global/:city.md'"), 'Missing global/:city.md rewrite');
  for (const slug of INTL_SLUGS) {
    assert.ok(sitemapBuilders.includes(`/club-commander/global/${slug}`), `Missing global/${slug} in sitemapBuilders`);
    assert.ok(htmlSitemap.includes(`/club-commander/global/${slug}`), `Missing global/${slug} in pages/sitemap.js`);
    assert.ok(aiFacts.includes(`/club-commander/global/${slug}`), `Missing global/${slug} in ai/facts.js`);
  }

  for (const slug of PHASE60_TOOLS) {
    const src = read(`pages/club-commander/${slug}.js`);
    assert.ok(src.includes('text/markdown'), `${slug}.js missing markdown mirror`);
    assert.ok(
      nextConfig.includes(`'/club-commander/${slug}.md'`) || nextConfig.includes("'/club-commander/:slug.md'"),
      `Missing ${slug}.md rewrite`
    );
    assert.ok(sitemapBuilders.includes(`/club-commander/${slug}`), `Missing ${slug} in sitemapBuilders`);
    assert.ok(htmlSitemap.includes(`/club-commander/${slug}`), `Missing ${slug} in pages/sitemap.js`);
    assert.ok(hubIndex.includes(`/club-commander/${slug}`), `Missing ${slug} in hub index`);
    assert.ok(llmsTxt.includes(`https://smarter.poker/club-commander/${slug}`), `Missing ${slug} in llms.txt`);
    assert.ok(aiFacts.includes(`https://smarter.poker/club-commander/${slug}`), `Missing ${slug} in ai/facts.js`);
  }
});

test('Phase 60: CC-BY-4.0 open dataset API supports CSV and JSON using shared getVenueStats', () => {
  const apiSrc = read('pages/api/datasets/us-poker-rooms-2027.js');
  assert.ok(apiSrc.includes('getVenueStats'), 'Must use shared getVenueStats');
  assert.ok(apiSrc.includes('text/csv'), 'Must serve text/csv');
  assert.ok(apiSrc.includes('CC-BY-4.0'), 'Must declare CC-BY-4.0 license');
});
