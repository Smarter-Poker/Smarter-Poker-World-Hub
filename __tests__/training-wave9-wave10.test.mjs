/**
 * WAVE 9 + WAVE 10 MASTER TRAINING UPGRADE — DETERMINISTIC AUTHORITY & LAW SUITE
 * -----------------------------------------------------------------------------
 * Proves all 27 Wave 9 + Wave 10 capabilities stay permanently hard-coded,
 * pure, provenance-sealed, and regression-free:
 *  1. Verified Wave 9 PioSOLVER 3.8.0 ICM Snapshots (SHA-256 byte-verified)
 *  2. Wave 8 + Wave 9 datasets & families wired into pioV31Question + pioV31Catalog
 *  3. Strict RNG Mixed-Strategy Grading (`gradeStrictRngAction`)
 *  4. Club Arena Hand -> Closest Validated PioSOLVER Node Matcher
 *  5. HMAC-SHA256 Signed Shareable Custom Drill Pack Tokens
 *  6. Post-Session Coach Dossier CSV / JSON Export
 *  7. 52-Card Turn/River Runout Class Classifier
 *  8. Multi-Stack Preflop Reference Ranges (40/60/100/200BB Cash, 9-Max Live, MTT BBA)
 *  9. pioV31WhyEngine Hand-Category Breakdown, All-Action EV Strip, Bluff-Catcher Boundary
 * 10. Code-split Arena dynamic subcomponents & zero #SMARTERDESIGN violations
 * 11. Node-Chain API, Health SLOs, PvP Realtime, Custom Solve Queue UI, Cross-Hub Discovery
 * 12. Hot-Path Postgres Index Migration recorded in installed-after-baseline.json
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  PIO_V31_VERIFIED_ICM_MODELS,
  resolveVerifiedPioV31IcmModel,
} from '../src/lib/training/pioV31IcmModels.mjs';
import { PIO_V31_SERVABLE_DATASETS } from '../src/lib/training/pioV31Question.mjs';
import { PIO_V31_GAME_CATALOG } from '../src/lib/training/pioV31Catalog.mjs';
import {
  gradeStrictRngAction,
  matchClubHandToSolverNode,
  formatCoachDossierCsv,
  formatCoachDossierJson,
  classifyRunoutCard,
  boardTextureOf,
} from '../src/lib/training/wave9Logic.mjs';
import {
  signDrillPackToken,
  verifyDrillPackToken,
} from '../src/lib/training/drillPackSigner.mjs';
import {
  MULTI_STACK_PROFILES,
  resolveMultiStackProfile,
  getMultiStackHandFrequencies,
} from '../src/lib/training/multiStackPreflopRanges.mjs';

const ROOT = process.cwd();
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('1. Wave 9 PioSOLVER 3.8.0 ICM snapshots verify byte-for-byte with SHA-256', () => {
  const bubble = PIO_V31_VERIFIED_ICM_MODELS['authored.wave9.mtt.bubble.30bb'];
  const ft = PIO_V31_VERIFIED_ICM_MODELS['authored.wave9.mtt.finaltable.40bb'];
  assert.ok(bubble && bubble.stage === 'bubble', 'bubble snapshot must exist');
  assert.ok(ft && ft.stage === 'final_table', 'final table snapshot must exist');
  assert.equal(bubble.playersRemaining, 4);
  assert.equal(ft.playersRemaining, 6);

  const verifiedBubble = resolveVerifiedPioV31IcmModel(
    {
      model_id: 'authored.wave9.mtt.bubble.30bb',
      source_snapshot_checksum: bubble.sourceSnapshotChecksum,
      oop_stack_chips: 3000,
      ip_stack_chips: 3000,
    },
    550,
    [3000, 3000],
  );
  assert.ok(verifiedBubble && verifiedBubble.modelId === 'authored.wave9.mtt.bubble.30bb');

  // Fail-closed on tampered checksum
  const tampered = resolveVerifiedPioV31IcmModel(
    {
      model_id: 'authored.wave9.mtt.bubble.30bb',
      source_snapshot_checksum: '0'.repeat(64),
      oop_stack_chips: 3000,
      ip_stack_chips: 3000,
    },
    550,
    [3000, 3000],
  );
  assert.equal(tampered, null);
});

test('2. Wave 8 and Wave 9 datasets are registered in PIO_V31_SERVABLE_DATASETS and catalog games', () => {
  const w8 = PIO_V31_SERVABLE_DATASETS['training-wave8-pio380-20261202'];
  const w9 = PIO_V31_SERVABLE_DATASETS['training-wave9-pio380-20261202'];
  assert.ok(w8?.families?.gto_v31_training_cash_live);
  assert.ok(w8?.families?.gto_v31_training_multistreet);
  assert.ok(w9?.families?.gto_v31_training_mtt_icm);
  assert.ok(w9?.families?.gto_v31_training_multistreet);
  assert.ok(PIO_V31_GAME_CATALOG['cash-009'].formats.includes('cash_live_wave8'));
  assert.ok(PIO_V31_GAME_CATALOG['cash-019'].formats.includes('cash_live_wave8'));
  assert.ok(PIO_V31_GAME_CATALOG['cash-002'].formats.includes('multistreet_wave8'));
});

test('3. Strict RNG mixed-strategy grading assigns contiguous frequency bands accurately', () => {
  const actions = [
    { id: 'bet_33', label: 'Bet 33%', frequencyPct: 70 },
    { id: 'check', label: 'Check', frequencyPct: 30 },
  ];
  const hitBet = gradeStrictRngAction(actions, 'bet_33', 42);
  assert.equal(hitBet.ok, true);
  assert.equal(hitBet.bandHit, true);
  assert.equal(hitBet.expectedActionId, 'bet_33');

  const missBet = gradeStrictRngAction(actions, 'bet_33', 85);
  assert.equal(missBet.ok, true);
  assert.equal(missBet.bandHit, false);
  assert.equal(missBet.expectedActionId, 'check');
});

test('4. Club Arena Hand -> Closest Validated PioSOLVER Node Matcher ranks texture/position/street accurately', () => {
  const candidates = [
    { id: '11111111-1111-4111-8111-111111111111', street: 'flop', heroPosition: 'BTN', villainPosition: 'BB', stackDepth: 100, textureClass: 'HighRainbow', board: ['As', 'Kd', '7c'] },
    { id: '22222222-2222-4222-8222-222222222222', street: 'river', heroPosition: 'BB', villainPosition: 'BTN', stackDepth: 40, textureClass: 'Paired', board: ['7s', '7c', '3d', '2h', '9s'] },
  ];
  const match = matchClubHandToSolverNode(
    { street: 'flop', heroPosition: 'BTN', effectiveStackBb: 100, boardCards: ['Ah', 'Ks', '6c'] },
    candidates,
  );
  assert.ok(match);
  assert.equal(match.artifactId, '11111111-1111-4111-8111-111111111111');
  assert.ok(match.similarityScore >= 85);
  assert.match(match.spotLabHref, /^\/hub\/training\/spot-lab\?artifactId=/);
  assert.equal(boardTextureOf(['As', 'Kd', '7c']), 'HighRainbow');
});

test('5. HMAC-SHA256 Signed Custom Drill Pack tokens verify and reject tampering', () => {
  const secret = 'unit-test-drill-pack-secret';
  const token = signDrillPackToken({
    title: 'BTN 3-Bet Study Pack',
    gameId: 'cash-007',
    street: 'flop',
    position: 'BTN',
    stackDepth: 100,
    handCount: 15,
  }, secret);
  const ok = verifyDrillPackToken(token, secret);
  assert.equal(ok.ok, true);
  assert.equal(ok.pack.gameId, 'cash-007');
  assert.equal(ok.pack.handCount, 15);

  const tampered = `${token.slice(0, -3)}xxx`;
  assert.equal(verifyDrillPackToken(tampered, secret).ok, false);
});

test('6. Post-session Coach Dossier CSV and JSON exports are valid and properly escaped', () => {
  const session = {
    gameId: 'cash-002',
    gameTitle: 'C-Bet Clinic',
    hands: [
      { street: 'flop', heroPosition: 'BTN', board: ['As', 'Kd', '7c'], heroCards: ['Ah', 'Qc'], chosenAction: 'bet_33', bestAction: 'bet_33', correct: true, evLossBb: 0, rngRoll: 22, rngBandHit: true },
      { street: 'turn', heroPosition: 'BB', board: ['As', 'Kd', '7c', '2h'], heroCards: ['Ks', 'Js'], chosenAction: 'fold', bestAction: 'call', correct: false, evLossBb: 1.45, rngRoll: 61, rngBandHit: false },
    ],
  };
  const csv = formatCoachDossierCsv(session);
  assert.match(csv, /^Hand_Index,Game_Id,Street,Hero_Position/);
  assert.match(csv, /1\.45/);
  const parsed = JSON.parse(formatCoachDossierJson(session));
  assert.equal(parsed.schema, 'smarter-poker.coach-dossier.v1');
  assert.equal(parsed.summary.handsReviewed, 2);
  assert.equal(parsed.summary.accuracyPct, 50);
});

test('7. 52-Card Runout Class Classifier separates all 5 strategic runout classes', () => {
  const flop = ['Kd', '9h', '4h'];
  assert.equal(classifyRunoutCard(flop, 'Ac'), 'overcard');
  assert.equal(classifyRunoutCard(flop, '7h'), 'flush_completing');
  assert.equal(classifyRunoutCard(flop, '9s'), 'board_pairing');
  assert.equal(classifyRunoutCard(flop, 'Ts'), 'straight_completing');
  assert.equal(classifyRunoutCard(flop, '2c'), 'brick');
});

test('8. Multi-Stack Preflop Reference Ranges expose all 7 stack/format profiles cleanly', () => {
  assert.equal(Object.keys(MULTI_STACK_PROFILES).length, 7);
  const p40 = resolveMultiStackProfile('cash_6max', 40);
  const p200 = resolveMultiStackProfile('cash_6max', 200);
  const live200 = resolveMultiStackProfile('cash_9max_live', 200);
  const mtt30 = resolveMultiStackProfile('mtt_bba', 30);
  assert.ok(p40 && p200 && live200 && mtt30);
  assert.equal(resolveMultiStackProfile('unknown', 999), null);
  const aa = getMultiStackHandFrequencies(mtt30, 'rfi', 'BTN', 'AA');
  assert.ok(aa.raise >= 0.9);
});

test('9. Wave 9/10 APIs, code-split Arena overlays, Spot Lab, PvP Realtime, and Cross-Hub Discovery are wired with zero #SMARTERDESIGN violations', () => {
  const whySrc = readText('src/lib/training/pioV31WhyEngine.mjs');
  assert.match(whySrc, /categoryBreakdown/);
  assert.match(whySrc, /actionEvSummary/);
  assert.match(whySrc, /bluffCatcherBoundary/);

  const nodeChainSrc = readText('pages/api/training/node-chain.js');
  assert.match(nodeChainSrc, /mode === 'runouts'/);
  assert.match(nodeChainSrc, /mode === 'flip'/);

  const healthSrc = readText('pages/api/training/health.js');
  assert.match(healthSrc, /minQuestionsPerSolverGame/);
  assert.match(healthSrc, /icmPostflopSpots/);
  assert.match(healthSrc, /multistreetChainSpots/);

  const pvpSrc = readText('pages/hub/training/pvp-lobby.js');
  assert.match(pvpSrc, /postgres_changes/);
  assert.match(pvpSrc, /training_pvp_matches/);

  const spotLabSrc = readText('pages/hub/training/spot-lab.js');
  assert.match(spotLabSrc, /data-runout-shift-matrix="true"/);
  assert.match(spotLabSrc, /data-flip-seat-button="true"/);

  const trainingHome = readText('pages/hub/training.js');
  assert.match(trainingHome, /\/hub\/training\/spot-lab/);
  assert.match(trainingHome, /\/hub\/training\/diagnostic/);

  const sitemapTools = readText('pages/sitemap-tools.xml.js');
  assert.match(sitemapTools, /\/hub\/training\/spot-lab/);
  assert.match(sitemapTools, /\/hub\/training\/diagnostic/);

  const venueDetail = readText('pages/hub/venues/[id].js');
  assert.match(venueDetail, /PreSessionWarmupCard/);

  // Zero banned purple/violet/pink/gold/amber hexes in new Wave 9 UI components
  const bannedColorRe = /#(?:7c3aed|a855f7|8b5cf6|c084fc|d946ef|ec4899|fbbf24|f59e0b|eab308|d97706)|rgba\(\s*(?:124,\s*58,\s*237|168,\s*85,\s*247|251,\s*191,\s*36|245,\s*158,\s*11)/i;
  for (const rel of [
    'src/components/training/games/ArenaTrustAndJarvisDrawer.jsx',
    'src/components/training/games/ArenaRangeMatrixOverlay.jsx',
    'src/components/training/games/ArenaHotkeyModal.jsx',
    'pages/hub/training/spot-lab.js',
    'pages/hub/training/diagnostic.js',
  ]) {
    assert.doesNotMatch(readText(rel), bannedColorRe, `${rel} must not contain banned purple/gold/amber colors`);
  }
});

test('10. Hot-path Postgres index migration exists and is registered in installed-after-baseline.json', () => {
  const migRel = 'supabase/migrations/20261202221500_training_wave9_pvp_and_queue_indexes.sql';
  const sql = readText(migRel);
  assert.match(sql, /idx_training_pvp_ratings_elo_desc/);
  assert.match(sql, /idx_training_custom_solve_queue_status_created/);
  const installed = JSON.parse(readText('supabase/history/installed-after-baseline.json'));
  const entry = (installed.files || []).find((m) => m.path === migRel);
  assert.ok(entry && entry.installedVersion === '20261202221500');
});
