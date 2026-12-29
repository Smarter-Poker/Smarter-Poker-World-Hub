/**
 * The two verified solved spots are dealt, bounded and graded from their rows.
 *
 * The verified solver catalog holds two spots: family hu_cash (button against
 * the big blind, two players to the flop, on a six-handed table), 100 BB, button,
 * flop 2c4c7c (checked to: a continuation-bet decision) and its turn child
 * 2c4c7c2d (bet, called, checked to: a turn barrel decision). Before this
 * change no game reached them: the spot-type gate looked for a token in the
 * scenario hash and a catalog hash has none, so every game fell back to
 * concept questions.
 *
 * Same source/geometry boundary as the real-geometry attestation suite: the
 * real DeterministicGTOEngine with its runtime patches, SolverPolicyService,
 * the question and delivery contracts and the real `batch-preload` route. The
 * infrastructure substitution is the Supabase client. Editorial admission is
 * explicitly isolated by the shared test reviewer; this fixture is not an
 * approved production pool. The real gate has separate refusal/revocation tests.
 * The catalog rows carry the
 * production rows' ids, hashes, nodes, action codes, pot, stack, rake and tree
 * geometry (read 2026-11-29); the per-combo numbers are synthetic, with a
 * third of the combos outside the range as a real export has.
 */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  ROOT,
  createInMemorySupabase,
  invokeBatchPreload,
  load,
} from '../tests/helpers/trainingBatchPreloadHarness.mjs';

const { deterministicEngine } = await load('src/engines/DeterministicGTOEngine.js');
const { applyDeterministicEnginePatches } = await load('src/engines/deterministicEnginePatches.js');
applyDeterministicEnginePatches(deterministicEngine);
const { pioQueryService } = await load('src/services/PIOQueryService.js');
const v2Matrix = await load('src/utils/v2Matrix.js');
const delivery = await load('src/lib/training/trainingAttemptDelivery.mjs');
const { getGameScenarioConfig } = await load('src/config/GameScenarioMap.ts');
const { solverTableFromRow } = await load('src/engines/deterministicEnginePatches.js');
const { getPlayerCount } = await load('src/data/PLAYER_COUNT_MAP.js');

const USER_ID = '3f2b6c1e-8d4a-4b7f-9e2c-1a5d7f9b3c6e';
const FLOP_ID = '2d7b403c-e4d3-4c20-bff8-ed5db7ecb50a';
const TURN_ID = '21d75135-faa8-4c0d-acbe-91b55c98daf0';
const FLOP_HASH = 'hu_cash_BTN_100bb_2c4c7c';
const TURN_HASH = 'turn_hu_cash_BTN_100bb_2c4c7c2d';
const MAX_PER_SPOT = 3;

const RANKS = '23456789TJQKA';
const SUITS = 'cdhs';
const cardIndex = (card) => RANKS.indexOf(card[0]) * 4 + SUITS.indexOf(card[1]);
const comboIndex = (cards) => {
  const [low, high] = cards.map(cardIndex).sort((a, b) => a - b);
  return (high * (high - 1)) / 2 + low;
};
const PATTERNS = Object.freeze([
  [0.4, 0.3, 0.2, 0.1], [0.1, 0.2, 0.6, 0.1], [0.15, 0.15, 0.2, 0.5], [0, 0, 0, 1], [1, 0, 0, 0],
]);

