import assert from 'node:assert/strict';
import test from 'node:test';
import { attachRecordedPioTableFixture } from '../tests/helpers/pioV31RecordedTableFixture.mjs';
import { pioSeatRing, positionSeatIndex, TRAINING_SEAT_CONFIGS } from '../src/lib/training/clubArenaTableGeometry.mjs';
import { solverFeltAmounts } from '../src/components/training/games/potMath.js';

import {
  PIO_V31_ARTIFACT_SCHEMA,
  PIO_V31_COMBO_COUNT,
  PIO_V31_COMBO_ORDER,
  PIO_V31_NODE_SCHEMA,
  PIO_V31_PUBLIC_STATE_SCHEMA,
  pioV31ComboIndex,
  readPioV31Spot,
} from '../src/lib/training/pioV31Spot.mjs';
import {
  PIO_V31_EXACT_DISCLOSURE,
  PIO_V31_SOURCE_SYSTEM,
  buildPioV31Question,
  pioV31Easiness,
  pioV31ReachedHoldings,
  reconstructPioV31Preflop,
} from '../src/lib/training/pioV31Question.mjs';
import {
  PIO_V31_CATALOG_GAME_IDS,
  PIO_V31_GAME_CATALOG,
  assignPioV31Levels,
  pioV31GamesForSpot,
  pioV31SpotMeta,
  sampleHoldings,
} from '../src/lib/training/pioV31Catalog.mjs';
import { enforceTrainingQuestionContract, getDecisionType } from '../src/lib/training/questionContract.mjs';
import { filterCachedRowsForGame } from '../src/lib/training/cacheContract.mjs';
import { validateSolverPolicyAnswer } from '../src/lib/training/solverPolicyContract.js';
import { gradeSolverDecision } from '../src/lib/training/solverDecisionEvidence.js';
import { pioQueryService } from '../src/services/PIOQueryService.js';
import { classifyGameAnswerSource } from '../src/lib/training/gameAnswerSource.mjs';

// These authored source/geometry fixtures are not an approved editorial corpus.
// The real source, geometry, policy and transport remain under test. Bind the
// editorial fixture explicitly even when CHECK 8 has preloaded the real gate.
const { createEditorialProtocolTestServices, createEditorialReviewTestServices } =
  await import('../tests/helpers/trainingBatchPreloadHarness.mjs');
const protocolServices = await createEditorialProtocolTestServices();
const { trainingQuestionCampaignEligibility } = protocolServices.attempt;

const R8 = 'horse-v31-public215-cash-r8-20261107';
const R7 = 'horse-v31-public215-independent-20261030-r7-corrected-r1';
const HERO = ['Kh', 'Qh'];
const MIXED = ['Ac', 'Jd'];
const HEX64 = 'a'.repeat(64);

function vector(fill, overrides = {}) {
  const values = new Array(PIO_V31_COMBO_COUNT).fill(fill);
  for (const [index, value] of Object.entries(overrides)) values[Number(index)] = value;
  return values;
}

/**
 * The shape of production r8 row a24c0a21 (6-max, UTG raised 3.15 and the Big
 * Blind called; flop checked through; turn 5s, Big Blind bets 3.4 into 6.8).
 * Per-hand numbers are fixtures.
 */
function turnFacingBetRow(mutate = () => {}) {
  const hero = pioV31ComboIndex(HERO);
  const mixed = pioV31ComboIndex(MIXED);
  const node = {
    node: 'r:0:c:c:5s:b340',
    schema: PIO_V31_NODE_SCHEMA,
    node_context: {
      board: '3hTdTc5s', street: 'turn', pot_type: 'srp', node_role: 'facing_bet',
      objective: 'cash_ev', table_size: 6, hero_position: 'UTG', opponent_position: 'BB',
      texture_class: 'Mrpd',
    },
    complete_public_state: {
      node: 'r:0:c:c:5s:b340', board: '3hTdTc5s', root_board: '3hTdTc',
      schema: PIO_V31_PUBLIC_STATE_SCHEMA, street: 'turn', table_size: 6,
      utility: { rake: [0, 0], icm_model: null, objective: 'cash_ev', utility_context: 'cash_ev' },
      positions: ['BB', 'UTG'], acting_solver_player: 1, chips_per_bb: 100,
      pot_chips: 1020, root_pot_chips: 680, to_call_chips: 340,
      remaining_chips: [7660, 8000], root_behind_chips: [8000, 8000],
      total_spent_chips: [340, 0], contributions_chips: [340, 0],
      stack_semantics: 'solver-effective-behind-at-root',
      public_history: [
        { family: 'check', street: 'flop', position: 'BB', target_chips: 0, solver_player: 0 },
        { family: 'check', street: 'flop', position: 'UTG', target_chips: 0, solver_player: 1 },
        { family: 'bet', street: 'turn', position: 'BB', target_chips: 340, solver_player: 0 },
      ],
    },
    line_proof: { hero_solver_player: 1, preflop_aggressor_solver_player: 1, root_pot_chips: 680, chips_per_bb: 100 },
    action_specs: {
      c: { family: 'call', all_in: false },
      f: { family: 'fold', all_in: false },
      b1020: { family: 'raise', all_in: false },
    },
    frequencies: {
      c: vector(0, { [hero]: 0.618, [mixed]: 0.5 }),
      f: vector(0, { [mixed]: 0.1 }),
      b1020: vector(0, { [hero]: 0.382, [mixed]: 0.4 }),
    },
    action_evs_bb: {
      c: vector(null, { [hero]: 0.78, [mixed]: 0.2 }),
      f: vector(null, { [hero]: 0, [mixed]: 0 }),
      b1020: vector(null, { [hero]: 0.775, [mixed]: 0.19 }),
    },
    policy_evs_bb: vector(null, { [hero]: 0.618 * 0.78 + 0.382 * 0.775, [mixed]: 0.5 * 0.2 + 0.4 * 0.19 }),
    solver_ranges: { OOP: vector(0), IP: vector(0, { [hero]: 1, [mixed]: 0.5 }) },
  };
  const row = {
    id: 'a24c0a21-0010-5de9-b85e-c7c01075d33c',
    scenario_hash: `v31:${R8}:r8f.m1.x.00009:r8f.m1.x.00009.target:3a0ba3efc51735c9`,
    game_type: 'gto_v31_cash', stack_depth: 80, street: 'turn', quality_status: 'validated',
    solver_version: '3.8.0', solver_binary_checksum: 'e21ea7ad1dbc2a9d826c25ac264688f632dd461b92de2bc35a53f6b78bcf5ceb',
    machine_id: 'M1', pipeline_commit: '527842f997addd4da100dc7c2b298f691634fccf',
    manifest_version: '20261107.8.1', manifest_checksum: HEX64, source_artifact_checksum: 'b'.repeat(64),
    audited_at: '2026-11-08 00:53:01.940871+00',
    strategy_matrix_v2: { schema: PIO_V31_ARTIFACT_SCHEMA, combo_order: PIO_V31_COMBO_ORDER, nodes: [node] },
  };
  mutate(row, node);
  return attachRecordedPioTableFixture(row);
}

/** r7 9-handed: Button raised 2.25, Big Blind called; flop, Big Blind jams 40. */
function flopFacingJamRow(mutate = () => {}) {
  const hero = pioV31ComboIndex(['Kd', 'Tc']);
  const node = {
    node: 'r:0:b4000',
    schema: PIO_V31_NODE_SCHEMA,
    node_context: {
      board: 'QsJd4c', street: 'flop', pot_type: 'srp', node_role: 'all_in',
      objective: 'cash_ev', table_size: 9, hero_position: 'BTN', opponent_position: 'BB',
    },
    complete_public_state: {
      node: 'r:0:b4000', board: 'QsJd4c', root_board: 'QsJd4c',
      schema: PIO_V31_PUBLIC_STATE_SCHEMA, street: 'flop', table_size: 9,
      utility: { rake: [0, 0], icm_model: null, objective: 'cash_ev', utility_context: 'cash_ev' },
      positions: ['BB', 'BTN'], acting_solver_player: 1, chips_per_bb: 100,
      pot_chips: 4500, root_pot_chips: 500, to_call_chips: 4000,
      remaining_chips: [0, 4000], root_behind_chips: [4000, 4000],
      total_spent_chips: [4000, 0], contributions_chips: [4000, 0],
      public_history: [{ family: 'bet', street: 'flop', position: 'BB', target_chips: 4000, solver_player: 0 }],
    },
    line_proof: { hero_solver_player: 1, preflop_aggressor_solver_player: 1 },
    action_specs: { c: { family: 'call', all_in: false }, f: { family: 'fold', all_in: false } },
    frequencies: { c: vector(0, { [hero]: 1 }), f: vector(0) },
    action_evs_bb: { c: vector(null, { [hero]: 5.25 }), f: vector(null, { [hero]: 0 }) },
    policy_evs_bb: vector(null, { [hero]: 5.25 }),
    solver_ranges: { OOP: vector(0), IP: vector(0, { [hero]: 1 }) },
  };
  const row = {
    ...turnFacingBetRow(),
    id: '1b0e5a77-0000-5000-8000-000000000001',
    scenario_hash: `v31:${R7}:r7.x:r7.x.target:abcdef`,
    street: 'flop',
    strategy_matrix_v2: { schema: PIO_V31_ARTIFACT_SCHEMA, combo_order: PIO_V31_COMBO_ORDER, nodes: [node] },
  };
  mutate(row, node);
  return attachRecordedPioTableFixture(row);
}

