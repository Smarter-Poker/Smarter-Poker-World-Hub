/**
 * Published hand-vs-hand equities: the one place they are read or computed.
 *
 * Two sources, both exact:
 *   1. src/content/tools/handMatchupCounts.generated.mjs holds showdown COUNTS
 *      written by scripts/tools/generate-hand-matchup-equities.mjs (every
 *      board dealt once; class matchups summed over every non-overlapping
 *      suit pairing). Percentages are derived from the counts here, so no
 *      surface carries its own typed-in figure.
 *   2. exactMatchup() enumerates a spot on demand for explicit cards or for
 *      hand classes ("AKs", "QQ").
 *
 * The interactive calculator at /tools/poker-odds-calculator keeps using
 * src/lib/poker/pokerOddsEngine.js, which enumerates when at most two board
 * cards are missing and otherwise samples (and labels the result as an
 * estimate). The law test checks the two evaluators agree.
 *
 * Left out: ranges (every figure is hand against hand or hand against one
 * uniformly random hand), betting, and fold equity.
 */
import { HAND_MATCHUP_COUNTS } from '../../../content/tools/handMatchupCounts.generated.mjs';
import { parseCardList, enumerateHeadsUp, enumerateEquity, RANK_CHARS } from './exactShowdown.mjs';
import { hitProbability } from './outs-calculator.mjs';

/** Percentages (unrounded) from stored counts. */
export function percentagesFromCounts(c) {
  if (!c || !c.boards) return null;
  const win = (c.winA / c.boards) * 100;
  const lose = (c.winB / c.boards) * 100;
  const tie = (c.tie / c.boards) * 100;
  return {
    winA: win,
    winB: lose,
    tie,
    equityA: win + tie / 2,
    equityB: lose + tie / 2,
    boards: c.boards,
    method: c.method,
    pairings: c.pairings ?? 1,
  };
}

/**
 * Hand-class matchup ("aa-vs-kk", "qq-vs-aks"), suit-averaged, either
 * orientation. Returns null when the class pair has not been generated.
 */
export function classMatchup(slug) {
  const clean = String(slug || '').trim().toLowerCase();
  const direct = HAND_MATCHUP_COUNTS[`learn:${clean}`] || HAND_MATCHUP_COUNTS[`class:${clean}`];
  if (direct) return percentagesFromCounts(direct);
  const parts = clean.split('-vs-');
  if (parts.length !== 2) return null;
  const rev = `${parts[1]}-vs-${parts[0]}`;
  const c = HAND_MATCHUP_COUNTS[`learn:${rev}`] || HAND_MATCHUP_COUNTS[`class:${rev}`];
  if (!c) return null;
  return percentagesFromCounts({ ...c, winA: c.winB, winB: c.winA });
}

/** "81.9% vs 18.1%" for a class matchup (equity, ties split). */
export function classEquityLine(slug) {
  const m = classMatchup(slug);
  if (!m) return null;
  return `${m.equityA.toFixed(1)}% vs ${m.equityB.toFixed(1)}%`;
}

/** "53.7% Win vs 45.8% Win (0.4% Tie)" for a class matchup. */
export function classWinLine(slug) {
  const m = classMatchup(slug);
  if (!m) return null;
  return `${m.winA.toFixed(1)}% Win vs ${m.winB.toFixed(1)}% Win (${m.tie.toFixed(1)}% Tie)`;
}

/** Override typed win / loss / tie fields with the generated exact counts. */
export function withExactMatchupCounts(rows) {
  return rows.map((row) => {
    const m = classMatchup(`${row.handA}-vs-${row.handB}`);
    if (!m) return row;
    const r2 = (x) => Math.round(x * 100) / 100;
    return {
      ...row,
      winA: r2(m.winA),
      winB: r2(m.winB),
      tie: r2(m.tie),
      handAEquity: r2(m.equityA),
      handBEquity: r2(m.equityB),
    };
  });
}

/** Every two-card holding of a class code ('AA', 'AKs', 'AKo'). */
export function classCombos(code) {
  const m = /^([2-9TJQKA])([2-9TJQKA])([so]?)$/i.exec(String(code || '').trim().replace(/10/g, 'T'));
  if (!m) return null;
  const r1 = RANK_CHARS.indexOf(m[1].toUpperCase());
  const r2 = RANK_CHARS.indexOf(m[2].toUpperCase());
  const kind = m[3].toLowerCase();
  if (r1 === r2 && kind) return null;
  if (r1 !== r2 && !kind) return null;
  const out = [];
  for (let s1 = 0; s1 < 4; s1++) {
    for (let s2 = 0; s2 < 4; s2++) {
      if (r1 === r2) { if (s1 < s2) out.push([r1 * 4 + s1, r2 * 4 + s2]); continue; }
      if (kind === 's' && s1 !== s2) continue;
      if (kind === 'o' && s1 === s2) continue;
      out.push([r1 * 4 + s1, r2 * 4 + s2]);
    }
  }
  return out;
}

const exactCache = new Map();

