import { isFixedFlopPractice, FLOP_PRACTICE_DATASET, validFixedFlopEvidence } from './fixedFlopPractice.mjs';
import { createHash } from 'node:crypto';
import { validateQuestionBeforePublicServe } from './questionContract.mjs';

export const TRAINING_QUESTION_REVIEW_VERSION = 'training-question-review.1';
export const MIN_REVIEWED_PATH_PROBABILITY = 0.0001;
const SHA256 = /^[a-f0-9]{64}$/;
const TRANSPORT_KEYS = new Set(['_gradingContext', 'level', 'questionContract']);
const result = (eligible, reason) => Object.freeze({ eligible, reason });
const text = (value) => String(value ?? '').trim();
const number = (value) => typeof value === 'number' && Number.isFinite(value);

// Only the immutable, source-owned ledger is registered. Mutable editorial
// ledgers remain live inputs to the pure evaluator and are never cached.
const staticReviewIndexes = new WeakMap();
const validReviewLedger = ledger => ledger?.contractVersion === TRAINING_QUESTION_REVIEW_VERSION && Array.isArray(ledger.reviews);
const reviewIndexKey = (id, fingerprint) => JSON.stringify([id, fingerprint]);
const indexableReview = entry => entry && typeof entry.questionId === 'string'
  && entry.questionId.trim() && typeof entry.questionFingerprint === 'string' && SHA256.test(entry.questionFingerprint);

function freezeReviewData(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  for (const child of Object.values(value)) freezeReviewData(child, seen);
  Object.freeze(value);
}

function buildReviewIndex(ledger) {
  const byFingerprint = new Map();
  const byGame = new Map();
  for (const entry of ledger.reviews) {
    if (!indexableReview(entry)) continue;
    const key = reviewIndexKey(entry.questionId, entry.questionFingerprint);
    let bucket = byFingerprint.get(key);
    if (!bucket) {
      bucket = { entries: [], revoked: false, approvalCounts: new Map() };
      byFingerprint.set(key, bucket);
    }
    bucket.entries.push(entry);
    if (entry.status === 'revoked') bucket.revoked = true;
    if (entry.status === 'approved') {
      bucket.approvalCounts.set(entry.gameId, (bucket.approvalCounts.get(entry.gameId) || 0) + 1);
    }
  }
  // Preserve source order and the original candidate semantics. A revocation
  // applies across games; duplicate approvals are ambiguous within a game.
  for (const entry of ledger.reviews) {
    if (!indexableReview(entry) || entry.status !== 'approved') continue;
    const bucket = byFingerprint.get(reviewIndexKey(entry.questionId, entry.questionFingerprint));
    if (bucket.revoked || bucket.approvalCounts.get(entry.gameId) !== 1) continue;
    let ids = byGame.get(entry.gameId);
    if (!ids) { ids = new Set(); byGame.set(entry.gameId, ids); }
    ids.add(entry.questionId);
  }
  return { byFingerprint, byGame };
}

/** Bind the trusted source ledger once. The index is private and cannot grant approval. */
export function indexStaticTrainingReviewLedger(ledger) {
  if (!validReviewLedger(ledger) || !Object.isFrozen(ledger) || !Object.isFrozen(ledger.reviews)) {
    throw new TypeError('Expected an immutable static Training review ledger');
  }
  if (staticReviewIndexes.has(ledger)) return;
  // The original export freezes its array, not its records. Freeze the nested
  // source data before caching any selector so a revocation cannot become stale.
  freezeReviewData(ledger);
  staticReviewIndexes.set(ledger, buildReviewIndex(ledger));
}

/** Return detached candidate IDs; each delivered body still needs full review. */
export function trainingReviewCandidateIds(ledger, gameId) {
  if (!validReviewLedger(ledger)) return [];
  const index = staticReviewIndexes.get(ledger);
  if (index) return [...(index.byGame.get(gameId) || [])];
  // Keep the inexpensive single-game query for mutable editorial/test ledgers.
  const reviews = ledger.reviews.filter(indexableReview);
  const keyOf = entry => reviewIndexKey(entry.questionId, entry.questionFingerprint);
  const revoked = new Set(reviews.filter(entry => entry.status === 'revoked').map(keyOf));
  const approvals = reviews.filter(entry => entry.status === 'approved' && entry.gameId === gameId);
  const counts = new Map();
  for (const entry of approvals) counts.set(keyOf(entry), (counts.get(keyOf(entry)) || 0) + 1);
  return [...new Set(approvals.filter(entry => !revoked.has(keyOf(entry)) && counts.get(keyOf(entry)) === 1)
    .map(entry => entry.questionId))];
}

