/**
 * Verified math trivia questions (owner direction 2026-11-29: every question must be
 * verified, true and correct, and must never hint at its answer).
 *
 * Every question built here has its answer CALCULATED, not written: hand strength by a
 * seven-card evaluator, river outs and equity by enumerating every remaining card, combos
 * by counting the cards left in the deck, ICM by the Malmuth-Harville recursion, and the
 * tournament and pot arithmetic directly. __tests__/trivia-verified-math-questions.test.mjs
 * recomputes every answer with a second, independent implementation.
 *
 * Pure and deterministic: the same seed always builds the same bank.
 */

export const RANK_CHARS = '23456789TJQKA';
export const SUIT_CHARS = 'shdc';
const RANK_ONE = ['', '', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'jack', 'queen', 'king', 'ace'];
const RANK_MANY = ['', '', 'twos', 'threes', 'fours', 'fives', 'sixes', 'sevens', 'eights', 'nines', 'tens', 'jacks', 'queens', 'kings', 'aces'];

export const CATEGORY_NAMES = Object.freeze([
    'high card', 'one pair', 'two pair', 'three of a kind', 'straight', 'flush', 'full house',
    'four of a kind', 'straight flush',
]);

// ---------------------------------------------------------------- cards and RNG

export function cardText(c) { return RANK_CHARS[c.r - 2] + SUIT_CHARS[c.s]; }
export function cardsText(cs) { return cs.map(cardText).join(' '); }
export function parseCard(t) { return { r: RANK_CHARS.indexOf(t[0]) + 2, s: SUIT_CHARS.indexOf(t[1]) }; }
export function fullDeck() {
    const d = [];
    for (let s = 0; s < 4; s += 1) for (let r = 2; r <= 14; r += 1) d.push({ r, s });
    return d;
}
const key = (c) => c.r * 4 + c.s;

export function makeRng(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
function shuffle(rng, arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i -= 1) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
}
function deal(rng, n, exclude = []) {
    const used = new Set(exclude.map(key));
    const left = shuffle(rng, fullDeck().filter((c) => !used.has(key(c))));
    return left.slice(0, n);
}

// ---------------------------------------------------------------- seven-card evaluator
// Returns { cat, ranks } where cat is 0..8 (CATEGORY_NAMES) and ranks breaks ties
// (compare lexicographically). Works for 5, 6 or 7 cards.

function straightHigh(rankSet) {
    for (let hi = 14; hi >= 5; hi -= 1) {
        let ok = true;
        for (let k = 0; k < 5; k += 1) {
            const r = hi - k === 1 ? 14 : hi - k;
            if (!rankSet.has(r)) { ok = false; break; }
        }
        if (ok) return hi;
    }
    return 0;
}

export function evaluate(cards) {
    const bySuit = [[], [], [], []];
    const counts = new Map();
    for (const c of cards) { bySuit[c.s].push(c.r); counts.set(c.r, (counts.get(c.r) || 0) + 1); }
    for (const s of bySuit) {
        if (s.length >= 5) {
            const sh = straightHigh(new Set(s));
            if (sh) return { cat: 8, ranks: [sh] };
        }
    }
    const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
    const quads = groups.filter((g) => g[1] === 4).map((g) => g[0]);
    const trips = groups.filter((g) => g[1] === 3).map((g) => g[0]);
    const pairs = groups.filter((g) => g[1] === 2).map((g) => g[0]);
    const desc = [...counts.keys()].sort((a, b) => b - a);
    if (quads.length) {
        const q = quads[0];
        return { cat: 7, ranks: [q, desc.find((r) => r !== q)] };
    }
    if (trips.length && (trips.length > 1 || pairs.length)) {
        const t = trips[0];
        const p = Math.max(...trips.slice(1), ...pairs);
        return { cat: 6, ranks: [t, p] };
    }
    for (const s of bySuit) {
        if (s.length >= 5) return { cat: 5, ranks: s.slice().sort((a, b) => b - a).slice(0, 5) };
    }
    const sh = straightHigh(new Set(desc));
    if (sh) return { cat: 4, ranks: [sh] };
    if (trips.length) {
        const t = trips[0];
        return { cat: 3, ranks: [t, ...desc.filter((r) => r !== t).slice(0, 2)] };
    }
    if (pairs.length >= 2) {
        const [p1, p2] = pairs.slice(0, 2);
        return { cat: 2, ranks: [p1, p2, desc.find((r) => r !== p1 && r !== p2)] };
    }
    if (pairs.length === 1) {
        const p = pairs[0];
        return { cat: 1, ranks: [p, ...desc.filter((r) => r !== p).slice(0, 3)] };
    }
    return { cat: 0, ranks: desc.slice(0, 5) };
}

