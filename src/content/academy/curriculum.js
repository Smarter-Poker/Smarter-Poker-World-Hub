/**
 * ZERO-TO-HERO POKER ACADEMY - CANONICAL CURRICULUM MANIFEST
 * ═══════════════════════════════════════════════════════════════════════════
 * Single source of truth for the 5-Phase, 20-Course, 100-Lesson, 30-Day
 * beginner poker curriculum inside Smarter.Poker Training Games.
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
    name: 'Live Cash Games',
    shortName: 'Live Cash',
    description: 'Learn the betting rules and how to take your first seat in a live game.',
    recommendedGames: ['cash-001', 'cash-002', 'cash-004', 'cash-020', 'psy-001'],
    primaryRoute: '/hub/poker-near-me/lobby',
  },
  {
    id: 'home_game',
    name: 'Home Games',
    shortName: 'Home Games',
    description: 'Practice dealing, betting and taking turns in a friendly home game.',
    recommendedGames: ['cash-001', 'cash-004', 'cash-016', 'cash-024', 'psy-014'],
    primaryRoute: '/hub/club-arena',
  },
  {
    id: 'online_cash',
    name: 'Online Cash Games',
    shortName: 'Online Cash',
    description: 'Use play credits to practice reading the table and choosing an action.',
    recommendedGames: ['cash-001', 'cash-002', 'cash-003', 'cash-006', 'cash-007'],
    primaryRoute: '/hub/club-arena',
  },
  {
    id: 'mtt',
    name: 'Tournament Poker',
    shortName: 'Tournaments',
    description: 'Learn how rising blinds and payouts change a tournament decision.',
    recommendedGames: ['mtt-001', 'mtt-002', 'mtt-003', 'mtt-007', 'mtt-008'],
    primaryRoute: '/hub/training?category=MTT',
  },
]);

export const GOAL_TRACK_PHASE5_NOTES = Object.freeze({
  live_cash: Object.freeze({
    'course-5-1': Object.freeze({
      courseId: 'course-5-1',
      courseNumber: '5.1',
      days: [24, 25],
      headline: 'Live Cash Focus: Seat Selection & Value Against Loose Callers',
      callout:
        'At 1/2 and 1/3 live tables, prioritize taking position on loose-passive callers, isolate limpers to 3 BB + 1 BB per limper, and size value bets up cleanly instead of running multi-street bluffs.',
      actionHref: '/hub/poker-near-me/lobby',
      actionLabel: 'Browse Live Rooms Near You',
    }),
    'course-5-2': Object.freeze({
      courseId: 'course-5-2',
      courseNumber: '5.2',
      days: [26, 27],
      headline: 'Live Cash Focus: Short-Buyers & Effective Stack Discipline',
      callout:
        'While ICM applies strictly to tournaments, live cash tables frequently feature 20-35 BB short-buyers. Measure every pot by the Effective Stack before committing to speculative set-mines or suited connectors.',
      actionHref: '/hub/poker-near-me/lobby',
      actionLabel: 'Check Live Room Stakes',
    }),
    'course-5-3': Object.freeze({
      courseId: 'course-5-3',
      courseNumber: '5.3',
      days: [28],
      headline: 'Live Cash Focus: 3-Buy-In Stop-Loss & Physical Break Cadence',
      callout:
        'Stand up and walk away from the table for five minutes every 90 minutes, keep a firm 3-buy-in session stop-loss, and never reload emotionally to chase an unlucky river beat.',
      actionHref: '/hub/training/session-notes',
      actionLabel: 'Open Session Notes',
    }),
    'course-5-4': Object.freeze({
      courseId: 'course-5-4',
      courseNumber: '5.4',
      days: [29, 30],
      headline: 'Live Cash Focus: Play Your First Live Cash Session',
      callout:
        'Days 29-30 end with your first real session: choose the smallest live cash game near you, bring only money you can afford to lose, write down a stop time, a stop-loss of one or two buy-ins and one focus, run the hand checklist on every hand, then log two or three hands in Session Notes.',
      actionHref: '/hub/poker-near-me/lobby',
      actionLabel: 'Find A Live Cash Game Near You',
    }),
  }),
  online_cash: Object.freeze({
    'course-5-1': Object.freeze({
      courseId: 'course-5-1',
      courseNumber: '5.1',
      days: [24, 25],
      headline: 'Online Cash Focus: Fast Frequency Tagging & 3-Bet Awareness',
      callout:
        'In 6-Max online and Club Arena play-credit rings, tag passive high-VPIP players within two orbits, defend your Big Blind selectively, and respect tight 3-bet ranges out of position.',
      actionHref: '/hub/club-arena',
      actionLabel: 'Practice In Club Arena',
    }),
    'course-5-2': Object.freeze({
      courseId: 'course-5-2',
      courseNumber: '5.2',
      days: [26, 27],
      headline: 'Online Cash Focus: 100 BB Chip-EV Precision vs Tournament ICM',
      callout:
        'Online cash games have zero payout-jump distortion: every play-credit chip carries linear value, so take every +EV edge without tournament bubble hesitation.',
      actionHref: '/hub/club-arena',
      actionLabel: 'Open 6-Max Ring Practice',
    }),
    'course-5-3': Object.freeze({
      courseId: 'course-5-3',
      courseNumber: '5.3',
      days: [28],
      headline: 'Online Cash Focus: Single-Table Focus & Autopilot Guardrails',
      callout:
        'Online tables deal 3x faster than live rooms. Start on one table so you read every sizing tell, use your Time Bank on turn/river spots, and end the session immediately if you start snap-clicking.',
      actionHref: '/hub/training/session-notes',
      actionLabel: 'Review Session Mindset',
    }),
    'course-5-4': Object.freeze({
      courseId: 'course-5-4',
      courseNumber: '5.4',
      days: [29, 30],
      headline: 'Online Cash Focus: Play Your First Online Session',
      callout:
        'Days 29-30 end with your first real online session: sit at one table at the smallest stakes available to you, set a stop time, a stop-loss and one focus before the first hand, stop if you start clicking on autopilot, then upload your two or three toughest hands for review.',
      actionHref: '/hub/club-arena',
      actionLabel: 'Open Club Arena Tables',
    }),
  }),
  mtt: Object.freeze({
    'course-5-1': Object.freeze({
      courseId: 'course-5-1',
      courseNumber: '5.1',
      days: [24, 25],
      headline: 'Tournament Focus: Attacking Cautious Mid-Stage Stacks',
      callout:
        'Identify tight survival-minded stacks as blinds climb in Days 26-30: steal their blinds relentlessly from Cutoff and Button while avoiding unnecessary big-pot collisions with deep aggressive leaders.',
      actionHref: '/hub/training?category=MTT',
      actionLabel: 'Open MTT Training Drills',
    }),
    'course-5-2': Object.freeze({
      courseId: 'course-5-2',
      courseNumber: '5.2',
      days: [26, 27],
      headline: 'Tournament Focus: Sub-15 BB Push/Fold & Bubble ICM Mastery',
      callout:
        'This is your core MTT power course: switch cleanly to Push/Fold below 12-15 BB with Big Blind Antes, and tighten calling ranges sharply on the money bubble and final-table pay jumps.',
      actionHref: '/hub/training?category=MTT',
      actionLabel: 'Drill Push/Fold & ICM',
    }),
    'course-5-3': Object.freeze({
      courseId: 'course-5-3',
      courseNumber: '5.3',
      days: [28],
      headline: 'Tournament Focus: Embracing High MTT Variance Calmly',
      callout:
        'Even strong tournament players miss the paid places 75%-85% of entries. Keep 50-100+ tournament buy-ins in your play budget and judge every bustout strictly by decision quality at the stack depth.',
      actionHref: '/hub/training/session-notes',
      actionLabel: 'Log MTT Session Review',
    }),
    'course-5-4': Object.freeze({
      courseId: 'course-5-4',
      courseNumber: '5.4',
      days: [29, 30],
      headline: 'Tournament Focus: Play Your First Tournament',
      callout:
        'Days 29-30 end with your first real tournament: pick one with a buy-in that is a small part of your budget and enough free hours to finish, treat that buy-in as your stop-loss, keep one focus, then log your key hands with every stack, the blind and ante level and how close you were to the money.',
      actionHref: '/hub/poker-near-me/daily-tournaments',
      actionLabel: 'Find A Tournament Near You',
    }),
  }),
  home_game: Object.freeze({
    'course-5-1': Object.freeze({
      courseId: 'course-5-1',
      courseNumber: '5.1',
      days: [24, 25],
      headline: 'Home Game Focus: Friendly Table Spirit & Honest Value Betting',
      callout:
        'Home games thrive on fun social energy and wide multiway flops. Keep table talk welcoming, skip fancy triple-barrel bluffs against friends who love calling, and bet strong made hands cleanly.',
      actionHref: '/hub/club-arena',
      actionLabel: 'Host Or Practice In Club Arena',
    }),
    'course-5-2': Object.freeze({
      courseId: 'course-5-2',
      courseNumber: '5.2',
      days: [26, 27],
      headline: 'Home Game Focus: Fast Blind Clocks & Single-Table Sit-And-Gos',
      callout:
        'Kitchen-table tournaments usually jump blinds every 15-20 minutes, pushing everyone under 15 BB quickly. Master clean 10-15 BB Push/Fold ranges to close out heads-up and 3-handed finishes.',
      actionHref: '/hub/club-arena',
      actionLabel: 'Practice Short-Stack Endgames',
    }),
    'course-5-3': Object.freeze({
      courseId: 'course-5-3',
      courseNumber: '5.3',
      days: [28],
      headline: 'Home Game Focus: Clear House Rules & Friendly Stakes',
      callout:
        'Agree on buy-in caps, rebuy cutoffs, and blind schedules before Hand #1 so everyone stays relaxed and focused on great decisions.',
      actionHref: '/hub/training/session-notes',
      actionLabel: 'Open Session Notes',
    }),
    'course-5-4': Object.freeze({
      courseId: 'course-5-4',
      courseNumber: '5.4',
      days: [29, 30],
      headline: 'Home Game Focus: Play Your First Home Game',
      callout:
        'Days 29-30 end with your first real home game: agree on the buy-in, blinds and finish time with your group before the first hand, play only with money you can afford to lose, keep one focus, run the hand checklist on every hand, then save two or three showdowns in Session Notes to talk through together.',
      actionHref: '/hub/training/session-notes',
      actionLabel: 'Save Your Home Game Hands',
    }),
  }),
});

export function getGoalTrackPhase5Note(goalTrackId, courseId) {
  const trackNotes = GOAL_TRACK_PHASE5_NOTES[goalTrackId] || GOAL_TRACK_PHASE5_NOTES.live_cash;
  return trackNotes?.[courseId] || null;
}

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
    subtitle: 'Read the cards, follow a hand from the deal to the pot, then learn which hand wins and where you sit.',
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
        headerArt: 'training-scenario-demo',
        phaseId: 'phase-1',
        number: '1.1',
        title: 'Cards, Blinds and Your First Hand',
        days: [1],
        estMinutes: 28,
        labId: 'table-flow',
        labTitle: 'Animated 6-Max Hand Walkthrough',
        gtoBridgeGames: [],
        lessons: [
          { id: 'lesson-1-1-1', searchTerms: 'rank, suit, deck, ten, ace, hole cards, board, flop, turn, river, best five, pair, hand ladder', day: 1, title: 'Meet the Cards', previewFree: true },
          { id: 'lesson-1-1-2', searchTerms: 'showdown, split pot, muck', day: 1, title: 'How a Hand Is Won', previewFree: true },
          { id: 'lesson-1-1-3', searchTerms: 'dealer button, small blind, big blind, ante', day: 1, title: 'Find the Button and Blinds' },
          { id: 'lesson-1-1-4', searchTerms: 'flop, turn, river, burn card', day: 1, title: 'Follow the Deal' },
          { id: 'lesson-1-1-5', searchTerms: 'check raise, verbal is binding, string bet, all in', day: 1, title: 'Check, Bet, Call, Raise or Fold' },
        ],
      },
      {
        id: 'course-1-2',
        headerArt: 'training-hand-comparison',
        phaseId: 'phase-1',
        number: '1.2',
        title: 'Which Hand Wins?',
        days: [2],
        estMinutes: 25,
        labId: 'showdown-judge',
        labTitle: 'Showdown Judge Arena (25 Hands)',
        gtoBridgeGames: [],
        lessons: [
          { id: 'lesson-1-2-1', searchTerms: 'high card, one pair, two pair, three of a kind, set, trips, top pair top kicker, kicker', day: 2, title: 'Spot a Pair' },
          { id: 'lesson-1-2-2', searchTerms: 'straight, flush, full house, four of a kind, quads, straight flush, royal flush, the nuts, paired board, monotone board', day: 2, title: 'Recognize the Stronger Hands' },
          { id: 'lesson-1-2-3', searchTerms: 'split pot, broadway, the nuts, showdown', day: 2, title: 'Pick Your Best Five Cards' },
          { id: 'lesson-1-2-4', searchTerms: 'kicker, counterfeited, split pot, odd chip rule', day: 2, title: 'Break a Tie' },
          { id: 'lesson-1-2-5', searchTerms: 'wheel, broadway, the nuts, split pot', day: 2, title: 'Where an Ace Fits' },
        ],
      },
      {
        id: 'course-1-3',
        headerArt: 'training-quick-warmup',
        phaseId: 'phase-1',
        number: '1.3',
        title: 'Chips, Raises and All-In',
        days: [3],
        estMinutes: 22,
        labId: 'chip-stack-speed',
        labMode: 'bb',
        labTitle: 'Chip Stack & BB Converter Lab',
        gtoBridgeGames: [],
        lessons: [
          { id: 'lesson-1-3-1', searchTerms: 'big blind, small blind, effective stack, buy in', day: 3, title: 'Count Your Chips' },
          { id: 'lesson-1-3-2', searchTerms: 'buy in, effective stack, big chips in front, play credit', day: 3, title: 'Read a Stack at a Glance' },
          { id: 'lesson-1-3-3', searchTerms: 'min raise, 3 bet, all in, big blind', day: 3, title: 'Size a Legal Raise' },
          { id: 'lesson-1-3-4', searchTerms: 'all in, effective stack, side pot, showdown', day: 3, title: 'What All-In Means' },
          { id: 'lesson-1-3-5', searchTerms: 'cash game, mtt, sng, play credit', day: 3, title: 'Choose a Game Format' },
        ],
      },
      {
        id: 'course-1-4',
        headerArt: 'training-position-mastery',
        phaseId: 'phase-1',
        number: '1.4',
        title: 'Where You Sit',
        days: [4, 5],
        estMinutes: 20,
        labId: 'position-radar',
        labTitle: 'Seat & Position Radar Drill',
        gtoBridgeGames: ['cash-006'],
        lessons: [
          { id: 'lesson-1-4-1', searchTerms: 'under the gun, hijack, cutoff, dealer button, six max', day: 4, title: 'Find Your Seat' },
          { id: 'lesson-1-4-2', searchTerms: 'dealer button, small blind, under the gun, acting out of turn', day: 4, title: 'Whose Turn Is It?' },
          { id: 'lesson-1-4-3', searchTerms: 'in position, out of position, pot control, check back', day: 4, title: 'See Why Acting Last Helps' },
          { id: 'lesson-1-4-4', searchTerms: 'dealer button, small blind, big blind, out of position', day: 5, title: 'Play From the Button' },
          { id: 'lesson-1-4-5', searchTerms: 'range, rfi, under the gun, dealer button', day: 5, title: 'Choose Hands by Position' },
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
    subtitle: 'Follow table talk and get comfortable at your first game.',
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
        headerArt: 'training-glossary',
        phaseId: 'phase-2',
        number: '2.1',
        title: 'Words You’ll Hear',
        days: [6],
        estMinutes: 24,
        labId: 'lingo-decoder',
        labTitle: 'Lingo Decoder & Notation Builder',
        gtoBridgeGames: [],
        lessons: [
          { id: 'lesson-2-1-1', searchTerms: 'suited, offsuit, pocket pair, broadway, the nuts, combo', day: 6, title: 'Read a Hand Name' },
          { id: 'lesson-2-1-2', searchTerms: 'limp, rfi, 3 bet, 4 bet, squeeze, isolation raise, straddle', day: 6, title: 'Name the First Bets' },
          { id: 'lesson-2-1-3', searchTerms: 'c bet, check raise, donk bet, float, probe bet, barrel', day: 6, title: 'Name the Bets After the Flop' },
          { id: 'lesson-2-1-4', searchTerms: 'rainbow board, two tone board, monotone board, wet board, dry board, brick, cooler, bad beat', day: 6, title: 'Describe the Board' },
          { id: 'lesson-2-1-5', searchTerms: 'nit, tag, lag, calling station, maniac, hero, villain, rake, muck', day: 6, title: 'Understand Table Talk' },
        ],
      },
      {
        id: 'course-2-2',
        headerArt: 'training-table-wizard',
        phaseId: 'phase-2',
        number: '2.2',
        title: 'Taking a Turn in a Live Game',
        days: [7],
        estMinutes: 25,
        labId: 'floor-ruling',
        labTitle: 'TDA Floor Director Ruling Simulator',
        gtoBridgeGames: [],
        lessons: [
          { id: 'lesson-2-2-1', searchTerms: 'one chip rule, verbal is binding, big blind, limp', day: 7, title: 'Call With One Chip' },
          { id: 'lesson-2-2-2', searchTerms: 'string bet, verbal is binding, one chip rule, splashing the pot', day: 7, title: 'Make Your Bet in One Motion' },
          { id: 'lesson-2-2-3', searchTerms: 'verbal is binding, angle shoot, min raise, calling floor', day: 7, title: 'Say Exactly What You Mean' },
          { id: 'lesson-2-2-4', searchTerms: 'acting out of turn, protecting your hand, muck, calling floor', day: 7, title: 'Protect Your Cards' },
          { id: 'lesson-2-2-5', searchTerms: 'showdown, cards speak, show one show all, big chips in front', day: 7, title: 'Show a Hand for the Pot' },
        ],
      },
      {
        id: 'course-2-3',
        headerArt: 'training-study-group',
        phaseId: 'phase-2',
        number: '2.3',
        title: 'Good Table Manners',
        days: [8],
        estMinutes: 22,
        labId: 'floor-ruling',
        labMode: 'etiquette',
        labTitle: 'Etiquette & Angle-Shoot Judge',
        gtoBridgeGames: [],
        lessons: [
          { id: 'lesson-2-3-1', searchTerms: 'one player to a hand, show one show all, muck, calling floor', day: 8, title: 'Let Each Player Decide' },
          { id: 'lesson-2-3-2', searchTerms: 'slowroll, splashing the pot, rabbit hunting, showdown', day: 8, title: 'Move Chips and Cards Clearly' },
          { id: 'lesson-2-3-3', searchTerms: 'angle shoot, calling floor, rake, big chips in front, cards speak', day: 8, title: 'Ask for a Ruling' },
          { id: 'lesson-2-3-4', searchTerms: 'dont tap the glass, fish, bad beat, tilt', day: 8, title: 'Keep the Game Moving' },
          { id: 'lesson-2-3-5', searchTerms: 'time bank, play credit, one player to a hand, dont tap the glass', day: 8, title: 'Take Your Seat Online' },
        ],
      },
      {
        id: 'course-2-4',
        headerArt: 'training-session-warmup',
        phaseId: 'phase-2',
        number: '2.4',
        title: 'Your First Live Game',
        days: [9, 10],
        estMinutes: 20,
        labId: 'chip-stack-speed',
        labMode: 'pot',
        labTitle: 'Live Chip-Stack & Pot Counting Drill',
        gtoBridgeGames: [],
        lessons: [
          { id: 'lesson-2-4-1', searchTerms: 'waitlist, must move table, cash game, buy in, rake, pot limit omaha, brush', day: 9, title: 'Before Your First Visit' },
          { id: 'lesson-2-4-2', searchTerms: 'buy in, big blind, small blind, dealer button, table stakes, wait for the big blind, big chips in front', day: 9, title: 'Join a Live Table' },
          { id: 'lesson-2-4-3', searchTerms: 'color up, big chips in front, cash game, table balancing, cash out', day: 9, title: 'Stack and Count Chips' },
          { id: 'lesson-2-4-4', searchTerms: 'straddle, chop the blinds, run it twice, bomb pot, bad beat jackpot', day: 10, title: 'Ask About Optional Rules' },
          { id: 'lesson-2-4-5', searchTerms: 'play credit, six max, time bank, waitlist, verbal is binding', day: 10, title: 'Rehearse Your First Session' },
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
    subtitle: 'Choose starting hands and work out the price of a call.',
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
        headerArt: 'training-range-browser',
        phaseId: 'phase-3',
        number: '3.1',
        title: 'Choose Your Starting Cards',
        days: [11],
        estMinutes: 24,
        labId: 'hand-matrix',
        labTitle: '169-Hand Matrix Tier Sorter',
        gtoBridgeGames: ['cash-001'],
        lessons: [
          { id: 'lesson-3-1-1', searchTerms: 'combo, range, vpip', day: 11, title: 'Read a Starting-Hand Chart' },
          { id: 'lesson-3-1-2', searchTerms: 'range, rfi, in position', day: 11, title: 'Compare Starting Hands' },
          { id: 'lesson-3-1-3', searchTerms: 'equity, backdoor draw, implied odds', day: 11, title: 'Look for Connected Cards' },
          { id: 'lesson-3-1-4', searchTerms: 'reverse implied odds, implied odds, cold call', day: 11, title: 'When a Pair Is Second Best' },
          { id: 'lesson-3-1-5', searchTerms: 'vpip, expected value, range', day: 11, title: 'Fold and Wait for a Better Spot' },
        ],
      },
      {
        id: 'course-3-2',
        headerArt: 'training-preflop-advisor',
        phaseId: 'phase-3',
        number: '3.2',
        title: 'When You Are First to Raise',
        days: [12],
        estMinutes: 25,
        labId: 'hand-matrix',
        labTitle: 'Seat-By-Seat Open Range Builder',
        gtoBridgeGames: ['cash-001', 'cash-006'],
        lessons: [
          { id: 'lesson-3-2-1', searchTerms: 'rfi, fold equity, isolation raise, capped range', day: 12, title: 'Be First to Raise' },
          { id: 'lesson-3-2-2', searchTerms: 'rfi, out of position, range advantage', day: 12, title: 'Starting From Early Position' },
          { id: 'lesson-3-2-3', searchTerms: 'rfi, range, combo', day: 12, title: 'Add Hands in Middle Position' },
          { id: 'lesson-3-2-4', searchTerms: 'dealer button, in position, rfi, fold equity', day: 12, title: 'Open From Late Position' },
          { id: 'lesson-3-2-5', searchTerms: 'rfi, isolation raise, sizing tell, blinds', day: 12, title: 'Choose an Opening Size' },
        ],
      },
      {
        id: 'course-3-3',
        headerArt: 'training-blind-defense',
        phaseId: 'phase-3',
        number: '3.3',
        title: 'When Someone Raises',
        days: [13],
        estMinutes: 25,
        labId: 'hand-matrix',
        labMode: 'facing',
        labTitle: 'Facing Raise Response Lab',
        gtoBridgeGames: ['cash-003', 'cash-007'],
        lessons: [
          { id: 'lesson-3-3-1', searchTerms: 'cold call, rfi, range, reverse implied odds', day: 13, title: 'Face an Opening Raise' },
          { id: 'lesson-3-3-2', searchTerms: '3 bet, blocker, polarized range, linear range', day: 13, title: 'Understand a Re-Raise' },
          { id: 'lesson-3-3-3', searchTerms: 'blinds, pot odds, out of position, under defense', day: 13, title: 'Defend the Big Blind' },
          { id: 'lesson-3-3-4', searchTerms: 'squeeze, capped range, 3 bet, fold equity', day: 13, title: 'Raise After a Raise and a Call' },
          { id: 'lesson-3-3-5', searchTerms: 'cold call, 3 bet, squeeze, out of position', day: 13, title: 'Think Before Calling' },
        ],
      },
      {
        id: 'course-3-4',
        headerArt: 'training-pot-geometry',
        phaseId: 'phase-3',
        number: '3.4',
        title: 'Draws and the Price to Call',
        days: [14, 15, 16],
        estMinutes: 30,
        labId: 'pot-odds-outs',
        labTitle: 'Pot Odds & Rule-Of-4-And-2 Speed Lab',
        gtoBridgeGames: ['adv-006', 'adv-011'],
        lessons: [
          { id: 'lesson-3-4-1', searchTerms: 'outs, equity, wet board', day: 14, title: 'Count Helpful Cards' },
          { id: 'lesson-3-4-2', searchTerms: 'outs, equity, pot odds', day: 14, title: 'Estimate a Draw' },
          { id: 'lesson-3-4-3', searchTerms: 'pot odds, equity, expected value', day: 15, title: 'Work Out the Price of a Call' },
          { id: 'lesson-3-4-4', searchTerms: 'expected value, implied odds, effective stack, pot odds', day: 15, title: 'Look Beyond This One Result' },
          { id: 'lesson-3-4-5', searchTerms: 'spr, effective stack, 3 bet, implied odds', day: 16, title: 'Compare Stacks With the Pot' },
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
    subtitle: 'Make a plan as the shared cards arrive.',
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
        headerArt: 'training-hand-lab',
        phaseId: 'phase-4',
        number: '4.1',
        title: 'Read the Flop',
        days: [17],
        estMinutes: 25,
        labId: 'board-texture',
        labMode: 'texture',
        labTitle: 'Board Texture & Advantage Classifier',
        gtoBridgeGames: ['cash-022', 'adv-008'],
        lessons: [
          { id: 'lesson-4-1-1', searchTerms: 'top pair top kicker, overpair, outs, board texture', day: 17, title: 'What Did the Flop Give You?' },
          { id: 'lesson-4-1-2', searchTerms: 'board texture, dry board, wet board, rainbow board', day: 17, title: 'Read the Flop' },
          { id: 'lesson-4-1-3', searchTerms: 'paired board, monotone board, blocker, overpair', day: 17, title: 'Spot Paired and Single-Suit Boards' },
          { id: 'lesson-4-1-4', searchTerms: 'range, range advantage, nut advantage, the nuts', day: 17, title: 'Who Can Have the Strongest Hand?' },
          { id: 'lesson-4-1-5', searchTerms: 'range, combo, villain, showdown', day: 17, title: 'Think in Groups of Hands' },
        ],
      },
      {
        id: 'course-4-2',
        headerArt: 'training-multiway-postflop',
        phaseId: 'phase-4',
        number: '4.2',
        title: 'Betting After the Flop',
        days: [18, 19],
        estMinutes: 25,
        labId: 'board-texture',
        labMode: 'cbet',
        labTitle: 'C-Bet Sizing & Frequency Lab',
        gtoBridgeGames: ['cash-002', 'cash-006'],
        lessons: [
          { id: 'lesson-4-2-1', searchTerms: 'value bet, bluff, showdown, expected value', day: 18, title: 'Give Your Bet a Purpose' },
          { id: 'lesson-4-2-2', searchTerms: 'c bet, dry board, range advantage, sizing tell', day: 18, title: 'Try a Small Flop Bet' },
          { id: 'lesson-4-2-3', searchTerms: 'wet board, pot odds, value bet, semi bluff', day: 19, title: 'When a Larger Bet Makes Sense' },
          { id: 'lesson-4-2-4', searchTerms: 'check back, pot control, in position, probe bet', day: 19, title: 'Check Behind' },
          { id: 'lesson-4-2-5', searchTerms: 'bluff, fold equity, value bet, c bet', day: 19, title: 'Play Against Several Opponents' },
        ],
      },
      {
        id: 'course-4-3',
        headerArt: 'training-spot-trainer',
        phaseId: 'phase-4',
        number: '4.3',
        title: 'When to Bet, Check or Fold',
        days: [20, 21],
        estMinutes: 26,
        labId: 'board-texture',
        labMode: 'cbet',
        labTitle: 'Value vs. Pot Control Trainer',
        gtoBridgeGames: ['cash-004', 'cash-024'],
        lessons: [
          { id: 'lesson-4-3-1', searchTerms: 'c bet, in position, out of position, fold equity', day: 20, title: 'Decide Whether to Bet Again' },
          { id: 'lesson-4-3-2', searchTerms: 'slow play, value bet, monster hand, set', day: 20, title: 'Build a Pot With a Strong Hand' },
          { id: 'lesson-4-3-3', searchTerms: 'thin value bet, value bet, river, calling station', day: 21, title: 'Find a Small River Value Bet' },
          { id: 'lesson-4-3-4', searchTerms: 'pot control, in position, thin value bet, spr', day: 21, title: 'Keep a Medium Hand Manageable' },
          { id: 'lesson-4-3-5', searchTerms: 'check raise, exploitative play, villain, spr', day: 21, title: 'Reconsider After a Big Raise' },
        ],
      },
      {
        id: 'course-4-4',
        headerArt: 'training-villain-range',
        phaseId: 'phase-4',
        number: '4.4',
        title: 'The Turn, Bluffs and the River',
        days: [22, 23],
        estMinutes: 26,
        labId: 'board-texture',
        labMode: 'cbet',
        labTitle: 'Semi-Bluff & River Decision Lab',
        gtoBridgeGames: ['cash-005', 'cash-012'],
        lessons: [
          { id: 'lesson-4-4-1', searchTerms: 'turn, brick, scare card, barrel', day: 22, title: 'Read the Turn Card' },
          { id: 'lesson-4-4-2', searchTerms: 'semi bluff, fold equity, outs, equity', day: 22, title: 'Bluff With a Draw' },
          { id: 'lesson-4-4-3', searchTerms: 'blocker, bluff, fold equity, range', day: 22, title: 'Choose a Bluff Candidate' },
          { id: 'lesson-4-4-4', searchTerms: 'calling station, capped range, fold equity, nit', day: 23, title: 'Choose Who to Bluff' },
          { id: 'lesson-4-4-5', searchTerms: 'polarized range, pot odds, river, thin value bet', day: 23, title: 'Decide on the River' },
        ],
      },
    ],
  },
  {
    id: 'phase-5',
    number: 5,
    slug: 'winning-player-blueprint',
    pillarId: 'winning_mindset',
    title: 'Phase 5: Putting It Together',
    subtitle: 'Read opponents, handle tournaments, manage your budget and play your first real session.',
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
        headerArt: 'training-player-profiles',
        phaseId: 'phase-5',
        number: '5.1',
        title: 'Observe Your Opponents',
        days: [24, 25],
        estMinutes: 25,
        labId: 'board-texture',
        labMode: 'exploit',
        labTitle: 'Player Archetype Exploit Profiler',
        gtoBridgeGames: ['cash-020', 'adv-015'],
        lessons: [
          { id: 'lesson-5-1-1', searchTerms: 'exploitative play, vpip, gto, villain', day: 24, title: 'Notice Playing Patterns' },
          { id: 'lesson-5-1-2', searchTerms: 'exploitative play, value bet, thin value bet, isolation raise', day: 24, title: 'Play Against Frequent Callers' },
          { id: 'lesson-5-1-3', searchTerms: 'exploitative play, fold equity, 3 bet, implied odds', day: 25, title: 'Play Against Selective Opponents' },
          { id: 'lesson-5-1-4', searchTerms: 'exploitative play, trap, variance, in position', day: 25, title: 'Play Against Frequent Raisers' },
          { id: 'lesson-5-1-5', searchTerms: 'in position, exploitative play, rake, waitlist', day: 25, title: 'Choose a Comfortable Table' },
        ],
      },
      {
        id: 'course-5-2',
        headerArt: 'training-tournament-prep',
        phaseId: 'phase-5',
        number: '5.2',
        title: 'Practice Tournament Decisions',
        days: [26, 27],
        estMinutes: 26,
        labId: 'pot-odds-outs',
        labMode: 'icm',
        labTitle: 'Short-Stack Push/Fold & ICM Drill',
        gtoBridgeGames: ['mtt-001', 'mtt-002', 'mtt-003'],
        lessons: [
          { id: 'lesson-5-2-1', searchTerms: 'blinds, effective stack, icm, rake', day: 26, title: 'Cash Games and Tournaments' },
          { id: 'lesson-5-2-2', searchTerms: 'effective stack, fold equity, blinds, icm', day: 26, title: 'Measure a Tournament Stack' },
          { id: 'lesson-5-2-3', searchTerms: 'fold equity, nash equilibrium, equity, effective stack', day: 27, title: 'When a Stack Gets Short' },
          { id: 'lesson-5-2-4', searchTerms: 'icm, effective stack, equity, fold equity', day: 27, title: 'Understand the Money Bubble' },
          { id: 'lesson-5-2-5', searchTerms: 'icm, rfi, dealer button, fold equity', day: 27, title: 'Adjust at a Final Table' },
        ],
      },
      {
        id: 'course-5-3',
        headerArt: 'training-mental-journal',
        phaseId: 'phase-5',
        number: '5.3',
        title: 'Manage Your Budget and Focus',
        days: [28],
        estMinutes: 24,
        labId: 'felt-lab',
        labTitle: 'Tilt & Discipline Decision Check',
        gtoBridgeGames: ['psy-001', 'psy-014', 'psy-016'],
        lessons: [
          { id: 'lesson-5-3-1', searchTerms: 'variance, expected value, effective stack, tilt', day: 28, title: 'Set a Play Budget' },
          { id: 'lesson-5-3-2', searchTerms: 'variance, expected value, equity, gto', day: 28, title: 'Expect Ups and Downs' },
          { id: 'lesson-5-3-3', searchTerms: 'expected value, variance, tilt, pot odds', day: 28, title: 'Review the Decision' },
          { id: 'lesson-5-3-4', searchTerms: 'tilt, variance, expected value', day: 28, title: 'Know When to Pause' },
          { id: 'lesson-5-3-5', searchTerms: 'tilt, gto, exploitative play', day: 28, title: 'Prepare and Reflect' },
        ],
      },
      {
        id: 'course-5-4',
        headerArt: 'training-my-playbook',
        phaseId: 'phase-5',
        number: '5.4',
        title: 'Review Hands and Play for Real',
        days: [29, 30],
        estMinutes: 28,
        labId: 'felt-lab',
        labTitle: 'The Felt Lab: 10-Hand Graduation Match',
        gtoBridgeGames: ['cash-001', 'cash-002', 'mtt-001', 'psy-001'],
        lessons: [
          { id: 'lesson-5-4-1', searchTerms: 'rfi, c bet, spr, value bet, exploitative play', day: 29, title: 'Use a Hand Checklist' },
          { id: 'lesson-5-4-2', searchTerms: 'effective stack, villain, range, gto', day: 29, title: 'Record a Hand' },
          { id: 'lesson-5-4-3', searchTerms: 'c bet, pot odds, thin value bet, spr', day: 29, title: 'Practice Five Common Decisions' },
          { id: 'lesson-5-4-4', searchTerms: 'exploitative play, icm, fold equity, value bet', day: 30, title: 'Practice Five New Situations' },
          { id: 'lesson-5-4-5', searchTerms: 'first real session, session plan, stop-loss, budget, hand review', day: 30, title: 'Play Your First Real Session' },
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

/**
 * Diamond rewards for getting things right along the way. Every amount is
 * resolved on the server from diamond_reward_catalog through award_diamonds_v2,
 * and each reward is paid at most once per course or exam for each account
 * (its ledger reference carries the course or exam id). The phase and capstone
 * milestone amounts live on ACADEMY_PHASES and CAPSTONE_EXAM.
 */
