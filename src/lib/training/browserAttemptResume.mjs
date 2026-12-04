import { MultiStreetHand } from '../../engines/MultiStreetHandManager.js';

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const CLIENT_NONCE = /^[a-zA-Z0-9_+.\-]{1,180}$/;

export function trainingAttemptBrowserStorage() {
  try {
    return globalThis.sessionStorage;
  } catch {
    return null;
  }
}

export function trainingAttemptResumeKey({ launchId, gameId, userId, configType }) {
  if (!launchId?.startsWith('session-') || !UUID.test(launchId.slice(8)) || !gameId || !userId
    || configType !== 'catalog-preset') return null;
  return `training-attempt-resume:${userId}:${gameId}:${launchId}`;
}

export function readTrainingAttemptResume(storage, key, familyKey, launchFamilyKey = null) {
  if (!key) return null;
  try {
    const entry = JSON.parse(storage.getItem(key));
    if (!entry || !UUID.test(entry.attemptId) || !CLIENT_NONCE.test(entry.sessionId)) return null;
    const pointer = { attemptId: entry.attemptId, sessionId: entry.sessionId };
    if (launchFamilyKey && entry.launchFamilyKey && entry.launchFamilyKey !== launchFamilyKey) return null;
    if (entry.familyKey === familyKey) return pointer;
    // A refresh starts at the level in the original URL. An advanced pointer
    // locates the attempt; only the server response can select its real level.
    if (launchFamilyKey && familyKey === launchFamilyKey && entry.launchFamilyKey === launchFamilyKey
      && typeof entry.familyKey === 'string' && entry.familyKey) {
      return { ...pointer, advancedFamilyKey: entry.familyKey };
    }
    return null;
  } catch {
    return null;
  }
}

export function rememberTrainingAttempt(storage, key, familyKey, attempt, launchFamilyKey = null) {
  if (!key || !UUID.test(attempt?.attemptId) || !CLIENT_NONCE.test(attempt?.sessionId)) return;
  try {
    storage.setItem(key, JSON.stringify({ familyKey, launchFamilyKey, attemptId: attempt.attemptId, sessionId: attempt.sessionId }));
  } catch {
    // Private browsing and storage quotas must leave fresh gameplay available.
  }
}

// The server owns the award. The tab remembers only the displayed notice when
// an idempotent completion or read-only recovery omits the original reason.
export function trainingDailyCapNotice(storage, key, identity, completion) {
  const verdict = completion?.rewardVerdict;
  const zeroAward = completion?.diamondsEarned === 0;
  const explicitDailyCap = zeroAward && verdict?.success === false
    && verdict.reason === 'daily_cap' && verdict.awarded === 0;
  if (!key || !identity?.attemptId || !identity?.sessionId) return explicitDailyCap;

  try {
    const entry = JSON.parse(storage.getItem(key));
    if (!entry || entry.attemptId !== identity.attemptId || entry.sessionId !== identity.sessionId) {
      return explicitDailyCap;
    }
    if (verdict != null || !zeroAward) {
      if (explicitDailyCap) entry.dailyCapNotice = true;
      else delete entry.dailyCapNotice;
      storage.setItem(key, JSON.stringify(entry));
      return explicitDailyCap;
    }
    return entry.dailyCapNotice === true;
  } catch {
    return explicitDailyCap;
  }
}

export function forgetTrainingAttempt(storage, key) {
  if (!key) return;
  try {
    storage.removeItem(key);
  } catch {
    // Storage is optional for a fresh Training attempt.
  }
}

export function trainingReplayQuestion(answer, attemptId) {
  if (answer?.decisionOrdinal !== 1 || answer.isCorrect !== false
    || typeof answer.questionId !== 'string' || !answer.questionId
    || !UUID.test(attemptId)) return null;
  return { id: answer.questionId, _gradingContext: { attemptId } };
}

