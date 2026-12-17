/**
 * Verified math trivia questions (owner direction 2026-11-29: every question must be
 * verified, true and correct, and must never hint at its answer).
 *
 * Every question built here has its answer CALCULATED, not written: hand strength by a
 * seven-card evaluator, river outs and equity by enumerating every remaining card, combos
 * by counting the cards left in the deck, ICM by the Malmuth-Harville recursion, and the
 * tournament and pot arithmetic directly. src/lib/trivia/verifiedMathSolver.mjs recomputes
 * every answer with a second, independent implementation that shares no code with this file,
 * in __tests__/trivia-verified-math-questions.test.mjs and again at runtime before the daily
 * refill (pages/api/cron/generate-trivia.js, Phase V) inserts anything.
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
    // Both the prompt and chips are whole dollars. Choose the wager once,
    // before deriving contributions, explanations and distractors.
    const open = Math.round(openX * bb);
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
/** An equity exactly half way between two dollars has no single "nearest dollar". */
const isHalfDollar = (x) => Math.abs((x - Math.floor(x)) - 0.5) < 1e-6;

/**
 * `refuseHalfDollar` defaults to `true` so new ICM spots never ask an exact `$x.50` equity
 * with no unique nearest dollar. Only the bare legacy snapshot call `buildVerifiedMathBank()`
 * (seed 20261129 with default targets) disables it to reproduce the shipped 2026-11-29 bank
 * byte for byte.
 */
export function buildIcm(rng, slot, { refuseHalfDollar = true } = {}) {
    for (let tries = 0; tries < 200; tries += 1) {
        const payouts = pick(rng, PAYOUT_SETS);
        const n = Math.max(payouts.length, pick(rng, [3, 3, 4]));
        if (n > 4) continue;
        const unit = pick(rng, [500, 1000, 2500, 5000]);
        const stacks = Array.from({ length: n }, () => unit * (1 + Math.floor(rng() * 9)));
        if (new Set(stacks).size < n) continue;
        const eq = icmEquity(stacks, payouts);
        const who = Math.floor(rng() * n);
        if (refuseHalfDollar && isHalfDollar(eq[who])) continue;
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

// ---------------------------------------------------------------- 7b. ICM a player can solve at the table (icm_chip_ev)
// Four spots where the Malmuth-Harville result has a short closed form, so they are honestly
// easy or medium rather than hard:
//   equal stacks      (easy)    every player's equity is the prize pool / players
//   winner take all   (easy)    one prize: equity is that prize x the share of the chips
//   heads-up          (medium)  2nd prize + (1st - 2nd) x the share of the chips
//   flat lower prizes (medium)  every place but 1st pays the same Y, all paid:
//                               Y + (1st - Y) x the share of the chips
// Every answer is still computed with icmEquity (the same recursion as the hard questions) and
// must equal the closed form; the independent solver re-derives it from every finishing order
// in exact arithmetic. The answer never appears in the question, and an exact half dollar is
// never asked.

const PLACES = ['1st', '2nd', '3rd', '4th', '5th', '6th'];
const PLAYER_WORDS = ['', '', 'Two', 'Three', 'Four', 'Five', 'Six'];
const SEATS = ['A', 'B', 'C', 'D', 'E', 'F'];
const stackList = (stacks) => stacks.map((s, i) => `Player ${SEATS[i]} ${fmt(s)}`).join(', ');
const cents = (x) => (Number.isInteger(x) ? money(x)
    : `$${x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
function joinPlaces(places) {
    if (places.length === 1) return places[0];
    return `${places.slice(0, -1).join(', ')} and ${places[places.length - 1]}`;
}
function unpaidText(paid, n) {
    if (paid >= n) return '';
    const rest = PLACES.slice(paid, n);
    if (rest.length === 1) return `, and nothing for ${rest[0]}`;
    if (rest.length === 2) return `, and nothing for ${rest[0]} or ${rest[1]}`;
    return `, and nothing for ${rest[0]} through ${rest[rest.length - 1]}`;
}

/** n distinct positive parts summing to `total`, in random order. */
function distinctParts(rng, n, total) {
    for (let tries = 0; tries < 200; tries += 1) {
        const cuts = new Set();
        while (cuts.size < n - 1) cuts.add(1 + Math.floor(rng() * (total - 1)));
        const sorted = [...cuts].sort((a, b) => a - b);
        const parts = [...sorted, total].map((c, i) => c - (i ? sorted[i - 1] : 0));
        if (new Set(parts).size === n) return shuffle(rng, parts);
    }
    return null;
}

/**
 * Shared tail for the closed-form ICM kinds. `value` is the closed form; the recursion must
 * agree with it to the cent. Conceptual mistakes are preferred as distractors, then near
 * neighbours; every distractor is at least `gap` dollars from the answer.
 */
function finishIcm(rng, slot, base, value, mistakes, gap) {
    const eq = icmEquity(base.verify.stacks, base.verify.payouts)[base.verify.who];
    if (Math.abs(eq - value) > 0.005 || isHalfDollar(eq)) return null;
    const c = Math.round(eq);
    const correct = money(c);
    if (base.question.includes(correct)) return null; // the answer must never appear in the question
    const near = shuffle(rng, [c + gap, c - gap, c + 2 * gap, c - 2 * gap, c + 3 * gap]);
    const ds = [...shuffle(rng, mistakes), ...near].map(Math.round)
        .filter((x) => x > 0 && Math.abs(x - c) >= gap).map(money);
    return finish(rng, base, correct, ds, { slot });
}

export function buildIcmEqualStacks(rng, slot) {
    for (let tries = 0; tries < 200; tries += 1) {
        const payouts = pick(rng, PAYOUT_SETS);
        const n = payouts.length + pick(rng, [0, 0, 1, 1, 2]);
        if (n < 2 || n > 6) continue;
        const stack = pick(rng, [500, 1000, 2500, 5000]) * (2 + Math.floor(rng() * 19));
        const stacks = new Array(n).fill(stack);
        const sum = payouts.reduce((s, x) => s + x, 0);
        const value = sum / n;
        const k = payouts.length;
        const gap = Math.max(1, Math.round(sum * 0.02));
        const mistakes = [payouts[0] / n, sum / (n - 1), payouts[k - 1], payouts[1] || payouts[0] / 2];
        if (k < n) mistakes.push(sum / k);
        const pay = `${payouts.map((p, i) => `${money(p)} for ${PLACES[i]}`).join(', ')}${unpaidText(k, n)}`;
        const out = finishIcm(rng, slot, {
            category: 'icm_chip_ev', subcategory: 'icm_equal_stacks', difficulty: 'easy',
            question: `${PLAYER_WORDS[n]} players remain with ${fmt(stack)} chips each. The payouts are ${pay}. Using the Malmuth-Harville ICM model, what is each player's prize equity, to the nearest dollar?`,
            explanation: `With equal stacks every player is equally likely to finish in every place, so each one's equity is the prize pool divided by the ${n} players: ${money(sum)} / ${n} = ${cents(value)}.`,
            verify: { kind: 'icm_equal_stacks', stacks, payouts, who: 0 },
        }, value, mistakes, gap);
        if (out) return out;
    }
    return null;
}

