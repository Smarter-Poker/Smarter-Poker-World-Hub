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
 *   solver_spots     the verified solver spots the game reaches fill a round
 *   solver_mixed     the game reaches a few verified solver spots: each round
 *                    deals a few solver hands among concept questions
 *   scenario_quiz    mindset / table-selection scenario quiz
 *   concepts_only    no verified solver data reaches this game, so it asks
 *                    concept questions rather than grading a hand decision
 *
 * The rule is deliberately conservative. A game is `solver_spots` or
 * `solver_mixed` only when every gate the serving path applies would let a
 * verified catalog spot through; anything unknown, missing or unproven is
 * `concepts_only`.
 */

import {
  SOLVER_SPOT_TYPE_HASH_PATTERNS,
  solverPoolFillsABatch,
  solverRowMatchesSpotTypes,
} from './solverSpotTypes.mjs';

export const ANSWER_SOURCE = Object.freeze({
  COMPUTED_CHARTS: 'computed_charts',
  SOLVER_SPOTS: 'solver_spots',
  SOLVER_MIXED: 'solver_mixed',
  SCENARIO_QUIZ: 'scenario_quiz',
  CONCEPTS_ONLY: 'concepts_only',
});

export const ANSWER_SOURCE_ORDER = Object.freeze([
  ANSWER_SOURCE.COMPUTED_CHARTS,
  ANSWER_SOURCE.SOLVER_SPOTS,
  ANSWER_SOURCE.SOLVER_MIXED,
  ANSWER_SOURCE.SCENARIO_QUIZ,
  ANSWER_SOURCE.CONCEPTS_ONLY,
]);

export const ANSWER_SOURCE_LABELS = Object.freeze({
  computed_charts: 'Computed Push/Fold',
  solver_spots: 'Solver Spots',
  solver_mixed: 'Solver + Concepts',
  scenario_quiz: 'Mindset Quiz',
  concepts_only: 'Concept Questions',
});

/** One short line shown where a concepts-only game starts. */
export const CONCEPTS_ONLY_START_NOTE =
  'Hand decisions for this game unlock when verified solver data is connected. Until then it asks concept questions.';

/** One short line shown where a solver-and-concepts game starts. */
export const SOLVER_MIXED_START_NOTE =
  'A few hands each round are verified solver decisions. The rest are concept questions until more spots are solved.';

/**
 * The spots the verified solver catalog holds (table
 * training_solver_artifact_catalog, read 2026-11-29: two rows). This mirrors
 * the catalog; it is not a list of games. When a solve is registered, add its
 * row here and the games that can reach it reclassify on their own.
 *
 * `node`, `hero` and `treeGeometry` are the row's recorded decision node (read
 * from solved_spots_gold.strategy_matrix_v2 the same day). They are what types
 * a spot: the flop row is the button checked to after raising preflop (a
 * continuation bet decision), the turn row is the button checked to again
 * after betting the flop and being called (a turn barrel decision).
 */
export const VERIFIED_SOLVER_CATALOG_SPOTS = Object.freeze([
  Object.freeze({ gameType: 'hu_cash', stackDepth: 100, street: 'flop', heroPosition: 'BTN', scenarioHash: 'hu_cash_BTN_100bb_2c4c7c', node: 'r:0:c', hero: 'IP', treeGeometry: 'srp_parameterized_four_action_v3' }),
  Object.freeze({ gameType: 'hu_cash', stackDepth: 100, street: 'turn', heroPosition: 'BTN', scenarioHash: 'turn_hu_cash_BTN_100bb_2c4c7c2d', node: 'r:0:c:b412:c:2d:c', hero: 'IP', treeGeometry: 'srp_parameterized_four_action_v3' }),
]);

/**
 * The spot-type gate the serving path applies to a solver pool lives in
 * solverSpotTypes.mjs and is read here from the same module the engine reads,
 * so this classifier cannot drift from what is dealt.
 */
export { SOLVER_SPOT_TYPE_HASH_PATTERNS };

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
  const positions = list(scenarioConfig?.positions).map((seat) => clean(seat).toUpperCase());

  return list(catalogSpots).filter((spot) => {
    if (!spot || spot.gameType !== family || Number(spot.stackDepth) !== declaredStack) return false;
    if (declaredStreet && clean(spot.street).toLowerCase() !== declaredStreet) return false;
    if (positions.length > 0 && !positions.includes(clean(spot.heroPosition).toUpperCase())) return false;
    return solverRowMatchesSpotTypes(spot, spotTypes);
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
  // A game declared on the validated V31 Pio catalog reads only that
  // catalog's SOLVER_EXACT questions, written for every one of its levels
  // (scripts/training-pio-v31/materialize.mjs).
  if (gameConfig.validatedPioCatalog === true) return ANSWER_SOURCE.SOLVER_SPOTS;
  const reachable = reachableVerifiedSolverSpots(gameConfig, options).length;
  if (reachable === 0) return ANSWER_SOURCE.CONCEPTS_ONLY;
  // The serving path deals at most a few hands per solved spot and tops a
  // short batch up with concept questions, so a pool that cannot fill a round
  // is a mixed game, not a solver game.
  return solverPoolFillsABatch(reachable) ? ANSWER_SOURCE.SOLVER_SPOTS : ANSWER_SOURCE.SOLVER_MIXED;
}

/** Player-facing description of a class. */
export function describeAnswerSource(answerSource) {
  const id = ANSWER_SOURCE_LABELS[answerSource] ? answerSource : ANSWER_SOURCE.CONCEPTS_ONLY;
  return Object.freeze({
    id,
    label: ANSWER_SOURCE_LABELS[id],
    startNote: id === ANSWER_SOURCE.CONCEPTS_ONLY
      ? CONCEPTS_ONLY_START_NOTE
      : id === ANSWER_SOURCE.SOLVER_MIXED ? SOLVER_MIXED_START_NOTE : null,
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
