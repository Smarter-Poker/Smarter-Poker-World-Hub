import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPioV31Question, reconstructPioV31Preflop } from '../src/lib/training/pioV31Question.mjs';
import { PIO_V31_ARTIFACT_SCHEMA, PIO_V31_COMBO_ORDER, PIO_V31_NODE_SCHEMA, PIO_V31_PUBLIC_STATE_SCHEMA, pioV31ComboIndex, readPioV31Spot } from '../src/lib/training/pioV31Spot.mjs';
import { PIO_V31_VERIFIED_ICM_MODELS } from '../src/lib/training/pioV31IcmModels.mjs';
import { attachRecordedPioTableFixture, sealPioV31Fixture } from '../tests/helpers/pioV31RecordedTableFixture.mjs';

const HOLDING = ['Kc', '6c'];
const STARTS = { UTG: 1200, 'UTG+1': 1400, MP: 1600, 'MP+1': 1800, HJ: 2600, CO: 3000, BTN: 2225, SB: 1900, BB: 2325 };
const vector = (value) => {
  const values = new Array(1326).fill(0);
  values[pioV31ComboIndex(HOLDING)] = value;
  return values;
};

// Authored synthetic node and explicit whole-table state for protocol tests.
// These numbers are not a production solve, editorial approval or admission.
function fixture({ mutate = () => {}, starts = STARTS } = {}) {
  const state = {
    schema: PIO_V31_PUBLIC_STATE_SCHEMA, stack_semantics: 'solver-effective-behind-at-root',
    node: 'r:0:c', board: 'Ks5d4c', root_board: 'Ks5d4c', street: 'flop', table_size: 9,
    positions: ['BB', 'BTN'], acting_solver_player: 1, chips_per_bb: 100,
    pot_chips: 600, root_pot_chips: 600, to_call_chips: 0,
    remaining_chips: [2000, 2000], root_behind_chips: [2000, 2000],
    total_spent_chips: [0, 0], contributions_chips: [0, 0],
    utility: { objective: 'chip_ev', utility_context: 'chip_ev', rake: [0, 0], icm_model: null },
    public_history: [{ street: 'flop', position: 'BB', solver_player: 0, family: 'check', target_chips: 0 }],
  };
  const node = {
    schema: PIO_V31_NODE_SCHEMA, node: state.node, complete_public_state: state,
    node_context: { board: state.board, street: state.street, pot_type: 'srp', objective: 'chip_ev', table_size: 9, hero_position: 'BTN', opponent_position: 'BB' },
    line_proof: { hero_solver_player: 1, preflop_aggressor_solver_player: 1,
      preflop_line: { pot_type: 'srp', opener: 'BTN', open_chips: 225, caller: 'BB', ante_chips: 100 } },
    action_specs: { c: { family: 'check', all_in: false }, b200: { family: 'bet', all_in: false }, b500: { family: 'bet', all_in: false }, b2000: { family: 'bet', all_in: true } },
    frequencies: { c: vector(0.1), b200: vector(0.2), b500: vector(0.6), b2000: vector(0.1) },
    action_evs_bb: { c: vector(0.5), b200: vector(0.7), b500: vector(1), b2000: vector(0.8) },
    policy_evs_bb: vector(0.87), solver_ranges: { OOP: vector(1), IP: vector(1) },
  };
  const row = {
    id: '1b0e5a77-0000-5000-8000-000000000009',
    scenario_hash: 'v31:training-wave5-pio380-20261202:recorded-table-fixture:flop:fixture',
    game_type: 'gto_v31_training_mtt', stack_depth: 20, street: 'flop', quality_status: 'validated',
    solver_version: '3.8.0', solver_binary_checksum: 'a'.repeat(64), machine_id: 'M1',
    pipeline_commit: 'b'.repeat(40), manifest_version: 'test-only', manifest_checksum: 'c'.repeat(64),
    audited_at: '2026-12-09T12:00:00.000Z',
    strategy_matrix_v2: { schema: PIO_V31_ARTIFACT_SCHEMA, combo_order: PIO_V31_COMBO_ORDER, nodes: [node] },
  };
  mutate(row, node, state);
  return attachRecordedPioTableFixture(row, { starts });
}

