/**
 * Flop board texture: the one place a flop is classified and the one place
 * the c-bet guideline for it is written down.
 *
 * TWO KINDS OF OUTPUT, kept apart on every surface:
 *
 * 1. FACTS ABOUT THE THREE CARDS (exact, computed here):
 *    suit texture, pairing, high card, whether a straight is already
 *    possible, and DRAW DENSITY: of the 1,176 two-card holdings that can be
 *    dealt from the 49 unseen cards, the exact share that flops
 *      - a made straight or flush,
 *      - a flush draw (four to a flush),
 *      - a strong straight draw (two or more ranks complete a straight:
 *        open-ended or double gutshot).
 *    "Connectedness" is the share of holdings with a made straight or a
 *    strong straight draw. It replaces a hand-tuned 0 to 100 score.
 *
 * 2. A C-BET GUIDELINE (NOT computed, NOT solver output):
 *    There is no closed form for an optimal continuation-bet strategy, and
 *    this repository holds no solver output per board. The check / small /
 *    big percentages below are a hand-written rule of thumb keyed on the
 *    board class, reflecting commonly taught single-raised-pot tendencies.
 *    Every surface must label them "Approximate Guideline" and must not use
 *    the words solver, GTO or exact for them. They are round numbers on
 *    purpose and always sum to 100.
 *
 * Left out: the actual preflop ranges, stack depth, bet-size trees, and
 * everything after the flop.
 */
import { parseCardList, rankCards, cardLabel, RANK_CHARS, SUIT_CHARS } from './exactShowdown.mjs';

export const BOARD_TEXTURE_SCENARIOS = Object.freeze([
  Object.freeze({ id: 'BTN_VS_BB_SRP', label: 'BTN Vs BB Single Raised Pot', pfrLabel: 'Button (IP)', callerLabel: 'Big Blind (OOP)' }),
  Object.freeze({ id: 'CO_VS_BTN_3BP', label: 'CO Vs BTN 3-Bet Pot', pfrLabel: 'Button 3-Bettor (IP)', callerLabel: 'Cutoff Caller (OOP)' }),
  Object.freeze({ id: 'UTG_VS_BB_SRP', label: 'UTG Vs BB Single Raised Pot', pfrLabel: 'Under The Gun (IP)', callerLabel: 'Big Blind (OOP)' }),
  Object.freeze({ id: 'SB_VS_BB_BVB', label: 'SB Vs BB Blind Vs Blind', pfrLabel: 'Small Blind (OOP)', callerLabel: 'Big Blind (IP)' }),
]);

export const BOARD_TEXTURE_GUIDELINE_LABEL = 'Approximate Guideline (Rule Of Thumb, Not Solver Output)';
export const BOARD_TEXTURE_GUIDELINE_BASIS =
  'Basis: A Hand-Written Rule Of Thumb Keyed On Board Class (Suit Texture, Pairing, High Card, Draw Density) Reflecting Commonly Taught Single-Raised-Pot Tendencies. It Is Not Computed From Ranges And Is Not Solver Output.';
export const BOARD_TEXTURE_METHOD_LINE =
  'Method: Texture Facts And Draw Density Are Exact Counts Over All 1,176 Unseen Two-Card Holdings. The C-Bet Mix Is An Approximate Guideline By Board Class. Not Modelled: Actual Ranges, Stack Depth, Turn And River.';

/** Class boundaries are a naming convention, stated here and on the page. */
export const DRAW_DENSITY_DYNAMIC = 15; // percent of holdings with a made straight/flush or a strong draw
export const DRAW_DENSITY_SEMI = 4;

/**
 * The guideline table. One row per board class and scenario group. Round
 * numbers, each row sums to 100. This is the ONLY copy.
 */
