import { createHash } from 'node:crypto';
import { parseV31IngressJson } from '../horses/solverV31IngressAuth.mjs';

export const PIO_V31_RECORDED_LINE_SCHEMA = 'smarter-poker.pio-line-proof.v2';

const PREFLOP_ORDER = Object.freeze({
  2: ['SB', 'BB'],
  3: ['BTN', 'SB', 'BB'],
  4: ['CO', 'BTN', 'SB', 'BB'],
  5: ['HJ', 'CO', 'BTN', 'SB', 'BB'],
  6: ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
  7: ['UTG', 'MP', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
});
const PROOF_KEYS = ['schema', 'manifest_checksum', 'hero_solver_player', 'preflop_aggressor_solver_player',
  'root_pot_chips', 'effective_stack_chips', 'chips_per_bb', 'table_start', 'preflop_line', 'icm_source_snapshot'];
const SNAPSHOT_KEYS = ['contract', 'utility_unit', 'field_stacks_chips', 'payouts', 'oop_index', 'ip_index', 'root_pot_chips'];
const object = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const exact = (value, keys) => object(value) && Object.keys(value).length === keys.length
  && keys.every((key) => Object.hasOwn(value, key));
const integer = (value, minimum = 0) => Number.isSafeInteger(value) && value >= minimum;
const checksum = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value) && value !== '0'.repeat(64);
const sum = (values) => values.reduce((total, value) => total + value, 0);

/**
 * Integrity/accounting check for the opt-in producer contract. This is not
 * source admission, an ICM-model approval, or an individual question review.
 * The existing trusted model registry and all serving/review gates still apply.
 */
