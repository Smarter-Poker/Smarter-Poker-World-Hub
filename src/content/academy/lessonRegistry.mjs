/**
 * POKER ACADEMY LESSON REGISTRY: the one ordered list of lesson slots.
 * ===========================================================================
 * A slot id ('lesson-P-C-N') is a position: Phase P, Course C, lesson N. It is
 * what the database stores (academy_lesson_progress.lesson_id,
 * academy_review_queue.review_lesson_id) and what URLs carry (?lesson=...).
 *
 * A topic key ('meet-the-cards') is the permanent name of one lesson's
 * teaching. Every per-lesson artifact (lesson text, curriculum title and
 * search terms, practice example, graded-question review link, reader
 * illustration, beginner practice, felt spot, practice tools, mastery link,
 * video, first-table step, foundation drill) is keyed by topic and reaches
 * its slot only through this file.
 *
 * To reorder lessons, move topic values between rows of LESSON_SLOTS below.
 * Day and free-preview belong to the slot and stay where they are. Then
 * generate the progress remap migration:
 *   node scripts/academy-lesson-remap.mjs --from <git ref before the move>
 * See docs/changelog/2026-12-08-poker-academy-reads-as-one-course.md.
 * ===========================================================================
 */

export const LESSON_SLOT_ID_PATTERN = /^lesson-([1-5])-([1-4])-([1-5])$/;
export const LESSON_TOPIC_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

