/**
 * POKER ACADEMY COURSE 2: FROM FIRST SESSION TO WINNING PLAYER (Days 31-60)
 * ===========================================================================
 * Course 1 (the 30-day, 5-phase, 100-lesson course in ../curriculum.js) ends
 * with the learner's first real session. Course 2 is the follow-on track for
 * graduates: 4 units of 5 lessons, a 10-question graded quiz per unit and a
 * 20-question final exam.
 *
 * Course 2 is its own track. Its slots never enter LESSON_SLOTS in
 * ../lessonRegistry.mjs, so every Course 1 count, digest and URL is unchanged.
 * Slot ids are 'lesson-c2-<unit letter>-<n>' (they can never match Course 1's
 * 'lesson-P-C-N'), and they are what academy_lesson_progress.lesson_id stores
 * for Course 2 (course_id 'course-2-unit-<letter>' is never written: the
 * stored course id is the unit's quiz id 'c2-unit-<letter>', phase id
 * 'course-2'). Assessment targets are 'c2-unit-a'..'c2-unit-d' (stored as
 * assessment_type 'course_quiz') and 'c2-final' (assessment_type
 * 'phase_exam'); none starts with 'course-' or 'phase-', so Course 1's
 * curriculum filters never count them.
 *
 * Plain JS, no JSX, no server-only imports: safe for pages and tests.
 * ===========================================================================
 */

export const COURSE2_ID = 'course-2';
export const COURSE2_BASE_HREF = '/hub/training/academy/course-2';
export const COURSE2_LESSON_ID_PATTERN = /^lesson-c2-([a-d])-([1-5])$/;
export const COURSE2_UNIT_QUIZ_PATTERN = /^c2-unit-([a-d])$/;
export const COURSE2_FINAL_EXAM_ID = 'c2-final';

export const COURSE2 = Object.freeze({
  id: COURSE2_ID,
  number: 2,
  title: 'Course 2: From First Session To Winning Player',
  shortTitle: 'Course 2',
  subtitle: 'Bankroll, hand reading, tournaments, a first look at Pot-Limit Omaha, and the habits that keep you improving.',
  daysLabel: 'Days 31-60',
  dayRange: [31, 60],
  requires: 'Graduate From Course 1 By Passing The Day 30 Capstone',
  unitPassPct: 80,
  finalPassPct: 85,
});

const UNIT_ROWS = [
  {
    letter: 'a',
    title: 'Bankroll and Moving Up',
    summary: 'Size a bankroll from real variance math, take shots and move down by rule, track results honestly, count the rake and choose your game.',
    days: [31, 37],
    lessons: [
      { topic: 'c2-bankroll-rules', day: 31, title: 'Size Your Bankroll', searchTerms: 'bankroll, buy in, risk of ruin, variance, standard deviation, win rate' },
      { topic: 'c2-move-up-and-down', day: 32, title: 'Take a Shot, Then Move Down by Rule', searchTerms: 'shot taking, moving up, moving down, stop loss, bankroll' },
      { topic: 'c2-track-results', day: 33, title: 'Track Your Results Honestly', searchTerms: 'win rate, bb per 100, hourly, sample size, session log' },
      { topic: 'c2-rake-cost', day: 34, title: 'What the Rake Costs You', searchTerms: 'rake, rake cap, tournament fee, tips, bb per 100' },
      { topic: 'c2-game-and-seat-selection', day: 35, title: 'Choose Your Game and Seat', searchTerms: 'table selection, seat selection, waitlist, table change, calling station' },
    ],
  },
  {
    letter: 'b',
    title: 'Hand Reading and Opponents',
    summary: 'Build and narrow ranges street by street, count combos and blockers, read live and online tables, use notes and basic stats, and adjust to regulars and recreational players.',
    days: [38, 44],
    lessons: [
      { topic: 'c2-narrow-ranges', day: 38, title: 'Narrow a Range Street by Street', searchTerms: 'range, combos, preflop range, flop, turn, river' },
      { topic: 'c2-combos-and-blockers', day: 39, title: 'Count Combos and Use Blockers', searchTerms: 'combo, blocker, pocket pair, suited, offsuit' },
      { topic: 'c2-live-and-online-reads', day: 40, title: 'Read Live and Online Tables', searchTerms: 'tells, timing, bet sizing, live poker, online poker' },
      { topic: 'c2-notes-and-stats', day: 41, title: 'Use Notes and Basic Stats', searchTerms: 'vpip, pfr, 3 bet, notes, sample size, hud' },
      { topic: 'c2-regulars-and-recreational', day: 42, title: 'Adjust to Regulars and Recreational Players', searchTerms: 'regular, recreational player, exploitative play, isolation raise, value bet' },
    ],
  },
  {
    letter: 'c',
    title: 'Tournaments in Depth and Your First Omaha',
    summary: 'Play each tournament stage by stack depth, use ICM at final tables, handle satellites and bounties, then start Pot-Limit Omaha with hand selection, nut draws and pot-limit betting math.',
    days: [45, 52],
    lessons: [
      { topic: 'c2-tournament-stages', day: 45, title: 'Play Each Tournament Stage', searchTerms: 'stack depth, big blinds, antes, m ratio, push fold, mtt' },
      { topic: 'c2-icm-final-tables', day: 46, title: 'Use ICM at Final Tables', searchTerms: 'icm, pay jump, final table, covered, all in' },
      { topic: 'c2-satellites-and-bounties', day: 47, title: 'Satellites and Bounty Tournaments', searchTerms: 'satellite, seat, bounty, knockout, pko' },
      { topic: 'c2-plo-hand-selection', day: 49, title: 'Start Pot-Limit Omaha: Choose Your Hands', searchTerms: 'pot limit omaha, plo, double suited, rundown, nut flush draw' },
      { topic: 'c2-plo-pot-limit-math', day: 50, title: 'Pot-Limit Betting and Nut Draws', searchTerms: 'pot limit, pot sized raise, wrap, outs, nut draw' },
    ],
  },
  {
    letter: 'd',
    title: 'Mental Game and Study',
    summary: 'Know your tilt and a reset plan, plan sleep and session length, build a weekly study routine, review hands with Smarter.Poker tools, and set process goals while playing responsibly.',
    days: [53, 60],
    lessons: [
      { topic: 'c2-tilt-and-reset', day: 53, title: 'Spot Your Tilt and Reset', searchTerms: 'tilt, losing tilt, winning tilt, reset plan, stop loss' },
      { topic: 'c2-sleep-and-session-length', day: 54, title: 'Plan Sleep and Session Length', searchTerms: 'session length, breaks, sleep, fatigue, stop time' },
      { topic: 'c2-weekly-study-routine', day: 55, title: 'Build a Weekly Study Routine', searchTerms: 'study plan, review, drills, routine' },
      { topic: 'c2-review-with-tools', day: 56, title: 'Review Hands With Smarter.Poker Tools', searchTerms: 'hand review, session notes, equity calculator, felt lab, mistake vault' },
      { topic: 'c2-process-goals', day: 57, title: 'Set Process Goals and Play Responsibly', searchTerms: 'process goals, results goals, responsible play, budget, help' },
    ],
  },
];

