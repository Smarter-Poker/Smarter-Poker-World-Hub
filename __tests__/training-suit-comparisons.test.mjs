import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {
  SUIT_COMPARISON_COUNT, suitComparisonEvidence, buildSuitComparisonQuestion,
} from '../src/lib/training/suitComparison.mjs';

const sha = value => createHash('sha256').update(value).digest('hex');
const manifestHash = '2ae40229e43812a5759e3ae3bfe15a62b99be231dc583d134a29dc47ddc7a525';
const goldHash = 'e2f76aba8d94f5eef65fb6dbe80aa0bf9de7becab0604eecf76bcd5e5eec744c';
const cards = text => text.match(/../g);
const key = text => cards(text).sort().join('');
const close = (a,b) => assert.ok(Math.abs(a-b) < 1e-9, a+' != '+b);
function rawReplay(dir, cases) {
  function bytes(file, expected) {
    const value = readFileSync(dir + '/' + file, 'utf8');
    if (expected) assert.equal(sha(value), expected, file);
    return value;
  }
  const gold = JSON.parse(bytes('gold.json', goldHash));
  const manifest = JSON.parse(bytes('candidate4/manifests/training-80.json', manifestHash));
  const order = bytes('candidate4/'+manifest.source_combo_order_path, manifest.source_combo_order_checksum).trim().split(/\s+/);
  assert.equal(new Set(order.map(key)).size, 1326);
  const index = JSON.parse(bytes('diagnostics/index.json'));
  const mass = (file, hash) => bytes('candidate4/'+file, hash).trim().split(/\s+/).map(Number).map(Math.fround);
  return cases.flatMap(({sourceId, sourceChecksum, board, options}) => {
    const g = gold.find(row => row.id === sourceId);
    assert.equal(g.machine_id, 'M1');
    assert.equal(g.manifest_checksum, manifestHash);
    assert.equal(g.quality_status, 'validated');
    assert.equal(g.source_artifact_checksum, sourceChecksum);
    const n = g.strategy_matrix_v2.nodes[0];
    const state = n.complete_public_state;
    const s = manifest.scenarios.find(x => x.purpose === 'harvest' && x.flop_board === board);
    assert.equal(s.objective, 'cash_ev');
    assert.deepEqual(s.rake, [0, 0]);
    assert.equal(s.table_size, 6);
    assert.equal(s.effective_stack_chips, 8000);
    assert.equal(s.chips_per_bb, 100);
    assert.equal(n.source_combo_order_checksum, manifest.source_combo_order_checksum);
    assert.deepEqual(n.line_proof.table_start, s.table_start);
    assert.deepEqual(n.line_proof.preflop_line, s.preflop_line);
    assert.equal(state.board, board);
    assert.equal(state.pot_chips, s.pot_chips);
    assert.equal(s.pot_chips, 2*s.preflop_line.open_chips + (s.oop_position === 'BB' ? 50 : 100));
    assert.equal(state.node, 'r:0:c');
    assert.equal(state.acting_solver_player, 1);
    assert.deepEqual(state.positions, [s.oop_position, s.ip_position]);
    assert.deepEqual(state.public_history, [{family:'check', street:'flop', position:s.oop_position, target_chips:0, solver_player:0}]);
    const file = s.scenario_id + '.cbet.json';
    const d = JSON.parse(bytes('diagnostics/' + file));
    assert.equal(d.id, g.id);
    assert.equal(d.sourceHash, g.scenario_hash);
    const receipt = d.measurement.measurement;
    const pct = 100 * receipt.exploitability_chips / s.pot_chips;
    assert(pct >= 0 && pct <= 0.5);
    close(pct, receipt.exploitability_pct);
    close(receipt.exploitability_chips, index.find(x => x.id === sourceId).rawExploitabilityChips);
    const ip = mass(s.ip_range_path, s.ip_range_checksum);
    const oop = mass(s.oop_range_path, s.oop_range_checksum);
    assert.equal(ip.length, 1326);
    assert.equal(oop.length, 1326);
    return options.map(({holding, frequency}) => {
      const i = order.findIndex(c => key(c) === key(holding));
      const dealt = new Set(cards(board+holding));
      assert.equal(dealt.size, 5);
      assert(ip[i] > 0);
      close(ip[i], Math.fround(n.solver_ranges.IP[i]));
      let prior = 0, post = 0;
      for (const [j, pair] of order.entries()) {
        if (cards(pair).some(c => dealt.has(c))) continue;
        const weight = Math.fround(n.solver_ranges.OOP[j]);
        assert(weight >= 0 && weight <= oop[j]);
        prior += oop[j];
        post += weight;
      }
      const h = d.hands.find(x => x.index === i);
      assert.equal(key(h.holding), key(holding));
      close(ip[i], h.ipWeight);
      close(prior, h.oopCompatibleOnBoard);
      close(post, h.oopCompatibleAfterCheck);
      close(post/prior, h.checkGivenHoldingAndFlop);
      assert(post/prior >= 0.0001);
      assert.equal(n.frequencies.c[i], frequency);
      return {board, holding, frequency, i, prior, post, reach:post/prior, ip:ip[i], pct};
    });
  });
}

