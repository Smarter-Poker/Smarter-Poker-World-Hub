import assert from 'node:assert/strict';
import test from 'node:test';

import {
  PIO_V31_ARTIFACT_SCHEMA,
  PIO_V31_COMBO_COUNT,
  PIO_V31_COMBO_ORDER,
  PIO_V31_NODE_SCHEMA,
  PIO_V31_PUBLIC_STATE_SCHEMA,
  gradePioV31Action,
  parsePioV31Board,
  pioV31AnswerForHolding,
  pioV31ComboIndex,
  readPioV31Spot,
} from '../src/lib/training/pioV31Spot.mjs';
import { V2_COMBO_ORDER } from '../src/utils/v2Matrix.js';

// Shape copied from a production r8 turn row (UTG bets 3.9 bb into 7.8 bb,
// HJ to act); the per-combo numbers are synthetic fixtures.
const HERO = ['Ah', 'Kh'];
const OUT_OF_RANGE = ['7c', '2d'];

function vector(fill, overrides = {}) {
  const values = new Array(PIO_V31_COMBO_COUNT).fill(fill);
  for (const [index, value] of Object.entries(overrides)) values[Number(index)] = value;
  return values;
}

function fixtureRow(mutate = () => {}) {
  const hero = pioV31ComboIndex(HERO);
  const node = {
    node: 'r:0:c:c:Kd:b390',
    schema: PIO_V31_NODE_SCHEMA,
    node_context: {
      board: '6h9sQdKd', street: 'turn', pot_type: 'srp', objective: 'cash_ev',
      hero_position: 'HJ', opponent_position: 'UTG',
    },
    complete_public_state: {
      node: 'r:0:c:c:Kd:b390', board: '6h9sQdKd', root_board: '6h9sQd',
      schema: PIO_V31_PUBLIC_STATE_SCHEMA, street: 'turn', table_size: 6,
      utility: { objective: 'cash_ev', utility_context: 'cash_ev', icm_model: null },
      positions: ['UTG', 'HJ'], acting_solver_player: 1, chips_per_bb: 100,
      pot_chips: 1170, root_pot_chips: 780, to_call_chips: 390,
      remaining_chips: [7610, 8000], stack_semantics: 'solver-effective-behind-at-root',
      public_history: [
        { family: 'check', street: 'flop', position: 'UTG', target_chips: 0 },
        { family: 'check', street: 'flop', position: 'HJ', target_chips: 0 },
        { family: 'bet', street: 'turn', position: 'UTG', target_chips: 390 },
      ],
    },
    action_specs: {
      c: { family: 'call', all_in: false },
      f: { family: 'fold', all_in: false },
      b1170: { family: 'raise', all_in: false },
    },
    frequencies: {
      c: vector(0, { [hero]: 0.75 }),
      f: vector(0),
      b1170: vector(0, { [hero]: 0.25 }),
    },
    action_evs_bb: {
      c: vector(null, { [hero]: 2.3 }),
      f: vector(null, { [hero]: 0 }),
      b1170: vector(null, { [hero]: 2.28 }),
    },
    policy_evs_bb: vector(null, { [hero]: 2.295 }),
    solver_ranges: { OOP: vector(0), IP: vector(0, { [hero]: 1 }) },
    line_proof: { hero_solver_player: 1 },
  };
  const row = {
    id: 'fixture', scenario_hash: 'v31:fixture', game_type: 'gto_v31_cash',
    street: 'turn', quality_status: 'validated',
    strategy_matrix_v2: {
      schema: PIO_V31_ARTIFACT_SCHEMA, combo_order: PIO_V31_COMBO_ORDER, nodes: [node],
    },
  };
  mutate(row, node);
  return row;
}

test('the V31 combo order is the order Training already binds vectors to', () => {
  assert.equal(PIO_V31_COMBO_ORDER, V2_COMBO_ORDER);
  assert.equal(pioV31ComboIndex(['2c', '2d']), 0);
  assert.equal(pioV31ComboIndex(['As', 'Ah']), 1325);
  assert.equal(pioV31ComboIndex(['Ah', 'As']), 1325);
  assert.equal(pioV31ComboIndex(['Ah', 'Ah']), null);
  assert.deepEqual(parsePioV31Board('6h9sQdKd'), ['6h', '9s', 'Qd', 'Kd']);
  assert.equal(parsePioV31Board('6h6h9s'), null);
});

