import { labBestKey } from '../../../../lib/academy/learnerPractice.mjs';
import { getAuthUser } from '../../../../lib/authUtils';
import { exerciseDrawChance } from './feltLabDraws.mjs';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calculator,
  SlidersHorizontal,
  CheckCircle2,
  XCircle,
  ChevronRight,
  RotateCcw,
  Award,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  Sparkles,
  Scale,
  Flame,
  Infinity as InfinityIcon,
  Trophy,
} from 'lucide-react';
import Card from '../../Card';
import {
  requiredEquity,
  priceOfCall,
  hitOnTurn,
  hitOnRiver,
  hitByRiver,
  pct,
  ruleOfFour,
  ruleOfTwo,
} from '../../../../lib/learn/pokerMath';
import { reportAcademyLabRun } from './reportAcademyLabRun';
import { countLabel } from '../../../../lib/format/countLabel.mjs';
import { trainingSounds } from '../../../../utils/trainingSounds';
import { useClubArenaTableTheme } from '../../../../lib/academy/useClubArenaTableTheme';
import { resolveAcademyDeckStyle, useAcademyPrefs } from '../../../../lib/academy/academyPrefs';

const DRAW_ASSUMPTIONS = 'For this exercise, assume your call buys every remaining card. You win if a listed out arrives and lose otherwise. A live draw can still lose or face another bet.';

const SCENARIOS = [
  {
    id: 'nut-flush-flop',
    title: 'Nut Flush Draw on the Flop',
    street: 'flop',
    drawType: 'Flush Draw',
    hero: [
      { rank: 'A', suit: 'h' },
      { rank: '9', suit: 'h' },
    ],
    board: [
      { rank: 'K', suit: 'h' },
      { rank: '7', suit: 'h' },
      { rank: '2', suit: 'c' },
    ],
    cleanOuts: 9,
    outsOptions: [6, 8, 9, 12],
    outsExplanation:
      'There are 13 hearts in the deck. You see 4 of them (Ah, 9h, Kh, 7h), leaving 9 unseen hearts to make the Nut Flush.',
    pot: 100,
    bet: 35,
    situation: 'Villain fires a small 35% pot continuation bet into 100 Chips on the flop.',
    decisionTip:
      'When this call buys both remaining cards, hitting at least one of nine outs is more likely than the price requires.',
  },
  {
    id: 'oesd-flop',
    title: 'Open-Ended Straight Draw (OESD)',
    street: 'flop',
    drawType: 'OESD',
    hero: [
      { rank: 'J', suit: 'd' },
      { rank: 'T', suit: 'd' },
    ],
    board: [
      { rank: '9', suit: 'c' },
      { rank: '8', suit: 's' },
      { rank: '2', suit: 'h' },
    ],
    cleanOuts: 8,
    outsOptions: [4, 6, 8, 9],
    outsExplanation:
      'Any Queen (4 cards) or any Seven (4 cards) completes your straight on this rainbow flop: 4 + 4 = 8 clean outs.',
    pot: 80,
    bet: 40,
    situation: 'Villain bets half-pot (40 Chips into 80 Chips) on a rainbow 9-8-2 flop.',
    decisionTip:
      'Calling 40 makes a final pot of 160. With two cards guaranteed and eight winning outs, the draw clears the 25% needed.',
  },
  {
    id: 'gutshot-turn',
    title: 'Gutshot Straight Draw on the Turn',
    street: 'turn',
    drawType: 'Gutshot',
    hero: [
      { rank: 'Q', suit: 'h' },
      { rank: 'J', suit: 'd' },
    ],
    board: [
      { rank: 'T', suit: 's' },
      { rank: '8', suit: 'c' },
      { rank: '3', suit: 'h' },
      { rank: '2', suit: 's' },
    ],
    cleanOuts: 4,
    outsOptions: [2, 4, 6, 8],
    outsExplanation:
      'Only a Nine fills your inside straight (Q-J-T-9-8). Four Nines remain in the deck = 4 clean outs.',
    pot: 100,
    bet: 60,
    situation: 'Turn bricks off. Villain fires 60 Chips into the 100-Chip pot with one card left.',
    decisionTip:
      'With only the river left to come, 4 outs is well under 10% equity while the bet demands over 27%. Disciplined fold!',
  },
  {
    id: 'combo-draw-flop',
    title: 'Monster Combo Draw (Flush + OESD)',
    street: 'flop',
    drawType: 'Combo Draw',
    hero: [
      { rank: '9', suit: 's' },
      { rank: '8', suit: 's' },
    ],
    board: [
      { rank: '7', suit: 's' },
      { rank: '6', suit: 's' },
      { rank: '2', suit: 'd' },
    ],
    cleanOuts: 15,
    outsOptions: [9, 12, 15, 17],
    outsExplanation:
      '9 remaining spades make a flush, plus 6 non-spade Tens and Fives complete your straight without double-counting Ts and 5s: 9 + 6 = 15 clean outs.',
    pot: 120,
    bet: 100,
    situation: 'Villain blasts 100 Chips into a 120-Chip flop pot trying to price out draws.',
    decisionTip:
      'With two cards guaranteed, the chance of hitting one of these 15 outs is over 50%. In this exercise each out wins, so that clears the price.',
  },
  {
    id: 'two-overcards-flop',
    title: 'Two Clean Overcards Facing Heavy Pressure',
    street: 'flop',
    drawType: 'Two Overcards',
    hero: [
      { rank: 'A', suit: 's' },
      { rank: 'K', suit: 'd' },
    ],
    board: [
      { rank: 'J', suit: 'c' },
      { rank: '7', suit: 'h' },
      { rank: '3', suit: 's' },
    ],
    cleanOuts: 6,
    outsOptions: [3, 6, 8, 9],
    outsExplanation:
      'Count only the cards that pair your ace or king. Assuming those cards win, there are 3 + 3 = 6 clean outs.',
    pot: 60,
    bet: 50,
    situation: 'Tight villain bets 50 Chips into 60 Chips (83% pot) on a dry J-7-3 board.',
    decisionTip:
      'Even with two cards to come, 6 outs is shy of the steep break-even price demanded by an 83% pot bet. Save your chips!',
  },
  {
    id: 'set-draw-turn',
    title: 'Pocket Pair Hunting a 2-Outer Set',
    street: 'turn',
    drawType: 'Set Draw',
    hero: [
      { rank: '6', suit: 'h' },
      { rank: '6', suit: 'd' },
    ],
    board: [
      { rank: 'A', suit: 's' },
      { rank: 'K', suit: 'c' },
      { rank: '9', suit: 's' },
      { rank: '4', suit: 'd' },
    ],
    cleanOuts: 2,
    outsOptions: [2, 4, 6, 8],
    outsExplanation:
      'You already hold two Sixes. Only the 6c and 6s remain in the deck to improve you to a set = 2 outs.',
    pot: 90,
    bet: 45,
    situation: 'Villain barrels 45 Chips into 90 Chips on the turn on an Ace-King-high board.',
    decisionTip:
      'Chasing a 2-outer on the turn gives you under 5% equity against a 25% pot-odds price. Instant disciplined fold.',
  },
  {
    id: 'dirty-outs-turn',
    title: 'Dirty Outs Caution (Flush Board Straight Draw)',
    street: 'turn',
    drawType: 'Dirty Outs Check',
    hero: [
      { rank: 'J', suit: 'd' },
      { rank: 'T', suit: 'c' },
    ],
    board: [
      { rank: '9', suit: 's' },
      { rank: '8', suit: 's' },
      { rank: '2', suit: 'd' },
      { rank: '5', suit: 's' },
    ],
    cleanOuts: 6,
    outsOptions: [4, 6, 8, 10],
    outsExplanation:
      'Four queens and four sevens complete your straight. In this model, Q♠ and 7♠ lose to a flush, leaving six winning cards.',
    pot: 100,
    bet: 50,
    situation: 'An opponent bets 50 into 100. Assume only non-spade straight cards win because another spade could complete a flush.',
    decisionTip:
      'Six of 46 unseen cards is about 13%. Calling 50 to make a final pot of 200 requires 25%. Fold under these assumptions.',
  },
  {
    id: 'flush-turn-overbet',
    title: 'Flush Draw Facing Big Turn Barrel',
    street: 'turn',
    drawType: 'Flush Draw (Turn)',
    hero: [
      { rank: 'K', suit: 's' },
      { rank: 'Q', suit: 's' },
    ],
    board: [
      { rank: 'T', suit: 's' },
      { rank: '5', suit: 's' },
      { rank: '2', suit: 'd' },
      { rank: '7', suit: 'c' },
    ],
    cleanOuts: 9,
    outsOptions: [6, 8, 9, 12],
    outsExplanation:
      'Four spades are visible (Ks, Qs, Ts, 5s), leaving 9 unseen spades for the river = 9 clean outs.',
    pot: 100,
    bet: 90,
    situation: 'With only the river left, villain fires a chunky 90-Chip bet into 100 Chips.',
    decisionTip:
      'Nine of 46 unseen cards complete the flush, about 19.6%. Calling 90 to make a final pot of 280 requires about 32.1%, so fold in this exercise.',
  },
  {
    id: 'flush-gutshot-turn',
    title: 'Flush Draw + Gutshot on the Turn',
    street: 'turn',
    drawType: '12-Out Combo (Turn)',
    hero: [
      { rank: 'Q', suit: 'd' },
      { rank: 'J', suit: 'd' },
    ],
    board: [
      { rank: 'T', suit: 'd' },
      { rank: '8', suit: 'd' },
      { rank: '3', suit: 'c' },
      { rank: '2', suit: 'h' },
    ],
    cleanOuts: 12,
    outsOptions: [9, 11, 12, 15],
    outsExplanation:
      '9 remaining diamonds make a flush, plus the 3 non-diamond Nines (9s, 9h, 9c) complete your straight without double-counting the 9d: 9 + 3 = 12 clean outs.',
    pot: 100,
    bet: 50,
    situation: 'Villain bets half-pot (50 Chips into 100 Chips) on the turn.',
    decisionTip:
      'Twelve of 46 cards win in this exercise, about 26.1%. That narrowly clears the 25% price.',
  },
  {
    id: 'short-stack-shove',
    title: 'Short-Stack Push/Fold Pot Odds',
    street: 'turn',
    drawType: 'Short-Stack Call',
    hero: [
      { rank: 'A', suit: 'c' },
      { rank: '8', suit: 'c' },
    ],
    board: [
      { rank: 'K', suit: 'c' },
      { rank: '6', suit: 'c' },
      { rank: '2', suit: 'd' },
      { rank: '4', suit: 's' },
    ],
    cleanOuts: 9,
    outsOptions: [6, 8, 9, 12],
    outsExplanation:
      'Four clubs are visible (Ac, 8c, Kc, 6c), leaving 9 remaining clubs for the nut flush.',
    pot: 110,
    bet: 25,
    situation: 'A short-stacked opponent shoves their final 25 Chips all-in into a 110-Chip pot on the turn.',
    decisionTip:
      'Calling 25 makes a final pot of 160. You need 15.6% equity. With nine winning cards out of 46, your chance is about 19.6%.',
  },
];

function computeScenarioMath(scenario) {
  const isFlop = scenario.street === 'flop';
  const reqEq = requiredEquity(scenario.bet, scenario.pot);
  const callPrice = priceOfCall(scenario.bet, scenario.pot + scenario.bet);
  const exactEq = exerciseDrawChance(scenario);
  const nextCardEq = isFlop ? hitOnTurn(scenario.cleanOuts) : hitOnRiver(scenario.cleanOuts);
  const approxEq = isFlop ? ruleOfFour(scenario.cleanOuts) : ruleOfTwo(scenario.cleanOuts);
  const correctAction = exactEq >= reqEq ? 'call' : 'fold';
  const ratio = (scenario.pot + scenario.bet) / Math.max(scenario.bet, 1);

  return {
    isFlop,
    reqEq,
    callPrice,
    exactEq,
    nextCardEq,
    approxEq,
    correctAction,
    ratio,
  };
}

