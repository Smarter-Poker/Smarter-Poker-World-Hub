/**
 * PUBLIC LESSON PAGES: search titles, descriptions and questions for the free
 * Course 1 lessons (Phase 1, Courses 1.1 to 1.4).
 * ===========================================================================
 * Each Phase 1 lesson has its own indexable page at
 * /hub/poker-academy/lessons/<topic>, server-rendered from the same lesson
 * text the reader shows. This file holds only what a search result needs on
 * top of that text: a page title, a meta description, the plain question the
 * page answers, and two or three questions with answers taken from the
 * lesson itself. Nothing here may claim more than the lesson teaches: every
 * answer restates a sentence of the lesson in fewer words.
 *
 * Keyed by topic (the permanent lesson name), never by slot id, so a lesson
 * reorder does not move a public URL. Titles stay short enough that
 * " | Smarter.Poker" still fits a search result (at most 48 characters).
 * ===========================================================================
 */

import { LESSON_SLOTS } from './lessonRegistry.mjs';

export const PUBLIC_LESSONS_PATH = '/hub/poker-academy/lessons';

export function publicLessonPath(topic) {
  return `${PUBLIC_LESSONS_PATH}/${topic}`;
}

export const LESSON_SEO = Object.freeze({
  'meet-the-cards': {
    title: 'Poker Cards Explained: Ranks And Suits',
    description: 'Free beginner poker lesson: read the rank and suit of every card in a 52-card deck, and see how two private cards and five shared cards make one Hold’em hand.',
    question: 'How do poker cards work?',
    faqs: [
      { q: 'How many cards are in a poker deck?', a: 'A poker deck has 52 cards: 13 ranks, from 2 up to ace, in each of four suits.' },
      { q: 'Does any suit rank higher in Texas Hold’em?', a: 'No. In Hold’em no suit ranks above another, so four queens of different suits are equal.' },
      { q: 'Do I have to use both of my cards in Hold’em?', a: 'No. Your hand is the best five of seven cards, and it can use both, one or neither of your two private cards.' },
    ],
  },
  'how-a-hand-is-won': {
    title: 'How To Win A Hand Of Poker',
    description: 'Free beginner poker lesson: the two ways to win the pot. Hold the best five cards at showdown, or be the last player left after everyone else folds.',
    question: 'How do you win a hand of poker?',
    faqs: [
      { q: 'What is a showdown in poker?', a: 'If two or more players remain after the last betting round, they compare their best five cards. That is the showdown, and the strongest hand wins the pot.' },
      { q: 'Can you win a poker hand without showing your cards?', a: 'Yes. If every other player folds, the hand ends at once and the last player collects the pot, usually without showing.' },
      { q: 'What happens when two hands are equal?', a: 'Equal five-card hands share the pot.' },
    ],
  },
  'find-button-and-blinds': {
    title: 'Poker Blinds And The Dealer Button',
    description: 'Free beginner poker lesson: what the dealer button does, which seats post the small blind and big blind, how blinds count toward your bet, and how antes differ.',
    question: 'What are the blinds in poker?',
    faqs: [
      { q: 'What are the small blind and big blind?', a: 'They are forced bets posted before the cards are dealt. The small blind sits one seat clockwise from the dealer button and the big blind two seats clockwise.' },
      { q: 'Does the big blind count toward my call?', a: 'Yes. A posted blind is a real bet. If you posted a 2-chip big blind and someone raises to 6, you add only 4 more to call.' },
      { q: 'How is an ante different from a blind?', a: 'An ante goes straight into the pot and does not count toward matching a bet. A blind does.' },
    ],
  },
  'follow-the-deal': {
    title: 'Texas Hold’em Rules: Flop, Turn, River',
    description: 'Free beginner Texas Hold’em lesson: the four betting rounds (preflop, flop, turn and river), why the dealer burns a card, and when a betting round ends.',
    question: 'What are the betting rounds in Texas Hold’em?',
    faqs: [
      { q: 'What are the four betting rounds in Texas Hold’em?', a: 'Preflop (two private cards each), the flop (three shared cards), the turn (the fourth shared card) and the river (the fifth). Each has its own betting round.' },
      { q: 'Why does the dealer burn a card?', a: 'Burning the top card before the flop, turn and river makes any glimpse or mark on that card useless. Burn cards are never used by any player.' },
      { q: 'When does a betting round end?', a: 'When every player still in the hand has acted and everyone has checked or put in the same amount.' },
    ],
  },
  'the-five-actions': {
    title: 'Poker Actions: Check, Bet, Call, Raise, Fold',
    description: 'Free beginner poker lesson: when you can check or bet, when you must call, raise or fold, why you never fold when checking is free, and how to state your action.',
    question: 'What can you do on your turn in poker?',
    faqs: [
      { q: 'When can you check in poker?', a: 'Only when nobody has put in a bet this round that you have not matched. Checking puts in nothing and keeps you in the hand.' },
      { q: 'What is the difference between a call and a raise?', a: 'A call puts in just enough to match the current bet. A raise matches it and adds more, so everyone else must put in more to stay.' },
      { q: 'Is check-raising allowed?', a: 'Yes. Checking first and raising after someone bets is allowed in cardrooms, tournaments and online games. A private home game might ban it.' },
    ],
  },
  'spot-a-pair': {
    title: 'Poker Hand Rankings: High Card To Trips',
    description: 'Free beginner poker lesson on the four most common hands, weakest to strongest: high card, one pair, two pair and three of a kind, plus kickers, sets and trips.',
    question: 'What beats what in poker, from high card to three of a kind?',
    faqs: [
      { q: 'Does a pair of twos beat ace-king high?', a: 'Yes. Compare the hand category first. Any pair, even twos, beats every high-card hand.' },
      { q: 'What is the difference between a set and trips?', a: 'Both are three of a kind. A set is a pair in your hand plus one matching board card. Trips is one card in your hand plus a pair on the board.' },
      { q: 'What is a kicker?', a: 'The leftover cards that complete a five-card hand. With one pair, the other three cards are kickers and can decide a close showdown.' },
    ],
  },
  'stronger-hands': {
    title: 'Poker Hand Rankings: Straight To Royal Flush',
    description: 'Free beginner poker lesson on the six strongest hands: straight, flush, full house, four of a kind, straight flush and royal flush, and how to compare two of them.',
    question: 'What beats what in poker, from a straight to a royal flush?',
    faqs: [
      { q: 'Does a flush beat a straight?', a: 'Yes. A flush always beats a straight, because a flush is rarer: a 52-card deck has 5,108 ways to make a flush and 10,200 ways to make a straight.' },
      { q: 'Does a full house beat a flush?', a: 'Yes. A full house always beats a flush.' },
      { q: 'How do you compare two full houses?', a: 'Compare the three-of-a-kind part first. Nines full of twos beats eights full of aces.' },
    ],
  },
  'best-five-cards': {
    title: 'Hold’em: Pick Your Best Five Cards',
    description: 'Free beginner Texas Hold’em lesson: build the best five-card hand from seven cards using two, one or none of your private cards, and when to play the board.',
    question: 'How do you make your best hand in Texas Hold’em?',
    faqs: [
      { q: 'Can I use only one of my private cards?', a: 'Yes. In Hold’em you may use two, one or none of your private cards with the five board cards.' },
      { q: 'What does playing the board mean?', a: 'Your best five cards are the five on the board. You still show your cards at showdown to claim your share, and you split the pot only if nobody beats the board.' },
      { q: 'Do I need two hearts for a flush?', a: 'No. When four hearts are on the board, a single heart in your hand makes a flush.' },
    ],
  },
  'break-a-tie': {
    title: 'Poker Ties And Kickers: Who Wins?',
    description: 'Free beginner poker lesson: break a tie with kickers, compare two pair the right way, and know when identical five-card hands split the pot. Suits never break ties.',
    question: 'Who wins a tie in poker?',
    faqs: [
      { q: 'Who wins when two players have the same pair?', a: 'Compare the next highest card in each five-card hand, called the kicker. The higher kicker wins. If those match, compare the next card.' },
      { q: 'Do suits break ties in poker?', a: 'No. Suits never break a tie in Hold’em. Identical five-card hands split the pot.' },
      { q: 'Who gets the odd chip in a split pot?', a: 'If a split pot cannot be divided evenly, the leftover chip goes to the first tied player clockwise from the button.' },
    ],
  },
  'where-an-ace-fits': {
    title: 'Ace-Low Straights And The Wheel',
    description: 'Free beginner poker lesson: an ace can top a straight (A-K-Q-J-T) or start one (5-4-3-2-A), why the wheel is five-high, and why straights never wrap.',
    question: 'Can an ace be low in poker?',
    faqs: [
      { q: 'Can an ace be low in a straight?', a: 'Yes. In 5-4-3-2-A, called the wheel, the ace counts as one. It is the lowest straight.' },
      { q: 'Does 6-5-4-3-2 beat A-2-3-4-5?', a: 'Yes. The wheel is a five-high straight, so any six-high straight beats it.' },
      { q: 'Is K-A-2-3-4 a straight?', a: 'No. A straight stops at the ace at either end. Wrap-around runs are just ace-high.' },
    ],
  },
  'count-your-chips': {
    title: 'Count Your Poker Stack In Big Blinds',
    description: 'Free beginner poker lesson: what your stack is and how to measure it in big blinds, so you can compare stacks at any table and any stakes.',
    question: 'How do you measure a poker stack in big blinds?',
    faqs: [
      { q: 'How do I work out my stack in big blinds?', a: 'Divide your chip total by the big blind. 40 chips with a 2-chip big blind is 20 big blinds.' },
      { q: 'Why count in big blinds instead of chips?', a: 'A chip count means little without the big blind. 500 chips at 25/50 is only 10 big blinds, while 200 chips at 1/2 is 100.' },
    ],
  },
  'read-a-stack': {
    title: 'How To Count Poker Chips Fast',
    description: 'Free beginner poker lesson: count a stack at a glance with columns of 20 chips, multiply by the chip value, add loose chips, and read the other stacks.',
    question: 'How do you count poker chips quickly?',
    faqs: [
      { q: 'Why are poker chips stacked in twenties?', a: 'Twenty works neatly with every common chip value, so you can count a stack by counting columns instead of single chips.' },
      { q: 'What is a column of 20 red chips worth?', a: 'With red chips worth 5 each, a column of 20 is worth 100. Twenty greens worth 25 make 500, and twenty blacks worth 100 make 2,000.' },
    ],
  },
  'size-a-legal-raise': {
    title: 'Minimum Raise Rules In No-Limit Hold’em',
    description: 'Free beginner poker lesson: the smallest legal raise in no-limit Hold’em is the current bet plus the last increase. See what happens when an all-in is short.',
    question: 'What is the minimum raise in no-limit Hold’em?',
    faqs: [
      { q: 'How do you work out the minimum raise?', a: 'Smallest raise total = current bet + the size of the last increase. With a big blind of 2 and a raise to 10, the smallest re-raise is to 18, not 20.' },
      { q: 'What is the smallest bet after the flop?', a: 'One big blind: 2 chips in a 1/2 game.' },
      { q: 'Does a short all-in reopen the raising?', a: 'Under standard cardroom rules, an all-in smaller than a full raise does not let players who already acted raise again.' },
    ],
  },
  'what-all-in-means': {
    title: 'All-In And Side Pots Explained',
    description: 'Free beginner poker lesson: what going all-in means, why you can only bet the chips in front of you, and how main pots and side pots are built and settled.',
    question: 'How do all-ins and side pots work in poker?',
    faqs: [
      { q: 'What happens if I cannot match a bet?', a: 'You can call all-in for the chips you have left and still win the main pot. Poker is played at table stakes.' },
      { q: 'How much can an all-in player win?', a: 'From each opponent, only as much as they put in. Extra chips between the bigger stacks form a side pot that the all-in player cannot win.' },
      { q: 'Which pot is settled first?', a: 'The dealer settles the side pot first and the main pot last.' },
    ],
  },
  'choose-a-game-format': {
    title: 'Poker Cash Games Vs Tournaments',
    description: 'Free beginner poker lesson: how cash games and tournaments differ in blinds, chip value and when you can leave, so you can pick the format that fits your time.',
    question: 'What is the difference between a cash game and a tournament?',
    faqs: [
      { q: 'Can I leave a cash game at any time?', a: 'You can leave between hands, and your cash-game chips keep their value.' },
      { q: 'Do tournament blinds go up?', a: 'Yes. Tournament blinds rise over time, prizes go by finishing place, and tournament chips cannot be cashed in.' },
    ],
  },
  'find-your-seat': {
    title: 'Poker Positions And Seat Names',
    description: 'Free beginner poker lesson: name every seat at a six-player table (UTG, hijack, cutoff, button, small blind, big blind) and the extra seats at a nine-player table.',
    question: 'What are the positions in poker?',
    faqs: [
      { q: 'What are the six positions at a 6-max table?', a: 'In order before the flop: under the gun (UTG), hijack (HJ), cutoff (CO), button (BTN), small blind (SB) and big blind (BB).' },
      { q: 'Does my seat number decide my position?', a: 'No. Only your distance from the dealer button decides your position, and it changes every hand as the button moves.' },
      { q: 'What extra seats does a nine-player table have?', a: 'UTG+1, UTG+2 and the lojack, between under the gun and the hijack.' },
    ],
  },
  'whose-turn-is-it': {
    title: 'Who Acts First In Poker? Turn Order',
    description: 'Free beginner poker lesson: before the flop, action starts left of the big blind. After the flop, it starts with the first player still in, left of the button.',
    question: 'Who acts first in poker?',
    faqs: [
      { q: 'Who acts first before the flop?', a: 'The player to the left of the big blind, called under the gun. The big blind acts last before the flop.' },
      { q: 'Who acts first after the flop?', a: 'The first player still in the hand clockwise from the button, usually the small blind. The button acts last.' },
      { q: 'Does the preflop raiser act first on the flop?', a: 'No. Action order never depends on who raised.' },
    ],
  },
  'why-acting-last-helps': {
    title: 'Why Position Matters In Poker',
    description: 'Free beginner poker lesson: what in position and out of position mean, and how acting last lets you see a check or bet before you decide.',
    question: 'Why does position matter in poker?',
    faqs: [
      { q: 'What does in position mean?', a: 'You act after your opponent on the flop, turn and river, so you see their check or bet before you decide.' },
      { q: 'What does out of position mean?', a: 'You act before your opponent and must decide without seeing their action.' },
    ],
  },
  'play-from-the-button': {
    title: 'Why The Button Is The Best Seat',
    description: 'Free beginner poker lesson: why the button wins the most, why even strong players lose chips in the blinds, and why folding your big blind is not a mistake.',
    question: 'Which seat is the best in poker?',
    faqs: [
      { q: 'Why is the button the best seat?', a: 'It pays no blind and acts last on every street after the flop.' },
      { q: 'Do good players lose money in the blinds?', a: 'Yes. Because the blinds start each hand already paid and act early after the flop, even strong players lose chips there. They lose less than the blinds cost and win more from late position.' },
    ],
  },
  'hands-by-position': {
    title: 'Which Poker Hands To Play By Position',
    description: 'Free beginner poker lesson: why early seats need stronger starting hands, and why you can play more hands from the cutoff and button when everyone folds to you.',
    question: 'Which hands should you play from each position?',
    faqs: [
      { q: 'Why play fewer hands from early position?', a: 'More players are left to act behind you, and any of them may hold a strong hand. Most callers will also act after you on later streets.' },
      { q: 'Can I play more hands on the button?', a: 'Yes. When everyone folds to you on the button, only the two blinds remain, and you act last after the flop if they call.' },
    ],
  },
});

/** The Phase 1 topics in teaching order: the lessons that get a public page. */
export const PUBLIC_LESSON_TOPICS = Object.freeze(
  LESSON_SLOTS.filter((slot) => slot.phaseNumber === 1 && LESSON_SEO[slot.topic]).map((slot) => slot.topic)
);

export function isPublicLessonTopic(topic) {
  return typeof topic === 'string' && PUBLIC_LESSON_TOPICS.includes(topic);
}