test('the preflop line of a single-raised pot is proved from the row', () => {
  const line = reconstructPioV31Preflop(readPioV31Spot(turnFacingBetRow()));
  assert.equal(line.ok, true);
  assert.equal(line.openerSeat, 'UTG');
  assert.equal(line.callerSeat, 'BB');
  assert.equal(line.raiseBb, 3.15);
  assert.equal(line.startChipsBySeat, undefined, 'a preflop line alone cannot prove full-table stacks');
  assert.equal(buildPioV31Question(turnFacingBetRow(), HERO).policy.key.stackVector.find((seat) => seat.position === 'UTG').stackChips, 8315);
  assert.deepEqual(line.actions.map((action) => `${action.actor}:${action.action}`), [
    'UTG:raise', 'HJ:fold', 'CO:fold', 'BTN:fold', 'SB:fold', 'BB:call',
  ]);

  const jam = reconstructPioV31Preflop(readPioV31Spot(flopFacingJamRow()));
  assert.equal(jam.raiseBb, 2.25, 'a 5 bb 9-handed pot is 2.25 + 2.25 + the dead small blind');
  assert.equal(jam.order.length, 9);

  const hu = reconstructPioV31Preflop(readPioV31Spot(turnFacingBetRow((row, node) => {
    const state = node.complete_public_state;
    state.table_size = 2;
    node.node_context.table_size = 2;
    state.positions = ['BB', 'SB'];
    node.node_context.hero_position = 'SB';
    state.root_pot_chips = 550;
    state.pot_chips = 890;
    state.public_history = state.public_history.map((entry) => ({ ...entry, position: entry.position === 'UTG' ? 'SB' : entry.position }));
  })));
  assert.equal(hu.ok, true);
  assert.equal(hu.openerSeat, 'SB', 'heads-up the small blind is the button and opens');
  assert.equal(hu.raiseBb, 2.75);
});

test('five- and seven-handed solver positions keep their own chair and betting lane', () => {
  for (const [size, name, ordinary, index] of [[5, 'HJ', 'UTG', 3], [7, 'MP', 'UTG+1', 4]]) {
    const ring = pioSeatRing(size);
    assert.equal(positionSeatIndex(name, size, ring), index);
    assert.equal(ring[index].name, name);
    assert.deepEqual({ ...ring[index], name: ordinary }, TRAINING_SEAT_CONFIGS[size][index]);
    assert.equal(positionSeatIndex(ordinary, size), index);
  }
});

test('solver felt separates the center pot, live commitments and remaining stacks', () => {
  const built = buildPioV31Question(turnFacingBetRow(), HERO, { gameId: 'cash-001' });
  assert.equal(built.ok, true, built.reason);
  assert.deepEqual(solverFeltAmounts(built.question.scenario), {
    centerPot: 6.8, livePot: 10.2, heroBehind: 80, villainBehind: 76.6, toCall: 3.4,
  });
  const bubble = {
    solverTableExplicit: true, tableSize: 5, ante: 0, pot: 5,
    heroStack: 20, villainStack: 20, heroCommittedTotal: 7.5, villainCommittedTotal: 15, toCall: 7.5,
  };
  assert.deepEqual(solverFeltAmounts(bubble), {
    centerPot: 5, livePot: 27.5, heroBehind: 12.5, villainBehind: 5, toCall: 7.5,
  });
  assert.equal(solverFeltAmounts({ ...bubble, heroCommittedTotal: null }), null);
  assert.equal(solverFeltAmounts({ ...bubble, solverTableExplicit: false }), null);
});

test('a line the row cannot prove is refused', () => {
  const refused = (mutate) => reconstructPioV31Preflop(readPioV31Spot(turnFacingBetRow(mutate))).reason;
  assert.equal(refused((row, node) => { node.line_proof.preflop_aggressor_solver_player = 0; }), 'preflop_aggressor_is_not_the_opener');
  assert.equal(refused((row, node) => { node.complete_public_state.root_pot_chips = 681; }), 'root_pot_is_not_a_single_raised_pot');
  assert.equal(refused((row, node) => { node.node_context.pot_type = 'limped'; }), 'pot_type_not_single_raised');
});

test('one row and one holding satisfy SOLVER_EXACT source and geometry checks independently of editorial approval', () => {
  const built = buildPioV31Question(turnFacingBetRow(), HERO, { gameId: 'cash-025' });
  assert.equal(built.ok, true, built.reason);
  const question = enforceTrainingQuestionContract(built.question);
  assert.equal(question.questionContract.valid, true, question.questionContract.issues.join('; '));
  assert.equal(question.questionContract.decisionType, 'solver-node');
  assert.deepEqual(question.options.map((option) => option.text), ['Call 3.4 BB', 'Fold', 'Raise To 10.2 BB']);
  assert.equal(question.correctAnswer, 'call');
  assert.equal(trainingQuestionCampaignEligibility(question).reason, 'audited_poker_decision');

  const policy = question.solverPolicy;
  assert.equal(validateSolverPolicyAnswer(policy).valid, true);
  assert.equal(policy.kind, 'exact');
  assert.equal(policy.validDomain.completeKey, true);
  assert.equal(policy.sourceArtifact.system, PIO_V31_SOURCE_SYSTEM);
  assert.equal(policy.node.potBb, 6.8, 'the pot before this street, the felt pot');
  assert.equal(policy.node.facingBetBb, 3.4);
  assert.equal(policy.chipEv.measuredByAction, true);
  assert.equal(policy.key.tableSize, 6);
  assert.equal(policy.key.stackVector.length, 6);
  assert.deepEqual(policy.key.publicActionHistory.actions.map((action) => `${action.street}:${action.actor}:${action.action}`), [
    'preflop:UTG:raise', 'preflop:HJ:fold', 'preflop:CO:fold', 'preflop:BTN:fold', 'preflop:SB:fold', 'preflop:BB:call',
    'flop:BB:check', 'flop:UTG:check', 'turn:BB:bet',
  ]);
  assert.equal(question.evidenceDisclosure, PIO_V31_EXACT_DISCLOSURE);
  assert.match(question.question, /You raise to 3\.15 BB from the Under The Gun, everyone else folds, and the Big Blind calls\./);
  assert.match(question.question, /Turn 5s \(6\.8 BB pot\): the Big Blind bets 3\.4 BB\./);
  assert.equal(question.scenario.tableSize, 6);
  assert.equal(question.scenario.solverTableExplicit, true);
  assert.deepEqual(question.scenario.actionHistory, [{ position: 'BB', action: 'Bet', amount: 3.4 }]);
  assert.doesNotMatch(JSON.stringify(question), /—/, 'no em dashes in served copy');

  const grade = gradeSolverDecision(question, 'raise_1020');
  assert.equal(grade.classification, 'best', 'a 38% raise is a solver action');
  assert.equal(grade.evLossMeasured, true);
  assert.equal(grade.evLoss, 0.005);
});

test('facing an all-in, the decision is a Yes/No call question at the 9-handed table it was solved at', () => {
  const built = buildPioV31Question(flopFacingJamRow(), ['Kd', 'Tc'], { gameId: 'cash-010' });
  assert.equal(built.ok, true, built.reason);
  const question = enforceTrainingQuestionContract(built.question);
  assert.equal(question.questionContract.valid, true, question.questionContract.issues.join('; '));
  assert.equal(question.questionContract.decisionType, 'yes-no');
  assert.deepEqual(question.options.map((option) => `${option.id}:${option.text}`), ['call:Yes', 'fold:No']);
  assert.match(question.question, /moves all-in for 40 BB/);
  assert.equal(question.scenario.tableSize, 9);
  assert.equal(question.scenario.stackDepth, 42.25);
  assert.equal(trainingQuestionCampaignEligibility(question).eligible, true);
});

test('rows and holdings outside what is proved are refused', () => {
  const reason = (row, holding = HERO) => buildPioV31Question(row, holding).reason;
  assert.equal(reason(turnFacingBetRow((row) => { row.scenario_hash = 'v31:horse-v31-public215-holdout-x:a:b'; })), 'dataset_not_servable');
  assert.equal(reason(turnFacingBetRow((row, node) => {
    node.node_context.objective = 'icm';
    node.complete_public_state.utility.objective = 'icm';
    node.complete_public_state.utility.icm_model = { model_id: 'authored' };
  })), 'blocked_icm_payouts_and_field_stacks_not_in_row');
  assert.equal(reason(turnFacingBetRow((row, node) => { node.complete_public_state.utility.rake = [0.05, 3]; })), 'rake_not_zero');
  assert.equal(reason(turnFacingBetRow(), ['7c', '2d']), 'holding_holding_not_in_solver_range');
  assert.equal(reason(turnFacingBetRow(), ['5s', '2d']), 'holding_holding_blocked_by_board');
  assert.equal(reason(flopFacingJamRow((row, node) => {
    node.complete_public_state.table_size = 6;
    node.node_context.table_size = 6;
  }), ['Kd', 'Tc']), 'table_size_not_servable_for_dataset');
});

test('the source materializer preserves a complete exact node without padding its choices', () => {
  const question = buildPioV31Question(turnFacingBetRow(), HERO).question;
  assert.equal(getDecisionType(question), 'solver-node');
  // Drop one solver action: no longer the complete node.
  const partial = { ...question, options: question.options.slice(0, 2).concat({ id: 'x', text: 'Check' }) };
  assert.equal(getDecisionType(partial), 'four-choice');
  // The same three labels without the exact seal are an ordinary question.
  const unsealed = { ...question, dataQuality: 'CURATED' };
  assert.equal(getDecisionType(unsealed), 'four-choice');
  assert.equal(enforceTrainingQuestionContract(unsealed).questionContract.valid, false);
});

