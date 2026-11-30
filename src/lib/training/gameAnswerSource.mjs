/**
 * WHERE A TRAINING GAME'S ANSWERS COME FROM
 * -----------------------------------------------------------------------------
 * Pure classification of one Training game into the kind of answer key it can
 * actually serve today. Nothing here is a list of game ids: every class is
 * derived from the game's declared solver contract (PIOQueryService
 * getGameConfig), its scenario routing (GameScenarioMap) and the spots the
 * verified solver catalog holds.
 *
 *   computed_charts  the game deals computed push/fold chart decisions
 *   solver_spots     the game can reach at least one verified solver spot
 *   scenario_quiz    mindset / table-selection scenario quiz
 *   concepts_only    no verified solver data reaches this game, so it asks
 *                    concept questions rather than grading a hand decision
 *
 * The rule is deliberately conservative. A game is `solver_spots` only when
 * every gate the serving path applies would let a verified catalog spot
 * through; anything unknown, missing or unproven is `concepts_only`.
 */

export const ANSWER_SOURCE = Object.freeze({
  COMPUTED_CHARTS: 'computed_charts',
  SOLVER_SPOTS: 'solver_spots',
  SCENARIO_QUIZ: 'scenario_quiz',
  CONCEPTS_ONLY: 'concepts_only',
});

export const ANSWER_SOURCE_ORDER = Object.freeze([
  ANSWER_SOURCE.COMPUTED_CHARTS,
  ANSWER_SOURCE.SOLVER_SPOTS,
  ANSWER_SOURCE.SCENARIO_QUIZ,
  ANSWER_SOURCE.CONCEPTS_ONLY,
]);

export const ANSWER_SOURCE_LABELS = Object.freeze({
  computed_charts: 'Computed Push/Fold',
  solver_spots: 'Solver Spots',
  scenario_quiz: 'Mindset Quiz',
  concepts_only: 'Concept Questions',
});

/** One short line shown where a concepts-only game starts. */
export const CONCEPTS_ONLY_START_NOTE =
  'Hand decisions for this game unlock when verified solver data is connected. Until then it asks concept questions.';

/**
 * The spots the verified solver catalog holds (table
 * training_solver_artifact_catalog, read 2026-11-29: two rows). This mirrors
 * the catalog; it is not a list of games. When a solve is registered, add its
 * row here and the games that can reach it reclassify on their own.
 */
export const VERIFIED_SOLVER_CATALOG_SPOTS = Object.freeze([
  Object.freeze({ gameType: 'hu_cash', stackDepth: 100, street: 'flop', heroPosition: 'BTN', scenarioHash: 'hu_cash_BTN_100bb_2c4c7c' }),
  Object.freeze({ gameType: 'hu_cash', stackDepth: 100, street: 'turn', heroPosition: 'BTN', scenarioHash: 'turn_hu_cash_BTN_100bb_2c4c7c2d' }),
]);

/**
 * The spot-type gate DeterministicGTOEngine.fetchSolverPool applies to a
 * solver pool: a game whose scenario map names spot types only keeps rows
 * whose scenario hash matches one of them, and fails closed to the concept
 * bank when none match. Kept identical to the engine by
 * __tests__/training-game-answer-source.test.mjs.
 */
export const SOLVER_SPOT_TYPE_HASH_PATTERNS = Object.freeze({
  rfi: /(^|_)(rfi|open|raise_first)(_|$)/i,
  vs3bet: /(^|_)(vs_?3bet|facing_?3bet|3bet_def|3b)(_|$)/i,
  bb_defense: /(^|_)(bb_def|bb_vs|big_blind)(_|$)/i,
  cold_call: /(^|_)(cold_call|flat|overcall)(_|$)/i,
  '4bet': /(^|_)(4bet|four_bet|4b)(_|$)/i,
  squeeze: /(^|_)(squeeze|sqz)(_|$)/i,
  cbet: /(^|_)(cbet|c_?bet|flop_bet)(_|$)/i,
  turn_barrel: /(^|_)(barrel|turn_bet|double_barrel)(_|$)/i,
  river_bluff: /(^|_)(river|bluff|triple_barrel)(_|$)/i,
  check_raise: /(^|_)(check_?raise|xr)(_|$)/i,
  turn_probe: /(^|_)(probe|turn_lead)(_|$)/i,
  river_value: /(^|_)(river_value|thin_value|value_bet)(_|$)/i,
});

function clean(value) {
  return String(value ?? '').trim();
}

function list(value) {
  return Array.isArray(value) ? value : [];
}

