/**
 * COURSE 2, UNIT B: HAND READING AND OPPONENTS (Days 38-44)
 * Lesson text keyed by topic; course2Lessons.mjs places each topic in its
 * 'lesson-c2-b-N' slot. Combo counts and sample-size margins are computed.
 */

import { combosWithDead, num } from '../../../lib/learn/pokerMath.js';
import { rangeCombos, statMarginOfError } from '../../../lib/learn/course2Math.mjs';

// A tight early-position raising range and a K-8-3 flop.
export const B_PREFLOP_RANGE = Object.freeze(['AA', 'KK', 'QQ', 'JJ', 'TT', '99', '88', '77', 'AKs', 'AQs', 'AJs', 'KQs', 'AKo', 'AQo']);
export const B_FLOP = Object.freeze(['Ks', '8h', '3d']);
export const B_TURN = 'Tc';
export const B_TWO_BARREL_RANGE = Object.freeze(['KK', '88', 'AA', 'AK', 'KQs']);
const PRE_COMBOS = rangeCombos(B_PREFLOP_RANGE);
const FLOP_COMBOS = rangeCombos(B_PREFLOP_RANGE, B_FLOP);
const TWO_BARREL_COMBOS = rangeCombos(B_TWO_BARREL_RANGE, [...B_FLOP, B_TURN]);
const SETS_ON_FLOP = combosWithDead('KK', B_FLOP) + combosWithDead('88', B_FLOP);

// Blockers: an opponent's {AA, KK, QQ, AK} when you hold A♥ K♦.
export const B_BLOCK_RANGE = Object.freeze(['AA', 'KK', 'QQ', 'AK']);
const BLOCK_FULL = rangeCombos(B_BLOCK_RANGE);
const BLOCK_WITH_AK = rangeCombos(B_BLOCK_RANGE, ['Ah', 'Kd']);
const AA_WITH_ACE = combosWithDead('AA', ['Ah']);
const AK_WITH_ACE = combosWithDead('AK', ['Ah']);

// Sample sizes for player statistics (95% margins, in percentage points).
const VPIP_50 = num(statMarginOfError(0.3, 50) * 100);
const VPIP_500 = num(statMarginOfError(0.3, 500) * 100);
const TB_30 = num(statMarginOfError(0.08, 30) * 100);
const TB_300 = num(statMarginOfError(0.08, 300) * 100);

