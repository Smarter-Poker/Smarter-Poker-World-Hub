/**
 * WHICH SPOT TYPE A SOLVED ROW IS
 * -----------------------------------------------------------------------------
 * A Training game's scenario map names the spot types it teaches (`cbet`,
 * `turn_barrel`, ...). The serving path keeps only solver rows of those types
 * and fails closed to the concept bank when none match.
 *
 * The gate used to read the type out of the row's scenario hash. A verified
 * catalog hash carries no spot type at all:
 *
 *   hu_cash_BTN_100bb_2c4c7c            [street_]family_seat_stack_board
 *   turn_hu_cash_BTN_100bb_2c4c7c2d
 *
 * so every game that names a spot type matched nothing and the two verified
 * spots in the catalog could not be dealt by any game. What a row decides is
 * recorded in its solver node, so the type is read from there:
 *
 *   flop  r:0:c                  checked to the in-position raiser   cbet
 *   turn  r:0:c:b412:c:2d:c      bet, called, checked to again       turn_barrel
 *
 * Only shapes that are proven are typed. Anything else has no derived type
 * and can still match only through a legacy hash token, so an unknown node
 * never widens a game.
 *
 * This is the one copy of the rule. DeterministicGTOEngine, its runtime
 * patches and gameAnswerSource all read it from here.
 */

/** Legacy scenario-hash tokens, kept for rows whose hash does name a type. */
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

/**
 * Families whose single-raised-pot tree has the in-position seat as the
 * preflop raiser. `hu_cash` is the button against the big blind, two players
 * to the flop: the button raises first in and the big blind calls. (The name
 * does not mean a two-seat table. The catalog rows are solved from the
 * six-max button open and big blind flat ranges with the folded small blind's
 * 0.5 BB in the pot, so they are dealt on the six-handed table.) A general
 * six-max tree can have an in-position cold caller, so it is not typed from
 * the node alone.
 */
const IN_POSITION_RAISER_FAMILIES = Object.freeze(['hu_cash']);

/** How many hands of one solved spot a single batch may hold. */
export const MAX_HANDS_PER_SOLVED_SPOT_PER_BATCH = 3;

const CARD_TOKEN = /^[2-9TJQKA][cdhs]$/;
const BET_TOKEN = /^b[1-9]\d*$/;

function clean(value) {
  return String(value ?? '').trim();
}

/**
 * The row's recorded matrix. A catalog row carries it as strategy_matrix_v2;
 * an engine scenario built by SolverPolicyService.asEngineScenario nulls that
 * field and keeps the source matrix on its policy record instead.
 */
function matrixOf(row) {
  const v2 = row?.strategy_matrix_v2;
  if (v2 && typeof v2 === 'object') return v2;
  const source = row?.__solverPolicyRecord?.sourceV2;
  if (source && typeof source === 'object') return source;
  const v1 = row?.strategy_matrix;
  return v1 && typeof v1 === 'object' ? v1 : {};
}

/** The facts the rule reads, from a catalog row, an engine scenario or a mirror entry. */
export function solverRowSpotFacts(row) {
  const matrix = matrixOf(row);
  return {
    family: clean(row?.game_type ?? row?.gameType),
    street: clean(row?.street ?? matrix.street).toLowerCase(),
    node: clean(row?.node ?? row?.solverNode ?? matrix.node),
    hero: clean(row?.hero ?? matrix.hero).toUpperCase(),
    treeGeometry: clean(row?.treeGeometry ?? row?.tree_geometry ?? matrix.tree_geometry).toLowerCase(),
    scenarioHash: clean(row?.scenario_hash ?? row?.scenarioHash).toLowerCase(),
  };
}

/**
 * Spot types proven by the row's recorded decision node. [] when the node is
 * missing, malformed or a shape this rule does not know.
 */
export function deriveSolverSpotTypes(row) {
  const facts = solverRowSpotFacts(row);
  if (!IN_POSITION_RAISER_FAMILIES.includes(facts.family)) return [];
  if (!facts.treeGeometry.startsWith('srp_')) return [];
  if (facts.hero !== 'IP') return [];
  const tokens = facts.node.split(':');
  if (tokens.length < 3 || tokens[0] !== 'r' || tokens[1] !== '0') return [];
  const line = tokens.slice(2);
  if (facts.street === 'flop' && line.length === 1 && line[0] === 'c') return ['cbet'];
  if (facts.street === 'turn'
      && line.length === 5
      && line[0] === 'c'
      && BET_TOKEN.test(line[1])
      && line[2] === 'c'
      && CARD_TOKEN.test(line[3])
      && line[4] === 'c') {
    return ['turn_barrel'];
  }
  return [];
}

