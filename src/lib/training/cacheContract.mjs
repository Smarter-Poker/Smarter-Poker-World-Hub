import { filterRowsToDeclaredStreet } from './declaredStreet.js';
import { isVerifiedSolverQuestion } from './solverDecisionEvidence.js';

const normalize = (value) => String(value || '').trim().toUpperCase();

export { DEFAULT_PLO4_GAME_IDS, isDefaultPlo4Game } from './defaultVariants.mjs';
export const PLO4_CASH_MATH_QUESTION_SUFFIX = '_plo4_cash_math_v3';

import { buildEvArithmeticQuestion, EV_ARITHMETIC_REVISION } from './evArithmetic.mjs';
import { buildComboArithmeticQuestion, COMBO_ARITHMETIC_REVISION } from './comboArithmetic.mjs';
import { buildFiniteMathDrill, DISTINCT_MATH_CURRICULUM_SIZE } from './deterministicMathGames.mjs';
export { DISTINCT_MATH_CURRICULUM_SIZE };

export function distinctMathCurriculumSuffix(gameId, variant, { targetStreet, bettingStructure } = {}) {
  if (targetStreet || bettingStructure === 'fixed_limit') return '';
  if (gameId === 'cash-005' && variant === 'plo4') return PLO4_CASH_MATH_QUESTION_SUFFIX;
  if (variant !== 'nlh') return '';
  if (gameId === 'adv-006') return EV_ARITHMETIC_REVISION;
  if (gameId === 'adv-013') return COMBO_ARITHMETIC_REVISION;
  if (gameId === 'cash-016') return '_multiway_math_v2';
  if (gameId === 'mtt-022') return '_clock_math_v2';
  if (gameId === 'mtt-023') return '_registration_math_v2';
  return '';
}

function exactBuilder(gameId, revision) {
  if (gameId === 'adv-006' && revision === EV_ARITHMETIC_REVISION) return buildEvArithmeticQuestion;
  if (gameId === 'adv-013' && revision === COMBO_ARITHMETIC_REVISION) return buildComboArithmeticQuestion;
  return null;
}

export function distinctMathQuestionId(gameId, level, slot, revision) {
  if (exactBuilder(gameId, revision)) level = 1;
  // Only this PLO problem changed its choices. Preserve the other 59 ids
  // so existing seen history still describes exactly the same questions.
  const optionRevision = gameId === 'cash-005' && slot === 58 && revision === PLO4_CASH_MATH_QUESTION_SUFFIX
    ? '_stack_options_v2' : '';
  return `curated_${gameId}_L${level}_math_${slot}${optionRevision}${revision}`;
}

// Validate a new full-curriculum allocation against the authored problem,
// including its grading key. History, a cache timestamp or a matching suffix
// alone cannot establish that a question actually teaches this game.
export function matchesFiniteMathCampaign(question, gameId, level, revision) {
  if (!revision) return true;
  const id = String(question?.id || '');
  const match = /_math_(\d+)_/.exec(id);
  const slot = match ? Number(match[1]) : -1;
  const build = exactBuilder(gameId, revision);
  if (build) {
    const expected = build(slot);
    const scenario = question?.scenario;
    return Boolean(expected && scenario && !question.heroCards && !question.boardCards && !question.stackDepth &&
      ['id','gameId','source','type','dataQuality','evidenceDisclosure','question','correctAnswer','correctAnswerText','explanation']
        .every(key => question[key] === expected[key]) &&
      Object.entries(expected.scenario).every(([key,value]) => scenario[key] === value) &&
      Object.keys(scenario).every(key => Object.hasOwn(expected.scenario,key) ||
        (['action','context'].includes(key) && scenario[key] === '')) &&
      Array.isArray(question.options) && question.options.length === 4 &&
      expected.options.every((choice,i) => Object.entries(choice).every(([key,value]) => question.options[i]?.[key] === value)));
  }
  if (slot < 0 || slot >= DISTINCT_MATH_CURRICULUM_SIZE ||
      id !== distinctMathQuestionId(gameId, level, slot, revision) ||
      !question.scenario?.exactMathMetrics) return false;
  const authored = buildFiniteMathDrill(gameId, slot, Number(level));
  if (!authored || question.question !== authored.question ||
      question.scenario.heroPosition !== authored.heroPosition ||
      question.scenario.street !== authored.street) return false;
  const options = question.options || [];
  return options.length === authored.options.length &&
    options.every((option, index) => option.id === authored.options[index].id &&
      option.text === authored.options[index].text) &&
    question.correctAnswer === authored.correctAnswer;
}

