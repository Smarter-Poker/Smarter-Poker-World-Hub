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

test('Phase 78 Law 1: Global SmarterMobileStickyCta covers all core organic & Club Commander prefixes through unified guestOffers coordinator', () => {
  const src = readRepoFile('src/components/seo/SmarterMobileStickyCta.jsx');
  for (const token of [
    '/daily-tournaments',
    '/poker-rooms',
    '/tools',
    '/club-commander',
    '/compare',
    '/freerolls',
    '/daily-spot',
    'dismissGuestOffers',
    'role="region"',
  ]) {
    assert.ok(src.includes(token), `SmarterMobileStickyCta.jsx missing "${token}"`);
  }
});

test('Phase 78 Law 2: Remaining tournament filter hubs, series detail, calculators, hand rankings & preflop ranges carry full AEO + CRO coverage', () => {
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

test('Phase 78 Law 3: audit-sitemap-freshness.mjs --dry-run passes and weekly-seo-health-digest.mjs runs 7/7 checks', () => {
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
