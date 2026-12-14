import { matchesCatalogExercise } from './catalogExercises.mjs';
import { buildSuitComparisonQuestion } from './suitComparison.mjs';

function matchesSuitComparison(question) {
  const slot = /^curated_adv-002_L1_suit_(\d+)_v1$/.exec(question.id)?.[1];
  const expected = buildSuitComparisonQuestion(Number(slot));
  return Boolean(expected && !question.heroCards && !question.boardCards &&
    ['id', 'gameId', 'source', 'type', 'dataQuality', 'question', 'correctAnswer',
      'correctAnswerText', 'evidenceDisclosure', 'explanation'].every(k => question[k] === expected[k]) &&
    Object.entries(expected.scenario).every(([k,v]) => question.scenario[k] === v) &&
    Object.keys(question.scenario).every(k => Object.hasOwn(expected.scenario, k) ||
      (['action','context'].includes(k) && question.scenario[k] === '')) &&
    question.options?.length === 4 && expected.options.every((o,i) =>
      Object.entries(o).every(([k,v]) => question.options[i]?.[k] === v)));
}

import { matchesFiniteMathCampaign } from './cacheContract.mjs';
import { EV_ARITHMETIC_REVISION } from './evArithmetic.mjs';
import { COMBO_ARITHMETIC_REVISION } from './comboArithmetic.mjs';

import { createHash } from 'node:crypto';

import { selectInBatches } from '../inBatches.mjs';
import { applyDifficultyToQuestion, normalizeTrainingDifficultyMode } from './difficultyQuestionContract.mjs';
import {
  prepareTrainingQuestionForDelivery,
  stableTrainingQuestionJson,
  trainingQuestionDigest,
} from './gradingReceipt.mjs';
import {
  normalizeTrainingSessionKind,
  resolveTrainingSessionTarget,
  TrainingSessionAttemptContractError,
} from './sessionAttemptContract.mjs';
import { isTrainingQuestionValid } from './questionContract.mjs';
import { sourceClassificationForQuestion } from './cacheTruthContract.mjs';
import { isVerifiedSolverQuestion } from './solverDecisionEvidence.js';
import { normalizeBoard, normalizeHolding } from './solverPolicyContract.js';
import { orderRowsForConcurrentWrite, runTrainingPersistenceQuery } from './trainingPersistence.mjs';
import { trainingQuestionMatchesSelection } from './questionSelectionContract.mjs';
import { assertTrainingQuestionReviewed, trainingRoundReviewEligibility, TrainingQuestionReviewError } from './questionReviewGate.mjs';

const CARD_RE = /^[2-9TJQKA][cdhs]$/i;
const BOARD_CARDS_BY_STREET = Object.freeze({
  preflop: 0,
  flop: 3,
  turn: 4,
  river: 5,
});
const INELIGIBLE_AUTHORITY_MARKER_RE = /(?:^|[_\s-])(?:simulated|illustrative|practice(?:[_\s-]?only)?|legacy(?:[_\s-]?unverified)?|unverified|heuristic)(?:$|[_\s-])/i;
const INELIGIBLE_SOURCES = new Set([
  'CACHED_LEGACY',
  'GROK_GTO',
  'LEGACY_STRATEGY_ARCHIVE',
  'LOCAL_POSTFLOP_HEURISTIC',
  'POSTFLOP_ENGINE',
]);
const CURATED_CONCEPT_DISCLOSURE = 'Expert-authored poker concept; no solver-exact frequency or EV is claimed.';
const CHART_DISCLOSURES = new Set([
  'Audited local push/fold chart corpus.',
  'Audited local push/fold chart frequencies; no per-action EV is claimed.',
]);
const EXACT_SOLVER_DISCLOSURE = 'Provenance-sealed PioSOLVER export; frequencies are exact for this recorded node. Per-action EV is not available.';
// The validated horse V31 Pio exports carry exact per-action EV and are served
// only with the disclosure their builder writes (pioV31Question.mjs).
const V31_SOLVER_SYSTEM = 'solved_spots_gold_v31';
const V31_EXACT_SOLVER_DISCLOSURE = 'Provenance-sealed PioSOLVER export; frequencies and per-action EV are exact for this recorded node, solved to within 1% of the pot.';
const DERIVED_SOLVER_DISCLOSURE = 'Audited PioSOLVER artifact; this displayed response is derived from the recorded node and is not labeled solver-exact because the source lacks a complete canonical decision key.';

export class TrainingAttemptDeliveryError extends Error {
  constructor(message, code = 'TRAINING_ATTEMPT_DELIVERY_INVALID', status = 409) {
    super(message);
    this.name = 'TrainingAttemptDeliveryError';
    this.code = code;
    this.status = status;
  }
}

function normalizedLevel(value) {
  return Math.min(12, Math.max(1, Number.parseInt(value, 10) || 1));
}

function normalizeAuthorityValue(value) {
  return String(value ?? '').trim().toUpperCase();
}

function eligibility(eligible, reason) {
  return Object.freeze({ eligible, reason });
}

function hasDisqualifyingAuthorityMarker(question) {
  const scenario = question?.scenario || {};
  const values = [
    question?.source,
    question?.type,
    question?.authority,
    question?.authorityStatus,
    question?.dataQuality,
    question?.provenanceStatus,
    scenario?.authority,
    scenario?.authorityStatus,
    scenario?.dataQuality,
    scenario?.provenanceStatus,
    question?.solverProvenance?.qualityStatus,
  ].filter((value) => value !== undefined && value !== null);
  return values.some((value) => INELIGIBLE_AUTHORITY_MARKER_RE.test(String(value)));
}

function hasExplicitPracticeOrIllustrativeFlag(question) {
  const scenario = question?.scenario || {};
  return [
    question?.practiceOnly,
    question?.isPracticeOnly,
    question?.simulated,
    question?.isSimulated,
    question?.illustrative,
    question?.isIllustrative,
    question?._gradingContext?.practiceOnly,
    scenario?.practiceOnly,
    scenario?.isPracticeOnly,
    scenario?.simulated,
    scenario?.isSimulated,
    scenario?.illustrative,
    scenario?.isIllustrative,
  ].some((value) => value === true);
}

function normalizedCards(value) {
  if (!Array.isArray(value)) return null;
  const cards = value.map((card) => String(card || '').trim());
  return cards.every((card) => CARD_RE.test(card))
    ? cards.map((card) => `${card[0].toUpperCase()}${card[1].toLowerCase()}`)
    : null;
}

function compactBoardCards(value) {
  const compact = String(value ?? '').replace(/[\s,]+/g, '');
  if (!compact) return [];
  if (compact.length % 2 !== 0) return null;
  const cards = [];
  for (let index = 0; index < compact.length; index += 2) {
    const card = compact.slice(index, index + 2);
    if (!CARD_RE.test(card)) return null;
    cards.push(`${card[0].toUpperCase()}${card[1].toLowerCase()}`);
  }
  return cards;
}

