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
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import {
  PIO_V31_VERIFIED_ICM_MODELS,
  resolveVerifiedPioV31IcmModel,
} from '../src/lib/training/pioV31IcmModels.mjs';
import { PIO_V31_SERVABLE_DATASETS } from '../src/lib/training/pioV31Question.mjs';
import { PIO_V31_GAME_CATALOG } from '../src/lib/training/pioV31Catalog.mjs';
import {
  fetchValidatedPioV31SpotById,
  pioV31ComboIndex,
  PIO_V31_COMBO_COUNT,
} from '../src/lib/training/pioV31Spot.mjs';
import { buildPioV31WhyAnalysis } from '../src/lib/training/pioV31WhyEngine.mjs';
import {
  pioV31HoldingEquity,
  pioV31BlockerSensitivity,
  pioV31RangeMetrics,
} from '../src/lib/training/pioV31Equity.mjs';
import { computeLeakIndexFromAnswers } from '../src/lib/training/wave8Logic.mjs';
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
import {
  cacheQuestionsOffline,
  getOfflineStudyPack,
  clearOfflineStudyPack,
} from '../src/lib/training/offlineQuestionCache.js';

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

test('11. HARDENING LAW: Every pages/api/training/* route destructures getServerUserWithFallback properly', () => {
  const apiDir = path.join(ROOT, 'pages/api/training');
  const walk = (dir) => {
    const out = [];
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) out.push(...walk(full));
      else if (ent.name.endsWith('.js') || ent.name.endsWith('.mjs')) out.push(full);
    }
    return out;
  };
  const files = walk(apiDir);
  assert.ok(files.length >= 60, 'must scan the full training API surface');
  const bareAssignRe = /\b(?:const|let|var)\s+user\s*=\s*await\s+getServerUserWithFallback\s*\(/;
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    assert.doesNotMatch(
      src,
      bareAssignRe,
      `${path.relative(ROOT, f)} must destructure { user } from getServerUserWithFallback (never assign object to user)`,
    );
  }
  for (const rel of [
    'pages/api/training/custom-solve-queue.js',
    'pages/api/training/pvp-match.js',
    'pages/api/training/diagnostic.js',
    'pages/api/training/get-question.js',
  ]) {
    assert.match(readText(rel), /\{\s*user[\s,}:]/, `${rel} must destructure user from auth helper`);
  }
});

test('12. HARDENING LAW: fetchValidatedPioV31SpotById fails closed on spot.servingBlockers & squeeze/straddle metadata are preserved', async () => {
  const spotSrc = readText('src/lib/training/pioV31Spot.mjs');
  assert.match(spotSrc, /read\.spot\?\.servingBlockers/, 'must inspect read.spot?.servingBlockers');
  assert.doesNotMatch(spotSrc, /read\.servingBlockers/, 'must never check undefined read.servingBlockers');

  const questionSrc = readText('src/lib/training/pioV31Question.mjs');
  assert.match(questionSrc, /preflop\.potType === 'squeeze' \? 'SQUEEZE'/, 'squeeze spots must emit potType: SQUEEZE');
  assert.match(questionSrc, /bigBlindAnte:\s*preflop\.anteChips\s*\|\|\s*0,\s*straddles/, 'straddle spots must include straddles in decision key blinds');
  assert.match(questionSrc, /ante:\s*preflop\.anteBb\s*\|\|\s*0/, 'ante must flow from preflop.anteBb');

  const catalogSrc = readText('src/lib/training/pioV31Catalog.mjs');
  assert.match(catalogSrc, /'cash_raked_wave5'/, 'cash_raked_wave5 must be wired into cash catalog');
  assert.doesNotMatch(catalogSrc, /const WAVE9\b/, 'unused WAVE9 constant must not linger');

  // Direct behavioral proof: mock supabase returns a row with serving_blockers -> must return null
  const mockSupabase = {
    from() {
      return {
        select() { return this; },
        eq() { return this; },
        limit() { return this; },
        maybeSingle: async () => ({
          data: {
            id: '00000000-0000-4000-8000-000000000099',
            scenario_hash: 'v31:training-wave9-pio380-20261202:test-blocked',
            game_type: 'gto_v31_training_mtt_icm',
            strategy_matrix_v2: {
              schema: 'smarter-poker.pio-artifact.v31.1',
              serving_blockers: ['forced_test_blocker'],
              nodes: [],
            },
          },
          error: null,
        }),
      };
    },
  };
  const blockedResult = await fetchValidatedPioV31SpotById(
    mockSupabase,
    '00000000-0000-4000-8000-000000000099',
  );
  assert.equal(blockedResult, null, 'fetchValidatedPioV31SpotById must fail closed when servingBlockers exist');
});

