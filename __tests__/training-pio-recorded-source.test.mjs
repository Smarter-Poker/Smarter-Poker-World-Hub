import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { buildPioV31Question, reconstructPioV31Preflop } from '../src/lib/training/pioV31Question.mjs';
import { readPioV31Spot, PIO_V31_ARTIFACT_SCHEMA, PIO_V31_COMBO_ORDER } from '../src/lib/training/pioV31Spot.mjs';
import { recordedPioV31SourceIsConsistent } from '../src/lib/training/pioV31RecordedSource.mjs';
import { sealPioV31Fixture } from '../tests/helpers/pioV31RecordedTableFixture.mjs';

// The actual Python compiler, manifest validator and exporter run here. Their
// Pio responses are explicitly synthetic transcripts, not a licensed solve.
// No fixture is admitted, added to the trusted registry or editorially approved.
const generated = spawnSync(process.env.PYTHON_BIN || 'python3', [
  '-B', 'scripts/horse-solver-v31/test_compile_inputs.py', '--export-recorded-fixtures',
], { cwd: new URL('../', import.meta.url), encoding: 'utf8', timeout: 120_000, maxBuffer: 4 * 1024 * 1024 });
assert.equal(generated.status, 0, `${generated.stdout}\n${generated.stderr}`);
const fixtures = JSON.parse(generated.stdout);

function rowFor(kind) {
  const fixture = fixtures[kind];
  const icm = fixture.scenario.objective === 'icm';
  return sealPioV31Fixture({
    id: '1b0e5a77-0000-5000-8000-000000000010',
    // An existing dataset/family is used solely to exercise its unchanged
    // materializer gate. It does not add a dataset or approve this fixture.
    scenario_hash: 'v31:horse-v31-public215-independent-20261030-r7-corrected-r1:synthetic-compiler-fixture:flop:fixture',
    game_type: icm ? 'gto_v31_tourney_icm' : 'gto_v31_tourney_ev',
    stack_depth: fixture.scenario.depth_bucket, street: 'flop', quality_status: 'validated',
    solver_version: '3.8.0', solver_binary_checksum: fixture.manifest.solver_binary_checksum,
    machine_id: 'M1', pipeline_commit: fixture.producer_revision,
    manifest_version: fixture.manifest.manifest_version, manifest_checksum: fixture.manifest_checksum,
    audited_at: '2026-12-09T21:00:00.000Z',
    strategy_matrix_v2: { schema: PIO_V31_ARTIFACT_SCHEMA, combo_order: PIO_V31_COMBO_ORDER,
      nodes: [structuredClone(fixture.node)] },
  });
}

test('actual Python v2 exports pass JS replay with the authored five-seat 6 BB pot and one BB ante', () => {
  const fixture = fixtures.chip;
  assert.equal(fixture.fixture_only, true);
  assert.equal(fixture.licensed_solve, false);
  assert.equal(fixture.approved, false);
  const row = rowFor('chip');
  assert.equal(recordedPioV31SourceIsConsistent(fixture.node), true);
  const read = readPioV31Spot(row);
  assert.equal(read.ok, true, read.reason);
  const line = reconstructPioV31Preflop(read);
  assert.equal(line.ok, true, line.reason);
  assert.equal(read.spot.rootPotBb, 6);
  assert.equal(line.anteChips / line.chipsPerBb, 1);
  assert.equal(line.raiseChips / line.chipsPerBb, 2.25);
  assert.equal(row.strategy_matrix_v2.nodes[0].line_proof.manifest_checksum, fixture.manifest_checksum);
  // No new table size is silently admitted to an old dataset family.
  assert.equal(buildPioV31Question(row, ['2c', '2d'], { gameId: 'mtt-019' }).reason, 'table_size_not_servable_for_dataset');
});

test('an existing six-seat family materializes actual Python four-action output and recorded stacks', () => {
  const result = buildPioV31Question(rowFor('chip_six'), ['2c', '2d'], { gameId: 'mtt-019' });
  assert.equal(result.ok, true, result.reason);
  assert.equal(result.question.options.length, 4);
  assert.equal(result.question.scenario.ante, 1);
  assert.equal(result.question.scenario.pot, 6);
  const seats = Object.fromEntries(result.policy.key.stackVector.map((seat) => [seat.position, seat]));
  assert.equal(seats.BTN.stackBb, 22.25);
  assert.equal(seats.BB.stackBb, 23.25);
  assert.equal(seats.BB.committedChips, 13);
  assert.equal(seats.SB.committedChips, 2);
  assert.equal(new Set(Object.values(seats).map((seat) => seat.stackChips)).size, 6);
  assert.equal(Object.values(seats).reduce((total, seat) => total + seat.committedChips, 0), 24);
});

