/**
 * ZERO-TO-HERO POKER ACADEMY - CANONICAL CURRICULUM MANIFEST
 * ═══════════════════════════════════════════════════════════════════════════
 * Single source of truth for the 5-Phase, 20-Course, 100-Lesson, 30-Day
 * Beginner-to-Winning-Player curriculum inside Smarter.Poker Training Games.
 *
 * Plain JS, no JSX, safe to import from Next.js pages, API routes, and Node
 * law tests.
 *
 * PROVENANCE:
 *   Authored Poker Foundations Curriculum. Smarter.Poker is play-credit only
 *   with no real-money gambling. Zero XP - progress uses Mastery %, Badges,
 *   Verifiable Certificates, Streaks, and Server-Awarded Diamonds.
 * ═══════════════════════════════════════════════════════════════════════════
 */

export const ACADEMY_PROVENANCE = Object.freeze({
  authority: 'authored-curriculum-server-graded',
  label: 'Authored Poker Foundations Curriculum',
  notice:
    'This Academy Is An Authored Educational Curriculum With Server-Graded Checkpoints. Smarter.Poker Is Play-Credit Only With No Real-Money Gambling.',
  coursePassPct: 80,
  examPassPct: 85,
  capstonePassPct: 85,
});

export const GOAL_TRACKS = Object.freeze([
  {
    id: 'live_cash',
    name: 'Live Casino Cash',
    shortName: 'Live Cash',
    description: 'Beat 1/2 And 1/3 Live Rooms With Tight-Aggressive Value Play And Confident Casino Etiquette.',
    recommendedGames: ['cash-001', 'cash-002', 'cash-004', 'cash-020', 'psy-001'],
    primaryRoute: '/hub/poker-near-me/lobby',
  },
  {
    id: 'home_game',
    name: 'Home Game Crusher',
    shortName: 'Home Games',
    description: 'Dominate Friendly And Neighborhood Games With Disciplined Preflop Ranges, Value Betting, And Zero Tilt.',
    recommendedGames: ['cash-001', 'cash-004', 'cash-016', 'cash-024', 'psy-014'],
    primaryRoute: '/hub/club-arena',
  },
  {
    id: 'online_cash',
    name: 'Online Club Arena Cash',
    shortName: 'Online Cash',
    description: 'Build A Repeatable 6-Max Process Ready For Club Arena Tables And Smarter.Poker GTO Drills.',
    recommendedGames: ['cash-001', 'cash-002', 'cash-003', 'cash-006', 'cash-007'],
    primaryRoute: '/hub/club-arena',
  },
  {
    id: 'mtt',
    name: 'Tournament & MTT Grinder',
    shortName: 'Tournaments',
    description: 'Master Stack Depth Shifts, Push/Fold Math, Bubble Pressure, And ICM Final Tables.',
    recommendedGames: ['mtt-001', 'mtt-002', 'mtt-003', 'mtt-007', 'mtt-008'],
    primaryRoute: '/hub/training?category=MTT',
  },
]);

export const FIVE_PILLARS = Object.freeze([
  { id: 'rules', phaseId: 'phase-1', name: 'Rules & Mechanics', color: '#00D4FF' },
  { id: 'etiquette', phaseId: 'phase-2', name: 'Lingo & Etiquette', color: '#38BDF8' },
  { id: 'preflop_math', phaseId: 'phase-3', name: 'Preflop & Math', color: '#4ADE80' },
  { id: 'postflop', phaseId: 'phase-4', name: 'Postflop Tactics', color: '#60A5FA' },
  { id: 'winning_mindset', phaseId: 'phase-5', name: 'Exploits & Mindset', color: '#60A5FA' },
]);

