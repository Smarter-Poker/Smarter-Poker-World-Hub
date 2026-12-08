/**
 * PKO BOUNTY HUNTER (mtt-005) & ANTE THEFT (mtt-011)
 *
 * mtt-005: six-handed PKO, 1 BB big-blind ante, equal stacks, +0.25x starting
 * stack immediate cash bounty per knockout, 6 to 12 BB served from
 * Tournament_6max_pko_bba (scripts/nash-pushfold/solver_pko.py).
 *
 * mtt-011: nine-handed 1 BB big-blind ante late-position first-in steals
 * (CO, BTN, SB at 8 to 13 BB) served from the already-audited
 * Tournament_9max_bba and Tournament_bba first-in rows.
 *
 * Run: node --test __tests__/training-pko-bounty-charts.test.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { ROOT, load } from '../tests/helpers/trainingBatchPreloadHarness.mjs';
import { promptOpenerSeat } from '../e2e/fixtures/trainingPushfoldLiveGuard.mjs';

const { DeterministicGTOEngine } = await load('src/engines/DeterministicGTOEngine.js');
const { applyDeterministicEnginePatches } = await load('src/engines/deterministicEnginePatches.js');
const {
  SolverPolicyService,
  assertValidChartPolicyRow,
  chartJamOpenerSeat,
  TOURNAMENT_PKO_6MAX_CHART_GAME_TYPE,
} = await load('src/services/SolverPolicyService.js');
const { pioQueryService } = await load('src/services/PIOQueryService.js');
const { deriveChartTable } = await load('src/lib/training/chartTableView.mjs');
const { chartAnswerSource } = await load('src/lib/training/decisionCoaching.mjs');

const ROWS = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/training-pko-chart-rows.json'), 'utf8')).rows;
const SOLVED = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/nash-pushfold/pko_charts.json'), 'utf8'));
const ANTE_FIXTURE = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/training-ante-chart-rows.json'), 'utf8')).rows;
const OPENERS = ['UTG', 'HJ', 'CO', 'BTN', 'SB'];
const BY_ID = new Map(ROWS.map((row) => [row.chart_id, row]));
const spot = (row) => `${row.villain_action}|${row.hero_position}|${row.stack_depth}`;
const PKO_CONFIG = pioQueryService.getGameConfig('mtt-005');
const ANTE_CONFIG = pioQueryService.getGameConfig('mtt-011');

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

test('mtt-005 and mtt-011 declare exact chart contracts', () => {
  assert.equal(PKO_CONFIG.sourceOfTruth, 'ICMIZER');
  assert.equal(PKO_CONFIG.chartGameType, TOURNAMENT_PKO_6MAX_CHART_GAME_TYPE);
  assert.equal(PKO_CONFIG.chartMinStack, 6);
  assert.equal(PKO_CONFIG.chartMaxStack, 12);

  assert.equal(ANTE_CONFIG.sourceOfTruth, 'ICMIZER');
  assert.equal(ANTE_CONFIG.chartMinStack, 8);
  assert.equal(ANTE_CONFIG.chartMaxStack, 13);
  assert.deepEqual(ANTE_CONFIG.chartNodes, ['first_in']);
  assert.deepEqual(ANTE_CONFIG.chartPositions, ['CO', 'BTN', 'SB']);
});

test('all 70 PKO rows meet the 0.0005 BB convergence standard and pass the shipped validator', () => {
  assert.equal(SOLVED.model, 'jam_fold_nash_pko_6max_bb_ante_v1');
  assert.equal(SOLVED.table_size, 6);
  assert.equal(SOLVED.ante_bb, 1.0);
  assert.equal(SOLVED.bounty_cash_factor, 0.25);
  assert.equal(ROWS.length, 70);
  assert.equal(SOLVED.charts.length, 70);

  for (const chart of SOLVED.charts) {
    assert.ok(chart.gain_bb <= 0.0005, `${chart.node} ${chart.hero_position} ${chart.stack_depth}: gain=${chart.gain_bb}`);
  }

  for (const row of ROWS) {
    assert.equal(row.game_type, TOURNAMENT_PKO_6MAX_CHART_GAME_TYPE);
    assert.doesNotThrow(() => assertValidChartPolicyRow(structuredClone(row)), spot(row));
    const isCall = chartJamOpenerSeat(row.villain_action) !== null;
    const yesKey = isCall ? 'call' : 'push';
    assert.equal(row.hand_matrix.AA?.[yesKey], 1, `${spot(row)} AA`);
    assert.equal(row.hand_matrix.KK?.[yesKey], 1, `${spot(row)} KK`);
    for (const [hand, cell] of Object.entries(row.hand_matrix)) {
      const yes = cell[yesKey];
      assert.ok(Math.abs(yes + cell.fold - 1) < 1e-9, `${spot(row)} ${hand}`);
      assert.ok(yes === 0 || yes === 1 || (yes >= 0.11 && yes <= 0.89), `${spot(row)} ${hand}`);
    }
  }
});

test('PKO Bounty Hunter (mtt-005) deals all 56 6..12 BB PKO spots with authentic bounty telemetry', async () => {
  DeterministicGTOEngine.clearChartRowCache();
  const engine = engineOver(ROWS);
  const inRange = ROWS.filter((row) => row.stack_depth >= PKO_CONFIG.chartMinStack && row.stack_depth <= PKO_CONFIG.chartMaxStack);
  assert.equal(inRange.length, 56);
  const asked = new Map();
  const answers = { all_in: 0, call: 0, fold: 0 };

  for (let round = 0; round < 200 && (round < 12 || asked.size < inRange.length); round += 1) {
    const batch = await quietly(() => engine.generateBatch({
      gameId: 'mtt-005', level: 1, count: 20, gameConfig: PKO_CONFIG, difficulty: 'standard', seenIds: [],
    }));
    assert.equal(batch.length, 20, 'mtt-005 batch came up short');
    for (const question of batch) {
      const row = BY_ID.get(question.scenario.chartArtifactId);
      assert.ok(row, 'mtt-005 question is not bound to a PKO fixture row');
      assert.ok(row.stack_depth >= 6 && row.stack_depth <= 12);
      assert.equal(question.scenario.tableSize, 6);
      assert.equal(question.scenario.chartGameType, TOURNAMENT_PKO_6MAX_CHART_GAME_TYPE);
      assert.equal(question.scenario.isPKO, true);
      assert.equal(question.scenario.bountyBb, Number((row.stack_depth * 0.25).toFixed(2)));
      const opener = chartJamOpenerSeat(row.villain_action);
      const isCall = opener !== null;
      const cell = row.hand_matrix[question.heroHand];
      const yesVal = isCall ? cell?.call : cell?.push;
      assert.ok(yesVal === 0 || yesVal === 1, `${spot(row)}: mixed hand ${question.heroHand} must never be asked`);
      const expected = yesVal === 1 ? (isCall ? 'call' : 'all_in') : 'fold';
      assert.equal(question.correctAnswer, expected, `${spot(row)} ${question.heroHand}`);

      const prompt = question.question || '';
      assert.match(prompt, new RegExp(`^6-handed, 1 BB ante, ${row.stack_depth} BB stacks\\. PKO \\(\\+${question.scenario.bountyBb} BB cash bounty per knockout\\)\\.`));
      assert.doesNotMatch(prompt, /—/, 'no em dashes in product copy');
      if (isCall) {
        assert.equal(promptOpenerSeat(prompt), opener, prompt);
        assert.match(prompt, /Should you call\?$/);
      } else {
        assert.match(prompt, /Push or Fold\?$/);
      }
      assert.match(question.explanation, /Computed 6-handed PKO all-in or fold equilibrium/);
      assert.match(chartAnswerSource(question).subject, /PKO push\/fold equilibrium/);

      const table = deriveChartTable(question.scenario, { optionIds: (question.options || []).map((o) => o.id) });
      assert.equal(table.tableSize, 6);
      assert.equal(table.equalStackBb, row.stack_depth);
      assert.equal(table.chartNode, isCall ? 'facing_jam' : 'first_in');
      assert.equal(table.potBb, isCall ? row.stack_depth + (opener === 'SB' ? 2 : 2.5) : 2.5);

      asked.set(spot(row), true);
      answers[question.correctAnswer] += 1;
    }
  }
  assert.deepEqual([...asked.keys()].sort(), inRange.map(spot).sort(), 'a 6..12 BB PKO row was never dealt');
  assert.ok(answers.all_in > 0 && answers.call > 0 && answers.fold > 0, JSON.stringify(answers));
  DeterministicGTOEngine.clearChartRowCache();
});

test('PKO rows never leak into non-PKO chart games', async () => {
  DeterministicGTOEngine.clearChartRowCache();
  const engine = engineOver(ROWS);
  const mtt001 = pioQueryService.getGameConfig('mtt-001');
  const batch = await quietly(() => engine.generateBatch({
    gameId: 'mtt-001', level: 1, count: 5, gameConfig: mtt001, difficulty: 'standard', seenIds: [],
  }).catch(() => []));
  assert.ok(batch.every((q) => !BY_ID.has(q?.scenario?.chartArtifactId)), 'a PKO row leaked into mtt-001');
  DeterministicGTOEngine.clearChartRowCache();
});

test('Ante Theft (mtt-011) deals only late-position (CO/BTN/SB) first-in BBA charts at 8 to 13 BB', async () => {
  DeterministicGTOEngine.clearChartRowCache();
  const sampleRows = [
    ...ANTE_FIXTURE,
    // Extra rows that MUST be filtered out for mtt-011: UTG first-in and BTN facing-jam.
    {
      chart_id: 'a11e0000-0000-4000-8000-000000000001',
      game_type: 'Tournament_9max_bba',
      stack_depth: 10,
      hero_position: 'UTG',
      villain_action: 'fold_to_hero',
      hand_matrix: { AA: { push: 1, fold: 0 }, K7o: { push: 0, fold: 1 } },
    },
    {
      chart_id: 'a11e0000-0000-4000-8000-000000000002',
      game_type: 'Tournament_9max_bba',
      stack_depth: 10,
      hero_position: 'CO',
      villain_action: 'fold_to_hero',
      hand_matrix: { AA: { push: 1, fold: 0 }, A9s: { push: 1, fold: 0 }, Q6o: { push: 0, fold: 1 }, J5o: { push: 0, fold: 1 } },
    },
    {
      chart_id: 'a11e0000-0000-4000-8000-000000000003',
      game_type: 'Tournament_9max_bba',
      stack_depth: 10,
      hero_position: 'BB',
      villain_action: 'btn_push',
      hand_matrix: { AA: { call: 1, fold: 0 }, '72o': { call: 0, fold: 1 } },
    },
  ];
  const engine = engineOver(sampleRows);
  const batch = await quietly(() => engine.generateBatch({
    gameId: 'mtt-011', level: 1, count: 10, gameConfig: ANTE_CONFIG, difficulty: 'standard', seenIds: [],
  }));
  assert.equal(batch.length, 10);
  for (const question of batch) {
    assert.equal(question.scenario.tableSize, 9);
    assert.equal(question.scenario.chartNode, 'first_in');
    assert.ok(['CO', 'BTN', 'SB'].includes(question.scenario.heroPosition), `unexpected seat ${question.scenario.heroPosition}`);
    assert.ok(question.scenario.stackDepth >= 8 && question.scenario.stackDepth <= 13);
    assert.equal(question.scenario.pot, 2.5);
    assert.deepEqual(question.options.map((o) => o.id).sort(), ['all_in', 'fold']);
  }
  DeterministicGTOEngine.clearChartRowCache();
});
