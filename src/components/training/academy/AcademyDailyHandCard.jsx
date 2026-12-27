/**
 * AcademyDailyHandCard.jsx
 * ===========================================================================
 * Self-contained "Daily Academy Hand Of The Day" interactive 3-street puzzle
 * for /hub/training/academy.
 *
 * - 14 curated beginner-to-intermediate 3-street Texas Hold'em hands selected
 *   deterministically by UTC calendar day so every player worldwide faces the
 *   exact same daily puzzle #N.
 * - Uses the selected Arena deck for the authored hand and board.
 * - Persists today's solved grid in localStorage (`sp_academy_daily_hand_v1`,
 *   keyed by UTC YYYY-MM-DD) and records guest continuity via recordGuestDailyHand.
 * - 1-click Wordle-style shareable result grid copier.
 * - Zero external API calls, works signed-out or signed-in, play-credit only.
 * ===========================================================================
 */

import { AcademySpotHelp } from './AcademySpotReport';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Copy,
  RefreshCw,
  Share2,
  Sparkles,
  Trophy,
  XCircle,
} from 'lucide-react';
import {
  recordGuestDailyHand,
  safeGetItem,
  safeSetItem,
  useAcademyPrefs,
} from '../../../lib/academy/academyPrefs';
import AcademyHandDiagram from './AcademyHandDiagram';
import { useClubArenaTableTheme } from '../../../lib/academy/useClubArenaTableTheme';
import { shareOrCopy } from '../../../lib/academy/shareUtils';
import InlineLingoHighlighter from './InlineLingoHighlighter';

const DAILY_HAND_STORAGE_KEY = 'sp_academy_daily_hand_v1';
const PUZZLE_EPOCH_OFFSET = 20747; // 2026-12-02 UTC => Daily Hand #42

