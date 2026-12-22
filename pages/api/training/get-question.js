import { isFixedFlopGame } from '../../../src/lib/training/pioV31GameIds.mjs';
import { applyDifficultyToQuestion } from '../../../src/lib/training/difficultyQuestionContract.mjs';
import { exerciseGameType, exerciseSelectionError } from '../../../src/lib/training/catalogLessons.mjs';
import * as questionReviewGate from '../../../src/lib/training/questionReviewGate.mjs';
const {
  hasReviewedExerciseBank,
  assertTrainingQuestionReviewed,
  reviewedCacheLevel,
  reviewedCacheScope,
  preferReviewedLevel,
  readReviewedTrainingQuestionCandidates,
  trainingGameHasReviewedQuestions,
  trainingQuestionReviewUnavailableBody,
} = questionReviewGate;
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
/**
 * GET /api/training/get-question
 * Fetches next question for a training game session
 *
 * Query params:
 * - gameId: Game identifier
 * - userId: User ID (for no-repeat tracking)
 * - level: Current level (1-12)
 * - engineType: PIO | CHART | SCENARIO
 */

import { createClient } from '../../../src/lib/supabaseServerClient';
// ═══ Phase GTO-CLONE: Grok AI removed — all questions from engines only ═══
// import { getGrokClient } from '../../../src/lib/grokClient';
import TRAINING_CONFIG from '../../../src/config/trainingConfig';
import { getGameConfig } from '../../../src/config/gameConfigs';
import { pioQueryService } from '../../../src/services/PIOQueryService';
import { getGameScenarioConfig } from '../../../src/config/GameScenarioMap';
import { applyRateLimit } from '../../../src/lib/apiRateLimit';
import { QUESTION_DELIVERY_LIMIT } from '../../../src/lib/training/answerRecordingBudget.mjs';
import {
  sanitizeParam,
  withTiming,
  reconcileAnswerKey,
} from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import {
  DISTINCT_MATH_CURRICULUM_SIZE,
  distinctMathCurriculumSuffix,
  fixedMathSeatError, suitComparisonSelectionError,
  conceptFitsPokerRules,
  isStandalonePsychologyQuestion,
  matchesFiniteMathCampaign,
  filterCachedRowsForGame,
  isAuditedTournamentChartScenarioHash,
  isDefaultPlo4Game,
} from '../../../src/lib/training/cacheContract.mjs';
import { enforceTrainingQuestionContract, isTrainingQuestionValid } from '../../../src/lib/training/questionContract.mjs';
import { enforceSolverClaimHonesty, normalizeAuditedChartQuestion } from '../../../src/lib/training/solverDecisionEvidence';
import {
  isTrainingPersistenceUnavailable,
  runTrainingPersistenceQuery,
  trainingPersistenceUnavailableBody,
} from '../../../src/lib/training/trainingPersistence.mjs';
import {
  createTrainingSessionId,
} from '../../../src/lib/training/gradingReceipt.mjs';
import { trainingMasteryMinimum } from '../../../src/lib/training/sessionAttemptContract.mjs';
import {
  isTrainingAttemptContractError,
  isTrainingQuestionCampaignEligible,
  prepareTrainingAttemptDelivery,
  recordTrainingQuestionsServedForAttempt,
  recoverTrainingAttemptHand,
} from '../../../src/lib/training/trainingAttemptDelivery.mjs';
import {
  normalizeTrainingGameMode,
  normalizeTrainingHandSelection,
  trainingQuestionMatchesSelection,
} from '../../../src/lib/training/questionSelectionContract.mjs';
import {
  buildTrainingCacheRow,
  cacheQuestionFromRow,
  cacheRowIsServingEligible,
  withPersistedCacheReceipt,
} from '../../../src/lib/training/cacheTruthPersistence.mjs';
import { verifyDrillPackToken } from '../../../src/lib/training/drillPackSigner.mjs';
import { fetchValidatedPioV31SpotById } from '../../../src/lib/training/pioV31Spot.mjs';
import { buildPioV31Question, pioV31ReachedHoldings } from '../../../src/lib/training/pioV31Question.mjs';

// ── Lazy DeterministicGTOEngine loader (off V31 hot path) ───────
let _deterministicEnginePromise = null;
async function loadDeterministicGTOEngine() {
  if (!_deterministicEnginePromise) {
    _deterministicEnginePromise = (async () => {
      let engineMod;
      let patchesMod;
      if (typeof __webpack_require__ === 'undefined' && typeof require === 'function') {
        try {
          const engineSpec = ['..', '..', '..', 'src', 'engines', 'DeterministicGTOEngine'].join('/');
          const patchesSpec = ['..', '..', '..', 'src', 'engines', 'deterministicEnginePatches'].join('/');
          const reqFn = require;
          engineMod = reqFn(engineSpec);
          patchesMod = reqFn(patchesSpec);
        } catch {
          [engineMod, patchesMod] = await Promise.all([
            import('../../../src/engines/DeterministicGTOEngine'),
            import('../../../src/engines/deterministicEnginePatches'),
          ]);
        }
      } else {
        [engineMod, patchesMod] = await Promise.all([
          import('../../../src/engines/DeterministicGTOEngine'),
          import('../../../src/engines/deterministicEnginePatches'),
        ]);
      }
      const deterministicEngine = engineMod?.deterministicEngine || engineMod?.default?.deterministicEngine || engineMod?.default;
      const applyDeterministicEnginePatches = patchesMod?.applyDeterministicEnginePatches || patchesMod?.default?.applyDeterministicEnginePatches;
      if (deterministicEngine && typeof applyDeterministicEnginePatches === 'function') {
        applyDeterministicEnginePatches(deterministicEngine);
      }
      return deterministicEngine;
    })().catch((err) => {
      _deterministicEnginePromise = null;
      throw err;
    });
  }
  return _deterministicEnginePromise;
}

const ANTI_CHEAT_SOLVER_ID_KEYS = new Set([
  'artifactId',
  'solverArtifactId',
  'solverScenarioHash',
]);

function stripPreAnswerSolverIdentifiers(value, { stripScenarioHash = false } = {}) {
  if (Array.isArray(value)) return value.map((item) => stripPreAnswerSolverIdentifiers(item, { stripScenarioHash }));
  if (!value || typeof value !== 'object') return value;
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (ANTI_CHEAT_SOLVER_ID_KEYS.has(k) || (stripScenarioHash && k === 'scenarioHash')) continue;
    out[k] = k === '_gradingContext' ? v : stripPreAnswerSolverIdentifiers(v, { stripScenarioHash });
  }
  return out;
}

