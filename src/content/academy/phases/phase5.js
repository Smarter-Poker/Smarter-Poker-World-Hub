/**
 * ZERO-TO-HERO POKER ACADEMY - PHASE 5 LESSON CONTENT
 * ═══════════════════════════════════════════════════════════════════════════
 * Phase 5: Putting It Together (Days 24 to 30)
 * Courses 5.1 to 5.4 | 20 lessons keyed by topic; lessonRegistry.mjs places each one
 *
 * Course 5.1 reads opponents and tables, 5.2 covers tournaments (stack in big
 * blinds, short stacks, the money bubble, final tables), 5.3 covers budget,
 * variance, decision review, tilt and preparation, and 5.4 reviews complete
 * hands. Lesson 5-4-5 is the course graduation lesson, "Play Your First Real
 * Session", which ties every phase together into one plan for a real game.
 * (The Omaha two-card rule that used to sit in 5-4-5 now lives in Phase 2.)
 *
 * Plain JS, no JSX. ICM bubble thresholds, M-ratios, risk-of-ruin figures,
 * sample-size variance bands and pot-odds numbers are computed from
 * `pokerMath.js` so the prose can never drift from the math.
 *
 * PROVENANCE:
 *   Authored Poker Foundations Curriculum. Smarter.Poker is play-credit only
 *   with no real-money gambling. Lessons about real cardrooms and real-money
 *   games prepare graduates for play elsewhere and never promise profit.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import {
  bluffBreakEven,
  hitByRiver,
  icmCallThreshold,
  icmEquities,
  mRatio,
  num,
  pct,
  priceOfCall,
  requiredEquity,
  riskOfRuin,
  sampleOutcome,
} from '../../../lib/learn/pokerMath.js';

// ─── Pre-Computed Exact Figures From pokerMath.js ───────────────────────────

// 4-handed bubble example (top 3 paid: 50 / 30 / 20 of 100 prize units)
// Stacks: Hero (idx 0) = 3000, Big Stack (idx 1) = 4500, Mid (idx 2) = 2000, Short (idx 3) = 500
const BUBBLE_STACKS = [3000, 4500, 2000, 500];
const BUBBLE_PAYOUTS = [50, 30, 20];
const BUBBLE_EQ = icmEquities(BUBBLE_STACKS, BUBBLE_PAYOUTS);
const BUBBLE_CALL = icmCallThreshold(BUBBLE_STACKS, BUBBLE_PAYOUTS, 0, 1);
const BUBBLE_ICM_REQ = pct(BUBBLE_CALL.icm); // about 75.8%, against 50% in a cash game
const BUBBLE_HERO_NOW = num(BUBBLE_EQ[0], 1);
const BUBBLE_HERO_WIN = num(BUBBLE_CALL.win, 1);
const BUBBLE_SHORT_NOW = num(BUBBLE_EQ[3], 1);

// Equal-stack 4-handed bubble (all 2500 chips, top 3 paid 50/30/20)
const EQUAL_BUBBLE_CALL = icmCallThreshold([2500, 2500, 2500, 2500], [50, 30, 20], 0, 1);
const EQUAL_BUBBLE_ICM_REQ = pct(EQUAL_BUBBLE_CALL.icm);

// M-Ratio examples (9-handed, SB=500, BB=1000, BB Ante=1000 -> orbit = 2500)
const M_15BB = num(mRatio(15000, 500, 1000, 1000), 1); // 6
const M_10BB = num(mRatio(10000, 500, 1000, 1000), 1); // 4

// Short-stack shove call price: BTN shoves 12BB into 0.5BB SB + 1BB BB + 1BB Ante = 14.5BB in middle; BB calls 11BB more
const SHOVE_12BB_POT_CALL_PRICE = pct(priceOfCall(11, 14.5)); // 11 / 25.5 = 43.1%

// Variance & bankroll educational math (5 BB/100 winner, 80 BB/100 standard deviation)
const SAMPLE_10K = sampleOutcome(5, 80, 10000);
const SAMPLE_100K = sampleOutcome(5, 80, 100000);
const BEHIND_10K_PCT = pct(SAMPLE_10K.chanceBehind); // about 26.6%
const BEHIND_100K_PCT = pct(SAMPLE_100K.chanceBehind); // about 2.4%
const BB_10K_LOW = Math.round(Math.abs(SAMPLE_10K.low)).toLocaleString('en-US'); // 1,068 big blinds behind
const BB_10K_HIGH = Math.round(SAMPLE_10K.high).toLocaleString('en-US'); // 2,068 big blinds ahead
const ROR_20BI = pct(riskOfRuin(5, 80, 2000)); // 20 buy-ins (2000 BB)
const ROR_30BI = pct(riskOfRuin(5, 80, 3000)); // 30 buy-ins (3000 BB)
const FLUSH_DRAW_BY_RIVER = pct(hitByRiver(9)); // about 35%

// Pot-odds cheat numbers (share of the final pot you must win to break even on a call)
const CAP_HALF_POT_REQ = pct(requiredEquity(1, 2)); // 25%
const CAP_THIRD_POT_REQ = pct(requiredEquity(1, 3)); // 20%
const CAP_TWO_THIRDS_REQ = pct(requiredEquity(2, 3)); // 28.6%
const CAP_FULL_POT_REQ = pct(requiredEquity(1, 1)); // 33.3%
const CAP_THIRD_BLUFF_BE = pct(bluffBreakEven(1, 3)); // 25%
const STEAL_BREAK_EVEN = pct(bluffBreakEven(2.5, 1.5)); // 62.5%

import { withTransferExamples } from '../transferExamples.js';

export const PHASE_5_LESSONS = withTransferExamples({
  // ═════════════════════════════════════════════════════════════════════════
  // COURSE 5.1: OBSERVE YOUR OPPONENTS
  // ═════════════════════════════════════════════════════════════════════════

  'playing-patterns': {
    phaseNumber: 5,
    headline: 'Notice Playing Patterns',
    summary:
      'Watch how often a player enters pots and whether they usually call or raise. Treat early observations as clues that can change.',
    workedExample:
      'Over several hands, someone joins many pots but rarely raises. Record those two observations separately. Neither tells you their exact cards this hand.',
    durationMin: 7,
    sections: [
      {
        heading: 'Two Questions About Every Player',
        paragraphs: [
          'Phase 4 taught you to think about the group of hands an opponent might hold. Now you will narrow that group by watching how each person plays. You only need to answer two questions.',
          'Question one: how many hands do they play? A player who folds most hands before the flop is tight. A player who joins many pots is loose. Players track this as VPIP, the share of hands where someone chooses to put chips in before the flop. Posting a blind does not count.',
          'Question two: how do they play once they are in? A player who mostly checks and calls is passive. A player who often bets and raises is aggressive.',
        ],
      },
      {
        heading: 'Four Common Player Types',
        paragraphs: [
          'Put the two answers together and most opponents fit one of four types. These are rough labels, not exact science.',
        ],
        bullets: [
          'Calling station (loose and passive): Plays many hands, often limps, and calls bets with weak pairs and draws. Rarely raises unless the hand is very strong.',
          'Nit (very tight): plays very few starting hands. A tight, passive player is often called a rock. Watch how often they bet once they do enter.',
          'Maniac (extremely loose and aggressive): plays many hands and raises relentlessly, even with weak cards. LAG means loose-aggressive. A skilled LAG can apply pressure selectively.',
          'TAG (tight and aggressive): Plays a fairly small set of good hands and usually raises or bets with them. This is the style this course has taught you.',
        ],
      },
      {
        heading: 'Watch While You Wait',
        paragraphs: [
          'When you fold before the flop, keep watching. Who enters, who raises and who shows down weak hands? Record the action and position so you can check the pattern later.',
        ],
        bullets: [
          'Limps three hands in a row and calls to the river with a small pair: watch for more loose, passive play.',
          'Folds for an orbit, then raises early: consider a strong range or a run of bad cards.',
          'Raises several times in one orbit: note the aggression and watch for showdowns.',
          'Raises late and rarely limps: check for the same pattern over more orbits.',
        ],
      },
      {
        heading: 'Why This Matters',
        paragraphs: [
          'A balanced strategy can make your play harder to exploit. GTO stands for game theory optimal. When you see a reliable pattern, you can change your strategy to take advantage of it. This is called exploitative play.',
          'The next three lessons show the adjustment for each type: calling stations, selective players and frequent raisers.',
        ],
      },
    ],
    keyTakeaways: [
      'Ask two questions about each player: how many hands do they play, and do they mostly call or mostly bet and raise?',
      'A calling station calls often. A nit enters very few pots. A maniac raises relentlessly. A TAG chooses hands carefully and plays them aggressively.',
      'Use the hands you fold to watch the table, and treat every label as a clue you can revise.',
    ],
    mythBuster: {
      myth: 'You should play exactly the same way against every opponent.',
      truth: 'A sound basic strategy is your starting point. When a player shows a clear habit, such as never folding, adjusting to it usually earns more.',
    },
    beginnerTrap:
      'Labeling a player after one hand. Someone who raises twice in a row may simply have been dealt two strong hands. Wait until you see the same pattern several times.',
    proTip:
      'Write observations as actions you saw, such as “called three river bets with one pair,” not guesses such as “always bluffs.” Actions are easier to check and update.',
    lingoSlugs: ['vpip', 'calling-station', 'nit', 'maniac', 'tag', 'exploitative-play'],
    quickCheck: {
      prompt: 'A player enters many pots and usually calls rather than raises. Which note records what you actually saw?',
      options: [
        'Always holds a weak hand',
        'Never bluffs on the river',
        'Enters often and usually calls',
      ],
      answerIndex: 2,
      feedback: 'Entry frequency and betting behavior are observations. Neither reveals a player’s exact cards.',
    },
  },

  'frequent-callers': {
    phaseNumber: 5,
    headline: 'Play Against Frequent Callers',
    summary:
      'When an opponent often calls with weak hands, look for value bets with stronger hands. Bluffs need enough folds to pay for themselves.',
    workedExample:
      'An opponent often calls with bottom pair. With top pair on a safe board, consider a value bet they can call. Reconsider if their action suddenly changes.',
    durationMin: 7,
    sections: [
      {
        heading: 'Bet Your Good Hands, Bluff Less',
        paragraphs: [
          'A calling station calls too often. When you can name several weaker hands that would call, consider betting for value. Bluff less often against this player.',
        ],
        bullets: [
          'Value bet more often: on a dry flop, consider betting top pair with a good kicker, an overpair or two pair. Name the weaker hands that could call this bet. Reassess as the board changes.',
          'Watch the size: if weaker hands call a larger bet almost as often as a small one, the larger value bet can earn more.',
          'Bluff less: a pure bluff needs enough folds. When you miss and expect a call, consider checking.',
          'Believe their raises: When a passive player suddenly raises on the turn or river, it usually means a very strong hand. Lesson 4.3.5 showed why one pair can fold here.',
        ],
      },
      {
        heading: 'An Example Hand',
        paragraphs: [
          'You hold A♥ K♦. The board is A♦ 7♥ 2♣. A calling station has already called to the river with weaker aces and with small pairs in earlier hands.',
          'Bet this flop for value. Weaker aces and pairs of sevens or twos may call. Reassess on the turn, especially if this passive opponent raises.',
        ],
        cards: { hero: ['Ah', 'Kd'], board: ['Ad', '7h', '2c'] },
      },
      {
        heading: 'When They Limp First',
        paragraphs: [
          'When a calling station limps (just calls the big blind) and you hold a good hand such as a big pair, ace-jack or better, or king-queen, raise instead of limping behind. This is called an isolation raise. It tries to make the other players fold so you can play the station alone, ideally with position.',
          'A common size is your normal opening raise plus one more big blind for each limper.',
        ],
        bullets: [
          'Missed the flop against a station? Checking is fine. Your bluff would rarely make them fold.',
          'Did a weaker hand beat you? Review the decision. If worse hands still call often enough, keep betting for value.',
        ],
      },
    ],
    keyTakeaways: [
      'Bet for value more often against frequent callers. Size up if weaker hands still call often enough.',
      'Bluff much less, because a bluff needs folds and this player rarely folds.',
      'A sudden raise from a passive player usually means a very strong hand. One pair can fold.',
    ],
    mythBuster: {
      myth: 'You cannot beat calling stations because they never fold and keep catching lucky cards.',
      truth: 'Their calls are the mistake. Stop bluffing them, bet your good hands, and over many hands their weak calls pay you more than their lucky wins cost.',
    },
    beginnerTrap:
      'Getting frustrated after a station calls with bottom pair and wins, then bluffing even bigger to “teach them a lesson.” That plays into their one strength.',
    proTip:
      'On a safe river against a station, a pair you might check against a careful player, such as top pair with a weak kicker, can often be a value bet.',
    lingoSlugs: ['calling-station', 'value-bet', 'thin-value-bet', 'isolation-raise'],
    quickCheck: {
      prompt: 'You have top pair. Your opponent has repeatedly called small river bets with lower pairs. What supports a value bet here?',
      options: [
        'A weaker pair must call by rule.',
        'A weaker pair might call again.',
        'A bet makes top pair stronger.',
      ],
      answerIndex: 1,
      feedback: 'Think of a worse hand that might pay you. Reassess if this opponent takes a different action.',
    },
  },

  'selective-opponents': {
    phaseNumber: 5,
    headline: 'Play Against Selective Opponents',
    summary:
      'Someone who enters few pots may fold often, but a raise deserves attention. Check the current action before relying on a label.',
    workedExample:
      'An opponent has entered few pots and now re-raises. Compare your hand with their plausible strong hands before paying the new price.',
    durationMin: 7,
    sections: [
      {
        heading: 'Take the Small Pots',
        paragraphs: [
          'A nit folds a lot. That habit gives you small pots you can win without a showdown.',
        ],
        bullets: [
          'Steal the blinds: when everyone folds to you on the button, consider raising more hands if both blinds fold too often.',
          'Watch how they respond: a small continuation bet can work against someone who folds too often on the flop. A check alone does not mean they missed.',
        ],
        mathBox: {
          formula: 'Price of a blind steal',
          inputs: 'You raise to 2.5 big blinds to win the 1.5 big blinds already posted',
          result: `Assume you lose your raise whenever anyone continues. Both blinds must fold together ${STEAL_BREAK_EVEN} of the time to break even (2.5 divided by 4).`,
        },
      },
      {
        heading: 'Respect Their Strong Moves',
        paragraphs: [
          'Preflop, a three-bet is the first re-raise over an opening raise. A four-bet raises the three-bet. If a very tight player rarely re-raises, give strong pairs and ace-king more weight. Consider position and sizing before you decide.',
          'Against a large three-bet from a player who only re-raises with big pairs and ace-king, folding ace-queen offsuit can be right. Compare your price with that range.',
        ],
        bullets: [
          'Bluff less if you expect very few folds. Watch for changes in their play.',
          'With a small pocket pair, you flop at least one more card of your rank about once in eight hands. Calling to hit a set requires a good price, deep enough stacks and a realistic chance of getting paid.',
        ],
      },
    ],
    keyTakeaways: [
      'Steal blinds from nits and take small pots when they miss.',
      'Against a very tight player’s raise, compare your hand with their likely range and the price. One pair may be too weak to continue.',
      'Their action this hand matters more than the label. Check what they are doing now.',
    ],
    mythBuster: {
      myth: 'Nits are hard to play against because they only play good hands.',
      truth: 'Their tight style makes them predictable. You can win many small pots from them and avoid paying them off when they finally show strength.',
    },
    beginnerTrap:
      'Calling a very tight player’s re-raise with ace-queen or jacks because “they can’t always have it.” Against this player, they usually do.',
    proTip:
      'A nit sitting in the blinds while you hold the button is one of the best spots at the table for raising first in.',
    lingoSlugs: ['nit', 'fold-equity', '3-bet', 'implied-odds'],
    quickCheck: {
      prompt: 'A player has folded many hands and now re-raises. What does that tell you?',
      options: [
        'Strong hands deserve consideration, but the exact cards are unknown.',
        'They must have two aces.',
        'Their earlier folds make this raise a bluff.',
      ],
      answerIndex: 0,
      feedback: 'The action is a clue. Compare the price with the hands they might have before responding.',
    },
  },

  'frequent-raisers': {
    phaseNumber: 5,
    headline: 'Play Against Frequent Raisers',
    summary:
      'A player who raises often can still have strong cards. Choose hands that can handle pressure and compare the price with the hands you can beat.',
    workedExample:
      'A frequent raiser bets again. You can give their range more bluffs while still allowing for made hands. Compare the price before deciding to call.',
    durationMin: 7,
    sections: [
      {
        heading: 'Let Them Do the Betting',
        paragraphs: [
          'Beginners make two opposite mistakes against a maniac. Some fold every decent hand because the bets feel scary. Others try to out-bluff the maniac with weak cards. Both lose chips.',
          'A calmer plan works better:',
        ],
        bullets: [
          'Choose strong starting hands: ace-jack and king-queen can make top pair with a good kicker. Medium and big pocket pairs already have showdown value. Consider your position and the size of the raise.',
          'Check and call with strong hands: Against someone who bets almost every time you check, checking a strong hand lets them keep betting their bluffs into you.',
          'Call a little lighter: if this opponent bluffs often at this size, you can consider calling with a weaker pair than usual. Compare the price with how often you expect to win.',
        ],
        cards: { hero: ['Kd', 'Jh'], board: ['Kc', '8s', '4d'] },
      },
      {
        heading: 'Expect Bigger Swings',
        paragraphs: [
          'Pots get bigger when a maniac is at the table, and sometimes their weak hand will hit and beat you. That is part of playing against them, not a sign your plan is wrong.',
          'Avoid re-raising wars with weak cards. Wait for a strong hand and let them put chips in.',
        ],
        bullets: [
          'Seat choice: Sitting to the maniac’s left means they act before you on most hands, so you see their raise before you decide.',
          'Watch how they respond to bets. Bluff less if they rarely fold.',
        ],
      },
    ],
    keyTakeaways: [
      'Against a maniac, play stronger starting hands and let them bet into you.',
      'Their betting includes many bluffs, so call down a little lighter with decent pairs, while still checking the price.',
      'Sit to their left when you can, so you act after them.',
    ],
    mythBuster: {
      myth: 'You have to bluff a maniac back so they respect you.',
      truth: 'Bluffing a player who loves to bet and call puts you in their favorite kind of hand. Patient value betting and careful calling beat them more often.',
    },
    beginnerTrap:
      'Folding a strong pair, such as K-J on K-8-4-2-7, to a maniac’s river bet after watching them bluff several pots in a row.',
    proTip:
      'When a maniac sits down, remind yourself: more checking and calling with strong hands, fewer bluffs.',
    lingoSlugs: ['maniac', 'lag', 'trap', 'in-position'],
    quickCheck: {
      prompt: 'A player who often raises makes another bet. What should you include among their possible hands?',
      options: [
        'Only bluffs',
        'Both bluffs and strong hands',
        'Only hands that beat yours',
      ],
      answerIndex: 1,
      feedback: 'A frequent bettor can still have a strong hand. Consider the price and which hands yours can beat.',
    },
  },

  'comfortable-table': {
    phaseNumber: 5,
    headline: 'Choose a Comfortable Table',
    summary:
      'Check the game, pace, blinds and stack sizes before sitting down. Pick a setting where you can follow the action and stay within your budget.',
    workedExample:
      'Two practice tables have the same blinds. One is moving too quickly for you to follow. At the slower table, you have time to read each action.',
    durationMin: 6,
    sections: [
      {
        heading: 'Check the Game Before Taking a Seat',
        paragraphs: [
          'Read the game name, the blinds and the buy-in. If a table says Omaha and you came to play Hold’em, pick a Hold’em table. Choose blinds that fit the budget you will set in Course 5.3.',
          'Watch one hand. Can you tell who acts next, how much they have bet and who is still playing? A slower table gives you time to practice these habits.',
        ],
      },
      {
        heading: 'Choose the Players, Too',
        paragraphs: [
          'For value betting practice, look for players who often limp and call with weak pairs. A table of opponents who fold their weaker hands offers fewer such opportunities. Choosing a game that fits your goals is called table selection.',
          'In a cardroom you can usually ask the floor to put you on a waitlist for a different table.',
        ],
        bullets: [
          'Seat choice: sitting immediately to the left of an aggressive player usually lets you see their action first. The button and blinds can change that order.',
          'Many cash games charge rake, a fee taken from eligible pots. Check which pots are charged and how much. A fee reduces the pot you can win.',
        ],
      },
      {
        heading: 'Find Your Position',
        paragraphs: [
          'The button moves around the table. A player on your right often acts before you, but the blinds and the button can change that order. Find the button again at the start of every hand.',
        ],
        tableHighlight: { seats: ['CO', 'BTN', 'SB'], label: 'Who Acts Before You?', note: 'With you on the button, the cutoff acts before you after the flop. The blinds usually act earlier still.' },
      },
    ],
    keyTakeaways: [
      'Choose the game and stakes you meant to play.',
      'A comfortable pace leaves time to read the action.',
      'When you have a choice, prefer looser tables and sit to the left of aggressive players.',
    ],
    mythBuster: {
      myth: 'I have to stay at a table that moves too quickly.',
      truth: 'You can sit out and ask about a slower table or a practice game.',
    },
    beginnerTrap: 'Sitting down before checking the game and the size of the big blind.',
    proTip: 'Watch one hand from start to finish before taking an unfamiliar seat.',
    lingoSlugs: ['in-position', 'exploitative-play', 'rake', 'waitlist'],
    quickCheck: {
      prompt: 'Two tables have the same blinds. At one, the action moves too fast for you to follow. Which is better for practicing the rules?',
      options: [
        'The faster table because the cards are stronger',
        'Either table because pace never affects learning',
        'The table where you can follow each turn',
      ],
      answerIndex: 2,
      feedback: 'Following the action gives you time to notice the bet, the player to act and the amount to call.',
    },
  },

  // ═════════════════════════════════════════════════════════════════════════
  // COURSE 5.2: PRACTICE TOURNAMENT DECISIONS
  // ═════════════════════════════════════════════════════════════════════════

  'cash-games-and-tournaments': {
    phaseNumber: 5,
    headline: 'Cash Games and Tournaments',
    summary:
      'Cash-game blinds usually stay fixed. Tournament blinds rise on a schedule, so the same pile of chips can buy fewer rounds later.',
    workedExample:
      'A tournament level changes from 50/100 to 100/200. Your untouched 2,000-chip stack drops from 20 big blinds to 10 big blinds.',
    durationMin: 7,
    sections: [
      {
        heading: 'Five Ways Tournaments Differ',
        paragraphs: [
          'Lesson 1.3.5 introduced both formats. In a cash game, chips represent money, blinds usually stay fixed and you can add chips between hands within table limits. A tournament entry gives you a starting stack. Losing all your chips ends that entry. Some events allow re-entry.',
        ],
        bullets: [
          'Stack depth: when the big blind doubles, the same number of chips buys half as many big blinds.',
          'Antes: Many tournaments add an ante, often a big blind ante, where the big blind player posts one extra big blind for the whole table. More chips sit in the middle before anyone acts, so winning the blinds is worth more.',
          'Fees: tournaments often charge a fee per entry. Cash games may take rake from eligible pots.',
          'Prizes: check the payout schedule. For example, a tournament might pay the top 10% to 15%. Tournament chips have no fixed cash value.',
          'Raise sizes: As stacks get shorter, tournament players often open smaller, around two to two and a half big blinds.',
        ],
      },
      {
        heading: 'Switch Your Mindset',
        paragraphs: [
          'In a cash game you can leave between hands. Judge decisions by the chips you expect to win or lose over many similar situations.',
          'Play solid hands early in a tournament. As blinds and antes grow, look for chances to win them. Near the prizes, the cost of elimination can change your decision, as Lesson 5.2.4 explains.',
        ],
      },
    ],
    keyTakeaways: [
      'Cash games keep blinds fixed and let you leave or add chips between hands.',
      'Tournament blinds and antes rise, so your stack measured in big blinds shrinks unless it grows.',
      'Only top finishers are paid in a tournament, so chips and prizes are not the same thing.',
    ],
    mythBuster: {
      myth: 'Good poker is good poker, so cash games and tournaments should be played the same way.',
      truth: 'The basics are the same, but rising blinds, antes and prize payouts change how much each chip is worth and which hands are worth playing.',
    },
    beginnerTrap:
      'Playing very loosely in the first level of a tournament, when the blinds are tiny and pots are worth little, and then freezing later when the blinds are big.',
    proTip:
      'Glance at the blind level and your stack in big blinds at the start of every round of the table. Lesson 5.2.2 shows why that number guides your choices.',
    lingoSlugs: ['blinds', 'ante', 'mtt', 'cash-game'],
    quickCheck: {
      prompt: 'Your tournament stack stays at 2,000 chips. The big blind rises from 100 to 200. How many big blinds do you have now?',
      options: [
        '20',
        '10',
        '40',
      ],
      answerIndex: 1,
      feedback: 'Divide the same 2,000 chips by the new 200-chip big blind. Rising blinds reduce your stack measured in big blinds.',
    },
  },

  'tournament-stack': {
    phaseNumber: 5,
    headline: 'Measure a Tournament Stack',
    summary:
      'Divide your chips by the current big blind. This tells you how much room you have to raise, call or wait as the blinds rise.',
    workedExample:
      'With 3,000 chips and a 100-chip big blind, you have 30 big blinds. If the next level doubles the big blind, you will have 15 without playing a hand.',
    durationMin: 7,
    sections: [
      {
        heading: 'Four Stack Sizes',
        paragraphs: [
          'Raw chip counts mean little on their own. Divide your stack by the big blind, as you learned in Lesson 1.3.1. Then use the result to choose a style. These ranges are rough guides:',
        ],
        bullets: [
          'Deep (about 60 big blinds or more): Play much like a cash game. Small pairs and suited connectors can be worth playing because a big hand can win a big pot.',
          'Medium (about 25 to 60 big blinds): an opening raise to two big blinds is common. If you think a late opener is stealing the blinds, re-raising to win the pot now is called a re-steal. It need not be all-in.',
          'Short (about 10 to 25 big blinds): pairs and high cards gain importance. At around 11 big blinds, a simple starting plan when first into the pot is to move all-in or fold. Position, antes and payouts matter.',
          'Danger (under 10 big blinds): even a small raise risks a large share of your stack. Consider moving all-in first when your hand and position justify it.',
        ],
        mathBox: {
          formula: 'M = stack ÷ (small blind + big blind + all antes in one round)',
          inputs: 'Blinds 500/1,000 with a 1,000 big blind ante cost 2,500 per round: 15,000 chips vs 10,000 chips',
          result: `15,000 chips gives M = ${M_15BB}. 10,000 chips gives M = ${M_10BB}. M estimates how many rounds your stack covers if you pay only forced bets and the level stays the same.`,
        },
      },
      {
        heading: 'Why Speculative Hands Lose Value',
        paragraphs: [
          'With 7♠ 6♠ and 100 big blinds effective, you might win a large pot if you make a straight. At 18 big blinds, less is left to win. Calling a raise just to hit a big hand becomes less attractive.',
          'With a short stack, hands like ace-nine, king-jack or queen-ten can be useful when opening from late position. They may be dominated if a tight opponent has already raised.',
        ],
        bullets: [
          'Check the effective stack: the smaller of your stack and your opponent’s. A big stack playing against a 12-big-blind player is really playing a 12-big-blind hand.',
          'With about 11 big blinds, avoid raising to three and then folding to an all-in. You would lose a large share of your stack.',
        ],
      },
    ],
    keyTakeaways: [
      'Always measure your tournament stack in big blinds, and recheck it when the blinds rise.',
      'Deep stacks can play more like a cash game. Short stacks move toward all-in or fold.',
      'Small pairs can still be good all-in hands, but calling just to flop a set becomes less attractive as stacks shrink. Suited connectors also lose implied odds.',
    ],
    mythBuster: {
      myth: 'When your stack drops to 12 big blinds, wait patiently for aces or kings.',
      truth: 'Waiting lets the blinds and antes shrink you to a few big blinds, and then opponents get a better price to call your all-in. Moving in earlier with reasonable hands keeps that pressure.',
    },
    beginnerTrap:
      'Raising to 3.5 big blinds from a 14-big-blind stack, facing an all-in and folding away a quarter of your chips.',
    proTip:
      'At 12 big blinds, check the antes, positions and stacks behind you. Fold equity changes gradually as stacks shrink.',
    lingoSlugs: ['effective-stack', 'fold-equity', 'blinds', 'all-in'],
    quickCheck: {
      prompt: 'You have 3,000 chips and the big blind is 100. How many big blinds is your stack?',
      options: [
        '30',
        '3',
        '300',
      ],
      answerIndex: 0,
      feedback: 'Divide your chips by the current big blind. Three thousand divided by 100 is 30.',
    },
  },

  'short-stack': {
    phaseNumber: 5,
    headline: 'When a Stack Gets Short',
    summary:
      'With few big blinds left, a small raise may commit much of your stack. Compare an all-in, a smaller action and a fold in the actual situation.',
    workedExample:
      'With eight big blinds, a raise to three uses a large fraction of your stack. Decide in advance how you would respond if someone moved all-in.',
    durationMin: 8,
    sections: [
      {
        heading: 'Why Moving All-In Often Beats a Small Raise',
        paragraphs: [
          'You have 11 big blinds on the button. Both blinds cover you. With a full big blind ante, there are 2.5 big blinds in the pot. If you raise to 2.5 with A♣ 7♦ and a blind shoves, folding leaves 8.5. Decide how to respond before raising.',
          'Moving all-in is called a shove. If you shove, you cannot be forced to fold later. Here are three things to consider before risking your stack.',
        ],
        bullets: [
          'They may fold: if both blinds fold, you win the 2.5 big blinds already in the pot. Your stack grows from 11 to 13.5 big blinds, about 23%, without a showdown.',
          'You see every card: When someone calls, you see all five shared cards and nobody can bet you off your hand. Even K♠ 9♠ called by A♦ Q♣ still wins nearly 4 times in 10.',
          `The price to call: against a 12-big-blind shove with 14.5 in the pot, the big blind calls 11 more. In chips, the break-even equity is about ${SHOVE_12BB_POT_CALL_PRICE}.`,
        ],
        cards: { hero: ['Ac', '7d'] },
        mathBox: {
          formula: 'Big blind’s price to call a 12-big-blind button shove (with a big blind ante)',
          inputs: 'Call 11 more into 14.5 (shove 12 + small blind 0.5 + big blind 1 + ante 1). Final pot 25.5.',
          result: `11 divided by 25.5 is ${SHOVE_12BB_POT_CALL_PRICE}. This is the share of the final pot needed to break even in chips.`,
        },
      },
      {
        heading: 'Which Hands to Shove at About 10 Big Blinds',
        paragraphs: [
          'Practice with these example shove-or-fold ranges for a nine-handed table with antes, about 10 big blinds and no earlier bet beyond the blinds. They assume you are far from the prizes. Adjust for stack sizes and how often opponents call.',
          'Reading the lists: a plus sign means that hand and every better one of the same kind. 33+ means threes or any higher pair. A7s+ means suited ace-seven up to suited ace-king. ATo+ means offsuit ace-ten up to ace-king.',
        ],
        bullets: [
          'Early Position (UTG, 8 players behind): Tight (about 12%-16%) - 33+, A7s+, ATo+, KTs+, KQo, QTs+, JTs.',
          'Hijack / Cutoff (3-4 players behind): Medium-Wide (about 24%-34%) - 22+, A2s+, A2o+, K5s+, KTo+, Q9s+, QTo+, J9s+, JTo, T9s.',
          'Button (Only 2 blinds left): Very Wide (about 42%-52%) - 22+, A2s+, A2o+, K2s+, K2o+, Q2s+, Q8o+, J5s+, J9o+, T7s+, T9o, 97s+, 86s+, 76s, 65s.',
          'Small blind: all pairs, all suited hands, offsuit aces, kings and queens, and offsuit connectors from 54o to JTo.',
        ],
        tableHighlight: {
          seats: ['UTG', 'CO', 'BTN', 'SB'],
          label: 'Shove More Hands As Fewer Players Remain',
          note: 'UTG about 14%, CO about 30%, BTN about 48%, SB about 65% or more. The fewer players left to act, the more hands you can shove.',
        },
      },
      {
        heading: 'Calling Is Different From Shoving',
        paragraphs: [
          'If you shove first, everyone else might fold. Calling cannot force the player who shoved to fold. Compare your equity against their range with the price. Players still to act can also enter the pot.',
          'Near the prizes, a short stack might call less often. A big stack can sometimes shove more often. The next lesson explains why.',
        ],
      },
    ],
    keyTakeaways: [
      'Below about 12 big blinds (up to about 14 with antes), shoving is usually better than a small raise you might have to fold.',
      'A shove wins when everyone folds and still has a chance to win when called. From the button, winning both blinds and a one-big-blind ante grows a 10-big-blind stack by about 25%.',
      'Consider wider opening shoves in late position. For a call, compare the price with your equity against the shoving range.',
    ],
    mythBuster: {
      myth: 'Shoving king-eight or ace-three on the button with 10 big blinds is reckless.',
      truth: 'Shove-or-fold charts show these are profitable shoves in that spot. Folding them and letting the blinds shrink your stack is usually the bigger mistake.',
    },
    beginnerTrap:
      'Calling a 10-big-blind shove with every hand you would shove yourself. Shoving earns folds. Calling does not.',
    proTip:
      'Practice short-stack spots in the Smarter.Poker tournament training games until the seat-by-seat lists feel familiar.',
    lingoSlugs: ['fold-equity', 'nash-equilibrium', 'equity', 'all-in'],
    quickCheck: {
      prompt: 'You have eight big blinds and raise to three big blinds. How much is left for a later decision?',
      options: [
        'Three big blinds',
        'Eight big blinds',
        'Five big blinds',
      ],
      answerIndex: 2,
      feedback: 'Three of the original eight are in the pot. Plan for a re-raise while you still have the option to fold.',
    },
  },

  'money-bubble': {
    phaseNumber: 5,
    headline: 'Understand the Money Bubble',
    summary:
      'Near the paid places, surviving can have value beyond your chip count. Stack sizes and the payout schedule can change the cost of a close call.',
    workedExample:
      'Six players remain and five places pay. Losing your whole stack has a different consequence from losing a small pot. Look at the other stacks first.',
    durationMin: 8,
    sections: [
      {
        heading: 'What the Bubble Is',
        paragraphs: [
          'The bubble is the point just before the prizes start. If five places pay and six players remain, the next player knocked out wins nothing and everyone else wins a prize.',
          'In a cash game, doubling your chips doubles their cash value. On this tournament bubble, doubling your stack usually adds less prize value than you risk losing. Busting in sixth pays nothing.',
        ],
      },
      {
        heading: 'Turning Chips Into Prize Value',
        paragraphs: [
          'The Independent Chip Model, or ICM, estimates each stack’s prize value. Four players remain. The prizes are 50, 30 and 20 units. To isolate the effect of payouts, ignore blinds, antes and ties in this example.',
        ],
        bullets: [
          `Today: You have 3,000 chips, worth about ${BUBBLE_HERO_NOW} units. Even the 500-chip short stack is worth about ${BUBBLE_SHORT_NOW} units just by staying alive.`,
          `If you call the 4,500-chip big stack’s all-in and win: You grow to 6,000 chips, worth about ${BUBBLE_HERO_WIN} units, a gain of about ${num(BUBBLE_CALL.win - BUBBLE_CALL.now, 1)}.`,
          `If you call and lose: You finish fourth with nothing, a loss of about ${BUBBLE_HERO_NOW} units.`,
          `So you need to win about ${BUBBLE_ICM_REQ} of the time to break even on the call, not the 50% you would need for an even chip fight.`,
        ],
        mathBox: {
          formula: 'Break-even win rate = (value now − value if you lose) ÷ (value if you win − value if you lose)',
          inputs: 'Stacks 3,000 (you), 4,500, 2,000 and 500. Payouts 50/30/20. You face the 4,500 stack’s all-in.',
          result: `Even chip fight: 50%. Bubble call: about ${BUBBLE_ICM_REQ}. With four equal stacks it would still be about ${EQUAL_BUBBLE_ICM_REQ}.`,
        },
      },
      {
        heading: 'How Each Stack Plays the Bubble',
        paragraphs: [
          'The extra win rate you need is sometimes called the risk premium. It explains the plan for each stack size.',
        ],
        bullets: [
          'Big stack: you can sometimes raise or shove more often when opponents risk elimination. Watch how often they call.',
          'Medium stack: Avoid close all-in fights with stacks that cover you, especially while a much shorter stack might be knocked out first.',
          'Short stack (under about 8 big blinds): Do not wait until you run out. Look for a good spot to shove when everyone folds to you.',
        ],
      },
    ],
    keyTakeaways: [
      'Near the prizes, chips you lose cost you more prize value than the same chips won would add.',
      `In this lesson’s example, calling the big stack’s all-in needs about ${BUBBLE_ICM_REQ} to break even, compared with 50% in a plain chip fight.`,
      'Big stacks can press on the bubble. Medium stacks avoid close fights with stacks that cover them.',
    ],
    mythBuster: {
      myth: 'On the bubble, a hand that wins 55% of the time against a big stack’s all-in is an easy call.',
      truth: `A 55% hand would win chips on average, but on this bubble it loses prize value because the call needs about ${BUBBLE_ICM_REQ}. Folding can be correct.`,
    },
    beginnerTrap:
      'Calling off a comfortable medium stack with ace-jack or nines against the chip leader’s shove while two tiny stacks are about to be knocked out.',
    proTip:
      'Before a big bubble decision, look at the shortest stacks. The closer they are to being knocked out, the more careful a medium stack should be.',
    lingoSlugs: ['icm', 'effective-stack', 'equity', 'fold-equity'],
    quickCheck: {
      prompt: 'Six players remain and five places pay. What happens if you are the next player eliminated?',
      options: [
        'You finish outside the paid places.',
        'You receive fifth-place money.',
        'You can wait for the blinds to come back.',
      ],
      answerIndex: 0,
      feedback: 'The next elimination ends the bubble. The cost of losing all your chips depends on where the payouts begin.',
    },
  },

  'final-table': {
    phaseNumber: 5,
    headline: 'Adjust at a Final Table',
    summary:
      'With fewer players, the blinds reach you more often. Check who has the shorter stacks and how the next finishing place changes the prize.',
    workedExample:
      'At a four-person table, you post blinds more often than at a nine-person table. Recheck both the blind pressure and the next payout before acting.',
    durationMin: 7,
    sections: [
      {
        heading: 'Pay Jumps',
        paragraphs: [
          'The final table is the last table of a tournament. Prizes usually rise with each place, so every elimination is a small bubble. The jumps grow near the top, and second to first is often the biggest of all.',
          'When another player has very few chips left, a medium stack can lose a lot of prize value by calling a bigger stack in a close spot.',
        ],
        bullets: [
          'Chip leader: consider putting pressure on medium stacks that risk elimination if they call.',
          'Medium stack: be selective when calling for your tournament life. After an elimination, check the new stacks and payouts before changing your range.',
          'Heads-up (two players left): both players have secured second-place money. The winner gets the difference between first and second. Under ICM, your expected share of that difference follows your share of the chips.',
        ],
      },
      {
        heading: 'Fewer Players Means More Hands',
        paragraphs: [
          'Count players behind you before the flop. Four-handed, the first player to act has three opponents behind, just like the cutoff at a full table. You can often open more hands than you would with eight players behind.',
          'The blinds also come around much faster, so waiting for premium hands costs more.',
        ],
        bullets: [
          'Five players: The first seat to act is the hijack, then the cutoff, button, small blind and big blind.',
          'Four players: The first seat to act is the cutoff, then the button and the blinds.',
          'Three players: The button acts first before the flop, then the small and big blind.',
          'Two players: The button posts the small blind, acts first before the flop and last after it. Play many hands.',
        ],
        tableHighlight: {
          seats: ['CO', 'BTN', 'SB', 'BB'],
          label: 'Four-Handed Preflop Order',
          note: 'As players leave, remove seats from the front of the order. The first player to act four-handed plays like a cutoff.',
        },
      },
    ],
    keyTakeaways: [
      'Respect pay jumps while a short stack is still in, and press as the chip leader.',
      'When early seats disappear, the first player to act has fewer opponents behind and can often open wider.',
      'With two players left, the bubble effect disappears and chip value becomes simple again.',
    ],
    mythBuster: {
      myth: 'At a four-handed final table, the first player to act should still play a tight early-position range.',
      truth: 'With only three players behind, that seat is like the cutoff at a full table. Playing too tightly lets the fast blinds shrink your stack.',
    },
    beginnerTrap:
      'Getting nervous about the prize jumps three-handed and folding almost every hand while others take your blinds.',
    proTip:
      'Each time a player is knocked out, rename the seats in your head: “Five left, so the first seat is now the hijack.”',
    lingoSlugs: ['icm', 'dealer-button', 'rfi', 'fold-equity'],
    quickCheck: {
      prompt: 'At a four-player table, how often do you post the big blind if all four stay seated?',
      options: [
        'Once every nine hands',
        'Once every four hands',
        'Every other hand',
      ],
      answerIndex: 1,
      feedback: 'The button travels one seat each hand. With four players, the blinds reach you again after four hands.',
    },
  },

  // ═════════════════════════════════════════════════════════════════════════
  // COURSE 5.3: MANAGE YOUR BUDGET AND FOCUS
  // ═════════════════════════════════════════════════════════════════════════

  'play-budget': {
    phaseNumber: 5,
    headline: 'Set a Play Budget',
    summary:
      'Decide in advance what you can afford to spend and where you will stop. A buy-in guideline cannot guarantee that funds will last.',
    workedExample:
      'Set aside a fixed number of play credits before a practice session. Keeping that total separate makes it easier to recognize when the session should end.',
    durationMin: 7,
    sections: [
      {
        heading: 'Start With What You Can Afford to Lose',
        paragraphs: [
          'This Academy uses play credits. Set time and spending limits before practice. Real-money poker is gambling for adults only. Check local law and venue rules. Being 18 is not enough in Nevada casinos, where players must be at least 21.',
          'Poker for real money is gambling. Your poker budget must be money you can afford to lose, kept separate from rent, bills, food and savings. Decide the amount before you play, not during a session.',
        ],
      },
      {
        heading: 'Buy-In Guidelines',
        paragraphs: [
          'Players often keep a poker budget, called a bankroll, that is many times the size of one buy-in. Swings are large, so risking a big share of your budget in one session can end it on one bad night.',
        ],
        bullets: [
          'Cash games: A common guideline is 20 to 30 buy-ins for the stakes you play. A 1/2 game with a 200 buy-in would call for 4,000 to 6,000.',
          'Tournaments: A common guideline is 50 to 100 buy-ins or more, because only a few players finish in the prizes and long stretches without a prize are normal.',
          'Move down when you fall short: If your budget drops below the guideline, play smaller stakes or take a break. Never move up to win losses back.',
        ],
        mathBox: {
          formula: 'Estimated risk of losing the entire bankroll at fixed stakes',
          inputs: 'Model assumptions per 100 hands: average gain of 5 big blinds, standard deviation of 80. One buy-in is 100 big blinds.',
          result: `About ${ROR_20BI} with 20 buy-ins and ${ROR_30BI} with 30. These estimates assume continued play at the same stakes. Changing the assumptions changes the risk.`,
        },
      },
      {
        heading: 'Guidelines Are Not Guarantees',
        paragraphs: [
          'These risk estimates assume a positive long-term win rate. Nobody can promise that result. Count any spending as entertainment and stop when you reach your limit.',
          'Fear of losing money can affect a decision. Poker players call this playing with scared money. If losing a buy-in would worry you, stop playing.',
        ],
      },
    ],
    keyTakeaways: [
      'Only play for real money with money you can afford to lose, kept apart from bills and savings.',
      'Common guidelines are 20 to 30 buy-ins for cash games and 50 to 100 or more for tournaments.',
      'Move down or pause when your budget shrinks. A guideline cannot guarantee your money will last.',
    ],
    mythBuster: {
      myth: 'A winning player only needs 3 to 5 buy-ins, because they will win most sessions.',
      truth: 'Even strong players can lose several buy-ins in a row. A small budget can run out before skill has time to show.',
    },
    beginnerTrap:
      'Moving up to higher stakes after losing two buy-ins to try to win them back quickly. That is called chasing losses.',
    proTip:
      'Practice the same discipline with play credits in Smarter.Poker. Set a session amount and stop when it is used. Habits built in practice carry over.',
    lingoSlugs: ['buy-in', 'variance', 'play-credit', 'tilt'],
    quickCheck: {
      prompt: 'You used the play credits you set aside for this session. What follows your budget?',
      options: [
        'Double the limit to recover the loss.',
        'Keep playing until you win a pot.',
        'End the session at the limit you set.',
      ],
      answerIndex: 2,
      feedback: 'A limit is useful when it tells you when to stop. Set it before the result of the next hand can influence you.',
    },
  },

  'ups-and-downs': {
    phaseNumber: 5,
    headline: 'Expect Ups and Downs',
    summary:
      'Even a hand that is ahead can lose when the next card arrives. A handful of results tells you little about the quality of your decisions.',
    workedExample:
      'You get two aces in before the flop and lose to a smaller pair. The smaller pair can win sometimes even when the aces started ahead.',
    durationMin: 7,
    sections: [
      {
        heading: 'Favorites Lose Often',
        paragraphs: [
          'Variance measures how much results fluctuate around the average. Suppose a coin lands heads 55% of the time. Heads has an edge at even odds, yet tails can still come up more often in ten flips.',
        ],
        bullets: [
          'Aces against kings before the flop: The kings still win about 18% of the time, a little less than 1 time in 5.',
          `A flush draw on the flop: with nine outs, you hit by the river about ${FLUSH_DRAW_BY_RIVER} of the time. Completing a draw does not guarantee a win.`,
          'Losing a hand says nothing on its own about whether your decision was right.',
        ],
      },
      {
        heading: 'Even Over Many Hands',
        paragraphs: [
          'Measure results in big blinds per 100 hands. Imagine independent blocks of 100 hands with an average gain of 5 big blinds and a standard deviation of 80. A normal model estimates the spread of results.',
        ],
        bullets: [
          `After 10,000 hands: the model predicts a gain of ${num(SAMPLE_10K.mean, 0)} big blinds on average. About 95% of results fall between ${BB_10K_LOW} behind and ${BB_10K_HIGH} ahead. About ${BEHIND_10K_PCT} finish behind.`,
          `After 100,000 hands: The chance of being behind falls to about ${BEHIND_100K_PCT}.`,
        ],
        mathBox: {
          formula: 'Chance a strong winning player is still behind',
          inputs: 'Per 100 hands: mean gain of 5 big blinds, standard deviation of 80',
          result: `After 10,000 hands: about ${BEHIND_10K_PCT}. After 100,000 hands: about ${BEHIND_100K_PCT}.`,
        },
      },
      {
        heading: 'Why Luck Keeps Games Going',
        paragraphs: [
          'A beginner can win a session against a much stronger player. A lucky river changes who takes the pot, even if both players made sound decisions. The result alone cannot tell you who played better. Review the information each player had when the chips went in.',
        ],
        bullets: [
          'Do not change a sound plan because of one bad night.',
          'Judge your play by reviewing decisions, which the next lesson teaches, not by one session’s result.',
        ],
      },
    ],
    keyTakeaways: [
      'Strong hands lose often. Aces lose to kings about 1 time in 5.',
      `Even a strong player can be behind after 10,000 hands, about ${BEHIND_10K_PCT} of the time in this lesson’s example.`,
      'Short-term results are noisy, so judge decisions rather than single sessions.',
    ],
    mythBuster: {
      myth: 'If I lose three sessions in a row, my strategy must be broken.',
      truth: 'Strong players lose three sessions in a row regularly. Review your decisions before changing a sound plan.',
    },
    beginnerTrap:
      'Making angry changes after two bad beats, such as calling everything or refusing to play strong draws at a good price.',
    proTip:
      'Think of your poker as one very long session broken up by sleep. Tonight’s result is a tiny part of it.',
    lingoSlugs: ['variance', 'expected-value', 'equity', 'bad-beat'],
    quickCheck: {
      prompt: 'Your pair of aces loses to a smaller pair after the chips go in before the flop. What does that result show?',
      options: [
        'A hand that starts ahead can still lose.',
        'The smaller pair started ahead.',
        'Every future pair of aces should be folded.',
      ],
      answerIndex: 0,
      feedback: 'The shared cards can change which hand leads. One result does not tell you which hand was stronger at the start.',
    },
  },

  'review-the-decision': {
    phaseNumber: 5,
    headline: 'Review the Decision',
    summary:
      'Write down what you knew when you acted. Only then look at the outcome, so one lucky or unlucky card does not decide your verdict.',
    workedExample:
      'You called on the turn with good odds but missed on the river. Review the price and the cards left to come at the moment you called.',
    durationMin: 6,
    sections: [
      {
        heading: 'Decisions and Results Are Different',
        paragraphs: [
          'Separate each decision from the result of the hand. A sound play can lose, and a mistake can win. Judging a decision solely by its outcome is called results-oriented thinking. It slows learning.',
        ],
        bullets: [
          'Good decision, good result: Aces against kings, all-in before the flop, and the aces hold. Enjoy it and move on.',
          'Good decision, bad result: The same all-in, but a king arrives on the river. No regret. You would make the same choice again.',
          'Bad decision, bad result: You call a pot-sized river bet with only a 10% chance to win and no chance to tie. You lose. You needed to win one time in three to break even.',
          'Bad decision, good result: You call a pot-sized all-in on the turn with only four outs and hit on the river. Winning can make an expensive mistake feel right. Would you still call if you could hide the river?',
        ],
      },
      {
        heading: 'How to Grade a Hand',
        paragraphs: [
          'Cover up the river card and the result. Ask only about what you knew when you acted:',
        ],
        bullets: [
          'Did my action before the flop fit my seat and my cards?',
          'Did I read the board and think about the hands my opponent could have?',
          'What did I expect my bet to achieve? If I called, did my chances justify the price?',
          'Use those checks as a starting point. Compare other plays before you look at the result.',
        ],
      },
    ],
    keyTakeaways: [
      'Judge a hand by the decision you made with the information you had, not by the final card.',
      'Watch for bad decisions that happened to win. They teach the wrong lesson.',
      'Cover the result when you review so hindsight does not color your verdict.',
    ],
    mythBuster: {
      myth: 'If I folded jacks to a very tight player’s four-bet and a jack came on the flop, my fold was a mistake.',
      truth: 'You could not know the flop. Against mostly aces and kings, folding can be sound if the price is poor.',
    },
    beginnerTrap:
      'Asking to see the cards that would have come after you folded, called rabbit hunting, and then blaming yourself for cards you could not have known.',
    proTip:
      'Score each session on how well you followed your plan, not on chips won or lost.',
    lingoSlugs: ['expected-value', 'variance', 'pot-odds', 'bad-beat'],
    quickCheck: {
      prompt: 'You call on the turn with a draw, then miss on the river. What should you use to review the call?',
      options: [
        'Only the river card you actually saw',
        'The price and chances you knew on the turn',
        'Only whether you won the last hand',
      ],
      answerIndex: 1,
      feedback: 'Judge the decision using information available when you made it. The river was still unknown.',
    },
  },

  'know-when-to-pause': {
    phaseNumber: 5,
    headline: 'Know When to Pause',
    summary:
      'If frustration, fatigue or excitement starts changing your choices, sit out a hand. Set a time and spending limit before you start.',
    workedExample:
      'You notice you want to raise the next hand just to win back the last pot. Use the sit-out button and take a break before another decision.',
    durationMin: 7,
    sections: [
      {
        heading: 'Four Kinds of Tilt',
        paragraphs: [
          'Tilt means letting emotion, not judgment, make your poker decisions. It does not only come from anger. Watch for four common kinds:',
        ],
        bullets: [
          'Bad-beat tilt: You lose a big pot to a lucky card and feel the chips are owed back to you. This leads to angry bluffs and loose calls.',
          'Mistake tilt: You make an error and keep replaying it in your head, then make more errors in the next hands.',
          'Entitlement tilt: You feel you deserve to win because you studied more than the other players, and get frustrated when they win anyway.',
          'Winner’s tilt: After a big win you feel unbeatable, start playing weak hands and give the winnings back. Chips you won an hour ago are just as real as the ones you started with.',
        ],
      },
      {
        heading: 'Your Guardrails',
        paragraphs: [
          'You cannot switch off emotions, but you can plan for them:',
        ],
        bullets: [
          'Stop-loss: Before playing, set a loss limit within your entertainment budget. Never risk money you need. Stop as soon as you reach your limit, or sooner.',
          'Reset: After a painful hand or a mistake, sit out or step away. Breathe slowly. If the urge to chase losses persists, end the session and seek support.',
          'Warning signs: Acting faster than usual, muttering at opponents, feeling hot or tense, or suddenly wanting to play a weak hand. Any of these is a signal to pause.',
        ],
      },
      {
        heading: 'When Playing Stops Being Fun',
        paragraphs: [
          'Playing poker for money is gambling. Only play with money you can afford to lose. Keep rent, food, bills and savings out of your poker budget. Set a limit before you play and stick to it. Real-money play is for adults only. Check local law and venue rules first. At 18 you cannot play in a Nevada casino. The minimum age there is 21. Here in the Academy you practice with play credits.',
          'Watch for chasing losses, hiding the time or money you spend, borrowing to play or feeling unable to stop. If you recognize these signs in yourself or someone close to you, reach out for support. In the United States, the National Problem Gambling Helpline is available 24 hours a day. Call or text 1-800-MY-RESET, or chat at ncpgambling.org/chat. Outside the United States, look for a local gambling support service.',
        ],
        bullets: [
          'Set a money limit and a time limit before every session, and stop when you reach either one.',
          'Ask the venue or regulator about self-exclusion. This lets you request a ban on your own play. Check which sites and venues it covers and how long it lasts.',
          'Taking a long break, or deciding real-money play is not for you, is always a good decision.',
        ],
      },
    ],
    keyTakeaways: [
      'Know the four kinds of tilt: bad-beat, mistake, entitlement and winner’s tilt.',
      'There is no such thing as “house money.” Chips you won are as real as the chips you started with.',
      'Set a stop-loss and a time limit before every session and keep them.',
      'Only play with money you can afford to lose. If play stops being fun or feels hard to control, free help is available in the United States at 1-800-MY-RESET (1-800-697-3738).',
    ],
    mythBuster: {
      myth: 'You should stay at the table until you win your losses back so you finish the night even.',
      truth: 'Playing tired and upset to get even is how small losses become big ones. Leaving at your limit with your discipline intact is a success.',
    },
    beginnerTrap:
      'Winner’s tilt: loosening up after a good first hour because “I’m playing with profit,” then giving it all back.',
    proTip:
      'Use the Smarter.Poker mental game drills to practice spotting tilt before it costs you a hand.',
    lingoSlugs: ['tilt', 'variance', 'bad-beat'],
    quickCheck: {
      prompt: 'You want to raise the next hand just to win back the pot you lost. What can help right now?',
      options: [
        'Raise before looking at your cards.',
        'Sit out and take a break.',
        'Increase your spending limit.',
      ],
      answerIndex: 1,
      feedback: 'The urge to chase a loss is a cue to pause. A break gives you time to return to your usual decisions.',
    },
  },

  'prepare-and-reflect': {
    phaseNumber: 5,
    headline: 'Prepare and Reflect',
    summary:
      'Before playing, pick one skill to practice. After the session, write down one hand you would like to understand better.',
    workedExample:
      'Before sitting down, choose one goal, such as checking the amount to call. Afterwards, find one hand where that habit made a difference.',
    durationMin: 6,
    sections: [
      {
        heading: 'A Five-Minute Warm-Up',
        paragraphs: [
          'Spend five quiet minutes before every session:',
        ],
        bullets: [
          'Check yourself: Are you rested, fed and calm? If you are exhausted, angry or distracted, skip the session or do some practice drills instead.',
          'Pick one focus: Choose one habit for today, such as “fold weak hands from early seats” or “count the pot before every call.” One clear goal is easier to practice than several vague ones.',
          'Warm up: Try a few quick spots in Smarter.Poker training, such as starting hands or pot odds.',
          'Set your limits: Choose a stop time and the stop-loss from Lesson 5.3.4 before the first hand.',
        ],
      },
      {
        heading: 'During and After the Session',
        paragraphs: [
          'About every 30 minutes, ask yourself: “Am I still thinking through each decision, or am I playing on autopilot?”',
          'After you finish, take ten minutes to review your decisions independently of how many chips you won or lost.',
        ],
        bullets: [
          'Pick two or three hands where you were unsure. You will learn how to record them in Lesson 5.4.2.',
          'Write one thing you did well and one thing to improve next time in your session notes.',
          'Then put poker aside so you come back fresh.',
        ],
      },
    ],
    keyTakeaways: [
      'Before you play: check how you feel, pick one focus and set your limits.',
      'During play: check every 30 minutes that you are still thinking, not on autopilot.',
      'After play: review two or three hands and note one strength and one thing to work on.',
    ],
    mythBuster: {
      myth: 'Getting better at poker takes hours of study every night.',
      truth: 'A short warm-up and an honest review of a few hands after each session add up quickly.',
    },
    beginnerTrap:
      'Playing a very long session while tired and distracted, and giving back what you won in the last hour.',
    proTip:
      'Keep your daily practice small and steady. Five focused minutes of training on most days beats one long session a month.',
    lingoSlugs: ['tilt', 'pot-odds', 'variance'],
    quickCheck: {
      prompt: 'Your practice goal was checking the amount to call. What is a useful note after the session?',
      options: [
        'One hand, the price you faced and how you decided',
        'Only your final chip count',
        'Only the biggest pot someone else won',
      ],
      answerIndex: 0,
      feedback: 'A specific hand shows how you used the skill and what to watch for next time.',
    },
  },

  // ═════════════════════════════════════════════════════════════════════════
  // COURSE 5.4: REVIEW HANDS AND PLAY FOR REAL
  // ═════════════════════════════════════════════════════════════════════════

  'hand-checklist': {
    phaseNumber: 5,
    headline: 'Use a Hand Checklist',
    summary:
      'Before acting, check your seat, the price, the pot and the hands that could beat you. Repeat the check whenever a new shared card arrives.',
    workedExample:
      'On the flop, silently check your position, hand and price. Keep your cards private. On the turn, repeat the check before acting.',
    durationMin: 7,
    sections: [
      {
        heading: 'Before the Flop',
        paragraphs: [
          'This checklist gathers the course into a few questions you can ask on every hand. You do not need fancy plays to do well against beginner and low-stakes players. Avoiding big mistakes is most of the job.',
        ],
        bullets: [
          'Where am I sitting? Early seats need stronger hands. Late seats can play more (Course 3.2).',
          'What happened before me? Folds, limps or a raise change what you need (Course 3.3).',
          'Does my hand fit this position and action? As a beginner outside the blinds, usually open with a raise or fold. King-eight offsuit in the cutoff is easy to dominate against an early raise.',
          'How deep are the stacks? Count your stack and your opponent’s in big blinds.',
        ],
      },
      {
        heading: 'On Every New Card',
        paragraphs: [
          'Ask these again on the flop, the turn and the river:',
        ],
        bullets: [
          'What do I have now, and what could beat me? Read the board for pairs, straights and flushes (Course 4.1).',
          `What does a call cost? With no rake or further betting, compare your equity to the break-even point. A one-third pot bet needs ${CAP_THIRD_POT_REQ}, half pot ${CAP_HALF_POT_REQ}, two-thirds pot ${CAP_TWO_THIRDS_REQ} and full pot ${CAP_FULL_POT_REQ}.`,
          'Who am I playing against? Look at how often they call, fold and raise (Course 5.1).',
          'Why bet? On the river, name worse hands likely to call for value or better hands likely to fold to a bluff. If neither seems likely, consider checking.',
        ],
      },
      {
        heading: 'Three Habits to Practice',
        paragraphs: [
          'Use these three habits as a starting point for your next session.',
        ],
        bullets: [
          'Be selective. Stronger starting hands help you avoid difficult decisions later.',
          'Bet for value when weaker hands are likely to call, especially against frequent callers.',
          'Take a big raise seriously when a player rarely raises. With one pair, weigh the price against their likely hands (Lesson 4.3.5).',
        ],
      },
    ],
    keyTakeaways: [
      'Before the flop, check your seat, the action before you, your hand and the stacks.',
      'On every new card, check your hand, what could beat you, the price, your opponent and the purpose of any bet.',
      'Start with good hands, bet your strong ones and respect big raises.',
    ],
    mythBuster: {
      myth: 'Simple, solid poker is too predictable to win.',
      truth: 'A consistent starting strategy helps you notice repeated mistakes and adjust to them. It cannot guarantee a profit.',
    },
    beginnerTrap:
      'Abandoning solid fundamentals to copy wild bluffs from televised high-stakes games.',
    proTip:
      'Keep this checklist in your Pocket Cheat Sheet and read it during your warm-up until the questions come automatically.',
    lingoSlugs: ['rfi', 'pot-odds', 'value-bet', 'exploitative-play'],
    quickCheck: {
      prompt: 'A new turn card appears. Which part of your flop checklist should you revisit?',
      options: [
        'Which hands the new board makes possible',
        'Only who won the previous pot',
        'Only your original seat number',
      ],
      answerIndex: 0,
      feedback: 'The turn can complete a draw or give someone a better pair. Read the new board before acting.',
    },
  },

  'record-a-hand': {
    phaseNumber: 5,
    headline: 'Record a Hand',
    summary:
      'Write down the positions, stack sizes, cards and actions in order. Include the amount of each bet so you can reconstruct your decision later.',
    workedExample:
      'Record “button raises to 6, big blind calls.” This preserves both who acted and the amount. “I had a big pot” leaves too little to review.',
    durationMin: 6,
    sections: [
      {
        heading: 'Record the Action in Order',
        paragraphs: [
          'Between hands, jot down the key details while you remember them. Here is an example from a game without rake.',
          'The blinds are 1 and 3. You and the big blind start with 300 chips each. It folds to you in the cutoff and you raise to 12 with the ace of hearts and queen of diamonds. The button and small blind fold. The big blind calls.',
          'The pot is 25 chips, counting the folded small blind. The flop is queen of spades, nine of spades and four of diamonds. The big blind checks. You bet 18 and the big blind calls. The pot is now 61.',
        ],
        cards: { hero: ['Ah', 'Qd'], board: ['Qs', '9s', '4d'] },
      },
      {
        heading: 'Stop the Note at Your Decision',
        paragraphs: [
          'The turn is the two of clubs. The big blind checks, you bet 45 and the big blind raises to 135. It costs 90 more to call. Your note now contains enough information to replay that decision.',
        ],
        bullets: [
          'Include the stakes, both stacks, the seats, your cards, the board and the amount of each bet.',
          'Write a raise as its total, such as “raises to 135.”',
          'Note what you observed about your opponent, such as “called three flops and raised once.”',
          'Put the result at the end so you can first consider what you knew when you acted.',
          'Save notes in Session Notes, or upload full histories to the Hand History Analyzer for deeper review.',
        ],
      },
    ],
    keyTakeaways: [
      'Record the stakes, starting stacks, seats, cards and actions in order.',
      'Include how much it cost to continue when the decision reached you.',
      'Log the hands where you were unsure, not just the biggest pots.',
    ],
    mythBuster: {
      myth: 'The winner and the size of the final pot tell the whole story.',
      truth: 'Bet sizes and stack sizes at the time tell you which choices each player had.',
    },
    beginnerTrap:
      'Writing “big raise” without an amount makes it hard to work out the price later.',
    proTip:
      'If you cannot remember a detail, label it as an estimate in your note.',
    actionLinks: [
      {
        label: 'Open Hand History Analyzer',
        href: '/hub/training/hand-history-upload',
      },
      {
        label: 'Save Hand In Session Notes',
        href: '/hub/training/session-notes',
      },
    ],
    lingoSlugs: ['effective-stack', 'villain', 'pot-odds', 'showdown'],
    quickCheck: {
      prompt: 'Which note would help you replay a decision later?',
      options: [
        'It was a large pot.',
        'I played a good hand.',
        'Button raised to 6 and big blind called, with 60 chips behind each.',
      ],
      answerIndex: 2,
      feedback: 'Positions, bet sizes and remaining stacks help reconstruct what each player could do next.',
    },
  },

  'five-common-decisions': {
    phaseNumber: 5,
    headline: 'Practice Five Common Decisions',
    summary:
      'Work through five decisions and choose an action before reading the explanation. In each one, name the price or the weaker hand that could call you.',
    workedExample:
      'First identify the strongest hand you can make from the displayed cards. Then compare the price to continue before choosing a practice action.',
    durationMin: 9,
    sections: [
      {
        heading: 'Hand 1: A Draw and a Price',
        paragraphs: [
          `You have A♥ 5♥ on K♥ 9♦ 4♥ 2♣. The pot was 30 big blinds and your opponent bets 10. Calling 10 would make the pot 50, so you need to win ${CAP_THIRD_POT_REQ} of the time to break even if there is no more betting.`,
          'Nine hearts make a flush. Three more threes make a straight. That is about 26% to complete a draw. Call if you estimate over 20% equity after accounting for possible losses and ties.',
        ],
        cards: { hero: ['Ah', '5h'], board: ['Kh', '9d', '4h', '2c'] },
        mathBox: {
          formula: 'Hand 1: count cards that complete a flush or a straight',
          inputs: 'Four hearts are visible. Count the nine remaining hearts and only the three non-heart threes, since the three of hearts already counts.',
          result: `12 of 46 unseen cards complete a flush or straight, about ${pct(12 / 46)}. The chance of completing a draw and the chance of winning the pot can differ.`,
        },
      },
      {
        heading: 'Hand 2: A Small Bet on a Dry Flop',
        paragraphs: [
          'You raise A♠ J♦ from the hijack to 2.5 big blinds and the big blind calls. The pot is 5.5. The flop is K♦ 7♣ 2♠: no one can make a flush or straight on the turn.',
          `You have ace high. As a pure bluff, a bet of 1.8 into 5.5 needs about ${CAP_THIRD_BLUFF_BE} folds to break even. You may still win after a call. Checking also has value.`,
        ],
        cards: { hero: ['As', 'Jd'], board: ['Kd', '7c', '2s'] },
      },
      {
        heading: 'Hand 3: Three of a Kind on a Busy Board',
        paragraphs: [
          'You call a raise on the button with 8♥ 8♣. The flop is J♠ 9♠ 8♦, and you have three eights. The raiser bets 4 into 6.5.',
          'Consider raising for value if top pair, second pair or draws will call. A spade or a ten could change the action. Queen-ten, ten-seven and higher sets already beat you. Consider how often those hands would raise again.',
        ],
        cards: { hero: ['8h', '8c'], board: ['Js', '9s', '8d'] },
      },
      {
        heading: 'Hands 4 and 5: Keep the Pot Small, Then Bet the River',
        paragraphs: [
          'Hand 4: You open Q♠ T♠ on the button and the big blind calls. The flop is Q♦ 8♣ 3♠. You bet small and get called. The turn is the 4♥ and the big blind checks. Checking back keeps the pot manageable with top pair and a medium kicker, as Lesson 4.3.4 taught.',
          'Hand 5: The river is the 2♦ and the big blind checks again. Ace-five and six-five now make straights, but weaker queens, eights and small pairs can still call. A medium value bet of about half the pot is reasonable. Consider folding to a big raise from a player who rarely bluffs.',
        ],
        cards: { hero: ['Qs', 'Ts'], board: ['Qd', '8c', '3s', '4h'] },
      },
    ],
    keyTakeaways: [
      'Hand 1: Estimate your equity, then compare it with the price.',
      'Hand 2: On a dry flop the preflop raiser can often win with a small bet.',
      'Hands 3 to 5: Build the pot with strong hands on busy boards, keep it small with medium hands, and look for a river value bet when worse hands can call.',
    ],
    mythBuster: {
      myth: 'Every poker hand needs its own memorized answer.',
      truth: 'These five hands used the same few ideas: the price of a call, board texture, betting for value and keeping the pot small with medium hands.',
    },
    beginnerTrap:
      'Checking back a set of eights on J♠ 9♠ 8♦ without considering a value bet. A free turn could bring another spade or a ten.',
    proTip:
      'For each hand, say your answer out loud before reading the explanation. Then compare your reason with the one given.',
    lingoSlugs: ['outs', 'pot-odds', 'c-bet', 'thin-value-bet'],
    quickCheck: {
      prompt: 'You hold two eights on jack-nine-eight with two spades. Why might you raise a flop bet?',
      options: [
        'Raising prevents a spade on the turn.',
        'A weaker pair or a draw may call while you have three eights.',
        'Calling would turn your set into a pair.',
      ],
      answerIndex: 1,
      feedback: 'A raise can collect value now. Some hands, including queen-ten, already beat your set, so consider which hands will continue.',
    },
  },

  'five-new-situations': {
    phaseNumber: 5,
    headline: 'Practice Five New Situations',
    summary:
      'Compare how your choice changes against different opponents and stack sizes. A fold is a decision you can explain, too.',
    workedExample:
      'A frequent caller checks the river after calling two bets. In another hand a selective player raises the turn. Compare the hands each might hold.',
    durationMin: 9,
    sections: [
      {
        heading: 'Hands 6 to 8: Read the Players',
        paragraphs: [
          'These hands use Phase 4 and Course 5.1 together.',
        ],
        bullets: [
          'Hand 6: You open A♣ K♠ under the gun. The button and both blinds call. On T♦ 8♥ 6♦ the blinds check. Check too. You have two overcards but no immediate draw. The button is still to act. All three opponents must fold for you to win immediately with a bet.',
          'Hand 7: You hold A♦ J♣ on A♠ 9♣ 4♦ 6♥ 2♠. Your opponent called twice and checks the river. They often pay large bets with one pair. Consider betting big for value against weaker aces and nines.',
          'Hand 8: You hold K♠ K♥ on Q♦ 8♣ 5♠ 3♥. A player who only raises sets here check-raises all-in. Calling costs 80 to play for a final pot of 200. Fold. You need 40% equity and only two kings can save you.',
        ],
        cards: { hero: ['Ac', 'Ks'], board: ['Td', '8h', '6d'] },
      },
      {
        heading: 'Hands 9 and 10: Tournament Spots',
        paragraphs: [
          'These two hands use Course 5.2.',
        ],
        bullets: [
          'Hand 9: Far from the bubble, it folds to your button with K♥ 8♥ and 10 big blinds. The chart suggests a shove. With a one-big-blind ante, winning 2.5 big blinds adds 25% to your stack. If called, you see all five board cards.',
          `Hand 10: Four players remain. Prizes are 50, 30 and 20. Ignore blinds, antes and ties for this model. Stacks are 4,500, 3,000, 2,000 and 500. The leader shoves. You have 3,000 and A♦ J♠ with an estimated 55% chance to win. Fold. The prize model requires about ${BUBBLE_ICM_REQ} to call, even though 55% would gain chips on average.`,
        ],
        cards: { hero: ['Kh', '8h'] },
      },
    ],
    keyTakeaways: [
      'Hands 6 and 7: Bluff less into several opponents. Consider larger value bets against opponents who call large bets too often.',
      'Hand 8: A sudden raise from a tight, passive player can mean one pair, even kings, is beaten.',
      `Hands 9 and 10: Stack sizes and prize payouts can change your decision. The ${BUBBLE_ICM_REQ} threshold applies to this example.`,
    ],
    mythBuster: {
      myth: 'Winning poker is mostly about big bluffs and amazing reads.',
      truth: 'Look at these hands again: most of the profit came from steady habits, such as giving up with nothing, value betting callers, folding to quiet players’ raises and respecting the bubble.',
    },
    beginnerTrap:
      'Calling with ace-jack in Hand 10 because it feels too strong to fold, and finishing fourth with nothing while the 500-chip stack reaches the prizes.',
    proTip:
      'Practice similar spots in the Felt Lab, then move on to the graduation lesson and the final exam.',
    lingoSlugs: ['exploitative-play', 'icm', 'fold-equity', 'value-bet'],
    quickCheck: {
      prompt: 'You hold ace-king on ten-eight-six against three opponents. What makes a bluff less likely to win immediately?',
      options: [
        'Ace-king cannot legally bet without a pair.',
        'Checking gives up the pot automatically.',
        'All three opponents must fold.',
      ],
      answerIndex: 2,
      feedback: 'Several players can hold pairs or draws on this board. Checking keeps your cards when nobody has bet.',
    },
  },

  'first-real-session': {
    phaseNumber: 5,
    headline: 'Play Your First Real Session',
    summary:
      'Bring the whole course to one real game. Plan your budget, stakes and focus before you sit down, run your checklist on every hand, stop at your limits and review a few decisions afterward.',
    workedExample:
      'Before a 1/2 cash game, you set aside money you can afford to lose, decide to stop after two hours or after losing one buy-in, and choose one focus: fold weak hands from early seats. You play, stop on time and write down two hands to review.',
    durationMin: 10,
    sections: [
      {
        heading: 'The Whole Course in One Session',
        paragraphs: [
          'You began by learning to read a card. Now put the five phases together in one session. You can rehearse the entire plan with play credits, from choosing your seat to reviewing the last hand you played.',
        ],
        bullets: [
          'Phase 1: The cards, hand rankings, blinds, the deal, the five actions, chips in big blinds and where you sit.',
          'Phase 2: The language of the table, how to act clearly in a live game, good manners and what to expect on your first visit.',
          'Phase 3: Which starting hands to play from each seat, what to do when someone raises, and how to work out the price of a call.',
          'Phase 4: Reading the flop, turn and river, betting with a purpose, and knowing when to slow down or fold.',
          'Phase 5: Reading opponents, tournament stacks, budgets, tilt and reviewing your hands.',
        ],
      },
      {
        heading: 'Before You Sit Down',
        paragraphs: [
          'Make your plan at home, when nothing is at stake yet.',
        ],
        bullets: [
          'Budget: Use the budget from Lesson 5.3.1. For a real-money game, it must be money you can afford to lose, never money meant for rent, bills, food or savings.',
          'Game and stakes: Only choose a game that fits your budget and time. You can leave a cash game between hands. A tournament may run for hours.',
          'Limits: Write down a stop time and a stop-loss, such as one or two buy-ins.',
          'One focus: Pick one skill for the session, such as folding weak hands from early seats.',
          'Readiness: Real-money poker is for adults only. Check local law and venue rules. At 18 you are too young to play in Nevada casinos. The minimum there is 21. Bring photo ID. You can always practice with play credits instead. Skip the session if you feel rushed, tired or upset.',
        ],
      },
      {
        heading: 'At the Table',
        paragraphs: [
          'Choose a comfortable table and watch a hand before you take your seat (Lesson 5.1.5). Then follow the same routine on every hand:',
        ],
        bullets: [
          'Run the hand checklist from Lesson 5.4.1 before every action.',
          'Be selective in early position. You can open more hands on the button because you act last after the flop.',
          'Against frequent callers, look for value bets with strong hands and bluff less often.',
          'When someone who rarely raises makes a large raise, consider what beats you. Fold if the price is too high for your equity.',
          'Track the pot so you always know the price before you call.',
          'Say your action clearly, move your chips in one motion, and ask the dealer whenever you are unsure of a rule or the amount (Phase 2).',
        ],
      },
      {
        heading: 'When to Stop',
        paragraphs: [
          'Stop when you reach your stop time or your stop-loss, whatever just happened. Stop early if you notice tilt: chasing a lost pot, acting fast, feeling angry, or feeling unbeatable after a big win (Lesson 5.3.4).',
          'You can play well and still lose a session. Variance is real, and one session tells you almost nothing about your skill (Lesson 5.3.2). If playing stops being fun or feels hard to control, take a break. Lesson 5.3.4 lists free, confidential help.',
        ],
      },
      {
        heading: 'After the Session',
        paragraphs: [
          'Spend ten minutes before you think about the final result:',
        ],
        bullets: [
          'Record two or three hands where you were unsure, using the format from Lesson 5.4.2.',
          'Grade each one by the decision you made with what you knew, not by the result (Lesson 5.3.3).',
          'Write one thing you did well, one thing to improve and your focus for next time.',
        ],
      },
      {
        heading: 'Keep Growing',
        paragraphs: [
          'Graduating is the start of your poker journey, not the end. Players keep improving the same way you learned here: a little practice, honest review and one focus at a time.',
        ],
        bullets: [
          'Keep practicing in Smarter.Poker training games and at Club Arena tables with play credits.',
          'Review your hands in Session Notes and the Hand History Analyzer.',
          'Revisit the Pocket Cheat Sheet and reread any lesson that matches a mistake you keep making.',
          'If your budget no longer covers the stakes comfortably, move down or stop. You never need to move up.',
        ],
      },
    ],
    keyTakeaways: [
      'Plan before you play: a budget you can afford to lose, small stakes, a stop time, a stop-loss and one focus.',
      'At the table, run your checklist on every hand, play tight from early seats, value bet callers and respect big raises.',
      'Stop at your limits or at the first sign of tilt, then review a few hands by their decisions, not their results.',
      'Nobody wins every session, and no course can promise profit. Keep practicing, reviewing and learning.',
    ],
    mythBuster: {
      myth: 'After finishing a course, I should win my first real session.',
      truth: 'Even good decisions lose sessions because of variance. Judge your first session by how well you followed your plan, not by the money.',
    },
    beginnerTrap:
      'Sitting down without a stop-loss and deciding when to leave only after you are losing. Make that decision at home, before the first hand.',
    proTip:
      'Write your plan on a small card or in your phone notes before you leave home: budget, stop time, stop-loss and today’s focus. Read it once more when you sit down.',
    lingoSlugs: ['buy-in', 'cash-game', 'tilt', 'variance'],
    quickCheck: {
      prompt: 'During your first real session, you reach the stop-loss you set before you sat down, and you feel sure the next hour will win it back. What does your plan say?',
      options: [
        'End the session and review a few hands later.',
        'Stay until you are even again.',
        'Move to a bigger game to recover faster.',
      ],
      answerIndex: 0,
      feedback: 'You set the limit before the session so that a losing streak would not decide for you. Stop, then review your decisions later.',
    },
  },
});
