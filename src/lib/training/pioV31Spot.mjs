/**
 * Reader for the horse V31 PioSOLVER artifacts in `solved_spots_gold`
 * (`strategy_matrix_v2.schema = smarter-poker.pio-artifact.v31.1`, one
 * `smarter-poker.pio-policy.v4` node per row).
 *
 * One row is ONE decision node on ONE concrete board: 1,326-entry vectors of
 * the acting player's strategy, the EV of every action and the EV of the
 * mixed strategy, per exact two-card holding. Nothing here aggregates over
 * boards or hand classes, and nothing is inferred: a row that does not state a
 * fact fails closed instead of having it guessed.
 *
 * `servingBlockers` names what a V31 row does not carry that a graded
 * Training question must show or prove. A caller may only serve a spot whose
 * list is empty; pioV31Question.mjs is that caller and adds its own checks
 * (servable dataset, zero rake, the reconstructed preflop line).
 */

import { resolveVerifiedPioV31IcmModel } from './pioV31IcmModels.mjs';
import { PIO_V31_RECORDED_LINE_SCHEMA, recordedPioV31SourceIsConsistent } from './pioV31RecordedSource.mjs';

export const PIO_V31_ARTIFACT_SCHEMA = 'smarter-poker.pio-artifact.v31.1';
export const PIO_V31_NODE_SCHEMA = 'smarter-poker.pio-policy.v4';
export const PIO_V31_PUBLIC_STATE_SCHEMA = 'smarter-poker.pio-complete-public-state.v1';
export const PIO_V31_COMBO_ORDER = 'card=rank*4+suit; combo=b*(b-1)/2+a; 2c2d=0..AhAs=1325';
export const PIO_V31_COMBO_COUNT = 1326;
export const PIO_V31_FREQUENCY_SUM_TOLERANCE = 0.00001;
// policy_evs_bb must equal sum(frequency * action EV); values are exported at
// six decimals, so anything beyond this is corruption, not rounding.
export const PIO_V31_POLICY_EV_TOLERANCE_BB = 0.0001;
// Grading tolerance. The floor is the pipeline's own `max_action_regret_bb`
// quality gate (0.05 bb); the pot-relative term is half the largest solve
// accuracy the V31 contract admits (1% of the root pot), because EV gaps
// smaller than the solver's stopping error are not evidence of a mistake.
export const PIO_V31_EV_TOLERANCE_FLOOR_BB = 0.05;
export const PIO_V31_EV_TOLERANCE_ROOT_POT_FRACTION = 0.005;

const RANKS = '23456789TJQKA';
const SUITS = 'cdhs';
const STREET_CARDS = Object.freeze({ flop: 3, turn: 4, river: 5 });
const OBJECTIVES = new Set(['cash_ev', 'chip_ev', 'icm']);

function fail(reason) {
  return { ok: false, reason };
}

