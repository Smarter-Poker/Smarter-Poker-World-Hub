// A solved row's spot type is read from its recorded solver node, not from a
// token in its scenario hash. A verified catalog hash names no spot type
// (hu_cash_BTN_100bb_2c4c7c), so the old hash-only gate matched nothing and
// the two verified spots could not be dealt by any game. Pure rule tests; the
// engine and route behaviour is in training-solved-spots-are-reachable.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_HANDS_PER_SOLVED_SPOT_PER_BATCH,
  SMALL_SOLVER_POOL_MAX_BATCH_SHARE,
  SOLVER_SPOT_TYPE_HASH_PATTERNS,
  STANDARD_BATCH_QUESTIONS,
  capHandsPerSolvedSpot,
  deriveSolverSpotTypes,
  filterSolverRowsBySpotTypes,
  knownSolverSpotTypes,
  solvedSpotKeyOfQuestion,
  solverPoolFillsABatch,
  solverQuestionBudget,
  solverRowMatchesSpotTypes,
} from '../src/lib/training/solverSpotTypes.mjs';

// The two catalog rows as the serving catalog returns them (matrix trimmed to
// the fields the rule reads; values read from production 2026-11-29).
const FLOP = Object.freeze({
  id: '2d7b403c-e4d3-4c20-bff8-ed5db7ecb50a',
  scenario_hash: 'hu_cash_BTN_100bb_2c4c7c',
  game_type: 'hu_cash',
  stack_depth: 100,
  street: 'flop',
  strategy_matrix_v2: { node: 'r:0:c', hero: 'IP', street: 'flop', position: 'BTN', tree_geometry: 'srp_parameterized_four_action_v3' },
});
const TURN = Object.freeze({
  id: '21d75135-faa8-4c0d-acbe-91b55c98daf0',
  scenario_hash: 'turn_hu_cash_BTN_100bb_2c4c7c2d',
  game_type: 'hu_cash',
  stack_depth: 100,
  street: 'turn',
  strategy_matrix_v2: { node: 'r:0:c:b412:c:2d:c', hero: 'IP', street: 'turn', position: 'BTN', tree_geometry: 'srp_parameterized_four_action_v3' },
});
const withMatrix = (row, patch) => ({ ...row, strategy_matrix_v2: { ...row.strategy_matrix_v2, ...patch } });

test('the two verified catalog rows are a continuation bet and a turn barrel', () => {
  assert.deepEqual(deriveSolverSpotTypes(FLOP), ['cbet']);
  assert.deepEqual(deriveSolverSpotTypes(TURN), ['turn_barrel']);
  // Neither hash names a spot type: this is why no game could reach them.
  for (const row of [FLOP, TURN]) {
    for (const [type, pattern] of Object.entries(SOLVER_SPOT_TYPE_HASH_PATTERNS)) {
      assert.equal(pattern.test(row.scenario_hash), false, `${row.scenario_hash} must not match ${type} by hash`);
    }
  }
});

test('the rule reads the engine scenario shape and the catalog mirror shape too', () => {
  // DeterministicGTOEngine.fetchSolverPool: metadata spread, a normalized
  // matrix (which drops tree_geometry) and the source matrix on the record.
  const { tree_geometry: dropped, ...normalized } = FLOP.strategy_matrix_v2;
  assert.equal(dropped, 'srp_parameterized_four_action_v3');
  assert.deepEqual(deriveSolverSpotTypes({
    scenario_hash: FLOP.scenario_hash, game_type: 'hu_cash', street: 'flop',
    strategy_matrix_v2: null, strategy_matrix: normalized,
    __solverPolicyRecord: { sourceV2: { ...FLOP.strategy_matrix_v2 } },
  }), ['cbet']);
  // Without the source matrix the single-raised-pot proof is missing: untyped.
  assert.deepEqual(deriveSolverSpotTypes({
    scenario_hash: FLOP.scenario_hash, game_type: 'hu_cash', street: 'flop',
    strategy_matrix_v2: null, strategy_matrix: normalized,
  }), []);
  // gameAnswerSource VERIFIED_SOLVER_CATALOG_SPOTS entries.
  assert.deepEqual(deriveSolverSpotTypes({
    gameType: 'hu_cash', street: 'turn', scenarioHash: TURN.scenario_hash,
    node: 'r:0:c:b412:c:2d:c', hero: 'IP', treeGeometry: 'srp_parameterized_four_action_v3',
  }), ['turn_barrel']);
});