function matchingReviewRecords(ledger, questionId, fingerprint) {
  const index = staticReviewIndexes.get(ledger);
  if (index) return index.byFingerprint.get(reviewIndexKey(questionId, fingerprint))?.entries || [];
  return ledger.reviews.filter(entry => entry?.questionId === questionId && entry.questionFingerprint === fingerprint);
}


function instructionalText(value) {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(instructionalText).join(' ');
  if (value && typeof value === 'object') return Object.values(value).map(instructionalText).join(' ');
  return '';
}

function claimsIcmUtility(question) {
  const claims = [question.question, question.explanation, question.structuredExplanation,
    question.evidenceDisclosure, question.scenario?.context].map(instructionalText).join(' ');
  // This is the materializer's explicit chip-EV disclosure, not an ICM
  // recommendation. Remove only that complete phrase before looking for
  // positive or contradictory claims elsewhere in the instruction.
  const withoutChipEvDisclosure = claims.replace(/\bchip\s+EV\s*\(\s*no\s+ICM\s*\)/gi, 'chip EV');
  return /icm|bubble|pay.?jump/i.test(withoutChipEvDisclosure);
}

function ordered(value, root = false) {
  if (Array.isArray(value)) return value.map((entry) => ordered(entry));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort()
      .filter((key) => value[key] !== undefined && !(root && TRANSPORT_KEYS.has(key)))
      .map((key) => [key, ordered(value[key])]));
  }
  return value;
}

export function reviewDigest(value, questionRoot = false) {
  return createHash('sha256').update(JSON.stringify(ordered(value, questionRoot)) ?? 'null').digest('hex');
}

/** Exact content, solution and source are reviewed together. An ID alone is never approval. */
export function trainingQuestionReviewFingerprints(question) {
  return {
    questionFingerprint: reviewDigest(question, true),
    solutionFingerprint: reviewDigest({
      options: question?.options, correctAnswer: question?.correctAnswer,
      explanation: question?.explanation, structuredExplanation: question?.structuredExplanation,
      solverPolicy: question?.solverPolicy, gtoFrequencies: question?.gtoFrequencies,
      actionEVs: question?.actionEVs, evData: question?.evData,
    }),
    sourceFingerprint: reviewDigest({
      source: question?.source, sourceClassification: question?.sourceClassification,
      evidenceDisclosure: question?.evidenceDisclosure, solverProvenance: question?.solverProvenance,
      sourceArtifact: question?.solverPolicy?.sourceArtifact,
    }),
  };
}

export function trainingQuestionHasFourChoices(question) {
  const options = question?.options;
  if (!Array.isArray(options) || options.length !== 4) return false;
  const ids = options.map((option) => text(option?.id));
  const labels = options.map((option) => text(option?.text).replace(/\s+/g, ' ').toLowerCase());
  return ids.every(Boolean) && labels.every(Boolean)
    && new Set(ids).size === 4 && new Set(labels).size === 4
    && ids.includes(text(question.correctAnswer));
}

// Authored lessons retain four choices. A sparse exact solver node instead
// owns its entire recorded legal action set, never a padded or truncated subset.
export function trainingQuestionHasReviewedChoices(question) {
  if (trainingQuestionHasFourChoices(question)) return true;
  const options = question?.options;
  const policy = question?.solverPolicy;
  if (!Array.isArray(options) || ![2, 3].includes(options.length)
    || standaloneConcept(question)
    || question.dataQuality !== 'SOLVER_EXACT' || policy?.kind !== 'exact'
    || policy.qualitySeal !== 'SOLVER_EXACT' || policy.fallbackReason !== null
    || policy.validDomain?.completeKey !== true || !Array.isArray(policy.actions)
    || policy.actions.length !== options.length
    || policy.actions.some((action) => action?.legal !== true)) return false;
  const ids = options.map((option) => text(option?.id));
  const labels = options.map((option) => text(option?.text).replace(/\s+/g, ' ').toLowerCase());
  return ids.every(Boolean) && labels.every(Boolean)
    && new Set(ids.map((id) => id.toLowerCase())).size === options.length
    && new Set(labels).size === options.length
    && ids.includes(text(question.correctAnswer))
    && options.every((option) => option.contractDistractor !== true
      && policy.actions.some((action) => action.id === option.id && action.label === option.text));
}

function reviewedChoiceFailureReason(question) {
  return question?.solverPolicy?.kind === 'exact' && [2, 3].includes(question?.options?.length)
    ? 'complete_reviewed_solver_choices_required'
    : 'four_distinct_reviewed_choices_required';
}