/** The requested spot types this rule knows. Unknown names are ignored, as before. */
export function knownSolverSpotTypes(spotTypes) {
  return (Array.isArray(spotTypes) ? spotTypes : [])
    .filter((type) => Object.prototype.hasOwnProperty.call(SOLVER_SPOT_TYPE_HASH_PATTERNS, type));
}

/**
 * Does this row belong to a game that teaches `spotTypes`? True when no known
 * spot type is requested (no gate), when the node proves a requested type, or
 * when the hash names one.
 */
export function solverRowMatchesSpotTypes(row, spotTypes) {
  const requested = knownSolverSpotTypes(spotTypes);
  if (requested.length === 0) return true;
  const derived = deriveSolverSpotTypes(row);
  if (requested.some((type) => derived.includes(type))) return true;
  const { scenarioHash } = solverRowSpotFacts(row);
  return requested.some((type) => SOLVER_SPOT_TYPE_HASH_PATTERNS[type].test(scenarioHash));
}

/**
 * Keep the rows a game's spot types admit. Returns null when a known spot
 * type was requested and nothing matched: the caller fails closed.
 */
export function filterSolverRowsBySpotTypes(rows, spotTypes) {
  const list = Array.isArray(rows) ? rows : [];
  if (knownSolverSpotTypes(spotTypes).length === 0) return list;
  const kept = list.filter((row) => solverRowMatchesSpotTypes(row, spotTypes));
  return kept.length > 0 ? kept : null;
}

/**
 * A round is twenty questions. A verified pool that cannot fill one at the
 * per-spot cap (seven spots do, two do not) is a SMALL pool: its game mixes
 * solver hands with concept questions and says so.
 */
export const STANDARD_BATCH_QUESTIONS = 20;

/** The most a small pool may contribute to any batch, as a share of it. */
export const SMALL_SOLVER_POOL_MAX_BATCH_SHARE = 0.3;

export function solverPoolFillsABatch(spotCount) {
  const spots = Number(spotCount);
  return Number.isFinite(spots)
    && spots * MAX_HANDS_PER_SOLVED_SPOT_PER_BATCH >= STANDARD_BATCH_QUESTIONS;
}

/**
 * How many solver questions a batch of `count` may take from a pool of
 * `spotCount` solved spots. A pool that fills a batch is not limited. A small
 * pool gets at most its share: for a batch too short to hold a whole question
 * at that share (a single-question request), `roll` decides, so repeated
 * single requests still deal the solved spot only that share of the time.
 */
export function solverQuestionBudget(count, spotCount, roll = Math.random()) {
  const wanted = Math.max(0, Math.floor(Number(count) || 0));
  if (wanted === 0) return 0;
  if (solverPoolFillsABatch(spotCount)) return wanted;
  const exact = wanted * SMALL_SOLVER_POOL_MAX_BATCH_SHARE;
  const whole = Math.floor(exact + 1e-9);
  if (whole >= 1) return whole;
  return Number(roll) < exact ? 1 : 0;
}

/** The solved spot a served question was built from, or '' when it has none. */
export function solvedSpotKeyOfQuestion(question) {
  if (!question || String(question.source || '') !== 'DETERMINISTIC_SOLVER') return '';
  return clean(question.scenario?.scenarioHash).toLowerCase();
}

/**
 * Keep at most `max` questions per solved spot, in the order given. Chart,
 * concept, quiz and preflop-range questions have no solved-spot key and are
 * never dropped. `questionOf` reads the question out of a cache row.
 */
export function capHandsPerSolvedSpot(items, {
  max = MAX_HANDS_PER_SOLVED_SPOT_PER_BATCH,
  questionOf = (item) => item,
} = {}) {
  const limit = Math.max(0, Math.floor(Number(max) || 0));
  const seen = new Map();
  return (Array.isArray(items) ? items : []).filter((item) => {
    const key = solvedSpotKeyOfQuestion(questionOf(item));
    if (!key) return true;
    const used = seen.get(key) || 0;
    if (used >= limit) return false;
    seen.set(key, used + 1);
    return true;
  });
}
