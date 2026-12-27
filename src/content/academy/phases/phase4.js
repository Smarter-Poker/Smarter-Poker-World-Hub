/**
 * ZERO-TO-HERO POKER ACADEMY - PHASE 4 LESSON CONTENT
 * ═══════════════════════════════════════════════════════════════════════════
 * Phase 4: Playing After the Flop (Days 17-23)
 * Courses 4.1 to 4.4 | 20 lessons keyed by topic; lessonRegistry.mjs places each one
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

  'what-the-flop-gave-you': {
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
          'Middle pair and bottom pair match the middle or lowest card on an unpaired flop. Pocket nines on K-7-2 are below the king but above the seven.',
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
          'A bucket describes strength on this board, not in general. Top pair with an ace kicker on K♥ 7♦ 2♣ is a strong hand. With ace-jack on J♠ 10♠ 9♥, top pair is more fragile because opponents can have straights or strong draws.',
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
          'The bucket can change each time a card arrives. Hold Q♣ Q♦ on J♥ 8♠ 3♥ and you have an overpair, Bucket 2. If the turn is the 10♥, a third heart lets two-heart hands make a flush, and hands like 9-7 now make a straight. Your queens drop to Bucket 3.',
          'Two common mistakes are building a huge pot with a Bucket 3 hand when worse hands will fold, and repeatedly checking a Bucket 1 hand when weaker hands would call.',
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

  'read-the-flop': {
    phaseNumber: 4,
    headline: 'Read the Flop',
    summary:
      'Three separated ranks in different suits leave few immediate draws. When ranks connect or suits match, more turn cards can change who leads.',
    workedExample:
      'Compare K♠ 7♦ 2♣ with J♥ 10♥ 8♠. On the first flop, completing a straight or flush takes both remaining cards. On the second, two hearts allow flush draws, and the close ranks allow straights and straight draws, so many turn cards can change who is ahead.',
    durationMin: 6,
    sections: [
      {
        heading: 'Dry Boards: Few Draws, Few Changes',
        paragraphs: [
          'Board texture means how the flop cards fit together. Look at K♠ 7♦ 2♣. The three suits are all different, which players call a rainbow flop, so a flush needs help on both streets. The ranks are far apart, so no one can make a straight on the turn either.',
          'A flop like this is called dry. Few turn cards complete a draw, but a weaker pair can still improve.',
        ],
        bullets: [
          'Signs of a dry flop: three suits with wide gaps like K-7-2 or A-8-3, or three suits with a pair far from the other card like Q-Q-4.',
          'On dry flops, players mostly have a pair or nothing. There are few draws for a bet to charge.',
        ],
        cards: ['Ks', '7d', '2c'],
      },
      {
        heading: 'Wet Boards: Many Draws, Many Changes',
        paragraphs: [
          'Now look at J♥ 10♥ 8♠. Two cards share a suit, which players call a two-tone flop, so anyone with two hearts has a flush draw. The ranks are close, so a player with Q-9 or 9-7 already has a straight, and hands like K-Q, A-9 or A-7 have straight draws.',
          'A flop like this is called wet. Any heart, and any queen, nine or seven, can change who is ahead on the turn. That means a hand that leads now can easily be passed later.',
        ],
        bullets: [
          'Signs of a wet flop: two or three cards of one suit, and ranks close together (J-10-8, 10-9-7, 9-8-6).',
          'On wet flops, more of your opponent’s hands can be draws, two pair or straights, so medium hands are in more danger.',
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
          'Ranks: are they spread apart, or are there three distinct ranks within a five-rank stretch that could give someone a straight?',
        ],
      },
    ],
    keyTakeaways: [
      'Dry flops (K-7-2 rainbow, A-8-3 rainbow) have few draws, so the hand that leads now usually still leads later.',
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

  'paired-and-single-suit-boards': {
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
          'On a flop like Q♠ Q♦ 5♣, two queens remain outside the board. If neither is in your hand, both are unseen. Most of the time both players have missed, and the player with a pocket pair or high cards often has the best hand.',
          'A pair on the board also makes full houses possible. A player holding 5-5 already has fives full of queens. When a player puts in a big raise on a paired board, take three of a kind or a full house seriously.',
        ],
        bullets: [
          'High paired flops (Q-Q-5, K-K-4) are usually dry: few hands improved, and small bets often win the pot.',
          'On low paired flops like 6-6-2, a big blind who calls widely can have more hands with trips than a tight early raiser. The raiser can still have more big pairs.',
        ],
        cards: ['Qs', 'Qd', '5c'],
      },
      {
        heading: 'Monotone Flops',
        paragraphs: [
          'A monotone flop has three cards of one suit, like J♠ 8♠ 4♠. Anyone holding two spades already has a flush. Anyone holding one spade has a flush draw that needs one more spade.',
          'With K♥ K♦, a fourth spade gives any opponent holding a spade a flush. If both remaining cards are spades, you can play the flush on the board. Play these hands more carefully: smaller bets, more checks, and caution if someone raises.',
          'Holding the ace of the suit matters. On this flop, holding A♠ prevents any opponent from having an ace-high flush. You still need another spade in your hand to have a flush now.',
        ],
        cards: { hero: ['Kh', 'Kd'], board: ['Js', '8s', '4s'], caption: 'Kings with no spade on a monotone flop.' },
      },
      {
        heading: 'Ace-High Flops',
        paragraphs: [
          'On a flop like A♦ 9♣ 4♥, think about who is likely to hold an ace. The player who raised before the flop has many ace hands in their raising chart (A-K, A-Q, A-J, A-A). A player who only called would usually have re-raised their best aces, so fewer strong aces remain in their range.',
          'An ace on the flop also changes your own hand. K♣ K♥ was a strong starting pair. On A♦ 9♣ 4♥, any ace beats it. Treat it as a medium hand: keep the pot small rather than betting big three times.',
        ],
        cards: { hero: ['Kc', 'Kh'], board: ['Ad', '9c', '4h'], caption: 'Kings become a medium hand when an ace flops.' },
      },
    ],
    keyTakeaways: [
      'Paired flops are hard to hit, but a big raise there often means three of a kind or a full house.',
      'On monotone flops, two cards of the suit already make a flush; one card of the suit is a draw.',
      'A dry ace-high flop like A-9-4 rainbow often favors the preflop raiser. Pocket kings or queens now lose to any ace.',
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

  'strongest-possible-hand': {
    phaseNumber: 4,
    headline: 'Who Can Have the Strongest Hand?',
    summary:
      'Consider the hands each player might have. One player can have stronger hands on average while another can hold more of the very strongest combinations.',
    workedExample:
      'An early-position player raises and the big blind calls. On A♠ K♦ 5♣, the raiser holds aces, kings and ace-king far more often. On 7♥ 6♣ 5♦, a wide big blind defense can include straights and two pair from hands like suited 8-4 and suited 6-5 that a tight early raiser usually folds.',
    durationMin: 6,
    sections: [
      {
        heading: 'Whose Hands Like This Board Better?',
        paragraphs: [
          'You almost never know an opponent’s exact two cards. Instead, think about the whole group of hands they could hold. Players call this group a range. In Phase 3 you saw ranges as starting-hand charts: the hands a player raises or calls with from each seat.',
          'Suppose a player raises from early position with a tight chart and the big blind calls. The flop is A♠ K♦ 5♣. The raiser’s chart is full of A-A, K-K, A-K and A-Q. The big blind usually re-raises its very best hands before the flop, and calls with many hands like 8-7 suited and Q-9 that missed this flop completely.',
          'Heads-up, the player whose range has higher average equity has the range advantage. On this dry flop, a small bet can put many weak hands under pressure.',
        ],
        cards: ['As', 'Kd', '5c'],
      },
      {
        heading: 'Who Holds More of the Very Best Hands?',
        paragraphs: [
          'Which range has a higher proportion of the strongest hands on this board? That range has the nut advantage. The nuts are the best possible hand given the board.',
          'Change the flop to 7♥ 6♣ 5♦. The early raiser still has big pairs like A-A and K-K, and can have a set with 7-7 or 6-6. But the big blind calls with many more low connected hands: 9-8 and 8-4 make straights, and 7-6, 7-5 and 6-5 make two pair. On this flop the caller has the nut advantage.',
        ],
        bullets: [
          'When you hold more of the best hands, larger bets become possible, because your strongest hands want a big pot.',
          'When your opponent holds more of the best hands, check more often and avoid building a big pot with one pair.',
          'Rule of thumb: two high cards and a low card (A-K-5, K-Q-4) often favor the early raiser. Low connected flops (8-7-5, 6-5-4) can give the big blind more straights.',
        ],
        cards: ['7h', '6c', '5d'],
      },
    ],
    keyTakeaways: [
      'A range is the group of hands a player could hold. Think in ranges, not exact cards.',
      'Range advantage means higher average equity. On a dry board it can support small, frequent bets.',
      'Nut advantage means more of the very best hands. High boards usually suit the raiser; low connected boards usually suit the caller.',
    ],
    mythBuster: {
      myth: 'The player who raised before the flop has the advantage on every flop.',
      truth: 'On low connected flops like 8-7-5 or 6-5-4, the big blind can have straights and two pair with hands a tight opener would usually fold.',
    },
    beginnerTrap:
      'Firing big bets with A-K or Q-Q on 7-6-5 or 8-7-4 after raising from early position, straight into the caller’s straights and two pair.',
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

  'groups-of-hands': {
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
          'If you decide “they have pocket jacks,” you can miss other hands that fit. After each action, give more weight to likely hands and less to unlikely ones. Your estimate usually narrows as the hand unfolds.',
          'Follow one hand. You raise on the button with A♣ K♦ and the big blind calls.',
        ],
        bullets: [
          'Before the flop: the big blind called instead of re-raising, so A-A, K-K and A-K are less likely. Many medium pairs, suited aces, high cards and suited connectors remain.',
          'Flop K♠ 9♥ 4♦: they check, you bet a third of the pot, and they call. Hands that missed completely, like 7-6 or Q-3, usually fold. Kings, nines, fours, pocket pairs like 8-8, straight draws like Q-J, J-10 and Q-10, and a few sets remain.',
          'Turn 2♣: they check, you bet half the pot, and they call. Many small pairs and gutshots may fold for that price. Give more weight to kings and strong nines, but allow for two pair and sets.',
          'River 7♣: no straight or flush arrived. You beat weaker kings, one pair of nines and missed gutshots. Sets and two pair beat you, including nine-seven if they called twice. Another ace-king ties you.',
        ],
        cards: { hero: ['Ac', 'Kd'], board: ['Ks', '9h', '4d', '2c', '7c'], caption: 'Which hands become less likely after two calls?' },
      },
      {
        heading: 'Use the Range to Decide',
        paragraphs: [
          'Thinking in ranges stops “monster under the bed” folds. Yes, the big blind could hold 4-4, but there are only three ways to be dealt it here, since one four is on the board. Compare that with the many king and nine hands you beat.',
          'It also stops wasted bluffs. If the range left by the river is mostly pairs that do not like to fold, a bluff will rarely work.',
        ],
        bullets: [
          'Start by giving less weight to unlikely hands: “They only called before the flop, so their very best hands are less likely.”',
          'Compare hands at showdown: which beat you, which tie and which lose? Look for missed draws that could bluff.',
          'Plan ahead: before you bet the flop, think about which turn cards you will bet again on and which ones will make you slow down.',
        ],
      },
    ],
    keyTakeaways: [
      'Update the range of hands your opponent could hold after each action.',
      'Ask what their earlier actions made unlikely, then compare your hand with everything that remains.',
      'Make a rough plan for the next card before you put chips in.',
    ],
    mythBuster: {
      myth: 'Great players look into an opponent’s eyes and name their exact two cards.',
      truth: 'Strong players think in ranges and narrow them with each action. What looks like a perfect read is usually careful elimination.',
    },
    beginnerTrap:
      'Deciding “they must have the set” and folding top pair with a top kicker against a range that holds far more weaker kings and missed draws.',
    proTip:
      'Group river hands by whether you win, tie or lose. Which missed draws might your opponent bluff with?',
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

  'bet-with-a-purpose': {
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
          'Course 4.1 taught you to read your hand, the board and your opponent’s range. Now you start putting chips in. Before any bet, know why you are making it. Start with value and bluffing.',
        ],
        bullets: [
          'A value bet: you expect a worse hand to call. On the river against one player, aim to beat more hands than you lose to when called.',
          'A bluff: you expect a better hand to fold. It earns chips when the opponent folds often enough.',
          'Before the river, consider protection. With 8-8 on 7-5-2, a bet can make Q-J fold. A fold denies Q-J a chance to hit one of 6 outs on the turn, three queens and three jacks. Weigh that benefit against the cost of betting into stronger hands.',
        ],
      },
      {
        heading: 'Test Every Bet Before You Make It',
        paragraphs: [
          'Ask two questions: “If my opponent calls, which worse hands call?” and “If they fold, which better hands fold?” On the river, consider checking if neither comes to mind.',
          'Example: you hold J♠ 9♠ on K♦ 9♣ 4♥ 2♦ A♣ and your opponent checks the river. Suppose weaker hands fold and better hands like kings and aces always call. Check back. Your nines still beat missed draws at showdown, and checking costs you nothing.',
        ],
        bullets: [
          'Mostly weaker hands will call: consider betting for value.',
          'Better hands will fold often enough: a bluff can work.',
          'Neither: check back on the river. Betting just for information can cost you chips when you could see the showdown for free.',
        ],
        cards: { hero: ['Js', '9s'], board: ['Kd', '9c', '4h', '2d', 'Ac'], caption: 'A pair of nines on the river. Would a weaker hand call?' },
      },
    ],
    keyTakeaways: [
      'Bet for value (a worse hand calls) or as a bluff (a better hand folds).',
      'An opponent can call with a draw, a weak pair or a strong hand they want to disguise. Betting for information can be expensive.',
      'Before betting, name the worse hands that call or the better hands that fold. If you cannot, check.',
    ],
    mythBuster: {
      myth: 'Betting a medium pair to find out where you stand is careful poker.',
      truth: 'You learn little and pay for it. A check keeps the pot small and lets your pair win at showdown against hands you beat.',
    },
    beginnerTrap:
      'Betting the river when no worse hand calls and no better hand folds risks extra chips against stronger hands.',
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

  'small-flop-bet': {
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
          'Assume one opponent, no rake and no further betting. For break-even equity, divide the call by the pot after calling. If a bluff always loses when called, divide the bet by the pot plus that bet to find the break-even fold rate.',
        ],
        bullets: [
          `Bet 10 into 30: your opponent calls 10 to play for a final pot of 50, so they need to win ${REQ_EQ_THIRD} of the time.`,
          `A pure bluff risks 10 to win 30. It breaks even at 10 folds in 40 attempts, or ${BE_THIRD}. More folds mean a profit.`,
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
          'Suppose you raised on the button, the big blind called, and the flop is K♥ 8♣ 3♦. This dry flop usually favors you because strong kings and high pairs make up more of your range.',
          'When the last preflop raiser opens the betting on the flop, that is a continuation bet, or c-bet. Here a small bet can do two jobs.',
        ],
        bullets: [
          'It can make hands that missed completely fold while risking fewer chips than a large bet.',
          'When you hold a strong king, a small bet can get calls from weaker pairs like 8-7 or 6-6, where a big bet might make them fold.',
          'Use the same small size with your strong hands and your bluffs, so your bet size does not tell opponents which one you have.',
        ],
        cards: ['Kh', '8c', '3d'],
      },
    ],
    keyTakeaways: [
      'Measure bets as a share of the pot: one-third, half, two-thirds or the whole pot.',
      `Heads up on the river without rake, a pure bluff for one third of the pot breaks even at ${BE_THIRD} folds. The caller needs ${REQ_EQ_THIRD} equity.`,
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

  'larger-bet': {
    phaseNumber: 4,
    headline: 'When a Larger Bet Makes Sense',
    summary:
      'On boards with many draws, strong hands may want a bigger bet. Think about which weaker hands and draws can still call at that price.',
    workedExample:
      'You hold a set on a board with two diamonds. A larger bet can still get called by a pair or a draw. Pick a size those hands can continue against.',
    durationMin: 6,
    sections: [
      {
        heading: 'Make Draws Pay More on Wet Flops',
        paragraphs: [
          'On a wet flop like Q♦ 9♦ 7♣, many hands your opponent calls with are draws. A tiny bet gives every draw a cheap price to see the next card. A larger bet makes the same draw pay more.',
          `Compare the prices. One third of the pot requires ${REQ_EQ_THIRD} equity to call and three quarters requires ${REQ_EQ_THREE_QUARTERS}, assuming no rake or further bets. With nine unseen diamonds among 47 unknown cards, the chance of a diamond on the turn is about ${FLUSH_TURN_EQ}. Both prices exceed that chance. The larger bet leaves a wider gap. Your total equity can differ because another card may help you, or a flush may still lose.`,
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
          'When a wet flop connects well with the caller’s range, consider betting less often. Try two-thirds to three-quarters of the pot with hands that benefit from a larger bet.',
          'Start with strong hands and strong draws, and check more often with medium hands. A large bet may narrow the calling range to pairs, stronger made hands and draws. Keep all three in mind on the turn.',
        ],
        bullets: [
          'Value candidates: overpairs, top pair with a good kicker, two pair, sets and straights.',
          'Semi-bluff candidates: strong flush draws and open-ended straight draws that could improve if called.',
          'Consider checking: weak middle pairs, small pocket pairs that missed and hands with no pair or draw.',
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
      truth: 'A small bet gives draws a better price. With a strong hand, consider betting more if weaker hands and draws will still call.',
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

  'check-behind': {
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
          'If you check back only weak hands, observant opponents may attack on the turn. Suppose you raised preflop and checked back the flop. When the big blind called preflop and now leads the turn, that is a probe bet.',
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

  'several-opponents': {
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
          'One opponent might fold king-three. Another might call with a ten. A third might hold nine-seven, which needs a six or a jack for a straight, and want to see the turn. The first fold alone cannot win the pot for you.',
        ],
        cards: { hero: ['Ah', 'Qc'], board: ['Ts', '8d', '5c'], caption: 'Your ace-high hand faces three separate decisions.' },
      },
      {
        heading: 'Why Bluffs Fail More Often',
        paragraphs: [
          'Three players must fold for an immediate win. Suppose each folds half the time, independently of the others. Half of a half of a half is one in eight, or 12.5%. In a real hand, earlier actions can change those chances.',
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

  'bet-again': {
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
          'With two unpaired hole cards, neither rank appears on the flop about two times in three. That still leaves room for draws or even a straight. Before betting, ask which hands in your range look strong on this flop.',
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
          'Why bet? Look for value, a bluff that folds better hands or a semi-bluff with a strong draw. If none fits, consider checking.',
        ],
        cards: { hero: ['Ac', 'Qd'], board: ['9h', '8h', '7c'], caption: 'Ace-queen missed a low connected flop that suits the caller.' },
      },
    ],
    keyTakeaways: [
      'The last preflop raiser can open the flop betting with a c-bet. Missing both hole-card ranks does not mean a player must fold.',
      'C-bet more freely when you act last and on flops that suit your range; be more selective when you act first.',
      'Never c-bet every flop. Check more often when the board suits your opponent or several players remain.',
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

  'build-a-pot': {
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
          'You flop a set with 7♠ 7♥ on K♦ 7♣ 4♠. Checking a strong hand to lure opponents in is called slow-playing. If a player with a king would call now, checking back may cost you value.',
          'Start with 6 big blinds in the pot. Bet 4 on the flop, 10 on the turn and 25 on the river. With one caller each time and no rake, the pot grows to 14, then 34, then 84. Now check back the flop. If your opponent calls 4 on the turn and 10 on the river, the final pot is only 34.',
        ],
        bullets: [
          'Opponents call flop bets with top pair, middle pair and draws. Each call adds to the pot you expect to win.',
          'A free card can bring an ace, a flush card or a straight card that makes them stop calling, or even beats you.',
          'On K-7-4, hands like K-Q or K-J may call a flop bet. If you check back, they see the turn for free.',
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

  'small-river-value-bet': {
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
          'Imagine one opponent on the river, with no raises, ties or rake. When called, do you beat more than half the hands that call? If you are only slightly ahead of that calling range, betting for the small edge is called thin value.',
          'Example: you hold A♠ J♦ on J♣ 8♠ 4♦ 2♥ 6♣. Your opponent checks the river. Weaker jacks (K-J, Q-J, J-10), eights and pocket pairs like 9-9 or 10-10 may call. Compare those calls with stronger hands like Q-Q, two pair, a set or a straight with 7-5.',
        ],
        bullets: [
          'You do not need to be sure you are ahead. You need to beat most of the hands that call.',
          'Try a bet of one-third to one-half of the pot. A weaker pair may call a small bet and fold to a pot-sized bet.',
        ],
        cards: { hero: ['As', 'Jd'], board: ['Jc', '8s', '4d', '2h', '6c'], caption: 'Top pair, ace kicker, on a quiet river.' },
      },
      {
        heading: 'Bet, Then Fold If Raised',
        paragraphs: [
          'Many beginners skip thin value bets because they fear a raise. But you can bet and then fold if a cautious opponent suddenly raises. This is called a bet-fold.',
          'Against a player who often calls with weaker pairs but rarely bluff-raises, consider a small value bet. If raised, compare the price with your chance of beating their raising range.',
        ],
        bullets: [
          'Best targets: players who call down with any pair.',
          'Reconsider a bet-fold against frequent bluff-raisers. Also pause if the river puts four cards of one suit or four consecutive ranks on the board. Weaker pairs may stop calling.',
        ],
      },
    ],
    keyTakeaways: [
      'Heads up on the river, if raises are unlikely and you beat just over half the hands that will call, consider a thin value bet.',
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

  'medium-hand-control': {
    phaseNumber: 4,
    headline: 'Keep a Medium Hand Manageable',
    summary:
      'With a hand that can win at showdown, checking can keep the pot small. Reassess if your opponent bets or the board changes.',
    workedExample:
      'You have second pair on the turn and your only opponent checks. Check back and you see the river without adding chips.',
    durationMin: 5,
    sections: [
      {
        heading: 'Match the Pot to Your Hand',
        paragraphs: [
          'Large bets on every street build a big pot. Imagine Q-J on Q-9-4 or 9-9 on J-7-2. If the turn and river change little, three large bets can drive out weaker pairs and leave mostly better hands calling.',
          'Keeping the pot small on purpose is called pot control. The usual way is to skip one betting round, often by checking behind on the flop or the turn when you act last, so a medium hand bets on two streets instead of three.',
        ],
        bullets: [
          'Bet the flop, check the turn, then bet or call the river: good when you want to charge draws on the flop but avoid a big pot later.',
          'Check the flop, then call or bet later: good on dry boards with second pair or a pocket pair, like 10-10 on K-7-2.',
          'Acting first: consider checking. If you face a modest bet, compare the price with your chances before calling. Checking leaves room for bluffs.',
        ],
        cards: { hero: ['Qh', 'Jd'], board: ['Qs', '9c', '4d'], caption: 'Top pair with a jack kicker: often worth two bets, not three.' },
      },
      {
        heading: 'Why Acting Last Helps',
        paragraphs: [
          'When you act last and your opponent checks, your own check ends the round. You decide whether the pot grows. When you act first, you cannot stop your opponent from betting, which is one reason Phase 3 suggested playing fewer hands from early seats.',
          'A smaller pot gives you options. If your opponent bets the river, compare the price with how often you expect a bluff. If they check, ask whether weaker hands could pay a small bet.',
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
      truth: 'Betting every street with a weak top pair mostly gets called by better top pairs and two pair. Checking the turn keeps the pot manageable.',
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

  'big-raise-reconsider': {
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
          'Start with the player. If a cautious opponent usually calls and now raises, give more weight to strong hands. Depending on the board, that might mean two pair, a set, a straight or a flush. Also look for draws they might raise as a bluff.',
        ],
        bullets: [
          'Example: you bet A♥ K♠ on K♦ 9♣ 6♠ and get called. On the 4♦ turn your opponent checks, you bet and they raise. K-9 and 6-4 have two pair. Against a set of nines or sixes, no river card can give you the winning hand.',
          'A low price or evidence of frequent bluff-raises can favor calling with a pair. On the turn, a strong draw can add equity. On the river there are no more cards to come.',
        ],
        cards: { hero: ['Ah', 'Ks'], board: ['Kd', '9c', '6s', '4d'], caption: 'Top pair, top kicker, facing a turn check-raise.' },
      },
      {
        heading: 'Three Questions Before You Call',
        paragraphs: [
          'In a cash game, saving a chip is worth as much as winning one. Folding a strong-looking pair can be the right decision when a raise gives you a poor price.',
        ],
        bullets: [
          'Does this player ever raise big as a bluff?',
          'Which draws or missed hands could they be bluffing with on this board?',
          'Does my hand beat any of the hands they would raise for value?',
          'If you beat no value hands, consider the price, possible bluffs and any outs. Fold if your equity falls short and future winnings cannot cover the gap.',
        ],
      },
    ],
    keyTakeaways: [
      'Facing a turn or river raise, reassess one pair; against cautious players it is often a fold.',
      'Compare the action with the way this opponent plays strong hands and bluffs.',
      'Look at the price of calling. A strong draw matters only while there are cards to come.',
    ],
    mythBuster: {
      myth: 'You can never fold pocket aces or top pair with a top kicker.',
      truth: 'Refusing to fold one pair against a cautious player’s big raise is one of the most expensive habits in poker.',
    },
    beginnerTrap:
      'Saying “they probably have a set, but I have to see it,” and paying a large call out of curiosity.',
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

  'read-the-turn-card': {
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
          'When the fourth board card arrives, ask what changed. It might be a blank, an overcard, a card that completes a draw or one that pairs the board. Some cards fit several descriptions. Reassess your hand before acting.',
        ],
        bullets: [
          'A blank, or brick, changes little for most hands. On K♠ 9♦ 5♥, the 2♣ is a blank, though pocket twos make a set.',
          'A high card like A♦ on J♣ 8♠ 4♦ can favor the preflop raiser. A pair of jacks is now second pair.',
          'A draw-completing card, like 9♥ on Q♥ 8♥ 6♣: a third heart allows flushes, and 10-7 or J-10 now make straights. Slow down with one pair; the caller’s range has many of those draws. Players call this a scare card.',
          'A pairing card like 8♦ on Q♠ 8♣ 3♥ can give someone trips, a full house or even quads. Who has more eights in their range?',
        ],
        cards: { board: ['Jc', '8s', '4d', 'Ad'], caption: 'An ace on the turn after a jack-high flop.' },
      },
      {
        heading: 'Plan the Turn Before You Bet the Flop',
        paragraphs: [
          'You bet Q♠ 10♠ on J♣ 8♦ 4♠. You have a gutshot and a backdoor flush draw. Any nine makes a straight. A spade adds a flush draw. A king gives you an open-ended straight draw and a queen gives you top pair. Consider betting again on those turns. A blank like the 2♥ gives you less reason to keep betting.',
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
      'A high turn card after a low flop often helps the preflop raiser and is a good card to keep betting.',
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

  'bluff-with-a-draw': {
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
          'A bluff aims to make better hands fold. A pure bluff relies on a fold. A semi-bluff is a bet or raise with a hand that can improve if called. A strong draw can give you two ways to win.',
        ],
        bullets: [
          'Fold now: your opponent folds a better hand, like a small pair or ace-high, and you win the pot at once.',
          `Improve later: if called, you can still make your hand. Phase 3’s rule of 4 says 9 outs is about 36% with two cards to come; the result rounds to ${FLUSH_FLOP_EQ}. On the turn, with only the river to come, it is about ${FLUSH_RIVER_EQ}.`,
          'Hitting your draw usually wins, but not always: a bigger flush or a full house can still beat you.',
        ],
        cards: { hero: ['As', 'Qs'], board: ['Ks', '7s', '4d'], caption: 'The best possible flush draw: the ace-high (nut) flush draw.' },
      },
      {
        heading: 'Which Draws to Bet',
        paragraphs: [
          'Look for draws with many outs and little showdown value if they miss. A player who folds sometimes gives you another way to win. Against someone who always calls, judge the bet on your equity alone.',
        ],
        bullets: [
          `Good semi-bluffs: flush draws (best with the ace of the suit), open-ended straight draws like J-10 on Q-9-3 (8 outs, ${OESD_FLOP_EQ} by the river), and combo draws like 8♠ 7♠ on 9♠ 6♠ 2♦, a flush draw plus an open-ended straight draw (15 outs, ${COMBO_FLOP_EQ} by the river).`,
          'Consider calling a small bet with 8♠ 7♠ on 10♥ 8♣ 6♠. Your pair can win at showdown and a nine makes a straight. Raising could expose you to a re-raise.',
          'Usually not: a small gutshot (4 outs) against a player who never folds.',
        ],
      },
    ],
    keyTakeaways: [
      'A semi-bluff can win immediately if everyone folds. If called, the draw may still improve to the winning hand.',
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

  'bluff-candidate': {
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
          'Before a river bluff, ask three questions. Could checking win? Do your cards block strong calls? Which better hands might fold to the hand you represent? A useful blocker helps, but you can bluff without one.',
        ],
        bullets: [
          'Start with little showdown value. Missed draws like 8-7 or Q-J often lose at showdown. A pair like 9-9 can beat missed draws, so consider checking it back.',
          'A blocker rules out some opposing hands. On K♠ 9♦ 6♠ 3♣ 2♠, holding the A♠ rules out every ace-high spade flush for your opponent. You need another spade in your hand to have a flush yourself.',
          'Which strong hands would you play this way? After checking twice, you might still represent a hand that improved on the river. Name a better hand that would fold to your bet.',
        ],
        cards: { hero: ['As', 'Jd'], board: ['Ks', '9d', '6s', '3c', '2s'], caption: 'Holding the A♠ when three spades are on the board.' },
      },
      {
        heading: 'Blockers Work Both Ways',
        paragraphs: [
          'You want to block hands that would call you, and you want to avoid blocking hands that would fold.',
          'On J♦ 9♦ 4♣ 2♠ 7♣, the diamond draw missed. Holding K♦ 10♦ rules out some missed diamond draws that might fold. Q♠ 10♠ leaves those combinations available. This can favor bluffing with queen-ten if other factors are similar.',
        ],
        bullets: [
          'Useful blocker: the lone ace of a suit that appears three times on the board. It blocks the ace-high flush.',
          'Good river bluff: a missed draw that does not block your opponent’s missed draws.',
          'Poor river bluff: a medium pair, or ace-high that may still beat missed draws at showdown.',
        ],
      },
    ],
    keyTakeaways: [
      'Look for little showdown value, a credible value hand to represent and a better hand that could fold.',
      'Holding the ace of a three-card flush suit on the board blocks the best flush.',
      'Do not turn a hand that can win at showdown into a bluff.',
    ],
    mythBuster: {
      myth: 'The best hand to bluff with is always the worst hand you could hold.',
      truth: 'Missed hands differ. One with the right blocker gets more folds than a random one.',
    },
    beginnerTrap:
      'Bluffing a missed diamond draw on a quiet river and forgetting that your two diamonds remove some missed diamond draws that would have folded.',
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

  'who-to-bluff': {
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
          `For a pure bluff, divide the bet by the pot plus the bet. Betting two thirds of the pot breaks even at ${BE_TWO_THIRDS} folds. A pot-sized bluff breaks even at ${BE_FULL_POT}. To profit you need more folds.`,
          'Some players call almost every bet with any pair. The term for this player is calling station. Before bluffing, ask which better hands this player might release. Even a useful blocker may not give you enough folds.',
        ],
        bullets: [
          'Against frequent callers: bluff very rarely, and value-bet more, even with top pair and a weak kicker or a good second pair.',
          'Against tight players who fold a lot: bluff more often, especially when a scary turn or river arrives.',
        ],
      },
      {
        heading: 'Bluff When Their Range Is Capped',
        paragraphs: [
          'A range with few or none of the strongest possible hands is called a capped range. Before bluffing, check whether this opponent can fold the hands that remain.',
          'Example: you raise preflop and your opponent calls your bet on J♦ 8♣ 4♠. Both check the 2♥ turn. The river is the A♠. If they usually raise sets and two pair early, they may have many jacks, eights and pocket pairs. You can represent an ace, but consider which aces they could hold too.',
        ],
        bullets: [
          'Look for missed opportunities to raise or bet. A preflop call, a flat call on the flop or a check back can suggest a capped range if this player usually bets or raises strong hands.',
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

  'decide-on-the-river': {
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
          'On the flop and turn, draws can still improve. The river is the last board card. At showdown, your best five cards can win, lose or tie. Now focus on the hands your opponent might bet and the price of a call.',
          'If a player bets strong hands for value, bluffs with weak hands and checks most medium hands, their betting range is polarized. Both ends can use the same bet size, so the size alone cannot tell you which hand they have.',
        ],
      },
      {
        heading: 'Your River Routine When It Is Your Turn to Bet',
        paragraphs: [
          'First name your hand’s bucket again (Lesson 4.1.1), then follow the matching line.',
        ],
        bullets: [
          'Strong hand: bet for value. Choose a size the worse hands you beat will call.',
          'Close hand, like top pair: would you beat most hands that call a third or half the pot? If so, consider a thin value bet. Check how often this opponent raises before you bet.',
          'Medium hand: check back if worse hands rarely call and better hands rarely fold.',
          'Nothing: bluff only if all three hold: your story is believable, this opponent folds enough (Lesson 4.4.4), and your hand passes the bluff checklist (Lesson 4.4.3). Otherwise check and give up.',
        ],
      },
      {
        heading: 'Your River Routine When You Face a Bet',
        paragraphs: [
          'A medium hand that beats your opponent’s bluffs but loses to their value bets is called a bluff-catcher. Facing a river bet with one, use the pot-odds math from Phase 3.',
          `Step 1, the price: ignore fees and ties here. Divide your call by the pot after you call. A half-pot bet requires ${REQ_EQ_HALF} wins to break even. A pot-sized bet requires about ${REQ_EQ_FULL_POT}.`,
          'Step 2, the bluffs: look for missed draws. How often would this player bet those hands as bluffs? A missed draw helps your call only when it is a hand you beat that your opponent would actually bet.',
          'Step 3, decide: call with a bluff-catcher above the break-even rate and fold below it. At the threshold, both choices have equal expected value. Raising usually lets bluffs escape without paying more.',
        ],
        bullets: [
          'Example: you hold Q♣ J♣ on Q♥ 9♥ 5♣ 2♦ 3♠. The heart draw missed. Your opponent bets 20 into 40. You must call 20 to make an 80-chip pot, so you need to win one time in four, 25%.',
          'Call if you expect to win more than one time in four. At exactly one in four, calling breaks even. If this opponent only bets two pair or better, fold your pair.',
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
      'Call with a bluff-catcher if the estimated fraction of bluffs exceeds the equity your call needs. Missed draws are possible bluffs.',
    ],
    mythBuster: {
      myth: 'A huge river bet must be a bluff, because a strong hand would bet small to get called.',
      truth: 'Most everyday players make their biggest river bets with their strongest hands. Check for missed draws and the player’s habits before calling a big bet.',
    },
    beginnerTrap:
      'Calling big river bets after the flush completes against a cautious player “just to keep them honest.”',
    proTip:
      'Compare likely bluff combinations with value combinations. Against a pot-sized river bet, one bluff for every two value hands breaks even with no rake.',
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
