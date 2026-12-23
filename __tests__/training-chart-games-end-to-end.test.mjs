/**
 * THE FIVE PUSH/FOLD CHART GAMES, END TO END, AGAINST REAL CHART ROWS.
 *
 * mtt-001, mtt-008, mtt-016, spins-004 and spins-007 deal questions from the
 * push/fold charts in public.memory_charts_gold. Until this file nobody had
 * run that whole path against real rows: the engine reading charts, drawing a
 * batch, and the batch passing every function the route applies on the way to
 * the player.
 *
 * WHAT RUNS FOR REAL
 *   - src/engines/DeterministicGTOEngine.js: the real class, imported (the
 *     batch-preload harness resolves its extensionless imports), with the
 *     real deterministicEnginePatches applied. generateBatch, loadChartPool,
 *     drawChartQuestion, buildChartQuestion and buildChartExplanation are
 *     the shipped code, not copies.
 *   - src/services/SolverPolicyService.js: real. Part A injects its documented
 *     `chartRowReader`; Part B leaves the real `readChartRows` query builder
 *     in place and puts the rows behind the in-memory Supabase boundary.
 *   - pages/api/training/batch-preload.js: the real route, compiled from
 *     source by tests/helpers/trainingBatchPreloadHarness.mjs. Part A calls
 *     its own module-private `normalizeCampaignQuestionWithoutFabrication`
 *     (handed out by the harness, not re-implemented); Part B issues a GET to
 *     the real handler.
 *   - trainingAttemptDelivery, cacheTruthPersistence, decisionCoaching,
 *     PIOQueryService, PLAYER_COUNT_MAP: real modules.
 *
 * WHAT IS NOT REAL
 *   - The database: six real production rows stored in
 *     tests/fixtures/training-ante-chart-rows.json (real chart_id values),
 *     served by a reader that applies the same game-type and depth filters.
 *     Three further facing-a-jam rows are NOT production rows: they are built
 *     from scripts/nash-pushfold/multiway_charts.json with made-up chart ids,
 *     because the real ones were not installed yet.
 *   - Route infrastructure replaced by the harness: Supabase client (in
 *     memory), request auth, rate limiter, error reporter.
 *   - Editorial approval is explicitly isolated for these historical binary
 *     chart fixtures. They are not individually approved four-choice hands.
 *     Passing this suite certifies chart source/transport behavior only; the
 *     real review contract and empty-ledger rejection have separate coverage.
 *   - The seat configuration and position resolver are the same ones imported
 *     by the table component. Nothing is rendered.
 *
 * Run: node --test __tests__/training-chart-games-end-to-end.test.mjs
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { TRAINING_SEAT_CONFIGS, getHeroSeatIndex } from '../src/lib/training/clubArenaTableGeometry.mjs';
import {
  ROOT,
  createInMemorySupabase,
  createEditorialProtocolTestServices,
  invokeBatchPreload,
  load,
  loadRealBatchPreloadModule,
} from '../tests/helpers/trainingBatchPreloadHarness.mjs';

const protocolServices = await createEditorialProtocolTestServices();
const { DeterministicGTOEngine } = await load('src/engines/DeterministicGTOEngine.js');
const clearChartRowCache = () => DeterministicGTOEngine.clearChartRowCache();
const { applyDeterministicEnginePatches } = await load('src/engines/deterministicEnginePatches.js');
const { SolverPolicyService } = await load('src/services/SolverPolicyService.js');
const { pioQueryService } = await load('src/services/PIOQueryService.js');
const { PLAYER_COUNT_MAP } = await load('src/data/PLAYER_COUNT_MAP.js');
const { isTrainingQuestionCampaignEligible, trainingQuestionCampaignEligibility } = await load('src/lib/training/trainingAttemptDelivery.mjs');
const { buildTrainingCacheRow, cacheQuestionFromRow } = await load('src/lib/training/cacheTruthPersistence.mjs');
const decisionCoaching = await load('src/lib/training/decisionCoaching.mjs');

const CHART_GAMES = ['mtt-001', 'mtt-008', 'mtt-016', 'spins-004', 'spins-007'];
const USER_ID = '3f2b6c1e-8d4a-4b7f-9e2c-1a5d7f9b3c6e';
const FIXTURE = JSON.parse(fs.readFileSync(
  path.join(ROOT, 'tests/fixtures/training-ante-chart-rows.json'), 'utf8',
));
const CHART_ROWS = FIXTURE.rows;
// Built from scripts/nash-pushfold/multiway_charts.json, not read from
// production (see the fixture's _aboutFacingJamRows).
const FACING_JAM_ROWS = FIXTURE.facingJamRows;
const CHART_BY_ID = new Map([...CHART_ROWS, ...FACING_JAM_ROWS].map((row) => [row.chart_id, row]));
const isCallChart = (chart) => /_push$/.test(chart.villain_action);
const JAM_OPENER_TEXT = { utg_push: 'Under The Gun', btn_push: 'the Button' };

// The route's own normaliser, from the route's own compiled module.
const routeModule = await loadRealBatchPreloadModule(createInMemorySupabase(), {
  authUserId: USER_ID,
  privateNames: ['normalizeCampaignQuestionWithoutFabrication'],
});
const normalizeCampaignQuestion = routeModule.__private_normalizeCampaignQuestionWithoutFabrication;

// The table component source remains available for presentation assertions.
const TABLE_SOURCE = fs.readFileSync(
  path.join(ROOT, 'src/components/training/games/UniversalDynamicTable.jsx'), 'utf8',
);
const SEAT_NAMES = Object.fromEntries(Object.entries(TRAINING_SEAT_CONFIGS)
  .map(([size, seats]) => [size, seats.map(seat => seat.name)]));

/** A reader with the filters of SolverPolicyService.readChartRows, counting calls. */
function fixtureChartReader(rows = CHART_ROWS) {
  const reads = [];
  const reader = async (filters = {}) => {
    reads.push({ ...filters });
    return rows
      .filter((row) => (!filters.gameType || row.game_type === filters.gameType)
        && (!filters.heroPosition || row.hero_position === filters.heroPosition)
        && (!filters.villainAction || row.villain_action === filters.villainAction)
        && (filters.stackDepth == null || row.stack_depth === Number(filters.stackDepth))
        && (filters.minStackDepth == null || row.stack_depth >= Number(filters.minStackDepth))
        && (filters.maxStackDepth == null || row.stack_depth <= Number(filters.maxStackDepth)))
      .slice(0, Math.max(1, Math.min(500, Number(filters.limit) || 25)))
      .map((row) => structuredClone(row));
  };
  return { reader, reads };
}