/** One provenance-complete catalog row, exactly as training_solver_spot_candidates_v1 returns it. */
function solverRow({ id, board, street, node, actions, hero = 'IP' }) {
  const dead = new Set(board.map(cardIndex));
  const frequencies = Object.fromEntries(actions.map((code) => [code, new Array(1326).fill(0)]));
  const handEvs = new Array(1326).fill(null);
  for (let high = 1; high < 52; high += 1) {
    for (let low = 0; low < high; low += 1) {
      const index = (high * (high - 1)) / 2 + low;
      // Board-dead combos and combos outside the range carry no strategy mass.
      if (dead.has(low) || dead.has(high) || index % 3 === 0) continue;
      handEvs[index] = 2 + (index % 97) / 100;
      const pattern = PATTERNS[index % PATTERNS.length];
      actions.forEach((code, position) => { frequencies[code][index] = pattern[position]; });
    }
  }
  const position = hero === 'IP' ? 'BTN' : 'BB';
  const scenarioHash = `${street === 'flop' ? '' : `${street}_`}hu_cash_${position}_100bb_${board.join('')}`;
  return {
    id,
    scenario_hash: scenarioHash,
    game_type: 'hu_cash',
    stack_depth: 100,
    street,
    solver_version: 'PioSOLVER 3.0.1',
    solver_binary_checksum: 'a1'.repeat(32),
    machine_id: 'M1',
    pipeline_commit: 'b2'.repeat(20),
    manifest_version: '5',
    manifest_checksum: 'c3'.repeat(32),
    source_artifact_checksum: createHash('sha256').update(`${scenarioHash}|${node}`).digest('hex'),
    quality_status: 'validated',
    audited_at: '2026-10-24T00:00:00.000Z',
    strategy_matrix_v2: {
      solver: 'PioSOLVER',
      combo_order: v2Matrix.V2_COMBO_ORDER,
      range_combo_order: v2Matrix.V2_COMBO_ORDER,
      source_combo_order_schema: v2Matrix.V2_SOURCE_COMBO_ORDER_SCHEMA,
      source_combo_order_sha256: 'd4'.repeat(32),
      training_game_contracts_sha256: 'e5'.repeat(32),
      oop_range_checksum: 'f6'.repeat(32),
      ip_range_checksum: '07'.repeat(32),
      rake: '0.05 10',
      tree_geometry: 'srp_parameterized_four_action_v3',
      pot_bb: 5.5,
      eff_stack_bb: 97.5,
      exploitability_pct: 0.48236363636363633,
      board: [...board],
      street,
      position,
      oop_player: 'BB',
      ip_player: 'BTN',
      hero,
      node,
      convergence: {
        schema: 'piosolver.calc-results.v1',
        source_command: 'calc_results',
        accuracy_fraction: 0.005,
        starting_pot_chips: 550,
        achieved_exploitability_chips: 2.653,
        achieved_exploitability_fraction: 0.004823636363636363,
      },
      actions: actions.map((code) => (code === 'c'
        ? { key: 'check', code, size_pct: 0 }
        : {
          key: `bet_chips_${code.slice(1)}`,
          code,
          size_pct: null,
          size_chips: Number(code.slice(1)),
          size_semantics: v2Matrix.V2_ACTION_SIZE_SEMANTICS,
        })),
      frequencies,
      hand_evs_bb: handEvs,
    },
  };
}

const flopRow = () => solverRow({
  id: FLOP_ID, board: ['2c', '4c', '7c'], street: 'flop', node: 'r:0:c', actions: ['b688', 'b412', 'b182', 'c'],
});
const turnRow = () => solverRow({
  id: TURN_ID, board: ['2c', '4c', '7c', '2d'], street: 'turn', node: 'r:0:c:b412:c:2d:c', actions: ['b2130', 'b1442', 'b865', 'c'],
});
const productionCatalog = () => [flopRow(), turnRow()];
const ROW_BY_ID = new Map(productionCatalog().map((row) => [row.id, row]));

async function quietly(operation) {
  const originals = [console.warn, console.debug, console.log];
  console.warn = () => {};
  console.debug = () => {};
  console.log = () => {};
  try {
    return await operation();
  } finally {
    [console.warn, console.debug, console.log] = originals;
  }
}

function withRandom(value, operation) {
  const original = Math.random;
  Math.random = () => value;
  return Promise.resolve().then(operation).finally(() => { Math.random = original; });
}

const isSolver = (q) => q?.source === 'DETERMINISTIC_SOLVER';
const isConcept = (q) => q?.source === 'CURATED_SCENARIO';
const rowIdOf = (q) => String(q.id).match(/^pio_([0-9a-f-]{36})_/)?.[1] || null;

