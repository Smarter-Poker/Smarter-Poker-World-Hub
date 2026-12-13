/**
 * WAVE 11 + WAVE 12 MASTER TRAINING HARDENING — FAIL-CLOSED LAW SUITE
 * -----------------------------------------------------------------------------
 * Locks down every root-cause bug fix and enhancement across Engines, Math,
 * Solver Pipeline, APIs, Anti-Cheat, Arena Performance, Flagship Tools,
 * Offline Mode, Bulk Hand-History Importer, Coach Assignments, Academy/Venue
 * Flywheel, and E2E selectors so ZERO fixed issues can ever regress.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import DifficultyEngine, {
  DIFFICULTY,
  toEngineDifficulty,
  filterScenarios,
  calculateDifficultyScore,
} from '../src/engines/DifficultyEngine.js';
import {
  calculateICM,
  calculateICMPressure,
} from '../src/engines/ICMCalculator.js';
import { evaluateTrainingSpotWithHorseBrain } from '../src/lib/training/horseBrainTrainingAdapter.js';
import {
  pioV31ComboIndex,
  PIO_V31_COMBO_COUNT,
} from '../src/lib/training/pioV31Spot.mjs';
import { pioV31HoldingEquity } from '../src/lib/training/pioV31Equity.mjs';
import { buildPioV31WhyAnalysis } from '../src/lib/training/pioV31WhyEngine.mjs';
import { PIO_V31_GAME_CATALOG } from '../src/lib/training/pioV31Catalog.mjs';
import {
  MULTI_STACK_PROFILES,
  getMultiStackHandFrequencies,
} from '../src/lib/training/multiStackPreflopRanges.mjs';
import { formatCoachDossierCsv } from '../src/lib/training/wave9Logic.mjs';

const ROOT = process.cwd();
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('1. HARDENING LAW: DifficultyEngine fixes inverted removeTrivialFolds, scoreMultiplier classification, and engine-vocabulary standard', () => {
  // (a) removeTrivialFolds removes 100% trivial folds and keeps close/non-trivial folds
  const filtered = filterScenarios(
    [
      { id: 'trivial-fold', correctAction: 'fold', strategy: { frequency: 1.0 } },
      { id: 'close-fold', correctAction: 'fold', strategy: { frequency: 0.55 } },
      { id: 'value-bet', correctAction: 'bet', strategy: { frequency: 0.9 } },
    ],
    { removeTrivialFolds: true },
  );
  assert.ok(!filtered.some((s) => s.id === 'trivial-fold'), '100% trivial fold must be removed');
  assert.ok(filtered.some((s) => s.id === 'close-fold'), 'close 55% fold must be kept');

  // (b) 100% GTO play in SIMPLE (0.8x) stays best/correct (never downgraded to inaccuracy)
  const simplePerfect = calculateDifficultyScore(100, DIFFICULTY.SIMPLE, { timeSeconds: 5 });
  assert.ok(['best', 'correct'].includes(simplePerfect.classification), `100% GTO in SIMPLE must not downgrade (got ${simplePerfect.classification})`);

  // (c) 60-score inaccuracy in STANDARD (1.5x) must NOT inflate to correct/best
  const standardInacc = calculateDifficultyScore(60, DIFFICULTY.STANDARD, { timeSeconds: 10 });
  assert.notEqual(standardInacc.classification, 'best');
  assert.notEqual(standardInacc.classification, 'correct');

  // (d) Engine-vocabulary standard must not downgrade to grouped
  assert.equal(toEngineDifficulty(DIFFICULTY.STANDARD, { vocabulary: 'engine' }), DIFFICULTY.STANDARD);
  assert.equal(typeof DifficultyEngine.toEngineDifficulty, 'function');
});

test('2. HARDENING LAW: ICMCalculator uses fast exact bitmask DP (n<=12), Monte-Carlo (n>12), and targets covering opponent stack', () => {
  const payouts = [500, 300, 200];
  const stacks12 = [4000, 3500, 3000, 2800, 2500, 2200, 2000, 1800, 1500, 1200, 1000, 800];
  const t0 = Date.now();
  const icm12 = calculateICM(stacks12, payouts);
  const elapsed = Date.now() - t0;
  assert.equal(icm12.length, 12);
  const sum12 = icm12.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum12 - 1000) < 0.05, `12-player ICM must conserve prize pool (got ${sum12})`);
  assert.ok(elapsed < 2000, `12-player bitmask DP must run fast (took ${elapsed}ms)`);

  // 14-player Monte-Carlo Malmuth-Harville conserves prize pool & gives short stack higher $/chip than big stack
  const stacks14 = [8000, 5000, 4000, 3500, 3000, 2800, 2500, 2200, 2000, 1800, 1500, 1200, 1000, 500];
  const icm14 = calculateICM(stacks14, payouts);
  const sum14 = icm14.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum14 - 1000) < 1.0, `14-player MC ICM must conserve prize pool (got ${sum14})`);
  const bigChipVal = icm14[0] / stacks14[0];
  const shortChipVal = icm14[13] / stacks14[13];
  assert.ok(shortChipVal > bigChipVal, 'ICM must give short stack strictly higher $/chip than chip leader');

  // calculateICMPressure targets covering/largest opponent rather than blindly seat 0
  const p = calculateICMPressure(2000, [200, 2000, 6000, 2500], [500, 300, 200], 4);
  assert.ok(p && Number.isFinite(p.bubbleFactor) && p.bubbleFactor >= 1);
  assert.doesNotMatch(readText('src/engines/ICMCalculator.js'), /findIndex\(\(s,\s*i\)\s*=>\s*i\s*!==\s*heroIdx/);
});

test('3. HARDENING LAW: horseBrainTrainingAdapter never open-folds Fixed-Limit nuts, anchors Fold EV to 0, and never mutates Math.random', () => {
  const src = readText('src/lib/training/horseBrainTrainingAdapter.js');
  assert.doesNotMatch(src, /Math\.random\s*=/, 'must never monkey-patch global Math.random');

  // Unopened Fixed-Limit with top set AA on A72r must NEVER emit Fold and must bet
  const flUnopened = evaluateTrainingSpotWithHorseBrain({
    variant: 'nlh',
    bettingStructure: 'fixed_limit',
    street: 'flop',
    heroPosition: 'BTN',
    heroCards: ['Ah', 'Ad'],
    boardCards: ['As', '7d', '2c'],
    potSizeBb: 6,
    facingBetBb: 0,
    effectiveStackBb: 50,
  });
  assert.ok(flUnopened && Array.isArray(flUnopened.options));
  assert.ok(!flUnopened.options.some((o) => /fold/i.test(String(o.id || o.text || ''))), 'unopened Fixed-Limit must never offer Fold');
  assert.match(String(flUnopened.recommendedAction || flUnopened.correctAnswer || ''), /bet|raise/i);

  // Facing bet: Fold EV must be strictly 0
  const facing = evaluateTrainingSpotWithHorseBrain({
    variant: 'nlh',
    bettingStructure: 'no_limit',
    street: 'flop',
    heroPosition: 'BB',
    heroCards: ['Ah', 'Ad'],
    boardCards: ['As', '7d', '2c'],
    potSizeBb: 12,
    facingBetBb: 4,
    effectiveStackBb: 100,
  });
  if (facing?.actionEVs && Object.prototype.hasOwnProperty.call(facing.actionEVs, 'fold')) {
    assert.equal(facing.actionEVs.fold, 0, 'Fold EV must always be anchored to 0.00 BB');
  }
});

test('4. HARDENING LAW: pioV31Equity & pioV31WhyEngine compute real flop equity, draw-aware range equity, unified equityBuckets & accurate EV-tolerance copy', () => {
  const heroRange = new Array(PIO_V31_COMBO_COUNT).fill(0);
  const villainRange = new Array(PIO_V31_COMBO_COUNT).fill(0);
  const frequencies = { bet_50: new Array(PIO_V31_COMBO_COUNT).fill(0), check: new Array(PIO_V31_COMBO_COUNT).fill(0) };
  const actionEvsBb = { bet_50: new Array(PIO_V31_COMBO_COUNT).fill(0), check: new Array(PIO_V31_COMBO_COUNT).fill(0) };
  const policyEvsBb = new Array(PIO_V31_COMBO_COUNT).fill(0);

  // 15-out flop combo draw 9s8s on 7s6s2h vs villain top pair As7d
  const hIdx = pioV31ComboIndex(['9s', '8s']);
  const vIdx = pioV31ComboIndex(['As', '7d']);
  heroRange[hIdx] = 1;
  villainRange[vIdx] = 1;
  frequencies.bet_50[hIdx] = 1;
  actionEvsBb.bet_50[hIdx] = 3.2;
  policyEvsBb[hIdx] = 3.2;

  const flopRead = {
    ok: true,
    spot: {
      id: 'synth-flop-draw',
      scenarioHash: 'v31:synth:flop-draw',
      street: 'flop',
      board: ['7s', '6s', '2h'],
      heroPosition: 'BTN',
      villainPosition: 'BB',
      potBb: 6,
      toCallBb: 0,
      heroStackBb: 97,
      villainStackBb: 97,
      effectiveStackBb: 100,
      actions: [{ code: 'bet_50' }, { code: 'check' }],
    },
    node: {
      action_specs: {
        bet_50: { family: 'bet', label: 'Bet 50%', size_chips: 300 },
        check: { family: 'check', label: 'Check' },
      },
      frequencies,
      action_evs_bb: actionEvsBb,
      policy_evs_bb: policyEvsBb,
      solver_ranges: { OOP: heroRange, IP: villainRange },
      complete_public_state: {
        chips_per_bb: 100,
        pot_chips: 600,
        acting_solver_player: 0,
        contributions_chips: [0, 0],
        stacks_chips: [9700, 9700],
        positions: ['BTN', 'BB'],
      },
    },
    heroRange,
    villainRange,
  };

  const flopEq = pioV31HoldingEquity(flopRead, ['9s', '8s']);
  assert.ok(flopEq && flopEq.street === 'flop', 'pioV31HoldingEquity must return non-null equity on flop');
  assert.ok(flopEq.equity > 0.45, `15-out combo draw 9s8s vs As7d must have >45% flop equity (got ${flopEq.equity})`);

  const why = buildPioV31WhyAnalysis(flopRead, ['9s', '8s']);
  assert.ok(Array.isArray(why.equityBuckets) && why.equityBuckets.length === 5, 'equityBuckets must be unified 5-element array on flop');
  assert.ok(why.oopVsIpComparison && Array.isArray(why.oopVsIpComparison.equityBuckets), 'oopVsIpComparison must be populated');
  assert.ok(why.rangeAdvantage.heroRangeEquityPct > 35, `combo draw range equity must not collapse to 5% air (got ${why.rangeAdvantage.heroRangeEquityPct}%)`);

  const qSrc = readText('src/lib/training/pioV31Question.mjs');
  assert.doesNotMatch(qSrc, /takes at least 20% of the time is graded as best/);
});

test('5. HARDENING LAW: V31 catalog clusters differentiated, full 9-max preflop positions, CSV null EV honesty, multiway chart matcher & real UPI worker', () => {
  const sigs = new Map();
  for (const id of ['cash-021', 'hand-lab', 'mixed-strategy-lab', 'adv-007', 'adv-008', 'adv-009', 'adv-003', 'adv-015', 'adv-016']) {
    const spec = PIO_V31_GAME_CATALOG[id];
    assert.ok(spec, `${id} must exist in PIO_V31_GAME_CATALOG`);
    const sig = JSON.stringify({ f: spec.formats || ['cash'], fn: spec.acceptsSpot.toString().replace(/\s+/g, ' ') });
    assert.ok(!sigs.has(sig), `V31 game ${id} shares duplicate filter with ${sigs.get(sig)}`);
    sigs.set(sig, id);
  }

  const live9 = MULTI_STACK_PROFILES.cash_9max_live_200;
  for (const seat of ['UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN', 'SB']) {
    assert.ok(live9.positionsByScenario.rfi.includes(seat), `cash_9max_live_200 must include ${seat}`);
    const aa = getMultiStackHandFrequencies(live9, 'rfi', seat, 'AA');
    assert.equal(aa.fold, 0);
  }

  const csv = formatCoachDossierCsv({
    gameId: 'cash-002',
    hands: [
      { street: 'flop', heroPosition: 'BTN', chosenAction: 'bet', bestAction: 'bet', correct: true, evLossBb: null },
      { street: 'turn', heroPosition: 'BTN', chosenAction: 'check', bestAction: 'check', correct: true, evLossBb: 0 },
    ],
  });
  const lines = csv.trim().split('\n');
  assert.match(lines[1], /,YES,,,/, 'null evLossBb must serialize as empty cell, not 0.00');
  assert.doesNotMatch(lines[1], /0\.00/, 'null evLossBb must not emit 0.00');
  assert.match(lines[2], /,YES,0\.00,/, 'measured 0 evLossBb must serialize as 0.00');

  assert.match(readText('src/lib/training/directSolverMatcher.mjs'), /_push|_raise/);
  const pyWorker = readText('scripts/solver/run_custom_solve_queue.py');
  assert.match(pyWorker, /pio_upi/);
  assert.match(pyWorker, /build_tree|setup_commands/);
  assert.doesNotMatch(pyWorker, /"updated_at"/);
  assert.doesNotMatch(pyWorker, /"status":\s*"solving"/);
});

test('6. HARDENING LAW: Zero select(*) and zero .single() across all 77 pages/api/training/** routes + Server-Timing, anti-cheat & live SM-2', () => {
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
  assert.ok(files.length >= 70);
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    const rel = path.relative(ROOT, f);
    assert.doesNotMatch(src, /\.select\(\s*['"]\*(?:\s*,|['"])/, `${rel} must not use select('*')`);
    assert.doesNotMatch(src, /\.single\(\)/, `${rel} must use .maybeSingle(), never .single()`);
  }

  for (const rel of ['pages/api/training/get-question.js', 'pages/api/training/batch-preload.js']) {
    const src = readText(rel);
    assert.match(src, /loadDeterministicGTOEngine/, `${rel} must lazy-load DeterministicGTOEngine off V31 hot path`);
    assert.match(src, /Server-Timing/, `${rel} must emit Server-Timing header`);
  }

  assert.match(readText('pages/api/training/record-question.js'), /300000/);
  assert.match(readText('pages/api/training/browse-solutions.js'), /removeHeader\('Vary'\)/);
  assert.doesNotMatch(readText('pages/api/training/smart-practice.js'), /\.from\(\s*['"]training_spaced_repetition['"]\s*\)/);
  assert.match(readText('pages/api/training/pvp-match.js'), /PVP_VERIFIED_ATTEMPT_REQUIRED/);
  assert.match(readText('pages/api/training/pvp-match.js'), /from\('profiles'\)/);
  assert.match(readText('pages/api/training/health.js'), /customSolveQueueStalled/);
  assert.match(readText('pages/api/training/next-street.js'), /resolveV31NextStreetContinuation/);
});

test('7. HARDENING LAW: Arena performance (React.memo restored, lazy PostSessionReviewScreen & toolbox), inline linked nodes, a11y & Multi-Table fix', async () => {
  const hookSrc = readText('src/hooks/useGTOTrainer.js');
  assert.match(hookSrc, /loadLinkedNodeInline/);
  assert.match(hookSrc, /pvpMatchCode/);
  assert.match(hookSrc, /postAnswerInsightsRef.current = createServerFeedbackOnlyInsightBoundary\(\)/);
  assert.doesNotMatch(hookSrc, /(?:from\s*|import\s*\()[\"'][^\"']*(?:DeterministicGTOEngine|QuestionEngine|PostAnswerInsights)/,
    'the Arena hook must not import a question generator or heuristic grading engine');
  assert.match(hookSrc, /const unavailable = \(\) => null/,
    'unsupported local insights must remain unavailable instead of computing advice');

  const arenaSrc = readText('src/components/training/GodModeArena.jsx');
  assert.match(arenaSrc, /import\('\.\/arena\/PostSessionReviewScreen'\)/);
  assert.match(arenaSrc, /aria-live="polite"/);
  assert.match(arenaSrc, /onNavigateLinkedNodeInline/);

  const tableSrc = readText('src/components/training/games/UniversalDynamicTable.jsx');
  assert.match(tableSrc, /studyToolboxOpen/);
  assert.match(tableSrc, /aria-live="polite"/);
  assert.match(tableSrc, /ResizeObserver/);
  assert.match(tableSrc, /onHighlightHandClass/);
  // Fold Protection must ONLY intercept when an actual free Check option is on the action bar
  assert.match(tableSrc, /hasFreeCheckOption\s*&&\s*Boolean\(foldProtectionCheck\?\.shouldIntercept\)/);
  assert.doesNotMatch(tableSrc, /heroStrength\s*>=\s*0\.7/);

  const parityMod = await import('../src/lib/training/clubArenaTableParity.js');
  assert.equal(
    parityMod.shouldInterceptFreeCheckFold({ actionType: 'fold', toCallBb: 0, foldProtectionEnabled: true, hasFreeCheckOption: false }).shouldIntercept,
    false,
    'Push/Fold or unopened preflop without a Check option must never intercept a legitimate Fold click',
  );
  assert.equal(
    parityMod.shouldInterceptFreeCheckFold({ actionType: 'fold', toCallBb: 0, foldProtectionEnabled: true, hasFreeCheckOption: true }).shouldIntercept,
    true,
    'Free check spots with an explicit Check option must still protect against accidental Fold',
  );

  assert.match(readText('src/components/training/games/ArenaRangeMatrixOverlay.jsx'), /data-oop-ip-compare-tab="true"/);
  assert.match(readText('src/components/training/games/ArenaTrustAndJarvisDrawer.jsx'), /role="region"/);
  assert.match(readText('src/components/training/games/ArenaTrustAndJarvisDrawer.jsx'), /onHighlightHandClass/);
  assert.match(readText('pages/hub/training/arena/[gameId].js'), /NODE_ENV !== 'production'/);
  assert.doesNotMatch(readText('pages/hub/training/multi-table.js'), /scale\(0\.85\)/);
  assert.match(readText('src/hooks/useSpacedRepetition.js'), /clubArenaLeaks/);
});

test('8. HARDENING LAW: Flagship UI upgrades, Offline Study Pack, Bulk Importer, Coach Assignments, Academy/Venue Flywheel & E2E strict locator', () => {
  const spotLab = readText('pages/hub/training/spot-lab.js');
  assert.match(spotLab, /data-paint-diff-legend="true"/);
  assert.match(spotLab, /data-nodelock-delta-matrix="true"/);
  assert.match(spotLab, /data-runout-13x4-heatmap="true"/);
  assert.match(spotLab, /data-drill-spot-in-arena="true"/);

  assert.match(readText('pages/hub/training/aggregate.js'), /data-aggregate-explorer="true"/);
  assert.match(readText('pages/hub/training/solutions.js'), /data-solutions-open-spot-lab="true"/);
  assert.match(readText('pages/hub/training/solutions.js'), /data-solutions-drill-arena="true"/);

  const diag = readText('pages/hub/training/diagnostic.js');
  assert.match(diag, /data-diagnostic-radar="true"/);
  assert.match(diag, /data-diagnostic-gauntlet-cta="true"/);
  assert.match(diag, /data-drill-sm2-leaks="true"/);

  assert.match(readText('pages/hub/training/pvp-lobby.js'), /data-blitz-instant-rematch="true"/);
  assert.match(readText('pages/hub/training/hand-history-upload.js'), /data-generate-leak-drill-pack="true"/);
  assert.match(readText('pages/hub/training/live-hud-sync.js'), /data-open-spot-lab-audit="true"/);
  assert.match(readText('src/components/personal-assistant/LiveSpotQuickEntry.jsx'), /data-open-spot-lab-audit="true"/);
  assert.match(readText('pages/hub/training/gto-preloader.js'), /data-offline-study-pack="true"/);
  assert.match(readText('pages/hub/training.js'), /SmartPracticeBanner/);
  assert.match(readText('pages/hub/training/study-group.js'), /data-coach-assignments="true"/);
  assert.doesNotMatch(readText('pages/hub/training/academy/[phaseId]/[courseId].js'), /data-academy-spot-lab-bridge="true"/);
  assert.match(readText('src/components/training/PreSessionWarmupCard.jsx'), /venueName/);
  for (const path of ['pages/hub/video-library.js', 'pages/hub/reels.js']) {
    const source = readText(path);
    assert.match(source, /No Matching Drill Is Available/);
    assert.match(source, /autoLaunch=/);
    assert.doesNotMatch(source, /107 Training Games/);
  }
  if (fs.existsSync(path.join(ROOT, 'e2e/training-wave9-interactive.spec.ts'))) {
    assert.match(readText('e2e/training-wave9-interactive.spec.ts'), /exact:\s*true/);
  }

  // Zero banned purple/gold/amber hexes across Wave 11-12 upgraded UI files
  const bannedColorRe = /#(?:7c3aed|a855f7|8b5cf6|c084fc|d946ef|ec4899|fbbf24|f59e0b|eab308|d97706)|rgba\(\s*(?:124,\s*58,\s*237|168,\s*85,\s*247|251,\s*191,\s*36|245,\s*158,\s*11)/i;
  for (const rel of [
    'pages/hub/training/aggregate.js',
    'pages/hub/training/spot-lab.js',
    'pages/hub/training/diagnostic.js',
    'src/components/training/games/ArenaRangeMatrixOverlay.jsx',
    'src/components/training/games/ArenaTrustAndJarvisDrawer.jsx',
    'src/components/training/arena/PostSessionReviewScreen.jsx',
  ]) {
    assert.doesNotMatch(readText(rel), bannedColorRe, `${rel} must not contain banned purple/gold/amber colors`);
  }
});


test('fold protection recognizes controls without treating preflop quiz prose as a poker action', async () => {
  const { getExplicitPassiveTrainingAction } = await import('../src/lib/training/clubArenaTableParity.js');
  assert.equal(getExplicitPassiveTrainingAction({ id: 'd', text: 'Making the first voluntary raise after action folds to you' }), null);
  assert.equal(getExplicitPassiveTrainingAction({ id: 'b', text: 'Betting the Turn after the preflop aggressor checks back the Flop' }), null);
  assert.equal(getExplicitPassiveTrainingAction({ id: 'a', text: 'Checking, facing a bet, and then raising on the same street' }), null);
  assert.equal(getExplicitPassiveTrainingAction({ id: 'f', text: 'Fold' }), 'fold');
  assert.equal(getExplicitPassiveTrainingAction({ id: 'x', text: 'Check (Free)' }), 'check');
  assert.equal(getExplicitPassiveTrainingAction('Check Back'), 'check');
});