const WTA_PRIZES = [400, 600, 1000, 1200, 2000, 2400, 3000, 4000, 5000, 6000, 8000, 10000, 12000, 20000];
export function buildIcmWinnerTakeAll(rng, slot) {
    for (let tries = 0; tries < 200; tries += 1) {
        const n = pick(rng, [2, 3, 3, 4]);
        const totalParts = pick(rng, [10, 20]);
        const parts = distinctParts(rng, n, totalParts);
        if (!parts) continue;
        const unit = pick(rng, [500, 1000, 1500, 2500, 5000]);
        const stacks = parts.map((p) => p * unit);
        const total = totalParts * unit;
        const prize = pick(rng, WTA_PRIZES);
        const who = Math.floor(rng() * n);
        const value = (prize * stacks[who]) / total;
        const others = stacks.filter((_, i) => i !== who).map((s) => (prize * s) / total);
        const mistakes = [prize / n, (prize * stacks[who]) / (total - stacks[who]), ...others].filter((x) => x < prize);
        const out = finishIcm(rng, slot, {
            category: 'icm_chip_ev', subcategory: 'icm_winner_take_all', difficulty: 'easy',
            question: `${PLAYER_WORDS[n]} players remain in a winner-take-all tournament: the winner receives ${money(prize)} and no other place is paid. Chip stacks: ${stackList(stacks)}. Using the Malmuth-Harville ICM model, what is Player ${SEATS[who]}'s prize equity, to the nearest dollar?`,
            explanation: `With a single prize, Player ${SEATS[who]}'s equity is that prize times their chance to win, which the model sets equal to their share of the chips: ${money(prize)} x ${fmt(stacks[who])} / ${fmt(total)} = ${cents(value)}.`,
            verify: { kind: 'icm_winner_take_all', stacks, payouts: [prize], who },
        }, value, mistakes, Math.max(1, Math.round(prize * 0.03)));
        if (out) return out;
    }
    return null;
}