export function conceptFitsPokerRules(topic, variant, bettingStructure) {
  if (topic === 'plo8_scoop' || topic === 'plo8_hilo') return variant === 'plo8';
  if (topic === 'fixed_limit_cap' || topic === 'fixed_limit') return bettingStructure === 'fixed_limit';
  return true;
}

/**
 * A standalone mental-game question has no poker hand to filter. Classify
 * only the authored psychology source in its declared game family; a missing
 * holding on a solver, chart, action drill, or partial hand is never enough.
 * This is selection logic, not approval: the exact editorial gate still runs.
 */
export function isStandalonePsychologyQuestion(question, gameConfig) {
  const scenario = question?.scenario || {};
  const policy = question?.solverPolicy;
  const key = policy?.key || {};
  const noCards = value => value == null || (Array.isArray(value) && value.length === 0);
  const noPosition = value => value == null || value === '' || value === 'UNKNOWN';
  const absent = value => value == null || value === '';
  return normalize(gameConfig?.sourceOfTruth) === 'SCENARIO'
    && /^psy-\d{3}$/.test(String(question?.gameId || ''))
    && question?.source === 'PSYCHOLOGY_BANK'
    && question?.sourceClassification === 'CURATED' && question?.dataQuality === 'CURATED'
    && scenario.isPsychology === true && !scenario.isActionDrill && !scenario.isSyncedHandDrill
    && policy?.kind === 'curated' && policy?.sourceArtifact?.system === 'PSYCHOLOGY_BANK'
    && [question.heroCards, question.boardCards, scenario.heroCards, scenario.boardCards, key.holding, key.board].every(noCards)
    && ['heroPosition', 'villainPosition', 'position', 'street', 'heroStack', 'villainStack', 'stackDepth',
      'effectiveStack', 'pot', 'potSize', 'potBb', 'toCall', 'facingBet'].every(field => absent(scenario[field]))
    && absent(question.pot) && absent(question.potSize) && absent(question.stackDepth)
    && !scenario.handData && !question.handData
    && absent(key.tableSize) && !key.blinds?.complete
    && absent(key.blinds?.bigBlind) && absent(key.blinds?.smallBlind)
    && !key.blinds?.ante && !key.blinds?.bigBlindAnte && !key.blinds?.straddles?.length
    && [key.positions?.hero, key.positions?.button, key.positions?.smallBlind, key.positions?.bigBlind].every(noPosition)
    && !key.positions?.villains?.length
    && Array.isArray(key.stackVector)
    && key.stackVector.every(seat => noPosition(seat?.position) && absent(seat?.stackChips)
      && absent(seat?.stackBb) && !seat?.committedChips && !seat?.allIn)
    && !key.publicActionHistory?.complete && !key.publicActionHistory?.actions?.length
    && !key.tournamentUtility?.complete && !key.tournamentUtility?.model
    && !key.payouts?.length && !key.bounties?.length
    && noPosition(policy?.node?.actor) && absent(policy?.node?.potBb) && absent(policy?.node?.facingBetBb);
}

// Each of these curricula always deals the same seat. Explain an incompatible
// new selection before spending a request rebuilding the same unusable pool.
export function suitComparisonSelectionError(selection, positions) {
  if (positions?.length || selection.targetStreet || selection.gameMode !== 'full' ||
      selection.handSelection !== 'all' || (selection.variant && selection.variant !== 'nlh') ||
      (selection.format && selection.format !== 'cash') ||
      (selection.bettingStructure && selection.bettingStructure !== 'no_limit')) {
    return 'Suit & Blocker Lab uses recorded no-limit Hold’em cash flops. Clear table filters to start.';
  }
  return '';
}