test('13. HARDENING LAW: Multi-Stack Preflop Ranges never fold AA, never widen 72o in BB defense, and fail closed on invalid params', () => {
  assert.equal(resolveMultiStackProfile('cash_6max', 0), null);
  assert.equal(resolveMultiStackProfile('cash_6max', NaN), null);
  assert.equal(resolveMultiStackProfile('__proto__', 100), null);
  assert.equal(resolveMultiStackProfile('constructor', 100), null);

  for (const profile of Object.values(MULTI_STACK_PROFILES)) {
    for (const pos of profile.positionsByScenario.rfi) {
      const aa = getMultiStackHandFrequencies(profile, 'rfi', pos, 'AA');
      assert.equal(aa.fold, 0, `${profile.id} ${pos} RFI must never fold AA`);
      assert.ok(aa.raise >= 0.99, `${profile.id} ${pos} RFI must always raise AA`);
    }
  }

  const mtt30 = resolveMultiStackProfile('mtt_bba', 30);
  const mtt50 = resolveMultiStackProfile('mtt_bba', 50);
  for (const p of [mtt30, mtt50]) {
    assert.ok(p, 'MTT BBA 30BB and 50BB profiles must resolve');
    for (const pos of ['vs_UTG', 'vs_CO']) {
      const trash = getMultiStackHandFrequencies(p, 'bb_defense', pos, '72o');
      assert.equal(trash.fold, 1, `${p.id} bb_defense ${pos} must fold 72o 100%`);
    }
  }

  const apiSrc = readText('pages/api/training/preflop-multistack.js');
  assert.match(apiSrc, /Object\.hasOwn\(profile\.positionsByScenario,\s*scenario\)/);
  assert.match(apiSrc, /rfiPct:/);
  assert.match(apiSrc, /pairCombos:/);
  assert.match(apiSrc, /suitedCombos:/);
  assert.match(apiSrc, /offsuitCombos:/);
});