test('only proven shapes are typed; everything else has no derived type', () => {
  const untyped = [
    withMatrix(FLOP, { node: undefined }),
    withMatrix(FLOP, { node: '' }),
    withMatrix(FLOP, { node: 'r:0' }), // big blind first to act
    withMatrix(FLOP, { node: 'r:0', hero: 'OOP' }),
    withMatrix(FLOP, { hero: 'OOP' }),
    withMatrix(FLOP, { hero: undefined }),
    withMatrix(FLOP, { node: 'r:0:b182' }), // facing a lead
    withMatrix(FLOP, { node: 'r:0:c:b182' }),
    withMatrix(FLOP, { node: 'x:0:c' }),
    withMatrix(FLOP, { node: 'r:1:c' }),
    withMatrix(FLOP, { tree_geometry: '3bet_pot_v1' }),
    withMatrix(FLOP, { tree_geometry: undefined }),
    { ...FLOP, game_type: 'postflop_complete' }, // in position may be a cold caller
    { ...FLOP, game_type: undefined },
    { ...FLOP, street: 'turn' }, // street and node disagree
    withMatrix(TURN, { node: 'r:0:c:c:2d:c' }), // flop checked through: a delayed bet, not a barrel
    withMatrix(TURN, { node: 'r:0:c:b412:c:2d' }), // big blind to act
    withMatrix(TURN, { node: 'r:0:c:b412:c:2d:b500' }), // facing a turn lead
    withMatrix(TURN, { node: 'r:0:c:b412:c:xx:c' }),
    withMatrix(TURN, { node: 'r:0:c:b412:b1200:c:2d:c' }),
    withMatrix(TURN, { node: 'r:0:c:b0:c:2d:c' }),
    { ...TURN, street: 'flop' },
    { ...TURN, street: 'river' },
    null,
    undefined,
    {},
  ];
  for (const row of untyped) {
    assert.deepEqual(deriveSolverSpotTypes(row), [], JSON.stringify(row)?.slice(0, 160));
  }
});

test('a game gets only the rows its spot types name, and fails closed when none match', () => {
  const pool = [FLOP, TURN];
  assert.deepEqual(filterSolverRowsBySpotTypes(pool, ['rfi', 'bb_defense', 'cbet']), [FLOP]);
  assert.deepEqual(filterSolverRowsBySpotTypes(pool, ['bb_defense', 'cold_call', 'turn_barrel', 'river_value']), [TURN]);
  assert.deepEqual(filterSolverRowsBySpotTypes(pool, ['cbet', 'turn_barrel']), pool);
  for (const spotTypes of [['rfi'], ['bb_defense', 'check_raise'], ['vs3bet', '4bet'], ['river_value', 'river_bluff'], ['squeeze']]) {
    assert.equal(filterSolverRowsBySpotTypes(pool, spotTypes), null, spotTypes.join(','));
  }
  assert.equal(filterSolverRowsBySpotTypes([], ['cbet']), null);
  assert.equal(filterSolverRowsBySpotTypes(null, ['cbet']), null);
  // No known spot type requested: no gate, exactly as before.
  assert.deepEqual(filterSolverRowsBySpotTypes(pool, []), pool);
  assert.deepEqual(filterSolverRowsBySpotTypes(pool, undefined), pool);
  assert.deepEqual(filterSolverRowsBySpotTypes(pool, ['river_bluff_catcher']), pool);
  assert.deepEqual(knownSolverSpotTypes(['cbet', 'river_bluff_catcher', 'toString']), ['cbet']);
  // An unknown name beside a known one does not open the gate.
  assert.equal(filterSolverRowsBySpotTypes(pool, ['rfi', 'river_bluff_catcher']), null);
});

test('a legacy hash that names its spot type still matches', () => {
  const legacy = { scenario_hash: 'hu_cash_btn_cbet_100bb_as7d2c', game_type: 'hu_cash', street: 'flop' };
  assert.equal(solverRowMatchesSpotTypes(legacy, ['cbet']), true);
  assert.equal(solverRowMatchesSpotTypes(legacy, ['turn_barrel']), false);
  assert.equal(solverRowMatchesSpotTypes({ scenario_hash: 'river_hu_cash_BB_200bb_AsKdQcJh2s' }, ['river_bluff']), true);
  assert.equal(solverRowMatchesSpotTypes(FLOP, ['turn_barrel']), false);
  assert.equal(solverRowMatchesSpotTypes(TURN, ['cbet']), false);
});