function engineOver(reader) {
  const engine = new DeterministicGTOEngine();
  applyDeterministicEnginePatches(engine);
  engine._solverPolicyService = new SolverPolicyService({ chartRowReader: reader });
  return engine;
}

async function quietly(run) {
  const { warn, debug } = console;
  console.warn = () => {};
  console.debug = () => {};
  try { return await run(); } finally { console.warn = warn; console.debug = debug; }
}

const yesFrequencyOf = (chart, hand) => {
  const entry = chart.hand_matrix[hand];
  return Number(isCallChart(chart) ? entry?.call : entry?.push);
};

/** The table the felt draws is stated on the question and agrees with its chart. */
function assertChartTable(scenario, chart, tableSize, label) {
  const depth = chart.stack_depth;
  const jam = /_push$/.test(chart.villain_action);
  const opener = jam ? chart.villain_action.replace(/_push$/, '').toUpperCase().replace(/P1$/, '+1') : null;
  assert.equal(scenario.tableSize, tableSize, label);
  assert.equal(scenario.equalStackBb, depth, label);
  assert.equal(scenario.heroStack, depth, label);
  assert.equal(scenario.villainStack, depth, label);
  assert.equal(scenario.chartNode, jam ? 'facing_jam' : 'first_in', label);
  assert.equal(scenario.openerSeat, opener, label);
  const expectedPot = jam ? 2.5 + depth - (opener === 'SB' ? 0.5 : 0) : 2.5;
  assert.equal(scenario.potBb, expectedPot, label);
  assert.equal(scenario.pot, expectedPot, label);
  // Nobody is both folded and still in the hand, and the count adds up.
  const hero = String(chart.hero_position).toUpperCase();
  const accounted = new Set([...scenario.foldedSeats, ...scenario.seatsBehind, hero, ...(opener ? [opener] : [])]);
  assert.equal(accounted.size, tableSize, `${label}: ${[...accounted].join(',')}`);
  assert.equal(scenario.foldedSeats.length + scenario.seatsBehind.length + 1 + (opener ? 1 : 0), tableSize, label);
  assert.equal(scenario.foldedSeats.includes(hero), false, label);
  if (opener) assert.equal(scenario.foldedSeats.includes(opener), false, label);
}