function buildUnit(row, index) {
  const unitId = `unit-${row.letter}`;
  const quizId = `c2-unit-${row.letter}`;
  return Object.freeze({
    id: unitId,
    letter: row.letter.toUpperCase(),
    number: index + 1,
    title: row.title,
    summary: row.summary,
    days: Object.freeze([...row.days]),
    quizId,
    quizTitle: `Unit ${row.letter.toUpperCase()} Quiz`,
    quizQuestionCount: 10,
    href: `${COURSE2_BASE_HREF}/${unitId}`,
    quizHref: `${COURSE2_BASE_HREF}/exam/${quizId}`,
    lessons: Object.freeze(row.lessons.map((lesson, n) => Object.freeze({
      id: `lesson-c2-${row.letter}-${n + 1}`,
      topic: lesson.topic,
      title: lesson.title,
      day: lesson.day,
      searchTerms: lesson.searchTerms,
      unitId,
      quizId,
      orderInUnit: n + 1,
    }))),
  });
}

export const COURSE2_UNITS = Object.freeze(UNIT_ROWS.map(buildUnit));

export const COURSE2_LESSONS = Object.freeze(COURSE2_UNITS.flatMap((unit) => unit.lessons));

export const COURSE2_FINAL_EXAM = Object.freeze({
  id: COURSE2_FINAL_EXAM_ID,
  title: 'Course 2 Final Exam',
  questionCount: 20,
  passPct: 85,
  href: `${COURSE2_BASE_HREF}/exam/${COURSE2_FINAL_EXAM_ID}`,
});

/**
 * Diamond rewards for Course 2. Amounts are resolved only on the server from
 * diamond_reward_catalog through award_diamonds_v2; these mirror the catalog
 * rows in supabase/migrations/20261209234217_academy_course2_rewards.sql so the
 * page can show the ladder. Each pays once per target: the ledger reference
 * is '<action>:<target>:<user>'.
 */
export const COURSE2_REWARDS = Object.freeze({
  unitQuiz: Object.freeze({
    actionKey: 'academy_course2_unit_complete',
    diamonds: 5,
    badgeSlug: 'course2-unit-complete',
    label: 'Course 2 Unit Quiz Passed',
    description: 'Pass a Course 2 unit quiz for the first time.',
  }),
  finalExam: Object.freeze({
    actionKey: 'academy_course2_final_complete',
    diamonds: 50,
    badgeSlug: 'course2-graduate',
    label: 'Course 2 Final Exam Passed',
    description: 'Pass the Course 2 final exam.',
  }),
});

