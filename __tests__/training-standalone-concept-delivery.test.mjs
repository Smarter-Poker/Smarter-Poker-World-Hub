import { lessons, exerciseGameType } from '../src/lib/training/catalogLessons.mjs';
import assert from 'node:assert/strict';
import { test as nodeTest } from 'node:test';
import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import { resolvePresetForGame, resolveArenaPresetForGame } from '../src/lib/training/trainingPresets.mjs';
import { normalizeTrainingSessionConfig } from '../src/lib/training/sessionConfigContract.mjs';
import { isStandalonePsychologyQuestion } from '../src/lib/training/cacheContract.mjs';
import { APPROVED_TRAINING_QUESTION_REVIEWS } from '../src/lib/training/approvedQuestionReviews.mjs';
import * as runtimeGate from '../src/lib/training/questionReviewGate.mjs';
import * as runtimeReceipts from '../src/lib/training/gradingReceipt.mjs';
import * as runtimeAttempts from '../src/lib/training/trainingAttemptDelivery.mjs';
import { buildTrainingCacheRow, cacheQuestionFromRow } from '../src/lib/training/cacheTruthPersistence.mjs';
import { stablePolicyJson } from '../src/lib/training/solverPolicyContract.js';

// Load the real review/receipt/attempt modules before the maintained handler
// harness installs its explicitly isolated historical-fixture import hook.
const { createInMemorySupabase, createEditorialReviewTestServices, invokeBatchPreload, invokeGetQuestion } =
  await import('../tests/helpers/trainingBatchPreloadHarness.mjs');
const editorialServices = await createEditorialReviewTestServices(APPROVED_TRAINING_QUESTION_REVIEWS);
const packets = JSON.parse(fs.readFileSync(new URL('../docs/training/reviews/2026-12-09-cooler-cage.json', import.meta.url))).packets;
const additions = JSON.parse(fs.readFileSync(new URL('../docs/training/reviews/2026-12-13-cooler-cage.json', import.meta.url))).packets;
const tiltPackets = JSON.parse(fs.readFileSync(new URL('../docs/training/reviews/2026-12-13-tilt-control.json', import.meta.url))).packets;
const evPackets = JSON.parse(fs.readFileSync(new URL('../docs/training/reviews/2026-12-13-ev-calculations.json', import.meta.url))).packets;
const comboPackets = JSON.parse(fs.readFileSync(new URL('../docs/training/reviews/2026-12-13-combo-counting.json', import.meta.url))).packets;
const mindPackets = ['autopilot-escape', 'mind-master', 'session-limits'].flatMap(slug =>
  JSON.parse(fs.readFileSync(new URL(`../docs/training/reviews/2026-12-13-${slug}.json`, import.meta.url))).packets);
const flopPackets = JSON.parse(fs.readFileSync(new URL('../docs/training/reviews/2026-12-13-flop.json', import.meta.url))).packets;
const mixedPackets = JSON.parse(fs.readFileSync(new URL('../docs/training/reviews/2026-12-13-mixed-strategies.json', import.meta.url))).packets;
const suitPackets = JSON.parse(fs.readFileSync(new URL('../docs/training/reviews/2026-12-13-suit-comparisons.json', import.meta.url))).packets;
const extraPackets = ['mental-skills','position-power','texture-reading', ...['adv','cash','mtt','spins'].map(key => 'catalog-'+key)].flatMap(slug =>
  JSON.parse(fs.readFileSync(new URL(`../docs/training/reviews/2026-12-13-${slug}.json`, import.meta.url))).packets);
const allRows = [...extraPackets, ...suitPackets, ...mixedPackets, ...flopPackets, ...packets, ...additions, ...tiltPackets, ...evPackets, ...comboPackets, ...mindPackets].map(({ question, review }, index) => {
  runtimeGate.assertTrainingQuestionReviewed(question);
  const row = buildTrainingCacheRow({
    question: structuredClone(question), questionId: question.id, gameId: question.gameId,
    questionKind: question.gameId.startsWith('psy-') ? 'SCENARIO' : 'PIO',
    gameType: exerciseGameType(question.gameId), level: question.gameId.startsWith('psy-') ? question.level : 1,
    id: `11111111-1111-4111-8111-${String(index + 1).padStart(12, '0')}`,
    generatedAt: '2026-12-09T19:47:49.760Z',
  });
  // This is the actual PostgreSQL checksum recorded in the maintained review
  // packet, never a newly minted approval or test-only editorial ledger.
  row.policy_checksum = review.evidence.policyChecksum;
  runtimeGate.assertTrainingQuestionReviewed(cacheQuestionFromRow(row));
  return row;
});
const completeBank = allRows.filter(row => row.game_id === 'psy-003');
assert.equal(completeBank.length, 30);
const rows = completeBank.slice(0, 20);
assert.equal(rows.length, 20);
const sourceRows = new Map(allRows.map(row => [row.question_id, row]));
const secret = randomBytes(32).toString('hex');
const userId = '22222222-2222-4222-8222-222222222222';
// The network is refused only while one of this file's tests runs, and each
// test proves it made no attempt. It was once replaced for the whole process
// at import time, so every other file imported into the same process lost fetch.
//
// ONE THIRD PER FILE (2026-12-25). Node starts test files alphabetically and
// cannot split one, so this file (46 s of 157) ran last and alone, in every pull
// request and in every production build. The -part-2 and -part-3 files import
// this one and take the other thirds, so the three run beside each other.
// __tests__/the-slowest-training-suite-is-three-files.law.test.mjs holds them together.
const PARTS = 3;
const PART = Number(globalThis.__conceptDeliveryPart ?? 1);
let declared = 0;
function test(name, fn) {
  if (declared++ % PARTS !== PART - 1) return undefined;
  return nodeTest(name, async (t) => {
    const priorFetch = globalThis.fetch;
    let networkAttempts = 0;
    globalThis.fetch = async () => { networkAttempts += 1; throw new Error('No network in concept delivery regression'); };
    try {
      await fn(t);
    } finally {
      globalThis.fetch = priorFetch;
    }
    assert.equal(networkAttempts, 0);
  });
}

