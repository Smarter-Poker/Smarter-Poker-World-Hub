/**
 * THE EARLY SEATS AT VERY SHORT STACKS (UTG to HJ, nine-handed, 2 to 8 BB).
 *
 * tests/fixtures/training-early-seat-chart-rows.json holds the rows of the
 * early-seat chart migration exactly as it stores them (built by
 * scripts/nash-pushfold/build_early_seats_migration.py --fixture from
 * nway_charts.json; chart ids made up). This file checks the solver output
 * meets the standard its rows claim, and runs the rows through the shipped
 * code: the row validator of SolverPolicyService and the real
 * DeterministicGTOEngine dealing for Chip & Chair (mtt-016, 2 to 6 BB).
 *
 * Nothing here touches a database; the rows come from the fixture through the
 * engine's documented chartRowReader.
 *
 * Run: node --test __tests__/training-early-seat-short-stack-charts.test.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { ROOT, load } from '../tests/helpers/trainingBatchPreloadHarness.mjs';
import { promptOpenerSeat } from '../e2e/fixtures/trainingPushfoldLiveGuard.mjs';

const { DeterministicGTOEngine } = await load('src/engines/DeterministicGTOEngine.js');
const { applyDeterministicEnginePatches } = await load('src/engines/deterministicEnginePatches.js');
const { SolverPolicyService, assertValidChartPolicyRow, chartJamOpenerSeat } = await load('src/services/SolverPolicyService.js');
const { pioQueryService } = await load('src/services/PIOQueryService.js');

const ROWS = JSON.parse(fs.readFileSync(
  path.join(ROOT, 'tests/fixtures/training-early-seat-chart-rows.json'), 'utf8',
)).rows;
const NWAY = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/nash-pushfold/nway_charts.json'), 'utf8'));
const OPENERS = ['UTG', 'UTG+1', 'MP', 'MP+1', 'HJ'];
const BY_ID = new Map(ROWS.map((row) => [row.chart_id, row]));
const spot = (row) => `${row.game_type}|${row.villain_action}|${row.hero_position}|${row.stack_depth}`;
const yesKey = (row) => (row.villain_action === 'fold_to_hero' ? 'push' : 'call');
const openerOf = (row) => (row.villain_action === 'fold_to_hero' ? row.hero_position : chartJamOpenerSeat(row.villain_action));
const CONFIG = pioQueryService.getGameConfig('mtt-016');
const IN_RANGE = ROWS.filter((row) => row.stack_depth >= CONFIG.chartMinStack && row.stack_depth <= CONFIG.chartMaxStack);

function engineOver(rows) {
  const engine = new DeterministicGTOEngine();
  applyDeterministicEnginePatches(engine);
  engine._solverPolicyService = new SolverPolicyService({
    chartRowReader: async (filters = {}) => rows
      .filter((row) => row.game_type === filters.gameType
        && row.stack_depth >= Number(filters.minStackDepth)
        && row.stack_depth <= Number(filters.maxStackDepth))
      .map((row) => structuredClone(row)),
  });
  return engine;
}

async function quietly(run) {
  const { warn, debug } = console;
  console.warn = () => {};
  console.debug = () => {};
  try { return await run(); } finally { console.warn = warn; console.debug = debug; }
}

test('the rows are every early seat at 2 to 8 BB, and every one passes the shipped validator', () => {
  const jams = ROWS.filter((r) => r.villain_action === 'fold_to_hero');
  const calls = ROWS.filter((r) => r.villain_action !== 'fold_to_hero');
  assert.equal(jams.length, 35);
  assert.equal(calls.length, 65, 'SB at 2 to 8 BB and BB at 3 to 8 BB, against each of five openers');
  assert.deepEqual([...new Set(jams.map((r) => r.hero_position))].sort(), [...OPENERS].sort());
  assert.ok(calls.every((r) => ['SB', 'BB'].includes(r.hero_position)));
  assert.deepEqual(calls.filter((r) => r.hero_position === 'BB' && r.stack_depth <= 2), [], 'the big blind at 2 BB is already all-in');
  assert.ok(ROWS.every((r) => r.game_type === 'Tournament_9max_bba' && r.stack_depth >= 2 && r.stack_depth <= 8));
  assert.equal(new Set(ROWS.map(spot)).size, ROWS.length, 'two rows for one spot');
  for (const row of ROWS) {
    assert.ok(OPENERS.includes(openerOf(row)), `${spot(row)}: opener not recognised by the shipped node map`);
    assert.doesNotThrow(() => assertValidChartPolicyRow(structuredClone(row)), spot(row));
    for (const [hand, cell] of Object.entries(row.hand_matrix)) {
      assert.ok(Math.abs(cell[yesKey(row)] + cell.fold - 1) < 1e-9, `${spot(row)} ${hand}`);
      const yes = cell[yesKey(row)];
      assert.ok(yes === 0 || yes === 1 || (yes >= 0.11 && yes <= 0.89), `${spot(row)} ${hand}: ${yes} could be asked as pure`);
    }
  }
});

test('the solver output meets the standard the rows claim', () => {
  assert.equal(NWAY.model, 'jam_fold_nash_chip_ev_nway_bb_ante_v1');
  assert.equal(NWAY.ante_bb, 1);
  assert.equal(NWAY.solves.length, 35);
  for (const solve of NWAY.solves) {
    for (const seed of ['1', '2']) {
      for (const [node, gain] of Object.entries(solve.seeds[seed].published_node_gain_bb)) {
        assert.ok(gain <= 0.0005, `${solve.opener} ${solve.stack_depth} BB seed ${seed} node ${node}: ${gain}`);
      }
    }
  }
  for (const chart of NWAY.charts) {
    // A pure answer must clear 3 standard errors in the direction it is published.
    for (const hand of chart.play.split(',').filter(Boolean)) {
      assert.ok(chart.margins[hand] > 3 * chart.se[hand], `${chart.opener} ${chart.stack_depth} ${chart.hero_position} ${hand}`);
    }
  }
});

test('the earlier seat jams tighter than the later one at every depth (more players behind)', () => {
  const pct = (opener, depth) => NWAY.charts.find((c) => c.node === 'fold_to_hero' && c.opener === opener && c.stack_depth === depth).pct;
  for (let depth = 2; depth <= 8; depth += 1) {
    for (let i = 1; i < OPENERS.length; i += 1) {
      assert.ok(pct(OPENERS[i - 1], depth) <= pct(OPENERS[i], depth) + 1.0,
        `${depth} BB: ${OPENERS[i - 1]} ${pct(OPENERS[i - 1], depth)}% vs ${OPENERS[i]} ${pct(OPENERS[i], depth)}%`);
    }
  }
});

test('Chip & Chair deals every early-seat row in its range, and every answer is the chart\'s', async () => {
  DeterministicGTOEngine.clearChartRowCache();
  const engine = engineOver(ROWS);
  const asked = new Map();
  const answers = { call: 0, all_in: 0, fold: 0 };
  for (let round = 0; round < 120 && (round < 12 || asked.size < IN_RANGE.length); round += 1) {
    const batch = await quietly(() => engine.generateBatch({
      gameId: 'mtt-016', level: 1, count: 20, gameConfig: CONFIG, difficulty: 'standard', seenIds: [],
    }));
    assert.equal(batch.length, 20, 'a batch came up short');
    for (const question of batch) {
      const row = BY_ID.get(question.scenario.chartArtifactId);
      assert.ok(row, 'question is not bound to a fixture row');
      assert.ok(row.stack_depth >= CONFIG.chartMinStack && row.stack_depth <= CONFIG.chartMaxStack);
      assert.equal(question.scenario.stackDepth, row.stack_depth);
      assert.equal(question.scenario.heroPosition, row.hero_position);
      assert.equal(question.scenario.tableSize, 9);
      const cell = row.hand_matrix[question.heroHand];
      const yes = cell ? cell[yesKey(row)] : 0; // a hand missing from a sparse chart is a pure fold
      assert.ok(yes === 0 || yes === 1, `${spot(row)}: ${question.heroHand} (${yes}) must never be asked`);
      const yesAction = yesKey(row) === 'call' ? 'call' : 'all_in';
      assert.equal(question.correctAnswer, yes === 1 ? yesAction : 'fold', `${spot(row)} ${question.heroHand}`);
      if (row.villain_action !== 'fold_to_hero') {
        assert.equal(promptOpenerSeat(question.question || question.prompt || ''), openerOf(row),
          `${spot(row)}: the prompt does not name the seat that moved all-in`);
      }
      asked.set(spot(row), (asked.get(spot(row)) || 0) + 1);
      answers[question.correctAnswer] += 1;
    }
  }
  assert.deepEqual([...asked.keys()].sort(), IN_RANGE.map(spot).sort(), 'a row in range was never dealt');
  assert.ok(answers.call > 0 && answers.all_in > 0 && answers.fold > 0, JSON.stringify(answers));
  DeterministicGTOEngine.clearChartRowCache();
});