function sameCards(left, right) {
  return Array.isArray(left)
    && Array.isArray(right)
    && left.length === right.length
    && left.every((card, index) => card === right[index]);
}

function hasCompletePokerContext(question) {
  const scenario = question?.scenario;
  if (!scenario || typeof scenario !== 'object' || Array.isArray(scenario)) return false;

  const street = String(scenario.street || question?.street || '').trim().toLowerCase();
  const expectedBoardCards = BOARD_CARDS_BY_STREET[street];
  if (expectedBoardCards === undefined) return false;
  if (question?.street && String(question.street).trim().toLowerCase() !== street) return false;

  const heroCards = normalizedCards(question?.heroCards);
  const boardCards = normalizedCards(question?.boardCards);
  if (!heroCards || heroCards.length !== 2) return false;
  if (!boardCards || boardCards.length !== expectedBoardCards) return false;
  const allCards = [...heroCards, ...boardCards].map((card) => card.toLowerCase());
  if (new Set(allCards).size !== allCards.length) return false;

  if (scenario.heroCards !== undefined) {
    const scenarioHeroCards = normalizedCards(scenario.heroCards);
    if (!scenarioHeroCards || !sameCards(normalizeHolding(heroCards), normalizeHolding(scenarioHeroCards))) return false;
  }
  if (question?.board !== undefined) {
    const topBoardCards = Array.isArray(question.board)
      ? normalizedCards(question.board)
      : compactBoardCards(question.board);
    if (!sameCards(boardCards, topBoardCards)) return false;
  }
  if (scenario.boardCards !== undefined) {
    const scenarioBoardCards = normalizedCards(scenario.boardCards);
    if (!sameCards(boardCards, scenarioBoardCards)) return false;
  }
  if (scenario.board !== undefined) {
    const scenarioBoardCards = compactBoardCards(scenario.board);
    if (!sameCards(boardCards, scenarioBoardCards)) return false;
  }

  const heroPosition = String(scenario.heroPosition || '').trim().toUpperCase();
  const villainPosition = String(scenario.villainPosition || '').trim().toUpperCase();
  if (!heroPosition || !villainPosition || heroPosition === villainPosition) return false;

  const pot = Number(scenario.pot);
  const heroStack = Number(scenario.heroStack);
  const villainStack = Number(scenario.villainStack);
  return Number.isFinite(pot)
    && pot > 0
    && Number.isFinite(heroStack)
    && heroStack > 0
    && Number.isFinite(villainStack)
    && villainStack > 0;
}

function hasCompleteAuditedSolverProvenance(question) {
  const provenance = question?.solverProvenance;
  return Boolean(
    provenance?.verified === true
    && provenance?.scenarioHash
    && provenance?.solverVersion
    && /^[0-9a-f]{64}$/i.test(String(provenance?.solverBinaryChecksum || ''))
    && ['M1', 'M2'].includes(String(provenance?.machineId || ''))
    && /^[0-9a-f]{40}$/i.test(String(provenance?.pipelineCommit || ''))
    && provenance?.manifestVersion
    && /^[0-9a-f]{64}$/i.test(String(provenance?.manifestChecksum || ''))
    && /^[0-9a-f]{64}$/i.test(String(provenance?.sourceArtifactChecksum || ''))
    && provenance?.qualityStatus === 'validated'
    && provenance?.auditedAt
  );
}

function canonicalPolicyMatchesSolverProvenance(question) {
  const source = question?.solverPolicy?.sourceArtifact;
  const provenance = question?.solverProvenance;
  if (!source || !provenance) return false;
  return source.provenanceComplete === true
    && source.scenarioHash === provenance.scenarioHash
    && source.solverVersion === provenance.solverVersion
    && source.solverBinaryChecksum === provenance.solverBinaryChecksum
    && source.machineId === provenance.machineId
    && source.pipelineCommit === provenance.pipelineCommit
    && String(source.manifestVersion) === String(provenance.manifestVersion)
    && source.manifestChecksum === provenance.manifestChecksum
    && source.sourceArtifactChecksum === provenance.sourceArtifactChecksum
    && source.qualityStatus === provenance.qualityStatus
    && String(source.auditedAt) === String(provenance.auditedAt);
}

function canonicalPolicyActionSetMatchesQuestion(question) {
  const optionIds = (Array.isArray(question?.options) ? question.options : [])
    .map((option) => String(option?.id || '').trim().toLowerCase())
    .filter(Boolean)
    .sort();
  const policyIds = (Array.isArray(question?.solverPolicy?.actions)
    ? question.solverPolicy.actions
    : [])
    .filter((action) => action?.legal !== false)
    .map((action) => String(action?.id || '').trim().toLowerCase())
    .filter(Boolean)
    .sort();
  return optionIds.length >= 2
    && new Set(optionIds).size === optionIds.length
    && JSON.stringify(optionIds) === JSON.stringify(policyIds);
}

function canonicalSolverPolicyMatchesQuestion(question) {
  const policy = question?.solverPolicy;
  const key = policy?.key;
  const scenario = question?.scenario || {};
  const board = normalizeBoard(question?.boardCards || []);
  const holding = normalizeHolding(question?.heroCards || []);
  return ['solved_spots_gold_v2', V31_SOLVER_SYSTEM].includes(policy?.sourceArtifact?.system)
    && policy?.sourceArtifact?.provenanceComplete === true
    && canonicalPolicyMatchesSolverProvenance(question)
    && String(policy?.sourceArtifact?.scenarioHash || '') === String(scenario.scenarioHash || '')
    && canonicalPolicyActionSetMatchesQuestion(question)
    && String(policy?.node?.sourceNode || '') === String(scenario.solverNode || '')
    && Number.isFinite(Number(policy?.node?.potBb))
    && Number(policy.node.potBb) === Number(scenario.pot)
    && String(key?.street || '') === String(scenario.street || question?.street || '').toLowerCase()
    && JSON.stringify(key?.board || []) === JSON.stringify(board)
    && JSON.stringify(key?.holding || []) === JSON.stringify(holding)
    && String(key?.positions?.hero || '') === String(scenario.heroPosition || '').toUpperCase()
    && Array.isArray(key?.positions?.villains)
    && key.positions.villains.includes(String(scenario.villainPosition || '').toUpperCase());
}

/**
 * The one disclosure an exact solver question may carry. A V31 export claims
 * measured per-action EV, so it must say so; it may only say so when its
 * sealed policy really carries a measured EV for every action.
 */