function database(seed = rows) {
  const db = createInMemorySupabase({ tables: { training_question_cache: seed } });
  const originalRpc = db.rpc.bind(db);
  db.attemptStarts = [];
  db.rpc = (name, params) => {
    if (name === 'fn_start_training_attempt_v2') db.attemptStarts.push(structuredClone(params));
    return originalRpc(name, params);
  };
  const originalFrom = db.from.bind(db);
  db.from = table => {
    const query = originalFrom(table);
    if (table !== 'training_question_cache') return query;
    const upsert = query.upsert.bind(query), then = query.then.bind(query);
    let proposed = null;
    query.upsert = (value, options) => {
      proposed = Array.isArray(value) ? value : [value];
      for (const row of proposed) {
        assert.equal(stablePolicyJson(row.canonical_policy), stablePolicyJson(sourceRows.get(row.question_id)?.canonical_policy));
      }
      return upsert(value, options);
    };
    query.then = (resolve, reject) => then(result => {
      if (proposed && !result.error) {
        // Model only the PG jsonb checksum boundary after proving unchanged
        // installed policy. The real review and signing checks stay enabled.
        for (const row of proposed) {
          db.tables.get(table).find(item => item.question_id === row.question_id).policy_checksum = sourceRows.get(row.question_id).policy_checksum;
        }
        const checksum = row => row && ({ ...row, policy_checksum: sourceRows.get(row.question_id).policy_checksum });
        result.data = Array.isArray(result.data) ? result.data.map(checksum) : checksum(result.data);
      }
      return resolve ? resolve(result) : result;
    }, reject);
    return query;
  };
  return db;
}

function browserQuery(preset = resolvePresetForGame('psy-003')) {
  const config = normalizeTrainingSessionConfig({ ...preset, configType: 'catalog-preset' });
  return {
    gameId: 'psy-003', level: '1', count: '20', handOrdinal: '1',
    gameMode: config.gameMode, handSelection: config.handSelection, difficulty: config.difficultyMode,
    ...(config.heroPosition ? { targetPositions: config.heroPosition } : {}),
    ...(config.variant ? { variant: config.variant } : {}),
    ...(config.bettingStructure ? { bettingStructure: config.bettingStructure } : {}),
    ...(config.format ? { format: config.format } : {}),
  };
}

