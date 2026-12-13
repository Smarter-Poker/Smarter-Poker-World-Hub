/**
 * RESTEAL WARS (mtt-009): six-handed, 1 BB big-blind ante, 12 to 25 BB. An
 * earlier seat raised to 2 BB first in; the hero re-jams or folds.
 *
 * tests/fixtures/training-resteal-chart-rows.json holds the rows of the
 * Resteal Wars migration exactly as it stores them (built by
 * scripts/nash-pushfold/build_resteal_migration.py --fixture from
 * resteal_charts.json; chart ids made up). This file checks the solver output
 * meets the standard the rows claim, and runs the rows through the shipped
 * code: the row validator of SolverPolicyService, the real
 * DeterministicGTOEngine dealing for mtt-009, and the chart table the felt
 * draws.
 *
 * Run: node --test __tests__/training-resteal-wars-charts.test.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { ROOT, load } from '../tests/helpers/trainingBatchPreloadHarness.mjs';
import { promptRaiserSeat } from '../e2e/fixtures/trainingPushfoldLiveGuard.mjs';

const { DeterministicGTOEngine } = await load('src/engines/DeterministicGTOEngine.js');
const { applyDeterministicEnginePatches } = await load('src/engines/deterministicEnginePatches.js');
const { SolverPolicyService, assertValidChartPolicyRow, chartRaiseOpenerSeat } = await load('src/services/SolverPolicyService.js');
const { pioQueryService } = await load('src/services/PIOQueryService.js');
const { deriveChartTable } = await load('src/lib/training/chartTableView.mjs');

const ROWS = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/training-resteal-chart-rows.json'), 'utf8')).rows;
const SOLVED = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/nash-pushfold/resteal_charts.json'), 'utf8'));
const SEATS = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
const BY_ID = new Map(ROWS.map((row) => [row.chart_id, row]));
const spot = (row) => `${row.villain_action}|${row.hero_position}|${row.stack_depth}`;
const CONFIG = pioQueryService.getGameConfig('mtt-009');
const WITHHELD = ['hj_raise|BB|15', 'co_raise|BB|20', 'co_raise|SB|20', 'utg_raise|BB|25'];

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
  const { warn, debug, log } = console;
  console.warn = () => {};
  console.debug = () => {};
  console.log = () => {};
  try { return await run(); } finally { console.warn = warn; console.debug = debug; console.log = log; }
}

test('mtt-009 is a chart game over the six-handed re-jam node at 12 to 25 BB', () => {
  assert.equal(CONFIG.sourceOfTruth, 'ICMIZER');
  assert.deepEqual(CONFIG.chartNodes, ['facing_raise']);
  assert.equal(CONFIG.chartMinStack, 12);
  assert.equal(CONFIG.chartMaxStack, 25);
});

test('the rows are every converged re-jam spot, and every one passes the shipped validator', () => {
  const want = [];
  for (const depth of [12, 15, 20, 25]) {
    for (const opener of SEATS.slice(0, -1)) {
      for (const hero of SEATS.slice(SEATS.indexOf(opener) + 1)) {
        const key = `${opener.toLowerCase()}_raise|${hero}|${depth}`;
        if (!WITHHELD.includes(key)) want.push(key);
      }
    }
  }
  assert.deepEqual(ROWS.map(spot).sort(), want.sort());
  for (const row of ROWS) {
    assert.equal(row.game_type, 'Tournament_6max_bba');
    assert.ok(SEATS.indexOf(row.hero_position) > SEATS.indexOf(chartRaiseOpenerSeat(row.villain_action)), spot(row));
    assert.doesNotThrow(() => assertValidChartPolicyRow(structuredClone(row)), spot(row));
    assert.equal(Object.keys(row.hand_matrix).length, 169, spot(row));
    for (const [hand, cell] of Object.entries(row.hand_matrix)) {
      assert.ok(Math.abs(cell.push + cell.fold - 1) < 1e-9, `${spot(row)} ${hand}`);
      assert.ok(cell.push === 0 || cell.push === 1 || (cell.push >= 0.11 && cell.push <= 0.89), `${spot(row)} ${hand}`);
    }
    // Poker sanity the solve must reproduce: aces and kings always re-jam,
    // seven-deuce offsuit never does.
    assert.equal(row.hand_matrix.AA.push, 1, `${spot(row)} AA`);
    assert.equal(row.hand_matrix.KK.push, 1, `${spot(row)} KK`);
    assert.equal(row.hand_matrix['72o'].push, 0, `${spot(row)} 72o`);
  }
});

test('the solver output meets the standard the rows claim', () => {
  assert.equal(SOLVED.model, 'resteal_tree_nash_chip_ev_bb_ante_v1');
  assert.equal(SOLVED.n_train, 2000000);
  assert.equal(SOLVED.n_eval, 8000000);
  assert.equal(SOLVED.solves.length, 20);
  for (const row of ROWS) {
    const opener = chartRaiseOpenerSeat(row.villain_action);
    const chart = SOLVED.charts.find((c) => c.opener === opener && c.hero_position === row.hero_position && c.stack_depth === row.stack_depth);
    assert.ok(chart.gain_bb_in_sample <= 0.0005, spot(row));
    for (const [hand, [jam, published, margin, se]] of Object.entries(chart.hands)) {
      const cell = row.hand_matrix[hand];
      if (published === 'J') { assert.equal(cell.push, 1); assert.ok(jam >= 0.995 && margin > 3 * se, `${spot(row)} ${hand}`); }
      else if (published === 'F') { assert.equal(cell.push, 0); assert.ok(jam <= 0.005 && -margin > 3 * se, `${spot(row)} ${hand}`); }
      else assert.ok(cell.push > 0 && cell.push < 1, `${spot(row)} ${hand}`);
    }
  }
  for (const key of WITHHELD) {
    const [node, hero, depth] = key.split('|');
    const chart = SOLVED.charts.find((c) => c.opener === chartRaiseOpenerSeat(node) && c.hero_position === hero && c.stack_depth === Number(depth));
    assert.ok(chart.gain_bb_in_sample > 0.0005, `${key} is withheld only because it missed the gate`);
  }
});

test('Resteal Wars deals every row, every answer is the chart\'s, and the felt shows the raise', async () => {
  DeterministicGTOEngine.clearChartRowCache();
  const engine = engineOver(ROWS);
  const asked = new Map();
  const answers = { all_in: 0, fold: 0 };
  for (let round = 0; round < 200 && (round < 12 || asked.size < ROWS.length); round += 1) {
    const batch = await quietly(() => engine.generateBatch({
      gameId: 'mtt-009', level: 1, count: 20, gameConfig: CONFIG, difficulty: 'standard', seenIds: [],
    }));
    assert.equal(batch.length, 20, 'a batch came up short');
    for (const question of batch) {
      const row = BY_ID.get(question.scenario.chartArtifactId);
      assert.ok(row, 'question is not bound to a fixture row');
      const opener = chartRaiseOpenerSeat(row.villain_action);
      assert.equal(question.scenario.stackDepth, row.stack_depth);
      assert.equal(question.scenario.heroPosition, row.hero_position);
      assert.equal(question.scenario.tableSize, 6);
      assert.equal(question.scenario.chartNode, 'facing_raise');
      assert.equal(question.scenario.raiseToBb, 2);
      const cell = row.hand_matrix[question.heroHand];
      assert.ok(cell && (cell.push === 0 || cell.push === 1), `${spot(row)}: ${question.heroHand} must never be asked`);
      assert.equal(question.correctAnswer, cell.push === 1 ? 'all_in' : 'fold', `${spot(row)} ${question.heroHand}`);
      const prompt = question.question || question.prompt || '';
      assert.equal(promptRaiserSeat(prompt), opener, prompt);
      assert.match(prompt, new RegExp(`${row.stack_depth} BB stacks`));
      assert.match(prompt, /Every reply to the raise is all-in or fold/);
      assert.doesNotMatch(prompt, /—/, 'no em dashes in product copy');
      const table = deriveChartTable(question.scenario, { optionIds: (question.options || []).map((o) => o.id) });
      assert.equal(table.chartNode, 'facing_raise');
      assert.equal(table.openerSeat, opener);
      assert.equal(table.potBb, opener === 'SB' ? 4 : 4.5);
      assert.deepEqual(table.actionHistory, SEATS.slice(0, SEATS.indexOf(row.hero_position)).map(position =>
        position === opener ? { position, action: 'Raise', amount: 2 } : { position, action: 'Fold' }
      ));
      asked.set(spot(row), true);
      answers[question.correctAnswer] += 1;
    }
  }
  assert.deepEqual([...asked.keys()].sort(), ROWS.map(spot).sort(), 'a row was never dealt');
  assert.ok(answers.all_in > 0 && answers.fold > 0, JSON.stringify(answers));
  DeterministicGTOEngine.clearChartRowCache();
});

test('no other chart game ever deals a re-jam row', async () => {
  DeterministicGTOEngine.clearChartRowCache();
  const engine = engineOver(ROWS);
  const mtt001 = pioQueryService.getGameConfig('mtt-001');
  const batch = await quietly(() => engine.generateBatch({
    gameId: 'mtt-001', level: 1, count: 5, gameConfig: { ...mtt001, chartMinStack: 12, chartMaxStack: 25 }, difficulty: 'standard', seenIds: [],
  }).catch(() => []));
  assert.ok(batch.every((q) => !BY_ID.has(q?.scenario?.chartArtifactId)), 'a re-jam row leaked into another game');
  DeterministicGTOEngine.clearChartRowCache();
});