/**
 * Exact Hold'em equity for two hands given as text. Explicit cards
 * ("AsAh", "Kd,Kc") are enumerated as given; class codes ("AKs", "QQ") are
 * averaged over every non-overlapping suit pairing. A class has one suit
 * orbit, so fixing the first hand's suits and walking the second hand's
 * gives the same mean as walking both.
 * Returns null when the text is not two readable Hold'em hands.
 */
export function exactMatchup(hand1, hand2, boardText = '') {
  const key = `${hand1}|${hand2}|${boardText}`;
  if (exactCache.has(key)) return exactCache.get(key);
  let result = null;
  const board = parseCardList(boardText);
  const a = parseCardList(hand1);
  const b = parseCardList(hand2);
  const explicit = a.cards.length === 2 && b.cards.length === 2 && !a.invalid.length && !b.invalid.length;
  if (!board.invalid.length && board.cards.length <= 5) {
    if (explicit) {
      const all = [...a.cards, ...b.cards, ...board.cards];
      if (new Set(all).size === all.length) {
        result = percentagesFromCounts({ ...enumerateHeadsUp(a.cards, b.cards, { board: board.cards }), method: 'exact' });
        result.kind = 'cards';
      }
    } else {
      const A = classCombos(hand1);
      const B = classCombos(hand2);
      if (A && B) {
        const total = { boards: 0, winA: 0, winB: 0, tie: 0 };
        let pairings = 0;
        const first = A.find((x) => !x.some((c) => board.cards.includes(c)));
        if (first) {
          for (const y of B) {
            if (y.some((c) => first.includes(c) || board.cards.includes(c))) continue;
            const r = enumerateHeadsUp(first, y, { board: board.cards });
            total.boards += r.boards; total.winA += r.winA; total.winB += r.winB; total.tie += r.tie;
            pairings++;
          }
        }
        // With board cards the suit orbit argument no longer holds; only answer preflop.
        if (pairings && board.cards.length === 0) {
          result = percentagesFromCounts({ ...total, method: 'exact', pairings });
          result.kind = 'class';
        }
      }
    }
  }
  if (exactCache.size > 200) exactCache.clear();
  exactCache.set(key, result);
  return result;
}

/** Draw lines for the stream command, from the hypergeometric formula. */
export function drawLine(outs) {
  const both = (hitProbability(outs, 47, 2) * 100).toFixed(1);
  const turn = (hitProbability(outs, 47, 1) * 100).toFixed(1);
  return `${both}% Flop To River (${turn}% Turn Only)`;
}

export const POKER_ODDS_METHOD_LINE =
  'Method: Exact Enumeration Of Every Remaining Board For The Listed Cards; Hand Classes Are Averaged Over Every Suit Pairing. Not Modelled: Ranges, Betting, Fold Equity.';

/**
 * Most hand evaluations one exact multiway request may spend (boards x hands,
 * with each Omaha hand counting 60 times for its 60 two-plus-three choices).
 * Every Hold'em spot fits: heads-up preflop is 1,712,304 boards x 2 hands.
 * Omaha fits once the flop is out. Above it the caller samples and must say so.
 */
export const EXACT_ODDS_MAX_EVALUATIONS = 20_000_000;

function choose(n, k) {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return Math.round(r);
}

/**
 * Exact equity for explicit hands on an optional board, by dealing every
 * remaining board once. `game` is 'nlhe' (or 'holdem') or 'plo4'/'plo5'/'plo6'.
 * Returns null when the spot is too large to enumerate within
 * EXACT_ODDS_MAX_EVALUATIONS, or when the cards are unreadable or repeated;
 * the caller then samples and labels the result as a sample.
 */
export function exactSpotEquity({ game = 'nlhe', hands = [], board = [] } = {}) {
  const omaha = /^plo/i.test(String(game));
  // Cards may be text ('Ah', '10h') or the engine's card objects ({ rank: '10', suit: 'hearts' }).
  const cardText = (c) => (c && typeof c === 'object' ? `${c.rank === '10' ? 'T' : c.rank}${String(c.suit || '').charAt(0)}` : String(c));
  const toCards = (group) => parseCardList(Array.isArray(group) ? group.map(cardText).join(' ') : String(group || ''));
  const parsedHands = hands.map(toCards);
  const parsedBoard = toCards(board);
  if (parsedHands.length < 2 || parsedHands.some((h) => h.invalid.length || h.cards.length < 2)) return null;
  if (parsedBoard.invalid.length || parsedBoard.cards.length > 5) return null;
  const all = [...parsedHands.flatMap((h) => h.cards), ...parsedBoard.cards];
  if (new Set(all).size !== all.length) return null;
  const need = 5 - parsedBoard.cards.length;
  const boards = choose(52 - all.length, need);
  const perHand = omaha ? 60 : 1;
  if (boards * parsedHands.length * perHand > EXACT_ODDS_MAX_EVALUATIONS) return null;
  const r = enumerateEquity({
    hands: parsedHands.map((h) => h.cards),
    board: parsedBoard.cards,
    game: omaha ? 'omaha' : 'holdem',
  });
  return {
    method: 'exact',
    boards: r.boards,
    seats: r.equity.map((eq, i) => ({ equity: eq * 100, wins: r.wins[i], ties: r.ties[i] })),
  };
}
