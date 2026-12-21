import { assertTrainingQuestionReviewed, trainingQuestionReviewUnavailableBody } from '../../../src/lib/training/questionReviewGate.mjs';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { deterministicEngine } from '../../../src/engines/DeterministicGTOEngine';
import { applyDeterministicEnginePatches } from '../../../src/engines/deterministicEnginePatches';
import { pioQueryService } from '../../../src/services/PIOQueryService';
import { applyRateLimit } from '../../../src/lib/apiRateLimit';
import { NEXT_STREET_LIMIT } from '../../../src/lib/training/answerRecordingBudget.mjs';
import { withTiming } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import {
  queryValidatedV31ParentSpot,
  queryValidatedV31ChildSpots,
} from '../../../src/lib/training/pioV31Catalog.mjs';
import {
  authoritativeHandState,
  bindExactContinuationQuestion,
  buildExactContinuationLineage,
  firstCardSet,
  orderDeterministicEducationalCards,
  resolveStrictTrainingContinuation,
  validatePersistedContinuationDecision,
  validatePersistedContinuationDecisionForDifficulty,
  validateStrictTrainingContinuationSnapshotPair,
} from '../../../src/lib/training/trainingContinuationEligibility.mjs';
import {
  prepareTrainingQuestionForDelivery,
  TrainingGradingReceiptError,
  verifyTrainingGradingReceipt,
  verifyTrainingGradingReceiptEnvelope,
} from '../../../src/lib/training/gradingReceipt.mjs';
import {
  buildTrainingQuestionSnapshot,
  readTrainingAttemptContinuation,
  recordTrainingQuestionsServedForAttempt,
  registerTrainingAttemptContinuation,
  trainingAttemptDecisionServeKey,
  trainingQuestionSnapshotMatchesIdentity,
} from '../../../src/lib/training/trainingAttemptDelivery.mjs';
import {
  isTrainingPersistenceUnavailable,
  runTrainingPersistenceQuery,
  trainingPersistenceUnavailableBody,
} from '../../../src/lib/training/trainingPersistence.mjs';
import {
  buildTrainingCacheRow,
  withPersistedCacheReceipt,
} from '../../../src/lib/training/cacheTruthPersistence.mjs';

applyDeterministicEnginePatches(deterministicEngine);

export {
  authoritativeHandState,
  bindExactContinuationQuestion,
  buildExactContinuationLineage,
  orderDeterministicEducationalCards,
  validatePersistedContinuationDecision,
  validatePersistedContinuationDecisionForDifficulty,
};

const V31_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const V31_CARD_RE = /^[2-9TJQKA][cdhs]$/;

function v31TreePrefixOf(scenarioHash) {
  const parts = String(scenarioHash || '').split(':');
  if (parts.length < 3 || parts[0] !== 'v31') return null;
  return `${parts[0]}:${parts[1]}:${parts[2]}:`;
}