// Digest of the exact ordered projection independently replayed below.
// The private M1 matrices are never copied into the application. Hosted
// tests always bind the full result. To reproduce the numerical proof:
// node __tests__/training-suit-comparisons.test.mjs --m1-archive /path/to/mixed
const evidenceDigest = rows => sha(JSON.stringify(rows.map(
  ({ sourceId, sourceChecksum, board, contextQuestion, options }) =>
    [sourceId, sourceChecksum, board, contextQuestion, ...options.map(o => [o.holding, o.frequency])],
)));
const projectionHash = '2f002995f16816c9a9df528dbdddc8736686bb87dcbabf288d778afbfca63815';
const readBank = name => JSON.parse(readFileSync(
  new URL('../docs/training/reviews/2026-12-13-' + name + '.json', import.meta.url),
)).packets.map(p => p.question);

test('M1 comparison projection binds all 76 exact holdings, 34 boards and both tie controls', () => {
  assert.equal(SUIT_COMPARISON_COUNT, 38);
  const cases = Array.from({ length: 38 }, (_, i) => suitComparisonEvidence(i));
  assert.equal(evidenceDigest(cases), projectionHash);
  const existing = [...readBank('flop'), ...readBank('mixed-strategies')];
  const used = new Set(existing.map(q => key(q.boardCards.join('')) + key(q.heroCards.join(''))));
  const boards = new Set();
  const outcomes = [0, 0, 0, 0];
  for (const row of cases) {
    const source = existing.find(q => q.id === row.contextQuestion);
    assert.equal(source.gameId, 'cash-002');
    const artifact = source.solverPolicy.sourceArtifact;
    assert.equal(artifact.artifactId, row.sourceId);
    assert.equal(artifact.sourceArtifactChecksum, row.sourceChecksum);
    assert.equal(artifact.manifestChecksum, manifestHash);
    assert.equal(artifact.machineId, 'M1');
    assert.equal(source.boardCards.join(''), row.board);
    boards.add(key(row.board));
    assert.equal(row.options.length, 2);
    const [a,b] = row.options;
    const ranks = o => cards(o.holding).map(c => c[0]).sort().join('');
    assert.equal(ranks(a), ranks(b));
    for (const o of row.options) {
      assert.match(o.holding, /^(?:[2-9TJQKA][cdhs]){2}$/);
      assert.equal(new Set(cards(row.board + o.holding)).size, 5);
      const id = key(row.board) + key(o.holding);
      assert(!used.has(id), id);
      used.add(id);
      assert(o.frequency >= 0 && o.frequency <= 1);
    }
    if (a.frequency === b.frequency) assert([0, 1].includes(a.frequency));
    else assert(Math.abs(a.frequency - b.frequency) >= 0.48);
    outcomes[a.frequency > b.frequency ? 0 : a.frequency < b.frequency ? 1 : a.frequency ? 2 : 3]++;
  }
  assert.equal(boards.size, 34);
  assert.deepEqual(outcomes, [15, 15, 4, 4]);
});

if (process.argv[2] === "--m1-archive") {
  test('licensed M1 raw replay verifies both exact check frequencies and conditional path masses', () => {
    const rows = Array.from({ length: 38 }, (_, i) => suitComparisonEvidence(i));
    const evidence = rawReplay(process.argv[3], rows);
    assert.equal(evidence.length, 76);
    assert.equal(evidenceDigest(rows), projectionHash);
  });
}

test('every displayed comparison names the exact two holdings and grades by check frequency', () => {
  const labels = ['A Checks More Often', 'B Checks More Often', 'Both Check Equally Often Above Zero', 'Neither Ever Checks'];
  const contexts = readBank('flop');
  for (let slot = 0; slot < 38; slot++) {
    const row = suitComparisonEvidence(slot);
    const q = buildSuitComparisonQuestion(slot);
    const [a,b] = row.options;
    const text = value => cards(value).join(' ');
    assert.equal(q.scenario.flopText, text(row.board));
    assert.equal(q.scenario.holdingA, text(a.holding));
    assert.equal(q.scenario.holdingB, text(b.holding));
    const { key: state, node } = contexts.find(x => x.id === row.contextQuestion).solverPolicy;
    const line = state.publicActionHistory.actions.map(a => a.actor + ' ' + (
      a.action === 'raise' ? 'Raises To ' + a.amountBb + ' BB' : { fold: 'Folds', call: 'Calls', check: 'Checks' }[a.action]
    ));
    const check = line.pop();
    assert(q.question.includes('Preflop: ' + line.join(', ') + '. Flop ' + text(row.board)
      + ' (' + node.potBb + ' BB Pot). ' + check + '.'));
    assert(q.question.includes('A (' + text(a.holding) + ')'));
    assert(q.question.includes('B (' + text(b.holding) + ')'));
    assert.deepEqual(q.options.map(o => o.text).sort(), [...labels].sort());
    assert.deepEqual(q.options.map(o => o.id), ['a', 'b', 'c', 'd']);
    const expected = a.frequency === b.frequency
      ? labels[a.frequency > 0 ? 2 : 3]
      : labels[Number(b.frequency > a.frequency)];
    assert.equal(q.options.find(o => o.id === q.correctAnswer)?.text, expected);
    assert.equal(q.correctAnswerText, expected);
    for (const [i, o] of row.options.entries()) {
      const detail = 'AB'[i] + ' (' + text(o.holding) + ') Checks ' + (o.frequency * 100).toFixed(2) + '%';
      assert(q.explanation.includes(detail), q.explanation);
    }
    if (slot === 0) assert.match(q.explanation, /both have four spades/i);
    if (slot === 7) assert.doesNotMatch(q.explanation, /backdoor/i);
  }
});
