/**
 * ZERO-TO-HERO POKER ACADEMY - PHASE 2 LESSONS (LINGO, RULES & ETIQUETTE)
 * ═══════════════════════════════════════════════════════════════════════════
 * The 20 lessons written for Courses 2.1 to 2.4. Keyed by topic; lessonRegistry.mjs places each one.
 * Plain JS, NO JSX - safe to import from Next.js pages, API routes, and Node.
 *
 * Smarter.Poker is play-credit only with no real-money gambling.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { withTransferExamples } from '../transferExamples.js';

export const PHASE_2_LESSONS = withTransferExamples({
  // ─── COURSE 2.1: WORDS YOU’LL HEAR ──────────────────────────────────────
  'read-a-hand-name': {
    phaseNumber: 2,
    headline: 'Read a Hand Name',
    summary:
      'AK means ace and king. Write AKs when the two cards share a suit and AKo when their suits differ. AA means two aces.',
    workedExample:
      'KQs means king and queen of the same suit. KQo means king and queen of different suits. In both cases the ranks are king and queen.',
    durationMin: 5,
    sections: [
      {
        heading: 'How players write starting hands',
        paragraphs: [
          'Phase 1 taught you to read every card. Now you will learn the words players use to talk about them. Instead of saying “queen of spades and jack of diamonds,” players write the two ranks, higher rank first, and add a lowercase letter: “s” when both cards share a suit (suited) and “o” when the suits differ (offsuit). A pocket pair, such as JJ, needs no letter, because two cards of the same rank always have different suits.',
          'Ten is written as T, so king-ten suited is KTs and ace-ten offsuit is ATo. Each exact two-card version of a hand is called a combo. Counting combos tells you how common a hand is.',
        ],
        bullets: [
          'AKs: ace-king suited. It has 4 combos, one in each suit: spades, hearts, diamonds and clubs.',
          'QJo: queen-jack offsuit. It has 12 combos, three times as many as QJs.',
          'JJ, 88 and 22: pocket pairs. Each pair has 6 combos. You may hear nicknames such as “snowmen” for 88 and “ducks” for 22.',
          'Bare AK, with no letter, means every ace-king: 4 suited plus 12 offsuit, 16 combos in all.',
          'Broadway cards are the ranks from ten to ace (T, J, Q, K, A). KQs is a suited broadway hand.',
          'A suited connector is two suited cards next to each other in rank, such as 87s. A suited gapper skips a rank, such as T8s.',
        ],
        cards: {
          hero: ['Qs', 'Jd'],
          caption: 'Written QJo: the queen goes first because it ranks higher, and “o” means the two suits differ.',
        },
      },
      {
        heading: 'Words for made hands, plus a few nicknames',
        paragraphs: [
          '“The nuts” means the best possible hand on the current board. It can change when more shared cards arrive.',
          'Top pair top kicker (TPTK) means you paired the highest board card and hold the best possible kicker, such as A-Q on a Q-8-3 board. An overpair is a pocket pair higher than every board card, such as Q-Q on J-7-2.',
          'You will also hear nicknames: pocket aces are “rockets” or “bullets,” pocket kings are “cowboys,” pocket queens are “ladies,” ace-king is “big slick,” and 7-2 offsuit is “the hammer,” often called the weakest starting hand in Hold’em.',
        ],
        bullets: [
          'Set: a pocket pair plus one matching board card. You hold 9♠ 9♦ and the board shows 9♥.',
          'Trips: one of your cards matches a pair already on the board. You hold K♣ and the board shows K♦ K♥.',
          'A set and trips are both three of a kind. The names only describe how it was made.',
        ],
      },
    ],
    keyTakeaways: [
      'Write the higher rank first, use T for ten, and add a lowercase letter for suited or offsuit.',
      'A suited hand such as AKs has 4 combos, an offsuit hand such as AKo has 12, and a pocket pair has 6.',
      'The nuts is the best possible hand on the current board. A set and trips are both three of a kind.',
    ],
    mythBuster: {
      myth: 'Writing “AK” without a letter means ace-king offsuit.',
      truth: 'Bare AK means every ace-king: 4 suited combos plus 12 offsuit combos, 16 in all. Write AKs or AKo when the suits matter.',
    },
    beginnerTrap:
      'Treating any flush as the nuts. With 9♠ 8♠ on K♠ 6♠ 2♠ you have a flush, but a player holding two spades including one higher than your nine, such as the A♠, has a better one.',
    proTip:
      'Write down interesting hands in shorthand, such as “Button raises QJs to 2.5 big blinds, big blind calls.” It makes reviewing hands much faster.',
    lingoSlugs: ['suited', 'offsuit', 'pocket-pair', 'broadway', 'suited-connector', 'suited-gapper', 'the-nuts', 'combo'],
    quickCheck: {
      prompt: "What does the last letter in KQs tell you?",
      options: [
        "Both cards are spades.",
        "Both cards are shared.",
        "The king and queen have the same suit.",
        "The cards are a pair.",
      ],
      answerIndex: 2,
      feedback: "KQs means the king and queen share one of the four suits. KQo means their suits differ.",
    },
  },

  'name-the-first-bets': {
    phaseNumber: 2,
    headline: 'Name the First Bets',
    summary:
      'A player who matches the big blind before anyone raises is limping. If everyone folds to you and you raise, you make an opening raise.',
    workedExample:
      'The big blind is 2 chips. One player puts in 2, then another raises to 8. The first player limped, and the second player raised.',
    durationMin: 4,
    sections: [
      {
        heading: 'Counting the bets before the flop',
        paragraphs: [
          'Players number the bets before the flop, and the big blind counts as the first bet. That is why the first re-raise is called a three-bet (written 3-bet). The name counts bets. It says nothing about the size.',
        ],
        bullets: [
          'Bet 1, the big blind: the forced bet posted before the cards are dealt.',
          'Limp: calling just the big blind when nobody has raised. Phase 3 explains why strong players usually raise instead.',
          'Open raise, or raise first in (RFI): you raise before anyone has limped or raised. The big blind counts as bet 1, so your raise is bet 2.',
          'Isolation raise: raising after one or more players have limped, aiming to play against fewer opponents.',
          '3-bet, bet 3: a re-raise of the open. For example, the cutoff opens to 3 big blinds and the button re-raises to 9.',
          '4-bet, bet 4: a re-raise of a 3-bet. It usually shows a very strong hand.',
        ],
        tableHighlight: {
          seats: ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
          active: ['CO', 'BTN', 'BB'],
          note: 'Big blind = bet 1. Cutoff open = bet 2. Button re-raise = 3-bet.',
        },
      },
      {
        heading: 'Cold calls, squeezes and straddles',
        paragraphs: [
          'Three more words come up at almost every table:',
        ],
        bullets: [
          'Cold call: calling a raise when you have not yet put any chips in by choice on this betting round.',
          'Squeeze: a 3-bet made after one player has opened and at least one other player has called. For example, the hijack opens, the cutoff calls and the button re-raises.',
          'In a cash game that allows a live straddle, the player under the gun can post an extra blind before the deal, often twice the big blind. That player acts last on the first pass before the flop. Check the house rules.',
        ],
      },
    ],
    keyTakeaways: [
      'Before the flop, the big blind is bet 1, the open raise is bet 2, a re-raise is a 3-bet and the next re-raise is a 4-bet.',
      'A limp is calling the big blind without raising. An isolation raise comes after limpers, and a squeeze comes after an open and a call.',
      'A straddle is an optional blind, usually twice the big blind, posted before the deal.',
    ],
    mythBuster: {
      myth: 'A “3-bet” means betting three times the big blind.',
      truth: 'A 3-bet is the third bet of the round: the big blind is the first, the open raise is the second and the re-raise is the third. It can be any legal size.',
    },
    beginnerTrap:
      'Calling an open raise to 3 big blinds a “3-bet.” That raise is the open, the second bet. A 3-bet is the re-raise that comes after it.',
    proTip:
      'When someone says they “squeezed from the big blind,” you now know the story: one player opened, at least one player called, and then a re-raise came over both.',
    lingoSlugs: ['limp', 'rfi', '3-bet', '4-bet', 'squeeze', 'isolation-raise', 'straddle'],
    quickCheck: {
      prompt: "The big blind is 2. With no raise yet, a player just calls 2 before the flop. What is that called?",
      options: [
        "Checking.",
        "Limping.",
        "Three-betting.",
        "Going all-in regardless of stack size.",
      ],
      answerIndex: 1,
      feedback: "A limp is calling the opening blind. A raise would increase the price.",
    },
  },

  'name-bets-after-the-flop': {
    phaseNumber: 2,
    headline: 'Name the Bets After the Flop',
    summary:
      'When the last player to raise before the flop makes the first bet on the flop, that bet is a continuation bet, or c-bet.',
    workedExample:
      'You raised before the flop. The big blind called and now checks. If you bet this flop, that bet is a continuation bet.',
    durationMin: 4,
    sections: [
      {
        heading: 'Words for the first bets on the flop',
        paragraphs: [
          'After the flop, several words depend on one question: who made the last raise before the flop? Players say that person has the betting lead.',
        ],
        bullets: [
          'Continuation bet (c-bet): the last raiser before the flop bets again on the flop. If the raiser acts after the caller, the caller usually checks first.',
          'Check-raise: a player checks, an opponent bets, and the first player then raises on the same betting round.',
          'Donk bet: the player who called before the flop acts first on the flop and bets into the raiser, before the raiser can make a c-bet.',
        ],
      },
      {
        heading: 'Words for the turn and river',
        paragraphs: [
          'Three more words describe what players do across later betting rounds. Like the c-bet, each one depends on who has the betting lead and who acts first. For now you only need to recognize them. Phase 4 covers when each play makes sense.',
        ],
        bullets: [
          'Float: calling a flop bet, usually when you act last, with a modest hand or a draw, planning to bet later if the opponent checks.',
          'Probe bet: the player who acts first bets the turn or river after the original raiser checked behind on the previous round.',
          'Barrel: betting on round after round. A flop bet followed by a turn bet is a double barrel. Adding a river bet makes a triple barrel.',
        ],
      },
    ],
    keyTakeaways: [
      'A flop c-bet comes from the last raiser before the flop. A donk bet is the caller betting first into that raiser.',
      'A check-raise means checking first, then raising a bet on the same round.',
      'A float is a call planning to bet later, a probe bet comes from out of position after the raiser checked back, and a barrel is betting round after round.',
    ],
    mythBuster: {
      myth: 'Every donk bet is a beginner mistake.',
      truth: '“Donk bet” is simply the name for leading into the raiser. Some players use it badly, but on boards that suit the caller’s cards it can be a sensible bet. Judge the situation, not the label.',
    },
    beginnerTrap:
      'Betting the flop, turn and river just because you raised before the flop. Each bet needs its own reason, which Phase 4 teaches.',
    proTip:
      'When a player who called before the flop suddenly bets into you, pause and ask what hands they might hold instead of reacting automatically.',
    lingoSlugs: ['c-bet', 'check-raise', 'donk-bet', 'float', 'probe-bet', 'barrel'],
    quickCheck: {
      prompt: "You raised before the flop. Your opponent calls, then checks the flop. You bet. What is that bet called?",
      options: [
        "A blind.",
        "A continuation bet.",
        "A limp.",
        "A check-back.",
      ],
      answerIndex: 1,
      feedback: "You are continuing the betting after raising before the flop.",
    },
  },

  'describe-the-board': {
    phaseNumber: 2,
    headline: 'Describe the Board',
    summary:
      'The board is the set of shared cards. A flop with three different suits is called rainbow. Connected ranks or matching suits create more chances to make a straight or flush.',
    workedExample:
      'Look at a flop with a king of hearts, a seven of clubs and a two of spades. Three different suits make a rainbow flop.',
    durationMin: 4,
    sections: [
      {
        heading: 'Describing the flop in two words',
        paragraphs: [
          'Players describe the shared cards by their suits and by how close together the ranks are. A draw needs help from future cards to complete a hand.',
        ],
        bullets: [
          'Rainbow: three different suits on the flop, such as K♠ 7♦ 2♣. A flush would need both the turn and river.',
          'Two-tone: two cards of one suit, such as J♥ T♥ 8♣. A player holding two hearts has four hearts and needs one more for a flush.',
          'Monotone: all three cards of one suit, such as Q♠ 8♠ 3♠. A player holding two spades already has a flush.',
          'Dry: ranks far apart with few draws, such as K♠ 7♦ 2♣. The hand that leads now often stays ahead.',
          'Wet: connected ranks and matching suits, such as J♥ T♥ 8♣. Many turn and river cards can change who is ahead.',
          'Brick, or blank: a later card that changes little. Scare card: a card that completes a possible straight or flush, or pairs the board.',
        ],
        cards: {
          board: ['Ks', '7d', '2c'],
          caption: 'A rainbow flop: one spade, one diamond and one club. With two spades in your hand, you would need spades on both remaining streets. That is a backdoor flush draw.',
        },
      },
      {
        heading: 'Cooler or bad beat?',
        paragraphs: [
          'Two words for painful losses get mixed up all the time. Telling them apart helps you judge your own play fairly.',
        ],
        bullets: [
          'A cooler happens when two strong hands meet and the weaker one is hard to fold. Think of pocket kings running into aces at a short-stacked cash table. Losing that hand alone tells you little about the quality of your decision.',
          'Bad beat: you got your chips in as a big favorite, for example 80% or more to win, and lost because the last cards helped your opponent. Winning that way from behind is called a suckout.',
        ],
      },
    ],
    keyTakeaways: [
      'On the flop, rainbow means three suits, two-tone means two of one suit, and monotone means all three of one suit.',
      'Dry boards have few draws, such as K-7-2 rainbow. Wet boards have many, such as J-T-8 two-tone.',
      'A cooler is two strong hands colliding. A bad beat is losing after getting your chips in as a big favorite.',
    ],
    mythBuster: {
      myth: 'Every painful pot you lose is a “bad beat.”',
      truth: 'Pocket kings against pocket aces before the flop is a cooler: the kings win only about 18% of the time. Losing with the aces when a king arrives on the river is a bad beat.',
    },
    beginnerTrap:
      'Playing a wet board like J♥ T♥ 8♣ the same way as a dry board like K♠ 7♦ 2♣. On wet boards, many turn and river cards can beat a single pair.',
    proTip:
      'Say two texture words to yourself as each flop lands, such as “dry rainbow” or “wet two-tone.” It starts your thinking about the hand.',
    lingoSlugs: ['rainbow-board', 'two-tone-board', 'monotone-board', 'wet-board', 'dry-board', 'brick', 'cooler', 'bad-beat'],
    quickCheck: {
      prompt: "The flop is a king of hearts, a seven of clubs, and a two of spades. What does rainbow describe?",
      options: [
        "The cards make a straight.",
        "Three cards of one suit.",
        "All three cards have different suits.",
        "Every rank is a face card.",
      ],
      answerIndex: 2,
      feedback: "Rainbow describes suits. It says nothing about how close the ranks are.",
    },
  },

  'table-talk': {
    phaseNumber: 2,
    headline: 'Understand Table Talk',
    summary:
      'Some words describe people and others describe the room. A tight player chooses few hands. The muck is the pile of discarded cards.',
    workedExample:
      'A player says “into the muck.” They mean the pile of discarded cards. Once you fold into that pile, the dealer can move your cards away.',
    durationMin: 4,
    sections: [
      {
        heading: 'Five player types you will hear about',
        paragraphs: [
          'Players describe opponents with two questions. Do they play many hands (loose) or few (tight)? Do they mostly call (passive) or mostly bet and raise (aggressive)?',
        ],
        bullets: [
          'Nit: very tight. Plays very few hands and puts in big bets only with very strong cards.',
          'TAG (tight-aggressive): plays a selective set of hands and usually bets and raises with them. This is the style this course builds.',
          'LAG (loose-aggressive): plays many hands and puts on a lot of pressure. A skilled LAG is hard to play against.',
          'Calling station (loose-passive): calls a lot, rarely raises and rarely folds.',
          'Maniac: bets and raises with almost anything.',
        ],
      },
      {
        heading: 'Room and review words',
        paragraphs: [
          'Four more words round out Course 2.1. Phase 5 shows how to adjust to each player type; for now, learn the names.',
        ],
        bullets: [
          'Hero and villain: in hand reviews, “hero” is the player whose decisions we study and “villain” is an opponent. Neither word is an insult.',
          'Muck: the pile of folded cards near the dealer. To “muck” also means to fold, or to throw your cards away unshown at showdown.',
          'Rake: the fee a cardroom charges to run the game. In most live cash games the dealer takes a small percentage of each pot, up to a posted maximum. Some rooms instead charge a fixed amount per half hour in your seat, called time. In a tournament, the fee is part of the entry price.',
          'VPIP (voluntarily put money in pot): the percentage of hands in which a player chooses to call or raise before the flop. Posting a blind does not count. A tight player might be near 20%, while a calling station is often far higher.',
        ],
      },
    ],
    keyTakeaways: [
      'Loose or tight describes how many hands a player plays. Passive or aggressive describes whether they mostly call or mostly bet and raise.',
      'Hero is you, villain is your opponent and the muck is the pile of discarded cards.',
      'Rake is the room’s fee: usually a capped slice of each pot, or a charge for time in your seat.',
    ],
    mythBuster: {
      myth: 'Calling someone a “villain” in a hand review means they were rude or cheated.',
      truth: '“Hero” and “villain” are neutral labels. They simply separate your point of view from your opponent’s.',
    },
    beginnerTrap:
      'Labeling a player after one or two hands. Watch how they play for a while before deciding they are a nit or a maniac.',
    proTip:
      'After about 15 minutes at a table, give each opponent a tentative label, and change it if they surprise you.',
    lingoSlugs: ['nit', 'tag', 'lag', 'calling-station', 'maniac', 'hero', 'villain', 'rake', 'muck'],
    quickCheck: {
      prompt: "A dealer puts a folded hand into the muck. Where did it go?",
      options: [
        "Into the pile of discarded cards.",
        "Into the pot.",
        "Back into the player's stack.",
        "Onto the board as shared cards.",
      ],
      answerIndex: 0,
      feedback: "The muck holds discarded cards. A player who has folded no longer competes for the pot.",
    },
  },

  // ─── COURSE 2.2: TAKING A TURN IN A LIVE GAME ───────────────────────────
  'call-with-one-chip': {
    phaseNumber: 2,
    headline: 'Call With One Chip',
    summary:
      'In a live game, silently putting out one oversized chip when facing a bet usually means a call. To raise, say “raise” before moving the chip.',
    workedExample:
      'You face a bet of 5 chips. You silently put out a single chip worth 25. In most live rooms that is a call, and the dealer returns 20 in change.',
    durationMin: 4,
    sections: [
      {
        heading: 'The rule that surprises new players',
        paragraphs: [
          'Course 2.1 gave you the words. Course 2.2 covers how to take your turn at a live table so your chips and cards say exactly what you mean. Picture a 1/2 game. Someone bets 10 on the flop. You want to raise, so you silently push one green 25 chip forward. The dealer announces “call” and gives you 15 back.',
          'That is the one-chip rule, used in nearly every cardroom and in standard tournament rules: when you face a bet, a single chip put out without a word is a call, however large the chip. Before the flop, the big blind counts as a bet, so the rule applies there too.',
        ],
        bullets: [
          'Facing a bet of 10, one silent 25 chip is a call of 10. The dealer returns 15.',
          'Before the flop at 1/2, one silent 5 or 25 chip is a call of 2, a limp, not a raise.',
          'To raise with one large chip, say “raise to 25” before the chip leaves your hand.',
          'When nobody has bet yet on this round, one silent chip is a bet of that chip’s full value, because there is nothing to call.',
        ],
        chips: [
          { denomination: 25, count: 1, label: 'One silent 25 chip facing a bet of 10 is a call of 10' },
        ],
      },
      {
        heading: 'What about several chips?',
        paragraphs: [
          'In a tournament, imagine removing one smallest chip from a silent multi-chip wager. If the rest falls short of a call, it is a call. Otherwise, with chips behind, an increase below half the minimum raise is a call. At half or more, you must make at least a full raise. If those were your last chips and one was spare, you are all-in.',
          'The simple fix is to never make the dealer guess. Say your action first, every time.',
        ],
        bullets: [
          'One silent chip facing any bet, including the big blind, is a call.',
          'One silent chip when nobody has bet on this round is a bet of that chip’s value.',
          'Good habit: say “raise to” and the total before your chips touch the table.',
        ],
      },
    ],
    keyTakeaways: [
      'Facing a bet, including the big blind before the flop, a single oversized chip put out silently with no earlier chips in front of you is a call.',
      'To raise with one large chip, say “raise to” and the amount before moving it.',
      'When nobody has bet yet on a round, one silent chip worth at least the minimum is a bet of that chip’s full value.',
    ],
    mythBuster: {
      myth: 'If you silently put out a chip worth 100 against a bet of 5, the chip’s size makes it obvious you meant to raise.',
      truth: 'The chip’s size makes no difference. Facing a bet of 5, a single chip worth 100 put out silently is a call of 5.',
    },
    beginnerTrap:
      'Trying to raise to 5 before the flop in a 1/2 game by silently sliding one chip worth 5 forward. The dealer rules it a call of 2 and hands you 3 back.',
    proTip:
      'The rule can help you too: when you do want to call a bet of 15, silently putting out one chip worth 25 is a clean call, and the dealer makes change.',
    lingoSlugs: ['one-chip-rule', 'verbal-is-binding', 'big-blind', 'limp'],
    quickCheck: {
      prompt: "You face a bet of 5 and silently put out one chip worth 25. Under the usual one-chip rule, what did you do?",
      options: [
        "Raised to 25.",
        "Raised by 25.",
        "Called 5.",
        "Folded.",
      ],
      answerIndex: 2,
      feedback: "One oversized chip without a declared raise normally means a call. Here the dealer returns 20 in change.",
    },
  },

  'bet-in-one-motion': {
    phaseNumber: 2,
    headline: 'Make Your Bet in One Motion',
    summary:
      'Say the amount before you move any chips. Reaching back for more can make an intended raise count as only a call.',
    workedExample:
      'You want to bet 12. Say “bet twelve” once, then count out the chips. That communicates the whole bet before your hands move.',
    durationMin: 4,
    sections: [
      {
        heading: 'What a string bet is',
        paragraphs: [
          'In films, a player says “I see your 50 and raise you 100” while pushing chips forward in two trips. In a real cardroom the dealer stops the second trip and rules a call.',
          'The reason is fairness. If you could push some chips forward, watch your opponent react and then reach back for more, you could fish for information. So a raise must be announced out loud first, or made in one motion.',
        ],
        bullets: [
          'String bet (not allowed): pushing some chips forward, then going back to your stack for more without first declaring the full amount.',
          'Movie line, ruled a call: “I call your 10 and raise 20.” Once you say “call,” that is your action.',
          'Safest method: say “raise to 30” first. After that you may take a few trips to count out the chips.',
          'Silent method: count all 30 chips behind your cards first, then push them forward together in one smooth motion.',
        ],
      },
      {
        heading: 'Making a clean one-motion bet',
        paragraphs: [
          'If you bet without speaking, pick up the whole amount, move it forward in one motion and set it down in front of you. Dropping a few chips at a time along the way can be ruled a string bet.',
        ],
        bullets: [
          'Speaking first prevents most chip-handling mistakes.',
          'Never say “call” if you mean to raise.',
          'Say the total (“raise to 35”), not the extra amount (“raise 25 more”), to avoid confusion.',
        ],
      },
    ],
    keyTakeaways: [
      'A string bet adds chips in separate motions without declaring the total first. If the first motion only calls, the extra chips cannot turn it into a raise.',
      'Saying “I call and raise” locks you into a call, because “call” came first.',
      'Say “raise to” and the total before touching chips, or move every chip forward in one motion.',
    ],
    mythBuster: {
      myth: 'Saying “I call your 10 and raise you 20” is classy old-school poker.',
      truth: 'That line comes from films. In a real cardroom your first clear action word, “call,” is your action, and the raise is not allowed.',
    },
    beginnerTrap:
      'Facing 10, grabbing a handful of chips, dropping 10 on the table and then going back for 15 more without speaking. The dealer pushes the second handful back and rules a call.',
    proTip:
      'For your first live sessions, make “words first, chips second” your routine on every raise. It prevents both string bets and one-chip mistakes.',
    lingoSlugs: ['string-bet', 'verbal-is-binding', 'one-chip-rule', 'splashing-the-pot'],
    quickCheck: {
      prompt: "You want to raise to a total of 35. How can you make your intention clear before moving chips?",
      options: [
        "Say “call” and then add chips.",
        "Push out a call, pause, then add more silently.",
        "Say “raise to thirty-five.”",
        "Wait for your opponent to respond before naming the amount.",
      ],
      answerIndex: 2,
      feedback: "Announcing the total first lets the dealer and the other players hear the same bet.",
    },
  },

  'say-what-you-mean': {
    phaseNumber: 2,
    headline: 'Say Exactly What You Mean',
    summary:
      'Your words can commit you to an action. Wait for your turn, then say a clear action such as “call” or “raise to twenty.”',
    workedExample:
      'The action reaches you. You say “call,” then notice the bet is larger than you thought. Your words can bind you, so ask the amount first.',
    durationMin: 4,
    sections: [
      {
        heading: 'Your words count when it is your turn',
        paragraphs: [
          'When it is your turn, what you say is your action. Say “check,” “call,” “fold,” “bet 20,” “raise to 50” or “all in,” and that action is locked in. You cannot take it back, even if a second later you realize you misread the board.',
          'So never joke with action words while the action is on you. Dealers and floor staff take what you say in turn literally, which protects everyone from players who try to trick others with their words.',
        ],
        bullets: [
          'A clear spoken action in turn is binding.',
          'Do not say “fold,” “call,” “check” or “all in” as a joke while you hold live cards.',
          'Say the total of a raise (“raise to 45”), so nobody wonders whether you meant 45 more.',
          'If you say “raise” without a number, you must make at least the minimum legal raise you learned in Phase 1.',
        ],
      },
      {
        heading: 'The betting line and forward motion',
        paragraphs: [
          'Many tables have a printed line on the felt called the betting line. In some rooms, chips that cross it are committed. Other rooms use a forward-motion rule: chips you deliberately push toward the pot are committed, line or no line.',
          'One habit protects you under both styles: keep your hands and chips well behind your cards while you think, and move chips forward only once your decision is final.',
        ],
        bullets: [
          'If you are not sure which rule the room uses, ask the dealer.',
          'Never fake a push toward the pot to see how an opponent reacts. It is unethical and can commit your chips.',
          'Your first action in turn normally counts. If words and chips conflict at the same time, clear words usually take priority.',
        ],
      },
    ],
    keyTakeaways: [
      'When it is your turn, spoken actions such as “fold,” “call,” “raise to 40” or “all in” are binding.',
      'Never joke with action words while the action is on you.',
      'Keep your hands behind your cards while deciding, and move chips forward only once you are sure.',
    ],
    mythBuster: {
      myth: 'You can change your mind after saying “call” as long as your chips have not moved yet.',
      truth: 'A spoken action in turn is binding the moment you say it. Once you say “call,” you owe the chips for the call.',
    },
    beginnerTrap:
      'Saying “raise 20” when facing a bet of 15. Did you mean a total of 20, which is below the minimum raise to 30, or 20 more, a total of 35? Say “raise to 35” so the total is clear.',
    proTip:
      'To check at a live table, say “check” or tap the table clearly. Avoid drumming your fingers while you think, because the dealer may take it as a check.',
    lingoSlugs: ['verbal-is-binding', 'angle-shoot', 'min-raise', 'calling-floor'],
    quickCheck: {
      prompt: "On your turn, you cannot tell how much someone bet. What should you do before saying “call”?",
      options: [
        "Say “call” while counting.",
        "Ask the dealer for the amount.",
        "Fold another player's cards.",
        "Announce a raise to find out the price.",
      ],
      answerIndex: 1,
      feedback: "A verbal call in turn can commit you to the bet. Ask for the count while your options are still open.",
    },
  },

  'protect-your-cards': {
    phaseNumber: 2,
    headline: 'Protect Your Cards',
    summary:
      'Keep your cards in front of your seat and visible to the dealer. Wait your turn so the players ahead can make their decisions first.',
    workedExample:
      'The player ahead of you is still counting chips. Keep your cards in front of you, wait, then act after their decision.',
    durationMin: 4,
    sections: [
      {
        heading: 'Why acting out of turn backfires',
        paragraphs: [
          'Suppose the first player to act is still thinking and you, impatient, fold early or announce “raise to 15” before your turn. Acting out of turn gives free information to the players who still have to decide, and it disrupts the game.',
          'Under standard rules, if the players you skipped do not change the action (they check, call or fold), your out-of-turn action stands and is binding. Only if one of them bets or raises are you free to choose again. An out-of-turn fold stays folded either way.',
        ],
        bullets: [
          'Wait until the player on your right has finished before you act.',
          'If the action before you does not change, your out-of-turn check, call or bet usually stands.',
          'An out-of-turn fold is final. You cannot take your cards back.',
        ],
      },
      {
        heading: 'Protecting your hand',
        paragraphs: [
          'Protect your cards. If another hand lands on them, stop and call the floor. Cards that can be identified with certainty may still play. If your unprotected hand is lost in the muck and cannot be identified, your called bets stay in the pot. Any uncalled part of your wager comes back.',
          'The fix takes one second: when you stay in a hand, rest a chip or a small card protector on top of your cards.',
        ],
        bullets: [
          'Put a chip or card protector on your cards every time you stay in a pot.',
          'At showdown, do not let go of your cards face down until the pot has been awarded to a better hand that has actually been shown.',
          'Cards that reach the muck and cannot be clearly identified are dead, even if they were the best hand.',
        ],
      },
    ],
    keyTakeaways: [
      'Follow the action clockwise and never act before the player on your right has finished.',
      'Rest a chip on your cards whenever you stay in a hand, so they are never swept into the muck by mistake.',
      'Cards that reach the muck and cannot be identified are dead, so protect your hand until the pot is awarded.',
    ],
    mythBuster: {
      myth: 'If the dealer accidentally sweeps my unprotected cards into the muck, the floor will rebuild my hand or refund my bets.',
      truth: 'Cardroom rules make protecting your hand the player’s responsibility. If your cards can no longer be identified, your hand is dead. Matched chips stay in the pot, and any uncalled portion of your bet comes back to you.',
    },
    beginnerTrap:
      'Sitting right next to the dealer with your cards pushed out toward the middle. A quick sweep between betting rounds can pick them up in half a second.',
    proTip:
      'Look at your cards by lifting only the corners, keeping them close to the table and shielded with your hands, then rest a chip on top as soon as you decide to play.',
    lingoSlugs: ['acting-out-of-turn', 'protecting-your-hand', 'muck', 'calling-floor'],
    quickCheck: {
      prompt: "The player ahead of you is still deciding. What should you do with your cards?",
      options: [
        "Keep them protected in front of you and wait.",
        "Push them toward the discard pile.",
        "Show them to the next player.",
        "Announce your move immediately.",
      ],
      answerIndex: 0,
      feedback: "Keeping your cards under your control helps the dealer distinguish a live hand from a fold.",
    },
  },

  'show-for-the-pot': {
    phaseNumber: 2,
    headline: 'Show a Hand for the Pot',
    summary:
      'At showdown, place both private cards face up if you want to claim the pot. The dealer reads the cards and compares the best five.',
    workedExample:
      'At showdown you think you have a pair but have actually made a straight. If you table both cards properly, the cards determine the winner.',
    durationMin: 5,
    sections: [
      {
        heading: 'Who shows first, and “cards speak”',
        paragraphs: [
          'When the river betting ends with two or more players left, who turns their cards over first? Two rules cover it:',
          'When nobody is all-in, the last player to bet or raise on the river shows first. The caller can table both cards to claim a win or tie, or concede without showing. If you are unsure who won, show both cards and let the dealer read them.',
          'If everyone checked on the river, the first player still in the hand clockwise from the button shows first, the same order as the betting after the flop.',
          'Once both of your cards are face up on the table (“tabled”), the rule called cards speak applies: the dealer reads the real best five-card hand, even if you named it wrong. Show both cards. Showing only one cannot win a pot.',
        ],
        bullets: [
          'River bet and call: the last bettor or raiser shows first.',
          'River checked through: the first remaining player clockwise from the button shows first.',
          'Cards speak: the best tabled hand wins, whatever anyone says out loud.',
          'In tournaments, once a player is all in and no more betting is possible, every hand still in is turned face up before the remaining cards are dealt.',
        ],
        cards: {
          hero: ['7s', '6s'],
          board: ['9d', '8c', '5h', 'Kd', '2s'],
          caption: 'Whoever shows first, the dealer reads the tabled cards. Say “just king high” while tabling 7♠ 6♠ on 9-8-5-K-2, and the dealer still reads a nine-high straight. Another player with 7-6 would tie you.',
        },
      },
      {
        heading: 'Show one, show all, and big chips in front',
        paragraphs: [
          'Two more house rules keep the game fair for everyone:',
          'Show one, show all: if you show your cards to one player, any player at the table can ask to see them too. Never flash your cards privately to a friend.',
          'Big chips in front: keep your highest-value chips clearly visible, in front of or on top of your stack, so opponents can judge your stack size. Never hide them behind tall stacks of small chips.',
        ],
        bullets: [
          'Show one, show all: keep your cards private or show the whole table.',
          'Big chips in front: keep your largest chips where everyone can see them.',
          'When you know your hand is strong at showdown, turn it over promptly.',
        ],
        chips: [
          { denomination: 100, count: 2, label: 'Front: black 100s, clearly visible' },
          { denomination: 25, count: 4, label: 'Middle: green 25s' },
          { denomination: 5, count: 20, label: 'Back: one stack of red 5s' },
        ],
      },
    ],
    keyTakeaways: [
      'At a non-all-in showdown, the last river bettor or raiser shows first. If the river was checked through, the first remaining player clockwise from the button shows first.',
      'Cards speak: table both cards face up and let the dealer read them. Do not throw your hand away until you are sure it lost.',
      'Show one, show all means no private peeks. Big chips in front means your largest chips stay visible.',
    ],
    mythBuster: {
      myth: 'If you name your hand wrong at showdown, such as saying “one pair” when you have a flush, your hand is disqualified.',
      truth: 'Cards speak. If both cards are face up, the real hand counts. Deliberately miscalling your hand to trick an opponent into folding is unethical, though.',
    },
    beginnerTrap:
      'Throwing away a winning hand because your opponent said “flush” without turning their cards over. Wait until you actually see their cards.',
    proTip:
      'When in doubt at showdown, turn both cards face up and let the dealer read the hands. Cards speak will save you pots.',
    lingoSlugs: ['showdown', 'cards-speak', 'show-one-show-all', 'big-chips-in-front'],
    quickCheck: {
      prompt: "You show both cards at showdown and say “one pair,” but the cards actually make a straight. Which hand counts?",
      options: [
        "Only the pair you named.",
        "The straight shown by the cards.",
        "Whichever hand the opponent says.",
        "Neither hand because you named it wrong.",
      ],
      answerIndex: 1,
      feedback: "The exposed cards determine your hand. You can ask the dealer to read them.",
    },
  },

  // ─── COURSE 2.3: GOOD TABLE MANNERS ─────────────────────────────────────
  'let-each-player-decide': {
    phaseNumber: 2,
    headline: 'Let Each Player Decide',
    summary:
      'During a hand, keep advice and information about folded cards to yourself. Other players still have decisions to make.',
    workedExample:
      'You folded a seven. The next shared card is another seven. Keep that information to yourself until all players have finished the hand.',
    durationMin: 4,
    sections: [
      {
        heading: 'What “one player to a hand” protects',
        paragraphs: [
          'Course 2.2 covered the rules for your own turn. Course 2.3 is about how to treat the other players. Suppose you folded A♠ 9♣ before the flop, two players are still in a big pot, and the flop comes 9♥ 9♦ 2♠. You say, “Ugh, I folded a nine!”',
          'Now both players know that one of the two unseen nines is out of play, which changes their decisions. That is why every cardroom enforces the rule called one player to a hand: each player makes their own decisions with no help from anyone else.',
        ],
        bullets: [
          'Never mention cards you folded while the hand is still being played.',
          'Do not groan, slap the table or point at the board when it would have helped your folded hand.',
          'Never give advice to a friend during a hand, and never ask anyone for advice.',
          'Even if the remaining players are all in and their cards are face up, keep your folded cards private until the hand ends.',
        ],
      },
      {
        heading: 'When talking is allowed',
        paragraphs: [
          'In some cash games, the two players left in a pot may chat with each other about the hand, but house rules vary and tournaments are stricter. Players who have folded, and anyone watching, should always stay silent until the pot has been awarded. When three or more players are still in, nobody should talk about what anyone might hold.',
        ],
        bullets: [
          'Folded players: silent about the hand until the dealer pushes the pot.',
          'Three or more players in the pot: no talk about possible hands until showdown.',
          'Spectators, often called railbirds, watch quietly and never advise a seated player.',
        ],
      },
    ],
    keyTakeaways: [
      'One player to a hand means no coaching, advice or talk about live hands while the hand is being played.',
      'Never reveal folded cards or react to the board after you fold. It gives other players unfair information.',
      'Wait until the pot has been pushed before talking about what you folded, or simply keep it to yourself.',
    ],
    mythBuster: {
      myth: 'Telling the table “I folded a king!” after the flop is harmless banter.',
      truth: 'Revealing a folded card changes the chances the remaining players are weighing. It breaks the one player to a hand rule and can earn a penalty in tournaments.',
    },
    beginnerTrap:
      'Bringing a friend to watch your first live session and whispering “Should I call?” That breaks one player to a hand, and the floor can penalize you or even rule your hand dead.',
    proTip:
      'After you fold, treat the hand as finished for you. Watch calmly, so you never give away information or get upset about what would have happened.',
    lingoSlugs: ['one-player-to-a-hand', 'show-one-show-all', 'muck', 'calling-floor'],
    quickCheck: {
      prompt: "You folded a seven. Another seven appears while two players are still betting. What should you do?",
      options: [
        "Keep your folded cards private.",
        "Tell the player who is behind.",
        "Announce that a seven was folded.",
        "Turn your discarded cards face up.",
      ],
      answerIndex: 0,
      feedback: "Information about folded cards can affect other players' decisions while the hand is live.",
    },
  },

  'move-chips-clearly': {
    phaseNumber: 2,
    headline: 'Move Chips and Cards Clearly',
    summary:
      'Place your bet in front of you so the dealer can count it. At showdown, show a winning hand promptly when it is your turn.',
    workedExample:
      'You want to call a bet of 10. Put the chips in one stack in front of you so everyone can see the count before the dealer gathers them.',
    durationMin: 4,
    sections: [
      {
        heading: 'Do not slowroll',
        paragraphs: [
          'A slowroll is pretending to struggle with a decision, or stalling before showing your cards, when you know you have the winning hand. For example, you hold the nuts facing an all-in, but you sigh and wait before calling. Or your opponent shows a strong hand at showdown, and you pause dramatically before turning over a better one.',
          'Slowrolling is considered one of the rudest things you can do at a poker table. Taking a few seconds to check whether your flush really beats the board is fine. Pretending you might lose when you know you have won is not.',
        ],
        bullets: [
          'Heads-up on the river with the nuts facing an all-in? Call promptly and show both cards.',
          'Your opponent shows two pair and you have a straight? Turn your straight over right away.',
        ],
      },
      {
        heading: 'Do not splash the pot or rabbit hunt',
        paragraphs: [
          'Splashing the pot means tossing your chips straight into the pile in the middle. Once they mix with the pot, nobody can tell whether you put in 20 or 25. Instead, set your chips neatly in front of your own cards. The dealer gathers them into the pot when the betting round ends.',
          'Rabbit hunting means asking the dealer to show the cards that would have come after a hand ends early. Many rooms do not allow it because it slows the game. Even where it is allowed, seeing the card that “would have saved you” only adds frustration.',
        ],
        bullets: [
          'Keep your bet stacked neatly in front of your seat so the dealer can check the amount.',
          'Do not ask the dealer to turn over cards after a hand has ended.',
          'Moving chips cleanly and taking losses calmly earns the respect of dealers and other players.',
        ],
      },
    ],
    keyTakeaways: [
      'Never slowroll: call promptly and show an obvious winning hand right away.',
      'Never splash the pot: stack your bet neatly in front of your cards for the dealer to count.',
      'Skip rabbit hunting: move on to the next hand instead of asking what would have come.',
    ],
    mythBuster: {
      myth: 'Tossing chips straight into the middle looks cool and saves the dealer time.',
      truth: 'Splashing the pot slows the game, because the dealer has to stop and recount the pot to confirm what you put in.',
    },
    beginnerTrap:
      'Deliberately delaying a call with the nuts on the river when you are last to act and face an all-in. That delay creates false hope for your opponent.',
    proTip:
      'At showdown, turn your cards face up next to your chips with a friendly nod. Quick, gracious winners are welcome at any table.',
    lingoSlugs: ['slowroll', 'splashing-the-pot', 'rabbit-hunting', 'showdown'],
    quickCheck: {
      prompt: "Where should you place chips when calling a bet at a live table?",
      options: [
        "Mixed straight into the middle of the pot.",
        "In front of you where the dealer can count them.",
        "Inside another player's stack.",
        "On top of your private cards.",
      ],
      answerIndex: 1,
      feedback: "Keeping the wager separate makes the amount visible before the dealer gathers it.",
    },
  },

  'ask-for-a-ruling': {
    phaseNumber: 2,
    headline: 'Ask for a Ruling',
    summary:
      'If an action is unclear, keep your cards safe and pause. Ask the dealer to explain, or request a floor supervisor for a ruling.',
    workedExample:
      'An opponent moves chips forward and pulls some back. Keep your own cards and chips still while the dealer confirms the action.',
    durationMin: 5,
    sections: [
      {
        heading: 'Five common angle shoots and how to handle them',
        paragraphs: [
          'An angle shoot is an unethical trick that uses gray areas in the rules to win a pot. Most players never try one, but knowing the common ones keeps you safe:',
        ],
        bullets: [
          'The fake concession: an opponent says “you win” or “I have a flush” without showing, hoping you throw your cards away. Defense: never let go of your cards until the opponent actually shows a better hand or the dealer pushes you the pot.',
          'The fake push: an opponent moves chips halfway forward to watch your reaction, then pulls them back. Defense: stay still and let the dealer rule whether it was a bet.',
          'Hidden big chips: an opponent keeps large chips out of sight so you misjudge their stack. Ask for a clear view. When you face an all-in on your turn, ask the dealer to count it before you call.',
          'The silent one-chip trick: an opponent silently puts out one large chip, hoping you think it is a raise. Defense: wait for the dealer to announce “call” or “raise” before acting.',
          'Rushing you: an opponent acts early to pressure you. Defense: slow down, look at the dealer and take your turn.',
        ],
      },
      {
        heading: 'House fees in private games, and calling the floor',
        paragraphs: [
          'Before you sit in any private game, ask how the house fee works. Many cardrooms post a capped rake, for example 10% of each pot up to a maximum of 5 or 6 in a 1/2 game, or they post a fixed charge per half hour. Some private games take a percentage with no cap. Taking 10% of every big pot removes so many chips that even a skilled player can end up losing over time.',
          'If a dispute or a possible angle shoot happens at a cardroom table, do not argue with the other player or the dealer. Protect your cards, stay calm and ask: “Could we call the floor, please?” The floor supervisor is there to give a neutral ruling.',
        ],
        bullets: [
          'A fair rake is posted clearly and capped.',
          'Warning signs: no cap, surprise extra charges, or nobody will tell you the fee. You can politely decline to play.',
          'Asking for the floor is normal procedure, not rude.',
        ],
      },
    ],
    keyTakeaways: [
      'At showdown, keep your cards for every pot you can contest. For a single pot, never throw your cards away until an opponent actually shows a better hand or the pot is pushed to you.',
      'When chip movements or words are unclear, wait for the dealer to confirm the action before reacting.',
      'Ask how the house fee works before playing in a private game, and calmly ask for the floor in any dispute.',
    ],
    mythBuster: {
      myth: 'Asking for the floor at a poker table makes you look difficult.',
      truth: 'Experienced players and dealers expect it. A calm request for the floor settles unclear situations quickly and fairly.',
    },
    beginnerTrap:
      'Throwing away two pair because an opponent sighed, “Sorry, I have a straight,” before showing a single card. Wait until you see the cards.',
    proTip:
      'Whenever you do not understand an opponent’s chip movement or mumbled words, look at the dealer and ask, “What is the action to me?”',
    lingoSlugs: ['angle-shoot', 'calling-floor', 'rake', 'big-chips-in-front', 'cards-speak'],
    quickCheck: {
      prompt: "Two players disagree about whether a raise counts. What should you do while the dealer sorts it out?",
      options: [
        "Push all the chips into the pot.",
        "Pause and let the dealer or floor make the ruling.",
        "Announce your next bet out of turn.",
        "Take back the other player's chips.",
      ],
      answerIndex: 1,
      feedback: "Leaving the cards and chips in place helps the dealer reconstruct the action.",
    },
  },

  'keep-the-game-moving': {
    phaseNumber: 2,
    headline: 'Keep the Game Moving',
    summary:
      'Follow the action while others decide, keep your phone away during a hand and give everyone time to learn.',
    workedExample:
      'A new player asks the price of a call. Give the dealer time to answer and avoid offering strategy while the hand is live.',
    durationMin: 4,
    sections: [
      {
        heading: 'Be kind to every player',
        paragraphs: [
          'Players have a saying: “Don’t tap the glass.” Tapping on an aquarium scares the fish, and lecturing a casual player scares them away from the game. Never criticize, tease or coach another player at the table, especially right after they get lucky and beat you.',
          'Poker should be fun for everyone. If a casual player makes a loose call and hits a lucky river card, smile, say “nice hand” and move on. Scolding them makes the whole table unpleasant and may drive them out of the game.',
        ],
        bullets: [
          'After losing a tough pot, say “nice hand” and move on.',
          'Never give unrequested strategy lessons, such as “Why did you call with that?”',
          'Friendly, welcoming players enjoy their sessions more and are welcome back at any table.',
        ],
      },
      {
        heading: 'Pace, phones and tipping',
        paragraphs: [
          'Three everyday habits make dealers and other players glad to see you sit down:',
        ],
        bullets: [
          'Pace: watch the action before it reaches you, so an easy fold takes a second rather than fifteen. Save long thinking for genuinely hard decisions.',
          'Phones: quick use between hands is usually fine, but never hold up the game looking at a screen, never take calls at the table, and put your phone down while you are in a hand. Some rooms ban phone use during hands entirely.',
          'Tipping the dealer: in many US cardrooms it is customary for the winner of a pot to tip the dealer, often one small chip such as a 1, and sometimes a little more after a large pot. Many players skip the tip on very small pots. Customs differ between countries and rooms, and tipping is always your choice.',
        ],
      },
    ],
    keyTakeaways: [
      '“Don’t tap the glass”: never lecture, tease or coach other players at the table.',
      'Follow the action so easy folds are quick, and keep your phone away while you are in a hand.',
      'In many US cardrooms, winners customarily tip the dealer a small chip. Customs vary, and tipping is your choice.',
    ],
    mythBuster: {
      myth: 'Scolding beginners when they make “bad calls” gives you an edge.',
      truth: 'Scolding casual players drives away the friendly, relaxed atmosphere that makes poker enjoyable for everyone. Calm good manners serve you better.',
    },
    beginnerTrap:
      'Scrolling on your phone with earbuds in, missing your turn and asking “How much is it to me?” every hand.',
    proTip:
      'Learn your dealer’s name, keep your chips tidy and say “nice hand” sincerely when an opponent wins.',
    lingoSlugs: ['dont-tap-the-glass', 'fish', 'bad-beat', 'tilt'],
    quickCheck: {
      prompt: "Another player asks how much it costs to call. How can you help the hand run smoothly?",
      options: [
        "Tell the player whether their hand should call.",
        "Reveal your cards to speed things up.",
        "Wait while the dealer confirms the price.",
        "Reach into the pot and count it yourself.",
      ],
      answerIndex: 2,
      feedback: "Everyone can hear the dealer's count, and the player can make their own decision.",
    },
  },

  'take-your-seat-online': {
    phaseNumber: 2,
    headline: 'Take Your Seat Online',
    summary:
      'Look for the turn indicator and the amount to call before pressing an action. Use the time bank when you need a little longer to decide.',
    workedExample:
      'The online table highlights your seat and shows “Call 4.” Read the amount and confirm it is your turn before selecting a button.',
    durationMin: 4,
    sections: [
      {
        heading: 'Good habits at an online table',
        paragraphs: [
          'Online, your seat lights up and a timer starts when it is your turn. The buttons name each choice with its amount, such as “Fold,” “Call 4” or “Raise to 12,” so read the amount before you tap. Online tables also deal far more hands per hour than live ones, so small habits matter. Club Arena tables work this way, with play credits.',
        ],
        bullets: [
          'Automatic blinds: if the table offers an option to post blinds automatically, turn it on so nobody waits for you each round.',
          'Time bank: many tables give you extra time for hard decisions, called a time bank. Save it for genuinely tough spots, and do not let the clock run down on easy folds.',
          'Chat: one player to a hand applies in chat too. Never type what you folded while a hand is being played, and never insult other players.',
          'Fair play: one person per seat, no outside help during a hand and no teaming up with other players.',
        ],
      },
      {
        heading: 'Use advance-action buttons carefully',
        paragraphs: [
          'Many online tables let you choose an action before your turn, such as “Check/Fold.” Using it on a hand you would fold anyway keeps the game moving. Avoid “Call Any,” though: it can commit your entire stack if the amount to call equals or exceeds what you have left.',
        ],
        bullets: [
          'If you plan to fold to any bet, “Check/Fold” keeps a free check available. Choose “Fold” only if you already face a bet and want to fold.',
          'Risky shortcut: avoid “Call Any” and “Raise Any.” Read the actual bet when your turn comes.',
          'Look for display settings that help, such as a deck with a different color for each suit, if the site offers one.',
        ],
      },
    ],
    keyTakeaways: [
      'Read the turn indicator and the amount before pressing a button.',
      'Save your time bank for genuinely hard decisions, and never type about live hands in chat.',
      'Use advance “Fold” only if you intend to fold regardless of the action. “Call Any” can call off your whole stack.',
    ],
    mythBuster: {
      myth: 'Letting the clock run down on every decision online makes you look clever.',
      truth: 'Stalling on easy decisions just frustrates the table and slows the game. In private clubs, it can get you warned or removed.',
    },
    beginnerTrap:
      'Clicking “Call Any” while distracted, then watching it call an unexpected all-in for your whole stack with a weak hand.',
    proTip:
      'Treat your Club Arena seat with the same care as a live seat. Good online habits carry straight over to a real table.',
    lingoSlugs: ['time-bank', 'play-credit', 'one-player-to-a-hand', 'dont-tap-the-glass'],
    quickCheck: {
      prompt: "Your online seat is highlighted and the button says “Call 4.” What would tapping it do?",
      options: [
        "Put 4 more chips in to match the bet.",
        "Raise the price by 4.",
        "Pass without adding chips.",
        "Fold and keep all 4 chips.",
      ],
      answerIndex: 0,
      feedback: "Read both the action and its amount. A call matches the outstanding bet.",
    },
  },

  // ─── COURSE 2.4: YOUR FIRST LIVE GAME ───────────────────────────────────
  'before-your-first-visit': {
    phaseNumber: 2,
    headline: 'Before Your First Visit',
    summary:
      'Check the game, blinds, allowed buy-in and waiting list before you travel. Ask the room what you will need to take a seat.',
    workedExample:
      'Before leaving home, find out what game is running and whether there is a waiting list. Ask the room how it handles arrival and check-in.',
    durationMin: 6,
    sections: [
      {
        heading: 'Your pre-visit checklist',
        paragraphs: [
          'Course 2.4 takes you through your first visit to a cardroom, step by step. Suppose a room lists a 1/2 No-Limit Hold’em game. Before you travel, find out the minimum and maximum buy-in, whether a seat is open and, if the game is full, how its waiting list works.',
        ],
        bullets: [
          'Games and stakes: look for the smallest No-Limit Hold’em game, often 1/2 or 1/3, and check that it is actually running.',
          'Buy-in: check the minimum and whether there is a maximum. A 1/2 table might allow 100 to 300. Decide in advance how much you will bring.',
          'Waiting list: when a game is full, the room keeps a list of names, often shown on a screen. The staff member who runs it is often called the brush, and the desk is the brush desk. Many rooms let you join by phone or app before you arrive.',
          'Check in on arrival: even if you joined the list remotely, go to the desk as soon as you arrive so they know you are there. Names of players who have not checked in can be skipped.',
          'Must-move tables: some busy rooms start new players at a second table of the same game and move them to the main table as seats open.',
        ],
      },
      {
        heading: 'Make sure the table is playing Hold’em',
        paragraphs: [
          'Many cardrooms run Pot-Limit Omaha next to No-Limit Hold’em, often at similar stakes, so a sign reading “1/2” does not tell you the game. Read the game sign on the table, or ask the desk, before you sit down.',
          'In Omaha you get four private cards instead of two, and your five-card hand must use exactly two of your private cards and exactly three shared cards. In Hold’em you can use any five of your seven cards. In pot-limit, you may open for up to the pot. Facing a bet, first count your call into the pot. That new pot size is the most you may raise above the call, if you have enough chips.',
          'The two-card rule catches Hold’em players out. Suppose you hold A♠ K♣ Q♦ J♦ and the board is 9♠ 7♠ 5♠ 2♠ 4♣. In Hold’em, your A♠ with four board spades would be an ace-high flush. In Omaha it is not a flush at all: you may use only three board cards, so you would need two spades of your own. Your best hand is ace-king high.',
        ],
        bullets: [
          'No-Limit Hold’em: two private cards, and you may use any five of your seven cards.',
          'Pot-Limit Omaha: four private cards, and you must use exactly two of them with exactly three shared cards.',
          'If you are not sure which game a table is playing, ask before you sit.',
        ],
        cards: {
          hero: ['As', 'Kc', 'Qd', 'Jd'],
          board: ['9s', '7s', '5s', '2s', '4c'],
          caption: 'An Omaha hand: four private cards instead of two. Many Hold’em players would call this a flush for you. The next pages show why it is not.',
        },
      },
      {
        heading: 'What to bring and what it costs',
        paragraphs: [
          'Besides your buy-in, expect two costs. The room takes rake, which you met in Course 2.1. In many rooms nothing is taken when a hand ends before the flop, and the fee comes out of larger pots, up to the posted cap. Some rooms charge for time instead. In many US rooms, winners also tip the dealer, as described in “Keep the Game Moving.” Both come out of your chips, so include them in your budget.',
        ],
        bullets: [
          'Age and photo ID: real-money poker is for adults only. Being 18 does not qualify you at a room that requires you to be 21. Check the local law and the room’s own age requirement before visiting. Rooms usually ask for photo ID at entry and when you buy or cash chips.',
          'A light jacket: cardrooms are often kept cool.',
          'A set amount you can comfortably afford to treat as entertainment. Never bring money you need for rent or bills.',
          'Questions: it is fine to tell the desk, “This is my first time here. Where do I get chips?” Staff are used to helping newcomers.',
        ],
      },
    ],
    keyTakeaways: [
      'Check the game, blinds, minimum and maximum buy-in and waiting list before you travel, and check in at the desk when you arrive.',
      'Make sure the table is spreading Hold’em. In Pot-Limit Omaha you must use exactly two of your four private cards and exactly three shared cards.',
      'Budget for rake and customary tips as well as your buy-in.',
    ],
    mythBuster: {
      myth: 'Asking the desk “Where do I buy chips?” will make everyone look down on you.',
      truth: 'Every room does things a little differently, whether at a cashier window, from a chip runner or at the table. Experienced players ask the same question in every new room.',
    },
    beginnerTrap:
      'Joining a waiting list by app, walking into the room, sitting down in the lounge without checking in and then wondering why your name disappeared from the list.',
    proTip:
      'For your first visit, pick a quiet afternoon or early evening. Lists are shorter and the pace is easier to follow than late on a Friday night.',
    actionLinks: [
      {
        label: 'Find Live Poker Rooms & Waitlists Near You',
        href: '/hub/poker-near-me/lobby',
      },
    ],
    lingoSlugs: ['waitlist', 'must-move-table', 'cash-game', 'buy-in', 'rake'],
    quickCheck: {
      prompt: "Before traveling to a cardroom, what should you check?",
      options: [
        "Which games are running and how the waiting list works.",
        "The cards you will be dealt.",
        "Who will win the next hand.",
        "The chip colors at every other room.",
      ],
      answerIndex: 0,
      feedback: "A quick check with the room helps you choose a game and know how to take a seat.",
    },
  },

  'join-a-live-table': {
    phaseNumber: 2,
    headline: 'Join a Live Table',
    summary:
      'Check in at the desk, take the seat you are given and buy chips. Then ask the dealer whether to post a blind now or wait for the big blind.',
    workedExample:
      'The floor shows you an empty seat. Ask the dealer whether you can wait for the big blind before posting chips for your first hand.',
    durationMin: 5,
    sections: [
      {
        heading: 'Getting chips and taking your seat',
        paragraphs: [
          'When the desk calls your name and sends you to a seat, you buy chips in one of three ways, depending on the room: at the cashier window (the cage), from a staff member who brings chips to the table (a chip runner), or from the dealer between hands.',
          'Your buy-in must be between the posted minimum and maximum. Many players buy in for about 100 big blinds, which is 200 at 1/2, when that fits their budget. Hand over money only between hands, never while a pot is being played.',
          'Remember table stakes from Phase 1: only the chips in front of you when a hand begins can be played in that hand. You cannot add money from your pocket during a hand. Between hands you can add more chips, up to the maximum, but in most rooms you cannot take chips off the table while you keep playing.',
        ],
        bullets: [
          'Stay within the posted minimum and maximum buy-in.',
          'Hand money to the dealer or chip runner only between hands.',
          'If your chips are on the way from a runner, some rooms let your cash play in the meantime. Ask the dealer before your first hand.',
          'Stack your chips so the highest-value ones are easy to see.',
        ],
      },
      {
        heading: 'Post now or wait for the big blind',
        paragraphs: [
          'In most cash games, a new player either posts a blind to receive cards right away or waits until the big blind reaches their seat. The dealer may ask, “Do you want to post, or wait for the big blind?”',
          'Posting now costs one big blind that you would not otherwise pay, and your normal blinds still come around later. Waiting costs nothing; you simply sit out a few hands. Most beginners should wait: you save the extra blind and get a few hands to watch the table.',
          'Rooms differ. Some deal new players in without posting, and if your seat is between the button and the small blind, most rooms make you wait until the button has passed you. Ask the dealer what applies.',
        ],
        bullets: [
          'Waiting for the big blind is free. Posting now costs an extra big blind.',
          'Use the hands you sit out to notice who plays many hands and who plays few.',
          'Seated between the button and the small blind? Expect to wait until the button passes.',
        ],
      },
    ],
    keyTakeaways: [
      'Buy chips between hands at the cage, from a chip runner or from the dealer, within the posted minimum and maximum buy-in.',
      'Only chips on the table play: you cannot add money during a hand.',
      'Waiting for the big blind is usually the cheapest way to start. Ask the dealer about the room’s rule.',
    ],
    mythBuster: {
      myth: 'Posting a blind right away costs nothing extra and gets you into the action sooner.',
      truth: 'Posting now costs one extra big blind, and your regular blinds still come around. Waiting a few hands costs nothing.',
    },
    beginnerTrap:
      'Sitting down flustered, posting an extra blind straight away and getting into a big pot before you have checked the chip values or watched the other players.',
    proTip:
      'While you wait for your first big blind, breathe, stack your chips into neat columns and notice which players enter the most pots.',
    actionLinks: [
      {
        label: 'Explore Listed Poker Rooms & Running Games',
        href: '/hub/poker-near-me/lobby',
      },
    ],
    lingoSlugs: ['buy-in', 'big-blind', 'small-blind', 'dealer-button', 'big-chips-in-front'],
    quickCheck: {
      prompt: "You have just taken an empty seat at a live cash table. What should you ask before entering your first hand?",
      options: [
        "Whether joining gives you the button.",
        "Whether to post a blind now or wait for the big blind.",
        "Whether you can play the current hand after seeing the flop.",
        "Whether the last player's chips are yours.",
      ],
      answerIndex: 1,
      feedback: "Posting and waiting rules can vary. The dealer can tell you when you may enter.",
    },
  },

  'stack-and-count-chips': {
    phaseNumber: 2,
    headline: 'Stack and Count Chips',
    summary:
      'Keep matching chips together and larger denominations in view. A counted stack of twenty gives you a quick way to value the next stack.',
    workedExample:
      'You have twenty chips worth 5 and a single chip worth 25. Keep the larger chip visible. Your stack totals 125.',
    durationMin: 5,
    sections: [
      {
        heading: 'Neat stacks make counting easy',
        paragraphs: [
          'As you saw in Phase 1, players stack chips in columns of 20. A full column of red 5s is worth 100, half a column (10 chips) is 50, and five chips are 25. Neat columns let you know your stack at a glance.',
        ],
        bullets: [
          'Keep full columns at exactly 20 chips: a column of 1s is 20, a column of 5s is 100 and a column of 25s is 500.',
          'Keep your highest-value chips, such as green 25s and black 100s, in front where everyone can see them.',
          'Keep a few loose small chips to one side for blinds, tips and small bets, so you do not have to break up full columns.',
        ],
        chips: [
          { denomination: 100, count: 1, label: 'Front: one black 100' },
          { denomination: 25, count: 4, label: 'Front: four green 25s (100)' },
          { denomination: 5, count: 20, label: 'Back: one column of red 5s (100). Total 300' },
        ],
      },
      {
        heading: 'Keep track of the pot',
        paragraphs: [
          'Online, the screen shows the pot. At a live table you keep track yourself. Do not try to count the pile in the middle. Add up each betting round as it closes.',
          'Example at 1/2: the cutoff raises to 10, the button calls, the small blind folds and the big blind calls. The pot is 10 from each of those three players plus the small blind’s 1 chip: 31. On the flop the big blind checks, the cutoff bets 15, the button calls and the big blind folds, adding 30. That makes 61 going to the turn. At the table, being close is enough.',
        ],
        bullets: [
          'Track the pot by adding each round: before the flop, then flop bets, then turn bets.',
          'In no-limit games, many rooms will not count the pot for you, but you can ask the dealer to spread the chips so you can see them.',
          'In pot-limit games, such as Pot-Limit Omaha, the dealer will tell you the pot size, because it sets the largest bet allowed.',
        ],
      },
      {
        heading: 'Coloring up and cashing out',
        paragraphs: [
          'If your stack fills up with small chips, ask the dealer between hands to “color up,” which means swapping them for fewer larger chips of the same total value.',
          'When you are ready to leave a cash game, finish the hand, then take all your chips with you. Many rooms give you a plastic rack to carry them. Exchange them for cash at the cage. Tournament chips are different: they have no cash value, and any prize follows the tournament’s payout list.',
        ],
        bullets: [
          'Color up between hands when your stack gets cluttered.',
          'To cash out, leave after a hand ends, rack all your chips and take them to the cage.',
          'Tournament chips cannot be cashed in.',
        ],
      },
    ],
    keyTakeaways: [
      'Stack chips in columns of 20 and keep the highest-value chips visible in front.',
      'Track the pot round by round instead of guessing from the pile in the middle.',
      'To leave a cash game, rack up all your chips after a hand and cash them at the cage.',
    ],
    mythBuster: {
      myth: 'In live No-Limit Hold’em, the dealer will always tell you exactly how much is in the pot.',
      truth: 'In many no-limit rooms the dealer will not count the pot, though you can ask to see the chips spread out. Tracking the pot is your job. Pot-limit games are different, because the pot sets the largest bet.',
    },
    beginnerTrap:
      'Losing track of the pot and betting 10 into a 120 pot on the turn, a bet smaller than a tenth of the pot.',
    proTip:
      'Practice saying the running pot size to yourself while you watch or play. After a couple of sessions it becomes automatic.',
    lingoSlugs: ['color-up', 'big-chips-in-front', 'cash-game', 'table-balancing'],
    quickCheck: {
      prompt: "You have twenty chips worth 5 each and one chip worth 25. What is your total?",
      options: [
        "100.",
        "105.",
        "125.",
        "525.",
      ],
      answerIndex: 2,
      feedback: "Twenty times five is 100. The extra 25 makes 125.",
    },
  },

  'optional-rules': {
    phaseNumber: 2,
    headline: 'Ask About Optional Rules',
    summary:
      'Some tables offer an extra blind, a second board or a special pot. Ask the dealer how it works and whether you have a choice before the deal.',
    workedExample:
      'A player asks to run it twice. Ask the dealer what that means for this pot and who needs to agree before making a decision.',
    durationMin: 5,
    sections: [
      {
        heading: 'Straddles and chopping the blinds',
        paragraphs: [
          'Straddle: as you learned in Course 2.1, a player (usually under the gun, or the button in some rooms) may post an extra blind, usually twice the big blind, before the cards are dealt. A 1/2 game then has blinds of 1, 2 and 4 for that hand, and the straddler acts last before the flop. Check the table rules. Some games require a straddle, but this table makes it optional. As a beginner, it is fine to decline: it puts chips in before you see your cards, and it makes the hand bigger compared with your stack: 200 chips is 100 big blinds of 2 but only 50 straddles of 4.',
          'Chopping the blinds: when everyone folds to the small blind, the small blind and big blind may agree to “chop,” meaning both take their blinds back and the next hand starts, so neither pays rake on a tiny pot. Be consistent: either always chop or never chop. Agreeing with a weak hand and refusing when you look down at pocket aces is poor etiquette.',
        ],
        bullets: [
          'A straddle is an extra blind. At this table you can decline it.',
          'Chopping: the two blinds take their chips back when everyone else folds. Choose one policy and stick to it.',
        ],
      },
      {
        heading: 'Running it twice and bomb pots',
        paragraphs: [
          'Running it twice: when two players are all in before the river in a cash game, many rooms let them agree to deal the remaining cards twice. Each run awards half the pot. It does not change who is favored or how much each player wins on average over many hands. It only makes a single result less all-or-nothing.',
          'Bomb pot: some tables occasionally play a hand where every player puts in a set amount, such as 5 big blinds, there is no betting before the flop, and everyone sees the flop. Some bomb pots deal two boards and split the pot between them, so a hand that wins only one board wins only half. With so many players in, one pair is rarely strong enough to play a big pot. Ask whether you may sit one out.',
        ],
        bullets: [
          'Running it twice: same pot, divided between two runs. Your average result stays the same and the swings get smaller.',
          'Bomb pots: everyone sees the flop, so it takes a strong hand to play a big pot.',
        ],
      },
    ],
    keyTakeaways: [
      'In a game with a voluntary straddle, posting it is optional, and it is fine to decline while you learn.',
      'When chopping the blinds, be consistent: always chop or never chop.',
      'Running it twice splits the same pot across two runs. In a Hold’em bomb pot all participants see the flop. One pair is vulnerable against a large field.',
    ],
    mythBuster: {
      myth: 'Running it twice helps the player who is behind and hurts the player who is ahead.',
      truth: 'With no extra fees, running it twice gives each player the same average share of the pot as running it once. It only reduces the swings.',
    },
    beginnerTrap:
      'Putting your whole stack in with top pair in an eight-player bomb pot. Seven opponents hold 14 hidden cards, and one of them often has two pair, a set or a straight.',
    proTip:
      'Soon after you sit down, ask your neighbor during a quiet moment, “Do people usually chop the blinds here?” One friendly question avoids an awkward surprise.',
    lingoSlugs: ['straddle', 'chop-the-blinds', 'run-it-twice', 'bomb-pot', 'bad-beat-jackpot'],
    quickCheck: {
      prompt: "Someone asks to run it twice. You have never heard that expression. What should you do?",
      options: [
        "Ask the dealer how the pot and remaining cards would be handled.",
        "Assume you must put in your bet twice.",
        "Assume the first board will be thrown away.",
        "Agree before asking who needs to consent.",
      ],
      answerIndex: 0,
      feedback: "The room's rules and the players involved determine whether multiple runouts are available.",
    },
  },

  'rehearse-first-session': {
    phaseNumber: 2,
    headline: 'Rehearse Your First Session',
    summary:
      'Practice finding your seat, posting a blind and taking a turn with play credits. Concentrate on one action at a time.',
    workedExample:
      'In a practice hand, find your private cards, the button and the amount to call before deciding. Review strategy after the hand.',
    durationMin: 5,
    sections: [
      {
        heading: 'Find your seat and the button',
        paragraphs: [
          'Picture a six-player table. Your two cards are in front of you. The dealer button sits one seat to your right, so you are the small blind.',
          'Before choosing an action, find the button and the player whose turn it is. At a live table, the dealer can tell you who is up.',
        ],
        bullets: [
          'Identify your own two cards.',
          'Find the button to work out where you act in the hand.',
        ],
      },
      {
        heading: 'Read the price before acting',
        paragraphs: [
          'You posted 1 chip as the small blind. The big blind is 2 chips and the button raises to 6. When your turn arrives, a call costs 5 more, because your posted chip counts.',
          'Try saying the action and amount out loud. You can fold and add nothing, call 5 more, or raise to at least 10.',
        ],
        bullets: [
          'The price of a call is the current bet minus what you have already put in on this round.',
          'If the amount is unclear, ask before acting.',
        ],
      },
      {
        heading: 'Your first-visit checklist',
        paragraphs: [
          'Run through Phase 2 in the order you will meet it at a real cardroom. Rehearse each step at a play-credit table first, so it feels familiar on the day.',
        ],
        bullets: [
          'Before you go, check the local law and the room’s minimum age. If either requires 21, being 18 is insufficient. Bring photo ID. Confirm the game is No-Limit Hold’em and check the blinds, buy-in limits and waiting list.',
          'Arrive: check in at the desk, buy chips and wait for the big blind.',
          'Each turn: wait for your turn, say your action and amount, then move your chips in one motion.',
          'Each hand: keep a chip on your cards, and at showdown table both cards and let them speak.',
          'All session: no talk about live hands, no lectures, and ask for the floor if anything is unclear.',
          'Leaving: rack your chips after a hand and cash them at the cage.',
        ],
      },
    ],
    keyTakeaways: [
      'Find your cards, the dealer button and the player whose turn it is.',
      'Check how much you have already put in before paying for a call.',
      'Rehearse the whole visit in order, from checking in to cashing out. Next, Phase 3 turns to strategy: which hands to play and how to work out the price of a call.',
    ],
    mythBuster: {
      myth: 'Facing a raise to 6 always costs 6 more to call.',
      truth: 'Live blinds and bets already made on this street count toward the call.',
    },
    beginnerTrap:
      'Acting while the player ahead of you is still deciding can give away information.',
    proTip:
      'Say the price to yourself before acting. In this example, six minus one leaves five more to call.',
    lingoSlugs: ['play-credit', 'six-max', 'time-bank', 'waitlist', 'verbal-is-binding'],
    quickCheck: {
      prompt: "You sit down at a practice table for the first time. What should you identify before tapping an action?",
      options: [
        "Your cards, whose turn it is, and the price to call.",
        "Only the color of your stack.",
        "Only the size of the biggest stack.",
        "Who won the previous hand.",
      ],
      answerIndex: 0,
      feedback: "Start by reading the current hand. The dealer button and highlighted seat help you follow the action.",
    },
  },
});