export const ACADEMY_BONUS_REWARDS = Object.freeze({
  courseComplete: Object.freeze({
    actionKey: 'academy_course_complete',
    diamonds: 5,
    badgeSlug: 'course-complete',
    label: 'Course Quiz Passed',
    description: 'Pass a course quiz for the first time.',
  }),
  perfectExam: Object.freeze({
    actionKey: 'academy_perfect_score',
    diamonds: 10,
    badgeSlug: 'perfect-score',
    label: 'Perfect Exam Score',
    description: 'Answer every question correctly on a phase exam or the graduation capstone.',
  }),
  // Lifetime, once: a server-graded Felt Lab Champion Run pass
  // (/api/training/academy/felt-champion-run). Client-scored lab runs pay 0.
  feltLabChampion: Object.freeze({
    actionKey: 'academy_felt_lab_champion',
    diamonds: 25,
    badgeSlug: 'felt-lab-champion',
    label: 'Felt Lab Champion',
    description: 'Pass a server-graded Felt Lab Champion Run.',
  }),
});

export function academyDiamondRewardTotal() {
  const milestones = ACADEMY_PHASES.reduce((sum, phase) => sum + phase.rewardDiamonds, 0) + CAPSTONE_EXAM.rewardDiamonds;
  const courses = ACADEMY_PHASES.reduce((sum, phase) => sum + phase.courses.length, 0) * ACADEMY_BONUS_REWARDS.courseComplete.diamonds;
  const perfect = (ACADEMY_PHASES.length + 1) * ACADEMY_BONUS_REWARDS.perfectExam.diamonds;
  const labs = ACADEMY_BONUS_REWARDS.feltLabChampion.diamonds;
  return { milestones, courses, perfect, labs, total: milestones + courses + perfect + labs };
}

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