test('a V31 question carries only its own disclosure, and only with measured EV', () => {
  const question = enforceTrainingQuestionContract(buildPioV31Question(turnFacingBetRow(), HERO).question);
  const oldDisclosure = {
    ...question,
    evidenceDisclosure: 'Provenance-sealed PioSOLVER export; frequencies are exact for this recorded node. Per-action EV is not available.',
  };
  assert.equal(trainingQuestionCampaignEligibility(oldDisclosure).eligible, false);
  const unmeasured = {
    ...question,
    solverPolicy: { ...question.solverPolicy, chipEv: { ...question.solverPolicy.chipEv, measuredByAction: false } },
  };
  assert.equal(trainingQuestionCampaignEligibility(unmeasured).eligible, false);
});

test('a catalog game serves only catalog solver rows; other games never serve them', () => {
  const question = enforceTrainingQuestionContract(buildPioV31Question(turnFacingBetRow(), HERO).question);
  const v31Row = { engine_type: 'PIO', source_classification: 'SOLVER_EXACT', question_data: question };
  const legacyRow = {
    engine_type: 'PIO',
    source_classification: 'LEGACY_UNVERIFIED',
    question_data: { source: 'LEGACY_STRATEGY_ARCHIVE', scenario: { gameType: 'hu_cash', stackDepth: 100, street: 'flop' } },
  };
  const catalogConfig = pioQueryService.getGameConfig('cash-025');
  assert.equal(catalogConfig.validatedPioCatalog, true);
  assert.deepEqual(filterCachedRowsForGame([v31Row, legacyRow], catalogConfig), [v31Row]);
  const otherConfig = pioQueryService.getGameConfig('cash-016');
  assert.equal(otherConfig.validatedPioCatalog, undefined);
  assert.deepEqual(filterCachedRowsForGame([v31Row], otherConfig), []);
});

test('the game list, the catalog and the game registry agree', () => {
  assert.deepEqual([...PIO_V31_CATALOG_GAME_IDS].sort(), Object.keys(PIO_V31_GAME_CATALOG).sort());
  for (const gameId of PIO_V31_CATALOG_GAME_IDS) {
    const config = pioQueryService.getGameConfig(gameId);
    assert.equal(config?.sourceOfTruth, 'PioSOLVER', gameId);
    assert.equal(config.validatedPioCatalog, true, gameId);
    assert.equal(classifyGameAnswerSource(config), 'solver_spots', gameId);
  }
});

test('games are matched by what the solved node is', () => {
  const games = pioV31GamesForSpot(pioV31SpotMeta(turnFacingBetRow()));
  // Hero (UTG) is in position against the Big Blind and faces the Big
  // Blind's turn lead: a donk-defense spot, not a check-raise spot.
  assert.ok(games.includes('cash-011'));
  assert.ok(games.includes('cash-006'));
  assert.ok(games.includes('cash-025'));
  assert.ok(!games.includes('cash-013'));
  assert.ok(!games.includes('cash-012'));
  const jam = pioV31GamesForSpot(pioV31SpotMeta(flopFacingJamRow()));
  assert.ok(jam.includes('cash-010') && jam.includes('cash-022') && !jam.includes('cash-025'));
});

test('levels run from the clearest decisions to the closest mixes', () => {
  const read = readPioV31Spot(turnFacingBetRow());
  const reached = pioV31ReachedHoldings(read);
  assert.deepEqual(reached.map((entry) => [...entry.holding].sort().join('')).sort(), ['AcJd', 'KhQh']);
  assert.equal(sampleHoldings(reached, 5, 'seed').length, 2);
  assert.deepEqual(sampleHoldings(reached, 2, 'seed'), sampleHoldings(reached, 2, 'seed'), 'deterministic');
  const clear = pioV31Easiness({ bestFrequency: 1, secondFrequency: 0, evGapBb: 5, rootPotBb: 6.8 });
  const close = pioV31Easiness({ bestFrequency: 0.5, secondFrequency: 0.4, evGapBb: 0.01, rootPotBb: 6.8 });
  assert.ok(clear > close);
  const levelled = assignPioV31Levels(Array.from({ length: 20 }, (_, index) => ({ questionId: `q${index}`, easiness: index / 20 })));
  assert.equal(levelled[0].level, 1);
  assert.equal(levelled[0].questionId, 'q19');
  assert.equal(levelled.at(-1).level, 10);
});

// ── The real batch route over a seeded cache ──────────────────────────────
test('route: explicit editorial isolation preserves Pio source filtering, while an empty review ledger refuses the same fixtures', async () => {
  const { createHash } = await import('node:crypto');
  const { buildTrainingCacheRow } = await import('../src/lib/training/cacheTruthPersistence.mjs');
  const { stablePolicyJson } = await import('../src/lib/training/solverPolicyContract.js');
  const { createInMemorySupabase, invokeBatchPreload } = await import('../tests/helpers/trainingBatchPreloadHarness.mjs');
  const third = ['As', 'Ks'];
  const cacheRows = [];
  // Twelve solved spots, each its own turn card (a round deals at most three
  // hands of one board).
  const turns = ['5s', '2c', '4d', '6c', '7d', '8s', '9c', '2d', '4c', '6d', '7s', '8c'];
  for (let spot = 0; spot < turns.length; spot += 1) {
    const row = turnFacingBetRow((source, node) => {
      source.id = `a24c0a21-0010-5de9-b85e-${String(spot).padStart(12, '0')}`;
      source.scenario_hash = `v31:${R8}:spot${spot}:spot${spot}.target:3a0ba3efc51735c9`;
      const board = `3hTdTc${turns[spot]}`;
      node.node = `r:0:c:c:${turns[spot]}:b340`;
      node.node_context.board = board;
      node.complete_public_state.board = board;
      node.complete_public_state.node = node.node;
      const index = pioV31ComboIndex(third);
      node.solver_ranges.IP[index] = 1;
      node.frequencies.c[index] = 1;
      node.action_evs_bb.c[index] = 1.5;
      node.action_evs_bb.f[index] = 0;
      node.action_evs_bb.b1020[index] = 1.2;
      node.policy_evs_bb[index] = 1.5;
    });
    for (const holding of [HERO, MIXED, third]) {
      const built = buildPioV31Question(row, holding, { gameId: 'cash-025' });
      assert.equal(built.ok, true, built.reason);
      const cacheRow = buildTrainingCacheRow({
        question: enforceTrainingQuestionContract(built.question),
        questionId: built.question.id,
        gameId: 'cash-025',
        questionKind: 'PIO',
        gameType: 'cash',
        level: 1,
      });
      cacheRows.push({
        ...cacheRow,
        quality_status: 'active',
        policy_checksum: createHash('sha256').update(stablePolicyJson(cacheRow.canonical_policy)).digest('hex'),
      });
    }
  }
  // An older row that shares the game id and level is never dealt.
  const legacy = structuredClone(cacheRows[0]);
  legacy.question_id = 'legacy_cash_025_row';
  legacy.source_classification = 'LEGACY_UNVERIFIED';
  const db = createInMemorySupabase({ tables: { training_question_cache: [...cacheRows, legacy] } });
  const unreviewed = await invokeBatchPreload({
    db,
    authUserId: '3f2b6c1e-8d4a-4b7f-9e2c-1a5d7f9b3c6e',
    editorialServices: await createEditorialReviewTestServices({
      contractVersion: 'training-question-review.1', reviews: [],
    }),
    query: {
      gameId: 'cash-025', level: '1', count: '20', gameMode: 'full', handSelection: 'all',
      difficulty: 'standard', sessionId: 'pio-v31-unreviewed-source-fixtures',
    },
  });
  assert.equal(unreviewed.response.statusCode, 422);
  assert.equal(unreviewed.response.body.code, 'TRAINING_QUESTION_REVIEW_REQUIRED');
  assert.equal(db.calls.rpc.includes('fn_start_training_attempt_v2'), false);
  const { response } = await invokeBatchPreload({
    db,
    editorialServices: protocolServices,
    authUserId: '3f2b6c1e-8d4a-4b7f-9e2c-1a5d7f9b3c6e',
    query: {
      gameId: 'cash-025', level: '1', count: '20', gameMode: 'full', handSelection: 'all',
      difficulty: 'standard', sessionId: 'pio-v31-route-cash-025',
    },
  });
  assert.equal(response.statusCode, 200, JSON.stringify(response.body).slice(0, 400));
  const questions = response.body.questions;
  assert.equal(questions.length, 20);
  for (const question of questions) {
    assert.match(String(question.id), /^pio31:cash-025:/);
    assert.equal(question.scenario.tableSize, 6);
    assert.ok([2, 3].includes(question.options.length));
    for (const key of ['correctAnswer', 'frequencies', 'gtoFrequencies', 'explanation']) {
      assert.equal(key in question, false, `public question exposes ${key}`);
    }
  }
});

