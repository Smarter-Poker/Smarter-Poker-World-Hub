/**
 * CHART QUESTION NODE GUARD
 * ─────────────────────────────────────────────────────────────────────────
 * memory_charts_gold holds TWO node types, distinguishable by hand_matrix
 * keys: open-shove charts store { push|shove, fold }, and BB-defence charts
 * (villain_action 'sb_push') store { call, fold }.
 *
 * The March-2026 cache generation read ONLY push/shove: every hand in a
 * call-node chart fell through `|| 0` and graded as a 100% fold — including
 * AA — while the question text still said "Push or Fold?". 316 provably
 * defective rows had to be purged from training_question_cache
 * (migration 20260806). This test pins the fixed generator so the bug class
 * cannot ship again:
 *
 *   • push-node charts read the source push frequency but expose the canonical
 *     `all_in` action id while retaining player-facing Push/Fold copy;
 *   • call-node charts grade from the call frequency, render literal Yes/No
 *     options for "Should you call?", and never say "Push";
 *   • villain_action codes render as human text, never raw ('sb_push');
 *   • a hand whose frequency the code cannot read produces NULL, not "fold" —
 *     refusing beats fabricating an answer.
 *
 * The engine imports webpack-resolved modules, so the two methods under test
 * are extracted from source and evaluated standalone (same technique as
 * equity-worker-parity.test.mjs). If extraction breaks because the code
 * moved, that is a real signal this guard needs re-pointing — fail loudly.
 *
 * Run: node --test __tests__/chart-question-node.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    alignQuestionToCanonicalPolicy,
    gradeCanonicalPolicyDecision,
} from '../src/lib/training/cacheTruthContract.mjs';
import {
    CHART_RAISE_OPEN_BB,
    SolverPolicyService,
    TOURNAMENT_PKO_6MAX_CHART_GAME_TYPE,
    chartRaiseOpenerSeat,
} from '../src/services/SolverPolicyService.js';
import { chartScenarioFields, deriveChartTable } from '../src/lib/training/chartTableView.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENGINE = path.join(ROOT, 'src/engines/DeterministicGTOEngine.js');

function loadChartBuilder() {
    const src = fs.readFileSync(ENGINE, 'utf8');
    const slice = (startPat, endPat) => {
        const s = src.indexOf(startPat);
        assert.ok(s >= 0, `extraction anchor missing from DeterministicGTOEngine.js: ${startPat.slice(0, 60)}`);
        const e = src.indexOf(endPat, s);
        assert.ok(e >= 0, 'extraction end anchor missing');
        return src.slice(s, e);
    };
    const parseFn = slice('function parseHandToCards', '\n}') + '\n}';
    const buildQ = 'function buildChartQuestion'
        + slice('buildChartQuestion(chart, level) {', '\n    }').slice('buildChartQuestion'.length) + '\n}';
    const buildE = 'function buildChartExplanation'
        + slice('buildChartExplanation(heroHand, chart, yesFreq, correctAction, isCallNode = false) {', '\n    }').slice('buildChartExplanation'.length) + '\n}';
    const buildR = 'function buildRaiseChartExplanation'
        + slice('buildRaiseChartExplanation(heroHand, chart, opener, yesFreq, correctAction) {', '\n    }').slice('buildRaiseChartExplanation'.length) + '\n}';
    const buildP = 'function buildPkoChartExplanation'
        + slice('buildPkoChartExplanation(heroHand, chart, yesFreq, correctAction, isCallNode = false, jamOpener = null) {', '\n    }').slice('buildPkoChartExplanation'.length) + '\n}';
    // The builder's imports: the real chart-table module and the re-jam/PKO
    // chart nodes of SolverPolicyService.
    const factory = new Function(
        'deriveChartTable', 'chartScenarioFields', 'chartRaiseOpenerSeat', 'CHART_RAISE_OPEN_BB', 'TOURNAMENT_PKO_6MAX_CHART_GAME_TYPE',
        parseFn + '\n' + buildE + '\n' + buildR + '\n' + buildP + '\n'
        + buildQ.replace('this.buildChartExplanation', 'buildChartExplanation')
            .replace('this.buildRaiseChartExplanation', 'buildRaiseChartExplanation')
            .replace('this.buildPkoChartExplanation', 'buildPkoChartExplanation')
        + '\nreturn { buildChartQuestion };'
    );
    return factory(deriveChartTable, chartScenarioFields, chartRaiseOpenerSeat, CHART_RAISE_OPEN_BB, TOURNAMENT_PKO_6MAX_CHART_GAME_TYPE).buildChartQuestion;
}

const PUSH_CHART = {
    chart_id: 'c1', game_type: 'Cash', created_at: '2026-09-07T00:00:00.000Z',
    hero_position: 'UTG', stack_depth: 10, villain_action: 'fold_to_hero',
    hand_matrix: { AA: { push: 1.0, fold: 0.0 }, '72o': { push: 0.0, fold: 1.0 } },
};
const CALL_CHART = {
    chart_id: 'c2', game_type: 'Cash', created_at: '2026-09-07T00:00:00.000Z',
    hero_position: 'BB', stack_depth: 10, villain_action: 'sb_push',
    hand_matrix: { AA: { call: 1.0, fold: 0.0 }, '83o': { call: 0.0, fold: 1.0 } },
};

/** Deterministic hand pick: pin Math.random for the duration of one build. */
function build(buildChartQuestion, chart, hand) {
    const hands = Object.keys(chart.hand_matrix);
    const orig = Math.random;
    Math.random = () => hands.indexOf(hand) / hands.length;
    try { return buildChartQuestion(chart, 1); } finally { Math.random = orig; }
}