/** Everything that must be true of one question on its way to the player. */
function assertChartQuestion(question, gameId, label) {
  const config = pioQueryService.getGameConfig(gameId);
  const tableSize = PLAYER_COUNT_MAP[gameId];
  const scenario = question.scenario;
  const chart = CHART_BY_ID.get(scenario.chartArtifactId);
  assert.ok(chart, `${label}: question is not bound to a fixture chart (${scenario.chartArtifactId})`);
  assert.equal(scenario.chartScenarioHash,
    `chart|${chart.game_type}|${chart.villain_action}|${chart.hero_position}|${chart.stack_depth}`, label);
  assert.match(scenario.chartScenarioHash, /^chart\|Tournament_(?:\d+max_)?bba\|/, `${label}: not an ante chart`);
  assert.equal(question.id, `chart_${chart.chart_id}_${question.heroHand}`, label);

  // The answer is the chart's, and the hand is one the chart plays one way.
  assert.ok(Object.hasOwn(chart.hand_matrix, question.heroHand), `${label}: hand not in the chart`);
  const yes = yesFrequencyOf(chart, question.heroHand);
  assert.ok(yes >= 0.9 || yes <= 0.1, `${label}: ${question.heroHand} is mixed (${yes}) and must never be asked`);
  const yesAction = isCallChart(chart) ? 'call' : 'all_in';
  assert.equal(question.correctAnswer, yes >= 0.9 ? yesAction : 'fold', label);
  assert.deepEqual(question.options.map((option) => option.id).sort(), [yesAction, 'fold'].sort(), label);
  assert.equal(scenario.isMixedStrategy, false, label);

  // The pot on screen is the pot that was solved: blinds plus the 1 BB ante,
  // and, when the hero faces an all-in, the all-in itself (the jammer's whole
  // stack, of which a small blind's posted 0.5 BB is already part).
  assertChartTable(scenario, chart, tableSize, label);
  assert.equal(scenario.ante, 1, label);
  assert.equal(scenario.anteIncluded, true, label);

  // The stack is inside the game's declared range, and it is the chart's.
  assert.equal(scenario.stackDepth, chart.stack_depth, label);
  assert.equal(scenario.heroStack, chart.stack_depth, label);
  assert.ok(scenario.stackDepth >= config.chartMinStack && scenario.stackDepth <= config.chartMaxStack,
    `${label}: ${scenario.stackDepth} BB is outside ${config.chartMinStack}..${config.chartMaxStack}`);

  // The hero's seat exists on this game's table and carries the same name.
  assert.equal(scenario.tableSize, tableSize, label);
  assert.equal(scenario.heroPosition, chart.hero_position, label);
  assert.ok(SEAT_NAMES[tableSize].includes(scenario.heroPosition),
    `${label}: a ${tableSize}-seat table has no ${scenario.heroPosition} seat`);
  assert.equal(SEAT_NAMES[tableSize][getHeroSeatIndex(scenario.heroPosition, tableSize)], scenario.heroPosition, label);
  assert.ok(SEAT_NAMES[tableSize].includes(scenario.villainPosition),
    `${label}: a ${tableSize}-seat table has no ${scenario.villainPosition} seat`);
  return { chart, yes };
}

function assertBatchShape(questions, gameId, poolSize, { servedSubset = false } = {}) {
  assert.equal(questions.length, 20, `${gameId}: batch size`);
  const pairs = questions.map((q) => `${q.scenario.chartArtifactId}|${q.heroHand}`);
  assert.equal(new Set(pairs).size, 20, `${gameId}: a (chart, hand) was asked twice`);
  assert.equal(new Set(questions.map((q) => q.id)).size, 20, `${gameId}: duplicate ids`);
  const folds = questions.filter((q) => q.correctAnswer === 'fold').length;
  // The route generates spare candidates and serves 20 of them, so its mix
  // and spread are those of a sample, not of the engine's exact alternation.
  // Measured over 2,450 real-route batches: centred on 10 with a deviation of
  // 1.6, which is exactly 20 drawn fairly from a balanced 40. A fair draw
  // leaves 4 to 16 about once in 10,000 runs of these five games (it did in CI
  // on 2026-12-22) and leaves 2 to 18 about once in thirty million.
  const [fewest, most] = servedSubset ? [2, 18] : [8, 12];
  assert.ok(folds >= fewest && folds <= most, `${gameId}: ${folds} of 20 are folds`);
  if (servedSubset) {
    assert.ok(new Set(questions.map((q) => q.scenario.chartScenarioHash)).size >= Math.min(2, poolSize), gameId);
    return;
  }
  // No seat-and-depth is asked more often than an even spread requires.
  const perSpot = new Map();
  for (const q of questions) {
    perSpot.set(q.scenario.chartScenarioHash, (perSpot.get(q.scenario.chartScenarioHash) || 0) + 1);
  }
  assert.ok(Math.max(...perSpot.values()) <= Math.ceil(20 / poolSize),
    `${gameId}: one spot asked ${Math.max(...perSpot.values())} times with ${poolSize} charts available`);
  assert.equal(perSpot.size, Math.min(20, poolSize), `${gameId}: charts left unused while others repeated`);
}

function poolFor(gameId) {
  const config = pioQueryService.getGameConfig(gameId);
  const firstIn = { 9: 'Tournament_9max_bba', 3: 'Tournament_3max_bba' }[PLAYER_COUNT_MAP[gameId]];
  return CHART_ROWS.filter((row) => ['Tournament_bba', firstIn].includes(row.game_type)
    && row.stack_depth >= config.chartMinStack && row.stack_depth <= config.chartMaxStack);
}