function exactSolverDisclosureFor(question) {
  const policy = question?.solverPolicy;
  if (policy?.sourceArtifact?.system !== V31_SOLVER_SYSTEM) return EXACT_SOLVER_DISCLOSURE;
  const evBlock = policy?.chipEv?.measuredByAction === true
    ? policy.chipEv
    : policy?.tournamentUtilityEv?.measuredByAction === true
      ? policy.tournamentUtilityEv
      : null;
  const byAction = evBlock?.byAction || {};
  const measured = Boolean(evBlock)
    && (policy.actions || []).every((action) => Number.isFinite(byAction[action?.id]));
  return measured ? V31_EXACT_SOLVER_DISCLOSURE : null;
}

function canonicalCuratedPolicyMatchesQuestion(question) {
  const policy = question?.solverPolicy;
  return policy?.kind === 'curated'
    && policy?.qualitySeal === 'CURATED'
    && policy?.sourceArtifact?.system === question?.source
    && String(policy?.sourceArtifact?.artifactId || '') === String(question?.id || '')
    && canonicalPolicyActionSetMatchesQuestion(question);
}

function canonicalChartPolicyMatchesQuestion(question) {
  const policy = question?.solverPolicy;
  const scenario = question?.scenario || {};
  return policy?.kind === 'chart'
    && policy?.qualitySeal === 'CHART_AUDITED'
    && policy?.sourceArtifact?.system === 'memory_charts_gold'
    && policy?.sourceArtifact?.provenanceComplete === true
    && policy?.sourceArtifact?.qualityStatus === 'audited_chart'
    && String(policy?.sourceArtifact?.artifactId || '') === String(scenario.chartArtifactId || '')
    && String(policy?.sourceArtifact?.scenarioHash || '') === String(scenario.chartScenarioHash || '')
    && String(policy?.node?.sourceNode || '') === String(scenario.chartSourceNode || '')
    && policy?.fallbackReason === null
    && (policy?.validDomain?.approximatedDimensions || []).length === 0
    && canonicalPolicyActionSetMatchesQuestion(question)
    && policy?.key?.street === 'preflop'
    && Array.isArray(policy?.key?.board)
    && policy.key.board.length === 0
    && JSON.stringify(policy?.key?.holding || []) === JSON.stringify(normalizeHolding(question?.heroCards || []))
    && String(policy?.key?.positions?.hero || '') === String(scenario.heroPosition || '').toUpperCase()
    && Array.isArray(policy?.key?.stackVector)
    && policy.key.stackVector.some((entry) => (
      String(entry?.position || '').toUpperCase() === String(scenario.heroPosition || '').toUpperCase()
      && Number(entry?.stackBb) === Number(scenario.stackDepth)
    ));
}

/**
 * Decide whether one canonical question is strong enough to mint a signed,
 * progress-eligible receipt. Structural question validity is necessary but
 * not sufficient: historical serving code could make an incomplete row look
 * complete by inventing cards, seats, streets, pots, and stacks. Only the
 * explicitly audited content families below may cross this authority boundary.
 */
export function trainingQuestionCampaignEligibility(question) {
  if (!question || typeof question !== 'object' || Array.isArray(question)) {
    return eligibility(false, 'question_missing');
  }
  if (!isTrainingQuestionValid(question)) {
    return eligibility(false, 'question_contract_invalid');
  }
  if (hasExplicitPracticeOrIllustrativeFlag(question)) {
    return eligibility(false, 'practice_or_illustrative');
  }

  const source = normalizeAuthorityValue(question.source);
  const sourceClassification = normalizeAuthorityValue(sourceClassificationForQuestion(question));
  const dataQuality = normalizeAuthorityValue(question.dataQuality);
  if (INELIGIBLE_SOURCES.has(source) || hasDisqualifyingAuthorityMarker(question)) {
    return eligibility(false, 'authority_unverified');
  }
  if (question?.solverProvenance?.verified === false) {
    return eligibility(false, 'solver_provenance_unverified');
  }

  const scenario = question.scenario || {};
  if (scenario.isPsychology === true) {
    return source === 'PSYCHOLOGY_BANK'
      && sourceClassification === 'CURATED'
      && dataQuality === 'CURATED'
      && canonicalCuratedPolicyMatchesQuestion(question)
      ? eligibility(true, 'curated_psychology')
      : eligibility(false, 'psychology_authority_missing');
  }

  if (scenario.isConceptQuestion === true) {
    // An authored concept question asks for a definition. One flagged as an
    // action drill asks "what do you do with this hand" and took its answer
    // key from the horse brain, which is a playing heuristic and not a
    // solved answer (2026-11-29: it graded a 20 BB button raise with AJo as
    // wrong against an all-in). Rows like that are already in the question
    // cache, so the refusal lives here, where every serving route asks.
    if (scenario.isActionDrill === true) {
      return eligibility(false, 'heuristic_answer_key');
    }
    return source === 'CURATED_SCENARIO'
      && normalizeAuthorityValue(question.dataQuality) === 'CURATED'
      && sourceClassification === 'CURATED'
      && canonicalCuratedPolicyMatchesQuestion(question)
      && (scenario.isCatalogExercise === true ? matchesCatalogExercise(question)
        : question.gameId === 'adv-002' || scenario.isSuitComparison
        ? matchesSuitComparison(question)
        : scenario.isExactArithmetic === true
        ? matchesFiniteMathCampaign(question, question.gameId, 1,
            question.gameId === 'adv-006' ? EV_ARITHMETIC_REVISION : COMBO_ARITHMETIC_REVISION)
        : String(question.evidenceDisclosure || '') === CURATED_CONCEPT_DISCLOSURE)
      ? eligibility(true, 'curated_concept')
      : eligibility(false, 'concept_authority_missing');
  }

  if (source === 'LOCAL_SOLVER_RANGES') {
    // Static local frequencies remain useful for unscored practice, but a
    // historical label cannot promote them into progress-bearing solver data.
    // No audited local-policy system is defined by this contract today.
    return eligibility(false, 'local_range_provenance_missing');
  }

  if (!isVerifiedSolverQuestion(question)) {
    return eligibility(false, 'audited_decision_authority_missing');
  }

  if (source === 'CHART') {
    if (normalizeAuthorityValue(question.type) !== 'CHART'
      || sourceClassification !== 'CHART_AUDITED'
      || dataQuality !== 'CHART_AUDITED'
      || !canonicalChartPolicyMatchesQuestion(question)
      || !CHART_DISCLOSURES.has(String(question.evidenceDisclosure || ''))) {
      return eligibility(false, 'chart_authority_missing');
    }
  } else if (!['SOLVER_EXACT', 'SOLVER_DERIVED_RESPONSE'].includes(sourceClassification)
    || dataQuality !== sourceClassification
    || !hasCompleteAuditedSolverProvenance(question)
    || !canonicalSolverPolicyMatchesQuestion(question)
    || (sourceClassification === 'SOLVER_EXACT'
      ? (question.solverPolicy?.kind !== 'exact'
        || question.solverPolicy?.qualitySeal !== 'SOLVER_EXACT'
        || question.solverPolicy?.fallbackReason !== null
        || question.solverPolicy?.validDomain?.completeKey !== true
        || (question.solverPolicy?.validDomain?.approximatedDimensions || []).length !== 0)
      : (question.solverPolicy?.kind !== 'derived'
        || question.solverPolicy?.qualitySeal !== 'SOLVER_DERIVED_RESPONSE'
        || question.solverPolicy?.fallbackReason !== 'decision_key_incomplete'
        || (question.solverPolicy?.validDomain?.approximatedDimensions || []).length !== 0))
    || (sourceClassification === 'SOLVER_EXACT'
      ? String(question.evidenceDisclosure || '') !== exactSolverDisclosureFor(question)
      : String(question.evidenceDisclosure || '') !== DERIVED_SOLVER_DISCLOSURE)) {
    return eligibility(false, 'solver_provenance_missing');
  }

  return hasCompletePokerContext(question)
    ? eligibility(true, 'audited_poker_decision')
    : eligibility(false, 'poker_context_incomplete');
}

