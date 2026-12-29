/**
 * World Hub Phase 97 Regression Law
 * 100% Non-Homepage Top-25 Money Page Session Chaining (24/24) &
 * Expanded SSR Crawl-Budget Protection (0 New Next.js Routes).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  TOP_25_MONEY_PAGES,
  SESSION_CHAIN_REQUIRED_PATHS,
  NOINDEX_QUERY_PROBES,
} from '../scripts/seo/audit-top-money-pages.mjs';

const ROOT = process.cwd();

test('Phase 97 Law 1: all 9 remaining Top-25 money page templates render NextStepSessionChain', () => {
  const files = [
    'pages/daily-tournaments/index.js',
    'src/components/seo/DailyTournamentFilterHubPage.jsx',
    'pages/poker-rooms/index.js',
    'pages/poker-rooms/states/[state].js',
    'pages/freerolls.js',
    'pages/daily-spot.js',
    'pages/club-commander/index.js',
    'pages/club-commander/demo.js',
    'src/components/seo/AiFanOutGuidePage.jsx',
    'pages/hub/home-games/in/index.js',
  ];
  for (const rel of files) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(src, /<NextStepSessionChain\b/, `${rel} must render <NextStepSessionChain />`);
  }
});

test('Phase 97 Law 2: poker-rooms, freerolls, daily-spot, and club-commander/demo pass req to setPublicSeoHtmlCache', () => {
  const checks = [
    ['pages/poker-rooms/index.js', /setPublicSeoHtmlCache\s*\(\s*context\.res\s*,\s*\{\s*req:\s*context\.req\s*\}\s*\)/],
    ['pages/freerolls.js', /setPublicSeoHtmlCache\s*\(\s*res\s*,\s*\{\s*req\s*\}\s*\)/],
    ['pages/daily-spot.js', /setPublicSeoHtmlCache\s*\(\s*res\s*,\s*\{[^}]*\breq\b[^}]*\}\s*\)/],
    ['pages/club-commander/demo.js', /setPublicSeoHtmlCache\s*\(\s*res\s*,\s*\{\s*req\s*\}\s*\)/],
  ];
  for (const [rel, pattern] of checks) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(src, pattern, `${rel} must pass req to setPublicSeoHtmlCache for crawl-budget hygiene`);
  }
});

test('Phase 97 Law 3: Top-25 live audit gate enforces all 24 non-homepage session-chain pages and 5 noindex probes', () => {
  assert.equal(TOP_25_MONEY_PAGES.length, 25);
  assert.equal(SESSION_CHAIN_REQUIRED_PATHS.size, 24);
  assert.equal(NOINDEX_QUERY_PROBES.length, 5);
});