test('14. HARDENING LAW: Drill-Pack HMAC signer rejects trailing segments, raw-secret forgery, and preserves variant/format', () => {
  const secret = 'hardening-test-secret-key';
  const token = signDrillPackToken({
    title: 'PLO4 Deep Study',
    gameId: 'cash-007',
    street: 'turn',
    position: 'CO',
    stackDepth: 200,
    handCount: 20,
    variant: 'plo4',
    format: 'cash',
  }, secret);

  const verified = verifyDrillPackToken(token, secret);
  assert.equal(verified.ok, true);
  assert.equal(verified.pack.variant, 'plo4');
  assert.equal(verified.pack.format, 'cash');

  // Trailing segment injection must be rejected
  const trailing = verifyDrillPackToken(`${token}.injected`, secret);
  assert.equal(trailing.ok, false);
  assert.equal(trailing.reason, 'malformed_token');

  // Raw-secret HMAC forgery must be rejected (domain-separated subkey required)
  const [payloadB64] = token.split('.');
  const rawSig = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
  const forged = verifyDrillPackToken(`${payloadB64}.${rawSig}`, secret);
  assert.equal(forged.ok, false);

  const drillApiSrc = readText('pages/api/training/drill-pack.js');
  assert.match(drillApiSrc, /TRAINING_LIBRARY/);
  assert.match(drillApiSrc, /Cache-Control',\s*'no-store'/);
  assert.doesNotMatch(drillApiSrc, /sanitizeParam\(req\.query\.pack/);

  const arenaRouteSrc = readText('pages/hub/training/arena/[gameId].js');
  assert.match(arenaRouteSrc, /\/api\/training\/drill-pack\?pack=/);
});

test('15. HARDENING LAW: pioV31WhyEngine & pioV31Equity classify trips/paired/wheel boards accurately, ignore non-folding mixes, guard blocked holdings, and compute river equityBuckets', () => {
  const makeSyntheticRead = (board, combos, { toCallBb = 0, potBb = 10 } = {}) => {
    const heroRange = new Array(PIO_V31_COMBO_COUNT).fill(0);
    const villainRange = new Array(PIO_V31_COMBO_COUNT).fill(0);
    const frequencies = {
      bet_33: new Array(PIO_V31_COMBO_COUNT).fill(0),
      call: new Array(PIO_V31_COMBO_COUNT).fill(0),
      fold: new Array(PIO_V31_COMBO_COUNT).fill(0),
    };
    const actionEvsBb = {
      bet_33: new Array(PIO_V31_COMBO_COUNT).fill(0),
      call: new Array(PIO_V31_COMBO_COUNT).fill(0),
      fold: new Array(PIO_V31_COMBO_COUNT).fill(0),
    };
    const policyEvsBb = new Array(PIO_V31_COMBO_COUNT).fill(0);
    for (const c of combos) {
      const idx = pioV31ComboIndex(c.cards);
      assert.notEqual(idx, null);
      if (c.hero) {
        heroRange[idx] = c.hero;
        frequencies.bet_33[idx] = c.bet ?? 0;
        frequencies.call[idx] = c.call ?? 0;
        frequencies.fold[idx] = c.fold ?? 0;
        actionEvsBb.bet_33[idx] = c.evBet ?? 0;
        actionEvsBb.call[idx] = c.evCall ?? 0;
        actionEvsBb.fold[idx] = c.evFold ?? 0;
        policyEvsBb[idx] = Math.max(c.evBet ?? 0, c.evCall ?? 0, c.evFold ?? 0);
      }
      if (c.villain) villainRange[idx] = c.villain;
    }
    const actionSpecs = {
      bet_33: { family: 'raise', label: 'Raise 33%', size_chips: 400 },
      call: { family: 'call', label: 'Call' },
      fold: { family: 'fold', label: 'Fold' },
    };
    return {
      ok: true,
      spot: {
        id: 'synth-1',
        scenarioHash: 'v31:synth:1',
        street: board.length === 5 ? 'river' : board.length === 4 ? 'turn' : 'flop',
        board,
        heroPosition: 'BTN',
        villainPosition: 'BB',
        potBb,
        toCallBb,
        heroStackBb: 90,
        villainStackBb: 90,
        effectiveStackBb: 100,
        actions: [{ code: 'bet_33' }, { code: 'call' }, { code: 'fold' }],
      },
      node: {
        action_specs: actionSpecs,
        frequencies,
        action_evs_bb: actionEvsBb,
        policy_evs_bb: policyEvsBb,
        solver_ranges: { OOP: heroRange, IP: villainRange },
        complete_public_state: {
          chips_per_bb: 100,
          pot_chips: potBb * 100,
          acting_solver_player: 0,
          contributions_chips: [0, toCallBb * 100],
          stacks_chips: [9000, 9000],
          positions: ['BTN', 'BB'],
        },
      },
      heroRange,
      villainRange,
    };
  };

  // (a) Trips board 7s 7h 7d + AhKs must NOT be classified as sets_two_pair
  const tripsRead = makeSyntheticRead(['7s', '7h', '7d'], [
    { cards: ['Ah', 'Ks'], hero: 1, bet: 0.5, call: 0.5, fold: 0, evBet: 2.0, evCall: 2.0, villain: 0 },
    { cards: ['Qc', 'Jc'], hero: 0, villain: 1 },
  ], { toCallBb: 4, potBb: 12 });
  const tripsWhy = buildPioV31WhyAnalysis(tripsRead, ['Ah', 'Ks']);
  const airCat = tripsWhy.matrix.categoryBreakdown.find((c) => c.id === 'air_bluffs');
  const setsCat = tripsWhy.matrix.categoryBreakdown.find((c) => c.id === 'sets_two_pair');
  assert.ok(airCat && airCat.rangeSharePct === 100, 'AK on 777 trips board belongs in air_bluffs');
  assert.equal(setsCat?.rangeSharePct, 0, 'AK on 777 trips board must not be sets_two_pair');
  // Non-folding Raise/Call value mix must NOT count as bluff-catcher indifference
  assert.equal(tripsWhy.bluffCatcherBoundary.indifferentMixedPct, 0);

  // (b) Paired board As Ad 7c + KhKs -> sets_two_pair (aces & kings two pair!)
  const pairedRead = makeSyntheticRead(['As', 'Ad', '7c'], [
    { cards: ['Kh', 'Ks'], hero: 1, bet: 1, call: 0, fold: 0, evBet: 4, villain: 0 },
    { cards: ['Qc', 'Jc'], hero: 0, villain: 1 },
  ]);
  const pairedWhy = buildPioV31WhyAnalysis(pairedRead, ['Kh', 'Ks']);
  assert.equal(pairedWhy.matrix.categoryBreakdown.find((c) => c.id === 'sets_two_pair')?.rangeSharePct, 100);

  // (c) Wheel draw AsKd on 2c 3h 4s -> draws
  const wheelRead = makeSyntheticRead(['2c', '3h', '4s'], [
    { cards: ['As', 'Kd'], hero: 1, bet: 1, call: 0, fold: 0, evBet: 1, villain: 0 },
    { cards: ['Qc', 'Jc'], hero: 0, villain: 1 },
  ]);
  const wheelWhy = buildPioV31WhyAnalysis(wheelRead, ['As', 'Kd']);
  assert.equal(wheelWhy.matrix.categoryBreakdown.find((c) => c.id === 'draws')?.rangeSharePct, 100);

  // (d) River board: board-blocked holding returns null equity/blockers & range_average scope; equityBuckets populated
  const riverRead = makeSyntheticRead(['As', 'Kd', '7c', '2h', '9s'], [
    { cards: ['Qh', 'Qc'], hero: 1, bet: 0, call: 1, fold: 0, evCall: 3, villain: 0 },
    { cards: ['Jd', 'Tc'], hero: 0, villain: 1 },
  ]);
  assert.equal(pioV31HoldingEquity(riverRead, ['As', 'Qh']), null, 'board-blocked holding must return null equity');
  assert.equal(pioV31BlockerSensitivity(riverRead, ['As', 'Qh']), null, 'board-blocked holding must return null blockers');
  const blockedWhy = buildPioV31WhyAnalysis(riverRead, ['As', 'Qh']);
  assert.equal(blockedWhy.actionEvScope, 'range_average');
  const riverMetrics = pioV31RangeMetrics(riverRead);
  assert.ok(riverMetrics?.equityBuckets, 'river pioV31RangeMetrics must return populated equityBuckets');

  // (e) Nodelock-diff must never double-count nlCell.bet + nlCell.raise
  const nlSrc = readText('pages/api/training/nodelock-diff.js');
  assert.doesNotMatch(nlSrc, /nlCell\.bet\s*\+\s*nlCell\.raise|nlCell\.raise\s*\+\s*nlCell\.bet/);
});

test('16. HARDENING LAW: wave9Logic & wave8Logic fix dry-board bricks, Pio 4-char textures, NaN RNG, CSV formula injection & EV provenance gating', () => {
  // Dry As 7d 2c: 9h is a brick, 5h completes wheel straight
  assert.equal(classifyRunoutCard(['As', '7d', '2c'], '9h'), 'brick');
  assert.equal(classifyRunoutCard(['As', '7d', '2c'], '5h'), 'straight_completing');

  // Real Pio 4-char texture code ('Arud') must fall back to boardTextureOf(board)
  const match = matchClubHandToSolverNode(
    { street: 'flop', heroPosition: 'BTN', effectiveStackBb: 100, boardCards: ['Ah', '9s', '4c'] },
    [{ id: '33333333-3333-4333-8333-333333333333', street: 'flop', heroPosition: 'BTN', villainPosition: 'BB', stackDepth: 100, textureClass: 'Arud', board: ['As', '8d', '3c'] }],
  );
  assert.ok(match && match.similarityScore >= 85, 'must match real Pio 4-char texture via boardTextureOf');

  // Strict RNG fails closed on NaN and accepts 0..1 fractional frequency
  assert.equal(gradeStrictRngAction([{ id: 'a', frequencyPct: 100 }], 'a', NaN).ok, false);
  const fracHit = gradeStrictRngAction([{ id: 'bet', frequency: 0.7 }, { id: 'check', frequency: 0.3 }], 'bet', 35);
  assert.equal(fracHit.ok, true);
  assert.equal(fracHit.bandHit, true);

  // CSV formula injection neutralized
  const csv = formatCoachDossierCsv({
    gameId: '=HYPERLINK("http://evil.test")',
    hands: [{ street: 'flop', heroPosition: '+CMD', chosenAction: '-1+1', bestAction: '@SUM(A1)', correct: false, evLossBb: 0.5 }],
  });
  assert.match(csv, /"'=HYPERLINK/);
  assert.match(csv, /'\+CMD/);
  assert.match(csv, /'-1\+1/);
  assert.match(csv, /'@SUM\(A1\)/);

  // wave8Logic: unmeasured/unverified EV rows excluded; 'unknown' game never emitted as arena link
  const leak = computeLeakIndexFromAnswers([
    { is_correct: false, ev_loss: 9.9, ev_loss_measured: false, solver_verified: false, street: 'flop', hero_position: 'BTN', game_id: 'unknown' },
    { is_correct: false, ev_loss: 9.9, ev_loss_measured: false, solver_verified: false, street: 'flop', hero_position: 'BTN', game_id: 'unknown' },
    { is_correct: false, ev_loss: 0.4, ev_loss_measured: true, solver_verified: true, street: 'turn', hero_position: 'BTN', game_id: 'cash-002' },
    { is_correct: false, ev_loss: 0.4, ev_loss_measured: true, solver_verified: true, street: 'turn', hero_position: 'BTN', game_id: 'cash-002' },
  ]);
  assert.equal(leak.evLossBbPer100, 40, 'unmeasured EV rows must not inflate evLossBbPer100');
  assert.ok(!leak.studyPlan.some((d) => String(d.href).includes('/unknown')), 'never emit /arena/unknown deep link');
});

test('17. HARDENING LAW: Training APIs enforce RPC health aggregation, ICM texture-aggregate, v31: scenarioHash, node-chain guards & atomic PvP settlement', () => {
  const healthSrc = readText('pages/api/training/health.js');
  assert.match(healthSrc, /training_solver_cache_game_counts_v1/);
  assert.doesNotMatch(healthSrc, /\.limit\(4000\)/);
  assert.match(healthSrc, /PIO_V31_CATALOG_GAME_IDS/);

  const texSrc = readText('pages/api/training/texture-aggregate.js');
  assert.match(texSrc, /gto_v31_training_mtt_icm/);

  for (const rel of ['pages/api/training/node-range-matrix.js', 'pages/api/training/ask-matrix.js']) {
    const src = readText(rel);
    assert.doesNotMatch(src, /sanitizeParam\(req\.query\.scenarioHash/, `${rel} must not strip colons from v31: scenarioHash`);
    assert.match(src, /v31|:/);
  }

  const chainSrc = readText('pages/api/training/node-chain.js');
  assert.match(chainSrc, /VALID_MODES/);
  assert.match(chainSrc, /escapeLikePrefix/);
  assert.match(chainSrc, /isServableV31Row/);

  const pvpSrc = readText('pages/api/training/pvp-match.js');
  assert.match(pvpSrc, /action === 'cancel'/);
  assert.match(pvpSrc, /\.eq\('status',\s*'active'\)/);

  const auditSrc = readText('pages/api/training/audit-hand-history.js');
  assert.doesNotMatch(auditSrc, /arenaHref:\s*'\/hub\/training\/arena\/cash-002'/);
  assert.match(auditSrc, /user_id/);

  const getQSrc = readText('pages/api/training/get-question.js');
  assert.match(getQSrc, /Invalid drill pack token/);
  assert.match(getQSrc, /runTrainingPersistenceQuery/);
});

test('18. HARDENING LAW: Pro Arena overlays portal to body, hotkeys do not collide, linked-node URLs stay clean, and pages/worker match DB schema', () => {
  assert.match(readText('src/components/training/games/ArenaRangeMatrixOverlay.jsx'), /createPortal/);
  assert.match(readText('src/components/training/games/ArenaHotkeyModal.jsx'), /createPortal/);

  const tableSrc = readText('src/components/training/games/UniversalDynamicTable.jsx');
  assert.doesNotMatch(tableSrc, /data-training-trust-drawer/, 'no duplicate inline trust drawer in UniversalDynamicTable');
  assert.match(tableSrc, /url\.searchParams\.delete\('session'\)/);
  assert.match(tableSrc, /url\.searchParams\.delete\('holding'\)/);

  const hookSrc = readText('src/hooks/useGTOTrainer.js');
  assert.match(hookSrc, /activeSignedPack/);
  assert.match(hookSrc, /consumedArtifactIdRef/);

  const pvpLobbySrc = readText('pages/hub/training/pvp-lobby.js');
  assert.match(pvpLobbySrc, /from '\.\.\/\.\.\/\.\.\/src\/lib\/supabase'/);
  assert.doesNotMatch(pvpLobbySrc, /@supabase\/supabase-js/);

  const customSolveSrc = readText('pages/hub/training/custom-solve.js');
  assert.match(customSolveSrc, /Array\.isArray\(json\?\.requests\)/);
  assert.match(customSolveSrc, /queueListError/);

  const spotLabSrc = readText('pages/hub/training/spot-lab.js');
  assert.match(spotLabSrc, /router\.isReady/);
  assert.match(spotLabSrc, /matrixReqIdRef/);

  const diagSrc = readText('pages/hub/training/diagnostic.js');
  assert.match(diagSrc, /recentAnswers/);

  const workerSrc = readText('scripts/solver/run_custom_solve_queue.py');
  assert.doesNotMatch(workerSrc, /"updated_at"/, 'training_custom_solve_queue has no updated_at column');
  assert.doesNotMatch(workerSrc, /"status":\s*"solving"/, 'status constraint only allows queued|running|completed|failed');
});

test('19. HARDENING LAW: Offline Study Pack cache isolates keys by userId and gameId and verifies persistence', async () => {
  const src = readText('src/lib/training/offlineQuestionCache.js');
  assert.match(src, /function studyPackKey\(gameId,\s*userId = 'anon'\)/);
  assert.match(src, /training_study_pack:v\$\{OFFLINE_QUESTION_CACHE_VERSION\}:\$\{safeUser\}:\$\{safeGame\}/);
  // In Node without IndexedDB, cacheQuestionsOffline verifies persistence and returns false honestly
  assert.equal(await cacheQuestionsOffline('cash-002', [{ id: 'q-iso-1' }], 'user-a'), false);
  assert.deepEqual(await getOfflineStudyPack('cash-002', 'user-a'), []);
  assert.equal(await clearOfflineStudyPack('cash-002', 'user-a'), true);
});

test('20. HARDENING LAW: Wave 9 hardening Postgres migration (RPC, Realtime, indexes, RLS initplan) is registered', () => {
  const migRel = 'supabase/migrations/20261203024000_training_wave9_hardening_rpc_realtime_indexes.sql';
  const sql = readText(migRel);
  assert.match(sql, /training_solver_cache_game_counts_v1/);
  assert.match(sql, /ALTER PUBLICATION supabase_realtime ADD TABLE public\.training_pvp_matches/);
  assert.match(sql, /DROP INDEX IF EXISTS public\.idx_training_answers_user_answered_at/);
  assert.match(sql, /idx_training_pvp_matches_challenger_created/);
  assert.match(sql, /idx_training_pvp_matches_opponent_created/);
  assert.match(sql, /idx_training_custom_solve_queue_user_created/);
  assert.match(sql, /\(SELECT auth\.uid\(\)\)/);
  const installed = JSON.parse(readText('supabase/history/installed-after-baseline.json'));
  const entry = (installed.files || []).find((m) => m.path === migRel);
  assert.ok(entry && entry.installedVersion === '20261203024000');
});