export function fixedMathSeatError(revision, targetPositions) {
  if (!targetPositions?.length) return '';
  if (revision === EV_ARITHMETIC_REVISION) return 'EV Calculations uses stated pot sizes. Clear the seat selection to start this drill.';
  if (revision === COMBO_ARITHMETIC_REVISION) {
    return 'Combo Counting uses known cards only. Clear the seat selection to start this drill.';
  }
  if (revision === '_registration_math_v2' && !targetPositions.includes('BTN')) {
    return 'Registration Edge is played from the button. Select BTN to start this drill.';
  }
  if (revision === '_multiway_math_v2' && !targetPositions.includes('BB')) {
    return 'Multi-way Pot Defense is played from the big blind. Select BB to start this drill.';
  }
  return '';
}

// Audited tournament BBA push/fold & PKO chart families (rejects older no-ante 'Tournament').
export const AUDITED_TOURNAMENT_CHART_GAME_TYPES = Object.freeze([
  'Tournament_bba',
  'Tournament_3max_bba',
  'Tournament_6max_bba',
  'Tournament_6max_pko_bba',
  'Tournament_6max_pko_late_bba',
  'Tournament_9max_bba',
]);

export function isAuditedTournamentChartScenarioHash(hash) {
  const parts = String(hash || '').trim().split('|');
  return parts[0] === 'chart' && AUDITED_TOURNAMENT_CHART_GAME_TYPES.includes(parts[1]);
}

/**
 * Questions produced by the deterministic/curated engines still belong to the
 * exact Training game contract that requested them. Preserve authored values,
 * but fill missing PIO family and stack metadata before the served envelope is
 * cached. record-question revalidates these fields from the server-owned row;
 * without them a hand can be shown and graded in the browser, then rejected as
 * expired when its answer is persisted.
 */
export function hydrateMissingPIOScenarioContract(question, gameConfig) {
  if (!question || typeof question !== 'object') return question;
  if (question.scenario?.isCatalogExercise === true && question.source === 'CURATED_SCENARIO') return question;
  if (gameConfig?.id === 'adv-002' && question.scenario?.isSuitComparison) return question;
  if (['adv-006', 'adv-013'].includes(gameConfig?.id) && question.scenario?.isExactArithmetic) return question;
  const source = normalize(gameConfig?.sourceOfTruth);
  if (source === 'ICMIZER' || source === 'SCENARIO') return question;
  const scenario = question.scenario && typeof question.scenario === 'object'
    ? question.scenario
    : {};
  if (!scenario.gameType && gameConfig?.pioGameType) {
    scenario.gameType = String(gameConfig.pioGameType);
  }
  if (!Number.isFinite(Number(scenario.stackDepth)) && Number.isFinite(Number(gameConfig?.pioStackDepth))) {
    scenario.stackDepth = Number(gameConfig.pioStackDepth);
  }
  question.scenario = scenario;
  return question;
}

function optionFamilies(question) {
  return new Set((question?.options || []).map((option) => {
    const text = normalize(typeof option === 'string' ? option : `${option?.id || ''} ${option?.text || ''}`);
    if (/PUSH|SHOVE|JAM|ALL[- ]?IN/.test(text)) return 'PUSH';
    if (/FOLD/.test(text)) return 'FOLD';
    if (/YES/.test(text)) return 'YES';
    if (/NO/.test(text)) return 'NO';
    return text;
  }));
}

function isChartQuestion(row, gameConfig = null) {
  const question = row?.question_data || {};
  const engineType = normalize(row?.engine_type);
  const questionType = normalize(question.type);
  const street = normalize(question?.scenario?.street || question.street);
  const board = question.boardCards || question?.scenario?.boardCards || [];
  const families = optionFamilies(question);
  const legalDecision = (families.has('PUSH') && families.has('FOLD'))
    || (families.has('YES') && families.has('NO'));

  if (!((engineType === 'CHART' || questionType === 'CHART')
    && (!street || street === 'PREFLOP')
    && (!Array.isArray(board) || board.length === 0)
    && legalDecision)) {
    return false;
  }

  if (gameConfig && typeof gameConfig === 'object') {
    const scenario = question.scenario || {};
    if (typeof gameConfig.chartGameType === 'string' && gameConfig.chartGameType.trim().length > 0) {
      if (String(scenario.chartGameType || '').trim() !== gameConfig.chartGameType.trim()) {
        return false;
      }
    }
    const minStack = Number(gameConfig.chartMinStack);
    const maxStack = Number(gameConfig.chartMaxStack);
    const stackDepth = Number(scenario.stackDepth ?? question.stackDepth);
    if (Number.isFinite(stackDepth)) {
      if (Number.isFinite(minStack) && stackDepth < minStack) return false;
      if (Number.isFinite(maxStack) && stackDepth > maxStack) return false;
    }
    if (Array.isArray(gameConfig.chartNodes) && gameConfig.chartNodes.length > 0) {
      const node = String(scenario.chartNode || '').trim();
      if (node && !gameConfig.chartNodes.includes(node)) return false;
    }
    if (Array.isArray(gameConfig.chartPositions) && gameConfig.chartPositions.length > 0) {
      const heroPos = normalize(scenario.heroPosition || scenario.position);
      const allowed = new Set(gameConfig.chartPositions.map((p) => normalize(p)));
      if (heroPos && !allowed.has(heroPos)) return false;
    }
  }
  return true;
}