const build = (row) => buildPioV31Question(row, HOLDING, { gameId: 'mtt-019' });
const seat = (built, position) => built.policy.key.stackVector.find((entry) => entry.position === position);

test('a legacy effective-stack tree cannot manufacture complete real seats', () => {
  const row = fixture();
  delete row.strategy_matrix_v2.nodes[0].line_proof.table_start;
  sealPioV31Fixture(row);
  assert.equal(reconstructPioV31Preflop(readPioV31Spot(row)).startChipsBySeat, undefined);
  assert.deepEqual(build(row), { ok: false, reason: 'recorded_table_start_missing' });
});

test('recorded distinct stacks preserve all four solver choices and charge the active BB ante once', () => {
  const built = build(fixture());
  assert.equal(built.ok, true, built.reason);
  assert.equal(built.question.options.length, 4);
  assert.equal(built.policy.key.blinds.bigBlindAnte, 100);
  assert.equal(built.question.scenario.ante, 1);
  assert.equal(seat(built, 'BB').stackChips, 2325);
  assert.equal(seat(built, 'BB').committedChips, 325);
  assert.equal(seat(built, 'BTN').committedChips, 225);
  assert.equal(seat(built, 'SB').committedChips, 50);
  assert.equal(seat(built, 'CO').stackChips, 3000);
  assert.equal(new Set(built.policy.key.stackVector.map((entry) => entry.stackChips)).size, 9);
  assert.equal(built.policy.key.stackVector.reduce((sum, entry) => sum + entry.committedChips, 0), 600);
  assert.equal(built.question.scenario.heroStack, 20);
  assert.equal(built.question.scenario.villainStack, 20);
});

test('injected table metadata or changed scenario cannot reuse an old source checksum', () => {
  for (const mutate of [
    (row) => { row.strategy_matrix_v2.nodes[0].line_proof.table_start.seats[0].starting_chips += 100; },
    (row) => { row.scenario_hash += '-changed'; },
  ]) {
    const row = fixture();
    mutate(row);
    assert.equal(build(row).reason, 'source_artifact_checksum_mismatch');
  }
});

test('missing, duplicate, fractional and inconsistent table evidence is refused after digest verification', () => {
  for (const mutate of [
    (proof) => proof.seats.pop(),
    (proof) => { proof.seats[0].position = proof.seats[1].position; },
    (proof) => { proof.seats[0].starting_chips = 100.5; },
    (proof) => { proof.big_blind_ante_chips = 0; },
  ]) {
    const row = fixture();
    mutate(row.strategy_matrix_v2.nodes[0].line_proof.table_start);
    sealPioV31Fixture(row);
    assert.equal(build(row).reason, 'recorded_table_start_invalid');
  }
  const insufficient = fixture({ starts: { ...STARTS, BB: 300 } });
  assert.equal(build(insufficient).reason, 'recorded_preflop_payments_invalid');
  const wrongEffective = fixture({ starts: { ...STARTS, BB: 4325, BTN: 3225 } });
  assert.equal(build(wrongEffective).reason, 'recorded_stacks_do_not_match_solver_effective_stack');
});

test('a folded BB keeps both its blind and dead ante, and a deep villain shows its real balance', () => {
  const row = fixture({ starts: { ...STARTS, CO: 3225 }, mutate: (_row, node, state) => {
    state.positions = ['CO', 'BTN'];
    state.root_pot_chips = state.pot_chips = 700;
    state.public_history[0].position = 'CO';
    node.node_context.opponent_position = 'CO';
    node.line_proof.preflop_aggressor_solver_player = 0;
    node.line_proof.preflop_line = { pot_type: 'srp', opener: 'CO', open_chips: 225, caller: 'BTN', ante_chips: 100 };
  } });
  const built = build(row);
  assert.equal(built.ok, true, built.reason);
  assert.equal(seat(built, 'BB').active, false);
  assert.equal(seat(built, 'BB').committedChips, 200);
  assert.equal(built.question.scenario.villainStack, 30);
  assert.equal(built.question.scenario.heroStack, 20);
  assert.equal(seat(built, 'CO').stackChips - seat(built, 'CO').committedChips, 3000);
});