test('a row is read as one exact node on one concrete board', () => {
  const read = readPioV31Spot(fixtureRow());
  assert.equal(read.ok, true);
  const { spot } = read;
  assert.deepEqual(spot.board, ['6h', '9s', 'Qd', 'Kd']);
  assert.equal(spot.heroPosition, 'HJ');
  assert.equal(spot.villainPosition, 'UTG');
  assert.equal(spot.heroIsInPosition, true);
  assert.equal(spot.potBb, 11.7);
  assert.equal(spot.toCallBb, 3.9);
  assert.equal(spot.heroBehindBb, 80);
  assert.equal(spot.villainBehindBb, 76.1);
  assert.equal(spot.evUnit, 'bb');
  assert.equal(spot.publicHistory.length, 3);
  assert.deepEqual(spot.actions.map((action) => action.code), ['c', 'f', 'b1170']);
  assert.equal(spot.actions[2].streetTotalBb, 11.7);
});

test('a single-raised cash node is servable; limped pots and ICM say exactly why not', () => {
  const cash = readPioV31Spot(fixtureRow()).spot.servingBlockers;
  assert.deepEqual(cash, []);
  const limped = readPioV31Spot(fixtureRow((row, node) => {
    node.node_context.pot_type = 'limped';
  })).spot.servingBlockers;
  assert.deepEqual(limped, ['preflop_line_not_reconstructible']);
  const icm = readPioV31Spot(fixtureRow((row, node) => {
    node.node_context.objective = 'icm';
    node.complete_public_state.utility.objective = 'icm';
    node.complete_public_state.utility.icm_model = { model_id: 'authored.mtt.bubble.srp.20' };
  })).spot;
  assert.equal(icm.evUnit, 'bb_equivalent_payout_equity');
  assert.ok(icm.servingBlockers.includes('icm_payouts_and_field_stacks_not_in_row'));

  // A verified ICM snapshot whose SHA-256 checksum, stacks and root pot match
  // the registered snapshot clears the blocker and exposes payouts and field stacks.
  const verifiedIcm = readPioV31Spot(fixtureRow((row, node) => {
    node.node_context.objective = 'icm';
    node.complete_public_state.root_pot_chips = 500;
    node.complete_public_state.pot_chips = 890;
    node.complete_public_state.root_behind_chips = [2000, 2000];
    node.complete_public_state.utility.objective = 'icm';
    node.complete_public_state.utility.icm_model = {
      model_id: 'authored.mtt.bubble.srp.20',
      oop_stack_chips: 2000,
      ip_stack_chips: 2000,
      root_pot_chips: 500,
      source_snapshot_checksum: '6affb2fe111a9d3855e30e57c5d6e6f22f316e568b2849c196859a6dfecb0410',
    };
  })).spot;
  assert.deepEqual(verifiedIcm.servingBlockers, []);
  assert.deepEqual([...verifiedIcm.icmSnapshot.payouts], [43.12, 24.76, 17.9, 14.22]);
  assert.equal(verifiedIcm.icmSnapshot.playersRemaining, 5);
});

test('the answer is the solver output for the exact holding', () => {
  const answer = pioV31AnswerForHolding(readPioV31Spot(fixtureRow()), HERO);
  assert.equal(answer.ok, true);
  assert.equal(answer.bestEvBb, 2.3);
  assert.equal(answer.toleranceBb, 0.05);
  const byCode = Object.fromEntries(answer.actions.map((action) => [action.code, action]));
  assert.equal(byCode.c.frequency, 0.75);
  assert.equal(byCode.c.evLossBb, 0);
  assert.ok(Math.abs(byCode.b1170.evLossBb - 0.02) < 1e-9);
  assert.equal(byCode.b1170.accepted, true);
  assert.equal(byCode.f.evLossBb, 2.3);
  assert.equal(byCode.f.accepted, false);
});

