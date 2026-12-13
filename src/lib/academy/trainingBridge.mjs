/**
 * POKER ACADEMY -> GTO TRAINING BRIDGE & ACTION LINKS (pure, client-safe)
 * ===========================================================================
 * Maps every Academy phase/chapter, course, and key lesson topic to:
 *   1. A verified /hub/training game launch route (TRAINING_LIBRARY.js IDs)
 *   2. A matching Felt Lab practice pack (/hub/training/academy/felt-lab?pack=...)
 *   3. A verified worked-example video clip (/hub/poker-academy?tab=videos#guide-...)
 *   4. A verified glossary term anchor (/hub/poker-academy/lingo#term-...)
 *
 * Kept free of TRAINING_LIBRARY.js and lessonVideos.json imports so browser
 * bundles stay lean; __tests__/academy-tier3-growth-and-coaching.test.mjs
 * verifies 100% parity against TRAINING_LIBRARY.js, feltLabPracticePacks.js,
 * lessonVideos.json, and lingo.js.
 * ===========================================================================
 */

import { reviewedGameId } from '../training/trainingReviewCoverage.mjs';
import { lessonSlotForId, topicForLessonId } from '../../content/academy/lessonRegistry.mjs';

export const DRILL_CTA_LABEL = 'Drill This Spot In Training';

function buildBridge({
  gameId,
  gameName,
  packId,
  packLabel,
  clipSlug,
  clipTitle,
  lingoSlug,
  lingoTerm,
}) {
  return Object.freeze({
    gameId,
    gameName,
    drillHref: `/hub/training?autoLaunch=${encodeURIComponent(gameId)}`,
    arenaHref: `/hub/training/arena/${encodeURIComponent(gameId)}`,
    drillLabel: DRILL_CTA_LABEL,
    packId,
    packLabel,
    feltLabHref: `/hub/training/academy/felt-lab?pack=${encodeURIComponent(packId)}`,
    clipSlug,
    clipTitle,
    clipHref: `/hub/poker-academy?tab=videos#guide-${encodeURIComponent(clipSlug)}`,
    lingoSlug,
    lingoTerm,
    glossaryHref: `/hub/poker-academy/lingo#term-${encodeURIComponent(lingoSlug)}`,
  });
}

export const PHASE_TRAINING_BRIDGES = Object.freeze({
  'phase-1': buildBridge({
    gameId: 'cash-006',
    gameName: 'Position Power',
    packId: 'nine-max',
    packLabel: '9-Max Live Ring',
    clipSlug: 'six-max-positions',
    clipTitle: 'Six Seats And The Power Of Acting Last',
    lingoSlug: 'position',
    lingoTerm: 'Position',
  }),
  'phase-2': buildBridge({
    gameId: 'cash-020',
    gameName: 'Table Selection',
    packId: 'live-rules',
    packLabel: 'Live Casino Rules And Etiquette',
    clipSlug: 'first-live-table',
    clipTitle: 'Your First Live Table',
    lingoSlug: 'one-chip-rule',
    lingoTerm: 'One-Chip Rule',
  }),
  'phase-3': buildBridge({
    gameId: 'cash-001',
    gameName: 'Preflop Blueprint',
    packId: 'multiway',
    packLabel: 'Multiway And Straddle Pots',
    clipSlug: 'open-raising-by-position',
    clipTitle: 'First In: Expanding Ranges From UTG To Button',
    lingoSlug: 'pot-odds',
    lingoTerm: 'Pot Odds',
  }),
  'phase-4': buildBridge({
    gameId: 'cash-002',
    gameName: 'C-Bet Academy',
    packId: 'multiway',
    packLabel: 'Multiway And Straddle Pots',
    clipSlug: 'continuation-betting-and-multiway',
    clipTitle: 'Continuation Betting: Small Bets, Big Bets And Several Opponents',
    lingoSlug: 'c-bet',
    lingoTerm: 'C-Bet',
  }),
  'phase-5': buildBridge({
    gameId: 'mtt-001',
    gameName: 'Push/Fold Mastery',
    packId: 'bubble',
    packLabel: 'Tournament Bubble',
    clipSlug: 'tournament-stacks-and-push-fold',
    clipTitle: 'Tournament Stacks In Big Blinds And Short-Stack Push/Fold',
    lingoSlug: 'icm',
    lingoTerm: 'ICM',
  }),
});