const RAW_SLOTS = [
  // Course 1.1
  { id: 'lesson-1-1-1', day: 1, topic: 'meet-the-cards', previewFree: true },
  { id: 'lesson-1-1-2', day: 1, topic: 'how-a-hand-is-won', previewFree: true },
  { id: 'lesson-1-1-3', day: 1, topic: 'find-button-and-blinds' },
  { id: 'lesson-1-1-4', day: 1, topic: 'follow-the-deal' },
  { id: 'lesson-1-1-5', day: 1, topic: 'the-five-actions' },
  // Course 1.2
  { id: 'lesson-1-2-1', day: 2, topic: 'spot-a-pair' },
  { id: 'lesson-1-2-2', day: 2, topic: 'stronger-hands' },
  { id: 'lesson-1-2-3', day: 2, topic: 'best-five-cards' },
  { id: 'lesson-1-2-4', day: 2, topic: 'break-a-tie' },
  { id: 'lesson-1-2-5', day: 2, topic: 'where-an-ace-fits' },
  // Course 1.3
  { id: 'lesson-1-3-1', day: 3, topic: 'count-your-chips' },
  { id: 'lesson-1-3-2', day: 3, topic: 'read-a-stack' },
  { id: 'lesson-1-3-3', day: 3, topic: 'size-a-legal-raise' },
  { id: 'lesson-1-3-4', day: 3, topic: 'what-all-in-means' },
  { id: 'lesson-1-3-5', day: 3, topic: 'choose-a-game-format' },
  // Course 1.4
  { id: 'lesson-1-4-1', day: 4, topic: 'find-your-seat' },
  { id: 'lesson-1-4-2', day: 4, topic: 'whose-turn-is-it' },
  { id: 'lesson-1-4-3', day: 4, topic: 'why-acting-last-helps' },
  { id: 'lesson-1-4-4', day: 5, topic: 'play-from-the-button' },
  { id: 'lesson-1-4-5', day: 5, topic: 'hands-by-position' },
  // Course 2.1
  { id: 'lesson-2-1-1', day: 6, topic: 'read-a-hand-name' },
  { id: 'lesson-2-1-2', day: 6, topic: 'name-the-first-bets' },
  { id: 'lesson-2-1-3', day: 6, topic: 'name-bets-after-the-flop' },
  { id: 'lesson-2-1-4', day: 6, topic: 'describe-the-board' },
  { id: 'lesson-2-1-5', day: 6, topic: 'table-talk' },
  // Course 2.2
  { id: 'lesson-2-2-1', day: 7, topic: 'call-with-one-chip' },
  { id: 'lesson-2-2-2', day: 7, topic: 'bet-in-one-motion' },
  { id: 'lesson-2-2-3', day: 7, topic: 'say-what-you-mean' },
  { id: 'lesson-2-2-4', day: 7, topic: 'protect-your-cards' },
  { id: 'lesson-2-2-5', day: 7, topic: 'show-for-the-pot' },
  // Course 2.3
  { id: 'lesson-2-3-1', day: 8, topic: 'let-each-player-decide' },
  { id: 'lesson-2-3-2', day: 8, topic: 'move-chips-clearly' },
  { id: 'lesson-2-3-3', day: 8, topic: 'ask-for-a-ruling' },
  { id: 'lesson-2-3-4', day: 8, topic: 'keep-the-game-moving' },
  { id: 'lesson-2-3-5', day: 8, topic: 'take-your-seat-online' },
  // Course 2.4
  { id: 'lesson-2-4-1', day: 9, topic: 'before-your-first-visit' },
  { id: 'lesson-2-4-2', day: 9, topic: 'join-a-live-table' },
  { id: 'lesson-2-4-3', day: 9, topic: 'stack-and-count-chips' },
  { id: 'lesson-2-4-4', day: 10, topic: 'optional-rules' },
  { id: 'lesson-2-4-5', day: 10, topic: 'rehearse-first-session' },
  // Course 3.1
  { id: 'lesson-3-1-1', day: 11, topic: 'read-a-starting-hand-chart' },
  { id: 'lesson-3-1-2', day: 11, topic: 'compare-starting-hands' },
  { id: 'lesson-3-1-3', day: 11, topic: 'connected-cards' },
  { id: 'lesson-3-1-4', day: 11, topic: 'second-best-pair' },
  { id: 'lesson-3-1-5', day: 11, topic: 'fold-and-wait' },
  // Course 3.2
  { id: 'lesson-3-2-1', day: 12, topic: 'be-first-to-raise' },
  { id: 'lesson-3-2-2', day: 12, topic: 'open-early-position' },
  { id: 'lesson-3-2-3', day: 12, topic: 'open-middle-position' },
  { id: 'lesson-3-2-4', day: 12, topic: 'open-late-position' },
  { id: 'lesson-3-2-5', day: 12, topic: 'opening-size' },
  // Course 3.3
  { id: 'lesson-3-3-1', day: 13, topic: 'face-an-opening-raise' },
  { id: 'lesson-3-3-2', day: 13, topic: 'understand-a-re-raise' },
  { id: 'lesson-3-3-3', day: 13, topic: 'defend-the-big-blind' },
  { id: 'lesson-3-3-4', day: 13, topic: 'raise-after-raise-and-call' },
  { id: 'lesson-3-3-5', day: 13, topic: 'think-before-calling' },
  // Course 3.4
  { id: 'lesson-3-4-1', day: 14, topic: 'count-helpful-cards' },
  { id: 'lesson-3-4-2', day: 14, topic: 'estimate-a-draw' },
  { id: 'lesson-3-4-3', day: 15, topic: 'price-of-a-call' },
  { id: 'lesson-3-4-4', day: 15, topic: 'beyond-one-result' },
  { id: 'lesson-3-4-5', day: 16, topic: 'stacks-and-the-pot' },
  // Course 4.1
  { id: 'lesson-4-1-1', day: 17, topic: 'what-the-flop-gave-you' },
  { id: 'lesson-4-1-2', day: 17, topic: 'read-the-flop' },
  { id: 'lesson-4-1-3', day: 17, topic: 'paired-and-single-suit-boards' },
  { id: 'lesson-4-1-4', day: 17, topic: 'strongest-possible-hand' },
  { id: 'lesson-4-1-5', day: 17, topic: 'groups-of-hands' },
  // Course 4.2
  { id: 'lesson-4-2-1', day: 18, topic: 'bet-with-a-purpose' },
  { id: 'lesson-4-2-2', day: 18, topic: 'small-flop-bet' },
  { id: 'lesson-4-2-3', day: 19, topic: 'larger-bet' },
  { id: 'lesson-4-2-4', day: 19, topic: 'check-behind' },
  { id: 'lesson-4-2-5', day: 19, topic: 'several-opponents' },
  // Course 4.3
  { id: 'lesson-4-3-1', day: 20, topic: 'bet-again' },
  { id: 'lesson-4-3-2', day: 20, topic: 'build-a-pot' },
  { id: 'lesson-4-3-3', day: 21, topic: 'small-river-value-bet' },
  { id: 'lesson-4-3-4', day: 21, topic: 'medium-hand-control' },
  { id: 'lesson-4-3-5', day: 21, topic: 'big-raise-reconsider' },
  // Course 4.4
  { id: 'lesson-4-4-1', day: 22, topic: 'read-the-turn-card' },
  { id: 'lesson-4-4-2', day: 22, topic: 'bluff-with-a-draw' },
  { id: 'lesson-4-4-3', day: 22, topic: 'bluff-candidate' },
  { id: 'lesson-4-4-4', day: 23, topic: 'who-to-bluff' },
  { id: 'lesson-4-4-5', day: 23, topic: 'decide-on-the-river' },
  // Course 5.1
  { id: 'lesson-5-1-1', day: 24, topic: 'playing-patterns' },
  { id: 'lesson-5-1-2', day: 24, topic: 'frequent-callers' },
  { id: 'lesson-5-1-3', day: 25, topic: 'selective-opponents' },
  { id: 'lesson-5-1-4', day: 25, topic: 'frequent-raisers' },
  { id: 'lesson-5-1-5', day: 25, topic: 'comfortable-table' },
  // Course 5.2
  { id: 'lesson-5-2-1', day: 26, topic: 'cash-games-and-tournaments' },
  { id: 'lesson-5-2-2', day: 26, topic: 'tournament-stack' },
  { id: 'lesson-5-2-3', day: 27, topic: 'short-stack' },
  { id: 'lesson-5-2-4', day: 27, topic: 'money-bubble' },
  { id: 'lesson-5-2-5', day: 27, topic: 'final-table' },
  // Course 5.3
  { id: 'lesson-5-3-1', day: 28, topic: 'play-budget' },
  { id: 'lesson-5-3-2', day: 28, topic: 'ups-and-downs' },
  { id: 'lesson-5-3-3', day: 28, topic: 'review-the-decision' },
  { id: 'lesson-5-3-4', day: 28, topic: 'know-when-to-pause' },
  { id: 'lesson-5-3-5', day: 28, topic: 'prepare-and-reflect' },
  // Course 5.4
  { id: 'lesson-5-4-1', day: 29, topic: 'hand-checklist' },
  { id: 'lesson-5-4-2', day: 29, topic: 'record-a-hand' },
  { id: 'lesson-5-4-3', day: 29, topic: 'five-common-decisions' },
  { id: 'lesson-5-4-4', day: 30, topic: 'five-new-situations' },
  { id: 'lesson-5-4-5', day: 30, topic: 'first-real-session' },
];