test('a folded squeeze caller retains its full earlier call in the canonical commitments', () => {
  const row = fixture({ starts: { ...STARTS, HJ: 2900, BB: 3000, CO: 3400 }, mutate: (source, node, state) => {
    source.scenario_hash = 'v31:training-wave6-pio380-20261202:squeeze-fixture:flop:fixture';
    state.positions = ['BB', 'HJ'];
    state.root_pot_chips = state.pot_chips = 2200;
    node.node_context.pot_type = 'squeeze';
    node.node_context.hero_position = 'HJ';
    node.line_proof.preflop_aggressor_solver_player = 0;
    node.line_proof.preflop_line = { pot_type: 'squeeze', opener: 'HJ', open_chips: 250, flat_caller: 'CO', three_bettor: 'BB', three_bet_chips: 900, caller: 'HJ', ante_chips: 100 };
  } });
  const built = build(row);
  assert.equal(built.ok, true, built.reason);
  assert.equal(seat(built, 'CO').active, false);
  assert.equal(seat(built, 'CO').committedChips, 250);
  assert.equal(seat(built, 'BB').committedChips, 1000);
  assert.equal(built.policy.key.stackVector.reduce((sum, entry) => sum + entry.committedChips, 0), 2200);
});

test('the checksum-bound ICM mapping reconciles real pre-hand stacks to the verified root snapshot', () => {
  const snapshot = PIO_V31_VERIFIED_ICM_MODELS['authored.wave9.mtt.bubble.30bb'];
  const row = fixture({ starts: null, mutate: (source, node, state) => {
    source.scenario_hash = 'v31:training-wave9-pio380-20261202:icm-table-fixture:flop:fixture';
    source.game_type = 'gto_v31_training_mtt_icm';
    state.table_size = node.node_context.table_size = 4;
    state.root_pot_chips = state.pot_chips = 550;
    state.root_behind_chips = state.remaining_chips = [3000, 3000];
    node.node_context.objective = state.utility.objective = 'icm';
    state.utility.icm_model = { model_id: snapshot.modelId, source_snapshot_checksum: snapshot.sourceSnapshotChecksum, oop_stack_chips: 3000, ip_stack_chips: 3000, root_pot_chips: 550 };
    node.line_proof.preflop_line.open_chips = 200;
    for (const field of ['action_specs', 'frequencies', 'action_evs_bb']) {
      node[field].b3000 = node[field].b2000;
      delete node[field].b2000;
    }
  } });
  const built = build(row);
  assert.equal(built.ok, true, built.reason);
  assert.deepEqual(built.policy.key.stackVector.map((entry) => entry.stackChips), [4200, 3200, 1450, 3300]);
  assert.equal(built.policy.key.blinds.bigBlindAnte, 100);
  const tampered = structuredClone(row);
  tampered.strategy_matrix_v2.nodes[0].line_proof.table_start.seats[0].starting_chips += 1;
  sealPioV31Fixture(tampered);
  assert.equal(build(tampered).reason, 'recorded_stacks_do_not_match_icm_snapshot');
});

test('inconsistent postflop payments and an effective-cap all-in on a deeper actual stack fail closed', () => {
  const row = fixture();
  row.strategy_matrix_v2.nodes[0].complete_public_state.total_spent_chips = [1, 0];
  sealPioV31Fixture(row);
  assert.equal(build(row).reason, 'recorded_postflop_payments_invalid');
  const deepHero = fixture({ starts: { ...STARTS, BTN: 3225 } });
  assert.equal(build(deepHero).reason, 'solver_effective_all_in_not_actual_stack');
});