/** The engine batch a game gets, routed exactly as batch-preload routes it. */
async function engineBatch(gameId, { catalogRows = productionCatalog(), count = 40, failCatalogRpc = false, ...extra } = {}) {
  const db = createInMemorySupabase({ catalogRows, failCatalogRpc });
  deterministicEngine.setSupabaseClient(db);
  const scenarioConfig = getGameScenarioConfig(gameId);
  return quietly(() => deterministicEngine.generateBatch({
    gameId,
    level: 1,
    count,
    gameConfig: pioQueryService.getGameConfig(gameId),
    targetPositions: scenarioConfig?.positions || undefined,
    difficulty: 'standard',
    scenarioLevels: scenarioConfig?.scenarioLevels || undefined,
    spotTypes: scenarioConfig?.spotTypes || undefined,
    stackDepths: scenarioConfig?.stackDepths || undefined,
    admissibleForCaller: delivery.isTrainingQuestionCampaignEligible,
    ...extra,
  }));
}

/** A solver question's answer key must be the row's own numbers for that exact combo. */
function assertGradedFromRow(question) {
  const row = ROW_BY_ID.get(rowIdOf(question));
  assert.ok(row, `${question.id} names a catalog row`);
  const matrix = row.strategy_matrix_v2;
  assert.equal(question.scenario.scenarioHash, row.scenario_hash);
  assert.equal(question.scenario.solverNode, matrix.node);
  assert.deepEqual(question.boardCards, matrix.board);
  assert.equal(question.heroCards.length, 2);
  for (const card of question.heroCards) assert.ok(!matrix.board.includes(card), `${card} is not on the board`);
  const index = comboIndex(question.heroCards);
  const expected = matrix.actions.map((action) => matrix.frequencies[action.code][index]);
  const total = expected.reduce((sum, value) => sum + value, 0);
  assert.ok(Math.abs(total - 1) < 1e-6, `${question.heroCards.join('')} is inside the solved range (mass ${total})`);
  assert.equal(question.options.length, matrix.actions.length, 'one option per solver action, none invented');
  const served = question.options.map((option) => question.frequencies[option.id]);
  served.forEach((value, position) => {
    assert.ok(Math.abs(value - expected[position]) < 1e-6,
      `${question.id} ${question.options[position].id}: served ${value}, row ${expected[position]}`);
  });
  const best = expected.indexOf(Math.max(...expected));
  assert.equal(question.correctAnswer, question.options[best].id, `${question.id} correct answer is the row's top action`);
  assert.equal(question.options.at(-1).id, 'check');
  assert.equal(delivery.isTrainingQuestionCampaignEligible(question), true);
}

function assertHonestConcept(question) {
  assert.equal(question.dataQuality, 'CURATED', question.id);
  assert.match(String(question.evidenceDisclosure || ''), /no solver-exact frequency or EV is claimed/i);
  assert.equal(rowIdOf(question), null);
  assert.ok(!question.scenario?.solverNode, `${question.id} carries no solver node`);
}

async function requestBatch(gameId, { catalogRows = productionCatalog(), tables = {}, failCatalogRpc = false } = {}) {
  const db = createInMemorySupabase({ catalogRows, tables, failCatalogRpc });
  const { response } = await invokeBatchPreload({
    db,
    authUserId: USER_ID,
    query: {
      gameId,
      level: '1',
      count: '20',
      gameMode: 'full',
      handSelection: 'all',
      difficulty: 'standard',
      sessionId: `solved-spots-${gameId}-${randomUUID()}`,
    },
  });
  return { response, db };
}

// ── The pool each game is given ────────────────────────────────────────────
test('the production pool fetch gives each game the solved spot its subject names', async () => {
  const poolFor = async (gameId, catalogRows = productionCatalog()) => {
    deterministicEngine.setSupabaseClient(createInMemorySupabase({ catalogRows }));
    const scenarioConfig = getGameScenarioConfig(gameId);
    const pool = await quietly(() => deterministicEngine.fetchSolverPool(
      pioQueryService.getGameConfig(gameId), 1, 125, null,
      { stackDepths: scenarioConfig?.stackDepths, spotTypes: scenarioConfig?.spotTypes },
    ));
    return pool === null ? null : pool.map((row) => row.scenario_hash).sort();
  };
  assert.deepEqual(await poolFor('cash-002'), [FLOP_HASH]); // C-Bet Academy
  assert.deepEqual(await poolFor('cash-011'), [FLOP_HASH]);
  assert.deepEqual(await poolFor('cash-004'), [TURN_HASH]);
  assert.deepEqual(await poolFor('cash-013'), [TURN_HASH]);
  // Same family and stack, different subject: fails closed.
  for (const gameId of ['cash-003', 'cash-006', 'cash-007', 'cash-014', 'cash-021']) {
    assert.equal(await poolFor(gameId), null, gameId);
  }
  // A catalog holding only a row this game's subject is not: still closed.
  assert.equal(await poolFor('cash-002', [turnRow()]), null);
  assert.equal(await poolFor('cash-004', [flopRow()]), null);
  const bigBlindFirst = solverRow({
    id: '3e7b403c-e4d3-4c20-bff8-ed5db7ecb50a', board: ['2c', '4c', '7c'], street: 'flop', node: 'r:0', actions: ['b688', 'b412', 'b182', 'c'], hero: 'OOP',
  });
  assert.equal(await poolFor('cash-002', [bigBlindFirst]), null);
  assert.equal(await poolFor('cash-002', []), null);
});

