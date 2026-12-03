/**
 * AcademyDailyHandCard.jsx
 * ===========================================================================
 * Self-contained "Daily Academy Hand Of The Day" interactive 3-street puzzle
 * for /hub/training/academy.
 *
 * - 14 curated beginner-to-intermediate 3-street Texas Hold'em hands selected
 *   deterministically by UTC calendar day so every player worldwide faces the
 *   exact same daily puzzle #N.
 * - Renders Hero and Board cards via getSuitPalette(suit, prefs.fourColorDeck, false).
 * - Persists today's solved grid in localStorage (`sp_academy_daily_hand_v1`,
 *   keyed by UTC YYYY-MM-DD) and records guest continuity via recordGuestDailyHand.
 * - 1-click Wordle-style shareable result grid copier.
 * - Zero external API calls, works signed-out or signed-in, play-credit only.
 * ===========================================================================
 */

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
  getSuitPalette,
  recordGuestDailyHand,
  safeGetItem,
  safeSetItem,
  useAcademyPrefs,
} from '../../../lib/academy/academyPrefs';
import { useClubArenaTableTheme } from '../../../lib/academy/useClubArenaTableTheme';
import InlineLingoHighlighter from './InlineLingoHighlighter';

const DAILY_HAND_STORAGE_KEY = 'sp_academy_daily_hand_v1';
const PUZZLE_EPOCH_OFFSET = 20747; // 2026-12-02 UTC => Daily Hand #42

