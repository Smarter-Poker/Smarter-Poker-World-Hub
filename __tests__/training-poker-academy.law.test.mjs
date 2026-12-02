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
import {
  clearOfflineCompletionQueue,
  flushOfflineCompletionQueue,
  getOfflineCompletionQueue,
  loadAcademyProgressCache,
  queueOfflineLessonCompletion,
  saveAcademyProgressCache,
} from '../src/lib/academy/offlineCache.js';
import {
  hydrateAcademyStudyNotes,
  mergeStudyItems,
  persistAcademyStudyNotes,
} from '../src/lib/academy/studyNotesSync.js';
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
  // 1. Lab 9 registered in LabDispatcher (lazy-loaded via next/dynamic) & wired to Courses 1.1 and 2.4
  const dispatcher = read('src/components/training/academy/labs/LabDispatcher.jsx');
  assert.match(dispatcher, /'chip-stack-speed':\s*dynamicLab\(\(\)\s*=>\s*import\('\.\/ChipStackSpeedLab'\)\)/);
  assert.match(dispatcher, /ssr:\s*false/);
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
  assert.match(tutorUi, /\[lessonId,\s*phaseNumber(?:,\s*autoSubmitKey)?\]/);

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

  // 2. Rapid Course Test-Out selects 5 unique questions and grades at 80% pass threshold
  assert.equal(passThresholdFor('course_testout'), 80);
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
  assert.equal(testoutGrade.passed, true);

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

  const lessonCanvas = read('src/components/training/academy/LessonCanvas.jsx');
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
  assert.match(coursePlayer, /testout-/);
  assert.match(coursePlayer, /offlineCache/);

  const examPage = read('pages/hub/training/academy/exam/[examId].js');
  assert.match(examPage, /course_testout/);
  assert.match(examPage, /testedOutLessonIds/);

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
  for (const rel of allLabFiles) {
    const src = read(rel);
    assert.match(src, /\/api\/training\/academy\/lab-run/, `${rel} must persist runs to /api/training/academy/lab-run`);
    assert.match(src, /getAccessToken/, `${rel} must gate authenticated lab-run POST behind getAccessToken()`);
    assert.doesNotMatch(src, /\bfetch\s*\(\s*['"]\/api\/training\//, `${rel} must use authedFetch, never raw fetch`);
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
  const canvas = read('src/components/training/academy/LessonCanvas.jsx');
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
  assert.match(bannerSrc, /10 Interactive Labs/);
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
  const canvas = read('src/components/training/academy/LessonCanvas.jsx');
  for (const name of [
    'InlinePositionRangeHeatStrip',
    'InlineTurnRiverDecisionTree',
    'InlineTiltResetTimer',
  ]) {
    assert.match(widgets, new RegExp(`export function ${name}`), `missing ${name} export`);
    assert.match(canvas, new RegExp(name), `LessonCanvas must wire ${name}`);
  }
  assert.match(canvas, /0\.85/);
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
  const canvas = read('src/components/training/academy/LessonCanvas.jsx');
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
  for (const prefix of ['lesson-1-1-', 'lesson-2-1-', 'lesson-2-3-', 'lesson-3-3-']) {
    assert.match(canvas, new RegExp(prefix), `LessonCanvas must wire sandbox for ${prefix}`);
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

  // 3. Course Player mobile sticky bar, completion banner & streak shield celebration
  const coursePlayer = read('pages/hub/training/academy/[phaseId]/[courseId].js');
  assert.match(coursePlayer, /shieldConsumed/);
  assert.match(coursePlayer, /Streak Shield Activated/);
  assert.match(coursePlayer, /coursePct === 100/);
  assert.match(coursePlayer, /max-width:\s*768px/);

  // 4. Cheat Sheet active-recall quiz mode, 3-player side-pot splitter & cloud sync + Spoken Lingo Vault
  const cheatSheet = read('src/components/training/academy/CheatSheetDrawer.jsx');
  assert.match(cheatSheet, /Quiz Yourself/);
  assert.match(cheatSheet, /Side Pot 1/);
  assert.match(cheatSheet, /Uncalled Chips Returned/);
  assert.match(cheatSheet, /hydrateAcademyStudyNotes/);
  const lingoModal = read('src/components/training/academy/LingoEncyclopediaModal.jsx');
  assert.match(lingoModal, /speechSynthesis/);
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
  assert.match(dossier, /Overall Mastery: 45%/);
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

  const lessonCanvas = read('src/components/training/academy/LessonCanvas.jsx');
  assert.ok(!/import\s+[^;]*from\s+['"][^'"]*content\/academy\/lingo['"]/.test(lessonCanvas), 'LessonCanvas must lazy-load lingo.js instead of static import');
  assert.match(lessonCanvas, /useAcademyPrefs/);
  assert.match(lessonCanvas, /getLessonFontScale/);
  assert.match(lessonCanvas, /\/hub\/bankroll-manager/);
  assert.match(lessonCanvas, /\/hub\/poker-near-me\/lobby/);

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
  assert.match(verifyPage, /api\.qrserver\.com/);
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
