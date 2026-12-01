/**
 * ZERO-TO-HERO POKER ACADEMY - PHASE 1 LESSONS (THE ABSOLUTE BASICS)
 * ═══════════════════════════════════════════════════════════════════════════
 * All 20 lessons (lesson-1-1-1 through lesson-1-4-5) covering Courses 1.1–1.4.
 * Plain JS, NO JSX - safe to import from Next.js pages, API routes, and Node.
 *
 * Smarter.Poker is play-credit only with no real-money gambling.
 * ═══════════════════════════════════════════════════════════════════════════
 */

export const PHASE_1_LESSONS = Object.freeze({
  // ─── COURSE 1.1: THE DECK, CHIPS & OBJECTIVE ──────────────────────────────
  'lesson-1-1-1': {
    id: 'lesson-1-1-1',
    phaseNumber: 1,
    headline: 'The 52-Card Deck & Why All 4 Suits Are Equal',
    summary:
      'Texas Holdem uses one standard 52-card deck (no Jokers) split into 13 ranks across 4 completely equal suits - Spades never beat Hearts in a showdown.',
    durationMin: 4,
    sections: [
      {
        heading: 'Meet The 52-Card Poker Deck',
        paragraphs: [
          'Every game of Texas Holdem begins with a single standard 52-card deck with both Jokers removed. The deck is divided evenly into 4 suits - Spades (♠), Hearts (♥), Diamonds (♦), and Clubs (♣) - and each suit contains 13 ranks.',
          'From lowest to highest, the 13 ranks are: 2, 3, 4, 5, 6, 7, 8, 9, Ten (T), Jack (J), Queen (Q), King (K), and Ace (A). Notice that poker players write Ten as "T" (never "10") so every single card fits cleanly into two characters: rank first, suit second (for example, As = Ace of Spades, Th = Ten of Hearts).',
        ],
        bullets: [
          '52 total cards = 13 ranks × 4 suits (zero Jokers, zero wild cards).',
          'Ace is the highest card in the deck - and can also act as a "1" only in the low A-2-3-4-5 straight.',
          'Card shorthand uses rank + lowercase suit letter: s = Spades, h = Hearts, d = Diamonds, c = Clubs.',
        ],
        cards: {
          hero: ['As', 'Ks'],
          board: ['Qh', 'Jd', 'Tc', '2s', '2h'],
          caption: 'Ace-King down to Deuces: all 4 suits (s, h, d, c) carry identical showdown value.',
        },
      },
      {
        heading: 'All Four Suits Are 100% Equal At Showdown',
        paragraphs: [
          'If you have ever played Bridge, Big Two, or family card games, you may have heard that Spades outrank Hearts or Clubs are the lowest suit. Throw that rule away immediately for Texas Holdem.',
          'In Holdem, an Ace-high Flush in Clubs ties an Ace-high Flush in Spades (if both were somehow possible, which they cannot be on a single 5-card board anyway), and A♠ K♠ splits the pot evenly against A♥ K♥ on a neutral rainbow board. Suits ONLY matter for checking whether five cards share the same suit to make a Flush.',
        ],
        bullets: [
          'Spades = Hearts = Diamonds = Clubs at every showdown.',
          'When two players hold the exact same five-card hand in different suits, they split the pot.',
          'The only rare moment suit order ever appears in poker is a high-card draw for the initial Dealer Button at a brand-new table (bridge order: ♣ < ♦ < ♥ < ♠), never to break a tie in a pot.',
        ],
      },
    ],
    keyTakeaways: [
      'Texas Holdem uses 52 cards: 13 ranks (2 through A) across 4 suits with no Jokers.',
      'Ten is written as "T" in poker shorthand so every card is two characters (e.g., Ts, Kh, 9d).',
      'All four suits have identical strength at showdown - a Spade never beats a Heart.',
    ],
    mythBuster: {
      myth: 'A Spade flush beats a Heart flush, or an Ace of Spades beats an Ace of Clubs.',
      truth: 'In Texas Holdem, suits never break ties. Two identical five-card hands in different suits always split the pot.',
    },
    beginnerTrap:
      'Overvaluing a hand just because it contains Spades or misreading a four-color online deck - learn the four suit icons cleanly and treat all four suits equally.',
    proTip:
      'Turn on the 4-Color Deck option whenever you practice online in Smarter.Poker Club Arena (Spades black, Hearts red, Diamonds blue, Clubs green) so you never misread a flush.',
    lingoSlugs: ['suited', 'offsuit', 'broadway', 'split-pot'],
    quickCheck: {
      prompt: 'Player A holds A♠ K♠ and Player B holds A♣ K♣ on a 9♦ 7♥ 4♦ 2♥ 3♣ board. Who wins the pot?',
      options: [
        'They split the pot equally - all four suits have equal rank in Holdem.',
        'Player A wins because Spades outrank Clubs.',
        'Player B wins because the river is a Club.',
      ],
      answerIndex: 0,
      feedback: 'All four suits carry identical rank in Texas Holdem. Both players have A-K-9-7-4 high, so they chop the pot evenly.',
    },
  },

  'lesson-1-1-2': {
    id: 'lesson-1-1-2',
    phaseNumber: 1,
    headline: 'Two Ways To Win Every Pot: Showdown Or Uncontested Fold',
    summary:
      'You win chips in Texas Holdem in exactly two ways: hold the best five-card hand at showdown, OR bet so every opponent folds before showdown.',
    durationMin: 4,
    sections: [
      {
        heading: 'How Chips Enter The Pot',
        paragraphs: [
          'Every hand of Texas Holdem revolves around the "pot" - the central pile of chips contributed by forced starting bets (blinds/antes) and voluntary wagers across four betting rounds.',
          'Each player receives two private face-down cards ("hole cards"), and up to five shared face-up "community cards" are dealt to the middle of the table. You combine your two private cards with the five community cards to make the strongest five-card poker hand possible.',
        ],
        bullets: [
          'Every player receives 2 private hole cards nobody else can see.',
          'Up to 5 shared community cards appear in the middle (Flop = 3, Turn = 1, River = 1).',
          'All bets collect in the center pot until one player wins it (or tied players split it).',
        ],
        cards: {
          hero: ['Ah', 'Qd'],
          board: ['Qs', '8c', '4h', '2d', '7s'],
          villain: ['Kc', 'Jd'],
          caption: 'Way #1 (Showdown): Hero pairs the Queen and beats Villain\'s King-high at showdown.',
        },
      },
      {
        heading: 'Way #1: Win At Showdown - Way #2: Win Without Showdown',
        paragraphs: [
          'Way #1 (Showdown): If two or more players remain after the final river betting round, they flip their hole cards face-up. Whoever makes the strongest five-card poker hand collects the entire pot.',
          'Way #2 (Uncontested Fold): Most hands in poker NEVER even reach the river! Whenever you bet or raise and every other player folds, the hand ends immediately and the dealer pushes you the pot - you do NOT even have to show your cards. That is why poker is a game of incomplete information, pressure, and math rather than pure luck.',
        ],
        bullets: [
          'Showdown wins reward making strong hands and getting called by worse hands (value betting).',
          'Fold wins reward applying smart pressure when opponents miss the board (bluffing and semi-bluffing).',
          'When everyone folds to your bet, you collect the pot immediately and may muck your cards unseen.',
        ],
      },
    ],
    keyTakeaways: [
      'Every pot is won either by having the best five-card hand at showdown or by making all opponents fold.',
      'Most poker hands finish before showdown when one player bets and everyone else folds.',
      'If everyone folds to you, you win the pot right away without showing your hole cards.',
    ],
    mythBuster: {
      myth: 'You have to bluff constantly to win at poker - or you can only win when you hold the best cards.',
      truth: 'Winning poker blends BOTH paths: you extract chips with strong hands at showdown AND pick up uncontested pots when nobody else connects.',
    },
    beginnerTrap:
      'Thinking you "wasted" a good hand like Pocket Aces when everyone folds to your preflop raise. Winning uncontested blinds and dead money with zero risk is ALWAYS a great outcome.',
    proTip:
      'Never show your cards for free after everyone folds - giving away free information helps observant opponents read your range later.',
    lingoSlugs: ['showdown', 'value-bet', 'bluff', 'muck'],
    quickCheck: {
      prompt: 'You bet on the flop and both of your opponents fold. What happens next?',
      options: [
        'You win the pot immediately and do not have to reveal your hole cards.',
        'The dealer still deals the turn and river to make sure you had a good hand.',
        'You must flip your cards face-up to prove you were not bluffing.',
      ],
      answerIndex: 0,
      feedback: 'Whenever all other players fold, the hand ends on the spot. You collect the pot immediately and keep your cards hidden.',
    },
  },

  'lesson-1-1-3': {
    id: 'lesson-1-1-3',
    phaseNumber: 1,
    headline: 'Chip Denominations, Stacks & Thinking In Big Blinds',
    summary:
      'Standard poker chips follow universal color denominations, and smart players translate every stack and bet into Big Blinds (BB) so strategy works identically at any stake.',
    durationMin: 4,
    sections: [
      {
        heading: 'Standard Casino & Club Chip Colors',
        paragraphs: [
          'Poker tables use color-coded chips instead of loose bills so dealers can verify pots in a split second. While exact colors can vary slightly by cardroom or tournament set, most North American poker rooms follow one standard cash-game palette.',
          'Always glance at the printed number on the chip face when you sit at a new table - especially in tournaments, where a green chip might be 25 and a yellow chip might be 1,000.',
        ],
        bullets: [
          'White (or Blue) = 1 unit - used for Small Blinds, tipping, and odd change.',
          'Red = 5 units - the workhorse chip of low-stakes cash games.',
          'Green = 25 units - used for larger pots and quick stack counting.',
          'Black = 100 units - high-value chip that MUST sit visibly at the front of your stack.',
        ],
        chips: [
          { denomination: 1, count: 5, label: 'White (1)' },
          { denomination: 5, count: 4, label: 'Red (5)' },
          { denomination: 25, count: 4, label: 'Green (25)' },
          { denomination: 100, count: 2, label: 'Black (100)' },
        ],
      },
      {
        heading: 'Why Pros Think In Big Blinds (BB), Not Raw Numbers',
        paragraphs: [
          'Suppose you have 200 chips in a 1/2 game (Small Blind = 1, Big Blind = 2). Divide your stack by the Big Blind: 200 ÷ 2 = 100 BB. Now suppose you play a tournament at 500/1,000 blinds with 100,000 chips: 100,000 ÷ 1,000 = 100 BB.',
          'Even though 100,000 sounds gigantic compared to 200, both situations are mathematically IDENTICAL - a 100 BB deep stack! Thinking in Big Blinds lets every single strategy rule you learn in this Academy work seamlessly whether you are playing 1/2 play-credits in Club Arena or a 10,000/20,000 tournament final table.',
        ],
        bullets: [
          'Formula: Stack Depth in BB = Total Chips ÷ Current Big Blind.',
          '100 BB is the classic "full stack" benchmark in cash games.',
          'Under 20 BB is "short-stacked" (common in tournaments), where preflop all-ins replace fancy postflop play.',
        ],
      },
    ],
    keyTakeaways: [
      'Standard chip colors are White (1), Red (5), Green (25), and Black (100) - always verify printed values at a new table.',
      'Convert any stack into Big Blinds by dividing your chip total by the Big Blind.',
      'Thinking in Big Blinds removes emotional intimidation and keeps your strategy consistent across every game size.',
    ],
    mythBuster: {
      myth: 'Having 50,000 chips in a tournament means you have a massive chip lead.',
      truth: 'Raw chip totals mean nothing without knowing the Big Blind. If blinds are 2,500/5,000, a 50,000-chip stack is actually a short 10 BB stack!',
    },
    beginnerTrap:
      'Forgetting to update your mental Big Blind count when tournament blinds double - suddenly your "comfortable" stack is only 12 BB deep and needs urgent push/fold play.',
    proTip:
      'In Smarter.Poker Club Arena settings, toggle "Display Stacks In Big Blinds" during training sessions until dividing by the Big Blind becomes automatic.',
    lingoSlugs: ['big-blind', 'small-blind', 'effective-stack', 'buy-in'],
    quickCheck: {
      prompt: 'You have 150 chips at a 1/3 table (Small Blind = 1, Big Blind = 3). How many Big Blinds deep are you?',
      options: ['50 BB', '150 BB', '30 BB'],
      answerIndex: 0,
      feedback: 'Divide your total chips (150) by the Big Blind (3): 150 ÷ 3 = 50 Big Blinds.',
    },
  },

  'lesson-1-1-4': {
    id: 'lesson-1-1-4',
    phaseNumber: 1,
    headline: 'Cash Games vs. Tournaments vs. SNGs vs. Club Poker',
    summary:
      'Every Holdem table shares the same core hand rankings, but Cash Games, Multi-Table Tournaments (MTTs), Sit & Gos (SNGs), and Play-Credit Club Poker differ sharply in blinds, duration, and rebuys.',
    durationMin: 4,
    sections: [
      {
        heading: 'The Four Main Poker Formats',
        paragraphs: [
          'Before you ever sit down, know which format you are entering. Each format changes how long you play, whether blinds go up, and how much risk each chip carries.',
        ],
        bullets: [
          'Cash Games (Ring Games): Blinds NEVER increase. You can sit down, top off your stack between hands, or stand up and leave at any exact minute.',
          'Multi-Table Tournaments (MTTs): Everyone starts with the exact same chip stack for one fixed entry. Blinds climb on a timer (e.g., every 15-30 minutes) until one player holds all the chips; top finishers split prizes.',
          'Sit & Gos (SNGs): Mini one-table tournaments (usually 6 or 9 seats) that kick off immediately once the seats fill and finish in 30-60 minutes.',
          'Play-Credit Club Poker (Smarter.Poker Club Arena): Private club ring tables, SNGs, and MTTs run on virtual club play-credits - Smarter.Poker is play-credit only with no real-money gambling, giving you authentic table mechanics with zero financial risk.',
        ],
      },
      {
        heading: 'Why Strategy Shifts Between Cash And Tournaments',
        paragraphs: [
          'In a Cash Game, stacks stay deep (often 100 BB or more) and every chip won is worth the exact same amount as every chip lost. You can reload immediately if you run into a cooler.',
          'In a Tournament or SNG, once your last chip is gone, you are eliminated! Because blinds escalate rapidly, stack depths shrink into 15-30 BB territory, and surviving near the money bubble becomes hugely valuable - a concept you will master in Phase 5.',
        ],
        bullets: [
          'Cash Games reward deep-stack postflop mastery and flexible session lengths.',
          'MTTs reward adapting across stack depths (deep → mid → short push/fold) and tournament patience.',
          'SNGs are the fastest way to practice final-table pressure in under an hour.',
        ],
      },
    ],
    keyTakeaways: [
      'Cash games have fixed blinds and let you join, reload, or leave anytime.',
      'MTTs and SNGs have escalating blinds and play until elimination.',
      'Smarter.Poker is play-credit only with no real-money gambling - Club Arena lets you master all three formats safely.',
    ],
    mythBuster: {
      myth: 'Good cash-game strategy and good tournament strategy are identical.',
      truth: 'Core hand rankings and pot odds are identical, but escalating blinds and elimination risk make short-stack survival much more critical in tournaments.',
    },
    beginnerTrap:
      'Entering a 6-hour Multi-Table Tournament when you only have 45 minutes free - if you need a short session, choose a Cash Game or a single-table SNG.',
    proTip:
      'Start your first 500 practice hands in play-credit 6-Max Cash tables inside Smarter.Poker Club Arena so you can pause, review hands, and learn deep-stack habits without a ticking blind clock.',
    lingoSlugs: ['cash-game', 'mtt', 'sng', 'play-credit'],
    quickCheck: {
      prompt: 'Which poker format keeps blinds fixed all session and lets you leave whenever you want?',
      options: [
        'Cash Game (Ring Game)',
        'Multi-Table Tournament (MTT)',
        'Single-Table Sit & Go (SNG)',
      ],
      answerIndex: 0,
      feedback: 'Cash games feature fixed blinds, top-offs between hands, and total freedom to leave after any hand.',
    },
  },

  'lesson-1-1-5': {
    id: 'lesson-1-1-5',
    phaseNumber: 1,
    headline: 'Reading Live Stacks Quickly & Play-Credit Practice Safety',
    summary:
      'Live players stack chips in neat vertical barrels of 20 so anyone can read a stack in two seconds - and play-credit rehearsal lets you build those instincts with zero financial risk.',
    durationMin: 4,
    sections: [
      {
        heading: 'The Magic Number 20: Counting Stacks In Two Seconds',
        paragraphs: [
          'If you ever watch televised poker or walk into a cardroom, you will notice every experienced player builds crisp, identical vertical columns of 20 chips (called a "barrel" or "stack of 20"). Why 20? Because 20 multiplies cleanly with every standard denomination!',
          'Instead of squinting and counting chip by chip, you simply count barrels and multiply by 20. Your brain learns the visual height of a 20-chip stack within a single session.',
        ],
        bullets: [
          '1 barrel (20) of White 1-chips = 20.',
          '1 barrel (20) of Red 5-chips = 100 (the single most common stack unit in live poker!).',
          '1 barrel (20) of Green 25-chips = 500.',
          '1 barrel (20) of Black 100-chips = 2,000.',
        ],
        chips: [
          { denomination: 5, count: 20, label: '1 Barrel Red (5s) = 100' },
          { denomination: 25, count: 4, label: '4 Green (25s) = 100' },
        ],
      },
      {
        heading: 'Safe, Honest Play-Credit Practice On Smarter.Poker',
        paragraphs: [
          'Every new skill takes repetition before it feels effortless under pressure. That is why Smarter.Poker is play-credit only with no real-money gambling: you can run hundreds of practice hands, test position drills, and rehearse stack math using play-credits and earn Diamonds for Academy milestones without risking a dime.',
          'When you eventually choose to visit a friendly neighborhood home game or licensed local poker room, your eyes will already recognize 20-chip stacks, Big Blind depths, and hand rankings automatically.',
        ],
        bullets: [
          'Smarter.Poker is play-credit only with no real-money gambling - ideal for disciplined learning.',
          'Always estimate your opponent\'s stack BEFORE choosing your preflop or flop bet size.',
          'Keep your highest-value chips clearly visible in front of your stack whenever you play live.',
        ],
      },
    ],
    keyTakeaways: [
      'Live stacks are built in barrels of 20 chips: 20 reds = 100, 20 greens = 500, 20 blacks = 2,000.',
      'Checking opponent stacks before acting reveals the Effective Stack - the maximum chips at risk.',
      'Practice freely on Smarter.Poker (play-credit only, no real-money gambling) until reading stacks feels automatic.',
    ],
    mythBuster: {
      myth: 'You have to risk real cash right away to learn how poker really works.',
      truth: 'Structured play-credit drills and Club Arena games build rock-solid fundamentals, hand reading, and etiquette with zero financial stress.',
    },
    beginnerTrap:
      'Building messy 13-chip or 17-chip towers at a live table - it makes counting your own stack slow and annoys dealers and opponents trying to gauge your stack.',
    proTip:
      'Practice stacking 20-chip barrels at home with a cheap chip set while watching poker hands so your fingers build muscle memory before your first live room.',
    lingoSlugs: ['buy-in', 'effective-stack', 'big-chips-in-front', 'play-credit'],
    quickCheck: {
      prompt: 'An opponent has two full 20-chip barrels of Red (5) chips plus two loose Green (25) chips in front. What is their total stack?',
      options: ['250', '150', '220'],
      answerIndex: 0,
      feedback: 'Two barrels of 20 red chips = 2 × 100 = 200, plus two green 25-chips (+50) = 250 total.',
    },
  },

  // ─── COURSE 1.2: HAND RANKINGS MASTERY ──────────────────────────────────
  'lesson-1-2-1': {
    id: 'lesson-1-2-1',
    phaseNumber: 1,
    headline: 'The Foundation Tier: High Card, One Pair, Two Pair & Trips',
    summary:
      'Over 90% of Texas Holdem showdowns are decided in the bottom four hand ranks - mastering High Card, One Pair, Two Pair, and Three of a Kind immediately unlocks most pots.',
    durationMin: 5,
    sections: [
      {
        heading: 'Ranks 10 Through 7 (Weakest To Strongest)',
        paragraphs: [
          'Texas Holdem has exactly 10 official five-card hand rankings. Let us master the first four "Foundation Tier" hands cleanly - these are the hands you will make and face every single orbit.',
          'Every single hand in poker is ALWAYS exactly FIVE cards. Never four cards, never six cards. Even when you have "One Pair", the other three highest cards still complete your 5-card hand.',
        ],
        bullets: [
          '#10 High Card: No pair, no straight, no flush - ranked by your highest card down through your 5th card (e.g., A♠ K♦ J♣ 8♥ 4♠ = Ace-high).',
          '#9 One Pair: Two cards of the same rank plus 3 highest kickers (e.g., Q♠ Q♥ A♦ 9♣ 5♠ = Pair of Queens).',
          '#8 Two Pair: Two different pairs plus 1 highest kicker (e.g., K♠ K♦ 7♣ 7♥ A♠ = Kings and Sevens, Ace kicker).',
          '#7 Three of a Kind (Set or Trips): Three cards of the same rank plus 2 highest kickers (e.g., 8♠ 8♦ 8♣ A♥ T♠ = Three Eights).',
        ],
        cards: {
          hero: ['8s', '8d'],
          board: ['Kc', '8h', '7s', '4d', '2c'],
          villain: ['Ks', '7d'],
          caption: 'Three of a Kind (Set of 8s: 8-8-8-K-7) easily defeats Two Pair (Kings & Sevens: K-K-7-7-8).',
        },
      },
      {
        heading: 'Set vs. Trips - Same Rank, Huge Disguise Difference',
        paragraphs: [
          'Players call Three of a Kind by two special names depending on how it was built. If you hold a pocket pair (like 8♠ 8♦) and hit one 8 on the board, that is a "Set" - super disguised because the board looks unpaired!',
          'If the board already shows a pair (like 8♥ 8♣) and you hold one matching 8 in your hand (like A♠ 8♦), that is called "Trips". Both rank identically as Three of a Kind, but with Trips you must be slightly more careful because another player could also hold the fourth 8 with a better kicker.',
        ],
        bullets: [
          'Set = Pocket pair in your hand + 1 matching card on the board (hidden monster!).',
          'Trips = 1 card in your hand + a pair already visible on the board.',
          'Higher rank of Three of a Kind always wins (Three 9s beats Three 8s regardless of kickers).',
        ],
      },
    ],
    keyTakeaways: [
      'From weakest to strongest in the Foundation Tier: High Card < One Pair < Two Pair < Three of a Kind.',
      'A pair of Twos (2-2-6-4-3) ALWAYS beats Ace-King High Card (A-K-Q-J-9).',
      'Set (pocket pair + 1 board card) and Trips (1 hole card + board pair) are both Three of a Kind, with Sets being far better disguised.',
    ],
    mythBuster: {
      myth: 'Ace-King high beats a tiny pair of Twos because Aces and Kings are higher cards.',
      truth: 'Any One Pair - even a pair of 2s - ALWAYS beats every High Card hand, including Ace-King-Queen-Jack-Nine.',
    },
    beginnerTrap:
      'Confusing "Three Pair" as a valid hand. Poker hands use ONLY 5 cards, so there is NO such thing as Three Pair - if you pair three ranks, only your highest TWO pairs plus one single kicker count!',
    proTip:
      'Whenever a board pairs, immediately scan for Trips and Full Houses instead of assuming your One Pair is still invincible.',
    lingoSlugs: ['set', 'trips', 'top-pair-top-kicker', 'kicker'],
    quickCheck: {
      prompt: 'Which hand wins at showdown: A♠ K♦ Q♣ J♥ 9♠ (Ace High) or 2♣ 2♥ 7♦ 5♠ 3♣ (Pair of Twos)?',
      options: [
        'Pair of Twos wins - any One Pair always beats High Card.',
        'Ace High wins because it has four high cards.',
        'It is a split pot because neither hand is a straight or flush.',
      ],
      answerIndex: 0,
      feedback: 'Hand category always comes first: One Pair (#9) beats High Card (#10) every single time.',
    },
  },

  'lesson-1-2-2': {
    id: 'lesson-1-2-2',
    phaseNumber: 1,
    headline: 'The Monster Tier: Straight, Flush, Full House, Quads & Royal Flush',
    summary:
      'The top six poker hands - Straight, Flush, Full House, Four of a Kind, Straight Flush, and Royal Flush - are the rare monsters that win massive pots.',
    durationMin: 5,
    sections: [
      {
        heading: 'Ranks 6 Through 1 (Climbing To The Royal Flush)',
        paragraphs: [
          'Notice a simple pattern behind the Monster Tier: every rank is strictly harder to make statistically than the rank below it, which is why Flush beats Straight and Full House beats Flush.',
        ],
        bullets: [
          '#6 Straight: 5 consecutive ranks of mixed suits (e.g., 9♠ 8♦ 7♣ 6♥ 5♠ = Nine-high Straight). Higher top card wins.',
          '#5 Flush: Any 5 cards of the SAME suit in non-consecutive order (e.g., A♥ J♥ 9♥ 5♥ 2♥ = Ace-high Flush). Compare highest card down to 5th card.',
          '#4 Full House ("Boat"): Three of one rank + Two of another rank (e.g., K♠ K♦ K♣ 6♥ 6♠ = Kings full of Sixes). Compare the THREE-of-a-kind rank first!',
          '#3 Four of a Kind ("Quads"): All 4 cards of the same rank + 1 kicker (e.g., J♠ J♥ J♦ J♣ A♠).',
          '#2 Straight Flush: 5 consecutive cards ALL of the SAME suit (e.g., 8♦ 7♦ 6♦ 5♦ 4♦).',
          '#1 Royal Flush: The unbeatable A-K-Q-J-T Straight Flush in one suit (A♠ K♠ Q♠ J♠ T♠).',
        ],
        cards: {
          hero: ['As', 'Ks'],
          board: ['Qs', 'Js', 'Ts', '4d', '2c'],
          villain: ['Qh', 'Qd'],
          caption: 'The #1 hand in poker: Royal Flush (A♠ K♠ Q♠ J♠ T♠) crushes Villain\'s Set of Queens.',
        },
      },
      {
        heading: 'Quick Tiebreakers Inside Full Houses & Flushes',
        paragraphs: [
          'Two tiebreakers trip up beginners more than any others: Full Houses and Flushes. For a Full House, ONLY the triplet matters first - 9-9-9-2-2 ("Nines full of Twos") BEATS 8-8-8-A-A ("Eights full of Aces"), even though Aces are higher than Twos!',
          'For two Flushes of the same suit (possible when 3 or 4 cards of that suit are on the board), compare the highest card in each 5-card Flush, then the 2nd highest, and so on down to the 5th card.',
        ],
        bullets: [
          'Full House rule: Compare the 3-of-a-kind part FIRST, then the pair ONLY if both players share the same triplet.',
          'Flush beats Straight (a Flush is roughly twice as rare as a Straight).',
          'Full House beats Flush (if the board is paired, always respect a possible Full House!).',
        ],
      },
    ],
    keyTakeaways: [
      'Monster Tier order (lowest to highest): Straight < Flush < Full House < Four of a Kind < Straight Flush < Royal Flush.',
      'A Flush ALWAYS beats a Straight; a Full House ALWAYS beats a Flush.',
      'In a Full House, the three-of-a-kind rank decides the winner first (7-7-7-2-2 beats 6-6-6-A-A).',
    ],
    mythBuster: {
      myth: 'A Straight beats a Flush because getting five numbers in a row feels harder.',
      truth: 'Statistically there are 10,200 possible 5-card Straight combinations versus only 5,108 Flush combinations - a Flush is twice as rare and ALWAYS beats a Straight.',
    },
    beginnerTrap:
      'Holding a Flush on a paired board (like Q♥ 9♥ 9♣ 4♥ 2♠) and jamming all-in blindly without noticing that an opponent with Q-9 or 9-4 has a Full House that beats every Flush.',
    proTip:
      'Memorize the 10-rank ladder in both directions until you can recite it in 3 seconds: Royal → Straight Flush → Quads → Full House → Flush → Straight → Trips → Two Pair → One Pair → High Card.',
    lingoSlugs: ['the-nuts', 'monster-hand', 'paired-board', 'monotone-board'],
    quickCheck: {
      prompt: 'Player A has 7♠ 7♥ 7♦ 2♣ 2♠ (Sevens full of Twos). Player B has 6♣ 6♦ 6♥ A♠ A♦ (Sixes full of Aces). Who wins?',
      options: [
        'Player A wins - compare the three-of-a-kind rank first (Sevens beat Sixes).',
        'Player B wins because Aces are higher than Sevens.',
        'It is a split pot because both players have a Full House.',
      ],
      answerIndex: 0,
      feedback: 'Full Houses are ranked by their triplet first. Three Sevens outrank Three Sixes regardless of the lower pair.',
    },
  },

  'lesson-1-2-3': {
    id: 'lesson-1-2-3',
    phaseNumber: 1,
    headline: 'The Best 5-Card Rule: Using 2, 1, Or 0 Hole Cards',
    summary:
      'In Texas Holdem you have 7 available cards (2 hole + 5 community), and your official hand is ALWAYS the single strongest 5-card combination - using 2, 1, or even 0 of your hole cards.',
    durationMin: 4,
    sections: [
      {
        heading: 'How 2, 1, And 0 Hole Cards Work',
        paragraphs: [
          'Unlike Omaha (where you MUST use exactly two hole cards), Texas Holdem gives you total freedom across all 7 cards. Your final hand picks the single best 5 cards out of the 7, and the remaining 2 cards vanish completely.',
          'That means you can use BOTH of your hole cards + 3 board cards, JUST ONE of your hole cards + 4 board cards, OR ZERO of your hole cards ("playing the board") when all 5 community cards already form a stronger hand than anything your hole cards can improve!',
        ],
        bullets: [
          'Using 2 hole cards: Hold K♠ Q♠ on J♠ 9♠ 2♠ 7♦ 4♣ → you use K♠ Q♠ + J♠ 9♠ 2♠ for a King-high Flush.',
          'Using 1 hole card: Hold A♥ 3♦ on K♥ 9♥ 6♥ 2♥ Q♣ → you use ONLY A♥ + K♥ 9♥ 6♥ 2♥ for an Ace-high Flush (your 3♦ is ignored).',
          'Using 0 hole cards ("Playing the Board"): Hold 5♣ 4♣ on A♠ K♦ Q♥ J♣ T♠ → the board itself is a Broadway Straight! You play the exact 5 board cards and split with anyone who cannot beat A-K-Q-J-T.',
        ],
        cards: {
          hero: ['Ah', '3d'],
          board: ['Kh', '9h', '6h', '2h', 'Qc'],
          villain: ['Qh', 'Jh'],
          caption: '1-Card Flush beats 2-Card Flush! Hero uses ONLY A♥ + 4 board hearts (A-K-9-6-2) to beat Villain\'s Queen-high Flush (K-Q-J-9-6).',
        },
      },
      {
        heading: 'Always Watch Four-To-A-Flush And Four-To-A-Straight Boards',
        paragraphs: [
          'When four cards of the same suit hit the board (e.g., K♥ 9♥ 6♥ 2♥ Q♣), ANY single heart in a player\'s hand completes a five-card Flush! Beginners often assume you need two hearts in your hand - false in Texas Holdem.',
          'Similarly, when four consecutive ranks appear on the board (e.g., 9-8-7-6-2), a single Ten or a single Five completes a Straight.',
        ],
        bullets: [
          'Four hearts on board + 1 heart in hand = full 5-card Flush.',
          'Five hearts on board = everyone has at least the board Flush, and only a higher heart in hand beats the board!',
          'Never fold accidentally on a "playing the board" straight/flush if it checks down - you still get your share of the split pot!',
        ],
      },
    ],
    keyTakeaways: [
      'In Texas Holdem, you make your best 5-card hand using 2, 1, or 0 of your hole cards.',
      'A single matching card in your hand plus 4 matching cards on the board makes a valid Flush or Straight.',
      'If the 5 board cards alone make the best hand, you "play the board" - and must stay in the hand to claim your split.',
    ],
    mythBuster: {
      myth: 'You must use at least one (or both) of your hole cards to make a valid poker hand.',
      truth: 'In Texas Holdem you may use 2, 1, OR 0 hole cards. (Only Pot-Limit Omaha forces you to use exactly 2 hole cards.)',
    },
    beginnerTrap:
      'Mucking a hand at showdown on a board like A-K-Q-J-T because "I only have 4-2 and missed!" - you actually had the exact Broadway Straight on the board and threw away half the pot!',
    proTip:
      'On every river, mentally highlight your exact 5 cards out of the 7 before betting or calling so you never misread a 4-flush or 4-straight board.',
    lingoSlugs: ['split-pot', 'broadway', 'the-nuts', 'showdown'],
    quickCheck: {
      prompt: 'The board is 8♠ 7♠ 6♠ 5♠ 2♦. You hold A♠ 3♣. What is your best 5-card hand?',
      options: [
        'Ace-high Flush (A♠ 8♠ 7♠ 6♠ 5♠) using 1 hole card.',
        'No Flush - you need two Spades in your hand to make a Flush.',
        'Ace-high Straight.',
      ],
      answerIndex: 0,
      feedback: 'In Texas Holdem you can use just 1 hole card. Your A♠ combines with the four Spades on the board for an unbeatable Ace-high Flush (unless someone holds 9♠ 4♠ for a Straight Flush!).',
    },
  },

  'lesson-1-2-4': {
    id: 'lesson-1-2-4',
    phaseNumber: 1,
    headline: 'Kickers, Counterfeited Two-Pair & Split Pots (Odd-Chip Rule)',
    summary:
      'Kickers break ties on matching pairs, double-paired boards can quietly "counterfeit" small two-pair hands, and the Odd-Chip Rule awards any indivisible leftover chip to the tied player closest left of the Button.',
    durationMin: 5,
    sections: [
      {
        heading: 'How Kickers Decide Identical Pairs (And When They Tie)',
        paragraphs: [
          'When two players both make Top Pair (say both hold an Ace on A♠ 9♦ 6♣ 4♥ 2♠), their best 5-card hands compare the remaining unpaired cards ("kickers") from highest to lowest. A♣ K♦ (A-A-K-9-6) beats A♥ J♠ (A-A-J-9-6) because King outranks Jack.',
          'Now watch what happens if the board runs out big: A♠ K♦ Q♣ J♥ 3♠! If Player 1 holds A♣ 8♦ and Player 2 holds A♥ 5♠, BOTH players\' best 5-card hands are A-A-K-Q-J! Neither the 8 nor the 5 fits inside the top 5 cards - so the pot is a SPLIT POT!',
        ],
        bullets: [
          'Always build the exact 5-card hand for BOTH players - only cards inside the 5 count as kickers.',
          'Big board cards (like K-Q-J) can "chop" kickers and turn A-8 vs. A-5 into a tie.',
        ],
      },
      {
        heading: 'Counterfeited Two-Pair: The Classic Beginner Shock',
        paragraphs: [
          'Picture this exact hand: You hold A♦ 2♦ on a K♣ 7♠ 2♥ flop. You hit a pair of 2s, and on the 7♦ turn you think "Nice, Two Pair - Sevens and Twos!" Then the river lands K♠, making the final board K♣ K♠ 7♠ 7♦ 2♥.',
          'What is your best 5-card hand now? NOT "Kings, Sevens, and Twos" (that would be 6 cards!). Your best 5-card hand is K-K-7-7-A! Your pair of 2s got completely erased ("counterfeited") because the board already contains TWO higher pairs (Kings and Sevens). Now ANYONE holding an Ace splits with you - and anyone with a King has a Full House!',
        ],
        bullets: [
          'Example: Holding A♦ 2♦ on K♣ K♠ 7♠ 7♦ 2♥ gives K-K-7-7-A - your 2♦ is completely counterfeited and useless.',
          'If Opponent holds A♣ 9♠ on that same K-K-7-7-2 board, BOTH players have K-K-7-7-A and split the pot!',
          'Whenever the board pairs higher than your bottom pair, re-check your exact 5 cards immediately.',
        ],
        cards: {
          hero: ['Ad', '2d'],
          board: ['Kc', 'Ks', '7s', '7d', '2h'],
          villain: ['Ac', '9s'],
          caption: 'Counterfeited Two-Pair! Both Hero (A♦ 2♦) and Villain (A♣ 9♠) play K-K-7-7-A for a Split Pot.',
        },
      },
      {
        heading: 'Split Pots & The Official Odd-Chip Rule',
        paragraphs: [
          'When two players tie with identical 5-card hands, the dealer splits the pot evenly. What if the pot is an odd number (say 25 chips in a game whose smallest chip is 1) and cannot divide cleanly into two halves?',
          'Official TDA and casino rules use the Odd-Chip Rule: the dealer breaks down the pot to the smallest denomination chip in play, splits evenly (12 each), and awards the single leftover odd chip to the tied player seated closest clockwise (to the LEFT) of the Dealer Button - meaning Small Blind beats Big Blind, Big Blind beats UTG, and the Button gets it last.',
        ],
        bullets: [
          'Step 1: Break down chips into the smallest denomination in play.',
          'Step 2: Split equal shares to all tied winners.',
          'Step 3: Award the single remaining odd chip to the tied player in worst position (closest clockwise left of the Dealer Button).',
        ],
      },
    ],
    keyTakeaways: [
      'Only the 5 cards inside your best hand count - board cards higher than your hole cards can replace your kicker.',
      'A double-paired board higher than your pair (like K-K-7-7-2 when you hold A-2) counterfeits your small pair.',
      'In an uneven split pot, the Odd-Chip Rule awards the extra chip to the tied player closest clockwise (left) of the Dealer Button.',
    ],
    mythBuster: {
      myth: 'Holding A-2 on K-K-7-7-2 beats A-9 because A-2 paired the Deuce on the board.',
      truth: 'Both hands play K-K-7-7-A! Your pair of Twos was counterfeited by the higher Kings and Sevens on the board, resulting in an exact split pot.',
    },
    beginnerTrap:
      'Calling a huge river bet with a counterfeited two-pair like 6-5 on Q-Q-9-9-5 thinking you have "two pair" when your 5s no longer even play.',
    proTip:
      'Before calling any river bet on a double-paired board, speak your exact 5-card hand silently in your head - if neither hole card improves the board pairs, you only hold kicker value.',
    lingoSlugs: ['kicker', 'counterfeited', 'split-pot', 'odd-chip-rule'],
    quickCheck: {
      prompt: 'The board is K♣ K♠ 7♠ 7♦ 2♥. Hero holds A♦ 2♦ and Villain holds A♣ 9♠. Who wins?',
      options: [
        'Split pot - both players play K-K-7-7-A because Hero\'s pair of 2s is counterfeited.',
        'Hero wins with three pair (Kings, Sevens, and Twos).',
        'Villain wins because 9 is higher than 2.',
      ],
      answerIndex: 0,
      feedback: 'Only 5 cards play: K-K-7-7-A for both players! Neither the 2 nor the 9 fits in the 5-card hand, so they chop the pot.',
    },
  },

  'lesson-1-2-5': {
    id: 'lesson-1-2-5',
    phaseNumber: 1,
    headline: 'The Wheel Straight (A-2-3-4-5), Broadway & Suit-Equality Myths',
    summary:
      'The Ace can play high in the Broadway straight (A-K-Q-J-T) OR low in the Wheel straight (A-2-3-4-5), but straights NEVER wrap around the corner (Q-K-A-2-3 is invalid).',
    durationMin: 4,
    sections: [
      {
        heading: 'The Two Special Straights: Broadway & The Wheel',
        paragraphs: [
          'The Ace is unique because it sits at BOTH ends of the straight ladder - but never in the middle.',
          'At the top sits "Broadway" (A-K-Q-J-T), the highest possible straight. At the very bottom sits "The Wheel" or "Bicycle" (5-4-3-2-A), where the Ace acts as a 1. Notice that the Wheel is a FIVE-high straight - NOT an Ace-high straight! That means 6-5-4-3-2 (Six-high straight) beats A-2-3-4-5 every time.',
        ],
        bullets: [
          'Broadway Straight = A-K-Q-J-T (strongest straight; Ace plays high).',
          'Wheel Straight = 5-4-3-2-A (weakest straight; Ace plays low as a 1, so it is ranked Five-high).',
          'NO WRAP-AROUND STRAIGHTS: K-A-2-3-4 or Q-K-A-2-3 is NOT a straight - it is just Ace-High!',
        ],
        cards: {
          hero: ['As', '4d'],
          board: ['5c', '3h', '2s', 'Kd', '9c'],
          villain: ['6h', '4c'],
          caption: 'Hero makes the Wheel (5-4-3-2-A), but Villain\'s Six-high Straight (6-5-4-3-2) wins!',
        },
      },
      {
        heading: 'Clearing Up Two Last Ranking Myths',
        paragraphs: [
          'Myth Check #1: "Does a Spade Wheel beat a Heart Wheel?" No - suits NEVER break ties. Two identical straights always split the pot (unless one is a Straight Flush of all five cards in one suit!).',
          'Myth Check #2: "Can my 6-card straight beat a 5-card straight?" No - poker only counts your top 5 consecutive cards. If the board is 8-7-6-5-2 and you hold 9-4, your hand is simply a 9-high straight (9-8-7-6-5).',
        ],
        bullets: [
          'Wheel Straight Flush (A♠ 2♠ 3♠ 4♠ 5♠) is called a "Steel Wheel" - a genuine Straight Flush (#2 hand rank!).',
          'Never celebrate Q-K-A-2-3 - straights stop hard at the Ace on both ends.',
        ],
      },
    ],
    keyTakeaways: [
      'Broadway (A-K-Q-J-T) is the highest straight; the Wheel (5-4-3-2-A) is the lowest straight.',
      'Because the Ace plays as a 1 in the Wheel, any 6-high straight (6-5-4-3-2) beats the Wheel.',
      'Wrap-around combinations like Q-K-A-2-3 are NOT valid straights in Texas Holdem.',
    ],
    mythBuster: {
      myth: 'A-2-3-4-5 beats 6-5-4-3-2 because it contains an Ace - or K-A-2-3-4 counts as a wrap-around straight.',
      truth: 'In A-2-3-4-5, the Ace acts as a 1 (making it a 5-high straight, beaten by 6-5-4-3-2), and wrap-around straights like K-A-2-3-4 do not exist.',
    },
    beginnerTrap:
      'Betting all-in with A-3 on a 5-4-2-K-9 board thinking your Wheel is "the nuts" when any player holding a single 6 holds a higher Six-high straight.',
    proTip:
      'Whenever you hold an Ace on a low board (5-4-3-2), always scan whether a 6 completes a bigger straight before calling massive river raises.',
    lingoSlugs: ['wheel', 'broadway', 'the-nuts', 'split-pot'],
    quickCheck: {
      prompt: 'Which of these is a valid Texas Holdem straight?',
      options: [
        '5♠ 4♥ 3♦ 2♣ A♠ (The Wheel)',
        'Q♠ K♦ A♣ 2♥ 3♠ (Wrap-around)',
        'K♥ A♦ 2♠ 3♣ 4♥ (Around-the-corner)',
      ],
      answerIndex: 0,
      feedback: 'The Wheel (5-4-3-2-A) is valid with the Ace acting as 1. Wrap-around straights passing through the Ace are never legal.',
    },
  },

  // ─── COURSE 1.3: ANATOMY OF A HAND: STREETS & ACTIONS ───────────────────
  'lesson-1-3-1': {
    id: 'lesson-1-3-1',
    phaseNumber: 1,
    headline: 'Forced Bets: Dealer Button, Small Blind, Big Blind & BB Ante',
    summary:
      'Before a single card is dealt, the Dealer Button sets the table clock and the two seats to its left post the forced Small Blind and Big Blind so every hand has chips worth fighting for.',
    durationMin: 4,
    sections: [
      {
        heading: 'Why Forced Bets Exist',
        paragraphs: [
          'Imagine poker with zero forced bets: everyone could sit silently for four hours waiting for Pocket Aces, and nobody would ever win a chip! Forced bets ("blinds" and "antes") seed the pot before the deal so players have a real incentive to contest pots every orbit.',
          'A round white disk called the Dealer Button (BTN) rotates ONE seat clockwise after every single hand so every player pays the exact same blinds over time.',
        ],
        bullets: [
          'Dealer Button (BTN): Marks the nominal dealer (even in casinos with a paid house dealer) and shifts 1 seat clockwise after every hand.',
          'Small Blind (SB): Seated immediately clockwise (left) of the Button; posts HALF a full blind before cards are dealt.',
          'Big Blind (BB): Seated two spots left of the Button; posts ONE FULL blind before cards are dealt.',
          'Big Blind Ante (BBA): Standard in modern tournaments - instead of every player fumbling to toss in small antes, the Big Blind posts one single combined ante equal to 1 BB for the entire table.',
        ],
        tableHighlight: {
          seats: ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
          active: ['BTN', 'SB', 'BB'],
          note: 'BTN marks the clock; SB posts 0.5 BB; BB posts 1 BB (+ BB Ante in tournaments).',
        },
      },
      {
        heading: 'Blinds Are "Live" Bets, Antes Are "Dead" Money',
        paragraphs: [
          'There is a key mechanical difference between your Big Blind and a Big Blind Ante. Your 1 BB Big Blind counts toward calling any raise - if someone raises to 3 BB, you only need to add 2 more BB to call.',
          'By contrast, an Ante goes straight into the dead center pot and does NOT count toward your calling price. When blinds are 500/1,000 with a 1,000 BB Ante, the Big Blind puts 1,000 in the dead pot and 1,000 in front as their live blind.',
        ],
        bullets: [
          'If everyone folds to the Big Blind, the Big Blind wins the pot uncontested without showing cards.',
          'If everyone just limps (calls 1 BB) to the Big Blind, the Big Blind gets an "option" to check for free OR raise!',
        ],
      },
    ],
    keyTakeaways: [
      'The Dealer Button moves one seat clockwise after every hand so blind obligations stay completely fair.',
      'Small Blind sits 1 left of the Button (0.5 BB); Big Blind sits 2 left of the Button (1 BB).',
      'In modern tournaments, the Big Blind also posts a single Big Blind Ante (dead money) to speed up the game.',
    ],
    mythBuster: {
      myth: 'Once you put your Big Blind in, you "already paid" so you should defend every trash hand like 9-2 offsuit.',
      truth: 'Your posted blind belongs to the pot already - defending junk hands out of position against raises loses far more chips long-term than folding.',
    },
    beginnerTrap:
      'Forgetting to post your blind when the Button passes you at a live table - keep an eye on the white Dealer Button so your blind is out smoothly before the dealer pitches cards.',
    proTip:
      'Always check whether a tournament uses a Big Blind Ante before playing your first orbit - the extra dead money in the pot rewards stealing blinds wider from late seats.',
    lingoSlugs: ['dealer-button', 'small-blind', 'big-blind', 'ante'],
    quickCheck: {
      prompt: 'In a 1/2 cash game, you are in the Big Blind (2 chips posted) and the Cutoff raises to 6 chips. How many MORE chips must you put in to call?',
      options: ['4 more chips (total 6)', '6 more chips (total 8)', '2 more chips (total 4)'],
      answerIndex: 0,
      feedback: 'Your Big Blind is a live bet! You already have 2 chips in front of you, so you add 4 more to match the 6-chip raise.',
    },
  },

  'lesson-1-3-2': {
    id: 'lesson-1-3-2',
    phaseNumber: 1,
    headline: 'The 4 Streets: Preflop, Flop (3), Turn (1), River (1) & Burn Cards',
    summary:
      'Every full Texas Holdem hand unfolds across four structured betting streets - Preflop, Flop, Turn, and River - with the dealer discarding one protective Burn Card before each community reveal.',
    durationMin: 4,
    sections: [
      {
        heading: 'Walking Through All Four Streets In Order',
        paragraphs: [
          'Think of a Texas Holdem hand as a four-act movie. Each act reveals new community cards followed by one complete round of clockwise betting:',
        ],
        bullets: [
          'Street 1 - Preflop: Each player gets 2 private hole cards face-down (dealt one at a time starting with the Small Blind). First betting round runs.',
          'Street 2 - The Flop: Dealer burns 1 card face-down, then deals 3 community cards face-up simultaneously. Second betting round runs.',
          'Street 3 - The Turn (Fourth Street): Dealer burns 1 card face-down, then deals 1 community card face-up (4 total on board). Third betting round runs.',
          'Street 4 - The River (Fifth Street): Dealer burns 1 card face-down, then deals the 5th and final community card face-up. Final betting round runs, followed by Showdown if 2+ players remain.',
        ],
        cards: {
          hero: ['Js', 'Ts'],
          board: ['Qs', '9d', '4s', '2c', '8h'],
          caption: 'Flop (Q♠ 9♦ 4♠) → Turn (2♣) → River (8♥) completes Hero\'s Queen-high Straight (Q-J-T-9-8)!',
        },
      },
      {
        heading: 'Why Dealers Always Burn A Card',
        paragraphs: [
          'Beginners often wonder why the dealer slides the top card of the deck face-down underneath the discard pile right before the Flop, Turn, and River. That card is called a "Burn Card".',
          'Burning prevents anyone from gaining an unfair edge if the back of the top card accidentally got scratched, bent, or flashed while the deck sat on the table during betting. Exactly 3 burn cards are dealt in every hand that reaches the river - and burn cards NEVER enter play.',
        ],
        bullets: [
          '3 Burn Cards per full hand: 1 before the Flop, 1 before the Turn, 1 before the River.',
          'In live games, never ask to see the burn cards or undealt cards ("rabbit hunting").',
          'A betting round ends only when every active player has either folded or matched the exact same total bet for that street.',
        ],
      },
    ],
    keyTakeaways: [
      'The 4 streets are Preflop (2 hole cards), Flop (3 board cards), Turn (4th board card), and River (5th board card).',
      'The dealer burns 1 card face-down before the Flop, Turn, and River (3 burn cards total) for card security.',
      'A hand can end on ANY street if all opponents fold to a bet or raise.',
    ],
    mythBuster: {
      myth: 'Burning cards changes your odds of hitting a flush or straight.',
      truth: 'An unseen burn card is mathematically identical to any other unseen card left in the deck - it never hurts or helps your true odds.',
    },
    beginnerTrap:
      'Forgetting that once the River card lands, there are ZERO cards left to come - calling a river bet with an incomplete draw (like four spades) can NEVER improve.',
    proTip:
      'Pause for two calm seconds whenever a new street hits the felt: ask "Did that card complete a flush, complete a straight, or pair the board?" before you touch your chips.',
    lingoSlugs: ['flop', 'turn', 'river', 'burn-card'],
    quickCheck: {
      prompt: 'How many total community cards and burn cards have been dealt when a hand reaches the River?',
      options: [
        '5 community cards and 3 burn cards',
        '5 community cards and 5 burn cards',
        '3 community cards and 1 burn card',
      ],
      answerIndex: 0,
      feedback: 'Flop (3) + Turn (1) + River (1) = 5 community cards, preceded by 1 burn card per community reveal = 3 burn cards total.',
    },
  },

  'lesson-1-3-3': {
    id: 'lesson-1-3-3',
    phaseNumber: 1,
    headline: 'The 5 Legal Actions: Check, Bet, Call, Raise & Fold',
    summary:
      'On your turn, every poker decision in the world boils down to at most three legal choices pulled from five core actions: Check, Bet, Call, Raise, and Fold.',
    durationMin: 4,
    sections: [
      {
        heading: 'Action Menu A - When NOBODY Has Bet Yet On This Street',
        paragraphs: [
          'When it is your turn and you owe zero extra chips to stay in the hand (for example, first to act on the flop, or in the Big Blind preflop when nobody raised), you have two clean choices:',
        ],
        bullets: [
          'Check: Pass the action clockwise without putting any chips in, while staying in the hand for free. (Signaled live by tapping the felt gently twice or saying "Check".)',
          'Bet: Put the first wager on this street into the pot (at least 1 Big Blind), forcing every remaining player to Call, Raise, or Fold.',
        ],
      },
      {
        heading: 'Action Menu B - When Someone HAS Already Bet Or Raised',
        paragraphs: [
          'Once a bet is live on the current street (including facing the Big Blind preflop!), you can NO LONGER Check. You must choose one of three options:',
        ],
        bullets: [
          'Fold: Surrender your cards face-down and forfeit any chips you already put into the pot. You owe nothing further.',
          'Call: Match the exact current bet amount to stay in the hand without increasing the wager.',
          'Raise: Match the current bet AND add an additional legal increment on top (all the way up to All-In in No-Limit Holdem!).',
        ],
      },
      {
        heading: 'Never Fold When You Can Check For Free!',
        paragraphs: [
          'One classic brand-new beginner mistake is folding out of habit in the Big Blind when everyone only limped - or folding on the flop when nobody bet! If checking is legal, ALWAYS take your free card. You might flop a miracle two-pair or trips for zero extra chips.',
        ],
        bullets: [
          'Check-Raising IS 100% legal in every casino, home game, and online table (checking first, then raising if someone bets behind you).',
          'Never say "I see your 10 and raise you 10" like in old movies - that is an illegal string bet! Simply say "Raise to 20."',
        ],
      },
    ],
    keyTakeaways: [
      'Facing NO bet: you may Check or Bet (never fold when a free check is available!).',
      'Facing a bet or raise: you may Fold, Call, or Raise.',
      'Check-raising is completely legal and a core weapon in Texas Holdem.',
    ],
    mythBuster: {
      myth: 'Check-raising is rude or banned in friendly poker rooms.',
      truth: 'Check-raising is 100% legal in every standard casino, tournament, home game, and online platform worldwide.',
    },
    beginnerTrap:
      'Saying "Call" when you meant to raise - remember, Verbal Is Binding! Once the word "Call" leaves your mouth, you cannot add extra chips to raise.',
    proTip:
      'Practice speaking one crisp phrase before moving chips: "Check", "Bet 15", "Call", "Raise to 40", or "Fold". Clear speech eliminates 99% of rookie mistakes.',
    lingoSlugs: ['check-raise', 'verbal-is-binding', 'string-bet', 'all-in'],
    quickCheck: {
      prompt: 'You are in the Big Blind preflop. Two players limp (call 1 BB), the Small Blind folds, and action reaches you. What is your worst possible mistake?',
      options: [
        'Folding your hand - you can Check and see the flop completely for free!',
        'Checking your hand with 7-3 offsuit.',
        'Raising with Pocket Kings.',
      ],
      answerIndex: 0,
      feedback: 'Never fold when you have a free Check! Seeing the flop for zero extra chips always has positive value.',
    },
  },

  'lesson-1-3-4': {
    id: 'lesson-1-3-4',
    phaseNumber: 1,
    headline: 'All-In Mechanics, Effective Stacks & Side Pot Payout Order',
    summary:
      'You can never be forced out of a hand because you have fewer chips - going All-In protects your right to the Main Pot, while deeper players contest a Side Pot that is ALWAYS settled BEFORE the Main Pot.',
    durationMin: 5,
    sections: [
      {
        heading: 'Effective Stack & Table Stakes Protection',
        paragraphs: [
          'Modern poker uses "Table Stakes": you can only wager the chips sitting in front of you when the hand begins. Nobody can pull extra chips out of their pocket mid-hand to bully a shorter stack out of a pot.',
          'When two players clash heads-up - say you have 200 chips and Opponent has 60 chips - the "Effective Stack" is 60 chips. If Opponent shoves all-in for 60 and you call, your extra 140 chips stay safely in front of you.',
        ],
        bullets: [
          'Effective Stack = the SMALLER stack in a two-player confrontation.',
          'Once you are All-In, no later betting can ever force you to fold - you are guaranteed to see the final River and Showdown.',
        ],
      },
      {
        heading: 'How Main Pots & Side Pots Work (3-Way Example)',
        paragraphs: [
          'Now suppose THREE players go all-in on the same hand: Player A (Short Stack) has 50 chips, Player B has 150 chips, and Player C has 150 chips.',
          'Step 1 - Main Pot: Every player contributes up to the shortest all-in (50 each × 3 players = 150 chips). All three players (A, B, and C) can win this 150-chip Main Pot.',
          'Step 2 - Side Pot: Player B and Player C each have 100 chips left over (100 × 2 = 200 chips). Those 200 chips form a separate Side Pot contested ONLY by Player B and Player C. Player A cannot win the Side Pot because Player A did not risk those chips.',
        ],
        bullets: [
          'Main Pot (150 chips): Eligible winners = A, B, and C.',
          'Side Pot (200 chips): Eligible winners = ONLY B and C.',
          'CRITICAL PAYOUT ORDER: At showdown, the dealer ALWAYS settles the OUTER SIDE POT FIRST, and awards the MAIN POT LAST!',
        ],
        chips: [
          { denomination: 25, count: 6, label: 'Main Pot = 150 (A, B, C)' },
          { denomination: 25, count: 8, label: 'Side Pot = 200 (B & C ONLY - Paid 1st!)' },
        ],
      },
      {
        heading: 'Why The Side Pot Is Always Paid First',
        paragraphs: [
          'Why do dealers always award the Side Pot before the Main Pot? Clarity and game integrity! Suppose Player A (the short stack) holds the absolute nuts (Quads), Player B holds a Flush, and Player C holds Two Pair.',
          'By settling the Side Pot first, Player B and Player C compare hands cleanly: Player B\'s Flush wins the 200-chip Side Pot, and Player C mucks. Then Player B compares against Player A for the 150-chip Main Pot, and Player A\'s Quads take the Main Pot. Working outside-in ensures nobody prematurely mucks a live Side-Pot winner!',
        ],
        bullets: [
          'Always pay Side Pots from outermost (fewest players) inward to the Main Pot (most players).',
          'Never throw away your cards just because the short-stacked All-In player flipped over the nuts - you can STILL win the entire Side Pot!',
        ],
      },
    ],
    keyTakeaways: [
      'Going All-In guarantees you see Showdown for the Main Pot - you can never be priced out mid-hand.',
      'Extra bets between deeper stacks automatically move into a Side Pot that the short stack cannot win.',
      'Dealers ALWAYS award the Side Pot FIRST and the Main Pot LAST so deeper players never mistakenly muck a Side-Pot winner.',
    ],
    mythBuster: {
      myth: 'If you have fewer chips than your opponent\'s bet, you must fold or borrow chips from your pocket.',
      truth: 'Table Stakes law protects you: you simply call All-In with your remaining stack and remain eligible for the entire Main Pot.',
    },
    beginnerTrap:
      'Mucking your cards in frustration when the short stack flips over Aces - wait! You might still crush the other deep-stacked player and win the bigger Side Pot!',
    proTip:
      'When a short stack is already all-in and a side pot is live between you and another player, avoid bluffing dry air into an empty side pot unless you can genuinely make the deeper opponent fold.',
    lingoSlugs: ['all-in', 'effective-stack', 'side-pot', 'showdown'],
    quickCheck: {
      prompt: 'Three players are all-in: Short Stack (50), Deep B (150), Deep C (150). At showdown, which pot does the dealer settle and award FIRST?',
      options: [
        'The 200-chip Side Pot between Deep B and Deep C first, then the 150-chip Main Pot last.',
        'The 150-chip Main Pot first, then the Side Pot.',
        'Both pots are combined and whoever has the best hand wins all 350 chips.',
      ],
      answerIndex: 0,
      feedback: 'Official rules always settle outer Side Pots first and move inward to the Main Pot last, preventing anyone from accidentally mucking a winning Side-Pot hand.',
    },
  },

  'lesson-1-3-5': {
    id: 'lesson-1-3-5',
    phaseNumber: 1,
    headline: 'Minimum Bet & Minimum Re-Raise Increment Math',
    summary:
      'A minimum bet is always 1 Big Blind, and a minimum raise must add at least the EXACT INCREMENT of the previous bet or raise on that street - NOT double the total bet!',
    durationMin: 4,
    sections: [
      {
        heading: 'The Increment Rule (The Math Most Beginners Get Wrong)',
        paragraphs: [
          'In No-Limit Texas Holdem, you can always raise as large as your entire stack (All-In), but there is a strict floor on the SMALLEST legal raise. Here is the one simple formula that covers every street:',
          'Minimum Re-Raise = Current Bet + Previous Raise Increment. Notice the word "Increment" (how much the bet INCREASED), NOT "multiply by 2"!',
        ],
        bullets: [
          'Minimum Opening Bet on any postflop street = 1 Big Blind (e.g., 2 chips in a 1/2 game).',
          'Preflop Example: Blinds are 1/2. UTG raises to 10. How much did UTG raise BY? 10 − 2 = +8 increment!',
          'Therefore, the minimum legal 3-bet is 10 + 8 = 18 chips - NOT 20 chips!',
          'Postflop Example: On the flop, Player A bets 10. Player B raises to 35 (an increment of 35 − 10 = +25). Player C\'s minimum legal re-raise is 35 + 25 = 60 chips - NOT 70!',
        ],
        chips: [
          { denomination: 2, count: 1, label: 'BB = 2' },
          { denomination: 10, count: 1, label: 'Open = 10 (+8 increment)' },
          { denomination: 18, count: 1, label: 'Min 3-Bet = 18 (10 + 8!)' },
        ],
      },
      {
        heading: 'Short All-In Exceptions (Bonus Rule To Know)',
        paragraphs: [
          'What if a player only has 13 chips total and goes All-In over UTG\'s 10-chip raise? Going All-In is ALWAYS legal even when it is less than a full minimum raise (+3 instead of +8).',
          'However, under official TDA/casino rules, an incomplete short All-In does NOT reopen betting for a player who already acted (for example, UTG cannot re-raise again after everyone else merely calls the tiny 3-chip shove).',
        ],
        bullets: [
          'Going All-In is ALWAYS legal for any remaining chip amount.',
          'An incomplete All-In (smaller than a full raise increment) does not reopen raising for players who already acted on that street.',
          'Online tables like Smarter.Poker Club Arena enforce exact min-raise buttons automatically so you can watch the math in action.',
        ],
      },
    ],
    keyTakeaways: [
      'Minimum bet on any street is 1 Big Blind.',
      'Minimum raise = Current Bet + the size of the previous raise increment (e.g., BB 2 → open 10 (+8) → min 3-bet is 18, NOT 20).',
      'Going All-In for less than a full raise is always legal, but does not reopen betting for players who already acted.',
    ],
    mythBuster: {
      myth: 'A minimum raise always means doubling the previous player\'s total bet.',
      truth: 'Doubling only matches the increment on the very first bet of a street (0 → 10 → 20). Once a raise occurs (2 → 10, increment +8), the min re-raise adds the increment (10 + 8 = 18).',
    },
    beginnerTrap:
      'Attempting to min-raise by throwing in an illegal half-increment live - the dealer will make you complete the full legal minimum raise!',
    proTip:
      'If you ever want to make a minimum raise live and are unsure of the exact arithmetic, simply say "Min-raise" clearly - the dealer will calculate the exact legal total for you.',
    lingoSlugs: ['min-raise', '3-bet', 'all-in', 'big-blind'],
    quickCheck: {
      prompt: 'In a 1/2 game, UTG raises to 10 (an increment of +8 over the 2 Big Blind). What is the smallest legal 3-bet?',
      options: ['18 chips (10 + 8)', '20 chips (10 × 2)', '12 chips (10 + 2)'],
      answerIndex: 0,
      feedback: 'The previous raise increment was 10 − 2 = 8. Add that increment to the current bet: 10 + 8 = 18 chips.',
    },
  },

  // ─── COURSE 1.4: TABLE POSITIONS & CLOCKWISE FLOW ───────────────────────
  'lesson-1-4-1': {
    id: 'lesson-1-4-1',
    phaseNumber: 1,
    headline: 'Every Seat Name: 6-Max (UTG, HJ, CO, BTN, SB, BB) & 9-Max',
    summary:
      'Poker seats are named relative to the moving Dealer Button - learn the 6 core seats of 6-Max first, then simply add three extra early seats to understand 9-Max Full Ring.',
    durationMin: 4,
    sections: [
      {
        heading: 'The 6-Max Table (Master These 6 Names First)',
        paragraphs: [
          'Seat positions rotate clockwise every single hand right along with the Dealer Button. You are NOT permanently "Seat 4" - you are whatever position sits relative to the Button on THIS hand.',
          'In clockwise preflop action order, here are the 6 seats of a standard 6-Max table (the exact format used most widely in online Club Arena cash games):',
        ],
        bullets: [
          '1. UTG (Under The Gun): Immediately left of the Big Blind - acts FIRST preflop.',
          '2. HJ (Hijack): Two seats right of the Button - middle/late transition seat.',
          '3. CO (Cutoff): Immediately right of the Button - second-best seat at the table.',
          '4. BTN (Dealer Button): Best seat at the table - acts LAST on Flop, Turn, and River.',
          '5. SB (Small Blind): One seat left of the Button - posts 0.5 BB, acts FIRST postflop.',
          '6. BB (Big Blind): Two seats left of the Button - posts 1 BB, acts LAST preflop.',
        ],
        tableHighlight: {
          seats: ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
          active: ['UTG', 'CO', 'BTN'],
          note: '6-Max clockwise preflop order: UTG → HJ → CO → BTN → SB → BB.',
        },
      },
      {
        heading: 'Scaling Up To 9-Max Full Ring (Live Casinos)',
        paragraphs: [
          'Live casino tables usually seat 9 players ("Full Ring"). Do NOT memorize a brand-new map - Full Ring simply keeps the exact same last 5 seats (HJ, CO, BTN, SB, BB) and inserts three extra early/middle seats right after UTG!',
        ],
        bullets: [
          'Early Position (EP): UTG, UTG+1, UTG+2 (tightest seats at the table).',
          'Middle Position (MP): Lojack (LJ) and Hijack (HJ).',
          'Late Position (LP): Cutoff (CO) and Dealer Button (BTN).',
          'Blinds: Small Blind (SB) and Big Blind (BB).',
        ],
        tableHighlight: {
          seats: ['UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
          active: ['UTG', 'UTG+1', 'UTG+2', 'LJ'],
          note: '9-Max adds UTG+1, UTG+2, and Lojack (LJ) ahead of Hijack - the final 5 seats never change!',
        },
      },
    ],
    keyTakeaways: [
      'Your position changes every hand as the Dealer Button rotates clockwise.',
      '6-Max seats in preflop order: UTG → HJ → CO → BTN → SB → BB.',
      '9-Max simply inserts UTG+1, UTG+2, and Lojack (LJ) before the Hijack.',
    ],
    mythBuster: {
      myth: 'Seat numbers stamped on the felt (Seat 1, Seat 5, Seat 9) determine your strategic position.',
      truth: 'Only your distance from the moving Dealer Button determines your position - Seat 1 is UTG on one hand and the Button three hands later.',
    },
    beginnerTrap:
      'Counting seats forward from Seat 1 instead of counting backward from the Button! Always locate the white Dealer Button first - CO is 1 right, HJ is 2 right, LJ is 3 right, SB is 1 left, BB is 2 left.',
    proTip:
      'At the start of EVERY hand, glance at the Dealer Button BEFORE peeking at your two hole cards - your position determines whether your cards are playable.',
    lingoSlugs: ['under-the-gun', 'hijack', 'cutoff', 'dealer-button', 'six-max'],
    quickCheck: {
      prompt: 'Which seat sits immediately to the RIGHT of the Dealer Button?',
      options: ['Cutoff (CO)', 'Small Blind (SB)', 'Under The Gun (UTG)'],
      answerIndex: 0,
      feedback: 'Going backward (counter-clockwise) from the Button: Cutoff (1 right), Hijack (2 right). Small Blind is 1 seat LEFT (clockwise) of the Button.',
    },
  },

  'lesson-1-4-2': {
    id: 'lesson-1-4-2',
    phaseNumber: 1,
    headline: 'Why Action Order Shifts After The Flop',
    summary:
      'Preflop starts left of the Big Blind (UTG) because the blinds already posted forced bets, while EVERY postflop street shifts to start immediately left of the Dealer Button (Small Blind first, Button last).',
    durationMin: 4,
    sections: [
      {
        heading: 'The One-Time Shift Between Preflop And Flop',
        paragraphs: [
          'Almost every brand-new player gets tripped up once by this exact question: "Wait - why did the Big Blind act last preflop, yet suddenly acts near first on the flop?"',
          'Here is the clean logic: Preflop, the Small Blind and Big Blind ALREADY put forced bets into the pot, so the first player who has not paid anything yet - Under The Gun (UTG) - must act first, and the Big Blind gets the final preflop turn.',
          'Once the Flop hits, the betting slate wipes completely clean to zero! From the Flop onward (Flop, Turn, AND River), action ALWAYS starts with the first active player clockwise to the LEFT of the Dealer Button - Small Blind first, Big Blind second, and the Dealer Button dead LAST.',
        ],
        bullets: [
          'Preflop Order: UTG → HJ → CO → BTN → SB → BB (UTG first, BB last).',
          'Flop / Turn / River Order: SB → BB → UTG → HJ → CO → BTN (SB first, BTN last).',
          'If SB folded preflop, then BB acts first postflop; if SB and BB both folded, the earliest remaining seat acts first.',
        ],
        tableHighlight: {
          seats: ['SB', 'BB', 'UTG', 'HJ', 'CO', 'BTN'],
          active: ['SB', 'BTN'],
          note: 'Postflop clockwise shift: Small Blind acts FIRST; Dealer Button acts LAST on Flop, Turn, and River.',
        },
      },
      {
        heading: 'How To Never Act Out Of Turn During The Shift',
        paragraphs: [
          'After preflop betting finishes and the dealer spreads the three flop cards, take one half-second to trace clockwise starting from the Dealer Button. That single glance tells you instantly who acts first on the flop - and stops you from accidentally checking or betting out of turn.',
        ],
        bullets: [
          'Preflop anchor = Big Blind (action starts left of BB).',
          'Postflop anchor = Dealer Button (action starts left of BTN).',
          'The Button is NEVER out of position postflop against anyone at the table.',
        ],
      },
    ],
    keyTakeaways: [
      'Preflop starts left of the Big Blind (UTG first, BB last).',
      'Flop, Turn, and River ALL start left of the Dealer Button (SB first, BTN last).',
      'Checking the Dealer Button location right as the flop lands prevents acting out of turn.',
    ],
    mythBuster: {
      myth: 'Whoever raised preflop has to act first on the flop.',
      truth: 'Action order NEVER depends on who raised preflop - it strictly follows clockwise seating starting immediately left of the Dealer Button.',
    },
    beginnerTrap:
      'Raising from the Button preflop, getting called by the Big Blind, and immediately tossing out a flop continuation bet before the Big Blind has checked! Wait for the Big Blind to act first.',
    proTip:
      'When you are on the Button and the flop lands, physically rest your hands still until every earlier seat checks or bets - patience looks instantly pro.',
    lingoSlugs: ['dealer-button', 'small-blind', 'under-the-gun', 'acting-out-of-turn'],
    quickCheck: {
      prompt: 'Cutoff raises preflop and only the Big Blind calls. Who acts FIRST on the Flop?',
      options: [
        'Big Blind - postflop action starts immediately clockwise from the Dealer Button.',
        'Cutoff - because Cutoff was the preflop raiser.',
        'Whoever wants to bet first.',
      ],
      answerIndex: 0,
      feedback: 'Postflop action always starts with the first active seat left of the Button. Between Big Blind and Cutoff, Big Blind acts first on every postflop street.',
    },
  },

  'lesson-1-4-3': {
    id: 'lesson-1-4-3',
    phaseNumber: 1,
    headline: 'In Position (IP) vs. Out Of Position (OOP): The Information Edge',
    summary:
      'Acting AFTER your opponent ("In Position") is poker\'s greatest built-in superpower: you watch their decision first, control the pot size, take free cards, and bluff with surgical accuracy.',
    durationMin: 4,
    sections: [
      {
        heading: 'What In Position (IP) Actually Gives You',
        paragraphs: [
          'Imagine playing Rock-Paper-Scissors where your opponent has to show their hand ONE SECOND BEFORE you pick yours. You would win nearly every single time! That is exactly what playing In Position (IP) gives you across the Flop, Turn, and River.',
          'When you are Out Of Position (OOP), you have to act in the dark - guessing whether your opponent has a monster, a draw, or nothing. When you are In Position (IP), you see whether they check (signaling weakness or caution) or bet (and what size they chose!) BEFORE committing a single chip.',
        ],
        bullets: [
          '1. Free Information: You always see your opponent\'s check or bet size before making your choice.',
          '2. Pot Control: Holding a medium pair, you can check back for free to keep the pot small and reach showdown safely.',
          '3. Free Cards For Draws: When your opponent checks to your flush draw, you can check back and see the turn or river for ZERO chips.',
          '4. Value & Bluff Precision: You decide whether to build a 3-street pot with monsters or punish weakness when opponents check twice.',
        ],
        tableHighlight: {
          seats: ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
          active: ['CO', 'BTN'],
          note: 'BTN is ALWAYS In Position postflop; CO is IP against everyone except BTN.',
        },
      },
      {
        heading: 'Same Cards, Totally Different Value',
        paragraphs: [
          'Hold Q♠ J♠ in Under The Gun (OOP against almost everyone) versus holding Q♠ J♠ on the Button (IP against everyone). On the Button, Q♠ J♠ is a massive moneymaker. Out of position in the Small Blind against a Cutoff raise, the exact same two cards are far trickier to navigate.',
          'Poker is not just "what two cards do I have?" - it is ALWAYS "what two cards do I have, AND am I In Position or Out Of Position?"',
        ],
        bullets: [
          'IP = Acting AFTER your opponent on Flop, Turn, and River.',
          'OOP = Acting BEFORE your opponent on Flop, Turn, and River.',
          'Position is relative: Cutoff is IP against UTG, but OOP against the Button!',
        ],
      },
    ],
    keyTakeaways: [
      'In Position (IP) means acting last on postflop streets with full information on your opponent\'s action.',
      'IP grants free cards for draws, effortless pot control with medium hands, and cleaner bluffs and value bets.',
      'Because Out Of Position (OOP) forces decisions in the dark, require stronger hands when playing OOP.',
    ],
    mythBuster: {
      myth: 'Good cards beat position - a playable hand like K-J offsuit should be played the same from every seat.',
      truth: 'Position shifts expected profit dramatically: K-J offsuit prints chips on the Button but bleeds chips when cold-called Out Of Position from the Small Blind.',
    },
    beginnerTrap:
      'Calling lots of preflop raises from the Small Blind because "it is half a blind cheaper!" - that tiny 0.5 BB discount traps you Out Of Position for all three postflop streets.',
    proTip:
      'Whenever you are unsure whether to enter a marginal preflop pot, let position be your tiebreaker: lean Play when In Position, lean Fold when Out Of Position.',
    lingoSlugs: ['in-position', 'out-of-position', 'pot-control', 'check-back'],
    quickCheck: {
      prompt: 'Which advantage belongs ONLY to the player who is In Position (acting last postflop)?',
      options: [
        'Choosing to check back for a free turn/river card whenever the opponent checks.',
        'Getting dealt higher starting cards statistically.',
        'Receiving an extra hole card on the river.',
      ],
      answerIndex: 0,
      feedback: 'Acting last lets you close the street for free whenever your opponent checks, controlling pot size and taking free cards for draws.',
    },
  },

  'lesson-1-4-4': {
    id: 'lesson-1-4-4',
    phaseNumber: 1,
    headline: 'Why The Button Prints Chips & The Blinds Bleed Chips',
    summary:
      'Across millions of tracked poker hands, EVERY winning player on Earth makes their biggest profit on the Button and loses money overall in the Small and Big Blinds - your job in the blinds is losing LESS than the forced blind.',
    durationMin: 4,
    sections: [
      {
        heading: 'The Universal Win-Rate Curve Around The Table',
        paragraphs: [
          'If you inspect the lifetime database of the greatest poker players in the world, you will see the exact same curve every single time: the Button is their #1 profit engine, the Cutoff is #2, and BOTH blinds (Small Blind and Big Blind) show negative net chip results!',
          'Wait - how can the best players in the world lose chips from the Big Blind? Simple math! Every time you sit in the Big Blind, you start the hand at −1.00 BB automatically (literally −100 BB per 100 Big Blind hands if you folded every single time). A world-class player trims that loss down to roughly −25 to −35 BB/100 - saving 65+ BB per 100 hands compared to folding everything - while printing huge profits on the Button and Cutoff!',
        ],
        bullets: [
          'Button (BTN): Guaranteed In Position on Flop, Turn, and River + zero forced preflop bet = #1 profit seat.',
          'Cutoff (CO): Only one player (BTN) can have position on you = #2 profit seat.',
          'Small Blind (SB): Pays 0.5 BB forced + ALWAYS acts FIRST postflop = toughest seat at the table.',
          'Big Blind (BB): Pays 1.0 BB forced + acts OOP against non-SB seats, though gets a discount to close preflop action.',
        ],
        tableHighlight: {
          seats: ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
          active: ['BTN', 'SB', 'BB'],
          note: 'BTN prints the most chips; SB & BB are damage-control seats because of forced bets + OOP.',
        },
      },
      {
        heading: 'How This Mindset Eliminates Frustration Immediately',
        paragraphs: [
          'Many beginners panic when they fold four Big Blinds in a row and feel like they are "bleeding out." You are NOT doing anything wrong - everyone pays the exact same blinds every orbit!',
          'Your winning edge comes from attacking relentlessly when you sit in the Cutoff and Button, staying disciplined in Early Position, and refusing to throw good chips after bad out of the Small Blind.',
        ],
        bullets: [
          'Never measure a single Big Blind fold as a "loss" - folding 8-3o saves you from losing 20 BB postflop.',
          'Look forward to every Cutoff and Button hand - that is where you play more hands and win the table\'s blinds.',
        ],
      },
    ],
    keyTakeaways: [
      'The Button is the single highest-profit seat in poker because it pays zero blinds and acts last on every postflop street.',
      'Even world champions show net negative results in the Small and Big Blinds due to the forced upfront bets and poor postflop position.',
      'Winning poker means printing aggressively from the Cutoff/Button and minimizing losses cleanly in the blinds.',
    ],
    mythBuster: {
      myth: 'Winning players make a positive profit from every seat, including the Small Blind and Big Blind.',
      truth: 'Because you begin at −0.5 BB in SB and −1.0 BB in BB, even elite pros finish negative in the blinds - they crush the game by losing far less than the forced blind and dominating late position.',
    },
    beginnerTrap:
      'Stubbornly fighting for every single Big Blind pot with weak offsuit hands like Q-5o just to "protect my blind" - turning a small 1 BB blind cost into a 30 BB postflop disaster.',
    proTip:
      'Think of your Small Blind as a strict "3-Bet or Fold" seat as a beginner - avoid flat-calling raises from the Small Blind where you face both postflop OOP play and a Big Blind squeeze behind you.',
    lingoSlugs: ['dealer-button', 'small-blind', 'big-blind', 'out-of-position'],
    quickCheck: {
      prompt: 'Which seat at a Texas Holdem table generates the highest long-term profit for winning players?',
      options: ['The Dealer Button (BTN)', 'Under The Gun (UTG)', 'The Small Blind (SB)'],
      answerIndex: 0,
      feedback: 'The Dealer Button posts zero forced bets and acts last (In Position) on the Flop, Turn, and River - making it the #1 profit seat.',
    },
  },

  'lesson-1-4-5': {
    id: 'lesson-1-4-5',
    phaseNumber: 1,
    headline: 'How Your Seat Dictates Which Starting Hands You Play',
    summary:
      'The earlier your seat, the more players remain behind you who could wake up with Pocket Aces - so you play tightest Under The Gun (about 15% of hands) and expand smoothly to your widest range on the Button (about 40%+).',
    durationMin: 4,
    sections: [
      {
        heading: 'The Funnel Rule: Fewer Players Left = Wider Range',
        paragraphs: [
          'Why can you profitably raise K♠ 8♠ on the Button when everyone folds to you, yet folding K♠ 8♠ Under The Gun is mandatory? Two mathematical facts:',
          'Fact #1 (Wake-Up Risk): From UTG in a 9-player game, EIGHT unseen players sit behind you - there is a high chance one of them holds a monster like AA, KK, QQ, or AK! On the Button, only TWO players (SB and BB) remain behind you.',
          'Fact #2 (Postflop Position): When UTG gets called, UTG is usually Out Of Position. When the Button gets called, the Button is ALWAYS In Position!',
        ],
        bullets: [
          'Early Position (UTG): Tightest (about 15% of hands) - Premium pairs, big Broadways (AK, AQ, AJ, KQ), strong suited connectors.',
          'Middle / Hijack (HJ): Moderate (about 20-24% of hands) - Adds more suited Broadways, medium pocket pairs, suited Aces.',
          'Cutoff (CO): Wide (about 27-32% of hands) - Adds suited gappers, weaker suited Kings, strong offsuit Broadways.',
          'Button (BTN): Widest (about 40-45% of hands) - Almost any pair, any suited Ace/King, suited connectors, decent offsuit high cards.',
        ],
        tableHighlight: {
          seats: ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
          active: ['UTG', 'HJ', 'CO', 'BTN'],
          note: 'Opening range widens steadily clockwise: UTG (about 15%) → HJ (about 22%) → CO (about 30%) → BTN (about 42%).',
        },
      },
      {
        heading: 'Your Phase 1 Graduation Ready Check',
        paragraphs: [
          'Congratulations - with this 20th lesson, you now understand the entire engine of Texas Holdem! You know the 52-card deck, equal suits, chip stacks in Big Blinds, all 10 hand rankings, best 5-card selection, kickers, counterfeited two-pair, Odd-Chip Rule, Wheel vs. Broadway, blinds and burn cards, all 5 actions, Side-Pot payout order, min-raise increment math, every seat name, and why position drives hand selection.',
          'Take your Phase 1 Boss Exam to unlock your Table Ready badge and earn your Phase 1 Academy Diamonds - then dive into Phase 2 to master every live rule, table lingo term, and casino etiquette law!',
        ],
        bullets: [
          'Rule of thumb before every preflop decision: Check Position FIRST, Cards SECOND.',
          'Play tightest when many players sit behind you; open widest when only the blinds sit behind you.',
          'Rehearse all Phase 1 mechanics freely in Smarter.Poker Club Arena (play-credit only, no real-money gambling).',
        ],
      },
    ],
    keyTakeaways: [
      'Always check your seat position BEFORE deciding whether your starting hand is playable.',
      'Opening ranges widen steadily clockwise: tightest in UTG (about 15%), widest on the Button (about 40%+).',
      'More players behind you means higher risk of running into monsters AND worse postflop position.',
    ],
    mythBuster: {
      myth: 'If a hand like A-9 offsuit is good enough to play on the Button, it is good enough to open from Under The Gun.',
      truth: 'A-9 offsuit is a profitable Button open against two blinds, but a losing UTG open because it runs straight into stronger Aces (AK/AQ/AJ/AT) held by players behind you.',
    },
    beginnerTrap:
      'Peeking at your cards first, falling in love with "Ace-anything" or "King-Ten offsuit", and raising from Under The Gun without realizing seven players still act behind you.',
    proTip:
      'Build a lifelong Day-1 habit: every single deal, look at the Dealer Button and whisper your seat name ("I am UTG" or "I am Cutoff") BEFORE lifting your cards.',
    lingoSlugs: ['range', 'rfi', 'under-the-gun', 'dealer-button'],
    quickCheck: {
      prompt: 'Why should you open FAR fewer hands Under The Gun (UTG) than on the Dealer Button (BTN)?',
      options: [
        'Many players remain behind you who may hold monsters, AND you will usually be Out Of Position postflop.',
        'UTG pays a bigger forced blind than the Button.',
        'The dealer deals weaker cards to early seats.',
      ],
      answerIndex: 0,
      feedback: 'Two forces combine: high wake-up risk from players acting behind you plus playing postflop Out Of Position require a much tighter UTG range.',
    },
  },
});
