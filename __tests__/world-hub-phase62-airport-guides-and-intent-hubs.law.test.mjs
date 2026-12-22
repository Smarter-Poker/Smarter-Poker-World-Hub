/**
 * Phase 62 Hardening Law Test:
 * 1. Top-12 U.S. Airport Poker Travel Guides (/poker-rooms/near-airport & /poker-rooms/near-airport/[code])
 *    - 12 IATA codes (las, lax, dfw, aus, iah, mia, fll, tpa, phx, ord, dtw, phl), <= 44c unique titles, zero em/en dashes.
 *    - Every airport guide's commanderCitySlug resolves in cityMarkets.mjs and tournamentsHref starts with /daily-tournaments/.
 * 2. High-Intent Filter Hubs (/poker-rooms/24-hour & /poker-rooms/texas-time-rake-clubs) with Vary: Accept .md mirrors.
 * 3. Full discovery wiring across next.config.js, sitemapBuilders.mjs, pages/sitemap.js, llms.txt, ai/facts.js, and run-full-live-audit.mjs.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { AIRPORT_POKER_GUIDES, findAirportPokerGuide } from '../src/content/guides/airportPokerGuides.mjs';
import { findCommanderCityMarket } from '../src/content/commander/cityMarkets.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const EXPECTED_CODES = ['las', 'lax', 'dfw', 'aus', 'iah', 'mia', 'fll', 'tpa', 'phx', 'ord', 'dtw', 'phl'];

test('Phase 62: 12 airport poker guides have <= 44c unique titles, zero em/en dashes, and valid Club Commander city links', () => {
  assert.equal(AIRPORT_POKER_GUIDES.length, 12);
  const titles = new Set();
  for (const code of EXPECTED_CODES) {
    const g = findAirportPokerGuide(code);
    assert.ok(g, `Missing airport guide: ${code}`);
    assert.ok(g.title.length <= 44, `${code} title > 44c (${g.title.length})`);
    assert.ok(!titles.has(g.title), `Duplicate airport title: ${g.title}`);
    titles.add(g.title);
    assert.ok(findCommanderCityMarket(g.commanderCitySlug), `Invalid commanderCitySlug ${g.commanderCitySlug} on ${code}`);
    assert.ok(g.tournamentsHref.startsWith('/daily-tournaments/'), `Invalid tournamentsHref on ${code}`);
  }
  const raw = read('src/content/guides/airportPokerGuides.mjs');
  assert.ok(!raw.includes('\u2014') && !raw.includes('\u2013'), 'Zero em/en dashes allowed');
});

test('Phase 62: airport guides and 24-hour/Texas hubs are wired across rewrites, sitemaps, llms.txt, facts, and live audit', () => {
  const nextConfig = read('next.config.js');
  const sitemapBuilders = read('src/lib/seo/sitemapBuilders.mjs');
  const htmlSitemap = read('pages/sitemap.js');
  const llmsTxt = read('public/llms.txt');
  const aiFacts = read('pages/api/ai/facts.js');
  const liveAudit = read('scripts/seo/run-full-live-audit.mjs');

  for (const rw of [
    "'/poker-rooms/near-airport.md'",
    "'/poker-rooms/near-airport/:code.md'",
    "'/poker-rooms/24-hour.md'",
    "'/poker-rooms/texas-time-rake-clubs.md'",
  ]) {
    assert.ok(nextConfig.includes(rw), `next.config.js missing rewrite ${rw}`);
  }

  for (const code of EXPECTED_CODES) {
    assert.ok(sitemapBuilders.includes(`/poker-rooms/near-airport/${code}`), `sitemapBuilders missing ${code}`);
  }
  for (const route of ['/poker-rooms/near-airport', '/poker-rooms/24-hour', '/poker-rooms/texas-time-rake-clubs']) {
    assert.ok(sitemapBuilders.includes(route), `sitemapBuilders missing ${route}`);
    assert.ok(htmlSitemap.includes(route), `pages/sitemap.js missing ${route}`);
    assert.ok(llmsTxt.includes(`https://smarter.poker${route}`), `llms.txt missing ${route}`);
    assert.ok(aiFacts.includes(`https://smarter.poker${route}`), `ai/facts.js missing ${route}`);
    assert.ok(liveAudit.includes(route), `run-full-live-audit.mjs missing ${route}`);
  }
});
