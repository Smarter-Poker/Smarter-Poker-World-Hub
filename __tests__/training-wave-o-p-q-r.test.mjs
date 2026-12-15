import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  STAKES_PRESETS,
  buildAnkiStudyDeckTsv,
  computePotOddsScratchpad,
  evaluateSessionFatigueAlert,
  formatEvLossInStakes,
  matchClubArenaHandToTrainingGame,
} from '../src/lib/training/wave16Core.mjs';
import { evaluateActiveTableRtaGate } from '../src/lib/training/wave8Logic.mjs';
import { runTrainingLedgerIntegrityAudit } from '../scripts/ci/audit-training-ledger-integrity.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(repoRoot, relPath), 'utf8');
}

test('Wave O: evaluateSessionFatigueAlert detects rapid-click miss spikes and stays quiet on steady study', () => {
  const steady = [
    { isCorrect: true, decisionMs: 6500 },
    { isCorrect: true, decisionMs: 7000 },
    { isCorrect: false, decisionMs: 6200 },
    { isCorrect: true, decisionMs: 6800 },
    { isCorrect: true, decisionMs: 6400 },
    { isCorrect: false, decisionMs: 5900 },
  ];
  assert.equal(evaluateSessionFatigueAlert(steady).shouldAlert, false);

  const tilted = [
    { isCorrect: true, decisionMs: 8000 },
    { isCorrect: true, decisionMs: 7500 },
    { isCorrect: false, decisionMs: 1100 },
    { isCorrect: false, decisionMs: 900 },
    { isCorrect: true, decisionMs: 1200 },
    { isCorrect: false, decisionMs: 1000 },
    { isCorrect: false, decisionMs: 850 },
  ];
  const alert = evaluateSessionFatigueAlert(tilted);
  assert.equal(alert.shouldAlert, true);
  assert.equal(alert.severity, 'high');
  assert.equal(alert.recentMisses, 4);
  assert.match(alert.suggestion, /Untimed Mode/i);
});

test('Wave O: formatEvLossInStakes translates BB loss accurately for live cash stakes', () => {
  assert.ok(STAKES_PRESETS.length >= 4);
  const bbOnly = formatEvLossInStakes(0.45, 0);
  assert.equal(bbOnly.displayLabel, '-0.45 BB');
  assert.equal(bbOnly.perHandDollars, null);

  const twoFive = formatEvLossInStakes(0.4, 5);
  assert.equal(twoFive.perHandDollars, 2);
  assert.equal(twoFive.per100HandsDollars, 200);
  assert.match(twoFive.displayLabel, /-0\.40 BB \(-\$2\.00 \/ hand, -\$200 \/ 100\)/);
});

test('Wave O: computePotOddsScratchpad calculates exact break-even equity and MDF', () => {
  const halfPot = computePotOddsScratchpad({ potSize: 10, betSize: 5 });
  assert.equal(halfPot.ok, true);
  assert.equal(halfPot.breakEvenEquityPct, 25);
  assert.equal(halfPot.mdfPct, 66.7);
  assert.equal(halfPot.potOddsRatioLabel, '3.00:1');

  const invalid = computePotOddsScratchpad({ potSize: 0, betSize: 5 });
  assert.equal(invalid.ok, false);
});

