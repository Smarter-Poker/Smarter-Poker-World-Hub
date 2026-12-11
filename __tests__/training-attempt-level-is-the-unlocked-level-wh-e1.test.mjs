/**
 * Security lane WH-E1 (2026-12-10). The shared Training attempt delivery
 * (src/lib/training/trainingAttemptDelivery.mjs, used by get-question,
 * batch-preload, custom-train, hand-of-the-day and reissue-questions) runs for
 * real against a stand-in database.
 *
 * Rule, as the Level map shows it and as fn_start_training_attempt_v2 holds it
 * inside the transaction that creates the attempt: a campaign, custom or daily
 * attempt starts at a level no higher than training_progress.authority_level
 * for that game (default 1). A retry or replay names a completed parent at the
 * same level, which the database checks.
 *
 * Before this change the delivery wrote the attempt's question snapshots for
 * any requested level 1 to 12 and only then asked the database, so a locked
 * level got persisted work before its refusal. The cases marked FAILS before
 * the fix fail on the previous module (git show HEAD:src/lib/training/trainingAttemptDelivery.mjs).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createTrainingAttemptDeliveryService,
  TrainingAttemptDeliveryError,
} from '../src/lib/training/trainingAttemptDelivery.mjs';

const USER = '11111111-1111-4111-8111-111111111111';
const PARENT = '33333333-3333-4333-8333-333333333333';

/** A stand-in database that records every table and RPC it is asked for. */
function database({ authorityLevel = null, progressError = null } = {}) {
  const asked = [];
  const builder = (table) => {
    const calls = [];
    asked.push({ table, calls });
    const answer = () => {
      if (table === 'training_progress') {
        if (progressError) return { data: null, error: { message: progressError, code: 'XX000' } };
        const user = calls.find((c) => c[0] === 'eq' && c[1] === 'user_id')?.[2];
        return { data: authorityLevel === null || user !== USER ? null : { authority_level: authorityLevel }, error: null };
      }
      // Anything past the gate: refuse so the test stops there and can see
      // whether it was reached.
      return { data: null, error: { message: 'past the level gate', code: 'PAST_GATE' } };
    };
    const proxy = new Proxy({}, {
      get(_t, prop) {
        if (prop === 'then') return (resolve, reject) => Promise.resolve(answer()).then(resolve, reject);
        return (...args) => { calls.push([prop, ...args]); return proxy; };
      },
    });
    return proxy;
  };
  return {
    asked,
    from: builder,
    rpc: async (name, args) => { asked.push({ table: `rpc:${name}`, calls: [['rpc', args]] }); return { data: null, error: { message: 'past the level gate', code: 'PAST_GATE' } }; },
  };
}

const service = createTrainingAttemptDeliveryService({
  assertQuestionReviewed: () => {},
  prepareQuestion: (input) => input,
});

async function start(db, overrides = {}) {
  try {
    await service.prepareTrainingAttemptDelivery({
      supabase: db,
      userId: USER,
      clientSessionId: 'client-session-1',
      gameId: 'cash-002',
      level: 12,
      sessionKind: 'campaign',
      difficultyMode: 'simple',
      questions: [{}],
      ...overrides,
    });
    return null;
  } catch (error) {
    return error;
  }
}

const wroteSnapshots = (db) => db.asked.some((q) => q.table === 'training_question_snapshots');
const startedAttempt = (db) => db.asked.some((q) => q.table === 'rpc:fn_start_training_attempt_v2');

test('restricted: a campaign attempt above the unlocked level is refused before any snapshot is written (FAILS before the fix)', async () => {
  const db = database({ authorityLevel: 3 });
  const error = await start(db, { level: 12 });
  assert.ok(error instanceof TrainingAttemptDeliveryError, String(error));
  assert.equal(error.code, 'TRAINING_ATTEMPT_LEVEL_LOCKED');
  assert.equal(error.status, 403);
  assert.equal(wroteSnapshots(db), false);
  assert.equal(startedAttempt(db), false);
});

test('restricted: a player with no progress row for the game has Level 1 only (FAILS before the fix)', async () => {
  const db = database({ authorityLevel: null });
  const error = await start(db, { level: 2 });
  assert.equal(error?.code, 'TRAINING_ATTEMPT_LEVEL_LOCKED');
  assert.equal(wroteSnapshots(db), false);
});

test('restricted: a Custom attempt is held to the same unlocked level (FAILS before the fix)', async () => {
  const db = database({ authorityLevel: 1 });
  const error = await start(db, { level: 8, sessionKind: 'custom', requestedHands: 10 });
  assert.equal(error?.code, 'TRAINING_ATTEMPT_LEVEL_LOCKED');
  assert.equal(wroteSnapshots(db), false);
});

test('restricted: the recovery path is held to the same rule (FAILS before the fix)', async () => {
  const db = database({ authorityLevel: 2 });
  let error = null;
  try {
    await service.recoverTrainingAttemptHand({
      supabase: db, userId: USER, clientSessionId: 'client-session-1', gameId: 'cash-002',
      level: 9, sessionKind: 'campaign', difficultyMode: 'simple', handOrdinal: 1,
    });
  } catch (e) { error = e; }
  assert.equal(error?.code, 'TRAINING_ATTEMPT_LEVEL_LOCKED');
  assert.equal(startedAttempt(db), false);
});

test('legitimate: the unlocked level and every level below it pass the gate', async () => {
  for (const level of [1, 4, 5]) {
    const db = database({ authorityLevel: 5 });
    const error = await start(db, { level });
    assert.notEqual(error?.code, 'TRAINING_ATTEMPT_LEVEL_LOCKED', `level ${level}`);
  }
});

test('legitimate: Level 1 needs no progress row and no read', async () => {
  const db = database({ authorityLevel: null });
  const error = await start(db, { level: 1 });
  assert.notEqual(error?.code, 'TRAINING_ATTEMPT_LEVEL_LOCKED');
  assert.ok(!db.asked.some((q) => q.table === 'training_progress'));
});

test('legitimate: a retry or replay of a completed attempt is checked by the database against its parent, not refused here', async () => {
  for (const sessionKind of ['campaign', 'replay']) {
    const db = database({ authorityLevel: 1 });
    const error = await start(db, { level: 7, sessionKind, parentAttemptId: PARENT, requestedHands: 20 });
    assert.notEqual(error?.code, 'TRAINING_ATTEMPT_LEVEL_LOCKED', sessionKind);
  }
});

test('legitimate: an unreadable progress row defers to the database rule instead of refusing', async () => {
  const db = database({ progressError: 'canceling statement due to statement timeout' });
  const error = await start(db, { level: 6 });
  assert.notEqual(error?.code, 'TRAINING_ATTEMPT_LEVEL_LOCKED');
});

test('the progress row is read for this player and this game', async () => {
  const db = database({ authorityLevel: 12 });
  await start(db, { level: 12 });
  const read = db.asked.find((q) => q.table === 'training_progress');
  assert.deepEqual(read.calls.filter((c) => c[0] === 'eq'), [['eq', 'user_id', USER], ['eq', 'game_id', 'cash-002']]);
  assert.deepEqual(read.calls.find((c) => c[0] === 'select'), ['select', 'authority_level']);
});

