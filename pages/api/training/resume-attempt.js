import { assertTrainingQuestionReviewed, trainingRoundReviewEligibility, TrainingQuestionReviewError, trainingQuestionReviewUnavailableBody } from '../../../src/lib/training/questionReviewGate.mjs';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { withTiming } from '../../../src/utils/trainingApiUtils';
import { prepareTrainingQuestionForDelivery } from '../../../src/lib/training/gradingReceipt.mjs';
import { applyDifficultyToQuestion } from '../../../src/lib/training/difficultyQuestionContract.mjs';
import { revealedTrainingContinuation } from '../../../src/lib/training/decisionCoaching.mjs';
import { isTrainingQuestionValid } from '../../../src/lib/training/questionContract.mjs';
import { trainingMasteryMinimum } from '../../../src/lib/training/sessionAttemptContract.mjs';
import {
  recordTrainingQuestionsServedForAttempt,
  trainingAttemptDecisionServeKey,
  trainingQuestionCampaignEligibility,
  trainingQuestionSnapshotMatchesIdentity,
} from '../../../src/lib/training/trainingAttemptDelivery.mjs';
import { runTrainingPersistenceQuery } from '../../../src/lib/training/trainingPersistence.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const GAME_ID_RE = /^[a-z0-9-]{1,100}$/;
const NONCE_RE = /^[a-zA-Z0-9_+.\-]{1,180}$/;
const MAX_HANDS = trainingMasteryMinimum(12);
const MAX_DECISIONS = MAX_HANDS * 8;
const ATTEMPT_SELECT = [
  'id,client_nonce,game_id,level,session_kind,difficulty,expected_hands,practice_only,status,expires_at',
  'answered_hands,correct_hands,accuracy_percentage,passed,best_streak,reward_diamonds,parent_attempt_id',
  'hands:training_attempt_hands!training_attempt_hands_attempt_id_fkey(hand_ordinal,status,snapshot:training_question_snapshots!training_attempt_hands_snapshot_key_fkey(snapshot_key,source_question_id,game_id,level,content_digest,question_data))',
  'answers:training_answers!training_answers_attempt_fk(hand_ordinal,decision_ordinal,submission_id,snapshot_key,question_id,answer_id,is_correct,classification,street,spot_type,hero_position,villain_position,solver_verified,ev_loss_measured,ev_loss,selected_frequency,optimal_frequency)',
  'continuations:training_attempt_decision_slots!training_attempt_decision_slots_attempt_id_fkey(hand_ordinal,decision_ordinal,parent_submission_id,parent_snapshot_key,snapshot:training_question_snapshots!training_attempt_decision_slots_snapshot_key_fkey(snapshot_key,source_question_id,game_id,level,content_digest,question_data))',
  'results:training_sessions!training_sessions_attempt_fk(id)',
].join(',');

let supabase;
function getSupabase() {
  if (!supabase) {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  }
  return supabase;
}

function answerProjection(row) {
  return {
    handOrdinal: row.hand_ordinal,
    decisionOrdinal: row.decision_ordinal,
    questionId: row.question_id,
    answerId: row.answer_id,
    isCorrect: row.is_correct,
    classification: row.classification,
    street: row.street,
    spotType: row.spot_type,
    heroPosition: row.hero_position,
    villainPosition: row.villain_position,
    solverVerified: row.solver_verified,
    evLossMeasured: row.ev_loss_measured,
    evLoss: row.ev_loss,
    selectedFrequency: row.selected_frequency,
    optimalFrequency: row.optimal_frequency,
  };
}

// Some competitive paths use campaign attempts too. The immutable manifest does
// not carry a trustworthy launch-mode flag, so use their stricter pre-answer
// disclosure boundary for all resumed questions.
function withoutSolverIdentifiers(value) {
  if (Array.isArray(value)) return value.map(withoutSolverIdentifiers);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !['artifactId', 'solverArtifactId', 'solverScenarioHash'].includes(key))
    .map(([key, item]) => [key, key === '_gradingContext' ? item : withoutSolverIdentifiers(item)]));
}

