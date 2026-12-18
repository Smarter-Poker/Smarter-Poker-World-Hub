/**
 * Exact secondary facts quoted in matchup prose (flop hit rates, equity on a
 * named flop, equity given a flop event, equity of another suit layout).
 *
 * The matchup registries (src/content/tools/handMatchups.js and
 * src/content/learn/matchups.js) declare each fact as data under the entry's
 * `facts` key. scripts/tools/generate-hand-matchup-equities.mjs computes every
 * declared fact with this module and writes the counts to
 * src/content/tools/handMatchupCounts.generated.mjs (HAND_MATCHUP_FACTS). The
 * prose then prints the fact through a {f.name} token, so no fact is typed.
 *
 * Nothing here is sampled: every flop, turn and river is dealt once.
 *
 * Fact kinds
 *   freq      share of boards on a street ('flop' = 3 cards, 'turn' = 4,
 *             'river' = 5) that satisfy `event`. Result { num, den }.
 *   board     equity with the named flop (or turn) already dealt, for the
 *             entry's hands or the exact cards in `a` / `b`.
 *             Result { boards, winA, winB, tie }.
 *   eqGiven   equity over every flop that satisfies `event` (each such flop
 *             with every turn and river). Result { boards, winA, winB, tie }.
 *   cards     equity of other hole cards (`a`, `b`; b '' = a random hand),
 *             e.g. a different suit layout, optionally in another `game`.
 *             Result { boards, winA, winB, tie }.
 *
 * Hand classes (learn and class entries) are summed over every
 * non-overlapping suit pairing of the two classes that is also compatible
 * with a named board, exactly like the headline numbers.
 *
 * Events (evaluated on the board cards of one deal)
 *   { ranks: 'AK', min: 1, max }   number of board cards of those ranks
 *   { suitOf: 'A', min, max }      number of board cards in the suit of hand
 *                                  A's (or B's) first card ('A2', 'B2': second)
 *   { made: 'A', atLeast: 'twoPair', atMost }   category of hand A's (or B's)
 *                                  best hand with this board
 *   { all: [...] } { any: [...] } { not: event }
 */
import {
  RANK_CHARS,
  SUIT_CHARS,
  parseCardList,
  rankCards,
  rankOmaha,
  categoryOf,
  enumerateHeadsUp,
  enumerateVsRandomHoldem,
} from './exactShowdown.mjs';

const CATEGORY_NAMES = {
  highCard: 0, pair: 1, twoPair: 2, trips: 3, straight: 4, flush: 5, fullHouse: 6, quads: 7, straightFlush: 8,
};
const STREET_CARDS = { flop: 3, turn: 4, river: 5 };

/** Every two-card holding of a class code ('AA', 'AKs', 'AKo', '72o'). */
export function classCombos(code) {
  const m = /^([2-9TJQKA])([2-9TJQKA])([so]?)$/.exec(String(code).trim().replace(/10/g, 'T'));
  if (!m) throw new Error(`Unreadable hand class: ${code}`);
  const r1 = RANK_CHARS.indexOf(m[1]);
  const r2 = RANK_CHARS.indexOf(m[2]);
  const out = [];
  for (let s1 = 0; s1 < 4; s1++) {
    for (let s2 = 0; s2 < 4; s2++) {
      if (r1 === r2) { if (s1 < s2) out.push([r1 * 4 + s1, r2 * 4 + s2]); continue; }
      if (m[3] === 's' && s1 !== s2) continue;
      if (m[3] === 'o' && s1 === s2) continue;
      out.push([r1 * 4 + s1, r2 * 4 + s2]);
    }
  }
  return out;
}

function cardsOf(text) {
  const parsed = parseCardList(text || '');
  if (parsed.invalid.length || parsed.duplicates.length) throw new Error(`Unreadable cards: ${text}`);
  return parsed.cards;
}

const isClassCode = (text) => /^[2-9TJQKA]{2}[so]?$/.test(String(text || '').trim());

/** The (handA, handB) pairs a fact is summed over. B may be [] (random hand). */
function pairingsFor(subject, board) {
  const used = new Set(board);
  const free = (h) => h.every((c) => !used.has(c));
  const A = isClassCode(subject.a) ? classCombos(subject.a) : [cardsOf(subject.a)];
  const B = !subject.b ? [[]] : isClassCode(subject.b) ? classCombos(subject.b) : [cardsOf(subject.b)];
  const out = [];
  for (const a of A) {
    if (!free(a)) continue;
    for (const b of B) {
      if (!free(b)) continue;
      if (b.some((c) => a.includes(c))) continue;
      out.push([a, b]);
    }
  }
  return out;
}

function deckWithout(used, shortDeck) {
  const taken = new Uint8Array(52);
  for (const id of used) taken[id] = 1;
  const out = [];
  for (let id = shortDeck ? 16 : 0; id < 52; id++) if (!taken[id]) out.push(id);
  return out;
}

function forEachSubset(deck, k, visit) {
  const pick = [];
  const walk = (start) => {
    if (pick.length === k) { visit(pick); return; }
    for (let i = start; i <= deck.length - (k - pick.length); i++) {
      pick.push(deck[i]);
      walk(i + 1);
      pick.pop();
    }
  };
  walk(0);
}

function bestScore(hole, board, game) {
  if (game === 'omaha') return rankOmaha(hole, board);
  return rankCards([...hole, ...board], game === 'short_deck');
}

