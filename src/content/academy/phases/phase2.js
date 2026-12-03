/**
 * ZERO-TO-HERO POKER ACADEMY - PHASE 2 LESSONS (LINGO, RULES & ETIQUETTE)
 * ═══════════════════════════════════════════════════════════════════════════
 * All 20 lessons (lesson-2-1-1 through lesson-2-4-5) covering Courses 2.1–2.4.
 * Plain JS, NO JSX - safe to import from Next.js pages, API routes, and Node.
 *
 * Smarter.Poker is play-credit only with no real-money gambling.
 * ═══════════════════════════════════════════════════════════════════════════
 */

export const PHASE_2_LESSONS = Object.freeze({
  // ─── COURSE 2.1: COMPLETE POKER LINGO & TABLE VOCABULARY ────────────────
  'lesson-2-1-1': {
    id: 'lesson-2-1-1',
    phaseNumber: 2,
    headline: 'Read a Hand Name',
    summary:
      'AK means ace and king. Add a small s for two cards of the same suit, or an o for different suits. AA means two aces.',
    workedExample:
      'KQs means king and queen of the same suit. KQo means king and queen of different suits. In both cases the ranks are king and queen.',
    durationMin: 4,
    sections: [
      {
        heading: 'Decoding Starting Hand Shorthand In 30 Seconds',
        paragraphs: [
          'Rather than writing out "Queen of Spades and Jack of Diamonds", players write rank-first shorthand with higher rank always listed first. A lowercase "s" at the end means Suited (same suit); a lowercase "o" means Offsuit (different suits). Pocket pairs never carry "s" or "o" because two cards of the same rank cannot share a suit in a single deck.',
          'Ten is ALWAYS written as "T" (never "10"), so King-Ten suited is "KTs" and Ace-Ten offsuit is "ATo". Notice how cleanly that reads on charts and in hand logs.',
        ],
        bullets: [
          'AKs = Ace-King Suited (4 possible combos: A♠K♠, A♥K♥, A♦K♦, A♣K♣).',
          'QJo = Queen-Jack Offsuit (12 possible combos - three times more common than QJs!).',
          'JJ / 88 / 22 = Pocket Pairs (6 possible combos each; sometimes called "Jacks", "Snowmen", or "Ducks").',
          'Broadways = Cards ranked Ten through Ace (T, J, Q, K, A) - e.g., KQs is a "suited Broadway".',
          'Suited Connectors & Gappers = Consecutive or near-consecutive same-suit hands like 87s (connector) or T8s (one-gapper).',
        ],
        cards: {
          hero: ['As', 'Ks'],
          board: ['Qs', '7s', '2s', '9d', '4c'],
          caption: 'AKs (Ace-King Suited) flops the Nut Flush ("The Nuts") on Q♠ 7♠ 2♠ - unbeatable on the flop!',
        },
      },
      {
        heading: 'The Nuts, Sets, Overpairs & Classic Table Nicknames',
        paragraphs: [
          'You will also hear players summarize postflop strength in two words. "The Nuts" means the absolute unbeatable best hand possible on that board. "TPTK" means Top Pair Top Kicker (like A-Q on Q-8-3). An "Overpair" is a pocket pair higher than every board card (like Q-Q on J-7-2).',
          'Fun classic nicknames appear casually in live rooms too: Pocket Aces ("Bullets" or "Rockets"), Pocket Kings ("Cowboys"), Pocket Queens ("Ladies"), Ace-King ("Big Slick"), and 7-2 offsuit ("The Hammer" - the worst starting hand in Holdem).',
        ],
        bullets: [
          'The Nuts = Best possible 5-card hand on the current board (unbeatable right now).',
          'Set = Pocket pair hitting 1 matching card on the board; Trips = 1 hole card matching a pair already on the board.',
          'TPTK = Top Pair Top Kicker; Overpair = Pocket pair strictly higher than the highest board card.',
        ],
      },
    ],
    keyTakeaways: [
      'Always write higher rank first, use "T" for Ten, "s" for suited (4 combos), and "o" for offsuit (12 combos).',
      'Pocket pairs (AA-22) have 6 combos and never take an "s" or "o".',
      '"Broadways" means T-A cards, and "The Nuts" means the single strongest possible hand on the board.',
    ],
    mythBuster: {
      myth: 'Writing "AK" without an "s" or "o" means Ace-King offsuit.',
      truth: 'Bare "AK" refers to ALL 16 combinations of Ace-King combined (4 suited AKs + 12 offsuit AKo). Specify AKs or AKo when precision matters.',
    },
    beginnerTrap:
      'Mixing up "Nut Flush" with "Any Flush" - holding 9♠ 8♠ on K♠ 6♠ 2♠ is a Flush, NOT the nuts (anyone with A♠ x♠ crushes you!).',
    proTip:
      'Start logging interesting hands in shorthand right away (e.g., "BTN open QJs 2.5BB, BB call") - it makes reviewing hands in Smarter.Poker effortless.',
    lingoSlugs: ['suited', 'offsuit', 'pocket-pair', 'broadway', 'the-nuts', 'combo'],
    quickCheck: {
      prompt: 'How many specific two-card combinations ("combos") exist for QJo (Queen-Jack offsuit) versus QJs (Queen-Jack suited)?',
      options: [
        '4 combos of QJo and 12 combos of QJs',
        '6 combos of each',
        '12 combos of QJo and 4 combos of QJs',
      ],
      answerIndex: 2,
      feedback: 'Every non-pair hand has 4 suited combos (one per suit) and 12 offsuit combos (4 × 3 mismatched suits), while pocket pairs have 6 combos.',
    },
  },

  'lesson-2-1-2': {
    id: 'lesson-2-1-2',
    phaseNumber: 2,
    headline: 'Name the First Bets',
    summary:
      'A player who matches the big blind before anyone raises is limping. The first player to raise opens the betting for a higher price.',
    workedExample:
      'The big blind is 2 chips. One player puts in 2, then another raises to 8. The first player limped, and the second player raised.',
    durationMin: 4,
    sections: [
      {
        heading: 'Why The First Re-Raise Is Called A "3-Bet"',
        paragraphs: [
          'New players constantly wonder: "Why did someone call the second raise a 3-Bet?" Once you count the Big Blind as Bet #1, the entire numbering system makes 100% logical sense!',
        ],
        bullets: [
          'Bet #1 (The Big Blind): Forced initial bet before cards are dealt.',
          'Limp: Merely calling 1 BB preflop instead of raising - usually a passive leak when first to enter.',
          'Open / RFI (Raise First In - Bet #2): The first voluntary raise preflop when nobody has entered yet.',
          'Iso-Raise (Isolation Raise): Raising over one or more limpers to knock out extra players and play heads-up in position.',
          '3-Bet (Bet #3): Re-raising an Open Raise preflop (e.g., CO opens to 3 BB → BTN 3-bets to 9 BB).',
          '4-Bet (Bet #4): Re-raising a 3-Bet preflop - signals extreme strength (or a bold high-level bluff).',
        ],
        tableHighlight: {
          seats: ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
          active: ['CO', 'BTN', 'BB'],
          note: 'BB = Bet #1 → CO Open (RFI) = Bet #2 → BTN Re-Raise = 3-Bet!',
        },
      },
      {
        heading: 'Cold-Calls, Squeezes & Live Straddles',
        paragraphs: [
          'Three more phrases pop up constantly at both live and online tables:',
        ],
        bullets: [
          'Cold Call: Calling a raise (or 3-bet) without having already invested voluntary chips on that street.',
          'Squeeze: Making a large 3-bet after an Opener has ALREADY been called by one or more players (e.g., HJ opens, CO calls, BTN squeezes big to scoop all the dead money!).',
          'Straddle: An optional live cash-game blind bet (typically 2× BB) placed BEFORE cards are dealt - usually by UTG - that effectively doubles the stakes for that hand and gives the straddler last preflop action.',
        ],
      },
    ],
    keyTakeaways: [
      'Preflop bet numbering counts the Big Blind as Bet #1, Open/RFI as Bet #2, re-raise as 3-Bet, and re-re-raise as 4-Bet.',
      'Limping is calling 1 BB; Iso-raising attacks limpers; Squeezing attacks an opener plus callers.',
      'A live Straddle is an optional 2× BB blind bet posted before cards are dealt.',
    ],
    mythBuster: {
      myth: 'A "3-Bet" means betting 3× the Big Blind (like raising to 6 chips in a 1/2 game).',
      truth: 'A 3-Bet has NOTHING to do with the number 3× - it simply means the THIRD bet of the betting round (Big Blind = 1st, Open Raise = 2nd, Re-Raise = 3rd).',
    },
    beginnerTrap:
      'Confusing "3-betting" with "opening to 3 BB" when talking at a live table or reading strategy charts - an open raise to 3 BB is an RFI (2-bet), NOT a 3-bet.',
    proTip:
      'Listen closely whenever you hear someone say "I squeezed from the Big Blind" - you now know immediately there was an opener, at least one caller, and a big re-raise over both!',
    lingoSlugs: ['limp', 'rfi', '3-bet', '4-bet', 'squeeze', 'isolation-raise', 'straddle'],
    quickCheck: {
      prompt: 'In a 1/2 game, Hijack opens to 6, Cutoff calls 6, and Button raises to 24. What is Button\'s action called?',
      options: [
        'An Open-Limp',
        'A Squeeze (a 3-bet made over an opener plus at least one caller)',
        'A 4-Bet',
      ],
      answerIndex: 1,
      feedback: 'Raising over an initial opener plus one or more callers is a classic Squeeze (a type of preflop 3-bet).',
    },
  },

  'lesson-2-1-3': {
    id: 'lesson-2-1-3',
    phaseNumber: 2,
    headline: 'Name the Bets After the Flop',
    summary:
      'A player who raised before the flop can bet again on the flop. That second bet is called a continuation bet, often shortened to c-bet.',
    workedExample:
      'You raised before the flop. The big blind called and now checks. If you bet this flop, that bet is a continuation bet.',
    durationMin: 4,
    sections: [
      {
        heading: 'Who Leads The Story On The Flop?',
        paragraphs: [
          'Every postflop hand begins with one crucial question: who held the "betting lead" (was the last raiser) preflop? That relationship defines the three big flop verbs:',
        ],
        bullets: [
          'C-Bet (Continuation Bet): The preflop raiser bets the flop after the caller checks to them - continuing their preflop story.',
          'Check-Raise: The out-of-position player checks first, invites the opponent to bet, and then raises back on that exact same street.',
          'Donk Bet: The preflop CALLER breaks standard flow by leading out with a bet out of position directly INTO the preflop raiser before they can c-bet!',
        ],
      },
      {
        heading: 'Multi-Street Tactics: Float, Probe & Barrels',
        paragraphs: [
          'When action advances to the Turn and River, three more everyday terms describe how players keep pressure on or seize initiative:',
        ],
        bullets: [
          'Float: Calling a flop c-bet (usually In Position) with a modest or drawing hand specifically planning to bet and win the pot on the turn if the opponent checks.',
          'Probe Bet: Betting the turn (or river) out of position AFTER the preflop aggressor skipped their c-bet and checked back the previous street.',
          'Barrel (Double Barrel / Triple Barrel): Firing consecutive bets across multiple streets - Flop + Turn = Double Barrel; Flop + Turn + River = Triple Barrel.',
        ],
      },
    ],
    keyTakeaways: [
      'C-Bet = preflop aggressor bets the flop; Donk Bet = preflop caller leads into the aggressor OOP.',
      'Check-Raise = check first, then raise an opponent\'s bet on the same street.',
      'Float = call flop IP to steal turn; Probe = bet OOP after opponent checked back; Barrel = bet consecutive streets.',
    ],
    mythBuster: {
      myth: 'A "Donk Bet" is always a bad mistake made only by weak players.',
      truth: 'While beginners often misuse random small donk bets, modern solvers actually use targeted donk bets on low connected flops (like 6-5-4) that strongly favor the Big Blind\'s range!',
    },
    beginnerTrap:
      'Firing a mindless "Triple Barrel" bluff with zero equity just because you raised preflop - each barrel needs a clear reason (value or credible bluff/semi-bluff).',
    proTip:
      'When an out-of-position opponent suddenly Donk Bets small into your preflop raise, pause and think: at low stakes it is frequently a medium pair trying to "see where they are at" or a cheap draw setting its own price.',
    lingoSlugs: ['c-bet', 'check-raise', 'donk-bet', 'float', 'probe-bet', 'barrel'],
    quickCheck: {
      prompt: 'You call a Button raise from the Big Blind. On the flop, you check, Button checks back, and then YOU bet the Turn first. What is your Turn bet called?',
      options: [
        'A Float',
        'A Probe Bet',
        'A C-Bet',
      ],
      answerIndex: 1,
      feedback: 'Betting Out Of Position on the turn after the preflop aggressor checked back the flop is called a Probe Bet.',
    },
  },

  'lesson-2-1-4': {
    id: 'lesson-2-1-4',
    phaseNumber: 2,
    headline: 'Describe the Board',
    summary:
      'The board is the set of shared cards. A flop with three different suits is called rainbow. Connected ranks or matching suits create more chances to make a straight or flush.',
    workedExample:
      'Look at a flop with a king of hearts, a seven of clubs and a two of spades. Three different suits make a rainbow flop.',
    durationMin: 4,
    sections: [
      {
        heading: 'Describing Any Board Texture In Two Words',
        paragraphs: [
          'Before choosing a bet size or deciding whether to call, winning players instantly classify the community cards by suits and connectedness:',
        ],
        bullets: [
          'Rainbow Board: Three different suits on the flop (e.g., K♠ 7♦ 2♣) - zero immediate flush draws possible.',
          'Two-Tone Board: Two cards of one suit + one odd suit (e.g., J♥ T♥ 8♣) - flush draws are live!',
          'Monotone Board: All three flop cards share ONE suit (e.g., Q♠ 8♠ 3♠) - made flushes already exist.',
          'Dry / Static Board: Uncoordinated rainbow flop with wide gaps (K♠ 7♦ 2♣) - very few draws; hand strengths rarely change.',
          'Wet / Dynamic Board: Tightly connected two-tone flop (J♥ T♥ 8♣) - tons of straight and flush draws; equities shift violently on turn/river.',
          'Brick (Blank) vs. Scare Card: A low offsuit off-radar card (like 2♦) that changes nothing is a Brick; a card completing flushes/straights or pairing the board is a Scare Card.',
        ],
        cards: {
          hero: ['Kh', 'Kd'],
          board: ['Js', 'Ts', '8c', '2d', 'Qh'],
          caption: 'J♠ T♠ 8♣ is a classic Wet Two-Tone Flop; 2♦ turn is a Brick; Q♥ river is a major Scare Card (4-to-a-straight)!',
        },
      },
      {
        heading: 'Cooler vs. Bad Beat - Knowing The Difference Protects Your Mindset',
        paragraphs: [
          'Two outcome words get confused nonstop, yet separating them helps keep you tilt-free:',
        ],
        bullets: [
          'Cooler: Two huge hands collide unavoidably - like Pocket Kings running into Pocket Aces preflop, or Middle Set running into Top Set. Neither player played badly; the deck simply stacked both players.',
          'Bad Beat: You get your chips in as a massive statistical FAVORITE (say 80%-95% to win), and your opponent spikes one of their few miracle outs on the turn or river ("suckout").',
        ],
      },
    ],
    keyTakeaways: [
      'Rainbow = 3 suits, Two-Tone = 2 of one suit, Monotone = all 3 same suit.',
      'Dry/Static boards have few draws (K-7-2r); Wet/Dynamic boards are packed with draws (J-T-8 two-tone).',
      'A Cooler is an unavoidable monster-vs-monster collision; a Bad Beat is losing when you got it in as a big statistical favorite.',
    ],
    mythBuster: {
      myth: 'Every painful pot you lose is a "bad beat".',
      truth: 'Getting stacked with Pocket Kings against Pocket Aces preflop is a Cooler (you were actually an 82% underdog from the start!), whereas losing with Aces against Kings when a King hits the river is a true Bad Beat.',
    },
    beginnerTrap:
      'Treating a wet J♥ T♥ 8♣ board the exact same way as a dry K♠ 7♦ 2♣ board - slow-playing one pair on wet boards lets draws realize free equity and beat you.',
    proTip:
      'Say two texture words silently the moment every flop lands - e.g., "Dry Rainbow" or "Wet Two-Tone" - to prime your postflop plan instantly.',
    lingoSlugs: ['rainbow-board', 'two-tone-board', 'monotone-board', 'wet-board', 'dry-board', 'brick', 'cooler', 'bad-beat'],
    quickCheck: {
      prompt: 'Which flop is a classic "Dry Rainbow" board?',
      options: [
        'J♥ T♥ 9♣',
        'Q♠ 8♠ 4♠',
        'K♠ 7♦ 2♣',
      ],
      answerIndex: 2,
      feedback: 'K♠ 7♦ 2♣ has three completely different suits (Rainbow) and wide gaps between ranks with no straight or flush draws (Dry).',
    },
  },

  'lesson-2-1-5': {
    id: 'lesson-2-1-5',
    phaseNumber: 2,
    headline: 'Understand Table Talk',
    summary:
      'Some words describe people and others describe the room. A tight player chooses few hands. The muck is the pile of discarded cards.',
    workedExample:
      'A player says “into the muck.” They mean the pile of discarded cards. Once you fold into that pile, the dealer can move your cards away.',
    durationMin: 4,
    sections: [
      {
        heading: 'The Five Classic Player Types You Will Meet Everywhere',
        paragraphs: [
          'Watch any opponent for just two orbits and you can spot their style by two clues: how MANY hands they enter (Tight vs. Loose) and whether they prefer Calling or Betting/Raising (Passive vs. Aggressive).',
        ],
        bullets: [
          'Nit (Ultra-Tight): Plays almost nothing and only puts serious chips in with top monsters. Exploit: steal their blinds and snap-fold when they raise big.',
          'TAG (Tight-Aggressive): Selective starting hands played with crisp bets and raises - the classic winning baseline you are building in this Academy!',
          'LAG (Loose-Aggressive): Enters many pots and applies relentless pressure; skilled LAGs are tough, reckless ones are Maniacs.',
          'Calling Station (Loose-Passive): Calls almost every bet with weak pairs and draws, rarely folds, rarely raises. Exploit: ZERO bluffs, pure relentless value betting!',
          'Maniac (Hyper Loose-Aggressive): Bets and raises wildly with nearly anything. Exploit: tighten up, trap strong hands, and call down lighter.',
        ],
      },
      {
        heading: 'Essential Room & Hand-Review Terms',
        paragraphs: [
          'Round out Course 2.1 with four everyday terms you will hear in every live room and Smarter.Poker study forum:',
        ],
        bullets: [
          'Hero & Villain: Neutral hand-review shorthand - "Hero" is ALWAYS you, "Villain" is your opponent (nothing personal!).',
          'Muck: Both the pile of folded cards near the dealer AND the act of folding/surrendering your hand face-down at showdown.',
          'Rake: The small capped commission a cardroom collects from pots (or via timed seat charge) to cover dealers and operations.',
          'VPIP (Voluntarily Put Chips In Pot): Percentage of hands a player voluntarily calls or raises preflop - TAG is about 18%-25%, Calling Station is often 45%+.',
        ],
      },
    ],
    keyTakeaways: [
      'TAG (Tight-Aggressive) is the rock-solid winning foundation; Calling Stations call too much; Nits fold too much.',
      'Never bluff a Calling Station - value bet them relentlessly instead.',
      'Hero = you, Villain = opponent, Muck = folded discard pile, Rake = house room fee.',
    ],
    mythBuster: {
      myth: 'Calling someone a "Villain" in a hand history means they were rude or cheated.',
      truth: '"Hero" and "Villain" are completely neutral poker analysis labels simply distinguishing your perspective from your opponent\'s.',
    },
    beginnerTrap:
      'Trying fancy three-street bluffs against a Calling Station who refuses to fold bottom pair - adjust to the player sitting in front of you!',
    proTip:
      'Assign every seat at your table a simple mental tag after 15 minutes (Nit, TAG, LAG, Station, or Maniac) - it makes every later river decision twice as easy.',
    lingoSlugs: ['nit', 'tag', 'lag', 'calling-station', 'maniac', 'hero', 'villain', 'rake', 'muck'],
    quickCheck: {
      prompt: 'An opponent enters 60% of pots, calls flop and turn bets with bottom pair, and almost never raises. What player type are they?',
      options: [
        'Calling Station (Loose-Passive)',
        'TAG (Tight-Aggressive)',
        'Nit (Ultra-Tight)',
      ],
      answerIndex: 0,
      feedback: 'Playing lots of hands passively (calling repeatedly, rarely raising or folding) is the textbook Calling Station - beat them with pure value betting and zero bluffs.',
    },
  },

  // ─── COURSE 2.2: OFFICIAL LIVE RULES (TDA & HOUSE LAWS) ─────────────────
  'lesson-2-2-1': {
    id: 'lesson-2-2-1',
    phaseNumber: 2,
    headline: 'Call With One Chip',
    summary:
      'In a live game, silently putting out one oversized chip when facing a bet usually means a call. To raise, say “raise” before moving the chip.',
    workedExample:
      'You face a bet of 5 chips. You silently put out a single 25-chip piece. In most live rooms that is a call, and the dealer returns 20 in change.',
    durationMin: 4,
    sections: [
      {
        heading: 'The #1 Live Rule That Trips Up New Players',
        paragraphs: [
          'Picture this classic first-time casino scene: You are in a 1/2 game, someone bets 10 chips on the flop, you hold Pocket Aces, and you silently toss a single green 25-chip across the line expecting to raise to 25.',
          'Immediately the dealer announces: "Call!" Your jaw drops - "Wait, I threw in 25!" Too late. Under the universal One-Chip (Oversized Chip) Rule enforced by the Tournament Directors Association (TDA) and nearly every casino worldwide, ANY single chip placed silently while facing a bet (including facing the Big Blind preflop!) is strictly a CALL, and the dealer gives you 15 chips in change.',
        ],
        bullets: [
          'Facing a bet of 10 → Toss one silent 25-chip = CALL 10 (dealer returns 15 change).',
          'Preflop at 1/2 (facing the 2 BB) → Toss one silent 5-chip or 25-chip = CALL 2 (a limp!), NOT a raise!',
          'HOW TO RAISE WITH ONE BIG CHIP: Announce "Raise to 25" CLEARLY BEFORE the chip leaves your hand!',
          'Exception (Opening Bet): If NOBODY has bet yet on a postflop street (action checked to you), tossing a single 25-chip silently IS a Bet of 25 because there is no prior bet to call.',
        ],
        chips: [
          { denomination: 25, count: 1, label: '1 Silent Green (25) facing a 10 bet = CALL 10!' },
        ],
      },
      {
        heading: 'What About Two Or More Chips?',
        paragraphs: [
          'What if you face a 10-chip bet and silently push forward TWO red 5-chips and one green 25-chip (total 35)? Because you used MULTIPLE chips, the One-Chip Rule no longer applies - as long as removing the smallest chip still leaves enough to cover the call, pushing multiple chips over 50% of a min-raise triggers a raise ruling.',
          'Better yet: NEVER force the dealer to guess! Speak your exact action ("Call" or "Raise to 25") first every single time.',
        ],
        bullets: [
          'Single silent chip facing ANY bet or blind = CALL.',
          'Single silent chip when NO bet exists yet postflop = BET of that chip\'s value.',
          'Golden Habit: Say "Raise to [total]" BEFORE your chip touches the felt.',
        ],
      },
    ],
    keyTakeaways: [
      'Facing any bet (or preflop Big Blind), tossing ONE single chip silently is ALWAYS a Call - never a Raise.',
      'To raise using one oversized chip, verbally declare "Raise to [amount]" BEFORE moving the chip.',
      'When no bet exists yet on a postflop street, a single silent chip IS a bet of that chip\'s full value.',
    ],
    mythBuster: {
      myth: 'If you silently toss a 100-chip over a 5-chip bet, the huge size makes it obvious you meant to raise.',
      truth: 'Chip size makes zero difference - under TDA and casino rules, even tossing a single 500-chip silently facing a 5-chip bet is strictly ruled a Call of 5.',
    },
    beginnerTrap:
      'Trying to open-raise preflop to 5 chips in a 1/2 game by silently sliding one single red 5-chip forward - the dealer will rule it a 2-chip limp and hand you 3 chips back!',
    proTip:
      'Use the One-Chip Rule intentionally to look smooth when you DO want to call: silently drop one single 25-chip facing a 15 bet, and the dealer will neatly make change without a word needed.',
    lingoSlugs: ['one-chip-rule', 'verbal-is-binding', 'big-blind', 'limp'],
    quickCheck: {
      prompt: 'In a 1/3 live cash game, UTG folds and you are Hijack holding Pocket Kings. You silently toss a single Green (25) chip across the line. What is the official ruling?',
      options: [
        'Raise to 25.',
        'String bet penalty.',
        'Call of 3 (a limp) - a single silent oversized chip facing the Big Blind is always a Call.',
      ],
      answerIndex: 2,
      feedback: 'Preflop, the Big Blind IS a live bet! Tossing one single oversized chip silently without announcing "Raise" is strictly ruled a Call of 3.',
    },
  },

  'lesson-2-2-2': {
    id: 'lesson-2-2-2',
    phaseNumber: 2,
    headline: 'Make Your Bet in One Motion',
    summary:
      'Say the amount before you move any chips. Reaching back for more can make an intended raise count as only a call.',
    workedExample:
      'You want to bet 12. Say “twelve” once, then count out the chips. That communicates the whole bet before your hands move.',
    durationMin: 4,
    sections: [
      {
        heading: 'What A String Bet Is - And Why Casinos Ban It',
        paragraphs: [
          'In classic Hollywood movies, a hero dramatically says "I see your 50... and I raise you 100!" while pushing chips forward in two separate trips. Do that in a real poker room and the dealer will instantly halt your second stack and rule ONLY A CALL!',
          'Why? Because reaching forward once, watching your opponent\'s face flinch or smile, and THEN deciding whether to reach back for more chips would be an unfair information-gathering trick. Casino law shuts that down cleanly with the One-Motion Rule.',
        ],
        bullets: [
          'Illegal String Bet: Pushing 10 chips forward, pausing or reaching back to your stack, and bringing out 20 more chips without a prior verbal declaration.',
          'Illegal Hollywood Phrase: Saying "I call your 10 and raise 20" - the moment "I call" leaves your mouth, your action is locked as a CALL!',
          'Legal Method #1 (Best!): Speak FIRST - say "Raise to 30" clearly, and THEN you may take two or three calm trips to count out the 30 chips cleanly.',
          'Legal Method #2: Pre-cut all 30 chips behind your cards first, then slide ALL 30 chips forward together in ONE single uninterrupted forward motion.',
        ],
      },
      {
        heading: 'The "Splash-Free" One-Motion Release',
        paragraphs: [
          'When using Method #2 (one motion without speaking), pick up the exact total stack in one hand, move smoothly across the betting line, and set the stack cleanly down in front of you - do NOT drop chips one by one like bread crumbs along the way ("carousel betting"), which many rooms rule as a string bet after the first chips hit the felt!',
        ],
        bullets: [
          'Verbal-First beats every possible chip-handling mistake.',
          'Never utter the word "Call" if you intend to raise.',
          'Say the TOTAL amount ("Raise to 35"), not the increment ("Raise 25 more"), to avoid confusion.',
        ],
      },
    ],
    keyTakeaways: [
      'A String Bet is making multiple silent trips to your chip stack - it is illegal and gets rolled back to a Call.',
      'Never say "I see your bet and raise you" - saying "call" or "see" locks your action as a Call.',
      'Say "Raise to [TOTAL]" clearly BEFORE touching chips, OR move every chip in one single forward motion.',
    ],
    mythBuster: {
      myth: 'Saying "I call your 10 and raise you 20" is classy old-school poker etiquette.',
      truth: 'That phrase is purely a movie invention! In real poker rooms, the very first binding word ("call") ends your turn immediately - your raise will be disallowed.',
    },
    beginnerTrap:
      'Grabbing a fistful of chips, dropping 10 on the felt, and then going back for 15 more while silent - the dealer must push the second grab back and rule a Call.',
    proTip:
      'Make "Verbal First, Chips Second" your automatic routine on every single raise for your first 10 live sessions - you will literally never commit a string bet or one-chip mistake.',
    lingoSlugs: ['string-bet', 'verbal-is-binding', 'one-chip-rule', 'splashing-the-pot'],
    quickCheck: {
      prompt: 'Facing a 10-chip bet, you want to raise to 35 total. Which move is 100% immune to a String Bet ruling?',
      options: [
        'Push 10 chips forward silently, pause, then reach back and push 25 more.',
        'Say "I call your 10 and raise 25."',
        'Say "Raise to 35" clearly before touching your chips, then count out 35 neatly in one or two trips.',
      ],
      answerIndex: 2,
      feedback: 'Declaring "Raise to 35" verbally first locks in your exact total and lets you count out the chips cleanly without any string-bet risk.',
    },
  },

  'lesson-2-2-3': {
    id: 'lesson-2-2-3',
    phaseNumber: 2,
    headline: 'Say Exactly What You Mean',
    summary:
      'Your words can commit you to an action. Wait for your turn, then say a clear action such as “call” or “raise to twenty.”',
    workedExample:
      'The action reaches you. You say “call,” then notice the bet is larger than you thought. Your words can bind you, so ask the amount first.',
    durationMin: 4,
    sections: [
      {
        heading: 'Verbal Declarations Are Law When In Turn',
        paragraphs: [
          'Whenever it is officially your turn to act, your spoken voice is your strongest legal signature at the table. Say "Call", "Check", "Fold", "Bet 20", "Raise to 50", or "All-In", and that action is locked in immediately - you cannot take it back even if you realize one second later that you misread the board!',
          'Avoid casual joking phrases when action is on you! Never joke "I fold" or "I\'m all-in!" while thinking - dealers and floor supervisors take in-turn verbal statements literally to protect against angle-shooting.',
        ],
        bullets: [
          'Clear in-turn verbal declarations are ALWAYS binding immediately.',
          'Never say "Fold", "Call", "Check", or "All-In" as a joke while holding live cards.',
          'Always state the TOTAL wager ("Raise to 45"), not an ambiguous number ("45 more?" vs. "45 total?").',
          'If you verbally say "Raise" with no number, you MUST at least make a legal minimum raise.',
        ],
      },
      {
        heading: 'The Betting Line & Forward Motion Rules',
        paragraphs: [
          'Most modern poker tables have a printed oval line around the inner felt called the "Betting Line". Some cardrooms enforce a strict Betting Line rule (chips crossing the line are committed), while other rooms enforce a "Forward Motion" rule (even if there is no printed line, deliberately pushing chips forward toward the pot commits them).',
          'Protect yourself under BOTH house styles with one effortless habit: keep your hands and chip-shuffling well BEHIND your cards while thinking, and only move chips forward once your decision is 100% final.',
        ],
        bullets: [
          'Ask the dealer if unsure whether the room uses a strict Betting Line or Forward Motion.',
          'Never "pump-fake" chips toward the center to see how an opponent reacts - that is an unethical angle-shoot and can lock your chips into the pot!',
          'If a verbal declaration and a silent chip motion contradict each other, the clear in-turn verbal statement normally governs.',
        ],
      },
    ],
    keyTakeaways: [
      'When it is your turn, spoken actions ("Fold", "Call", "Raise to X", "All-In") are immediately binding.',
      'Never joke using action words while it is your turn to act.',
      'Keep your hands behind your cards while deciding; move chips past the betting line only once committed.',
    ],
    mythBuster: {
      myth: 'You can change your mind after saying "Call" as long as you have not pushed your chips in yet.',
      truth: 'Verbal is binding the instant the word leaves your mouth in turn - once you say "Call", you owe the calling chips.',
    },
    beginnerTrap:
      'Saying "Raise 20" when facing a 15 bet - does that mean raise TO 20 (illegal, below min-raise of 30) or raise BY 20 (to 35 total)? Always include the word "TO": "Raise TO 35."',
    proTip:
      'When tapping the felt to Check, tap clearly twice with two fingers - never casually drum your fingers on the table while thinking, or the dealer may reasonably rule it a Check!',
    lingoSlugs: ['verbal-is-binding', 'angle-shoot', 'min-raise', 'calling-floor'],
    quickCheck: {
      prompt: 'Action is on you facing a 20-chip river bet. While holding your cards, you joke "Fine, I call!" before realizing your opponent made a flush. What happens?',
      options: [
        'The hand is declared a misdeal.',
        'Your verbal "Call" in turn is legally binding - you must put in the 20 chips.',
        'Because you did not touch your chips yet, you can still fold.',
      ],
      answerIndex: 1,
      feedback: 'Verbal is binding when in turn! Never utter action words ("call", "fold", "check", "all-in") jokingly while your hand is live.',
    },
  },

  'lesson-2-2-4': {
    id: 'lesson-2-2-4',
    phaseNumber: 2,
    headline: 'Protect Your Cards',
    summary:
      'Keep your cards in front of your seat and visible to the dealer. Wait your turn so the players ahead can make their decisions first.',
    workedExample:
      'The player ahead of you is still counting chips. Keep your cards in front of you, wait, then act after their decision.',
    durationMin: 4,
    sections: [
      {
        heading: 'Acting Out Of Turn (And Why It Backfires)',
        paragraphs: [
          'Suppose UTG is still thinking, and you get impatient in Hijack and fold early - or worse, announce "Raise to 15!" out of turn. Acting out of turn leaks free information to the players still ahead of you and disrupts table flow.',
          'Under official TDA rules, if you act out of turn and the skipped player(s) ahead of you do NOT change the action (for example, they simply check or call), your out-of-turn action STANDS as binding! Only if an earlier player bets or raises (changing the action) are you freed to reconsider - and if you folded out of turn, your cards stay dead either way.',
        ],
        bullets: [
          'Never fold, check, call, or bet until the player immediately to your right has completed their turn.',
          'If action ahead of you does NOT change, your out-of-turn bet/call/check typically stays binding.',
          'An out-of-turn fold is almost always permanently dead - you cannot snatch your cards back.',
        ],
      },
      {
        heading: 'Protecting Your Hand & The Unforgiving Dead Muck',
        paragraphs: [
          'You - and ONLY you - are responsible for protecting your two live hole cards at a live poker table. Dealers move fast, especially around Seats 1 and 9 right beside the chip tray. If you leave your cards sitting unguarded near the betting line and the dealer accidentally sweeps them into the muck pile (or another player throws their folded cards directly on top of yours), your hand is almost always ruled DEAD with ZERO refund of the chips you already bet!',
          'The 1-second cure: place ONE single chip (or a small lucky coin/card protector) right on top of your two hole cards the instant you decide to play a hand.',
        ],
        bullets: [
          'Put a chip or card protector on top of your cards every single time you stay in a pot.',
          'Never release your cards face-down at showdown until the dealer actually pushes the pot to a confirmed better tabled hand.',
          'If your cards hit the muck pile and cannot be 100% unambiguously identified, they are permanently dead - even if you held a Royal Flush!',
        ],
      },
    ],
    keyTakeaways: [
      'Track the action clockwise and never act before the player on your right finishes.',
      'Place a single chip on top of your hole cards every hand so a dealer or neighbor never sweeps them into the muck.',
      'Cards that hit the muck unidentifiably are permanently dead - protect your hand until the pot is awarded.',
    ],
    mythBuster: {
      myth: 'If the dealer accidentally sweeps up my unprotected live cards into the muck, the Floor will recreate my hand or refund my bets.',
      truth: 'Every cardroom rulebook states clearly: protecting your own hand is the player\'s sole responsibility. Once mucked and mixed, the hand is dead and your chips stay in the pot.',
    },
    beginnerTrap:
      'Sitting in Seat 1 or Seat 9 next to the dealer with cards pushed way out near the center line - a quick sweep between streets can grab your live hand in half a second!',
    proTip:
      'Lift only the corners of your cards close to the felt with both hands cupped gently around them, then immediately rest a single 1-chip right on top whenever you enter the pot.',
    lingoSlugs: ['acting-out-of-turn', 'protecting-your-hand', 'muck', 'calling-floor'],
    quickCheck: {
      prompt: 'You are in Seat 1 right next to the dealer with Pocket Aces. You leave your cards unguarded near the betting line, look at your phone, and the dealer accidentally sweeps them deep into the discard pile. What is the standard ruling?',
      options: [
        'Your hand is dead - players are strictly responsible for protecting their own cards.',
        'The Floor must dig through the muck and let you pick your two Aces back out.',
        'Every chip you put in the pot is refunded to you.',
      ],
      answerIndex: 0,
      feedback: 'Protecting your own hand is every player\'s responsibility. Keeping a single chip on top of your hole cards prevents this heartbreak 100% of the time.',
    },
  },

  'lesson-2-2-5': {
    id: 'lesson-2-2-5',
    phaseNumber: 2,
    headline: 'Show a Hand for the Pot',
    summary:
      'At showdown, place both private cards face up if you want to claim the pot. The dealer reads the cards and compares the best five.',
    workedExample:
      'At showdown you think you have a pair but have actually made a straight. If you table both cards properly, the cards determine the winner.',
    durationMin: 5,
    sections: [
      {
        heading: 'Official Showdown Order & "Cards Speak"',
        paragraphs: [
          'River betting finishes - who flips their cards over first? Two clean rules cover every possible showdown:',
          '1. If there was a bet or raise on the River: the LAST AGGRESSOR (the player who made the final river bet or raise) MUST show first! The caller may then either table a winning hand or quietly muck unseen.',
          '2. If the River checked all the way through (no river bet): action reverts to postflop order - the FIRST active player clockwise to the LEFT of the Dealer Button shows first (SB → BB → UTG → ... → BTN).',
          'And once BOTH of your cards are placed face-up flat on the felt ("tabled"), the golden rule of **Cards Speak** takes over: even if you misread your own hand and say "I only have Ace-high" while accidentally tabling a hidden straight, the dealer reads the true 5-card board value and awards you the pot! (Note: you MUST table BOTH cards face-up - showing only 1 card cannot win a pot.)',
        ],
        bullets: [
          'River bet called → Last river bettor/raiser shows first.',
          'River checked through → First live seat clockwise from the Dealer Button shows first.',
          'Cards Speak: The dealer awards the pot to the best tabled 5-card hand regardless of verbal mis-announcements.',
          'Show BOTH cards flat on the felt to win a showdown - never flip just one card.',
        ],
        cards: {
          hero: ['7s', '6s'],
          board: ['9d', '8c', '5h', 'Kd', '2s'],
          caption: 'Cards Speak! Even if a rookie says "just 9-high" when tabling 7♠ 6♠ on 9-8-5-K-2, the dealer spots the 9-high Straight and pushes Hero the pot.',
        },
      },
      {
        heading: 'Show One, Show All & Big Chips In Front',
        paragraphs: [
          'Two more house laws keep games 100% fair and transparent:',
          '**Show One, Show All**: If you reveal your hole cards (folded or winning) to even ONE single neighbor or spectator at the table, any player at the table has the right to ask the dealer to turn them face-up for EVERYONE. Never flash cards privately to a friend!',
          '**Big Chips In Front**: Your highest-denomination chips (like Black 100s or Green 25s) MUST sit clearly visible at the front or on top of your stack - never buried behind tall towers of red 5s where an opponent might think you are short-stacked.',
        ],
        bullets: [
          'Show One, Show All: Keep your cards strictly private or show the entire table - never show just one seat.',
          'Big Chips In Front: Place largest denominations in front or on top of your stack at all times.',
          'Pro etiquette: When you know you hold a strong hand at showdown, just flip it promptly - showdown staring contests waste everyone\'s time.',
        ],
        chips: [
          { denomination: 100, count: 2, label: 'FRONT: Black (100) - Clearly Visible!' },
          { denomination: 25, count: 4, label: 'MIDDLE: Green (25)' },
          { denomination: 5, count: 20, label: 'BACK: Red (5) Barrel' },
        ],
      },
    ],
    keyTakeaways: [
      'Showdown order: Last river aggressor shows first; if river checked through, first seat left of the Button shows first.',
      'Cards Speak: Always table BOTH cards face-up flat on the felt - never muck until you are 100% certain you lost.',
      'Show One, Show All bans private card peeks; Big Chips In Front requires high-value chips to stay visible.',
    ],
    mythBuster: {
      myth: 'If you mis-announce your hand at showdown (saying "One Pair" when you actually have a Flush), your hand is disqualified.',
      truth: 'Cards Speak! As long as both hole cards are tabled face-up, the true 5-card value on the felt always wins (though deliberately lying to trick someone into mucking is an unethical angle-shoot).',
    },
    beginnerTrap:
      'Mucking a winning hand at showdown because your opponent verbally claimed "Flush!" without actually turning their cards face-up - wait to SEE both cards tabled first!',
    proTip:
      'When in ANY doubt at showdown, simply turn BOTH hole cards face-up flat on the felt and let the dealer read the board - Cards Speak will save you pots every single year.',
    lingoSlugs: ['showdown', 'cards-speak', 'show-one-show-all', 'big-chips-in-front'],
    quickCheck: {
      prompt: 'Cutoff bets the turn, Button calls. On the river, BOTH Cutoff and Button check. Who is officially required to show first at showdown?',
      options: [
        'Whoever has the bigger chip stack.',
        'Cutoff - because the river checked through, action reverts to the first active player left of the Button.',
        'Button - because Button called the turn.',
      ],
      answerIndex: 1,
      feedback: 'When there is NO bet on the river, showdown order starts with the first live player clockwise from the Button (Cutoff acts before Button).',
    },
  },

  // ─── COURSE 2.3: UNWRITTEN ETIQUETTE & ANGLE-SHOOT PROTECTION ───────────
  'lesson-2-3-1': {
    id: 'lesson-2-3-1',
    phaseNumber: 2,
    headline: 'Let Each Player Decide',
    summary:
      'During a hand, keep advice and information about folded cards to yourself. Other players still have decisions to make.',
    workedExample:
      'You folded a seven. The next shared card is another seven. Keep that information to yourself until all players have finished the hand.',
    durationMin: 4,
    sections: [
      {
        heading: 'What "One Player To A Hand" Protects',
        paragraphs: [
          'Poker is an individual game of incomplete information. Suppose you folded A♠ 9♣ preflop, two players are still battling in a huge pot, and the flop lands 9♥ 9♦ 2♠. You blurt out "Ugh, I folded a Nine!!"',
          'In one careless second, you just ruined the hand for BOTH remaining players! Now both players know for a fact the fourth Nine is dead in the muck, completely distorting bluffing and calling odds. That is why every cardroom enforces **One Player To A Hand** strictly.',
        ],
        bullets: [
          'NEVER mention cards you folded while a hand is still in progress (even in a multiway pot where you are out).',
          'NEVER groan, slam the table, or point at the flop when you "would have flopped a full house."',
          'NEVER give advice to a friend or neighbor during a live hand - and never ask a friend for advice!',
          'Even if two players are all-in, stay quiet about hand readings until both players\' cards are actually tabled.',
        ],
      },
      {
        heading: 'Heads-Up Table Talk vs. Multiway Silence',
        paragraphs: [
          'Notice one subtle nuance: when a pot is strictly **heads-up** (only two players left in the hand), most cash-game rooms allow those two players to chat lightly with each other (as long as nobody breaks house speech rules). The moment THREE OR MORE players are still in the pot (multiway), NOBODY - not even active players - should discuss the possible contents of hands or tell another player to call or fold!',
        ],
        bullets: [
          'Folded players: 100% silent about the hand until the dealer pushes the pot.',
          'Multiway live pots: Zero strategy talk or revealing holdings until showdown.',
          'Spectators ("railbirds"): May watch silently from behind the rail - never advise a seated player.',
        ],
      },
    ],
    keyTakeaways: [
      'One Player To A Hand forbids coaching, advising, or discussing live hands while action is underway.',
      'Never reveal folded cards or react emotionally to a board after you fold - it leaks unfair card-removal info.',
      'Wait until the pot has been awarded and pushed before telling your neighbor what you folded (or better yet, keep it to yourself!).',
    ],
    mythBuster: {
      myth: 'Telling the table "I folded a King!" after the flop is harmless friendly banter.',
      truth: 'Announcing a folded card directly changes exact mathematical probabilities for active players and is a direct violation of One Player To A Hand (and can earn a penalty in tournaments!).',
    },
    beginnerTrap:
      'Bringing a friend to watch your first live session and whispering "Should I call?" - the Floor can actually declare your hand DEAD for violating One Player To A Hand!',
    proTip:
      'Train a calm deadpan reaction whenever you fold preflop - treat every folded hand as erased from existence so you never leak reactions or tilt over "what would have hit."',
    lingoSlugs: ['one-player-to-a-hand', 'show-one-show-all', 'muck', 'calling-floor'],
    quickCheck: {
      prompt: 'You fold J♣ 4♠ preflop. Two other players see a flop of J♠ J♦ 4♥ and start betting big. What should you do?',
      options: [
        'Stay completely silent with a neutral face until the entire hand finishes.',
        'Whisper to your neighbor what you folded while showing them your discarded cards.',
        'Laugh and say "Whoa, I folded Jack-Four!"',
      ],
      answerIndex: 0,
      feedback: 'One Player To A Hand requires complete silence from folded players so zero card-removal information leaks into an active pot.',
    },
  },

  'lesson-2-3-2': {
    id: 'lesson-2-3-2',
    phaseNumber: 2,
    headline: 'Move Chips and Cards Clearly',
    summary:
      'Place your bet in front of you so the dealer can count it. At showdown, show a winning hand promptly when it is your turn.',
    workedExample:
      'You want to call a bet of 10. Put the chips in one stack in front of you so everyone can see the count before the dealer gathers them.',
    durationMin: 4,
    sections: [
      {
        heading: 'Sin #1: Slowrolling (The Cardinal Etiquette Sin)',
        paragraphs: [
          'A **Slowroll** is deliberately stalling, sighing, or pretending you have a hard decision when you actually hold an unbeatable hand (the nuts) - either before calling an opponent\'s river all-in or before flipping over your winning hand at showdown after your opponent already showed a strong losing hand.',
          'Slowrolling humiliates another human being for sport and destroys the fun atmosphere of the room. If you genuinely need 5 seconds to double-check whether your flush beats a paired board, that is fine - just NEVER fake agony when you know you have the winner. Snap-call and table both cards promptly!',
        ],
        bullets: [
          'Holding the nuts facing an all-in? Call immediately and turn both cards over cleanly.',
          'Opponent turns over Two Pair and you hold a Straight? Flip your Straight right away - zero theatrical pausing.',
        ],
      },
      {
        heading: 'Sin #2: Splashing The Pot & Sin #3: Rabbit Hunting',
        paragraphs: [
          '**Splashing The Pot**: Never throw your chips straight into the middle pile of pot chips! When chips scatter into the pot, neither the dealer nor the next player can tell whether you put in 20 or 25. Always set your chips neatly right in front of your own cards - the dealer will sweep them into the pot once the street finishes.',
          '**Rabbit Hunting**: Asking the dealer "Hey, what would the river have been?" after everyone folds is called Rabbit Hunting. Most casinos ban it outright because it slows down hands per hour and messes up deck order. Even in home games, skip it - seeing a card that "would have saved you" only triggers pointless frustration.',
        ],
        bullets: [
          'Keep bets stacked neatly in front of YOUR seat so the dealer can verify the exact count.',
          'Never ask the dealer to flip undealt cards ("rabbit hunt") after a hand ends early.',
          'Tip: Moving chips cleanly and accepting folded pots gracefully instantly earns dealers\' and regulars\' respect.',
        ],
      },
    ],
    keyTakeaways: [
      'Never slowroll - call promptly and table obvious winning hands immediately at showdown.',
      'Never splash the pot - stack bets neatly in front of your own cards for the dealer to count.',
      'Never rabbit hunt - move smoothly to the next deal instead of asking what would have come.',
    ],
    mythBuster: {
      myth: 'Tossing chips straight into the center pile looks cool and helps the dealer save time.',
      truth: 'Splashing the pot actually SLOWS the game down because the dealer has to stop, separate chips, and recount the entire pot to confirm you matched the bet.',
    },
    beginnerTrap:
      'Taking 20 seconds to "double check" a Royal Flush or Ace-high Flush when an opponent jams all-in on an unpaired board - opponents will read it as a brutal slowroll.',
    proTip:
      'At showdown, flip your cards face-up cleanly right next to your chips with a friendly nod - fast, gracious winners are welcome at every single table on Earth.',
    lingoSlugs: ['slowroll', 'splashing-the-pot', 'rabbit-hunting', 'showdown'],
    quickCheck: {
      prompt: 'Why do poker dealers and players dislike "splashing the pot"?',
      options: [
        'It makes the cards wear out faster.',
        'Tossing chips directly into the central pile hides the exact amount you wagered and forces delays to verify the bet.',
        'It breaks the One-Chip Rule automatically.',
      ],
      answerIndex: 1,
      feedback: 'Placing bets neatly in front of your seat allows the dealer and all opponents to verify the exact wager instantly before chips enter the central pot.',
    },
  },

  'lesson-2-3-3': {
    id: 'lesson-2-3-3',
    phaseNumber: 2,
    headline: 'Ask for a Ruling',
    summary:
      'If an action is unclear, keep your cards safe and pause. Ask the dealer to explain, or request a floor supervisor for a ruling.',
    workedExample:
      'An opponent moves chips forward and pulls some back. Keep your own cards and chips still while the dealer confirms the action.',
    durationMin: 5,
    sections: [
      {
        heading: 'The 5 Classic Live Angle-Shoots (And Your Instant Defense)',
        paragraphs: [
          'An **Angle-Shoot** is an unethical trick designed to bend gray areas of the rules to steal pots from newer players. Know these five classic angles and you become 100% angle-proof on Day 1:',
        ],
        bullets: [
          '1. The Fake Showdown Callout: Opponent says "I have a Flush!" or "You\'re good" without showing their cards, hoping YOU toss your winning hand into the muck. DEFENSE: NEVER release your cards until the opponent ACTUALLY tables a better hand OR the dealer pushes you the pot!',
          '2. The Pump-Fake Forward Motion: Opponent pushes a tall stack halfway toward the line to watch you flinch, then pulls it back. DEFENSE: Freeze completely and wait for the dealer to rule whether it is a binding bet!',
          '3. Hidden Big Chips: Opponent hides black 100-chips behind stacks of red 5s so you underestimate their stack before calling all-in. DEFENSE: Always ask the dealer "Can I get a rough count / see their big chips?" before committing.',
          '4. The Silent One-Chip Trap: Opponent silently drops a big chip hoping you fold thinking it is a raise. DEFENSE: Always wait for the dealer to announce "Call" or "Raise" before acting!',
          '5. Out-Of-Turn Pressure: Opponent acts early to rush you. DEFENSE: Slow down, look at the dealer, and take your full rightful turn.',
        ],
      },
      {
        heading: 'Predatory Home-Game Rake & Calling "Floor!" Calmly',
        paragraphs: [
          'Be equally smart about WHERE you play. Licensed casino rooms post transparent capped rakes (commonly 10% up to 5-7 chips per pot, or a clear timed seat charge). By contrast, some unregulated private games charge a **predatory uncapped rake** (e.g., 10% with NO cap, pulling 30-50+ chips out of every big pot) that mathematically drains EVERY player at the table broke! Always ask the exact rake structure before sitting in any private cash game - and remember, Smarter.Poker is play-credit only with no real-money gambling, so Club Arena is always a clean, safe place to sharpen your skills.',
          'Finally, if a dispute, misdeal, or suspected angle-shoot EVER happens at a live casino table, do NOT argue angrily with the other player or the dealer. Keep your hand protected, stay 100% calm and polite, and ask the dealer: **"Could we please call Floor?"** The Floor Supervisor exists to give a neutral, official ruling.',
        ],
        bullets: [
          'Healthy casino cash rake = clearly posted and strictly CAPPED (e.g., max 5-7 chips per pot).',
          'Red Flag: Uncapped home-game rake, hidden extra "tips/drops", or refusal to state the cap upfront → politely decline and walk away!',
          'Calling "Floor!" is NOT rude - it is standard professional procedure whenever any rule is unclear.',
        ],
      },
    ],
    keyTakeaways: [
      'Defeat showdown angle-shoots permanently: NEVER muck your hand until an opponent actually tables a winning hand or the pot reaches your stack.',
      'Always wait for the dealer to confirm a bet/call before reacting to strange chip motions.',
      'Walk away from uncapped predatory home-game rakes, and calmly ask for "Floor!" during any live rules dispute.',
    ],
    mythBuster: {
      myth: 'Calling "Floor!" at a poker table makes you look difficult or causes drama.',
      truth: 'Experienced players and dealers respect a calm, polite "Floor!" call - it protects game integrity and resolves gray areas quickly and neutrally.',
    },
    beginnerTrap:
      'Tossing your two-pair face-down into the muck because an opponent sighed "Nice hand, I only have a straight" - before they ever showed a single card! Wait to SEE the cards every time.',
    proTip:
      'Whenever you do not understand an opponent\'s weird chip movement or mumbled words, look straight at the DEALER and ask cleanly: "Dealer, what is the exact action to me?"',
    lingoSlugs: ['angle-shoot', 'calling-floor', 'rake', 'big-chips-in-front', 'cards-speak'],
    quickCheck: {
      prompt: 'At showdown, your opponent verbally announces "I have a Flush!" without turning their cards over, hoping you fold. What is the single best protective response?',
      options: [
        'Muck your cards immediately because verbal is binding at showdown.',
        'Keep your cards protected and table both of your cards face-up (or wait until they actually table their cards) - never muck to a verbal claim alone.',
        'Grab the pot yourself before the dealer counts.',
      ],
      answerIndex: 1,
      feedback: 'Cards Speak - never muck to an unproven verbal announcement! Keep your cards protected and table them cleanly to defeat showdown angle-shoots 100% of the time.',
    },
  },

  'lesson-2-3-4': {
    id: 'lesson-2-3-4',
    phaseNumber: 2,
    headline: 'Keep the Game Moving',
    summary:
      'Follow the action while others decide, keep your phone away during a hand and give everyone time to learn.',
    workedExample:
      'A new player asks the price of a call. Give the dealer time to answer and avoid offering strategy while the hand is live.',
    durationMin: 4,
    sections: [
      {
        heading: '"Don\'t Tap The Glass" - Why Kindness Prints Win-Rate',
        paragraphs: [
          'Imagine an aquarium: if you pound loudly on the glass, you scare the fish away. In poker, **"Don\'t Tap The Glass"** is the golden unwritten law of table harmony: NEVER criticize, lecture, sigh at, or educate a casual recreational player - especially right after they get lucky and beat your Aces with 9-4 offsuit!',
          'Think practically AND humanely: poker is supposed to be fun! If a casual player makes loose calls and hits a lucky river, smile, say "Nice hand!", and keep the mood upbeat. Berating them makes the entire table miserable and teaches them either to tighten up or to leave the game.',
        ],
        bullets: [
          'After losing a tough pot to an unconventional hand: simply say "Nice hand" and move on.',
          'Never give unsolicited strategy lectures at the table ("Why did you call with THAT?!").',
          'Friendly, welcoming regulars get invited to the best home games and enjoy every session far more.',
        ],
      },
      {
        heading: 'Pace Of Play, Phone Manners & Standard Dealer Tipping',
        paragraphs: [
          'Three everyday live habits make dealers and tables genuinely glad to see you sit down:',
        ],
        bullets: [
          'Brisk Pace: Pay attention BEFORE action reaches you so routine preflop folds take 1 second, not 15 seconds. Save deep thinking ("tanking") for genuinely tough turn and river spots.',
          'Phones & Headphones: Light phone use BETWEEN hands is usually fine, but NEVER hold up the game staring at a screen, NEVER take loud phone calls at the felt, and ALWAYS set your phone down off the rail when you are actively in a pot (many rooms forbid phone use during live hands!).',
          'Dealer Tipping (Live US Cardrooms): Dealers work hard keeping pots clean and moving fast. In live US cash games, tipping 1 unit (a single White chip) on small/medium won pots and 2-5 units on huge pots is customary - never feel pressured to tip on tiny uncontested blind steals or when losing a pot.',
        ],
      },
    ],
    keyTakeaways: [
      '"Don\'t Tap The Glass" - never lecture, berate, or ridicule recreational players for making loose plays.',
      'Track the action so routine folds take 1 second, and keep phones off the felt while in active hands.',
      'In live US cash rooms, tipping 1 chip on standard won pots is polite standard etiquette.',
    ],
    mythBuster: {
      myth: 'Intimidating beginners and scolding them when they make "bad calls" gives you a psychological edge.',
      truth: 'Scolding casual players destroys the exact friendly action that makes poker enjoyable and profitable - calm warmth is both better manners and better strategy.',
    },
    beginnerTrap:
      'Scrolling social media with earbuds in, missing your turn three times an orbit, and asking "Wait, how much is it to me?" every hand.',
    proTip:
      'Learn your dealer\'s name, stack your chips cleanly, and say "nice hand" genuinely when opponents win - good table karma pays dividends in every room.',
    lingoSlugs: ['dont-tap-the-glass', 'fish', 'bad-beat', 'tilt'],
    quickCheck: {
      prompt: 'A friendly recreational player calls your big preflop raise with 8♣ 3♣, flops two pair, and wins a big pot off your Pocket Aces. What is the single best reaction?',
      options: [
        'Explain loudly why calling with 8-3 suited was mathematically terrible.',
        'Demand the dealer switch decks immediately.',
        'Stay calm, say "Nice hand!", and reset cleanly for the next deal.',
      ],
      answerIndex: 2,
      feedback: '"Don\'t Tap The Glass!" Staying friendly and gracious keeps the table enjoyable and encourages loose, lively games to continue.',
    },
  },

  'lesson-2-3-5': {
    id: 'lesson-2-3-5',
    phaseNumber: 2,
    headline: 'Take Your Seat Online',
    summary:
      'Look for the turn indicator and the amount to call before pressing an action. Use the time bank when you need a little longer to decide.',
    workedExample:
      'The online table highlights your seat and shows “Call 4.” Read the amount and confirm it is your turn before selecting a button.',
    durationMin: 4,
    sections: [
      {
        heading: 'Four Clean Online & Club Arena Table Habits',
        paragraphs: [
          'Because online tables deal 3× to 4× more hands per hour than live tables, small digital habits make a massive difference for everyone seated with you - especially inside private clubs on Smarter.Poker Club Arena (play-credit only, zero real-money gambling).',
        ],
        bullets: [
          '1. Enable "Auto-Post Blinds" & "Auto-Muck Losing Hands": Keeps every orbit flowing effortlessly without making 5 other players wait for you to click "Post BB" every single rotation.',
          '2. Respect The Time Bank: Your Time Bank is an emergency reserve for genuine tough turn and river spots - NEVER let the clock tick down to 1 second on routine preflop trash folds ("nit-rolling" or stalling).',
          '3. Keep Table Chat Friendly (Zero Abuse / Zero Live-Hand Spoiling): Same One-Player-To-A-Hand law applies in chat! Never type what you folded while a pot is active, and never flame opponents after bad beats.',
          '4. Fair Play & Integrity: One human per seat, zero RTA (real-time solver assistance during live hands), and zero collusion - Club Arena maintains strict GPS/IP and fair-play protections for every club.',
        ],
      },
      {
        heading: 'Using Pre-Action Checkboxes Carefully',
        paragraphs: [
          'Most online tables offer pre-action buttons like "Check/Fold" or "Call Any" before action reaches you. Using **Check/Fold** with obvious garbage preflop (like 7-2o) speeds up play wonderfully! However, NEVER click "Call Any" - if someone unexpectedly jams all-in ahead of you, "Call Any" will snap-call your entire stack automatically!',
        ],
        bullets: [
          'Safe shortcut: Pre-click "Fold" or "Check/Fold" on clear junk hands.',
          'Dangerous shortcut: Avoid "Call Any" or "Raise Any" - always read the actual bet size when it reaches you.',
          'Turn on 4-Color Deck + Big-Blind Stack Display in settings for instant clarity.',
        ],
      },
    ],
    keyTakeaways: [
      'Keep Auto-Post Blinds ON and save your Time Bank strictly for genuinely tough decisions.',
      'Never type folded cards into table chat during a live pot or berate players after bad beats.',
      'Never use real-time solver tools during live play - save study for post-session hand reviews inside Smarter.Poker.',
    ],
    mythBuster: {
      myth: 'Running the clock down to 1 second every hand online intimidates opponents and makes you look balanced.',
      truth: 'Chronic stalling ("tanking" routine folds) just frustrates the entire table, slows hands per hour, and can get you warned or removed from private clubs.',
    },
    beginnerTrap:
      'Accidentally clicking "Call Any" while multi-tabling or distracted, then watching your stack call off an unexpected 100 BB shove with Jack-high!',
    proTip:
      'Treat your Smarter.Poker Club Arena seat with the exact same professionalism as a live casino seat - disciplined online habits transfer directly to live tables.',
    lingoSlugs: ['time-bank', 'play-credit', 'one-player-to-a-hand', 'dont-tap-the-glass'],
    quickCheck: {
      prompt: 'When is it appropriate to dip into your online Time Bank?',
      options: [
        'On a genuinely complex turn or river decision where pot odds and ranges need extra calculation.',
        'To pretend you are agonizing while holding the unbeatable nuts on the river.',
        'Every single hand preflop to slow the table down.',
      ],
      answerIndex: 0,
      feedback: 'Save your Time Bank for legitimate tough decisions - never stall routine folds or slowroll the nuts.',
    },
  },

  // ─── COURSE 2.4: YOUR FIRST LIVE CARDROOM OR HOME GAME ──────────────────
  'lesson-2-4-1': {
    id: 'lesson-2-4-1',
    phaseNumber: 2,
    headline: 'Before Your First Visit',
    summary:
      'Check the game, blinds, allowed buy-in and waiting list before you travel. Ask the room what you will need to take a seat.',
    workedExample:
      'Before leaving home, find out what game is running and whether there is a waiting list. Ask the room how it handles arrival and check-in.',
    durationMin: 4,
    sections: [
      {
        heading: 'Step-By-Step Pre-Arrival Checklist',
        paragraphs: [
          'Walking cold into a big casino poker room without knowing what games are running is the #1 source of first-timer nerves. Five minutes of prep on **Poker Near Me** (and **Club Commander** rooms) removes every unknown:',
        ],
        bullets: [
          '1. Check Live Running Games & Stakes: Look for the lowest standard entry game (typically 1/2 or 1/3 No-Limit Holdem) and check how many tables are currently active.',
          '2. Check Waitlist Length & Call-In Rules: Many poker rooms let you join the waitlist remotely via app or phone 30-60 minutes before arriving, saving you a long lobby wait.',
          '3. Check-In At The Brush / Podium Desk Immediately Upon Arrival: Even if you joined the waitlist remotely, ALWAYS walk straight to the front poker podium ("Brush Desk") when you arrive so they mark you Checked-In (otherwise your name gets skipped!).',
          '4. Understand Must-Move Tables: If a room runs multiple 1/2 tables, new players sometimes sit at a "Must-Move" feeder table first and shift seamlessly over to the main game as seats open.',
        ],
      },
      {
        heading: 'What To Bring (And What To Leave Home)',
        paragraphs: [
          'Keep your first live outing light, comfortable, and stress-free:',
        ],
        bullets: [
          'Valid government photo ID (required for entry, cage transactions, and room loyalty cards).',
          'A light hoodie or jacket - casino poker rooms are famously air-conditioned cold!',
          'A comfortable, predetermined play session limit that you are 100% happy treating as entertainment - never bring funds needed for rent or bills.',
          'Zero ego: politely tell the brush desk "Hey, this is my first time in this room - where do I get chips?" Staff love welcoming polite newcomers!',
        ],
      },
    ],
    keyTakeaways: [
      'Check live games, stakes, and waitlists on Smarter.Poker Poker Near Me / Club Commander before driving.',
      'Always check in physically at the front Brush Desk when you arrive so your waitlist name stays active.',
      'Bring valid ID, a light jacket, and a calm willingness to ask the brush desk how their room handles chips.',
    ],
    mythBuster: {
      myth: 'Asking the poker room desk "Where do I buy chips?" will make everyone look down on you.',
      truth: 'Every single poker room has slightly different procedures (cage vs. chip runner vs. table buy-in) - even traveling pros ask that exact question in every new room!',
    },
    beginnerTrap:
      'Joining a remote waitlist app, walking into the room, sitting in the lounge without checking in at the podium, and wondering why your name vanished off the board!',
    proTip:
      'Pick a relaxed afternoon or early evening session for your very first live cardroom visit - tables are friendlier, waitlists are shorter, and the pace is easier to absorb than midnight Friday.',
    lingoSlugs: ['waitlist', 'must-move-table', 'cash-game', 'buy-in'],
    quickCheck: {
      prompt: 'You added your name to a poker room\'s waitlist remotely using Poker Near Me / Club Commander. What MUST you do the moment you physically walk into the room?',
      options: [
        'Check in at the front Poker Podium (Brush Desk) so staff mark you present and active on the board.',
        'Wait silently by the door until someone guesses who you are.',
        'Sit down immediately in any empty chair you see.',
      ],
      answerIndex: 0,
      feedback: 'Remote waitlist spots expire unless you physically check in at the Brush Desk upon arrival so the floor knows you are on-site.',
    },
  },

  'lesson-2-4-2': {
    id: 'lesson-2-4-2',
    phaseNumber: 2,
    headline: 'Join a Live Table',
    summary:
      'Check in with the floor, buy chips and wait for the dealer to seat you. Ask when you can receive your first hand and whether a blind is due.',
    workedExample:
      'The floor shows you an empty seat. Ask the dealer whether you can wait for the big blind before posting chips for your first hand.',
    durationMin: 4,
    sections: [
      {
        heading: 'Getting Chips & Taking Your Seat Smoothly',
        paragraphs: [
          'When the floor calls your name and points you to "Table 4, Seat 7", you will obtain chips in one of three room-standard ways: at the main poker Cage, from a roaming Chip Runner, or directly at the table from the dealer (between hands only!).',
          'For a standard 1/2 cash game, buying in for 100 BB (200 chips) gives you the clean deep-stack depth you practiced throughout this Academy. Set your chips neatly in front of you ONLY when the dealer is between hands - never interrupt an active pot.',
        ],
        bullets: [
          'Standard Cash Buy-In = 100 BB (e.g., 200 in 1/2, or 300 in 1/3) when comfortable within your room\'s posted min/max buy-in.',
          'Never place bills on the felt during an active hand - wait until the dealer finishes pushing the pot, then hand bills cleanly to the dealer or chip runner.',
          'Check whether your room allows "Chips Play" (table stakes) or "Cash Plays" for your very first hand while waiting for a chip runner.',
        ],
      },
      {
        heading: 'The "Wait For The Big Blind" Pro Habit',
        paragraphs: [
          'When you sit down at a cash table for the first time, the dealer will often ask: **"Would you like to post a Big Blind now, or wait for the Big Blind?"**',
          'Unless you are sitting immediately to the left of the current Big Blind (meaning you are literally next up for BB anyway!), ALWAYS smile and say: **"I\'ll wait for the Big Blind, please!"**',
          'Why? If you post a Big Blind early in Hijack or Cutoff, you pay 1 BB for ONE hand out of schedule, then STILL have to pay your normal blinds again a few hands later - literally throwing away free chips AND sitting in a weird spot where you only get 1 free hand! Waiting 2-4 minutes for the Big Blind to naturally reach you gives you a full free orbit of watching table tendencies first!',
        ],
        bullets: [
          'Always say "Wait for the Big Blind" when sitting at a running cash table (note: some busy rooms have a "no-post / free seat" rule where new players are simply dealt in immediately for free - bonus!).',
          'Use those 2-4 waiting minutes to spot who is loud, who limps every hand, and who stacks chips neatly.',
          'Never sit between the Dealer Button and the Small Blind (the dealer will automatically wait one hand for the Button to pass you).',
        ],
      },
    ],
    keyTakeaways: [
      'Buy chips cleanly at the cage, via chip runner, or between hands at the table - never interrupt an active pot.',
      'When asked "Post now or wait for the Big Blind?", always wait for the Big Blind (unless the room deals new players in free).',
      'Use your brief wait before your first Big Blind to observe every opponent\'s style and stack depth.',
    ],
    mythBuster: {
      myth: 'Posting a Big Blind immediately in middle position gets you into the action faster with no downside.',
      truth: 'Posting out of turn pays an unnecessary extra Big Blind AND forces you to defend a random hand from a weak position - waiting 2 minutes for the natural Big Blind is strictly better.',
    },
    beginnerTrap:
      'Sitting down flustered, rushing to post an extra blind in the Cutoff, and getting dragged into a big pot before you have even read the chip denominations or opponents.',
    proTip:
      'While waiting those 3 minutes for your first Big Blind, breathe slowly, arrange your chips into tidy 20-chip barrels, and pick out the loosest and tightest seats at the table.',
    lingoSlugs: ['buy-in', 'big-blind', 'small-blind', 'dealer-button'],
    quickCheck: {
      prompt: 'You take an open seat in the Hijack at a live 1/2 cash game, and the dealer asks if you want to post a Big Blind now or wait for the Big Blind. What is the smartest move?',
      options: [
        'Post 2 Big Blinds right away to show dominance.',
        'Politely wait for the Big Blind (saving a dead blind and getting 3 minutes to read the table).',
        'Ask to start on the Dealer Button immediately.',
      ],
      answerIndex: 1,
      feedback: 'Waiting for the natural Big Blind avoids paying an unnecessary extra blind out of order and gives you free observation time before your first hand.',
    },
  },

  'lesson-2-4-3': {
    id: 'lesson-2-4-3',
    phaseNumber: 2,
    headline: 'Stack and Count Chips',
    summary:
      'Keep matching chips together and larger denominations in view. A counted stack of twenty gives you a quick way to value the next stack.',
    workedExample:
      'You have twenty chips worth 5 and a single chip worth 25. Keep the larger chip visible. Your stack totals 125.',
    durationMin: 4,
    sections: [
      {
        heading: 'Tidy Stacks Make You Faster & Calmer',
        paragraphs: [
          'Stacking your chips in identical 20-chip columns is not just about looking like a seasoned regular - it speeds up YOUR own math! You instantly know every barrel of Red (5) is 100, every half-barrel (10 chips) is 50, and a 5-chip cut is 25.',
        ],
        bullets: [
          'Keep every complete column at EXACTLY 20 chips (20 × 1 = 20; 20 × 5 = 100; 20 × 25 = 500).',
          'Put your highest-value chips (Green 25s, Black 100s) right in FRONT of your barrels so they are 100% visible (Big Chips In Front rule!).',
          'Keep a small "working stack" of loose 1s and 5s on the side for posting blinds, tipping, and small bets without tearing apart full barrels.',
        ],
        chips: [
          { denomination: 100, count: 1, label: 'Front: 1 Black (100)' },
          { denomination: 25, count: 4, label: 'Front: 4 Green (100)' },
          { denomination: 5, count: 20, label: 'Back: 1 Barrel Red (100) - Total 300' },
        ],
      },
      {
        heading: 'Tracking Mixed Pots Live & Coloring Up Smoothly',
        paragraphs: [
          'Unlike online tables where a digital banner prints "Pot: 48", live poker requires YOU to track the rough pot size street by street! Do NOT try to count the messy pile in the center - simply add each street as it closes:',
          'Example: Preflop, Cutoff raises to 10, Button calls 10, Big Blind calls 10 → 3 × 10 + 1 (SB) = about 30 in the pot. On the Flop, Cutoff bets 15 and Button calls 15 → add 30 → Turn pot is about 60! Staying within ±10% is all you need for spot-on pot odds and bet sizing.',
          'Finally, if you win several pots and end up with a mountain of fifty loose White (1) chips or sixty Red (5) chips, ask the dealer between hands: **"May I color up 100 in Reds for Greens?"** The dealer (or floor during tournament breaks) will cleanly exchange small chips for fewer large chips.',
        ],
        bullets: [
          'Track pots additively: Preflop total + Flop bets + Turn bets (never squint at the center pile!).',
          'Note: In No-Limit Holdem, you may NOT ask the dealer to count the exact pot (dealers only count exact pots in Pot-Limit games like PLO - in NLHE you may only ask them to spread the pot so you can see it).',
          'Color up small denominations between hands whenever your stack gets cluttered.',
        ],
      },
    ],
    keyTakeaways: [
      'Stack chips in exact vertical barrels of 20 with highest denominations clearly visible in front.',
      'Track live pot sizes additively street by street instead of guessing from the center pile.',
      'Remember: in No-Limit Holdem the dealer cannot state the exact pot total - only spread the pile.',
    ],
    mythBuster: {
      myth: 'In live No-Limit Holdem, you can just ask the dealer "How much is in the pot?" anytime you want.',
      truth: 'Dealers are only allowed to count and announce exact pot totals in Pot-Limit games (like PLO). In No-Limit Holdem, tracking the rough pot street by street is your skill!',
    },
    beginnerTrap:
      'Completely losing track of pot size in a live hand and accidentally betting 10 chips into a 120-chip pot (less than 10% pot!) on the turn.',
    proTip:
      'Practice calling out the running pot silently in your head while watching poker streams or playing live - within two sessions it becomes effortless second nature.',
    lingoSlugs: ['color-up', 'big-chips-in-front', 'cash-game', 'table-balancing'],
    quickCheck: {
      prompt: 'In a live 1/2 No-Limit Holdem cash game, three players see the flop for 10 chips each (pot ≈ 30). On the flop, Player A bets 20 and Player B calls 20; Player C folds. Roughly how big is the pot going to the Turn?',
      options: [
        'about 50 chips',
        'about 110 chips',
        'about 70 chips (30 + 20 + 20)',
      ],
      answerIndex: 2,
      feedback: 'Add each street cleanly: Preflop (about 30) + Flop action (20 + 20 = 40) = about 70 chips going to the Turn.',
    },
  },

  'lesson-2-4-4': {
    id: 'lesson-2-4-4',
    phaseNumber: 2,
    headline: 'Ask About Optional Rules',
    summary:
      'Some tables offer an extra blind, a second board or a special pot. Ask the dealer how it works and whether you have a choice before the deal.',
    workedExample:
      'A player asks to run it twice. Ask the dealer what that means for this pot and who needs to agree before making a decision.',
    durationMin: 5,
    sections: [
      {
        heading: '1. Straddles & 2. Chopping The Blinds',
        paragraphs: [
          '**Straddles**: A player (usually UTG, sometimes the Button in "Mississippi Straddle" rooms) voluntarily posts 2× the Big Blind BEFORE cards are dealt. That makes a 1/2 game play like 1/2/4 for that hand and gives the straddler last preflop action. Beginner rule: you NEVER have to straddle! Decline politely - straddling puts money in blind with random cards and cuts your effective stack in half.',
          '**Chopping The Blinds**: When everyone folds around to the Small Blind in a live raked cash game, the SB and BB often agree to "Chop" - both simply take their blind chips back so neither pays rake on a tiny battle! Golden etiquette rule: be **100% consistent** - either ALWAYS chop or NEVER chop. Never chop with 7-2o and suddenly refuse to chop when you peek down at Pocket Aces!',
        ],
        bullets: [
          'Straddle = Optional 2× BB blind bet before the deal; politely skip straddling while building your core game.',
          'Chopping Blinds = Mutual SB/BB truce to take blinds back and dodge rake; stay consistent (always chop or always play).',
        ],
      },
      {
        heading: '3. Run It Twice & 4. Bomb Pots',
        paragraphs: [
          '**Run It Twice**: When two players are all-in before the river in a cash game, many rooms allow them (by mutual agreement) to deal the remaining board cards TWICE, awarding half the pot to the winner of Board 1 and half to Board 2. Important math fact: Running It Twice does NOT change your mathematical Expected Value (+EV) by a single penny - it simply lowers short-term emotional swings!',
          '**Bomb Pots**: Some live tables agree to run a periodic "Bomb Pot" (for example, once per dealer change): everyone antes a fixed amount (like 5 BB), preflop betting is skipped entirely, and all 8-9 players see a flop together (sometimes even TWO simultaneous boards in a Double-Board Bomb Pot!). Strategy rule: in a 9-way Bomb Pot, ONE PAIR is almost worthless - only commit big stacks with strong Two Pair, Sets, Flushes, or Nut Draws! You may always sit out a Bomb Pot politely if you prefer.',
        ],
        bullets: [
          'Run It Twice: Same exact long-term EV, smoother short-term variance - totally fine to say "Sure, twice is great!"',
          'Bomb Pots: Huge multiway flops with zero preflop action - tighten your postflop stacking threshold dramatically (Sets/Two-Pair/Nut Draws) or politely sit out.',
        ],
      },
    ],
    keyTakeaways: [
      'Straddling is optional - politely skip it as a beginner so you do not put blind chips in out of position.',
      'With Chopping the Blinds, be 100% consistent (always chop or never chop - never cherry-pick Aces!).',
      'Run It Twice reduces variance with zero EV loss; Bomb Pots are ultra-multiway where one pair rarely holds up.',
    ],
    mythBuster: {
      myth: 'Running It Twice hurts the favorite and helps the underdog mathematically.',
      truth: 'Statistically, Running It Twice produces the EXACT same long-term Expected Value for both players - it strictly cuts down the feast-or-famine swings.',
    },
    beginnerTrap:
      'Calling off a 100 BB stack with Top Pair in an 8-way Bomb Pot - with 16 hidden hole cards seeing a free flop, someone almost always flopped Two Pair, a Set, or a Straight!',
    proTip:
      'When you sit at a new live table, ask your neighbor warmly during a quiet moment: "Do folks usually chop the blinds here?" One friendly question avoids every awkward surprise.',
    lingoSlugs: ['straddle', 'chop-the-blinds', 'run-it-twice', 'bomb-pot', 'bad-beat-jackpot'],
    quickCheck: {
      prompt: 'Everyone folds to you in the Small Blind in a live cash game where you previously agreed to chop the blinds with the Big Blind. You peek down at Pocket Aces. What is proper live etiquette?',
      options: [
        'Honor your chop agreement consistently - either always chop or announce upfront that you never chop.',
        'Suddenly refuse to chop only because you woke up with Pocket Aces.',
        'Show the Big Blind one Ace and ask for half their blind.',
      ],
      answerIndex: 0,
      feedback: 'Consistency is the #1 rule of chopping blinds. Cherry-picking when to chop based on your cards is considered terrible live etiquette.',
    },
  },

  'lesson-2-4-5': {
    id: 'lesson-2-4-5',
    phaseNumber: 2,
    headline: 'Rehearse Your First Session',
    summary:
      'Practice finding your seat, posting a blind and taking a turn with play credits. Concentrate on one action at a time.',
    workedExample:
      'In a practice hand, find your private cards, the button and the amount to call before looking at any strategy advice.',
    durationMin: 4,
    sections: [
      {
        heading: 'Your Zero-Risk Flight Simulator Before The Felt',
        paragraphs: [
          'Pilots do not step into a jetliner on Day 1 - they log confident hours in a flight simulator until every switch feels automatic. **Smarter.Poker Club Arena** is your exact poker flight simulator: authentic 6-Max and 9-Max tables, real blinds, real clocks, real showdown order, and real human opponents, powered strictly by virtual club play-credits.',
          'Smarter.Poker is play-credit only with no real-money gambling. That honesty matters: you can drill 100% of your Phase 1 mechanics and Phase 2 etiquette habits - reading positions, counting Big Blinds, avoiding string-bet habits by clicking exact raise totals cleanly, respecting time banks, and staying tilt-free - without risking a cent of real money.',
        ],
        bullets: [
          'Rehearsal Goal #1: Play 100+ play-credit hands in Club Arena while naming your exact seat (UTG/HJ/CO/BTN/SB/BB) BEFORE looking at your cards.',
          'Rehearsal Goal #2: Call out every flop texture silently ("Dry Rainbow", "Wet Two-Tone", "Paired") within 2 seconds.',
          'Rehearsal Goal #3: Practice speaking your actions aloud softly at your desk ("Raise to 6", "Check", "Call") to lock in Verbal-First muscle memory for live tables!',
        ],
      },
      {
        heading: 'Phase 2 Complete - Ready For Your Rules & Etiquette Boss Exam!',
        paragraphs: [
          'Look how far you have already come in just 10 days: you speak fluent poker shorthand and table lingo, you will NEVER fall for the One-Chip Rule, a String Bet, an unprotected muck, or a showdown angle-shoot, and you know exactly how to walk into a cardroom via Poker Near Me and Club Commander like you have played there for years.',
          'Pass the Phase 2 Boss Exam now to earn your **Fluent At The Felt** badge and your Phase 2 Academy Diamonds - then step into Phase 3, where we turn your solid foundation into winning preflop ranges and effortless poker math!',
        ],
        bullets: [
          'Phase 1 unlocked: Deck, Hand Rankings, Streets, Side Pots, Min-Raises & Positions.',
          'Phase 2 unlocked: 120+ Lingo Terms, Official TDA Rules, Angle-Shoot Defense & Live Cardroom Mastery.',
          'Next up in Phase 3: The 169 Starting Hand Matrix, RFI Ranges, 3-Betting, Rule of 4 & 2, and Pot Odds!',
        ],
      },
    ],
    keyTakeaways: [
      'Smarter.Poker is play-credit only with no real-money gambling - use Club Arena as your zero-risk flight simulator.',
      'Rehearse position identification, board texture calls, and verbal-first habits across 100+ play-credit hands.',
      'Pass the Phase 2 Boss Exam to unlock the Fluent At The Felt badge and advance to Phase 3 Preflop & Math.',
    ],
    mythBuster: {
      myth: 'Play-credit practice cannot prepare you for live casino poker.',
      truth: 'Rehearsing rules, seat order, action rhythm, board reading, and calm mindset in structured play-credit Club Arena games eliminates 90% of first-time live mistakes.',
    },
    beginnerTrap:
      'Skipping deliberate practice and jumping straight into high-pressure tables before basic positions, hand rankings, and bet rules feel automatic.',
    proTip:
      'Pair every 30-minute Club Arena play-credit session with 5 minutes of reviewing your three biggest pots - deliberate feedback doubles how fast you improve.',
    lingoSlugs: ['play-credit', 'six-max', 'time-bank', 'waitlist', 'tag'],
    quickCheck: {
      prompt: 'Which practice habit best prepares you for your first live cardroom visit while rehearsing in Smarter.Poker Club Arena (play-credit only)?',
      options: [
        'Identifying your seat before looking at cards, naming board textures quickly, and speaking your raise totals cleanly.',
        'Clicking "Call Any" every hand to see as many flops as possible.',
        'Waiting until the last second of your Time Bank on every preflop fold.',
      ],
      answerIndex: 0,
      feedback: 'Deliberate repetition of position checks, board texture reads, and clean action rhythm transfers directly from Club Arena to any live felt.',
    },
  },
});
