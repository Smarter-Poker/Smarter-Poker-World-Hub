/**
 * WHICH VALIDATED PIO SPOTS EACH POSTFLOP CASH GAME SERVES
 * -----------------------------------------------------------------------------
 * A game is mapped to V31 solver spots only by what the solved node really is
 * (street, the node's role in the solver tree, who is in position, whether a
 * raise is available, which seats, which dataset), never by a heuristic about
 * the hand. A game whose lesson cannot be read off the node (value, thin
 * value, pot control, equity denial, overbets, multiway, deep stacks, 3-bet
 * pots, preflop) is not mapped and keeps its existing content.
 *
 * The catalog is shared by the materializer that writes the questions, the
 * game configs that tell the serving routes to read them, and the tests.
 */

import { pioV31DatasetOf, pioV31ServableFamily } from './pioV31Question.mjs';

export { PIO_V31_CATALOG_GAME_IDS } from './pioV31GameIds.mjs';

const R8 = 'horse-v31-public215-cash-r8-20261107';
const R7 = 'horse-v31-public215-independent-20261030-r7-corrected-r1';

export const PIO_V31_LEVELS = 10;
export const PIO_V31_QUESTIONS_PER_LEVEL = 60;

/** Facts about one solver node, read without its 1,326-entry vectors. */
export function pioV31SpotMeta(liteRow) {
  const node = liteRow?.strategy_matrix_v2?.nodes?.[0];
  const state = node?.complete_public_state;
  const context = node?.node_context;
  if (!state || !context) return null;
  const actor = state.acting_solver_player;
  const heroSeat = state.positions?.[actor];
  const villainSeat = state.positions?.[1 - actor];
  const specs = node.action_specs || {};
  const families = Object.values(specs).map((spec) => spec?.family);
  const facing = Number(state.to_call_chips) > 0;
  return {
    id: liteRow.id,
    dataset: pioV31DatasetOf(liteRow.scenario_hash),
    format: pioV31ServableFamily(liteRow.scenario_hash, liteRow.game_type)?.format || null,
    street: state.street,
    tableSize: Number(state.table_size),
    heroSeat,
    villainSeat,
    heroIsInPosition: actor === 1,
    nodeRole: context.node_role || null,
    potType: context.pot_type || null,
    objective: context.objective || null,
    facing,
    hasRaise: families.includes('raise') || (facing && families.includes('all_in')),
    heroCheckedThisStreet: (state.public_history || []).some((entry) => (
      entry.street === state.street && entry.position === heroSeat && entry.family === 'check'
    )),
    villainAllIn: Array.isArray(state.remaining_chips) && state.remaining_chips[1 - actor] === 0,
  };
}

const blinds = new Set(['SB', 'BB']);

/**
 * Game id -> which nodes it serves. `acceptsSpot` reads node facts;
 * `acceptsAnswer` (optional) reads the solver answer for the dealt holding;
 * `acceptsStrength` (optional) reads the holding's exact showdown equity
 * against the opponent's solved range at the node (pioV31Equity.mjs).
 * `formats` is the kind of game the spot is from (cash unless stated).
 */