test('every difficulty serves and grades the same solver actions', async () => {
  const { applyDifficultyToQuestion } = await import('../src/lib/training/difficultyQuestionContract.mjs');
  const { gradeTrainingAnswer } = await import('../src/lib/training/answerGradingContract.mjs');
  const question = enforceTrainingQuestionContract(buildPioV31Question(turnFacingBetRow(), HERO).question);
  for (const mode of ['beginner', 'standard', 'expert', 'simple', 'grouped', 'exact']) {
    const served = applyDifficultyToQuestion(question, mode);
    assert.equal(served.questionContract.valid, true, `${mode}: ${served.questionContract.issues.join('; ')}`);
    assert.deepEqual(served.options.map((option) => option.id), ['call', 'fold', 'raise_1020'], mode);
    for (const option of served.options) {
      const graded = gradeTrainingAnswer({ canonicalQuestion: question, selectedAnswer: option.id, difficultyMode: mode });
      assert.equal(graded.grade.solverVerified, true, `${mode} ${option.id}`);
      assert.equal(graded.grade.evLossMeasured, true, `${mode} ${option.id}`);
    }
    const fold = gradeTrainingAnswer({ canonicalQuestion: question, selectedAnswer: 'fold', difficultyMode: mode });
    assert.equal(fold.grade.isCorrect, false, 'folding a hand the solver never folds is wrong');
  }
});

test('route with explicit editorial isolation: Pio source selection honors nlh, default hero seat and close-decision filters', async () => {
  const { createHash } = await import('node:crypto');
  const { buildTrainingCacheRow } = await import('../src/lib/training/cacheTruthPersistence.mjs');
  const { stablePolicyJson } = await import('../src/lib/training/solverPolicyContract.js');
  const { createInMemorySupabase, invokeBatchPreload } = await import('../tests/helpers/trainingBatchPreloadHarness.mjs');
  const turns = ['5s', '2c', '4d', '6c', '7d', '8s', '9c', '2d', '4c', '6d', '7s', '8c', '3c', '3d', '3s', '5c', '5d', '6s', '7c', '9d'];
  const rows = [];
  turns.forEach((turn, spot) => {
    const row = turnFacingBetRow((source, node) => {
      source.id = `b24c0a21-0010-5de9-b85e-${String(spot).padStart(12, '0')}`;
      source.scenario_hash = `v31:${R8}:close${spot}:close${spot}.target:3a0ba3efc51735c9`;
      node.node = `r:0:c:c:${turn}:b340`;
      node.node_context.board = `3hTdTc${turn}`;
      node.complete_public_state.board = `3hTdTc${turn}`;
      node.complete_public_state.node = node.node;
    });
    // AcJd plays a close mix (50/40/10): the kind of hand a "close" round asks.
    const built = buildPioV31Question(row, MIXED, { gameId: 'cash-025' });
    const cacheRow = buildTrainingCacheRow({
      question: enforceTrainingQuestionContract(built.question), questionId: built.question.id,
      gameId: 'cash-025', questionKind: 'PIO', gameType: 'cash', level: 10,
    });
    rows.push({ ...cacheRow, quality_status: 'active', policy_checksum: createHash('sha256').update(stablePolicyJson(cacheRow.canonical_policy)).digest('hex') });
  });
  // The arena's default preset also names the button as hero seat; these
  // spots are the under-the-gun player's, and the round is still all solver.
  for (const query of [{ level: '10', variant: 'nlh' }, { level: '1', handSelection: 'close' }, { level: '10', variant: 'nlh', targetPositions: 'BTN' }]) {
    const db = createInMemorySupabase({ tables: { training_question_cache: rows } });
    const { response } = await invokeBatchPreload({
      db,
      editorialServices: protocolServices,
      authUserId: '3f2b6c1e-8d4a-4b7f-9e2c-1a5d7f9b3c6e',
      query: { gameId: 'cash-025', count: '20', gameMode: 'full', handSelection: 'all', difficulty: 'standard', sessionId: `pio-v31-${JSON.stringify(query)}`, ...query },
    });
    assert.equal(response.statusCode, 200, `${JSON.stringify(query)}: ${JSON.stringify(response.body).slice(0, 300)}`);
    assert.equal(response.body.questions.length, 20);
    for (const question of response.body.questions) assert.match(String(question.id), /^pio31:cash-025:/, JSON.stringify(query));
  }
});

// ── Spin and tournament chip-EV solves, and exact hand strength ───────────
/** r7 spin: 3-handed, Button raised 2.25, small blind folded, Big Blind called; 20 BB behind. */
function spinRow(mutate = () => {}) {
  return flopFacingJamRow((row, node) => {
    row.game_type = 'gto_v31_spin';
    node.node_context.objective = 'chip_ev';
    node.node_context.table_size = 3;
    const state = node.complete_public_state;
    state.utility.objective = 'chip_ev';
    state.utility.utility_context = 'chip_ev';
    state.table_size = 3;
    state.root_behind_chips = [2000, 2000];
    state.remaining_chips = [0, 2000];
    state.pot_chips = 2500;
    state.to_call_chips = 2000;
    state.total_spent_chips = [2000, 0];
    state.contributions_chips = [2000, 0];
    state.public_history = [{ family: 'bet', street: 'flop', position: 'BB', target_chips: 2000, solver_player: 0 }];
    node.action_specs = { c: { family: 'call', all_in: false }, f: { family: 'fold', all_in: false } };
    mutate(row, node);
  });
}

test('a spin chip-EV solve is a 3-handed question with no ante, and the felt draws none', async () => {
  const built = buildPioV31Question(spinRow(), ['Kd', 'Tc'], { gameId: 'spins-010' });
  assert.equal(built.ok, true, built.reason);
  const question = enforceTrainingQuestionContract(built.question);
  assert.equal(question.questionContract.valid, true, question.questionContract.issues.join('; '));
  assert.match(question.question, /^3-Handed Spin, 22\.25 BB hero stack, chip EV \(no ICM\), no ante\. Preflop: You raise to 2\.25 BB from the Button, everyone else folds, and the Big Blind calls\./);
  assert.equal(question.scenario.tableSize, 3);
  assert.equal(question.scenario.ante, 0);
  assert.equal(question.scenario.format, 'spins');
  assert.equal(trainingQuestionCampaignEligibility(question).eligible, true);
  const { resolveTournamentAnte } = await import('../src/components/training/games/potMath.js');
  assert.equal(resolveTournamentAnte({ isTournament: true, bbAnte: 1, scenario: question.scenario }), 0);
  assert.equal(resolveTournamentAnte({ isTournament: true, scenario: {} }), 1, 'other tournament hands keep the ante');
  const games = pioV31GamesForSpot(pioV31SpotMeta(spinRow()));
  // A spin chip-EV spot goes only to spin / 3-max / all-format solver lessons, never cash lessons.
  assert.ok(games.includes('spins-005'));
  assert.ok(games.includes('spins-010'));
  assert.ok(games.includes('mtt-014'));
  assert.ok(!games.some((id) => id.startsWith('cash-')));
});

test('a tournament solve counted in tenth-of-a-big-blind chips is proved and sized the same way', () => {
  const row = turnFacingBetRow((source, node) => {
    source.game_type = 'gto_v31_tourney_ev';
    source.scenario_hash = `v31:${R7}:t.x:t.x.target:abc`;
    node.node_context.objective = 'chip_ev';
    node.node_context.table_size = 6;
    const state = node.complete_public_state;
    state.utility.objective = 'chip_ev';
    state.chips_per_bb = 10;
    state.positions = ['BB', 'BTN'];
    node.node_context.hero_position = 'BTN';
    state.public_history = state.public_history.map((entry) => ({ ...entry, position: entry.position === 'UTG' ? 'BTN' : entry.position, target_chips: entry.target_chips / 10 }));
    state.root_pot_chips = 55;
    state.pot_chips = 89;
    state.to_call_chips = 34;
    state.root_behind_chips = [400, 400];
    state.remaining_chips = [366, 400];
    state.total_spent_chips = [34, 0];
    state.contributions_chips = [34, 0];
    node.action_specs = { c: { family: 'call', all_in: false }, f: { family: 'fold', all_in: false }, b102: { family: 'raise', all_in: false } };
    for (const field of ['frequencies', 'action_evs_bb']) {
      node[field].b102 = node[field].b1020;
      delete node[field].b1020;
    }
  });
  const built = buildPioV31Question(row, HERO, { gameId: 'mtt-025' });
  assert.equal(built.ok, true, built.reason);
  assert.match(built.question.question, /^6-Handed Tournament, 42\.5 BB hero stack, chip EV \(no ICM\), no ante\. Preflop: You raise to 2\.5 BB from the Button/);
  assert.deepEqual(built.question.options.map((option) => option.text), ['Call 3.4 BB', 'Fold', 'Raise To 10.2 BB']);
  assert.equal(built.policy.key.blinds.bigBlind, 10);
  assert.equal(validateSolverPolicyAnswer(built.policy).valid, true);
});

