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

test('Phase 77 Law 1: audit-live-schema-and-ttfb.mjs --dry-run passes and weekly-seo-health-digest.mjs runs 6/6 checks', () => {
  const canaryOut = execFileSync(
    process.execPath,
    [path.join(ROOT, 'scripts/seo/audit-live-schema-and-ttfb.mjs'), '--dry-run'],
    { cwd: ROOT, encoding: 'utf8' }
  );
  const canaryMatch = canaryOut.match(/(\d+) priority URLs configured/);
  assert.ok(canaryMatch && Number(canaryMatch[1]) >= 15, `Expected >= 15 priority URLs configured, got: ${canaryOut}`);

  const digestOut = execFileSync(
    process.execPath,
    [path.join(ROOT, 'scripts/seo/weekly-seo-health-digest.mjs'), '--dry-run'],
    { cwd: ROOT, encoding: 'utf8' }
  );
  const digestMatch = digestOut.match(/Digest Result: (\d+)\/(\d+) checks passed\./);
  assert.ok(digestMatch && Number(digestMatch[1]) === Number(digestMatch[2]) && Number(digestMatch[1]) >= 6);
});

test('Phase 77 Law 2: CommanderRoiCalculator has execCommand copy fallback, timer cleanup, telemetry, and Print GM Proposal button', () => {
  const src = readRepoFile('src/components/commander/CommanderRoiCalculator.jsx');
  assert.ok(src.includes("document.execCommand('copy')"));
  assert.ok(src.includes('clearTimeout(copyTimerRef.current)'));
  assert.ok(src.includes('trackSeoFunnelEvent'));
  assert.ok(src.includes('commander-roi-print-proposal-btn'));
  assert.ok(src.includes('window.print()'));
});

test('Phase 77 Law 3: SmarterPokerLeakQuiz passes score & grade params and daily-spot.js renders allowlisted dynamic OG card', () => {
  const quiz = readRepoFile('src/components/seo/SmarterPokerLeakQuiz.jsx');
  const daily = readRepoFile('pages/daily-spot.js');
  assert.ok(quiz.includes('score=${score}&grade=${encodeURIComponent(result.grade)}'));
  assert.ok(daily.includes("new Set(['A+', 'A', 'B', 'C', 'D'])"));
  assert.ok(daily.includes('/api/og/tool-card?tool=gto&title='));
});

test('Phase 77 Law 4: High-traffic tournament, venue, and series UnlockGates carry explicit redirectPath', () => {
  for (const [rel, expectedRedirect] of [
    ['pages/daily-tournaments/index.js', 'redirectPath="/daily-tournaments"'],
    ['pages/daily-tournaments/under-100.js', 'redirectPath="/daily-tournaments/under-100"'],
    ['pages/poker-rooms/24-hour.js', 'redirectPath="/poker-rooms/24-hour"'],
    ['pages/poker-rooms/texas-time-rake-clubs.js', 'redirectPath="/poker-rooms/texas-time-rake-clubs"'],
    ['pages/poker-rooms/near-airport/index.js', 'redirectPath="/poker-rooms/near-airport"'],
    ['pages/poker-series/2027/index.js', 'redirectPath="/poker-series/2027"'],
  ]) {
    const src = readRepoFile(rel);
    assert.ok(src.includes(expectedRedirect), `${rel} must include ${expectedRedirect}`);
  }
});

test('Phase 77 Law 5: Top calculator landers (poker-odds-calculator & icm-calculator) mount AiQuickAnswerBox', () => {
  for (const rel of [
    'pages/tools/poker-odds-calculator.js',
    'pages/tools/icm-calculator.js',
  ]) {
    const src = readRepoFile(rel);
    assert.ok(src.includes('AiQuickAnswerBox'), `${rel} must mount AiQuickAnswerBox`);
  }
});