const routes = [['batch-preload', invokeBatchPreload, 20], ['get-question', invokeGetQuestion, 1]];
for (const [route, invoke, count] of routes) {
  for (const legacyDefaults of [true, false]) test(`${route}: ${legacyDefaults ? 'historical' : 'current'} browser defaults preserve the signed concept`, async () => {
    const query = browserQuery(legacyDefaults ? resolvePresetForGame('psy-003') : resolveArenaPresetForGame('psy-003'));
    if (legacyDefaults) assert.deepEqual({ variant: query.variant, position: query.targetPositions, format: query.format },
      { variant: 'nlh', position: 'BTN', format: 'cash' });
    else for (const field of ['variant', 'format', 'bettingStructure', 'targetPositions', 'targetStreet']) assert.equal(query[field], undefined);
    const db = database();
    const { response, serverLog } = await invoke({ db, query, authUserId: userId, editorialServices,
      env: { TRAINING_GRADING_RECEIPT_SECRET: secret } });
    assert.equal(response.statusCode, 200, JSON.stringify({ body: response.body, serverLog }));
    const delivered = response.body.questions || [response.body.question];
    assert.equal(delivered.length, count);
    assert.equal(response.body.targetHands, 20);
    assert.equal(db.attemptStarts.length, 1);
    const selection = {
      gameMode: 'full', handSelection: 'all', targetStreet: null,
      ...(legacyDefaults ? { variant: 'nlh', bettingStructure: 'no_limit', format: 'cash' } : {}),
      ...(legacyDefaults && route === 'get-question' ? { targetPositions: ['BTN'] } : {}),
    };
    assert.equal(db.attemptStarts[0].p_config_hash, runtimeAttempts.trainingAttemptConfigHash({
      ...selection, gameId: 'psy-003', level: 1, sessionKind: 'campaign', difficultyMode: 'grouped', targetHands: 20,
    }));
    if (count === 20) assert.deepEqual(delivered.map(q => q.id).sort(), rows.map(row => row.question_id).sort());
    for (const question of delivered) {
      const canonical = cacheQuestionFromRow(sourceRows.get(question.id));
      runtimeGate.assertTrainingQuestionReviewed(canonical);
      const verified = runtimeReceipts.verifyTrainingGradingReceipt(question._gradingContext.receipt, {
        userId, canonicalQuestion: canonical, secret,
      });
      assert.equal(verified.payload.questionId, question.id);
      assert.equal(question.question, canonical.question);
      assert.equal(question.options.length, 4);
      assert.deepEqual(question.options.map(({ id, text }) => ({ id, text })), canonical.options.map(({ id, text }) => ({ id, text })));
      assert.equal(question.correctAnswer, undefined);
      assert.equal(question.solverPolicy, undefined);
      for (const field of ['heroCards', 'boardCards', 'variant', 'format', 'bettingStructure']) assert.equal(question[field], undefined, field);
      for (const field of ['heroPosition', 'villainPosition', 'heroStack', 'villainStack', 'variant', 'format', 'bettingStructure', 'brainEvaluation']) {
        assert.equal(question.scenario[field], undefined, field);
      }
    }
    for (const snapshot of db.tables.get('training_question_snapshots') || []) {
      assert.equal(runtimeAttempts.trainingQuestionSnapshotMatchesIdentity(snapshot, { gameId: 'psy-003', level: 1 }), true);
      runtimeGate.assertTrainingQuestionReviewed(snapshot.question_data);
    }
    if (route === 'batch-preload') {
      const recovered = await invoke({ db, authUserId: userId, editorialServices,
        query: { ...query, count: '1', handOrdinalStart: '1', sessionId: response.body.sessionId },
        env: { TRAINING_GRADING_RECEIPT_SECRET: secret } });
      assert.equal(recovered.response.statusCode, 200, JSON.stringify(recovered.response.body));
      assert.equal(recovered.response.body.questions.length, 1);
      const first = delivered[0], restored = recovered.response.body.questions[0];
      const publicContent = ({ _gradingContext, ...content }) => content;
      assert.deepEqual(publicContent(restored), publicContent(first));
      assert.equal(restored._gradingContext.snapshotKey, first._gradingContext.snapshotKey);
      assert.equal(db.attemptStarts[1].p_config_hash, db.attemptStarts[0].p_config_hash);
      runtimeReceipts.verifyTrainingGradingReceipt(restored._gradingContext.receipt, {
        userId, canonicalQuestion: cacheQuestionFromRow(sourceRows.get(restored.id)), secret,
      });
    }
  });
}

test('catalog mental-game launch omits hand defaults while explicit and hand-game configurations retain them', () => {
  for (const game of ['psy-003', 'psy-005']) {
    const preset = resolveArenaPresetForGame(game);
    for (const field of ['variant', 'format', 'bettingStructure', 'heroPosition', 'villainPosition', 'stackDepthBb', 'tableSize', 'blindsLabel', 'targetStreet']) {
      assert.equal(preset[field], undefined, field);
    }
    const normalized = normalizeTrainingSessionConfig(preset);
    assert.equal(normalized.variant, null);
    assert.equal(normalized.targetStreet, null);
    assert.equal(normalized.heroPosition, undefined);
    const explicit = normalizeTrainingSessionConfig({ ...preset, variant: 'plo4', bettingStructure: 'pot_limit',
      format: 'mtt', heroPosition: 'CO', gameMode: 'street', targetStreet: 'turn' });
    assert.equal(explicit.variant, 'plo4');
    assert.equal(explicit.heroPosition, 'CO');
    assert.equal(explicit.targetStreet, 'turn');
  }
  for (const game of ['cash-001', 'mtt-001', 'spins-004']) {
    assert.equal(normalizeTrainingSessionConfig(resolveArenaPresetForGame(game)).heroPosition, undefined);
  }
  const arena = fs.readFileSync(new URL('../pages/hub/training/arena/[gameId].js', import.meta.url), 'utf8');
  assert.match(arena, /\.\.\.resolveArenaPresetForGame\(game\),\s*\.\.\.customLaunch\.config/);
  const scripts = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).scripts;
  assert.equal(scripts['test:training:phase6-authority'].split(/\s+/).includes('__tests__/training-standalone-concept-delivery.test.mjs'), true,
    'The required authority suite must retain the installed-concept browser-default regression.');
});

