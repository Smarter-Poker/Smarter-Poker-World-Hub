/**
 * FELT LAB HAND DATASET & TIER 6 ENDLESS PROCEDURAL GENERATOR
 * ===========================================================================
 * Holds the 4 named AI opponent personas, 6 progressive Felt Lab tiers
 * (including Tier 6 Endless Arena), the 10 curated multi-street teaching
 * hands (h1-h10), and the deterministic 52-card procedural Tier 6 hand
 * generator verified via showdownEvaluator.js.
 * ===========================================================================
 */

import {
  RANKS,
  SUITS,
  evaluateBestHand,
  resolveShowdown,
} from '../../../../lib/academy/showdownEvaluator.js';

export const AI_PERSONAS = {
  pete: {
    id: 'pete',
    name: 'Passive Pete',
    initials: 'PP',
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
    initials: 'TT',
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
    initials: 'MM',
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
    initials: 'SS',
    style: 'TAG',
    archetypeTag: 'Tight-Aggressive Reg',
    vpipPfr: '22% / 18%',
    accent: '#00D4FF',
    note: 'Balanced regular who respects odds and position.',
    topLeak: 'Plays tight, disciplined ranges and respects balanced pressure while punishing loose, -EV draw chases.',
    counterPlay: 'Respect his early-position opens, call draws strictly when equity beats pot odds, and value bet thick when you beat Top Pair.',
  },
};

export const AI_PLAYERS = AI_PERSONAS;

export const AI_PLAYER_ORDER = ['pete', 'tina', 'mike', 'sam'];

export const FELT_LAB_TIERS = [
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
  {
    tier: 6,
    name: 'Tier 6',
    title: 'Endless Arena (Procedural 6-Max)',
    summary: 'Infinite procedural 6-Max hands with deterministic showdown grading and Club Arena controls.',
    isEndless: true,
  },
];

// ============================================================================
// 10 CURATED MULTI-STREET TEACHING HANDS (BB = $2, Starting Stacks = $200 / 100BB)
// ============================================================================

export const CURATED_HANDS = [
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
        feedbackGood: 'Excellent value C-bet! Top pair top kicker dominates Pete wide calling range.',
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
    title: 'Respecting a Nit Turn Raise (Baluga Fold)',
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
        feedbackGood: 'Good discipline finally letting go against a Nit heavy value line.',
        feedbackBad: 'Calling off a Nit river barrel with one pair burns money - she indeed flopped a Set of Sevens.',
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
        feedbackGood: 'Strong play with AJo in position against a Maniac super-wide opening range.',
        feedbackBad: 'AJo crushes Maniac Mike loose opening range - never fold this on the Button.',
      },
      flop: {
        facingBet: 10,
        villainActionText: 'Flop J-7-2 rainbow. Maniac Mike immediately fires $10.',
        raiseSize: 28,
        goodActions: ['call', 'raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Smart call! Keeping Maniac Mike bluffs in the pot with Top Pair Top Kicker prints money.',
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
        feedbackBad: 'Sam small turn bet gives you better than 5-to-1 odds - your Nut Flush Draw easily beats the price.',
      },
      river: {
        facingBet: 0,
        villainActionText: 'River Th completes your Nut Flush! Solid Sam checks to you.',
        betSize: 26,
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Boom! You hit the Nut Flush and extracted thick river value from Sam Top Pair King-Queen.',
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
        feedbackBad: 'Never hero-call Queen-high against a TAG triple barrel.',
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
        feedbackGood: 'Great value bet! Overpair Aces crushes Pete calling range.',
        feedbackBad: 'Bet your Overpair Aces for value on a clean 9-6-2 board.',
      },
      turn: {
        facingBet: 0,
        villainActionText: 'Turn 4h. Passive Pete checks again.',
        betSize: 26,
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: '100% +EV decision! You are about a 95% favorite against Pete Pocket Jacks heading to the river.',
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
        feedbackBad: 'Always open-raise KTs on the Button, especially attacking a Nit Big Blind.',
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
        feedbackGood: 'King-high wins at showdown against Tina 8-5.',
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
        feedbackBad: 'Do not slowplay Top Two Pair on a King-Queen flop - start extracting value from AK, KJ, and QJ.',
      },
      turn: {
        facingBet: 0,
        villainActionText: 'Turn 3s. Solid Sam called your flop bet.',
        betSize: 22,
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Strong turn value barrel! Sam Top Pair Top Kicker (AK) cannot fold.',
        feedbackBad: 'Keep firing for value on a safe turn brick with Top Two Pair.',
      },
      river: {
        facingBet: 0,
        villainActionText: 'River 8c - no straights or flushes got there.',
        betSize: 48,
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Textbook three-street value! You stack Sam AK with Kings & Queens Two Pair.',
        feedbackBad: 'Always bet Top Two Pair on a clean river to get paid by Top Pair!',
      },
    },
  },
];

