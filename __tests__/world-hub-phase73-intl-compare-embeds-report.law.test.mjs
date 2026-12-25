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

const PHASE73_CONTRACTS = [
  {
    file: 'pages/compare/best-free-online-poker-clubs-with-friends.js',
    required: ['SmarterExitIntentOffer', 'redirectPath="/hub/club-arena"'],
  },
  {
    file: 'pages/compare/index.js',
    required: [
      'AiQuickAnswerBox',
      'SmarterExitIntentOffer',
      '/compare/best-free-gto-poker-trainers-2027',
      '/club-commander/best-poker-room-management-software',
      '/compare/best-free-online-poker-clubs-with-friends',
    ],
  },
  {
    file: 'pages/tools/embeds.js',
    required: [
      'AiQuickAnswerBox',
      'SmarterExitIntentOffer',
      '/tools/poker-odds-calculator',
      '/tools/icm-calculator',
      '/daily-tournaments',
    ],
  },
  {
    file: 'pages/es/herramientas-poker.js',
    required: [
      'AiQuickAnswerBox',
      'SmarterShareableResultCard',
      'SmarterExitIntentOffer',
      '/es/poker-academy',
    ],
  },
  {
    file: 'pages/pt/ferramentas-poker.js',
    required: [
      'AiQuickAnswerBox',
      'SmarterShareableResultCard',
      'SmarterExitIntentOffer',
      '/pt/poker-academy',
    ],
  },
  {
    file: 'pages/es/club-commander.js',
    required: [
      'SmarterConversionCta',
      'SmarterAccountUnlockGate',
      'SmarterExitIntentOffer',
      '/hub/poker-near-me/claim-venue',
      '/club-commander/demo',
    ],
  },
  {
    file: 'pages/pt/club-commander.js',
    required: [
      'SmarterConversionCta',
      'SmarterAccountUnlockGate',
      'SmarterExitIntentOffer',
      '/hub/poker-near-me/claim-venue',
      '/club-commander/demo',
    ],
  },
];

for (const contract of PHASE73_CONTRACTS) {
  test(`Phase 73 CRO/AEO contract holds for ${contract.file}`, () => {
    const src = readRepoFile(contract.file);
    for (const token of contract.required) {
      assert.ok(
        src.includes(token),
        `Expected ${contract.file} to include "${token}"`
      );
    }
    assert.ok(
      !src.includes('SmarterReturningVisitorBar'),
      `Retired component SmarterReturningVisitorBar must not appear in ${contract.file}`
    );
    assert.ok(
      !src.includes('\u2014') && !src.includes('\u2013'),
      `Em-dash or en-dash must not appear in ${contract.file}`
    );
  });
}

test('Phase 73 organic-conversion-report.mjs --dry-run --json aggregates cleanly', () => {
  const scriptPath = path.join(ROOT, 'scripts/seo/organic-conversion-report.mjs');
  const raw = execFileSync(process.execPath, [scriptPath, '--dry-run', '--json'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  const parsed = JSON.parse(raw);
  assert.equal(parsed.mode, 'dry-run');
  assert.equal(parsed.summary.totalRealSignups, 4);
  assert.equal(parsed.summary.clubInviteSignups, 1);
  assert.equal(parsed.summary.organicOrDirectSignups, 3);
  assert.equal(parsed.summary.kingsClubTotalJoined, 2);
  assert.equal(parsed.summary.kingsClubOrganicJoined, 1);
  assert.equal(parsed.summary.organicToKingsClubRatePct, 33.3);
  assert.ok(Array.isArray(parsed.byLandingPath) && parsed.byLandingPath.length === 3);
  assert.ok(Array.isArray(parsed.byUtmSource) && parsed.byUtmSource.length >= 2);
  assert.ok(Array.isArray(parsed.byUnlockKey) && parsed.byUnlockKey.length >= 3);
  assert.ok(Array.isArray(parsed.bySeoSource) && parsed.bySeoSource.length >= 3);
});