export function reviewedPresentationMatches(canonical, served) {
  const content = (question) => ({
    question: question?.question,
    scenario: question?.scenario,
    heroCards: question?.heroCards,
    boardCards: question?.boardCards,
    options: question?.options?.map(({ id, text: label }) => ({ id, text: label })),
    correctAnswer: question?.correctAnswer,
    explanation: question?.explanation,
    structuredExplanation: question?.structuredExplanation,
    solverPolicy: question?.solverPolicy,
    gtoFrequencies: question?.gtoFrequencies,
    actionEVs: question?.actionEVs,
    evData: question?.evData,
  });
  return trainingQuestionHasReviewedChoices(canonical) && trainingQuestionHasReviewedChoices(served)
    && reviewDigest(content(canonical)) === reviewDigest(content(served));
}

function standaloneConcept(question) {
  const scenario = question?.scenario || {};
  return (scenario.isPsychology === true || scenario.isConceptQuestion === true)
    && !scenario.isActionDrill && !scenario.isSyncedHandDrill
    && !(question.heroCards?.length || question.boardCards?.length || scenario.boardCards?.length)
    && !scenario.heroPosition && !scenario.villainPosition
    && scenario.heroStack == null && scenario.villainStack == null;
}

/** Replay recorded contributions, including dead ante money, without inventing any stacks. */
export function reviewedHandAccounting(question) {
  const key = question?.solverPolicy?.key;
  const scenario = question?.scenario || {};
  const stacks = key?.stackVector;
  const blinds = key?.blinds;
  const bb = blinds?.bigBlind;
  const fail = (reason) => result(false, reason);
  if (!Array.isArray(stacks) || stacks.length !== key?.tableSize || stacks.length < 2
    || !Number.isInteger(bb) || bb <= 0 || blinds.complete !== true
    || key?.publicActionHistory?.complete !== true
    || !Array.isArray(key.publicActionHistory.actions) || !Array.isArray(blinds.straddles)) return fail('recorded_hand_state_missing');
  if (stacks.some((seat) => !seat || !text(seat.position) || !Number.isInteger(seat.stackChips)
    || seat.stackChips <= 0 || !Number.isInteger(seat.committedChips)
    || seat.committedChips < 0 || seat.committedChips > seat.stackChips)
    || new Set(stacks.map((seat) => seat.position)).size !== stacks.length
    || new Set(stacks.map((seat) => seat.stackChips)).size !== stacks.length) {
    return fail('complete_distinct_starting_stacks_required');
  }
  const tournament = /mtt|tourn|sng|spin/i.test([
    question?.gameId, scenario.format, scenario.gameType, key?.tournamentUtility?.mode,
  ].join(' '));
  if (tournament && (blinds.bigBlindAnte !== bb || blinds.ante !== 0
    || Number(scenario.ante ?? scenario.bigBlindAnte) !== 1)) return fail('tournament_one_bb_ante_required');
  if (!Number.isInteger(blinds.ante) || blinds.ante < 0
    || !Number.isInteger(blinds.bigBlindAnte) || blinds.bigBlindAnte < 0) return fail('invalid_ante_state');
  const byPosition = new Map(stacks.map((seat) => [seat.position, { ...seat, spent: blinds.ante, wager: 0, folded: false }]));
  const post = (position, chips, dead = false) => {
    const seat = byPosition.get(position);
    if (!seat || !Number.isInteger(chips) || chips < 0) return false;
    seat.spent += chips;
    if (!dead) seat.wager += chips;
    return seat.spent <= seat.stackChips;
  };
  if (!post(key.positions?.smallBlind, blinds.smallBlind)
    || !post(key.positions?.bigBlind, bb)
    || !post(key.positions?.bigBlind, blinds.bigBlindAnte, true)) return fail('blind_posting_mismatch');
  for (const straddle of blinds.straddles || []) {
    const position = stacks.find((seat) => seat.seat === straddle.seat)?.position;
    const alreadyPosted = byPosition.get(position)?.wager || 0;
    if (!post(position, straddle.amount - alreadyPosted)) return fail('straddle_posting_mismatch');
  }
  const streets = ['preflop', 'flop', 'turn', 'river'];
  let street = 0;
  let maximum = Math.max(...[...byPosition.values()].map((seat) => seat.wager));
  for (const action of key.publicActionHistory.actions || []) {
    if (!action || typeof action !== 'object') return fail('recorded_action_missing');
    const nextStreet = streets.indexOf(action.street);
    if (nextStreet < street || nextStreet > street + 1) return fail('action_history_street_mismatch');
    if (nextStreet !== street) {
      for (const seat of byPosition.values()) seat.wager = 0;
      street = nextStreet;
      maximum = 0;
    }
    const seat = byPosition.get(action.actor);
    if (!seat || seat.folded || seat.spent >= seat.stackChips) return fail('action_history_actor_mismatch');
    if (action.action === 'fold') { seat.folded = true; continue; }
    if (action.action === 'check') {
      if (seat.wager !== maximum) return fail('illegal_recorded_check');
      continue;
    }
    if (!['bet', 'raise', 'call', 'all_in'].includes(action.action)) return fail('unsupported_recorded_action');
    const target = action.amountChips;
    const delta = target - seat.wager;
    const remaining = seat.stackChips - seat.spent;
    if (!Number.isInteger(target) || delta <= 0 || delta > remaining) return fail('recorded_wager_mismatch');
    if (action.action === 'call' && delta !== Math.min(maximum - seat.wager, remaining)) return fail('illegal_recorded_call');
    if (action.action === 'bet' && maximum !== 0) return fail('illegal_recorded_bet');
    if (action.action === 'raise' && target <= maximum) return fail('illegal_recorded_raise');
    if ((action.action === 'all_in' || action.allIn === true) && delta !== remaining) return fail('recorded_all_in_mismatch');
    seat.spent += delta;
    seat.wager = target;
    maximum = Math.max(maximum, target);
  }
  if ([...byPosition.values()].some((seat) => seat.spent !== seat.committedChips)) return fail('recorded_contributions_mismatch');
  const total = [...byPosition.values()].reduce((sum, seat) => sum + seat.spent, 0);
  const displayedTotal = (scenario.pot + (scenario.heroCommittedTotal || 0) + (scenario.villainCommittedTotal || 0)) * bb;
  if (!number(displayedTotal) || Math.abs(total - displayedTotal) > 0.000001) return fail('recorded_pot_mismatch');
  return result(true, 'recorded_hand_accounting_valid');
}