// ============================================================================
// TIER 6 ENDLESS PROCEDURAL 6-MAX HAND GENERATOR
// ============================================================================

const RANK_VAL_MAP = Object.fromEntries(RANKS.map((r, i) => [r, i + 2]));

const POSITION_MATCHUPS = [
  { heroPos: 'BTN', villainPos: 'BB', heroActsFirstPre: true, heroInPositionPost: true },
  { heroPos: 'CO', villainPos: 'BB', heroActsFirstPre: true, heroInPositionPost: true },
  { heroPos: 'HJ', villainPos: 'BB', heroActsFirstPre: true, heroInPositionPost: true },
  { heroPos: 'BTN', villainPos: 'CO', heroActsFirstPre: false, heroInPositionPost: true },
  { heroPos: 'CO', villainPos: 'HJ', heroActsFirstPre: false, heroInPositionPost: true },
  { heroPos: 'BB', villainPos: 'BTN', heroActsFirstPre: false, heroInPositionPost: false },
];

function makeMulberry32(seed) {
  let a = seed >>> 0;
  return function nextRand() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildShuffledDeck(rng) {
  const deck = [];
  for (let r = 0; r < RANKS.length; r += 1) {
    for (let s = 0; s < SUITS.length; s += 1) {
      deck.push({ rank: RANKS[r], suit: SUITS[s] });
    }
  }
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = deck[i];
    deck[i] = deck[j];
    deck[j] = tmp;
  }
  return deck;
}

function cardCode(card) {
  return `${card.rank}${card.suit}`;
}

function formatCards(cards) {
  return cards.map(cardCode).join('-');
}

function classifyPreflopStrength(hero) {
  const v1 = RANK_VAL_MAP[hero[0].rank];
  const v2 = RANK_VAL_MAP[hero[1].rank];
  const hi = Math.max(v1, v2);
  const lo = Math.min(v1, v2);
  const pair = v1 === v2;
  const suited = hero[0].suit === hero[1].suit;
  const gap = hi - lo;

  if ((pair && hi >= 9) || (hi === 14 && lo >= 12) || (hi === 13 && lo === 12 && suited)) {
    return { tier: 'premium', label: 'Premium Starting Hand' };
  }
  if (
    pair ||
    (hi === 14 && (suited || lo >= 10)) ||
    (hi >= 12 && lo >= 10) ||
    (suited && gap <= 2 && lo >= 6) ||
    (suited && hi === 13 && lo >= 8)
  ) {
    return { tier: 'playable', label: 'Playable 6-Max Hand' };
  }
  return { tier: 'marginal', label: 'Speculative Hand' };
}

function countQuickDrawOuts(hero, board) {
  if (board.length < 3 || board.length >= 5) return 0;
  const all = [...hero, ...board];
  const suitCounts = {};
  for (const c of all) {
    suitCounts[c.suit] = (suitCounts[c.suit] || 0) + 1;
  }
  let outs = 0;
  for (const [s, cnt] of Object.entries(suitCounts)) {
    if (cnt === 4 && hero.some((c) => c.suit === s)) {
      outs += 9;
      break;
    }
  }
  const uniq = Array.from(new Set(all.map((c) => RANK_VAL_MAP[c.rank]))).sort((a, b) => a - b);
  let maxRun = 1;
  let run = 1;
  for (let i = 1; i < uniq.length; i += 1) {
    if (uniq[i] - uniq[i - 1] === 1) {
      run += 1;
      if (run > maxRun) maxRun = run;
    } else {
      run = 1;
    }
  }
  if (maxRun >= 4) outs += 8;
  return Math.min(15, outs);
}

