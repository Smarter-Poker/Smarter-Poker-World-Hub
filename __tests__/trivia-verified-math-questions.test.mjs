/**
 * Every question in the verified math bank is re-solved here by a SECOND implementation
 * that shares no code with src/lib/trivia/verifiedMathQuestions.mjs: hands are ranked by
 * brute force over every five-card subset with an independent classifier, outs and equity
 * are re-enumerated, combos are counted by listing every two-card holding, and ICM is
 * recomputed by enumerating every finishing order. A question passes only if the second
 * implementation reaches the marked answer and none of the other options.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildVerifiedMathBank } from '../src/lib/trivia/verifiedMathQuestions.mjs';

const R = '23456789TJQKA';
const S = 'shdc';
const card = (t) => ({ r: R.indexOf(t[0]) + 2, s: S.indexOf(t[1]) });
const ONE = { 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six', 7: 'seven', 8: 'eight', 9: 'nine', 10: 'ten', 11: 'jack', 12: 'queen', 13: 'king', 14: 'ace' };
const MANY = { 2: 'twos', 3: 'threes', 4: 'fours', 5: 'fives', 6: 'sixes', 7: 'sevens', 8: 'eights', 9: 'nines', 10: 'tens', 11: 'jacks', 12: 'queens', 13: 'kings', 14: 'aces' };

// Independent five-card classifier: score is a single comparable number.
function score5(cs) {
    const rs = cs.map((c) => c.r).sort((a, b) => b - a);
    const flush = cs.every((c) => c.s === cs[0].s);
    const uniq = [...new Set(rs)];
    let straight = 0;
    if (uniq.length === 5) {
        if (rs[0] - rs[4] === 4) straight = rs[0];
        else if (rs.join() === '14,5,4,3,2') straight = 5;
    }
    const cnt = {};
    for (const r of rs) cnt[r] = (cnt[r] || 0) + 1;
    const byCnt = Object.keys(cnt).map(Number).sort((a, b) => cnt[b] - cnt[a] || b - a);
    const shape = byCnt.map((r) => cnt[r]).join('');
    let cat;
    let tb;
    if (straight && flush) { cat = 8; tb = [straight]; }
    else if (shape === '41') { cat = 7; tb = byCnt; }
    else if (shape === '32') { cat = 6; tb = byCnt; }
    else if (flush) { cat = 5; tb = rs; }
    else if (straight) { cat = 4; tb = [straight]; }
    else if (shape === '311') { cat = 3; tb = byCnt; }
    else if (shape === '221') { cat = 2; tb = byCnt; }
    else if (shape === '2111') { cat = 1; tb = byCnt; }
    else { cat = 0; tb = rs; }
    let v = cat;
    for (let i = 0; i < 5; i += 1) v = v * 15 + (tb[i] || 0);
    return { v, cat, tb };
}
function best7(cs) {
    let best = null;
    for (let a = 0; a < cs.length; a += 1) for (let b = a + 1; b < cs.length; b += 1) {
        const five = cs.filter((_, i) => i !== a && i !== b);
        if (cs.length === 6) { /* unused */ }
        const s = score5(five);
        if (!best || s.v > best.v) best = s;
    }
    return best;
}
function name(s) {
    const [a, b] = s.tb;
    return [
        `High card, ${ONE[a]}`, `One pair, ${MANY[a]}`, `Two pair, ${MANY[a]} and ${MANY[b]}`,
        `Three of a kind, ${MANY[a]}`, `Straight, ${ONE[a]}-high`, `Flush, ${ONE[a]}-high`,
        `Full house, ${MANY[a]} full of ${MANY[b]}`, `Four of a kind, ${MANY[a]}`,
        a === 14 ? 'Royal flush' : `Straight flush, ${ONE[a]}-high`,
    ][s.cat];
}
function deck() { const d = []; for (const r of R) for (const s of S) d.push(r + s); return d; }
function riverTally(hero, vill, board) {
    const used = new Set([...hero, ...vill, ...board]);
    let win = 0; let tie = 0;
    for (const t of deck()) {
        if (used.has(t)) continue;
        const b = [...board, t].map(card);
        const h = best7([...hero.map(card), ...b]).v; const v = best7([...vill.map(card), ...b]).v;
        if (h > v) win += 1; else if (h === v) tie += 1;
    }
    return { win, tie };
}
function icmByOrders(stacks, payouts) {
    const n = stacks.length; const eq = new Array(n).fill(0);
    const perm = (left, acc) => {
        if (!left.length) {
            let p = 1; let rest = acc.slice();
            for (let k = 0; k < acc.length; k += 1) {
                const tot = rest.reduce((s, i) => s + stacks[i], 0);
                p *= stacks[acc[k]] / tot; rest = rest.filter((i) => i !== acc[k]);
            }
            acc.forEach((pl, place) => { if (place < payouts.length) eq[pl] += p * payouts[place]; });
            return;
        }
        for (const x of left) perm(left.filter((y) => y !== x), [...acc, x]);
    };
    perm([...Array(n).keys()], []);
    return eq;
}
const money = (n) => `$${Math.round(n).toLocaleString('en-US')}`;
const num = (n) => Math.round(n).toLocaleString('en-US');
const one = (x) => (Number.isInteger(x) ? String(x) : x.toFixed(1));
const pctTxt = (x) => `${Math.round(x)}%`;