/**
 * Which verified catalog spots this game's serving path can actually reach.
 * Returns [] whenever any gate is unproven.
 */
export function reachableVerifiedSolverSpots(gameConfig, {
  scenarioConfig = null,
  catalogSpots = VERIFIED_SOLVER_CATALOG_SPOTS,
  familyStacks = null,
} = {}) {
  if (!gameConfig || clean(gameConfig.sourceOfTruth) !== 'PioSOLVER') return [];
  const family = clean(gameConfig.pioGameType);
  const declaredStack = Number(gameConfig.pioStackDepth);
  if (!family || !Number.isFinite(declaredStack)) return [];
  // A preflop game is routed to the local range generator, never the catalog.
  const declaredStreet = clean(gameConfig.pioStreet).toLowerCase();
  if (declaredStreet === 'preflop') return [];

  // The engine reads the scenario map's stack depths when it has them and the
  // game's declared stack otherwise. The grader accepts only the declared one.
  const mappedStacks = list(scenarioConfig?.stackDepths).map(Number).filter(Number.isFinite);
  const servedStacks = mappedStacks.length > 0 ? mappedStacks : [declaredStack];
  if (!servedStacks.includes(declaredStack)) return [];

  // The reader allowlist (SOLVER_POLICY_FAMILY_STACKS) must admit the pair.
  if (familyStacks) {
    const allowed = list(familyStacks[family]).map(Number);
    if (!allowed.includes(declaredStack)) return [];
  }

  const spotTypes = list(scenarioConfig?.spotTypes);
  const patterns = spotTypes.map((type) => SOLVER_SPOT_TYPE_HASH_PATTERNS[type]).filter(Boolean);
  const positions = list(scenarioConfig?.positions).map((seat) => clean(seat).toUpperCase());

  return list(catalogSpots).filter((spot) => {
    if (!spot || spot.gameType !== family || Number(spot.stackDepth) !== declaredStack) return false;
    if (declaredStreet && clean(spot.street).toLowerCase() !== declaredStreet) return false;
    if (positions.length > 0 && !positions.includes(clean(spot.heroPosition).toUpperCase())) return false;
    if (patterns.length > 0) {
      const hash = clean(spot.scenarioHash).toLowerCase();
      if (!patterns.some((pattern) => pattern.test(hash))) return false;
    }
    return true;
  });
}

/**
 * Classify one game config. `scenarioConfig` is the game's GameScenarioMap
 * entry; `familyStacks` is SOLVER_POLICY_FAMILY_STACKS when the caller has it.
 */
export function classifyGameAnswerSource(gameConfig, options = {}) {
  if (!gameConfig) return ANSWER_SOURCE.CONCEPTS_ONLY;
  const source = clean(gameConfig.sourceOfTruth);
  if (source === 'ICMIZER') return ANSWER_SOURCE.COMPUTED_CHARTS;
  if (source === 'SCENARIO' || clean(gameConfig.engine) === 'SCENARIO') return ANSWER_SOURCE.SCENARIO_QUIZ;
  return reachableVerifiedSolverSpots(gameConfig, options).length > 0
    ? ANSWER_SOURCE.SOLVER_SPOTS
    : ANSWER_SOURCE.CONCEPTS_ONLY;
}

/** Player-facing description of a class. */
export function describeAnswerSource(answerSource) {
  const id = ANSWER_SOURCE_LABELS[answerSource] ? answerSource : ANSWER_SOURCE.CONCEPTS_ONLY;
  return Object.freeze({
    id,
    label: ANSWER_SOURCE_LABELS[id],
    startNote: id === ANSWER_SOURCE.CONCEPTS_ONLY ? CONCEPTS_ONLY_START_NOTE : null,
  });
}

/**
 * Bind the classifier to the registries it reads, so a caller asks by game id.
 */
export function createGameAnswerSourceResolver({ getGameConfig, getScenarioConfig, familyStacks = null, catalogSpots } = {}) {
  const cache = new Map();
  return function resolveGameAnswerSource(gameId) {
    const id = clean(gameId);
    if (cache.has(id)) return cache.get(id);
    const gameConfig = typeof getGameConfig === 'function' ? getGameConfig(id) : null;
    const scenarioConfig = typeof getScenarioConfig === 'function' ? getScenarioConfig(id) || null : null;
    const result = describeAnswerSource(classifyGameAnswerSource(gameConfig, {
      scenarioConfig,
      familyStacks,
      ...(catalogSpots ? { catalogSpots } : {}),
    }));
    cache.set(id, result);
    return result;
  };
}
