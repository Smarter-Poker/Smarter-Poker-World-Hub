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

import { lessonSlotsForCourse } from './lessonRegistry.mjs';

// Per-topic lesson metadata. Placement (slot id, course, day, free preview)
// comes from lessonRegistry.mjs, so a reorder never edits this table.
export const LESSON_TOPIC_META = Object.freeze({
  'meet-the-cards': { title: 'Meet the Cards', searchTerms: 'rank, suit, deck, ten, ace, hole cards, board, flop, turn, river, best five, pair, hand ladder' },
  'how-a-hand-is-won': { title: 'How a Hand Is Won', searchTerms: 'showdown, split pot, muck' },
  'find-button-and-blinds': { title: 'Find the Button and Blinds', searchTerms: 'dealer button, small blind, big blind, ante' },
  'follow-the-deal': { title: 'Follow the Deal', searchTerms: 'flop, turn, river, burn card' },
  'the-five-actions': { title: 'Check, Bet, Call, Raise or Fold', searchTerms: 'check raise, verbal is binding, string bet, all in' },
  'spot-a-pair': { title: 'Spot a Pair', searchTerms: 'high card, one pair, two pair, three of a kind, set, trips, top pair top kicker, kicker' },
  'stronger-hands': { title: 'Recognize the Stronger Hands', searchTerms: 'straight, flush, full house, four of a kind, quads, straight flush, royal flush, the nuts, paired board, monotone board' },
  'best-five-cards': { title: 'Pick Your Best Five Cards', searchTerms: 'split pot, broadway, the nuts, showdown' },
  'break-a-tie': { title: 'Break a Tie', searchTerms: 'kicker, counterfeited, split pot, odd chip rule' },
  'where-an-ace-fits': { title: 'Where an Ace Fits', searchTerms: 'wheel, broadway, the nuts, split pot' },
  'count-your-chips': { title: 'Count Your Chips', searchTerms: 'big blind, small blind, effective stack, buy in' },
  'read-a-stack': { title: 'Read a Stack at a Glance', searchTerms: 'buy in, effective stack, big chips in front, play credit' },
  'size-a-legal-raise': { title: 'Size a Legal Raise', searchTerms: 'min raise, 3 bet, all in, big blind' },
  'what-all-in-means': { title: 'What All-In Means', searchTerms: 'all in, effective stack, side pot, showdown' },
  'choose-a-game-format': { title: 'Choose a Game Format', searchTerms: 'cash game, mtt, sng, play credit' },
  'find-your-seat': { title: 'Find Your Seat', searchTerms: 'under the gun, hijack, cutoff, dealer button, six max' },
  'whose-turn-is-it': { title: 'Whose Turn Is It?', searchTerms: 'dealer button, small blind, under the gun, acting out of turn' },
  'why-acting-last-helps': { title: 'See Why Acting Last Helps', searchTerms: 'in position, out of position, pot control, check back' },
  'play-from-the-button': { title: 'Play From the Button', searchTerms: 'dealer button, small blind, big blind, out of position' },
  'hands-by-position': { title: 'Choose Hands by Position', searchTerms: 'range, rfi, under the gun, dealer button' },
  'read-a-hand-name': { title: 'Read a Hand Name', searchTerms: 'suited, offsuit, pocket pair, broadway, the nuts, combo' },
  'name-the-first-bets': { title: 'Name the First Bets', searchTerms: 'limp, rfi, 3 bet, 4 bet, squeeze, isolation raise, straddle' },
  'name-bets-after-the-flop': { title: 'Name the Bets After the Flop', searchTerms: 'c bet, check raise, donk bet, float, probe bet, barrel' },
  'describe-the-board': { title: 'Describe the Board', searchTerms: 'rainbow board, two tone board, monotone board, wet board, dry board, brick, cooler, bad beat' },
  'table-talk': { title: 'Understand Table Talk', searchTerms: 'nit, tag, lag, calling station, maniac, hero, villain, rake, muck' },
  'call-with-one-chip': { title: 'Call With One Chip', searchTerms: 'one chip rule, verbal is binding, big blind, limp' },
  'bet-in-one-motion': { title: 'Make Your Bet in One Motion', searchTerms: 'string bet, verbal is binding, one chip rule, splashing the pot' },
  'say-what-you-mean': { title: 'Say Exactly What You Mean', searchTerms: 'verbal is binding, angle shoot, min raise, calling floor' },
  'protect-your-cards': { title: 'Protect Your Cards', searchTerms: 'acting out of turn, protecting your hand, muck, calling floor' },
  'show-for-the-pot': { title: 'Show a Hand for the Pot', searchTerms: 'showdown, cards speak, show one show all, big chips in front' },
  'let-each-player-decide': { title: 'Let Each Player Decide', searchTerms: 'one player to a hand, show one show all, muck, calling floor' },
  'move-chips-clearly': { title: 'Move Chips and Cards Clearly', searchTerms: 'slowroll, splashing the pot, rabbit hunting, showdown' },
  'ask-for-a-ruling': { title: 'Ask for a Ruling', searchTerms: 'angle shoot, calling floor, rake, big chips in front, cards speak' },
  'keep-the-game-moving': { title: 'Keep the Game Moving', searchTerms: 'dont tap the glass, fish, bad beat, tilt' },
  'take-your-seat-online': { title: 'Take Your Seat Online', searchTerms: 'time bank, play credit, one player to a hand, dont tap the glass' },
  'before-your-first-visit': { title: 'Before Your First Visit', searchTerms: 'waitlist, must move table, cash game, buy in, rake, pot limit omaha, brush' },
  'join-a-live-table': { title: 'Join a Live Table', searchTerms: 'buy in, big blind, small blind, dealer button, table stakes, wait for the big blind, big chips in front' },
  'stack-and-count-chips': { title: 'Stack and Count Chips', searchTerms: 'color up, big chips in front, cash game, table balancing, cash out' },
  'optional-rules': { title: 'Ask About Optional Rules', searchTerms: 'straddle, chop the blinds, run it twice, bomb pot, bad beat jackpot' },
  'rehearse-first-session': { title: 'Rehearse Your First Session', searchTerms: 'play credit, six max, time bank, waitlist, verbal is binding' },
  'read-a-starting-hand-chart': { title: 'Read a Starting-Hand Chart', searchTerms: 'combo, range, vpip' },
  'compare-starting-hands': { title: 'Compare Starting Hands', searchTerms: 'range, rfi, in position' },
  'connected-cards': { title: 'Look for Connected Cards', searchTerms: 'equity, backdoor draw, implied odds' },
  'second-best-pair': { title: 'When a Pair Is Second Best', searchTerms: 'reverse implied odds, implied odds, cold call' },
  'fold-and-wait': { title: 'Fold and Wait for a Better Spot', searchTerms: 'vpip, expected value, range' },
  'be-first-to-raise': { title: 'Be First to Raise', searchTerms: 'rfi, fold equity, isolation raise, capped range' },
  'open-early-position': { title: 'Starting From Early Position', searchTerms: 'rfi, out of position, range advantage' },
  'open-middle-position': { title: 'Add Hands in Middle Position', searchTerms: 'rfi, range, combo' },
  'open-late-position': { title: 'Open From Late Position', searchTerms: 'dealer button, in position, rfi, fold equity' },
  'opening-size': { title: 'Choose an Opening Size', searchTerms: 'rfi, isolation raise, sizing tell, blinds' },
  'face-an-opening-raise': { title: 'Face an Opening Raise', searchTerms: 'cold call, rfi, range, reverse implied odds' },
  'understand-a-re-raise': { title: 'Understand a Re-Raise', searchTerms: '3 bet, blocker, polarized range, linear range' },
  'defend-the-big-blind': { title: 'Defend the Big Blind', searchTerms: 'blinds, pot odds, out of position, under defense' },
  'raise-after-raise-and-call': { title: 'Raise After a Raise and a Call', searchTerms: 'squeeze, capped range, 3 bet, fold equity' },
  'think-before-calling': { title: 'Think Before Calling', searchTerms: 'cold call, 3 bet, squeeze, out of position' },
  'count-helpful-cards': { title: 'Count Helpful Cards', searchTerms: 'outs, equity, wet board' },
  'estimate-a-draw': { title: 'Estimate a Draw', searchTerms: 'outs, equity, pot odds' },
  'price-of-a-call': { title: 'Work Out the Price of a Call', searchTerms: 'pot odds, equity, expected value' },
  'beyond-one-result': { title: 'Look Beyond This One Result', searchTerms: 'expected value, implied odds, effective stack, pot odds' },
  'stacks-and-the-pot': { title: 'Compare Stacks With the Pot', searchTerms: 'spr, effective stack, 3 bet, implied odds' },
  'what-the-flop-gave-you': { title: 'What Did the Flop Give You?', searchTerms: 'top pair top kicker, overpair, outs, board texture' },
  'read-the-flop': { title: 'Read the Flop', searchTerms: 'board texture, dry board, wet board, rainbow board' },
  'paired-and-single-suit-boards': { title: 'Spot Paired and Single-Suit Boards', searchTerms: 'paired board, monotone board, blocker, overpair' },
  'strongest-possible-hand': { title: 'Who Can Have the Strongest Hand?', searchTerms: 'range, range advantage, nut advantage, the nuts' },
  'groups-of-hands': { title: 'Think in Groups of Hands', searchTerms: 'range, combo, villain, showdown' },
  'bet-with-a-purpose': { title: 'Give Your Bet a Purpose', searchTerms: 'value bet, bluff, showdown, expected value' },
  'small-flop-bet': { title: 'Try a Small Flop Bet', searchTerms: 'c bet, dry board, range advantage, sizing tell' },
  'larger-bet': { title: 'When a Larger Bet Makes Sense', searchTerms: 'wet board, pot odds, value bet, semi bluff' },
  'check-behind': { title: 'Check Behind', searchTerms: 'check back, pot control, in position, probe bet' },
  'several-opponents': { title: 'Play Against Several Opponents', searchTerms: 'bluff, fold equity, value bet, c bet' },
  'bet-again': { title: 'Decide Whether to Bet Again', searchTerms: 'c bet, in position, out of position, fold equity' },
  'build-a-pot': { title: 'Build a Pot With a Strong Hand', searchTerms: 'slow play, value bet, monster hand, set' },
  'small-river-value-bet': { title: 'Find a Small River Value Bet', searchTerms: 'thin value bet, value bet, river, calling station' },
  'medium-hand-control': { title: 'Keep a Medium Hand Manageable', searchTerms: 'pot control, in position, thin value bet, spr' },
  'big-raise-reconsider': { title: 'Reconsider After a Big Raise', searchTerms: 'check raise, exploitative play, villain, spr' },
  'read-the-turn-card': { title: 'Read the Turn Card', searchTerms: 'turn, brick, scare card, barrel' },
  'bluff-with-a-draw': { title: 'Bluff With a Draw', searchTerms: 'semi bluff, fold equity, outs, equity' },
  'bluff-candidate': { title: 'Choose a Bluff Candidate', searchTerms: 'blocker, bluff, fold equity, range' },
  'who-to-bluff': { title: 'Choose Who to Bluff', searchTerms: 'calling station, capped range, fold equity, nit' },
  'decide-on-the-river': { title: 'Decide on the River', searchTerms: 'polarized range, pot odds, river, thin value bet' },
  'playing-patterns': { title: 'Notice Playing Patterns', searchTerms: 'exploitative play, vpip, gto, villain' },
  'frequent-callers': { title: 'Play Against Frequent Callers', searchTerms: 'exploitative play, value bet, thin value bet, isolation raise' },
  'selective-opponents': { title: 'Play Against Selective Opponents', searchTerms: 'exploitative play, fold equity, 3 bet, implied odds' },
  'frequent-raisers': { title: 'Play Against Frequent Raisers', searchTerms: 'exploitative play, trap, variance, in position' },
  'comfortable-table': { title: 'Choose a Comfortable Table', searchTerms: 'in position, exploitative play, rake, waitlist' },
  'cash-games-and-tournaments': { title: 'Cash Games and Tournaments', searchTerms: 'blinds, effective stack, icm, rake' },
  'tournament-stack': { title: 'Measure a Tournament Stack', searchTerms: 'effective stack, fold equity, blinds, icm' },
  'short-stack': { title: 'When a Stack Gets Short', searchTerms: 'fold equity, nash equilibrium, equity, effective stack' },
  'money-bubble': { title: 'Understand the Money Bubble', searchTerms: 'icm, effective stack, equity, fold equity' },
  'final-table': { title: 'Adjust at a Final Table', searchTerms: 'icm, rfi, dealer button, fold equity' },
  'play-budget': { title: 'Set a Play Budget', searchTerms: 'variance, expected value, effective stack, tilt' },
  'ups-and-downs': { title: 'Expect Ups and Downs', searchTerms: 'variance, expected value, equity, gto' },
  'review-the-decision': { title: 'Review the Decision', searchTerms: 'expected value, variance, tilt, pot odds' },
  'know-when-to-pause': { title: 'Know When to Pause', searchTerms: 'tilt, variance, expected value' },
  'prepare-and-reflect': { title: 'Prepare and Reflect', searchTerms: 'tilt, gto, exploitative play' },
  'hand-checklist': { title: 'Use a Hand Checklist', searchTerms: 'rfi, c bet, spr, value bet, exploitative play' },
  'record-a-hand': { title: 'Record a Hand', searchTerms: 'effective stack, villain, range, gto' },
  'five-common-decisions': { title: 'Practice Five Common Decisions', searchTerms: 'c bet, pot odds, thin value bet, spr' },
  'five-new-situations': { title: 'Practice Five New Situations', searchTerms: 'exploitative play, icm, fold equity, value bet' },
  'first-real-session': { title: 'Play Your First Real Session', searchTerms: 'first real session, session plan, stop-loss, budget, hand review' },
});