export function isTrainingQuestionCampaignEligible(question) {
  return trainingQuestionCampaignEligibility(question).eligible;
}

export function trainingAttemptConfigHash(config = {}) {
  return createHash('sha256').update(stableTrainingQuestionJson(config)).digest('hex');
}

export function buildTrainingQuestionSnapshot({ canonicalQuestion, gameId, level }) {
  const sourceQuestionId = String(canonicalQuestion?.id || '').slice(0, 180);
  const safeGameId = String(gameId || '').slice(0, 100);
  const safeLevel = normalizedLevel(level);
  if (!sourceQuestionId || !safeGameId) {
    throw new TrainingAttemptDeliveryError(
      'A canonical question, game, and level are required for a snapshot.',
      'TRAINING_QUESTION_SNAPSHOT_INPUT_INVALID',
      500,
    );
  }
  const contentDigest = trainingQuestionDigest(canonicalQuestion);
  const snapshotKey = createHash('sha256')
    .update(`${safeGameId}\u0000${safeLevel}\u0000${sourceQuestionId}\u0000${contentDigest}`)
    .digest('hex');
  return Object.freeze({
    snapshot_key: snapshotKey,
    source_question_id: sourceQuestionId,
    game_id: safeGameId,
    level: safeLevel,
    content_digest: contentDigest,
    question_data: canonicalQuestion,
  });
}

/**
 * Verify the complete deterministic identity of a persisted immutable
 * question snapshot. A matching content digest alone is not sufficient: a
 * malformed service-role write could otherwise bind valid question JSON to a
 * different source id or snapshot key and later mint a signed receipt for the
 * wrong manifest identity.
 */
export function trainingQuestionSnapshotMatchesIdentity(snapshot, { gameId, level } = {}) {
  if (!snapshot?.question_data || gameId === undefined || level === undefined) return false;
  const safeGameId = String(gameId);
  const safeLevel = normalizedLevel(level);
  if (String(snapshot.game_id) !== safeGameId || Number(snapshot.level) !== safeLevel) return false;
  try {
    const rebuilt = buildTrainingQuestionSnapshot({
      canonicalQuestion: snapshot.question_data,
      gameId: safeGameId,
      level: safeLevel,
    });
    return String(snapshot.snapshot_key) === rebuilt.snapshot_key
      && String(snapshot.source_question_id) === rebuilt.source_question_id
      && String(snapshot.content_digest) === rebuilt.content_digest;
  } catch (_error) {
    return false;
  }
}

function unwrapRpcData(result) {
  const data = result?.data;
  if (Array.isArray(data)) return data[0] || null;
  return data || null;
}

export function trainingAttemptDecisionServeKey(attemptId, handOrdinal, decisionOrdinal) {
  return `training-attempt:${String(attemptId)}:hand:${Number(handOrdinal)}:decision:${Number(decisionOrdinal)}`;
}

export async function authorizeTrainingAttemptDecisionAnswer(supabase, {
  userId,
  attemptId,
  handOrdinal,
  decisionOrdinal,
  snapshotKey,
  questionId,
  policyChecksum,
}) {
  const result = await runTrainingPersistenceQuery(
    () => supabase.rpc('fn_training_authorize_attempt_decision_v1', {
      p_attempt_id: attemptId,
      p_user_id: userId,
      p_hand_ordinal: handOrdinal,
      p_decision_ordinal: decisionOrdinal,
      p_snapshot_key: snapshotKey,
      p_question_id: questionId,
      p_policy_checksum: policyChecksum,
    }),
    { label: 'TrainingAttempt:answer-delivery-authority' },
  );
  const authority = unwrapRpcData(result);
  return authority?.authorized === true;
}

/**
 * Bridge a receipt minted by the immediately preceding release into the
 * decision-scoped authority ledger. Callers must invoke this only after the
 * complete grading receipt HMAC, immutable snapshot, and content digest have
 * been verified. The database independently requires the predecessor's real
 * random-key served event and enforces a short, immutable rollout window.
 */
export async function promoteLegacySignedTrainingAttemptDecision(supabase, {
  userId,
  attemptId,
  handOrdinal,
  decisionOrdinal,
  snapshotKey,
  questionId,
  policyChecksum,
  receiptId,
  receiptIssuedAt,
  receiptExpiresAt,
}) {
  const result = await runTrainingPersistenceQuery(
    () => supabase.rpc('fn_training_promote_legacy_signed_decision_v1', {
      p_attempt_id: attemptId,
      p_user_id: userId,
      p_hand_ordinal: handOrdinal,
      p_decision_ordinal: decisionOrdinal,
      p_snapshot_key: snapshotKey,
      p_question_id: questionId,
      p_policy_checksum: policyChecksum,
      p_receipt_id: receiptId,
      p_receipt_issued_at: receiptIssuedAt,
      p_receipt_expires_at: receiptExpiresAt,
    }),
    { label: 'TrainingAttempt:legacy-signed-delivery-promotion' },
  );
  const promotion = unwrapRpcData(result);
  return promotion?.authorized === true;
}

function normalizedAttemptIdentity({
  gameId,
  level,
  sessionKind,
  difficultyMode,
  requestedHands,
  config,
}) {
  const safeLevel = normalizedLevel(level);
  const kind = normalizeTrainingSessionKind(sessionKind);
  const targetHands = resolveTrainingSessionTarget({
    level: safeLevel,
    sessionKind: kind,
    requestedHands,
  });
  const safeDifficulty = normalizeTrainingDifficultyMode(difficultyMode);
  const configHash = trainingAttemptConfigHash({
    ...config,
    gameId: String(gameId),
    level: safeLevel,
    sessionKind: kind,
    difficultyMode: safeDifficulty,
    targetHands,
  });
  return { safeLevel, kind, targetHands, safeDifficulty, configHash };
}