export function projectTrainingAttemptResume(payload, identity) {
  const { answers, questions, level, targetHands, answeredHands, nextHandOrdinal, state } = payload;
  const supportedKind = (payload.sessionKind === 'campaign' && payload.practiceOnly === false)
    || (payload.sessionKind === 'replay' && payload.practiceOnly === true);
  if (payload.success !== true || payload.attemptId !== identity.attemptId
    || payload.gameId !== identity.gameId || payload.sessionId !== identity.sessionId
    || level !== identity.level || !supportedKind
    || !['open', 'ready-to-complete', 'complete'].includes(state)
    || !Number.isInteger(targetHands) || targetHands < 1 || targetHands > 100
    || !Number.isInteger(answeredHands) || answeredHands < 0 || answeredHands > targetHands
    || !Array.isArray(answers) || !Array.isArray(questions)) {
    throw new Error('Training returned a different or incomplete saved attempt.');
  }

  const recordedHands = new Set();
  const decisions = new Map();
  let correct = 0;
  let bestStreak = 0;
  let streak = 0;
  for (const answer of answers) {
    if (!Number.isInteger(answer.handOrdinal) || answer.handOrdinal < 1 || answer.handOrdinal > answeredHands
      || !Number.isInteger(answer.decisionOrdinal) || answer.decisionOrdinal < 1 || answer.decisionOrdinal > 8
      || answer.decisionOrdinal !== (decisions.get(answer.handOrdinal)?.length || 0) + 1
      || typeof answer.isCorrect !== 'boolean') {
      throw new Error('Training returned an invalid saved decision.');
    }
    if (!decisions.has(answer.handOrdinal)) decisions.set(answer.handOrdinal, []);
    decisions.get(answer.handOrdinal).push(answer);
    if (answer.decisionOrdinal !== 1) continue;
    if (recordedHands.has(answer.handOrdinal)) throw new Error('Training returned a repeated hand.');
    recordedHands.add(answer.handOrdinal);
    if (answer.isCorrect) correct += 1;
    streak = answer.isCorrect ? streak + 1 : 0;
    bestStreak = Math.max(bestStreak, streak);
  }
  if (recordedHands.size !== answeredHands) throw new Error('Training is missing a saved hand.');

  const continuation = payload.continuation;
  if (continuation) {
    const prior = decisions.get(answeredHands);
    if (state !== 'open' || typeof continuation.hasPendingSlot !== 'boolean' || !prior?.length
      || !Array.isArray(continuation.parents) || continuation.parents.length !== prior.length || prior.length >= 8
      || continuation.parents.some(({ question, actionId, sourceAction, incrementBb }, index) =>
        !question || question.id !== prior[index].questionId || !actionId || actionId !== prior[index].answerId
        || !/^b[1-9]\d*$/.test(sourceAction)
        || (question.scenario?.solverActionUnits === 'chips' && !(Number.isFinite(incrementBb) && incrementBb > 0))
        || question._gradingContext?.handOrdinal !== answeredHands || question._gradingContext?.decisionOrdinal !== index + 1
        || question._gradingContext?.sessionKind !== payload.sessionKind
        || question._gradingContext?.practiceOnly !== payload.practiceOnly)) {
      throw new Error('Training could not verify the saved street.');
    }
  }
  if (state === 'open') {
    if (nextHandOrdinal !== (answeredHands < targetHands ? answeredHands + 1 : null) || questions.length !== targetHands - answeredHands
      || (!questions.length && !continuation) || questions.some((question, index) =>
        question?._gradingContext?.handOrdinal !== nextHandOrdinal + index
        || question._gradingContext.decisionOrdinal !== 1
        || question._gradingContext.sessionKind !== payload.sessionKind
        || question._gradingContext.practiceOnly !== payload.practiceOnly)) {
      throw new Error('Training could not identify the next saved hand.');
    }
  } else if (answeredHands !== targetHands || questions.length !== 0) {
    throw new Error('Training returned incomplete Session Results.');
  }
  if (state === 'complete' && (payload.completion?.practiceOnly !== payload.practiceOnly
    || (payload.practiceOnly && payload.completion.diamondsEarned !== 0))) {
    throw new Error('Training returned inconsistent Session Results.');
  }

  return { answers, questions, targetHands, answeredHands, correct, streak, bestStreak, state, continuation };
}

export function restoreScoredTrainingStreet(saved, identity, assertSignedTrainingDelivery) {
  const prior = saved.answers.filter(answer => answer.handOrdinal === saved.answeredHands);
  let hand = null;
  for (const [index, parent] of saved.continuation.parents.entries()) {
    const { question, actionId, sourceAction, incrementBb } = parent;
    assertSignedTrainingDelivery({ sessionId: identity.sessionId, attemptId: identity.attemptId,
      targetHands: saved.targetHands, question }, identity.sessionId, {
      attemptId: identity.attemptId, handOrdinal: saved.answeredHands, decisionOrdinal: index + 1,
    });
    const scenario = { ...question.scenario, nextStreetContinuationAction: actionId,
      nextStreetContinuationSourceAction: sourceAction, nextStreetContinuationIncrementBb: incrementBb };
    const graded = { ...question, scenario };
    if (hand) {
      const board = scenario.boardCards || question.boardCards;
      hand.applyServerContinuation({ question: graded, street: scenario.street, boardCards: board, newCard: board?.at(-1) });
    } else {
      hand = new MultiStreetHand(graded);
    }
    hand.recordAction(actionId, prior[index].classification, prior[index].evLoss);
  }
  return hand;
}