test('the unpatched engine pool fetch applies the same gate', async () => {
  const original = Object.getPrototypeOf(deterministicEngine).fetchSolverPool;
  deterministicEngine.setSupabaseClient(createInMemorySupabase({ catalogRows: productionCatalog() }));
  const config = pioQueryService.getGameConfig('cash-002');
  const fetch = (spotTypes) => quietly(() => original.call(deterministicEngine, config, 1, 125, null, { stackDepths: [100], spotTypes }));
  assert.deepEqual((await fetch(['rfi', 'bb_defense', 'cbet'])).map((row) => row.scenario_hash), [FLOP_HASH]);
  assert.deepEqual((await fetch(['turn_barrel'])).map((row) => row.scenario_hash), [TURN_HASH]);
  assert.equal(await fetch(['rfi', 'bb_defense']), null);
  assert.equal((await fetch(undefined)).length, 2);
});

// ── What the engine builds ─────────────────────────────────────────────────
test('a batch holds at most three hands of the spot and the rest are honest concept questions', async () => {
  const hands = new Set();
  for (let round = 0; round < 8; round += 1) {
    const batch = await engineBatch('cash-002');
    const solver = batch.filter(isSolver);
    const concepts = batch.filter(isConcept);
    // The concept bank holds 25 questions for a game and level, so a request
    // for 40 candidates comes back with every one of them plus the solver hands.
    assert.ok(concepts.length >= 20, `${concepts.length} concept questions top the batch up`);
    assert.equal(solver.length + concepts.length, batch.length, 'nothing else is in the batch');
    assert.ok(solver.length >= 1 && solver.length <= MAX_PER_SPOT, `${solver.length} solver hands`);
    assert.ok(solver.length / batch.length < 0.5);
    assert.equal(new Set(batch.map((q) => q.id)).size, batch.length, 'no duplicate question ids');
    assert.equal(new Set(solver.map((q) => q.heroCards.join(''))).size, solver.length, 'no repeated hand');
    for (const question of solver) {
      assert.equal(rowIdOf(question), FLOP_ID, 'cash-002 is dealt the flop spot only');
      assertGradedFromRow(question);
      hands.add(question.heroHand);
    }
    concepts.forEach(assertHonestConcept);
  }
  // Rounds do not deal the same three hands over and over.
  assert.ok(hands.size > MAX_PER_SPOT, `only ${[...hands].join(', ')} across eight rounds`);
});

test('the turn spot is dealt by the turn-barrel games with its real pot and sizes', async () => {
  const batch = await engineBatch('cash-004');
  const solver = batch.filter(isSolver);
  assert.ok(batch.filter(isConcept).length >= 20);
  assert.ok(solver.length >= 1 && solver.length <= MAX_PER_SPOT);
  for (const question of solver) {
    assert.equal(rowIdOf(question), TURN_ID);
    assertGradedFromRow(question);
    // 5.5 BB flop pot plus a 4.12 BB bet and call.
    assert.equal(question.scenario.pot, 13.74);
    assert.deepEqual(question.options.map((option) => option.id), ['bet_125_04pct', 'bet_74_96pct', 'bet_32_97pct', 'check']);
  }
  batch.filter(isConcept).forEach(assertHonestConcept);
});

