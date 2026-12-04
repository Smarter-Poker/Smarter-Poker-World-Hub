import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { withTiming } from '../../../src/utils/trainingApiUtils';
import { prepareTrainingQuestionForDelivery } from '../../../src/lib/training/gradingReceipt.mjs';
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
  'answered_hands,correct_hands,accuracy_percentage,passed,best_streak,reward_diamonds',
  'hands:training_attempt_hands!training_attempt_hands_attempt_id_fkey(hand_ordinal,status,snapshot:training_question_snapshots!training_attempt_hands_snapshot_key_fkey(snapshot_key,source_question_id,game_id,level,content_digest,question_data))',
  'answers:training_answers!training_answers_attempt_fk(hand_ordinal,decision_ordinal,question_id,answer_id,is_correct,classification,street,spot_type,hero_position,villain_position,solver_verified,ev_loss_measured,ev_loss,selected_frequency,optimal_frequency)',
  'continuations:training_attempt_decision_slots!training_attempt_decision_slots_attempt_id_fkey(hand_ordinal)',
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

function continuationMayRemain(scenario, answer) {
  // A browser can refresh after scoring an opening action and before requesting
  // its next-street decision. No child slot exists yet in that interval.
  return !['f', 'fold', 'simple_fold'].includes(answer?.answerId)
    && ['flop', 'turn'].includes(String(scenario?.street || '').toLowerCase())
    && /^b[1-9]\d*$/.test(scenario?.nextStreetContinuationAction || '');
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
        .order('hand_ordinal', { referencedTable: 'hands' })
        .order('hand_ordinal', { referencedTable: 'answers' })
        .order('decision_ordinal', { referencedTable: 'answers' })
        .limit(MAX_HANDS + 1, { referencedTable: 'hands' })
        .limit(MAX_DECISIONS + 1, { referencedTable: 'answers' })
        .limit(1, { referencedTable: 'continuations' })
        .limit(1, { referencedTable: 'results' })
        .maybeSingle(),
      { label: 'TrainingResume:attempt' },
    );
    if (!attempt) {
      return fail(res, 404, 'not-found', 'TRAINING_RESUME_NOT_FOUND', 'The Training attempt was not found.');
    }
    const targetHands = attempt.expected_hands;
    if (attempt.session_kind !== 'campaign' || attempt.practice_only
      || targetHands !== trainingMasteryMinimum(attempt.level)) {
      return unsupported(res);
    }

    const answers = (attempt.answers || []).map(answerProjection);
    const result = {
      success: true, attemptId: attempt.id, gameId: attempt.game_id, sessionId: attempt.client_nonce,
      level: attempt.level, sessionKind: attempt.session_kind, difficultyMode: attempt.difficulty,
      targetHands, answers,
    };
    if (attempt.status === 'completed') {
      return res.status(200).json({
        ...result,
        state: 'complete',
        answeredHands: attempt.answered_hands,
        nextHandOrdinal: null,
        questions: [],
        completion: {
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
    if (attempt.status !== 'open' || attempt.continuations?.length) return unsupported(res);

    const hands = attempt.hands || [];
    const answeredHands = answers.length;
    if (hands.length !== targetHands || answeredHands > targetHands
      || hands.some((hand, index) => hand.hand_ordinal !== index + 1
        || hand.status !== (index < answeredHands ? 'scored' : 'allocated'))
      || answers.some((answer, index) => answer.handOrdinal !== index + 1 || answer.decisionOrdinal !== 1)) {
      return unsupported(res);
    }
    const lastScored = hands[answeredHands - 1];
    const snapshotMatches = (snapshot) => trainingQuestionSnapshotMatchesIdentity(snapshot, {
      gameId: attempt.game_id, level: attempt.level,
    });
    if (lastScored && (!snapshotMatches(lastScored.snapshot)
      || continuationMayRemain(lastScored.snapshot.question_data.scenario, answers.at(-1)))) {
      return unsupported(res);
    }

    if (answeredHands === targetHands) {
      return res.status(200).json({
        ...result, state: 'ready-to-complete', answeredHands, nextHandOrdinal: null, questions: [],
      });
    }

    const unanswered = hands.slice(answeredHands);
    if (unanswered.some(({ snapshot }) => !snapshotMatches(snapshot)
      || !isTrainingQuestionValid(snapshot.question_data)
      || !trainingQuestionCampaignEligibility(snapshot.question_data).eligible)) {
      return unsupported(res);
    }

    const questions = unanswered.map(({ hand_ordinal: handOrdinal, snapshot }) => prepareTrainingQuestionForDelivery({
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
      decisionOrdinal: 1,
      countsTowardCompletion: true,
      practiceOnly: false,
      difficultyMode: attempt.difficulty,
      nowMs,
      ttlSeconds: Math.min(12 * 60 * 60, remainingSeconds),
      receiptId: trainingAttemptDecisionServeKey(attempt.id, handOrdinal, 1),
    }));
    await recordTrainingQuestionsServedForAttempt(client, { userId: user.id, delivery: { attemptId: attempt.id, questions } });
    return res.status(200).json({
      ...result, state: 'open', answeredHands, nextHandOrdinal: answeredHands + 1,
      questions: questions.map(withoutSolverIdentifiers),
    });
  } catch (error) {
    console.warn('[TrainingResume] Could not read or reseal the saved attempt:', error?.name);
    return fail(res, 503, 'unavailable', 'TRAINING_RESUME_UNAVAILABLE', 'Training recovery is temporarily unavailable. Try again.');
  }
}