// THE LEVEL A SCORED ATTEMPT STARTS AT IS THE PLAYER'S UNLOCKED LEVEL OR LOWER
// (2026-12-10, security lane WH-E1).
// fn_start_training_attempt_v2 is the one writer of training_attempts (service
// role only) and refuses a campaign, custom or daily attempt above
// training_progress.authority_level for the game (default 1) with
// TRAINING_ATTEMPT_LEVEL_LOCKED, inside the transaction that creates it. A
// retry or replay names a completed parent attempt at the same level, which
// was itself admitted by that rule, and a replay is practice only. This is the
// same rule, read before the attempt's snapshots are written, so a level the
// player has not unlocked gets no persisted work and the same answer the
// database gives. It is the rule the Level map shows: Level 1 always, then
// every level up to the highest one passed plus one (pages/api/training/progress.js
// reads the same authority columns). An unreadable progress row defers to the
// database rule rather than refusing a level the player may have unlocked.
const LEVEL_GATED_SESSION_KINDS = new Set(['campaign', 'custom', 'daily']);

export async function assertTrainingAttemptLevelUnlocked({
  supabase,
  userId,
  gameId,
  level,
  sessionKind,
  parentAttemptId = null,
}) {
  const kind = normalizeTrainingSessionKind(sessionKind);
  const safeLevel = normalizedLevel(level);
  if (parentAttemptId || !LEVEL_GATED_SESSION_KINDS.has(kind) || safeLevel <= 1) return;
  let progress;
  try {
    progress = await runTrainingPersistenceQuery(
      () => supabase.from('training_progress')
        .select('authority_level')
        .eq('user_id', userId)
        .eq('game_id', String(gameId).slice(0, 100).trim())
        .maybeSingle(),
      { label: 'TrainingAttempt:level-unlock-read' },
    );
  } catch {
    return;
  }
  const unlocked = Math.max(1, Number.parseInt(progress?.data?.authority_level, 10) || 1);
  if (safeLevel > unlocked) {
    throw new TrainingAttemptDeliveryError(
      'This Training level has not been unlocked.',
      'TRAINING_ATTEMPT_LEVEL_LOCKED',
      403,
    );
  }
}

async function startTrainingAttempt({
  supabase,
  userId,
  clientSessionId,
  gameId,
  parentAttemptId,
  identity,
}) {
  const startResult = await runTrainingPersistenceQuery(
    () => supabase.rpc('fn_start_training_attempt_v2', {
      p_user_id: userId,
      p_client_nonce: String(clientSessionId).slice(0, 180),
      p_game_id: String(gameId).slice(0, 100),
      p_level: identity.safeLevel,
      p_session_kind: identity.kind,
      p_difficulty: identity.safeDifficulty,
      p_expected_hands: identity.targetHands,
      p_config_hash: identity.configHash,
      p_parent_attempt_id: parentAttemptId || null,
    }),
    { label: 'TrainingAttempt:start' },
  );
  const started = unwrapRpcData(startResult);
  if (!started?.success || !started?.attemptId) {
    throw new TrainingAttemptDeliveryError(
      started?.error || 'The Training attempt could not be created.',
      started?.code || 'TRAINING_ATTEMPT_START_FAILED',
      started?.status || 409,
    );
  }
  return String(started.attemptId);
}

function assertManifestSnapshots({ manifested, gameId, identity, handOrdinalStart }, dependencies) {
  if (manifested.some((snapshot) => !trainingQuestionSnapshotMatchesIdentity(snapshot, {
    gameId,
    level: identity.safeLevel,
  }))) {
    throw new TrainingAttemptDeliveryError(
      'The Training question snapshot failed its integrity check.',
      'TRAINING_QUESTION_SNAPSHOT_MISMATCH',
      503,
    );
  }
  if (manifested.some((snapshot) => !isTrainingQuestionValid(snapshot.question_data))) {
    throw new TrainingAttemptDeliveryError(
      'A persisted Training question failed contract validation.',
      'TRAINING_ATTEMPT_MANIFEST_CONTRACT_INVALID',
      422,
    );
  }
  if (identity.kind !== 'replay') {
    const rejectedManifest = manifested
      .map((snapshot, index) => ({
        index,
        result: trainingQuestionCampaignEligibility(snapshot.question_data),
      }))
      .find(({ result }) => !result.eligible);
    if (rejectedManifest) {
      throw new TrainingAttemptDeliveryError(
        `The persisted question in hand ${handOrdinalStart + rejectedManifest.index} is not eligible for a progress-bearing Training attempt (${rejectedManifest.result.reason}).`,
        'TRAINING_ATTEMPT_MANIFEST_AUTHORITY_INELIGIBLE',
        422,
      );
    }
  }
  for (const snapshot of manifested) dependencies.assertQuestionReviewed(snapshot.question_data, applyDifficultyToQuestion(snapshot.question_data, identity.safeDifficulty), gameId);
  const variety = trainingRoundReviewEligibility(manifested.map((snapshot) => snapshot.question_data));
  if (!variety.eligible) throw new TrainingQuestionReviewError(variety.reason);
}

function deliverManifestSnapshots({
  manifested,
  userId,
  clientSessionId,
  gameId,
  attemptId,
  handOrdinalStart,
  identity,
}, dependencies) {
  const servedQuestions = manifested.map((snapshot, index) => {
    const handOrdinal = handOrdinalStart + index;
    return dependencies.prepareQuestion({
      canonicalQuestion: snapshot.question_data,
      userId,
      gameId,
      level: identity.safeLevel,
      sessionId: clientSessionId,
      attemptId,
      snapshotKey: snapshot.snapshot_key,
      sessionKind: identity.kind,
      sessionTargetHands: identity.targetHands,
      handOrdinal,
      decisionOrdinal: 1,
      countsTowardCompletion: true,
      practiceOnly: identity.kind === 'replay',
      difficultyMode: identity.safeDifficulty,
      receiptId: trainingAttemptDecisionServeKey(attemptId, handOrdinal, 1),
    });
  });
  return Object.freeze({
    attemptId,
    clientSessionId: String(clientSessionId),
    sessionKind: identity.kind,
    targetHands: identity.targetHands,
    handOrdinalStart,
    configHash: identity.configHash,
    questions: servedQuestions,
  });
}

/**
 * Record a delivered manifest slot under a stable attempt/ordinal event key.
 * A recovery can replay that exact key after the mutable cache row changes;
 * the database accepts it only when the original durable receipt proves the
 * same question/checksum binding. A never-audited delivery still fails closed.
 */