test('only source-classified standalone psychology can avoid a fabricated hand requirement', () => {
  const question = structuredClone(packets[0].question);
  const game = { sourceOfTruth: 'SCENARIO' };
  assert.equal(isStandalonePsychologyQuestion(question, game), true);
  assert.equal(isStandalonePsychologyQuestion(question, { sourceOfTruth: 'PioSOLVER' }), false);
  assert.equal(isStandalonePsychologyQuestion(question, { sourceOfTruth: 'ICMIZER' }), false);
  for (const mutate of [
    q => { q.source = 'CURATED_SCENARIO'; }, q => { q.gameId = 'cash-001'; },
    q => { q.sourceClassification = 'SOLVER_EXACT'; }, q => { q.solverPolicy.kind = 'exact'; },
    q => { q.heroCards = ['As']; }, q => { q.boardCards = ['2s']; },
    q => { q.scenario.heroCards = ['As', 'Kd']; }, q => { q.scenario.heroPosition = 'BTN'; },
    q => { q.scenario.heroStack = 100; }, q => { q.scenario.potSize = 6; },
    q => { q.scenario.street = 'flop'; }, q => { q.scenario.isActionDrill = true; },
    q => { q.scenario.isSyncedHandDrill = true; }, q => { q.handData = {}; },
    q => { q.solverPolicy.key.holding = ['As', 'Kd']; },
    q => { q.solverPolicy.key.stackVector[0].stackChips = 10000; },
    q => { q.solverPolicy.key.blinds.bigBlind = 100; },
    q => { q.solverPolicy.key.positions.hero = 'BTN'; },
    q => { q.solverPolicy.key.tournamentUtility.model = 'unverified-icm'; },
    q => { q.solverPolicy.node.potBb = 6; },
  ]) {
    const changed = structuredClone(question); mutate(changed);
    assert.equal(isStandalonePsychologyQuestion(changed, game), false);
  }
});

for (const [route, invoke] of routes) test(`${route}: explicit hand-sensitive selections and changed reviewed text remain refused`, async () => {
  for (const selection of [
    { variant: 'plo4', bettingStructure: 'pot_limit' }, { targetPositions: 'CO' },
    { gameMode: 'street', targetStreet: 'flop' }, { handSelection: 'close' }, { handSelection: 'no-trivial' },
  ]) {
    const db = database();
    const { response } = await invoke({ db, query: { ...browserQuery(), ...selection }, authUserId: userId, editorialServices });
    assert.notEqual(response.statusCode, 200, JSON.stringify(selection));
    assert.equal(db.attemptStarts.length, 0, JSON.stringify(selection));
    assert.equal((db.tables.get('training_question_snapshots') || []).length, 0);
  }
  const changed = structuredClone(rows);
  for (const row of changed) row.question_data.explanation += ' This unreviewed instruction must not be served.';
  const db = database(changed);
  const { response } = await invoke({ db, query: browserQuery(), authUserId: userId, editorialServices });
  assert.equal(response.statusCode, 422);
  assert.equal(response.body.code, 'TRAINING_QUESTION_REVIEW_REQUIRED');
  assert.equal(db.attemptStarts.length, 0);
});

const levelTwoRowCounts = { 'psy-003': 8, 'psy-001': 23, 'adv-002': 0, 'adv-006': 0, 'adv-013': 0, 'psy-011': 23, 'psy-014': 21, 'psy-015': 22, 'psy-019': 24, 'psy-020': 21 };
for (const gameId of Object.keys(levelTwoRowCounts)) for (const [route, invoke] of routes) {
  test(gameId + ' ' + route + ': a level 12 campaign reads the approved concept bank and preserves import levels', async () => {
    const seed = structuredClone(allRows.filter(row => row.game_id === gameId));
    assert.equal(seed.filter(row => row.level === 2).length, levelTwoRowCounts[gameId]);
    const db = database(seed);
    db.tables.set('training_progress', [{ user_id: userId, game_id: gameId, authority_level: 12 }]);
    const query = { ...browserQuery(resolveArenaPresetForGame(gameId)), gameId, level: '12', count: '30' };
    const { response, serverLog } = await invoke({ db, query, authUserId: userId, editorialServices,
      env: { TRAINING_GRADING_RECEIPT_SECRET: secret } });
    assert.equal(response.statusCode, 200, JSON.stringify({ body: response.body, serverLog }));
    const delivered = response.body.questions || [response.body.question];
    assert.equal(new Set(delivered.map(q => q.id)).size, route === 'batch-preload' ? 30 : 1);
    for (const hand of delivered) assert.equal(hand.level, 12);
    for (const row of db.tables.get('training_question_cache')) {
      assert.equal(row.level, sourceRows.get(row.question_id).level);
    }
  });
}

