/**
 * ZERO-TO-HERO POKER ACADEMY - PHASE 4 LESSON CONTENT
 * ═══════════════════════════════════════════════════════════════════════════
 * Phase 4: Postflop Mastery (Days 17-23)
 * Courses 4.1 to 4.4 | Lessons lesson-4-1-1 through lesson-4-4-5 (20 lessons)
 *
 * Course order (each lesson builds only on what came before):
 *   4.1 Read the flop: what you hold, board texture, who the board favors, ranges.
 *   4.2 Betting after the flop: why bet at all (value or bluff), small and large
 *       sizes, checking behind, several opponents.
 *   4.3 Applying it: the continuation bet, building a pot, thin river value,
 *       pot control, folding one pair to a big raise.
 *   4.4 The turn, bluffs and the river: read the turn, semi-bluff, pick a bluff
 *       hand, pick a bluff target, and a repeatable river routine.
 *
 * Plain JS, no JSX. Price, break-even and draw percentages are computed from
 * `pokerMath.js` so the copy cannot drift from the math taught in Phase 3.
 *
 * Smarter.Poker is play-credit only with no real-money gambling.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import {
  bluffBreakEven,
  hitByRiver,
  hitOnRiver,
  hitOnTurn,
  indifferentBluffShare,
  pct,
  requiredEquity,
} from '../../../lib/learn/pokerMath.js';

// ─── Pre-computed figures from pokerMath.js ─────────────────────────────────

// How often a bluff must make the opponent fold to break even: bet / (pot + bet).
const BE_THIRD = pct(bluffBreakEven(1, 3)); // 25%
const BE_HALF = pct(bluffBreakEven(1, 2)); // 33.3%
const BE_TWO_THIRDS = pct(bluffBreakEven(2, 3)); // 40%
const BE_FULL_POT = pct(bluffBreakEven(1, 1)); // 50%

// How often a caller must win to break even: call / (pot after the call).
const REQ_EQ_THIRD = pct(requiredEquity(1, 3)); // 20%
const REQ_EQ_HALF = pct(requiredEquity(1, 2)); // 25%
const REQ_EQ_THREE_QUARTERS = pct(requiredEquity(3, 4)); // 30%
const REQ_EQ_FULL_POT = pct(requiredEquity(1, 1)); // 33.3%

// Share of river bets that can be bluffs before calling and folding pay the same.
const BLUFF_SHARE_HALF = pct(indifferentBluffShare(1, 2)); // 25%
const BLUFF_SHARE_POT = pct(indifferentBluffShare(1, 1)); // 33.3%

// Draw chances (exact, from unseen cards).
const FLUSH_TURN_EQ = pct(hitOnTurn(9)); // 19.1%, flop to turn
const FLUSH_RIVER_EQ = pct(hitOnRiver(9)); // 19.6%, turn to river
const FLUSH_FLOP_EQ = pct(hitByRiver(9)); // 35%
const OESD_FLOP_EQ = pct(hitByRiver(8)); // 31.5%
const COMBO_FLOP_EQ = pct(hitByRiver(15)); // 54.1%

import { withTransferExamples } from '../transferExamples.js';

export const PHASE_4_LESSONS = withTransferExamples({
  // ═════════════════════════════════════════════════════════════════════════
  // COURSE 4.1: READ THE FLOP
  // ═════════════════════════════════════════════════════════════════════════

  'lesson-4-1-1': {
    id: 'lesson-4-1-1',
    phaseNumber: 4,
    headline: 'What Did the Flop Give You?',
    summary:
      'Compare your two cards with the flop. Identify what you have now, which cards could improve it and which stronger hands are possible.',
    workedExample:
      'You hold ace-queen. On queen-seven-two, you have a pair of queens with an ace kicker, called top pair. On jack-ten-four, you have no pair, but a king would give you ace-king-queen-jack-ten, a straight. That one-card draw is called a gutshot.',
    durationMin: 6,
    sections: [
      {
        heading: 'Name What You Have Right Now',
        paragraphs: [
          'Phase 3 got you to the flop with sensible starting hands and taught you to count outs and work out the price of a call. From here on, shared cards are showing, and every decision starts with one plain question: what do my two cards make with this board?',
          'Players use short names for the common answers. Learn them now, because the rest of this phase uses them.',
        ],
        bullets: [
          'Top pair: one of your cards pairs the highest board card. Ace-queen on Q-7-2 is top pair with an ace kicker.',
          'Overpair: a pocket pair higher than every board card, like jacks on 9-6-2.',
          'Middle pair, bottom pair or an underpair: you pair a lower board card, or hold a pocket pair below the highest board card, like nines on K-7-2.',
          'Very strong hands: two pair, a set, a straight, a flush or better.',
          'Draws: four cards to a flush (a flush draw, 9 outs), four cards in a row open at both ends (an open-ended straight draw, 8 outs) or four cards needing one rank in the middle (a gutshot, 4 outs).',
          'Nothing: no pair and no real draw, often just high cards. Players call this air.',
        ],
        cards: { hero: ['Ah', 'Qc'], board: ['Qd', '7s', '2c'], caption: 'Ace-queen on Q-7-2: top pair with an ace kicker.' },
      },
      {
        heading: 'Sort Your Hand Into One of Four Buckets',
        paragraphs: [
          'Once you can name your hand, sort it into a bucket. Each bucket has a simple job, so the bucket tells you roughly how big you want the pot to get.',
          'A bucket describes strength on this board, not in general. Top pair with an ace kicker on K♥ 7♦ 2♣ is a strong hand. The same top pair on J♠ 10♠ 9♥, where straights and flush draws are everywhere, is much more fragile.',
        ],
        bullets: [
          'Bucket 1, very strong (two pair, sets, straights, flushes and better): build the pot over several betting rounds.',
          'Bucket 2, strong one pair (overpairs, top pair with a good kicker): bet for value, but slow down when an opponent makes a big raise.',
          'Bucket 3, medium (middle pair, weak top pair, underpairs): keep the pot small and try to reach showdown cheaply.',
          'Bucket 4, draws and nothing: strong draws can bet (you will learn how in Course 4.4); weak hands usually check and give up to a bet.',
        ],
        cards: ['Kh', '7d', '2c'],
      },
      {
        heading: 'Sort Again on Every New Card',
        paragraphs: [
          'The bucket can change each time a card arrives. Hold Q♣ Q♦ on J♥ 8♠ 3♥ and you have an overpair, Bucket 2. If the turn is the 10♥, a third heart lets two-heart hands make a flush, and any nine now makes a straight. Your queens drop to Bucket 3.',
          'The two classic mistakes are building a huge pot with a Bucket 3 hand, so only better hands stay in, and checking a Bucket 1 hand again and again, so weaker hands never pay you.',
        ],
        cards: { hero: ['Qc', 'Qd'], board: ['Jh', '8s', '3h', 'Th'], caption: 'An overpair on the flop becomes a medium hand after the 10♥.' },
      },
    ],
    keyTakeaways: [
      'Name your hand first: top pair, overpair, a lower pair, a very strong hand, a draw or nothing.',
      'Sort it into a bucket: very strong builds the pot, strong one pair bets for value, medium keeps the pot small, draws and nothing bet only for a clear reason.',
      'Sort again whenever the turn or river changes the board.',
    ],
    mythBuster: {
      myth: 'Any pair is a good hand after the flop.',
      truth: 'A pair’s strength depends on the board. Top pair on a quiet king-high board is strong. Bottom pair, or any one pair on a board with many straights and flushes possible, is often a hand to keep cheap.',
    },
    beginnerTrap:
      'Treating top pair with a weak kicker, like Q-5 on Q-J-8, as a very strong hand and putting your whole stack in.',
    proTip:
      'Say your hand name and bucket silently on every flop, for example “second pair, Bucket 3, keep it small.” One sentence stops many expensive mistakes.',
    lingoSlugs: ['top-pair-top-kicker', 'overpair', 'outs', 'board-texture'],
    quickCheck: {
      prompt: 'You hold ace-queen on a jack-ten-four flop. Which turn rank makes a straight?',
      options: [
        'Queen',
        'King',
        'Nine',
      ],
      answerIndex: 1,
      feedback: 'A king gives you ten, jack, queen, king and ace. A queen would pair your hand instead.',
    },
  },

  'lesson-4-1-2': {
    id: 'lesson-4-1-2',
    phaseNumber: 4,
    headline: 'Read the Flop',
    summary:
      'Three separated ranks in different suits leave few immediate draws. When ranks connect or suits match, more turn cards can change who leads.',
    workedExample:
      'Compare K♠ 7♦ 2♣ with J♥ 10♥ 8♠. On the first flop nobody can hold a straight draw or a flush draw. On the second, two hearts allow flush draws, and the close ranks allow straights and straight draws, so many turn cards can change who is ahead.',
    durationMin: 6,
    sections: [
      {
        heading: 'Dry Boards: Few Draws, Few Changes',
        paragraphs: [
          'Board texture means how the flop cards fit together. Look at K♠ 7♦ 2♣. The three suits are all different, which players call a rainbow flop, so nobody has a flush draw. The ranks are far apart, so nobody has four cards toward a straight either.',
          'A flop like this is called dry. Whoever is ahead now will usually still be ahead on the river, because few turn and river cards can change the order of hands.',
        ],
        bullets: [
          'Signs of a dry flop: three different suits, ranks with big gaps (K-7-2, A-8-3, Q-6-2), or a pair on the board (Q-Q-4).',
          'On dry flops, players mostly have a pair or nothing. There are few draws for a bet to charge.',
        ],
        cards: ['Ks', '7d', '2c'],
      },
      {
        heading: 'Wet Boards: Many Draws, Many Changes',
        paragraphs: [
          'Now look at J♥ 10♥ 8♠. Two cards share a suit, which players call a two-tone flop, so anyone with two hearts has a flush draw. The ranks are close, so a player with Q-9 or 9-7 already has a straight, and hands like Q-K, 9-x or 7-x hold straight draws.',
          'A flop like this is called wet. Any heart, and any queen, nine or seven, can change who is ahead on the turn. That means a hand that leads now can easily be passed later.',
        ],
        bullets: [
          'Signs of a wet flop: two or three cards of one suit, and ranks close together (J-10-8, 10-9-7, 9-8-6).',
          'On wet flops, more of your opponent’s hands are draws, two pairs and straights, so medium hands are in more danger.',
          'Course 4.2 shows how texture changes the size of your bets.',
        ],
        cards: ['Jh', 'Th', '8s'],
      },
      {
        heading: 'Two Questions on Every Flop',
        paragraphs: [
          'You do not need to memorize hundreds of flops. Ask two questions every time and you will know whether the board is dry or wet.',
        ],
        bullets: [
          'Suits: are all three different (rainbow), are two the same (two-tone), or are all three the same (monotone)?',
          'Ranks: are they spread apart, or do they fit within a five-rank stretch where straights become possible?',
        ],
      },
    ],
    keyTakeaways: [
      'Dry flops (K-7-2 rainbow, A-8-3) have few draws, so the hand that leads now usually still leads later.',
      'Wet flops (J-10-8 two-tone, 9-8-6 two-tone) have many draws, so many turn cards can change who is ahead.',
      'Check suits and rank gaps on every flop to tell dry from wet.',
    ],
    mythBuster: {
      myth: 'A flop is just three random cards, so how it looks does not matter.',
      truth: 'The same hand can be strong on one flop and fragile on another. Top pair on K-7-2 rainbow rarely gets passed. Top pair on J-10-8 with two hearts can be passed by many turn cards.',
    },
    beginnerTrap:
      'Looking only at your own two cards and missing that the board gives your opponent a straight or a flush draw.',
    proTip:
      'Practice naming each flop “dry” or “wet” within a couple of seconds in the Smarter.Poker Board Texture lab.',
    lingoSlugs: ['board-texture', 'dry-board', 'wet-board', 'rainbow-board'],
    quickCheck: {
      prompt: 'Which flop offers both a straight draw and a flush draw to more starting hands?',
      options: [
        'Jack of hearts, ten of hearts, nine of clubs',
        'King of hearts, seven of clubs, two of spades',
        'Ace of clubs, eight of diamonds, three of hearts',
      ],
      answerIndex: 0,
      feedback: 'The jack, ten and nine are consecutive ranks. Two hearts also give someone holding two hearts a flush draw.',
    },
  },

  'lesson-4-1-3': {
    id: 'lesson-4-1-3',
    phaseNumber: 4,
    headline: 'Spot Paired and Single-Suit Boards',
    summary:
      'A pair on the board makes full houses possible. Three shared cards of one suit mean someone can already hold a flush.',
    workedExample:
      'The board shows three clubs. An opponent with two clubs already has five clubs. A fourth club would let someone with only one club make a flush.',
    durationMin: 6,
    sections: [
      {
        heading: 'Paired Flops',
        paragraphs: [
          'On a flop like Q♠ Q♦ 5♣, only two queens are left among the unseen cards, so it is hard for anyone to hold three queens. Most of the time both players have missed, and the player with a pocket pair or high cards often has the best hand.',
          'A pair on the board also makes full houses possible. A player holding 5-5 already has fives full of queens. When a player puts in a big raise on a paired board, take three of a kind or a full house seriously.',
        ],
        bullets: [
          'High paired flops (Q-Q-5, K-K-4) are usually dry: few hands improved, and small bets often win the pot.',
          'Low paired flops (6-6-2, 4-4-2) suit the player who called before the flop a little more, because callers play more small cards.',
        ],
        cards: ['Qs', 'Qd', '5c'],
      },
      {
        heading: 'Monotone Flops',
        paragraphs: [
          'A monotone flop has three cards of one suit, like J♠ 8♠ 4♠. Anyone holding two spades already has a flush. Anyone holding one spade has a flush draw that needs one more spade.',
          'If you hold a strong pair with no spade, like K♥ K♦, you have no way to make a flush yourself, and every spade on the turn or river makes your hand weaker. Play these hands more carefully: smaller bets, more checks, and caution if someone raises.',
          'Holding the ace of the suit matters. With the A♠ in your hand, nobody else can hold the best possible flush.',
        ],
        cards: { hero: ['Kh', 'Kd'], board: ['Js', '8s', '4s'], caption: 'Kings with no spade on a monotone flop.' },
      },
      {
        heading: 'Ace-High Flops',
        paragraphs: [
          'On a flop like A♦ 9♣ 4♥, think about who is likely to hold an ace. The player who raised before the flop has many ace hands in their raising chart (A-K, A-Q, A-J, A-A). A player who just called often re-raised their best aces instead.',
          'An ace on the flop also changes your own hand. K♣ K♥ was an overpair before, but now any ace beats it. Treat it as a medium hand: keep the pot small rather than betting big three times.',
        ],
        cards: { hero: ['Kc', 'Kh'], board: ['Ad', '9c', '4h'], caption: 'Kings become a medium hand when an ace flops.' },
      },
    ],
    keyTakeaways: [
      'Paired flops are hard to hit, but a big raise there often means three of a kind or a full house.',
      'On monotone flops, two cards of the suit already make a flush; one card of the suit is a draw.',
      'Ace-high flops suit the preflop raiser, and they turn kings or queens into medium hands.',
    ],
    mythBuster: {
      myth: 'On a monotone flop you must bet huge with an overpair to scare away flush draws.',
      truth: 'A huge bet folds out the worse hands you beat and keeps in the flushes that beat you. Smaller bets or checks lose less when you are behind.',
    },
    beginnerTrap:
      'Betting big on every street with pocket kings on an A-9-4 board because kings are a premium starting hand. After the ace arrives, mostly better hands will call.',
    proTip:
      'On a monotone flop, look at your own suits first. Holding the ace or king of that suit changes your options a lot.',
    lingoSlugs: ['paired-board', 'monotone-board', 'blocker', 'overpair'],
    quickCheck: {
      prompt: 'All three flop cards are clubs in Hold’em. What must an opponent hold to have a flush already?',
      options: [
        'One club',
        'Any pocket pair',
        'Two clubs',
      ],
      answerIndex: 2,
      feedback: 'Three clubs on the table plus two clubs in a hand make five. One club in a hand gives only four so far.',
    },
  },

  'lesson-4-1-4': {
    id: 'lesson-4-1-4',
    phaseNumber: 4,
    headline: 'Who Can Have the Strongest Hand?',
    summary:
      'Consider the hands each player might have. One player can have stronger hands on average while another can hold more of the very strongest combinations.',
    workedExample:
      'An early-position player raises and the big blind calls. On A♠ K♦ 5♣, the raiser holds aces, kings and ace-king far more often. On 7♥ 6♣ 5♦, the big blind holds more straights and two pairs, because it calls with hands like 8-4 and 6-5 that a tight early raise folds.',
    durationMin: 6,
    sections: [
      {
        heading: 'Whose Hands Like This Board Better?',
        paragraphs: [
          'You almost never know an opponent’s exact two cards. Instead, think about the whole group of hands they could hold. Players call this group a range. In Phase 3 you saw ranges as starting-hand charts: the hands a player raises or calls with from each seat.',
          'Suppose a player raises from early position with a tight chart and the big blind calls. The flop is A♠ K♦ 5♣. The raiser’s chart is full of A-A, K-K, A-K and A-Q. The big blind usually re-raises its very best hands before the flop, and calls with many hands like 8-7 suited and Q-9 that missed this flop completely.',
          'When one player’s range has more good hands on a board, that player has the range advantage. A player with the range advantage can bet small and often, because the opponent’s many weak hands struggle to continue.',
        ],
        cards: ['As', 'Kd', '5c'],
      },
      {
        heading: 'Who Holds More of the Very Best Hands?',
        paragraphs: [
          'A second question is who holds more of the very strongest hands: sets, two pairs, straights and flushes. That is called the nut advantage. The nuts means the best possible hand on the board.',
          'Change the flop to 7♥ 6♣ 5♦. The early raiser still has big pairs like A-A and K-K, and can have a set with 7-7 or 6-6. But the big blind calls with many more low connected hands: 9-8 and 8-4 make straights, and 7-6, 7-5 and 6-5 make two pair. On this flop the caller has the nut advantage.',
        ],
        bullets: [
          'When you hold more of the best hands, larger bets become possible, because your strongest hands want a big pot.',
          'When your opponent holds more of the best hands, check more often and avoid building a big pot with one pair.',
          'Rule of thumb: high, spread-out flops (A-K-5, K-Q-4) suit the preflop raiser; low, connected flops (8-7-5, 6-5-4) suit the big blind caller.',
        ],
        cards: ['7h', '6c', '5d'],
      },
    ],
    keyTakeaways: [
      'A range is the group of hands a player could hold. Think in ranges, not exact cards.',
      'Range advantage means more good hands overall. It allows small, frequent bets.',
      'Nut advantage means more of the very best hands. High boards usually suit the raiser; low connected boards usually suit the caller.',
    ],
    mythBuster: {
      myth: 'The player who raised before the flop has the advantage on every flop.',
      truth: 'On low connected flops like 8-7-5 or 6-5-4, the caller holds many straights and two pairs that a tight raiser folded before the flop.',
    },
    beginnerTrap:
      'Firing big bets with A-K or Q-Q on 7-6-5 or 8-7-4 after raising from early position, straight into the caller’s straights and two pairs.',
    proTip:
      'Ask one question on every flop: “Who has more of the very strong hands here, the raiser or the caller?” If it is the caller, check more often.',
    lingoSlugs: ['range', 'range-advantage', 'nut-advantage', 'the-nuts'],
    quickCheck: {
      prompt: 'The flop is seven-six-four. Which private cards already make a straight?',
      options: [
        'Eight-five',
        'Ace-king',
        'Seven-seven',
      ],
      answerIndex: 0,
      feedback: 'Four, five, six, seven and eight form a straight. Connected low cards can be stronger here than a high pair.',
    },
  },

  'lesson-4-1-5': {
    id: 'lesson-4-1-5',
    phaseNumber: 4,
    headline: 'Think in Groups of Hands',
    summary:
      'You rarely know an opponent’s exact cards. Start with several plausible hands and narrow the group as they check, bet, call or raise.',
    workedExample:
      'A player raises before the flop and bets on king-seven-two. Consider strong kings, pairs and bluffs before deciding that they must hold ace-king.',
    durationMin: 6,
    sections: [
      {
        heading: 'Narrow the Range One Action at a Time',
        paragraphs: [
          'Guessing one exact hand (“he has pocket jacks”) leads to bad decisions, because you stop noticing everything else they could hold. Instead, start with their range and remove hands as each action tells you more. Think of it as a funnel that gets narrower on every street.',
          'Follow one hand. You raise on the button with A♣ K♦ and the big blind calls.',
        ],
        bullets: [
          'Before the flop: the big blind called instead of re-raising, so A-A, K-K and A-K are less likely. Many medium pairs, suited aces, high cards and suited connectors remain.',
          'Flop K♠ 9♥ 4♦: they check, you bet a third of the pot, and they call. Hands that missed completely, like 7-6 or Q-3, usually fold. Kings, nines, fours, pocket pairs like 8-8, straight draws like Q-J, J-10 and Q-10, and a few sets remain.',
          'Turn 2♣: they check, you bet again, and they call. Many small pairs fold now. Their range leans toward kings, good nines, the straight draws and the rare set.',
          'River 7♣: no straight or flush arrived. Their range is mostly kings and nines you beat, a few sets that beat you, and missed straight draws.',
        ],
        cards: { hero: ['Ac', 'Kd'], board: ['Ks', '9h', '4d', '2c', '7c'], caption: 'Each call removes some hands from the big blind’s range.' },
      },
      {
        heading: 'Use the Range to Decide',
        paragraphs: [
          'Thinking in ranges stops “monster under the bed” folds. Yes, the big blind could hold 4-4, but there are only three ways to be dealt it here, since one four is on the board. Compare that with the many king and nine hands you beat.',
          'It also stops wasted bluffs. If the range left by the river is mostly pairs that do not like to fold, a bluff will rarely work.',
        ],
        bullets: [
          'Remove what their actions make unlikely first: “They only called before the flop, so their very best hands are less likely.”',
          'Sort what remains into three rough groups: hands that beat you, hands you beat, and missed draws.',
          'Plan ahead: before you bet the flop, think about which turn cards you will bet again on and which ones will make you slow down.',
        ],
      },
    ],
    keyTakeaways: [
      'Put opponents on a range that narrows after every action, not on one exact hand.',
      'Ask what their earlier actions made unlikely, then compare your hand with everything that remains.',
      'Make a rough plan for the next card before you put chips in.',
    ],
    mythBuster: {
      myth: 'Great players look into an opponent’s eyes and name their exact two cards.',
      truth: 'Strong players think in ranges and narrow them with each action. What looks like a perfect read is usually careful elimination.',
    },
    beginnerTrap:
      'Deciding “he must have the set” and folding top pair with a top kicker against a range that holds far more weaker kings and missed draws.',
    proTip:
      'When you review a hand, write the opponent’s river range in three parts: hands that beat me, hands I beat, missed draws.',
    lingoSlugs: ['range', 'combo', 'villain', 'showdown'],
    quickCheck: {
      prompt: 'A player raises before the flop and bets on king-seven-two. What can you reasonably conclude?',
      options: [
        'They must have ace-king.',
        'Several hands could play this way.',
        'They can no longer be bluffing.',
      ],
      answerIndex: 1,
      feedback: 'A king, another pair or a bluff could lead to the same bet. Keep more than one possibility in mind.',
    },
  },

  // ═════════════════════════════════════════════════════════════════════════
  // COURSE 4.2: BETTING AFTER THE FLOP
  // ═════════════════════════════════════════════════════════════════════════

  'lesson-4-2-1': {
    id: 'lesson-4-2-1',
    phaseNumber: 4,
    headline: 'Give Your Bet a Purpose',
    summary:
      'Before betting, name a weaker hand that might call or a stronger hand that might fold. This helps you distinguish a value bet from a bluff.',
    workedExample:
      'You hold a strong pair and expect someone with a weaker pair to call. That is a value bet. A bluff instead needs a better hand to fold.',
    durationMin: 5,
    sections: [
      {
        heading: 'The Two Reasons to Bet',
        paragraphs: [
          'Course 4.1 taught you to read your hand, the board and your opponent’s range. Now you start putting chips in. Before any bet, know why you are making it. There are only two main reasons.',
        ],
        bullets: [
          'A value bet: you expect a worse hand to call. If you win more than half the time when called, the bet earns chips.',
          'A bluff: you expect a better hand to fold. It earns chips when the opponent folds often enough.',
          'A small extra reason is protection. With 8-8 on 7-5-2, a bet can make Q-J fold. Q-J has 6 outs (three queens and three jacks), about one chance in four to pass you by the river, so it is better if it folds. Protection is a bonus, never the only reason to bet.',
        ],
      },
      {
        heading: 'Test Every Bet Before You Make It',
        paragraphs: [
          'Ask two questions: “If my opponent calls, which worse hands call?” and “If they fold, which better hands fold?” If you can answer neither, the bet has no purpose.',
          'Example: you hold J♠ 9♠ on K♦ 9♣ 4♥ 2♦ A♣ and your opponent checks the river. If you bet, hands worse than your pair of nines fold, and kings and aces call. Nothing worse calls and nothing better folds, so checking is better. Your nines can still win at showdown.',
        ],
        bullets: [
          'Worse hands will call: bet for value.',
          'Better hands will fold often enough: a bluff can work.',
          'Neither: check. “Betting to find out where I stand” costs chips, because only better hands keep playing.',
        ],
        cards: { hero: ['Js', '9s'], board: ['Kd', '9c', '4h', '2d', 'Ac'], caption: 'Middle pair on the river: worse hands fold and better hands call.' },
      },
    ],
    keyTakeaways: [
      'Bet for value (a worse hand calls) or as a bluff (a better hand folds).',
      '“Betting for information” loses chips: worse hands fold and better hands call or raise.',
      'Before betting, name the worse hands that call or the better hands that fold. If you cannot, check.',
    ],
    mythBuster: {
      myth: 'Betting a medium pair to find out where you stand is careful poker.',
      truth: 'You learn little and pay for it. A check keeps the pot small and lets your pair win at showdown against hands you beat.',
    },
    beginnerTrap:
      'Betting the river with a medium hand that no worse hand will call and no better hand will fold, turning a showdown win into a loss.',
    proTip:
      'Before clicking Bet, say “value” or “bluff” to yourself. If neither word fits, click Check.',
    lingoSlugs: ['value-bet', 'bluff', 'showdown', 'expected-value'],
    quickCheck: {
      prompt: 'You bet because you expect a player with a weaker pair to call. What is that bet called?',
      options: [
        'A bluff',
        'A value bet',
        'A blind',
      ],
      answerIndex: 1,
      feedback: 'A value bet earns chips when a worse hand calls. Consider which hands would pay the price.',
    },
  },

  'lesson-4-2-2': {
    id: 'lesson-4-2-2',
    phaseNumber: 4,
    headline: 'Try a Small Flop Bet',
    summary:
      'On some flops with few draws, a small bet can get called by weaker hands or make missed hands fold while risking fewer chips.',
    workedExample:
      'With 30 chips in the pot, a one-third-pot bet is 10. Ask which weaker hands might call and which missed hands might fold.',
    durationMin: 6,
    sections: [
      {
        heading: 'Bets Are Measured Against the Pot',
        paragraphs: [
          'Players describe bet sizes as a share of the pot. With 30 in the pot, a one-third-pot bet is 10, a half-pot bet is 15 and a pot-sized bet is 30.',
          'The size sets two prices. Your opponent’s price to call works the way Phase 3 taught: the call divided by the pot after the call. Your own price as a bluffer is your bet divided by the pot plus your bet.',
        ],
        bullets: [
          `Bet 10 into 30: your opponent calls 10 to play for a final pot of 50, so they need to win ${REQ_EQ_THIRD} of the time.`,
          `The same bet as a bluff risks 10 to win the 30 already there, so it profits if they fold more than 10 out of 40, which is ${BE_THIRD} of the time.`,
        ],
        mathBox: {
          formula: 'Caller’s price = call ÷ pot after the call | Bluff needs folds = bet ÷ (pot + bet)',
          inputs: 'Pot 30, bet 10',
          result: `Caller needs to win ${REQ_EQ_THIRD} | Bluff needs ${BE_THIRD} folds`,
        },
      },
      {
        heading: 'Why Small Bets Fit Dry, High Flops',
        paragraphs: [
          'Suppose you raised on the button, the big blind called, and the flop is K♥ 8♣ 3♦. It is dry, and from Lesson 4.1.4 you know the raiser has more strong kings and big pairs here.',
          'A bet by the preflop raiser on the flop is called a continuation bet, or c-bet. Course 4.3 covers when to make one. Here, a small one does two jobs at once.',
        ],
        bullets: [
          'It makes hands that missed completely fold almost as often as a big bet would, while risking less.',
          'When you hold a strong king, it keeps weaker pairs like 8-x or 6-6 calling, where a big bet might make them fold.',
          'Use the same small size with your strong hands and your bluffs, so your bet size does not tell opponents which one you have.',
        ],
        cards: ['Kh', '8c', '3d'],
      },
    ],
    keyTakeaways: [
      'Measure bets as a share of the pot: one-third, half, two-thirds or the whole pot.',
      `A one-third-pot bluff needs folds ${BE_THIRD} of the time; a caller needs to win ${REQ_EQ_THIRD} of the time.`,
      'On dry, high flops that suit your range, a small bet often wins the pot and keeps weaker pairs paying.',
    ],
    mythBuster: {
      myth: 'A small bet looks weak and invites opponents to raise you.',
      truth: 'If you bet the same small size with your strong hands, players who raise it will often run into those strong hands.',
    },
    beginnerTrap:
      'Betting small when you miss and big when you hit, which lets observant opponents read your hand from the size.',
    proTip:
      'Do the bluff math once at the table: bet ÷ (pot + bet). One-third pot needs 25% folds, half pot 33%, a full pot 50%.',
    lingoSlugs: ['c-bet', 'dry-board', 'range-advantage', 'sizing-tell'],
    quickCheck: {
      prompt: 'With 30 chips in the pot, how many chips make a one-third-pot bet?',
      options: [
        '10',
        '15',
        '30',
      ],
      answerIndex: 0,
      feedback: 'Split 30 into three equal parts. Betting one part risks 10 chips.',
    },
  },

  'lesson-4-2-3': {
    id: 'lesson-4-2-3',
    phaseNumber: 4,
    headline: 'When a Larger Bet Makes Sense',
    summary:
      'On connected boards, strong hands may want a bigger bet. Think about which weaker hands and draws can still call at that price.',
    workedExample:
      'You hold a set on a board with two diamonds. A larger bet can still get called by a pair or a draw. Pick a size those hands can continue against.',
    durationMin: 6,
    sections: [
      {
        heading: 'Make Draws Pay More on Wet Flops',
        paragraphs: [
          'On a wet flop like Q♦ 9♦ 7♣, many hands your opponent calls with are draws. A tiny bet gives every draw a cheap price to see the next card. A larger bet makes the same draw pay more.',
          `Compare the prices. Facing a one-third-pot bet, a caller needs to win ${REQ_EQ_THIRD} of the time. Facing a three-quarter-pot bet, they need ${REQ_EQ_THREE_QUARTERS}. A flush draw on the flop hits on the very next card only about ${FLUSH_TURN_EQ} of the time. The small bet prices that draw close to fair; the bigger bet charges it well above what one card is worth. Draws can still win more chips later when they hit, so larger bets do not make every call wrong, but they do make draws pay.`,
        ],
        cards: { hero: ['7h', '7s'], board: ['Qd', '9d', '7c'], caption: 'A set of sevens on a wet flop: bet bigger so draws pay.' },
        mathBox: {
          formula: 'Caller’s price = call ÷ pot after the call',
          inputs: 'One-third-pot bet vs three-quarter-pot bet, against a flush draw with one card to come',
          result: `One-third pot: caller needs ${REQ_EQ_THIRD} | Three-quarter pot: caller needs ${REQ_EQ_THREE_QUARTERS} | Flush draw hits the next card about ${FLUSH_TURN_EQ}`,
        },
      },
      {
        heading: 'Bet Less Often, but Bigger',
        paragraphs: [
          'On wet flops your opponent connects more often, so bet fewer hands. When you do bet, use a size around two-thirds to three-quarters of the pot.',
          'The hands that bet end up being strong hands and strong draws, while medium hands check. If your opponent calls a large flop bet, you know they likely have a real pair or a real draw, which makes the turn easier to plan.',
        ],
        bullets: [
          'Bet bigger for value: overpairs, top pair with a good kicker, two pair, sets and straights.',
          'Bet bigger with strong draws: flush draws and open-ended straight draws (Course 4.4 explains this “semi-bluff”).',
          'Check: weak middle pairs, small pocket pairs and hands with no pair and no draw.',
        ],
      },
    ],
    keyTakeaways: [
      'On wet, connected flops, bet less often and bigger, around two-thirds to three-quarters of the pot.',
      `Bigger bets charge draws more: ${REQ_EQ_THREE_QUARTERS} to call a three-quarter-pot bet versus ${REQ_EQ_THIRD} against one-third pot.`,
      'Dry flop: small and often. Wet flop: bigger and selective.',
    ],
    mythBuster: {
      myth: 'Betting big on wet boards is risky because you might get raised.',
      truth: 'Betting tiny on wet boards is riskier: it gives every draw a cheap look at the next card and invites cheap raises.',
    },
    beginnerTrap:
      'Betting three-quarters of the pot with nothing at all, like A♠ 3♣ on J♥ 10♥ 8♠, where your opponent connects often and rarely folds.',
    proTip:
      'Remember one line: “Dry flop, small and often. Wet flop, big and selective.”',
    lingoSlugs: ['wet-board', 'pot-odds', 'value-bet', 'semi-bluff'],
    quickCheck: {
      prompt: 'You hold three of a kind on a flop with two hearts. Why might you make a larger bet?',
      options: [
        'A larger bet removes the hearts from the deck.',
        'A weaker pair or heart draw may still call the higher price.',
        'A larger bet guarantees the next card is safe.',
      ],
      answerIndex: 1,
      feedback: 'A bigger bet changes the price of continuing. It does not change which card comes next.',
    },
  },

  'lesson-4-2-4': {
    id: 'lesson-4-2-4',
    phaseNumber: 4,
    headline: 'Check Behind',
    summary:
      'When everyone checks to you and you act last, you can check to end the round. This can be useful when your hand might win without a bigger pot.',
    workedExample:
      'You have a middle pair and the other player checks to you. Checking behind lets you see the turn without making a bigger pot.',
    durationMin: 5,
    sections: [
      {
        heading: 'What Checking Behind Gains',
        paragraphs: [
          'When you act last and everyone checks to you, checking ends the betting round. Players call this checking behind or checking back. It is not giving up. With a medium hand from Bucket 3, it often beats betting.',
          'Example: you hold A♥ 10♦ on K♠ 10♣ 5♦, second pair, and your opponent checks.',
        ],
        bullets: [
          'It keeps the pot small. Medium hands rarely want three rounds of betting.',
          'It keeps bluffs in. After you check, some opponents bet the turn or river with nothing, and your pair can call and win.',
          'It avoids a check-raise. If you bet and get raised, you may have to fold a hand that was ahead.',
          'It gives you a free card. You see the turn without paying more.',
        ],
        cards: { hero: ['Ah', 'Td'], board: ['Ks', 'Tc', '5d'], caption: 'Second pair acting last: a good hand to check behind.' },
      },
      {
        heading: 'Do Not Only Check Your Worst Hands',
        paragraphs: [
          'If you only ever check behind with nothing, observant opponents learn that your check means weakness, and they bet the turn every time to take the pot. A bet on the turn by the player who checked the flop is often called a probe bet.',
          'Checking some medium hands, like second pair, weak top pair or J-J on Q-8-3, means your checks are not always weak, so those turn bets can run into a hand that calls.',
        ],
        bullets: [
          'Good hands to check behind: second pair, weak top pair, pocket pairs below the top card, and ace-high that may still win.',
          'After checking the flop, you can often call a modest turn bet, or bet yourself if your opponent checks the turn again.',
        ],
      },
    ],
    keyTakeaways: [
      'Acting last, checking behind with a medium hand keeps the pot small, lets opponents bluff and avoids check-raises.',
      'Check some medium hands, not only your worst ones, so your checks are not an easy target.',
      'If your opponent checks again on the turn, you can bet then with the new card in view.',
    ],
    mythBuster: {
      myth: 'Checking behind on the flop means you gave up the pot.',
      truth: 'You still hold your cards and often win the pot later, at showdown or by calling a bluff.',
    },
    beginnerTrap:
      'Betting second pair on the flop, getting check-raised, and folding the best hand. Checking behind would have avoided that.',
    proTip:
      'Before betting a medium pair in position, ask: “Will worse hands call me on three streets?” If not, checking behind is often cleaner.',
    lingoSlugs: ['check-back', 'pot-control', 'in-position', 'probe-bet'],
    quickCheck: {
      prompt: 'You have middle pair and act last. Everyone checks to you on the flop. What happens if you check too?',
      options: [
        'You give up your hand.',
        'The first player can now raise your check.',
        'The turn is dealt with no more chips added.',
      ],
      answerIndex: 2,
      feedback: 'With no bet outstanding, the last check closes that betting round. You keep your hand.',
    },
  },

  'lesson-4-2-5': {
    id: 'lesson-4-2-5',
    phaseNumber: 4,
    headline: 'Play Against Several Opponents',
    summary:
      'More players means more chances someone connected with the board. A bluff must get past every remaining player to win immediately.',
    workedExample:
      'You missed the flop against three opponents. Even if one would fold to a bet, two others might call. Checking deserves a look.',
    durationMin: 5,
    sections: [
      {
        heading: 'One Bet, Three Decisions',
        paragraphs: [
          'You raised before the flop with ace-queen. Three opponents called. The flop comes ten-eight-five in three suits. Your ace and queen have not paired.',
          'One opponent might fold seven-four. Another might call with a ten. A third might hold nine-seven, which needs a six or a jack for a straight, and want to see the turn. The first fold alone cannot win the pot for you.',
        ],
        cards: { hero: ['Ah', 'Qc'], board: ['Ts', '8d', '5c'], caption: 'Your ace-high hand faces three separate decisions.' },
      },
      {
        heading: 'Why Bluffs Fail More Often',
        paragraphs: [
          'Each extra opponent is another chance that someone connected with the board. If each of three players would fold half the time on their own, all three fold together only about one time in eight (half of a half of a half, 12.5%).',
          'So against several opponents, bet mostly for value with strong hands, and check more of your misses. If nobody has bet, you may check. A player behind you can still bet. If everyone checks, the turn is dealt with no more chips added.',
        ],
        bullets: [
          'Count the players still holding cards before you bet.',
          'With a strong hand, ask which of them could call with a worse hand.',
          'If someone raises, include that new action before deciding what to do next.',
        ],
      },
    ],
    keyTakeaways: [
      'A bet wins immediately only when everyone else folds.',
      'Against several opponents, bluff less and bet mostly with strong hands.',
      'Checking gives the next player a decision unless you act last.',
    ],
    mythBuster: {
      myth: 'Raising before the flop obliges me to bet when I miss.',
      truth: 'Each betting round starts a new decision. You can check when nobody has bet.',
    },
    beginnerTrap: 'Counting the first fold as a successful bluff while two opponents still have cards.',
    proTip: 'Before betting, count the hands that are still live.',
    lingoSlugs: ['bluff', 'fold-equity', 'value-bet', 'c-bet'],
    quickCheck: {
      prompt: 'You miss the flop against three opponents. How many must fold to your bet for you to win immediately?',
      options: [
        'All three',
        'Any one opponent',
        'Any two opponents',
      ],
      answerIndex: 0,
      feedback: 'One caller is enough to keep the hand going. A bluff against several players needs more folds.',
    },
  },

  // ═════════════════════════════════════════════════════════════════════════
  // COURSE 4.3: WHEN TO BET, CHECK OR FOLD
  // ═════════════════════════════════════════════════════════════════════════

  'lesson-4-3-1': {
    id: 'lesson-4-3-1',
    phaseNumber: 4,
    headline: 'Decide Whether to Bet Again',
    summary:
      'After raising before the flop, look at the shared cards and your opponent before betting again. Checking is a legal option when no one has bet.',
    workedExample:
      'You raised with ace-queen and missed a low connected flop. Before betting again, ask which hands your opponent called with before the flop.',
    durationMin: 6,
    sections: [
      {
        heading: 'Why the Preflop Raiser Often Bets Again',
        paragraphs: [
          'Course 4.2 gave every bet a job. Now put those tools to work on the most common flop decision. You raised before the flop, one player called, and they check to you. A bet now is a continuation bet, or c-bet.',
          'Two facts make c-bets useful. First, two unpaired cards miss the flop, with no pair or better, about two times in three. Second, your preflop raise already told a story of strong cards, so a bet on a flop that fits your range is believable.',
        ],
        bullets: [
          'Acting last (in position): you choose between betting and taking a free turn card, and you act last on later streets too.',
          'Acting first (out of position): be more selective. If you bet and get called, your opponent still acts after you on every later street.',
          'Checking is always allowed when nobody has bet. A preflop raise never forces you to bet again.',
        ],
      },
      {
        heading: 'Three Questions Before Every C-Bet',
        paragraphs: [
          'Run three quick checks, each from an earlier lesson.',
        ],
        bullets: [
          'Whose range does this board suit (Lesson 4.1.4)? A-K-4 suits the raiser; 8-7-5 suits the big blind.',
          'How many opponents are left (Lesson 4.2.5)? Against two or more, bet mostly strong hands.',
          'What is the bet’s job (Lesson 4.2.1)? Value, a bluff that can make better hands fold, or a strong draw. If none fits, check.',
        ],
        cards: { hero: ['Ac', 'Qd'], board: ['9h', '8h', '7c'], caption: 'Ace-queen missed a low connected flop that suits the caller.' },
      },
    ],
    keyTakeaways: [
      'A c-bet is a flop bet by the preflop raiser. Unpaired hands miss the flop about two times in three, so c-bets often win.',
      'C-bet more freely when you act last and on flops that suit your range; be more selective when you act first.',
      'Never c-bet every flop. Check when the board suits your opponent or several players remain.',
    ],
    mythBuster: {
      myth: 'If you raised before the flop, you must always bet the flop so you do not look weak.',
      truth: 'Betting every flop loses chips on boards like 8-7-5 and in pots with several players. Checking there is part of winning play.',
    },
    beginnerTrap:
      'Betting big with missed overcards, acting first, on a 9-8-6 two-tone flop, then facing a raise you must fold to.',
    proTip:
      'Think of the c-bet as chapter two of the story your preflop raise started. If the flop does not fit that story, check.',
    lingoSlugs: ['c-bet', 'in-position', 'out-of-position', 'fold-equity'],
    quickCheck: {
      prompt: 'You raised before the flop and missed. Your only opponent checks to you. Which action is available?',
      options: [
        'Call the check',
        'Match your preflop raise again',
        'Check behind or bet',
      ],
      answerIndex: 2,
      feedback: 'There is no new bet to match. Look at the board and the opponent before deciding whether to bet.',
    },
  },

  'lesson-4-3-2': {
    id: 'lesson-4-3-2',
    phaseNumber: 4,
    headline: 'Build a Pot With a Strong Hand',
    summary:
      'When weaker hands can call, betting gives them a price to continue. Recheck the board before you bet the next round.',
    workedExample:
      'You flop three of a kind against a player who often calls with a pair. Betting now can collect chips while their pair still looks good to them.',
    durationMin: 6,
    sections: [
      {
        heading: 'Bet Your Strong Hands Early',
        paragraphs: [
          'When beginners flop a set, like 7♠ 7♥ on K♦ 7♣ 4♠, they often check to avoid scaring anyone away. Checking a strong hand to lure opponents in is called slow-playing, and it is usually a mistake.',
          'Pots grow quickly when each bet is a share of a bigger pot. Start with 6 big blinds in the pot. Bet 4 on the flop, 10 on the turn and 25 on the river, each about two-thirds to three-quarters of the pot. If you are called each time, the pot ends at 84. Check the flop and make the same-sized bets on the turn (4) and river (10), and it ends at only 34.',
        ],
        bullets: [
          'Opponents call flop bets with top pair, middle pair and draws. Each call adds to the pot you expect to win.',
          'A free card can bring an ace, a flush card or a straight card that stops their action, or even beats you.',
          'Many hands that would call a bet, like K-Q or K-J here, will call anyway. Checking just lets them pay less.',
        ],
        cards: { hero: ['7s', '7h'], board: ['Kd', '7c', '4s'], caption: 'A set of sevens: bet so the pot grows while the king calls.' },
      },
      {
        heading: 'The Rare Time to Slow-Play',
        paragraphs: [
          'Slow-playing can work on very dry boards where your own cards make it hard for the opponent to have anything worth calling with. For example, with K♠ K♥ on K♦ 7♣ 2♠ you hold two of the kings, so your opponent rarely has a king. Against a player who likes to bluff when checked to, a check can win more.',
          'On boards with flush or straight draws, against players who call a lot, and in pots with several players, bet your strong hands.',
        ],
      },
    ],
    keyTakeaways: [
      'Bet your Bucket 1 hands on flop, turn and river so the pot grows while weaker hands call.',
      'Checking the flop can leave the final pot less than half as big and gives draws a free card.',
      'Slow-play only on very dry boards where your cards block your opponent’s calling hands.',
    ],
    mythBuster: {
      myth: 'Trapping with sets and flushes is how good players win big pots.',
      truth: 'Big pots are built one bet at a time. Betting strong hands early collects from top pairs, overpairs and draws.',
    },
    beginnerTrap:
      'Checking a set on J♥ 9♥ 6♣ to be sneaky, then watching the 8♥ turn complete straights and flushes for free.',
    proTip:
      'Think backwards from the river: “How big must the pot be by then for my river bet to win a lot?” Then start betting on the flop.',
    lingoSlugs: ['slow-play', 'value-bet', 'monster-hand', 'set'],
    quickCheck: {
      prompt: 'You flop three of a kind against a player who often calls with one pair. What is one reason to bet now?',
      options: [
        'Checking would give them the pot immediately.',
        'Betting guarantees three of a kind stays ahead.',
        'Their weaker pair may put more chips in the pot.',
      ],
      answerIndex: 2,
      feedback: 'A call from a weaker hand adds value now. A later card may change which hands are ahead or willing to call.',
    },
  },

  'lesson-4-3-3': {
    id: 'lesson-4-3-3',
    phaseNumber: 4,
    headline: 'Find a Small River Value Bet',
    summary:
      'With no cards left to come, think about the weaker hands that could call. A close value bet depends on what your opponent will pay with.',
    workedExample:
      'You hold top pair on the river. Picture the weaker pairs that would call a small bet, then compare them with the better hands that would call too.',
    durationMin: 6,
    sections: [
      {
        heading: 'What a Thin Value Bet Is',
        paragraphs: [
          'Lesson 4.2.1 said a value bet wants a worse hand to call. On the river no more cards come, so the test is simple: of the hands that would call your bet, do you beat more than half? If yes, the bet earns chips even though you will sometimes lose to a better hand. A close value bet like this is called a thin value bet.',
          'Example: you hold A♠ J♦ on J♣ 8♠ 4♦ 2♥ 6♣. Your opponent checks the river. Weaker jacks (K-J, Q-J, J-10), eights and pocket pairs like 9-9 or 10-10 may call. Better hands such as two pair, a set, or the rare 7-5 straight exist, but there are fewer of them.',
        ],
        bullets: [
          'You do not need to be sure you are ahead. You need to beat most of the hands that call.',
          'Use a smaller size, around one-third to one-half of the pot. Weaker pairs call small bets that they would fold to a pot-sized bet.',
        ],
        cards: { hero: ['As', 'Jd'], board: ['Jc', '8s', '4d', '2h', '6c'], caption: 'Top pair, ace kicker, on a quiet river.' },
      },
      {
        heading: 'Bet, Then Fold If Raised',
        paragraphs: [
          'Many beginners skip thin value bets because they fear a raise. But you can bet and then fold if a cautious opponent suddenly raises. This is called a bet-fold.',
          'Many players rarely raise the river as a bluff. So a small river bet collects from their worse pairs, and when they do raise, you can usually let the hand go (Lesson 4.3.5 covers that decision).',
        ],
        bullets: [
          'Best targets: players who call down with any pair.',
          'Skip thin value against very aggressive players who raise rivers as bluffs, and on rivers that complete four-card straights or flushes, where worse pairs will not call.',
        ],
      },
    ],
    keyTakeaways: [
      'Bet the river for thin value when your hand beats more than half of the hands that will call.',
      'Use a modest size, about one-third to one-half of the pot, so weaker pairs can still call.',
      'Bet-fold: make the small value bet and fold if a cautious opponent raises.',
    ],
    mythBuster: {
      myth: 'If your river value bet gets called by a better hand, betting was a mistake.',
      truth: 'A bet that wins two times out of three when called still earns chips. Losing sometimes is part of a good value bet.',
    },
    beginnerTrap:
      'Checking back top pair with a good kicker on a quiet river “just to see a showdown,” and missing chips a weaker pair would have paid.',
    proTip:
      'When checked to on a quiet river, ask: “Would a worse pair call a bet of a third or half the pot?” If yes, bet, and be ready to fold to a raise.',
    lingoSlugs: ['thin-value-bet', 'value-bet', 'river', 'calling-station'],
    quickCheck: {
      prompt: 'You hold top pair on the river. Which observation supports a small value bet?',
      options: [
        'Every weaker hand folds and every better hand calls.',
        'The opponent often calls small bets with weaker pairs.',
        'The turn card has yet to be dealt.',
      ],
      answerIndex: 1,
      feedback: 'With no cards left, a value bet needs calls from worse hands often enough to pay.',
    },
  },

  'lesson-4-3-4': {
    id: 'lesson-4-3-4',
    phaseNumber: 4,
    headline: 'Keep a Medium Hand Manageable',
    summary:
      'With a hand that can win at showdown, checking can keep the pot small. Reassess if your opponent bets or the board changes.',
    workedExample:
      'You have second pair and act last on the turn. A check lets you see the river for the current pot, provided no one else remains to act.',
    durationMin: 5,
    sections: [
      {
        heading: 'Match the Pot to Your Hand',
        paragraphs: [
          'Lesson 4.3.2 showed how fast pots grow when you bet every street. That is great with a very strong hand and dangerous with a medium one. If a Bucket 3 hand, like Q-J on Q-9-4 or 9-9 on J-7-2, bets three times, by the river mostly better hands are still calling.',
          'Keeping the pot small on purpose is called pot control. The usual way is to skip one betting round, often by checking behind on the flop or the turn when you act last, so a medium hand plays a two-bet pot instead of a three-bet pot.',
        ],
        bullets: [
          'Bet the flop, check the turn, then bet or call the river: good when you want to charge draws on the flop but avoid a big pot later.',
          'Check the flop, then call or bet later: good on dry boards with second pair or a pocket pair, like 10-10 on K-7-2.',
          'Acting first: check and call a modest bet instead of betting or raising, so the pot stays small and your opponent’s bluffs stay in.',
        ],
        cards: { hero: ['Qh', 'Jd'], board: ['Qs', '9c', '4d'], caption: 'Top pair with a jack kicker: often a two-bet hand.' },
      },
      {
        heading: 'Why Acting Last Helps',
        paragraphs: [
          'When you act last and your opponent checks, your own check ends the round. You decide whether the pot grows. When you act first, you cannot stop your opponent from betting, which is one reason Phase 3 suggested playing fewer hands from early seats.',
          'Pot control is not passive. You keep the pot medium so you can comfortably call a river bluff or make a thin value bet on a safe river (Lesson 4.3.3).',
        ],
      },
    ],
    keyTakeaways: [
      'Pot control means keeping the pot small with a medium hand, usually by skipping one betting round.',
      'Acting last makes pot control easy: your check ends the round.',
      'Checking back the turn with a medium top pair avoids a check-raise and keeps weaker pairs around for the river.',
    ],
    mythBuster: {
      myth: 'If you bet the flop with top pair and a weak kicker, you must keep betting the turn.',
      truth: 'Betting every street with a weak top pair mostly gets called by better top pairs and two pairs. Checking the turn keeps the pot manageable.',
    },
    beginnerTrap:
      'Betting three times with Q-10 on Q-8-4-2-7 against a careful player who keeps calling with K-Q, A-Q and sets.',
    proTip:
      'Before betting the turn with one pair, ask: “Would I be happy if they raise right now?” If not, check behind.',
    lingoSlugs: ['pot-control', 'in-position', 'thin-value-bet', 'spr'],
    quickCheck: {
      prompt: 'You have second pair and act last on the turn. Your only opponent checks. How can you see the river without adding chips?',
      options: [
        'Make a small bet',
        'Fold your pair',
        'Check behind',
      ],
      answerIndex: 2,
      feedback: 'When the last player checks and there is no bet to match, the betting round ends at the current pot size.',
    },
  },

  'lesson-4-3-5': {
    id: 'lesson-4-3-5',
    phaseNumber: 4,
    headline: 'Reconsider After a Big Raise',
    summary:
      'A raise changes the price and what your opponent might hold. A strong-looking pair can still be a reasonable fold.',
    workedExample:
      'You have one pair. A player who has only called suddenly raises a large turn bet. Reassess the hand before matching the raise.',
    durationMin: 6,
    sections: [
      {
        heading: 'A Turn Raise Is a Loud Signal',
        paragraphs: [
          'Poker coach Andrew Seidman popularized a rule often called the Baluga Theorem: when an opponent raises you on the turn, think hard about whether one pair is still good.',
          'The reason is how most everyday players behave. Many of them bluff on the flop, but far fewer bluff-raise the turn or river, where the bets are bigger. When a player who has only been calling suddenly raises the turn, their range is usually two pair, a set, a straight or a flush.',
        ],
        bullets: [
          'Example: you hold A♥ K♠ on K♦ 9♣ 6♠ and bet; a careful opponent calls. On the 4♦ turn you bet again and they check-raise. Hands like K-9, 6-4, 9-9 or 6-6 beat you, and against them your top pair has only a handful of outs.',
          'Calling one pair against a turn or river raise makes more sense when the stacks left are small compared with the pot, when this opponent has shown big bluffs before, or when you also hold a strong draw.',
        ],
        cards: { hero: ['Ah', 'Ks'], board: ['Kd', '9c', '6s', '4d'], caption: 'Top pair, top kicker, facing a turn check-raise.' },
      },
      {
        heading: 'Three Questions Before You Call',
        paragraphs: [
          'A chip you save is worth the same as a chip you win. Folding a strong-looking pair is not fear: it is reading what the raise means.',
        ],
        bullets: [
          'Does this player ever raise big as a bluff?',
          'Which draws or missed hands could they be bluffing with on this board?',
          'Does my hand beat any of the hands they would raise for value?',
          'If the player is cautious and you beat none of their value hands, fold.',
        ],
      },
    ],
    keyTakeaways: [
      'Facing a turn or river raise, reassess one pair; against cautious players it is often a fold.',
      'Most everyday players rarely bluff-raise the turn or river, so those raises usually mean two pair or better.',
      'Call more when stacks are small, the player bluffs a lot, or you also hold a strong draw.',
    ],
    mythBuster: {
      myth: 'You can never fold pocket aces or top pair with a top kicker.',
      truth: 'Refusing to fold one pair against a cautious player’s big raise is one of the most expensive habits in poker.',
    },
    beginnerTrap:
      'Saying “he probably has a set, but I have to see it,” and paying a large call out of curiosity.',
    proTip:
      'Keep a note of your best folds when you review sessions. A correct fold saved chips just like a win earned them.',
    lingoSlugs: ['check-raise', 'exploitative-play', 'villain', 'spr'],
    quickCheck: {
      prompt: 'You hold one pair. A player who was calling suddenly makes a large turn raise. What changed?',
      options: [
        'The price and the hands their action suggests',
        'The rank of your private cards',
        'The number of cards on the board',
      ],
      answerIndex: 0,
      feedback: 'A raise asks you to pay more. Compare your pair with the hands that might make that raise before deciding.',
    },
  },

  // ═════════════════════════════════════════════════════════════════════════
  // COURSE 4.4: THE TURN, BLUFFS AND THE RIVER
  // ═════════════════════════════════════════════════════════════════════════

  'lesson-4-4-1': {
    id: 'lesson-4-4-1',
    phaseNumber: 4,
    headline: 'Read the Turn Card',
    summary:
      'Compare the fourth shared card with the flop. It might complete a draw, make a higher pair possible or change very little.',
    workedExample:
      'The flop has two clubs and the turn brings a third. Recheck which flushes are now possible and whether either player could realistically have one.',
    durationMin: 6,
    sections: [
      {
        heading: 'Four Kinds of Turn Card',
        paragraphs: [
          'Course 4.3 showed how to play strong, medium and weak hands. The rest of this phase follows a hand to the end: the turn, bluffing, and the river. When the fourth card arrives, sort it into one of four kinds, then sort your hand into its bucket again (Lesson 4.1.1).',
        ],
        bullets: [
          'A blank (also called a brick), like 2♣ on K♠ 9♦ 5♥: nothing changes. Hands that were ahead stay ahead.',
          'A high card, like A♦ on J♣ 8♠ 4♦: it fits the preflop raiser’s range better than the caller’s, and it makes flop pairs like a jack or an eight feel weaker.',
          'A draw-completing card, like 9♥ on Q♥ 8♥ 6♣: a third heart allows flushes, and 10-7 or J-10 now make straights. Slow down with one pair; the caller’s range has many of those draws. Players call this a scare card.',
          'A board-pairing card, like 8♦ on Q♠ 8♣ 3♥: three eights and full houses become possible. A low or middle card pairing tends to help the caller, who plays more of those ranks.',
        ],
        cards: { board: ['Jc', '8s', '4d', 'Ad'], caption: 'An ace on the turn after a jack-high flop.' },
      },
      {
        heading: 'Plan the Turn Before You Bet the Flop',
        paragraphs: [
          'Lesson 4.1.5 asked you to plan ahead. Do it whenever you bet the flop. Say you bet Q♠ 10♠ on J♣ 8♦ 4♠: you have a gutshot (any nine makes a straight) and one spade. Good turns to bet again include a nine (your straight), a spade (now a flush draw too), a king (now an open-ended straight draw), and a queen (a pair). A blank like the 2♥ is a reason to slow down.',
          'Turn bets are often bigger than dry-flop bets, around two-thirds to three-quarters of the pot, because only one card is left and draws should pay to see it.',
        ],
        bullets: [
          'Keep betting on cards that help your range or your hand.',
          'Slow down with one pair when a turn completes flushes or straights.',
        ],
      },
    ],
    keyTakeaways: [
      'Sort every turn: blank, high card, draw-completing card or board-pairing card.',
      'A high card on a low flop helps the preflop raiser and is a good card to keep betting.',
      'When the turn completes a flush or straight, check more with one pair to keep the pot small.',
    ],
    mythBuster: {
      myth: 'When a flush card hits the turn, bet big to scare your opponent away.',
      truth: 'If your opponent called the flop on a two-tone board, they hold more flush draws than a random hand. Betting big with one pair pays off their flushes and folds only worse hands.',
    },
    beginnerTrap:
      'Checking every turn after a flop bet even when an ace or king arrives, one of the best cards to keep betting as the preflop raiser.',
    proTip:
      'On a low flop like 9-7-3, an ace, king or queen turn helps the preflop raiser; a 6, 8, 10 or third card of a suit helps the caller.',
    lingoSlugs: ['turn', 'brick', 'scare-card', 'barrel'],
    quickCheck: {
      prompt: 'The flop has two clubs and the turn is another club. What can a player with two clubs now have?',
      options: [
        'Only a flush draw',
        'A made flush',
        'A full house from the three clubs alone',
      ],
      answerIndex: 1,
      feedback: 'Three clubs on the board plus two in the hand make a five-card flush. Reconsider your hand when the turn changes the board.',
    },
  },

  'lesson-4-4-2': {
    id: 'lesson-4-4-2',
    phaseNumber: 4,
    headline: 'Bluff With a Draw',
    summary:
      'A bet with a draw can win when opponents fold. If called, an unseen card may still complete your hand. This is called a semi-bluff.',
    workedExample:
      'You have four hearts with one shared card still to come. A bet might win now. If called, a fifth heart could still improve you to a flush.',
    durationMin: 6,
    sections: [
      {
        heading: 'Two Ways to Win',
        paragraphs: [
          'Lesson 4.2.1 called a bet that wants better hands to fold a bluff. A pure bluff with nothing loses whenever it is called. A semi-bluff is a bet or raise with a hand that is behind now but can improve, usually a draw. It wins in two ways.',
        ],
        bullets: [
          'Fold now: your opponent folds a better hand, like a small pair or ace-high, and you win the pot at once.',
          `Improve later: if called, you can still make your hand. Phase 3’s rule of 4 says 9 outs is about 36% with two cards to come; the exact figure is ${FLUSH_FLOP_EQ}. On the turn, with only the river to come, it is about ${FLUSH_RIVER_EQ}.`,
          'Hitting your draw usually wins, but not always: a bigger flush or a full house can still beat you.',
        ],
        cards: { hero: ['As', 'Qs'], board: ['Ks', '7s', '4d'], caption: 'The best possible flush draw: the ace-high (nut) flush draw.' },
      },
      {
        heading: 'Which Draws to Bet',
        paragraphs: [
          'Bet draws that cannot win by checking and have many outs. Be careful betting weak draws, and remember that a semi-bluff only works against players who can fold.',
        ],
        bullets: [
          `Good semi-bluffs: flush draws (best with the ace of the suit), open-ended straight draws like J-10 on Q-9-3 (8 outs, ${OESD_FLOP_EQ} by the river), and combo draws like 8♠ 7♠ on 9♠ 6♠ 2♦, a flush draw plus an open-ended straight draw (15 outs, ${COMBO_FLOP_EQ} by the river).`,
          'Better to call: a pair plus a weak draw, like 8♠ 7♠ on 10♥ 8♣ 6♠. You can already win at showdown, so avoid getting raised off your hand.',
          'Usually not: a small gutshot (4 outs) against a player who never folds.',
        ],
      },
    ],
    keyTakeaways: [
      'A semi-bluff bets a draw: it wins when the opponent folds now or when the draw hits later.',
      `With two cards to come, a flush draw hits about ${FLUSH_FLOP_EQ} of the time and an open-ended straight draw about ${OESD_FLOP_EQ}.`,
      'Semi-bluff strong draws against players who can fold; call with weaker draws that already have a pair.',
    ],
    mythBuster: {
      myth: 'Always just call with draws to see the next card as cheaply as possible.',
      truth: 'Calling every draw gives up the chance to win the pot right away, and leaves the pot small on the times you hit.',
    },
    beginnerTrap:
      'Moving all-in with a 4-out gutshot against a player who never folds top pair.',
    proTip:
      'Count your outs before you bet a draw. Eight or more outs with no pair is a good starting point for a semi-bluff.',
    lingoSlugs: ['semi-bluff', 'fold-equity', 'outs', 'equity'],
    quickCheck: {
      prompt: 'You bet with four hearts and one card to come. Besides getting a fold, how might you win?',
      options: [
        'A call makes four hearts count as a flush.',
        'Betting awards you an extra river card.',
        'A river heart could make a winning flush.',
      ],
      answerIndex: 2,
      feedback: 'A semi-bluff gives you two possible routes. An opponent may fold now, or your hand may improve after a call.',
    },
  },

  'lesson-4-4-3': {
    id: 'lesson-4-4-3',
    phaseNumber: 4,
    headline: 'Choose a Bluff Candidate',
    summary:
      'Consider whether your cards can improve and whether they remove strong hands your opponent might hold. Also ask which better hands could actually fold.',
    workedExample:
      'You missed an open-ended straight draw. Before bluffing, name a better hand that might fold and check whether your prior bets fit the hand you represent.',
    durationMin: 6,
    sections: [
      {
        heading: 'A Three-Part Bluff Checklist',
        paragraphs: [
          'When your draw misses, or you never had one, you may think about a bluff on the turn or river. Check your hand against three tests. If it fails two of them, check instead.',
        ],
        bullets: [
          'It cannot win by checking. Bluff with missed hands like 8-7 or Q-J high, never with a pair like 9-9 that can already win at showdown.',
          'It holds a card that removes your opponent’s best hands. On K♠ 9♦ 6♠ 3♣ 2♠, holding the A♠ means nobody else can have the ace-high flush, the best possible hand. A card that does this is called a blocker.',
          'It tells a believable story. Your earlier bets should fit the strong hand you are pretending to have. If you checked the flop and turn on a dry board, a sudden big river bet is hard to believe.',
        ],
        cards: { hero: ['As', 'Jd'], board: ['Ks', '9d', '6s', '3c', '2s'], caption: 'Holding the A♠ when three spades are on the board.' },
      },
      {
        heading: 'Blockers Work Both Ways',
        paragraphs: [
          'You want to block hands that would call you, and you want to avoid blocking hands that would fold.',
          'On J♦ 9♦ 4♣ 2♠ 7♣, the diamond draw missed. Bluffing with K♦ 10♦ means you hold two of the diamonds, so your opponent has fewer missed diamond draws, which are hands that would fold. Q♠ 10♠, another missed straight draw, leaves all those missed diamond draws in their range, so a bluff gets more folds.',
        ],
        bullets: [
          'Good river bluff: the ace of a completed flush suit, which blocks the best flush.',
          'Good river bluff: a missed draw that does not block your opponent’s missed draws.',
          'Poor river bluff: ace-high or a medium pair that could win at showdown.',
        ],
      },
    ],
    keyTakeaways: [
      'Good bluffs cannot win by checking, hold useful blockers and tell a believable story.',
      'Holding the ace of a three-card flush suit on the board blocks the best flush.',
      'Do not turn a hand that can win at showdown into a bluff.',
    ],
    mythBuster: {
      myth: 'The best hand to bluff with is always the worst hand you could hold.',
      truth: 'Missed hands differ. One with the right blocker gets more folds than a random one.',
    },
    beginnerTrap:
      'Bluffing a missed diamond draw on a quiet river and forgetting that your two diamonds remove the missed diamond draws that would have folded.',
    proTip:
      'Before a river bluff, ask: “What strong hand am I representing, and would I have played it this way on the flop and turn?” If not, check.',
    lingoSlugs: ['blocker', 'bluff', 'fold-equity', 'range'],
    quickCheck: {
      prompt: 'A third spade lands on the river. You have only the ace of spades and no pair. Which opposing hand can you rule out?',
      options: [
        'Every spade flush',
        'An ace-high spade flush',
        'Every pair of aces',
      ],
      answerIndex: 1,
      feedback: 'You hold the only ace of spades, so nobody else can have that ace-high flush. Two other spades can still give an opponent a flush.',
    },
  },

  'lesson-4-4-4': {
    id: 'lesson-4-4-4',
    phaseNumber: 4,
    headline: 'Choose Who to Bluff',
    summary:
      'A bluff gains value when opponents fold enough hands. If a player frequently calls with weak pairs, strong hands make better betting candidates.',
    workedExample:
      'A player has called several river bets with weak pairs. Before trying to bluff them, consider whether you have seen them fold similar hands.',
    durationMin: 5,
    sections: [
      {
        heading: 'Do Not Bluff a Player Who Will Not Fold',
        paragraphs: [
          `Lesson 4.2.2 gave the bluff price: bet ÷ (pot + bet). A two-thirds-pot bluff needs your opponent to fold more than ${BE_TWO_THIRDS} of the time; a pot-sized bluff needs ${BE_FULL_POT}.`,
          'Some players call almost every bet with any pair. Players call them calling stations. Against them, no blocker or story helps: the fold you need rarely comes.',
        ],
        bullets: [
          'Against frequent callers: bluff very rarely, and value-bet more, even with top pair and a weak kicker or a good second pair.',
          'Against tight players who fold a lot: bluff more often, especially when a scary turn or river arrives.',
        ],
      },
      {
        heading: 'Bluff When Their Range Is Capped',
        paragraphs: [
          'Even a solid player is a good bluff target when their earlier actions make strong hands unlikely. A range with few strong hands at the top is called a capped range.',
          'Example: you raised before the flop and bet J♦ 8♣ 4♠; your opponent called. On the 2♥ turn, both of you checked. The river is the A♠. Most players would have bet or raised sets and two pairs by now, so their range is mostly a jack, an eight or a pocket pair. Your preflop raise includes many aces, so a large river bet tells a believable story and puts their one-pair hands in a tough spot.',
        ],
        bullets: [
          'Signs of a capped range: they only called before the flop, they checked or called rather than raising on a board where they would usually raise strong hands, or they checked back when they could have bet.',
          'When your range still holds strong hands and theirs mostly holds one pair, a large bet puts the most pressure on them.',
        ],
        cards: { board: ['Jd', '8c', '4s', '2h', 'As'], caption: 'After checks on the turn, an ace river suits the preflop raiser.' },
      },
    ],
    keyTakeaways: [
      'Do not bluff calling stations; value-bet them instead.',
      'Bluff tight players and opponents whose earlier checks and calls make strong hands unlikely.',
      `Compare how often they will fold with your price: ${BE_THIRD} for one-third pot, ${BE_HALF} for half pot, ${BE_TWO_THIRDS} for two-thirds pot, ${BE_FULL_POT} for a pot-sized bet.`,
    ],
    mythBuster: {
      myth: 'If someone called my flop and turn bets, I need a big river bluff to finally push them off.',
      truth: 'A player who already called twice often holds a hand they like. Against frequent callers, give up the bluff and value-bet them in later hands.',
    },
    beginnerTrap:
      'Trying a three-street bluff against a player who called down with bottom pair a few hands ago.',
    proTip:
      'Before any river bluff, label the player: “frequent caller: give up” or “folds a lot, or capped: consider the bluff.”',
    lingoSlugs: ['calling-station', 'capped-range', 'fold-equity', 'nit'],
    quickCheck: {
      prompt: 'A player often calls river bets with weak pairs. What makes bluffing them harder?',
      options: [
        'They may keep a better hand instead of folding.',
        'You must bet twice as much by rule.',
        'Their calls change the river card.',
      ],
      answerIndex: 0,
      feedback: 'A bluff needs better hands to fold. Use their past calls as a clue and keep watching for changes.',
    },
  },

  'lesson-4-4-5': {
    id: 'lesson-4-4-5',
    phaseNumber: 4,
    headline: 'Decide on the River',
    summary:
      'There are no more shared cards to come. Facing a bet, compare the price of a call with how often your hand could beat the hands your opponent would bet.',
    workedExample:
      'There are 60 chips in the middle after your opponent’s river bet. A call costs you 20. You need to win at least one time in four to break even.',
    durationMin: 7,
    sections: [
      {
        heading: 'On the River, Hands Are Finished',
        paragraphs: [
          'On the flop and turn, draws can still improve. On the river nothing more comes: your hand either wins or loses. That makes the river the cleanest decision in poker, and it lets you use one routine every time.',
          'Because medium hands prefer to check and reach showdown cheaply, river bets usually come from two kinds of hands: strong hands betting for value and missed hands bluffing. Players call this a polarized range. Bets that look the same can come from either end, which is why your price matters.',
        ],
      },
      {
        heading: 'Your River Routine When It Is Your Turn to Bet',
        paragraphs: [
          'First name your hand’s bucket again (Lesson 4.1.1), then follow the matching line.',
        ],
        bullets: [
          'Strong hand: bet for value. Choose a size the worse hands you beat will call.',
          'Close hand, like top pair: ask “Would worse hands call a bet of a third or half the pot?” If yes, make a thin value bet (Lesson 4.3.3). If no, check.',
          'Medium hand that can win at showdown: check. It is too weak to get called by worse and too strong to bluff with.',
          'Nothing: bluff only if all three hold: your story is believable, this opponent folds enough (Lesson 4.4.4), and your hand passes the bluff checklist (Lesson 4.4.3). Otherwise check and give up.',
        ],
      },
      {
        heading: 'Your River Routine When You Face a Bet',
        paragraphs: [
          'A medium hand that beats your opponent’s bluffs but loses to their value bets is called a bluff-catcher. Facing a river bet with one, use the pot-odds math from Phase 3.',
          `Step 1, the price: divide your call by the pot after your call. Facing a half-pot bet you need to win ${REQ_EQ_HALF} of the time; facing a pot-sized bet, ${REQ_EQ_FULL_POT}.`,
          'Step 2, the bluffs: think about how often this opponent bets here with a hand you beat. Did obvious draws miss? Does this player bluff? A cautious player who rarely bluffs makes the call worse; a player with many missed draws makes it better.',
          'Step 3, decide: if your hand wins more often than the price, call. If not, fold. Raise only when your hand is strong enough that worse hands can call the raise.',
        ],
        bullets: [
          'Example: you hold Q♣ J♣ on Q♥ 9♥ 5♣ 2♦ 3♠. The heart draw missed. Your opponent bets 20 into 40. You must call 20 to make an 80-chip pot, so you need to win one time in four, 25%.',
          'If you can name enough missed heart draws and bluffs among their bets to reach one in four, call. If this player only bets the river with two pair or better, fold.',
          `A useful link: if a player bets half the pot, they can bluff with about one bet in four (${BLUFF_SHARE_HALF}) before calling becomes profitable for you; with a pot-sized bet, about one in three (${BLUFF_SHARE_POT}).`,
        ],
        cards: { hero: ['Qc', 'Jc'], board: ['Qh', '9h', '5c', '2d', '3s'], caption: 'Top pair facing a half-pot river bet after the heart draw missed.' },
        mathBox: {
          formula: 'Break-even = your call ÷ pot after your call',
          inputs: 'Pot 40, river bet 20, your call 20',
          result: `20 ÷ 80 = ${REQ_EQ_HALF}: call if you win more than one time in four`,
        },
      },
      {
        heading: 'Ready for Phase 5',
        paragraphs: [
          'You now have a plan for every street: read the flop, give each bet a job, manage the pot, read the turn, and finish with the river routine. Phase 5 puts it all together: reading opponents, tournament decisions, managing your budget and reviewing full hands.',
        ],
      },
    ],
    keyTakeaways: [
      'Your turn to bet: value-bet strong hands, thin value-bet close hands that worse hands will call, check medium hands, and bluff only when the story, the opponent and the checklist all agree.',
      `Facing a bet: price = call ÷ pot after the call. ${REQ_EQ_HALF} against a half-pot bet, ${REQ_EQ_FULL_POT} against a pot-sized bet.`,
      'Call with a bluff-catcher when draws missed and the player bluffs; fold against cautious players or when the draws came in.',
    ],
    mythBuster: {
      myth: 'A huge river bet must be a bluff, because a strong hand would bet small to get called.',
      truth: 'Most everyday players make their biggest river bets with their strongest hands. Check for missed draws and the player’s habits before calling a big bet.',
    },
    beginnerTrap:
      'Calling big river bets after the flush completes against a cautious player “just to keep them honest.”',
    proTip:
      'Facing a tough river bet, name three realistic bluffs your opponent could hold. If you cannot name even two, fold.',
    lingoSlugs: ['polarized-range', 'pot-odds', 'river', 'thin-value-bet'],
    quickCheck: {
      prompt: 'There are 60 chips in the pot after a river bet. Calling costs 20. Ignoring ties and fees, how often must you win to break even?',
      options: [
        'One time in three',
        'One time in two',
        'One time in four',
      ],
      answerIndex: 2,
      feedback: 'If you call, the pot totals 80. Your 20-chip call is one quarter of that final pot.',
    },
  },
});