function attachServerTiming(res) {
  const start = Date.now();
  const apply = () => {
    if (!res.headersSent && typeof res.setHeader === 'function') {
      res.setHeader('Server-Timing', `app;dur=${Date.now() - start}`);
    }
  };
  if (typeof res.json === 'function') {
    const origJson = res.json.bind(res);
    res.json = (...args) => {
      apply();
      return origJson(...args);
    };
  }
  if (typeof res.end === 'function') {
    const origEnd = res.end.bind(res);
    res.end = (...args) => {
      apply();
      return origEnd(...args);
    };
  }
}

// ── Lazy Supabase getter (SSG-safe) ─────────────────────────────
let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    _supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY
    );
  }
  return _supabase;
}

export default async function handler(req, res) {
  try {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization');
    withTiming(res);
    attachServerTiming(res);
    if (!applyRateLimit(req, res, QUESTION_DELIVERY_LIMIT)) return;

    // BUG #245 FIX: Require JWT auth
    const _token = req.headers.authorization?.replace('Bearer ', '');
    if (!_token) return res.status(401).json({ success: false, error: 'Auth required' });
    const { user: authUser, error: authErr, status: authStatus } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
    const _authUser = authData?.user;
    if (authErr || !_authUser) {
      return res.status(authStatus === 503 ? 503 : 401).json({
        success: false,
        error: authStatus === 503 ? 'Session verification unavailable' : 'Invalid token',
      });
    }

    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    const {
      gameId: rawGameId,
      level: rawLevel = 1,
      engineType: rawEngine = 'PIO',
      difficulty: rawDifficulty = 'standard',
      sessionId: rawSessionId,
      handOrdinal: rawHandOrdinal = '1',
      gameMode: rawGameMode,
      handSelection: rawHandSelection,
      targetStreet: rawTargetStreet,
      targetPositions: rawTargetPositions,
      variant: rawVariant,
      bettingStructure: rawBettingStructure,
      format: rawFormat,
      mode: rawStudyMode,
      pack: rawDrillPack,
      artifactId: rawArtifactId,
      holding: rawRequestedHolding,
      duelToken: rawDuelToken,
      matchCode: rawMatchCode,
      source: rawSource,
      rated: rawRated,
    } = req.query;
    const competitiveAntiCheat = Boolean(
      (typeof rawDuelToken === 'string' && rawDuelToken.trim().length > 0)
      || (typeof rawMatchCode === 'string' && rawMatchCode.trim().length > 0)
      || String(rawSource || '').trim().toLowerCase() === 'pvp-blitz'
      || String(rawSource || '').trim().toLowerCase() === 'daily-challenge'
      || rawRated === true
      || String(rawRated || '').trim().toLowerCase() === 'true'
      || String(rawRated || '').trim() === '1',
    );
    const rawPackStr = typeof rawDrillPack === 'string' ? rawDrillPack.trim() : '';
    let activeDrillPack = null;
    if (rawPackStr && !rawPackStr.startsWith('sp1.')) {
      const drillPackVerified = verifyDrillPackToken(rawPackStr);
      if (!drillPackVerified?.ok) {
        return res.status(400).json({ success: false, error: `Invalid drill pack token (${drillPackVerified?.reason || 'invalid'})` });
      }
      activeDrillPack = drillPackVerified.pack;
    }
    const studyMode = sanitizeParam(rawStudyMode, 24)?.toLowerCase()
      || (activeDrillPack?.mode && activeDrillPack.mode !== 'standard' ? String(activeDrillPack.mode).toLowerCase() : '');
    const rawArtifactStr = typeof rawArtifactId === 'string' ? rawArtifactId.trim() : '';
    const UUID_RE_PARAM = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (rawArtifactStr && !UUID_RE_PARAM.test(rawArtifactStr)) {
      return res.status(400).json({ success: false, error: 'Invalid artifactId format' });
    }
    const requestedArtifactId = rawArtifactStr || '';
    const requestedHoldingRaw = sanitizeParam(rawRequestedHolding, 16);
    // [2026-12-10, WH-E2] A rated, PvP, duel or daily-challenge delivery is
    // scored against other players, so the caller may not name the exact
    // solver spot (artifactId) or holding it is dealt: both are answer-revealed
    // in Spot Lab and Solutions. No client sends either with those flags; the
    // linked-node and "play this spot" flows send neither.
    if (competitiveAntiCheat && (requestedArtifactId || requestedHoldingRaw)) {
      return res.status(400).json({
        success: false,
        code: 'TRAINING_SPOT_CHOICE_NOT_ALLOWED',
        error: 'A scored match deals its own spots.',
      });
    }
    const gameId = sanitizeParam(rawGameId, 100) || (activeDrillPack ? activeDrillPack.gameId : '');
    const normalizedRawVariant = (sanitizeParam(rawVariant, 16) || activeDrillPack?.variant || '').toLowerCase();
    const mappedRawVariant = ['plo8', 'omaha8', 'plo_hilo', 'plo-hi-lo', 'plo_hi_lo', 'omaha_hi_lo', 'flo8', 'o8'].includes(normalizedRawVariant)
      ? 'plo8'
      : ['plo6', 'omaha6', 'plo-6', '6-card-plo'].includes(normalizedRawVariant)
        ? 'plo6'
        : ['plo5', 'omaha5', 'plo-5', '5-card-plo'].includes(normalizedRawVariant)
          ? 'plo5'
          : ['plo4', 'plo', 'omaha', 'omaha4', 'plo-4', '4-card-plo', 'flo'].includes(normalizedRawVariant)
            ? 'plo4'
            : ['nlh', 'holdem', 'nlhe', 'flh'].includes(normalizedRawVariant)
              ? 'nlh'
              : normalizedRawVariant;
    const requestedVariant = ['nlh', 'plo4', 'plo5', 'plo6', 'plo8'].includes(mappedRawVariant)
      ? mappedRawVariant
      : null;
    const normalizedRawBettingStructure = sanitizeParam(rawBettingStructure, 24)?.toLowerCase() || '';
    const requestedBettingStructure = ['no_limit', 'pot_limit', 'fixed_limit'].includes(normalizedRawBettingStructure)
      ? normalizedRawBettingStructure
      : null;
    const normalizedRawFormat = (sanitizeParam(rawFormat, 24) || activeDrillPack?.format || '').toLowerCase();
    const requestedFormat = ['cash', 'mtt', 'spins', 'hu', '9max'].includes(normalizedRawFormat)
      ? normalizedRawFormat
      : null;
    const level = Math.min(12, Math.max(1, parseInt(rawLevel, 10) || 1));
    const engineType = ['PIO', 'CHART', 'SCENARIO'].includes(rawEngine) ? rawEngine : 'PIO';
    const difficulty = ['beginner', 'standard', 'expert', 'simple', 'grouped', 'exact'].includes(String(rawDifficulty).toLowerCase())
      ? String(rawDifficulty).toLowerCase()
      : 'standard';
    const requestedSessionId = sanitizeParam(rawSessionId, 180);
    const hasExplicitSessionId = Boolean(requestedSessionId);
    const trainingSessionId = requestedSessionId || createTrainingSessionId();
    const packStreet = activeDrillPack?.street && activeDrillPack.street !== 'all'
      ? String(activeDrillPack.street).trim().toLowerCase()
      : '';
    const validStreets = new Set(['preflop', 'flop', 'turn', 'river']);
    const requestedStreet = String(rawTargetStreet || packStreet || '').trim().toLowerCase();
    const gameMode = normalizeTrainingGameMode(rawGameMode || (packStreet && validStreets.has(packStreet) ? 'street' : undefined));
    const handSelection = normalizeTrainingHandSelection(rawHandSelection);
    const targetStreet = gameMode === 'street' && validStreets.has(requestedStreet)
      ? requestedStreet
      : null;
    if (gameMode === 'street' && !targetStreet) {
      return res.status(400).json({
        success: false,
        error: 'A valid targetStreet is required for street training.',
        code: 'TRAINING_ATTEMPT_SELECTION_INVALID',
      });
    }
    const packPos = activeDrillPack?.position && activeDrillPack.position !== 'all'
      ? String(activeDrillPack.position).trim().toUpperCase()
      : '';
    const rawPosCombined = rawTargetPositions || packPos;
    const targetPositions = rawPosCombined
      ? String(rawPosCombined)
          .split(',')
          .map((p) => p.trim().toUpperCase())
          .filter((p) => ['UTG', 'MP', 'CO', 'BTN', 'SB', 'BB', 'HJ', 'LJ', 'UTG+1', 'UTG+2', 'MP+1'].includes(p))
      : null;
    const attemptSelection = {
      gameMode,
      handSelection,
      targetStreet,
      ...(targetPositions && targetPositions.length > 0 ? { targetPositions } : {}),
      ...(requestedVariant ? { variant: requestedVariant } : {}),
      ...(requestedBettingStructure ? { bettingStructure: requestedBettingStructure } : {}),
      ...(requestedFormat ? { format: requestedFormat } : {}),
    };
    const exerciseBank = hasReviewedExerciseBank(gameId);
    const mixedExerciseBank = !exerciseBank
      && typeof questionReviewGate.reviewedBankComposition === 'function'
      && questionReviewGate.reviewedBankComposition(gameId).mode === 'mixed';
    const hasAnyExerciseBank = exerciseBank || mixedExerciseBank;
    const isExerciseRow = (row) => Boolean(
      hasAnyExerciseBank
      && (typeof questionReviewGate.isReviewedExerciseRow === 'function'
        ? questionReviewGate.isReviewedExerciseRow(row, gameId)
        : row?.question_data?.scenario?.isCatalogExercise === true),
    );
    const mathRevision = hasAnyExerciseBank ? '' : distinctMathCurriculumSuffix(gameId, requestedVariant || (isDefaultPlo4Game(gameId) ? 'plo4' : 'nlh'), {
      targetStreet, bettingStructure: requestedBettingStructure,
    });
    const handOrdinal = Math.min(
      trainingMasteryMinimum(level),
      Math.max(1, Number.parseInt(rawHandOrdinal, 10) || 1),
    );
    // BUG FIX: was reading userId from query — IDOR; use JWT identity instead
    const userId = _authUser.id;

    if (!gameId) {
      return res.status(400).json({ success: false, error: 'gameId required' });
    }

    try {
      // ═══════════════════════════════════════════════════════════════════
      // STEP 1: GET COMPREHENSIVE GAME CONFIGURATION
      // ═══════════════════════════════════════════════════════════════════
      const TRAINING_LIBRARY = require('../../../src/data/TRAINING_LIBRARY').default;
      const game = TRAINING_LIBRARY.find((g) => g.id === gameId);

      if (!game) {
        return res.status(404).json({ success: false, error: 'Game not found' });
      }

      if (!trainingGameHasReviewedQuestions(gameId)) {
        return res.status(422).json(trainingQuestionReviewUnavailableBody());
      }

      // Get comprehensive game configuration
      const gameConfig = getGameConfig(gameId);
      const gameType = gameConfig.gameType; // 'cash', 'tournament', or 'sng'
      const preferredEngine = gameConfig.engine; // 'PIO', 'CHART', or 'SCENARIO'
      const conceptEngine = gameId.startsWith('psy-') ? preferredEngine : null;
      const sourceOfTruth = pioQueryService.getGameConfig(gameId)?.sourceOfTruth;
      let rejectedForReview = false;
      const buildCanonicalCandidate = (candidate, sourceRow = null, kindOverride = null) => {
        const rowIsExercise = exerciseBank || (mixedExerciseBank && (isExerciseRow(sourceRow) || candidate?.scenario?.isCatalogExercise === true));
        const row = buildTrainingCacheRow({
          question: candidate,
          questionId: sourceRow?.question_id || candidate?.id,
          gameId,
          questionKind: rowIsExercise ? 'PIO' : kindOverride || (preferredEngine === 'SCENARIO' ? 'SCENARIO'
            : sourceOfTruth === 'ICMIZER' ? 'CHART' : 'PIO'),
          gameType: rowIsExercise ? exerciseGameType(gameId) : String(gameId).startsWith('mtt-') ? 'tournament'
            : String(gameId).startsWith('spins-') ? 'sng' : 'cash',
          level: rowIsExercise || gameId === 'adv-002' || isFixedFlopGame(gameId) || (['adv-006', 'adv-013'].includes(gameId) && sourceRow?.question_data?.scenario?.isExactArithmetic) ? 1 : reviewedCacheLevel(conceptEngine, sourceRow, level),
          generatedAt: sourceRow?.generated_at || new Date().toISOString(),
          id: sourceRow?.id || null,
        });
        try {
          assertTrainingQuestionReviewed(row.question_data, applyDifficultyToQuestion(row.question_data, difficulty), gameId);
        } catch (error) {
          if (error?.code === 'TRAINING_QUESTION_REVIEW_REQUIRED') rejectedForReview = true;
          throw error;
        }
        return row;
      };

      // Retry an already-registered ordinal from its immutable attempt
      // manifest before consulting the mutable serving cache. A refresh may
      // remove or replace the source row, but it cannot erase a hand that won
      // the original registration race.
      let attemptConfig = attemptSelection;
      let recovered = null;
      let recoveryFailure = null;
      const recoverWithConfig = (config) => recoverTrainingAttemptHand({
        supabase: getSupabase(),
        userId,
        clientSessionId: trainingSessionId,
        gameId,
        level,
        sessionKind: 'campaign',
        difficultyMode: difficulty,
        requestedHands: trainingMasteryMinimum(level),
        handOrdinal,
        config,
        questionSelection: attemptSelection,
        includeAllocatedQuestionIds: Boolean(mathRevision),
      });
      if (hasExplicitSessionId) {
        try {
          recovered = await recoverWithConfig(attemptConfig);
        } catch (initialRecoveryError) {
          const canResumePredecessorConfig = initialRecoveryError?.code === 'TRAINING_ATTEMPT_NONCE_CONFLICT'
            && attemptSelection.gameMode === 'full'
            && attemptSelection.handSelection === 'all'
            && attemptSelection.targetStreet === null;
          if (canResumePredecessorConfig) {
            // The immediately preceding release bound this nonce to
            // { engineType }. Open attempts expire after 24 hours, so this exact
            // compatibility retry is bounded. Constrained drills never use it.
            attemptConfig = { engineType };
            try {
              recovered = await recoverWithConfig(attemptConfig);
            } catch (legacyRecoveryError) {
              recoveryFailure = legacyRecoveryError;
            }
          } else {
            recoveryFailure = initialRecoveryError;
          }
        }
      }
      if (recoveryFailure) {
        console.warn('[Training] Attempt recovery failed:', recoveryFailure?.message || recoveryFailure);
        if (isTrainingAttemptContractError(recoveryFailure)) {
          return res.status(recoveryFailure.status || 409).json({
            success: false,
            error: recoveryFailure.message,
            code: recoveryFailure.code,
          });
        }
        return res.status(503).json(trainingPersistenceUnavailableBody());
      }
      if (recovered?.questions?.length === 1) {
        await recordTrainingQuestionsServedForAttempt(getSupabase(), {
          userId,
          delivery: recovered,
        });
        const recoveredQuestion = recovered.questions[0];
        const clientRecoveredQuestion = competitiveAntiCheat
          ? stripPreAnswerSolverIdentifiers(recoveredQuestion)
          : recoveredQuestion;
        return res.status(200).json({
          success: true,
          question: clientRecoveredQuestion,
          level,
          sessionId: trainingSessionId,
          attemptId: recovered.attemptId,
          sessionKind: recovered.sessionKind,
          targetHands: recovered.targetHands,
          passThreshold: TRAINING_CONFIG.passThresholds[level] || 85,
          gameType,
          engineType,
          ...(requestedVariant ? { variant: requestedVariant } : {}),
          ...(requestedBettingStructure ? { bettingStructure: requestedBettingStructure } : {}),
          ...(requestedFormat ? { format: requestedFormat } : {}),
        });
      }

      // ═══════════════════════════════════════════════════════════════════
      // STEP 2 & 3: PARALLEL SEEN QUESTIONS & CACHED QUESTIONS READ
      // ═══════════════════════════════════════════════════════════════════
      // Cache rows are the canonical truth: pre-rebalanced (Phase 77/78/79/80
      // pedagogical curve), pre-enriched (Phase 83/88 contextual explanations),
      // and pre-validated (Phase 82 integrity audit: 0 issues across 27,413 rows).
      // Fresh-from-solver regeneration loses all of that pedagogical work, so
      // we try cache FIRST and fall back to engines only on cache miss.
      const seatError = exerciseBank ? exerciseSelectionError(gameId, attemptSelection, targetPositions) : gameId === 'adv-002' ? suitComparisonSelectionError(attemptSelection, targetPositions) : !requestedArtifactId && fixedMathSeatError(mathRevision, targetPositions);
      if (seatError) {
        return res.status(422).json({ success: false, code: 'TRAINING_ATTEMPT_SELECTION_INVALID', error: seatError });
      }
      const allocatedQuestionIds = new Set(recovered?.allocatedQuestionIds || []);
      let seenQuestionIds = [];
      let question = null;
      let canonicalPayload = null;
      let adaptiveReason = null;

      // Direct validated solver node serving (Play Full Hand multi-street & Flip Seat)
      // Delegates to pioV31Spot.fetchValidatedPioV31SpotById so get-question.js never
      // performs an unguarded direct table read. Fails closed if requestedArtifactId
      // is missing or unservable instead of silently serving an unrelated spot.
      if (requestedArtifactId) {
        const resolved = await fetchValidatedPioV31SpotById(getSupabase(), requestedArtifactId);
        if (!resolved?.row || !resolved?.read?.ok) {
          return res.status(404).json({
            success: false,
            error: 'Requested solver artifact was not found or is not servable.',
          });
        }
        const { row: directRow, read } = resolved;
        const reached = pioV31ReachedHoldings(read);
        let chosenHolding = null;
        if (requestedHoldingRaw) {
          const toks = requestedHoldingRaw.replace(/[\s,]+/g, '');
          if (toks.length === 4) {
            const c0 = `${toks[0].toUpperCase()}${toks[1].toLowerCase()}`;
            const c1 = `${toks[2].toUpperCase()}${toks[3].toLowerCase()}`;
            const found = reached.find((r) => (
              (r.holding[0] === c0 && r.holding[1] === c1)
              || (r.holding[0] === c1 && r.holding[1] === c0)
            ));
            if (found) chosenHolding = found.holding;
          }
        }
        if (!chosenHolding && reached.length > 0) {
          chosenHolding = reached[Math.floor(Math.random() * reached.length)].holding;
        }
        if (!chosenHolding) {
          return res.status(422).json({
            success: false,
            error: 'Requested solver artifact has no reached holdings.',
          });
        }
        const built = buildPioV31Question(directRow, chosenHolding, { gameId });
        if (!built.ok) {
          return res.status(422).json({
            success: false,
            error: `Requested solver artifact could not be materialized (${built.reason || 'invalid'}).`,
          });
        }
        const enforced = enforceTrainingQuestionContract(built.question);
        if (!enforced.questionContract?.valid) {
          return res.status(422).json({
            success: false,
            error: 'Requested solver artifact failed training question contract validation.',
          });
        }
        question = enforced;
        canonicalPayload = buildCanonicalCandidate(enforced, null, 'PIO');
      }

      if (!question) {
        const seenPromise = userId
          ? runTrainingPersistenceQuery(
              () => {
                  let query = getSupabase().from('user_seen_questions')
                      .select('question_id').eq('user_id', userId).eq('game_id', gameId);
                  // Older levels and retired revisions must not crowd a returning player's
                  // current authored problems out of the bounded history read.
                  if (exerciseBank) query = query.like('question_id', `curated_${gameId}_L1_exercise_%`);
                  else if (mathRevision) query = query.like('question_id', `curated_${gameId}_L${['adv-006', 'adv-013'].includes(gameId) ? 1 : level}_math_%${mathRevision}`);
                  return query.limit(100);
              },
              { label: 'GetQuestion:seen-read' },
            ).catch((seenError) => {
              // Seen history is an optimization, not grading truth. Bound the wait
              // and continue without de-duplication rather than hanging delivery.
              console.warn('[Training] Seen history unavailable; continuing without exclusion:', seenError.message);
              return { data: [] };
            })
          : Promise.resolve({ data: [] });

        const cachePromise = readReviewedTrainingQuestionCandidates(
          gameId,
          () => {
            let query = getSupabase()
              .from('training_question_cache')
              .select('id, question_data, question_id, engine_type, question_kind, canonical_policy, source_classification, quality_status, policy_version, policy_checksum, generated_at, source_created_at, level')
              .eq('game_id', gameId)
              .in('quality_status', ['active', 'active_fallback']);
            if (!mixedExerciseBank) {
              query = reviewedCacheScope(query, conceptEngine, exerciseBank || gameId === 'adv-002' || isFixedFlopGame(gameId) || (['adv-006', 'adv-013'].includes(gameId) && mathRevision) ? 1 : level);
            }
            // Same rule as batch-preload: a validated Pio catalog game reads
            // its solver spots, and an ICMIZER chart game reads its audited
            // chart rows newest-first so older legacy/curated rows cannot crowd them out.
            // A mixed bank reads both its reviewed solver and reviewed exercise rows.
            const declaredCacheCfg = pioQueryService.getGameConfig(gameId);
            if (exerciseBank) {
              query = query.eq('source_classification', 'CURATED').eq('question_kind', 'PIO');
            } else if (mixedExerciseBank) {
              query = query.in('source_classification', ['SOLVER_EXACT', 'CHART_AUDITED', 'CURATED']);
            } else if (declaredCacheCfg?.validatedPioCatalog === true) {
              query = query.eq('source_classification', 'SOLVER_EXACT').like('question_id', 'pio31:%');
            } else if (declaredCacheCfg?.sourceOfTruth === 'ICMIZER') {
              query = query.eq('source_classification', 'CHART_AUDITED').order('generated_at', { ascending: false });
            } else if (distinctMathCurriculumSuffix(gameId, requestedVariant || (isDefaultPlo4Game(gameId) ? 'plo4' : 'nlh'))) {
              query = query.order('generated_at', { ascending: false });
            }
            return query;
          },
          { runQuery: (queryFactory) => runTrainingPersistenceQuery(queryFactory, { label: 'GetQuestion:cache-read' }) },
        ).then((cachedResult) => ({ data: cachedResult?.data, error: cachedResult?.error || null }))
          .catch((cacheError) => ({ data: null, error: cacheError }));

        const [seenOutcome, cacheOutcome] = await Promise.all([seenPromise, cachePromise]);
        seenQuestionIds = (seenOutcome?.data || []).map((s) => s.question_id);

        if (cacheOutcome.error) {
          if (isTrainingPersistenceUnavailable(cacheOutcome.error)) {
            return res.status(503).json(trainingPersistenceUnavailableBody());
          }
          throw cacheOutcome.error;
        }
        const cachedQuestions = cacheOutcome.data;

        // roadmap #16 -- same declared-street rule the batch route applies. The
        // cache is the primary source here too (Phase 92 reorder), so a game
        // that declares a street must not be handed a cached row of another
        // one; when the filter empties the pool the engine path below runs,
        // which is the correct source for a declaration the cache predates.
        const targetVariantFilter = requestedVariant
          || (isDefaultPlo4Game(gameId) ? 'plo4' : null);
        const expectedHoleCardCount = targetVariantFilter === 'plo6' ? 6
          : targetVariantFilter === 'plo5' ? 5
          : (targetVariantFilter === 'plo4' || targetVariantFilter === 'plo8') ? 4
          : targetVariantFilter === 'nlh' ? 2
          : null;
        const expectedEngineModule = targetVariantFilter === 'plo8' ? 'plo8-brain.js'
          : targetVariantFilter === 'plo6' ? 'plo6-brain.js'
          : targetVariantFilter === 'plo5' ? 'plo5-brain.js'
          : targetVariantFilter === 'plo4' ? 'plo-core.js'
          : targetVariantFilter === 'nlh' ? 'holdem-brain.js'
          : null;
        const eligibleCached = filterCachedRowsForGame(
          (cachedQuestions || [])
            .map((row) => ({ ...row, question_data: cacheQuestionFromRow(row) }))
            .filter((row) => cacheRowIsServingEligible(row)
              && !allocatedQuestionIds.has(row.question_id)
              && (hasAnyExerciseBank || conceptEngine === 'SCENARIO' || isFixedFlopGame(gameId)
                || ['adv-002','adv-006','adv-013'].includes(gameId) || !seenQuestionIds.includes(row.question_id))),
          pioQueryService.getGameConfig(gameId),
          exerciseBank
            ? { exerciseGameId: gameId }
            : mixedExerciseBank
              ? { allowMixedExerciseGameId: gameId }
              : {},
        ).map((row) => ({
          ...row,
          question_data: normalizeCampaignQuestionWithoutFabrication(row?.question_data),
        })).filter((row) => {
          const q = row.question_data;
          const declaredForRow = pioQueryService.getGameConfig(gameId);
          if (!q || !matchesFiniteMathCampaign(q, gameId, level, mathRevision) || !trainingQuestionMatchesSelection(q, attemptSelection)) return false;
          if (exerciseBank) return q.scenario?.isCatalogExercise === true;
          if (mixedExerciseBank && isExerciseRow(row)) return q.scenario?.isCatalogExercise === true;
          if (!conceptFitsPokerRules(q.scenario?.spotType,
            requestedVariant || q.scenario?.variant,
            requestedBettingStructure || declaredForRow?.bettingStructure)) return false;
          if (declaredForRow?.sourceOfTruth === 'ICMIZER'
            && /^(mtt|sng|spins?)-/i.test(String(gameId))
            && String(q.type || '').toUpperCase() === 'CHART'
            && !isAuditedTournamentChartScenarioHash(q.scenario?.chartScenarioHash)) {
            return false;
          }
          const standalonePsychology = isStandalonePsychologyQuestion(q, declaredForRow);
          if (Array.isArray(targetPositions) && targetPositions.length > 0) {
            if (standalonePsychology && !(targetPositions.length === 1 && targetPositions[0] === 'BTN')) return false;
            const heroPos = String(q.scenario?.heroPosition || q.scenario?.position || '').toUpperCase();
            if (heroPos && !targetPositions.includes(heroPos)) return false;
          }
          if (expectedHoleCardCount !== null && !((standalonePsychology || (gameId === 'adv-002' && q.scenario?.isSuitComparison) || (['adv-006', 'adv-013'].includes(gameId) && q.scenario?.isExactArithmetic)) && targetVariantFilter === 'nlh')) {
            const cards = Array.isArray(q.heroCards) ? q.heroCards : [];
            if (cards.length !== expectedHoleCardCount) return false;
            // A sealed exact solver question states its variant in its key.
            if (pioQueryService.getGameConfig(gameId)?.validatedPioCatalog === true
              && q.solverPolicy?.kind === 'exact'
              && q.solverPolicy?.key?.variant === targetVariantFilter) return true;
            const rowEngine = String(q.scenario?.brainEvaluation?.engineModule || '');
            if (!rowEngine) return false;
            if (expectedEngineModule && rowEngine !== expectedEngineModule) return false;
            if (targetVariantFilter === 'plo8' && !q.scenario?.hiLo && q.scenario?.variant !== 'plo8') return false;
            if (targetVariantFilter === 'plo4' && (q.scenario?.hiLo || q.scenario?.variant === 'plo8')) return false;
          }
          return true;
        });

        if (eligibleCached && eligibleCached.length > 0) {
          // History is a preference. Current-attempt allocations remain excluded above.
          const unseen = eligibleCached.filter(row => !seenQuestionIds.includes(row.question_id));
          let pool = unseen.length ? unseen : eligibleCached;
          // Auto-Adaptive Leak-Weighted Arena Mode (40% highest EV-loss leaks, 30% due SM-2 reviews, 30% fresh solver spots)
          if (studyMode === 'adaptive' && userId) {
            try {
              const roll = Math.random();
              if (roll < 0.40) {
                const leakAnsRes = await runTrainingPersistenceQuery(
                  () => getSupabase()
                    .from('training_answers')
                    .select('street, hero_position, ev_loss, ev_loss_measured')
                    .eq('user_id', userId)
                    .eq('is_correct', false)
                    .order('answered_at', { ascending: false })
                    .limit(80),
                  { label: 'GetQuestion:adaptive-leaks' },
                );
                const leakRows = !leakAnsRes?.error && Array.isArray(leakAnsRes?.data) ? leakAnsRes.data : [];
                if (leakRows.length > 0) {
                  // Aggregate by (street, hero_position) summing EV loss (fallback weight 0.25 BB when unmeasured)
                  const buckets = new Map();
                  for (const r of leakRows) {
                    const st = String(r.street || '').toLowerCase();
                    const pos = String(r.hero_position || '').toUpperCase();
                    if (!st && !pos) continue;
                    const key = `${st}|${pos}`;
                    const w = r.ev_loss_measured === true && Number.isFinite(Number(r.ev_loss))
                      ? Math.max(0.1, Number(r.ev_loss))
                      : 0.25;
                    const cur = buckets.get(key) || { street: st, position: pos, weight: 0 };
                    cur.weight += w;
                    buckets.set(key, cur);
                  }
                  const topBucket = [...buckets.values()].sort((a, b) => b.weight - a.weight)[0];
                  if (topBucket) {
                    const exactMatch = eligibleCached.filter((row) => {
                      const sc = row.question_data?.scenario || {};
                      const rowSt = String(sc.street || '').toLowerCase();
                      const rowPos = String(sc.heroPosition || sc.position || '').toUpperCase();
                      return (!topBucket.street || rowSt === topBucket.street)
                        && (!topBucket.position || rowPos === topBucket.position);
                    });
                    const looseMatch = exactMatch.length > 0 ? exactMatch : eligibleCached.filter((row) => {
                      const sc = row.question_data?.scenario || {};
                      const rowSt = String(sc.street || '').toLowerCase();
                      const rowPos = String(sc.heroPosition || sc.position || '').toUpperCase();
                      return (topBucket.street && rowSt === topBucket.street)
                        || (topBucket.position && rowPos === topBucket.position);
                    });
                    if (looseMatch.length > 0) {
                      pool = looseMatch;
                      const labelParts = [topBucket.position, topBucket.street].filter(Boolean);
                      adaptiveReason = `Leak-Targeted (${labelParts.join(' · ') || 'Top Leak'})`;
                    }
                  }
                }
              } else if (roll < 0.70) {
                const sm2Res = await runTrainingPersistenceQuery(
                  () => getSupabase()
                    .from('training_tool_records')
                    .select('data')
                    .eq('user_id', userId)
                    .eq('tool_id', 'sm2-leak-queue-bridge')
                    .order('updated_at', { ascending: false })
                    .limit(20),
                  { label: 'GetQuestion:adaptive-sm2' },
                );
                const sm2Rows = !sm2Res?.error && Array.isArray(sm2Res?.data) ? sm2Res.data : [];
                if (sm2Rows.length > 0) {
                  const sm2Streets = new Set(sm2Rows.map((r) => String(r?.data?.street || '').toLowerCase()).filter(Boolean));
                  const sm2Matched = eligibleCached.filter((row) => sm2Streets.has(String(row.question_data?.scenario?.street || '').toLowerCase()));
                  if (sm2Matched.length > 0) {
                    pool = sm2Matched;
                    adaptiveReason = 'Spaced-Repetition Review';
                  }
                }
              }
              if (!adaptiveReason) adaptiveReason = 'Fresh Solver Rotation';
            } catch (_) {
              adaptiveReason = 'Fresh Solver Rotation';
            }
          }
          const randomIndex = Math.floor(Math.random() * pool.length);
          const randomizedCandidates = [
            ...pool.slice(randomIndex),
            ...pool.slice(0, randomIndex),
          ];
          for (const candidateRow of preferReviewedLevel(randomizedCandidates, conceptEngine, level)) {
            const candidateQuestion = candidateRow.question_data;
            if (candidateQuestion) {
              candidateQuestion.id = candidateRow.question_id || candidateQuestion.id;
            }
            try {
              const candidatePayload = buildCanonicalCandidate(candidateQuestion, candidateRow);
              question = candidateQuestion;
              canonicalPayload = candidatePayload;
              break;
            } catch (candidateError) {
              console.warn(
                `[Training] Skipping an uncanonicalizable cached candidate ${String(candidateRow.question_id || candidateQuestion?.id || 'unknown')}:`,
                candidateError?.message || candidateError,
              );
            }
          }
        }
      }

      // ═══════════════════════════════════════════════════════════════════
      // STEP 4: DETERMINISTIC ENGINE — FALLBACK (cache miss only)
      // ═══════════════════════════════════════════════════════════════════
      const basePioConfig = pioQueryService.getGameConfig(gameId);
      const pioConfig = basePioConfig ? {
        ...basePioConfig,
        ...(requestedVariant ? { variant: requestedVariant } : {}),
        ...(requestedBettingStructure ? { bettingStructure: requestedBettingStructure } : {}),
      } : basePioConfig;
      const scenarioConfig = getGameScenarioConfig(gameId);

      if (!question && hasAnyExerciseBank) return res.status(422).json(trainingQuestionReviewUnavailableBody());
      if (!question && pioConfig) {
        try {
          const deterministicEngine = await loadDeterministicGTOEngine();
          // Inject service-role client so engine bypasses RLS
          deterministicEngine.setSupabaseClient(getSupabase());
          const generated = await deterministicEngine.generateBatch({
            gameId,
            level: parseInt(level, 10),
            count: mathRevision ? DISTINCT_MATH_CURRICULUM_SIZE
              : gameMode === 'street' || handSelection !== 'all'
              ? Math.min(50, trainingMasteryMinimum(level) * 2)
              : 1,
            seenIds: [
              ...seenQuestionIds.filter((id) => !mathRevision || !String(id).endsWith(mathRevision)),
              ...allocatedQuestionIds,
            ],
            gameConfig: pioConfig,
            targetStreet: targetStreet || undefined,
            targetPositions: (targetPositions && targetPositions.length > 0 ? targetPositions : scenarioConfig?.positions) || undefined,
            scenarioLevels: scenarioConfig?.scenarioLevels || undefined,
            spotTypes: scenarioConfig?.spotTypes || undefined,
            stackDepths: scenarioConfig?.stackDepths || undefined,
            // Same campaign admissibility as batch-preload: see the preflop
            // branch of DeterministicGTOEngine.generateBatch.
            admissibleForCaller: isTrainingQuestionCampaignEligible,
          });
          const generatedCandidates = (generated || [])
            .map((candidate) => normalizeCampaignQuestionWithoutFabrication(candidate))
            .filter((candidate) => candidate && matchesFiniteMathCampaign(candidate, gameId, level, mathRevision)
              && trainingQuestionMatchesSelection(candidate, attemptSelection));
          if (mathRevision && generatedCandidates.length > 1) {
            // Rotate through the finite pool, giving unseen eligible slots priority.
            const offset = Math.floor(Math.random() * generatedCandidates.length);
            generatedCandidates.push(...generatedCandidates.splice(0, offset));
            const history = new Set(seenQuestionIds);
            generatedCandidates.sort((a, b) => Number(history.has(a.id)) - Number(history.has(b.id)));
          }
          for (const candidate of generatedCandidates) {
            try {
              const candidatePayload = buildCanonicalCandidate(candidate);
              question = candidate;
              canonicalPayload = candidatePayload;
              break;
            } catch (candidateError) {
              console.warn(
                `[Training] Skipping an uncanonicalizable generated candidate ${String(candidate?.id || 'unknown')}:`,
                candidateError?.message || candidateError,
              );
            }
          }
          if (question) {
            console.debug(
              `[Training] Deterministic engine served (cache miss): ${question.source}`
            );
          }
        } catch (detErr) {
          console.warn('[Training] ▲ Deterministic engine failed, falling back:', detErr.message);
        }
      }

      // There is deliberately no second, permissive legacy PIO fallback here.
      // The deterministic engine is the sole solver reader because it applies
      // the strict v2 bridge, legacy sanitizer, board/hand checks, and EV gate.
      // If that reader rejects the warehouse row, return an honest unavailable
      // response instead of grading from corrupt data or inventing an action.
      if (!question && preferredEngine === 'SCENARIO') {
    console.debug(`[Training] SCENARIO engine for ${gameId} - engine-only, no Grok.`);
      }

      // ═══════════════════════════════════════════════════════════════════
      // STEP 4: ENGINE-ONLY — No AI fallback
      // Questions come from the deterministic engine's verified sources or the
      // sealed Supabase cache. Local postflop heuristics are never an API fallback.
      // ═══════════════════════════════════════════════════════════════════
      if (!question) {
        console.warn(
          `[Training] No question available for ${gameId} level ${level} - all engines returned empty.`
        );
      }

      if (!question) {
        if (rejectedForReview) return res.status(422).json(trainingQuestionReviewUnavailableBody());
        const constrainedAttempt = gameMode === 'street' || handSelection !== 'all';
        return res.status(constrainedAttempt ? 422 : 404).json({
          success: false,
          error: constrainedAttempt
            ? 'No canonical question satisfies this immutable drill configuration.'
            : 'No questions available',
          code: constrainedAttempt ? 'TRAINING_ATTEMPT_QUESTION_SHORTFALL' : undefined,
          message: constrainedAttempt ? undefined : 'All questions for this game have been completed',
        });
      }

      question = normalizeCampaignQuestionWithoutFabrication(question);
      if (!question) {
        console.warn('[Training] Question rejected by integrity or campaign authority contract.');
        return res.status(422).json({
          success: false,
          error: 'This question did not pass the Training integrity and authority audit.',
          code: 'TRAINING_ATTEMPT_QUESTION_AUTHORITY_INELIGIBLE',
        });
      }

      // Persist the exact post-contract envelope before serving so the answer
      // API can independently regrade the same question. Authority-ineligible
      // legacy, heuristic, simulated, and incomplete rows cannot reach here.
      if (question?.id) {
        if (!canonicalPayload) {
          return res.status(422).json({
            success: false,
            error: 'This question did not pass canonical persistence validation.',
            code: 'TRAINING_ATTEMPT_QUESTION_AUTHORITY_INELIGIBLE',
          });
        }
        try {
          const persisted = await runTrainingPersistenceQuery(
            () => getSupabase()
              .from('training_question_cache')
              .upsert(canonicalPayload, {
                onConflict: 'question_id',
                defaultToNull: false,
              })
              .select('question_id, question_data, canonical_policy, source_classification, quality_status, policy_version, policy_checksum')
              .maybeSingle(),
            { label: 'GetQuestion:canonicalize' },
          );
          if (!persisted.data?.question_id || !persisted.data?.policy_checksum) {
            throw new Error('Canonical cache persistence returned no verifiable receipt');
          }
          question = withPersistedCacheReceipt(canonicalPayload.question_data, persisted.data);
        } catch (canonicalizeError) {
          console.warn('[Training] Refusing to serve an uncanonicalized question:', canonicalizeError.message);
          return res.status(503).json(trainingPersistenceUnavailableBody());
        }
      } else {
        return res.status(422).json({
          success: false,
          error: 'This question has no canonical identifier.',
        });
      }

      assertTrainingQuestionReviewed(question, question, gameId);
      let delivery;
      try {
        delivery = await prepareTrainingAttemptDelivery({
          supabase: getSupabase(),
          userId,
          clientSessionId: trainingSessionId,
          gameId,
          level,
          sessionKind: 'campaign',
          difficultyMode: difficulty,
          requestedHands: trainingMasteryMinimum(level),
          questions: [question],
          handOrdinalStart: handOrdinal,
          requireFullAttempt: false,
          config: attemptConfig,
        });
      } catch (deliveryError) {
        console.warn('[Training] Attempt delivery failed:', deliveryError?.message || deliveryError);
        if (isTrainingAttemptContractError(deliveryError)) {
          return res.status(deliveryError.status || 409).json({
            success: false,
            error: deliveryError.message,
            code: deliveryError.code,
          });
        }
        return res.status(503).json(trainingPersistenceUnavailableBody());
      }
      // The signed, reviewed question is the final presentation. Variant
      // adaptation must happen before review, never after the receipt is issued.
      const servedQuestion = delivery.questions[0];
      try {
        await recordTrainingQuestionsServedForAttempt(getSupabase(), {
          userId,
          delivery,
        });
      } catch (servedAuditError) {
        console.warn('[Training] Delivered question audit failed:', servedAuditError?.message || servedAuditError);
        return res.status(503).json(trainingPersistenceUnavailableBody());
      }

      const clientServedQuestion = competitiveAntiCheat
        ? stripPreAnswerSolverIdentifiers(servedQuestion)
        : servedQuestion;

      return res.status(200).json({
        success: true,
        question: clientServedQuestion,
        level: parseInt(level, 10),
        sessionId: trainingSessionId,
        attemptId: delivery.attemptId,
        sessionKind: delivery.sessionKind,
        targetHands: delivery.targetHands,
        passThreshold: TRAINING_CONFIG.passThresholds[level] || 85,
        gameType, // Return game type for debugging
        engineType,
        ...(requestedVariant ? { variant: requestedVariant } : {}),
        ...(requestedBettingStructure ? { bettingStructure: requestedBettingStructure } : {}),
        ...(requestedFormat ? { format: requestedFormat } : {}),
        ...(adaptiveReason ? { adaptiveReason, studyMode } : {}),
        ...(activeDrillPack ? { drillPack: activeDrillPack } : {}),
      });
    } catch (error) {
      if (error?.code === 'TRAINING_QUESTION_REVIEW_REQUIRED') {
        return res.status(422).json(trainingQuestionReviewUnavailableBody());
      }
      console.warn('[Training] ✕ Get question error:', error);
      return res.status(500).json({ success: false, error: 'Internal server error' });
    }
  } catch (err) {
    try {
      reportApiError(err, req);
    } catch (_reportError) {
      console.warn('[App] Handled exception:', _reportError?.message || _reportError);
    }
    console.warn('[API Error]', err);
    if (!res.headersSent)
      return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// PHASE 28: Dead code removed — 7 deprecated functions with 0 callers:
// buildOptionsFromActions, getPIOQuestion, generateQuestionFromChart,
// generateChartQuestionWithGrok, buildPIOOptions, getChartQuestion,
// getScenarioQuestion
// ═══════════════════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════════════════
// Operation Grok-Sweep (2026-05): generateQuestionWithGrok() removed.
//
// This was a ~180-line LLM-fallback that hallucinated training questions when
// the deterministic engine and Supabase question cache both missed. The main
// handler stopped calling it months ago (see Step 4 — strict engine-only
// policy: 404 instead of synthesizing). The function had no in-tree callers
// and its `getGrokClient` import was already commented out at the top of the
// file, so it would have errored at runtime if ever reached.
//
// We are now committed to the rule: no AI hallucinations for GTO math. The
// SCENARIO/psychology branch in /api/training/explain-answer.js is the ONLY
// remaining LLM call for the training pipeline, and it uses grok-3-mini.
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Losslessly normalize a canonical source row. Missing poker state is an
 * authority failure; this path never manufactures cards, boards, seats,
 * streets, pot geometry, stacks, frequencies, or provenance.
 */
function normalizeCampaignQuestionWithoutFabrication(q) {
  if (!q || typeof q !== 'object' || Array.isArray(q)) return null;
  if (String(q.type || '').toUpperCase() === 'CHART') normalizeAuditedChartQuestion(q);

  // ═══ 2026-07-19 AUDIT FIX: reconcile answer key with solver frequencies
  // BEFORE enrichment. ~7% of cached rows had correctAnswer /
  // correctAnswerText / gtoFrequencies contradicting their own
  // `frequencies` distribution (grading key vs displayed label vs bars). ═══
  reconcileAnswerKey(q);

  // Audited local sources sometimes store the same exact distribution as
  // decimals under `frequencies`. Converting that view to percentages is
  // lossless; no percentage is inferred from the correct-answer key.
  if (!q.gtoFrequencies || Object.keys(q.gtoFrequencies || {}).length === 0) {
    if (q.frequencies && typeof q.frequencies === 'object') {
      const measured = Object.fromEntries(Object.entries(q.frequencies)
        .filter(([, value]) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1)
        .map(([action, value]) => [action, Number((value * 100).toFixed(6))]));
      if (Object.keys(measured).length > 0) q.gtoFrequencies = measured;
    }
  }

  const canonical = enforceTrainingQuestionContract(enforceSolverClaimHonesty(q));
  return isTrainingQuestionValid(canonical) && isTrainingQuestionCampaignEligible(canonical)
    ? canonical
    : null;
}

// Deploy trigger Wed Jan 28 23:02:33 CST 2026