function fail(res, status, state, code, error) {
  return res.status(status).json({ success: false, state, code, error });
}

function unsupported(res) {
  return fail(res, 409, 'unsupported', 'TRAINING_RESUME_UNSUPPORTED',
    'This attempt cannot be resumed from its saved position.');
}

// Rebuild each hand's contiguous immutable slots and acknowledgements. Only
// the last scored opening may contain a still-unanswered registered child.
function savedDecisionChain(attempt, hands, rows, snapshotMatches) {
  if (rows.length > MAX_DECISIONS || (attempt.continuations || []).length > MAX_DECISIONS) return null;
  const records = new Map();
  const slots = new Map();
  for (const row of rows) {
    const key = `${row.hand_ordinal}:${row.decision_ordinal}`;
    if (records.has(key)) return null;
    records.set(key, row);
  }
  for (const slot of attempt.continuations || []) {
    const key = `${slot.hand_ordinal}:${slot.decision_ordinal}`;
    if (slots.has(key)) return null;
    slots.set(key, slot);
  }
  const answeredHands = rows.filter(row => row.decision_ordinal === 1).length;
  if (answeredHands > hands.length) return null;
  let latest = [];
  let hasPendingSlot = false;
  for (const [index, hand] of hands.entries()) {
    const ordinal = index + 1;
    if (hand.hand_ordinal !== ordinal || hand.status !== (ordinal <= answeredHands ? 'scored' : 'allocated')) return null;
    if (ordinal > answeredHands) continue;
    const chain = [];
    let snapshot = hand.snapshot;
    for (let decision = 1; decision <= 8; decision += 1) {
      const key = `${ordinal}:${decision}`;
      if (decision > 1) {
        const slot = slots.get(key);
        if (!slot) break;
        const parent = chain.at(-1);
        if (slot.parent_submission_id !== parent?.row.submission_id
          || slot.parent_snapshot_key !== parent?.snapshot.snapshot_key) return null;
        slots.delete(key);
        snapshot = slot.snapshot;
      }
      if (!snapshotMatches(snapshot)) return null;
      const row = records.get(key);
      if (!row) {
        if (decision === 1 || ordinal !== answeredHands) return null;
        hasPendingSlot = true;
        break;
      }
      if (!row.submission_id || row.snapshot_key !== snapshot.snapshot_key
        || row.question_id !== snapshot.question_data.id || typeof row.is_correct !== 'boolean') return null;
      records.delete(key);
      chain.push({ row, snapshot });
    }
    latest = chain;
  }
  return slots.size || records.size ? null : { answeredHands, latest, hasPendingSlot };
}