function solve(q) {
    const v = q.verify;
    switch (v.kind) {
        case 'best_hand': return name(best7([...v.hole, ...v.board].map(card)));
        case 'showdown': {
            const sc = v.hands.map((h) => best7([...h, ...v.board].map(card)).v);
            const top = Math.max(...sc);
            assert.equal(sc.filter((x) => x === top).length, 1, 'showdown must have one winner');
            return ['Player A', 'Player B', 'Player C', 'Player D'][sc.indexOf(top)];
        }
        case 'river_outs': return String(riverTally(v.hero, v.vill, v.board).win);
        case 'turn_equity': {
            const t = riverTally(v.hero, v.vill, v.board);
            assert.equal(t.tie, 0, 'turn equity question says no ties are possible');
            return pctTxt((100 * t.win) / 44);
        }
        case 'combos': {
            const dead = new Set(v.dead);
            let n = 0; const d = deck().filter((t) => !dead.has(t));
            for (let i = 0; i < d.length; i += 1) for (let j = i + 1; j < d.length; j += 1) {
                const a = card(d[i]); const b = card(d[j]);
                const ranksOk = (a.r === v.r1 && b.r === v.r2) || (a.r === v.r2 && b.r === v.r1);
                if (!ranksOk) continue;
                if (v.suited === 'suited' && a.s !== b.s) continue;
                if (v.suited === 'offsuit' && a.s === b.s) continue;
                n += 1;
            }
            return String(n);
        }
        case 'icm': return money(icmByOrders(v.stacks, v.payouts)[v.who]);
        case 'mdf': return pctTxt((100 * v.pot) / (v.pot + v.bet));
        case 'pot_odds': return pctTxt((100 * v.bet) / (v.pot + 2 * v.bet));
        case 'alpha': return pctTxt((100 * v.bet) / (v.pot + v.bet));
        case 'bluff_share': return pctTxt((100 * v.bet) / (v.pot + 2 * v.bet));
        case 'pot_after_action': {
            let pot = v.open * (1 + v.callers);
            pot += v.sbCalls ? v.open : v.sb;
            pot += v.bbCalls ? v.open : v.bb;
            return money(pot);
        }
        case 'spr': return one(v.behind / v.pot);
        case 'm_ratio': {
            const round = v.sb + v.bb + (v.bbAnte ? v.bb : (v.bb / 10) * v.players);
            return one(v.stack / round);
        }
        case 'big_blinds': return one(v.stack / v.bb);
        case 'average_stack': return num((v.entrants * v.start) / v.left);
        default: throw new Error(`unknown kind ${v.kind}`);
    }
}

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

test('an independent solver reaches the marked answer for every question, and only that answer', () => {
    let checked = 0;
    for (const q of bank) {
        const solved = solve(q);
        assert.equal(q.options[q.correct_index], solved, `${q.question} -> solver says ${solved}`);
        assert.equal(q.options.filter((o) => o === solved).length, 1);
        checked += 1;
    }
    assert.equal(checked, bank.length);
});

test('the shipped data file is exactly the bank the generator builds', () => {
    const shipped = JSON.parse(readFileSync(new URL('../supabase/data/trivia-question-bank-2026-11-29/math.json', import.meta.url), 'utf8'));
    const strip = (q) => ({ category: q.category, subcategory: q.subcategory, difficulty: q.difficulty, question: q.question, options: q.options, correct_index: q.correct_index, explanation: q.explanation });
    assert.deepEqual(shipped.map(strip), bank.map(strip));
});