export const ACADEMY_PHASES = Object.freeze([
  {
    id: 'phase-1',
    number: 1,
    slug: 'absolute-basics',
    pillarId: 'rules',
    title: 'Phase 1: The Absolute Basics',
    subtitle: 'From Never Held A Card To Playing A Complete Hand',
    daysLabel: 'Days 1-5',
    dayRange: [1, 5],
    color: '#00D4FF',
    badgeSlug: 'table-ready',
    badgeName: 'Table Ready',
    rewardActionKey: 'academy_phase_1_complete',
    rewardDiamonds: 25,
    examId: 'phase-1',
    examTitle: 'Rules & Mechanics Boss Exam',
    examQuestionCount: 15,
    feltLabTier: 1,
    feltLabLabel: 'Training Wheels Level 1: Live Hand Ranker & Legal Action Guide',
    courses: [
      {
        id: 'course-1-1',
        phaseId: 'phase-1',
        number: '1.1',
        title: 'The Deck, Chips & Objective',
        days: [1],
        estMinutes: 18,
        labId: 'chip-stack-speed',
        labMode: 'bb',
        labTitle: 'Chip Stack & BB Converter Lab',
        gtoBridgeGames: [],
        lessons: [
          { id: 'lesson-1-1-1', day: 1, title: 'The 52-Card Deck & Why All 4 Suits Are Equal', previewFree: true },
          { id: 'lesson-1-1-2', day: 1, title: 'Two Ways To Win Every Pot: Showdown Or Uncontested Fold', previewFree: true },
          { id: 'lesson-1-1-3', day: 1, title: 'Chip Denominations, Stacks & Thinking In Big Blinds' },
          { id: 'lesson-1-1-4', day: 1, title: 'Cash Games vs. Tournaments vs. SNGs vs. Club Poker' },
          { id: 'lesson-1-1-5', day: 1, title: 'Reading Live Stacks Quickly & Play-Credit Practice Safety' },
        ],
      },
      {
        id: 'course-1-2',
        phaseId: 'phase-1',
        number: '1.2',
        title: 'Hand Rankings Mastery',
        days: [2],
        estMinutes: 25,
        labId: 'showdown-judge',
        labTitle: 'Showdown Judge Arena (25 Hands)',
        gtoBridgeGames: [],
        lessons: [
          { id: 'lesson-1-2-1', day: 2, title: 'The Foundation Tier: High Card, One Pair, Two Pair & Trips' },
          { id: 'lesson-1-2-2', day: 2, title: 'The Monster Tier: Straight, Flush, Full House, Quads & Royal Flush' },
          { id: 'lesson-1-2-3', day: 2, title: 'The Best 5-Card Rule: Using 2, 1, Or 0 Hole Cards' },
          { id: 'lesson-1-2-4', day: 2, title: 'Kickers, Counterfeited Two-Pair & Split Pots (Odd-Chip Rule)' },
          { id: 'lesson-1-2-5', day: 2, title: 'The Wheel Straight (A-2-3-4-5), Broadway & Suit-Equality Myths' },
        ],
      },
      {
        id: 'course-1-3',
        phaseId: 'phase-1',
        number: '1.3',
        title: 'Anatomy Of A Hand: Streets & Actions',
        days: [3],
        estMinutes: 22,
        labId: 'table-flow',
        labTitle: 'Animated 6-Max Hand Walkthrough',
        gtoBridgeGames: [],
        lessons: [
          { id: 'lesson-1-3-1', day: 3, title: 'Forced Bets: Dealer Button, Small Blind, Big Blind & BB Ante' },
          { id: 'lesson-1-3-2', day: 3, title: 'The 4 Streets: Preflop, Flop (3), Turn (1), River (1) & Burn Cards' },
          { id: 'lesson-1-3-3', day: 3, title: 'The 5 Legal Actions: Check, Bet, Call, Raise & Fold' },
          { id: 'lesson-1-3-4', day: 3, title: 'All-In Mechanics, Effective Stacks & Side Pot Payout Order' },
          { id: 'lesson-1-3-5', day: 3, title: 'Minimum Bet & Minimum Re-Raise Increment Math' },
        ],
      },
      {
        id: 'course-1-4',
        phaseId: 'phase-1',
        number: '1.4',
        title: 'Table Positions & Clockwise Flow',
        days: [4, 5],
        estMinutes: 20,
        labId: 'position-radar',
        labTitle: 'Seat & Position Radar Drill',
        gtoBridgeGames: ['cash-006'],
        lessons: [
          { id: 'lesson-1-4-1', day: 4, title: 'Every Seat Name: 6-Max (UTG, HJ, CO, BTN, SB, BB) & 9-Max' },
          { id: 'lesson-1-4-2', day: 4, title: 'Why Action Order Shifts After The Flop' },
          { id: 'lesson-1-4-3', day: 4, title: 'In Position (IP) vs. Out Of Position (OOP): The Information Edge' },
          { id: 'lesson-1-4-4', day: 5, title: 'Why The Button Prints Chips & The Blinds Bleed Chips' },
          { id: 'lesson-1-4-5', day: 5, title: 'How Your Seat Dictates Which Starting Hands You Play' },
        ],
      },
    ],
  },
  {
    id: 'phase-2',
    number: 2,
    slug: 'lingo-rules-etiquette',
    pillarId: 'etiquette',
    title: 'Phase 2: Lingo, Rules & Etiquette',
    subtitle: 'Sound Like A Regular & Never Make A Rookie Rule Mistake',
    daysLabel: 'Days 6-10',
    dayRange: [6, 10],
    color: '#38BDF8',
    badgeSlug: 'fluent-at-the-felt',
    badgeName: 'Fluent At The Felt',
    rewardActionKey: 'academy_phase_2_complete',
    rewardDiamonds: 30,
    examId: 'phase-2',
    examTitle: 'Casino Rules & Etiquette Boss Exam',
    examQuestionCount: 15,
    feltLabTier: 2,
    feltLabLabel: 'Training Wheels Level 2: Live Action & Etiquette Guard',
    courses: [
      {
        id: 'course-2-1',
        phaseId: 'phase-2',
        number: '2.1',
        title: 'Complete Poker Lingo & Table Vocabulary',
        days: [6],
        estMinutes: 24,
        labId: 'lingo-decoder',
        labTitle: 'Lingo Decoder & Notation Builder',
        gtoBridgeGames: [],
        lessons: [
          { id: 'lesson-2-1-1', day: 6, title: 'Hand Shorthand & Nicknames: AKs, QJo, Pocket Pairs, Broadways & Nuts' },
          { id: 'lesson-2-1-2', day: 6, title: 'Preflop Lingo: Limp, Open/RFI, 3-Bet, 4-Bet, Squeeze & Straddle' },
          { id: 'lesson-2-1-3', day: 6, title: 'Postflop Lingo: C-Bet, Check-Raise, Donk, Float, Probe & Barrel' },
          { id: 'lesson-2-1-4', day: 6, title: 'Board & Outcome Lingo: Rainbow, Wet/Dry, Brick, Cooler & Bad Beat' },
          { id: 'lesson-2-1-5', day: 6, title: 'Player & Room Lingo: Nit, TAG, LAG, Calling Station, Rake & Muck' },
        ],
      },
      {
        id: 'course-2-2',
        phaseId: 'phase-2',
        number: '2.2',
        title: 'Official Live Rules (TDA & House Laws)',
        days: [7],
        estMinutes: 25,
        labId: 'floor-ruling',
        labTitle: 'TDA Floor Director Ruling Simulator',
        gtoBridgeGames: [],
        lessons: [
          { id: 'lesson-2-2-1', day: 7, title: 'The One-Chip (Oversized Chip) Rule: Silent Big Chip = Call' },
          { id: 'lesson-2-2-2', day: 7, title: 'String Bets & The One-Motion Rule: Why Verbal-First Protects You' },
          { id: 'lesson-2-2-3', day: 7, title: 'Verbal Is Binding & The Forward-Motion Betting Line' },
          { id: 'lesson-2-2-4', day: 7, title: 'Acting Out Of Turn, Protecting Your Hand & The Dead Muck' },
          { id: 'lesson-2-2-5', day: 7, title: 'Showdown Order, Cards Speak, Show One Show All & Big Chips In Front' },
        ],
      },
      {
        id: 'course-2-3',
        phaseId: 'phase-2',
        number: '2.3',
        title: 'Unwritten Etiquette & Angle-Shoot Protection',
        days: [8],
        estMinutes: 22,
        labId: 'floor-ruling',
        labMode: 'etiquette',
        labTitle: 'Etiquette & Angle-Shoot Judge',
        gtoBridgeGames: [],
        lessons: [
          { id: 'lesson-2-3-1', day: 8, title: 'One Player To A Hand: Never Discuss Folded Cards Or React Mid-Hand' },
          { id: 'lesson-2-3-2', day: 8, title: 'No Slowrolling, No Splashing The Pot & No Rabbit Hunting' },
          { id: 'lesson-2-3-3', day: 8, title: 'Spotting Angle-Shoots, Predatory Home-Game Rake & Calling Floor' },
          { id: 'lesson-2-3-4', day: 8, title: 'Table Harmony ("Dont Tap The Glass"), Pace, Phones & Dealer Tipping' },
          { id: 'lesson-2-3-5', day: 8, title: 'Online & Club Arena Etiquette: Auto-Post, Chat & Time-Bank Discipline' },
        ],
      },
      {
        id: 'course-2-4',
        phaseId: 'phase-2',
        number: '2.4',
        title: 'Your First Live Cardroom Or Home Game',
        days: [9, 10],
        estMinutes: 20,
        labId: 'chip-stack-speed',
        labMode: 'pot',
        labTitle: 'Live Chip-Stack & Pot Counting Drill',
        gtoBridgeGames: [],
        lessons: [
          { id: 'lesson-2-4-1', day: 9, title: 'Checking Waitlists & Games Before You Arrive (Poker Near Me & Commander)' },
          { id: 'lesson-2-4-2', day: 9, title: 'Buying Chips, Sitting Down & Waiting For The Big Blind' },
          { id: 'lesson-2-4-3', day: 9, title: 'Stacking Chips In 20s, Counting Mixed Pots & Coloring Up' },
          { id: 'lesson-2-4-4', day: 10, title: 'Live Specials: Straddles, Chopping The Blinds, Run-It-Twice & Bomb Pots' },
          { id: 'lesson-2-4-5', day: 10, title: 'Zero-Risk Rehearsal Inside Smarter.Poker Club Arena' },
        ],
      },
    ],
  },
  {
    id: 'phase-3',
    number: 3,
    slug: 'preflop-and-math',
    pillarId: 'preflop_math',
    title: 'Phase 3: Preflop Strategy & Core Math',
    subtitle: 'Stop Guessing & Start Making Mathematically Profitable Decisions',
    daysLabel: 'Days 11-16',
    dayRange: [11, 16],
    color: '#4ADE80',
    badgeSlug: 'math-and-range-architect',
    badgeName: 'Math & Range Architect',
    rewardActionKey: 'academy_phase_3_complete',
    rewardDiamonds: 40,
    examId: 'phase-3',
    examTitle: 'Preflop & Poker Math Boss Exam',
    examQuestionCount: 18,
    feltLabTier: 3,
    feltLabLabel: 'Training Wheels Level 3: Live Pot Odds & Outs HUD',
    courses: [
      {
        id: 'course-3-1',
        phaseId: 'phase-3',
        number: '3.1',
        title: 'Starting Hand Strength & The 169 Matrix',
        days: [11],
        estMinutes: 24,
        labId: 'hand-matrix',
        labTitle: '169-Hand Matrix Tier Sorter',
        gtoBridgeGames: ['cash-001'],
        lessons: [
          { id: 'lesson-3-1-1', day: 11, title: 'How To Read The 13x13 Poker Hand Grid (Pairs, Suited, Offsuit)' },
          { id: 'lesson-3-1-2', day: 11, title: 'The 5 Beginner Hand Tiers: From Pocket Aces To Auto-Folds' },
          { id: 'lesson-3-1-3', day: 11, title: 'Suitedness & Connectivity: Why Suited Only Adds about 2.5% Raw Equity' },
          { id: 'lesson-3-1-4', day: 11, title: 'Domination & Reverse Implied Odds: The A5o / K8o Beginner Trap' },
          { id: 'lesson-3-1-5', day: 11, title: 'Patience Pays: Why Folding about 75% Preflop Instantly Prints Win-Rate' },
        ],
      },
      {
        id: 'course-3-2',
        phaseId: 'phase-3',
        number: '3.2',
        title: 'Winning Preflop Opening (RFI By Seat)',
        days: [12],
        estMinutes: 25,
        labId: 'hand-matrix',
        labTitle: 'Seat-By-Seat Open Range Builder',
        gtoBridgeGames: ['cash-001', 'cash-006'],
        lessons: [
          { id: 'lesson-3-2-1', day: 12, title: 'Never Open-Limp: 3 Mathematical Reasons Raising First In Wins More' },
          { id: 'lesson-3-2-2', day: 12, title: 'Early Position (UTG / UTG+1): The Disciplined about 15% Core' },
          { id: 'lesson-3-2-3', day: 12, title: 'Middle & Hijack Expansion: Adding Suited Broadways & Medium Pairs' },
          { id: 'lesson-3-2-4', day: 12, title: 'Cutoff & Button Power: Opening Wide With Positional Advantage' },
          { id: 'lesson-3-2-5', day: 12, title: 'Open Sizing (2.5BB Online / 3BB+1BB Per Limper Live) & Small Blind Play' },
        ],
      },
      {
        id: 'course-3-3',
        phaseId: 'phase-3',
        number: '3.3',
        title: 'Facing Raises: Call, 3-Bet, Fold & BB Defense',
        days: [13],
        estMinutes: 25,
        labId: 'hand-matrix',
        labMode: 'facing',
        labTitle: 'Facing Raise Response Lab',
        gtoBridgeGames: ['cash-003', 'cash-007'],
        lessons: [
          { id: 'lesson-3-3-1', day: 13, title: 'The Gap Concept: Why Calling A Raise Requires Stronger Cards Than Opening' },
          { id: 'lesson-3-3-2', day: 13, title: '3-Betting For Value (QQ+, AK) vs. 3-Betting Light With Blockers' },
          { id: 'lesson-3-3-3', day: 13, title: 'Big Blind Defense: Closing The Action With A 1BB Discount' },
          { id: 'lesson-3-3-4', day: 13, title: 'Squeezing Against An Opener Plus Callers To Win Dead Money' },
          { id: 'lesson-3-3-5', day: 13, title: 'Escaping Cold-Call Traps From Small Blind & Early Seats' },
        ],
      },
      {
        id: 'course-3-4',
        phaseId: 'phase-3',
        number: '3.4',
        title: 'Effortless Poker Math: Outs, Rule Of 4 & 2 & Pot Odds',
        days: [14, 15, 16],
        estMinutes: 30,
        labId: 'pot-odds-outs',
        labTitle: 'Pot Odds & Rule-Of-4-And-2 Speed Lab',
        gtoBridgeGames: ['adv-006', 'adv-011'],
        lessons: [
          { id: 'lesson-3-4-1', day: 14, title: 'Counting Clean vs. Dirty Outs (Flush=9, OESD=8, Gutshot=4, Set=2)' },
          { id: 'lesson-3-4-2', day: 14, title: 'The Rule Of 4 And 2: Instant Mental Equity vs. Exact Deck Odds' },
          { id: 'lesson-3-4-3', day: 15, title: 'Pot Odds Made Dead-Simple: The 4 Sizing Cheat Numbers (20/25/29/33%)' },
          { id: 'lesson-3-4-4', day: 15, title: 'Expected Value (+EV) & Implied Odds (Set-Mining & Suited Draws)' },
          { id: 'lesson-3-4-5', day: 16, title: 'Stack-To-Pot Ratio (SPR): When One Pair Commits vs. Needs Caution' },
        ],
      },
    ],
  },
  {
    id: 'phase-4',
    number: 4,
    slug: 'postflop-mastery',
    pillarId: 'postflop',
    title: 'Phase 4: Postflop Mastery',
    subtitle: 'Control The Flop, Turn & River With A Clear Street-By-Street Plan',
    daysLabel: 'Days 17-23',
    dayRange: [17, 23],
    color: '#60A5FA',
    badgeSlug: 'postflop-tactician',
    badgeName: 'Postflop Tactician',
    rewardActionKey: 'academy_phase_4_complete',
    rewardDiamonds: 50,
    examId: 'phase-4',
    examTitle: 'Postflop Street-By-Street Boss Exam',
    examQuestionCount: 20,
    feltLabTier: 4,
    feltLabLabel: 'Training Wheels Level 4: Board Texture & Bet-Intent Coach',
    courses: [
      {
        id: 'course-4-1',
        phaseId: 'phase-4',
        number: '4.1',
        title: 'Hand Buckets & Board Texture Reading',
        days: [17],
        estMinutes: 25,
        labId: 'board-texture',
        labMode: 'texture',
        labTitle: 'Board Texture & Advantage Classifier',
        gtoBridgeGames: ['cash-022', 'adv-008'],
        lessons: [
          { id: 'lesson-4-1-1', day: 17, title: 'The 4 Postflop Hand Buckets: Monsters, Strong Pair, Medium Value & Draws' },
          { id: 'lesson-4-1-2', day: 17, title: 'Dry/Static Boards (K-7-2 Rainbow) vs. Wet/Dynamic Boards (J-T-8 Two-Tone)' },
          { id: 'lesson-4-1-3', day: 17, title: 'Paired, Monotone & Ace-High Boards: How Danger Levels Change' },
          { id: 'lesson-4-1-4', day: 17, title: 'Range Advantage vs. Nut Advantage In Plain English' },
          { id: 'lesson-4-1-5', day: 17, title: 'Putting Opponents On A Range Instead Of Guessing One Exact Hand' },
        ],
      },
      {
        id: 'course-4-2',
        phaseId: 'phase-4',
        number: '4.2',
        title: 'Continuation Betting (C-Betting) & Position',
        days: [18, 19],
        estMinutes: 25,
        labId: 'board-texture',
        labMode: 'cbet',
        labTitle: 'C-Bet Sizing & Frequency Lab',
        gtoBridgeGames: ['cash-002', 'cash-006'],
        lessons: [
          { id: 'lesson-4-2-1', day: 18, title: 'Why The Preflop Aggressor Leads The Flop Story' },
          { id: 'lesson-4-2-2', day: 18, title: 'Small High-Frequency C-Bets (25%-33% Pot) On Dry High Boards' },
          { id: 'lesson-4-2-3', day: 19, title: 'Larger Selective C-Bets (66%-75% Pot) On Wet Draw-Heavy Boards' },
          { id: 'lesson-4-2-4', day: 19, title: 'Smart Check-Backs: Medium Showdown Value & Protecting Your Check Range' },
          { id: 'lesson-4-2-5', day: 19, title: 'Multiway Pot Discipline: Why C-Betting Plummets Against 2+ Opponents' },
        ],
      },
      {
        id: 'course-4-3',
        phaseId: 'phase-4',
        number: '4.3',
        title: 'Value Betting, Pot Control & Winning Folds',
        days: [20, 21],
        estMinutes: 26,
        labId: 'board-texture',
        labMode: 'cbet',
        labTitle: 'Value vs. Pot Control Trainer',
        gtoBridgeGames: ['cash-004', 'cash-024'],
        lessons: [
          { id: 'lesson-4-3-1', day: 20, title: 'The Only Two Reasons To Bet: For Value Or As A Bluff' },
          { id: 'lesson-4-3-2', day: 20, title: 'Extracting 3 Streets Of Value & Why Slow-Playing Monsters Costs Stacks' },
          { id: 'lesson-4-3-3', day: 21, title: 'Thin Value Betting On The River: Where Winning Players Print Profit' },
          { id: 'lesson-4-3-4', day: 21, title: 'Pot Control: Keeping Pots Manageable With Medium-Strength Hands' },
          { id: 'lesson-4-3-5', day: 21, title: 'The Winning Fold (Baluga Theorem): Believing Low-Stakes Turn/River Raises' },
        ],
      },
      {
        id: 'course-4-4',
        phaseId: 'phase-4',
        number: '4.4',
        title: 'Smart Bluffing, Semi-Bluffing & Turn/River Plans',
        days: [22, 23],
        estMinutes: 26,
        labId: 'board-texture',
        labMode: 'cbet',
        labTitle: 'Semi-Bluff & River Decision Lab',
        gtoBridgeGames: ['cash-005', 'cash-012'],
        lessons: [
          { id: 'lesson-4-4-1', day: 22, title: 'Semi-Bluffing Draws: The Two-Ways-To-Win Beginner Superweapon' },
          { id: 'lesson-4-4-2', day: 22, title: 'Good Bluff Candidates: Equity, Blockers & Telling A Credible Story' },
          { id: 'lesson-4-4-3', day: 22, title: 'Good Bluff Targets: Never Bluff Calling Stations; Attack Capped Ranges' },
          { id: 'lesson-4-4-4', day: 23, title: 'Reading Turn Cards: Scare Cards (Overcards/Draws) vs. Bricks' },
          { id: 'lesson-4-4-5', day: 23, title: 'River Fundamentals: Polarized Sizing & Disciplined Bluff-Catching' },
        ],
      },
    ],
  },
  {
    id: 'phase-5',
    number: 5,
    slug: 'winning-player-blueprint',
    pillarId: 'winning_mindset',
    title: 'Phase 5: Becoming A Winning Player',
    subtitle: 'Exploits, Tournaments, Bankroll Discipline, Mindset & Graduation',
    daysLabel: 'Days 24-30',
    dayRange: [24, 30],
    color: '#60A5FA',
    badgeSlug: 'winning-tactician',
    badgeName: 'Winning Tactician',
    rewardActionKey: 'academy_phase_5_complete',
    rewardDiamonds: 55,
    examId: 'phase-5',
    examTitle: 'Winning Player & Mindset Boss Exam',
    examQuestionCount: 17,
    feltLabTier: 5,
    feltLabLabel: 'Training Wheels OFF: 10-Hand Graduation Felt Challenge',
    courses: [
      {
        id: 'course-5-1',
        phaseId: 'phase-5',
        number: '5.1',
        title: 'Exploiting Low-Stakes Pools & Player Profiling',
        days: [24, 25],
        estMinutes: 25,
        labId: 'board-texture',
        labMode: 'exploit',
        labTitle: 'Player Archetype Exploit Profiler',
        gtoBridgeGames: ['cash-020', 'adv-015'],
        lessons: [
          { id: 'lesson-5-1-1', day: 24, title: 'The 4 Player Archetypes Matrix: Tight/Loose x Passive/Aggressive' },
          { id: 'lesson-5-1-2', day: 24, title: 'Crushing Calling Stations: Relentless Value Betting & Zero Bluffs' },
          { id: 'lesson-5-1-3', day: 25, title: 'Crushing Nits: Stealing Blinds & Folding Instantly To Their Raises' },
          { id: 'lesson-5-1-4', day: 25, title: 'Beating Maniacs: Tightening Up, Trapping Strong & Calling Down Lighter' },
          { id: 'lesson-5-1-5', day: 25, title: 'Seat & Table Selection: Why Who You Play Drives Long-Term Win-Rate' },
        ],
      },
      {
        id: 'course-5-2',
        phaseId: 'phase-5',
        number: '5.2',
        title: 'Cash Games vs. Tournament (MTT) Strategy',
        days: [26, 27],
        estMinutes: 26,
        labId: 'pot-odds-outs',
        labMode: 'icm',
        labTitle: 'Short-Stack Push/Fold & ICM Drill',
        gtoBridgeGames: ['mtt-001', 'mtt-002', 'mtt-003'],
        lessons: [
          { id: 'lesson-5-2-1', day: 26, title: '100BB Deep Reloadable Cash vs. Escalating-Blind Survival Tournaments' },
          { id: 'lesson-5-2-2', day: 26, title: 'MTT Stack Gears: Deep (60BB+), Mid (25-50BB), Short (10-20BB) & Danger' },
          { id: 'lesson-5-2-3', day: 27, title: 'Push/Fold Mastery (<15BB): Leveraging Fold Equity Without Pot-Committing' },
          { id: 'lesson-5-2-4', day: 27, title: 'ICM & The Money Bubble: Why Chips Lost Hurt More Than Chips Won' },
          { id: 'lesson-5-2-5', day: 27, title: 'Final Table Pay-Jump Discipline & Short-Handed (3-6 Max) Expansion' },
        ],
      },
      {
        id: 'course-5-3',
        phaseId: 'phase-5',
        number: '5.3',
        title: 'Bankroll Discipline, Variance & Tilt-Proof Mindset',
        days: [28],
        estMinutes: 24,
        labId: 'felt-lab',
        labTitle: 'Tilt & Discipline Decision Check',
        gtoBridgeGames: ['psy-001', 'psy-014', 'psy-016'],
        lessons: [
          { id: 'lesson-5-3-1', day: 28, title: 'Bankroll Conventions (Educational Guide: 20-30 Cash / 50-100 MTT Buy-Ins)' },
          { id: 'lesson-5-3-2', day: 28, title: 'Variance & Sample Size: Why Winning Plays Lose 20%-45% Short-Term' },
          { id: 'lesson-5-3-3', day: 28, title: 'Process Over Results: Grading Decision Quality Instead Of River Cards' },
          { id: 'lesson-5-3-4', day: 28, title: 'The 4 Types Of Tilt (Bad-Beat, Mistake, Entitlement, Winner) & Stop-Losses' },
          { id: 'lesson-5-3-5', day: 28, title: 'Pro Routine: 5-Min Warm-Up, Focus Checks & Post-Session Review' },
        ],
      },
      {
        id: 'course-5-4',
        phaseId: 'phase-5',
        number: '5.4',
        title: 'The 30-Day Winning Playbook & 15-Second Hand Logging',
        days: [29, 30],
        estMinutes: 28,
        labId: 'felt-lab',
        labTitle: 'The Felt Lab: 10-Hand Graduation Match',
        gtoBridgeGames: ['cash-001', 'cash-002', 'mtt-001', 'psy-001'],
        lessons: [
          { id: 'lesson-5-4-1', day: 29, title: 'Your One-Page ABC Winning Checklist (Preflop To River)' },
          { id: 'lesson-5-4-2', day: 29, title: '15-Second Hand Logging: Recording Hands For Smarter.Poker Hand Review' },
          { id: 'lesson-5-4-3', day: 29, title: 'Guided Capstone Hands 1-5: Value, Pot Control & Pot Odds In Action' },
          { id: 'lesson-5-4-4', day: 30, title: 'Guided Capstone Hands 6-10: Exploits, Tournaments & Tough Laydowns' },
          { id: 'lesson-5-4-5', day: 30, title: 'Beyond Holdem: 5-Minute Intro To Pot-Limit Omaha (Must Use Exactly 2!)' },
        ],
      },
    ],
  },
]);