export const DAILY_HANDS = Object.freeze([
  {
    id: 'daily-01',
    title: 'Top Pair Top Kicker Value Plan',
    level: 'Beginner · Value Betting',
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
            feedback: 'Ace-King is a top-3% premium starting hand. Folding from the Button gives away huge long-term value.',
          },
          {
            id: 'limp',
            label: 'Limp 1BB',
            feedback: 'Open-limping lets the blinds see a free or cheap flop and shrinks the pot when you hold a monster.',
          },
          {
            id: 'raise',
            label: 'Raise 2.5BB',
            feedback: 'Clean open! Raising first in builds the pot in position and forces weaker hands to pay or fold.',
          },
          {
            id: 'shove',
            label: 'Raise All-In 100BB',
            feedback: 'Shoving 100BB preflop folds out all weaker hands you dominate and only gets called by Aces, Kings, or flips.',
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
            feedback: 'You hold Top Pair Top Kicker on a dry board. Checking misses easy value from worse Kings and pairs of Eights.',
          },
          {
            id: 'bet33',
            label: 'Bet 33% Pot',
            feedback: 'Optimal! A small 1/3-pot c-bet fits dry high-card boards and gets called wide by Kx, 8x, and pocket pairs.',
          },
          {
            id: 'bet75',
            label: 'Bet 75% Pot',
            feedback: 'A large 3/4-pot bet works better on wet draw-heavy boards. On dry K-8-3, a smaller bet keeps more worse pairs calling.',
          },
          {
            id: 'overbet',
            label: 'Overbet 150% Pot',
            feedback: 'Overbetting this dry flop folds out the exact medium hands (like K9 or 87) you want calling you.',
          },
        ],
      },
      {
        name: 'Turn',
        potLabel: '9.1BB Pot',
        board: ['Kd', '8h', '3s', '4c'],
        prompt: 'Big Blind calls the flop and checks the clean 4c turn. What is your plan?',
        optimalId: 'bet66',
        choices: [
          {
            id: 'check',
            label: 'Check Back',
            feedback: 'The 4c is a safe brick. Slowing down now leaves a full street of value on the table.',
          },
          {
            id: 'bet66',
            label: 'Bet 66% Pot',
            feedback: 'Textbook second barrel! Sizing up to 2/3 pot builds a big pot against worse Kings and stubborn pairs.',
          },
          {
            id: 'minbet',
            label: 'Bet 10% Pot',
            feedback: 'A tiny 10% bet barely builds the pot when your Top Pair Top Kicker dominates your opponent calling range.',
          },
          {
            id: 'overbet',
            label: 'Overbet 150% Pot',
            feedback: 'An oversized 150% turn bet scares away medium Kings and Eights that happily call a standard 2/3-pot barrel.',
          },
        ],
      },
    ],
  },
  {
    id: 'daily-02',
    title: 'Nut Flush Draw Semi-Bluff',
    level: 'Beginner · Semi-Bluffing',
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
            feedback: 'AJs is way too strong to fold from the Cutoff - it makes top pairs and nut flushes.',
          },
          {
            id: 'limp',
            label: 'Limp 1BB',
            feedback: 'Limping invites multiway pots out of initiative. Always open-raise strong suited broadways.',
          },
          {
            id: 'raise',
            label: 'Raise 2.5BB',
            feedback: 'Spot on! Raising 2.5BB seizes initiative and sets up profitable postflop c-bets.',
          },
          {
            id: 'raise6',
            label: 'Raise 6BB',
            feedback: 'Opening to 6BB risks too many chips preflop and folds out weaker dominated Aces and Jacks you want calling.',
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
            feedback: 'Checking back realizes equity, but you miss fold equity and fail to build a pot for when you hit the nut flush.',
          },
          {
            id: 'bet50',
            label: 'Bet 50% Pot',
            feedback: 'Great semi-bluff! You can win right now with folds or hit 9 nut flush outs plus 6 overcard outs.',
          },
          {
            id: 'allin',
            label: 'Shove All-In 97BB',
            feedback: 'Jamming nearly 18x the pot folds out bluffs and weak pairs while isolating yourself against sets and two pairs.',
          },
          {
            id: 'fold',
            label: 'Open Fold',
            feedback: 'Never fold the Nut Flush Draw - you hold roughly 45%+ equity even against a pair of Nines.',
          },
        ],
      },
      {
        name: 'Turn',
        potLabel: '11BB Pot',
        board: ['9h', '6h', '2c', 'Kh'],
        prompt: 'Big Blind calls the flop, and the King of Hearts completes your unbeatable Nut Flush. BB checks.',
        optimalId: 'bet75',
        choices: [
          {
            id: 'check',
            label: 'Check To Trap',
            feedback: 'Slow-playing on a 3-heart board risks killing action if a 4th heart lands on the river.',
          },
          {
            id: 'bet75',
            label: 'Bet 75% Pot',
            feedback: 'Strong value bet! Charge Kings, two pairs, sets, and smaller flushes immediately while they still love their hand.',
          },
          {
            id: 'bet10',
            label: 'Bet 10% Pot',
            feedback: 'Betting tiny wastes your Nut Flush. Build a healthy pot now so you can value bet the river cleanly.',
          },
          {
            id: 'allin',
            label: 'Shove All-In 94BB',
            feedback: 'Shoving over 8x the pot folds out Kings, two pairs, and smaller flushes that would happily call a 75% value bet.',
          },
        ],
      },
    ],
  },
  {
    id: 'daily-03',
    title: 'Pocket Queens On An Ace-High Board',
    level: 'Beginner · Pot Control',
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
            feedback: 'Pocket Queens is the 3rd strongest starting hand in Holdem - always play it for value.',
          },
          {
            id: 'limp',
            label: 'Limp 1BB',
            feedback: 'Slow-playing Pocket Queens preflop lets random Aces and suited connectors see a cheap flop.',
          },
          {
            id: 'raise',
            label: 'Raise 2.5BB',
            feedback: 'Standard value open! Build the pot with a premium pair and thin the field.',
          },
          {
            id: 'shove',
            label: 'Raise All-In 100BB',
            feedback: 'Shoving 100BB preflop folds out weaker pairs and broadways while getting snapped mostly by Aces and Kings.',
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
            feedback: 'Smart pot control! Queens now have medium showdown value - checking keeps the pot manageable when an Ace is out.',
          },
          {
            id: 'bet33',
            label: 'Bet 33% Pot',
            feedback: 'Even a small c-bet out of position bloats the pot against Button Aces and risks getting floated or raised.',
          },
          {
            id: 'bet75',
            label: 'Bet 75% Pot',
            feedback: 'Betting huge on an Ace-high board folds out worse hands (like JJ/TT/7x) and gets called mostly by Aces.',
          },
          {
            id: 'allin',
            label: 'Shove All-In',
            feedback: 'Jamming 97BB into a 6.5BB pot only gets called by Aces and sets that crush you.',
          },
        ],
      },
      {
        name: 'Turn',
        potLabel: '6.5BB Pot',
        board: ['Ac', '7s', '2d', '5h'],
        prompt: 'Button checks back the flop. You check the 5h turn and Button bets 50% pot (3.2BB). What now?',
        optimalId: 'call',
        choices: [
          {
            id: 'fold',
            label: 'Fold',
            feedback: 'Too tight! After checking back the flop, Button can bet 7x, pocket pairs, or straight draws on the turn.',
          },
          {
            id: 'call',
            label: 'Call 3.2BB',
            feedback: 'Disciplined call! Your Pocket Queens are an ideal bluff-catcher after Button checked back the flop.',
          },
          {
            id: 'raise',
            label: 'Check-Raise 3.5x',
            feedback: 'Raising turns a strong bluff-catcher into a bluff - worse hands fold and Aces still call.',
          },
          {
            id: 'allin',
            label: 'Check-Raise All-In',
            feedback: 'Jamming 97BB over a 3.2BB turn bet folds out every bluff and weaker pair while losing stacks to slow-played Aces.',
          },
        ],
      },
    ],
  },
  {
    id: 'daily-04',
    title: 'Set-Mining Pocket Sevens In Position',
    level: 'Beginner · Implied Odds',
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
            feedback: 'With 100BB deep stacks in position, Pocket Sevens have great implied odds to flop a hidden set.',
          },
          {
            id: 'call',
            label: 'Call 2.5BB',
            feedback: 'Great call! You have position, deep stacks, and strong implied odds when you flop Three of a Kind.',
          },
          {
            id: 'threebet',
            label: '3-Bet To 7.5BB',
            feedback: '3-betting Pocket Sevens turns a smooth set-mining hand into a bloated pot where overcards make postflop tough.',
          },
          {
            id: 'shove',
            label: '3-Bet All-In 100BB',
            feedback: 'Shoving 100BB risks your whole stack against better pairs (88-AA) that snap-call you.',
          },
        ],
      },
      {
        name: 'Flop',
        potLabel: '6.5BB Pot',
        board: ['Js', '7h', '4s'],
        prompt: 'Boom! You flop a Set of Sevens on a wet J-7-4 two-spade board. Cutoff c-bets 33% pot.',
        optimalId: 'raise',
        choices: [
          {
            id: 'fold',
            label: 'Fold',
            feedback: 'You flopped a monster Set of Sevens! Never fold Three of a Kind here.',
          },
          {
            id: 'call',
            label: 'Flat Call Only',
            feedback: 'Slow-playing on a two-spade board lets flush draws see cheap turns and misses huge value from top pairs.',
          },
          {
            id: 'raise',
            label: 'Raise To 3x',
            feedback: 'Fast-play your monsters! Raising builds the pot now against Jx, overpairs, and spade draws.',
          },
          {
            id: 'allin',
            label: 'Shove All-In 97BB',
            feedback: 'Over-shoving nearly 15x the pot folds out the exact Jacks and medium draws you want continuing against your set.',
          },
        ],
      },
      {
        name: 'River',
        potLabel: '28BB Pot',
        board: ['Js', '7h', '4s', '2c', '9d'],
        prompt: 'Cutoff called your flop raise, checked the 2c turn (you bet, they called), and checks the clean 9d river.',
        optimalId: 'bet75',
        choices: [
          {
            id: 'check',
            label: 'Check Back',
            feedback: 'The flush missed and you hold a monster set. Checking back leaves massive river value behind.',
          },
          {
            id: 'bet75',
            label: 'Bet 75% Pot',
            feedback: 'Textbook value extraction! AJ, KJ, QQ, KK, and AA will pay off a strong river value bet.',
          },
          {
            id: 'bet10',
            label: 'Bet 10% Pot',
            feedback: 'A tiny 10% river bet leaves easy chips on the table when opponent already called two streets.',
          },
          {
            id: 'overbet',
            label: 'Overbet 200% Pot',
            feedback: 'A massive 200% overbet can scare off one-pair hands like AJ and KJ that readily pay a 75% value sizing.',
          },
        ],
      },
    ],
  },
  {
    id: 'daily-05',
    title: 'Big Blind Combo-Draw Check-Raise',
    level: 'Intermediate · BB Defense',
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
            feedback: 'Never fold Ace-Ten suited in the Big Blind facing a Button open - you already have 1BB invested and close the action.',
          },
          {
            id: 'call',
            label: 'Call 1.5BB More',
            feedback: 'Strong Big Blind defense! You get a great discount closing the action with a hand that flops top pairs and nut flushes.',
          },
          {
            id: 'minraise',
            label: 'Min-3-Bet To 4BB',
            feedback: 'A tiny min-3-bet lets the Button call profitably in position with almost their entire opening range.',
          },
          {
            id: 'shove',
            label: 'Shove 100BB',
            feedback: 'Jamming 100BB folds out Button bluffs and isolates you against hands that dominate ATs.',
          },
        ],
      },
      {
        name: 'Flop',
        potLabel: '5.5BB Pot',
        board: ['Ts', '6d', '2d'],
        prompt: 'You flop Top Pair Top Kicker PLUS the Nut Flush Draw! You check and Button c-bets 33% pot.',
        optimalId: 'checkraise',
        choices: [
          {
            id: 'fold',
            label: 'Fold',
            feedback: 'You hold a monster combo hand (Top Pair Top Kicker + Nut Flush Draw) - never fold here.',
          },
          {
            id: 'call',
            label: 'Check-Call Only',
            feedback: 'Just calling keeps the pot small and misses an ideal chance to build value with Top Pair Top Kicker plus 9 nut flush outs.',
          },
          {
            id: 'checkraise',
            label: 'Check-Raise 3.5x',
            feedback: 'Aggressive and profitable! You crush Button range and want to build the pot with massive value plus redraw equity.',
          },
          {
            id: 'minraise',
            label: 'Min-Click 2x',
            feedback: 'A tiny min-raise gives Button effortless odds to float with weak pairs and overcards.',
          },
        ],
      },
      {
        name: 'Turn',
        potLabel: '18.5BB Pot',
        board: ['Ts', '6d', '2d', '8c'],
        prompt: 'Button calls your flop check-raise. The turn is the 8c and action is on you.',
        optimalId: 'bet66',
        choices: [
          {
            id: 'checkfold',
            label: 'Check And Fold',
            feedback: 'You still hold Top Pair Top Kicker plus 9 nut diamond outs. Giving up here burns huge equity.',
          },
          {
            id: 'bet66',
            label: 'Bet 66% Pot',
            feedback: 'Keep pressing! You get value from worse Tens (KT, QT, JT), pocket pairs, and straight draws while holding 9 nut flush outs.',
          },
          {
            id: 'bet10',
            label: 'Bet 10% Pot',
            feedback: 'A tiny blocker bet invites Button to peel cheaply with draws and fails to charge worse Tens.',
          },
          {
            id: 'allin',
            label: 'Shove All-In 89BB',
            feedback: 'Jamming nearly 5x the pot folds out worse Tens and draws that would happily call a balanced 2/3-pot barrel.',
          },
        ],
      },
    ],
  },
  {
    id: 'daily-06',
    title: 'Pocket Jacks On A Wet Board',
    level: 'Beginner · Board Texture',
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
            feedback: 'Pocket Jacks is the 4th best hand in Holdem - never fold it unopened.',
          },
          {
            id: 'limp',
            label: 'Limp 1BB',
            feedback: 'Limping lets overcards like K9 and Q8 flop against you for free.',
          },
          {
            id: 'raise',
            label: 'Raise 2.5BB',
            feedback: 'Clean open! Protect your strong pair and build the pot in late position.',
          },
          {
            id: 'shove',
            label: 'Raise All-In 100BB',
            feedback: 'Open-shoving 100BB folds out every worse hand and only gets called by Aces, Kings, Queens, or Ace-King.',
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
            feedback: 'Checking gives free cards to every spade draw, T-7, Q-T, and overcard hand.',
          },
          {
            id: 'bet20',
            label: 'Bet 20% Pot',
            feedback: 'A tiny 20% bet lays opponent cheap odds to draw out against your vulnerable overpair.',
          },
          {
            id: 'bet66',
            label: 'Bet 66% Pot',
            feedback: 'Well played! On wet draw-heavy boards, size up to 2/3 pot to extract value and charge draws.',
          },
          {
            id: 'allin',
            label: 'Shove All-In 97BB',
            feedback: 'Shoving 17x the pot forces out one-pair hands like 9x and 8x and gets called mostly by sets and two pairs.',
          },
        ],
      },
      {
        name: 'Turn',
        potLabel: '12.8BB Pot',
        board: ['9s', '8s', '3d', '2h'],
        prompt: 'Big Blind calls the flop and checks the safe 2h brick turn. How do you proceed?',
        optimalId: 'bet66',
        choices: [
          {
            id: 'bet66',
            label: 'Bet 66% Pot',
            feedback: 'Great turn barrel! The 2h changes nothing - keep charging 9x, 8x, spade draws, and straight draws.',
          },
          {
            id: 'bet15',
            label: 'Bet 15% Pot',
            feedback: 'A tiny 15% turn bet gives spade and straight draws huge odds to peel cheaply and misses value from 9x.',
          },
          {
            id: 'check',
            label: 'Check Back',
            feedback: 'Giving a free river card lets 15+ scare cards (spades, Queens, Kings, Aces, Tens, Sevens) beat you.',
          },
          {
            id: 'fold',
            label: 'Check And Fold To Any Bet',
            feedback: 'Your overpair is far too strong on a brick turn to surrender.',
          },
        ],
      },
    ],
  },
  {
    id: 'daily-07',
    title: 'Rule Of 4 & 2 Straight Draw Math',
    level: 'Beginner · Pot Odds & Outs',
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
            feedback: 'Suited connectors like T9s shine on the Button deep-stacked because they flop hidden straights and flushes.',
          },
          {
            id: 'call',
            label: 'Call 2.5BB',
            feedback: 'Nice call in position! Deep stacks give T9s strong implied odds when you connect.',
          },
          {
            id: 'threebet',
            label: '3-Bet To 9BB',
            feedback: '3-betting T9s against a tight UTG raise bloats the pot against strong high-card hands and reduces your implied odds.',
          },
          {
            id: 'shove',
            label: '3-Bet All-In 100BB',
            feedback: 'Jamming 100BB with Ten-high runs straight into UTG premium pairs and Ace-King.',
          },
        ],
      },
      {
        name: 'Flop',
        potLabel: '8.7BB Pot',
        board: ['Jc', '8d', '2h'],
        prompt: 'UTG c-bets 33% pot (2.2BB into 6.5BB). You need 20% equity to call and hold 8 clean straight outs (~32% by river).',
        optimalId: 'call',
        choices: [
          {
            id: 'fold',
            label: 'Fold',
            feedback: 'Check the math: 8 outs x 4 is about 32% equity (or 16% on turn alone plus huge implied odds). Folding to a 33% bet is too tight!',
          },
          {
            id: 'call',
            label: 'Call 2.2BB',
            feedback: 'Mathematically sound! Your open-ended straight draw beats the 20% pot odds price with great implied odds in position.',
          },
          {
            id: 'minraise',
            label: 'Min-Raise To 4.4BB',
            feedback: 'Min-raising gives UTG an easy price to call or 3-bet with overpairs and Jacks instead of letting you realize equity cheaply in position.',
          },
          {
            id: 'shove',
            label: 'Shove All-In 97BB',
            feedback: 'Jamming nearly 15x the pot forces out bluffs and gets snapped by sets and overpairs.',
          },
        ],
      },
      {
        name: 'Turn',
        potLabel: '18.2BB Pot',
        board: ['Jc', '8d', '2h', 'Qd'],
        prompt: 'Bingo! The Queen of Diamonds completes your Q-J-T-9-8 Straight. UTG bets 66% pot (7.3BB).',
        optimalId: 'raise',
        choices: [
          {
            id: 'fold',
            label: 'Fold',
            feedback: 'You just hit a disguised Straight! Never fold the near-nuts here.',
          },
          {
            id: 'call',
            label: 'Just Call 7.3BB',
            feedback: 'Calling lets UTG check-fold on scary rivers and leaves huge value behind against AQ, KQ, JJ, and QQ.',
          },
          {
            id: 'minraise',
            label: 'Min-Raise To 14.6BB',
            feedback: 'A small min-raise fails to build a big enough pot and gives diamond draws or sets a cheap price to spike the river.',
          },
          {
            id: 'raise',
            label: 'Raise To 22BB',
            feedback: 'Excellent value raise! UTG strong top pairs, two pairs, and sets will pay off while diamonds are still live.',
          },
        ],
      },
    ],
  },
  {
    id: 'daily-08',
    title: '3-Betting Pocket Kings In Position',
    level: 'Beginner · 3-Bet Pots',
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
            feedback: 'Pocket Kings is the 2nd strongest starting hand in poker - always play for maximum value.',
          },
          {
            id: 'call',
            label: 'Flat Call 2.5BB',
            feedback: 'Slow-playing Kings preflop invites the blinds in cheaply and wastes a prime chance to build the pot.',
          },
          {
            id: 'threebet',
            label: '3-Bet To 7.5BB',
            feedback: 'Textbook 3-bet! Sizing to 3x the open in position builds the pot and isolates the opener.',
          },
          {
            id: 'shove',
            label: '3-Bet All-In 100BB',
            feedback: 'Shoving 100BB immediately folds out all medium pairs and suited broadways that happily call a 7.5BB 3-bet.',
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
            feedback: 'You want to start extracting value from AQ, KQ, QJ, JJ, and spade draws right now.',
          },
          {
            id: 'bet33',
            label: 'Bet 33% Pot',
            feedback: 'Clean 3-bet pot c-bet! Small sizing gets called very wide by Qx, pocket pairs, and draws.',
          },
          {
            id: 'bet100',
            label: 'Bet 100% Pot',
            feedback: 'Potting a dry Queen-high 3-bet flop folds out JJ, TT, and weaker draws that easily continue against a 33% c-bet.',
          },
          {
            id: 'overbet',
            label: 'Overbet 200% Pot',
            feedback: 'Shoving over the pot folds out middle pairs and weaker Queens you want paying you.',
          },
        ],
      },
      {
        name: 'River',
        potLabel: '42BB Pot',
        board: ['Qs', '6c', '2s', '9h', '4d'],
        prompt: 'Hijack check-called flop and turn (9h), and now checks the clean 4d river to you.',
        optimalId: 'bet66',
        choices: [
          {
            id: 'check',
            label: 'Check Back',
            feedback: 'Spades missed and no straight arrived. Checking back misses a huge final street of value from AQ/KQ.',
          },
          {
            id: 'bet15',
            label: 'Bet 15% Pot',
            feedback: 'Betting just 15% on the river leaves massive chips behind when AQ and KQ will pay off a solid 2/3-pot bet.',
          },
          {
            id: 'bet66',
            label: 'Bet 66% Pot',
            feedback: 'Confident 3-street value! Top pairs like AQ, KQ, and QJ call down often in 3-bet pots.',
          },
          {
            id: 'fold',
            label: 'Check-Fold',
            feedback: 'You are in position facing a check with an overpair - bet for value!',
          },
        ],
      },
    ],
  },
  {
    id: 'daily-09',
    title: 'The Winning Fold (Baluga Theorem)',
    level: 'Intermediate · Big Laydowns',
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
            feedback: 'AQo is a premium opening hand from any seat - never fold it unopened.',
          },
          {
            id: 'limp',
            label: 'Limp 1BB',
            feedback: 'Raise first in with strong broadway hands to win blinds or build pots in position.',
          },
          {
            id: 'raise',
            label: 'Raise 2.5BB',
            feedback: 'Solid standard open from the Cutoff.',
          },
          {
            id: 'raise7',
            label: 'Raise 7BB',
            feedback: 'Opening to 7BB forces weaker Aces and Queens to fold preflop instead of calling and paying you off postflop.',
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
            feedback: 'You have Top Pair Top Kicker - bet for clear value against worse Queens and pocket pairs.',
          },
          {
            id: 'bet10',
            label: 'Bet 10% Pot',
            feedback: 'A tiny 10% bet misses clear flop value against a passive Big Blind who calls half-pot with any Queen or Seven.',
          },
          {
            id: 'bet50',
            label: 'Bet 50% Pot',
            feedback: 'Strong value c-bet against a passive opponent who calls with KQ, QJ, QT, and 7x.',
          },
          {
            id: 'overbet',
            label: 'Bet 180% Pot',
            feedback: 'Oversizing chases away the exact medium Queens and Sevens you beat.',
          },
        ],
      },
      {
        name: 'Turn',
        potLabel: '26BB Pot',
        board: ['Qc', '7d', '4s', '4h'],
        prompt: 'You bet 50% on the 4h turn and the tight-passive Big Blind suddenly check-raises 4x all-in!',
        optimalId: 'fold',
        choices: [
          {
            id: 'call',
            label: 'Call All-In',
            feedback: 'Classic beginner trap! Tight passive players almost never bluff-jam paired turns - you are drawing nearly dead against 4x trips or 77.',
          },
          {
            id: 'fold',
            label: 'Fold (Respect The Raise)',
            feedback: 'Winning laydown! Under the Baluga Theorem, one pair should strongly respect big turn raises from tight-passive opponents.',
          },
          {
            id: 'payoff',
            label: 'Call Just To Keep Them Honest',
            feedback: 'Calling off 90BB just to keep a tight-passive player honest is an expensive leak when their range is overwhelmingly trips or full houses.',
          },
          {
            id: 'reraise',
            label: 'Snap Call And Hope For A Bluff',
            feedback: 'Hoping a tight passive regular is bluffing a paired dry board costs entire stacks long-term.',
          },
        ],
      },
    ],
  },
  {
    id: 'daily-10',
    title: 'Thin Value Against A Calling Station',
    level: 'Intermediate · Exploits',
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
            feedback: 'KJs is a powerhouse on the Button, especially with a loose caller in the Big Blind.',
          },
          {
            id: 'limp',
            label: 'Limp 1BB',
            feedback: 'Raise for value so the Calling Station pays more preflop with weaker Kings and Jacks.',
          },
          {
            id: 'raise',
            label: 'Raise 2.5BB',
            feedback: 'Great open! You want to play big pots in position against loose passive players.',
          },
          {
            id: 'shove',
            label: 'Raise All-In 100BB',
            feedback: 'Shoving 100BB risks your entire stack when a normal 2.5BB raise lets you outplay the Calling Station in position.',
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
            feedback: 'Against a Calling Station, checking top pair forfeits easy chips from K8, K7, 9x, and 5x.',
          },
          {
            id: 'bet10',
            label: 'Bet 10% Pot',
            feedback: 'Betting tiny leaves huge chips on the table against a Calling Station who happily calls half-pot with any pair.',
          },
          {
            id: 'bet50',
            label: 'Bet 50% Pot',
            feedback: 'Ideal value sizing! Stations hate folding any pair on the flop.',
          },
          {
            id: 'fold',
            label: 'Fold',
            feedback: 'You hold Top Pair Good Kicker with zero bets facing you - always bet for value.',
          },
        ],
      },
      {
        name: 'River',
        potLabel: '24BB Pot',
        board: ['Ks', '9c', '5h', '3d', '2c'],
        prompt: 'Station check-called flop and turn (3d), and checks the clean 2c river. How do you maximize win-rate?',
        optimalId: 'bet50',
        choices: [
          {
            id: 'check',
            label: 'Check Back Safe',
            feedback: 'Missing thin river value is the #1 leak against Calling Stations - they still call with KT, K8, K6, and 9x.',
          },
          {
            id: 'bet10',
            label: 'Bet 10% Pot',
            feedback: 'A tiny 10% blocker bet under-extracts when Calling Stations still pay off a clean 50% river value bet with weak Kings and Nines.',
          },
          {
            id: 'bet50',
            label: 'Bet 50% Pot Thin Value',
            feedback: 'Money play! Half-pot river value gets called relentlessly by worse Kings and stubborn Nines.',
          },
          {
            id: 'overbet',
            label: 'Shove 300% Pot',
            feedback: 'A giant overbet scares off the exact 9x and weak Kx hands you want calling.',
          },
        ],
      },
    ],
  },
  {
    id: 'daily-11',
    title: 'Isolating Live Limpers With Pocket Aces',
    level: 'Beginner · Live Sizing',
    heroSeat: 'HJ',
    stackLabel: '100BB Play-Credits',
    heroCards: ['As', 'Ad'],
    streets: [
      {
        name: 'Preflop',
        potLabel: '3.5BB Pot',
        board: [],
        prompt: 'Two players limp ahead of you in a friendly live-style table. You look down at Pocket Aces in the Hijack.',
        optimalId: 'iso5',
        choices: [
          {
            id: 'limp',
            label: 'Limp Behind 1BB',
            feedback: 'Never limp Pocket Aces behind limpers! Going 5-way lets random two-pairs crack your Aces.',
          },
          {
            id: 'minraise',
            label: 'Min-Raise To 2BB',
            feedback: 'A tiny 2BB raise gives every limper great odds to call and see a multiway flop.',
          },
          {
            id: 'iso5',
            label: 'Isolate To 5BB (3BB + 1BB Per Limper)',
            feedback: 'Classic live formula! 3BB + 1BB per limper builds a healthy pot and narrows the field to 1-2 callers.',
          },
          {
            id: 'shove',
            label: 'Raise All-In 100BB',
            feedback: 'Jamming 100BB folds out all the weak limped hands that would gladly call a 5BB isolation raise and lose big pots.',
          },
        ],
      },
      {
        name: 'Flop',
        potLabel: '12.5BB Pot',
        board: ['Td', '6h', '3c'],
        prompt: 'One limper calls and checks on Td-6h-3c. You hold an overpair of Aces.',
        optimalId: 'bet66',
        choices: [
          {
            id: 'check',
            label: 'Check Back',
            feedback: 'Do not slow-play one pair! Bet now to extract chips from Ten-x, pocket pairs, and straight draws.',
          },
          {
            id: 'bet15',
            label: 'Bet 15% Pot',
            feedback: 'Betting tiny misses value from top pairs and lets gutshots peel effortlessly.',
          },
          {
            id: 'bet66',
            label: 'Bet 66% Pot',
            feedback: 'Clean value bet! Charges every Ten (AT, KT, QT, JT) and overcard float.',
          },
          {
            id: 'allin',
            label: 'Shove All-In 95BB',
            feedback: 'Shoving nearly 8x the pot folds out Ten-x and pocket pairs that happily call a 66% flop value bet.',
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
            feedback: 'Strong value barrel! Now Jx, Tx, and newly formed diamond draws all pay you off.',
          },
          {
            id: 'bet15',
            label: 'Bet 15% Pot',
            feedback: 'Betting 15% pot lays diamond and straight draws a cheap price while missing strong value from top pairs.',
          },
          {
            id: 'check',
            label: 'Check Back',
            feedback: 'The Jd brings flush and straight draws - giving a free card risks losing the pot cheaply.',
          },
          {
            id: 'fold',
            label: 'Check And Fold',
            feedback: 'Pocket Aces remain way ahead of a single-caller limped range here.',
          },
        ],
      },
    ],
  },
  {
    id: 'daily-12',
    title: 'Fast-Playing Top Two Pair On Wet Felt',
    level: 'Beginner · Value & Protection',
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
            feedback: 'AJs is a top-5% hand blind-vs-blind - always raise for value.',
          },
          {
            id: 'complete',
            label: 'Complete 0.5BB',
            feedback: 'Completing gives the Big Blind a free flop with any two cards and keeps the pot tiny.',
          },
          {
            id: 'raise',
            label: 'Raise To 3BB',
            feedback: 'Strong SB open! Sizing to 3BB compensates for playing out of position postflop.',
          },
          {
            id: 'shove',
            label: 'Raise All-In 100BB',
            feedback: 'Shoving 100BB blind-vs-blind folds out all weaker Ax, Jx, and suited hands you want paying a standard 3BB raise.',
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
            feedback: 'Trapping on a coordinated two-diamond board risks free cards completing flushes or K-Q / Q-T straights.',
          },
          {
            id: 'bet15',
            label: 'Bet 15% Pot',
            feedback: 'Too small! You want to build a big pot right now against worse Aces, Jacks, and draws.',
          },
          {
            id: 'bet66',
            label: 'Bet 66% Pot',
            feedback: 'Fast-play! Extract big value from Ax and charge diamond and straight draws a steep price.',
          },
          {
            id: 'allin',
            label: 'Shove All-In 97BB',
            feedback: 'Over-shoving 16x the pot folds out worse Aces and Jacks that would call a normal 2/3-pot value bet.',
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
            feedback: 'Top Two Pair is a monster in blind-vs-blind play - keep building the pot!',
          },
          {
            id: 'bet75',
            label: 'Bet 75% Pot',
            feedback: 'Crushing turn sizing! Worse Aces, Jacks, and draws all continue while you stay way ahead.',
          },
          {
            id: 'bet10',
            label: 'Bet 10% Pot',
            feedback: 'Betting tiny lets draws realize equity almost for free.',
          },
          {
            id: 'allin',
            label: 'Shove All-In 93BB',
            feedback: 'Jamming over 6x the pot scares off medium Aces and Jacks that readily call a 75% turn barrel.',
          },
        ],
      },
    ],
  },
  {
    id: 'daily-13',
    title: 'Multiway Discipline & Delayed Value',
    level: 'Intermediate · Multiway Pots',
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
            feedback: 'KQo is an automatic profitable open from the Cutoff.',
          },
          {
            id: 'limp',
            label: 'Limp 1BB',
            feedback: 'Never open-limp strong broadway hands - seize initiative with a raise.',
          },
          {
            id: 'raise',
            label: 'Raise 2.5BB',
            feedback: 'Clean standard open from late position.',
          },
          {
            id: 'shove',
            label: 'Raise All-In 100BB',
            feedback: 'Shoving 100BB preflop folds out worse hands and only gets snapped by Aces, Kings, Queens, and Ace-King.',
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
            feedback: 'Burning chips! Multiway on a low connected board, one of two opponents almost always hit a pair or draw.',
          },
          {
            id: 'bet33',
            label: 'Bet 33% Pot C-Bet',
            feedback: 'C-betting frequencies plummet in multiway pots on low textures - save your chips when you whiff.',
          },
          {
            id: 'check',
            label: 'Check (Multiway Discipline)',
            feedback: 'Smart discipline! Checking keeps the pot small and lets you see a free turn card with two live overcards.',
          },
          {
            id: 'overbet',
            label: 'Overbet 150% Pot Bluff',
            feedback: 'Overbetting air into two players on a coordinated low board torches your stack whenever either opponent connected.',
          },
        ],
      },
      {
        name: 'Turn',
        potLabel: '8BB Pot',
        board: ['8d', '7d', '5c', 'Kh'],
        prompt: 'Button also checked back the flop. The Kh turn gives you Top Pair Good Kicker and BB checks again.',
        optimalId: 'bet50',
        choices: [
          {
            id: 'check',
            label: 'Check Back',
            feedback: 'Both opponents passed up betting the flop, so your Top Pair is very likely best - start betting for value!',
          },
          {
            id: 'bet50',
            label: 'Bet 50% Pot',
            feedback: 'Great delayed value bet! Get paid by 8x, 7x, diamond draws, and weaker Kings.',
          },
          {
            id: 'overbet',
            label: 'Overbet 150% Pot',
            feedback: 'Overbetting 150% folds out the exact 8x, 7x, and weaker Kings that gladly call a 50% delayed value bet.',
          },
          {
            id: 'fold',
            label: 'Give Up',
            feedback: 'You just spiked Top Pair Good Kicker after everyone checked the flop!',
          },
        ],
      },
    ],
  },
  {
    id: 'daily-14',
    title: 'Short-Stack Tournament 3-Bet & Jam',
    level: 'Intermediate · MTT Stack Depth',
    heroSeat: 'BTN',
    stackLabel: '25BB Play-Credits (MTT)',
    heroCards: ['Ah', 'Ks'],
    streets: [
      {
        name: 'Preflop',
        potLabel: '4.5BB Pot',
        board: [],
        prompt: 'In a 25BB tournament, action folds to the Cutoff, who raises to 2.2BB, and you hold Ace-King offsuit on the Button.',
        optimalId: 'threebet',
        choices: [
          {
            id: 'fold',
            label: 'Fold',
            feedback: 'Ace-King is a dream hand at 25BB effective depth - never fold it.',
          },
          {
            id: 'call',
            label: 'Flat Call 2.2BB',
            feedback: 'Flatting lets the blinds squeeze or realize equity cheaply when you hold a premium hand.',
          },
          {
            id: 'minthreebet',
            label: 'Min-3-Bet To 4.4BB',
            feedback: 'A tiny min-3-bet invites Cutoff and both blinds to call cheaply with suited hands and small pairs.',
          },
          {
            id: 'threebet',
            label: '3-Bet To 6.5BB',
            feedback: 'Crisp MTT sizing! Builds a low-SPR pot in position and happily calls off if Cutoff jams.',
          },
        ],
      },
      {
        name: 'Flop',
        potLabel: '15.3BB Pot',
        board: ['Ad', '9c', '4s'],
        prompt: 'Cutoff calls your 3-bet (18.5BB left behind) and checks dry Ad-9c-4s. You hold Top Pair Top Kicker.',
        optimalId: 'bet25',
        choices: [
          {
            id: 'check',
            label: 'Check Back',
            feedback: 'While checking occasionally works, betting small immediately extracts chips from worse Aces and pairs.',
          },
          {
            id: 'bet25',
            label: 'Bet 25% Pot (4BB)',
            feedback: 'Sharp tournament sizing! At SPR ~1.2, a small 1/4-pot bet keeps all worse Aces, Nines, and pairs calling while setting up an easy turn jam.',
          },
          {
            id: 'allin',
            label: 'Bet All-In (18.5BB)',
            feedback: 'Jamming full stack on a dry Ace-high flop folds out medium pairs and weak Nines that call a 4BB bet first.',
          },
          {
            id: 'fold',
            label: 'Check-Fold',
            feedback: 'You flopped Top Pair Top Kicker in a 3-bet pot with ~1.2 SPR - play for stacks!',
          },
        ],
      },
      {
        name: 'Turn',
        potLabel: '23.3BB Pot',
        board: ['Ad', '9c', '4s', '2d'],
        prompt: 'Cutoff calls your 4BB flop bet and checks the 2d turn. You have 14.5BB left (~62% pot).',
        optimalId: 'jam',
        choices: [
          {
            id: 'check',
            label: 'Check Back',
            feedback: 'At less than one pot left with Top Pair Top Kicker, checking risks letting worse Aces off the hook or giving free outs.',
          },
          {
            id: 'jam',
            label: 'Bet All-In (14.5BB)',
            feedback: 'Clean commitment! Under 1 SPR with Top Pair Top Kicker, jamming maximizes value from AQ, AJ, AT, and pocket pairs.',
          },
          {
            id: 'bet6',
            label: 'Bet 6BB (Leave 8.5BB Behind)',
            feedback: 'Leaving a tiny 8.5BB stack behind in a 35BB pot makes no sense when an all-in cleanly maximizes value and commitment.',
          },
          {
            id: 'minbet',
            label: 'Bet 2BB',
            feedback: 'A tiny 2BB bet leaves awkward chips behind instead of cleanly putting opponent to the test.',
          },
        ],
      },
    ],
  },
]);