test('a small pool is budgeted: two spots are never most of a batch', () => {
  assert.equal(MAX_HANDS_PER_SOLVED_SPOT_PER_BATCH, 3);
  assert.equal(STANDARD_BATCH_QUESTIONS, 20);
  assert.ok(SMALL_SOLVER_POOL_MAX_BATCH_SHARE < 0.5);
  assert.equal(solverPoolFillsABatch(1), false);
  assert.equal(solverPoolFillsABatch(2), false);
  assert.equal(solverPoolFillsABatch(6), false);
  assert.equal(solverPoolFillsABatch(7), true);
  assert.equal(solverPoolFillsABatch(NaN), false);
  for (const spots of [1, 2, 6]) {
    for (const count of [4, 10, 20, 25, 40, 100]) {
      const budget = solverQuestionBudget(count, spots);
      assert.ok(budget >= 1, `${count}/${spots}`);
      assert.ok(budget <= count * SMALL_SOLVER_POOL_MAX_BATCH_SHARE + 1e-9, `${count}/${spots} -> ${budget}`);
    }
  }
  assert.equal(solverQuestionBudget(20, 2), 6);
  assert.equal(solverQuestionBudget(40, 2), 12);
  // A single-question request rolls for it, so repeated requests keep the share.
  assert.equal(solverQuestionBudget(1, 2, 0.29), 1);
  assert.equal(solverQuestionBudget(1, 2, 0.31), 0);
  assert.equal(solverQuestionBudget(3, 2, 0.89), 1);
  assert.equal(solverQuestionBudget(3, 2, 0.91), 0);
  let dealt = 0;
  for (let i = 0; i < 1000; i += 1) dealt += solverQuestionBudget(1, 2, (i + 0.5) / 1000);
  assert.equal(dealt, 300);
  // A pool that fills a batch is not limited.
  assert.equal(solverQuestionBudget(20, 7), 20);
  assert.equal(solverQuestionBudget(40, 50), 40);
  assert.equal(solverQuestionBudget(0, 2), 0);
  assert.equal(solverQuestionBudget(-5, 2), 0);
});

test('at most three hands of one solved spot survive, and nothing else is dropped', () => {
  const solver = (hash, hand) => ({ id: `pio_${hash}_${hand}`, source: 'DETERMINISTIC_SOLVER', scenario: { scenarioHash: hash } });
  const concept = (n) => ({ id: `curated_${n}`, source: 'CURATED_SCENARIO', scenario: { spotType: 'cbet' } });
  const chart = (n) => ({ id: `chart_${n}`, source: 'CHART', scenario: { chartScenarioHash: 'chart|x', scenarioHash: 'chart|x' } });
  const items = [
    solver('A', 1), concept(1), solver('A', 2), solver('B', 1), solver('A', 3), chart(1),
    solver('A', 4), solver('A', 5), concept(2), solver('B', 2), chart(2), chart(3), chart(4), chart(5),
    solver('B', 3), solver('B', 4), concept(3), { id: 'bare' }, null,
  ];
  const kept = capHandsPerSolvedSpot(items);
  assert.deepEqual(kept.filter(Boolean).map((q) => q.id), [
    'pio_A_1', 'curated_1', 'pio_A_2', 'pio_B_1', 'pio_A_3', 'chart_1',
    'curated_2', 'pio_B_2', 'chart_2', 'chart_3', 'chart_4', 'chart_5',
    'pio_B_3', 'curated_3', 'bare',
  ]);
  assert.equal(kept.length, 16); // the null passes through untouched as well
  // Cache rows carry the question under question_data.
  const rows = items.filter(Boolean).map((question_data) => ({ question_data }));
  const keptRows = capHandsPerSolvedSpot(rows, { questionOf: (row) => row.question_data });
  assert.equal(keptRows.filter((row) => row.question_data.id.startsWith('pio_A_')).length, 3);
  assert.equal(keptRows.filter((row) => row.question_data.id.startsWith('pio_B_')).length, 3);
  assert.equal(keptRows.filter((row) => row.question_data.id.startsWith('chart_')).length, 5);
  // The key is case-insensitive and only a solver-row question has one.
  assert.equal(solvedSpotKeyOfQuestion(solver('Hu_Cash_BTN', 1)), 'hu_cash_btn');
  assert.equal(solvedSpotKeyOfQuestion(chart(1)), '');
  assert.equal(solvedSpotKeyOfQuestion(concept(1)), '');
  assert.equal(solvedSpotKeyOfQuestion(null), '');
  assert.deepEqual(capHandsPerSolvedSpot(null), []);
  assert.equal(capHandsPerSolvedSpot([solver('A', 1), solver('A', 2)], { max: 1 }).length, 1);
});