function courseLessons(courseId) {
  return lessonSlotsForCourse(courseId).map((slot) => {
    const meta = LESSON_TOPIC_META[slot.topic];
    if (!meta) throw new Error(`curriculum: no title for lesson topic ${slot.topic}`);
    return {
      id: slot.id,
      searchTerms: meta.searchTerms,
      day: slot.day,
      title: meta.title,
      ...(slot.previewFree ? { previewFree: true } : {}),
    };
  });
}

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
        lessons: courseLessons('course-1-1'),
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
        lessons: courseLessons('course-1-2'),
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
        lessons: courseLessons('course-1-3'),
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
        lessons: courseLessons('course-1-4'),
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
        lessons: courseLessons('course-2-1'),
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
        lessons: courseLessons('course-2-2'),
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
        lessons: courseLessons('course-2-3'),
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
        lessons: courseLessons('course-2-4'),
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
        lessons: courseLessons('course-3-1'),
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
        lessons: courseLessons('course-3-2'),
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
        lessons: courseLessons('course-3-3'),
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
        lessons: courseLessons('course-3-4'),
      },
    ],
  },
  {
    id: 'phase-4',
    number: 4,
    slug: 'postflop-mastery',
    pillarId: 'postflop',
    title: 'Phase 4: Playing After the Flop',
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
        title: 'Understand the Flop',
        days: [17],
        estMinutes: 25,
        labId: 'board-texture',
        labMode: 'texture',
        labTitle: 'Board Texture & Advantage Classifier',
        gtoBridgeGames: ['cash-022', 'adv-008'],
        lessons: courseLessons('course-4-1'),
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
        lessons: courseLessons('course-4-2'),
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
        lessons: courseLessons('course-4-3'),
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
        lessons: courseLessons('course-4-4'),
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
        lessons: courseLessons('course-5-1'),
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
        lessons: courseLessons('course-5-2'),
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
        lessons: courseLessons('course-5-3'),
      },
      {
        id: 'course-5-4',
        headerArt: 'training-my-playbook',
        phaseId: 'phase-5',
        number: '5.4',
        title: 'Review Hands and Play Your First Session',
        days: [29, 30],
        estMinutes: 28,
        labId: 'felt-lab',
        labTitle: 'The Felt Lab: 10-Hand Graduation Match',
        gtoBridgeGames: ['cash-001', 'cash-002', 'mtt-001', 'psy-001'],
        lessons: courseLessons('course-5-4'),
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

// Only listed milestones belong on the Course 1 certificate and reward card.
// The same table also contains Course 2 receipts and can grow more tracks.
const courseOneMilestoneKeys = new Set([
  ...ACADEMY_PHASES.map((phase) => phase.rewardActionKey),
  CAPSTONE_EXAM.rewardActionKey,
  ACADEMY_BONUS_REWARDS.feltLabChampion.actionKey,
  ...ACADEMY_PHASES.flatMap((phase) => phase.courses.map((course) =>
    `${ACADEMY_BONUS_REWARDS.courseComplete.actionKey}:${course.id}`)),
  ...[...ACADEMY_PHASES, CAPSTONE_EXAM].map((exam) =>
    `${ACADEMY_BONUS_REWARDS.perfectExam.actionKey}:${exam.id}`),
]);

export function isCourseOneMilestone(row) {
  return courseOneMilestoneKeys.has(row?.milestone_key);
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