for (const gameId of ['adv-002','adv-006','adv-013']) for (const [route, invoke] of routes) {
  test(route + ': ' + gameId + ' preserves exact exercises without manufacturing solver evidence', async () => {
    const bank = allRows.filter(row => row.game_id === gameId);
    assert.equal(bank.length, gameId === 'adv-002' ? 38 : 60);
    const query = { ...browserQuery(resolveArenaPresetForGame(gameId)), gameId };
    const db = database(structuredClone(bank));
    const { response } = await invoke({ db, query, authUserId: userId, editorialServices,
      env: { TRAINING_GRADING_RECEIPT_SECRET: secret } });
    assert.equal(response.statusCode, 200);
    for (const q of response.body.questions || [response.body.question]) {
      assert.equal(q._gradingContext.solverEvidenceAvailable, false);
      if (gameId === 'adv-002') {
        const original = sourceRows.get(q.id).question_data;
        assert.equal(q.scenario.isSuitComparison, true);
        for (const key of ['flopText','holdingA','holdingB']) assert.equal(q.scenario[key], original.scenario[key]);
        assert.equal(q.question, original.question);
      } else assert.equal(q.scenario.isExactArithmetic, true);
      for (const field of ['heroCards', 'boardCards', 'correctAnswer', 'explanation', 'gtoFrequencies']) {
        assert.equal(q[field], undefined, field);
      }
      assert.equal(q.scenario.stackDepth, undefined);
      runtimeReceipts.verifyTrainingGradingReceipt(q._gradingContext.receipt, {
        userId, canonicalQuestion: cacheQuestionFromRow(sourceRows.get(q.id)), secret,
      });
    }
    for (const selection of [{ targetPositions: 'CO' }, { variant: 'plo4' }, { gameMode: 'street', targetStreet: 'turn' }]) {
      const isolated = database(structuredClone(bank));
      const result = await invoke({ db: isolated, query: { ...query, ...selection }, authUserId: userId, editorialServices });
      assert.notEqual(result.response.statusCode, 200, JSON.stringify(selection));
      assert.equal(isolated.attemptStarts.length, 0);
    }
  });
}

for (const [gameId, size] of [['cash-002', 35], ['cash-021', 34], ['cash-006', 35], ['cash-022', 35]])
for (const [route, invoke] of routes) for (const [level, count] of [[1, 20], [12, 30]]) {
  test(route + ' serves reviewed ' + gameId + ' at level ' + level, async () => {
    const bank = allRows.filter(row => row.game_id === gameId);
    assert.equal(bank.length, size);
    const db = database(structuredClone(bank));
    db.tables.set('training_progress', [{ user_id: userId, game_id: gameId, authority_level: level }]);
    const query = { ...browserQuery(resolveArenaPresetForGame(gameId)), gameId, level: String(level), count: String(count) };
    const { response, serverLog } = await invoke({ db, query, authUserId: userId, editorialServices,
      env: { TRAINING_GRADING_RECEIPT_SECRET: secret } });
    assert.equal(response.statusCode, 200, JSON.stringify({ body: response.body, serverLog }));
    const hands = response.body.questions || [response.body.question];
    assert.equal(new Set(hands.map(q => q.id)).size, route === 'batch-preload' ? count : 1);
    for (const q of hands) {
      assert.equal(q.level, level);
      assert.equal(q._gradingContext.solverEvidenceAvailable, true);
      assert.equal(q.options.length, 4);
      for (const key of ['correctAnswer', 'explanation', 'solverPolicy', 'gtoFrequencies']) assert.equal(q[key], undefined);
      runtimeReceipts.verifyTrainingGradingReceipt(q._gradingContext.receipt, {
        userId, canonicalQuestion: cacheQuestionFromRow(sourceRows.get(q.id)), secret,
      });
    }
    assert.ok(db.tables.get('training_question_cache').every(row => row.level === 1));
  });
}