function alignWithChartPolicy(question, chart) {
    const solverPolicy = new SolverPolicyService().answerFromChart(chart, {
        holding: question.heroCards,
    });
    return alignQuestionToCanonicalPolicy({ ...question, solverPolicy });
}

test('push-node charts grade from the push frequency', () => {
    const b = loadChartBuilder();
    const aa = build(b, PUSH_CHART, 'AA');
    assert.equal(aa.correctAnswer, 'all_in', 'AA must be an all-in in an open-shove chart');
    assert.equal(aa.correctAnswerText, 'Push All-In');
    assert.match(aa.question, /Push or Fold\?$/);
    assert.match(aa.question, /You are first to act Under The Gun/, 'UTG is first to act preflop and must never say action folds to you');
    assert.doesNotMatch(aa.question, /Action folds to you/i);
    assert.equal(aa.scenario.action, 'You are first to act');
    const coChart = { ...PUSH_CHART, hero_position: 'CO', game_type: 'MTT' };
    const coAa = build(b, coChart, 'AA');
    assert.match(coAa.question, /Action folds to you in CO/);
    assert.equal(coAa.scenario.pot, 2.5, 'tournament charts must include the 1 BB Big Blind Ante (0.5 + 1.0 + 1.0 = 2.5 BB)');
    assert.equal(coAa.scenario.ante, 1);
    assert.deepEqual(aa.options.map(o => o.id), ['all_in', 'fold']);
    assert.deepEqual(aa.options.map(o => o.text), ['Push All-In', 'Fold']);
    assert.equal(aa.gtoFrequencies.all_in, 100);
    assert.equal(aa.frequencies.all_in, 1);
    assert.match(aa.explanation, /100%/);
    assert.match(aa.explanation, /Push All-In is the chart's primary action/);
    assert.match(aa.explanation, /No per-action EV or payout model is included/);
    assert.doesNotMatch(aa.explanation, /\bICM:/, 'a cash chart must not invent an ICM model');
    assert.doesNotMatch(aa.explanation, /only a 100% push/i, 'an all-in answer must not render fold coaching');
    assert.equal(build(b, PUSH_CHART, '72o').correctAnswer, 'fold');
});

test('sparse positive-only push charts emit both push and omitted fold hands', () => {
    const b = loadChartBuilder();
    const sparseChart = {
        chart_id: 'c_sparse', game_type: 'MTT', created_at: '2026-09-07T00:00:00.000Z',
        hero_position: 'CO', stack_depth: 6, villain_action: 'fold_to_hero',
        hand_matrix: { AA: { push: 1.0 }, KK: { push: 1.0 }, A8o: { push: 1.0 } },
    };
    const pushQ = b(sparseChart, 1, { preferFold: false, isTournament: true });
    const foldQ = b(sparseChart, 1, { preferFold: true, isTournament: true });
    assert.equal(pushQ.correctAnswer, 'all_in');
    assert.equal(pushQ.scenario.pot, 2.5);
    assert.equal(foldQ.correctAnswer, 'fold');
    assert.equal(foldQ.gtoFrequencies.all_in, 0);
    assert.equal(foldQ.gtoFrequencies.fold, 100);
    assert.equal(foldQ.scenario.pot, 2.5);
    assert.ok(!Object.prototype.hasOwnProperty.call(sparseChart.hand_matrix, foldQ.heroHand));
});

test('call-node charts grade from the call frequency and render a call decision', () => {
    const b = loadChartBuilder();
    const aa = build(b, CALL_CHART, 'AA');
    assert.equal(aa.correctAnswer, 'call', 'AA facing a shove is a call, NEVER a fold — this exact bug shipped once');
    assert.equal(aa.correctAnswerText, 'Yes');
    assert.match(aa.question, /Should you call\?$/);
    assert.match(aa.question, /Action folds to the Small Blind, who raises all-in/);
    assert.ok(!aa.question.includes('sb_push'), 'raw villain_action codes must never reach the question text');
    assert.deepEqual(aa.options.map(o => o.id), ['call', 'fold']);
    assert.deepEqual(aa.options.map(o => o.text), ['Yes', 'No']);
    assert.equal(aa.gtoFrequencies.call, 100);

    const trash = build(b, CALL_CHART, '83o');
    assert.equal(trash.correctAnswer, 'fold');
    assert.ok(!/push/i.test(trash.explanation), 'call-node explanations must not use shove language');
});

test('an unreadable hand entry yields null, never a fabricated fold', () => {
    const b = loadChartBuilder();
    const q = build(b, { ...PUSH_CHART, hand_matrix: { AA: { weird: 1 } } }, 'AA');
    assert.equal(q, null);
});

test('mixed-frequency hands stay answerable and self-consistent', () => {
    const b = loadChartBuilder();
    const chart = {
        ...PUSH_CHART,
        hand_matrix: { A5s: { push: 0.62, fold: 0.38 }, KTo: { push: 0.31, fold: 0.69 } },
    };
    const a5 = build(b, chart, 'A5s');
    assert.equal(a5.correctAnswer, 'all_in');
    assert.equal(a5.gtoFrequencies.all_in, 62);
    assert.equal(a5.options.find(o => o.id === 'all_in').frequency, 62);
    assert.equal(a5.options.find(o => o.id === 'all_in').text, 'Push All-In');
    assert.equal(a5.scenario.isMixedStrategy, true);
    const kt = build(b, chart, 'KTo');
    assert.equal(kt.correctAnswer, 'fold');
});

test('an exact 50/50 Push/Fold chart mix remains tied through builder, alignment, explanation, and grading', () => {
    const b = loadChartBuilder();
    const chart = {
        ...PUSH_CHART,
        hand_matrix: { A5s: { push: 0.5, fold: 0.5 } },
    };
    const built = build(b, chart, 'A5s');
    const aligned = alignWithChartPolicy(built, chart);

    assert.equal(built.correctAnswer, aligned.correctAnswer);
    assert.match(aligned.explanation, /Push All-In and Fold[^.]*equally represented/i);
    assert.doesNotMatch(aligned.explanation, /primary action/i);
    assert.equal(aligned.correctAnswerText, aligned.correctAnswer === 'all_in' ? 'Push All-In' : 'Fold');

    for (const action of ['all_in', 'fold']) {
        const grade = gradeCanonicalPolicyDecision(aligned.solverPolicy, action);
        assert.equal(grade.valid, true);
        assert.equal(grade.classification, 'best');
        assert.equal(grade.isCorrect, true);
        assert.equal(grade.selectedFrequency, 50);
    }
});

test('an exact 50/50 Call/Fold chart mix remains tied through builder, alignment, explanation, and grading', () => {
    const b = loadChartBuilder();
    const chart = {
        ...CALL_CHART,
        hand_matrix: { AKo: { call: 0.5, fold: 0.5 } },
    };
    const built = build(b, chart, 'AKo');
    const aligned = alignWithChartPolicy(built, chart);

    assert.equal(built.correctAnswer, aligned.correctAnswer);
    assert.match(aligned.explanation, /Call and Fold[^.]*equally represented/i);
    assert.doesNotMatch(aligned.explanation, /primary action/i);
    assert.equal(aligned.correctAnswerText, aligned.correctAnswer === 'call' ? 'Yes' : 'No');

    for (const action of ['call', 'fold']) {
        const grade = gradeCanonicalPolicyDecision(aligned.solverPolicy, action);
        assert.equal(grade.valid, true);
        assert.equal(grade.classification, 'best');
        assert.equal(grade.isCorrect, true);
        assert.equal(grade.selectedFrequency, 50);
    }
});

test('a drill never asks a hand the equilibrium mixes, and reads the chart solved for its table', () => {
    const b = loadChartBuilder();
    const chart = {
        chart_id: 'c_dense', game_type: 'Tournament_bba', created_at: '2026-11-29T00:00:00.000Z',
        hero_position: 'SB', stack_depth: 10, villain_action: 'fold_to_hero',
        hand_matrix: {
            AA: { push: 1.0, fold: 0.0 },
            K7o: { push: 0.55, fold: 0.45 },
            Q8o: { push: 0.0, fold: 1.0 },
        },
    };
    for (let i = 0; i < 60; i += 1) {
        const q = b(chart, 1, { pureOnly: true, isTournament: true, tableSize: 9 });
        assert.notEqual(q.heroHand, 'K7o', 'a mixed hand has two equally good plays and is never graded');
        assert.equal(q.scenario.tableSize, 9);
        assert.equal(q.scenario.pot, 2.5);
    }
    assert.equal(b(chart, 1, { pureOnly: true, preferFold: true }).heroHand, 'Q8o',
        'the fold asked is the near-threshold fold the chart records, not random trash');
    assert.doesNotThrow(() => new SolverPolicyService().answerFromChart(chart, { holding: ['Ah', 'Ad'] }));

    const src = fs.readFileSync(ENGINE, 'utf8');
    assert.match(src, /isTournamentGame \? TOURNAMENT_ANTE_CHART_GAME_TYPE : 'Cash'/,
        'a tournament game reads the charts solved with the ante in the pot');
    assert.doesNotMatch(src, /readChartRows\(\{\s*minStackDepth[^}]*limit: 20,/,
        'the chart read must not go back to the first 20 rows of any chart');
});

test('nine-handed first-in charts are a valid chart artifact and are read beside blind versus blind', () => {
    const b = loadChartBuilder();
    const chart = {
        chart_id: 'c_9max', game_type: 'Tournament_9max_bba', created_at: '2026-11-29T00:00:00.000Z',
        hero_position: 'UTG+1', stack_depth: 10, villain_action: 'fold_to_hero',
        hand_matrix: {
            AA: { push: 1.0, fold: 0.0 },
            A3s: { push: 0.89, fold: 0.11 },
            KJo: { push: 0.0, fold: 1.0 },
        },
    };
    assert.doesNotThrow(() => new SolverPolicyService().answerFromChart(chart, { holding: ['Ah', 'Ad'] }));
    for (let i = 0; i < 40; i += 1) {
        const q = b(chart, 1, { pureOnly: true, isTournament: true, tableSize: 9 });
        assert.notEqual(q.heroHand, 'A3s', 'a hand flagged mixed or unstable is stored below 0.9 and never asked');
        assert.match(q.question, /UTG\+1 at 10 BB/);
    }
    const src = fs.readFileSync(ENGINE, 'utf8');
    assert.match(src, /TOURNAMENT_ANTE_FIRST_IN_CHART_BY_TABLE_SIZE\[tableSize\]/);
});

test('short-stack all-in games deal computed charts for their own table size', async () => {
    const { pioQueryService } = await import('../src/services/PIOQueryService.js');
    const { TOURNAMENT_ANTE_FIRST_IN_CHART_BY_TABLE_SIZE, CHART_GAME_TYPES } = await import('../src/services/SolverPolicyService.js');
    for (const id of ['mtt-001', 'mtt-005', 'mtt-008', 'mtt-011', 'mtt-016', 'spins-004', 'spins-007']) {
        const cfg = pioQueryService.getGameConfig(id);
        assert.equal(cfg.sourceOfTruth, 'ICMIZER', `${id} must read the push/fold charts`);
        assert.ok(cfg.chartMaxStack <= 13, `${id}: jam-or-fold is only a fair stand-in for real play at short stacks`);
    }
    for (const size of [3, 6, 9]) {
        assert.ok(CHART_GAME_TYPES.includes(TOURNAMENT_ANTE_FIRST_IN_CHART_BY_TABLE_SIZE[size]));
    }
    const sixMax = {
        chart_id: 'c_6max', game_type: 'Tournament_6max_bba', created_at: '2026-11-29T00:00:00.000Z',
        hero_position: 'UTG', stack_depth: 10, villain_action: 'fold_to_hero',
        hand_matrix: { AA: { push: 1.0, fold: 0.0 }, KTo: { push: 0.0, fold: 1.0 } },
    };
    assert.doesNotThrow(() => new SolverPolicyService().answerFromChart(sixMax, { holding: ['Ah', 'Ad'] }));
});

// ── A blind facing a first-in jam from an earlier seat ('<seat>_push') ────
const UUID = '5b1f0c1e-7a44-4e0b-9d53-0a7c7f1d2e90';
const JAM_CHART = {
    chart_id: UUID, game_type: 'Tournament_9max_bba', created_at: '2026-11-30T00:00:00.000Z',
    hero_position: 'BB', stack_depth: 10, villain_action: 'utg_push',
    hand_matrix: {
        AA: { call: 1.0, fold: 0.0 },
        A9o: { call: 0.771, fold: 0.229 },
        A6s: { call: 0.0, fold: 1.0 },
    },
};

/** What generateFromCharts attaches to a built chart question. */
function asDealt(question, chart) {
    const service = new SolverPolicyService();
    const solverPolicy = service.consumerEnvelope(
        service.answerFromChart(chart, { holding: question.heroCards }), 'get-question');
    const source = solverPolicy.sourceArtifact;
    return {
        ...question,
        solverPolicy,
        scenario: {
            ...question.scenario,
            chartArtifactId: source.artifactId,
            chartScenarioHash: source.scenarioHash,
            chartSourceNode: solverPolicy.node.sourceNode,
        },
    };
}

test('the chart contract accepts a blind facing a first-in jam and rejects a malformed one', async () => {
    const { chartFacingJamNode, chartJamOpenerSeat } = await import('../src/services/SolverPolicyService.js');
    assert.deepEqual(
        ['UTG', 'UTG+1', 'MP', 'MP+1', 'HJ', 'CO', 'BTN', 'SB'].map(chartFacingJamNode),
        ['utg_push', 'utgp1_push', 'mp_push', 'mpp1_push', 'hj_push', 'co_push', 'btn_push', 'sb_push']);
    assert.equal(chartJamOpenerSeat('utgp1_push'), 'UTG+1');
    assert.equal(chartJamOpenerSeat('mpp1_push'), 'MP+1');
    assert.equal(chartJamOpenerSeat('sb_push'), 'SB');
    for (const notANode of ['fold_to_hero', 'bb_push', 'UTG_push', 'utg+1_push', 'push', '', null, undefined]) {
        assert.equal(chartJamOpenerSeat(notANode), null, `${notANode} is not a call-or-fold node`);
    }

    const service = new SolverPolicyService();
    const answer = service.answerFromChart(JAM_CHART, { holding: ['Ah', 'Ad'] });
    assert.equal(answer.qualitySeal, 'CHART_AUDITED');
    assert.equal(answer.node.sourceNode, 'utg_push');
    assert.equal(answer.node.actor, 'BB');
    assert.equal(answer.sourceArtifact.system, 'memory_charts_gold');
    assert.equal(answer.sourceArtifact.artifactId, UUID);
    assert.equal(answer.sourceArtifact.scenarioHash, 'chart|Tournament_9max_bba|utg_push|BB|10');
    assert.deepEqual(answer.actions.map((a) => a.id), ['call', 'fold']);
    assert.equal(answer.key.tableSize, 9);
    assert.deepEqual(answer.key.positions.villains, ['UTG']);
    assert.deepEqual(answer.key.legalActions.map((a) => a.action ?? a.id ?? a).sort(), ['call', 'fold']);
    // A hand the sparse chart omits is a fold, exactly as in the other nodes.
    const trash = service.answerFromChart(JAM_CHART, { holding: ['7h', '2d'] });
    assert.equal(trash.actions.find((a) => a.id === 'fold').frequency, 1);

    const valid = [
        { ...JAM_CHART, hero_position: 'SB' },
        { ...JAM_CHART, villain_action: 'utgp1_push' },
        { ...JAM_CHART, villain_action: 'btn_push', game_type: 'Tournament_3max_bba' },
        { ...JAM_CHART, villain_action: 'co_push', game_type: 'Tournament_6max_bba', hero_position: 'SB' },
    ];
    for (const chart of valid) {
        assert.doesNotThrow(() => service.answerFromChart(chart, { holding: ['Ah', 'Ad'] }),
            `${chart.game_type} ${chart.villain_action} ${chart.hero_position}`);
    }
    const malformed = [
        [{ ...JAM_CHART, villain_action: 'bb_push' }, 'the big blind cannot be the opener'],
        [{ ...JAM_CHART, villain_action: 'UTG_push' }, 'the seat is lower case'],
        [{ ...JAM_CHART, villain_action: 'utg+1_push' }, "'+' is written 'p'"],
        [{ ...JAM_CHART, hero_position: 'BTN' }, 'only the blinds have these charts'],
        [{ ...JAM_CHART, hero_position: 'UTG' }, 'the opener cannot face his own jam'],
        [{ ...JAM_CHART, game_type: 'Tournament_3max_bba' }, 'a three-handed table has no UTG'],
        [{ ...JAM_CHART, villain_action: 'hj_push', game_type: 'Tournament_6max_bba' }, 'a six-handed table has no hijack'],
        [{ ...JAM_CHART, game_type: 'Tournament' }, 'the solve belongs to one table size'],
        [{ ...JAM_CHART, game_type: 'Tournament_bba' }, 'blind versus blind holds no earlier seat'],
        [{ ...JAM_CHART, hand_matrix: { AA: { push: 1.0, fold: 0.0 } } }, 'a call node stores call, not push'],
        [{ ...JAM_CHART, villain_action: 'sb_push', hero_position: 'SB' }, 'sb_push is still the big blind only'],
    ];
    for (const [chart, why] of malformed) {
        assert.throws(() => service.answerFromChart(chart, { holding: ['Ah', 'Ad'] }), /invalid_chart_policy/, why);
    }
});

test('a blind facing a first-in jam is asked as a complete call decision', () => {
    const b = loadChartBuilder();
    const opts = { pureOnly: true, isTournament: true, tableSize: 9 };

    const bb = b(JAM_CHART, 1, { ...opts, preferFold: false });
    assert.equal(bb.heroHand, 'AA');
    assert.equal(bb.question,
        '9-handed, 1 BB ante, 10 BB stacks. '
        + 'Under The Gun moves all-in first to act. '
        + 'Everyone folds to you in the Big Blind, and you close the action. You hold AA. Should you call?');
    // The table the felt draws, stated on the question itself.
    assert.equal(bb.scenario.equalStackBb, 10);
    assert.equal(bb.scenario.chartNode, 'facing_jam');
    assert.equal(bb.scenario.openerSeat, 'UTG');
    assert.deepEqual(bb.scenario.foldedSeats, ['UTG+1', 'MP', 'MP+1', 'HJ', 'CO', 'BTN', 'SB']);
    assert.deepEqual(bb.scenario.seatsBehind, []);
    // Small blind 0.5 + big blind 1 + ante 1 + the 10 BB all-in.
    assert.equal(bb.scenario.potBb, 12.5);
    assert.equal(bb.scenario.pot, 12.5);
    assert.deepEqual(bb.options.map((o) => o.id), ['call', 'fold']);
    assert.deepEqual(bb.options.map((o) => o.text), ['Yes', 'No'], 'options exactly as the blind-versus-blind call node');
    assert.equal(bb.correctAnswer, 'call');
    assert.equal(bb.correctAnswerText, 'Yes');
    assert.equal(bb.scenario.villainPosition, 'UTG');
    assert.equal(bb.scenario.heroPosition, 'BB');
    assert.equal(bb.scenario.tableSize, 9);
    assert.equal(bb.scenario.ante, 1);
    assert.equal(bb.scenario.chartGameType, 'Tournament_9max_bba');
    assert.match(bb.scenario.action, /^9-handed, 1 BB ante, 10 BB stacks\..*close the action$/);
    assert.ok(!/_push|utg_|sb_push/.test(bb.question + bb.scenario.action), 'no raw node code reaches the player');
    assert.match(bb.explanation, /^Computed all-in or fold equilibrium for a 9-handed table with a 1 BB big-blind ante, 10 BB stacks, BB facing a first-in all-in from UTG: AA is called 100% of the time/);
    assert.match(bb.explanation, /players behind may overcall and three-way all-ins use three-way equity/);
    assert.match(bb.explanation, /A possible third caller is ignored, which affects under 1% of these all-ins/);
    assert.match(bb.explanation, /No per-action EV or payout model is included/);

    const fold = b(JAM_CHART, 1, { ...opts, preferFold: true });
    assert.equal(fold.heroHand, 'A6s', 'the fold asked is the near-threshold fold the chart records');
    assert.equal(fold.correctAnswer, 'fold');
    assert.equal(fold.correctAnswerText, 'No');
    assert.match(fold.explanation, /A6s is called only 0% of the time, so Fold is the chart's primary action/);
    for (let i = 0; i < 60; i += 1) {
        assert.notEqual(b(JAM_CHART, 1, opts).heroHand, 'A9o', 'a mixed or unstable hand is never asked');
    }

    const sb = b({ ...JAM_CHART, hero_position: 'SB', villain_action: 'mpp1_push' }, 1, { ...opts, preferFold: false });
    assert.match(sb.question, /Folds to MP\+1, who moves all-in\. Everyone folds to you in the Small Blind; the Big Blind is still to act\. You hold AA\. Should you call\?$/);
    assert.equal(sb.scenario.villainPosition, 'MP+1');
    assert.match(sb.explanation, /SB facing a first-in all-in from MP\+1/);

    const sbVsButton = b({ ...JAM_CHART, hero_position: 'SB', villain_action: 'btn_push' }, 1, { ...opts, preferFold: false });
    assert.match(sbVsButton.question, /Folds to the Button, who moves all-in\. You are in the Small Blind; the Big Blind is still to act/);
    assert.doesNotMatch(sbVsButton.question, /Everyone folds/, 'nobody sits between the button and the small blind');
    assert.deepEqual(sbVsButton.scenario.seatsBehind, ['BB']);
    assert.equal(sbVsButton.scenario.potBb, 12.5);
    const bbVsButton = b({ ...JAM_CHART, villain_action: 'btn_push' }, 1, { ...opts, preferFold: false });
    assert.match(bbVsButton.question, /who moves all-in\. The Small Blind folds\. You are in the Big Blind/);

    const three = b({ ...JAM_CHART, game_type: 'Tournament_3max_bba', villain_action: 'btn_push', hero_position: 'SB', stack_depth: 8 },
        1, { ...opts, tableSize: 3, preferFold: false });
    assert.match(three.question, /^3-handed, 1 BB ante, 8 BB stacks\. The Button moves all-in first to act\. You are in the Small Blind; the Big Blind is still to act\./);
    assert.match(three.explanation, /the player behind may overcall/);
    assert.doesNotMatch(three.explanation, /third caller/, 'three-handed there is no third caller to ignore');

    // A row this code cannot name is refused, never described as another spot.
    assert.equal(b({ ...JAM_CHART, villain_action: 'bb_push' }, 1, opts), null);
    assert.equal(b({ ...JAM_CHART, hero_position: 'CO' }, 1, opts), null);
    assert.equal(b({ ...JAM_CHART, game_type: 'Tournament' }, 1, opts), null);
});

test('a facing-a-jam question grades from its chart and can count toward progress', async () => {
    const { trainingQuestionCampaignEligibility } = await import('../src/lib/training/trainingAttemptDelivery.mjs');
    const { normalizeAuditedChartQuestion } = await import('../src/lib/training/solverDecisionEvidence.js');
    const { enforceTrainingQuestionContract } = await import('../src/lib/training/questionContract.mjs');
    const b = loadChartBuilder();
    const opts = { pureOnly: true, isTournament: true, tableSize: 9 };
    // The serving route's own steps, in its order of labelling then contract.
    const served = (chart, preferFold) => enforceTrainingQuestionContract(
        normalizeAuditedChartQuestion(asDealt(b(chart, 1, { ...opts, preferFold }), chart)));
    // Same steps on a first-in chart that is live today: the yardstick.
    const firstIn = { ...JAM_CHART, hero_position: 'CO', villain_action: 'fold_to_hero',
        hand_matrix: { AA: { push: 1.0, fold: 0.0 }, K9o: { push: 0.0, fold: 1.0 } } };
    assert.deepEqual(trainingQuestionCampaignEligibility(alignQuestionToCanonicalPolicy(served(firstIn, false))),
        { eligible: true, reason: 'audited_poker_decision' });
    for (const [preferFold, best, worst] of [[false, 'call', 'fold'], [true, 'fold', 'call']]) {
        for (const chart of [JAM_CHART, { ...JAM_CHART, hero_position: 'SB', villain_action: 'co_push' }]) {
            const dealt = served(chart, preferFold);
            assert.match(dealt.question, /^9-handed, 1 BB ante, 10 BB stacks\. .*moves all-in.* You hold \w+\. Should you call\?$/,
                'the delivery contract keeps the whole spot in the question');
            const aligned = alignQuestionToCanonicalPolicy(dealt);
            assert.equal(aligned.correctAnswer, best);
            assert.equal(aligned.correctAnswerText, best === 'call' ? 'Yes' : 'No');
            assert.deepEqual(aligned.options.map((o) => o.id), ['call', 'fold']);
            const right = gradeCanonicalPolicyDecision(aligned.solverPolicy, best);
            assert.equal(right.valid, true);
            assert.equal(right.isCorrect, true);
            assert.equal(right.selectedFrequency, 100);
            const wrong = gradeCanonicalPolicyDecision(aligned.solverPolicy, worst);
            assert.equal(wrong.valid, true);
            assert.equal(wrong.isCorrect, false);
            assert.equal(wrong.selectedFrequency, 0);
            assert.deepEqual(trainingQuestionCampaignEligibility(aligned), { eligible: true, reason: 'audited_poker_decision' },
                `${chart.villain_action} ${chart.hero_position} ${best}`);
        }
    }
});

test('the two original chart nodes are untouched by the new one', () => {
    const b = loadChartBuilder();
    const call = build(b, CALL_CHART, 'AA');
    assert.equal(call.question, 'Action folds to the Small Blind, who raises all-in. You are in the Big Blind with AA at 10 BB effective. Should you call?');
    assert.equal(call.scenario.action, 'Action folds to the Small Blind, who raises all-in');
    assert.equal(call.scenario.villainPosition, 'SB');
    assert.equal(call.explanation, 'Cash-game jam-or-fold chart: AA is called 100% of the time from BB at 10BB facing the shove, so Call is the chart\'s primary action. No per-action EV or payout model is included.');
    const push = build(b, { ...PUSH_CHART, hero_position: 'CO' }, 'AA');
    assert.equal(push.question, 'Action folds to you in CO at 10 BB effective. You hold AA. Push or Fold?');
    assert.equal(push.scenario.villainPosition, 'BB');
    assert.equal(push.scenario.action, 'Action folds to you');

    const service = new SolverPolicyService();
    const sbPush = service.answerFromChart(CALL_CHART, { holding: ['Ah', 'Ad'] });
    assert.equal(sbPush.key.tableSize, 2);
    assert.deepEqual(sbPush.key.positions.villains, ['SB']);
    assert.equal(sbPush.sourceArtifact.scenarioHash, 'chart|Cash|sb_push|BB|10');
    assert.deepEqual(sbPush.actions.map((a) => a.id), ['call', 'fold']);
    const firstIn = service.answerFromChart(PUSH_CHART, { holding: ['Ah', 'Ad'] });
    assert.equal(firstIn.key.tableSize, null);
    assert.deepEqual(firstIn.key.positions.villains, []);
    assert.deepEqual(firstIn.actions.map((a) => a.id), ['all_in', 'fold']);
    assert.equal(firstIn.sourceArtifact.scenarioHash, 'chart|Cash|fold_to_hero|UTG|10');
});

test('free-form states never resolve to a multi-way call chart, and still resolve the original nodes', async () => {
    const reads = [];
    const service = new SolverPolicyService({
        chartRowReader: async (filters) => { reads.push(filters); return []; },
    });
    const state = (hero, opener) => ({
        variant: 'nlh', street: 'preflop', tableSize: 9,
        positions: { hero, villains: [opener] },
        stackVector: [
            { seat: 0, position: hero, stackBb: 10, active: true },
            { seat: 1, position: opener, stackBb: 10, active: true },
        ],
        tournamentUtility: { mode: 'unknown', complete: false },
        publicActionHistory: { complete: true, actions: [{ actor: opener, action: 'all_in', allIn: true, amountBb: 10 }] },
        legalActions: ['fold', 'call'],
    });
    await service.resolve({ key: state('BB', 'UTG') }).catch(() => null);
    await service.resolve({ key: state('SB', 'CO') }).catch(() => null);
    assert.deepEqual(reads, [], 'a jam from an earlier seat reads no chart through the free-form resolver');
    await service.resolve({ key: state('BB', 'SB') }).catch(() => null);
    assert.equal(reads.length, 1);
    assert.equal(reads[0].villainAction, 'sb_push');
    assert.equal(reads[0].gameType, 'Tournament');
});

test('facing-a-jam charts take about a third of the chart draws, and none when no such row exists', () => {
    const src = fs.readFileSync(ENGINE, 'utf8');
    // The draw now lives in drawChartQuestion: the pool is shuffled, then
    // this rule decides which group a draw looks at first.
    const start = src.indexOf('const isFacingEarlierJam = (row) =>');
    const end = src.indexOf('const drawOrder = withFacingJamShare(order);', start);
    assert.ok(start >= 0 && end > start, 'the chart draw moved: re-point this test');
    const withFacingJamShare = new Function(`${src.slice(start, end)}\nreturn withFacingJamShare;`)();
    const drawFor = (charts) => () => {
        const shuffled = [...charts];
        for (let i = shuffled.length - 1; i > 0; i -= 1) {
            const j = Math.floor(Math.random() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        return withFacingJamShare(shuffled)[0];
    };

    const firstIn = Array.from({ length: 51 }, (_, i) => ({ chart_id: `f${i}`, villain_action: i < 6 ? 'sb_push' : 'fold_to_hero' }));
    const facing = Array.from({ length: 68 }, (_, i) => ({ chart_id: `j${i}`, villain_action: i % 2 ? 'utgp1_push' : 'btn_push' }));

    const draw = drawFor([...firstIn, ...facing]);
    let jam = 0;
    const N = 6000;
    for (let i = 0; i < N; i += 1) if (facing.includes(draw())) jam += 1;
    assert.ok(jam / N > 0.29 && jam / N < 0.38, `facing-a-jam share was ${(jam / N).toFixed(3)}, wanted about a third`);

    // No such row installed: the order is left exactly as shuffled, and the
    // rule spends no random number.
    const orig = Math.random;
    let calls = 0;
    Math.random = () => { calls += 1; return 0.5; };
    try {
        assert.equal(withFacingJamShare(firstIn), firstIn);
        assert.equal(withFacingJamShare(facing), facing, 'a table with only these rows still deals');
        assert.equal(calls, 0);
    } finally { Math.random = orig; }
});