test("hand strength is exact showdown equity against the opponent's solved range", async () => {
  const { handValue, pioV31HoldingEquity } = await import('../src/lib/training/pioV31Equity.mjs');
  // All 2,598,960 five-card hands fall in the textbook category counts.
  const counts = new Array(9).fill(0);
  for (let a = 0; a < 52; a += 1) for (let b = a + 1; b < 52; b += 1) for (let c = b + 1; c < 52; c += 1) {
    for (let d = c + 1; d < 52; d += 1) for (let e = d + 1; e < 52; e += 1) counts[Math.floor(handValue([a, b, c, d, e]) / 16 ** 5)] += 1;
  }
  assert.deepEqual(counts, [1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 40]);

  // River: hero AhAs on 2c7d9hJsKc against a range of KdQd (beaten) and 7h7s (wins).
  const river = turnFacingBetRow((row, node) => {
    const state = node.complete_public_state;
    for (const holder of [state, node.node_context]) holder.board = '2c7d9hJsKc';
    state.root_board = '2c7d9h';
    state.street = 'river'; node.node_context.street = 'river'; row.street = 'river';
    node.solver_ranges.OOP = vector(0, { [pioV31ComboIndex(['Kd', 'Qd'])]: 1, [pioV31ComboIndex(['7h', '7s'])]: 1 });
    node.solver_ranges.IP = vector(0, { [pioV31ComboIndex(['Ah', 'As'])]: 1 });
    for (const field of ['frequencies', 'action_evs_bb']) for (const code of Object.keys(node[field])) node[field][code][pioV31ComboIndex(['Ah', 'As'])] = field === 'frequencies' ? (code === 'c' ? 1 : 0) : 1;
    node.policy_evs_bb[pioV31ComboIndex(['Ah', 'As'])] = 1;
  });
  const read = readPioV31Spot(river);
  assert.equal(read.ok, true, read.reason);
  const strength = pioV31HoldingEquity(read, ['Ah', 'As']);
  assert.equal(strength.equity, 0.5, 'beats KQ, loses to the set of sevens');
  assert.equal(strength.opponentCombos, 2);
});

test('a verified ICM solve builds a sealed SOLVER_EXACT question with payouts, stacks and ICM EV grading', async () => {
  const { gradeCanonicalPolicyDecision } = await import('../src/lib/training/cacheTruthContract.mjs');
  const { gradeSolverPolicyAction } = await import('../src/lib/training/godModePolicyGrading.js');
  const bubbleRow = turnFacingBetRow((row, node) => {
    row.game_type = 'gto_v31_tourney_icm';
    row.scenario_hash = `v31:${R7}:icm.bubble:icm.bubble.target:abc`;
    node.node_context.objective = 'icm';
    node.node_context.table_size = 5;
    node.node_context.hero_position = 'BTN';
    node.node_context.opponent_position = 'BB';
    const state = node.complete_public_state;
    state.table_size = 5;
    state.positions = ['BB', 'BTN'];
    state.root_pot_chips = 500;
    state.pot_chips = 890;
    state.root_behind_chips = [2000, 2000];
    state.remaining_chips = [1610, 2000];
    state.to_call_chips = 390;
    state.contributions_chips = [390, 0];
    state.total_spent_chips = [390, 0];
    state.public_history = state.public_history.map((e) => ({
      ...e,
      position: e.position === 'UTG' ? 'BTN' : e.position === 'HJ' ? 'BTN' : 'BB',
      target_chips: e.family === 'bet' ? 390 : e.target_chips,
    }));
    state.utility = {
      objective: 'icm',
      utility_context: 'bubble',
      rake: [0, 0],
      icm_model: {
        model_id: 'authored.mtt.bubble.srp.20',
        oop_stack_chips: 2000,
        ip_stack_chips: 2000,
        root_pot_chips: 500,
        source_snapshot_checksum: '6affb2fe111a9d3855e30e57c5d6e6f22f316e568b2849c196859a6dfecb0410',
      },
    };
  });
  const built = buildPioV31Question(bubbleRow, HERO, { gameId: 'mtt-003' });
  assert.equal(built.ok, true, built.reason);
  const question = enforceTrainingQuestionContract(built.question);
  assert.equal(question.questionContract.valid, true, question.questionContract.issues.join('; '));
  assert.equal(validateSolverPolicyAnswer(built.policy).valid, true);
  assert.equal(trainingQuestionCampaignEligibility(question).eligible, true);
  assert.equal(built.policy.key.tournamentUtility.model, 'icm');
  assert.deepEqual(built.policy.key.payouts.map((p) => p.amount), [43.12, 24.76, 17.9, 14.22]);
  assert.equal(built.policy.chipEv.measuredByAction, false);
  assert.equal(built.policy.tournamentUtilityEv.measuredByAction, true);
  assert.match(question.question, /Bubble ICM \(5 left, 4 paid: 43\.12 \/ 24\.76 \/ 17\.9 \/ 14\.22\)/);
  assert.match(question.explanation, /BB-equivalent ICM payout equity/);

  const truthGrade = gradeCanonicalPolicyDecision(built.policy, 'call');
  assert.equal(truthGrade.valid, true);
  assert.equal(truthGrade.evLossMeasured, true);
  const foldGrade = gradeCanonicalPolicyDecision(built.policy, 'fold');
  assert.equal(foldGrade.evLossMeasured, true);
  assert.ok(foldGrade.evLoss > 0);
  const uiGrade = gradeSolverPolicyAction({ userAction: 'fold', policy: built.policy });
  assert.ok(uiGrade.evLoss > 0);
  assert.match(uiGrade.feedback, /BB eq\. ICM/);

  // Tampering the ICM snapshot checksum must fail closed.
  const tampered = structuredClone(bubbleRow);
  tampered.strategy_matrix_v2.nodes[0].complete_public_state.utility.icm_model.source_snapshot_checksum = '0'.repeat(64);
  const refused = buildPioV31Question(tampered, HERO, { gameId: 'mtt-003' });
  assert.equal(refused.ok, false);
  assert.equal(refused.reason, 'blocked_icm_payouts_and_field_stacks_not_in_row');
});

test('blocker sensitivity and river range metrics are measured directly from solver vectors', async () => {
  const { pioV31BlockerSensitivity, pioV31RangeMetrics } = await import('../src/lib/training/pioV31Equity.mjs');
  const river = turnFacingBetRow((row, node) => {
    const state = node.complete_public_state;
    for (const holder of [state, node.node_context]) holder.board = '2c7d9hJsKc';
    state.root_board = '2c7d9h';
    state.street = 'river'; node.node_context.street = 'river'; row.street = 'river';
    const aqClubs = pioV31ComboIndex(['Ac', 'Qc']);
    const aqSpades = pioV31ComboIndex(['As', 'Qs']);
    node.solver_ranges.IP = vector(0, { [aqClubs]: 1, [aqSpades]: 1 });
    node.solver_ranges.OOP = vector(0, { [pioV31ComboIndex(['7h', '7s'])]: 1, [pioV31ComboIndex(['4d', '3d'])]: 1 });
    node.frequencies.c[aqClubs] = 0.9; node.frequencies.f[aqClubs] = 0.1; node.frequencies.b1020[aqClubs] = 0;
    node.frequencies.c[aqSpades] = 0.2; node.frequencies.f[aqSpades] = 0.8; node.frequencies.b1020[aqSpades] = 0;
    node.action_evs_bb.c[aqClubs] = 1; node.action_evs_bb.f[aqClubs] = 0; node.action_evs_bb.b1020[aqClubs] = -1;
    node.policy_evs_bb[aqClubs] = 0.9;
    node.action_evs_bb.c[aqSpades] = -0.2; node.action_evs_bb.f[aqSpades] = 0; node.action_evs_bb.b1020[aqSpades] = -1;
    node.policy_evs_bb[aqSpades] = -0.04;
  });
  const read = readPioV31Spot(river);
  assert.equal(read.ok, true);
  const blocker = pioV31BlockerSensitivity(read, ['Ac', 'Qc']);
  assert.equal(blocker.handClass, 'AQs');
  assert.ok(Math.abs(blocker.swing - 0.7) < 1e-9);
  const metrics = pioV31RangeMetrics(read);
  assert.ok(metrics.heroRangeEquity > 0.45 && metrics.heroRangeEquity < 0.55);
});