for (const gameId of [...Object.keys(lessons), ...new Set(extraPackets.map(p => p.question.gameId).filter(id => id.startsWith('psy-')))])
for (const [route, invoke] of routes) for (const [level, count] of [[1, 20], [12, 30]]) {
  test(route + ' serves reviewed ' + gameId + ' at level ' + level, async () => {
    const bank = allRows.filter(row => row.game_id === gameId);
    assert.equal(bank.length, 30);
    const db = database(structuredClone(bank));
    db.tables.set('training_progress', [{ user_id: userId, game_id: gameId, authority_level: level }]);
    const query = { ...browserQuery(resolveArenaPresetForGame(gameId)), gameId, level: String(level), count: String(count) };
    const { response, serverLog } = await invoke({ db, query, authUserId: userId, editorialServices,
      env: { TRAINING_GRADING_RECEIPT_SECRET: secret } });
    assert.equal(response.statusCode, 200, JSON.stringify({ body: response.body, serverLog }));
    const hands = response.body.questions || [response.body.question];
    assert.equal(new Set(hands.map(q => q.id)).size, route === 'batch-preload' ? count : 1);
    for (const q of hands) {
      assert.equal(q.level, level);
      assert.equal(q._gradingContext.solverEvidenceAvailable, false);
      assert.equal(q.options.length, 4);
      if (Object.hasOwn(lessons, gameId)) {
        assert.equal(q.scenario.isCatalogExercise, true);
        assert.equal(q.question, sourceRows.get(q.id).question_data.question);
      }
      for (const key of ['correctAnswer', 'explanation', 'solverPolicy', 'gtoFrequencies']) assert.equal(q[key], undefined);
      runtimeReceipts.verifyTrainingGradingReceipt(q._gradingContext.receipt, {
        userId, canonicalQuestion: cacheQuestionFromRow(sourceRows.get(q.id)), secret,
      });
    }
    assert.ok(db.tables.get('training_question_cache').every(row => row.level === sourceRows.get(row.question_id).level));
  });
}

test('study games use recent completed counts, never placeholder readiness or an unavailable drill', async () => {
  const { reviewedStudyChoices } = await import('../src/lib/training/curriculumLite.mjs');
  const { TRAINING_LIBRARY } = await import('../src/data/TRAINING_LIBRARY.js');
  const { canStartTrainingGame } = await import('../src/lib/training/trainingLobbyFilter.mjs');
  const eligible = TRAINING_LIBRARY.filter(canStartTrainingGame);
  const fresh = reviewedStudyChoices(eligible, null);
  assert.equal(fresh.length, 107);
  assert.equal(new Set(fresh.slice(0, 3).map(({ game }) => game.category)).size, 3);
  assert.ok(fresh.every(choice => choice.score === null));
  const choices = reviewedStudyChoices(eligible, [
    { game_id: 'unlisted', hands_played: 20, correct_count: 0 },
    { game_id: 'cash-002', hands_played: 20, correct_count: 19 },
    { game_id: 'psy-003', hands_played: 20, correct_count: 5 },
    { game_id: 'psy-003', hands_played: 10, correct_count: 10 },
    { game_id: 'adv-013', hands_played: 10, correct_count: 11 },
    { game_id: 'psy-001', hands_played: 20, correct_count: null },
  ]);
  assert.equal(choices[0].game.id, 'psy-003');
  assert.deepEqual(choices[0].score, { total: 30, correct: 15 });
  assert.equal(choices[1].game.id, 'cash-002');
  assert.ok(choices.slice(2).every(choice => !choice.score));
  assert.ok(choices.every(({ game }) => game.id !== 'unlisted'));
  assert.deepEqual(reviewedStudyChoices([], []), []);
});

test('Mixed Strategies reuses signed boards with new holdings and grades the full frequency mix', async () => {
  const { isFixedFlopPractice, matchesMixedFlopScope } = await import('../src/lib/training/fixedFlopPractice.mjs');
  const { gradeCanonicalPolicyDecision } = await import('../src/lib/training/cacheTruthContract.mjs');
  const prior = new Map(flopPackets.map(({ question: q }) => [q.solverPolicy.sourceArtifact.artifactId, q]));
  const boards = new Set();
  let differentModal = 0;
  for (const { question: q } of mixedPackets) {
    assert.ok(matchesMixedFlopScope(q) && isFixedFlopPractice(q));
    const { sourceArtifact, actions } = q.solverPolicy;
    const old = prior.get(sourceArtifact.artifactId);
    assert.equal(sourceArtifact.sourceArtifactChecksum, old.solverPolicy.sourceArtifact.sourceArtifactChecksum);
    assert.deepEqual(q.boardCards, old.boardCards);
    assert.notDeepEqual([...q.heroCards].sort(), [...old.heroCards].sort());
    boards.add([...q.boardCards].sort().join(''));
    const ranked = [...actions].sort((a, b) => b.frequency - a.frequency);
    assert.ok(ranked[1].frequency >= 0.2 && ranked[0].frequency <= 0.8);
    assert.equal(ranked[0].id, q.correctAnswer);
    const bestEV = Math.max(...actions.map(action => action.chipEvBb));
    if (ranked[0].chipEvBb < bestEV) differentModal++;
    for (const action of actions) {
      assert.ok(q.explanation.includes(action.label));
      const grade = gradeCanonicalPolicyDecision(q.solverPolicy, action.id);
      assert.equal(grade.isCorrect, action.frequency >= 0.05);
      assert.ok(Math.abs(grade.evLoss - (bestEV - action.chipEvBb)) <= 0.00051);
    }
  }
  assert.equal(boards.size, 34);
  assert.equal(differentModal, 11);
});