export const UNIT_B_LESSONS = {
  'c2-narrow-ranges': {
    headline: 'Narrow a Range Street by Street',
    summary:
      'Start with every hand an opponent could hold for their first action, then remove the hands that would not take each later action. Count what is left in combos.',
    workedExample:
      `A tight player raises first from early position. Their range of ${PRE_COMBOS} combos becomes ${FLOP_COMBOS} once the flop shows K♠ 8♥ 3♦, and if they bet the flop and turn only with top pair or better, ${TWO_BARREL_COMBOS} combos remain.`,
    durationMin: 9,
    sections: [
      {
        heading: 'Start Before the Flop',
        paragraphs: [
          'Phase 4 taught you to think in groups of hands, called a range. Now you will build one carefully and shrink it with each action.',
          'Begin with the hands this player raises from this seat. Say a tight player raises first from early position with pairs from sevens to aces, ace-king, ace-queen, suited ace-jack and suited king-queen.',
          `Count it in combos, the exact two-card combinations. Each pair has 6, each suited hand 4 and each offsuit hand 12. This range holds ${PRE_COMBOS} combos.`,
        ],
      },
      {
        heading: 'Remove What the Board Makes Impossible',
        paragraphs: [
          `The flop comes K♠ 8♥ 3♦. Cards on the board cannot be in anyone’s hand, so pairs of kings and eights drop to 3 combos each, and every hand with a king loses some combos. The range is now ${FLOP_COMBOS} combos.`,
          `Among them, only ${SETS_ON_FLOP} combos are sets (three of a kind using a pocket pair).`,
        ],
        cards: { board: ['Ks', '8h', '3d'] },
      },
      {
        heading: 'Remove What the Actions Make Unlikely',
        paragraphs: [
          'Each action is a filter. Ask yourself which hands in this range would make this exact action, at this size, against you.',
          `Suppose this player bets the flop and bets again when the turn is 10♣, and you have seen them do that only with top pair or better. The hands left are sets of kings and eights, aces, and the king hands ace-king and suited king-queen: ${TWO_BARREL_COMBOS} combos. Middle pairs such as queens and nines would more often check the turn.`,
        ],
        bullets: [
          'A fold removes a range entirely. A call usually removes the strongest hands, which would often raise, and the weakest, which would fold.',
          'A raise usually keeps strong hands and some draws or bluffs. Which ones depends on the player.',
          'Use what you know about this player. A habit you have actually seen beats a general rule.',
        ],
      },
      {
        heading: 'Keep the Range Honest',
        paragraphs: [
          'Do not shrink a range to one hand. Players think “they have exactly ace-king” and then are surprised. Keep the whole group and compare your hand to all of it.',
          'When a read is weak, remove less. When you have watched the player many times, you can remove more.',
        ],
      },
    ],
    keyTakeaways: [
      'Build the range from the first action, counted in combos: 6 per pair, 4 suited, 12 offsuit.',
      'The board removes combos that use its cards. Each action removes hands that would have acted differently.',
      'Shrink the range only as far as your evidence allows, and compare your hand to the whole group.',
    ],
    mythBuster: {
      myth: 'Good players put opponents on one exact hand.',
      truth: 'Good players keep a group of hands, weighted by how likely each is, and update it on every street.',
    },
    beginnerTrap:
      'Forgetting the board. On a king-high flop there are only 3 combos of pocket kings left, not 6.',
    proTip:
      'Write a range as a short list with combo counts on your hand reviews. Counting makes you notice when value hands outnumber bluffs, or the other way round.',
    lingoSlugs: ['range', 'combo', 'set', 'top-pair-top-kicker', 'overpair', 'barrel'],
    quickCheck: {
      prompt: 'How many combos of pocket kings are possible when one king is on the flop?',
      options: ['3', '6', '4'],
      answerIndex: 0,
      feedback: 'Three kings remain unseen, and three cards make 3 different pairs.',
    },
    transferExample: {
      prompt: 'An opponent checks and calls on a flop where they would usually raise their strongest hands. What does the call most likely remove from their range?',
      options: ['Many of their strongest hands', 'All of their drawing hands'],
      answerIndex: 0,
      explanation: 'If they usually raise the strongest hands, a call makes those less likely. Draws and middle pairs often just call.',
      retryExample: 'A player who always raises sets on the flop just calls on 9♠ 6♦ 2♣. Sets become less likely, so their range leans toward pairs and draws.',
    },
  },

  'c2-combos-and-blockers': {
    headline: 'Count Combos and Use Blockers',
    summary:
      'Every two-card hand has a fixed number of combos. Cards you can see, in your hand or on the board, remove some of them. Those cards are called blockers.',
    workedExample:
      `An opponent’s range is aces, kings, queens and ace-king: ${BLOCK_FULL} combos. If you hold A♥ K♦, they can hold only ${BLOCK_WITH_AK} of them.`,
    durationMin: 8,
    sections: [
      {
        heading: 'The Basic Counts',
        paragraphs: [
          'Each card can be one of four suits, so you can count combos directly.',
        ],
        bullets: [
          'A pocket pair: 6 combos (choose 2 of the 4 suits).',
          'A suited hand such as ace-king suited: 4 combos, one per suit.',
          'An offsuit hand such as ace-king offsuit: 12 combos.',
          'Both together, written just ace-king: 16 combos.',
        ],
      },
      {
        heading: 'Blockers Remove Combos',
        paragraphs: [
          `When you hold an ace, only three aces are left for everyone else. Pocket aces drop from 6 combos to ${AA_WITH_ACE}, and ace-king drops from 16 to ${AK_WITH_ACE}.`,
          `Hold A♥ K♦ against a range of aces, kings, queens and ace-king and the range shrinks from ${BLOCK_FULL} combos to ${BLOCK_WITH_AK}. Queens keep all 6 combos, so they now make up a larger share of what is left.`,
        ],
        cards: { hero: ['Ah', 'Kd'] },
        mathBox: {
          formula: 'Combos of a pair = (unseen cards of that rank) × (that number − 1) ÷ 2',
          inputs: 'Pocket aces when one ace is in your hand: 3 unseen aces',
          result: `3 × 2 ÷ 2 = ${AA_WITH_ACE} combos instead of 6.`,
        },
      },
      {
        heading: 'Using Blockers in Decisions',
        bullets: [
          'Calling: a card that blocks the hands that beat you, such as an ace when you fear aces, makes a call a little better.',
          'Bluffing: a card that blocks your opponent’s strongest calls, such as the ace of a suit when a flush could be completed, makes a bluff a little better.',
          'Value betting: a card that blocks the hands that would call you, such as holding a king when you want an opponent with a king to call, makes a value bet a little worse.',
        ],
        paragraphs: [
          'Blockers shift the odds slightly. They help break close decisions, but they never turn a clear fold into a call by themselves.',
        ],
      },
    ],
    keyTakeaways: [
      'Pairs have 6 combos, suited hands 4, offsuit hands 12, so unpaired hands 16 in all.',
      'Every card you can see removes combos from your opponent’s range.',
      'Use blockers to break close decisions, not to justify big bluffs or hero calls on their own.',
    ],
    mythBuster: {
      myth: 'Holding one ace means your opponent cannot have aces.',
      truth: `It cuts pocket aces from 6 combos to ${AA_WITH_ACE}. Unlikely is not impossible.`,
    },
    beginnerTrap:
      'Counting hands instead of combos. “Kings or ace-king” sounds like two hands, but ace-king has many more combos than kings.',
    proTip:
      'When a range has both value hands and bluffs, count each in combos. The ratio between them tells you more than any single guess.',
    lingoSlugs: ['combo', 'blocker', 'pocket-pair', 'suited', 'offsuit'],
    quickCheck: {
      prompt: 'You hold the A♣. How many combos of ace-king can your opponent hold, with no other aces or kings visible?',
      options: ['16', '12', '9'],
      answerIndex: 1,
      feedback: 'Three aces remain, each with four kings: 3 × 4 = 12.',
    },
    transferExample: {
      prompt: 'Your opponent’s value range is pocket queens or ace-king. You hold a king. Which part of their range did your king shrink?',
      options: ['Ace-king', 'Pocket queens'],
      answerIndex: 0,
      explanation: 'Your king removes ace-king combos that would use it. Queens are untouched by a king.',
      retryExample: 'You hold Q♦ against a range of queens and ace-king. Queens drop from 6 combos to 3, and ace-king keeps all 16.',
    },
  },

  'c2-live-and-online-reads': {
    headline: 'Read Live and Online Tables',
    summary:
      'Betting patterns and sizes are the most reliable information at any table. Physical tells and timing can add to them, but they are weaker and easy to misread.',
    workedExample:
      'Online, a player has bet small with draws and large with strong made hands for an hour. On a wet board they bet large. Their own sizing pattern is a better clue than how fast they clicked.',
    durationMin: 7,
    sections: [
      {
        heading: 'What Works Everywhere: Betting Patterns',
        paragraphs: [
          'Every player shows you their range through their actions and their sizes. This is the information you get in every hand, live or online, and it is the most reliable.',
        ],
        bullets: [
          'Does this player bet bigger with strong hands and smaller with weak ones?',
          'Do they raise draws, or only call with them?',
          'What did they show down, and how did they play it on each street?',
        ],
      },
      {
        heading: 'Live Tables: Watch Calmly',
        paragraphs: [
          'Live players sometimes give away information with their hands, voice or posture. These are called tells. Many are unreliable, because people act differently and some act on purpose.',
        ],
        bullets: [
          'Look for changes from a player’s own normal behavior, not general rules from films.',
          'Notice how players handle chips when they are not in the hand. That is their normal.',
          'Talk at the table can be friendly or a trick. Weigh it lightly against their betting.',
          'Keep your own routine the same on every decision, so you give away less.',
        ],
      },
      {
        heading: 'Online Tables: Timing and Settings',
        paragraphs: [
          'Online there are no faces. You have bet sizes, timing and patterns over many hands.',
        ],
        bullets: [
          'A very fast check or call can come from pre-selected buttons, so treat timing as a weak clue.',
          'A long pause followed by a big bet can mean a hard decision or a deliberate show. It depends on the player.',
          'Players who play many tables at once tend to play a simpler, more standard strategy.',
        ],
      },
    ],
    keyTakeaways: [
      'Betting patterns and sizes are your strongest information, live or online.',
      'Use tells only as changes from a player’s own normal behavior, and weigh them lightly.',
      'Keep your own routine steady so you give away as little as possible.',
    ],
    mythBuster: {
      myth: 'A shaking hand always means a bluff.',
      truth: 'Shaking often comes from excitement with a strong hand. Any single tell can mean opposite things for different people.',
    },
    beginnerTrap:
      'Calling a big bet because of one “read” while ignoring a betting line that clearly shows strength.',
    proTip:
      'After each session, write down one pattern you saw that turned out to be true at showdown. Real, confirmed patterns are worth more than a long list of guesses.',
    lingoSlugs: ['sizing-tell', 'villain', 'showdown', 'time-bank'],
    quickCheck: {
      prompt: 'Which clue is the most reliable at an online table?',
      options: ['How quickly a player clicked', 'A player’s chat messages', 'How a player sizes bets with hands they showed'],
      answerIndex: 2,
      feedback: 'A sizing pattern confirmed at showdown is information you can check. Speed and chat are weak clues.',
    },
    transferExample: {
      prompt: 'A live player who usually chats goes silent and bets big on the river. What should weigh most in your decision?',
      options: ['How their betting line and size fit their range', 'The fact that they went quiet'],
      answerIndex: 0,
      explanation: 'Start from the betting line. A change in behavior can add a little weight, but it is easy to misread.',
      retryExample: 'An online player who always bets half the pot suddenly bets twice the pot on the river. Compare that size with the hands they have shown before.',
    },
  },

  'c2-notes-and-stats': {
    headline: 'Use Notes and Basic Stats',
    summary:
      'Short, factual notes and three basic numbers, VPIP, PFR and 3-bet percentage, describe most opponents. Trust a number only after enough hands.',
    workedExample:
      `A player shows a VPIP of 30% after 50 hands. The real figure could easily be ${VPIP_50} percentage points higher or lower. After 500 hands the margin is about ${VPIP_500} points.`,
    durationMin: 8,
    sections: [
      {
        heading: 'Three Numbers That Describe a Player',
        bullets: [
          'VPIP: the share of hands in which a player chooses to put money in before the flop. Posting a blind does not count. You met it in Course 1.',
          'PFR, short for preflop raise: the share of hands a player raises before the flop.',
          '3-bet percentage: how often a player re-raises before the flop when they have the chance.',
        ],
        paragraphs: [
          'The gap between VPIP and PFR matters. A player at 45% VPIP and 5% PFR calls far more than they raise: a loose, passive player. A player at 22% VPIP and 18% PFR raises most hands they play: a tight, aggressive player.',
        ],
      },
      {
        heading: 'Numbers Need Enough Hands',
        paragraphs: [
          'A statistic from a few hands mostly measures luck: which cards the player happened to get.',
        ],
        mathBox: {
          formula: 'Margin (95%) ≈ 1.96 × √(share × (1 − share) ÷ chances)',
          inputs: 'VPIP 30% over 50 and 500 hands; 3-bet 8% over 30 and 300 chances',
          result: `VPIP: about ±${VPIP_50} points after 50 hands, ±${VPIP_500} after 500. 3-bet: about ±${TB_30} points after 30 chances, ±${TB_300} after 300.`,
        },
        bullets: [
          'VPIP and PFR settle quickly, because every hand is a chance.',
          '3-bet percentage needs many more hands, because a player only gets a chance to re-raise when someone raises first.',
        ],
      },
      {
        heading: 'Write Notes That Stay True',
        paragraphs: [
          'A good note records what happened, where and at what size, so you can check it later.',
        ],
        bullets: [
          'Good: “Called 3 streets with second pair, button versus blind.”',
          'Good: “Raised the turn with a flush draw, then gave up on the river.”',
          'Avoid notes like “Bad player.” They do not say what to do.',
          'Rules differ between sites: some allow tracking software and on-screen statistics, others ban them. Follow each site’s rules.',
        ],
      },
    ],
    keyTakeaways: [
      'VPIP is how often a player puts money in before the flop, PFR how often they raise, and 3-bet percentage how often they re-raise when given the chance.',
      'A big gap between VPIP and PFR means a passive caller.',
      'Small samples mislead: trust 3-bet percentage only after many chances, and write notes as facts.',
    ],
    mythBuster: {
      myth: 'A statistic from one orbit tells you a player’s style.',
      truth: `Over 50 hands a 30% VPIP could really be anywhere within about ${VPIP_50} points of that. Treat early numbers as hints.`,
    },
    beginnerTrap:
      'Treating a 0% 3-bet figure as proof that a player never re-raises, when they have only had three chances.',
    proTip:
      'Combine a number with a note. “VPIP 40, PFR 6, calls big river bets with one pair” tells you both who the player is and what to do.',
    lingoSlugs: ['vpip', '3-bet', 'calling-station', 'tag', 'lag'],
    quickCheck: {
      prompt: 'A player has VPIP 42% and PFR 6% over 400 hands. What type of player is this most likely?',
      options: ['Tight and aggressive', 'Loose and passive', 'Tight and passive'],
      answerIndex: 1,
      feedback: 'They play many hands (high VPIP) but rarely raise (low PFR): loose and passive.',
    },
    transferExample: {
      prompt: 'After 20 hands an opponent’s 3-bet percentage reads 0%. What is the right conclusion?',
      options: ['Too few chances to know yet', 'They never re-raise'],
      answerIndex: 0,
      explanation: 'In 20 hands they may have had only a few chances to re-raise. The number is mostly noise.',
      retryExample: 'Even after 30 chances, an 8% 3-bet figure carries a margin of about ±' + TB_30 + ' points.',
    },
  },

  'c2-regulars-and-recreational': {
    headline: 'Adjust to Regulars and Recreational Players',
    summary:
      'Recreational players usually call too much and bluff in patterns; regulars play more solidly. Make your biggest adjustments against the players who make the biggest mistakes.',
    workedExample:
      'A recreational player limps and calls a lot. You raise your strong hands to isolate them and bet for value on later streets. Against a solid regular in the same spot, you play closer to the standard strategy from Course 1.',
    durationMin: 8,
    sections: [
      {
        heading: 'Two Broad Types',
        bullets: [
          'Recreational players play for fun. Many play too many hands, call too often and size bets by how strong they feel. Typical numbers: high VPIP, low PFR.',
          'Regulars play often and study. They raise more of the hands they play, fold weak hands and adjust to you. Typical numbers: VPIP and PFR close together.',
        ],
        paragraphs: [
          'Most players sit somewhere between, so use these as starting points and update with what you see.',
        ],
      },
      {
        heading: 'Against Recreational Players',
        bullets: [
          'Value bet more often and a little bigger with good hands. They pay off too often.',
          'Bluff less. A player who does not like to fold makes bluffs expensive.',
          'Raise to isolate them when they limp, so you play them alone with position.',
          'Keep the game friendly. A relaxed recreational player stays at the table.',
        ],
        paragraphs: ['Their mistakes are mostly about calling, so your adjustments are mostly about value.'],
      },
      {
        heading: 'Against Regulars',
        bullets: [
          'Avoid long battles of re-raises for pride. Your edge against them is smaller.',
          'Expect them to defend their blinds and to notice if you steal too often.',
          'Look for their habits too. Many regulars fold too often to raises on the turn or river, or bluff too little.',
          'When a table is full of regulars, the softest choice is often a different table.',
        ],
        paragraphs: ['Regulars adjust to you, so a simple, solid plan loses less to them than a fancy one.'],
      },
    ],
    keyTakeaways: [
      'Recreational players usually call too much: value bet more, bluff less, isolate their limps.',
      'Regulars make fewer mistakes: play closer to standard and avoid ego battles.',
      'Seek out games and seats where recreational players act before you.',
    ],
    mythBuster: {
      myth: 'To beat weak players you need fancy bluffs.',
      truth: 'Their main mistake is calling too much. Simple value betting earns the most from that.',
    },
    beginnerTrap:
      'Treating every player the same way, or spending your energy trying to outplay the best regular at the table.',
    proTip:
      'When a recreational player sits down, notice which seat they take. If you can move to act after them, ask for the seat change.',
    lingoSlugs: ['fish', 'shark', 'isolation-raise', 'value-bet', 'exploitative-play'],
    quickCheck: {
      prompt: 'A recreational player who rarely folds calls your flop bet. You missed the turn and hold nothing. What is usually best?',
      options: ['Bet bigger to make them fold', 'Check and give up cheaply', 'Bet the same size again'],
      answerIndex: 1,
      feedback: 'A player who rarely folds makes bluffs expensive. Save your bets for when you have a hand.',
    },
    transferExample: {
      prompt: 'Two players limp. One is a regular, one is a recreational player who calls too much. You hold a strong hand. Who is your main target?',
      options: ['The recreational player', 'The regular'],
      answerIndex: 0,
      explanation: 'The player who calls too much is more likely to pay off your strong hand.',
      retryExample: 'A recreational player limps from early position. Raising your strong hands to isolate them often leads to pots you can win with value bets.',
    },
  },
};