export const DAILY_HANDS = Object.freeze([
  {
    id: 'daily-01',
    title: 'Top Pair Top Kicker Value Plan',
    level: 'Beginner · Value Betting',
    preflopOpponents: ['SB', 'BB'],
    postflopOpponents: ['BB'],
    heroSeat: 'BTN',
    stackLabel: '100BB Play-Credits',
    heroCards: ['As', 'Kc'],
    streets: [
      {
        name: 'Preflop',
        potLabel: '1.5BB Pot',
        board: [],
        prompt: 'Action folds to you on the Button with Ace-King offsuit. What is your strongest opening play?',
        optimalId: 'raise',
        choices: [
          {
            id: 'fold',
            label: 'Fold',
            feedback: 'Ace-king plays well against the two blinds. Folding gives up a strong chance to win chips.',
          },
          {
            id: 'limp',
            label: 'Limp 1BB',
            feedback: 'A limp lets the big blind check and gives the small blind a discount.',
          },
          {
            id: 'raise',
            label: 'Raise To 2.5BB',
            feedback: 'Raising can win the blinds immediately or build a pot against a weaker ace or king.',
          },
          {
            id: 'shove',
            label: 'Raise All-In 100BB',
            feedback: 'A shove risks 100 big blinds to win 1.5. Many hands you beat would fold.',
          },
        ],
      },
      {
        name: 'Flop',
        potLabel: '5.5BB Pot',
        board: ['Kd', '8h', '3s'],
        prompt: 'Big Blind calls and checks this dry King-high rainbow flop. How do you continue?',
        optimalId: 'bet33',
        choices: [
          {
            id: 'check',
            label: 'Check Back',
            feedback: 'Checking can protect your checking range but misses calls from weaker pairs.',
          },
          {
            id: 'bet33',
            label: 'Bet 1.8BB',
            feedback: 'A small continuation bet can get called by a king, an eight or a pocket pair.',
          },
          {
            id: 'bet75',
            label: 'Bet 75% Pot',
            feedback: 'A larger bet can work against a king. It gives hands like pocket sevens less reason to call.',
          },
          {
            id: 'overbet',
            label: 'Overbet 150% Pot',
            feedback: 'An overbet puts a lot of pressure on the very pairs you want to keep in.',
          },
        ],
      },
      {
        name: 'Turn',
        potLabel: '9.1BB Pot',
        board: ['Kd', '8h', '3s', '4c'],
        prompt: 'Big Blind calls the flop and checks the four of clubs on the turn. What is your plan?',
        optimalId: 'bet66',
        choices: [
          {
            id: 'check',
            label: 'Check Back',
            feedback: 'A four helps some hands, such as eight-four, but you still beat plenty of kings.',
          },
          {
            id: 'bet66',
            label: 'Bet 66% Pot',
            feedback: 'A larger second bet targets weaker kings that called the flop.',
          },
          {
            id: 'minbet',
            label: 'Bet 10% Pot',
            feedback: 'A tiny bet keeps weak pairs in but earns little against a king.',
          },
          {
            id: 'overbet',
            label: 'Overbet 150% Pot',
            feedback: 'An overbet may push out medium pairs that would call a smaller bet.',
          },
        ],
      },
    ],
  },
  {
    id: 'daily-02',
    title: 'Nut Flush Draw Semi-Bluff',
    level: 'Beginner · Semi-Bluffing',
    preflopOpponents: ['BTN', 'SB', 'BB'],
    postflopOpponents: ['BB'],
    heroSeat: 'CO',
    stackLabel: '100BB Play-Credits',
    heroCards: ['Ah', 'Jh'],
    streets: [
      {
        name: 'Preflop',
        potLabel: '1.5BB Pot',
        board: [],
        prompt: 'Action folds to you in the Cutoff with Ace-Jack suited. What is the standard play?',
        optimalId: 'raise',
        choices: [
          {
            id: 'fold',
            label: 'Fold',
            feedback: 'Ace-jack suited can make strong pairs and the highest flush.',
          },
          {
            id: 'limp',
            label: 'Limp 1BB',
            feedback: 'Limping gives the players behind a cheap way into the pot.',
          },
          {
            id: 'raise',
            label: 'Raise To 2.5BB',
            feedback: 'Raising puts pressure on the button and blinds while leaving room for weaker hands to call.',
          },
          {
            id: 'raise6',
            label: 'Raise To 6BB',
            feedback: 'A six-blind open risks more and may drive out weaker aces.',
          },
        ],
      },
      {
        name: 'Flop',
        potLabel: '5.5BB Pot',
        board: ['9h', '6h', '2c'],
        prompt: 'Big Blind calls and checks on 9h-6h-2c. You have the Nut Flush Draw plus two overcards.',
        optimalId: 'bet50',
        choices: [
          {
            id: 'check',
            label: 'Check Back',
            feedback: 'Checking gets you a free turn. Betting gives you another way to win if the big blind folds.',
          },
          {
            id: 'bet50',
            label: 'Bet 50% Pot',
            feedback: 'A semi-bluff can win immediately. Nine hearts make a flush. An ace or jack may help but can still leave you behind.',
          },
          {
            id: 'allin',
            label: 'Shove All-In 97.5BB',
            feedback: 'A shove risks nearly eighteen times the pot. A smaller bet can already fold out many unpaired hands.',
          },
          {
            id: 'fold',
            label: 'Open Fold',
            feedback: 'Nobody has bet. You can see the turn for free by checking.',
          },
        ],
      },
      {
        name: 'Turn',
        potLabel: '11BB Pot',
        board: ['9h', '6h', '2c', 'Kh'],
        prompt: 'The big blind calls. The king of hearts completes your ace-high flush on the turn. The big blind checks.',
        optimalId: 'bet75',
        choices: [
          {
            id: 'check',
            label: 'Check To Trap',
            feedback: 'Another heart on the river could make a weaker hand reluctant to pay.',
          },
          {
            id: 'bet75',
            label: 'Bet 75% Pot',
            feedback: 'Your ace-high flush is the nuts here. A lower flush or a set can pay a substantial bet.',
          },
          {
            id: 'bet10',
            label: 'Bet 10% Pot',
            feedback: 'A tiny bet earns little when a lower flush would call more.',
          },
          {
            id: 'allin',
            label: 'Shove All-In 94.75BB',
            feedback: 'A shove may lose calls from hands that would pay a smaller bet.',
          },
        ],
      },
    ],
  },
  {
    id: 'daily-03',
    title: 'Pocket Queens On An Ace-High Board',
    level: 'Beginner · Pot Control',
    preflopOpponents: ['CO', 'BTN', 'SB', 'BB'],
    postflopOpponents: ['BTN'],
    heroSeat: 'HJ',
    stackLabel: '100BB Play-Credits',
    heroCards: ['Qs', 'Qd'],
    streets: [
      {
        name: 'Preflop',
        potLabel: '1.5BB Pot',
        board: [],
        prompt: 'Action folds to you in the Hijack with Pocket Queens. How do you start?',
        optimalId: 'raise',
        choices: [
          {
            id: 'fold',
            label: 'Fold',
            feedback: 'Queens are a strong starting pair with no raise in front of you.',
          },
          {
            id: 'limp',
            label: 'Limp 1BB',
            feedback: 'A limp can let multiple opponents see a cheap flop with an ace or king.',
          },
          {
            id: 'raise',
            label: 'Raise To 2.5BB',
            feedback: 'Raise to build a pot against lower pairs and high cards.',
          },
          {
            id: 'shove',
            label: 'Raise All-In 100BB',
            feedback: 'A shove can drive out the smaller pairs you want to play against.',
          },
        ],
      },
      {
        name: 'Flop',
        potLabel: '6.5BB Pot',
        board: ['Ac', '7s', '2d'],
        prompt: 'Button calls your open. The flop comes Ace-7-2 rainbow and action is on you first.',
        optimalId: 'check',
        choices: [
          {
            id: 'check',
            label: 'Check (Pot Control)',
            feedback: 'Checking keeps the pot smaller with a pair that beats sevens but loses to an ace.',
          },
          {
            id: 'bet33',
            label: 'Bet 33% Pot',
            feedback: 'A small bet can deny a free card. Checking gives you room to call a later bet.',
          },
          {
            id: 'bet75',
            label: 'Bet 75% Pot',
            feedback: 'A large bet may fold out smaller pairs while an ace can call.',
          },
          {
            id: 'allin',
            label: 'Shove All-In',
            feedback: 'A shove risks 97.5BB into 6.5BB. Strong aces and sets can continue.',
          },
        ],
      },
      {
        name: 'Turn',
        potLabel: '9.75BB Pot',
        board: ['Ac', '7s', '2d', '5h'],
        prompt: 'The button checks back the flop. You check the turn and the button bets 3.25BB into 6.5BB. What now?',
        optimalId: 'call',
        choices: [
          {
            id: 'fold',
            label: 'Fold',
            feedback: 'The button can bet a seven, a lower pair or a draw after checking back.',
          },
          {
            id: 'call',
            label: 'Call 3.25BB',
            feedback: 'Calling 3.25 to play for 13 needs 25% equity if no more bets go in. You beat bluffs and some thinner bets.',
          },
          {
            id: 'raise',
            label: 'Check-Raise 3.5x',
            feedback: 'A raise tends to fold out bluffs and keep better hands in.',
          },
          {
            id: 'allin',
            label: 'Check-Raise All-In',
            feedback: 'A shove risks your entire remaining stack against possible aces, sets and straights.',
          },
        ],
      },
    ],
  },
  {
    id: 'daily-04',
    title: 'Set-Mining Pocket Sevens In Position',
    level: 'Beginner · Implied Odds',
    preflopOpponents: ['CO', 'SB', 'BB'],
    postflopOpponents: ['CO'],
    heroSeat: 'BTN',
    stackLabel: '100BB Play-Credits',
    heroCards: ['7c', '7d'],
    streets: [
      {
        name: 'Preflop',
        potLabel: '4BB Pot',
        board: [],
        prompt: 'Action folds to the Cutoff, who raises to 2.5BB with 100BB stacks. You hold Pocket Sevens on the Button.',
        optimalId: 'call',
        choices: [
          {
            id: 'fold',
            label: 'Fold',
            feedback: 'Folding can make sense against frequent squeezes. Here the button gives you position against the opener.',
          },
          {
            id: 'call',
            label: 'Call 2.5BB',
            feedback: 'You have position and room to win more if you flop a set. Watch for a raise from the blinds.',
          },
          {
            id: 'threebet',
            label: '3-Bet To 7.5BB',
            feedback: 'A three-bet can win now but builds a larger pot with a pair that often faces overcards.',
          },
          {
            id: 'shove',
            label: '3-Bet All-In 100BB',
            feedback: 'A shove risks 100BB to win 4BB before anyone calls.',
          },
        ],
      },
      {
        name: 'Flop',
        potLabel: '8.7BB Pot',
        board: ['Js', '7h', '4s'],
        prompt: 'The cutoff bets 2.2BB into 6.5BB. You have a set of sevens on a two-spade flop.',
        optimalId: 'raise',
        choices: [
          {
            id: 'fold',
            label: 'Fold',
            feedback: 'You beat overpairs and most jacks. Only a higher set leads on this flop.',
          },
          {
            id: 'call',
            label: 'Flat Call Only',
            feedback: 'Calling can keep bluffs in, but a third spade might slow down a jack.',
          },
          {
            id: 'raise',
            label: 'Raise To 6.6BB',
            feedback: 'Raise to 6.6BB for value from jacks, overpairs and spade draws.',
          },
          {
            id: 'allin',
            label: 'Shove All-In 97.5BB',
            feedback: 'An all-in bet may drive out one-pair hands that would call a smaller raise.',
          },
        ],
      },
      {
        name: 'River',
        potLabel: '28BB Pot',
        board: ['Js', '7h', '4s', '2c', '9d'],
        prompt: 'The cutoff called your raise to 6.6BB and then check-called 4.15BB on the turn. They check the river. What is your play?',
        optimalId: 'bet75',
        choices: [
          {
            id: 'check',
            label: 'Check Back',
            feedback: 'The flush draw missed. A jack can still pay a river bet.',
          },
          {
            id: 'bet75',
            label: 'Bet 75% Pot',
            feedback: 'Target strong jacks and overpairs. Sets of jacks or nines still beat you.',
          },
          {
            id: 'bet10',
            label: 'Bet 10% Pot',
            feedback: 'A small bet may get a wide call but earns little against a hand like ace-jack.',
          },
          {
            id: 'overbet',
            label: 'Overbet 200% Pot',
            feedback: 'A double-pot bet puts more pressure on one-pair hands than this plan calls for.',
          },
        ],
      },
    ],
  },
  {
    id: 'daily-05',
    title: 'Big Blind Combo-Draw Check-Raise',
    level: 'Intermediate · BB Defense',
    preflopOpponents: ['BTN'],
    postflopOpponents: ['BTN'],
    heroSeat: 'BB',
    stackLabel: '100BB Play-Credits',
    heroCards: ['Ad', 'Td'],
    streets: [
      {
        name: 'Preflop',
        potLabel: '4BB Pot',
        board: [],
        prompt: 'Action folds to the Button, who raises to 2.5BB, and the Small Blind folds. You are in the Big Blind with Ace-Ten of Diamonds.',
        optimalId: 'call',
        choices: [
          {
            id: 'fold',
            label: 'Fold',
            feedback: 'You close the action for 1.5BB with a suited ace against a wide opening range.',
          },
          {
            id: 'call',
            label: 'Call 1.5BB More',
            feedback: 'Calling keeps weaker hands in and gives you the chance to make an ace-high flush.',
          },
          {
            id: 'minraise',
            label: 'Min-3-Bet To 4BB',
            feedback: 'The smallest legal raise offers the button a cheap call in position.',
          },
          {
            id: 'shove',
            label: 'Shove To 100BB',
            feedback: 'Shoving risks a deep stack and may get called mostly by stronger hands.',
          },
        ],
      },
      {
        name: 'Flop',
        potLabel: '7.3BB Pot',
        board: ['Ts', '6d', '2d'],
        prompt: 'You check top pair with top kicker and the ace-high flush draw. The button bets 1.8BB into 5.5BB.',
        optimalId: 'checkraise',
        choices: [
          {
            id: 'fold',
            label: 'Fold',
            feedback: 'You have top pair, top kicker and a flush draw against a small bet.',
          },
          {
            id: 'call',
            label: 'Check-Call Only',
            feedback: 'Calling keeps bluffs in. Raising can get value immediately from weaker tens and draws.',
          },
          {
            id: 'checkraise',
            label: 'Check-Raise To 6.3BB',
            feedback: 'A raise to 6.3BB builds the pot against weaker pairs and draws while you can still improve against a set.',
          },
          {
            id: 'minraise',
            label: 'Raise To 3.6BB',
            feedback: 'The minimum raise lets many draws continue cheaply.',
          },
        ],
      },
      {
        name: 'Turn',
        potLabel: '18.1BB Pot',
        board: ['Ts', '6d', '2d', '8c'],
        prompt: 'The button calls your check-raise to 6.3BB. You act first on the eight of clubs.',
        optimalId: 'bet66',
        choices: [
          {
            id: 'checkfold',
            label: 'Check And Fold',
            feedback: 'Checking is possible, but planning to fold to any bet ignores your pair and draw.',
          },
          {
            id: 'bet66',
            label: 'Bet 66% Pot',
            feedback: 'Bet for value against weaker tens and draws. Nine-seven already makes a straight, so reassess if raised.',
          },
          {
            id: 'bet10',
            label: 'Bet 10% Pot',
            feedback: 'A tiny bet lets straight draws continue cheaply.',
          },
          {
            id: 'allin',
            label: 'Shove All-In 91.2BB',
            feedback: 'A shove risks over five times the pot and can drive out weaker tens.',
          },
        ],
      },
    ],
  },
  {
    id: 'daily-06',
    title: 'Pocket Jacks On A Wet Board',
    level: 'Beginner · Board Texture',
    preflopOpponents: ['BTN', 'SB', 'BB'],
    postflopOpponents: ['BB'],
    heroSeat: 'CO',
    stackLabel: '100BB Play-Credits',
    heroCards: ['Jh', 'Jc'],
    streets: [
      {
        name: 'Preflop',
        potLabel: '1.5BB Pot',
        board: [],
        prompt: 'Action folds to you in the Cutoff with Pocket Jacks. What is your move?',
        optimalId: 'raise',
        choices: [
          {
            id: 'fold',
            label: 'Fold',
            feedback: 'Jacks are strong facing only the button and blinds.',
          },
          {
            id: 'limp',
            label: 'Limp 1BB',
            feedback: 'A limp can let the big blind check with overcards to your pair.',
          },
          {
            id: 'raise',
            label: 'Raise To 2.5BB',
            feedback: 'Raise for value and make the remaining players pay to see a flop.',
          },
          {
            id: 'shove',
            label: 'Raise All-In 100BB',
            feedback: 'A shove can lose action from smaller pairs and weaker high cards.',
          },
        ],
      },
      {
        name: 'Flop',
        potLabel: '5.5BB Pot',
        board: ['9s', '8s', '3d'],
        prompt: 'Big Blind calls and checks on 9s-8s-3d. This board is very wet with flush and straight draws.',
        optimalId: 'bet66',
        choices: [
          {
            id: 'check',
            label: 'Check Back',
            feedback: 'Checking gives draws a free turn.',
          },
          {
            id: 'bet20',
            label: 'Bet 20% Pot',
            feedback: 'A fifth of the pot gives a flush draw a cheap call.',
          },
          {
            id: 'bet66',
            label: 'Bet 3.65BB',
            feedback: 'Betting about two-thirds of the pot charges draws and targets nines and eights.',
          },
          {
            id: 'allin',
            label: 'Shove All-In 97.5BB',
            feedback: 'A shove risks nearly eighteen pots and can push out one-pair hands.',
          },
        ],
      },
      {
        name: 'Turn',
        potLabel: '12.8BB Pot',
        board: ['9s', '8s', '3d', '2h'],
        prompt: 'The big blind calls your 3.65BB bet and checks the turn. How do you play your overpair?',
        optimalId: 'bet66',
        choices: [
          {
            id: 'bet66',
            label: 'Bet 66% Pot',
            feedback: 'The deuce misses most draws. A nine or a draw may call again.',
          },
          {
            id: 'bet15',
            label: 'Bet 15% Pot',
            feedback: 'A small bet offers draws a low price.',
          },
          {
            id: 'check',
            label: 'Check Back',
            feedback: 'Checking controls the pot but gives a free card to overcards and draws.',
          },
          {
            id: 'fold',
            label: 'Bet 125% Pot',
            feedback: 'An overbet risks pushing out pairs that would pay a smaller price.',
          },
        ],
      },
    ],
  },
  {
    id: 'daily-07',
    title: 'A Straight Draw And Implied Odds',
    level: 'Beginner · Pot Odds & Outs',
    preflopOpponents: ['UTG', 'SB', 'BB'],
    postflopOpponents: ['UTG'],
    heroSeat: 'BTN',
    stackLabel: '100BB Play-Credits',
    heroCards: ['Ts', '9s'],
    streets: [
      {
        name: 'Preflop',
        potLabel: '4BB Pot',
        board: [],
        prompt: 'UTG raises first-in to 2.5BB with 100BB stacks. You hold Ten-Nine of Spades on the Button.',
        optimalId: 'call',
        choices: [
          {
            id: 'fold',
            label: 'Fold',
            feedback: 'Folding is reasonable if the blinds often squeeze. Here you have position and deep stacks.',
          },
          {
            id: 'call',
            label: 'Call 2.5BB',
            feedback: 'A call can pay off if you make a disguised straight. Lower flushes can still lose to higher ones.',
          },
          {
            id: 'threebet',
            label: '3-Bet To 9BB',
            feedback: 'A three-bet increases the cost of playing against a strong early range.',
          },
          {
            id: 'shove',
            label: '3-Bet All-In 100BB',
            feedback: 'A shove risks 100BB to win a pot of 4BB with ten-high.',
          },
        ],
      },
      {
        name: 'Flop',
        potLabel: '8.7BB Pot',
        board: ['Jc', '8d', '2h'],
        prompt: 'UTG bets 2.2 big blinds into 6.5. Eight cards make your straight on the turn. You expect this opponent to pay one more bet when you hit. What is your plan?',
        optimalId: 'call',
        choices: [
          {
            id: 'fold',
            label: 'Fold',
            feedback: 'Eight of 47 unseen cards make a straight. The direct price alone favors folding, but the expected extra bet matters here.',
          },
          {
            id: 'call',
            label: 'Call 2.2BB',
            feedback: 'You need about 20% and hit the turn about 17% of the time. A call relies on getting paid when you hit.',
          },
          {
            id: 'minraise',
            label: 'Min-Raise To 4.4BB',
            feedback: 'A small raise risks a re-raise before you see the turn.',
          },
          {
            id: 'shove',
            label: 'Shove All-In 97.5BB',
            feedback: 'A shove risks 97.5BB into 8.7BB and can get called by strong made hands.',
          },
        ],
      },
      {
        name: 'Turn',
        potLabel: '18.2BB Pot',
        board: ['Jc', '8d', '2h', 'Qd'],
        prompt: 'The queen of diamonds gives you the nut straight. Under the gun bets 7.3BB into 10.9BB.',
        optimalId: 'raise',
        choices: [
          {
            id: 'fold',
            label: 'Fold',
            feedback: 'You have the best possible straight on an unpaired board with no flush possible yet.',
          },
          {
            id: 'call',
            label: 'Just Call 7.3BB',
            feedback: 'Calling keeps bluffs in but a third diamond could slow the action.',
          },
          {
            id: 'minraise',
            label: 'Min-Raise To 14.6BB',
            feedback: 'A minimum raise gives a set a relatively cheap chance to make a full house or quads.',
          },
          {
            id: 'raise',
            label: 'Raise To 22BB',
            feedback: 'Raise for value from sets, two pair and diamond draws while you hold the nuts.',
          },
        ],
      },
    ],
  },
  {
    id: 'daily-08',
    title: '3-Betting Pocket Kings In Position',
    level: 'Beginner · 3-Bet Pots',
    preflopOpponents: ['HJ', 'SB', 'BB'],
    postflopOpponents: ['HJ'],
    heroSeat: 'BTN',
    stackLabel: '100BB Play-Credits',
    heroCards: ['Kh', 'Kd'],
    streets: [
      {
        name: 'Preflop',
        potLabel: '4BB Pot',
        board: [],
        prompt: 'Action folds to the Hijack, who raises to 2.5BB, and action reaches you on the Button with Pocket Kings.',
        optimalId: 'threebet',
        choices: [
          {
            id: 'fold',
            label: 'Fold',
            feedback: 'Kings are ahead of nearly all opening hands.',
          },
          {
            id: 'call',
            label: 'Flat Call 2.5BB',
            feedback: 'Calling can disguise your hand but invites the blinds to join cheaply.',
          },
          {
            id: 'threebet',
            label: '3-Bet To 7.5BB',
            feedback: 'A raise to three times the opening size builds the pot in position.',
          },
          {
            id: 'shove',
            label: '3-Bet All-In 100BB',
            feedback: 'A shove can drive out medium pairs that would call a smaller raise.',
          },
        ],
      },
      {
        name: 'Flop',
        potLabel: '16.5BB Pot',
        board: ['Qs', '6c', '2s'],
        prompt: 'Hijack calls your 3-bet and checks Qs-6c-2s. You have an overpair in a low-SPR 3-bet pot.',
        optimalId: 'bet33',
        choices: [
          {
            id: 'check',
            label: 'Check Back',
            feedback: 'Checking gives a free card to spade draws and hands containing an ace.',
          },
          {
            id: 'bet33',
            label: 'Bet 5.5BB',
            feedback: 'One third of the pot can get called by queens, smaller pairs and flush draws.',
          },
          {
            id: 'bet100',
            label: 'Bet 100% Pot',
            feedback: 'A pot-sized bet may lose calls from jacks and tens.',
          },
          {
            id: 'overbet',
            label: 'Overbet 200% Pot',
            feedback: 'Twice the pot risks driving out weaker queens.',
          },
        ],
      },
      {
        name: 'River',
        potLabel: '42BB Pot',
        board: ['Qs', '6c', '2s', '9h', '4d'],
        prompt: 'The hijack called 5.5BB on the flop and 7.25BB on the turn. The river misses the spade draw. They check again.',
        optimalId: 'bet66',
        choices: [
          {
            id: 'check',
            label: 'Check Back',
            feedback: 'You beat queens and missed spade draws. Checking may miss value from top pair.',
          },
          {
            id: 'bet15',
            label: 'Bet 15% Pot',
            feedback: 'A small bet can attract thin calls but earns little from strong queens.',
          },
          {
            id: 'bet66',
            label: 'Bet 66% Pot',
            feedback: 'A two-thirds pot bet targets hands like ace-queen or king-queen. A set still beats you.',
          },
          {
            id: 'fold',
            label: 'Bet 150% Pot',
            feedback: 'A large overbet risks losing calls from one-pair hands.',
          },
        ],
      },
    ],
  },
  {
    id: 'daily-09',
    title: 'Two Pair Facing A Turn Shove',
    level: 'Intermediate · Big Laydowns',
    preflopOpponents: ['BTN', 'SB', 'BB'],
    postflopOpponents: ['BB'],
    heroSeat: 'CO',
    stackLabel: '100BB Play-Credits',
    heroCards: ['Ah', 'Qd'],
    streets: [
      {
        name: 'Preflop',
        potLabel: '1.5BB Pot',
        board: [],
        prompt: 'Action folds to you in the Cutoff with Ace-Queen offsuit.',
        optimalId: 'raise',
        choices: [
          {
            id: 'fold',
            label: 'Fold',
            feedback: 'Ace-queen is a strong open from the cutoff.',
          },
          {
            id: 'limp',
            label: 'Limp 1BB',
            feedback: 'A limp gives the blinds a cheap way to see the flop.',
          },
          {
            id: 'raise',
            label: 'Raise To 2.5BB',
            feedback: 'An open to 2.5BB gives weaker aces and queens room to call.',
          },
          {
            id: 'raise7',
            label: 'Raise To 7BB',
            feedback: 'A seven-blind open may drive out hands you dominate.',
          },
        ],
      },
      {
        name: 'Flop',
        potLabel: '5.5BB Pot',
        board: ['Qc', '7d', '4s'],
        prompt: 'A very tight, passive Big Blind calls and checks on Qc-7d-4s. You flop Top Pair Top Kicker.',
        optimalId: 'bet50',
        choices: [
          {
            id: 'check',
            label: 'Check Back',
            feedback: 'Checking can disguise your hand, but this opponent may pay with a weaker queen.',
          },
          {
            id: 'bet10',
            label: 'Bet 10% Pot',
            feedback: 'A small bet earns little against an opponent willing to call more with a pair.',
          },
          {
            id: 'bet50',
            label: 'Bet 50% Pot',
            feedback: 'A half-pot bet targets weaker queens and sevens.',
          },
          {
            id: 'overbet',
            label: 'Bet 180% Pot',
            feedback: 'An overbet can fold out the hands you want to keep in.',
          },
        ],
      },
      {
        name: 'Turn',
        potLabel: '111.25BB Pot',
        board: ['Qc', '7d', '4s', '4h'],
        prompt: 'The big blind calls the flop. On the paired turn you bet 5.5BB into 11BB. The tight, passive big blind check-raises all-in to 94.75BB. What do you do?',
        optimalId: 'fold',
        choices: [
          {
            id: 'call',
            label: 'Call 89.25BB',
            feedback: 'Calling would cost 89.25BB for a final pot of 200.5BB. You need about 44.5% equity against a range likely to be very strong.',
          },
          {
            id: 'fold',
            label: 'Fold',
            feedback: 'You have queens and fours. Against this passive opponent, a huge raise suggests trips or a full house often enough to fold.',
          },
          {
            id: 'payoff',
            label: 'Raise To 100BB',
            feedback: 'The last opponent is already all-in. You cannot raise again.',
          },
          {
            id: 'reraise',
            label: 'Check Back',
            feedback: 'You face a raise. Your choices are call or fold.',
          },
        ],
      },
    ],
  },
  {
    id: 'daily-10',
    title: 'Thin Value Against A Calling Station',
    level: 'Intermediate · Exploits',
    preflopOpponents: ['SB', 'BB'],
    postflopOpponents: ['BB'],
    heroSeat: 'BTN',
    stackLabel: '100BB Play-Credits',
    heroCards: ['Kd', 'Jd'],
    streets: [
      {
        name: 'Preflop',
        potLabel: '1.5BB Pot',
        board: [],
        prompt: 'Action folds to you on the Button with King-Jack suited. A loose Calling Station sits in the Big Blind.',
        optimalId: 'raise',
        choices: [
          {
            id: 'fold',
            label: 'Fold',
            feedback: 'King-jack suited plays well in position against a loose caller.',
          },
          {
            id: 'limp',
            label: 'Limp 1BB',
            feedback: 'Limping misses a chance to build a pot against weaker kings and jacks.',
          },
          {
            id: 'raise',
            label: 'Raise To 2.5BB',
            feedback: 'Open for value against a big blind who calls with many weaker hands.',
          },
          {
            id: 'shove',
            label: 'Raise All-In 100BB',
            feedback: 'A shove risks 100BB against a player who may still fold most weaker hands to that size.',
          },
        ],
      },
      {
        name: 'Flop',
        potLabel: '5.5BB Pot',
        board: ['Ks', '9c', '5h'],
        prompt: 'Calling Station calls and checks Ks-9c-5h rainbow. You hold Top Pair Good Kicker.',
        optimalId: 'bet50',
        choices: [
          {
            id: 'check',
            label: 'Check Back',
            feedback: 'A check misses a chance to earn chips from a nine or a weaker king.',
          },
          {
            id: 'bet10',
            label: 'Bet 10% Pot',
            feedback: 'A tiny bet earns little from a player willing to call half the pot.',
          },
          {
            id: 'bet50',
            label: 'Bet 50% Pot',
            feedback: 'Half the pot targets a wide range of weaker pairs.',
          },
          {
            id: 'fold',
            label: 'Bet 125% Pot',
            feedback: 'An overbet risks losing the calls you want from nines.',
          },
        ],
      },
      {
        name: 'River',
        potLabel: '24BB Pot',
        board: ['Ks', '9c', '5h', '3d', '2c'],
        prompt: 'The big blind called 2.75BB on the flop and 6.5BB on the turn. They check the river. How much might a weaker king pay?',
        optimalId: 'bet50',
        choices: [
          {
            id: 'check',
            label: 'Check Back',
            feedback: 'Checking avoids a raise but may miss one more call from a weaker king.',
          },
          {
            id: 'bet10',
            label: 'Bet 10% Pot',
            feedback: 'This player may pay more than a tenth of the pot with a nine.',
          },
          {
            id: 'bet50',
            label: 'Bet 50% Pot Thin Value',
            feedback: 'A half-pot bet can get paid by king-ten and weaker kings. Ace-four and six-four now make straights.',
          },
          {
            id: 'overbet',
            label: 'Bet 300% Pot',
            feedback: 'A triple-pot bet can push out even a frequent caller with a weak pair.',
          },
        ],
      },
    ],
  },
  {
    id: 'daily-11',
    title: 'Isolating Live Limpers With Pocket Aces',
    level: 'Beginner · Live Sizing',
    preflopOpponents: ['UTG', 'UTG+1', 'CO', 'BTN', 'SB', 'BB'],
    postflopOpponents: ['UTG'],
    heroSeat: 'HJ',
    stackLabel: '100BB Play-Credits',
    heroCards: ['As', 'Ad'],
    streets: [
      {
        name: 'Preflop',
        potLabel: '3.5BB Pot',
        board: [],
        prompt: 'Two early players, UTG and UTG+1, limp ahead of you. You look down at Pocket Aces in the Hijack.',
        optimalId: 'iso5',
        choices: [
          {
            id: 'limp',
            label: 'Limp Behind 1BB',
            feedback: 'A limp gives several players a cheap chance to outdraw your aces.',
          },
          {
            id: 'minraise',
            label: 'Min-Raise To 2BB',
            feedback: 'A minimum raise gives both limpers an inexpensive call.',
          },
          {
            id: 'iso5',
            label: 'Isolate To 5BB (3BB + 1BB Per Limper)',
            feedback: 'Start at three blinds and add one per limper. Five blinds can build the pot and narrow the field.',
          },
          {
            id: 'shove',
            label: 'Raise All-In 100BB',
            feedback: 'A shove may lose action from weaker pairs and high cards.',
          },
        ],
      },
      {
        name: 'Flop',
        potLabel: '12.5BB Pot',
        board: ['Td', '6h', '3c'],
        prompt: 'Only UTG calls and checks on Td-6h-3c. You hold an overpair of Aces.',
        optimalId: 'bet66',
        choices: [
          {
            id: 'check',
            label: 'Check Back',
            feedback: 'A check gives a free card to straight draws and smaller pairs.',
          },
          {
            id: 'bet15',
            label: 'Bet 15% Pot',
            feedback: 'A tiny bet charges very little to see another card.',
          },
          {
            id: 'bet66',
            label: 'Bet 66% Pot',
            feedback: 'Bet for value from tens, smaller pairs and straight draws.',
          },
          {
            id: 'allin',
            label: 'Shove All-In 95BB',
            feedback: 'A shove risks over seven pots and may lose calls from tens.',
          },
        ],
      },
      {
        name: 'Turn',
        potLabel: '29BB Pot',
        board: ['Td', '6h', '3c', 'Jd'],
        prompt: 'Opponent calls the flop and checks the Jd turn. How do you play?',
        optimalId: 'bet66',
        choices: [
          {
            id: 'bet66',
            label: 'Bet 66% Pot',
            feedback: 'A jack brings new draws. Bet for value while watching for two pair or a set.',
          },
          {
            id: 'bet15',
            label: 'Bet 15% Pot',
            feedback: 'A small bet lets diamond and straight draws continue cheaply.',
          },
          {
            id: 'check',
            label: 'Check Back',
            feedback: 'Checking can control the pot but lets draws see the river for free.',
          },
          {
            id: 'fold',
            label: 'Bet 150% Pot',
            feedback: 'A large overbet may push out one-pair hands.',
          },
        ],
      },
    ],
  },
  {
    id: 'daily-12',
    title: 'Fast-Playing Top Two Pair On Wet Felt',
    level: 'Beginner · Value & Protection',
    preflopOpponents: ['BB'],
    postflopOpponents: ['BB'],
    heroSeat: 'SB',
    stackLabel: '100BB Play-Credits',
    heroCards: ['Ac', 'Jc'],
    streets: [
      {
        name: 'Preflop',
        potLabel: '1.5BB Pot',
        board: [],
        prompt: 'Action folds all the way to you in the Small Blind with Ace-Jack of Clubs.',
        optimalId: 'raise',
        choices: [
          {
            id: 'fold',
            label: 'Fold',
            feedback: 'Ace-jack suited is strong against a single random hand.',
          },
          {
            id: 'complete',
            label: 'Complete 0.5BB',
            feedback: 'Completing lets the big blind check for free or raise.',
          },
          {
            id: 'raise',
            label: 'Raise To 3BB',
            feedback: 'A raise to three blinds charges the big blind more when you must act first after the flop.',
          },
          {
            id: 'shove',
            label: 'Raise All-In 100BB',
            feedback: 'A shove risks 100BB when many weaker hands could call a smaller raise.',
          },
        ],
      },
      {
        name: 'Flop',
        potLabel: '6BB Pot',
        board: ['Ah', 'Jd', '9d'],
        prompt: 'Big Blind calls. You smash Top Two Pair on Ah-Jd-9d with flush and straight draws everywhere.',
        optimalId: 'bet66',
        choices: [
          {
            id: 'check',
            label: 'Check To Trap',
            feedback: 'Checking risks giving a free card to diamonds or a straight draw.',
          },
          {
            id: 'bet15',
            label: 'Bet 15% Pot',
            feedback: 'A small bet gives draws an inexpensive turn.',
          },
          {
            id: 'bet66',
            label: 'Bet 4BB',
            feedback: 'Bet two-thirds of the pot to charge draws and get value from weaker aces.',
          },
          {
            id: 'allin',
            label: 'Shove All-In 97BB',
            feedback: 'An oversized shove can drive out weaker aces and jacks.',
          },
        ],
      },
      {
        name: 'Turn',
        potLabel: '14BB Pot',
        board: ['Ah', 'Jd', '9d', '5s'],
        prompt: 'Big Blind calls the flop, and the turn is a safe 5s brick.',
        optimalId: 'bet75',
        choices: [
          {
            id: 'check',
            label: 'Check For Pot Control',
            feedback: 'The five misses most draws. Checking may leave value behind.',
          },
          {
            id: 'bet75',
            label: 'Bet 75% Pot',
            feedback: 'A substantial bet targets weaker aces, lower two pair and draws.',
          },
          {
            id: 'bet10',
            label: 'Bet 10% Pot',
            feedback: 'A small bet lets draws see a cheap river.',
          },
          {
            id: 'allin',
            label: 'Shove All-In 93BB',
            feedback: 'Shoving over six pots is likely to narrow the calling range sharply.',
          },
        ],
      },
    ],
  },
  {
    id: 'daily-13',
    title: 'Multiway Discipline & Delayed Value',
    level: 'Intermediate · Multiway Pots',
    preflopOpponents: ['BTN', 'SB', 'BB'],
    postflopOpponents: ['BTN', 'BB'],
    heroSeat: 'CO',
    stackLabel: '100BB Play-Credits',
    heroCards: ['Ks', 'Qh'],
    streets: [
      {
        name: 'Preflop',
        potLabel: '1.5BB Pot',
        board: [],
        prompt: 'Action folds to you in the Cutoff with King-Queen offsuit.',
        optimalId: 'raise',
        choices: [
          {
            id: 'fold',
            label: 'Fold',
            feedback: 'King-queen offsuit is strong enough to open from the cutoff in this example.',
          },
          {
            id: 'limp',
            label: 'Limp 1BB',
            feedback: 'A limp lets the big blind check for free.',
          },
          {
            id: 'raise',
            label: 'Raise To 2.5BB',
            feedback: 'Open to pressure the remaining players and get calls from weaker high cards.',
          },
          {
            id: 'shove',
            label: 'Raise All-In 100BB',
            feedback: 'A shove risks a deep stack with a hand that can be dominated when called.',
          },
        ],
      },
      {
        name: 'Flop',
        potLabel: '8BB Pot',
        board: ['8d', '7d', '5c'],
        prompt: 'BOTH Button and Big Blind call! BB checks on a low, wet 8d-7d-5c board where you missed completely.',
        optimalId: 'check',
        choices: [
          {
            id: 'bet75',
            label: 'Bet 75% Pot Bluff',
            feedback: 'Bluffing through two ranges on a connected board is difficult.',
          },
          {
            id: 'bet33',
            label: 'Bet 33% Pot C-Bet',
            feedback: 'A small bet offers an attractive price to pairs and draws.',
          },
          {
            id: 'check',
            label: 'Check (Multiway Discipline)',
            feedback: 'Check and see what the button does. You get a free turn only if the button checks behind.',
          },
          {
            id: 'overbet',
            label: 'Overbet 150% Pot Bluff',
            feedback: 'An overbet risks a lot against two players who can already have a straight.',
          },
        ],
      },
      {
        name: 'Turn',
        potLabel: '8BB Pot',
        board: ['8d', '7d', '5c', 'Kh'],
        prompt: 'The button checked behind. The big blind checks the turn. You now have top pair with a queen kicker and the button is still to act.',
        optimalId: 'bet50',
        choices: [
          {
            id: 'check',
            label: 'Check',
            feedback: 'Checking can keep the pot small but gives the button the chance to check behind.',
          },
          {
            id: 'bet50',
            label: 'Bet 50% Pot',
            feedback: 'A half-pot bet targets weaker kings, eights and diamond draws. A straight is still possible.',
          },
          {
            id: 'overbet',
            label: 'Overbet 150% Pot',
            feedback: 'An overbet may lose calls from pairs you beat.',
          },
          {
            id: 'fold',
            label: 'Bet 10% Pot',
            feedback: 'A tenth of the pot gives draws an inexpensive river.',
          },
        ],
      },
    ],
  },
  {
    id: 'daily-14',
    title: 'Tournament Three-Bet And Turn Shove',
    level: 'Intermediate · MTT Stack Depth',
    preflopOpponents: ['CO', 'SB', 'BB'],
    postflopOpponents: ['CO'],
    heroSeat: 'BTN',
    stackLabel: '25BB Play-Credits (MTT)',
    heroCards: ['Ah', 'Ks'],
    streets: [
      {
        name: 'Preflop',
        potLabel: '4.5BB Pot',
        board: [],
        prompt: 'Blinds and antes total 2.3BB. With 25BB effective after antes and no immediate payout jump, everyone folds to the cutoff, who raises to 2.2BB. You have ace-king offsuit on the button.',
        optimalId: 'threebet',
        choices: [
          {
            id: 'fold',
            label: 'Fold',
            feedback: 'Ace-king is strong against a cutoff open at this depth.',
          },
          {
            id: 'call',
            label: 'Flat Call 2.2BB',
            feedback: 'Calling lets the blinds come along cheaply or squeeze.',
          },
          {
            id: 'minthreebet',
            label: 'Min-3-Bet To 3.4BB',
            feedback: 'A raise to 3.4BB is legal but gives the opener an attractive price.',
          },
          {
            id: 'threebet',
            label: '3-Bet To 6.5BB',
            feedback: 'A raise to 6.5BB builds a pot in position and leaves 18.5BB if called.',
          },
        ],
      },
      {
        name: 'Flop',
        potLabel: '15.3BB Pot',
        board: ['Ad', '9c', '4s'],
        prompt: 'The cutoff calls your raise to 6.5BB and checks. You each have 18.5BB left. How do you play top pair with top kicker?',
        optimalId: 'bet25',
        choices: [
          {
            id: 'check',
            label: 'Check Back',
            feedback: 'Checking keeps bluffs in but gives smaller pairs a free card.',
          },
          {
            id: 'bet25',
            label: 'Bet 4BB',
            feedback: 'Four blinds is about a quarter of the pot. Weaker aces and nines can continue.',
          },
          {
            id: 'allin',
            label: 'Bet All-In (18.5BB)',
            feedback: 'Shoving may lose the calls you want from nines and smaller pairs.',
          },
          {
            id: 'fold',
            label: 'Bet 12BB',
            feedback: 'A large bet leaves little behind and puts pressure on weaker pairs.',
          },
        ],
      },
      {
        name: 'Turn',
        potLabel: '23.3BB Pot',
        board: ['Ad', '9c', '4s', '2d'],
        prompt: 'The cutoff calls 4BB and checks the turn. You each have 14.5BB left, about 62% of the pot.',
        optimalId: 'jam',
        choices: [
          {
            id: 'check',
            label: 'Check Back',
            feedback: 'Checking may give a weaker pair a free chance to improve.',
          },
          {
            id: 'jam',
            label: 'Bet All-In (14.5BB)',
            feedback: 'A shove for less than the pot can get called by weaker aces. Sets and two pair beat you.',
          },
          {
            id: 'bet6',
            label: 'Bet 6BB (Leave 8.5BB Behind)',
            feedback: 'Six blinds leaves 8.5BB behind if called and a pot of 35.3BB.',
          },
          {
            id: 'minbet',
            label: 'Bet 2BB',
            feedback: 'A small bet gives weaker hands a cheap river and leaves much of your stack unbet.',
          },
        ],
      },
    ],
  },
]);

