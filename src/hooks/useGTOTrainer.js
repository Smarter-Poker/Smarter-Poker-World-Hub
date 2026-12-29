/**
 * 🎰 USE MILLIONAIRE GAME — GTO Wizard-Style Training Flow Controller
 * ═══════════════════════════════════════════════════════════════════════════
 * Manages the training game with GTOW scoring integration:
 * - Fetches questions via API (PIO/CHART/SCENARIO engines)
 * - Tracks answers and enforces no-repeat logic
 * - Calculates GTOW Score, EV loss, and 5-tier move classification
 * - Exposes scoring metrics for GTO Wizard-style feedback UI
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import { authedFetch, getAuthUser } from '../lib/authUtils';
import { createBoundedTrainingFetch } from '../lib/training/boundedTrainingFetch';
import { recordTrainingJourney } from '../lib/training/trainingJourney';
import TRAINING_CONFIG, {
  getRequiredCorrect,
} from '../config/trainingConfig';
import useGTOWScore from './useGTOWScore';
import { eventBus } from '../engine/EventBus';
import { getScoreGrade, getScoreColor } from '../engines/GTOScoreEngine';
import { trainingSounds } from '../utils/trainingSounds';
import { MultiStreetHand } from '../engines/MultiStreetHandManager';

// ═══ Phase GTO-CLONE: ActionTreeEngine for GTO action mapping + scoring ═══
import { scoreAction, mapToSolverAction } from '../engines/ActionTreeEngine';
import { isCustomTrainerConfig } from '../lib/training/trainerConfigMode.mjs';
import {
  forgetTrainingAttempt,
  projectTrainingAttemptResume,
  readTrainingAttemptResume,
  restoreScoredTrainingStreet,
  rememberTrainingAttempt,
  trainingAttemptBrowserStorage,
  trainingAttemptResumeKey,
  trainingDailyCapNotice,
  trainingReplayQuestion,
} from '../lib/training/browserAttemptResume.mjs';
import {
  consumeOfflineQuestion,
  createOfflineQuestionCacheContract,
  getOfflineQuestions,
  setOfflineQuestions,
} from '../lib/training/offlineQuestionCache';
import {
  outboxKeyForUser as getOutboxStorageKey,
  loadTrainingOutbox,
  enqueueOutboxAnswer,
} from '../lib/training/gtoTrainerOutbox.mjs';

import { RECORD_OUTBOX_MAX_ENTRIES } from '../lib/training/answerRecordingBudget.mjs';
import { flushAnswerOutbox, sendAnswerRecording } from '../lib/training/answerRecordingTransport.mjs';
import { sendQuestionPreload, sendQuestionReissue } from '../lib/training/questionDeliveryTransport.mjs';

const trainingFetch = createBoundedTrainingFetch(authedFetch);

// User-scoped offline answer outbox (sp_training_record_outbox) delegated to gtoTrainerOutbox.mjs.
// Its size (RECORD_OUTBOX_MAX_ENTRIES) lives in answerRecordingBudget.mjs because the
// record-question cap is computed from it.

function readFailedAnswerOutbox(userId = null) {
  if (!getOutboxStorageKey(userId)) return [];
  return loadTrainingOutbox(userId);
}

export function enqueueFailedAnswerOutbox(submissionPayload, explicitUserId = null) {
  const ownerId = explicitUserId || submissionPayload?.userId || null;
  if (!ownerId || !submissionPayload || typeof submissionPayload !== 'object' || !submissionPayload.submissionId) return [];
  return enqueueOutboxAnswer(ownerId, submissionPayload, RECORD_OUTBOX_MAX_ENTRIES);
}

// TRAINING-REQUEST-CAPS-1: re-sending is paced in answerRecordingTransport.mjs (one run at
// a time, stops at the first refusal, waits out Retry-After). `force` is for the two runs
// that are asked for outright: coming back online and the drain before completion.
export function flushFailedAnswerOutbox(trainingFetchFn = trainingFetch, activeUserId = null, options = {}) {
  return flushAnswerOutbox(trainingFetchFn, activeUserId, options);
}

/**
 * roadmap #3 — GAME MODE.
 * GTO Wizard offers Full Hand (play the hand out across streets), Spot (a
 * single decision, then a fresh hand) and Street (drill one street only).
 * We only ever played the Full Hand behaviour: any flop/turn question silently
 * started a multi-street hand, so there was no way to drill isolated decisions.
 *
 *   'full'   -> continue across streets (previous behaviour, still the default)
 *   'spot'   -> one decision per hand, never continue
 *   'street' -> like spot, but restricted to questions on `targetStreet`
 *
 * An explicit street is a hard contract. Selection happens on the server,
 * before the attempt manifest is signed and before answer-bearing fields are
 * stripped from the browser DTO. The browser may validate that contract, but
 * it must never filter a signed attempt and silently redefine its hand count.
 */
export function applyStreetFilter(questions, gameMode, targetStreet) {
  if (!Array.isArray(questions) || questions.length === 0) return questions;
  if (gameMode !== 'street' || !targetStreet) return questions;
  const want = String(targetStreet).toLowerCase();
  const mismatched = questions.find(
    (question) => String(question?.scenario?.street || '').toLowerCase() !== want
  );
  if (mismatched) {
    throw new Error(`The signed Training attempt contains a non-${want} question.`);
  }
  return questions;
}

const QUESTIONS_PER_LEVEL = TRAINING_CONFIG.questionsPerLevel;
const TOTAL_LEVELS = TRAINING_CONFIG.totalLevels; // 12 (from LevelRegistry)

function trainingLevelResult(completion, level) {
  return {
    passed: completion.passed === true,
    nextLevelUnlocked: completion.passed === true && completion.practiceOnly === false && level < TOTAL_LEVELS,
  };
}

// classifyMove returns lowercase classifications — compare in lowercase everywhere
const MISTAKE_CLASSES = ['inaccuracy', 'wrong', 'blunder'];

/**
 * The browser used to instantiate the solver/question engine for optional review
 * widgets. That engine also imports authored solver ranges, curated questions,
 * psychology answers, and generation helpers, so the Arena bundle contained
 * the grading oracle before a player submitted anything.
 *
 * Keep the old optional widget call surface inert while those reports move to
 * an authenticated post-session endpoint. The only state retained here is a
 * count of verdicts the server has already revealed. Unknown insight methods
 * deliberately return null; they can neither author a question nor infer a
 * correct action.
 */
function createServerFeedbackOnlyInsightBoundary() {
  const revealedResults = [];
  const unavailable = () => null;
  const boundary = {
    _recentResults: revealedResults,
    _getSessionQuestionCount: () => revealedResults.length,
    recordRecentResult(result) {
      revealedResults.push(Boolean(result));
      if (revealedResults.length > 100) revealedResults.shift();
    },
    resetSession() {
      revealedResults.length = 0;
    },
    resetSessionDifficulty() {
      revealedResults.length = 0;
    },
  };

  return new Proxy(boundary, {
    get(target, property) {
      if (Reflect.has(target, property)) return Reflect.get(target, property);
      return unavailable;
    },
  });
}

const NOOP_INSIGHT = () => null;

const RECOVERABLE_ATTEMPT_START_CODES = new Set([
  'TRAINING_ATTEMPT_NONCE_CONFLICT',
  'TRAINING_ATTEMPT_EXPIRED',
  'TRAINING_ATTEMPT_NOT_OPEN',
  'TRAINING_ATTEMPT_ALREADY_COMPLETED',
]);

function requestNextTrainingStreet(activeContext) {
  return trainingFetch('/api/training/next-street', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ gradingReceipt: activeContext.receipt }),
  });
}

function trainingApiResponseError(payload, response, fallback) {
  const error = new Error(payload?.error || fallback || `Training request failed (${response?.status || 500}).`);
  error.code = payload?.code || null;
  error.status = response?.status || null;
  return error;
}

// ---------------------------------------------------------------------------
// Multi-table residual (#10, shared prefs): 'gma_difficulty' is ONE
// localStorage key shared by every mounted arena, and this hook re-reads it
// every time a question is served. With N tables mounted, a difficulty change
// on table A's settings panel leaked into tables B/C/D's engines on their next
// deal. A caller that mounts several arenas at once (pages/hub/training/
// multi-table.js) now passes prefsScope: 'table' in initialConfig; a
// table-scoped mount resolves difficulty from its OWN config and never from
// the shared key. GodModeArena now gives every mount a normalized config and
// merges panel changes into it, so an explicit config always wins. The stored
// key is only a backward-compatible default for older/direct callers.
//
// NOTE for the GodModeArena owner: for a table-scoped mount, the settings
// panel's setDifficulty currently reaches this hook only through the shared
// key we now ignore. To make a mid-game panel change land on ITS OWN table,
// GodModeArena.jsx's difficulty-persist effect must also merge the value into
// trainerConfig -- see the comment beside prefsScope in multi-table.js for
// the exact replacement.
// ---------------------------------------------------------------------------
function resolveSharedDifficulty(trainerConfig) {
  if (trainerConfig?.difficulty) return trainerConfig.difficulty;
  return (
    (typeof localStorage !== 'undefined' ? localStorage.getItem('gma_difficulty') : null) ||
    'standard'
  );
}

function resolveDeliveryDifficulty(trainerConfig) {
  return trainerConfig?.difficultyMode || resolveSharedDifficulty(trainerConfig);
}

