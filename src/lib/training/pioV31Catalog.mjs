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
import { resolveVerifiedPioV31IcmModel } from './pioV31IcmModels.mjs';

export { PIO_V31_CATALOG_GAME_IDS } from './pioV31GameIds.mjs';

const R8 = 'horse-v31-public215-cash-r8-20261107';
const R7 = 'horse-v31-public215-independent-20261030-r7-corrected-r1';
const WAVE2 = 'training-wave2-pio380-20261201';
const WAVE4 = 'training-wave4-spin-pio380-20261202';
const WAVE5 = 'training-wave5-pio380-20261202';
const WAVE6 = 'training-wave6-pio380-20261202';
const WAVE8 = 'training-wave8-pio380-20261202';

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
  const specList = Object.values(specs);
  const families = specList.map((spec) => spec?.family);
  const facing = Number(state.to_call_chips) > 0;
  const objective = context.objective || null;
  const icmSnap = objective === 'icm'
    ? resolveVerifiedPioV31IcmModel(state.utility?.icm_model, state.root_pot_chips, state.root_behind_chips)
    : null;
  const cpb = Number(state.chips_per_bb) || 0;
  const contribs = Array.isArray(state.contributions_chips) ? state.contributions_chips : [0, 0];
  const startPotChips = Number(state.pot_chips) - Number(contribs[0] || 0) - Number(contribs[1] || 0);
  const effBehindChips = Array.isArray(state.remaining_chips)
    ? Math.min(Number(state.remaining_chips[0]) + Number(contribs[0] || 0), Number(state.remaining_chips[1]) + Number(contribs[1] || 0))
    : 0;
  const spr = startPotChips > 0 ? effBehindChips / startPotChips : null;
  const aggSizingCount = families.filter((f) => ['bet', 'raise', 'all_in'].includes(f)).length;
  const hasOverbet = specList.some((spec) => spec?.family === 'bet' && Number(spec?.size_value) >= 1.15)
    || (startPotChips > 0 && Number(state.to_call_chips) > startPotChips * 1.1);
  const servableFamily = pioV31ServableFamily(liteRow.scenario_hash, liteRow.game_type);
  const rakeTuple = Array.isArray(state.utility?.rake) ? state.utility.rake : [0, 0];
  const rakePct = Number.isFinite(Number(rakeTuple[0])) ? Number(rakeTuple[0]) * 100 : 0;
  return {
    id: liteRow.id,
    dataset: pioV31DatasetOf(liteRow.scenario_hash),
    format: servableFamily?.catalogFormat || servableFamily?.format || null,
    rakePct,
    wave2Family: context.wave2_family || null,
    wave4Family: context.wave4_family || null,
    wave5Family: context.wave5_family || null,
    nodelockProfile: context.nodelock_profile || null,
    street: state.street,
    tableSize: Number(state.table_size),
    stackDepth: Number(liteRow.stack_depth) || (cpb > 0 ? Math.round(effBehindChips / cpb) : null),
    heroSeat,
    villainSeat,
    heroIsInPosition: actor === 1,
    nodeRole: context.node_role || null,
    potType: context.pot_type || null,
    objective,
    icmModelId: icmSnap?.modelId || null,
    icmStage: icmSnap?.stage || null,
    spr,
    actionCount: specList.length,
    aggSizingCount,
    hasOverbet,
    facing,
    hasRaise: families.includes('raise') || (facing && families.includes('all_in')),
    hasAllIn: families.includes('all_in') || specList.some((spec) => spec?.all_in === true),
    heroCheckedThisStreet: (state.public_history || []).some((entry) => (
      entry.street === state.street && entry.position === heroSeat && entry.family === 'check'
    )),
    villainAllIn: Array.isArray(state.remaining_chips) && state.remaining_chips[1 - actor] === 0,
    checkedEarlierStreet: (state.public_history || []).some((entry) => (
      entry.street !== state.street && entry.family === 'check'
    )),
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
    formats: Object.freeze(['cash_flop_80', 'cash', 'cash_raked_wave5', 'cash_raked_wave8', 'multistreet_wave8']),
    acceptsSpot: (spot) => ['cbet', 'delayed_cbet'].includes(spot.nodeRole),
  }),
  'cash-003': Object.freeze({
    title: 'Barrel Strategy',
    formats: Object.freeze(['cash', 'multistreet_wave8']),
    acceptsSpot: (spot) => spot.nodeRole === 'barrel',
  }),
  'cash-006': Object.freeze({
    title: 'Position Power',
    acceptsSpot: (spot) => spot.heroIsInPosition,
  }),
  'cash-007': Object.freeze({
    title: '3-Bet Pots',
    formats: Object.freeze(['cash_wave2']),
    acceptsSpot: (spot) => spot.dataset === WAVE2 && spot.wave2Family === '3bet',
  }),
  'cash-009': Object.freeze({
    title: 'Deep Stack Cash',
    formats: Object.freeze(['cash_wave2', 'cash_live_wave8']),
    acceptsSpot: (spot) => (spot.dataset === WAVE2 && spot.wave2Family === 'deep200')
      || (spot.dataset === WAVE8 && spot.format === 'cash_live_wave8' && spot.stackDepth >= 180),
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
    formats: Object.freeze(['cash', 'multistreet_wave8']),
    acceptsSpot: (spot) => spot.street === 'river',
  }),
  'cash-013': Object.freeze({
    title: 'Probe Betting',
    acceptsSpot: (spot) => spot.nodeRole === 'probe',
  }),
  'cash-014': Object.freeze({
    title: 'Check-Raise Art',
    acceptsSpot: (spot) => spot.facing && !spot.heroIsInPosition && spot.heroCheckedThisStreet
      && spot.hasRaise,
  }),
  'cash-015': Object.freeze({
    title: 'Overbetting',
    formats: Object.freeze(['cash_wave2']),
    acceptsSpot: (spot) => spot.dataset === WAVE2 && spot.wave2Family === 'overbet' && spot.hasOverbet,
  }),
  'cash-017': Object.freeze({
    title: 'Rake Awareness',
    formats: Object.freeze(['cash_raked_wave5', 'cash_raked_wave8']),
    acceptsSpot: (spot) => spot.rakePct > 0,
  }),
  'cash-018': Object.freeze({
    title: 'Blind vs Blind',
    acceptsSpot: (spot) => spot.tableSize === 6 && blinds.has(spot.heroSeat) && blinds.has(spot.villainSeat),
  }),
  'cash-019': Object.freeze({
    title: 'Straddle Games',
    formats: Object.freeze(['cash_wave2', 'cash_live_wave8']),
    acceptsSpot: (spot) => (spot.dataset === WAVE2 && spot.wave2Family === 'straddle')
      || (spot.dataset === WAVE8 && spot.wave5Family === 'live_cash_200bb_straddle'),
  }),
  'cash-021': Object.freeze({
    title: 'Mixed Strategies',
    // Multi-sizing or facing-bet decision trees (non-all-in) where frequency mixing occurs.
    acceptsSpot: (spot) => !spot.villainAllIn && (spot.aggSizingCount >= 2 || spot.facing),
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
    acceptsSpot: (spot) => spot.dataset === R8 && (spot.tableSize === 6 || spot.street !== 'flop'),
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
    acceptsSpot: (spot) => spot.dataset === R8 && (spot.aggSizingCount >= 2 || spot.hasRaise),
  }),
  'hand-lab': Object.freeze({
    title: 'Hand Lab V2',
    acceptsSpot: (spot) => ['flop', 'turn', 'river'].includes(spot.street) && (spot.aggSizingCount >= 1 || spot.facing),
  }),
  'mixed-strategy-lab': Object.freeze({
    title: 'Mixed Strategy Lab',
    // Turn and river mixed-strategy lab with tighter frequency-split focus.
    acceptsSpot: (spot) => ['turn', 'river'].includes(spot.street) && !spot.villainAllIn,
    acceptsAnswer: (difficulty) => difficulty.bestFrequency <= 0.78 && difficulty.secondFrequency >= 0.22,
  }),
  'adv-007': Object.freeze({
    title: 'Indifference Theory',
    // Facing-bet turn/river indifference spots where two actions are within 0.1 BB EV.
    acceptsSpot: (spot) => spot.facing && ['turn', 'river'].includes(spot.street),
    acceptsAnswer: (difficulty) => difficulty.secondFrequency >= 0.2 && difficulty.evGapBb <= 0.1,
  }),
  'spins-001': Object.freeze({
    title: 'Hyper Opener',
    formats: Object.freeze(['spins']),
    acceptsSpot: (spot) => spot.objective === 'chip_ev' && spot.stackDepth <= 25
      && ['cbet', 'delayed_cbet', 'barrel'].includes(spot.nodeRole),
  }),
  'spins-002': Object.freeze({
    title: 'Jackpot Pressure',
    formats: Object.freeze(['spins']),
    acceptsSpot: (spot) => spot.objective === 'icm' && spot.icmStage === 'spin_icm',
  }),
  'spins-003': Object.freeze({
    title: 'Button Limp',
    formats: Object.freeze(['spins_wave4']),
    acceptsSpot: (spot) => spot.dataset === WAVE4 && spot.wave4Family === 'btn_limp',
  }),
  'spins-005': Object.freeze({
    title: 'Phase Shifting',
    formats: Object.freeze(['spins']),
    acceptsSpot: (spot) => spot.objective === 'chip_ev',
  }),
  'spins-006': Object.freeze({
    title: 'Limp Trap',
    formats: Object.freeze(['spins_wave4']),
    acceptsSpot: (spot) => spot.dataset === WAVE4 && spot.wave4Family === 'sb_limp',
  }),
  'spins-008': Object.freeze({
    title: 'Aggression Mode',
    formats: Object.freeze(['spins_wave4']),
    acceptsSpot: (spot) => spot.dataset === WAVE4 && spot.wave4Family === 'hu_spin_srp',
  }),
  'spins-009': Object.freeze({
    title: 'Chip Lead Lock',
    formats: Object.freeze(['spins']),
    acceptsSpot: (spot) => spot.objective === 'icm' && ['spin_icm', 'spin_ladder'].includes(spot.icmStage),
  }),
  'spins-010': Object.freeze({
    title: 'Level 10: Spin Master',
    formats: Object.freeze(['spins']),
    acceptsSpot: () => true,
  }),
  // ---- MTT chip-EV & ICM games ----
  'mtt-002': Object.freeze({
    title: 'ICM Fundamentals',
    formats: Object.freeze(['mtt']),
    acceptsSpot: (spot) => spot.objective === 'icm',
  }),
  'mtt-003': Object.freeze({
    title: 'Bubble Pressure',
    formats: Object.freeze(['mtt']),
    acceptsSpot: (spot) => spot.objective === 'icm' && spot.icmStage === 'bubble',
  }),
  'mtt-004': Object.freeze({
    title: 'Final Table ICM',
    formats: Object.freeze(['mtt']),
    acceptsSpot: (spot) => spot.objective === 'icm' && spot.icmStage === 'final_table',
  }),
  'mtt-006': Object.freeze({
    title: 'Satellite Survival',
    formats: Object.freeze(['mtt']),
    acceptsSpot: (spot) => spot.objective === 'icm' && spot.icmStage === 'satellite',
  }),
  'mtt-007': Object.freeze({
    title: 'Deep Stack MTT',
    formats: Object.freeze(['mtt']),
    acceptsSpot: (spot) => spot.objective === 'icm' && spot.icmModelId === 'authored.mtt.ladder.srp.150',
  }),
  'mtt-012': Object.freeze({
    title: 'Big Stack Bully',
    formats: Object.freeze(['mtt']),
    acceptsSpot: (spot) => spot.objective === 'icm' && spot.heroIsInPosition
      && ['authored.mtt.ladder.srp.150', 'authored.mtt.inmoney.srp.80'].includes(spot.icmModelId),
  }),
  'mtt-013': Object.freeze({
    title: 'Ladder Jump',
    formats: Object.freeze(['mtt']),
    acceptsSpot: (spot) => spot.objective === 'icm' && spot.icmStage === 'ladder',
  }),
  'mtt-014': Object.freeze({
    title: '3-Max Blitz',
    formats: Object.freeze(['spins']),
    acceptsSpot: (spot) => spot.tableSize === 3 && spot.objective === 'chip_ev',
  }),
  'mtt-015': Object.freeze({
    title: 'Heads Up Duel',
    formats: Object.freeze(['cash']),
    acceptsSpot: (spot) => spot.tableSize === 2,
  }),
  'mtt-017': Object.freeze({
    title: 'Blind Defense MTT',
    formats: Object.freeze(['mtt']),
    acceptsSpot: (spot) => spot.heroSeat === 'BB',
  }),
  'mtt-021': Object.freeze({
    title: 'Check-Shove Power',
    formats: Object.freeze(['mtt']),
    acceptsSpot: (spot) => ['check_raise', 'all_in', 'facing_bet', 'bet_raise'].includes(spot.nodeRole)
      && (spot.hasRaise || spot.hasAllIn),
  }),
  'mtt-024': Object.freeze({
    title: 'Triple Barrel',
    formats: Object.freeze(['cash']),
    acceptsSpot: (spot) => spot.street === 'river' && spot.nodeRole === 'barrel',
  }),
  'mtt-025': Object.freeze({
    title: 'Level 10: MTT Champion',
    formats: Object.freeze(['mtt']),
    acceptsSpot: () => true,
  }),
  'tournament-prep': Object.freeze({
    title: 'Tournament Prep',
    formats: Object.freeze(['mtt']),
    acceptsSpot: () => true,
  }),
  'final-table-sim': Object.freeze({
    title: 'Final Table Sim',
    formats: Object.freeze(['mtt']),
    acceptsSpot: (spot) => spot.objective === 'icm' && ['final_table', 'in_money', 'ladder'].includes(spot.icmStage),
  }),
  // ---- Advanced strategy & labs (solver-measured) ----
  'adv-002': Object.freeze({
    title: 'Blocker Logic',
    acceptsSpot: (spot) => spot.dataset === R8 && ['turn', 'river'].includes(spot.street),
    // Solver-measured card removal: suit combos of the exact same hand class
    // diverge in strategy frequency by at least 25 percentage points.
    acceptsBlocker: (blocker) => blocker.swing >= 0.25,
  }),
  'adv-004': Object.freeze({
    title: 'Range Construction',
    acceptsSpot: (spot) => spot.dataset === R8 && !spot.facing && ['flop', 'turn'].includes(spot.street),
  }),
  'adv-005': Object.freeze({
    title: 'Frequency Math',
    acceptsSpot: (spot) => spot.dataset === R8 && (spot.facing || spot.aggSizingCount >= 2),
  }),
  'adv-006': Object.freeze({
    title: 'EV Calculations',
    acceptsSpot: (spot) => spot.dataset === R8 && (spot.facing || spot.street === 'river'),
    acceptsAnswer: (difficulty) => difficulty.evGapBb >= 0.3,
  }),
  'adv-008': Object.freeze({
    title: 'Range Advantage',
    acceptsSpot: (spot) => spot.dataset === R8 && spot.street === 'river' && spot.heroIsInPosition,
    // Exact range-vs-range showdown equity edge of at least 4 points.
    acceptsRangeMetrics: (metrics) => Math.abs(metrics.heroRangeEquity - 0.5) >= 0.04,
  }),
  'adv-009': Object.freeze({
    title: 'Nut Advantage',
    acceptsSpot: (spot) => spot.dataset === R8 && spot.street === 'river'
      && (!spot.heroIsInPosition || spot.hasOverbet || spot.aggSizingCount >= 2),
    // Exact >= 80% showdown-equity nut-region gap between the two ranges.
    acceptsRangeMetrics: (metrics) => Math.abs(metrics.nutAdvantageGap) >= 0.04,
  }),
  'adv-010': Object.freeze({
    title: 'Board Coverage',
    acceptsSpot: (spot) => ['flop', 'turn'].includes(spot.street),
  }),
  'adv-011': Object.freeze({
    title: 'SPR Mastery',
    acceptsSpot: (spot) => spot.spr !== null && (spot.spr <= 3.5 || spot.spr >= 7.5),
  }),
  'adv-014': Object.freeze({
    title: 'Bet Sizing Theory',
    acceptsSpot: (spot) => !spot.facing && spot.aggSizingCount >= 2,
  }),
  'adv-017': Object.freeze({
    title: 'Capped Ranges',
    acceptsSpot: (spot) => ['delayed_cbet', 'probe'].includes(spot.nodeRole)
      || (spot.street === 'river' && spot.checkedEarlierStreet),
  }),
  'adv-018': Object.freeze({
    title: 'Polarity Index',
    acceptsSpot: (spot) => spot.dataset === R8 && spot.street === 'river' && !spot.facing,
    // Solver-measured polarized river betting: strong value + air bet more
    // often than medium-equity bluff catchers.
    acceptsRangeMetrics: (metrics) => metrics.polaritySpread !== null && metrics.polaritySpread >= 0.05,
  }),
  'adv-020': Object.freeze({
    title: 'Level 10: GTO Apex',
    formats: Object.freeze(['cash', 'mtt', 'spins']),
    acceptsSpot: () => true,
  }),
  'quiz-gauntlet': Object.freeze({
    title: 'Quiz Gauntlet',
    formats: Object.freeze(['cash', 'mtt', 'spins']),
    acceptsSpot: () => true,
  }),
  'cash-008': Object.freeze({
    title: '4-Bet Wars',
    formats: Object.freeze(['cash_wave5']),
    acceptsSpot: (spot) => spot.dataset === WAVE5 && spot.wave5Family === 'cash_4bet' && spot.potType === '4bet',
  }),
  'mtt-019': Object.freeze({
    title: 'Stop & Go',
    formats: Object.freeze(['mtt_wave5']),
    acceptsSpot: (spot) => spot.dataset === WAVE5 && spot.wave5Family === 'mtt_stop_go',
  }),
  'adv-003': Object.freeze({
    title: 'Node Locking',
    formats: Object.freeze(['nodelock_wave5']),
    acceptsSpot: (spot) => (spot.dataset === WAVE5 || spot.dataset === WAVE8)
      && Boolean(spot.nodelockProfile) && !spot.facing,
  }),
  'adv-015': Object.freeze({
    title: 'Population Reads',
    formats: Object.freeze(['nodelock_wave5']),
    acceptsSpot: (spot) => (spot.dataset === WAVE5 || spot.dataset === WAVE8)
      && Boolean(spot.nodelockProfile) && (spot.facing || spot.heroIsInPosition),
  }),
  'adv-016': Object.freeze({
    title: 'Exploit Ladder',
    formats: Object.freeze(['nodelock_wave5']),
    acceptsSpot: (spot) => (spot.dataset === WAVE5 || spot.dataset === WAVE8)
      && Boolean(spot.nodelockProfile) && (spot.aggSizingCount >= 2 || spot.hasRaise || spot.street !== 'flop'),
  }),
  'mtt-010': Object.freeze({
    title: 'Squeeze Master',
    formats: Object.freeze(['mtt_wave6']),
    acceptsSpot: (spot) => spot.dataset === WAVE6 && spot.potType === 'squeeze',
  }),
  'adv-019': Object.freeze({
    title: 'Solver Scripts',
    formats: Object.freeze(['cash', 'cash_wave2']),
    acceptsSpot: (spot) => (spot.dataset === WAVE2 || spot.dataset === R8) && spot.street === 'flop',
  }),
  'study-group': Object.freeze({
    title: 'Study Group',
    formats: Object.freeze(['cash', 'mtt']),
    acceptsSpot: () => true,
  }),
});