test('a twenty-question batch from both spots is at most six solver hands', async () => {
  // No scenario map routing: the engine sees the whole two-spot pool.
  const db = createInMemorySupabase({ catalogRows: productionCatalog() });
  deterministicEngine.setSupabaseClient(db);
  for (let round = 0; round < 5; round += 1) {
    const batch = await quietly(() => deterministicEngine.generateBatch({
      gameId: 'cash-002', level: 1, count: 20, gameConfig: pioQueryService.getGameConfig('cash-002'), difficulty: 'standard',
    }));
    assert.equal(batch.length, 20);
    const solver = batch.filter(isSolver);
    assert.ok(solver.length <= 6, `${solver.length} of 20`);
    for (const id of [FLOP_ID, TURN_ID]) {
      assert.ok(solver.filter((q) => rowIdOf(q) === id).length <= MAX_PER_SPOT);
    }
    solver.forEach(assertGradedFromRow);
    assert.equal(batch.filter(isConcept).length, 20 - solver.length);
  }
});

test('hands this player has already been dealt are passed over', async () => {
  const first = (await engineBatch('cash-002')).filter(isSolver);
  const seenHands = new Set(first.map((q) => q.heroHand));
  for (let round = 0; round < 6; round += 1) {
    const next = (await engineBatch('cash-002', { seenIds: first.map((q) => q.id) })).filter(isSolver);
    for (const question of next) assert.equal(seenHands.has(question.heroHand), false, question.heroHand);
  }
});

test('the game fails closed to concept questions', async () => {
  const allConcepts = (batch, label) => {
    assert.ok(batch.length > 0, `${label}: a batch is still served`);
    assert.equal(batch.filter(isSolver).length, 0, `${label}: no solver hand`);
    batch.forEach(assertHonestConcept);
  };
  allConcepts(await engineBatch('cash-002', { catalogRows: [] }), 'empty catalog');
  allConcepts(await engineBatch('cash-002', { failCatalogRpc: true }), 'catalog unavailable');
  allConcepts(await engineBatch('cash-002', { catalogRows: [turnRow()] }), 'no row of this subject');
  allConcepts(await engineBatch('cash-006'), 'a game of another subject');
  // A caller that would refuse every solver hand gets none of them.
  allConcepts(await engineBatch('cash-002', {
    admissibleForCaller: (question) => !isSolver(question) && delivery.isTrainingQuestionCampaignEligible(question),
  }), 'caller refuses solver hands');
  // A row whose provenance is incomplete is never admitted.
  const unsealed = flopRow();
  delete unsealed.strategy_matrix_v2.training_game_contracts_sha256;
  allConcepts(await engineBatch('cash-002', { catalogRows: [unsealed] }), 'unsealed row');
});

test('a single-question request deals the solved spot only its share of the time', async () => {
  const high = await withRandom(0.99, () => engineBatch('cash-002', { count: 1 }));
  assert.equal(high.length, 1);
  assert.equal(isConcept(high[0]), true);
  const low = await withRandom(0, () => engineBatch('cash-002', { count: 1 }));
  assert.equal(low.length, 1);
  assert.equal(isSolver(low[0]), true);
  assertGradedFromRow(low[0]);
});

// ── The real route ─────────────────────────────────────────────────────────
test('route: C-Bet Academy serves a full round with a bounded number of solver hands', async () => {
  let roundsWithSolver = 0;
  const persisted = new Map();
  for (let round = 0; round < 6; round += 1) {
    const { response, db } = await requestBatch('cash-002');
    assert.equal(response.statusCode, 200, JSON.stringify(response.body).slice(0, 300));
    const questions = response.body.questions;
    assert.equal(questions.length, 20);
    const solver = questions.filter(isSolver);
    assert.ok(solver.length <= MAX_PER_SPOT, `${solver.length} solver hands in one round`);
    if (solver.length > 0) roundsWithSolver += 1;
    for (const question of solver) {
      assert.equal(question.scenario.scenarioHash, FLOP_HASH);
      assert.deepEqual(question.boardCards, ['2c', '4c', '7c']);
      // The browser copy carries no answer key.
      for (const key of ['correctAnswer', 'frequencies', 'gtoFrequencies', 'rawFrequencies', 'explanation']) {
        assert.equal(key in question, false, `public question exposes ${key}`);
      }
    }
    assert.equal(questions.filter(isConcept).length, 20 - solver.length);
    // The stored answer key of every solver hand is the row's own.
    for (const row of db.tables.get('training_question_cache') || []) {
      persisted.set(row.question_id, row);
      if (isSolver(row.question_data)) assertGradedFromRow(row.question_data);
    }
  }
  assert.ok(roundsWithSolver > 0, 'six rounds and the solved spot was never dealt');
});