const GUIDELINE = Object.freeze({
  monotone: { strategy: 'Small Bet Or Check', default: [48, 52, 0] },
  paired: { strategy: 'Small Bet With Most Of The Range', default: [12, 84, 4], SB_VS_BB_BVB: [28, 64, 8] },
  low_connected: { strategy: 'Check Often', default: [68, 22, 10], CO_VS_BTN_3BP: [45, 20, 35] },
  high_dry: { strategy: 'Small Bet With Most Of The Range', default: [10, 80, 10], SB_VS_BB_BVB: [20, 65, 15] },
  dynamic: { strategy: 'Check Or Bet Big', default: [42, 16, 42] },
  middling: { strategy: 'Mixed: Check, Small Bet And Big Bet', default: [34, 26, 40] },
});

const CLASS_NOTES = Object.freeze({
  monotone: {
    name: 'Monotone',
    range: 'Raiser Holds More High Cards Of The Suit; Neither Side Has Many Flushes',
    nut: 'Flushes Exist On Both Sides; The Raiser Usually Holds More Ace-High And King-High Cards Of The Suit',
  },
  paired: {
    name: 'Paired',
    range: 'Raiser Usually Ahead Through Overpairs And High Cards',
    nut: 'Trips Are Rare For Both Players; Overpairs Favor The Raiser',
  },
  low_connected: {
    name: 'Low Connected',
    range: 'Close To Even; The Caller Connects Well With Low Cards',
    nut: 'Caller Usually Holds More Sets, Two Pair And Straights',
  },
  high_dry: {
    name: 'High Card Dry',
    range: 'Raiser Clearly Ahead Through Big Pairs And Big Aces',
    nut: 'Raiser Holds Most Of The Top Sets And Top Pair Top Kicker',
  },
  dynamic: {
    name: 'Dynamic (Draw Heavy)',
    range: 'Raiser Slightly Ahead At Most',
    nut: 'Strong Hands And Strong Draws Are Shared By Both Ranges',
  },
  middling: {
    name: 'Middling',
    range: 'Raiser Modestly Ahead Through Overpairs And Overcards',
    nut: 'Raiser Holds More Overpairs; The Caller Holds More Two Pair',
  },
});

const maskOf = (ids) => ids.reduce((m, id) => m | (1 << (id >> 2)), 0);
function hasStraight(mask) {
  for (let h = 12; h >= 4; h--) if (((mask >> (h - 4)) & 31) === 31) return true;
  return (mask & 0x100f) === 0x100f;
}
/** How many of the 13 ranks would complete a straight if added. */
function straightOutRanks(mask) {
  let n = 0;
  for (let r = 0; r < 13; r++) if (!(mask & (1 << r)) && hasStraight(mask | (1 << r))) n++;
  return n;
}

/** Parse a flop from "AsKh7d", "As Kh 7d" or an array of three cards. */
export function parseFlop(input) {
  if (Array.isArray(input) && input.every((c) => c && typeof c === 'object' && 'rank' in c)) {
    return parseCardList(input.map((c) => `${c.rank}${c.suit}`).join(' '));
  }
  return parseCardList(input);
}

/**
 * Analyze a flop.
 * @param {string|Array} flop Three cards.
 * @param {string} [scenario] One of BOARD_TEXTURE_SCENARIOS ids.
 */
