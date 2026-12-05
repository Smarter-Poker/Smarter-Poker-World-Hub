/**
 * Campaign batch-preload across every canonical Training game, in-process,
 * through the REAL route (tests/helpers/trainingBatchPreloadHarness.mjs) with
 * an empty database: no cached questions, no admitted solver artifact, no
 * chart rows. That is the state in which the route must generate or fail
 * closed honestly, and it is the state the 2026-09-22 production smoke found
 * for cash-001 (engine generated 40, route answered 404).
 *
 * Expectations come from each game's own config, not from a wish list:
 *   - SCENARIO games generate from local authored banks and must deliver a
 *     full signed campaign batch;
 *   - the two declared-preflop PioSOLVER games (cash-001, cash-008) generate
 *     local static range frequencies, which the Phase 6 authority contract
 *     (trainingAttemptDelivery.mjs, `local_range_provenance_missing`, pinned
 *     by training-question-delivery-authority) keeps out of progress-bearing
 *     attempts. With no cache they therefore fail closed - and the route must
 *     now SAY SO in its server log instead of only "engines returned empty";
 *   - every other PioSOLVER game reads the admitted solver catalog and every
 *     ICMIZER game reads audited chart rows; with an empty database they have
 *     nothing to generate and must fail closed without a 500.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import {
  createInMemorySupabase,
  invokeBatchPreload,
  invokeGetQuestion,
  load,
} from '../tests/helpers/trainingBatchPreloadHarness.mjs';

const { TRAINING_LIBRARY } = await load('src/data/TRAINING_LIBRARY.js');
const { pioQueryService } = await load('src/services/PIOQueryService.js');
const { getGameConfig } = await load('src/config/gameConfigs.js');
const gradingReceipt = await load('src/lib/training/gradingReceipt.mjs');
const { distinctMathCurriculumSuffix, distinctMathQuestionId, filterCachedRowsForGame } =
  await load('src/lib/training/cacheContract.mjs');
const { trainingMasteryMinimum } = await load('src/lib/training/sessionAttemptContract.mjs');
const { buildTrainingQuestionSnapshot } = await load('src/lib/training/trainingAttemptDelivery.mjs');

const USER_ID = '3f2b6c1e-8d4a-4b7f-9e2c-1a5d7f9b3c6e';
const GAME_IDS = TRAINING_LIBRARY.map((game) => game.id);
const PREFLOP_LOCAL_RANGE_GAMES = ['cash-001'];

function classify(gameId) {
  const declared = pioQueryService.getGameConfig(gameId);
  const engine = getGameConfig(gameId)?.engine;
  if (declared?.sourceOfTruth === 'SCENARIO' || engine === 'SCENARIO') return 'scenario_bank';
  if (declared?.sourceOfTruth === 'ICMIZER') return 'chart_rows_required';
  if (declared?.sourceOfTruth === 'PioSOLVER' && declared.pioStreet === 'preflop') {
    return 'preflop_local_range';
  }
  if (declared?.sourceOfTruth === 'PioSOLVER') return 'solver_catalog_required';
  return 'unknown';
}

async function requestCampaignBatch(gameId, level, difficulty = 'grouped', db = createInMemorySupabase()) {
  const result = await invokeBatchPreload({
    db,
    authUserId: USER_ID,
    query: {
      gameId,
      level: String(level),
      count: '20',
      gameMode: 'full',
      handSelection: 'all',
      difficulty,
      sessionId: `matrix-${gameId}-${level}-${randomUUID()}`,
    },
  });
  const refusalLine = result.serverLog
    .map((args) => String(args[0]))
    .find((line) => /engine candidates for .* were refused by the campaign contract/.test(line)) || null;
  return { ...result, db, refusalLine };
}

const PRIVATE_KEY_RE = /^(?:correct|gtofrequenc|frequenc|rawfrequenc|solverpolicy|nextstreetcontinuation|explanation|evdata|_difficulty|_original|contractdistractor|distribution)/;
function privateKeysIn(value, trail = '$') {
  if (Array.isArray(value)) return value.flatMap((item, index) => privateKeysIn(item, `${trail}[${index}]`));
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, child]) => [
    ...(PRIVATE_KEY_RE.test(key.toLowerCase().replace(/[^a-z0-9_]/g, '')) ? [`${trail}.${key}`] : []),
    ...privateKeysIn(child, `${trail}.${key}`),
  ]);
}

test('the canonical library still has 107 games and every one is classified', () => {
  assert.equal(GAME_IDS.length, 107);
  assert.deepEqual(GAME_IDS.filter((gameId) => classify(gameId) === 'unknown'), []);
  assert.deepEqual(GAME_IDS.filter((gameId) => classify(gameId) === 'preflop_local_range'), PREFLOP_LOCAL_RANGE_GAMES);
});

const CURATED_DISCLOSURE = 'Expert-authored poker concept; no solver-exact frequency or EV is claimed.';

function assertHonestCuratedBatch({ response, db, refusalLine }, gameId, { street = null } = {}) {
  assert.equal(response.statusCode, 200, `${gameId}: ${JSON.stringify(response.body).slice(0, 300)} ${refusalLine || ''}`);
  assert.equal(refusalLine, null, `${gameId}: nothing should have been generated only to be refused`);
  const { questions } = response.body;
  assert.equal(questions.length, 20, gameId);
  assert.deepEqual(privateKeysIn(questions), [], gameId);
  for (const question of questions) {
    assert.equal(question.options?.length, 4, `${gameId}/${question.id}`);
    assert.equal(new Set(question.options.map((option) => option.text)).size, 4, `${gameId}/${question.id}`);
    assert.equal(question.sourceClassification, 'CURATED', `${gameId}/${question.id}`);
    assert.equal(question.dataQuality, 'CURATED', `${gameId}/${question.id}`);
    assert.equal(question.evidenceDisclosure, CURATED_DISCLOSURE, `${gameId}/${question.id}`);
    assert.notEqual(question.solverProvenance?.verified, true, `${gameId}/${question.id} must not claim a solve`);
    if (street) assert.equal(question.scenario?.street, street, `${gameId}/${question.id}`);
    assert.ok(question._gradingContext?.receipt, `${gameId}/${question.id}: no receipt`);
  }
  const cacheRows = db.tables.get('training_question_cache') || [];
  assert.equal(cacheRows.length, 20, gameId);
  assert.ok(cacheRows.every((row) => row.source_classification === 'CURATED'), gameId);
}

test('cash-001 Level 1 (the production smoke request) delivers a full honest campaign batch', async () => {
  // Before this change the route logged "engine generated 40 ... engines
  // returned empty" and answered 404: the preflop branch of generateBatch
  // returned forty local static range spots that the Phase 6 authority
  // contract refuses for progress-bearing attempts, and never reached the
  // authored-concept fallback the other 78 solver games take.
  const result = await requestCampaignBatch('cash-001', 1);
  assertHonestCuratedBatch(result, 'cash-001', { street: 'preflop' });
});

test('Distinct math allocations replace serving eligibility, preserve predecessor rows, and redact answer metrics', async () => {
  for (const [gameId, variant] of [['cash-005', 'plo4'], ['mtt-022', 'nlh'], ['mtt-023', 'nlh'], ['adv-013', 'nlh'], ['cash-016', 'nlh']]) {
    const suffix = distinctMathCurriculumSuffix(gameId, variant);
    const initial = await requestCampaignBatch(gameId, 1);
    assertHonestCuratedBatch(initial, gameId);
    const currentRows = initial.db.tables.get('training_question_cache');
    assert.ok(currentRows.every((row) => row.question_data.scenario.exactMathMetrics), gameId);
    const legacyRows = currentRows.map((row, index) => {
      assert.ok(row.question_id.endsWith(suffix), row.question_id);
      const priorSuffix = gameId === 'cash-005' ? '_plo4_cash_math_v2' : '';
      const legacyId = `curated_${gameId}_L1_rfi_0_${index}${priorSuffix}`;
      return { ...row, question_id: legacyId, question_data: { ...row.question_data, id: legacyId } };
    });
    const db = createInMemorySupabase({ tables: { training_question_cache: legacyRows } });
    const { response } = await requestCampaignBatch(gameId, 1, 'grouped', db);
    assert.equal(response.statusCode, 200, JSON.stringify(response.body).slice(0, 300));
    assert.equal(response.body.questions.length, 20);
    assert.equal(new Set(response.body.questions.map(({ question }) => question)).size, 20, gameId);
    for (const question of response.body.questions) {
      assert.ok(question.id.endsWith(suffix), question.id);
      assert.equal(question.scenario.exactMathMetrics, undefined);
      assert.ok(question._gradingContext?.receipt);
      if (gameId === 'cash-016') {
        const [, bet, pot] = question.question.match(/bets ([\d.]+) BB into a ([\d.]+) BB pot/);
        assert.equal(question.scenario.pot, Number(pot));
        assert.equal(question.scenario.toCall, Number(bet));
      }
    }
    const persistedRows = db.tables.get('training_question_cache');
    for (const legacy of legacyRows) {
      assert.deepEqual(persistedRows.find((row) => row.question_id === legacy.question_id), legacy);
    }

    const seenAll = Array.from({ length: 60 }, (_, index) => ({
      user_id: USER_ID, game_id: gameId, question_id: distinctMathQuestionId(gameId, 1, index, suffix),
    }));
    const older = Array.from({ length: 130 }, (_, index) => {
      const row = legacyRows[index % legacyRows.length];
      return { ...row, question_id: `${row.question_id}_${index}`, generated_at: '2000-01-01T00:00:00.000Z' };
    });
    const warmDb = createInMemorySupabase({ tables: {
      training_question_cache: [...older, ...currentRows],
      user_seen_questions: seenAll,
    } });
    const warm = await requestCampaignBatch(gameId, 1, 'grouped', warmDb);
    assert.equal(warm.response.statusCode, 200, JSON.stringify(warm.response.body).slice(0, 300));
    assert.equal(new Set(warm.response.body.questions.map(({ question }) => question)).size, 20, gameId);
    assert.ok(warm.response.body.questions.every(({ id }) => id.endsWith(suffix)));

    const mastery = await requestCampaignBatch(gameId, 12);
    assert.equal(mastery.response.statusCode, 200, JSON.stringify(mastery.response.body).slice(0, 300));
    assert.equal(mastery.response.body.questions.length, 30);
    assert.equal(new Set(mastery.response.body.questions.map(({ question }) => question)).size, 30, gameId);
  }
});

for (const [gameId, variant] of [
  ['mtt-023', 'nlh'], ['cash-016', 'nlh'], ['mtt-022', 'nlh'],
  ['adv-013', 'nlh'], ['cash-005', 'plo4'],
]) {
  test(`${gameId} deals 20 distinct signed problems after the player's finite math curriculum runs out`, async (t) => {
    const suffix = distinctMathCurriculumSuffix(gameId, variant);
    const curriculumIds = Array.from({ length: 60 }, (_, i) => distinctMathQuestionId(gameId, 1, i, suffix));
    for (const seenCount of [60, 59]) {
      await t.test(`${seenCount} of 60 prior problems and a cold cache`, async () => {
        // The seen-history PostgREST cap is 2,000; older curricula must not crowd out this level.
        const unrelatedIds = gameId === 'mtt-023'
          ? Array.from({ length: 2001 }, (_, i) => `legacy_${gameId}_${i}`) : [];
        const history = [...unrelatedIds, ...curriculumIds.slice(0, seenCount)].map((questionId) => ({
          user_id: USER_ID, game_id: gameId, question_id: questionId,
        }));
        const db = createInMemorySupabase({ tables: { user_seen_questions: history } });
        const delivered = await requestCampaignBatch(gameId, 1, 'grouped', db);
        assertHonestCuratedBatch(delivered, gameId);
        const questions = delivered.response.body.questions;
        const issued = new Set(questions.map((question) => question.id));
        assert.equal(issued.size, 20);
        assert.equal(new Set(questions.map((question) => question.question)).size, 20);
        for (const id of issued) assert.ok(curriculumIds.includes(id), id);
        if (seenCount === 59) assert.equal(questions[0].id, curriculumIds[59], 'the last unseen problem comes first');
      });
    }
  });
}

for (const [gameId, authoredSeat, wrongSeat] of [['mtt-023', 'BTN', 'BB'], ['cash-016', 'BB', 'BTN']]) {
  test(`${gameId} single-question fallback binds distinct ordinals and recovers the issued problem`, async (t) => {
    // Use the same rotation on every request to make an accidental duplicate deterministic.
    t.mock.method(Math, 'random', () => 0);
    const suffix = distinctMathCurriculumSuffix(gameId, 'nlh');
    const history = Array.from({ length: 60 }, (_, index) => ({
      user_id: USER_ID, game_id: gameId, question_id: distinctMathQuestionId(gameId, 1, index, suffix),
    }));
    const db = createInMemorySupabase({ tables: { user_seen_questions: history } });
    const sessionId = randomUUID();
    const single = async (ordinal) => {
      const { response } = await invokeGetQuestion({
        db, authUserId: USER_ID, query: {
          gameId, level: '1', variant: 'nlh', targetPositions: authoredSeat,
          difficulty: 'grouped', sessionId, handOrdinal: String(ordinal),
        },
      });
      assert.equal(response.statusCode, 200, JSON.stringify(response.body).slice(0, 300));
      const question = response.body.question;
      assert.ok(question.id.endsWith(suffix));
      assert.equal(question.scenario.heroPosition, authoredSeat);
      assert.equal(question._gradingContext.handOrdinal, ordinal);
      assert.ok(question._gradingContext.receipt);
      return question;
    };
    const first = await single(1);
    const second = await single(2);
    assert.notEqual(first.id, second.id);
    assert.notEqual(first.question, second.question);
    assert.equal((await single(1)).id, first.id);
    assert.equal((await single(2)).id, second.id);
    assert.equal(db.tables.get('training_attempt_hands').length, 2);
  });

  test(`${gameId} refuses the wrong explicit seat on both serving routes with cold and populated caches`, async () => {
    const seed = await requestCampaignBatch(gameId, 1);
    const rows = seed.db.tables.get('training_question_cache');
    assert.ok(rows.length && rows.every((row) => row.question_data.scenario.heroPosition === authoredSeat));
    for (const cache of [[], rows]) {
      for (const invoke of [invokeBatchPreload, invokeGetQuestion]) {
        const db = createInMemorySupabase({ tables: { training_question_cache: cache } });
        const { response } = await invoke({
          db, authUserId: USER_ID, query: {
            gameId, level: '1', variant: 'nlh', targetPositions: wrongSeat,
            difficulty: 'grouped', sessionId: randomUUID(), count: '20',
          },
        });
        assert.equal(response.statusCode, 422);
        assert.equal(response.body.code, 'TRAINING_ATTEMPT_SELECTION_INVALID');
        assert.match(response.body.error, new RegExp(`\\b${authoredSeat}\\b`));
        assert.equal((db.tables.get('training_attempt_hands') || []).length, 0);
      }
    }
  });
}

test('all 60 authored PLO cash problems remain campaign-eligible at every level', async () => {
  const gameId = 'cash-005';
  const suffix = distinctMathCurriculumSuffix(gameId, 'plo4');
  for (let level = 1; level <= 12; level += 1) {
    const seen = Array.from({ length: 60 }, (_, slot) => ({
      user_id: USER_ID, game_id: gameId, question_id: distinctMathQuestionId(gameId, level, slot, suffix),
    }));
    const db = createInMemorySupabase({ tables: { user_seen_questions: seen } });
    const { response, refusalLine } = await requestCampaignBatch(gameId, level, 'grouped', db);
    assert.equal(response.statusCode, 200, `Level ${level}: ${JSON.stringify(response.body).slice(0, 200)}`);
    assert.equal(refusalLine, null, `Level ${level}: ${refusalLine}`);
    assert.equal(new Set(response.body.questions.map((question) => question.id)).size, trainingMasteryMinimum(level));
  }
});

test('PLO cash slot 58 replaces only its old cache identity and leaves its historical snapshot intact', async () => {
  const gameId = 'cash-005';
  const suffix = distinctMathCurriculumSuffix(gameId, 'plo4');
  const oldId = `curated_${gameId}_L1_math_58${suffix}`;
  const correctedId = distinctMathQuestionId(gameId, 1, 58, suffix);
  const seen = Array.from({ length: 60 }, (_, slot) => ({
    user_id: USER_ID, game_id: gameId, question_id: `curated_${gameId}_L1_math_${slot}${suffix}`,
  }));
  const seed = createInMemorySupabase({ tables: { user_seen_questions: seen } });
  await requestCampaignBatch(gameId, 1, 'grouped', seed);
  const corrected = seed.tables.get('training_question_cache').find((row) => row.question_id === correctedId);
  assert.ok(corrected && correctedId !== oldId, 'the corrected slot should be the only unseen problem');
  const oldQuestion = { ...corrected.question_data, id: oldId };
  const oldRow = { ...corrected, question_id: oldId, question_data: oldQuestion };
  const oldSnapshot = buildTrainingQuestionSnapshot({ canonicalQuestion: oldQuestion, gameId, level: 1 });
  const config = pioQueryService.getGameConfig(gameId);
  assert.deepEqual(filterCachedRowsForGame([oldRow, corrected], config), [corrected]);
  const db = createInMemorySupabase({ tables: {
    training_question_cache: [oldRow], training_question_snapshots: [oldSnapshot], user_seen_questions: seen,
  } });
  const { response } = await requestCampaignBatch(gameId, 1, 'grouped', db);
  assert.equal(response.statusCode, 200);
  const ids = response.body.questions.map((question) => question.id);
  assert.ok(ids.includes(correctedId));
  assert.ok(!ids.includes(oldId));
  assert.deepEqual(db.tables.get('training_question_cache').find((row) => row.question_id === oldId), oldRow);
  assert.deepEqual(db.tables.get('training_question_snapshots').find((row) => row.snapshot_key === oldSnapshot.snapshot_key), oldSnapshot);
});

for (const gameId of PREFLOP_LOCAL_RANGE_GAMES) {
  for (const level of [1, 8]) {
    test(`${gameId} L${level}: a declared-preflop game takes the authored preflop fallback, not a refused range batch`, async () => {
      const result = await requestCampaignBatch(gameId, level);
      assertHonestCuratedBatch(result, gameId, { street: 'preflop' });
    });
  }
}

test('the local static range generator is untouched for callers that do not require campaign authority', async () => {
  const { deterministicEngine } = await load('src/engines/DeterministicGTOEngine.js');
  const { applyDeterministicEnginePatches } = await load('src/engines/deterministicEnginePatches.js');
  const { isTrainingQuestionCampaignEligible, trainingQuestionCampaignEligibility } = await load('src/lib/training/trainingAttemptDelivery.mjs');
  applyDeterministicEnginePatches(deterministicEngine);
  deterministicEngine.setSupabaseClient(createInMemorySupabase());
  const gameConfig = pioQueryService.getGameConfig('cash-001');
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    const practice = await deterministicEngine.generateBatch({
      gameId: 'cash-001', level: 1, count: 20, gameConfig, difficulty: 'standard', seenIds: [],
    });
    assert.equal(practice.length, 20);
    assert.ok(practice.every((question) => question.scenario?.street === 'preflop'
      && String(question.legacySource || question.source).toUpperCase() === 'LOCAL_SOLVER_RANGES'
      && question.solverProvenance?.verified !== true));
    // The exact contract that keeps these out of a campaign attempt.
    assert.equal(trainingQuestionCampaignEligibility(practice[0]).eligible, false);

    const campaign = await deterministicEngine.generateBatch({
      gameId: 'cash-001', level: 1, count: 20, gameConfig, difficulty: 'standard', seenIds: [],
      admissibleForCaller: isTrainingQuestionCampaignEligible,
    });
    assert.equal(campaign.length, 20);
    assert.ok(campaign.every((question) => question.source === 'CURATED_SCENARIO'
      && question.scenario?.street === 'preflop'
      && isTrainingQuestionCampaignEligible(question)));

    // A predicate that admits the range spots keeps them: the fallback is a
    // consequence of the caller's contract, not a relabelling of the corpus.
    const admitted = await deterministicEngine.generateBatch({
      gameId: 'cash-001', level: 1, count: 20, gameConfig, difficulty: 'standard', seenIds: [],
      admissibleForCaller: () => true,
    });
    assert.ok(admitted.every((question) => String(question.legacySource || question.source).toUpperCase() === 'LOCAL_SOLVER_RANGES'));
  } finally {
    console.warn = originalWarn;
  }
});

test('every SCENARIO game delivers 20 unique valid authored questions and persists the successful batch', async () => {
  const scenarioGames = GAME_IDS.filter((gameId) => classify(gameId) === 'scenario_bank');
  assert.ok(scenarioGames.length >= 20, scenarioGames.join(','));
  for (const gameId of scenarioGames) {
    const result = await requestCampaignBatch(gameId, 1);
    const { response, refusalLine, db } = result;
    assert.equal(response.statusCode, 200, `${gameId}: ${JSON.stringify(response.body).slice(0, 300)}`);
    assert.equal(refusalLine, null, `${gameId}: ${refusalLine}`);
    const questions = result.response.body.questions;
    assert.equal(questions.length, 20, gameId);
    assert.equal(new Set(questions.map(({ id }) => id)).size, 20, `${gameId}: duplicate ids`);
    assert.equal(new Set(questions.map(({ question }) => question)).size, 20, `${gameId}: duplicate prompts`);
    assert.deepEqual(privateKeysIn(questions), [], `${gameId}: public answer leak`);
    for (const question of questions) {
      assert.equal(question.options?.length, 4, `${gameId}/${question.id}`);
      assert.equal(new Set(question.options.map(({ text }) => text)).size, 4, `${gameId}/${question.id}`);
      assert.equal(question.sourceClassification, 'CURATED', `${gameId}/${question.id}`);
      assert.equal(question.dataQuality, 'CURATED', `${gameId}/${question.id}`);
      assert.notEqual(question.solverProvenance?.verified, true, `${gameId}/${question.id}`);
      assert.ok(question._gradingContext?.receipt, `${gameId}/${question.id}: no receipt`);
    }
    const cacheRows = db.tables.get('training_question_cache') || [];
    assert.equal(cacheRows.length, 20, `${gameId}: wrong persistence count`);
    assert.ok(cacheRows.every((row) => row.source_classification === 'CURATED'),
      `${gameId}: non-curated cache row`);
  }
});

test('every other PioSOLVER game takes the same honest authored fallback with an empty catalog', async () => {
  const solverGames = GAME_IDS.filter((gameId) => classify(gameId) === 'solver_catalog_required');
  assert.equal(solverGames.length, 76, solverGames.join(','));
  for (const gameId of solverGames) {
    const result = await requestCampaignBatch(gameId, 1);
    assertHonestCuratedBatch(result, gameId);
    assert.ok(result.db.calls.catalogPages >= 1, `${gameId}: the admitted solver catalog must be consulted first`);
  }
});

test('chart games fail closed without audited chart rows and never 500', async () => {
  const chartGames = GAME_IDS.filter((gameId) => classify(gameId) === 'chart_rows_required');
  assert.deepEqual(chartGames, ['mtt-001', 'mtt-005', 'mtt-008', 'mtt-009', 'mtt-011', 'mtt-016', 'mtt-020', 'spins-004', 'spins-007']);
  for (const gameId of chartGames) {
    const { response, refusalLine, db } = await requestCampaignBatch(gameId, 1);
    assert.equal(response.statusCode, 404, `${gameId}: ${JSON.stringify(response.body).slice(0, 160)}`);
    assert.match(String(response.body.error), /No questions available/);
    assert.equal(refusalLine, null, gameId);
    assert.equal((db.tables.get('training_question_cache') || []).length, 0, gameId);
  }
});

test('the signed receipt binds the requested campaign identity and the public shape leaks no secret', async () => {
  const { response } = await requestCampaignBatch('cash-001', 1);
  assert.equal(response.statusCode, 200, JSON.stringify(response.body).slice(0, 200));
  const receipt = String(response.body.questions[0]._gradingContext.receipt);
  const payload = JSON.parse(Buffer.from(receipt.split('.')[0], 'base64url').toString('utf8'));
  assert.equal(payload.gameId, 'cash-001');
  assert.equal(payload.level, 1);
  assert.equal(payload.sub, USER_ID);
  assert.equal(payload.practiceOnly, false);
  assert.equal(payload.countsTowardCompletion, true);
  assert.equal(payload.sessionKind, 'campaign');
  assert.doesNotMatch(JSON.stringify(response.body), /TRAINING_GRADING_RECEIPT_SECRET|service_role/i);
  assert.equal(typeof gradingReceipt.toPublicTrainingQuestion, 'function');
});