test('route: a cache that has collected many hands of the spot still serves at most three', async () => {
  // Collect real persisted rows, produced by the route itself, until the
  // shared cache holds well over three hands of the one spot.
  const collected = new Map();
  for (let round = 0; round < 40; round += 1) {
    const { db } = await requestBatch('cash-002');
    for (const row of db.tables.get('training_question_cache') || []) collected.set(row.question_id, row);
    if ([...collected.values()].filter((row) => isSolver(row.question_data)).length >= 9) break;
  }
  const rows = [...collected.values()];
  const cachedSolver = rows.filter((row) => isSolver(row.question_data));
  assert.ok(cachedSolver.length >= 9, `collected only ${cachedSolver.length} solver hands`);
  for (let round = 0; round < 6; round += 1) {
    const { response } = await requestBatch('cash-002', { tables: { training_question_cache: rows } });
    assert.equal(response.statusCode, 200, JSON.stringify(response.body).slice(0, 300));
    assert.equal(response.body.questions.length, 20);
    const solver = response.body.questions.filter(isSolver);
    assert.ok(solver.length <= MAX_PER_SPOT, `${solver.length} hands of one board from a cache of ${cachedSolver.length}`);
  }
});

test('route: a game of another subject and an empty catalog serve concept questions only', async () => {
  for (const [gameId, options] of [['cash-006', {}], ['cash-002', { catalogRows: [] }], ['cash-002', { failCatalogRpc: true }]]) {
    const { response } = await requestBatch(gameId, options);
    assert.equal(response.statusCode, 200, `${gameId}: ${JSON.stringify(response.body).slice(0, 200)}`);
    assert.equal(response.body.questions.length, 20);
    assert.equal(response.body.questions.filter(isSolver).length, 0, gameId);
  }
});

