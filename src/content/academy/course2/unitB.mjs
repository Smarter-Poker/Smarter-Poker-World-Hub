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
      `A tight player raises first from early position. Their range of ${PRE_COMBOS} combos becomes ${FLOP_COMBOS} once the flop shows K♠ 8♥ 3♦, and if they need at least top pair on each street to bet twice, ${TWO_BARREL_COMBOS} combos remain.`,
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
          `Suppose they bet the flop and the 10♣ turn only with hands that had at least top pair on both streets. Pocket tens made a set on the turn but would have checked the flop. Keep sets of kings and eights, pocket aces, ace-king and suited king-queen. That leaves ${TWO_BARREL_COMBOS} combos before counting your own cards.`,
        ],
        bullets: [
          'A fold ends that player’s part in the hand. A call can make the hands they usually raise or fold less likely. Leave room for slow plays.',
          'A raise usually keeps strong hands and some draws or bluffs. Which ones depends on the player.',
          'Look for repeated patterns in similar spots. Treat isolated examples cautiously.',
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
      'Forgetting the board. With just one king on the flop and none in your hand there are only 3 combos of pocket kings left, not 6.',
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
          `If just one ace is visible, pocket aces drop from 6 combos to ${AA_WITH_ACE} and ace-king from 16 to ${AK_WITH_ACE}. Now look at A♥ K♦. You also block a king. Only three aces and three kings remain.`,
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
          'Calling: blocking likely value hands can help a call if you leave enough bluffs available.',
          'Bluffing: when three hearts are on an unpaired board, the ace of hearts rules out opposing ace-high flushes. Consider whether your hand blocks folds too.',
          'Value betting: holding a king leaves fewer kings for opponents. If you hope a weaker king will call, that reduces your potential customers.',
        ],
        paragraphs: [
          'Blockers can matter a lot in narrow ranges. Weigh the hands they remove against the price.',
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
          'Compare each bet size with the cards you see at showdown. Look for patterns across similar hands before you use a read to make a close decision. One example can be misleading.',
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
          'Online you can usually observe bet sizes, timing and patterns across hands, even without seeing the players.',
        ],
        bullets: [
          'A very fast check or call can come from pre-selected buttons, so treat timing as a weak clue.',
          'A long pause followed by a big bet can mean a hard decision or a deliberate show. It depends on the player.',
          'Someone playing multiple tables may pause because another table needs attention. Timing alone tells you little about their cards.',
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
          'Preflop 3-bet percentage measures how often a player makes the first re-raise when given that opportunity.',
        ],
        paragraphs: [
          'Compare three preflop numbers. VPIP counts voluntary entries. PFR counts raises. A 3-bet is the first re-raise. At a full table, 45% VPIP and 5% PFR suggest loose, passive play. At 22% and 18%, the player raises most hands they enter.',
        ],
      },
      {
        heading: 'Numbers Need Enough Hands',
        paragraphs: [
          'Small samples can be noisy. This rough margin assumes independent chances and a stable rate. It can be unreliable for rare actions in small samples.',
        ],
        mathBox: {
          formula: 'Margin (95%) ≈ 1.96 × √(share × (1 − share) ÷ chances)',
          inputs: 'Assumed rates: 30% VPIP over 50 and 500 hands, 8% 3-bets over 30 and 300 chances',
          result: `VPIP: about ±${VPIP_50} points after 50 hands, ±${VPIP_500} after 500. 3-bet: about ±${TB_30} points after 30 chances, ±${TB_300} after 300.`,
        },
        bullets: [
          'VPIP and PFR usually have more observations than 3-bets.',
          'A 3-bet needs an earlier raise and a chance to re-raise.',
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
      'VPIP is how often a player voluntarily puts chips in before the flop, PFR how often they raise preflop, and 3-bet percentage how often they re-raise when given the chance.',
      'A big gap between VPIP and PFR can suggest frequent limping or calling.',
      'Small samples mislead: trust 3-bet percentage only after many chances, and write notes as facts.',
    ],
    mythBuster: {
      myth: 'A statistic from one orbit tells you a player’s style.',
      truth: `Over 50 hands, a measured VPIP of 30% has an approximate 95% margin of error of ${VPIP_50} percentage points under a simple independent-hand model. Treat early numbers as hints.`,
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
      retryExample: 'At an assumed 8% rate over 30 chances, the rough margin is ±' + TB_30 + ' points.',
    },
  },

  'c2-regulars-and-recreational': {
    headline: 'Adjust to Regulars and Recreational Players',
    summary:
      'Watch how often opponents call, raise and fold. Make your biggest adjustments when you have strong evidence of a repeated mistake.',
    workedExample:
      'A recreational player limps and calls a lot. You raise your strong hands to isolate them and bet for value on later streets. Against a solid regular in the same spot, you play closer to the standard strategy from Course 1.',
    durationMin: 8,
    sections: [
      {
        heading: 'Two Broad Types',
        bullets: [
          'Recreational players play for fun. Some enter many pots by calling. Over a large sample, a high VPIP and low PFR can point to that habit.',
          'Regulars play frequently. Some raise most hands they enter. Their VPIP and PFR will be close, but these numbers cannot tell you how often they visit.',
        ],
        paragraphs: [
          'A regular can also play for fun. Use the betting patterns you see to guide your decisions.',
        ],
      },
      {
        heading: 'Against Recreational Players',
        bullets: [
          'Try a larger value bet when weaker hands will still call at that price.',
          'Bluff less. A player who does not like to fold makes bluffs expensive.',
          'With a strong hand in position, raise over a loose limp to try to play heads-up.',
          'Keep the game friendly. Show the same respect to everyone at the table.',
        ],
        paragraphs: ['When a player calls too often, focus on getting value from weaker hands.'],
      },
      {
        heading: 'Against Regulars',
        bullets: [
          'Avoid re-raising just to win a personal battle. Give each raise a purpose.',
          'Expect them to defend their blinds and to notice if you steal too often.',
          'Check your notes. Does this opponent fold too often to turn raises or rarely bluff the river?',
          'Choose a table where you feel comfortable and the stakes fit your limits.',
        ],
        paragraphs: ['Start with a sound plan. An observant opponent can adjust when you repeat a play.'],
      },
    ],
    keyTakeaways: [
      'Against frequent callers, bluff less and bet for value more often.',
      'Stay close to your usual strategy until you spot a pattern.',
      'Position helps you see what an opponent does before you act after the flop.',
    ],
    mythBuster: {
      myth: 'To beat weak players you need fancy bluffs.',
      truth: 'Against a player who calls too much, simple value bets often work well.',
    },
    beginnerTrap:
      'Treating every player the same way, or spending your energy trying to outplay the best regular at the table.',
    proTip:
      'Watch one opponent for an orbit. Record a bet size and any hand shown.',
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