function isScenarioQuestion(row) {
  const question = row?.question_data || {};
  return normalize(row?.engine_type) === 'SCENARIO'
    || question?.scenario?.isPsychology === true
    || normalize(question.source) === 'PSYCHOLOGY_BANK';
}

function isSanitizedLegacyArchive(question) {
  const provenanceSource = normalize(question?.solverProvenance?.source);
  const legacySource = normalize(question?.legacySource);
  return normalize(question?.source) === 'LEGACY_STRATEGY_ARCHIVE'
    && normalize(question?.dataQuality) === 'LEGACY_UNVERIFIED'
    && question?.solverProvenance?.verified === false
    && (
      String(question?.solverProvenance?.source || '').startsWith('solved_spots_gold_legacy')
      || provenanceSource === 'LOCAL_SOLVER_RANGES'
      || legacySource === 'LOCAL_SOLVER_RANGES'
    )
    && question?.questionContract?.version === 1
    && question?.questionContract?.valid === true
    && String(question?.evidenceDisclosure || '') === 'Legacy strategy archive; writer provenance is unavailable.';
}

const PIO_V31_SOURCE_SYSTEM = 'solved_spots_gold_v31';

/**
 * A game that serves the validated V31 Pio catalog accepts exactly the
 * SOLVER_EXACT questions built from that catalog, and nothing else: no legacy
 * archive row, no hu_cash 100 bb row, no curated concept. The catalog rows are
 * 80 bb and 40 bb cash solves, so the family/stack match below does not apply.
 */
function pioV31CatalogMatches(row) {
  const question = row?.question_data || {};
  const policy = question.solverPolicy || row?.canonical_policy;
  return normalize(row?.engine_type) === 'PIO'
    && normalize(row?.source_classification || question.sourceClassification) === 'SOLVER_EXACT'
    && policy?.kind === 'exact'
    && policy?.sourceArtifact?.system === PIO_V31_SOURCE_SYSTEM
    && isVerifiedSolverQuestion(question);
}

