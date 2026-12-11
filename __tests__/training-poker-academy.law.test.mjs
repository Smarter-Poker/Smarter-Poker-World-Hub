/**
 * ZERO-TO-HERO POKER ACADEMY — LAW & CONTRACT REGRESSION SUITE
 * ═══════════════════════════════════════════════════════════════════════════
 * Verifies every architectural, pedagogical, security, math, and currency
 * invariant of the Zero-to-Hero Poker Academy inside Training Games:
 *   1. Curriculum completeness: 5 phases, 20 courses, 100 unique lessons,
 *      complete 30-day roadmap coverage, valid GTO bridge game IDs.
 *   2. Lingo lexicon completeness: >=100 distinct terms, valid glossarySlug links.
 *   3. Server Question Bank completeness: 316 unique questions (6 placement,
 *      200 course quiz, 85 phase exam, 25 capstone), valid reviewLessonId &
 *      correctOptionId, zero leaked answer markers in option labels.
 *   4. Blind-grading boundary: questionBank.server.js is NEVER imported by any
 *      browser page or component, and sanitizeQuestionForClient strips secrets.
 *   5. Zero-XP Diamonds-only currency & server-only diamondRewards alignment.
 *   6. Server engine unit tests: grading, placement routing, phase unlocks,
 *      5-pillar readiness, Leitner spaced repetition, streak shield, certificate.
 *   7. Authored provenance honesty & play-credit-only framing.
 *   8. Explicit table access SQL audit on both Academy migrations.
 *   9. Babel JSX syntax parse on all Academy pages, components, and labs.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { SUPPORTED_LAB_OVERRIDES, lastPractice } from '../src/lib/academy/courseContinuation.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  ACADEMY_PHASES,
  ACADEMY_PROVENANCE,
  ALL_COURSES,
  ALL_LESSONS,
  CAPSTONE_EXAM,
  GOAL_TRACKS,
  getLessonMetaById,
  getLessonsForDay,
  getMilestoneMetaByKey,
} from '../src/content/academy/curriculum.js';
import { ALL_LESSON_CONTENT, getLessonContent } from '../src/content/academy/lessonsIndex.js';
import { getTransferExample } from '../src/content/academy/transferExamples.js';
import { withClipLessonIds } from '../src/content/academy/lessonVideoLessons.mjs';
import { PRACTICE_TOOLS_BY_TOPIC, practiceToolsForLesson } from '../src/components/training/academy/lessonPracticeTools.mjs';
import { ACADEMY_LINGO, LINGO_CATEGORIES, getLingoBySlug, getLingoByTerm } from '../src/content/academy/lingo.js';
import {
  ALL_ACADEMY_QUESTIONS,
  CAPSTONE_QUESTIONS,
  COURSE_QUIZ_BANKS,
  PHASE_EXAM_BANKS,
  PLACEMENT_QUESTIONS,
  getAssessmentQuestions,
  getQuestionById,
} from '../src/content/academy/questionBank.server.js';
import {
  buildBeginnerAnswer,
  buildDays31To60Roadmap,
  computeBeginnerLeakRadar,
  computeConceptBreakdown,
  computeFivePillarReadiness,
  computeNextRecommendedLesson,
  computeUpdatedStreak,
  generateCertificateCode,
  gradeAssessment,
  milestoneForPassedAssessment,
  nextLeitnerState,
  passThresholdFor,
  placementRecommendation,
  sanitizeQuestionForClient,
  selectCourseTestoutQuestions,
  shuffleAssessmentForAttempt,
  summarizeAcademyLabRuns,
} from '../src/lib/academy/academyEngine.server.js';
import { getAcademyFunnelSessionSummary } from '../src/lib/academy/academyTelemetry.js';
import {
  clearOfflineCompletionQueue,
  clearOfflinePhasePack,
  flushOfflineCompletionQueue,
  getOfflineCompletionQueue,
  loadAcademyProgressCache,
  queueOfflineLessonCompletion,
  saveAcademyProgressCache,
} from '../src/lib/academy/offlineCache.js';
import {
  hydrateAcademyStudyNotes,
  mergeCasinoWalkthrough,
  mergeGradBridge,
  mergeLingoMastered,
  mergeStudyItems,
  persistAcademyStudyNotes,
} from '../src/lib/academy/studyNotesSync.js';
import { ORBIT_SEAT_ORDER, buildFullOrbitHands } from '../src/components/training/academy/labs/feltLabHands.js';
import { GLOSSARY_TERMS } from '../src/content/glossary/terms.js';
import { TRAINING_LIBRARY } from '../src/data/TRAINING_LIBRARY.js';
import { REWARDS } from '../src/config/diamondRewards.js';
import { auditMigration } from '../scripts/ci/check-explicit-table-access.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { parse } = require('@babel/parser');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function walkFiles(dir, out = []) {
  const fullDir = path.join(ROOT, dir);
  if (!fs.existsSync(fullDir)) return out;
  for (const entry of fs.readdirSync(fullDir, { withFileTypes: true })) {
    const full = path.join(fullDir, entry.name);
    if (entry.isDirectory()) walkFiles(path.relative(ROOT, full), out);
    else if (/\.(?:js|jsx|ts|tsx|mjs)$/.test(entry.name)) out.push(path.relative(ROOT, full));
  }
  return out;
}

test('curriculum defines exactly 5 phases, 20 courses, 100 unique lessons, and valid GTO bridges', () => {
  assert.equal(ACADEMY_PHASES.length, 5);
  assert.equal(ALL_COURSES.length, 20);
  assert.equal(ALL_LESSONS.length, 100);
  assert.ok(getLessonsForDay(1).length >= 1, 'day 1 lessons helper must return lessons');
  assert.equal(getMilestoneMetaByKey('academy_zero_to_hero_graduate')?.diamonds, 100);
  assert.ok(getLingoByTerm(ACADEMY_LINGO[0].term), 'getLingoByTerm must resolve first term');
  assert.equal(getQuestionById(PLACEMENT_QUESTIONS[0].id)?.id, PLACEMENT_QUESTIONS[0].id);

  const lessonIds = ALL_LESSONS.map((l) => l.id);
  assert.equal(new Set(lessonIds).size, 100, 'all 100 lesson IDs must be unique');

  // Every day 1..30 is covered by either lessons or Phase Boss / Capstone exams
  const lessonDays = new Set(ALL_LESSONS.map((l) => l.day));
  for (let d = 1; d <= 30; d += 1) {
    assert.ok(lessonDays.has(d) || [5, 10, 16, 23, 30].includes(d), `day ${d} should be mapped`);
  }

  // Every GTO bridge game ID resolves to a canonical TRAINING_LIBRARY game
  const libIds = new Set(TRAINING_LIBRARY.map((g) => g.id));
  for (const course of ALL_COURSES) {
    for (const gid of course.gtoBridgeGames || []) {
      assert.ok(libIds.has(gid), `unknown GTO bridge gameId ${gid} in ${course.id}`);
    }
  }
  for (const track of GOAL_TRACKS) {
    for (const gid of track.recommendedGames) {
      assert.ok(libIds.has(gid), `unknown goal track gameId ${gid} in ${track.id}`);
    }
  }
});

test('Phase 1 worked showdowns agree with their cards, explanations and graded answers', async () => {
  const { resolveShowdown, evaluateBestHand } = await import('../src/lib/academy/showdownEvaluator.js');
  function table(id) {
    return getLessonContent(id).sections.find(section => section.cards?.villain)?.cards;
  }
  for (const [id, heroHand, opposingHand, winner] of [
    ['lesson-1-1-2', 'One Pair', 'High Card', 'A'],
    ['lesson-1-2-1', 'Three Of A Kind', 'Two Pair', 'A'],
    ['lesson-1-2-2', 'Straight', 'Three Of A Kind', 'A'],
    ['lesson-1-2-3', 'Flush', 'Flush', 'A'],
    ['lesson-1-2-4', 'One Pair', 'One Pair', 'A'],
    ['lesson-1-2-5', 'Straight', 'Straight', 'B'],
  ]) {
    const { hero, villain, board } = table(id);
    const result = resolveShowdown(hero, villain, board);
    assert.deepEqual([result.playerA.categoryName, result.playerB.categoryName, result.winner],
      [heroHand, opposingHand, winner], id);
  }

  const split = getLessonContent('lesson-1-2-4').sections[1].cards;
  const wheel = getLessonContent('lesson-1-2-5');
  const { hero, villain, board } = table(wheel.id);
  const ranks = cards => cards.map(card => card[0]).join('-');
  for (const cards of [hero, board, villain]) assert.ok(wheel.workedExample.includes(ranks(cards)));
  const straight = resolveShowdown(hero, villain, board);
  assert.deepEqual([straight.playerA.tiebreakers, straight.playerB.tiebreakers], [[5], [6]]);
  assert.match(wheel.beginnerTrap, /six alone cannot beat it/i);
  assert.equal(resolveShowdown(hero, ['6h', '8c'], board).winner, 'A');
  assert.equal(resolveShowdown(hero, ['6h', '8c'], ['5c', '4h', '3s', '2d', 'Kc']).winner, 'B');

  const tie = resolveShowdown(split.hero, split.villain, split.board);
  assert.deepEqual([tie.playerA.categoryName, tie.playerB.categoryName, tie.winner], ['Two Pair', 'Two Pair', 'split']);
  const quiz = getQuestionById('c12-q7');
  const graded = resolveShowdown(quiz.visual.heroCards, quiz.visual.villainCards, quiz.visual.board);
  assert.equal(graded.winner, 'A');
  assert.deepEqual(graded.playerA.tiebreakers, [9, 5, 13]);
  assert.deepEqual(graded.playerB.tiebreakers, [9, 14, 13, 5]);
  assert.match(quiz.options.find(option => option.id === quiz.correctOptionId).label, /one pair of nines/i);

  for (const five of ['5s', '5d']) {
    assert.equal(evaluateBestHand(['As', five, '2h', '3d', '4c']).categoryName, 'Straight');
  }
  assert.equal(evaluateBestHand(['As', '5s', 'Ks', 'Ts', '2s']).categoryName, 'Flush');
  assert.equal(evaluateBestHand(['As', '5d', 'Ks', 'Ts', '2s']).categoryName, 'High Card');
});

test('all 100 lessons have complete authored content with sections, takeaways, traps, and tips', () => {
  assert.equal(Object.keys(ALL_LESSON_CONTENT).length, 100);
  const answerSlotsByCourse = new Map();
  for (const meta of ALL_LESSONS) {
    const content = getLessonContent(meta.id);
    assert.ok(content, `missing lesson content for ${meta.id}`);
    assert.ok(content.headline && content.headline.length >= 6, `${meta.id} needs headline`);
    assert.ok(content.workedExample?.length >= 35, `${meta.id} needs a concrete beginner example`);
    assert.equal(content.headline, meta.title, `${meta.id} navigation and reader titles must match`);
    assert.ok(content.summary && content.summary.length >= 20, `${meta.id} needs summary`);
    assert.ok(Array.isArray(content.sections) && content.sections.length >= 1, `${meta.id} needs sections`);
    assert.ok(Array.isArray(content.keyTakeaways) && content.keyTakeaways.length >= 2, `${meta.id} needs keyTakeaways`);
    assert.ok(content.beginnerTrap && content.beginnerTrap.length >= 10, `${meta.id} needs beginnerTrap`);
    assert.ok(content.proTip && content.proTip.length >= 10, `${meta.id} needs proTip`);
    assert.ok(content.quickCheck && Array.isArray(content.quickCheck.options) && content.quickCheck.options.length >= 2, `${meta.id} needs quickCheck`);
    const { answerIndex, options } = content.quickCheck;
    assert.ok(Number.isInteger(answerIndex) && answerIndex >= 0 && answerIndex < options.length);
    const slots = answerSlotsByCourse.get(meta.courseId) || new Set();
    slots.add(answerIndex);
    answerSlotsByCourse.set(meta.courseId, slots);
  }
  for (const [courseId, slots] of answerSlotsByCourse) {
    assert.ok(slots.size > 1, `${courseId} should teach the concept without giving away the answer by position`);
  }
});

test('beginner opening lessons stay focused on one small concept', () => {
  const beginnerLessons = ['lesson-1-3-1', 'lesson-1-3-5', 'lesson-1-2-4'];
  for (const id of beginnerLessons) {
    const lesson = getLessonContent(id);
    const teachingCopy = (lesson.sections || []).flatMap(section => [
      ...(section.paragraphs || []),
      ...(section.bullets || []),
    ]).join(' ');
    const wordCount = teachingCopy.trim().split(/\s+/).filter(Boolean).length;
    assert.ok(wordCount <= 90, `${id} should keep its main explanation under 90 words (found ${wordCount})`);
    assert.doesNotMatch(teachingCopy, /push\/fold|counterfeited|odd-chip|multi-table tournament|sit\s*&\s*go|\bUTG\b/i,
      `${id} should defer advanced poker jargon`);
  }
});

test('in-lesson tutor reproduces every authored quick check and answer key', () => {
  for (const lesson of ALL_LESSONS) {
    const check = getLessonContent(lesson.id).quickCheck;
    const { reply } = buildBeginnerAnswer({ question: 'Quiz me on this concept: my lesson',
      lessonId: lesson.id, phaseNumber: lesson.phaseNumber });
    assert.ok(reply.includes(check.prompt), lesson.id);
    assert.ok(reply.includes(check.feedback), lesson.id);
    assert.ok(reply.includes(`**Answer Key:** **${String.fromCharCode(65 + check.answerIndex)}**`), lesson.id);
  }
});

test('the reader preserves the authored curriculum one teaching topic at a time across all 100 lessons', async () => {
  const { buildLessonReaderPages, resolveLessonReaderPage } = await import(
    '../src/components/training/academy/lessonReaderPages.mjs'
  );
  const firstLessonId = ALL_LESSONS[0].id;
  for (const { id } of ALL_LESSONS) {
    const lesson = getLessonContent(id);
    const pages = buildLessonReaderPages(lesson);
    assert.ok(pages.length >= 3, id);
    const teaching = pages.slice(0, -2);
    assert.ok(teaching.every(page => page.kind === 'teaching' && page.title?.trim()), id);
    const [practice, check] = pages.slice(-2);
    assert.deepEqual([practice.kind, check.kind], ['practice', 'check'], id);
    assert.deepEqual(practice.question, getTransferExample(id), id);
    assert.deepEqual(check.question, lesson.quickCheck, id);
    if (id === firstLessonId) {
      assert.deepEqual(teaching.map(page => page.id), [
        'read-card', 'ranks', 'suits', 'deal', 'best-five', 'hand-ladder',
      ]);
      assert.equal(teaching[0].title, lesson.headline);
      assert.deepEqual(teaching[0].examples[0].cards, ['Qs']);
      assert.ok(teaching.every(page => page.examples?.length && page.videoId));
      assert.deepEqual(practice.cards, ['Qc', 'Qh', '8s', '4d', '2c']);
      assert.deepEqual(check.cards.hero, ['Ac', '4d']);
    } else {
      assert.equal(teaching[0].title, lesson.headline, id);
      assert.equal(teaching[0].copy, lesson.summary, id);
      assert.equal(teaching.at(-1).copy, lesson.workedExample, id);
      const sectionPages = teaching.slice(1, -1);
      const sectionTitles = sectionPages.map(page => page.title).filter((title, i, titles) => i === 0 || title !== titles[i - 1]);
      assert.deepEqual(sectionTitles, lesson.sections.map(section => section.heading), id);
      for (const section of lesson.sections) {
        const pagesForSection = sectionPages.filter(page => page.title === section.heading);
        assert.deepEqual(pagesForSection.flatMap(page => page.blocks || []), [
          ...(section.paragraphs || []).map(text => ({ type: 'paragraph', text })),
          ...(section.bullets || []).map(text => ({ type: 'bullet', text })),
        ], `${id}: ${section.heading} must retain all of its authored teaching text in order`);
        for (const key of ['cards', 'chips', 'tableHighlight', 'mathBox']) {
          if (!section[key] || (Array.isArray(section[key]) && !section[key].length)) continue;
          const illustratedPage = pagesForSection.find(page => page[key]);
          assert.deepEqual(illustratedPage?.[key], section[key], `${id}: ${section.heading} is missing its ${key} illustration`);
        }
      }
    }
    assert.equal(resolveLessonReaderPage(undefined, pages.length), 1, id);
    assert.equal(resolveLessonReaderPage('last', pages.length), pages.length, id);
    assert.equal(resolveLessonReaderPage(pages.length + 1, pages.length), pages.length, id);
    for (const invalid of [0, -1, 'wrong', '1.5']) {
      assert.equal(resolveLessonReaderPage(invalid, pages.length), 1, id);
    }
    for (let page = 1; page <= pages.length; page++) {
      assert.equal(resolveLessonReaderPage(String(page), pages.length), page, `${id}, page ${page}`);
    }
  }
});

test('the reader opens directly on teaching and keeps lesson-specific practice and graded completion', () => {
  const player = read('pages/hub/training/academy/[phaseId]/[courseId].js');
  const canvas = (read('src/components/training/academy/LessonCanvas.jsx') + '\n' + read('src/components/training/academy/LessonReaderTools.jsx'));
  const practice = read('src/components/training/academy/AcademyBeginnerPractice.jsx');

  assert.match(player, /<AcademyReaderHeader\b/);
  assert.match(canvas, /createPortal\(/, 'optional in-lesson tools belong in the Course Menu');
  assert.match(canvas, /readerToolsHost/);
  assert.match(canvas, /lesson\.quickCheck/);
  const forward = canvas.match(/function goNext\(\) \{([\s\S]*?)\n  \}/)?.[1];
  assert.ok(forward);
  assert.match(canvas, /needsAnswer = page.question && choice !== answer/);
  assert.match(forward, /if \(nextDisabled \|\| completing.current\) return/);
  assert.match(forward, /await progress.earnPage\(pageNumber,[\s\S]*?if \(accepted\) turnPage\(pageNumber \+ 1\)/);
  assert.match(forward, /completionAction\.onSave\(\{[\s\S]*?page: pageNumber, answerIndex: choice/);
  assert.match(canvas, /practiceToolsOpen &&[\s\S]*?<AcademyBeginnerPractice/);
  assert.match(canvas, /<AcademyWorkedExample\b/);
  assert.doesNotMatch(canvas, /<summary>Optional: Read The Full Lesson|aria-label="Lesson Steps"/);
  // Sequences are keyed by lesson topic (lessonRegistry.mjs).
  for (const topic of ['meet-the-cards', 'how-a-hand-is-won', 'count-your-chips', 'choose-a-game-format', 'read-a-stack']) {
    assert.ok(practice.includes(`'${topic}': {`), `${topic} needs its own focused practice sequence`);
  }
  // Practice words come from es/readerUi.mjs ('Example N Of M' and
  // 'Practice Complete...' in English, pinned in academy-spanish-course.test.mjs).
  assert.match(practice, /ui\.exampleCounter\(roundIndex \+ 1, lesson\.rounds\.length\)/);
  assert.match(practice, /ui\.practiceComplete/);
});

test('lingo lexicon has 100+ distinct terms and every linked glossarySlug resolves', () => {
  assert.ok(ACADEMY_LINGO.length >= 100, `expected >=100 lingo terms, found ${ACADEMY_LINGO.length}`);
  assert.ok(LINGO_CATEGORIES.length >= 5);
  const glossarySlugs = new Set(GLOSSARY_TERMS.map((g) => g.slug));
  const seenSlugs = new Set();
  for (const item of ACADEMY_LINGO) {
    assert.ok(item.slug && !seenSlugs.has(item.slug), `duplicate or empty lingo slug: ${item.slug}`);
    seenSlugs.add(item.slug);
    assert.equal(getLingoBySlug(item.slug), item);
    assert.ok(item.term && item.shortDef && item.shortDef.length >= 15);
    if (item.glossarySlug) {
      assert.ok(glossarySlugs.has(item.glossarySlug), `invalid glossarySlug "${item.glossarySlug}" on ${item.slug}`);
    }
  }
});

test('server question bank has 316 unique, valid, leak-free questions across all assessments', () => {
  assert.equal(PLACEMENT_QUESTIONS.length, 6);
  assert.equal(Object.keys(COURSE_QUIZ_BANKS).length, 20);
  for (const course of ALL_COURSES) {
    assert.equal(COURSE_QUIZ_BANKS[course.id]?.length, 10, `${course.id} must have 10 quiz questions`);
  }
  assert.equal(PHASE_EXAM_BANKS['phase-1']?.length, 15);
  assert.equal(PHASE_EXAM_BANKS['phase-2']?.length, 15);
  assert.equal(PHASE_EXAM_BANKS['phase-3']?.length, 18);
  assert.equal(PHASE_EXAM_BANKS['phase-4']?.length, 20);
  assert.equal(PHASE_EXAM_BANKS['phase-5']?.length, 17);
  assert.equal(CAPSTONE_QUESTIONS.length, 25);
  assert.equal(ALL_ACADEMY_QUESTIONS.length, 316);

  const seenIds = new Set();
  const leakRe = /\((?:correct|best|optimal|answer)\)\s*$/i;
  for (const q of ALL_ACADEMY_QUESTIONS) {
    assert.ok(q.id && !seenIds.has(q.id), `duplicate question id: ${q.id}`);
    seenIds.add(q.id);
    assert.ok(q.prompt && q.prompt.length >= 12, `${q.id} prompt too short`);
    assert.ok(Array.isArray(q.options) && q.options.length === 4, `${q.id} must have 4 options`);
    const optIds = new Set(q.options.map((o) => o.id));
    assert.equal(optIds.size, 4, `${q.id} must have 4 distinct option IDs`);
    assert.ok(optIds.has(q.correctOptionId), `${q.id} correctOptionId missing from options`);
    assert.ok(q.explanation && q.explanation.length >= 15, `${q.id} needs explanation`);
    assert.ok(getLessonMetaById(q.reviewLessonId), `${q.id} has unknown reviewLessonId: ${q.reviewLessonId}`);
    for (const opt of q.options) {
      assert.ok(opt.label && opt.label.trim().length > 0, `${q.id} has empty option label`);
      assert.doesNotMatch(opt.label, leakRe, `${q.id} leaks answer label`);
    }
  }
});

test('blind grading boundary: client code never imports questionBank.server.js and sanitizer strips secrets', () => {
  const sample = PLACEMENT_QUESTIONS[0];
  const safe = sanitizeQuestionForClient(sample);
  assert.equal(safe.id, sample.id);
  assert.equal(safe.correctOptionId, undefined);
  assert.equal(safe.explanation, undefined);
  assert.equal(safe.options.length, 4);

  const clientFiles = [
    ...walkFiles('pages/hub/training/academy'),
    ...walkFiles('src/components/training/academy'),
  ];
  assert.ok(clientFiles.length >= 15, 'expected all Academy pages, components, and labs');
  for (const rel of clientFiles) {
    const src = read(rel);
    assert.doesNotMatch(src, /questionBank\.server/, `${rel} must never import server question bank`);
    assert.doesNotMatch(src, /academyEngine\.server/, `${rel} must never import server engine`);
    assert.doesNotMatch(src, /\b\d+\s*XP\b|\+\s*XP\b|\bXP\s*earned/i, `${rel} must not use XP currency`);
  }
});

test('server engine grades accurately, routes placement, unlocks phases, tracks streak shields, and advances Leitner boxes', () => {
  // Placement routing
  assert.equal(placementRecommendation(1, 6).recommendedPhase, 1);
  assert.equal(placementRecommendation(3, 6).recommendedPhase, 2);
  assert.equal(placementRecommendation(5, 6).recommendedPhase, 3);

  // Grading threshold check (course quiz >= 80%, phase exam >= 85%)
  const c11 = getAssessmentQuestions('course_quiz', 'course-1-1');
  const eightCorrect = c11.map((q, idx) => ({
    questionId: q.id,
    selectedOptionId: idx < 8 ? q.correctOptionId : q.options.find((o) => o.id !== q.correctOptionId).id,
  }));
  const passQuiz = gradeAssessment({ assessmentType: 'course_quiz', targetId: 'course-1-1', questions: c11, submittedAnswers: eightCorrect });
  assert.equal(passQuiz.scorePct, 80);
  assert.equal(passQuiz.passed, true);

  const sevenCorrect = c11.map((q, idx) => ({
    questionId: q.id,
    selectedOptionId: idx < 7 ? q.correctOptionId : q.options.find((o) => o.id !== q.correctOptionId).id,
  }));
  const failQuiz = gradeAssessment({ assessmentType: 'course_quiz', targetId: 'course-1-1', questions: c11, submittedAnswers: sevenCorrect });
  assert.equal(failQuiz.scorePct, 70);
  assert.equal(failQuiz.passed, false);

  // Streak shield saves a 1-day miss (diffDays === 2)
  const shielded = computeUpdatedStreak({
    currentStreak: 6,
    bestStreak: 6,
    streakShields: 1,
    lastActivityDate: '2026-12-01',
    todayDate: '2026-12-03',
  });
  assert.equal(shielded.streakDays, 7);
  assert.equal(shielded.streakShields, 0);
  assert.equal(shielded.shieldConsumed, true);

  // Leitner spaced-repetition progression
  const box2 = nextLeitnerState({ leitner_box: 1, miss_count: 1 }, true, new Date('2026-12-01T12:00:00Z'));
  assert.equal(box2.leitner_box, 2);
  assert.equal(box2.mastered_at, null);
  const mastered = nextLeitnerState({ leitner_box: 4, miss_count: 1 }, true, new Date('2026-12-01T12:00:00Z'));
  assert.ok(mastered.mastered_at);

  // 5-pillar readiness & next lesson recommendation
  const pillars = computeFivePillarReadiness({
    completedLessonIds: new Set(['lesson-1-1-1', 'lesson-1-1-2']),
    bestScoresByTarget: { 'course-1-1': { scorePct: 100, passed: true } },
  });
  assert.equal(pillars.length, 5);
  assert.ok(pillars[0].scorePct > 0);
  const next = computeNextRecommendedLesson({
    completedLessonIds: new Set(['lesson-1-1-1']),
    highestUnlockedPhase: 1,
  });
  assert.equal(next.id, 'lesson-1-1-2');

  // Certificate code format & milestones
  assert.match(generateCertificateCode(2026), /^SP-Z2H-2026-[A-F0-9]{6}$/);
  assert.equal(milestoneForPassedAssessment('capstone', 'capstone')?.grantsGraduation, true);
  assert.equal(milestoneForPassedAssessment('phase_exam', 'phase-1')?.unlocksPhase, 2);
});

test('diamond rewards catalog, curriculum, and SQL reward migration maintain exact 3-way parity across all 6 serverOnly lifetime Academy milestones', () => {
  const curriculumMilestones = [
    ...ACADEMY_PHASES.map((p) => ({
      key: p.rewardActionKey,
      diamonds: p.rewardDiamonds,
    })),
    {
      key: CAPSTONE_EXAM.rewardActionKey,
      diamonds: CAPSTONE_EXAM.rewardDiamonds,
    },
  ];
  assert.equal(curriculumMilestones.length, 6);

  const rewardsSql = read('supabase/migrations/20261201120100_training_poker_academy_rewards.sql');
  const sqlRows = new Map();
  const tupleRe =
    /\(\s*'([a-z0-9_]+)'\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(true|false)\s*,\s*(true|false)\s*,\s*'([a-z0-9_]+)'\s*,\s*(true|false)\s*\)/g;
  let match;
  while ((match = tupleRe.exec(rewardsSql)) !== null) {
    sqlRows.set(match[1], {
      actionKey: match[1],
      diamonds: Number(match[2]),
      maxPerDay: Number(match[3]),
      countsTowardDailyCap: match[4] === 'true',
      lifetime: match[5] === 'true',
      category: match[6],
      active: match[7] === 'true',
    });
  }
  assert.equal(sqlRows.size, 6, 'SQL rewards migration must declare all 6 Academy milestone rows');

  let totalLifetimeDiamonds = 0;
  for (const { key, diamonds } of curriculumMilestones) {
    const entry = REWARDS[key];
    const sqlEntry = sqlRows.get(key);
    assert.ok(entry, `missing REWARDS.${key} in src/config/diamondRewards.js`);
    assert.ok(sqlEntry, `missing ${key} in 20261201120100_training_poker_academy_rewards.sql`);

    assert.equal(entry.diamonds, diamonds, `${key} diamondRewards.js <-> curriculum.js diamonds mismatch`);
    assert.equal(sqlEntry.diamonds, diamonds, `${key} SQL <-> curriculum.js diamonds mismatch`);
    assert.equal(getMilestoneMetaByKey(key)?.diamonds, diamonds, `${key} getMilestoneMetaByKey mismatch`);

    assert.equal(entry.serverOnly, true, `${key} must be serverOnly in diamondRewards.js`);
    assert.equal(entry.lifetime, true, `${key} must be lifetime in diamondRewards.js`);
    assert.equal(sqlEntry.lifetime, true, `${key} must be lifetime in SQL`);
    assert.equal(entry.countsTowardDailyCap, false, `${key} must have countsTowardDailyCap=false in diamondRewards.js`);
    assert.equal(sqlEntry.countsTowardDailyCap, false, `${key} must have counts_toward_daily_cap=false in SQL`);
    assert.equal(entry.maxPerDay, 1, `${key} must have maxPerDay=1 in diamondRewards.js`);
    assert.equal(sqlEntry.maxPerDay, 1, `${key} must have max_per_day=1 in SQL`);
    assert.equal(entry.category, 'training', `${key} must belong to training category`);
    assert.equal(sqlEntry.category, 'training', `${key} SQL category must be training`);
    assert.equal(sqlEntry.active, true, `${key} SQL row must be active`);

    totalLifetimeDiamonds += diamonds;
  }
  assert.equal(totalLifetimeDiamonds, 300, 'Academy lifetime milestone budget must equal 300 Diamonds');
});

test('SQL migrations satisfy explicit table access audit and declare RLS across all Academy tables', () => {
  const tablesSql = read('supabase/migrations/20261201120000_training_poker_academy_tables.sql');
  const rewardsSql = read('supabase/migrations/20261201120100_training_poker_academy_rewards.sql');
  const analyticsDuelsSql = read('supabase/migrations/20261202200000_training_poker_academy_analytics_duels.sql');
  const issues = auditMigration(tablesSql, { laterSql: rewardsSql });
  assert.deepEqual(issues, [], `explicit table access issues: ${JSON.stringify(issues)}`);
  const analyticsDuelIssues = auditMigration(analyticsDuelsSql);
  assert.deepEqual(
    analyticsDuelIssues,
    [],
    `analytics/duels migration explicit table access issues: ${JSON.stringify(analyticsDuelIssues)}`
  );
  assert.match(rewardsSql, /academy_zero_to_hero_graduate/);
  assert.match(analyticsDuelsSql, /academy_funnel_events/);
  assert.match(analyticsDuelsSql, /academy_duel_challenges/);
});

test('all Academy pages, APIs, components, and labs parse cleanly with Babel', () => {
  const allFiles = [
    ...walkFiles('pages/hub/training/academy'),
    ...walkFiles('pages/api/training/academy'),
    ...walkFiles('src/components/training/academy'),
    'pages/api/og/academy-certificate.js',
    'src/lib/academy/offlineCache.js',
    'src/lib/academy/studyNotesSync.js',
    'scripts/ci/academy-live-smoke.mjs',
  ];
  for (const rel of allFiles) {
    assert.doesNotThrow(
      () =>
        parse(read(rel), {
          sourceType: 'module',
          plugins: ['jsx', 'typescript', 'classProperties', 'optionalChaining', 'nullishCoalescingOperator'],
        }),
      `Babel parse failed for ${rel}`
    );
  }
});

test('authored curriculum provenance is explicitly declared on Academy surfaces', () => {
  assert.equal(ACADEMY_PROVENANCE.authority, 'authored-curriculum-server-graded');
  assert.match(ACADEMY_PROVENANCE.notice, /Play-Credit Only/i);
  const hubIndex = read('pages/hub/training/academy/index.js');
  assert.match(hubIndex, /ACADEMY_PROVENANCE/);
  assert.match(hubIndex, /data-training-authority/);
});

test('Phase 2 Academy enhancements: Lab 9 ChipStackSpeedLab, Lingo Vault, 30-Day Calendar, Audio Narrator, Focus Exams, Checklist & Felt Lab Hand Logger', () => {
  // 1. Lab 9 registered in LabDispatcher (lazy-loaded via next/dynamic) & wired to Courses 1.3 and 2.4
  const dispatcher = read('src/components/training/academy/labs/LabDispatcher.jsx');
  assert.match(dispatcher, /'chip-stack-speed':\s*dynamicLab\(\(\)\s*=>\s*import\('\.\/ChipStackSpeedLab'\)\)/);
  assert.match(dispatcher, /ssr:\s*false/);
  const c13 = ALL_COURSES.find((c) => c.id === 'course-1-3');
  const c24 = ALL_COURSES.find((c) => c.id === 'course-2-4');
  assert.equal(c13?.labId, 'chip-stack-speed');
  assert.equal(c24?.labId, 'chip-stack-speed');

  // 2. LessonCanvas resets state on lesson change and provides Web Speech audio narrator
  const lessonCanvas = (read('src/components/training/academy/LessonCanvas.jsx') + '\n' + read('src/components/training/academy/LessonReaderTools.jsx'));
  assert.match(lessonCanvas, /speechSynthesis/);
  assert.match(lessonCanvas, /setSelectedQuickIdx\(null\)/);
  assert.match(lessonCanvas, /ui\.listenLesson/);

  // 3. Command Center wires 30-Day Calendar Strip & 120-Term Lingo Vault modal
  const academyIndex = read('pages/hub/training/academy/index.js');
  assert.match(academyIndex, /ThirtyDayCalendarStrip/);
  assert.match(academyIndex, /LingoEncyclopediaModal/);
  assert.match(academyIndex, /getGameById/);

  // 4. Course Player wires FirstSessionChecklist on Course 2.4 and keeps the full Lingo Vault on home
  const coursePlayer = read('pages/hub/training/academy/[phaseId]/[courseId].js');
  assert.match(coursePlayer, /FirstSessionChecklist/);
  assert.doesNotMatch(coursePlayer, /LingoEncyclopediaModal/);
  assert.match(coursePlayer, /key=\{activeLessonMeta\.id\}/);

  // 5. Exam Runner has a single answer-gated pager and a continuation after grading
  const examPage = read('pages/hub/training/academy/exam/[examId].js');
  assert.match(examPage, /aria-label=\{ui\.assessmentPages\}/); // 'Assessment pages' in English (es/readerUi.mjs)
  assert.doesNotMatch(examPage, /Jump To A Question|All Questions Mode|setFocusMode/);
  assert.match(examPage, /nextStepLink/);
  assert.match(examPage, /disabled=\{submitting \|\| \(!answers\[activeQuestion\.id\] && !reviewingPassed\)\}/);

  // 6. Mistake Vault renders visual cards & Felt Lab exports 15-Second Hand Logs
  const warmup = read('src/components/training/academy/MistakeVaultWarmup.jsx');
  assert.match(warmup, /WarmupVisual/);
  const feltLab = read('src/components/training/academy/labs/FeltLabPracticeTable.jsx');
  assert.match(feltLab, /Copy 15-Sec Hand Log/);
  assert.match(feltLab, /\/hub\/training\/hand-history-upload/);
});

test('Phase 3 Forensic Hardening: zero card collisions, strict phase locks, warmup ownership guard, word-boundary tutor, labMode routing & UI state resets', () => {
  // 1. Zero duplicate card collisions inside any lesson visual or question visual
  for (const [lid, lesson] of Object.entries(ALL_LESSON_CONTENT)) {
    for (const [sIdx, sec] of (lesson.sections || []).entries()) {
      if (!sec.cards) continue;
      const cards = [...(sec.cards.hero || []), ...(sec.cards.board || []), ...(sec.cards.villain || [])]
        .map((c) => String(c).trim().toLowerCase());
      assert.equal(new Set(cards).size, cards.length, `duplicate card in ${lid} section ${sIdx}: ${cards.join(',')}`);
    }
  }
  for (const q of ALL_ACADEMY_QUESTIONS) {
    if (!q.visual) continue;
    const cards = [...(q.visual.heroCards || []), ...(q.visual.board || []), ...(q.visual.villainCards || [])]
      .map((c) => String(c).trim().toLowerCase());
    assert.equal(new Set(cards).size, cards.length, `duplicate card in question ${q.id}: ${cards.join(',')}`);
  }

  // 2. Security & progression locks in grade.js and assessment.js (no Phase 2 bypass, no unowned warmup key harvesting, checked DB errors)
  const gradeSrc = read('pages/api/training/academy/grade.js');
  const assessSrc = read('pages/api/training/academy/assessment.js');
  assert.doesNotMatch(gradeSrc, /Math\.max\(2,\s*highestUnlocked/, 'grade.js must never allow Phase 1 users to bypass Phase 1 into Phase 2 Boss Exam');
  assert.doesNotMatch(assessSrc, /Math\.max\(2,\s*highestUnlockedPhase/, 'assessment.js must never allow Phase 1 users to bypass Phase 1 into Phase 2 Boss Exam');
  assert.match(gradeSrc, /ACADEMY_WARMUP_UNOWNED_QUESTION/, 'grade.js must reject warmup questionIds not owned in academy_review_queue');
  assert.match(gradeSrc, /answerEntryCount > 40/, 'grade.js must bound submittedAnswers length');
  assert.match(gradeSrc, /if \(queueErr\) throw queueErr/, 'grade.js must never ignore academy_review_queue upsert errors');
  assert.match(gradeSrc, /if \(milestoneUpsertErr\) throw milestoneUpsertErr/, 'grade.js must never ignore academy_milestones upsert errors');

  // 3. Executable Jarvis Tutor word-boundary proof (no substring false positives on "co", "bet", "bb", etc.)
  const outsAns = buildBeginnerAnswer({ question: 'How do I count outs on the flop?', currentPhase: 3 });
  assert.match(outsAns.reply, /Rule of 4 & 2|outs/i, 'count outs must NOT false-match Cutoff ("co")');
  assert.doesNotMatch(outsAns.reply, /Cutoff/i);
  const flushAns = buildBeginnerAnswer({ question: 'What beats a flush?', currentPhase: 1 });
  assert.match(flushAns.reply, /Best 5-Card Rule/i);
  const stringBetAns = buildBeginnerAnswer({ question: 'What is a string bet?', phaseNumber: 2 });
  assert.match(stringBetAns.reply, /String Bet/i);

  // 4. Multi-course labMode routing & UI state hardening
  assert.equal(ALL_COURSES.find((c) => c.id === 'course-1-3')?.labMode, 'bb');
  assert.equal(ALL_COURSES.find((c) => c.id === 'course-2-4')?.labMode, 'pot');
  assert.equal(ALL_COURSES.find((c) => c.id === 'course-4-2')?.labMode, 'cbet');
  assert.equal(ALL_COURSES.find((c) => c.id === 'course-5-1')?.labMode, 'exploit');

  const dispatcherSrc = read('src/components/training/academy/labs/LabDispatcher.jsx');
  assert.match(dispatcherSrc, /initialMode=\{labMode\}/);

  const tutorUi = read('src/components/training/academy/JarvisBeginnerTutor.jsx');
  assert.match(tutorUi, /renderFormattedText/);
  assert.match(tutorUi, /\[lessonId,\s*phaseNumber(?:,\s*autoSubmitKey)?\]/);

  const coursePlayer = read('pages/hub/training/academy/[phaseId]/[courseId].js');
  assert.match(coursePlayer, /labMode=\{course\.labMode\}/);
  assert.match(coursePlayer, /\[courseId,\s*queryTab,\s*queryLab,\s*authUser\?\.id\]/);

  const calendar = read('src/components/training/academy/ThirtyDayCalendarStrip.jsx');
  assert.match(calendar, /userPickedRef/);

  const placement = read('src/components/training/academy/PlacementQuizModal.jsx');
  assert.match(placement, /needsSignIn/);
  assert.match(placement, /\/auth\/login\?redirect=\/hub\/poker-academy/);

  const chipLab = read('src/components/training/academy/labs/ChipStackSpeedLab.jsx');
  assert.match(chipLab, /if \(isRevealed\) return undefined/);

  // 5. Phase 3 adaptive daily mission & exam missed-only review filter
  const academyIndex = read('pages/hub/training/academy/index.js');
  assert.match(academyIndex, /AcademyDailyMissionBar/);
  const examPage = read('pages/hub/training/academy/exam/[examId].js');
  assert.match(examPage, /Missed Only/);
});

test('Phase 4-5 Server Authority: shuffling, rapid course test-out, leak radar, lab mastery, Days 31-60 roadmap, SQL audit & OG diploma', () => {
  // 1. Shuffling preserves every questionId, optionId, and correctOptionId while varying order across seeds
  const c11 = getAssessmentQuestions('course_quiz', 'course-1-1');
  const shufA = shuffleAssessmentForAttempt(c11, 'seed-alpha');
  const shufB = shuffleAssessmentForAttempt(c11, 'seed-beta');
  assert.equal(shufA.length, c11.length);
  assert.deepEqual(new Set(shufA.map((q) => q.id)), new Set(c11.map((q) => q.id)));
  assert.notDeepEqual(shufA.map((q) => q.id), shufB.map((q) => q.id), 'distinct seeds must vary question order');
  for (const q of shufA) {
    const orig = c11.find((o) => o.id === q.id);
    assert.equal(q.correctOptionId, orig.correctOptionId);
    assert.deepEqual(new Set(q.options.map((o) => o.id)), new Set(orig.options.map((o) => o.id)));
  }

  // 2. Rapid Course Test-Out selects 5 unique questions. A test-out skips the
  // course's lessons, so since 2026-12-09 it asks for 90%, above the quiz's 80%.
  assert.equal(passThresholdFor('course_testout'), 90);
  assert.equal(passThresholdFor('course_quiz'), 80);
  const testoutQs = selectCourseTestoutQuestions(c11, 'testout-seed');
  assert.equal(testoutQs.length, 5);
  assert.equal(new Set(testoutQs.map((q) => q.id)).size, 5);
  const testoutGrade = gradeAssessment({
    assessmentType: 'course_testout',
    targetId: 'course-1-1',
    questions: testoutQs,
    submittedAnswers: testoutQs.map((q, idx) => ({
      questionId: q.id,
      selectedOptionId: idx < 4 ? q.correctOptionId : q.options.find((o) => o.id !== q.correctOptionId).id,
    })),
  });
  assert.equal(testoutGrade.scorePct, 80);
  assert.equal(testoutGrade.passed, false, '80% passes a course quiz but not a test-out');
  const nineOfTen = gradeAssessment({ assessmentType: 'course_testout', targetId: 'course-1-1', questions: c11,
    submittedAnswers: c11.map((q, idx) => ({ questionId: q.id,
      selectedOptionId: idx < 9 ? q.correctOptionId : q.options.find((o) => o.id !== q.correctOptionId).id })) });
  assert.equal(nineOfTen.scorePct, 90);
  assert.equal(nineOfTen.passed, true);

  // 3. Beginner Leak Radar ranks top 3 weakest concepts with valid remedial links
  const leaks = computeBeginnerLeakRadar({
    reviewQueueRows: [
      { concept_tag: 'one_chip_rule', review_lesson_id: 'lesson-2-2-1', miss_count: 4, mastered_at: null },
      { concept_tag: 'kicker_tiebreaker', review_lesson_id: 'lesson-1-2-4', miss_count: 2, mastered_at: null },
      { concept_tag: 'pot_odds_math', review_lesson_id: 'lesson-3-4-2', miss_count: 3, mastered_at: null },
      { concept_tag: 'mastered_topic', review_lesson_id: 'lesson-1-1-1', miss_count: 9, mastered_at: '2026-12-01T00:00:00Z' },
    ],
  });
  assert.equal(leaks.length, 3);
  assert.equal(leaks[0].conceptTag, 'one_chip_rule');
  assert.equal(leaks[1].conceptTag, 'pot_odds_math');
  assert.equal(leaks[2].conceptTag, 'kicker_tiebreaker');
  for (const leak of leaks) {
    assert.match(leak.courseHref, /^\/hub\/training\/academy\/phase-\d\/course-\d-\d/);
    assert.match(leak.labHref, /^\/hub\/training\/academy\/phase-\d\/course-\d-\d\?tab=lab$/);
  }

  // 4. Lab summary & Felt Lab Tier 1-5 mastery + Felt Lab Champion badge (0 extra Diamonds)
  const labSummary = summarizeAcademyLabRuns([
    { lab_id: 'felt-lab', tier: 1, total_count: 10, correct_count: 9, accuracy_pct: 90, best_streak: 5 },
    { lab_id: 'felt-lab', tier: 5, total_count: 10, correct_count: 8, accuracy_pct: 80, best_streak: 4 },
    { lab_id: 'chip-stack-speed', tier: null, total_count: 12, correct_count: 11, accuracy_pct: 92, best_streak: 7 },
  ]);
  assert.deepEqual(labSummary.feltLabTiersCleared, [1, 5]);
  assert.equal(labSummary.feltLabChampion, true);
  assert.equal(labSummary.bestByLab['chip-stack-speed']?.bestStreak, 7);

  const labRunApi = read('pages/api/training/academy/lab-run.js');
  assert.match(labRunApi, /felt-lab-champion/);
  assert.match(labRunApi, /diamonds_awarded:\s*0/);

  // 5. Days 31-60 Post-Graduation Roadmap covers all 4 tracks with verified TRAINING_LIBRARY game IDs
  const libIds = new Set(TRAINING_LIBRARY.map((g) => g.id));
  for (const track of ['live_cash', 'home_game', 'online_cash', 'mtt']) {
    const roadmap = buildDays31To60Roadmap(track);
    assert.equal(roadmap.weeks.length, 4, `${track} roadmap must have 4 weeks`);
    for (const wk of roadmap.weeks) {
      assert.ok(libIds.has(wk.gameId), `invalid Days 31-60 gameId ${wk.gameId} in ${track}`);
    }
  }

  // 6. Phase 4 SQL migration passes explicit table access audit and declares academy_lab_runs RLS + course_testout
  const phase4Sql = read('supabase/migrations/20261202030000_training_poker_academy_phase4_telemetry.sql');
  const p4Issues = auditMigration(phase4Sql);
  assert.deepEqual(p4Issues, [], `Phase 4 explicit table access issues: ${JSON.stringify(p4Issues)}`);
  assert.match(phase4Sql, /academy_lab_runs/);
  assert.match(phase4Sql, /course_testout/);

  // 7. Dynamic @vercel/og Diploma route & verify/[code] wiring
  const ogDiploma = read('pages/api/og/academy-certificate.js');
  assert.match(ogDiploma, /ImageResponse/);
  assert.match(ogDiploma, /runtime:\s*'edge'/);
  const verifyPage = read('pages/hub/training/academy/verify/[code].js');
  assert.match(verifyPage, /\/api\/og\/academy-certificate/);
});

test('Phase 4-5 UI, Visual Sandboxes, Endless Procedural Labs, Multiway, Verbal Rehearsal, Offline Cache & Ecosystem Wiring', () => {
  const inlineWidgets = read('src/components/training/academy/AcademyInlineWidgets.jsx');
  assert.match(inlineWidgets, /SvgOvalPokerTable/);
  assert.match(inlineWidgets, /InlinePotOddsSandbox/);
  assert.match(inlineWidgets, /InlineMatchupVisualizer/);
  assert.match(inlineWidgets, /InlineVarianceSimulator/);
  assert.match(inlineWidgets, /computeMatchupMathInsights/);

  const lessonCanvas = (read('src/components/training/academy/LessonCanvas.jsx') + '\n' + read('src/components/training/academy/LessonReaderTools.jsx'));
  assert.match(lessonCanvas, /SvgOvalPokerTable/);
  assert.match(lessonCanvas, /sp_academy_bookmarks_v1/);
  assert.match(lessonCanvas, /sp_academy_reading_comfort_v1/);

  const cheatSheet = read('src/components/training/academy/CheatSheetDrawer.jsx');
  assert.match(cheatSheet, /My Saved Notes/);
  assert.match(cheatSheet, /Live Break Companion/);
  assert.match(cheatSheet, /Host A Home Game/);
  assert.match(cheatSheet, /@media print/);
  assert.match(cheatSheet, /\/tools\/home-game-director/);

  const certCard = read('src/components/training/academy/GraduationCertificateCard.jsx');
  assert.match(certCard, /@media print/);
  assert.match(certCard, /Print Diploma/);

  assert.match(read('src/components/training/academy/labs/ShowdownJudgeLab.jsx'), /Endless Live Deck/);
  assert.match(read('src/components/training/academy/labs/PotOddsOutsLab.jsx'), /Endless Procedural Math/);
  assert.match(read('src/components/training/academy/labs/ChipStackSpeedLab.jsx'), /Endless Casino Chip Rush/);
  assert.match(read('src/components/training/academy/labs/FloorRulingLab.jsx'), /Verbal Action Rehearsal/);
  assert.match(read('src/components/training/academy/labs/BoardTextureActionLab.jsx'), /multiway/);
  const feltLab = read('src/components/training/academy/labs/FeltLabPracticeTable.jsx');
  assert.match(feltLab, /\/api\/training\/academy\/lab-run/);
  assert.match(feltLab, /Save To Session Notes/);
  assert.match(feltLab, /\/api\/training\/tool-records/);

  const academyIndex = read('pages/hub/training/academy/index.js');
  assert.match(academyIndex, /BeginnerLeakRadarCard/);
  assert.match(academyIndex, /PostGraduationRoadmapCard/);
  assert.match(academyIndex, /ChallengeFriendDuelCard/);
  assert.match(academyIndex, /offlineCache/);

  const coursePlayer = read('pages/hub/training/academy/[phaseId]/[courseId].js');
  assert.doesNotMatch(coursePlayer, /testout-/);
  assert.match(coursePlayer, /offlineCache/);

  const examPage = read('pages/hub/training/academy/exam/[examId].js');
  assert.match(examPage, /course_testout/);
  assert.match(examPage, /ACADEMY_SEQUENCE_LOCKED/);
  assert.doesNotMatch(examPage, /testedOutLessonIds/);

  const studyPlan = read('pages/hub/training/study-plan.js');
  assert.match(studyPlan, /\/api\/training\/academy\/progress/);
  assert.match(studyPlan, /\/hub\/training\/academy/);

  // Offline cache helpers safely no-op in SSR (no window)
  assert.equal(loadAcademyProgressCache(), null);
  assert.equal(saveAcademyProgressCache({ ok: true }), false);
  assert.deepEqual(getOfflineCompletionQueue(), []);
  assert.deepEqual(queueOfflineLessonCompletion({ lessonId: 'lesson-1-1-1' }), []);
  assert.doesNotThrow(() => clearOfflineCompletionQueue());
  assert.equal(typeof flushOfflineCompletionQueue, 'function');
});

test('Phase 6 Final Completion & Forensic Hardening: 10/10 lab-run parity, SSR diploma verify, lazy Felt Lab, 10-Lab Arcade, Curriculum Search & Hub Bridges', () => {
  // 1. ALL 10 interactive labs persist to /api/training/academy/lab-run behind getAccessToken() with zero raw fetch
  const allLabFiles = [
    'src/components/training/academy/labs/ShowdownJudgeLab.jsx',
    'src/components/training/academy/labs/TableFlowSimulatorLab.jsx',
    'src/components/training/academy/labs/PositionRadarLab.jsx',
    'src/components/training/academy/labs/LingoDecoderLab.jsx',
    'src/components/training/academy/labs/FloorRulingLab.jsx',
    'src/components/training/academy/labs/HandMatrixTierLab.jsx',
    'src/components/training/academy/labs/PotOddsOutsLab.jsx',
    'src/components/training/academy/labs/BoardTextureActionLab.jsx',
    'src/components/training/academy/labs/ChipStackSpeedLab.jsx',
    'src/components/training/academy/labs/FeltLabPracticeTable.jsx',
  ];
  const recorder = read('src/components/training/academy/labs/reportAcademyLabRun.js');
  assert.match(recorder, /if \(onComplete\) return onComplete\(run\)/);
  assert.match(recorder, /getAccessToken\(\)[\s\S]*?authedFetch\('\/api\/training\/academy\/lab-run'/);
  for (const rel of [...allLabFiles, 'src/components/training/academy/labs/PloVariantTrapLab.jsx', 'src/components/training/academy/labs/VillainStoryLab.jsx']) {
    const src = read(rel);
    if (rel.endsWith('FeltLabPracticeTable.jsx')) {
      assert.match(src, /getAccessToken/);
      assert.match(src, /authedFetch\('\/api\/training\/academy\/lab-run'/);
    } else {
      assert.match(src, /reportAcademyLabRun\(onComplete,/, rel);
      assert.doesNotMatch(src, /\/api\/training\/academy\/lab-run|onComplete\?\.\(/, rel);
      assert.match(src, /correctCount/);
      assert.match(src, /totalCount/);
    }
  }

  // 2. Remaining 4 labs have Endless / Blitz procedural modes
  assert.match(read('src/components/training/academy/labs/PositionRadarLab.jsx'), /Endless Seat Blitz/);
  assert.match(read('src/components/training/academy/labs/TableFlowSimulatorLab.jsx'), /Endless Action-Order Blitz/);
  assert.match(read('src/components/training/academy/labs/LingoDecoderLab.jsx'), /Endless 120-Term Blitz/);
  assert.match(read('src/components/training/academy/labs/HandMatrixTierLab.jsx'), /Endless 169-Hand Snap Drill/);

  // 3. Public Certificate Verification page uses recipientName (not broken graduateName) + crawler-ready SSR
  const verifyPage = read('pages/hub/training/academy/verify/[code].js');
  assert.match(verifyPage, /export async function getServerSideProps/);
  assert.match(verifyPage, /certificate\?\.recipientName/);
  assert.doesNotMatch(verifyPage, /certificate\?\.graduateName/, 'verify/[code].js must use recipientName matching certificate.js');

  // 4. Dedicated Felt Lab page uses lazy LabDispatcher, Tier 1-5 live mastery strip & Lingo Vault
  const feltLabPage = read('pages/hub/training/academy/felt-lab.js');
  assert.match(feltLabPage, /LabDispatcher/);
  assert.match(feltLabPage, /LingoEncyclopediaModal/);
  assert.match(feltLabPage, /Felt Lab Champion/);

  // 5. 10-Lab Arcade registers every canonical lab ID + Full-Curriculum Search + Study Notes export + Daily Pace
  const arcade = read('src/components/training/academy/AcademyLabArcadeCard.jsx');
  for (const labId of [
    'showdown-judge',
    'table-flow',
    'position-radar',
    'chip-stack-speed',
    'lingo-decoder',
    'floor-ruling',
    'hand-matrix',
    'pot-odds-outs',
    'board-texture',
    'felt-lab',
  ]) {
    assert.match(arcade, new RegExp(`['"]${labId}['"]`), `AcademyLabArcadeCard must list ${labId}`);
  }
  const search = read('src/components/training/academy/AcademyCurriculumSearch.jsx');
  assert.match(search, /ALL_LESSONS/);
  assert.match(search, /ALL_COURSES/);
  assert.match(search, /ACADEMY_LINGO/);

  const cheatSheet = read('src/components/training/academy/CheatSheetDrawer.jsx');
  assert.match(cheatSheet, /Copy All Notes/);
  assert.match(cheatSheet, /Export \.TXT/);

  const academyIndex = read('pages/hub/training/academy/index.js');
  assert.match(academyIndex, /AcademyLabArcadeCard/);
  assert.match(academyIndex, /AcademyCurriculumSearch/);
  assert.match(academyIndex, /sp_academy_daily_pace_v1/);

  // 6. Training Hub Ecosystem Bridges (Progress, Achievements, Study Plan) all guard with getAccessToken()
  for (const rel of [
    'pages/hub/training/progress.js',
    'pages/hub/training/achievements.js',
    'pages/hub/training/study-plan.js',
  ]) {
    const src = read(rel);
    assert.match(src, /\/api\/training\/academy\/progress/, `${rel} must bridge to Academy progress`);
    assert.match(src, /\/hub\/training\/academy/, `${rel} must link to /hub/training/academy`);
    assert.match(src, /getAccessToken/, `${rel} must guard Academy progress fetch behind getAccessToken()`);
  }
});

test('6-Phase Master Elevation: 10 inline sandboxes across Phases 1-5, 10/10 lab hotkeys, Felt Lab street telemetry, Jarvis 10-domain tutor, exam navigator & dynamic modal splitting', () => {
  // 1. Executable Jarvis Beginner Tutor proof across all 5 new Phase 3-5 domains
  assert.match(buildBeginnerAnswer({ question: 'What is the main rule of PLO?', currentPhase: 5 }).reply, /EXACTLY TWO/i);
  assert.match(buildBeginnerAnswer({ question: 'Explain SPR stack to pot ratio', currentPhase: 4 }).reply, /Stack-To-Pot Ratio/i);
  assert.match(buildBeginnerAnswer({ question: 'How should I play multiway limped pots?', currentPhase: 4 }).reply, /Isolation Raise/i);
  assert.match(buildBeginnerAnswer({ question: 'How many buy-ins do I need for variance and tilt?', currentPhase: 5 }).reply, /25-30 buy-ins/i);
  assert.match(buildBeginnerAnswer({ question: 'When should I semi-bluff or c-bet on the flop?', currentPhase: 4 }).reply, /Semi-Bluff/i);

  // 2. Executable computeConceptBreakdown + gradeAssessment integration
  const c11 = getAssessmentQuestions('course_quiz', 'course-1-1');
  const graded = gradeAssessment({
    assessmentType: 'course_quiz',
    targetId: 'course-1-1',
    questions: c11,
    submittedAnswers: c11.map((q, idx) => ({
      questionId: q.id,
      selectedOptionId: idx < 8 ? q.correctOptionId : q.options.find((o) => o.id !== q.correctOptionId).id,
    })),
  });
  assert.ok(Array.isArray(graded.conceptBreakdown) && graded.conceptBreakdown.length > 0);
  const sampleBreakdown = computeConceptBreakdown(graded.results);
  assert.equal(sampleBreakdown.length, graded.conceptBreakdown.length);
  assert.ok(sampleBreakdown[0].accuracyPct <= sampleBreakdown[sampleBreakdown.length - 1].accuracyPct, 'conceptBreakdown must sort weakest-first');

  // 3. All 10 contextual inline sandboxes exist in AcademyInlineWidgets and are wired into LessonCanvas across Phases 1-5
  const widgets = read('src/components/training/academy/AcademyInlineWidgets.jsx');
  const canvas = (read('src/components/training/academy/LessonCanvas.jsx') + '\n' + read('src/components/training/academy/LessonReaderTools.jsx'));
  for (const name of [
    'SvgOvalPokerTable',
    'InlineHandRankingsExplorer',
    'InlineBetSizingSimulator',
    'InlineVerbalActionSimulator',
    'InlineFirstCasinoWalkthrough',
    'InlineMatchupVisualizer',
    'InlinePotOddsSandbox',
    'InlineBoardTextureClassifier',
    'InlineExploitAndPloWidget',
    'InlineVarianceSimulator',
  ]) {
    assert.match(widgets, new RegExp(`export function ${name}`), `missing ${name} export`);
    assert.match(canvas, new RegExp(name), `LessonCanvas must wire ${name}`);
  }

  // 4. All 10 interactive labs support keyboard shortcuts + Felt Lab Street-by-Street scorecard
  const allLabFiles = [
    'src/components/training/academy/labs/ShowdownJudgeLab.jsx',
    'src/components/training/academy/labs/TableFlowSimulatorLab.jsx',
    'src/components/training/academy/labs/PositionRadarLab.jsx',
    'src/components/training/academy/labs/LingoDecoderLab.jsx',
    'src/components/training/academy/labs/FloorRulingLab.jsx',
    'src/components/training/academy/labs/HandMatrixTierLab.jsx',
    'src/components/training/academy/labs/PotOddsOutsLab.jsx',
    'src/components/training/academy/labs/BoardTextureActionLab.jsx',
    'src/components/training/academy/labs/ChipStackSpeedLab.jsx',
    'src/components/training/academy/labs/FeltLabPracticeTable.jsx',
  ];
  for (const rel of allLabFiles) {
    assert.match(read(rel), /keydown/, `${rel} must support keyboard ergonomics`);
  }
  const feltLab = read('src/components/training/academy/labs/FeltLabPracticeTable.jsx');
  assert.match(feltLab, /Preflop/);
  assert.match(feltLab, /River/);

  // 5. Exam Runner, Placement Quiz, Mistake Vault, AcademyHubBanner & dynamic modal code-splitting
  const examSrc = read('pages/hub/training/academy/exam/[examId].js');
  assert.match(examSrc, /flaggedIds/);
  assert.match(examSrc, /conceptBreakdown/);
  const placementSrc = read('src/components/training/academy/PlacementQuizModal.jsx');
  assert.match(placementSrc, /getAccessToken/);
  assert.match(placementSrc, /Diagnostic Breakdown|Study Recommended/);
  const warmupSrc = read('src/components/training/academy/MistakeVaultWarmup.jsx');
  assert.match(warmupSrc, /dueReviews/);
  assert.match(warmupSrc, /Box 1|leitner_box/);
  const bannerSrc = read('src/components/training/academy/AcademyHubBanner.jsx');
  assert.match(bannerSrc, /href="\/hub\/poker-academy"/);
  assert.match(bannerSrc, /getAccessToken/);
  assert.match(read('pages/hub/training/academy/index.js'), /next\/dynamic/);
  assert.match(read('pages/hub/training/academy/[phaseId]/[courseId].js'), /next\/dynamic/);
  assert.match(read('pages/hub/training/academy/felt-lab.js'), /next\/dynamic/);
});

test('Phase 7 Mastery & Public Discovery: 5 SEO funnels, 13 inline sandboxes, audio speed, reflection notes, Live Readiness, 3-step daily loop & 10-topic Jarvis', () => {
  // 1. Public SEO discovery banner is 100% static/pure (zero auth fetch) and wired on all 5 beginner SEO pages
  const pubBanner = read('src/components/training/academy/AcademyPublicEntryBanner.jsx');
  assert.doesNotMatch(pubBanner, /authedFetch|\bfetch\s*\(|useEffect/, 'AcademyPublicEntryBanner must remain 100% pure/static');
  for (const rel of [
    'pages/learn/index.js',
    'pages/learn/poker-hand-rankings.js',
    'pages/learn/poker-math.js',
    'pages/rules/index.js',
    'pages/glossary/index.js',
  ]) {
    const src = read(rel);
    assert.match(src, /AcademyPublicEntryBanner/, `${rel} must embed AcademyPublicEntryBanner`);
    assert.match(src, /\/hub\/training\/academy/, `${rel} must link directly into /hub/training/academy`);
  }

  // 2. All 3 new inline sandboxes (13 total) exported & wired in LessonCanvas + audio speed + reflection notes
  const widgets = read('src/components/training/academy/AcademyInlineWidgets.jsx');
  const canvas = (read('src/components/training/academy/LessonCanvas.jsx') + '\n' + read('src/components/training/academy/LessonReaderTools.jsx'));
  for (const name of [
    'InlinePositionRangeHeatStrip',
    'InlineTurnRiverDecisionTree',
    'InlineTiltResetTimer',
  ]) {
    assert.match(widgets, new RegExp(`export function ${name}`), `missing ${name} export`);
    assert.match(canvas, new RegExp(name), `LessonCanvas must wire ${name}`);
  }
  // Narration speeds run 0.75x to 1.5x, shared with the recorded page voice.
  assert.match(canvas, /\{ rate: 0\.75, label: '0\.75x' \}/);
  assert.match(canvas, /\{ rate: 1\.5, label: '1\.5x' \}/);
  assert.match(canvas, /1\.25/);
  assert.match(canvas, /sp_academy_lesson_notes_v1/);

  // 3. CheatSheetDrawer syncs personal lesson notes into My Saved Notes & Export
  const cheatSheet = read('src/components/training/academy/CheatSheetDrawer.jsx');
  assert.match(cheatSheet, /sp_academy_lesson_notes_v1/);
  assert.match(cheatSheet, /My Personal Lesson Notes/);

  // 4. Live Table Readiness & Session Budget Planner + 3-Step Daily Loop + 10-Topic Jarvis
  const readiness = read('src/components/training/academy/AcademyLiveReadinessCard.jsx');
  assert.match(readiness, /Play-Credit Educational Bankroll Math/);
  assert.match(readiness, /Home Game Ready/);
  assert.match(readiness, /Zero-To-Hero Graduate Ready/);

  const dailyBar = read('src/components/training/academy/AcademyDailyMissionBar.jsx');
  assert.match(dailyBar, /Daily Loop Progress/);
  assert.match(dailyBar, /#mistake-vault/);

  const tutorUi = read('src/components/training/academy/JarvisBeginnerTutor.jsx');
  assert.match(tutorUi, /10 Quick Topics/);
  assert.match(tutorUi, /Clear Chat/);

  const academyIndex = read('pages/hub/training/academy/index.js');
  assert.match(academyIndex, /AcademyLiveReadinessCard/);
  assert.match(academyIndex, /id="mistake-vault"/);
});

test('Phase 8 Grand Finale: 20/20 code-split sandboxes, cloud notes sync, inline lingo, active-recall cheat sheet, side-pot splitter, spoken lingo, Felt Lab inspector, hero hook, FAQ schema, sitemaps, llms.txt & smoke CLI', async () => {
  // 1. 4 final course sandboxes exported & dynamically split inside LessonCanvas (20/20 courses covered)
  const finalWidgets = read('src/components/training/academy/AcademyPhaseFinalWidgets.jsx');
  const canvas = (read('src/components/training/academy/LessonCanvas.jsx') + '\n' + read('src/components/training/academy/LessonReaderTools.jsx'));
  assert.match(canvas, /next\/dynamic/, 'LessonCanvas must code-split heavy inline sandboxes via next/dynamic');
  for (const name of [
    'InlineDeckAndChipsExplorer',
    'InlineTableTalkTranslator',
    'InlineEtiquetteMeter',
    'InlineFacingRaiseMatrix',
  ]) {
    assert.match(finalWidgets, new RegExp(`export function ${name}`), `missing ${name} export`);
    assert.match(canvas, new RegExp(name), `LessonCanvas must wire ${name}`);
  }
  // Sandboxes are chosen per lesson topic (lessonPracticeTools.mjs), so the
  // wiring is checked on the canvas condition and on the course that teaches it.
  for (const [courseId, tool, name] of [
    ['course-1-1', 'deck-and-chips', 'InlineDeckAndChipsExplorer'],
    ['course-2-1', 'table-talk', 'InlineTableTalkTranslator'],
    ['course-2-3', 'etiquette', 'InlineEtiquetteMeter'],
    ['course-3-3', 'facing-raise', 'InlineFacingRaiseMatrix'],
  ]) {
    assert.match(canvas, new RegExp(`practiceTools\\.has\\('${tool}'\\) && \\([\\s\\S]*?<${name}`), `LessonCanvas must wire ${name}`);
    assert.ok(ALL_LESSONS.some((l) => l.courseId === courseId && practiceToolsForLesson(l.id).has(tool)), `LessonCanvas must wire sandbox for ${courseId}`);
  }
  assert.match(canvas, /hydrateAcademyStudyNotes/);
  assert.match(canvas, /persistAcademyStudyNotes/);

  // 2. Executable Cross-Device Cloud Sync unit assertions
  const merged = mergeStudyItems(
    [{ id: 'a', text: 'older', savedAt: 100 }, { id: 'b', text: 'local', savedAt: 300 }],
    [{ id: 'a', text: 'newer', savedAt: 200 }, { id: 'c', text: 'remote', savedAt: 150 }]
  );
  assert.deepEqual(merged.map((m) => [m.id, m.text]), [['b', 'local'], ['a', 'newer'], ['c', 'remote']]);
  const ssrHydrate = await hydrateAcademyStudyNotes();
  assert.equal(ssrHydrate.synced, false);
  assert.equal(await persistAcademyStudyNotes({ bookmarks: [], notes: [] }), false);

  // 3. The reader reflows to one column and keeps an in-flow completion action.
  const coursePlayer = read('pages/hub/training/academy/[phaseId]/[courseId].js');
  assert.match(coursePlayer, /shieldConsumed/);
  assert.match(coursePlayer, /Streak Shield Activated/);
  assert.match(coursePlayer, /coursePct === 100/);
  const readerCss = read('src/components/training/academy/AcademyLesson.module.css');
  assert.match(readerCss, /@media\s*\(max-width:[^)]+\)[^{]*\{\s*\.workspace\s*\{[^}]*grid-template-columns:minmax\(0,1fr\)/);
  assert.match(coursePlayer, /onSave: markLessonComplete/);

  // 4. Cheat Sheet active-recall quiz mode, 3-player side-pot splitter & cloud sync + Spoken Lingo Vault
  const cheatSheet = read('src/components/training/academy/CheatSheetDrawer.jsx');
  assert.match(cheatSheet, /Quiz Yourself/);
  assert.match(cheatSheet, /Side Pot 1/);
  assert.match(cheatSheet, /Uncalled Chips Returned/);
  assert.match(cheatSheet, /hydrateAcademyStudyNotes/);
  const lingoModal = read('src/components/training/academy/LingoEncyclopediaModal.jsx');
  // Terms play the recorded voice; phraseVoice.mjs speaks one with no recording.
  assert.match(lingoModal, /playPhrase\(/);
  assert.match(read('src/lib/academy/phraseVoice.mjs'), /speechSynthesis/);
  assert.match(lingoModal, /Pronounce/);

  // 5. Felt Lab Villain Archetype Inspector & Practice Replay
  const feltLab = read('src/components/training/academy/labs/FeltLabPracticeTable.jsx');
  assert.match(feltLab, /Scout Opponent/);
  assert.match(feltLab, /Replay This Hand/);
  assert.match(feltLab, /Practice Replay/);

  // 6. Command Center Hero Hook, FAQ Schema, Attempt History, Course Status Badges & Wall Tracker
  const academyIndex = read('pages/hub/training/academy/index.js');
  assert.match(academyIndex, /ACADEMY_FAQ_SCHEMA/);
  assert.match(academyIndex, /FAQPage/);
  assert.match(academyIndex, /AcademyHeroInstantHook/);
  assert.match(academyIndex, /AcademyAttemptHistoryCard/);
  assert.match(academyIndex, /Print 30-Day Wall Tracker/);
  assert.match(academyIndex, /prefers-reduced-motion/);
  assert.match(academyIndex, /:focus-visible/);

  // 7. Milestone OG cards, Progress recentAttempts, XML Sitemaps, llms.txt, Live Smoke CLI & Playwright E2E
  assert.match(read('pages/api/og/academy-certificate.js'), /felt-lab-champion/);
  assert.match(read('pages/api/training/academy/progress.js'), /recentAttempts/);
  assert.match(read('src/lib/seo/sitemapBuilders.mjs'), /\/hub\/training\/academy/);
  assert.match(read('public/llms.txt'), /\/hub\/training\/academy/);
  assert.ok(fs.existsSync(path.join(ROOT, 'scripts/ci/academy-live-smoke.mjs')));
  if (fs.existsSync(path.join(ROOT, 'playwright.config.ts')) && fs.existsSync(path.join(ROOT, 'e2e/mobile-budget.spec.ts'))) {
    assert.ok(fs.existsSync(path.join(ROOT, 'e2e/training-poker-academy.spec.ts')));
  }
});

test('Phase 9 Ultimate Elevation: per-phase SSR split, 4-color deck, card pills, showdown solver, daily hand, casino walkthrough, deep-link duels, viral verify, multi-turn Jarvis, Felt Lab audio/HUD & error boundaries', async () => {
  // 1. Deterministic Showdown Evaluator (kicker win + split pot + counterfeited two pair)
  const { resolveShowdown } = await import(
    pathToFileURL(path.join(ROOT, 'src/lib/academy/showdownEvaluator.js')).href
  );
  const kickerBattle = resolveShowdown(['As', '7s'], ['Ad', '6d'], ['Ac', 'Kh', 'Kd', '8c', '2s']);
  assert.equal(kickerBattle.winner, 'split', 'Board plays Aces & Kings with 8 kicker -> chopped pot');
  const kickerWin = resolveShowdown(['Ah', 'Kd'], ['As', 'Js'], ['Ac', '8d', '8s', '4c', '2h']);
  assert.equal(kickerWin.winner, 'A', 'Hero King kicker beats Villain Jack kicker on A-8-8-4-2');
  const dupGuard = resolveShowdown(['Ah', 'Kd'], ['Ah', 'Js'], ['Ac', '8d', '8s', '4c', '2h']);
  assert.ok(dupGuard.error, 'Duplicate card must return validation error');

  // 2. Academy Prefs, 30-Day ICS Study Reminder & Coaching Dossier builders
  const { buildStudyScheduleIcs, buildCoachingDossierMarkdown, getSuitPalette } = await import(
    pathToFileURL(path.join(ROOT, 'src/lib/academy/academyPrefs.js')).href
  );
  const ics = buildStudyScheduleIcs({ hour: 20, minute: 0, durationMinutes: 15, days: 30 });
  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.match(ics, /RRULE:FREQ=DAILY;COUNT=30/);
  assert.match(ics, /https:\/\/smarter\.poker\/hub\/training\/academy/);
  const dossier = buildCoachingDossierMarkdown({
    progress: { overallMasteryPct: 45, completedLessons: ['lesson-1-1-1'], streakDays: 5, currentDay: 8, pillarScores: { rules: 80, math: 60 } },
    bookmarks: [{ id: 'lesson-1-1-1', lessonTitle: 'Deck Basics' }],
    notes: [{ id: 'lesson-1-1-1', text: 'Count outs cleanly' }],
    recommendedDrills: [{ id: 'cash-001', name: 'Preflop Open' }],
  });
  assert.match(dossier, /Personal Coaching Dossier/);
  assert.match(dossier, /Reading Completion: 45%/);
  assert.match(dossier, /First Official Submissions: Not Yet Assessed/);
  assert.equal(getSuitPalette('d', true, false).fg, '#38BDF8', '4-color diamonds must be cyan-blue');
  assert.equal(getSuitPalette('c', true, false).fg, '#4ADE80', '4-color clubs must be green');

  // 3. Per-Phase Dynamic Lesson Loader & zero static lessonsIndex / lingo bundle bloat
  const { loadCourseLessonMap } = await import(
    pathToFileURL(path.join(ROOT, 'src/content/academy/phases/loadPhaseLessons.js')).href
  );
  const c11 = await loadCourseLessonMap('phase-1', ['lesson-1-1-1', 'lesson-1-1-2']);
  assert.equal(Object.keys(c11).length, 2);

  const coursePlayer = read('pages/hub/training/academy/[phaseId]/[courseId].js');
  assert.ok(!coursePlayer.includes("from '../../../../../src/content/academy/lessonsIndex'"), 'Course player must NOT statically bundle all 460KB lessonsIndex');
  assert.match(coursePlayer, /export async function getServerSideProps/);
  assert.match(coursePlayer, /LearningResource/);
  assert.match(coursePlayer, /BreadcrumbList/);
  assert.match(coursePlayer, /saveLastVisited/);
  assert.match(coursePlayer, /recordGuestLessonPreview/);
  assert.match(coursePlayer, /AcademyWidgetErrorBoundary/);

  const lessonCanvas = (read('src/components/training/academy/LessonCanvas.jsx') + '\n' + read('src/components/training/academy/LessonReaderTools.jsx'));
  assert.ok(!/import\s+[^;]*from\s+['"][^'"]*content\/academy\/lingo['"]/.test(lessonCanvas), 'LessonCanvas must lazy-load lingo.js instead of static import');
  assert.match(lessonCanvas, /useAcademyPrefs/);
  assert.match(lessonCanvas, /getLessonFontScale/);
  assert.doesNotMatch(lessonCanvas, /\/hub\/bankroll-manager/);
  assert.doesNotMatch(lessonCanvas, /\/hub\/poker-near-me\/lobby/);

  // 4. Felt Lab audio cues, Training Wheels pot-odds helper, Personal Assistant export & Club Arena CTA
  const feltLab = read('src/components/training/academy/labs/FeltLabPracticeTable.jsx');
  assert.match(feltLab, /trainingSounds/);
  assert.match(feltLab, /Training Wheels/);
  assert.match(feltLab, /\/hub\/personal-assistant\/review/);
  assert.match(feltLab, /\/hub\/club-arena/);
  assert.match(feltLab, /recordGuestFeltLabHand/);

  // 5. Multi-Turn Jarvis Tutor + Exam "Ask Jarvis Why I Missed This" + full keyboard shortcuts
  const jarvis = read('src/components/training/academy/JarvisBeginnerTutor.jsx');
  assert.match(jarvis, /Show Me An Example Hand/);
  assert.match(jarvis, /Quiz Me On This/);
  assert.match(jarvis, /Explain In 1 Sentence/);
  const examPage = read('pages/hub/training/academy/exam/[examId].js');
  assert.match(examPage, /Ask Jarvis Why I Missed This/);
  assert.match(examPage, /AcademyWidgetErrorBoundary/);

  // 6. Cheat Sheet Showdown Resolver, Pocket Print Card (safe-area safe) & Home Games bridge + Lingo Flashcards + Viral Verify page
  const cheatSheet = read('src/components/training/academy/CheatSheetDrawer.jsx');
  assert.match(cheatSheet, /resolveShowdown/);
  assert.match(cheatSheet, /Print Pocket Cheat Card/);
  assert.match(cheatSheet, /sp-pocket-card-print-only/);
  assert.match(cheatSheet, /\/hub\/home-games/);
  const lingoModal = read('src/components/training/academy/LingoEncyclopediaModal.jsx');
  assert.match(lingoModal, /Flashcard Drill/);
  assert.match(lingoModal, /Got It!/);
  const verifyPage = read('pages/hub/training/academy/verify/[code].js');
  assert.match(verifyPage, /linkedin\.com\/profile\/add/);
  assert.match(verifyPage, /twitter\.com\/intent\/tweet/);
  assert.match(verifyPage, /Scannable Verification QR Code|api\.qrserver\.com/);
  assert.match(verifyPage, /\/hub\/club-arena/);

  // 7. Daily Hand, First Night Casino Walkthrough, ?duel= Deep Links, Course OG, Sitemaps & Command Center integration
  const dailyHand = read('src/components/training/academy/AcademyDailyHandCard.jsx');
  assert.match(dailyHand, /Daily Academy Hand Of The Day/i);
  assert.match(dailyHand, /Copy Shareable Result Grid/i);
  const walkthrough = read('src/components/training/academy/FirstNightCasinoWalkthrough.jsx');
  assert.match(walkthrough, /\/hub\/poker-near-me\/lobby/);
  assert.match(walkthrough, /Live Room Ready/i);
  const duelCard = read('src/components/training/academy/ChallengeFriendDuelCard.jsx');
  assert.match(duelCard, /encodeDuelPayload/);
  assert.match(duelCard, /decodeDuelPayload/);
  assert.match(read('pages/api/og/academy-certificate.js'), /course/);
  assert.match(read('src/lib/seo/sitemapBuilders.mjs'), /ALL_COURSES/);

  const academyIndex = read('pages/hub/training/academy/index.js');
  assert.match(academyIndex, /AcademyDailyHandCard/);
  assert.match(academyIndex, /FirstNightCasinoWalkthrough/);
  assert.match(academyIndex, /AcademyWidgetErrorBoundary/);
  assert.match(academyIndex, /Start 5-Min Smart Session/);
  assert.match(academyIndex, /Add 30-Day Calendar Reminder \(ICS\)/);
  assert.match(academyIndex, /Coaching Dossier/);
  assert.match(academyIndex, /syncGuestProgressToAccount/);
  assert.match(academyIndex, /inboundDuelCode/);

  // 8. Academy modals render via createPortal above UniversalHeader (z-index 10050)
  for (const modalFile of [
    'src/components/training/academy/CheatSheetDrawer.jsx',
    'src/components/training/academy/LingoEncyclopediaModal.jsx',
    'src/components/training/academy/PlacementQuizModal.jsx',
  ]) {
    const src = read(modalFile);
    assert.match(src, /createPortal/, `${modalFile} must portal to document.body above UniversalHeader`);
    const zMatch = src.match(/zIndex:\s*(\d+)/);
    assert.ok(zMatch && Number(zMatch[1]) > 10050, `${modalFile} zIndex must exceed UniversalHeader (10050)`);
  }
});

test('Forensic Hardening #1: 100% lingo slug resolution across all 100 lessons, labId propagation & FIVE_PILLARS parity', async () => {
  const { ALL_LESSONS, FIVE_PILLARS } = await import(
    pathToFileURL(path.join(ROOT, 'src/content/academy/curriculum.js')).href
  );
  const { ACADEMY_LINGO, getLingoBySlug } = await import(
    pathToFileURL(path.join(ROOT, 'src/content/academy/lingo.js')).href
  );
  const { buildCoachingDossierMarkdown } = await import(
    pathToFileURL(path.join(ROOT, 'src/lib/academy/academyPrefs.js')).href
  );
  // 1. Every single lingoSlug across all 100 lessons must resolve in getLingoBySlug
  let totalSlugRefs = 0;
  const unresolved = [];
  for (const meta of ALL_LESSONS) {
    assert.ok('labId' in meta, `ALL_LESSONS entry ${meta.id} must carry labId from parent course`);
    const body = ALL_LESSON_CONTENT[meta.id] || getLessonContent(meta.id);
    const slugs = Array.isArray(body?.lingoSlugs) ? body.lingoSlugs : [];
    for (const slug of slugs) {
      totalSlugRefs += 1;
      if (!getLingoBySlug(slug)) {
        unresolved.push(`${meta.id}:${slug}`);
      }
    }
  }
  assert.ok(totalSlugRefs >= 400, `Expected >=400 lesson lingo slug references, got ${totalSlugRefs}`);
  assert.deepEqual(unresolved, [], `Every lesson lingoSlug must resolve in lingo.js (unresolved: ${unresolved.join(', ')})`);
  assert.ok(ACADEMY_LINGO.length >= 140, `Expected >=140 Academy lingo entries, got ${ACADEMY_LINGO.length}`);

  // 2. FIVE_PILLARS real keys used in Coaching Dossier & index.js weakestPillar (never legacy math/preflop/strategy)
  const expectedPillarIds = FIVE_PILLARS.map((p) => p.id);
  assert.deepEqual(expectedPillarIds, ['rules', 'etiquette', 'preflop_math', 'postflop', 'winning_mindset']);
  const dossier = buildCoachingDossierMarkdown({
    progress: {
      overallMasteryPct: 62,
      completedLessons: ['lesson-1-1-1'],
      streakDays: 4,
      currentDay: 11,
      pillarScores: {
        rules: 90,
        etiquette: 85,
        preflop_math: 55,
        postflop: 40,
        winning_mindset: 75,
      },
      beginnerLeakRadar: [
        { courseTitle: 'Pot Odds & Outs', missCount: 3, reviewLessonTitle: 'Rule Of 2 And 4' },
      ],
    },
    bookmarks: [{ id: 'lesson-1-1-1', headline: 'Hand Rankings Ladder', type: 'keyRule' }],
    notes: [{ id: 'lesson-1-1-1', lessonId: 'lesson-1-1-1', headline: 'Deck Basics', text: 'Always check suits' }],
  });
  assert.match(dossier, /90%/);
  assert.match(dossier, /85%/);
  assert.match(dossier, /55%/);
  assert.match(dossier, /40%/);
  assert.match(dossier, /75%/);
  assert.match(dossier, /Rule Of 2 And 4/);
  assert.match(dossier, /3 miss/i);
  assert.match(dossier, /Hand Rankings Ladder/);
  assert.match(dossier, /Always check suits/);

  const academyIndex = read('pages/hub/training/academy/index.js');
  assert.match(academyIndex, /preflop_math/);
  assert.match(academyIndex, /winning_mindset/);
});

test('Forensic Hardening #2: Server engine, Jarvis 3 follow-ups, ICS RFC folding, userId-scoped offlineCache, partial guest sync & API safety', async () => {
  const { buildStudyScheduleIcs, syncGuestProgressToAccount } = await import(
    pathToFileURL(path.join(ROOT, 'src/lib/academy/academyPrefs.js')).href
  );
  const {
    loadAcademyProgressCache,
    saveAcademyProgressCache,
    clearAcademyProgressCache,
  } = await import(
    pathToFileURL(path.join(ROOT, 'src/lib/academy/offlineCache.js')).href
  );
  const { computeBeginnerLeakRadar } = await import(
    pathToFileURL(path.join(ROOT, 'src/lib/academy/academyEngine.server.js')).href
  );

  // 1. Jarvis 3 follow-up directives produce distinct specialized responses with zero em/en dashes
  const exHand = buildBeginnerAnswer({ question: 'Show me an example hand for: pot odds and flush draws', currentPhase: 3 });
  const quizMe = buildBeginnerAnswer({ question: 'Quiz me on this concept: pot odds and flush draws', currentPhase: 3 });
  const oneSent = buildBeginnerAnswer({ question: 'Explain in 1 sentence: pot odds and flush draws', currentPhase: 3 });
  assert.notEqual(exHand.reply, quizMe.reply, 'Example Hand and Quiz Me follow-ups must produce distinct answers');
  assert.notEqual(exHand.reply, oneSent.reply, 'Example Hand and 1-Sentence follow-ups must produce distinct answers');
  assert.notEqual(quizMe.reply, oneSent.reply, 'Quiz Me and 1-Sentence follow-ups must produce distinct answers');
  assert.doesNotMatch(exHand.reply, /[—–]/, 'Jarvis example-hand reply must not contain em/en dashes');
  assert.doesNotMatch(quizMe.reply, /[—–]/, 'Jarvis quiz-me reply must not contain em/en dashes');
  assert.doesNotMatch(oneSent.reply, /[—–]/, 'Jarvis 1-sentence reply must not contain em/en dashes');

  // 2. computeBeginnerLeakRadar deduplicates repeated course misses and never points to locked phase-5/course-5-4?tab=lab
  const leaks = computeBeginnerLeakRadar({
    reviewQueueRows: [
      { question_id: 'q1', concept_tag: 'deck_basics', review_lesson_id: 'lesson-1-1-1', miss_count: 3, mastered_at: null },
    ],
    attempts: [
      { target_id: 'course-1-1', passed: false, score_pct: 50, assessment_type: 'course_quiz' },
      { target_id: 'course-1-1', passed: false, score_pct: 55, assessment_type: 'course_quiz' },
    ],
  });
  assert.ok(leaks.length >= 1, 'computeBeginnerLeakRadar must produce at least 1 leak entry');
  const c11ReviewLeaks = leaks.filter((l) => l.reviewLessonId === 'lesson-1-1-1');
  assert.equal(c11ReviewLeaks.length, 1, 'computeBeginnerLeakRadar must deduplicate entries for the same course');
  for (const leak of leaks) {
    assert.ok(
      !String(leak.labHref || '').includes('phase-5/course-5-4?tab=lab'),
      'computeBeginnerLeakRadar must never fall back to locked Phase 5 Course 5-4 lab'
    );
  }

  // 3. buildStudyScheduleIcs preserves hour: 0, floors fractional days, handles invalid startDate & folds lines <=75 octets
  const midnightIcs = buildStudyScheduleIcs({ hour: 0, minute: 15, durationMinutes: 20, days: 14.9, startDate: 'not-a-date' });
  assert.match(midnightIcs, /T001500/, 'hour: 0 must stay midnight (T001500), never fallback to 20:00');
  assert.match(midnightIcs, /COUNT=14/, 'fractional days must be floored cleanly');
  assert.ok(midnightIcs.endsWith('\r\n'), 'ICS file must end with CRLF');
  for (const line of midnightIcs.split('\r\n')) {
    assert.ok(Buffer.byteLength(line, 'utf8') <= 75, `RFC 5545 line exceeds 75 octets: ${line}`);
  }

  // 4. offlineCache strictly isolates per userId and discards legacy unscoped payloads
  const store = new Map();
  const prevWindow = globalThis.window;
  globalThis.window = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
  };
  try {
    saveAcademyProgressCache({ overallMasteryPct: 80 }, 'user-A');
    assert.equal(loadAcademyProgressCache('user-A')?.overallMasteryPct, 80);
    assert.equal(loadAcademyProgressCache('user-B'), null, 'User B must never read User A cached progress');
    assert.equal(loadAcademyProgressCache(null), null, 'Signed-out guest must never read cached user progress');
    clearAcademyProgressCache();
    assert.equal(loadAcademyProgressCache('user-A'), null, 'clearAcademyProgressCache must wipe stored snapshot');

    // 5. syncGuestProgressToAccount keeps unsynced lessons on HTTP failure
    store.set('sp_academy_guest_progress_v1', JSON.stringify({
      previewedLessons: ['lesson-1-1-1', 'lesson-1-1-2'],
      previewProofs: { 'lesson-1-1-1': 'first-proof', 'lesson-1-1-2': 'second-proof' },
      feltLabHandsPlayed: 1,
      heroHookCompleted: true,
    }));
    const syncRes = await syncGuestProgressToAccount({
      authedFetchFn: async (_url, opts) => {
        const body = JSON.parse(opts.body);
        return { ok: body.lessonId === 'lesson-1-1-1' };
      },
      completedLessons: [],
    });
    assert.equal(syncRes.syncedLessons, 1);
    assert.equal(syncRes.failedLessonsCount, 1);
    const remaining = JSON.parse(store.get('sp_academy_guest_progress_v1') || '{}');
    assert.deepEqual(remaining.previewedLessons, ['lesson-1-1-2'], 'Failed lessons must stay queued for retry');
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }

  // 6. Server API root-cause contract guards
  const ogSrc = read('pages/api/og/academy-certificate.js');
  assert.match(ogSrc, /rawScoreParam !== null/, 'OG certificate must check null/empty score param before Number()');
  assert.match(ogSrc, /Verified Pass/);

  const labRunSrc = read('pages/api/training/academy/lab-run.js');
  assert.match(labRunSrc, /parseIntBound/, 'lab-run must guard numeric inputs with finite bounds (no NaN SQL 500)');
  assert.match(labRunSrc, /16384|16 \* 1024/, 'lab-run must cap metadata size at 16KB');
  assert.match(labRunSrc, /ignoreDuplicates:\s*true/, 'lab-run milestone write must use ignoreDuplicates: true');

  const gradeSrc = read('pages/api/training/academy/grade.js');
  assert.match(gradeSrc, /rpc\('record_academy_pass_milestone'/, 'badge and shield must be awarded atomically');
  const milestoneSql = read('supabase/migrations/20261207222720_academy_atomic_milestone_shield.sql');
  assert.match(milestoneSql, /ON CONFLICT \(user_id, milestone_key\) DO NOTHING/);
  assert.match(gradeSrc, /23505/, 'grade.js must retry certificate_code unique collisions (23505)');
  // Since 2026-12-09 a test-out is graded for the course being read (once per
  // course); its eligibility is decided on the server before any grading.
  assert.match(gradeSrc, /testOutEligibility\(supabase, user\.id/, 'course test-outs are gated on the server before grading');
  assert.match(gradeSrc, /creditTestedOutLessons\(supabase, user\.id, targetId/, 'only a graded test-out pass writes lesson credit');

  const progressSrc = read('pages/api/training/academy/progress.js');
  assert.match(progressSrc, /neq\(['"]assessment_type['"],\s*['"]warmup['"]\)/, 'progress.js must fetch non-warmup attempts separately so warmups never evict exams');

  const tutorSrc = read('pages/api/training/academy/tutor.js');
  assert.match(tutorSrc, /try\s*\{[\s\S]*catch/, 'tutor.js must wrap handler in try/catch');
});

test('Forensic Hardening #3: Pages, ?lesson= non-snap-back, exam/[examId] guards & Personal Assistant prefill handoff', () => {
  // 1. Course player fixes
  const coursePlayer = read('pages/hub/training/academy/[phaseId]/[courseId].js');
  assert.match(coursePlayer, /handleLabComplete/, 'Course player must use dedicated handleLabComplete (not lesson-complete)');
  assert.match(coursePlayer, /\/api\/training\/academy\/lab-run/, 'Course player lab completion must persist via /api/training/academy/lab-run');
  assert.match(coursePlayer, /Interactive Lab Preview Mode/, 'Course player must allow locked-phase ?tab=lab preview');
  assert.match(coursePlayer, /syncGuestProgressToAccount/, 'Course player must sync guest progress on sign-in');
  assert.match(coursePlayer, /clearAcademyProgressCache/, 'Course player must clear progress cache on sign-out');

  // 2. Exam runner fixes
  const examSrc = read('pages/hub/training/academy/exam/[examId].js');
  assert.match(examSrc, /queryMode|mode === ['"]testout['"]/, 'Exam runner must support ?mode=testout query param');
  assert.doesNotMatch(examSrc, /addEventListener\(['"]keydown/, 'Assessment navigation leaves native keyboard interactions intact');
  assert.match(examSrc, /!resolved/, 'Exam runner must handle invalid examId cleanly instead of spinning forever');

  // 3. Command center fixes
  const academyIndex = read('pages/hub/training/academy/index.js');
  assert.doesNotMatch(academyIndex, /phase-5\/course-5-4\?tab=lab/, 'Academy index must never link Mastery Strip to locked Phase 5 Course 5-4 lab');
  assert.match(academyIndex, /handleCloseDuel/, 'Academy index must clear ?duel=/?challenge= query params on close');
  assert.match(academyIndex, /bestScoresByTarget/, 'Academy index must pass bestScoresByTarget to Attempt History');
  assert.match(academyIndex, /Chapter 5 Quiz/, 'Wall Tracker must include the Chapter 5 Quiz');

  // 4. Verify page fixes
  const verifySrc = read('pages/hub/training/academy/verify/[code].js');
  assert.match(verifySrc, /track=/, 'Verify page diploma URL must include track parameter');

  // 5. Felt Lab -> Personal Assistant Review cross-hub prefill contract (producer + consumer)
  const feltLab = read('src/components/training/academy/labs/FeltLabPracticeTable.jsx');
  const paReview = read('pages/hub/personal-assistant/review.js');
  assert.match(feltLab, /sp_pa_prefill_hand_v1/, 'Felt Lab must write sp_pa_prefill_hand_v1');
  assert.match(paReview, /sp_pa_prefill_hand_v1/, 'Personal Assistant review page must consume sp_pa_prefill_hand_v1');
  assert.match(paReview, /removeItem\(['"]sp_pa_prefill_hand_v1['"]|removeItem\(ACADEMY_PREFILL/, 'Personal Assistant review must clear one-shot sp_pa_prefill_hand_v1 key');
  assert.match(paReview, /Imported From Poker Academy Felt Lab/, 'Personal Assistant review must render imported Felt Lab hand banner');

  // 6. No raw <a href="/hub/training/academy"> links in Training Glossary or Skill Tree
  for (const rel of ['pages/hub/training/glossary.js', 'pages/hub/training/skill-tree.js']) {
    assert.doesNotMatch(read(rel), /<a\s+[^>]*href=['"]\/hub\/training\/academy/, `${rel} must use Next.js <Link> for Academy routes`);
  }
});

test('Forensic Hardening #4: Modal Escape & focus restoration, print CSS, LessonCanvas widget alignment & dashboard cards', () => {
  // 1. All 3 portaled modals have Escape listener, ARIA dialog semantics & focus restoration
  for (const rel of [
    'src/components/training/academy/PlacementQuizModal.jsx',
    'src/components/training/academy/CheatSheetDrawer.jsx',
    'src/components/training/academy/LingoEncyclopediaModal.jsx',
  ]) {
    const src = read(rel);
    assert.match(src, /addEventListener\(['"]keydown['"]/, `${rel} must register window keydown listener for Escape`);
    assert.match(src, /role="dialog"/, `${rel} must declare role="dialog"`);
    assert.match(src, /aria-modal="true"/, `${rel} must declare aria-modal="true"`);
    assert.match(src, /previousFocusRef/, `${rel} must capture and restore trigger focus on close`);
  }

  // 2. CheatSheetDrawer print isolation, duplicate card disabling & keyboard modifier guard
  const cheatSheet = read('src/components/training/academy/CheatSheetDrawer.jsx');
  assert.match(cheatSheet, /sp-cheat-sheet-backdrop/, 'CheatSheetDrawer must isolate print output via sp-cheat-sheet-backdrop');
  assert.match(cheatSheet, /afterprint/, 'CheatSheetDrawer must clean up print class via afterprint');
  assert.match(cheatSheet, /isUsedElsewhere/, 'CheatSheetDrawer Showdown picker must disable already-used cards');
  assert.match(cheatSheet, /e\.metaKey \|\| e\.ctrlKey \|\| e\.altKey/, 'CheatSheetDrawer keydown must ignore modifier shortcuts');

  // 3. LessonCanvas course/lesson alignment, speech sequence guard & note deletion sync
  const canvas = (read('src/components/training/academy/LessonCanvas.jsx') + '\n' + read('src/components/training/academy/LessonReaderTools.jsx'));
  assert.match(canvas, /practiceTools\.has\('tilt-reset'\) && \([\s\S]*?InlineTiltResetTimer/, 'InlineTiltResetTimer must be wired to the tilt-reset tool');
  assert.deepEqual(Object.keys(PRACTICE_TOOLS_BY_TOPIC).filter((t) => PRACTICE_TOOLS_BY_TOPIC[t].includes('tilt-reset')), ['know-when-to-pause'], 'InlineTiltResetTimer must be wired to the pause lesson (Tilt & Stop-Losses)');
  assert.match(canvas, /practiceTools\.has\('plo'\) && \([\s\S]*?variant="plo"/, 'PLO sandbox must be wired to the plo tool');
  assert.deepEqual(Object.keys(PRACTICE_TOOLS_BY_TOPIC).filter((t) => PRACTICE_TOOLS_BY_TOPIC[t].includes('plo')), ['before-your-first-visit'], 'PLO sandbox must be scoped to the first-visit lesson, where Omaha is taught');
  assert.doesNotMatch(canvas, /href=["']\/hub\/club-arena/, 'lessons keep table practice inside the course');
  assert.match(canvas, /speechSeqRef/, 'LessonCanvas must guard Web Speech speed toggle with speechSeqRef');

  // 4. Dashboard card fixes
  assert.match(read('src/components/training/academy/AcademyDailyMissionBar.jsx'), /#daily-hand-of-the-day/);
  assert.match(read('src/components/training/academy/AcademyHubBanner.jsx'), /Open Graduation Hub/);
  assert.doesNotMatch(read('src/components/training/academy/BeginnerLeakRadarCard.jsx'), /phase-5\/course-5-4\?tab=lab/);
  assert.match(read('src/components/training/academy/ThirtyDayCalendarStrip.jsx'), /['"]phase-5['"]/);
});

test('Forensic Hardening #5: Audio integrity, evaluator guards, Felt Lab poker math, curated lab persistence, Duel & Hero Hook', async () => {
  // 1. ZERO invalid trainingSounds.play('wrong') calls anywhere in Academy files
  const academyFiles = [
    ...walkFiles(path.join(ROOT, 'pages/hub/training/academy')),
    ...walkFiles(path.join(ROOT, 'src/components/training/academy')),
  ];
  for (const abs of academyFiles) {
    const rel = path.relative(ROOT, abs);
    assert.doesNotMatch(
      fs.readFileSync(abs, 'utf8'),
      /trainingSounds\.play\(\s*['"]wrong['"]/,
      `${rel} must never call invalid sound key 'wrong' (use 'incorrect')`
    );
  }
  const soundSrc = read('src/utils/trainingSounds.js');
  assert.match(soundSrc, /play\(soundName\)[\s\S]{0,200}if\s*\(!this\.initialized\)\s*\{\s*this\.init\(\);/, 'trainingSounds.play() must auto-init on first click');

  // 2. Executable showdownEvaluator strict input & duplicate guards
  const { evaluateFiveCards, evaluateBestHand, resolveShowdown } = await import(
    pathToFileURL(path.join(ROOT, 'src/lib/academy/showdownEvaluator.js')).href
  );
  assert.throws(() => evaluateFiveCards(['As', 'Ks', 'Qs', 'Js']), /5/, 'evaluateFiveCards must reject <5 cards');
  assert.throws(() => evaluateFiveCards(['As', 'As', 'Qs', 'Js', 'Ts']), /duplicate/i, 'evaluateFiveCards must reject duplicate cards');
  assert.throws(() => evaluateBestHand(['As', 'Ks', 'Qs', 'Js', 'Ts', 'As']), /duplicate/i, 'evaluateBestHand must reject duplicate cards');

  // 3. Executable Felt Lab hands h3, h5, h9 poker truth verification
  const h3Check = resolveShowdown(['Ac', 'Jd'], ['8h', '6h'], ['Js', '7c', '2d', '5s', '3c']);
  assert.equal(h3Check.winner, 'A', 'Felt Lab h3 Hero AcJd must beat Villain 8h6h on Js 7c 2d 5s 3c');
  const h9Check = resolveShowdown(['Qh', 'Jh'], ['7c', '8c'], ['Kd', '7s', '4c', '2d', '6s']);
  assert.equal(h9Check.winner, 'B', 'Felt Lab h9 Villain 7c8c (Pair of 7s) must beat Hero QhJh air on Kd 7s 4c 2d 6s');

  const feltLab = read('src/components/training/academy/labs/FeltLabPracticeTable.jsx');
  assert.match(feltLab, /id:\s*'h3'[\s\S]{0,600}\{\s*rank:\s*'3',\s*suit:\s*'c'\s*\}/, 'Felt Lab h3 river must be 3c (never 9c giving Villain a straight)');
  assert.match(feltLab, /id:\s*'h5'[\s\S]{0,400}\{\s*rank:\s*'Q',\s*suit:\s*'d'\s*\},\s*\{\s*rank:\s*'9',\s*suit:\s*'c'\s*\}/, 'Felt Lab h5 Hero must hold Qd 9c (true 4-out gutshot on Kh Js 4d)');
  assert.match(feltLab, /foldedOnStreet/, 'Felt Lab must track foldedOnStreet to prevent leaking un-dealt cards');
  assert.doesNotMatch(feltLab, /trainingSounds\.setEnabled\(/, 'Felt Lab must never mutate global trainingSounds.setEnabled singleton');

  // 4. Curated mode persistence & sound wiring across all hardened labs
  for (const rel of [
    'src/components/training/academy/labs/ChipStackSpeedLab.jsx',
    'src/components/training/academy/labs/ShowdownJudgeLab.jsx',
    'src/components/training/academy/labs/PotOddsOutsLab.jsx',
  ]) {
    const src = read(rel);
    assert.match(src, /reportAcademyLabRun\(onComplete,/, rel);
    assert.match(src, /mode:\s*['"]curated['"]/, `${rel} must persist curated mode runs`);
  }
  const boardLabSrc = read('src/components/training/academy/labs/BoardTextureActionLab.jsx');
  assert.match(boardLabSrc, /reportAcademyLabRun\(onComplete,/, 'Board texture must report the measured run');
  assert.match(boardLabSrc, /bestStreak/, 'BoardTextureActionLab must track consecutive bestStreak outside state updaters');
  assert.match(read('src/components/training/academy/labs/ShowdownJudgeLab.jsx'), /All 25 Hands/, 'ShowdownJudgeLab must have all 25 curated puzzles matching curriculum.js');
  assert.match(read('src/components/training/academy/labs/PotOddsOutsLab.jsx'), /trainingSounds/, 'PotOddsOutsLab must wire soundEnabled audio cues');
  assert.match(read('src/components/training/academy/labs/BoardTextureActionLab.jsx'), /trainingSounds/, 'BoardTextureActionLab must wire soundEnabled audio cues');
  assert.match(read('src/components/training/academy/labs/ChipStackSpeedLab.jsx'), /e\.metaKey \|\| e\.ctrlKey \|\| e\.altKey/, 'ChipStackSpeedLab must guard keyboard modifier combos');
  assert.match(read('src/components/training/academy/labs/FloorRulingLab.jsx'), /isVerbalLocked/, 'FloorRulingLab must lock verbal rehearsal when timer reaches 0');
  assert.match(read('src/components/training/academy/labs/HandMatrixTierLab.jsx'), /Button-Only Open/, 'HandMatrixTierLab must give seat-accurate feedback on CO/SB');

  // 5. Friend Duel & Hero Hook anti-regression
  const duelSrc = read('src/components/training/academy/ChallengeFriendDuelCard.jsx');
  assert.match(duelSrc, /useAcademyPrefs/, 'ChallengeFriendDuelCard must honor 4-color deck preference');
  assert.match(duelSrc, /challengerTotal/, 'ChallengeFriendDuelCard must normalize head-to-head comparison across any total');
  const heroHookSrc = read('src/components/training/academy/AcademyHeroInstantHook.jsx');
  assert.match(heroHookSrc, /if\s*\(selectedId !== null\)\s*return;/, 'AcademyHeroInstantHook must block changing answer after reveal without clicking Retry');
});

test('1:1 Poker Arena Parity Law: Club Arena 10-theme controls, SSR-safe theme hook, Card backs/4-color & every Academy table surface', async () => {
  const {
    ACTION_CONTROL_STYLES,
    ARENA_ACTION_PAINTS,
    resolveArenaActionControls,
    getClubArenaTheme,
  } = await import(
    pathToFileURL(path.join(ROOT, 'src/lib/clubArenaTheme.js')).href
  );

  // 1. All 10 Club Arena Controls themes + semantic action paints ported verbatim
  const expectedThemes = [
    'classic-white',
    'red-d-gear',
    'gray-d-gear',
    'blue-crystal',
    'gold-star',
    'sports-themed',
    'jade-seal',
    'amethyst-chip',
    'carbon-ion',
    'ocean-pearl',
  ];
  for (const key of expectedThemes) {
    assert.ok(ACTION_CONTROL_STYLES[key], `Missing Club Arena control theme ${key}`);
    const resolved = resolveArenaActionControls(key, null);
    assert.equal(resolved.themeKey, key);
    assert.ok(resolved.radius && resolved.border && resolved.overlay && resolved.inset && resolved.letterSpacing);
    assert.deepEqual(resolved.paints, ARENA_ACTION_PAINTS);
  }
  assert.ok(ARENA_ACTION_PAINTS.fold && ARENA_ACTION_PAINTS.call && ARENA_ACTION_PAINTS.raise);
  const defaultTheme = getClubArenaTheme();
  assert.ok(defaultTheme.actionControls && defaultTheme.dealerButton && defaultTheme.feltLayers && defaultTheme.cardBackUrl);

  // 2. Shared SSR-safe hook exists and never reads localStorage at module scope
  const hookSrc = read('src/lib/academy/useClubArenaTableTheme.js');
  assert.match(hookSrc, /useState\(null\)/, 'useClubArenaTableTheme must start null on SSR');
  assert.match(hookSrc, /getClubArenaTheme/);
  assert.match(hookSrc, /onClubArenaThemeChange/);

  // 3. Card.tsx supports Club Arena cardBackUrl & universal fourColorDeck
  const cardSrc = read('src/components/training/Card.tsx');
  assert.match(cardSrc, /cardBackUrl/);
  assert.match(cardSrc, /fourColorDeck/);

  // 4. EVERY Academy table & card-game surface consumes useClubArenaTableTheme
  const arenaSurfaces = [
    'src/components/training/academy/labs/FeltLabPracticeTable.jsx',
    'pages/hub/training/academy/felt-lab.js',
    'src/components/training/academy/labs/TableFlowSimulatorLab.jsx',
    'src/components/training/academy/labs/PositionRadarLab.jsx',
    'src/components/training/academy/labs/ShowdownJudgeLab.jsx',
    'src/components/training/academy/labs/BoardTextureActionLab.jsx',
    'src/components/training/academy/labs/PotOddsOutsLab.jsx',
    'src/components/training/academy/labs/HandMatrixTierLab.jsx',
    'src/components/training/academy/labs/FloorRulingLab.jsx',
    'src/components/training/academy/labs/ChipStackSpeedLab.jsx',
    'src/components/training/academy/labs/LingoDecoderLab.jsx',
    'src/components/training/academy/labs/PloVariantTrapLab.jsx',
    'src/components/training/academy/AcademyInlineWidgets.jsx',
    'src/components/training/academy/AcademyDailyHandCard.jsx',
    'src/components/training/academy/AcademyHeroInstantHook.jsx',
    'src/components/training/academy/ChallengeFriendDuelCard.jsx',
  ];
  for (const rel of arenaSurfaces) {
    assert.match(
      read(rel),
      /useClubArenaTableTheme/,
      `${rel} must consume useClubArenaTableTheme for 1:1 Poker Arena visual lock-in`
    );
  }
});

test('Master Elevation Suite: Tier 6 Endless Arena, Replay Scrubber, ICM/Facing/Etiquette/PLO Labs, Exact Equity, Focus Traps, Offline Packs, SEO Micro-Tryouts & Telemetry', async () => {
  // 1. Exact Hold'em Equity Calculator executable proof
  const { computeExactHoldemEquity, resolveShowdown } = await import(
    pathToFileURL(path.join(ROOT, 'src/lib/academy/showdownEvaluator.js')).href
  );
  const flopEq = computeExactHoldemEquity(['As', 'Ks'], ['Qd', 'Qc'], ['Ah', '7d', '2c']);
  assert.equal(flopEq.exact, true);
  assert.equal(flopEq.totalBoards, 990);
  assert.ok(flopEq.equityAPct > 85 && flopEq.equityAPct < 96, `Expected AKs on A72 flop >85% vs QQ, got ${flopEq.equityAPct}`);
  const turnEq = computeExactHoldemEquity(['As', 'Ks'], ['Qd', 'Qc'], ['Ah', '7d', '2c', '9s']);
  assert.equal(turnEq.exact, true);
  assert.equal(turnEq.totalBoards, 44);
  const preflopEq1 = computeExactHoldemEquity(['As', 'Ah'], ['Ks', 'Kh'], []);
  const preflopEq2 = computeExactHoldemEquity(['As', 'Ah'], ['Ks', 'Kh'], []);
  assert.equal(preflopEq1.exact, false);
  assert.equal(preflopEq1.equityAPct, preflopEq2.equityAPct, 'Preflop equity must be deterministic');
  assert.ok(computeExactHoldemEquity(['As', 'As'], ['Ks', 'Kh'], []).error, 'Duplicate cards must return validation error');

  // 2. Tier 6 Endless Procedural Felt Lab generator (15 hands, 0 duplicate cards, valid showdown)
  const { CURATED_HANDS, FELT_LAB_TIERS, generateProceduralTier6Hand } = await import(
    pathToFileURL(path.join(ROOT, 'src/components/training/academy/labs/feltLabHands.js')).href
  );
  assert.equal(CURATED_HANDS.length, 10);
  assert.ok(FELT_LAB_TIERS.some((t) => t.id === 6 || t.tier === 6), 'FELT_LAB_TIERS must include Tier 6 Endless Arena');
  for (let i = 1; i <= 15; i += 1) {
    const h = generateProceduralTier6Hand(i, 42);
    const allCodes = [...h.hero, ...h.villain, ...h.board].map((c) => `${c.rank}${c.suit}`);
    assert.equal(allCodes.length, 9, `Tier 6 hand #${i} must have 9 cards`);
    assert.equal(new Set(allCodes).size, 9, `Tier 6 hand #${i} must have zero duplicate cards`);
    const sd = resolveShowdown(
      h.hero.map((c) => `${c.rank}${c.suit}`),
      h.villain.map((c) => `${c.rank}${c.suit}`),
      h.board.map((c) => `${c.rank}${c.suit}`)
    );
    assert.ok(['A', 'B', 'split'].includes(sd.winner));
  }
  const feltSrc = read('src/components/training/academy/labs/FeltLabPracticeTable.jsx');
  assert.match(feltSrc, /endless_tier6/);
  assert.match(feltSrc, /streetSnapshots/);
  assert.match(feltSrc, /InlineLingoHighlighter/);
  assert.match(feltSrc, /actionControls/);

  // 3. Last 3 curriculum-to-lab modes (etiquette, facing, icm) + InlineMttPushFoldWidget + PLO Variant Trap Lab
  const courseMap = new Map(ALL_COURSES.map((c) => [c.id, c]));
  assert.equal(courseMap.get('course-2-3')?.labMode, 'etiquette');
  assert.equal(courseMap.get('course-3-3')?.labMode, 'facing');
  assert.equal(courseMap.get('course-5-2')?.labMode, 'icm');
  assert.match(read('src/components/training/academy/labs/FloorRulingLab.jsx'), /etiquette/);
  assert.match(read('src/components/training/academy/labs/HandMatrixTierLab.jsx'), /facing/);
  assert.match(read('src/components/training/academy/labs/PotOddsOutsLab.jsx'), /icm/);
  assert.match(read('src/components/training/academy/AcademyInlineWidgets.jsx'), /export function InlineMttPushFoldWidget/);
  assert.match((read('src/components/training/academy/LessonCanvas.jsx') + '\n' + read('src/components/training/academy/LessonReaderTools.jsx')), /InlineMttPushFoldWidget/);
  assert.match(read('src/components/training/academy/labs/LabDispatcher.jsx'), /plo-variant-trap/);
  assert.match(read('pages/api/training/academy/lab-run.js'), /plo-variant-trap/);
  assert.match(read('src/components/training/academy/AcademyLabArcadeCard.jsx'), /plo-variant-trap/);

  // 4. WCAG 2.1 AA Tab/Shift+Tab focus traps on all 3 portaled modals + CheatSheet data split & Exact Equity tab
  for (const modalRel of [
    'src/components/training/academy/CheatSheetDrawer.jsx',
    'src/components/training/academy/LingoEncyclopediaModal.jsx',
    'src/components/training/academy/PlacementQuizModal.jsx',
  ]) {
    const src = read(modalRel);
    assert.match(src, /e\.key === ['"]Tab['"]/, `${modalRel} must implement Tab/Shift+Tab focus trap`);
    assert.match(src, /shiftKey/, `${modalRel} focus trap must handle Shift+Tab reverse wrap`);
  }
  assert.ok(fs.existsSync(path.join(ROOT, 'src/components/training/academy/cheatSheetData.js')));
  const cheatSrc = read('src/components/training/academy/CheatSheetDrawer.jsx');
  assert.match(cheatSrc, /computeExactHoldemEquity/);
  assert.match(cheatSrc, /cheatSheetData/);

  // 5. Spoken Live Dealer Shot-Clock, Shared InlineLingoHighlighter, Duel OG, Offline Phase Packs, Retention & SEO Micro-Tryouts
  assert.match(read('src/components/training/academy/FirstNightCasinoWalkthrough.jsx'), /playPhrase\(\{ key: 'dealer:'/);
  assert.match(read('src/components/training/academy/AcademyDailyHandCard.jsx'), /InlineLingoHighlighter/);
  assert.match(read('pages/hub/training/academy/exam/[examId].js'), /InlineLingoHighlighter/);
  assert.match(read('pages/api/og/academy-certificate.js'), /duel/);
  assert.match(read('src/components/training/academy/ChallengeFriendDuelCard.jsx'), /duel=1/);
  assert.match(read('src/components/training/academy/AcademyHubBanner.jsx'), /Mistake Vault Reviews Due|Protect Your/);

  const idxSrc = read('pages/hub/training/academy/index.js');
  assert.match(idxSrc, /savePhasePackOffline/);
  assert.match(idxSrc, /sp_academy_grad_bridge_v1/);
  assert.match(idxSrc, /Weakest-Spot Warmup/i);
  assert.match(idxSrc, /ItemList/);
  assert.match(read('pages/hub/training/academy/[phaseId]/[courseId].js'), /loadOfflinePhasePack/);

  const pubBanner = read('src/components/training/academy/AcademyPublicEntryBanner.jsx');
  assert.match(pubBanner, /topic/);
  assert.doesNotMatch(pubBanner, /authedFetch|\bfetch\s*\(|useEffect/);
  for (const seoRel of [
    'pages/learn/index.js',
    'pages/learn/poker-hand-rankings.js',
    'pages/learn/poker-math.js',
    'pages/rules/index.js',
    'pages/glossary/index.js',
  ]) {
    assert.match(read(seoRel), /topic=/, `${seoRel} must pass topic prop to AcademyPublicEntryBanner`);
  }

  // 6. Zero-PII Funnel Telemetry, Offline Phase Packs & Authenticated E2E Spec
  const { savePhasePackOffline, loadOfflinePhasePack, listOfflineCachedPhases } = await import(
    pathToFileURL(path.join(ROOT, 'src/lib/academy/offlineCache.js')).href
  );
  const { recordAcademyFunnelEvent } = await import(
    pathToFileURL(path.join(ROOT, 'src/lib/academy/academyTelemetry.js')).href
  );
  assert.equal(typeof savePhasePackOffline, 'function');
  assert.equal(typeof loadOfflinePhasePack, 'function');
  assert.equal(typeof listOfflineCachedPhases, 'function');
  assert.equal(typeof clearOfflinePhasePack, 'function');
  assert.equal(typeof recordAcademyFunnelEvent, 'function');
  assert.equal(getAcademyFunnelSessionSummary(), null, 'SSR funnel summary safely returns null without window');
  assert.ok(fs.existsSync(path.join(ROOT, 'pages/api/training/academy/telemetry.js')));
  if (fs.existsSync(path.join(ROOT, 'e2e/training-poker-academy.spec.ts'))) {
    assert.match(read('e2e/training-poker-academy.spec.ts'), /Authenticated Zero-to-Hero Academy Journey/);
  }
});

test('Grand Completion Law: Live Theme Picker, 6-Max Orbit, Villain Story Lab, Audio Playlist, Cheat Sheet Tools, Graduate Badge, Pre-Session Ritual, Web Share, Signed Duels, Extended Cloud Sync, PA Matcher & CI E2E', async () => {
  // 1. Live Club Arena Theme Picker catalog & override bridge
  const {
    ARENA_SKIN_CATALOG,
    ARENA_CONTROL_CATALOG,
    saveClubArenaThemeOverride,
  } = await import(
    pathToFileURL(path.join(ROOT, 'src/lib/clubArenaTheme.js')).href
  );
  assert.ok(Array.isArray(ARENA_SKIN_CATALOG) && ARENA_SKIN_CATALOG.length >= 8);
  assert.ok(Array.isArray(ARENA_CONTROL_CATALOG) && ARENA_CONTROL_CATALOG.length >= 6);
  assert.equal(typeof saveClubArenaThemeOverride, 'function');

  // 2. Full 6-Max Rotating Orbit executable proof + Felt Lab lazy sub-panels & framer-motion physics
  assert.deepEqual(ORBIT_SEAT_ORDER, ['BTN', 'CO', 'HJ', 'UTG', 'BB', 'SB']);
  const orbit = buildFullOrbitHands(7);
  assert.equal(orbit.length, 6, 'Full orbit must produce exactly 6 hands');
  assert.deepEqual(orbit.map((h) => h.heroPos), ['BTN', 'CO', 'HJ', 'UTG', 'BB', 'SB']);
  for (const h of orbit) {
    const codes = [...h.hero, ...h.villain, ...h.board].map((c) => `${c.rank}${c.suit}`);
    assert.equal(new Set(codes).size, 9, `Orbit hand ${h.orbitIndex} must have 9 unique cards`);
  }
  const feltSrc = read('src/components/training/academy/labs/FeltLabPracticeTable.jsx');
  assert.match(feltSrc, /FeltLabReplayScrubber/);
  assert.match(feltSrc, /FeltLabScoutDrawer/);
  assert.match(feltSrc, /FeltLabThemePicker/);
  assert.match(feltSrc, /felt-lab-orbit/);
  assert.match(feltSrc, /useReducedMotion/);
  assert.ok(fs.existsSync(path.join(ROOT, 'src/components/training/academy/labs/FeltLabReplayScrubber.jsx')));
  assert.ok(fs.existsSync(path.join(ROOT, 'src/components/training/academy/labs/FeltLabScoutDrawer.jsx')));
  assert.ok(fs.existsSync(path.join(ROOT, 'src/components/training/academy/labs/FeltLabThemePicker.jsx')));

  // 3. 3-Street Villain Story Lab wired into LabDispatcher, lab-run, Lab Arcade & Course Player
  const storySrc = read('src/components/training/academy/labs/VillainStoryLab.jsx');
  assert.match(storySrc, /useClubArenaTableTheme/);
  assert.match(storySrc, /InlineLingoHighlighter/);
  assert.match(storySrc, /villain-story/);
  assert.match(read('src/components/training/academy/labs/LabDispatcher.jsx'), /villain-story/);
  assert.match(read('pages/api/training/academy/lab-run.js'), /villain-story/);
  assert.match(read('pages/api/training/academy/lab-run.js'), /felt-lab-orbit/);
  assert.match(read('src/components/training/academy/AcademyLabArcadeCard.jsx'), /villain-story/);
  assert.equal(SUPPORTED_LAB_OVERRIDES['villain-story'], '3-Street Villain Story Hand-Reading Lab');
  assert.ok(SUPPORTED_LAB_OVERRIDES['plo-variant-trap']);
  const courseReader = read('pages/hub/training/academy/[phaseId]/[courseId].js');
  assert.match(courseReader, /import \{ SUPPORTED_LAB_OVERRIDES \} from [^;]+courseContinuation\.mjs/);
  assert.match(courseReader, /Object\.prototype\.hasOwnProperty\.call\(SUPPORTED_LAB_OVERRIDES, queryLab\)/);
  const practiceResume = lastPractice({ tab: 'lab', phaseId: 'phase-1', courseId: 'course-1-1', labId: 'villain-story' });
  assert.equal(practiceResume.title, SUPPORTED_LAB_OVERRIDES['villain-story']);
  assert.match(practiceResume.href, /lab=villain-story/);
  assert.match(read('pages/hub/training/academy/index.js'), /lastPractice\(lastVisited\)/);

  // 4. Hands-Free Audio Course Playlist & MediaSession in LessonCanvas + Course Player
  const canvasSrc = (read('src/components/training/academy/LessonCanvas.jsx') + '\n' + read('src/components/training/academy/LessonReaderTools.jsx'));
  assert.match(canvasSrc, /playlistMode/);
  assert.match(canvasSrc, /mediaSession/);
  assert.match(canvasSrc, /onRequestNextLesson/);
  assert.match(read('pages/hub/training/academy/[phaseId]/[courseId].js'), /playlistMode/);

  // 5. Cheat Sheet modular lazy split + Preflop Lookup + Rake Calc + Home-Game Builder + Printable Table Card
  assert.ok(fs.existsSync(path.join(ROOT, 'src/components/training/academy/CheatSheetEquityTab.jsx')));
  const toolsSrc = read('src/components/training/academy/CheatSheetPreflopAndTools.jsx');
  assert.match(toolsSrc, /Should I Play This Hand/i);
  assert.match(toolsSrc, /Rake/i);
  assert.match(toolsSrc, /Home-Game|Home Game/i);
  const cheatSrc = read('src/components/training/academy/CheatSheetDrawer.jsx');
  assert.match(cheatSrc, /CheatSheetEquityTab/);
  assert.match(cheatSrc, /CheatSheetPreflopAndTools/);
  assert.match(cheatSrc, /sp-home-game-card-print-only/);

  // 6. Extended Cross-Device Cloud Sync executable merge proofs
  assert.deepEqual(mergeLingoMastered(['pot-odds'], ['spr', 'pot-odds']).sort(), ['pot-odds', 'spr']);
  assert.equal(mergeCasinoWalkthrough({ shotClockBest: 3 }, { shotClockBest: 5 }).shotClockBest, 5);
  assert.deepEqual(mergeGradBridge(['d1'], ['d1', 'd2']).sort(), ['d1', 'd2']);
  assert.match(read('src/components/training/academy/LingoEncyclopediaModal.jsx'), /syncAcademyExtendedState/);
  assert.match(read('src/components/training/academy/FirstNightCasinoWalkthrough.jsx'), /syncAcademyExtendedState/);
  assert.match(read('pages/hub/training/academy/index.js'), /syncAcademyExtendedState/);

  // 7. Native Web Share (shareOrCopy), Graduate Badge & 60-Second Pre-Session Ritual
  assert.ok(fs.existsSync(path.join(ROOT, 'src/lib/academy/shareUtils.js')));
  for (const rel of [
    'src/components/training/academy/ChallengeFriendDuelCard.jsx',
    'src/components/training/academy/AcademyDailyHandCard.jsx',
    'src/components/training/academy/AcademyAttemptHistoryCard.jsx',
    'pages/hub/training/academy/verify/[code].js',
  ]) {
    assert.match(read(rel), /shareOrCopy/, `${rel} must use native shareOrCopy helper`);
  }
  assert.ok(fs.existsSync(path.join(ROOT, 'src/components/training/academy/AcademyGraduateBadge.jsx')));
  assert.match(read('pages/hub/training/progress.js'), /AcademyGraduateBadge/);
  assert.match(read('pages/hub/training/achievements.js'), /AcademyGraduateBadge/);
  assert.match(read('pages/hub/training/academy/index.js'), /AcademyGraduateBadge/);
  assert.match(read('pages/hub/training/academy/index.js'), /AcademyPreSessionRitual/);

  // 8. Closed-Loop Personal Assistant Hand-Mistake Matcher + Server-Signed Duels + SQL Migration + Live CI E2E
  const paReviewSrc = read('pages/hub/personal-assistant/review.js');
  assert.match(paReviewSrc, /matchBeginnerAcademyLessonsForHand/);
  assert.match(paReviewSrc, /Fix This Leak In Poker Academy/);

  const duelApiSrc = read('pages/api/training/academy/duel.js');
  assert.match(duelApiSrc, /createHmac/);
  assert.doesNotMatch(duelApiSrc, /\.single\(\)/, 'duel.js must never call .single()');
  assert.match(read('src/components/training/academy/ChallengeFriendDuelCard.jsx'), /\/api\/training\/academy\/duel/);

  const migSql = read('supabase/migrations/20261202200000_training_poker_academy_analytics_duels.sql');
  assert.deepEqual(auditMigration(migSql), []);
  assert.match(migSql, /academy_funnel_events/);
  assert.match(migSql, /academy_duel_challenges/);
  assert.match(migSql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(migSql, /REVOKE ALL ON TABLE public\.academy_funnel_events/);
  assert.match(migSql, /REVOKE ALL ON TABLE public\.academy_duel_challenges/);
  const wfPath = path.join(ROOT, '.github/workflows/academy-regression-gate.yml');
  if (fs.existsSync(wfPath)) {
    assert.match(fs.readFileSync(wfPath, 'utf8'), /academy-browser-e2e/);
  }

  // 9. Hardening Law: useHaptics() returns a function (kind) => void — NEVER destructure it as an object
  for (const rel of [
    'pages/hub/training/academy/[phaseId]/[courseId].js',
    'pages/hub/training/academy/exam/[examId].js',
    'src/components/training/academy/labs/ChipStackSpeedLab.jsx',
    'src/components/training/academy/FirstSessionChecklist.jsx',
    'src/components/training/academy/MistakeVaultWarmup.jsx',
    'src/components/training/academy/LessonCanvas.jsx',
    'src/components/training/academy/LingoEncyclopediaModal.jsx',
  ]) {
    const src = read(rel);
    assert.doesNotMatch(
      src,
      /const\s*\{[^}]*\}\s*=\s*useHaptics\s*\(/,
      `${rel} must never destructure useHaptics() — it returns a callable function haptic(kind)`
    );
  }
});

test('all 54 Club Arena Academy clips (28 worked-example clips covering 100/100 lessons + 26 intro/live/lab clips) include streamable MP4, WebP posters, synchronized every-word-capitalized VTT captions, and exact transcripts', () => {
  // Clips name lessons by topic; withClipLessonIds resolves them to slot ids.
  const clips = withClipLessonIds(JSON.parse(read('src/content/academy/lessonVideos.json')));
  const bonusClips = JSON.parse(read('src/content/academy/academyBonusVideos.json'));
  const seenLessons = new Set();
  const seenSlugs = new Set();

  assert.equal(clips.length, 28);
  assert.equal(bonusClips.length, 26);
  assert.equal(clips.length + bonusClips.length, 54);

  const verifyClipAssets = (clip) => {
    assert.ok(!seenSlugs.has(clip.slug), `duplicate clip slug: ${clip.slug}`);
    seenSlugs.add(clip.slug);
    assert.ok(clip.seconds > 0 && clip.seconds <= 60, `${clip.slug} seconds (${clip.seconds}) must be 1..60`);
    const dir = new URL('../public/academy/clips/', import.meta.url);
    const movie = fs.readFileSync(new URL(clip.slug + '.mp4', dir));
    assert.equal(movie.toString('ascii', 4, 8), 'ftyp');
    assert.ok(movie.indexOf('moov') > 0 && movie.indexOf('moov') < movie.indexOf('mdat'), `${clip.slug} streamable MP4`);
    const poster = fs.readFileSync(new URL(clip.slug + '.webp', dir));
    assert.equal(poster.toString('ascii', 8, 12), 'WEBP');
    const captions = fs.readFileSync(new URL(clip.slug + '.vtt', dir), 'utf8').trim().split(/\n\s*\n/);
    assert.equal(captions.shift(), 'WEBVTT');
    let previousEnd = 0;
    const words = captions.map(cue => {
      const [range, ...lines] = cue.split('\n');
      const times = range.split(' --> ').map(value => {
        assert.match(value, /^\d{2}:\d{2}:\d{2}\.\d{3}$/);
        const [hour, min, seconds] = value.split(':').map(Number);
        return hour * 3600 + min * 60 + seconds;
      });
      assert.equal(times.length, 2);
      assert.ok(times[0] >= previousEnd && times[0] < times[1] && times[1] <= clip.seconds + 0.5);
      previousEnd = times[1];
      return lines.join(' ');
    });
    assert.equal(words.join(' '), clip.transcript.join(' '), clip.slug + ' transcript matches captions');
  };

  for (const clip of clips) {
    assert.ok(clip.lessons.length > 0);
    for (const lessonId of clip.lessons) {
      assert.ok(!seenLessons.has(lessonId), 'a worked example has at most one optional video');
      seenLessons.add(lessonId);
      const lesson = getLessonContent(lessonId);
      assert.ok(lesson?.workedExample && lesson.sections?.length, lessonId + ' can display its clip');
    }
    verifyClipAssets(clip);
  }
  for (const clip of bonusClips) {
    verifyClipAssets(clip);
  }
  for (let phase = 1; phase <= 5; phase += 1) {
    for (let course = 1; course <= 4; course += 1) {
      for (let num = 1; num <= 5; num += 1) {
        const lessonId = `lesson-${phase}-${course}-${num}`;
        assert.ok(seenLessons.has(lessonId), `${lessonId} must be covered by a worked-example clip`);
      }
    }
  }
});

test('Ultimate Ecosystem Law: Mastery Radar, Study Data Drawer, Admin Analytics, SSR Duel, 37/37 /learn/* Funnels, Bilingual Lingo, Static Hook Contracts & WebKit/Bundle Gates', () => {
  // 1. Mastery Intelligence, Cache API Offline Manager & Bilingual Lingo
  const offlineSrc = read('src/lib/academy/offlineCache.js');
  assert.match(offlineSrc, /sp-academy-offline-v1/);
  assert.match(offlineSrc, /getOfflineStorageStats/);
  assert.match(offlineSrc, /clearOfflinePhasePacks/);

  const masterySrc = read('src/lib/academy/masteryIntelligence.js');
  for (const fn of [
    'computePillarFreshness',
    'diagnoseBehavioralLeaks',
    'buildAcademyStudyDataExport',
  ]) {
    assert.match(masterySrc, new RegExp(`export\\s+function\\s+${fn}\\b`), `masteryIntelligence must export ${fn}`);
  }
  assert.ok(fs.existsSync(path.join(ROOT, 'src/content/academy/lingoBilingual.js')));

  // 2. The Felt Lab keeps the shared Club Arena table (never a hand-rolled felt)
  assert.match(read('src/components/training/academy/labs/FeltLabPracticeTable.jsx'), /SandboxPokerTable/);

  // 3. Admin Funnel & Duel Analytics + SSR Duel Page + Duel OG
  const adminApi = read('pages/api/admin/academy-analytics.js');
  assert.doesNotMatch(adminApi, /\.single\(\)/, 'academy-analytics API must never call .single()');
  assert.match(adminApi, /academy_funnel_events/);
  assert.match(adminApi, /academy_duel_challenges/);
  assert.ok(fs.existsSync(path.join(ROOT, 'pages/admin/academy-analytics.js')));

  const duelPage = read('pages/hub/training/academy/duel/[code].js');
  assert.match(duelPage, /getServerSideProps/);
  assert.doesNotMatch(duelPage, /\.single\(\)/, 'duel/[code].js must never call .single()');
  assert.match(read('pages/api/og/academy-certificate.js'), /duel/);

  // 4. Command Center Mastery Radar, Study Data Drawer & Ecosystem Bridges
  assert.ok(fs.existsSync(path.join(ROOT, 'src/components/training/academy/AcademyMasteryRadarCard.jsx')));
  assert.ok(fs.existsSync(path.join(ROOT, 'src/components/training/academy/AcademyStudyDataDrawer.jsx')));
  assert.match(read('pages/hub/training/academy/index.js'), /AcademyMasteryRadarCard/);
  assert.match(read('pages/hub/training/academy/index.js'), /AcademyStudyDataDrawer/);
  assert.match(read('src/components/training/academy/InlineLingoHighlighter.jsx'), /getBilingualLingo/);
  assert.match(read('pages/hub/training.js'), /AcademyTrainingResumeBanner/);
  assert.match(read('pages/hub/venues/[id].js'), /walkthrough=1/);
  assert.match(read('pages/hub/bankroll-manager.js'), /course-5-4/);

  // 5. All 37/37 /learn/* SEO pages wired with Academy micro-tryout / entry bridge
  const learnFiles = [];
  const walkLearn = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walkLearn(full);
      else if (ent.name.endsWith('.js')) learnFiles.push(full);
    }
  };
  walkLearn(path.join(ROOT, 'pages/learn'));
  assert.ok(learnFiles.length >= 37, `Expected >= 37 /learn pages, found ${learnFiles.length}`);
  const missingBridge = learnFiles
    .filter((f) => {
      const s = fs.readFileSync(f, 'utf8');
      return !s.includes('AcademyContextualBridge') && !s.includes('AcademyPublicEntryBanner');
    })
    .map((f) => path.relative(ROOT, f));
  assert.deepEqual(missingBridge, [], `Unwired /learn pages: ${missingBridge.join(', ')}`);

  // 6. Static Runtime Hook-Contract Scanner Across EVERY Academy File
  const academyDirs = [
    path.join(ROOT, 'pages/hub/training/academy'),
    path.join(ROOT, 'src/components/training/academy'),
  ];
  const allAcademyFiles = [];
  const walkCode = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walkCode(full);
      else if (/\.(js|jsx|ts|tsx)$/.test(ent.name)) allAcademyFiles.push(full);
    }
  };
  academyDirs.forEach(walkCode);
  for (const abs of allAcademyFiles) {
    const rel = path.relative(ROOT, abs);
    const src = fs.readFileSync(abs, 'utf8');
    assert.doesNotMatch(
      src,
      /const\s*\{[^}]*\}\s*=\s*useHaptics\s*\(/,
      `${rel} must never destructure useHaptics() — it returns a callable function`
    );
    assert.doesNotMatch(
      src,
      /const\s*\[[^\]]*\]\s*=\s*useClubArenaTableTheme\s*\(/,
      `${rel} must never array-destructure useClubArenaTableTheme() — it returns an object`
    );
    assert.doesNotMatch(
      src,
      /const\s*\{[^}]*\}\s*=\s*useAcademyPrefs\s*\(/,
      `${rel} must never object-destructure useAcademyPrefs() — it returns [prefs, updatePrefs]`
    );
  }

  // 7. Cross-Browser Mobile WebKit E2E + First-Load JS Bundle Budget CI Gates
  const wfPath = path.join(ROOT, '.github/workflows/academy-regression-gate.yml');
  if (fs.existsSync(wfPath)) {
    const wf = fs.readFileSync(wfPath, 'utf8');
    assert.match(wf, /check-academy-bundle-budget\.mjs/);
    assert.match(wf, /academy-mobile-webkit/);
  }
  const budgetScriptPath = path.join(ROOT, 'scripts/ci/check-academy-bundle-budget.mjs');
  if (fs.existsSync(budgetScriptPath)) {
    assert.match(fs.readFileSync(budgetScriptPath, 'utf8'), /build-manifest\.json/);
  }
});