export const COURSE_TRAINING_BRIDGES = Object.freeze({
  'course-1-1': buildBridge({
    gameId: 'cash-001',
    gameName: 'Preflop Blueprint',
    packId: 'nine-max',
    packLabel: '9-Max Live Ring',
    clipSlug: 'deal-to-pot',
    clipTitle: 'One Hand From Deal To Pot',
    lingoSlug: 'dealer-button',
    lingoTerm: 'Dealer Button',
  }),
  'course-1-2': buildBridge({
    gameId: 'hand-lab',
    gameName: 'Hand Lab V2',
    packId: 'nine-max',
    packLabel: '9-Max Live Ring',
    clipSlug: 'best-five',
    clipTitle: 'Which Five Cards Win?',
    lingoSlug: 'kicker',
    lingoTerm: 'Kicker',
  }),
  'course-1-3': buildBridge({
    gameId: 'adv-011',
    gameName: 'SPR Mastery',
    packId: 'nine-max',
    packLabel: '9-Max Live Ring',
    clipSlug: 'chips-and-side-pots',
    clipTitle: 'Count Chips And Build A Side Pot',
    lingoSlug: 'all-in',
    lingoTerm: 'All-In',
  }),
  'course-1-4': PHASE_TRAINING_BRIDGES['phase-1'],
  'course-2-1': buildBridge({
    gameId: 'cash-001',
    gameName: 'Preflop Blueprint',
    packId: 'live-rules',
    packLabel: 'Live Casino Rules And Etiquette',
    clipSlug: 'table-talk-decoded',
    clipTitle: 'Plain-English Table Talk From Deal To River',
    lingoSlug: 'suited',
    lingoTerm: 'Suited (AKs)',
  }),
  'course-2-2': buildBridge({
    gameId: 'psy-002',
    gameName: 'Timing Discipline',
    packId: 'live-rules',
    packLabel: 'Live Casino Rules And Etiquette',
    clipSlug: 'first-live-table',
    clipTitle: 'Your First Live Table',
    lingoSlug: 'one-chip-rule',
    lingoTerm: 'One-Chip Rule',
  }),
  'course-2-3': buildBridge({
    gameId: 'psy-006',
    gameName: 'Focus Flow',
    packId: 'live-rules',
    packLabel: 'Live Casino Rules And Etiquette',
    clipSlug: 'etiquette-and-floor-safety',
    clipTitle: 'Clean Etiquette, Straddles, Calling The Floor And Playing Online',
    lingoSlug: 'calling-floor',
    lingoTerm: 'Calling Floor',
  }),
  'course-2-4': PHASE_TRAINING_BRIDGES['phase-2'],
  'course-3-1': buildBridge({
    gameId: 'cash-001',
    gameName: 'Preflop Blueprint',
    packId: 'nine-max',
    packLabel: '9-Max Live Ring',
    clipSlug: 'starting-hand-chart-and-dominance',
    clipTitle: 'Reading The 13x13 Chart And Avoiding Dominated Hands',
    lingoSlug: 'range',
    lingoTerm: 'Range',
  }),
  'course-3-2': buildBridge({
    gameId: 'cash-006',
    gameName: 'Position Power',
    packId: 'nine-max',
    packLabel: '9-Max Live Ring',
    clipSlug: 'open-raising-by-position',
    clipTitle: 'First In: Expanding Ranges From UTG To Button',
    lingoSlug: 'rfi',
    lingoTerm: 'RFI',
  }),
  'course-3-3': buildBridge({
    gameId: 'cash-003',
    gameName: 'Defense Matrix',
    packId: 'multiway',
    packLabel: 'Multiway And Straddle Pots',
    clipSlug: 'facing-raises-3bets-and-squeezes',
    clipTitle: 'Facing An Open: Fold, Call In Position, 3-Bet Or Squeeze',
    lingoSlug: '3-bet',
    lingoTerm: '3-Bet',
  }),
  'course-3-4': buildBridge({
    gameId: 'adv-006',
    gameName: 'EV Calculations',
    packId: 'multiway',
    packLabel: 'Multiway And Straddle Pots',
    clipSlug: 'price-a-draw',
    clipTitle: 'Price A Draw On The Turn',
    lingoSlug: 'pot-odds',
    lingoTerm: 'Pot Odds',
  }),
  'course-4-1': buildBridge({
    gameId: 'cash-022',
    gameName: 'Texture Reading',
    packId: 'multiway',
    packLabel: 'Multiway And Straddle Pots',
    clipSlug: 'flop-textures-and-range-advantage',
    clipTitle: 'Dry Vs Wet Flops, Range Advantage And Hand Buckets',
    lingoSlug: 'board-texture',
    lingoTerm: 'Board Texture',
  }),
  'course-4-2': PHASE_TRAINING_BRIDGES['phase-4'],
  'course-4-3': buildBridge({
    gameId: 'cash-004',
    gameName: 'Value Extractor',
    packId: 'multiway',
    packLabel: 'Multiway And Straddle Pots',
    clipSlug: 'value-betting-pot-control-and-raises',
    clipTitle: 'Every Bet Needs A Job: Value, Pot Control & Facing Raises',
    lingoSlug: 'value-bet',
    lingoTerm: 'Value Bet',
  }),
  'course-4-4': buildBridge({
    gameId: 'cash-012',
    gameName: 'River Decisions',
    packId: 'multiway',
    packLabel: 'Multiway And Straddle Pots',
    clipSlug: 'semi-bluffs-blockers-and-river-reads',
    clipTitle: 'Semi-Bluffs, Blockers, Turn Shifts & River Verdicts',
    lingoSlug: 'semi-bluff',
    lingoTerm: 'Semi-Bluff',
  }),
  'course-5-1': buildBridge({
    gameId: 'adv-015',
    gameName: 'Population Reads',
    packId: 'nine-max',
    packLabel: '9-Max Live Ring',
    clipSlug: 'player-archetypes-and-exploits',
    clipTitle: 'Spotting Player Types And Adjusting Cleanly',
    lingoSlug: 'exploitative-play',
    lingoTerm: 'Exploitative Play',
  }),
  'course-5-2': PHASE_TRAINING_BRIDGES['phase-5'],
  'course-5-3': buildBridge({
    gameId: 'psy-001',
    gameName: 'Tilt Control',
    packId: 'nine-max',
    packLabel: '9-Max Live Ring',
    clipSlug: 'tilt-reset-and-session-ritual',
    clipTitle: 'Spot Tilt Early, Set Your Limits And Pick One Focus',
    lingoSlug: 'tilt',
    lingoTerm: 'Tilt',
  }),
  'course-5-4': buildBridge({
    gameId: 'study-group',
    gameName: 'Study Group',
    packId: 'nine-max',
    packLabel: '9-Max Live Ring',
    clipSlug: 'first-real-session',
    clipTitle: 'Play Your First Real Session',
    lingoSlug: 'effective-stack',
    lingoTerm: 'Effective Stack',
  }),
});