export default async function handler(req, res) {
  withTiming(res);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return fail(res, 405, 'invalid', 'TRAINING_RESUME_METHOD', 'Method not allowed.');
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;

  try {
    if (!req.headers.authorization) {
      return fail(res, 401, 'unauthenticated', 'TRAINING_RESUME_AUTH', 'Sign in to resume Training.');
    }
    const client = getSupabase();
    const { user, error } = await getServerUserWithFallback(req, client);
    if (error || !user?.id) {
      return fail(res, 401, 'unauthenticated', 'TRAINING_RESUME_AUTH', 'Sign in to resume Training.');
    }

    const { attemptId, gameId, sessionId } = req.body || {};
    if (typeof attemptId !== 'string' || !UUID_RE.test(attemptId)
      || typeof gameId !== 'string' || !GAME_ID_RE.test(gameId)
      || typeof sessionId !== 'string' || !NONCE_RE.test(sessionId)) {
      return fail(res, 400, 'invalid', 'TRAINING_RESUME_INPUT', 'The Training attempt identity is invalid.');
    }

    // A single query reads the attempt, manifest, scores and continuation slots
    // from the same database snapshot when another tab is recording an answer.
    const { data: attempt } = await runTrainingPersistenceQuery(
      () => client.from('training_attempts')
        .select(ATTEMPT_SELECT)
        .eq('id', attemptId)
        .eq('user_id', user.id)
        .eq('game_id', gameId)
        .eq('client_nonce', sessionId)
        .eq('answers.user_id', user.id)
        .eq('results.user_id', user.id)
        .limit(MAX_HANDS + 1, { referencedTable: 'hands' })
        .limit(MAX_DECISIONS + 1, { referencedTable: 'answers' })
        .limit(MAX_DECISIONS + 1, { referencedTable: 'continuations' })
        .limit(1, { referencedTable: 'results' })
        .maybeSingle(),
      { label: 'TrainingResume:attempt' },
    );
    if (!attempt) {
      return fail(res, 404, 'not-found', 'TRAINING_RESUME_NOT_FOUND', 'The Training attempt was not found.');
    }
    const targetHands = attempt.expected_hands;
    const masteryHands = trainingMasteryMinimum(attempt.level);
    const campaign = attempt.session_kind === 'campaign' && attempt.practice_only === false && targetHands === masteryHands;
    // These replays are issued only against the owner's completed parent and
    // its recorded mistakes. Reopen that same immutable child without allocating another.
    const missedHandsReplay = attempt.session_kind === 'replay' && attempt.practice_only === true
      && UUID_RE.test(attempt.parent_attempt_id || '') && Number.isInteger(targetHands)
      && targetHands >= 1 && targetHands <= masteryHands;
    if (!campaign && !missedHandsReplay) {
      return unsupported(res);
    }

    const answers = (attempt.answers || []).map(answerProjection)
      .sort((left, right) => left.handOrdinal - right.handOrdinal || left.decisionOrdinal - right.decisionOrdinal);
    const result = {
      success: true, attemptId: attempt.id, gameId: attempt.game_id, sessionId: attempt.client_nonce,
      level: attempt.level, sessionKind: attempt.session_kind, difficultyMode: attempt.difficulty,
      targetHands, answers, practiceOnly: attempt.practice_only,
    };
    if (attempt.status === 'completed') {
      return res.status(200).json({
        ...result,
        state: 'complete',
        answeredHands: attempt.answered_hands,
        nextHandOrdinal: null,
        questions: [],
        completion: {
          practiceOnly: attempt.practice_only,
          correct: attempt.correct_hands,
          accuracy: attempt.accuracy_percentage,
          passed: attempt.passed,
          bestStreak: attempt.best_streak,
          diamondsEarned: attempt.reward_diamonds,
          hasResults: Array.isArray(attempt.results) ? attempt.results.length > 0 : Boolean(attempt.results?.id),
        },
      });
    }
    const nowMs = Date.now();
    const remainingSeconds = Math.floor((Date.parse(attempt.expires_at) - nowMs) / 1000);
    if (attempt.status === 'expired' || (attempt.status === 'open' && !(remainingSeconds >= 60))) {
      return fail(res, 409, 'expired', 'TRAINING_RESUME_EXPIRED', 'This Training attempt has expired.');
    }
    if (attempt.status !== 'open') return unsupported(res);
    const hands = [...(attempt.hands || [])].sort((left, right) => left.hand_ordinal - right.hand_ordinal);
    const snapshotMatches = (snapshot) => trainingQuestionSnapshotMatchesIdentity(snapshot, {
      gameId: attempt.game_id, level: attempt.level,
    });
    if (hands.length !== targetHands) return unsupported(res);
    const chain = savedDecisionChain(attempt, hands, attempt.answers || [], snapshotMatches);
    if (!chain) return unsupported(res);
    const { answeredHands, latest, hasPendingSlot } = chain;
    let incompleteLine = false;
    const continuationActions = latest.map(({ row, snapshot }) => {
      const canonical = snapshot.question_data;
      if (!['flop', 'turn'].includes(String(canonical.scenario?.street || '').toLowerCase())
        || !canonical.scenario?.nextStreetContinuationAction) return null;
      const action = revealedTrainingContinuation(applyDifficultyToQuestion(canonical, attempt.difficulty));
      if (!action && !['fold', 'simple_fold', 'f'].includes(row.answer_id)) incompleteLine = true;
      return action?.actionId === row.answer_id ? action : null;
    });
    const mayContinue = Boolean(continuationActions.at(-1));
    if (incompleteLine || (hasPendingSlot && !mayContinue) || (mayContinue && (
      latest.length >= 8 || continuationActions.some(action => !action)
    ))) return unsupported(res);

    if (answeredHands === targetHands && !mayContinue) {
      return res.status(200).json({
        ...result, state: 'ready-to-complete', answeredHands, nextHandOrdinal: null, questions: [],
      });
    }

    const unanswered = hands.slice(answeredHands);
    for (const { snapshot } of [...unanswered, ...(mayContinue ? latest : [])]) {
      if (snapshot?.question_data) assertTrainingQuestionReviewed(snapshot.question_data, snapshot.question_data, attempt.game_id);
    }
    if (unanswered.some(({ snapshot }) => !snapshotMatches(snapshot)
      || !isTrainingQuestionValid(snapshot.question_data)
      || !trainingQuestionCampaignEligibility(snapshot.question_data).eligible)) {
      return unsupported(res);
    }

    const variety = trainingRoundReviewEligibility(hands.map(({ snapshot }) => snapshot.question_data));
    if (!variety.eligible) throw new TrainingQuestionReviewError(variety.reason);

    const signDecision = (snapshot, handOrdinal, decisionOrdinal, receiptId) => prepareTrainingQuestionForDelivery({
      canonicalQuestion: snapshot.question_data,
      userId: user.id,
      gameId: attempt.game_id,
      level: attempt.level,
      sessionId: attempt.client_nonce,
      attemptId: attempt.id,
      snapshotKey: snapshot.snapshot_key,
      sessionKind: attempt.session_kind,
      sessionTargetHands: targetHands,
      handOrdinal,
      decisionOrdinal,
      countsTowardCompletion: decisionOrdinal === 1,
      practiceOnly: attempt.practice_only,
      difficultyMode: attempt.difficulty,
      nowMs,
      ttlSeconds: Math.min(12 * 60 * 60, remainingSeconds),
      receiptId,
    });
    const questions = unanswered.map(({ hand_ordinal: ordinal, snapshot }) =>
      signDecision(snapshot, ordinal, 1, trainingAttemptDecisionServeKey(attempt.id, ordinal, 1)));
    // A canonical parent receipt can be refreshed only for its original
    // persisted submission. next-street checks that submission again before
    // reusing or atomically registering its child. Never resubmit that answer.
    const continuation = mayContinue ? {
      hasPendingSlot,
      parents: latest.map(({ row, snapshot }, index) => ({
        question: withoutSolverIdentifiers(signDecision(snapshot, row.hand_ordinal, row.decision_ordinal, row.submission_id)),
        ...continuationActions[index],
      })),
    } : null;
    if (questions.length) {
      await recordTrainingQuestionsServedForAttempt(client, { userId: user.id, delivery: { attemptId: attempt.id, questions } });
    }
    return res.status(200).json({
      ...result, state: 'open', answeredHands, nextHandOrdinal: answeredHands < targetHands ? answeredHands + 1 : null,
      ...(continuation ? { continuation } : {}),
      questions: questions.map(withoutSolverIdentifiers),
    });
  } catch (error) {
    if (error?.code === 'TRAINING_QUESTION_REVIEW_REQUIRED') {
      return res.status(422).json({ ...trainingQuestionReviewUnavailableBody(), state: 'review-required' });
    }
    console.warn('[TrainingResume] Could not read or reseal the saved attempt:', error?.name);
    return fail(res, 503, 'unavailable', 'TRAINING_RESUME_UNAVAILABLE', 'Training recovery is temporarily unavailable. Try again.');
  }
}