export const PIO_V31_GAME_CATALOG = Object.freeze({
  'cash-002': Object.freeze({
    title: 'C-Bet Clinic',
    acceptsSpot: (spot) => ['cbet', 'delayed_cbet'].includes(spot.nodeRole),
  }),
  'cash-003': Object.freeze({
    title: 'Barrel Strategy',
    acceptsSpot: (spot) => spot.nodeRole === 'barrel',
  }),
  'cash-006': Object.freeze({
    title: 'Position Power',
    acceptsSpot: (spot) => spot.heroIsInPosition,
  }),
  'cash-010': Object.freeze({
    title: '40BB Short Stack',
    acceptsSpot: (spot) => spot.dataset === R7,
  }),
  'cash-011': Object.freeze({
    title: 'Donk Defense',
    // In position, facing the out-of-position player's lead on this street.
    acceptsSpot: (spot) => spot.nodeRole === 'facing_bet' && spot.heroIsInPosition,
  }),
  'cash-012': Object.freeze({
    title: 'River Decisions',
    acceptsSpot: (spot) => spot.street === 'river',
  }),
  'cash-013': Object.freeze({
    title: 'Check-Raise',
    // Out of position, checked, now facing a bet with a raise available.
    acceptsSpot: (spot) => spot.facing && !spot.heroIsInPosition && spot.heroCheckedThisStreet
      && spot.hasRaise && spot.street !== 'river',
  }),
  'cash-014': Object.freeze({
    title: 'Check-Raise Art',
    acceptsSpot: (spot) => spot.facing && !spot.heroIsInPosition && spot.heroCheckedThisStreet
      && spot.hasRaise,
  }),
  'cash-017': Object.freeze({
    title: 'Probe Bets',
    acceptsSpot: (spot) => spot.nodeRole === 'probe',
  }),
  'cash-018': Object.freeze({
    title: 'Blind vs Blind',
    acceptsSpot: (spot) => spot.tableSize === 6 && blinds.has(spot.heroSeat) && blinds.has(spot.villainSeat),
  }),
  'cash-021': Object.freeze({
    title: 'Mixed Strategies',
    acceptsSpot: () => true,
    // The dealt hand itself is played as a mix: no action above 80%, and a
    // second action at least 20% of the time.
    acceptsAnswer: (difficulty) => difficulty.bestFrequency <= 0.8 && difficulty.secondFrequency >= 0.2,
  }),
  'cash-022': Object.freeze({
    title: 'Texture Reading',
    acceptsSpot: (spot) => spot.street === 'flop',
  }),
  'cash-025': Object.freeze({
    title: 'Cash King',
    acceptsSpot: (spot) => spot.dataset === R8,
  }),
  'cash-004': Object.freeze({
    title: 'Value Extractor',
    // A strong river hand deciding whether, and how big, to bet.
    acceptsSpot: (spot) => spot.street === 'river' && !spot.facing,
    acceptsStrength: (strength) => strength.equity >= 0.7,
  }),
  'cash-023': Object.freeze({
    title: 'Equity Denial',
    // Ahead on the turn as the hand stands, but the opponent's range has
    // real outs: the river costs the hand at least 8 points of equity.
    acceptsSpot: (spot) => spot.street === 'turn' && !spot.facing,
    acceptsStrength: (strength) => strength.nowEquity >= 0.6 && strength.nowEquity - strength.equity >= 0.08,
  }),
  'cash-024': Object.freeze({
    title: 'Pot Control',
    // A middling hand on the turn or river with the choice to bet or check.
    acceptsSpot: (spot) => ['turn', 'river'].includes(spot.street) && !spot.facing,
    acceptsStrength: (strength) => strength.equity >= 0.4 && strength.equity <= 0.65,
  }),
  'bluff-catcher': Object.freeze({
    title: 'Bluff Catcher',
    // Facing a river bet with a hand that beats only part of the betting range.
    acceptsSpot: (spot) => spot.street === 'river' && spot.facing,
    acceptsStrength: (strength) => strength.equity >= 0.2 && strength.equity <= 0.65,
  }),
  'adv-012': Object.freeze({
    title: 'MDF Defender',
    acceptsSpot: (spot) => spot.facing,
  }),
  'adv-001': Object.freeze({
    title: 'Solver Mimicry',
    acceptsSpot: (spot) => spot.dataset === R8,
  }),
  'hand-lab': Object.freeze({
    title: 'Hand Lab V2',
    acceptsSpot: () => true,
  }),
  'mixed-strategy-lab': Object.freeze({
    title: 'Mixed Strategy Lab',
    acceptsSpot: () => true,
    acceptsAnswer: (difficulty) => difficulty.bestFrequency <= 0.8 && difficulty.secondFrequency >= 0.2,
  }),
  'adv-007': Object.freeze({
    title: 'Indifference Theory',
    // Near-indifferent: the two most-played actions within 0.1 BB of EV.
    acceptsSpot: () => true,
    acceptsAnswer: (difficulty) => difficulty.secondFrequency >= 0.2 && difficulty.evGapBb <= 0.1,
  }),
  'spins-005': Object.freeze({
    title: 'Phase Shifting',
    formats: Object.freeze(['spins']),
    acceptsSpot: () => true,
  }),
  'spins-010': Object.freeze({
    title: 'Level 10: Spin Master',
    formats: Object.freeze(['spins']),
    acceptsSpot: () => true,
  }),
  'mtt-025': Object.freeze({
    title: 'Level 10: MTT Champion',
    formats: Object.freeze(['mtt']),
    acceptsSpot: () => true,
  }),
});

export function pioV31GamesForSpot(spot) {
  if (!spot || spot.potType !== 'srp' || !spot.format) return [];
  return Object.entries(PIO_V31_GAME_CATALOG)
    .filter(([, game]) => (game.formats || ['cash']).includes(spot.format) && game.acceptsSpot(spot))
    .map(([gameId]) => gameId);
}

/** Deterministic 32-bit hash for seeded selection. */
export function seedHash(text) {
  let hash = 2166136261;
  for (const char of String(text)) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** A deterministic generator in [0, 1). */
export function seededRandom(seed) {
  let state = seedHash(seed) || 1;
  return () => {
    state ^= state << 13; state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5; state >>>= 0;
    return state / 4294967296;
  };
}

/** Pick `count` distinct holdings, weighted by how often the solver holds them. */
export function sampleHoldings(reached, count, seed) {
  const pool = [...reached];
  const random = seededRandom(seed);
  const picked = [];
  while (picked.length < count && pool.length > 0) {
    const total = pool.reduce((sum, entry) => sum + entry.reach, 0);
    let at = random() * total;
    let index = 0;
    while (index < pool.length - 1 && at >= pool[index].reach) {
      at -= pool[index].reach;
      index += 1;
    }
    picked.push(pool[index].holding);
    pool.splice(index, 1);
  }
  return picked;
}

/**
 * Split questions into levels by easiness: level 1 is the clearest decisions,
 * the top level the closest mixes. Input order is kept within a level.
 */
export function assignPioV31Levels(candidates, levels = PIO_V31_LEVELS) {
  const ranked = [...candidates].sort((a, b) => b.easiness - a.easiness || a.questionId.localeCompare(b.questionId));
  const per = ranked.length / levels;
  return ranked.map((candidate, index) => ({
    ...candidate,
    level: Math.min(levels, Math.floor(index / per) + 1),
  }));
}
