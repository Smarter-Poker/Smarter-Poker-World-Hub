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

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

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
  computeFivePillarReadiness,
  computeNextRecommendedLesson,
  computeUpdatedStreak,
  generateCertificateCode,
  gradeAssessment,
  milestoneForPassedAssessment,
  nextLeitnerState,
  placementRecommendation,
  sanitizeQuestionForClient,
} from '../src/lib/academy/academyEngine.server.js';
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

test('all 100 lessons have complete authored content with sections, takeaways, traps, and tips', () => {
  assert.equal(Object.keys(ALL_LESSON_CONTENT).length, 100);
  for (const meta of ALL_LESSONS) {
    const content = getLessonContent(meta.id);
    assert.ok(content, `missing lesson content for ${meta.id}`);
    assert.ok(content.headline && content.headline.length >= 6, `${meta.id} needs headline`);
    assert.ok(content.summary && content.summary.length >= 20, `${meta.id} needs summary`);
    assert.ok(Array.isArray(content.sections) && content.sections.length >= 1, `${meta.id} needs sections`);
    assert.ok(Array.isArray(content.keyTakeaways) && content.keyTakeaways.length >= 2, `${meta.id} needs keyTakeaways`);
    assert.ok(content.beginnerTrap && content.beginnerTrap.length >= 10, `${meta.id} needs beginnerTrap`);
    assert.ok(content.proTip && content.proTip.length >= 10, `${meta.id} needs proTip`);
    assert.ok(content.quickCheck && Array.isArray(content.quickCheck.options) && content.quickCheck.options.length >= 2, `${meta.id} needs quickCheck`);
  }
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

test('diamond rewards catalog mirrors all 6 serverOnly lifetime Academy milestones', () => {
  const keys = [
    ...ACADEMY_PHASES.map((p) => p.rewardActionKey),
    CAPSTONE_EXAM.rewardActionKey,
  ];
  assert.equal(keys.length, 6);
  for (const key of keys) {
    const entry = REWARDS[key];
    assert.ok(entry, `missing REWARDS.${key} in src/config/diamondRewards.js`);
    assert.equal(entry.serverOnly, true, `${key} must be serverOnly`);
    assert.equal(entry.lifetime, true, `${key} must be lifetime`);
    assert.equal(entry.category, 'training', `${key} must belong to training category`);
  }
});

test('SQL migrations satisfy explicit table access audit and declare RLS on all 5 tables', () => {
  const tablesSql = read('supabase/migrations/20261201120000_training_poker_academy_tables.sql');
  const rewardsSql = read('supabase/migrations/20261201120100_training_poker_academy_rewards.sql');
  const issues = auditMigration(tablesSql, { laterSql: rewardsSql });
  assert.deepEqual(issues, [], `explicit table access issues: ${JSON.stringify(issues)}`);
  assert.match(rewardsSql, /academy_zero_to_hero_graduate/);
});

test('all Academy pages, APIs, components, and labs parse cleanly with Babel', () => {
  const allFiles = [
    ...walkFiles('pages/hub/training/academy'),
    ...walkFiles('pages/api/training/academy'),
    ...walkFiles('src/components/training/academy'),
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
  // 1. Lab 9 registered in LabDispatcher & wired to Courses 1.1 and 2.4
  const dispatcher = read('src/components/training/academy/labs/LabDispatcher.jsx');
  assert.match(dispatcher, /'chip-stack-speed':\s*ChipStackSpeedLab/);
  const c11 = ALL_COURSES.find((c) => c.id === 'course-1-1');
  const c24 = ALL_COURSES.find((c) => c.id === 'course-2-4');
  assert.equal(c11?.labId, 'chip-stack-speed');
  assert.equal(c24?.labId, 'chip-stack-speed');

  // 2. LessonCanvas resets state on lesson change and provides Web Speech audio narrator
  const lessonCanvas = read('src/components/training/academy/LessonCanvas.jsx');
  assert.match(lessonCanvas, /speechSynthesis/);
  assert.match(lessonCanvas, /setSelectedQuickIdx\(null\)/);
  assert.match(lessonCanvas, /Listen To Lesson/);

  // 3. Command Center wires 30-Day Calendar Strip & 120-Term Lingo Vault modal
  const academyIndex = read('pages/hub/training/academy/index.js');
  assert.match(academyIndex, /ThirtyDayCalendarStrip/);
  assert.match(academyIndex, /LingoEncyclopediaModal/);
  assert.match(academyIndex, /getGameById/);

  // 4. Course Player wires FirstSessionChecklist on Course 2.4, Lingo Vault & Course Progress Bar
  const coursePlayer = read('pages/hub/training/academy/[phaseId]/[courseId].js');
  assert.match(coursePlayer, /FirstSessionChecklist/);
  assert.match(coursePlayer, /LingoEncyclopediaModal/);
  assert.match(coursePlayer, /key=\{activeLessonMeta\.id\}/);

  // 5. Exam Runner supports Focus Card Mode, keyboard hotkeys, and smart next-step CTA
  const examPage = read('pages/hub/training/academy/exam/[examId].js');
  assert.match(examPage, /Focus Card Mode/);
  assert.match(examPage, /nextStepLink/);
  assert.match(examPage, /keydown/);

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
  assert.equal(ALL_COURSES.find((c) => c.id === 'course-1-1')?.labMode, 'bb');
  assert.equal(ALL_COURSES.find((c) => c.id === 'course-2-4')?.labMode, 'pot');
  assert.equal(ALL_COURSES.find((c) => c.id === 'course-4-2')?.labMode, 'cbet');
  assert.equal(ALL_COURSES.find((c) => c.id === 'course-5-1')?.labMode, 'exploit');

  const dispatcherSrc = read('src/components/training/academy/labs/LabDispatcher.jsx');
  assert.match(dispatcherSrc, /initialMode=\{labMode\}/);

  const tutorUi = read('src/components/training/academy/JarvisBeginnerTutor.jsx');
  assert.match(tutorUi, /renderFormattedText/);
  assert.match(tutorUi, /\[lessonId,\s*phaseNumber\]/);

  const coursePlayer = read('pages/hub/training/academy/[phaseId]/[courseId].js');
  assert.match(coursePlayer, /labMode=\{course\.labMode\}/);
  assert.match(coursePlayer, /\[courseId,\s*queryTab\]/);

  const calendar = read('src/components/training/academy/ThirtyDayCalendarStrip.jsx');
  assert.match(calendar, /userPickedRef/);

  const placement = read('src/components/training/academy/PlacementQuizModal.jsx');
  assert.match(placement, /needsSignIn/);
  assert.match(placement, /\/auth\/login\?redirect=\/hub\/training\/academy/);

  const chipLab = read('src/components/training/academy/labs/ChipStackSpeedLab.jsx');
  assert.match(chipLab, /if \(isRevealed\) return undefined/);

  // 5. Phase 3 adaptive daily mission & exam missed-only review filter
  const academyIndex = read('pages/hub/training/academy/index.js');
  assert.match(academyIndex, /AcademyDailyMissionBar/);
  const examPage = read('pages/hub/training/academy/exam/[examId].js');
  assert.match(examPage, /Missed Only/);
});