test('Wave O/P: buildAnkiStudyDeckTsv exports formula-safe PII-free TSV', () => {
  const tsv = buildAnkiStudyDeckTsv([
    {
      gameId: '=cash-002',
      position: 'BTN',
      street: 'flop',
      heroCards: ['Ah', 'Kd'],
      boardCards: ['Ac', '7s', '2d'],
      evLossBb: 0.35,
      correctConcept: '+Bet 33% Pot',
      explanation: 'High range advantage on dry A-high flop.',
    },
  ]);
  assert.match(tsv, /^#separator:tab/m);
  assert.ok(tsv.includes("'=cash-002"), 'Must neutralize leading formula characters');
  assert.ok(!tsv.includes('\u2014'), 'Must not contain em dashes');
});

test('Wave P: matchClubArenaHandToTrainingGame maps contexts honestly without fabricating solves', () => {
  const riverCash = matchClubArenaHandToTrainingGame({ gameType: 'cash', street: 'river', potType: 'srp', effectiveStackBb: 100 });
  assert.equal(riverCash.gameId, 'cash-012');
  assert.match(riverCash.caveat, /not a live solver calculation/i);

  const mttShort = matchClubArenaHandToTrainingGame({ gameType: 'mtt', street: 'flop', potType: 'srp', effectiveStackBb: 18 });
  assert.equal(mttShort.gameId, 'mtt-003');

  const spins = matchClubArenaHandToTrainingGame({ gameType: 'spins', street: 'flop', potType: 'srp', effectiveStackBb: 20 });
  assert.equal(spins.gameId, 'spins-003');
});

test('Wave O/P UI wiring: Arena controls, confidence forwarding, methodology page, and dashboard exports exist', () => {
  const arena = readRepoFile('src/components/training/games/UniversalDynamicTable.jsx');
  assert.match(arena, /data-arena-a11y-reduced-motion="true"/);
  assert.match(arena, /data-arena-a11y-handedness="true"/);
  assert.match(arena, /data-arena-a11y-untimed="true"/);
  assert.match(arena, /data-arena-stakes-ev-toggle="true"/);
  assert.match(arena, /data-arena-pot-odds-scratchpad-toggle="true"/);
  assert.match(arena, /data-arena-confidence-picker="true"/);
  assert.match(arena, /data-training-severity-tier=/);
  assert.match(arena, /!untimedMode && !externalModalOpen/);

  const hook = readRepoFile('src/hooks/useGTOTrainer.js');
  assert.match(hook, /confidencePct/);
  assert.match(hook, /serverEvidence:\s*\{/);

  const entry = readRepoFile('src/components/training/TrainingGameEntry.jsx');
  assert.match(entry, /\/hub\/training\/methodology/);

  const methodology = readRepoFile('pages/hub/training/methodology.js');
  assert.match(methodology, /data-training-methodology-hero="true"/);
  assert.match(methodology, /data-training-board-texture-explorer="true"/);
  assert.match(methodology, /countLabel\(item\.games,\s*'Game'\)/);

  const dashboard = readRepoFile('pages/hub/training/session-dashboard.js');
  assert.match(dashboard, /data-training-export-anki="true"/);
  assert.match(dashboard, /data-training-club-arena-matcher="true"/);
  assert.match(dashboard, /data-admin-health-check="true"/);
  assert.match(dashboard, /\/api\/training\/admin-inventory\?view=health/);
});

test('Wave Q: automated Training ledger & catalog integrity audit passes 107/107 with zero drift', () => {
  const audit = runTrainingLedgerIntegrityAudit();
  assert.equal(audit.ok, true, `Integrity audit failed: ${audit.failures.join('; ')}`);
  assert.equal(audit.totalGames, 107);
  assert.equal(audit.playableGames, 107);
  assert.equal(audit.duplicateActiveApprovals, 0);
  assert.equal(audit.invalidFingerprints, 0);
  assert.equal(audit.leakedRevokedSelections, 0);
});

test('Wave R: authenticated RTA gate blocks seated Club Arena users and allows unseated users', () => {
  const blocked = evaluateActiveTableRtaGate([
    { table_id: 'tbl-live-1', status: 'active', is_sitting_out: false, left_at: null },
  ]);
  assert.equal(blocked.blocked, true);
  assert.equal(blocked.reason, 'ACTIVE_LIVE_TABLE_SEAT');
  assert.equal(blocked.activeTableCount, 1);

  const sittingOut = evaluateActiveTableRtaGate([
    { table_id: 'tbl-live-1', status: 'active', is_sitting_out: true, left_at: null },
  ]);
  assert.equal(sittingOut.blocked, false);

  const unseated = evaluateActiveTableRtaGate([]);
  assert.equal(unseated.blocked, false);
});

test('Wave R: admin-inventory health view fails closed for unauth/non-admin and enforces admin metadata', () => {
  const src = readRepoFile('pages/api/training/admin-inventory.js');
  assert.match(src, /if \(!token\)\s*\{\s*return res\.status\(401\)/);
  assert.match(src, /if \(!isAdmin\)\s*\{\s*return res\.status\(403\)/);
  assert.match(src, /if \(view === 'health'\)/);
  assert.match(src, /duplicateActiveApprovals/);
});