function getUtcDayContext(nowMs = Date.now()) {
  const dayNumber = Math.floor(nowMs / 86400000);
  const dateObj = new Date(dayNumber * 86400000);
  const dateKey = dateObj.toISOString().slice(0, 10);
  const handIndex = ((dayNumber % DAILY_HANDS.length) + DAILY_HANDS.length) % DAILY_HANDS.length;
  const puzzleNumber = Math.max(1, dayNumber - PUZZLE_EPOCH_OFFSET);
  return { dayNumber, dateKey, handIndex, puzzleNumber };
}

function parseCardCode(code) {
  const raw = String(code || '').trim();
  if (raw.length === 3 && raw.startsWith('10')) {
    return { rank: '10', suit: raw[2].toLowerCase() };
  }
  return {
    rank: (raw[0] || 'A').toUpperCase(),
    suit: (raw[1] || 's').toLowerCase(),
  };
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

function MiniFeltCard({ code, fourColor }) {
  const { rank, suit } = parseCardCode(code);
  const palette = getSuitPalette(suit, fourColor, false);
  return (
    <span
      aria-label={`${rank}${palette.symbol}`}
      style={{
        display: 'inline-flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        width: 44,
        height: 58,
        borderRadius: 6,
        background: palette.bg,
        border: `1px solid ${palette.border}`,
        color: palette.fg,
        fontWeight: 900,
        lineHeight: 1.05,
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06)',
      }}
    >
      <span style={{ fontSize: 16 }}>{rank === 'T' ? '10' : rank}</span>
      <span style={{ fontSize: 17 }}>{palette.symbol}</span>
    </span>
  );
}

