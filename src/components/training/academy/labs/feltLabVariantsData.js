/**
 * FELT LAB LIVE TABLE VARIANTS, LESSON SPOT MAPPER & PASTED HAND PARSER
 * ===========================================================================
 * Pure authored data and deterministic helpers for the 5 expanded 1:1 Club
 * Arena Felt Lab Live Table Modes:
 *   - Mode A: 9-Max Live Ring ($1/$2 full-ring discipline & steals)
 *   - Mode B: Multiway & Straddle Chaos ($1/$2/$4 straddles & limped pots)
 *   - Mode C: 4-Card PLO Live Table (strict 2-hole + 3-board + Pot-Limit math)
 *   - Mode D: MTT Bubble Pressure (8-15 BB ante bubble ICM spots)
 *   - Mode E: Min-Raise & One-Chip Rules (dealer-enforced live table rulings)
 *
 * Also exports:
 *   - resolveLessonFeltSpot(lessonId): maps Academy lessons into playable spots
 *   - parsePastedHandForFeltLab(rawText): parses pasted hands + lesson links
 *   - evaluateBestPloHand(holeCards, boardCards): strict Omaha 2+3 evaluator
 *   - computePloPotLimitMax(pot, facingBet): exact Pot-Limit sizing cap
 *   - getColorBlindSuitPalette(suitChar, onLightCard): Okabe-Ito high-contrast
 *   - SSR-safe accessibility pref bridge for colorBlindHighContrast & spokenDealerCalls
 * ===========================================================================
 */

import { getLessonMetaById } from '../../../../content/academy/curriculum.js';
import { CURATED_HANDS } from './feltLabHands.js';
import { safeGetItem, safeSetItem } from '../../../../lib/academy/academyPrefs.js';

export const NINE_MAX_SEAT_ORDER = Object.freeze([
  'UTG',
  'UTG+1',
  'MP1',
  'LJ',
  'HJ',
  'CO',
  'BTN',
  'SB',
  'BB',
]);

export const SIX_MAX_SEAT_ORDER = Object.freeze(['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB']);

export const POSTFLOP_ACTION_ORDER = Object.freeze([
  'SB',
  'BB',
  'UTG',
  'UTG+1',
  'MP1',
  'MP2',
  'LJ',
  'HJ',
  'CO',
  'BTN',
]);

export const FELT_LAB_VARIANTS = Object.freeze([
  {
    id: 'nine_max',
    labId: 'felt-lab-9max',
    shortLabel: '9-Max Ring',
    title: '9-Max Live Ring ($1/$2)',
    summary:
      'Practice full 9-seat live casino discipline: tighter early-position opens, multi-player pot odds, and live Button steals.',
    badge: '9 Seats · $1/$2',
    handCount: 6,
  },
  {
    id: 'multiway',
    labId: 'felt-lab-multiway',
    shortLabel: 'Multiway & Straddle',
    title: 'Multiway & Straddle Chaos ($1/$2/$4)',
    summary:
      'Navigate live $4 UTG straddles and 4-way limped pots: isolate limpers big, avoid multiway top-pair traps, and adjust to halved SPR.',
    badge: '$1/$2/$4 Straddle',
    handCount: 6,
  },
  {
    id: 'plo',
    labId: 'felt-lab-plo',
    shortLabel: 'PLO 4-Card',
    title: '4-Card PLO Live Table',
    summary:
      'Play 4-card Pot-Limit Omaha on the Club Arena felt with Half-Pot / Pot sizing caps and strict 2-Hole-Card hand evaluation.',
    badge: 'Must Use Exactly 2',
    handCount: 6,
  },
  {
    id: 'bubble',
    labId: 'felt-lab-bubble',
    shortLabel: 'MTT Bubble',
    title: 'MTT Bubble Pressure (8-15 BB)',
    summary:
      'Master short-stack tournament bubble spots with live blinds, BB ante, payout bubble pressure, and ICM push/fold verdicts.',
    badge: 'Stone Bubble · ICM',
    handCount: 6,
  },
  {
    id: 'rules',
    labId: 'felt-lab-rules',
    shortLabel: 'Min-Raise & Rules',
    title: 'Min-Raise & One-Chip Live Rules',
    summary:
      'Make live dealer-enforced rulings right on the felt: legal min re-raise math, silent oversized chip calls, string bets, and verbal bindings.',
    badge: 'Dealer Enforced',
    handCount: 6,
  },
]);

export const FELT_LAB_A11Y_PREFS_KEY = 'sp_academy_felt_a11y_v1';
export const FELT_LAB_A11Y_EVENT = 'sp-felt-lab-a11y-changed';

export const DEFAULT_FELT_A11Y_PREFS = Object.freeze({
  colorBlindHighContrast: false,
  spokenDealerCalls: false,
});

export function loadFeltLabA11yPrefs() {
  const raw = safeGetItem(FELT_LAB_A11Y_PREFS_KEY);
  if (!raw) return { ...DEFAULT_FELT_A11Y_PREFS };
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return {
        colorBlindHighContrast: Boolean(parsed.colorBlindHighContrast),
        spokenDealerCalls: Boolean(parsed.spokenDealerCalls),
      };
    }
    return { ...DEFAULT_FELT_A11Y_PREFS };
  } catch {
    return { ...DEFAULT_FELT_A11Y_PREFS };
  }
}

export function saveFeltLabA11yPrefs(patch = {}) {
  const current = loadFeltLabA11yPrefs();
  const next = {
    colorBlindHighContrast:
      patch.colorBlindHighContrast !== undefined
        ? Boolean(patch.colorBlindHighContrast)
        : current.colorBlindHighContrast,
    spokenDealerCalls:
      patch.spokenDealerCalls !== undefined
        ? Boolean(patch.spokenDealerCalls)
        : current.spokenDealerCalls,
  };
  safeSetItem(FELT_LAB_A11Y_PREFS_KEY, JSON.stringify(next));
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(new CustomEvent(FELT_LAB_A11Y_EVENT, { detail: next }));
    } catch {
      // Ignore synthetic event errors in restricted webviews.
    }
  }
  return next;
}

/**
 * Deuteranopia / Protanopia Safe High-Contrast Suit Palette (Okabe-Ito inspired).
 * Distinguishes all 4 suits by both hue and luminance without relying on red/green contrast.
 */
export function getColorBlindSuitPalette(suitChar, onLightCard = false) {
  const s = String(suitChar || '').toLowerCase();
  if (s === 'h' || s === '♥') {
    return {
      fg: onLightCard ? '#C2410C' : '#FB923C',
      bg: onLightCard ? 'rgba(234, 88, 12, 0.16)' : 'rgba(251, 146, 60, 0.24)',
      border: '#FB923C',
      symbol: '♥',
      name: 'Hearts',
    };
  }
  if (s === 'd' || s === '♦') {
    return {
      fg: onLightCard ? '#0369A1' : '#38BDF8',
      bg: onLightCard ? 'rgba(2, 132, 199, 0.16)' : 'rgba(56, 189, 248, 0.24)',
      border: '#38BDF8',
      symbol: '♦',
      name: 'Diamonds',
    };
  }
  if (s === 'c' || s === '♣') {
    return {
      fg: onLightCard ? '#854D0E' : '#FACC15',
      bg: onLightCard ? 'rgba(202, 138, 4, 0.18)' : 'rgba(250, 204, 21, 0.24)',
      border: '#FACC15',
      symbol: '♣',
      name: 'Clubs',
    };
  }
  return {
    fg: onLightCard ? '#0F172A' : '#F8FAFC',
    bg: onLightCard ? 'rgba(15, 23, 42, 0.14)' : 'rgba(248, 250, 252, 0.18)',
    border: '#E2E8F0',
    symbol: '♠',
    name: 'Spades',
  };
}

/**
 * Returns true if Hero acts AFTER Villain postflop (In Position / IP).
 */
export function isHeroInPosition(heroPos, villainPos) {
  const heroIdx = POSTFLOP_ACTION_ORDER.indexOf(String(heroPos || 'BTN').toUpperCase());
  const villainIdx = POSTFLOP_ACTION_ORDER.indexOf(String(villainPos || 'BB').toUpperCase());
  if (heroIdx < 0 || villainIdx < 0) return true;
  return heroIdx > villainIdx;
}

/**
 * Exact Pot-Limit Omaha maximum legal bet / raise total.
 * Formula:
 *   - Facing no bet: Max Bet = Current Pot.
 *   - Facing a bet: Max Raise To = Current Pot + (2 * Facing Bet)
 *     (because calling adds Facing Bet to the pot, then raising by that new pot adds Pot + Facing Bet).
 */
export function computePloPotLimitMax(pot, facingBet = 0) {
  const safePot = Math.max(2, Number(pot) || 0);
  const safeFace = Math.max(0, Number(facingBet) || 0);
  if (safeFace <= 0) return Math.round(safePot);
  return Math.round(safePot + 2 * safeFace);
}

// ============================================================================
// STRICT 2-HOLE-CARD + 3-BOARD-CARD OMAHA EVALUATOR
// ============================================================================

const RANK_VAL = {
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  T: 10,
  J: 11,
  Q: 12,
  K: 13,
  A: 14,
};

const VAL_NAME = {
  2: 'Two',
  3: 'Three',
  4: 'Four',
  5: 'Five',
  6: 'Six',
  7: 'Seven',
  8: 'Eight',
  9: 'Nine',
  10: 'Ten',
  11: 'Jack',
  12: 'Queen',
  13: 'King',
  14: 'Ace',
};

const VAL_PLURAL = {
  2: 'Twos',
  3: 'Threes',
  4: 'Fours',
  5: 'Fives',
  6: 'Sixes',
  7: 'Sevens',
  8: 'Eights',
  9: 'Nines',
  10: 'Tens',
  11: 'Jacks',
  12: 'Queens',
  13: 'Kings',
  14: 'Aces',
};