// ============================================================================
// ENDLESS PROCEDURAL POT ODDS & OUTS GENERATOR
// ============================================================================

const ALL_SUITS = ['s', 'h', 'd', 'c'];

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function shuffledSuits() {
  const copy = [...ALL_SUITS];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function generateProceduralPotOddsHand(handNum) {
  const street = Math.random() < 0.55 ? 'flop' : 'turn';
  const isFlop = street === 'flop';
  const [s1, s2, s3, s4] = shuffledSuits();

  const archetypes = [
    () => {
      const combos = [
        { h: ['A', '9'], b: ['K', '6', '2', '4'] },
        { h: ['K', 'T'], b: ['Q', '5', '2', '3'] },
        { h: ['Q', '9'], b: ['A', '5', '2', '4'] },
      ];
      const pick = pickRandom(combos);
      const hero = [
        { rank: pick.h[0], suit: s1 },
        { rank: pick.h[1], suit: s1 },
      ];
      const board = [
        { rank: pick.b[0], suit: s1 },
        { rank: pick.b[1], suit: s1 },
        { rank: pick.b[2], suit: s2 },
        ...(isFlop ? [] : [{ rank: pick.b[3], suit: s3 }]),
      ];
      return {
        drawType: 'Flush Draw',
        title: `Flush Draw On The ${isFlop ? 'Flop' : 'Turn'}`,
        cleanOuts: 9,
        outsNote: 'Four cards of your suit are visible (2 in hand + 2 on board), leaving 9 unseen flush outs.',
        hero,
        board,
      };
    },
    () => {
      const combos = [
        { h: ['J', 'T'], b: ['9', '8', '2', '4'] },
        { h: ['T', '9'], b: ['8', '7', '2', 'K'] },
        { h: ['9', '8'], b: ['7', '6', '2', 'Q'] },
      ];
      const pick = pickRandom(combos);
      const hero = [
        { rank: pick.h[0], suit: s1 },
        { rank: pick.h[1], suit: s2 },
      ];
      const board = [
        { rank: pick.b[0], suit: s3 },
        { rank: pick.b[1], suit: s4 },
        { rank: pick.b[2], suit: s1 },
        ...(isFlop ? [] : [{ rank: pick.b[3], suit: s2 }]),
      ];
      return {
        drawType: 'Open-Ended Straight Draw (OESD)',
        title: `Open-Ended Straight Draw On The ${isFlop ? 'Flop' : 'Turn'}`,
        cleanOuts: 8,
        outsNote: 'Either end of your sequence completes a straight (4 + 4 = 8 clean outs on a rainbow texture).',
        hero,
        board,
      };
    },
    () => {
      const combos = [
        { h: ['9', '8'], b: ['7', '6', '2', 'K'] },
        { h: ['J', 'T'], b: ['9', '8', '3', '2'] },
      ];
      const pick = pickRandom(combos);
      const hero = [
        { rank: pick.h[0], suit: s1 },
        { rank: pick.h[1], suit: s1 },
      ];
      const board = [
        { rank: pick.b[0], suit: s1 },
        { rank: pick.b[1], suit: s1 },
        { rank: pick.b[2], suit: s2 },
        ...(isFlop ? [] : [{ rank: pick.b[3], suit: s3 }]),
      ];
      return {
        drawType: 'Monster Combo Draw (Flush + OESD)',
        title: `15-Out Combo Draw On The ${isFlop ? 'Flop' : 'Turn'}`,
        cleanOuts: 15,
        outsNote: '9 remaining flush cards plus 6 non-flush straight cards (no double-counting) = 15 clean outs.',
        hero,
        board,
      };
    },
    () => {
      const combos = [
        { h: ['Q', 'J'], b: ['T', '8', '3', '2'] },
        { h: ['K', 'Q'], b: ['J', '9', '4', '2'] },
        { h: ['A', 'K'], b: ['Q', 'T', '5', '3'] },
      ];
      const pick = pickRandom(combos);
      const hero = [
        { rank: pick.h[0], suit: s1 },
        { rank: pick.h[1], suit: s2 },
      ];
      const board = [
        { rank: pick.b[0], suit: s3 },
        { rank: pick.b[1], suit: s4 },
        { rank: pick.b[2], suit: s1 },
        ...(isFlop ? [] : [{ rank: pick.b[3], suit: s2 }]),
      ];
      return {
        drawType: 'Gutshot Straight Draw',
        title: `Gutshot Straight Draw On The ${isFlop ? 'Flop' : 'Turn'}`,
        cleanOuts: 4,
        outsNote: 'Only one rank fills the gap in your straight. All four cards of that rank are unseen.',
        hero,
        board,
      };
    },
    () => {
      const combos = [
        { h: ['A', 'K'], b: ['J', '7', '3', '2'] },
        { h: ['A', 'Q'], b: ['T', '6', '2', '4'] },
      ];
      const pick = pickRandom(combos);
      const hero = [
        { rank: pick.h[0], suit: s1 },
        { rank: pick.h[1], suit: s2 },
      ];
      const board = [
        { rank: pick.b[0], suit: s3 },
        { rank: pick.b[1], suit: s4 },
        { rank: pick.b[2], suit: s1 },
        ...(isFlop ? [] : [{ rank: pick.b[3], suit: s2 }]),
      ];
      return {
        drawType: 'Two Clean Overcards',
        title: `Two Overcards On The ${isFlop ? 'Flop' : 'Turn'}`,
        cleanOuts: 6,
        outsNote: 'This exercise assumes pairing either overcard wins. Three cards of each rank remain, giving six outs.',
        hero,
        board,
      };
    },
    () => {
      const combos = [
        { p: '8', b: ['K', '4', '2'] },
        { p: '7', b: ['Q', '5', '2'] },
        { p: '6', b: ['J', '4', '3'] },
      ];
      const pick = pickRandom(combos);
      const hero = [
        { rank: pick.p, suit: s1 },
        { rank: pick.p, suit: s2 },
      ];
      const board = [
        { rank: pick.p, suit: s3 },
        { rank: pick.b[0], suit: s4 },
        { rank: pick.b[1], suit: s1 },
        ...(isFlop ? [] : [{ rank: pick.b[2], suit: s2 }]),
      ];
      const outs = isFlop ? 7 : 10;
      return {
        drawType: 'Set To Full House Or Quads',
        riverOutsAfterMiss: 10,
        title: `Set Hunting A Full House On The ${isFlop ? 'Flop' : 'Turn'}`,
        cleanOuts: outs,
        outsNote: isFlop
          ? 'One card makes quads. Six cards pair the other two board ranks. After a miss, the new turn rank adds three more ways to pair the board, so you have 7 outs on the turn and 10 on the river.'
          : 'On the turn with 3 other unpaired board cards, 1 case card makes Quads and 9 cards pair the board (1 + 9 = 10 outs).',
        hero,
        board,
      };
    },
  ];

  const base = pickRandom(archetypes)();
  const exactEq = exerciseDrawChance({ ...base, street });

  // Pick realistic pot (20-180 Chips, step 10) and bet (10-150 Chips, step 5) with balanced +EV/-EV decisions
  const pot = (Math.floor(Math.random() * 17) + 2) * 10;
  const wantCall = Math.random() < 0.5;
  // The two-answer drill must never grade a break-even decision as profitable.
  // Some draws cannot get the requested side of the price at any available bet.
  const candidates = Array.from({ length: 29 }, (_, i) => 10 + 5 * i);
  const edge = amount => exactEq - requiredEquity(amount, pot);
  const clear = candidates.filter(amount => Math.abs(edge(amount)) >= 0.018);
  const preferred = clear.filter(amount => (edge(amount) > 0) === wantCall);
  const bet = pickRandom(preferred.length ? preferred : clear);

  return {
    id: `proc-${handNum}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    street,
    pot,
    bet,
    ...base,
    situation: `Pot is ${pot} Chips before action. Villain bets ${bet} Chips (${Math.round((bet / pot) * 100)}% pot) on the ${
      isFlop ? 'Flop' : 'Turn'
    }.`,
  };
}

const ICM_SPOTS = [
  {
    id: 'icm-btn-a5o-8bb',
    title: 'Button Short-Stack Steal (Chip-EV)',
    seat: 'BTN',
    stackBb: 8,
    stage: 'Normal MTT (Far From Bubble)',
    pressure: 'Low ICM (Chip-EV)',
    hero: [
      { rank: 'A', suit: 's' },
      { rank: '5', suit: 'd' },
    ],
    context:
      'Action folds to you on the Button with 8 BB (1 BB ante in play). SB has 18 BB and BB has 22 BB. Still 120 players away from the money.',
    correct: 'push',
    explanation:
      'The blinds and ante total 2.5 BB. Winning them adds 31.25% to an 8 BB stack. Your ace reduces the combinations of strong aces that can call. With two players left, this drill favors a shove.',
  },
  {
    id: 'icm-utg-kjo-bubble',
    title: 'Stone Money Bubble Survival',
    seat: 'UTG (9-Max)',
    stackBb: 11,
    stage: 'Stone Money Bubble (1 Off Cash)',
    pressure: 'Extreme ICM Pressure',
    hero: [
      { rank: 'K', suit: 'h' },
      { rank: 'J', suit: 'c' },
    ],
    context:
      'You are UTG at a 9-max table with 11 BB on the exact money bubble. Big stacks behind hold 35 to 55 BB, and two 2 BB micro-stacks at other tables are about to blind out.',
    correct: 'fold',
    explanation:
      'Eight players can still act and several cover you. Two very short stacks make survival valuable. Folding K-J offsuit avoids a costly confrontation, though the cash is never guaranteed.',
  },
  {
    id: 'icm-sb-q8s-ft-cover',
    title: 'Final Table Blind-vs-Blind Cover',
    seat: 'SB (Covers BB)',
    stackBb: 12,
    stage: 'Final Table (5 Players Left)',
    pressure: 'ICM Leverage In Your Favor',
    hero: [
      { rank: 'Q', suit: 's' },
      { rank: '8', suit: 's' },
    ],
    context:
      'You have 12 BB in the small blind. The big blind has 7 BB and tends to fold to shoves. Another player has 6 BB, with a steep pay jump coming.',
    correct: 'push',
    explanation:
      'The effective stack is 7 BB. The big blind risks elimination before the shorter stack and may fold more often. Q-8 suited can benefit from that pressure. A wider calling range reduces the appeal of shoving.',
  },
  {
    id: 'icm-co-a9s-14bb',
    title: 'Cutoff Suited Ace At 14 BB',
    seat: 'CO',
    stackBb: 14,
    stage: 'Final Table Bubble (10 Left)',
    pressure: 'Moderate ICM Pressure',
    hero: [
      { rank: 'A', suit: 'd' },
      { rank: '9', suit: 'd' },
    ],
    context:
      'You have 14 BB in the cutoff with a 1 BB big blind ante. The button (26 BB), small blind (19 BB) and big blind (30 BB) have been folding often. The next pay jump is small.',
    correct: 'push',
    explanation:
      'In this push-or-fold exercise, A-9 suited blocks some strong aces and can make a nut flush when called. Tight opponents give you chances to win 2.5 BB uncontested. Other strategies may include a small raise.',
  },
  {
    id: 'icm-co-44-4left',
    title: '4-Handed Final Table Pay-Jump Trap',
    seat: 'CO',
    stackBb: 12,
    stage: 'Final Table (4 Players Left)',
    pressure: 'Extreme ICM Pay Jump',
    hero: [
      { rank: '4', suit: 's' },
      { rank: '4', suit: 'c' },
    ],
    context:
      'Four players remain. The next pay jump is large. You have 12 BB in the cutoff. The button has 42 BB and the small blind has 38 BB. Both call widely. The big blind starts the hand with 2.5 BB.',
    correct: 'fold',
    explanation:
      'The big blind is short but still has chips behind after posting a blind. Both larger stacks can eliminate you. With frequent calls and a large pay jump, this drill favors folding fours.',
  },
  {
    id: 'icm-utg-a7o-6bb',
    title: '6 BB Danger-Zone Shove',
    seat: 'UTG (6-Max)',
    stackBb: 6,
    stage: 'Mid-Stage Normal MTT',
    pressure: 'Low ICM (Chip-EV)',
    hero: [
      { rank: 'A', suit: 'c' },
      { rank: '7', suit: 'h' },
    ],
    context:
      'You have 6 BB under the gun at a six-handed table. The big blind posts a 1 BB ante. You are due to post next hand and the money bubble is far away.',
    correct: 'push',
    explanation:
      'The next big blind and ante cost 2 BB in total. A-7 offsuit blocks some strong calling hands. Moving in now gives you a chance to win the pot before your stack gets shorter.',
  },
  {
    id: 'icm-sb-k6o-9bb',
    title: 'Blind Versus Blind With 9 BB',
    seat: 'SB',
    stackBb: 9,
    stage: 'Normal MTT (1 BB Ante)',
    pressure: 'Low ICM (Chip-EV)',
    hero: [
      { rank: 'K', suit: 'd' },
      { rank: '6', suit: 's' },
    ],
    context:
      'Everyone folds to you in the Small Blind with 9 BB. Only the Big Blind (20 BB) is left to act with 2.5 BB already in the middle.',
    correct: 'push',
    explanation:
      'Only the big blind remains. K-6 offsuit can win uncontested or make a pair when called. The ante rewards aggression here, though the best action depends on how often the big blind calls.',
  },
  {
    id: 'icm-utg-qto-15bb-bubble',
    title: 'Dominated Broadway Under Bubble Pressure',
    seat: 'UTG (9-Max)',
    stackBb: 15,
    stage: 'Money Bubble (2 Off Cash)',
    pressure: 'High ICM Pressure',
    hero: [
      { rank: 'Q', suit: 'h' },
      { rank: 'T', suit: 'd' },
    ],
    context:
      'You are UTG at a full 9-max table with 15 BB, two eliminations away from cashing. Eight players act behind you including 50 BB big stacks in CO and BTN.',
    correct: 'fold',
    explanation:
      'With eight players behind, a call can put you up against hands such as A-Q or K-Q that share a high card and have a better kicker. Close to the money, folding preserves your stack.',
  },
];

const POT_ODDS_BEST_KEY = 'sp-academy-pot-odds-endless-best';

function normalizePotOddsTab(rawMode) {
  if (rawMode === 'icm' || rawMode === 'push-fold' || rawMode === 'pushfold') return 'icm';
  if (rawMode === 'endless' || rawMode === 'procedural') return 'endless';
  if (rawMode === 'sandbox' || rawMode === 'calculator') return 'sandbox';
  return 'trainer';
}

export default function PotOddsOutsLab({ initialMode = 'trainer', onComplete, soundEnabled = true, scoreOwner = null }) {
  const arenaTheme = useClubArenaTableTheme();
  const [prefs] = useAcademyPrefs();
  const resolvedDeckStyle = resolveAcademyDeckStyle(prefs);
  const colorBlind = Boolean(prefs.colorBlindDeck);
  const [activeTab, setActiveTab] = useState(() => normalizePotOddsTab(initialMode)); // 'trainer' | 'endless' | 'sandbox' | 'icm'

  useEffect(() => {
    if (initialMode) {
      setActiveTab(normalizePotOddsTab(initialMode));
    }
  }, [initialMode]);

  // Trainer state
  const [index, setIndex] = useState(0);
  const [step, setStep] = useState(1); // 1: count outs, 2: rule of 4&2 vs exact, 3: call/fold
  const [outsPicked, setOutsPicked] = useState(null);
  const [actionPicked, setActionPicked] = useState(null);
  const [completedIds, setCompletedIds] = useState(() => new Set());
  const [correctDecisions, setCorrectDecisions] = useState(0);
  const [curatedStreak, setCuratedStreak] = useState(0);
  const [curatedBestStreak, setCuratedBestStreak] = useState(0);
  const [finishedAll, setFinishedAll] = useState(false);
  const [completedModes, setCompletedModes] = useState({});
  const completionFired = Boolean(completedModes[activeTab]);
  const setCompletionFired = value => setCompletedModes(previous => ({ ...previous, [activeTab]: value }));

  const playSfx = useCallback(
    (name) => {
      if (!soundEnabled) return;
      try {
        trainingSounds.play(name);
      } catch {
        // Ignore audio errors
      }
    },
    [soundEnabled]
  );

  // Endless Procedural Math state
  const [procHandNum, setProcHandNum] = useState(1);
  const [procScenario, setProcScenario] = useState(() => generateProceduralPotOddsHand(1));
  const [procAction, setProcAction] = useState(null);
  const [procAnswered, setProcAnswered] = useState(0);
  const [procCorrect, setProcCorrect] = useState(0);
  const [procStreak, setProcStreak] = useState(0);
  const [procBestStreak, setProcBestStreak] = useState(0);
  const [procPersonalBest, setProcPersonalBest] = useState(0);
  const lastPersistedProcRef = useRef(0);

  // Sandbox state
  const [sbStreet, setSbStreet] = useState('flop');
  const [sbPot, setSbPot] = useState(100);
  const [sbBet, setSbBet] = useState(50);
  const [sbOuts, setSbOuts] = useState(9);

  // Push/Fold & ICM Bubble state (Course 5.2)
  const [icmIdx, setIcmIdx] = useState(0);
  const [icmChoice, setIcmChoice] = useState(null);
  const [icmCorrect, setIcmCorrect] = useState(0);
  const [icmAnswered, setIcmAnswered] = useState(0);
  const [icmStreak, setIcmStreak] = useState(0);
  const [icmBestStreak, setIcmBestStreak] = useState(0);
  const [icmDone, setIcmDone] = useState(false);
  const icmPersistedRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = Number(localStorage.getItem(labBestKey(POT_ODDS_BEST_KEY, scoreOwner)) || 0);
      if (Number.isFinite(saved) && saved > 0) setProcPersonalBest(saved);
    } catch (_) {}
  }, []);

  const persistCuratedMathRun = useCallback((correctCount, totalCount, bestStreak) =>
    reportAcademyLabRun(onComplete, {
      labId: 'pot-odds-outs', mode: 'curated', correctCount, totalCount, bestStreak, completed: true,
    }), [onComplete]);

  const persistEndlessMathRun = useCallback((correctCount, totalCount, bestStreak, completed = false) => {
    if (totalCount < 5 || totalCount === lastPersistedProcRef.current) return;
    lastPersistedProcRef.current = totalCount;
    return reportAcademyLabRun(onComplete, {
      labId: 'pot-odds-outs', mode: 'endless_procedural', correctCount, totalCount, bestStreak, completed,
    });
  }, [onComplete]);

  const persistIcmRun = useCallback((correctCount, totalCount, bestStreak) =>
    reportAcademyLabRun(onComplete, {
      labId: 'pot-odds-outs', mode: 'icm', correctCount, totalCount, bestStreak, completed: true,
    }), [onComplete]);

  const icmSpot = ICM_SPOTS[icmIdx];

  const handleIcmPick = (choice) => {
    if (icmChoice !== null || icmDone) return;
    setIcmChoice(choice);
    const isRight = choice === icmSpot.correct;
    const nextAnswered = icmAnswered + 1;
    const nextCorrect = isRight ? icmCorrect + 1 : icmCorrect;
    const nextStreak = isRight ? icmStreak + 1 : 0;
    const nextBest = Math.max(icmBestStreak, nextStreak);
    setIcmAnswered(nextAnswered);
    setIcmCorrect(nextCorrect);
    setIcmStreak(nextStreak);
    setIcmBestStreak(nextBest);
    playSfx(isRight ? 'correct' : 'incorrect');

    if (nextAnswered >= ICM_SPOTS.length && !icmPersistedRef.current) {
      icmPersistedRef.current = true;
      setCompletionFired(true);
      persistIcmRun(nextCorrect, nextAnswered, nextBest);
    }
  };

  const handleNextIcm = () => {
    if (icmIdx + 1 < ICM_SPOTS.length) {
      setIcmIdx((i) => i + 1);
      setIcmChoice(null);
    } else {
      setIcmDone(true);
    }
  };

  const handleRestartIcm = () => {
    setIcmIdx(0);
    setIcmChoice(null);
    setIcmCorrect(0);
    setIcmAnswered(0);
    setIcmStreak(0);
    setIcmBestStreak(0);
    setIcmDone(false);
    setCompletionFired(false);
    icmPersistedRef.current = false;
  };

  const scenario = SCENARIOS[index];
  const math = useMemo(() => computeScenarioMath(scenario), [scenario]);
  const procMath = useMemo(() => computeScenarioMath(procScenario), [procScenario]);

  const handleProcActionPick = (choice) => {
    if (procAction !== null) return;
    setProcAction(choice);
    const isRight = choice === procMath.correctAction;
    const nextAnswered = procAnswered + 1;
    const nextCorrect = isRight ? procCorrect + 1 : procCorrect;
    setProcAnswered(nextAnswered);
    setProcCorrect(nextCorrect);

    let nextBest = procBestStreak;
    if (isRight) {
      const nextStreak = procStreak + 1;
      setProcStreak(nextStreak);
      nextBest = Math.max(procBestStreak, nextStreak);
      setProcBestStreak(nextBest);
      if (nextBest > procPersonalBest) {
        setProcPersonalBest(nextBest);
        try {
          if ((getAuthUser()?.id || null) === scoreOwner) {
            localStorage.setItem(labBestKey(POT_ODDS_BEST_KEY, scoreOwner), String(nextBest));
          }
        } catch (_) {}
      }
      playSfx('correct');
    } else {
      setProcStreak(0);
      playSfx('incorrect');
    }

    if (nextAnswered >= 6 && !completionFired) {
      setCompletionFired(true);
      persistEndlessMathRun(nextCorrect, nextAnswered, nextBest, true);
    } else if (nextAnswered >= 5 && nextAnswered % 5 === 0) {
      persistEndlessMathRun(nextCorrect, nextAnswered, nextBest);
    }
  };

  const handleNextProcedural = () => {
    const nextNum = procHandNum + 1;
    setProcHandNum(nextNum);
    setProcAction(null);
    setProcScenario(generateProceduralPotOddsHand(nextNum));
  };

  const handleResetProcedural = () => {
    if (procAnswered >= 5) {
      persistEndlessMathRun(procCorrect, procAnswered, procBestStreak);
    }
    lastPersistedProcRef.current = 0;
    setCompletionFired(false);
    setProcHandNum(1);
    setProcScenario(generateProceduralPotOddsHand(1));
    setProcAction(null);
    setProcAnswered(0);
    setProcCorrect(0);
    setProcStreak(0);
    setProcBestStreak(0);
  };

  const sandboxMath = useMemo(() => {
    const isFlop = sbStreet === 'flop';
    const reqEq = requiredEquity(sbBet, sbPot);
    const callPrice = priceOfCall(sbBet, sbPot + sbBet);
    const exactEq = isFlop ? hitByRiver(sbOuts) : hitOnRiver(sbOuts);
    const nextCardEq = isFlop ? hitOnTurn(sbOuts) : hitOnRiver(sbOuts);
    const approxEq = isFlop ? ruleOfFour(sbOuts) : ruleOfTwo(sbOuts);
    const isProfitable = exactEq >= reqEq;
    const edgePct = (exactEq - reqEq) * 100;
    const ratio = (sbPot + sbBet) / Math.max(sbBet, 1);

    return {
      isFlop,
      reqEq,
      callPrice,
      exactEq,
      nextCardEq,
      approxEq,
      isProfitable,
      edgePct,
      ratio,
    };
  }, [sbStreet, sbPot, sbBet, sbOuts]);

  const handleOutsPick = (val) => {
    if (outsPicked !== null) return;
    setOutsPicked(val);
    playSfx(val === scenario.cleanOuts ? 'correct' : 'incorrect');
  };

  const handleActionPick = (choice) => {
    if (actionPicked !== null) return;
    setActionPicked(choice);
    const isRight = choice === math.correctAction;
    const nextCorrect = isRight ? correctDecisions + 1 : correctDecisions;
    const nextStreak = isRight ? curatedStreak + 1 : 0;
    const nextBest = Math.max(curatedBestStreak, nextStreak);
    setCorrectDecisions(nextCorrect);
    setCuratedStreak(nextStreak);
    setCuratedBestStreak(nextBest);
    playSfx(isRight ? 'correct' : 'incorrect');

    const nextSet = new Set(completedIds);
    nextSet.add(scenario.id);
    setCompletedIds(nextSet);

    if (nextSet.size >= 6 && !completionFired) {
      setCompletionFired(true);
      persistCuratedMathRun(nextCorrect, nextSet.size, nextBest);
    }
  };

  const handleNextScenario = () => {
    if (index + 1 < SCENARIOS.length) {
      setIndex((i) => i + 1);
      setStep(1);
      setOutsPicked(null);
      setActionPicked(null);
    } else {
      setFinishedAll(true);
    }
  };

  const handleRestartTrainer = () => {
    setIndex(0);
    setStep(1);
    setOutsPicked(null);
    setActionPicked(null);
    setCompletedIds(new Set());
    setCorrectDecisions(0);
    setCuratedStreak(0);
    setCuratedBestStreak(0);
    setFinishedAll(false);
    setCompletionFired(false);
  };

  const keyHandlerRef = useRef(null);
  keyHandlerRef.current = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (
      e.target &&
      (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.target.isContentEditable)
    ) {
      return;
    }

    const lower = e.key.toLowerCase();
    if (activeTab === 'icm' && !icmDone) {
      if (icmChoice === null) {
        if (lower === 'p' || e.key === '1') {
          e.preventDefault();
          handleIcmPick('push');
        } else if (lower === 'f' || e.key === '2') {
          e.preventDefault();
          handleIcmPick('fold');
        }
      } else if (e.key === 'Enter' || e.key === 'ArrowRight') {
        e.preventDefault();
        handleNextIcm();
      }
      return;
    }

    if (activeTab === 'endless') {
      if (procAction === null) {
        if (lower === 'c' || e.key === '1') {
          e.preventDefault();
          handleProcActionPick('call');
        } else if (lower === 'f' || e.key === '2') {
          e.preventDefault();
          handleProcActionPick('fold');
        }
      } else if (e.key === 'Enter' || e.key === 'ArrowRight') {
        e.preventDefault();
        handleNextProcedural();
      }
      return;
    }

    if (activeTab === 'trainer' && !finishedAll) {
      if (step === 1) {
        if (outsPicked === null) {
          const idxMap = { '1': 0, '2': 1, '3': 2, '4': 3 };
          if (e.key in idxMap && scenario.outsOptions[idxMap[e.key]] !== undefined) {
            e.preventDefault();
            handleOutsPick(scenario.outsOptions[idxMap[e.key]]);
          }
        } else if (e.key === 'Enter' || e.key === 'ArrowRight') {
          e.preventDefault();
          setStep(2);
        }
      } else if (step === 2) {
        if (e.key === 'Enter' || e.key === 'ArrowRight') {
          e.preventDefault();
          setStep(3);
        }
      } else if (step === 3) {
        if (actionPicked === null) {
          if (lower === 'c' || e.key === '1') {
            e.preventDefault();
            handleActionPick('call');
          } else if (lower === 'f' || e.key === '2') {
            e.preventDefault();
            handleActionPick('fold');
          }
        } else if (e.key === 'Enter' || e.key === 'ArrowRight') {
          e.preventDefault();
          handleNextScenario();
        }
      }
    }
  };

  useEffect(() => {
    const onKeyDown = (e) => keyHandlerRef.current?.(e);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="sp-po-root">
      <style dangerouslySetInnerHTML={{ __html: `
        .sp-po-root {
          width: 100%;
          max-width: 920px;
          margin: 0 auto;
          color: var(--sp-text-primary, #f1f5f9);
          font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          box-sizing: border-box;
        }
        .sp-po-root * {
          box-sizing: border-box;
        }
        .sp-po-root button:focus-visible,
        .sp-po-root input:focus-visible {
          outline: 2px solid #00D4FF;
          outline-offset: 2px;
        }
        .sp-po-card {
          background: var(--sp-surface-1, #080d16);
          border: 1px solid var(--sp-border, #1e293b);
          border-radius: 8px;
          padding: 16px;
        }
        .sp-po-tabs {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 8px;
          background: var(--sp-bg, #0a0a0a);
          padding: 4px;
          border-radius: 8px;
          border: 1px solid var(--sp-border, #1e293b);
          margin-bottom: 16px;
        }
        @media (max-width: 768px) {
          .sp-po-tabs {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        @media (max-width: 600px) {
          .sp-po-tabs {
            grid-template-columns: minmax(0, 1fr);
          }
        }
        .sp-po-tab {
          min-height: 44px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          border-radius: 6px;
          border: 1px solid transparent;
          background: transparent;
          color: #94a3b8;
          font-size: 13px;
          font-weight: 700;
          padding: 8px 10px;
          cursor: pointer;
        }
        .sp-po-tab[data-active="true"] {
          background: rgba(0, 212, 255, 0.14);
          border-color: rgba(0, 212, 255, 0.45);
          color: #00D4FF;
        }
        .sp-po-cards-stage {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: center;
          gap: 18px;
          padding: 16px 12px;
          border-radius: 8px;
          background: radial-gradient(circle at top, rgba(56, 189, 248, 0.12), rgba(10, 10, 10, 0.85));
          border: 1px solid var(--sp-border-strong, #283654);
          margin-bottom: 16px;
        }
        .sp-po-outs-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 10px;
        }
        @media (max-width: 600px) {
          .sp-po-outs-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        .sp-po-choice-btn {
          min-height: 48px;
          border-radius: 8px;
          border: 1px solid var(--sp-border, #1e293b);
          background: var(--sp-surface-2, #0f172a);
          color: #f8fafc;
          font-size: 15px;
          font-weight: 800;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          padding: 10px 14px;
          transition: all 0.15s ease;
        }
        .sp-po-choice-btn:hover:not(:disabled) {
          border-color: #00D4FF;
          background: var(--sp-surface-3, #18233c);
        }
        .sp-po-two-col {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 12px;
        }
        @media (max-width: 600px) {
          .sp-po-two-col {
            grid-template-columns: minmax(0, 1fr);
          }
        }
        .sp-po-primary-btn {
          min-height: 46px;
          border-radius: 8px;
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
        .sp-po-range {
          width: 100%;
          accent-color: #00D4FF;
          height: 28px;
          cursor: pointer;
        }
        @media (prefers-reduced-motion: reduce) {
          .sp-po-root *, .sp-po-root *::before, .sp-po-root *::after {
            transition: none !important;
            animation: none !important;
          }
        }
      ` }} />

      <div className="sp-po-card">
        {/* Header */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            marginBottom: 14,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <Calculator size={18} color="#00D4FF" />
              <span
                style={{
                  fontSize: 'var(--academy-detail, 1rem)',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  color: '#00D4FF',
                }}
              >
                Lab 7 · Pot Odds, Outs &amp; Rule Of 4 &amp; 2
              </span>
            </div>
            <h3 style={{ margin: 0, fontSize: 19, fontWeight: 800, color: '#f1f5f9' }}>
              Live Poker Math Speed Trainer
            </h3>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                padding: '6px 12px',
                borderRadius: 6,
                fontSize: 'var(--academy-detail, 1rem)',
                fontWeight: 700,
                background: completionFired
                  ? 'rgba(244, 248, 255, 0.14)'
                  : 'var(--sp-surface-2, #0f172a)',
                border: `1px solid ${
                  completionFired ? 'rgba(244, 248, 255, 0.45)' : 'var(--sp-border, #1e293b)'
                }`,
                color: completionFired ? '#F4F8FF' : '#cbd5e1',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              {completionFired && <Award size={14} />}
              {activeTab === 'sandbox' ? 'Explore Pot Odds' : activeTab === 'icm'
                ? `${icmAnswered} Of ${ICM_SPOTS.length} ICM Spots Played`
                : activeTab === 'endless'
                ? `${countLabel(procAnswered, 'Hand')} Played · Goal 6`
                : `${completedIds.size} Of ${countLabel(SCENARIOS.length, 'Hand')} Played · Goal 6`}
            </span>
          </div>
        </div>

        {/* Tabs */}
        <div className="sp-po-tabs" role="tablist" aria-label="Pot odds lab views">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'trainer'}
            data-active={activeTab === 'trainer'}
            className="sp-po-tab"
            onClick={() => setActiveTab('trainer')}
          >
            <Calculator size={16} />
            <span>Curated Drills (10)</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'endless'}
            data-active={activeTab === 'endless'}
            className="sp-po-tab"
            onClick={() => setActiveTab('endless')}
          >
            <InfinityIcon size={16} />
            <span>Endless Procedural Math</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'sandbox'}
            data-active={activeTab === 'sandbox'}
            className="sp-po-tab"
            onClick={() => setActiveTab('sandbox')}
          >
            <SlidersHorizontal size={16} />
            <span>Pot Odds Sandbox</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'icm'}
            data-active={activeTab === 'icm'}
            className="sp-po-tab"
            onClick={() => setActiveTab('icm')}
          >
            <Trophy size={16} />
            <span>Push/Fold &amp; ICM</span>
          </button>
        </div>

        {/* TAB: PUSH/FOLD & ICM BUBBLE (COURSE 5.2) */}
        {activeTab === 'icm' && !icmDone && (
          <div>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                marginBottom: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span
                  style={{
                    fontSize: 'var(--academy-detail, 1rem)',
                    fontWeight: 800,
                    padding: '4px 9px',
                    borderRadius: 6,
                    background: 'rgba(0, 212, 255, 0.14)',
                    color: '#00D4FF',
                    textTransform: 'uppercase',
                  }}
                >
                  Spot {icmIdx + 1} / {ICM_SPOTS.length} · {icmSpot.seat} · {icmSpot.stackBb} BB
                </span>
                <span
                  style={{
                    fontSize: 'var(--academy-detail, 1rem)',
                    fontWeight: 700,
                    padding: '4px 9px',
                    borderRadius: 6,
                    background: 'rgba(56, 189, 248, 0.14)',
                    color: '#BAE6FD',
                  }}
                >
                  {icmSpot.stage}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span
                  style={{
                    fontSize: 'var(--academy-detail, 1rem)',
                    fontWeight: 700,
                    padding: '4px 9px',
                    borderRadius: 6,
                    background: 'rgba(244, 248, 255, 0.12)',
                    color: '#BAE6FD',
                  }}
                >
                  {icmCorrect}/{icmAnswered} ({icmAnswered > 0 ? Math.round((icmCorrect / icmAnswered) * 100) : 0}%)
                </span>
                <span
                  style={{
                    fontSize: 'var(--academy-detail, 1rem)',
                    fontWeight: 700,
                    padding: '4px 9px',
                    borderRadius: 6,
                    background: 'rgba(56, 189, 248, 0.12)',
                    color: '#BAE6FD',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <Flame size={13} />
                  Streak {icmStreak}
                </span>
              </div>
            </div>

            <div
              className="sp-po-cards-stage"
              style={{
                borderRadius: 8,
                background:
                  arenaTheme?.feltLayers ||
                  'radial-gradient(circle at top, #132A2E, #0A111D)',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
                <span
                  style={{
                    fontSize: 'var(--academy-detail, 1rem)',
                    fontWeight: 800,
                    padding: '4px 10px',
                    borderRadius: 6,
                    background: 'rgba(6, 16, 31, 0.82)',
                    border: '1px solid rgba(0, 212, 255, 0.45)',
                    color: '#00D4FF',
                  }}
                >
                  Your Stack: {icmSpot.stackBb} BB
                </span>
                <span
                  style={{
                    fontSize: 'var(--academy-detail, 1rem)',
                    fontWeight: 800,
                    padding: '4px 10px',
                    borderRadius: 6,
                    background: 'rgba(6, 16, 31, 0.82)',
                    border: '1px solid rgba(56, 189, 248, 0.45)',
                    color: '#E0F2FE',
                  }}
                >
                  {icmSpot.pressure}
                </span>
              </div>

              <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
                {icmSpot.hero.map((c) => (
                  <Card
                    key={`${icmSpot.id}-${c.rank}${c.suit}`}
                    rank={c.rank}
                    suit={c.suit}
                    size="large"
                    fourColorDeck={prefs.fourColorDeck}
                    colorBlind={colorBlind}
                    deckStyle={resolvedDeckStyle}
                    cardBackUrl={arenaTheme?.cardBackUrl}
                  />
                ))}
              </div>
            </div>

            <div
              style={{
                background: 'var(--sp-surface-2, #0f172a)',
                border: '1px solid var(--sp-border, #1e293b)',
                borderRadius: 8,
                padding: 16,
              }}
            >
              <div style={{ fontSize: 'var(--academy-copy, 1.125rem)', fontWeight: 800, color: '#F8FAFC', marginBottom: 6 }}>
                {icmSpot.title}
              </div>
              <p style={{ margin: '0 0 14px', fontSize: 'var(--academy-copy, 1.125rem)', lineHeight: 1.55, color: '#CBD5E1' }}>
                {icmSpot.context}
              </p>

              <div className="sp-po-two-col">
                <button
                  type="button"
                  className="sp-po-choice-btn"
                  disabled={icmChoice !== null}
                  onClick={() => handleIcmPick('push')}
                  style={{
                    minHeight: 54,
                    borderRadius: 8,
                    borderColor:
                      icmChoice !== null && icmSpot.correct === 'push'
                        ? '#F4F8FF'
                        : icmChoice === 'push' && icmSpot.correct !== 'push'
                        ? '#F87171'
                        : 'rgba(244, 248, 255, 0.4)',
                    background:
                      icmChoice !== null && icmSpot.correct === 'push'
                        ? 'rgba(244, 248, 255, 0.2)'
                        : 'rgba(244, 248, 255, 0.08)',
                    color: '#F4F8FF',
                  }}
                >
                  <TrendingUp size={18} />
                  <span>[1] Push All-In ({icmSpot.stackBb} BB)</span>
                </button>

                <button
                  type="button"
                  className="sp-po-choice-btn"
                  disabled={icmChoice !== null}
                  onClick={() => handleIcmPick('fold')}
                  style={{
                    minHeight: 54,
                    borderRadius: 8,
                    borderColor:
                      icmChoice !== null && icmSpot.correct === 'fold'
                        ? '#F4F8FF'
                        : icmChoice === 'fold' && icmSpot.correct !== 'fold'
                        ? '#F87171'
                        : 'rgba(248, 113, 113, 0.4)',
                    background:
                      icmChoice !== null && icmSpot.correct === 'fold'
                        ? 'rgba(244, 248, 255, 0.2)'
                        : 'rgba(248, 113, 113, 0.08)',
                    color: '#F87171',
                  }}
                >
                  <TrendingDown size={18} />
                  <span>[2] Disciplined Fold</span>
                </button>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    padding: '4px 10px',
                    borderRadius: 6,
                    background: '#06101F',
                    border: '1px solid rgba(148, 163, 184, 0.28)',
                    color: '#94A3B8',
                    fontSize: 'var(--academy-detail, 1rem)',
                    fontWeight: 700,
                  }}
                >
                  Keys: 1 / P Push All-In · 2 / F Fold · Enter / Right Arrow Next
                </span>
              </div>

              {icmChoice !== null && (
                <div
                  style={{
                    marginTop: 14,
                    padding: 14,
                    borderRadius: 8,
                    background:
                      icmChoice === icmSpot.correct
                        ? 'rgba(244, 248, 255, 0.1)'
                        : 'rgba(248, 113, 113, 0.1)',
                    border: `1px solid ${
                      icmChoice === icmSpot.correct
                        ? 'rgba(244, 248, 255, 0.45)'
                        : 'rgba(248, 113, 113, 0.45)'
                    }`,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                    {icmChoice === icmSpot.correct ? (
                      <CheckCircle2 size={18} color="#F4F8FF" />
                    ) : (
                      <AlertTriangle size={18} color="#F87171" />
                    )}
                    <span style={{ fontWeight: 800, fontSize: 'var(--academy-copy, 1.125rem)', color: '#F8FAFC' }}>
                      {icmChoice === icmSpot.correct ? 'Practice Line: ' : 'Suggested Line: '}
                      {icmSpot.correct === 'push' ? 'Push All-In' : 'Fold'}
                    </span>
                  </div>
                  <p style={{ margin: '0 0 12px', fontSize: 'var(--academy-copy, 1.125rem)', lineHeight: 1.55, color: '#E2E8F0' }}>
                    {icmSpot.explanation}
                  </p>
                  <button
                    type="button"
                    className="sp-po-primary-btn"
                    style={{ borderRadius: 8 }}
                    onClick={handleNextIcm}
                  >
                    <span>{icmIdx + 1 < ICM_SPOTS.length ? 'Next ICM Spot' : 'View ICM Summary'}</span>
                    <ChevronRight size={16} />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'icm' && icmDone && (
          <div
            style={{
              padding: 24,
              borderRadius: 8,
              background: 'var(--sp-surface-2, #0f172a)',
              border: '1px solid rgba(244, 248, 255, 0.45)',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <Sparkles size={34} color="#F4F8FF" />
            <div style={{ fontSize: 26, fontWeight: 900, color: '#F4F8FF' }}>
              {icmCorrect} / {ICM_SPOTS.length} Correct ICM Push/Fold Reads
            </div>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
              Short-Stack Push/Fold &amp; ICM Bubble Drill Complete
            </div>
            <p style={{ margin: 0, maxWidth: 520, fontSize: 'var(--academy-copy, 1.125rem)', lineHeight: 1.55, color: '#CBD5E1' }}>
              These Are Push-Or-Fold Examples. Exact ICM Decisions Depend On All Stacks, Payouts And Calling Ranges. Consider Who Can Eliminate You And How Much The Next Pay Jump Matters.
            </p>
            <button
              type="button"
              className="sp-po-primary-btn"
              style={{ borderRadius: 8 }}
              onClick={handleRestartIcm}
            >
              <RotateCcw size={16} />
              <span>Replay All {ICM_SPOTS.length} ICM Spots</span>
            </button>
          </div>
        )}

        {/* TAB: ENDLESS PROCEDURAL MATH */}
        {activeTab === 'endless' && (
          <div>
            {/* Endless Stats Header */}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                marginBottom: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span
                  style={{
                    fontSize: 'var(--academy-detail, 1rem)',
                    fontWeight: 800,
                    padding: '4px 9px',
                    borderRadius: 6,
                    background: procMath.isFlop ? 'rgba(0, 212, 255, 0.14)' : 'rgba(56, 189, 248, 0.14)',
                    color: procMath.isFlop ? '#00D4FF' : '#38BDF8',
                    textTransform: 'uppercase',
                  }}
                >
                  {procMath.isFlop ? 'Flop · 2 Cards To Come (Rule Of 4)' : 'Turn · 1 Card To Come (Rule Of 2)'}
                </span>
                <span style={{ fontSize: 'var(--academy-copy, 1.125rem)', fontWeight: 700, color: '#E2E8F0' }}>
                  Hand #{procHandNum}: {procScenario.drawType}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span
                  style={{
                    fontSize: 'var(--academy-detail, 1rem)',
                    fontWeight: 700,
                    padding: '4px 9px',
                    borderRadius: 6,
                    background: 'rgba(244, 248, 255, 0.12)',
                    color: '#BAE6FD',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  <Trophy size={13} />
                  {procCorrect}/{procAnswered} (
                  {procAnswered > 0 ? Math.round((procCorrect / procAnswered) * 100) : 0}%)
                </span>
                <span
                  style={{
                    fontSize: 'var(--academy-detail, 1rem)',
                    fontWeight: 700,
                    padding: '4px 9px',
                    borderRadius: 6,
                    background: 'rgba(56, 189, 248, 0.12)',
                    color: '#BAE6FD',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  <Flame size={13} />
                  Streak {procStreak}
                  {Math.max(procBestStreak, procPersonalBest) > 0
                    ? ` · ${scoreOwner ? 'Personal Best' : 'Device Best'} ${Math.max(procBestStreak, procPersonalBest)}`
                    : ''}
                </span>
                <button
                  type="button"
                  onClick={handleResetProcedural}
                  aria-label="Reset endless math session"
                  style={{
                    minHeight: 44,
                    padding: '4px 10px',
                    borderRadius: 6,
                    border: '1px solid #1e293b',
                    background: 'var(--sp-surface-2, #0f172a)',
                    color: '#CBD5E1',
                    fontSize: 'var(--academy-detail, 1rem)',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  <RotateCcw size={13} />
                  <span>New Run</span>
                </button>
              </div>
            </div>

            {/* Cards Stage */}
            <div
              className="sp-po-cards-stage"
              style={{
                borderRadius: 8,
                background:
                  arenaTheme?.feltLayers ||
                  'radial-gradient(circle at top, #132A2E, #0A111D)',
              }}
            >
              <div style={{ textAlign: 'center' }}>
                <div
                  style={{
                    fontSize: 'var(--academy-detail, 1rem)',
                    fontWeight: 800,
                    color: '#00D4FF',
                    textTransform: 'uppercase',
                    marginBottom: 8,
                  }}
                >
                  Your Hand
                </div>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
                  {procScenario.hero.map((c) => (
                    <Card
                      key={`${procScenario.id}-h-${c.rank}${c.suit}`}
                      rank={c.rank}
                      suit={c.suit}
                      size="medium"
                      fourColorDeck={prefs.fourColorDeck}
                      cardBackUrl={arenaTheme?.cardBackUrl}
                    />
                  ))}
                </div>
              </div>

              <div style={{ textAlign: 'center' }}>
                <div
                  style={{
                    fontSize: 'var(--academy-detail, 1rem)',
                    fontWeight: 800,
                    color: '#CBD5E1',
                    textTransform: 'uppercase',
                    marginBottom: 8,
                  }}
                >
                  Community Board ({procMath.isFlop ? 'Flop' : 'Turn'})
                </div>
                <div style={{ display: 'flex', gap: 6, justifyContent: 'center', flexWrap: 'wrap' }}>
                  {procScenario.board.map((c) => (
                    <Card
                      key={`${procScenario.id}-b-${c.rank}${c.suit}`}
                      rank={c.rank}
                      suit={c.suit}
                      size="medium"
                      fourColorDeck={prefs.fourColorDeck}
                      cardBackUrl={arenaTheme?.cardBackUrl}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Live Math Prompt Box */}
            <div
              style={{
                background: 'var(--sp-surface-2, #0f172a)',
                border: '1px solid var(--sp-border, #1e293b)',
                borderRadius: 8,
                padding: 16,
              }}
            >
              <div style={{ fontSize: 'var(--academy-detail, 1rem)', fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase', marginBottom: 4 }}>
                Instant Pot Odds Decision · {countLabel(procScenario.cleanOuts, 'Clean Out')}
              </div>
              <div style={{ fontSize: 'var(--academy-copy, 1.125rem)', color: '#E2E8F0', marginBottom: 12 }}>{procScenario.situation} {DRAW_ASSUMPTIONS}</div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))',
                  gap: 8,
                  marginBottom: 14,
                }}
              >
                <div style={{ padding: 10, borderRadius: 8, background: 'rgba(6, 16, 31, 0.72)', border: '1px solid #283654' }}>
                  <div style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#94A3B8', textTransform: 'uppercase' }}>Pot Before Bet</div>
                  <div style={{ fontSize: 18, fontWeight: 800, color: '#F8FAFC' }}>{procScenario.pot} Chips</div>
                </div>
                <div style={{ padding: 10, borderRadius: 8, background: 'rgba(6, 16, 31, 0.72)', border: '1px solid #283654' }}>
                  <div style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#94A3B8', textTransform: 'uppercase' }}>Facing Bet</div>
                  <div style={{ fontSize: 18, fontWeight: 800, color: '#60A5FA' }}>{procScenario.bet} Chips</div>
                </div>
                <div style={{ padding: 10, borderRadius: 8, background: 'rgba(6, 16, 31, 0.72)', border: '1px solid #283654' }}>
                  <div style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#94A3B8', textTransform: 'uppercase' }}>Clean Outs</div>
                  <div style={{ fontSize: 18, fontWeight: 800, color: '#00D4FF' }}>
                    {countLabel(procScenario.cleanOuts, 'Out')}
                  </div>
                </div>
                <div style={{ padding: 10, borderRadius: 8, background: 'rgba(6, 16, 31, 0.72)', border: '1px solid #283654' }}>
                  <div style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#94A3B8', textTransform: 'uppercase' }}>Pot Odds Ratio</div>
                  <div style={{ fontSize: 18, fontWeight: 800, color: '#38BDF8' }}>
                    {procMath.ratio.toFixed(1)} : 1
                  </div>
                </div>
              </div>

              <div className="sp-po-two-col">
                <button
                  type="button"
                  className="sp-po-choice-btn"
                  disabled={procAction !== null}
                  onClick={() => handleProcActionPick('call')}
                  style={{
                    minHeight: 54,
                    borderRadius: 8,
                    borderColor:
                      procAction !== null && procMath.correctAction === 'call'
                        ? '#F4F8FF'
                        : procAction === 'call' && procMath.correctAction !== 'call'
                        ? '#F87171'
                        : 'rgba(244, 248, 255, 0.4)',
                    background:
                      procAction !== null && procMath.correctAction === 'call'
                        ? 'rgba(244, 248, 255, 0.2)'
                        : 'rgba(244, 248, 255, 0.08)',
                    color: '#F4F8FF',
                  }}
                >
                  <TrendingUp size={18} />
                  <span>+EV Call</span>
                </button>

                <button
                  type="button"
                  className="sp-po-choice-btn"
                  disabled={procAction !== null}
                  onClick={() => handleProcActionPick('fold')}
                  style={{
                    minHeight: 54,
                    borderRadius: 8,
                    borderColor:
                      procAction !== null && procMath.correctAction === 'fold'
                        ? '#F4F8FF'
                        : procAction === 'fold' && procMath.correctAction !== 'fold'
                        ? '#F87171'
                        : 'rgba(248, 113, 113, 0.4)',
                    background:
                      procAction !== null && procMath.correctAction === 'fold'
                        ? 'rgba(244, 248, 255, 0.2)'
                        : 'rgba(248, 113, 113, 0.08)',
                    color: '#F87171',
                  }}
                >
                  <TrendingDown size={18} />
                  <span>Fold (Call Loses Value)</span>
                </button>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    padding: '4px 10px',
                    borderRadius: 6,
                    background: '#06101F',
                    border: '1px solid rgba(148, 163, 184, 0.28)',
                    color: '#94A3B8',
                    fontSize: 'var(--academy-detail, 1rem)',
                    fontWeight: 700,
                  }}
                >
                  Keys: C / 1 +EV Call · F / 2 Fold (Call Loses Value) · Enter / Right Arrow Next
                </span>
              </div>

              {procAction !== null && (
                <div
                  style={{
                    marginTop: 14,
                    padding: 14,
                    borderRadius: 8,
                    background:
                      procAction === procMath.correctAction
                        ? 'rgba(244, 248, 255, 0.1)'
                        : 'rgba(248, 113, 113, 0.1)',
                    border: `1px solid ${
                      procAction === procMath.correctAction
                        ? 'rgba(244, 248, 255, 0.45)'
                        : 'rgba(248, 113, 113, 0.45)'
                    }`,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                    {procAction === procMath.correctAction ? (
                      <CheckCircle2 size={18} color="#F4F8FF" />
                    ) : (
                      <AlertTriangle size={18} color="#F87171" />
                    )}
                    <span style={{ fontWeight: 800, fontSize: 'var(--academy-copy, 1.125rem)', color: '#F8FAFC' }}>
                      {procAction === procMath.correctAction ? 'Exact Math Verified - ' : 'Check The Price - '}
                      {procMath.correctAction === 'call' ? '+EV Call' : 'Fold (Call Loses Value)'}
                    </span>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                      gap: 8,
                      marginBottom: 10,
                    }}
                  >
                    <div style={{ padding: 8, borderRadius: 6, background: 'rgba(6, 16, 31, 0.65)' }}>
                      <div style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#94A3B8' }}>Required Equity</div>
                      <div style={{ fontSize: 16, fontWeight: 800, color: '#38BDF8' }}>{pct(procMath.reqEq)}</div>
                    </div>
                    <div style={{ padding: 8, borderRadius: 6, background: 'rgba(6, 16, 31, 0.65)' }}>
                      <div style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#94A3B8' }}>
                        Exact Equity ({procMath.isFlop ? 'By River' : 'On River'})
                      </div>
                      <div style={{ fontSize: 16, fontWeight: 800, color: '#00D4FF' }}>{pct(procMath.exactEq)}</div>
                    </div>
                    <div style={{ padding: 8, borderRadius: 6, background: 'rgba(6, 16, 31, 0.65)' }}>
                      <div style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#94A3B8' }}>
                        {procMath.isFlop ? 'Rule Of 4 Shortcut' : 'Rule Of 2 Shortcut'}
                      </div>
                      <div style={{ fontSize: 16, fontWeight: 800, color: '#CBD5E1' }}>{pct(procMath.approxEq)}</div>
                    </div>
                  </div>

                  <p style={{ margin: '0 0 12px', fontSize: 'var(--academy-copy, 1.125rem)', lineHeight: 1.5, color: '#E2E8F0' }}>
                    {procScenario.outsNote} Calling {procScenario.bet} Into The {procScenario.pot + procScenario.bet} Chips Now In The Pot Requires{' '}
                    <strong style={{ color: '#38BDF8' }}>{pct(procMath.reqEq)}</strong> Equity. Your Chance Of Hitting Is{' '}
                    <strong style={{ color: '#00D4FF' }}>{pct(procMath.exactEq)}</strong> ({procMath.exactEq >= procMath.reqEq ? 'profitable +EV call' : 'fold because the call loses value'}).
                  </p>

                  <button type="button" className="sp-po-primary-btn" onClick={handleNextProcedural}>
                    <span>Deal Next Math Spot</span>
                    <ChevronRight size={16} />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 1: SPEED TRAINER */}
        {activeTab === 'trainer' && !finishedAll && (
          <div>
            {/* Progress & Step Pills */}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                marginBottom: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span
                  style={{
                    fontSize: 'var(--academy-detail, 1rem)',
                    fontWeight: 800,
                    padding: '4px 9px',
                    borderRadius: 6,
                    background: math.isFlop ? 'rgba(0, 212, 255, 0.14)' : 'rgba(56, 189, 248, 0.14)',
                    color: math.isFlop ? '#00D4FF' : '#38BDF8',
                    textTransform: 'uppercase',
                  }}
                >
                  {math.isFlop ? 'Flop · 2 Cards to Come (×4)' : 'Turn · 1 Card to Come (×2)'}
                </span>
                <span style={{ fontSize: 'var(--academy-copy, 1.125rem)', fontWeight: 700, color: '#e2e8f0' }}>
                  Hand {index + 1}/{SCENARIOS.length}: {scenario.title}
                </span>
              </div>

              <div style={{ display: 'flex', gap: 6 }}>
                {[1, 2, 3].map((s) => (
                  <span
                    key={s}
                    style={{
                      fontSize: 'var(--academy-detail, 1rem)',
                      fontWeight: 800,
                      padding: '3px 8px',
                      borderRadius: 6,
                      background:
                        step === s
                          ? '#00D4FF'
                          : step > s
                          ? 'rgba(244, 248, 255, 0.18)'
                          : 'var(--sp-surface-2, #0f172a)',
                      color: step === s ? '#04131c' : step > s ? '#F4F8FF' : '#64748b',
                    }}
                  >
                    Step {s}
                  </span>
                ))}
              </div>
            </div>

            {/* Cards Stage */}
            <div
              className="sp-po-cards-stage"
              style={{
                borderRadius: 8,
                background:
                  arenaTheme?.feltLayers ||
                  'radial-gradient(circle at top, #132A2E, #0A111D)',
              }}
            >
              <div style={{ textAlign: 'center' }}>
                <div
                  style={{
                    fontSize: 'var(--academy-detail, 1rem)',
                    fontWeight: 800,
                    color: '#00D4FF',
                    textTransform: 'uppercase',
                    marginBottom: 8,
                  }}
                >
                  Your Hand
                </div>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
                  {scenario.hero.map((c) => (
                    <Card
                      key={`${scenario.id}-h-${c.rank}${c.suit}`}
                      rank={c.rank}
                      suit={c.suit}
                      size="medium"
                      fourColorDeck={prefs.fourColorDeck}
                      cardBackUrl={arenaTheme?.cardBackUrl}
                    />
                  ))}
                </div>
              </div>

              <div style={{ textAlign: 'center' }}>
                <div
                  style={{
                    fontSize: 'var(--academy-detail, 1rem)',
                    fontWeight: 800,
                    color: '#cbd5e1',
                    textTransform: 'uppercase',
                    marginBottom: 8,
                  }}
                >
                  Community Board ({math.isFlop ? 'Flop' : 'Turn'})
                </div>
                <div style={{ display: 'flex', gap: 6, justifyContent: 'center', flexWrap: 'wrap' }}>
                  {scenario.board.map((c) => (
                    <Card
                      key={`${scenario.id}-b-${c.rank}${c.suit}`}
                      rank={c.rank}
                      suit={c.suit}
                      size="medium"
                      fourColorDeck={prefs.fourColorDeck}
                      cardBackUrl={arenaTheme?.cardBackUrl}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* STEP 1: COUNT CLEAN OUTS */}
            {step === 1 && (
              <div
                style={{
                  background: 'var(--sp-surface-2, #0f172a)',
                  border: '1px solid var(--sp-border, #1e293b)',
                  borderRadius: 8,
                  padding: 16,
                }}
              >
                <div style={{ fontSize: 'var(--academy-detail, 1rem)', fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase', marginBottom: 4 }}>
                  Step 1 Of 3 · Count Your Clean Outs
                </div>
                <div style={{ fontSize: 'var(--academy-copy, 1.125rem)', fontWeight: 700, color: '#f8fafc', marginBottom: 12 }}>
                  How Many CLEAN Outs Improve Your Hand To The Likely Winner?
                </div>

                <div className="sp-po-outs-grid">
                  {scenario.outsOptions.map((opt, idx) => {
                    const isPicked = outsPicked === opt;
                    const isCorrect = opt === scenario.cleanOuts;
                    let borderColor = 'var(--sp-border, #1e293b)';
                    let bg = 'var(--sp-surface-1, #080d16)';

                    if (outsPicked !== null) {
                      if (isCorrect) {
                        borderColor = '#F4F8FF';
                        bg = 'rgba(244, 248, 255, 0.16)';
                      } else if (isPicked && !isCorrect) {
                        borderColor = '#F87171';
                        bg = 'rgba(248, 113, 113, 0.16)';
                      }
                    }

                    return (
                      <button
                        key={opt}
                        type="button"
                        className="sp-po-choice-btn"
                        disabled={outsPicked !== null}
                        onClick={() => handleOutsPick(opt)}
                        style={{ borderColor, background: bg }}
                      >
                        <span style={{ color: '#94A3B8', fontSize: 'var(--academy-detail, 1rem)', fontWeight: 800 }}>[{idx + 1}]</span>
                        <span>{opt} Outs</span>
                        {outsPicked !== null && isCorrect && <CheckCircle2 size={16} color="#F4F8FF" />}
                        {outsPicked !== null && isPicked && !isCorrect && <XCircle size={16} color="#F87171" />}
                      </button>
                    );
                  })}
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      padding: '4px 10px',
                      borderRadius: 6,
                      background: '#06101F',
                      border: '1px solid rgba(148, 163, 184, 0.28)',
                      color: '#94A3B8',
                      fontSize: 'var(--academy-detail, 1rem)',
                      fontWeight: 700,
                    }}
                  >
                    Keys: 1-4 Pick Outs · Enter / Right Arrow Next
                  </span>
                </div>

                {outsPicked !== null && (
                  <div
                    style={{
                      marginTop: 14,
                      padding: 12,
                      borderRadius: 8,
                      background:
                        outsPicked === scenario.cleanOuts
                          ? 'rgba(244, 248, 255, 0.1)'
                          : 'rgba(59, 130, 246, 0.1)',
                      border: `1px solid ${
                        outsPicked === scenario.cleanOuts
                          ? 'rgba(244, 248, 255, 0.4)'
                          : 'rgba(59, 130, 246, 0.45)'
                      }`,
                    }}
                  >
                    <div style={{ fontSize: 'var(--academy-copy, 1.125rem)', fontWeight: 700, color: '#f8fafc', marginBottom: 4 }}>
                      {outsPicked === scenario.cleanOuts
                        ? `Correct - ${scenario.cleanOuts} clean outs!`
                        : `Actually ${scenario.cleanOuts} clean outs.`}
                    </div>
                    <div style={{ fontSize: 'var(--academy-copy, 1.125rem)', lineHeight: 1.5, color: '#cbd5e1', marginBottom: 12 }}>
                      {scenario.outsExplanation}
                    </div>
                    <button type="button" className="sp-po-primary-btn" onClick={() => setStep(2)}>
                      <span>Compare Rule-Of-4-And-2 Vs Exact Equity</span>
                      <ChevronRight size={16} />
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* STEP 2: RULE OF 4 & 2 VS EXACT MATH */}
            {step === 2 && (
              <div
                style={{
                  background: 'var(--sp-surface-2, #0f172a)',
                  border: '1px solid var(--sp-border, #1e293b)',
                  borderRadius: 8,
                  padding: 16,
                }}
              >
                <div style={{ fontSize: 'var(--academy-detail, 1rem)', fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase', marginBottom: 4 }}>
                  Step 2 Of 3 · Mental Shortcut Vs Exact Probability
                </div>
                <div style={{ fontSize: 'var(--academy-copy, 1.125rem)', color: '#cbd5e1', marginBottom: 14 }}>
                  Computed Live For <strong style={{ color: '#f8fafc' }}>{scenario.cleanOuts} Clean Outs</strong> On the{' '}
                  <strong style={{ color: '#f8fafc' }}>{math.isFlop ? 'Flop' : 'Turn'}</strong>:
                </div>

                <div className="sp-po-two-col" style={{ marginBottom: 14 }}>
                  <div
                    style={{
                      padding: 14,
                      borderRadius: 8,
                      background: 'rgba(56, 189, 248, 0.08)',
                      border: '1px solid rgba(56, 189, 248, 0.35)',
                    }}
                  >
                    <div style={{ fontSize: 'var(--academy-detail, 1rem)', fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase' }}>
                      {math.isFlop ? 'Rule of 4 (Table Shortcut)' : 'Rule of 2 (Table Shortcut)'}
                    </div>
                    <div style={{ fontSize: 28, fontWeight: 900, color: '#38BDF8', margin: '4px 0' }}>
                      {pct(math.approxEq)}
                    </div>
                    <div style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#cbd5e1' }}>
                      {scenario.cleanOuts} Outs × {math.isFlop ? '4' : '2'} = {scenario.cleanOuts * (math.isFlop ? 4 : 2)}%
                    </div>
                  </div>

                  <div
                    style={{
                      padding: 14,
                      borderRadius: 8,
                      background: 'rgba(0, 212, 255, 0.08)',
                      border: '1px solid rgba(0, 212, 255, 0.4)',
                    }}
                  >
                    <div style={{ fontSize: 'var(--academy-detail, 1rem)', fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase' }}>
                      Exact Probability ({math.isFlop ? 'By River' : 'On River'})
                    </div>
                    <div style={{ fontSize: 28, fontWeight: 900, color: '#00D4FF', margin: '4px 0' }}>
                      {pct(math.exactEq)}
                    </div>
                    <div style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#cbd5e1' }}>
                      {math.isFlop
                        ? `Next card (turn) alone: ${pct(math.nextCardEq)} (${scenario.cleanOuts}/47)`
                        : `Single river card: ${scenario.cleanOuts}/46 unseen cards`}
                    </div>
                  </div>
                </div>

                <button type="button" className="sp-po-primary-btn" onClick={() => setStep(3)}>
                  <span>{`Step 3: Face Villain's Bet (${scenario.bet} Into ${scenario.pot} Chips)`}</span>
                  <ChevronRight size={16} />
                </button>
              </div>
            )}

            {/* STEP 3: POT ODDS DECISION */}
            {step === 3 && (
              <div
                style={{
                  background: 'var(--sp-surface-2, #0f172a)',
                  border: '1px solid var(--sp-border, #1e293b)',
                  borderRadius: 8,
                  padding: 16,
                }}
              >
                <div style={{ fontSize: 'var(--academy-detail, 1rem)', fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase', marginBottom: 4 }}>
                  Step 3 Of 3 · Pot Odds Decision (+EV Vs -EV)
                </div>
                <div style={{ fontSize: 'var(--academy-copy, 1.125rem)', color: '#e2e8f0', marginBottom: 12 }}>{scenario.situation} {DRAW_ASSUMPTIONS}</div>

                {/* Pot / Bet / Equity Summary Strip */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))',
                    gap: 8,
                    marginBottom: 14,
                  }}
                >
                  <div style={{ padding: 10, borderRadius: 8, background: 'rgba(10,10,10,0.55)', border: '1px solid #1e293b' }}>
                    <div style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#94a3b8', textTransform: 'uppercase' }}>Pot Before Bet</div>
                    <div style={{ fontSize: 18, fontWeight: 800, color: '#f8fafc' }}>{scenario.pot} Chips</div>
                  </div>
                  <div style={{ padding: 10, borderRadius: 8, background: 'rgba(10,10,10,0.55)', border: '1px solid #1e293b' }}>
                    <div style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#94a3b8', textTransform: 'uppercase' }}>Cost To Call</div>
                    <div style={{ fontSize: 18, fontWeight: 800, color: '#60A5FA' }}>{scenario.bet} Chips</div>
                  </div>
                  <div style={{ padding: 10, borderRadius: 8, background: 'rgba(10,10,10,0.55)', border: '1px solid #1e293b' }}>
                    <div style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#94a3b8', textTransform: 'uppercase' }}>Break-Even Needed</div>
                    <div style={{ fontSize: 18, fontWeight: 800, color: '#38BDF8' }}>{pct(math.reqEq)}</div>
                  </div>
                  <div style={{ padding: 10, borderRadius: 8, background: 'rgba(10,10,10,0.55)', border: '1px solid #1e293b' }}>
                    <div style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#94a3b8', textTransform: 'uppercase' }}>Your Draw Equity</div>
                    <div style={{ fontSize: 18, fontWeight: 800, color: '#00D4FF' }}>{pct(math.exactEq)}</div>
                  </div>
                </div>

                <div className="sp-po-two-col">
                  <button
                    type="button"
                    className="sp-po-choice-btn"
                    disabled={actionPicked !== null}
                    onClick={() => handleActionPick('call')}
                    style={{
                      minHeight: 54,
                      borderColor:
                        actionPicked !== null && math.correctAction === 'call'
                          ? '#F4F8FF'
                          : actionPicked === 'call' && math.correctAction !== 'call'
                          ? '#F87171'
                          : 'rgba(244, 248, 255, 0.4)',
                      background:
                        actionPicked !== null && math.correctAction === 'call'
                          ? 'rgba(244, 248, 255, 0.2)'
                          : 'rgba(244, 248, 255, 0.08)',
                      color: '#F4F8FF',
                    }}
                  >
                    <TrendingUp size={18} />
                    <span>Profitable Call (+EV)</span>
                  </button>

                  <button
                    type="button"
                    className="sp-po-choice-btn"
                    disabled={actionPicked !== null}
                    onClick={() => handleActionPick('fold')}
                    style={{
                      minHeight: 54,
                      borderColor:
                        actionPicked !== null && math.correctAction === 'fold'
                          ? '#F4F8FF'
                          : actionPicked === 'fold' && math.correctAction !== 'fold'
                          ? '#F87171'
                          : 'rgba(248, 113, 113, 0.4)',
                      background:
                        actionPicked !== null && math.correctAction === 'fold'
                          ? 'rgba(244, 248, 255, 0.2)'
                          : 'rgba(248, 113, 113, 0.08)',
                      color: '#F87171',
                    }}
                  >
                    <TrendingDown size={18} />
                    <span>Fold (Call Loses Value)</span>
                  </button>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      padding: '4px 10px',
                      borderRadius: 6,
                      background: '#06101F',
                      border: '1px solid rgba(148, 163, 184, 0.28)',
                      color: '#94A3B8',
                      fontSize: 'var(--academy-detail, 1rem)',
                      fontWeight: 700,
                    }}
                  >
                    Keys: C / 1 Call (+EV) · F / 2 Fold (Call Loses Value) · Enter / Right Arrow Next
                  </span>
                </div>

                {actionPicked !== null && (
                  <div
                    style={{
                      marginTop: 14,
                      padding: 14,
                      borderRadius: 8,
                      background:
                        actionPicked === math.correctAction
                          ? 'rgba(244, 248, 255, 0.1)'
                          : 'rgba(248, 113, 113, 0.1)',
                      border: `1px solid ${
                        actionPicked === math.correctAction
                          ? 'rgba(244, 248, 255, 0.45)'
                          : 'rgba(248, 113, 113, 0.45)'
                      }`,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                      {actionPicked === math.correctAction ? (
                        <CheckCircle2 size={18} color="#F4F8FF" />
                      ) : (
                        <AlertTriangle size={18} color="#F87171" />
                      )}
                      <span style={{ fontWeight: 800, fontSize: 'var(--academy-copy, 1.125rem)', color: '#f8fafc' }}>
                        {actionPicked === math.correctAction ? 'Exact Math Approved · ' : 'Check the Price · '}
                        {math.correctAction === 'call' ? 'Profitable Call (+EV)' : 'Fold (Call Loses Value)'}
                      </span>
                    </div>

                    <div style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#cbd5e1', marginBottom: 6 }}>
                      Price Of Call: {scenario.bet} / ({scenario.pot + scenario.bet} + {scenario.bet}) Chips ={' '}
                      <strong style={{ color: '#38BDF8' }}>{pct(math.callPrice)}</strong> ({math.ratio.toFixed(1)} : 1 Pot Odds) vs{' '}
                      <strong style={{ color: '#00D4FF' }}>{pct(math.exactEq)}</strong> Draw Equity.
                    </div>
                    <p style={{ margin: '0 0 12px', fontSize: 'var(--academy-copy, 1.125rem)', lineHeight: 1.5, color: '#e2e8f0' }}>
                      {scenario.decisionTip}
                    </p>

                    <button type="button" className="sp-po-primary-btn" onClick={handleNextScenario}>
                      <span>{index + 1 < SCENARIOS.length ? 'Next Scenario' : 'View Session Summary'}</span>
                      <ChevronRight size={16} />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TRAINER COMPLETE SUMMARY */}
        {activeTab === 'trainer' && finishedAll && (
          <div
            style={{
              padding: 24,
              borderRadius: 8,
              background: 'var(--sp-surface-2, #0f172a)',
              border: '1px solid rgba(244, 248, 255, 0.45)',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <Sparkles size={34} color="#F4F8FF" />
            <div style={{ fontSize: 26, fontWeight: 900, color: '#F4F8FF' }}>
              {correctDecisions} / {SCENARIOS.length} Correct Calls &amp; Folds
            </div>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#f8fafc' }}>
              All {countLabel(SCENARIOS.length, 'Pot Odds Scenario')} Completed
            </div>
            <p style={{ margin: 0, maxWidth: 500, fontSize: 'var(--academy-copy, 1.125rem)', lineHeight: 1.55, color: '#cbd5e1' }}>
              Here The Call Buys Every Remaining Card And Each Listed Out Wins. In A Live Hand, Allow For Later Bets, Ties And Draws That Can Still Lose.
              Experiment With Any Bet Size In The Sandbox Tab Or Replay The {countLabel(SCENARIOS.length, 'Hand')}.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center', marginTop: 6 }}>
              <button type="button" className="sp-po-primary-btn" onClick={handleRestartTrainer}>
                <RotateCcw size={16} />
                <span>Replay All {countLabel(SCENARIOS.length, 'Hand')}</span>
              </button>
              <button
                type="button"
                className="sp-po-choice-btn"
                onClick={() => setActiveTab('sandbox')}
              >
                <SlidersHorizontal size={16} />
                <span>Open Pot Odds Sandbox</span>
              </button>
            </div>
          </div>
        )}

        {/* TAB 2: POT ODDS SANDBOX SLIDER */}
        {activeTab === 'sandbox' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* Street Switch */}
            <div className="sp-po-two-col">
              <button
                type="button"
                className="sp-po-choice-btn"
                onClick={() => setSbStreet('flop')}
                style={{
                  borderColor: sbStreet === 'flop' ? '#00D4FF' : 'var(--sp-border, #1e293b)',
                  background: sbStreet === 'flop' ? 'rgba(0, 212, 255, 0.14)' : 'var(--sp-surface-2, #0f172a)',
                  color: sbStreet === 'flop' ? '#00D4FF' : '#94a3b8',
                  fontSize: 'var(--academy-copy, 1.125rem)',
                }}
              >
                Flop (2 Cards To Come · Rule Of 4)
              </button>
              <button
                type="button"
                className="sp-po-choice-btn"
                onClick={() => setSbStreet('turn')}
                style={{
                  borderColor: sbStreet === 'turn' ? '#38BDF8' : 'var(--sp-border, #1e293b)',
                  background: sbStreet === 'turn' ? 'rgba(56, 189, 248, 0.14)' : 'var(--sp-surface-2, #0f172a)',
                  color: sbStreet === 'turn' ? '#38BDF8' : '#94a3b8',
                  fontSize: 'var(--academy-copy, 1.125rem)',
                }}
              >
                Turn (1 Card To Come · Rule Of 2)
              </button>
            </div>

            <p>{DRAW_ASSUMPTIONS}</p>
            {/* Sliders */}
            <div
              style={{
                background: 'var(--sp-surface-2, #0f172a)',
                border: '1px solid var(--sp-border, #1e293b)',
                borderRadius: 8,
                padding: 16,
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, fontSize: 'var(--academy-copy, 1.125rem)' }}>
                  <label htmlFor="sp-po-pot" style={{ fontWeight: 700, color: '#cbd5e1' }}>
                    {"Pot Size (Before Villain's Bet)"}
                  </label>
                  <strong style={{ color: '#f8fafc' }}>{sbPot} Chips</strong>
                </div>
                <input
                  id="sp-po-pot"
                  type="range"
                  min={20}
                  max={500}
                  step={10}
                  value={sbPot}
                  onChange={(e) => setSbPot(Number(e.target.value))}
                  className="sp-po-range"
                />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, fontSize: 'var(--academy-copy, 1.125rem)' }}>
                  <label htmlFor="sp-po-bet" style={{ fontWeight: 700, color: '#cbd5e1' }}>
                    Villain Bet Size ({Math.round((sbBet / sbPot) * 100)}% Pot)
                  </label>
                  <strong style={{ color: '#60A5FA' }}>{sbBet} Chips</strong>
                </div>
                <input
                  id="sp-po-bet"
                  type="range"
                  min={10}
                  max={500}
                  step={5}
                  value={sbBet}
                  onChange={(e) => setSbBet(Number(e.target.value))}
                  className="sp-po-range"
                />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, fontSize: 'var(--academy-copy, 1.125rem)' }}>
                  <label htmlFor="sp-po-outs" style={{ fontWeight: 700, color: '#cbd5e1' }}>
                    Your Clean Outs
                  </label>
                  <strong style={{ color: '#00D4FF' }}>{countLabel(sbOuts, 'Out')}</strong>
                </div>
                <input
                  id="sp-po-outs"
                  type="range"
                  min={1}
                  max={18}
                  step={1}
                  value={sbOuts}
                  onChange={(e) => setSbOuts(Number(e.target.value))}
                  className="sp-po-range"
                />
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                  {[
                    { label: 'Gutshot (4)', v: 4 },
                    { label: 'Overcards (6)', v: 6 },
                    { label: 'OESD (8)', v: 8 },
                    { label: 'Flush (9)', v: 9 },
                    { label: 'Combo (15)', v: 15 },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setSbOuts(preset.v)}
                      style={{
                        minHeight: 44,
                        padding: '4px 10px',
                        borderRadius: 8,
                        border: `1px solid ${sbOuts === preset.v ? '#00D4FF' : '#1e293b'}`,
                        background: sbOuts === preset.v ? 'rgba(0, 212, 255, 0.16)' : '#080d16',
                        color: sbOuts === preset.v ? '#00D4FF' : '#94a3b8',
                        fontSize: 'var(--academy-detail, 1rem)',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Live Verdict Banner */}
            <div
              style={{
                padding: 16,
                borderRadius: 8,
                background: sandboxMath.isProfitable
                  ? 'rgba(244, 248, 255, 0.12)'
                  : 'rgba(248, 113, 113, 0.12)',
                border: `1px solid ${
                  sandboxMath.isProfitable ? 'rgba(244, 248, 255, 0.55)' : 'rgba(248, 113, 113, 0.55)'
                }`,
              }}
            >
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
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Scale size={20} color={sandboxMath.isProfitable ? '#F4F8FF' : '#F87171'} />
                  <span
                    style={{
                      fontSize: 17,
                      fontWeight: 900,
                      color: sandboxMath.isProfitable ? '#F4F8FF' : '#F87171',
                    }}
                  >
                    {Math.abs(sandboxMath.edgePct) < 1e-10 ? 'BREAK-EVEN CALL' : sandboxMath.isProfitable ? 'PROFITABLE CALL (+EV)' : 'FOLD (CALL LOSES VALUE)'}
                  </span>
                </div>
                <span
                  style={{
                    fontSize: 'var(--academy-detail, 1rem)',
                    fontWeight: 800,
                    padding: '4px 10px',
                    borderRadius: 6,
                    background: 'rgba(10, 10, 10, 0.6)',
                    color: sandboxMath.isProfitable ? '#F4F8FF' : '#F87171',
                  }}
                >
                  Equity Margin: {sandboxMath.edgePct >= 0 ? '+' : ''}
                  {sandboxMath.edgePct.toFixed(1)} Percentage Points
                </span>
              </div>

              {/* Dual Bar Comparison */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--academy-detail, 1rem)', marginBottom: 3 }}>
                    <span style={{ color: '#cbd5e1', fontWeight: 700 }}>Break-Even Equity Required</span>
                    <strong style={{ color: '#38BDF8' }}>{pct(sandboxMath.reqEq)}</strong>
                  </div>
                  <div style={{ height: 8, borderRadius: 6, background: 'rgba(10,10,10,0.65)', overflow: 'hidden' }}>
                    <div
                      style={{
                        height: '100%',
                        width: `${Math.min(100, sandboxMath.reqEq * 100)}%`,
                        background: '#38BDF8',
                        transition: 'width 0.15s ease',
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--academy-detail, 1rem)', marginBottom: 3 }}>
                    <span style={{ color: '#cbd5e1', fontWeight: 700 }}>Your Exact Draw Equity</span>
                    <strong style={{ color: sandboxMath.isProfitable ? '#F4F8FF' : '#F87171' }}>
                      {pct(sandboxMath.exactEq)}
                    </strong>
                  </div>
                  <div style={{ height: 8, borderRadius: 6, background: 'rgba(10,10,10,0.65)', overflow: 'hidden' }}>
                    <div
                      style={{
                        height: '100%',
                        width: `${Math.min(100, sandboxMath.exactEq * 100)}%`,
                        background: sandboxMath.isProfitable ? '#F4F8FF' : '#F87171',
                        transition: 'width 0.15s ease',
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Live Formula Grid */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                  gap: 8,
                  fontSize: 'var(--academy-detail, 1rem)',
                }}
              >
                <div style={{ padding: 10, borderRadius: 8, background: 'rgba(10,10,10,0.5)' }}>
                  <div style={{ color: '#94a3b8' }}>Pot Odds Ratio</div>
                  <div style={{ fontWeight: 800, fontSize: 'var(--academy-copy, 1.125rem)', color: '#f8fafc' }}>
                    {sandboxMath.ratio.toFixed(2)} : 1
                  </div>
                </div>
                <div style={{ padding: 10, borderRadius: 8, background: 'rgba(10,10,10,0.5)' }}>
                  <div style={{ color: '#94a3b8' }}>Price Of Call</div>
                  <div style={{ fontWeight: 800, fontSize: 'var(--academy-copy, 1.125rem)', color: '#38BDF8' }}>
                    {pct(sandboxMath.callPrice)}
                  </div>
                </div>
                <div style={{ padding: 10, borderRadius: 8, background: 'rgba(10,10,10,0.5)' }}>
                  <div style={{ color: '#94a3b8' }}>{sandboxMath.isFlop ? 'Rule of 4' : 'Rule of 2'}</div>
                  <div style={{ fontWeight: 800, fontSize: 'var(--academy-copy, 1.125rem)', color: '#00D4FF' }}>
                    {pct(sandboxMath.approxEq)}
                  </div>
                </div>
                <div style={{ padding: 10, borderRadius: 8, background: 'rgba(10,10,10,0.5)' }}>
                  <div style={{ color: '#94a3b8' }}>Next Card Only</div>
                  <div style={{ fontWeight: 800, fontSize: 'var(--academy-copy, 1.125rem)', color: '#cbd5e1' }}>
                    {pct(sandboxMath.nextCardEq)}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