function isTopPairOrOverpair(hero, board, evalObj) {
  if (!evalObj || evalObj.category !== 1) return false;
  const boardVals = board.map((c) => RANK_VAL_MAP[c.rank]).sort((a, b) => b - a);
  const heroVals = hero.map((c) => RANK_VAL_MAP[c.rank]);
  const pairRank = evalObj.tiebreakers[0];
  const pocketOverpair = heroVals[0] === heroVals[1] && pairRank > boardVals[0];
  const topPair = pairRank === boardVals[0] && heroVals.includes(pairRank);
  return pocketOverpair || topPair;
}

function roundEven(n, min = 4) {
  return Math.max(min, Math.round(n / 2) * 2);
}

export function generateProceduralTier6Hand(handNumber = 1, seedOffset = 0, overrides = null) {
  const safeNum = Math.max(1, Math.floor(Number(handNumber) || 1));
  const safeOffset = Math.floor(Number(seedOffset) || 0);
  const seed = ((safeNum * 2654435761) ^ ((safeOffset + 17) * 2246822519)) >>> 0;
  const rng = makeMulberry32(seed);

  const deck = buildShuffledDeck(rng);
  const hero = [deck[0], deck[1]];
  const villain = [deck[2], deck[3]];
  const board = [deck[4], deck[5], deck[6], deck[7], deck[8]];

  const heroCodes = hero.map(cardCode);
  const villainCodes = villain.map(cardCode);
  const boardCodes = board.map(cardCode);

  const rolledPersonaId = AI_PLAYER_ORDER[Math.floor(rng() * AI_PLAYER_ORDER.length)];
  const personaId =
    overrides?.personaIdOverride && AI_PERSONAS[overrides.personaIdOverride]
      ? overrides.personaIdOverride
      : rolledPersonaId;
  const persona = AI_PERSONAS[personaId];
  const rolledMatchup = POSITION_MATCHUPS[Math.floor(rng() * POSITION_MATCHUPS.length)];
  const matchup = overrides?.matchupOverride || rolledMatchup;
  const isOrbit = Boolean(overrides?.orbitIndex);
  const heroBlind = matchup.heroPos === 'SB' ? 1 : matchup.heroPos === 'BB' ? 2 : 0;
  const blindsPosted = {
    sb: 1,
    bb: 2,
    heroBlind,
    label: 'SB $1 / BB $2',
  };

  const preStrength = classifyPreflopStrength(hero);
  const flopEvalHero = evaluateBestHand([...heroCodes, ...boardCodes.slice(0, 3)]);
  const flopEvalVillain = evaluateBestHand([...villainCodes, ...boardCodes.slice(0, 3)]);
  const turnEvalHero = evaluateBestHand([...heroCodes, ...boardCodes.slice(0, 4)]);
  const turnEvalVillain = evaluateBestHand([...villainCodes, ...boardCodes.slice(0, 4)]);
  const showdown = resolveShowdown(heroCodes, villainCodes, boardCodes);

  const flopOuts = countQuickDrawOuts(hero, board.slice(0, 3));
  const turnOuts = countQuickDrawOuts(hero, board.slice(0, 4));
  const heroFlopTop = isTopPairOrOverpair(hero, board.slice(0, 3), flopEvalHero);
  const heroTurnTop = isTopPairOrOverpair(hero, board.slice(0, 4), turnEvalHero);
  const heroRiverTop = isTopPairOrOverpair(hero, board, showdown.playerA);

  // ---------------- PREFLOP ----------------
  const openRaiseSize = isOrbit && matchup.heroPos === 'SB' ? 5 : 6;
  const openFacingBet = isOrbit && matchup.heroPos === 'SB' ? 1 : 2;
  let preflop;
  let estPot = 12;

  if (matchup.heroActsFirstPre) {
    const goodPre =
      preStrength.tier === 'premium' || preStrength.tier === 'playable'
        ? ['raise']
        : ['fold', 'raise'];
    const preflopText = isOrbit
      ? matchup.heroPos === 'SB'
        ? `Orbit Hand ${overrides.orbitIndex}/6 (SB). Action folds to you after posting $1 SB against ${persona.name} (${persona.style}) in BB ($2).`
        : `Orbit Hand ${overrides.orbitIndex}/6 (${matchup.heroPos}). Blinds ($1/$2) posted - action folds to you against ${persona.name} (${persona.style}) in ${matchup.villainPos}.`
      : `Action folds to you in ${matchup.heroPos}. ${persona.name} (${persona.style}) defends ${matchup.villainPos}.`;
    preflop = {
      pot: 3,
      facingBet: openFacingBet,
      raiseSize: openRaiseSize,
      villainActionText: preflopText,
      goodActions: goodPre,
      villainResponseOnAggro: 'call',
      feedbackGood:
        goodPre.includes('raise') && !goodPre.includes('fold')
          ? `Clean ${matchup.heroPos} open-raise with ${formatCards(hero)} (${preStrength.label}) in position against ${persona.name}.`
          : `Disciplined ${matchup.heroPos} decision with speculative ${formatCards(hero)} against ${persona.name}.`,
      feedbackBad:
        goodPre[0] === 'raise'
          ? `Open-raise ${formatCards(hero)} from ${matchup.heroPos} to take the initiative and play in position.`
          : `Tighten up with weak offsuit holdings or raise selectively from late position.`,
    };
    estPot = 13;
  } else {
    const facingPre = isOrbit && matchup.heroPos === 'BB' ? 4 : 6;
    const threeBetSize = isOrbit && matchup.heroPos === 'BB' ? 16 : 18;
    const goodPre =
      preStrength.tier === 'premium'
        ? ['raise', 'call']
        : preStrength.tier === 'playable'
        ? ['call', 'raise']
        : ['fold'];
    const preflopText =
      isOrbit && matchup.heroPos === 'BB'
        ? `Orbit Hand ${overrides.orbitIndex}/6 (BB). ${persona.name} (${persona.style}) opens $6 from ${matchup.villainPos}. You posted the $2 BB and need $4 more to call.`
        : `${persona.name} (${persona.style}) opens $6 from ${matchup.villainPos}. Action is on you in ${matchup.heroPos}.`;
    preflop = {
      pot: 9,
      facingBet: facingPre,
      raiseSize: threeBetSize,
      villainActionText: preflopText,
      goodActions: goodPre,
      villainResponseOnAggro: 'call',
      feedbackGood:
        goodPre[0] === 'fold'
          ? `Disciplined preflop fold with ${formatCards(hero)} facing a $6 raise from ${persona.name}.`
          : `Profitable preflop continue with ${formatCards(hero)} (${preStrength.label}) against ${persona.name} (${persona.vpipPfr}).`,
      feedbackBad:
        goodPre[0] === 'fold'
          ? `Folding weak dominated hands like ${formatCards(hero)} facing a raise saves big blinds over thousands of hands.`
          : `${formatCards(hero)} is too strong to fold against ${persona.name} opening range.`,
    };
    estPot = 15;
  }

  // ---------------- FLOP ----------------
  const flopBoardText = formatCards(board.slice(0, 3));
  const villainBetsFlop =
    !matchup.heroInPositionPost ||
    persona.id === 'mike' ||
    flopEvalVillain.category >= 2 ||
    (flopEvalVillain.category === 1 && rng() < 0.45);
  const flopBetAmt = roundEven(estPot * (persona.id === 'mike' ? 0.65 : 0.5), 4);
  let flop;

  if (villainBetsFlop) {
    const heroStrongFlop = flopEvalHero.category >= 2 || heroFlopTop;
    const heroMediumFlop = flopEvalHero.category === 1 || flopOuts >= 8;
    const goodFlop = heroStrongFlop
      ? ['call', 'raise']
      : heroMediumFlop
      ? ['call']
      : ['fold'];
    flop = {
      facingBet: flopBetAmt,
      raiseSize: roundEven(flopBetAmt * 2.8, 12),
      villainActionText: `Flop ${flopBoardText}. ${persona.name} fires $${flopBetAmt} into the pot.`,
      goodActions: goodFlop,
      villainResponseOnAggro: persona.id === 'tina' && flopEvalVillain.category < 2 ? 'fold' : 'call',
      feedbackGood: heroStrongFlop
        ? `Strong continue with ${flopEvalHero.description} on ${flopBoardText} against ${persona.name}.`
        : heroMediumFlop
        ? `Solid flop call with ${flopEvalHero.description}${flopOuts >= 8 ? ` and ${flopOuts} draw outs` : ''}.`
        : `Disciplined flop fold with ${flopEvalHero.description} facing $${flopBetAmt} pressure.`,
      feedbackBad: heroStrongFlop
        ? `Never fold ${flopEvalHero.description} on ${flopBoardText} - continue for value.`
        : heroMediumFlop
        ? `Your ${flopEvalHero.description}${flopOuts >= 8 ? ` (${flopOuts} outs)` : ''} has enough equity to continue on ${flopBoardText}.`
        : `With ${flopEvalHero.description} and no strong draw, folding saves chips against ${persona.name}.`,
    };
    estPot += flopBetAmt * 2;
  } else {
    const heroValueFlop = flopEvalHero.category >= 2 || heroFlopTop;
    const heroDrawFlop = flopOuts >= 8;
    const canBluffNit = persona.id === 'tina' && flopEvalHero.category === 0;
    const goodFlop = heroValueFlop
      ? ['bet']
      : heroDrawFlop || canBluffNit
      ? ['bet', 'check']
      : ['check'];
    const heroFlopBet = roundEven(estPot * (heroValueFlop ? 0.6 : 0.45), 4);
    flop = {
      facingBet: 0,
      betSize: heroFlopBet,
      goodIntent: heroValueFlop ? 'value' : 'bluff',
      villainActionText: `Flop ${flopBoardText}. ${persona.name} checks to you.`,
      goodActions: goodFlop,
      villainResponseOnAggro:
        persona.id === 'tina' && flopEvalVillain.category === 0 ? 'fold' : 'call',
      feedbackGood: heroValueFlop
        ? `Clean flop value bet with ${flopEvalHero.description} on ${flopBoardText}.`
        : heroDrawFlop
        ? `Strong semi-bluff or pot-control play with ${flopOuts} draw outs on ${flopBoardText}.`
        : `Smart flop line with ${flopEvalHero.description} against ${persona.name}.`,
      feedbackBad: heroValueFlop
        ? `Bet ${flopEvalHero.description} for value on ${flopBoardText} instead of missing thin streets.`
        : `Checking back missed hands against ${persona.name} (${persona.style}) protects your stack.`,
    };
    estPot += heroValueFlop ? heroFlopBet * 2 : 0;
  }

  // ---------------- TURN ----------------
  const turnCardText = cardCode(board[3]);
  const villainBetsTurn =
    persona.id === 'mike' ||
    turnEvalVillain.category >= 2 ||
    (turnEvalVillain.score > turnEvalHero.score && rng() < 0.55);
  const turnBetAmt = roundEven(estPot * (persona.id === 'tina' ? 0.72 : 0.55), 8);
  let turn;

  if (villainBetsTurn) {
    const heroStrongTurn = turnEvalHero.category >= 2 || heroTurnTop;
    const heroDrawTurn = turnOuts >= 8 && turnBetAmt <= estPot * 0.6;
    const bluffCatchMike = persona.id === 'mike' && turnEvalHero.category >= 1;
    const foldVsNit = persona.id === 'tina' && turnEvalHero.category <= 1 && !heroTurnTop;
    const goodTurn = foldVsNit
      ? ['fold']
      : heroStrongTurn
      ? ['call', 'raise']
      : heroDrawTurn || bluffCatchMike
      ? ['call']
      : ['fold'];
    turn = {
      facingBet: turnBetAmt,
      raiseSize: roundEven(turnBetAmt * 2.5, 20),
      villainActionText: `Turn ${turnCardText}. ${persona.name} barrels $${turnBetAmt}.`,
      goodActions: goodTurn,
      villainResponseOnAggro: 'call',
      feedbackGood:
        goodTurn[0] === 'fold'
          ? `Disciplined turn fold with ${turnEvalHero.description} against heavy pressure from ${persona.name}.`
          : `Composed turn continue with ${turnEvalHero.description}${turnOuts >= 8 ? ` (${turnOuts} outs)` : ''}.`,
      feedbackBad:
        goodTurn[0] === 'fold'
          ? `Calling $${turnBetAmt} with ${turnEvalHero.description} is -EV when ${persona.name} polarizes the turn.`
          : `${turnEvalHero.description} is strong enough to continue against ${persona.name} turn barrel.`,
    };
    estPot += turnBetAmt * 2;
  } else {
    const heroValueTurn = turnEvalHero.category >= 2 || heroTurnTop;
    const heroSemiBluffTurn = turnOuts >= 8 && persona.id !== 'pete';
    const goodTurn = heroValueTurn
      ? ['bet']
      : heroSemiBluffTurn
      ? ['bet', 'check']
      : ['check'];
    const heroTurnBet = roundEven(estPot * 0.6, 8);
    turn = {
      facingBet: 0,
      betSize: heroTurnBet,
      goodIntent: heroValueTurn ? 'value' : 'bluff',
      villainActionText: `Turn ${turnCardText}. ${persona.name} checks over to you.`,
      goodActions: goodTurn,
      villainResponseOnAggro:
        persona.id === 'tina' && turnEvalVillain.category === 0 ? 'fold' : 'call',
      feedbackGood: heroValueTurn
        ? `Strong turn value barrel with ${turnEvalHero.description} on ${turnCardText}.`
        : `Disciplined turn check back with ${turnEvalHero.description} to control the pot.`,
      feedbackBad: heroValueTurn
        ? `Keep building value on the turn with ${turnEvalHero.description}!`
        : `Do not over-bluff ${turnEvalHero.description} into ${persona.name} (${persona.style}).`,
    };
    estPot += heroValueTurn ? heroTurnBet * 2 : 0;
  }

  // ---------------- RIVER ----------------
  const riverCardText = cardCode(board[4]);
  const heroWinsRiver = showdown.winner === 'A';
  const isSplitRiver = showdown.winner === 'split';
  const villainBetsRiver =
    persona.id === 'mike' ||
    showdown.playerB.category >= 2 ||
    (!heroWinsRiver && showdown.playerB.category >= 1 && rng() < 0.6);
  const riverBetAmt = roundEven(estPot * 0.6, 10);
  let river;

  if (villainBetsRiver) {
    const heroValueRaise = showdown.playerA.category >= 3 && heroWinsRiver;
    const heroClearCall =
      heroWinsRiver && (showdown.playerA.category >= 2 || heroRiverTop || persona.id === 'mike');
    const heroThinCall = isSplitRiver && showdown.playerA.category >= 2;
    const goodRiver = heroValueRaise
      ? ['raise', 'call']
      : heroClearCall || heroThinCall
      ? ['call']
      : ['fold'];
    river = {
      facingBet: riverBetAmt,
      raiseSize: roundEven(riverBetAmt * 2.4, 24),
      villainActionText: `River ${riverCardText}. ${persona.name} fires $${riverBetAmt} on the final street.`,
      goodActions: goodRiver,
      villainResponseOnAggro: 'call',
      feedbackGood:
        goodRiver[0] === 'fold'
          ? `Sharp river fold with ${showdown.playerA.description} - ${persona.name} held ${showdown.playerB.description}.`
          : `Mathematically sound river ${goodRiver[0]} with ${showdown.playerA.description} against ${persona.name} (${showdown.playerB.description}).`,
      feedbackBad:
        goodRiver[0] === 'fold'
          ? `Paying off $${riverBetAmt} with ${showdown.playerA.description} loses to ${persona.name} ${showdown.playerB.description}.`
          : `With ${showdown.playerA.description}, you have the best hand against ${persona.name} ${showdown.playerB.description} - do not fold!`,
    };
  } else {
    const heroStrongValue = showdown.playerA.category >= 2 || (heroRiverTop && heroWinsRiver);
    const heroThinValue = showdown.playerA.category === 1 && heroWinsRiver;
    const bluffNitRiver = persona.id === 'tina' && showdown.playerA.category === 0;
    const goodRiver = heroStrongValue
      ? ['bet']
      : heroThinValue
      ? ['bet', 'check']
      : bluffNitRiver
      ? ['bet', 'check']
      : ['check'];
    const heroRiverBet = roundEven(estPot * 0.65, 10);
    river = {
      facingBet: 0,
      betSize: heroRiverBet,
      goodIntent: heroStrongValue || heroThinValue ? 'value' : 'bluff',
      villainActionText: `River ${riverCardText}. ${persona.name} checks to you on the river.`,
      goodActions: goodRiver,
      villainResponseOnAggro:
        persona.id === 'tina' && showdown.playerB.category === 0 ? 'fold' : 'call',
      feedbackGood: heroStrongValue
        ? `Textbook river value bet with ${showdown.playerA.description} beating ${showdown.playerB.description}.`
        : heroThinValue
        ? `Solid river line with ${showdown.playerA.description} for thin value or showdown control.`
        : `Disciplined river check back with ${showdown.playerA.description} instead of donating chips.`,
      feedbackBad: heroStrongValue
        ? `Value bet ${showdown.playerA.description} when checked to on the river!`
        : `Checking back ${showdown.playerA.description} saves chips against ${persona.name} (${persona.style}).`,
    };
  }

  return {
    id: isOrbit
      ? `orbit-${overrides.orbitIndex}-${safeOffset}-${seed.toString(16)}`
      : `t6-${safeNum}-${seed.toString(16)}`,
    tier6HandNumber: safeNum,
    isProcedural: true,
    isOrbitHand: isOrbit,
    orbitIndex: isOrbit ? overrides.orbitIndex : null,
    title: isOrbit
      ? `Orbit Hand ${overrides.orbitIndex}/6: ${matchup.heroPos} vs ${persona.name} (${matchup.villainPos})`
      : `Endless Arena #${safeNum}: ${matchup.heroPos} vs ${persona.name} (${matchup.villainPos})`,
    heroPos: matchup.heroPos,
    buttonPos: overrides?.buttonPos || 'BTN',
    blindsPosted,
    villainId: persona.id,
    villainPos: matchup.villainPos,
    hero,
    villain,
    board,
    processOverResultsNote: null,
    showdownSummary: {
      winner: showdown.winner,
      heroDescription: showdown.playerA.description,
      villainDescription: showdown.playerB.description,
      ruling: showdown.ruling,
    },
    streets: {
      preflop,
      flop,
      turn,
      river,
    },
  };
}