function pioContractMatches(row, gameConfig, { allowSanitizedLegacyArchive = false } = {}) {
  if (gameConfig?.validatedPioCatalog === true) return pioV31CatalogMatches(row);
  const question = row?.question_data || {};
  const scenario = question.scenario || {};
  const engineType = normalize(row?.engine_type);
  const family = String(scenario.gameType || question.gameType || '').trim();
  const stack = Number(scenario.stackDepth ?? question.stackDepth);
  const street = normalize(scenario.street || question.street);
  const source = normalize(question.source);

  if (gameConfig?.id === 'adv-002') {
    return engineType === 'PIO' && source === 'CURATED_SCENARIO' &&
      scenario.isSuitComparison === true && scenario.isConceptQuestion === true &&
      scenario.variant === 'nlh' && street === 'FLOP' && question.gameId === gameConfig.id &&
      (!row.question_id || row.question_id === question.id);
  }
  if (source === 'CURATED_SCENARIO' && !scenario.exactMathMetrics &&
      !conceptFitsPokerRules(scenario.spotType, scenario.variant, scenario.bettingStructure)) return false;

  // Keep old identities for issued attempts. New allocations for these exact
  // math curricula use stable slots with a distinct player-visible problem.
  const mathRevision = distinctMathCurriculumSuffix(gameConfig?.id, scenario.variant);
  if (exactBuilder(gameConfig?.id, mathRevision) && scenario.isExactArithmetic) {
    return engineType === 'PIO' && (!row.question_id || row.question_id === question.id) &&
      matchesFiniteMathCampaign(question, gameConfig.id, 1, mathRevision);
  }
  if (mathRevision && source === 'CURATED_SCENARIO' && scenario.exactMathMetrics) {
    const id = String(row?.question_id || question.id || '');
    if (!id.endsWith(mathRevision)) return false;
    if (/^curated_cash-005_L\d+_math_58_plo4_cash_math_v3$/.test(id)) return false;
  }

  // The two declared preflop games use the separately audited local range
  // engine and do not have a solved_spots_gold family hash.
  if (normalize(gameConfig?.pioStreet) === 'PREFLOP') {
    const canonicalLocalArchive = allowSanitizedLegacyArchive
      && isSanitizedLegacyArchive(question)
      && (
        normalize(question?.legacySource) === 'LOCAL_SOLVER_RANGES'
        || normalize(question?.solverProvenance?.source) === 'LOCAL_SOLVER_RANGES'
      );
    return street === 'PREFLOP'
      && (source === 'LOCAL_SOLVER_RANGES' || canonicalLocalArchive)
      && (!Number.isFinite(stack) || stack === Number(gameConfig?.pioStackDepth));
  }

  // Old warehouse-derived cache rows bypass the live matrix sanitizer. The
  // Phase 4 deep audit found entire legacy ICM cells with zero credible hands,
  // so matching family/stack/street is not sufficient proof. An unsealed
  // warehouse cache row must miss cache and pass through the deterministic
  // reader, which re-reads the matrix, validates the chosen hand and EV, and
  // adds an explicit legacy disclosure. Fully provenance-sealed v2 cache rows
  // remain eligible.
  const sourceName = normalize(question.source);
  const warehouseSource = engineType === 'PIO'
    && !['POSTFLOP_ENGINE', 'CURATED_SCENARIO'].includes(sourceName);
  if (warehouseSource && !isVerifiedSolverQuestion(question)) {
    // The serving endpoints always leave this false so a cached legacy row
    // can never bypass a fresh warehouse re-read and matrix sanitizer. The
    // answer endpoint may opt in only for the exact, server-canonicalized
    // archive envelope it wrote immediately before serving that question.
    if (!(allowSanitizedLegacyArchive && isSanitizedLegacyArchive(question))) return false;
  }

  return engineType === 'PIO'
    && family === String(gameConfig?.pioGameType || '').trim()
    && Number.isFinite(stack)
    && stack === Number(gameConfig?.pioStackDepth);
}

function matchesCatalogExerciseRow(row, exerciseGameId) {
  const q = row?.question_data;
  return Boolean(
    row?.engine_type === 'PIO'
    && row.source_classification === 'CURATED'
    && q?.gameId === exerciseGameId
    && q.id === row.question_id
    && q.source === 'CURATED_SCENARIO'
    && q.scenario?.isCatalogExercise === true
    && q.scenario.isConceptQuestion === true
  );
}

/**
 * Reject cache rows that belong to a different engine family before they can
 * bypass the configured solver. This is intentionally fail-closed for chart
 * and psychology games, where a mismatched row changes the lesson itself.
 */
export function filterCachedRowsForGame(rows, gameConfig, options = {}) {
  if (options.exerciseGameId) {
    return rows.filter((row) => matchesCatalogExerciseRow(row, options.exerciseGameId));
  }
  const filterStandardRows = (candidateRows) => {
    const streetCompatible = filterRowsToDeclaredStreet(candidateRows, gameConfig);
    const source = normalize(gameConfig?.sourceOfTruth);

    if (source === 'ICMIZER') return streetCompatible.filter((row) => isChartQuestion(row, gameConfig));
    if (source === 'SCENARIO') return streetCompatible.filter(isScenarioQuestion);

    return streetCompatible.filter((row) => pioContractMatches(row, gameConfig, options));
  };

  if (options.allowMixedExerciseGameId) {
    const exerciseRows = [];
    const standardRows = [];
    for (const row of rows) {
      if (matchesCatalogExerciseRow(row, options.allowMixedExerciseGameId)) {
        exerciseRows.push(row);
      } else {
        standardRows.push(row);
      }
    }
    return [...filterStandardRows(standardRows), ...exerciseRows];
  }

  return filterStandardRows(rows);
}