test('Wave 2 explicit 3-bet and 2 BB straddle preflop lines seal cleanly and fail closed when pot math disagrees', () => {
  const WAVE2 = 'training-wave2-pio380-20261201';
  const threeBetRow = turnFacingBetRow((row, node) => {
    row.game_type = 'gto_v31_training_cash';
    row.scenario_hash = `v31:${WAVE2}:3bet_bb_btn_00_AsKd7c:abcd1234:11111111`;
    node.node_context.pot_type = '3bet';
    node.node_context.wave2_family = '3bet';
    node.node_context.hero_position = 'BTN';
    node.node_context.opponent_position = 'BB';
    const state = node.complete_public_state;
    state.positions = ['BB', 'BTN'];
    state.root_pot_chips = 2250;
    state.pot_chips = 2640;
    state.root_behind_chips = [8900, 8900];
    state.remaining_chips = [8510, 8900];
    state.to_call_chips = 390;
    state.contributions_chips = [390, 0];
    state.total_spent_chips = [390, 0];
    state.public_history = state.public_history.map((e) => ({
      ...e,
      position: e.position === 'UTG' ? 'BTN' : e.position === 'HJ' ? 'BTN' : 'BB',
      target_chips: e.family === 'bet' ? 390 : e.target_chips,
    }));
    node.line_proof.preflop_aggressor_solver_player = 0;
    node.line_proof.root_pot_chips = 2250;
    node.line_proof.effective_stack_chips = 8900;
    node.line_proof.preflop_line = {
      pot_type: '3bet',
      opener: 'BTN',
      open_chips: 250,
      three_bettor: 'BB',
      three_bet_chips: 1100,
      caller: 'BTN',
      straddle_bb: 0,
    };
  });
  const built3bp = buildPioV31Question(threeBetRow, HERO, { gameId: 'cash-007' });
  assert.equal(built3bp.ok, true, built3bp.reason);
  const q3bp = enforceTrainingQuestionContract(built3bp.question);
  assert.equal(q3bp.questionContract.valid, true, q3bp.questionContract.issues.join('; '));
  assert.equal(validateSolverPolicyAnswer(built3bp.policy).valid, true);
  assert.equal(trainingQuestionCampaignEligibility(q3bp).eligible, true);
  assert.match(q3bp.question, /3-bets to 11 BB/);
  assert.equal(q3bp.scenario.context.potType, '3BP');

  const straddleRow = turnFacingBetRow((row, node) => {
    row.game_type = 'gto_v31_training_cash';
    row.scenario_hash = `v31:${WAVE2}:straddle_btn_utg_00_AsKd7c:abcd5678:11111111`;
    node.node_context.pot_type = 'srp';
    node.node_context.wave2_family = 'straddle';
    node.node_context.hero_position = 'BTN';
    node.node_context.opponent_position = 'UTG';
    const state = node.complete_public_state;
    state.positions = ['UTG', 'BTN'];
    state.root_pot_chips = 1150;
    state.pot_chips = 1540;
    state.root_behind_chips = [9500, 9500];
    state.remaining_chips = [9110, 9500];
    state.to_call_chips = 390;
    state.contributions_chips = [390, 0];
    state.total_spent_chips = [390, 0];
    state.public_history = state.public_history.map((e) => ({
      ...e,
      position: e.position === 'UTG' ? 'BTN' : e.position === 'HJ' ? 'BTN' : 'UTG',
      target_chips: e.family === 'bet' ? 390 : e.target_chips,
    }));
    node.line_proof.preflop_aggressor_solver_player = 1;
    node.line_proof.root_pot_chips = 1150;
    node.line_proof.effective_stack_chips = 9500;
    node.line_proof.preflop_line = {
      pot_type: 'srp',
      straddle_bb: 2,
      straddler: 'UTG',
      opener: 'BTN',
      open_chips: 500,
      caller: 'UTG',
    };
  });
  const builtStraddle = buildPioV31Question(straddleRow, HERO, { gameId: 'cash-019' });
  assert.equal(builtStraddle.ok, true, builtStraddle.reason);
  const qStraddle = enforceTrainingQuestionContract(builtStraddle.question);
  assert.equal(qStraddle.questionContract.valid, true, qStraddle.questionContract.issues.join('; '));
  assert.match(qStraddle.question, /2 BB UTG Live Straddle/);
  assert.match(qStraddle.question, /posts a 2 BB live straddle/);

  // Tampering root_pot_chips so preflop_line math disagrees must fail closed.
  const tampered = structuredClone(threeBetRow);
  tampered.strategy_matrix_v2.nodes[0].complete_public_state.root_pot_chips = 2500;
  const refused = buildPioV31Question(tampered, HERO, { gameId: 'cash-007' });
  assert.equal(refused.ok, false);
  assert.equal(refused.reason, 'blocked_preflop_line_not_reconstructible');
});

test('UniversalDynamicTable explanationMatchesScenario does not reject solver explanations containing percentages like 95% or 53%', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../src/components/training/games/UniversalDynamicTable.jsx', import.meta.url), 'utf8');
  const match = src.match(/function explanationMatchesScenario\(text, scenario\) \{[\s\S]*?\n\}/);
  assert.ok(match, 'explanationMatchesScenario must exist in UniversalDynamicTable.jsx');
  const explanationMatchesScenario = new Function('text', 'scenario', `${match[0]}\nreturn explanationMatchesScenario(text, scenario);`);
  const solverExpl = 'PioSOLVER strategy for Qc 7s at this exact node: Bet 8.68 BB (95% Pot) 100% (EV +8.73 BB), Check 0% (EV +2.10 BB), Bet 4.84 BB (53% Pot) 0% (EV +7.10 BB). Against the opponent\'s solved range here, Qc 7s has 91% showdown equity.';
  assert.equal(
    explanationMatchesScenario(solverExpl, { heroHand: 'Q7o', board: 'Ks 9d 7c 4h 2s' }),
    true,
    'Percentages like 95%, 53%, 91% must never be mistaken for offsuit/pair hand tokens',
  );
  // Genuine wrong-hand leakage (e.g. explaining AKo on a Q7o hand) must still be caught.
  assert.equal(
    explanationMatchesScenario('With AKo on this river you should check back.', { heroHand: 'Q7o', board: 'Ks 9d 7c 4h 2s' }),
    false,
  );
});

test('Postgres ICM EV grading parity migration supports tournamentUtilityEv in both grading functions', async () => {
  const fs = await import('node:fs');
  const sql = fs.readFileSync(new URL('../supabase/migrations/20261202020000_training_icm_ev_grade_parity.sql', import.meta.url), 'utf8');
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.fn_training_cache_grade/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.fn_training_grade_delivered_policy_v1/);
  const matches = sql.match(/tournamentUtilityEv,measuredByAction/g) || [];
  assert.ok(matches.length >= 2, 'Both Postgres grading functions must recognize tournamentUtilityEv.measuredByAction');
});

test('Wave 4 Spin explicit limped pots (BTN limp, SB complete) and HU Spin SRP seal cleanly and fail closed on pot mismatch', () => {
  const WAVE4 = 'training-wave4-spin-pio380-20261202';
  const btnLimpRow = turnFacingBetRow((row, node) => {
    row.game_type = 'gto_v31_training_spin';
    row.stack_depth = 20;
    row.scenario_hash = `v31:${WAVE4}:wave4-btnlimp-20bb-f01-AsKd7c:abcd1234:11111111`;
    node.node_context.game_family = 'spins';
    node.node_context.objective = 'chip_ev';
    node.node_context.utility_context = 'chip_ev';
    node.node_context.pot_type = 'limped';
    node.node_context.wave4_family = 'btn_limp';
    node.node_context.table_size = 3;
    node.node_context.hero_position = 'BTN';
    node.node_context.opponent_position = 'BB';
    const state = node.complete_public_state;
    state.table_size = 3;
    state.positions = ['BB', 'BTN'];
    state.root_pot_chips = 250;
    state.pot_chips = 350;
    state.root_behind_chips = [1900, 1900];
    state.remaining_chips = [1800, 1900];
    state.to_call_chips = 100;
    state.contributions_chips = [100, 0];
    state.total_spent_chips = [100, 0];
    state.utility = { objective: 'chip_ev', icm_model: null, rake: [0, 0], utility_context: 'chip_ev' };
    state.public_history = state.public_history.map((e) => ({
      ...e,
      position: e.solver_player === 0 ? 'BB' : 'BTN',
      target_chips: e.family === 'bet' ? 100 : e.target_chips,
    }));
    node.line_proof.preflop_aggressor_solver_player = 1;
    node.line_proof.root_pot_chips = 250;
    node.line_proof.effective_stack_chips = 1900;
    node.line_proof.preflop_line = {
      pot_type: 'limped',
      limper: 'BTN',
      checker: 'BB',
      limp_chips: 100,
    };
  });
  const builtBtnLimp = buildPioV31Question(btnLimpRow, HERO, { gameId: 'spins-003' });
  assert.equal(builtBtnLimp.ok, true, builtBtnLimp.reason);
  const qBtn = enforceTrainingQuestionContract(builtBtnLimp.question);
  assert.equal(qBtn.questionContract.valid, true, qBtn.questionContract.issues.join('; '));
  assert.match(qBtn.question, /3-Handed Spin, 20 BB hero stack, chip EV \(no ICM\), no ante\./);
  assert.match(qBtn.question, /You limp for 1 BB from the Button, the Small Blind folds, and the Big Blind checks\./);

  const tampered = structuredClone(btnLimpRow);
  tampered.strategy_matrix_v2.nodes[0].complete_public_state.root_pot_chips = 300;
  const refused = buildPioV31Question(tampered, HERO, { gameId: 'spins-003' });
  assert.equal(refused.ok, false);
  assert.equal(refused.reason, 'blocked_preflop_line_not_reconstructible');
});