test('route source: the per-spot bound covers seat-widening, cached, and generated rows, never a fixed selection', () => {
  const route = fs.readFileSync(path.join(ROOT, 'pages/api/training/batch-preload.js'), 'utf8');
  assert.match(route, /import \{ capHandsPerSolvedSpot \} from '\.\.\/\.\.\/\.\.\/src\/lib\/training\/solverSpotTypes\.mjs';/);
  assert.equal((route.match(/capHandsPerSolvedSpot\(/g) || []).length, 3);
  assert.match(route, /capHandsPerSolvedSpot\(seatMatchedRows, \{ questionOf: \(row\) => row\?\.question_data \}\)/);
  assert.match(route, /capHandsPerSolvedSpot\(usable, \{ questionOf: \(row\) => row\?\.question_data \}\)/);
  assert.match(route, /capHandsPerSolvedSpot\(\s*\[\.\.\.cachedQuestions, \.\.\.solverQuestions\]/);
  assert.match(route, /const boundsSolvedSpotRepeats = !duelPayload\s*&& !isSingleHandRecovery\s*&& !attestationContinuationPrecommit;/);
  assert.doesNotMatch(route, /syncedResolution\??\.questions/);
});

// ── What table the player is shown ─────────────────────────────────────────
test('the solve is a six-max button-versus-big-blind pot, proven from its own numbers and pinned ranges', () => {
  // 100 BB stacks, 97.5 BB behind, 5.5 BB in the pot: 2.5 BB each plus a
  // folded small blind's 0.5 BB. A two-seat hand has no third blind.
  for (const row of productionCatalog()) {
    assert.deepEqual(solverTableFromRow(row), {
      playersToFlop: 2, preflopContributionBb: 2.5, deadMoneyBb: 0.5, ringGame: true,
    });
  }
  // A true heads-up pot (no dead money) is not called a ring game.
  const headsUp = flopRow();
  headsUp.strategy_matrix_v2.pot_bb = 5;
  assert.equal(solverTableFromRow(headsUp).ringGame, false);
  assert.equal(solverTableFromRow({ stack_depth: 100, strategy_matrix_v2: {} }), null);
  assert.equal(solverTableFromRow({ stack_depth: 100, strategy_matrix_v2: { pot_bb: 4, eff_stack_bb: 97.5 } }), null);

  // The pipeline contract the rows were solved under names the same pot and
  // stacks and the input ranges, by checksum.
  const phases = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/preflop-deep/phases.json'), 'utf8'));
  const phase = phases.phases.find((entry) => entry.id === 'hu_cash_100bb_BTNvsBB');
  assert.ok(phase, 'the solve phase contract is present');
  assert.deepEqual(
    [phase.pot_chips, phase.eff_chips, phase.stack, phase.ip_player, phase.oop_player, phase.ip_range, phase.oop_range],
    [550, 9750, 100, 'BTN', 'BB', 'RFI_BTN_100.txt', 'BBflat_vs_BTN_100.txt'],
  );
  assert.ok(phases.bounded_canary_contracts.some((entry) => (
    entry.phase_id === phase.id && entry.parent_artifact_id === FLOP_ID && entry.child_artifact_id === TURN_ID
  )), 'the two catalog rows belong to that phase');
  // Those range files come from the ring-game generator: its openers are
  // UTG, MP, CO and BTN, and the button opens well under half the deck.
  const ranges = fs.readFileSync(path.join(ROOT, 'scripts/preflop-deep/make_ranges.py'), 'utf8');
  for (const seat of ['UTG', 'MP', 'CO', 'BTN']) assert.match(ranges, new RegExp(`^ "${seat}": ?\\[`, 'm'), seat);
  assert.match(ranges, /open\(f"\{d\}\/RFI_\{seat\}_100\.txt","w"\)/);
  assert.match(ranges, /open\(f"\{d\}\/BBflat_vs_\{seat\}_100\.txt","w"\)/);
});

test('a solved-spot question is shown on the six-handed table as button against big blind, and never called heads-up', async () => {
  for (const gameId of ['cash-002', 'cash-011', 'cash-004', 'cash-013']) {
    assert.equal(getPlayerCount(gameId), 6, `${gameId} paints a six-handed table`);
    const solver = (await engineBatch(gameId)).filter(isSolver);
    assert.ok(solver.length > 0, gameId);
    for (const question of solver) {
      const { scenario } = question;
      assert.equal(scenario.heroPosition, 'BTN');
      assert.equal(scenario.villainPosition, 'BB');
      assert.deepEqual(scenario.solverTable, { playersToFlop: 2, preflopContributionBb: 2.5, deadMoneyBb: 0.5, ringGame: true });
      // Nothing in the question forces the felt to a two-seat table: the
      // table reads scenario.format (and only then the game's own type).
      for (const key of ['format', 'tableSize', 'playerCount', 'chartGameType']) {
        assert.equal(key in scenario, false, `scenario.${key} would override the game's table`);
      }
      // No wording anywhere in the served question says heads-up.
      assert.doesNotMatch(JSON.stringify({ ...question, rawFrequencies: undefined }), /heads[ -]?up|\bHU\b/i);
      assert.equal(scenario.context.gameFormat, 'Cash');
      // The preflop line is the one the pinned ranges are (button opens, big
      // blind flats); no size and no other seat's action is asserted.
      assert.equal(scenario.context.preflopAction, 'BTN raises first in and BB calls');
      assert.match(question.question, /^BTN raises first in and BB calls\. (Flop|Turn): \[/);
      assert.match(question.question, /BB checks to you\. Pot: (5\.5|13\.7)bb\./);
      // The felt builds its action history from scenario.action alone.
      assert.equal(scenario.action, 'BB checks to BTN');
      for (const key of ['actionHistory', 'actions', 'preflop_actions']) assert.equal(key in scenario, false, key);
    }
  }
});

test('the felt takes its seat count from the question format or the game, not from the solver family', () => {
  const table = fs.readFileSync(path.join(ROOT, 'src/components/training/games/UniversalDynamicTable.jsx'), 'utf8');
  assert.match(table, /if \(scenario\?\.format\) \{\s*return normalizeGameFormat\(scenario\.format\);/);
  assert.match(table, /if \(activeGameFormat === 'hu'\) return 2;/);
  assert.match(table, /if \(activeGameFormat === 'cash'\) return 6;/);
  assert.doesNotMatch(table, /scenario\??\.gameType === 'hu_cash'|pioGameType/);
});