export const TOPIC_TRAINING_BRIDGES = Object.freeze({
  'meet-the-cards': buildBridge({
    gameId: 'cash-001',
    gameName: 'Preflop Blueprint',
    packId: 'nine-max',
    packLabel: '9-Max Live Ring',
    clipSlug: 'meet-the-cards',
    clipTitle: 'Meet The Cards: Rank, Suit And Your Best Five',
    lingoSlug: 'rank',
    lingoTerm: 'Rank',
  }),
  'the-five-actions': buildBridge({
    gameId: 'cash-001',
    gameName: 'Preflop Blueprint',
    packId: 'nine-max',
    packLabel: '9-Max Live Ring',
    clipSlug: 'your-turn',
    clipTitle: 'Your Turn And Your Price',
    lingoSlug: 'min-raise',
    lingoTerm: 'Min-Raise',
  }),
  'spot-a-pair': buildBridge({
    gameId: 'hand-lab',
    gameName: 'Hand Lab V2',
    packId: 'nine-max',
    packLabel: '9-Max Live Ring',
    clipSlug: 'hand-rankings-ladder',
    clipTitle: 'The Ten Poker Hands And Where An Ace Fits',
    lingoSlug: 'set',
    lingoTerm: 'Set',
  }),
  'where-an-ace-fits': buildBridge({
    gameId: 'hand-lab',
    gameName: 'Hand Lab V2',
    packId: 'nine-max',
    packLabel: '9-Max Live Ring',
    clipSlug: 'hand-rankings-ladder',
    clipTitle: 'The Ten Poker Hands And Where An Ace Fits',
    lingoSlug: 'wheel',
    lingoTerm: 'Wheel (Bicycle)',
  }),
  'choose-a-game-format': buildBridge({
    gameId: 'cash-020',
    gameName: 'Table Selection',
    packId: 'nine-max',
    packLabel: '9-Max Live Ring',
    clipSlug: 'poker-formats-and-goals',
    clipTitle: 'Cash Tables, Tournaments, And Good Decisions',
    lingoSlug: 'cash-game',
    lingoTerm: 'Cash Game',
  }),
  'bet-in-one-motion': buildBridge({
    gameId: 'psy-002',
    gameName: 'Timing Discipline',
    packId: 'live-rules',
    packLabel: 'Live Casino Rules And Etiquette',
    clipSlug: 'first-live-table',
    clipTitle: 'Your First Live Table',
    lingoSlug: 'string-bet',
    lingoTerm: 'String Bet',
  }),
  'before-your-first-visit': buildBridge({
    gameId: 'cash-005',
    gameName: 'PLO Cash Decisions',
    packId: 'plo',
    packLabel: '4-Card PLO',
    clipSlug: 'first-live-table',
    clipTitle: 'Your First Live Table',
    lingoSlug: 'waitlist',
    lingoTerm: 'Waitlist',
  }),
  'optional-rules': buildBridge({
    gameId: 'cash-019',
    gameName: 'Straddle Games',
    packId: 'multiway',
    packLabel: 'Multiway And Straddle Pots',
    clipSlug: 'etiquette-and-floor-safety',
    clipTitle: 'Clean Etiquette, Straddles, Calling The Floor And Playing Online',
    lingoSlug: 'straddle',
    lingoTerm: 'Straddle',
  }),
  'understand-a-re-raise': buildBridge({
    gameId: 'cash-007',
    gameName: '3-Bet Pots',
    packId: 'nine-max',
    packLabel: '9-Max Live Ring',
    clipSlug: 'facing-raises-3bets-and-squeezes',
    clipTitle: 'Facing An Open: Fold, Call In Position, 3-Bet Or Squeeze',
    lingoSlug: '3-bet',
    lingoTerm: '3-Bet',
  }),
  'defend-the-big-blind': buildBridge({
    gameId: 'cash-003',
    gameName: 'Defense Matrix',
    packId: 'multiway',
    packLabel: 'Multiway And Straddle Pots',
    clipSlug: 'your-turn',
    clipTitle: 'Your Turn And Your Price',
    lingoSlug: 'big-blind',
    lingoTerm: 'Big Blind',
  }),
  'raise-after-raise-and-call': buildBridge({
    gameId: 'mtt-010',
    gameName: 'Squeeze Master',
    packId: 'multiway',
    packLabel: 'Multiway And Straddle Pots',
    clipSlug: 'facing-raises-3bets-and-squeezes',
    clipTitle: 'Facing An Open: Fold, Call In Position, 3-Bet Or Squeeze',
    lingoSlug: 'squeeze',
    lingoTerm: 'Squeeze',
  }),
  'stacks-and-the-pot': buildBridge({
    gameId: 'adv-011',
    gameName: 'SPR Mastery',
    packId: 'multiway',
    packLabel: 'Multiway And Straddle Pots',
    clipSlug: 'stack-to-pot-ratio-commitment',
    clipTitle: 'Stack-To-Pot Ratio (SPR): When One Pair Is Committed',
    lingoSlug: 'spr',
    lingoTerm: 'SPR',
  }),
  'several-opponents': buildBridge({
    gameId: 'cash-016',
    gameName: 'Multi-way Pots',
    packId: 'multiway',
    packLabel: 'Multiway And Straddle Pots',
    clipSlug: 'continuation-betting-and-multiway',
    clipTitle: 'Continuation Betting: Small Bets, Big Bets And Several Opponents',
    lingoSlug: 'c-bet',
    lingoTerm: 'C-Bet',
  }),
  'medium-hand-control': buildBridge({
    gameId: 'cash-024',
    gameName: 'Pot Control',
    packId: 'multiway',
    packLabel: 'Multiway And Straddle Pots',
    clipSlug: 'value-betting-pot-control-and-raises',
    clipTitle: 'Every Bet Needs A Job: Value, Pot Control & Facing Raises',
    lingoSlug: 'pot-control',
    lingoTerm: 'Pot Control',
  }),
  'bluff-candidate': buildBridge({
    gameId: 'adv-002',
    gameName: 'Suit & Blocker Lab',
    packId: 'multiway',
    packLabel: 'Multiway And Straddle Pots',
    clipSlug: 'semi-bluffs-blockers-and-river-reads',
    clipTitle: 'Semi-Bluffs, Blockers, Turn Shifts & River Verdicts',
    lingoSlug: 'blocker',
    lingoTerm: 'Blocker',
  }),
  'money-bubble': buildBridge({
    gameId: 'mtt-003',
    gameName: 'Bubble Pressure',
    packId: 'bubble',
    packLabel: 'Tournament Bubble',
    clipSlug: 'icm-money-bubble-and-final-tables',
    clipTitle: 'ICM Survival: The Money Bubble And Final Tables',
    lingoSlug: 'icm',
    lingoTerm: 'ICM',
  }),
  'final-table': buildBridge({
    gameId: 'mtt-004',
    gameName: 'Final Table ICM',
    packId: 'bubble',
    packLabel: 'Tournament Bubble',
    clipSlug: 'icm-money-bubble-and-final-tables',
    clipTitle: 'ICM Survival: The Money Bubble And Final Tables',
    lingoSlug: 'icm',
    lingoTerm: 'ICM',
  }),
  'play-budget': buildBridge({
    gameId: 'psy-014',
    gameName: 'Bankroll Mind',
    packId: 'nine-max',
    packLabel: '9-Max Live Ring',
    clipSlug: 'play-budget-variance-and-ev-review',
    clipTitle: 'Play Budget, Variance And Decision-First Review',
    lingoSlug: 'variance',
    lingoTerm: 'Variance',
  }),
  'ups-and-downs': buildBridge({
    gameId: 'psy-016',
    gameName: 'Variance Zen',
    packId: 'nine-max',
    packLabel: '9-Max Live Ring',
    clipSlug: 'play-budget-variance-and-ev-review',
    clipTitle: 'Play Budget, Variance And Decision-First Review',
    lingoSlug: 'variance',
    lingoTerm: 'Variance',
  }),
});

