// The trivia generation validators accept the same option counts the database
// (trivia_question_structure_ok_v1) and serving accept: 2 to 6, with the
// correct index inside the options. 184 live chart-verified push/fold
// questions (source 'chart-nash-pushfold-v2') have exactly two options
// ("Jam all-in" / "Fold", "Call" / "Fold"); before this they were rejected
// with "Expected 4 options". Every other check must still bite.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
    evaluatePokerQuestionTruth,
    analyzeAnswerLengthGiveaway,
    hasSevereLengthGiveaway,
} from '../src/lib/trivia/pokerHandTruthEvaluator.mjs';
import { validateQuestion as validateEsm } from '../src/lib/triviaValidator.js';

const require = createRequire(import.meta.url);
const cjs = require('../scripts/trivia-qa-validator.js');

const EVALUATORS = [
    ['esm evaluator', evaluatePokerQuestionTruth, analyzeAnswerLengthGiveaway, hasSevereLengthGiveaway],
    ['cjs mirror', cjs.evaluatePokerQuestionTruth, cjs.analyzeAnswerLengthGiveaway, cjs.hasSevereLengthGiveaway],
];

function pushFold(overrides = {}) {
    return {
        category: 'mtt_situations',
        difficulty: 'medium',
        question: 'Heads-up tournament, no ante. You are the small blind with 10 big blinds and hold A7 offsuit. What is the chart play?',
        options: ['Jam all-in', 'Fold'],
        correct_index: 0,
        explanation: 'The heads-up push/fold chart jams A7 offsuit from the small blind at a 10 big blind stack.',
        ...overrides,
    };
}

function withOptions(count, correctIndex = 0) {
    const pool = ['Raise to 2.5 BB', 'Call the open', 'Fold the hand', 'Jam all-in', 'Limp behind', 'Raise to 4 BB', 'Check it back'];
    return pushFold({ options: pool.slice(0, count), correct_index: correctIndex });
}

const structural = (defects) => defects.filter((d) => /^SYNC_ERROR: (Expected|Invalid correct_index|Duplicate|One or more)/.test(d));

test('a two-option push/fold question passes the structure check in both evaluators', () => {
    for (const [name, evaluate] of EVALUATORS) {
        for (const q of [pushFold(), pushFold({ options: ['Call', 'Fold'], correct_index: 1 })]) {
            const result = evaluate(q);
            assert.deepEqual(structural(result.defects), [], `${name}: ${result.defects.join(' | ')}`);
        }
    }
});

test('2 to 6 options are accepted and 1 or 7 are refused, by every validator', () => {
    for (const count of [2, 3, 4, 5, 6]) {
        for (const [name, evaluate] of EVALUATORS) {
            assert.deepEqual(structural(evaluate(withOptions(count, count - 1)).defects), [], `${name} ${count} options`);
        }
        for (const [name, check] of [['cjs', cjs.checkStructure]]) {
            assert.deepEqual(check(withOptions(count, count - 1)), [], `${name} checkStructure ${count} options`);
        }
        const esm = validateEsm(withOptions(count, count - 1));
        assert.equal(esm.errors.filter((e) => /^STRUCT-/.test(e)).length, 0, `esm validateQuestion ${count}: ${esm.errors.join(' | ')}`);
    }
    for (const count of [0, 1, 7]) {
        for (const [name, evaluate] of EVALUATORS) {
            const defects = evaluate(withOptions(count)).defects;
            assert.ok(defects.some((d) => d === `SYNC_ERROR: Expected 2 to 6 options, got ${count}`), `${name} ${count}: ${defects.join(' | ')}`);
        }
        assert.ok(cjs.checkStructure(withOptions(count)).some((e) => e === `STRUCT-02: Must have 2 to 6 options (got ${count})`), `cjs ${count}`);
        assert.ok(validateEsm(withOptions(count)).errors.some((e) => e === `STRUCT-02: Must have 2 to 6 options (got ${count})`), `esm ${count}`);
    }
    assert.ok(cjs.checkStructure(pushFold({ options: 'Jam all-in' })).some((e) => /^STRUCT-02/.test(e)));
});

test('the correct index must sit inside the options the question actually has', () => {
    for (const [count, bad] of [[2, 2], [2, 3], [3, 3], [5, 5], [6, 6], [4, -1], [4, 1.5]]) {
        for (const [name, evaluate] of EVALUATORS) {
            const defects = evaluate(withOptions(count, bad)).defects;
            assert.ok(defects.some((d) => /^SYNC_ERROR: Invalid correct_index/.test(d)), `${name} ${count}/${bad}: ${defects.join(' | ')}`);
        }
        assert.ok(cjs.checkStructure(withOptions(count, bad)).some((e) => /^STRUCT-05/.test(e)), `cjs ${count}/${bad}`);
        assert.ok(validateEsm(withOptions(count, bad)).errors.some((e) => /^STRUCT-05/.test(e)), `esm ${count}/${bad}`);
    }
    // The last index of a five- and six-option question is valid (it was refused as "> 3").
    for (const count of [5, 6]) {
        assert.deepEqual(cjs.checkStructure(withOptions(count, count - 1)), []);
    }
});

