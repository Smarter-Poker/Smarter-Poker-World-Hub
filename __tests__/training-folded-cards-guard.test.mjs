/**
 * THE FOLDED-CARDS GUARD: A GUARDED CELL IS NEVER ASKED.
 *
 * The push/fold charts were solved as if the hands of players who folded did
 * not matter. Measured with real cards they do, near the threshold
 * (scripts/nash-pushfold/folded_cards_measure.py). The guard migration
 * (scripts/nash-pushfold/build_folded_cards_guard_migration.py) rewrites the
 * doubtful cells of installed rows from a pure answer to 0.89 / 0.11.
 *
 * tests/fixtures/training-folded-cards-guard-rows.json holds six installed
 * rows as that migration leaves them, with the hands it guarded. This file
 * runs them through the shipped engine for mtt-001 (nine-handed, 8 to 13 BB)
 * and proves no guarded hand is ever dealt, while every row still deals.
 *
 * Run: node --test __tests__/training-folded-cards-guard.test.mjs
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

const readJson = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
const FIXTURE = readJson('tests/fixtures/training-folded-cards-guard-rows.json');
const GUARD = readJson('scripts/nash-pushfold/folded_cards_guard.json');
const MEASURED = readJson('scripts/nash-pushfold/folded_cards_shortfall.json');
const ROWS = FIXTURE.rows;
const BY_ID = new Map(ROWS.map((row) => [row.chart_id, row]));
const yesKey = (row) => (row.villain_action === 'fold_to_hero' ? 'push' : 'call');
const spot = (row) => `${row.game_type}|${row.villain_action}|${row.hero_position}|${row.stack_depth}`;
const chartRow = ({ guarded_plays: _p, guarded_folds: _f, ...row }) => structuredClone(row);
const CONFIG = pioQueryService.getGameConfig('mtt-001');

function engineOver(rows) {
  const engine = new DeterministicGTOEngine();
  applyDeterministicEnginePatches(engine);
  engine._solverPolicyService = new SolverPolicyService({
    chartRowReader: async (filters = {}) => rows
      .filter((row) => row.game_type === filters.gameType
        && row.stack_depth >= Number(filters.minStackDepth)
        && row.stack_depth <= Number(filters.maxStackDepth))
      .map(chartRow),
  });
  return engine;
}

async function quietly(run) {
  const { warn, debug } = console;
  console.warn = () => {};
  console.debug = () => {};
  try { return await run(); } finally { console.warn = warn; console.debug = debug; }
}

test('the fixture rows are guarded rows: valid, with guarded cells stored 0.89 or 0.11', () => {
  assert.equal(ROWS.length, 6);
  assert.ok(FIXTURE.migration_rows > 0 && FIXTURE.migration_cells > 0);
  let guarded = 0;
  for (const row of ROWS) {
    assert.doesNotThrow(() => assertValidChartPolicyRow(chartRow(row)), spot(row));
    assert.ok(row.stack_depth >= CONFIG.chartMinStack && row.stack_depth <= CONFIG.chartMaxStack, spot(row));
    assert.ok(row.guarded_plays.length + row.guarded_folds.length > 0, `${spot(row)}: nothing guarded`);
    for (const hand of row.guarded_plays) assert.equal(row.hand_matrix[hand][yesKey(row)], 0.89, `${spot(row)} ${hand}`);
    for (const hand of row.guarded_folds) assert.equal(row.hand_matrix[hand][yesKey(row)], 0.11, `${spot(row)} ${hand}`);
    guarded += row.guarded_plays.length + row.guarded_folds.length;
    // The guard leaves real questions on both sides wherever the row had them.
    const values = Object.values(row.hand_matrix).map((cell) => cell[yesKey(row)]);
    assert.ok(values.some((v) => v === 1), `${spot(row)}: no pure jam/call left`);
  }
  assert.ok(guarded >= 30, `only ${guarded} guarded cells in the fixture`);
});

test('the guard list agrees with the fixture and never guards outside what was measured', () => {
  assert.ok(GUARD.rows.length > 0 && MEASURED.cells.length > 0);
  const listed = new Map(GUARD.rows.map((row) => [spot(row), row]));
  for (const row of ROWS) {
    const entry = listed.get(spot(row));
    assert.ok(entry, `${spot(row)} is not in folded_cards_guard.json`);
    for (const hand of row.guarded_plays) assert.ok(entry.play.includes(hand), `${spot(row)} ${hand}`);
    for (const hand of row.guarded_folds) assert.ok(entry.fold.includes(hand), `${spot(row)} ${hand}`);
  }
  for (const cell of MEASURED.cells) {
    for (const [name, value] of Object.entries(cell.guard)) {
      assert.ok(value.bb >= 0 && value.se > 0 && value.se < 0.1, `${cell.table_size}|${cell.opener}|${cell.stack_depth} ${name}`);
    }
  }
  // Rows the measurement does not cover are listed, not silently guarded or skipped.
  const skipped = new Set(GUARD.not_measured.map(spot));
  assert.ok([...skipped].every((key) => !listed.has(key)));
});

test('mtt-001 never asks a guarded hand, and still deals every fixture row', async () => {
  DeterministicGTOEngine.clearChartRowCache();
  const engine = engineOver(ROWS);
  const asked = new Map();
  let questions = 0;
  for (let round = 0; round < 40; round += 1) {
    const batch = await quietly(() => engine.generateBatch({
      gameId: 'mtt-001', level: 1, count: 24, gameConfig: CONFIG, difficulty: 'standard', seenIds: [],
    }));
    assert.equal(batch.length, 24, 'a batch came up short');
    for (const question of batch) {
      const row = BY_ID.get(question.scenario.chartArtifactId);
      assert.ok(row, 'question is not bound to a fixture row');
      assert.ok(!row.guarded_plays.includes(question.heroHand) && !row.guarded_folds.includes(question.heroHand),
        `${spot(row)}: guarded hand ${question.heroHand} was asked`);
      const yes = row.hand_matrix[question.heroHand][yesKey(row)];
      // The engine's own rule for a pure cell: 0.9 and above, or 0.1 and below.
      assert.ok(yes >= 0.9 || yes <= 0.1, `${spot(row)}: ${question.heroHand} (${yes}) is not a pure cell`);
      const yesAction = yesKey(row) === 'call' ? 'call' : 'all_in';
      assert.equal(question.correctAnswer, yes >= 0.9 ? yesAction : 'fold');
      asked.set(spot(row), (asked.get(spot(row)) || new Set()).add(question.heroHand));
      questions += 1;
    }
  }
  assert.equal(questions, 960);
  assert.deepEqual([...asked.keys()].sort(), ROWS.map(spot).sort(), 'a guarded row stopped dealing');
  DeterministicGTOEngine.clearChartRowCache();
});

test('with every askable hand of a row drawn, the guarded ones are still left out', async () => {
  DeterministicGTOEngine.clearChartRowCache();
  const row = ROWS.find((r) => r.villain_action === 'fold_to_hero' && r.game_type === 'Tournament_9max_bba');
  const pure = Object.entries(row.hand_matrix).filter(([, cell]) => cell.push >= 0.9 || cell.push <= 0.1).map(([hand]) => hand);
  const batch = await quietly(() => engineOver([row]).generateBatch({
    gameId: 'mtt-001', level: 1, count: 200, gameConfig: CONFIG, seenIds: [],
  }));
  assert.equal(batch.length, pure.length, 'the batch should stop when the pure cells run out');
  assert.deepEqual(new Set(batch.map((q) => q.heroHand)), new Set(pure));
  DeterministicGTOEngine.clearChartRowCache();
});