export function analyzeFlop(flop, scenario = 'BTN_VS_BB_SRP') {
  const parsed = parseFlop(flop);
  if (parsed.invalid.length) return { valid: false, error: `Unreadable Card: ${parsed.invalid[0]}` };
  if (parsed.cards.length !== 3) return { valid: false, error: 'A Flop Is Exactly Three Cards (For Example As Kh 7d)' };
  if (parsed.duplicates.length) {
    return { valid: false, error: `Each Card Can Appear Only Once: ${parsed.duplicates.map(cardLabel).join(' ')} Is Used More Than Once` };
  }
  const cards = parsed.cards;
  const scen = BOARD_TEXTURE_SCENARIOS.find((s) => s.id === scenario) || BOARD_TEXTURE_SCENARIOS[0];
  const ranks = cards.map((c) => c >> 2).sort((a, b) => b - a);
  const suits = cards.map((c) => c & 3);
  const uniqueSuits = new Set(suits).size;
  const uniqueRanks = new Set(ranks).size;
  const boardMask = maskOf(cards);
  const highCard = ranks[0];

  // Smallest window holding all three ranks, with the ace allowed to play low.
  const lowRanks = ranks.map((r) => (r === 12 ? -1 : r)).sort((a, b) => b - a);
  const span = Math.min(ranks[0] - ranks[2], lowRanks[0] - lowRanks[2]);
  const straightPossible = uniqueRanks === 3 && span <= 4;

  // Exact draw density over every two-card holding from the 49 unseen cards.
  const deck = [];
  for (let id = 0; id < 52; id++) if (!cards.includes(id)) deck.push(id);
  let total = 0;
  let madeStraight = 0;
  let madeFlush = 0;
  let flushDraw = 0;
  let strongStraightDraw = 0;
  let gutshot = 0;
  let anyStrong = 0;
  let connected = 0;
  const suitCount = [0, 0, 0, 0];
  for (const s of suits) suitCount[s]++;
  for (let i = 0; i < deck.length - 1; i++) {
    for (let j = i + 1; j < deck.length; j++) {
      total++;
      const a = deck[i];
      const b = deck[j];
      const five = [cards[0], cards[1], cards[2], a, b];
      const cat = rankCards(five) >> 26;
      const sc = suitCount.slice();
      sc[a & 3]++;
      sc[b & 3]++;
      const maxSuit = Math.max(...sc);
      const isFlush = maxSuit === 5;
      const isStraight = cat === 4 || cat === 8;
      const mask = boardMask | (1 << (a >> 2)) | (1 << (b >> 2));
      const outs = isStraight ? 0 : straightOutRanks(mask);
      const fd = !isFlush && maxSuit === 4;
      const sd = !isStraight && outs >= 2;
      if (isStraight) madeStraight++;
      if (isFlush) madeFlush++;
      if (fd) flushDraw++;
      if (sd) strongStraightDraw++;
      if (!isStraight && outs === 1) gutshot++;
      if (isStraight || sd) connected++;
      if (isStraight || isFlush || fd || sd) anyStrong++;
    }
  }
  const pct = (x) => Math.round((x / total) * 1000) / 10;
  const connectedness = pct(connected);
  const drawDensity = pct(anyStrong);

  const suitTexture =
    uniqueSuits === 1 ? 'Monotone (3 Of One Suit)' : uniqueSuits === 2 ? 'Two-Tone (Flush Draw Possible)' : 'Rainbow (3 Distinct Suits)';
  const pairTexture = uniqueRanks === 1 ? 'Trips On Board (3 Of A Kind)' : uniqueRanks === 2 ? 'Paired Board' : 'Unpaired Board';
  const dynamicClass = drawDensity >= DRAW_DENSITY_DYNAMIC ? 'dynamic' : drawDensity >= DRAW_DENSITY_SEMI ? 'semi' : 'static';
  const dynamicRating =
    dynamicClass === 'dynamic'
      ? 'Highly Dynamic (Many Holdings Have A Strong Draw Or A Made Straight Or Flush)'
      : dynamicClass === 'semi'
        ? 'Semi-Dynamic (Some Strong Draws)'
        : 'Static Board (Few Strong Draws)';

  // Board class: a classification of the three cards, exact given the definitions.
  let boardClass;
  if (uniqueSuits === 1) boardClass = 'monotone';
  else if (uniqueRanks < 3) boardClass = 'paired';
  else if (highCard <= 7 && straightPossible) boardClass = 'low_connected'; // nine-high or lower
  else if (dynamicClass === 'dynamic') boardClass = 'dynamic';
  else if (highCard >= 10) boardClass = 'high_dry'; // queen-high or higher, not draw heavy
  else boardClass = 'middling';

  const g = GUIDELINE[boardClass];
  const [checkPct, smallBetPct, bigBetPct] = g[scen.id] || g.default;
  const note = CLASS_NOTES[boardClass];

  const flopString = cards.map((c) => `${RANK_CHARS[c >> 2]}${SUIT_CHARS[c & 3]}`).join('');
  return {
    valid: true,
    flopString,
    cards,
    scenario: scen.id,
    scenarioLabel: scen.label,
    // facts
    suitTexture,
    suitClass: uniqueSuits === 1 ? 'monotone' : uniqueSuits === 2 ? 'two-tone' : 'rainbow',
    pairTexture,
    pairClass: uniqueRanks === 1 ? 'trips' : uniqueRanks === 2 ? 'paired' : 'unpaired',
    highCardRank: RANK_CHARS[highCard],
    straightPossible,
    holdings: total,
    connectedness,
    drawDensity,
    madeStraightPct: pct(madeStraight),
    madeFlushPct: pct(madeFlush),
    flushDrawPct: pct(flushDraw),
    strongStraightDrawPct: pct(strongStraightDraw),
    gutshotPct: pct(gutshot),
    dynamicClass,
    dynamicRating,
    boardClass,
    boardClassName: note.name,
    // guideline (approximate, labelled)
    guidelineLabel: BOARD_TEXTURE_GUIDELINE_LABEL,
    strategyLabel: g.strategy,
    checkPct,
    smallBetPct,
    bigBetPct,
    totalBetPct: smallBetPct + bigBetPct,
    rangeAdvantage: note.range,
    nutAdvantage: note.nut,
    bestTurnCards:
      highCard >= 11
        ? 'Offsuit Low Cards And Offsuit Broadway Cards Usually Keep The Raiser Ahead'
        : 'Offsuit Broadway Overcards Usually Shift The Advantage Toward The Raiser',
    worstTurnCards:
      uniqueSuits === 2
        ? 'Cards Of The Flush Suit, Especially Middle Cards That Also Complete Straights'
        : 'Middle Connected Cards That Put Four To A Straight On Board',
  };
}