function createClientTrainingSessionId() {
  const randomUUID = globalThis?.crypto?.randomUUID;
  if (typeof randomUUID === 'function') return randomUUID.call(globalThis.crypto);
  return `training-${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
}

function createChildTrainingSessionId(baseSessionId, purpose) {
  const suffix = `${purpose}-${createClientTrainingSessionId()}`;
  const base = normalizeExternalTrainingSessionId(baseSessionId) || 'training';
  return `${base.slice(0, Math.max(1, 179 - suffix.length))}-${suffix}`.slice(0, 180);
}

function normalizeExternalTrainingSessionId(value) {
  if (typeof value !== 'string') return null;
  const normalized = value.replace(/[^a-zA-Z0-9_+\-.]/g, '').slice(0, 180);
  return normalized || null;
}

// These use batch-preload's ten-question custom contract. The independent
// single-question endpoint and the campaign cache cannot reproduce it.
function requiresTenHandBatch(config) {
  return Boolean(config?.syncedHandId || config?.duelToken
    || (Number(config?.questionsCount) === 10 && !isCustomTrainerConfig(config)
      && !config?.drillPackToken && !config?.artifactId && config?.studyMode !== 'adaptive'));
}

function createDeliveryFamilyKey(gameId, level, trainerConfig) {
  const explicitTargetPos = trainerConfig?.targetPositions || trainerConfig?.position || '';
  const normalizedTargetPos = Array.isArray(explicitTargetPos)
    ? explicitTargetPos.join(',').toUpperCase()
    : String(explicitTargetPos).toUpperCase();
  return JSON.stringify({
    gameId,
    level: Math.max(1, Math.min(12, Number(level) || 1)),
    difficulty: String(resolveDeliveryDifficulty(trainerConfig)).toLowerCase(),
    gameMode: String(trainerConfig?.gameMode || 'full').toLowerCase(),
    targetStreet: String(trainerConfig?.targetStreet || trainerConfig?.street || '').toLowerCase() || null,
    targetPositions: normalizedTargetPos && normalizedTargetPos !== 'ANY' ? normalizedTargetPos : null,
    handSelection: String(trainerConfig?.handSelection || 'all').toLowerCase(),
    variant: String(trainerConfig?.variant || '').toLowerCase() || null,
    bettingStructure: String(trainerConfig?.bettingStructure || '').toLowerCase() || null,
    format: String(trainerConfig?.format || '').toLowerCase() || null,
    duelToken: String(trainerConfig?.duelToken || '').trim() || null,
    syncedHandId: String(trainerConfig?.syncedHandId || '').trim() || null,
    // Keep existing campaign resume keys intact while separating warmups.
    ...(requiresTenHandBatch(trainerConfig) ? { questionsCount: 10 } : {}),
    studyMode: String(trainerConfig?.studyMode || '').trim().toLowerCase() || null,
    artifactId: String(trainerConfig?.artifactId || '').trim() || null,
    holding: String(trainerConfig?.holding || '').trim() || null,
    drillPackToken: String(trainerConfig?.drillPackToken || '').trim() || null,
    exploitPreset: String(trainerConfig?.exploitPreset || trainerConfig?.preset || '').trim().toLowerCase() || null,
    custom: isCustomTrainerConfig(trainerConfig) ? {
      gameType: String(trainerConfig?.gameType || 'cash').toLowerCase(),
      stackDepth: Number(trainerConfig?.stackDepth) || 100,
      position: String(trainerConfig?.position || 'any').toUpperCase(),
      villainPosition: String(trainerConfig?.villainPosition || 'any').toUpperCase(),
      actionScenario: String(trainerConfig?.actionScenario || 'any').toUpperCase(),
      handClass: String(trainerConfig?.handClass || 'all').toLowerCase(),
      boardTexture: String(trainerConfig?.boardTexture || 'any').toLowerCase(),
      spotType: String(trainerConfig?.spotType || 'any').toLowerCase(),
      questionsCount: Number(trainerConfig?.questionsCount) || QUESTIONS_PER_LEVEL,
    } : null,
  });
}

function createDeliveryContractKey(gameId, sessionId, trainerConfig, level = 1) {
  return JSON.stringify({
    sessionId,
    family: createDeliveryFamilyKey(gameId, level, trainerConfig),
  });
}

const PRE_ANSWER_PRIVATE_KEYS = new Set([
  'actionevs', 'answer', 'answerkey', 'bestaction', 'classification',
  'correct', 'correctanswer', 'correctanswerid', 'correctanswertext',
  'evdata', 'explanation', 'feedback', 'frequencies', 'frequency',
  'gtofrequencies', 'iscorrect', 'nextstreetcontinuation',
  'nextstreetcontinuationaction', 'optimalaction', 'preferredaction',
  'rawfrequencies', 'rngguidance', 'solution', 'solverstrategy',
  'solverpolicy', 'distribution', 'chipev', 'tournamentutilityev',
  'rangedistribution', 'legalsizes',
  'structuredexplanation', 'targetactionid', 'targetactiontext',
]);

function containsPreAnswerGradingData(value) {
  if (Array.isArray(value)) return value.some(containsPreAnswerGradingData);
  if (!value || typeof value !== 'object') return false;
  return Object.entries(value).some(([key, child]) => {
    const normalizedKey = String(key).toLowerCase().replace(/[^a-z0-9]/g, '');
    return PRE_ANSWER_PRIVATE_KEYS.has(normalizedKey)
      || normalizedKey.startsWith('correct')
      || normalizedKey.startsWith('bestaction')
      || normalizedKey.startsWith('preferredaction')
      || normalizedKey.startsWith('optimalaction')
      || normalizedKey.startsWith('nextstreetcontinuation')
      || normalizedKey.startsWith('targetaction')
      || normalizedKey.endsWith('explanation')
      || normalizedKey.endsWith('frequencies')
      || normalizedKey.endsWith('actionevs')
      || containsPreAnswerGradingData(child);
  });
}

/**
 * A question may only be graded when it came from the authenticated delivery
 * boundary. Besides catching accidental unsigned mocks/fallbacks, this makes
 * sure every online request in one mounted Arena remains bound to the same
 * server-visible session.
 */
function assertSignedTrainingDelivery(payload, expectedSessionId, expectedAttempt = null) {
  const questions = Array.isArray(payload?.questions)
    ? payload.questions
    : payload?.question ? [payload.question] : [];
  if (String(payload?.sessionId || '') !== String(expectedSessionId || '')) {
    throw new Error('Training delivery returned a mismatched session. Reload the Arena.');
  }
  if (!payload?.attemptId) {
    throw new Error('Training delivery returned without an attempt identity. Reload the Arena.');
  }
  const seenSubmissionIds = new Set();
  const seenHandOrdinals = new Set();
  let attemptContract = null;
  for (const question of questions) {
    if (containsPreAnswerGradingData(question)) {
      throw new Error('Training delivery exposed private grading data. Reload the Arena.');
    }
    if (!/^[0-9a-f]{64}$/i.test(String(question?.policyChecksum || ''))) {
      throw new Error('Training delivery returned without a canonical policy receipt. Reload the Arena.');
    }
    const context = question?._gradingContext;
    if (
      !context?.receipt
      || !context?.submissionId
      || !context?.sessionId
      || !context?.attemptId
      || !context?.snapshotKey
      || !context?.sessionKind
      || !Number.isInteger(Number(context?.sessionTargetHands))
      || Number(context.sessionTargetHands) < 1
      || !Number.isInteger(Number(context?.handOrdinal))
      || Number(context.handOrdinal) < 1
      || Number(context.handOrdinal) > Number(context.sessionTargetHands)
      || !Number.isInteger(Number(context?.decisionOrdinal))
      || Number(context.decisionOrdinal) < 1
      || typeof context?.countsTowardCompletion !== 'boolean'
      || typeof context?.practiceOnly !== 'boolean'
    ) {
      throw new Error('Training delivery returned an unsigned question. Reload the Arena.');
    }
    const expiresAt = Date.parse(context.expiresAt || '');
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
      throw new Error('Training delivery returned an expired question. Reload the Arena.');
    }
    if (String(context.sessionId) !== String(expectedSessionId || '')) {
      throw new Error('Training question belongs to a different session. Reload the Arena.');
    }
    if (String(context.attemptId) !== String(payload.attemptId)) {
      throw new Error('Training question belongs to a different attempt. Reload the Arena.');
    }
    const contractKey = JSON.stringify({
      sessionKind: context.sessionKind,
      sessionTargetHands: Number(context.sessionTargetHands),
      practiceOnly: context.practiceOnly,
    });
    if (attemptContract && attemptContract !== contractKey) {
      throw new Error('Training questions disagree about their attempt contract. Reload the Arena.');
    }
    attemptContract = contractKey;
    if (
      seenSubmissionIds.has(String(context.submissionId))
      || seenHandOrdinals.has(Number(context.handOrdinal))
    ) {
      throw new Error('Training delivery repeated a signed hand. Reload the Arena.');
    }
    seenSubmissionIds.add(String(context.submissionId));
    seenHandOrdinals.add(Number(context.handOrdinal));
    if (
      payload?.targetHands !== undefined
      && Number(payload.targetHands) !== Number(context.sessionTargetHands)
    ) {
      throw new Error('Training delivery returned a mismatched attempt target. Reload the Arena.');
    }
    if (Boolean(context.countsTowardCompletion) !== (Number(context.decisionOrdinal) === 1)) {
      throw new Error('Training question has an invalid decision count contract. Reload the Arena.');
    }
    if (expectedAttempt && (
      (expectedAttempt.attemptId
        && String(context.attemptId) !== String(expectedAttempt.attemptId))
      || (expectedAttempt.snapshotKey
        && String(context.snapshotKey) !== String(expectedAttempt.snapshotKey))
      || (expectedAttempt.handOrdinal !== undefined
        && Number(context.handOrdinal) !== Number(expectedAttempt.handOrdinal))
      || (expectedAttempt.decisionOrdinal !== undefined
        && Number(context.decisionOrdinal) !== Number(expectedAttempt.decisionOrdinal))
    )) {
      throw new Error('Training continuation does not match the active hand attempt.');
    }
  }
  return questions;
}

function assertRecordedAnswerAcknowledgement(payload, submission) {
  if (
    payload?.success !== true
    || String(payload?.submissionId || '') !== String(submission?.submissionId || '')
    || String(payload?.sessionId || '') !== String(submission?.sessionId || '')
    || String(payload?.attemptId || '') !== String(submission?.attemptId || '')
    || String(payload?.snapshotKey || '') !== String(submission?.snapshotKey || '')
    || Number(payload?.handOrdinal) !== Number(submission?.handOrdinal)
    || Number(payload?.decisionOrdinal) !== Number(submission?.decisionOrdinal)
    || typeof payload?.countsTowardCompletion !== 'boolean'
    || typeof payload?.practiceOnly !== 'boolean'
    || Boolean(payload?.countsTowardCompletion) !== Boolean(submission?.countsTowardCompletion)
    || Boolean(payload?.practiceOnly) !== Boolean(submission?.practiceOnly)
  ) {
    throw new Error('The Training server did not acknowledge this exact signed answer.');
  }
}

export default function useGTOTrainer(
  gameId,
  engineType = 'PIO',
  initialLevel = 1,
  trainerConfig = null,
  externalSessionId = null,
) {
  // Session analytics must be isolated per Arena mount. Multi-table Training
  // renders several hooks concurrently; sharing the module singleton allowed
  // one table's reset and answers to erase or contaminate every other table.
  const postAnswerInsightsRef = useRef(null);
  if (!postAnswerInsightsRef.current) {
    postAnswerInsightsRef.current = createServerFeedbackOnlyInsightBoundary();
  }
  // Backward-compatible name for the optional post-answer widget wrappers
  // below. This is the inert boundary above, never the solver/question engine.
  const postAnswerInsights = postAnswerInsightsRef.current;

  // PvP Blitz Match state: enforce 15s shot clock and auto-settle on match completion
  const pvpMatchCode = trainerConfig?.matchCode
    ? String(trainerConfig.matchCode).trim().toUpperCase()
    : null;
  const pvpShotClockSec = pvpMatchCode
    ? Math.max(5, Math.min(60, Number(trainerConfig?.shotClockSec) || 15))
    : null;
  const [pvpMatchSettlement, setPvpMatchSettlement] = useState(null);
  const pvpSettledCodeRef = useRef(null);
  const pvpAnswersRef = useRef([]);

  useEffect(() => {
    pvpAnswersRef.current = [];
    pvpSettledCodeRef.current = null;
    setPvpMatchSettlement(null);
  }, [pvpMatchCode]);

  // If custom trainer config provided, use its questions count
  const baseQuestionsPerLevel = trainerConfig?.questionsCount || QUESTIONS_PER_LEVEL;
  const [effectiveQuestionsPerLevel, setEffectiveQuestionsPerLevel] =
    useState(baseQuestionsPerLevel);
  // Game state
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [questionNumber, setQuestionNumber] = useState(1);
  const [level, setLevel] = useState(initialLevel);
  // ═══ 2026-07-19 AUDIT FIX (wave-1 regression sweep): adaptive difficulty
  // mutates `level` mid-session (crushing 5 in a row bumps it +1), which then
  // leaked into progress persistence, pass thresholds, and UI labels — a user
  // who SELECTED Level 1 could get their completion recorded as Level 2 and
  // see "Retry Level 2". `selectedLevel` is the immutable level the user
  // entered with: use it for persistence/thresholds/labels; keep `level` as
  // the adaptive CONTENT difficulty only. ═══
  const [selectedLevel, setSelectedLevel] = useState(initialLevel);
  const [loading, setLoading] = useState(true); // Start true until pre-load completes
  const [error, setError] = useState(null);

  // 🚀 PRE-LOADED QUESTIONS - All 25 fetched at once
  const [preloadedQuestions, setPreloadedQuestions] = useState([]);
  const [preloadComplete, setPreloadComplete] = useState(false);
  // A served question can become ineligible before its answer reaches the
  // canonical recorder (stale offline pack, cache repair, or replica lag).
  // Keep feedback visible, remember the server verdict, and replace that hand
  // only after the player explicitly clicks Next.
  const refreshRequiredQuestionIdsRef = useRef(new Set());
  const pendingAnswerPersistenceRef = useRef(null);
  const nextQuestionInFlightRef = useRef(null);
  const submitAnswerInFlightRef = useRef(null);
  const [answerSaveError, setAnswerSaveError] = useState(null);
  const [answerSavePending, setAnswerSavePending] = useState(false);
  const [answerSaveRequiresRefresh, setAnswerSaveRequiresRefresh] = useState(false);
  // A persisted verdict and the transition that follows it have different
  // retry semantics. Keep transition failures out of the answer-save channel
  // so the current feedback/table remains available and manual Next can retry
  // the same ordinal, continuation, or completion operation.
  const [transitionError, setTransitionError] = useState(null);
  const [transitionRetrying, setTransitionRetrying] = useState(false);
  const [outboxPendingCount, setOutboxPendingCount] = useState(0);
  const singleQuestionPrefetchRef = useRef(null);
  const trainingSessionIdRef = useRef(null);
  const trainingSessionGameIdRef = useRef(null);
  const externalSessionIdRef = useRef(null);
  const loadedDeliveryContractRef = useRef(null);
  const loadedSessionConfigContractRef = useRef(null);
  const pendingSessionConfigContractRef = useRef(null);
  const deliveryGenerationRef = useRef(0);
  const terminalRecoveryBudgetRef = useRef({ familyKey: null, used: false });
  const runtimeIdentityChangedRef = useRef(false);
  const resetAttemptRuntimeRef = useRef(() => {});
  const [, bumpTrainingSessionRevision] = useState(0);
  const normalizedExternalSessionId = normalizeExternalTrainingSessionId(externalSessionId);
  const userId = getAuthUser()?.id;
  const resumeKey = trainingAttemptResumeKey({
    launchId: normalizedExternalSessionId,
    gameId,
    userId,
    configType: trainerConfig?.configType,
  });
  const launchFamily = resumeKey && createDeliveryFamilyKey(gameId, initialLevel, trainerConfig);
  const completeResumedAttemptRef = useRef(null);
  const lastJourneyAnswerRef = useRef(null);
  if (
    !trainingSessionIdRef.current
    || trainingSessionGameIdRef.current !== gameId
    || externalSessionIdRef.current !== normalizedExternalSessionId
  ) {
    if (trainingSessionIdRef.current) runtimeIdentityChangedRef.current = true;
    trainingSessionIdRef.current = normalizedExternalSessionId || createClientTrainingSessionId();
    trainingSessionGameIdRef.current = gameId;
    externalSessionIdRef.current = normalizedExternalSessionId;
    loadedDeliveryContractRef.current = null;
    loadedSessionConfigContractRef.current = null;
    pendingSessionConfigContractRef.current = null;
    terminalRecoveryBudgetRef.current = { familyKey: null, used: false };
    deliveryGenerationRef.current += 1;
  }
  const trainingSessionId = trainingSessionIdRef.current;

  const activateFreshTrainingSession = useCallback((purpose, explicitSessionId = null) => {
    if (purpose !== 'browser-resume') forgetTrainingAttempt(trainingAttemptBrowserStorage(), resumeKey);
    const nextSessionId = normalizeExternalTrainingSessionId(explicitSessionId)
      || createChildTrainingSessionId(trainingSessionIdRef.current, purpose);
    trainingSessionIdRef.current = nextSessionId;
    trainingSessionGameIdRef.current = gameId;
    externalSessionIdRef.current = normalizedExternalSessionId;
    loadedDeliveryContractRef.current = null;
    deliveryGenerationRef.current += 1;
    refreshRequiredQuestionIdsRef.current.clear();
    nextLevelCacheRef.current = null;
    if (purpose !== 'attempt-recovery') {
      terminalRecoveryBudgetRef.current = { familyKey: null, used: false };
    }
    bumpTrainingSessionRevision((revision) => revision + 1);
    return nextSessionId;
  }, [gameId, normalizedExternalSessionId, resumeKey]);

  const captureTrainingLease = useCallback(() => ({
    generation: deliveryGenerationRef.current,
    sessionId: trainingSessionIdRef.current,
    gameId,
  }), [gameId]);

  const isTrainingLeaseActive = useCallback((lease) => Boolean(
    lease
    && lease.generation === deliveryGenerationRef.current
    && lease.sessionId === trainingSessionIdRef.current
    && lease.gameId === trainingSessionGameIdRef.current
  ), []);

  const recoverTerminalAttempt = useCallback((error, effectiveLevel, requestLease) => {
    if (!isTrainingLeaseActive(requestLease)) return false;
    const familyKey = createDeliveryFamilyKey(gameId, effectiveLevel, trainerConfig);
    const budget = terminalRecoveryBudgetRef.current;
    if (budget.familyKey === familyKey && budget.used) {
      setPreloadComplete(false);
      setLoading(false);
      setError(
        error?.message
        || 'This Training attempt could not be refreshed automatically. Start a new session.',
      );
      return false;
    }
    terminalRecoveryBudgetRef.current = { familyKey, used: true };
    resetAttemptRuntimeRef.current();
    activateFreshTrainingSession('attempt-recovery');
    setLoading(true);
    return true;
  }, [activateFreshTrainingSession, gameId, isTrainingLeaseActive, trainerConfig]);

  // Score tracking
  const [correctCount, setCorrectCount] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);

  // Feedback state
  const [showFeedback, setShowFeedback] = useState(false);
  const [feedbackResult, setFeedbackResult] = useState(null); // 'correct' | 'wrong'
  const [explanation, setExplanation] = useState('');
  // Phase 251: Structured explanation object
  const [structuredExplanation, setStructuredExplanation] = useState(null);

  // Game completion state
  const [gameComplete, setGameComplete] = useState(false);
  const [restoredResults, setRestoredResults] = useState(false);
  const [masteryStatus, setMasteryStatus] = useState(null);
  const levelPassed = masteryStatus?.passed === true;
  const nextLevelUnlocked = masteryStatus?.nextLevelUnlocked === true;
  const [diamondsEarned, setDiamondsEarned] = useState(0);
  const [diamondDailyCapReached, setDiamondDailyCapReached] = useState(false);

  // GTOW scoring integration
  const gtowScoring = useGTOWScore();
  const { recordMove: recordResumedMove, resetScore: resetResumedScore } = gtowScoring;
  const [lastMoveClassification, setLastMoveClassification] = useState(null);
  const [lastEVLoss, setLastEVLoss] = useState(null);
  const [lastEVLossMeasured, setLastEVLossMeasured] = useState(false);
  const [lastGTOFrequencies, setLastGTOFrequencies] = useState(null);

  // ═══ MULTI-STREET STATE ═══
  const [currentStreet, setCurrentStreet] = useState('flop');
  const [isMultiStreetActive, setIsMultiStreetActive] = useState(false);
  const [handSummary, setHandSummary] = useState(null);
  const [lastSelectedAction, setLastSelectedAction] = useState(null);
  const multiStreetHandRef = useRef(null);
  const questionActivatedAtRef = useRef(Date.now());

  const activateNewTrainingQuestion = useCallback((question) => {
    if (!question) throw new Error('A signed Training question is required.');
    const scenario = question.scenario || {};
    const street = String(scenario.street || 'flop').toLowerCase();
    // Continuation eligibility is deliberately absent from the blind DTO: it
    // reveals which answer keeps a solved line alive. The manager is created
    // only after record-question persists the decision and reveals that
    // canonical action in its feedback response.
    multiStreetHandRef.current = null;
    questionActivatedAtRef.current = Date.now();
    setIsMultiStreetActive(false);
    setCurrentStreet(street);
    setCurrentQuestion(question);
    return question;
  }, []);

  // ═══ MISTAKE REPLAY STATE ═══
  const mistakeQuestionsRef = useRef([]);

  // ═══ ADAPTIVE DIFFICULTY STATE ═══
  const [adaptiveLevelChange, setAdaptiveLevelChange] = useState(null); // { from, to, direction }
  const adaptiveCheckpointRef = useRef(5); // Check every 5 questions

  // ═══ PHASE 14: NEXT-LEVEL PREFETCH STATE ═══
  const nextLevelCacheRef = useRef(null); // { level, questions } — prefetched next level
  const prefetchTriggeredRef = useRef(false);
  const consumedArtifactIdRef = useRef(null);

  // Tracks per-position, per-street, per-spotType accuracy for smart targeting.
  // This must be declared before the preload callback because preload uses the
  // latest weakness map to request targeted questions.
  const weakSpotMapRef = useRef({});
  const getWeakSpots = useCallback(() => {
    const map = weakSpotMapRef.current;
    return Object.values(map || {})
      .filter((spot) => spot.total >= 3)
      .map((spot) => ({ ...spot, mistakeRate: spot.mistakes / spot.total }))
      .sort((a, b) => b.mistakeRate - a.mistakeRate)
      .slice(0, 5);
  }, []);

  const offlineCacheContract = createOfflineQuestionCacheContract({
    difficulty: resolveDeliveryDifficulty(trainerConfig),
    gameMode: trainerConfig?.gameMode || 'full',
    handSelection: trainerConfig?.handSelection || 'all',
    targetStreet: trainerConfig?.targetStreet || trainerConfig?.street || null,
  });

  /**
   * ═══ PHASE 14: Background prefetch for next level ═══
   * Warm the next signed round during Results, after the server confirms
   * mastery. Answering part of a round never unlocks the next level.
   */
  const prefetchNextLevel = useCallback(async () => {
    if (prefetchTriggeredRef.current) return;
    if (selectedLevel >= TOTAL_LEVELS) return; // Max campaign level, nothing to prefetch
    if (isCustomTrainerConfig(trainerConfig) || requiresTenHandBatch(trainerConfig)) return;
    if (trainerConfig?.artifactId || trainerConfig?.drillPackToken || trainerConfig?.studyMode === 'adaptive') return;

    prefetchTriggeredRef.current = true;
    const nextLevel = selectedLevel + 1;
    const prefetchSessionId = createChildTrainingSessionId(
      trainingSessionIdRef.current,
      `prefetch-L${nextLevel}`,
    );
    const requestLease = captureTrainingLease();

    try {
      const params = new URLSearchParams({
        gameId,
        level: nextLevel.toString(),
        count: effectiveQuestionsPerLevel.toString(),
        difficulty: resolveDeliveryDifficulty(trainerConfig),
        sessionId: prefetchSessionId,
        gameMode: trainerConfig?.gameMode || 'full',
        handSelection: trainerConfig?.handSelection || 'all',
      });
      if (trainerConfig?.gameMode === 'street' && trainerConfig?.targetStreet) {
        params.set('targetStreet', trainerConfig.targetStreet);
      }
      const prefetchTargetPos = trainerConfig?.targetPositions || trainerConfig?.position;
      if (prefetchTargetPos && String(prefetchTargetPos).toLowerCase() !== 'any') {
        params.set(
          'targetPositions',
          Array.isArray(prefetchTargetPos)
            ? prefetchTargetPos.join(',')
            : String(prefetchTargetPos).toUpperCase(),
        );
      }
      if (trainerConfig?.variant && ['nlh', 'plo4', 'plo5', 'plo6', 'plo8'].includes(String(trainerConfig.variant).toLowerCase())) {
        params.set('variant', String(trainerConfig.variant).toLowerCase());
      }
      if (trainerConfig?.bettingStructure && ['no_limit', 'pot_limit', 'fixed_limit'].includes(String(trainerConfig.bettingStructure).toLowerCase())) {
        params.set('bettingStructure', String(trainerConfig.bettingStructure).toLowerCase());
      }
      if (trainerConfig?.format && ['cash', 'mtt', 'spins', 'hu', '9max'].includes(String(trainerConfig.format).toLowerCase())) {
        params.set('format', String(trainerConfig.format).toLowerCase());
      }

      const response = await trainingFetch(`/api/training/batch-preload?${params}`);
      if (!isTrainingLeaseActive(requestLease)) return;

      const textResponse = await response.text();
      if (!isTrainingLeaseActive(requestLease)) return;
      const data = JSON.parse(textResponse);

      if (response.ok && data.questions && data.questions.length > 0) {
        if (!isTrainingLeaseActive(requestLease)) return;
        assertSignedTrainingDelivery(data, prefetchSessionId);
        const selected = applyStreetFilter(
          data.questions,
          trainerConfig?.gameMode,
          trainerConfig?.targetStreet,
        );
        if (selected.length === 0) return;
        nextLevelCacheRef.current = {
          level: nextLevel,
          sessionId: prefetchSessionId,
          questions: selected,
        };
      }
    } catch (err) {
      if (!isTrainingLeaseActive(requestLease)) return;
      console.warn('[App] Handled exception:', err?.message || err);
    }
  }, [captureTrainingLease, effectiveQuestionsPerLevel, gameId, isTrainingLeaseActive, selectedLevel, trainerConfig]);

  /**
   * Resolve the active difficulty mode (Simple/Grouped/Standard) —
   * same resolution order used everywhere a question is served.
   */
  const resolveDifficultyMode = useCallback(() => {
    return resolveDeliveryDifficulty(trainerConfig);
  }, [trainerConfig]);

  /**
   * FALLBACK: fetch ONE question from the independent single-question route.
   *
   * ── A FALLBACK THAT CALLS THE ROUTE IT IS FALLING BACK FROM IS NOT ONE ────
   * (2026-09-07)
   *
   * This hit `/api/training/batch-preload?count=1` — the exact route
   * `preloadAllQuestions` had just failed on. So there was no second source at
   * all: any failure of batch-preload, for any reason, killed the lobby. The
   * user sees `Loading Solver Data...` on a permanently disabled button,
   * because `GodModeArena` only flips `splashReady` when `currentQuestion`
   * arrives, and on this path `setError` runs while `setCurrentQuestion` never
   * does. There is no timeout and no retry after it: the arena is simply dead
   * until the page is reloaded.
   *
   * The comment above this function had said "requests one hand at a time"
   * since it was written, which describes `/api/training/get-question` — a
   * complete, independent route with its own engine path. The client stopped
   * calling it in #961 (2026-08-29) and nothing has called it since, so the
   * promise in the comment quietly became false while the code kept its shape.
   *
   * `get-question` returns `{ question }` (singular), not `{ questions: [] }`.
   */
  const fetchSingleQuestion = useCallback(async (
    levelOverride = null,
    handOrdinalOverride = questionNumber,
    { throwOnError = false, prefetchOnly = false } = {},
  ) => {
    if (!gameId) {
      const missingGameError = new Error('A Training game is required to load a signed hand.');
      if (throwOnError) throw missingGameError;
      return null;
    }

    const effectiveLevel = levelOverride ?? selectedLevel;
    const requestLease = captureTrainingLease();
    const requestSessionId = requestLease.sessionId;
    if (!isTrainingLeaseActive(requestLease) || trainingSessionId !== requestSessionId) return null;
    const targetOrdinal = Math.max(1, Number(handOrdinalOverride) || 1);
    if (!prefetchOnly) {
      const pendingPrefetch = singleQuestionPrefetchRef.current;
      if (pendingPrefetch?.handOrdinal === targetOrdinal && String(pendingPrefetch.sessionId) === String(requestSessionId)) {
        singleQuestionPrefetchRef.current = null;
        try {
          const prefetched = await pendingPrefetch.promise;
          if (prefetched?.prefetchedQuestion && isTrainingLeaseActive(requestLease)) {
            const activatedQuestion = activateNewTrainingQuestion(prefetched.prefetchedQuestion);
            setEffectiveQuestionsPerLevel(prefetched.signedTargetHands);
            setShowFeedback(false);
            return activatedQuestion;
          }
        } catch { /* fall through to live single-question fetch */ }
      }
      setLoading(true);
      if (!throwOnError) setError(null);
    }

    try {
      const params = new URLSearchParams({
        gameId,
        level: effectiveLevel.toString(),
        engineType,
        difficulty: resolveDeliveryDifficulty(trainerConfig),
        sessionId: trainingSessionId,
        handOrdinal: Math.max(1, Number(handOrdinalOverride) || 1).toString(),
        gameMode: trainerConfig?.gameMode || 'full',
        handSelection: trainerConfig?.handSelection || 'all',
      });
      if (trainerConfig?.gameMode === 'street' && trainerConfig?.targetStreet) {
        params.set('targetStreet', trainerConfig.targetStreet);
      }
      const prefetchTargetPos = trainerConfig?.targetPositions || trainerConfig?.position;
      if (prefetchTargetPos && String(prefetchTargetPos).toLowerCase() !== 'any') {
        params.set(
          'targetPositions',
          Array.isArray(prefetchTargetPos)
            ? prefetchTargetPos.join(',')
            : String(prefetchTargetPos).toUpperCase(),
        );
      }
      if (trainerConfig?.variant && ['nlh', 'plo4', 'plo5', 'plo6', 'plo8'].includes(String(trainerConfig.variant).toLowerCase())) {
        params.set('variant', String(trainerConfig.variant).toLowerCase());
      }
      if (trainerConfig?.bettingStructure && ['no_limit', 'pot_limit', 'fixed_limit'].includes(String(trainerConfig.bettingStructure).toLowerCase())) {
        params.set('bettingStructure', String(trainerConfig.bettingStructure).toLowerCase());
      }
      if (trainerConfig?.format && ['cash', 'mtt', 'spins', 'hu', '9max'].includes(String(trainerConfig.format).toLowerCase())) {
        params.set('format', String(trainerConfig.format).toLowerCase());
      }
      const sp = typeof window !== 'undefined' && window.location?.search
        ? new URLSearchParams(window.location.search)
        : null;
      const requestedArt = trainerConfig?.artifactId || sp?.get('artifactId') || null;
      const requestedHold = trainerConfig?.holding || sp?.get('holding') || null;
      const requestedMode = trainerConfig?.studyMode || sp?.get('mode') || null;
      const rawPackParam = trainerConfig?.drillPackToken || sp?.get('pack') || null;
      const requestedPack = rawPackParam && !String(rawPackParam).startsWith('sp1.') ? String(rawPackParam) : null;
      if (requestedArt && Number(handOrdinalOverride || 1) === 1 && consumedArtifactIdRef.current !== requestedArt) {
        params.set('artifactId', requestedArt);
        if (requestedHold) params.set('holding', requestedHold);
        consumedArtifactIdRef.current = requestedArt;
      }
      if (requestedMode && ['adaptive', 'strict_rng'].includes(String(requestedMode).toLowerCase())) {
        params.set('mode', String(requestedMode).toLowerCase());
      }
      if (requestedPack) params.set('pack', requestedPack);

      const response = await trainingFetch(`/api/training/get-question?${params}`);
      if (!isTrainingLeaseActive(requestLease)) return null;

      // Safe JSON parsing
      let data;
      const textResponse = await response.text();
      if (!isTrainingLeaseActive(requestLease)) return null;
      try {
        data = JSON.parse(textResponse);
      } catch (e) {
        if (response.status === 401) throw new Error('Auth required');
        throw new Error(`Server error (${response.status})`);
      }

      if (!response.ok || !data.question) {
        throw trainingApiResponseError(data, response, 'No solver data available');
      }
      if (!isTrainingLeaseActive(requestLease)) return null;
      assertSignedTrainingDelivery(data, trainingSessionId, {
        handOrdinal: Math.max(1, Number(handOrdinalOverride) || 1),
        decisionOrdinal: 1,
      });

      const selected = applyStreetFilter(
        [data.question],
        trainerConfig?.gameMode,
        trainerConfig?.targetStreet,
      );
      if (selected.length === 0) {
        throw new Error(`No ${trainerConfig.targetStreet} question is available for this game.`);
      }
      const signedTargetHands = Number(data.targetHands);
      if (
        !Number.isInteger(signedTargetHands)
        || signedTargetHands < 1
        || Number(selected[0]?._gradingContext?.sessionTargetHands) !== signedTargetHands
      ) {
        throw new Error('The signed Training hand does not match its attempt target.');
      }
      terminalRecoveryBudgetRef.current = {
        familyKey: createDeliveryFamilyKey(gameId, effectiveLevel, trainerConfig),
        used: false,
      };
      if (prefetchOnly) {
        return { prefetchedQuestion: selected[0], signedTargetHands };
      }
      const activatedQuestion = activateNewTrainingQuestion(selected[0]);
      setEffectiveQuestionsPerLevel(signedTargetHands);
      setShowFeedback(false);
      return activatedQuestion;
    } catch (err) {
      if (prefetchOnly) return null;
      if (!isTrainingLeaseActive(requestLease)) return null;
      if (RECOVERABLE_ATTEMPT_START_CODES.has(err?.code)) {
        recoverTerminalAttempt(err, effectiveLevel, requestLease);
        return null;
      }
      console.warn('[GTOTrainer] Fetch error:', err);
      if (!throwOnError) setError(err);
      if (throwOnError) throw err;
      return null;
    } finally {
      if (!prefetchOnly && isTrainingLeaseActive(requestLease)) setLoading(false);
    }
  }, [activateNewTrainingQuestion, captureTrainingLease, engineType, gameId, isTrainingLeaseActive, questionNumber, recoverTerminalAttempt, selectedLevel, trainerConfig, trainingSessionId]);

  /**
   * Load a linked multi-street or Flip-Seat solver node in-place without
   * reloading the browser, preserving streak, hand history, and Coach Dossier.
   */
  const loadLinkedNodeInline = useCallback(async (
    artifactId,
    { preserveHolding = false, holding = null } = {},
  ) => {
    const cleanArtifactId = String(artifactId || '').trim();
    if (!gameId || !cleanArtifactId) return null;
    const requestLease = captureTrainingLease();
    if (!isTrainingLeaseActive(requestLease)) return null;
    setLoading(true);
    setTransitionError(null);
    setError(null);
    try {
      const inlineSessionId = `${trainingSessionId}-node-${Date.now().toString(36)}`;
      const params = new URLSearchParams({
        gameId,
        level: String(selectedLevel),
        engineType,
        difficulty: resolveDeliveryDifficulty(trainerConfig),
        sessionId: inlineSessionId,
        handOrdinal: '1',
        gameMode: 'spot',
        handSelection: trainerConfig?.handSelection || 'all',
        artifactId: cleanArtifactId,
      });
      if (preserveHolding && holding) {
        const holdingToken = Array.isArray(holding)
          ? holding.join('')
          : String(holding).replace(/[\s,]+/g, '');
        if (holdingToken.length === 4) {
          params.set('holding', holdingToken);
        }
      }
      if (trainerConfig?.variant && ['nlh', 'plo4', 'plo5', 'plo6', 'plo8'].includes(String(trainerConfig.variant).toLowerCase())) {
        params.set('variant', String(trainerConfig.variant).toLowerCase());
      }
      if (trainerConfig?.bettingStructure && ['no_limit', 'pot_limit', 'fixed_limit'].includes(String(trainerConfig.bettingStructure).toLowerCase())) {
        params.set('bettingStructure', String(trainerConfig.bettingStructure).toLowerCase());
      }
      if (trainerConfig?.format && ['cash', 'mtt', 'spins', 'hu', '9max'].includes(String(trainerConfig.format).toLowerCase())) {
        params.set('format', String(trainerConfig.format).toLowerCase());
      }
      const response = await trainingFetch(`/api/training/get-question?${params}`);
      if (!isTrainingLeaseActive(requestLease)) return null;
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.question) {
        throw trainingApiResponseError(data, response, 'Unable to load linked solver node');
      }
      assertSignedTrainingDelivery(data, inlineSessionId, {
        handOrdinal: 1,
        decisionOrdinal: 1,
      });
      consumedArtifactIdRef.current = cleanArtifactId;
      const activated = activateNewTrainingQuestion(data.question);
      setShowFeedback(false);
      setFeedbackResult(null);
      setExplanation('');
      setStructuredExplanation(null);
      setLastGTOFrequencies(null);
      setLastSelectedAction(null);
      return activated;
    } catch (err) {
      if (!isTrainingLeaseActive(requestLease)) return null;
      console.warn('[GTOTrainer] Inline linked node load failed:', err?.message || err);
      setTransitionError({
        kind: 'linked-node',
        message: err?.message || 'Unable to load linked solver node inline.',
      });
      return null;
    } finally {
      if (isTrainingLeaseActive(requestLease)) setLoading(false);
    }
  }, [
    activateNewTrainingQuestion,
    captureTrainingLease,
    engineType,
    gameId,
    isTrainingLeaseActive,
    selectedLevel,
    trainerConfig,
    trainingSessionId,
  ]);

  const reissueSignedQuestions = useCallback(async (
    sourceQuestions,
    sessionIdOverride = trainingSessionId,
    levelOverride = selectedLevel,
    {
      sessionKind = 'campaign',
      handOrdinalStart = 1,
      parentAttemptId = null,
      attemptId = null,
    } = {},
  ) => {
    const requestLease = captureTrainingLease();
    if (!isTrainingLeaseActive(requestLease)) {
      throw new Error('The Training session changed before questions could be reissued.');
    }
    const questionIds = Array.from(new Set(
      (Array.isArray(sourceQuestions) ? sourceQuestions : [])
        .map((question) => String(question?.id || ''))
        .filter(Boolean),
    ));
    if (questionIds.length === 0) throw new Error('No canonical questions are available to reissue.');

    const reissueBody = {
      gameId,
      questionIds,
      level: levelOverride,
      difficulty: resolveDeliveryDifficulty(trainerConfig),
      sessionId: sessionIdOverride,
      sessionKind,
      parentAttemptId,
      requestedHands: questionIds.length,
      handOrdinalStart,
      gameMode: trainerConfig?.gameMode || 'full',
      handSelection: trainerConfig?.handSelection || 'all',
      targetStreet: trainerConfig?.targetStreet || trainerConfig?.street || null,
      targetPositions: (() => {
        const tp = trainerConfig?.targetPositions || trainerConfig?.position;
        if (!tp || String(tp).toLowerCase() === 'any') return null;
        return Array.isArray(tp) ? tp.join(',') : String(tp).toUpperCase();
      })(),
      variant: trainerConfig?.variant && ['nlh', 'plo4', 'plo5', 'plo6', 'plo8'].includes(String(trainerConfig.variant).toLowerCase())
        ? String(trainerConfig.variant).toLowerCase()
        : null,
      bettingStructure: trainerConfig?.bettingStructure && ['no_limit', 'pot_limit', 'fixed_limit'].includes(String(trainerConfig.bettingStructure).toLowerCase())
        ? String(trainerConfig.bettingStructure).toLowerCase()
        : null,
      format: trainerConfig?.format && ['cash', 'mtt', 'spins', 'hu', '9max'].includes(String(trainerConfig.format).toLowerCase())
        ? String(trainerConfig.format).toLowerCase()
        : null,
    };
    if (attemptId) reissueBody.attemptId = attemptId;
    const immutableBody = JSON.stringify(reissueBody);
    // TRAINING-REQUEST-CAPS-2: a refusal (429) waits for the time the server names before
    // the same body is sent again, once; a server error keeps the 250 ms / 500 ms tries.
    const response = await sendQuestionReissue(() => {
      if (!isTrainingLeaseActive(requestLease)) {
        throw new Error('The Training session changed while questions were being reissued.');
      }
      return trainingFetch('/api/training/reissue-questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: immutableBody,
      });
    });
    if (!isTrainingLeaseActive(requestLease)) {
      throw new Error('The Training session changed while questions were being reissued.');
    }
    let payload = null;
    try { payload = await response.json(); } catch (_) { /* handled below */ }
    if (!isTrainingLeaseActive(requestLease)) {
      throw new Error('The Training session changed while questions were being reissued.');
    }
    if (response.ok && Array.isArray(payload?.questions) && payload.questions.length > 0) {
      assertSignedTrainingDelivery(payload, sessionIdOverride);
      return payload.questions;
    }
    const lastError = trainingApiResponseError(payload, response, `Question reissue failed (${response.status})`);
    throw lastError || new Error('Question reissue failed.');
  }, [captureTrainingLease, gameId, isTrainingLeaseActive, selectedLevel, trainerConfig, trainingSessionId]);

  const recoverCachedQuestions = useCallback(async (cachedQuestions, effectiveLevel) => {
    if (!Array.isArray(cachedQuestions) || cachedQuestions.length === 0) return null;
    const cachedSessionId = String(cachedQuestions[0]?._gradingContext?.sessionId || '');
    const cachedAttemptId = String(cachedQuestions[0]?._gradingContext?.attemptId || '');
    const cachedSessionKind = String(cachedQuestions[0]?._gradingContext?.sessionKind || '');
    const cachedTargetHands = Number(
      cachedQuestions[0]?._gradingContext?.sessionTargetHands,
    );
    const cachedPayload = {
      success: true,
      sessionId: cachedSessionId,
      attemptId: cachedAttemptId,
      targetHands: cachedTargetHands,
      questions: cachedQuestions,
    };
    assertSignedTrainingDelivery(cachedPayload, cachedSessionId);
    if (cachedSessionKind !== 'campaign') {
      throw new Error('This saved round belongs to a different drill.');
    }
    const sameSession = cachedQuestions.every(
      (question) => String(question?._gradingContext?.sessionId || '') === trainingSessionId,
    );
    // A cached signature predates the current editorial ledger. Revalidate
    // every cached pack on the server, including the same-session fast path.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error('Connect To The Internet To Verify These Questions Before Playing.');
    }
    const recoveredQuestions = await reissueSignedQuestions(
      cachedQuestions,
      cachedSessionId,
      effectiveLevel,
      { sessionKind: cachedSessionKind, attemptId: cachedAttemptId },
    );
    await setOfflineQuestions(
      gameId, effectiveLevel, recoveredQuestions, userId, offlineCacheContract,
    );
    if (sameSession) {
      return { ...cachedPayload, questions: recoveredQuestions, recovered: true };
    }

    // The database binds every persisted decision to the attempt's original
    // client nonce. Adopt that immutable identity and let the delivery effect
    // restart under it; never move cached hands into a newly minted campaign.
    resetAttemptRuntimeRef.current();
    activateFreshTrainingSession('offline-resume', cachedSessionId);
    return {
      ...cachedPayload,
      questions: recoveredQuestions,
      recovered: true,
      adoptedSession: true,
    };
  }, [
    activateFreshTrainingSession,
    gameId,
    offlineCacheContract,
    reissueSignedQuestions,
    trainingSessionId,
    userId,
  ]);

  /**
   * 🚀 BATCH PRE-LOAD ALL QUESTIONS AT ONCE
   * Fetches all 25 questions when game starts
   * No more individual loading - instant question serving
   */
  const preloadAllQuestions = useCallback(async (levelOverride = null) => {
    if (!gameId) return;

    // levelOverride avoids stale-closure fetches when callers change the
    // level state and preload in the same tick (startNextLevel/resetGame)
    const effectiveLevel = levelOverride ?? selectedLevel;
    const requestLease = captureTrainingLease();
    const requestSessionId = requestLease.sessionId;
    if (!isTrainingLeaseActive(requestLease) || trainingSessionId !== requestSessionId) return;
    setLoading(true);
    setError(null);

    const resumeFamily = createDeliveryFamilyKey(gameId, effectiveLevel, trainerConfig);
    const isBoundDrillSession = requiresTenHandBatch(trainerConfig);
    const resume = isBoundDrillSession ? null : readTrainingAttemptResume(trainingAttemptBrowserStorage(), resumeKey, resumeFamily, launchFamily);
    if (resume) {
      if (resume.sessionId !== requestSessionId) {
        activateFreshTrainingSession('browser-resume', resume.sessionId);
        return;
      }
      try {
        const response = await trainingFetch('/api/training/resume-attempt', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ attemptId: resume.attemptId, sessionId: resume.sessionId, gameId }),
        });
        const payload = await response.json();
        if (!isTrainingLeaseActive(requestLease)) return;
        if (!response.ok) throw trainingApiResponseError(payload, response, 'Saved Training could not be loaded.');
        const recoveredLevel = resume.advancedFamilyKey ? payload.level : effectiveLevel;
        if (resume.advancedFamilyKey && (!Number.isInteger(recoveredLevel) || recoveredLevel <= effectiveLevel
          || recoveredLevel > TOTAL_LEVELS
          || createDeliveryFamilyKey(gameId, recoveredLevel, trainerConfig) !== resume.advancedFamilyKey)) {
          throw new Error('The saved Training level does not match this launch.');
        }
        const saved = projectTrainingAttemptResume(payload, { ...resume, gameId, level: recoveredLevel });
        if (saved.state === 'open') assertSignedTrainingDelivery(payload, requestSessionId, resume);
        let recoveredStreet = null;
        if (saved.continuation && (saved.continuation.hasPendingSlot || (trainerConfig?.gameMode || 'full') === 'full')) {
          const hand = restoreScoredTrainingStreet(saved, resume, assertSignedTrainingDelivery);
          const parentContext = hand.currentQuestion._gradingContext;
          const response = await requestNextTrainingStreet(parentContext);
          const next = await response.json();
          if (!isTrainingLeaseActive(requestLease)) return;
          if (response.ok && next.question) {
            assertSignedTrainingDelivery({ ...next, targetHands: saved.targetHands }, requestSessionId, {
              attemptId: resume.attemptId, handOrdinal: saved.answeredHands, decisionOrdinal: parentContext.decisionOrdinal + 1,
            });
            if (next.question._gradingContext.practiceOnly !== payload.practiceOnly
              || next.question._gradingContext.sessionKind !== payload.sessionKind) {
              throw new Error('Training returned a different saved hand.');
            }
            hand.applyServerContinuation(next);
            recoveredStreet = hand;
          } else if (response.status === 404 && next.code === 'TRAINING_CONTINUATION_SOLVER_MISS'
            && !saved.continuation.hasPendingSlot) {
            hand.finishAtSolverBoundary(next.code);
          } else {
            throw trainingApiResponseError(next, response, 'The saved street could not be reopened.');
          }
        }
        let completion = null;
        if (saved.state !== 'open' || (!recoveredStreet && saved.answeredHands === saved.targetHands)) {
          completion = saved.state === 'complete' && payload.completion?.hasResults
            ? payload.completion
            : await completeResumedAttemptRef.current(resume.attemptId, requestLease, recoveredLevel);
        }
        if (!isTrainingLeaseActive(requestLease)) return;
        if (recoveredLevel !== effectiveLevel) {
          // The authenticated owner-bound attempt verified this level. Adopt
          // its delivery contract without issuing or completing another attempt.
          loadedSessionConfigContractRef.current = resume.advancedFamilyKey;
          loadedDeliveryContractRef.current = createDeliveryContractKey(gameId, requestSessionId, trainerConfig, recoveredLevel);
          pendingSessionConfigContractRef.current = null;
          setSelectedLevel(recoveredLevel);
          setLevel(recoveredLevel);
        }
        mistakeQuestionsRef.current = saved.answers
          .map((answer) => trainingReplayQuestion(answer, resume.attemptId)).filter(Boolean);
        resetResumedScore();
        for (const answer of saved.answers) {
          recordResumedMove({
            classification: answer.classification,
            evLoss: answer.evLoss,
            isRealData: answer.evLossMeasured,
            frequencyDiff: answer.solverVerified
              ? Math.max(0, Number(answer.optimalFrequency) - Number(answer.selectedFrequency)) : 0,
            handData: {
              handId: `q_${recoveredLevel}_${answer.handOrdinal}`,
              handOrdinal: answer.handOrdinal,
              isCorrect: answer.isCorrect,
              questionId: answer.questionId,
              action: answer.answerId,
              street: answer.street,
              spotType: answer.spotType,
              heroPosition: answer.heroPosition,
              villainPosition: answer.villainPosition,
              solverVerified: answer.solverVerified,
              evLossMeasured: answer.evLossMeasured,
            },
          });
        }
        setCorrectCount(completion ? Number(completion.correct) || 0 : saved.correct);
        setStreak(saved.streak);
        setBestStreak(saved.bestStreak);
        setEffectiveQuestionsPerLevel(saved.targetHands);
        setQuestionNumber(recoveredStreet ? saved.answeredHands : Math.min(saved.targetHands, saved.answeredHands + 1));
        if (completion) {
          setRestoredResults(saved.state === 'complete');
          if (saved.state === 'complete' && payload.completion?.hasResults) {
            setMasteryStatus(trainingLevelResult(completion, recoveredLevel));
          }
          setDiamondsEarned(Number(completion.diamondsEarned) || 0);
          setDiamondDailyCapReached(trainingDailyCapNotice(trainingAttemptBrowserStorage(), resumeKey, resume, completion));
          setGameComplete(true);
        } else {
          setPreloadedQuestions([...Array(saved.answeredHands).fill(null), ...saved.questions]);
          setPreloadComplete(true);
          if (recoveredStreet) {
            multiStreetHandRef.current = recoveredStreet;
            setIsMultiStreetActive(true);
            setCurrentStreet(recoveredStreet.currentStreet);
            setCurrentQuestion(recoveredStreet.currentQuestion);
            questionActivatedAtRef.current = Date.now();
          } else {
            activateNewTrainingQuestion(saved.questions[0]);
          }
        }
      } catch (resumeError) {
        if (isTrainingLeaseActive(requestLease)) {
          setError(resumeError instanceof Error ? resumeError : 'Saved Training could not be loaded.');
        }
      } finally {
        if (isTrainingLeaseActive(requestLease)) setLoading(false);
      }
      return;
    }

    try {
      // Linked solver node (Play Full Hand / Flip Seat), Auto-Adaptive Leak-Weighted
      // mode, or HMAC-signed Custom Drill Pack route directly through /api/training/get-question
      // so batch-preload cannot silently override them with a generic campaign pool.
      const spInit = typeof window !== 'undefined' && window.location?.search
        ? new URLSearchParams(window.location.search)
        : null;
      const activeArtId = trainerConfig?.artifactId || spInit?.get('artifactId') || null;
      const activeStudyMode = String(trainerConfig?.studyMode || spInit?.get('mode') || '').toLowerCase();
      const rawInitPack = trainerConfig?.drillPackToken || spInit?.get('pack') || '';
      const activeSignedPack = rawInitPack && !String(rawInitPack).startsWith('sp1.') ? rawInitPack : null;
      if (
        !isBoundDrillSession
        && !isCustomTrainerConfig(trainerConfig)
        && ((activeArtId && consumedArtifactIdRef.current !== activeArtId) || activeStudyMode === 'adaptive' || activeSignedPack)
      ) {
        await fetchSingleQuestion(effectiveLevel, 1);
        return;
      }

      let apiUrl;
      let params;

      if (isCustomTrainerConfig(trainerConfig)) {
        // CUSTOM TRAINER MODE — use custom-train API with detailed config
        params = new URLSearchParams({
          gameId,
          gameType: trainerConfig.gameType || 'cash',
          stackDepth: (trainerConfig.stackDepth || 100).toString(),
          count: ([10, 25, 50, 100].includes(Number(trainerConfig.questionsCount)) ? Number(trainerConfig.questionsCount) : 25).toString(),
          level: effectiveLevel.toString(),
          difficulty: resolveDeliveryDifficulty(trainerConfig),
          sessionId: trainingSessionId,
          gameMode: trainerConfig.gameMode || 'full',
          handSelection: trainerConfig.handSelection || 'all',
        });
        if (trainerConfig.position && trainerConfig.position !== 'any') {
          params.set('position', trainerConfig.position);
        }
        if (trainerConfig.villainPosition) {
          params.set('villainPosition', trainerConfig.villainPosition);
        }
        if (trainerConfig.actionScenario) {
          params.set('actionScenario', trainerConfig.actionScenario);
        }
        const customTargetStreet = trainerConfig.targetStreet || trainerConfig.street;
        if (customTargetStreet) {
          params.set('street', customTargetStreet);
        }
        if (trainerConfig.handClass) {
          params.set('handClass', trainerConfig.handClass);
        }
        // GTOW parity #8 — board-texture targeting. TrainerConfigModal has
        // offered a Board Texture row (Dry Rainbow / Monotone / Two-Tone /
        // Paired / Connected / Broadway) since it shipped, and the value was
        // collected, stored on trainerConfig and then dropped right here: it
        // was the one config field never forwarded to the API, so picking
        // "Monotone" trained you on exactly the same boards as picking
        // nothing. The modal already normalises 'any' to null, so a plain
        // truthiness check is the whole guard needed.
        if (trainerConfig.boardTexture) {
          params.set('boardTexture', trainerConfig.boardTexture);
        }
        if (trainerConfig.spotType) {
          params.set('spotType', trainerConfig.spotType);
        }
        if (trainerConfig.variant && ['nlh', 'plo4', 'plo5', 'plo6', 'plo8'].includes(String(trainerConfig.variant).toLowerCase())) {
          params.set('variant', String(trainerConfig.variant).toLowerCase());
        }
        if (trainerConfig.bettingStructure && ['no_limit', 'pot_limit', 'fixed_limit'].includes(String(trainerConfig.bettingStructure).toLowerCase())) {
          params.set('bettingStructure', String(trainerConfig.bettingStructure).toLowerCase());
        }
        if (trainerConfig.format && ['cash', 'mtt', 'spins', 'hu', '9max'].includes(String(trainerConfig.format).toLowerCase())) {
          params.set('format', String(trainerConfig.format).toLowerCase());
        }
        apiUrl = `/api/training/custom-train?${params}`;
      } else {
        // STANDARD MODE — use batch-preload
        params = new URLSearchParams({
          gameId,
          level: effectiveLevel.toString(),
          // State may still contain the previous round's target during a config change.
          count: String(isBoundDrillSession ? 10 : trainerConfig?.questionsCount || QUESTIONS_PER_LEVEL),
          sessionId: trainingSessionId,
          gameMode: trainerConfig?.gameMode || 'full',
          handSelection: trainerConfig?.handSelection || 'all',
        });

        // ═══ PHASE 15: Pass weak-spot targeting hints if available ═══
        const weakSpots = getWeakSpots();
        if (weakSpots.length > 0) {
          // Extract the weakest positions and streets
          const weakPositions = [...new Set(weakSpots.map((s) => s.position))].slice(0, 3);
          if (weakPositions.length > 0) {
            params.set('targetPositions', weakPositions.join(','));
          }
          // If the top weak spot has a clear street pattern, target that
          if (weakSpots[0].street && weakSpots[0].mistakeRate >= 0.5) {
            params.set('targetStreet', weakSpots[0].street);
          }
        }

        // Session configuration is authoritative. Reading localStorage here
        // raced the Arena's persistence effect, so the first question after a
        // Hub launch could be generated for the previous difficulty.
        params.set('difficulty', resolveDeliveryDifficulty(trainerConfig));
        if (trainerConfig?.targetStreet) {
          params.set('targetStreet', trainerConfig.targetStreet);
          params.set('gameMode', 'street');
        }
        const explicitTargetPosition = trainerConfig?.targetPositions || trainerConfig?.position || trainerConfig?.heroPosition;
        if (explicitTargetPosition && String(explicitTargetPosition).toLowerCase() !== 'any') {
          params.set(
            'targetPositions',
            Array.isArray(explicitTargetPosition)
              ? explicitTargetPosition.join(',')
              : String(explicitTargetPosition).toUpperCase(),
          );
        }
        if (trainerConfig?.variant && ['nlh', 'plo4', 'plo5', 'plo6', 'plo8'].includes(String(trainerConfig.variant).toLowerCase())) {
          params.set('variant', String(trainerConfig.variant).toLowerCase());
        }
        if (trainerConfig?.bettingStructure && ['no_limit', 'pot_limit', 'fixed_limit'].includes(String(trainerConfig.bettingStructure).toLowerCase())) {
          params.set('bettingStructure', String(trainerConfig.bettingStructure).toLowerCase());
        }
        if (trainerConfig?.format && ['cash', 'mtt', 'spins', 'hu', '9max'].includes(String(trainerConfig.format).toLowerCase())) {
          params.set('format', String(trainerConfig.format).toLowerCase());
        }
        if (trainerConfig?.duelToken && typeof trainerConfig.duelToken === 'string') {
          params.set('duelToken', trainerConfig.duelToken.trim());
        }
        if (trainerConfig?.duelRole) {
          params.set('duelRole', trainerConfig.duelRole);
        }
        if (trainerConfig?.syncedHandId && typeof trainerConfig.syncedHandId === 'string') {
          params.set('syncedHandId', trainerConfig.syncedHandId.trim());
        }

        apiUrl = `/api/training/batch-preload?${params}`;
      }

      let data;
      let response = null;
      const isCatalogPresetDefault = trainerConfig?.configType === 'catalog-preset'
        && (!trainerConfig?.variant || trainerConfig.variant === 'nlh')
        && (!trainerConfig?.bettingStructure || trainerConfig.bettingStructure === 'no_limit');
      const isStandardSession = !isCustomTrainerConfig(trainerConfig)
        && !isBoundDrillSession
        && !trainerConfig?.artifactId
        && !trainerConfig?.studyMode
        && !trainerConfig?.drillPackToken
        && !trainerConfig?.targetStreet
        && !trainerConfig?.targetPositions
        && (!trainerConfig?.bettingStructure || isCatalogPresetDefault)
        && (!trainerConfig?.format || isCatalogPresetDefault)
        && (!trainerConfig?.variant || trainerConfig.variant === 'nlh');
      const browserIsOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

      if (isStandardSession && browserIsOffline) {
        const cachedQuestions = await getOfflineQuestions(
          gameId,
          effectiveLevel,
          userId,
          offlineCacheContract,
        );
        if (!isTrainingLeaseActive(requestLease)) return;
        if (cachedQuestions.length > 0) {
          data = await recoverCachedQuestions(cachedQuestions, effectiveLevel);
          if (!isTrainingLeaseActive(requestLease)) return;
        }
      }

      if (!data) {
        // A short upstream interruption must not demote a full session to the
        // single-question fallback. That fallback intentionally requests one
        // hand at a time and cannot preserve the batch's bounded completion
        // target. Retry only transient responses; auth/contract failures still
        // fail closed immediately and use the existing recovery path below.
        // TRAINING-REQUEST-CAPS-2: a refusal (429) is not transient inside its window. It
        // waits for the time the server names, once, and is then sent again.
        const leaseEnded = new Error('The Training session changed while questions were loading.');
        try {
          response = await sendQuestionPreload(() => {
            if (!isTrainingLeaseActive(requestLease)) throw leaseEnded;
            return trainingFetch(apiUrl);
          });
        } catch (preloadError) {
          if (preloadError === leaseEnded) return;
          throw preloadError;
        }
        if (!isTrainingLeaseActive(requestLease)) return;

        // Safe JSON parsing to prevent Unexpected Token '<' HTML crash
        const textResponse = await response.text();
        if (!isTrainingLeaseActive(requestLease)) return;
        try {
          data = JSON.parse(textResponse);
        } catch (e) {
          console.warn('[GTOTrainer] Non-JSON response:', textResponse.substring(0, 100));
          if (response.status === 401) throw new Error('Auth required');
          throw new Error(`Server error (${response.status})`);
        }
      }

      if ((response && !response.ok) || !data.questions || data.questions.length === 0) {
        const responseError = trainingApiResponseError(
          data,
          response,
          isStandardSession
            ? 'Training questions could not be delivered.'
            : 'Custom Training questions could not be delivered.',
        );
        if (RECOVERABLE_ATTEMPT_START_CODES.has(responseError.code)
          || responseError.code === 'TRAINING_QUESTION_REVIEW_REQUIRED') throw responseError;
        if (!isStandardSession || isBoundDrillSession) {
          throw responseError;
        }
        console.warn('[GTOTrainer] Pre-load failed, using single-question mode');
        setPreloadComplete(false);
        setLoading(false);
        if (!isTrainingLeaseActive(requestLease)) return;
        return fetchSingleQuestion(effectiveLevel, questionNumber);
      }

      if (!isTrainingLeaseActive(requestLease)) return;
      assertSignedTrainingDelivery(data, trainingSessionId);

      if (isBoundDrillSession && (data.sessionKind !== 'custom' || Number(data.targetHands) !== 10
        || data.questions[0]?._gradingContext?.sessionKind !== 'custom')) {
        throw new Error('This drill requires a signed 10-question round.');
      }
      if (trainerConfig?.syncedHandId && (
        data.syncedHand?.participantVerified !== true
        || data.syncedHand.handId !== trainerConfig.syncedHandId
        || data.syncedHand.sessionId !== trainingSessionId
        || data.syncedHand.gameId !== gameId
      )) {
        throw new Error('Unable to verify this hand for this session.');
      }
      if (trainerConfig?.syncedHandId && typeof window !== 'undefined') {
        try {
          window.dispatchEvent(new CustomEvent('sp-training-synced-hand', { detail: data.syncedHand }));
        } catch (_) { /* ignore custom event error */ }
      }

      if (isStandardSession) {
        if (!isTrainingLeaseActive(requestLease)) return;
        await setOfflineQuestions(
          gameId,
          effectiveLevel,
          data.questions,
          userId,
          offlineCacheContract,
        );
        if (!isTrainingLeaseActive(requestLease)) return;
      }

      // Hand/street selection was already applied before this immutable
      // attempt was signed. Validate the visible street only; never filter the
      // blind DTO and redefine the server-owned target.
      const selected = applyStreetFilter(
        data.questions,
        trainerConfig?.gameMode,
        trainerConfig?.targetStreet
      );
      if (selected.length === 0) {
        throw new Error(`No ${trainerConfig.targetStreet} questions are available for this game.`);
      }
      if (selected.length !== data.questions.length) {
        throw new Error('The signed Training attempt changed size in the browser.');
      }
      const signedTargetHands = Number(data.targetHands);
      if (!Number.isInteger(signedTargetHands) || selected.length !== signedTargetHands) {
        throw new Error('The signed Training attempt does not contain its complete hand target.');
      }

      terminalRecoveryBudgetRef.current = {
        familyKey: createDeliveryFamilyKey(gameId, effectiveLevel, trainerConfig),
        used: false,
      };

      if (data.sessionKind === 'campaign' && !selected[0]?._gradingContext?.practiceOnly) {
        rememberTrainingAttempt(trainingAttemptBrowserStorage(), resumeKey, resumeFamily, data, launchFamily);
      }
      setPreloadedQuestions(selected);
      setPreloadComplete(true);
      // The API has already applied the requested difficulty and signed the
      // exact displayed shape. Never rewrite its answer vocabulary here.
      activateNewTrainingQuestion(selected[0]);

      // The signed attempt owns its exact target (20/25/30 for campaign,
      // configured count for custom). The UI and completion gate must use the
      // delivered target in both directions, not only cap short responses.
      if (signedTargetHands !== effectiveQuestionsPerLevel) {
        console.warn(
          `[GTOTrainer] Signed attempt target is ${signedTargetHands} questions (was ${effectiveQuestionsPerLevel})`
        );
        setEffectiveQuestionsPerLevel(signedTargetHands);
      }

      setLoading(false);
    } catch (err) {
      if (!isTrainingLeaseActive(requestLease)) return;
      console.warn('[GTOTrainer] Pre-load error:', err);
      if (RECOVERABLE_ATTEMPT_START_CODES.has(err?.code)) {
        recoverTerminalAttempt(err, effectiveLevel, requestLease);
        return;
      }
      // Editorial rejection is terminal for this load. Do not revive a cached
      // question or silently switch endpoints after the server withheld it.
      if (err?.code === 'TRAINING_QUESTION_REVIEW_REQUIRED') {
        setPreloadComplete(false);
        setLoading(false);
        setError(err);
        return;
      }
      // A missing or refused hand reference must not adopt an unrelated
      // attempt from the same game's campaign cache.
      if (!isBoundDrillSession && !isCustomTrainerConfig(trainerConfig)) {
        const cachedQuestions = await getOfflineQuestions(
          gameId,
          effectiveLevel,
          userId,
          offlineCacheContract,
        );
        if (!isTrainingLeaseActive(requestLease)) return;
        if (cachedQuestions.length > 0) {
          try {
            const recovered = await recoverCachedQuestions(cachedQuestions, effectiveLevel);
            if (!isTrainingLeaseActive(requestLease)) return;
            const selected = applyStreetFilter(
              recovered.questions,
              trainerConfig?.gameMode,
              trainerConfig?.targetStreet,
            );
            const recoveredTargetHands = Number(
              selected[0]?._gradingContext?.sessionTargetHands,
            );
            if (
              selected.length > 0
              && Number.isInteger(recoveredTargetHands)
              && selected.length === recoveredTargetHands
            ) {
              setPreloadedQuestions(selected);
              setPreloadComplete(true);
              activateNewTrainingQuestion(selected[0]);
              setEffectiveQuestionsPerLevel(recoveredTargetHands);
              setLoading(false);
              return;
            }
            throw new Error('A partial offline attempt cannot be resumed.');
          } catch (cacheContractError) {
            if (cacheContractError?.code === 'TRAINING_QUESTION_REVIEW_REQUIRED') {
              setPreloadComplete(false);
              setLoading(false);
              setError(cacheContractError);
              return;
            }
            console.warn('[GTOTrainer] Ignoring unsigned offline cache:', cacheContractError.message);
          }
        }
      }
      if (!isTrainingLeaseActive(requestLease)) return;
      setPreloadComplete(false);
      setLoading(false);
      if (isBoundDrillSession || isCustomTrainerConfig(trainerConfig)) {
        setError(err?.message || 'Training questions could not be delivered.');
        return;
      }
      return fetchSingleQuestion(effectiveLevel, questionNumber);
    }
  }, [
    gameId,
    selectedLevel,
    trainerConfig,
    effectiveQuestionsPerLevel,
    fetchSingleQuestion,
    offlineCacheContract,
    recordResumedMove,
    resetResumedScore,
    launchFamily,
    resumeKey,
    recoverCachedQuestions,
    resolveDifficultyMode,
    getWeakSpots,
    trainingSessionId,
    userId,
    activateFreshTrainingSession,
    activateNewTrainingQuestion,
    captureTrainingLease,
    isTrainingLeaseActive,
    recoverTerminalAttempt,
  ]);

  /**
   * Derive the spot type from scenario context
   * e.g., 'facing_cbet', 'open_raise', '3bet_defense', 'check_raise', etc.
   */
  const deriveSpotType = useCallback((scenario) => {
    if (!scenario) return 'unknown';
    // 2026-07-19 AUDIT FIX (E2E defect D4b): scenario.context sometimes
    // arrives as a non-string (object) — calling .toLowerCase() threw an
    // unhandled TypeError repeatedly during live play. Coerce defensively.
    const ctx = (typeof scenario.context === 'string' ? scenario.context : '').toLowerCase();
    const title = (typeof scenario.title === 'string' ? scenario.title : '').toLowerCase();
    const combined = ctx + ' ' + title;

    if (combined.includes('3-bet') || combined.includes('3bet')) return '3bet_defense';
    if (combined.includes('4-bet') || combined.includes('4bet')) return '4bet_pot';
    if (
      combined.includes('c-bet') ||
      combined.includes('cbet') ||
      combined.includes('continuation')
    )
      return 'facing_cbet';
    if (
      combined.includes('check-raise') ||
      combined.includes('checkraise') ||
      combined.includes('check raise')
    )
      return 'check_raise';
    if (combined.includes('donk')) return 'donk_bet';
    if (combined.includes('squeeze')) return 'squeeze';
    if (combined.includes('open') || combined.includes('raise first')) return 'open_raise';
    if (combined.includes('blind') && combined.includes('defend')) return 'blind_defense';
    // Infer from position
    const hero = scenario.heroPosition || '';
    if (hero === 'BB') return 'bb_defense';
    if (hero === 'SB') return 'sb_play';
    if (hero === 'BTN') return 'btn_play';
    return 'general';
  }, []);

  /**
   * Update weak-spot map with a new data point
   */
  const updateWeakSpotMap = useCallback((position, street, spotType, classification) => {
    const map = weakSpotMapRef.current;
    const key = `${position}_${street}_${spotType}`;
    if (!map[key]) {
      map[key] = { total: 0, mistakes: 0, position, street, spotType };
    }
    map[key].total++;
    if (MISTAKE_CLASSES.includes((classification || '').toLowerCase())) {
      map[key].mistakes++;
    }
  }, []);

  /**
   * Record answer to API (for no-repeat tracking + weak-spot metadata)
   */
  const recordAnswer = useCallback(
    async (submission) => {
      if (!userId || !gameId) {
        return {
          ok: false,
          error: 'Sign in again before this answer can be graded and credited.',
        };
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return { ok: false, error: 'Reconnect and retry this answer. Offline hands cannot be graded or credited.' };
      }

      const { questionId, selectedAnswer } = submission;
      const submissionPayload = {
        userId,
        gameId,
        questionId,
        policyChecksum: submission.policyChecksum || null,
        submissionId: submission.submissionId,
        sessionId: submission.sessionId,
        attemptId: submission.attemptId,
        snapshotKey: submission.snapshotKey,
        sessionKind: submission.sessionKind,
        sessionTargetHands: submission.sessionTargetHands,
        handOrdinal: submission.handOrdinal,
        decisionOrdinal: submission.decisionOrdinal,
        countsTowardCompletion: submission.countsTowardCompletion,
        practiceOnly: submission.practiceOnly,
        gradingReceipt: submission.gradingReceipt,
        selectedAnswer,
        gradingMode: submission.gradingMode,
        rng: submission.rng,
        variant: submission.variant || trainerConfig?.variant || null,
        bettingStructure: submission.bettingStructure || trainerConfig?.bettingStructure || null,
        format: submission.format || trainerConfig?.format || null,
        timeSpentMs: Number.isFinite(Number(submission.timeSpentMs))
          ? Math.max(50, Math.round(Number(submission.timeSpentMs)))
          : null,
        ...(Number.isFinite(Number(submission.confidencePct))
          ? { confidencePct: Math.min(100, Math.max(0, Math.round(Number(submission.confidencePct)))) }
          : {}),
      };
      let lastNetworkFailure = false;
      try {
        // TRAINING-REQUEST-CAPS-1: the same signed body is sent every time. A refusal (429)
        // waits for the server's Retry-After before it is sent again; a server error or a
        // dropped connection keeps the short 250 ms / 500 ms retries.
        const requestInit = {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            userId,
            gameId,
            questionId,
            policyChecksum: submission.policyChecksum || null,
            submissionId: submission.submissionId,
            sessionId: submission.sessionId,
            attemptId: submission.attemptId,
            snapshotKey: submission.snapshotKey,
            sessionKind: submission.sessionKind,
            sessionTargetHands: submission.sessionTargetHands,
            handOrdinal: submission.handOrdinal,
            decisionOrdinal: submission.decisionOrdinal,
            countsTowardCompletion: submission.countsTowardCompletion,
            practiceOnly: submission.practiceOnly,
            gradingReceipt: submission.gradingReceipt,
            selectedAnswer,
            gradingMode: submission.gradingMode,
            rng: submission.rng,
            variant: submissionPayload.variant,
            bettingStructure: submissionPayload.bettingStructure,
            format: submissionPayload.format,
            timeSpentMs: submissionPayload.timeSpentMs,
            ...(submissionPayload.confidencePct !== undefined
              ? { confidencePct: submissionPayload.confidencePct }
              : {}),
          }),
        };
        let response;
        try {
          response = await sendAnswerRecording(
            () => trainingFetch('/api/training/record-question', requestInit),
            { retryNetworkErrors: true },
          );
        } catch (networkErr) {
          lastNetworkFailure = true;
          throw networkErr;
        }
        if (response.ok) {
          const payload = await response.json().catch(() => ({}));
          assertRecordedAnswerAcknowledgement(payload, submission);
          const serverEvidence = payload?.evidence || null;
          if (!serverEvidence || !payload?.feedback || typeof serverEvidence.isCorrect !== 'boolean') {
            throw new Error('The Training server did not return an authoritative verdict and feedback reveal.');
          }
          void flushFailedAnswerOutbox(trainingFetch, userId).then((flushedRes) => {
            if (flushedRes && typeof flushedRes.remaining === 'number') {
              setOutboxPendingCount(flushedRes.remaining);
            }
          });
          if (userId) {
            void import('../lib/meta/activation')
              .then((m) => m.reportMetaActivation({
                eventName: 'FirstHandPlayed',
                userId,
                customData: { source: 'gto_trainer', game_id: gameId || undefined },
              }))
              .catch(() => {});
          }
          return {
            ok: true,
            evidence: serverEvidence,
            feedback: payload.feedback,
            idempotentReplay: payload.idempotentReplay === true,
          };
        }

        let detail = '';
        let code = '';
        try {
          const payload = await response.json();
          detail = payload?.error || '';
          code = payload?.code || '';
        } catch (_) { /* response may be empty */ }
        if (response.status === 409 && [
          'TRAINING_QUESTION_REFRESH_REQUIRED',
          'TRAINING_GRADING_RECEIPT_EXPIRED',
          'TRAINING_GRADING_RECEIPT_QUESTION_CHANGED',
        ].includes(code)) {
          return { ok: false, refreshRequired: true, error: detail };
        }
        if (response.status === 429 || response.status >= 500) lastNetworkFailure = true;
        throw new Error(detail || `Answer persistence failed (${response.status})`);
      } catch (err) {
        if (lastNetworkFailure && userId) {
          const nextOutbox = enqueueFailedAnswerOutbox(submissionPayload, userId);
          setOutboxPendingCount(nextOutbox.length);
        }
        console.warn('[Training] Answer evidence was not persisted:', err?.message || err);
        return { ok: false, error: err?.message || 'Answer persistence failed' };
      }
    },
    [userId, gameId, selectedLevel, trainerConfig?.variant, trainerConfig?.bettingStructure, trainerConfig?.format]
  );

  const isPendingAnswerEntryActive = useCallback((entry) => Boolean(
    entry
    && pendingAnswerPersistenceRef.current === entry
    && isTrainingLeaseActive(entry.lease)
    && String(entry.submission?.sessionId || '') === String(trainingSessionIdRef.current || '')
  ), [isTrainingLeaseActive]);

  const persistPendingAnswer = useCallback(async (entry, { retry = false } = {}) => {
    if (!entry) return { ok: true };
    if (!isPendingAnswerEntryActive(entry)) return { ok: false, stale: true };
    if (entry.inFlight && entry.promise) return entry.promise;
    if (entry.result?.ok) return entry.result;

    entry.inFlight = true;
    setAnswerSavePending(true);
    if (retry) setAnswerSaveError(null);
    entry.promise = recordAnswer(entry.submission)
      .then(async (result) => {
        entry.result = result;
        if (!isPendingAnswerEntryActive(entry)) return { ...result, stale: true };
        setAnswerSavePending(false);
        if (result?.ok) {
          lastJourneyAnswerRef.current = { sessionId: trainingSessionIdRef.current, at: Date.now() };
          recordTrainingJourney(gameId, normalizedExternalSessionId, 'answer-saved');
          if (!entry.finalized && typeof entry.onPersisted === 'function') {
            entry.onPersisted(result);
            entry.finalized = true;
          }
          if (!isPendingAnswerEntryActive(entry)) return { ...result, stale: true };
          await consumeOfflineQuestion(
            gameId,
            selectedLevel,
            entry.submission.questionId,
            userId,
            offlineCacheContract,
          ).catch((cacheError) => {
            console.warn('[Training] Submitted question cache cleanup failed:', cacheError?.message || cacheError);
          });
          if (!isPendingAnswerEntryActive(entry)) return { ...result, stale: true };
          setAnswerSaveRequiresRefresh(false);
          setAnswerSaveError(null);
        }
        else if (result?.refreshRequired) {
          refreshRequiredQuestionIdsRef.current.add(String(entry.submission?.questionId || ''));
          setPreloadComplete(false);
          console.warn('[Training] Canonical question expired; a fresh hand will load on Next.');
          setAnswerSaveRequiresRefresh(true);
          setAnswerSaveError(
            result?.error || 'This signed hand expired before it could be graded. Load a fresh hand.'
          );
        } else {
          setAnswerSaveRequiresRefresh(false);
          setAnswerSaveError(result?.error || 'Your answer could not be saved.');
        }
        return result;
      })
      .catch((error) => {
        const result = { ok: false, error: error?.message || 'The saved answer could not be rendered.' };
        entry.result = result;
        if (!isPendingAnswerEntryActive(entry)) return { ...result, stale: true };
        setAnswerSavePending(false);
        setAnswerSaveError(result.error);
        return result;
      })
      .finally(() => {
        entry.inFlight = false;
      });
    return entry.promise;
  }, [gameId, isPendingAnswerEntryActive, normalizedExternalSessionId, offlineCacheContract, recordAnswer, selectedLevel, userId]);

  const retryAnswerPersistence = useCallback(async () => {
    const entry = pendingAnswerPersistenceRef.current;
    if (!entry || !isPendingAnswerEntryActive(entry)) return false;
    if (entry.result?.ok) return true;
    if (entry.result?.refreshRequired) {
      if (entry.refreshing) return false;
      entry.refreshing = true;
      setAnswerSavePending(true);
      try {
        const replacement = await fetchSingleQuestion(selectedLevel, questionNumber, { throwOnError: true });
        if (!replacement || !isPendingAnswerEntryActive(entry)) return false;
        setShowFeedback(false);
        setLastGTOFrequencies(null);
        refreshRequiredQuestionIdsRef.current.delete(String(entry.submission?.questionId || ''));
        setAnswerSavePending(false);
        pendingAnswerPersistenceRef.current = null;
        setAnswerSaveRequiresRefresh(false);
        setAnswerSaveError(null);
        return true;
      } catch (refreshError) {
        if (!isPendingAnswerEntryActive(entry)) return false;
        // Keep the expired entry as a recovery token so the same visible
        // button can retry loading a replacement after a transient failure.
        setAnswerSaveRequiresRefresh(true);
        setAnswerSaveError(
          refreshError?.message || 'A fresh Training hand could not be loaded. Try again.'
        );
        return false;
      } finally {
        entry.refreshing = false;
        if (isPendingAnswerEntryActive(entry)) setAnswerSavePending(false);
      }
    }
    const result = await persistPendingAnswer(entry, { retry: true });
    return result?.ok === true && result?.stale !== true;
  }, [fetchSingleQuestion, isPendingAnswerEntryActive, persistPendingAnswer, questionNumber, selectedLevel]);

  /**
   * Submit answer and show feedback
   */
  const submitAnswer = useCallback(
    async (selectedOptionId, meta) => {
      if (!currentQuestion || showFeedback) return;
      const publicQuestion = currentQuestion;
      const options = publicQuestion.options || [];
      const scenario = publicQuestion.scenario || {};
      const selectedText = options.find((o) => o.id === selectedOptionId)?.text || selectedOptionId;

      if (Number(publicQuestion?._retryCount) > 0 && publicQuestion?.correctAnswer) {
        const retryCorrectAnswer = publicQuestion.correctAnswer;
        const rawRetryFrequencies = publicQuestion.gtoFrequencies || publicQuestion.frequencies || lastGTOFrequencies || {};
        const numericValues = Object.values(rawRetryFrequencies).map(Number).filter(Number.isFinite);
        const maxRawFreq = numericValues.length > 0 ? Math.max(...numericValues) : 0;
        const isUnitScale = maxRawFreq > 0 && maxRawFreq <= 1.0001;
        const retryFrequencies = {};
        for (const [k, v] of Object.entries(rawRetryFrequencies)) {
          const num = Number(v);
          retryFrequencies[k] = Number.isFinite(num) ? (isUnitScale ? Math.round(num * 1000) / 10 : num) : 0;
        }
        const selectedFreq = Number(retryFrequencies?.[selectedOptionId]);
        const optimalFreq = Number(retryFrequencies?.[retryCorrectAnswer]);
        const isRetryCorrect = String(selectedOptionId) === String(retryCorrectAnswer)
          || (Number.isFinite(selectedFreq) && Number.isFinite(optimalFreq) && optimalFreq > 0 && selectedFreq >= optimalFreq - 0.5);
        const retryClassification = isRetryCorrect
          ? 'best'
          : (Number.isFinite(selectedFreq) && selectedFreq >= 20 ? 'inaccuracy' : 'wrong');
        const retryActionEvs = publicQuestion.actionEVs || publicQuestion?.evData?.actionEVs || null;
        const retryEvLoss = isRetryCorrect
          ? 0
          : (retryActionEvs && Number.isFinite(Number(retryActionEvs[retryCorrectAnswer])) && Number.isFinite(Number(retryActionEvs[selectedOptionId]))
              ? Math.max(0, Number((Number(retryActionEvs[retryCorrectAnswer]) - Number(retryActionEvs[selectedOptionId])).toFixed(2)))
              : null);
        setLastMoveClassification(retryClassification);
        setLastEVLoss(retryEvLoss);
        setLastEVLossMeasured(retryEvLoss !== null);
        setLastGTOFrequencies(retryFrequencies);
        setFeedbackResult(isRetryCorrect ? 'correct' : 'wrong');
        if (publicQuestion.explanation) setExplanation(publicQuestion.explanation);
        setShowFeedback(true);
        setLastSelectedAction(selectedOptionId);
        setCurrentQuestion((active) => active?.id === publicQuestion.id
          ? { ...active, selectedAnswer: selectedOptionId } : active);
        try {
          trainingSounds.play(isRetryCorrect ? 'correct' : 'incorrect');
        } catch (_) { /* non-critical audio */ }
        return;
      }

      const retained = pendingAnswerPersistenceRef.current;
      if (submitAnswerInFlightRef.current || (retained && (
        !retained.result?.ok || retained.submission.submissionId === publicQuestion._gradingContext?.submissionId
      ))) return;
      if (!userId) {
        setAnswerSaveError('Sign in again before this answer can be graded and credited.');
        return;
      }

      const gradingContext = publicQuestion?._gradingContext || null;
      if (
        !gradingContext?.receipt
        || !gradingContext?.submissionId
        || !gradingContext?.sessionId
        || !gradingContext?.attemptId
        || !gradingContext?.snapshotKey
        || !gradingContext?.sessionKind
        || !Number.isInteger(Number(gradingContext?.sessionTargetHands))
        || !Number.isInteger(Number(gradingContext?.handOrdinal))
        || !Number.isInteger(Number(gradingContext?.decisionOrdinal))
        || !/^[0-9a-f]{64}$/i.test(String(publicQuestion?.policyChecksum || ''))
      ) {
        setAnswerSaveError('This hand is missing its secure grading receipt. Reload the Arena.');
        return;
      }
      const submittedRng = gradingContext?.solverEvidenceAvailable === true
        && meta?.rngMode
        && Number.isInteger(Number(meta?.rngRoll))
        ? {
            roll: Number(meta?.rngRoll),
            mode: meta?.rngMode,
          }
        : null;
      if (submittedRng && Number(gradingContext?.rngRolls?.[submittedRng.mode]) !== submittedRng.roll) {
        setAnswerSaveError('The randomizer target no longer matches this signed hand. Reload the Arena.');
        return;
      }

      const submission = {
        submissionId: gradingContext.submissionId,
        sessionId: gradingContext.sessionId,
        attemptId: gradingContext.attemptId,
        snapshotKey: gradingContext.snapshotKey,
        sessionKind: gradingContext.sessionKind,
        sessionTargetHands: gradingContext.sessionTargetHands,
        handOrdinal: gradingContext.handOrdinal,
        decisionOrdinal: gradingContext.decisionOrdinal,
        countsTowardCompletion: gradingContext.countsTowardCompletion,
        practiceOnly: gradingContext.practiceOnly,
        gradingReceipt: gradingContext.receipt,
        policyChecksum: publicQuestion.policyChecksum || null,
        questionId: publicQuestion.id,
        selectedAnswer: selectedOptionId,
        gradingMode: gradingContext.difficultyMode || resolveDifficultyMode(),
        rng: submittedRng,
        variant: trainerConfig?.variant || publicQuestion?.variant || scenario?.variant || null,
        bettingStructure: trainerConfig?.bettingStructure || publicQuestion?.bettingStructure || scenario?.bettingStructure || null,
        format: trainerConfig?.format || publicQuestion?.format || scenario?.format || null,
        timeSpentMs: Math.max(50, Date.now() - (questionActivatedAtRef.current || Date.now())),
        ...(Number.isFinite(Number(meta?.decisionMs)) && Number(meta.decisionMs) > 0
          ? { decisionTimeMs: Math.max(50, Math.round(Number(meta.decisionMs))) }
          : {}),
        ...(Number.isFinite(Number(meta?.confidencePct))
          ? { confidencePct: Math.min(100, Math.max(0, Math.round(Number(meta.confidencePct)))) }
          : {}),
      };
      const submissionLease = captureTrainingLease();
      if (
        !isTrainingLeaseActive(submissionLease)
        || String(submission.sessionId) !== String(submissionLease.sessionId)
      ) {
        setAnswerSaveError('This Training session changed before the answer could be submitted.');
        return;
      }

      const finalizePersistedAnswer = (recorded) => {
        const serverEvidence = recorded?.evidence || null;
        const feedback = recorded?.feedback || null;
        if (!serverEvidence || !feedback || typeof serverEvidence.isCorrect !== 'boolean') {
          throw new Error('The Training server did not return a complete authoritative verdict.');
        }
        const revealedContinuationAction = String(
          feedback?.continuation?.actionId || '',
        );
        const revealedContinuationSourceAction = String(
          feedback?.continuation?.sourceAction || '',
        );
        const revealedScenario = revealedContinuationAction
          ? {
              ...(publicQuestion.scenario || {}),
              nextStreetContinuationAction: revealedContinuationAction,
              nextStreetContinuationIncrementBb: feedback.continuation.incrementBb,
              ...(revealedContinuationSourceAction
                ? { nextStreetContinuationSourceAction: revealedContinuationSourceAction }
                : {}),
            }
          : { ...(publicQuestion.scenario || {}) };
        const currentQuestion = {
          ...publicQuestion,
          ...feedback,
          selectedAnswer: submission.selectedAnswer,
          // Freeze the acknowledged grading mode. Toggling the study tools
          // after an answer must not change which action was graded.
          ...(serverEvidence.solverVerified === true ? {
            frequencyGrade: {
              mode: serverEvidence.gradeMode,
              assignedAction: serverEvidence.rng?.targetActionId ?? null,
              roll: serverEvidence.rng?.roll ?? null,
              polarity: serverEvidence.rng?.mode ?? null,
              isCorrect: serverEvidence.isCorrect,
            },
          } : {}),
          scenario: revealedScenario,
          serverEvidence: {
            severityTier: serverEvidence.severityTier || null,
            confidenceCalibration: serverEvidence.confidenceCalibration || null,
          },
          _gradingContext: publicQuestion._gradingContext,
          _retryCount: Math.max(Number(publicQuestion?._retryCount) || 0, Number(entry?.retryCountAtSubmit) || 0),
        };
        setCurrentQuestion((prev) => {
          const activeRetryCount = Math.max(
            Number(prev?._retryCount) || 0,
            Number(publicQuestion?._retryCount) || 0,
            Number(entry?.retryCountAtSubmit) || 0
          );
          if (activeRetryCount > (Number(entry?.retryCountAtSubmit) || 0)) {
            return {
              ...currentQuestion,
              _retryCount: activeRetryCount,
            };
          }
          return currentQuestion;
        });
        const revealedStreet = String(revealedScenario.street || '').toLowerCase();
        const fullHandMode = (trainerConfig?.gameMode || 'full') === 'full';
        if (
          fullHandMode
          && revealedContinuationAction
          && (revealedStreet === 'flop' || revealedStreet === 'turn')
        ) {
          try {
            if (!multiStreetHandRef.current) {
              multiStreetHandRef.current = new MultiStreetHand(currentQuestion);
              setIsMultiStreetActive(true);
            } else {
              // A continuation question was already adopted before it was
              // answered. Replace its blind DTO with the post-persistence reveal
              // so recordAction validates the exact canonical line.
              multiStreetHandRef.current.currentQuestion = currentQuestion;
            }
          } catch (multiStreetSetupError) {
            // This answer is already durably persisted. A malformed optional
            // continuation must fail closed for the next street without
            // suppressing the authoritative verdict or trapping the user in
            // an idempotent retry loop.
            multiStreetHandRef.current = null;
            setIsMultiStreetActive(false);
            console.warn(
              '[GTOTrainer] Multi-street setup rejected after persistence (non-critical):',
              multiStreetSetupError?.message || multiStreetSetupError,
            );
          }
        }
        const solverCorrectAnswer = feedback.correctAnswer;
        const correctAnswer = serverEvidence?.rng?.targetActionId || solverCorrectAnswer;
        const correctText = options.find((o) => o.id === correctAnswer)?.text
          || feedback.correctAnswerText
          || correctAnswer;
        const frequencies = feedback.gtoFrequencies || feedback.frequencies || {};
        const gradingFrequencies = serverEvidence.solverVerified === true ? frequencies : {};
        const solverVerified = serverEvidence.solverVerified === true;
        const frequencyDiff = Number.isFinite(Number(serverEvidence.selectedFrequency))
          && Number.isFinite(Number(serverEvidence.optimalFrequency))
          ? Math.abs(Number(serverEvidence.optimalFrequency) - Number(serverEvidence.selectedFrequency))
          : 0;
        const hasMeasuredEVLoss = serverEvidence.evLossMeasured === true
          && Number.isFinite(Number(serverEvidence.evLoss));
        const moveResult = {
          classification: String(serverEvidence.classification || 'wrong').toLowerCase(),
          isCorrect: serverEvidence.isCorrect,
          evLoss: hasMeasuredEVLoss ? Number(serverEvidence.evLoss) : null,
          frequencyDiff,
          isRealData: hasMeasuredEVLoss,
          solverVerified,
          selectedFrequency: serverEvidence.selectedFrequency,
          optimalFrequency: serverEvidence.optimalFrequency,
          optimalAction: serverEvidence.optimalAction,
        };
        const isCorrect = serverEvidence.isCorrect === true;
        let renderedExplanation = currentQuestion.explanation || '';

        // From this point onward every operation is a browser-side projection
        // of an answer that the server has already graded and persisted. A
        // broken sound device, analytics engine, replay helper, or prefetch
        // must never turn that durable success into a false save failure or
        // hide the authoritative Correct/Incorrect reveal.
        try {

      // ═══ Phase GTO-CLONE: ActionTreeEngine score for solver-node accuracy ═══
      let actionTreeScore = null;
      try {
        if (solverVerified && gradingFrequencies && Object.keys(gradingFrequencies || {}).length > 0) {
          const gtoStrategy = Object.entries(gradingFrequencies || {}).map(([id, freq]) => ({
            id,
            text: options.find((o) => o.id === id)?.text || id,
            frequency: freq,
          }));
          actionTreeScore = scoreAction(
            { id: selectedOptionId, text: selectedText },
            gtoStrategy,
            scenario.pot || 10
          );
        }
      } catch (e) {
        console.warn('[App] Handled exception:', e?.message || e);
      }

      // Store for UI consumption
      setLastMoveClassification(moveResult.classification);
      setLastEVLoss(moveResult.evLoss);
      setLastEVLossMeasured(moveResult.isRealData);
      setLastGTOFrequencies(frequencies);

      // Record to GTOW scoring engine. This projection is deliberately
      // isolated from the durable answer acknowledgement above.
      try {
        gtowScoring.recordMove({
        classification: moveResult.classification,
        evLoss: moveResult.evLoss,
        frequencyDiff: moveResult.frequencyDiff,
        isRealData: moveResult.isRealData || false,
        handData: {
          // Database completion telemetry keys off the canonical cache id.
          // Persist it in the flat hand-history envelope so the session insert
          // trigger can account for completed questions atomically.
          questionId: currentQuestion.id,
          // Stable per-hand id so multi-street decisions count as ONE hand.
          //
          // roadmap #28a — this used to read `currentQuestion.id` first, which
          // looks per-hand and is not. advanceToNextStreet replaces the whole
          // question object (`setCurrentQuestion(nextQ)` with `nextQ =
          // data.question` straight off /api/training/next-street), so the id
          // changes on every street. useGTOWScore.recordMove increments
          // handsPlayed whenever that key changes, so a 20-question session
          // whose hands ran flop->turn->river counted 34 "hands" and divided
          // total EV loss by 34 -- while the tile beside it printed
          // totalQuestions (20). The screen showed -5.0 EV LOSS, 20 HANDS and
          // -0.15 EV LOSS/HAND, which is not arithmetic anyone can follow.
          //
          // questionNumber is the ONLY counter that advances once per hand:
          // nextQuestion increments it and advanceToNextStreet deliberately
          // never touches it. Key off that and nothing else.
          handId: `q_${selectedLevel}_${questionNumber}`,
          handOrdinal: gradingContext.handOrdinal,
          isCorrect,
          heroCards: currentQuestion.heroCards || scenario.heroHand,
          board: scenario.board,
          heroPosition: scenario.heroPosition || scenario.position,
          pot: scenario.pot,
          action: selectedText,
          correctAction: correctText,
          question: currentQuestion.question || currentQuestion.text,
          source: currentQuestion.source || 'UNKNOWN',
          gtoFrequencies: frequencies || {},
          solverVerified,
          dataQuality: currentQuestion.dataQuality || null,
          sourceClassification: currentQuestion.sourceClassification || null,
          policyVersion: currentQuestion.solverPolicy?.policyVersion || null,
          policyChecksum: currentQuestion.policyChecksum || null,
          sourceChecksum: currentQuestion.solverPolicy?.sourceArtifact?.sourceArtifactChecksum || null,
          evLossMeasured: Boolean(moveResult.isRealData),
          // ═══ PHASE 20: Raw solver matrix for RangeGrid display ═══
          rawFrequencies: currentQuestion.rawFrequencies || null,
          heroHand: currentQuestion.heroHand || scenario.heroHand || null,
          street: scenario.street || null,
          scenarioHash: scenario.scenarioHash || null,
          // roadmap #40 — spotType was derived further down this same callback
          // and forwarded ONLY to recordAnswer (the backend write). It never
          // reached the in-memory hand history, so every consumer that buckets
          // by pot type -- LifetimeStatsCard's SRP / 3BP / 4BP+ breakdown above
          // all -- read `undefined` and collapsed every hand into SRP.
          spotType: deriveSpotType(scenario),
          // ═══ PHASE 21: EV data for RangeGrid EV overlay ═══
          evData: currentQuestion.evData || null,
          // ═══ PHASE 27: Explanation text for hand replay review ═══
          explanation: currentQuestion.explanation || null,
          // ═══ Phase GTO-CLONE: ActionTreeEngine solver-node score ═══
          actionTreeScore: actionTreeScore || null,
          // ═══ PHASE 51: Hand categorization for replay display ═══
          handCategory: currentQuestion.handCategory || null,
        },
        });
      } catch (scoreError) {
        console.warn('[GTOTrainer] Local score projection failed (non-critical):', scoreError?.message || scoreError);
      }

      // Track PvP Blitz match answers when matchCode is active
      if (pvpMatchCode) {
        pvpAnswersRef.current.push({
          questionId: currentQuestion?.id || null,
          selectedOptionId,
          isCorrect: Boolean(isCorrect),
          evLoss: moveResult?.isRealData ? Number(moveResult.evLoss) || 0 : 0,
          shotClockSec: pvpShotClockSec,
          answeredAt: Date.now(),
        });
      }

      // The replay API authorizes incorrect opening decisions from the
      // completed attempt's immutable manifest. Continuation misses are not
      // eligible and browser question objects need not be retained.
      const replayQuestion = trainingReplayQuestion({
        decisionOrdinal: publicQuestion._gradingContext?.decisionOrdinal,
        isCorrect: serverEvidence.isCorrect,
        questionId: submission.questionId,
      }, submission.attemptId);
      if (replayQuestion) mistakeQuestionsRef.current.push(replayQuestion);

      // Phase 75: Update adaptive difficulty tracking
      try {
        postAnswerInsights.updateSessionDifficulty(isCorrect);
      } catch (e) {
        console.warn('[App] Handled exception:', e?.message || e);
      }

      // SESSION ANALYTICS FIX (2026-08-08): _sessionStats.history was NEVER
      // populated — ~20 engine analysis methods (mistake clusters, EV-loss
      // heatmap, concept mastery, quick-fire review cards, streak analysis,
      // the comprehensive session report...) all read it and all returned
      // null/empty in every session ever played. Record the graded decision
      // in the exact shape those consumers destructure. Action fields carry
      // the human-readable option text because getExploitativeAdjustments /
      // getBettingSizeAnalysis pattern-match on words like 'fold' and '50%'.
      try {
        postAnswerInsights.recordSessionHand({
          correct: isCorrect,
          classification: moveResult.classification,
          evLoss: moveResult.isRealData ? moveResult.evLoss : null,
          evLossMeasured: moveResult.isRealData,
          street: scenario.street || null,
          nodeType: scenario.nodeType || '',
          action: selectedText,
          selectedAction: selectedText,
          correctAction: correctText,
          handCategory: currentQuestion.handCategory || '',
          frequencies: frequencies || null,
          // Measured at the felt (UniversalDynamicTable passes it in `meta`).
          // getSessionPacingAnalysis prefers it over the gap between recorded
          // hands, which also contains however long the player spent reading
          // the previous explanation.
          answerTimeSeconds: Number(meta?.answerTimeSeconds) || null,
          heroPosition: scenario.heroPosition || scenario.position || null,
          // Real texture classification from the board when one exists;
          // preflop spots stay null rather than inventing a texture.
          texture:
            scenario.boardTexture?.description ||
            (Array.isArray(scenario.board) && scenario.board.length >= 3
              ? postAnswerInsights.classifyBoardTexture(scenario.board)?.desc || null
              : null),
        });
      } catch (e) {
        console.warn('[App] Handled exception:', e?.message || e);
      }

      // Phase 76: Record mistake pattern for dynamic explanation depth
      try {
        postAnswerInsights.recordMistakePattern({
          isCorrect,
          street: scenario.street || 'flop',
          handCategory: currentQuestion.handCategory || '',
          correctAction: correctAnswer,
          chosenAction: selectedOptionId,
          spotType: deriveSpotType(scenario),
          nodeType: scenario.nodeType || '',
          classification: moveResult.classification,
        });
      } catch (e) {
        console.warn('[App] Handled exception:', e?.message || e);
      }

      // ═══ PHASE 140: GTO deviation detection ═══
      try {
        const deviationNote = postAnswerInsights.detectGTODeviation(
          selectedOptionId,
          correctAnswer,
          currentQuestion.frequencies?.[correctAnswer] || 0,
          scenario.street || 'flop',
          currentQuestion.handCategory || ''
        );
        if (deviationNote && !isCorrect) {
          // Append deviation warning to explanation
          const prevExpl = currentQuestion.explanation || '';
          if (deviationNote && !prevExpl.includes('Deviation:')) {
            currentQuestion._deviationNote = deviationNote;
          }
        }
      } catch (e) {
        console.warn('[App] Handled exception:', e?.message || e);
      }

      // ═══ PHASE 143: Auto-difficulty adjustment ═══
      try {
        postAnswerInsights.recordRecentResult(isCorrect);
      } catch (e) {
        console.warn('[App] Handled exception:', e?.message || e);
      }

      // ═══ PHASE 144: Concept mastery tracking ═══
      try {
        const concept = postAnswerInsights.deriveConceptFromContext(
          scenario.nodeType || '',
          scenario.street || 'flop',
          correctAnswer,
          currentQuestion.handCategory || ''
        );
        postAnswerInsights.recordConceptExposure(concept, isCorrect);
      } catch (e) {
        console.warn('[App] Handled exception:', e?.message || e);
      }

      // ═══ PHASE 146: Spaced repetition for missed scenarios ═══
      try {
        if (!isCorrect) {
          postAnswerInsights.recordMissedScenario(scenario, moveResult.classification);
        }
      } catch (e) {
        console.warn('[App] Handled exception:', e?.message || e);
      }

      // ═══ PHASE 153: EV graph data ═══
      try {
        const evLossData = postAnswerInsights.estimateEVLoss(
          selectedOptionId,
          correctAnswer,
          currentQuestion.actionEVs || {},
          currentQuestion.estimatedPot || 0
        );
        postAnswerInsights.recordEVDataPoint(
          postAnswerInsights._getSessionQuestionCount(),
          isCorrect,
          evLossData ? parseFloat(evLossData.evLossBB) : 0,
          scenario.street || 'flop'
        );
      } catch (e) {
        console.warn('[App] Handled exception:', e?.message || e);
      }

      // ═══ PHASE 158: Aggression tracking ═══
      try {
        postAnswerInsights.recordAggressionAction(selectedOptionId, scenario.street || 'flop');
      } catch (e) {
        console.warn('[App] Handled exception:', e?.message || e);
      }

      // ═══ PHASE 159: VPIP/PFR tracking ═══
      try {
        if (scenario.street === 'preflop') {
          postAnswerInsights.recordPreflopAction(selectedOptionId, scenario.nodeType || '');
        }
      } catch (e) {
        console.warn('[App] Handled exception:', e?.message || e);
      }

      // ═══ PHASE 160: Positional awareness ═══
      try {
        postAnswerInsights.recordPositionalDecision(scenario.heroPosition || '', isCorrect);
      } catch (e) {
        console.warn('[App] Handled exception:', e?.message || e);
      }

      // ═══ PHASE 180: Question type diversity ═══
      try {
        postAnswerInsights.recordQuestionType(
          `${scenario.street || 'flop'}:${scenario.nodeType || 'general'}`
        );
      } catch (e) {
        console.warn('[App] Handled exception:', e?.message || e);
      }

      // ═══ PHASE 185: User vs solver frequency ═══
      try {
        postAnswerInsights.recordUserAction(
          selectedOptionId,
          correctAnswer,
          scenario.street || 'flop',
          scenario.nodeType || ''
        );
      } catch (e) {
        console.warn('[App] Handled exception:', e?.message || e);
      }

      // ═══ PHASE 190: Hand history replay ═══
      try {
        postAnswerInsights.recordHandForReplay(
          scenario,
          currentQuestion.heroHand || '',
          currentQuestion.board || [],
          selectedOptionId,
          correctAnswer,
          currentQuestion.explanation || ''
        );
      } catch (e) {
        console.warn('[App] Handled exception:', e?.message || e);
      }

      // ═══ PHASE 227: Deviation cost tracking ═══
      try {
        const evLossForCost = postAnswerInsights.estimateEVLoss(
          selectedOptionId,
          correctAnswer,
          currentQuestion.actionEVs || {},
          currentQuestion.estimatedPot || 0
        );
        if (evLossForCost && !isCorrect) {
          postAnswerInsights.recordDeviationCost(parseFloat(evLossForCost.evLossBB) || 0);
        }
      } catch (e) {
        console.warn('[App] Handled exception:', e?.message || e);
      }

      // ═══ PHASE 241: Training calendar ═══
      try {
        postAnswerInsights.recordDailyTraining();
      } catch (e) {
        console.warn('[App] Handled exception:', e?.message || e);
      }

      // ═══ PHASE 179: Session bests tracking ═══
      try {
        if (isCorrect) {
          const recentResults = postAnswerInsights._recentResults || [];
          const currentStreakVal = recentResults.reduce((acc, r) => (r ? acc + 1 : 0), 0);
          postAnswerInsights.recordSessionBest('streak', currentStreakVal);
        }
      } catch (e) {
        console.warn('[App] Handled exception:', e?.message || e);
      }

      // SQL scores the hand and its streak from exactly one signed opening.
      // Later streets remain visible as decisions in the move history.
      if (gradingContext.countsTowardCompletion && isCorrect) {
        setCorrectCount((prev) => prev + 1);
        setStreak((prev) => {
          const newStreak = prev + 1;
          if (newStreak % 5 === 0) {
            try { trainingSounds.play('streak'); } catch (_) { /* non-critical audio */ }
          }
          return newStreak;
        });
      } else if (gradingContext.countsTowardCompletion) {
        setStreak(0);
      }

      // Audio Feedback for Move Quality
      const cls = moveResult.classification;
      try {
        if (cls === 'blunder' || cls === 'wrong' || cls === 'inaccuracy') {
          trainingSounds.play('incorrect');
        } else {
          trainingSounds.play('correct');
        }
      } catch (_) {
        // Audio feedback is useful, but never part of grading authority.
      }

      // Phase 80: Append frequency deviation note when player picks a secondary action
      let fullExplanation = currentQuestion.explanation || '';
      if (!isCorrect && selectedOptionId !== correctAnswer) {
        try {
          const deviationNote = postAnswerInsights.getFrequencyDeviationNote(
            selectedOptionId,
            correctAnswer,
            currentQuestion.frequencies || {},
            currentQuestion.handCategory || '',
            scenario.street || 'flop',
            null, // texture not easily available here
            scenario.nodeType || ''
          );
          if (deviationNote) {
            fullExplanation = fullExplanation
              ? `${fullExplanation} ${deviationNote}`
              : deviationNote;
          }
        } catch (e) {
          console.warn('[App] Handled exception:', e?.message || e);
        }

        // ═══ PHASE 140: Append GTO deviation note ═══
        try {
          if (currentQuestion._deviationNote) {
            fullExplanation = `${fullExplanation} ${currentQuestion._deviationNote}`;
          }
        } catch (e) {
          console.warn('[App] Handled exception:', e?.message || e);
        }

        // ═══ PHASE 147: EV loss quantification ═══
        try {
          const evLoss = postAnswerInsights.estimateEVLoss(
            selectedOptionId,
            correctAnswer,
            currentQuestion.actionEVs || {},
            currentQuestion.estimatedPot || 0
          );
          if (evLoss && evLoss.message) {
            fullExplanation = `${fullExplanation} ${evLoss.message}`;
          }
        } catch (e) {
          console.warn('[App] Handled exception:', e?.message || e);
        }
      }

      // ═══ PHASE 150: Coaching message ═══
      try {
        const coachMsg = postAnswerInsights.getCoachingMessage(
          moveResult.classification,
          postAnswerInsights._getSessionQuestionCount()
        );
        if (coachMsg) {
          fullExplanation = coachMsg + ' ' + fullExplanation;
        }
      } catch (e) {
        console.warn('[App] Handled exception:', e?.message || e);
      }

      // ═══ PHASE 249: Tilt detection ═══
      try {
        const tiltStatus = postAnswerInsights.detectTilt();
        if (tiltStatus && tiltStatus.message) {
          fullExplanation = `${fullExplanation} ${tiltStatus.message}`;
        }
      } catch (e) {
        console.warn('[App] Handled exception:', e?.message || e);
      }

      // ═══ PHASE 198: Mental game note ═══
      try {
        const mentalNote = postAnswerInsights.getMentalGameNote();
        if (mentalNote) {
          fullExplanation = `${fullExplanation} ${mentalNote}`;
        }
      } catch (e) {
        console.warn('[App] Handled exception:', e?.message || e);
      }

      // ═══ PHASE 225: Smart recap ═══
      try {
        const recap = postAnswerInsights.generateSmartRecap(
          postAnswerInsights._getSessionQuestionCount()
        );
        if (recap) {
          const recapText = recap.sections.map((s) => `${s.title}: ${s.content}`).join(' | ');
          fullExplanation = `${fullExplanation} 📊 Session recap - ${recapText}`;
        }
      } catch (e) {
        console.warn('[App] Handled exception:', e?.message || e);
      }

      renderedExplanation = fullExplanation;

      // ═══ PHASE 251: Generate structured explanation for rich UI rendering ═══
      try {
        const serverStructured =
          feedback?.structuredExplanation && typeof feedback.structuredExplanation === 'object'
            ? { ...feedback.structuredExplanation }
            : null;
        const boundaryStructured = postAnswerInsights.generateStructuredExplanation(
          selectedOptionId,
          correctAnswer,
          currentQuestion.frequencies || {},
          currentQuestion.handCategory || '',
          scenario.street || 'flop',
          scenario.nodeType || '',
          scenario,
          fullExplanation
        );
        const stLower = String(scenario.street || 'flop').toLowerCase();
        const nodeLower = String(scenario.nodeType || scenario.spotType || '').toLowerCase();
        const corrLower = String(correctText || correctAnswer || '').toLowerCase();
        const selLower = String(selectedText || selectedOptionId || '').toLowerCase();
        const inferredConcept =
          nodeLower.includes('3bet')
            ? '3-Bet Pot Dynamics'
            : nodeLower.includes('cbet') || nodeLower.includes('continuation')
              ? 'Continuation Betting'
              : nodeLower.includes('checkraise') || nodeLower.includes('xr')
                ? 'Check-Raise Strategy'
                : stLower === 'preflop'
                  ? 'Preflop Range Discipline'
                  : stLower === 'river'
                    ? 'River Polarized Sizing'
                    : stLower === 'turn'
                      ? 'Turn Barrel Geometry'
                      : 'GTO Postflop Equilibrium';
        const optimalFreqNum = Number(
          currentQuestion.frequencies?.[correctAnswer] ??
            serverEvidence?.optimalFrequency ??
            0
        );
        const fallbackTakeaway = fullExplanation
          ? String(fullExplanation).split(/[.!?](?:\s|$)/)[0]?.trim() + '.'
          : isCorrect
            ? `${correctText} is the highest-EV play in this ${stLower} spot.`
            : `Prefer ${correctText}${optimalFreqNum > 0 ? ` (${Math.round(optimalFreqNum)}%)` : ''} over ${selectedText} in this ${stLower} node.`;
        const fallbackFix = !isCorrect
          ? corrLower.includes('fold') && (selLower.includes('call') || selLower.includes('raise'))
            ? `Tighten your continuing threshold facing pressure when range equity is capped.`
            : (corrLower.includes('bet') || corrLower.includes('raise')) &&
                (selLower.includes('check') || selLower.includes('call'))
              ? `Shift toward proactive aggression (${correctText}) to deny equity and build the pot.`
              : `Align your action frequency with ${correctText} in this ${stLower} configuration.`
          : null;

        const structured = boundaryStructured || serverStructured || {
          isCorrect,
          correctAction: correctAnswer,
          primary: correctText || correctAnswer,
          concept: inferredConcept,
          takeaway: fallbackTakeaway,
          fix: fallbackFix,
        };
        if (structured && typeof structured === 'object') {
          if (structured.isCorrect === undefined) structured.isCorrect = isCorrect;
          if (!structured.correctAction) structured.correctAction = correctAnswer;
          if (!structured.primary) structured.primary = correctText || correctAnswer;
          if (!structured.concept) structured.concept = inferredConcept;
          if (!structured.takeaway) structured.takeaway = fallbackTakeaway;
          if (!isCorrect && !structured.fix && fallbackFix) structured.fix = fallbackFix;
          // Phase 256: Attach spot difficulty estimation
          try {
            const estDiff = postAnswerInsights.estimateSpotDifficulty(
              currentQuestion.frequencies || {},
              scenario.street || 'flop',
              scenario.stackDepth,
              scenario.nodeType || ''
            );
            if (estDiff) {
              structured.spotDifficulty = estDiff;
            } else if (!structured.spotDifficulty) {
              const freqVals = Object.values(currentQuestion.frequencies || {})
                .map((v) => Number(v))
                .filter((v) => Number.isFinite(v) && v > 0);
              const maxFreq = freqVals.length > 0 ? Math.max(...freqVals) : 85;
              const diffScore = maxFreq >= 85 ? 3 : maxFreq >= 60 ? 5 : 8;
              structured.spotDifficulty = {
                difficulty: diffScore,
                label: diffScore >= 7 ? 'Complex Mix' : diffScore >= 5 ? 'Mixed Spot' : 'Standard Spot',
              };
            }
          } catch (_e) {
            console.warn('[App] Handled exception:', _e?.message || _e);
          }
        }
        setStructuredExplanation(solverVerified ? structured : serverStructured);
      } catch (e) {
        setStructuredExplanation(null);
      }

      // ═══ ADAPTIVE DIFFICULTY: Auto-adjust level every 5 questions ═══
      // Also identifies weak spots and emits them for targeted practice
      const answeredSoFar = questionNumber; // 1-based, this is the Nth answer
      if (
        answeredSoFar >= adaptiveCheckpointRef.current &&
        answeredSoFar < effectiveQuestionsPerLevel
      ) {
        const windowSize = 5;
        const recentHistory = gtowScoring.handHistory.slice(-windowSize);
        const recentCorrect = recentHistory.filter(
          (h) => h.classification === 'best' || h.classification === 'correct'
        ).length;
        const recentAccuracy = (recentCorrect / windowSize) * 100;

        if (recentAccuracy >= 90 && level < TOTAL_LEVELS) {
          // Player is crushing it → increase difficulty
          const newLevel = Math.min(TOTAL_LEVELS, level + 1);
          setLevel(newLevel);
          setAdaptiveLevelChange({ from: level, to: newLevel, direction: 'up' });
          try {
            eventBus.emit('adaptiveDifficultyChange', {
              // Multi-table residual (#10, bus scoping): without a table id in
              // the envelope, every mounted GodModeArena's listener consumed
              // this and toasted table A's adaptive change on tables B/C/D.
              gameId,
              from: level,
              to: newLevel,
              direction: 'up',
            });
          } catch (_) {
            console.warn('[App] Handled exception:', _?.message || _);
          }
        } else if (recentAccuracy < 50 && level > 1) {
          // Player struggling → decrease difficulty
          const newLevel = Math.max(1, level - 1);
          setLevel(newLevel);
          setAdaptiveLevelChange({ from: level, to: newLevel, direction: 'down' });
          try {
            eventBus.emit('adaptiveDifficultyChange', {
              gameId, // #10 bus scoping -- see the 'up' emission above
              from: level,
              to: newLevel,
              direction: 'down',
            });
          } catch (_) {
            console.warn('[App] Handled exception:', _?.message || _);
          }
        }

        // ═══ PHASE 14: Emit weak-spot analysis for UI consumption ═══
        const weakSpots = getWeakSpots();
        if (weakSpots.length > 0) {
          try {
            eventBus.emit('weakSpotAnalysis', {
              gameId, // #10 bus scoping -- no listeners today, scoped for when one appears
              weakSpots,
              topWeakSpot: weakSpots[0],
              checkpoint: answeredSoFar,
            });
          } catch (_) {
            console.warn('[App] Handled exception:', _?.message || _);
          }
        }

        adaptiveCheckpointRef.current = answeredSoFar + 5; // Next checkpoint
      }

      // ═══ MULTI-STREET: Record action on current hand ═══
      if (multiStreetHandRef.current && !multiStreetHandRef.current.isComplete) {
        try {
          multiStreetHandRef.current.recordAction(
            selectedOptionId,
            moveResult.classification,
            moveResult.evLoss
          );
        } catch (multiStreetError) {
          console.warn('[GTOTrainer] Multi-street projection failed (non-critical):', multiStreetError?.message || multiStreetError);
        }
      }

      // Single-question mode: opportunistically prefetch hand N+1 while the
      // player reviews feedback so tapping Next feels instantaneous.
      if (!preloadComplete && questionNumber < effectiveQuestionsPerLevel) {
        const nextOrd = questionNumber + 1;
        if (singleQuestionPrefetchRef.current?.handOrdinal !== nextOrd) {
          const prefetchLease = captureTrainingLease();
          const prefetchPromise = Promise.resolve(
            fetchSingleQuestion(selectedLevel, nextOrd, { throwOnError: false, prefetchOnly: true })
          ).catch(() => null);
          singleQuestionPrefetchRef.current = {
            handOrdinal: nextOrd,
            sessionId: prefetchLease.sessionId,
            promise: prefetchPromise,
          };
        }
      }

      // ═══ PHASE 14: Track weak spots + record with spot metadata ═══
      const spotType = deriveSpotType(scenario);
      const heroPos = scenario.heroPosition || 'BTN';
      const streetName = scenario.street || 'flop';
      try {
        updateWeakSpotMap(heroPos, streetName, spotType, moveResult.classification);
      } catch (weakSpotError) {
        console.warn('[GTOTrainer] Weak-spot projection failed (non-critical):', weakSpotError?.message || weakSpotError);
      }

        } catch (projectionError) {
          console.warn('[GTOTrainer] Optional answer projection failed (non-critical):', projectionError?.message || projectionError);
        } finally {
          // These four fields are the mandatory browser rendering of the
          // already-persisted server verdict. They remain explicit and gated
          // by manual Next even if every optional projection above fails.
          // If the player already triggered Practice Again while persistence was
          // settling, do not re-open the stale feedback modal over the active retry.
          if (pendingAnswerPersistenceRef.current === entry) {
            setFeedbackResult(isCorrect ? 'correct' : 'wrong');
            setExplanation(feedback.explanation || renderedExplanation);
            setShowFeedback(true);
            setLastSelectedAction(selectedOptionId);
          }
        }
      };

      // Preserve one immutable submission until the exact write and feedback
      // reveal succeed. The callback runs once after the server acknowledges
      // this receipt, including after an idempotent Retry Save. No visible
      // verdict, score, streak, or explanation is derived in the browser.
      const entry = {
        lease: submissionLease,
        submission,
        retryCountAtSubmit: Number(publicQuestion?._retryCount) || 0,
        promise: null,
        result: null,
        inFlight: false,
        finalized: false,
        onPersisted: finalizePersistedAnswer,
      };
      submitAnswerInFlightRef.current = entry;
      pendingAnswerPersistenceRef.current = entry;
      setAnswerSaveRequiresRefresh(false);
      setAnswerSaveError(null);
      try {
        return await persistPendingAnswer(entry);
      } finally {
        if (submitAnswerInFlightRef.current === entry) submitAnswerInFlightRef.current = null;
      }
    },
    [
      currentQuestion,
      showFeedback,
      bestStreak,
      persistPendingAnswer,
      resolveDifficultyMode,
      level,
      gtowScoring,
      questionNumber,
      effectiveQuestionsPerLevel,
      deriveSpotType,
      updateWeakSpotMap,
      getWeakSpots,
      gameId,
      userId,
      captureTrainingLease,
      isTrainingLeaseActive,
      trainerConfig,
    ]
  );

  /**
   * ═══ MULTI-STREET: Advance to next street within same hand ═══
   * Called by nextQuestion() when multi-street hand is active.
   * Queries API for next-street solver data.
   */
  const advanceToNextStreet = useCallback(async () => {
    const hand = multiStreetHandRef.current;
    if (!hand || hand.isComplete) return false;
    const requestLease = captureTrainingLease();
    if (!isTrainingLeaseActive(requestLease)) return null;
    const activeContext = currentQuestion?._gradingContext;
    if (
      !activeContext?.attemptId
      || !activeContext?.snapshotKey
      || !Number.isInteger(Number(activeContext?.handOrdinal))
      || !Number.isInteger(Number(activeContext?.decisionOrdinal))
    ) {
      setTransitionError({
        kind: 'continuation',
        message: 'This hand cannot continue without its signed attempt context. Reload the Arena.',
      });
      return false;
    }

    try {
      setLoading(true);

      // The server reconstructs every card, position, street, stack, pot and
      // attempt field from the immutable signed snapshot. The browser sends
      // only the parent receipt, so it cannot splice a more favourable hand
      // state into a continuation.
      const response = await requestNextTrainingStreet(activeContext);
      if (!isTrainingLeaseActive(requestLease) || multiStreetHandRef.current !== hand) return null;

      let data = null;
      try { data = await response.json(); } catch (_) { /* handled below */ }
      if (!isTrainingLeaseActive(requestLease) || multiStreetHandRef.current !== hand) return null;
      if (response.ok && data?.question) {
          assertSignedTrainingDelivery(data, activeContext.sessionId, {
            attemptId: activeContext.attemptId,
            handOrdinal: activeContext.handOrdinal,
            decisionOrdinal: Number(activeContext.decisionOrdinal) + 1,
          });
          // The hand manager validates and adopts the entire continuation
          // atomically; no browser field may partially mutate before a board,
          // street, card, or canonical-question mismatch is discovered.
          const nextQ = hand.applyServerContinuation(data);

          if (!isTrainingLeaseActive(requestLease) || multiStreetHandRef.current !== hand) return null;
          // A street is a decision (roadmap #49). Clear the prior solver mix
          // only once the signed continuation has been accepted. On failure,
          // it remains part of the visible verdict being retried.
          setLastGTOFrequencies(null);
          setCurrentQuestion(nextQ);
          setCurrentStreet(data.street || hand.currentStreet);
          setShowFeedback(false);
          setLoading(false);
          return true;
      }

      if (response.status === 404 && data?.code === 'TRAINING_CONTINUATION_SOLVER_MISS') {
        hand.finishAtSolverBoundary(data.code);
        setAnswerSaveError(null);
        setLoading(false);
        return 'solver-boundary';
      }

      setTransitionError({
        kind: 'continuation',
        message: data?.error
          || `The next street could not be dealt (${response.status}). Your completed decision is still saved; try Next again.`,
      });
      setLoading(false);
      return false;
    } catch (err) {
      if (!isTrainingLeaseActive(requestLease) || multiStreetHandRef.current !== hand) return null;
      console.warn('[GTOTrainer] Multi-street advance error:', err);
      setTransitionError({
        kind: 'continuation',
        message: err?.message
          || 'The next street could not be dealt. Your completed decision is still saved; try Next again.',
      });
      setLoading(false);
      return false;
    }
  }, [captureTrainingLease, currentQuestion, isTrainingLeaseActive]);

  /**
   * Save progress to database
   */
  // ═══ MASTERY GATE: Store mastery token from server response ═══
  const [masteryToken, setMasteryToken] = useState(null);

  const saveProgress = useCallback(async (attemptId, requestLease = captureTrainingLease(), completionLevel = selectedLevel) => {
    if (!userId || !gameId || !attemptId) {
      throw new Error('This Training attempt cannot be completed without a signed identity.');
    }
    if (!isTrainingLeaseActive(requestLease)) {
      throw new Error('The Training session changed before completion could be verified.');
    }

    try {
      const flushedRes = await flushFailedAnswerOutbox(trainingFetch, userId, { force: true });
      if (flushedRes && typeof flushedRes.remaining === 'number') {
        setOutboxPendingCount(flushedRes.remaining);
      }
    } catch (_) {
      /* non-fatal outbox drain before completion */
    }

    const postAttempt = async (endpoint, label) => {
      const response = await trainingFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ attemptId }),
      });
      if (!isTrainingLeaseActive(requestLease)) {
        throw new Error('The Training session changed while completion was being verified.');
      }
      let payload;
      try {
        payload = await response.json();
      } catch (_parseError) {
        throw new Error(`${label} returned invalid JSON (${response.status}).`);
      }
      if (!isTrainingLeaseActive(requestLease)) {
        throw new Error('The Training session changed while completion was being verified.');
      }
      if (!response.ok || payload?.success !== true) {
        throw new Error(payload?.error || `${label} failed (${response.status}).`);
      }
      if (String(payload.attemptId || '').toLowerCase() !== String(attemptId).toLowerCase()) {
        throw new Error(`${label} acknowledged a different Training attempt.`);
      }
      return payload;
    };

    // Completion owns mastery, history, progress, leaderboards, and rewards in
    // one database transaction. The analytics projection is a second
    // idempotent server-derived operation over that completed attempt.
    const completion = await postAttempt('/api/training/save-progress', 'Training completion');
    const dailyCapNotice = trainingDailyCapNotice(trainingAttemptBrowserStorage(), resumeKey,
      { attemptId, sessionId: requestLease.sessionId }, completion);
    await postAttempt('/api/training/save-session', 'Training analytics');
    if (!isTrainingLeaseActive(requestLease)) {
      throw new Error('The Training session changed while completion was being verified.');
    }

    const mastery = {
      ...trainingLevelResult(completion, completionLevel),
      requiredCorrect: Number(completion.requiredCorrect) || 0,
      requiredQuestions: Number(completion.requiredQuestions) || 0,
      message: completion.practiceOnly === true
        ? `Practice score: ${completion.correct}/${completion.requiredQuestions}.`
        : completion.passed
          ? `Mastery verified: ${completion.correct}/${completion.requiredQuestions}.`
          : `Keep training: ${completion.correct}/${completion.requiredCorrect} required answers.`,
    };
    setMasteryStatus(mastery);
    if (mastery.nextLevelUnlocked && completionLevel === selectedLevel) {
      void Promise.resolve(prefetchNextLevel()).catch((prefetchError) => {
        console.warn('[GTOTrainer] Background prefetch failed (non-critical):', prefetchError?.message || prefetchError);
      });
    }
    setMasteryToken(null);

    try {
      eventBus.emit(
        'training:session-saved',
        {
          gameId,
          attemptId,
          gtowScore: gtowScoring.gtowScore,
          handsPlayed: completion.answered,
        },
        'useGTOTrainer'
      );
    } catch (busError) {
      console.warn('[GTOTrainer] Bus emit failed (non-critical):', busError.message);
    }
    if (userId) {
      void import('../lib/meta/activation')
        .then((m) => m.reportMetaActivation({
          eventName: 'FirstDrillCompleted',
          userId,
          customData: {
            game_id: gameId || undefined,
            hands_played: Number(completion.answered) || undefined,
          },
        }))
        .catch(() => {});
    }
    return { ...completion, dailyCapNotice };
  }, [captureTrainingLease, gameId, gtowScoring.gtowScore, isTrainingLeaseActive, prefetchNextLevel, resumeKey, selectedLevel, userId]);
  completeResumedAttemptRef.current = saveProgress;

  /**
   * Advance to next question or complete level
   * 🚀 MULTI-STREET: First tries to advance the street within same hand
   * If no next street → advance to next hand from pre-loaded array
   */
  const nextQuestion = useCallback(async (options = null) => {
    if (nextQuestionInFlightRef.current) return;
    const transitionLease = captureTrainingLease();
    if (!isTrainingLeaseActive(transitionLease)) return;
    const transitionToken = { lease: transitionLease };
    nextQuestionInFlightRef.current = transitionToken;
    setTransitionRetrying(true);
    setTransitionError(null);
    try {
    // Do not outrun the canonical answer recorder. A refresh-required response
    // means this browser question is no longer trustworthy, so explicit Next
    // replaces it at the same question number instead of consuming another
    // possibly stale preloaded entry or auto-advancing behind the feedback.
    const pendingPersistence = pendingAnswerPersistenceRef.current;

    if (options && typeof options === 'object' && options.retry === true) {
      const baseQ = currentQuestion || options.retryQuestion;
      const reviewedAnswer = baseQ?.correctAnswer;
      if (!showFeedback || typeof reviewedAnswer !== 'string'
        || !baseQ?.options?.some((option) => option.id === reviewedAnswer)) {
        setTransitionError({
          kind: 'retry',
          message: 'A Saved Reviewed Answer Is Required To Practice This Question.',
        });
        return;
      }
      if (pendingPersistence) {
        const saved = await persistPendingAnswer(pendingPersistence);
        if (saved?.ok !== true || !isTrainingLeaseActive(transitionLease)) return;
      }
      pendingAnswerPersistenceRef.current = null;
      setAnswerSaveError(null);
      setTransitionError(null);
      questionActivatedAtRef.current = Date.now();
      setCurrentQuestion((prev) => ({
        ...(prev || baseQ),
        _retryCount: (Number((prev || baseQ)?._retryCount) || 0) + 1,
      }));
      setShowFeedback(false);
      setFeedbackResult(null);
      setLastSelectedAction(null);
      return;
    }

    const persistenceResult = pendingPersistence
      ? await persistPendingAnswer(pendingPersistence)
      : { ok: true };
    if (!isTrainingLeaseActive(transitionLease)) return;

    // Guided continuation owns exactly this hand. It cannot rotate a settings
    // session, refresh into another question, complete a round, or fall through
    // to the next hand. Keep the attempt state until ordinary settlement.
    if (options?.continueOnly === true) {
      if (persistenceResult?.ok !== true) {
        setAnswerSaveError(persistenceResult?.error || 'Your Answer Could Not Be Saved. Retry Save To Continue.');
        return;
      }
      const hand = multiStreetHandRef.current;
      const answerId = String(currentQuestion?.id || '');
      const folded = ['f', 'fold', 'simple_fold'].includes(lastSelectedAction);
      if (!showFeedback || !isMultiStreetActive || !hand || hand.isComplete
        || folded || Number(currentQuestion?._retryCount) > 0
        || refreshRequiredQuestionIdsRef.current.has(answerId)) {
        setTransitionError({ kind: 'continuation', message: 'This Branch Has No Reviewed Continuation Available Yet.' });
        return;
      }
      pendingAnswerPersistenceRef.current = null;
      setAnswerSaveError(null);
      const advanced = await advanceToNextStreet();
      if (!isTrainingLeaseActive(transitionLease)) return;
      if (advanced === 'solver-boundary') {
        setTransitionError({
          kind: 'continuation',
          message: 'This Branch Has No Reviewed Continuation Available Yet. Your Answer Is Saved.',
        });
      } else if (advanced !== true) {
        setShowFeedback(true);
      }
      return;
    }

    const answeredQuestionId = String(currentQuestion?.id || '');
    if (answeredQuestionId && refreshRequiredQuestionIdsRef.current.has(answeredQuestionId)) {
      try {
        const replacement = await fetchSingleQuestion(selectedLevel, questionNumber, { throwOnError: true });
        if (!replacement || !isTrainingLeaseActive(transitionLease)) return;
        setShowFeedback(false);
        setLastGTOFrequencies(null);
        refreshRequiredQuestionIdsRef.current.delete(answeredQuestionId);
        pendingAnswerPersistenceRef.current = null;
        setAnswerSaveRequiresRefresh(false);
        setAnswerSaveError(null);
      } catch (refreshError) {
        setAnswerSaveRequiresRefresh(true);
        setAnswerSaveError(
          refreshError?.message || 'A fresh Training hand could not be loaded. Try again.'
        );
      }
      return;
    }
    if (persistenceResult?.ok !== true) {
      // The player has already had unlimited time to read the verdict. Once
      // they explicitly ask to continue, fail visibly instead of silently
      // consuming a new question whose predecessor was never recorded.
      setAnswerSaveError(
        persistenceResult?.error || 'Your answer could not be saved. Check your connection, then retry.'
      );
      return;
    }
    const pendingConfigContract = pendingSessionConfigContractRef.current;
    const isFinalRequiredHand = questionNumber >= effectiveQuestionsPerLevel;
    if (pendingConfigContract && !isFinalRequiredHand) {
      // Never abandon an answer merely because settings changed while its
      // authoritative write was still in flight. Rotate only after the old
      // attempt has acknowledged the persisted decision.
      loadedSessionConfigContractRef.current = pendingConfigContract;
      pendingSessionConfigContractRef.current = null;
      resetAttemptRuntimeRef.current();
      activateFreshTrainingSession('config');
      return;
    }
    pendingAnswerPersistenceRef.current = null;
    setAnswerSaveError(null);
    let completedHandSummary = null;
    // ═══ MULTI-STREET: Try advancing street first ═══
    if (
      isMultiStreetActive &&
      multiStreetHandRef.current &&
      !multiStreetHandRef.current.isComplete
    ) {
      // Hero didn't fold — try to advance to next street
      const isFold = ['f', 'fold', 'simple_fold'].includes(lastSelectedAction);
      if (!isFold) {
        const advanced = await advanceToNextStreet();
        if (!isTrainingLeaseActive(transitionLease)) return;
        if (advanced === true) return; // Successfully moved to next street
        if (advanced === null || advanced === false) {
        // An active, unfinished multi-street hand has no legitimate silent
        // fallback. Keep the persisted verdict and manual Next on screen so a
        // transport or integrity failure cannot shorten the server-owned attempt.
        setShowFeedback(true);
        return;
        }
        if (advanced === 'solver-boundary') {
          const finishedHand = multiStreetHandRef.current;
          if (finishedHand && typeof finishedHand.getHandSummary === 'function') {
            completedHandSummary = finishedHand.getHandSummary();
          }
        }
      }

      // Multi-street hand is done — save summary (persists until next hand feedback dismisses it)
      // 2026-07-19 AUDIT FIX (E2E defect D4a): advanceToNextStreet is async —
      // by the time it resolves, another code path may have already cleared
      // multiStreetHandRef, and calling getHandSummary() on null threw an
      // unhandled TypeError 19 times in one live session. Re-check the ref.
      const finishedHand = multiStreetHandRef.current;
      if (finishedHand && typeof finishedHand.getHandSummary === 'function') {
        completedHandSummary = finishedHand.getHandSummary();
      }
    } else if (multiStreetHandRef.current?.isComplete) {
      const finishedHand = multiStreetHandRef.current;
      if (typeof finishedHand.getHandSummary === 'function') {
        completedHandSummary = finishedHand.getHandSummary();
      }
    }

    if (questionNumber >= effectiveQuestionsPerLevel) {
      // The browser never declares a level complete. It supplies only the
      // opaque signed attempt id, then waits for the atomic server verdict.
      const attemptId = currentQuestion?._gradingContext?.attemptId;
      try {
        const completion = await saveProgress(attemptId, transitionLease);
        if (!isTrainingLeaseActive(transitionLease)) return;
        const passed = Boolean(completion.passed);
        const accuracy = Number(completion.accuracy) || 0;
        if (completedHandSummary) setHandSummary(completedHandSummary);
        setIsMultiStreetActive(false);
        multiStreetHandRef.current = null;
        setDiamondsEarned(Number(completion.diamondsEarned) || 0);
        setDiamondDailyCapReached(completion.dailyCapNotice);
        setGameComplete(true);
        if (pvpMatchCode && pvpSettledCodeRef.current !== pvpMatchCode) {
          pvpSettledCodeRef.current = pvpMatchCode;
          const settledScore = Math.max(
            0,
            Math.min(100, Number(completion.correctCount ?? correctCount) || 0),
          );
          const settledEvLoss = Math.max(
            0,
            Math.min(500, Number(gtowScoring.measuredTotalEVLoss) || 0),
          );
          const oppScore = Math.max(0, Math.min(100, Number(trainerConfig?.opponentScore ?? 0) || 0));
          const oppEvLoss = Math.max(0, Math.min(500, Number(trainerConfig?.opponentEvLoss ?? 0) || 0));
          void authedFetch('/api/training/pvp-match', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'complete',
              matchCode: pvpMatchCode,
              attemptId,
              challengerScore: settledScore,
              opponentScore: oppScore,
              challengerEvLoss: settledEvLoss,
              opponentEvLoss: oppEvLoss,
              answersCount: pvpAnswersRef.current.length || effectiveQuestionsPerLevel,
            }),
          })
            .then((res) => (res.ok ? res.json() : null))
            .then((json) => {
              if (json && isTrainingLeaseActive(transitionLease)) {
                setPvpMatchSettlement(json);
              }
            })
            .catch((pvpErr) => {
              console.warn('[GTOTrainer] PvP match auto-settlement failed:', pvpErr?.message || pvpErr);
            });
        }
        try {
          if (passed) {
            if (accuracy === 100) trainingSounds.play('mastery');
            else trainingSounds.play('levelUp');
          } else {
            trainingSounds.play('incorrect');
          }
        } catch (soundError) {
          // Audio is presentation only. A disabled/broken output device must
          // not turn a durable server completion into a fake completion error
          // or invite the player to retry an already-settled reward.
          console.warn('[GTOTrainer] Completion sound failed (non-critical):', soundError?.message || soundError);
        }
      } catch (completionError) {
        // Keep the final verdict and explicit Next available. The RPC is
        // idempotent, so the same button safely retries both completion and
        // analytics without duplicating progress or rewards.
        setShowFeedback(true);
        setTransitionError({
          kind: 'completion',
          message: completionError?.message || 'Training completion could not be verified. Try Next again.',
        });
        return;
      }
    } else {
      if (preloadComplete && preloadedQuestions[questionNumber]) {
        try {
          // Serve the already transformed and signed next question (INSTANT).
          // Activation is inside the same recovery boundary as a network load:
          // no verdict state is cleared until it succeeds.
          const nextQ = preloadedQuestions[questionNumber];
          if (!isTrainingLeaseActive(transitionLease)) return;
          activateNewTrainingQuestion(nextQ);
          setHandSummary(completedHandSummary);
          setShowFeedback(false);
          setLastGTOFrequencies(null);
          setQuestionNumber((prev) => prev + 1);
        } catch (activationError) {
          setTransitionError({
            kind: 'next-hand',
            message: activationError?.message || 'The next Training hand could not be activated. Try Next again.',
          });
          return;
        }
      } else {
        // Fallback to single-question mode
        try {
          const loadedQuestion = await fetchSingleQuestion(
            selectedLevel,
            questionNumber + 1,
            { throwOnError: true },
          );
          if (!loadedQuestion || !isTrainingLeaseActive(transitionLease)) return;
          setHandSummary(completedHandSummary);
          setShowFeedback(false);
          setLastGTOFrequencies(null);
          setQuestionNumber((prev) => prev + 1);
        } catch (loadError) {
          // Nothing about the prior verdict, street, solver mix, hand summary,
          // or table is mutated before a new signed hand becomes active.
          setTransitionError({
            kind: 'next-hand',
            message: loadError?.message || 'The next Training hand could not be loaded. Try Next again.',
          });
          return;
        }
      }
    }
    } finally {
      if (nextQuestionInFlightRef.current === transitionToken) {
        nextQuestionInFlightRef.current = null;
        setTransitionRetrying(false);
      }
    }
  }, [
    showFeedback,
    questionNumber,
    correctCount,
    preloadComplete,
    preloadedQuestions,
    saveProgress,
    fetchSingleQuestion,
    isMultiStreetActive,
    advanceToNextStreet,
    lastSelectedAction,
    effectiveQuestionsPerLevel,
    selectedLevel,
    currentQuestion,
    persistPendingAnswer,
    trainerConfig,
    activateNewTrainingQuestion,
    activateFreshTrainingSession,
    captureTrainingLease,
    isTrainingLeaseActive,
  ]);

  /**
   * Start next level (if passed)
   * 🚀 Uses prefetched cache if available, otherwise fetches fresh
   */
  const startNextLevel = useCallback(async () => {
    if (!nextLevelUnlocked) return;
    const operationLease = captureTrainingLease();
    if (!isTrainingLeaseActive(operationLease)) return;

    const nextLevel = selectedLevel + 1;
    let nextSessionId = createChildTrainingSessionId(trainingSessionIdRef.current, 'level');
    const prefetched = nextLevelCacheRef.current;
    let prefetchedQuestions = null;
    if (prefetched && prefetched.level === nextLevel && prefetched.questions.length > 0) {
      try {
        const candidateSessionId = String(prefetched.sessionId || '');
        const candidateAttemptId = String(
          prefetched.questions[0]?._gradingContext?.attemptId || '',
        );
        const candidateTargetHands = Number(
          prefetched.questions[0]?._gradingContext?.sessionTargetHands,
        );
        assertSignedTrainingDelivery({
          success: true,
          sessionId: candidateSessionId,
          attemptId: candidateAttemptId,
          targetHands: candidateTargetHands,
          questions: prefetched.questions,
        }, candidateSessionId);
        if (prefetched.questions.length !== candidateTargetHands) {
          throw new Error('The prefetched attempt is incomplete.');
        }
        nextSessionId = candidateSessionId;
        prefetchedQuestions = prefetched.questions;
      } catch (prefetchError) {
        console.warn('[GTOTrainer] Next-level prefetch could not be adopted:', prefetchError.message);
      }
    }

    if (!isTrainingLeaseActive(operationLease)) return;

    // Capture the next batch above before clearing the previous attempt's
    // scores, replay candidates, feedback and pending writes.
    resetAttemptRuntimeRef.current();
    activateFreshTrainingSession('level', nextSessionId);
    loadedSessionConfigContractRef.current = createDeliveryFamilyKey(
      gameId,
      nextLevel,
      trainerConfig,
    );
    pendingSessionConfigContractRef.current = null;
    setSelectedLevel(nextLevel);
    setLevel(nextLevel);

    // Background prefetch already created a distinct server-owned attempt for
    // the next level. Adopt that exact attempt instead of minting a duplicate
    // reward-eligible campaign from its browser-visible question ids.
    if (prefetchedQuestions?.length > 0) {
      // Using signed prefetch for level transition without duplicate attempt creation
      loadedDeliveryContractRef.current = createDeliveryContractKey(
        gameId,
        nextSessionId,
        trainerConfig,
        nextLevel,
      );
      rememberTrainingAttempt(trainingAttemptBrowserStorage(), resumeKey, loadedSessionConfigContractRef.current, {
        attemptId: prefetchedQuestions[0]._gradingContext.attemptId,
        sessionId: nextSessionId,
      }, launchFamily);
      setPreloadedQuestions(prefetchedQuestions);
      setPreloadComplete(true);
      activateNewTrainingQuestion(prefetchedQuestions[0]);
      setEffectiveQuestionsPerLevel(prefetchedQuestions.length);
      setLoading(false);
    }
  }, [
    nextLevelUnlocked,
    launchFamily,
    resumeKey,
    selectedLevel,
    activateFreshTrainingSession,
    gameId,
    trainerConfig,
    activateNewTrainingQuestion,
    captureTrainingLease,
    isTrainingLeaseActive,
  ]);

  /**
   * Retry current level
   * 🚀 Pre-loads fresh set of questions
   */
  const retryLevel = useCallback(() => {
    resetAttemptRuntimeRef.current();
    pendingSessionConfigContractRef.current = null;
    activateFreshTrainingSession('retry');
    setLevel(selectedLevel);
    setQuestionNumber(1);
    setCorrectCount(0);
    setStreak(0);
    setGameComplete(false);
    setRestoredResults(false);
    setMasteryStatus(null);
    setDiamondsEarned(0);
    setDiamondDailyCapReached(false);
    setPreloadComplete(false);
    setEffectiveQuestionsPerLevel(baseQuestionsPerLevel); // Reset to original count
    // Reset per-session scoring + tracking state
    gtowScoring.resetScore();
    // Keep the engine-side session accumulator (_sessionStats.history) in
    // step with the hook's — otherwise a retry's review screen would mix
    // two sessions' histories.
    try { postAnswerInsights.resetSessionDifficulty(); } catch (_) {}
    mistakeQuestionsRef.current = [];
    adaptiveCheckpointRef.current = 5;
    prefetchTriggeredRef.current = false;
    setCurrentQuestion(null);
    setLoading(true);
  }, [activateFreshTrainingSession, baseQuestionsPerLevel, gtowScoring, selectedLevel]);

  /**
   * Retrain only the hands the player got wrong.
   * Injects saved mistake questions directly into the queue.
   */
  const retrainMistakes = useCallback(async () => {
    const mistakes = mistakeQuestionsRef.current;
    if (!mistakes || mistakes.length === 0) return;

    const operationLease = captureTrainingLease();
    if (!isTrainingLeaseActive(operationLease)) return false;
    setLoading(true);
    setError(null);
    const nextSessionId = createChildTrainingSessionId(trainingSessionIdRef.current, 'retrain');
    const parentAttemptIds = Array.from(new Set(
      mistakes.map((question) => String(question?._gradingContext?.attemptId || '')).filter(Boolean),
    ));
    if (parentAttemptIds.length !== 1) {
      setError('Mistake replay requires one completed, server-verified source attempt.');
      setLoading(false);
      return false;
    }
    let reissued;
    try {
      reissued = await reissueSignedQuestions(mistakes, nextSessionId, selectedLevel, {
        sessionKind: 'replay',
        handOrdinalStart: 1,
        parentAttemptId: parentAttemptIds[0],
      });
      if (!isTrainingLeaseActive(operationLease)) return false;
      if (reissued.some((question, i) => {
        const signed = question._gradingContext;
        return signed.sessionKind !== 'replay' || signed.practiceOnly !== true
          || signed.sessionTargetHands !== reissued.length || signed.handOrdinal !== i + 1
          || signed.decisionOrdinal !== 1;
      })) throw new Error('Training returned an incomplete or unordered practice replay.');
    } catch (reissueError) {
      setError(reissueError?.message || 'Mistake hands could not be refreshed.');
      setLoading(false);
      return false;
    }
    if (!isTrainingLeaseActive(operationLease)) return false;
    activateFreshTrainingSession('retrain', nextSessionId);
    loadedSessionConfigContractRef.current = createDeliveryFamilyKey(
      gameId,
      selectedLevel,
      trainerConfig,
    );
    pendingSessionConfigContractRef.current = null;

    // The server assigns each snapshot an ordinal. Deal in that same order
    // so a refresh can recover the next decision from the scored prefix.
    rememberTrainingAttempt(trainingAttemptBrowserStorage(), resumeKey, loadedSessionConfigContractRef.current, {
      attemptId: reissued[0]._gradingContext.attemptId,
      sessionId: nextSessionId,
    }, launchFamily);

    setQuestionNumber(1);
    setCorrectCount(0);
    setStreak(0);
    setGameComplete(false);
    setRestoredResults(false);
    setMasteryStatus(null);
    setDiamondsEarned(0);
    setDiamondDailyCapReached(false);
    setShowFeedback(false);
    setPreloadedQuestions(reissued);
    setPreloadComplete(true);
    setEffectiveQuestionsPerLevel(reissued.length);
    activateNewTrainingQuestion(reissued[0]);
    setLoading(false);
    loadedDeliveryContractRef.current = createDeliveryContractKey(
      gameId,
      nextSessionId,
      trainerConfig,
      selectedLevel,
    );

    // Reset scoring for the retrain session
    gtowScoring.resetScore();
    try { postAnswerInsights.resetSessionDifficulty(); } catch (_) {}
    // Clear the mistakes ref so this retrain session tracks fresh mistakes
    mistakeQuestionsRef.current = [];

    return true;
  }, [activateFreshTrainingSession, activateNewTrainingQuestion, captureTrainingLease, gameId, gtowScoring, isTrainingLeaseActive, selectedLevel, reissueSignedQuestions, launchFamily, resumeKey, trainerConfig]);

  /**
   * Reset entire game
   * 🚀 Pre-loads questions for level 1
   */
  const resetGame = useCallback(() => {
    resetAttemptRuntimeRef.current();
    pendingSessionConfigContractRef.current = null;
    activateFreshTrainingSession('reset');
    setSelectedLevel(1);
    setLevel(1);
    setQuestionNumber(1);
    setCorrectCount(0);
    setStreak(0);
    setBestStreak(0);
    setGameComplete(false);
    setRestoredResults(false);
    setMasteryStatus(null);
    setDiamondsEarned(0);
    setDiamondDailyCapReached(false);
    setPreloadComplete(false);
    setEffectiveQuestionsPerLevel(baseQuestionsPerLevel); // Reset to original count
    // Reset per-session scoring + tracking state
    gtowScoring.resetScore();
    // Keep the engine-side session accumulator (_sessionStats.history) in
    // step with the hook's — otherwise a retry's review screen would mix
    // two sessions' histories.
    try { postAnswerInsights.resetSessionDifficulty(); } catch (_) {}
    mistakeQuestionsRef.current = [];
    adaptiveCheckpointRef.current = 5;
    prefetchTriggeredRef.current = false;
    setCurrentQuestion(null);
    setLoading(true);
  }, [activateFreshTrainingSession, baseQuestionsPerLevel, gtowScoring]);

  // Central reset used by configuration changes and terminal-attempt recovery.
  // It preserves the selected campaign level, but no question, score, receipt,
  // continuation, or review state is allowed to cross into the fresh attempt.
  resetAttemptRuntimeRef.current = () => {
    pendingAnswerPersistenceRef.current = null;
    submitAnswerInFlightRef.current = null;
    refreshRequiredQuestionIdsRef.current.clear();
    nextQuestionInFlightRef.current = null;
    nextLevelCacheRef.current = null;
    prefetchTriggeredRef.current = false;
    mistakeQuestionsRef.current = [];
    adaptiveCheckpointRef.current = 5;
    multiStreetHandRef.current = null;
    weakSpotMapRef.current = {};
    setQuestionNumber(1);
    setLevel(selectedLevel);
    setCorrectCount(0);
    setStreak(0);
    setBestStreak(0);
    setCurrentQuestion(null);
    setPreloadedQuestions([]);
    setPreloadComplete(false);
    setEffectiveQuestionsPerLevel(baseQuestionsPerLevel);
    setError(null);
    setAnswerSaveError(null);
    setAnswerSavePending(false);
    setAnswerSaveRequiresRefresh(false);
    setTransitionError(null);
    setTransitionRetrying(false);
    setShowFeedback(false);
    setFeedbackResult(null);
    setExplanation('');
    setStructuredExplanation(null);
    setGameComplete(false);
    setRestoredResults(false);
    setMasteryStatus(null);
    setDiamondsEarned(0);
    setDiamondDailyCapReached(false);
    setMasteryToken(null);
    setLastMoveClassification(null);
    setLastEVLoss(null);
    setLastEVLossMeasured(false);
    setLastGTOFrequencies(null);
    setCurrentStreet('flop');
    setIsMultiStreetActive(false);
    setHandSummary(null);
    setLastSelectedAction(null);
    setAdaptiveLevelChange(null);
    gtowScoring.resetScore();
    try { postAnswerInsights.resetSessionDifficulty(); } catch (_) {}
    setLoading(true);
  };

  // 🚀 Load on mount/game change and refetch whenever the server-owned
  // delivery contract changes. Difficulty/street/custom filters cannot be
  // rewritten client-side because doing so invalidates the signed question
  // digest. A change made while feedback is visible waits for explicit Next.
  // Ref pattern: preloadAllQuestions changes identity whenever level or
  // effectiveQuestionsPerLevel change (e.g. adaptive difficulty mid-game),
  // and having it in the dep array re-fired the effect mid-game, wiping the
  // in-progress question set. Level transitions call preloadAllQuestions
  // explicitly (startNextLevel/retryLevel/resetGame), so no re-fire is needed.
  const preloadRef = useRef(preloadAllQuestions);
  preloadRef.current = preloadAllQuestions;
  const deliveryContractKey = createDeliveryContractKey(
    gameId,
    trainingSessionId,
    trainerConfig,
    selectedLevel,
  );
  const sessionConfigContractKey = createDeliveryFamilyKey(gameId, selectedLevel, trainerConfig);
  useEffect(() => {
    if (!gameId) return;
    if (runtimeIdentityChangedRef.current) {
      runtimeIdentityChangedRef.current = false;
      resetAttemptRuntimeRef.current();
      loadedSessionConfigContractRef.current = sessionConfigContractKey;
      pendingSessionConfigContractRef.current = null;
      loadedDeliveryContractRef.current = deliveryContractKey;
      preloadRef.current();
      return;
    }
    if (loadedSessionConfigContractRef.current === null) {
      loadedSessionConfigContractRef.current = sessionConfigContractKey;
    } else if (loadedSessionConfigContractRef.current !== sessionConfigContractKey) {
      if (
        showFeedback
        || nextQuestionInFlightRef.current
        || submitAnswerInFlightRef.current
        || pendingAnswerPersistenceRef.current
        || (
          questionNumber >= effectiveQuestionsPerLevel
          && Number(multiStreetHandRef.current?.streetActions?.length || 0) > 0
        )
      ) {
        pendingSessionConfigContractRef.current = sessionConfigContractKey;
        return;
      }
      loadedSessionConfigContractRef.current = sessionConfigContractKey;
      pendingSessionConfigContractRef.current = null;
      resetAttemptRuntimeRef.current();
      activateFreshTrainingSession('config');
      return;
    } else {
      pendingSessionConfigContractRef.current = null;
    }
    if (showFeedback) return;
    if (loadedDeliveryContractRef.current === deliveryContractKey) return;
    loadedDeliveryContractRef.current = deliveryContractKey;
    preloadRef.current();
  }, [
    activateFreshTrainingSession,
    deliveryContractKey,
    gameId,
    effectiveQuestionsPerLevel,
    questionNumber,
    sessionConfigContractKey,
    showFeedback,
  ]);

  useEffect(() => {
    if (gameComplete) {
      const last = lastJourneyAnswerRef.current;
      recordTrainingJourney(gameId, normalizedExternalSessionId, 'results',
        last?.sessionId === trainingSessionId ? last.at : undefined);
    } else if (error) {
      recordTrainingJourney(gameId, normalizedExternalSessionId, 'load-failed');
    } else if (answerSaveError) {
      recordTrainingJourney(gameId, normalizedExternalSessionId, 'answer-failed');
    } else if (transitionError) {
      recordTrainingJourney(gameId, normalizedExternalSessionId,
        transitionError.kind === 'completion' ? 'completion-failed' : 'advance-failed');
    } else if (!loading && !answerSavePending && !showFeedback && currentQuestion?._gradingContext?.attemptId) {
      recordTrainingJourney(gameId, normalizedExternalSessionId, 'decision-ready');
    }
  }, [answerSaveError, answerSavePending, currentQuestion, error, gameComplete, gameId,
    loading, normalizedExternalSessionId, showFeedback, trainingSessionId, transitionError]);

  useEffect(() => {
    setBestStreak((prev) => (streak > prev ? streak : prev));
  }, [streak]);

  useEffect(() => {
    setOutboxPendingCount(readFailedAnswerOutbox(userId).length);
  }, [userId]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleOnlineFlush = () => {
      if (!userId) return;
      void flushFailedAnswerOutbox(trainingFetch, userId, { force: true }).then((res) => {
        if (res && typeof res.remaining === 'number') {
          setOutboxPendingCount(res.remaining);
        }
      });
    };
    window.addEventListener('online', handleOnlineFlush);
    return () => window.removeEventListener('online', handleOnlineFlush);
  }, [userId]);

  const getSessionGrade = useCallback(() => {
    try {
      const score = Number(gtowScoring.gtowScore) || 0;
      const GRADE_LABELS = {
        S: 'GTO Master', 'A+': 'Elite', A: 'Excellent', 'B+': 'Strong',
        B: 'Solid', 'C+': 'Developing', C: 'Learning', D: 'Struggling',
        F: 'Review Fundamentals',
      };
      const g = getScoreGrade(score);
      return { grade: g, label: GRADE_LABELS[g] || '', color: getScoreColor(score) };
    } catch (e) {
      return { grade: '-', label: 'N/A', color: '#64748b' };
    }
  }, [gtowScoring.gtowScore]);

  const nextHandPrefetched = Boolean(
    (preloadComplete && preloadedQuestions[questionNumber])
    || singleQuestionPrefetchRef.current?.handOrdinal === questionNumber + 1
    || nextLevelCacheRef.current
  );

  return {
    // Current state
    currentQuestion,
    questionNumber,
    totalQuestions: effectiveQuestionsPerLevel,
    // 2026-07-19: `level` = the user-selected level (stable, for UI labels +
    // persistence); `contentLevel` = adaptive difficulty actually being served
    level: selectedLevel,
    contentLevel: level,
    trainingSessionId,
    loading,
    error: error instanceof Error ? error.message : error,
    loadErrorCode: error?.code || null,
    answerSaveError,
    answerSavePending,
    answerSaveCanRetry: Boolean(pendingAnswerPersistenceRef.current),
    answerSaveRequiresRefresh,
    transitionError,
    transitionRetrying,
    outboxPendingCount,
    nextHandPrefetched,

    // Pre-load state
    preloadComplete,

    // Score state
    correctCount,
    streak,
    bestStreak,
    requiredCorrect: getRequiredCorrect(selectedLevel, effectiveQuestionsPerLevel),
    passThreshold: TRAINING_CONFIG.passThresholds[selectedLevel],
    totalLevels: TOTAL_LEVELS,

    // ═══ MASTERY GATE: Server-verified mastery state ═══
    masteryToken,
    masteryStatus,

    // Feedback state
    showFeedback,
    feedbackResult,
    explanation,

    // GTOW scoring state
    moveClassification: lastMoveClassification,
    evLoss: lastEVLoss,
    evLossMeasured: lastEVLossMeasured,
    gtoFrequencies: lastGTOFrequencies,
    gtowScore: gtowScoring.gtowScore,
    totalEVLoss: gtowScoring.totalEVLoss,
    measuredTotalEVLoss: gtowScoring.measuredTotalEVLoss,
    measuredEVDecisions: gtowScoring.measuredEVDecisions,
    sessionMistakes: gtowScoring.mistakeCount,
    handHistory: gtowScoring.handHistory,
    avgEVLossPerHand: gtowScoring.avgEVLossPerHand,
    avgEVLossPerMistake: gtowScoring.avgEVLossPerMistake,
    avgFrequencyDiff: gtowScoring.avgFrequencyDiff,

    // Phase 37: Enhanced session metrics from useGTOWScore
    classificationCounts: gtowScoring.classificationCounts,
    currentStreak: gtowScoring.currentStreak,
    bestGTOWStreak: gtowScoring.bestStreak,
    lastClassification: gtowScoring.lastClassification,
    gtowAccuracy: gtowScoring.accuracy,

    // Phase 38: Position & street accuracy
    positionAccuracy: gtowScoring.positionAccuracy,
    streetAccuracy: gtowScoring.streetAccuracy,
    weakestPosition: gtowScoring.weakestPosition,

    // Phase 40: Mistake patterns
    mistakePatterns: gtowScoring.mistakePatterns,
    // Phase 59: Hand type performance
    handTypePerformance: gtowScoring.handTypePerformance,

    // Multi-street state
    currentStreet,
    isMultiStreetActive,
    canContinueCurrentHand: Boolean(isMultiStreetActive && multiStreetHandRef.current && !multiStreetHandRef.current.isComplete && !(Number(currentQuestion?._retryCount) > 0)),
    handSummary,

    // Completion state
    gameComplete,
    restoredResults,
    replayableMistakeCount: mistakeQuestionsRef.current.length,
    canReplayMistakes: mistakeQuestionsRef.current.length > 0,
    levelPassed,
    nextLevelUnlocked,
    diamondsEarned,
    diamondDailyCapReached,

    // Adaptive difficulty
    adaptiveLevelChange,

    // ═══ PHASE 14: Weak-spot targeting ═══
    getWeakSpots,
    weakSpotMap: weakSpotMapRef.current,

    // Memoized/static session report helpers (replaces 159 dead unmemoized wrappers)
    getSessionGrade,
    getComprehensiveSessionReport: NOOP_INSIGHT,
    getSessionSummaryCard: NOOP_INSIGHT,
    getEndgameReport: NOOP_INSIGHT,

    // PvP Blitz Match state
    pvpMatchCode,
    pvpShotClockSec,
    pvpMatchSettlement,

    // Actions
    submitAnswer,
    loadLinkedNodeInline,
    nextQuestion,
    retryAnswerPersistence,
    retryTransition: nextQuestion,
    startNextLevel,
    retryLevel,
    retrainMistakes,
    resetGame,
    // Retry the initial question load. Exposed 2026-09-07 so the lobby can
    // offer a way out of a failed load instead of showing "Loading Solver
    // Data..." on a dead button until the page is reloaded.
    reloadQuestions: preloadAllQuestions,
  };
}