export function compareHands(a, b) {
    if (a.cat !== b.cat) return a.cat - b.cat;
    for (let i = 0; i < Math.max(a.ranks.length, b.ranks.length); i += 1) {
        const d = (a.ranks[i] || 0) - (b.ranks[i] || 0);
        if (d) return d;
    }
    return 0;
}

export function handName(h) {
    const [a, b] = h.ranks;
    switch (h.cat) {
        case 8: return a === 14 ? 'Royal flush' : `Straight flush, ${RANK_ONE[a]}-high`;
        case 7: return `Four of a kind, ${RANK_MANY[a]}`;
        case 6: return `Full house, ${RANK_MANY[a]} full of ${RANK_MANY[b]}`;
        case 5: return `Flush, ${RANK_ONE[a]}-high`;
        case 4: return `Straight, ${RANK_ONE[a]}-high`;
        case 3: return `Three of a kind, ${RANK_MANY[a]}`;
        case 2: return `Two pair, ${RANK_MANY[a]} and ${RANK_MANY[b]}`;
        case 1: return `One pair, ${RANK_MANY[a]}`;
        default: return `High card, ${RANK_ONE[a]}`;
    }
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// ---------------------------------------------------------------- option helpers

function finish(rng, base, correct, distractors, meta) {
    const uniq = [];
    for (const d of distractors) {
        if (d !== correct && !uniq.includes(d)) uniq.push(d);
        if (uniq.length === 3) break;
    }
    if (uniq.length < 3) return null;
    const slot = meta.slot;
    const opts = shuffle(rng, uniq);
    opts.splice(slot, 0, correct);
    return { ...base, options: opts, correct_index: slot };
}

const pct = (x) => `${Math.round(x)}%`;
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const money = (n) => `$${fmt(n)}`;

// ---------------------------------------------------------------- 1. best five-card hand (rule_knowledge)

function plausibleNames(rng, hole, board, best) {
    const all = [...hole, ...board];
    const ranks = [...new Set(all.map((c) => c.r))].sort((a, b) => b - a);
    const boardRanks = [...new Set(board.map((c) => c.r))].sort((a, b) => b - a);
    const out = [];
    const r1 = best.ranks[0];
    const r2 = best.ranks[1] || ranks.find((r) => r !== r1) || 2;
    const other = ranks.filter((r) => r !== r1 && r !== r2);
    const o = other[0] || (r1 === 14 ? 13 : 14);
    // Neighbouring categories built from the ranks actually on the table.
    out.push(handName({ cat: 1, ranks: [r1] }));
    out.push(handName({ cat: 2, ranks: [Math.max(r1, r2), Math.min(r1, r2) === Math.max(r1, r2) ? o : Math.min(r1, r2)] }));
    out.push(handName({ cat: 2, ranks: [Math.max(r1, o), Math.min(r1, o)] }));
    out.push(handName({ cat: 3, ranks: [r1] }));
    out.push(handName({ cat: 3, ranks: [r2] }));
    out.push(handName({ cat: 6, ranks: [r1, r2] }));
    out.push(handName({ cat: 6, ranks: [r2, r1] }));
    out.push(handName({ cat: 7, ranks: [r1] }));
    out.push(handName({ cat: 5, ranks: [ranks[0]] }));
    out.push(handName({ cat: 4, ranks: [Math.max(5, Math.min(14, ranks[0]))] }));
    out.push(handName({ cat: 4, ranks: [Math.max(5, Math.min(14, r1 + 1))] }));
    out.push(handName({ cat: 0, ranks: [ranks[0]] }));
    out.push(handName({ cat: 1, ranks: [boardRanks[0]] }));
    out.push(handName({ cat: 2, ranks: [boardRanks[0], boardRanks[1] || 2] }));
    if (best.cat === 8 || best.cat === 5) out.push(handName({ cat: 4, ranks: [Math.max(5, best.ranks[0])] }));
    if (best.cat === 4) out.push(handName({ cat: 4, ranks: [Math.min(14, best.ranks[0] + 1)] }), handName({ cat: 4, ranks: [Math.max(5, best.ranks[0] - 1)] }));
    return shuffle(rng, out.filter((n) => !/(\w+) (and|full of) \1$/.test(n)));
}

export function buildBestHand(rng, slot, wantCat) {
    for (let tries = 0; tries < 4000; tries += 1) {
        const cards = deal(rng, 7);
        const hole = cards.slice(0, 2); const board = cards.slice(2);
        const best = evaluate(cards);
        if (wantCat != null && best.cat !== wantCat) continue;
        const correct = handName(best);
        const distractors = plausibleNames(rng, hole, board, best).filter((n) => n !== correct);
        // A distractor must not describe a hand this holding can actually make as its best
        // or that equals the correct one; all distractors are different names by construction.
        const q = `The board is ${cardsText(board)} and you hold ${cardsText(hole)}. What is your best five-card hand?`;
        const diff = best.cat >= 7 ? 'hard' : best.cat >= 2 ? 'medium' : 'easy';
        const base = {
            category: 'rule_knowledge', subcategory: 'hand_reading', difficulty: diff,
            question: q,
            explanation: `Using any five of the seven cards, your best hand is ${correct.toLowerCase()}.`,
            verify: { kind: 'best_hand', hole: hole.map(cardText), board: board.map(cardText) },
        };
        const out = finish(rng, base, correct, distractors, { slot });
        if (out) return out;
    }
    return null;
}

// ---------------------------------------------------------------- 2. showdown winner among four (rule_knowledge)

export function buildShowdown(rng, slot) {
    for (let tries = 0; tries < 4000; tries += 1) {
        const cards = deal(rng, 13);
        const board = cards.slice(0, 5);
        const hands = [0, 1, 2, 3].map((i) => cards.slice(5 + 2 * i, 7 + 2 * i));
        const evals = hands.map((h) => evaluate([...h, ...board]));
        const order = [0, 1, 2, 3].sort((a, b) => compareHands(evals[b], evals[a]));
        if (compareHands(evals[order[0]], evals[order[1]]) === 0) continue; // no split pots
        // Keep it interesting: the top two must be the same category or one category apart.
        if (evals[order[0]].cat - evals[order[1]].cat > 1) continue;
        if (evals[order[0]].cat < 1) continue;
        const names = ['Player A', 'Player B', 'Player C', 'Player D'];
        // Put the winner at the requested slot by relabelling seats.
        const winner = order[0];
        const seats = [0, 1, 2, 3].filter((i) => i !== winner);
        const arranged = shuffle(rng, seats);
        arranged.splice(slot, 0, winner);
        const labelled = arranged.map((h, i) => `${names[i]} (${cardsText(hands[h])})`);
        const q = `The board is ${cardsText(board)}. ${labelled.join(', ')}. Which player wins the pot?`;
        return {
            category: 'rule_knowledge', subcategory: 'showdown', difficulty: evals[order[0]].cat === evals[order[1]].cat ? 'hard' : 'medium',
            question: q,
            options: arranged.map((h, i) => names[i]),
            correct_index: slot,
            explanation: `${names[slot]} wins with ${handName(evals[winner]).toLowerCase()}; the next best hand is ${handName(evals[order[1]]).toLowerCase()}.`,
            verify: { kind: 'showdown', board: board.map(cardText), hands: arranged.map((h) => hands[h].map(cardText)) },
        };
    }
    return null;
}

// ---------------------------------------------------------------- 3. river outs and turn equity (cash_game_situations)

export function riverCounts(hero, vill, board4) {
    const used = new Set([...hero, ...vill, ...board4].map(key));
    let win = 0; let tie = 0; let n = 0;
    for (const c of fullDeck()) {
        if (used.has(key(c))) continue;
        n += 1;
        const b = [...board4, c];
        const d = compareHands(evaluate([...hero, ...b]), evaluate([...vill, ...b]));
        if (d > 0) win += 1; else if (d === 0) tie += 1;
    }
    return { win, tie, n };
}

export function buildRiverOuts(rng, slot) {
    for (let tries = 0; tries < 4000; tries += 1) {
        const cards = deal(rng, 8);
        const hero = cards.slice(0, 2); const vill = cards.slice(2, 4); const board = cards.slice(4);
        // Hero must be behind on the turn and have between 2 and 20 outright outs.
        if (compareHands(evaluate([...hero, ...board]), evaluate([...vill, ...board])) >= 0) continue;
        const { win, tie } = riverCounts(hero, vill, board);
        if (win < 2 || win > 20) continue;
        const correct = String(win);
        const near = shuffle(rng, [win + 2, win - 2, win + 3, win - 3, win * 2, win + 1, win - 1]);
        const ds = (tie > 0 ? [win + tie, ...near] : near).filter((x) => x >= 0 && x !== win).map(String);
        const base = {
            category: 'cash_game_situations', subcategory: 'river_outs', difficulty: win > 9 ? 'hard' : 'medium',
            question: `The turn board is ${cardsText(board)}. You hold ${cardsText(hero)} and your opponent shows ${cardsText(vill)}. How many river cards give you the outright winning hand?`,
            explanation: `Of the 44 unseen cards, exactly ${win} make your hand beat ${cardsText(vill)} outright${tie ? `; ${tie} more would only split the pot` : ''}.`,
            verify: { kind: 'river_outs', hero: hero.map(cardText), vill: vill.map(cardText), board: board.map(cardText) },
        };
        const out = finish(rng, base, correct, ds, { slot });
        if (out) return out;
    }
    return null;
}

export function buildTurnEquity(rng, slot) {
    for (let tries = 0; tries < 4000; tries += 1) {
        const cards = deal(rng, 8);
        const hero = cards.slice(0, 2); const vill = cards.slice(2, 4); const board = cards.slice(4);
        if (compareHands(evaluate([...hero, ...board]), evaluate([...vill, ...board])) >= 0) continue;
        const { win, tie, n } = riverCounts(hero, vill, board);
        if (win < 3 || win > 18 || tie > 0) continue;
        const eq = (100 * win) / n;
        const correct = pct(eq);
        const cands = [eq + 4, eq - 4, eq + 8, win * 2, eq + 12, eq - 8].map((x) => Math.round(x))
            .filter((x) => x > 0 && x < 100 && Math.abs(x - Math.round(eq)) >= 3).map((x) => `${x}%`);
        const base = {
            category: 'cash_game_situations', subcategory: 'turn_equity', difficulty: 'hard',
            question: `The turn board is ${cardsText(board)}. You hold ${cardsText(hero)} against ${cardsText(vill)}, and there are no ties possible. What is your exact chance to win on the river, to the nearest percent?`,
            explanation: `${win} of the 44 unseen river cards win for you: ${win}/44 = ${(eq).toFixed(1)}%.`,
            verify: { kind: 'turn_equity', hero: hero.map(cardText), vill: vill.map(cardText), board: board.map(cardText) },
        };
        const out = finish(rng, base, correct, shuffle(rng, cands), { slot });
        if (out) return out;
    }
    return null;
}

// ---------------------------------------------------------------- 4. combos with blockers (gto_theory)

export function comboCount(r1, r2, suited, dead) {
    const live = (r) => [0, 1, 2, 3].filter((s) => !dead.some((c) => c.r === r && c.s === s));
    const a = live(r1); const b = live(r2);
    if (r1 === r2) return (a.length * (a.length - 1)) / 2;
    if (suited === 'suited') return a.filter((s) => b.includes(s)).length;
    if (suited === 'offsuit') { let n = 0; for (const x of a) for (const y of b) if (x !== y) n += 1; return n; }
    return a.length * b.length;
}

const HAND_LABEL = (r1, r2, suited) => (r1 === r2 ? `${RANK_CHARS[r1 - 2]}${RANK_CHARS[r2 - 2]}`
    : `${RANK_CHARS[Math.max(r1, r2) - 2]}${RANK_CHARS[Math.min(r1, r2) - 2]}${suited === 'suited' ? 's' : suited === 'offsuit' ? 'o' : ''}`);
const HAND_WORDS = (r1, r2, suited) => (r1 === r2 ? `pocket ${RANK_MANY[r1]} (${HAND_LABEL(r1, r2)})`
    : `${HAND_LABEL(r1, r2, suited)}${suited === 'suited' ? ' (suited)' : suited === 'offsuit' ? ' (offsuit)' : ' (suited or offsuit)'}`);

export function buildCombos(rng, slot) {
    for (let tries = 0; tries < 4000; tries += 1) {
        const cards = deal(rng, 5);
        const hero = cards.slice(0, 2); const board = cards.slice(2);
        const dead = [...hero, ...board];
        const deadRanks = dead.map((c) => c.r);
        const r1 = pick(rng, deadRanks.concat([14, 13, 12, 11, 10]));
        let r2 = pick(rng, deadRanks.concat([14, 13, 12, 11, 10, r1]));
        const suited = r1 === r2 ? 'pair' : pick(rng, ['any', 'any', 'suited', 'offsuit']);
        const n = comboCount(r1, r2, suited, dead);
        const full = r1 === r2 ? 6 : suited === 'suited' ? 4 : suited === 'offsuit' ? 12 : 16;
        if (n === full) continue; // the blockers must matter
        const ds = [full, n + 1, n - 1, n + 2, n * 2, full - 1, n + 3].filter((x) => x >= 0 && x !== n).map(String);
        const base = {
            category: 'gto_theory', subcategory: 'combinatorics', difficulty: suited === 'any' ? 'medium' : 'hard',
            question: `You hold ${cardsText(hero)} and the flop is ${cardsText(board)}. How many combinations of ${HAND_WORDS(r1, r2, suited)} can your opponent hold?`,
            explanation: `Remove the five cards you can see: ${n} combinations of ${HAND_LABEL(r1, r2, suited === 'pair' ? '' : suited)} remain (${full} with no cards removed).`,
            verify: { kind: 'combos', r1, r2, suited, dead: dead.map(cardText) },
        };
        const out = finish(rng, base, String(n), shuffle(rng, ds), { slot });
        if (out) return out;
    }
    return null;
}

// ---------------------------------------------------------------- 5. bet-size theory with distinct ratios (gto_theory, cash)

const BET_FRACTIONS = [
    [1, 4], [1, 3], [2, 5], [1, 2], [3, 5], [2, 3], [3, 4], [4, 5], [1, 1], [5, 4], [3, 2], [2, 1], [5, 2], [3, 1],
];
const POT_SIZES = [60, 90, 120, 150, 180, 240, 300, 360, 450, 600, 900, 1200];

export function buildBetTheory(rng) {
    const out = [];
    let slot = 0;
    BET_FRACTIONS.forEach(([n, d], i) => {
        const pot = POT_SIZES[i % POT_SIZES.length] * d;
        const bet = (pot * n) / d;
        const mk = (kind, cat, sub, question, val, explanation, spread) => {
            const correct = pct(val);
            const cands = spread.map((x) => Math.round(x)).filter((x) => x > 0 && x < 100 && Math.abs(x - Math.round(val)) >= 3).map((x) => `${x}%`);
            const r = finish(rng, { category: cat, subcategory: sub, difficulty: 'medium', question, explanation, verify: { kind, pot, bet } }, correct, shuffle(rng, cands), { slot: slot % 4 });
            slot += 1;
            if (r) out.push(r);
        };
        const mdf = (100 * pot) / (pot + bet);
        mk('mdf', 'gto_theory', 'defense_frequency',
            `On the river the pot is ${fmt(pot)} chips and your opponent bets ${fmt(bet)}. What minimum defense frequency keeps a pure bluff from showing an automatic profit, to the nearest percent?`,
            mdf, `MDF = pot / (pot + bet) = ${fmt(pot)} / ${fmt(pot + bet)} = ${mdf.toFixed(1)}%.`,
            [100 - mdf, (100 * bet) / (pot + 2 * bet), mdf + 10, mdf - 10, (100 * bet) / pot]);
        const req = (100 * bet) / (pot + 2 * bet);
        mk('pot_odds', 'cash_game_situations', 'pot_odds',
            `The pot is ${fmt(pot)} chips and your opponent bets ${fmt(bet)} on the river. What share of the time must your call win to break even, to the nearest percent?`,
            req, `You call ${fmt(bet)} to win a final pot of ${fmt(pot + 2 * bet)}: ${fmt(bet)} / ${fmt(pot + 2 * bet)} = ${req.toFixed(1)}%.`,
            [(100 * bet) / (pot + bet), (100 * bet) / pot, req + 10, req - 8, 100 - req]);
        const alpha = (100 * bet) / (pot + bet);
        mk('alpha', 'gto_theory', 'bluff_break_even',
            `The pot is ${fmt(pot)} chips and you bet ${fmt(bet)} as a pure bluff. How often must your opponent fold for the bluff to break even, to the nearest percent?`,
            alpha, `A bluff risks ${fmt(bet)} to win ${fmt(pot)}: ${fmt(bet)} / ${fmt(pot + bet)} = ${alpha.toFixed(1)}%.`,
            [(100 * bet) / (pot + 2 * bet), (100 * pot) / (pot + bet), (100 * bet) / pot, alpha + 10]);
        const bluffShare = (100 * bet) / (pot + 2 * bet);
        mk('bluff_share', 'gto_theory', 'balanced_river_range',
            `On the river you bet ${fmt(bet)} into a pot of ${fmt(pot)} with a polarized range. In theory, what share of your betting range should be bluffs to make your opponent indifferent to calling, to the nearest percent?`,
            bluffShare, `Bluffs = bet / (pot + 2 x bet) = ${fmt(bet)} / ${fmt(pot + 2 * bet)} = ${bluffShare.toFixed(1)}% of the betting range.`,
            [(100 * bet) / (pot + bet), (100 * pot) / (pot + bet), bluffShare + 10, 50]);
    });
    return out;
}

// ---------------------------------------------------------------- 6. pot after preflop action and SPR (cash_game_situations)

const STAKES = [[1, 2], [2, 5], [5, 10], [10, 20], [25, 50], [50, 100], [100, 200]];

export function buildPotAfterAction(rng, slot) {
    const [sb, bb] = pick(rng, STAKES);
    const openX = pick(rng, [2.5, 3, 3.5, 4, 5]);
    const open = openX * bb;
    const seats = ['UTG', 'the hijack', 'the cutoff', 'the button'];
    const openerIdx = Math.floor(rng() * seats.length);
    const callers = seats.slice(openerIdx + 1).filter(() => rng() < 0.5);
    const sbCalls = rng() < 0.4; const bbCalls = rng() < 0.6;
    let pot = open + callers.length * open;
    pot += sbCalls ? open : sb;
    pot += bbCalls ? open : bb;
    const parts = [`${cap(seats[openerIdx])} raises to ${fmt(open)}`];
    for (const c of callers) parts.push(`${c} calls`);
    parts.push(sbCalls ? 'the small blind calls' : 'the small blind folds');
    parts.push(bbCalls ? 'the big blind calls' : 'the big blind folds');
    if (!callers.length && !sbCalls && !bbCalls) return null;
    const ds = [pot + sb, pot - (sbCalls ? 0 : sb), pot + bb, pot - open, pot + open, pot - bb].filter((x) => x > 0 && x !== pot).map(money);
    return finish(rng, {
        category: 'cash_game_situations', subcategory: 'pot_size', difficulty: 'easy',
        question: `In a $${fmt(sb)}/$${fmt(bb)} no-limit hold'em game with no ante or rake, ${parts.join(', ')}. How much is in the pot when the flop is dealt?`,
        explanation: `${callers.length + 1 + (sbCalls ? 1 : 0) + (bbCalls ? 1 : 0)} players put in ${money(open)} each, plus any folded blind money: ${money(pot)}.`,
        verify: { kind: 'pot_after_action', sb, bb, open, callers: callers.length, sbCalls, bbCalls },
    }, money(pot), shuffle(rng, ds), { slot });
}

export function buildSpr(rng, slot) {
    const pot = pick(rng, [20, 30, 40, 50, 60, 80, 100, 120, 150, 200, 250, 300]);
    const spr = pick(rng, [0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12]);
    const behind = pot * spr;
    const fmtSpr = (x) => (Number.isInteger(x) ? String(x) : x.toFixed(1));
    const ds = [spr * 2, spr + 1, Math.max(0.5, spr - 1), (behind + pot) / pot, spr / 2].filter((x) => x !== spr).map(fmtSpr);
    return finish(rng, {
        category: 'cash_game_situations', subcategory: 'spr', difficulty: 'easy',
        question: `The flop pot is ${fmt(pot)} chips and the effective stack behind is ${fmt(behind)} chips. What is the stack-to-pot ratio (SPR)?`,
        explanation: `SPR = effective stack / pot = ${fmt(behind)} / ${fmt(pot)} = ${fmtSpr(spr)}.`,
        verify: { kind: 'spr', pot, behind },
    }, fmtSpr(spr), shuffle(rng, [...new Set(ds)]), { slot });
}

// ---------------------------------------------------------------- 7. ICM (icm_chip_ev)

export function icmEquity(stacks, payouts) {
    const n = stacks.length;
    const eq = new Array(n).fill(0);
    const rec = (remaining, place, prob) => {
        if (place >= payouts.length || remaining.length === 0 || prob === 0) return;
        const total = remaining.reduce((s, i) => s + stacks[i], 0);
        for (const i of remaining) {
            const p = (prob * stacks[i]) / total;
            eq[i] += p * payouts[place];
            rec(remaining.filter((j) => j !== i), place + 1, p);
        }
    };
    rec([...Array(n).keys()], 0, 1);
    return eq;
}

const PAYOUT_SETS = [
    [500, 300, 200], [700, 300], [5000, 3000, 2000], [1000, 600, 400], [50, 30, 20],
    [6500, 3500], [4000, 2500, 1500, 1000], [3000, 2000, 1000], [10000, 6000, 4000], [2000, 1200, 800],
];
export function buildIcm(rng, slot) {
    for (let tries = 0; tries < 200; tries += 1) {
        const payouts = pick(rng, PAYOUT_SETS);
        const n = Math.max(payouts.length, pick(rng, [3, 3, 4]));
        if (n > 4) continue;
        const unit = pick(rng, [500, 1000, 2500, 5000]);
        const stacks = Array.from({ length: n }, () => unit * (1 + Math.floor(rng() * 9)));
        if (new Set(stacks).size < n) continue;
        const eq = icmEquity(stacks, payouts);
        const who = Math.floor(rng() * n);
        const prize = payouts.reduce((s, x) => s + x, 0);
        const chipShare = (prize * stacks[who]) / stacks.reduce((s, x) => s + x, 0);
        const c = Math.round(eq[who]);
        const step = Math.max(1, Math.round(prize * 0.03));
        if (Math.abs(chipShare - c) < step) continue; // the classic mistake must be a distinct wrong answer
        const ds = [chipShare, c + 2 * step, c - 2 * step, c + 4 * step, payouts[0] * stacks[who] / Math.max(...stacks)]
            .map(Math.round).filter((x) => x > 0 && Math.abs(x - c) >= step).map(money);
        const names = ['A', 'B', 'C', 'D'];
        const desc = stacks.map((s, i) => `Player ${names[i]} ${fmt(s)}`).join(', ');
        const pay = payouts.map((p, i) => `${money(p)} for ${['1st', '2nd', '3rd', '4th'][i]}`).join(', ');
        const out = finish(rng, {
            category: 'icm_chip_ev', subcategory: 'icm_equity', difficulty: 'hard',
            question: `${['', '', 'Two', 'Three', 'Four'][n]} players remain and the payouts are ${pay}. Chip stacks: ${desc}. Using the Malmuth-Harville ICM model, what is Player ${names[who]}'s prize equity, to the nearest dollar?`,
            explanation: `Malmuth-Harville gives Player ${names[who]} ${money(eq[who])}. A straight chip-share split would be ${money(chipShare)}, which overvalues big stacks.`,
            verify: { kind: 'icm', stacks, payouts, who },
        }, money(c), shuffle(rng, ds), { slot });
        if (out) return out;
    }
    return null;
}

// ---------------------------------------------------------------- 8. tournament arithmetic (mtt_situations)

const BLINDS = [[100, 200], [150, 300], [200, 400], [250, 500], [300, 600], [400, 800], [500, 1000], [600, 1200], [800, 1600], [1000, 2000], [1500, 3000], [2000, 4000], [2500, 5000], [3000, 6000], [5000, 10000]];

export function buildMRatio(rng, slot) {
    const [sb, bb] = pick(rng, BLINDS);
    const bbAnte = rng() < 0.6;
    const players = pick(rng, [6, 8, 9]);
    const ante = bbAnte ? bb : bb / 10;
    const round = sb + bb + (bbAnte ? bb : ante * players);
    const m = pick(rng, [2, 3, 4, 5, 6, 8, 10, 12, 15, 20]);
    const stack = round * m;
    const anteText = bbAnte ? `a ${fmt(bb)} big blind ante` : `a ${fmt(ante)} ante from each of the ${players} players`;
    const ds = [stack / (sb + bb), stack / bb, m + 2, m - 1, stack / (round + bb)].map((x) => Math.round(x * 10) / 10)
        .filter((x) => x > 0 && x !== m).map((x) => (Number.isInteger(x) ? String(x) : x.toFixed(1)));
    return finish(rng, {
        category: 'mtt_situations', subcategory: 'm_ratio', difficulty: 'medium',
        question: `Blinds are ${fmt(sb)}/${fmt(bb)} with ${anteText} at ${players === 8 ? 'an' : 'a'} ${players}-handed table. You have ${fmt(stack)} chips. What is your M (your stack divided by the pot before any action)?`,
        explanation: `The pot before action is ${fmt(sb)} + ${fmt(bb)} + ${fmt(round - sb - bb)} = ${fmt(round)}, so M = ${fmt(stack)} / ${fmt(round)} = ${m}.`,
        verify: { kind: 'm_ratio', sb, bb, bbAnte, players, stack },
    }, String(m), shuffle(rng, [...new Set(ds)]), { slot });
}

export function buildBigBlinds(rng, slot) {
    const [sb, bb] = pick(rng, BLINDS);
    const halves = 2 + Math.floor(rng() * 120);
    const stack = (bb * halves) / 2;
    const v = halves / 2;
    const f = (x) => (Number.isInteger(x) ? String(x) : x.toFixed(1));
    const ds = [stack / sb, stack / (sb + bb), v + 1, v - 1, v * 2].map((x) => Math.round(x * 10) / 10).filter((x) => x > 0 && x !== v).map(f);
    return finish(rng, {
        category: 'mtt_situations', subcategory: 'stack_in_big_blinds', difficulty: 'easy',
        question: `Blinds are ${fmt(sb)}/${fmt(bb)} and you have ${fmt(stack)} chips. How many big blinds is your stack?`,
        explanation: `${fmt(stack)} / ${fmt(bb)} = ${f(v)} big blinds.`,
        verify: { kind: 'big_blinds', bb, stack },
    }, f(v), shuffle(rng, [...new Set(ds)]), { slot });
}

export function buildAverageStack(rng, slot) {
    const entrants = pick(rng, [120, 180, 250, 300, 400, 500, 600, 800, 1000, 1200, 1500, 2000, 2500, 3000, 6000, 8000]);
    const start = pick(rng, [10000, 15000, 20000, 25000, 30000, 40000, 50000, 60000]);
    const divisors = [];
    for (let d = 2; d <= entrants / 2; d += 1) if (entrants % d === 0 && (entrants / d) >= 9) divisors.push(entrants / d);
    if (!divisors.length) return null;
    const left = pick(rng, divisors);
    const avg = (entrants * start) / left;
    const ds = [start * (entrants / left) / 2, avg * 2, start * left, avg + start, avg - start].map(Math.round).filter((x) => x > 0 && x !== avg).map(fmt);
    return finish(rng, {
        category: 'mtt_situations', subcategory: 'average_stack', difficulty: 'medium',
        question: `A freezeout tournament had ${fmt(entrants)} entrants who each started with ${fmt(start)} chips. ${fmt(left)} players remain. What is the average stack?`,
        explanation: `Total chips ${fmt(entrants * start)} / ${fmt(left)} players = ${fmt(avg)}.`,
        verify: { kind: 'average_stack', entrants, start, left },
    }, fmt(avg), shuffle(rng, [...new Set(ds)]), { slot });
}

// ---------------------------------------------------------------- the bank

export function buildVerifiedMathBank({ seed = 20261129, targets } = {}) {
    const t = {
        best_hand: 450, showdown: 300, river_outs: 300, turn_equity: 150, combos: 220,
        pot_after_action: 200, spr: 60, icm: 450, m_ratio: 250, big_blinds: 120, average_stack: 120, ...targets,
    };
    const rng = makeRng(seed);
    const bank = []; const seen = new Set();
    const add = (q) => {
        if (!q) return false;
        if (seen.has(q.question)) return false;
        seen.add(q.question); bank.push(q); return true;
    };
    let slot = 0;
    const run = (n, fn, tag) => {
        let made = 0; let guard = 0;
        while (made < n && guard < n * 50) {
            guard += 1;
            if (add(fn(slot % 4))) { made += 1; slot += 1; }
        }
        if (made < n) throw new Error(`could only build ${made} of ${n} ${tag}`);
    };
    // Spread best-hand questions over the interesting categories.
    const cats = [1, 2, 2, 3, 4, 4, 5, 5, 6, 6, 7, 8, 0];
    let i = 0;
    run(t.best_hand, (s) => buildBestHand(rng, s, cats[(i += 1) % cats.length]), 'best_hand');
    run(t.showdown, (s) => buildShowdown(rng, s), 'showdown');
    run(t.river_outs, (s) => buildRiverOuts(rng, s), 'river_outs');
    run(t.turn_equity, (s) => buildTurnEquity(rng, s), 'turn_equity');
    run(t.combos, (s) => buildCombos(rng, s), 'combos');
    run(t.pot_after_action, (s) => buildPotAfterAction(rng, s), 'pot_after_action');
    run(t.spr, (s) => buildSpr(rng, s), 'spr');
    run(t.icm, (s) => buildIcm(rng, s), 'icm');
    run(t.m_ratio, (s) => buildMRatio(rng, s), 'm_ratio');
    run(t.big_blinds, (s) => buildBigBlinds(rng, s), 'big_blinds');
    run(t.average_stack, (s) => buildAverageStack(rng, s), 'average_stack');
    for (const q of buildBetTheory(rng)) add(q);
    return bank;
}