export function trainingQuestionReviewPrerequisites(question) {
  if (!trainingQuestionHasReviewedChoices(question)) return result(false, reviewedChoiceFailureReason(question));
  if (!text(question?.question) || !text(question?.explanation)) return result(false, 'prompt_or_explanation_missing');
  if (standaloneConcept(question)) {
    if (question.solverPolicy?.kind !== 'curated') return result(false, 'concept_review_evidence_mismatch');
    if (!validateQuestionBeforePublicServe(question).valid) return result(false, 'question_contract_invalid');
    return result(true, 'authored_concept_ready_for_individual_review');
  }
  const fail = (reason) => result(false, reason);
  const policy = question.solverPolicy;
  const actions = (Array.isArray(policy?.actions) ? policy.actions : []).filter((action) => action && action.legal !== false);
  const signatures = actions.map((action) => JSON.stringify([action.family, action.size?.chips ?? null])).sort();
  const legalSignatures = (Array.isArray(policy?.key?.legalActions) ? policy.key.legalActions : []).filter(Boolean).map((action) => JSON.stringify([action.action, action.exactChips ?? null])).sort();
  const choiceCount = question.options.length;
  if (policy?.kind !== 'exact' || actions.length !== choiceCount
    || new Set(actions.map((action) => action.id)).size !== choiceCount || new Set(signatures).size !== choiceCount
    || question.options.some((option) => !actions.some((action) => action.id === option.id && action.label === option.text))
    || JSON.stringify(signatures) !== JSON.stringify(legalSignatures)) return fail(choiceCount === 4 ? 'four_evidence_matched_legal_actions_required' : 'complete_evidence_matched_legal_actions_required');
  const accounting = reviewedHandAccounting(question);
  if (!accounting.eligible) return accounting;
  const icmClaim = claimsIcmUtility(question);
  if ((icmClaim || policy.key.tournamentUtility?.model === 'icm') && (policy.key.tournamentUtility?.model !== 'icm' || !policy.key.payouts?.length
    || policy.tournamentUtilityEv?.measuredByAction !== true || policy.chipEv?.measuredByAction === true)) return fail('icm_utility_evidence_required');
  if (!validateQuestionBeforePublicServe(question).valid) return fail('question_contract_invalid');
  return result(true, 'hand_ready_for_individual_review');
}

