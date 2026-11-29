// A manifest that declares `serving_context_schema` makes each V31 artifact
// carry a `serving_context` beside its certified v4 node: the authored preflop
// line, both root ranges, the achieved solve quality and, for ICM, the payouts
// and every stack. The gateway checks the context against the node it travels
// with, splits it off, records it, and sends the exact v4 artifact to the
// unchanged ingest call. These artifacts are built by the real Python worker
// (scripts/horse-solver-v31/test_serving_context.py --emit-artifacts), so the
// exporter and the validator are proven against each other, not against a
// hand-written fixture.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  V31_SERVING_CONTEXT_SCHEMA,
  v31ServingContextIsValid,
  v31SplitServingArtifact,
} from '../src/lib/horses/solverV31IngressAuth.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROUTE = fs.readFileSync(path.join(ROOT, 'pages/api/internal/horse-solver-v31.js'), 'utf8');
const emitted = spawnSync('python3', [path.join(ROOT, 'scripts/horse-solver-v31/test_serving_context.py'), '--emit-artifacts'],
  { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const available = emitted.status === 0;
const fixture = available ? JSON.parse(emitted.stdout) : null;
const skip = available ? false : `python3 worker fixture unavailable: ${(emitted.stderr || emitted.error?.message || '').slice(0, 200)}`;

const clone = (value) => JSON.parse(JSON.stringify(value));
const check = (artifact, provenance = fixture.provenance) => {
  const { artifact: v4, servingContext } = v31SplitServingArtifact(artifact);
  return v31ServingContextIsValid(servingContext, v4, provenance);
};

test('the worker\'s cash and ICM artifacts pass the gateway check and split into the exact v4 artifact', { skip }, () => {
  for (const name of ['cash', 'icm']) {
    const { artifact, servingContext } = v31SplitServingArtifact(fixture[name]);
    assert.equal(servingContext.schema, V31_SERVING_CONTEXT_SCHEMA);
    assert.deepEqual(Object.keys(artifact).sort(),
      ['game_family', 'id', 'scenario_hash', 'solved_at', 'stack_depth', 'strategy_matrix_v2', 'street']);
    assert.equal(artifact.strategy_matrix_v2.nodes[0].schema, 'smarter-poker.pio-policy.v4');
    assert.equal(Object.prototype.hasOwnProperty.call(fixture[name], 'serving_context'), true, 'the input is not mutated');
    assert.equal(v31ServingContextIsValid(servingContext, artifact, fixture.provenance), true, name);
  }
  assert.equal(fixture.cash.serving_context.icm, null);
  assert.deepEqual(fixture.icm.serving_context.icm.payouts, [50, 30, 20]);
  assert.deepEqual(fixture.icm.serving_context.icm.field_stacks_chips, [1000, 1400, 2600]);
});

test('an artifact without a serving context is untouched and takes the old path', { skip }, () => {
  const { artifact: v4 } = v31SplitServingArtifact(fixture.cash);
  const again = v31SplitServingArtifact(v4);
  assert.equal(again.servingContext, null);
  assert.equal(again.artifact, v4);
  assert.deepEqual(v31SplitServingArtifact(null), { artifact: null, servingContext: null });
});

test('a context that does not describe its own node is refused', { skip }, () => {
  const cases = {
    'unknown schema': (a) => { a.serving_context.schema = 'smarter-poker.pio-serving-context.v2'; },
    'extra key': (a) => { a.serving_context.note = 'x'; },
    'foreign manifest': (a) => { a.serving_context.manifest_checksum = 'f'.repeat(64); },
    'foreign target': (a) => { a.serving_context.target_id = 'other.target'; },
    'missing preflop line': (a) => { a.serving_context.preflop = null; },
    'line out of turn': (a) => { a.serving_context.preflop.actions.reverse(); },
    'line builds another pot': (a) => { a.serving_context.preflop.dead_ante_bb = 1; },
    'line for another table': (a) => { a.serving_context.preflop.table_size = 9; },
    'line leaves other seats': (a) => { a.serving_context.preflop.flop_players = { OOP: 'BB', IP: 'SB' }; },
    'raise without a size': (a) => { a.serving_context.preflop.actions[4] = { position: 'SB', action: 'raise', to_bb: null }; },
    'short range': (a) => { a.serving_context.root_ranges.OOP.weights.pop(); },
    'weight above one': (a) => { a.serving_context.root_ranges.IP.weights[5] = 1.5; },
    'empty range': (a) => { a.serving_context.root_ranges.IP.weights.fill(0); },
    'solver holds a hand the root range lacks': (a) => { a.serving_context.root_ranges.OOP.weights[0] = 0; a.serving_context.root_ranges.OOP.weights[1] = 1; },
    'foreign range bundle': (a) => { a.serving_context.root_ranges.range_bundle_checksum = 'a'.repeat(64); },
    'ranges on the wrong seats': (a) => { a.serving_context.root_ranges.OOP.position = 'BB'; },
    'no achieved exploitability': (a) => { a.serving_context.solve_quality = null; },
    'exploitability above the target': (a) => { a.serving_context.solve_quality.exploitability = 5; a.serving_context.solve_quality.exploitability_fraction_of_root_pot = 0.025; a.serving_context.solve_quality.exploitability_bb = 0.05; },
    'fraction that is not the measurement': (a) => { a.serving_context.solve_quality.exploitability_fraction_of_root_pot = 0; },
    'negative exploitability': (a) => { a.serving_context.solve_quality.exploitability = -1; },
    'cash solve with an ICM block': (a) => { a.serving_context.icm = clone(fixture.icm.serving_context.icm); },
  };
  for (const [name, edit] of Object.entries(cases)) {
    const artifact = clone(fixture.cash);
    edit(artifact);
    assert.equal(check(artifact), false, name);
  }
  assert.equal(check(fixture.cash, { ...fixture.provenance, manifest_checksum: 'e'.repeat(64) }), false, 'unsigned manifest');
  const { policy_export_schema: _dropped, ...legacy } = fixture.provenance;
  assert.equal(check(fixture.cash, legacy), false, 'a v3 dataset has no serving context');
});

test('an ICM context must match the payouts and stacks the node was solved with', { skip }, () => {
  const cases = {
    'no ICM block': (a) => { a.serving_context.icm = null; },
    'another model': (a) => { a.serving_context.icm.model_id = 'other'; },
    'another snapshot': (a) => { a.serving_context.icm.source_snapshot_checksum = 'a'.repeat(64); },
    'ascending payouts': (a) => { a.serving_context.icm.payouts = [20, 30, 50]; },
    'payouts that change the prize pool': (a) => { a.serving_context.icm.payouts = [60, 30, 20]; },
    'a stack the solve did not use': (a) => { a.serving_context.icm.field_stacks_chips[0] = 900; },
    'a missing third stack': (a) => { a.serving_context.icm.field_stacks_chips.pop(); },
    'the same seat twice': (a) => { a.serving_context.icm.ip_index = 0; },
    'chip units on an ICM solve': (a) => { a.serving_context.solve_quality.unit = 'chips'; },
  };
  for (const [name, edit] of Object.entries(cases)) {
    const artifact = clone(fixture.icm);
    edit(artifact);
    assert.equal(check(artifact), false, name);
  }
});

test('the route records the context first and ingests the exact v4 artifact through the unchanged call', () => {
  const helper = ROUTE.slice(ROUTE.indexOf('async function ingestSourceArtifact'), ROUTE.indexOf('class GatewayError'));
  assert.match(helper, /v31SplitServingArtifact\(payload\.artifact\)/);
  assert.match(helper, /if \(servingContext !== null\) \{\s+if \(!v31ServingContextIsValid\(servingContext, artifact, provenance\)\)/);
  const record = helper.indexOf("'fn_gto_v31_record_serving_context'");
  const ingest = helper.indexOf("'fn_gto_v31_ingest_source_artifact'");
  assert.ok(record > 0 && ingest > record, 'the context is recorded before any source row is written');
  assert.match(helper, /p_source_row_id: artifact\.id/);
  assert.match(helper, /p_artifact: artifact,/);
  // Both dispatchers (v2 and the dormant cell-contract v3 one) use the one helper,
  // and neither calls the ingest function directly any more.
  assert.equal(ROUTE.split('return ingestSourceArtifact(supabase, principal, payload, provenance);').length - 1, 2);
  assert.equal(ROUTE.split("'fn_gto_v31_ingest_source_artifact'").length - 1, 1);
  // The selection-authority check still runs on the full artifact before it.
  assert.equal(ROUTE.split("throw new GatewayError('Artifact selection authority is invalid', 409);").length - 1, 2);
});
