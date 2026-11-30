/**
 * CHIP & CHAIR (mtt-016) AND THE VERY SHORT STACK CHART ROWS.
 *
 * tests/fixtures/training-chip-chair-chart-rows.json holds the rows of the
 * short-stack chart migration exactly as it stores them (built by
 * scripts/nash-pushfold/build_chip_chair_migration.py --fixture; chart ids
 * made up). This file runs them through the shipped code: the row validator
 * of SolverPolicyService and the real DeterministicGTOEngine dealing for
 * mtt-016, a nine-handed game at 2 to 6 BB.
 *
 * Nothing here touches a database; the rows come from the fixture through the
 * engine's documented chartRowReader.
 *
 * Run: node --test __tests__/training-chip-chair-short-stack-charts.test.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { ROOT, load } from '../tests/helpers/trainingBatchPreloadHarness.mjs';

const { DeterministicGTOEngine } = await load('src/engines/DeterministicGTOEngine.js');
const { applyDeterministicEnginePatches } = await load('src/engines/deterministicEnginePatches.js');
const { SolverPolicyService, assertValidChartPolicyRow } = await load('src/services/SolverPolicyService.js');
const { pioQueryService } = await load('src/services/PIOQueryService.js');
const { PLAYER_COUNT_MAP } = await load('src/data/PLAYER_COUNT_MAP.js');

const ROWS = JSON.parse(fs.readFileSync(
  path.join(ROOT, 'tests/fixtures/training-chip-chair-chart-rows.json'), 'utf8',
)).rows;
const FOUR_WAY = JSON.parse(fs.readFileSync(
  path.join(ROOT, 'scripts/nash-pushfold/fourway_charts.json'), 'utf8',
));
const BY_ID = new Map(ROWS.map((row) => [row.chart_id, row]));
const spot = (row) => `${row.game_type}|${row.villain_action}|${row.hero_position}|${row.stack_depth}`;
const yesKey = (row) => (row.villain_action === 'fold_to_hero' ? 'push' : 'call');
const CONFIG = pioQueryService.getGameConfig('mtt-016');
const CHIP_CHAIR_ROWS = ROWS.filter((row) => row.game_type === 'Tournament_9max_bba'
  && row.stack_depth >= CONFIG.chartMinStack && row.stack_depth <= CONFIG.chartMaxStack);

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

test('the migration rows are the ones described, and every one passes the shipped validator', () => {
  assert.equal(ROWS.length, 38);
  const count = (type, action) => ROWS.filter((r) => r.game_type === type && r.villain_action === action).length;
  assert.equal(count('Tournament_9max_bba', 'btn_push'), 11);
  assert.equal(count('Tournament_9max_bba', 'co_push'), 13);
  assert.equal(count('Tournament_9max_bba', 'fold_to_hero'), 7);
  assert.equal(count('Tournament_3max_bba', 'btn_push'), 7);
  assert.equal(new Set(ROWS.map(spot)).size, ROWS.length, 'two rows for one spot');
  for (const row of ROWS) {
    assert.doesNotThrow(() => assertValidChartPolicyRow(structuredClone(row)), spot(row));
    for (const [hand, cell] of Object.entries(row.hand_matrix)) {
      assert.ok(Math.abs(cell[yesKey(row)] + cell.fold - 1) < 1e-9, `${spot(row)} ${hand}`);
      const yes = cell[yesKey(row)];
      assert.ok(yes === 0 || yes === 1 || (yes >= 0.11 && yes <= 0.89), `${spot(row)} ${hand}: ${yes} could be asked as pure`);
    }
  }
  // The first-in rows are the cutoff only; the callers are blinds only.
  assert.ok(ROWS.filter((r) => r.villain_action === 'fold_to_hero').every((r) => r.hero_position === 'CO'));
  assert.ok(ROWS.filter((r) => r.villain_action !== 'fold_to_hero').every((r) => ['SB', 'BB'].includes(r.hero_position)));
});

test('the big blind at 2 BB has no call chart: he is all-in after the ante and his blind', () => {
  const callRows = ROWS.filter((row) => row.villain_action !== 'fold_to_hero');
  assert.ok(callRows.length > 0);
  assert.deepEqual(callRows.filter((row) => row.hero_position === 'BB' && row.stack_depth <= 2), []);
  assert.ok(callRows.some((row) => row.hero_position === 'SB' && row.stack_depth === 2));
});

test('the cutoff source meets the publishing standard that its rows claim', () => {
  assert.equal(FOUR_WAY.ante_bb, 1);
  assert.ok(FOUR_WAY.charts.length > 0);
  for (const chart of FOUR_WAY.charts) {
    assert.equal(chart.trunc, 0, 'a caller was ignored');
    assert.ok(chart.gain_bb <= 0.0005, `S=${chart.stack_depth}: gain ${chart.gain_bb}`);
  }
  assert.equal(FOUR_WAY.summary.c2_demoted, 0);
  // A played hand must clear the folded-cards guard for its depth, so each
  // cutoff chart keeps hands that are neither pure jams nor pure folds.
  for (const chart of FOUR_WAY.charts.filter((c) => c.node === 'fold_to_hero')) {
    assert.ok(Number(FOUR_WAY.guard_bb.nine_handed[String(chart.stack_depth)]) >= 0.4);
    assert.ok(Object.keys(chart.mixed).length >= 20, `S=${chart.stack_depth}: guard removed nothing`);
  }
});

test('mtt-016 is nine-handed at 2 to 6 BB and has 23 of these rows in range', () => {
  assert.equal(PLAYER_COUNT_MAP['mtt-016'], 9);
  assert.equal(CONFIG.chartMinStack, 2);
  assert.equal(CONFIG.chartMaxStack, 6);
  assert.equal(CHIP_CHAIR_ROWS.length, 23);
  assert.deepEqual([...new Set(CHIP_CHAIR_ROWS.map((r) => r.villain_action))].sort(), ['btn_push', 'co_push', 'fold_to_hero']);
});

test('mtt-016 deals every one of its new rows, and every answer is the chart\'s', async () => {
  DeterministicGTOEngine.clearChartRowCache();
  const engine = engineOver(ROWS);
  const asked = new Map();
  const answers = { call: 0, all_in: 0, fold: 0 };
  // Random draws: a row whose pure cells are all calls is drawn only on the
  // jam side of the fold balance, so a fixed dozen rounds can miss one. Keep
  // dealing until every row has been seen, with a hard ceiling.
  for (let round = 0; round < 80 && (round < 12 || asked.size < CHIP_CHAIR_ROWS.length); round += 1) {
    const batch = await quietly(() => engine.generateBatch({
      gameId: 'mtt-016', level: 1, count: 23, gameConfig: CONFIG, difficulty: 'standard', seenIds: [],
    }));
    assert.equal(batch.length, 23, 'a batch came up short');
    for (const question of batch) {
      const row = BY_ID.get(question.scenario.chartArtifactId);
      assert.ok(row, 'question is not bound to a fixture row');
      assert.equal(row.game_type, 'Tournament_9max_bba', 'a three-handed row reached a nine-handed game');
      assert.ok(row.stack_depth >= 2 && row.stack_depth <= 6, `${row.stack_depth} BB is outside Chip & Chair`);
      assert.equal(question.scenario.stackDepth, row.stack_depth);
      assert.equal(question.scenario.heroPosition, row.hero_position);
      assert.equal(question.scenario.tableSize, 9);
      const cell = row.hand_matrix[question.heroHand];
      assert.ok(cell, `${spot(row)}: ${question.heroHand} is not in the chart`);
      const yes = cell[yesKey(row)];
      assert.ok(yes === 0 || yes === 1, `${spot(row)}: ${question.heroHand} (${yes}) must never be asked`);
      const yesAction = yesKey(row) === 'call' ? 'call' : 'all_in';
      assert.equal(question.correctAnswer, yes === 1 ? yesAction : 'fold', `${spot(row)} ${question.heroHand}`);
      asked.set(spot(row), (asked.get(spot(row)) || 0) + 1);
      answers[question.correctAnswer] += 1;
    }
  }
  assert.deepEqual([...asked.keys()].sort(), CHIP_CHAIR_ROWS.map(spot).sort(), 'a row in range was never dealt');
  assert.ok(answers.call > 0 && answers.all_in > 0 && answers.fold > 0, JSON.stringify(answers));
  DeterministicGTOEngine.clearChartRowCache();
});

test('a call question at these depths says who jammed, from where, and the stacks', async () => {
  DeterministicGTOEngine.clearChartRowCache();
  const only = CHIP_CHAIR_ROWS.filter((row) => row.villain_action === 'co_push' && row.stack_depth === 4);
  assert.equal(only.length, 2);
  const batch = await quietly(() => engineOver(only).generateBatch({
    gameId: 'mtt-016', level: 1, count: 6, gameConfig: CONFIG, difficulty: 'standard', seenIds: [],
  }));
  assert.ok(batch.length > 0);
  for (const question of batch) {
    const text = JSON.stringify(question);
    assert.match(text, /the Cutoff, who moves all-in/);
    assert.match(text, /9-handed table, 1 BB big-blind ante, every stack started the hand at 4 BB/);
  }
  DeterministicGTOEngine.clearChartRowCache();
});