/** Compile an event into a predicate on (board, handA, handB). */
export function compileEvent(event, game) {
  if (!event || typeof event !== 'object') throw new Error('Fact event missing');
  if (event.all) {
    const parts = event.all.map((e) => compileEvent(e, game));
    return (board, a, b) => parts.every((p) => p(board, a, b));
  }
  if (event.any) {
    const parts = event.any.map((e) => compileEvent(e, game));
    return (board, a, b) => parts.some((p) => p(board, a, b));
  }
  if (event.not) {
    const inner = compileEvent(event.not, game);
    return (board, a, b) => !inner(board, a, b);
  }
  const max = event.max ?? 99;
  // 'at least one' unless a maximum below one says 'none'.
  const min = event.min ?? Math.min(1, max);
  if (typeof event.ranks === 'string') {
    const want = new Set([...event.ranks].map((r) => RANK_CHARS.indexOf(r)));
    if (want.has(-1)) throw new Error(`Unknown rank in ${event.ranks}`);
    return (board) => {
      let n = 0;
      for (const c of board) if (want.has(c >> 2)) n++;
      return n >= min && n <= max;
    };
  }
  if (/^[AB]2?$/.test(event.suitOf || '')) {
    const index = event.suitOf.length === 2 ? 1 : 0;
    return (board, a, b) => {
      const hand = event.suitOf[0] === 'A' ? a : b;
      const s = hand[index] & 3;
      let n = 0;
      for (const c of board) if ((c & 3) === s) n++;
      return n >= min && n <= max;
    };
  }
  if (event.made === 'A' || event.made === 'B') {
    const lo = CATEGORY_NAMES[event.atLeast ?? 'highCard'];
    const hi = CATEGORY_NAMES[event.atMost ?? 'straightFlush'];
    if (lo === undefined || hi === undefined) throw new Error('Unknown hand category');
    const shortDeck = game === 'short_deck';
    return (board, a, b) => {
      const hand = event.made === 'A' ? a : b;
      const cat = categoryOf(bestScore(hand, board, game), shortDeck);
      return cat >= lo && cat <= hi;
    };
  }
  throw new Error(`Unknown fact event ${JSON.stringify(event)}`);
}

function addEquity(total, r) {
  total.boards += r.boards; total.winA += r.winA; total.winB += r.winB; total.tie += r.tie;
}

function headsUp(a, b, board, game) {
  if (!b.length) {
    if (game !== 'holdem') throw new Error('Equity against a random hand is Hold\'em only here');
    return enumerateVsRandomHoldem(a, { board });
  }
  return enumerateHeadsUp(a, b, { board, game });
}

/**
 * Compute one fact. `subject` is { game, a, b } where a/b are the entry's
 * cards ('As,Ah') or hand classes ('AKs'); b is '' against a random hand.
 * `game` is 'holdem' | 'omaha' | 'short_deck'.
 */
export function computeFact(spec, subject) {
  const game = subject.game;
  const shortDeck = game === 'short_deck';
  if (spec.kind === 'freq') {
    const k = STREET_CARDS[spec.street];
    if (!k) throw new Error(`Unknown street ${spec.street}`);
    const pred = compileEvent(spec.event, game);
    let num = 0;
    let den = 0;
    for (const [a, b] of pairingsFor(subject, [])) {
      const deck = deckWithout([...a, ...b], shortDeck);
      forEachSubset(deck, k, (board) => { den++; if (pred(board, a, b)) num++; });
    }
    return { num, den };
  }
  if (spec.kind === 'board') {
    const board = cardsOf(spec.board);
    const total = { boards: 0, winA: 0, winB: 0, tie: 0 };
    // Optional `a` / `b` name the exact hole cards (a flop that needs a
    // particular suit relation); otherwise the entry's own hands are used.
    const who = { game, a: spec.a ?? subject.a, b: spec.b ?? subject.b };
    for (const [a, b] of pairingsFor(who, board)) addEquity(total, headsUp(a, b, board, game));
    return total;
  }
  if (spec.kind === 'eqGiven') {
    const pred = compileEvent(spec.event, game);
    const total = { boards: 0, winA: 0, winB: 0, tie: 0 };
    for (const [a, b] of pairingsFor(subject, [])) {
      const deck = deckWithout([...a, ...b], shortDeck);
      forEachSubset(deck, 3, (flop) => {
        if (!pred(flop, a, b)) return;
        addEquity(total, headsUp(a, b, flop.slice(), game));
      });
    }
    return total;
  }
  if (spec.kind === 'cards') {
    // `game` lets an Omaha entry quote a Hold'em comparison ('holdem').
    const g = spec.game || game;
    const total = { boards: 0, winA: 0, winB: 0, tie: 0 };
    for (const [a, b] of pairingsFor({ game: g, a: spec.a, b: spec.b ?? subject.b }, [])) {
      addEquity(total, headsUp(a, b, [], g));
    }
    return total;
  }
  throw new Error(`Unknown fact kind ${spec.kind}`);
}

/** The game name exactShowdown uses for a registry game code. */
export function showdownGame(registryGame) {
  if (registryGame === 'plo4' || registryGame === 'plo5') return 'omaha';
  if (registryGame === 'short_deck') return 'short_deck';
  return 'holdem';
}

export { SUIT_CHARS };