export const CAPSTONE_EXAM = Object.freeze({
  id: 'capstone',
  title: 'Day 30 Zero-To-Hero Graduation Capstone',
  subtitle: '25 Comprehensive Questions Across All 5 Phases',
  questionCount: 25,
  passPct: 85,
  badgeSlug: 'zero-to-hero-graduate',
  badgeName: 'Zero-To-Hero Graduate',
  rewardActionKey: 'academy_zero_to_hero_graduate',
  rewardDiamonds: 100,
});

// ─── Lookup Helpers ─────────────────────────────────────────────────────────

export const ALL_COURSES = Object.freeze(
  ACADEMY_PHASES.flatMap((phase) => phase.courses)
);

export const ALL_LESSONS = Object.freeze(
  ACADEMY_PHASES.flatMap((phase) =>
    phase.courses.flatMap((course) =>
      course.lessons.map((lesson, idx) => ({
        ...lesson,
        phaseId: phase.id,
        phaseNumber: phase.number,
        courseId: course.id,
        courseNumber: course.number,
        courseTitle: course.title,
        labId: course.labId || null,
        orderInCourse: idx + 1,
      }))
    )
  )
);

export function getPhaseById(phaseId) {
  return ACADEMY_PHASES.find((p) => p.id === phaseId) || null;
}

export function getCourseById(courseId) {
  return ALL_COURSES.find((c) => c.id === courseId) || null;
}

export function getLessonMetaById(lessonId) {
  return ALL_LESSONS.find((l) => l.id === lessonId) || null;
}

export function getLessonsForDay(dayNumber) {
  return ALL_LESSONS.filter((l) => l.day === dayNumber);
}

export function getMilestoneMetaByKey(milestoneKey) {
  if (milestoneKey === CAPSTONE_EXAM.rewardActionKey) {
    return {
      milestoneKey,
      badgeSlug: CAPSTONE_EXAM.badgeSlug,
      badgeName: CAPSTONE_EXAM.badgeName,
      diamonds: CAPSTONE_EXAM.rewardDiamonds,
      label: CAPSTONE_EXAM.title,
    };
  }
  const phase = ACADEMY_PHASES.find((p) => p.rewardActionKey === milestoneKey);
  if (!phase) return null;
  return {
    milestoneKey,
    badgeSlug: phase.badgeSlug,
    badgeName: phase.badgeName,
    diamonds: phase.rewardDiamonds,
    label: phase.title,
  };
}