/** Pure evaluator; runtime callers use the trusted static-ledger wrapper. */
export function evaluateTrainingQuestionReview(question, ledger, gameId = question?.gameId) {
  const fail = (reason) => result(false, reason);
  if (!text(question?.id) || !trainingQuestionHasReviewedChoices(question)) return fail(reviewedChoiceFailureReason(question));
  if (!validReviewLedger(ledger)) return fail('review_ledger_invalid');
  const fingerprints = trainingQuestionReviewFingerprints(question);
  const matches = matchingReviewRecords(ledger, String(question.id), fingerprints.questionFingerprint);
  if (matches.some((entry) => entry.status === 'revoked')) return fail('question_review_revoked');
  const approvals = matches.filter((entry) => entry.status === 'approved' && entry.gameId === gameId);
  if (approvals.length !== 1) return fail('individual_question_review_required');
  const review = approvals[0];
  if (Object.entries(fingerprints).some(([key, value]) => !SHA256.test(review[key] || '') || review[key] !== value)) return fail('reviewed_solution_or_source_changed');
  const evidence = review.evidence;
  if (!text(review.reviewId) || !text(review.gameId) || !text(review.reviewer?.id) || !text(review.reviewer?.name)
    || !Number.isFinite(Date.parse(review.reviewedAt)) || !text(evidence?.reference)
    || text(evidence?.rationale).length < 40
    || !['choices', 'answer', 'explanation', 'source'].every((key) => evidence?.checks?.[key] === true)) return fail('individual_review_evidence_incomplete');
  if (standaloneConcept(question)) {
    if (!text(question?.question) || !text(question?.explanation)) return fail('prompt_or_explanation_missing');
    if (!validateQuestionBeforePublicServe(question).valid) return fail('question_contract_invalid');
    return ['authored_concept', 'exact_arithmetic'].includes(evidence.kind)
      && question.solverPolicy?.kind === 'curated'
      ? result(true, 'individually_reviewed_concept') : fail('concept_review_evidence_mismatch');
  }
  const prerequisites = trainingQuestionReviewPrerequisites(question);
  if (!prerequisites.eligible) return prerequisites;
  const policy = question.solverPolicy;
  const convergence = evidence?.convergence;
  if (evidence?.kind !== 'solver_tree'
    || !['actionHistory', 'accounting', 'utilityModel'].every((key) => evidence?.checks?.[key] === true)
    || !SHA256.test(evidence.artifactChecksum || '')
    || evidence.artifactChecksum !== policy.sourceArtifact?.sourceArtifactChecksum
    || evidence.recordedStateFingerprint !== reviewDigest(policy.key)
    || evidence.node !== policy.node?.sourceNode
    || !number(convergence?.exploitability) || convergence.exploitability < 0
    || !number(convergence?.maximum) || convergence.maximum <= 0 || convergence.exploitability > convergence.maximum
    || !text(convergence?.unit)
    || !number(evidence.pathProbability) || evidence.pathProbability < MIN_REVIEWED_PATH_PROBABILITY || evidence.pathProbability > 1
    || text(evidence.pathReview).length < 40) return fail('solver_review_evidence_incomplete');
  if (String(policy.sourceArtifact.scenarioHash || '').startsWith('v31:' + FLOP_PRACTICE_DATASET + ':')
    && !validFixedFlopEvidence(question, evidence)) return fail('fixed_flop_review_evidence_mismatch');
  return result(true, 'individually_reviewed_solver_question');
}

export function trainingReviewedScenarioIdentity(question) {
  const key = question?.solverPolicy?.key;
  if (standaloneConcept(question)) return reviewDigest({ question: question.question, scenario: question.scenario });
  // Holding changes alone do not create a new scenario.
  return reviewDigest({ ...key, holding: undefined });
}

export function validateReviewedRoundVariety(questions) {
  const scenarios = new Set();
  const depths = new Set();
  const fixedFlop = questions.length > 0 && questions.every(isFixedFlopPractice);
  const flops = new Set();
  for (const question of questions) {
    const identity = trainingReviewedScenarioIdentity(question);
    if (scenarios.has(identity)) return result(false, 'reviewed_scenario_repeated');
    scenarios.add(identity);
    if (standaloneConcept(question)) continue;
    const key = question?.solverPolicy?.key;
    const hero = key?.stackVector?.find((seat) => seat.position === key.positions?.hero);
    const depth = hero?.stackChips / key?.blinds?.bigBlind;
    if (fixedFlop) {
      const board = [...key.board].sort().join('');
      if (flops.has(board)) return result(false, 'reviewed_scenario_repeated');
      flops.add(board);
    }
    if (!number(depth) || (!fixedFlop && depths.has(depth))) return result(false, 'reviewed_stack_depth_repeated');
    depths.add(depth);
  }
  return result(true, 'reviewed_round_varied');
}
