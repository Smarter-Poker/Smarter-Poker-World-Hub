// Which practice tools the lesson page offers under "Practice Tools", by
// lesson topic (lessonRegistry.mjs), so a reordered lesson keeps its tools.
// LessonCanvas.jsx renders each tool in a fixed order; this table only says
// which ones a lesson shows. __tests__/academy-lesson-registry.law.test.mjs
// keeps every topic listed and every tool name known to LessonCanvas.
import { topicForLessonId } from '../../../content/academy/lessonRegistry.mjs';

export const LESSON_PRACTICE_TOOL_NAMES = Object.freeze([
  'first-hand', 'deck-and-chips', 'hand-rankings', 'bet-sizing', 'position-range', 'table-talk',
  'verbal-action', 'etiquette', 'first-casino', 'matchup', 'facing-raise', 'pot-odds', 'board-texture',
  'turn-river-tree', 'exploit', 'cash-vs-tournament-variance', 'push-fold', 'final-table-range',
  'variance', 'tilt-reset', 'playbook-tree', 'capstone-pot-odds', 'capstone-exploit',
  'first-session-card', 'plo',
]);

export const PRACTICE_TOOLS_BY_TOPIC = Object.freeze({
  'meet-the-cards': ['deck-and-chips'],
  'how-a-hand-is-won': ['first-hand'],
  'find-button-and-blinds': [],
  'follow-the-deal': [],
  'the-five-actions': [],
  'spot-a-pair': ['hand-rankings'],
  'stronger-hands': ['hand-rankings'],
  'best-five-cards': ['hand-rankings'],
  'break-a-tie': ['hand-rankings'],
  'where-an-ace-fits': ['hand-rankings'],
  'count-your-chips': ['bet-sizing'],
  'read-a-stack': ['bet-sizing'],
  'size-a-legal-raise': ['bet-sizing'],
  'what-all-in-means': ['bet-sizing'],
  'choose-a-game-format': ['bet-sizing'],
  'find-your-seat': ['position-range'],
  'whose-turn-is-it': ['position-range'],
  'why-acting-last-helps': ['position-range'],
  'play-from-the-button': ['position-range'],
  'hands-by-position': ['position-range'],
  'read-a-hand-name': ['table-talk'],
  'name-the-first-bets': ['table-talk'],
  'name-bets-after-the-flop': ['table-talk'],
  'describe-the-board': ['table-talk'],
  'table-talk': ['table-talk'],
  'call-with-one-chip': ['verbal-action'],
  'bet-in-one-motion': ['verbal-action'],
  'say-what-you-mean': ['verbal-action'],
  'protect-your-cards': ['verbal-action'],
  'show-for-the-pot': ['verbal-action'],
  'let-each-player-decide': ['etiquette'],
  'move-chips-clearly': ['etiquette'],
  'ask-for-a-ruling': ['etiquette'],
  'keep-the-game-moving': ['etiquette'],
  'take-your-seat-online': ['etiquette'],
  'before-your-first-visit': ['first-casino', 'plo'],
  'join-a-live-table': ['first-casino'],
  'stack-and-count-chips': ['first-casino'],
  'optional-rules': ['first-casino'],
  'rehearse-first-session': ['first-casino'],
  'read-a-starting-hand-chart': ['matchup'],
  'compare-starting-hands': ['matchup'],
  'connected-cards': ['matchup'],
  'second-best-pair': ['matchup'],
  'fold-and-wait': ['matchup'],
  'be-first-to-raise': ['position-range'],
  'open-early-position': ['position-range'],
  'open-middle-position': ['position-range'],
  'open-late-position': ['position-range'],
  'opening-size': ['position-range'],
  'face-an-opening-raise': ['facing-raise'],
  'understand-a-re-raise': ['facing-raise'],
  'defend-the-big-blind': ['facing-raise'],
  'raise-after-raise-and-call': ['facing-raise'],
  'think-before-calling': ['facing-raise'],
  'count-helpful-cards': ['pot-odds'],
  'estimate-a-draw': ['pot-odds'],
  'price-of-a-call': ['pot-odds'],
  'beyond-one-result': ['pot-odds'],
  'stacks-and-the-pot': ['pot-odds'],
  'what-the-flop-gave-you': ['board-texture'],
  'read-the-flop': ['board-texture'],
  'paired-and-single-suit-boards': ['board-texture'],
  'strongest-possible-hand': ['board-texture'],
  'groups-of-hands': ['board-texture'],
  'bet-with-a-purpose': ['board-texture'],
  'small-flop-bet': ['board-texture'],
  'larger-bet': ['board-texture'],
  'check-behind': ['board-texture'],
  'several-opponents': ['board-texture'],
  'bet-again': ['turn-river-tree'],
  'build-a-pot': ['turn-river-tree'],
  'small-river-value-bet': ['turn-river-tree'],
  'medium-hand-control': ['turn-river-tree'],
  'big-raise-reconsider': ['turn-river-tree'],
  'read-the-turn-card': ['turn-river-tree'],
  'bluff-with-a-draw': ['turn-river-tree'],
  'bluff-candidate': ['turn-river-tree'],
  'who-to-bluff': ['turn-river-tree'],
  'decide-on-the-river': ['turn-river-tree'],
  'playing-patterns': ['exploit'],
  'frequent-callers': ['exploit'],
  'selective-opponents': ['exploit'],
  'frequent-raisers': ['exploit'],
  'comfortable-table': ['exploit'],
  'cash-games-and-tournaments': ['cash-vs-tournament-variance'],
  'tournament-stack': ['cash-vs-tournament-variance'],
  'short-stack': ['push-fold'],
  'money-bubble': ['push-fold'],
  'final-table': ['final-table-range'],
  'play-budget': ['variance'],
  'ups-and-downs': ['variance'],
  'review-the-decision': ['variance'],
  'know-when-to-pause': ['tilt-reset'],
  'prepare-and-reflect': ['variance'],
  'hand-checklist': ['playbook-tree'],
  'record-a-hand': ['playbook-tree'],
  'five-common-decisions': ['capstone-pot-odds'],
  'five-new-situations': ['capstone-exploit'],
  'first-real-session': ['first-session-card'],
});

// The Felt Lab first-table drill a lesson links to, by topic.
export const FIRST_TABLE_DRILL_BY_TOPIC = Object.freeze({
  'best-five-cards': Object.freeze({ drill: 'showdown', label: 'Play Your First Showdown' }),
  'the-five-actions': Object.freeze({ drill: 'check', label: 'Practice The Big Blind Option' }),
});

const NO_TOOLS = Object.freeze(new Set());
const TOOL_SETS = new Map(Object.entries(PRACTICE_TOOLS_BY_TOPIC).map(([topic, tools]) => [topic, new Set(tools)]));

/** The set of practice tool names for a slot id (empty for an unknown id). */
export function practiceToolsForLesson(lessonId) {
  return TOOL_SETS.get(topicForLessonId(lessonId)) || NO_TOOLS;
}

/** The first-table drill link for a slot id, or null. */
export function firstTableDrillForLesson(lessonId) {
  const topic = topicForLessonId(lessonId);
  return topic && Object.hasOwn(FIRST_TABLE_DRILL_BY_TOPIC, topic) ? FIRST_TABLE_DRILL_BY_TOPIC[topic] : null;
}