function escapeV31LikePrefix(prefix) {
  return String(prefix || '').replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function isV31ContinuationRequest(parentQuestion, body = {}) {
  const parentHash = String(
    parentQuestion?.scenario?.scenarioHash
    || parentQuestion?.solverProvenance?.scenarioHash
    || '',
  ).trim();
  const bodyHash = typeof body?.scenarioHash === 'string' ? body.scenarioHash.trim() : '';
  const bodyArtifactId = typeof body?.artifactId === 'string' ? body.artifactId.trim() : '';
  return parentHash.startsWith('v31:')
    || bodyHash.startsWith('v31:')
    || (Boolean(bodyArtifactId) && V31_UUID_RE.test(bodyArtifactId));
}

function isV31RecoveredSnapshotValid(parentQuestion, childQuestion) {
  const parentHash = String(parentQuestion?.scenario?.scenarioHash || parentQuestion?.solverProvenance?.scenarioHash || '');
  const childHash = String(childQuestion?.scenario?.scenarioHash || childQuestion?.solverProvenance?.scenarioHash || '');
  const parentPrefix = v31TreePrefixOf(parentHash);
  const childPrefix = v31TreePrefixOf(childHash);
  if (!parentPrefix || parentPrefix !== childPrefix) return false;
  const parentBoard = firstCardSet(parentQuestion?.scenario?.boardCards, parentQuestion?.boardCards);
  const childBoard = firstCardSet(childQuestion?.scenario?.boardCards, childQuestion?.boardCards);
  if (childBoard.length !== parentBoard.length + 1) return false;
  return parentBoard.every((card, idx) => childBoard[idx] === card);
}

async function resolveV31NextStreetContinuation({
  supabase,
  parentQuestion,
  persistedAnswerId,
  gameId,
  body = {},
}) {
  const [spotMod, questionMod, contractMod] = await Promise.all([
    import('../../../src/lib/training/pioV31Spot.mjs'),
    import('../../../src/lib/training/pioV31Question.mjs'),
    import('../../../src/lib/training/questionContract.mjs'),
  ]);
  const { readPioV31Spot } = spotMod;
  const { buildPioV31Question } = questionMod;
  const { enforceTrainingQuestionContract, isTrainingQuestionValid } = contractMod;

  let parentScenarioHash = String(
    parentQuestion?.scenario?.scenarioHash
    || parentQuestion?.solverProvenance?.scenarioHash
    || (typeof body?.scenarioHash === 'string' ? body.scenarioHash.trim() : ''),
  ).trim();
  const requestedArtifactId = typeof body?.artifactId === 'string' && V31_UUID_RE.test(body.artifactId.trim())
    ? body.artifactId.trim()
    : (typeof parentQuestion?.solverProvenance?.artifactId === 'string' && V31_UUID_RE.test(parentQuestion.solverProvenance.artifactId)
      ? parentQuestion.solverProvenance.artifactId
      : '');
  let parentGameType = null;
  let parentNodePath = String(parentQuestion?.scenario?.solverNode || '').trim();
  let parentStreet = String(parentQuestion?.scenario?.street || parentQuestion?.street || '').toLowerCase();

  if ((!parentScenarioHash.startsWith('v31:') || !parentNodePath || !parentGameType) && requestedArtifactId) {
    const { data: parentRow } = await runTrainingPersistenceQuery(
      () => queryValidatedV31ParentSpot(supabase, requestedArtifactId),
      { label: 'NextStreet:v31-parent-read' },
    );
    if (parentRow) {
      if (!parentScenarioHash.startsWith('v31:') && typeof parentRow.scenario_hash === 'string') {
        parentScenarioHash = parentRow.scenario_hash;
      }
      parentGameType = parentRow.game_type || null;
      const pNode = parentRow.strategy_matrix_v2?.nodes?.[0];
      if (!parentNodePath && typeof pNode?.complete_public_state?.node === 'string') {
        parentNodePath = pNode.complete_public_state.node;
      }
      if (!parentStreet && parentRow.street) {
        parentStreet = String(parentRow.street).toLowerCase();
      }
    }
  }

  const treePrefix = v31TreePrefixOf(parentScenarioHash);
  if (!treePrefix) {
    return {
      ok: false,
      status: 422,
      code: 'TRAINING_CONTINUATION_V31_PREFIX_INVALID',
      error: 'Unable to resolve V31 multi-street tree prefix for this spot.',
    };
  }

  const parentBoard = firstCardSet(parentQuestion?.scenario?.boardCards, parentQuestion?.boardCards);
  const resolvedStreet = parentStreet || (parentBoard.length === 3 ? 'flop' : parentBoard.length === 4 ? 'turn' : 'river');
  const targetNextStreet = resolvedStreet === 'flop' ? 'turn' : resolvedStreet === 'turn' ? 'river' : null;
  if (!targetNextStreet) {
    return {
      ok: false,
      status: 422,
      code: 'TRAINING_CONTINUATION_TERMINAL_STREET',
      error: 'This hand is already on the river.',
    };
  }

  const holding = Array.isArray(parentQuestion?.heroCards) && parentQuestion.heroCards.length === 2
    ? parentQuestion.heroCards.map((c) => String(c || '').trim())
    : null;
  if (!holding || holding.some((c) => !V31_CARD_RE.test(c))) {
    return {
      ok: false,
      status: 422,
      code: 'TRAINING_CONTINUATION_HOLDING_INVALID',
      error: 'Parent V31 holding is missing or invalid.',
    };
  }

  const policyActions = Array.isArray(parentQuestion?.solverPolicy?.actions)
    ? parentQuestion.solverPolicy.actions
    : [];
  const matchedPolicyAction = policyActions.find(
    (a) => String(a?.id || '').toLowerCase() === String(persistedAnswerId || '').toLowerCase(),
  );
  const bodyActionCode = typeof body?.action === 'string' && /^[a-z0-9_:-]{1,24}$/i.test(body.action.trim())
    ? body.action.trim()
    : '';
  const actionToken = String(matchedPolicyAction?.sourceCode || bodyActionCode || '').trim();
  const requestedCard = typeof body?.card === 'string' && V31_CARD_RE.test(body.card.trim())
    ? body.card.trim()
    : '';
  const parentHeroPosition = String(parentQuestion?.scenario?.heroPosition || '').toUpperCase();

  const escapedPrefix = escapeV31LikePrefix(treePrefix);
  const childResult = await runTrainingPersistenceQuery(
    () => queryValidatedV31ChildSpots(supabase, {
      escapedPrefix,
      targetNextStreet,
      parentGameType,
      limit: 80,
    }),
    { label: 'NextStreet:v31-children-read' },
  );

  const rawRows = Array.isArray(childResult?.data) ? childResult.data : [];
  const holdingSet = new Set(holding);
  const scoredCandidates = [];

  for (const row of rawRows) {
    const read = readPioV31Spot(row);
    if (!read.ok || !Array.isArray(read.spot?.servingBlockers) || read.spot.servingBlockers.length > 0) continue;
    const childBoard = Array.isArray(read.spot.board) ? read.spot.board : [];
    if (childBoard.length !== parentBoard.length + 1) continue;
    if (!parentBoard.every((card, idx) => childBoard[idx] === card)) continue;
    const newCard = childBoard[childBoard.length - 1];
    if (holdingSet.has(newCard)) continue;
    if (requestedCard && newCard !== requestedCard) continue;

    const childNodePath = String(read.node?.complete_public_state?.node || '');
    const exactActionMatch = Boolean(
      parentNodePath && actionToken && (
        childNodePath === `${parentNodePath}:${actionToken}`
        || childNodePath.startsWith(`${parentNodePath}:${actionToken}:`)
      ),
    );
    const descendantMatch = Boolean(parentNodePath && childNodePath.startsWith(`${parentNodePath}:`));
    if (parentNodePath && !descendantMatch) continue;
    const sameHero = Boolean(parentHeroPosition && String(read.spot.heroPosition || '').toUpperCase() === parentHeroPosition);

    const priority = (exactActionMatch ? 100 : 0) + (sameHero ? 20 : 0) - childNodePath.length * 0.01;
    scoredCandidates.push({ row, childBoard, priority });
  }

  scoredCandidates.sort((a, b) => b.priority - a.priority);

  for (const candidate of scoredCandidates) {
    const built = buildPioV31Question(candidate.row, holding, { gameId });
    if (!built.ok || !built.question) continue;
    const enforced = enforceTrainingQuestionContract(built.question);
    if (!isTrainingQuestionValid(enforced)) continue;
    return {
      ok: true,
      canonicalQuestion: enforced,
      nextBoard: candidate.childBoard,
    };
  }

  return {
    ok: false,
    status: 422,
    code: 'TRAINING_CONTINUATION_SOLVER_MISS',
    error: 'No validated V31 next-street node matches this board, action, and holding.',
  };
}

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    _supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
    );
  }
  return _supabase;
}


