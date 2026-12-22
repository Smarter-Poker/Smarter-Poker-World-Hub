/**
 * Phase 61 Forensic Root-Cause Hardening Law Test:
 * 1. Prevents 404 outbound tournament links on /club-commander/cities/[city] by requiring
 *    getCityTournamentsHref() and verified state-hub fallbacks for metros without city-level
 *    daily tournament hubs (phoenix, san-diego, bay-area, orlando, chicago, oklahoma-city).
 * 2. Prevents MCP tool count drift by asserting /api/ai/facts, /api/ai/freshness-ledger,
 *    public/.well-known/ai-facts.json, and public/llms.txt always match MCP_TOOLS.length.
 * 3. Ensures scripts/seo/run-full-live-audit.mjs verifies outbound city links, international
 *    city markets, and live MCP tool count parity.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  COMMANDER_CITY_MARKETS,
  findCommanderCityMarket,
  getCityTournamentsHref,
} from '../src/content/commander/cityMarkets.mjs';
import { MCP_TOOLS } from '../src/lib/mcp/mcpServer.mjs';
import { MCP_TOOLS_COUNT } from '../src/lib/mcp/mcpToolCount.mjs';
import { buildCanonicalFacts } from '../pages/api/ai/facts.js';
import { buildFreshnessLedger } from '../pages/api/ai/freshness-ledger.js';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 61: all 6 state-rollup metros use verified state daily-tournament hubs (zero 404 links)', () => {
  const expectedStateHubs = {
    phoenix: '/daily-tournaments/arizona',
    'san-diego': '/daily-tournaments/california',
    'bay-area': '/daily-tournaments/california',
    orlando: '/daily-tournaments/florida',
    chicago: '/daily-tournaments/illinois',
    'oklahoma-city': '/daily-tournaments/oklahoma',
  };
  for (const [slug, expected] of Object.entries(expectedStateHubs)) {
    const market = findCommanderCityMarket(slug);
    assert.ok(market, `Missing city market ${slug}`);
    assert.equal(getCityTournamentsHref(market), expected);
  }
  for (const m of COMMANDER_CITY_MARKETS) {
    assert.ok(getCityTournamentsHref(m).startsWith('/daily-tournaments/'));
  }
  const pageSrc = read('pages/club-commander/cities/[city].js');
  assert.ok(pageSrc.includes('getCityTournamentsHref(market)'), '[city].js must use getCityTournamentsHref(market)');
  assert.ok(
    !pageSrc.includes('/daily-tournaments/${market.stateSlug}/${market.slug}'),
    '[city].js must never blindly interpolate /daily-tournaments/${stateSlug}/${slug}'
  );
});

test('Phase 61: MCP tool count is dynamically synchronized across facts, freshness-ledger, ai-facts.json, and llms.txt', () => {
  const expected = MCP_TOOLS.length;
  assert.equal(MCP_TOOLS_COUNT, expected, 'mcpToolCount.mjs must match MCP_TOOLS.length');
  assert.ok(!read('pages/api/ai/facts.js').includes('mcpServer.mjs'), 'facts.js must not import server-only mcpServer.mjs (breaks webpack client bundle)');
  assert.equal(buildCanonicalFacts().mcpToolsCount, expected);
  assert.equal(buildFreshnessLedger().counts.mcpToolsCount, expected);

  const wellKnown = JSON.parse(read('public/.well-known/ai-facts.json'));
  assert.equal((wellKnown.entity || wellKnown).mcpToolsCount, expected);

  const llmsTxt = read('public/llms.txt');
  assert.ok(!llmsTxt.includes('70 zero-auth tools'), 'public/llms.txt must not contain stale "70 zero-auth tools"');
  assert.ok(llmsTxt.includes(`${expected} zero-auth tools`), `public/llms.txt must declare "${expected} zero-auth tools"`);
});

test('Phase 61: run-full-live-audit.mjs enforces city outbound links, internationalCityMarkets, and MCP count parity', () => {
  const src = read('scripts/seo/run-full-live-audit.mjs');
  assert.ok(src.includes('getCityTournamentsHref'), 'Audit must verify city outbound tournament links');
  assert.ok(src.includes('internationalCityMarkets'), 'Audit must verify internationalCityMarkets');
  assert.ok(src.includes('facts.mcpToolsCount !== actualMcpCount'), 'Audit must verify live MCP count parity');
});