test('grading is by EV loss in big blinds against the best action', () => {
  const answer = pioV31AnswerForHolding(readPioV31Spot(fixtureRow()), HERO);
  assert.equal(gradePioV31Action(answer, 'c').correct, true);
  assert.equal(gradePioV31Action(answer, 'b1170').correct, true);
  const fold = gradePioV31Action(answer, 'f');
  assert.equal(fold.correct, false);
  assert.equal(fold.evLossBb, 2.3);
  assert.deepEqual(fold.bestActions, ['c']);
  assert.equal(gradePioV31Action(answer, 'b999').ok, false);
});

test('the tolerance scales with the root pot above the 0.05 bb floor', () => {
  const read = readPioV31Spot(fixtureRow((row, node) => {
    node.complete_public_state.root_pot_chips = 4500;
    node.complete_public_state.pot_chips = 4890;
  }));
  assert.equal(pioV31AnswerForHolding(read, HERO).toleranceBb, 0.225);
});

test('a holding the solver does not reach, or that the board blocks, has no answer', () => {
  const read = readPioV31Spot(fixtureRow());
  assert.equal(pioV31AnswerForHolding(read, OUT_OF_RANGE).reason, 'holding_not_in_solver_range');
  assert.equal(pioV31AnswerForHolding(read, ['Kd', 'Ks']).reason, 'holding_blocked_by_board');
  assert.equal(pioV31AnswerForHolding(read, ['Ah']).reason, 'holding_invalid');
});

test('numbers that do not reconcile fail closed', () => {
  const hero = pioV31ComboIndex(HERO);
  const badSum = readPioV31Spot(fixtureRow((row, node) => { node.frequencies.c[hero] = 0.5; }));
  assert.equal(pioV31AnswerForHolding(badSum, HERO).reason, 'frequencies_do_not_sum_to_one');
  const badPolicy = readPioV31Spot(fixtureRow((row, node) => { node.policy_evs_bb[hero] = 1; }));
  assert.equal(pioV31AnswerForHolding(badPolicy, HERO).reason, 'policy_ev_does_not_reconcile');
  const missingEv = readPioV31Spot(fixtureRow((row, node) => { node.action_evs_bb.f[hero] = null; }));
  assert.equal(pioV31AnswerForHolding(missingEv, HERO).reason, 'holding_values_missing');
});

test('a row that does not state its own spot is refused', () => {
  const cases = [
    ['row_not_validated', (row) => { row.quality_status = 'rejected'; }],
    ['not_a_v31_artifact', (row) => { row.strategy_matrix_v2.schema = 'other'; }],
    ['combo_order_unrecognised', (row) => { row.strategy_matrix_v2.combo_order = 'pio'; }],
    ['row_is_not_exactly_one_node', (row, node) => { row.strategy_matrix_v2.nodes = [node, node]; }],
    ['node_schema_unsupported', (row, node) => { node.schema = 'smarter-poker.pio-policy.v3'; }],
    ['public_state_missing', (row, node) => { delete node.complete_public_state; }],
    ['board_inconsistent', (row, node) => { node.node_context.board = '6h9sQdKc'; }],
    ['street_inconsistent', (row) => { row.street = 'river'; }],
    ['hero_position_inconsistent', (row, node) => { node.node_context.hero_position = 'UTG'; }],
    ['line_proof_inconsistent', (row, node) => { node.line_proof.hero_solver_player = 0; }],
    ['objective_invalid', (row, node) => { node.node_context.objective = 'icm'; }],
    ['action_set_inconsistent', (row, node) => { delete node.action_evs_bb.f; }],
    ['vector_length_invalid', (row, node) => { node.frequencies.c = node.frequencies.c.slice(1); }],
    ['hero_range_missing', (row, node) => { delete node.solver_ranges.IP; }],
  ];
  assert.ok(cases.length > 0);
  for (const [reason, mutate] of cases) {
    assert.deepEqual(readPioV31Spot(fixtureRow(mutate)), { ok: false, reason }, reason);
  }
});
