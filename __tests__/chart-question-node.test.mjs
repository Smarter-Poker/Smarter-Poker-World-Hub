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
import { SolverPolicyService } from '../src/services/SolverPolicyService.js';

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
    const factory = new Function(
        parseFn + '\n' + buildE + '\n'
        + buildQ.replace('this.buildChartExplanation', 'buildChartExplanation')
        + '\nreturn { buildChartQuestion };'
    );
    return factory().buildChartQuestion;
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
    for (const id of ['mtt-001', 'mtt-008', 'mtt-016', 'spins-004', 'spins-007']) {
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