test('Wave 5 4-bet pots, 12 BB BBA Stop & Go, Node-Locked exploits, and 5% raked cash seal cleanly and fail closed on tampering', () => {
  const WAVE5 = 'training-wave5-pio380-20261202';
  const fourBetRow = turnFacingBetRow((row, node) => {
    row.game_type = 'gto_v31_training_cash';
    row.stack_depth = 100;
    row.scenario_hash = `v31:${WAVE5}:wave5-4bet-100bb-f01-AsKd7c:abcd1234:11111111`;
    node.node_context.pot_type = '4bet';
    node.node_context.wave5_family = 'cash_4bet';
    node.node_context.hero_position = 'BTN';
    node.node_context.opponent_position = 'BB';
    const state = node.complete_public_state;
    state.positions = ['BB', 'BTN'];
    state.root_pot_chips = 4850;
    state.pot_chips = 5240;
    state.root_behind_chips = [7600, 7600];
    state.remaining_chips = [7210, 7600];
    state.to_call_chips = 390;
    state.contributions_chips = [390, 0];
    state.total_spent_chips = [390, 0];
    state.public_history = state.public_history.map((e) => ({ ...e, position: e.solver_player === 0 ? 'BB' : 'BTN', target_chips: e.family === 'bet' ? 390 : e.target_chips }));
    node.line_proof.preflop_aggressor_solver_player = 1;
    node.line_proof.root_pot_chips = 4850;
    node.line_proof.effective_stack_chips = 7600;
    node.line_proof.preflop_line = {
      pot_type: '4bet',
      opener: 'BTN',
      open_chips: 250,
      three_bettor: 'BB',
      three_bet_chips: 1100,
      four_bettor: 'BTN',
      four_bet_chips: 2400,
      caller: 'BB',
      dead_chips: 50,
    };
  });
  const built4bp = buildPioV31Question(fourBetRow, HERO, { gameId: 'cash-008' });
  assert.equal(built4bp.ok, true, built4bp.reason);
  const q4bp = enforceTrainingQuestionContract(built4bp.question);
  assert.equal(q4bp.questionContract.valid, true, q4bp.questionContract.issues.join('; '));
  assert.match(q4bp.question, /you 4-bet to 24 BB/i);
  assert.equal(q4bp.scenario.context.potType, '4BP');

  const tampered4bp = structuredClone(fourBetRow);
  tampered4bp.strategy_matrix_v2.nodes[0].complete_public_state.root_pot_chips = 4900;
  assert.equal(buildPioV31Question(tampered4bp, HERO, { gameId: 'cash-008' }).ok, false);

  const rakedRow = turnFacingBetRow((row, node) => {
    row.game_type = 'gto_v31_training_cash_raked';
    row.scenario_hash = `v31:${WAVE5}:wave5-raked5-100bb-f01-AsKd7c:abcd5678:11111111`;
    node.node_context.wave5_family = 'cash_raked_5pct';
    node.complete_public_state.utility = { objective: 'cash_ev', icm_model: null, rake: [0.05, 200], utility_context: 'cash_ev' };
  });
  const builtRaked = buildPioV31Question(rakedRow, HERO, { gameId: 'cash-025' });
  assert.equal(builtRaked.ok, true, builtRaked.reason);
  assert.match(builtRaked.question.question, /5% rake \(2 BB cap\)/);
  assert.equal(builtRaked.policy.key.rake.percent, 5);
  assert.equal(builtRaked.policy.key.rake.capBb, 2);

  // Non-raked families must still fail closed on non-zero rake
  const badRake = structuredClone(fourBetRow);
  badRake.strategy_matrix_v2.nodes[0].complete_public_state.utility.rake = [0.05, 200];
  assert.equal(buildPioV31Question(badRake, HERO, { gameId: 'cash-008' }).reason, 'rake_not_zero');
});

import { reconcileAnswerKey } from '../src/utils/trainingApiUtils.js';
import { validFixedFlopEvidence } from '../src/lib/training/fixedFlopPractice.mjs';
import { sealPioV31Fixture } from '../tests/helpers/pioV31RecordedTableFixture.mjs';
import { applyDifficultyToQuestion as presentFlop } from '../src/lib/training/difficultyQuestionContract.mjs';
import { gradeTrainingAnswer as gradeFlop } from '../src/lib/training/answerGradingContract.mjs';
import { trainingQuestionReviewPrerequisites, reviewedPresentationMatches, validateReviewedRoundVariety } from '../src/lib/training/questionReviewContract.mjs';

function recordedFlopFixture(board) {
  const row = turnFacingBetRow();
  const n = row.strategy_matrix_v2.nodes[0];
  const state = n.complete_public_state;
  const id = 'training80.UTG.BB.' + board;
  row.scenario_hash = 'v31:training.cash.six.srp.80.20261213:' + id + ':' + id + '.cbet:3a0ba3efc51735c9';
  row.street = 'flop';
  n.node = 'r:0:c';
  Object.assign(n.node_context, { board, street: 'flop', game_family: 'cash', utility_context: 'cash_ev',
    node_role: 'cbet', depth_bucket: 80 });
  Object.assign(state, { node: n.node, board, root_board: board, street: 'flop', pot_chips: 680,
    to_call_chips: 0, remaining_chips: [8000,8000], total_spent_chips: [0,0], contributions_chips: [0,0],
    public_history: state.public_history.slice(0,1) });
  Object.assign(n.line_proof, { schema: 'smarter-poker.pio-line-proof.v2', manifest_checksum: HEX64,
    effective_stack_chips: 8000, icm_source_snapshot: null,
    preflop_line: { pot_type: 'srp', opener: 'UTG', caller: 'BB', open_chips: 315, ante_chips: 0 } });
  const starts = [10000,9350,12150,11000,8100,8315];
  n.line_proof.table_start.seats.forEach((seat,i) => { seat.starting_chips = starts[i]; });
  const hero = pioV31ComboIndex(HERO);
  n.action_specs = {}; n.frequencies = {}; n.action_evs_bb = {};
  for (const [code,prob] of Object.entries({ c: 0.7, b170: 0.2, b340: 0.08, b510: 0.02 })) {
    n.action_specs[code] = { family: code === 'c' ? 'check' : 'bet', all_in: false };
    n.frequencies[code] = vector(0, { [hero]: prob });
    n.action_evs_bb[code] = vector(null, { [hero]: 1 });
  }
  n.policy_evs_bb = vector(null, { [hero]: 1 });
  return sealPioV31Fixture(row);
}

test('only the dedicated 80 BB flop exercise may repeat depth across independently recorded boards', () => {
  const rows = ['Ks7c7d','Qd4h4c'].map(recordedFlopFixture);
  const questions = rows.map(row => {
    const result = buildPioV31Question(row, HERO, { gameId: 'cash-002' });
    assert.equal(result.ok, true, result.reason);
    assert.deepEqual(pioV31GamesForSpot(pioV31SpotMeta(row)), ['cash-002']);
    assert.match(result.question.question, /80 BB effective on the flop/i);
    assert.match(result.question.question, /authored preflop ranges/i);
    assert.match(result.question.question, /You started with 100 BB/);
    assert.match(result.question.question, /Preflop: You raise .*HJ folds, CO folds, BTN folds, SB folds, the Big Blind calls/);
    assert.equal(result.question.question.match(/no rake/gi).length, 1);
    const prereqs = trainingQuestionReviewPrerequisites(result.question);
    assert.ok(prereqs.eligible, prereqs.reason);
    const canonical = enforceTrainingQuestionContract(result.question);
    for (const mode of ['beginner', 'standard', 'expert', 'simple', 'grouped', 'exact']) {
      const served = presentFlop(canonical, mode);
      assert.ok(reviewedPresentationMatches(canonical, served), mode);
      for (const option of served.options) {
        const { grade } = gradeFlop({ canonicalQuestion: canonical, selectedAnswer: option.id, difficultyMode: mode });
        assert.equal(grade.solverVerified, true);
        assert.equal(grade.evLossMeasured, true);
        assert.equal(grade.evLoss, 0, 'all four actions have equal EV');
        const expected = { check: 'best', bet_170: 'best', bet_340: 'correct', bet_510: 'inaccuracy' };
        assert.equal(grade.classification, expected[option.id], option.id);
        assert.equal(grade.isCorrect, option.id !== 'bet_510');
        assert.match(served.explanation, /rarer play can miss credit even with zero EV loss/i);
        assert.doesNotMatch(served.explanation, /EV of the optimal line/i);
      }
    }
    return canonical;
  });
  assert.ok(validateReviewedRoundVariety(questions).eligible);
  const evidence = {
    convergence: { unit: 'percent_of_root_pot', maximum: 1, exploitability: 0.4 },
    reach: { condition: 'holding_and_flop', manifestChecksum: HEX64, ipWeight: 1,
      oopCompatibleOnBoard: 40, oopCompatibleAfterCheck: 30 },
    pathProbability: 0.75,
  };
  assert.equal(validFixedFlopEvidence(questions[0], evidence), true);
  for (const mutate of [
    e => { e.convergence.maximum = 1.1; }, e => { e.convergence.unit = 'chips'; },
    e => { e.reach.manifestChecksum = 'b'.repeat(64); }, e => { e.reach.ipWeight = 0; },
    e => { e.reach.oopCompatibleAfterCheck = 41; }, e => { e.pathProbability = 0.8; },
  ]) {
    const bad = structuredClone(evidence);
    mutate(bad);
    assert.equal(validFixedFlopEvidence(questions[0], bad), false);
  }
  assert.equal(validateReviewedRoundVariety([questions[0], questions[0]]).eligible, false);
  assert.equal(buildPioV31Question(rows[0], HERO, { gameId: 'cash-003' }).ok, false);
  for (const mutate of [
    row => { row.machine_id = 'M2'; },
    row => { row.stack_depth = 100; },
    row => { row.strategy_matrix_v2.nodes[0].line_proof.schema = 'smarter-poker.pio-line-proof.v1'; },
    row => { row.strategy_matrix_v2.nodes[0].node_context.node_role = 'probe'; },
  ]) {
    const changed = structuredClone(rows[0]);
    mutate(changed);
    assert.equal(buildPioV31Question(sealPioV31Fixture(changed), HERO, { gameId: 'cash-002' }).ok, false);
  }
  for (const change of [
    q => { q.gameId = 'cash-003'; }, q => { q.scenario.heroStack = 79; },
    q => { q.solverPolicy.sourceArtifact.machineId = 'M2'; },
    q => { q.solverPolicy.sourceArtifact.scenarioHash = 'v31:other:unrelated'; },
  ]) {
    const altered = structuredClone(questions);
    change(altered[1]);
    assert.equal(validateReviewedRoundVariety(altered).eligible, false);
  }
});

