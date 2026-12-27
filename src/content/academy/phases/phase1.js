/**
 * ZERO-TO-HERO POKER ACADEMY - PHASE 1 LESSONS (THE ABSOLUTE BASICS)
 * ═══════════════════════════════════════════════════════════════════════════
 * The 20 lessons written for Courses 1.1 to 1.4. Keyed by topic; lessonRegistry.mjs places each one.
 * Plain JS, NO JSX - safe to import from Next.js pages, API routes, and Node.
 *
 * Smarter.Poker is play-credit only with no real-money gambling.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { FIRST_HAND } from '../firstHand.js';
import { foundationPages } from '../cardFoundations.mjs';

import { withTransferExamples } from '../transferExamples.js';

export const PHASE_1_LESSONS = withTransferExamples({
  // ─── COURSE 1.1: CARDS, BLINDS AND YOUR FIRST HAND ────────────────────────
  'meet-the-cards': {
    phaseNumber: 1,
    headline: 'Meet the Cards',
    summary:
      'Read the rank and suit of a card. Then see how your two private cards and the five shared cards make one five-card Hold’em hand.',
    workedExample:
      'You hold A♣ 4♦. The five shared cards are A♥ K♠ K♦ 7♣ 2♠. Keep your ace, the shared ace, both kings and the seven. Your four and the shared two are left out of your five-card hand.',
    durationMin: 6,
    sections: foundationPages.map(page => ({
      heading: page.title,
      paragraphs: [page.body, ...page.examples.filter(example => example.note).map(example => example.note)],
      cards: page.examples[page.examples.length - 1].cards,
    })),
    keyTakeaways: [
      'A deck has 52 cards: 13 ranks, from 2 up to ace, in each of four suits. Ten is written as T. No suit ranks above another.',
      'You get two private cards and share five cards on the board. Your hand is the best five of those seven, using both, one or neither of your private cards.',
      'Hands rank on a ladder from weakest to strongest. A pair is the first step up, and Course 1.2 teaches the whole ladder.',
    ],
    mythBuster: {
      myth: 'I have to use both of my private cards.',
      truth: 'Your best five can include zero, one or two private cards.',
    },
    beginnerTrap: 'On Smarter.Poker each suit has its own color: spades black, hearts red, diamonds blue, clubs green. A traditional deck makes diamonds red and clubs black, so if you switch to it in table settings, read the shape on the card, not its color.',
    proTip: 'Name the five cards you are keeping out loud, highest rank first.',
    lingoSlugs: ['rank', 'suit', 'flop', 'turn', 'river'],
    quickCheck: {
      prompt: 'You hold A♣ 4♦. The five shared cards are A♥ K♠ K♦ 7♣ 2♠. Which cards make your hand?',
      cards: { hero: ['Ac', '4d'], board: ['Ah', 'Ks', 'Kd', '7c', '2s'] },
      options: ['The best five of all seven cards', 'All seven cards', 'Only your two private cards'],
      answerIndex: 0,
      feedback: 'You choose from seven cards, two private and five shared, and your hand is always the best five of them: A♣ A♥ K♠ K♦ 7♣.',
    },
  },

  'how-a-hand-is-won': {
    phaseNumber: 1,
    headline: 'How a Hand Is Won',
    summary:
      'The chips in the middle are the pot. Win them by holding the best five cards when hands are shown, or by being the last player who still has cards.',
    workedExample:
      'You have a queen. Another queen appears among the five shared cards. Your pair beats an opponent whose best hand is high card.',
    durationMin: 4,
    sections: [
      {
        heading: 'See Who Wins When Hands Are Shown',
        paragraphs: [
          'Only you can use your two private cards. Everyone still playing can use the cards in the middle. If two or more players remain after betting ends, they compare their best five cards. This is called a showdown.',
          'In that hand your Q♦ matches the Q♠ on the board, so you have a pair of queens. With K♣ J♦ your opponent can make only high card. Their highest card is a king, so this is king high. A pair beats high card, so you win the pot.',
        ],
        cards: FIRST_HAND,
      },
      {
        heading: 'Win When Everyone Else Folds',
        paragraphs: [
          'To bet is to put chips into the pot that other players must match to keep playing. To fold is to give up your cards and your chance at this pot. Imagine you bet and the only other player folds. The hand ends immediately. The chips in the middle are yours.',
          'You can win this way before all five shared cards appear, and you generally do not have to show your cards. Next you will see where the first chips in every pot come from.',
        ],
      },
    ],
    keyTakeaways: [
      'At showdown, the strongest five-card hand wins. Equal hands share the pot.',
      'If every other player folds, the remaining player collects the pot.',
    ],
    mythBuster: {
      myth: 'The dealer always deals every shared card.',
      truth: 'The deal stops as soon as only one player remains.',
    },
    beginnerTrap: 'Once you fold, you cannot claim the pot even if a later card would have helped you.',
    proTip: 'Start each decision by counting how many players still have cards in front of them.',
    lingoSlugs: ['showdown', 'split-pot', 'muck'],
    quickCheck: {
      prompt: 'You bet and both opponents fold. What happens next?',
      options: [
        'The dealer puts out one more shared card.',
        'You collect the pot immediately.',
        'You must show a pair to win the pot.',
      ],
      answerIndex: 1,
      feedback: 'You are the only player left in the hand. The dealer awards you the pot without comparing cards.',
    },
  },

  'find-button-and-blinds': {
    phaseNumber: 1,
    headline: 'Find the Button and Blinds',
    summary:
      'The dealer button marks the dealer seat. The first card goes to the first player clockwise from the button. At a table with three or more players, the next two seats clockwise put in the small and big blinds before cards arrive.',
    workedExample:
      'At a six-player table, look one seat clockwise from the button for the small blind. The next seat posts the big blind. Both bets count toward the first round.',
    durationMin: 5,
    sections: [
      {
        heading: 'Why Every Hand Starts With Forced Bets',
        paragraphs: [
          'You just saw that a hand is played for the pot. If nobody had to put chips in, a player could wait all night for perfect cards and risk nothing. So before any cards are dealt, two players must each put in a fixed amount. These forced bets are called blinds, because they go in before anyone has seen a card. They start the pot, so every hand has something to win.',
          'A round disc called the dealer button (BTN) shows which seat is the dealer for this hand, even when the cardroom has a paid dealer. When the same players stay seated, the button moves one seat clockwise after each hand, to the current button player’s left. That way everyone takes turns paying the blinds.',
        ],
        bullets: [
          'Dealer button (BTN): marks the dealer seat. With two players, the button posts the small blind and the opponent posts the big blind.',
          'Small blind (SB): with three or more players, the first seat clockwise from the button. Usually half the big blind.',
          'Big blind (BB): with three or more players, the second seat clockwise from the button. Posts the full big blind.',
          'Stakes are written as small blind / big blind. In a 1/2 game, the small blind posts 1 chip and the big blind posts 2.',
        ],
        tableHighlight: {
          seats: ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
          active: ['BTN', 'SB', 'BB'],
          note: 'BTN marks the dealer seat. SB posts the small blind. BB posts the big blind.',
        },
      },
      {
        heading: 'Your Blind Counts Toward Your Bet',
        paragraphs: [
          'A blind is a real bet. The chips you posted already count as yours in the first betting round. Suppose you posted a 2-chip big blind and another player makes the price 6. To stay in, you match the 6, which is called a call, and you only add 4 more. The next two lessons walk through the betting rounds and every action you can take.',
        ],
        bullets: [
          'If everyone folds to the big blind, the big blind wins the pot without showing any cards.',
          'If the other players only match the big blind, the big blind may still check (add nothing) or raise (put in more). This choice is called the big blind option.',
          'With only two players at the table, the button posts the small blind and the other player posts the big blind.',
        ],
      },
      {
        heading: 'Antes in Tournaments',
        paragraphs: [
          'Some games, mostly tournaments, also use an ante: an extra forced amount that goes straight into the pot. Most tournaments today use a big blind ante, where the big blind pays one ante for the whole table each hand. Unlike a blind, an ante does not count toward matching a bet. At blinds of 500/1,000 with a 1,000 ante, the big blind puts in 1,000 for the ante and 1,000 for the blind.',
        ],
      },
    ],
    keyTakeaways: [
      'At a full table with no seat changes, the dealer button moves one seat clockwise after every hand, so everyone takes turns paying the blinds.',
      'With three or more players, the small blind sits one seat clockwise from the button and the big blind sits two seats clockwise. The big blind is the larger forced bet.',
      'A posted blind counts toward the price you must match. An ante does not.',
    ],
    mythBuster: {
      myth: 'Once my big blind is in, I have to keep playing the hand to protect it.',
      truth: 'The chips you posted already belong to the pot. Each new decision is about the chips you would add next, not the ones already in.',
    },
    beginnerTrap:
      'Forgetting to post your blind at a live table. With three or more players, watch the button. When it sits one or two seats to your right, a blind is due from you before the cards come out.',
    proTip:
      'Before you look at your cards, find the button and say which seats post the blinds. It takes two seconds and helps you know when your turn is coming.',
    lingoSlugs: ['blinds', 'dealer-button', 'small-blind', 'big-blind', 'ante'],
    quickCheck: {
      prompt: "The big blind is 2. You already posted it and someone raises to 6. How many more chips would you call?",
      options: [
        "2.",
        "6.",
        "4.",
        "8.",
      ],
      answerIndex: 2,
      feedback: "Your 2 chips already count toward the 6. Add 4 to match the bet.",
    },
  },

  'follow-the-deal': {
    phaseNumber: 1,
    headline: 'Follow the Deal',
    summary:
      'First you get two private cards. Then everyone shares three cards called the flop, one more called the turn and a final card called the river. Each stage has a betting round.',
    workedExample:
      'Start with two cards in your hand and none in the middle. Deal three to the middle, then one, then one. Those shared cards are the flop, turn and river.',
    durationMin: 5,
    sections: [
      {
        heading: 'Four Betting Rounds, Called Streets',
        paragraphs: [
          'Once the blinds are in, the hand moves through four betting rounds, called streets. The first happens before any shared cards appear. Each of the other three starts when new shared cards are turned face up.',
        ],
        bullets: [
          'Preflop: deal two private cards per player, one at a time, starting left of the button. Betting starts left of the big blind.',
          'Flop: three shared cards are turned up at once. The second round starts with the first player still in, left of the button.',
          'Turn: the dealer turns up one more shared card, making four. The third betting round follows.',
          'River: the dealer turns up the fifth and last shared card. The final betting round follows. If two or more players are still in after it, they show their hands at showdown.',
        ],
        cards: {
          hero: ['Js', 'Ts'],
          board: ['Qs', '9d', '4s', '2c', '8h'],
          caption: 'The flop is Q♠ 9♦ 4♠. The turn is the 2♣. The river is the 8♥. The three flop cards start one betting round together. The turn and river each start one more.',
        },
      },
      {
        heading: 'Why the Dealer Burns a Card',
        paragraphs: [
          'Before the flop, the turn and the river, the dealer sets the top card aside face down. This is the burn card. If someone saw a mark on it during betting, that mark cannot tell them which card will land on the board.',
        ],
        bullets: [
          'A hand that reaches the river uses three burn cards, one before the flop, one before the turn and one before the river.',
          'Leave burn cards face down. Looking to see what community cards would have come after a hand ended early is called rabbit hunting. Many rooms prohibit it.',
        ],
      },
      {
        heading: 'When Does a Betting Round End?',
        paragraphs: [
          'If everyone checks, the round ends. After a bet, every player still in must respond to the latest action. They must match the bet or be all-in, meaning they have put in all their chips. A player who goes all-in for less can still win the part they covered.',
          'A hand can also end early, on any street, when every player but one folds. That player wins the pot and no more cards are dealt. Next you will learn the five actions you can choose from when it is your turn.',
        ],
      },
    ],
    keyTakeaways: [
      'The four streets are preflop (two private cards), the flop (three shared cards), the turn (the fourth) and the river (the fifth).',
      'A round can end with unequal contributions if someone is all-in.',
      'A hand can end on any street when everyone else folds.',
    ],
    mythBuster: {
      myth: 'Burning a card changes your chances of getting the card you want.',
      truth: 'A burn card is unseen, just like every other card left in the deck. It does not make any card more or less likely to come.',
    },
    beginnerTrap:
      'Hoping for help after the river. The river is the last card. If your hand is not made by then, it will not improve, so judge the hand you actually have.',
    proTip:
      'Each time a new shared card appears, pause and say what changed: did it pair a card on the board, add a third card of one suit, or fill in a run of ranks? That habit helps you spot the best hand at showdown.',
    lingoSlugs: ['flop', 'turn', 'river', 'burn-card'],
    quickCheck: {
      prompt: "Three shared cards are on the table after the flop. How many come on the turn?",
      options: [
        "One more shared card.",
        "Two more shared cards.",
        "Three more shared cards.",
        "One more private card per player.",
      ],
      answerIndex: 0,
      feedback: "The flop brings three shared cards, the turn adds the fourth, and the river adds the fifth.",
    },
  },

  'the-five-actions': {
    phaseNumber: 1,
    headline: 'Check, Bet, Call, Raise or Fold',
    summary:
      'If nobody has bet this round, you can check to pass the action or bet chips. Facing a bet, you can call to match it, raise the price or fold your cards.',
    workedExample:
      'You face a bet of 6 chips and have put in nothing this round. To stay in at the current price, call 6. If nobody had bet, you could check for free.',
    durationMin: 5,
    sections: [
      {
        heading: 'When Nobody Has Bet Yet',
        paragraphs: [
          'When it is your turn, ask one question first. Has anyone put in a bet this round that I have not matched? If not, you have two choices.',
        ],
        bullets: [
          'Check: put in nothing and pass the turn to the next player. You stay in the hand. At a live table, tap the table or say "check".',
          'Bet: open the betting on this street. In no-limit Hold’em, the minimum opening bet after the flop is one big blind. If you have less, you can bet all your remaining chips.',
        ],
      },
      {
        heading: 'When Someone Has Bet',
        paragraphs: [
          'Once there is a bet you have not matched, you can no longer check. Before the flop the big blind counts as that bet, so the first player to act preflop must call, raise or fold.',
        ],
        bullets: [
          'Fold: give up your cards. You put in nothing more, and any chips you already put in stay in the pot.',
          'Call: put in just enough to match the current bet. Calling only the big blind before the flop is called limping.',
          'Raise: match the bet and add more, so everyone else must put in more to stay. A raise has a minimum size, which Course 1.3 shows you how to work out. In no-limit Hold’em the most you can raise is every chip you have.',
        ],
      },
      {
        heading: 'Do Not Fold When Checking Is Free',
        paragraphs: [
          'If checking is allowed, folding throws away a hand for nothing. A common example: everyone only calls the big blind, and the big blind folds instead of checking. Checking would have shown the flop for free.',
          'Checking does not lock you out of the round. If someone bets after you check, the action comes back to you, and you may call, raise or fold.',
        ],
        bullets: [
          'Checking first and then raising after someone bets is called a check-raise. It is allowed in cardrooms, tournaments and online games.',
          'Say “raise to 20” before moving chips. If you say “call” first, you commit to calling. If you raise silently, move the full amount forward at once. Putting out a call and then reaching back for more chips is a string bet.',
        ],
      },
    ],
    keyTakeaways: [
      'Nobody has bet this round: you may check or bet.',
      'Facing a bet, you can fold or call. You can raise if betting is still open to you and an opponent has chips left to respond.',
      'Say your action clearly before you move chips. What you say is binding.',
    ],
    mythBuster: {
      myth: 'Check-raising is rude or against the rules.',
      truth: 'Check-raising is allowed in cardrooms, tournaments and online games. A private home game might ban it, so ask the host if you are not sure.',
    },
    beginnerTrap:
      'Saying "call" when you meant to raise. At a live table what you say is binding: once you say "call", you cannot add chips to make it a raise.',
    proTip:
      'Before you touch your chips, say one clear phrase: "check", "bet 15", "call", "raise to 40" or "fold". Clear speech prevents most beginner mistakes at a live table.',
    lingoSlugs: ['check-raise', 'verbal-is-binding', 'string-bet', 'limp'],
    quickCheck: {
      prompt: "Nobody has bet this round. You want to keep your hand without putting chips in. Which action do you take?",
      options: [
        "Check.",
        "Call.",
        "Raise.",
        "Fold.",
      ],
      answerIndex: 0,
      feedback: "Checking passes the action while keeping your hand. Calling means matching a bet you are facing.",
    },
  },

  // ─── COURSE 1.2: WHICH HAND WINS? ────────────────────────────────────────
  'spot-a-pair': {
    phaseNumber: 1,
    headline: 'Spot a Pair',
    summary:
      'Two cards of one rank make a pair. Any pair beats high card, two pair beats one pair, and three of a kind beats two pair.',
    workedExample:
      'Compare a pair of threes with ace-high. Start with the hand category. The pair wins even though the ace is the highest single card.',
    durationMin: 6,
    sections: [
      {
        heading: 'The Four Most Common Hands',
        paragraphs: [
          'In lesson 1 you saw that hands climb a ladder, with a pair one step above high card. This course teaches every step of that ladder so you can judge any showdown. Start with the four hands you will make most often.',
          'Every poker hand is exactly five cards. When your hand is one pair, the other three cards still count. Those leftover cards are called kickers, and they can decide a close showdown.',
        ],
        bullets: [
          'High card (weakest): no pair, no straight and no flush. Name it for the top card: A♠ K♦ J♣ 8♥ 4♠ is ace-high.',
          'One pair: two cards of one rank plus three kickers. Q♠ Q♥ A♦ 9♣ 5♠ is a pair of queens.',
          'Two pair: two different pairs plus one kicker. K♠ K♦ 7♣ 7♥ A♠ is kings and sevens with an ace kicker.',
          'Three of a kind (strongest of the four): three cards of one rank plus two kickers. 8♠ 8♦ 8♣ A♥ T♠ is three eights.',
        ],
        cards: {
          hero: ['8s', '8d'],
          board: ['Kc', '8h', '7s', '4d', '2c'],
          villain: ['Ks', '7d'],
          caption: 'Your three eights beat the opponent’s two pair, kings and sevens. The next pages teach both hands.',
        },
        clips: [
          { at: 'High card (weakest):', videoId: 'high-card' },
          { at: 'Two pair:', videoId: 'two-pair' },
        ],
      },
      {
        heading: 'Set or Trips: Two Names for Three of a Kind',
        paragraphs: [
          'With a pocket pair (two private cards of the same rank) such as 8♠ 8♦, a third eight on the board gives you a set. The board shows only one eight, so other players have a hard time seeing your hand.',
          'You hold A♠ 8♦ on an 8♥ 8♣ 5♠ flop. Your opponent has K♣ 8♠. You both have trips. Your ace kicker beats the king for now. The turn and river could still change the result.',
        ],
        bullets: [
          'Set: a pair in your hand plus one matching card on the board.',
          'Trips: one card in your hand plus a pair on the board.',
          'Between two three-of-a-kind hands, the higher rank wins: three nines beat three eights.',
        ],
        clips: [{ at: 'With a pocket pair', videoId: 'three-kind' }],
      },
    ],
    keyTakeaways: [
      'From weakest to strongest: high card, one pair, two pair, three of a kind.',
      'Compare the hand category first. A pair of twos (2-2-6-4-3) beats ace-king high (A-K-Q-J-9).',
      'A set and trips are both three of a kind. A set is harder for other players to spot.',
    ],
    mythBuster: {
      myth: 'Ace-king high beats a small pair like twos because aces and kings are higher cards.',
      truth: 'Any pair, even a pair of twos, beats every high-card hand, including ace-king-queen-jack-nine.',
    },
    beginnerTrap:
      'Calling a hand "three pair". A hand is only five cards, so if you can see three pairs among your seven cards, only the two highest pairs and one kicker count.',
    proTip:
      'Whenever the board shows a pair, check whether another player could have three of a kind or better before you count on your own hand.',
    lingoSlugs: ['set', 'trips', 'pocket-pair', 'kicker'],
    quickCheck: {
      prompt: "One player has a pair of twos. The other has ace-high. Who wins?",
      options: [
        "The player with the pair.",
        "The player with the ace.",
        "The player with more chips.",
        "They split the pot.",
      ],
      answerIndex: 0,
      feedback: "Compare hand categories first. Even the smallest pair beats a hand whose best category is high card.",
    },
  },

  'stronger-hands': {
    phaseNumber: 1,
    headline: 'Recognize the Stronger Hands',
    summary:
      'A straight uses five ranks in a row. A flush uses five cards of one suit. A full house combines three of one rank with two of another.',
    workedExample:
      'One player has five hearts. Another has five consecutive ranks in a mix of suits. The flush beats the straight.',
    durationMin: 7,
    sections: [
      {
        heading: 'The Six Stronger Hands',
        paragraphs: [
          'Above three of a kind come six stronger hands. The last is a special case. A royal flush is the highest possible straight flush.',
        ],
        bullets: [
          'Straight: five ranks in a row in mixed suits. 9♠ 8♦ 7♣ 6♥ 5♠ is a nine-high straight. The higher top card wins.',
          'Flush: five cards of one suit that do not run in order. A♥ J♥ 9♥ 5♥ 2♥ is an ace-high flush. Match the suit symbol on every card. Here a diamond is blue, but a traditional deck makes hearts and diamonds both red, so the shape is the sure check. Compare the highest card first, then the next, down to the fifth.',
          'Full house: three of one rank plus two of another. K♠ K♦ K♣ 6♥ 6♠ is kings full of sixes: say the rank of the three first, then the rank of the pair. Compare the three-of-a-kind part first.',
          'Four of a kind, also called quads: all four cards of one rank plus a kicker, as in J♠ J♥ J♦ J♣ A♠. The deck holds one jack in each suit, so quads use every one of them.',
          'Straight flush: five cards in a row, all of one suit, as in 8♦ 7♦ 6♦ 5♦ 4♦. It is a straight and a flush in the same five cards, so it beats four of a kind.',
          'Royal flush: the ace-high straight flush, as in A♠ K♠ Q♠ J♠ T♠. No hand beats it.',
        ],
        cards: {
          hero: ['Ts', '9d'],
          board: ['8c', '7h', '6s', 'Kd', 'Kc'],
          villain: ['Kh', 'Qc'],
          caption: 'Your ten-high straight (T♠ 9♦ 8♣ 7♥ 6♠) beats the opponent’s three kings.',
        },
        clips: [
          { at: 'Straight:', videoId: 'straight' },
          { at: 'Flush:', videoId: 'flush' },
          { at: 'Full house:', videoId: 'full-house' },
          { at: 'Four of a kind', videoId: 'quads' },
          { at: 'Straight flush:', videoId: 'straight-flush' },
        ],
      },
      {
        heading: 'Comparing Two Full Houses or Two Flushes',
        paragraphs: [
          'For two full houses, compare the three-of-a-kind part first. 9-9-9-2-2 (nines full of twos) beats 8-8-8-A-A (eights full of aces), even though aces are higher than twos. The pair only matters when both players share the same three of a kind.',
          'Two players can both have a flush when three or more cards of one suit are on the board. Compare the highest card in each five-card flush, then the second highest, and so on down to the fifth.',
        ],
        bullets: [
          'A flush always beats a straight.',
          'A full house always beats a flush. When the board shows a pair, a full house becomes possible.',
        ],
      },
    ],
    keyTakeaways: [
      'From weakest to strongest: straight, flush, full house, four of a kind, straight flush, royal flush.',
      'A flush always beats a straight, and a full house always beats a flush.',
      'In a full house, the three-of-a-kind rank decides the winner first (7-7-7-2-2 beats 6-6-6-A-A).',
    ],
    mythBuster: {
      myth: 'A straight beats a flush because five numbers in a row feel harder to get.',
      truth: 'Among five-card hands from a 52-card deck, excluding straight flushes, there are 10,200 ways to make a straight but only 5,108 ways to make a flush. The flush is rarer, so it ranks higher.',
    },
    beginnerTrap:
      'Holding a flush on a paired board such as Q♥ 9♥ 9♣ 4♥ 2♠ and betting everything without noticing that a player with Q-9 or 9-4 has a full house, which beats every flush.',
    proTip:
      'Practice saying the whole ladder from the top until it is automatic: royal flush, straight flush, four of a kind, full house, flush, straight, three of a kind, two pair, one pair, high card.',
    lingoSlugs: ['the-nuts', 'monster-hand', 'paired-board', 'monotone-board'],
    quickCheck: {
      prompt: "One player makes a straight. The other makes a flush. Which hand wins?",
      options: [
        "The straight.",
        "Whichever has a heart.",
        "The flush.",
        "Whichever used both private cards.",
      ],
      answerIndex: 2,
      feedback: "A flush is five cards of one suit. It ranks above a straight, which is five consecutive ranks.",
    },
  },

  'best-five-cards': {
    phaseNumber: 1,
    headline: 'Pick Your Best Five Cards',
    summary:
      'In Hold’em, choose the best five cards from your two private cards and the five on the table. Both, one or neither of your private cards can count.',
    workedExample:
      'The shared cards are ten, jack, queen, king and ace in mixed suits. You can use that straight even when your own two cards are a three and a four.',
    durationMin: 4,
    sections: [
      {
        heading: 'Using Two, One or No Private Cards',
        paragraphs: [
          'In Hold’em your hand is the best five cards out of seven, chosen from your two private cards and the five on the board. The other two cards simply do not count.',
          'You can use both private cards with three from the board, one private card with four from the board, or no private cards at all. Using all five board cards is called playing the board. Some other poker games require a set number of private cards, but Hold’em does not.',
        ],
        bullets: [
          'Two private cards: you hold K♠ Q♠ on J♠ 9♠ 2♠ 7♦ 4♣. You use K♠ Q♠ with J♠ 9♠ 2♠ for a king-high flush.',
          'One private card: you hold A♥ 3♦ on K♥ 9♥ 6♥ 2♥ Q♣. You use only A♥ with K♥ 9♥ 6♥ 2♥ for an ace-high flush. Your 3♦ does not play.',
          'No private cards: you hold 5♣ 4♣ on A♠ K♦ Q♥ J♣ T♠. The board itself is an ace-high straight. You play the board and split the pot with anyone who cannot beat it.',
        ],
        cards: {
          hero: ['Ah', '3d'],
          board: ['Kh', '9h', '6h', '2h', 'Qc'],
          villain: ['Qh', 'Jh'],
          caption: 'Your ace-high flush beats the opponent’s king-high flush. Count your five hearts: ace, king, nine, six and two.',
        },
      },
      {
        heading: 'Watch Boards With Four of a Suit or Four in a Row',
        paragraphs: [
          'When four cards of one suit are on the board, as in K♥ 9♥ 6♥ 2♥ Q♣, any player holding a single heart has a flush. You do not need two hearts in your hand.',
          'In the same way, when four ranks in a row are on the board, as in 9-8-7-6-2, a single ten or a single five makes a straight.',
        ],
        bullets: [
          'Four hearts on the board plus one heart in your hand make a flush.',
          'With five hearts on the board, compare the best five hearts each player can use. Also check whether anyone can make a straight flush.',
          'When you play the board, you still show your cards at showdown to claim your share. You split the pot only if nobody can beat the board.',
        ],
      },
    ],
    keyTakeaways: [
      'Your Hold’em hand is the best five of seven cards, using two, one or none of your private cards.',
      'One hole card can complete a flush with four board cards of its suit or a straight with four board cards that complete a five-rank sequence.',
      'If the five board cards are your best hand, you play the board. Stay in and show to claim your share.',
    ],
    mythBuster: {
      myth: 'You must use at least one of your private cards to make a hand.',
      truth: 'In Hold’em you may use two, one or none of your private cards.',
    },
    beginnerTrap:
      'Throwing your cards away at showdown on a board like A♣ K♦ Q♥ J♠ T♣ because you "only have 4-2". The board is your straight, and you just gave up your share of the pot.',
    proTip:
      'On every river, identify your best five silently before you bet or call, so you never misread a board with four of a suit or four in a row.',
    lingoSlugs: ['split-pot', 'broadway', 'the-nuts', 'showdown'],
    quickCheck: {
      prompt: "The five shared cards make an ace-high straight in mixed suits. Your private cards cannot improve it. What may you use?",
      options: [
        "Exactly one private card.",
        "All five shared cards.",
        "Both private cards every time.",
        "Only four shared cards.",
      ],
      answerIndex: 1,
      feedback: "Hold’em lets you use zero, one or two private cards to make your best five-card hand.",
    },
  },

  'break-a-tie': {
    phaseNumber: 1,
    headline: 'Break a Tie',
    summary:
      'Compare the best five cards for each player. With matching pairs, compare the highest remaining cards in order. With two pair, compare the higher pair first, then the lower pair, then the kicker. Identical five-card hands share the pot.',
    workedExample:
      'You and another player both have a pair of queens. Your next best card is an ace and theirs is a king. The ace breaks the tie.',
    durationMin: 5,
    sections: [
      {
        heading: 'Compare the Next Highest Card',
        paragraphs: [
          'If both players have the same pair, compare the next highest card in each five-card hand. That side card is called a kicker. The player with the higher kicker wins. If those match, compare the next one.',
        ],
        bullets: [
          'Pair of queens + ace beats pair of queens + king.',
        ],
        cards: {
          hero: ['As', '8d'],
          board: ['Qs', 'Qh', '7c', '4d', '2s'],
          villain: ['Kd', 'Jc'],
          caption: 'Both players have one pair of queens. Your ace beats their king as the first kicker.',
        },
      },
      {
        heading: 'When Both Hands Are the Same',
        paragraphs: [
          'Compare the hand categories first. If the categories and all five ranks match, the players split the pot. Suits never break a tie.',
          'In tournaments, a leftover chip usually goes to the first tied player clockwise from the button.',
        ],
        cards: {
          hero: ['As', 'Kd'],
          board: ['Qs', 'Qh', '9c', '9d', '2s'],
          villain: ['Ah', 'Jc'],
          caption: 'Both players use the board pairs and an ace kicker, so they split the pot.',
        },
      },
    ],
    keyTakeaways: [
      'Compare the next highest card when pairs match.',
      'If both five-card hands match, split the pot. Suits never break a tie.',
    ],
    mythBuster: {
      myth: 'When two players have the same five-card hand, spades beat hearts to break the tie.',
      truth: 'Suits never break ties in Hold’em. Only a higher card within the best five decides; identical five-card hands split the pot.',
    },
    beginnerTrap: 'Do not compare only the pair; check the remaining cards too.',
    proTip: 'When practicing, compare the pair first. If the pairs tie, compare the three kickers from highest to lowest.',
    lingoSlugs: ['kicker', 'split-pot', 'odd-chip-rule'],
    quickCheck: {
      prompt: "Both players have one pair of queens. One has an ace as their highest side card and the other has a king. Who wins?",
      options: [
        "The player with the king.",
        "The player with the ace.",
        "The one with a queen of spades.",
        "They always split when their pairs match.",
      ],
      answerIndex: 1,
      feedback: "When the pairs match, compare the remaining cards from highest to lowest. Here the ace breaks the tie.",
    },
  },

  'where-an-ace-fits': {
    phaseNumber: 1,
    headline: 'Where an Ace Fits',
    summary:
      'An ace can finish ten-jack-queen-king-ace or start ace-two-three-four-five. A straight cannot wrap around from king to ace to two.',
    workedExample:
      'You hold A-3 on a 5-4-2-K-9 board. Your five cards in order are A-2-3-4-5. An opponent holding 6-3 can use the same board to make 2-3-4-5-6 and win.',
    durationMin: 4,
    sections: [
      {
        heading: 'The Highest and Lowest Straights',
        paragraphs: [
          'An ace can play above a king or below a two in a straight. It can never connect the king to the two.',
          'At the top is A-K-Q-J-T, the highest straight, often called Broadway. At the bottom is 5-4-3-2-A, called the wheel, where the ace counts as one. The wheel is a five-high straight, not an ace-high straight, so 6-5-4-3-2 (six-high) beats it.',
        ],
        bullets: [
          'Broadway: A-K-Q-J-T, the highest straight. The ace plays high.',
          'Wheel: 5-4-3-2-A, the lowest straight. The ace plays low, so the hand is five-high.',
          'No wrapping around: K-A-2-3-4 and Q-K-A-2-3 are not straights. They are just ace-high.',
        ],
        cards: {
          hero: ['As', '3d'],
          board: ['5c', '4h', '2s', 'Kd', '9c'],
          villain: ['6h', '3c'],
          caption: 'You make the wheel (5-4-3-2-A), but the opponent’s six-high straight (6-5-4-3-2) wins.',
        },
      },
      {
        heading: 'Two More Straight Questions',
        paragraphs: [
          'Compare a wheel in spades with a wheel in hearts from a different deal. Both are five-high straight flushes. They rank equally because suits never break ties. Each beats a mixed-suit wheel, which is a straight.',
          'Can six cards in a row beat a five-card straight? A hand is only ever five cards, so use the highest five in the run. On 8-7-6-5-2 with 9-4 in your hand, your hand is a nine-high straight, 9-8-7-6-5.',
          'One more wheel to know. When all five cards of a wheel share one suit, the hand is no longer just a straight. It is a straight flush, which beats four of a kind and every hand below it.',
        ],
        bullets: [
          'A♠ 2♠ 3♠ 4♠ 5♠ is a straight flush, sometimes called a steel wheel.',
          'Q-K-A-2-3 never counts as a straight. A straight stops at the ace at either end.',
        ],
      },
    ],
    keyTakeaways: [
      'Broadway (A-K-Q-J-T) is the highest straight; the wheel (5-4-3-2-A) is the lowest.',
      'Because the ace counts as one in the wheel, any six-high straight (6-5-4-3-2) beats it.',
      'Wrap-around runs like Q-K-A-2-3 are not straights in Hold’em.',
    ],
    mythBuster: {
      myth: 'A-2-3-4-5 beats 6-5-4-3-2 because it contains an ace, and K-A-2-3-4 counts as a straight.',
      truth: 'In A-2-3-4-5 the ace counts as one, making it a five-high straight that loses to 6-5-4-3-2. Wrap-around straights like K-A-2-3-4 do not exist.',
    },
    beginnerTrap:
      'On 5-4-2-K-9, your A-3 makes a wheel. A six alone cannot beat it. Compare 6-8, which lacks a three, with 6-3, which makes a six-high straight.',
    proTip:
      'If the board changes to 5-4-3-2-K, all four low ranks are shared. Now an opponent can make a higher straight with just a six.',
    lingoSlugs: ['wheel', 'broadway', 'the-nuts', 'split-pot'],
    quickCheck: {
      prompt: "Ace, two, three, four, five. How high is this straight?",
      options: [
        "Five-high.",
        "Ace-high.",
        "Four-high.",
        "It cannot be a straight.",
      ],
      answerIndex: 0,
      feedback: "In this sequence the ace plays low. A six-high straight beats it.",
    },
  },

  // ─── COURSE 1.3: CHIPS, RAISES AND ALL-IN ───────────────────────────────
  'count-your-chips': {
    phaseNumber: 1,
    headline: 'Count Your Chips',
    summary:
      'Your stack is the chips in front of you. To compare it at different tables, divide your stack by the big blind.',
    workedExample:
      'You have 40 chips and the big blind is 2. Your stack is 20 big blinds: 40 divided by 2.',
    durationMin: 4,
    sections: [
      {
        heading: 'Count the Chips You Have',
        paragraphs: [
          'Your stack is every chip in front of you. Add up the value printed on each chip. Colors differ between rooms, so check the number or ask the dealer.',
        ],
        chips: [
          { denomination: 1, count: 5, label: 'White (1)' },
          { denomination: 5, count: 4, label: 'Red (5)' },
          { denomination: 25, count: 2, label: 'Green (25)' },
        ],
      },
      {
        heading: 'Measure Your Stack in Big Blinds',
        paragraphs: [
          'You met the big blind, the larger forced bet, in Course 1.1. Divide your stack by the big blind to see how many big blinds you have. That number compares stacks at any table.',
        ],
        bullets: [
          '40 chips ÷ a 2-chip big blind = 20 big blinds.',
          '200 chips at 1/2 is 100 big blinds; 500 chips at 25/50 is only 10.',
        ],
      },
    ],
    keyTakeaways: [
      'Your stack is the chips you can play.',
      'Stack size in big blinds = your chip total ÷ the big blind.',
    ],
    mythBuster: {
      myth: 'Having 500 chips always means you have a deeper stack than someone with 200 chips at another table.',
      truth: 'A chip count means little without the big blind. Five hundred chips at a 25/50 table is only 10 big blinds, while 200 chips at a 1/2 table is 100 big blinds.',
    },
    beginnerTrap: 'Do not compare chip totals without checking the big blind.',
    proTip: 'Check the printed value before counting a chip.',
    lingoSlugs: ['big-blind', 'small-blind'],
    quickCheck: {
      prompt: "You have 60 chips. The big blind is 3 chips. How many big blinds do you have?",
      options: [
        "3 big blinds.",
        "20 big blinds.",
        "57 big blinds.",
        "180 big blinds.",
      ],
      answerIndex: 1,
      feedback: "Divide your chips by the current big blind. Sixty divided by three is twenty.",
    },
  },

  'read-a-stack': {
    phaseNumber: 1,
    headline: 'Read a Stack at a Glance',
    summary:
      'Count one column of chips, multiply by the number of matching columns and add any loose chips. Check each chip’s printed value first.',
    workedExample:
      'One stack holds twenty chips worth 5 each. A matching stack and two loose chips worth 5 each make 42 chips worth 210 in total.',
    durationMin: 4,
    sections: [
      {
        heading: 'Stacks of Twenty',
        paragraphs: [
          'In most cardrooms, players and dealers stack chips in columns of 20. Twenty works with every common chip value. Learn how tall a column of 20 looks. Then you can count a stack by its columns instead of chip by chip.',
          'Check the value of the chips in a column, multiply by 20, then add any loose chips.',
        ],
        bullets: [
          'A column of 20 white 1-chips = 20.',
          'A column of 20 red 5-chips = 100, the most common column in live games.',
          'A column of 20 green 25-chips = 500.',
          'A column of 20 black 100-chips = 2,000.',
        ],
        chips: [
          { denomination: 5, count: 20, label: '20 red (5s) = 100' },
          { denomination: 25, count: 4, label: '4 green (25s) = 100' },
        ],
      },
      {
        heading: 'Read the Other Stacks Too',
        paragraphs: [
          'Before you bet, glance at the stacks of the other players still in the hand. A player can only bet the chips they started the hand with. So if your opponent has a small stack, that is the most you can win from them, or lose to them, in this hand. The lesson What All-In Means, later in this course, shows what happens when a player bets every chip they have.',
          'Smarter.Poker uses play credits, never real money, so you can practice reading stacks over hundreds of hands before you sit down in a live game.',
        ],
        bullets: [
          'Keep your higher-value chips visible at the front of your stack when you play live.',
          'Ask for a clear view of any stack. Under tournament rules, you can request an exact count when it is your turn and you face an all-in.',
        ],
      },
    ],
    keyTakeaways: [
      'Check the denominations at your table. In this example, 20 reds = 100, 20 greens = 500, 20 blacks = 2,000.',
      'Count the columns, multiply by the column value, then add the loose chips.',
      'Check the other stacks in the hand before you bet.',
    ],
    mythBuster: {
      myth: 'You have to risk real money right away to learn how poker works.',
      truth: 'Play-credit practice lets you learn the rules, the flow of a hand and stack reading with nothing at risk.',
    },
    beginnerTrap:
      'Building uneven towers of 13 or 17 chips at a live table. They are slow to count, for you and for everyone trying to read your stack.',
    proTip:
      'Practice stacking columns of 20 at home with a cheap chip set so your hands know the motion before your first live game.',
    lingoSlugs: ['buy-in', 'effective-stack', 'big-chips-in-front', 'play-credit'],
    quickCheck: {
      prompt: "You have twenty chips worth 5 each and two more worth 25 each. What is the stack worth?",
      options: [
        "22.",
        "100.",
        "150.",
        "250.",
      ],
      answerIndex: 2,
      feedback: "The first stack is worth 100. The two larger chips add another 50.",
    },
  },

  'size-a-legal-raise': {
    phaseNumber: 1,
    headline: 'Size a Legal Raise',
    summary:
      'In no-limit Hold’em, a full raise increases the price by at least the size of the last full bet or raise. The dealer can tell you the minimum before you act.',
    workedExample:
      'The big blind is 2 and a player raises to 6. The increase was 4. A full re-raise must add at least 4 more, making the new total at least 10.',
    durationMin: 5,
    sections: [
      {
        heading: 'The Smallest Legal Raise',
        paragraphs: [
          'In no-limit Hold’em you can raise as much as every chip you have, but there is a floor on the smallest raise. A full raise must add at least the size of the last full bet or raise on this street.',
          'Add the last full increase to the current price to find the minimum full raise. Doubling the current price can give the wrong answer.',
        ],
        bullets: [
          'The minimum opening bet after the flop is one big blind, or 2 in a 1/2 game. A player with less can go all-in.',
          'Before the flop with blinds of 1/2, the first raiser makes it 10. That raise added 8 to the big blind of 2.',
          'So the smallest re-raise is to 10 + 8 = 18 chips, not 20.',
          'After the flop, player A bets 10 and player B raises to 35, an increase of 25. Player C’s smallest re-raise is to 35 + 25 = 60, not 70.',
        ],
        chips: [
          { denomination: 1, count: 2, label: 'Big blind: 2 chips' },
          { denomination: 5, count: 2, label: 'Raise to 10 chips' },
          { denomination: 1, count: 18, label: 'Minimum re-raise: 18 chips' },
        ],
      },
      {
        heading: 'When a Player Goes All-In for Less',
        paragraphs: [
          'Going all-in means putting in every chip you have left, and the next lesson covers it fully. If you can raise but lack chips for a full raise, you can go all-in. Suppose a player has only 13 chips and goes all-in over the 10-chip raise. That adds just 3, not a full 8.',
          'In most cardrooms, a short all-in like this does not give players who already acted a new chance to raise. If everyone else just calls the 13, the player who raised to 10 may call the extra 3 or fold. That player may not raise again.',
        ],
        bullets: [
          'You need the right to raise to go all-in for more than a call.',
          'Several short all-ins can reopen betting if together they make you face at least a full raise since your last action.',
          'The minimum-raise button shows the legal total.',
        ],
      },
    ],
    keyTakeaways: [
      'After the flop, the smallest full bet is one big blind.',
      'Minimum full raise total = current bet + the last full bet or full raise increment on this street. With a big blind of 2 and a raise to 10, the smallest re-raise is to 18, not 20.',
      'If you have the right to raise, you may go all-in for less than a full raise. Check the total increase each player faces before reopening action.',
    ],
    mythBuster: {
      myth: 'A minimum raise always means doubling the previous bet.',
      truth: 'Doubling only works when the last bet was the first one of the round (a bet of 10 can be raised to 20). After a full raise, add its increase: after 2 is raised to 10, an increase of 8, the smallest re-raise is to 18.',
    },
    beginnerTrap:
      'Putting in a raise that is too small at a live table. If you have chips behind, depending on your declaration and the chips you move, the dealer will either make you complete the legal minimum or treat it as a call.',
    proTip:
      'At a live table, if you want the smallest raise and are unsure of the amount, say "minimum raise" clearly. The dealer will work out the legal total.',
    lingoSlugs: ['min-raise', '3-bet', 'all-in', 'big-blind'],
    quickCheck: {
      prompt: "The big blind is 2 and someone raises to 6. What is the smallest full re-raise to?",
      options: [
        "10.",
        "8.",
        "12 is always the minimum.",
        "6.",
      ],
      answerIndex: 0,
      feedback: "The last raise increased the price by 4. Add 4 to the current price of 6.",
    },
  },

  'what-all-in-means': {
    phaseNumber: 1,
    headline: 'What All-In Means',
    summary:
      'All-in means putting in your remaining chips. You can win only the chips matched against your contribution. Further bets from other players form a separate side pot.',
    workedExample:
      'You have 8 chips left. Two opponents each put in 20 and you call all-in for 8. Your 8 and 8 from each opponent make a 24-chip main pot. The other 24 go into a side pot.',
    durationMin: 6,
    sections: [
      {
        heading: 'You Can Only Bet What Is in Front of You',
        paragraphs: [
          'Poker is played at table stakes. You can bet only the chips you had on the table when the hand began. Nobody can add money from a pocket in the middle of a hand. And nobody can push you out of a hand by betting more than you have.',
          'If a bet is bigger than your stack, you can call all-in for whatever you have left. In a hand between two players, the smaller stack sets the most either player can win or lose. This is called the effective stack. If you have 200 chips and your opponent has 60, the effective stack is 60, and your other 140 chips are not at risk.',
        ],
        bullets: [
          'Effective stack: the smaller of the two stacks in a hand between two players.',
          'Once you are all-in, you take no more actions. Your hand plays to showdown unless everyone else folds.',
          'If you bet more than any opponent can match, the part nobody matched comes back to you.',
        ],
      },
      {
        heading: 'Main Pots and Side Pots',
        paragraphs: [
          'Now three players go all-in. Player A has 50 chips, player B has 150 and player C has 150.',
          'Step 1, the main pot: each player puts in as much as the smallest stack, 50 each, for 150 chips. All three players can win it.',
          'Step 2, the side pot: B and C each put in 100 more, for 200 chips. Only B and C can win it, because A had no chips left to match it.',
        ],
        bullets: [
          'Main pot, 150 chips: A, B or C can win it.',
          'Side pot, 200 chips: only B or C can win it.',
          'At showdown, the dealer settles the side pot first and the main pot last.',
        ],
        chips: [
          { denomination: 25, count: 6, label: 'Main pot = 150 (A, B, C)' },
          { denomination: 25, count: 8, label: 'Side pot = 200 (B and C only, settled first)' },
        ],
      },
      {
        heading: 'Why the Side Pot Comes First',
        paragraphs: [
          'Suppose A shows four of a kind, B has a flush and C has two pair. The dealer first compares B and C for the side pot: B’s flush wins the 200. Then comes the main pot: A’s four of a kind beats B’s flush and wins the 150.',
          'Settling from the outside in means nobody throws away a hand that could still win a side pot.',
        ],
        bullets: [
          'Pay side pots first, from the one with the fewest players, and the main pot last.',
          'If the all-in player shows a hand you cannot beat, keep your cards. You may still win the side pot.',
        ],
      },
    ],
    keyTakeaways: [
      'You can only bet the chips in front of you. If you cannot match a bet, you can call all-in for what you have.',
      'You can win from each opponent only as much as you put in. Extra chips between bigger stacks form a side pot.',
      'The dealer settles the side pot first and the main pot last.',
    ],
    mythBuster: {
      myth: 'If you have fewer chips than the bet, you must fold or find more money.',
      truth: 'Table stakes protect you: you call all-in with what you have and can still win the main pot.',
    },
    beginnerTrap:
      'Throwing your cards away in frustration when the all-in player shows a strong hand. You might still beat the other player and win the side pot.',
    proTip:
      'When a short stack is already all-in, any further matched bet between the bigger stacks goes into the side pot. Before you bet, ask yourself which pot you are playing for.',
    lingoSlugs: ['all-in', 'effective-stack', 'side-pot', 'showdown'],
    quickCheck: {
      prompt: "You put your last 8 chips in. Two opponents put in 20 each. Which chips can you win?",
      options: [
        "All 48 chips.",
        "The 24-chip main pot.",
        "Only your own 8 chips.",
        "Only the 24-chip side pot.",
      ],
      answerIndex: 1,
      feedback: "Each player contributes 8 to the main pot. Only the other two players compete for the extra chips they put in.",
    },
  },

  'choose-a-game-format': {
    phaseNumber: 1,
    headline: 'Choose a Game Format',
    summary:
      'Cash games let you join or leave between hands. Tournaments keep you playing toward a finishing place while the blinds rise.',
    workedExample:
      'In a cash game, you can leave after a hand with your chips. In a tournament, you stay in until you are eliminated or the event ends.',
    durationMin: 4,
    sections: [
      {
        heading: 'Cash Game or Tournament?',
        paragraphs: [
          'Check the game type before you sit down. It tells you how long you may play and what your chips are worth.',
        ],
        bullets: [
          'Cash game: blinds stay the same. Your chips keep their value, and you can leave between hands.',
          'Tournament: blinds rise over time. Prizes go by finishing place, and tournament chips cannot be cashed in.',
        ],
      },
      {
        heading: 'Before You Join',
        paragraphs: [
          'Choose a format that fits the time you have. Smarter.Poker uses play credits, not real-money gambling. Next, Course 1.4 shows why your seat matters too.',
        ],
      },
    ],
    keyTakeaways: [
      'Cash games have steady blinds; tournaments raise the blinds.',
      'Cash-game chips keep their value; tournament prizes depend on your finishing place.',
      'Check the format and blind structure before joining.',
    ],
    mythBuster: {
      myth: 'Cash games and tournaments play exactly the same because both use Hold’em rules.',
      truth: 'Cash-game blinds stay fixed and you can leave between hands. Tournament blinds rise on a clock and prizes depend on finishing place, which changes some decisions.',
    },
    beginnerTrap: 'Do not assume tournament blinds stay the same.',
    proTip: 'Choose a format that fits the time you have.',
    lingoSlugs: ['cash-game', 'buy-in'],
    quickCheck: {
      prompt: "You want to leave after your next hand and take your remaining chips with you. Which format fits?",
      options: [
        "A cash game.",
        "A tournament that is still running.",
        "Either format, if you ask the dealer.",
        "Neither format allows it.",
      ],
      answerIndex: 0,
      feedback: "Cash-game chips keep their value when you leave. In a tournament, your finishing place determines the prize.",
    },
  },

  // ─── COURSE 1.4: WHERE YOU SIT ──────────────────────────────────────────
  'find-your-seat': {
    phaseNumber: 1,
    headline: 'Find Your Seat',
    summary:
      'Use the dealer button as your landmark. Seats change names as the button moves clockwise, even when everyone stays in the same chair.',
    workedExample:
      'Find the dealer button. At a six-player table, the seat just before it in clockwise order is the cutoff. When the button moves one seat, the seat names move too.',
    durationMin: 5,
    sections: [
      {
        heading: 'Six Seat Names at a Six-Player Table',
        paragraphs: [
          'Your seat name comes from where you sit compared with the dealer button, not from the number printed at your seat. Where you sit compared with the button is called your position. The button moves one seat clockwise (to the left) after every hand, so your seat name changes every hand even if you never move.',
          'You already know three seats from Course 1.1, the button and the two blinds. A table for six players, often called 6-max, has six seat names. The next pages list them in the order they act before the flop.',
        ],
        bullets: [
          '1. Under the gun (UTG): the first seat clockwise after the big blind. Acts first before the flop.',
          '2. Hijack (HJ): two seats to the right of the button.',
          '3. Cutoff (CO): one seat to the right of the button, so it acts just before the button.',
          '4. Button (BTN): acts last on the flop, turn and river.',
          '5. Small blind (SB): one seat to the left of the button. Posts the small blind and acts first after the flop.',
          '6. Big blind (BB): two seats to the left of the button. Posts the big blind and acts last before the flop.',
        ],
        tableHighlight: {
          seats: ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
          active: ['UTG', 'CO', 'BTN'],
          note: '6-max order before the flop: UTG, HJ, CO, BTN, SB, BB.',
        },
      },
      {
        heading: 'Nine-Player Tables',
        paragraphs: [
          'Many live tables seat nine players, called a full ring. You do not need a new map. The last five seats keep their names: hijack, cutoff, button, small blind and big blind. Three extra seats sit between under the gun and the hijack: UTG+1, UTG+2 and the lojack (LJ).',
        ],
        bullets: [
          'Early position: UTG, UTG+1 and UTG+2.',
          'Middle position: lojack and hijack.',
          'Late position: cutoff and button.',
          'The blinds: small blind and big blind.',
        ],
        tableHighlight: {
          seats: ['UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
          active: ['UTG', 'UTG+1', 'UTG+2', 'LJ'],
          note: 'A nine-player table adds UTG+1, UTG+2 and the lojack before the hijack. The last five seats keep their names.',
        },
      },
    ],
    keyTakeaways: [
      'Your seat name depends on where the button is, and it changes every hand.',
      '6-max seats in order before the flop: UTG, HJ, CO, BTN, SB, BB.',
      'A nine-player table adds UTG+1, UTG+2 and the lojack between UTG and the hijack.',
    ],
    mythBuster: {
      myth: 'The seat number printed at your place (seat 1, seat 5, seat 9) decides your position.',
      truth: 'Only your distance from the moving button decides your position. At a six-player table, the player under the gun this hand will hold the button three hands later.',
    },
    beginnerTrap:
      'Counting from seat 1 instead of from the button. Find the button first: the cutoff is one seat to its right, the hijack two and the lojack three; the small blind is one seat to its left and the big blind two.',
    proTip:
      'At the start of every hand, find the button and name your seat before you look at your cards. Later in this course you will see why your seat changes which cards are worth playing.',
    lingoSlugs: ['position', 'under-the-gun', 'hijack', 'cutoff', 'dealer-button', 'six-max'],
    quickCheck: {
      prompt: "At a six-player table, which seat is immediately before the dealer button in clockwise order?",
      options: [
        "The cutoff.",
        "The small blind.",
        "The big blind.",
        "The button itself.",
      ],
      answerIndex: 0,
      feedback: "In clockwise order these seats are cutoff, button, small blind, then big blind.",
    },
  },

  'whose-turn-is-it': {
    phaseNumber: 1,
    headline: 'Whose Turn Is It?',
    summary:
      'Before the flop, start to the left of the big blind. On later streets, start clockwise from the button. Skip anyone who folded or is all-in.',
    workedExample:
      'At a six-player table, the player after the big blind acts first before the flop. If everyone stays in, the small blind acts first on the flop.',
    durationMin: 4,
    sections: [
      {
        heading: 'Before the Flop and After It',
        paragraphs: [
          'New players often ask why the big blind acts last before the flop but near the start after it.',
          'Before the flop, the two blinds already have chips in, so action starts with the next player, under the gun, and goes clockwise. The big blind acts last.',
          'From the flop on, nobody has a forced bet. On the flop, turn and river, action starts with the first player still in the hand clockwise from the button. That is usually the small blind. The button goes last.',
        ],
        bullets: [
          'Before the flop: UTG, HJ, CO, BTN, SB, BB.',
          'Flop, turn and river: SB, BB, UTG, HJ, CO, BTN.',
          'Skip folded and all-in players. If the small blind folds, the big blind goes first if able to act.',
          'With only two players, the button posts the small blind, acts first before the flop and acts last after it.',
        ],
        tableHighlight: {
          seats: ['SB', 'BB', 'UTG', 'HJ', 'CO', 'BTN'],
          active: ['SB', 'BTN'],
          note: 'After the flop the small blind acts first and the button acts last.',
        },
      },
      {
        heading: 'How to Avoid Acting Out of Turn',
        paragraphs: [
          'On the flop, start clockwise from the button. Find the first player who has cards and chips left to bet. Wait for your turn before you check, bet or even reach for your chips.',
        ],
        bullets: [
          'Before the flop, start counting from the big blind.',
          'After the flop, start counting from the button.',
          'If the button can act, it goes last on the first pass. A raise can send the action around again.',
        ],
      },
    ],
    keyTakeaways: [
      'In a standard game with two blinds, action before the flop starts to the left of the big blind. The big blind acts last on the first pass.',
      'On the flop, turn and river, action starts left of the button, and the button acts last on the first pass if still in the hand and able to act.',
      'Find the button as soon as the flop lands so you never act out of turn.',
    ],
    mythBuster: {
      myth: 'Whoever raised before the flop has to act first on the flop.',
      truth: 'The preflop raise does not set the order on the flop. After the flop it always starts with the first player still in the hand to the left of the button.',
    },
    beginnerTrap:
      'Raising on the button before the flop, getting called by the big blind, and then betting the flop before the big blind has acted. After the flop, the big blind goes first.',
    proTip:
      'When you are on the button and the flop lands, keep your hands still until the action reaches you.',
    lingoSlugs: ['dealer-button', 'small-blind', 'under-the-gun', 'acting-out-of-turn'],
    quickCheck: {
      prompt: "At a six-player table, everyone stays in for the flop. Who acts first on the flop?",
      options: [
        "The dealer button.",
        "The last player who raised.",
        "The small blind.",
        "The player with the biggest stack.",
      ],
      answerIndex: 2,
      feedback: "After the flop, action starts with the first remaining player clockwise from the button. In this hand that is the small blind.",
    },
  },

  'why-acting-last-helps': {
    phaseNumber: 1,
    headline: 'See Why Acting Last Helps',
    summary:
      'When someone acts before you, you see whether they check or bet. That extra information can help you choose your next move.',
    workedExample:
      'You are on the button. An opponent checks the flop to you. If you check too, the betting round ends and you see the turn without adding chips. Checking after everyone else has checked is called checking behind.',
    durationMin: 4,
    sections: [
      {
        heading: 'What Acting Last Gives You',
        paragraphs: [
          'Imagine rock, paper, scissors where your opponent must show their choice one second before you pick. Acting last after the flop gives you a smaller version of that edge.',
          'When you act after your opponent, you are in position (IP). You see whether they check or bet, and how much, before you decide. When you act first, you are out of position (OOP) and must decide without that information.',
        ],
        bullets: [
          'You see the other player’s action before choosing yours.',
          'If they check, you can check too and see the next card for free.',
          'With a hand that is only fair, you can check too and keep the pot small.',
          'With a strong hand, you see whether they bet before deciding how much to put in.',
        ],
        tableHighlight: {
          seats: ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
          active: ['CO', 'BTN'],
          note: 'The button is always in position after the flop. The cutoff is in position against everyone except the button.',
        },
      },
      {
        heading: 'Same Cards, Different Seat',
        paragraphs: [
          'Q♠ J♠ are the same two cards in every seat. They are easier to play on the button, where you act last after the flop. They are harder to play in the small blind, where you act first on the flop, turn and river at a six-player table.',
          'So do not only ask "what are my cards?" Also ask "will I act before or after the other players?"',
        ],
        bullets: [
          'In position: you act after your opponent on the flop, turn and river.',
          'Out of position: you act before your opponent.',
          'Position is relative: the cutoff is in position against UTG but out of position against the button.',
        ],
      },
    ],
    keyTakeaways: [
      'In position means acting after your opponent on the flop, turn and river.',
      'Acting last lets you see a check or bet before you decide, take free cards and keep pots small.',
      'Out of position you must decide first, so you want stronger hands there.',
    ],
    mythBuster: {
      myth: 'A good hand plays the same from every seat.',
      truth: 'The same two cards are easier to play well when you act last after the flop. Your seat changes how much a hand is worth.',
    },
    beginnerTrap:
      'Calling lots of raises from the small blind because it costs half a big blind less. The small saving leaves you acting first on every later street.',
    proTip:
      'When you are unsure whether to play a hand, let position break the tie: lean toward playing when you will act last, and toward folding when you will act first.',
    lingoSlugs: ['in-position', 'out-of-position', 'pot-control', 'check-back'],
    quickCheck: {
      prompt: "Only two players remain on the flop. Your opponent checks to you. What can you do to see the turn without betting?",
      options: [
        "Call the check.",
        "Check behind.",
        "Fold.",
        "Post another blind.",
      ],
      answerIndex: 1,
      feedback: "You act last. If you also check, the round ends and the turn is dealt.",
    },
  },

  'play-from-the-button': {
    phaseNumber: 1,
    headline: 'Play From the Button',
    summary:
      'After the flop, the button acts last whenever it is still in the hand. The blinds often have to act before the other players.',
    workedExample:
      'The button and big blind see a flop together. The big blind must decide first. The button gets to see that choice before acting.',
    durationMin: 4,
    sections: [
      {
        heading: 'Which Seats Win the Most',
        paragraphs: [
          'At a six-player table, the button has the best position after the flop. The cutoff is next. Even winning players often lose chips overall in the blinds.',
          'How can good players lose in the blinds? Every big blind hand starts with 1 big blind already paid. A player who folded every big blind would lose 100 big blinds for every 100 hands in that seat. Choosing when to defend can reduce that loss.',
        ],
        bullets: [
          'Button: pays no blind and acts last on every street after the flop. The best seat.',
          'Cutoff: after the flop, only the button can act after it. The second-best seat.',
          'Small blind: pays 1 in a 1/2 game and acts first on the flop, turn and river.',
          'Big blind: pays a full big blind and acts before everyone except the small blind after the flop, but it acts last before the flop.',
        ],
        tableHighlight: {
          seats: ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
          active: ['BTN', 'SB', 'BB'],
          note: 'The button acts last after the flop. The blinds pay forced bets and act early.',
        },
      },
      {
        heading: 'Why This Takes the Pressure Off',
        paragraphs: [
          'Folding your big blind several times in a row can feel like losing. The streak alone tells you little. Judge each fold by your cards, the price and the players still in the hand.',
          'Your edge comes from three habits. Play more hands from the cutoff and button. Be careful in the early seats. Do not add chips from the blinds just because you already paid.',
        ],
        bullets: [
          'Folding a weak hand like eight-three in the big blind costs nothing extra. Playing it can cost many more chips later in the hand.',
          'Look forward to your cutoff and button hands. That is where you can play more hands and win the blinds.',
        ],
      },
    ],
    keyTakeaways: [
      'With three or more players, the button is usually the most profitable seat because it pays no blind and acts last after the flop.',
      'Even strong players lose chips in the small and big blinds over time because of the forced bets and acting early.',
      'Winning players earn the most from the cutoff and button and lose as little as they can in the blinds.',
    ],
    mythBuster: {
      myth: 'Winning players make a profit from every seat, including the blinds.',
      truth: 'Because you start half a big blind down in the small blind and a full big blind down in the big blind, even strong players lose chips there. They win by losing less than the blinds cost and by winning in late position.',
    },
    beginnerTrap:
      'Fighting for every big blind with weak hands like queen-five just to protect it, turning a 1 big blind cost into a much bigger loss.',
    proTip:
      'With three or more players, the small blind will act first on every street after the flop. As a beginner, play fewer hands from there than from the button.',
    lingoSlugs: ['dealer-button', 'small-blind', 'big-blind', 'out-of-position'],
    quickCheck: {
      prompt: "The button and the big blind are the only players who see the flop. Who acts last?",
      options: [
        "The button.",
        "The big blind.",
        "Whoever has more chips.",
        "Whoever called before the flop.",
      ],
      answerIndex: 0,
      feedback: "The big blind acts first after the flop in this situation. The button sees that decision before acting.",
    },
  },

  'hands-by-position': {
    phaseNumber: 1,
    headline: 'Choose Hands by Position',
    summary:
      'When many players are still waiting to act, start with stronger cards. If everyone folds to you near the button, fewer players can challenge your raise.',
    workedExample:
      'Suppose everyone has folded to you on the button. Only the two blinds remain. From the earliest seat at a six-player table, five players would still be waiting.',
    durationMin: 4,
    sections: [
      {
        heading: 'More Players Behind You Means You Need a Stronger Hand',
        paragraphs: [
          'Before the flop, the players who act after you can still call or raise. Two things improve as your seat gets closer to the button.',
          'First, fewer players are left behind you. From the first seat at a six-player table, five players are still to act, and any of them may hold a strong hand. On the button, only the two blinds remain.',
          'Second, suppose you raise on the button and the big blind calls. You act last on the flop. If you raise from an early seat and the button calls, the button acts after you.',
        ],
        bullets: [
          'Early seats: play fewer hands, and only stronger ones.',
          'Late seats, especially the cutoff and button: you can play more hands when everyone before you has folded.',
          'Example: king-nine of different suits is usually a fold from the first seat at a six-player table. On the button, when everyone folds to you, it is a reasonable raise.',
        ],
        tableHighlight: {
          seats: ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
          active: ['UTG', 'HJ', 'CO', 'BTN'],
          note: 'The closer your seat is to the button, the more hands you can play when everyone before you folds.',
        },
      },
      {
        heading: 'Phase 1 Complete',
        paragraphs: [
          'This is the last lesson of Phase 1. You can now read every card and name the best five-card hand. You can follow a hand from the blinds to the showdown and choose a legal action. You can count a stack in big blinds, size a legal raise, split main and side pots, and name every seat.',
          'Exactly which hands to play from each seat is a topic of its own, and Phase 3 teaches it with starting-hand charts. First, take the Phase 1 Boss Exam to earn your Table Ready badge. Phase 2 then teaches the words, rules and manners of a real poker table.',
        ],
        bullets: [
          'Before every hand: find your seat first, then look at your cards.',
          'Practice everything from Phase 1 at Smarter.Poker tables, where you play with play credits, never real money.',
        ],
      },
    ],
    keyTakeaways: [
      'Check your seat before you decide whether your cards are worth playing.',
      'The more players left to act behind you, the stronger your hand should be.',
      'Phase 3 turns this idea into starting-hand charts for each seat.',
    ],
    mythBuster: {
      myth: 'If a hand is good enough to play on the button, it is good enough to play from any seat.',
      truth: 'King-nine of different suits can be a fine raise on the button with only two players behind. From an early seat it often runs into stronger kings held by the players still to act.',
    },
    beginnerTrap:
      'Looking at your cards first, liking any ace or any king, and raising from an early seat without noticing how many players still act behind you.',
    proTip:
      'Build a habit from day one: every hand, find the button and name your seat ("I am under the gun", "I am the cutoff") before you look at your cards.',
    lingoSlugs: ['under-the-gun', 'cutoff', 'dealer-button', 'in-position'],
    quickCheck: {
      prompt: "Why can you consider more starting hands on the button after everyone before you folds?",
      options: [
        "Your private cards now rank higher.",
        "You can see the flop before choosing.",
        "Only the two blinds are left to act.",
        "The blinds must both call.",
      ],
      answerIndex: 2,
      feedback: "Fewer players remain who might have a strong hand. If someone calls, the button also acts last after the flop.",
    },
  },
});