async function readSnapshot(snapshotKey) {
  const result = await runTrainingPersistenceQuery(
    () => getSupabase().from('training_question_snapshots')
      .select('snapshot_key, source_question_id, game_id, level, content_digest, question_data')
      .eq('snapshot_key', snapshotKey)
      .maybeSingle(),
    { label: 'NextStreet:snapshot-read' },
  );
  return result.data || null;
}

function receiptErrorResponse(res, error) {
  return res.status(error.status || 400).json({
    success: false,
    error: error.message,
    code: error.code,
  });
}

export default async function handler(req, res) {
  try {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization');
    withTiming(res);
    // TRAINING-REQUEST-CAPS-1: one next street per recorded answer at most, so the cap
    // is the live answer ceiling (answerRecordingBudget.mjs), not the generic write cap.
    if (!applyRateLimit(req, res, NEXT_STREET_LIMIT)) return;
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    if (JSON.stringify(req.body || {}).length > 12288) {
      return res.status(413).json({ success: false, error: 'Request body too large' });
    }

    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) return res.status(401).json({ success: false, error: 'Authentication required' });
    const { user, error: authError } = await getServerUserWithFallback(req, getSupabase());
    if (authError || !user) return res.status(401).json({ success: false, error: 'Invalid token' });

    const gradingReceipt = req.body?.gradingReceipt || req.body?.receipt;
    let receiptPayload;
    try {
      ({ payload: receiptPayload } = verifyTrainingGradingReceiptEnvelope(gradingReceipt, {
        userId: user.id,
      }));
    } catch (error) {
      if (error instanceof TrainingGradingReceiptError) return receiptErrorResponse(res, error);
      throw error;
    }

    const parentSnapshot = await readSnapshot(receiptPayload.snapshotKey);
    if (!trainingQuestionSnapshotMatchesIdentity(parentSnapshot, {
      gameId: receiptPayload.gameId,
      level: receiptPayload.level,
    })) {
      return res.status(409).json({
        success: false,
        error: 'The signed parent hand is no longer available. Reload the Arena.',
        code: 'TRAINING_QUESTION_REFRESH_REQUIRED',
      });
    }
    try {
      verifyTrainingGradingReceipt(gradingReceipt, {
        userId: user.id,
        gameId: receiptPayload.gameId,
        questionId: receiptPayload.questionId,
        sessionId: receiptPayload.sessionId,
        attemptId: receiptPayload.attemptId,
        snapshotKey: receiptPayload.snapshotKey,
        canonicalQuestion: parentSnapshot.question_data,
      });
    } catch (error) {
      if (error instanceof TrainingGradingReceiptError) return receiptErrorResponse(res, error);
      throw error;
    }

    const precedingResult = await runTrainingPersistenceQuery(
      () => getSupabase().from('training_answers')
        .select('submission_id, attempt_id, hand_ordinal, decision_ordinal, snapshot_key, user_id, answer_id')
        .eq('user_id', user.id)
        .eq('submission_id', receiptPayload.jti)
        .eq('attempt_id', receiptPayload.attemptId)
        .eq('hand_ordinal', receiptPayload.handOrdinal)
        .eq('decision_ordinal', receiptPayload.decisionOrdinal)
        .eq('snapshot_key', receiptPayload.snapshotKey)
        .maybeSingle(),
      { label: 'NextStreet:preceding-answer-read' },
    );
    if (!precedingResult.data) {
      return res.status(409).json({
        success: false,
        error: 'Finish and save the current decision before dealing the next street.',
        code: 'TRAINING_CONTINUATION_PRECEDING_ANSWER_REQUIRED',
      });
    }
    if (Number(receiptPayload.decisionOrdinal) >= 8) {
      return res.status(409).json({
        success: false,
        error: 'This hand has reached its maximum decision depth.',
        code: 'TRAINING_CONTINUATION_DEPTH_EXCEEDED',
      });
    }
    const nextDecisionOrdinal = Number(receiptPayload.decisionOrdinal) + 1;
    const existingContinuation = await readTrainingAttemptContinuation({
      supabase: getSupabase(),
      attemptId: receiptPayload.attemptId,
      handOrdinal: receiptPayload.handOrdinal,
      decisionOrdinal: nextDecisionOrdinal,
      gameId: receiptPayload.gameId,
      level: receiptPayload.level,
    });
    if (existingContinuation) {
      const { slot, snapshot } = existingContinuation;
      if (String(slot.parent_snapshot_key) !== String(receiptPayload.snapshotKey)
        || String(slot.parent_submission_id) !== String(precedingResult.data.submission_id)) {
        return res.status(409).json({
          success: false,
          error: 'The saved continuation does not match the preceding decision.',
          code: 'TRAINING_CONTINUATION_SLOT_PARENT_MISMATCH',
        });
      }
      const existingAnswerResult = await runTrainingPersistenceQuery(
        () => getSupabase().from('training_answers')
          .select('submission_id')
          .eq('user_id', user.id)
          .eq('attempt_id', receiptPayload.attemptId)
          .eq('hand_ordinal', receiptPayload.handOrdinal)
          .eq('decision_ordinal', nextDecisionOrdinal)
          .maybeSingle(),
        { label: 'NextStreet:existing-continuation-answer-read' },
      );
      if (existingAnswerResult.data) {
        return res.status(409).json({
          success: false,
          error: 'This continuation decision was already answered and cannot receive a new receipt.',
          code: 'TRAINING_CONTINUATION_ALREADY_ANSWERED',
        });
      }
      const isV31Recovered = isV31ContinuationRequest(parentSnapshot.question_data, req.body)
        && isV31RecoveredSnapshotValid(parentSnapshot.question_data, snapshot.question_data);
      if (!isV31Recovered) {
        const existingGameConfig = pioQueryService.getGameConfig(receiptPayload.gameId);
        if (!existingGameConfig) {
          return res.status(404).json({ success: false, error: 'Game config not found' });
        }
        const existingLineage = validateStrictTrainingContinuationSnapshotPair({
          parentQuestion: parentSnapshot.question_data,
          childQuestion: snapshot.question_data,
          persistedAnswerId: precedingResult.data.answer_id,
          difficultyMode: receiptPayload.difficultyMode,
          gameConfig: existingGameConfig,
        });
        if (!existingLineage.ok) {
          return res.status(existingLineage.status).json({
            success: false,
            error: existingLineage.error,
            code: existingLineage.code,
          });
        }
      }
      const servedQuestion = prepareTrainingQuestionForDelivery({
        canonicalQuestion: snapshot.question_data,
        userId: user.id,
        gameId: receiptPayload.gameId,
        level: receiptPayload.level,
        sessionId: receiptPayload.sessionId,
        attemptId: receiptPayload.attemptId,
        snapshotKey: snapshot.snapshot_key,
        sessionKind: receiptPayload.sessionKind,
        sessionTargetHands: receiptPayload.sessionTargetHands,
        handOrdinal: receiptPayload.handOrdinal,
        decisionOrdinal: nextDecisionOrdinal,
        countsTowardCompletion: false,
        practiceOnly: receiptPayload.practiceOnly,
        difficultyMode: receiptPayload.difficultyMode,
        receiptId: trainingAttemptDecisionServeKey(
          receiptPayload.attemptId,
          receiptPayload.handOrdinal,
          nextDecisionOrdinal,
        ),
      });
      await recordTrainingQuestionsServedForAttempt(getSupabase(), {
        userId: user.id,
        delivery: { attemptId: receiptPayload.attemptId, questions: [servedQuestion] },
      });
      const boardCards = firstCardSet(
        snapshot.question_data?.scenario?.boardCards,
        snapshot.question_data?.boardCards,
      );
      return res.status(200).json({
        success: true,
        recoveredExistingContinuation: true,
        question: servedQuestion,
        newCard: boardCards.at(-1),
        boardCards,
        street: String(snapshot.question_data?.scenario?.street || snapshot.question_data?.street || ''),
        sessionId: receiptPayload.sessionId,
        attemptId: receiptPayload.attemptId,
        handOrdinal: receiptPayload.handOrdinal,
        decisionOrdinal: nextDecisionOrdinal,
      });
    }

    let resolvedContinuation = null;
    if (isV31ContinuationRequest(parentSnapshot.question_data, req.body)) {
      resolvedContinuation = await resolveV31NextStreetContinuation({
        supabase: getSupabase(),
        parentQuestion: parentSnapshot.question_data,
        persistedAnswerId: precedingResult.data.answer_id,
        gameId: receiptPayload.gameId,
        body: req.body,
      });
    } else {
      const gameConfig = pioQueryService.getGameConfig(receiptPayload.gameId);
      if (!gameConfig) {
        return res.status(404).json({ success: false, error: 'Game config not found' });
      }
      deterministicEngine.setSupabaseClient(getSupabase());
      const continuationResolution = await resolveStrictTrainingContinuation({
        parentQuestion: parentSnapshot.question_data,
        persistedAnswerId: precedingResult.data.answer_id,
        gameConfig,
        difficultyMode: receiptPayload.difficultyMode,
        queryNextStreet: (request) => deterministicEngine.queryNextStreet(request),
      });
      resolvedContinuation = continuationResolution;
    }
    if (!resolvedContinuation.ok) {
      return res.status(resolvedContinuation.status).json({
        success: false,
        error: resolvedContinuation.error,
        code: resolvedContinuation.code,
      });
    }
    const {
      canonicalQuestion,
      lineage: continuationLineage,
      nextBoard,
      state,
    } = resolvedContinuation;

    let persistedCanonicalQuestion;
    try {
      const cacheRow = buildTrainingCacheRow({
        question: canonicalQuestion,
        questionId: canonicalQuestion.id,
        gameId: receiptPayload.gameId,
        questionKind: 'PIO',
        gameType: String(receiptPayload.gameId).startsWith('mtt-') ? 'tournament'
          : String(receiptPayload.gameId).startsWith('spins-') ? 'sng' : 'cash',
        level: receiptPayload.level,
      });
      const persisted = await runTrainingPersistenceQuery(
        () => getSupabase().from('training_question_cache')
          .upsert(cacheRow, { onConflict: 'question_id', defaultToNull: false })
          .select('question_id, question_data, canonical_policy, source_classification, quality_status, policy_version, policy_checksum')
          .maybeSingle(),
        { label: 'NextStreet:canonicalize' },
      );
      if (!persisted?.data) {
        throw new Error('Canonical continuation persistence returned no accepted cache row');
      }
      persistedCanonicalQuestion = withPersistedCacheReceipt(cacheRow.question_data, persisted.data);
    } catch (canonicalizeError) {
      console.warn('[NextStreet] Refusing to serve an uncanonicalized continuation:', canonicalizeError?.message || canonicalizeError);
      return res.status(503).json(trainingPersistenceUnavailableBody());
    }

    assertTrainingQuestionReviewed(persistedCanonicalQuestion, persistedCanonicalQuestion, receiptPayload.gameId);
    const candidateSnapshot = buildTrainingQuestionSnapshot({
      canonicalQuestion: persistedCanonicalQuestion,
      gameId: receiptPayload.gameId,
      level: receiptPayload.level,
    });
    await runTrainingPersistenceQuery(
      () => getSupabase().from('training_question_snapshots').upsert(candidateSnapshot, {
        onConflict: 'snapshot_key',
        ignoreDuplicates: true,
        defaultToNull: false,
      }),
      { label: 'NextStreet:snapshot-write' },
    );
    const candidateStoredSnapshot = await readSnapshot(candidateSnapshot.snapshot_key);
    if (!trainingQuestionSnapshotMatchesIdentity(candidateStoredSnapshot, {
      gameId: receiptPayload.gameId,
      level: receiptPayload.level,
    })) {
      return res.status(503).json(trainingPersistenceUnavailableBody());
    }

    const registeredContinuation = await registerTrainingAttemptContinuation({
      supabase: getSupabase(),
      userId: user.id,
      attemptId: receiptPayload.attemptId,
      handOrdinal: receiptPayload.handOrdinal,
      decisionOrdinal: nextDecisionOrdinal,
      snapshotKey: candidateStoredSnapshot.snapshot_key,
      parentSnapshotKey: receiptPayload.snapshotKey,
      parentSubmissionId: precedingResult.data.submission_id,
      gameId: receiptPayload.gameId,
      level: receiptPayload.level,
    });
    const storedSnapshot = registeredContinuation.snapshot;
    const servedQuestion = prepareTrainingQuestionForDelivery({
      canonicalQuestion: storedSnapshot.question_data,
      userId: user.id,
      gameId: receiptPayload.gameId,
      level: receiptPayload.level,
      sessionId: receiptPayload.sessionId,
      attemptId: receiptPayload.attemptId,
      snapshotKey: storedSnapshot.snapshot_key,
      sessionKind: receiptPayload.sessionKind,
      sessionTargetHands: receiptPayload.sessionTargetHands,
      handOrdinal: receiptPayload.handOrdinal,
      decisionOrdinal: nextDecisionOrdinal,
      countsTowardCompletion: false,
      practiceOnly: receiptPayload.practiceOnly,
      difficultyMode: receiptPayload.difficultyMode,
      receiptId: trainingAttemptDecisionServeKey(
        receiptPayload.attemptId,
        receiptPayload.handOrdinal,
        nextDecisionOrdinal,
      ),
    });
    await recordTrainingQuestionsServedForAttempt(getSupabase(), {
      userId: user.id,
      delivery: { attemptId: receiptPayload.attemptId, questions: [servedQuestion] },
    });

    const winningBoard = firstCardSet(
      storedSnapshot.question_data?.scenario?.boardCards,
      storedSnapshot.question_data?.boardCards,
    );

    return res.status(200).json({
      success: true,
      question: servedQuestion,
      newCard: winningBoard.at(-1),
      boardCards: winningBoard,
      street: String(storedSnapshot.question_data?.scenario?.street || storedSnapshot.question_data?.street || ''),
      sessionId: receiptPayload.sessionId,
      attemptId: receiptPayload.attemptId,
      handOrdinal: receiptPayload.handOrdinal,
      decisionOrdinal: nextDecisionOrdinal,
    });
  } catch (error) {
    if (error?.code === 'TRAINING_QUESTION_REVIEW_REQUIRED') return res.status(422).json(trainingQuestionReviewUnavailableBody());
    try { reportApiError(error, req); } catch (_) { /* reporting must not mask the response */ }
    console.warn('[NextStreet] Error:', error?.message || error);
    if (isTrainingPersistenceUnavailable(error)) {
      return res.status(503).json(trainingPersistenceUnavailableBody());
    }
    if (!res.headersSent) {
      return res.status(500).json({ success: false, error: 'Internal server error' });
    }
    return undefined;
  }
}