test('each signed comparison matches the pinned pair and has exactly one correct grade without measured action EV', async () => {
  const { suitComparisonEvidence } = await import('../src/lib/training/suitComparison.mjs');
  const { gradeCanonicalPolicyDecision } = await import('../src/lib/training/cacheTruthContract.mjs');
  const slots = new Set();
  for (const { question, automatedChecks } of suitPackets) {
    const slot = Number(/_suit_(\d+)_/.exec(question.id)[1]);
    slots.add(slot);
    assert.deepEqual(automatedChecks.suitComparison, suitComparisonEvidence(slot));
    assert.equal(question.solverPolicy.chipEv.measuredByAction, false);
    const correct = question.options.filter(o => gradeCanonicalPolicyDecision(question.solverPolicy, o.id).isCorrect);
    assert.deepEqual(correct.map(o => o.id), [question.correctAnswer]);
    const swapped = structuredClone(question);
    swapped.scenario.holdingA = swapped.scenario.holdingB;
    assert.equal(runtimeAttempts.trainingQuestionCampaignEligibility(swapped).eligible, false);
  }
  assert.equal(slots.size, 38);
});

for (const [route, invoke, count] of routes) {
  test(route + ' prioritizes the last unseen exercise and permits a new round after exhausting the bank', async () => {
    const gameId = 'mtt-001';
    const bank = allRows.filter(r => r.game_id === gameId);
    const query = { ...browserQuery(resolveArenaPresetForGame(gameId)), gameId };
    for (const prior of [29,30]) {
      const db = database(structuredClone(bank));
      db.tables.set('user_seen_questions',bank.slice(0,prior).map(r => ({
        question_id:r.question_id, game_id:gameId, user_id:userId,
      })));
      const {response}=await invoke({db,query,authUserId:userId,editorialServices,
        env:{TRAINING_GRADING_RECEIPT_SECRET:secret}});
      assert.equal(response.statusCode,200);
      const ids=(response.body.questions || [response.body.question]).map(q=>q.id);
      assert.equal(new Set(ids).size,count);
      if(prior===29) assert.ok(ids.includes(bank[29].question_id));
    }
  });
  test(route + ' refuses missing exercise banks and unsupported seats before opening an attempt', async () => {
    for(const gameId of ['cash-005','mtt-001','cash-017']){
      for(const override of [{},{targetPositions:'CO'},{variant:gameId==='cash-005'?'nlh':'plo4'}]){
        const db=database(Object.keys(override).length ? structuredClone(allRows.filter(r=>r.game_id===gameId)) : []);
        const query={...browserQuery(resolveArenaPresetForGame(gameId)),gameId,...override};
        const {response}=await invoke({db,query,authUserId:userId,editorialServices,
          env:{TRAINING_GRADING_RECEIPT_SECRET:secret}});
        assert.ok([400,422].includes(response.statusCode),String(response.statusCode));
        assert.equal(db.attemptStarts.length,0);
      }
    }
  });
}

test('mobile warmup ranks reviewed games by completed scores without leaking seat filters or opening VIP games', async () => {
  const { mobileWarmup } = await import('../src/lib/training/mobileWarmup.mjs');
  const { TRAINING_LIBRARY } = await import('../src/data/TRAINING_LIBRARY.js');
  const games = TRAINING_LIBRARY;
  const invalid = [{ id: 'under-review' }, ...games.filter(game => game.vipOnly)];
  assert.equal(mobileWarmup(invalid, null), null);
  assert.equal(mobileWarmup([], []), null);
  const cold = mobileWarmup(games, null);
  assert.equal(cold.basis, 'daily-warmup');
  assert.equal(cold.game.id, 'cash-002');
  const history = [
    { game_id: 'under-review', hands_played: 20, correct_count: 0 },
    { game_id: 'cash-025', hands_played: 20, correct_count: 0 },
    { game_id: 'cash-002', hands_played: 20, correct_count: 9 },
    { game_id: 'cash-005', hands_played: 20, correct_count: 4 },
    { game_id: 'cash-005', hands_played: 10, correct_count: 10 },
    { game_id: 'psy-001', hands_played: 20, correct_count: null },
  ];
  const review = mobileWarmup(games, history);
  assert.equal(review.game.id, 'cash-002');
  assert.equal(review.basis, 'recent-score');
  assert.match(review.subtitle, /9 Of 20/);
  const perfect = mobileWarmup(games, [{ game_id: 'cash-002', hands_played: 10, correct_count: 10 }]);
  assert.equal(perfect.basis, 'daily-warmup');
  assert.notEqual(perfect.game.id, 'cash-002');
  for (const game of games.filter(item => !item.vipOnly)) {
    const choice = mobileWarmup(games, [{ game_id: game.id, hands_played: 20, correct_count: 0 }]);
    assert.equal(choice.game.id, game.id);
    assert.equal(choice.basis, 'recent-score');
    assert.deepEqual(choice.overrides, { questionsCount: 10 });
  }
});