export function recordedPioV31SourceIsConsistent(node) {
  try {
    const proof = node?.line_proof;
    const state = node?.complete_public_state;
    const context = node?.node_context;
    if (!exact(proof, PROOF_KEYS) || proof.schema !== PIO_V31_RECORDED_LINE_SCHEMA
      || !object(state) || !object(context) || !checksum(proof.manifest_checksum)) return false;
    const order = PREFLOP_ORDER[state.table_size];
    const bb = state.chips_per_bb;
    const positions = state.positions;
    if (!integer(state.table_size, 2) || !order || context.table_size !== state.table_size
      || context.pot_type !== 'srp' || !integer(bb, 2) || bb % 2 !== 0
      || !Array.isArray(positions) || positions.length !== 2 || positions[0] === positions[1]
      || positions.some((position) => !order.includes(position))) return false;
    const postflop = state.table_size === 2 ? ['BB', 'SB'] : ['SB', 'BB', 'UTG', 'MP', 'HJ', 'CO', 'BTN'];
    if (postflop.indexOf(positions[0]) >= postflop.indexOf(positions[1])) return false;
    const objective = state.utility?.objective;
    const utilityContext = state.utility?.utility_context;
    const family = context.game_family;
    const validUtility = family === 'cash' ? objective === 'cash_ev' && utilityContext === 'cash_ev'
      : family === 'spin' ? (objective === 'chip_ev' && utilityContext === 'chip_ev') || (objective === 'icm' && utilityContext === 'spin_ladder')
        : family === 'tourney_ev' ? objective === 'chip_ev' && utilityContext === 'chip_ev'
          : family === 'tourney_icm' && objective === 'icm' && ['satellite', 'bubble', 'final_table', 'in_money', 'ladder'].includes(utilityContext);
    if (!validUtility || context.objective !== objective || context.utility_context !== utilityContext) return false;
    const ante = family === 'cash' ? 0 : bb;
    const table = proof.table_start;
    if (!exact(table, ['schema', 'chips_per_bb', 'big_blind_ante_chips', 'seats'])
      || table.schema !== 'smarter-poker.pio-table-start.v1' || table.chips_per_bb !== bb
      || table.big_blind_ante_chips !== ante || !Array.isArray(table.seats) || table.seats.length !== order.length) return false;
    const seatKeys = objective === 'icm' ? ['position', 'starting_chips', 'icm_field_index'] : ['position', 'starting_chips'];
    if (table.seats.some((seat) => !exact(seat, seatKeys) || !order.includes(seat.position) || !integer(seat.starting_chips, 1))
      || new Set(table.seats.map((seat) => seat.position)).size !== order.length
      || new Set(table.seats.map((seat) => seat.starting_chips)).size !== order.length
      || !integer(sum(table.seats.map((seat) => seat.starting_chips)), 1)) return false;
    const seats = Object.fromEntries(table.seats.map((seat) => [seat.position, seat]));
    const line = proof.preflop_line;
    if (!exact(line, ['pot_type', 'opener', 'open_chips', 'caller', 'ante_chips'])
      || line.pot_type !== 'srp' || line.ante_chips !== ante || !integer(line.open_chips, 2 * bb)
      || line.opener === line.caller || !positions.includes(line.opener) || !positions.includes(line.caller)
      || order.indexOf(line.opener) >= order.indexOf(line.caller)
      || ![0, 1].includes(proof.preflop_aggressor_solver_player)
      || positions[proof.preflop_aggressor_solver_player] !== line.opener) return false;
    const committed = Object.fromEntries(order.map((position) => [position,
      (positions.includes(position) ? line.open_chips : position === 'SB' ? bb / 2 : position === 'BB' ? bb : 0)
        + (position === 'BB' ? ante : 0)]));
    const rootPot = sum(Object.values(committed));
    const behind = Object.fromEntries(order.map((position) => [position, seats[position].starting_chips - committed[position]]));
    const effective = Math.min(...positions.map((position) => behind[position]));
    if (Object.values(behind).some((chips) => !integer(chips, 1)) || !integer(rootPot, 1)
      || !integer(context.depth_bucket, 1) || effective !== context.depth_bucket * bb
      || proof.chips_per_bb !== bb || proof.root_pot_chips !== rootPot || state.root_pot_chips !== rootPot
      || proof.effective_stack_chips !== effective || state.stack_semantics !== 'solver-effective-behind-at-root'
      || !Array.isArray(state.root_behind_chips) || state.root_behind_chips.length !== 2
      || state.root_behind_chips.some((chips) => chips !== effective)
      || ![0, 1].includes(proof.hero_solver_player) || proof.hero_solver_player !== state.acting_solver_player) return false;
    if (objective !== 'icm') return proof.icm_source_snapshot === null && state.utility.icm_model === null;

    const frozen = proof.icm_source_snapshot;
    if (!exact(frozen, ['base64', 'checksum']) || typeof frozen.base64 !== 'string'
      || frozen.base64.length > 87384 || !checksum(frozen.checksum)) return false;
    const bytes = Buffer.from(frozen.base64, 'base64');
    if (bytes.length === 0 || bytes.length > 65536 || bytes.toString('base64') !== frozen.base64
      || createHash('sha256').update(bytes).digest('hex') !== frozen.checksum) return false;
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (!Buffer.from(text, 'utf8').equals(bytes)) return false;
    const snapshot = parseV31IngressJson(text);
    if (!exact(snapshot, SNAPSHOT_KEYS) || snapshot.contract !== 'smarter-poker.horse-solver-v31-icm-snapshot.v1'
      || snapshot.utility_unit !== 'payout') return false;
    const stacks = snapshot.field_stacks_chips;
    const payouts = snapshot.payouts;
    const oop = snapshot.oop_index;
    const ip = snapshot.ip_index;
    if (!Array.isArray(stacks) || stacks.length < order.length || stacks.length > 10 || stacks.some((value) => !integer(value, 1))
      || !Array.isArray(payouts) || payouts.length < 1 || payouts.length > stacks.length
      || payouts.some((value, index) => typeof value !== 'number' || !Number.isFinite(value) || value < 0 || (index > 0 && value > payouts[index - 1]))
      || !Number.isFinite(sum(payouts)) || sum(payouts) <= 0 || !integer(sum(stacks) + rootPot, 1)
      || !integer(oop) || !integer(ip) || oop === ip || Math.max(oop, ip) >= stacks.length
      || snapshot.root_pot_chips !== rootPot) return false;
    const indexes = table.seats.map((seat) => seat.icm_field_index);
    if (indexes.some((index) => !integer(index) || index >= stacks.length) || new Set(indexes).size !== order.length
      || seats[positions[0]].icm_field_index !== oop || seats[positions[1]].icm_field_index !== ip
      || order.some((position) => behind[position] !== stacks[seats[position].icm_field_index])) return false;
    const model = state.utility.icm_model;
    const normalization = sum(payouts) / (sum(stacks) + rootPot);
    if (!exact(model, ['model_id', 'source_snapshot_checksum', 'oop_stack_chips', 'ip_stack_chips', 'root_pot_chips', 'payout_per_chip'])
      || typeof model.model_id !== 'string' || !model.model_id
      || model.source_snapshot_checksum !== frozen.checksum || model.oop_stack_chips !== stacks[oop]
      || model.ip_stack_chips !== stacks[ip] || model.root_pot_chips !== rootPot
      || typeof model.payout_per_chip !== 'number' || !Number.isFinite(model.payout_per_chip) || model.payout_per_chip <= 0
      || !Number.isFinite(normalization) || normalization <= 0
      || Math.abs(model.payout_per_chip - normalization) > Math.max(1e-12, 1e-9 * Math.max(Math.abs(model.payout_per_chip), Math.abs(normalization)))) return false;
    return true;
  } catch {
    return false;
  }
}