export function course2DiamondRewardTotal() {
  const units = COURSE2_UNITS.length * COURSE2_REWARDS.unitQuiz.diamonds;
  const final = COURSE2_REWARDS.finalExam.diamonds;
  return { units, final, total: units + final };
}

/** Milestone key for a Course 2 reward target. */
export function course2MilestoneKey(targetId) {
  if (COURSE2_UNIT_QUIZ_PATTERN.test(targetId)) return `${COURSE2_REWARDS.unitQuiz.actionKey}:${targetId}`;
  if (targetId === COURSE2_FINAL_EXAM_ID) return `${COURSE2_REWARDS.finalExam.actionKey}:${targetId}`;
  return null;
}

export function isCourse2MilestoneKey(key) {
  return typeof key === 'string' && (key.startsWith(`${COURSE2_REWARDS.unitQuiz.actionKey}:`) ||
    key.startsWith(`${COURSE2_REWARDS.finalExam.actionKey}:`));
}

export function isCourse2LessonId(id) {
  return typeof id === 'string' && COURSE2_LESSON_ID_PATTERN.test(id);
}

export function isCourse2AssessmentTarget(id) {
  return typeof id === 'string' && (COURSE2_UNIT_QUIZ_PATTERN.test(id) || id === COURSE2_FINAL_EXAM_ID);
}

/** The stored assessment_type for a Course 2 target. */
export function course2AssessmentType(targetId) {
  if (COURSE2_UNIT_QUIZ_PATTERN.test(targetId)) return 'course_quiz';
  if (targetId === COURSE2_FINAL_EXAM_ID) return 'phase_exam';
  return null;
}

export function getCourse2Unit(unitId) {
  return COURSE2_UNITS.find((unit) => unit.id === unitId) || null;
}

export function getCourse2UnitByQuizId(quizId) {
  return COURSE2_UNITS.find((unit) => unit.quizId === quizId) || null;
}

export function getCourse2LessonMeta(lessonId) {
  return COURSE2_LESSONS.find((lesson) => lesson.id === lessonId) || null;
}

export function course2LessonHref(lessonId) {
  const meta = getCourse2LessonMeta(lessonId);
  return meta ? `${COURSE2_BASE_HREF}/${meta.unitId}?lesson=${meta.id}` : null;
}

/** Course 1 graduates only: a capstone pass writes both of these. */
export function isAcademyGraduate(enrollment) {
  return Boolean(enrollment && (enrollment.graduated_at || enrollment.graduatedAt) &&
    (enrollment.certificate_code || enrollment.certificateCode));
}

const UNITS_IN_ORDER = [];
for (const unit of COURSE2_UNITS) {
  for (const lesson of unit.lessons) {
    UNITS_IN_ORDER.push({ kind: 'lesson', id: lesson.id, title: lesson.title, unitId: unit.id, href: course2LessonHref(lesson.id) });
  }
  UNITS_IN_ORDER.push({ kind: 'unit_quiz', id: unit.quizId, title: unit.quizTitle, unitId: unit.id, href: unit.quizHref });
}
UNITS_IN_ORDER.push({ kind: 'final_exam', id: COURSE2_FINAL_EXAM_ID, title: COURSE2_FINAL_EXAM.title, unitId: null, href: COURSE2_FINAL_EXAM.href });

export const COURSE2_STEPS = Object.freeze(UNITS_IN_ORDER.map((step) => Object.freeze(step)));

/**
 * The Course 2 sequence: every lesson in order, each unit's quiz after its
 * lessons, then the final exam. Passed assessments and completed lessons
 * stay open for review; the first unfinished step is the only new one.
 */
export function course2Order(completedLessonIds = [], passedTargets = []) {
  const completed = new Set(completedLessonIds || []);
  const passed = new Set(passedTargets || []);
  const done = (step) => (step.kind === 'lesson' ? completed.has(step.id) : passed.has(step.id));
  const next = COURSE2_STEPS.find((step) => !done(step)) ||
    { kind: 'complete', id: 'complete', title: 'Course 2 Complete', href: COURSE2_BASE_HREF };
  return {
    next,
    completedCount: COURSE2_LESSONS.filter((lesson) => completed.has(lesson.id)).length,
    canReadLesson: (id) => completed.has(id) || (next.kind === 'lesson' && next.id === id),
    canTakeAssessment: (id) => passed.has(id) || (next.kind !== 'lesson' && next.kind !== 'complete' && next.id === id),
    isDone: (id) => {
      const step = COURSE2_STEPS.find((item) => item.id === id);
      return Boolean(step && done(step));
    },
  };
}