test('embedded ICM integrity does not replace the independent trusted model registry', () => {
  const unknown = rowFor('icm');
  assert.equal(recordedPioV31SourceIsConsistent(unknown.strategy_matrix_v2.nodes[0]), true);
  const read = readPioV31Spot(unknown);
  assert.equal(read.ok, true, read.reason);
  assert.equal(read.spot.icmSnapshot, null);
  assert.deepEqual(read.spot.servingBlockers, ['icm_payouts_and_field_stacks_not_in_row']);
  assert.equal(buildPioV31Question(unknown, ['2c', '2d'], { gameId: 'mtt-001' }).reason, 'blocked_icm_payouts_and_field_stacks_not_in_row');
  const known = rowFor('trusted_icm');
  const verified = readPioV31Spot(known);
  assert.equal(verified.ok, true, verified.reason);
  assert.equal(verified.spot.icmSnapshot.sourceSnapshotChecksum, '9cfb4bb5d1c4acb976ad6a94b95d1f24273109fd571ed7e9d8d17a0c0e7bb321');
  const built = buildPioV31Question(known, ['2c', '2d'], { gameId: 'mtt-001' });
  assert.equal(built.ok, true, built.reason);
  assert.equal(built.policy.key.blinds.bigBlindAnte, 10);
  assert.equal(built.question.options.length, 4);
});

test('v2 rejects partial records, unsafe or repeated stacks, invalid action order and changed accounting', () => {
  const mutations = [
    (node) => { delete node.line_proof.table_start; },
    (node) => { node.line_proof.extra = true; },
    (node) => { node.line_proof.table_start.seats.pop(); },
    (node) => { node.line_proof.table_start.seats[0].position = 'BB'; },
    (node) => { node.line_proof.table_start.seats[0].starting_chips = node.line_proof.table_start.seats[1].starting_chips; },
    (node) => { node.line_proof.table_start.seats[0].starting_chips = 1e16; },
    (node) => { node.line_proof.table_start.seats[3].starting_chips = 2; },
    (node) => { node.line_proof.table_start.big_blind_ante_chips = 0; },
    (node) => { node.line_proof.preflop_line.ante_chips = 0; },
    (node) => { node.line_proof.preflop_line.open_chips = 7; },
    (node) => { Object.assign(node.line_proof.preflop_line, { opener: 'BB', caller: 'BTN' }); },
    (node) => { node.line_proof.preflop_aggressor_solver_player = false; },
    (node) => { node.complete_public_state.root_pot_chips -= 4; },
    (node) => { node.complete_public_state.root_behind_chips = [79, 79]; },
    (node) => { node.line_proof.icm_source_snapshot = {}; },
    (node) => { node.line_proof.manifest_checksum = 'f'.repeat(64); },
    (node) => { node.complete_public_state.table_size = 8; },
  ];
  for (const mutate of mutations) {
    const row = rowFor('chip');
    mutate(row.strategy_matrix_v2.nodes[0]);
    sealPioV31Fixture(row);
    assert.equal(readPioV31Spot(row).reason, 'recorded_source_inconsistent');
  }
});

test('v2 checks strict raw snapshot bytes, source hash, every field index and payout normalization', () => {
  const mutations = [
    (node) => { node.line_proof.icm_source_snapshot.checksum = 'f'.repeat(64); },
    (node) => { node.line_proof.icm_source_snapshot.base64 += '\n'; },
    (node) => { node.line_proof.table_start.seats[0].icm_field_index = 0; },
    (node) => { node.line_proof.table_start.seats[0].starting_chips++; },
    (node) => { node.complete_public_state.utility.icm_model.payout_per_chip *= 2; },
    (node) => { node.complete_public_state.utility.icm_model.source_snapshot_checksum = 'f'.repeat(64); },
  ];
  const original = Buffer.from(fixtures.trusted_icm.node.line_proof.icm_source_snapshot.base64, 'base64');
  const duplicate = original.toString('utf8').replace('"utility_unit": "payout"', '"utility_unit": "payout", "utility_unit": "payout"');
  for (const bytes of [Buffer.from(duplicate), Buffer.from([0xff]), Buffer.alloc(65537, 32)]) {
    mutations.push((node) => {
      const hash = createHash('sha256').update(bytes).digest('hex');
      node.line_proof.icm_source_snapshot = { base64: bytes.toString('base64'), checksum: hash };
      node.complete_public_state.utility.icm_model.source_snapshot_checksum = hash;
    });
  }
  for (const mutate of mutations) {
    const row = rowFor('trusted_icm');
    mutate(row.strategy_matrix_v2.nodes[0]);
    sealPioV31Fixture(row);
    assert.equal(readPioV31Spot(row).reason, 'recorded_source_inconsistent');
  }
});

test('valid changes still cannot reuse the source checksum or introduce a new dataset', () => {
  const row = rowFor('chip_six');
  row.strategy_matrix_v2.nodes[0].line_proof.table_start.seats[0].starting_chips++;
  assert.equal(readPioV31Spot(row).ok, true);
  assert.equal(buildPioV31Question(row, ['2c', '2d'], { gameId: 'mtt-019' }).reason, 'source_artifact_checksum_mismatch');
  const unadmitted = rowFor('chip_six');
  unadmitted.scenario_hash = 'v31:unapproved-fixture:source:flop:test';
  sealPioV31Fixture(unadmitted);
  assert.equal(buildPioV31Question(unadmitted, ['2c', '2d']).reason, 'dataset_not_servable');
});
