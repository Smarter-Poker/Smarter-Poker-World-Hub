/**
 * World Hub Phase 99 Regression Law
 * Daily-Tournaments Edge Cache & Crawl Hygiene, NextStepSessionChain Funnel Telemetry
 * + Inline Quick-Signup, 8 Secondary Content Hub Session Chains, and 43-Check Live Gate
 * with JSON-LD Rich-Result Syntax Validation (0 New Next.js Routes).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  TOP_25_MONEY_PAGES,
  SESSION_CHAIN_REQUIRED_PATHS,
  TOOL_SHELL_SESSION_CHAIN_PROBES,
  SECONDARY_HUB_SESSION_CHAIN_PROBES,
  NOINDEX_QUERY_PROBES,
} from '../scripts/seo/audit-top-money-pages.mjs';

const ROOT = process.cwd();

test('Phase 99 Law 1: NextStepSessionChain wires funnel telemetry, inline Quick-Signup, 44px tap targets, and zero inline styles', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/seo/NextStepSessionChain.jsx'), 'utf8');
  assert.match(src, /trackSeoFunnelEvent\('session_chain_click'/);
  assert.match(src, /openQuickSignup\(/);
  assert.match(src, /min-height:\s*44px/);
  assert.equal((src.match(/style=\{\{/g) || []).length, 0, 'NextStepSessionChain must carry zero inline style objects');
});

test('Phase 99 Law 2: daily-tournaments and DailyTournamentFilterHubPage use setPublicSeoHtmlCache with req', () => {
  const idxSrc = fs.readFileSync(path.join(ROOT, 'pages/daily-tournaments/index.js'), 'utf8');
  assert.match(idxSrc, /setPublicSeoHtmlCache\s*\(\s*res\s*,\s*\{[^}]*\breq\b[^}]*\}\s*\)/);

  const hubSrc = fs.readFileSync(path.join(ROOT, 'src/components/seo/DailyTournamentFilterHubPage.jsx'), 'utf8');
  assert.match(hubSrc, /setPublicSeoHtmlCache\s*\(\s*res\s*,\s*\{[^}]*\breq\b[^}]*\}\s*\)/);
});

test('Phase 99 Law 3: all 8 secondary content and discovery hubs render NextStepSessionChain', () => {
  const hubs = [
    'pages/learn/index.js',
    'pages/research/index.js',
    'pages/compare/index.js',
    'pages/poker-series/2027/index.js',
    'pages/poker-series/2027/[slug].js',
    'pages/poker-rooms/by-game/[game].js',
    'pages/poker-rooms/corridors/[slug].js',
    'pages/hub/trivia/quiz/index.js',
  ];
  for (const rel of hubs) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(src, /<NextStepSessionChain\b/, `${rel} must render <NextStepSessionChain />`);
  }
});

test('Phase 99 Law 4: 43-check live audit gate enforces JSON-LD syntax, secondary hubs, and IndexNow priority paths', () => {
  assert.equal(TOP_25_MONEY_PAGES.length, 25);
  assert.equal(SESSION_CHAIN_REQUIRED_PATHS.size, 24);
  assert.equal(TOOL_SHELL_SESSION_CHAIN_PROBES.length, 5);
  assert.equal(SECONDARY_HUB_SESSION_CHAIN_PROBES.length, 5);
  assert.equal(NOINDEX_QUERY_PROBES.length, 8);

  const auditSrc = fs.readFileSync(path.join(ROOT, 'scripts/seo/audit-top-money-pages.mjs'), 'utf8');
  assert.match(auditSrc, /validateJsonLdBlocks/);
  assert.match(auditSrc, /!res\.redirected/);

  const indexNowSrc = fs.readFileSync(path.join(ROOT, 'scripts/seo/ping-indexnow.mjs'), 'utf8');
  assert.match(indexNowSrc, /'\/daily-tournaments\/tonight'/);
  assert.match(indexNowSrc, /'\/poker-series\/2027'/);
});
