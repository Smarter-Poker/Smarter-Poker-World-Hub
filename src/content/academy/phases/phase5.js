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
import { PHASE_5_CHOICE_WHY } from '../choiceWhy/phase5.mjs';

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
          'Nit, also called a rock (tight and passive): Folds most hands, waits for very strong cards and gives up easily when the flop misses.',
          'Maniac (very loose and aggressive): Plays many hands and bets and raises often, including with weak hands and bluffs. A milder version is called a LAG, short for loose-aggressive.',
          'TAG (tight and aggressive): Plays a fairly small set of good hands and usually raises or bets with them. This is the style this course has taught you.',
        ],
      },
      {
        heading: 'Watch While You Wait',
        paragraphs: [
          'You fold most hands before the flop, so use that time. Watch who enters, who raises and who shows down weak hands. Write a short note, or remember one word per player.',
        ],
        bullets: [
          'Limps three hands in a row and calls to the river with a small pair: probably a calling station.',
          'Folds for a long time, then raises from an early seat: probably a nit with a strong hand.',
          'Raises and re-raises several players in one round of the table: probably a maniac.',
          'Raises from late seats, folds weak hands and rarely limps: probably a solid TAG.',
        ],
      },
      {
        heading: 'Why This Matters',
        paragraphs: [
          'Some players study a strategy designed to be hard to beat no matter who sits across from them. It is often called GTO, short for game theory optimal. At most beginner and low-stakes tables, you can gain more by noticing one clear habit and adjusting to it. Adjusting to a specific player is called exploitative play.',
          'The next three lessons show the adjustment for each type: calling stations, selective players and frequent raisers.',
        ],
      },
    ],
    keyTakeaways: [
      'Ask two questions about each player: how many hands do they play, and do they mostly call or mostly bet and raise?',
      'The four rough types are calling station (loose and passive), nit (tight and passive), maniac (loose and aggressive) and TAG (tight and aggressive).',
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
          'A calling station’s main mistake is calling too often. You profit from that mistake by betting when your hand is good and checking when it is not.',
        ],
        bullets: [
          'Value bet more: Bet top pair with a good kicker, overpairs, two pair and better on each street. Weaker pairs that this player calls with are paying you.',
          'Bet a little bigger: A calling station often calls a large bet about as readily as a small one, so a bigger value bet can win more.',
          'Bluff much less: A bluff only works when the opponent folds enough, and this player rarely folds. When you miss, check and give up the pot cheaply.',
          'Believe their raises: When a passive player suddenly raises on the turn or river, it usually means a very strong hand. Lesson 4.3.5 showed why one pair can fold here.',
        ],
      },
      {
        heading: 'An Example Hand',
        paragraphs: [
          'You hold A♥ K♦. The board is A♦ 7♥ 2♣. A calling station has already called to the river with weaker aces and with small pairs in earlier hands.',
          'Bet for value on each street. Weaker aces and pairs of sevens or twos may keep calling. If the station suddenly raises, slow down, because that is unusual for them.',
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
          'Lost a pot to a weak call? That call is the mistake that pays you over many hands. Stay calm and keep value betting.',
        ],
      },
    ],
    keyTakeaways: [
      'Against a calling station, value bet more often and a little larger with good hands.',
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
          'Steal their blinds: When a nit is in the small or big blind and everyone folds to you in a late seat, raise with more hands than usual. They will often fold.',
          'Bet when they miss: If a nit calls your raise and then checks a flop that probably missed them, a small continuation bet often wins the pot.',
        ],
        mathBox: {
          formula: 'Price of a blind steal',
          inputs: 'You raise 2.5 big blinds to win the 1.5 big blinds already posted',
          result: `The steal breaks even if the blinds fold ${STEAL_BREAK_EVEN} of the time (2.5 divided by 4), even before counting the pots you win after a call.`,
        },
      },
      {
        heading: 'Respect Their Strong Moves',
        paragraphs: [
          'The other half of the plan matters just as much. When a nit finally raises or re-raises, believe them. A raise of a raise is called a three-bet, and a raise of a three-bet is a four-bet. From a very tight player, these usually mean big pairs or ace-king, and a four-bet is often just aces or kings.',
          'Against that narrow group, even queens or ace-queen can be a fold. After the flop, a sudden raise from a nit usually means two pair or better, so one pair can fold.',
        ],
        bullets: [
          'Do not try to bluff a nit off a hand they have raised with. Their strong range rarely folds.',
          'With a small pocket pair and deep stacks, calling a nit’s raise to try to hit three of a kind can work. You make it on the flop only about 1 time in 8, so you need plenty of chips behind to win when you do.',
        ],
      },
    ],
    keyTakeaways: [
      'Steal blinds from nits and take small pots when they miss.',
      'When a nit raises or re-raises, give them a strong hand and fold hands that are only good, such as one pair.',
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
          'Play stronger hands: Enter pots with hands that make good top pairs, such as ace-jack or better, king-queen and medium or big pairs. The maniac plays many weaker hands, so your top pair is often ahead.',
          'Check and call with strong hands: Against someone who bets almost every time you check, checking a strong hand lets them keep betting their bluffs into you.',
          'Call down a little lighter: Their bets include many bluffs, so a decent pair can be worth calling more often than against a careful player. Still compare the price with the hands you beat.',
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
          'Cut back your own bluffs. A player who loves to bet also tends to call and re-raise.',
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
          'Use what you learned in this course. A table with several loose, relaxed players who limp and call a lot is usually easier than a table full of tight, focused players. Choosing your game this way is called table selection.',
          'In a cardroom you can usually ask the floor to put you on a waitlist for a different table.',
        ],
        bullets: [
          'Seat choice: When you can choose, sit to the left of the most aggressive player so you act after them. Tight, predictable players are less of a problem on your left.',
          'Real cardrooms also take a fee from most pots, called the rake. It is one more reason to avoid calling with hands you would usually fold.',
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
          'Lesson 1.3.5 introduced both formats. In a cash game, the chips stand for money, the blinds stay the same and you can buy more chips between hands. In a tournament, everyone pays an entry fee for a starting stack and plays until they run out of chips or the event ends.',
        ],
        bullets: [
          'Stacks shrink: Blinds rise every level, so a stack that starts deep is measured in fewer and fewer big blinds unless it grows.',
          'Antes: Many tournaments add an ante, often a big blind ante, where the big blind player posts one extra big blind for the whole table. More chips sit in the middle before anyone acts, so winning the blinds is worth more.',
          'Fees: Tournaments usually charge one fee with the entry. Cash games usually take a little rake from each pot.',
          'Prizes: Only the top finishers win prizes, often about the top 10% to 15%. Running out of chips ends your event, so tournament chips are not worth a fixed amount of money.',
          'Raise sizes: As stacks get shorter, tournament players often open smaller, around two to two and a half big blinds.',
        ],
      },
      {
        heading: 'Switch Your Mindset',
        paragraphs: [
          'In a cash game, you can judge each decision by chips won or lost and leave whenever you like.',
          'In a tournament, play solid poker early while the blinds are small. As blinds and antes grow, you need to win pots more often to keep up. Near the prizes, surviving starts to matter, which Lesson 5.2.4 explains.',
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
          'Medium (about 25 to 60 big blinds): Open a little smaller, around two big blinds. Strong high cards gain value. Near 25 big blinds, moving all-in over the raise of a player who opens very often can win the pot. This is called a re-steal.',
          'Short (about 10 to 25 big blinds): Pairs and strong high cards matter most. Hands that need help from the board lose value. Below about 12 big blinds (up to about 14 with antes), moving all-in or folding becomes the main choice.',
          'Danger (under 10 big blinds): There is no room to raise and then fold. When everyone folds to you, moving all-in with a reasonable hand is usually better than waiting.',
        ],
        mathBox: {
          formula: 'M = stack ÷ (small blind + big blind + all antes in one round)',
          inputs: 'Blinds 500/1,000 with a 1,000 big blind ante cost 2,500 per round: 15,000 chips vs 10,000 chips',
          result: `15,000 chips gives M = ${M_15BB}. 10,000 chips gives M = ${M_10BB}. That is how many rounds of the table you can survive without winning a pot.`,
        },
      },
      {
        heading: 'Why Speculative Hands Lose Value',
        paragraphs: [
          'Holding 7♠ 6♠ with 100 big blinds is fine because, when you make a straight, there are plenty of chips left to win. With 18 big blinds, you will usually miss the flop and, even when you hit, there are not enough chips behind to repay the times you missed.',
          'With shorter stacks, prefer hands like ace-nine, king-jack or queen-ten, which make strong top pairs and do well when all the chips go in before the flop.',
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
      'High cards and pairs gain value as stacks shrink, while suited connectors and small pairs lose value.',
    ],
    mythBuster: {
      myth: 'When your stack drops to 12 big blinds, wait patiently for aces or kings.',
      truth: 'Waiting lets the blinds and antes shrink you to a few big blinds, and then your all-in no longer makes anyone fold. Moving in earlier with reasonable hands keeps that pressure.',
    },
    beginnerTrap:
      'Raising to 3.5 big blinds from a 14-big-blind stack, facing an all-in and folding away a quarter of your chips.',
    proTip:
      'Many players treat about 12 big blinds as the last stack size where an all-in still scares bigger stacks into folding. Use it before it is gone.',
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
          'Picture 11 big blinds on the button, with a big blind ante in play. The blinds and ante already put 2.5 big blinds in the middle. If you raise to 2.5 with A♣ 7♦ and get re-raised all-in, you must fold a big part of your stack or call with a hand you did not choose to play for everything.',
          'Moving all-in yourself, called a shove, avoids that problem and helps you in three ways:',
        ],
        bullets: [
          'They fold: The blinds must risk a big part of their own stacks to call, so they fold often. Winning the 2.5 big blinds already in the middle grows an 11-big-blind stack by about 23% with no showdown.',
          'You see every card: When someone calls, you see all five shared cards and nobody can bet you off your hand. Even K♠ 9♠ called by A♦ Q♣ still wins nearly 4 times in 10.',
          `They pay a price: Facing a 12-big-blind shove with 14.5 big blinds already in the middle, the big blind must call 11 more and needs to win ${SHOVE_12BB_POT_CALL_PRICE} of the time just to break even.`,
        ],
        cards: { hero: ['Ac', '7d'] },
        mathBox: {
          formula: 'Big blind’s price to call a 12-big-blind button shove (with a big blind ante)',
          inputs: 'Call 11 more into 14.5 (shove 12 + small blind 0.5 + big blind 1 + ante 1). Final pot 25.5.',
          result: `11 divided by 25.5 is ${SHOVE_12BB_POT_CALL_PRICE}. Many hands cannot win that often, so they fold.`,
        },
      },
      {
        heading: 'Which Hands to Shove at About 10 Big Blinds',
        paragraphs: [
          'Computers have worked out shove-or-fold charts for short stacks. Here is a simplified version for about 10 big blinds with antes when everyone folds to you. Each list is the full shoving range for its seat.',
          'Reading the lists: a plus sign means that hand and every better one of the same kind. 33+ means threes or any higher pair. A7s+ means suited ace-seven up to suited ace-king. ATo+ means offsuit ace-ten up to ace-king.',
        ],
        bullets: [
          'Early Position (UTG, 8 players behind): Tight (about 12%-16%) - 33+, A7s+, ATo+, KTs+, KQo, QTs+, JTs.',
          'Hijack / Cutoff (3-4 players behind): Medium-Wide (about 24%-34%) - 22+, A2s+, A2o+, K5s+, KTo+, Q9s+, QTo+, J9s+, JTo, T9s.',
          'Button (Only 2 blinds left): Very Wide (about 42%-52%) - 22+, A2s+, A2o+, K2s+, K2o+, Q2s+, Q8o+, J5s+, J9o+, T7s+, T9o, 97s+, 86s+, 76s, 65s.',
          'Small Blind (Only 1 blind left): Very wide (about 60%-75%) - most aces, kings, queens, pairs, suited cards and connected offsuit hands.',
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
          'When you shove, opponents can fold and give you the pot. When you call someone else’s shove, nobody can fold, so you only win by having the better hand at showdown. That is why calling ranges are much tighter than shoving ranges.',
          'Near the prizes, both lists get tighter. The next lesson explains why.',
        ],
      },
    ],
    keyTakeaways: [
      'Below about 12 big blinds (up to about 14 with antes), shoving is usually better than a small raise you might have to fold.',
      'A shove wins when everyone folds and still has a chance to win when called. Winning the blinds and ante grows a 10-big-blind stack by about 25%.',
      'Shove more hands from later seats, and call shoves with far fewer hands than you would shove yourself.',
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
          'In a cash game, doubling your chips doubles their value. In a tournament, it does not. Doubling your stack cannot win you more than first prize, but losing your stack drops your prize to nothing.',
        ],
      },
      {
        heading: 'Turning Chips Into Prize Value',
        paragraphs: [
          'Players use a model called ICM, short for Independent Chip Model, to estimate what each stack is worth in prize money. Here is an example with four players left, three places paid, and a prize pool of 100 units split 50, 30 and 20.',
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
          'Big stack: Can raise and shove more often, because medium stacks cannot afford to call without very strong hands.',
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
          'When a very short stack is still in, medium stacks should avoid close all-in fights with bigger stacks until that short stack is knocked out.',
        ],
        bullets: [
          'Chip leader: Put pressure on the medium stacks, who have the most to lose from a close fight.',
          'Medium stack with a short stack still in: Avoid marginal all-ins against bigger stacks, then open up again once the short stack is out.',
          'Heads-up (two players left): The bubble effect disappears, because the remaining prize difference is split by chips alone. Play to win chips again.',
        ],
      },
      {
        heading: 'Fewer Players Means More Hands',
        paragraphs: [
          'As players are knocked out, the early seats disappear first. With four players left, the first player to act sits in what would be the cutoff at a full table, with only three players behind. Lesson 1.4.5 showed that fewer players behind means you can play more hands.',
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
          label: 'Four-Handed, Every Seat Is A Late Seat',
          note: 'As players leave, remove seats from the front of the order. The first player to act four-handed plays like a cutoff.',
        },
      },
    ],
    keyTakeaways: [
      'Respect pay jumps while a short stack is still in, and press as the chip leader.',
      'With fewer players, early seats vanish, so open more hands from every seat.',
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
          'Smarter.Poker uses play credits only, with no real-money gambling, so you can practice here without financial risk. The habits in this lesson are for the day you play a real-money game in a cardroom or online. Real-money gambling is for adults only. Most US cardrooms and casinos require players to be 21, some allow 18, and the rules differ by state and country, so check the local law before you play anywhere for money.',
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
          formula: 'Chance of losing the whole bankroll, for a strong winning player',
          inputs: 'A player who wins 5 big blinds per 100 hands on average, with typical swings, keeping 20 buy-ins vs 30 buy-ins',
          result: `About ${ROR_20BI} with 20 buy-ins and ${ROR_30BI} with 30. A player who is not yet winning will lose any bankroll over time.`,
        },
      },
      {
        heading: 'Guidelines Are Not Guarantees',
        paragraphs: [
          'Those figures assume a proven winning player. A new player is usually not one yet, so a bankroll guideline cannot promise your money will last. Treat what you bring as the cost of entertainment and learning.',
          'A comfortable budget has another benefit. When one buy-in is a small part of it, you can make the right call or bet without fear. Playing afraid of losing the money is called playing with scared money.',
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
      truth: 'Even strong players regularly lose 5 to 10 buy-ins in a row through normal bad luck. A small budget can run out before skill has time to show.',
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
          'The short-term ups and downs of poker are called variance. A coin that lands heads 55% of the time is a good bet, but in ten flips you could easily see more tails than heads. Poker works the same way.',
        ],
        bullets: [
          'Aces against kings before the flop: The kings still win about 18% of the time, a little less than 1 time in 5.',
          `A flush draw on the flop: It completes by the river about ${FLUSH_DRAW_BY_RIVER} of the time, so your top pair loses to it about 1 time in 3.`,
          'Losing a hand says nothing on its own about whether your decision was right.',
        ],
      },
      {
        heading: 'Even Over Many Hands',
        paragraphs: [
          'Players measure results in big blinds won per 100 hands. Here is what happens to a strong player who wins 5 big blinds per 100 hands on average, with typical swings.',
        ],
        bullets: [
          `After 10,000 hands (roughly 330 hours of live play): They expect to be up ${num(SAMPLE_10K.mean, 0)} big blinds, but results often land from ${BB_10K_LOW} behind to ${BB_10K_HIGH} ahead. They are still behind about ${BEHIND_10K_PCT} of the time.`,
          `After 100,000 hands: The chance of being behind falls to about ${BEHIND_100K_PCT}.`,
        ],
        mathBox: {
          formula: 'Chance a strong winning player is still behind',
          inputs: 'Wins 5 big blinds per 100 hands on average, with typical swings',
          result: `After 10,000 hands: about ${BEHIND_10K_PCT}. After 100,000 hands: about ${BEHIND_100K_PCT}.`,
        },
      },
      {
        heading: 'Why Luck Keeps Games Going',
        paragraphs: [
          'In chess, a beginner almost never beats a master, so beginners rarely keep playing masters. In poker, anyone can win on a given night. That luck keeps games lively, and it is why good decisions only show their value over a long time.',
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
          'Each hand has two parts: the decision you made and the result you got. They do not always match. Judging a decision only by its result is called results-oriented thinking, and it slows learning.',
        ],
        bullets: [
          'Good decision, good result: Aces against kings, all-in before the flop, and the aces hold. Enjoy it and move on.',
          'Good decision, bad result: The same all-in, but a king arrives on the river. No regret. You would make the same choice again.',
          'Bad decision, bad result: You call a big raise with a weak hand and lose. Note the mistake and fix it.',
          'Bad decision, good result: You call a huge bet with a 4-out draw at a terrible price and hit on the river. This is the most dangerous box, because winning makes the mistake feel right.',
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
          'Did my bet have a purpose, value or bluff, and did my call pass the price check from Lesson 3.4.3?',
          'If all three answers are yes, it was a good decision, whatever the river brought.',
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
      truth: 'You could not know the flop. Against a range of mostly aces and kings, the fold was sound.',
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
          'Stop-loss: Decide before you sit down how much you are willing to lose in the session, for example two or three buy-ins. When you reach it, stop. No exceptions.',
          'Reset: After a painful hand or a mistake, sit out a hand or step away for a few minutes. Breathe slowly and remind yourself that good decisions pay off over time.',
          'Warning signs: Acting faster than usual, muttering at opponents, feeling hot or tense, or suddenly wanting to play a weak hand. Any of these is a signal to pause.',
        ],
      },
      {
        heading: 'When Playing Stops Being Fun',
        paragraphs: [
          'Poker for real money is gambling. Only play with money you can afford to lose, and never with money meant for rent, bills, food or savings. A limit only works if you set it before you sit down and keep it when you are losing. Real-money gambling is also for adults only: most US cardrooms and casinos require players to be 21, and some allow 18, so check the local law. Smarter.Poker itself uses play credits only.',
          'Some signs that play has become a problem: chasing losses, hiding how much you play or spend, borrowing to play, or feeling unable to stop. If any of these sound familiar, or you are worried about someone close to you, talk to someone. In the United States, the National Problem Gambling Helpline is free and open 24 hours a day: call 1-800-GAMBLER, text 800GAM, or chat at ncpgambling.org/chat. Outside the United States, search for the problem gambling helpline in your country.',
        ],
        bullets: [
          'Set a money limit and a time limit before every session, and stop when you reach either one.',
          'Most cardrooms and gaming regulators offer self-exclusion. You can ask to be barred from playing for a period you choose.',
          'Taking a long break, or deciding real-money play is not for you, is always a good decision.',
        ],
      },
    ],
    keyTakeaways: [
      'Know the four kinds of tilt: bad-beat, mistake, entitlement and winner’s tilt.',
      'There is no such thing as “house money.” Chips you won are as real as the chips you started with.',
      'Set a stop-loss and a time limit before every session and keep them.',
      'Only play with money you can afford to lose. If play stops being fun or feels hard to control, free help is available at 1-800-GAMBLER.',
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
          'When you finish, spend ten minutes reviewing before you look at the chip result:',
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
      'On the flop, say your position, your hand and the price aloud. On the turn, repeat the check with the new card before acting.',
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
          'Is my hand good enough for this seat and this action? If everyone folded to you, raise or fold rather than limp. Avoid weak hands that are easily dominated, such as king-eight facing a raise.',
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
          `What does it cost? Compare the call with the pot. Cheat numbers: a one-third pot bet needs you to win ${CAP_THIRD_POT_REQ} of the time, half pot ${CAP_HALF_POT_REQ}, two-thirds pot ${CAP_TWO_THIRDS_REQ} and a full pot bet ${CAP_FULL_POT_REQ}.`,
          'Who am I playing against? Adjust for calling stations, nits and maniacs (Course 5.1).',
          'Why would I bet? Name a worse hand that calls (value) or a better hand that folds (bluff). If you cannot name either, check (Course 4.2).',
        ],
      },
      {
        heading: 'Three Habits That Win the Most',
        paragraphs: [
          'Most of your long-term results come from three simple habits.',
        ],
        bullets: [
          'Start with good hands: Tighter starting hands keep you out of trouble.',
          'Bet your strong hands: Let weaker hands pay you, especially calling stations.',
          'Respect big raises: When a quiet player suddenly raises big, one pair is often beaten (Lesson 4.3.5).',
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
      truth: 'At beginner and low-stakes tables, opponents make many basic mistakes. Solid play plus small adjustments to each player is enough to do well over time.',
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
          'A good hand note takes about 15 seconds to write between hands. Here is a full example.',
          'The blinds are 1 and 3. You and the big blind start with 300 chips each. You raise to 12 from the cutoff with the ace of hearts and queen of diamonds. The big blind calls and everyone else folds.',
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
          'Add a short note on the opponent, such as “quiet, rarely raises.”',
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
      'Work through five hands and choose an action before reading the explanation. In each one, name the price or the weaker hand that could call you.',
    workedExample:
      'First identify the strongest hand you can make from the displayed cards. Then compare the price to continue before choosing a practice action.',
    durationMin: 9,
    sections: [
      {
        heading: 'Hand 1: A Draw and a Price',
        paragraphs: [
          `You have A♥ 5♥ on K♥ 9♦ 4♥ 2♣. The pot was 30 big blinds and your opponent bets 10. Calling 10 would make the pot 50, so you need to win ${CAP_THIRD_POT_REQ} of the time to break even if there is no more betting.`,
          'Nine unseen hearts make a flush and three non-heart threes make a straight. About 26% beats the 20% price, so call, even though a few of these cards could still lose to a stronger hand.',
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
          'You raise A♠ J♦ from the hijack to 2.5 big blinds and the big blind calls. The pot is 5.5. The flop is K♦ 7♣ 2♠: no flush draw and few straight draws.',
          `You missed, but the big blind often missed too. A small bet of about one-third pot (1.8) only needs them to fold ${CAP_THIRD_BLUFF_BE} of the time to break even, and many of their hands will fold.`,
        ],
        cards: { hero: ['As', 'Jd'], board: ['Kd', '7c', '2s'] },
      },
      {
        heading: 'Hand 3: Three of a Kind on a Busy Board',
        paragraphs: [
          'You call a raise on the button with 8♥ 8♣. The flop is J♠ 9♠ 8♦, and you have three eights. The raiser bets 4 into 6.5.',
          'Raise. Top pair, a pair of nines, straight draws and spade draws may all call, and the next card could complete a draw. Building the pot now gets paid by those hands. Some hands, such as queen-ten, already beat you, so watch how the opponent responds.',
        ],
        cards: { hero: ['8h', '8c'], board: ['Js', '9s', '8d'] },
      },
      {
        heading: 'Hands 4 and 5: Keep the Pot Small, Then Bet the River',
        paragraphs: [
          'Hand 4: You open Q♠ T♠ on the button and the big blind calls. The flop is Q♦ 8♣ 3♠. You bet small and get called. The turn is the 4♥ and the big blind checks. Checking back keeps the pot manageable with top pair and a medium kicker, as Lesson 4.3.4 taught.',
          'Hand 5: The river is the 2♦ and the big blind checks again. Ace-five and six-five now make straights, but weaker queens, eights and small pairs can still call. A medium value bet of about half the pot is reasonable. If this passive player suddenly raises, fold.',
        ],
        cards: { hero: ['Qs', 'Ts'], board: ['Qd', '8c', '3s', '4h'] },
      },
    ],
    keyTakeaways: [
      'Hand 1: Count only unseen cards that help, then compare that chance with the price.',
      'Hand 2: On a dry flop the preflop raiser can often win with a small bet.',
      'Hands 3 to 5: Build the pot with strong hands on busy boards, keep it small with medium hands, and look for a river value bet when worse hands can call.',
    ],
    mythBuster: {
      myth: 'Every poker hand needs its own memorized answer.',
      truth: 'These five hands used the same few ideas: the price of a call, board texture, betting for value and keeping the pot small with medium hands.',
    },
    beginnerTrap:
      'Just calling the flop with three eights on J♠ 9♠ 8♦ and letting a spade or a ten arrive for free.',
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
      'In one practice hand a frequent caller bets, and in another a selective player raises. Explain what new information each action gives you.',
    durationMin: 9,
    sections: [
      {
        heading: 'Hands 6 to 8: Read the Players',
        paragraphs: [
          'These hands use Phase 4 and Course 5.1 together.',
        ],
        bullets: [
          'Hand 6: You raise A♣ K♠ from an early seat and three players call. The flop is T♦ 8♥ 6♦ and it is checked to you. Check. With three opponents on a connected board, someone probably has a pair or a strong draw, and a bluff needs all three to fold.',
          'Hand 7: Against a calling station, you hold A♦ J♣ on A♠ 9♣ 4♦ 6♥ 2♠. They called your flop and turn bets and check the river. Bet big for value. Weaker aces and nines will often call.',
          'Hand 8: You hold K♠ K♥ on Q♦ 8♣ 5♠ 3♥ with deep stacks. A tight, passive player called your flop bet, then check-raises your turn bet. Folding is often right. This player rarely raises without two pair or three of a kind.',
        ],
        cards: { hero: ['Ac', 'Ks'], board: ['Td', '8h', '6d'] },
      },
      {
        heading: 'Hands 9 and 10: Tournament Spots',
        paragraphs: [
          'These two hands use Course 5.2.',
        ],
        bullets: [
          'Hand 9: In a tournament with a big blind ante, everyone folds to you on the button with K♥ 8♥ and 10 big blinds. Shove. Winning the 2.5 big blinds in the middle grows your stack by 25%, and if called you still see all five cards.',
          `Hand 10: Four players remain and three are paid. You have 3,000 chips in the big blind, another player has 2,000, a short stack has 500, and the 4,500-chip chip leader shoves from the button. You hold A♦ J♠. Fold. Ace-jack would be a fine call in a plain chip fight, but here you need to win about ${BUBBLE_ICM_REQ} of the time, and the short stack may be knocked out first.`,
        ],
        cards: { hero: ['Kh', '8h'] },
      },
    ],
    keyTakeaways: [
      'Hands 6 and 7: Give up with nothing against several opponents, and bet big for value against a calling station.',
      'Hand 8: A sudden raise from a tight, passive player can mean one pair, even kings, is beaten.',
      `Hands 9 and 10: Shove short stacks from late seats, and fold close calls on the bubble when they need about ${BUBBLE_ICM_REQ}.`,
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
          'Thirty days ago you started by learning to read a card. Today you can sit down at a real table and play a full session with a plan. Every phase gave you one part of that plan:',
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
          'Game and stakes: Choose the smallest game that is available to you, where one buy-in is a small part of that budget. A cash game lets you leave between hands. A tournament needs several free hours.',
          'Limits: Write down a stop time and a stop-loss, such as one or two buy-ins.',
          'One focus: Pick one skill for the session, such as folding weak hands from early seats.',
          'Readiness: Real-money poker is for adults only. Most US cardrooms and casinos require players to be 21, and some allow 18, so check the local law and bring photo ID. Everything you practiced on Smarter.Poker used play credits, never real money. If you are tired, upset or rushed, wait for another day.',
        ],
      },
      {
        heading: 'At the Table',
        paragraphs: [
          'Choose a comfortable table and watch a hand before you take your seat (Lesson 5.1.5). Then follow the same routine on every hand:',
        ],
        bullets: [
          'Run the hand checklist from Lesson 5.4.1 before every action.',
          'Play tight from early seats and open more hands near the button, where you act last after the flop.',
          'Value bet your good hands against calling stations, and do not bluff them.',
          'Facing big, unexpected aggression without a strong hand, fold. A quiet player’s sudden raise usually means strength.',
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
          'Move up in stakes only when your budget comfortably allows it, and move down without hesitation when it does not.',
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
}, PHASE_5_CHOICE_WHY);
