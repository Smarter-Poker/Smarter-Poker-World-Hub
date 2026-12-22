/**
 * Phase 59 Hardening Law Test:
 * 1. Interactive Club Commander Growth Engine Pages:
 *    - /club-commander/demo (Live Waitlist & Synced Clock Browser Sandbox)
 *    - /club-commander/templates (Printable Operator Templates & TD Checklists)
 *    - /club-commander/badges (Zero-Cookie Verified Room Badge Generator)
 *    - /club-commander/compare (Interactive Club Commander vs. Legacy Software Matrix)
 *    All 4 ship Vary: Accept .md mirrors, next.config.js .md rewrites, JSON-LD, dynamic OG,
 *    sitemapBuilders.mjs, pages/sitemap.js, pages/club-commander/index.js, llms.txt, and /api/ai/facts.
 * 2. Expanded 25 U.S. Metro B2B Markets & 13 State Markets (every city stateSlug resolves to a live state market).
 * 3. CommanderRoiCalculator includes 1-Page Executive Switch Proposal generator.
 * 4. Unified Post-Deploy Full Live Audit (scripts/seo/run-full-live-audit.mjs).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { COMMANDER_CITY_MARKETS } from '../src/content/commander/cityMarkets.mjs';
import { COMMANDER_STATE_MARKETS, findCommanderStateMarket } from '../src/content/commander/stateMarkets.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const PHASE59_PAGES = ['demo', 'templates', 'badges', 'compare'];

test('Phase 59: 25 city markets and 13 state markets have <= 44c unique titles and 100% valid stateSlug breadcrumbs', () => {
  assert.equal(COMMANDER_CITY_MARKETS.length, 25);
  assert.equal(COMMANDER_STATE_MARKETS.length, 13);

  const titles = new Set();
  for (const city of COMMANDER_CITY_MARKETS) {
    assert.ok(city.title.length <= 44, `${city.slug} title > 44c (${city.title.length})`);
    assert.ok(!titles.has(city.title), `Duplicate title: ${city.title}`);
    titles.add(city.title);
    assert.ok(
      findCommanderStateMarket(city.stateSlug),
      `City ${city.slug} references stateSlug "${city.stateSlug}" missing from stateMarkets.mjs`
    );
  }
});

test('Phase 59: demo, templates, badges, and compare pages ship .md mirrors, rewrites, sitemaps, llms.txt, and ai/facts', () => {
  const nextConfig = read('next.config.js');
  const sitemapBuilders = read('src/lib/seo/sitemapBuilders.mjs');
  const htmlSitemap = read('pages/sitemap.js');
  const hubIndex = read('pages/club-commander/index.js');
  const llmsTxt = read('public/llms.txt');
  const aiFacts = read('pages/api/ai/facts.js');

  for (const slug of PHASE59_PAGES) {
    const src = read(`pages/club-commander/${slug}.js`);
    assert.ok(src.includes('text/markdown'), `${slug}.js missing text/markdown mirror`);
    assert.ok(src.includes('Vary'), `${slug}.js missing Vary: Accept`);
    assert.ok(src.includes('/api/og/club-commander'), `${slug}.js missing dynamic OG`);
    assert.ok(
      nextConfig.includes(`'/club-commander/${slug}.md'`) || nextConfig.includes("'/club-commander/:slug.md'"),
      `next.config.js missing ${slug}.md rewrite`
    );
    assert.ok(sitemapBuilders.includes(`/club-commander/${slug}`), `sitemapBuilders.mjs missing /club-commander/${slug}`);
    assert.ok(htmlSitemap.includes(`/club-commander/${slug}`), `pages/sitemap.js missing /club-commander/${slug}`);
    assert.ok(hubIndex.includes(`/club-commander/${slug}`), `pages/club-commander/index.js missing /club-commander/${slug}`);
    assert.ok(llmsTxt.includes(`https://smarter.poker/club-commander/${slug}`), `llms.txt missing ${slug}`);
    assert.ok(aiFacts.includes(`https://smarter.poker/club-commander/${slug}`), `ai/facts.js missing ${slug}`);
  }
});

test('Phase 59: CommanderRoiCalculator includes 1-Page Executive Switch Proposal and run-full-live-audit.mjs exists', () => {
  const roiSrc = read('src/components/commander/CommanderRoiCalculator.jsx');
  assert.ok(roiSrc.includes('Copy 1-Page Executive Proposal'), 'Missing 1-Page Executive Proposal button');

  const auditSrc = read('scripts/seo/run-full-live-audit.mjs');
  assert.ok(auditSrc.includes('verify-sitemap-zero-redirects.mjs'), 'Audit must run zero-redirect sitemap canary');
  assert.ok(auditSrc.includes('get_club_commander_info'), 'Audit must verify MCP tool #74');
  assert.ok(auditSrc.includes('/api/ai/facts'), 'Audit must verify /api/ai/facts');
});