test('mobile warmup signs ten distinct questions across reviewed bank types', async () => {
  const { mobileWarmup } = await import('../src/lib/training/mobileWarmup.mjs');
  const { TRAINING_LIBRARY } = await import('../src/data/TRAINING_LIBRARY.js');
  for (const gameId of ['cash-002', 'cash-005', 'mtt-001', 'adv-002', 'adv-006', 'psy-001']) {
    const { game, overrides } = mobileWarmup(TRAINING_LIBRARY, [{ game_id: gameId, hands_played: 20, correct_count: 8 }]);
    assert.equal(game.id, gameId);
    const db = database(structuredClone(allRows.filter(row => row.game_id === gameId)));
    const query = { ...browserQuery(resolveArenaPresetForGame(game)), gameId, count: String(overrides.questionsCount) };
    const { response, serverLog } = await invokeBatchPreload({ db, query, authUserId: userId, editorialServices,
      env: { TRAINING_GRADING_RECEIPT_SECRET: secret } });
    assert.equal(response.statusCode, 200, JSON.stringify({ gameId, body: response.body, serverLog }));
    assert.equal(response.body.sessionKind, 'custom');
    assert.equal(response.body.targetHands, 10);
    assert.equal(response.body.questions.length, 10);
    assert.equal(new Set(response.body.questions.map(q => q.id)).size, 10);
    for (const q of response.body.questions) {
      const row = sourceRows.get(q.id);
      assert.equal(row.game_id, gameId);
      assert.equal(q.correctAnswer, undefined);
      runtimeReceipts.verifyTrainingGradingReceipt(q._gradingContext.receipt, {
        userId, canonicalQuestion: cacheQuestionFromRow(row), secret,
      });
    }
  }
});

test('synced hand stays an authenticated reference beside ten independently reviewed questions', async () => {
  const gameId = 'cash-022';
  const syncedHandId = 'history-901';
  const sessionId = 'session-reviewed-history-901';
  const db = database(structuredClone(allRows.filter(row => row.game_id === gameId)));
  const cards = { heroCards: ['As', 'Kd'], boardCards: ['Qs', '7d', '2c'] };
  const history = {
    id: syncedHandId, user_id: userId, tool_id: 'synced-hand-history', record_key: syncedHandId,
    data: { handId: syncedHandId, ...cards, street: 'flop', variant: 'nlh', pot: 6.5, stackDepth: 100 },
  };
  db.tables.set('training_tool_records', [history]);
  const request = (overrides = {}) => invokeBatchPreload({
    db, authUserId: userId, editorialServices, env: { TRAINING_GRADING_RECEIPT_SECRET: secret },
    query: { gameId, level: '1', count: '10', sessionId, syncedHandId, heroCards: 'AhAd', board: 'Ac2s3c', ...overrides },
  });
  const { response, serverLog } = await request();
  assert.equal(response.statusCode, 200, JSON.stringify({ body: response.body, serverLog }).slice(0, 800));
  assert.deepEqual(response.body.syncedHand, {
    handId: syncedHandId, participantVerified: true, sessionId, gameId, ...cards,
  });
  assert.equal(response.body.sessionKind, 'custom');
  assert.equal(response.body.targetHands, 10);
  assert.equal(response.body.questions.length, 10);
  assert.equal(new Set(response.body.questions.map(q => q.id)).size, 10);
  for (const question of response.body.questions) {
    assert.equal(question.correctAnswer, undefined);
    assert.equal(question.scenario?.syncedHandId, undefined);
    const canonicalQuestion = cacheQuestionFromRow(sourceRows.get(question.id));
    runtimeGate.assertTrainingQuestionReviewed(canonicalQuestion);
    runtimeReceipts.verifyTrainingGradingReceipt(question._gradingContext.receipt, { userId, canonicalQuestion, secret });
  }
  const retry = { count: '1', handOrdinalStart: '1' };
  const recovered = await request(retry);
  assert.equal(recovered.response.statusCode, 200);
  assert.deepEqual(recovered.response.body.syncedHand, response.body.syncedHand);
  assert.equal(recovered.response.body.questions[0].id, response.body.questions[0].id);

  assert.equal(recovered.response.body.attemptId, response.body.attemptId);
  const startsBeforeDenial = db.attemptStarts.length;
  db.tables.set('training_tool_records', [{ ...history, user_id: 'other-player' }]);
  for (const query of [retry, {}]) {
    const denied = await request(query);
    assert.equal(denied.response.statusCode, 403);
    assert.equal(denied.response.body.code, 'PARTICIPANT_ACCESS_DENIED');
    assert.equal(denied.response.body.questions, undefined);
    assert.equal(denied.response.body.syncedHand, undefined);
  }
  assert.equal((await request({ syncedHandId: 'history-90/1' })).response.statusCode, 400);
  assert.equal((await request({ syncedHandId: 'missing' })).response.statusCode, 404);
  assert.equal(db.attemptStarts.length, startsBeforeDenial);
});