const HEADS_UP_PAYOUTS = [
    [700, 300], [500, 300], [1000, 600], [2000, 1200], [3000, 2000], [5000, 3000], [6500, 3500],
    [4000, 2500], [1500, 900], [8000, 5000], [10000, 6000], [50, 30],
];
export function buildIcmHeadsUp(rng, slot) {
    for (let tries = 0; tries < 200; tries += 1) {
        const [first, second] = pick(rng, HEADS_UP_PAYOUTS);
        const k = pick(rng, [2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17, 18]);
        const unit = pick(rng, [500, 1000, 1500, 2500, 5000]);
        const stacks = [k * unit, (20 - k) * unit];
        const total = 20 * unit;
        const who = Math.floor(rng() * 2);
        const share = stacks[who] / total;
        const value = second + (first - second) * share;
        const mistakes = [
            (first + second) * share,                       // chip share of the whole prize pool
            first * share,                                  // chip share of 1st prize only
            second + (first - second) * (1 - share),        // the opponent's equity
            (first + second) / 2,                           // an even chop
        ];
        const out = finishIcm(rng, slot, {
            category: 'icm_chip_ev', subcategory: 'icm_heads_up', difficulty: 'medium',
            question: `Two players remain and the payouts are ${money(first)} for 1st, ${money(second)} for 2nd. Chip stacks: ${stackList(stacks)}. Using the Malmuth-Harville ICM model, what is Player ${SEATS[who]}'s prize equity, to the nearest dollar?`,
            explanation: `Both players are sure of ${money(second)}; the extra ${money(first - second)} for 1st goes to the winner, and Player ${SEATS[who]}'s chance of winning is their share of the chips: ${money(second)} + ${money(first - second)} x ${fmt(stacks[who])} / ${fmt(total)} = ${cents(value)}.`,
            verify: { kind: 'icm_heads_up', stacks, payouts: [first, second], who },
        }, value, mistakes, Math.max(1, Math.round((first + second) * 0.03)));
        if (out) return out;
    }
    return null;
}

