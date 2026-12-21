/**
 * Independent solver for the verified math trivia questions.
 *
 * src/lib/trivia/verifiedMathQuestions.mjs WRITES every question and calculates its answer.
 * This module re-solves the same question a SECOND way and shares no code with it (it
 * imports nothing from that file, and must never do so - an answer checked by the code that
 * produced it is not checked):
 *   - hands are ranked by brute force over every five-card subset with its own classifier,
 *   - river outs and equity are re-enumerated card by card,
 *   - combos are counted by listing every two-card holding left in the deck,
 *   - ICM is recomputed by enumerating every finishing order (not the Malmuth-Harville
 *     recursion the writer uses),
 *   - pot, SPR, M, big blinds and average-stack arithmetic is redone from the inputs,
 *   - a short-stack shove is valued outcome by outcome in exact integers, and its
 *     break-even call rate is found by bisection (not the writer's closed form).
 *
 * It runs twice: in __tests__/trivia-verified-math-questions.test.mjs against the shipped bank,
 * and at runtime in pages/api/cron/generate-trivia.js (Phase V) against every question the
 * daily refill builds, before anything is inserted. A question is kept only if this solver
 * reaches the marked option and no other option.
 */

const R = '23456789TJQKA';
const S = 'shdc';
const card = (t) => ({ r: R.indexOf(t[0]) + 2, s: S.indexOf(t[1]) });
const ONE = { 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six', 7: 'seven', 8: 'eight', 9: 'nine', 10: 'ten', 11: 'jack', 12: 'queen', 13: 'king', 14: 'ace' };
const MANY = { 2: 'twos', 3: 'threes', 4: 'fours', 5: 'fives', 6: 'sixes', 7: 'sevens', 8: 'eights', 9: 'nines', 10: 'tens', 11: 'jacks', 12: 'queens', 13: 'kings', 14: 'aces' };

// ---------------------------------------------------------------- hands

/** Independent five-card classifier: score is a single comparable number. */
export function score5(cs) {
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

/** Best five of seven, by trying all 21 ways to drop two cards. */
export function best7(cs) {
    let best = null;
    for (let a = 0; a < cs.length; a += 1) for (let b = a + 1; b < cs.length; b += 1) {
        const five = cs.filter((_, i) => i !== a && i !== b);
        const s = score5(five);
        if (!best || s.v > best.v) best = s;
    }
    return best;
}

export function handNameOf(s) {
    const [a, b] = s.tb;
    return [
        `High card, ${ONE[a]}`, `One pair, ${MANY[a]}`, `Two pair, ${MANY[a]} and ${MANY[b]}`,
        `Three of a kind, ${MANY[a]}`, `Straight, ${ONE[a]}-high`, `Flush, ${ONE[a]}-high`,
        `Full house, ${MANY[a]} full of ${MANY[b]}`, `Four of a kind, ${MANY[a]}`,
        a === 14 ? 'Royal flush' : `Straight flush, ${ONE[a]}-high`,
    ][s.cat];
}

function deck() { const d = []; for (const r of R) for (const s of S) d.push(r + s); return d; }

function enumerateRivers(hero, vill, board) {
    const used = new Set([...hero, ...vill, ...board]);
    const wins = [];
    const splits = [];
    const losses = [];
    for (const t of deck()) {
        if (used.has(t)) continue;
        const b = [...board, t].map(card);
        const h = best7([...hero.map(card), ...b]).v; const v = best7([...vill.map(card), ...b]).v;
        (h > v ? wins : h === v ? splits : losses).push(t);
    }
    return { wins, splits, losses };
}

export function riverTally(hero, vill, board) {
    const { wins, splits, losses } = enumerateRivers(hero, vill, board);
    return { win: wins.length, tie: splits.length, n: wins.length + splits.length + losses.length };
}

// Only recognize the two exact heads-up templates. Free text can describe
// Omaha, hidden cards, additional dead cards or multiple opponents.
export function reviewRiverSpot(question) {
    if (typeof question !== 'string') return null;
    const match = /^The turn board is (.{11})\. You hold (.{5}) (?:and your opponent shows (.{5})\. How many river cards give you the outright winning hand\?|against (.{5}), and there are no ties possible\. What is your exact chance to win on the river, to the nearest percent\?)$/.exec(question);
    if (!match) return null;
    const board = match[1].split(' ');
    const hero = match[2].split(' ');
    const opponent = (match[3] || match[4]).split(' ');
    const known = [...board, ...hero, ...opponent];
    if (new Set(known).size !== 8 || !known.every(code => /^[2-9TJQKA][shdc]$/.test(code))) return null;
    const rivers = enumerateRivers(hero, opponent, board);
    if (match[4] && rivers.splits.length) return null;
    const answer = match[4] ? pctTxt((100 * rivers.wins.length) / 44) : String(rivers.wins.length);
    return { board, hero, opponent, ...rivers, answer };
}

export function countCombos({ r1, r2, suited, dead }) {
    const gone = new Set(dead);
    let n = 0; const d = deck().filter((t) => !gone.has(t));
    for (let i = 0; i < d.length; i += 1) for (let j = i + 1; j < d.length; j += 1) {
        const a = card(d[i]); const b = card(d[j]);
        const ranksOk = (a.r === r1 && b.r === r2) || (a.r === r2 && b.r === r1);
        if (!ranksOk) continue;
        if (suited === 'suited' && a.s !== b.s) continue;
        if (suited === 'offsuit' && a.s === b.s) continue;
        n += 1;
    }
    return n;
}

// ---------------------------------------------------------------- ICM by finishing orders

/**
 * Prize equity of every player by enumerating every complete finishing order: the
 * probability of an order is the product, place by place, of the next finisher's share of
 * the chips still in play (the Malmuth-Harville model), and each player collects the payout
 * of the place the order gives them.
 */
export function icmByOrders(stacks, payouts) {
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

const gcd = (a, b) => { let x = a < 0n ? -a : a; let y = b < 0n ? -b : b; while (y) { [x, y] = [y, x % y]; } return x; };

/**
 * The same enumeration in exact rational arithmetic (BigInt numerator and denominator).
 * Floating-point sums over many orders can land a hair either side of a half dollar
 * (27.4999999 for an exact 27.50), which is enough to flip "the nearest dollar"; the exact
 * value cannot.
 * @returns {Array<{ n: bigint, d: bigint }>} each player's equity as a reduced fraction
 */
export function icmExact(stacks, payouts) {
    const st = stacks.map((s) => BigInt(s));
    const pay = payouts.map((p) => BigInt(p));
    const out = stacks.map(() => ({ n: 0n, d: 1n }));
    const add = (i, n, d) => {
        const cur = out[i];
        let nn = cur.n * d + n * cur.d; let dd = cur.d * d;
        const g = gcd(nn, dd) || 1n; nn /= g; dd /= g;
        out[i] = { n: nn, d: dd };
    };
    const perm = (left, acc) => {
        if (!left.length) {
            let num = 1n; let den = 1n; let rest = acc.slice();
            for (let k = 0; k < acc.length; k += 1) {
                const tot = rest.reduce((s, i) => s + st[i], 0n);
                num *= st[acc[k]]; den *= tot; rest = rest.filter((i) => i !== acc[k]);
            }
            acc.forEach((pl, place) => { if (place < pay.length) add(pl, num * pay[place], den); });
            return;
        }
        for (const x of left) perm(left.filter((y) => y !== x), [...acc, x]);
    };
    perm([...Array(stacks.length).keys()], []);
    return out;
}

/**
 * Nearest whole dollar of an exact fraction, or null when the value is exactly half way
 * between two dollars: "$27.50 to the nearest dollar" has no single answer, so such a
 * question can never be verified.
 */
export function nearestDollarExact({ n, d }) {
    const twice = 2n * n;
    if (twice % d === 0n && (twice / d) % 2n !== 0n) return null;
    return Number((twice + d) / (2n * d));
}

// ---------------------------------------------------------------- formatting (re-implemented here)

const money = (n) => `$${Math.round(n).toLocaleString('en-US')}`;
const num = (n) => Math.round(n).toLocaleString('en-US');
const one = (x) => (Number.isInteger(x) ? String(x) : x.toFixed(1));
const pctTxt = (x) => `${Math.round(x)}%`;

const positiveInts = (xs) => Array.isArray(xs) && xs.length > 0 && xs.every((x) => Number.isInteger(x) && x > 0);

function icmAnswer(v, check) {
    if (!positiveInts(v.stacks) || !positiveInts(v.payouts) || v.payouts.length > v.stacks.length) return null;
    if (v.stacks.length > 7) return null;
    if (!Number.isInteger(v.who) || v.who < 0 || v.who >= v.stacks.length) return null;
    if (check && !check(v)) return null;
    const dollars = nearestDollarExact(icmExact(v.stacks, v.payouts)[v.who]);
    return dollars == null ? null : money(dollars);
}

// ---------------------------------------------------------------- short-stack shove (re-derived)
//
// The spot is valued by listing its three outcomes and weighting each by its probability in
// exact integer hundredths, not by the writer's closed form:
//   fold                      -> stack - sb, certain
//   all in, big blind folds   -> the blinds go to the shover: stack + bb   (weight 100 - call)
//   all in, called, shover wins  -> both stacks: 2 stack                  (weight call x win)
//   all in, called, shover loses -> 0                                      (weight call x (100 - win))
const isPosInt = (x) => Number.isInteger(x) && x > 0;
function shoveInputsOk(v, needCall) {
    if (!isPosInt(v.sb) || !isPosInt(v.bb) || !isPosInt(v.stack) || v.sb >= v.bb || v.stack <= v.bb) return false;
    if (!Number.isInteger(v.winPct) || v.winPct <= 0 || v.winPct >= 100) return false;
    if (needCall && (!Number.isInteger(v.callPct) || v.callPct <= 0 || v.callPct >= 100)) return false;
    return true;
}
/** Expected final stack of going all in, times 10,000 (BigInt). */
function shoveValueX10k(v, callPct) {
    const outcomes = [
        { weight: BigInt(100 - callPct) * 100n, stack: BigInt(v.stack + v.bb) },
        { weight: BigInt(callPct) * BigInt(v.winPct), stack: BigInt(2 * v.stack) },
        { weight: BigInt(callPct) * BigInt(100 - v.winPct), stack: 0n },
    ];
    return outcomes.reduce((sum, o) => sum + o.weight * o.stack, 0n);
}
function shoveExpectedStack(v) {
    if (!shoveInputsOk(v, true)) return null;
    const x = shoveValueX10k(v, v.callPct);
    if (x % 10000n !== 0n) return null; // the options are whole chips
    return num(Number(x / 10000n));
}
/**
 * The largest call rate (as an exact fraction of a percent) at which the shove is worth at
 * least the fold, found by bisection on whole call percentages and then solved exactly on the
 * bracketing segment, where the shove's value is linear in the call rate.
 */
function shoveBreakEvenCallRate(v) {
    if (!shoveInputsOk(v, false)) return null;
    const foldX10k = BigInt(v.stack - v.sb) * 10000n;
    const gap = (c) => shoveValueX10k(v, c) - foldX10k; // decreasing in c while the shove can lose
    if (gap(0) <= 0n || gap(100) >= 0n) return null; // folding always better, or the shove always is
    let lo = 0; let hi = 100;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (gap(mid) >= 0n) lo = mid; else hi = mid; }
    // Between lo and hi the gap is linear: the root is lo + gap(lo) / (gap(lo) - gap(hi)).
    const gl = gap(lo); const gh = gap(hi);
    const n = BigInt(lo) * (gl - gh) + gl; const d = gl - gh; // root = n / d percent
    const rounded = nearestDollarExact({ n, d }); // nearest whole, refusing an exact half
    return rounded == null ? null : `${rounded}%`;
}

// ---------------------------------------------------------------- solving

export const INDEPENDENT_SOLVER_KINDS = Object.freeze([
    'best_hand', 'showdown', 'river_outs', 'turn_equity', 'combos', 'icm', 'mdf', 'pot_odds', 'alpha',
    'bluff_share', 'pot_after_action', 'spr', 'm_ratio', 'big_blinds', 'average_stack',
    'icm_equal_stacks', 'icm_winner_take_all', 'icm_heads_up', 'icm_flat_tail',
    'shove_expected_stack', 'shove_break_even_call_rate',
]);
const KNOWN = new Set(INDEPENDENT_SOLVER_KINDS);

/**
 * The answer text this solver reaches from the question's inputs (question.verify).
 * Returns undefined for an unknown kind and null when the inputs do not define one
 * answer (a split showdown, a tie in a no-ties equity question, a malformed ICM spot).
 */
export function solveAnswerText(question) {
    const v = question && question.verify;
    if (!v || !KNOWN.has(v.kind)) return undefined;
    switch (v.kind) {
        case 'best_hand': return handNameOf(best7([...v.hole, ...v.board].map(card)));
        case 'showdown': {
            const sc = v.hands.map((h) => best7([...h, ...v.board].map(card)).v);
            const top = Math.max(...sc);
            if (sc.filter((x) => x === top).length !== 1) return null;
            return ['Player A', 'Player B', 'Player C', 'Player D'][sc.indexOf(top)];
        }
        case 'river_outs': return String(riverTally(v.hero, v.vill, v.board).win);
        case 'turn_equity': {
            const t = riverTally(v.hero, v.vill, v.board);
            if (t.tie !== 0) return null; // the question says no ties are possible
            return pctTxt((100 * t.win) / 44);
        }
        case 'combos': return String(countCombos(v));
        case 'icm': return icmAnswer(v);
        case 'icm_equal_stacks': return icmAnswer(v, (x) => x.stacks.every((s) => s === x.stacks[0]));
        case 'icm_winner_take_all': return icmAnswer(v, (x) => x.payouts.length === 1);
        case 'icm_heads_up': return icmAnswer(v, (x) => x.stacks.length === 2 && x.payouts.length === 2 && x.payouts[0] > x.payouts[1]);
        case 'icm_flat_tail': return icmAnswer(v, (x) => x.stacks.length >= 3 && x.payouts.length === x.stacks.length
            && x.payouts.slice(1).every((p) => p === x.payouts[1]) && x.payouts[0] > x.payouts[1]);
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
        case 'shove_expected_stack': return shoveExpectedStack(v);
        case 'shove_break_even_call_rate': return shoveBreakEvenCallRate(v);
        default: return undefined;
    }
}

/**
 * The option index this solver believes is correct.
 *   0-3  exactly one option equals the independently computed answer
 *   -1   the inputs give no single answer, or no option / several options equal it
 *   null the kind is unknown to this solver (never treat as verified)
 */
export function solveIndependently(question) {
    const answer = solveAnswerText(question);
    if (answer === undefined) return null;
    if (answer === null) return -1;
    const options = Array.isArray(question.options) ? question.options : [];
    const hits = options.map((o, i) => (o === answer ? i : -1)).filter((i) => i >= 0);
    return hits.length === 1 ? hits[0] : -1;
}

// ---------------------------------------------------------------- the publication screen

const letters = (s) => String(s).replace(/[^A-Za-z0-9]/g, '');

/**
 * The give-away rules. A question fails when:
 *   - (shipped-bank test rule) the correct option, 4+ letters/digits long, appears in the
 *     question; or
 *   - (database rule, trivia_question_eligibility_v1 'answer_in_question', which the database
 *     applies from 12 characters) the correct option, here already from 5 characters, appears
 *     in the question and no other option (3+ characters) does.
 * Both are stricter than the database, so nothing this screen passes is refused for it.
 * Showdown options are the seat labels the question itself introduces, so they are exempt
 * from the first rule exactly as in the shipped-bank test.
 */
export function answerInQuestion(question) {
    const text = String(question.question || '').toLowerCase();
    const options = (question.options || []).map((o) => String(o).trim());
    const ans = options[question.correct_index];
    if (ans == null) return true;
    const kind = question.verify && question.verify.kind;
    if (kind !== 'showdown' && letters(ans).length >= 4 && text.includes(ans.toLowerCase())) return true;
    if (ans.length >= 5 && text.includes(ans.toLowerCase())
        && !options.some((o, i) => i !== question.correct_index && o.length >= 3 && text.includes(o.toLowerCase()))) {
        return true;
    }
    return false;
}

/** The format family of an option: a lone answer in a different format would give itself away. */
export function optionShape(o) {
    const s = String(o);
    if (/^\$\d{1,3}(,\d{3})*$/.test(s)) return 'money';
    if (/^\d{1,3}%$/.test(s)) return 'percent';
    if (/^\d{1,3}(,\d{3})*(\.\d)?$/.test(s)) return 'number';
    if (/^Player [A-D]$/.test(s)) return 'seat';
    if (/^(High card|One pair|Two pair|Three of a kind|Straight|Flush|Full house|Four of a kind|Straight flush|Royal flush)\b/.test(s)) return 'hand';
    return 'other';
}

/**
 * The solver works from question.verify, so the text the player reads must state those same
 * inputs, in the same roles (whose cards are whose, which stack is whose, every payout).
 * A writer bug that let the text and the inputs drift apart would otherwise be "verified"
 * against a spot nobody is shown.
 */
export function inputsStated(question) {
    const t = String(question.question || '');
    const v = question.verify || {};
    const has = (s) => t.includes(s);
    const cs = (xs) => (Array.isArray(xs) ? xs.join(' ') : '\u0000');
    const seats = 'ABCD';
    const icmStated = (equal) => positiveInts(v.stacks) && positiveInts(v.payouts)
        && v.payouts.every((p) => has(money(p)))
        && (equal ? has(`${num(v.stacks[0])} chips each`)
            : v.stacks.every((s, i) => has(`Player ${seats[i]} ${num(s)}`)) && has(`Player ${seats[v.who]}'s`));
    switch (v.kind) {
        case 'best_hand': return has(`board is ${cs(v.board)}`) && has(`hold ${cs(v.hole)}`);
        case 'showdown': return has(`board is ${cs(v.board)}`)
            && Array.isArray(v.hands) && v.hands.every((h, i) => has(`Player ${seats[i]} (${cs(h)})`));
        case 'river_outs': return has(`board is ${cs(v.board)}`) && has(`hold ${cs(v.hero)}`) && has(`shows ${cs(v.vill)}`);
        case 'turn_equity': return has(`board is ${cs(v.board)}`) && has(`hold ${cs(v.hero)}`) && has(`against ${cs(v.vill)}`);
        case 'combos': return Array.isArray(v.dead) && v.dead.length === 5
            && has(`hold ${cs(v.dead.slice(0, 2))}`) && has(`flop is ${cs(v.dead.slice(2))}`);
        case 'icm': case 'icm_winner_take_all': case 'icm_heads_up': case 'icm_flat_tail': return icmStated(false);
        case 'icm_equal_stacks': return icmStated(true);
        case 'mdf': case 'pot_odds': case 'alpha': case 'bluff_share': return has(num(v.pot)) && has(num(v.bet));
        case 'pot_after_action': return Number.isInteger(v.open) && has(`$${num(v.sb)}/$${num(v.bb)}`) && has(`to ${num(v.open)}`);
        case 'spr': return has(`${num(v.pot)} chips`) && has(`${num(v.behind)} chips`);
        case 'm_ratio': return has(`${num(v.sb)}/${num(v.bb)}`) && has(`${num(v.stack)} chips`);
        case 'big_blinds': return has(`/${num(v.bb)}`) && has(`${num(v.stack)} chips`);
        case 'average_stack': return has(`${num(v.entrants)} entrants`) && has(`${num(v.start)} chips`) && has(`${num(v.left)} players remain`);
        case 'shove_expected_stack': return has(`Blinds are ${num(v.sb)}/${num(v.bb)} with no ante`)
            && has(`each started the hand with ${num(v.stack)} chips`)
            && has(`calls ${v.callPct}% of the time`) && has(`you win ${v.winPct}% of the time`);
        case 'shove_break_even_call_rate': return has(`Blinds are ${num(v.sb)}/${num(v.bb)} with no ante`)
            && has(`each started the hand with ${num(v.stack)} chips`) && has(`you win ${v.winPct}% of the time`);
        default: return false;
    }
}

/**
 * Everything a verified math question must satisfy before it may be published:
 * the independent solver agrees with the marked option and with no other option,
 * the question states the inputs that were solved, the four options are distinct and
 * share one format, the text is printable ASCII and ends with a question mark, and the
 * question never contains its answer.
 * @returns {{ ok: boolean, solved: number|null, reasons: string[] }}
 */
export function checkVerifiedQuestion(question) {
    const reasons = [];
    if (!inputsStated(question)) reasons.push('inputs_not_stated');
    const options = Array.isArray(question.options) ? question.options : [];
    if (options.length !== 4) reasons.push('options_not_four');
    if (new Set(options).size !== options.length) reasons.push('options_not_unique');
    if (!Number.isInteger(question.correct_index) || question.correct_index < 0 || question.correct_index > 3) reasons.push('bad_correct_index');
    if (!String(question.question || '').endsWith('?')) reasons.push('not_a_question');
    if (!/^[\x20-\x7E]+$/.test(String(question.question || '') + options.join('') + String(question.explanation || ''))) reasons.push('non_ascii');
    if (new Set(options.map(optionShape)).size !== 1 || options.some((o) => optionShape(o) === 'other')) reasons.push('option_format_gives_answer_away');
    const solved = solveIndependently(question);
    if (solved === null) reasons.push('unknown_kind');
    else if (solved !== question.correct_index) reasons.push('solver_disagrees');
    if (answerInQuestion(question)) reasons.push('answer_in_question');
    return { ok: reasons.length === 0, solved, reasons };
}