export async function recordTrainingQuestionsServedForAttempt(
  supabase,
  { userId, delivery },
) {
  const attemptId = String(delivery?.attemptId || '');
  const questions = Array.isArray(delivery?.questions) ? delivery.questions : [];
  if (!supabase || !userId || !attemptId || questions.length < 1) {
    throw new TrainingAttemptDeliveryError(
      'Training attempt serve audit input is incomplete.',
      'TRAINING_ATTEMPT_SERVE_AUDIT_INVALID',
      500,
    );
  }
  const decisionSlots = new Set();
  const deliveries = [];
  for (const question of questions) {
    const context = question?._gradingContext || {};
    const handOrdinal = Number(context.handOrdinal);
    const decisionOrdinal = Number(context.decisionOrdinal);
    const questionId = String(question?.id || '');
    const snapshotKey = String(context.snapshotKey || '');
    const rawDifficultyMode = String(context.difficultyMode || '').toLowerCase();
    const difficultyMode = normalizeTrainingDifficultyMode(context.difficultyMode);
    const rngRolls = context.rngRolls || null;
    const decisionSlot = `${handOrdinal}:${decisionOrdinal}`;
    if (
      String(context.attemptId || '') !== attemptId
      || !Number.isInteger(handOrdinal)
      || handOrdinal < 1
      || handOrdinal > 100
      || !Number.isInteger(decisionOrdinal)
      || decisionOrdinal < 1
      || decisionOrdinal > 8
      || !questionId
      || !/^[0-9a-f]{64}$/i.test(snapshotKey)
      || !/^[0-9a-f]{64}$/i.test(String(question.policyChecksum || ''))
      || !['simple', 'grouped', 'exact'].includes(rawDifficultyMode)
      || !['simple', 'grouped', 'exact'].includes(difficultyMode)
      || !rngRolls
      || !Number.isInteger(rngRolls.low)
      || rngRolls.low < 1
      || rngRolls.low > 100
      || !Number.isInteger(rngRolls.high)
      || rngRolls.high < 1
      || rngRolls.high > 100
      || decisionSlots.has(decisionSlot)
    ) {
      throw new TrainingAttemptDeliveryError(
        'A delivered question does not match its attempt manifest slot.',
        'TRAINING_ATTEMPT_SERVE_AUDIT_INVALID',
        500,
      );
    }
    decisionSlots.add(decisionSlot);
    deliveries.push({
      handOrdinal,
      decisionOrdinal,
      snapshotKey,
      questionId,
      policyChecksum: String(question.policyChecksum).toLowerCase(),
      difficultyMode,
      rngRolls: { low: rngRolls.low, high: rngRolls.high },
    });
  }
  let recordedCount = 0;
  for (let offset = 0; offset < deliveries.length; offset += 50) {
    const batch = deliveries.slice(offset, offset + 50);
    const { data } = await runTrainingPersistenceQuery(
      () => supabase.rpc('fn_training_attempt_record_served_batch_v1', {
        p_attempt_id: attemptId,
        p_user_id: userId,
        p_deliveries: batch,
      }),
      { label: `TrainingAttempt:serve-audit:${Math.floor(offset / 50)}` },
    );
    if (Number(data?.questionCount) !== batch.length) {
      throw new Error('training_attempt_serve_receipt_count_mismatch');
    }
    recordedCount += batch.length;
  }
  return Object.freeze({ questionCount: recordedCount });
}

async function readContinuationWithReview({
  supabase,
  attemptId,
  handOrdinal,
  decisionOrdinal,
  gameId,
  level,
}, dependencies) {
  const slotResult = await runTrainingPersistenceQuery(
    () => supabase.from('training_attempt_decision_slots')
      .select('attempt_id, hand_ordinal, decision_ordinal, snapshot_key, parent_snapshot_key, parent_submission_id')
      .eq('attempt_id', attemptId)
      .eq('hand_ordinal', handOrdinal)
      .eq('decision_ordinal', decisionOrdinal)
      .maybeSingle(),
    { label: 'TrainingAttempt:continuation-slot-read' },
  );
  const slot = slotResult.data || null;
  if (!slot?.snapshot_key) return null;
  const snapshotResult = await runTrainingPersistenceQuery(
    () => supabase.from('training_question_snapshots')
      .select('snapshot_key, source_question_id, game_id, level, content_digest, question_data')
      .eq('snapshot_key', slot.snapshot_key)
      .maybeSingle(),
    { label: 'TrainingAttempt:continuation-snapshot-read' },
  );
  const snapshot = snapshotResult.data || null;
  if (!trainingQuestionSnapshotMatchesIdentity(snapshot, { gameId, level })) {
    throw new TrainingAttemptDeliveryError(
      'The Training continuation snapshot failed its integrity check.',
      'TRAINING_CONTINUATION_SNAPSHOT_MISMATCH',
      503,
    );
  }
  dependencies.assertQuestionReviewed(snapshot.question_data, snapshot.question_data, gameId);
  return Object.freeze({ slot, snapshot });
}

async function registerContinuationWithReview({
  supabase,
  userId,
  attemptId,
  handOrdinal,
  decisionOrdinal,
  snapshotKey,
  parentSnapshotKey,
  parentSubmissionId,
  gameId,
  level,
}, dependencies) {
  const result = await runTrainingPersistenceQuery(
    () => supabase.rpc('fn_training_register_continuation_slot_v1', {
      p_attempt_id: attemptId,
      p_user_id: userId,
      p_hand_ordinal: handOrdinal,
      p_decision_ordinal: decisionOrdinal,
      p_snapshot_key: snapshotKey,
      p_parent_snapshot_key: parentSnapshotKey,
      p_parent_submission_id: parentSubmissionId,
    }),
    { label: 'TrainingAttempt:continuation-slot-register' },
  );
  const registered = unwrapRpcData(result);
  const registrationMatchesRequest = registered
    && String(registered.attemptId) === String(attemptId)
    && Number.isInteger(registered.handOrdinal)
    && registered.handOrdinal === Number(handOrdinal)
    && Number.isInteger(registered.decisionOrdinal)
    && registered.decisionOrdinal === Number(decisionOrdinal)
    && registered.snapshotKey === snapshotKey
    && registered.parentSnapshotKey === parentSnapshotKey
    && registered.parentSubmissionId === parentSubmissionId;
  if (!registrationMatchesRequest) {
    throw new TrainingAttemptDeliveryError(
      'The Training continuation slot did not match the requested immutable decision.',
      'TRAINING_CONTINUATION_SLOT_BINDING_MISMATCH',
      503,
    );
  }
  return readContinuationWithReview({
    supabase,
    attemptId,
    handOrdinal,
    decisionOrdinal,
    gameId,
    level,
  }, dependencies);
}