const FLAT_TAIL_PAYOUTS = [
    [1000, 400], [5000, 2000], [3000, 1000], [2000, 500], [600, 200], [10000, 4000], [1500, 500], [4000, 1500],
];
export function buildIcmFlatTail(rng, slot) {
    for (let tries = 0; tries < 200; tries += 1) {
        const [first, rest] = pick(rng, FLAT_TAIL_PAYOUTS);
        const n = pick(rng, [3, 3, 4]);
        const parts = distinctParts(rng, n, 20);
        if (!parts) continue;
        const unit = pick(rng, [500, 1000, 1500, 2500, 5000]);
        const stacks = parts.map((p) => p * unit);
        const total = 20 * unit;
        const payouts = [first, ...new Array(n - 1).fill(rest)];
        const pool = first + (n - 1) * rest;
        const who = Math.floor(rng() * n);
        const share = stacks[who] / total;
        const value = rest + (first - rest) * share;
        const gap = Math.max(1, Math.round(pool * 0.02));
        // A player holding exactly 1/n of the chips gets the same answer from a straight
        // chip-share split; skip that spot so the question tests the idea, not luck.
        if (Math.abs(pool * share - value) < gap) continue;
        const mistakes = [
            pool * share,                       // chip share of the whole prize pool
            first * share,                      // chip share of 1st prize only
            pool / n,                           // an even chop
            rest + (first - rest) / n,          // everyone given the same shot at 1st
        ];
        const lower = joinPlaces(PLACES.slice(1, n));
        const out = finishIcm(rng, slot, {
            category: 'icm_chip_ev', subcategory: 'icm_flat_payouts', difficulty: 'medium',
            question: `${PLAYER_WORDS[n]} players remain. 1st place pays ${money(first)}, and ${lower} each pay ${money(rest)}. Chip stacks: ${stackList(stacks)}. Using the Malmuth-Harville ICM model, what is Player ${SEATS[who]}'s prize equity, to the nearest dollar?`,
            explanation: `Every player is sure of ${money(rest)}, so only the extra ${money(first - rest)} for 1st is in play, and the model gives Player ${SEATS[who]} a chance to win equal to their share of the chips: ${money(rest)} + ${money(first - rest)} x ${fmt(stacks[who])} / ${fmt(total)} = ${cents(value)}.`,
            verify: { kind: 'icm_flat_tail', stacks, payouts, who },
        }, value, mistakes, gap);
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

// ---------------------------------------------------------------- 9. short-stack shove arithmetic (mtt_situations, hard)
//
// One spot, two questions. Folded to the small blind, no ante; hero and the big blind each
// started the hand with `stack` chips (blinds come out of that). Hero goes all in. The big
// blind calls `callPct`% of the time; called, hero wins `winPct`% and never ties.
//   fold:            hero ends with stack - sb
//   shove, BB folds: hero wins the big blind -> stack + bb
//   shove, called:   the pot is 2 x stack; hero wins it winPct% of the time
// Expected stack = (1 - c)(stack + bb) + c w (2 stack), exact in hundredths of a percent.
// Break-even call rate (shove = fold): c* = (sb + bb) / (stack + bb - 2 w stack).

const SHOVE_STACK_BB = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20];

function shoveSpot(rng) {
    const [sb, bb] = pick(rng, BLINDS);
    const stack = bb * pick(rng, SHOVE_STACK_BB);
    return { sb, bb, stack };
}

function shoveText({ sb, bb, stack, callPct, winPct }) {
    return `Blinds are ${fmt(sb)}/${fmt(bb)} with no ante. Everyone folds to you in the small blind, and you and the big blind each started the hand with ${fmt(stack)} chips. You go all in. `
        + (callPct == null
            ? `When the big blind calls you win ${winPct}% of the time and never tie.`
            : `The big blind calls ${callPct}% of the time, and when called you win ${winPct}% of the time and never tie.`);
}

export function buildShoveExpectedStack(rng, slot) {
    const { sb, bb, stack } = shoveSpot(rng);
    const callPct = 5 * (4 + Math.floor(rng() * 11)); // 20..70
    const winPct = 5 * (5 + Math.floor(rng() * 8)); // 25..60
    // Exact expected stack, times 10,000.
    const x10k = (100 - callPct) * 100 * (stack + bb) + callPct * winPct * 2 * stack;
    if (x10k % 10000 !== 0) return null;
    const ev = x10k / 10000;
    const correct = fmt(ev);
    const question = `${shoveText({ sb, bb, stack, callPct, winPct })} What is your expected stack at the end of the hand?`;
    if (question.includes(correct) || ev === stack - sb) return null;
    const c = callPct / 100; const w = winPct / 100;
    const mistakes = [
        stack - sb, // the fold
        c * w * 2 * stack, // no fold equity counted
        (1 - c) * (stack + bb), // the called branch forgotten
        (1 - c) * (stack + bb + sb) + c * w * 2 * stack, // own blind counted as winnings
        (1 - w) * (stack + bb) + w * c * 2 * stack, // call and win rates swapped
        (1 - c) * (stack + bb) + c * w * (2 * stack - sb), // the pot short by the small blind
    ].map(Math.round).filter((d) => d > 0 && d !== ev);
    return finish(rng, {
        category: 'mtt_situations', subcategory: 'shove_expected_stack', difficulty: 'hard',
        question,
        explanation: `If the big blind folds (${100 - callPct}%) you win the big blind and have ${fmt(stack + bb)}. If called (${callPct}%) the pot is ${fmt(2 * stack)} and you win it ${winPct}% of the time. Expected stack = ${(1 - c).toFixed(2)} x ${fmt(stack + bb)} + ${c.toFixed(2)} x ${w.toFixed(2)} x ${fmt(2 * stack)} = ${correct}, against ${fmt(stack - sb)} for folding.`,
        verify: { kind: 'shove_expected_stack', sb, bb, stack, callPct, winPct },
    }, correct, shuffle(rng, [...new Set(mistakes.map(fmt))]), { slot });
}

export function buildShoveBreakEvenCallRate(rng, slot) {
    const { sb, bb, stack } = shoveSpot(rng);
    const winPct = 5 * (5 + Math.floor(rng() * 5)); // 25..45
    // c* as a percentage = 10,000 (sb + bb) / (100 (stack + bb) - 2 stack winPct)
    const num = 10000 * (sb + bb);
    const den = 100 * (stack + bb) - 2 * stack * winPct;
    if (!(den > 0) || num >= 100 * den) return null; // the shove beats folding at any call rate
    const twice = 2 * num;
    if (twice % den === 0 && (twice / den) % 2 === 1) return null; // exactly half way: no single nearest percent
    const pctExact = num / den;
    const nearest = Math.round(pctExact);
    if (nearest < 3 || nearest > 97) return null;
    const correct = `${nearest}%`;
    const question = `${shoveText({ sb, bb, stack, callPct: null, winPct })} To the nearest whole percent, what is the highest calling frequency for the big blind at which going all in is still at least as good as folding?`;
    if (question.includes(correct)) return null;
    const w = winPct / 100;
    const mistakes = [
        (100 * bb) / (stack + bb - 2 * w * stack), // only the big blind counted as the gain
        (100 * (sb + bb)) / (stack + bb), // the called branch treated as a total loss
        100 - pctExact, // the fold rate given instead of the call rate
        (100 * (sb + bb)) / (stack - 2 * w * stack), // the big blind left out of the fold branch
        winPct, // the win rate
        nearest + 5, nearest - 5,
    ].map(Math.round).filter((d) => d >= 1 && d <= 99 && Math.abs(d - nearest) >= 3);
    return finish(rng, {
        category: 'mtt_situations', subcategory: 'shove_break_even_call_rate', difficulty: 'hard',
        question,
        explanation: `Folding leaves ${fmt(stack - sb)}. Going all in returns ${fmt(stack + bb)} when the big blind folds and wins the ${fmt(2 * stack)} pot ${winPct}% of the time when called. Setting (1 - c) x ${fmt(stack + bb)} + c x ${w.toFixed(2)} x ${fmt(2 * stack)} = ${fmt(stack - sb)} gives c = ${fmt(sb + bb)} / ${fmt(stack + bb - 2 * w * stack)} = ${pctExact.toFixed(2)}%, so about ${correct}.`,
        verify: { kind: 'shove_break_even_call_rate', sb, bb, stack, winPct },
    }, correct, shuffle(rng, [...new Set(mistakes.map((d) => `${d}%`))]), { slot });
}

// ---------------------------------------------------------------- the bank

/**
 * The default call (no options) rebuilds the shipped 2026-11-29 bank byte for byte, which
 * __tests__/trivia-verified-math-questions.test.mjs proves. The kinds added later (the
 * closed-form ICM spots) therefore default to 0.
 *   allowShort        keep whatever a kind could build instead of throwing (a kind with a
 *                     small question space, such as spr, may run out of new spots)
 *   refuseHalfDollar  never ask an ICM equity that is exactly $x.50
 *   includeBetTheory  the fixed 56 bet-size questions (identical in every build)
 */
export function buildVerifiedMathBank({
    seed = 20261129,
    targets,
    allowShort = false,
    refuseHalfDollar = (seed !== 20261129 || targets !== undefined),
    includeBetTheory = true,
} = {}) {
    const t = {
        best_hand: 450, showdown: 300, river_outs: 300, turn_equity: 150, combos: 220,
        pot_after_action: 200, spr: 60, icm: 450, m_ratio: 250, big_blinds: 120, average_stack: 120,
        icm_equal_stacks: 0, icm_winner_take_all: 0, icm_heads_up: 0, icm_flat_tail: 0,
        shove_expected_stack: 0, shove_break_even_call_rate: 0, ...targets,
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
        if (made < n && !allowShort) throw new Error(`could only build ${made} of ${n} ${tag}`);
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
    run(t.icm, (s) => buildIcm(rng, s, { refuseHalfDollar }), 'icm');
    // A target of 0 draws nothing from the RNG, so these leave the default build untouched.
    run(t.icm_equal_stacks, (s) => buildIcmEqualStacks(rng, s), 'icm_equal_stacks');
    run(t.icm_winner_take_all, (s) => buildIcmWinnerTakeAll(rng, s), 'icm_winner_take_all');
    run(t.icm_heads_up, (s) => buildIcmHeadsUp(rng, s), 'icm_heads_up');
    run(t.icm_flat_tail, (s) => buildIcmFlatTail(rng, s), 'icm_flat_tail');
    run(t.m_ratio, (s) => buildMRatio(rng, s), 'm_ratio');
    run(t.big_blinds, (s) => buildBigBlinds(rng, s), 'big_blinds');
    run(t.average_stack, (s) => buildAverageStack(rng, s), 'average_stack');
    run(t.shove_expected_stack, (s) => buildShoveExpectedStack(rng, s), 'shove_expected_stack');
    run(t.shove_break_even_call_rate, (s) => buildShoveBreakEvenCallRate(rng, s), 'shove_break_even_call_rate');
    if (includeBetTheory) for (const q of buildBetTheory(rng)) add(q);
    return bank;
}

// ---------------------------------------------------------------- the daily refill plan
// pages/api/cron/generate-trivia.js (Phase V) keeps the eligible pool stocked from these kinds.
// Everything here is pure: the cron measures the pool, this plans and builds, the independent
// solver (verifiedMathSolver.mjs) re-verifies, and the cron inserts and records the review.

/**
 * The (category, difficulty) cells each buildable kind fills, with the share of its output that
 * lands in each, measured on the 2026-11-29 bank and rounded down so the refill over-builds a
 * little rather than falls short. The fixed bet-size questions are not listed: they are the
 * same 56 questions in every build, all already in the pool.
 */
export const VERIFIED_MATH_KIND_CELLS = Object.freeze({
    best_hand: { category: 'rule_knowledge', shares: { easy: 0.15, medium: 0.7, hard: 0.13 } },
    showdown: { category: 'rule_knowledge', shares: { medium: 0.44, hard: 0.52 } },
    river_outs: { category: 'cash_game_situations', shares: { medium: 0.78, hard: 0.19 } },
    turn_equity: { category: 'cash_game_situations', shares: { hard: 1 } },
    pot_after_action: { category: 'cash_game_situations', shares: { easy: 1 } },
    spr: { category: 'cash_game_situations', shares: { easy: 1 } },
    combos: { category: 'gto_theory', shares: { medium: 0.32, hard: 0.64 } },
    icm: { category: 'icm_chip_ev', shares: { hard: 1 } },
    icm_equal_stacks: { category: 'icm_chip_ev', shares: { easy: 1 } },
    icm_winner_take_all: { category: 'icm_chip_ev', shares: { easy: 1 } },
    icm_heads_up: { category: 'icm_chip_ev', shares: { medium: 1 } },
    icm_flat_tail: { category: 'icm_chip_ev', shares: { medium: 1 } },
    m_ratio: { category: 'mtt_situations', shares: { medium: 1 } },
    big_blinds: { category: 'mtt_situations', shares: { easy: 1 } },
    average_stack: { category: 'mtt_situations', shares: { medium: 1 } },
    shove_expected_stack: { category: 'mtt_situations', shares: { hard: 1 } },
    shove_break_even_call_rate: { category: 'mtt_situations', shares: { hard: 1 } },
});

export const REFILL_DIFFICULTIES = Object.freeze(['easy', 'medium', 'hard']);

/** Every (category, difficulty) cell at least one kind can fill. */
export function refillableCells() {
    const out = [];
    for (const { category, shares } of Object.values(VERIFIED_MATH_KIND_CELLS)) {
        for (const difficulty of Object.keys(shares)) {
            if (!out.some((c) => c.category === category && c.difficulty === difficulty)) out.push({ category, difficulty });
        }
    }
    return out;
}

/** FNV-1a, 32 bit: a stable seed per (day, kind), so every day deals new hands and stacks. */
export function verifiedMathDailySeed(day, kind) {
    let h = 0x811c9dc5;
    const s = `verified-math-daily|${day}|${kind}`;
    for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h >>> 0;
}

/**
 * The difficulty mix a category is played at: the mean difficulty_mix of the roster profiles
 * that draw from it (trivia_roster_profiles), or `fallback` when none does.
 */
export function difficultyMixFor(category, profiles, fallback = { easy: 0.2, medium: 0.5, hard: 0.3 }) {
    const using = (profiles || []).filter((p) => Array.isArray(p.categories) && p.categories.includes(category)
        && p.difficulty_mix && typeof p.difficulty_mix === 'object');
    if (!using.length) return { ...fallback };
    const mix = {};
    for (const d of REFILL_DIFFICULTIES) {
        mix[d] = using.reduce((s, p) => s + (Number(p.difficulty_mix[d]) || 0), 0) / using.length;
    }
    return mix;
}

/**
 * Stocking target per refillable cell: the category's daily demand x its difficulty share x
 * the no-repeat window x headroom, and never less than one full game of the largest profile
 * that draws from the category at that difficulty.
 */
export function refillTargets({ demandPerDay, profiles, windowDays, headroom }) {
    return refillableCells().map(({ category, difficulty }) => {
        const mix = difficultyMixFor(category, profiles);
        const perDay = Number(demandPerDay[category]) || 0;
        // The epsilon keeps 25 x 0.2 x 60 x 1.25 at 375 (floating point makes it 375.00000000000006).
        const window = Math.ceil(perDay * (mix[difficulty] || 0) * windowDays * headroom - 1e-9);
        const oneGame = Math.max(0, ...(profiles || [])
            .filter((p) => Array.isArray(p.categories) && p.categories.includes(category))
            .map((p) => Math.ceil((Number(p.question_count) || 0) * (Number(p.difficulty_mix?.[difficulty]) || 0))));
        return { category, difficulty, target: Math.max(window, oneGame) };
    });
}

/**
 * How many questions to add to each cell this run. Water-filling on the fill ratio: one
 * question at a time goes to the cell that is emptiest relative to its target, so the driest
 * cells (ICM easy and medium today) are filled first, no cell takes more than `maxPerCell`, and
 * the run never adds more than `maxTotal`.
 * @param {{ cells: Array<{category:string,difficulty:string,target:number,usable:number}>, maxTotal:number, maxPerCell:number }} p
 */
export function planVerifiedMathRefill({ cells, maxTotal = 300, maxPerCell = 150 }) {
    const plan = cells.map((c) => ({
        category: c.category, difficulty: c.difficulty, target: c.target, usable: c.usable,
        deficit: Math.max(0, (c.target || 0) - (c.usable || 0)), add: 0,
    }));
    let left = Math.max(0, maxTotal);
    while (left > 0) {
        let best = null;
        for (const c of plan) {
            if (c.add >= Math.min(c.deficit, maxPerCell) || !(c.target > 0)) continue;
            const ratio = (c.usable + c.add) / c.target;
            if (!best || ratio < best.ratio - 1e-12 || (Math.abs(ratio - best.ratio) <= 1e-12 && c.deficit - c.add > best.c.deficit - best.c.add)) {
                best = { c, ratio };
            }
        }
        if (!best) break;
        best.c.add += 1; left -= 1;
    }
    // Build targets per kind. A cell served by several kinds is split between them evenly; a
    // kind that lands in several cells is built once, large enough for its hungriest cell.
    const kinds = {};
    for (const c of plan) {
        if (!c.add) continue;
        const serving = Object.entries(VERIFIED_MATH_KIND_CELLS)
            .filter(([, k]) => k.category === c.category && k.shares[c.difficulty]);
        const each = Math.ceil(c.add / serving.length);
        for (const [kind, k] of serving) {
            const need = Math.ceil(each / k.shares[c.difficulty]);
            kinds[kind] = Math.max(kinds[kind] || 0, need);
        }
    }
    for (const kind of Object.keys(kinds)) {
        // Room for spots the pool already holds and for anything the solver or screen refuses.
        kinds[kind] = Math.min(1200, Math.ceil(kinds[kind] * 1.3) + 5);
    }
    return { cells: plan, kinds, total: plan.reduce((s, c) => s + c.add, 0) };
}

/**
 * Pick each cell's allowance from verified questions, alternating between the kinds that
 * built them so a cell gets a mix of spots rather than a run of one template.
 */
export function selectForCells(questions, cells) {
    const chosen = [];
    for (const c of cells) {
        if (!c.add) continue;
        const byKind = new Map();
        for (const q of questions) {
            if (q.category !== c.category || q.difficulty !== c.difficulty) continue;
            const k = q.verify.kind;
            if (!byKind.has(k)) byKind.set(k, []);
            byKind.get(k).push(q);
        }
        const queues = [...byKind.values()];
        let taken = 0;
        while (taken < c.add && queues.some((qq) => qq.length)) {
            for (const qq of queues) {
                if (taken >= c.add) break;
                const q = qq.shift();
                if (q) { chosen.push(q); taken += 1; }
            }
        }
    }
    return chosen;
}