test('duplicates and empty options are still refused at every option count', () => {
    const dupTwo = pushFold({ options: ['Fold', ' fold '] });
    const dupFive = pushFold({ options: ['Raise to 2.5 BB', 'Call the open', 'Fold the hand', 'Jam all-in', 'call the open'] });
    for (const q of [dupTwo, dupFive]) {
        for (const [name, evaluate] of EVALUATORS) {
            assert.ok(evaluate(q).defects.includes('SYNC_ERROR: Duplicate answer options detected'), name);
        }
        assert.ok(cjs.checkStructure(q).includes('STRUCT-04: Duplicate options detected'));
        assert.ok(validateEsm(q).errors.includes('STRUCT-04: Duplicate options detected'));
    }
    for (const [name, evaluate] of EVALUATORS) {
        assert.ok(evaluate(pushFold({ options: ['Jam all-in', '  '] })).defects.includes('SYNC_ERROR: One or more options are empty'), name);
    }
    assert.ok(cjs.checkStructure(pushFold({ options: ['Jam all-in', ''] })).some((e) => /^STRUCT-03/.test(e)));
});

test('the length-giveaway check works at 3, 5 and 6 options and at any correct index', () => {
    const long = 'Because the preflop raiser holds a massive range and nut advantage so small sizing pressures the defender efficiently';
    const shorts = ['Fold more', 'Check always', 'Limping works', 'Jam often', 'Call wide'];
    for (const count of [3, 4, 5, 6]) {
        for (let idx = 0; idx < count; idx += 1) {
            const options = shorts.slice(0, count - 1);
            options.splice(idx, 0, long);
            const q = pushFold({ options, correct_index: idx });
            for (const [name, , analyze, has] of EVALUATORS) {
                const analysis = analyze(q);
                assert.equal(analysis.flagged, true, `${name} ${count} options, index ${idx}`);
                assert.equal(analysis.code, 'SEVERE_ANSWER_LENGTH_GIVEAWAY');
                assert.equal(analysis.correctLength, long.length);
                assert.ok(analysis.ratio > 2);
                assert.equal(has(q), true);
            }
            // The same options with a short correct answer are not a giveaway.
            const other = pushFold({ options, correct_index: idx === 0 ? 1 : 0 });
            assert.equal(analyzeAnswerLengthGiveaway(other).flagged, false);
        }
    }
    for (const [name, evaluate] of EVALUATORS) {
        const q = pushFold({ options: [shorts[0], long, shorts[1], shorts[2], shorts[3]], correct_index: 1 });
        assert.ok(evaluate(q).advisories.some((a) => /^SEVERE_ANSWER_LENGTH_GIVEAWAY:/.test(a)), name);
    }
});

test('a two-option question is never a length giveaway and an out-of-range index never throws', () => {
    const long = 'Jam all-in because the chart shows this hand is profitable against the calling range at this depth';
    for (const [name, , analyze] of EVALUATORS) {
        assert.equal(analyze(pushFold({ options: [long, 'Fold'] })).flagged, false, name);
        assert.equal(analyze(pushFold({ options: ['a', 'b', 'c'], correct_index: 3 })).flagged, false, name);
        assert.equal(analyze(pushFold({ options: ['a', 'b', 'c', 'd', 'e', 'f', 'g'], correct_index: 0 })).flagged, false, name);
    }
});

test('the bare-percentage guesswork rule still bites at other option counts', () => {
    const q = {
        category: 'gto_theory',
        difficulty: 'hard',
        question: 'On a dry king-high flop in a single-raised pot, how often should the button continuation bet?',
        options: ['25%', '40%', '55%', '70%', '85%'],
        correct_index: 2,
        explanation: 'The button holds the range advantage on dry king-high boards and bets at a high frequency.',
    };
    assert.ok(cjs.checkLogic(q).some((e) => /^LOGIC-15/.test(e)), 'five bare percentages');
    assert.ok(cjs.checkLogic({ ...q, options: q.options.slice(0, 3), correct_index: 1 }).some((e) => /^LOGIC-15/.test(e)), 'three bare percentages');
    assert.ok(validateEsm(q).errors.some((e) => /^LOGIC-15/.test(e)), 'esm five bare percentages');
});