const COURSE_2_FALLBACK_BRIDGE = buildBridge({
  gameId: 'cash-002',
  gameName: 'C-Bet Academy',
  packId: 'multiway',
  packLabel: 'Multiway And Straddle Pots',
  clipSlug: 'value-betting-pot-control-and-raises',
  clipTitle: 'Every Bet Needs A Job: Value, Pot Control & Facing Raises',
  lingoSlug: 'range-advantage',
  lingoTerm: 'Range Advantage',
});

export function getTrainingBridgeForPhase(phaseIdOrNumber) {
  if (typeof phaseIdOrNumber === 'number' && Number.isInteger(phaseIdOrNumber)) {
    return PHASE_TRAINING_BRIDGES[`phase-${phaseIdOrNumber}`] || PHASE_TRAINING_BRIDGES['phase-1'];
  }
  const clean = String(phaseIdOrNumber || '').trim().toLowerCase();
  if (Object.hasOwn(PHASE_TRAINING_BRIDGES, clean)) return PHASE_TRAINING_BRIDGES[clean];
  const match = /([1-5])/.exec(clean);
  return match ? PHASE_TRAINING_BRIDGES[`phase-${match[1]}`] : PHASE_TRAINING_BRIDGES['phase-1'];
}

export function getTrainingBridgeForCourse(courseId) {
  const clean = String(courseId || '').trim().toLowerCase();
  if (Object.hasOwn(COURSE_TRAINING_BRIDGES, clean)) return COURSE_TRAINING_BRIDGES[clean];
  return getTrainingBridgeForPhase(clean);
}