// Which phases/phaseN.js file holds each topic's lesson text. This says where
// the prose is written, not where the lesson is taught: a topic moved to
// another phase keeps its text in the same file, and the loaders read it from
// there. It never changes during a reorder.
export const TOPIC_CONTENT_VOLUMES = Object.freeze({
  1: Object.freeze([
    'meet-the-cards',
    'how-a-hand-is-won',
    'find-button-and-blinds',
    'follow-the-deal',
    'the-five-actions',
    'spot-a-pair',
    'stronger-hands',
    'best-five-cards',
    'break-a-tie',
    'where-an-ace-fits',
    'count-your-chips',
    'read-a-stack',
    'size-a-legal-raise',
    'what-all-in-means',
    'choose-a-game-format',
    'find-your-seat',
    'whose-turn-is-it',
    'why-acting-last-helps',
    'play-from-the-button',
    'hands-by-position',
  ]),
  2: Object.freeze([
    'read-a-hand-name',
    'name-the-first-bets',
    'name-bets-after-the-flop',
    'describe-the-board',
    'table-talk',
    'call-with-one-chip',
    'bet-in-one-motion',
    'say-what-you-mean',
    'protect-your-cards',
    'show-for-the-pot',
    'let-each-player-decide',
    'move-chips-clearly',
    'ask-for-a-ruling',
    'keep-the-game-moving',
    'take-your-seat-online',
    'before-your-first-visit',
    'join-a-live-table',
    'stack-and-count-chips',
    'optional-rules',
    'rehearse-first-session',
  ]),
  3: Object.freeze([
    'read-a-starting-hand-chart',
    'compare-starting-hands',
    'connected-cards',
    'second-best-pair',
    'fold-and-wait',
    'be-first-to-raise',
    'open-early-position',
    'open-middle-position',
    'open-late-position',
    'opening-size',
    'face-an-opening-raise',
    'understand-a-re-raise',
    'defend-the-big-blind',
    'raise-after-raise-and-call',
    'think-before-calling',
    'count-helpful-cards',
    'estimate-a-draw',
    'price-of-a-call',
    'beyond-one-result',
    'stacks-and-the-pot',
  ]),
  4: Object.freeze([
    'what-the-flop-gave-you',
    'read-the-flop',
    'paired-and-single-suit-boards',
    'strongest-possible-hand',
    'groups-of-hands',
    'bet-with-a-purpose',
    'small-flop-bet',
    'larger-bet',
    'check-behind',
    'several-opponents',
    'bet-again',
    'build-a-pot',
    'small-river-value-bet',
    'medium-hand-control',
    'big-raise-reconsider',
    'read-the-turn-card',
    'bluff-with-a-draw',
    'bluff-candidate',
    'who-to-bluff',
    'decide-on-the-river',
  ]),
  5: Object.freeze([
    'playing-patterns',
    'frequent-callers',
    'selective-opponents',
    'frequent-raisers',
    'comfortable-table',
    'cash-games-and-tournaments',
    'tournament-stack',
    'short-stack',
    'money-bubble',
    'final-table',
    'play-budget',
    'ups-and-downs',
    'review-the-decision',
    'know-when-to-pause',
    'prepare-and-reflect',
    'hand-checklist',
    'record-a-hand',
    'five-common-decisions',
    'five-new-situations',
    'first-real-session',
  ]),
});