function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function finite(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function cardIndex(card) {
  if (typeof card !== 'string' || card.length !== 2) return null;
  const rank = RANKS.indexOf(card[0]);
  const suit = SUITS.indexOf(card[1]);
  return rank < 0 || suit < 0 ? null : rank * 4 + suit;
}

/** Split "6h9sQdKd" into cards; null when malformed or a card repeats. */
export function parsePioV31Board(board) {
  if (typeof board !== 'string' || board.length % 2 !== 0) return null;
  const cards = [];
  for (let at = 0; at < board.length; at += 2) cards.push(board.slice(at, at + 2));
  if (cards.some((card) => cardIndex(card) === null)) return null;
  return new Set(cards).size === cards.length ? cards : null;
}

/** Index of an exact two-card holding in the canonical 1,326 order. */
export function pioV31ComboIndex(holding) {
  if (!Array.isArray(holding) || holding.length !== 2) return null;
  const first = cardIndex(holding[0]);
  const second = cardIndex(holding[1]);
  if (first === null || second === null || first === second) return null;
  const low = Math.min(first, second);
  const high = Math.max(first, second);
  return (high * (high - 1)) / 2 + low;
}

function vectorIsComplete(vector) {
  return Array.isArray(vector) && vector.length === PIO_V31_COMBO_COUNT;
}

function sameKeys(left, right) {
  const a = Object.keys(left).sort();
  const b = Object.keys(right).sort();
  return a.length === b.length && a.every((key, index) => key === b[index]);
}

function verifyExplicitPreflopLine(node, state) {
  const pl = node.line_proof?.preflop_line;
  if (!isObject(pl)) return null;
  const cpb = state.chips_per_bb;
  if (!Number.isSafeInteger(cpb) || cpb < 2 || cpb % 2 !== 0) return null;
  const sb = cpb / 2;
  const positions = state.positions;
  if (!Array.isArray(positions) || positions.length !== 2) return null;
  const inHand = new Set(positions);
  const aggressor = node.line_proof?.preflop_aggressor_solver_player;
  if (aggressor !== 0 && aggressor !== 1) return null;

  if (pl.pot_type === '3bet') {
    const opener = pl.opener;
    const threeBettor = pl.three_bettor;
    const caller = pl.caller;
    const openChips = pl.open_chips;
    const threeBetChips = pl.three_bet_chips;
    if (typeof opener !== 'string' || typeof threeBettor !== 'string' || caller !== opener
      || opener === threeBettor || !inHand.has(opener) || !inHand.has(threeBettor)
      || positions[aggressor] !== threeBettor) return null;
    if (!Number.isSafeInteger(openChips) || !Number.isSafeInteger(threeBetChips)
      || openChips <= cpb || threeBetChips <= openChips) return null;
    const deadChips = (!inHand.has('SB') ? sb : 0) + (!inHand.has('BB') ? cpb : 0);
    if (state.root_pot_chips !== 2 * threeBetChips + deadChips) return null;
    return {
      potType: '3bet',
      opener,
      openChips,
      threeBettor,
      threeBetChips,
      caller,
      straddleBb: 0,
      straddler: null,
      finalPreflopChips: threeBetChips,
      deadChips,
    };
  }

  if (['srp', 'straddle_srp', 'straddle'].includes(pl.pot_type)
    && ((Number.isSafeInteger(pl.straddle_bb) && pl.straddle_bb > 0)
      || (Number.isSafeInteger(pl.straddle_chips) && pl.straddle_chips > 0 && pl.straddle_chips % cpb === 0))) {
    const opener = pl.opener;
    const caller = pl.caller;
    const straddler = pl.straddle_seat || pl.straddler || caller;
    const openChips = pl.open_chips;
    const straddleBb = Number.isSafeInteger(pl.straddle_bb) && pl.straddle_bb > 0
      ? pl.straddle_bb
      : Math.trunc(pl.straddle_chips / cpb);
    const straddleChips = straddleBb * cpb;
    if (typeof opener !== 'string' || typeof caller !== 'string' || typeof straddler !== 'string'
      || opener === caller || !inHand.has(opener) || !inHand.has(caller)
      || positions[aggressor] !== opener) return null;
    if (!Number.isSafeInteger(openChips) || openChips <= straddleChips) return null;
    const deadChips = (!inHand.has('SB') ? sb : 0)
      + (!inHand.has('BB') ? cpb : 0)
      + (!inHand.has(straddler) ? straddleChips : 0);
    if (state.root_pot_chips !== 2 * openChips + deadChips) return null;
    return {
      potType: 'srp',
      opener,
      openChips,
      threeBettor: null,
      threeBetChips: null,
      caller,
      straddleBb,
      straddler,
      finalPreflopChips: openChips,
      deadChips,
    };
  }

  if (pl.pot_type === 'limped') {
    const limper = pl.limper;
    const checker = pl.checker;
    const limpChips = pl.limp_chips;
    if (typeof limper !== 'string' || typeof checker !== 'string'
      || limper === checker || checker !== 'BB'
      || !inHand.has(limper) || !inHand.has(checker)) return null;
    if (!Number.isSafeInteger(limpChips) || limpChips !== cpb) return null;
    const deadChips = !inHand.has('SB') ? sb : 0;
    if (state.root_pot_chips !== 2 * cpb + deadChips) return null;
    return {
      potType: 'limped',
      opener: limper,
      openChips: cpb,
      threeBettor: null,
      threeBetChips: null,
      fourBettor: null,
      fourBetChips: null,
      caller: checker,
      straddleBb: 0,
      straddler: null,
      anteChips: 0,
      finalPreflopChips: cpb,
      deadChips,
    };
  }

  if (pl.pot_type === '4bet') {
    const {
      opener,
      open_chips: openChips,
      three_bettor: threeBettor,
      three_bet_chips: threeBetChips,
      four_bettor: fourBettor,
      four_bet_chips: fourBetChips,
      caller,
    } = pl;
    if (typeof opener !== 'string' || typeof threeBettor !== 'string'
      || typeof fourBettor !== 'string' || typeof caller !== 'string'
      || opener !== fourBettor || threeBettor !== caller || opener === threeBettor
      || !inHand.has(fourBettor) || !inHand.has(caller)
      || positions[aggressor] !== fourBettor) return null;
    if (!Number.isSafeInteger(openChips) || !Number.isSafeInteger(threeBetChips)
      || !Number.isSafeInteger(fourBetChips)
      || openChips <= cpb || threeBetChips <= openChips || fourBetChips <= threeBetChips) return null;
    const deadChips = (!inHand.has('SB') ? sb : 0) + (!inHand.has('BB') ? cpb : 0);
    if (state.root_pot_chips !== 2 * fourBetChips + deadChips) return null;
    return {
      potType: '4bet',
      opener,
      openChips,
      threeBettor,
      threeBetChips,
      fourBettor,
      fourBetChips,
      caller,
      straddleBb: 0,
      straddler: null,
      anteChips: 0,
      finalPreflopChips: fourBetChips,
      deadChips,
    };
  }

  if (pl.pot_type === 'squeeze') {
    const {
      opener,
      open_chips: openChips,
      flat_caller: flatCaller,
      three_bettor: threeBettor,
      three_bet_chips: threeBetChips,
      caller,
      ante_chips: anteChips = 0,
    } = pl;
    if (typeof opener !== 'string' || typeof flatCaller !== 'string'
      || typeof threeBettor !== 'string' || typeof caller !== 'string'
      || opener !== caller || opener === flatCaller || opener === threeBettor || flatCaller === threeBettor
      || !inHand.has(threeBettor) || !inHand.has(caller) || inHand.has(flatCaller)
      || positions[aggressor] !== threeBettor) return null;
    if (!Number.isSafeInteger(openChips) || !Number.isSafeInteger(threeBetChips)
      || !Number.isSafeInteger(anteChips) || anteChips < 0
      || openChips <= cpb || threeBetChips <= openChips) return null;
    const deadBlinds = (!inHand.has('SB') && flatCaller !== 'SB' ? sb : 0)
      + (!inHand.has('BB') && flatCaller !== 'BB' ? cpb : 0);
    const deadChips = openChips + deadBlinds + anteChips;
    if (state.root_pot_chips !== 2 * threeBetChips + deadChips) return null;
    return {
      potType: 'squeeze',
      opener,
      openChips,
      flatCaller,
      threeBettor,
      threeBetChips,
      fourBettor: null,
      fourBetChips: null,
      caller,
      straddleBb: 0,
      straddler: null,
      anteChips,
      finalPreflopChips: threeBetChips,
      deadChips,
    };
  }

  if (pl.pot_type === 'srp' && Number.isSafeInteger(pl.ante_chips)
    && (pl.ante_chips > 0 || (pl.ante_chips === 0 && node.line_proof.schema === PIO_V31_RECORDED_LINE_SCHEMA))) {
    const { opener, open_chips: openChips, caller, ante_chips: anteChips } = pl;
    if (typeof opener !== 'string' || typeof caller !== 'string' || opener === caller
      || !inHand.has(opener) || !inHand.has(caller)
      || positions[aggressor] !== opener) return null;
    if (!Number.isSafeInteger(openChips) || openChips <= cpb) return null;
    const deadChips = (!inHand.has('SB') ? sb : 0) + (!inHand.has('BB') ? cpb : 0) + anteChips;
    if (state.root_pot_chips !== 2 * openChips + deadChips) return null;
    return {
      potType: 'srp',
      opener,
      openChips,
      threeBettor: null,
      threeBetChips: null,
      fourBettor: null,
      fourBetChips: null,
      caller,
      straddleBb: 0,
      straddler: null,
      anteChips,
      finalPreflopChips: openChips,
      deadChips,
    };
  }

  return null;
}

function servingBlockersFor(node, state, icmSnapshot, explicitPreflop) {
  const blockers = [];
  // The preflop line is not recorded in R7/R8 rows, so only single-raised pots
  // can be reconstructed from root pot + line_proof unless the row itself
  // carries a verified explicit `line_proof.preflop_line` (e.g. 3-bet or straddle).
  if (node.node_context?.pot_type !== 'srp' && !explicitPreflop) {
    blockers.push('preflop_line_not_reconstructible');
  }
  if (state.utility?.objective === 'icm' && !icmSnapshot) {
    // Only a model id and a snapshot checksum are present unless the row's
    // checksum matches a verified snapshot in pioV31IcmModels.mjs.
    blockers.push('icm_payouts_and_field_stacks_not_in_row');
  }
  if (!isObject(node.line_proof)) blockers.push('line_proof_missing');
  // Convergence is not exported per node, but the V31 worker refuses to
  // export a solve whose exploitability is above solve_accuracy (at most
  // 1% of the pot), so every exported node carries that bound.
  return blockers;
}

/**
 * Validate one `solved_spots_gold` row and describe the exact public spot.
 * Returns `{ ok: false, reason }` for anything short of a complete V4 node.
 */
export function readPioV31Spot(row) {
  if (!isObject(row)) return fail('row_missing');
  if (row.quality_status !== 'validated') return fail('row_not_validated');
  const artifact = row.strategy_matrix_v2;
  if (!isObject(artifact) || artifact.schema !== PIO_V31_ARTIFACT_SCHEMA) {
    return fail('not_a_v31_artifact');
  }
  if (artifact.combo_order !== PIO_V31_COMBO_ORDER) return fail('combo_order_unrecognised');
  if (!Array.isArray(artifact.nodes) || artifact.nodes.length !== 1) {
    return fail('row_is_not_exactly_one_node');
  }
  const node = artifact.nodes[0];
  // V3 nodes predate complete_public_state and cannot name pot, stacks or line.
  if (!isObject(node) || node.schema !== PIO_V31_NODE_SCHEMA) return fail('node_schema_unsupported');
  const state = node.complete_public_state;
  const context = node.node_context;
  if (!isObject(state) || state.schema !== PIO_V31_PUBLIC_STATE_SCHEMA || !isObject(context)) {
    return fail('public_state_missing');
  }

  const board = parsePioV31Board(state.board);
  if (!board || state.board !== context.board) return fail('board_inconsistent');
  if (state.street !== context.street || state.street !== row.street
    || STREET_CARDS[state.street] !== board.length) return fail('street_inconsistent');
  if (typeof state.root_board !== 'string' || !state.board.startsWith(state.root_board)) {
    return fail('root_board_inconsistent');
  }
  if (state.node !== node.node) return fail('node_path_inconsistent');

  const actor = state.acting_solver_player;
  if (actor !== 0 && actor !== 1) return fail('acting_player_invalid');
  const positions = state.positions;
  if (!Array.isArray(positions) || positions.length !== 2
    || positions.some((position) => typeof position !== 'string' || !position)
    || positions[0] === positions[1]) return fail('positions_invalid');
  if (positions[actor] !== context.hero_position
    || positions[1 - actor] !== context.opponent_position) return fail('hero_position_inconsistent');
  if (isObject(node.line_proof) && node.line_proof.hero_solver_player !== actor) {
    return fail('line_proof_inconsistent');
  }

  const chipsPerBb = state.chips_per_bb;
  const chipFields = [state.pot_chips, state.root_pot_chips, state.to_call_chips];
  if (!Number.isSafeInteger(chipsPerBb) || chipsPerBb <= 0
    || chipFields.some((value) => !Number.isSafeInteger(value) || value < 0)
    || state.pot_chips <= 0 || state.root_pot_chips <= 0) return fail('chips_invalid');
  const remaining = state.remaining_chips;
  if (!Array.isArray(remaining) || remaining.length !== 2
    || remaining.some((value) => !Number.isSafeInteger(value) || value < 0)) {
    return fail('stacks_invalid');
  }
  if (!Array.isArray(state.public_history)) return fail('public_history_missing');

  const objective = state.utility?.objective;
  if (!OBJECTIVES.has(objective) || objective !== context.objective) return fail('objective_invalid');
  if ((objective === 'icm') !== isObject(state.utility.icm_model)) return fail('icm_model_inconsistent');
  if (node.line_proof?.schema !== undefined
    && !['smarter-poker.pio-line-proof.v1', PIO_V31_RECORDED_LINE_SCHEMA].includes(node.line_proof.schema)) {
    return fail('line_proof_schema_unsupported');
  }
  if (node.line_proof?.schema === PIO_V31_RECORDED_LINE_SCHEMA
    && (!recordedPioV31SourceIsConsistent(node) || node.line_proof.manifest_checksum !== row.manifest_checksum)) {
    return fail('recorded_source_inconsistent');
  }

  const { frequencies, action_evs_bb: actionEvs, action_specs: specs } = node;
  if (!isObject(frequencies) || !isObject(actionEvs) || !isObject(specs)
    || !sameKeys(frequencies, actionEvs) || !sameKeys(frequencies, specs)) {
    return fail('action_set_inconsistent');
  }
  const codes = Object.keys(specs);
  if (codes.length < 2) return fail('no_decision');
  if (codes.some((code) => !vectorIsComplete(frequencies[code]) || !vectorIsComplete(actionEvs[code]))
    || !vectorIsComplete(node.policy_evs_bb)) return fail('vector_length_invalid');
  const heroRange = node.solver_ranges?.[actor === 0 ? 'OOP' : 'IP'];
  if (!vectorIsComplete(heroRange)) return fail('hero_range_missing');

  const actions = codes.map((code) => {
    const spec = specs[code];
    const target = /^b(\d+)$/.exec(code);
    return {
      code,
      family: spec?.family ?? null,
      allIn: spec?.all_in === true,
      // A Pio bNNN token is the acting player's cumulative street total.
      streetTotalBb: target ? Number(target[1]) / chipsPerBb : null,
    };
  });
  if (actions.some((action) => typeof action.family !== 'string' || !action.family)) {
    return fail('action_spec_invalid');
  }

  const icmSnapshot = objective === 'icm'
    ? resolveVerifiedPioV31IcmModel(state.utility.icm_model, state.root_pot_chips, state.root_behind_chips)
    : null;
  const explicitPreflop = verifyExplicitPreflopLine(node, state);

  return {
    ok: true,
    spot: {
      artifactId: row.id ?? null,
      scenarioHash: row.scenario_hash ?? null,
      gameType: row.game_type ?? null,
      street: state.street,
      board,
      tableSize: state.table_size ?? null,
      potType: context.pot_type ?? null,
      wave2Family: context.wave2_family ?? null,
      wave5Family: context.wave5_family ?? null,
      nodelockProfile: context.nodelock_profile ?? null,
      nodelockSummary: context.nodelock_summary ?? null,
      rake: Array.isArray(state.utility?.rake) ? state.utility.rake.map(Number) : [0, 0],
      explicitPreflop,
      heroPosition: positions[actor],
      villainPosition: positions[1 - actor],
      heroIsInPosition: actor === 1,
      potBb: state.pot_chips / chipsPerBb,
      rootPotBb: state.root_pot_chips / chipsPerBb,
      toCallBb: state.to_call_chips / chipsPerBb,
      heroBehindBb: remaining[actor] / chipsPerBb,
      villainBehindBb: remaining[1 - actor] / chipsPerBb,
      stackSemantics: state.stack_semantics ?? null,
      // Postflop only. The preflop line is not recorded unless explicitPreflop is verified.
      publicHistory: state.public_history.map((entry) => ({
        street: entry.street,
        position: entry.position,
        family: entry.family,
        streetTotalBb: entry.target_chips / chipsPerBb,
      })),
      objective,
      utilityContext: state.utility.utility_context ?? null,
      // ICM exports are BB-equivalent payout equity, not chips.
      evUnit: objective === 'icm' ? 'bb_equivalent_payout_equity' : 'bb',
      icmModelId: objective === 'icm' ? state.utility.icm_model.model_id ?? null : null,
      icmSnapshot,
      actions,
      servingBlockers: servingBlockersFor(node, state, icmSnapshot, explicitPreflop),
    },
    node,
    heroRange,
  };
}

/**
 * The solver's strategy and action EVs for one exact holding at this node.
 * Fails closed when the holding is blocked by the board, is not in the acting
 * player's range at this node, or its numbers do not reconcile.
 */
export function pioV31AnswerForHolding(read, holding) {
  if (!read?.ok) return fail('spot_unreadable');
  const index = pioV31ComboIndex(holding);
  if (index === null) return fail('holding_invalid');
  if (holding.some((card) => read.spot.board.includes(card))) return fail('holding_blocked_by_board');
  const reach = read.heroRange[index];
  if (!finite(reach) || reach <= 0) return fail('holding_not_in_solver_range');

  let total = 0;
  let policyEv = 0;
  const actions = [];
  for (const action of read.spot.actions) {
    const frequency = read.node.frequencies[action.code][index];
    const evBb = read.node.action_evs_bb[action.code][index];
    if (!finite(frequency) || frequency < 0 || frequency > 1 || !finite(evBb)) {
      return fail('holding_values_missing');
    }
    total += frequency;
    policyEv += frequency * evBb;
    actions.push({ ...action, frequency, evBb });
  }
  if (Math.abs(total - 1) > PIO_V31_FREQUENCY_SUM_TOLERANCE) return fail('frequencies_do_not_sum_to_one');
  const exportedPolicyEv = read.node.policy_evs_bb[index];
  if (!finite(exportedPolicyEv)
    || Math.abs(exportedPolicyEv - policyEv) > PIO_V31_POLICY_EV_TOLERANCE_BB) {
    return fail('policy_ev_does_not_reconcile');
  }

  const bestEvBb = Math.max(...actions.map((action) => action.evBb));
  const toleranceBb = Math.max(
    PIO_V31_EV_TOLERANCE_FLOOR_BB,
    PIO_V31_EV_TOLERANCE_ROOT_POT_FRACTION * read.spot.rootPotBb,
  );
  return {
    ok: true,
    holding: [...holding],
    comboIndex: index,
    reach,
    evUnit: read.spot.evUnit,
    bestEvBb,
    policyEvBb: exportedPolicyEv,
    toleranceBb,
    actions: actions.map((action) => {
      const evLossBb = Math.max(0, bestEvBb - action.evBb);
      return { ...action, evLossBb, accepted: evLossBb <= toleranceBb };
    }),
  };
}

/** Grade one chosen action code against the solver answer for the holding. */
export function gradePioV31Action(answer, actionCode) {
  if (!answer?.ok) return fail('answer_unavailable');
  const chosen = answer.actions.find((action) => action.code === actionCode);
  if (!chosen) return fail('action_not_in_solver_tree');
  return {
    ok: true,
    correct: chosen.accepted,
    evLossBb: chosen.evLossBb,
    toleranceBb: answer.toleranceBb,
    evUnit: answer.evUnit,
    solverFrequency: chosen.frequency,
    bestActions: answer.actions.filter((action) => action.evLossBb === 0).map((action) => action.code),
  };
}

const PIO_V31_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Fetch and provenance-validate a single V31 PioSOLVER artifact by UUID.
 * Fails closed (returns null) unless the row is `quality_status = 'validated'`,
 * passes full `readPioV31Spot()` structural + checksum validation, and has zero
 * serving blockers.
 */
export async function fetchValidatedPioV31SpotById(supabase, artifactId) {
  if (!supabase || typeof supabase.from !== 'function') return null;
  if (typeof artifactId !== 'string' || !PIO_V31_UUID_RE.test(artifactId)) return null;
  const { data: rows, error } = await supabase
    .from('solved_spots_gold')
    .select('id, scenario_hash, game_type, stack_depth, street, strategy_matrix_v2, solver_version, solver_binary_checksum, machine_id, pipeline_commit, manifest_version, manifest_checksum, source_artifact_checksum, quality_status, audited_at')
    .eq('id', artifactId)
    .eq('quality_status', 'validated')
    .limit(1);
  if (error || !Array.isArray(rows) || !rows[0]) return null;
  const row = rows[0];
  const read = readPioV31Spot(row);
  if (!read.ok || !Array.isArray(read.spot?.servingBlockers) || read.spot.servingBlockers.length > 0) {
    return null;
  }
  return { row, read };
}