test('the fixture is six real ante-chart rows and every game has charts in its range', () => {
  assert.equal(CHART_ROWS.length, 6);
  for (const row of CHART_ROWS) {
    assert.match(row.chart_id, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    assert.ok(Object.keys(row.hand_matrix).length >= 54, row.chart_id);
  }
  assert.deepEqual(CHART_GAMES.filter((gameId) => pioQueryService.getGameConfig(gameId)?.sourceOfTruth !== 'ICMIZER'), []);
  assert.deepEqual(CHART_GAMES.map((gameId) => poolFor(gameId).length), [4, 4, 1, 3, 3]);
  assert.deepEqual(CHART_GAMES.map((gameId) => PLAYER_COUNT_MAP[gameId]), [9, 9, 9, 3, 3]);
});

for (const gameId of CHART_GAMES) {
  test(`${gameId}: 20 questions from real charts survive the route's own delivery functions`, async () => {
    clearChartRowCache();
    const { reader, reads } = fixtureChartReader();
    const engine = engineOver(reader);
    const gameConfig = pioQueryService.getGameConfig(gameId);
    const batch = await quietly(() => engine.generateBatch({
      gameId,
      level: 1,
      count: 20,
      gameConfig,
      difficulty: 'standard',
      seenIds: [],
      admissibleForCaller: isTrainingQuestionCampaignEligible,
    }));

    // Problem 1: the rows are read once per batch, not twice per question.
    assert.ok(reads.length >= 1 && reads.length <= 2, `${gameId}: ${reads.length} chart reads for one batch`);
    assert.deepEqual(new Set(reads.map((filters) => `${filters.minStackDepth}..${filters.maxStackDepth}`)),
      new Set([`${gameConfig.chartMinStack}..${gameConfig.chartMaxStack}`]));

    const rejections = {};
    const delivered = batch.map((question) => normalizeCampaignQuestion(question, rejections));
    assert.deepEqual(rejections, {}, `${gameId}: the route refused engine questions`);
    assert.ok(delivered.every(Boolean), gameId);
    assertBatchShape(delivered, gameId, poolFor(gameId).length);

    const questionKind = 'CHART';
    const gameType = gameId.startsWith('mtt-') ? 'tournament' : 'sng';
    for (const question of delivered) {
      const label = `${gameId}/${question.id}`;
      const eligibility = trainingQuestionCampaignEligibility(question);
      assert.equal(eligibility.eligible, true, `${label}: ${eligibility.reason}`);
      assert.equal(isTrainingQuestionCampaignEligible(question), true, label);
      const { chart, yes } = assertChartQuestion(question, gameId, label);

      // The cache row the route would persist, and what reading it back gives.
      const row = buildTrainingCacheRow({
        question, questionId: question.id, gameId, questionKind, gameType, level: 1,
        generatedAt: '2026-11-29T00:00:00.000Z', id: null,
      });
      assert.equal(row.source_classification, 'CHART_AUDITED', label);
      const reread = cacheQuestionFromRow(row);
      assert.equal(reread.correctAnswer, question.correctAnswer, label);
      assert.equal(reread.scenario.chartScenarioHash, question.scenario.chartScenarioHash, label);

      // What the result panel says after grading.
      const mix = decisionCoaching.measuredActionFrequencies(reread, true);
      assert.ok(mix, `${label}: no measured frequencies`);
      assert.ok(Math.abs(mix[question.correctAnswer] - (question.correctAnswer === 'fold' ? 1 - yes : yes) * 100) < 1e-6,
        `${label}: the panel shows ${mix[question.correctAnswer]}% for a chart frequency of ${yes}`);
      const coaching = decisionCoaching.coachingForServedAnswer(reread, true, mix).explanation;
      for (const text of [coaching, question.explanation]) {
        assert.match(text, /computed (?:push\/fold|jam-or-fold)/i, label);
        assert.match(text, /big-blind ante/, label);
        assert.doesNotMatch(text, /audited|artifact/i, label);
        if (chart.game_type === 'Tournament_bba') {
          assert.match(text, /equilibrium for blind against blind/, label);
        } else {
          const seats = chart.game_type.match(/_(\d+)max_/)[1];
          assert.match(text, new RegExp(`model for a ${seats}-handed table`), label);
          assert.doesNotMatch(text, /equilibrium|\bexact\b(?! solution)/i, `${label}: a first-in seat is a model`);
        }
      }
      if (chart.game_type !== 'Tournament_bba') assert.match(coaching, /not an exact solution/, label);
    }
  });
}

test('chart rows are cached for the next batch; an empty or failed read is never cached', async () => {
  clearChartRowCache();
  const gameConfig = pioQueryService.getGameConfig('mtt-001');
  const request = { gameId: 'mtt-001', level: 1, count: 20, gameConfig, seenIds: [] };

  // Empty database: nothing to ask, and nothing remembered.
  const empty = fixtureChartReader([]);
  assert.deepEqual(await quietly(() => engineOver(empty.reader).generateBatch(request)), []);
  assert.equal(empty.reads.length, 2);

  // A read that fails: no questions, nothing remembered.
  let failures = 0;
  const failing = async () => { failures += 1; throw new Error('solver_policy_chart_read_failed:timeout'); };
  assert.deepEqual(await quietly(() => engineOver(failing).generateBatch(request)), []);
  assert.equal(failures, 1);

  // Rows arrive: read once (two game types), then served from memory by a
  // brand-new engine and service, which is what every request constructs.
  const first = fixtureChartReader();
  assert.equal((await quietly(() => engineOver(first.reader).generateBatch(request))).length, 20);
  assert.equal(first.reads.length, 2);
  const second = fixtureChartReader();
  const secondEngine = engineOver(second.reader);
  assert.equal((await quietly(() => secondEngine.generateBatch({ ...request, count: 50 }))).length, 50);
  assert.equal(second.reads.length, 0, 'a 50-question batch re-read rows that were already in memory');
  // mtt-008 has the same game types and depth range, so it shares the entry.
  assert.equal((await quietly(() => secondEngine.generateBatch({
    ...request, gameId: 'mtt-008', gameConfig: pioQueryService.getGameConfig('mtt-008'),
  }))).length, 20);
  assert.equal(second.reads.length, 0);
  // The single-question entry point uses the same pool.
  const single = await quietly(() => secondEngine.generateFromCharts(gameConfig, 1, []));
  assert.ok(CHART_BY_ID.has(single.scenario.chartArtifactId));
  assert.equal(second.reads.length, 0);
  // A different depth range is a different entry.
  await quietly(() => secondEngine.generateBatch({
    ...request, gameId: 'mtt-016', gameConfig: pioQueryService.getGameConfig('mtt-016'),
  }));
  assert.equal(second.reads.length, 2);

  clearChartRowCache();
  const third = fixtureChartReader();
  await quietly(() => engineOver(third.reader).generateBatch(request));
  assert.equal(third.reads.length, 2, 'clearChartRowCache did not clear');
  clearChartRowCache();
});

test('a batch stops rather than repeat a hand or ask a mixed one', async () => {
  // One chart, 139 hands, one of them mixed (76s at 0.89): 138 askable.
  clearChartRowCache();
  const gameConfig = pioQueryService.getGameConfig('mtt-016');
  const { reader } = fixtureChartReader();
  const batch = await quietly(() => engineOver(reader).generateBatch({
    gameId: 'mtt-016', level: 1, count: 200, gameConfig, seenIds: [],
  }));
  const chart = CHART_BY_ID.get('5d00efaf-64ef-4996-90f3-f41fb996ba97');
  assert.equal(batch.length, 138);
  assert.equal(new Set(batch.map((q) => q.heroHand)).size, 138);
  assert.ok(!batch.some((q) => q.heroHand === '76s'));
  assert.ok(batch.every((q) => { const f = yesFrequencyOf(chart, q.heroHand); return f >= 0.9 || f <= 0.1; }));

  // A chart with nothing but mixed hands yields no question at all.
  clearChartRowCache();
  const mixedOnly = fixtureChartReader([{
    ...chart, chart_id: randomUUID(),
    hand_matrix: { '76s': { fold: 0.4, push: 0.6 }, '85s': { fold: 0.55, push: 0.45 } },
  }]);
  assert.deepEqual(await quietly(() => engineOver(mixedOnly.reader).generateBatch({
    gameId: 'mtt-016', level: 1, count: 5, gameConfig, seenIds: [],
  })), []);
  clearChartRowCache();
});

test('hands the player has already seen are asked last, not first', async () => {
  clearChartRowCache();
  const gameConfig = pioQueryService.getGameConfig('mtt-016');
  const chart = CHART_BY_ID.get('5d00efaf-64ef-4996-90f3-f41fb996ba97');
  const pure = Object.keys(chart.hand_matrix).filter((hand) => hand !== '76s');
  const unseen = new Set(['AA', 'KK', '43s', '53s']);
  const seenIds = pure.filter((hand) => !unseen.has(hand)).map((hand) => `chart_${chart.chart_id}_${hand}`);
  const { reader } = fixtureChartReader();
  const batch = await quietly(() => engineOver(reader).generateBatch({
    gameId: 'mtt-016', level: 1, count: 4, gameConfig, seenIds,
  }));
  assert.deepEqual(new Set(batch.map((q) => q.heroHand)), unseen);
  clearChartRowCache();
});

for (const gameId of CHART_GAMES) {
  test(`${gameId}: the real route serves a full chart batch with at most two chart reads`, async () => {
    clearChartRowCache();
    const db = createInMemorySupabase({ tables: { memory_charts_gold: CHART_ROWS } });
    let chartReads = 0;
    const from = db.from;
    db.from = (table) => { if (table === 'memory_charts_gold') chartReads += 1; return from(table); };
    const { response, serverLog } = await invokeBatchPreload({
      db,
      editorialServices: protocolServices,
      authUserId: USER_ID,
      query: {
        gameId, level: '1', count: '20', gameMode: 'full', handSelection: 'all', difficulty: 'grouped',
        sessionId: `chart-e2e-${gameId}-${randomUUID()}`,
      },
    });
    const log = serverLog.map((args) => String(args[0])).join('\n');
    assert.equal(response.statusCode, 200, `${gameId}: ${JSON.stringify(response.body).slice(0, 300)}\n${log}`);
    assert.doesNotMatch(log, /refused by the campaign contract|could not be canonicalised/, gameId);
    assert.ok(chartReads >= 1 && chartReads <= 2, `${gameId}: ${chartReads} chart reads in one request`);

    const { questions } = response.body;
    assert.equal(questions.length, 20, gameId);
    const cacheRows = db.tables.get('training_question_cache') || [];
    assert.ok(cacheRows.length >= 20, `${gameId}: ${cacheRows.length} rows persisted`);
    assert.ok(cacheRows.every((row) => row.source_classification === 'CHART_AUDITED'), gameId);
    const rowById = new Map(cacheRows.map((row) => [String(row.question_id), row]));

    const served = [];
    for (const publicQuestion of questions) {
      const label = `${gameId}/${publicQuestion.id}`;
      // The player's copy carries the spot and no answer.
      assert.equal(publicQuestion.correctAnswer, undefined, label);
      assert.equal(publicQuestion.explanation, undefined, label);
      assert.equal(publicQuestion.solverPolicy, undefined, label);
      assert.ok(publicQuestion._gradingContext?.receipt, `${label}: no grading receipt`);
      assert.equal(publicQuestion.scenario.pot, publicQuestion.scenario.potBb, label);
      assert.ok(publicQuestion.scenario.pot >= 2.5, label);
      assert.equal(publicQuestion.scenario.equalStackBb, publicQuestion.scenario.stackDepth, label);
      assert.equal(publicQuestion.scenario.tableSize, PLAYER_COUNT_MAP[gameId], label);
      assert.equal(publicQuestion.scenario.ante, 1, label);
      assert.ok(publicQuestion.scenario.chartGameType, `${label}: the table cannot tell this is a chart spot`);
      // The server's copy carries the chart's answer.
      const row = rowById.get(String(publicQuestion.id));
      assert.ok(row, `${label}: served question was not persisted`);
      const stored = cacheQuestionFromRow(row);
      assert.equal(isTrainingQuestionCampaignEligible(stored), true, label);
      assertChartQuestion(stored, gameId, label);
      assert.equal(stored.scenario.stackDepth, publicQuestion.scenario.stackDepth, label);
      assert.equal(stored.scenario.heroPosition, publicQuestion.scenario.heroPosition, label);
      served.push(stored);
    }
    assertBatchShape(served, gameId, poolFor(gameId).length, { servedSubset: true });
    clearChartRowCache();
  });
}

test('the table can seat every chart seat name production uses, and shows a chart spot at its own stack', () => {
  // Seat names read from production 2026-11-29 (distinct hero_position per chart game type).
  const productionSeats = {
    9: ['SB', 'BB', 'UTG', 'UTG+1', 'MP', 'MP+1', 'HJ', 'CO', 'BTN'],
    6: ['SB', 'BB', 'UTG', 'MP', 'CO', 'BTN'],
    3: ['SB', 'BB', 'BTN'],
  };
  for (const [size, seats] of Object.entries(productionSeats)) {
    const indexes = seats.map((seat) => getHeroSeatIndex(seat, Number(size)));
    assert.equal(new Set(indexes).size, seats.length, `${size}-seat table: two chart seats share one chair`);
    for (const seat of seats) {
      // Seat 0 is the fallback for an unknown name; only BTN may land there.
      assert.equal(getHeroSeatIndex(seat, Number(size)) === 0, seat === 'BTN', `${size}-seat table cannot place ${seat}`);
    }
  }
  // The five games use 9 and 3 seats, where the plate name equals the chart name.
  for (const size of [9, 3]) {
    for (const seat of productionSeats[size]) {
      assert.equal(SEAT_NAMES[size][getHeroSeatIndex(seat, size)], seat);
    }
  }
  // 6-max charts name the second seat MP; the 6-seat ring calls that chair HJ.
  // No chart game uses six seats today. The hero is still drawn, in that chair.
  assert.equal(SEAT_NAMES[6][getHeroSeatIndex('MP', 6)], 'HJ');
  assert.deepEqual(CHART_GAMES.filter((gameId) => PLAYER_COUNT_MAP[gameId] === 6), []);

  // The 3-max felt used to paint 20 BB on every plate; a chart spot is solved
  // at one depth and must be shown at it (source pin: JSX is not rendered here).
  assert.match(TABLE_SOURCE, /const chartStackBb = scenario\.chartGameType && Number\(scenario\.heroStack \|\| scenario\.stackDepth\) > 0/);
  // A chart table takes its depth from the chart on every plate; the older
  // 3-max rule stays for anything that is not a chart table.
  assert.match(TABLE_SOURCE, /const heroStack = chartTable\s*\? chartTable\.equalStackBb\s*: solverFelt \? scenario\.heroStack\s*: activeGameFormat === 'spins'\s*\? \(chartStackBb \?\? 20\)/);
  assert.match(TABLE_SOURCE, /const villainStack = chartTable\s*\? chartTable\.equalStackBb\s*: solverFelt \? scenario\.villainStack\s*: activeGameFormat === 'spins'\s*\? \(chartStackBb \?\? 20\)/);
});

// ── Facing a first-in all-in from an earlier seat ('<seat>_push') ───────────

function assertFacingJamQuestion(question, label) {
  const chart = CHART_BY_ID.get(question.scenario.chartArtifactId);
  const opener = JAM_OPENER_TEXT[chart.villain_action];
  assert.ok(opener, label);
  // The served text names who moved all-in and from where, and the hero's seat.
  for (const text of [question.question, question.scenario.action]) {
    assert.match(text, new RegExp(`${opener.replace(/^the /, '[Tt]he ')}.*moves all-in`), label);
    assert.match(text, chart.hero_position === 'SB' ? /[Yy]ou(?: are)? in the Small Blind/ : /[Yy]ou(?: are)? in the Big Blind/, label);
    assert.match(text, new RegExp(`^${/_(\d)max_/.exec(chart.game_type)[1]}-handed, 1 BB ante, ${chart.stack_depth} BB stacks\\.`), label);
  }
  assert.match(question.question, /Should you call\?$/, label);
  assert.equal(question.scenario.villainPosition, { utg_push: 'UTG', btn_push: 'BTN' }[chart.villain_action], label);
  assert.deepEqual(question.options.map((option) => option.id).sort(), ['call', 'fold'], label);
  assert.doesNotMatch(question.explanation, /audited|artifact/i, label);
  assert.match(question.explanation, new RegExp(`facing a first-in all-in from ${question.scenario.villainPosition}`), label);
}

test('mtt-001 also asks the blinds to call or fold against a first-in all-in, from the same two reads', async () => {
  clearChartRowCache();
  const rows = [...CHART_ROWS, ...FACING_JAM_ROWS];
  const { reader, reads } = fixtureChartReader(rows);
  const engine = engineOver(reader);
  const gameConfig = pioQueryService.getGameConfig('mtt-001');
  let facing = 0;
  let total = 0;
  const facingSpots = new Set();
  for (let round = 0; round < 12; round += 1) {
    const batch = await quietly(() => engine.generateBatch({
      gameId: 'mtt-001', level: 1, count: 20, gameConfig, seenIds: [],
      admissibleForCaller: isTrainingQuestionCampaignEligible,
    }));
    const rejections = {};
    const delivered = batch.map((question) => normalizeCampaignQuestion(question, rejections));
    assert.deepEqual(rejections, {});
    assert.equal(delivered.length, 20);
    assert.equal(new Set(delivered.map((q) => `${q.scenario.chartArtifactId}|${q.heroHand}`)).size, 20);
    const folds = delivered.filter((q) => q.correctAnswer === 'fold').length;
    assert.ok(folds >= 8 && folds <= 12, `${folds} of 20 are folds`);
    for (const question of delivered) {
      const label = `mtt-001/${question.id}`;
      const eligibility = trainingQuestionCampaignEligibility(question);
      assert.equal(eligibility.eligible, true, `${label}: ${eligibility.reason}`);
      const { chart, yes } = assertChartQuestion(question, 'mtt-001', label);
      total += 1;
      if (!FACING_JAM_ROWS.includes(chart)) continue;
      facing += 1;
      facingSpots.add(chart.chart_id);
      assertFacingJamQuestion(question, label);
      // Graded from the chart: the persisted policy and the result panel.
      const row = buildTrainingCacheRow({
        question, questionId: question.id, gameId: 'mtt-001', questionKind: 'CHART', gameType: 'tournament',
        level: 1, generatedAt: '2026-11-30T00:00:00.000Z', id: null,
      });
      const reread = cacheQuestionFromRow(row);
      assert.equal(reread.correctAnswer, yes >= 0.9 ? 'call' : 'fold', label);
      const mix = decisionCoaching.measuredActionFrequencies(reread, true);
      assert.ok(Math.abs(mix.call - yes * 100) < 1e-6, label);
      const coaching = decisionCoaching.coachingForServedAnswer(reread, true, mix).explanation;
      assert.match(coaching, /computed push\/fold model for a 9-handed table with the big-blind ante gives (?:Call|Fold) a frequency/, label);
      assert.match(coaching, /not an exact solution/, label);
    }
  }
  // The whole run cost two reads: the first batch's. Every later batch was memory.
  assert.equal(reads.length, 2);
  assert.equal(facingSpots.size, 2, 'both facing-a-jam charts in range should have been asked');
  // About a third of the draws (240 questions; two such charts against four others).
  assert.ok(facing / total > 0.2 && facing / total < 0.47, `facing-a-jam share was ${(facing / total).toFixed(3)}`);
  clearChartRowCache();
});

test('the real route serves facing-a-jam questions for mtt-001 with at most two chart reads', async () => {
  let servedFacing = 0;
  for (let attempt = 0; attempt < 6 && servedFacing === 0; attempt += 1) {
    clearChartRowCache();
    const db = createInMemorySupabase({ tables: { memory_charts_gold: [...CHART_ROWS, ...FACING_JAM_ROWS] } });
    let chartReads = 0;
    const from = db.from;
    db.from = (table) => { if (table === 'memory_charts_gold') chartReads += 1; return from(table); };
    const { response, serverLog } = await invokeBatchPreload({
      db,
      editorialServices: protocolServices,
      authUserId: USER_ID,
      query: {
        gameId: 'mtt-001', level: '1', count: '20', gameMode: 'full', handSelection: 'all', difficulty: 'grouped',
        sessionId: `chart-e2e-facing-${randomUUID()}`,
      },
    });
    const log = serverLog.map((args) => String(args[0])).join('\n');
    assert.equal(response.statusCode, 200, `${JSON.stringify(response.body).slice(0, 300)}\n${log}`);
    assert.doesNotMatch(log, /refused by the campaign contract|could not be canonicalised/);
    assert.ok(chartReads >= 1 && chartReads <= 2, `${chartReads} chart reads in one request`);
    const rowById = new Map((db.tables.get('training_question_cache') || []).map((row) => [String(row.question_id), row]));
    const served = response.body.questions.map((publicQuestion) => {
      const stored = cacheQuestionFromRow(rowById.get(String(publicQuestion.id)));
      const label = `route/mtt-001/${publicQuestion.id}`;
      assert.equal(isTrainingQuestionCampaignEligible(stored), true, label);
      const { chart } = assertChartQuestion(stored, 'mtt-001', label);
      if (FACING_JAM_ROWS.includes(chart)) {
        servedFacing += 1;
        assertFacingJamQuestion(stored, label);
        // The player's own copy names the opener too, and carries no answer.
        assert.match(publicQuestion.question, /moves all-in/, label);
        assert.equal(publicQuestion.question, stored.question, label);
        assert.equal(publicQuestion.correctAnswer, undefined, label);
      }
      return stored;
    });
    assertBatchShape(served, 'mtt-001', 6, { servedSubset: true });
  }
  assert.ok(servedFacing > 0, 'six real-route batches served no facing-a-jam question');
  clearChartRowCache();
});

test('a 3-max facing-a-jam question carries the depth the felt now shows', async () => {
  clearChartRowCache();
  const { reader, reads } = fixtureChartReader([...CHART_ROWS, ...FACING_JAM_ROWS]);
  const gameConfig = pioQueryService.getGameConfig('spins-004');
  const batch = await quietly(() => engineOver(reader).generateBatch({
    gameId: 'spins-004', level: 1, count: 20, gameConfig, seenIds: [],
  }));
  assert.ok(reads.length <= 2);
  const facing = batch.map((q) => normalizeCampaignQuestion(q)).filter((q) => q.scenario.chartSourceNode === 'btn_push');
  assert.ok(facing.length > 0, 'no 3-max facing-a-jam question in a batch of 20');
  for (const question of facing) {
    assertChartQuestion(question, 'spins-004', question.id);
    assertFacingJamQuestion(question, question.id);
    // UniversalDynamicTable reads exactly these two fields for the 3-max plates
    // (chartStackBb, pinned in the table test above).
    assert.equal(question.scenario.chartGameType, 'Tournament_3max_bba');
    assert.equal(Number(question.scenario.heroStack || question.scenario.stackDepth), 8);
    assert.equal(question.scenario.heroPosition, 'SB');
    assert.equal(question.scenario.villainPosition, 'BTN');
  }
  clearChartRowCache();
});

test('a chart game reads its question cache newest first; other games are unchanged', async () => {
  const orderedReads = async (gameId) => {
    clearChartRowCache();
    const db = createInMemorySupabase({ tables: { memory_charts_gold: CHART_ROWS } });
    const orders = [];
    const from = db.from;
    db.from = (table) => {
      const query = from(table);
      if (table !== 'training_question_cache') return query;
      const order = query.order;
      query.order = (column, options) => { orders.push([column, options?.ascending]); return order(column, options); };
      return query;
    };
    const { response } = await invokeBatchPreload({
      db,
      editorialServices: protocolServices,
      authUserId: USER_ID,
      query: {
        gameId, level: '1', count: '20', gameMode: 'full', handSelection: 'all', difficulty: 'grouped',
        sessionId: `chart-e2e-order-${gameId}-${randomUUID()}`,
      },
    });
    assert.equal(response.statusCode, 200, gameId);
    return orders;
  };
  assert.deepEqual(await orderedReads('mtt-001'), [['generated_at', false]]);
  assert.deepEqual(await orderedReads('cash-001'), []);
  clearChartRowCache();
});