export default function AcademyDailyHandCard() {
  const [prefs] = useAcademyPrefs();
  const arenaTheme = useClubArenaTableTheme();
  const [dayCtx, setDayCtx] = useState(() => getUtcDayContext());
  const [streetIdx, setStreetIdx] = useState(0);
  const [picks, setPicks] = useState([null, null, null]);
  const [isReplay, setIsReplay] = useState(false);
  const [copiedGrid, setCopiedGrid] = useState(false);
  const [copyNotice, setCopyNotice] = useState('');

  const hand = DAILY_HANDS[dayCtx.handIndex] || DAILY_HANDS[0];

  useEffect(() => {
    const freshCtx = getUtcDayContext();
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
    return `Smarter.Poker Daily Hand #${dayCtx.puzzleNumber} (${dayCtx.dateKey}) - ${optimalCount}/3 Optimal! ${squares} Play Free: https://smarter.poker/hub/training/academy`;
  }, [dayCtx.puzzleNumber, dayCtx.dateKey, optimalCount, streetResults]);

  async function handleCopyShareGrid() {
    let didCopy = false;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(shareGridText);
        didCopy = true;
      } catch {
        didCopy = false;
      }
    }
    if (!didCopy && typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = shareGridText;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        didCopy = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        didCopy = false;
      }
    }
    if (didCopy) {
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
              Daily Academy Hand #{dayCtx.puzzleNumber} · {dayCtx.dateKey} UTC · {hand.level}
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
          <span>Same 3-Street Puzzle Worldwide · Zero Login Needed</span>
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
                  minHeight: 34,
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
                        ? '#FDBA74'
                        : isActive
                          ? '#BAE6FD'
                          : '#94A3B8',
                }}
              >
                Street {idx + 1}: {st.name}
              </button>
            );
          })}
        </div>

        <span style={{ fontSize: 12.5, fontWeight: 700, color: '#CBD5E1' }}>
          Seat: <strong style={{ color: '#00D4FF' }}>{hand.heroSeat}</strong> · {hand.stackLabel}
        </span>
      </div>

      {/* Table Felt Card Display */}
      <div
        style={{
          padding: 16,
          borderRadius: 6,
          background: arenaTheme?.feltLayers
            ? `linear-gradient(rgba(4, 13, 24, 0.72), rgba(4, 13, 24, 0.82)), ${arenaTheme.feltLayers}`
            : '#06101F',
          border: '1px solid rgba(148, 163, 184, 0.22)',
          display: 'grid',
          gap: 14,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 20,
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'center' }}>
            <div style={{ display: 'grid', gap: 6 }}>
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  color: '#CBD5E1',
                  textTransform: 'uppercase',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: 5,
                    background: arenaTheme?.dealerButton?.bg || '#F8FAFC',
                    color: arenaTheme?.dealerButton?.color || '#040D18',
                    border: '1px solid rgba(0, 212, 255, 0.7)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 12,
                    fontWeight: 900,
                  }}
                >
                  D
                </span>
                <span>Your Hand ({hand.heroSeat})</span>
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                {hand.heroCards.map((c) => (
                  <MiniFeltCard key={c} code={c} fourColor={prefs.fourColorDeck} />
                ))}
              </div>
            </div>

            <div style={{ display: 'grid', gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase' }}>
                Community Board ({activeStreet.name})
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {activeStreet.board.length > 0 ? (
                  activeStreet.board.map((c) => (
                    <MiniFeltCard key={c} code={c} fourColor={prefs.fourColorDeck} />
                  ))
                ) : (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      height: 58,
                      padding: '0 14px',
                      borderRadius: 6,
                      background: 'rgba(148, 163, 184, 0.08)',
                      border: '1px dashed rgba(148, 163, 184, 0.28)',
                      fontSize: 12.5,
                      fontWeight: 700,
                      color: '#94A3B8',
                    }}
                  >
                    Preflop Action - No Community Cards Yet
                  </span>
                )}
              </div>
            </div>
          </div>

          <div
            style={{
              padding: '8px 12px',
              borderRadius: 6,
              background: '#0B1220',
              border: '1px solid rgba(0, 212, 255, 0.28)',
              textAlign: 'right',
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase' }}>
              Current Pot
            </div>
            <strong style={{ fontSize: 15, fontWeight: 900, color: '#4ADE80' }}>
              {activeStreet.potLabel}
            </strong>
          </div>
        </div>

        <p style={{ margin: 0, fontSize: 14.5, fontWeight: 600, color: '#F8FAFC', lineHeight: 1.55 }}>
          {activeStreet.prompt}
        </p>

        {/* 4 Street Action Buttons */}
        <div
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
                  ? `Optimal ${activeStreet.name} Line!`
                  : `Coach Tip - Optimal Line: ${activeStreet.choices.find((c) => c.id === activeStreet.optimalId)?.label}`}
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
                    minHeight: 40,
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
                  {optimalCount}/3 Streets Optimal!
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
                minHeight: 42,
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
              <span>{copiedGrid ? 'Result Grid Copied!' : 'Copy Shareable Result Grid'}</span>
            </button>

            <button
              type="button"
              onClick={handlePracticeReplay}
              style={{
                minHeight: 42,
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
