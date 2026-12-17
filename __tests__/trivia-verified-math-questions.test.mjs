/**
 * Every question in the verified math bank is re-solved here by a SECOND implementation,
 * src/lib/trivia/verifiedMathSolver.mjs, which shares no code with
 * src/lib/trivia/verifiedMathQuestions.mjs: hands are ranked by brute force over every
 * five-card subset with an independent classifier, outs and equity are re-enumerated, combos
 * are counted by listing every two-card holding, and ICM is recomputed by enumerating every
 * finishing order in exact arithmetic. A question passes only if the second implementation
 * reaches the marked answer and none of the other options. The same solver re-verifies the
 * daily refill at runtime (pages/api/cron/generate-trivia.js, Phase V).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildVerifiedMathBank } from '../src/lib/trivia/verifiedMathQuestions.mjs';
import { solveIndependently, icmExact } from '../src/lib/trivia/verifiedMathSolver.mjs';

const bank = buildVerifiedMathBank();

test('the bank is large, balanced and covers every strategy category', () => {
    assert.ok(bank.length >= 2600, `bank has ${bank.length}`);
    const byCat = {};
    for (const q of bank) byCat[q.category] = (byCat[q.category] || 0) + 1;
    for (const c of ['rule_knowledge', 'cash_game_situations', 'gto_theory', 'icm_chip_ev', 'mtt_situations']) {
        assert.ok(byCat[c] >= 200, `${c} has ${byCat[c]}`);
    }
    const slots = [0, 0, 0, 0];
    for (const q of bank) slots[q.correct_index] += 1;
    for (const n of slots) assert.ok(n / bank.length > 0.2 && n / bank.length < 0.3, `answer positions ${slots}`);
});

test('every question is well formed, unique and never shows its answer', () => {
    const texts = new Set();
    for (const q of bank) {
        assert.equal(q.options.length, 4, q.question);
        assert.equal(new Set(q.options).size, 4, q.question);
        assert.ok(q.correct_index >= 0 && q.correct_index <= 3);
        assert.ok(q.question.endsWith('?'), q.question);
        assert.ok(!texts.has(q.question), `duplicate: ${q.question}`);
        texts.add(q.question);
        assert.ok(/^[\x20-\x7E]+$/.test(q.question + q.options.join('') + q.explanation), `non-ASCII in ${q.question}`);
        const ans = q.options[q.correct_index];
        // Showdown options are the seat labels the question introduces; nothing else may echo its answer.
        if (q.verify.kind !== 'showdown' && ans.replace(/[^A-Za-z0-9]/g, '').length >= 4) {
            assert.ok(!q.question.toLowerCase().includes(ans.toLowerCase()), `answer in question: ${q.question}`);
        }
    }
});

// Four shipped ICM questions have an equity of EXACTLY $x.50, so "to the nearest dollar" has no
// single answer, and floating-point error picked the marked option (27.4999... -> $27). The
// exact solver refuses all four. They are named here so they can be taken out of play
// (production ids 8573b206-0639-405d-8a34-339802ae8272, d705e8ed-5ce8-4237-893e-2c1a078e53e1,
// d2e5f898-b656-4af8-a840-f0df94456580, a2263291-1a61-46b0-8e0e-2a92129d6ff4); the generator
// refuses such spots in every new build (refuseHalfDollar).
const HALF_DOLLAR_ICM = [
    { stacks: [7500, 5000, 2500], payouts: [50, 30, 20], who: 2 },
    { stacks: [7000, 9000, 1000], payouts: [3000, 2000, 1000], who: 1 },
    { stacks: [500, 1000, 1500], payouts: [50, 30, 20], who: 0 },
    { stacks: [25000, 35000, 15000], payouts: [50, 30, 20], who: 1 },
];
const isHalfDollarSpot = (q) => q.verify.kind === 'icm' && HALF_DOLLAR_ICM.some((h) => JSON.stringify(h.stacks) === JSON.stringify(q.verify.stacks)
    && JSON.stringify(h.payouts) === JSON.stringify(q.verify.payouts) && h.who === q.verify.who);

test('an independent solver reaches the marked answer for every question, and only that answer', () => {
    let checked = 0;
    for (const q of bank) {
        if (isHalfDollarSpot(q)) continue;
        assert.equal(solveIndependently(q), q.correct_index, `${q.question} -> solver says option ${solveIndependently(q)}`);
        checked += 1;
    }
    assert.equal(checked, bank.length - HALF_DOLLAR_ICM.length);
});

test('exactly four shipped ICM questions ask an exact half dollar, and the solver refuses each', () => {
    const flagged = bank.filter((q) => solveIndependently(q) !== q.correct_index);
    assert.equal(flagged.length, HALF_DOLLAR_ICM.length);
    for (const q of flagged) {
        assert.ok(isHalfDollarSpot(q), q.question);
        const { n, d } = icmExact(q.verify.stacks, q.verify.payouts)[q.verify.who];
        assert.equal((2n * n) % d, 0n, 'equity is a whole number of half dollars');
        assert.equal(((2n * n) / d) % 2n, 1n, 'and an odd number of them: exactly $x.50');
        assert.equal(solveIndependently(q), -1);
    }
});

test('the shipped data file is exactly the bank the generator builds', () => {
    const shipped = JSON.parse(readFileSync(new URL('../supabase/data/trivia-question-bank-2026-11-29/math.json', import.meta.url), 'utf8'));
    const strip = (q) => ({ category: q.category, subcategory: q.subcategory, difficulty: q.difficulty, question: q.question, options: q.options, correct_index: q.correct_index, explanation: q.explanation });
    assert.deepEqual(shipped.map(strip), bank.map(strip));
});

import {buildPotAfterAction} from '../src/lib/trivia/verifiedMathQuestions.mjs';
import {inputsStated} from '../src/lib/trivia/verifiedMathSolver.mjs';
test('the printed whole-dollar raise is the exact contribution used by every caller',()=>{
    for(const [factor,open] of [[0.05,13],[0.45,18]]) {
        const draws=[0.2,factor,0,0,0,0,0,0];
        const q=buildPotAfterAction(()=>draws.shift() ?? 0.3,0);
        assert.equal(q.verify.open, open);
        assert.ok(q.question.includes('raises to '+open));
        assert.equal(q.options[q.correct_index], '$'+(6*open));
        assert.equal(inputsStated(q),true);
        assert.equal(inputsStated({...q,verify:{...q.verify,open:open-0.5}}),false);
    }
});