// ============================================================================
// FULL 6-MAX ROTATING ORBIT GENERATOR (BTN -> CO -> HJ -> UTG -> BB -> SB)
// ============================================================================

export const ORBIT_SEAT_ORDER = ['BTN', 'CO', 'HJ', 'UTG', 'BB', 'SB'];

const ORBIT_MATCHUPS = [
  {
    orbitIndex: 1,
    heroPos: 'BTN',
    villainPos: 'BB',
    buttonPos: 'BTN',
    heroActsFirstPre: true,
    heroInPositionPost: true,
  },
  {
    orbitIndex: 2,
    heroPos: 'CO',
    villainPos: 'BTN',
    buttonPos: 'BTN',
    heroActsFirstPre: true,
    heroInPositionPost: false,
  },
  {
    orbitIndex: 3,
    heroPos: 'HJ',
    villainPos: 'CO',
    buttonPos: 'BTN',
    heroActsFirstPre: true,
    heroInPositionPost: false,
  },
  {
    orbitIndex: 4,
    heroPos: 'UTG',
    villainPos: 'BB',
    buttonPos: 'BTN',
    heroActsFirstPre: true,
    heroInPositionPost: true,
  },
  {
    orbitIndex: 5,
    heroPos: 'BB',
    villainPos: 'BTN',
    buttonPos: 'BTN',
    heroActsFirstPre: false,
    heroInPositionPost: false,
  },
  {
    orbitIndex: 6,
    heroPos: 'SB',
    villainPos: 'BB',
    buttonPos: 'BTN',
    heroActsFirstPre: true,
    heroInPositionPost: false,
  },
];

export function buildFullOrbitHands(seedOffset = 0) {
  const safeOffset = Math.floor(Number(seedOffset) || 0);
  return ORBIT_MATCHUPS.map((matchup, idx) => {
    const personaId = AI_PLAYER_ORDER[(idx + Math.abs(safeOffset)) % AI_PLAYER_ORDER.length];
    return generateProceduralTier6Hand(idx + 1, safeOffset * 31 + 101 + idx * 7, {
      orbitIndex: matchup.orbitIndex,
      buttonPos: matchup.buttonPos,
      matchupOverride: matchup,
      personaIdOverride: personaId,
    });
  });
}
