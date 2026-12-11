/**
 * Security lane WH-E1 (2026-12-10). The real batch-preload route, end to end
 * through the shared Training harness: a scored attempt starts at the player's
 * unlocked level (training_progress.authority_level) or lower. Kept apart from
 * training-attempt-level-is-the-unlocked-level-wh-e1.test.mjs because the
 * harness loads its own module instances.
 *
 * The restricted case fails on the previous trainingAttemptDelivery.mjs: the
 * snapshots were written before the database refused the level.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

const USER = '11111111-1111-4111-8111-111111111111';
const { createInMemorySupabase, invokeBatchPreload, load } = await import('../tests/helpers/trainingBatchPreloadHarness.mjs');
const { distinctMathCurriculumSuffix, distinctMathQuestionId } = await load('src/lib/training/cacheContract.mjs');

async function preload(level, progressRows) {
  // As the PLO case in training-campaign-batch-game-matrix: the player has
  // seen the 60 authored problems, so the round is the reviewed curriculum.
  const suffix = distinctMathCurriculumSuffix('cash-005', 'plo4');
  const seen = Array.from({ length: 60 }, (_, slot) => ({
    user_id: USER, game_id: 'cash-005', question_id: distinctMathQuestionId('cash-005', level, slot, suffix),
  }));
  const db = createInMemorySupabase({ tables: { training_progress: progressRows, user_seen_questions: seen } });
  const result = await invokeBatchPreload({
    db,
    authUserId: USER,
    query: {
      gameId: 'cash-005', level: String(level), count: '20', gameMode: 'full',
      handSelection: 'all', difficulty: 'grouped', sessionId: `wh-e1-${level}-${progressRows.length}`,
    },
  });
  return { ...result, db };
}

test('restricted: batch-preload refuses a scored Level 12 for a player who has unlocked Level 3, and writes no snapshot (FAILS before the fix)', async () => {
  const { response, db } = await preload(12, [{ user_id: USER, game_id: 'cash-005', authority_level: 3 }]);
  assert.equal(response.statusCode, 403, JSON.stringify(response.body).slice(0, 200));
  assert.equal(response.body.code, 'TRAINING_ATTEMPT_LEVEL_LOCKED');
  assert.equal(db.calls.writes.some((w) => w.table === 'training_question_snapshots'), false);
});

test('legitimate: batch-preload serves the player\'s unlocked level', async () => {
  const { response } = await preload(3, [{ user_id: USER, game_id: 'cash-005', authority_level: 3 }]);
  assert.equal(response.statusCode, 200, JSON.stringify(response.body).slice(0, 200));
  assert.ok(Array.isArray(response.body.questions) && response.body.questions.length > 0);
});