export function pioV31GamesForSpot(spot) {
  if (!spot || !spot.format) return [];
  if (
    spot.potType !== 'srp'
    && !(['straddle', 'straddle_srp'].includes(spot.potType) && ['cash_live_wave8', 'cash_wave2'].includes(spot.format))
    && !(spot.potType === '3bet' && spot.format === 'cash_wave2')
    && !(spot.potType === 'limped' && spot.format === 'spins_wave4')
    && !(spot.potType === '4bet' && spot.format === 'cash_wave5')
    && !(spot.potType === 'squeeze' && spot.format === 'mtt_wave6')
  ) return [];
  if (spot.objective === 'icm' && !spot.icmModelId) return [];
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

/**
 * Fetch a single validated V31 parent spot by artifact UUID for multi-street continuation.
 */
export function queryValidatedV31ParentSpot(supabase, artifactId) {
  return supabase
    .from('solved_spots_gold')
    .select('id, scenario_hash, game_type, street, strategy_matrix_v2, quality_status')
    .eq('id', artifactId)
    .eq('quality_status', 'validated')
    .maybeSingle();
}

/**
 * Fetch validated V31 child-street candidate rows sharing the same tree prefix.
 */
export function queryValidatedV31ChildSpots(supabase, { escapedPrefix, targetNextStreet, parentGameType = null, limit = 80 }) {
  let q = supabase
    .from('solved_spots_gold')
    .select('id, scenario_hash, game_type, stack_depth, street, strategy_matrix_v2, solver_version, solver_binary_checksum, machine_id, pipeline_commit, manifest_version, manifest_checksum, source_artifact_checksum, quality_status, audited_at')
    .eq('quality_status', 'validated')
    .eq('street', targetNextStreet)
    .like('scenario_hash', `${escapedPrefix}%`)
    .order('scenario_hash', { ascending: true })
    .limit(limit);
  if (parentGameType) q = q.eq('game_type', parentGameType);
  return q;
}