/**
 * Resolve the closest Training drill, Felt Lab pack, worked-example clip,
 * and glossary anchor for any Course 1 lessonId, topic key, or Course 2 lesson.
 */
export function getTrainingBridgeForLesson(lessonIdOrTopic, pageTitle = '') {
  const clean = String(lessonIdOrTopic || '').trim().toLowerCase();
  if (Object.hasOwn(TOPIC_TRAINING_BRIDGES, clean)) {
    return TOPIC_TRAINING_BRIDGES[clean];
  }

  const topic = topicForLessonId(clean);
  if (topic && Object.hasOwn(TOPIC_TRAINING_BRIDGES, topic)) {
    return TOPIC_TRAINING_BRIDGES[topic];
  }

  const slot = lessonSlotForId(clean);
  if (slot) {
    return (
      COURSE_TRAINING_BRIDGES[slot.courseId] ||
      PHASE_TRAINING_BRIDGES[slot.phaseId] ||
      PHASE_TRAINING_BRIDGES['phase-1']
    );
  }

  if (clean.startsWith('c2-') || clean.startsWith('lesson-c2-')) {
    const lowerTitle = String(pageTitle || '').toLowerCase();
    if (/river|value|bluff/.test(lowerTitle)) return COURSE_TRAINING_BRIDGES['course-4-4'];
    if (/3-bet|defend|blind/.test(lowerTitle)) return COURSE_TRAINING_BRIDGES['course-3-3'];
    if (/bubble|icm|short|tournament/.test(lowerTitle)) return PHASE_TRAINING_BRIDGES['phase-5'];
    return COURSE_2_FALLBACK_BRIDGE;
  }

  return PHASE_TRAINING_BRIDGES['phase-1'];
}

/**
 * Build clickable action links for the "Ask About This Page" dialog:
 *   1. Felt Lab Practice Pack
 *   2. Matching GTO Training Drill
 *   3. Glossary Term Anchor
 *   4. Worked-Example Clip
 */
export function getActionLinksForLesson({ lessonId = '', pageTitle = '' } = {}) {
  const bridge = getTrainingBridgeForLesson(lessonId, pageTitle);
  return [
    {
      kind: 'felt-lab',
      label: `Practice In Felt Lab: ${bridge.packLabel}`,
      href: bridge.feltLabHref,
    },
    ...(reviewedGameId(bridge.gameId) ? [{
      kind: 'training',
      label: `${bridge.drillLabel}: ${bridge.gameName}`,
      href: bridge.drillHref,
    }] : []),
    {
      kind: 'glossary',
      label: `Glossary: ${bridge.lingoTerm}`,
      href: bridge.glossaryHref,
    },
    {
      kind: 'clip',
      label: `Watch Clip: ${bridge.clipTitle}`,
      href: bridge.clipHref,
    },
  ];
}