function freezeSlot(raw, index) {
  const match = LESSON_SLOT_ID_PATTERN.exec(raw.id);
  if (!match) throw new Error(`lessonRegistry: bad slot id ${raw.id}`);
  if (!LESSON_TOPIC_PATTERN.test(raw.topic || '')) throw new Error(`lessonRegistry: bad topic ${raw.topic}`);
  return Object.freeze({
    id: raw.id,
    topic: raw.topic,
    day: raw.day,
    previewFree: raw.previewFree === true,
    phaseNumber: Number(match[1]),
    phaseId: `phase-${match[1]}`,
    courseId: `course-${match[1]}-${match[2]}`,
    orderInCourse: Number(match[3]),
    index,
  });
}

/** Builds a validated, frozen slot list. Exported so tests and the remap tool can check a candidate order. */
export function buildLessonSlots(rawSlots) {
  const slots = rawSlots.map(freezeSlot);
  const ids = new Set();
  const topics = new Set();
  for (const slot of slots) {
    if (ids.has(slot.id)) throw new Error(`lessonRegistry: slot ${slot.id} appears twice`);
    if (topics.has(slot.topic)) throw new Error(`lessonRegistry: topic ${slot.topic} appears twice`);
    ids.add(slot.id);
    topics.add(slot.topic);
  }
  return Object.freeze(slots);
}

export const LESSON_SLOTS = buildLessonSlots(RAW_SLOTS);

const SLOT_BY_ID = new Map(LESSON_SLOTS.map((slot) => [slot.id, slot]));
const SLOT_BY_TOPIC = new Map(LESSON_SLOTS.map((slot) => [slot.topic, slot]));
const VOLUME_BY_TOPIC = new Map(
  Object.entries(TOPIC_CONTENT_VOLUMES).flatMap(([volume, topics]) => topics.map((topic) => [topic, Number(volume)]))
);

/** The slot id a topic is taught in, or null for an unknown topic. */
export function lessonIdForTopic(topic) {
  return SLOT_BY_TOPIC.get(topic)?.id ?? null;
}

/** The topic taught in a slot id, or null for an unknown id. */
export function topicForLessonId(lessonId) {
  return SLOT_BY_ID.get(lessonId)?.topic ?? null;
}

/** Strict form for authored tables: an unknown topic is a build-time error, never a silent gap. */
export function requireLessonIdForTopic(topic) {
  const id = lessonIdForTopic(topic);
  if (!id) throw new Error(`lessonRegistry: unknown lesson topic "${topic}"`);
  return id;
}

export function lessonSlotForId(lessonId) {
  return SLOT_BY_ID.get(lessonId) ?? null;
}

export function lessonSlotsForCourse(courseId) {
  return LESSON_SLOTS.filter((slot) => slot.courseId === courseId);
}

export function lessonSlotsForPhase(phaseId) {
  return LESSON_SLOTS.filter((slot) => slot.phaseId === phaseId);
}

/** The phases/phaseN.js volume number holding a topic's lesson text. */
export function contentVolumeForTopic(topic) {
  return VOLUME_BY_TOPIC.get(topic) ?? null;
}

/** The reader URL for a slot id. */
export function lessonHrefForId(lessonId) {
  const slot = SLOT_BY_ID.get(lessonId);
  return slot ? `/hub/training/academy/${slot.phaseId}/${slot.courseId}?lesson=${slot.id}` : null;
}

/** The reader URL for whichever slot currently teaches a topic. */
export function lessonHrefForTopic(topic) {
  return lessonHrefForId(lessonIdForTopic(topic));
}

/** The course page that currently teaches a topic. */
export function courseHrefForTopic(topic) {
  const slot = SLOT_BY_TOPIC.get(topic);
  return slot ? `/hub/training/academy/${slot.phaseId}/${slot.courseId}` : null;
}