function getChicagoDateKey(nowMs = Date.now()) {
  try {
    const formatted = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Chicago',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(nowMs));
    if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) return formatted;
  } catch {
    // Fallback to UTC ISO slice if Intl timeZone is unavailable
  }
  return new Date(nowMs).toISOString().slice(0, 10);
}

function getChicagoDayContext(nowMs = Date.now()) {
  const dateKey = getChicagoDateKey(nowMs);
  const [year, month, day] = dateKey.split('-').map((n) => Number(n));
  const dayNumber =
    Number.isFinite(year) && Number.isFinite(month) && Number.isFinite(day)
      ? Math.floor(Date.UTC(year, month - 1, day) / 86400000)
      : Math.floor(nowMs / 86400000);
  const handIndex = ((dayNumber % DAILY_HANDS.length) + DAILY_HANDS.length) % DAILY_HANDS.length;
  const puzzleNumber = Math.max(1, dayNumber - PUZZLE_EPOCH_OFFSET);
  return { dayNumber, dateKey, handIndex, puzzleNumber };
}

function loadSavedDailyMap() {
  const raw = safeGetItem(DAILY_HAND_STORAGE_KEY);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function saveDailyEntry(dateKey, entry) {
  const map = loadSavedDailyMap();
  const next = { ...map, [dateKey]: entry };
  // Keep only most recent 30 UTC days
  const keys = Object.keys(next).sort().slice(-30);
  const trimmed = {};
  for (const k of keys) trimmed[k] = next[k];
  safeSetItem(DAILY_HAND_STORAGE_KEY, JSON.stringify(trimmed));
}

export default function AcademyDailyHandCard() {
  const [prefs] = useAcademyPrefs();
  const arenaTheme = useClubArenaTableTheme();
  const [dayCtx, setDayCtx] = useState(() => getChicagoDayContext());
  const [streetIdx, setStreetIdx] = useState(0);
  const [picks, setPicks] = useState([null, null, null]);
  const [isReplay, setIsReplay] = useState(false);
  const [copiedGrid, setCopiedGrid] = useState(false);
  const [shareMethod, setShareMethod] = useState('clipboard');
  const [copyNotice, setCopyNotice] = useState('');

  const hand = DAILY_HANDS[dayCtx.handIndex] || DAILY_HANDS[0];

  useEffect(() => {
    const freshCtx = getChicagoDayContext();
    setDayCtx(freshCtx);
    const savedMap = loadSavedDailyMap();
    const todaySaved = savedMap[freshCtx.dateKey];
    if (
      todaySaved &&
      todaySaved.handId === (DAILY_HANDS[freshCtx.handIndex]?.id || '') &&
      Array.isArray(todaySaved.picks) &&
      todaySaved.picks.length === 3 &&
      todaySaved.picks.every((p) => typeof p === 'string')
    ) {
      setPicks(todaySaved.picks);
      setStreetIdx(2);
    }
  }, []);

  const streetResults = useMemo(
    () =>
      hand.streets.map((street, idx) => {
        const picked = picks[idx];
        if (!picked) return null;
        return picked === street.optimalId;
      }),
    [hand, picks]
  );

  const allSolved = streetResults.every((r) => r !== null);
  const optimalCount = streetResults.filter(Boolean).length;
  const activeStreet = hand.streets[streetIdx] || hand.streets[0];
  const activePick = picks[streetIdx];
  const activeChoiceObj = activeStreet.choices.find((c) => c.id === activePick) || null;
  const isCurrentOptimal = activePick !== null && activePick === activeStreet.optimalId;

  function handleChoose(choiceId) {
    if (picks[streetIdx] !== null) return;
    const nextPicks = [...picks];
    nextPicks[streetIdx] = choiceId;
    setPicks(nextPicks);

    if (nextPicks.every((p) => p !== null)) {
      const score = hand.streets.filter((st, idx) => nextPicks[idx] === st.optimalId).length;
      if (!isReplay) {
        saveDailyEntry(dayCtx.dateKey, {
          handId: hand.id,
          puzzleNumber: dayCtx.puzzleNumber,
          picks: nextPicks,
          optimalCount: score,
          completedAt: new Date().toISOString(),
        });
        recordGuestDailyHand(dayCtx.dateKey);
      }
    }
  }

  function handleNextStreet() {
    if (streetIdx < 2) {
      setStreetIdx((prev) => prev + 1);
    }
  }

  function handlePracticeReplay() {
    setIsReplay(true);
    setPicks([null, null, null]);
    setStreetIdx(0);
    setCopiedGrid(false);
    setCopyNotice('');
  }

  const shareGridText = useMemo(() => {
    const squares = streetResults.map((ok) => (ok ? '🟩' : '🟧')).join('');
    return `Smarter.Poker Daily Hand #${dayCtx.puzzleNumber} (${dayCtx.dateKey}) - ${optimalCount}/3 Coach Picks Matched ${squares} Play Free: https://smarter.poker/hub/training/academy`;
  }, [dayCtx.puzzleNumber, dayCtx.dateKey, optimalCount, streetResults]);

  async function handleCopyShareGrid() {
    const result = await shareOrCopy({
      title: `Smarter.Poker Daily Hand #${dayCtx.puzzleNumber}`,
      text: shareGridText,
      url: 'https://smarter.poker/hub/training/academy',
    });
    if (result?.cancelled) {
      return;
    }
    if (result?.ok) {
      setShareMethod(result.method || 'clipboard');
      setCopiedGrid(true);
      setCopyNotice('');
      setTimeout(() => setCopiedGrid(false), 2600);
    } else {
      setCopiedGrid(false);
      setCopyNotice('Copy Failed - Select Result Grid Manually');
      setTimeout(() => setCopyNotice(''), 4000);
    }
  }

  return (
    <section
      aria-labelledby="daily-hand-card-heading"
      style={{
        padding: 20,
        borderRadius: 8,
        background:
          'linear-gradient(135deg, rgba(0, 212, 255, 0.12) 0%, rgba(11, 18, 32, 0.96) 52%, rgba(74, 222, 128, 0.1) 100%)',
        border: '1px solid rgba(0, 212, 255, 0.36)',
        display: 'grid',
        gap: 14,
      }}
    >
      <AcademySpotHelp href="/hub/poker-academy" label={hand.title + ' · ' + activeStreet.name} excerpt={`Your cards: ${hand.heroCards.join(' ')} · Board: ${activeStreet.board.join(' ') || 'none'} · ${activeStreet.potLabel}\n${activeStreet.prompt}`} />
      {/* Header Row */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: 10,
        }}
      >
        <div style={{ display: 'grid', gap: 4 }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12,
              fontWeight: 800,
              color: '#00D4FF',
              textTransform: 'uppercase',
            }}
          >
            <Calendar size={14} aria-hidden="true" />
            <span>
              Daily Academy Hand #{dayCtx.puzzleNumber} · {dayCtx.dateKey} CT · {hand.level}
            </span>
          </div>
          <h2
            id="daily-hand-card-heading"
            style={{ margin: 0, fontSize: 19, fontWeight: 900, color: '#F8FAFC' }}
          >
            {hand.title}
          </h2>
        </div>

        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '5px 10px',
            borderRadius: 6,
            background: '#06101F',
            border: '1px solid rgba(56, 189, 248, 0.32)',
            fontSize: 12,
            fontWeight: 800,
            color: '#BAE6FD',
          }}
        >
          <Sparkles size={13} color="#00D4FF" aria-hidden="true" />
          <span>Each Decision Follows The Sample Line. Other Plays Can Work.</span>
        </div>
      </div>

      {/* 3-Street Progress Pills */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {hand.streets.map((st, idx) => {
            const res = streetResults[idx];
            const isActive = idx === streetIdx;
            const canJump = idx <= streetIdx || picks[idx] !== null;
            return (
              <button
                key={st.name}
                type="button"
                disabled={!canJump}
                onClick={() => canJump && setStreetIdx(idx)}
                style={{
                  minHeight: 44,
                  padding: '0 12px',
                  borderRadius: 6,
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: canJump ? 'pointer' : 'default',
                  border:
                    res === true
                      ? '1px solid #4ADE80'
                      : res === false
                        ? '1px solid #F87171'
                        : isActive
                          ? '1px solid #00D4FF'
                          : '1px solid rgba(148, 163, 184, 0.24)',
                  background:
                    res === true
                      ? 'rgba(74, 222, 128, 0.16)'
                      : res === false
                        ? 'rgba(248, 113, 113, 0.16)'
                        : isActive
                          ? 'rgba(0, 212, 255, 0.18)'
                          : '#06101F',
                  color:
                    res === true
                      ? '#86EFAC'
                      : res === false
                        ? '#FCA5A5'
                        : isActive
                          ? '#BAE6FD'
                          : '#94A3B8',
                }}
              >
                Decision {idx + 1}: {st.name}
              </button>
            );
          })}
        </div>

        <span style={{ fontSize: 12.5, fontWeight: 700, color: '#CBD5E1' }}>
          Seat: <strong style={{ color: '#00D4FF' }}>{hand.heroSeat}</strong> · Starting Stack {hand.stackLabel}
        </span>
      </div>

      <div style={{ display: 'grid', gap: 14, minWidth: 0 }}>
        <AcademyHandDiagram hero={hand.heroCards} heroPosition={hand.heroSeat}
          board={activeStreet.board} acting theme={arenaTheme}
          fourColorDeck={prefs.fourColorDeck} colorBlindDeck={prefs.colorBlindDeck}
          opponents={activeStreet.board.length ? hand.postflopOpponents : hand.preflopOpponents} />
        <strong>{activeStreet.potLabel}</strong>

        <p style={{ margin: 0, fontSize: 14.5, fontWeight: 600, color: '#F8FAFC', lineHeight: 1.55 }}>
          {activeStreet.prompt}
        </p>

        {/* Street action buttons */}
        <div role="group" aria-label="Daily Hand Answers"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
            gap: 10,
          }}
        >
          {activeStreet.choices.map((choice) => {
            const isPicked = activePick === choice.id;
            const isOptimalChoice = choice.id === activeStreet.optimalId;
            const revealed = activePick !== null;
            return (
              <button
                key={choice.id}
                type="button"
                disabled={revealed}
                onClick={() => handleChoose(choice.id)}
                style={{
                  minHeight: 46,
                  padding: '10px 14px',
                  borderRadius: 6,
                  fontSize: 13.5,
                  fontWeight: 800,
                  cursor: revealed ? 'default' : 'pointer',
                  border:
                    revealed && isOptimalChoice
                      ? '1px solid #4ADE80'
                      : isPicked && !isOptimalChoice
                        ? '1px solid #F87171'
                        : '1px solid rgba(0, 212, 255, 0.34)',
                  background:
                    revealed && isOptimalChoice
                      ? 'rgba(74, 222, 128, 0.18)'
                      : isPicked && !isOptimalChoice
                        ? 'rgba(248, 113, 113, 0.18)'
                        : 'rgba(0, 212, 255, 0.08)',
                  color: '#F8FAFC',
                }}
              >
                {choice.label}
              </button>
            );
          })}
        </div>

        {/* Instant Plain-English Coach Explanation */}
        {activeChoiceObj && (
          <div
            style={{
              padding: 14,
              borderRadius: 6,
              background: isCurrentOptimal
                ? 'rgba(74, 222, 128, 0.12)'
                : 'rgba(248, 113, 113, 0.12)',
              border: isCurrentOptimal
                ? '1px solid rgba(74, 222, 128, 0.38)'
                : '1px solid rgba(248, 113, 113, 0.38)',
              display: 'grid',
              gap: 8,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 14,
                fontWeight: 800,
                color: isCurrentOptimal ? '#86EFAC' : '#FCA5A5',
              }}
            >
              {isCurrentOptimal ? (
                <CheckCircle2 size={17} aria-hidden="true" />
              ) : (
                <XCircle size={17} aria-hidden="true" />
              )}
              <span>
                {isCurrentOptimal
                  ? `Coach’s Pick · ${activeStreet.name}`
                  : `Coach Tip - Suggested Line: ${activeStreet.choices.find((c) => c.id === activeStreet.optimalId)?.label}`}
              </span>
            </div>
            <p style={{ margin: 0, fontSize: 13.5, color: '#E2E8F0', lineHeight: 1.55 }}>
              <InlineLingoHighlighter text={activeChoiceObj.feedback} />
            </p>
            {streetIdx < 2 && (
              <div>
                <button
                  type="button"
                  onClick={handleNextStreet}
                  style={{
                    minHeight: 44,
                    padding: '0 16px',
                    borderRadius: 6,
                    border: 'none',
                    background: '#00D4FF',
                    color: '#06101F',
                    fontWeight: 800,
                    fontSize: 13,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <span>Continue To {hand.streets[streetIdx + 1]?.name}</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Final 3-Street Scorecard & Share Grid */}
      {allSolved && (
        <div
          style={{
            padding: 16,
            borderRadius: 6,
            background: '#06101F',
            border: '1px solid rgba(74, 222, 128, 0.42)',
            display: 'grid',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Trophy size={22} color="#4ADE80" aria-hidden="true" />
              <div>
                <div style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase' }}>
                  Daily Hand #{dayCtx.puzzleNumber} Complete · {dayCtx.dateKey}
                </div>
                <strong style={{ fontSize: 18, fontWeight: 900, color: '#F8FAFC' }}>
                  {optimalCount}/3 Coach Picks Matched
                </strong>
              </div>
            </div>

            <div style={{ fontSize: 22, letterSpacing: 4 }} aria-label={`Result grid ${optimalCount} of 3`}>
              {streetResults.map((ok) => (ok ? '🟩' : '🟧')).join('')}
            </div>
          </div>

          <div
            style={{
              padding: '10px 12px',
              borderRadius: 6,
              background: '#0B1220',
              border: '1px solid rgba(148, 163, 184, 0.2)',
              fontSize: 12.5,
              color: '#CBD5E1',
              fontVariantNumeric: 'tabular-nums',
              wordBreak: 'break-word',
            }}
          >
            {shareGridText}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <button
              type="button"
              onClick={handleCopyShareGrid}
              style={{
                minHeight: 44,
                padding: '0 16px',
                borderRadius: 6,
                border: 'none',
                background: '#00D4FF',
                color: '#06101F',
                fontWeight: 800,
                fontSize: 13.5,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
              }}
            >
              {copiedGrid ? <Copy size={15} aria-hidden="true" /> : <Share2 size={15} aria-hidden="true" />}
              <span>
                {copiedGrid
                  ? shareMethod === 'native'
                    ? 'Result Grid Shared!'
                    : 'Result Grid Copied!'
                  : 'Copy Shareable Result Grid'}
              </span>
            </button>

            <button
              type="button"
              onClick={handlePracticeReplay}
              style={{
                minHeight: 44,
                padding: '0 14px',
                borderRadius: 6,
                border: '1px solid rgba(148, 163, 184, 0.3)',
                background: 'rgba(255, 255, 255, 0.04)',
                color: '#E2E8F0',
                fontWeight: 700,
                fontSize: 13,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <RefreshCw size={14} aria-hidden="true" />
              <span>Practice Replay</span>
            </button>
          </div>
          {copyNotice && (
            <div role="status" style={{ fontSize: 12.5, fontWeight: 700, color: '#FCA5A5' }}>
              {copyNotice}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
