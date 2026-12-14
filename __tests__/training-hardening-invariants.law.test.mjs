/**
 * TRAINING HARDENING INVARIANTS (LAW TEST)
 * -----------------------------------------------------------------------------
 * Permanent regression guards for every root-cause bug caught and hard-coded in
 * the Training Games truth-and-solver hardening waves (PRs #3408, #3511, #3513,
 * #3515, and the Wave 4 forensic audit):
 *
 *   1. Single canonical PLO4 game list (DEFAULT_PLO4_GAME_IDS): no duplicated
 *      hardcoded arrays, and no NLH PioSOLVER catalog game (e.g. cash-015
 *      Overbetting) may ever be forced to PLO4.
 *   2. Audited tournament chart cache parity: every audited tournament BBA
 *      family in CHART_GAME_TYPES (including Tournament_6max_pko_bba) passes
 *      isAuditedTournamentChartScenarioHash; legacy no-ante Tournament fails;
 *      both batch-preload and get-question filter ICMIZER caches to
 *      CHART_AUDITED and never demand horse-brain telemetry on CHART questions.
 *   3. cacheContract.filterCachedRowsForGame fails closed on chartGameType,
 *      stackDepth bounds, chartNodes, and chartPositions.
 *   4. 107-game cross-file config parity across TRAINING_LIBRARY, GAME_CONFIGS,
 *      PLAYER_COUNT_MAP, and PIOQueryService, plus case-insensitive
 *      getStackDepthNumber('200BB' / '40BB' / '6-12BB').
 *   5. Prior production incident guards stay locked: no EVLossTicker overlay,
 *      1 BB tournament ante contract, percentage-safe explanationMatchesScenario,
 *      and Postgres ICM EV grading parity.
 *
 * Run: node --test __tests__/training-hardening-invariants.law.test.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { ROOT, load } from '../tests/helpers/trainingBatchPreloadHarness.mjs';

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const { TRAINING_LIBRARY } = await load('src/data/TRAINING_LIBRARY.js');
const { GAME_CONFIGS, getStackDepthNumber } = await load('src/config/gameConfigs.js');
const { PLAYER_COUNT_MAP, getPlayerCount } = await load('src/data/PLAYER_COUNT_MAP.js');
const { pioQueryService } = await load('src/services/PIOQueryService.js');
const { PIO_V31_CATALOG_GAME_IDS } = await load('src/lib/training/pioV31GameIds.mjs');
const {
  DEFAULT_PLO4_GAME_IDS,
  isDefaultPlo4Game,
  resolvePresetForGame,
} = await load('src/lib/training/trainingPresets.mjs');
const {
  AUDITED_TOURNAMENT_CHART_GAME_TYPES,
  CHART_GAME_TYPES,
  TOURNAMENT_PKO_6MAX_CHART_GAME_TYPE,
} = await load('src/services/SolverPolicyService.js');
const {
  isDefaultPlo4Game: cacheDefaultsToPlo4,
  filterCachedRowsForGame,
  isAuditedTournamentChartScenarioHash,
} = await load('src/lib/training/cacheContract.mjs');

test('1. Single canonical PLO4 default list: cash-015 Overbetting is NLH everywhere', () => {
  assert.deepEqual([...DEFAULT_PLO4_GAME_IDS].sort(), ['cash-005']);
  assert.equal(isDefaultPlo4Game('cash-015'), false);
  assert.equal(isDefaultPlo4Game('cash-005'), true);
  assert.equal(isDefaultPlo4Game('mtt-018'), false);
  assert.equal(cacheDefaultsToPlo4('mtt-018'), false);
  assert.equal(cacheDefaultsToPlo4('cash-005'), true);
  assert.equal(resolvePresetForGame('mtt-018').variant, 'nlh');

  for (const gameId of PIO_V31_CATALOG_GAME_IDS) {
    assert.equal(isDefaultPlo4Game(gameId), false, `${gameId} is an NLH PioSOLVER catalog game and must not default to PLO4`);
    const preset = resolvePresetForGame(gameId);
    assert.equal(preset.variant, 'nlh', `${gameId} default preset must be NLH, got ${preset.variant}`);
  }

  for (const rel of [
    'pages/api/training/batch-preload.js',
    'pages/api/training/get-question.js',
    'src/lib/training/curatedPokerConcepts.js',
    'src/lib/training/weaknessAnalysis.mjs',
  ]) {
    const src = read(rel);
    assert.doesNotMatch(
      src,
      /\['cash-005',\s*'cash-015',\s*'mtt-018'\]/,
      `${rel} must not duplicate stale PLO4 list including cash-015`,
    );
    assert.match(src, /isDefaultPlo4Game/, `${rel} must use canonical isDefaultPlo4Game helper`);
  }
});

test('2. Audited tournament chart hash guard and API cache isolation cover PKO and BBA families', () => {
  assert.ok(AUDITED_TOURNAMENT_CHART_GAME_TYPES.includes('Tournament_bba'));
  assert.ok(AUDITED_TOURNAMENT_CHART_GAME_TYPES.includes('Tournament_3max_bba'));
  assert.ok(AUDITED_TOURNAMENT_CHART_GAME_TYPES.includes('Tournament_6max_bba'));
  assert.ok(AUDITED_TOURNAMENT_CHART_GAME_TYPES.includes('Tournament_9max_bba'));
  assert.ok(AUDITED_TOURNAMENT_CHART_GAME_TYPES.includes(TOURNAMENT_PKO_6MAX_CHART_GAME_TYPE));

  for (const gameType of AUDITED_TOURNAMENT_CHART_GAME_TYPES) {
    assert.equal(
      isAuditedTournamentChartScenarioHash(`chart|${gameType}|fold_to_hero|BTN|10`),
      true,
      `${gameType} must pass isAuditedTournamentChartScenarioHash`,
    );
  }
  // Legacy no-ante Tournament and Cash charts must be rejected for tournament BBA games.
  assert.equal(isAuditedTournamentChartScenarioHash('chart|Tournament|fold_to_hero|BTN|10'), false);
  assert.equal(isAuditedTournamentChartScenarioHash('chart|Cash|fold_to_hero|BTN|10'), false);
  assert.equal(isAuditedTournamentChartScenarioHash(''), false);

  // Every Tournament_*_bba family in CHART_GAME_TYPES must be recognized automatically.
  for (const gameType of CHART_GAME_TYPES) {
    if (gameType.startsWith('Tournament') && gameType.endsWith('_bba')) {
      assert.equal(
        isAuditedTournamentChartScenarioHash(`chart|${gameType}|utg_push|BB|8`),
        true,
        `${gameType} must not be left behind by a stale inline regex`,
      );
    }
  }

  for (const rel of ['pages/api/training/batch-preload.js', 'pages/api/training/get-question.js']) {
    const src = read(rel);
    assert.match(src, /isAuditedTournamentChartScenarioHash/, `${rel} must use shared audited tournament chart hash guard`);
    assert.match(src, /\.eq\('source_classification',\s*'CHART_AUDITED'\)/, `${rel} must isolate CHART_AUDITED rows for ICMIZER cache queries`);
    assert.doesNotMatch(src, /\/\^chart\\\|Tournament_\(\?:\\d\+max_\)\?bba\\\|\//, `${rel} must not regress to an inline regex that rejects PKO charts`);
  }

  const batchSrc = read('pages/api/training/batch-preload.js');
  assert.match(
    batchSrc,
    /requiresPkoScenarioTelemetry[\s\S]{0,200}!isChartQuestion && !q\.scenario\?\.brainEvaluation\?\.engineModule/,
    'batch-preload must not reject CHART_AUDITED PKO rows for lacking horse-brain brainEvaluation.engineModule',
  );
  assert.match(
    batchSrc,
    /seatCandidateCount\s*=\s*boundsSolvedSpotRepeats[\s\S]{0,180}capHandsPerSolvedSpot\(seatMatchedRows/,
    'batch-preload must measure seatMatchedRows AFTER capHandsPerSolvedSpot before refusing to widen validatedPioCatalog seats',
  );
});

test('3. filterCachedRowsForGame fails closed on chartGameType, stack bounds, chartNodes, and chartPositions', () => {
  const makeRow = (overrides = {}) => ({
    engine_type: 'CHART',
    question_data: {
      type: 'CHART',
      options: [{ id: 'all_in', text: 'Push All-In' }, { id: 'fold', text: 'Fold' }],
      scenario: {
        street: 'preflop',
        boardCards: [],
        chartGameType: 'Tournament_6max_pko_bba',
        chartNode: 'first_in',
        heroPosition: 'CO',
        stackDepth: 10,
        ...overrides,
      },
    },
  });

  const pkoCfg = pioQueryService.getGameConfig('mtt-005');
  assert.equal(filterCachedRowsForGame([makeRow()], pkoCfg).length, 1);
  assert.equal(filterCachedRowsForGame([makeRow({ chartGameType: 'Tournament_6max_bba' })], pkoCfg).length, 0, 'wrong chartGameType rejected');
  assert.equal(filterCachedRowsForGame([makeRow({ stackDepth: 15 })], pkoCfg).length, 0, 'out-of-range stack rejected');

  const anteCfg = pioQueryService.getGameConfig('mtt-011');
  assert.equal(filterCachedRowsForGame([makeRow({ chartGameType: 'Tournament_9max_bba', heroPosition: 'BTN', stackDepth: 10 })], anteCfg).length, 1);
  assert.equal(filterCachedRowsForGame([makeRow({ chartGameType: 'Tournament_9max_bba', heroPosition: 'UTG', stackDepth: 10 })], anteCfg).length, 0, 'early seat rejected for mtt-011');
  assert.equal(filterCachedRowsForGame([makeRow({ chartGameType: 'Tournament_9max_bba', heroPosition: 'BB', chartNode: 'facing_jam', stackDepth: 10 })], anteCfg).length, 0, 'facing_jam rejected for first_in game');
});

test('4. 107-game cross-file config parity and case-insensitive getStackDepthNumber', () => {
  assert.equal(getStackDepthNumber('200BB'), 200);
  assert.equal(getStackDepthNumber('40BB'), 40);
  assert.equal(getStackDepthNumber('6-12BB'), 9);
  assert.equal(getStackDepthNumber('8-13BB'), 10);
  assert.equal(getStackDepthNumber('100bb'), 100);
  assert.equal(getStackDepthNumber(''), 100);

  assert.equal(TRAINING_LIBRARY.length, 107);
  for (const game of TRAINING_LIBRARY) {
    const id = game.id;
    const gc = GAME_CONFIGS[id];
    const pc = PLAYER_COUNT_MAP[id];
    const pio = pioQueryService.getGameConfig(id);
    assert.ok(gc, `${id} missing from GAME_CONFIGS`);
    assert.notEqual(pc, undefined, `${id} missing from PLAYER_COUNT_MAP`);
    assert.ok(pio, `${id} missing from PIOQueryService`);
    assert.equal(gc.players, pc, `${id}: GAME_CONFIGS.players (${gc.players}) !== PLAYER_COUNT_MAP (${pc})`);
    assert.equal(getPlayerCount(id), pc, `${id}: getPlayerCount drifted from PLAYER_COUNT_MAP`);

    const expectedEngine = pio.sourceOfTruth === 'ICMIZER' ? 'CHART' : pio.sourceOfTruth === 'SCENARIO' ? 'SCENARIO' : 'PIO';
    assert.equal(gc.engine, expectedEngine, `${id}: GAME_CONFIGS.engine (${gc.engine}) !== PIOQueryService (${pio.sourceOfTruth})`);

    if (pio.validatedPioCatalog === true) {
      assert.notEqual(
        pio.pioStreet,
        'preflop',
        `${id}: validated PioSOLVER postflop catalog game must not declare pioStreet: 'preflop' (routes away from SOLVER_EXACT cache)`,
      );
    }

    if (pio.sourceOfTruth === 'ICMIZER') {
      const expectedStack = `${pio.chartMinStack}-${pio.chartMaxStack}BB`;
      assert.equal(gc.stackDepth, expectedStack, `${id}: GAME_CONFIGS.stackDepth (${gc.stackDepth}) !== ${expectedStack}`);
    }
    const parsedDepth = getStackDepthNumber(gc.stackDepth);
    assert.ok(Number.isFinite(parsedDepth) && parsedDepth >= 2 && parsedDepth <= 250, `${id}: unparseable stackDepth ${gc.stackDepth}`);
  }

  // Typo guard: spins-006 must use "Limp", never "Limb".
  const spins006 = TRAINING_LIBRARY.find((g) => g.id === 'spins-006');
  assert.equal(spins006?.name, 'Limp-Raise Math');
  assert.equal(spins006?.legacyName, 'Limp Trap');
});

test('5. Prior production incident fixes remain hard-coded and cannot regress', () => {
  const tableSrc = read('src/components/training/games/UniversalDynamicTable.jsx');
  assert.doesNotMatch(tableSrc, /<EVLossTicker\b/, 'legacy overlapping EVLossTicker must never return');
  assert.match(tableSrc, /\(\?!\[\.\\d%\]\)/, 'explanationMatchesScenario must ignore percentage tokens like 95%');

  const potMathSrc = read('src/components/training/games/potMath.js');
  assert.match(potMathSrc, /TOURNAMENT_BB_ANTE\s*=\s*1/, '1 BB tournament big-blind ante contract must remain hard-coded');

  const icmMigration = read('supabase/migrations/20261202020000_training_icm_ev_grade_parity.sql');
  assert.match(icmMigration, /tournamentUtilityEv/, 'Postgres training grader must retain ICM tournamentUtilityEv parity');
});
