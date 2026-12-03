import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  ShieldCheck,
  Eye,
  EyeOff,
  Award,
  CheckCircle2,
  XCircle,
  X,
  ChevronRight,
  RotateCcw,
  Calculator,
  Layers,
  MessageSquare,
  HelpCircle,
  Sparkles,
  Scale,
  User,
  Target,
  Copy,
  FileText,
  BookmarkCheck,
  Trophy,
  Volume2,
  VolumeX,
  Palette,
  Compass,
  Users,
} from 'lucide-react';
import Card from '../../Card';
import Chip, { ChipStack } from '../../Chip';
import {
  requiredEquity,
  priceOfCall,
  hitByRiver,
  hitOnRiver,
  pct,
} from '../../../../lib/learn/pokerMath';
import { authedFetch, getAccessToken } from '../../../../lib/authUtils';
import {
  useAcademyPrefs,
  getSuitPalette,
  recordGuestFeltLabHand,
} from '../../../../lib/academy/academyPrefs';
import { trainingSounds } from '../../../../utils/trainingSounds';

// ============================================================================
// REAL 5-CARD / 7-CARD TEXAS HOLD'EM HAND EVALUATOR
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

function compareScoreVectors(a, b) {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const diff = (a[i] || 0) - (b[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function getStraightHigh(sortedDescUniqueVals) {
  if (sortedDescUniqueVals.length < 5) return 0;
  // Standard straight check
  for (let i = 0; i <= sortedDescUniqueVals.length - 5; i += 1) {
    if (sortedDescUniqueVals[i] - sortedDescUniqueVals[i + 4] === 4) {
      return sortedDescUniqueVals[i];
    }
  }
  // Wheel straight (A-5-4-3-2)
  if (
    sortedDescUniqueVals.includes(14) &&
    sortedDescUniqueVals.includes(5) &&
    sortedDescUniqueVals.includes(4) &&
    sortedDescUniqueVals.includes(3) &&
    sortedDescUniqueVals.includes(2)
  ) {
    return 5;
  }
  return 0;
}

function evaluateFiveCards(cards) {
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
  const straightHigh = getStraightHigh(uniqueVals);

  if (isFlush && straightHigh > 0) {
    if (straightHigh === 14) {
      return {
        category: 9,
        score: [9, 14],
        label: 'Royal Flush',
        detail: 'Unbeatable Ace-High Straight Flush',
      };
    }
    return {
      category: 8,
      score: [8, straightHigh],
      label: `Straight Flush (${VAL_NAME[straightHigh]} High)`,
      detail: `${VAL_NAME[straightHigh]}-high straight flush`,
    };
  }

  if (groups[0].cnt === 4) {
    return {
      category: 7,
      score: [7, groups[0].val, groups[1].val],
      label: `Four of a Kind, ${VAL_PLURAL[groups[0].val]}`,
      detail: `${VAL_NAME[groups[1].val]} kicker`,
    };
  }

  if (groups[0].cnt === 3 && groups[1].cnt === 2) {
    return {
      category: 6,
      score: [6, groups[0].val, groups[1].val],
      label: `Full House, ${VAL_PLURAL[groups[0].val]} full of ${VAL_PLURAL[groups[1].val]}`,
      detail: 'Boat',
    };
  }

  if (isFlush) {
    return {
      category: 5,
      score: [5, ...vals],
      label: `Flush, ${VAL_NAME[vals[0]]} High`,
      detail: `${VAL_NAME[vals[0]]}-${VAL_NAME[vals[1]]} flush`,
    };
  }

  if (straightHigh > 0) {
    return {
      category: 4,
      score: [4, straightHigh],
      label: `Straight, ${VAL_NAME[straightHigh]} High`,
      detail: straightHigh === 5 ? 'Wheel straight (5-4-3-2-A)' : `${VAL_NAME[straightHigh]}-high straight`,
    };
  }

  if (groups[0].cnt === 3) {
    const kickers = groups.slice(1).map((g) => g.val);
    return {
      category: 3,
      score: [3, groups[0].val, ...kickers],
      label: `Three of a Kind, ${VAL_PLURAL[groups[0].val]}`,
      detail: `${VAL_NAME[kickers[0]]} kicker`,
    };
  }

  if (groups[0].cnt === 2 && groups[1].cnt === 2) {
    return {
      category: 2,
      score: [2, groups[0].val, groups[1].val, groups[2].val],
      label: `Two Pair, ${VAL_PLURAL[groups[0].val]} & ${VAL_PLURAL[groups[1].val]}`,
      detail: `${VAL_NAME[groups[2].val]} kicker`,
    };
  }

  if (groups[0].cnt === 2) {
    const kickers = groups.slice(1).map((g) => g.val);
    return {
      category: 1,
      score: [1, groups[0].val, ...kickers],
      label: `One Pair, ${VAL_PLURAL[groups[0].val]}`,
      detail: `${VAL_NAME[kickers[0]]} kicker`,
      pairVal: groups[0].val,
      topKicker: kickers[0],
    };
  }

  return {
    category: 0,
    score: [0, ...vals],
    label: `High Card, ${VAL_NAME[vals[0]]}`,
    detail: `${VAL_NAME[vals[1]]} kicker`,
  };
}

function evaluateBestHand(holeCards, boardCards) {
  const all = [...holeCards, ...boardCards];
  if (all.length < 5) {
    const v1 = RANK_VAL[holeCards[0].rank];
    const v2 = RANK_VAL[holeCards[1].rank];
    const hi = Math.max(v1, v2);
    const lo = Math.min(v1, v2);
    if (v1 === v2) {
      return {
        category: 1,
        score: [1, hi],
        label: `Pocket ${VAL_PLURAL[hi]}`,
        detail: 'Made pair preflop',
      };
    }
    const suited = holeCards[0].suit === holeCards[1].suit ? 'Suited' : 'Offsuit';
    return {
      category: 0,
      score: [0, hi, lo],
      label: `${VAL_NAME[hi]}-${VAL_NAME[lo]} High (${suited})`,
      detail: 'Unpaired starting hand',
    };
  }

  let best = null;
  const n = all.length;
  for (let a = 0; a < n - 4; a += 1) {
    for (let b = a + 1; b < n - 3; b += 1) {
      for (let c = b + 1; c < n - 2; c += 1) {
        for (let d = c + 1; d < n - 1; d += 1) {
          for (let e = d + 1; e < n; e += 1) {
            const candidate = evaluateFiveCards([all[a], all[b], all[c], all[d], all[e]]);
            if (!best || compareScoreVectors(candidate.score, best.score) > 0) {
              best = candidate;
            }
          }
        }
      }
    }
  }

  // Enrich one-pair labels with Top Pair / Overpair / Middle Pair context for beginners
  if (best && best.category === 1 && boardCards.length >= 3) {
    const boardVals = boardCards.map((c) => RANK_VAL[c.rank]).sort((a, b) => b - a);
    const heroVals = holeCards.map((c) => RANK_VAL[c.rank]);
    const isPocketPair = heroVals[0] === heroVals[1] && heroVals[0] === best.pairVal;
    const kickerName = VAL_NAME[best.topKicker];
    if (isPocketPair && best.pairVal > boardVals[0]) {
      best.label = `Overpair, ${VAL_PLURAL[best.pairVal]}`;
    } else if (best.pairVal === boardVals[0] && heroVals.includes(best.pairVal)) {
      best.label = `Top Pair, ${VAL_PLURAL[best.pairVal]} - ${kickerName} Kicker`;
    } else if (best.pairVal === boardVals[1] && heroVals.includes(best.pairVal)) {
      best.label = `Second Pair, ${VAL_PLURAL[best.pairVal]} - ${kickerName} Kicker`;
    }
  }

  return best;
}

function classifyBoardTexture(boardCards) {
  if (boardCards.length < 3) {
    return { label: 'Preflop', color: '#94a3b8', note: 'No community cards dealt yet' };
  }
  const suits = {};
  const ranks = {};
  const vals = [];
  boardCards.forEach((c) => {
    suits[c.suit] = (suits[c.suit] || 0) + 1;
    ranks[c.rank] = (ranks[c.rank] || 0) + 1;
    vals.push(RANK_VAL[c.rank]);
  });

  const maxSuit = Math.max(...Object.values(suits));
  const maxRank = Math.max(...Object.values(ranks));
  const uniqueSorted = Array.from(new Set(vals)).sort((a, b) => a - b);

  let connectedCount = 0;
  for (let i = 0; i < uniqueSorted.length - 1; i += 1) {
    if (uniqueSorted[i + 1] - uniqueSorted[i] <= 2) {
      connectedCount += 1;
    }
  }

  if (maxSuit >= 3) {
    return {
      label: 'Monotone / Flush-Heavy',
      color: '#22D3EE',
      note: '3+ cards of the same suit - watch for made flushes & blocker dynamics.',
    };
  }
  if (maxRank >= 2) {
    return {
      label: 'Paired',
      color: '#38BDF8',
      note: 'Paired community card - fewer combos hit, full houses possible.',
    };
  }
  if (connectedCount >= 2 || (maxSuit === 2 && connectedCount >= 1)) {
    return {
      label: 'Wet / Dynamic',
      color: '#60A5FA',
      note: 'Multiple straight and/or flush draws present - protect strong hands.',
    };
  }
  return {
    label: 'Dry / Static',
    color: '#00D4FF',
    note: 'Disconnected rainbow texture - hand equities change slowly across streets.',
  };
}

function estimateHeroOuts(holeCards, boardCards, heroEval) {
  if (boardCards.length < 3 || boardCards.length >= 5) {
    return { outs: 0, label: 'No draws remaining' };
  }
  if (heroEval && heroEval.category >= 4) {
    return { outs: 0, label: 'Already a made Straight or better' };
  }

  const all = [...holeCards, ...boardCards];
  const suitCounts = {};
  all.forEach((c) => {
    suitCounts[c.suit] = (suitCounts[c.suit] || 0) + 1;
  });

  let flushOuts = 0;
  let flushSuit = null;
  Object.entries(suitCounts).forEach(([s, cnt]) => {
    if (cnt === 4 && holeCards.some((c) => c.suit === s)) {
      flushOuts = 9;
      flushSuit = s;
    }
  });

  // Check unseen cards that create a straight without double-counting flush suit
  const seenKeys = new Set(all.map((c) => `${c.rank}${c.suit}`));
  const uniqueVals = new Set(all.map((c) => RANK_VAL[c.rank]));
  const straightRanks = new Set();

  for (let v = 2; v <= 14; v += 1) {
    if (uniqueVals.has(v)) continue;
    const testVals = Array.from(new Set([...uniqueVals, v])).sort((a, b) => b - a);
    if (getStraightHigh(testVals) > 0) {
      straightRanks.add(v);
    }
  }

  let straightOuts = 0;
  const valToRank = Object.fromEntries(Object.entries(RANK_VAL).map(([k, v]) => [v, k]));
  straightRanks.forEach((v) => {
    const r = valToRank[v];
    ['s', 'h', 'd', 'c'].forEach((s) => {
      if (s === flushSuit) return; // avoid double counting
      if (!seenKeys.has(`${r}${s}`)) {
        straightOuts += 1;
      }
    });
  });

  if (flushOuts > 0 && straightOuts > 0) {
    return { outs: flushOuts + straightOuts, label: 'Combo Flush + Straight Draw' };
  }
  if (flushOuts > 0) {
    return { outs: flushOuts, label: 'Flush Draw' };
  }
  if (straightOuts >= 8) {
    return { outs: straightOuts, label: 'Open-Ended Straight Draw' };
  }
  if (straightOuts >= 4) {
    return { outs: straightOuts, label: 'Gutshot Straight Draw' };
  }

  // Overcards or pocket pair to set
  const boardMax = Math.max(...boardCards.map((c) => RANK_VAL[c.rank]));
  const heroVals = holeCards.map((c) => RANK_VAL[c.rank]);
  if (heroEval && heroEval.category === 0) {
    const overcards = heroVals.filter((v) => v > boardMax).length;
    if (overcards === 2) return { outs: 6, label: 'Two Overcards' };
    if (overcards === 1) return { outs: 3, label: 'One Overcard' };
  }
  if (heroEval && heroEval.category === 1 && heroVals[0] === heroVals[1] && heroVals[0] < boardMax) {
    return { outs: 2, label: 'Set Draw (2 Outs)' };
  }

  return { outs: 0, label: 'Made hand / Value showdown' };
}

// ============================================================================
// TABLE SEATS & 4 NAMED AI PERSONALITIES
// ============================================================================

const AI_PLAYERS = {
  pete: {
    id: 'pete',
    name: 'Passive Pete',
    style: 'Calling Station',
    archetypeTag: 'Loose-Passive Calling Station',
    vpipPfr: '48% / 6%',
    accent: '#4ADE80',
    note: 'Calls too much with weak pairs; rarely bluffs.',
    topLeak: 'Refuses to fold any pair or weak draw, calling down far too wide across flop, turn, and river.',
    counterPlay: 'Value bet relentlessly for three streets with Top Pair or better, and stop running multi-street pure bluffs.',
  },
  tina: {
    id: 'tina',
    name: 'Tight Tina',
    style: 'Nit',
    archetypeTag: 'Tight-Passive Nit',
    vpipPfr: '14% / 10%',
    accent: '#38BDF8',
    note: 'Folds wide; big raises almost always mean monsters.',
    topLeak: 'Over-folds blinds and dry flops, and only puts heavy chips in postflop with two pair, sets, or better.',
    counterPlay: 'Steal her blinds aggressively, C-bet dry flops small, and make disciplined folds when she raises big.',
  },
  mike: {
    id: 'mike',
    name: 'Maniac Mike',
    style: 'LAG',
    archetypeTag: 'Loose-Aggressive Maniac',
    vpipPfr: '42% / 32%',
    accent: '#F87171',
    note: 'Over-bluffs relentlessly across all streets.',
    topLeak: 'Over-bluffs relentlessly with air and weak draws, firing far too high a frequency across all three streets.',
    counterPlay: 'Call down wider with strong Top Pair bluff-catchers, let him fire into your value hands, and avoid hero-bluffing him.',
  },
  sam: {
    id: 'sam',
    name: 'Solid Sam',
    style: 'TAG',
    archetypeTag: 'Tight-Aggressive Reg',
    vpipPfr: '22% / 18%',
    accent: '#00D4FF',
    note: 'Balanced regular who respects odds and position.',
    topLeak: 'Plays tight, disciplined ranges and respects balanced pressure while punishing loose, -EV draw chases.',
    counterPlay: 'Respect his early-position opens, call draws strictly when equity beats pot odds, and value bet thick when you beat Top Pair.',
  },
};

const AI_PLAYER_ORDER = ['pete', 'tina', 'mike', 'sam'];

function countLabel(n, singular, plural) {
  return `${n} ${n === 1 ? singular : plural || `${singular}s`}`;
}

const PHASE_TIERS = [
  {
    tier: 1,
    name: 'Phase 1',
    title: 'Hand Evaluator & Action Guide',
    summary: 'Live Best-5-Card Evaluator + Legal Action Explainers + Position Seat Ring.',
  },
  {
    tier: 2,
    name: 'Phase 2',
    title: 'Etiquette & Stack Guard',
    summary: 'Turn-Order Guard + Verbal-First Raise Reminder + Live BB/Dollar Stack Counter.',
  },
  {
    tier: 3,
    name: 'Phase 3',
    title: 'Live Pot Odds & Outs HUD',
    summary: 'Real-time Break-Even Equity vs Draw Equity computed via pokerMath.js.',
  },
  {
    tier: 4,
    name: 'Phase 4',
    title: 'Board Texture & Bet Intent',
    summary: 'Live Board Texture Badge + Value vs Bluff Bet-Intent Selector.',
  },
  {
    tier: 5,
    name: 'Phase 5',
    title: 'Graduation Match (Wheels OFF)',
    summary: '10 full multi-street hands with ZERO training wheels + Jarvis Coaching Scorecard.',
  },
];

// ============================================================================
// 10 CURATED MULTI-STREET TEACHING HANDS (BB = $2, Starting Stacks = $200 / 100BB)
// ============================================================================

const MATCH_HANDS = [
  {
    id: 'h1',
    title: 'Value Betting a Calling Station',
    heroPos: 'BTN',
    villainId: 'pete',
    villainPos: 'BB',
    hero: [
      { rank: 'A', suit: 's' },
      { rank: 'K', suit: 's' },
    ],
    villain: [
      { rank: 'K', suit: 'd' },
      { rank: '9', suit: 'c' },
    ],
    board: [
      { rank: 'K', suit: 'c' },
      { rank: '8', suit: 'd' },
      { rank: '3', suit: 's' },
      { rank: '4', suit: 'h' },
      { rank: '2', suit: 'c' },
    ],
    processOverResultsNote: null,
    streets: {
      preflop: {
        pot: 3,
        facingBet: 2,
        villainActionText: 'Action folds to you on the Button. Passive Pete is in the Big Blind ($2).',
        raiseSize: 6,
        goodActions: ['raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Great open with AKs on the Button - build the pot in position against Passive Pete.',
        feedbackBad: 'With premium AKs on the Button, always open-raise for value rather than limping or folding.',
      },
      flop: {
        facingBet: 0,
        villainActionText: 'Passive Pete checks to you on K-8-3 rainbow.',
        betSize: 8,
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Excellent value C-bet! Top pair top kicker dominates Pete’s wide calling range.',
        feedbackBad: 'Never check back Top Pair Top Kicker against a Calling Station - start building value immediately.',
      },
      turn: {
        facingBet: 0,
        villainActionText: 'Turn is 4h. Passive Pete checks again.',
        betSize: 18,
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Strong turn barrel! Calling Stations happily pay off a second street with K9, K7, or 8x.',
        feedbackBad: 'Betting the turn extracts huge value from weaker Kings and middle pairs.',
      },
      river: {
        facingBet: 0,
        villainActionText: 'River bricks 2c. Passive Pete checks a third time.',
        betSize: 36,
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Textbook three-street value against a Calling Station! Pete calls with K9 and you scoop.',
        feedbackBad: 'Leaving river value behind against Passive Pete costs big money over time.',
      },
    },
  },
  {
    id: 'h2',
    title: 'Respecting a Nit’s Turn Raise (Baluga Fold)',
    heroPos: 'CO',
    villainId: 'tina',
    villainPos: 'BTN',
    hero: [
      { rank: 'A', suit: 'h' },
      { rank: 'Q', suit: 'h' },
    ],
    villain: [
      { rank: '7', suit: 's' },
      { rank: '7', suit: 'c' },
    ],
    board: [
      { rank: 'Q', suit: 'd' },
      { rank: '7', suit: 'h' },
      { rank: '2', suit: 's' },
      { rank: '4', suit: 'c' },
      { rank: '9', suit: 'd' },
    ],
    processOverResultsNote: null,
    streets: {
      preflop: {
        pot: 3,
        facingBet: 2,
        villainActionText: 'Folded to you in the Cutoff. Tight Tina sits on the Button.',
        raiseSize: 6,
        goodActions: ['raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Standard open-raise with AQs from the Cutoff.',
        feedbackBad: 'AQs is a clear Tier 1 open-raise from the Cutoff.',
      },
      flop: {
        facingBet: 0,
        villainActionText: 'Flop Q-7-2 rainbow. You act first against Tight Tina.',
        betSize: 8,
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Solid flop value bet with Top Pair Top Kicker on a dry board.',
        feedbackBad: 'Top Pair Top Kicker on Q-7-2 rainbow should bet for value.',
      },
      turn: {
        facingBet: 28,
        villainActionText: 'Turn is blank 4c. Tight Tina suddenly fires a massive $28 overbet/raise!',
        raiseSize: 65,
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Elite Baluga fold! Tight Tina only plays back huge on dry turns with sets (77, 22) or two pair.',
        feedbackBad: 'Warning: When a Nit puts massive chips in on a dry turn, one pair is almost always crushed by a set.',
      },
      river: {
        facingBet: 45,
        villainActionText: 'River 9d. Tight Tina bets $45 into the pot.',
        raiseSize: 95,
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good discipline finally letting go against a Nit’s heavy value line.',
        feedbackBad: 'Calling off a Nit’s river barrel with one pair burns money - she indeed flopped a Set of Sevens.',
      },
    },
  },
  {
    id: 'h3',
    title: 'Bluff-Catching a Maniac',
    heroPos: 'BTN',
    villainId: 'mike',
    villainPos: 'CO',
    hero: [
      { rank: 'A', suit: 'c' },
      { rank: 'J', suit: 'd' },
    ],
    villain: [
      { rank: '8', suit: 'h' },
      { rank: '6', suit: 'h' },
    ],
    board: [
      { rank: 'J', suit: 's' },
      { rank: '7', suit: 'c' },
      { rank: '2', suit: 'd' },
      { rank: '5', suit: 's' },
      { rank: '3', suit: 'c' },
    ],
    processOverResultsNote: null,
    streets: {
      preflop: {
        pot: 9,
        facingBet: 6,
        villainActionText: 'Maniac Mike raises to $6 from the Cutoff. You hold AJo on the Button.',
        raiseSize: 18,
        goodActions: ['call', 'raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Strong play with AJo in position against a Maniac’s super-wide opening range.',
        feedbackBad: 'AJo crushes Maniac Mike’s loose opening range - never fold this on the Button.',
      },
      flop: {
        facingBet: 10,
        villainActionText: 'Flop J-7-2 rainbow. Maniac Mike immediately fires $10.',
        raiseSize: 28,
        goodActions: ['call', 'raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Smart call! Keeping Maniac Mike’s bluffs in the pot with Top Pair Top Kicker prints money.',
        feedbackBad: 'You flopped Top Pair Top Kicker against an over-bluffing Maniac - never fold here!',
      },
      turn: {
        facingBet: 20,
        villainActionText: 'Turn 5s. Maniac Mike barrels again for $20.',
        raiseSize: 52,
        goodActions: ['call'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Composed bluff-catch! Let Maniac Mike keep firing his air into your Top Pair.',
        feedbackBad: 'Against a Maniac firing relentlessly, calling down with Top Pair Ace Kicker is huge +EV.',
      },
      river: {
        facingBet: 34,
        villainActionText: 'River 3c (no flush, no straight). Maniac Mike blasts $34!',
        raiseSize: 80,
        goodActions: ['call'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Ice-cold hero call! Maniac Mike shows 8-6 high busted bluff and you drag the whole pot.',
        feedbackBad: 'Folding Top Pair Top Kicker to a known Maniac on a brick river lets him run over the table.',
      },
    },
  },
  {
    id: 'h4',
    title: 'Calling a +EV Nut Flush Draw With Pot Odds',
    heroPos: 'CO',
    villainId: 'sam',
    villainPos: 'UTG',
    hero: [
      { rank: 'A', suit: 'h' },
      { rank: '9', suit: 'h' },
    ],
    villain: [
      { rank: 'K', suit: 's' },
      { rank: 'Q', suit: 'd' },
    ],
    board: [
      { rank: 'K', suit: 'h' },
      { rank: '7', suit: 'h' },
      { rank: '2', suit: 'c' },
      { rank: '4', suit: 'd' },
      { rank: 'T', suit: 'h' },
    ],
    processOverResultsNote: null,
    streets: {
      preflop: {
        pot: 9,
        facingBet: 6,
        villainActionText: 'Solid Sam opens $6 from UTG. You have A9s in the Cutoff.',
        raiseSize: 18,
        goodActions: ['call'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Clean in-position call with suited Ace A9s - great nut flush playability.',
        feedbackBad: 'A9s plays profitably as an in-position call against a standard open.',
      },
      flop: {
        facingBet: 5,
        villainActionText: 'Flop Kh-7h-2c. Solid Sam fires a small $5 C-bet into $15.',
        raiseSize: 16,
        goodActions: ['call', 'raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Pure math win! Calling $5 into $15 needs about 20% equity, and your 9-out Nut Flush Draw has 35%!',
        feedbackBad: 'You have 9 clean Nut Flush outs (about 35% equity) against a tiny 33% C-bet - never fold!',
      },
      turn: {
        facingBet: 6,
        villainActionText: 'Turn 4d. Solid Sam fires a small $6 blocker bet into $25.',
        raiseSize: 20,
        goodActions: ['call'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Mathematically +EV call! You need about 16.2% equity and hold 19.6% exact river equity plus huge implied odds.',
        feedbackBad: 'Sam’s small turn bet gives you better than 5-to-1 odds - your Nut Flush Draw easily beats the price.',
      },
      river: {
        facingBet: 0,
        villainActionText: 'River Th completes your Nut Flush! Solid Sam checks to you.',
        betSize: 26,
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Boom! You hit the Nut Flush and extracted thick river value from Sam’s Top Pair King-Queen.',
        feedbackBad: 'Always value bet the Nut Flush when checked to on the river!',
      },
    },
  },
  {
    id: 'h5',
    title: 'Disciplined Fold on an Overpriced Gutshot',
    heroPos: 'BTN',
    villainId: 'sam',
    villainPos: 'HJ',
    hero: [
      { rank: 'Q', suit: 'd' },
      { rank: '9', suit: 'c' },
    ],
    villain: [
      { rank: 'A', suit: 's' },
      { rank: 'K', suit: 'd' },
    ],
    board: [
      { rank: 'K', suit: 'h' },
      { rank: 'J', suit: 's' },
      { rank: '4', suit: 'd' },
      { rank: '2', suit: 's' },
      { rank: '7', suit: 'c' },
    ],
    processOverResultsNote: null,
    streets: {
      preflop: {
        pot: 9,
        facingBet: 6,
        villainActionText: 'Solid Sam opens $6 from Hijack. You hold Q9o on the Button.',
        raiseSize: 18,
        goodActions: ['call'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good Button call in position with playable Q9o.',
        feedbackBad: 'Calling in position on the Button with Q9o is a reasonable low-risk play.',
      },
      flop: {
        facingBet: 12,
        villainActionText: 'Flop Kh-Js-4d. You have only a 4-out gutshot (needs a Ten). Solid Sam bets big ($12 into $15).',
        raiseSize: 32,
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Disciplined math fold! A $12 bet into $15 demands 30.8% equity, while your 4-out gutshot only has about 16.5%.',
        feedbackBad: 'Chasing a 4-out gutshot against an 80% pot bet is heavily -EV. Fold and wait for a better spot!',
      },
      turn: {
        facingBet: 24,
        villainActionText: 'Turn 2s bricks off. Solid Sam fires $24 into $39.',
        raiseSize: 60,
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Smart escape! With only 4 outs left (about 8.7% river equity), folding saves your stack.',
        feedbackBad: 'Paying $24 for an 8.7% gutshot is a major leak.',
      },
      river: {
        facingBet: 30,
        villainActionText: 'River 7c misses. Solid Sam bets $30.',
        raiseSize: 70,
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Easy river fold with Queen-high.',
        feedbackBad: 'Never hero-call Queen-high against a TAG’s triple barrel.',
      },
    },
  },
  {
    id: 'h6',
    title: 'Process Over Results: Pocket Aces Cooler',
    heroPos: 'HJ',
    villainId: 'pete',
    villainPos: 'BB',
    hero: [
      { rank: 'A', suit: 's' },
      { rank: 'A', suit: 'd' },
    ],
    villain: [
      { rank: 'J', suit: 'c' },
      { rank: 'J', suit: 'd' },
    ],
    board: [
      { rank: '9', suit: 's' },
      { rank: '6', suit: 'c' },
      { rank: '2', suit: 'd' },
      { rank: '4', suit: 'h' },
      { rank: 'J', suit: 'h' },
    ],
    processOverResultsNote:
      'Bad Beat Alert! Passive Pete spiked a 2-outer Jack on the river (4.3% chance). In poker, you control your DECISIONS, not the river card - getting value with Pocket Aces as an 88%+ favorite is an A+ decision every single time!',
    streets: {
      preflop: {
        pot: 3,
        facingBet: 2,
        villainActionText: 'You are dealt Pocket Aces in the Hijack!',
        raiseSize: 8,
        goodActions: ['raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Always raise Pocket Aces to build the pot.',
        feedbackBad: 'Never limp or fold Pocket Aces - raise for maximum value.',
      },
      flop: {
        facingBet: 0,
        villainActionText: 'Flop 9s-6c-2d. Passive Pete checks to your Overpair Aces.',
        betSize: 12,
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Great value bet! Overpair Aces crushes Pete’s calling range.',
        feedbackBad: 'Bet your Overpair Aces for value on a clean 9-6-2 board.',
      },
      turn: {
        facingBet: 0,
        villainActionText: 'Turn 4h. Passive Pete checks again.',
        betSize: 26,
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: '100% +EV decision! You are an about 95% favorite against Pete’s Pocket Jacks heading to the river.',
        feedbackBad: 'Keep betting for value - you are a massive favorite here.',
      },
      river: {
        facingBet: 24,
        villainActionText: 'River Jh lands and Passive Pete leads out $24 into $92.',
        raiseSize: 60,
        goodActions: ['call', 'raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Solid price to call with Overpair Aces (needs <17% equity). Even though Pete rivered a 2-outer Set of Jacks, your process was completely sound!',
        feedbackBad: 'Folding Overpair Aces for a quarter-pot bet on a safe runout is too tight - losing to a 2-outer is just variance.',
      },
    },
  },
  {
    id: 'h7',
    title: 'Semi-Bluffing a 15-Out Monster Combo Draw',
    heroPos: 'BTN',
    villainId: 'mike',
    villainPos: 'BB',
    hero: [
      { rank: '9', suit: 's' },
      { rank: '8', suit: 's' },
    ],
    villain: [
      { rank: 'Q', suit: 'd' },
      { rank: '7', suit: 'd' },
    ],
    board: [
      { rank: '7', suit: 's' },
      { rank: '6', suit: 's' },
      { rank: '2', suit: 'c' },
      { rank: 'T', suit: 'd' },
      { rank: 'K', suit: 'c' },
    ],
    processOverResultsNote: null,
    streets: {
      preflop: {
        pot: 3,
        facingBet: 2,
        villainActionText: 'Folded to you on the Button with suited connector 98s.',
        raiseSize: 6,
        goodActions: ['raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Textbook Button open with 98s.',
        feedbackBad: '98s is a premier Button open-raise.',
      },
      flop: {
        facingBet: 0,
        villainActionText: 'Flop 7s-6s-2c! You flop a massive 15-out Flush + OESD Combo Draw. Mike checks.',
        betSize: 9,
        goodActions: ['bet'],
        goodIntent: 'bluff',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Textbook semi-bluff! With 15 clean outs (54%+ equity), betting builds fold equity AND swells the pot when you hit.',
        feedbackBad: 'Play monster combo draws aggressively as semi-bluffs - you have over 54% raw equity!',
      },
      turn: {
        facingBet: 0,
        villainActionText: 'Turn Td drills your Ten-High Straight! Mike checks to you.',
        betSize: 22,
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Hammer the turn for value now that your Straight arrived!',
        feedbackBad: 'You made a concealed Straight - bet big for value!',
      },
      river: {
        facingBet: 0,
        villainActionText: 'River Kc. Mike checks to you.',
        betSize: 40,
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Clean river value bet! Mike pays off with his pair of Sevens.',
        feedbackBad: 'Always value bet a made Straight on a non-paired, non-flush river!',
      },
    },
  },
  {
    id: 'h8',
    title: 'Exploiting a Nit With Blind Steal & Dry C-Bet',
    heroPos: 'BTN',
    villainId: 'tina',
    villainPos: 'BB',
    hero: [
      { rank: 'K', suit: 'h' },
      { rank: 'T', suit: 'h' },
    ],
    villain: [
      { rank: '8', suit: 'd' },
      { rank: '5', suit: 'c' },
    ],
    board: [
      { rank: 'A', suit: 's' },
      { rank: '6', suit: 'd' },
      { rank: '2', suit: 'c' },
      { rank: '9', suit: 's' },
      { rank: '3', suit: 'h' },
    ],
    processOverResultsNote: null,
    streets: {
      preflop: {
        pot: 3,
        facingBet: 2,
        villainActionText: 'Folded to you on the Button with KTs. Tight Tina is in the Big Blind.',
        raiseSize: 6,
        goodActions: ['raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Relentless Button raise against a Nit in the BB prints blind-steal profit.',
        feedbackBad: 'Always open-raise KTs on the Button, especially attacking a Nit’s Big Blind.',
      },
      flop: {
        facingBet: 0,
        villainActionText: 'Flop As-6d-2c rainbow. Tight Tina checks to you.',
        betSize: 5,
        goodActions: ['bet'],
        goodIntent: 'bluff',
        villainResponseOnAggro: 'fold',
        feedbackGood: 'Textbook 33% range C-bet on a Dry Ace-high board! Tight Tina folds immediately and you win uncontested.',
        feedbackBad: 'On A-6-2 rainbow, you hold massive Range Advantage and Tight Tina over-folds - a small C-bet takes it down instantly.',
      },
      turn: {
        facingBet: 0,
        villainActionText: 'Turn 9s. Tight Tina checks.',
        betSize: 8,
        goodActions: ['bet', 'check'],
        goodIntent: 'bluff',
        villainResponseOnAggro: 'fold',
        feedbackGood: 'Delayed pressure forces Tina off her missed hands.',
        feedbackBad: 'Keep applying small pressure when a Nit shows zero interest.',
      },
      river: {
        facingBet: 0,
        villainActionText: 'River 3h. Tight Tina checks.',
        betSize: 10,
        goodActions: ['check', 'bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'fold',
        feedbackGood: 'King-high wins at showdown against Tina’s 8-5.',
        feedbackBad: 'No need to fold when checked to!',
      },
    },
  },
  {
    id: 'h9',
    title: 'Never Bluff a Calling Station',
    heroPos: 'CO',
    villainId: 'pete',
    villainPos: 'BB',
    hero: [
      { rank: 'Q', suit: 'h' },
      { rank: 'J', suit: 'h' },
    ],
    villain: [
      { rank: '7', suit: 'c' },
      { rank: '8', suit: 'c' },
    ],
    board: [
      { rank: 'K', suit: 'd' },
      { rank: '7', suit: 's' },
      { rank: '4', suit: 'c' },
      { rank: '2', suit: 'd' },
      { rank: '6', suit: 's' },
    ],
    processOverResultsNote: null,
    streets: {
      preflop: {
        pot: 3,
        facingBet: 2,
        villainActionText: 'Folded to you in the Cutoff with QJs. Passive Pete is in the Big Blind.',
        raiseSize: 6,
        goodActions: ['raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Strong open with suited broadway QJs.',
        feedbackBad: 'QJs is a mandatory Cutoff open-raise.',
      },
      flop: {
        facingBet: 0,
        villainActionText: 'Flop Kd-7s-4c rainbow. You missed completely (Q-high). Passive Pete checks.',
        betSize: 5,
        goodActions: ['check', 'bet'],
        goodIntent: 'bluff',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Reasonable flop play - against Passive Pete, checking back air saves chips when he has any pair.',
        feedbackBad: 'No need to fold when checked to.',
      },
      turn: {
        facingBet: 0,
        villainActionText: 'Turn 2d bricks completely. Passive Pete checks - remember, he hates folding any pair.',
        betSize: 14,
        goodActions: ['check'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Disciplined check back! You have zero draw equity and zero fold equity against a Calling Station.',
        feedbackBad: 'Rule #1 vs Calling Stations: Do NOT fire multi-street bluffs with air - Pete calls with his 7x every time.',
      },
      river: {
        facingBet: 0,
        villainActionText: 'River 6s misses you completely. Passive Pete checks.',
        betSize: 20,
        goodActions: ['check'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Smart give-up! Saving $20 on the river against a Calling Station is pure long-term profit.',
        feedbackBad: 'Bluffing the river into Passive Pete just donates chips to his pair of Sevens.',
      },
    },
  },
  {
    id: 'h10',
    title: 'Two Pair Max Value Showdown',
    heroPos: 'CO',
    villainId: 'sam',
    villainPos: 'BTN',
    hero: [
      { rank: 'K', suit: 'd' },
      { rank: 'Q', suit: 'd' },
    ],
    villain: [
      { rank: 'A', suit: 'h' },
      { rank: 'K', suit: 'h' },
    ],
    board: [
      { rank: 'K', suit: 's' },
      { rank: 'Q', suit: 'c' },
      { rank: '5', suit: 'd' },
      { rank: '3', suit: 's' },
      { rank: '8', suit: 'c' },
    ],
    processOverResultsNote: null,
    streets: {
      preflop: {
        pot: 3,
        facingBet: 2,
        villainActionText: 'Final Hand! Folded to you in the Cutoff with KQs. Solid Sam is on the Button.',
        raiseSize: 6,
        goodActions: ['raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Clean Cutoff open-raise with KQs.',
        feedbackBad: 'KQs is a strong Tier 2 open-raise from the Cutoff.',
      },
      flop: {
        facingBet: 0,
        villainActionText: 'Flop Ks-Qc-5d - you smash Top Two Pair! You act first against Solid Sam.',
        betSize: 9,
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Great value bet! Build the pot right away with Top Two Pair.',
        feedbackBad: 'Don’t slowplay Top Two Pair on a King-Queen flop - start extracting value from AK, KJ, and QJ.',
      },
      turn: {
        facingBet: 0,
        villainActionText: 'Turn 3s. Solid Sam called your flop bet.',
        betSize: 22,
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Strong turn value barrel! Sam’s Top Pair Top Kicker (AK) cannot fold.',
        feedbackBad: 'Keep firing for value on a safe turn brick with Top Two Pair.',
      },
      river: {
        facingBet: 0,
        villainActionText: 'River 8c - no straights or flushes got there.',
        betSize: 48,
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Textbook three-street value! You stack Sam’s AK with Kings & Queens Two Pair.',
        feedbackBad: 'Always bet Top Two Pair on a clean river to get paid by Top Pair!',
      },
    },
  },
];

const STREET_ORDER = ['preflop', 'flop', 'turn', 'river'];
const BIG_BLIND = 2;
const STARTING_STACK = 200;
const PA_PREFILL_STORAGE_KEY = 'sp_pa_prefill_hand_v1';

function FeltCard({
  rank,
  suit,
  faceDown = false,
  size = 'medium',
  cardBack = 'blue',
  fourColorDeck = false,
}) {
  const palette = getSuitPalette(suit, fourColorDeck, false);
  const showFourColorAccent = !faceDown && fourColorDeck;
  return (
    <div
      style={{
        position: 'relative',
        display: 'inline-flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 3,
      }}
    >
      <div
        style={{
          borderRadius: 8,
          padding: showFourColorAccent ? 2 : 0,
          border: showFourColorAccent ? `2px solid ${palette.border}` : '2px solid transparent',
          background: showFourColorAccent ? palette.bg : 'transparent',
          transition: 'border-color 0.15s ease, background 0.15s ease',
        }}
      >
        <Card
          rank={rank}
          suit={suit}
          faceDown={faceDown}
          size={size}
          cardBack={cardBack}
        />
      </div>
      {!faceDown && (
        <span
          aria-hidden="true"
          style={{
            fontSize: size === 'small' ? 10.5 : 11.5,
            fontWeight: 900,
            lineHeight: 1,
            padding: '2px 5px',
            borderRadius: 4,
            color: palette.fg,
            background: showFourColorAccent ? palette.bg : 'rgba(6, 16, 31, 0.85)',
            border: `1px solid ${showFourColorAccent ? palette.border : 'rgba(148, 163, 184, 0.28)'}`,
            letterSpacing: '0.02em',
          }}
        >
          {rank}
          {palette.symbol}
        </span>
      )}
    </div>
  );
}

export default function FeltLabPracticeTable({ initialTier = 1, onComplete }) {
  const router = useRouter();
  const [prefs, updatePrefs] = useAcademyPrefs();
  const clampedInit = Math.min(5, Math.max(1, Number(initialTier) || 1));
  const [tier, setTier] = useState(clampedInit);
  const [trainingWheelsHelperOn, setTrainingWheelsHelperOn] = useState(clampedInit <= 2);
  const soundTimersRef = useRef([]);
  const prevInitialTierRef = useRef(clampedInit);

  const clearSoundTimers = useCallback(() => {
    soundTimersRef.current.forEach((id) => clearTimeout(id));
    soundTimersRef.current = [];
  }, []);

  useEffect(() => () => clearSoundTimers(), [clearSoundTimers]);

  const playCue = useCallback(
    (cueName, delayMs = 0) => {
      if (prefs.soundMuted) return;
      const trigger = () => {
        try {
          trainingSounds.play(cueName);
        } catch {
          // Ignore audio context errors in restricted webviews
        }
      };
      if (delayMs > 0) {
        const timerId = setTimeout(trigger, delayMs);
        soundTimersRef.current.push(timerId);
      } else {
        trigger();
      }
    },
    [prefs.soundMuted]
  );

  const [handIdx, setHandIdx] = useState(0);
  const [street, setStreet] = useState('preflop'); // 'preflop' | 'flop' | 'turn' | 'river' | 'showdown'
  const [foldedOnStreet, setFoldedOnStreet] = useState(null);
  const [pot, setPot] = useState(MATCH_HANDS[0].streets.preflop.pot);
  const [heroStack, setHeroStack] = useState(STARTING_STACK);
  const [villainStack, setVillainStack] = useState(STARTING_STACK);
  const [handStartStacks, setHandStartStacks] = useState({
    hero: STARTING_STACK,
    villain: STARTING_STACK,
  });
  const [scoredEndStacks, setScoredEndStacks] = useState(null);
  const [isPracticeReplay, setIsPracticeReplay] = useState(false);
  const [replayDecisionLog, setReplayDecisionLog] = useState([]);
  const [inspectedArchetype, setInspectedArchetype] = useState(null);
  const [betIntent, setBetIntent] = useState('value'); // 'value' | 'bluff' (Phase 4 wheel)
  const [lastFeedback, setLastFeedback] = useState(null);
  const [handOutcome, setHandOutcome] = useState(null);
  const [decisionLog, setDecisionLog] = useState([]);
  const [matchFinished, setMatchFinished] = useState(false);
  const [completionFired, setCompletionFired] = useState(false);
  const [copiedHandLog, setCopiedHandLog] = useState(false);
  const [savedToNotes, setSavedToNotes] = useState(false);
  const [championBadgeAwarded, setChampionBadgeAwarded] = useState(null);

  const matchLength = tier === 5 ? 10 : 5;
  const hand = MATCH_HANDS[handIdx % MATCH_HANDS.length];
  const villain = AI_PLAYERS[hand.villainId];
  const inspectedPlayer = inspectedArchetype ? AI_PLAYERS[inspectedArchetype] || null : null;
  const streetCfg = street !== 'showdown' ? hand.streets[street] : null;

  const toggleInspectArchetype = (archetypeId) => {
    if (!archetypeId || !AI_PLAYERS[archetypeId]) return;
    setInspectedArchetype((prev) => (prev === archetypeId ? null : archetypeId));
  };

  const visibleBoard = useMemo(() => {
    const effectiveStreet = street === 'showdown' && foldedOnStreet ? foldedOnStreet : street;
    if (effectiveStreet === 'preflop') return [];
    if (effectiveStreet === 'flop') return hand.board.slice(0, 3);
    if (effectiveStreet === 'turn') return hand.board.slice(0, 4);
    return hand.board;
  }, [hand, street, foldedOnStreet]);

  const heroEval = useMemo(
    () => evaluateBestHand(hand.hero, visibleBoard),
    [hand.hero, visibleBoard]
  );

  const boardTexture = useMemo(() => classifyBoardTexture(visibleBoard), [visibleBoard]);

  const outsInfo = useMemo(
    () => estimateHeroOuts(hand.hero, visibleBoard, heroEval),
    [hand.hero, visibleBoard, heroEval]
  );

  const potOddsHud = useMemo(() => {
    if (!streetCfg || !streetCfg.facingBet || street === 'preflop' || street === 'river') {
      return null;
    }
    const callAmt = streetCfg.facingBet;
    const potBeforeBet = Math.max(1, pot - callAmt);
    const req = requiredEquity(callAmt, potBeforeBet);
    const price = priceOfCall(callAmt, pot);
    const drawEq =
      street === 'flop' ? hitByRiver(outsInfo.outs) : hitOnRiver(outsInfo.outs);
    return {
      callAmt,
      req,
      price,
      drawEq,
      outs: outsInfo.outs,
      outsLabel: outsInfo.label,
      isProfitableDraw: outsInfo.outs > 0 && drawEq >= req,
    };
  }, [streetCfg, street, pot, outsInfo]);

  const trainingWheelsHelper = useMemo(() => {
    if (tier > 2 || !trainingWheelsHelperOn || !streetCfg || street === 'showdown') {
      return null;
    }
    const callAmt = Number(streetCfg.facingBet || 0);
    const potSize = Number(pot || 0);
    const reqEquityPct =
      callAmt > 0 && potSize + callAmt > 0 ? (callAmt / (potSize + callAmt)) * 100 : 0;
    const roundedReq = Math.round(reqEquityPct);
    const drawEqPct =
      outsInfo.outs > 0 && (street === 'flop' || street === 'turn')
        ? Math.round(
            (street === 'flop' ? hitByRiver(outsInfo.outs) : hitOnRiver(outsInfo.outs)) * 100
          )
        : null;
    return {
      facingBet: callAmt > 0,
      potSize,
      callAmt,
      reqEquityPct,
      roundedReq,
      outs: outsInfo.outs,
      outsLabel: outsInfo.label,
      drawEqPct,
      guidance:
        callAmt > 0
          ? `Need ${roundedReq}% Equity To Call`
          : 'No Bet To Call - Free Check Available',
    };
  }, [tier, trainingWheelsHelperOn, streetCfg, street, pot, outsInfo]);

  const resetTableForTier = useCallback(
    (nextTier, options = {}) => {
      setTier(nextTier);
      setTrainingWheelsHelperOn(nextTier <= 2);
      setHandIdx(0);
      setStreet('preflop');
      setFoldedOnStreet(null);
      setPot(MATCH_HANDS[0].streets.preflop.pot);
      setHeroStack(STARTING_STACK);
      setVillainStack(STARTING_STACK);
      setHandStartStacks({ hero: STARTING_STACK, villain: STARTING_STACK });
      setScoredEndStacks(null);
      setIsPracticeReplay(false);
      setReplayDecisionLog([]);
      setInspectedArchetype(null);
      setBetIntent('value');
      setLastFeedback(null);
      setHandOutcome(null);
      setDecisionLog([]);
      setMatchFinished(false);
      setCompletionFired(false);
      setCopiedHandLog(false);
      setSavedToNotes(false);
      setChampionBadgeAwarded(null);
      if (!options.silent) {
        playCue('deal');
      }
    },
    [playCue]
  );

  useEffect(() => {
    const next = Math.min(5, Math.max(1, Number(initialTier) || 1));
    if (next !== prevInitialTierRef.current) {
      prevInitialTierRef.current = next;
      resetTableForTier(next, { silent: true });
    }
  }, [initialTier, resetTableForTier]);

  const loadHandAt = (nextIdx, nextStacksOverride = null) => {
    const nextHand = MATCH_HANDS[nextIdx % MATCH_HANDS.length];
    const startHero = nextStacksOverride ? nextStacksOverride.hero : heroStack;
    const startVillain = nextStacksOverride ? nextStacksOverride.villain : villainStack;
    if (nextStacksOverride) {
      setHeroStack(startHero);
      setVillainStack(startVillain);
    }
    setHandStartStacks({ hero: startHero, villain: startVillain });
    setScoredEndStacks(null);
    setIsPracticeReplay(false);
    setReplayDecisionLog([]);
    setHandIdx(nextIdx);
    setStreet('preflop');
    setFoldedOnStreet(null);
    setPot(nextHand.streets.preflop.pot);
    setBetIntent('value');
    setLastFeedback(null);
    setHandOutcome(null);
    setCopiedHandLog(false);
    setSavedToNotes(false);
    playCue('deal');
  };

  const handleReplayCurrentHand = () => {
    setIsPracticeReplay(true);
    setStreet('preflop');
    setFoldedOnStreet(null);
    setPot(hand.streets.preflop.pot);
    setHeroStack(handStartStacks.hero);
    setVillainStack(handStartStacks.villain);
    setBetIntent('value');
    setLastFeedback(null);
    setHandOutcome(null);
    setReplayDecisionLog([]);
    setCopiedHandLog(false);
    setSavedToNotes(false);
    playCue('deal');
  };

  const finishHandToShowdown = (
    finalPot,
    reason,
    winnerOverride = null,
    prePotHeroStack = heroStack,
    prePotVillainStack = villainStack,
    handWasCorrect = true,
    foldStreet = null
  ) => {
    setFoldedOnStreet(foldStreet);
    setStreet('showdown');
    const dealtBoard =
      foldStreet === 'preflop'
        ? []
        : foldStreet === 'flop'
        ? hand.board.slice(0, 3)
        : foldStreet === 'turn'
        ? hand.board.slice(0, 4)
        : hand.board;
    const hFinal = evaluateBestHand(hand.hero, dealtBoard);
    const vFinal = evaluateBestHand(hand.villain, dealtBoard);
    let winner = winnerOverride;
    if (!winner) {
      const cmp = compareScoreVectors(hFinal.score, vFinal.score);
      winner = cmp > 0 ? 'hero' : cmp < 0 ? 'villain' : 'split';
    }

    let endHero = prePotHeroStack;
    let endVillain = prePotVillainStack;
    if (winner === 'hero') {
      endHero += finalPot;
    } else if (winner === 'villain') {
      endVillain += finalPot;
    } else {
      endHero += Math.floor(finalPot / 2);
      endVillain += Math.ceil(finalPot / 2);
    }

    setHeroStack(endHero);
    setVillainStack(endVillain);
    if (!isPracticeReplay) {
      setScoredEndStacks({ hero: endHero, villain: endVillain });
      if (!getAccessToken()) {
        recordGuestFeltLabHand({ correct: Boolean(handWasCorrect) });
      }
    }

    setHandOutcome({
      winner,
      reason,
      finalPot,
      heroLabel: hFinal.label,
      villainLabel: vFinal.label,
      processNote: hand.processOverResultsNote,
      isReplay: isPracticeReplay,
    });
  };

  const handleHeroAction = (actionType) => {
    if (!streetCfg || street === 'showdown') return;

    const isGoodAction = streetCfg.goodActions.includes(actionType);
    const intentMismatch =
      tier === 4 &&
      (actionType === 'bet' || actionType === 'raise') &&
      streetCfg.goodIntent &&
      betIntent !== streetCfg.goodIntent;

    const isCorrect = isGoodAction && !intentMismatch;
    const prevHandDecisions = decisionLog.filter((d) => d.handNumber === handIdx + 1);
    const handWasCorrect = isCorrect && prevHandDecisions.every((d) => d.isCorrect);

    playCue('chipClick');
    if (tier < 5 || isPracticeReplay) {
      playCue(isCorrect ? 'correct' : 'incorrect', 85);
    }

    let feedbackText = isGoodAction ? streetCfg.feedbackGood : streetCfg.feedbackBad;
    if (intentMismatch) {
      feedbackText = `Right action, check your intent! Here you are betting for ${
        streetCfg.goodIntent === 'value' ? 'VALUE (getting called by worse)' : 'a BLUFF / SEMI-BLUFF (folding out better)'
      }.`;
    }

    const logEntry = {
      handNumber: handIdx + 1,
      handTitle: hand.title,
      street,
      action: actionType,
      isCorrect,
      feedback: feedbackText,
      hadBadBeat: Boolean(hand.processOverResultsNote),
    };

    if (isPracticeReplay) {
      setReplayDecisionLog((prev) => [...prev, logEntry]);
      setLastFeedback({ isCorrect, text: feedbackText });
    } else {
      setDecisionLog((prev) => [...prev, logEntry]);
      if (tier < 5) {
        setLastFeedback({ isCorrect, text: feedbackText });
      }
    }

    let nextPot = pot;
    let nextHeroStack = heroStack;
    let nextVillainStack = villainStack;

    if (actionType === 'fold') {
      finishHandToShowdown(
        nextPot,
        `You folded on the ${street}.`,
        'villain',
        nextHeroStack,
        nextVillainStack,
        handWasCorrect,
        street
      );
      return;
    }

    if (actionType === 'call') {
      const amt = streetCfg.facingBet || 0;
      nextHeroStack = Math.max(0, nextHeroStack - amt);
      nextPot += amt;
    } else if (actionType === 'bet' || actionType === 'raise') {
      const amt = actionType === 'raise' ? streetCfg.raiseSize || 6 : streetCfg.betSize || 8;
      nextHeroStack = Math.max(0, nextHeroStack - amt);
      nextPot += amt;

      if (streetCfg.villainResponseOnAggro === 'fold') {
        setPot(nextPot);
        finishHandToShowdown(
          nextPot,
          `${villain.name} folded to your ${street} aggression!`,
          'hero',
          nextHeroStack,
          nextVillainStack,
          handWasCorrect,
          street
        );
        return;
      }

      // Villain calls Hero's bet/raise
      const villainCall = Math.max(0, amt - (streetCfg.facingBet || 0));
      nextVillainStack = Math.max(0, nextVillainStack - villainCall);
      nextPot += villainCall;
    }

    // Advance street
    const curPos = STREET_ORDER.indexOf(street);
    if (curPos < STREET_ORDER.length - 1) {
      const nextStreet = STREET_ORDER[curPos + 1];
      const nextStreetCfg = hand.streets[nextStreet];
      const vBet = nextStreetCfg?.facingBet || 0;
      if (vBet > 0) {
        nextVillainStack = Math.max(0, nextVillainStack - vBet);
        nextPot += vBet;
      }
      setHeroStack(nextHeroStack);
      setVillainStack(nextVillainStack);
      setPot(nextPot);
      setStreet(nextStreet);
      playCue('deal', 170);
    } else {
      setPot(nextPot);
      finishHandToShowdown(
        nextPot,
        'Showdown reached - best 5-card hand wins the pot!',
        null,
        nextHeroStack,
        nextVillainStack,
        handWasCorrect
      );
    }
  };

  const handleContinueAfterHand = () => {
    const authoritativeStacks = scoredEndStacks || { hero: heroStack, villain: villainStack };
    if (handIdx + 1 >= matchLength) {
      setHeroStack(authoritativeStacks.hero);
      setVillainStack(authoritativeStacks.villain);
      setIsPracticeReplay(false);
      setMatchFinished(true);
      if (!completionFired) {
        setCompletionFired(true);
        const totalDecisions = decisionLog.length;
        const decisionsCorrect = decisionLog.filter((d) => d.isCorrect).length;
        const pctScore = totalDecisions > 0 ? Math.round((decisionsCorrect / totalDecisions) * 100) : 0;
        playCue(pctScore >= 80 ? 'mastery' : 'levelUp', 60);
        let runBestStreak = 0;
        let curStreak = 0;
        decisionLog.forEach((d) => {
          if (d.isCorrect) {
            curStreak += 1;
            if (curStreak > runBestStreak) runBestStreak = curStreak;
          } else {
            curStreak = 0;
          }
        });

        const persistFeltLabRun = async () => {
          try {
            if (getAccessToken()) {
              const res = await authedFetch('/api/training/academy/lab-run', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  labId: 'felt-lab',
                  mode: `tier_${tier}`,
                  tier,
                  correctCount: decisionsCorrect,
                  totalCount: totalDecisions,
                  accuracyPct: pctScore,
                  bestStreak: runBestStreak,
                  metadata: { handsPlayed: matchLength, finalStack: authoritativeStacks.hero },
                }),
              });
              const data = res && res.ok ? await res.json() : null;
              if (data?.badgeAwarded) {
                setChampionBadgeAwarded(data.badgeAwarded);
              }
            }
          } catch {
            // Preserve completion notification even on network failure
          } finally {
            onComplete?.({
              handsPlayed: matchLength,
              decisionsCorrect,
              totalDecisions,
            });
          }
        };
        persistFeltLabRun();
      }
    } else {
      loadHandAt(handIdx + 1, authoritativeStacks);
    }
  };

  const formatCardListText = (cards) =>
    (cards || []).map((c) => (typeof c === 'string' ? c : `${c.rank}${c.suit}`)).join(' ');

  const buildHandSummaryText = () => {
    if (!handOutcome) return '';
    return [
      `[Smarter.Poker 15-Sec Hand Log] Felt Lab Tier ${tier} - $1/$2 6-Max`,
      `Seat: Hero (${hand.heroPos || 'BTN'}) vs ${villain.name} (${villain.style})`,
      `Hero Hand: ${formatCardListText(hand.hero)} | Board: ${formatCardListText(visibleBoard) || 'Preflop Fold'}`,
      `Final Pot: $${handOutcome.finalPot} | Result: ${handOutcome.heroLabel}`,
      `Coach Note: ${handOutcome.processNote || handOutcome.reason}`,
    ].join('\n');
  };

  const handleAnalyzeInPersonalAssistant = () => {
    if (!handOutcome) return;
    const summaryText = buildHandSummaryText();
    const payload = {
      source: 'academy_felt_lab',
      tier,
      handTitle: hand.title,
      heroPosition: hand.heroPos || 'BTN',
      villainName: villain.name,
      villainStyle: villain.style,
      heroCards: formatCardListText(hand.hero),
      boardCards: formatCardListText(visibleBoard) || 'Preflop Fold',
      finalPot: handOutcome.finalPot,
      heroLabel: handOutcome.heroLabel,
      coachNote: handOutcome.processNote || handOutcome.reason,
      summaryText,
      createdAt: new Date().toISOString(),
    };
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.setItem(PA_PREFILL_STORAGE_KEY, JSON.stringify(payload));
      }
    } catch {
      // Ignore private-browsing storage restrictions
    }
    router.push('/hub/personal-assistant/review');
  };

  const handleSaveToSessionNotes = () => {
    if (!handOutcome) return;
    const heroCardsText = formatCardListText(hand.hero);
    const boardCardsText = formatCardListText(visibleBoard) || 'Preflop Fold';
    const handDecisions = decisionLog.filter((d) => d.handNumber === handIdx + 1);
    const handCorrect = handDecisions.filter((d) => d.isCorrect).length;
    const handPct =
      handDecisions.length > 0
        ? Math.round((handCorrect / handDecisions.length) * 100)
        : scorecardStats.pctScore;

    const wentWell =
      handOutcome.winner === 'hero'
        ? `Felt Lab Tier ${tier} (${hand.title}): Won $${handOutcome.finalPot} pot with ${handOutcome.heroLabel} (${heroCardsText}) vs ${villain.name}.`
        : `Felt Lab Tier ${tier} (${hand.title}): Practiced decision discipline (${heroCardsText}) vs ${villain.name} (${villain.style}).`;
    const toImprove = handOutcome.processNote || handOutcome.reason;
    const freeText = [
      `[Smarter.Poker 15-Sec Hand Log] Felt Lab Tier ${tier} - $1/$2 6-Max`,
      `Seat: Hero (${hand.heroPos || 'BTN'}) vs ${villain.name} (${villain.style})`,
      `Hero Hand: ${heroCardsText} | Board: ${boardCardsText}`,
      `Final Pot: $${handOutcome.finalPot} | Best 5: ${handOutcome.heroLabel}`,
      `Coach Note: ${toImprove}`,
    ].join('\n');

    const newNote = {
      id: `note-${Date.now()}`,
      wentWell,
      toImprove,
      mood: 'focused',
      freeText,
      tags: ['Academy', 'Felt Lab'],
      pinned: false,
      accuracy: handPct,
      createdAt: Date.now(),
    };

    let updated = [newNote];
    try {
      const raw = typeof window !== 'undefined' ? localStorage.getItem('session-notes') : null;
      const existing = raw ? JSON.parse(raw) : [];
      if (Array.isArray(existing)) {
        updated = [newNote, ...existing];
      }
      if (typeof window !== 'undefined') {
        localStorage.setItem('session-notes', JSON.stringify(updated));
      }
    } catch (_) {
      // Ignore storage errors
    }

    if (getAccessToken()) {
      authedFetch('/api/training/tool-records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tool_id: 'session-notes',
          record_key: 'notes_snapshot',
          record_type: 'notes_snapshot',
          title: `Session Notes (${updated.length})`,
          summary: 'Academy Felt Lab Hand Log',
          payload: { notes: updated },
        }),
      }).catch(() => {});
    }

    setSavedToNotes(true);
  };

  const scorecardStats = useMemo(() => {
    const total = decisionLog.length;
    const correct = decisionLog.filter((d) => d.isCorrect).length;
    const pctScore = total > 0 ? Math.round((correct / total) * 100) : 0;
    const badBeatHandsCorrect = decisionLog.filter((d) => d.hadBadBeat && d.isCorrect).length;
    const streetBreakdown = STREET_ORDER.map((st) => {
      const entries = decisionLog.filter((d) => (d.street || 'preflop') === st);
      const stCorrect = entries.filter((d) => d.isCorrect).length;
      const stTotal = entries.length;
      const stPct = stTotal > 0 ? Math.round((stCorrect / stTotal) * 100) : null;
      const label = st.charAt(0).toUpperCase() + st.slice(1);
      return { id: st, label, correct: stCorrect, total: stTotal, pct: stPct };
    });
    return { total, correct, pctScore, badBeatHandsCorrect, streetBreakdown };
  }, [decisionLog]);

  const currentHandDecisions = useMemo(
    () =>
      isPracticeReplay
        ? replayDecisionLog
        : decisionLog.filter((d) => d.handNumber === handIdx + 1),
    [isPracticeReplay, replayDecisionLog, decisionLog, handIdx]
  );

  const currentHandMistakes = useMemo(
    () => currentHandDecisions.filter((d) => !d.isCorrect),
    [currentHandDecisions]
  );

  const keyHandlerRef = useRef(null);
  keyHandlerRef.current = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape' && inspectedArchetype) {
      e.preventDefault();
      setInspectedArchetype(null);
      return;
    }
    if (
      e.target &&
      (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.target.isContentEditable)
    ) {
      return;
    }
    if (matchFinished) return;

    const lower = e.key.toLowerCase();
    if (street !== 'showdown' && streetCfg) {
      if (lower === 'f') {
        e.preventDefault();
        handleHeroAction('fold');
      } else if (lower === 'c') {
        e.preventDefault();
        handleHeroAction(streetCfg.facingBet > 0 ? 'call' : 'check');
      } else if (lower === 'r') {
        e.preventDefault();
        handleHeroAction(streetCfg.facingBet > 0 ? 'raise' : 'bet');
      }
    } else if (street === 'showdown' && handOutcome) {
      if (e.key === 'Enter' || lower === 'n') {
        e.preventDefault();
        setCopiedHandLog(false);
        setSavedToNotes(false);
        handleContinueAfterHand();
      }
    }
  };

  useEffect(() => {
    const onKeyDown = (e) => keyHandlerRef.current?.(e);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Visibility flags strictly controlled by Phase Tier (Phase 5 = ZERO wheels!)
  const showPhase1Wheels = tier === 1;
  const showPhase2Wheels = tier === 2;
  const showPhase3Wheels = tier === 3;
  const showPhase4Wheels = tier === 4;
  const isWheelsOff = tier === 5;

  const seatRing = useMemo(() => {
    const seats = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
    const remainingAiIds = AI_PLAYER_ORDER.filter((id) => id !== villain.id);
    const otherSeats = seats.filter((s) => s !== hand.heroPos && s !== hand.villainPos);
    const openSeat = otherSeats.includes('SB')
      ? 'SB'
      : otherSeats[otherSeats.length - 1] || null;
    let nextAiCursor = 0;

    return seats.map((seat) => {
      if (seat === hand.heroPos) {
        return {
          seat,
          label: 'YOU',
          isHero: true,
          isVillain: false,
          aiId: null,
        };
      }
      if (seat === hand.villainPos) {
        return {
          seat,
          label: villain.name,
          isHero: false,
          isVillain: true,
          aiId: villain.id,
        };
      }
      if (seat === openSeat || nextAiCursor >= remainingAiIds.length) {
        return {
          seat,
          label: 'Open Seat',
          isOpen: true,
          isHero: false,
          isVillain: false,
          aiId: null,
        };
      }
      const aiId = remainingAiIds[nextAiCursor];
      nextAiCursor += 1;
      return {
        seat,
        label: AI_PLAYERS[aiId].name,
        isHero: false,
        isVillain: false,
        aiId,
      };
    });
  }, [hand.heroPos, hand.villainPos, villain.id, villain.name]);

  return (
    <div className="sp-fl-root">
      <style dangerouslySetInnerHTML={{ __html: `
        .sp-fl-root {
          width: 100%;
          max-width: 960px;
          margin: 0 auto;
          color: var(--sp-text-primary, #f1f5f9);
          font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          box-sizing: border-box;
        }
        .sp-fl-root * {
          box-sizing: border-box;
        }
        .sp-fl-root button:focus-visible {
          outline: 2px solid #00D4FF;
          outline-offset: 2px;
        }
        .sp-fl-shell {
          background: var(--sp-surface-1, #131321);
          border: 1px solid var(--sp-border, #2f2f44);
          border-radius: 16px;
          padding: 16px;
        }
        .sp-fl-tier-bar {
          display: grid;
          grid-template-columns: repeat(5, minmax(0, 1fr));
          gap: 6px;
          margin-bottom: 14px;
        }
        @media (max-width: 768px) {
          .sp-fl-tier-bar {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        .sp-fl-tier-btn {
          min-height: 46px;
          border-radius: 10px;
          border: 1px solid var(--sp-border, #2f2f44);
          background: var(--sp-surface-2, #1c1c2e);
          color: #94a3b8;
          padding: 6px 8px;
          cursor: pointer;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 2px;
          font-size: 12px;
          font-weight: 700;
        }
        .sp-fl-felt {
          background: radial-gradient(ellipse at center, #114332 0%, #0a291f 68%, #071914 100%);
          border: 3px solid #2b4a3e;
          box-shadow: inset 0 0 36px rgba(0, 0, 0, 0.55);
          border-radius: 22px;
          padding: 16px 14px;
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .sp-fl-seat-ring {
          display: grid;
          grid-template-columns: repeat(6, minmax(0, 1fr));
          gap: 6px;
        }
        @media (max-width: 768px) {
          .sp-fl-seat-ring {
            grid-template-columns: repeat(3, minmax(0, 1fr));
          }
        }
        .sp-fl-actions-row {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 10px;
        }
        @media (max-width: 600px) {
          .sp-fl-actions-row {
            grid-template-columns: minmax(0, 1fr);
          }
        }
        .sp-fl-street-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 8px;
        }
        @media (max-width: 600px) {
          .sp-fl-street-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        .sp-fl-action-btn {
          min-height: 52px;
          border-radius: 12px;
          border: 1px solid transparent;
          font-size: 14px;
          font-weight: 800;
          padding: 10px 14px;
          cursor: pointer;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 2px;
          transition: transform 0.12s ease, opacity 0.12s ease;
        }
        .sp-fl-action-btn:hover {
          transform: translateY(-1px);
        }
        .sp-fl-primary-btn {
          min-height: 46px;
          border-radius: 10px;
          border: none;
          background: linear-gradient(135deg, #00D4FF, #0284C7);
          color: #04131c;
          font-weight: 800;
          font-size: 14px;
          padding: 10px 18px;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
        }
        .sp-fl-scout-strip {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding: 10px 12px;
          border-radius: 8px;
          background: #06101F;
          border: 1px solid rgba(56, 189, 248, 0.32);
        }
        .sp-fl-scout-pills {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .sp-fl-scout-btn {
          min-height: 44px;
          padding: 6px 10px;
          border-radius: 6px;
          border: 1px solid rgba(148, 163, 184, 0.3);
          background: #0B1220;
          color: #CBD5E1;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          white-space: nowrap;
        }
        .sp-fl-scout-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 10px;
        }
        @media (max-width: 768px) {
          .sp-fl-scout-grid {
            grid-template-columns: minmax(0, 1fr);
          }
        }
      ` }} />

      <div className="sp-fl-shell">
        {/* Top Header + Play Credits Compliance Badge */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            marginBottom: 12,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <Target size={18} color="#00D4FF" />
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  color: '#00D4FF',
                }}
              >
                The Felt Lab · 6-Max NLHE Practice Table
              </span>
            </div>
            <h3 style={{ margin: 0, fontSize: 19, fontWeight: 800, color: '#f8fafc' }}>
              {PHASE_TIERS[tier - 1].name}: {PHASE_TIERS[tier - 1].title}
            </h3>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              aria-pressed={!prefs.soundMuted}
              aria-label={prefs.soundMuted ? 'Unmute Felt Lab audio cues' : 'Mute Felt Lab audio cues'}
              onClick={() => updatePrefs({ soundMuted: !prefs.soundMuted })}
              style={{
                minHeight: 38,
                padding: '5px 10px',
                borderRadius: 8,
                border: prefs.soundMuted
                  ? '1px solid rgba(148, 163, 184, 0.32)'
                  : '1px solid rgba(0, 212, 255, 0.45)',
                background: prefs.soundMuted
                  ? 'rgba(15, 23, 42, 0.7)'
                  : 'rgba(0, 212, 255, 0.14)',
                color: prefs.soundMuted ? '#94A3B8' : '#BAE6FD',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              {prefs.soundMuted ? (
                <VolumeX size={14} aria-hidden="true" />
              ) : (
                <Volume2 size={14} color="#00D4FF" aria-hidden="true" />
              )}
              <span>{prefs.soundMuted ? 'Sound Off' : 'Sound On'}</span>
            </button>

            <button
              type="button"
              aria-pressed={prefs.fourColorDeck}
              aria-label="Toggle 4-Color Deck"
              onClick={() => updatePrefs({ fourColorDeck: !prefs.fourColorDeck })}
              style={{
                minHeight: 38,
                padding: '5px 10px',
                borderRadius: 8,
                border: prefs.fourColorDeck
                  ? '1px solid rgba(74, 222, 128, 0.5)'
                  : '1px solid rgba(148, 163, 184, 0.32)',
                background: prefs.fourColorDeck
                  ? 'rgba(74, 222, 128, 0.14)'
                  : 'rgba(15, 23, 42, 0.7)',
                color: prefs.fourColorDeck ? '#86EFAC' : '#CBD5E1',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Palette size={14} color={prefs.fourColorDeck ? '#4ADE80' : '#94A3B8'} aria-hidden="true" />
              <span>{prefs.fourColorDeck ? '4-Color Deck: ON' : '4-Color Deck'}</span>
            </button>

            {tier <= 2 ? (
              <button
                type="button"
                aria-pressed={trainingWheelsHelperOn}
                onClick={() => setTrainingWheelsHelperOn((prev) => !prev)}
                style={{
                  minHeight: 38,
                  padding: '5px 10px',
                  borderRadius: 8,
                  border: trainingWheelsHelperOn
                    ? '1px solid rgba(56, 189, 248, 0.55)'
                    : '1px solid rgba(148, 163, 184, 0.32)',
                  background: trainingWheelsHelperOn
                    ? 'rgba(56, 189, 248, 0.16)'
                    : 'rgba(15, 23, 42, 0.7)',
                  color: trainingWheelsHelperOn ? '#BAE6FD' : '#94A3B8',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Calculator size={14} color={trainingWheelsHelperOn ? '#38BDF8' : '#94A3B8'} aria-hidden="true" />
                <span>
                  Training Wheels: Pot Odds &amp; Outs Helper ({trainingWheelsHelperOn ? 'ON' : 'OFF'})
                </span>
              </button>
            ) : (
              <span
                style={{
                  minHeight: 38,
                  padding: '5px 10px',
                  borderRadius: 8,
                  background: 'rgba(15, 23, 42, 0.5)',
                  border: '1px solid rgba(148, 163, 184, 0.24)',
                  color: '#94A3B8',
                  fontSize: 12,
                  fontWeight: 700,
                  opacity: 0.72,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <EyeOff size={13} aria-hidden="true" />
                <span>Training Wheels Off (Pro Tier)</span>
              </span>
            )}

            <span
              style={{
                fontSize: 12,
                fontWeight: 700,
                padding: '5px 10px',
                borderRadius: 6,
                background: 'rgba(148, 163, 184, 0.12)',
                border: '1px solid rgba(148, 163, 184, 0.3)',
                color: '#cbd5e1',
              }}
            >
              Authored Teaching Simulation · Play Credits Only
            </span>
          </div>
        </div>

        {/* Phase Tier Selector (1 to 5) */}
        <div className="sp-fl-tier-bar" role="tablist" aria-label="Training wheels phase tier">
          {PHASE_TIERS.map((pt) => {
            const active = pt.tier === tier;
            return (
              <button
                key={pt.tier}
                type="button"
                role="tab"
                aria-selected={active}
                className="sp-fl-tier-btn"
                onClick={() => resetTableForTier(pt.tier)}
                style={{
                  borderColor: active ? (pt.tier === 5 ? '#38BDF8' : '#00D4FF') : undefined,
                  background: active
                    ? pt.tier === 5
                      ? 'rgba(56, 189, 248, 0.16)'
                      : 'rgba(0, 212, 255, 0.16)'
                    : undefined,
                  color: active ? (pt.tier === 5 ? '#38BDF8' : '#00D4FF') : undefined,
                }}
              >
                <span style={{ fontWeight: 800 }}>{pt.name}</span>
                <span style={{ fontSize: 12, color: active ? '#e2e8f0' : '#64748b' }}>
                  {pt.tier === 5 ? 'Wheels OFF' : `Wheels #${pt.tier}`}
                </span>
              </button>
            );
          })}
        </div>

        {/* Active Tier Info Banner */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '8px 12px',
            borderRadius: 10,
            background: isWheelsOff ? 'rgba(56, 189, 248, 0.08)' : 'var(--sp-surface-2, #1c1c2e)',
            border: `1px solid ${isWheelsOff ? 'rgba(56, 189, 248, 0.4)' : 'var(--sp-border, #2f2f44)'}`,
            marginBottom: 14,
            fontSize: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#e2e8f0' }}>
            {isWheelsOff ? <EyeOff size={15} color="#38BDF8" /> : <ShieldCheck size={15} color="#00D4FF" />}
            <span>{PHASE_TIERS[tier - 1].summary}</span>
          </div>
          <span style={{ fontWeight: 800, color: '#00D4FF' }}>
            Hand {Math.min(handIdx + 1, matchLength)} / {matchLength}
          </span>
        </div>

        {/* PLAYABLE 6-MAX TABLE */}
        {!matchFinished && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* Phase 1 Wheel: Position Seat Ring */}
            {showPhase1Wheels && (
              <div className="sp-fl-seat-ring" aria-label="6-Max position seat ring">
                {seatRing.map((s) => {
                  const isInspected = Boolean(s.aiId && inspectedArchetype === s.aiId);
                  const seatStyle = {
                    padding: '6px 8px',
                    borderRadius: 6,
                    border: `1px solid ${
                      isInspected
                        ? '#00D4FF'
                        : s.isHero
                        ? '#00D4FF'
                        : s.isVillain
                        ? villain.accent
                        : 'var(--sp-border, #2f2f44)'
                    }`,
                    background: isInspected
                      ? 'rgba(0, 212, 255, 0.16)'
                      : s.isHero
                      ? 'rgba(0, 212, 255, 0.14)'
                      : s.isVillain
                      ? `${villain.accent}18`
                      : 'var(--sp-surface-2, #1c1c2e)',
                    textAlign: 'center',
                    width: '100%',
                    cursor: s.aiId ? 'pointer' : 'default',
                  };
                  const seatInner = (
                    <>
                      <div
                        style={{
                          fontSize: 12,
                          fontWeight: 900,
                          color: s.isHero ? '#00D4FF' : s.isVillain ? villain.accent : '#94A3B8',
                        }}
                      >
                        {s.seat}
                      </div>
                      <div
                        style={{
                          fontSize: 12,
                          color: s.isOpen ? '#94A3B8' : '#E2E8F0',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {s.label}
                      </div>
                    </>
                  );
                  if (s.aiId) {
                    return (
                      <button
                        key={s.seat}
                        type="button"
                        aria-pressed={isInspected}
                        onClick={() => toggleInspectArchetype(s.aiId)}
                        style={seatStyle}
                      >
                        {seatInner}
                      </button>
                    );
                  }
                  return (
                    <div key={s.seat} style={seatStyle}>
                      {seatInner}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Interactive Scout Opponent Pill Strip */}
            <div className="sp-fl-scout-strip" aria-label="Scout Opponent Archetypes">
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Eye size={15} color="#00D4FF" aria-hidden="true" />
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    color: '#00D4FF',
                  }}
                >
                  Scout Opponent
                </span>
              </div>
              <div className="sp-fl-scout-pills">
                {AI_PLAYER_ORDER.map((pid) => {
                  const p = AI_PLAYERS[pid];
                  const isCurrentVillain = hand.villainId === pid;
                  const isSelected = inspectedArchetype === pid;
                  return (
                    <button
                      key={pid}
                      type="button"
                      className="sp-fl-scout-btn"
                      aria-pressed={isSelected}
                      onClick={() => toggleInspectArchetype(pid)}
                      style={{
                        borderColor: isSelected
                          ? p.accent
                          : isCurrentVillain
                          ? 'rgba(0, 212, 255, 0.55)'
                          : 'rgba(148, 163, 184, 0.28)',
                        background: isSelected
                          ? 'rgba(0, 212, 255, 0.16)'
                          : isCurrentVillain
                          ? 'rgba(56, 189, 248, 0.1)'
                          : '#0B1220',
                        color: isSelected ? '#F8FAFC' : isCurrentVillain ? '#BAE6FD' : '#CBD5E1',
                      }}
                    >
                      <span>{p.name}</span>
                      {isCurrentVillain && (
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 800,
                            padding: '1px 6px',
                            borderRadius: 4,
                            background: 'rgba(0, 212, 255, 0.18)',
                            color: '#00D4FF',
                          }}
                        >
                          Active
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Inline Villain Archetype Scouting Card */}
            {inspectedPlayer && (
              <div
                role="region"
                aria-label={`${inspectedPlayer.name} Archetype Scouting Card`}
                style={{
                  padding: 14,
                  borderRadius: 8,
                  background: '#06101F',
                  border: `1px solid ${inspectedPlayer.accent}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                    <strong style={{ fontSize: 15, color: '#F8FAFC' }}>{inspectedPlayer.name}</strong>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 800,
                        padding: '3px 8px',
                        borderRadius: 6,
                        background: '#0B1220',
                        border: `1px solid ${inspectedPlayer.accent}`,
                        color: inspectedPlayer.accent,
                      }}
                    >
                      {inspectedPlayer.archetypeTag}
                    </span>
                    {inspectedPlayer.id === hand.villainId && (
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 800,
                          padding: '3px 8px',
                          borderRadius: 6,
                          background: 'rgba(0, 212, 255, 0.14)',
                          border: '1px solid rgba(0, 212, 255, 0.45)',
                          color: '#00D4FF',
                        }}
                      >
                        Current Hand Opponent
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label="Close Archetype Scouting Card"
                    onClick={() => setInspectedArchetype(null)}
                    style={{
                      minHeight: 36,
                      minWidth: 36,
                      padding: '4px 8px',
                      borderRadius: 6,
                      border: '1px solid rgba(148, 163, 184, 0.35)',
                      background: '#0B1220',
                      color: '#CBD5E1',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 4,
                    }}
                  >
                    <X size={15} aria-hidden="true" />
                    <span>Close</span>
                  </button>
                </div>

                <div className="sp-fl-scout-grid">
                  <div
                    style={{
                      padding: 10,
                      borderRadius: 6,
                      background: '#0B1220',
                      border: '1px solid rgba(148, 163, 184, 0.24)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 800,
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                        color: '#94A3B8',
                      }}
                    >
                      Typical VPIP / PFR Range
                    </span>
                    <strong style={{ fontSize: 16, fontWeight: 900, color: inspectedPlayer.accent }}>
                      {inspectedPlayer.vpipPfr}
                    </strong>
                    <span style={{ fontSize: 12, color: '#CBD5E1', lineHeight: 1.45 }}>
                      {inspectedPlayer.note}
                    </span>
                  </div>

                  <div
                    style={{
                      padding: 10,
                      borderRadius: 6,
                      background: '#0B1220',
                      border: '1px solid rgba(248, 113, 113, 0.32)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 800,
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                        color: '#FCA5A5',
                      }}
                    >
                      #1 Leak To Exploit
                    </span>
                    <span style={{ fontSize: 12, color: '#E2E8F0', lineHeight: 1.45 }}>
                      {inspectedPlayer.topLeak}
                    </span>
                  </div>

                  <div
                    style={{
                      padding: 10,
                      borderRadius: 6,
                      background: '#0B1220',
                      border: '1px solid rgba(74, 222, 128, 0.32)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 800,
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                        color: '#86EFAC',
                      }}
                    >
                      Exact Counter-Play Adjustment
                    </span>
                    <span style={{ fontSize: 12, color: '#E2E8F0', lineHeight: 1.45 }}>
                      {inspectedPlayer.counterPlay}
                    </span>
                  </div>
                </div>

                <div style={{ fontSize: 12, color: '#94A3B8' }}>
                  Press Esc To Close · Scouting Opponents Does Not Affect Your Hand Score
                </div>
              </div>
            )}

            {/* Practice Replay Mode Banner */}
            {isPracticeReplay && (
              <div
                role="status"
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '8px 12px',
                  borderRadius: 6,
                  background: 'rgba(0, 212, 255, 0.12)',
                  border: '1px solid rgba(0, 212, 255, 0.45)',
                  fontSize: 12,
                  color: '#BAE6FD',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <RotateCcw size={14} color="#00D4FF" aria-hidden="true" />
                  <span>
                    <strong style={{ color: '#00D4FF' }}>Practice Replay:</strong> Replaying Hand {handIdx + 1} To Lock In The Winning Line - Original Score Stays Locked.
                  </span>
                </div>
                {street !== 'showdown' && (
                  <button
                    type="button"
                    onClick={() => {
                      setCopiedHandLog(false);
                      setSavedToNotes(false);
                      handleContinueAfterHand();
                    }}
                    style={{
                      minHeight: 36,
                      padding: '4px 10px',
                      borderRadius: 6,
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      background: '#06101F',
                      color: '#BAE6FD',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {handIdx + 1 < matchLength ? 'Skip To Next Hand' : 'View Scorecard'}
                  </button>
                )}
              </div>
            )}

            {/* Phase 2 Wheel: Live Etiquette Guard & Stack Counter */}
            {showPhase2Wheels && (
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: 'rgba(56, 189, 248, 0.08)',
                  border: '1px solid rgba(56, 189, 248, 0.4)',
                  fontSize: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#BAE6FD' }}>
                  <MessageSquare size={16} color="#38BDF8" />
                  <span>
                    <strong>Etiquette Guard:</strong> Action Is On YOU - Announce &quot;Raise&quot; Verbally Before Pushing Chips To Avoid A String-Bet.
                  </span>
                </div>
                <span style={{ fontWeight: 800, color: '#4ADE80' }}>
                  Your Stack: ${heroStack} ({(heroStack / BIG_BLIND).toFixed(1)} BB)
                </span>
              </div>
            )}

            {/* Green Poker Felt */}
            <div className="sp-fl-felt">
              {/* Villain Bar */}
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: 'rgba(10, 10, 10, 0.6)',
                  border: `1px solid ${villain.accent}55`,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 8,
                      background: `${villain.accent}22`,
                      border: `1px solid ${villain.accent}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <User size={18} color={villain.accent} />
                  </div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 14, color: '#f8fafc' }}>{villain.name}</strong>
                      <button
                        type="button"
                        aria-pressed={inspectedArchetype === villain.id}
                        onClick={() => toggleInspectArchetype(villain.id)}
                        style={{
                          minHeight: 32,
                          fontSize: 12,
                          fontWeight: 800,
                          padding: '3px 8px',
                          borderRadius: 6,
                          border: `1px solid ${villain.accent}`,
                          background: inspectedArchetype === villain.id ? 'rgba(0, 212, 255, 0.18)' : `${villain.accent}22`,
                          color: villain.accent,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                        }}
                      >
                        <Eye size={13} aria-hidden="true" />
                        <span>{villain.style} · {hand.villainPos}</span>
                      </button>
                    </div>
                    <div style={{ fontSize: 12, color: '#94a3b8' }}>
                      {isWheelsOff ? `Stack: $${villainStack}` : `${villain.note} · Stack: $${villainStack} (${(villainStack / BIG_BLIND).toFixed(0)} BB)`}
                    </div>
                  </div>
                </div>

                {/* Villain Hole Cards (face down until Showdown) */}
                <div style={{ display: 'flex', gap: 6 }}>
                  {hand.villain.map((c, idx) => (
                    <FeltCard
                      key={`${hand.id}-v-${idx}`}
                      rank={c.rank}
                      suit={c.suit}
                      faceDown={street !== 'showdown' || (handOutcome && handOutcome.reason.includes('folded'))}
                      size="small"
                      cardBack="blue"
                      fourColorDeck={prefs.fourColorDeck}
                    />
                  ))}
                </div>
              </div>

              {/* Community Board + Center Pot */}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 10,
                  padding: '8px 0',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '6px 14px', borderRadius: 6, background: 'rgba(10,10,10,0.72)', border: '1px solid rgba(0, 212, 255, 0.45)' }}>
                    <Chip amount={pot} size="small" animate={false} />
                    <span style={{ fontSize: 14, fontWeight: 900, color: '#00D4FF' }}>
                      POT ${pot} ({(pot / BIG_BLIND).toFixed(1)} BB)
                    </span>
                  </div>

                  {/* Phase 4 Wheel: Live Board Texture Badge */}
                  {showPhase4Wheels && visibleBoard.length >= 3 && (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '5px 10px',
                        borderRadius: 6,
                        background: 'rgba(10, 10, 10, 0.72)',
                        border: `1px solid ${boardTexture.color}`,
                        color: boardTexture.color,
                        fontSize: 12,
                        fontWeight: 800,
                      }}
                    >
                      <Layers size={14} />
                      <span>Texture: {boardTexture.label}</span>
                    </span>
                  )}
                </div>

                {/* 5 Board Slots */}
                <div style={{ display: 'flex', gap: 6, justifyContent: 'center', flexWrap: 'wrap', minHeight: 84, alignItems: 'center' }}>
                  {visibleBoard.length === 0 ? (
                    <div
                      style={{
                        padding: '10px 18px',
                        borderRadius: 10,
                        border: '1px dashed rgba(203, 213, 225, 0.3)',
                        color: '#94a3b8',
                        fontSize: 12,
                        fontWeight: 700,
                      }}
                    >
                      Preflop Action · Flop Coming Next
                    </div>
                  ) : (
                    visibleBoard.map((c) => (
                      <FeltCard
                        key={`${hand.id}-b-${c.rank}${c.suit}`}
                        rank={c.rank}
                        suit={c.suit}
                        size="medium"
                        fourColorDeck={prefs.fourColorDeck}
                      />
                    ))
                  )}
                </div>

                {/* Street Prompt Narrative */}
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 600,
                    color: '#f1f5f9',
                    textAlign: 'center',
                    padding: '8px 14px',
                    borderRadius: 10,
                    background: 'rgba(10, 10, 10, 0.55)',
                    maxWidth: 640,
                  }}
                >
                  {street === 'showdown' && handOutcome
                    ? handOutcome.reason
                    : streetCfg?.villainActionText}
                </div>
              </div>

              {/* Hero Bar */}
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '12px',
                  borderRadius: 8,
                  background: 'rgba(10, 10, 10, 0.68)',
                  border: '1px solid rgba(0, 212, 255, 0.45)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {hand.hero.map((c) => (
                      <FeltCard
                        key={`${hand.id}-h-${c.rank}${c.suit}`}
                        rank={c.rank}
                        suit={c.suit}
                        size="medium"
                        fourColorDeck={prefs.fourColorDeck}
                      />
                    ))}
                  </div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 15, color: '#00D4FF' }}>HERO ({hand.heroPos})</strong>
                      <span style={{ fontSize: 12, fontWeight: 700, color: '#cbd5e1' }}>
                        ${heroStack} ({(heroStack / BIG_BLIND).toFixed(0)} BB)
                      </span>
                    </div>

                    {/* Phase 1 Wheel: Live Best-5-Card Evaluator Badge */}
                    {showPhase1Wheels && heroEval && (
                      <div
                        style={{
                          marginTop: 5,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '4px 10px',
                          borderRadius: 8,
                          background: 'rgba(74, 222, 128, 0.14)',
                          border: '1px solid rgba(74, 222, 128, 0.45)',
                          color: '#4ADE80',
                          fontSize: 12,
                          fontWeight: 800,
                        }}
                      >
                        <Sparkles size={13} />
                        <span>Current Best Hand: {heroEval.label}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <ChipStack amount={heroStack} maxChips={4} size="small" />
                </div>
              </div>
            </div>

            {/* Tier 1-2 Live Training-Wheels Pot-Odds & Outs Helper Bar */}
            {trainingWheelsHelper && (
              <div
                role="region"
                aria-label="Training Wheels: Pot Odds & Outs Helper"
                style={{
                  padding: '10px 14px',
                  borderRadius: 10,
                  background: 'rgba(6, 16, 31, 0.92)',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  fontSize: 12.5,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Calculator size={16} color="#38BDF8" aria-hidden="true" />
                  <span style={{ fontWeight: 800, color: '#38BDF8' }}>
                    Training Wheels: Pot Odds &amp; Outs Helper
                  </span>
                </div>

                {trainingWheelsHelper.facingBet ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, color: '#E2E8F0' }}>
                    <span>
                      Pot: <strong style={{ color: '#F8FAFC' }}>${trainingWheelsHelper.potSize}</strong>
                    </span>
                    <span>
                      Call: <strong style={{ color: '#00D4FF' }}>${trainingWheelsHelper.callAmt}</strong>
                    </span>
                    <span>
                      Required Equity:{' '}
                      <strong style={{ color: '#38BDF8' }}>
                        {trainingWheelsHelper.reqEquityPct.toFixed(1)}%
                      </strong>
                    </span>
                    {trainingWheelsHelper.outs > 0 && (
                      <span>
                        Outs:{' '}
                        <strong style={{ color: '#4ADE80' }}>
                          {trainingWheelsHelper.outs} ({trainingWheelsHelper.outsLabel})
                        </strong>
                      </span>
                    )}
                    <span
                      style={{
                        padding: '3px 9px',
                        borderRadius: 6,
                        background: 'rgba(0, 212, 255, 0.14)',
                        border: '1px solid rgba(0, 212, 255, 0.42)',
                        color: '#BAE6FD',
                        fontWeight: 800,
                      }}
                    >
                      {trainingWheelsHelper.guidance}
                      {trainingWheelsHelper.drawEqPct !== null
                        ? ` · Draw Equity ~${trainingWheelsHelper.drawEqPct}%`
                        : ''}
                    </span>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, color: '#CBD5E1' }}>
                    <span>
                      Pot: <strong style={{ color: '#F8FAFC' }}>${trainingWheelsHelper.potSize}</strong>
                    </span>
                    {trainingWheelsHelper.outs > 0 && (
                      <span>
                        Outs:{' '}
                        <strong style={{ color: '#4ADE80' }}>
                          {trainingWheelsHelper.outs} ({trainingWheelsHelper.outsLabel})
                        </strong>
                      </span>
                    )}
                    <span style={{ color: '#94A3B8', fontWeight: 700 }}>
                      {trainingWheelsHelper.guidance}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Phase 3 Wheel: Live Pot Odds & Outs HUD (right above Call/Fold controls) */}
            {showPhase3Wheels && street !== 'showdown' && (
              <div
                style={{
                  padding: 12,
                  borderRadius: 8,
                  background: 'var(--sp-surface-2, #1c1c2e)',
                  border: '1px solid rgba(0, 212, 255, 0.45)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  fontSize: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Calculator size={16} color="#00D4FF" />
                  <span style={{ fontWeight: 800, color: '#00D4FF' }}>Live Pot Odds &amp; Outs HUD:</span>
                </div>

                {potOddsHud ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
                    <span>
                      Call <strong>${potOddsHud.callAmt}</strong> · Break-Even:{' '}
                      <strong style={{ color: '#38BDF8' }}>{pct(potOddsHud.price)}</strong>
                    </span>
                    <span>
                      Clean Outs: <strong style={{ color: '#00D4FF' }}>{potOddsHud.outs}</strong> ({potOddsHud.outsLabel})
                    </span>
                    {potOddsHud.outs > 0 && (
                      <span>
                        Draw Equity:{' '}
                        <strong style={{ color: potOddsHud.isProfitableDraw ? '#4ADE80' : '#F87171' }}>
                          {pct(potOddsHud.drawEq)} ({potOddsHud.isProfitableDraw ? '+EV Call' : '-EV Fold'})
                        </strong>
                      </span>
                    )}
                  </div>
                ) : (
                  <span style={{ color: '#cbd5e1' }}>
                    {outsInfo.outs > 0
                      ? `Live Draw Detected: ${outsInfo.outs} outs (${outsInfo.label}) - facing no bet, consider semi-bluffing or value betting!`
                      : 'No bet to call right now - evaluate whether you are betting for Value or Pot Control.'}
                  </span>
                )}
              </div>
            )}

            {/* Phase 4 Wheel: Bet-Intent Prompt */}
            {showPhase4Wheels && street !== 'showdown' && (
              <div
                style={{
                  padding: 12,
                  borderRadius: 8,
                  background: 'var(--sp-surface-2, #1c1c2e)',
                  border: '1px solid rgba(59, 130, 246, 0.45)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div style={{ fontSize: 12, color: '#BFDBFE', fontWeight: 700 }}>
                  Phase 4 Intent Prompt - If You Bet Or Raise, Why Are You Betting?
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => setBetIntent('value')}
                    style={{
                      minHeight: 44,
                      padding: '6px 12px',
                      borderRadius: 8,
                      border: `1px solid ${betIntent === 'value' ? '#4ADE80' : '#2f2f44'}`,
                      background: betIntent === 'value' ? 'rgba(74, 222, 128, 0.18)' : '#131321',
                      color: betIntent === 'value' ? '#4ADE80' : '#94a3b8',
                      fontSize: 12,
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    Betting For Value
                  </button>
                  <button
                    type="button"
                    onClick={() => setBetIntent('bluff')}
                    style={{
                      minHeight: 44,
                      padding: '6px 12px',
                      borderRadius: 8,
                      border: `1px solid ${betIntent === 'bluff' ? '#60A5FA' : '#2f2f44'}`,
                      background: betIntent === 'bluff' ? 'rgba(59, 130, 246, 0.18)' : '#131321',
                      color: betIntent === 'bluff' ? '#60A5FA' : '#94a3b8',
                      fontSize: 12,
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    Bluff / Semi-Bluff
                  </button>
                </div>
              </div>
            )}

            {/* Action Controls (When Hand Is Live) */}
            {street !== 'showdown' && streetCfg && (
              <div>
                <div className="sp-fl-actions-row">
                  <button
                    type="button"
                    className="sp-fl-action-btn"
                    onClick={() => handleHeroAction('fold')}
                    style={{
                      background: 'rgba(248, 113, 113, 0.14)',
                      borderColor: 'rgba(248, 113, 113, 0.5)',
                      color: '#F87171',
                    }}
                  >
                    <span>Fold</span>
                    {showPhase1Wheels && (
                      <span style={{ fontSize: 12, fontWeight: 600, color: '#fca5a5' }}>
                        Surrender Hand · Lose $0 More
                      </span>
                    )}
                  </button>

                  {streetCfg.facingBet > 0 ? (
                    <button
                      type="button"
                      className="sp-fl-action-btn"
                      onClick={() => handleHeroAction('call')}
                      style={{
                        background: 'rgba(0, 212, 255, 0.16)',
                        borderColor: 'rgba(0, 212, 255, 0.5)',
                        color: '#00D4FF',
                      }}
                    >
                      <span>Call ${streetCfg.facingBet}</span>
                      {showPhase1Wheels && (
                        <span style={{ fontSize: 12, fontWeight: 600, color: '#bae6fd' }}>
                          Match Bet To See Next Card
                        </span>
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="sp-fl-action-btn"
                      onClick={() => handleHeroAction('check')}
                      style={{
                        background: 'rgba(56, 189, 248, 0.14)',
                        borderColor: 'rgba(56, 189, 248, 0.5)',
                        color: '#38BDF8',
                      }}
                    >
                      <span>Check</span>
                      {showPhase1Wheels && (
                        <span style={{ fontSize: 12, fontWeight: 600, color: '#BAE6FD' }}>
                          Pass Action Free · Control Pot
                        </span>
                      )}
                    </button>
                  )}

                  {streetCfg.facingBet > 0 ? (
                    <button
                      type="button"
                      className="sp-fl-action-btn"
                      onClick={() => handleHeroAction('raise')}
                      style={{
                        background: 'rgba(74, 222, 128, 0.16)',
                        borderColor: 'rgba(74, 222, 128, 0.55)',
                        color: '#4ADE80',
                      }}
                    >
                      <span>Raise To ${streetCfg.raiseSize || streetCfg.facingBet * 3}</span>
                      {showPhase1Wheels && (
                        <span style={{ fontSize: 12, fontWeight: 600, color: '#bbf7d0' }}>
                          Must Be ≥ 2× Previous Bet
                        </span>
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="sp-fl-action-btn"
                      onClick={() => handleHeroAction('bet')}
                      style={{
                        background: 'rgba(74, 222, 128, 0.16)',
                        borderColor: 'rgba(74, 222, 128, 0.55)',
                        color: '#4ADE80',
                      }}
                    >
                      <span>Bet ${streetCfg.betSize || 8}</span>
                      {showPhase1Wheels && (
                        <span style={{ fontSize: 12, fontWeight: 600, color: '#bbf7d0' }}>
                          Build Pot For Value Or Bluff
                        </span>
                      )}
                    </button>
                  )}
                </div>

                {/* Keyboard Shortcuts Legend Pill */}
                <div style={{ marginTop: 8, display: 'flex', justifyContent: 'flex-end' }}>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      padding: '4px 10px',
                      borderRadius: 6,
                      background: '#06101F',
                      border: '1px solid rgba(148, 163, 184, 0.28)',
                      color: '#94A3B8',
                      fontSize: 12,
                      fontWeight: 700,
                    }}
                  >
                    Keys: F Fold · C Call/Check · R Raise · Enter Next
                  </span>
                </div>

                {/* Live Coach Feedback (Phases 1-4 or Practice Replay; Hidden in Phase 5 Wheels OFF scored play!) */}
                {lastFeedback && (!isWheelsOff || isPracticeReplay) && (
                  <div
                    style={{
                      marginTop: 10,
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: lastFeedback.isCorrect
                        ? 'rgba(74, 222, 128, 0.1)'
                        : 'rgba(59, 130, 246, 0.1)',
                      border: `1px solid ${
                        lastFeedback.isCorrect ? 'rgba(74, 222, 128, 0.4)' : 'rgba(59, 130, 246, 0.45)'
                      }`,
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 8,
                      fontSize: 12,
                      lineHeight: 1.5,
                      color: '#e2e8f0',
                    }}
                  >
                    {lastFeedback.isCorrect ? (
                      <CheckCircle2 size={16} color="#4ADE80" style={{ flexShrink: 0, marginTop: 2 }} />
                    ) : (
                      <HelpCircle size={16} color="#60A5FA" style={{ flexShrink: 0, marginTop: 2 }} />
                    )}
                    <span>{lastFeedback.text}</span>
                  </div>
                )}
              </div>
            )}

            {/* Showdown / End of Hand Panel */}
            {street === 'showdown' && handOutcome && (
              <div
                style={{
                  padding: 16,
                  borderRadius: 8,
                  background: 'var(--sp-surface-2, #1c1c2e)',
                  border: `1px solid ${
                    handOutcome.winner === 'hero'
                      ? 'rgba(74, 222, 128, 0.5)'
                      : 'rgba(59, 130, 246, 0.5)'
                  }`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                    <strong
                      style={{
                        fontSize: 16,
                        color: handOutcome.winner === 'hero' ? '#4ADE80' : '#60A5FA',
                      }}
                    >
                      {handOutcome.winner === 'hero'
                        ? `You Win $${handOutcome.finalPot} Pot!`
                        : handOutcome.winner === 'split'
                        ? `Split Pot ($${handOutcome.finalPot})`
                        : `${villain.name} Takes $${handOutcome.finalPot} Pot`}
                    </strong>
                    {isPracticeReplay && (
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 800,
                          padding: '3px 8px',
                          borderRadius: 6,
                          background: 'rgba(0, 212, 255, 0.14)',
                          border: '1px solid rgba(0, 212, 255, 0.45)',
                          color: '#00D4FF',
                        }}
                      >
                        Practice Replay
                      </span>
                    )}
                  </div>
                  <span style={{ fontSize: 12, color: '#94a3b8' }}>
                    Your Best 5: <strong style={{ color: '#f8fafc' }}>{handOutcome.heroLabel}</strong>
                    {!handOutcome.reason.includes('folded') && (
                      <>
                        {' '}· {villain.name}: <strong style={{ color: villain.accent }}>{handOutcome.villainLabel}</strong>
                      </>
                    )}
                  </span>
                </div>

                {/* Jarvis Post-Hand Coaching Feedback */}
                {currentHandDecisions.length > 0 && (
                  <div
                    style={{
                      padding: 12,
                      borderRadius: 8,
                      background: '#06101F',
                      border: `1px solid ${
                        currentHandMistakes.length === 0
                          ? 'rgba(74, 222, 128, 0.35)'
                          : 'rgba(56, 189, 248, 0.45)'
                      }`,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 6,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 800,
                          textTransform: 'uppercase',
                          letterSpacing: '0.05em',
                          color: '#00D4FF',
                        }}
                      >
                        {isPracticeReplay ? 'Practice Replay Coaching Recap' : 'Jarvis Hand Coaching'}
                      </span>
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 800,
                          color: currentHandMistakes.length === 0 ? '#4ADE80' : '#38BDF8',
                        }}
                      >
                        {currentHandMistakes.length === 0
                          ? `Clean +EV Line (${countLabel(currentHandDecisions.length, 'Street')})`
                          : `${countLabel(currentHandMistakes.length, 'Suboptimal Decision')} To Lock In`}
                      </span>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {currentHandDecisions.map((entry, idx) => (
                        <div
                          key={`${entry.handNumber}-${entry.street}-${idx}`}
                          style={{
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: 8,
                            padding: '8px 10px',
                            borderRadius: 6,
                            background: '#0B1220',
                            border: `1px solid ${
                              entry.isCorrect
                                ? 'rgba(74, 222, 128, 0.28)'
                                : 'rgba(248, 113, 113, 0.38)'
                            }`,
                            fontSize: 12,
                            lineHeight: 1.45,
                            color: '#E2E8F0',
                          }}
                        >
                          {entry.isCorrect ? (
                            <CheckCircle2 size={15} color="#4ADE80" style={{ flexShrink: 0, marginTop: 2 }} />
                          ) : (
                            <XCircle size={15} color="#F87171" style={{ flexShrink: 0, marginTop: 2 }} />
                          )}
                          <div>
                            <strong style={{ color: '#F8FAFC' }}>
                              {entry.street.charAt(0).toUpperCase() + entry.street.slice(1)} ({entry.action.toUpperCase()}):{' '}
                            </strong>
                            <span style={{ color: '#CBD5E1' }}>{entry.feedback}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {handOutcome.processNote && (
                  <div
                    style={{
                      padding: 10,
                      borderRadius: 8,
                      background: 'rgba(0, 212, 255, 0.1)',
                      border: '1px solid rgba(0, 212, 255, 0.4)',
                      fontSize: 12,
                      lineHeight: 1.5,
                      color: '#bae6fd',
                    }}
                  >
                    <strong style={{ color: '#00D4FF' }}>Process Over Results: </strong>
                    {handOutcome.processNote}
                  </div>
                )}

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                  <button
                    type="button"
                    className="sp-fl-primary-btn"
                    onClick={() => {
                      setCopiedHandLog(false);
                      setSavedToNotes(false);
                      handleContinueAfterHand();
                    }}
                  >
                    <span>
                      {handIdx + 1 < matchLength
                        ? `Deal Hand ${handIdx + 2} Of ${matchLength}`
                        : 'View Jarvis Coaching Scorecard'}
                    </span>
                    <ChevronRight size={16} />
                  </button>

                  <button
                    type="button"
                    onClick={handleReplayCurrentHand}
                    style={{
                      minHeight: 44,
                      padding: '0 14px',
                      borderRadius: 6,
                      border:
                        currentHandMistakes.length > 0
                          ? '1px solid #00D4FF'
                          : '1px solid rgba(56, 189, 248, 0.45)',
                      background:
                        currentHandMistakes.length > 0
                          ? 'rgba(0, 212, 255, 0.16)'
                          : 'rgba(56, 189, 248, 0.1)',
                      color: currentHandMistakes.length > 0 ? '#00D4FF' : '#BAE6FD',
                      fontSize: 13,
                      fontWeight: 800,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                    <span>Replay This Hand</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const summaryText = buildHandSummaryText();
                      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                        navigator.clipboard.writeText(summaryText).then(() => setCopiedHandLog(true)).catch(() => {});
                      } else {
                        setCopiedHandLog(true);
                      }
                    }}
                    style={{
                      minHeight: 44,
                      padding: '0 14px',
                      borderRadius: 6,
                      border: copiedHandLog ? '1px solid #4ADE80' : '1px solid rgba(56, 189, 248, 0.38)',
                      background: copiedHandLog ? 'rgba(74, 222, 128, 0.14)' : 'rgba(56, 189, 248, 0.1)',
                      color: copiedHandLog ? '#86EFAC' : '#BAE6FD',
                      fontSize: 12.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <Copy size={14} aria-hidden="true" />
                    <span>{copiedHandLog ? '15-Sec Log Copied!' : 'Copy 15-Sec Hand Log'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleAnalyzeInPersonalAssistant}
                    style={{
                      minHeight: 44,
                      padding: '0 14px',
                      borderRadius: 6,
                      border: '1px solid rgba(0, 212, 255, 0.5)',
                      background: 'rgba(0, 212, 255, 0.14)',
                      color: '#E0F2FE',
                      fontSize: 12.5,
                      fontWeight: 800,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <Compass size={14} color="#00D4FF" aria-hidden="true" />
                    <span>Analyze In Personal Assistant</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleSaveToSessionNotes}
                    disabled={savedToNotes}
                    style={{
                      minHeight: 44,
                      padding: '0 14px',
                      borderRadius: 6,
                      border: savedToNotes ? '1px solid #4ADE80' : '1px solid rgba(0, 212, 255, 0.45)',
                      background: savedToNotes ? 'rgba(74, 222, 128, 0.16)' : 'rgba(0, 212, 255, 0.12)',
                      color: savedToNotes ? '#86EFAC' : '#00D4FF',
                      fontSize: 12.5,
                      fontWeight: 700,
                      cursor: savedToNotes ? 'default' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <BookmarkCheck size={14} aria-hidden="true" />
                    <span>{savedToNotes ? 'Saved To Session Notes' : 'Save To Session Notes'}</span>
                  </button>

                  {savedToNotes && (
                    <Link
                      href="/hub/training/session-notes"
                      style={{
                        minHeight: 44,
                        padding: '0 14px',
                        borderRadius: 6,
                        border: '1px solid rgba(74, 222, 128, 0.45)',
                        background: 'rgba(74, 222, 128, 0.12)',
                        color: '#86EFAC',
                        fontSize: 12.5,
                        fontWeight: 700,
                        textDecoration: 'none',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <span>View Session Notes</span>
                      <ChevronRight size={14} aria-hidden="true" />
                    </Link>
                  )}

                  <Link
                    href="/hub/training/hand-history-upload"
                    style={{
                      minHeight: 44,
                      padding: '0 14px',
                      borderRadius: 6,
                      border: '1px solid rgba(148,163,184,0.28)',
                      background: 'rgba(255,255,255,0.04)',
                      color: '#E2E8F0',
                      fontSize: 12.5,
                      fontWeight: 700,
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <FileText size={14} aria-hidden="true" />
                    <span>Open Hand History Analyzer</span>
                  </Link>
                </div>
              </div>
            )}
          </div>
        )}

        {/* POST-MATCH JARVIS COACHING SCORECARD */}
        {matchFinished && (
          <div
            style={{
              padding: 20,
              borderRadius: 8,
              background: 'var(--sp-surface-2, #1c1c2e)',
              border: '1px solid rgba(0, 212, 255, 0.45)',
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
            }}
          >
            {championBadgeAwarded && (
              <div
                role="status"
                style={{
                  padding: 16,
                  borderRadius: 8,
                  background: 'linear-gradient(135deg, rgba(0, 212, 255, 0.16), rgba(74, 222, 128, 0.16))',
                  border: '1px solid #4ADE80',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: 8,
                      background: 'rgba(74, 222, 128, 0.2)',
                      border: '1px solid #4ADE80',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Trophy size={22} color="#4ADE80" />
                  </div>
                  <div>
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 800,
                        textTransform: 'uppercase',
                        letterSpacing: '0.06em',
                        color: '#00D4FF',
                      }}
                    >
                      Tier 5 Graduation Mastery Verified
                    </div>
                    <div style={{ fontSize: 17, fontWeight: 900, color: '#F8FAFC' }}>
                      Felt Lab Champion Badge Unlocked
                    </div>
                  </div>
                </div>
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    padding: '6px 10px',
                    borderRadius: 6,
                    background: 'rgba(6, 16, 31, 0.72)',
                    border: '1px solid rgba(74, 222, 128, 0.5)',
                    color: '#86EFAC',
                  }}
                >
                  {championBadgeAwarded.badgeName || 'Felt Lab Champion'}
                </span>
              </div>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <Award size={20} color="#38BDF8" />
                  <span style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase' }}>
                    Jarvis Post-Match Coaching Scorecard
                  </span>
                </div>
                <h4 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: '#f8fafc' }}>
                  Decision Quality: {scorecardStats.pctScore}% ({scorecardStats.correct} / {scorecardStats.total} +EV Choices)
                </h4>
              </div>

              <div
                style={{
                  padding: '8px 14px',
                  borderRadius: 8,
                  background: 'rgba(10, 10, 10, 0.55)',
                  border: '1px solid var(--sp-border, #2f2f44)',
                  textAlign: 'right',
                }}
              >
                <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>Final Play Credits</div>
                <div style={{ fontSize: 18, fontWeight: 900, color: heroStack >= STARTING_STACK ? '#4ADE80' : '#60A5FA' }}>
                  ${heroStack} ({heroStack >= STARTING_STACK ? '+' : ''}${heroStack - STARTING_STACK})
                </div>
              </div>
            </div>

            {/* Street-By-Street Accuracy Breakdown */}
            <div
              style={{
                padding: 14,
                borderRadius: 8,
                background: '#06101F',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 6,
                }}
              >
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    color: '#00D4FF',
                  }}
                >
                  Street-By-Street Accuracy Breakdown
                </span>
                <span style={{ fontSize: 12, color: '#94A3B8' }}>
                  Spot Which Street Needs Practice
                </span>
              </div>
              <div className="sp-fl-street-grid" aria-label="Street-By-Street Accuracy Breakdown">
                {scorecardStats.streetBreakdown.map((st) => {
                  const accent =
                    st.pct === null
                      ? '#94A3B8'
                      : st.pct >= 80
                      ? '#4ADE80'
                      : st.pct >= 50
                      ? '#38BDF8'
                      : '#F87171';
                  const borderTint =
                    st.pct === null
                      ? 'rgba(148, 163, 184, 0.25)'
                      : st.pct >= 80
                      ? 'rgba(74, 222, 128, 0.45)'
                      : st.pct >= 50
                      ? 'rgba(56, 189, 248, 0.45)'
                      : 'rgba(248, 113, 113, 0.45)';
                  return (
                    <div
                      key={st.id}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 6,
                        background: '#0B1220',
                        border: `1px solid ${borderTint}`,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 800,
                          color: '#CBD5E1',
                          textTransform: 'uppercase',
                          letterSpacing: '0.04em',
                        }}
                      >
                        {st.label}
                      </span>
                      <span style={{ fontSize: 15, fontWeight: 900, color: accent }}>
                        {st.total > 0 ? `${st.correct}/${st.total} (${st.pct}%)` : '0/0 (-)'}
                      </span>
                      <div
                        style={{
                          height: 6,
                          borderRadius: 4,
                          background: 'rgba(148, 163, 184, 0.16)',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            height: '100%',
                            width: `${st.pct !== null ? st.pct : 0}%`,
                            background: accent,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Process Over Results Banner */}
            <div
              style={{
                padding: 14,
                borderRadius: 8,
                background: 'rgba(74, 222, 128, 0.1)',
                border: '1px solid rgba(74, 222, 128, 0.4)',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
                fontSize: 13,
                lineHeight: 1.55,
                color: '#dcfce7',
              }}
            >
              <Scale size={20} color="#4ADE80" style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong style={{ color: '#4ADE80' }}>Process Over Results Grade: </strong>
                {scorecardStats.badBeatHandsCorrect > 0
                  ? `You made ${scorecardStats.badBeatHandsCorrect} strong +EV decision(s) even when a 2-outer bad beat hit on the river! Winning players judge every hand by decision EV, never by short-term river luck.`
                  : 'Jarvis grades every street strictly on Expected Value (+EV) decision quality - celebrating disciplined folds, accurate pot-odds calls, and relentless value bets regardless of short-term card variance.'}
              </div>
            </div>

            {/* Decision-by-Decision Coaching Audit */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 300, overflowY: 'auto', paddingRight: 4 }}>
              {decisionLog.map((item, i) => (
                <div
                  key={`${item.handNumber}-${item.street}-${i}`}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'rgba(10, 10, 10, 0.5)',
                    border: `1px solid ${item.isCorrect ? 'rgba(74, 222, 128, 0.3)' : 'rgba(248, 113, 113, 0.35)'}`,
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                    fontSize: 12,
                  }}
                >
                  {item.isCorrect ? (
                    <CheckCircle2 size={16} color="#4ADE80" style={{ flexShrink: 0, marginTop: 2 }} />
                  ) : (
                    <XCircle size={16} color="#F87171" style={{ flexShrink: 0, marginTop: 2 }} />
                  )}
                  <div>
                    <div style={{ fontWeight: 800, color: '#f1f5f9', marginBottom: 2 }}>
                      Hand {item.handNumber} · {item.street.toUpperCase()} · Action: {item.action.toUpperCase()}
                    </div>
                    <div style={{ color: '#cbd5e1', lineHeight: 1.45 }}>{item.feedback}</div>
                  </div>
                </div>
              ))}
            </div>

            {/* Club Arena Graduation CTA */}
            <div
              style={{
                padding: '14px 16px',
                borderRadius: 10,
                background: 'linear-gradient(135deg, rgba(0, 212, 255, 0.12), rgba(74, 222, 128, 0.12))',
                border: '1px solid rgba(74, 222, 128, 0.42)',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Users size={18} color="#4ADE80" aria-hidden="true" />
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 800, color: '#F8FAFC' }}>
                    Ready For Real Opponents? Play Free Play-Credit Tables In Club Arena
                  </div>
                  <div style={{ fontSize: 12, color: '#CBD5E1', marginTop: 2 }}>
                    Take Your Felt Lab Habits To Live 6-Max And Heads-Up Social Tables Using Free Play Credits.
                  </div>
                </div>
              </div>
              <Link
                href="/hub/club-arena"
                style={{
                  minHeight: 44,
                  padding: '0 16px',
                  borderRadius: 8,
                  background: '#4ADE80',
                  color: '#06101F',
                  fontWeight: 800,
                  fontSize: 13,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  whiteSpace: 'nowrap',
                }}
              >
                <span>Open Club Arena</span>
                <ChevronRight size={15} aria-hidden="true" />
              </Link>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button type="button" className="sp-fl-primary-btn" onClick={() => resetTableForTier(tier)}>
                <RotateCcw size={16} />
                <span>Replay {PHASE_TIERS[tier - 1].name}</span>
              </button>
              {tier < 5 && (
                <button
                  type="button"
                  onClick={() => resetTableForTier(tier + 1)}
                  style={{
                    minHeight: 46,
                    borderRadius: 10,
                    border: '1px solid rgba(56, 189, 248, 0.5)',
                    background: 'rgba(56, 189, 248, 0.14)',
                    color: '#38BDF8',
                    fontWeight: 800,
                    fontSize: 14,
                    padding: '10px 16px',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <span>Advance To Phase {tier + 1}</span>
                  <ChevronRight size={16} />
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
