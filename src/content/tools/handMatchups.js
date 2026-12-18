/**
 * PROGRAMMATIC HAND-VS-HAND POKER ODDS & EQUITY REGISTRY
 * ======================================================
 * Authoritative verified equity dataset powering the 150 static programmatic
 * /tools/odds/[matchup] pages and /sitemap-tools.xml across NLHE, PLO4, PLO5,
 * and Short Deck (6+ Hold'em).
 *
 * Every winA / winB / tie / equity figure is written by
 * scripts/tools/generate-hand-matchup-equities.mjs from exact enumeration of
 * the listed cards (counts in handMatchupCounts.generated.mjs). The one
 * sampled entry is Omaha against a random hand (2,000,000 seeded deals).
 * Never type a number here; rerun the generator. Prose carries tokens
 * ({eqA}, {inv(winB)}, {f.setFlop|1}) rendered by ./matchupProse.mjs;
 * secondary facts are declared under each entry's `facts` key and computed
 * exactly by the same generator.
 *
 *   winA + winB + tie = 100.00%
 *   equityA = winA + tie / 2
 *   equityB = winB + tie / 2
 *
 * House style: Title Case, zero em dashes, zero en dashes.
 */

import { HAND_MATCHUP_COUNTS } from './handMatchupCounts.generated.mjs';
import { renderMatchupEntry } from './matchupProse.mjs';

export const TOOL_MATCHUPS_AS_OF = '2026-11-28';
export const TOOL_MATCHUPS_BASE_PATH = '/tools/odds';

export function toolMatchupPath(slug) {
  return `${TOOL_MATCHUPS_BASE_PATH}/${slug}`;
}

export function buildOddsCalculatorHref({ game = 'nlhe', handACards = '', handBCards = '' }) {
  const isShortDeck = game === 'short_deck';
  const params = new URLSearchParams({ game: isShortDeck ? 'nlhe' : game });
  if (handACards) params.set('h0', handACards);
  if (handBCards) params.set('h1', handBCards);
  if (isShortDeck) params.set('variant', 'short_deck');
  return `/tools/poker-odds-calculator?${params.toString()}`;
}

const RAW_MATCHUPS = [
  {
    slug: 'aa-vs-kk',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Underpair',
    handA: 'AA',
    handAName: 'Pocket Aces',
    handACards: 'As,Ah',
    handB: 'KK',
    handBName: 'Pocket Kings',
    handBCards: 'Ks,Kh',
    winA: 82.36,
    winB: 17.09,
    tie: 0.54,
    equityA: 82.64,
    equityB: 17.36,
    title: 'AA Vs KK Poker Odds And Equity',
    h1: 'AA Vs KK Poker Odds And Preflop Equity',
    description:
      'Exact AA Vs KK Preflop Odds: Pocket Aces Holds {eqA}% Equity ({winA}% Win, {tie}% Tie) Over Pocket Kings ({eqB}%), With Flop Hit Rates And 4-Bet Strategy.',
    flopHitNotes: [
      'Pocket Kings Flops A Set Or Better On {f.kingFlop}% Of Flops, Leaving AA With Only {f.aaAfterKing|1}% Equity From There.',
      'When Both Hands Miss A Set On The Flop, Pocket Aces Holds {f.noSetEq|1}% Equity Heading Into The Turn And River.',
      'A Four-Card Straight Or Flush Board Creates The {tie}% Chop Frequency Across {boards} Runouts.',
    ],
    strategicTakeaways: [
      'Never Fold Pocket Kings Preflop At 100BB Effective Depth Against Any Balanced 4-Bet Or 5-Bet Range.',
      'Pocket Aces Should Always Continue For Value Preflop, Mixing Occasional Traps Only Against Hyper-Aggressive 3-Bettors.',
      'On King-High Flops In 4-Bet Pots, Pocket Aces Transitions Into A Pot-Control Check-Call Line Rather Than Stacking Off Blindly.',
    ],
    relatedSlugs: ['aa-vs-qq', 'kk-vs-qq', 'aa-vs-aks', 'kk-vs-aks'],
    facts: {
      kingFlop: { kind: 'freq', street: 'flop', event: { ranks: 'K' } },
      aaAfterKing: { kind: 'eqGiven', event: { ranks: 'K' }, value: 'eqA' },
      noSetEq: { kind: 'eqGiven', event: { ranks: 'AK', max: 0 }, value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Exact Odds Of AA Vs KK Preflop?',
        answer:
          'Pocket Aces Wins {winA}% Of All {boards} Possible Five-Card Runouts, Pocket Kings Wins {winB}%, And {tie}% Result In A Split Pot, Giving AA {eqA}% Total Equity Against {eqB}% For KK.',
      },
      {
        question: 'How Often Does Pocket Kings Crack Pocket Aces?',
        answer:
          'Pocket Kings Wins Outright {winB}% Of The Time, About 1 In Every {inv(winB)} All-In Preflop Showdowns, Primarily By Turning Or Flopping A Set Of Kings Or Making A Four-Card Flush.',
      },
      {
        question: 'Can I Simulate AA Vs KK With Specific Suits Or Dead Cards?',
        answer:
          'Yes. Click Launch In Odds Calculator To Preload AA Vs KK In The Free Smarter.Poker Multi-Variant Poker Odds Calculator And Add Board Texture Or Dead Cards.',
      },
    ],
  },
  {
    slug: 'aa-vs-aks',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Dominated Matchup',
    handA: 'AA',
    handAName: 'Pocket Aces',
    handACards: 'As,Ah',
    handB: 'AKs',
    handBName: 'Ace-King Suited',
    handBCards: 'Ad,Kd',
    winA: 87.23,
    winB: 11.51,
    tie: 1.26,
    equityA: 87.86,
    equityB: 12.14,
    title: 'AA Vs AKs Poker Odds And Equity',
    h1: 'AA Vs AKs Poker Odds And Preflop Equity',
    description:
      'Exact AA Vs AKs Preflop Odds: Pocket Aces Dominates Ace-King Suited With {eqA}% Equity ({winA}% Win, {tie}% Tie) Against {eqB}%, Plus Flop Equity Notes.',
    flopHitNotes: [
      'Because AA Holds Two Aces, AKs Has Only One Remaining Ace Out And Must Rely On Flushes, Broadways, Or Running Kings.',
      'Suited Ace-King Holds {diff(eqB,tools:aa-vs-ako.eqB)}% More Equity Against AA Than Offsuit AKo ({tools:aa-vs-ako.eqB}%) Thanks To Backdoor And Flopped Flush Potential.',
      'AKs Holds The Ace Of Its Own Suit, So Pocket Aces Can Never Share That Suit And AKs Always Keeps A Full Flush Draw.',
    ],
    strategicTakeaways: [
      'AKs Acts As A Premium Preflop Blocker Because Holding An Ace Cuts Pocket Aces Combinations In Half From 6 Down To 3.',
      'At 100BB Cash Depth, AKs Remains A Profitable 4-Bet Or 5-Bet All-In Hand Because Villain Ranges Include QQ, JJ, And Bluffs.',
      'On A K-8-3 Rainbow Flop (Kh 8c 3s), Pocket Aces Still Holds {f.k83|1}% Equity Against Top Pair AKs Because AKs Is Drawing To Only Two Kings Or Running Straight Cards.',
    ],
    relatedSlugs: ['aa-vs-kk', 'kk-vs-aks', 'qq-vs-aks', 'aks-vs-aqo'],
    facts: {
      k83: { kind: 'board', board: 'Kh,8c,3s', value: 'eqA' },
    },
    faqs: [
      {
        question: 'How Much Equity Does AKs Have Against Pocket Aces?',
        answer:
          'Ace-King Suited Holds {eqB}% Preflop Equity Against Pocket Aces, Winning {winB}% Outright And Splitting {tie}% Of Runouts Across Suit-Averaged Configurations.',
      },
      {
        question: 'Why Does AKs Still 4-Bet Preflop If It Loses Badly To AA?',
        answer:
          'Holding An Ace Cuts Possible AA Combos From 6 To 3 And Holding A King Cuts KK Combos From 6 To 3, Making AKs Mathematically Profitable Against Full 3-Bet And 4-Bet Ranges.',
      },
      {
        question: 'How Does Suit Overlap Change AA Vs AKs Odds?',
        answer:
          'It Does Not. AKs Holds The Ace Of Its Own Suit, So Pocket Aces Never Shares That Suit, And Every Suit Layout Gives AKs The Same {eqB}% Equity.',
      },
    ],
  },
  {
    slug: 'aa-vs-qq',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Underpair',
    handA: 'AA',
    handAName: 'Pocket Aces',
    handACards: 'As,Ah',
    handB: 'QQ',
    handBName: 'Pocket Queens',
    handBCards: 'Qd,Qc',
    winA: 80.69,
    winB: 18.96,
    tie: 0.35,
    equityA: 80.86,
    equityB: 19.14,
    title: 'AA Vs QQ Poker Odds And Equity',
    h1: 'AA Vs QQ Poker Odds And Preflop Equity',
    description:
      'Exact AA Vs QQ Preflop Odds: Pocket Aces Leads Pocket Queens With {eqA}% Equity ({winA}% Win, {tie}% Tie) Against {eqB}%, With Flop And 4-Bet Strategy.',
    flopHitNotes: [
      'Pocket Queens Holds {diff(eqB,tools:aa-vs-kk.eqB)} Points More Equity Against AA Than KK Does Because Queens Can Complete Four-Card Straights Like K-J-T-9 Without Helping Aces.',
      'QQ Flops A Set Or Better {f.queenFlop}% Of The Time And Wins {f.qqWinsAfterSet|1}% Of Those Boards By The River.',
      'A Queen-Free Flop Keeps AA Ahead With {f.noQueenEq|1}% Equity Going To The Turn.',
    ],
    strategicTakeaways: [
      'In Deep 150BB+ Cash Games, Pocket Queens Frequently Flat-Calls Early Position 4-Bets In Position Rather Than 5-Bet Jamming Into AA And KK.',
      'At 30BB To 50BB Tournament Stacks, QQ Is A Standard Preflop Stack-Off Against Wide Button And Cutoff 3-Bets.',
      'Pocket Aces Should Size Bets Smaller On Dry Low Boards To Keep QQ Calling Three Streets.',
    ],
    relatedSlugs: ['aa-vs-kk', 'kk-vs-qq', 'qq-vs-aks', 'ako-vs-qq'],
    facts: {
      queenFlop: { kind: 'freq', street: 'flop', event: { ranks: 'Q' } },
      qqWinsAfterSet: { kind: 'eqGiven', event: { ranks: 'Q' }, value: 'winB' },
      noQueenEq: { kind: 'eqGiven', event: { ranks: 'Q', max: 0 }, value: 'eqA' },
    },
    faqs: [
      {
        question: 'Why Does QQ Have Slightly Higher Equity Against AA Than KK Does?',
        answer:
          'Pocket Queens Can Make Standalone Straights On K-J-T-9 And J-T-9-8 Boards That Do Not Give Pocket Aces A Better Straight, Lifting QQ To {eqB}% Equity Vs {tools:aa-vs-kk.eqB}% For KK.',
      },
      {
        question: 'What Is The Exact Win Rate Of AA Vs QQ?',
        answer:
          'Pocket Aces Wins {winA}% Of Runouts, Pocket Queens Wins {winB}%, And Both Hands Tie {tie}% Of The Time.',
      },
      {
        question: 'Should You Fold Pocket Queens To A 4-Bet At 100BB?',
        answer:
          'Usually No. Against Most Positional 4-Bets At 100BB, Calling In Position Preserves QQ Equity Against Bluffs And AK While Controlling Pot Size Against AA And KK.',
      },
    ],
  },
  {
    slug: 'aa-vs-jts',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Suited Connector Vs Big Hand',
    handA: 'AA',
    handAName: 'Pocket Aces',
    handACards: 'As,Ah',
    handB: 'JTs',
    handBName: 'Jack-Ten Suited',
    handBCards: 'Jd,10d',
    winA: 78.12,
    winB: 21.55,
    tie: 0.34,
    equityA: 78.28,
    equityB: 21.72,
    title: 'AA Vs JTs Poker Odds And Equity',
    h1: 'AA Vs JTs Poker Odds And Preflop Equity',
    description:
      'Exact AA Vs JTs Preflop Odds: Pocket Aces Leads Jack-Ten Suited {eqA}% To {eqB}%, Making JTs One Of The Strongest Non-Pair Hands Against Pocket Aces.',
    flopHitNotes: [
      'Jack-Ten Suited Is The Best Non-Pair Hand Against Pocket Aces Because It Has Zero Overlap With Aces And Maximum Straight Plus Flush Connectivity.',
      'On Coordinated Two-Tone Flops JTs Can Become The Favorite: It Holds {f.b982|1}% On 9d 8d 2c And {f.bq93|1}% On Qd 9h 3d Against As Ah.',
      'JTs Flops Two Pair Or Better {f.twoPairPlus|1}% Of The Time And A Four-Card Flush Draw {f.flushDraw|1}% Of The Time.',
    ],
    strategicTakeaways: [
      'JTs Plays Exceptionally Well In Position In Deep-Stacked 3-Bet Pots Because Its Implied Odds Spike When Cracking Single-Pair Overpairs.',
      'Pocket Aces Should Use Protective Medium-To-Large Flop C-Bets On Wet Middle-Card Boards To Deny Equity From Combo Draws.',
      'When JTs Shares A Suit With One Of The Aces, Its Preflop Equity Drops From {eqB}% To {f.sharedSuit}% (As Ad Against Jd Td) Due To Flush-Card Removal.',
    ],
    relatedSlugs: ['aa-vs-72o', 'aks-vs-jts', 'aa-vs-qq', 'aakk-vs-jt98-plo4'],
    facts: {
      b982: { kind: 'board', board: '9d,8d,2c', value: 'eqB' },
      bq93: { kind: 'board', board: 'Qd,9h,3d', value: 'eqB' },
      twoPairPlus: { kind: 'freq', street: 'flop', event: { made: 'B', atLeast: 'twoPair' } },
      flushDraw: { kind: 'freq', street: 'flop', event: { suitOf: 'B', min: 2, max: 2 } },
      sharedSuit: { kind: 'cards', a: 'As,Ad', b: 'Jd,10d', value: 'eqB' },
    },
    faqs: [
      {
        question: 'Is JTs Really The Best Hand Against Pocket Aces Besides Pocket Pairs?',
        answer:
          'Yes. Across Unblocked Suits, Suited Connectors Hold Real Equity Against AA: 54s Holds {tools:54s-vs-aa.eqA}%, 76s {tools:76s-vs-aa.eqA}%, 98s {tools:98s-vs-aa.eqA}% And JTs {eqB}%, Because They Make Independent Straights And Flushes.',
      },
      {
        question: 'What Are The Exact AA Vs JTs Win And Tie Percentages?',
        answer:
          'Pocket Aces Wins {winA}% Of All Boards, Jack-Ten Suited Wins {winB}%, And The Hands Split {tie}% Of The Time.',
      },
      {
        question: 'How Should Pocket Aces Play Against JTs On A 9-8-2 Two-Tone Flop?',
        answer:
          'Bet Around Two-Thirds To Three-Quarters Of The Pot To Charge Straight And Flush Draws While Building The Pot Before Scare Turn Cards Arrive.',
      },
    ],
  },
  {
    slug: 'kk-vs-qq',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Underpair',
    handA: 'KK',
    handAName: 'Pocket Kings',
    handACards: 'Ks,Kh',
    handB: 'QQ',
    handBName: 'Pocket Queens',
    handBCards: 'Qd,Qc',
    winA: 81.05,
    winB: 18.56,
    tie: 0.38,
    equityA: 81.24,
    equityB: 18.76,
    title: 'KK Vs QQ Poker Odds And Equity',
    h1: 'KK Vs QQ Poker Odds And Preflop Equity',
    description:
      'Exact KK Vs QQ Preflop Odds: Pocket Kings Dominates Pocket Queens With {eqA}% Equity ({winA}% Win, {tie}% Tie) Against {eqB}%, Plus Postflop Notes.',
    flopHitNotes: [
      'On Ace-High Flops Without A King Or Queen, Both Hands Drop To Bluff-Catcher Status, Though KK Still Holds {f.aceFlopEq|1}% Equity Against QQ.',
      'Pocket Queens Needs A Queen On The Flop ({f.queenFlop}% Of Flops), Turn, Or River, Or A Running Four-Card Flush To Overtake Kings.',
      'When A King Hits The Flop, QQ Drops To {f.kingFlopEq|1}% Equity, Needing Runner-Runner Quads Or A Backdoor Straight.',
    ],
    strategicTakeaways: [
      'Both Hands Are Core Value Opens And 3-Bets From Every Seat At 6-Max And 9-Max Tables.',
      'Facing A Cold 4-Bet From Under The Gun, KK Always Continues While QQ Frequently Flats In Position At 100BB+ Depth.',
      'On Dry Low Flops In 3-Bet Pots, Pocket Kings Extracts Full Three-Street Value Against Underpairs Like QQ And JJ.',
    ],
    relatedSlugs: ['aa-vs-kk', 'aa-vs-qq', 'jj-vs-tt', 'kk-vs-aks'],
    facts: {
      aceFlopEq: { kind: 'eqGiven', event: { all: [{ ranks: 'A' }, { ranks: 'KQ', max: 0 }] }, value: 'eqA' },
      queenFlop: { kind: 'freq', street: 'flop', event: { ranks: 'Q' } },
      kingFlopEq: { kind: 'eqGiven', event: { ranks: 'K' }, value: 'eqB' },
      queenRiver: { kind: 'freq', street: 'river', event: { ranks: 'Q' } },
    },
    faqs: [
      {
        question: 'What Are The Odds Of Pocket Kings Beating Pocket Queens?',
        answer:
          'Pocket Kings Wins {winA}% Of Five-Card Runouts, Pocket Queens Wins {winB}%, And {tie}% Tie, Producing An {eqA}% To {eqB}% Equity Split.',
      },
      {
        question: 'How Does KK Vs QQ Play When An Ace Falls On The Flop?',
        answer:
          'An Ace-High Flop Slows Down Aggression From Both Players Because Both Ranges Contain AK And AQ, Turning KK Into A Medium-Strength Check-Call Hand.',
      },
      {
        question: 'How Often Does QQ Hit A Set Against KK?',
        answer:
          'Pocket Queens Flops A Set Or Better {f.queenFlop}% Of The Time And Sees At Least One Queen By The River {f.queenRiver|1}% Of The Time.',
      },
    ],
  },
  {
    slug: 'kk-vs-aks',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Dominated Matchup',
    handA: 'KK',
    handAName: 'Pocket Kings',
    handACards: 'Ks,Kh',
    handB: 'AKs',
    handBName: 'Ace-King Suited',
    handBCards: 'Ad,Kd',
    winA: 65.48,
    winB: 33.69,
    tie: 0.82,
    equityA: 65.89,
    equityB: 34.11,
    title: 'KK Vs AKs Poker Odds And Equity',
    h1: 'KK Vs AKs Poker Odds And Preflop Equity',
    description:
      'Exact KK Vs AKs Preflop Odds: Pocket Kings Leads Ace-King Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Ace-Flop Frequency And 5-Bet Strategy.',
    flopHitNotes: [
      'An Ace Falls On The Flop {f.aceFlop}% Of The Time With Three Aces Live In The Deck.',
      'Even Without Pairing The Ace, AKs Gains Extra Equity From Flushes And Broadway Straight Draws (Q-J-T).',
      'KK Blocks One King Out That AKs Would Otherwise Need For Trips, Keeping Kings A {ratio(eqA,eqB)}-To-1 Favorite.',
    ],
    strategicTakeaways: [
      'Pocket Kings Is A Clear {ratio(eqA,eqB)}-To-1 Favorite Over AKs And Should Happily Get All-In Preflop At 100BB Effective.',
      'AKs Still Generates Strong EV By 4-Betting Or 5-Betting Because Its Fold Equity Plus {eqB|1}% Realized Equity Against KK Beats Calling Out Of Position.',
      'AKs Holds The King Of Its Own Suit, So Pocket Kings Can Never Share That Suit, And Every Suit Layout Gives KK The Same {eqA}%.',
    ],
    relatedSlugs: ['kk-vs-ako', 'aa-vs-aks', 'qq-vs-aks', 'aa-vs-kk'],
    facts: {
      aceFlop: { kind: 'freq', street: 'flop', event: { ranks: 'A' } },
      aceRiver: { kind: 'freq', street: 'river', event: { ranks: 'A' } },
    },
    faqs: [
      {
        question: 'What Are The Exact Preflop Odds For KK Vs AKs?',
        answer:
          'Pocket Kings Holds {eqA}% Total Equity ({winA}% Win, {tie}% Tie) Against {eqB}% Total Equity ({winB}% Win) For Ace-King Suited.',
      },
      {
        question: 'How Much Better Is AKs Than AKo Against Pocket Kings?',
        answer:
          'Being Suited Adds {diff(eqB,tools:kk-vs-ako.eqB)} Points Of Equity Against Pocket Kings, Lifting Ace-King From {tools:kk-vs-ako.eqB}% (AKo) Up To {eqB}% (AKs).',
      },
      {
        question: 'How Often Does An Ace Hit The Board Against Pocket Kings?',
        answer:
          'With Three Unseen Aces Remaining Against AK, At Least One Ace Appears By The River {f.aceRiver|1}% Of The Time.',
      },
    ],
  },
  {
    slug: 'kk-vs-ako',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Dominated Matchup',
    handA: 'KK',
    handAName: 'Pocket Kings',
    handACards: 'Ks,Kh',
    handB: 'AKo',
    handBName: 'Ace-King Offsuit',
    handBCards: 'Ad,Kc',
    winA: 69.61,
    winB: 29.6,
    tie: 0.79,
    equityA: 70.01,
    equityB: 29.99,
    title: 'KK Vs AKo Poker Odds And Equity',
    h1: 'KK Vs AKo Poker Odds And Preflop Equity',
    description:
      'Exact KK Vs AKo Preflop Odds: Pocket Kings Holds {eqA}% Equity ({winA}% Win, {tie}% Tie) Against Ace-King Offsuit ({eqB}%), With Flop And Stack-Off Guide.',
    flopHitNotes: [
      'Without A Suited Flush Draw, AKo Must Almost Exclusively Spike One Of Three Live Aces Or Complete A Q-J-T Broadway Straight.',
      'An Ace Appears On The Flop {f.aceFlop}% Of The Time; If The Flop Brings No Ace Or King, KK Jumps To {f.missEq|1}% Equity.',
      'A Four-Card Flush Or Broadway Board Produces The {tie}% Tie Frequency.',
    ],
    strategicTakeaways: [
      'Pocket Kings Is A Massive {eqA}% Favorite Against AKo, Confirming Why Getting KK All-In Preflop Prints Long-Term Value.',
      'AKo Still 4-Bets For Value And Blocker Coverage Because There Are 12 Offsuit Combos That Heavily Block AA And KK.',
      'At Deep 200BB Cash Stacks, Flatting A 4-Bet In Position With AKo Avoids Running Directly Into KK And AA For 200 Big Blinds.',
    ],
    relatedSlugs: ['kk-vs-aks', 'qq-vs-ako', 'jj-vs-ako', 'aa-vs-kk'],
    facts: {
      aceFlop: { kind: 'freq', street: 'flop', event: { ranks: 'A' } },
      missEq: { kind: 'eqGiven', event: { ranks: 'AK', max: 0 }, value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of KK Vs AKo Preflop?',
        answer:
          'Pocket Kings Wins {winA}% Of Runouts, Ace-King Offsuit Wins {winB}%, And {tie}% End In A Split Pot, Giving KK {eqA}% Equity Against {eqB}% For AKo.',
      },
      {
        question: 'Why Does KK Dominate AKo So Much More Than QQ Dominates AKo?',
        answer:
          'Pocket Kings Takes Away Two Of AKo Six Overcard Outs, Leaving AKo With Only Three Aces Instead Of Six Clean Overcards.',
      },
      {
        question: 'Should AKo Call A 5-Bet Shove At 100BB?',
        answer:
          'Against Tight Early-Position Ranges Consisting Almost Exclusively Of AA And KK, AKo Holds Only {class:aa-vs-ako.eqB|1}% Against AA And {class:kk-vs-ako.eqB|1}% Against KK And Can Find Disciplined Folds; Against Button Or Blind Battles, AKo Usually Calls.',
      },
    ],
  },
  {
    slug: 'qq-vs-aks',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Classic Coinflip',
    handA: 'QQ',
    handAName: 'Pocket Queens',
    handACards: 'Qs,Qh',
    handB: 'AKs',
    handBName: 'Ace-King Suited',
    handBCards: 'Ad,Kd',
    winA: 53.59,
    winB: 46.02,
    tie: 0.39,
    equityA: 53.79,
    equityB: 46.21,
    title: 'QQ Vs AKs Poker Odds And Equity',
    h1: 'QQ Vs AKs Poker Odds And Preflop Equity',
    description:
      'Exact QQ Vs AKs Preflop Odds: Pocket Queens Leads Ace-King Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie) In Poker Most Iconic High-Stakes Coinflip.',
    flopHitNotes: [
      'An Ace Or King Appears On The Flop {f.akFlop|1}% Of The Time; On The Other {rest(f.akFlop)|1}% Pocket Queens Usually Keeps The Lead.',
      'Even When AKs Misses Top Pair, It Flops A Four-Card Flush Draw {f.flushDraw|1}% Of The Time And Maintains Six Clean Overcard Outs.',
      'QQ Flops A Set Or Better {f.queenFlop}% Of The Time, Locking AKs Down To Backdoor Flushes Or Broadway Gutshots.',
    ],
    strategicTakeaways: [
      'QQ Vs AKs Is A True {eqA|0}/{eqB|0} Coinflip Where Dead Money From Blinds And Antes Decides Whether Calling A Jam Is Profitable.',
      'In Tournaments With ICM Pressure Near Final Tables, Calling Off A Full Stack With QQ Or AKs Requires Tighter Equity Thresholds Than Chip-EV Cash Games.',
      'Holding The Queen Of AKs Suit (Qd Qh Against Ad Kd) Moves Pocket Queens From {eqA}% To {f.qdBlock}% Equity.',
    ],
    relatedSlugs: ['qq-vs-ako', 'ako-vs-qq', 'jj-vs-aks', 'kk-vs-aks'],
    facts: {
      akFlop: { kind: 'freq', street: 'flop', event: { ranks: 'AK' } },
      flushDraw: { kind: 'freq', street: 'flop', event: { suitOf: 'B', min: 2, max: 2 } },
      queenFlop: { kind: 'freq', street: 'flop', event: { ranks: 'Q' } },
      qdBlock: { kind: 'cards', a: 'Qd,Qh', b: 'Ad,Kd', value: 'eqA' },
    },
    faqs: [
      {
        question: 'Who Is The Favorite In QQ Vs AKs?',
        answer:
          'Pocket Queens Is A Slight Favorite With {eqA}% Equity ({winA}% Win, {tie}% Tie) Compared To {eqB}% Equity ({winB}% Win) For Ace-King Suited.',
      },
      {
        question: 'How Often Does AKs Hit An Ace Or King On The Flop Against QQ?',
        answer:
          'With Six Live Overcards In A 48-Card Remaining Deck, AKs Pairs An Ace Or King On The Flop {f.akFlop|1}% Of The Time.',
      },
      {
        question: 'Is QQ Vs AKs Worth Jamming For 100BB?',
        answer:
          'In Late-Position Cash Game Battles (Cutoff, Button, Blinds), Both QQ And AKs Frequently Stack Off Preflop Because Dead Money And Blocker Removal Make Jamming Positive EV.',
      },
    ],
  },
  {
    slug: 'qq-vs-ako',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Classic Coinflip',
    handA: 'QQ',
    handAName: 'Pocket Queens',
    handACards: 'Qs,Qh',
    handB: 'AKo',
    handBName: 'Ace-King Offsuit',
    handBCards: 'Ad,Kc',
    winA: 56.99,
    winB: 42.66,
    tie: 0.34,
    equityA: 57.16,
    equityB: 42.84,
    title: 'QQ Vs AKo Poker Odds And Equity',
    h1: 'QQ Vs AKo Poker Odds And Preflop Equity',
    description:
      'Exact QQ Vs AKo Preflop Odds: Pocket Queens Leads Ace-King Offsuit {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Flop Odds And Tournament Strategy.',
    flopHitNotes: [
      'Without Flush Outs, AKo Relies Almost Entirely On Its Six Live Ace And King Overcards To Overtake Pocket Queens.',
      'If The Flop Comes Ace-Free And King-Free ({f.noAK|1}% Of Flops), Pocket Queens Equity Rises To {f.noAKEq|1}%.',
      'Queens Blocks Part Of AKo Broadway Straight Outs (A-K-Q-J-T), Giving QQ A Clear {diff(eqA,eqB)} Point Edge Over AKo.',
    ],
    strategicTakeaways: [
      'Pocket Queens Enjoys A Comfortable {eqA}% Edge Over AKo, Making QQ A Strong Preflop 4-Bet Value Hand Against Aggressive 3-Bettors.',
      'When Holding AKo Against A Tight 4-Bet Range, Calling In Position Can Outperform Jamming If Villain Only Calls Jams With QQ+, AK.',
      'In Short-Stack 20BB MTT Spots, Both Hands Are Unconditional Preflop Shoves And Calls.',
    ],
    relatedSlugs: ['qq-vs-aks', 'ako-vs-qq', 'jj-vs-ako', 'kk-vs-ako'],
    facts: {
      noAK: { kind: 'freq', street: 'flop', event: { ranks: 'AK', max: 0 } },
      noAKEq: { kind: 'eqGiven', event: { ranks: 'AK', max: 0 }, value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of Pocket Queens Against Ace-King Offsuit?',
        answer:
          'Pocket Queens Wins {winA}% Of Boards, Ace-King Offsuit Wins {winB}%, And {tie}% Split, Giving QQ {eqA}% Equity Against {eqB}% For AKo.',
      },
      {
        question: 'How Much Equity Does AK Lose By Being Offsuit Against QQ?',
        answer:
          'Ace-King Drops {diff(tools:qq-vs-aks.eqB,eqB)} Points Of Equity Going From Suited ({tools:qq-vs-aks.eqB}%) To Offsuit ({eqB}%) Against Pocket Queens.',
      },
      {
        question: 'Does Pocket Queens Block AKo Straight Outs?',
        answer:
          'Yes. Holding Two Queens Reduces AKo Broadway Straight Combinations By Half, Helping QQ Retain {eqA}% Equity.',
      },
    ],
  },
  {
    slug: 'jj-vs-aks',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Classic Coinflip',
    handA: 'JJ',
    handAName: 'Pocket Jacks',
    handACards: 'Js,Jh',
    handB: 'AKs',
    handBName: 'Ace-King Suited',
    handBCards: 'Ad,Kd',
    winA: 53.68,
    winB: 45.94,
    tie: 0.38,
    equityA: 53.87,
    equityB: 46.13,
    title: 'JJ Vs AKs Poker Odds And Equity',
    h1: 'JJ Vs AKs Poker Odds And Preflop Equity',
    description:
      'Exact JJ Vs AKs Preflop Odds: Pocket Jacks Leads Ace-King Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Postflop Overcard And ICM Guidance.',
    flopHitNotes: [
      'Pocket Jacks Faces Overcards (A, K, Or Q) On {f.overFlop|1}% Of All Flops, Making Postflop Equity Realization Harder Than All-In Preflop Equity.',
      'Against AKs Specifically, Only Aces And Kings Beat JJ Directly ({f.akFlop|1}% Of Flops), Though Queen-High Flops Create Tricky Turn Spots.',
      'When JJ Holds The Jack Of AKs Suit (Jd Jh Against Ad Kd), Pocket Jacks Equity Moves From {eqA}% To {f.jdBlock}%.',
    ],
    strategicTakeaways: [
      'Realizing Pocket Jacks {eqA}% Equity Is Often Easier By Getting All-In Preflop At Short-To-Medium Stacks Than Playing Out Of Position Deep.',
      'At 100BB Cash Games, Pocket Jacks Prefers 3-Betting For Value And Flatting Most 4-Bets In Position.',
      'On A Low Rainbow Flop (8c 5h 2s), JJ Holds {f.b852|1}% Equity Against AKs And Should Bet For Thin Value And Protection.',
    ],
    relatedSlugs: ['jj-vs-ako', 'qq-vs-aks', 'tt-vs-aks', 'jj-vs-tt'],
    facts: {
      overFlop: { kind: 'freq', street: 'flop', event: { ranks: 'AKQ' } },
      akFlop: { kind: 'freq', street: 'flop', event: { ranks: 'AK' } },
      jdBlock: { kind: 'cards', a: 'Jd,Jh', b: 'Ad,Kd', value: 'eqA' },
      b852: { kind: 'board', board: '8c,5h,2s', value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of JJ Vs AKs All-In Preflop?',
        answer:
          'Pocket Jacks Holds {eqA}% Equity ({winA}% Win, {tie}% Tie) Against {eqB}% Equity ({winB}% Win) For Ace-King Suited When Suits Do Not Overlap.',
      },
      {
        question: 'Why Do Players Struggle Playing Pocket Jacks Against AKs Postflop?',
        answer:
          'Even Though JJ Leads Preflop, Aces, Kings, And Queens Fall On Over Half Of Flops, Forcing JJ To Navigate Difficult Check-Call Decisions Without Realizing Full Equity.',
      },
      {
        question: 'Is JJ Almost Identical To QQ Against AKs?',
        answer:
          'Yes. Both QQ ({tools:qq-vs-aks.eqA}%) And JJ ({eqA}%) Are Virtually Identical Favorites Against AKs Because Neither Pair Dominates AKs Six Live Overcards.',
      },
    ],
  },
  {
    slug: 'jj-vs-ako',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Classic Coinflip',
    handA: 'JJ',
    handAName: 'Pocket Jacks',
    handACards: 'Js,Jh',
    handB: 'AKo',
    handBName: 'Ace-King Offsuit',
    handBCards: 'Ad,Kc',
    winA: 57.09,
    winB: 42.58,
    tie: 0.33,
    equityA: 57.25,
    equityB: 42.75,
    title: 'JJ Vs AKo Poker Odds And Equity',
    h1: 'JJ Vs AKo Poker Odds And Preflop Equity',
    description:
      'Exact JJ Vs AKo Preflop Odds: Pocket Jacks Beats Ace-King Offsuit {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Flop Overcard Rates And MTT Tips.',
    flopHitNotes: [
      'Without Suited Flush Equity, AKo Holds {learn:jj-vs-ako.eqB}% Against Pocket Jacks Averaged Over Every Suit Pairing.',
      'An Ace Or King Hits The Flop {f.akFlop|1}% Of The Time; Across Every Other Flop, JJ Holds {f.noAKEq|1}% Equity.',
      'JJ Blocks Two Jacks Needed For AKo Broadway Straight, Keeping Jacks Safely Ahead In The Race.',
    ],
    strategicTakeaways: [
      'In Multi-Table Tournaments Under 40BB, Calling A Shove With JJ Against A Range Heavily Weighted Toward AKo Is Strongly Profitable.',
      'In Deep Cash Games, Beware Turning JJ Into A Bluff-Catcher On Ace-King-X Runouts Where AKo Hits Two Pair Or Top Pair.',
      'Sizing 3-Bets Larger Out Of Position With JJ Helps Deny Realization To Offsuit Broadways Like AKo And AQo.',
    ],
    relatedSlugs: ['jj-vs-aks', 'qq-vs-ako', '99-vs-ako', 'jj-vs-tt'],
    facts: {
      akFlop: { kind: 'freq', street: 'flop', event: { ranks: 'AK' } },
      noAKEq: { kind: 'eqGiven', event: { ranks: 'AK', max: 0 }, value: 'eqA' },
    },
    faqs: [
      {
        question: 'Who Wins More Often Between JJ And AKo?',
        answer:
          'Pocket Jacks Wins {winA}% Of Runouts, Ace-King Offsuit Wins {winB}%, And {tie}% Split, Giving JJ A {eqA}% To {eqB}% Advantage.',
      },
      {
        question: 'Why Does JJ Have Nearly The Same Equity Against AKo As QQ?',
        answer:
          'Both QQ And JJ Block Exactly One Card Of AKo Broadway Straight And Face Six Live Overcards, Leaving QQ At {tools:qq-vs-ako.eqA}% And JJ At {eqA}%.',
      },
      {
        question: 'Should I Jam JJ Preflop For 30BB In A Tournament?',
        answer:
          'Yes. At 30BB Effective Depth, Pocket Jacks Is Well Ahead Of Standard Open-Call And 3-Bet-Jam Ranges Including AKo, AQs, And Smaller Pairs.',
      },
    ],
  },
  {
    slug: 'tt-vs-aks',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Classic Coinflip',
    handA: 'TT',
    handAName: 'Pocket Tens',
    handACards: '10s,10h',
    handB: 'AKs',
    handBName: 'Ace-King Suited',
    handBCards: 'Ad,Kd',
    winA: 53.71,
    winB: 45.92,
    tie: 0.36,
    equityA: 53.89,
    equityB: 46.11,
    title: 'TT Vs AKs Poker Odds And Equity',
    h1: 'TT Vs AKs Poker Odds And Preflop Equity',
    description:
      'Exact TT Vs AKs Preflop Odds: Pocket Tens Leads Ace-King Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), Explaining Why Tens Edges Out Suited Big Slick.',
    flopHitNotes: [
      'Pocket Tens Blocks Two Tens Crucial To AKs Broadway Straight (A-K-Q-J-T), Keeping TT At {eqA}% Equity.',
      'TT Flops A Set Or Better {f.tenFlop}% Of The Time While AKs Sees An Ace, A King, Or Two Or More Of Its Suit On {f.akOrDraw|1}% Of Flops.',
      'A Low Paired Board Like 6-6-2 Virtually Locks Up The Pot For Tens Unless AKs Turns Or Rivers A High Card Or Flush.',
    ],
    strategicTakeaways: [
      'At 25BB To 35BB Tournament Stacks, Pocket Tens Is A Standard 3-Bet Jam Against Late-Position Opens Because It Flips Ahead Of AKs And Dominates Smaller Pairs.',
      'At 100BB Cash Depth, Calling 3-Bets In Position With TT Realizes Equity Cleanly Without Getting Crushed By JJ+.',
      'Never Assume AKs Is A Favorite Over Medium Pairs: Even Suited AK Trails Every Pair From 66 Through QQ.',
    ],
    relatedSlugs: ['jj-vs-aks', '99-vs-ako', 'jj-vs-tt', 'ako-vs-22'],
    facts: {
      tenFlop: { kind: 'freq', street: 'flop', event: { ranks: 'T' } },
      akOrDraw: { kind: 'freq', street: 'flop', event: { any: [{ ranks: 'AK' }, { suitOf: 'B', min: 2 }] } },
    },
    faqs: [
      {
        question: 'What Are The Odds Of TT Vs AKs Preflop?',
        answer:
          'Pocket Tens Wins {winA}% Of Runouts, Ace-King Suited Wins {winB}%, And {tie}% Split, Giving TT {eqA}% Total Equity Against {eqB}% For AKs.',
      },
      {
        question: 'Why Does TT Perform Slightly Better Against AKs Than 99 Does?',
        answer:
          'Pocket Tens Removes Two Tens From The Deck, Directly Blocking AKs Broadway Straight Outs And Holding {diff(eqA,tools:99-vs-aks.eqA)} Points More Equity Than Pocket Nines ({tools:99-vs-aks.eqA}%).',
      },
      {
        question: 'Is Pocket Tens A Coin Flip Against AKs?',
        answer:
          'Yes. At {eqA}% Vs {eqB}%, TT Vs AKs Is One Of Poker Classic Preflop Races Where Pot Odds And Stack Depth Drive The Decision.',
      },
    ],
  },
  {
    slug: 'aks-vs-aqo',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Dominated Matchup',
    handA: 'AKs',
    handAName: 'Ace-King Suited',
    handACards: 'As,Ks',
    handB: 'AQo',
    handBName: 'Ace-Queen Offsuit',
    handBCards: 'Ah,Qd',
    winA: 73.35,
    winB: 22.24,
    tie: 4.41,
    equityA: 75.56,
    equityB: 24.44,
    title: 'AKs Vs AQo Poker Odds And Equity',
    h1: 'AKs Vs AQo Poker Odds And Preflop Equity',
    description:
      'Exact AKs Vs AQo Preflop Odds: Ace-King Suited Dominates Ace-Queen Offsuit {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Reverse Implied Odds Analysis.',
    flopHitNotes: [
      'On Ace-High Flops, AQo Has Only Three Clean Queen Outs To Beat AKs Top Pair Top Kicker, Creating Severe Reverse Implied Odds.',
      'Exactly {tie}% Of All Runouts Result In A Chop Because The Board Plays A Higher Pair, Straight, Or Flush.',
      'Suited AKs Holds {diff(eqA,tools:ako-vs-aqo.eqA)} Points More Than Offsuit AKo Does Against AQo ({tools:ako-vs-aqo.eqA}%) In This Dominated Ace Battle.',
    ],
    strategicTakeaways: [
      'Ace-Queen Offsuit Should Avoid Stacking Off Preflop At 100BB Against Tight Early-Position 4-Bets Where AK Dominates Its Range.',
      'When Both Hands Flop Top Pair On An Ace-High Dry Board, AKs Can Value-Bet Three Streets Confidently While AQo Should Control The Pot.',
      'In Button Vs Big Blind 3-Bet Pots, AQo Still Defends Profitably Because Villain 3-Bet Range Is Much Wider Than AK.',
    ],
    relatedSlugs: ['aks-vs-kqs', 'aa-vs-aks', '88-vs-aqs', 'qq-vs-aks'],
    faqs: [
      {
        question: 'What Are The Odds Of AKs Against AQo Preflop?',
        answer:
          'Ace-King Suited Wins {winA}% Of Runouts, Ace-Queen Offsuit Wins {winB}%, And {tie}% End In A Split Pot, Giving AKs {eqA}% Equity Against {eqB}% For AQo.',
      },
      {
        question: 'Why Is The Tie Rate So High In AKs Vs AQo?',
        answer:
          'Because Both Hands Share An Ace, Any Double-Paired Board, High Straight Board, Or Ace-High Board With Higher Kicker Cards Produces A {tie}% Chop Frequency.',
      },
      {
        question: 'How Should AQo Play On An A-8-3 Rainbow Flop Facing A 3-Bet?',
        answer:
          'Call Flop And Evaluate Turn Sizing Carefully. Avoid Raising For Value On Ace-High Boards Where Worse Hands Fold And AK Or Sets Continue.',
      },
    ],
  },
  {
    slug: 'aks-vs-kqs',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Dominated Matchup',
    handA: 'AKs',
    handAName: 'Ace-King Suited',
    handACards: 'As,Ks',
    handB: 'KQs',
    handBName: 'King-Queen Suited',
    handBCards: 'Kh,Qh',
    winA: 70.85,
    winB: 27.99,
    tie: 1.16,
    equityA: 71.43,
    equityB: 28.57,
    title: 'AKs Vs KQs Poker Odds And Equity',
    h1: 'AKs Vs KQs Poker Odds And Preflop Equity',
    description:
      'Exact AKs Vs KQs Preflop Odds: Ace-King Suited Dominates King-Queen Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With King-High Flop Strategy.',
    flopHitNotes: [
      'AKs Holds Ace-High Domination Over KQs While Both Hands Share A King, Limiting KQs To Three Live Queens Plus Flush And Straight Outs.',
      'On King-High Flops, KQs Suffers Steep Reverse Implied Odds Because Top Pair Good Kicker Pays Off AKs Across Multiple Streets.',
      'Unlike AKs Vs AQo, KQs Keeps Live Suited Flush Equity Of Its Own When Suits Do Not Match, Reaching {eqB}% Total Equity.',
    ],
    strategicTakeaways: [
      'KQs Is A Strong 3-Bet Call In Position At 100BB, But Should Rarely 4-Bet/Call Off Against Tight Ranges Packed With AK And KK.',
      'On King-High Wet Boards, KQs Should Mix Check-Calls Rather Than Raising For Thin Value Into AKs.',
      'AKs Should Continue Value Betting King-High Runouts Because KQs, KJs, And KTs Frequently Call Down.',
    ],
    relatedSlugs: ['aks-vs-aqo', 'aks-vs-jts', 'kk-vs-aks', 'aa-vs-aks'],
    faqs: [
      {
        question: 'What Is The Exact Equity Of AKs Vs KQs?',
        answer:
          'Ace-King Suited Holds {eqA}% Equity ({winA}% Win, {tie}% Tie) Against {eqB}% Equity ({winB}% Win) For King-Queen Suited With Unblocked Suits.',
      },
      {
        question: 'Why Does KQs Have Higher Equity Against AKs Than AQo Does?',
        answer:
          'King-Queen Suited Has Live Flush Possibilities And More Straight Combinations (Q-J-T-9), Lifting It To {eqB}% Compared To {tools:aks-vs-aqo.eqB}% For Offsuit AQo.',
      },
      {
        question: 'Should You Fold KQs To A 3-Bet?',
        answer:
          'Almost Never In Position At 100BB. Even Though AKs Dominates KQs, Standard 3-Bet Ranges Include Many Suited Wheel Aces, Pocket Pairs, And Connectors That KQs Plays Well Against.',
      },
    ],
  },
  {
    slug: 'aks-vs-jts',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Suited Connector Vs Big Hand',
    handA: 'AKs',
    handAName: 'Ace-King Suited',
    handACards: 'As,Ks',
    handB: 'JTs',
    handBName: 'Jack-Ten Suited',
    handBCards: 'Jh,10h',
    winA: 61.02,
    winB: 38.5,
    tie: 0.48,
    equityA: 61.26,
    equityB: 38.74,
    title: 'AKs Vs JTs Poker Odds And Equity',
    h1: 'AKs Vs JTs Poker Odds And Preflop Equity',
    description:
      'Exact AKs Vs JTs Preflop Odds: Ace-King Suited Holds {eqA}% Equity ({winA}% Win, {tie}% Tie) Against Jack-Ten Suited ({eqB}%), Plus Flop Playability Tips.',
    flopHitNotes: [
      'JTs Holds Two Live Cards And Strong Straight Plus Flush Connectivity, Keeping Its Preflop Equity At {eqB}% Against AKs.',
      'If Both Hands Share The Same Suit, AKs Dominates The Flush And Jumps From {eqA}% To {f.sameSuit}% Equity (As Ks Against Js Ts).',
      'JTs Pairs A Jack Or Ten On {f.jtFlop|1}% Of Flops And Adds Straight And Flush Draws On Top, Realizing Equity Smoothly In Position.',
    ],
    strategicTakeaways: [
      'This {eqA|0}/{eqB|0} Split Explains Why Suited Connectors Like JTs Are Profitable In-Position Defenses Against Wide 3-Bets.',
      'AKs Should Apply Pressure On Ace-High, King-High, And Queen-High Boards Where It Retains Significant Range And Nut Advantage.',
      'On Middle Connected Flops (9-8-7 Or J-9-4), AKs Must Exercise Caution Against JTs Check-Raises.',
    ],
    relatedSlugs: ['aks-vs-76s', 'aa-vs-jts', 'aks-vs-kqs', 'aks-vs-aqo'],
    facts: {
      sameSuit: { kind: 'cards', a: 'As,Ks', b: 'Js,10s', value: 'eqA' },
      jtFlop: { kind: 'freq', street: 'flop', event: { ranks: 'JT' } },
    },
    faqs: [
      {
        question: 'What Are The Exact Odds Of AKs Vs JTs Preflop?',
        answer:
          'With Different Suits, Ace-King Suited Wins {winA}% Of Boards, Jack-Ten Suited Wins {winB}%, And {tie}% Tie, Yielding A {eqA}% To {eqB}% Equity Split.',
      },
      {
        question: 'Why Does JTs Do So Well Against AKs?',
        answer:
          'Because JTs Is Completely Undominated By AKs, Any Jack, Ten, Flush, Or Non-Broadway Straight Can Beat Unpaired Ace-King.',
      },
      {
        question: 'What Happens When AKs And JTs Are The Same Suit?',
        answer:
          'When Both Hands Share A Suit, AKs Holds The Nut Flush Blocker And Dominates Flush-Over-Flush Runouts, Boosting AKs Equity To {f.sameSuit}%.',
      },
    ],
  },
  {
    slug: 'aks-vs-76s',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Suited Connector Vs Big Hand',
    handA: 'AKs',
    handAName: 'Ace-King Suited',
    handACards: 'As,Ks',
    handB: '76s',
    handBName: 'Seven-Six Suited',
    handBCards: '7h,6h',
    winA: 60.14,
    winB: 39.42,
    tie: 0.44,
    equityA: 60.36,
    equityB: 39.64,
    title: 'AKs Vs 76s Poker Odds And Equity',
    h1: 'AKs Vs 76s Poker Odds And Preflop Equity',
    description:
      'Exact AKs Vs 76s Preflop Odds: Ace-King Suited Leads Seven-Six Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Live-Card And Flop Texture Notes.',
    flopHitNotes: [
      'Like JTs, Seven-Six Suited Has Zero Rank Domination Against AKs And Retains {eqB}% Equity Across Non-Overlapping Suits.',
      'Unlike JTs, 76s Makes Straight Runouts Completely Independent Of AKs Broadway Cards, Avoiding Cooler Straight-Over-Straight Spots.',
      'When AKs Misses The Flop Completely ({f.missAK|1}% Of Flops), Any Pair Of Sevens Or Sixes Turns 76s Into A Heavy Favorite.',
    ],
    strategicTakeaways: [
      '76s Is A Staple Deep-Stack 3-Bet Call And Occasional 3-Bet Bluff Because It Performs Surprisingly Well Against Unpaired Big Slick.',
      'AKs Must Respect Raises On Low Connected Boards (8-5-4, 7-6-2) Where Suited Connectors Hold The Nut Advantage.',
      'At Short 15BB Stacks, AKs Dominates Because 76s Cannot Rely On Deep Postflop Implied Odds.',
    ],
    relatedSlugs: ['aks-vs-jts', 'aa-vs-jts', 'ako-vs-22', 'aks-vs-kqs'],
    facts: {
      missAK: { kind: 'freq', street: 'flop', event: { ranks: 'AK', max: 0 } },
    },
    faqs: [
      {
        question: 'How Much Equity Does 76s Have Against AKs?',
        answer:
          'Seven-Six Suited Holds {eqB}% Equity ({winB}% Win, {tie}% Tie) Against Ace-King Suited ({eqA}% Equity) When Both Hands Have Different Suits.',
      },
      {
        question: 'Does 76s Have Better Equity Against AKs Than AQo Does?',
        answer:
          'Yes! Because 76s Is Completely Undominated ({eqB}%), It Holds {diff(eqB,tools:aks-vs-aqo.eqB)} Points More Preflop Equity Against AKs Than Dominated AQo ({tools:aks-vs-aqo.eqB}%).',
      },
      {
        question: 'Why Do Pros 3-Bet 76s Sometimes In Cash Games?',
        answer:
          '76s Provides Board Coverage On Low Flops And Retains {eqB}% Equity Even When Called By Premium Hands Like AKs.',
      },
    ],
  },
  {
    slug: 'ako-vs-22',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Classic Coinflip',
    handA: 'AKo',
    handAName: 'Ace-King Offsuit',
    handACards: 'As,Kh',
    handB: '22',
    handBName: 'Pocket Deuces',
    handBCards: '2d,2c',
    winA: 46.67,
    winB: 52.75,
    tie: 0.58,
    equityA: 46.96,
    equityB: 53.04,
    title: 'AKo Vs 22 Poker Odds And Equity',
    h1: 'AKo Vs 22 Poker Odds And Preflop Equity',
    description:
      'Exact AKo Vs 22 Preflop Odds: Pocket Deuces Edges Out Ace-King Offsuit {eqB}% To {eqA}% ({winB}% Win, {tie}% Tie) In One Of Poker Closest Coinflips.',
    flopHitNotes: [
      'AKo Vs 22 Is Poker Closest True Coinflip: Pocket Deuces Leads By {diff(eqB,eqA)} Points ({eqB}% Vs {eqA}%).',
      'Even Without Pairing An Ace Or King, AKo Can Counterfeit Pocket Deuces Whenever The Board Double-Pairs Above Twos.',
      'A Paired Flop Like 9-9-4 Gives AKo Additional Counterfeit Outs On Turn And River Beyond Its Six Overcards.',
    ],
    strategicTakeaways: [
      'Although 22 Leads Heads-Up All-In By {diff(eqB,eqA)} Points, AKo Is A Far Superior Overall Hand Because It Realizes Equity Postflop And Dominates Smaller Aces.',
      'Pocket Deuces Should Rarely Call Deep 3-Bets Purely To Flip; Its Main Value Comes From Set-Mining At High Stack-To-Pot Ratios Or Shoving Short Stacks.',
      'At 12BB To 18BB Tournament Stacks, Pocket Deuces Becomes A High-Frequency Open-Shove Because Fold Equity Plus {eqB}% Equity When Called By AKo Prints Chips.',
    ],
    relatedSlugs: ['99-vs-ako', 'jj-vs-ako', 'qq-vs-ako', 'tt-vs-aks'],
    faqs: [
      {
        question: 'Is 22 Actually A Favorite Over AKo?',
        answer:
          'Yes, By A Razor-Thin Margin. Pocket Deuces Holds {eqB}% Equity ({winB}% Win, {tie}% Tie) Against {eqA}% Equity ({winA}% Win) For Ace-King Offsuit.',
      },
      {
        question: 'How Can AKo Beat 22 Without Hitting An Ace Or King?',
        answer:
          'If The Board Runs Out Two Higher Pairs (Such As 9-9-7-7-4), Pocket Deuces Is Counterfeited And AKo Ace Kicker Wins The Pot.',
      },
      {
        question: 'Does AKs Beat Pocket Deuces Preflop?',
        answer:
          'Yes. Being Suited Shifts Ace-King Ahead Of Pocket Deuces To {tools:22-vs-aks.eqB}% Equity (Ad Kd Against 2s 2h) Thanks To Flush Potential Plus Counterfeit Outs.',
      },
    ],
  },
  {
    slug: 'ako-vs-qq',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Classic Coinflip',
    handA: 'AKo',
    handAName: 'Ace-King Offsuit',
    handACards: 'As,Kh',
    handB: 'QQ',
    handBName: 'Pocket Queens',
    handBCards: 'Qd,Qc',
    winA: 42.66,
    winB: 56.99,
    tie: 0.34,
    equityA: 42.84,
    equityB: 57.16,
    title: 'AKo Vs QQ Poker Odds And Equity',
    h1: 'AKo Vs QQ Poker Odds And Preflop Equity',
    description:
      'Exact AKo Vs QQ Preflop Odds: Ace-King Offsuit Holds {eqA}% Equity ({winA}% Win, {tie}% Tie) Against Pocket Queens ({eqB}%), Plus 4-Bet All-In Math.',
    flopHitNotes: [
      'AKo Pairs An Ace Or King On {f.akFlop|1}% Of Flops And Wins Roughly {winA}% By The River When Both Players Run Five Cards.',
      'If The Flop Brings No Ace Or King, AKo Drops To {f.missEq|1}% Equity With Two Cards To Come.',
      'AKo Needs {ratio(eqB,eqA)}-To-1 Pot Odds To Call A Preflop All-In Directly Against A Known Pocket Queens.',
    ],
    strategicTakeaways: [
      'AKo Gains Substantial Preflop Value From Blocking Half Of All AA And KK Combos Even Though It Trails QQ {eqA|0}/{eqB|0}.',
      'With Dead Money From Blinds, Antes, And An Initial Raise, 4-Betting Or Calling A Shove With AKo Often Easily Clears The {eqA}% Equity Bar.',
      'Postflop, AKo Plays Aggressively On Ace-High And King-High Textures While Checking Back Many Low Connected Boards.',
    ],
    relatedSlugs: ['qq-vs-ako', 'qq-vs-aks', 'kk-vs-ako', 'jj-vs-ako'],
    facts: {
      akFlop: { kind: 'freq', street: 'flop', event: { ranks: 'AK' } },
      missEq: { kind: 'eqGiven', event: { ranks: 'AK', max: 0 }, value: 'eqA' },
      akTurn: { kind: 'freq', street: 'turn', event: { ranks: 'AK' } },
    },
    faqs: [
      {
        question: 'What Are The Odds Of AKo Beating QQ?',
        answer:
          'Ace-King Offsuit Wins {winA}% Of All-In Runouts, Loses {winB}% To Pocket Queens, And Ties {tie}%, Giving AKo {eqA}% Total Equity.',
      },
      {
        question: 'Is Calling An All-In With AKo Profitable If You Suspect QQ?',
        answer:
          'If The Pot Offers Better Than {eqA|1}% Break-Even Odds ({ratio(eqB,eqA)} To 1) Or Villain Range Includes AK And Bluffs, Calling Is Mathematically Profitable.',
      },
      {
        question: 'How Often Does AKo Hit A Pair By The Turn Against QQ?',
        answer:
          'Holding Six Live Overcards, AKo Pairs An Ace Or King By The Turn {f.akTurn|1}% Of The Time.',
      },
    ],
  },
  {
    slug: 'aa-vs-72o',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Dominated Matchup',
    handA: 'AA',
    handAName: 'Pocket Aces',
    handACards: 'As,Ah',
    handB: '72o',
    handBName: 'Seven-Two Offsuit',
    handBCards: '7d,2c',
    winA: 87.24,
    winB: 12.4,
    tie: 0.36,
    equityA: 87.42,
    equityB: 12.58,
    title: 'AA Vs 72o Poker Odds And Equity',
    h1: 'AA Vs 72o Poker Odds And Preflop Equity',
    description:
      'Exact AA Vs 72o Preflop Odds: Pocket Aces Leads Seven-Two Offsuit {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), Breaking Down The Best Vs Worst Holdem Hand.',
    flopHitNotes: [
      'Seven-Two Offsuit Cannot Make A Five-Card Straight Using Both Hole Cards And Has No Suited Flush Potential, Leaving It At Just {eqB}% Equity.',
      '72o Flops Two Pair Or Better {f.twoPairPlus|1}% Of The Time, Its Primary Path To Cracking Pocket Aces.',
      'Even Against The Worst Starting Hand In Poker, Pocket Aces Still Loses About 1 In Every {inv(winB)} All-In Showdowns.',
    ],
    strategicTakeaways: [
      'The 7-2 Bounty Side Game Incentivizes Loose Bluffs, So Pocket Aces Should Induce Action Rather Than Over-Betting Too Early Against Wild Opponents.',
      'Notice That 72o ({eqB}%) Holds Less Equity Against AA Than Suited Connectors Like JTs ({tools:aa-vs-jts.eqB}%), By {diff(tools:aa-vs-jts.eqB,eqB)} Percentage Points.',
      'Understanding Why AA Loses {winB|1}% Of All-Ins Even To 72o Builds Mental Game Resilience Against Short-Term Variance.',
    ],
    relatedSlugs: ['aa-vs-jts', 'aa-vs-kk', 'aa-vs-aks', 'q8o-vs-random'],
    facts: {
      twoPairPlus: { kind: 'freq', street: 'flop', event: { made: 'B', atLeast: 'twoPair' } },
      a2o: { kind: 'cards', a: 'As,Ah', b: 'Ad,2c', value: 'eqB' },
      a3o: { kind: 'cards', a: 'As,Ah', b: 'Ad,3c', value: 'eqB' },
    },
    faqs: [
      {
        question: 'How Often Does 72o Beat Pocket Aces?',
        answer:
          'Seven-Two Offsuit Beats Pocket Aces {winB}% Of The Time And Splits {tie}% Of The Time, Giving 72o {eqB}% Total Preflop Equity Against {eqA}% For AA.',
      },
      {
        question: 'Is 72o The Worst Possible Hand Against Pocket Aces?',
        answer:
          'No. Dominated Offsuit Aces Like A2o Or A3o Actually Have Even Less Equity Against AA (A2o Holds {f.a2o}% And A3o {f.a3o}% With Ad 2c And Ad 3c) Because AA Dominates Their Ace And Leaves Almost No Pair Outs.',
      },
      {
        question: 'Why Do Cash Games Run The 7-2 Game?',
        answer:
          'The 7-2 Side Game Pays A Bounty From Every Player Whenever Someone Wins A Pot With 7-2, Creating Action While Still Punishing Players Who Run Into Pocket Aces.',
      },
    ],
  },
  {
    slug: 'q8o-vs-random',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Hand Vs Random Range',
    handA: 'Q8o',
    handAName: 'Queen-Eight Offsuit',
    handACards: 'Qs,8h',
    handB: 'Random',
    handBName: 'Random Holdem Hand',
    handBCards: '',
    winA: 51.93,
    winB: 44.73,
    tie: 3.34,
    equityA: 53.6,
    equityB: 46.4,
    title: 'Q8o Vs Random Hand Poker Odds',
    h1: 'Q8o Vs Random Hand Poker Odds And Equity',
    description:
      'Exact Q8o Vs Random Hand Odds: Queen-Eight Offsuit Holds {eqA}% Preflop Equity ({winA}% Win, {tie}% Tie) Heads-Up, With Position And Fold Guidance.',
    flopHitNotes: [
      'Q8o Pairs A Queen Or Eight On {f.pairFlop|1}% Of Flops, Yet Frequently Suffers From Kicker Domination Against Better Queens (AQ, KQ, QJ, QT).',
      'Because It Is Offsuit With A Three-Card Gap, Q8o Flops Few Straight Draws, And It Holds A Flush Draw Only On A Monotone Flop Of One Of Its Suits ({f.flushDraw|1}% Of Flops).',
      'Its {eqA}% Raw Heads-Up Equity Shrinks Rapidly In Multiway Pots Where Better High Cards Enter.',
    ],
    strategicTakeaways: [
      'Fold Q8o From Early, Middle, And Cutoff Seats In 6-Max And 9-Max Cash Games.',
      'Q8o Becomes Playable Primarily In Button Opens Against Tight Blinds, Small Blind Vs Big Blind Battles, Or Heads-Up Play.',
      'In Big Blind Defense Against A Min-Raise At 100BB, Q8o Usually Calls Against Button Opens And Folds Against Early-Position Opens.',
    ],
    relatedSlugs: ['q9o-vs-random', 'k5s-vs-random', 'k7s-vs-random', 'aa-vs-72o'],
    facts: {
      pairFlop: { kind: 'freq', street: 'flop', event: { ranks: 'Q8' } },
      flushDraw: { kind: 'freq', street: 'flop', event: { any: [{ suitOf: 'A', min: 3, max: 3 }, { suitOf: 'A2', min: 3, max: 3 }] } },
    },
    faqs: [
      {
        question: 'What Is Queen-Eight Offsuit Equity Against A Random Hand?',
        answer:
          'Queen-Eight Offsuit Holds {eqA}% Equity Heads-Up Against A Random Holdem Hand, Winning {winA}% Outright, Losing {winB}%, And Splitting {tie}% Of Pots.',
      },
      {
        question: 'Should I Open Q8o From Early Or Middle Position?',
        answer:
          'No. Although Q8o Holds {eqA}% Against One Random Hand, Facing Five To Eight Players Behind Guarantees Domination By Stronger Queens, Kings, And Aces.',
      },
      {
        question: 'When Is Q8o Profitable To Play?',
        answer:
          'Q8o Is Profitable In Heads-Up Pots, Blind-Vs-Blind Steals, And Late-Stage Short-Stack Button Shoves Where Fold Equity Complements Its {eqA|1}% Raw Equity.',
      },
    ],
  },
  {
    slug: 'k5s-vs-random',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Hand Vs Random Range',
    handA: 'K5s',
    handAName: 'King-Five Suited',
    handACards: 'Ks,5s',
    handB: 'Random',
    handBName: 'Random Holdem Hand',
    handBCards: '',
    winA: 53.83,
    winB: 42.25,
    tie: 3.92,
    equityA: 55.79,
    equityB: 44.21,
    title: 'K5s Vs Random Hand Poker Odds',
    h1: 'K5s Vs Random Hand Poker Odds And Equity',
    description:
      'Exact K5s Vs Random Hand Odds: King-Five Suited Holds {eqA}% Equity ({winA}% Win, {tie}% Tie) Heads-Up, With King-High Flush And Late-Position Strategy.',
    flopHitNotes: [
      'K5s Flops A Four-Card Flush Draw {f.flushDraw|1}% Of The Time And A Made Flush {f.flush}% Of The Time.',
      'Pairing A King Gives Top Pair With A Weak Kicker, So Pot Control Matters Against Larger 3-Bet Ranges Containing AK, KQ, And KJ.',
      'The Suited Property Adds {diff(eqA,f.offsuit)} Points Of Raw Equity Over K5o ({f.offsuit}%) And Much Stronger Postflop Playability.',
    ],
    strategicTakeaways: [
      'Open-Raise K5s Consistently From The Cutoff, Button, And Small Blind In 6-Max Cash Games And Tournaments.',
      'K5s Makes An Effective Light 3-Bet Bluff From The Button Or Small Blind Because The King Blocks KK And AK While Retaining Flush Equity When Called.',
      'Fold K5s From Under The Gun In Full-Ring 9-Max Cash Games To Avoid Multiway Kicker Traps.',
    ],
    relatedSlugs: ['k7s-vs-random', 'a3s-vs-random', 'a9s-vs-random', 'q9o-vs-random'],
    facts: {
      flushDraw: { kind: 'freq', street: 'flop', event: { suitOf: 'A', min: 2, max: 2 } },
      flush: { kind: 'freq', street: 'flop', event: { suitOf: 'A', min: 3 } },
      offsuit: { kind: 'cards', a: 'Ks,5h', b: '', value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Is K5s Equity Against A Random Starting Hand?',
        answer:
          'King-Five Suited Holds {eqA}% Total Equity Against One Random Hand, Winning {winA}% Outright, Losing {winB}%, And Tying {tie}% Of Runouts.',
      },
      {
        question: 'Why Do Solvers Prefer K5s Over K7o?',
        answer:
          'Even Though K7o Has A Slightly Higher Kicker, K5s Can Make King-High Flushes And Realizes Far More Postflop Equity In Single-Raised And 3-Bet Pots.',
      },
      {
        question: 'Is K5s A Good Hand To 3-Bet Bluff Preflop?',
        answer:
          'Yes. Holding A King Blocks Premium Continuing Hands (KK, AK, KQ) And Having A Suited Hand Gives Playable Flush Draws When Villain Calls.',
      },
    ],
  },
  {
    slug: 'a9s-vs-random',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Hand Vs Random Range',
    handA: 'A9s',
    handAName: 'Ace-Nine Suited',
    handACards: 'As,9s',
    handB: 'Random',
    handBName: 'Random Holdem Hand',
    handBCards: '',
    winA: 61.51,
    winB: 35.95,
    tie: 2.54,
    equityA: 62.78,
    equityB: 37.22,
    title: 'A9s Vs Random Hand Poker Odds',
    h1: 'A9s Vs Random Hand Poker Odds And Equity',
    description:
      'Exact A9s Vs Random Hand Odds: Ace-Nine Suited Holds {eqA}% Equity ({winA}% Win, {tie}% Tie) Heads-Up, With Nut Flush Value And 6-Max Opening Strategy.',
    flopHitNotes: [
      'A9s Holds Nut-Flush Potential On Every Two-Tone Flop Matching Its Suit (A Four-Card Flush Draw On {f.flushDraw|1}% Of Flops).',
      'On Ace-High Boards, A9s Beats All Smaller Aces (A8 Through A2) While Retaining Strong Turn Barrel Equity.',
      'With {eqA}% Raw Heads-Up Equity, A9s Sits Among The Stronger Suited Aces.',
    ],
    strategicTakeaways: [
      'Open-Raise A9s From Every Seat In 6-Max Cash Games And From Middle Position Onward In Full-Ring Games.',
      'Defend A9s Against 3-Bets In Position Because Nut Flush Draws And Top Pair Realize Equity Reliably At 100BB.',
      'In Tournaments Under 20BB, A9s Is A High-Value Push-Or-Call Hand Against Cutoff, Button, And Small Blind Shoves.',
    ],
    relatedSlugs: ['a3s-vs-random', 'k7s-vs-random', 'aks-vs-aqo', '88-vs-aqs'],
    facts: {
      flushDraw: { kind: 'freq', street: 'flop', event: { suitOf: 'A', min: 2, max: 2 } },
    },
    faqs: [
      {
        question: 'What Are The Odds Of A9s Against A Random Hand?',
        answer:
          'Ace-Nine Suited Holds {eqA}% Equity Against A Random Starting Hand, Winning {winA}% Outright, Losing {winB}%, And Splitting {tie}% Of Runouts.',
      },
      {
        question: 'Should You Open A9s Under The Gun In 6-Max?',
        answer:
          'Yes. Standard 100BB 6-Max GTO Ranges Open A9s Every Time From Under The Gun Thanks To Its Nut Flush Potential And Strong Ace Blocker.',
      },
      {
        question: 'How Does A9s Compare To ATo?',
        answer:
          'While ATo Holds Slightly More Raw Pair Kicker Strength, A9s Often Outperforms ATo Postflop Because Suited Nut Flush Draws Generate High-EV Semi-Bluffs And Implied Odds.',
      },
    ],
  },
  {
    slug: 'a3s-vs-random',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Hand Vs Random Range',
    handA: 'A3s',
    handAName: 'Ace-Three Suited',
    handACards: 'As,3s',
    handB: 'Random',
    handBName: 'Random Holdem Hand',
    handBCards: '',
    winA: 56.34,
    winB: 39.89,
    tie: 3.77,
    equityA: 58.22,
    equityB: 41.78,
    title: 'A3s Vs Random Hand Poker Odds',
    h1: 'A3s Vs Random Hand Poker Odds And Equity',
    description:
      'Exact A3s Vs Random Hand Odds: Ace-Three Suited Holds {eqA}% Equity ({winA}% Win, {tie}% Tie) Heads-Up, Covering Wheel Straight And 3-Bet Bluff Strategy.',
    flopHitNotes: [
      'A3s Combines Nut Flush Potential (A Four-Card Flush Draw On {f.flushDraw|1}% Of Flops) With Hidden Wheel Straight Outs (A-2-3-4-5).',
      'Its High {tie}% Tie Frequency Comes From Ace-High Boards Where The Board Plays Three Kickers Higher Than A Three.',
      'Even On Low Flops Like 5-4-2 Or 6-4-2, A3s Flops A Straight Or Open-Ended Draw Plus Overcard Equity.',
    ],
    strategicTakeaways: [
      'Suited Wheel Aces (A5s, A4s, A3s, A2s) Are Solver Favorites For Polarized 3-Bet And 4-Bet Bluffs Because The Ace Blocks AA And AK.',
      'Open-Raise A3s From Hijack, Cutoff, Button, And Small Blind At 100BB 6-Max Tables.',
      'Exercise Discipline On Ace-High Flops Multiway: Top Pair Weak Kicker Should Check-Call Rather Than Over-Bet Into Stronger Aces.',
    ],
    relatedSlugs: ['a9s-vs-random', 'k5s-vs-random', 'k7s-vs-random', 'aks-vs-76s'],
    facts: {
      flushDraw: { kind: 'freq', street: 'flop', event: { suitOf: 'A', min: 2, max: 2 } },
    },
    faqs: [
      {
        question: 'What Is Ace-Three Suited Equity Against A Random Hand?',
        answer:
          'Ace-Three Suited Holds {eqA}% Preflop Equity Against A Random Hand, Winning {winA}% Outright, Losing {winB}%, And Splitting {tie}% Of Pots.',
      },
      {
        question: 'Why Do GTO Solvers 3-Bet A3s So Frequently?',
        answer:
          'A3s Blocks Opponent Pocket Aces And Ace-King, Has Clean Nut Flush And Wheel Straight Playability When Called, And Easily Folds To A 4-Bet Without Wasting High-Value Equity.',
      },
      {
        question: 'Is A3s Better To Play Than A8o?',
        answer:
          'In Deep 100BB Cash Games, Yes. A3s Makes Nut Flushes And Hidden Wheel Straights While A8o Frequently Gets Trapped By Dominated Ace Kickers.',
      },
    ],
  },
  {
    slug: 'q9o-vs-random',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Hand Vs Random Range',
    handA: 'Q9o',
    handAName: 'Queen-Nine Offsuit',
    handACards: 'Qs,9h',
    handB: 'Random',
    handBName: 'Random Holdem Hand',
    handBCards: '',
    winA: 53.86,
    winB: 43.14,
    tie: 3,
    equityA: 55.36,
    equityB: 44.64,
    title: 'Q9o Vs Random Hand Poker Odds',
    h1: 'Q9o Vs Random Hand Poker Odds And Equity',
    description:
      'Exact Q9o Vs Random Hand Odds: Queen-Nine Offsuit Holds {eqA}% Equity ({winA}% Win, {tie}% Tie) Heads-Up, With Button Open And Big Blind Defense Rules.',
    flopHitNotes: [
      'Q9o Holds Slightly Better Straight Connectivity (K-J-T-9 And Q-J-T-9) Than Q8o, Adding {diff(eqA,tools:q8o-vs-random.eqA)} Points Of Raw Equity.',
      'Because It Is Offsuit, Q9o Relies Heavily On Flopping Top Pair Or Second Pair And Struggles Against Multi-Street Barrels.',
      'On Queen-High Flops In Late-Position Pots, Q9o Beats Q8 Through Q2 And Serves As A Solid Medium-Strength Bluff Catcher.',
    ],
    strategicTakeaways: [
      'Open Q9o From The Button And Small Blind In 6-Max Cash Games, While Folding From Early And Middle Position.',
      'Defend Q9o In The Big Blind Against Cutoff And Button Opens At Standard Small Open Sizes.',
      'Avoid Calling 3-Bets With Q9o Out Of Position Because Offsuit Reverse Implied Odds Bleed Chips Against AQ And KQ.',
    ],
    relatedSlugs: ['q8o-vs-random', 'k7s-vs-random', 'k5s-vs-random', 'a3s-vs-random'],
    facts: {
      suited: { kind: 'cards', a: 'Qs,9s', b: '', value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Is Q9o Equity Against A Random Holdem Hand?',
        answer:
          'Queen-Nine Offsuit Holds {eqA}% Preflop Equity Against One Random Hand, Winning {winA}%, Losing {winB}%, And Tying {tie}% Of Runouts.',
      },
      {
        question: 'Should You Open Q9o From The Cutoff?',
        answer:
          'At Tight 100BB 6-Max Tables, Q9o Is A Marginal Fold Or Low-Frequency Mix From The Cutoff, Becoming A Clear Standard Open On The Button.',
      },
      {
        question: 'How Much Better Is Q9s Than Q9o?',
        answer:
          'Queen-Nine Suited Adds {diff(f.suited,eqA)} Points Of Raw Equity ({f.suited}% Against A Random Hand) Plus Flush Draw Playability, Making Q9s A Clear Open From The Hijack And Cutoff Where Q9o Folds.',
      },
    ],
  },
  {
    slug: 'k7s-vs-random',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Hand Vs Random Range',
    handA: 'K7s',
    handAName: 'King-Seven Suited',
    handACards: 'Ks,7s',
    handB: 'Random',
    handBName: 'Random Holdem Hand',
    handBCards: '',
    winA: 55.85,
    winB: 40.77,
    tie: 3.38,
    equityA: 57.54,
    equityB: 42.46,
    title: 'K7s Vs Random Hand Poker Odds',
    h1: 'K7s Vs Random Hand Poker Odds And Equity',
    description:
      'Exact K7s Vs Random Hand Odds: King-Seven Suited Holds {eqA}% Equity ({winA}% Win, {tie}% Tie) Heads-Up, With Cutoff Open And Flush Playability Notes.',
    flopHitNotes: [
      'K7s Flops A King-High Four-Card Flush Draw {f.flushDraw|1}% Of The Time And Pairs A King Or Seven On {f.pairFlop|1}% Of Flops.',
      'Its {eqA}% Raw Equity Makes It Stronger Than Every Offsuit Queen Below QJo And Every Offsuit Jack Below JTo.',
      'On Seven-High Flops, K7s Holds Top Pair With A King Kicker, A Strong Hand In Late-Position Single-Raised Pots.',
    ],
    strategicTakeaways: [
      'Open-Raise K7s Consistently From The Cutoff, Button, And Small Blind In 6-Max Cash Games And MTTs.',
      'K7s Defends Profitably In The Big Blind Against Virtually Every Single-Raise Sizing Because It Realizes Equity Well Via Flushes.',
      'Against Early-Position 3-Bets, Fold K7s Out Of Position To Avoid Playing Dominated King-High Pots.',
    ],
    relatedSlugs: ['k5s-vs-random', 'a9s-vs-random', 'q9o-vs-random', 'a3s-vs-random'],
    facts: {
      flushDraw: { kind: 'freq', street: 'flop', event: { suitOf: 'A', min: 2, max: 2 } },
      pairFlop: { kind: 'freq', street: 'flop', event: { ranks: 'K7' } },
    },
    faqs: [
      {
        question: 'What Are The Odds Of K7s Against A Random Hand?',
        answer:
          'King-Seven Suited Holds {eqA}% Preflop Equity Against A Random Starting Hand, Winning {winA}% Outright, Losing {winB}%, And Tying {tie}% Of Pots.',
      },
      {
        question: 'Can You Open K7s From The Hijack In 6-Max?',
        answer:
          'K7s Is Borderline From The Hijack At High-Rake Cash Tables (Often Mixed Or Folded), And Becomes An Every-Time Open From The Cutoff And Button.',
      },
      {
        question: 'How Does K7s Perform In Short-Stack Tournaments?',
        answer:
          'Under 15BB Effective Stacks, K7s Is A Strong Late-Position Jam Thanks To Its King High Card Value, Flush Potential, And Blocker Against Calling Ranges.',
      },
    ],
  },
  {
    slug: 'jj-vs-tt',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Underpair',
    handA: 'JJ',
    handAName: 'Pocket Jacks',
    handACards: 'Js,Jh',
    handB: 'TT',
    handBName: 'Pocket Tens',
    handBCards: '10d,10c',
    winA: 81.12,
    winB: 18.53,
    tie: 0.36,
    equityA: 81.29,
    equityB: 18.71,
    title: 'JJ Vs TT Poker Odds And Equity',
    h1: 'JJ Vs TT Poker Odds And Preflop Equity',
    description:
      'Exact JJ Vs TT Preflop Odds: Pocket Jacks Dominates Pocket Tens {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Set-Over-Set And Overcard Strategy.',
    flopHitNotes: [
      'Pocket Jacks Is A {ratio(eqA,eqB)}-To-1 Favorite Over Pocket Tens, The Usual Size Of An Overpair Edge.',
      'Because Tens Connects To Slightly Lower Straights (9-8-7-6), TT Retains {eqB}% Equity Against JJ.',
      'Both A Jack And A Ten Appear Together On {f.setOverSet}% Of Flops, The Set-Over-Set Cooler.',
    ],
    strategicTakeaways: [
      'Both Hands Are Strong Opens And 3-Bets, Making JJ Vs TT A Frequent Late-Position Clash In 6-Max Cash And Tournaments.',
      'On Low Dry Boards (8-5-2), Both Hands Hold Strong Overpairs, Allowing Pocket Jacks To Extract Heavy Multi-Street Value.',
      'At 20BB To 30BB Tournament Depth, Pocket Tens Frequently Stacks Off Against Button 3-Bets And Must Accept Occasional Coolers Against JJ+.',
    ],
    relatedSlugs: ['kk-vs-qq', 'aa-vs-kk', 'jj-vs-aks', 'tt-vs-aks'],
    facts: {
      setOverSet: { kind: 'freq', street: 'flop', event: { all: [{ ranks: 'J' }, { ranks: 'T' }] } },
    },
    faqs: [
      {
        question: 'What Are The Odds Of JJ Vs TT Preflop?',
        answer:
          'Pocket Jacks Wins {winA}% Of All Five-Card Runouts, Pocket Tens Wins {winB}%, And {tie}% Tie, Giving JJ {eqA}% Total Equity Against {eqB}% For TT.',
      },
      {
        question: 'How Often Does Pocket Tens Beat Pocket Jacks?',
        answer:
          'Pocket Tens Wins Outright {winB}% Of The Time, About 1 In Every {inv(winB)} Preflop All-In Showdowns.',
      },
      {
        question: 'Should Pocket Tens Fold To A 4-Bet At 100BB?',
        answer:
          'Against Tight Early-Position 4-Bets Out Of Position, TT Can Fold; In Position Against Cutoff Or Button 4-Bets, TT Frequently Calls To Set-Mine And Catch Bluffs.',
      },
    ],
  },
  {
    slug: '99-vs-ako',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Classic Coinflip',
    handA: '99',
    handAName: 'Pocket Nines',
    handACards: '9s,9h',
    handB: 'AKo',
    handBName: 'Ace-King Offsuit',
    handBCards: 'Ad,Kc',
    winA: 55.53,
    winB: 44.16,
    tie: 0.31,
    equityA: 55.68,
    equityB: 44.32,
    title: '99 Vs AKo Poker Odds And Equity',
    h1: '99 Vs AKo Poker Odds And Preflop Equity',
    description:
      'Exact 99 Vs AKo Preflop Odds: Pocket Nines Leads Ace-King Offsuit {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Tournament Flip And Flop Analysis.',
    flopHitNotes: [
      'Unlike QQ Through TT, Pocket Nines Does Not Block AKo Broadway Straight Outs, Leaving 99 {diff(tools:jj-vs-ako.eqA,eqA)} Points Below JJ ({tools:jj-vs-ako.eqA}%) Against AKo.',
      'Even So, Pocket Nines Remains A Clear {eqA}% Favorite Over Offsuit Ace-King When Run Out Preflop.',
      'An Ace Or King Appears On {f.akFlop|1}% Of Flops, While Pocket Nines Flops A Set Or Better {f.nineFlop}% Of The Time.',
    ],
    strategicTakeaways: [
      'At 20BB To 35BB Tournament Stacks, Pocket Nines Is A Prime 3-Bet Shove Or Call Because It Leads Offsuit Big Slick And Crushes Smaller Pairs.',
      'In 100BB Cash Games, Flat-Calling A 3-Bet With 99 In Position Outperforms 4-Betting Into Overpairs.',
      'On Boards With Multiple Broadway Overcards (Q-J-4), 99 Transitions Quickly Into Check-Fold Or One-Street Bluff-Catching Mode.',
    ],
    relatedSlugs: ['jj-vs-ako', 'ako-vs-22', '88-vs-aqs', 'tt-vs-aks'],
    facts: {
      akFlop: { kind: 'freq', street: 'flop', event: { ranks: 'AK' } },
      nineFlop: { kind: 'freq', street: 'flop', event: { ranks: '9' } },
    },
    faqs: [
      {
        question: 'Who Is The Favorite In 99 Vs AKo?',
        answer:
          'Pocket Nines Is The Favorite With {eqA}% Equity ({winA}% Win, {tie}% Tie) Compared To {eqB}% Equity ({winB}% Win) For Ace-King Offsuit.',
      },
      {
        question: 'Why Does 99 Have Slightly Less Equity Against AKo Than JJ Does?',
        answer:
          'Pocket Jacks Blocks AKo Straight Outs On Q-T-X Boards, Whereas Pocket Nines Leaves All Four Queens, Jacks, And Tens Live For AKo Broadway Straights.',
      },
      {
        question: 'Should I Call An All-In With 99 In A Tournament?',
        answer:
          'Against Late-Position Or Short-Stack Shoves Containing AKo, AQo, KQs, And Smaller Pairs, Calling With 99 Is Typically Strongly Positive EV Unless Extreme ICM Bubble Pressure Applies.',
      },
    ],
  },
  {
    slug: '88-vs-aqs',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Classic Coinflip',
    handA: '88',
    handAName: 'Pocket Eights',
    handACards: '8s,8h',
    handB: 'AQs',
    handBName: 'Ace-Queen Suited',
    handBCards: 'Ad,Qd',
    winA: 52.24,
    winB: 47.41,
    tie: 0.35,
    equityA: 52.41,
    equityB: 47.59,
    title: '88 Vs AQs Poker Odds And Equity',
    h1: '88 Vs AQs Poker Odds And Preflop Equity',
    description:
      'Exact 88 Vs AQs Preflop Odds: Pocket Eights Leads Ace-Queen Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie) In A Classic Medium-Pair Coinflip.',
    flopHitNotes: [
      'AQs Holds Six Live Overcards Plus Full Suited Flush Potential And Unblocked Broadway Straight Outs, Closing The Gap To {eqA}% Vs {eqB}%.',
      'On Nine-High Through King-High Flops Without An Ace Or Queen, 88 Still Leads Yet Faces Intense Turn Barrel Pressure From AQs Overcards And Backdoor Draws.',
      'If 88 Holds A Card Of AQs Suit (8d 8h Against Ad Qd), Pocket Eights Equity Moves From {eqA}% To {f.dBlock}% Due To Flush Removal.',
    ],
    strategicTakeaways: [
      'AQs Realizes Its {eqB}% Equity Much More Smoothly Postflop Than 88 Does, Especially In Deep-Stacked 3-Bet Pots.',
      'Pocket Eights Should Prioritize Set-Mining In Position At 100BB And Open-Shoving Or Re-Jamming At 15BB To 25BB MTT Stacks.',
      'On A Low Rainbow Flop (7c 4h 2s), 88 Holds {f.b742|1}% Equity And Should Bet For Protection Against AQs Six Overcards.',
    ],
    relatedSlugs: ['99-vs-ako', 'tt-vs-aks', 'aks-vs-aqo', 'ako-vs-22'],
    facts: {
      dBlock: { kind: 'cards', a: '8d,8h', b: 'Ad,Qd', value: 'eqA' },
      b742: { kind: 'board', board: '7c,4h,2s', value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of 88 Vs AQs Preflop?',
        answer:
          'With Non-Overlapping Suits, Pocket Eights Wins {winA}% Of Runouts, Ace-Queen Suited Wins {winB}%, And {tie}% Tie, Creating A {eqA}% To {eqB}% Split.',
      },
      {
        question: 'Why Is 88 Vs AQs Closer Than 99 Vs AKo?',
        answer:
          'Being Suited Adds {diff(eqB,tools:88-vs-aqo.eqB)} Points Of Equity For AQs Compared To Offsuit AQo, Compressing The Matchup From {tools:88-vs-aqo.eqA|0}/{tools:88-vs-aqo.eqB|0} Down To {eqA|0}/{eqB|0}.',
      },
      {
        question: 'How Should 88 Play Postflop Against AQs On A J-6-3 Two-Tone Flop?',
        answer:
          'Check-Call Or Bet Small Depending On Position. 88 Still Leads Unimproved AQs, So Avoiding Bloating The Pot Preserves Showdown Value.',
      },
    ],
  },
  {
    slug: 'aakk-vs-jt98-plo4',
    game: 'plo4',
    gameLabel: '4-Card Pot-Limit Omaha (PLO4)',
    category: 'Pot-Limit Omaha (PLO4)',
    handA: 'AAKKds',
    handAName: 'AAKK Double-Suited',
    handACards: 'As,Ah,Ks,Kh',
    handB: 'JT98ds',
    handBName: 'JT98 Double-Suited',
    handBCards: 'Jd,10c,9d,8c',
    winA: 61.55,
    winB: 38.45,
    tie: 0.01,
    equityA: 61.55,
    equityB: 38.45,
    title: 'AAKK Vs JT98 PLO4 Odds And Equity',
    h1: 'AAKK Vs JT98 PLO4 Odds And Preflop Equity',
    description:
      'Exact PLO4 AAKKds Vs JT98ds Odds: Double-Suited Aces-Kings Holds {eqA}% Equity Against Unblocked JT98ds ({eqB}%), Showing PLO4 Equity Compression.',
    flopHitNotes: [
      'Even The Absolute Best PLO4 Starting Hand (AAKK Double-Suited) Holds Only {eqA}% Equity Against An Unblocked Prime Rundown JT98ds (And {f.rainbow}% If AAKK Is Rainbow, As Ah Kd Kc).',
      'By Contrast, Pocket Aces Holds {tools:aa-vs-jts.eqA}% Against JTs In Holdem, Demonstrating Severe PLO4 Preflop Equity Compression.',
      'When AAKKds Holds Both Suits Of JT98ds (Ad Ac Kd Kc), AAKKds Equity Moves To {f.sameSuits}%; Against Unconnected Rainbow Aces (As Ah 7d 2c), JT98ds Holds {f.aa72r}%.',
    ],
    strategicTakeaways: [
      'Always 3-Bet And 4-Bet AAKK Double-Suited Preflop In PLO4 To Lower The Stack-To-Pot Ratio (SPR) And Realize Its {eqA|1}% Advantage Cleanly.',
      'JT98 Double-Suited Thrives At Deep 100BB+ SPRs Because It Flops 13-Out To 20-Out Wrap Draws Plus Two-Pair Combos That Crush Bare Overpairs.',
      'Compare PLO4 And PLO5 Equity Compression In Our Dedicated PLO4 Vs PLO5 Benchmark Guide.',
    ],
    relatedSlugs: ['aakk-vs-random-plo4', 'aa-vs-jts', 'aa-vs-kk', 'aks-vs-jts'],
    facts: {
      rainbow: { kind: 'cards', a: 'As,Ah,Kd,Kc', b: 'Jd,10c,9d,8c', value: 'eqA' },
      sameSuits: { kind: 'cards', a: 'Ad,Ac,Kd,Kc', b: 'Jd,10c,9d,8c', value: 'eqA' },
      aa72r: { kind: 'cards', a: 'As,Ah,7d,2c', b: 'Jd,10c,9d,8c', value: 'eqB' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of AAKK Double-Suited Vs JT98 Double-Suited In PLO4?',
        answer:
          'When Suits Do Not Overlap (As Ah Ks Kh Vs Jd Tc 9d 8c), AAKK Double-Suited Holds {eqA}% Equity Against {eqB}% For JT98 Double-Suited, With Virtually Zero Ties ({tie}%).',
      },
      {
        question: 'How Does Rainbow AAKK Or Generic AAxx Perform Against JT98ds In PLO4?',
        answer:
          'Rainbow AAKK (As Ah Kd Kc) Holds {f.rainbow}% Against JT98ds, And Unconnected Rainbow Aces (As Ah 7d 2c) Hold {rest(f.aa72r)}% Against {f.aa72r}% For JT98ds.',
      },
      {
        question: 'Why Are Preflop Equities So Much Closer In PLO4 Than Holdem?',
        answer:
          'Every PLO4 Hand Contains 6 Two-Card Combinations That Must Pair With Exactly Three Board Cards, Allowing Connected Rundowns Like JT98ds To Hit Massive Wraps, Flushes, And Two-Pair Combinations.',
      },
    ],
  },
  {
    slug: 'aakk-vs-random-plo4',
    game: 'plo4',
    gameLabel: '4-Card Pot-Limit Omaha (PLO4)',
    category: 'Pot-Limit Omaha (PLO4)',
    handA: 'AAKKds',
    handAName: 'AAKK Double-Suited',
    handACards: 'As,Ah,Ks,Kh',
    handB: 'Random PLO4',
    handBName: 'Random 4-Card PLO Hand',
    handBCards: '',
    winA: 70.49,
    winB: 29.18,
    tie: 0.33,
    equityA: 70.66,
    equityB: 29.34,
    title: 'AAKK Vs Random PLO4 Odds And Equity',
    h1: 'AAKK Vs Random Hand PLO4 Odds And Equity',
    description:
      'Sampled PLO4 AAKKds Vs Random Hand Odds: The Best Starting Hand In 4-Card PLO Holds {eqA}% Equity ({winA}% Win, {tie}% Tie), Compared To {f.holdemAA}% For Holdem AA.',
    flopHitNotes: [
      'AAKK Double-Suited Is Widely Ranked The Best Of All {comb(52,4)} PLO4 Starting Hands, Yet Holds Only {eqA}% Equity Against A Single Random Opponent.',
      'By Comparison, Pocket Aces In No-Limit Holdem Holds {f.holdemAA}% Against A Random Hand, A {diff(f.holdemAA,eqA)}-Point Equity Compression Gap.',
      'Dual Ace-High Nut Flush Draws Plus Top-Set Potential Give AAKKds Exceptional Multi-Street Playability Even When Overpairs Get Cracked.',
    ],
    strategicTakeaways: [
      'Build Pots Preflop With AAKKds To Push Stack-To-Pot Ratios Low Enough That Single-Pair Overpairs Plus Nut Flush Draws Stack Off Profitably.',
      'Never Overplay Unimproved Single-Pair Aces On Coordinated Low Boards At Deep 100BB+ SPRs Against Multiway Action.',
      'Maintain A 65 To 85 Buy-In Bankroll For PLO4 (And 100 To 130 Buy-Ins For PLO5) To Absorb 120 To 145 BB/100 Variance.',
    ],
    relatedSlugs: ['aakk-vs-jt98-plo4', 'aa-vs-kk', 'aa-vs-72o', 'a9s-vs-random'],
    facts: {
      holdemAA: { kind: 'cards', a: 'As,Ah', b: '', value: 'eqA', game: 'holdem' },
    },
    faqs: [
      {
        question: 'What Is The Best Starting Hand In 4-Card PLO And Its Equity Vs Random?',
        answer:
          'AAKK Double-Suited Is The Strongest Starting Hand In 4-Card Pot-Limit Omaha, Holding {eqA}% Equity ({winA}% Win, {tie}% Tie) Against A Random 4-Card Hand.',
      },
      {
        question: 'How Does AAKKds In PLO4 Compare To AAKKQds In PLO5?',
        answer:
          'Adding A Fifth Hole Card In PLO5 Compresses Even The Best Hand Further: AAKKQ Double-Suited Holds Less Against A Random PLO5 Hand Than AAKKds Holds In PLO4 ({eqA}%), Because Every Opponent Has Ten Two-Card Combinations Instead Of Six.',
      },
      {
        question: 'Can I Calculate Custom PLO4 And PLO5 Matchups Free?',
        answer:
          'Yes. Click Launch In Odds Calculator To Open AAKK Double-Suited Directly In The Free Smarter.Poker Multi-Variant Odds Engine Supporting PLO4, PLO5, And PLO6.',
      },
    ],
  },
  {
    slug: 'aa-vs-jj',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Underpair',
    handA: 'AA',
    handAName: 'Pocket Aces',
    handACards: 'As,Ah',
    handB: 'JJ',
    handBName: 'Pocket Jacks',
    handBCards: 'Jd,Jc',
    winA: 80.31,
    winB: 19.36,
    tie: 0.33,
    equityA: 80.47,
    equityB: 19.53,
    title: 'AA Vs JJ Poker Odds And Equity',
    h1: 'AA Vs JJ Poker Odds And Preflop Equity',
    description:
      'Exact AA Vs JJ Preflop Odds: Pocket Aces Leads Pocket Jacks {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Set-Mining And 4-Bet Strategy.',
    flopHitNotes: [
      'Pocket Jacks Flops A Set Or Better {f.jackFlop}% Of The Time, Flipping Pocket Aces Into A Deep Underdog Requiring One Of Two Remaining Aces.',
      'Pocket Jacks Holds {diff(eqB,tools:aa-vs-kk.eqB)} Points More Equity Against AA Than KK Does Because Jacks Can Make Independent Middle Straights Like Q-T-9-8.',
      'On Jack-Free Flops, Pocket Aces Holds {f.noJackEq|1}% Equity Heading Into The Turn And River.',
    ],
    strategicTakeaways: [
      'At 100BB Cash Depth, Pocket Jacks Prefers Flatting In Position Against Tight Early-Position 4-Bets Rather Than Jamming Directly Into AA And KK.',
      'Pocket Aces Should Use Balanced Small-To-Medium Flop C-Bets On Dry Low Textures To Extract Three Streets From Pocket Jacks.',
      'In Short-Stack 25BB To 35BB Tournament Battles, Pocket Jacks Is Frequently Forced To Stack Off Preflop Against Aggressive Late-Position Ranges.',
    ],
    relatedSlugs: ['aa-vs-kk', 'aa-vs-qq', 'kk-vs-jj', 'qq-vs-jj'],
    facts: {
      jackFlop: { kind: 'freq', street: 'flop', event: { ranks: 'J' } },
      noJackEq: { kind: 'eqGiven', event: { ranks: 'J', max: 0 }, value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of AA Vs JJ Preflop?',
        answer:
          'Pocket Aces Wins {winA}% Of Runouts, Pocket Jacks Wins {winB}%, And {tie}% Split, Giving AA {eqA}% Total Equity Against {eqB}% For JJ.',
      },
      {
        question: 'How Often Does Pocket Jacks Crack Pocket Aces?',
        answer:
          'Pocket Jacks Wins Outright {winB}% Of All-In Preflop Showdowns, About 1 In Every {inv(winB)} Times, Mainly By Making A Set Or Four-Card Straight Or Flush.',
      },
      {
        question: 'Should Pocket Jacks Fold To A 4-Bet At 100BB?',
        answer:
          'Against Very Tight Under-The-Gun 4-Bet Ranges, Folding Or Calling In Position To Set-Mine Beats 5-Bet Jamming Into Pocket Aces And Pocket Kings.',
      },
    ],
  },
  {
    slug: 'kk-vs-jj',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Underpair',
    handA: 'KK',
    handAName: 'Pocket Kings',
    handACards: 'Ks,Kh',
    handB: 'JJ',
    handBName: 'Pocket Jacks',
    handBCards: 'Jd,Jc',
    winA: 80.68,
    winB: 18.97,
    tie: 0.36,
    equityA: 80.85,
    equityB: 19.15,
    title: 'KK Vs JJ Poker Odds And Equity',
    h1: 'KK Vs JJ Poker Odds And Preflop Equity',
    description:
      'Exact KK Vs JJ Preflop Odds: Pocket Kings Leads Pocket Jacks {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Flop Set Odds And 3-Bet Strategy.',
    flopHitNotes: [
      'Pocket Kings Holds A {ratio(eqA,eqB)}-To-1 Overpair Advantage Over Pocket Jacks Across Unblocked Suits.',
      'An Ace On The Flop ({f.aceFlop|1}% Of Flops) Forces Both Hands Into Cautious Bluff-Catching Lines, Yet With No King Or Jack Alongside It KK Still Holds {f.aceFlopEq|1}% Equity.',
      'When Pocket Jacks Flops A Set Or Better ({f.jackFlop}% Of Flops), KK Needs One Of Two Remaining Kings Or Running Straight Cards.',
    ],
    strategicTakeaways: [
      'Pocket Kings Extracts High Expected Value By 3-Betting And 4-Betting Aggressively Against Wide Cutoff And Button Ranges Packed With JJ.',
      'On Low Rainbow Boards In 3-Bet Pots, Pocket Kings Can Comfortably Bet Three Streets For Value Against Underpairs Like JJ And TT.',
      'Pocket Jacks Should Control Pot Size On Queen-High And Ace-High Runouts Where Stronger Pairs And Top Pairs Dominate.',
    ],
    relatedSlugs: ['kk-vs-qq', 'aa-vs-jj', 'qq-vs-jj', 'jj-vs-tt'],
    facts: {
      aceFlop: { kind: 'freq', street: 'flop', event: { ranks: 'A' } },
      aceFlopEq: { kind: 'eqGiven', event: { all: [{ ranks: 'A' }, { ranks: 'KJ', max: 0 }] }, value: 'eqA' },
      jackFlop: { kind: 'freq', street: 'flop', event: { ranks: 'J' } },
    },
    faqs: [
      {
        question: 'What Are The Exact Preflop Odds For KK Vs JJ?',
        answer:
          'Pocket Kings Wins {winA}% Of Runouts, Pocket Jacks Wins {winB}%, And {tie}% Tie, Producing An {eqA}% To {eqB}% Equity Split.',
      },
      {
        question: 'Does JJ Have Better Odds Against KK Than QQ Does?',
        answer:
          'Slightly. Pocket Jacks Holds {eqB}% Equity Against KK Compared To {tools:kk-vs-qq.eqB}% For QQ Because Jacks Makes More Unblocked Middle Straights.',
      },
      {
        question: 'How Should KK Play Against JJ On An Ace-High Flop?',
        answer:
          'Use Small Continuation Bets Or Check Back For Pot Control Because Both Ranges Contain Ace-X Hands While KK Still Easily Beats JJ And QQ.',
      },
    ],
  },
  {
    slug: 'qq-vs-jj',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Underpair',
    handA: 'QQ',
    handAName: 'Pocket Queens',
    handACards: 'Qs,Qh',
    handB: 'JJ',
    handBName: 'Pocket Jacks',
    handBCards: 'Jd,Jc',
    winA: 81.1,
    winB: 18.54,
    tie: 0.36,
    equityA: 81.28,
    equityB: 18.72,
    title: 'QQ Vs JJ Poker Odds And Equity',
    h1: 'QQ Vs JJ Poker Odds And Preflop Equity',
    description:
      'Exact QQ Vs JJ Preflop Odds: Pocket Queens Dominates Pocket Jacks {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Overcard And 4-Bet Guidance.',
    flopHitNotes: [
      'Pocket Queens Enjoys An {eqA}% To {eqB}% Edge Over Pocket Jacks, The Usual Size Of An Adjacent Overpair Edge.',
      'An Ace Or King Falls On {f.akFlop|1}% Of Flops, Reducing Both Hands To Medium-Strength Showdown Catchers While Keeping QQ Ahead.',
      'A Set-Over-Set Cooler Where Both A Queen And A Jack Hit The Flop Occurs On {f.setOverSet}% Of Flops.',
    ],
    strategicTakeaways: [
      'QQ Vs JJ Is One Of The Most Common 3-Bet And 4-Bet Clashes In Late-Position 6-Max Cash And Tournament Play.',
      'At 25BB To 40BB Tournament Stacks, Pocket Queens Happily Calls Or Re-Jams Over Button And Blind Shoves Containing Pocket Jacks.',
      'On Low Dry Flops (9-6-2), Pocket Queens Should Bet Steadily For Value Because Pocket Jacks Rarely Folds An Overpair In 3-Bet Pots.',
    ],
    relatedSlugs: ['kk-vs-qq', 'aa-vs-qq', 'kk-vs-jj', 'jj-vs-tt'],
    facts: {
      akFlop: { kind: 'freq', street: 'flop', event: { ranks: 'AK' } },
      setOverSet: { kind: 'freq', street: 'flop', event: { all: [{ ranks: 'Q' }, { ranks: 'J' }] } },
    },
    faqs: [
      {
        question: 'What Are The Odds Of Pocket Queens Beating Pocket Jacks?',
        answer:
          'Pocket Queens Wins {winA}% Of All Five-Card Runouts, Pocket Jacks Wins {winB}%, And {tie}% End In A Split Pot, Giving QQ {eqA}% Total Equity.',
      },
      {
        question: 'How Often Does JJ Beat QQ All-In Preflop?',
        answer:
          'Pocket Jacks Wins Outright {winB}% Of The Time, About Once Every {inv(winB)} All-In Preflop Showdowns.',
      },
      {
        question: 'Why Do Both QQ And JJ Slow Down On Ace-King Flops?',
        answer:
          'Because Both Preflop 3-Bet And 4-Bet Ranges Are Heavily Weighted Toward AK, AQ, And AA, Forcing Queens And Jacks Into Defensive Check-Call Modes.',
      },
    ],
  },
  {
    slug: 'tt-vs-99',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Underpair',
    handA: 'TT',
    handAName: 'Pocket Tens',
    handACards: '10s,10h',
    handB: '99',
    handBName: 'Pocket Nines',
    handBCards: '9d,9c',
    winA: 81.1,
    winB: 18.48,
    tie: 0.42,
    equityA: 81.31,
    equityB: 18.69,
    title: 'TT Vs 99 Poker Odds And Equity',
    h1: 'TT Vs 99 Poker Odds And Preflop Equity',
    description:
      'Exact TT Vs 99 Preflop Odds: Pocket Tens Dominates Pocket Nines {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Middle-Pair Cooler Strategy.',
    flopHitNotes: [
      'Pocket Tens Maintains A Strong {eqA}% To {eqB}% Advantage Over Pocket Nines Across Non-Overlapping Suits.',
      'Because Four Overcards (A, K, Q, J) Hit The Flop {f.overFlop|1}% Of The Time, Both Medium Pairs Frequently Play Small Pots Postflop.',
      'On Low Rainbow Flops Like 8-5-2, Both Hands Hold Overpairs, Creating Prime Three-Street Value Spots For Pocket Tens.',
    ],
    strategicTakeaways: [
      'In 20BB To 30BB Tournament Play, Pocket Tens Is A High-EV Re-Jam Over Late-Position Opens Because It Crushes 99 Through 22.',
      'At 100BB Cash Depth, Pocket Nines Should Generally Call 3-Bets In Position Rather Than 4-Betting Into Dominated Pair Ranges Like TT+.',
      'Keep Bet Sizes Measured On Single-Overcard Flops Where Pocket Nines Will Still Call One Or Two Streets As A Bluff-Catcher.',
    ],
    relatedSlugs: ['jj-vs-tt', '99-vs-ako', 'tt-vs-aks', 'tt-vs-ako'],
    facts: {
      overFlop: { kind: 'freq', street: 'flop', event: { ranks: 'AKQJ' } },
      nineFlop: { kind: 'freq', street: 'flop', event: { ranks: '9' } },
    },
    faqs: [
      {
        question: 'What Are The Exact Odds Of TT Vs 99 Preflop?',
        answer:
          'Pocket Tens Wins {winA}% Of Runouts, Pocket Nines Wins {winB}%, And {tie}% Tie, Giving TT {eqA}% Total Equity Against {eqB}% For 99.',
      },
      {
        question: 'How Often Does Pocket Nines Flop A Set Against Pocket Tens?',
        answer:
          'Like Any Pocket Pair, Pocket Nines Flops A Set Or Better {f.nineFlop}% Of The Time, About Once Every {inv(f.nineFlop)} Flops.',
      },
      {
        question: 'Is TT Vs 99 An Automatic Stack-Off At 100BB?',
        answer:
          'No. At 100BB Cash Stacks, Both Hands Usually Navigate Single-Raised Or 3-Bet Pots Postflop Unless Board Textures Pair Low Cards.',
      },
    ],
  },
  {
    slug: 'aa-vs-ako',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Dominated Matchup',
    handA: 'AA',
    handAName: 'Pocket Aces',
    handACards: 'As,Ah',
    handB: 'AKo',
    handBName: 'Ace-King Offsuit',
    handBCards: 'Ad,Kc',
    winA: 91.95,
    winB: 6.8,
    tie: 1.25,
    equityA: 92.57,
    equityB: 7.43,
    title: 'AA Vs AKo Poker Odds And Equity',
    h1: 'AA Vs AKo Poker Odds And Preflop Equity',
    description:
      'Exact AA Vs AKo Preflop Odds: Pocket Aces Crushes Ace-King Offsuit {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), Showing Why Offsuit AK Fears AA.',
    flopHitNotes: [
      'Without Suited Flush Equity, Ace-King Offsuit Plummets To Just {eqB}% Total Equity Against Pocket Aces, Winning Only {winB}% Outright.',
      'Even When A King Hits The Flop, AKo Still Trails AA And Must Catch Running Kings Or Two-Pair-Over-Aces To Survive.',
      'Nearly {tie}% Of Runouts End In A Split Pot Via Four-Card Flushes Or Broadway Straight Boards.',
    ],
    strategicTakeaways: [
      'Being Offsuit Costs Ace-King {diff(tools:aa-vs-aks.eqB,eqB)} Percentage Points Against Pocket Aces Compared To AKs ({tools:aa-vs-aks.eqB}% Down To {eqB}%).',
      'At Deep 200BB Cash Stacks, Flatting Early-Position 4-Bets In Position With AKo Protects Your Stack From Running Headfirst Into AA.',
      'When Holding AA On An Ace-High Flop In A 4-Bet Pot, Trap Frequently To Let AKo Value-Bet Top Pair Top Kicker.',
    ],
    relatedSlugs: ['aa-vs-aks', 'kk-vs-ako', 'aa-vs-kk', 'aa-vs-aqs'],
    faqs: [
      {
        question: 'What Are The Odds Of AA Vs AKo Preflop?',
        answer:
          'Pocket Aces Wins {winA}% Of Boards, Ace-King Offsuit Wins {winB}%, And {tie}% Split, Giving AA {eqA}% Total Equity Against {eqB}% For AKo.',
      },
      {
        question: 'How Can AKo Beat Pocket Aces?',
        answer:
          'AKo Must Catch Two Kings For Trips Or A Full House, Complete A Q-J-T Broadway Straight, Or Make A Four-Card Running Flush On The Board.',
      },
      {
        question: 'Why Does AKo Have So Much Less Equity Than AKs Against AA?',
        answer:
          'Without Two Suited Cards, AKo Loses Virtually All Flush Outs Against AA, Dropping From {tools:aa-vs-aks.eqB}% (AKs) Down To {eqB}% (AKo).',
      },
    ],
  },
  {
    slug: 'aa-vs-aqs',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Dominated Matchup',
    handA: 'AA',
    handAName: 'Pocket Aces',
    handACards: 'As,Ah',
    handB: 'AQs',
    handBName: 'Ace-Queen Suited',
    handBCards: 'Ad,Qd',
    winA: 86.84,
    winB: 11.92,
    tie: 1.24,
    equityA: 87.46,
    equityB: 12.54,
    title: 'AA Vs AQs Poker Odds And Equity',
    h1: 'AA Vs AQs Poker Odds And Preflop Equity',
    description:
      'Exact AA Vs AQs Preflop Odds: Pocket Aces Leads Ace-Queen Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Flush And Trap Strategy.',
    flopHitNotes: [
      'AQs Retains {eqB}% Equity Against Unblocked Pocket Aces Thanks Primarily To Live Flush Draws (A Four-Card Flush Draw On {f.flushDraw|1}% Of Flops) And Occasional Running Queens.',
      'On A Q-8-3 Rainbow Flop (Qc 8h 3s), Pocket Aces Still Holds {f.q83|1}% Equity Against Top Pair AQs Because AQs Has Only Two Live Queens And One Ace Left.',
      'A Four-Card Straight Or Flush Board Produces The {tie}% Tie Frequency.',
    ],
    strategicTakeaways: [
      'AQs Is A Prime 3-Bet Call In Position At 100BB, Rarely Wanting To 5-Bet Stack Off Against Tight Ranges Weighted Toward AA And KK.',
      'Pocket Aces Should Value-Bet Cleanly On Queen-High And Low Boards While Mixing Slow-Plays On Ace-High Dry Textures.',
      'AQs Holds The Ace Of Its Own Suit, So Pocket Aces Can Never Block Its Flush, And Every Suit Layout Gives AQs The Same {eqB}%.',
    ],
    relatedSlugs: ['aa-vs-aks', 'aa-vs-ako', 'kk-vs-aqs', 'qq-vs-aqs'],
    facts: {
      flushDraw: { kind: 'freq', street: 'flop', event: { suitOf: 'B', min: 2, max: 2 } },
      q83: { kind: 'board', board: 'Qc,8h,3s', value: 'eqA' },
    },
    faqs: [
      {
        question: 'How Much Equity Does AQs Have Against Pocket Aces?',
        answer:
          'With Unblocked Suits, Ace-Queen Suited Holds {eqB}% Equity ({winB}% Win, {tie}% Tie) Against {eqA}% Equity For Pocket Aces.',
      },
      {
        question: 'Does AQs Have Slightly Better Odds Against AA Than AKs?',
        answer:
          'They Are Virtually Identical ({eqB}% For AQs Vs {tools:aa-vs-aks.eqB}% For AKs) Because Both Rely Primarily On Live Flushes And Running Kicker Trips.',
      },
      {
        question: 'How Should AQs Play Facing A Cold 4-Bet?',
        answer:
          'At 100BB Cash Games, Calling In Position Or Folding Out Of Position Against Early-Position 4-Bets Avoids Severe Domination By AA And AK.',
      },
    ],
  },
  {
    slug: 'kk-vs-aqs',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Overcard',
    handA: 'KK',
    handAName: 'Pocket Kings',
    handACards: 'Ks,Kh',
    handB: 'AQs',
    handBName: 'Ace-Queen Suited',
    handBCards: 'Ad,Qd',
    winA: 67.68,
    winB: 31.92,
    tie: 0.39,
    equityA: 67.88,
    equityB: 32.12,
    title: 'KK Vs AQs Poker Odds And Equity',
    h1: 'KK Vs AQs Poker Odds And Preflop Equity',
    description:
      'Exact KK Vs AQs Preflop Odds: Pocket Kings Leads Ace-Queen Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Ace-Flop And 4-Bet Math.',
    flopHitNotes: [
      'AQs Holds Three Clean Ace Outs Plus Full Flush Potential, Giving It {eqB}% Equity Against Unblocked Pocket Kings.',
      'An Ace Appears On {f.aceFlop}% Of Flops; When The Flop Brings No Ace And At Most One Diamond, Pocket Kings Holds {f.missEq|1}% Equity.',
      'Unlike AKs Against KK, AQs Does Not Share A King With KK, Keeping Three Live Queens That Still Trail Kings Unless Two Queens Fall.',
    ],
    strategicTakeaways: [
      'Pocket Kings Is A {ratio(eqA,eqB)}-To-1 Favorite Against AQs, Reinforcing Why KK Always Wants To Build Big Pots Preflop.',
      'AQs Plays Much Better As A Flat Call Against 3-Bets Or 4-Bets In Position Than As A 5-Bet All-In Into KK And AA.',
      'On Queen-High Flops, Pocket Kings Extracts Maximum Value Because AQs Top Pair Top Kicker Calls Multiple Barrels.',
    ],
    relatedSlugs: ['kk-vs-aks', 'kk-vs-ako', 'qq-vs-aqs', 'aa-vs-aqs'],
    facts: {
      aceFlop: { kind: 'freq', street: 'flop', event: { ranks: 'A' } },
      missEq: { kind: 'eqGiven', event: { all: [{ ranks: 'A', max: 0 }, { suitOf: 'B', max: 1 }] }, value: 'eqA' },
      aceRiver: { kind: 'freq', street: 'river', event: { ranks: 'A' } },
    },
    faqs: [
      {
        question: 'What Are The Odds Of KK Vs AQs Preflop?',
        answer:
          'Pocket Kings Wins {winA}% Of Runouts, Ace-Queen Suited Wins {winB}%, And {tie}% Tie, Giving KK {eqA}% Equity Against {eqB}% For AQs.',
      },
      {
        question: 'Why Does KK Lead AQs By More Than It Leads AKs?',
        answer:
          'Because AKs Holds One Of The Two Remaining Kings And Has Slightly Better Broadway Connectivity, Holding {tools:kk-vs-aks.eqB}% Against KK Versus {eqB}% For AQs.',
      },
      {
        question: 'How Often Does AQs Hit An Ace Against Pocket Kings?',
        answer:
          'With Three Unseen Aces In The Deck, At Least One Ace Appears By The River {f.aceRiver|1}% Of The Time.',
      },
    ],
  },
  {
    slug: 'qq-vs-aqs',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Dominated Matchup',
    handA: 'QQ',
    handAName: 'Pocket Queens',
    handACards: 'Qs,Qh',
    handB: 'AQs',
    handBName: 'Ace-Queen Suited',
    handBCards: 'Ad,Qd',
    winA: 65.1,
    winB: 33.65,
    tie: 1.24,
    equityA: 65.73,
    equityB: 34.27,
    title: 'QQ Vs AQs Poker Odds And Equity',
    h1: 'QQ Vs AQs Poker Odds And Preflop Equity',
    description:
      'Exact QQ Vs AQs Preflop Odds: Pocket Queens Leads Ace-Queen Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), Mirroring The Classic KK Vs AKs Split.',
    flopHitNotes: [
      'Pocket Queens Dominates The Queen In AQs, Reducing AQs To Three Live Aces Plus Flush Draws And Producing A {eqA}% To {eqB}% Split.',
      'This Matchup Closely Mirrors KK Vs AKs ({tools:kk-vs-aks.eqA}% Vs {tools:kk-vs-aks.eqB}%) Because Both Pairs Block One Of The Opponent Two Cards.',
      'On Queen-High Flops, Pocket Queens Flops Top Set While AQs Hits Top Pair Top Kicker, Creating A Massive Cooler.',
    ],
    strategicTakeaways: [
      'Pocket Queens Is A {ratio(eqA,eqB)}-To-1 Favorite Over AQs, Making QQ A Strong Value 4-Bet Against Late-Position 3-Bettors.',
      'In Tournaments Under 30BB, AQs Still Shoves Profitably Over Wide Opens Because Fold Equity Combines With {eqB|1}% Equity Even When Dominated By QQ.',
      'AQs Holds The Queen Of Its Own Suit, So Pocket Queens Can Never Share That Suit, And Every Suit Layout Gives QQ The Same {eqA}%.',
    ],
    relatedSlugs: ['kk-vs-aks', 'qq-vs-aks', 'jj-vs-aqs', 'kk-vs-aqs'],
    faqs: [
      {
        question: 'What Are The Odds Of QQ Vs AQs All-In Preflop?',
        answer:
          'Pocket Queens Wins {winA}% Of Runouts, Ace-Queen Suited Wins {winB}%, And {tie}% Tie, Yielding {eqA}% Equity For QQ Against {eqB}% For AQs.',
      },
      {
        question: 'Why Is QQ Vs AQs So Similar To KK Vs AKs?',
        answer:
          'In Both Matchups The Pocket Pair Blocks One Card Of The Suited Broadway Hand, Leaving Only Three Live Ace Outs Plus Flush Equity.',
      },
      {
        question: 'Should AQs Call A 4-Bet Jam Against A Range Containing QQ?',
        answer:
          'Against Tight Early-Position Ranges (QQ+, AK), AQs Is Heavily Dominated And Usually Folds; Against Loose Late-Position Short-Stack Jams, AQs Calls.',
      },
    ],
  },
  {
    slug: 'jj-vs-aqs',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Classic Coinflip',
    handA: 'JJ',
    handAName: 'Pocket Jacks',
    handACards: 'Js,Jh',
    handB: 'AQs',
    handBName: 'Ace-Queen Suited',
    handBCards: 'Ad,Qd',
    winA: 53.77,
    winB: 45.86,
    tie: 0.37,
    equityA: 53.96,
    equityB: 46.04,
    title: 'JJ Vs AQs Poker Odds And Equity',
    h1: 'JJ Vs AQs Poker Odds And Preflop Equity',
    description:
      'Exact JJ Vs AQs Preflop Odds: Pocket Jacks Leads Ace-Queen Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie) In A Classic Tournament Race.',
    flopHitNotes: [
      'AQs Brings Six Live Overcards (Three Aces, Three Queens) Plus Suited Flush Potential, Creating A Tight {eqA|0}/{eqB|0} Coinflip.',
      'An Ace Or Queen Appears On {f.aqFlop|1}% Of Flops, While Pocket Jacks Flops A Set Or Better {f.jackFlop}% Of The Time.',
      'Pocket Jacks Blocks Two Jacks Needed For AQs Broadway Straight, Preserving {eqA}% Equity For Jacks.',
    ],
    strategicTakeaways: [
      'At 20BB To 35BB MTT Stacks, Both JJ And AQs Are Standard Preflop Stack-Off Hands Where Blinds And Antes Tip The Math.',
      'At 100BB Cash Depth, AQs Realizes Equity Smoothly In Position Because Flush Draws And Overcards Apply Turn Pressure.',
      'On A Low Dry Flop (8c 5h 2s), Pocket Jacks Holds {f.b852|1}% Equity And Should Bet For Protection Against Six Overcards.',
    ],
    relatedSlugs: ['jj-vs-aqo', 'jj-vs-aks', 'qq-vs-aqs', '88-vs-aqs'],
    facts: {
      aqFlop: { kind: 'freq', street: 'flop', event: { ranks: 'AQ' } },
      jackFlop: { kind: 'freq', street: 'flop', event: { ranks: 'J' } },
      b852: { kind: 'board', board: '8c,5h,2s', value: 'eqA' },
      dBlock: { kind: 'cards', a: 'Jd,Jh', b: 'Ad,Qd', value: 'eqA' },
    },
    faqs: [
      {
        question: 'Who Is The Favorite In JJ Vs AQs?',
        answer:
          'Pocket Jacks Is A Slight Favorite With {eqA}% Total Equity ({winA}% Win, {tie}% Tie) Against {eqB}% Total Equity For Ace-Queen Suited.',
      },
      {
        question: 'How Does JJ Vs AQs Compare To JJ Vs AKs?',
        answer:
          'They Are Practically Identical Races: JJ Holds {eqA}% Against AQs And {tools:jj-vs-aks.eqA}% Against AKs Because Both Suited Hands Have Six Live Overcards.',
      },
      {
        question: 'How Does Suit Overlap Affect JJ Vs AQs?',
        answer:
          'When One Jack Is Of AQs Suit (Jd Jh Against Ad Qd), Pocket Jacks Removes A Key Flush Card And Moves From {eqA}% To {f.dBlock}% Equity.',
      },
    ],
  },
  {
    slug: 'jj-vs-aqo',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Classic Coinflip',
    handA: 'JJ',
    handAName: 'Pocket Jacks',
    handACards: 'Js,Jh',
    handB: 'AQo',
    handBName: 'Ace-Queen Offsuit',
    handBCards: 'Ad,Qc',
    winA: 57.17,
    winB: 42.51,
    tie: 0.32,
    equityA: 57.33,
    equityB: 42.67,
    title: 'JJ Vs AQo Poker Odds And Equity',
    h1: 'JJ Vs AQo Poker Odds And Preflop Equity',
    description:
      'Exact JJ Vs AQo Preflop Odds: Pocket Jacks Leads Ace-Queen Offsuit {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Overcard And MTT Shove Math.',
    flopHitNotes: [
      'Without Flush Outs, Ace-Queen Offsuit Drops {diff(tools:jj-vs-aqs.eqB,eqB)} Points Below AQs, Giving Pocket Jacks A Commanding {eqA}% Lead.',
      'An Ace Or Queen Hits The Flop {f.aqFlop|1}% Of The Time; Across All Other Flops, Pocket Jacks Holds {f.missEq|1}% Equity.',
      'Pocket Jacks Directly Blocks Two Jacks From AQo Broadway Straight Combinations.',
    ],
    strategicTakeaways: [
      'Pocket Jacks Enjoys A {diff(eqA,eqB)|1}-Point Equity Lead Over AQo, Making JJ A Clear Value 3-Bet And Call Against Aggressive Shoves.',
      'AQo Should Avoid 4-Betting Into Tight Early-Position Ranges At 100BB Where It Trails JJ+ And AK.',
      'Use Larger 3-Bet Sizes Out Of Position With JJ To Charge Offsuit Broadways Like AQo And KQo Maximum Price To See Flops.',
    ],
    relatedSlugs: ['jj-vs-aqs', 'jj-vs-ako', 'tt-vs-ako', 'tt-vs-ajo'],
    facts: {
      aqFlop: { kind: 'freq', street: 'flop', event: { ranks: 'AQ' } },
      missEq: { kind: 'eqGiven', event: { ranks: 'AQ', max: 0 }, value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of Pocket Jacks Against Ace-Queen Offsuit?',
        answer:
          'Pocket Jacks Wins {winA}% Of Five-Card Runouts, Ace-Queen Offsuit Wins {winB}%, And {tie}% Split, Giving JJ {eqA}% Equity.',
      },
      {
        question: 'How Much Equity Does AQ Lose Being Offsuit Against JJ?',
        answer:
          'Going From Suited AQs ({tools:jj-vs-aqs.eqB}%) To Offsuit AQo ({eqB}%) Costs Ace-Queen {diff(tools:jj-vs-aqs.eqB,eqB)} Points Of Preflop Equity Against Pocket Jacks.',
      },
      {
        question: 'Should I Call A 25BB Tournament Jam With JJ If Villain Often Has AQo?',
        answer:
          'Yes. Leading AQo {eqA|1}% To {eqB|1}% Plus Crushing Smaller Pairs Makes Pocket Jacks A High-EV Call At 25BB.',
      },
    ],
  },
  {
    slug: 'tt-vs-ako',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Classic Coinflip',
    handA: 'TT',
    handAName: 'Pocket Tens',
    handACards: '10s,10h',
    handB: 'AKo',
    handBName: 'Ace-King Offsuit',
    handBCards: 'Ad,Kc',
    winA: 57.12,
    winB: 42.57,
    tie: 0.31,
    equityA: 57.28,
    equityB: 42.72,
    title: 'TT Vs AKo Poker Odds And Equity',
    h1: 'TT Vs AKo Poker Odds And Preflop Equity',
    description:
      'Exact TT Vs AKo Preflop Odds: Pocket Tens Beats Ace-King Offsuit {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Broadway Blocker Analysis.',
    flopHitNotes: [
      'Pocket Tens Blocks Two Critical Tens From AKo Broadway Straight, Boosting Tens To {eqA}% Equity Over Offsuit Ace-King.',
      'Notice That Pocket Tens Actually Holds {diff(eqA,tools:99-vs-ako.eqA)} Points More Against AKo Than Pocket Nines Does ({eqA}% Vs {tools:99-vs-ako.eqA}%) Because Of Ten Removal.',
      'An Ace Or King Falls On {f.akFlop|1}% Of Flops; On The Other {rest(f.akFlop)|1}% Pocket Tens Usually Stays Ahead.',
    ],
    strategicTakeaways: [
      'At 20BB To 35BB Tournament Stacks, Pocket Tens Is A Profitable 3-Bet Jam Or Call Against Aggressive Openers Holding AKo And AQo.',
      'In Deep 100BB Cash Games, Pocket Tens Prefers Flatting 3-Bets In Position Rather Than Turning Into A Bluff Against JJ+.',
      'On Low Rainbow Boards (7-4-2), Bet Confidently With TT To Deny AKo Free Turn Cards.',
    ],
    relatedSlugs: ['tt-vs-aks', 'jj-vs-ako', '99-vs-ako', 'tt-vs-kqs'],
    facts: {
      akFlop: { kind: 'freq', street: 'flop', event: { ranks: 'AK' } },
    },
    faqs: [
      {
        question: 'What Are The Odds Of TT Vs AKo Preflop?',
        answer:
          'Pocket Tens Wins {winA}% Of Runouts, Ace-King Offsuit Wins {winB}%, And {tie}% Split, Giving TT {eqA}% Equity Against {eqB}% For AKo.',
      },
      {
        question: 'Why Does TT Have Higher Equity Against AKo Than 99 Does?',
        answer:
          'Pocket Tens Removes Two Tens From The Deck, Cutting AKo Broadway Straight Combinations (A-K-Q-J-T) And Lifting TT {diff(eqA,tools:99-vs-ako.eqA)} Points Over 99.',
      },
      {
        question: 'Is TT A Bigger Favorite Against AKo Than Against AKs?',
        answer:
          'Yes. Pocket Tens Leads AKo {eqA}% To {eqB}%, Compared To {tools:tt-vs-aks.eqA}% To {tools:tt-vs-aks.eqB}% Against Suited AKs.',
      },
    ],
  },
  {
    slug: 'tt-vs-kqs',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Classic Coinflip',
    handA: 'TT',
    handAName: 'Pocket Tens',
    handACards: '10s,10h',
    handB: 'KQs',
    handBName: 'King-Queen Suited',
    handBCards: 'Kd,Qd',
    winA: 53.37,
    winB: 46.26,
    tie: 0.37,
    equityA: 53.56,
    equityB: 46.44,
    title: 'TT Vs KQs Poker Odds And Equity',
    h1: 'TT Vs KQs Poker Odds And Preflop Equity',
    description:
      'Exact TT Vs KQs Preflop Odds: Pocket Tens Leads King-Queen Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Coinflip And Postflop Notes.',
    flopHitNotes: [
      'KQs Holds Six Live Overcards (Three Kings, Three Queens) Plus Full Flush And Connected Straight Potential, Tightening The Race To {eqA}% Vs {eqB}%.',
      'On Ace-High Flops, Pocket Tens Remains Ahead Of Unpaired KQs Yet Faces Heavy Pressure Because KQs Represents Ace-X Credibly.',
      'A King Or Queen Appears On {f.kqFlop|1}% Of Flops, While KQs Also Flops A Four-Card Flush Draw {f.flushDraw|1}% Of The Time.',
    ],
    strategicTakeaways: [
      'KQs Plays Exceptionally Well In 3-Bet Pots In Position Because Its {eqB|1}% Equity Realizes Cleanly Across Connected Broadway Boards.',
      'Pocket Tens Should Bet For Protection On Low-To-Medium Boards (8-6-3) To Charge KQs Six Overcards And Backdoor Draws.',
      'At Short 18BB MTT Stacks, Both Hands Are Standard Late-Position Shoves And Calls.',
    ],
    relatedSlugs: ['kqs-vs-jj', 'tt-vs-aks', 'tt-vs-ako', 'qjs-vs-tt'],
    facts: {
      kqFlop: { kind: 'freq', street: 'flop', event: { ranks: 'KQ' } },
      flushDraw: { kind: 'freq', street: 'flop', event: { suitOf: 'B', min: 2, max: 2 } },
    },
    faqs: [
      {
        question: 'What Are The Odds Of TT Vs KQs Preflop?',
        answer:
          'With Non-Overlapping Suits, Pocket Tens Wins {winA}% Of Boards, King-Queen Suited Wins {winB}%, And {tie}% Tie, Yielding {eqA}% Vs {eqB}%.',
      },
      {
        question: 'Why Does KQs Have Slightly Higher Equity Against TT Than AKs Does?',
        answer:
          'King-Queen Suited Makes Additional Middle-High Straights Like Q-J-T-9 And K-Q-J-9 That AKs Cannot, Giving KQs {eqB}% Vs {tools:tt-vs-aks.eqB}% For AKs.',
      },
      {
        question: 'How Should Pocket Tens Play On A J-9-4 Two-Tone Flop Against KQs?',
        answer:
          'Proceed Carefully With Medium Bets Or Check-Calls Because KQs Frequently Flops Open-Ended Straight Draws, Flush Draws, And Overcards.',
      },
    ],
  },
  {
    slug: 'tt-vs-ajo',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Classic Coinflip',
    handA: 'TT',
    handAName: 'Pocket Tens',
    handACards: '10s,10h',
    handB: 'AJo',
    handBName: 'Ace-Jack Offsuit',
    handBCards: 'Ad,Jc',
    winA: 57.27,
    winB: 42.43,
    tie: 0.3,
    equityA: 57.42,
    equityB: 42.58,
    title: 'TT Vs AJo Poker Odds And Equity',
    h1: 'TT Vs AJo Poker Odds And Preflop Equity',
    description:
      'Exact TT Vs AJo Preflop Odds: Pocket Tens Leads Ace-Jack Offsuit {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Tournament Bubble Strategy.',
    flopHitNotes: [
      'Without Flush Outs And With Two Tens Blocked By TT, Ace-Jack Offsuit Trails Pocket Tens {eqB}% To {eqA}%.',
      'An Ace Or Jack Falls On {f.ajFlop|1}% Of Flops; Across Flops With No Card Above A Ten, Pocket Tens Holds {f.lowEq|1}% Equity.',
      'AJo Rarely Wins Without Pairing Its Ace Or Jack Unless The Board Double-Pairs Above Tens.',
    ],
    strategicTakeaways: [
      'In 15BB To 25BB MTT Spots, Pocket Tens Crushes Loose Button And Small Blind Shoves Containing AJo, ATo, And KJo.',
      'AJo Should Generally Fold To Early-Position 3-Bets At 100BB Cash Depth To Avoid Playing Dominated Offsuit Pots.',
      'On Jack-High Flops, Pocket Tens Must Slow Down Quickly Because AJo Hits Top Pair Top Kicker.',
    ],
    relatedSlugs: ['tt-vs-ako', 'jj-vs-aqo', '77-vs-ajs', 'tt-vs-99'],
    facts: {
      ajFlop: { kind: 'freq', street: 'flop', event: { ranks: 'AJ' } },
      lowEq: { kind: 'eqGiven', event: { ranks: 'AKQJ', max: 0 }, value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of Pocket Tens Against Ace-Jack Offsuit?',
        answer:
          'Pocket Tens Wins {winA}% Of Runouts, Ace-Jack Offsuit Wins {winB}%, And {tie}% Tie, Giving TT {eqA}% Total Equity.',
      },
      {
        question: 'Is AJo A Good Call Against A Tight Shove Range Including TT?',
        answer:
          'Usually No At Deep Or ICM-Pressured Stacks: AJo Trails TT {eqB}% To {eqA}% And Gets Heavily Dominated By AQ, AK, And JJ+.',
      },
      {
        question: 'How Often Does AJo Pair An Ace Or Jack On The Flop?',
        answer:
          'Holding Six Live Overcards In A 48-Card Deck, AJo Pairs An Ace Or Jack On The Flop {f.ajFlop|1}% Of The Time.',
      },
    ],
  },
  {
    slug: '99-vs-aks',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Classic Coinflip',
    handA: '99',
    handAName: 'Pocket Nines',
    handACards: '9s,9h',
    handB: 'AKs',
    handBName: 'Ace-King Suited',
    handBCards: 'Ad,Kd',
    winA: 52.21,
    winB: 47.43,
    tie: 0.37,
    equityA: 52.39,
    equityB: 47.61,
    title: '99 Vs AKs Poker Odds And Equity',
    h1: '99 Vs AKs Poker Odds And Preflop Equity',
    description:
      'Exact 99 Vs AKs Preflop Odds: Pocket Nines Edges Out Ace-King Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie) In A Razor-Thin Coinflip.',
    flopHitNotes: [
      'Because Pocket Nines Does Not Block Any Card Of AKs Broadway Straight (A-K-Q-J-T), AKs Reaches {eqB}% Equity Against Unblocked 99.',
      'That Makes 99 Vs AKs A {eqA|0}/{eqB|0} Coinflip, Closer Than QQ, JJ, Or TT Against AKs.',
      'If Pocket Nines Holds A Card Of AKs Suit (9d 9h Against Ad Kd), 99 Equity Moves From {eqA}% To {f.dBlock}%.',
    ],
    strategicTakeaways: [
      'With Dead Money From Blinds And Antes In Tournaments, Getting All-In With Either 99 Or AKs Around 20BB To 30BB Is Standard.',
      'At 100BB Cash Games, AKs Realizes Much Higher Postflop EV Than 99 Because Six Overcards And Flush Draws Dominate High Boards.',
      'Pocket Nines Should Prioritize Set-Mining In Position Deep-Stacked Rather Than 4-Betting Into Overpairs.',
    ],
    relatedSlugs: ['99-vs-ako', 'tt-vs-aks', '88-vs-aqs', '88-vs-ako'],
    facts: {
      dBlock: { kind: 'cards', a: '9d,9h', b: 'Ad,Kd', value: 'eqA' },
      akOrDraw: { kind: 'freq', street: 'flop', event: { any: [{ ranks: 'AK' }, { suitOf: 'B', min: 2 }] } },
    },
    faqs: [
      {
        question: 'Who Is The Favorite In 99 Vs AKs?',
        answer:
          'Pocket Nines Is A Slim {eqA}% To {eqB}% Favorite ({winA}% Win, {tie}% Tie) When Suits Do Not Overlap.',
      },
      {
        question: 'Why Is 99 Vs AKs Closer Than TT Vs AKs?',
        answer:
          'Pocket Tens Blocks AKs Broadway Straight Outs, Whereas Pocket Nines Leaves All Four Queens, Jacks, And Tens Live For AKs.',
      },
      {
        question: 'How Often Does AKs Hit A Pair Or Flush Draw On The Flop Against 99?',
        answer:
          'AKs Flops An Ace, A King, Or Two Or More Cards Of Its Suit On {f.akOrDraw|1}% Of All Flops.',
      },
    ],
  },
  {
    slug: '88-vs-ako',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Classic Coinflip',
    handA: '88',
    handAName: 'Pocket Eights',
    handACards: '8s,8h',
    handB: 'AKo',
    handBName: 'Ace-King Offsuit',
    handBCards: 'Ad,Kc',
    winA: 55.42,
    winB: 44.28,
    tie: 0.3,
    equityA: 55.57,
    equityB: 44.43,
    title: '88 Vs AKo Poker Odds And Equity',
    h1: '88 Vs AKo Poker Odds And Preflop Equity',
    description:
      'Exact 88 Vs AKo Preflop Odds: Pocket Eights Leads Ace-King Offsuit {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Set-Mine And MTT Flip Guide.',
    flopHitNotes: [
      'Pocket Eights Holds A Solid {eqA}% To {eqB}% Advantage Over Offsuit Ace-King Because AKo Lacks Suited Flush Equity.',
      'At Least One Overcard To Eights (9 Through A) Falls On {f.overFlop|1}% Of Flops, Making Deep Postflop Play Tricky For 88.',
      'Counterfeit Double-Paired Boards Above Eights Occasionally Hand AKo The Pot Without Pairing An Ace Or King.',
    ],
    strategicTakeaways: [
      'At 15BB To 25BB Tournament Depth, Jamming Pocket Eights Realizes Its Full {eqA|1}% Equity Against AKo Without Facing Tough Flop Decisions.',
      'At 100BB Cash Stacks, Flat-Calling A 3-Bet In Position With 88 Captures High Implied Odds When Flopping A Set.',
      'AKo Still 3-Bets And 4-Bets Relentlessly Because Blocker Removal Plus Fold Equity Generates Massive Preflop Profit.',
    ],
    relatedSlugs: ['88-vs-aqs', '99-vs-ako', '66-vs-ako', 'ako-vs-22'],
    facts: {
      overFlop: { kind: 'freq', street: 'flop', event: { ranks: '9TJQKA' } },
      eightFlop: { kind: 'freq', street: 'flop', event: { ranks: '8' } },
    },
    faqs: [
      {
        question: 'What Are The Odds Of 88 Vs AKo Preflop?',
        answer:
          'Pocket Eights Wins {winA}% Of Runouts, Ace-King Offsuit Wins {winB}%, And {tie}% Split, Giving 88 {eqA}% Equity Against {eqB}% For AKo.',
      },
      {
        question: 'Why Does 88 Perform Better Against AKo Than Against AQs?',
        answer:
          'Offsuit AKo Has No Suited Flush Potential, Giving 88 {eqA}% Equity Versus Only {tools:88-vs-aqs.eqA}% Against Suited AQs.',
      },
      {
        question: 'How Often Does Pocket Eights Flop A Set?',
        answer:
          'Pocket Eights Flops Three Of A Kind Or Better {f.eightFlop}% Of The Time.',
      },
    ],
  },
  {
    slug: '77-vs-ajs',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Classic Coinflip',
    handA: '77',
    handAName: 'Pocket Sevens',
    handACards: '7s,7h',
    handB: 'AJs',
    handBName: 'Ace-Jack Suited',
    handBCards: 'Ad,Jd',
    winA: 51.66,
    winB: 47.99,
    tie: 0.35,
    equityA: 51.83,
    equityB: 48.17,
    title: '77 Vs AJs Poker Odds And Equity',
    h1: '77 Vs AJs Poker Odds And Preflop Equity',
    description:
      'Exact 77 Vs AJs Preflop Odds: Pocket Sevens Narrowly Leads Ace-Jack Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie) In A True {eqA|0}/{eqB|0} Flip.',
    flopHitNotes: [
      'AJs Brings Six Live Overcards, Unblocked Straight Connectivity, And Full Flush Potential, Compressing Pocket Sevens Down To {eqA}%.',
      'Because Every Card From 8 Through Ace Is An Overcard To Sevens, 77 Faces At Least One Overcard On {f.overFlop|1}% Of Flops.',
      'Double-Paired Boards Above Sevens Also Give AJs Extra Counterfeit Outs Even When Unpaired.',
    ],
    strategicTakeaways: [
      'At 15BB To 20BB Tournament Stacks, Both 77 And AJs Are Profitable Late-Position Shoves Where Dead Money Makes A {eqA|0}/{eqB|0} Flip Worth Taking.',
      'At 100BB Cash Games, AJs Strongly Outperforms 77 Postflop Because It Realizes Equity Via Top Pairs And Nut Flush Draws.',
      'Pocket Sevens Should Check-Call Selectively On Low-To-Medium Boards And Fold Cleanly To Multi-Street Barrels On High Textures.',
    ],
    relatedSlugs: ['88-vs-aqs', '99-vs-aks', '66-vs-ako', 'tt-vs-ajo'],
    facts: {
      overFlop: { kind: 'freq', street: 'flop', event: { ranks: '89TJQKA' } },
    },
    faqs: [
      {
        question: 'Who Is The Favorite Between 77 And AJs?',
        answer:
          'Pocket Sevens Is A Razor-Thin Favorite At {eqA}% Equity ({winA}% Win, {tie}% Tie) Against {eqB}% Equity For Ace-Jack Suited.',
      },
      {
        question: 'Why Is 77 Vs AJs Closer Than JJ Vs AQs?',
        answer:
          'Pocket Sevens Is Vulnerable To Higher Double-Paired Boards Counterfeiting Sevens And Does Not Block Any Of AJs Straight Outs.',
      },
      {
        question: 'Can AJs Actually Lead 77 With Certain Suits?',
        answer:
          'No, Unblocked AJs Peaks Around {eqB|1}%, Though In Deep-Stacked Postflop Play AJs Often Realizes More Of The Pot Than Its Raw Equity.',
      },
    ],
  },
  {
    slug: 'aks-vs-aqs',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Dominated Matchup',
    handA: 'AKs',
    handAName: 'Ace-King Suited',
    handACards: 'As,Ks',
    handB: 'AQs',
    handBName: 'Ace-Queen Suited',
    handBCards: 'Ah,Qh',
    winA: 69.16,
    winB: 26.61,
    tie: 4.23,
    equityA: 71.28,
    equityB: 28.72,
    title: 'AKs Vs AQs Poker Odds And Equity',
    h1: 'AKs Vs AQs Poker Odds And Preflop Equity',
    description:
      'Exact AKs Vs AQs Preflop Odds: Ace-King Suited Dominates Ace-Queen Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Ace-High Flop Strategy.',
    flopHitNotes: [
      'When Both Hands Hold Different Suits, AQs Keeps Live Flush Potential Yet Still Trails AKs {eqB}% To {eqA}% Due To Ace Domination.',
      'Over {tie}% Of All Five-Card Boards Result In A Chop Because The Board Plays A Higher Pair Or Straight.',
      'On An A-8-3 Rainbow Flop (Ac 8d 3s), AQs Drops To {f.a83|1}% Equity Needing One Of Three Live Queens Or Running Cards.',
    ],
    strategicTakeaways: [
      'AKs Extracts Massive Multi-Street Value On Ace-High Boards Where AQs Rarely Folds Top Pair Strong Kicker.',
      'AQs Should Avoid 5-Bet Jamming At 100BB Against Tight Ranges Where AKs, AA, And KK Crush Its Equity.',
      'When AQs Flops A Flush Draw Alongside An Ace Or Queen, Its Equity Jumps Dramatically Even Against Dominated Kickers.',
    ],
    relatedSlugs: ['aks-vs-aqo', 'ako-vs-aqo', 'aks-vs-kqs', 'aa-vs-aks'],
    facts: {
      a83: { kind: 'board', board: 'Ac,8d,3s', value: 'eqB' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of AKs Vs AQs Preflop?',
        answer:
          'With Non-Overlapping Suits, Ace-King Suited Wins {winA}% Of Runouts, Ace-Queen Suited Wins {winB}%, And {tie}% Tie, Giving AKs {eqA}% Equity.',
      },
      {
        question: 'How Much Does Being Suited Help AQs Against AKs?',
        answer:
          'Being Suited Lifts Ace-Queen From {tools:aks-vs-aqo.eqB}% (AQo) Up To {eqB}% (AQs) Against Unblocked AKs, Adding {diff(eqB,tools:aks-vs-aqo.eqB)} Points Of Equity.',
      },
      {
        question: 'Why Is The Split Pot Frequency So High In AKs Vs AQs?',
        answer:
          'Because Both Hands Share An Ace, Any Board With Two Higher Pairs Or High Straight Cards Eliminates The King-Vs-Queen Kicker Difference.',
      },
    ],
  },
  {
    slug: 'ako-vs-aqo',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Dominated Matchup',
    handA: 'AKo',
    handAName: 'Ace-King Offsuit',
    handACards: 'As,Kh',
    handB: 'AQo',
    handBName: 'Ace-Queen Offsuit',
    handBCards: 'Ad,Qc',
    winA: 71.72,
    winB: 23.69,
    tie: 4.59,
    equityA: 74.02,
    equityB: 25.98,
    title: 'AKo Vs AQo Poker Odds And Equity',
    h1: 'AKo Vs AQo Poker Odds And Preflop Equity',
    description:
      'Exact AKo Vs AQo Preflop Odds: Ace-King Offsuit Dominates Ace-Queen Offsuit {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With 3-Bet Pot Advice.',
    flopHitNotes: [
      'AKo Vs AQo Is The Classic Dominated Big-Ace Battle, A {ratio(eqA,eqB)}-To-1 Edge: AKo Holds {eqA}% Equity While AQo Relies On Three Live Queens.',
      'About 1 In Every {inv(tie)|0} Runouts ({tie}%) Ends In A Split Pot On Double-Paired Or High Straight Boards.',
      'When An Ace Lands On The Flop, AQo Suffers Heavy Reverse Implied Odds Against AKo Top Pair Top Kicker.',
    ],
    strategicTakeaways: [
      'In Multi-Table Tournaments Around 20BB To 30BB, Calling A Tight Re-Jam With AQo Frequently Walks Straight Into Dominated AKo.',
      'On Dry Ace-High Flops In 3-Bet Pots, AKo Can Comfortably Bet Three Streets For Value While AQo Should Control Pot Size.',
      'In Button Vs Blind Battles, AQo Still Plays Aggressively Because Villain Ranges Include Many Weaker Aces Like AJ, AT, And A9.',
    ],
    relatedSlugs: ['aks-vs-aqo', 'aks-vs-aqs', 'ako-vs-kqo', 'kk-vs-ako'],
    faqs: [
      {
        question: 'What Are The Odds Of AKo Beating AQo?',
        answer:
          'Ace-King Offsuit Wins {winA}% Of Boards, Ace-Queen Offsuit Wins {winB}%, And {tie}% Split, Giving AKo {eqA}% Equity Against {eqB}% For AQo.',
      },
      {
        question: 'How Often Does AQo Outdraw AKo All-In Preflop?',
        answer:
          'Ace-Queen Offsuit Wins Outright {winB}% Of All-In Runouts, About Once Every {inv(winB)} Showdowns.',
      },
      {
        question: 'Should You Ever Fold AQo Preflop Against A 4-Bet?',
        answer:
          'Yes. At 100BB Against Tight Early-Position 4-Bets, AQo Is Heavily Dominated By AA, KK, QQ, And AK, Making A Disciplined Fold Standard.',
      },
    ],
  },
  {
    slug: 'ako-vs-kqo',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Dominated Matchup',
    handA: 'AKo',
    handAName: 'Ace-King Offsuit',
    handACards: 'As,Kh',
    handB: 'KQo',
    handBName: 'King-Queen Offsuit',
    handBCards: 'Kd,Qc',
    winA: 73.63,
    winB: 25.29,
    tie: 1.08,
    equityA: 74.17,
    equityB: 25.83,
    title: 'AKo Vs KQo Poker Odds And Equity',
    h1: 'AKo Vs KQo Poker Odds And Preflop Equity',
    description:
      'Exact AKo Vs KQo Preflop Odds: Ace-King Offsuit Dominates King-Queen Offsuit {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With King-Flop Tips.',
    flopHitNotes: [
      'AKo Dominates Both The Shared King And High-Card Showdown Value, Holding {eqA}% Equity Over KQo.',
      'Unlike AKo Vs AQo ({tools:ako-vs-aqo.tie}% Tie), The Tie Rate Drops To {tie}% Because Whenever Neither Hand Pairs, AKo Ace-High Wins Outright.',
      'On King-High Flops, KQo Top Pair Good Kicker Is Trapped With Only Three Live Queen Outs.',
    ],
    strategicTakeaways: [
      'KQo Should Fold Against Tight Early-Position 3-Bets Out Of Position At 100BB Because Domination By AK And KK Destroys Realized EV.',
      'AKo Extracts Maximum Value On King-High Dry Flops Because Opponents Rarely Fold Top Pair Queen Kicker.',
      'In Late-Position Steal Battles, KQo Remains A Profitable Open And Light 3-Bet Bluff Thanks To Its King And Queen Blockers.',
    ],
    relatedSlugs: ['aks-vs-kqs', 'ako-vs-aqo', 'kk-vs-ako', 'kqs-vs-jj'],
    facts: {
      kqs: { kind: 'cards', a: 'As,Kh', b: 'Kd,Qd', value: 'eqB' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of AKo Vs KQo Preflop?',
        answer:
          'Ace-King Offsuit Wins {winA}% Of Runouts, King-Queen Offsuit Wins {winB}%, And {tie}% Tie, Yielding A {eqA}% To {eqB}% Equity Split.',
      },
      {
        question: 'Why Is The Tie Rate Lower In AKo Vs KQo Than In AKo Vs AQo?',
        answer:
          'When The Board Runs Out Without Helping Either Hand, AKo Ace-High Beats KQo Outright, Cutting Split Pots From {tools:ako-vs-aqo.tie}% (AKo Vs AQo) Down To {tie}%.',
      },
      {
        question: 'How Much Equity Does KQs Gain Over KQo Against AKo?',
        answer:
          'Being Suited Adds {diff(f.kqs,eqB)} Points Of Flush Equity, Lifting King-Queen From {eqB}% (KQo) To {f.kqs}% (Kd Qd Against As Kh).',
      },
    ],
  },
  {
    slug: 'a5s-vs-kk',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Overcard',
    handA: 'A5s',
    handAName: 'Ace-Five Suited',
    handACards: 'Ad,5d',
    handB: 'KK',
    handBName: 'Pocket Kings',
    handBCards: 'Ks,Kh',
    winA: 33.42,
    winB: 66.18,
    tie: 0.4,
    equityA: 33.62,
    equityB: 66.38,
    title: 'A5s Vs KK Poker Odds And Equity',
    h1: 'A5s Vs KK Poker Odds And Preflop Equity',
    description:
      'Exact A5s Vs KK Preflop Odds: Ace-Five Suited Holds {eqA}% Equity Against Pocket Kings ({eqB}%), Explaining Why Solvers 4-Bet Bluff A5s.',
    flopHitNotes: [
      'A5s Retains A Surprising {eqA}% Equity Against Pocket Kings Thanks To Three Live Aces, Nut Flush Draws, And Wheel Straight Outs (A-2-3-4-5).',
      'Notice That A5s ({eqA}%) Holds Almost As Much Equity Against KK As AKs Does ({tools:kk-vs-aks.eqB}%) Because A5s Adds Clean Wheel Straight Combinations.',
      'An Ace Hits The Flop {f.aceFlop}% Of The Time, Instantly Turning The Tables On Pocket Kings.',
    ],
    strategicTakeaways: [
      'A5s Is The Flagship GTO 4-Bet Bluff In 100BB Cash Games Because Holding An Ace Cuts Possible AA Combos From 6 To 3 And AK Combos From 16 To 12 While Retaining {eqA|1}% Equity Even When Called By KK.',
      'When Called By Pocket Kings, A5s Plays Aggressively On Ace-High Boards And Two-Tone Wheel Textures.',
      'Pocket Kings Still Holds A {ratio(eqB,eqA)}-To-1 Edge Overall And Should Never Fold Preflop To Polarized 4-Bet Ranges.',
    ],
    relatedSlugs: ['kk-vs-aks', 'kk-vs-aqs', 'a3s-vs-random', 'aa-vs-kk'],
    facts: {
      aceFlop: { kind: 'freq', street: 'flop', event: { ranks: 'A' } },
      aqo: { kind: 'cards', a: 'Ad,Qc', b: 'Ks,Kh', value: 'eqA' },
    },
    faqs: [
      {
        question: 'Why Do GTO Solvers Love 4-Bet Bluffing A5s Against Ranges With KK?',
        answer:
          'A5s Blocks Opponent Pocket Aces And Ace-King, Folds Easily To 5-Bets, And Still Retains {eqA}% Equity Via Three Aces, Nut Flushes, And Wheel Straights When Called By KK.',
      },
      {
        question: 'What Are The Exact Odds Of A5s Vs KK?',
        answer:
          'Ace-Five Suited Wins {winA}% Of Runouts, Pocket Kings Wins {winB}%, And {tie}% Tie, Giving A5s {eqA}% Equity Against {eqB}% For KK.',
      },
      {
        question: 'Does A5s Have Better Equity Against KK Than AQo Does?',
        answer:
          'Yes. Being Suited With Wheel Connectivity Gives A5s {eqA}% Against KK, Ahead Of Offsuit AQo ({f.aqo}% With Ad Qc).',
      },
    ],
  },
  {
    slug: 'kqs-vs-jj',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Classic Coinflip',
    handA: 'KQs',
    handAName: 'King-Queen Suited',
    handACards: 'Kd,Qd',
    handB: 'JJ',
    handBName: 'Pocket Jacks',
    handBCards: 'Js,Jh',
    winA: 46.27,
    winB: 53.34,
    tie: 0.38,
    equityA: 46.47,
    equityB: 53.53,
    title: 'KQs Vs JJ Poker Odds And Equity',
    h1: 'KQs Vs JJ Poker Odds And Preflop Equity',
    description:
      'Exact KQs Vs JJ Preflop Odds: King-Queen Suited Holds {eqA}% Equity Against Pocket Jacks ({eqB}%), With Coinflip And 3-Bet Pot Strategy.',
    flopHitNotes: [
      'KQs Brings Six Live Overcards (Three Kings, Three Queens) Plus Full Flush Equity, Creating A Tight {eqA}% Vs {eqB}% Race.',
      'A King Or Queen Appears On {f.kqFlop|1}% Of Flops, While KQs Also Flops A Four-Card Flush Draw {f.flushDraw|1}% Of The Time.',
      'Pocket Jacks Blocks Two Jacks From KQs Broadway And Q-J-T-9 Straight Outs, Preserving Its {eqB}% Advantage.',
    ],
    strategicTakeaways: [
      'KQs Is One Of The Highest-Playability Hands In Holdem, Realizing Its {eqA|1}% Equity Smoothly In Position Against Pocket Jacks.',
      'At 20BB To 30BB Tournament Stacks, Both KQs And JJ Frequently Stack Off In Cutoff Vs Button Or Blind Battles.',
      'Pocket Jacks Should Bet For Value And Protection On Low-To-Medium Boards Before Scare King Or Queen Turns Arrive.',
    ],
    relatedSlugs: ['tt-vs-kqs', 'jj-vs-aqs', 'aks-vs-kqs', 'qjs-vs-tt'],
    facts: {
      kqFlop: { kind: 'freq', street: 'flop', event: { ranks: 'KQ' } },
      flushDraw: { kind: 'freq', street: 'flop', event: { suitOf: 'A', min: 2, max: 2 } },
    },
    faqs: [
      {
        question: 'What Are The Odds Of KQs Vs JJ Preflop?',
        answer:
          'With Non-Overlapping Suits, King-Queen Suited Wins {winA}% Of Boards, Pocket Jacks Wins {winB}%, And {tie}% Split, Yielding {eqA}% Vs {eqB}%.',
      },
      {
        question: 'Is KQs Almost Identical To AKs Against Pocket Jacks?',
        answer:
          'Yes. Both KQs ({eqA}%) And AKs ({tools:jj-vs-aks.eqB}%) Are Near-Identical Underdogs Against Unblocked Pocket Jacks.',
      },
      {
        question: 'How Should KQs Play Against JJ On An Ace-High Flop?',
        answer:
          'KQs Holds A Gutshot Straight Draw To A Ten Plus Strong Range Advantage As The Preflop Aggressor, Making Small Flop C-Bets Effective.',
      },
    ],
  },
  {
    slug: 'qjs-vs-tt',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Classic Coinflip',
    handA: 'QJs',
    handAName: 'Queen-Jack Suited',
    handACards: 'Qd,Jd',
    handB: 'TT',
    handBName: 'Pocket Tens',
    handBCards: '10s,10h',
    winA: 46.91,
    winB: 52.72,
    tie: 0.37,
    equityA: 47.1,
    equityB: 52.9,
    title: 'QJs Vs TT Poker Odds And Equity',
    h1: 'QJs Vs TT Poker Odds And Preflop Equity',
    description:
      'Exact QJs Vs TT Preflop Odds: Queen-Jack Suited Holds {eqA}% Equity Against Pocket Tens ({eqB}%) In A Connected High-Card Coinflip.',
    flopHitNotes: [
      'QJs Combines Six Live Overcards (Three Queens, Three Jacks) With Elite Suited Connector Straight And Flush Draws, Reaching {eqA}% Equity.',
      'Even Though Pocket Tens Removes Two Tens From QJs Straight Outs, QJs Still Outperforms AKs ({tools:tt-vs-aks.eqB}%) Against Unblocked TT.',
      'A Queen Or Jack Hits The Flop {f.qjFlop|1}% Of The Time, Usually Putting QJs Ahead.',
    ],
    strategicTakeaways: [
      'QJs Thrives In 100BB Single-Raised And 3-Bet Pots In Position Because It Flops Combo Draws And Top Pairs At High Frequency.',
      'Pocket Tens Should Bet For Protection On Dry Low Flops (7-5-2) Rather Than Giving QJs Free Turn Cards.',
      'At 15BB To 20BB MTT Stacks, QJs Is A Strong Late-Position Steal Jam That Retains {eqA}% Equity Even When Called By TT.',
    ],
    relatedSlugs: ['tt-vs-kqs', 'kqs-vs-jj', 'jts-vs-qq', 'tt-vs-aks'],
    facts: {
      qjFlop: { kind: 'freq', street: 'flop', event: { ranks: 'QJ' } },
    },
    faqs: [
      {
        question: 'What Are The Odds Of QJs Vs TT Preflop?',
        answer:
          'Queen-Jack Suited Wins {winA}% Of Runouts, Pocket Tens Wins {winB}%, And {tie}% Split, Giving QJs {eqA}% Equity Against {eqB}% For TT.',
      },
      {
        question: 'Why Does QJs Do Slightly Better Against TT Than AKs Does?',
        answer:
          'Queen-Jack Suited Connects To Both Upper And Middle Straights (K-T-9, T-9-8, 9-8-7), Reaching {eqA}% Compared To {tools:tt-vs-aks.eqB}% For AKs.',
      },
      {
        question: 'Should Pocket Tens Fold On A Q-9-4 Flop Against QJs?',
        answer:
          'Not Immediately: Tens Holds Backdoor Straight Potential And Showdown Value Against Bluffs, Typically Check-Calling One Street On Medium Sizing.',
      },
    ],
  },
  {
    slug: 'jts-vs-qq',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Suited Connector Vs Big Hand',
    handA: 'JTs',
    handAName: 'Jack-Ten Suited',
    handACards: 'Jd,10d',
    handB: 'QQ',
    handBName: 'Pocket Queens',
    handBCards: 'Qs,Qh',
    winA: 18.7,
    winB: 80.93,
    tie: 0.36,
    equityA: 18.89,
    equityB: 81.11,
    title: 'JTs Vs QQ Poker Odds And Equity',
    h1: 'JTs Vs QQ Poker Odds And Preflop Equity',
    description:
      'Exact JTs Vs QQ Preflop Odds: Jack-Ten Suited Holds {eqA}% Equity Against Pocket Queens ({eqB}%), Showing How Queen Removal Affects JTs.',
    flopHitNotes: [
      'Unlike JTs Against AA ({tools:aa-vs-jts.eqB}%), Pocket Queens Directly Blocks Two Queens Crucial To JTs Upper Straights (K-Q-J-T-9 And A-K-Q-J-T), Dropping JTs To {eqA}%.',
      'JTs Still Flops A Four-Card Flush Draw Or Two Pair Or Better On {f.drawOrTwoPair|1}% Of Flops, Plus Many Open-Ended Straight Draws, Generating Strong Deep-Stack Implied Odds.',
      'On Low-To-Middle Connected Flops Like 9-8-3 Two-Tone, JTs Frequently Flips Ahead Of Pocket Queens.',
    ],
    strategicTakeaways: [
      'JTs Should Never Stack Off Preflop Against Tight 4-Bet Ranges, Instead Realizing Its Equity By Calling 3-Bets In Position Deep-Stacked.',
      'Pocket Queens Enjoys An {eqB}% Lead Preflop And Should Size Up Flop C-Bets On Wet Middle Textures To Deny Combo Draw Equity.',
      'Notice That Holding Two Queens Cuts JTs Equity By {diff(tools:aa-vs-jts.eqB,eqA)} Percentage Points Compared To Facing Pocket Aces.',
    ],
    relatedSlugs: ['aa-vs-jts', '98s-vs-aa', '76s-vs-kk', 'qjs-vs-tt'],
    facts: {
      drawOrTwoPair: { kind: 'freq', street: 'flop', event: { any: [{ suitOf: 'A', min: 2, max: 2 }, { made: 'A', atLeast: 'twoPair' }] } },
    },
    faqs: [
      {
        question: 'Why Does JTs Have Less Equity Against QQ Than Against AA?',
        answer:
          'Pocket Queens Blocks Two Queens That JTs Needs For High Straights (K-Q-J-T-9 And Q-J-T-9-8), Dropping JTs From {tools:aa-vs-jts.eqB}% Against AA Down To {eqA}% Against QQ.',
      },
      {
        question: 'What Are The Exact Win And Tie Odds Of JTs Vs QQ?',
        answer:
          'Jack-Ten Suited Wins {winA}% Of Boards, Pocket Queens Wins {winB}%, And {tie}% Tie, Giving QQ {eqB}% Total Equity.',
      },
      {
        question: 'Is JTs Still A Profitable Call Against A 3-Bet From QQ?',
        answer:
          'At 100BB+ In Position Against A Full 3-Bet Range (Not Just QQ), Yes, Because JTs High Implied Odds And Playability Realize Strongly Postflop.',
      },
    ],
  },
  {
    slug: '98s-vs-aa',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Suited Connector Vs Big Hand',
    handA: '98s',
    handAName: 'Nine-Eight Suited',
    handACards: '9d,8d',
    handB: 'AA',
    handBName: 'Pocket Aces',
    handBCards: 'As,Ah',
    winA: 22.47,
    winB: 77.22,
    tie: 0.3,
    equityA: 22.62,
    equityB: 77.38,
    title: '98s Vs AA Poker Odds And Equity',
    h1: '98s Vs AA Poker Odds And Preflop Equity',
    description:
      'Exact 98s Vs AA Preflop Odds: Nine-Eight Suited Holds {eqA}% Equity Against Pocket Aces ({eqB}%), Making 98s A Top Non-Pair Hand Vs Aces.',
    flopHitNotes: [
      'Nine-Eight Suited Holds {eqA}% Equity Against Unblocked Pocket Aces, Beating Even JTs ({tools:aa-vs-jts.eqB}%) Because Every Straight Made By 98s Is Completely Unblocked By Aces.',
      '98s Can Complete Four Distinct Five-Card Straights (Q-J-T-9-8, J-T-9-8-7, T-9-8-7-6, And 9-8-7-6-5) Without Ever Helping AA Make A Straight.',
      'On Coordinated Two-Tone Flops 98s Can Take Over: It Holds {f.b762|1}% On 7d 6d 2c And {f.bt73|1}% On Td 7c 3d Against Pocket Aces.',
    ],
    strategicTakeaways: [
      'Suited Connectors Like 98s, 87s, And 76s Are The Premier Deep-Stack Crack-Aces Hands Because Of Maximum Independent Straight Plus Flush Coverage.',
      'At 150BB To 200BB Cash Depth, Calling Position 3-Bets With 98s Prints Implied Odds Whenever Pocket Aces Overplays A Single Overpair.',
      'Pocket Aces Should Use Defensive Medium-To-Large Bets On Wet Middle Flops And Avoid Stacking Off Blindly On Four-Straight Runouts.',
    ],
    relatedSlugs: ['aa-vs-jts', '76s-vs-kk', 'jts-vs-qq', 'aa-vs-72o'],
    facts: {
      b762: { kind: 'board', board: '7d,6d,2c', value: 'eqA' },
      bt73: { kind: 'board', board: '10d,7c,3d', value: 'eqA' },
      shared: { kind: 'cards', a: '9d,8d', b: 'Ad,Ah', value: 'eqA' },
    },
    faqs: [
      {
        question: 'Why Does 98s Have Better Odds Against AA Than JTs Does?',
        answer:
          'All Four Of 98s Straight Combinations (5-9 Through 8-Q) Are Completely Independent Of Aces, Lifting 98s To {eqA}% Compared To {tools:aa-vs-jts.eqB}% For JTs.',
      },
      {
        question: 'What Are The Exact Odds Of 98s Vs AA Preflop?',
        answer:
          'Nine-Eight Suited Wins {winA}% Of Runouts, Pocket Aces Wins {winB}%, And {tie}% Split, Producing A {eqA}% To {eqB}% Equity Split.',
      },
      {
        question: 'How Does Suit Overlap Change 98s Vs AA?',
        answer:
          'If One Ace Shares 98s Suit (Ad Ah Against 9d 8d), 98s Drops From {eqA}% To {f.shared}% Due To Flush Card Removal.',
      },
    ],
  },
  {
    slug: '76s-vs-kk',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Suited Connector Vs Big Hand',
    handA: '76s',
    handAName: 'Seven-Six Suited',
    handACards: '7d,6d',
    handB: 'KK',
    handBName: 'Pocket Kings',
    handBCards: 'Ks,Kh',
    winA: 22.87,
    winB: 76.82,
    tie: 0.31,
    equityA: 23.03,
    equityB: 76.97,
    title: '76s Vs KK Poker Odds And Equity',
    h1: '76s Vs KK Poker Odds And Preflop Equity',
    description:
      'Exact 76s Vs KK Preflop Odds: Seven-Six Suited Holds {eqA}% Equity Against Pocket Kings ({eqB}%), Explaining Deep-Stack Connector Play.',
    flopHitNotes: [
      'Seven-Six Suited Holds {eqA}% Equity Against Unblocked Pocket Kings Because All Four Of Its Straights (3-7 Through 6-T) Are Completely Unblocked By Kings.',
      '76s Flops Two Pair Or Better Or A Four-Card Flush Draw On {f.drawOrTwoPair|1}% Of Flops, Plus Many Open-Ended Straight Draws.',
      'Even When Pocket Kings Leads {eqB}% Preflop, Low Connected Boards (8-5-4 Or 9-6-5) Give 76s Huge Turn And River Equity.',
    ],
    strategicTakeaways: [
      '76s Is A Staple Deep-Stack Call And Occasional 3-Bet Bluff Because It Retains {eqA}% Equity Even Against The Second-Best Hand In Holdem.',
      'Pocket Kings Should Size Bets Carefully On Low Connected Flops Where Caller Ranges Hold Sets, Two Pairs, And Made Straights.',
      'Never Confuse {eqA}% Preflop Equity With A Reason To Call All-In Preflop: 76s Value Comes Strictly From Deep Stack-To-Pot Ratios.',
    ],
    relatedSlugs: ['98s-vs-aa', 'aks-vs-76s', 'aa-vs-jts', 'kk-vs-qq'],
    facts: {
      drawOrTwoPair: { kind: 'freq', street: 'flop', event: { any: [{ suitOf: 'A', min: 2, max: 2 }, { made: 'A', atLeast: 'twoPair' }] } },
    },
    faqs: [
      {
        question: 'What Are The Odds Of 76s Vs KK Preflop?',
        answer:
          'With Different Suits, Seven-Six Suited Wins {winA}% Of Boards, Pocket Kings Wins {winB}%, And {tie}% Tie, Giving 76s {eqA}% Total Equity.',
      },
      {
        question: 'Why Do Low Suited Connectors Perform Better Against KK Than High Broadways?',
        answer:
          'Hands Like 76s Are Completely Undominated By KK And Make Four Independent Straights Plus Live Flushes, Beating Dominated Hands Like KQs Or KJs.',
      },
      {
        question: 'How Often Does 76s Crack Pocket Kings All-In Preflop?',
        answer:
          'Seven-Six Suited Wins Outright {winA}% Of The Time, About 1 In Every {inv(winA)} All-In Preflop Showdowns.',
      },
    ],
  },
  {
    slug: '66-vs-ako',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Classic Coinflip',
    handA: '66',
    handAName: 'Pocket Sixes',
    handACards: '6s,6h',
    handB: 'AKo',
    handBName: 'Ace-King Offsuit',
    handBCards: 'Ad,Kc',
    winA: 55.23,
    winB: 44.46,
    tie: 0.31,
    equityA: 55.39,
    equityB: 44.61,
    title: '66 Vs AKo Poker Odds And Equity',
    h1: '66 Vs AKo Poker Odds And Preflop Equity',
    description:
      'Exact 66 Vs AKo Preflop Odds: Pocket Sixes Leads Ace-King Offsuit {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie) In A Classic Small-Pair Flip.',
    flopHitNotes: [
      'Pocket Sixes Holds A Clear {eqA}% To {eqB}% Edge Over Offsuit Ace-King, Virtually Matching Pocket Eights ({tools:88-vs-ako.eqA}%).',
      'Because Every Card From 7 Through Ace Outranks Sixes, Double-Paired Boards Above Sixes Provide Extra Counterfeit Outs For AKo.',
      'An Ace Or King Hits The Flop {f.akFlop|1}% Of The Time; On A Low Rainbow Flop Such As 9c 4h 2s, 66 Holds {f.b942|1}% Equity.',
    ],
    strategicTakeaways: [
      'At 15BB To 25BB MTT Stacks, Open-Shoving Or Re-Jamming Pocket Sixes Maximizes Fold Equity While Still Leading Offsuit Big Slick {eqA|0}/{eqB|0}.',
      'In 100BB Cash Games, Pocket Sixes Plays Primarily For Set-Mining Implied Odds In Single-Raised And Multiway Pots.',
      'AKo Still Profitably Calls Short-Stack Jams With Blinds And Antes In The Middle Because Dead Money Bridges The {eqB}% Equity Gap.',
    ],
    relatedSlugs: ['88-vs-ako', 'ako-vs-22', '99-vs-ako', '77-vs-ajs'],
    facts: {
      akFlop: { kind: 'freq', street: 'flop', event: { ranks: 'AK' } },
      b942: { kind: 'board', board: '9c,4h,2s', value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of Pocket Sixes Against AKo?',
        answer:
          'Pocket Sixes Wins {winA}% Of Runouts, Ace-King Offsuit Wins {winB}%, And {tie}% Tie, Yielding {eqA}% Equity For 66 Against {eqB}% For AKo.',
      },
      {
        question: 'Why Does 66 Perform Better Against AKo Than 22 Does?',
        answer:
          'Pocket Sixes Is Counterfeited By Fewer Double-Paired Boards Than Pocket Deuces And Makes Slightly More Unblocked Middle Straights, Holding {eqA}% Vs {tools:ako-vs-22.eqB}% For 22.',
      },
      {
        question: 'Should I Call A 3-Bet With 66 Out Of Position At 100BB?',
        answer:
          'Usually Only Against Small 3-Bet Sizes With Deep Effective Stacks; Otherwise Fold Out Of Position Because 66 Struggles To Realize Equity Unimproved.',
      },
    ],
  },
  {
    slug: 'aakq-vs-jt98-plo4',
    game: 'plo4',
    gameLabel: '4-Card Pot-Limit Omaha (PLO4)',
    category: 'Pot-Limit Omaha (PLO4)',
    handA: 'AAKQds',
    handAName: 'AAKQ Double-Suited',
    handACards: 'As,Ah,Ks,Qh',
    handB: 'JT98ds',
    handBName: 'JT98 Double-Suited',
    handBCards: 'Jd,10c,9d,8c',
    winA: 58.63,
    winB: 41.36,
    tie: 0.01,
    equityA: 58.63,
    equityB: 41.37,
    title: 'AAKQ Vs JT98 PLO4 Odds And Equity',
    h1: 'AAKQ Vs JT98 PLO4 Odds And Preflop Equity',
    description:
      'Exact PLO4 AAKQds Vs JT98ds Odds: Double-Suited AAKQ Leads Unblocked JT98ds {eqA}% To {eqB}%, Showing Why Rundowns Thrive In 4-Card Omaha.',
    flopHitNotes: [
      'AAKQ Double-Suited Is A Top-5 PLO4 Starting Hand Combining Pocket Aces, Broadway Wrap Support, And Dual Nut Flush Draws, Holding {eqA}% Against Unblocked JT98ds.',
      'Compared To AAKKds ({tools:aakk-vs-jt98-plo4.eqA}% Vs JT98ds), Swapping The Second King For A Queen Trades Set-Backup Equity For Extra Broadway Straight Connectivity, Dropping Slightly Against JT98ds.',
      'JT98ds Still Retains Over {eqB|1}% Equity Because Connected Middle Cards Flop Massive 13-Out To 20-Out Wraps And Two-Pair Combinations.',
    ],
    strategicTakeaways: [
      'Always 3-Bet And 4-Bet AAKQ Double-Suited Preflop In PLO4 To Compress Stack-To-Pot Ratios Low Enough That Overpairs Plus Nut Flush Draws Print EV.',
      'JT98 Double-Suited Should Prefer Deep 100BB+ Single-Raised Or 3-Bet Pots In Position Rather Than Getting Stacked Preflop At Short SPR.',
      'When AAKQds Shares Both Suits With JT98ds, Flush Domination Moves AAKQds Equity From {eqA}% To {f.sameSuits}% (Ad Ac Kd Qc).',
    ],
    relatedSlugs: ['aakk-vs-jt98-plo4', 'kkqq-vs-jt98-plo4', 'aa-double-suited-vs-kk-double-suited-plo4', 'aakkj-vs-jt987-plo5'],
    facts: {
      sameSuits: { kind: 'cards', a: 'Ad,Ac,Kd,Qc', b: 'Jd,10c,9d,8c', value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of AAKQds Vs JT98ds In PLO4?',
        answer:
          'When Suits Do Not Overlap (As Ah Ks Qh Vs Jd Tc 9d 8c), AAKQ Double-Suited Wins {eqA}% Of Boards And JT98 Double-Suited Wins {winB}%, With {tie}% Ties.',
      },
      {
        question: 'Why Does AAKQds Have Slightly Lower Equity Against JT98ds Than AAKKds?',
        answer:
          'AAKKds Holds Two Pocket Pairs (Aces And Kings) Giving Double Set Protection Against Rundown Two Pairs, Whereas AAKQds Has Only One Pocket Pair.',
      },
      {
        question: 'How Does AAKQds Perform When It Dominates JT98ds Flush Suits?',
        answer:
          'Dominating Both Suits Removes JT98ds Clean Flush Outs And Turns Flush-Over-Flush Runouts Into Coolers For AAKQds, Moving Its Equity To {f.sameSuits}%.',
      },
    ],
  },
  {
    slug: 'aa-double-suited-vs-kk-double-suited-plo4',
    game: 'plo4',
    gameLabel: '4-Card Pot-Limit Omaha (PLO4)',
    category: 'Pot-Limit Omaha (PLO4)',
    handA: 'AAJTds',
    handAName: 'AA Double-Suited (AAJTds)',
    handACards: 'As,Ah,Js,10h',
    handB: 'KKQJds',
    handBName: 'KK Double-Suited (KKQJds)',
    handBCards: 'Kd,Kc,Qd,Jc',
    winA: 65.3,
    winB: 34.62,
    tie: 0.08,
    equityA: 65.34,
    equityB: 34.66,
    title: 'AAds Vs KKds PLO4 Odds And Equity',
    h1: 'AA Double-Suited Vs KK Double-Suited PLO4 Odds',
    description:
      'Exact PLO4 AA Double-Suited Vs KK Double-Suited Odds: AAJTds Leads KKQJds {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie) In A Premier Omaha Clash.',
    flopHitNotes: [
      'In Holdem, AA Crushes KK {tools:aa-vs-kk.eqA}% To {tools:aa-vs-kk.eqB}%. In 4-Card PLO, Strong Double-Suited Kings (KKQJds) Nearly Double Their Equity To {eqB}% Against Unblocked AAJTds.',
      'Dual Flush Draws Plus Broadway Straight Connectivity Give KKQJds Multiple Non-Set Paths To Crack Pocket Aces.',
      'When Both Hands Share Suits (Ad Ac Jd Tc Against Kd Kc Qd Jc), AA Double-Suited Holds The Nut Flush Draws And Moves To {f.sharedSuits}% Equity.',
    ],
    strategicTakeaways: [
      'Double-Suited Connected Kings (KKQJds, KKJTds) Can Profitably Get All-In Preflop In PLO4 With Dead Money Because {eqB|1}% Equity Against AA Plus Domination Over Rundowns Prints Chips.',
      'Unconnected Rainbow Kings (KK72r) Should Play Much More Cautiously Against 4-Bets Because They Drop To {f.kk72r}% Against Premium Aces (Kd Kc 7h 2s Against As Ah Js Th).',
      'Always Evaluate Suit Domination In PLO4: Ace-High Flush Draws Are Dramatically Stronger Than King-High Flush Draws Multiway.',
    ],
    relatedSlugs: ['aakk-vs-jt98-plo4', 'aakq-vs-jt98-plo4', 'kkqq-vs-jt98-plo4', 'aa-vs-kk'],
    facts: {
      sharedSuits: { kind: 'cards', a: 'Ad,Ac,Jd,10c', b: 'Kd,Kc,Qd,Jc', value: 'eqA' },
      kk72r: { kind: 'cards', a: 'As,Ah,Js,10h', b: 'Kd,Kc,7h,2s', value: 'eqB' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of AA Double-Suited Vs KK Double-Suited In PLO4?',
        answer:
          'With Unblocked Suits (As Ah Js Th Vs Kd Kc Qd Jc), AA Double-Suited Holds {eqA}% Equity ({winA}% Win, {tie}% Tie) Against {eqB}% For KK Double-Suited.',
      },
      {
        question: 'Why Does KK Perform So Much Better Against AA In PLO4 Than In Holdem?',
        answer:
          'Each PLO4 Hand Forms 6 Two-Card Combos, Allowing Double-Suited Connected Kings To Make Flushes, Straights, And Two Pairs Rather Than Relying Solely On Flopping A Set.',
      },
      {
        question: 'Should You Fold KK Double-Suited To A 4-Bet In PLO4?',
        answer:
          'Rarely At 100BB Or Less. Premium Double-Suited Kings Like KKQJds Retain {eqB}% Against AAJTds And Perform Strongly Against Non-AA 4-Bet Ranges.',
      },
    ],
  },
  {
    slug: 'kkqq-vs-jt98-plo4',
    game: 'plo4',
    gameLabel: '4-Card Pot-Limit Omaha (PLO4)',
    category: 'Pot-Limit Omaha (PLO4)',
    handA: 'KKQQds',
    handAName: 'KKQQ Double-Suited',
    handACards: 'Ks,Kh,Qs,Qh',
    handB: 'JT98ds',
    handBName: 'JT98 Double-Suited',
    handBCards: 'Jd,10c,9d,8c',
    winA: 62.18,
    winB: 37.8,
    tie: 0.01,
    equityA: 62.19,
    equityB: 37.81,
    title: 'KKQQ Vs JT98 PLO4 Odds And Equity',
    h1: 'KKQQ Vs JT98 PLO4 Odds And Preflop Equity',
    description:
      'Exact PLO4 KKQQds Vs JT98ds Odds: Double-Suited Kings-Queens Leads JT98ds {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie) Thanks To Double-Set Power.',
    flopHitNotes: [
      'KKQQ Double-Suited Blocks Two Kings And Two Queens Crucial To JT98ds Upper Straights While Holding Dual High-Set And Double-Flush Equity, Reaching {eqA}%.',
      'Interestingly, KKQQds ({eqA}%) Actually Edges Out AAKKds ({tools:aakk-vs-jt98-plo4.eqA}%) Against Unblocked JT98ds Because Queen Removal Heavily Cuts JT98ds High Straight Outs.',
      'Even Against A Double-Paired Monster, JT98ds Retains {eqB}% Equity Via Lower Straights, Flushes, And Two Pairs.',
    ],
    strategicTakeaways: [
      'KKQQ Double-Suited Is A Premium PLO4 3-Bet Hand That Dominates Connected Rundowns And Flops Top Set At Nearly Double Normal Frequency.',
      'Postflop On Ace-High Boards Without A Flush Draw, KKQQds Must Respect Opponent Ace-X Ranges And Shift To Pot Control.',
      'JT98ds Needs Deep Stacks And Position To Outmaneuver High Double Pairs When Low Connected Flops Arrive.',
    ],
    relatedSlugs: ['aakk-vs-jt98-plo4', 'aakq-vs-jt98-plo4', 'aa-double-suited-vs-kk-double-suited-plo4', 'aakk-vs-random-plo4'],
    facts: {
      setFlop: { kind: 'freq', street: 'flop', event: { ranks: 'KQ' } },
    },
    faqs: [
      {
        question: 'What Are The Odds Of KKQQds Vs JT98ds In PLO4?',
        answer:
          'When Suits Do Not Overlap (Ks Kh Qs Qh Vs Jd Tc 9d 8c), KKQQ Double-Suited Wins {winA}% Of Boards And JT98 Double-Suited Wins {winB}%, With {tie}% Ties.',
      },
      {
        question: 'Why Does KKQQds Slightly Outperform AAKKds Specifically Against JT98ds?',
        answer:
          'Holding Two Queens Directly Blocks JT98ds Top Straight Outs (Q-J-T-9-8 And K-Q-J-T-9), Nudging KKQQds To {eqA}% Versus {tools:aakk-vs-jt98-plo4.eqA}% For AAKKds.',
      },
      {
        question: 'How Often Does KKQQ Flop At Least One Set In PLO4?',
        answer:
          'With Two Live Pocket Pairs (Four Outs Total), KKQQ Flops A Set Or Better {f.setFlop|1}% Of The Time.',
      },
    ],
  },
  {
    slug: 'aakkj-vs-jt987-plo5',
    game: 'plo5',
    gameLabel: '5-Card Pot-Limit Omaha (PLO5)',
    category: 'Pot-Limit Omaha (PLO5)',
    handA: 'AAKKJds',
    handAName: 'AAKKJ Double-Suited',
    handACards: 'As,Ah,Ks,Kh,Jc',
    handB: 'JT987ds',
    handBName: 'JT987 Double-Suited',
    handBCards: 'Jd,10c,9d,8c,7d',
    winA: 59.68,
    winB: 40.22,
    tie: 0.1,
    equityA: 59.73,
    equityB: 40.27,
    title: 'AAKKJ Vs JT987 PLO5 Odds And Equity',
    h1: 'AAKKJ Vs JT987 PLO5 Odds And Preflop Equity',
    description:
      'Exact PLO5 AAKKJds Vs JT987ds Odds: Double-Suited AAKKJ Leads Five-Card Rundown JT987ds {eqA}% To {eqB}%, Highlighting 5-Card PLO Compression.',
    flopHitNotes: [
      'In 5-Card Pot-Limit Omaha (PLO5), Each Hand Forms 10 Two-Card Combinations Out Of {comb(52,5)} Starting Hands, Compressing Even Elite Double-Suited Aces-Kings-Jack To {eqA}% Against JT987ds.',
      'Even Sharing One Jack Blocker With JT987ds, The Five-Card Rundown Still Retains Over {winB|1}% Equity Via 20-Out Wraps, Flushes, And Multi-Pair Boards.',
      'Compare This Directly With PLO4 And Holdem To See Why PLO5 Demands A 100 To 130 Buy-In Bankroll Cushion.',
    ],
    strategicTakeaways: [
      'Push Aggressive Preflop 3-Bets And 4-Bets With AAKKJ Double-Suited In PLO5 To Drive SPR Low Before Multiway Rundowns Flop Nut Wraps.',
      'In PLO5 Multiway Pots, Unimproved Single-Pair Aces And Second-Nut Flushes Lose Value Rapidly Because Postflop Nut Density Rises Sharply Over PLO4.',
      'Use The Free Smarter.Poker Multi-Variant Odds Calculator To Test Custom 5-Card PLO Hands And Dead-Card Scenarios.',
    ],
    relatedSlugs: ['aakk-vs-jt98-plo4', 'aakq-vs-jt98-plo4', 'aakk-vs-random-plo4', 'aa-double-suited-vs-kk-double-suited-plo4'],
    faqs: [
      {
        question: 'What Are The Odds Of AAKKJds Vs JT987ds In 5-Card PLO?',
        answer:
          'With Unblocked Suits (As Ah Ks Kh Jc Vs Jd Tc 9d 8c 7d), AAKKJ Double-Suited Holds {eqA}% Equity ({winA}% Win, {tie}% Tie) Against {eqB}% For JT987 Double-Suited.',
      },
      {
        question: 'Why Are Preflop Equities Even Closer In PLO5 Than In PLO4?',
        answer:
          'Adding A Fifth Hole Card Raises Two-Card Combinations Per Hand From 6 To 10, Giving Connected Five-Card Rundowns Far More Wrap, Flush, And Two-Pair Outs.',
      },
      {
        question: 'How Many Buy-Ins Do Players Need For PLO5 Variance?',
        answer:
          'Smarter.Poker Omaha Variance Benchmarks Recommend 100 To 130 Buy-Ins For PLO5 (155 To 185 BB/100 Standard Deviation) Versus 65 To 85 Buy-Ins For PLO4.',
      },
    ],
  },
  {
    slug: 'aa-vs-tt',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Underpair',
    handA: 'AA',
    handAName: 'Pocket Aces',
    handACards: 'As,Ah',
    handB: 'TT',
    handBName: 'Pocket Tens',
    handBCards: '10d,10c',
    winA: 79.93,
    winB: 19.77,
    tie: 0.3,
    equityA: 80.08,
    equityB: 19.92,
    title: 'AA Vs TT Poker Odds And Equity',
    h1: 'AA Vs TT Poker Odds And Preflop Equity',
    description:
      'Exact AA Vs TT Preflop Odds: Pocket Aces Leads Pocket Tens {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie) Across {boards} Runouts With 4-Bet Strategy.',
    flopHitNotes: [
      'Pocket Tens Flops A Set Or Better On {f.tenFlop}% Of Flops And Completes Independent Middle Straights Like Q-J-9-8 That Never Help Pocket Aces.',
      'When No Ten Appears On The Flop, Pocket Aces Holds {f.noTenEq|1}% Equity Heading Into The Turn.',
      'A Four-Card Straight Or Flush Board Creates The {tie}% Split-Pot Frequency Across Unblocked Suits.',
    ],
    strategicTakeaways: [
      'At 100BB Effective Depth, Pocket Tens Prefers Flatting 3-Bets In Position Rather Than 4-Bet Stacking Off Into Pocket Aces.',
      'Pocket Aces Should Use Smaller Flop C-Bet Sizes On Dry Low Textures To Keep Pocket Tens Calling Multiple Streets.',
      'In Short-Stack 25BB MTT Spots, Pocket Tens Often Gets Stacked Preflop Because Villain Shoving Ranges Are Much Wider Than AA.',
    ],
    relatedSlugs: ['aa-vs-kk', 'aa-vs-qq', 'aa-vs-jj', 'aa-vs-99'],
    facts: {
      tenFlop: { kind: 'freq', street: 'flop', event: { ranks: 'T' } },
      noTenEq: { kind: 'eqGiven', event: { ranks: 'T', max: 0 }, value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Exact Preflop Odds Of AA Vs TT?',
        answer:
          'With Unblocked Suits (As Ah Vs 10d 10c), Pocket Aces Wins {winA}% Of Runouts, Pocket Tens Wins {winB}%, And {tie}% Tie, Producing An {eqA}% To {eqB}% Equity Split.',
      },
      {
        question: 'Why Does TT Have Slightly Higher Equity Against AA Than KK Does?',
        answer:
          'Pocket Tens Can Complete Four-Card Middle Straights Such As J-9-8-7 Or Q-J-9-8 Without Improving Pocket Aces, Giving TT {eqB}% Equity Versus {tools:aa-vs-kk.eqB}% For KK.',
      },
      {
        question: 'How Often Does Pocket Tens Flop A Set Against Pocket Aces?',
        answer:
          'Pocket Tens Flops Trips Or Better {f.tenFlop}% Of The Time, About Once In Every {inv(f.tenFlop)} Flops.',
      },
    ],
  },
  {
    slug: 'aa-vs-99',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Underpair',
    handA: 'AA',
    handAName: 'Pocket Aces',
    handACards: 'As,Ah',
    handB: '99',
    handBName: 'Pocket Nines',
    handBCards: '9d,9c',
    winA: 80.05,
    winB: 19.66,
    tie: 0.28,
    equityA: 80.19,
    equityB: 19.81,
    title: 'AA Vs 99 Poker Odds And Equity',
    h1: 'AA Vs 99 Poker Odds And Preflop Equity',
    description:
      'Exact AA Vs 99 Preflop Odds: Pocket Aces Leads Pocket Nines {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie) Across All {boards} Runouts With Flop Notes.',
    flopHitNotes: [
      'Pocket Nines Flops A Set Or Better {f.nineFlop}% Of The Time And Can Make Standalone Straights On 8-7-6-5 And J-T-8-7 Boards.',
      'Even When Pocket Nines Flops Top Set (9h 6c 2d), Pocket Aces Still Holds Two Live Ace Outs And {f.b962|1}% Equity.',
      'Across Flops Without A Nine, Pocket Aces Holds {f.noNineEq|1}% Equity.',
    ],
    strategicTakeaways: [
      'Pocket Nines Generates Its Highest EV Against Pocket Aces By Set-Mining Deep-Stacked In Position With Strong Implied Odds.',
      'With Deep Enough Implied Odds, Calling A Single Raise Or Small 3-Bet With 99 Pays Off Heavily When A Nine Lands.',
      'Pocket Aces Should Watch For Check-Raises On 9-6-2 And 9-7-4 Textures Where 99 Realizes Maximum Set Value.',
    ],
    relatedSlugs: ['aa-vs-tt', 'aa-vs-jj', 'kk-vs-99', '99-vs-88'],
    facts: {
      nineFlop: { kind: 'freq', street: 'flop', event: { ranks: '9' } },
      b962: { kind: 'board', board: '9h,6c,2d', value: 'eqA' },
      noNineEq: { kind: 'eqGiven', event: { ranks: '9', max: 0 }, value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of Pocket Aces Against Pocket Nines?',
        answer:
          'Pocket Aces Wins {winA}% Of All {boards} Runouts, Pocket Nines Wins {winB}%, And {tie}% End In A Split Pot, Giving AA {eqA}% Equity Against {eqB}% For 99.',
      },
      {
        question: 'How Often Does Pocket Nines Beat Pocket Aces All-In Preflop?',
        answer:
          'Pocket Nines Wins Outright {winB}% Of The Time, About 1 In Every {inv(winB)} All-In Showdowns.',
      },
      {
        question: 'Should Pocket Nines Call A 3-Bet At 100BB Cash Depth?',
        answer:
          'Yes In Position Against Standard 3-Bet Sizes, Because 99 Realizes Strong Set-Mining Implied Odds Against Overpairs Like AA And KK.',
      },
    ],
  },
  {
    slug: 'kk-vs-tt',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Underpair',
    handA: 'KK',
    handAName: 'Pocket Kings',
    handACards: 'Ks,Kh',
    handB: 'TT',
    handBName: 'Pocket Tens',
    handBCards: '10d,10c',
    winA: 80.3,
    winB: 19.37,
    tie: 0.33,
    equityA: 80.46,
    equityB: 19.54,
    title: 'KK Vs TT Poker Odds And Equity',
    h1: 'KK Vs TT Poker Odds And Preflop Equity',
    description:
      'Exact KK Vs TT Preflop Odds: Pocket Kings Dominates Pocket Tens {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Ace-Flop And 4-Bet Strategy Notes.',
    flopHitNotes: [
      'Pocket Kings Holds A {ratio(eqA,eqB)}-To-1 Preflop Advantage Over Pocket Tens Across Unblocked Suits ({eqA}% Vs {eqB}%).',
      'When An Ace Lands On The Flop ({f.aceFlop}% Of Flops), Both Hands Slow Down Even Though, With No King Or Ten Alongside It, Kings Still Holds {f.aceFlopEq|1}% Equity.',
      'Pocket Tens Relies Primarily On Hitting One Of Two Remaining Tens ({f.tenFlop}% Flop Set Rate) Or A Four-Card Flush.',
    ],
    strategicTakeaways: [
      'Pocket Kings Should Size 3-Bets And 4-Bets To Build Pots Preflop Because Medium Pairs Like TT Frequently Call In Position.',
      'On Dry Ten-Free Flops Like 8-5-2 Or 9-4-2, Pocket Kings Extracts Thin Three-Street Value From Pocket Tens.',
      'Facing Heavy Early-Position 4-Bets At 100BB, Pocket Tens Can Flat In Position Rather Than Jamming Into KK And AA.',
    ],
    relatedSlugs: ['aa-vs-tt', 'kk-vs-qq', 'kk-vs-jj', 'kk-vs-99'],
    facts: {
      aceFlop: { kind: 'freq', street: 'flop', event: { ranks: 'A' } },
      aceFlopEq: { kind: 'eqGiven', event: { all: [{ ranks: 'A' }, { ranks: 'KT', max: 0 }] }, value: 'eqA' },
      tenFlop: { kind: 'freq', street: 'flop', event: { ranks: 'T' } },
      a72: { kind: 'board', board: 'Ac,7h,2s', value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Exact Odds Of KK Vs TT Preflop?',
        answer:
          'Pocket Kings Wins {winA}% Of Runouts, Pocket Tens Wins {winB}%, And {tie}% Split, Giving KK {eqA}% Equity Against {eqB}% For TT.',
      },
      {
        question: 'How Does An Ace-High Flop Affect KK Vs TT?',
        answer:
          'Although Both Players Fear Ace-High Holdings, Pocket Kings Remains A {f.a72|1}% Favorite Over Pocket Tens On An A-7-2 Rainbow Flop (Ac 7h 2s).',
      },
      {
        question: 'Is Pocket Tens Ever A 5-Bet Shove At 100BB?',
        answer:
          'Rarely Against Early-Position Ranges Dominated By AA And KK, Though TT Can Jam Profitably Against Wide Button Or Blind 4-Bets.',
      },
    ],
  },
  {
    slug: 'kk-vs-99',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Underpair',
    handA: 'KK',
    handAName: 'Pocket Kings',
    handACards: 'Ks,Kh',
    handB: '99',
    handBName: 'Pocket Nines',
    handBCards: '9d,9c',
    winA: 79.99,
    winB: 19.69,
    tie: 0.31,
    equityA: 80.15,
    equityB: 19.85,
    title: 'KK Vs 99 Poker Odds And Equity',
    h1: 'KK Vs 99 Poker Odds And Preflop Equity',
    description:
      'Exact KK Vs 99 Preflop Odds: Pocket Kings Leads Pocket Nines {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Set-Mining And Postflop Strategy.',
    flopHitNotes: [
      'Pocket Kings Maintains A {eqA|0}/{eqB|0} Edge Over Pocket Nines Across All {boards} Five-Card Boards.',
      'Pocket Nines Flops A Set Or Better {f.nineFlop}% Of The Time And Picks Up Slightly More Independent Straight Outs Than TT Because Nines Do Not Overlap King-High Broadways.',
      'On Low Rainbow Flops Below Nine (7-5-2), Both Hands Have Overpairs, Setting Up Profitable Value Spots For KK.',
    ],
    strategicTakeaways: [
      'Pocket Kings Should Continue Value Betting Low Flops (8-6-2, 7-4-2) Where Pocket Nines Acts As A Sticky Second-Best Overpair.',
      'Pocket Nines Should Avoid Overplaying Single-Pair Strength Against Tight 3-Bet And 4-Bet Ranges Packed With KK And AA.',
      'In 20BB Tournament Spots, 99 Still Shoves Profitably Over Late-Position Opens Even When Occasionally Running Into KK.',
    ],
    relatedSlugs: ['kk-vs-tt', 'aa-vs-99', 'qq-vs-99', '99-vs-88'],
    facts: {
      nineFlop: { kind: 'freq', street: 'flop', event: { ranks: '9' } },
    },
    faqs: [
      {
        question: 'What Are The Preflop Odds Of KK Vs 99?',
        answer:
          'Pocket Kings Wins {winA}% Of Boards, Pocket Nines Wins {winB}%, And {tie}% Tie, Yielding {eqA}% Equity For KK Against {eqB}% For 99.',
      },
      {
        question: 'How Often Does Pocket Nines Crack Pocket Kings?',
        answer:
          'Pocket Nines Wins Outright {winB}% Of All-In Showdowns, About 1 In Every {inv(winB)} Times.',
      },
      {
        question: 'What Is The Best Way To Play 99 Against A Tight 3-Bettor?',
        answer:
          'Call In Position With Deep Stacks To Set-Mine For High Implied Odds Rather Than Turning 99 Into A Thin 4-Bet Jam.',
      },
    ],
  },
  {
    slug: 'qq-vs-tt',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Underpair',
    handA: 'QQ',
    handAName: 'Pocket Queens',
    handACards: 'Qs,Qh',
    handB: 'TT',
    handBName: 'Pocket Tens',
    handBCards: '10d,10c',
    winA: 80.72,
    winB: 18.95,
    tie: 0.33,
    equityA: 80.89,
    equityB: 19.11,
    title: 'QQ Vs TT Poker Odds And Equity',
    h1: 'QQ Vs TT Poker Odds And Preflop Equity',
    description:
      'Exact QQ Vs TT Preflop Odds: Pocket Queens Dominates Pocket Tens {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Overcard And 3-Bet Strategy.',
    flopHitNotes: [
      'Pocket Queens Blocks Two Queens Needed For Pocket Tens Upper Straight Outs (K-Q-J-T-9), Pushing QQ Up To {eqA}% Equity.',
      'An Ace Or King Falls On {f.akFlop|1}% Of Flops When Neither Player Holds One, Turning Postflop Play Into Careful Range Reading.',
      'On 9-High Or Lower Flops, Pocket Queens Extracts Huge Value From Pocket Tens Calling Down As A Smaller Overpair.',
    ],
    strategicTakeaways: [
      'Pocket Queens Dominates Medium Pairs, {eqA|0}/{eqB|0} Against TT And {tools:qq-vs-jj.eqA|0}/{tools:qq-vs-jj.eqB|0} Against JJ, Making QQ A Mandatory Value 3-Bet From Every Seat.',
      'In Multi-Table Tournaments At 30BB Depth, QQ Happily Calls Off TT Shoves For A {ratio(eqA,eqB)}-To-1 Equity Edge.',
      'Pocket Tens Must Stay Disciplined On Low Dry Runouts When Facing Triple-Barrel Pressure From An Uncapped 3-Betting Range.',
    ],
    relatedSlugs: ['qq-vs-jj', 'qq-vs-99', 'aa-vs-tt', 'kk-vs-tt'],
    facts: {
      akFlop: { kind: 'freq', street: 'flop', event: { ranks: 'AK' } },
      tenFlop: { kind: 'freq', street: 'flop', event: { ranks: 'T' } },
      tenRiver: { kind: 'freq', street: 'river', event: { ranks: 'T' } },
    },
    faqs: [
      {
        question: 'What Are The Odds Of Pocket Queens Against Pocket Tens?',
        answer:
          'Pocket Queens Wins {winA}% Of Runouts, Pocket Tens Wins {winB}%, And {tie}% Tie, Giving QQ {eqA}% Equity Against {eqB}% For TT.',
      },
      {
        question: 'Why Does QQ Have Slightly Higher Equity Against TT Than AA Does?',
        answer:
          'Holding Two Queens Blocks Pocket Tens Best Straight Combinations (K-Q-J-T-9 And Q-J-T-9-8), Lifting QQ To {eqA}% Versus {tools:aa-vs-tt.eqA}% For AA.',
      },
      {
        question: 'How Often Does TT Hit A Set Against QQ?',
        answer:
          'Pocket Tens Flops A Set Or Better {f.tenFlop}% Of The Time And Sees At Least One Ten By The River {f.tenRiver|1}% Of The Time.',
      },
    ],
  },
  {
    slug: 'qq-vs-99',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Underpair',
    handA: 'QQ',
    handAName: 'Pocket Queens',
    handACards: 'Qs,Qh',
    handB: '99',
    handBName: 'Pocket Nines',
    handBCards: '9d,9c',
    winA: 80.36,
    winB: 19.33,
    tie: 0.32,
    equityA: 80.52,
    equityB: 19.48,
    title: 'QQ Vs 99 Poker Odds And Equity',
    h1: 'QQ Vs 99 Poker Odds And Preflop Equity',
    description:
      'Exact QQ Vs 99 Preflop Odds: Pocket Queens Leads Pocket Nines {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Overpair Value And Set-Mining Tips.',
    flopHitNotes: [
      'Pocket Queens Blocks Q-J-T-9-8 Straight Runouts Against Pocket Nines, Securing An {eqA}% To {eqB}% Preflop Edge.',
      'Pocket Nines Flops A Set Or Better {f.nineFlop}% Of The Time And Then Holds {f.afterSet|1}% Equity Against Queens.',
      'On 8-High Or Lower Flops, Both Hands Hold Overpairs, Creating Classic Three-Street Value Spots For Queens.',
    ],
    strategicTakeaways: [
      'Pocket Queens Should Bet Medium Sizes Across Low Textures To Keep Pocket Nines Calling Flop And Turn.',
      'In Button Vs Big Blind 3-Bet Pots, Pocket Nines Realizes High Implied Odds By Flatting In Position Rather Than 4-Betting.',
      'On Ace-High Or King-High Flops, Pocket Queens Shifts To Check-Call Pot Control While Still Dominating Pocket Nines.',
    ],
    relatedSlugs: ['qq-vs-tt', 'jj-vs-99', 'kk-vs-99', 'aa-vs-99'],
    facts: {
      nineFlop: { kind: 'freq', street: 'flop', event: { ranks: '9' } },
      afterSet: { kind: 'eqGiven', event: { ranks: '9' }, value: 'eqB' },
    },
    faqs: [
      {
        question: 'What Are The Exact Preflop Odds Of QQ Vs 99?',
        answer:
          'Pocket Queens Wins {winA}% Of Boards, Pocket Nines Wins {winB}%, And {tie}% Split, Producing An {eqA}% To {eqB}% Equity Split.',
      },
      {
        question: 'How Often Does Pocket Nines Outdraw Pocket Queens?',
        answer:
          'Pocket Nines Wins Outright {winB}% Of All-In Preflop Showdowns, About 1 In Every {inv(winB)} Times.',
      },
      {
        question: 'Should Pocket Nines Ever 4-Bet Against Pocket Queens?',
        answer:
          'At 100BB Cash Games, Calling A 3-Bet In Position With 99 Outperforms 4-Betting Because 99 Gets Crushed By QQ+ When Stacked Preflop.',
      },
    ],
  },
  {
    slug: 'jj-vs-99',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Underpair',
    handA: 'JJ',
    handAName: 'Pocket Jacks',
    handACards: 'Js,Jh',
    handB: '99',
    handBName: 'Pocket Nines',
    handBCards: '9d,9c',
    winA: 80.75,
    winB: 18.9,
    tie: 0.34,
    equityA: 80.93,
    equityB: 19.07,
    title: 'JJ Vs 99 Poker Odds And Equity',
    h1: 'JJ Vs 99 Poker Odds And Preflop Equity',
    description:
      'Exact JJ Vs 99 Preflop Odds: Pocket Jacks Leads Pocket Nines {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Medium-Pair Cooler Strategy Notes.',
    flopHitNotes: [
      'Pocket Jacks Directly Blocks Pocket Nines Highest Straight Outs (K-Q-J-T-9 And Q-J-T-9-8), Lifting JJ To {eqA}% Equity.',
      'An Overcard Above Jack (A, K, Or Q) Appears On {f.overFlop|1}% Of Flops, Though JJ Still Holds {f.overEq|1}% Equity Against 99 On Those Boards.',
      'Pocket Nines Needs One Of Two Remaining Nines Or A Running Four-Card Flush To Catch Up.',
    ],
    strategicTakeaways: [
      'In 25BB To 40BB Tournament Battles, Pocket Jacks Prints Money Calling Off Shoves From Medium Pairs Like 99 And 88.',
      'On 8-6-2 Or 7-5-3 Flops, Pocket Jacks Can Bet Three Streets For Value Against Pocket Nines Calling As An Overpair.',
      'Because Both Hands Block Middle Cards, Turn And River Cards That Pair The Board Frequently Favor Pocket Jacks.',
    ],
    relatedSlugs: ['jj-vs-tt', 'qq-vs-99', '99-vs-88', 'tt-vs-99'],
    facts: {
      overFlop: { kind: 'freq', street: 'flop', event: { ranks: 'AKQ' } },
      overEq: { kind: 'eqGiven', event: { ranks: 'AKQ' }, value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of JJ Vs 99 Preflop?',
        answer:
          'Pocket Jacks Wins {winA}% Of All {boards} Runouts, Pocket Nines Wins {winB}%, And {tie}% Tie, Giving JJ {eqA}% Equity Against {eqB}% For 99.',
      },
      {
        question: 'Why Does JJ Have {eqA}% Equity Over 99?',
        answer:
          'Pocket Jacks Removes Two Jacks That Pocket Nines Needs For Upper Straights, Restricting 99 Almost Exclusively To Set And Running Flush Outs.',
      },
      {
        question: 'Should Pocket Nines Fold To A 3-Bet From Pocket Jacks?',
        answer:
          'No. At 100BB Depth In Position, 99 Calls Standard 3-Bets Profitably Against A Full Balanced Range That Includes AK, AQ, And Suited Bluffs.',
      },
    ],
  },
  {
    slug: '99-vs-88',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Underpair',
    handA: '99',
    handAName: 'Pocket Nines',
    handACards: '9s,9h',
    handB: '88',
    handBName: 'Pocket Eights',
    handBCards: '8d,8c',
    winA: 80.95,
    winB: 18.46,
    tie: 0.59,
    equityA: 81.24,
    equityB: 18.76,
    title: '99 Vs 88 Poker Odds And Equity',
    h1: '99 Vs 88 Poker Odds And Preflop Equity',
    description:
      'Exact 99 Vs 88 Preflop Odds: Pocket Nines Dominates Pocket Eights {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), Explaining Adjacent-Pair Blocker Math.',
    flopHitNotes: [
      'Adjacent Pocket Pairs Always Produce A Slightly Higher Equity Edge (~{eqA}% Vs {eqB}%) Because The Higher Pair Directly Blocks The Lower Pair Straight Outs.',
      'The Split-Pot Rate Climbs To {tie}% Because Double-Paired Boards Higher Than Nine (Like K-K-Q-Q-A) Counterfeit Both Pairs.',
      'Across Seven-High Or Lower Flops, Pocket Nines Holds {f.lowEq|1}% Equity Against Pocket Eights.',
    ],
    strategicTakeaways: [
      'Pocket Nines Is A Strong 3-Bet Or Jam Candidate In Late-Position Tournament Battles Where Pocket Eights Frequently Calls Off.',
      'On Double-Paired Boards Higher Than Nine, Recognize That Both Medium Pairs Get Counterfeited Into Playing The Board.',
      'In Deep Cash Games, Set-Over-Set Coolers On 9-8-X Flops Are Mathematically Rare ({f.setOverSet}% Of Flops) But Unavoidable.',
    ],
    relatedSlugs: ['tt-vs-99', '88-vs-77', 'jj-vs-99', '99-vs-aqo'],
    facts: {
      lowEq: { kind: 'eqGiven', event: { ranks: '89TJQKA', max: 0 }, value: 'eqA' },
      setOverSet: { kind: 'freq', street: 'flop', event: { all: [{ ranks: '9' }, { ranks: '8' }] } },
    },
    faqs: [
      {
        question: 'What Are The Exact Preflop Odds Of 99 Vs 88?',
        answer:
          'Pocket Nines Wins {winA}% Of Runouts, Pocket Eights Wins {winB}%, And {tie}% Tie, Giving 99 {eqA}% Equity Against {eqB}% For 88.',
      },
      {
        question: 'Why Is The Tie Rate Higher In 99 Vs 88 Than In AA Vs KK?',
        answer:
          'Because Five Ranks Above Nine (A, K, Q, J, T) Can Double-Pair On The Board And Counterfeit Both 99 And 88, Pushing Chops Up To {tie}%.',
      },
      {
        question: 'How Often Does Pocket Eights Crack Pocket Nines?',
        answer:
          'Pocket Eights Wins Outright {winB}% Of The Time, About 1 In Every {inv(winB)} All-In Preflop Showdowns.',
      },
    ],
  },
  {
    slug: '88-vs-77',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Underpair',
    handA: '88',
    handAName: 'Pocket Eights',
    handACards: '8s,8h',
    handB: '77',
    handBName: 'Pocket Sevens',
    handBCards: '7d,7c',
    winA: 80.7,
    winB: 18.44,
    tie: 0.86,
    equityA: 81.13,
    equityB: 18.87,
    title: '88 Vs 77 Poker Odds And Equity',
    h1: '88 Vs 77 Poker Odds And Preflop Equity',
    description:
      'Exact 88 Vs 77 Preflop Odds: Pocket Eights Leads Pocket Sevens {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Counterfeit And MTT Jam Strategy.',
    flopHitNotes: [
      'Pocket Eights Blocks Two Eights Needed For Pocket Sevens Straight Combinations, Keeping 88 Above {eqA|1}% Preflop Equity.',
      'Six High Ranks (A Through 9) Can Double-Pair On The Board To Counterfeit Both Hands, Raising The Split-Pot Frequency To {tie}%.',
      'Pocket Sevens Flops A Set Or Better {f.sevenFlop}% Of The Time And Then Holds {f.afterSet|1}% Equity Against Eights.',
    ],
    strategicTakeaways: [
      'In Short-Stack 15BB To 20BB Tournament Push/Fold Spots, 88 Enjoys An Enormous {eqA|0}/{eqB|0} Edge Against Smaller Jamming Pairs Like 77 And 66.',
      'In Deep Cash Games, Both 88 And 77 Rely On Set-Mining And Positional Check-Calls On Low-To-Medium Board Textures.',
      'Watch For Double-Paired Turn And River Runouts Higher Than Eight That Turn Both Hands Into Pure Kickerless Chop Catchers.',
    ],
    relatedSlugs: ['99-vs-88', '77-vs-66', '88-vs-aks', '77-vs-aks'],
    facts: {
      sevenFlop: { kind: 'freq', street: 'flop', event: { ranks: '7' } },
      afterSet: { kind: 'eqGiven', event: { ranks: '7' }, value: 'eqB' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of 88 Vs 77 Preflop?',
        answer:
          'Pocket Eights Wins {winA}% Of Runouts, Pocket Sevens Wins {winB}%, And {tie}% Tie, Giving 88 {eqA}% Total Equity Against {eqB}% For 77.',
      },
      {
        question: 'Why Do Lower Pocket Pairs Tie More Frequently Than High Pairs?',
        answer:
          'Lower Pairs Have More Higher Cards Above Them That Can Make Two Pair On The Board (Such As K-K-J-J-A), Counterfeiting Both Players Into A Split Pot.',
      },
      {
        question: 'Is 88 A Mandatory Call Against A 15BB Button Shove?',
        answer:
          'Yes In Almost All Chip-EV Tournament Spots, Because 88 Crushes Smaller Pairs Like 77 And Flips Ahead Of Almost Every Unpaired Hand.',
      },
    ],
  },
  {
    slug: '77-vs-66',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Underpair',
    handA: '77',
    handAName: 'Pocket Sevens',
    handACards: '7s,7h',
    handB: '66',
    handBName: 'Pocket Sixes',
    handBCards: '6d,6c',
    winA: 80.32,
    winB: 18.42,
    tie: 1.26,
    equityA: 80.95,
    equityB: 19.05,
    title: '77 Vs 66 Poker Odds And Equity',
    h1: '77 Vs 66 Poker Odds And Preflop Equity',
    description:
      'Exact 77 Vs 66 Preflop Odds: Pocket Sevens Leads Pocket Sixes {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Counterfeit Rates And Short-Stack Math.',
    flopHitNotes: [
      'Pocket Sevens Holds {eqA}% Preflop Equity Against Pocket Sixes Across Unblocked Suits, Winning {winA}% Outright.',
      'With Seven Higher Ranks (A Through 8) Able To Double-Pair Or Form High Straights On The Board, Split Pots Jump To {tie}%.',
      'Pocket Sevens Flops A Set Or Better {f.sevenFlop}% Of The Time And Pocket Sixes {f.sixFlop}%, Making Flopped Sets The Main Way 66 Turns The Tables.',
    ],
    strategicTakeaways: [
      'At 15BB Tournament Stacks, Calling A Late-Position Shove With 77 Generates Huge EV Whenever Villain Jams 66, 55, Or 44.',
      'At 100BB Cash Depth, Avoid Turning 77 Or 66 Into Hero Calls Against Heavy Turn And River Barrels On Multi-Overcard Boards.',
      'On 5-4-2 Or 5-3-2 Flops, Pocket Sevens Still Dominates Pocket Sixes While Both Hands Guard Against Straight Draws.',
    ],
    relatedSlugs: ['88-vs-77', '66-vs-55', '77-vs-aks', '66-vs-aks'],
    facts: {
      sevenFlop: { kind: 'freq', street: 'flop', event: { ranks: '7' } },
      sixFlop: { kind: 'freq', street: 'flop', event: { ranks: '6' } },
    },
    faqs: [
      {
        question: 'What Are The Preflop Odds Of 77 Vs 66?',
        answer:
          'Pocket Sevens Wins {winA}% Of Boards, Pocket Sixes Wins {winB}%, And {tie}% Split, Giving 77 {eqA}% Equity Against {eqB}% For 66.',
      },
      {
        question: 'Why Does 77 Vs 66 Split {tie}% Of The Time?',
        answer:
          'Any Board Containing Two Pairs Higher Than Seven (Such As Q-Q-9-9-A) Or A Broadway Straight Counterfeits Both 77 And 66 Into An Exact Chop.',
      },
      {
        question: 'How Often Does Pocket Sixes Beat Pocket Sevens?',
        answer:
          'Pocket Sixes Wins Outright {winB}% Of All-In Runouts, About Once In Every {inv(winB)} Showdowns.',
      },
    ],
  },
  {
    slug: '66-vs-55',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Underpair',
    handA: '66',
    handAName: 'Pocket Sixes',
    handACards: '6s,6h',
    handB: '55',
    handBName: 'Pocket Fives',
    handBCards: '5d,5c',
    winA: 79.73,
    winB: 18.39,
    tie: 1.88,
    equityA: 80.67,
    equityB: 19.33,
    title: '66 Vs 55 Poker Odds And Equity',
    h1: '66 Vs 55 Poker Odds And Preflop Equity',
    description:
      'Exact 66 Vs 55 Preflop Odds: Pocket Sixes Dominates Pocket Fives {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), Showing How Counterfeit Chops Climb.',
    flopHitNotes: [
      'Pocket Sixes Wins {winA}% Outright And Holds {eqA}% Total Equity Against Pocket Fives Across All {boards} Boards.',
      'Nearly {tie}% Of Runouts End In A Split Pot Because Eight Higher Ranks (7 Through A) Can Double-Pair Or Complete Higher Board Straights.',
      'Pocket Fives Can Complete Wheel Straights (A-2-3-4-5) That Pocket Sixes Cannot Use, Slightly Cushioning 55 Equity.',
    ],
    strategicTakeaways: [
      'Both 66 And 55 Are Profitable Set-Mining Calls At 100BB+ Depth In Multiway Cash Pots Where Implied Odds Are Deep.',
      'In Push/Fold Tournament Play Under 15BB, Small Pair Domination (66 Over 55) Provides Major ICM And Chip-EV Leverage.',
      'Avoid Calling Large 3-Bets Out Of Position With Small Pairs When Stack-To-Pot Ratios Shrink Below 10.',
    ],
    relatedSlugs: ['77-vs-66', '55-vs-44', '66-vs-aks', '55-vs-aks'],
    facts: {
      sixFlop: { kind: 'freq', street: 'flop', event: { ranks: '6' } },
    },
    faqs: [
      {
        question: 'What Are The Odds Of 66 Vs 55 Preflop?',
        answer:
          'Pocket Sixes Wins {winA}% Of Boards, Pocket Fives Wins {winB}%, And {tie}% End In A Split Pot, Giving 66 {eqA}% Equity Against {eqB}% For 55.',
      },
      {
        question: 'Why Is The Split-Pot Rate {tie}% In 66 Vs 55?',
        answer:
          'Eight Ranks Above Six Can Form Two Pair, Full Houses, Or High Straights On The Board, Counterfeiting Both Small Pocket Pairs Into A Chop.',
      },
      {
        question: 'Should I Set-Mine With 55 Facing A Large 3-Bet?',
        answer:
          'Only When Effective Stacks Are Deep Enough To Pay Off The {f.sixFlop}% Flop Set Frequency.',
      },
    ],
  },
  {
    slug: '55-vs-44',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Underpair',
    handA: '55',
    handAName: 'Pocket Fives',
    handACards: '5s,5h',
    handB: '44',
    handBName: 'Pocket Fours',
    handBCards: '4d,4c',
    winA: 79.44,
    winB: 17.88,
    tie: 2.68,
    equityA: 80.78,
    equityB: 19.22,
    title: '55 Vs 44 Poker Odds And Equity',
    h1: '55 Vs 44 Poker Odds And Preflop Equity',
    description:
      'Exact 55 Vs 44 Preflop Odds: Pocket Fives Leads Pocket Fours {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Wheel-Straight And Counterfeit Math.',
    flopHitNotes: [
      'Pocket Fives Blocks Every Wheel Straight (A-2-3-4-5) That Pocket Fours Wants To Make, Pushing 55 Outright Wins To {winA}%.',
      'Because Nine Higher Ranks (6 Through A) Can Double-Pair On The Board, The Counterfeit Chop Rate Jumps To {tie}%.',
      'Pocket Fours Wins Only {winB}% Outright, One Of The Lowest Outright Win Rates Among Small Adjacent Pairs.',
    ],
    strategicTakeaways: [
      'In 10BB To 15BB Tournament Blind Battles, Pocket Fives Dominates Pocket Fours {ratio(eqA,eqB)}-To-1 And Holds A Similar Edge Over Threes And Deuces.',
      'In Deep Cash Games, Both 55 And 44 Play Primarily As Set-Mines Or Low-Frequency Check-Raise Bluffs On Connected Low Flops.',
      'Always Re-Evaluate Small Pairs On Paired Turn Cards Because Any Board Pair Higher Than Five Threatens A Counterfeit.',
    ],
    relatedSlugs: ['66-vs-55', '55-vs-aks', '44-vs-ako', '33-vs-aks'],
    faqs: [
      {
        question: 'What Are The Exact Preflop Odds Of 55 Vs 44?',
        answer:
          'Pocket Fives Wins {winA}% Of Runouts, Pocket Fours Wins {winB}%, And {tie}% Split, Giving 55 {eqA}% Total Equity Against {eqB}% For 44.',
      },
      {
        question: 'Why Does 55 Vs 44 Chop {tie}% Of The Time?',
        answer:
          'Nine Ranks Higher Than Five (6 Through A) Can Make Double-Paired Boards Or High Straights That Beat Both 55 And 44, Splitting The Pot.',
      },
      {
        question: 'Does Pocket Fives Block Pocket Fours Wheel Straight?',
        answer:
          'Yes. Holding Two Fives Cuts A-2-3-4-5 Wheel Combinations In Half And Ensures That Any Wheel Board Still Ties Or Favors Fives.',
      },
    ],
  },
  {
    slug: 'aa-vs-ajs',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Dominated Matchup',
    handA: 'AA',
    handAName: 'Pocket Aces',
    handACards: 'As,Ah',
    handB: 'AJs',
    handBName: 'Ace-Jack Suited',
    handBCards: 'Ad,Jd',
    winA: 86.45,
    winB: 12.32,
    tie: 1.23,
    equityA: 87.06,
    equityB: 12.94,
    title: 'AA Vs AJs Poker Odds And Equity',
    h1: 'AA Vs AJs Poker Odds And Preflop Equity',
    description:
      'Exact AA Vs AJs Preflop Odds: Pocket Aces Leads Ace-Jack Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Flush And Trap Strategy Notes.',
    flopHitNotes: [
      'With Unblocked Suits (As Ah Vs Ad Jd), Ace-Jack Suited Retains {eqB}% Equity Thanks To Live Flush Draws (A Four-Card Flush Draw On {f.flushDraw|1}% Of Flops) And Running Jacks.',
      'Even When AJs Flops Top Pair Of Jacks (Jc 7h 2s), Pocket Aces Still Holds {f.j72|1}% Equity.',
      'AJs Can Complete Standalone K-Q-T-9 And Q-T-9-8 Straights, Giving It Slightly More Equity Against AA Than AKs Or AQs.',
    ],
    strategicTakeaways: [
      'AJs Plays Best As A 3-Bet Call In Position At 100BB Rather Than A 4-Bet/5-Bet Stack-Off Into Tight Early-Position Ranges.',
      'Pocket Aces Should Mix Slow-Plays On Dry Ace-High Flops (A-7-2 Rainbow) Where AJs Is Drawing Virtually Dead.',
      'AJs Holds The Ace Of Its Own Suit, So Pocket Aces Can Never Match That Suit, And Every Suit Layout Gives AJs The Same {eqB}%.',
    ],
    relatedSlugs: ['aa-vs-aks', 'aa-vs-aqs', 'kk-vs-ajs', 'qq-vs-ajs'],
    facts: {
      flushDraw: { kind: 'freq', street: 'flop', event: { suitOf: 'B', min: 2, max: 2 } },
      j72: { kind: 'board', board: 'Jc,7h,2s', value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of AA Vs AJs Preflop?',
        answer:
          'Pocket Aces Wins {winA}% Of Runouts, Ace-Jack Suited Wins {winB}%, And {tie}% Tie, Giving AA {eqA}% Equity Against {eqB}% For AJs.',
      },
      {
        question: 'Why Does AJs Have Slightly Better Odds Against AA Than AKs?',
        answer:
          'AJs Can Complete Non-Ace Straights Like K-Q-T-9 And Q-T-9-8 That Never Help Pocket Aces, Pushing AJs To {eqB}% Versus {tools:aa-vs-aks.eqB}% For AKs.',
      },
      {
        question: 'How Should AJs Play Facing A Cold 4-Bet At 100BB?',
        answer:
          'Fold Out Of Position Or Call Selectively In Position Against Wide Late-Position 4-Bettors, Avoiding Big All-In Pots Dominated By AA And AK.',
      },
    ],
  },
  {
    slug: 'kk-vs-ajs',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Overcard',
    handA: 'KK',
    handAName: 'Pocket Kings',
    handACards: 'Ks,Kh',
    handB: 'AJs',
    handBName: 'Ace-Jack Suited',
    handBCards: 'Ad,Jd',
    winA: 67.33,
    winB: 32.29,
    tie: 0.38,
    equityA: 67.52,
    equityB: 32.48,
    title: 'KK Vs AJs Poker Odds And Equity',
    h1: 'KK Vs AJs Poker Odds And Preflop Equity',
    description:
      'Exact KK Vs AJs Preflop Odds: Pocket Kings Leads Ace-Jack Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Ace-Flop And 3-Bet Strategy.',
    flopHitNotes: [
      'AJs Carries Three Clean Ace Overcards Plus Full Live Flush Equity, Holding {eqB}% Against Unblocked Pocket Kings.',
      'An Ace Appears On {f.aceFlop}% Of Flops; When The Flop Brings No Ace And At Most One Diamond, Pocket Kings Holds {f.missEq|1}% Equity.',
      'On Jack-High Flops (J-7-3), Pocket Kings Dominates Top Pair AJs And Extracts Heavy Multi-Street Value.',
    ],
    strategicTakeaways: [
      'Pocket Kings Is A {ratio(eqA,eqB)}-To-1 Favorite Over AJs, Rewarding Aggressive Preflop 3-Bets And 4-Bets.',
      'AJs Performs Strongly As A Flat Call In Position Against Single Raises And Wide 3-Bets, Realizing Flush And Top-Pair Equity Cleanly.',
      'On Ace-High Flops In 3-Bet Pots, Pocket Kings Shifts Into Pot-Control Check-Calls Because AJs, AQs, And AK Populate Villain Ranges.',
    ],
    relatedSlugs: ['kk-vs-aks', 'kk-vs-aqs', 'aa-vs-ajs', 'qq-vs-ajs'],
    facts: {
      aceFlop: { kind: 'freq', street: 'flop', event: { ranks: 'A' } },
      missEq: { kind: 'eqGiven', event: { all: [{ ranks: 'A', max: 0 }, { suitOf: 'B', max: 1 }] }, value: 'eqA' },
      aceRiver: { kind: 'freq', street: 'river', event: { ranks: 'A' } },
    },
    faqs: [
      {
        question: 'What Are The Preflop Odds Of KK Vs AJs?',
        answer:
          'Pocket Kings Wins {winA}% Of Runouts, Ace-Jack Suited Wins {winB}%, And {tie}% Split, Yielding {eqA}% Equity For KK Against {eqB}% For AJs.',
      },
      {
        question: 'How Often Does An Ace Hit The Board Against Pocket Kings?',
        answer:
          'With Three Live Aces In The Deck, At Least One Ace Falls By The River {f.aceRiver|1}% Of The Time.',
      },
      {
        question: 'Should AJs 4-Bet Bluff Against Pocket Kings?',
        answer:
          'As A Low-Frequency 4-Bet Bluff Because The Ace Blocks AA And AK, AJs Must Fold To A 5-Bet Jam Rather Than Calling Off As A {ratio(eqA,eqB)}-To-1 Underdog.',
      },
    ],
  },
  {
    slug: 'qq-vs-ajs',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Overcard',
    handA: 'QQ',
    handAName: 'Pocket Queens',
    handACards: 'Qs,Qh',
    handB: 'AJs',
    handBName: 'Ace-Jack Suited',
    handBCards: 'Ad,Jd',
    winA: 67.57,
    winB: 32.05,
    tie: 0.37,
    equityA: 67.76,
    equityB: 32.24,
    title: 'QQ Vs AJs Poker Odds And Equity',
    h1: 'QQ Vs AJs Poker Odds And Preflop Equity',
    description:
      'Exact QQ Vs AJs Preflop Odds: Pocket Queens Leads Ace-Jack Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Overcard And 3-Bet Tips.',
    flopHitNotes: [
      'Because Pocket Queens Covers The Jack And Blocks AJs Broadway Straight Outs (K-Q-J-T), QQ Enjoys A Crisp {eqA}% To {eqB}% Edge.',
      'An Ace Appears On {f.aceFlop}% Of Flops, While A Jack-High Flop Leaves AJs Heavily Dominated By Queens.',
      'AJs Relies On Three Live Aces, Live Flush Draws, And Running Jacks To Overtake Pocket Queens.',
    ],
    strategicTakeaways: [
      'Pocket Queens Dominates AJs Nearly Identically To How KK Dominates AQs (~{eqA|1}% To {eqB|1}%), Making QQ A Prime Value 3-Bet.',
      'On Jack-High Dry Boards (J-6-2 Rainbow), Pocket Queens Should Bet Confidently Across Streets Because AJs Top Pair Pays Off.',
      'In 25BB MTT Spots, AJs Still Shoves Profitably Over Wide Late-Position Opens Even When Occasionally Crashing Into QQ.',
    ],
    relatedSlugs: ['qq-vs-aqs', 'kk-vs-ajs', 'jj-vs-ajs', 'aa-vs-ajs'],
    facts: {
      aceFlop: { kind: 'freq', street: 'flop', event: { ranks: 'A' } },
      dBlock: { kind: 'cards', a: 'Qd,Qh', b: 'Ad,Jd', value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of QQ Vs AJs Preflop?',
        answer:
          'Pocket Queens Wins {winA}% Of Boards, Ace-Jack Suited Wins {winB}%, And {tie}% Split, Giving QQ {eqA}% Total Equity Against {eqB}% For AJs.',
      },
      {
        question: 'How Much Better Is QQ Against AJs Than Against AKs?',
        answer:
          'Pocket Queens Jumps {diff(eqA,tools:qq-vs-aks.eqA)} Percentage Points From {tools:qq-vs-aks.eqA}% Against AKs Up To {eqA}% Against AJs Because AJs Has Only One Overcard.',
      },
      {
        question: 'What Happens If AJs Shares A Suit With Pocket Queens?',
        answer:
          'When One Queen Is Of AJs Suit (Qd Qh Against Ad Jd), Pocket Queens Equity Moves From {eqA}% To {f.dBlock}%.',
      },
    ],
  },
  {
    slug: 'jj-vs-ajs',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Dominated Matchup',
    handA: 'JJ',
    handAName: 'Pocket Jacks',
    handACards: 'Js,Jh',
    handB: 'AJs',
    handBName: 'Ace-Jack Suited',
    handBCards: 'Ad,Jd',
    winA: 64.66,
    winB: 33.68,
    tie: 1.66,
    equityA: 65.49,
    equityB: 34.51,
    title: 'JJ Vs AJs Poker Odds And Equity',
    h1: 'JJ Vs AJs Poker Odds And Preflop Equity',
    description:
      'Exact JJ Vs AJs Preflop Odds: Pocket Jacks Leads Ace-Jack Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Shared-Jack Domination Notes.',
    flopHitNotes: [
      'Because Pocket Jacks Shares A Jack With AJs, Only One Jack Remains In The Deck, Removing Almost All Of AJs Two-Pair And Trips Outs.',
      'Despite That Domination, AJs Still Holds Three Live Aces Plus Full Live Flush Potential For {eqB}% Total Equity.',
      'Shared Jack Boards And Four-Card Straights Lift The Chop Rate To {tie}%.',
    ],
    strategicTakeaways: [
      'Pocket Jacks Is A {ratio(eqA,eqB)}-To-1 Favorite Over AJs, Showing Why Getting JJ In Against Aggressive Late-Position Ranges Prints Money.',
      'On Jack-High Flops, Pocket Jacks Locks Down Top Set While AJs Only Has Top Pair Top Kicker, Creating Massive Cooler Value.',
      'AJs Plays Cleanly As A Flat Call In Position Against 3-Bets Rather Than Jamming Into Dominated Pairs Like JJ+.',
    ],
    relatedSlugs: ['jj-vs-aqs', 'qq-vs-ajs', 'tt-vs-ajs', 'kk-vs-aks'],
    faqs: [
      {
        question: 'What Are The Preflop Odds Of JJ Vs AJs?',
        answer:
          'Pocket Jacks Wins {winA}% Of Runouts, Ace-Jack Suited Wins {winB}%, And {tie}% Split, Giving JJ {eqA}% Equity Against {eqB}% For AJs.',
      },
      {
        question: 'Why Does JJ Vs AJs Have A {tie}% Tie Rate?',
        answer:
          'When The Final Jack Hits Alongside A Higher Pair Or Straight Board, Both Hands Frequently Share Identical Trips Or Straight Combinations.',
      },
      {
        question: 'Is JJ Vs AJs Comparable To KK Vs AKs?',
        answer:
          'Yes. Both Are Shared-Rank Pair-Versus-Suited-Ace Clashes Where The Pair Holds Almost Exactly {eqA|1}% Equity Against {eqB|1}%.',
      },
    ],
  },
  {
    slug: 'tt-vs-ajs',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Classic Coinflip',
    handA: 'TT',
    handAName: 'Pocket Tens',
    handACards: '10s,10h',
    handB: 'AJs',
    handBName: 'Ace-Jack Suited',
    handBCards: 'Ad,Jd',
    winA: 53.89,
    winB: 45.76,
    tie: 0.36,
    equityA: 54.06,
    equityB: 45.94,
    title: 'TT Vs AJs Poker Odds And Equity',
    h1: 'TT Vs AJs Poker Odds And Preflop Equity',
    description:
      'Exact TT Vs AJs Preflop Odds: Pocket Tens Leads Ace-Jack Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie) In A Classic Tournament Coinflip.',
    flopHitNotes: [
      'AJs Holds Six Clean Overcard Outs (Three Aces And Three Jacks) Plus Live Flush Draws, Reaching {eqB}% Equity Against Unblocked Tens.',
      'An Ace Or Jack Appears On {f.ajFlop|1}% Of Flops; Across Flops With Neither And At Most One Diamond, Pocket Tens Holds {f.missEq|1}% Equity.',
      'Pocket Tens Blocks Two Tens Crucial To AJs Broadway Straight (A-K-Q-J-T), Keeping TT At {eqA}%.',
    ],
    strategicTakeaways: [
      'TT Vs AJs Mirrors TT Vs AKs Almost To The Decimal ({eqA}% Vs {eqB}%), Making Dead Money And ICM Crucial In Tournament All-Ins.',
      'In 20BB To 30BB MTT Battles, Both Hands Frequently Stack Off Preflop From Late Position And The Blinds.',
      'At 100BB Cash Depth, Calling In Position With Either Hand Realizes Equity Smoothly Without Bloating High-Variance Coinflips.',
    ],
    relatedSlugs: ['tt-vs-aks', 'tt-vs-ajo', 'jj-vs-ajs', '99-vs-aqo'],
    facts: {
      ajFlop: { kind: 'freq', street: 'flop', event: { ranks: 'AJ' } },
      missEq: { kind: 'eqGiven', event: { all: [{ ranks: 'AJ', max: 0 }, { suitOf: 'B', max: 1 }] }, value: 'eqA' },
    },
    faqs: [
      {
        question: 'Who Is Favored In TT Vs AJs Preflop?',
        answer:
          'Pocket Tens Is A {eqA}% Favorite ({winA}% Win, {tie}% Tie) Against {eqB}% Total Equity ({winB}% Win) For Ace-Jack Suited.',
      },
      {
        question: 'How Much Equity Does Being Suited Add For AJ Against TT?',
        answer:
          'Being Suited Adds {diff(eqB,tools:tt-vs-ajo.eqB)} Points Of Equity For Ace-Jack Against Pocket Tens, Lifting It From {tools:tt-vs-ajo.eqB}% (AJo) Up To {eqB}% (AJs).',
      },
      {
        question: 'How Often Does AJs Pair An Ace Or Jack On The Flop?',
        answer:
          'With Six Clean Overcards Live In The Deck, AJs Pairs An Ace Or Jack On {f.ajFlop|1}% Of All Flops.',
      },
    ],
  },
  {
    slug: '99-vs-aqo',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Classic Coinflip',
    handA: '99',
    handAName: 'Pocket Nines',
    handACards: '9s,9h',
    handB: 'AQo',
    handBName: 'Ace-Queen Offsuit',
    handBCards: 'Ad,Qc',
    winA: 55.64,
    winB: 44.05,
    tie: 0.3,
    equityA: 55.8,
    equityB: 44.2,
    title: '99 Vs AQo Poker Odds And Equity',
    h1: '99 Vs AQo Poker Odds And Preflop Equity',
    description:
      'Exact 99 Vs AQo Preflop Odds: Pocket Nines Leads Ace-Queen Offsuit {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Tournament Race Strategy.',
    flopHitNotes: [
      'Without Suited Flush Potential, Ace-Queen Offsuit Trails Pocket Nines {eqA}% To {eqB}% Across All {boards} Runouts.',
      'An Ace Or Queen Hits The Flop {f.aqFlop|1}% Of The Time; When Both Overcards Miss, Pocket Nines Holds {f.missEq|1}% Equity.',
      'Pocket Nines Does Not Block AQo Broadway Straight Outs, Giving AQo {diff(eqB,tools:tt-vs-aqo.eqB)} Points More Equity Than Against TT ({tools:tt-vs-aqo.eqB}%).',
    ],
    strategicTakeaways: [
      'In 20BB To 35BB Tournament Spots, Pocket Nines Is A Profitable Preflop Race Against Ranges Weighted Heavily Toward AQo And KQo.',
      'On Low-To-Medium Boards (8-6-2 Or 7-4-2), Pocket Nines Should Bet For Protection To Deny AQo Free Turn And River Overcards.',
      'AQo Still Prints EV As A 3-Bet Or Shove At Short Stacks Thanks To Fold Equity Plus {eqB|1}% Equity When Called By Medium Pairs.',
    ],
    relatedSlugs: ['99-vs-ako', '99-vs-aks', 'jj-vs-aqo', 'tt-vs-ajs'],
    facts: {
      aqFlop: { kind: 'freq', street: 'flop', event: { ranks: 'AQ' } },
      missEq: { kind: 'eqGiven', event: { ranks: 'AQ', max: 0 }, value: 'eqA' },
      aqRiver: { kind: 'freq', street: 'river', event: { ranks: 'AQ' } },
    },
    faqs: [
      {
        question: 'What Are The Odds Of 99 Vs AQo Preflop?',
        answer:
          'Pocket Nines Wins {winA}% Of Runouts, Ace-Queen Offsuit Wins {winB}%, And {tie}% Split, Yielding {eqA}% Equity For 99 Against {eqB}% For AQo.',
      },
      {
        question: 'Is 99 Vs AQo A True Coinflip?',
        answer:
          'Pocket Nines Holds A {diff(eqA,eqB)} Point Equity Edge ({eqA}% Vs {eqB}%), Making It More Favorable For The Pair Than Races Against Suited Broadways.',
      },
      {
        question: 'How Often Does AQo Hit An Ace Or Queen By The River?',
        answer:
          'With Six Clean Overcards Live, AQo Pairs At Least One Ace Or Queen By The River {f.aqRiver|1}% Of The Time, Though 99 Sometimes Makes A Set Or Straight.',
      },
    ],
  },
  {
    slug: '88-vs-aks',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Classic Coinflip',
    handA: '88',
    handAName: 'Pocket Eights',
    handACards: '8s,8h',
    handB: 'AKs',
    handBName: 'Ace-King Suited',
    handBCards: 'Ad,Kd',
    winA: 52.11,
    winB: 47.54,
    tie: 0.35,
    equityA: 52.29,
    equityB: 47.71,
    title: '88 Vs AKs Poker Odds And Equity',
    h1: '88 Vs AKs Poker Odds And Preflop Equity',
    description:
      'Exact 88 Vs AKs Preflop Odds: Pocket Eights Edges Ace-King Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie) In A True {eqA|0}/{eqB|0} Poker Coinflip.',
    flopHitNotes: [
      'Because Pocket Eights Does Not Block AKs Broadway Straight (A-K-Q-J-T), AKs Gains {diff(eqB,tools:tt-vs-aks.eqB)} Points More Equity Than Against TT ({tools:tt-vs-aks.eqB}%), Reaching {eqB}%.',
      'AKs Pairs An Ace Or King Or Flops Two Or More Of Its Suit On {f.akOrDraw|1}% Of Flops, Putting Immediate Pressure On Pocket Eights Postflop.',
      'When AKs Misses The Flop Completely, Pocket Eights Still Has To Dodge Six Overcards And Backdoor Draws.',
    ],
    strategicTakeaways: [
      'At {eqA}% Vs {eqB}%, 88 Vs AKs Is A True Coinflip Where Dead Money From Blinds, Antes, And Open-Raises Decides Profitability.',
      'In Deep Cash Games, Pocket Eights Prefers Controlling Pots In Position Rather Than Stacking Off For 100BB Against 4-Bets.',
      'When One Of The Eights Is Of AKs Suit (8d 8h Against Ad Kd), Pocket Eights Equity Moves From {eqA}% To {f.dBlock}%.',
    ],
    relatedSlugs: ['88-vs-ako', '99-vs-aks', '77-vs-aks', 'tt-vs-aks'],
    facts: {
      akOrDraw: { kind: 'freq', street: 'flop', event: { any: [{ ranks: 'AK' }, { suitOf: 'B', min: 2 }] } },
      dBlock: { kind: 'cards', a: '8d,8h', b: 'Ad,Kd', value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Exact Preflop Odds Of 88 Vs AKs?',
        answer:
          'With Unblocked Suits (8s 8h Vs Ad Kd), Pocket Eights Wins {winA}% Of Runouts, Ace-King Suited Wins {winB}%, And {tie}% Tie, Giving 88 {eqA}% Equity Against {eqB}%.',
      },
      {
        question: 'Why Does AKs Perform Better Against 88 Than Against QQ?',
        answer:
          'Pocket Queens Blocks AKs Broadway Straight Outs (A-K-Q-J-T), Whereas Pocket Eights Leaves Every Broadway Straight Card Live For AKs.',
      },
      {
        question: 'Should 88 Call A 20BB Shove From AKs?',
        answer:
          'In Chip-EV Spots With Blinds And Antes In The Pot, 88 Easily Beats The Required Pot Odds With {eqA}% Equity Against AKs.',
      },
    ],
  },
  {
    slug: '77-vs-aks',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Classic Coinflip',
    handA: '77',
    handAName: 'Pocket Sevens',
    handACards: '7s,7h',
    handB: 'AKs',
    handBName: 'Ace-King Suited',
    handBCards: 'Ad,Kd',
    winA: 51.95,
    winB: 47.71,
    tie: 0.34,
    equityA: 52.12,
    equityB: 47.88,
    title: '77 Vs AKs Poker Odds And Equity',
    h1: '77 Vs AKs Poker Odds And Preflop Equity',
    description:
      'Exact 77 Vs AKs Preflop Odds: Pocket Sevens Edges Ace-King Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Coinflip And ICM Guidance.',
    flopHitNotes: [
      'Pocket Sevens Holds A Razor-Thin {eqA}% To {eqB}% Edge Over Unblocked Ace-King Suited Across All {boards} Runouts.',
      'AKs Retains Full Broadway Straight Outs Plus Flush Draws And Six Live Overcards, Nearly Equalizing The Preflop Race.',
      'Double-Paired Boards Higher Than Seven Occasionally Counterfeit Pocket Sevens, Helping AKs Keep Its Equity At {eqB}%.',
    ],
    strategicTakeaways: [
      'At Short Tournament Stacks (15BB To 25BB), Getting 77 All-In Preflop Realizes Its Full {eqA}% Equity Cleanly Instead Of Folding On Overcard Flops.',
      'Near Tournament Bubbles Under High ICM Pressure, Calling Off A Full Stack In A {eqA|0}/{eqB|0} Flip With 77 Often Loses Tournament Dollar EV.',
      'At 100BB Cash Games, Flat-Call Raises With 77 In Position To Set-Mine And Avoid Bloating Coinflips Out Of Position.',
    ],
    relatedSlugs: ['88-vs-aks', '66-vs-aks', '77-vs-ajs', '77-vs-66'],
    facts: {
      dBlock: { kind: 'cards', a: '7d,7h', b: 'Ad,Kd', value: 'eqA' },
    },
    faqs: [
      {
        question: 'Who Is Favored In 77 Vs AKs Preflop?',
        answer:
          'Pocket Sevens Is A Slight {eqA}% Favorite ({winA}% Win, {tie}% Tie) Against {eqB}% Equity ({winB}% Win) For Ace-King Suited.',
      },
      {
        question: 'How Does 77 Vs AKs Compare To 88 Vs AKs?',
        answer:
          'They Are Almost Identical ({eqA}% For 77 Versus {tools:88-vs-aks.eqA}% For 88), With Pocket Sevens Losing Just {diff(tools:88-vs-aks.eqA,eqA)} Points Due To Slightly More Double-Paired Board Counterfeits.',
      },
      {
        question: 'Does Suit Blocking Change 77 Vs AKs?',
        answer:
          'Yes. If One Of The Sevens Matches AKs Flush Suit (7d 7h Against Ad Kd), Pocket Sevens Moves From {eqA}% To {f.dBlock}% Equity.',
      },
    ],
  },
  {
    slug: '66-vs-aks',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Classic Coinflip',
    handA: '66',
    handAName: 'Pocket Sixes',
    handACards: '6s,6h',
    handB: 'AKs',
    handBName: 'Ace-King Suited',
    handBCards: 'Ad,Kd',
    winA: 51.93,
    winB: 47.7,
    tie: 0.37,
    equityA: 52.11,
    equityB: 47.89,
    title: '66 Vs AKs Poker Odds And Equity',
    h1: '66 Vs AKs Poker Odds And Preflop Equity',
    description:
      'Exact 66 Vs AKs Preflop Odds: Pocket Sixes Edges Ace-King Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie) Across All {boards} Five-Card Runouts.',
    flopHitNotes: [
      'Pocket Sixes Holds {eqA}% Total Equity Against Unblocked Ace-King Suited, Matching Pocket Sevens To The Hundredth Of A Percent.',
      'Sixes Does Not Interfere With AKs Broadway Straight Or Wheel Potential, While Board Double-Pairs Above Six Occasionally Counterfeit 66.',
      'Pocket Sixes Flops A Set Or Better On {f.sixFlop}% Of Flops And Then Holds {f.afterSet|1}% Equity Against AKs.',
    ],
    strategicTakeaways: [
      'At 15BB To 20BB Tournament Stacks, Pocket Sixes Is A Standard Open-Jam Or Call Against Loose Late-Position Ranges.',
      'At 100BB Cash Games, Pocket Sixes Plays Primarily As A Deep-Stacked Set Mine Rather Than Stacking Off In A Marginal Coinflip.',
      'When AKs Misses The Flop On A Low Connected Texture (8-5-4), Pocket Sixes Should Bet For Protection To Deny Six Clean Overcard Outs.',
    ],
    relatedSlugs: ['66-vs-ako', '77-vs-aks', '55-vs-aks', '66-vs-55'],
    facts: {
      sixFlop: { kind: 'freq', street: 'flop', event: { ranks: '6' } },
      afterSet: { kind: 'eqGiven', event: { ranks: '6' }, value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Exact Preflop Odds Of 66 Vs AKs?',
        answer:
          'Pocket Sixes Wins {winA}% Of Boards, Ace-King Suited Wins {winB}%, And {tie}% Tie, Producing A {eqA}% To {eqB}% Equity Split.',
      },
      {
        question: 'How Much Better Is 66 Against AKo Than Against AKs?',
        answer:
          'Being Offsuit Costs Ace-King {diff(tools:66-vs-ako.eqA,eqA)} Points Of Equity, Raising Pocket Sixes From {eqA}% Against AKs To {tools:66-vs-ako.eqA}% Against AKo.',
      },
      {
        question: 'Why Do 77 And 66 Have Virtually Identical Equity Against AKs?',
        answer:
          'Neither Pair Blocks AKs Broadway Or Wheel Straight Outs, And Their Set Plus Counterfeit Tradeoffs Balance Out At {eqA}% Equity.',
      },
    ],
  },
  {
    slug: '55-vs-aks',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Classic Coinflip',
    handA: '55',
    handAName: 'Pocket Fives',
    handACards: '5s,5h',
    handB: 'AKs',
    handBName: 'Ace-King Suited',
    handBCards: 'Ad,Kd',
    winA: 51.56,
    winB: 48,
    tie: 0.43,
    equityA: 51.78,
    equityB: 48.22,
    title: '55 Vs AKs Poker Odds And Equity',
    h1: '55 Vs AKs Poker Odds And Preflop Equity',
    description:
      'Exact 55 Vs AKs Preflop Odds: Pocket Fives Holds A Narrow {eqA}% To {eqB}% Edge Over Ace-King Suited ({winA}% Win, {tie}% Tie) In A True Coinflip.',
    flopHitNotes: [
      'Pocket Fives Blocks AKs Wheel Straight (A-2-3-4-5) While Facing Counterfeit Risk From Nine Higher Board Ranks (6 Through A).',
      'Even With Six Live Overcards And A Live Flush Suit, AKs Still Slightly Trails Pocket Fives At {eqB}% Against {eqA}%.',
      'Across Flops With No Ace Or King, Pocket Fives Holds {f.missEq|1}% Equity.',
    ],
    strategicTakeaways: [
      '55 Vs AKs Sits Almost Dead Even At {eqA|1}% Vs {eqB|1}%, Making Fold Equity And Dead Money The Deciding Factors Preflop.',
      'In Multi-Table Tournaments Under 15BB, 55 Shoves Profitably Over Blinds And Antes Because Folding Out Overcards Captures Huge Dead Equity.',
      'In Deep Cash Games, Set-Mining With 55 In Position Outperforms High-Variance Preflop Races.',
    ],
    relatedSlugs: ['66-vs-aks', '44-vs-ako', '33-vs-aks', '55-vs-44'],
    facts: {
      missEq: { kind: 'eqGiven', event: { ranks: 'AK', max: 0 }, value: 'eqA' },
    },
    faqs: [
      {
        question: 'Who Wins More Often In 55 Vs AKs?',
        answer:
          'Pocket Fives Wins {winA}% Of Runouts, Ace-King Suited Wins {winB}%, And {tie}% Tie, Giving 55 A Narrow {eqA}% To {eqB}% Lead.',
      },
      {
        question: 'Why Does 55 Have Slightly Less Equity Against AKs Than 66 Does?',
        answer:
          'One Additional Higher Rank (Sixes) Can Pair On The Board Alongside Another Higher Pair To Counterfeit Pocket Fives, Leaving 55 At {eqA}% Against {tools:66-vs-aks.eqA}% For 66.',
      },
      {
        question: 'Can AKs Ever Be Favored Over A Small Pocket Pair?',
        answer:
          'Yes. When Suits Do Not Overlap, Ace-King Suited Actually Edges Ahead Of Pocket Deuces ({tools:22-vs-aks.eqB}% Vs {tools:22-vs-aks.eqA}%) Due To Board Counterfeits.',
      },
    ],
  },
  {
    slug: '44-vs-ako',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Classic Coinflip',
    handA: '44',
    handAName: 'Pocket Fours',
    handACards: '4s,4h',
    handB: 'AKo',
    handBName: 'Ace-King Offsuit',
    handBCards: 'Ad,Kc',
    winA: 54.21,
    winB: 45.35,
    tie: 0.44,
    equityA: 54.43,
    equityB: 45.57,
    title: '44 Vs AKo Poker Odds And Equity',
    h1: '44 Vs AKo Poker Odds And Preflop Equity',
    description:
      'Exact 44 Vs AKo Preflop Odds: Pocket Fours Leads Ace-King Offsuit {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Counterfeit And MTT Race Math.',
    flopHitNotes: [
      'Without Flush Outs, Ace-King Offsuit Trails Even Pocket Fours By {diff(eqA,eqB)} Percentage Points ({eqB}% Vs {eqA}%).',
      'Ten Higher Ranks (5 Through A) Can Double-Pair On The Board To Counterfeit Pocket Fours Into Playing AKo Ace Kicker.',
      'An Ace Or King Falls On {f.akFlop|1}% Of Flops, Leaving Pocket Fours Mostly Drawing To Two Clean Four Outs ({f.afterAK|1}% Equity On Those Flops).',
    ],
    strategicTakeaways: [
      'Even A Tiny Pair Like 44 Holds {eqA}% Equity Over AKo All-In Preflop, Explaining Why Short-Stack Shoves With Small Pairs Perform So Well.',
      'Postflop At 100BB Depth, Pocket Fours Realizes Much Less Than Its {eqA}% Raw Equity Out Of Position Because Almost Every Flop Brings Multiple Overcards.',
      'AKo Benefits Massively From Seeing All Five Cards Or Taking Pots Down Preflop With 3-Bet And 4-Bet Fold Equity.',
    ],
    relatedSlugs: ['ako-vs-22', '55-vs-aks', '33-vs-aks', '66-vs-ako'],
    facts: {
      akFlop: { kind: 'freq', street: 'flop', event: { ranks: 'AK' } },
      afterAK: { kind: 'eqGiven', event: { ranks: 'AK' }, value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of 44 Vs AKo Preflop?',
        answer:
          'Pocket Fours Wins {winA}% Of Boards, Ace-King Offsuit Wins {winB}%, And {tie}% Split, Giving 44 {eqA}% Equity Against {eqB}% For AKo.',
      },
      {
        question: 'How Can AKo Win Without Hitting An Ace Or King?',
        answer:
          'Whenever Two Higher Ranks Pair On The Board (Like 9-9-7-7-3), Pocket Fours Is Counterfeited And AKo Wins With Ace-High Kicker.',
      },
      {
        question: 'Should Pocket Fours Call A 12BB Tournament Shove?',
        answer:
          'In Chip-EV Spots Facing Wide Button Or Small Blind Shoves, 44 Frequently Calls Profitably Because It Leads All Unpaired Overcards Like AKo.',
      },
    ],
  },
  {
    slug: '33-vs-aks',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Classic Coinflip',
    handA: '33',
    handAName: 'Pocket Threes',
    handACards: '3s,3h',
    handB: 'AKs',
    handBName: 'Ace-King Suited',
    handBCards: 'Ad,Kd',
    winA: 50.33,
    winB: 49.12,
    tie: 0.55,
    equityA: 50.61,
    equityB: 49.39,
    title: '33 Vs AKs Poker Odds And Equity',
    h1: '33 Vs AKs Poker Odds And Preflop Equity',
    description:
      'Exact 33 Vs AKs Preflop Odds: Pocket Threes Barely Edges Ace-King Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie) In Poker Closest Preflop Flip.',
    flopHitNotes: [
      'Pocket Threes Holds Just A {diff(eqA,eqB)} Point Margin Against Unblocked Ace-King Suited ({eqA}% Vs {eqB}%).',
      'Eleven Higher Ranks (4 Through A) Can Double-Pair On The Board To Counterfeit Pocket Threes And Hand The Pot To AKs Ace Kicker.',
      'Pocket Threes Must Dodge Six Overcards, Flush Draws, Broadway Straights, And Double-Paired Boards Across All Five Community Cards.',
    ],
    strategicTakeaways: [
      '33 Vs AKs Is A Razor-Thin {eqA|1}/{eqB|1} Coinflip Where Having Even Small Ante Or Blind Dead Money Justifies Getting Chips In Short-Stacked.',
      'Near Final Table Pay Jumps, Folding 33 To A Shove Preserves Critical ICM Value Because A {eqA}% Flip Loses Tournament Dollars.',
      'When One Three Shares AKs Flush Suit (3d 3h Against Ad Kd), Pocket Threes Moves From {eqA}% To {f.dBlock}% Equity.',
    ],
    relatedSlugs: ['22-vs-aks', '44-vs-ako', '55-vs-aks', 'ako-vs-22'],
    facts: {
      dBlock: { kind: 'cards', a: '3d,3h', b: 'Ad,Kd', value: 'eqA' },
      vsAko: { kind: 'cards', a: '3s,3h', b: 'Ad,Kc', value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Exact Preflop Odds Of 33 Vs AKs?',
        answer:
          'With Unblocked Suits (3s 3h Vs Ad Kd), Pocket Threes Wins {winA}% Of Runouts, Ace-King Suited Wins {winB}%, And {tie}% Split, Yielding {eqA}% Vs {eqB}%.',
      },
      {
        question: 'Why Is 33 Barely Ahead Of AKs?',
        answer:
          'Eleven Higher Ranks Can Double-Pair On The Board To Counterfeit Pocket Threes, Combining With AKs Flush And Overcard Outs To Pull AKs To {eqB}%.',
      },
      {
        question: 'Is 33 Still Ahead Of AKo?',
        answer:
          'Yes. Against Offsuit Ace-King, Pocket Threes Retains A Comfortable Edge At {f.vsAko}% (Ad Kc) Because AKo Loses Suited Flush Potential.',
      },
    ],
  },
  {
    slug: '22-vs-aks',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Classic Coinflip',
    handA: '22',
    handAName: 'Pocket Deuces',
    handACards: '2s,2h',
    handB: 'AKs',
    handBName: 'Ace-King Suited',
    handBCards: 'Ad,Kd',
    winA: 49.6,
    winB: 49.77,
    tie: 0.63,
    equityA: 49.92,
    equityB: 50.08,
    title: '22 Vs AKs Poker Odds And Equity',
    h1: '22 Vs AKs Poker Odds And Preflop Equity',
    description:
      'Exact 22 Vs AKs Preflop Odds: Unblocked Ace-King Suited Edges Pocket Deuces {eqB}% To {eqA}% ({winB}% Vs {winA}% Win), One Of Poker Famous Math Quirks.',
    flopHitNotes: [
      'When Suits Do Not Overlap (2s 2h Vs Ad Kd), Unpaired Ace-King Suited Actually Pulls Ahead Of Pocket Deuces At {eqB}% Versus {eqA}%.',
      'Every Single Double-Paired Board Higher Than Two (Twelve Ranks, 3 Through A) Counterfeits Pocket Deuces Into Losing To AKs Ace Kicker.',
      'If Either Deuce Shares AKs Suit (2d 2h Against Ad Kd), Pocket Deuces Moves To {f.dBlock}% Equity.',
    ],
    strategicTakeaways: [
      '22 Vs AKs Disproves The Common Myth That Every Pocket Pair Leads Every Unpaired Hand: Unblocked AKs Is Mathematically Favored Over Deuces.',
      'In Deep Cash Games, Pocket Deuces Plays Strictly As A Set-Mine Because It Suffers Extreme Reverse Implied Odds And Counterfeit Vulnerability.',
      'At 10BB Tournament Stacks, Pocket Deuces Remains A Standard Open-Jam Because Fold Equity Over Unpaired Hands Drives Positive EV.',
    ],
    relatedSlugs: ['ako-vs-22', '33-vs-aks', '44-vs-ako', '55-vs-aks'],
    facts: {
      dBlock: { kind: 'cards', a: '2d,2h', b: 'Ad,Kd', value: 'eqA' },
    },
    faqs: [
      {
        question: 'Is AKs Really A Favorite Over Pocket Deuces Preflop?',
        answer:
          'Yes When Suits Do Not Overlap. Across All {boards} Runouts (2s 2h Vs Ad Kd), AKs Wins {winB}%, 22 Wins {winA}%, And {tie}% Tie, Giving AKs {eqB}% Equity.',
      },
      {
        question: 'Why Does AKs Beat 22 Slightly More Often Than 22 Beats AKs?',
        answer:
          'Twelve Higher Ranks (3 Through A) Can Double-Pair On The Board To Counterfeit Pocket Deuces, Letting Unpaired AKs Scoop With Ace-High Kicker.',
      },
      {
        question: 'What Happens When Pocket Deuces Blocks AKs Suit?',
        answer:
          'When One Deuce Matches AKs Flush Suit, AKs Loses Flush Combinations And Drops To {rest(f.dBlock)}%, With Pocket Deuces At {f.dBlock}% (2d 2h Against Ad Kd).',
      },
    ],
  },
  {
    slug: 'aqs-vs-kqs',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Dominated Matchup',
    handA: 'AQs',
    handAName: 'Ace-Queen Suited',
    handACards: 'As,Qs',
    handB: 'KQs',
    handBName: 'King-Queen Suited',
    handBCards: 'Kh,Qh',
    winA: 70.85,
    winB: 28.01,
    tie: 1.14,
    equityA: 71.42,
    equityB: 28.58,
    title: 'AQs Vs KQs Poker Odds And Equity',
    h1: 'AQs Vs KQs Poker Odds And Preflop Equity',
    description:
      'Exact AQs Vs KQs Preflop Odds: Ace-Queen Suited Dominates King-Queen Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Queen-High Flop Strategy.',
    flopHitNotes: [
      'Because Both Hands Share A Queen, King-Queen Suited Has Only Three Clean King Outs Plus Flush And Straight Draws Against Ace-Queen Suited.',
      'On Queen-High Flops (Q-8-3), KQs Suffers Steep Reverse Implied Odds Paying Off AQs Top Pair Top Kicker Across Three Streets.',
      'When Both Hands Hold Different Suits, KQs Keeps Live Flush Equity To Reach {eqB}%; The Two Hands Can Never Share A Suit, Because Each Holds The Queen Of Its Own Suit.',
    ],
    strategicTakeaways: [
      'AQs Should Value 3-Bet Aggressively Against Cutoff And Button Opens Because Hands Like KQs, KQo, And QJs Call Dominated.',
      'KQs Is A Standard In-Position Call Against 3-Bets At 100BB, But Should Avoid 4-Bet Stacking Off Against Tight Ranges Packed With AQs And AK.',
      'On Queen-High Dry Boards In 3-Bet Pots, KQs Should Mix Check-Calls Rather Than Raising For Thin Value Into AQs.',
    ],
    relatedSlugs: ['aks-vs-kqs', 'aqs-vs-kjs', 'kqs-vs-qjs', 'aks-vs-aqs'],
    faqs: [
      {
        question: 'What Are The Odds Of AQs Vs KQs Preflop?',
        answer:
          'With Different Suits (As Qs Vs Kh Qh), Ace-Queen Suited Wins {winA}%, King-Queen Suited Wins {winB}%, And {tie}% Tie, Yielding {eqA}% Vs {eqB}% Equity.',
      },
      {
        question: 'How Does AQs Vs KQs Compare To AKs Vs KQs?',
        answer:
          'They Are Virtually Identical Dominated Suited-Broadway Spots: AQs Leads KQs {eqA}% To {eqB}%, While AKs Leads KQs {tools:aks-vs-kqs.eqA}% To {tools:aks-vs-kqs.eqB}%.',
      },
      {
        question: 'Should KQs Fold On A Queen-High Flop In A 3-Bet Pot?',
        answer:
          'Never Fold The Flop. KQs Continues As A Strong Bluff-Catcher Against C-Bets And Evaluates Turn And River Pressure Based On Sizing.',
      },
    ],
  },
  {
    slug: 'aqs-vs-kjs',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'High-Card Battle',
    handA: 'AQs',
    handAName: 'Ace-Queen Suited',
    handACards: 'As,Qs',
    handB: 'KJs',
    handBName: 'King-Jack Suited',
    handBCards: 'Kh,Jh',
    winA: 60.74,
    winB: 38.76,
    tie: 0.5,
    equityA: 60.99,
    equityB: 39.01,
    title: 'AQs Vs KJs Poker Odds And Equity',
    h1: 'AQs Vs KJs Poker Odds And Preflop Equity',
    description:
      'Exact AQs Vs KJs Preflop Odds: Ace-Queen Suited Leads King-Jack Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Undominated Broadway Notes.',
    flopHitNotes: [
      'Because KJs Shares Zero Ranks With AQs, King-Jack Suited Enjoys Six Clean Pair Outs Plus Full Flush And Straight Connectivity For {eqB}% Equity.',
      'AQs Holds Two Overcards Over The Jack And One Overcard Over The King, Securing A Clean {eqA|0}/{eqB|0} Preflop Edge.',
      'On Queen-Ten-Nine Or Ten-Nine-Eight Flops, Both Hands Pick Up Dramatic Broadway Straight Action.',
    ],
    strategicTakeaways: [
      'KJs Is One Of The Best In-Position Calls Against Late-Position 3-Bets Because It Stays Undominated Against AQs And Holds {eqB}% Raw Equity.',
      'AQs Should Bet Confidently On Ace-High And Queen-High Flops While Checking More Frequently On King-High And Jack-High Textures.',
      'If Both Hands Share The Same Suit, AQs Nut-Flush Domination Moves Its Equity From {eqA}% To {f.sameSuit}% (As Qs Against Ks Js).',
    ],
    relatedSlugs: ['aqs-vs-kqs', 'ajs-vs-kqo', 'ats-vs-kjs', 'kjs-vs-qts'],
    facts: {
      sameSuit: { kind: 'cards', a: 'As,Qs', b: 'Ks,Js', value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Exact Preflop Odds Of AQs Vs KJs?',
        answer:
          'With Different Suits (As Qs Vs Kh Jh), Ace-Queen Suited Wins {winA}%, King-Jack Suited Wins {winB}%, And {tie}% Tie, Producing A {eqA}% To {eqB}% Split.',
      },
      {
        question: 'Why Does KJs Perform Much Better Against AQs Than KQs Does?',
        answer:
          'KQs Is Dominated By AQs Shared Queen ({tools:aqs-vs-kqs.eqB}% Equity), Whereas KJs Has Two Live Undominated Cards And Jumps {diff(eqB,tools:aqs-vs-kqs.eqB)} Points To {eqB}%.',
      },
      {
        question: 'What Happens When AQs And KJs Are The Same Suit?',
        answer:
          'When Both Hands Share A Suit, AQs Holds The Nut Flush Blocker And Dominates Flush-Over-Flush Runouts, Boosting AQs Equity To {f.sameSuit}%.',
      },
    ],
  },
  {
    slug: 'ajs-vs-kqo',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'High-Card Battle',
    handA: 'AJs',
    handAName: 'Ace-Jack Suited',
    handACards: 'As,Js',
    handB: 'KQo',
    handBName: 'King-Queen Offsuit',
    handBCards: 'Kh,Qd',
    winA: 61.88,
    winB: 37.67,
    tie: 0.44,
    equityA: 62.1,
    equityB: 37.9,
    title: 'AJs Vs KQo Poker Odds And Equity',
    h1: 'AJs Vs KQo Poker Odds And Preflop Equity',
    description:
      'Exact AJs Vs KQo Preflop Odds: Ace-Jack Suited Leads King-Queen Offsuit {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Suited-Edge Broadway Math.',
    flopHitNotes: [
      'Although KQo Holds Two Middle Cards Between Ace And Jack, AJs Combines Ace-High Showdown Lead With Full Suited Flush Equity For {eqA}%.',
      'KQo Pairs A King Or Queen On {f.kqFlop|1}% Of Flops, Immediately Putting Unpaired AJs Under Pressure On High Boards.',
      'AJs Flops A Four-Card Flush Draw {f.flushDraw|1}% Of The Time And Maintains Strong Equity Even When KQo Pairs Top Pair.',
    ],
    strategicTakeaways: [
      'AJs Outperforms KQo Both In Raw Equity ({eqA}% Vs {eqB}%) And Postflop Playability Thanks To Nut Flush Draws.',
      'In Late-Position 25BB Tournament Battles, AJs Is A Much Stronger 3-Bet Jam Or Call Than Offsuit KQo.',
      'KQo Plays Well As A Single-Raise Open Or Selective 3-Bet Bluff Because King And Queen Block AA, KK, QQ, And AK.',
    ],
    relatedSlugs: ['aqs-vs-kjs', 'ats-vs-kjs', 'ako-vs-kqo', 'aa-vs-ajs'],
    facts: {
      kqFlop: { kind: 'freq', street: 'flop', event: { ranks: 'KQ' } },
      flushDraw: { kind: 'freq', street: 'flop', event: { suitOf: 'A', min: 2, max: 2 } },
      ajo: { kind: 'cards', a: 'As,Jc', b: 'Kh,Qd', value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of AJs Vs KQo Preflop?',
        answer:
          'Ace-Jack Suited Wins {winA}% Of Runouts, King-Queen Offsuit Wins {winB}%, And {tie}% Split, Giving AJs {eqA}% Equity Against {eqB}% For KQo.',
      },
      {
        question: 'How Much Does Being Suited Help AJ Against KQo?',
        answer:
          'Being Suited Adds {diff(eqA,f.ajo)} Points Of Equity For Ace-Jack, Pushing AJs To {eqA}% Compared To {f.ajo}% For Offsuit AJo (As Jc) Against KQo.',
      },
      {
        question: 'Is AJs Always Better Than KQo In Multi-Way Pots?',
        answer:
          'Yes. Ace-Jack Suited Makes Nut Flushes And Top Pair With High Kicker, Whereas Offsuit KQo Suffers Domination And Lower Multiway Equity Realization.',
      },
    ],
  },
  {
    slug: 'kqs-vs-qjs',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Dominated Matchup',
    handA: 'KQs',
    handAName: 'King-Queen Suited',
    handACards: 'Ks,Qs',
    handB: 'QJs',
    handBName: 'Queen-Jack Suited',
    handBCards: 'Qh,Jh',
    winA: 69.64,
    winB: 27.95,
    tie: 2.41,
    equityA: 70.84,
    equityB: 29.16,
    title: 'KQs Vs QJs Poker Odds And Equity',
    h1: 'KQs Vs QJs Poker Odds And Preflop Equity',
    description:
      'Exact KQs Vs QJs Preflop Odds: King-Queen Suited Dominates Queen-Jack Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Shared-Queen Strategy.',
    flopHitNotes: [
      'King-Queen Suited Dominates Queen-Jack Suited Through The Shared Queen, Restricting QJs To Three Live Jacks Plus Flush And Straight Draws.',
      'Shared Queen-High Runouts And Broadway Straights Produce A Notable {tie}% Split-Pot Frequency.',
      'On Queen-High Flops (Q-7-2), KQs Extracts Heavy Three-Street Value From Dominated QJs Top Pair.',
    ],
    strategicTakeaways: [
      'KQs Generates Huge Value 3-Betting Against Cutoff And Button Opens Because QJs, QTs, And KJs Call Dominated.',
      'QJs Still Defends Profitably In Position Against Standard 3-Bets Because Its Flush And Straight Playability Realizes Well Against Full Ranges.',
      'On Queen-High Flops In 3-Bet Pots, QJs Should Check-Call For Pot Control Rather Than Bloating Pots Against KQs And AQ.',
    ],
    relatedSlugs: ['aqs-vs-kqs', 'kjs-vs-qts', 'kqs-vs-jj', 'qjs-vs-tt'],
    faqs: [
      {
        question: 'What Are The Exact Preflop Odds Of KQs Vs QJs?',
        answer:
          'With Unblocked Suits (Ks Qs Vs Qh Jh), King-Queen Suited Wins {winA}%, Queen-Jack Suited Wins {winB}%, And {tie}% Tie, Giving KQs {eqA}% Against {eqB}%.',
      },
      {
        question: 'Why Is The Tie Rate {tie}% In KQs Vs QJs?',
        answer:
          'Because Both Hands Share A Queen And Overlap High Broadway Straights, Boards With An Ace Kicker Or Straight Frequently Split The Pot.',
      },
      {
        question: 'How Should QJs Play On A Queen-High Flop Facing A 3-Bet?',
        answer:
          'Call Flop And Control Pot Size Across Turn And River, Avoiding Thin Raises Where Worse Queens Fold And KQs Or AQ Continue.',
      },
    ],
  },
  {
    slug: 'kjs-vs-qts',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'High-Card Battle',
    handA: 'KJs',
    handAName: 'King-Jack Suited',
    handACards: 'Ks,Js',
    handB: 'QTs',
    handBName: 'Queen-Ten Suited',
    handBCards: 'Qh,10h',
    winA: 60.47,
    winB: 38.84,
    tie: 0.69,
    equityA: 60.81,
    equityB: 39.19,
    title: 'KJs Vs QTs Poker Odds And Equity',
    h1: 'KJs Vs QTs Poker Odds And Preflop Equity',
    description:
      'Exact KJs Vs QTs Preflop Odds: King-Jack Suited Leads Queen-Ten Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie) In A Classic Late-Position Clash.',
    flopHitNotes: [
      'Both Hands Are Suited One-Gap Broadways With Interlocking Ranks (K-Q-J-T), Giving KJs A {eqA}% To {eqB}% Preflop Lead.',
      'QTs Holds Six Clean Live Pair Outs Plus Full Flush And Middle-Straight Connectivity, Keeping Its Equity At {eqB}%.',
      'On Jack-Nine-Eight Or King-Nine-Eight Textures, Both Hands Frequently Clash In Huge Straight And Flush Draw Pots.',
    ],
    strategicTakeaways: [
      'In Button Vs Big Blind And Cutoff Vs Button Battles, KJs Vs QTs Occurs Constantly In Single-Raised And 3-Bet Pots.',
      'QTs Plays Best In Position Where It Can Realize Straight, Flush, And Pair Equity Without Getting Isolated Out Of Position.',
      'If Both Hands Share The Same Suit, KJs King-High Flush Domination Moves Its Equity To {f.sameSuit}% (Ks Js Against Qs Ts).',
    ],
    relatedSlugs: ['aqs-vs-kjs', 'ats-vs-kjs', 'k9s-vs-qts', 'kqs-vs-qjs'],
    facts: {
      sameSuit: { kind: 'cards', a: 'Ks,Js', b: 'Qs,10s', value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of KJs Vs QTs Preflop?',
        answer:
          'With Different Suits (Ks Js Vs Qh 10h), King-Jack Suited Wins {winA}%, Queen-Ten Suited Wins {winB}%, And {tie}% Split, Giving KJs {eqA}% Vs {eqB}%.',
      },
      {
        question: 'How Much Equity Does QTs Have Against KJs?',
        answer:
          'Yes. Because QTs Is Completely Undominated By KJs, It Retains {eqB}% Equity Across Unblocked Suits.',
      },
      {
        question: 'How Does Same-Suit Overlap Affect KJs Vs QTs?',
        answer:
          'When Both Hands Share The Same Suit, KJs Dominates Flush-Over-Flush Scenarios And Moves From {eqA}% To {f.sameSuit}% Equity.',
      },
    ],
  },
  {
    slug: 'ats-vs-kjs',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'High-Card Battle',
    handA: 'ATs',
    handAName: 'Ace-Ten Suited',
    handACards: 'As,10s',
    handB: 'KJs',
    handBName: 'King-Jack Suited',
    handBCards: 'Kh,Jh',
    winA: 58.06,
    winB: 41.45,
    tie: 0.48,
    equityA: 58.3,
    equityB: 41.7,
    title: 'ATs Vs KJs Poker Odds And Equity',
    h1: 'ATs Vs KJs Poker Odds And Preflop Equity',
    description:
      'Exact ATs Vs KJs Preflop Odds: Ace-Ten Suited Leads King-Jack Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Late-Position 3-Bet Strategy.',
    flopHitNotes: [
      'Ace-Ten Suited Leads {eqA}% To {eqB}% Because It Starts Ahead With Ace-High While KJs Holds Two Live Middle Cards (King And Jack).',
      'KJs Pairs A King Or Jack On {f.kjFlop|1}% Of Flops, Giving It Slightly Better Odds Against ATs Than Against AQs ({eqB}% Vs {tools:aqs-vs-kjs.eqB}%).',
      'Both Hands Share Broadway Straight Overlap Around Queen-High Boards, Producing Dynamic Multi-Street Battles.',
    ],
    strategicTakeaways: [
      'Both ATs And KJs Are Core Late-Position Opens, 3-Bets, And Big Blind Defenses Across 6-Max Cash Games And MTTs.',
      'In 20BB Tournament Blind Battles, ATs Is A Comfortable Favorite Calling Or Jamming Against Wide Suited Broadways Like KJs.',
      'When Both Hands Share A Suit, ATs Nut-Flush Domination Moves Its Equity From {eqA}% To {f.sameSuit}% (As Ts Against Ks Js).',
    ],
    relatedSlugs: ['aqs-vs-kjs', 'kjs-vs-qts', 'a9s-vs-kqs', 'ajs-vs-kqo'],
    facts: {
      kjFlop: { kind: 'freq', street: 'flop', event: { ranks: 'KJ' } },
      sameSuit: { kind: 'cards', a: 'As,10s', b: 'Ks,Js', value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Preflop Odds Of ATs Vs KJs?',
        answer:
          'With Unblocked Suits (As 10s Vs Kh Jh), Ace-Ten Suited Wins {winA}%, King-Jack Suited Wins {winB}%, And {tie}% Split, Giving ATs {eqA}% Against {eqB}%.',
      },
      {
        question: 'Why Does KJs Have More Equity Against ATs Than Against AQs?',
        answer:
          'Because Both King And Jack Beat ATs Ten Kicker (Whereas Only A King Beats AQs Queen), KJs Gains {diff(eqB,tools:aqs-vs-kjs.eqB)} Points Of Equity, Up To {eqB}%.',
      },
      {
        question: 'Is ATs A Better 3-Bet Hand Than KJs?',
        answer:
          'Generally Yes Because Holding An Ace Blocks Pocket Aces And Ace-King While Keeping Nut Flush Draw Potential.',
      },
    ],
  },
  {
    slug: 'a9s-vs-kqs',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'High-Card Battle',
    handA: 'A9s',
    handAName: 'Ace-Nine Suited',
    handACards: 'As,9s',
    handB: 'KQs',
    handBName: 'King-Queen Suited',
    handBCards: 'Kh,Qh',
    winA: 56.56,
    winB: 42.96,
    tie: 0.48,
    equityA: 56.8,
    equityB: 43.2,
    title: 'A9s Vs KQs Poker Odds And Equity',
    h1: 'A9s Vs KQs Poker Odds And Preflop Equity',
    description:
      'Exact A9s Vs KQs Preflop Odds: Ace-Nine Suited Leads King-Queen Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie) In A Classic Blind-Vs-Button Spot.',
    flopHitNotes: [
      'Ace-Nine Suited Starts Ahead With Ace-High And Leads {eqA}% To {eqB}%, Even Though KQs Holds Two Higher Non-Ace Broadways.',
      'KQs Enjoys Superior Straight Connectivity (A-K-Q-J-T Through K-Q-J-T-9) And Pairs A King Or Queen On {f.kqFlop|1}% Of Flops.',
      'On Nine-High Flops (9-6-2), Ace-Nine Suited Holds Top Pair Top Kicker While KQs Retains Six Live Overcards And Backdoor Equity.',
    ],
    strategicTakeaways: [
      'Even Though A9s Leads KQs Heads-Up All-In ({eqA}% Vs {eqB}%), KQs Often Realizes Higher EV In Deep Multiway Pots Thanks To Broadway Straight Coverage.',
      'In Short-Stack 15BB Push/Fold Spots, A9s Is A Huge Favorite Calling Off Or Shoving Over KQs And Lower Suited Broadways.',
      'If Both Hands Share The Same Suit, A9s Nut-Flush Domination Moves Its Equity From {eqA}% To {f.sameSuit}% (As 9s Against Ks Qs).',
    ],
    relatedSlugs: ['ats-vs-kjs', 'aqs-vs-kqs', 'a9s-vs-random', 'k9s-vs-qts'],
    facts: {
      kqFlop: { kind: 'freq', street: 'flop', event: { ranks: 'KQ' } },
      sameSuit: { kind: 'cards', a: 'As,9s', b: 'Ks,Qs', value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of A9s Vs KQs Preflop?',
        answer:
          'With Unblocked Suits (As 9s Vs Kh Qh), Ace-Nine Suited Wins {winA}%, King-Queen Suited Wins {winB}%, And {tie}% Split, Yielding {eqA}% Vs {eqB}%.',
      },
      {
        question: 'Why Do Many Cash Players Prefer KQs Over A9s Even Though A9s Leads Heads-Up?',
        answer:
          'Against Full Ranges In Deep Pots, KQs Makes More Strong Top Pairs And Broadway Straights With Fewer Dominated Ace-High Reverse Implied Odds.',
      },
      {
        question: 'What Happens When A9s And KQs Are The Same Suit?',
        answer:
          'Same-Suit Overlap Hands A9s Complete Nut-Flush Domination Over KQs, Moving A9s Equity By {diff(f.sameSuit,eqA)} Points To {f.sameSuit}%.',
      },
    ],
  },
  {
    slug: 'k9s-vs-qts',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'High-Card Battle',
    handA: 'K9s',
    handAName: 'King-Nine Suited',
    handACards: 'Ks,9s',
    handB: 'QTs',
    handBName: 'Queen-Ten Suited',
    handBCards: 'Qh,10h',
    winA: 56.17,
    winB: 43.15,
    tie: 0.68,
    equityA: 56.51,
    equityB: 43.49,
    title: 'K9s Vs QTs Poker Odds And Equity',
    h1: 'K9s Vs QTs Poker Odds And Preflop Equity',
    description:
      'Exact K9s Vs QTs Preflop Odds: King-Nine Suited Leads Queen-Ten Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie) In A Blind-Battle Clash.',
    flopHitNotes: [
      'King-Nine Suited Starts Ahead With King-High Showdown Value And Holds {eqA}% Equity Against Unblocked Queen-Ten Suited ({eqB}%).',
      'QTs Holds Stronger Two-Way Straight Potential (A-K-Q-J-T, K-Q-J-T-9, Q-J-T-9-8, J-T-9-8-7), Keeping The Matchup Close.',
      'K9s Blocks Two Nine-High Straight Cards (J-T-9-8-7 And Q-J-T-9-8), Slightly Trimming QTs Straight Connectivity.',
    ],
    strategicTakeaways: [
      'Both K9s And QTs Are Standard Button Opens And Big Blind Defenses That Clash Constantly In Wide Blind-Vs-Blind Pots.',
      'In Deep-Stacked Cash Games, QTs Often Realizes Equity Better Multiway While K9s Holds Higher Heads-Up Showdown Value.',
      'At Short 12BB To 18BB Tournament Stacks, K9s Enjoys A Solid {eqA|1}/{eqB|1} Advantage Over QTs In All-In Blind Battles.',
    ],
    relatedSlugs: ['kjs-vs-qts', 'a9s-vs-kqs', 'kqs-vs-qjs', 't9s-vs-aa'],
    facts: {
      sameSuit: { kind: 'cards', a: 'Ks,9s', b: 'Qs,10s', value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Exact Preflop Odds Of K9s Vs QTs?',
        answer:
          'With Unblocked Suits (Ks 9s Vs Qh 10h), King-Nine Suited Wins {winA}%, Queen-Ten Suited Wins {winB}%, And {tie}% Split, Yielding {eqA}% Vs {eqB}%.',
      },
      {
        question: 'Does QTs Play Better Postflop Than K9s?',
        answer:
          'In Multiway Deep Pots, QTs Offers Tighter Straight Connectivity And Less Kicker Domination, Whereas K9s Leads Heads-Up With King-High.',
      },
      {
        question: 'How Does Same-Suit Overlap Change K9s Vs QTs?',
        answer:
          'If Both Hands Share The Same Suit, K9s Dominates Flush Runouts And Moves From {eqA}% To {f.sameSuit}% Equity (Ks 9s Against Qs Ts).',
      },
    ],
  },
  {
    slug: 't9s-vs-aa',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Suited Connector Vs Big Hand',
    handA: 'T9s',
    handAName: 'Ten-Nine Suited',
    handACards: '10d,9d',
    handB: 'AA',
    handBName: 'Pocket Aces',
    handBCards: 'As,Ah',
    winA: 22.61,
    winB: 77.07,
    tie: 0.32,
    equityA: 22.77,
    equityB: 77.23,
    title: 'T9s Vs AA Poker Odds And Equity',
    h1: 'T9s Vs AA Poker Odds And Preflop Equity',
    description:
      'Exact T9s Vs AA Preflop Odds: Ten-Nine Suited Holds {eqA}% Equity Against Unblocked Pocket Aces ({eqB}%), Outperforming Pocket Kings Against AA.',
    flopHitNotes: [
      'Unblocked Ten-Nine Suited (10d 9d Vs As Ah) Reaches {eqA}% Equity Against Pocket Aces, {diff(eqA,tools:aa-vs-kk.eqB)} Points Higher Than Pocket Kings Against AA ({tools:aa-vs-kk.eqB}%).',
      'T9s Makes Four Independent Straights (K-Q-J-T-9 Down To T-9-8-7-6) Plus Full Unblocked Flushes Without Sharing Any Rank With Aces.',
      'T9s Flops Two Pair Or Better Or A Four-Card Flush Draw On {f.drawOrTwoPair|1}% Of All Flops, Plus Many Straight Draws.',
    ],
    strategicTakeaways: [
      'T9s Is A Premier Deep-Stacked 3-Bet Call In Position Because It Realizes Explosive Implied Odds Against Single-Pair Overpairs Like AA.',
      'Pocket Aces Should Bet Larger For Protection On Middle Connected Textures (J-8-7, Q-8-6) Where T9s Hits Monster Equity.',
      'At Short 20BB Tournament Stacks, T9s Loses Its Deep Implied Odds Advantage And Becomes A Clear Underdog Against AA.',
    ],
    relatedSlugs: ['aa-vs-jts', '98s-vs-aa', '87s-vs-kk', '54s-vs-aa'],
    facts: {
      drawOrTwoPair: { kind: 'freq', street: 'flop', event: { any: [{ suitOf: 'A', min: 2, max: 2 }, { made: 'A', atLeast: 'twoPair' }] } },
      shared: { kind: 'cards', a: '10d,9d', b: 'Ad,Ah', value: 'eqA' },
    },
    faqs: [
      {
        question: 'How Much Equity Does T9s Have Against Pocket Aces?',
        answer:
          'With Unblocked Suits (10d 9d Vs As Ah), Ten-Nine Suited Wins {winA}% Of Runouts, Pocket Aces Wins {winB}%, And {tie}% Split, Giving T9s {eqA}% Equity.',
      },
      {
        question: 'Why Does T9s Have Higher Equity Against AA Than Pocket Kings Does?',
        answer:
          'T9s Combines Live Flush Draws, Two Live Pair Outs For Two Pair Or Trips, And Four Unblocked Straight Windows, Pushing It {diff(eqA,tools:aa-vs-kk.eqB)} Points Above KK Against AA.',
      },
      {
        question: 'What Happens If One Ace Blocks T9s Flush Suit?',
        answer:
          'When Pocket Aces Shares T9s Suit, T9s Loses Flush Combinations And Drops From {eqA}% To {f.shared}% Equity (Ad Ah Against Td 9d).',
      },
    ],
  },
  {
    slug: '87s-vs-kk',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Suited Connector Vs Big Hand',
    handA: '87s',
    handAName: 'Eight-Seven Suited',
    handACards: '8d,7d',
    handB: 'KK',
    handBName: 'Pocket Kings',
    handBCards: 'Ks,Kh',
    winA: 22.47,
    winB: 77.21,
    tie: 0.32,
    equityA: 22.63,
    equityB: 77.37,
    title: '87s Vs KK Poker Odds And Equity',
    h1: '87s Vs KK Poker Odds And Preflop Equity',
    description:
      'Exact 87s Vs KK Preflop Odds: Eight-Seven Suited Holds {eqA}% Equity Against Unblocked Pocket Kings ({eqB}%), With Deep-Stack Cracker Strategy.',
    flopHitNotes: [
      'Unblocked Eight-Seven Suited Reaches {eqA}% Equity Against Pocket Kings Across All {boards} Runouts ({winA}% Win, {tie}% Tie).',
      '87s Connects With Four Completely Independent Straight Windows (J-T-9-8-7 Down To 8-7-6-5-4) That Never Overlap Pocket Kings.',
      'On 9-6-X Or T-9-X Two-Tone Flops, 87s Frequently Flips Ahead Of Pocket Kings With Massive 15-Out Straight-Flush Combo Draws.',
    ],
    strategicTakeaways: [
      '87s Excels In Deep 150BB+ Cash Games Against Aggressive 3-Bettors Because Its Equity Realizes Cleanly On Low Connected Boards.',
      'Pocket Kings Must Size Flop C-Bets Carefully On 9-7-5 And 8-6-4 Textures Where Suited Connectors Hold The Nut Advantage.',
      'Avoid Calling Large 3-Bets Out Of Position With 87s At Shallow Stacks Where Realizing {eqA|1}% Equity Becomes Unprofitable.',
    ],
    relatedSlugs: ['76s-vs-kk', 't9s-vs-aa', '65s-vs-qq', '54s-vs-aa'],
    faqs: [
      {
        question: 'What Are The Exact Preflop Odds Of 87s Vs KK?',
        answer:
          'With Unblocked Suits (8d 7d Vs Ks Kh), Eight-Seven Suited Wins {winA}% Of Boards, Pocket Kings Wins {winB}%, And {tie}% Tie, Giving 87s {eqA}% Equity.',
      },
      {
        question: 'How Does 87s Against KK Compare To 76s Against KK?',
        answer:
          'Both Unblocked Middle Suited Connectors Hold Virtually Identical ~{eqA|1}% Equity Against Pocket Kings Thanks To Four Full Straight Windows And Live Flushes.',
      },
      {
        question: 'How Should Pocket Kings Play Against 87s On A 9-6-5 Two-Tone Flop?',
        answer:
          'Use A Mix Of Checks And Defensive Medium Sizing Because Callers Hold Vastly More Two-Pair, Set, And Straight Combinations On Low Connected Boards.',
      },
    ],
  },
  {
    slug: '65s-vs-qq',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Suited Connector Vs Big Hand',
    handA: '65s',
    handAName: 'Six-Five Suited',
    handACards: '6d,5d',
    handB: 'QQ',
    handBName: 'Pocket Queens',
    handBCards: 'Qs,Qh',
    winA: 22.87,
    winB: 76.78,
    tie: 0.35,
    equityA: 23.04,
    equityB: 76.96,
    title: '65s Vs QQ Poker Odds And Equity',
    h1: '65s Vs QQ Poker Odds And Preflop Equity',
    description:
      'Exact 65s Vs QQ Preflop Odds: Six-Five Suited Hits {eqA}% Equity Against Unblocked Pocket Queens ({eqB}%), One Of Poker Strongest Overpair Crackers.',
    flopHitNotes: [
      'Unblocked Six-Five Suited (6d 5d Vs Qs Qh) Climbs To {eqA}% Equity Against Pocket Queens, One Of The Highest Non-Pair Equities Against A Big Overpair.',
      '65s Connects With Four Completely Unblocked Straight Windows (9-8-7-6-5 Down To 6-5-4-3-2) Plus Full Live Flush Equity.',
      'Even When Pocket Queens Flops An Overpair On 7-4-2, Six-Five Suited Frequently Flops Monster Open-Ended Straight And Flush Draws.',
    ],
    strategicTakeaways: [
      '65s Is A Classic Solver-Approved 3-Bet Bluff And Deep-Stack Call Because It Retains {eqA}% Equity Even Against Monster Pairs Like QQ.',
      'Pocket Queens Must Stay Alert On Low Connected Runouts (8-7-4, 7-4-3) Where 65s Uncaps Calling Ranges With Flopped Straights.',
      'At Short Stack Depths Under 30BB, 65s Should Fold To Large 3-Bets Because It Needs Deep Implied Odds To Realize Its Draw Equity.',
    ],
    relatedSlugs: ['87s-vs-kk', '54s-vs-aa', 't9s-vs-aa', 'jts-vs-qq'],
    faqs: [
      {
        question: 'What Are The Odds Of 65s Vs QQ Preflop?',
        answer:
          'With Unblocked Suits (6d 5d Vs Qs Qh), Six-Five Suited Wins {winA}% Of Boards, Pocket Queens Wins {winB}%, And {tie}% Split, Giving 65s {eqA}% Equity.',
      },
      {
        question: 'Why Does 65s Have Slightly More Equity Against QQ Than T9s Has Against AA?',
        answer:
          '65s Shares Zero Overlap With Queens Straight Windows And Benefits Slightly From Ace-King High Boards Not Strengthening Queens Beyond One Pair.',
      },
      {
        question: 'Is 65s A Profitable 3-Bet Bluff At 100BB?',
        answer:
          'Yes At Mixed Frequencies From Late Position And The Blinds, Because 65s Has Strong Board Coverage On Low Flops And {eqA}% Equity Even Against QQ.',
      },
    ],
  },
  {
    slug: '54s-vs-aa',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Suited Connector Vs Big Hand',
    handA: '54s',
    handAName: 'Five-Four Suited',
    handACards: '5d,4d',
    handB: 'AA',
    handBName: 'Pocket Aces',
    handBCards: 'As,Ah',
    winA: 21.44,
    winB: 78.14,
    tie: 0.41,
    equityA: 21.65,
    equityB: 78.35,
    title: '54s Vs AA Poker Odds And Equity',
    h1: '54s Vs AA Poker Odds And Preflop Equity',
    description:
      'Exact 54s Vs AA Preflop Odds: Five-Four Suited Holds {eqA}% Equity Against Unblocked Pocket Aces ({eqB}%), Showing Why 54s Cracks Aces Deep.',
    flopHitNotes: [
      'Unblocked Five-Four Suited Reaches {eqA}% Equity Against Pocket Aces, Trailing 65s Slightly Only Because Pocket Aces Blocks Two Wheel Aces (A-2-3-4-5).',
      'Whenever A 3-2-X Flop Arrives, Both Hands Can Share Wheel-Straight Tension While 54s Holds Live Sixes And Sevens For Higher Straights.',
      '54s Still Easily Outperforms Pocket Kings ({tools:aa-vs-kk.eqB}%) And Ace-King Suited ({tools:aa-vs-aks.eqB}%) In Raw Equity Against Pocket Aces.',
    ],
    strategicTakeaways: [
      'GTO Solvers Frequently Mix 54s As A Light 3-Bet And 4-Bet Bluff At 100BB+ Because It Retains Over {eqA|1}% Equity Even When Called By Pocket Aces.',
      '54s Provides Essential Low-Board Coverage (6-3-2, 7-5-3) For 3-Bettors Whose Value Ranges Otherwise Skew Heavily Toward High Cards.',
      'When Pocket Aces Blocks 54s Flush Suit (Ad Ah Against 5d 4d), 54s Equity Moves From {eqA}% To {f.shared}%.',
    ],
    relatedSlugs: ['65s-vs-qq', 't9s-vs-aa', '98s-vs-aa', 'aa-vs-jts'],
    facts: {
      shared: { kind: 'cards', a: '5d,4d', b: 'Ad,Ah', value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Exact Preflop Odds Of 54s Vs AA?',
        answer:
          'With Unblocked Suits (5d 4d Vs As Ah), Five-Four Suited Wins {winA}% Of Boards, Pocket Aces Wins {winB}%, And {tie}% Split, Giving 54s {eqA}% Equity.',
      },
      {
        question: 'Why Does 54s Have Slightly Less Equity Against AA Than 65s Or T9s?',
        answer:
          'Pocket Aces Removes Two Aces Needed For 54s A-2-3-4-5 Wheel Straight (And Any Wheel Board Gives AA The Same Straight Or A Chop), Trimming 54s To {eqA}%.',
      },
      {
        question: 'Why Do Solvers Love 54s As A Preflop Bluff?',
        answer:
          '54s Is Unblocked By Calling Ranges, Retains {eqA}% Equity Against Pocket Aces, And Hits Concealed Straights And Two Pairs On Low Flops.',
      },
    ],
  },
  {
    slug: 'aakk-vs-qqjj-plo4',
    game: 'plo4',
    gameLabel: '4-Card Pot-Limit Omaha (PLO4)',
    category: 'Pot-Limit Omaha (PLO4)',
    handA: 'AAKKds',
    handAName: 'AAKK Double-Suited',
    handACards: 'As,Ah,Ks,Kh',
    handB: 'QQJJds',
    handBName: 'QQJJ Double-Suited',
    handBCards: 'Qd,Qc,Jd,Jc',
    winA: 63.38,
    winB: 36.62,
    tie: 0,
    equityA: 63.38,
    equityB: 36.62,
    title: 'AAKK Vs QQJJ PLO4 Odds And Equity',
    h1: 'AAKK Vs QQJJ PLO4 Odds And Preflop Equity',
    description:
      'Exact PLO4 AAKKds Vs QQJJds Preflop Odds: Double-Suited AAKK Leads Double-Suited QQJJ {eqA}% To {eqB}%, Showing Omaha Overpair Compression.',
    flopHitNotes: [
      'In Holdem, AA Crushes QQ {tools:aa-vs-qq.eqA}% To {tools:aa-vs-qq.eqB}%, Yet In PLO4 Double-Suited AAKK Leads Double-Suited QQJJ By Just {eqA}% To {eqB}%.',
      'QQJJ Double-Suited Holds Two Live Pocket Pairs (Four Set Outs, A Set Or Better On {f.setFlop|1}% Of Flops) Plus Two Completely Live Flush Suits And Broadway Straights.',
      'AAKK Double-Suited Dominates High Pairs And Holds Nut Flush Draws In Both Spades And Hearts, Securing A {ratio(eqA,eqB)}-To-1 Preflop Edge.',
    ],
    strategicTakeaways: [
      'Even Against Another Premium Double-Paired Hand Like QQJJds, AAKKds Enjoys Over {eqA|1}% Preflop Equity And Always Wants To 3-Bet And 4-Bet Preflop.',
      'QQJJds Plays Strongly At Deep 150BB+ Stacks By Seeing Flops In Position When Facing Tight 4-Bet Ranges Weighted Toward AAxx.',
      'If QQJJ Shares Suits With AAKK (Ad Ac Kd Kc Against Qd Qc Jd Jc), AAKK Nut-Flush Domination Moves AAKKds Equity To {f.sameSuits}%.',
    ],
    relatedSlugs: ['aa-double-suited-vs-kk-double-suited-plo4', 'aakk-vs-jt98-plo4', 'kkqq-vs-jt98-plo4', 'aa98-vs-kkqj-plo4'],
    facts: {
      setFlop: { kind: 'freq', street: 'flop', event: { ranks: 'QJ' } },
      sameSuits: { kind: 'cards', a: 'Ad,Ac,Kd,Kc', b: 'Qd,Qc,Jd,Jc', value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of AAKKds Vs QQJJds In PLO4?',
        answer:
          'With Unblocked Suits (As Ah Ks Kh Vs Qd Qc Jd Jc), AAKK Double-Suited Holds {eqA}% Equity Against {eqB}% For QQJJ Double-Suited.',
      },
      {
        question: 'Why Does QQJJds Have So Much More Equity Against AAKKds Than QQ Has Against AA In Holdem?',
        answer:
          'QQJJds Combines Two Live Pairs (Four Set Outs), Two Live Flush Suits, And Four-Card Broadway Connectivity, Nearly Doubling Its Equity Compared To Holdem.',
      },
      {
        question: 'Should QQJJds Stack Off Preflop Against A Tight PLO4 4-Bet?',
        answer:
          'At 100BB Stacks, Flatting In Position Often Outperforms 5-Betting Because AAKKds And AAxx Dominate QQJJds When Getting All-In Preflop.',
      },
    ],
  },
  {
    slug: 'aa98-vs-kkqj-plo4',
    game: 'plo4',
    gameLabel: '4-Card Pot-Limit Omaha (PLO4)',
    category: 'Pot-Limit Omaha (PLO4)',
    handA: 'AA98ds',
    handAName: 'AA98 Double-Suited',
    handACards: 'As,Ah,9s,8h',
    handB: 'KKQJds',
    handBName: 'KKQJ Double-Suited',
    handBCards: 'Kd,Kc,Qd,Jc',
    winA: 62.74,
    winB: 37.26,
    tie: 0,
    equityA: 62.74,
    equityB: 37.26,
    title: 'AA98 Vs KKQJ PLO4 Odds And Equity',
    h1: 'AA98 Vs KKQJ PLO4 Odds And Preflop Equity',
    description:
      'Exact PLO4 AA98ds Vs KKQJds Preflop Odds: Double-Suited AA98 Leads KKQJds {eqA}% To {eqB}%, Highlighting Connected Aces Vs High Broadway Kings.',
    flopHitNotes: [
      'AA98 Double-Suited Pairs Two Nut Flush Draws With Connected Middle Side Cards (9-8), Holding {eqA}% Equity Against Unblocked KKQJ Double-Suited.',
      'KKQJds Brings High Broadway Connectivity (K-Q-J), Two Live Flush Suits, And Two Clean King Outs For {eqB}% Equity.',
      'Because AA98 Holds Both A Nine And An Eight, It Blocks KKQJds Lower Straight Outs (Q-J-T-9-8) While Covering Middle Flop Textures.',
    ],
    strategicTakeaways: [
      'Connected Double-Suited Aces Like AA98ds Perform Exceptionally Well Both Preflop All-In ({eqA}%) And Postflop On Middle Textures.',
      'KKQJds Should Avoid Bloating 4-Bet Pots Out Of Position Into AAxx At 100BB+ Depth Unless Stack-To-Pot Ratios Support Getting In.',
      'Load AA98ds Vs KKQJds Into The Free Smarter.Poker Odds Calculator To Test How Suit Overlap Shifts Equity.',
    ],
    relatedSlugs: ['aakk-vs-qqjj-plo4', 'aakq-vs-jt98-plo4', 'aa-double-suited-vs-kk-double-suited-plo4', 'aakqj-vs-jt987-plo5'],
    facts: {
      sameSuits: { kind: 'cards', a: 'Ad,Ac,9d,8c', b: 'Kd,Kc,Qd,Jc', value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of AA98ds Vs KKQJds In PLO4?',
        answer:
          'With Unblocked Suits (As Ah 9s 8h Vs Kd Kc Qd Jc), AA98 Double-Suited Holds {eqA}% Equity Against {eqB}% For KKQJ Double-Suited.',
      },
      {
        question: 'Why Is AA98ds Stronger Than Disconnected AAxx Hands In PLO4?',
        answer:
          'The Connected 9-8 Side Cards Add Straight Draws, Two-Pair Coverage On Middle Boards, And Blocker Value Against Broadway And Rundown Hands.',
      },
      {
        question: 'How Much Does Suit Overlap Help AA98ds Against KKQJds?',
        answer:
          'When AA98ds Dominates One Or Both Of KKQJds Flush Suits, AA98ds Equity Moves To {f.sameSuits}% When It Holds Both (Ad Ac 9d 8c).',
      },
    ],
  },
  {
    slug: 'aakqj-vs-jt987-plo5',
    game: 'plo5',
    gameLabel: '5-Card Pot-Limit Omaha (PLO5)',
    category: 'Pot-Limit Omaha (PLO5)',
    handA: 'AAKQJds',
    handAName: 'AAKQJ Double-Suited',
    handACards: 'As,Ah,Ks,Qh,Jc',
    handB: 'JT987ds',
    handBName: 'JT987 Double-Suited',
    handBCards: 'Jd,10c,9d,8c,7d',
    winA: 58.6,
    winB: 41.29,
    tie: 0.12,
    equityA: 58.65,
    equityB: 41.35,
    title: 'AAKQJ Vs JT987 PLO5 Odds And Equity',
    h1: 'AAKQJ Vs JT987 PLO5 Odds And Preflop Equity',
    description:
      'Exact PLO5 AAKQJds Vs JT987ds Odds: Double-Suited AAKQJ Leads Five-Card Rundown JT987ds {eqA}% To {eqB}%, Showing 5-Card PLO Equity Compression.',
    flopHitNotes: [
      'In 5-Card Pot-Limit Omaha (PLO5), Each Hand Forms 10 Two-Card Combinations, Pulling Even Elite Double-Suited AAKQJ Down To {eqA}% Against JT987ds.',
      'Even With AAKQJ Blocking One Jack, The Five-Card Rundown Retains {eqB}% Equity Via Massive 20-Out Wraps, Flushes, And Multi-Pair Boards.',
      'Unlike AAKKJds (Which Holds Two Pocket Pairs), Single-Paired AAKQJds Trades One Pair For Broadway Straight Coverage And Still Leads {eqA|0}/{eqB|0}.',
    ],
    strategicTakeaways: [
      'Drive Preflop 3-Bets And 4-Bets With AAKQJds In PLO5 To Shrink Stack-To-Pot Ratios Before Five-Card Rundowns Flop Monster Wraps.',
      'Postflop In PLO5, Unimproved Single-Pair Aces And Second-Nut Flushes Lose Value Quickly Because Nut-Hand Density Jumps Sharply Over PLO4.',
      'Smarter.Poker Variance Studies Recommend 100 To 130 Buy-Ins For PLO5 To Withstand 155 To 185 BB/100 Standard Deviation.',
    ],
    relatedSlugs: ['aakkj-vs-jt987-plo5', 'aakk-vs-qqjj-plo4', 'aakq-vs-jt98-plo4', 'aa98-vs-kkqj-plo4'],
    faqs: [
      {
        question: 'What Are The Odds Of AAKQJds Vs JT987ds In 5-Card PLO?',
        answer:
          'With Unblocked Suits (As Ah Ks Qh Jc Vs Jd 10c 9d 8c 7d), AAKQJ Double-Suited Wins {winA}% Of Boards, JT987ds Wins {winB}%, And {tie}% Tie, Yielding {eqA}% Vs {eqB}%.',
      },
      {
        question: 'How Does AAKQJds Compare To AAKKJds Against JT987ds In PLO5?',
        answer:
          'Double-Paired AAKKJds Edges Ahead Slightly At {tools:aakkj-vs-jt987-plo5.eqA}% Versus {eqA}% For AAKQJds Because Holding Pocket Kings Adds Two Extra Set Outs.',
      },
      {
        question: 'Can I Test Custom 5-Card PLO Hands In Smarter.Poker?',
        answer:
          'Yes. Click Launch In Odds Calculator To Preload AAKQJds Vs JT987ds In The Free Smarter.Poker Multi-Variant Poker Odds Calculator.',
      },
    ],
  },
  {
    slug: 'aa-vs-88',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Underpair',
    handA: 'AA',
    handAName: 'Pocket Aces',
    handACards: 'As,Ah',
    handB: '88',
    handBName: 'Pocket Eights',
    handBCards: '8d,8c',
    winA: 79.68,
    winB: 20.07,
    tie: 0.26,
    equityA: 79.8,
    equityB: 20.2,
    title: 'AA Vs 88 Poker Odds And Equity',
    h1: 'AA Vs 88 Poker Odds And Preflop Equity',
    description:
      'Exact AA Vs 88 Preflop Odds: Pocket Aces Leads Pocket Eights {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Set-Mining Implied Odds And 3-Bet Math.',
    flopHitNotes: [
      'Pocket Eights Flops A Set Or Better {f.eightFlop}% Of The Time And Then Holds {f.afterSet|1}% Equity Against Pocket Aces.',
      'Middle Pairs Like 88 Gain {diff(eqB,tools:aa-vs-kk.eqB)} Points Of Equity Versus AA Compared To KK Because Eights Make Unblocked Middle Straights (T-9-7-6, 9-7-6-5).',
      'Across Flops Missing An Eight, Pocket Aces Holds {f.noEightEq|1}% Equity Heading Into The Turn And River.',
    ],
    strategicTakeaways: [
      'Pocket Eights Requires Roughly 12:1 To 15:1 Effective Implied Odds When Set-Mining In Position Against Tight 3-Bet Ranges Weighted Toward AA.',
      'At Shallow 20BB To 30BB Tournament Stacks, Pocket Eights Often Plays As A Preflop Jam Against Late-Position Opens Rather Than Flatting.',
      'Pocket Aces Should Size Medium C-Bets On Low Connected Flops (9-7-4, T-8-5) To Charge Middle Pairs And Straight Draws.',
    ],
    relatedSlugs: ['aa-vs-99', 'aa-vs-tt', 'kk-vs-88', '88-vs-77'],
    facts: {
      eightFlop: { kind: 'freq', street: 'flop', event: { ranks: '8' } },
      afterSet: { kind: 'eqGiven', event: { ranks: '8' }, value: 'eqB' },
      noEightEq: { kind: 'eqGiven', event: { ranks: '8', max: 0 }, value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Exact Preflop Odds Of AA Vs 88?',
        answer:
          'Pocket Aces Wins {winA}% Of Runouts, Pocket Eights Wins {winB}%, And {tie}% Split, Giving AA {eqA}% Total Equity Against {eqB}% For 88.',
      },
      {
        question: 'Why Does 88 Have Higher Equity Against AA Than KK Does?',
        answer:
          'Pocket Eights Can Complete Four-Card Middle Straights Without Improving Aces, Lifting 88 To {eqB}% Equity Versus {tools:aa-vs-kk.eqB}% For Pocket Kings.',
      },
      {
        question: 'Is Pocket Eights Profitable To Set-Mine Against Pocket Aces?',
        answer:
          'Yes At 100BB+ Effective Stacks When Calling Single Raises Or Small 3-Bets In Position, Provided Stacks Allow Extracting Full Value When An Eight Hits.',
      },
    ],
  },
  {
    slug: 'kk-vs-88',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Underpair',
    handA: 'KK',
    handAName: 'Pocket Kings',
    handACards: 'Ks,Kh',
    handB: '88',
    handBName: 'Pocket Eights',
    handBCards: '8d,8c',
    winA: 80.05,
    winB: 19.65,
    tie: 0.3,
    equityA: 80.2,
    equityB: 19.8,
    title: 'KK Vs 88 Poker Odds And Equity',
    h1: 'KK Vs 88 Poker Odds And Preflop Equity',
    description:
      'Exact KK Vs 88 Preflop Odds: Pocket Kings Dominates Pocket Eights With {eqA}% Equity ({winA}% Win, {tie}% Tie) Against {eqB}%, Plus Set-Mining Notes.',
    flopHitNotes: [
      'Pocket Kings Holds A {ratio(eqA,eqB)}-To-1 Preflop Advantage Over Pocket Eights Across Unblocked Suits ({eqA}% Vs {eqB}%).',
      'Ace-High Flops Do Not Improve Pocket Eights, Keeping Pocket Kings At {f.aceEq|1}% Equity When No King Or Eight Comes With The Ace, While Turning Both Hands Into Medium-Strength Showdown Value.',
      'Pocket Eights Needs An Eight ({f.eightFlop}% Flop Set Rate), A Running Straight, Or A Four-Card Flush To Crack Kings.',
    ],
    strategicTakeaways: [
      'Pocket Kings Should Always 3-Bet And 4-Bet For Value Against Middle Pairs Like 88 To Punish Wide Set-Mining Ranges.',
      'On Low Dry Boards Like 7-5-2, Pocket Eights Often Calls One Small C-Bet In Position Before Evaluating Turn Aggression.',
      'When An Eight Hits A Wet Turn Or River, Pocket Kings Must Re-Evaluate Facing Heavy Check-Raise Pressure From Tight Ranges.',
    ],
    relatedSlugs: ['kk-vs-99', 'kk-vs-tt', 'aa-vs-88', 'qq-vs-88'],
    facts: {
      aceEq: { kind: 'eqGiven', event: { all: [{ ranks: 'A' }, { ranks: 'K8', max: 0 }] }, value: 'eqA' },
      eightFlop: { kind: 'freq', street: 'flop', event: { ranks: '8' } },
    },
    faqs: [
      {
        question: 'What Are The Odds Of KK Vs 88 Preflop?',
        answer:
          'Pocket Kings Wins {winA}% Of Boards, Pocket Eights Wins {winB}%, And {tie}% Tie, Giving KK {eqA}% Equity Against {eqB}% For 88.',
      },
      {
        question: 'How Often Does Pocket Eights Beat Pocket Kings All-In Preflop?',
        answer:
          'Pocket Eights Wins Outright {winB}% Of The Time, About 1 In Every {inv(winB)} Preflop All-In Showdowns Against Pocket Kings.',
      },
      {
        question: 'Should Pocket Eights Call A 3-Bet From Pocket Kings At 100BB?',
        answer:
          'Calling A Standard-Sized In-Position 3-Bet At 100BB Is Standard With 88 Because Villain 3-Bet Ranges Include Many Unpaired Overcards Alongside KK And AA.',
      },
    ],
  },
  {
    slug: 'qq-vs-88',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Underpair',
    handA: 'QQ',
    handAName: 'Pocket Queens',
    handACards: 'Qs,Qh',
    handB: '88',
    handBName: 'Pocket Eights',
    handBCards: '8d,8c',
    winA: 80.05,
    winB: 19.65,
    tie: 0.3,
    equityA: 80.2,
    equityB: 19.8,
    title: 'QQ Vs 88 Poker Odds And Equity',
    h1: 'QQ Vs 88 Poker Odds And Preflop Equity',
    description:
      'Exact QQ Vs 88 Preflop Odds: Pocket Queens Holds {eqA}% Equity ({winA}% Win, {tie}% Tie) Over Pocket Eights ({eqB}%), With Live Cash And MTT Strategy.',
    flopHitNotes: [
      'Pocket Queens Commands A {ratio(eqA,eqB)}-To-1 Preflop Lead Over Pocket Eights ({eqA}% Vs {eqB}%) Because Queens Dominates Every Unpaired Board.',
      'Even When An Ace Or King Flops, Pocket Queens Remains A Massive Favorite Over Pocket Eights Unless An Eight Arrives.',
      'Pocket Eights Relies Primarily On Flopping Or Turning A Set (At Least One Eight By The River {f.eightRiver|1}% Of The Time) Plus Occasional Four-Card Straights.',
    ],
    strategicTakeaways: [
      'In Mid-Stage Tournaments At 25BB To 40BB Stacks, QQ Vs 88 Is A Frequent Cutoff-Vs-Button All-In Spot Where QQ Prints Chip EV.',
      'Pocket Queens Should Bet Small On High Dry Flops (A-7-2, K-9-3) Or Check Back To Induce Thin Calls And Bluffs From Middle Pairs.',
      'Pocket Eights Plays Best By Calling Single Raises In Position And Realizing Equity Cleanly Rather Than Turning 88 Into A High-Variance 4-Bet Bluff.',
    ],
    relatedSlugs: ['qq-vs-99', 'qq-vs-tt', 'kk-vs-88', 'jj-vs-88'],
    facts: {
      eightFlop: { kind: 'freq', street: 'flop', event: { ranks: '8' } },
      eightRiver: { kind: 'freq', street: 'river', event: { ranks: '8' } },
      afterSet: { kind: 'eqGiven', event: { ranks: '8' }, value: 'eqB' },
    },
    faqs: [
      {
        question: 'What Are The Preflop Odds Of QQ Vs 88?',
        answer:
          'Pocket Queens Wins {winA}% Of Boards, Pocket Eights Wins {winB}%, And {tie}% Tie, Producing {eqA}% Equity For QQ Against {eqB}% For 88.',
      },
      {
        question: 'Does Pocket Queens Always Want To Get All-In Against 88 Preflop?',
        answer:
          'Yes. Holding {eqA}% Equity Against An Underpair Is One Of The Highest-EV Preflop Showdowns Possible In No-Limit Holdem.',
      },
      {
        question: 'How Often Does 88 Flop A Set Against QQ?',
        answer:
          'Pocket Eights Flops A Set Or Better {f.eightFlop}% Of The Time (About 1 In Every {inv(f.eightFlop)} Flops), After Which 88 Holds {f.afterSet|1}% Equity.',
      },
    ],
  },
  {
    slug: 'jj-vs-88',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Underpair',
    handA: 'JJ',
    handAName: 'Pocket Jacks',
    handACards: 'Js,Jh',
    handB: '88',
    handBName: 'Pocket Eights',
    handBCards: '8d,8c',
    winA: 80.39,
    winB: 19.28,
    tie: 0.33,
    equityA: 80.56,
    equityB: 19.44,
    title: 'JJ Vs 88 Poker Odds And Equity',
    h1: 'JJ Vs 88 Poker Odds And Preflop Equity',
    description:
      'Exact JJ Vs 88 Preflop Odds: Pocket Jacks Leads Pocket Eights {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), Covering Live 3-Bet Pots And MTT Stack-Offs.',
    flopHitNotes: [
      'Pocket Jacks Edges Above {eqA|1}% Against Pocket Eights Because Jacks Blocks Several Of 88s Upper Straight Combinations (Q-J-T-9-8, J-T-9-8-7).',
      'On 9-High Or Ten-High Flops, Pocket Jacks Is A Clean Value Overpair While Pocket Eights Often Calls One Or Two Streets As Second Pair.',
      'If A Jack And Eight Both Hit The Flop, Set-Over-Set Leaves Pocket Eights Mostly Drawing To A Single Case Eight ({f.bothEq|1}% Equity On Those Flops).',
    ],
    strategicTakeaways: [
      'Pocket Jacks Earns Massive Value From Underpairs Like 88 And 99 In Late-Position 3-Bet Pots Where Both Players Defend Aggressively.',
      'Avoid Over-Folding Pocket Jacks On Safe Turn Cards When Facing Medium Pairs That Float Flop C-Bets.',
      'At 20BB MTT Stacks, Both JJ And 88 Frequently Stack Off In Blind-Vs-Blind And Button-Vs-Blinds Battles.',
    ],
    relatedSlugs: ['jj-vs-99', 'jj-vs-tt', 'qq-vs-88', 'tt-vs-88'],
    facts: {
      bothEq: { kind: 'eqGiven', event: { all: [{ ranks: 'J' }, { ranks: '8' }] }, value: 'eqB' },
    },
    faqs: [
      {
        question: 'What Are The Exact Odds Of JJ Vs 88 Preflop?',
        answer:
          'Pocket Jacks Wins {winA}% Of All Runouts, Pocket Eights Wins {winB}%, And {tie}% Split, Giving JJ {eqA}% Equity Against {eqB}% For 88.',
      },
      {
        question: 'Why Does JJ Beat 88 Slightly More Often Than AA Beats 88?',
        answer:
          'Pocket Jacks Directly Blocks J-T-9-8 And Q-J-T-9 Straight Windows That 88 Relies On, Pushing JJ To {eqA}% Versus {tools:aa-vs-88.eqA}% For AA.',
      },
      {
        question: 'Should Pocket Jacks 3-Bet Against An Early Position Open?',
        answer:
          'Yes At Mixed-To-High Frequency At 100BB Effective Depth, Extracting Strong Value From Middle Pairs Like 88, 99, And TT.',
      },
    ],
  },
  {
    slug: 'tt-vs-88',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Underpair',
    handA: 'TT',
    handAName: 'Pocket Tens',
    handACards: '10s,10h',
    handB: '88',
    handBName: 'Pocket Eights',
    handBCards: '8d,8c',
    winA: 80.74,
    winB: 18.86,
    tie: 0.41,
    equityA: 80.94,
    equityB: 19.06,
    title: 'TT Vs 88 Poker Odds And Equity',
    h1: 'TT Vs 88 Poker Odds And Preflop Equity',
    description:
      'Exact TT Vs 88 Preflop Odds: Pocket Tens Crushes Pocket Eights {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Tournament Shove And Flop Play Tips.',
    flopHitNotes: [
      'Pocket Tens Blocks Two Tens Crucial For Pocket Eights Upper Straights (Q-J-T-9-8, J-T-9-8-7), Driving TT Up To {eqA}% Equity.',
      'Even On Overcard Flops Pocket Tens Stays Well Ahead Of Pocket Eights: {f.ak4|1}% On Ac Kd 4s And {f.qj3|1}% On Qc Jd 3s.',
      'A Four-Card Straight Board Or Double-Paired High Board Accounts For The {tie}% Split-Pot Frequency.',
    ],
    strategicTakeaways: [
      'In Short-Stack Tournaments Under 25BB, Pocket Tens Is A Mandatory Re-Shove Over Middle-Position And Late-Position Opens That Include 88 And 77.',
      'In Deep 100BB Cash Games, Pocket Tens Often Plays A Mixed Check-Call Or Small C-Bet Strategy On High Boards Where Both Pairs Protect Checking Ranges.',
      'Pocket Eights Should Prioritize Seeing Cheap Showdowns When Facing Passive Lines From Pocket Tens On Overcard Runouts.',
    ],
    relatedSlugs: ['tt-vs-99', 'jj-vs-88', '99-vs-88', '88-vs-77'],
    facts: {
      ak4: { kind: 'board', board: 'Ac,Kd,4s', value: 'eqA' },
      qj3: { kind: 'board', board: 'Qc,Jd,3s', value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of TT Vs 88 Preflop?',
        answer:
          'Pocket Tens Wins {winA}% Of Boards, Pocket Eights Wins {winB}%, And {tie}% Result In A Split Pot, Giving TT {eqA}% Equity Against {eqB}% For 88.',
      },
      {
        question: 'How Often Does Pocket Eights Crack Pocket Tens All-In?',
        answer:
          'Pocket Eights Wins Outright {winB}% Of All Runouts, About 1 In Every {inv(winB)} Preflop All-Ins.',
      },
      {
        question: 'Should You Ever Fold Pocket Tens To A 20BB Tournament Shove?',
        answer:
          'Almost Never In Chip-EV Spots. Pocket Tens Dominates Every Lower Pair Like 88 And 99 While Flipping Well Against Big Broadways.',
      },
    ],
  },
  {
    slug: '44-vs-33',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Underpair',
    handA: '44',
    handAName: 'Pocket Fours',
    handACards: '4s,4h',
    handB: '33',
    handBName: 'Pocket Threes',
    handBCards: '3d,3c',
    winA: 78.48,
    winB: 17.83,
    tie: 3.68,
    equityA: 80.32,
    equityB: 19.68,
    title: '44 Vs 33 Poker Odds And Equity',
    h1: '44 Vs 33 Poker Odds And Preflop Equity',
    description:
      'Exact 44 Vs 33 Preflop Odds: Pocket Fours Leads Pocket Threes {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), Showing How Counterfeiting Boosts Split Pots.',
    flopHitNotes: [
      'Because Every Double-Paired Board Above Fours Counterfeits Both Pocket Pairs, The Split-Pot Rate Jumps To {tie}% ({ratio(tie,tools:aa-vs-kk.tie)} Times The AA Vs KK Rate).',
      'Despite Higher Counterfeiting, Pocket Fours Still Holds A Full {eqA}% Equity Edge Over Pocket Threes.',
      'Pocket Threes Cannot Beat Pocket Fours On Any Wheel Straight Board (A-5-2) Because Both Hands Share The Same Five-High Straight.',
    ],
    strategicTakeaways: [
      'Small Pocket Pairs Like 44 And 33 Generate Their Profit From Flopping Concealed Sets At Deep Stacks And Winning Uncontested Pots As Short-Stack Shoves.',
      'In Blind-Vs-Blind 12BB Tournament Spots, Both 44 And 33 Are Profitable Nash Shoves, Making Small-Pair Coolers Surprisingly Common Late In MTTs.',
      'Postflop Without A Set, Small Pairs Must Avoid Calling Multiple Heavy Barrels On High Double-Paired Textures Where Their Pair Is Easily Counterfeited.',
    ],
    relatedSlugs: ['55-vs-44', '33-vs-22', '66-vs-55', '44-vs-ako'],
    faqs: [
      {
        question: 'What Are The Exact Preflop Odds Of 44 Vs 33?',
        answer:
          'Pocket Fours Wins {winA}% Of Runouts, Pocket Threes Wins {winB}%, And {tie}% Split, Yielding {eqA}% Equity For 44 Against {eqB}% For 33.',
      },
      {
        question: 'Why Do 44 And 33 Split The Pot {tie}% Of The Time?',
        answer:
          'Any Board With Two Pairs Higher Than Fours (Such As K-K-9-9-7) Or A Board Straight Plays The Five Community Cards And Forces A Chop.',
      },
      {
        question: 'Does 44 Always Beat 33 On A Wheel Straight Board?',
        answer:
          'No. If The Board Runs Out A-5-2-K-Q, Both 44 And 33 Make The Same A-5-4-3-2 Straight Only When Both Cards Play; Actually 44 Needs A 3 And 33 Needs A 4, So Any A-5-2-6-X Favors 44 Only On 6-5-2-3 Boards.',
      },
    ],
  },
  {
    slug: '33-vs-22',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Overpair Vs Underpair',
    handA: '33',
    handAName: 'Pocket Threes',
    handACards: '3s,3h',
    handB: '22',
    handBName: 'Pocket Deuces',
    handBCards: '2d,2c',
    winA: 77.28,
    winB: 17.78,
    tie: 4.94,
    equityA: 79.75,
    equityB: 20.25,
    title: '33 Vs 22 Poker Odds And Equity',
    h1: '33 Vs 22 Poker Odds And Preflop Equity',
    description:
      'Exact 33 Vs 22 Preflop Odds: Pocket Threes Leads Pocket Deuces {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), Featuring The Highest Pair-Vs-Pair Chop Rate.',
    flopHitNotes: [
      '33 Vs 22 Produces A Massive {tie}% Split-Pot Rate Because Every Double-Paired Board Above Threes Counterfeits Both Pocket Pairs Simultaneously.',
      'Even With {tie}% Chops, Pocket Threes Retains A Crisp {eqA}% Total Equity Edge Over Pocket Deuces.',
      'Pocket Deuces Wins Outright Just {winB}% Of Runouts, Relying Almost Entirely On Spiking A Deuce Or Running A Four-Card Flush.',
    ],
    strategicTakeaways: [
      'In Short-Stack Push/Fold Endgames Under 12BB, Small Pairs Like 33 And 22 Frequently Clash Blind Vs Blind As Unexploitable Nash Shoves.',
      'At 100BB Cash Depth, Pocket Deuces Plays Strictly As A Low-Cost Set-Mining Hand In Position And Rarely Continues Past The Flop Unimproved.',
      'Watch For Double-Paired Turn And River Cards That Turn Both 33 And 22 Into Pure Board-Playing Chops.',
    ],
    relatedSlugs: ['44-vs-33', '55-vs-44', '22-vs-aks', '33-vs-aks'],
    faqs: [
      {
        question: 'What Are The Preflop Odds Of 33 Vs 22?',
        answer:
          'Pocket Threes Wins {winA}% Of Runouts, Pocket Deuces Wins {winB}%, And {tie}% Tie, Giving 33 {eqA}% Total Equity Versus {eqB}% For 22.',
      },
      {
        question: 'Why Is The Tie Rate {tie}% In 33 Vs 22?',
        answer:
          'Any Double-Paired Board Of Fours Or Higher (Like J-J-6-6-A) Outranks Both Pocket Threes And Pocket Deuces, Splitting The Pot On About 1 In Every {inv(tie)} Boards.',
      },
      {
        question: 'How Often Does Pocket Deuces Beat Pocket Threes?',
        answer:
          'Pocket Deuces Wins Outright {winB}% Of All Runouts, Almost Always By Making Three Of A Kind Deuces Or A Four-Card Flush.',
      },
    ],
  },
  {
    slug: 'aa-vs-a5s',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Dominated Matchup',
    handA: 'AA',
    handAName: 'Pocket Aces',
    handACards: 'As,Ah',
    handB: 'A5s',
    handBName: 'Ace-Five Suited',
    handBCards: 'Ad,5d',
    winA: 86.06,
    winB: 12.67,
    tie: 1.27,
    equityA: 86.69,
    equityB: 13.31,
    title: 'AA Vs A5s Poker Odds And Equity',
    h1: 'AA Vs A5s Poker Odds And Preflop Equity',
    description:
      'Exact AA Vs A5s Preflop Odds: Pocket Aces Leads Ace-Five Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), Explaining Why Solvers 4-Bet Bluff A5s.',
    flopHitNotes: [
      'Unblocked Ace-Five Suited Retains {eqB}% Equity Against Pocket Aces, Outperforming AKs ({tools:aa-vs-aks.eqB}%) Thanks To Live Wheel Straight And Five-Trip Paths.',
      'Because Both Hands Share An Ace, A5s Blocks Half Of All Pocket Aces Combinations Preflop (Cutting AA From 6 Combos Down To 3).',
      'Four-Card Wheel Boards (2-3-4-X) Give Both Hands A Five-High Straight, Driving The {tie}% Split-Pot Frequency.',
    ],
    strategicTakeaways: [
      'GTO Solvers Select A5s As The Premier 4-Bet Bluff At 100BB Because It Blocks AA And AK While Retaining {eqB}% Equity Even When Crushed By Aces.',
      'Against Pocket Kings, A5s Jumps To {tools:a5s-vs-kk.eqA}% Equity, Making The Combined Range Equity Of A5s Far Stronger Than Non-Ace Bluffs.',
      'When Called By AA, A5s Must Realize Equity Carefully On Low Flops And Never Overplay Top Pair Aces Against 4-Bet Value Ranges.',
    ],
    relatedSlugs: ['aa-vs-aks', 'a5s-vs-kk', 'qq-vs-a5s', 'jj-vs-a5s'],
    faqs: [
      {
        question: 'What Are The Odds Of AA Vs A5s Preflop?',
        answer:
          'With Unblocked Suits (As Ah Vs Ad 5d), Pocket Aces Wins {winA}%, Ace-Five Suited Wins {winB}%, And {tie}% Tie, Giving AA {eqA}% Vs {eqB}%.',
      },
      {
        question: 'Why Does A5s Have Slightly More Equity Against AA Than AKs Does?',
        answer:
          'A5s Can Make Standalone 6-5-4-3-2 Straights That Beat Pocket Aces And Benefits From Low-Board Two Pairs, Reaching {eqB}% Against {tools:aa-vs-aks.eqB}% For AKs.',
      },
      {
        question: 'Why Do GTO Solvers Use A5s As A Preflop 4-Bet Bluff?',
        answer:
          'Holding An Ace Cuts Opponent AA And AK Combos In Half While Preserving Live Flush, Wheel Straight, And Overcard Equity When Called.',
      },
    ],
  },
  {
    slug: 'qq-vs-a5s',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Pair Vs Suited Ace',
    handA: 'QQ',
    handAName: 'Pocket Queens',
    handACards: 'Qs,Qh',
    handB: 'A5s',
    handBName: 'Ace-Five Suited',
    handBCards: 'Ad,5d',
    winA: 66.24,
    winB: 33.38,
    tie: 0.38,
    equityA: 66.43,
    equityB: 33.57,
    title: 'QQ Vs A5s Poker Odds And Equity',
    h1: 'QQ Vs A5s Poker Odds And Preflop Equity',
    description:
      'Exact QQ Vs A5s Preflop Odds: Pocket Queens Leads Ace-Five Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), Covering 3-Bet And 4-Bet Pot Equity.',
    flopHitNotes: [
      'Ace-Five Suited Holds {eqB}% Equity Against Unblocked Pocket Queens Thanks To Three Live Aces, Live Flush Draws, And Wheel Straight Outs.',
      'An Ace Flops {f.aceFlop|1}% Of The Time, Immediately Forcing Pocket Queens Into A Defensive Bluff-Catching Role.',
      'When The Flop Brings No Ace And At Most One Diamond, Pocket Queens Holds {f.missEq|1}% Equity Against Ace-Five Suited.',
    ],
    strategicTakeaways: [
      'A5s Plays Profitably As A 3-Bet And 4-Bet Bluff Against QQ Because It Retains One-Third Equity Even When Stacking Off Behind.',
      'Pocket Queens Should Usually Flat-Call Or 4-Bet For Value Against Aggressive Late-Position 3-Bettors Who Mix A5s And A4s Bluffs.',
      'On Low Two-Tone Flops (7-4-2, 8-3-2), Pocket Queens Must Charge A5s Backdoor And Flush Draws With Assertive Continuation Sizing.',
    ],
    relatedSlugs: ['aa-vs-a5s', 'a5s-vs-kk', 'jj-vs-a5s', 'qq-vs-ajs'],
    facts: {
      aceFlop: { kind: 'freq', street: 'flop', event: { ranks: 'A' } },
      missEq: { kind: 'eqGiven', event: { all: [{ ranks: 'A', max: 0 }, { suitOf: 'B', max: 1 }] }, value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of QQ Vs A5s Preflop?',
        answer:
          'With Unblocked Suits (Qs Qh Vs Ad 5d), Pocket Queens Wins {winA}% Of Runouts, Ace-Five Suited Wins {winB}%, And {tie}% Split ({eqA}% Vs {eqB}%).',
      },
      {
        question: 'How Big An Underdog Is Ace-Five Suited Against Pocket Queens?',
        answer:
          'Pocket Queens Holds {eqA}% Equity Versus {eqB}% For Unblocked A5s, A {ratio(eqA,eqB)}-To-1 Preflop Edge.',
      },
      {
        question: 'How Should Pocket Queens Play On An Ace-High Flop Against A5s?',
        answer:
          'Check And Control The Pot. Pocket Queens Beats Only Bluffs On Ace-High Boards And Prefers Reaching Showdown Cheaply.',
      },
    ],
  },
  {
    slug: 'jj-vs-a5s',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Pair Vs Suited Ace',
    handA: 'JJ',
    handAName: 'Pocket Jacks',
    handACards: 'Js,Jh',
    handB: 'A5s',
    handBName: 'Ace-Five Suited',
    handBCards: 'Ad,5d',
    winA: 66.22,
    winB: 33.41,
    tie: 0.37,
    equityA: 66.4,
    equityB: 33.6,
    title: 'JJ Vs A5s Poker Odds And Equity',
    h1: 'JJ Vs A5s Poker Odds And Preflop Equity',
    description:
      'Exact JJ Vs A5s Preflop Odds: Pocket Jacks Leads Ace-Five Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), Key For 100BB 3-Bet And MTT Shove Spots.',
    flopHitNotes: [
      'Pocket Jacks Maintains A {ratio(eqA,eqB)}-To-1 Preflop Advantage Over Unblocked Ace-Five Suited ({eqA}% Vs {eqB}%).',
      'Ace-Five Suited Needs One Of Three Remaining Aces, A Diamond Flush, Running Fives, Or A Wheel Straight To Overtake Pocket Jacks.',
      'On A Safe Low Rainbow Flop Such As 9c 7h 2s, Pocket Jacks Holds {f.b972|1}% Equity Entering The Turn.',
    ],
    strategicTakeaways: [
      'In 25BB To 40BB Tournament Play, JJ Vs A5s Appears Frequently When Button Or Small Blind 3-Bet Shoves A5s Into A Hijack Open.',
      'Pocket Jacks Always Prints EV Calling Off Against Polarized 3-Bet Jam Ranges Containing Suited Wheel Aces.',
      'At 100BB Cash Depth, A5s Realizes Strong Equity In Position By Barrel-Bluffing Scare Ace Turns And Flush Runouts.',
    ],
    relatedSlugs: ['qq-vs-a5s', 'aa-vs-a5s', 'a5s-vs-kk', 'jj-vs-ajs'],
    facts: {
      b972: { kind: 'board', board: '9c,7h,2s', value: 'eqA' },
      dBlock: { kind: 'cards', a: 'Jd,Jh', b: 'Ad,5d', value: 'eqB' },
    },
    faqs: [
      {
        question: 'What Are The Preflop Odds Of JJ Vs A5s?',
        answer:
          'Pocket Jacks Wins {winA}% Of Boards, Ace-Five Suited Wins {winB}%, And {tie}% Split, Giving JJ {eqA}% Equity Versus {eqB}% For A5s.',
      },
      {
        question: 'Does Suit Overlap Affect JJ Vs A5s Odds?',
        answer:
          'Yes. If Pocket Jacks Holds The Same Suit As A5s (Such As Jd Jh Vs Ad 5d), A5s Drops From {eqB}% To {f.dBlock}% Equity.',
      },
      {
        question: 'Should Pocket Jacks Call A 30BB 3-Bet Jam From A5s?',
        answer:
          'Yes. Pocket Jacks Holds {eqA|1}% Equity Against A5s And Remains Heavily Profitable Against Balanced Tournament Re-Jam Ranges.',
      },
    ],
  },
  {
    slug: 'tt-vs-aqs',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Coin Flip Matchup',
    handA: 'TT',
    handAName: 'Pocket Tens',
    handACards: '10s,10h',
    handB: 'AQs',
    handBName: 'Ace-Queen Suited',
    handBCards: 'Ad,Qd',
    winA: 53.8,
    winB: 45.84,
    tie: 0.36,
    equityA: 53.98,
    equityB: 46.02,
    title: 'TT Vs AQs Poker Odds And Equity',
    h1: 'TT Vs AQs Poker Odds And Preflop Equity',
    description:
      'Exact TT Vs AQs Preflop Odds: Pocket Tens Edges Ace-Queen Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), A Classic 100BB And MTT Coin Flip.',
    flopHitNotes: [
      'Pocket Tens Holds A Narrow {eqA}% To {eqB}% Coin-Flip Lead Over Unblocked Ace-Queen Suited Across All Runouts.',
      'Because Pocket Tens Blocks Broadway Straight Tens (A-K-Q-J-T), AQs Holds {diff(tools:99-vs-aqs.eqB,eqB)} Points Less Equity Than Against Pocket Nines ({tools:99-vs-aqs.eqB}%).',
      'An Ace Or Queen Flops {f.aqFlop|1}% Of The Time, Flipping Equity Sharply Toward AQs Unless A Ten Arrives.',
    ],
    strategicTakeaways: [
      'TT Vs AQs Is One Of The Most Common Tournament Stack-Off Flips Between 20BB And 50BB Stacks, Where Dead Money And Antes Make Both Hands Profitable.',
      'In Deep 100BB Cash Games, Both Hands Prefer Calling 3-Bets In Position Rather Than Turning Medium-Strength Equity Into High-Variance 5-Bets.',
      'On Low Connected Flops, Pocket Tens Must Protect Against AQs Six Live Overcards Plus Backdoor Flush Equity.',
    ],
    relatedSlugs: ['tt-vs-aqo', 'tt-vs-aks', '99-vs-aqs', 'jj-vs-aqs'],
    facts: {
      aqFlop: { kind: 'freq', street: 'flop', event: { ranks: 'AQ' } },
      dBlock: { kind: 'cards', a: '10d,10h', b: 'Ad,Qd', value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Exact Odds Of TT Vs AQs Preflop?',
        answer:
          'Pocket Tens Wins {winA}% Of Runouts, Ace-Queen Suited Wins {winB}%, And {tie}% Tie, Producing {eqA}% Equity For TT Versus {eqB}% For AQs.',
      },
      {
        question: 'Why Does TT Perform Better Against AQs Than 99 Does?',
        answer:
          'Pocket Tens Removes Two Crucial Broadway Straight Tens Needed By AQs, Giving TT {eqA}% Equity Versus {tools:99-vs-aqs.eqA}% For Pocket Nines.',
      },
      {
        question: 'How Much Does Suit Overlap Change TT Vs AQs?',
        answer:
          'When Pocket Tens Holds One Diamond Against Ad Qd, Pocket Tens Moves From {eqA}% To {f.dBlock}% (10d 10h).',
      },
    ],
  },
  {
    slug: 'tt-vs-aqo',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Coin Flip Matchup',
    handA: 'TT',
    handAName: 'Pocket Tens',
    handACards: '10s,10h',
    handB: 'AQo',
    handBName: 'Ace-Queen Offsuit',
    handBCards: 'Ad,Qc',
    winA: 57.2,
    winB: 42.5,
    tie: 0.3,
    equityA: 57.35,
    equityB: 42.65,
    title: 'TT Vs AQo Poker Odds And Equity',
    h1: 'TT Vs AQo Poker Odds And Preflop Equity',
    description:
      'Exact TT Vs AQo Preflop Odds: Pocket Tens Leads Ace-Queen Offsuit {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), Showing A {diff(tools:tt-vs-aqs.eqB,eqB)} Point Offsuit Equity Drop.',
    flopHitNotes: [
      'Without Suited Flush Potential, Ace-Queen Offsuit Drops {diff(tools:tt-vs-aqs.eqB,eqB)} Points Behind AQs, Lifting Pocket Tens To A Healthy {eqA}% Favorite.',
      'Pocket Tens Blocks Two Broadway Tens While Leaving AQo Dependent On Pairing An Ace Or Queen ({f.aqFlop|1}% On The Flop).',
      'Across Jack-High Or Lower Flops, Pocket Tens Holds {f.lowEq|1}% Equity Against AQo.',
    ],
    strategicTakeaways: [
      'With Nearly {eqA|1}% Equity, Pocket Tens Is A Clear Favorite Over AQo In Mid-Stack Tournament All-Ins And 3-Bet Pot Defenses.',
      'AQo Should Avoid 4-Bet Stacking Off Deep At 100BB Against Tight Early-Position Ranges Where It Faces TT-AA And AK.',
      'When Facing A Flop C-Bet On Safe Low Boards, Pocket Tens Should Continue Confidently Because AQo Misses Two-Thirds Of All Flops.',
    ],
    relatedSlugs: ['tt-vs-aqs', 'tt-vs-ako', '88-vs-aqo', '99-vs-aqo'],
    facts: {
      aqFlop: { kind: 'freq', street: 'flop', event: { ranks: 'AQ' } },
      lowEq: { kind: 'eqGiven', event: { ranks: 'AKQ', max: 0 }, value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of TT Vs AQo Preflop?',
        answer:
          'Pocket Tens Wins {winA}% Of All Runouts, Ace-Queen Offsuit Wins {winB}%, And {tie}% Tie, Giving TT {eqA}% Equity Against {eqB}% For AQo.',
      },
      {
        question: 'How Much Stronger Is AQs Than AQo Against Pocket Tens?',
        answer:
          'Ace-Queen Suited Holds {tools:tt-vs-aqs.eqB}% Equity Versus {eqB}% For AQo, A {diff(tools:tt-vs-aqs.eqB,eqB)} Point Suited Advantage Driven By Flush Potential.',
      },
      {
        question: 'Is TT Vs AQo Still Considered A Classic Coin Flip?',
        answer:
          'It Is A Pair-Overcards Race, Though Pocket Tens Holds A Significant {eqA|0}/{eqB|0} Edge Rather Than A True Coin Flip.',
      },
    ],
  },
  {
    slug: '99-vs-aqs',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Coin Flip Matchup',
    handA: '99',
    handAName: 'Pocket Nines',
    handACards: '9s,9h',
    handB: 'AQs',
    handBName: 'Ace-Queen Suited',
    handBCards: 'Ad,Qd',
    winA: 52.34,
    winB: 47.3,
    tie: 0.36,
    equityA: 52.52,
    equityB: 47.48,
    title: '99 Vs AQs Poker Odds And Equity',
    h1: '99 Vs AQs Poker Odds And Preflop Equity',
    description:
      'Exact 99 Vs AQs Preflop Odds: Pocket Nines Holds A Razor-Thin {eqA}% To {eqB}% Coin-Flip Edge Over Ace-Queen Suited, With MTT Shove And ICM Notes.',
    flopHitNotes: [
      'Because Pocket Nines Does Not Block Broadway Straight Cards (A-K-Q-J-T), AQs Climbs To {eqB}% Against Unblocked 99.',
      'AQs Connects With Overcards, Flush Draws, And Broadway Gutshots On Nearly Half Of All Flops.',
      'On A Low Rainbow Flop Such As 8c 5h 2s, Pocket Nines Holds {f.b852|1}% Equity.',
    ],
    strategicTakeaways: [
      'In ICM-Heavy Final Table Bubbles, Pocket Nines Must Carefully Weigh Bubble Factors Before Calling Off A {eqA|0}/{eqB|0} Flip Against AQs.',
      'In Chip-EV Spots With Antes In Play, Both 99 And AQs Profitably Get All-In At 15BB To 30BB Effective Stacks.',
      'At 100BB Cash Depth, Position Dictates Who Realizes More Equity When Overcards And Flush Draws Peel On The Turn.',
    ],
    relatedSlugs: ['tt-vs-aqs', '99-vs-aqo', '99-vs-aks', '99-vs-ajs'],
    facts: {
      b852: { kind: 'board', board: '8c,5h,2s', value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of 99 Vs AQs Preflop?',
        answer:
          'Pocket Nines Wins {winA}% Of Runouts, Ace-Queen Suited Wins {winB}%, And {tie}% Tie, Yielding {eqA}% Equity For 99 Against {eqB}% For AQs.',
      },
      {
        question: 'Is 99 Vs AQs Closer To A Coin Flip Than TT Vs AQs?',
        answer:
          'Yes. Because Nines Do Not Block Broadway Straight Tens, AQs Gains {diff(eqB,tools:tt-vs-aqs.eqB)} Points Of Equity Compared To Facing Pocket Tens.',
      },
      {
        question: 'Should You Call A Final-Table Bubble Shove With 99 Against AQs?',
        answer:
          'When Bubble Factors Are High On A Pay-Jump Bubble, Calling A {eqA|0}/{eqB|0} Flip Can Be Slightly -EV In ICM Dollars Even Though It Wins Chips.',
      },
    ],
  },
  {
    slug: '99-vs-ajs',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Coin Flip Matchup',
    handA: '99',
    handAName: 'Pocket Nines',
    handACards: '9s,9h',
    handB: 'AJs',
    handBName: 'Ace-Jack Suited',
    handBCards: 'Ad,Jd',
    winA: 52.42,
    winB: 47.22,
    tie: 0.36,
    equityA: 52.6,
    equityB: 47.4,
    title: '99 Vs AJs Poker Odds And Equity',
    h1: '99 Vs AJs Poker Odds And Preflop Equity',
    description:
      'Exact 99 Vs AJs Preflop Odds: Pocket Nines Edges Ace-Jack Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), Essential For Cutoff Vs Button Clashes.',
    flopHitNotes: [
      'Pocket Nines And Ace-Jack Suited Produce A Classic {eqA}% To {eqB}% Race With Unblocked Suits.',
      'AJs Pairs An Ace Or Jack Or Flops Two Or More Of Its Suit {f.ajOrDraw|1}% Of The Time, Making It Tough For Pocket Nines To Face Triple-Barrel Pressure Out Of Position.',
      'Pocket Nines Blocks Two Nines Needed For AJs Lower Jack-High Straights (J-T-9-8-7), Keeping 99 Narrowly Ahead.',
    ],
    strategicTakeaways: [
      'Both 99 And AJs Are Core 3-Bet And Call Hands In 6-Max Late-Position Battles At 100BB.',
      'At 20BB Tournament Stacks, AJs Is A High-Frequency Open-Shove Or Re-Jam From The Button And Small Blind, Frequently Flipping Against 99.',
      'Postflop On Low Two-Tone Flops, Pocket Nines Should Mix Medium Protection Bets To Deny AJs Free Turn Cards.',
    ],
    relatedSlugs: ['99-vs-aqs', '77-vs-ajs', 'tt-vs-ajs', 'jj-vs-ajs'],
    facts: {
      ajOrDraw: { kind: 'freq', street: 'flop', event: { any: [{ ranks: 'AJ' }, { suitOf: 'B', min: 2 }] } },
      ajFlop: { kind: 'freq', street: 'flop', event: { ranks: 'AJ' } },
      flushDraw: { kind: 'freq', street: 'flop', event: { suitOf: 'B', min: 2, max: 2 } },
    },
    faqs: [
      {
        question: 'What Are The Preflop Odds Of 99 Vs AJs?',
        answer:
          'Pocket Nines Wins {winA}% Of Boards, Ace-Jack Suited Wins {winB}%, And {tie}% Split, Giving 99 {eqA}% Equity Against {eqB}% For AJs.',
      },
      {
        question: 'Why Are 99 Vs AJs And 99 Vs AQs Almost Identical In Equity?',
        answer:
          'Both AJs And AQs Hold Two Live Overcards And A Live Flush Suit Against 99, Resulting In Nearly Identical {eqB|1}% Equity.',
      },
      {
        question: 'How Often Does AJs Hit An Ace Or Jack On The Flop?',
        answer:
          'Ace-Jack Suited Pairs Its Ace Or Jack On {f.ajFlop|1}% Of All Flops And Flops A Four-Card Flush Draw On {f.flushDraw|1}%.',
      },
    ],
  },
  {
    slug: '88-vs-aqo',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Coin Flip Matchup',
    handA: '88',
    handAName: 'Pocket Eights',
    handACards: '8s,8h',
    handB: 'AQo',
    handBName: 'Ace-Queen Offsuit',
    handBCards: 'Ad,Qc',
    winA: 55.54,
    winB: 44.17,
    tie: 0.29,
    equityA: 55.68,
    equityB: 44.32,
    title: '88 Vs AQo Poker Odds And Equity',
    h1: '88 Vs AQo Poker Odds And Preflop Equity',
    description:
      'Exact 88 Vs AQo Preflop Odds: Pocket Eights Leads Ace-Queen Offsuit {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), Covering MTT Flip And Cash 3-Bet Math.',
    flopHitNotes: [
      'Pocket Eights Holds A Clear {eqA}% To {eqB}% Advantage Over Ace-Queen Offsuit Because AQo Lacks Suited Flush Equity.',
      'Even When A King Or Jack Flops Without An Ace Or Queen, Pocket Eights Holds {f.kjEq|1}% Equity Against AQo Six Overcard Outs.',
      'AQo Needs To Pair An Ace Or Queen Or Make A Broadway Straight To Overtake Pocket Eights.',
    ],
    strategicTakeaways: [
      'In Mid-Stack MTTs (18BB To 35BB), Pocket Eights Enjoys A Comfortable {eqA|0}/{eqB|0} Edge Over Offsuit Big Aces Like AQo.',
      'In Deep Cash Games, Pocket Eights Must Balance Calling Flop C-Bets On Safe Textures Because AQo Frequently Fires High-Frequency Small Range C-Bets.',
      'AQo Performs Better As The Preflop Aggressor With Fold Equity Than As A Cold Caller Against Middle-Pair Shoves.',
    ],
    relatedSlugs: ['88-vs-aqs', '88-vs-ako', '99-vs-aqo', 'tt-vs-aqo'],
    facts: {
      kjEq: { kind: 'eqGiven', event: { all: [{ ranks: 'KJ' }, { ranks: 'AQ', max: 0 }] }, value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of 88 Vs AQo Preflop?',
        answer:
          'Pocket Eights Wins {winA}% Of Runouts, Ace-Queen Offsuit Wins {winB}%, And {tie}% Split, Giving 88 {eqA}% Equity Against {eqB}% For AQo.',
      },
      {
        question: 'Is Pocket Eights A Favorite Over Ace-Queen Offsuit?',
        answer:
          'Yes. Pocket Eights Leads By {diff(eqA,eqB)} Percentage Points ({eqA}% Vs {eqB}%) Preflop Against Unsuited Ace-Queen.',
      },
      {
        question: 'How Does AQo Compare To AQs Against Pocket Eights?',
        answer:
          'Ace-Queen Suited Adds {diff(tools:88-vs-aqs.eqB,eqB)} Points Of Flush Equity, Closing The Gap Against Pocket Eights To {tools:88-vs-aqs.eqA|1}/{tools:88-vs-aqs.eqB|1}.',
      },
    ],
  },
  {
    slug: '88-vs-kqs',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Coin Flip Matchup',
    handA: '88',
    handAName: 'Pocket Eights',
    handACards: '8s,8h',
    handB: 'KQs',
    handBName: 'King-Queen Suited',
    handBCards: 'Kd,Qd',
    winA: 50.92,
    winB: 48.69,
    tie: 0.39,
    equityA: 51.11,
    equityB: 48.89,
    title: '88 Vs KQs Poker Odds And Equity',
    h1: '88 Vs KQs Poker Odds And Preflop Equity',
    description:
      'Exact 88 Vs KQs Preflop Odds: Pocket Eights Barely Leads King-Queen Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), A True Poker Coin Flip.',
    flopHitNotes: [
      '88 Vs KQs Is One Of The Truest Coin Flips In Texas Holdem At {eqA}% Versus {eqB}% With Unblocked Suits.',
      'King-Queen Suited Combines Two Live Overcards, Unblocked Flush Potential, And Two-Way Broadway Connectivity (A-K-Q-J-T And K-Q-J-T-9).',
      'Across Flops With No King, Queen, Or Diamond, Pocket Eights Holds {f.lowEq|1}% Equity.',
    ],
    strategicTakeaways: [
      'Because KQs Retains {eqB}% Raw Equity Against Middle Pairs Like 88, KQs Is An Elite 3-Betting And Calling Hand Across Every Stack Depth.',
      'In Short-Stack Tournaments, Getting KQs All-In With Dead Money Against Middle Pairs Is Heavily +EV Due To Nearly Equal Raw Equity.',
      'When Pocket Eights Shares A Suit With KQs (8d 8h Against Kd Qd), 88 Moves From {eqA}% To {f.dBlock}%.',
    ],
    relatedSlugs: ['tt-vs-kqs', '88-vs-aqs', '88-vs-aks', 'kqs-vs-jj'],
    facts: {
      lowEq: { kind: 'eqGiven', event: { all: [{ ranks: 'KQ', max: 0 }, { suitOf: 'B', max: 0 }] }, value: 'eqA' },
      dBlock: { kind: 'cards', a: '8d,8h', b: 'Kd,Qd', value: 'eqA' },
      vs66: { kind: 'cards', a: '6s,6h', b: 'Kd,Qd', value: 'eqB' },
    },
    faqs: [
      {
        question: 'What Are The Preflop Odds Of 88 Vs KQs?',
        answer:
          'With Unblocked Suits (8s 8h Vs Kd Qd), Pocket Eights Wins {winA}%, King-Queen Suited Wins {winB}%, And {tie}% Tie, Yielding {eqA}% Vs {eqB}%.',
      },
      {
        question: 'Why Does KQs Have {eqB}% Equity Against Pocket Eights?',
        answer:
          'King-Queen Suited Adds Double Straight Connectivity (Both Ace-High And King-High Straights) On Top Of Six Overcard Outs And Flush Potential.',
      },
      {
        question: 'Can KQs Actually Become A Favorite Over Lower Pocket Pairs?',
        answer:
          'Yes. Against Small Pairs Like 66 Or 55 With Unblocked Suits, KQs Holds {f.vs66}% Against 6s 6h Because Higher Counterfeiting Pairs Help KQs.',
      },
    ],
  },
  {
    slug: '77-vs-ako',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Coin Flip Matchup',
    handA: '77',
    handAName: 'Pocket Sevens',
    handACards: '7s,7h',
    handB: 'AKo',
    handBName: 'Ace-King Offsuit',
    handBCards: 'Ad,Kc',
    winA: 55.25,
    winB: 44.47,
    tie: 0.28,
    equityA: 55.39,
    equityB: 44.61,
    title: '77 Vs AKo Poker Odds And Equity',
    h1: '77 Vs AKo Poker Odds And Preflop Equity',
    description:
      'Exact 77 Vs AKo Preflop Odds: Pocket Sevens Leads Ace-King Offsuit {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), A Staple Tournament All-In Race.',
    flopHitNotes: [
      'Pocket Sevens Holds A Solid {eqA}% To {eqB}% Preflop Advantage Over Unsuited Ace-King.',
      'Even On Double-Paired High Boards Like Q-Q-J-J-4, AKo Can Counterfeit Pocket Sevens With Its Ace Kicker, Explaining Why 77 Trails JJ Slightly Against AKo.',
      'Ace-King Offsuit Pairs An Ace Or King On {f.akFlop|1}% Of Flops And Then Holds {f.afterAK|1}% Equity Against 77.',
    ],
    strategicTakeaways: [
      'In 15BB To 30BB Tournament Spots, 77 Vs AKo Is A Classic Race Where Fold Equity Usually Favors Whoever Shoves First.',
      'At 100BB Cash Depth, Pocket Sevens Plays Cleanly As A Set-Mining Call In Position Rather Than 4-Betting Into Ranges Heavy With Larger Pairs.',
      'Postflop On Low Textures Like 9-5-2, Pocket Sevens Should Usually Call C-Bets From AKo Rather Than Raising And Isolating Stronger Overpairs.',
    ],
    relatedSlugs: ['77-vs-aks', '88-vs-ako', '66-vs-ako', '55-vs-ako'],
    facts: {
      akFlop: { kind: 'freq', street: 'flop', event: { ranks: 'AK' } },
      afterAK: { kind: 'eqGiven', event: { ranks: 'AK' }, value: 'eqB' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of 77 Vs AKo Preflop?',
        answer:
          'Pocket Sevens Wins {winA}% Of All Boards, Ace-King Offsuit Wins {winB}%, And {tie}% Tie, Producing {eqA}% Equity For 77 Versus {eqB}% For AKo.',
      },
      {
        question: 'Why Does 77 Have Slightly Less Equity Against AKo Than JJ Does?',
        answer:
          'Pocket Sevens Can Be Counterfeited By Double-Paired Boards Higher Than Sevens (Like T-T-8-8), Giving AKo {diff(eqB,tools:jj-vs-ako.eqB)} Points More Equity Than Against JJ ({tools:jj-vs-ako.eqB}%).',
      },
      {
        question: 'Is 77 A Favorite Over Both AKo And AKs?',
        answer:
          'Yes. Pocket Sevens Leads AKo {eqA}% To {eqB}% And Narrowly Leads Unblocked AKs {tools:77-vs-aks.eqA}% To {tools:77-vs-aks.eqB}%.',
      },
    ],
  },
  {
    slug: '77-vs-aqs',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Coin Flip Matchup',
    handA: '77',
    handAName: 'Pocket Sevens',
    handACards: '7s,7h',
    handB: 'AQs',
    handBName: 'Ace-Queen Suited',
    handBCards: 'Ad,Qd',
    winA: 51.53,
    winB: 48.11,
    tie: 0.36,
    equityA: 51.71,
    equityB: 48.29,
    title: '77 Vs AQs Poker Odds And Equity',
    h1: '77 Vs AQs Poker Odds And Preflop Equity',
    description:
      'Exact 77 Vs AQs Preflop Odds: Pocket Sevens Edges Ace-Queen Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Counterfeit And Flop Strategy.',
    flopHitNotes: [
      'Pocket Sevens Holds A Slim {eqA}% To {eqB}% Coin-Flip Lead Over Unblocked Ace-Queen Suited.',
      'Any Double-Paired Board Above Sevens (Like J-J-9-9-3) Counterfeits Pocket Sevens And Hands The Pot To AQs Ace Kicker.',
      'AQs Combines Six Live Overcard Outs With Flush And Broadway Straight Potential Across All Five Streets.',
    ],
    strategicTakeaways: [
      'Because 77 Vs AQs Is Essentially A {eqA|0}/{eqB|0} Flip, Tournament Antes And Fold Equity Determine Who Profited Most Preflop.',
      'At Deep Cash Stacks, AQs Has Far Better Playability And Realizes Equity Across Multiple Streets Compared To Out-Of-Position 77.',
      'Pocket Sevens Prefers Keeping Pots Medium On Low Flops And Extracting Max Value Only When Flopping A Concealed Set.',
    ],
    relatedSlugs: ['77-vs-ajs', '88-vs-aqs', '66-vs-aqs', '99-vs-aqs'],
    faqs: [
      {
        question: 'What Are The Preflop Odds Of 77 Vs AQs?',
        answer:
          'Pocket Sevens Wins {winA}% Of Boards, Ace-Queen Suited Wins {winB}%, And {tie}% Split, Giving 77 {eqA}% Equity Against {eqB}% For AQs.',
      },
      {
        question: 'How Often Does AQs Counterfeit Pocket Sevens?',
        answer:
          'Double-Paired Boards Higher Than Sevens Occasionally Counterfeit Pocket Sevens, Narrowing Pocket Sevens Lead Compared To Higher Pairs.',
      },
      {
        question: 'Which Hand Realizes More Equity Postflop At 100BB Stacks?',
        answer:
          'Ace-Queen Suited Typically Realizes Higher Postflop Equity Because It Can Barrel Overcards, Flush Draws, And Nut Broadway Outs.',
      },
    ],
  },
  {
    slug: '66-vs-aqs',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Coin Flip Matchup',
    handA: '66',
    handAName: 'Pocket Sixes',
    handACards: '6s,6h',
    handB: 'AQs',
    handBName: 'Ace-Queen Suited',
    handBCards: 'Ad,Qd',
    winA: 51.62,
    winB: 48.03,
    tie: 0.36,
    equityA: 51.79,
    equityB: 48.21,
    title: '66 Vs AQs Poker Odds And Equity',
    h1: '66 Vs AQs Poker Odds And Preflop Equity',
    description:
      'Exact 66 Vs AQs Preflop Odds: Pocket Sixes Barely Leads Ace-Queen Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), Ideal For MTT Shove Analysis.',
    flopHitNotes: [
      'Unblocked 66 Vs AQs Runs Almost Identically To 77 Vs AQs At {eqA}% Versus {eqB}% Equity.',
      'Sixes Can Be Counterfeited By Any Double-Paired Board Of Sevens Or Higher, While Still Leading Every Unpaired Low Runout.',
      'When Pocket Sixes Flops A Set Or Better ({f.sixFlop}% Of Flops), AQs Drops To {f.afterSet|1}% Equity, Needing Runner-Runner Broadway Or A Backdoor Flush.',
    ],
    strategicTakeaways: [
      'In 15BB To 25BB MTT Spots, Pocket Sixes Is A Standard Open-Shove From Middle And Late Position, Regularly Racing Against Calling Hands Like AQs.',
      'In 100BB Cash Games, Avoid Turning 66 Into A High-Frequency 3-Bet Because Calling In Position Captures Strong Set-Mining Implied Odds.',
      'AQs Should Apply Turn Pressure On Overcard And Flush-Draw Cards Where Pocket Sixes Struggles To Continue.',
    ],
    relatedSlugs: ['77-vs-aqs', '66-vs-aks', '66-vs-ako', '66-vs-55'],
    facts: {
      sixFlop: { kind: 'freq', street: 'flop', event: { ranks: '6' } },
      afterSet: { kind: 'eqGiven', event: { ranks: '6' }, value: 'eqB' },
      dBlock: { kind: 'cards', a: '6d,6h', b: 'Ad,Qd', value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of 66 Vs AQs Preflop?',
        answer:
          'Pocket Sixes Wins {winA}% Of Boards, Ace-Queen Suited Wins {winB}%, And {tie}% Tie, Producing {eqA}% Equity For 66 Against {eqB}% For AQs.',
      },
      {
        question: 'Does Pocket Sixes Still Beat Ace-Queen Suited Preflop?',
        answer:
          'Yes, Narrowly. Pocket Sixes Holds A {diff(eqA,eqB)} Percentage Point Lead ({eqA}% Vs {eqB}%) Before The Flop.',
      },
      {
        question: 'What Happens When 66 Shares A Suit With AQs?',
        answer:
          'Holding One Diamond In 66 Cuts AQs Flush Outs, Moving Pocket Sixes From {eqA}% To {f.dBlock}% Equity (6d 6h).',
      },
    ],
  },
  {
    slug: '55-vs-ako',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Coin Flip Matchup',
    handA: '55',
    handAName: 'Pocket Fives',
    handACards: '5s,5h',
    handB: 'AKo',
    handBName: 'Ace-King Offsuit',
    handBCards: 'Ad,Kc',
    winA: 54.82,
    winB: 44.79,
    tie: 0.38,
    equityA: 55.01,
    equityB: 44.99,
    title: '55 Vs AKo Poker Odds And Equity',
    h1: '55 Vs AKo Poker Odds And Preflop Equity',
    description:
      'Exact 55 Vs AKo Preflop Odds: Pocket Fives Leads Ace-King Offsuit {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), Explaining Wheel Blockers And Flips.',
    flopHitNotes: [
      'Pocket Fives Leads Ace-King Offsuit {eqA}% To {eqB}% Even Though Double-Paired Boards Above Fives Counterfeit 55.',
      'Holding Two Fives Blocks AKo Wheel Straight Outs (A-2-3-4-5), Helping 55 Retain {eqA}% Equity.',
      'When AKo Misses The Flop Completely ({f.missAK|1}% Of Flops), Pocket Fives Holds {f.missEq|1}% Equity.',
    ],
    strategicTakeaways: [
      'In Short-Stack Tournament Play Under 20BB, Pocket Fives Is A Profitable Open-Jam That Flip-Leads Offsuit Big Slick {eqA|0}/{eqB|0}.',
      'At Deep Cash Stacks, Pocket Fives Must Fold To Heavy Multi-Street Overcard Barrels Unless It Flops A Set Or Straight Draw.',
      'AKo Gains Significant Value By 3-Betting Preflop To Realize All Five Community Cards Or Win The Pot Immediately.',
    ],
    relatedSlugs: ['55-vs-aks', '44-vs-ako', '66-vs-ako', '77-vs-ako'],
    facts: {
      missAK: { kind: 'freq', street: 'flop', event: { ranks: 'AK', max: 0 } },
      missEq: { kind: 'eqGiven', event: { ranks: 'AK', max: 0 }, value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Preflop Odds Of 55 Vs AKo?',
        answer:
          'Pocket Fives Wins {winA}% Of Runouts, Ace-King Offsuit Wins {winB}%, And {tie}% Split, Giving 55 {eqA}% Equity Against {eqB}% For AKo.',
      },
      {
        question: 'Is 55 A Bigger Favorite Over AKo Than 22 Is?',
        answer:
          'Yes, By {diff(eqA,tools:ako-vs-22.eqB)} Points ({eqA}% Against {tools:ako-vs-22.eqB}%), Because Pocket Fives Suffers Fewer Counterfeiting Double-Paired Boards Than Pocket Deuces And Blocks Wheel Straights.',
      },
      {
        question: 'Should Pocket Fives Call A 3-Bet From AKo At 100BB?',
        answer:
          'Calling Small In-Position 3-Bets Deep-Stacked Is Fine For Set Mining, While Facing Large Out-Of-Position 3-Bets Often Favors Folding 55.',
      },
    ],
  },
  {
    slug: 'aks-vs-kqo',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Dominated Matchup',
    handA: 'AKs',
    handAName: 'Ace-King Suited',
    handACards: 'As,Ks',
    handB: 'KQo',
    handBName: 'King-Queen Offsuit',
    handBCards: 'Kd,Qc',
    winA: 75.15,
    winB: 23.73,
    tie: 1.12,
    equityA: 75.71,
    equityB: 24.29,
    title: 'AKs Vs KQo Poker Odds And Equity',
    h1: 'AKs Vs KQo Poker Odds And Preflop Equity',
    description:
      'Exact AKs Vs KQo Preflop Odds: Ace-King Suited Dominates King-Queen Offsuit {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), A Classic King-High Cooler.',
    flopHitNotes: [
      'Ace-King Suited Crushes King-Queen Offsuit By {ratio(eqA,eqB)}-To-1 ({eqA}% Vs {eqB}%) By Combining Domination With Suited Flush Equity.',
      'On A K-7-2 Flop (Kh 7c 2d), KQo Is Drawing Thin To Three Queens ({f.k72|1}% Equity) While Facing Massive Reverse Implied Odds.',
      'Even When KQo Spikes A Queen, Ace-King Suited Still Holds Three Live Aces Plus Spade Flush And Broadway Straight Outs.',
    ],
    strategicTakeaways: [
      'King-Queen Offsuit Must Tread Carefully Facing Tight Early-Position Opens And 3-Bets Where AKs And AKo Dominate Top Pair Kings.',
      'AKs Extracts Tremendous Three-Street Value From KQo On Dry King-High Boards (K-8-3, K-7-2) Across Both Cash And Tournaments.',
      'At 20BB Tournament Depth, KQo Often Folds To Tight Early-Position 3-Bet Jams Because Running Into AKs Drops Equity To {eqB}%.',
    ],
    relatedSlugs: ['aks-vs-kqs', 'ako-vs-kqo', 'aks-vs-aqo', 'aks-vs-ajs'],
    facts: {
      k72: { kind: 'board', board: 'Kh,7c,2d', value: 'eqB' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of AKs Vs KQo Preflop?',
        answer:
          'Ace-King Suited Wins {winA}% Of Runouts, King-Queen Offsuit Wins {winB}%, And {tie}% Tie, Yielding {eqA}% Equity For AKs Versus {eqB}% For KQo.',
      },
      {
        question: 'Why Is KQo A Worse Underdog Against AKs Than Against AKo?',
        answer:
          'AKs Adds Suited Flush Equity Over AKo, Pushing Domination Up From {tools:ako-vs-kqo.eqA}% (AKo) To {eqA}% Against Unsuited KQo.',
      },
      {
        question: 'How Should KQo Play Facing A 3-Bet At 100BB?',
        answer:
          'Flat-Call Selectively In Position Against Wide Late-Position 3-Bettors, And Fold Frequently Against Tight Early-Position 3-Bet Ranges.',
      },
    ],
  },
  {
    slug: 'aks-vs-ajs',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Dominated Matchup',
    handA: 'AKs',
    handAName: 'Ace-King Suited',
    handACards: 'As,Ks',
    handB: 'AJs',
    handBName: 'Ace-Jack Suited',
    handBCards: 'Ad,Jd',
    winA: 68.9,
    winB: 26.88,
    tie: 4.22,
    equityA: 71.01,
    equityB: 28.99,
    title: 'AKs Vs AJs Poker Odds And Equity',
    h1: 'AKs Vs AJs Poker Odds And Preflop Equity',
    description:
      'Exact AKs Vs AJs Preflop Odds: Ace-King Suited Leads Ace-Jack Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), Covering Ace-High Kicker Domination.',
    flopHitNotes: [
      'Unblocked Ace-King Suited Dominates Ace-Jack Suited {eqA}% To {eqB}% With A {tie}% Split-Pot Rate On Double-Paired And Ace-High Chop Boards.',
      'When An Ace Flops Without A King Or Jack, AJs Is Drawing To Just Three Jacks Or A Backdoor Flush ({f.aceEq|1}% Equity) While Feeling Committed In 3-Bet Pots.',
      'AJs Retains {eqB}% Overall Equity Because Its Separate Diamond Flush Suit And Jack Straight Combinations Remain Live.',
    ],
    strategicTakeaways: [
      'AKs Generates Huge Winrate On Ace-High Flops Against Calling Ranges Filled With Dominated Suited Aces Like AJs, ATs, And AQs.',
      'When Holding AJs In A 3-Bet Pot On A-9-4 Rainbow, Avoid Raising Top Pair And Instead Play A Controlled Check-Call Bluff-Catching Line.',
      'The Two Hands Can Never Share A Suit, Because Each Holds The Ace Of Its Own Suit, And AKs Holds {eqA}% Via Kicker Supremacy.',
    ],
    relatedSlugs: ['aks-vs-aqs', 'aks-vs-aqo', 'aqs-vs-ajs', 'aqo-vs-ajo'],
    facts: {
      aceEq: { kind: 'eqGiven', event: { all: [{ ranks: 'A' }, { ranks: 'KJ', max: 0 }] }, value: 'eqB' },
    },
    faqs: [
      {
        question: 'What Are The Preflop Odds Of AKs Vs AJs?',
        answer:
          'With Separate Suits (As Ks Vs Ad Jd), Ace-King Suited Wins {winA}%, Ace-Jack Suited Wins {winB}%, And {tie}% Split ({eqA}% Vs {eqB}%).',
      },
      {
        question: 'Why Do AKs And AJs Split The Pot {tie}% Of The Time?',
        answer:
          'Any Board With Two Pairs Higher Than Jack Or A Five-Card Straight/Flush Forces Both Ace-High Hands To Chop The Pot.',
      },
      {
        question: 'Should AJs Stack Off Preflop At 100BB Against A 4-Bet?',
        answer:
          'No. Facing Tight 4-Bet Ranges Dominated By AA, KK, QQ, And AK, AJs Is Usually A Disciplined Fold Or Rare Deep-Stack Call In Position.',
      },
    ],
  },
  {
    slug: 'aqs-vs-ajs',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Dominated Matchup',
    handA: 'AQs',
    handAName: 'Ace-Queen Suited',
    handACards: 'As,Qs',
    handB: 'AJs',
    handBName: 'Ace-Jack Suited',
    handBCards: 'Ad,Jd',
    winA: 68.17,
    winB: 26.54,
    tie: 5.29,
    equityA: 70.81,
    equityB: 29.19,
    title: 'AQs Vs AJs Poker Odds And Equity',
    h1: 'AQs Vs AJs Poker Odds And Preflop Equity',
    description:
      'Exact AQs Vs AJs Preflop Odds: Ace-Queen Suited Dominates Ace-Jack Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), Key For 3-Bet Pot Coolers.',
    flopHitNotes: [
      'AQs Leads AJs {eqA}% To {eqB}% While Generating A {tie}% Split-Pot Rate Whenever A King-Paired Or High-Card Counterfeit Board Runs Out.',
      'On Ace-High Flops Like A-8-3 Rainbow, AQs Dominates AJs Outright And Can Safely Extract Two To Three Streets Of Value.',
      'AJs Relies On Spiking One Of Three Live Jacks (At Least One Jack By The River {f.jackRiver|1}% Of The Time) Or Completing A Diamond Flush To Overtake AQs.',
    ],
    strategicTakeaways: [
      'AQs Vs AJs Is One Of The Biggest Winrate Drivers In 6-Max Cash Games When Button 3-Bets Cutoff Or Big Blind Defends Against Late Opens.',
      'Avoid Over-Playing AJs For Three Streets Of Value In Deep 3-Bet Pots When Ace-Queen And Ace-King Sit Squarely In Villain Calling Ranges.',
      'In Mid-Stack Tournaments (20BB To 35BB), AQs Prints EV Re-Shoving Over Wide Opens That Call Off With AJs And ATs.',
    ],
    relatedSlugs: ['aks-vs-ajs', 'aqo-vs-ajo', 'aqs-vs-kqs', 'aqs-vs-qjs'],
    facts: {
      jackRiver: { kind: 'freq', street: 'river', event: { ranks: 'J' } },
    },
    faqs: [
      {
        question: 'What Are The Odds Of AQs Vs AJs Preflop?',
        answer:
          'Ace-Queen Suited Wins {winA}% Of Boards, Ace-Jack Suited Wins {winB}%, And {tie}% Split, Producing {eqA}% Equity For AQs Versus {eqB}% For AJs.',
      },
      {
        question: 'Why Is The Split-Pot Rate Higher In AQs Vs AJs Than In AKs Vs AJs?',
        answer:
          'Because Neither Hand Holds A King, Any King-High Paired Or Four-Card Board Plays The King Kicker For Both Aces, Pushing Ties Up To {tie}%.',
      },
      {
        question: 'How Should AJs Play On An Ace-High Flop Against A 3-Bettor?',
        answer:
          'Check-Call Medium Bets And Avoid Raising, Because Raising Folds Out Worse Bluffs While Getting Called Or Jammed On By AQs And AK.',
      },
    ],
  },
  {
    slug: 'aqo-vs-ajo',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Dominated Matchup',
    handA: 'AQo',
    handAName: 'Ace-Queen Offsuit',
    handACards: 'As,Qh',
    handB: 'AJo',
    handBName: 'Ace-Jack Offsuit',
    handBCards: 'Ad,Jc',
    winA: 70.69,
    winB: 23.62,
    tie: 5.69,
    equityA: 73.53,
    equityB: 26.47,
    title: 'AQo Vs AJo Poker Odds And Equity',
    h1: 'AQo Vs AJo Poker Odds And Preflop Equity',
    description:
      'Exact AQo Vs AJo Preflop Odds: Ace-Queen Offsuit Crushes Ace-Jack Offsuit {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), A Live Cash And MTT Cooler.',
    flopHitNotes: [
      'Without Suited Flush Escape Hatches, Ace-Jack Offsuit Drops To Just {eqB}% Equity Against Ace-Queen Offsuit ({eqA}%).',
      'About 1 In Every {inv(tie)|0} Runouts ({tie}%) Ends In A Split Pot On Double-Paired Or King-Kicker Boards.',
      'When An Ace Flops Without A Jack, AJo Has Only Three Clean Jack Outs ({f.aceEq|1}% Equity When No Queen Or Jack Comes With The Ace) And Suffers Severe Reverse Implied Odds.',
    ],
    strategicTakeaways: [
      'Live Low-Stakes Cash Players Frequently Over-Call 3-Bets Out Of Position With AJo, Giving AQo Huge Value On Ace-High Flops.',
      'In Tournaments At 15BB To 25BB, AQo Is A Dominant Re-Jam Against Cutoff And Button Opens Containing AJo, ATo, And KQo.',
      'When Holding AJo Facing Strong Multi-Street Aggression On An Ace-High Board, Discipline Saves Full Buy-Ins Against AQo And AK.',
    ],
    relatedSlugs: ['aqs-vs-ajs', 'ako-vs-aqo', 'aks-vs-aqo', 'ajs-vs-kqo'],
    facts: {
      aceEq: { kind: 'eqGiven', event: { all: [{ ranks: 'A' }, { ranks: 'QJ', max: 0 }] }, value: 'eqB' },
    },
    faqs: [
      {
        question: 'What Are The Preflop Odds Of AQo Vs AJo?',
        answer:
          'Ace-Queen Offsuit Wins {winA}% Of Boards, Ace-Jack Offsuit Wins {winB}%, And {tie}% Tie, Giving AQo {eqA}% Equity Against {eqB}% For AJo.',
      },
      {
        question: 'Why Does AJo Perform Worse Against AQo Than AJs Does Against AQs?',
        answer:
          'Without A Dedicated Flush Suit, AJo Loses {diff(tools:aqs-vs-ajs.eqB,eqB)} Points Of Equity Compared To AJs, Dropping From {tools:aqs-vs-ajs.eqB}% Down To {eqB}%.',
      },
      {
        question: 'Is Ace-Jack Offsuit A Fold Against Tight Early-Position Opens?',
        answer:
          'In 9-Max Live Cash Games At 100BB, Folding AJo Out Of Position Against Tight UTG Opens Prevents Costly Dominated Ace-High Coolers.',
      },
    ],
  },
  {
    slug: 'aqs-vs-qjs',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Dominated Matchup',
    handA: 'AQs',
    handAName: 'Ace-Queen Suited',
    handACards: 'As,Qs',
    handB: 'QJs',
    handBName: 'Queen-Jack Suited',
    handBCards: 'Qd,Jd',
    winA: 69.25,
    winB: 29.31,
    tie: 1.44,
    equityA: 69.97,
    equityB: 30.03,
    title: 'AQs Vs QJs Poker Odds And Equity',
    h1: 'AQs Vs QJs Poker Odds And Preflop Equity',
    description:
      'Exact AQs Vs QJs Preflop Odds: Ace-Queen Suited Leads Queen-Jack Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Queen-High Cooler Strategy.',
    flopHitNotes: [
      'Ace-Queen Suited Commands A {eqA|0}/{eqB|0} Preflop Lead Over Unblocked Queen-Jack Suited ({eqA}% Vs {eqB}%) By Dominating Every Queen-High Flop.',
      'Queen-Jack Suited Retains {eqB}% Equity Thanks To Its Live Diamond Flush Suit And Connected Straight Draws (K-T-9, T-9-8).',
      'On A Q-7-2 Rainbow Flop (Qh 7c 2s), QJs Is Drawing To Just Three Live Jacks ({f.q72|1}% Equity) While Facing Heavy Value Bets From AQs.',
    ],
    strategicTakeaways: [
      'AQs Is A Mandatory 3-Bet For Value Across All Positions Specifically To Punish Dominated Suited Broadways Like QJs And KQs.',
      'QJs Plays Best In Position At 100BB Where It Can Realize Straight And Flush Draws While Controlling Pot Size With Top Pair Weak Kicker.',
      'Never Stack Off Lightly With One-Pair Queens Using QJs In Deep 3-Bet Pots Facing Tight Ranges Anchored By AQs, KQs, And Overpairs.',
    ],
    relatedSlugs: ['aqs-vs-kqs', 'aqs-vs-kjs', 'kqs-vs-qjs', 'qjs-vs-tt'],
    facts: {
      q72: { kind: 'board', board: 'Qh,7c,2s', value: 'eqB' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of AQs Vs QJs Preflop?',
        answer:
          'With Separate Suits (As Qs Vs Qd Jd), Ace-Queen Suited Wins {winA}%, Queen-Jack Suited Wins {winB}%, And {tie}% Split ({eqA}% Vs {eqB}%).',
      },
      {
        question: 'Why Does QJs Hold {eqB}% Equity Even When Dominated By AQs?',
        answer:
          'QJs Combines Three Clean Jack Outs, A Live Flush Suit, And Two-Way Straight Connectivity That AQs Does Not Block.',
      },
      {
        question: 'How Should QJs Play On A Q-8-3 Flop Against A 3-Bettor?',
        answer:
          'Call Down Selectively As A Bluff-Catcher Rather Than Raising, Keeping Villain Bluffs In While Limiting Damage Against AQs, AA, And KK.',
      },
    ],
  },
  {
    slug: 'kqs-vs-kjs',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Dominated Matchup',
    handA: 'KQs',
    handAName: 'King-Queen Suited',
    handACards: 'Ks,Qs',
    handB: 'KJs',
    handBName: 'King-Jack Suited',
    handBCards: 'Kd,Jd',
    winA: 68.28,
    winB: 26.57,
    tie: 5.15,
    equityA: 70.85,
    equityB: 29.15,
    title: 'KQs Vs KJs Poker Odds And Equity',
    h1: 'KQs Vs KJs Poker Odds And Preflop Equity',
    description:
      'Exact KQs Vs KJs Preflop Odds: King-Queen Suited Dominates King-Jack Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), A Classic King-High Cooler.',
    flopHitNotes: [
      'King-Queen Suited Holds A {eqA}% To {eqB}% Lead Over Unblocked King-Jack Suited With A {tie}% Split-Pot Rate On Ace-Paired And High Boards.',
      'On A Dry King-High Flop (Kh 7c 2s), KJs Is Dominated And Drawing To Only Three Clean Jacks ({f.k72|1}% Equity).',
      'KJs Preserves Nearly {eqB|1}% Preflop Equity Via Its Live Diamond Flush Suit And Jack-High Straight Outs.',
    ],
    strategicTakeaways: [
      'KQs Extracts Consistent Multi-Street Value On King-High Flops Against Loose Calling Ranges Containing KJs, KTs, And K9s.',
      'With KJs In 3-Bet Pots On K-8-3 Rainbow, Check-Call Controlled Sizes Rather Than Building A Massive Pot Against Stronger Kings.',
      'In Late-Position 6-Max Cash Battles, Both KQs And KJs Play Profitably As 3-Bets And In-Position Calls Depending On Opponent Tightness.',
    ],
    relatedSlugs: ['kqs-vs-qjs', 'kjs-vs-qts', 'aqs-vs-kqs', 'aqs-vs-kjs'],
    facts: {
      k72: { kind: 'board', board: 'Kh,7c,2s', value: 'eqB' },
    },
    faqs: [
      {
        question: 'What Are The Exact Odds Of KQs Vs KJs Preflop?',
        answer:
          'With Separate Suits (Ks Qs Vs Kd Jd), King-Queen Suited Wins {winA}%, King-Jack Suited Wins {winB}%, And {tie}% Split ({eqA}% Vs {eqB}%).',
      },
      {
        question: 'Why Do KQs And KJs Chop {tie}% Of All Runouts?',
        answer:
          'Any Board Containing An Ace-Paired Texture Or Double Pair Higher Than Jack Forces Both King-High Hands To Play The Board And Split.',
      },
      {
        question: 'Is KJs Profitable To Defend Against A Cutoff Or Button Open?',
        answer:
          'Yes. KJs Realizes Strong Equity Against Wide Opening Ranges, Though It Must Respect Heavy Multi-Street Value Lines On King-High Boards.',
      },
    ],
  },
  {
    slug: 'kqo-vs-jts',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Broadway Vs Suited Connector',
    handA: 'KQo',
    handAName: 'King-Queen Offsuit',
    handACards: 'Ks,Qh',
    handB: 'JTs',
    handBName: 'Jack-Ten Suited',
    handBCards: 'Jd,10d',
    winA: 59.93,
    winB: 39.42,
    tie: 0.65,
    equityA: 60.25,
    equityB: 39.75,
    title: 'KQo Vs JTs Poker Odds And Equity',
    h1: 'KQo Vs JTs Poker Odds And Preflop Equity',
    description:
      'Exact KQo Vs JTs Preflop Odds: King-Queen Offsuit Leads Jack-Ten Suited {eqA}% To {eqB}% ({winA}% Win, {tie}% Tie), With Postflop Playability Notes.',
    flopHitNotes: [
      'Unblocked Jack-Ten Suited Pulls {eqB}% Equity Against Two Overcards KQo ({eqA}%) Thanks To Live Flush And Straight Connectivity.',
      'Whenever An Ace-King-Queen Or Q-J-T Texture Lands, Both Hands Collide In Action-Heavy Straight And Two-Pair Showdowns.',
      'On Low Two-Tone Connected Boards (9-8-3, T-7-4), JTs Regularly Flips Into A Big Favorite Over Unimproved KQo.',
    ],
    strategicTakeaways: [
      'At 100BB+ Effective Depth, JTs Frequently Outperforms KQo In Position Because Its Straight And Flush Draws Apply Relentless Multi-Street Pressure.',
      'At Short Tournament Stacks Under 20BB, KQo High-Card Strength Wins Clearly With A {eqA|0}/{eqB|0} All-In Edge Over JTs.',
      'KQo Should Bet Protectively On Mid-Card Rainbow Flops Where JTs Must Fold Or Float Thin Gutshots.',
    ],
    relatedSlugs: ['aks-vs-jts', 'ajs-vs-kqo', 'kqs-vs-qjs', 'jts-vs-qq'],
    faqs: [
      {
        question: 'What Are The Preflop Odds Of KQo Vs JTs?',
        answer:
          'King-Queen Offsuit Wins {winA}% Of Runouts, Jack-Ten Suited Wins {winB}%, And {tie}% Split, Giving KQo {eqA}% Equity Versus {eqB}% For JTs.',
      },
      {
        question: 'Why Does JTs Have {eqB}% Equity Against Two Higher Cards Like KQo?',
        answer:
          'JTs Holds Zero Card Overlap With KQo, A Live Flush Suit, And Maximum Connected Straight Windows (9-8-7, Q-9-8, K-9-8).',
      },
      {
        question: 'Which Hand Is Better Deep-Stacked In Position: KQo Or JTs?',
        answer:
          'In Deep 150BB+ Multi-Way Cash Pots, JTs Often Generates Higher Realized EV Because It Makes Nut Straights And Flushes Instead Of Dominated Top Pairs.',
      },
    ],
  },
  {
    slug: '76s-vs-aa',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Suited Connector Vs Big Hand',
    handA: '76s',
    handAName: 'Seven-Six Suited',
    handACards: '7d,6d',
    handB: 'AA',
    handBName: 'Pocket Aces',
    handBCards: 'As,Ah',
    winA: 22.87,
    winB: 76.81,
    tie: 0.32,
    equityA: 23.03,
    equityB: 76.97,
    title: '76s Vs AA Poker Odds And Equity',
    h1: '76s Vs AA Poker Odds And Preflop Equity',
    description:
      'Exact 76s Vs AA Preflop Odds: Seven-Six Suited Hits {eqA}% Equity Against Unblocked Pocket Aces ({eqB}%), The Strongest Non-Pair Hand Versus Aces.',
    flopHitNotes: [
      'Unblocked Seven-Six Suited (7d 6d Vs As Ah) Reaches {eqA}% Preflop Equity Against Pocket Aces, Surpassing Even Pocket Kings ({tools:aa-vs-kk.eqB}%) And Pocket Queens ({tools:aa-vs-qq.eqB}%).',
      '76s Unlocks Four Completely Unblocked Straight Combinations (T-9-8-7-6 Down To 7-6-5-4-3) Plus Full Live Diamond Flush Equity.',
      'On Wet Low Two-Tone Flops 76s Can Take Over: It Holds {f.b852|1}% On 8d 5d 2c And {f.b954|1}% On 9d 5c 4d Against Pocket Aces.',
    ],
    strategicTakeaways: [
      '76s Is A Staple Solver 3-Bet Bluff And Deep-Stack Call In Position Because It Retains {eqA}% Equity Even When Running Into Pocket Aces.',
      'Pocket Aces Must Stay Disciplined On Coordinated 9-8-5 Or 8-5-4 Runouts Where Suited Connectors Uncap Calling Ranges With Flopped Straights.',
      'Never Flat 76s Out Of Position Against Huge 3-Bets At Shallow 30BB Stacks Where Implied Odds Disappear.',
    ],
    relatedSlugs: ['65s-vs-qq', '54s-vs-aa', 't9s-vs-aa', '98s-vs-aa'],
    facts: {
      b852: { kind: 'board', board: '8d,5d,2c', value: 'eqA' },
      b954: { kind: 'board', board: '9d,5c,4d', value: 'eqA' },
      shared: { kind: 'cards', a: '7d,6d', b: 'As,Ad', value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Exact Preflop Odds Of 76s Vs AA?',
        answer:
          'With Unblocked Suits (7d 6d Vs As Ah), Seven-Six Suited Wins {winA}% Of Runouts, Pocket Aces Wins {winB}%, And {tie}% Split, Giving 76s {eqA}% Equity.',
      },
      {
        question: 'Is 76s Really Better Against Pocket Aces Than Pocket Kings Is?',
        answer:
          'Yes In Raw Heads-Up Equity With Unblocked Suits: 76s Holds {eqA}% Against AA Versus {tools:aa-vs-kk.eqB}% For KK Because 76s Makes Four Independent Straights And Flushes.',
      },
      {
        question: 'How Does Suit Overlap Affect 76s Vs AA Odds?',
        answer:
          'If Pocket Aces Shares The Same Suit As 76s (Such As As Ad Vs 7d 6d), 76s Equity Drops From {eqA}% To {f.shared}%.',
      },
    ],
  },
  {
    slug: '87s-vs-qq',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Suited Connector Vs Big Hand',
    handA: '87s',
    handAName: 'Eight-Seven Suited',
    handACards: '8d,7d',
    handB: 'QQ',
    handBName: 'Pocket Queens',
    handBCards: 'Qs,Qh',
    winA: 22.15,
    winB: 77.53,
    tie: 0.32,
    equityA: 22.31,
    equityB: 77.69,
    title: '87s Vs QQ Poker Odds And Equity',
    h1: '87s Vs QQ Poker Odds And Preflop Equity',
    description:
      'Exact 87s Vs QQ Preflop Odds: Eight-Seven Suited Holds {eqA}% Equity Against Unblocked Pocket Queens ({eqB}%), With Flop Check-Raise And Implied Odds.',
    flopHitNotes: [
      'Unblocked Eight-Seven Suited (8d 7d Vs Qs Qh) Holds {eqA}% Equity Against Pocket Queens, Trailing 65s Slightly Only Because Queens Blocks Q-J-T-9-8.',
      '87s Flops Two Pair Or Better Or A Four-Card Flush Draw {f.drawOrTwoPair|1}% Of The Time, Plus Many Straight Draws.',
      'On 9-6-X Two-Tone Flops, 87s Frequently Check-Raises Aggressively: On 9d 6d 2c It Holds {f.b962|1}% Against Overpair Queens.',
    ],
    strategicTakeaways: [
      '87s Excels In Deep 100BB+ Big Blind Defenses And Button Calls Because It Dominates Low-To-Middle Flop Textures Where Overpairs Struggle.',
      'Pocket Queens Should Mix Smaller C-Bets And Checks On Wet 9-6-5 Or T-9-6 Flops Where Defenders Hold Huge Nut Density.',
      'When Facing Large 4-Bets At Shallow Stacks, 87s Must Fold Because Realizing Draw Equity Requires Stack Depth.',
    ],
    relatedSlugs: ['87s-vs-kk', '65s-vs-qq', '76s-vs-aa', '98s-vs-kk'],
    facts: {
      drawOrTwoPair: { kind: 'freq', street: 'flop', event: { any: [{ suitOf: 'A', min: 2, max: 2 }, { made: 'A', atLeast: 'twoPair' }] } },
      b962: { kind: 'board', board: '9d,6d,2c', value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Preflop Odds Of 87s Vs QQ?',
        answer:
          'With Unblocked Suits (8d 7d Vs Qs Qh), Eight-Seven Suited Wins {winA}% Of Boards, Pocket Queens Wins {winB}%, And {tie}% Split ({eqA}% Vs {eqB}%).',
      },
      {
        question: 'Why Does 87s Have Slightly Less Equity Against QQ Than 65s Does?',
        answer:
          'Pocket Queens Directly Blocks The High End Of 87s Q-J-T-9-8 Straight Window, Trimming 87s To {eqA}% Compared To {tools:65s-vs-qq.eqA}% For 65s.',
      },
      {
        question: 'Is 87s A Profitable Big Blind Call Against A Button Raise?',
        answer:
          'Yes, As A Standard Play At 100BB Effective Stacks, With Mixed Check-Raises On Middle Connected Flops Where 87s Connects Strongly.',
      },
    ],
  },
  {
    slug: '98s-vs-kk',
    game: 'nlhe',
    gameLabel: "No-Limit Hold'em",
    category: 'Suited Connector Vs Big Hand',
    handA: '98s',
    handAName: 'Nine-Eight Suited',
    handACards: '9d,8d',
    handB: 'KK',
    handBName: 'Pocket Kings',
    handBCards: 'Ks,Kh',
    winA: 22.15,
    winB: 77.52,
    tie: 0.33,
    equityA: 22.31,
    equityB: 77.69,
    title: '98s Vs KK Poker Odds And Equity',
    h1: '98s Vs KK Poker Odds And Preflop Equity',
    description:
      'Exact 98s Vs KK Preflop Odds: Nine-Eight Suited Holds {eqA}% Equity Against Unblocked Pocket Kings ({eqB}%), With 3-Bet Bluff And Deep-Stack Strategy.',
    flopHitNotes: [
      'Unblocked Nine-Eight Suited (9d 8d Vs Ks Kh) Carries {eqA}% Preflop Equity Against Pocket Kings With Four Unblocked Straight Windows.',
      'Because Pocket Kings Does Not Block 98s Primary Straight Ranges (Q-J-T-9-8 Down To 9-8-7-6-5), 98s Retains Strong Playability On Middle Flops.',
      'On Dry High Rainbow Flops Pocket Kings Pulls Far Ahead: {f.a72|1}% On Ac 7h 2s And {f.k72|1}% On Kc 7h 2s.',
    ],
    strategicTakeaways: [
      '98s Is A Solver-Favorite 3-Bet Bluff And In-Position Flat At 100BB+ Because It Hits Disguised Nut Straights On J-T-7 And T-7-6 Boards.',
      'Pocket Kings Must Size Up Flop Protection Bets On Coordinated J-T-X And 7-6-X Two-Tone Boards To Deny Cheap Draw Realization.',
      'At Deep Cash Depths, 98s Earns Massive Implied Odds Whenever Pocket Kings Refuses To Fold An Overpair On Connected Runouts.',
    ],
    relatedSlugs: ['98s-vs-aa', '87s-vs-kk', '87s-vs-qq', '76s-vs-kk'],
    facts: {
      a72: { kind: 'board', board: 'Ac,7h,2s', value: 'eqB' },
      k72: { kind: 'board', board: 'Kc,7h,2s', value: 'eqB' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of 98s Vs KK Preflop?',
        answer:
          'With Unblocked Suits (9d 8d Vs Ks Kh), Nine-Eight Suited Wins {winA}% Of Boards, Pocket Kings Wins {winB}%, And {tie}% Split ({eqA}% Vs {eqB}%).',
      },
      {
        question: 'Why Does 98s Perform Well Against Pocket Kings Deep-Stacked?',
        answer:
          '98s Shares Zero Card Overlap With Pocket Kings, Carries Four Live Straight Windows Plus Flush Equity, And Disguises Two Pair And Straights.',
      },
      {
        question: 'Should Pocket Kings Always C-Bet Against 98s On T-7-6 Two-Tone?',
        answer:
          'Often Mixing Checks And Medium Bets Works Best Out Of Position Because The Defender Holds High Density Of Flopped Straights, Sets, And Combo Draws.',
      },
    ],
  },
  {
    slug: 'aajt-vs-kkqq-plo4',
    game: 'plo4',
    gameLabel: '4-Card Pot-Limit Omaha (PLO4)',
    category: 'Pot-Limit Omaha (PLO4)',
    handA: 'AAJTds',
    handAName: 'AAJT Double-Suited',
    handACards: 'As,Ah,Js,10h',
    handB: 'KKQQds',
    handBName: 'KKQQ Double-Suited',
    handBCards: 'Kd,Kc,Qd,Qc',
    winA: 60.63,
    winB: 39.37,
    tie: 0,
    equityA: 60.63,
    equityB: 39.37,
    title: 'AAJT Vs KKQQ PLO4 Odds And Equity',
    h1: 'AAJT Vs KKQQ PLO4 Odds And Preflop Equity',
    description:
      'Exact PLO4 AAJTds Vs KKQQds Preflop Odds: Double-Suited AAJT Leads Double-Paired KKQQds {eqA}% To {eqB}%, Highlighting Elite PLO4 Aces Vs Big Pairs.',
    flopHitNotes: [
      'AAJT Double-Suited Is Arguably The Single Best Connected Aces Hand In PLO4, Leading Double-Paired KKQQds {eqA}% To {eqB}% With Unblocked Suits.',
      'KKQQds Brings Two Live Pocket Pairs (A Set Or Better On {f.setFlop|1}% Of Flops) Plus Two Live Flush Suits, Keeping It At {eqB}% Even Against Elite Double-Suited Aces.',
      'AAJTds Blocks Both Jacks And Tens That KKQQds Needs For Broadway Straights While Retaining Both Nut Flush Draws.',
    ],
    strategicTakeaways: [
      'AAJTds Always 3-Bets And 4-Bets Preflop In PLO4 Because It Combines Nut Flush Draws, Broadway Straight Wraps, And Overpair Dominance.',
      'KKQQds Should Respect Tight 4-Bet Ranges At 150BB+ Depth And Consider Calling In Position Rather Than Getting All-In Against Uncapped AAxx.',
      'When AAJTds Shares Suits With KKQQds, Nut Flush Domination Moves AAJTds To {f.sameSuits}% Equity (Ad Ac Jd Tc).',
    ],
    relatedSlugs: ['aakk-vs-qqjj-plo4', 'aakk-vs-jt98-plo4', 'aa98-vs-kkqj-plo4', 'aakq-vs-jt98-plo4'],
    facts: {
      setFlop: { kind: 'freq', street: 'flop', event: { ranks: 'KQ' } },
      sameSuits: { kind: 'cards', a: 'Ad,Ac,Jd,10c', b: 'Kd,Kc,Qd,Qc', value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of AAJTds Vs KKQQds In PLO4?',
        answer:
          'With Unblocked Suits (As Ah Js 10h Vs Kd Kc Qd Qc), AAJT Double-Suited Holds {eqA}% Equity Against {eqB}% For KKQQ Double-Suited.',
      },
      {
        question: 'Why Is AAJTds Rated One Of The Strongest PLO4 Starting Hands?',
        answer:
          'AAJTds Combines Pocket Aces, Two Nut Flush Suits, And Broadway Straight Connectivity (J-T) That Crushes Both Pairs And Rundowns.',
      },
      {
        question: 'How Often Does KKQQds Flop A Set Against AAJTds?',
        answer:
          'Holding Two Live Pocket Pairs Gives KKQQds Four Set Outs, Flopping At Least One Set On {f.setFlop|1}% Of All Flops.',
      },
    ],
  },
  {
    slug: 'aakk-vs-9876-plo4',
    game: 'plo4',
    gameLabel: '4-Card Pot-Limit Omaha (PLO4)',
    category: 'Pot-Limit Omaha (PLO4)',
    handA: 'AAKKds',
    handAName: 'AAKK Double-Suited',
    handACards: 'As,Ah,Ks,Kh',
    handB: '9876ds',
    handBName: '9876 Double-Suited',
    handBCards: '9d,8c,7d,6c',
    winA: 60.06,
    winB: 39.94,
    tie: 0,
    equityA: 60.06,
    equityB: 39.94,
    title: 'AAKK Vs 9876 PLO4 Odds And Equity',
    h1: 'AAKK Vs 9876 PLO4 Odds And Preflop Equity',
    description:
      'Exact PLO4 AAKKds Vs 9876ds Preflop Odds: Double-Suited AAKK Leads Middle Rundown 9876ds {eqA}% To {eqB}%, Showing Zero-Overlap Rundown Equity.',
    flopHitNotes: [
      'Because 9876ds Shares Zero Ranks Or Suits With As Ah Ks Kh, The Middle Rundown Pulls {eqB}% Equity Against The #1 PLO4 Starting Hand AAKKds ({eqA}%).',
      '9876ds Connects With Massive 17-Out And 20-Out Wraps On Low-To-Middle Textures (T-6-5, J-7-5, 8-5-4) Where AAKKds Struggles.',
      'AAKKds Commands Both Top Pairs And Both Nut Flush Draws, Securing A Clean {eqA|0}/{eqB|0} Preflop Edge.',
    ],
    strategicTakeaways: [
      'AAKKds Wants To Push Stack-To-Pot Ratios Below 2 Preflop So 9876ds Cannot Realize Free Turn Cards Deep-Stacked.',
      '9876ds Is An Elite Deep-Stack Calling Hand In Position Against Tight 3-Bet Ranges Because It Dominates Low And Middle Boards Cleanly.',
      'Even Against The Absolute Nuts Preflop In PLO4, A Clean Double-Suited Rundown Still Holds {eqB}% Equity Here.',
    ],
    relatedSlugs: ['aakk-vs-jt98-plo4', 'aakk-vs-qqjj-plo4', 'aajt-vs-kkqq-plo4', 'kkjj-vs-qt98-plo4'],
    faqs: [
      {
        question: 'What Are The Odds Of AAKKds Vs 9876ds In PLO4?',
        answer:
          'With Unblocked Suits (As Ah Ks Kh Vs 9d 8c 7d 6c), AAKK Double-Suited Holds {eqA}% Equity Versus {eqB}% For 9876 Double-Suited.',
      },
      {
        question: 'Why Does 9876ds Perform Even Better Against AAKKds Than JT98ds Does?',
        answer:
          'Pocket Kings Blocks JT98ds High Broadway Wrap (K-Q-J-T-9), Whereas 9876ds Has Completely Unblocked Middle Straight Windows.',
      },
      {
        question: 'Should 9876ds Call A 3-Bet In Position At 100BB In PLO4?',
        answer:
          'Yes. Double-Suited Connected Rundowns Play Smoothly In Position Because They Flop Clear Nut Wraps, Two Pairs, And Flushes.',
      },
    ],
  },
  {
    slug: 'kkjj-vs-qt98-plo4',
    game: 'plo4',
    gameLabel: '4-Card Pot-Limit Omaha (PLO4)',
    category: 'Pot-Limit Omaha (PLO4)',
    handA: 'KKJJds',
    handAName: 'KKJJ Double-Suited',
    handACards: 'Ks,Kh,Js,Jh',
    handB: 'QT98ds',
    handBName: 'QT98 Double-Suited',
    handBCards: 'Qd,10c,9d,8c',
    winA: 62.63,
    winB: 37.36,
    tie: 0.01,
    equityA: 62.64,
    equityB: 37.36,
    title: 'KKJJ Vs QT98 PLO4 Odds And Equity',
    h1: 'KKJJ Vs QT98 PLO4 Odds And Preflop Equity',
    description:
      'Exact PLO4 KKJJds Vs QT98ds Preflop Odds: Double-Suited KKJJ Leads Gapped Rundown QT98ds {eqA}% To {eqB}%, Showing How Blockers Cut Rundown Outs.',
    flopHitNotes: [
      'KKJJ Double-Suited Leads QT98 Double-Suited {eqA}% To {eqB}% Because Pocket Kings And Pocket Jacks Heavily Block QT98ds Top-End Straight Outs.',
      'Holding Two Jacks Removes Crucial Interior Cards Needed For QT98ds To Complete Nut Queen-High And King-High Straights.',
      'KKJJds Brings Four Live Set Outs Plus Two Strong King-High And Jack-High Flush Draws.',
    ],
    strategicTakeaways: [
      'Gapped Rundowns Like QT98ds Lose Significant Equity When Facing Big Pairs That Block Their Gap Rank (Jacks In This Case).',
      'KKJJds Is A Strong 3-Betting Hand In PLO4 That Dominates Single-Gapped Broadway Rundowns Preflop.',
      'Postflop On Low Connected Textures (7-6-4, 8-7-5), QT98ds Still Flops Monster Wraps That Demand Caution From Unimproved Kings.',
    ],
    relatedSlugs: ['kkqq-vs-jt98-plo4', 'aakk-vs-9876-plo4', 'qqtt-vs-akj9-plo4', 'akqj-vs-jt98-plo4'],
    faqs: [
      {
        question: 'What Are The Odds Of KKJJds Vs QT98ds In PLO4?',
        answer:
          'With Unblocked Suits (Ks Kh Js Jh Vs Qd 10c 9d 8c), KKJJ Double-Suited Wins {winA}%, QT98ds Wins {eqB}%, And {tie}% Tie ({eqA}% Vs {eqB}%).',
      },
      {
        question: 'Why Does KKJJds Beat QT98ds More Decisively Than AAKKds Beats 9876ds?',
        answer:
          'KKJJds Directly Blocks Both Kings And Jacks Needed For QT98ds High Straights, Cutting QT98ds Straight Realization Substantially.',
      },
      {
        question: 'What Is A Top-Gap Rundown In PLO4?',
        answer:
          'A Top-Gap Rundown Like QT98 Has A One-Rank Gap Between Its Highest Card (Queen) And Next Card (Ten), Yielding Slightly Fewer Nut Wraps Than A Pure Rundown.',
      },
    ],
  },
  {
    slug: 'qqtt-vs-akj9-plo4',
    game: 'plo4',
    gameLabel: '4-Card Pot-Limit Omaha (PLO4)',
    category: 'Pot-Limit Omaha (PLO4)',
    handA: 'QQTTds',
    handAName: 'QQTT Double-Suited',
    handACards: 'Qs,Qh,10s,10h',
    handB: 'AKJ9ds',
    handBName: 'AKJ9 Double-Suited',
    handBCards: 'Ad,Kc,Jd,9c',
    winA: 59.04,
    winB: 40.96,
    tie: 0.01,
    equityA: 59.04,
    equityB: 40.96,
    title: 'QQTT Vs AKJ9 PLO4 Odds And Equity',
    h1: 'QQTT Vs AKJ9 PLO4 Odds And Preflop Equity',
    description:
      'Exact PLO4 QQTTds Vs AKJ9ds Preflop Odds: Double-Paired QQTTds Leads Unpaired Broadway AKJ9ds {eqA}% To {eqB}%, Highlighting Pair Value In PLO4.',
    flopHitNotes: [
      'Double-Paired QQTTds Holds A Solid {eqA}% To {eqB}% Lead Over Unpaired Broadway AKJ9ds Because QQTTds Blocks Both Queens And Tens.',
      'Even Without A Pair, AKJ9ds Carries The Ace-High Nut Flush Draw, King-High Flush Draw, And Strong High Broadway Wraps For {eqB}% Equity.',
      'QQTTds Flops A Set Or Better On {f.setFlop|1}% Of Flops While Blocking Key Straight Cards For AKJ9ds.',
    ],
    strategicTakeaways: [
      'Double-Paired Connected Hands Like QQTTds Perform Strongly In Low-SPR 3-Bet Pots Because Two Live Sets Dominate Unpaired Broadways.',
      'AKJ9ds Prefers Multi-Way And Deep-Stacked Spots Where Its Ace-High Nut Flush And Nut Broadway Straight Potential Realize Maximum Implied Odds.',
      'Watch Suit Overlap Closely: When AKJ9ds Dominates One Of QQTTds Flush Suits, The Equity Gap Tightens Sharply.',
    ],
    relatedSlugs: ['kkjj-vs-qt98-plo4', 'akqj-vs-jt98-plo4', 'jjtt-vs-aakq-plo4', 'aakk-vs-qqjj-plo4'],
    facts: {
      setFlop: { kind: 'freq', street: 'flop', event: { ranks: 'QT' } },
    },
    faqs: [
      {
        question: 'What Are The Odds Of QQTTds Vs AKJ9ds In PLO4?',
        answer:
          'With Unblocked Suits (Qs Qh 10s 10h Vs Ad Kc Jd 9c), QQTTds Wins {eqA}%, AKJ9ds Wins {eqB}%, And {tie}% Tie ({eqA}% Vs {eqB}%).',
      },
      {
        question: 'Why Does QQTTds Lead AKJ9ds By {diff(eqA,eqB)} Percentage Points?',
        answer:
          'QQTTds Starts Ahead With Two Made Pairs (Four Set Outs) And Removes Two Queens And Two Tens Crucial For AKJ9ds Broadway Straights.',
      },
      {
        question: 'Is AKJ9ds Still A Strong Starting Hand In 4-Card PLO?',
        answer:
          'Yes. Double-Suited Ace-High Broadways Like AKJ9ds Rank Among The Strong PLO4 Hands Thanks To Nut Flush And Nut Straight Potential.',
      },
    ],
  },
  {
    slug: 'akqj-vs-jt98-plo4',
    game: 'plo4',
    gameLabel: '4-Card Pot-Limit Omaha (PLO4)',
    category: 'Pot-Limit Omaha (PLO4)',
    handA: 'AKQJds',
    handAName: 'AKQJ Double-Suited',
    handACards: 'As,Kh,Qs,Jh',
    handB: 'JT98ds',
    handBName: 'JT98 Double-Suited',
    handBCards: 'Jd,10c,9d,8c',
    winA: 55.97,
    winB: 43.88,
    tie: 0.15,
    equityA: 56.04,
    equityB: 43.96,
    title: 'AKQJ Vs JT98 PLO4 Odds And Equity',
    h1: 'AKQJ Vs JT98 PLO4 Odds And Preflop Equity',
    description:
      'Exact PLO4 AKQJds Vs JT98ds Preflop Odds: Double-Suited Broadway AKQJds Leads Rundown JT98ds {eqA}% To {eqB}%, An Iconic Unpaired Omaha Clash.',
    flopHitNotes: [
      'In This Classic Unpaired PLO4 Showdown, Top Broadway AKQJds Leads Middle Rundown JT98ds {eqA}% To {eqB}% With Unblocked Suits.',
      'AKQJds Dominates High Pairs, Holds Both Nut And Second-Nut Flush Suits, And Blocks One Of JT98ds Jacks.',
      'JT98ds Connects With Explosive 16-Out To 20-Out Wraps On Low-To-Mid Flops (Q-7-6, K-9-7, T-7-6) Where Unpaired Broadways Miss.',
    ],
    strategicTakeaways: [
      'AKQJds Is The #1 Unpaired Starting Hand In PLO4, Dominating High Broadways And Out-Equiting Even Elite Double-Suited Rundowns.',
      'In Deep Cash Pots, JT98ds Realizes Huge Equity On Middle Textures While Avoiding Reverse Implied Odds On Ace-King-High Flops.',
      'Always Evaluate Flush Domination: If AKQJds Holds The Same Two Suits As JT98ds (Ad Kc Qd Jc), AKQJds Moves From {eqA}% To {f.sameSuits}% Equity.',
    ],
    relatedSlugs: ['aakq-vs-jt98-plo4', 'kkqq-vs-jt98-plo4', 'aakk-vs-jt98-plo4', 'qqtt-vs-akj9-plo4'],
    facts: {
      sameSuits: { kind: 'cards', a: 'Ad,Kc,Qd,Jc', b: 'Jd,10c,9d,8c', value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of AKQJds Vs JT98ds In PLO4?',
        answer:
          'With Unblocked Suits (As Kh Qs Jh Vs Jd 10c 9d 8c), AKQJds Wins {winA}%, JT98ds Wins {winB}%, And {tie}% Tie ({eqA}% Vs {eqB}%).',
      },
      {
        question: 'Why Does AKQJds Beat JT98ds Even Without A Pocket Pair?',
        answer:
          'AKQJds Dominates High Pairs And High Straights, Holds Two Top Flush Suits, And Removes A Jack Needed By JT98ds.',
      },
      {
        question: 'Which Hand Hits More 20-Out Straight Wraps On The Flop?',
        answer:
          'JT98ds Hits More 20-Out Wraps Because Middle Rundowns Connect On Both High And Low Ends Of Flop Textures.',
      },
    ],
  },
  {
    slug: 'aa87-vs-kktt-plo4',
    game: 'plo4',
    gameLabel: '4-Card Pot-Limit Omaha (PLO4)',
    category: 'Pot-Limit Omaha (PLO4)',
    handA: 'AA87ds',
    handAName: 'AA87 Double-Suited',
    handACards: 'As,Ah,8s,7h',
    handB: 'KKTTds',
    handBName: 'KKTT Double-Suited',
    handBCards: 'Kd,Kc,10d,10c',
    winA: 59.47,
    winB: 40.53,
    tie: 0,
    equityA: 59.47,
    equityB: 40.53,
    title: 'AA87 Vs KKTT PLO4 Odds And Equity',
    h1: 'AA87 Vs KKTT PLO4 Odds And Preflop Equity',
    description:
      'Exact PLO4 AA87ds Vs KKTTds Preflop Odds: Connected Double-Suited AA87ds Leads Double-Paired KKTTds {eqA}% To {eqB}%, With 4-Bet Pot Equity Notes.',
    flopHitNotes: [
      'Connected Double-Suited Aces AA87ds Holds A {eqA|0}/{eqB|0} Preflop Edge ({eqA}% Vs {eqB}%) Against Unblocked Double-Paired KKTTds.',
      'KKTTds Relies On Two Live Pocket Pairs (Four Set Outs, A Set Or Better On {f.setFlop|1}% Of Flops) Plus Two Live Flush Suits To Stay Competitive At {eqB}%.',
      'AA87ds Covers Middle-To-Low Textures (9-6-5, T-6-5, 8-7-4) While Holding Two Nut Flush Suits.',
    ],
    strategicTakeaways: [
      'Double-Suited Connected Aces Like AA87ds Play Smoothly Both Preflop All-In And Postflop In Low-SPR 3-Bet And 4-Bet Pots.',
      'KKTTds Must Beware Of Calling Off Against Tight 4-Bets When Flush Suits Overlap With Opponent AAxx.',
      'Use Smarter.Poker Free Odds Calculator To Inspect How Matching One Flush Suit Shifts AA87ds (Ad Ah 8d 7h Gives {f.oneSuit}%).',
    ],
    relatedSlugs: ['aa98-vs-kkqj-plo4', 'aakk-vs-qqjj-plo4', 'aajt-vs-kkqq-plo4', 'jjtt-vs-aakq-plo4'],
    facts: {
      setFlop: { kind: 'freq', street: 'flop', event: { ranks: 'KT' } },
      oneSuit: { kind: 'cards', a: 'Ad,Ah,8d,7h', b: 'Kd,Kc,10d,10c', value: 'eqA' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of AA87ds Vs KKTTds In PLO4?',
        answer:
          'With Unblocked Suits (As Ah 8s 7h Vs Kd Kc 10d 10c), AA87 Double-Suited Holds {eqA}% Equity Against {eqB}% For KKTT Double-Suited.',
      },
      {
        question: 'Why Does KKTTds Have {eqB}% Equity Against Double-Suited Aces?',
        answer:
          'Double-Paired KKTTds Combines Four Live Set Outs With Two Live Flush Suits And Zero Rank Overlap Against AA87ds.',
      },
      {
        question: 'Should AA87ds Always 3-Bet Preflop In PLO4?',
        answer:
          'Yes. Double-Suited Connected Aces Are Premium PLO4 Starting Hands That Profit Strongly From Building The Pot And Lowering SPR Preflop.',
      },
    ],
  },
  {
    slug: 'jjtt-vs-aakq-plo4',
    game: 'plo4',
    gameLabel: '4-Card Pot-Limit Omaha (PLO4)',
    category: 'Pot-Limit Omaha (PLO4)',
    handA: 'JJTTds',
    handAName: 'JJTT Double-Suited',
    handACards: 'Js,Jh,10s,10h',
    handB: 'AAKQds',
    handBName: 'AAKQ Double-Suited',
    handBCards: 'Ad,Ac,Kd,Qc',
    winA: 42.69,
    winB: 57.31,
    tie: 0,
    equityA: 42.69,
    equityB: 57.31,
    title: 'JJTT Vs AAKQ PLO4 Odds And Equity',
    h1: 'JJTT Vs AAKQ PLO4 Odds And Preflop Equity',
    description:
      'Exact PLO4 JJTTds Vs AAKQds Preflop Odds: Double-Paired JJTTds Pulls {eqA}% Equity Against Elite AAKQds ({eqB}%), Showing PLO4 Pair Connectivity.',
    flopHitNotes: [
      'Double-Paired Connected JJTTds Reaches {eqA}% Preflop Equity Against Elite Double-Suited AAKQds ({eqB}%) With Unblocked Suits.',
      'Unlike Holdem Where JJ Trails AA {tools:aa-vs-jj.eqB|0}/{tools:aa-vs-jj.eqA|0}, Combining Pocket Jacks, Pocket Tens, Two Live Flush Suits, And J-T Connectivity More Than Doubles Underpair Equity.',
      'AAKQds Still Commands A Clear {eqB|0}/{eqA|0} Preflop Favorite Status With Top Overpair, Two Nut Flush Draws, And Broadway Blockers.',
    ],
    strategicTakeaways: [
      'JJTTds Is One Of The Best Hands In PLO4 For Calling 3-Bets And 4-Bets In Position Against Predictable AAxx Ranges Because It Holds {eqA}% Equity.',
      'AAKQds Wants To Push Action Preflop To Prevent JJTTds From Realizing Cheap Flop Equity In Deep Pots.',
      'On Q-9-8 Or K-J-9 Flops, Both Hands Generate Massive Action With Sets, Two Pairs, And High Wraps.',
    ],
    relatedSlugs: ['aakq-vs-jt98-plo4', 'aakk-vs-qqjj-plo4', 'aajt-vs-kkqq-plo4', 'aa87-vs-kktt-plo4'],
    faqs: [
      {
        question: 'What Are The Odds Of JJTTds Vs AAKQds In PLO4?',
        answer:
          'With Unblocked Suits (Js Jh 10s 10h Vs Ad Ac Kd Qc), JJTTds Holds {eqA}% Equity Against {eqB}% For AAKQds.',
      },
      {
        question: 'Why Does JJTTds Perform So Strongly Against AAKQds?',
        answer:
          'JJTTds Combines Four Unblocked Set Outs, Two Live Flush Suits, And Connected Jack-Ten Straight Coverage Without Overlapping Any Rank In AAKQ.',
      },
      {
        question: 'Should JJTTds 5-Bet All-In Preflop Against AAKQds?',
        answer:
          'Usually Calling In Position At 100BB+ Depth Outperforms 5-Betting Because You Can Stack Off On Favorable Flops While Folding Missed High Boards.',
      },
    ],
  },
  {
    slug: 'aakkq-vs-jt987-plo5',
    game: 'plo5',
    gameLabel: '5-Card Pot-Limit Omaha (PLO5)',
    category: 'Pot-Limit Omaha (PLO5)',
    handA: 'AAKKQds',
    handAName: 'AAKKQ Double-Suited',
    handACards: 'As,Ah,Ks,Kh,Qc',
    handB: 'JT987ds',
    handBName: 'JT987 Double-Suited',
    handBCards: 'Jd,10c,9d,8c,7d',
    winA: 57.21,
    winB: 42.79,
    tie: 0.01,
    equityA: 57.21,
    equityB: 42.79,
    title: 'AAKKQ Vs JT987 PLO5 Odds And Equity',
    h1: 'AAKKQ Vs JT987 PLO5 Odds And Preflop Equity',
    description:
      'Exact PLO5 AAKKQds Vs JT987ds Odds: Double-Paired AAKKQds Leads Five-Card Rundown JT987ds {eqA}% To {eqB}%, Showing 5-Card PLO Equity Compression.',
    flopHitNotes: [
      'In 5-Card PLO (PLO5), Each Hand Builds 10 Two-Card Combinations, Pulling Even Monster AAKKQds Down To {eqA}% Against Unblocked JT987ds ({eqB}%).',
      'Because AAKKQds Does Not Block Any Jack, Ten, Nine, Eight, Or Seven, JT987ds Retains Full 5-Card Straight Wrap Connectivity.',
      'AAKKQds Holds Two Live Top Pairs Plus Two Nut Flush Suits, Preserving A Strong {eqA|0}/{eqB|0} Edge All-In Preflop.',
    ],
    strategicTakeaways: [
      'In PLO5, Never Fall In Love With Unimproved Aces Postflop When Facing Five-Card Rundowns That Flop Nut Wraps And Two Pairs Effortlessly.',
      'AAKKQds Should Drive Preflop 3-Bets And 4-Bets To Reduce Effective Stack-To-Pot Ratios Below 2 Before Flops Land.',
      'JT987ds Thrives In Deep 150BB+ Multi-Way PLO5 Pots Where Connected Five-Card Hands Dominate Middle Board Textures.',
    ],
    relatedSlugs: ['aakkj-vs-jt987-plo5', 'aakqj-vs-jt987-plo5', 'aakkq-vs-qqjjt-plo5', 'kkqqj-vs-t9876-plo5'],
    faqs: [
      {
        question: 'What Are The Odds Of AAKKQds Vs JT987ds In 5-Card PLO?',
        answer:
          'With Unblocked Suits (As Ah Ks Kh Qc Vs Jd 10c 9d 8c 7d), AAKKQds Wins {eqA}%, JT987ds Wins {eqB}%, And {tie}% Tie ({eqA}% Vs {eqB}%).',
      },
      {
        question: 'Why Does JT987ds Have Slightly More Equity Against AAKKQds Than Against AAKKJds?',
        answer:
          'AAKKJds Blocks One Of JT987ds Jacks, Whereas AAKKQds Leaves All Four Jacks Live In The Deck For JT987ds Straight Wraps.',
      },
      {
        question: 'How Many Two-Card Starting Combos Exist In A 5-Card PLO Hand?',
        answer:
          'Each 5-Card PLO Hand Contains 10 Distinct Two-Card Combinations Compared To 6 In PLO4, Compressing Preflop Equities Closer Together.',
      },
    ],
  },
  {
    slug: 'aakkq-vs-qqjjt-plo5',
    game: 'plo5',
    gameLabel: '5-Card Pot-Limit Omaha (PLO5)',
    category: 'Pot-Limit Omaha (PLO5)',
    handA: 'AAKKQds',
    handAName: 'AAKKQ Double-Suited',
    handACards: 'As,Ah,Ks,Kh,Qs',
    handB: 'QQJJTds',
    handBName: 'QQJJT Double-Suited',
    handBCards: 'Qd,Qc,Jd,Jc,10d',
    winA: 64.33,
    winB: 35.61,
    tie: 0.06,
    equityA: 64.36,
    equityB: 35.64,
    title: 'AAKKQ Vs QQJJT PLO5 Odds And Equity',
    h1: 'AAKKQ Vs QQJJT PLO5 Odds And Preflop Equity',
    description:
      'Exact PLO5 AAKKQds Vs QQJJTds Odds: Double-Paired AAKKQds Dominates QQJJTds {eqA}% To {eqB}% Because AAKKQds Blocks A Queen And Dominates Top Pairs.',
    flopHitNotes: [
      'AAKKQds Surges To {eqA}% Equity Against QQJJTds ({eqB}%) In PLO5 Because Holding A Queen Cuts QQJJTds Queen Set Outs In Half From Two Down To One.',
      'Even With Two Pocket Pairs And Double-Suited Broadway Cards, QQJJTds Suffers Set Domination And Reverse Implied Odds Against AAKKQds.',
      'Both Hands Carry Heavy Triple-Suit Risk In 5-Card PLO, Highlighting Why Clean Two-Suited Distribution Beats Three-Of-A-Suit Cards.',
    ],
    strategicTakeaways: [
      'In PLO5, Preflop Blockers Matter Immensely: Holding One Queen In AAKKQds Holds QQJJT To {eqB}%, Against {f.unblocked}% When The Fifth Card Is The 9s Instead.',
      'QQJJTds Must Exercise Discipline Facing Deep 4-Bets In PLO5 Where Opponent Ranges Skew Heavily Toward AAxx And AAKKxx.',
      'Because PLO5 Swings Are Large, Avoid Stacking Off As A {eqB|0}/{eqA|0} Underdog Deep-Stacked.',
    ],
    relatedSlugs: ['aakkq-vs-jt987-plo5', 'aakkj-vs-jt987-plo5', 'aakk-vs-qqjj-plo4', 'aaqjt-vs-kk987-plo5'],
    facts: {
      unblocked: { kind: 'cards', a: 'As,Ah,Ks,Kh,9s', b: 'Qd,Qc,Jd,Jc,10d', value: 'eqB' },
    },
    faqs: [
      {
        question: 'What Are The Odds Of AAKKQds Vs QQJJTds In PLO5?',
        answer:
          'AAKKQds Wins {winA}% Of Runouts, QQJJTds Wins {winB}%, And {tie}% Split, Giving AAKKQds {eqA}% Equity Versus {eqB}% For QQJJTds.',
      },
      {
        question: 'Why Does AAKKQds Dominate QQJJTds So Much More Than It Dominates JT987ds?',
        answer:
          'AAKKQds Shares A Queen With QQJJTds (Halving Queen Set Outs) While Dominating Pocket Jacks And Pocket Queens Directly.',
      },
      {
        question: 'Why Are Three Cards Of The Same Suit Dangerous In PLO5?',
        answer:
          'Holding Three Spades Or Three Diamonds Removes One Of Your Own Flush Outs From The Deck, Trimming Flush Completion Odds.',
      },
    ],
  },
  {
    slug: 'aaqjt-vs-kk987-plo5',
    game: 'plo5',
    gameLabel: '5-Card Pot-Limit Omaha (PLO5)',
    category: 'Pot-Limit Omaha (PLO5)',
    handA: 'AAQJTds',
    handAName: 'AAQJT Double-Suited',
    handACards: 'As,Ah,Qs,Jh,10s',
    handB: 'KK987ds',
    handBName: 'KK987 Double-Suited',
    handBCards: 'Kd,Kc,9d,8c,7d',
    winA: 57.12,
    winB: 42.88,
    tie: 0,
    equityA: 57.12,
    equityB: 42.88,
    title: 'AAQJT Vs KK987 PLO5 Odds And Equity',
    h1: 'AAQJT Vs KK987 PLO5 Odds And Preflop Equity',
    description:
      'Exact PLO5 AAQJTds Vs KK987ds Odds: Connected Broadway Aces AAQJTds Leads Connected Kings KK987ds {eqA}% To {eqB}%, Key For 5-Card PLO 3-Bet Pots.',
    flopHitNotes: [
      'AAQJTds Leads KK987ds {eqA}% To {eqB}% In 5-Card PLO, Showing How Connected Middle Side Cards (9-8-7) Lift Pocket Kings To {eqB}% Against Elite Aces.',
      'AAQJTds Dominates High Broadway Flops With Nut Flush Draws, Top Set Potential, And Q-J-T Straight Wraps.',
      'KK987ds Covers Low-To-Mid Straight Textures (T-6-5, J-7-6, 9-8-X) While Holding Two Live King Set Outs.',
    ],
    strategicTakeaways: [
      'In PLO5, Connected Kings Like KK987ds Realize Far More Equity Against AAxx Than Disconnected Kings Like KK722.',
      'AAQJTds Is A Top-Tier PLO5 Starting Hand That Should Consistently 3-Bet And 4-Bet Preflop To Build Low-SPR Pots.',
      'Postflop In 5-Card PLO, Nutted Equity (Top Set, Nut Flush, Nut Wrap) Matters Far More Than Bare Overpairs.',
    ],
    relatedSlugs: ['aakqj-vs-jt987-plo5', 'aakkq-vs-jt987-plo5', 'aajt9-vs-kkq87-plo5', 'kkqqj-vs-t9876-plo5'],
    faqs: [
      {
        question: 'What Are The Odds Of AAQJTds Vs KK987ds In 5-Card PLO?',
        answer:
          'With Unblocked Suits (As Ah Qs Jh 10s Vs Kd Kc 9d 8c 7d), AAQJTds Holds {eqA}% Equity Against {eqB}% For KK987ds.',
      },
      {
        question: 'Why Does KK987ds Have {eqB}% Equity Against AAQJTds?',
        answer:
          'KK987ds Pairs Pocket Kings With Three Connected Middle Cards (9-8-7) And Two Live Flush Suits That Have Zero Overlap With AAQJTds.',
      },
      {
        question: 'Should KK987ds Flat Or 4-Bet Against A Tight PLO5 3-Bet?',
        answer:
          'At 100BB+ Stacks In Position, Flatting A Tight 3-Bet Lets KK987ds Realize Its 9-8-7 Board Coverage Without Getting Trapped By AAxx Preflop.',
      },
    ],
  },
  {
    slug: 'kkqqj-vs-t9876-plo5',
    game: 'plo5',
    gameLabel: '5-Card Pot-Limit Omaha (PLO5)',
    category: 'Pot-Limit Omaha (PLO5)',
    handA: 'KKQQJds',
    handAName: 'KKQQJ Double-Suited',
    handACards: 'Ks,Kh,Qs,Qh,Jc',
    handB: 'T9876ds',
    handBName: 'T9876 Double-Suited',
    handBCards: '10d,9c,8d,7c,6d',
    winA: 58,
    winB: 42,
    tie: 0.01,
    equityA: 58,
    equityB: 42,
    title: 'KKQQJ Vs T9876 PLO5 Odds And Equity',
    h1: 'KKQQJ Vs T9876 PLO5 Odds And Preflop Equity',
    description:
      'Exact PLO5 KKQQJds Vs T9876ds Odds: Double-Paired KKQQJds Leads Pure Five-Card Rundown T9876ds {eqA}% To {eqB}%, Classic High Pairs Vs Low Wrap.',
    flopHitNotes: [
      'Double-Paired KKQQJds Holds A Strong {eqA}% To {eqB}% Advantage Over Pure Five-Card Rundown T9876ds With Unblocked Suits.',
      'KKQQJds Brings Four Live Set Outs (Kings And Queens), Two High Flush Suits, And Broadway Straight Connectivity.',
      'T9876ds Holds Zero Card Overlap With KKQQJds And Connects With Nearly Every Low-To-Middle Flop Texture For {eqB}% Equity.',
    ],
    strategicTakeaways: [
      'Double-Paired Big Broadways Like KKQQJds Perform Exceptionally Well Against Pure Rundowns In 5-Card PLO Because Two Sets Dominate Single Wraps.',
      'T9876ds Plays Best Multi-Way At Deep Stacks Where Flopped Nut Straights And Low Two Pairs Win Huge Pots Against Overplayed High Pairs.',
      'Watch Out For Ace-High Flushes In PLO5: Neither KKQQJds Nor T9876ds Holds An Ace, Increasing Flush-Over-Flush Risk Multi-Way.',
    ],
    relatedSlugs: ['aakkq-vs-jt987-plo5', 'aakqj-vs-jt987-plo5', 'aajt9-vs-kkq87-plo5', 'kkqq-vs-jt98-plo4'],
    faqs: [
      {
        question: 'What Are The Odds Of KKQQJds Vs T9876ds In PLO5?',
        answer:
          'With Unblocked Suits (Ks Kh Qs Qh Jc Vs 10d 9c 8d 7c 6d), KKQQJds Wins {eqA}%, T9876ds Wins {eqB}%, And {tie}% Tie ({eqA}% Vs {eqB}%).',
      },
      {
        question: 'Why Does KKQQJds Hold {eqA}% Equity Against T9876ds?',
        answer:
          'KKQQJds Starts With Two High Pocket Pairs (Four Clean Set Outs) Plus Dominating King-High And Queen-High Flush Suits.',
      },
      {
        question: 'Is T9876ds Profitable To Play In 5-Card PLO Cash Games?',
        answer:
          'Yes In Position At Deep Stacks, Especially When Seeing Multi-Way Flops Where Pure Five-Card Rundowns Flop Monster Nut Wraps.',
      },
    ],
  },
  {
    slug: 'aajt9-vs-kkq87-plo5',
    game: 'plo5',
    gameLabel: '5-Card Pot-Limit Omaha (PLO5)',
    category: 'Pot-Limit Omaha (PLO5)',
    handA: 'AAJT9ds',
    handAName: 'AAJT9 Double-Suited',
    handACards: 'As,Ah,Js,10h,9s',
    handB: 'KKQ87ds',
    handBName: 'KKQ87 Double-Suited',
    handBCards: 'Kd,Kc,Qd,8c,7d',
    winA: 59.9,
    winB: 40.1,
    tie: 0.01,
    equityA: 59.9,
    equityB: 40.1,
    title: 'AAJT9 Vs KKQ87 PLO5 Odds And Equity',
    h1: 'AAJT9 Vs KKQ87 PLO5 Odds And Preflop Equity',
    description:
      'Exact PLO5 AAJT9ds Vs KKQ87ds Odds: Connected Aces AAJT9ds Leads Connected Kings KKQ87ds {eqA}% To {eqB}%, Showing Top-End Rundown Ace Edge.',
    flopHitNotes: [
      'AAJT9ds Holds A {eqA|0}/{eqB|0} Lead ({eqA}% Vs {eqB}%) Against Unblocked KKQ87ds By Pairing Pocket Aces With A Connected J-T-9 Core.',
      'Holding J-T-9 Blocks KKQ87ds Interior Straight Connections (Q-J-T-9-8 And J-T-9-8-7), Trimming KKQ87ds Straight Realization.',
      'KKQ87ds Still Retains {eqB}% Equity Thanks To Two Live King Set Outs, Live Diamond/Club Flushes, And Low 8-7 Straight Paths.',
    ],
    strategicTakeaways: [
      'AAJT9ds Is One Of The Highest-Playability Hands In 5-Card PLO Because It Dominates Both High Pairs And Middle Connected Textures.',
      'KKQ87ds Should Avoid 4-Betting Into Tight Ranges Deep-Stacked Where Connected AAxx Holds A {eqA|0}/{eqB|0} Edge Plus Nut Flush Domination.',
      'Load AAJT9ds Vs KKQ87ds In The Free Smarter.Poker Odds Calculator To Test Flop Equity Shifts On K-9-8 And Q-J-7 Boards.',
    ],
    relatedSlugs: ['aaqjt-vs-kk987-plo5', 'aakkq-vs-jt987-plo5', 'aakkq-vs-qqjjt-plo5', 'aa98-vs-kkqj-plo4'],
    faqs: [
      {
        question: 'What Are The Odds Of AAJT9ds Vs KKQ87ds In 5-Card PLO?',
        answer:
          'With Unblocked Suits (As Ah Js 10h 9s Vs Kd Kc Qd 8c 7d), AAJT9ds Wins {eqA}%, KKQ87ds Wins {eqB}%, And {tie}% Tie ({eqA}% Vs {eqB}%).',
      },
      {
        question: 'Why Does AAJT9ds Beat KKQ87ds More Strongly Than AAQJTds Beats KK987ds?',
        answer:
          'AAJT9ds Holds A Tighter Middle Core (J-T-9) That Directly Bridges And Blocks KKQ87ds Straight Connections Between Queen And 8-7.',
      },
      {
        question: 'What Makes A 5-Card PLO Aces Hand Truly Elite?',
        answer:
          'Two Live Nut Flush Suits Paired With Three Connected Side Cards (Like J-T-9 Or K-Q-J) Maximize Both Preflop Equity And Postflop Nut Realization.',
      },
    ],
  },
  {
    slug: 'aa-vs-kk-short-deck',
    game: 'short_deck',
    gameLabel: "Short Deck (6+ Hold'em)",
    category: 'Short Deck (6+)',
    handA: 'AA',
    handAName: 'Pocket Aces (6+)',
    handACards: 'As,Ah',
    handB: 'KK',
    handBName: 'Pocket Kings (6+)',
    handBCards: 'Ks,Kh',
    winA: 74.28,
    winB: 24.23,
    tie: 1.49,
    equityA: 75.02,
    equityB: 24.98,
    title: 'AA Vs KK Short Deck 6+ Odds And Equity',
    h1: 'AA Vs KK Short Deck (6+) Odds And Equity',
    description:
      'Exact Short Deck (6+) AA Vs KK Odds: Pocket Aces Leads Pocket Kings {eqA}% To {eqB}% Across All {boards} 36-Card Boards (Down From {tools:aa-vs-kk.eqA}% In NLHE).',
    flopHitNotes: [
      'Removing Twos Through Fives Cuts The Deck To 36 Cards, Dropping Pocket Aces Against Pocket Kings From {tools:aa-vs-kk.eqA}% In NLHE Down To Exactly {eqA}% In Short Deck (6+).',
      'With Only 32 Unseen Cards Remaining, Pocket Kings Spikes A Set Or Better On {f.kingFlop}% Of Flops (Compared To {tools:aa-vs-kk#kingFlop}% In Standard Holdem) And Wins {winB}% Outright.',
      'Higher Straight And Full-Board Frequencies Lift The Split-Pot Rate To {tie}% Across All {boards} Exact 36-Card Runouts.',
    ],
    strategicTakeaways: [
      'In Short Deck (6+ Holdem), Equity Runs Much Closer Even In Classic Coolers: Pocket Kings Cracks Aces About 1 In Every {inv(winB)} Times Preflop.',
      'Because Flush Beats Full House In Standard Short Deck Rules, Four-Card Flush Runouts Swing AA Vs KK Pots Dramatically When One Hand Holds The Flush Suit.',
      'Ante-Only Structures With A Button Ante Force Wider Action, Making Both AA And KK Mandatory Preflop Value Stack-Offs.',
    ],
    relatedSlugs: ['aa-vs-jts-short-deck', 'ak-vs-qq-short-deck', 'kk-vs-jts-short-deck', 'aa-vs-kk'],
    facts: {
      kingFlop: { kind: 'freq', street: 'flop', event: { ranks: 'K' } },
    },
    faqs: [
      {
        question: 'What Are The Exact Short Deck (6+) Odds Of AA Vs KK?',
        answer:
          'Enumerated Over All {boards} Five-Card Runouts Of The 36-Card Deck (Flush Beats Full House), Pocket Aces Wins {winA}%, Pocket Kings Wins {winB}%, And {tie}% Tie ({eqA}% Vs {eqB}%).',
      },
      {
        question: 'Why Does Pocket Kings Win {winB|1}% Against Aces In Short Deck Vs {tools:aa-vs-kk.winB|1}% In Holdem?',
        answer:
          'With Only 32 Unseen Cards Instead Of 48, Each King Out Hits Far More Often: A Set Or Better Comes On {f.kingFlop}% Of Flops, {ratio(f.kingFlop,tools:aa-vs-kk#kingFlop)|2} Times The Holdem Rate.',
      },
      {
        question: 'Does Flush Beat Full House In Short Deck (6+ Holdem)?',
        answer:
          'Yes. Because Only 9 Cards Exist Per Suit In A 36-Card Deck, Making A Flush Is Rarer Than Making A Full House, So Flushes Outrank Full Houses.',
      },
    ],
  },
  {
    slug: 'aa-vs-jts-short-deck',
    game: 'short_deck',
    gameLabel: "Short Deck (6+ Hold'em)",
    category: 'Short Deck (6+)',
    handA: 'AA',
    handAName: 'Pocket Aces (6+)',
    handACards: 'As,Ah',
    handB: 'JTs',
    handBName: 'Jack-Ten Suited (6+)',
    handBCards: 'Jd,10d',
    winA: 62.18,
    winB: 37.08,
    tie: 0.74,
    equityA: 62.55,
    equityB: 37.45,
    title: 'AA Vs JTs Short Deck 6+ Odds And Equity',
    h1: 'AA Vs JTs Short Deck (6+) Odds And Equity',
    description:
      'Exact Short Deck (6+) AA Vs JTs Odds: Pocket Aces Leads Unblocked JTs Just {eqA}% To {eqB}% Across All {boards} 36-Card Boards (Vs {tools:aa-vs-jts.eqA}% In NLHE).',
    flopHitNotes: [
      'Enumerated Across Every Board Of The 36-Card Deck, Unblocked Jack-Ten Suited Surges From {tools:aa-vs-jts.eqB}% In Standard NLHE All The Way To {eqB}% Against Pocket Aces In Short Deck.',
      'In Short Deck, An Open-Ended Straight Draw Completes Far More Often Than In Holdem Because Fewer Unseen Cards Remain, While Flushes Outrank Full Houses.',
      'Pocket Aces Still Leads {eqA}% To {eqB}% Overall, Showing Why Short Deck Rewards Connected Suited Hands Far More Than Standard Holdem.',
    ],
    strategicTakeaways: [
      'JTs Is A Monster In Short Deck (6+) That Plays Profitably In Multi-Way Limped And Raised Pots With Nearly {eqB|1}% Equity Even Against Pocket Aces.',
      'Pocket Aces Cannot Blindly Stack Off On Connected Q-9-8 Or 9-8-7 Flops In Short Deck Because Straights And Two Pairs Materialize Far More Frequently.',
      'Explore Smarter.Poker Short Deck Equity Benchmark And Short Deck Trainer To Master 36-Card Ante-Only Strategy.',
    ],
    relatedSlugs: ['aa-vs-kk-short-deck', 'kk-vs-jts-short-deck', 'qq-vs-jts-short-deck', 't9s-vs-aa-short-deck'],
    faqs: [
      {
        question: 'What Are The Exact Short Deck (6+) Odds Of AA Vs JTs?',
        answer:
          'Over All {boards} 36-Card Runouts (Flush Beats Full House, Straight Beats Trips), Pocket Aces Wins {winA}%, JTs Wins {winB}%, And {tie}% Tie ({eqA}% Vs {eqB}%).',
      },
      {
        question: 'Why Does JTs Jump From {tools:aa-vs-jts.eqB|1}% To {eqB|1}% Against AA In Short Deck?',
        answer:
          'Removing 16 Low Cards Compresses All Ranks Together, Massively Increasing Two-Pair, Trips, And Open-Ended Straight Frequencies For JTs.',
      },
      {
        question: 'How Does The Low Straight Work In Short Deck (6+ Holdem)?',
        answer:
          'In Short Deck, The Ace Plays Both High (A-K-Q-J-T) And Low As The Bottom Card Of The A-6-7-8-9 Wheel Straight.',
      },
    ],
  },
  {
    slug: 'ak-vs-qq-short-deck',
    game: 'short_deck',
    gameLabel: "Short Deck (6+ Hold'em)",
    category: 'Short Deck (6+)',
    handA: 'AKo',
    handAName: 'Ace-King Offsuit (6+)',
    handACards: 'As,Kh',
    handB: 'QQ',
    handBName: 'Pocket Queens (6+)',
    handBCards: 'Qd,Qc',
    winA: 51,
    winB: 48.01,
    tie: 0.99,
    equityA: 51.5,
    equityB: 48.5,
    title: 'AK Vs QQ Short Deck 6+ Odds And Equity',
    h1: 'AK Vs QQ Short Deck (6+) Odds And Equity',
    description:
      'Exact Short Deck (6+) AKo Vs QQ Odds: Ace-King Offsuit Flips Into A {eqA}% Favorite Over Pocket Queens ({eqB}%) Across All {boards} 36-Card Boards.',
    flopHitNotes: [
      'In A Stunning Reversal From Standard Holdem (Where QQ Leads AKo {tools:ako-vs-qq.eqB|0}/{tools:ako-vs-qq.eqA|0}), Ace-King Offsuit Actually Becomes A {eqA}% Favorite Over Pocket Queens ({eqB}%) In Short Deck.',
      'With Only 32 Unseen Cards In A 36-Card Deck, AKo Six Live Ace And King Outs Hit Far More Frequently Across Five Community Cards.',
      'Both Hands Split {tie}% Of All {boards} Exact Runouts On Board Straights And Double-Paired High Textures.',
    ],
    strategicTakeaways: [
      'Because Even Offsuit AK Leads Pocket Queens Preflop In Short Deck ({eqA}% Vs {eqB}%), Big Broadways Gain Immense Preflop Jamming Power.',
      'Pocket Queens Must Recognize That Overpairs Are Much More Vulnerable In 6+ Holdem Than In 52-Card NLHE When Facing Ace-King Or Connected Broadways.',
      'In Ante-Only Short Deck Cash Games, AKo Can Aggressively Isolate And Re-Jam Over Opens Knowing It Leads Every Pair Below Kings.',
    ],
    relatedSlugs: ['aks-vs-qq-short-deck', 'jj-vs-aks-short-deck', 'aa-vs-kk-short-deck', 'ako-vs-qq'],
    facts: {
      akFlop: { kind: 'freq', street: 'flop', event: { ranks: 'AK' } },
      akRiver: { kind: 'freq', street: 'river', event: { ranks: 'AK' } },
    },
    faqs: [
      {
        question: 'Is AK Actually A Favorite Over QQ In Short Deck (6+ Holdem)?',
        answer:
          'Yes. Exact Enumeration Over All {boards} 36-Card Boards Proves AKo Wins {winA}%, QQ Wins {winB}%, And {tie}% Tie, Giving AKo {eqA}% Equity Against {eqB}% For QQ.',
      },
      {
        question: 'Why Does AK Beat QQ In Short Deck When QQ Beats AK In Regular Holdem?',
        answer:
          'Cutting The Deck From 52 Cards To 36 Makes AK Six Overcard Outs Hit {f.akFlop|1}% Of Flops And {f.akRiver|1}% Of Boards By The River, Overcoming QQ Made Pair.',
      },
      {
        question: 'How Much Better Is AKs Than AKo Against QQ In Short Deck?',
        answer:
          'Ace-King Suited Adds Flush Equity (And Flushes Beat Full Houses In 6+), Pushing AKs Up To {tools:aks-vs-qq-short-deck.eqA}% Against Pocket Queens.',
      },
    ],
  },
  {
    slug: 'aks-vs-qq-short-deck',
    game: 'short_deck',
    gameLabel: "Short Deck (6+ Hold'em)",
    category: 'Short Deck (6+)',
    handA: 'AKs',
    handAName: 'Ace-King Suited (6+)',
    handACards: 'As,Ks',
    handB: 'QQ',
    handBName: 'Pocket Queens (6+)',
    handBCards: 'Qd,Qc',
    winA: 53.78,
    winB: 45.22,
    tie: 1,
    equityA: 54.28,
    equityB: 45.72,
    title: 'AKs Vs QQ Short Deck 6+ Odds And Equity',
    h1: 'AKs Vs QQ Short Deck (6+) Odds And Equity',
    description:
      'Exact Short Deck (6+) AKs Vs QQ Odds: Ace-King Suited Leads Pocket Queens {eqA}% To {eqB}% Over All {boards} 36-Card Boards With Flush-Over-Boat Rules.',
    flopHitNotes: [
      'Unblocked Ace-King Suited Commands A {eqA}% To {eqB}% Preflop Lead Over Pocket Queens In Short Deck (6+), Reversing NLHE {tools:qq-vs-aks.eqA|0}/{tools:qq-vs-aks.eqB|0} QQ Favorite Status.',
      'Under Standard Short Deck Rules Where Flushes Beat Full Houses, Making A Spade Flush With AKs Even Cracks Pocket Queens Full House.',
      'Exact Enumeration Across All {boards} Boards Gives AKs {winA}% Outright Wins, QQ {winB}% Outright Wins, And {tie}% Ties.',
    ],
    strategicTakeaways: [
      'AKs Is An Elite Top-3 Starting Hand In Short Deck Because It Dominates QQ, JJ, And TT Preflop While Blocking AA And KK.',
      'Even When QQ Flops A Set On A Two-Spade Board, AKs Nut Flush Draw Remains Terrifying Because Any Flush Outranks A Full House.',
      'Always Adjust Preflop Stack-Off Ranges In 6+ Holdem: Overcards Play Far Stronger Relative To Pairs Than In Traditional 52-Card Holdem.',
    ],
    relatedSlugs: ['ak-vs-qq-short-deck', 'jj-vs-aks-short-deck', 'aa-vs-kk-short-deck', 'qq-vs-aks'],
    faqs: [
      {
        question: 'What Are The Exact Short Deck (6+) Odds Of AKs Vs QQ?',
        answer:
          'Across All {boards} 36-Card Runouts, Ace-King Suited Wins {winA}%, Pocket Queens Wins {winB}%, And {tie}% Split, Yielding {eqA}% Vs {eqB}%.',
      },
      {
        question: 'Can AKs Beat Pocket Queens Full House In Short Deck?',
        answer:
          'Yes. Because Flushes Beat Full Houses In Standard Short Deck (6+) Rules, Any Five-Spade Flush For AKs Defeats A Queens-Full Full House.',
      },
      {
        question: 'How Much Stronger Is AKs Against QQ In Short Deck Than In NLHE?',
        answer:
          'AKs Jumps {diff(eqA,tools:qq-vs-aks.eqB)} Percentage Points From {tools:qq-vs-aks.eqB}% In 52-Card Holdem Up To {eqA}% In 36-Card Short Deck.',
      },
    ],
  },
  {
    slug: 'kk-vs-jts-short-deck',
    game: 'short_deck',
    gameLabel: "Short Deck (6+ Hold'em)",
    category: 'Short Deck (6+)',
    handA: 'KK',
    handAName: 'Pocket Kings (6+)',
    handACards: 'Ks,Kh',
    handB: 'JTs',
    handBName: 'Jack-Ten Suited (6+)',
    handBCards: 'Jd,10d',
    winA: 66.07,
    winB: 33.25,
    tie: 0.68,
    equityA: 66.41,
    equityB: 33.59,
    title: 'KK Vs JTs Short Deck 6+ Odds And Equity',
    h1: 'KK Vs JTs Short Deck (6+) Odds And Equity',
    description:
      'Exact Short Deck (6+) KK Vs JTs Odds: Pocket Kings Leads Jack-Ten Suited {eqA}% To {eqB}% Over {boards} Boards, Outperforming AA Against JTs In 6+.',
    flopHitNotes: [
      'Remarkably, Pocket Kings Holds {eqA}% Equity Against JTs In Short Deck, {diff(eqA,tools:aa-vs-jts-short-deck.eqA)} Points Higher Than Pocket Aces ({tools:aa-vs-jts-short-deck.eqA}%) Holds Against JTs.',
      'Pocket Kings Directly Blocks JTs Crucial A-K-Q-J-T And K-Q-J-T-9 Straight Windows, Cutting JTs To {eqB}% Equity Across All {boards} Boards.',
      'Even Blocked By Kings, JTs Still Retains One-Third Equity ({eqB}%) Via Lower Straights, Two Pairs, And Flush-Beats-Full-House Potential.',
    ],
    strategicTakeaways: [
      'Card Removal For Straights Is Massive In Short Deck: Blocking Kings And Queens Hurts Connected Broadways Far More Than Blocking Aces.',
      'Pocket Kings Can Apply Confident Value Pressure Preflop Against Connected Suited Ranges Knowing It Enjoys A {ratio(eqA,eqB)}-To-1 Edge Over JTs.',
      'JTs Still Plays Profitably In Ante-Heavy Multi-Way Short Deck Pots Where Implied Odds Reward Flopping Nut Straights And Flushes.',
    ],
    relatedSlugs: ['aa-vs-jts-short-deck', 'qq-vs-jts-short-deck', 'aa-vs-kk-short-deck', 't9s-vs-aa-short-deck'],
    faqs: [
      {
        question: 'What Are The Exact Short Deck (6+) Odds Of KK Vs JTs?',
        answer:
          'Enumerated Over All {boards} 36-Card Boards, Pocket Kings Wins {winA}%, Jack-Ten Suited Wins {winB}%, And {tie}% Tie ({eqA}% Vs {eqB}%).',
      },
      {
        question: 'Why Does KK Beat JTs More Often Than AA Beats JTs In Short Deck?',
        answer:
          'Pocket Kings Blocks Two Kings Needed For Both A-K-Q-J-T And K-Q-J-T-9 Straights, Lifting KK To {eqA}% Versus {tools:aa-vs-jts-short-deck.eqA}% For AA.',
      },
      {
        question: 'How Often Does JTs Beat Pocket Kings All-In Preflop In Short Deck?',
        answer:
          'Jack-Ten Suited Wins Outright {winB}% Of All Runouts, About 1 In Every {inv(winB)} All-In Showdowns.',
      },
    ],
  },
  {
    slug: 'qq-vs-jts-short-deck',
    game: 'short_deck',
    gameLabel: "Short Deck (6+ Hold'em)",
    category: 'Short Deck (6+)',
    handA: 'QQ',
    handAName: 'Pocket Queens (6+)',
    handACards: 'Qs,Qh',
    handB: 'JTs',
    handBName: 'Jack-Ten Suited (6+)',
    handBCards: 'Jd,10d',
    winA: 69.97,
    winB: 29.42,
    tie: 0.62,
    equityA: 70.27,
    equityB: 29.73,
    title: 'QQ Vs JTs Short Deck 6+ Odds And Equity',
    h1: 'QQ Vs JTs Short Deck (6+) Odds And Equity',
    description:
      'Exact Short Deck (6+) QQ Vs JTs Odds: Pocket Queens Crushes JTs {eqA}% To {eqB}% Across {boards} Boards By Blocking Three Straight Windows.',
    flopHitNotes: [
      'Pocket Queens Jumps To {eqA}% Against JTs In Short Deck, {diff(eqA,tools:aa-vs-jts-short-deck.eqA)} Points More Than Pocket Aces Holds ({tools:aa-vs-jts-short-deck.eqA}%).',
      'Holding Two Queens Blocks Three Separate JTs Straight Windows (A-K-Q-J-T, K-Q-J-T-9, And Q-J-T-9-8), Slashing JTs To {eqB}% Equity.',
      'Exact Enumeration Over All {boards} 36-Card Boards Yields {winA}% Wins For QQ, {winB}% For JTs, And {tie}% Split Pots.',
    ],
    strategicTakeaways: [
      'QQ Vs JTs Is The Ultimate Proof Of Blocker Power In Short Deck (6+): Blocking Interior Straight Ranks Matters More Than Absolute Pair Rank.',
      'Pocket Queens Dominates JTs {eqA|0}/{eqB|0} In Short Deck, Making QQ A Strong Value Hand Against Connected Broadway Limp-Callers.',
      'When JTs Shares A Suit With Pocket Queens (Qd Qh Against Jd Td), JTs Moves From {eqB}% To {f.shared}% Equity.',
    ],
    relatedSlugs: ['kk-vs-jts-short-deck', 'aa-vs-jts-short-deck', 'ak-vs-qq-short-deck', 'jts-vs-qq'],
    facts: {
      shared: { kind: 'cards', a: 'Qd,Qh', b: 'Jd,10d', value: 'eqB' },
    },
    faqs: [
      {
        question: 'What Are The Exact Short Deck (6+) Odds Of QQ Vs JTs?',
        answer:
          'Over All {boards} 36-Card Boards, Pocket Queens Wins {winA}%, Jack-Ten Suited Wins {winB}%, And {tie}% Split ({eqA}% Vs {eqB}%).',
      },
      {
        question: 'Why Does QQ Have {eqA|1}% Against JTs While AA Has Only {tools:aa-vs-jts-short-deck.eqA|1}% In Short Deck?',
        answer:
          'Pocket Queens Blocks Three Distinct Straight Windows For JTs (A-K-Q-J-T, K-Q-J-T-9, Q-J-T-9-8), Whereas AA Blocks Only One.',
      },
      {
        question: 'Does QQ Still Lose To AK In Short Deck Even Though It Crushes JTs?',
        answer:
          'Yes. Pocket Queens Trails Both AKo ({tools:ak-vs-qq-short-deck.eqB}%) And AKs ({tools:aks-vs-qq-short-deck.eqB}%) In Short Deck While Dominating JTs ({eqA}%).',
      },
    ],
  },
  {
    slug: 'jj-vs-aks-short-deck',
    game: 'short_deck',
    gameLabel: "Short Deck (6+ Hold'em)",
    category: 'Short Deck (6+)',
    handA: 'JJ',
    handAName: 'Pocket Jacks (6+)',
    handACards: 'Js,Jh',
    handB: 'AKs',
    handBName: 'Ace-King Suited (6+)',
    handBCards: 'Ad,Kd',
    winA: 46.06,
    winB: 53.11,
    tie: 0.83,
    equityA: 46.48,
    equityB: 53.52,
    title: 'JJ Vs AKs Short Deck 6+ Odds And Equity',
    h1: 'JJ Vs AKs Short Deck (6+) Odds And Equity',
    description:
      'Exact Short Deck (6+) JJ Vs AKs Odds: Ace-King Suited Leads Pocket Jacks {eqB}% To {eqA}% Across All {boards} 36-Card Boards, Flipping NLHE Odds.',
    flopHitNotes: [
      'In Standard Holdem Pocket Jacks Leads AKs {tools:jj-vs-aks.eqA|0}/{tools:jj-vs-aks.eqB|0}, Yet In Short Deck (6+) Unblocked Ace-King Suited Flips Into A {eqB}% Favorite Over Pocket Jacks ({eqA}%).',
      'Even Though Pocket Jacks Blocks AKs Broadway Straight (A-K-Q-J-T), AKs Six Live Overcard Outs Plus Flush-Beats-Full-House Equity Dominate In A 36-Card Deck.',
      'Exact Enumeration Over All {boards} Boards Produces {winA}% Wins For JJ, {winB}% For AKs, And {tie}% Split Pots.',
    ],
    strategicTakeaways: [
      'Never Assume Medium Pairs Like JJ Or TT Are Favorites Over Big Broadways In Short Deck (6+); AKs Leads JJ Clearly At {eqB|1}% To {eqA|1}%.',
      'Pocket Jacks Plays Best In Short Deck By Exercising Pot Control On High-Card Flops And Seeking Value Against Suited Connectors Like T9s And 98s.',
      'AKs Can Push Action Preflop Aggressively In Ante-Only 6+ Games Because It Out-Equities Every Pair From 66 Through QQ.',
    ],
    relatedSlugs: ['aks-vs-qq-short-deck', 'ak-vs-qq-short-deck', 'aa-vs-kk-short-deck', 'jj-vs-aks'],
    faqs: [
      {
        question: 'What Are The Exact Short Deck (6+) Odds Of JJ Vs AKs?',
        answer:
          'Across All {boards} 36-Card Runouts, Pocket Jacks Wins {winA}%, Ace-King Suited Wins {winB}%, And {tie}% Split, Giving AKs {eqB}% Against {eqA}% For JJ.',
      },
      {
        question: 'Why Does JJ Perform Slightly Better Against AKs Than QQ Does In Short Deck?',
        answer:
          'Pocket Jacks Can Make Lower Straights (J-T-9-8-7, T-9-8-7-6) That Pocket Queens Cannot, Lifting JJ To {eqA}% Versus {tools:aks-vs-qq-short-deck.eqB}% For QQ.',
      },
      {
        question: 'Should Pocket Jacks Fold To Tight Preflop All-Ins In Short Deck?',
        answer:
          'Depending On Ante Pot Odds And Stack Depth, JJ Is Often A Tighter Call In 6+ Than In NLHE Because Opponent Jam Ranges Contain AA, KK, And Favorite AK.',
      },
    ],
  },
  {
    slug: 't9s-vs-aa-short-deck',
    game: 'short_deck',
    gameLabel: "Short Deck (6+ Hold'em)",
    category: 'Short Deck (6+)',
    handA: 'T9s',
    handAName: 'Ten-Nine Suited (6+)',
    handACards: '10d,9d',
    handB: 'AA',
    handBName: 'Pocket Aces (6+)',
    handBCards: 'As,Ah',
    winA: 39.19,
    winB: 59.76,
    tie: 1.04,
    equityA: 39.72,
    equityB: 60.28,
    title: 'T9s Vs AA Short Deck 6+ Odds And Equity',
    h1: 'T9s Vs AA Short Deck (6+) Odds And Equity',
    description:
      'Exact Short Deck (6+) T9s Vs AA Odds: Ten-Nine Suited Surges To {eqA}% Equity Against Pocket Aces ({eqB}%) Across All {boards} 36-Card Runouts.',
    flopHitNotes: [
      'Unblocked Ten-Nine Suited Hits A Massive {eqA}% Equity Against Pocket Aces ({eqB}%) In Short Deck (6+), {ratio(eqA,tools:t9s-vs-aa.eqA)|2} Times Its {tools:t9s-vs-aa.eqA}% Equity In Regular NLHE.',
      'T9s Connects With Four Completely Unblocked Straight Windows In The 36-Card Deck (K-Q-J-T-9 Down To T-9-8-7-6) Plus A-6-7-8-9 Wheel Interaction.',
      'Exact Enumeration Over All {boards} 36-Card Boards Gives T9s {winA}% Outright Wins, AA {winB}% Outright Wins, And {tie}% Ties.',
    ],
    strategicTakeaways: [
      'T9s Is One Of The Highest-Realizing Suited Connectors In Short Deck (6+), Holding {eqA}% Equity Even When Up Against Pocket Aces.',
      'In Ante-Only Short Deck Games, Pocket Aces Must Size Raises Larger Preflop To Avoid Going 4-Way Against Connected Hands Like T9s And JTs.',
      'On Low-To-Middle Connected Flops (J-8-7, Q-8-7, 8-7-6), T9s Regularly Flips Into A Dominating Favorite Over Pocket Aces.',
    ],
    relatedSlugs: ['aa-vs-jts-short-deck', 'kk-vs-jts-short-deck', 'qq-vs-jts-short-deck', 't9s-vs-aa'],
    faqs: [
      {
        question: 'What Are The Exact Short Deck (6+) Odds Of T9s Vs AA?',
        answer:
          'Enumerated Over All {boards} 36-Card Boards, Ten-Nine Suited Wins {winA}%, Pocket Aces Wins {winB}%, And {tie}% Split ({eqA}% Vs {eqB}%).',
      },
      {
        question: 'Why Does T9s Have More Equity Against AA Than JTs Does In Short Deck?',
        answer:
          'Pocket Aces Blocks JTs Top A-K-Q-J-T Straight, Whereas T9s Middle Straight Windows (K-Q-J-T-9 Down To T-9-8-7-6) Are Completely Unblocked By AA, Pushing T9s To {eqA}% Vs {tools:aa-vs-jts-short-deck.eqB}% For JTs.',
      },
      {
        question: 'Is T9s A Profitable Call Against A Short Deck Raise?',
        answer:
          'Yes Almost Always In Position With Antes In Play, Because T9s Retains {eqA}% Equity Against Pocket Aces, Even Against The Very Top Of Opponent Ranges.',
      },
    ],
  },
];

/** Unrendered source entries (templates and fact declarations), for the generator and the law test. */
export const TOOL_MATCHUP_SOURCES = Object.freeze(RAW_MATCHUPS.map((m) => Object.freeze(m)));

export const TOOL_HAND_MATCHUPS = Object.freeze(
  RAW_MATCHUPS.map((item) =>
    Object.freeze({
      ...renderMatchupEntry(item, `tools:${item.slug}`),
      // 'exact' = every board dealt once; 'monte-carlo' = seeded sampling.
      equityMethod: HAND_MATCHUP_COUNTS[`tools:${item.slug}`]?.method || 'exact',
      equityBoards: HAND_MATCHUP_COUNTS[`tools:${item.slug}`]?.boards || 0,
      path: toolMatchupPath(item.slug),
      calculatorUrl: buildOddsCalculatorHref({
        game: item.game,
        handACards: item.handACards,
        handBCards: item.handBCards,
      }),
    }),
  ),
);

const MATCHUPS_BY_SLUG = new Map(TOOL_HAND_MATCHUPS.map((m) => [m.slug, m]));

export function getToolHandMatchup(slug) {
  if (!slug || typeof slug !== 'string') return null;
  return MATCHUPS_BY_SLUG.get(slug.trim().toLowerCase()) || null;
}