/**
 * Resume one immutable hand before consulting mutable question sources.
 * Starting the attempt RPC is idempotent for the client nonce/config; when the
 * requested slot has already won a prior registration race, its snapshot is
 * sufficient to reconstruct a fresh signed delivery even if the cache changed.
 */
async function recoverHandWithReview({
  supabase,
  userId,
  clientSessionId,
  gameId,
  level,
  sessionKind = 'campaign',
  difficultyMode = 'standard',
  requestedHands,
  handOrdinal,
  parentAttemptId = null,
  config = {},
  questionSelection = null,
  includeAllocatedQuestionIds = false,
}, dependencies) {
  if (!supabase || !userId || !clientSessionId || !gameId) {
    throw new TrainingAttemptDeliveryError('Training attempt recovery input is incomplete.', undefined, 500);
  }
  const identity = normalizedAttemptIdentity({
    gameId,
    level,
    sessionKind,
    difficultyMode,
    requestedHands,
    config,
  });
  await assertTrainingAttemptLevelUnlocked({
    supabase, userId, gameId, level: identity.safeLevel, sessionKind: identity.kind, parentAttemptId,
  });
  const ordinal = Number.parseInt(handOrdinal, 10) || 1;
  if (ordinal < 1 || ordinal > identity.targetHands) {
    throw new TrainingAttemptDeliveryError(
      'The requested recovery hand does not fit the configured attempt.',
      'TRAINING_ATTEMPT_HAND_RANGE_INVALID',
    );
  }
  const attemptId = await startTrainingAttempt({
    supabase,
    userId,
    clientSessionId,
    gameId,
    parentAttemptId,
    identity,
  });
  const handResult = await runTrainingPersistenceQuery(
    () => supabase.from('training_attempt_hands')
      .select('hand_ordinal, snapshot_key, status')
      .eq('attempt_id', attemptId)
      .eq('hand_ordinal', ordinal)
      .maybeSingle(),
    { label: 'TrainingAttempt:recovery-hand-read' },
  );
  const hand = handResult.data || null;
  if (!hand?.snapshot_key) {
    if (!includeAllocatedQuestionIds) return null;
    // History from older attempts can be reviewed. Questions already bound
    // to another slot in this same attempt cannot be used for its next slot.
    const allocated = await runTrainingPersistenceQuery(
      () => supabase.from('training_attempt_hands')
        .select('snapshot_key').eq('attempt_id', attemptId)
        .lte('hand_ordinal', identity.targetHands),
      { label: 'TrainingAttempt:allocated-hands' },
    );
    const keys = (allocated.data || []).map((row) => row.snapshot_key);
    if (!keys.length) return { allocatedQuestionIds: [] };
    const snapshots = await selectInBatches(
      keys.slice(0, identity.targetHands),
      (batch) => runTrainingPersistenceQuery(
        () => supabase.from('training_question_snapshots')
          .select('source_question_id')
          .in('snapshot_key', batch),
        { label: 'TrainingAttempt:allocated-questions' },
      ),
    );
    return { allocatedQuestionIds: snapshots.data.map((row) => row.source_question_id) };
  }
  if (hand.status !== 'allocated') {
    throw new TrainingAttemptDeliveryError(
      'This Training hand was already answered and cannot receive a new decision receipt.',
      'TRAINING_ATTEMPT_DECISION_ALREADY_ANSWERED',
      409,
    );
  }
  // A slot may have been persisted by a request whose complete round then
  // failed review. Recovery must not turn that refused slot into a receipt.
  const manifestResult = await runTrainingPersistenceQuery(
    () => supabase.from('training_attempt_hands')
      .select('hand_ordinal, snapshot_key')
      .eq('attempt_id', attemptId)
      .gte('hand_ordinal', 1)
      .lte('hand_ordinal', identity.targetHands)
      .order('hand_ordinal', { ascending: true }),
    { label: 'TrainingAttempt:recovery-manifest-read' },
  );
  const manifestHands = manifestResult.data || [];
  const snapshotResult = await selectInBatches(
    manifestHands.map((row) => row.snapshot_key),
    (batch) => runTrainingPersistenceQuery(
      () => supabase.from('training_question_snapshots')
        .select('snapshot_key, source_question_id, game_id, level, content_digest, question_data')
        .in('snapshot_key', batch),
      { label: 'TrainingAttempt:recovery-snapshot-read' },
    ),
  );
  const snapshotByKey = new Map((snapshotResult.data || []).map((snapshot) => [snapshot.snapshot_key, snapshot]));
  const allManifested = manifestHands.map((row) => snapshotByKey.get(row.snapshot_key));
  assertManifestSnapshots({ manifested: allManifested, gameId, identity, handOrdinalStart: 1 }, dependencies);
  const manifested = [snapshotByKey.get(hand.snapshot_key) || null];
  assertManifestSnapshots({ manifested, gameId, identity, handOrdinalStart: ordinal }, dependencies);
  if (
    questionSelection
    && !trainingQuestionMatchesSelection(manifested[0]?.question_data, questionSelection)
  ) {
    throw new TrainingAttemptDeliveryError(
      'The persisted Training hand does not match this drill selection.',
      'TRAINING_ATTEMPT_SELECTION_MISMATCH',
      409,
    );
  }
  return deliverManifestSnapshots({
    manifested,
    userId,
    clientSessionId,
    gameId,
    attemptId,
    handOrdinalStart: ordinal,
    identity,
  }, dependencies);
}

/**
 * Persist immutable canonical snapshots, create/resume one server-owned
 * attempt, register its numbered hand slots, and return freshly signed
 * questions reconstructed from the manifest that won any concurrent race.
 */
