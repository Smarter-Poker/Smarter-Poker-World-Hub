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
    title: 'Read Your Hand',
    summary: 'Read your cards and choose what to do when it is your turn.',
  },
  {
    tier: 2,
    name: 'Phase 2',
    title: 'Act In Turn',
    summary: 'Practice acting in turn and announcing a raise.',
  },
  {
    tier: 3,
    name: 'Phase 3',
    title: 'Price A Call',
    summary: 'Compare the price of a call with your chance of improving.',
  },
  {
    tier: 4,
    name: 'Phase 4',
    title: 'Decide Why To Bet',
    summary: 'Read the shared cards and decide whether you want a call or a fold.',
  },
  {
    tier: 5,
    name: 'Phase 5',
    title: 'Graduation Match',
    summary: 'Play ten hands on your own and review your choices afterward.',
  },
  {
    tier: 6,
    name: 'Tier 6',
    title: 'Endless Arena',
    summary: 'Practice fresh hands at a six-seat table for as long as you like.',
    isEndless: true,
  },
];

// ============================================================================
// 10 CURATED MULTI-STREET TEACHING HANDS (BB = 2 chips, Starting Stacks = 200 chips / 100BB)
// ============================================================================

export const CURATED_HANDS = [
  {
    id: 'h1',
    title: "Start With Two Cards",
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
        villainActionText: "You have an ace and a king of spades. The blinds put 3 chips in the middle. It costs 2 to call.",
        raiseSize: 6,
        goodActions: ['raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: "An ace and king of the same suit are strong starting cards. Raising gives Pete a choice: pay more or fold.",
        feedbackBad: "Try a raise with this strong starting hand. A call only matches the big blind.",
      },
      flop: {
        facingBet: 0,
        villainActionText: "The flop brings three shared cards. Pete checks, so you can check or bet.",
        betSize: 8,
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: "Your king matches the king on the board. Pete may call a bet with a weaker pair.",
        feedbackBad: "You have a pair of kings. A bet can earn more chips from someone holding a weaker king.",
      },
      turn: {
        facingBet: 0,
        villainActionText: "The turn adds one shared card. Pete checks again.",
        betSize: 18,
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: "Your kings are still a strong pair. Pete often calls with weaker hands.",
        feedbackBad: "You can bet your pair for value. That means you hope a weaker hand will call.",
      },
      river: {
        facingBet: 0,
        villainActionText: "The river is the fifth and final shared card. Pete checks. Your kings are still a pair.",
        betSize: 36,
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: "Pete can call with a weaker king. Your ace breaks the tie between the pairs.",
        feedbackBad: "A bet can earn chips from a weaker king. If both players check, the hands are compared.",
      },
    },
  },
  {
    id: 'h2',
    title: "When One Pair Is Enough To Fold",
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
        villainActionText: "Everyone before you folded. You have an ace and queen of hearts.",
        raiseSize: 6,
        goodActions: ['raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: "A raise builds the pot with two high cards of the same suit.",
        feedbackBad: "Your ace and queen can win a strong pair or a flush. Try a raise.",
      },
      flop: {
        facingBet: 0,
        villainActionText: "Three shared cards are out. Your queen pairs the queen on the board. You act first.",
        betSize: 8,
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: "A weaker queen can call your bet. Your ace is a strong side card.",
        feedbackBad: "Look for a bet with your pair of queens and ace side card.",
      },
      turn: {
        facingBet: 28,
        villainActionText: "A four arrives. Tina bets 28 chips. She usually bets this much only with a strong hand.",
        raiseSize: 65,
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: "A strong pair can still lose to two pair or three of a kind. Folding saves the rest of your chips.",
        feedbackBad: "Compare one pair with what Tina usually bets this big. Folding is sensible here.",
      },
      river: {
        facingBet: 45,
        villainActionText: "The river brings a nine. Tina bets another 45 chips.",
        raiseSize: 95,
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: "One pair is vulnerable against this opponent’s large bets.",
        feedbackBad: "You can fold even a good pair when the price is high and the bettor rarely bluffs.",
      },
    },
  },
  {
    id: 'h3',
    title: "Catching A Bluff",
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
        villainActionText: "Mike raises to 6 chips. You have an ace and a jack and will act after him on the flop.",
        raiseSize: 18,
        goodActions: ['call', 'raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: "Ace-jack can play well against someone who raises many hands.",
        feedbackBad: "Mike raises with many weaker cards. A call or raise can keep your hand in.",
      },
      flop: {
        facingBet: 10,
        villainActionText: "A jack lands on the flop. Mike bets 10 chips.",
        raiseSize: 28,
        goodActions: ['call', 'raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: "You have a pair of jacks with an ace beside it. Mike may also bet with no pair.",
        feedbackBad: "Your jack pairs the highest card on the board. Consider continuing against this frequent bluffer.",
      },
      turn: {
        facingBet: 20,
        villainActionText: "A five arrives. Mike bets 20 chips.",
        raiseSize: 52,
        goodActions: ['call'],
        villainResponseOnAggro: 'call',
        feedbackGood: "Calling lets Mike keep betting hands that your pair can beat.",
        feedbackBad: "Against this opponent, a call keeps weaker hands and bluffs in the pot.",
      },
      river: {
        facingBet: 34,
        villainActionText: "The river brings a three. Mike bets 34 chips.",
        raiseSize: 80,
        goodActions: ['call'],
        villainResponseOnAggro: 'call',
        feedbackGood: "Your pair can beat a bluff. A call lets you compare hands.",
        feedbackBad: "Mike has shown he bets with weak hands. Your pair is a reasonable hand to call with.",
      },
    },
  },
  {
    id: 'h4',
    title: "Drawing To A Flush",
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
        villainActionText: "Sam raises to 6 chips. Both your cards are hearts.",
        raiseSize: 18,
        goodActions: ['call'],
        villainResponseOnAggro: 'call',
        feedbackGood: "The suited ace can make the highest flush. You will act after Sam on the flop.",
        feedbackBad: "This practice hand explores a call with a suited ace and position.",
      },
      flop: {
        facingBet: 5,
        villainActionText: "Two of the three shared cards are hearts. Sam bets 5 chips.",
        raiseSize: 16,
        goodActions: ['call', 'raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: "You have four hearts. Another heart would make a flush, and the price is small.",
        feedbackBad: "Count hearts in your hand and on the board. You already have four, and can continue here.",
      },
      turn: {
        facingBet: 6,
        villainActionText: "The turn is a diamond. Sam bets 6 chips.",
        raiseSize: 20,
        goodActions: ['call'],
        villainResponseOnAggro: 'call',
        feedbackGood: "Nine hearts remain among 46 unseen cards. The small bet gives a reasonable price to see the river.",
        feedbackBad: "You need one more heart for a flush. Compare the small call with the chips already in the pot.",
      },
      river: {
        facingBet: 0,
        villainActionText: "A heart comes on the river. Sam checks.",
        betSize: 26,
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: "You have five hearts including the ace. A weaker hand may pay to see yours.",
        feedbackBad: "Your flush arrived. A bet gives Sam a chance to call with a weaker hand.",
      },
    },
  },
  {
    id: 'h5',
    title: "The Price Of A Draw",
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
        villainActionText: "Sam raises to 6 chips. You have a queen and a nine of different suits.",
        raiseSize: 18,
        goodActions: ['fold', 'call'],
        villainResponseOnAggro: 'call',
        feedbackGood: "Folding this weak starting hand is sound. Calling in this exercise lets you practice the price of a draw.",
        feedbackBad: "Folding is a sensible first choice here. You can also call to explore the straight-draw exercise.",
      },
      flop: {
        facingBet: 12,
        villainActionText: "The flop is king, jack, four. Only a ten would complete your straight. Sam bets 12 chips.",
        raiseSize: 32,
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: "Four tens remain. The large bet is expensive for such a small chance on the next card.",
        feedbackBad: "A four-card inside straight draw leaves only four tens. You can fold when the bet is this large.",
      },
      turn: {
        facingBet: 24,
        villainActionText: "A two arrives. Sam bets 24 chips.",
        raiseSize: 60,
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: "Only one card remains to come. Chasing one of four tens is too expensive here.",
        feedbackBad: "You would need a ten on the river. Compare that small chance with the cost of calling.",
      },
      river: {
        facingBet: 30,
        villainActionText: "The river is a seven. Sam bets 30 chips.",
        raiseSize: 70,
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: "Your draw missed. Queen-high is a weak hand to call with here.",
        feedbackBad: "There are no more cards to come. A fold keeps the remaining chips in your stack.",
      },
    },
  },
  {
    id: 'h6',
    title: "A Good Play Can Still Lose",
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
      'A jack on the river gave Pete three of a kind. A good decision can lose a hand when the next card helps your opponent.',
    streets: {
      preflop: {
        pot: 3,
        facingBet: 2,
        villainActionText: "You have two aces before the flop.",
        raiseSize: 8,
        goodActions: ['raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: "A raise builds the pot with the strongest starting pair.",
        feedbackBad: "Try raising. Other players may call with weaker pairs.",
      },
      flop: {
        facingBet: 0,
        villainActionText: "The flop is nine, six, two. Pete checks.",
        betSize: 12,
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: "Both aces are higher than every board card. Weaker pairs may call.",
        feedbackBad: "Pete often calls with one pair. Your aces can bet for value here.",
      },
      turn: {
        facingBet: 0,
        villainActionText: "The turn brings a four. Pete checks.",
        betSize: 26,
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: "The four leaves your aces strong against many hands Pete could hold.",
        feedbackBad: "Betting can earn chips from weaker pairs even though the river is still unknown.",
      },
      river: {
        facingBet: 24,
        villainActionText: "The river is a jack. Pete bets 24 chips.",
        raiseSize: 60,
        goodActions: ['call', 'raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: "Aces can beat weaker pairs. Judge this choice using the pot and the information you had.",
        feedbackBad: "A small bet can be worth calling with aces. The final result alone cannot tell you whether a choice was good.",
      },
    },
  },
  {
    id: 'h7',
    title: "Two Ways To Win",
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
        villainActionText: "You have a nine and an eight of spades. Everyone before you folded.",
        raiseSize: 6,
        goodActions: ['raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: "These connected cards can make a straight or a flush. Acting late helps.",
        feedbackBad: "An opening raise is a reasonable plan with these connected, suited cards on the button.",
      },
      flop: {
        facingBet: 0,
        villainActionText: "The flop brings two spades, a seven and a six. Mike checks.",
        betSize: 9,
        goodActions: ['bet'],
        goodIntent: 'bluff',
        villainResponseOnAggro: 'call',
        feedbackGood: "A bet might win now. If called, you can still improve to a straight or a flush.",
        feedbackBad: "This is a semi-bluff: a bet that can win now, backed by cards that can improve later.",
      },
      turn: {
        facingBet: 0,
        villainActionText: "A ten arrives. Mike checks.",
        betSize: 22,
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: "Six, seven, eight, nine, ten make a straight. Weaker hands can call you.",
        feedbackBad: "Trace the five ranks in order. You can now bet your straight for value.",
      },
      river: {
        facingBet: 0,
        villainActionText: "A king lands on the river. Mike checks.",
        betSize: 40,
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: "Your straight still beats one pair. A weaker hand may call.",
        feedbackBad: "The king leaves your straight intact. A bet offers Mike a chance to pay with less.",
      },
    },
  },
  {
    id: 'h8',
    title: "Winning Without Showing Your Cards",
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
        villainActionText: "You have a king and a ten of the same suit. Tina is in the big blind.",
        raiseSize: 6,
        goodActions: ['raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: "A raise may win the blinds immediately or let you play this hand in position.",
        feedbackBad: "You act late with two suited high cards. A raise can put pressure on the blinds.",
      },
      flop: {
        facingBet: 0,
        villainActionText: "The flop brings an ace, six and two. Tina checks.",
        betSize: 5,
        goodActions: ['bet'],
        goodIntent: 'bluff',
        villainResponseOnAggro: 'fold',
        feedbackGood: "Tina often folds when she misses. Your bet can win without showing a pair.",
        feedbackBad: "Against this cautious opponent, a small bluff is worth considering.",
      },
      turn: {
        facingBet: 0,
        villainActionText: "A nine arrives. Tina checks again.",
        betSize: 8,
        goodActions: ['bet', 'check'],
        goodIntent: 'bluff',
        villainResponseOnAggro: 'fold',
        feedbackGood: "A small bet may win now. Checking keeps the pot small with king-high.",
        feedbackBad: "You can check for free or bet to give Tina the chance to fold.",
      },
      river: {
        facingBet: 0,
        villainActionText: "The river is a three. Tina checks.",
        betSize: 10,
        goodActions: ['check', 'bet'],
        goodIntent: 'bluff',
        villainResponseOnAggro: 'fold',
        feedbackGood: "Checking lets you show king-high for free. A bluff aims to make a better hand fold.",
        feedbackBad: "You can check for free here. There is no bet to match.",
      },
    },
  },
  {
    id: 'h9',
    title: "Checking When You Miss",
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
        villainActionText: "You have a queen and a jack of hearts. Pete is in the big blind.",
        raiseSize: 6,
        goodActions: ['raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: "These connected high cards play well when you raise from late position.",
        feedbackBad: "A raise with these high, suited cards is a reasonable opening choice.",
      },
      flop: {
        facingBet: 0,
        villainActionText: "The flop is king, seven, four. Pete checks. Neither of your cards paired.",
        betSize: 5,
        goodActions: ['check', 'bet'],
        goodIntent: 'bluff',
        villainResponseOnAggro: 'call',
        feedbackGood: "Checking lets you see a card for free. Pete often calls a bet with any pair.",
        feedbackBad: "You can check for a free card, or bet as a bluff. Pete seldom folds a pair.",
      },
      turn: {
        facingBet: 0,
        villainActionText: "A two arrives. Pete checks.",
        betSize: 14,
        goodActions: ['check'],
        villainResponseOnAggro: 'call',
        feedbackGood: "The turn did little for your hand. You can check and see the river.",
        feedbackBad: "There is no bet to call. Checking saves chips with queen-high.",
      },
      river: {
        facingBet: 0,
        villainActionText: "The last card is a six. Pete checks.",
        betSize: 20,
        goodActions: ['check'],
        villainResponseOnAggro: 'call',
        feedbackGood: "Checking lets you reach the comparison without risking more chips.",
        feedbackBad: "With queen-high against a frequent caller, a bluff is unlikely to make a pair fold.",
      },
    },
  },
  {
    id: 'h10',
    title: "Betting With Two Pair",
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
        villainActionText: "You hold a king and a queen of diamonds. The players before you folded.",
        raiseSize: 6,
        goodActions: ['raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: "These high cards of the same suit make a good opening raise.",
        feedbackBad: "You can raise with king-queen suited and give weaker hands a price to play.",
      },
      flop: {
        facingBet: 0,
        villainActionText: "The flop brings a king, queen and five. You act first.",
        betSize: 9,
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: "Both private cards paired the board. Weaker one-pair hands may call.",
        feedbackBad: "A bet with two pair can earn chips from a single pair.",
      },
      turn: {
        facingBet: 0,
        villainActionText: "A three arrives. You still have two pair.",
        betSize: 22,
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: "A player with just a pair of kings may pay to see the river.",
        feedbackBad: "You can keep betting for value with kings and queens.",
      },
      river: {
        facingBet: 0,
        villainActionText: "The river brings an eight. You act first.",
        betSize: 48,
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: "A final bet with two pair can still earn a call from a single pair.",
        feedbackBad: "Your two pair can beat hands that may call. Consider a value bet.",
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
    label: 'SB 1 chips / BB 2 chips',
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
        ? `Orbit Hand ${overrides.orbitIndex}/6 (SB). Action folds to you after posting 1 chips SB against ${persona.name} (${persona.style}) in BB (2 chips).`
        : `Orbit Hand ${overrides.orbitIndex}/6 (${matchup.heroPos}). Blinds (1 chips/2 chips) posted - action folds to you against ${persona.name} (${persona.style}) in ${matchup.villainPos}.`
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
        ? `Orbit Hand ${overrides.orbitIndex}/6 (BB). ${persona.name} (${persona.style}) opens 6 chips from ${matchup.villainPos}. You posted the 2 chips BB and need 4 chips more to call.`
        : `${persona.name} (${persona.style}) opens 6 chips from ${matchup.villainPos}. Action is on you in ${matchup.heroPos}.`;
    preflop = {
      pot: 9,
      facingBet: facingPre,
      raiseSize: threeBetSize,
      villainActionText: preflopText,
      goodActions: goodPre,
      villainResponseOnAggro: 'call',
      feedbackGood:
        goodPre[0] === 'fold'
          ? `Disciplined preflop fold with ${formatCards(hero)} facing a 6 chips raise from ${persona.name}.`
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
      villainActionText: `Flop ${flopBoardText}. ${persona.name} fires ${flopBetAmt} chips into the pot.`,
      goodActions: goodFlop,
      villainResponseOnAggro: persona.id === 'tina' && flopEvalVillain.category < 2 ? 'fold' : 'call',
      feedbackGood: heroStrongFlop
        ? `Strong continue with ${flopEvalHero.description} on ${flopBoardText} against ${persona.name}.`
        : heroMediumFlop
        ? `Solid flop call with ${flopEvalHero.description}${flopOuts >= 8 ? ` and ${flopOuts} draw outs` : ''}.`
        : `Disciplined flop fold with ${flopEvalHero.description} facing ${flopBetAmt} chips pressure.`,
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
      villainActionText: `Turn ${turnCardText}. ${persona.name} barrels ${turnBetAmt} chips.`,
      goodActions: goodTurn,
      villainResponseOnAggro: 'call',
      feedbackGood:
        goodTurn[0] === 'fold'
          ? `Disciplined turn fold with ${turnEvalHero.description} against heavy pressure from ${persona.name}.`
          : `Composed turn continue with ${turnEvalHero.description}${turnOuts >= 8 ? ` (${turnOuts} outs)` : ''}.`,
      feedbackBad:
        goodTurn[0] === 'fold'
          ? `Calling ${turnBetAmt} chips with ${turnEvalHero.description} is -EV when ${persona.name} polarizes the turn.`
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
      villainActionText: `River ${riverCardText}. ${persona.name} fires ${riverBetAmt} chips on the final street.`,
      goodActions: goodRiver,
      villainResponseOnAggro: 'call',
      feedbackGood:
        goodRiver[0] === 'fold'
          ? `Sharp river fold with ${showdown.playerA.description} - ${persona.name} held ${showdown.playerB.description}.`
          : `Mathematically sound river ${goodRiver[0]} with ${showdown.playerA.description} against ${persona.name} (${showdown.playerB.description}).`,
      feedbackBad:
        goodRiver[0] === 'fold'
          ? `Paying off ${riverBetAmt} chips with ${showdown.playerA.description} loses to ${persona.name} ${showdown.playerB.description}.`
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