function compareVec(a, b) {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const diff = (a[i] || 0) - (b[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function straightHighFromUnique(descVals) {
  if (descVals.length < 5) return 0;
  for (let i = 0; i <= descVals.length - 5; i += 1) {
    if (descVals[i] - descVals[i + 4] === 4) return descVals[i];
  }
  if (
    descVals.includes(14) &&
    descVals.includes(5) &&
    descVals.includes(4) &&
    descVals.includes(3) &&
    descVals.includes(2)
  ) {
    return 5;
  }
  return 0;
}

function evalFiveExact(cards) {
  const vals = cards.map((c) => RANK_VAL[c.rank]).sort((a, b) => b - a);
  const suits = cards.map((c) => c.suit);
  const isFlush = suits.every((s) => s === suits[0]);
  const counts = {};
  vals.forEach((v) => {
    counts[v] = (counts[v] || 0) + 1;
  });
  const groups = Object.entries(counts)
    .map(([v, cnt]) => ({ val: Number(v), cnt }))
    .sort((a, b) => (b.cnt !== a.cnt ? b.cnt - a.cnt : b.val - a.val));
  const uniqueVals = Array.from(new Set(vals)).sort((a, b) => b - a);
  const straightHigh = straightHighFromUnique(uniqueVals);

  if (isFlush && straightHigh > 0) {
    if (straightHigh === 14) {
      return { category: 9, score: [9, 14], label: 'Royal Flush', detail: 'Nut Straight Flush' };
    }
    return {
      category: 8,
      score: [8, straightHigh],
      label: `Straight Flush (${VAL_NAME[straightHigh]} High)`,
      detail: `${VAL_NAME[straightHigh]}-High Straight Flush`,
    };
  }
  if (groups[0].cnt === 4) {
    return {
      category: 7,
      score: [7, groups[0].val, groups[1].val],
      label: `Four Of A Kind, ${VAL_PLURAL[groups[0].val]}`,
      detail: `${VAL_NAME[groups[1].val]} Kicker`,
    };
  }
  if (groups[0].cnt === 3 && groups[1].cnt === 2) {
    return {
      category: 6,
      score: [6, groups[0].val, groups[1].val],
      label: `Full House, ${VAL_PLURAL[groups[0].val]} Full Of ${VAL_PLURAL[groups[1].val]}`,
      detail: 'Boat',
    };
  }
  if (isFlush) {
    return {
      category: 5,
      score: [5, ...vals],
      label: `Flush, ${VAL_NAME[vals[0]]} High`,
      detail: `${VAL_NAME[vals[0]]}-${VAL_NAME[vals[1]]} Flush`,
    };
  }
  if (straightHigh > 0) {
    return {
      category: 4,
      score: [4, straightHigh],
      label: `Straight, ${VAL_NAME[straightHigh]} High`,
      detail:
        straightHigh === 5
          ? 'Wheel Straight (5-4-3-2-A)'
          : `${VAL_NAME[straightHigh]}-High Straight`,
    };
  }
  if (groups[0].cnt === 3) {
    const kickers = groups.slice(1).map((g) => g.val);
    return {
      category: 3,
      score: [3, groups[0].val, ...kickers],
      label: `Three Of A Kind, ${VAL_PLURAL[groups[0].val]}`,
      detail: `${VAL_NAME[kickers[0]]} Kicker`,
    };
  }
  if (groups[0].cnt === 2 && groups[1].cnt === 2) {
    return {
      category: 2,
      score: [2, groups[0].val, groups[1].val, groups[2].val],
      label: `Two Pair, ${VAL_PLURAL[groups[0].val]} & ${VAL_PLURAL[groups[1].val]}`,
      detail: `${VAL_NAME[groups[2].val]} Kicker`,
    };
  }
  if (groups[0].cnt === 2) {
    const kickers = groups.slice(1).map((g) => g.val);
    return {
      category: 1,
      score: [1, groups[0].val, ...kickers],
      label: `One Pair, ${VAL_PLURAL[groups[0].val]}`,
      detail: `${VAL_NAME[kickers[0]]} Kicker`,
    };
  }
  return {
    category: 0,
    score: [0, ...vals],
    label: `High Card, ${VAL_NAME[vals[0]]}`,
    detail: `${VAL_NAME[vals[1]]} Kicker`,
  };
}

/**
 * Evaluates a 4-card PLO hand strictly using EXACTLY 2 hole cards + 3 board cards.
 */
export function evaluateBestPloHand(holeCards = [], boardCards = []) {
  if (!Array.isArray(holeCards) || holeCards.length < 2) {
    return { category: 0, score: [0], label: 'Starting Hand', detail: 'Need Hole Cards' };
  }
  if (!Array.isArray(boardCards) || boardCards.length < 3) {
    const suitCounts = {};
    holeCards.forEach((c) => {
      suitCounts[c.suit] = (suitCounts[c.suit] || 0) + 1;
    });
    const doubleSuited = Object.values(suitCounts).filter((n) => n === 2).length === 2;
    const ranks = holeCards.map((c) => c.rank).join('');
    return {
      category: 0,
      score: [0, ...holeCards.map((c) => RANK_VAL[c.rank]).sort((a, b) => b - a)],
      label: doubleSuited ? `4-Card PLO Double-Suited (${ranks})` : `4-Card PLO Hand (${ranks})`,
      detail: 'Must Use Exactly 2 Hole Cards Postflop',
      usedHoleCards: [],
      usedBoardCards: [],
    };
  }

  let best = null;
  for (let h1 = 0; h1 < holeCards.length - 1; h1 += 1) {
    for (let h2 = h1 + 1; h2 < holeCards.length; h2 += 1) {
      for (let b1 = 0; b1 < boardCards.length - 2; b1 += 1) {
        for (let b2 = b1 + 1; b2 < boardCards.length - 1; b2 += 1) {
          for (let b3 = b2 + 1; b3 < boardCards.length; b3 += 1) {
            const usedHole = [holeCards[h1], holeCards[h2]];
            const usedBoard = [boardCards[b1], boardCards[b2], boardCards[b3]];
            const candidate = evalFiveExact([...usedHole, ...usedBoard]);
            if (!best || compareVec(candidate.score, best.score) > 0) {
              best = {
                ...candidate,
                usedHoleCards: usedHole,
                usedBoardCards: usedBoard,
              };
            }
          }
        }
      }
    }
  }
  return best;
}

// ============================================================================
// MODE A: 9-MAX LIVE RING ($1/$2 FULL-RING) - 6 AUTHENTIC HANDS
// ============================================================================

export function buildNineMaxLiveHands() {
  return [
    {
      id: 'nm-1',
      variantMode: 'nine_max',
      seatOrder: NINE_MAX_SEAT_ORDER,
      bigBlind: 2,
      startingStack: 200,
      title: '9-Max UTG Discipline: Folding Offsuit Trap ATo',
      heroPos: 'UTG',
      villainId: 'sam',
      villainPos: 'HJ',
      buttonPos: 'BTN',
      hero: [
        { rank: 'A', suit: 'h' },
        { rank: 'T', suit: 'c' },
      ],
      villain: [
        { rank: 'A', suit: 's' },
        { rank: 'Q', suit: 's' },
      ],
      board: [
        { rank: 'A', suit: 'd' },
        { rank: '8', suit: 'c' },
        { rank: '4', suit: 's' },
        { rank: '2', suit: 'h' },
        { rank: '7', suit: 'd' },
      ],
      processOverResultsNote: null,
      streets: {
        preflop: {
          pot: 3,
          facingBet: 2,
          villainActionText:
            'You are Under The Gun at a full 9-Max $1/$2 table with 8 players left to act behind you. You hold ATo.',
          raiseSize: 8,
          goodActions: ['fold'],
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Disciplined 9-Max fold! With 8 players behind you, ATo is easily dominated by AQ, AK, and AJ out of position.',
          feedbackBad:
            'In 9-Max full ring, opening ATo from UTG with 8 players behind invites domination traps against AQ and AK.',
        },
        flop: {
          facingBet: 12,
          villainActionText:
            'Flop A-8-4 rainbow. Solid Sam calls from HJ and now fires $12 when you check.',
          raiseSize: 30,
          goodActions: ['call'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Controlled call with Top Pair weak kicker rather than bloating the pot.',
          feedbackBad: 'Avoid raising into a tight HJ caller on A-8-4 where better Aces call you down.',
        },
        turn: {
          facingBet: 24,
          villainActionText: 'Turn 2h. Solid Sam fires a strong second barrel of $24.',
          raiseSize: 60,
          goodActions: ['fold'],
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Good disciplined turn fold against a tight 9-Max regular barreling twice on A-high.',
          feedbackBad:
            'In full-ring games, Solid Sam double-barrels A-high boards with AQ, AK, and sets that crush ATo.',
        },
        river: {
          facingBet: 38,
          villainActionText: 'River 7d. Solid Sam fires a third barrel of $38.',
          raiseSize: 84,
          goodActions: ['fold'],
          villainResponseOnAggro: 'call',
          feedbackGood: 'Smart river fold! You save $38 against dominated Ace-Queen.',
          feedbackBad: 'Calling three full-ring barrels with ATo loses cleanly to Solid Sam AQ.',
        },
      },
    },
    {
      id: 'nm-2',
      variantMode: 'nine_max',
      seatOrder: NINE_MAX_SEAT_ORDER,
      bigBlind: 2,
      startingStack: 200,
      title: '9-Max UTG+1 Value: Opening Pocket Queens Clean',
      heroPos: 'UTG+1',
      villainId: 'pete',
      villainPos: 'CO',
      buttonPos: 'BTN',
      hero: [
        { rank: 'Q', suit: 's' },
        { rank: 'Q', suit: 'h' },
      ],
      villain: [
        { rank: 'J', suit: 'd' },
        { rank: 'T', suit: 'd' },
      ],
      board: [
        { rank: 'J', suit: 'c' },
        { rank: '6', suit: 's' },
        { rank: '2', suit: 'h' },
        { rank: '4', suit: 'd' },
        { rank: '9', suit: 'c' },
      ],
      processOverResultsNote: null,
      streets: {
        preflop: {
          pot: 3,
          facingBet: 2,
          villainActionText: 'UTG folds at the 9-Max table. You pick up Pocket Queens in UTG+1.',
          raiseSize: 8,
          goodActions: ['raise'],
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Strong $8 (4BB) live full-ring open! Charge loose middle and late-position callers immediately.',
          feedbackBad:
            'Never limp Pocket Queens in 9-Max live cash. Raise to $8 to thin the field and build value.',
        },
        flop: {
          facingBet: 0,
          villainActionText: 'Passive Pete calls from the Cutoff. Flop falls Jc-6s-2h rainbow.',
          betSize: 12,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Textbook value C-bet with an Overpair on a dry Jack-high board!',
          feedbackBad: 'Bet your Overpair immediately against Passive Pete who calls any Jack or pocket pair.',
        },
        turn: {
          facingBet: 0,
          villainActionText: 'Turn is 4d. Passive Pete smoothly calls the flop and waits on you.',
          betSize: 26,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Great second barrel! Pocket Queens extracts thick value from Jx and diamond draws.',
          feedbackBad: 'Checking back the turn misses a full street of value from JT, KJ, and 88.',
        },
        river: {
          facingBet: 0,
          villainActionText: 'River 9c bricks all draws. Passive Pete checks to you.',
          betSize: 44,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Clean three-street value! Passive Pete pays off with Top Pair JT and Queens scoop.',
          feedbackBad: 'Always value bet an Overpair on a safe river against a Calling Station.',
        },
      },
    },
    {
      id: 'nm-3',
      variantMode: 'nine_max',
      seatOrder: NINE_MAX_SEAT_ORDER,
      bigBlind: 2,
      startingStack: 200,
      title: '9-Max Live Button Steal Against Tight Blinds',
      heroPos: 'BTN',
      villainId: 'tina',
      villainPos: 'BB',
      buttonPos: 'BTN',
      hero: [
        { rank: 'K', suit: 'd' },
        { rank: '9', suit: 'd' },
      ],
      villain: [
        { rank: 'Q', suit: 'c' },
        { rank: '7', suit: 'c' },
      ],
      board: [
        { rank: 'A', suit: 'c' },
        { rank: '8', suit: 'd' },
        { rank: '3', suit: 'h' },
        { rank: 'K', suit: 's' },
        { rank: '5', suit: 's' },
      ],
      processOverResultsNote: null,
      streets: {
        preflop: {
          pot: 3,
          facingBet: 2,
          villainActionText:
            'Six players fold around the 9-Max ring! Action reaches you on the Button with K9s vs Tight Tina in the BB.',
          raiseSize: 6,
          goodActions: ['raise'],
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Great Button steal! Even in 9-Max, once everyone folds to the Button, attack tight blinds with suited Kings.',
          feedbackBad:
            'When 6 players fold to you on the Button, K9s is a profitable raise against Tight Tina.',
        },
        flop: {
          facingBet: 0,
          villainActionText: 'Flop Ac-8d-3h rainbow. Tight Tina checks to you.',
          betSize: 5,
          goodActions: ['bet'],
          goodIntent: 'bluff',
          villainResponseOnAggro: 'fold',
          feedbackGood:
            'Small high-frequency C-bet prints! On dry A-high boards you hold massive range advantage and Tina folds missed pairs.',
          feedbackBad:
            'A small 33% C-bet on A-8-3 rainbow forces Tight Tina to fold almost all non-Ace hands immediately.',
        },
        turn: {
          facingBet: 0,
          villainActionText: 'Turn is Ks, giving you second pair. Tight Tina checks.',
          betSize: 10,
          goodActions: ['check'],
          villainResponseOnAggro: 'call',
          feedbackGood: 'Smart pot control checking back Second Pair.',
          feedbackBad: 'Check back K9 here to keep the pot small against A-high hands.',
        },
        river: {
          facingBet: 0,
          villainActionText: 'River 5s. Tight Tina checks a third time.',
          betSize: 12,
          goodActions: ['check', 'bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Well-played showdown! Checking or thin-valuing against worse pairs takes the pot.',
          feedbackBad: 'Never fold when checked to on the river!',
        },
      },
    },
    {
      id: 'nm-4',
      variantMode: 'nine_max',
      seatOrder: NINE_MAX_SEAT_ORDER,
      bigBlind: 2,
      startingStack: 200,
      title: '9-Max Lojack Set-Mine & Implied Odds Payday',
      heroPos: 'LJ',
      villainId: 'sam',
      villainPos: 'UTG',
      buttonPos: 'BTN',
      hero: [
        { rank: '6', suit: 'c' },
        { rank: '6', suit: 'd' },
      ],
      villain: [
        { rank: 'K', suit: 'h' },
        { rank: 'K', suit: 's' },
      ],
      board: [
        { rank: 'Q', suit: 'h' },
        { rank: '6', suit: 's' },
        { rank: '3', suit: 'c' },
        { rank: 'T', suit: 'd' },
        { rank: '2', suit: 's' },
      ],
      processOverResultsNote: null,
      streets: {
        preflop: {
          pot: 11,
          facingBet: 8,
          villainActionText:
            'Solid Sam opens to $8 from UTG in 9-Max (100BB deep). You hold 66 in the Lojack with strong implied odds.',
          raiseSize: 24,
          goodActions: ['call'],
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Classic 15-to-1 implied odds set-mine! Calling $8 to win a $200 stack when you flop a set is huge +EV.',
          feedbackBad:
            'Calling in position with 66 deep-stacked lets you stack UTG Overpairs whenever you hit a 6.',
        },
        flop: {
          facingBet: 12,
          villainActionText: 'Flop Qh-6s-3c rainbow! You flop Middle Set. Solid Sam C-bets $12.',
          raiseSize: 34,
          goodActions: ['call', 'raise'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Nice! Fast-playing or smooth-calling in position sets up a massive stack-off against Overpairs.',
          feedbackBad: 'You flopped a hidden set of Sixes against a strong UTG range - never fold here!',
        },
        turn: {
          facingBet: 24,
          villainActionText: 'Turn Td. Solid Sam barrels $24 into the pot.',
          raiseSize: 66,
          goodActions: ['raise'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Textbook turn raise for value! Charge Pocket Kings, Pocket Aces, and AQ while building toward an all-in river.',
          feedbackBad:
            'With a Set of Sixes on the turn, raise now so you get maximum chips in before a scary river kills action.',
        },
        river: {
          facingBet: 0,
          villainActionText: 'River 2s bricks cleanly. Solid Sam checks his remaining stack to you.',
          betSize: 90,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Value shove pays off! Solid Sam hero-calls with Pocket Kings and your Set scoops.',
          feedbackBad: 'Never check back a Set on a brick river when Villain caps their range by checking.',
        },
      },
    },
    {
      id: 'nm-5',
      variantMode: 'nine_max',
      seatOrder: NINE_MAX_SEAT_ORDER,
      bigBlind: 2,
      startingStack: 200,
      title: '9-Max Multi-Player Pot Odds: Drawing To The Nut Flush',
      heroPos: 'CO',
      villainId: 'mike',
      villainPos: 'MP1',
      buttonPos: 'BTN',
      hero: [
        { rank: 'A', suit: 's' },
        { rank: '5', suit: 's' },
      ],
      villain: [
        { rank: 'K', suit: 'd' },
        { rank: 'Q', suit: 'c' },
      ],
      board: [
        { rank: 'K', suit: 's' },
        { rank: '9', suit: 's' },
        { rank: '4', suit: 'h' },
        { rank: '2', suit: 'd' },
        { rank: '7', suit: 's' },
      ],
      processOverResultsNote: null,
      streets: {
        preflop: {
          pot: 17,
          facingBet: 8,
          villainActionText:
            'Maniac Mike raises $8 from MP1 and LJ calls ($17 in pot). You hold A5s in the Cutoff.',
          raiseSize: 28,
          goodActions: ['call', 'raise'],
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Great spot with A5s in position! Multi-player pot odds reward hands that make the Nut Flush.',
          feedbackBad:
            'Suited wheel Aces play wonderfully in position in live 9-Max pots - call or 3-bet light, never fold.',
        },
        flop: {
          facingBet: 10,
          villainActionText:
            'Flop Ks-9s-4h gives you the Nut Flush Draw (9 clean outs). Maniac Mike bets a small $10.',
          raiseSize: 32,
          goodActions: ['call', 'raise'],
          goodIntent: 'bluff',
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Easy continue! Your 9-out Nut Flush Draw has roughly 35% equity by the river and you only need 23% pot odds.',
          feedbackBad:
            'Never fold the Nut Flush Draw facing a small flop bet - your draw equity crushes the price!',
        },
        turn: {
          facingBet: 16,
          villainActionText:
            'Turn 2d. Pot is $43 and Maniac Mike bets $16 (need 27% equity, 9 outs = roughly 20% raw plus implied odds).',
          raiseSize: 48,
          goodActions: ['call'],
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Good call with direct + implied odds! When any spade hits, Maniac Mike pays off your Nut Flush.',
          feedbackBad:
            'With the Nut Flush Draw and big implied odds against Maniac Mike, calling $16 is profitable.',
        },
        river: {
          facingBet: 0,
          villainActionText: 'River 7s completes your Nut Flush! Maniac Mike checks to you.',
          betSize: 55,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Pure value bet! Maniac Mike pays off with Top Pair KQ and your Nut Flush wins big.',
          feedbackBad: 'Never check back the Nut Flush on the river!',
        },
      },
    },
    {
      id: 'nm-6',
      variantMode: 'nine_max',
      seatOrder: NINE_MAX_SEAT_ORDER,
      bigBlind: 2,
      startingStack: 200,
      title: '9-Max Small Blind Discipline: Folding Dominated KJo',
      heroPos: 'SB',
      villainId: 'tina',
      villainPos: 'UTG',
      buttonPos: 'BTN',
      hero: [
        { rank: 'K', suit: 'c' },
        { rank: 'J', suit: 'h' },
      ],
      villain: [
        { rank: 'A', suit: 'd' },
        { rank: 'K', suit: 's' },
      ],
      board: [
        { rank: 'K', suit: 'd' },
        { rank: '8', suit: 's' },
        { rank: '3', suit: 'c' },
        { rank: '6', suit: 'h' },
        { rank: '2', suit: 'd' },
      ],
      processOverResultsNote: null,
      streets: {
        preflop: {
          pot: 11,
          facingBet: 8,
          villainActionText:
            'Tight Tina opens to $8 from UTG in 9-Max! Action folds to you in the Small Blind with KJo.',
          raiseSize: 26,
          goodActions: ['fold'],
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Elite 9-Max discipline! KJo in the Small Blind is crushed by a Nit UTG opening range (AK, KQ, AA, KK, JJ).',
          feedbackBad:
            'Calling out of position from the Small Blind with KJo against a 9-Max UTG Nit open is a massive domination leak.',
        },
        flop: {
          facingBet: 12,
          villainActionText: 'Flop Kd-8s-3c. Tight Tina C-bets $12 into you.',
          raiseSize: 32,
          goodActions: ['call'],
          villainResponseOnAggro: 'call',
          feedbackGood: 'Keep the pot controlled with Top Pair Jack Kicker.',
          feedbackBad: 'Never raise KJo into a Nit UTG range on K-8-3.',
        },
        turn: {
          facingBet: 26,
          villainActionText: 'Turn 6h. Tight Tina fires a hefty $26 second barrel.',
          raiseSize: 64,
          goodActions: ['fold'],
          villainResponseOnAggro: 'call',
          feedbackGood: 'Smart turn fold! Tina UTG double-barrel range dominates KJo with AK, KQ, and AA.',
          feedbackBad: 'Calling down KJo against a Nit UTG range burns stacks to AK and KQ.',
        },
        river: {
          facingBet: 42,
          villainActionText: 'River 2d. Tight Tina bets $42 for value.',
          raiseSize: 90,
          goodActions: ['fold'],
          villainResponseOnAggro: 'call',
          feedbackGood: 'Good fold saving chips against Ace-King.',
          feedbackBad: 'Paying off three streets with KJo vs Tight Tina UTG runs directly into AK.',
        },
      },
    },
  ];
}

// ============================================================================
// MODE B: MULTIWAY & STRADDLE CHAOS ($1/$2/$4) - 6 AUTHENTIC HANDS
// ============================================================================

export function buildMultiwayStraddleHands() {
  return [
    {
      id: 'mw-1',
      variantMode: 'multiway',
      seatOrder: SIX_MAX_SEAT_ORDER,
      bigBlind: 4,
      baseBigBlind: 2,
      straddleAmount: 4,
      straddleSeat: 'UTG',
      startingStack: 200,
      title: 'Isolating 3 Limpers In A $1/$2/$4 Live Straddle Pot',
      heroPos: 'BTN',
      villainId: 'pete',
      villainPos: 'HJ',
      buttonPos: 'BTN',
      activeVillains: [
        { id: 'tina', pos: 'UTG', role: 'UTG $4 Straddle' },
        { id: 'pete', pos: 'HJ', role: 'Limper ($4)' },
        { id: 'mike', pos: 'CO', role: 'Limper ($4)' },
      ],
      hero: [
        { rank: 'A', suit: 's' },
        { rank: 'Q', suit: 's' },
      ],
      villain: [
        { rank: 'Q', suit: 'c' },
        { rank: 'J', suit: 'h' },
      ],
      board: [
        { rank: 'Q', suit: 'd' },
        { rank: '8', suit: 'c' },
        { rank: '4', suit: 's' },
        { rank: '2', suit: 'h' },
        { rank: '5', suit: 'd' },
      ],
      processOverResultsNote: null,
      streets: {
        preflop: {
          pot: 15,
          facingBet: 4,
          villainActionText:
            'UTG posts a live $4 Straddle. Passive Pete (HJ) and Maniac Mike (CO) both limp $4 ($15 in pot). You have AQs on the Button.',
          raiseSize: 24,
          goodActions: ['raise'],
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Perfect live isolation raise! Raising big ($24 = 4x straddle + 1x per limper) punishes limpers and takes control in position.',
          feedbackBad:
            'Never limp behind with AQs in a straddle pot! Isolate big to thin the 4-way field and play heads-up in position.',
        },
        flop: {
          facingBet: 0,
          villainActionText:
            'Passive Pete calls from HJ while the others fold. Flop Qd-8c-4s (SPR is only 3.3 because of the $4 straddle!).',
          betSize: 28,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Great low-SPR value C-bet! With SPR near 3, Top Pair Top Kicker happily plays for stacks.',
          feedbackBad: 'With low SPR in a straddled pot, start getting value immediately with TPTK.',
        },
        turn: {
          facingBet: 0,
          villainActionText: 'Turn 2h. Passive Pete checks to you again.',
          betSize: 55,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Strong turn barrel setting up an easy river value finish against worse Queens!',
          feedbackBad: 'Keep betting for value against QJ, QT, and 8x in a low-SPR straddle pot.',
        },
        river: {
          facingBet: 0,
          villainActionText: 'River 5d. Passive Pete checks his final chips to you.',
          betSize: 80,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Clean stack-off! Pete calls with QJ and your AQs takes down the straddled pot.',
          feedbackBad: 'Donated free showdown! Always value bet TPTK in low-SPR spots against Passive Pete.',
        },
      },
    },
    {
      id: 'mw-2',
      variantMode: 'multiway',
      seatOrder: SIX_MAX_SEAT_ORDER,
      bigBlind: 4,
      baseBigBlind: 2,
      straddleAmount: 4,
      straddleSeat: 'UTG',
      startingStack: 200,
      title: '4-Way Limped Pot Trap: Folding Weak Top Pair To Multiway Heat',
      heroPos: 'CO',
      villainId: 'tina',
      villainPos: 'BB',
      buttonPos: 'BTN',
      activeVillains: [
        { id: 'pete', pos: 'UTG', role: 'UTG $4 Straddle' },
        { id: 'mike', pos: 'HJ', role: 'Caller ($4)' },
        { id: 'tina', pos: 'BB', role: 'Caller ($4)' },
      ],
      hero: [
        { rank: 'K', suit: 'h' },
        { rank: '7', suit: 'h' },
      ],
      villain: [
        { rank: 'K', suit: 'c' },
        { rank: '9', suit: 'c' },
      ],
      board: [
        { rank: 'K', suit: 's' },
        { rank: '9', suit: 'd' },
        { rank: '5', suit: 'c' },
        { rank: '3', suit: 's' },
        { rank: '2', suit: 'h' },
      ],
      processOverResultsNote: null,
      streets: {
        preflop: {
          pot: 15,
          facingBet: 4,
          villainActionText:
            '4-way $4 straddle pot: UTG straddles, HJ limps, BB calls. You hold suited K7h in the Cutoff.',
          raiseSize: 18,
          goodActions: ['call', 'fold'],
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Smart! Either over-limp cheaply for flush potential or fold; do not bloat a multiway pot with weak K7s.',
          feedbackBad:
            'Do not over-isolate weak K7s into 3 players when dominated Kings will call you.',
        },
        flop: {
          facingBet: 0,
          villainActionText:
            '4 players see Ks-9d-5c! BB and UTG check, HJ checks. You hold Top Pair weak 7-kicker 4-ways.',
          betSize: 10,
          goodActions: ['check'],
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Elite multiway discipline! In a 4-way pot, Top Pair weak kicker is a check-back pot-control hand, not a 3-street value monster.',
          feedbackBad:
            'Betting weak Top Pair into 3 opponents builds a bloated pot where only better Kings, two pair, or sets continue.',
        },
        turn: {
          facingBet: 24,
          villainActionText:
            'Turn 3s. Tight Tina suddenly leads $24 into THREE opponents from the Big Blind!',
          raiseSize: 60,
          goodActions: ['fold'],
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Textbook multiway fold! When a tight player leads big into 3 opponents, one pair with a 7 kicker is crushed by Two Pair or Sets.',
          feedbackBad:
            'One-pair hands shrink dramatically in 4-way pots. Tight Tina bet into three players with Two Pair K9.',
        },
        river: {
          facingBet: 38,
          villainActionText: 'River 2h. Tight Tina barrels $38 for value.',
          raiseSize: 80,
          goodActions: ['fold'],
          villainResponseOnAggro: 'call',
          feedbackGood: 'Saved $38 folding weak Top Pair multiway.',
          feedbackBad: 'Calling off multiway heat with K7 runs straight into Two Pair.',
        },
      },
    },
    {
      id: 'mw-3',
      variantMode: 'multiway',
      seatOrder: SIX_MAX_SEAT_ORDER,
      bigBlind: 4,
      baseBigBlind: 2,
      straddleAmount: 4,
      straddleSeat: 'UTG',
      startingStack: 200,
      title: 'Halved SPR ($1/$2/$4): Committing Clean With Pocket Jacks',
      heroPos: 'HJ',
      villainId: 'mike',
      villainPos: 'UTG',
      buttonPos: 'BTN',
      activeVillains: [
        { id: 'mike', pos: 'UTG', role: 'UTG $4 Straddle' },
        { id: 'pete', pos: 'CO', role: 'Flat Caller' },
      ],
      hero: [
        { rank: 'J', suit: 's' },
        { rank: 'J', suit: 'd' },
      ],
      villain: [
        { rank: 'T', suit: 'h' },
        { rank: '9', suit: 'h' },
      ],
      board: [
        { rank: '9', suit: 'c' },
        { rank: '6', suit: 'h' },
        { rank: '2', suit: 's' },
        { rank: '4', suit: 'c' },
        { rank: '8', suit: 'd' },
      ],
      processOverResultsNote: null,
      streets: {
        preflop: {
          pot: 7,
          facingBet: 4,
          villainActionText:
            'Maniac Mike posts a live $4 UTG Straddle (cutting effective stacks from 100BB to 50BB!). You pick up JJ in HJ.',
          raiseSize: 16,
          goodActions: ['raise'],
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Strong $16 (4x straddle) raise! Build the pot while effective stacks are 50BB deep.',
          feedbackBad: 'Always raise Pocket Jacks over a live $4 straddle to isolate the straddler.',
        },
        flop: {
          facingBet: 0,
          villainActionText:
            'CO calls and Mike defends his straddle (3-way pot $49, SPR is only 3.7!). Flop 9c-6h-2s.',
          betSize: 32,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Great low-SPR Overpair bet! Protect against multiway draws and commit comfortably with SPR under 4.',
          feedbackBad: 'With SPR under 4 and an Overpair on 9-6-2, bet firmly for value and protection.',
        },
        turn: {
          facingBet: 0,
          villainActionText: 'CO folds, Maniac Mike calls. Turn is 4c. Mike checks.',
          betSize: 65,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Strong turn bet! Mike calls with Top Pair T9 and straight draws.',
          feedbackBad: 'Keep pressuring at low SPR - Pocket Jacks dominates Mike defending range.',
        },
        river: {
          facingBet: 0,
          villainActionText: 'River 8d. Maniac Mike checks his last chips.',
          betSize: 80,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Big straddle pot scooped! Low SPR makes Overpair value straightforward.',
          feedbackBad: 'Always finish the value line on a safe 8d river against Maniac Mike.',
        },
      },
    },
    {
      id: 'mw-4',
      variantMode: 'multiway',
      seatOrder: SIX_MAX_SEAT_ORDER,
      bigBlind: 4,
      baseBigBlind: 2,
      straddleAmount: 4,
      straddleSeat: 'UTG',
      startingStack: 200,
      title: 'Multiway C-Bet Discipline: Checking Missed Air Into 3 Opponents',
      heroPos: 'BTN',
      villainId: 'sam',
      villainPos: 'SB',
      buttonPos: 'BTN',
      activeVillains: [
        { id: 'pete', pos: 'UTG', role: 'UTG $4 Straddle' },
        { id: 'sam', pos: 'SB', role: 'Caller' },
        { id: 'tina', pos: 'BB', role: 'Caller' },
      ],
      hero: [
        { rank: 'A', suit: 'c' },
        { rank: 'J', suit: 's' },
      ],
      villain: [
        { rank: '9', suit: 's' },
        { rank: '8', suit: 's' },
      ],
      board: [
        { rank: 'T', suit: 'h' },
        { rank: '9', suit: 'd' },
        { rank: '7', suit: 'c' },
        { rank: '5', suit: 'h' },
        { rank: '2', suit: 'c' },
      ],
      processOverResultsNote: null,
      streets: {
        preflop: {
          pot: 11,
          facingBet: 4,
          villainActionText:
            'Passive Pete posts the $4 UTG Straddle. Folded to you on the Button with AJo.',
          raiseSize: 16,
          goodActions: ['raise'],
          villainResponseOnAggro: 'call',
          feedbackGood: 'Standard Button open over the $4 straddle with AJo.',
          feedbackBad: 'Raise AJo on the Button to attack the straddle and blinds.',
        },
        flop: {
          facingBet: 0,
          villainActionText:
            'SB, BB, and the UTG straddler ALL call (4-way pot!). Wet connected flop falls Th-9d-7c. All 3 check to you.',
          betSize: 22,
          goodActions: ['check'],
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Pro-level multiway check-back! On a wet T-9-7 flop against 3 callers, someone almost always connected - save your C-bet chips!',
          feedbackBad:
            'Auto C-betting missed Ace-High into 3 players on a super-wet T-9-7 flop burns chips constantly.',
        },
        turn: {
          facingBet: 24,
          villainActionText: 'Turn 5h. Solid Sam leads $24 from the Small Blind into the 4-way pot.',
          raiseSize: 60,
          goodActions: ['fold'],
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Clean multiway fold! You only hold Ace High with zero clean draw against a multiway turn lead.',
          feedbackBad: 'Fold missed overcards cleanly when facing a multiway turn bet on T-9-7-5.',
        },
        river: {
          facingBet: 36,
          villainActionText: 'River 2c. Solid Sam bets $36.',
          raiseSize: 80,
          goodActions: ['fold'],
          villainResponseOnAggro: 'call',
          feedbackGood: 'Disciplined river fold with Ace High.',
          feedbackBad: 'Ace High loses to every pair, straight, and two pair here.',
        },
      },
    },
    {
      id: 'mw-5',
      variantMode: 'multiway',
      seatOrder: SIX_MAX_SEAT_ORDER,
      bigBlind: 4,
      baseBigBlind: 2,
      straddleAmount: 4,
      straddleSeat: 'UTG',
      startingStack: 200,
      title: 'Defending Your Own $4 UTG Straddle: Closing Action With Suited Connectors',
      heroPos: 'UTG',
      villainId: 'mike',
      villainPos: 'CO',
      buttonPos: 'BTN',
      activeVillains: [
        { id: 'mike', pos: 'CO', role: 'Opener ($14)' },
        { id: 'pete', pos: 'BTN', role: 'Caller ($14)' },
      ],
      hero: [
        { rank: '8', suit: 'h' },
        { rank: '7', suit: 'h' },
      ],
      villain: [
        { rank: 'A', suit: 'd' },
        { rank: 'K', suit: 'c' },
      ],
      board: [
        { rank: '9', suit: 'h' },
        { rank: '6', suit: 'c' },
        { rank: '2', suit: 'h' },
        { rank: 'T', suit: 's' },
        { rank: '3', suit: 'd' },
      ],
      processOverResultsNote: null,
      streets: {
        preflop: {
          pot: 35,
          facingBet: 10,
          villainActionText:
            'You posted the $4 UTG Straddle, giving you LAST action preflop! CO raises $14, BTN calls. Only $10 more to close a $35 pot with 87s.',
          raiseSize: 38,
          goodActions: ['call'],
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Great straddle defense! Closing action with 87s getting 3.5-to-1 pot odds multiway is a textbook call.',
          feedbackBad:
            'You already have $4 posted and close action getting 3.5-to-1 with suited connectors - call and see a flop!',
        },
        flop: {
          facingBet: 18,
          villainActionText:
            'Monster flop 9h-6c-2h gives you an Open-Ended Straight + Flush Draw (15 outs = roughly 54% equity)! CO bets $18.',
          raiseSize: 54,
          goodActions: ['raise', 'call'],
          goodIntent: 'bluff',
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Crushing combo draw! With 15 outs you are actually a mathematical favorite over AK and can semi-bluff check-raise or call.',
          feedbackBad: 'Never fold a 15-out Straight + Flush combo draw!',
        },
        turn: {
          facingBet: 0,
          villainActionText: 'Turn Ts completes your Ten-High Straight! BTN folds and CO checks back.',
          betSize: 52,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Value bet your made straight immediately to build a big multiway payday!',
          feedbackBad: 'Do not slow-play a made straight on a two-heart board - bet for value now!',
        },
        river: {
          facingBet: 0,
          villainActionText: 'River 3d bricks safely. Action is on you.',
          betSize: 75,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Great finish! Value betting the made straight maximizes profit.',
          feedbackBad: 'Always value bet your Ten-High Straight on a safe river.',
        },
      },
    },
    {
      id: 'mw-6',
      variantMode: 'multiway',
      seatOrder: SIX_MAX_SEAT_ORDER,
      bigBlind: 4,
      baseBigBlind: 2,
      straddleAmount: 4,
      straddleSeat: 'UTG',
      startingStack: 200,
      title: 'Squeezing Over Multiple Callers In A Straddle Game',
      heroPos: 'BTN',
      villainId: 'sam',
      villainPos: 'HJ',
      buttonPos: 'BTN',
      activeVillains: [
        { id: 'pete', pos: 'UTG', role: 'UTG $4 Straddle' },
        { id: 'sam', pos: 'HJ', role: 'Opener ($14)' },
        { id: 'mike', pos: 'CO', role: 'Cold Caller ($14)' },
      ],
      hero: [
        { rank: 'A', suit: 'h' },
        { rank: 'K', suit: 'd' },
      ],
      villain: [
        { rank: 'Q', suit: 's' },
        { rank: 'Q', suit: 'c' },
      ],
      board: [
        { rank: 'A', suit: 'c' },
        { rank: '7', suit: 'd' },
        { rank: '3', suit: 's' },
        { rank: '9', suit: 'h' },
        { rank: '4', suit: 'c' },
      ],
      processOverResultsNote: null,
      streets: {
        preflop: {
          pot: 35,
          facingBet: 14,
          villainActionText:
            'UTG posts $4 straddle. Solid Sam opens $14 in HJ and Maniac Mike cold-calls $14 in CO. You hold AKo on the Button.',
          raiseSize: 48,
          goodActions: ['raise'],
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Textbook Button squeeze! Raise to $48 to isolate dead money and avoid playing AKo 4-ways.',
          feedbackBad:
            'Never flat-call AKo in a multiway straddle pot - squeeze big to take the lead and punish cold callers.',
        },
        flop: {
          facingBet: 0,
          villainActionText: 'CO folds, Sam calls ($117 pot, SPR 1.3!). Flop Ac-7d-3s rainbow. Sam checks.',
          betSize: 40,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Smooth small value bet at SPR 1.3! Keeps Pocket Queens and Kings paying off.',
          feedbackBad: 'Bet Top Pair Top Kicker immediately in a squeezed 3-bet pot.',
        },
        turn: {
          facingBet: 0,
          villainActionText: 'Turn 9h. Solid Sam checks again.',
          betSize: 70,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Great turn value! With SPR near 1, commit cleanly with Top Pair Top Kicker.',
          feedbackBad: 'Bet for value on the turn - do not let underpairs see a free river.',
        },
        river: {
          facingBet: 0,
          villainActionText: 'River 4c. Solid Sam checks his remaining chips.',
          betSize: 42,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Clean squeeze-to-stack-off line! Ace-King scoops over Pocket Queens.',
          feedbackBad: 'Always value bet your remaining stack with Top Pair Top Kicker here.',
        },
      },
    },
  ];
}

// ============================================================================
// MODE C: 4-CARD PLO LIVE TABLE - 6 AUTHENTIC OMAHA HANDS
// ============================================================================

export function buildPloLiveTableHands() {
  return [
    {
      id: 'plo-1',
      variantMode: 'plo',
      isPlo: true,
      seatOrder: SIX_MAX_SEAT_ORDER,
      bigBlind: 2,
      startingStack: 200,
      title: 'The Classic 1-Card Flush Illusion Trap (Must Use Exactly 2!)',
      heroPos: 'BTN',
      villainId: 'sam',
      villainPos: 'BB',
      buttonPos: 'BTN',
      hero: [
        { rank: 'A', suit: 'h' },
        { rank: 'K', suit: 'd' },
        { rank: 'Q', suit: 'c' },
        { rank: 'T', suit: 's' },
      ],
      villain: [
        { rank: '9', suit: 'h' },
        { rank: '6', suit: 'h' },
        { rank: '5', suit: 's' },
        { rank: '5', suit: 'd' },
      ],
      board: [
        { rank: 'K', suit: 'h' },
        { rank: 'J', suit: 'h' },
        { rank: '8', suit: 'h' },
        { rank: '4', suit: 'h' },
        { rank: '2', suit: 'c' },
      ],
      ploTwoCardHint: {
        holeCardsText: 'Kd + Qc (or Ah + Kd)',
        boardCardsText: 'Kh + Jh + 8h (No Flush!)',
        summary:
          'You only hold ONE heart (Ah). Because PLO forces you to use EXACTLY 2 hole cards + 3 board cards, you have ZERO flush - only One Pair of Kings!',
        trapWarning:
          '1-Card Flush Illusion Trap: Ah alone CANNOT make a flush on a 4-heart board in PLO!',
      },
      processOverResultsNote: null,
      streets: {
        preflop: {
          pot: 3,
          facingBet: 2,
          villainActionText:
            '4-Card PLO ($1/$2). Folded to you on the Button with Broadway wrap Ah-Kd-Qc-Ts.',
          raiseSize: 7,
          goodActions: ['raise'],
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Great Pot-Limit open to $7 on the Button with connected 4-card Broadways!',
          feedbackBad: 'Open-raise connected Broadway hands like AKQT from the Button in PLO.',
        },
        flop: {
          facingBet: 0,
          villainActionText:
            'Flop falls monotone Kh-Jh-8h. You hold Ah (Ace of Hearts blocker) + Top Pair Kings, NOT a flush.',
          betSize: 8,
          goodActions: ['check'],
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Smart PLO check-back! You hold the Ah blocker, NOT a flush, because you only have ONE heart in hand.',
          feedbackBad:
            'Careful! You only have ONE heart (Ah). In PLO you must use TWO hearts from your hand to make a flush.',
        },
        turn: {
          facingBet: 14,
          villainActionText:
            'Turn is 4h (FOUR hearts on board!). Solid Sam leads Pot ($14). Remember: you only have ONE heart!',
          raiseSize: 42,
          goodActions: ['fold'],
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Hall-of-Fame PLO discipline! You spotted the 1-Card Flush Illusion: Ah + 4 hearts on board is ONLY One Pair of Kings in PLO!',
          feedbackBad:
            'TRAP ALERT! In PLO you MUST use 2 hole cards. Holding only Ah means you have NO flush - Sam holds 9h-6h for a real made flush!',
        },
        river: {
          facingBet: 36,
          villainActionText: 'River 2c. Solid Sam pots $36 with his made heart flush.',
          raiseSize: 108,
          goodActions: ['fold'],
          villainResponseOnAggro: 'call',
          feedbackGood: 'Good river fold! One pair of Kings cannot beat a made 2-card heart flush.',
          feedbackBad:
            'Never call off thinking Ah makes the Nut Flush in PLO - you MUST hold TWO hearts in your 4-card hand.',
        },
      },
    },
    {
      id: 'plo-2',
      variantMode: 'plo',
      isPlo: true,
      seatOrder: SIX_MAX_SEAT_ORDER,
      bigBlind: 2,
      startingStack: 200,
      title: 'Double-Suited Aces & Pot-Limit Value Sizing',
      heroPos: 'CO',
      villainId: 'pete',
      villainPos: 'BB',
      buttonPos: 'BTN',
      hero: [
        { rank: 'A', suit: 's' },
        { rank: 'A', suit: 'd' },
        { rank: 'K', suit: 's' },
        { rank: 'J', suit: 'd' },
      ],
      villain: [
        { rank: 'Q', suit: 'h' },
        { rank: 'T', suit: 'c' },
        { rank: '9', suit: 's' },
        { rank: '8', suit: 's' },
      ],
      board: [
        { rank: 'Q', suit: 's' },
        { rank: '7', suit: 's' },
        { rank: '2', suit: 'd' },
        { rank: '4', suit: 's' },
        { rank: '3', suit: 'c' },
      ],
      ploTwoCardHint: {
        holeCardsText: 'As + Ks (Two Spades!)',
        boardCardsText: 'Qs + 7s + 4s',
        summary:
          'You hold TWO spades (As + Ks) plus 3 spades on the board (Qs-7s-4s) for a true Nut Flush in PLO!',
        trapWarning: null,
      },
      processOverResultsNote: null,
      streets: {
        preflop: {
          pot: 3,
          facingBet: 2,
          villainActionText:
            'You pick up premium double-suited Pocket Aces (As-Ad-Ks-Jd) in the Cutoff!',
          raiseSize: 7,
          goodActions: ['raise'],
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Pot it preflop! Double-suited AA-KJ is a top 1% PLO starting hand with Nut Flush potential in two suits.',
          feedbackBad: 'Always pot-raise double-suited Aces in PLO to build value immediately.',
        },
        flop: {
          facingBet: 0,
          villainActionText:
            'Flop Qs-7s-2d gives you Overpair Aces PLUS the true 2-card Nut Flush Draw (As-Ks)! Pete checks.',
          betSize: 10,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Strong Half-Pot to Pot value bet! You have Aces plus the Nut Spade redraw using As-Ks.',
          feedbackBad: 'Bet firmly for value and protection with AA + Nut Flush Draw!',
        },
        turn: {
          facingBet: 0,
          villainActionText: 'Turn 4s completes your true 2-card Nut Flush (As-Ks + Qs-7s-4s)! Pete checks.',
          betSize: 28,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Big Pot-Limit value bet! Calling stations in PLO pay off smaller flushes like 9s-8s relentlessly.',
          feedbackBad: 'Never slow-play the Nut Flush in PLO - build the pot before the board pairs!',
        },
        river: {
          facingBet: 0,
          villainActionText: 'River 3c (unpaired board - your Nut Flush is unbeatable!). Pete checks.',
          betSize: 75,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Pot-sized river value scoops huge against Passive Pete lower 9-high flush!',
          feedbackBad: 'Bet Pot on an unpaired river with the Nut Flush against a Calling Station.',
        },
      },
    },
    {
      id: 'plo-3',
      variantMode: 'plo',
      isPlo: true,
      seatOrder: SIX_MAX_SEAT_ORDER,
      bigBlind: 2,
      startingStack: 200,
      title: 'The 13-Out PLO Wrap Straight Monster',
      heroPos: 'BTN',
      villainId: 'mike',
      villainPos: 'CO',
      buttonPos: 'BTN',
      hero: [
        { rank: 'Q', suit: 'h' },
        { rank: 'J', suit: 'd' },
        { rank: '8', suit: 'c' },
        { rank: '7', suit: 's' },
      ],
      villain: [
        { rank: 'A', suit: 's' },
        { rank: 'A', suit: 'c' },
        { rank: 'K', suit: 'h' },
        { rank: '4', suit: 'd' },
      ],
      board: [
        { rank: 'T', suit: 'c' },
        { rank: '9', suit: 's' },
        { rank: '3', suit: 'h' },
        { rank: 'K', suit: 'd' },
        { rank: '2', suit: 'c' },
      ],
      ploTwoCardHint: {
        holeCardsText: 'Qh + Jd',
        boardCardsText: 'Kd + Tc + 9s',
        summary:
          'On T-9-3 flop, Q-J-8-7 wraps around BOTH ends (any K, Q, J, 8, or 7 makes a straight!). On the Kd turn, Qh + Jd + Kd-Tc-9s makes the Nut King-High Straight!',
        trapWarning: null,
      },
      processOverResultsNote: null,
      streets: {
        preflop: {
          pot: 10,
          facingBet: 7,
          villainActionText:
            'Maniac Mike pots to $7 from CO. You hold connected wrap hand Q-J-8-7 on the Button.',
          raiseSize: 24,
          goodActions: ['call'],
          villainResponseOnAggro: 'call',
          feedbackGood: 'Great call in position! Rundown wraps play super smoothly on the Button.',
          feedbackBad: 'Call in position with connected Q-J-8-7 to flop huge straight wraps.',
        },
        flop: {
          facingBet: 12,
          villainActionText:
            'Flop Tc-9s-3h rainbow! Your Q-J-8-7 has a massive 13-out Nut Wrap straight draw! Mike bets $12.',
          raiseSize: 48,
          goodActions: ['raise', 'call'],
          goodIntent: 'bluff',
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Awesome PLO wrap play! With 13+ clean straight outs, you crush naked AA in equity.',
          feedbackBad: 'Never fold a monster 13-out Nut Wrap in PLO - call or Pot-raise!',
        },
        turn: {
          facingBet: 24,
          villainActionText:
            'Turn Kd! Your Qh + Jd + Kd-Tc-9s makes the Nut Straight! Maniac Mike barrels $24.',
          raiseSize: 90,
          goodActions: ['raise'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Pot-raise the Nut Straight! Charge AA and sets maximum value while the board is unpaired.',
          feedbackBad: 'Raise for value on the turn with the Nut Straight against Maniac Mike!',
        },
        river: {
          facingBet: 0,
          villainActionText: 'River 2c bricks cleanly. Maniac Mike checks.',
          betSize: 70,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Clean Nut Straight value bet! Aces pay off and your wrap scoops.',
          feedbackBad: 'Always value bet the Nut Straight on an unpaired river.',
        },
      },
    },
    {
      id: 'plo-4',
      variantMode: 'plo',
      isPlo: true,
      seatOrder: SIX_MAX_SEAT_ORDER,
      bigBlind: 2,
      startingStack: 200,
      title: 'Why Naked Top Pair Folds Quickly On Wet PLO Boards',
      heroPos: 'HJ',
      villainId: 'tina',
      villainPos: 'BTN',
      buttonPos: 'BTN',
      hero: [
        { rank: 'A', suit: 'c' },
        { rank: 'Q', suit: 'd' },
        { rank: '5', suit: 'h' },
        { rank: '3', suit: 's' },
      ],
      villain: [
        { rank: 'Q', suit: 's' },
        { rank: 'Q', suit: 'h' },
        { rank: 'J', suit: 's' },
        { rank: 'T', suit: 's' },
      ],
      board: [
        { rank: 'Q', suit: 'c' },
        { rank: 'J', suit: 'c' },
        { rank: '9', suit: 'd' },
        { rank: '8', suit: 'h' },
        { rank: '4', suit: 'c' },
      ],
      ploTwoCardHint: {
        holeCardsText: 'Ac + Qd',
        boardCardsText: 'Qc + Jc + 9d',
        summary:
          'Ac + Qd only gives you One Pair of Queens with ZERO redraws. In PLO, naked Top Pair is a weak bluff-catcher against Sets, Two Pair, and Wraps.',
        trapWarning: 'PLO Truth: One Pair is rarely strong enough to stack off in 4-card Omaha!',
      },
      processOverResultsNote: null,
      streets: {
        preflop: {
          pot: 3,
          facingBet: 2,
          villainActionText:
            'You are in HJ in 4-Card PLO with disconnected rainbow danglers Ac-Qd-5h-3s.',
          raiseSize: 7,
          goodActions: ['fold'],
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Smart PLO preflop fold! Unconnected, unsuited hands with two danglers (5-3) get crushed in PLO.',
          feedbackBad:
            'In PLO, all 4 cards should work together. Ac-Qd-5h-3s has two dead danglers and zero flush potential.',
        },
        flop: {
          facingBet: 12,
          villainActionText:
            'Flop Qc-Jc-9d is ultra-wet. Tight Tina pots $12 from the Button against your naked Top Pair Qd.',
          raiseSize: 42,
          goodActions: ['fold'],
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Disciplined PLO fold! Naked Top Pair with zero redraws is drawing almost dead against Tight Tina Sets and Wraps.',
          feedbackBad:
            'Holdem instincts hurt in PLO! Never call Pot with naked One Pair on Q-J-9 against a tight player.',
        },
        turn: {
          facingBet: 28,
          villainActionText: 'Turn 8h completes multiple straights. Tight Tina bets Pot ($28).',
          raiseSize: 96,
          goodActions: ['fold'],
          villainResponseOnAggro: 'call',
          feedbackGood: 'Easy turn fold against a completed straight/set board.',
          feedbackBad: 'Naked Top Pair is crushed by Top Set QQ and straights here.',
        },
        river: {
          facingBet: 48,
          villainActionText: 'River 4c completes clubs too. Tight Tina bets $48.',
          raiseSize: 120,
          goodActions: ['fold'],
          villainResponseOnAggro: 'call',
          feedbackGood: 'Good fold preserving your stack.',
          feedbackBad: 'Never hero-call naked Top Pair on a straight + flush PLO river.',
        },
      },
    },
    {
      id: 'plo-5',
      variantMode: 'plo',
      isPlo: true,
      seatOrder: SIX_MAX_SEAT_ORDER,
      bigBlind: 2,
      startingStack: 200,
      title: 'Top Set & Full House Upgrade On A Paired PLO Turn',
      heroPos: 'BTN',
      villainId: 'pete',
      villainPos: 'BB',
      buttonPos: 'BTN',
      hero: [
        { rank: 'K', suit: 's' },
        { rank: 'K', suit: 'd' },
        { rank: 'J', suit: 'c' },
        { rank: 'T', suit: 'h' },
      ],
      villain: [
        { rank: '9', suit: 'c' },
        { rank: '8', suit: 'c' },
        { rank: '7', suit: 'd' },
        { rank: '6', suit: 's' },
      ],
      board: [
        { rank: 'K', suit: 'c' },
        { rank: '8', suit: 'h' },
        { rank: '4', suit: 's' },
        { rank: '8', suit: 'd' },
        { rank: '2', suit: 'h' },
      ],
      ploTwoCardHint: {
        holeCardsText: 'Ks + Kd',
        boardCardsText: 'Kc + 8h + 8d',
        summary:
          'Ks + Kd combined with Kc-8h-8d gives you the Nut Full House (Kings Full Of Eights) using exactly 2 hole cards!',
        trapWarning: null,
      },
      processOverResultsNote: null,
      streets: {
        preflop: {
          pot: 3,
          facingBet: 2,
          villainActionText: 'Folded to you on the Button in PLO with big pair + Broadways Ks-Kd-Jc-Th.',
          raiseSize: 7,
          goodActions: ['raise'],
          villainResponseOnAggro: 'call',
          feedbackGood: 'Strong Button Pot open with connected Pocket Kings!',
          feedbackBad: 'Always pot-raise Pocket Kings with J-T side cards on the Button.',
        },
        flop: {
          facingBet: 0,
          villainActionText: 'Flop Kc-8h-4s gives you Top Set of Kings! Passive Pete checks.',
          betSize: 10,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Strong value bet with Top Set! Build the pot right away.',
          feedbackBad: 'Never slow-play Top Set in PLO - charge draws and lower sets immediately.',
        },
        turn: {
          facingBet: 0,
          villainActionText:
            'Turn 8d pairs the board, upgrading your Top Set to Kings Full Of Eights (Nut Boat)! Pete checks.',
          betSize: 28,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Big value bet! Pete holds trips 8s (9-8-7-6) and will happily pay you off.',
          feedbackBad: 'Bet big for value with the Nut Full House against Passive Pete!',
        },
        river: {
          facingBet: 0,
          villainActionText: 'River 2h. Passive Pete checks to your Nut Full House.',
          betSize: 72,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Pot-sized value scoops against Pete Trips Eights!',
          feedbackBad: 'Never check back the Nut Full House on the river.',
        },
      },
    },
    {
      id: 'plo-6',
      variantMode: 'plo',
      isPlo: true,
      seatOrder: SIX_MAX_SEAT_ORDER,
      bigBlind: 2,
      startingStack: 200,
      title: 'The 1-Card Straight Illusion Trap (Ah On K-Q-J-T Board!)',
      heroPos: 'CO',
      villainId: 'sam',
      villainPos: 'BTN',
      buttonPos: 'BTN',
      hero: [
        { rank: 'A', suit: 'h' },
        { rank: '8', suit: 'd' },
        { rank: '6', suit: 'c' },
        { rank: '2', suit: 'h' },
      ],
      villain: [
        { rank: 'A', suit: 's' },
        { rank: 'K', suit: 'd' },
        { rank: '9', suit: 'c' },
        { rank: '5', suit: 'h' },
      ],
      board: [
        { rank: 'K', suit: 'h' },
        { rank: 'Q', suit: 's' },
        { rank: 'J', suit: 'd' },
        { rank: 'T', suit: 'c' },
        { rank: '3', suit: 's' },
      ],
      ploTwoCardHint: {
        holeCardsText: 'Ah + 8d (Cannot Play 1 Hole Card + 4 Board Cards!)',
        boardCardsText: 'Kh + Qs + Jd -> ONLY Ace High, NOT A Straight!',
        summary:
          'HOLDEM TRAP! In Holdem, Ah on K-Q-J-T makes the Nut Straight. In PLO you MUST use 2 hole cards + 3 board cards, so Ah-8d-6c-2h ONLY makes Ace High!',
        trapWarning:
          '1-Card Straight Illusion: Ah alone CANNOT combine with all four K-Q-J-T board cards! Your legal PLO hand is ONLY Ace High (crushed by Sam As+Kd Straight)!',
      },
      processOverResultsNote: null,
      streets: {
        preflop: {
          pot: 3,
          facingBet: 2,
          villainActionText:
            'You sit in the Cutoff in 4-Card PLO with disconnected single-suited hand Ah-8d-6c-2h.',
          raiseSize: 7,
          goodActions: ['fold'],
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Disciplined PLO preflop fold! Disconnected hands with weak side cards (A-8-6-2) make dominated one-card illusions postflop.',
          feedbackBad:
            'In PLO, avoid opening disconnected single-Ace danglers like Ah-8d-6c-2h from the Cutoff.',
        },
        flop: {
          facingBet: 0,
          villainActionText:
            'Flop Kh-Qs-Jd! You hold Ah in hand. WAIT - in PLO you need TWO connecting cards to complete a straight on a 4-straight turn.',
          betSize: 8,
          goodActions: ['check'],
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Smart check! Without a second Broadway card like K, Q, J, or T in your hand, you cannot even make a Broadway straight if a Ten falls!',
          feedbackBad:
            'Careful! With Ah-8d-6c-2h on K-Q-J, you hold ZERO straight draw in PLO because a Ten on the turn still leaves you with only ONE hole card (Ah) connecting!',
        },
        turn: {
          facingBet: 14,
          villainActionText:
            'Turn Tc puts K-Q-J-T on board! Solid Sam bets Pot ($14). WAIT - does your Ah make a Broadway Straight in PLO?',
          raiseSize: 42,
          goodActions: ['fold'],
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Elite PLO rule mastery! You spotted the 1-Card Straight Illusion: Ah + 8d + K-Q-J is ONLY Ace High in PLO! Sam holds As+Kd + Q-J-T for the real Nut Straight!',
          feedbackBad:
            'TRAP ALERT! You do NOT have a straight in PLO! You MUST use 2 hole cards + 3 board cards - Ah alone only gives you Ace High against Sam real As+Kd Broadway Straight!',
        },
        river: {
          facingBet: 32,
          villainActionText: 'River 3s. Solid Sam fires $32 with his true 2-card Broadway Straight (As+Kd).',
          raiseSize: 96,
          goodActions: ['fold'],
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Disciplined fold! Remembering the strict 2-hole-card rule just saved your entire stack.',
          feedbackBad:
            'You ONLY hold Ace High in PLO - Sam As + Kd + Q-J-T makes the true Ace-High Broadway Straight!',
        },
      },
    },
  ];
}

// ============================================================================
// MODE D: MTT BUBBLE PRESSURE (8-15 BB) - 6 AUTHENTIC ICM SPOTS
// ============================================================================

export function buildMttBubbleHands() {
  return [
    {
      id: 'bub-1',
      variantMode: 'bubble',
      isMttBubble: true,
      seatOrder: SIX_MAX_SEAT_ORDER,
      bigBlind: 1000,
      smallBlind: 500,
      anteBb: 1,
      anteAmount: 1000,
      blindLevelLabel: 'Level 9 · 500/1000 Ante 1000',
      bubbleStatus: '13 Left · 12 Paid · Stone Bubble',
      heroStackBb: 10,
      startingStack: 10000,
      villainStackBb: 42,
      villainStartingStack: 42000,
      title: '10 BB Button Push On The Stone Bubble (A7s)',
      heroPos: 'BTN',
      villainId: 'tina',
      villainPos: 'BB',
      buttonPos: 'BTN',
      icmVerdict:
        'ICM PUSH (+EV): With 10 BB on the Button and 2.5 BB already in the pot (SB + BB + BB Ante), shoving A7s wins the dead chips outright over 70% of the time!',
      hero: [
        { rank: 'A', suit: 's' },
        { rank: '7', suit: 's' },
      ],
      villain: [
        { rank: 'K', suit: 'c' },
        { rank: '9', suit: 'd' },
      ],
      board: [
        { rank: 'A', suit: 'h' },
        { rank: '8', suit: 'c' },
        { rank: '3', suit: 's' },
        { rank: '5', suit: 'd' },
        { rank: '2', suit: 'c' },
      ],
      processOverResultsNote: null,
      streets: {
        preflop: {
          pot: 2500,
          facingBet: 1000,
          villainActionText:
            'Stone Bubble (13 Left, 12 Paid)! Level 9 (500/1000 Ante 1000). Folded to your 10 BB stack on the Button with A7s.',
          raiseSize: 10000,
          goodActions: ['raise'],
          villainResponseOnAggro: 'fold',
          feedbackGood:
            'Textbook 10 BB ICM Button shove! Picking up 2.5 BB of uncontested blinds + ante boosts your stack by 25% instantly.',
          feedbackBad:
            'With 10 BB on the Button, never min-raise/fold or limp A7s - jam all-in to maximize fold equity against Tight Tina!',
        },
        flop: {
          facingBet: 0,
          villainActionText: 'Flop Ah-8c-3s gives you Top Pair Ace.',
          betSize: 4000,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Value bet Top Pair on an Ace-high flop.',
          feedbackBad: 'Bet Top Pair for value.',
        },
        turn: {
          facingBet: 0,
          villainActionText: 'Turn 5d. Villain checks.',
          betSize: 5000,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Strong turn value.',
          feedbackBad: 'Bet for value with Top Pair.',
        },
        river: {
          facingBet: 0,
          villainActionText: 'River 2c. Villain checks.',
          betSize: 5000,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Clean value finish!',
          feedbackBad: 'Bet Top Pair for value.',
        },
      },
    },
    {
      id: 'bub-2',
      variantMode: 'bubble',
      isMttBubble: true,
      seatOrder: SIX_MAX_SEAT_ORDER,
      bigBlind: 1000,
      smallBlind: 500,
      anteBb: 1,
      anteAmount: 1000,
      blindLevelLabel: 'Level 9 · 500/1000 Ante 1000',
      bubbleStatus: '13 Left · 12 Paid · Stone Bubble',
      heroStackBb: 14,
      startingStack: 14000,
      villainStackBb: 48,
      villainStartingStack: 48000,
      title: 'ICM Survival Fold: Folding AJo To A Big-Stack UTG Shove On The Bubble',
      heroPos: 'BB',
      villainId: 'sam',
      villainPos: 'UTG',
      buttonPos: 'BTN',
      icmVerdict:
        'ICM FOLD (+$EV): Even though AJo looks pretty, calling off your 14 BB tournament life on the Stone Bubble against a tight UTG jam is a massive ICM mistake when two 4 BB short stacks sit at the other table!',
      hero: [
        { rank: 'A', suit: 'd' },
        { rank: 'J', suit: 'c' },
      ],
      villain: [
        { rank: 'A', suit: 's' },
        { rank: 'Q', suit: 's' },
      ],
      board: [
        { rank: 'Q', suit: 'd' },
        { rank: '9', suit: 'h' },
        { rank: '4', suit: 'c' },
        { rank: '2', suit: 's' },
        { rank: '6', suit: 'd' },
      ],
      processOverResultsNote: null,
      streets: {
        preflop: {
          pot: 16500,
          facingBet: 13000,
          villainActionText:
            'Stone Bubble (13 Left · 12 Paid)! Solid Sam (48 BB Chip Leader) jams all-in from UTG putting your 14 BB stack at risk. You hold AJo in the BB.',
          raiseSize: 14000,
          goodActions: ['fold'],
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Pro-level ICM fold! On the Stone Bubble, chips lost hurt far more than chips won - folding dominated AJo locks up your cash.',
          feedbackBad:
            'ICM Leak! Calling off your tournament life with AJo vs a UTG jam on the Stone Bubble busts you directly into AQ, AK, and pairs.',
        },
        flop: {
          facingBet: 0,
          villainActionText: 'Runout flop Qd-9h-4c.',
          betSize: 1000,
          goodActions: ['check'],
          villainResponseOnAggro: 'call',
          feedbackGood: 'All-in runout.',
          feedbackBad: 'Check runout.',
        },
        turn: {
          facingBet: 0,
          villainActionText: 'Runout turn 2s.',
          betSize: 1000,
          goodActions: ['check'],
          villainResponseOnAggro: 'call',
          feedbackGood: 'All-in runout.',
          feedbackBad: 'Check runout.',
        },
        river: {
          facingBet: 0,
          villainActionText: 'Runout river 6d.',
          betSize: 1000,
          goodActions: ['check'],
          villainResponseOnAggro: 'call',
          feedbackGood: 'Sam AQ holds cleanly.',
          feedbackBad: 'Sam AQ wins the runout.',
        },
      },
    },
    {
      id: 'bub-3',
      variantMode: 'bubble',
      isMttBubble: true,
      seatOrder: SIX_MAX_SEAT_ORDER,
      bigBlind: 1000,
      smallBlind: 500,
      anteBb: 1,
      anteAmount: 1000,
      blindLevelLabel: 'Level 10 · 600/1200 Ante 1200',
      bubbleStatus: '13 Left · 12 Paid · Stone Bubble',
      heroStackBb: 8,
      startingStack: 8000,
      villainStackBb: 26,
      villainStartingStack: 26000,
      title: '8 BB Danger Zone Shove: KTs From The Cutoff',
      heroPos: 'CO',
      villainId: 'pete',
      villainPos: 'BB',
      buttonPos: 'BTN',
      icmVerdict:
        'ICM PUSH (+EV): At 8 BB your stack bleeds out within 1 orbit if you wait for Aces. Shoving KTs from the Cutoff forces tight middle stacks to fold 75%+ of hands!',
      hero: [
        { rank: 'K', suit: 'h' },
        { rank: 'T', suit: 'h' },
      ],
      villain: [
        { rank: 'Q', suit: 'c' },
        { rank: '8', suit: 'd' },
      ],
      board: [
        { rank: 'K', suit: 's' },
        { rank: '6', suit: 'h' },
        { rank: '2', suit: 'c' },
        { rank: 'J', suit: 'd' },
        { rank: '4', suit: 's' },
      ],
      processOverResultsNote: null,
      streets: {
        preflop: {
          pot: 2500,
          facingBet: 1000,
          villainActionText:
            'Down to 8 BB in the Cutoff on the Stone Bubble! Pot holds 2.5 BB of blinds + ante. Folded to your KTs.',
          raiseSize: 8000,
          goodActions: ['raise'],
          villainResponseOnAggro: 'fold',
          feedbackGood:
            'Fearless 8 BB push! Suited Broadways have live equity when called and huge fold equity over the bubble.',
          feedbackBad:
            'Folding KTs at 8 BB in the Cutoff lets the blinds and ante blind you down to 4 BB with zero fold equity left!',
        },
        flop: {
          facingBet: 0,
          villainActionText: 'Flop Ks-6h-2c.',
          betSize: 2000,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Value bet Top Pair.',
          feedbackBad: 'Bet Top Pair.',
        },
        turn: {
          facingBet: 0,
          villainActionText: 'Turn Jd.',
          betSize: 2000,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Keep betting Top Pair.',
          feedbackBad: 'Bet Top Pair.',
        },
        river: {
          facingBet: 0,
          villainActionText: 'River 4s.',
          betSize: 2000,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Top Pair wins!',
          feedbackBad: 'Bet Top Pair.',
        },
      },
    },
    {
      id: 'bub-4',
      variantMode: 'bubble',
      isMttBubble: true,
      seatOrder: SIX_MAX_SEAT_ORDER,
      bigBlind: 1000,
      smallBlind: 500,
      anteBb: 1,
      anteAmount: 1000,
      blindLevelLabel: 'Level 9 · 500/1000 Ante 1000',
      bubbleStatus: '13 Left · 12 Paid · Stone Bubble',
      heroStackBb: 12,
      startingStack: 12000,
      villainStackBb: 35,
      villainStartingStack: 35000,
      title: '12 BB Small Blind vs Big Blind: Shoving Pocket Sevens',
      heroPos: 'SB',
      villainId: 'tina',
      villainPos: 'BB',
      buttonPos: 'BTN',
      icmVerdict:
        'ICM PUSH (+EV): Blind vs. Blind with 12 BB effective, Pocket Sevens is an easy jam against Tight Tina in the BB who must fold almost every unpaired hand under bubble pressure.',
      hero: [
        { rank: '7', suit: 's' },
        { rank: '7', suit: 'c' },
      ],
      villain: [
        { rank: 'A', suit: 'h' },
        { rank: '5', suit: 'd' },
      ],
      board: [
        { rank: '9', suit: 'd' },
        { rank: '4', suit: 'c' },
        { rank: '2', suit: 's' },
        { rank: 'J', suit: 'h' },
        { rank: '3', suit: 'c' },
      ],
      processOverResultsNote: null,
      streets: {
        preflop: {
          pot: 2500,
          facingBet: 500,
          villainActionText:
            'Folded around to you in the Small Blind (12 BB) on the Stone Bubble! Only Tight Tina remains in the Big Blind. You hold 77.',
          raiseSize: 12000,
          goodActions: ['raise'],
          villainResponseOnAggro: 'fold',
          feedbackGood:
            'Clean 12 BB blind-vs-blind shove! Pocket Sevens denies equity to all overcards and wins the 2.5 BB pot immediately.',
          feedbackBad:
            'Never limp 77 at 12 BB into the Big Blind! Shove to put maximum ICM pressure on Tight Tina.',
        },
        flop: {
          facingBet: 0,
          villainActionText: 'Flop 9d-4c-2s.',
          betSize: 3000,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Value bet 77.',
          feedbackBad: 'Bet 77.',
        },
        turn: {
          facingBet: 0,
          villainActionText: 'Turn Jh.',
          betSize: 3000,
          goodActions: ['check'],
          villainResponseOnAggro: 'call',
          feedbackGood: 'Control pot.',
          feedbackBad: 'Check turn.',
        },
        river: {
          facingBet: 0,
          villainActionText: 'River 3c.',
          betSize: 3000,
          goodActions: ['check'],
          villainResponseOnAggro: 'call',
          feedbackGood: '77 wins showdown!',
          feedbackBad: 'Check showdown.',
        },
      },
    },
    {
      id: 'bub-5',
      variantMode: 'bubble',
      isMttBubble: true,
      seatOrder: SIX_MAX_SEAT_ORDER,
      bigBlind: 1000,
      smallBlind: 500,
      anteBb: 1,
      anteAmount: 1000,
      blindLevelLabel: 'Level 9 · 500/1000 Ante 1000',
      bubbleStatus: '13 Left · 12 Paid · Stone Bubble',
      heroStackBb: 15,
      startingStack: 15000,
      villainStackBb: 50,
      villainStartingStack: 50000,
      title: '15 BB Calling Off A Bubble Bully With Pocket Kings',
      heroPos: 'BB',
      villainId: 'mike',
      villainPos: 'BTN',
      buttonPos: 'BTN',
      icmVerdict:
        'ICM SNAP-CALL (+$EV): Even on the Stone Bubble, Pocket Kings is an unstoppable snap-call against a Chip-Leader Maniac Button shove - doubling to 30 BB gives you massive final-table equity!',
      hero: [
        { rank: 'K', suit: 's' },
        { rank: 'K', suit: 'd' },
      ],
      villain: [
        { rank: 'A', suit: 'c' },
        { rank: '8', suit: 'h' },
      ],
      board: [
        { rank: 'Q', suit: 'c' },
        { rank: '9', suit: 's' },
        { rank: '5', suit: 'd' },
        { rank: '3', suit: 'h' },
        { rank: '2', suit: 's' },
      ],
      processOverResultsNote: null,
      streets: {
        preflop: {
          pot: 17500,
          facingBet: 14000,
          villainActionText:
            'Maniac Mike (50 BB Chip Leader) abuses the Stone Bubble by jamming Button for the third hand straight! You look down at Pocket Kings (15 BB) in the BB.',
          raiseSize: 15000,
          goodActions: ['call'],
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Snap-call! Even with max ICM pressure, Pocket Kings crushes a Bubble Bully range and doubles you into contention for 1st place!',
          feedbackBad:
            'Never fold Pocket Kings on the bubble against a Button bully! You are over a 70% favorite to double up cleanly.',
        },
        flop: {
          facingBet: 0,
          villainActionText: 'All-in runout flop Qc-9s-5d - Kings stay way ahead!',
          betSize: 1000,
          goodActions: ['check'],
          villainResponseOnAggro: 'call',
          feedbackGood: 'Safe flop!',
          feedbackBad: 'No Ace on board.',
        },
        turn: {
          facingBet: 0,
          villainActionText: 'Turn 3h - Mike only has 3 Ace outs left.',
          betSize: 1000,
          goodActions: ['check'],
          villainResponseOnAggro: 'call',
          feedbackGood: 'Safe turn!',
          feedbackBad: 'Almost there.',
        },
        river: {
          facingBet: 0,
          villainActionText: 'River 2s! Pocket Kings hold for a huge 31 BB double-up!',
          betSize: 1000,
          goodActions: ['check'],
          villainResponseOnAggro: 'call',
          feedbackGood: 'Huge double-up straight past the bubble!',
          feedbackBad: 'Kings scoop cleanly.',
        },
      },
    },
    {
      id: 'bub-6',
      variantMode: 'bubble',
      isMttBubble: true,
      seatOrder: SIX_MAX_SEAT_ORDER,
      bigBlind: 1000,
      smallBlind: 500,
      anteBb: 1,
      anteAmount: 1000,
      blindLevelLabel: 'Level 10 · 600/1200 Ante 1200',
      bubbleStatus: '13 Left · 12 Paid · Stone Bubble',
      heroStackBb: 11,
      startingStack: 11000,
      villainStackBb: 38,
      villainStartingStack: 38000,
      title: '11 BB UTG Bubble Discipline: Folding KTo Early',
      heroPos: 'UTG',
      villainId: 'sam',
      villainPos: 'BB',
      buttonPos: 'BTN',
      icmVerdict:
        'ICM FOLD (+$EV): From Under The Gun with 5 players still behind you on the Stone Bubble, KTo gets snapped off by dominated Kings and Aces far too often. Wait for late position to jam!',
      hero: [
        { rank: 'K', suit: 'c' },
        { rank: 'T', suit: 'd' },
      ],
      villain: [
        { rank: 'A', suit: 's' },
        { rank: 'K', suit: 'h' },
      ],
      board: [
        { rank: 'K', suit: 's' },
        { rank: '7', suit: 'd' },
        { rank: '4', suit: 'c' },
        { rank: '2', suit: 'h' },
        { rank: '9', suit: 's' },
      ],
      processOverResultsNote: null,
      streets: {
        preflop: {
          pot: 2500,
          facingBet: 1000,
          villainActionText:
            'Stone Bubble (13 Left · 12 Paid). You sit Under The Gun with 11 BB and KTo with 5 stacks behind you.',
          raiseSize: 11000,
          goodActions: ['fold'],
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Disciplined UTG bubble fold! Save your 11 BB fold equity for Cutoff, Button, or Small Blind spots instead of jamming dominated KTo UTG.',
          feedbackBad:
            'Jamming KTo from UTG on the Stone Bubble runs into 5 waking ranges - Solid Sam wakes up with AK in the BB!',
        },
        flop: {
          facingBet: 0,
          villainActionText: 'Runout Ks-7d-4c.',
          betSize: 1000,
          goodActions: ['check'],
          villainResponseOnAggro: 'call',
          feedbackGood: 'Runout.',
          feedbackBad: 'Dominated by AK.',
        },
        turn: {
          facingBet: 0,
          villainActionText: 'Runout 2h.',
          betSize: 1000,
          goodActions: ['check'],
          villainResponseOnAggro: 'call',
          feedbackGood: 'Runout.',
          feedbackBad: 'Dominated by AK.',
        },
        river: {
          facingBet: 0,
          villainActionText: 'Runout 9s - AK eliminates KTo.',
          betSize: 1000,
          goodActions: ['check'],
          villainResponseOnAggro: 'call',
          feedbackGood: 'Lesson locked in.',
          feedbackBad: 'AK wins cleanly.',
        },
      },
    },
  ];
}

// ============================================================================
// MODE E: MIN-RAISE & ONE-CHIP LIVE RULES - 6 INTERACTIVE FELT RULINGS
// ============================================================================

export function buildLiveRulesFeltHands() {
  return [
    {
      id: 'rul-1',
      variantMode: 'rules',
      isLiveRules: true,
      seatOrder: SIX_MAX_SEAT_ORDER,
      bigBlind: 2,
      startingStack: 200,
      ruleBadge: 'TDA Rule: Legal Min Re-Raise Math',
      ruleReference: 'Min Re-Raise = Last Raise Total + Last Raise Increment ($25 + $15 = $40)',
      title: 'Exact Min Re-Raise Math: $10 Bet -> $25 Raise => $40 Minimum',
      heroPos: 'BTN',
      villainId: 'mike',
      villainPos: 'CO',
      buttonPos: 'BTN',
      hero: [
        { rank: 'A', suit: 's' },
        { rank: 'A', suit: 'h' },
      ],
      villain: [
        { rank: 'Q', suit: 'd' },
        { rank: 'Q', suit: 'c' },
      ],
      board: [
        { rank: 'J', suit: 's' },
        { rank: '8', suit: 'd' },
        { rank: '3', suit: 'c' },
        { rank: '5', suit: 'h' },
        { rank: '2', suit: 's' },
      ],
      processOverResultsNote: null,
      streets: {
        preflop: {
          pot: 38,
          facingBet: 25,
          villainActionText:
            'DEALER RULE CHECK: HJ bet $10 and Maniac Mike raised to $25 (+$15 increment). You hold Pocket Aces on the Button and want the exact LEGAL MINIMUM re-raise total. Which action is legal?',
          raiseSize: 40,
          goodActions: ['raise'],
          customActionLabels: {
            fold: 'Declare $35 (Illegal Short)',
            call: 'Declare $50 (2x Total Only)',
            raise: 'Declare $40 ($25 + $15 Increment)',
          },
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Exact dealer math! $10 to $25 is a $15 raise increment, so the exact legal minimum re-raise is $25 + $15 = $40 (not $35 and you are not forced to double to $50)!',
          feedbackBad:
            'Dealer ruling: Legal minimum re-raise equals the previous bet ($25) plus the previous raise increment ($25 - $10 = $15) = $40!',
        },
        flop: {
          facingBet: 0,
          villainActionText: 'Flop Js-8d-3c rainbow. Mike checks to your Pocket Aces.',
          betSize: 35,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Strong value bet with Pocket Aces after making the legal re-raise!',
          feedbackBad: 'Bet Pocket Aces for value on a dry J-8-3 flop.',
        },
        turn: {
          facingBet: 0,
          villainActionText: 'Turn 5h. Mike checks again.',
          betSize: 55,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Great turn barrel extracting value from Pocket Queens!',
          feedbackBad: 'Keep betting Aces for value.',
        },
        river: {
          facingBet: 0,
          villainActionText: 'River 2s. Mike checks his final chips.',
          betSize: 70,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Aces scoop cleanly against Pocket Queens!',
          feedbackBad: 'Always value bet Aces on a safe river.',
        },
      },
    },
    {
      id: 'rul-2',
      variantMode: 'rules',
      isLiveRules: true,
      seatOrder: SIX_MAX_SEAT_ORDER,
      bigBlind: 2,
      startingStack: 200,
      ruleBadge: 'TDA Rule: One-Chip (Oversized Chip) Rule',
      ruleReference: 'Dropping 1 Oversized Chip Silently Facing A Bet = CALL (Never A Raise)',
      title: 'The Silent $25 Chip Rule: Facing A $6 Open',
      heroPos: 'BTN',
      villainId: 'sam',
      villainPos: 'CO',
      buttonPos: 'BTN',
      hero: [
        { rank: 'K', suit: 's' },
        { rank: 'K', suit: 'c' },
      ],
      villain: [
        { rank: 'A', suit: 'd' },
        { rank: 'Q', suit: 'd' },
      ],
      board: [
        { rank: 'K', suit: 'h' },
        { rank: '7', suit: 'c' },
        { rank: '2', suit: 's' },
        { rank: '9', suit: 'd' },
        { rank: '4', suit: 'h' },
      ],
      processOverResultsNote: null,
      streets: {
        preflop: {
          pot: 9,
          facingBet: 6,
          villainActionText:
            'DEALER RULE CHECK: Solid Sam raises to $6. You hold Pocket Kings and toss a SINGLE green $25 chip across the line WITHOUT saying a word. How does the Dealer rule it?',
          raiseSize: 25,
          goodActions: ['call'],
          customActionLabels: {
            fold: 'Illegal Bet - Chips Returned',
            call: 'Official Ruling: CALL $6 ($19 Change)',
            raise: 'Official Ruling: Raise To $25',
          },
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Exact casino ruling! Dropping ONE oversized chip silently facing a bet is ALWAYS a Call ($6, dealer returns $19 change). To raise to $25, you MUST say "Raise" verbally first!',
          feedbackBad:
            'Rookie casino mistake caught! Under universal live rules, one oversized chip tossed silently facing a bet is ALWAYS ruled a CALL ($6). Always announce "Raise" first!',
        },
        flop: {
          facingBet: 0,
          villainActionText: 'Flop Kh-7c-2s gives you Top Set! Solid Sam checks.',
          betSize: 10,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Value bet your Top Set cleanly!',
          feedbackBad: 'Bet Top Set for value.',
        },
        turn: {
          facingBet: 0,
          villainActionText: 'Turn 9d. Solid Sam checks.',
          betSize: 22,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Keep building the pot with Top Set!',
          feedbackBad: 'Bet Top Set for value on the turn.',
        },
        river: {
          facingBet: 0,
          villainActionText: 'River 4h. Solid Sam checks.',
          betSize: 40,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Clean finish with Top Set of Kings!',
          feedbackBad: 'Bet Top Set on the river.',
        },
      },
    },
    {
      id: 'rul-3',
      variantMode: 'rules',
      isLiveRules: true,
      seatOrder: SIX_MAX_SEAT_ORDER,
      bigBlind: 2,
      startingStack: 200,
      ruleBadge: 'TDA Rule: String Bet & One-Motion Protection',
      ruleReference: 'Always Announce "Raise To $18" Verbally BEFORE Reaching For Chips',
      title: 'Preventing A String-Bet Ruling With Verbal-First Action',
      heroPos: 'CO',
      villainId: 'pete',
      villainPos: 'HJ',
      buttonPos: 'BTN',
      hero: [
        { rank: 'A', suit: 'h' },
        { rank: 'Q', suit: 'h' },
      ],
      villain: [
        { rank: 'K', suit: 'd' },
        { rank: 'J', suit: 'c' },
      ],
      board: [
        { rank: 'A', suit: 'c' },
        { rank: '9', suit: 's' },
        { rank: '4', suit: 'd' },
        { rank: '6', suit: 'h' },
        { rank: '2', suit: 'c' },
      ],
      processOverResultsNote: null,
      streets: {
        preflop: {
          pot: 9,
          facingBet: 6,
          villainActionText:
            'DEALER RULE CHECK: Passive Pete bets $6. You want to raise to $18 with AQs, which requires grabbing two separate stacks from your chips. What guarantees zero String-Bet penalty?',
          raiseSize: 18,
          goodActions: ['raise'],
          customActionLabels: {
            fold: 'Push $6 First, Then Reach Back For $12',
            call: 'Say "I See Your $6 And Raise $12"',
            raise: 'Say "Raise To $18" First, Then Push Chips',
          },
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Textbook casino pro habit! Announcing "Raise to $18" cleanly BEFORE touching chips makes multiple trips to your stack 100% legal and prevents a string-bet call ruling.',
          feedbackBad:
            'String-bet trap! Both pushing $6 first and saying "I see your $6 and..." get ruled a CALL only in real casinos. Always say "Raise to $18" first!',
        },
        flop: {
          facingBet: 0,
          villainActionText: 'Flop Ac-9s-4d rainbow. Passive Pete checks to your Top Pair.',
          betSize: 18,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Value bet Top Pair strong kicker!',
          feedbackBad: 'Bet Top Pair against Passive Pete.',
        },
        turn: {
          facingBet: 0,
          villainActionText: 'Turn 6h. Passive Pete checks.',
          betSize: 32,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Strong turn value!',
          feedbackBad: 'Keep betting Top Pair for value.',
        },
        river: {
          facingBet: 0,
          villainActionText: 'River 2c. Passive Pete checks.',
          betSize: 48,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Three streets of value + zero etiquette violations!',
          feedbackBad: 'Value bet the safe river.',
        },
      },
    },
    {
      id: 'rul-4',
      variantMode: 'rules',
      isLiveRules: true,
      seatOrder: SIX_MAX_SEAT_ORDER,
      bigBlind: 2,
      startingStack: 200,
      ruleBadge: 'TDA Rule: Verbal Declarations Are Binding',
      ruleReference: 'In-Turn Verbal "Call" Or "Raise" Binds You Immediately Before Chips Move',
      title: 'Verbal Is Binding: In-Turn Declarations Lock Action',
      heroPos: 'BTN',
      villainId: 'tina',
      villainPos: 'CO',
      buttonPos: 'BTN',
      hero: [
        { rank: 'J', suit: 's' },
        { rank: 'J', suit: 'h' },
      ],
      villain: [
        { rank: 'T', suit: 'd' },
        { rank: 'T', suit: 'c' },
      ],
      board: [
        { rank: '9', suit: 's' },
        { rank: '5', suit: 'c' },
        { rank: '2', suit: 'd' },
        { rank: '7', suit: 'h' },
        { rank: '3', suit: 's' },
      ],
      processOverResultsNote: null,
      streets: {
        preflop: {
          pot: 12,
          facingBet: 8,
          villainActionText:
            'DEALER RULE CHECK: Tight Tina opens $8. Action is on you. You jokingly say "Raise!" out loud, then try to toss in $8 to just call. What does the Dealer enforce?',
          raiseSize: 16,
          goodActions: ['raise'],
          customActionLabels: {
            fold: 'Chips Override Words - Fold Allowed',
            call: 'Chips Override Words - Call $8 Stands',
            raise: 'Verbal Is Binding - Must Raise At Least To $16',
          },
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Exact live rule! Any clear in-turn verbal declaration ("Call", "Raise", "Fold", "All-In") is immediately binding - never joke-announce actions at a live table.',
          feedbackBad:
            'Verbal in-turn declarations are ALWAYS binding over later chip motion! Saying "Raise" obligates you to make at least a legal min-raise ($16).',
        },
        flop: {
          facingBet: 0,
          villainActionText: 'Flop 9s-5c-2d. Tight Tina checks to your Overpair JJ.',
          betSize: 18,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Clean Overpair value bet!',
          feedbackBad: 'Bet Overpair JJ on 9-5-2.',
        },
        turn: {
          facingBet: 0,
          villainActionText: 'Turn 7h. Tight Tina checks.',
          betSize: 32,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Strong turn value against TT!',
          feedbackBad: 'Keep betting JJ for value.',
        },
        river: {
          facingBet: 0,
          villainActionText: 'River 3s. Tight Tina checks.',
          betSize: 45,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Pocket Jacks scoops over Pocket Tens!',
          feedbackBad: 'Value bet JJ on the safe river.',
        },
      },
    },
    {
      id: 'rul-5',
      variantMode: 'rules',
      isLiveRules: true,
      seatOrder: SIX_MAX_SEAT_ORDER,
      bigBlind: 2,
      startingStack: 200,
      ruleBadge: 'TDA Rule: Acting Out Of Turn & Substantial Action',
      ruleReference: 'Out-Of-Turn Bet Is Released If Action Changes Ahead; Stands If Checked To',
      title: 'Acting Out Of Turn: When Your Chips Come Back vs. Stand',
      heroPos: 'BTN',
      villainId: 'mike',
      villainPos: 'CO',
      buttonPos: 'BTN',
      hero: [
        { rank: 'A', suit: 'd' },
        { rank: 'K', suit: 's' },
      ],
      villain: [
        { rank: '8', suit: 's' },
        { rank: '7', suit: 's' },
      ],
      board: [
        { rank: 'A', suit: 'h' },
        { rank: '6', suit: 'd' },
        { rank: '3', suit: 'c' },
        { rank: '9', suit: 'c' },
        { rank: '2', suit: 'h' },
      ],
      processOverResultsNote: null,
      streets: {
        preflop: {
          pot: 14,
          facingBet: 6,
          villainActionText:
            'DEALER RULE CHECK: On the flop later, imagine you accidentally bet $15 OUT OF TURN, and then CO ahead of you bets $20 (changing action). What happens to your $15 out-of-turn bet?',
          raiseSize: 18,
          goodActions: ['raise'],
          customActionLabels: {
            fold: 'Your $15 Is Dead In The Pot Automatically',
            call: 'You Are Forced To Call $20 Only',
            raise: 'Action Changed - Your $15 Returns & All Options Reopen',
          },
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Spot-on TDA ruling! When action changes ahead of an out-of-turn wager, your bet is returned and all options (Fold, Call, Raise) reopen cleanly. (If CO had checked, your $15 bet would stand!)',
          feedbackBad:
            'Official TDA rule: If action changes ahead of an out-of-turn bet (a bet or raise occurs), the out-of-turn chips come back and all options reopen!',
        },
        flop: {
          facingBet: 0,
          villainActionText: 'Flop Ah-6d-3c rainbow. Wait for Maniac Mike to check in turn - now act!',
          betSize: 16,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Clean in-turn value bet with Top Pair Top Kicker!',
          feedbackBad: 'Bet TPTK for value.',
        },
        turn: {
          facingBet: 0,
          villainActionText: 'Turn 9c. Mike checks in turn.',
          betSize: 30,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Strong turn barrel!',
          feedbackBad: 'Bet Top Pair Top Kicker on the turn.',
        },
        river: {
          facingBet: 0,
          villainActionText: 'River 2h. Mike checks.',
          betSize: 45,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'AK scoops cleanly!',
          feedbackBad: 'Value bet the river.',
        },
      },
    },
    {
      id: 'rul-6',
      variantMode: 'rules',
      isLiveRules: true,
      seatOrder: SIX_MAX_SEAT_ORDER,
      bigBlind: 2,
      startingStack: 200,
      ruleBadge: 'TDA Rule: Cards Speak & Show One, Show All',
      ruleReference: 'Tabled Cards Always Speak; Never Muck At Showdown Until Dealer Awards Pot',
      title: 'Cards Speak & Show One, Show All At Showdown',
      heroPos: 'BTN',
      villainId: 'pete',
      villainPos: 'BB',
      buttonPos: 'BTN',
      hero: [
        { rank: 'A', suit: 'c' },
        { rank: '5', suit: 'c' },
      ],
      villain: [
        { rank: 'K', suit: 'd' },
        { rank: 'Q', suit: 's' },
      ],
      board: [
        { rank: '4', suit: 'h' },
        { rank: '3', suit: 'd' },
        { rank: '2', suit: 's' },
        { rank: 'K', suit: 'h' },
        { rank: '9', suit: 'c' },
      ],
      processOverResultsNote: null,
      streets: {
        preflop: {
          pot: 3,
          facingBet: 2,
          villainActionText: 'Button open with A5s against Passive Pete in the Big Blind.',
          raiseSize: 6,
          goodActions: ['raise'],
          villainResponseOnAggro: 'call',
          feedbackGood: 'Good Button open with A5s!',
          feedbackBad: 'Raise A5s from the Button.',
        },
        flop: {
          facingBet: 0,
          villainActionText: 'Flop 4h-3d-2s! You flopped a Wheel Straight (A-2-3-4-5)! Pete checks.',
          betSize: 8,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Value bet your flopped Wheel Straight!',
          feedbackBad: 'Bet your Wheel Straight for value immediately.',
        },
        turn: {
          facingBet: 0,
          villainActionText: 'Turn Kh pairs Pete! He checks to your Wheel Straight.',
          betSize: 18,
          goodActions: ['bet'],
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood: 'Big turn value against Top Pair Kings!',
          feedbackBad: 'Keep betting your Wheel Straight.',
        },
        river: {
          facingBet: 0,
          villainActionText:
            'DEALER RULE CHECK: River 9c. At showdown you table both cards face-up and accidentally say "Ace High" forgetting your A-2-3-4-5 Wheel Straight. What happens?',
          betSize: 32,
          goodActions: ['bet'],
          customActionLabels: {
            fold: 'Verbal Misread Loses The Pot',
            call: 'Only Show 1 Card To Hide Your Hand',
            bet: 'Table Both Cards - Cards Speak Wins Pot ($32)',
          },
          goodIntent: 'value',
          villainResponseOnAggro: 'call',
          feedbackGood:
            'Golden casino law: CARDS SPEAK! Always table BOTH cards face-up at showdown (never muck early and never flash just 1 card) - the Dealer reads your A-2-3-4-5 Wheel Straight and awards you the pot!',
          feedbackBad:
            'Remember: Cards Speak! Even if you misread your own hand, tabling BOTH cards face-up lets the dealer award your winning Wheel Straight!',
        },
      },
    },
  ];
}

export function buildHandsForVariantMode(variantId) {
  switch (variantId) {
    case 'nine_max':
      return buildNineMaxLiveHands();
    case 'multiway':
      return buildMultiwayStraddleHands();
    case 'plo':
      return buildPloLiveTableHands();
    case 'bubble':
      return buildMttBubbleHands();
    case 'rules':
      return buildLiveRulesFeltHands();
    default:
      return CURATED_HANDS;
  }
}

// ============================================================================
// LESSON ?spot=<lessonId> MAPPER -> PLAYABLE FELT LAB HAND
// ============================================================================

const EXPLICIT_LESSON_SPOT_MAP = Object.freeze({
  // Phase 1: Rules, Hand Rankings, Min-Raise, Positions
  'lesson-1-1-1': { variantMode: null, tier: 1, handId: 'h1', note: 'Practice Winning A Pot With Top Pair Top Kicker On The Felt.' },
  'lesson-1-1-2': { variantMode: null, tier: 1, handId: 'h1', note: 'Experience Winning Pots Through Value Betting And Showdown.' },
  'lesson-1-2-1': { variantMode: null, tier: 1, handId: 'h1', note: 'Track Live Hand Rankings & Kicker Strength Across All 4 Streets.' },
  'lesson-1-2-4': { variantMode: 'rules', tier: 1, handId: 'rul-6', note: 'Verify Cards Speak & Wheel Straight Showdown Rules Live On The Felt.' },
  'lesson-1-2-5': { variantMode: 'rules', tier: 1, handId: 'rul-6', note: 'Play An Authentic A-2-3-4-5 Wheel Straight From Preflop To Showdown.' },
  'lesson-1-3-5': { variantMode: 'rules', tier: 2, handId: 'rul-1', note: 'Drill Exact Legal Minimum Re-Raise Increment Math ($10 -> $25 => $40).' },
  'lesson-1-4-1': { variantMode: 'nine_max', tier: 1, handId: 'nm-1', note: 'See Every 9-Max Seat Around The Oval And Practice Early-Position Discipline.' },
  'lesson-1-4-4': { variantMode: 'nine_max', tier: 1, handId: 'nm-3', note: 'Feel Why The Button Prints Chips By Attacking Tight Blinds In Position.' },

  // Phase 2: Lingo, Official Live Rules & Straddles
  'lesson-2-1-1': { variantMode: null, tier: 2, handId: 'h1', note: 'Play Premium Suited Broadways (AKs) With Live Lingo Highlighting.' },
  'lesson-2-1-2': { variantMode: 'multiway', tier: 2, handId: 'mw-1', note: 'Practice Isolating Limpers In A Live $1/$2/$4 Straddle Pot.' },
  'lesson-2-2-1': { variantMode: 'rules', tier: 2, handId: 'rul-2', note: 'Master The Silent Oversized One-Chip Rule Right On The Felt.' },
  'lesson-2-2-2': { variantMode: 'rules', tier: 2, handId: 'rul-3', note: 'Practice Verbal-First Raises To Prevent Live String-Bet Rulings.' },
  'lesson-2-2-3': { variantMode: 'rules', tier: 2, handId: 'rul-4', note: 'Drill Why Verbal In-Turn Declarations Bind You Before Chips Move.' },
  'lesson-2-2-4': { variantMode: 'rules', tier: 2, handId: 'rul-5', note: 'Learn Exactly What Happens When Action Changes Ahead Of Out-Of-Turn Chips.' },
  'lesson-2-2-5': { variantMode: 'rules', tier: 2, handId: 'rul-6', note: 'Confirm Cards Speak & Show-One-Show-All Live Showdown Etiquette.' },
  'lesson-2-4-4': { variantMode: 'multiway', tier: 2, handId: 'mw-5', note: 'Defend Your Own Live $4 UTG Straddle Closing The Action Multiway.' },

  // Phase 3: Preflop Ranges, Implied Odds, Pot Odds, SPR
  'lesson-3-1-1': { variantMode: 'nine_max', tier: 3, handId: 'nm-2', note: 'Open Tier 1 Pocket Queens Cleanly From Early Position In 9-Max.' },
  'lesson-3-1-4': { variantMode: 'nine_max', tier: 3, handId: 'nm-1', note: 'Escape The Offsuit Domination Trap (ATo UTG) Before Losing Your Stack.' },
  'lesson-3-2-1': { variantMode: 'multiway', tier: 3, handId: 'mw-1', note: 'Raise First In & Punish Passive Limpers Rather Than Open-Limping.' },
  'lesson-3-3-4': { variantMode: 'multiway', tier: 3, handId: 'mw-6', note: 'Execute A Button Squeeze Over An Opener Plus Cold Caller.' },
  'lesson-3-4-1': { variantMode: 'nine_max', tier: 3, handId: 'nm-5', note: 'Count 9 Clean Nut Flush Outs & Compare Draw Equity Against Pot Odds.' },
  'lesson-3-4-3': { variantMode: null, tier: 3, handId: 'h5', note: 'Use The Live Math HUD To Compare Break-Even Equity Against A 4-Out Gutshot.' },
  'lesson-3-4-4': { variantMode: 'nine_max', tier: 3, handId: 'nm-4', note: 'Apply 15-To-1 Implied Odds Set-Mining With Pocket Sixes In Position.' },
  'lesson-3-4-5': { variantMode: 'multiway', tier: 3, handId: 'mw-3', note: 'Feel How A $4 Straddle Cuts SPR In Half And Simplifies Overpair Commitment.' },

  // Phase 4: Board Texture, Multiway C-Bet, Value/Bluff, Baluga Fold
  'lesson-4-1-1': { variantMode: null, tier: 4, handId: 'h1', note: 'Sort Your Hand Into The Right Value Bucket & Select Bet Intent On Every Street.' },
  'lesson-4-2-5': { variantMode: 'multiway', tier: 4, handId: 'mw-4', note: 'Hold Your Fire! Check Back Missed Ace-High On A Wet 4-Way Flop.' },
  'lesson-4-3-1': { variantMode: null, tier: 4, handId: 'h1', note: 'Declare Value vs. Bluff Intent Before Clicking Bet Or Raise.' },
  'lesson-4-3-5': { variantMode: null, tier: 4, handId: 'h2', note: 'Make The Disciplined Baluga Turn Fold Against Tight Tina Huge Raise.' },
  'lesson-4-4-1': { variantMode: 'multiway', tier: 4, handId: 'mw-5', note: 'Unleash A 15-Out Combo Draw Semi-Bluff With Two Ways To Win.' },

  // Phase 5: Exploits, MTT Bubble ICM, Mindset, PLO Intro
  'lesson-5-1-1': { variantMode: null, tier: 5, handId: 'h3', note: 'Exploit Maniac Mike Relentless Aggression With Composed Bluff-Catching.' },
  'lesson-5-1-2': { variantMode: null, tier: 5, handId: 'h1', note: 'Extract 3 Relentless Streets Of Value From Calling Station Passive Pete.' },
  'lesson-5-1-3': { variantMode: null, tier: 5, handId: 'h2', note: 'Respect Tight Tina Big Turn Raise And Fold One Pair Without Hesitation.' },
  'lesson-5-1-4': { variantMode: null, tier: 5, handId: 'h3', note: 'Call Down Lighter Against Maniac Mike While Avoiding Fancy Bluffs.' },
  'lesson-5-2-3': { variantMode: 'bubble', tier: 5, handId: 'bub-1', note: 'Execute A 10 BB Button Push On The Stone Bubble To Capture Dead Antes.' },
  'lesson-5-2-4': { variantMode: 'bubble', tier: 5, handId: 'bub-2', note: 'Make A Tough ICM Survival Fold With AJo On The Stone Bubble.' },
  'lesson-5-3-3': { variantMode: null, tier: 5, handId: 'h7', note: 'Practice Process Over Results When Good +EV Decisions Face Short-Term Variance.' },
  'lesson-5-4-5': { variantMode: 'plo', tier: 5, handId: 'plo-1', note: 'Spot The Classic 1-Card Flush Illusion Trap On The 4-Card PLO Live Table!' },
});

function findHandById(variantMode, handId) {
  const pool = variantMode ? buildHandsForVariantMode(variantMode) : CURATED_HANDS;
  return pool.find((h) => h.id === handId) || pool[0] || CURATED_HANDS[0];
}

/**
 * Resolves ANY valid Academy lesson ID (`lesson-1-1-1` .. `lesson-5-4-5`) into
 * a playable Felt Lab spot with matched table variant, tier, hand, and lesson link.
 */
export function resolveLessonFeltSpot(rawLessonId) {
  const lessonId = String(rawLessonId || '').trim().toLowerCase();
  if (!lessonId) return null;

  const meta = getLessonMetaById(lessonId);
  const idMatch = /^lesson-([1-5])-([1-4])-([1-5])$/.exec(lessonId);
  if (!meta && !idMatch) return null;

  const phaseNumber = meta?.phaseNumber || Number(idMatch[1]);
  const courseNum = idMatch ? Number(idMatch[2]) : 1;
  const lessonNum = idMatch ? Number(idMatch[3]) : 1;

  const explicit = EXPLICIT_LESSON_SPOT_MAP[lessonId];
  let variantMode = explicit ? explicit.variantMode : null;
  let tier = explicit ? explicit.tier : Math.min(5, Math.max(1, phaseNumber));
  let hand = null;
  let spotlightNote = explicit?.note || '';

  if (explicit) {
    hand = findHandById(explicit.variantMode, explicit.handId);
  } else {
    // Clean phase/course fallback for any valid lesson-X-Y-Z
    if (phaseNumber === 1) {
      variantMode = courseNum === 4 ? 'nine_max' : null;
      const pool = variantMode ? buildNineMaxLiveHands() : CURATED_HANDS;
      hand = pool[(lessonNum - 1) % pool.length];
      spotlightNote = 'Practice Phase 1 Rules, Hand Strength & Position Live On The Club Arena Felt.';
    } else if (phaseNumber === 2) {
      variantMode = courseNum === 2 ? 'rules' : courseNum === 4 ? 'multiway' : null;
      const pool = variantMode ? buildHandsForVariantMode(variantMode) : CURATED_HANDS;
      hand = pool[(lessonNum - 1) % pool.length];
      spotlightNote = 'Rehearse Phase 2 Live Table Rules, Etiquette & Casino Flow On The Felt.';
    } else if (phaseNumber === 3) {
      variantMode = courseNum <= 2 ? 'nine_max' : null;
      const pool = variantMode ? buildNineMaxLiveHands() : CURATED_HANDS;
      hand = pool[(lessonNum + 1) % pool.length];
      spotlightNote = 'Apply Phase 3 Preflop Discipline, Pot Odds & Outs With The Live Math HUD.';
    } else if (phaseNumber === 4) {
      variantMode = courseNum === 2 && lessonNum === 5 ? 'multiway' : null;
      const pool = variantMode ? buildMultiwayStraddleHands() : CURATED_HANDS;
      hand = pool[(lessonNum - 1) % pool.length];
      spotlightNote = 'Plan Flop, Turn & River Bet Intent With Live Board Texture & SPR Coaching.';
    } else {
      variantMode = courseNum === 2 ? 'bubble' : courseNum === 4 && lessonNum === 5 ? 'plo' : null;
      const pool = variantMode ? buildHandsForVariantMode(variantMode) : CURATED_HANDS;
      hand = pool[(lessonNum - 1) % pool.length];
      spotlightNote = 'Execute Phase 5 Exploits, ICM Discipline & Winning Playbook Decisions.';
    }
  }

  return {
    lessonId,
    lessonTitle: meta?.title || `Lesson ${phaseNumber}.${courseNum}.${lessonNum}`,
    courseId: meta?.courseId || `course-${phaseNumber}-${courseNum}`,
    courseTitle: meta?.courseTitle || `Phase ${phaseNumber} Course ${courseNum}`,
    phaseId: meta?.phaseId || `phase-${phaseNumber}`,
    phaseNumber,
    lessonHref: `/hub/training/academy/${meta?.phaseId || `phase-${phaseNumber}`}/${
      meta?.courseId || `course-${phaseNumber}-${courseNum}`
    }?lesson=${lessonId}`,
    variantMode,
    tier,
    hand,
    spotlightNote,
  };
}

// ============================================================================
// PASTED HAND PARSER + 3 REALISTIC SAMPLE CLUB ARENA HANDS
// ============================================================================

export const SAMPLE_CLUB_ARENA_HANDS = Object.freeze([
  {
    id: 'sample-nlh-draw',
    label: '$1/$2 6-Max · Nut Flush Draw Decision',
    summary: 'BTN with Ah Kh on Qh 9h 2c facing a $16 Turn barrel in a $34 pot.',
    rawText: [
      'Club Arena $1/$2 6-Max Cash',
      'Hero (BTN): Ah Kh',
      'Board: Qh 9h 2c 4d 7h',
      'Pot: $34 | Facing Bet: $16 | Stack: $184',
      'Notes: Villain (Tight Regular) fired $16 on the turn into my Nut Flush Draw.',
    ].join('\n'),
  },
  {
    id: 'sample-plo-illusion',
    label: 'PLO 4-Card · Flush Board Discipline Check',
    summary: 'CO holding As Kd Qc Ts on Ks Js 8s 4s 2d facing a Pot bet.',
    rawText: [
      'Club Arena $1/$2 4-Card PLO',
      'Hero (CO): As Kd Qc Ts',
      'Board: Ks Js 8s 4s 2d',
      'Pot: $28 | Facing Bet: $28 | Stack: $172',
      'Notes: 4-card PLO spot on a 4-spade board - only holding 1 spade (As) flush illusion!',
    ].join('\n'),
  },
  {
    id: 'sample-mtt-bubble',
    label: 'MTT Bubble · 11 BB Cutoff Short-Stack Spot',
    summary: 'CO with AQs on Stone Bubble (13 Left, 12 Paid), 11 BB stack facing blinds.',
    rawText: [
      'Club Arena MTT Stone Bubble · Level 9 500/1000 Ante 1000',
      'Hero (CO): As Qs',
      'Board: Qc 8d 3h 5s 2c',
      'Pot: $2500 | Facing Bet: $1000 | Stack: 11BB',
      'Notes: Short stack bubble pressure spot with 11BB and ante in the pot.',
    ].join('\n'),
  },
]);

const VALID_RANKS = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'];
const VALID_SUITS = ['s', 'h', 'd', 'c'];

function parseCardTokens(str) {
  if (!str) return [];
  const normalized = String(str)
    .replace(/10/g, 'T')
    .replace(/♠/g, 's')
    .replace(/♥/g, 'h')
    .replace(/♦/g, 'd')
    .replace(/♣/g, 'c');
  const matches = normalized.match(/\b([AKQJT2-9])([shdc])\b/gi) || [];
  const seen = new Set();
  const cards = [];
  for (const token of matches) {
    const rank = token[0].toUpperCase();
    const suit = token[1].toLowerCase();
    const code = `${rank}${suit}`;
    if (!seen.has(code)) {
      seen.add(code);
      cards.push({ rank, suit });
    }
  }
  return cards;
}

function expandShorthandHand(text, usedCodes = new Set()) {
  const m = String(text || '').match(/\b([AKQJT2-9])([AKQJT2-9])([so])?\b/);
  if (!m) return [];
  const r1 = m[1].toUpperCase();
  const r2 = m[2].toUpperCase();
  const flag = (m[3] || '').toLowerCase();

  if (r1 === r2) {
    const picks = [];
    for (const s of VALID_SUITS) {
      const code = `${r1}${s}`;
      if (!usedCodes.has(code)) {
        picks.push({ rank: r1, suit: s });
        usedCodes.add(code);
        if (picks.length === 2) return picks;
      }
    }
    return picks;
  }

  if (flag === 's') {
    for (const s of VALID_SUITS) {
      if (!usedCodes.has(`${r1}${s}`) && !usedCodes.has(`${r2}${s}`)) {
        usedCodes.add(`${r1}${s}`);
        usedCodes.add(`${r2}${s}`);
        return [
          { rank: r1, suit: s },
          { rank: r2, suit: s },
        ];
      }
    }
  }

  for (const s1 of VALID_SUITS) {
    if (usedCodes.has(`${r1}${s1}`)) continue;
    for (const s2 of VALID_SUITS) {
      if (s2 === s1 || usedCodes.has(`${r2}${s2}`)) continue;
      usedCodes.add(`${r1}${s1}`);
      usedCodes.add(`${r2}${s2}`);
      return [
        { rank: r1, suit: s1 },
        { rank: r2, suit: s2 },
      ];
    }
  }
  return [];
}

function pickUnusedCards(count, usedCodes) {
  const picks = [];
  for (const rank of ['Q', '9', '6', '4', '2', 'J', '8', '5', '3', 'T', 'K', 'A', '7']) {
    for (const suit of VALID_SUITS) {
      const code = `${rank}${suit}`;
      if (!usedCodes.has(code)) {
        usedCodes.add(code);
        picks.push({ rank, suit });
        if (picks.length === count) return picks;
      }
    }
  }
  return picks;
}

function matchAcademyLessonsForParsedHand({ rawText, heroCards, boardCards, isPlo, isBubble, isStraddle, pot, facingBet }) {
  const lower = String(rawText || '').toLowerCase();
  const recs = [];
  const seen = new Set();
  const push = (lessonId, reason) => {
    if (seen.has(lessonId) || recs.length >= 3) return;
    seen.add(lessonId);
    const meta = getLessonMetaById(lessonId);
    if (!meta) return;
    recs.push({
      lessonId,
      title: meta.title,
      courseTitle: meta.courseTitle,
      reason,
      href: `/hub/training/academy/${meta.phaseId}/${meta.courseId}?lesson=${lessonId}`,
      spotHref: `/hub/training/academy/felt-lab?spot=${lessonId}`,
    });
  };

  if (isPlo || heroCards.length >= 4 || /\bplo\b|omaha|flush illusion/.test(lower)) {
    push('lesson-5-4-5', 'Review The Strict 2-Hole-Card PLO Rule & Avoid 1-Card Flush Illusions.');
  }
  if (isBubble || /bubble|\bicm\b|short[\s-]*stack|push[\s/]*fold|\b(?:8|9|10|11|12|13|14|15)\s*bb\b/.test(lower)) {
    push('lesson-5-2-4', 'Sharpen Stone-Bubble ICM Survival & ChipEV vs. $EV Decisions.');
    push('lesson-5-2-3', 'Lock In Short-Stack Push/Fold Ranges Under 15 BB.');
  }
  if (isStraddle || /straddle|multiway|limp/.test(lower)) {
    push('lesson-2-4-4', 'Master Live Straddles & Multiway Table Adjustments.');
    push('lesson-4-2-5', 'Avoid Multiway C-Bet & One-Pair Traps Against 2+ Opponents.');
  }
  if (/flush draw|straight draw|outs|pot odds|equity/.test(lower) || (facingBet > 0 && pot > 0)) {
    push('lesson-3-4-1', 'Count Clean vs. Dirty Outs & Verify Break-Even Pot Odds Math.');
  }
  if (/turn raise|overbet|nit|tight|baluga/.test(lower)) {
    push('lesson-4-3-5', 'Apply The Baluga Theorem When Tight Opponents Raise Turn Or River.');
  }
  if (/spr|stack/.test(lower)) {
    push('lesson-3-4-5', 'Use Stack-To-Pot Ratio (SPR) To Plan One-Pair Commitment.');
  }
  if (boardCards.length >= 3) {
    push('lesson-4-1-2', 'Read Dry vs. Wet Board Textures Before Choosing Bet Size.');
  }
  push('lesson-5-4-2', 'Turn Every Club Arena Hand Into A Structured 15-Second Review.');

  return recs.slice(0, 3);
}

/**
 * Parses pasted hand summaries into a playable street-by-street Felt Lab hand
 * with preview metadata and auto-matched Academy lesson links.
 */
export function parsePastedHandForFeltLab(rawText) {
  const text = String(rawText || '').trim();
  if (!text) {
    return {
      ok: false,
      error: 'Paste A Hand Summary Or Choose One Of The 3 Sample Club Arena Hands Above.',
      preview: null,
      hand: null,
      matchedLessons: [],
    };
  }

  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const lowerAll = text.toLowerCase();

  // 1. Extract Board cards first so shorthand expansion never collides with board
  let boardCards = [];
  const boardLine = lines.find((l) => /^(?:board|flop|community)\b/i.test(l));
  if (boardLine) {
    boardCards = parseCardTokens(boardLine.replace(/^[^:]+:/, '')).slice(0, 5);
  }

  // 2. Extract Hero hole cards
  let heroCards = [];
  const heroLine = lines.find((l) => /^(?:hero|hand|hole|cards|my hand)\b/i.test(l));
  const usedCodes = new Set(boardCards.map((c) => `${c.rank}${c.suit}`));

  if (heroLine) {
    const afterColon = heroLine.includes(':') ? heroLine.split(':').slice(1).join(':') : heroLine;
    heroCards = parseCardTokens(afterColon).filter((c) => !usedCodes.has(`${c.rank}${c.suit}`));
    if (heroCards.length === 0) {
      heroCards = expandShorthandHand(afterColon, new Set(usedCodes));
    }
  }

  // Fallback: pull cards from entire text if not labeled on separate lines
  if (heroCards.length === 0) {
    const allParsed = parseCardTokens(text);
    const isPloHint = /\bplo\b|omaha|4-card/i.test(text);
    const targetHeroLen = isPloHint && allParsed.length >= 4 ? 4 : 2;
    if (allParsed.length >= targetHeroLen) {
      heroCards = allParsed.slice(0, targetHeroLen);
      if (boardCards.length === 0 && allParsed.length > targetHeroLen) {
        boardCards = allParsed.slice(targetHeroLen, targetHeroLen + 5);
      }
    } else {
      heroCards = expandShorthandHand(text, new Set(usedCodes));
    }
  }

  if (heroCards.length < 2) {
    return {
      ok: false,
      error:
        'Could Not Detect Hero Hole Cards. Try Format Like "Hero (BTN): Ah Kh" Or Shorthand Like "AKs".',
      preview: null,
      hand: null,
      matchedLessons: [],
    };
  }

  const isPlo = heroCards.length >= 4 || /\bplo\b|omaha|4-card/i.test(lowerAll);
  const finalHeroCards = isPlo ? heroCards.slice(0, 4) : heroCards.slice(0, 2);
  const allUsed = new Set(finalHeroCards.map((c) => `${c.rank}${c.suit}`));

  // Ensure board cards don't collide with hero cards, and pad to 5 cards for full street replay
  const cleanBoard = boardCards
    .filter((c) => !allUsed.has(`${c.rank}${c.suit}`))
    .slice(0, 5);
  cleanBoard.forEach((c) => allUsed.add(`${c.rank}${c.suit}`));
  const fullBoard =
    cleanBoard.length < 5
      ? [...cleanBoard, ...pickUnusedCards(5 - cleanBoard.length, allUsed)]
      : cleanBoard;

  // Build non-colliding Villain hole cards
  const villainCards = pickUnusedCards(isPlo ? 4 : 2, allUsed);

  // 3. Extract Position
  const posMatch = text.match(/\b(UTG\+1|UTG|MP1|LJ|HJ|CO|BTN|SB|BB)\b/i);
  const heroPos = posMatch ? posMatch[1].toUpperCase() : 'BTN';
  const villainPos = heroPos === 'BB' ? 'CO' : 'BB';

  // 4. Extract Variant Hints & Amounts
  const isBubble = /bubble|\bicm\b|\bmtt\b|tournament|short[\s-]*stack/i.test(lowerAll);
  const isStraddle = /straddle|multiway|limp/i.test(lowerAll);

  const potMatch = text.match(/pot\s*[:=]?\s*\$?\s*(\d+(?:\.\d+)?)/i);
  const betMatch = text.match(/(?:facing\s*bet|facing|bet|raise\s*to|to\s*call)\s*[:=]?\s*\$?\s*(\d+(?:\.\d+)?)/i);
  const stackBbMatch = text.match(/stack\s*[:=]?\s*(\d+(?:\.\d+)?)\s*bb\b/i);
  const stackDollarMatch = text.match(/stack\s*[:=]?\s*\$\s*(\d+(?:\.\d+)?)/i);

  const bigBlind = isBubble ? 1000 : isStraddle ? 4 : 2;
  const startingStack = stackBbMatch
    ? Math.max(bigBlind * 5, Math.round(Number(stackBbMatch[1]) * bigBlind))
    : stackDollarMatch
    ? Math.max(bigBlind * 10, Math.round(Number(stackDollarMatch[1])))
    : isBubble
    ? 11000
    : 200;

  const parsedPot = potMatch ? Math.max(bigBlind, Math.round(Number(potMatch[1]))) : isBubble ? 2500 : 18;
  const parsedFacingBet = betMatch ? Math.max(0, Math.round(Number(betMatch[1]))) : isBubble ? 1000 : 8;

  // Detect Villain archetype from notes
  let villainId = 'sam';
  if (/maniac|lag|aggressive|bully|bluff/i.test(lowerAll)) villainId = 'mike';
  else if (/nit|tight/i.test(lowerAll)) villainId = 'tina';
  else if (/station|passive|limp|fish/i.test(lowerAll)) villainId = 'pete';

  const notesMatch = text.match(/notes?\s*[:=-]\s*(.+)/i);
  const customNote = notesMatch ? notesMatch[1].trim() : '';

  const matchedLessons = matchAcademyLessonsForParsedHand({
    rawText: text,
    heroCards: finalHeroCards,
    boardCards: cleanBoard,
    isPlo,
    isBubble,
    isStraddle,
    pot: parsedPot,
    facingBet: parsedFacingBet,
  });

  const variantLabel = isPlo
    ? '4-Card PLO'
    : isBubble
    ? 'MTT Bubble'
    : isStraddle
    ? 'Multiway & Straddle'
    : 'No-Limit Holdem';

  const heroCodesText = finalHeroCards.map((c) => `${c.rank}${c.suit}`).join(' ');
  const boardCodesText = cleanBoard.map((c) => `${c.rank}${c.suit}`).join(' ');

  const flopBet = Math.max(bigBlind, Math.round(parsedPot * 0.45));
  const turnBet = parsedFacingBet > 0 ? parsedFacingBet : Math.max(bigBlind, Math.round(parsedPot * 0.6));
  const riverBet = Math.max(bigBlind, Math.round(parsedPot * 0.75));

  const hand = {
    id: `imported-${Date.now()}`,
    isImportedHand: true,
    isPlo,
    isMttBubble: isBubble,
    variantMode: isPlo ? 'plo' : isBubble ? 'bubble' : isStraddle ? 'multiway' : 'imported',
    seatOrder: NINE_MAX_SEAT_ORDER.includes(heroPos) && !SIX_MAX_SEAT_ORDER.includes(heroPos)
      ? NINE_MAX_SEAT_ORDER
      : SIX_MAX_SEAT_ORDER,
    bigBlind,
    smallBlind: Math.round(bigBlind / 2),
    anteBb: isBubble ? 1 : 0,
    anteAmount: isBubble ? bigBlind : 0,
    blindLevelLabel: isBubble ? 'Level 9 · 500/1000 Ante 1000' : null,
    bubbleStatus: isBubble ? '13 Left · 12 Paid · Stone Bubble' : null,
    heroStackBb: Math.round(startingStack / bigBlind),
    straddleAmount: isStraddle ? 4 : 0,
    straddleSeat: isStraddle ? 'UTG' : null,
    startingStack,
    title: `Imported ${variantLabel} Hand (${heroPos}: ${heroCodesText})`,
    heroPos,
    villainId,
    villainPos,
    buttonPos: 'BTN',
    hero: finalHeroCards,
    villain: villainCards,
    board: fullBoard,
    importedRawSummary: customNote || `${variantLabel} · ${heroPos} · Pot $${parsedPot}`,
    matchedLessons,
    ploTwoCardHint: isPlo
      ? {
          holeCardsText: 'Must Use Exactly 2 Hole Cards',
          boardCardsText: boardCodesText || 'Board Runout',
          summary:
            'In 4-Card PLO, always verify you hold TWO suited cards in hand for a flush and combine exactly 2 hole cards + 3 board cards.',
          trapWarning: null,
        }
      : null,
    icmVerdict: isBubble
      ? `Imported ${Math.round(startingStack / bigBlind)} BB Bubble Spot: weigh fold equity and payout survival before committing your tournament stack.`
      : null,
    processOverResultsNote:
      customNote ||
      'Imported hands let you replay every street with Live Pot Odds, SPR, IP/OOP position, and matched Academy lessons.',
    streets: {
      preflop: {
        pot: isBubble ? parsedPot : Math.max(3, Math.round(parsedPot * 0.25)),
        facingBet: isBubble ? parsedFacingBet : bigBlind,
        villainActionText: `Imported ${variantLabel} Hand: You hold ${heroCodesText} in ${heroPos}. ${
          customNote || 'Play through each street to check Pot Odds, SPR, and position.'
        }`,
        raiseSize: isBubble ? startingStack : Math.max(bigBlind * 3, Math.round(parsedPot * 0.35)),
        goodActions: ['call', 'raise'],
        villainResponseOnAggro: 'call',
        feedbackGood:
          'Imported preflop decision logged! Watch how Pot Odds, SPR, and positional advantage evolve onto the flop.',
        feedbackBad:
          'You folded preflop in your imported replay - use Replay This Hand to test calling or raising this spot.',
      },
      flop: {
        facingBet: 0,
        villainActionText: `Flop dealt (${fullBoard
          .slice(0, 3)
          .map((c) => `${c.rank}${c.suit}`)
          .join(' ')}). Evaluate board texture, outs, and SPR.`,
        betSize: flopBet,
        goodActions: ['check', 'bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood:
          'Flop plan recorded! Compare your bet sizing against the Live Math Coaching HUD.',
        feedbackBad: 'Check or bet when facing no wager on the flop.',
      },
      turn: {
        facingBet: turnBet,
        villainActionText: `Turn card ${fullBoard[3].rank}${fullBoard[3].suit}. Opponent fires $${turnBet} into the pot! Check Break-Even Equity in the HUD.`,
        raiseSize: Math.min(startingStack, turnBet * 3),
        goodActions: ['call', 'raise', 'fold'],
        villainResponseOnAggro: 'call',
        feedbackGood:
          'Turn decision logged! Review the matched Academy lessons below to tighten this exact spot.',
        feedbackBad: 'Turn decision recorded.',
      },
      river: {
        facingBet: 0,
        villainActionText: `River card ${fullBoard[4].rank}${fullBoard[4].suit}. Final street decision for your imported hand.`,
        betSize: riverBet,
        goodActions: ['check', 'bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood:
          'River finished! Open any matched Academy lesson below or send this spot to Personal Assistant Review.',
        feedbackBad: 'Check or bet when facing no river bet.',
      },
    },
  };

  return {
    ok: true,
    error: null,
    preview: {
      variantLabel,
      heroPos,
      heroCards: finalHeroCards,
      boardCards: cleanBoard,
      pot: parsedPot,
      facingBet: parsedFacingBet,
      startingStack,
      bigBlind,
      customNote,
      isPlo,
      isBubble,
      isStraddle,
    },
    hand,
    matchedLessons,
  };
}