async function prepareAttemptWithReview({
  supabase,
  userId,
  clientSessionId,
  gameId,
  level,
  sessionKind = 'campaign',
  difficultyMode = 'standard',
  requestedHands,
  questions,
  handOrdinalStart = 1,
  parentAttemptId = null,
  config = {},
  requireFullAttempt = false,
}, dependencies) {
  if (!supabase || !userId || !clientSessionId || !gameId || !Array.isArray(questions)) {
    throw new TrainingAttemptDeliveryError('Training attempt delivery input is incomplete.', undefined, 500);
  }

  const identity = normalizedAttemptIdentity({
    gameId,
    level,
    sessionKind,
    difficultyMode,
    requestedHands,
    config,
  });
  const {
    safeLevel,
    kind,
    targetHands,
    safeDifficulty,
    configHash,
  } = identity;
  await assertTrainingAttemptLevelUnlocked({
    supabase, userId, gameId, level: safeLevel, sessionKind: kind, parentAttemptId,
  });
  const start = Number.parseInt(handOrdinalStart, 10) || 1;
  if (questions.length < 1 || start < 1 || start + questions.length - 1 > targetHands) {
    throw new TrainingAttemptDeliveryError(
      'The delivered question range does not fit the configured attempt.',
      'TRAINING_ATTEMPT_HAND_RANGE_INVALID',
    );
  }
  if (requireFullAttempt && (start !== 1 || questions.length !== targetHands)) {
    throw new TrainingAttemptDeliveryError(
      `This session requires exactly ${targetHands} canonical hands before it can start.`,
      'TRAINING_ATTEMPT_QUESTION_SHORTFALL',
      503,
    );
  }

  if (kind !== 'replay') {
    const rejected = questions
      .map((question, index) => ({ index, result: trainingQuestionCampaignEligibility(question) }))
      .find(({ result }) => !result.eligible);
    if (rejected) {
      throw new TrainingAttemptDeliveryError(
        `Question ${rejected.index + 1} is not eligible for a progress-bearing Training attempt (${rejected.result.reason}).`,
        'TRAINING_ATTEMPT_QUESTION_AUTHORITY_INELIGIBLE',
        422,
      );
    }
  }
  for (const question of questions) dependencies.assertQuestionReviewed(question, applyDifficultyToQuestion(question, safeDifficulty), gameId);
  const variety = trainingRoundReviewEligibility(questions);
  if (!variety.eligible) throw new TrainingQuestionReviewError(variety.reason);

  const candidateSnapshots = questions.map((canonicalQuestion) => buildTrainingQuestionSnapshot({
    canonicalQuestion,
    gameId,
    level: safeLevel,
  }));

  // Concurrent attempts on the same game/level insert the same immutable
  // snapshots; a stable key order keeps their row locks in one sequence.
  const snapshotsForWrite = orderRowsForConcurrentWrite(candidateSnapshots, 'snapshot_key');
  await runTrainingPersistenceQuery(
    () => supabase.from('training_question_snapshots').upsert(snapshotsForWrite, {
      onConflict: 'snapshot_key',
      ignoreDuplicates: true,
      defaultToNull: false,
    }),
    { label: 'TrainingAttempt:snapshot-write' },
  );

  const attemptId = await startTrainingAttempt({
    supabase,
    userId,
    clientSessionId,
    gameId,
    parentAttemptId,
    identity,
  });
  const handRows = candidateSnapshots.map((snapshot, index) => ({
    attempt_id: attemptId,
    hand_ordinal: start + index,
    snapshot_key: snapshot.snapshot_key,
    scoring_rule: 'initial_decision',
  }));

  await runTrainingPersistenceQuery(
    () => supabase.from('training_attempt_hands').upsert(handRows, {
      onConflict: 'attempt_id,hand_ordinal',
      ignoreDuplicates: true,
      defaultToNull: false,
    }),
    { label: 'TrainingAttempt:hand-register' },
  );
  const manifestResult = await runTrainingPersistenceQuery(
    () => supabase.from('training_attempt_hands')
      .select('hand_ordinal, snapshot_key')
      .eq('attempt_id', attemptId)
      .gte('hand_ordinal', 1)
      .lte('hand_ordinal', targetHands)
      .order('hand_ordinal', { ascending: true }),
    { label: 'TrainingAttempt:hand-read' },
  );
  const allManifestHands = manifestResult.data || [];
  const manifestHands = allManifestHands.filter((hand) => hand.hand_ordinal >= start
    && hand.hand_ordinal < start + questions.length);
  if (manifestHands.length !== questions.length) {
    throw new TrainingAttemptDeliveryError(
      'The Training hand manifest is incomplete.',
      'TRAINING_ATTEMPT_MANIFEST_INCOMPLETE',
      503,
    );
  }
  const snapshotKeys = allManifestHands.map((hand) => hand.snapshot_key);
  const snapshotResult = await selectInBatches(
    snapshotKeys,
    (batch) => runTrainingPersistenceQuery(
      () => supabase.from('training_question_snapshots')
        .select('snapshot_key, source_question_id, game_id, level, content_digest, question_data')
        .in('snapshot_key', batch),
      { label: 'TrainingAttempt:snapshot-read' },
    ),
  );
  const snapshotByKey = new Map((snapshotResult.data || []).map((row) => [row.snapshot_key, row]));
  // Validate the whole registered round, including earlier incremental
  // deliveries. A concurrent request cannot reuse another slot's scenario.
  const allManifested = allManifestHands.map((hand) => snapshotByKey.get(hand.snapshot_key));
  assertManifestSnapshots({ manifested: allManifested, gameId, identity, handOrdinalStart: 1 }, dependencies);
  const manifested = manifestHands.map((hand) => snapshotByKey.get(hand.snapshot_key));
  return deliverManifestSnapshots({
    manifested,
    userId,
    clientSessionId,
    gameId,
    attemptId,
    handOrdinalStart: start,
    identity,
  }, dependencies);
}

const runtimeReviewDependencies = Object.freeze({
  assertQuestionReviewed: assertTrainingQuestionReviewed,
  prepareQuestion: prepareTrainingQuestionForDelivery,
});

/** Dependency binding for isolated persistence tests; runtime exports always use the static ledger. */
export function createTrainingAttemptDeliveryService({ assertQuestionReviewed, prepareQuestion }) {
  if (typeof assertQuestionReviewed !== 'function' || typeof prepareQuestion !== 'function') {
    throw new TypeError('Trusted review and receipt dependencies are required.');
  }
  const dependencies = Object.freeze({ assertQuestionReviewed, prepareQuestion });
  return Object.freeze({
    prepareTrainingAttemptDelivery: (input) => prepareAttemptWithReview(input, dependencies),
    recoverTrainingAttemptHand: (input) => recoverHandWithReview(input, dependencies),
    readTrainingAttemptContinuation: (input) => readContinuationWithReview(input, dependencies),
    registerTrainingAttemptContinuation: (input) => registerContinuationWithReview(input, dependencies),
  });
}

export const prepareTrainingAttemptDelivery = (input) => prepareAttemptWithReview(input, runtimeReviewDependencies);
export const recoverTrainingAttemptHand = (input) => recoverHandWithReview(input, runtimeReviewDependencies);
export const readTrainingAttemptContinuation = (input) => readContinuationWithReview(input, runtimeReviewDependencies);
export const registerTrainingAttemptContinuation = (input) => registerContinuationWithReview(input, runtimeReviewDependencies);

export function isTrainingAttemptContractError(error) {
  return error instanceof TrainingAttemptDeliveryError
    || error instanceof TrainingSessionAttemptContractError
    || error instanceof TrainingQuestionReviewError
    || error?.code === 'TRAINING_QUESTION_REVIEW_REQUIRED';
}
