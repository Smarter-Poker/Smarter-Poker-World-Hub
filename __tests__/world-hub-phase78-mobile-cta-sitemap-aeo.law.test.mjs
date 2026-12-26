import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('Phase 78 Law 1: SmarterMobileStickyCta enforces mobile-only viewport, scroll gate, 7-day dismiss cooldown, quick-signup suppression, and telemetry', () => {
  const src = readRepoFile('src/components/seo/SmarterMobileStickyCta.jsx');
  assert.ok(src.includes('window.innerWidth < 768'));
  assert.ok(src.includes('SCROLL_THRESHOLD_PX'));
  assert.ok(src.includes('7 * 24 * 60 * 60 * 1000'));
  assert.ok(src.includes('sp:quick-signup-state'));
  assert.ok(src.includes('sp:open-quick-signup'));
  assert.ok(src.includes('trackSeoFunnelEvent'));
  assert.ok(!src.includes('\u2014') && !src.includes('\u2013'));
});

test('Phase 78 Law 2: Top 4 mobile organic landers mount SmarterMobileStickyCta', () => {
  for (const rel of [
    'pages/daily-tournaments/index.js',
    'pages/poker-rooms/index.js',
    'pages/tools/poker-odds-calculator.js',
    'pages/club-commander/index.js',
  ]) {
    const src = readRepoFile(rel);
    assert.ok(src.includes('SmarterMobileStickyCta'), `${rel} must mount SmarterMobileStickyCta`);
  }
});

test('Phase 78 Law 3: Remaining tournament filter hubs, series detail, calculators, hand rankings & preflop ranges carry full AEO + CRO coverage', () => {
  for (const [rel, tokens] of [
    ['src/components/seo/DailyTournamentFilterHubPage.jsx', ['AiQuickAnswerBox', 'SmarterExitIntentOffer', 'redirectPath={`/daily-tournaments/${cfg.slug}`}']],
    ['pages/poker-series/2027/[slug].js', ['AiQuickAnswerBox', 'SmarterExitIntentOffer']],
    ['pages/tools/pot-odds-calculator.js', ['AiQuickAnswerBox', 'SmarterExitIntentOffer']],
    ['pages/tools/bankroll-calculator.js', ['AiQuickAnswerBox', 'SmarterExitIntentOffer']],
    ['pages/learn/poker-hand-rankings.js', ['AiQuickAnswerBox', 'SmarterExitIntentOffer']],
    ['pages/tools/preflop-ranges.js', ['AiQuickAnswerBox', 'SmarterExitIntentOffer']],
  ]) {
    const src = readRepoFile(rel);
    for (const token of tokens) {
      assert.ok(src.includes(token), `${rel} missing ${token}`);
    }
  }
});

test('Phase 78 Law 4: audit-sitemap-freshness.mjs --dry-run passes and weekly-seo-health-digest.mjs runs 7/7 checks', () => {
  const freshOut = execFileSync(
    process.execPath,
    [path.join(ROOT, 'scripts/seo/audit-sitemap-freshness.mjs'), '--dry-run'],
    { cwd: ROOT, encoding: 'utf8' }
  );
  assert.ok(freshOut.includes('sitemap_index.xml'));

  const digestOut = execFileSync(
    process.execPath,
    [path.join(ROOT, 'scripts/seo/weekly-seo-health-digest.mjs'), '--dry-run'],
    { cwd: ROOT, encoding: 'utf8' }
  );
  assert.ok(digestOut.includes('Digest Result: 7/7 checks passed.'));
});