/** One-line guideline text, identical on every surface. */
export function guidelineLine(a) {
  return `${a.strategyLabel}: About ${a.checkPct}% Check / ${a.smallBetPct}% Small Bet (About One Third Pot) / ${a.bigBetPct}% Big Bet (Two Thirds Pot Or More)`;
}

/** Input convention: the flops the reference table shows. */
export const BOARD_TEXTURE_BENCHMARK_FLOPS = Object.freeze([
  Object.freeze({ flop: 'AsKh7d', name: 'Dry Ace-High Rainbow' }),
  Object.freeze({ flop: '8c8d3h', name: 'Paired Dry Low' }),
  Object.freeze({ flop: 'JhTs9s', name: 'Wet Connected Two-Tone' }),
  Object.freeze({ flop: 'KsQsJs', name: 'Broadway Monotone' }),
  Object.freeze({ flop: '7h6h5c', name: 'Low Dynamic Connected' }),
]);

const SYMBOL = { s: '\u2660', h: '\u2665', d: '\u2666', c: '\u2663' };
export function flopDisplay(flopString) {
  return flopString.replace(/([2-9TJQKA])([shdc])/g, (_, r, s) => `${r}${SYMBOL[s]} `).trim();
}

/** Reference rows generated by analyzeFlop (nothing typed in). */
export function boardTextureBenchmarkRows(scenario = 'BTN_VS_BB_SRP', flops = BOARD_TEXTURE_BENCHMARK_FLOPS) {
  return flops.map(({ flop, name }) => {
    const a = analyzeFlop(flop, scenario);
    return {
      flop,
      archetype: `${name} (${flopDisplay(a.flopString)})`,
      connectedness: `${a.connectedness}% Straight Or Strong Straight Draw; ${a.drawDensity}% Any Strong Draw (${a.dynamicClass === 'dynamic' ? 'Dynamic' : a.dynamicClass === 'semi' ? 'Semi-Dynamic' : 'Static'})`,
      advantage: a.rangeAdvantage,
      strategy: guidelineLine(a),
      turnPlan: a.worstTurnCards,
      analysis: a,
    };
  });
}