/** The first lesson of the course, wherever its topic sits. */
export const FIRST_LESSON_ID = LESSON_SLOTS[0].id;
export const FIRST_LESSON_HREF = lessonHrefForId(FIRST_LESSON_ID);

/**
 * Re-keys a topic-keyed table by slot id, in registry order. Throws on an
 * unknown topic so a typo cannot silently drop a lesson's artifact.
 */
export function bySlotId(topicKeyed, mapValue = (value) => value) {
  for (const topic of Object.keys(topicKeyed)) requireLessonIdForTopic(topic);
  return Object.fromEntries(
    LESSON_SLOTS.filter((slot) => Object.hasOwn(topicKeyed, slot.topic))
      .map((slot) => [slot.id, mapValue(topicKeyed[slot.topic], slot)])
  );
}

/** Slot ids for a list of topics, in registry order. */
export function slotIdsForTopics(topics) {
  for (const topic of topics) requireLessonIdForTopic(topic);
  const wanted = new Set(topics);
  return LESSON_SLOTS.filter((slot) => wanted.has(slot.topic)).map((slot) => slot.id);
}

// ─── Reorder tooling ────────────────────────────────────────────────────────

/**
 * Old slot id -> new slot id for every topic whose slot changed between two
 * registries (raw or built slot lists). Topics must be the same set.
 */
export function buildLessonSlotRemap(oldSlots, newSlots) {
  const before = new Map(oldSlots.map((slot) => [slot.topic, slot.id]));
  const after = new Map(newSlots.map((slot) => [slot.topic, slot.id]));
  const missing = [...before.keys()].filter((topic) => !after.has(topic));
  const added = [...after.keys()].filter((topic) => !before.has(topic));
  if (missing.length || added.length) {
    throw new Error(`lessonRegistry: a reorder must keep the same topics (missing: ${missing.join(', ') || 'none'}; added: ${added.join(', ') || 'none'})`);
  }
  return newSlots
    .filter((slot) => before.get(slot.topic) !== slot.id)
    .map((slot) => ({ topic: slot.topic, oldId: before.get(slot.topic), newId: slot.id }))
    .sort((a, b) => a.oldId.localeCompare(b.oldId));
}

/**
 * The migration body that makes saved progress follow the moved topics.
 * academy_lesson_progress has UNIQUE (user_id, lesson_id), so ids pass through
 * a 'moving:' prefix and the course id is recomputed from the new slot;
 * academy_review_queue has no such key and is remapped in one step. The
 * post-apply check covers Course 1 slots only: Course 2 rows ('lesson-c2-*',
 * course2/course2Curriculum.mjs) store their unit quiz id as course_id.
 */
export function lessonSlotRemapSql(remap) {
  if (!remap.length) return '-- No lesson changed slot. No progress remap is needed.\n';
  const pairs = remap.map(({ oldId, newId }) => `    ('${oldId}', '${newId}')`).join(',\n');
  return [
    '-- Old slot -> new slot for every lesson whose topic moved (generated from lessonRegistry.mjs).',
    'CREATE TEMP TABLE academy_lesson_slot_move (old_id text PRIMARY KEY, new_id text NOT NULL) ON COMMIT DROP;',
    'INSERT INTO academy_lesson_slot_move VALUES',
    pairs + ';',
    '',
    "UPDATE public.academy_lesson_progress p SET lesson_id = 'moving:' || m.new_id",
    'FROM academy_lesson_slot_move m WHERE p.lesson_id = m.old_id;',
    'UPDATE public.academy_lesson_progress SET',
    '    lesson_id = substr(lesson_id, 8),',
    "    course_id = 'course-' || substr(lesson_id, 15, 3)",
    "WHERE lesson_id LIKE 'moving:%';",
    '',
    'UPDATE public.academy_review_queue q SET review_lesson_id = m.new_id',
    'FROM academy_lesson_slot_move m WHERE q.review_lesson_id = m.old_id;',
    '',
    'DO $$',
    'BEGIN',
    '    IF EXISTS (SELECT 1 FROM public.academy_lesson_progress',
    "               WHERE lesson_id LIKE 'moving:%' OR (lesson_id ~ '^lesson-[1-5]-[1-4]-[1-5]$'",
    "                     AND course_id <> 'course-' || substr(lesson_id, 8, 3))) THEN",
    "        RAISE EXCEPTION 'post-apply failed: a lesson progress row does not match its course';",
    '    END IF;',
    'END $$;',
    '',
  ].join('\n');
}