test('exact flop key and explanation survive cache reads even when top actions tie', () => {
  const row = recordedFlopFixture('Ks7c7d');
  const node = row.strategy_matrix_v2.nodes[0];
  const index = pioV31ComboIndex(HERO);
  node.frequencies.c[index] = 0.45;
  node.frequencies.b170[index] = 0.45;
  const built = buildPioV31Question(sealPioV31Fixture(row), HERO, { gameId: 'cash-002' });
  assert.ok(built.ok, built.reason);
  const canonical = enforceTrainingQuestionContract(built.question);
  assert.equal(canonical.correctAnswer, 'bet_170');
  const after = reconcileAnswerKey(structuredClone(canonical));
  assert.equal(after.correctAnswer, canonical.correctAnswer);
  assert.equal(after.explanation, canonical.explanation);
  assert.deepEqual(after, canonical);
});

test('renormalizing 70/20/8/2 at the cache boundary preserves the reviewed packet', () => {
  const built = buildPioV31Question(recordedFlopFixture('Ks7c7d'), HERO, { gameId: 'cash-002' });
  const canonical = enforceTrainingQuestionContract(built.question);
  const cached = structuredClone(canonical);
  cached.solverPolicy.distribution.check = 0.7000000000000001;
  assert.deepEqual(reconcileAnswerKey(structuredClone(cached)), cached);
  cached.solverPolicy.distribution.check = 0.699;
  assert.equal(reconcileAnswerKey(cached).answerKeyReconciled, true);
});

test('Mixed Strategies requires the exact second-purpose M1 holding and two substantive frequencies', async () => {
  const { matchesMixedFlopScope } = await import('../src/lib/training/fixedFlopPractice.mjs');
  const { resolveArenaPresetForGame } = await import('../src/lib/training/trainingPresets.mjs');
  const { flopFrequencyFeedback } = await import('../src/lib/training/reviewedHandPresentation.mjs');
  const gameId = 'cash-021';
  const artifactId = '868070a4-9ea1-5056-9171-0b73c2670a6d';
  const fixture = {
    gameId, id: 'pio31:cash-021:' + artifactId + ':Kc7c', heroCards: ['7c', 'Kc'],
    solverPolicy: {
      key: { holding: ['Kc', '7c'] },
      sourceArtifact: {
        artifactId, machineId: 'M1',
        manifestChecksum: '2ae40229e43812a5759e3ae3bfe15a62b99be231dc583d134a29dc47ddc7a525',
        sourceArtifactChecksum: 'e4796bf00e99a9d1316ab1a87a888fc8e4683f79198bb107f92fdf2c603c314b',
      },
      actions: [0.8, 0.2, 0, 0].map(frequency => ({ frequency })),
    },
  };
  assert.equal(matchesMixedFlopScope(fixture), true);
  for (const change of [
    q => { q.gameId = 'cash-022'; },
    q => { q.id += ':copy'; },
    q => { q.heroCards = ['9d', 'Kd']; },
    q => { q.solverPolicy.key.holding = ['Kd', '9d']; },
    q => { q.solverPolicy.sourceArtifact.machineId = 'M2'; },
    q => { q.solverPolicy.sourceArtifact.artifactId = 'another'; },
    q => { q.solverPolicy.sourceArtifact.manifestChecksum = '0'.repeat(64); },
    q => { q.solverPolicy.sourceArtifact.sourceArtifactChecksum = '0'.repeat(64); },
    q => { q.solverPolicy.actions[0].frequency = 0.800001; },
    q => { q.solverPolicy.actions[1].frequency = 0.199999; },
  ]) {
    const q = structuredClone(fixture);
    change(q);
    assert.equal(matchesMixedFlopScope(q), false);
  }
  const spot = { ...pioV31SpotMeta(recordedFlopFixture('Ks7c7d')), id: artifactId };
  assert.deepEqual(pioV31GamesForSpot(spot), ['cash-002', 'cash-006', gameId, 'cash-022']);
  assert.equal(buildPioV31Question(recordedFlopFixture('Ks7c7d'), HERO, { gameId }).ok, false);
  const preset = resolveArenaPresetForGame(gameId);
  assert.equal(preset.stackDepthBb, 80);
  assert.equal(preset.variant, 'nlh');
  assert.equal(preset.heroPosition, undefined);
  assert.equal(flopFrequencyFeedback(gameId, {
    frequencyGrade: { mode: 'rng-adherence', assignedAction: 'check', isCorrect: true },
    options: [{ id: 'check' }],
  }).target, 'check');
});

test('position and texture authorize distinct M1 holdings on 35 flops and preserve every earlier scope', async () => {
  const { readFileSync } = await import('node:fs');
  const { lessonHoldingFor, matchesFixedFlopScope } = await import('../src/lib/training/fixedFlopPractice.mjs');
  const { normalizeHolding } = await import('../src/lib/training/solverPolicyContract.js');
  const { resolveArenaPresetForGame } = await import('../src/lib/training/trainingPresets.mjs');
  const { suitComparisonEvidence, SUIT_COMPARISON_COUNT } = await import('../src/lib/training/suitComparison.mjs');
  const packets = name => JSON.parse(readFileSync(
    new URL('../docs/training/reviews/2026-12-13-' + name + '.json', import.meta.url),
  )).packets.map(p => p.question);
  const base = packets('flop');
  const used = new Set();
  const reserve = (id, cards) => {
    const key = id + ':' + [...cards].sort().join('');
    assert(!used.has(key), key);
    used.add(key);
  };
  for (const q of [...base, ...packets('mixed-strategies')]) {
    assert(matchesFixedFlopScope(q));
    reserve(q.solverPolicy.sourceArtifact.artifactId, q.heroCards);
  }
  for (let i = 0; i < SUIT_COMPARISON_COUNT; i++) {
    const pair = suitComparisonEvidence(i);
    for (const option of pair.options) reserve(pair.sourceId, option.holding.match(/../g));
  }
  assert.equal(base.length, 35);
  assert.equal(used.size, 145);
  for (const gameId of ['cash-006', 'cash-022']) {
    const preset = resolveArenaPresetForGame(gameId);
    assert.equal(preset.stackDepthBb, 80);
    assert.equal(preset.variant, 'nlh');
    assert.equal(preset.heroPosition, undefined);
    const holdings = new Set();
    for (const original of base) {
      const source = original.solverPolicy.sourceArtifact;
      const heroCards = lessonHoldingFor(gameId, source).match(/../g);
      const holding = normalizeHolding(heroCards);
      reserve(source.artifactId, heroCards);
      assert.equal(new Set([...heroCards, ...original.boardCards]).size, 5);
      holdings.add(holding.join(''));
      const identity = {
        gameId, heroCards, id: 'pio31:' + gameId + ':' + source.artifactId + ':' + holding.join(''),
        solverPolicy: { key: { holding }, sourceArtifact: source, actions: original.solverPolicy.actions },
      };
      assert(matchesFixedFlopScope(identity));
      assert(!matchesFixedFlopScope({ ...identity, heroCards: original.heroCards }));
      assert(!matchesFixedFlopScope({ ...identity, gameId: gameId === 'cash-006' ? 'cash-022' : 'cash-006' }));
      for (const patch of [{ machineId: 'M2' }, { artifactId: 'unknown' }, { sourceArtifactChecksum: '0'.repeat(64) }]) {
        assert.equal(lessonHoldingFor(gameId, { ...source, ...patch }), null);
      }
      assert.equal(lessonHoldingFor('cash-025', source), null);
    }
    assert.equal(holdings.size, 35);
  }
  assert.equal(used.size, 215);
});

test('flop coaching uses the exact rounded chip bet and all five visible cards', async () => {
  const { flopTexture, positionExample } = await import('../src/lib/training/pioV31Question.mjs');
  assert.match(positionExample('BB', 6.5, 1.62), /Big Blind.*6\.5 BB.*1\.62 BB.*9\.74 BB/);
  assert.match(positionExample('SB', 6.5, 4.88), /Small Blind.*16\.26 BB/);
  assert.match(flopTexture(['Ks', 'Kh', '3d'], ['Ac', 'Qh']), /paired and rainbow.*cannot make a flush/i);
  assert.match(flopTexture(['Ad', 'Ks', '8c'], ['4c', '5c']), /rainbow.*clubs.*two more/i);
  assert.match(flopTexture(['Kh', 'Qd', 'Jh'], ['8h', 'Qh']), /two-tone.*hearts.*one more/i);
  assert.match(flopTexture(['Jd', '6d', '4d'], ['8d', 'Qd']), /monotone.*diamonds.*already have a flush/i);
});

test('range coaching reads the signed manifest for a recorded flop and refuses a mismatched source', async () => {
  const { readFileSync } = await import('node:fs');
  const { buildPioV31WhyAnalysis } = await import('../src/lib/training/pioV31WhyEngine.mjs');
  const source = recordedFlopFixture('Ks7c7d');
  for (const route of ['node-range-matrix', 'ask-matrix', 'texture-aggregate', 'rake-comparison', 'nodelock-diff', 'node-chain']) {
    const api = readFileSync(new URL('../pages/api/training/' + route + '.js', import.meta.url), 'utf8');
    const queries = [...api.matchAll(/\.select\('([^']*strategy_matrix_v2[^']*)'\)/g)];
    assert.ok(queries.length, route + ' projection missing');
    for (const [, columns] of queries) {
      const row = Object.fromEntries(columns.split(/,\s*/).map(key => [key, source[key]]));
      const validated = readPioV31Spot(row);
      assert.equal(validated.ok, true, route + ' ' + validated.reason);
      if (route === 'node-range-matrix') assert.ok(buildPioV31WhyAnalysis(validated, HERO));
      for (const manifest_checksum of [undefined, 'wrong']) {
        assert.equal(readPioV31Spot({ ...row, manifest_checksum }).reason, 'recorded_source_inconsistent');
      }
    }
  }
});
