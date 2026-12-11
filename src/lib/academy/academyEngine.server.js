/**
 * ZERO-TO-HERO POKER ACADEMY — SERVER AUTHORITATIVE ENGINE
 * ═══════════════════════════════════════════════════════════════════════════
 * Pure, deterministic server logic for:
 *   - Stripping answer keys before client delivery (blind grading boundary)
 *   - Grading placement, course quizzes, phase boss exams, capstone & warmups
 *   - Computing 5-Pillar Readiness scores, phase unlocks & current Day (1-30)
 *   - Advancing Leitner spaced-repetition review intervals (1d -> 7d -> 21d -> 60d)
 *   - Computing streaks & automatic 1-day Streak Shield protection
 *   - Generating stable, verifiable graduation certificate codes
 *
 * Server-only module: never imported by browser bundles.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import crypto from 'node:crypto';
import {
  ACADEMY_BONUS_REWARDS,
  ACADEMY_PHASES,
  ACADEMY_PROVENANCE,
  ALL_LESSONS,
  CAPSTONE_EXAM,
  FIVE_PILLARS,
  getCourseById,
  getLessonMetaById,
  getPhaseById,
} from '../../content/academy/curriculum.js';
import { course2LessonHref, getCourse2LessonMeta } from '../../content/academy/course2/course2Curriculum.mjs';
import { getLessonContent } from '../../content/academy/lessonsIndex.js';
import { getCourse2LessonContent } from '../../content/academy/course2/course2Lessons.mjs';
import { buildLessonReaderPages, readerPageNarration } from '../../components/training/academy/lessonReaderPages.mjs';
import { ACADEMY_LINGO } from '../../content/academy/lingo.js';
import {
  hitByRiver,
  hitOnRiver,
  pct,
  requiredEquity,
  stackToPot,
} from '../learn/pokerMath.js';
import { DUEL_CODE_RE, normalizeDuelCode } from './duelContract.mjs';
import { ACADEMY_TESTOUT_PASS_PCT } from './courseOrder.mjs';
import { REVIEW_INTERVAL_DAYS } from './reviewSchedule.mjs';

export { DUEL_CODE_RE, normalizeDuelCode };

// Spaced review of missed questions and practice hands: a day, a week, three
// weeks, two months (src/lib/academy/reviewSchedule.mjs, shared with the UI).
export const LEITNER_INTERVAL_DAYS = REVIEW_INTERVAL_DAYS;

export function chicagoDateString(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Chicago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/**
 * Strip all grading secrets from a question before shipping it to the browser.
 * Enforces the Smarter.Poker blind-grading boundary.
 */
export function sanitizeQuestionForClient(question, learnerId) {
  if (!question || typeof question !== 'object') return null;
  const options = Array.isArray(question.options)
    ? question.options.map((opt) => ({
        id: String(opt.id),
        label: String(opt.label || opt.text || ''),
      }))
    : [];
  // Worked diagram captions and concept tags can contain the solution. The
  // cards, stacks and wager remain visible; coaching is returned after grading.
  const { caption: _solutionCaption, ...diagram } = question.visual || {};
  const hasDiagram = Object.keys(diagram).some(key => key !== 'type');
  const optionsForLearner = typeof learnerId === 'string' && learnerId.length
    ? fisherYates(options, makePrng(`${learnerId}:${question.id}`))
    : options;
  return {
    id: String(question.id),
    versionId: question.versionId,
    prompt: String(question.prompt || ''),
    category: question.category || null,
    visual: hasDiagram ? diagram : null,
    options: optionsForLearner,
  };
}

/**
 * Return the minimum passing percentage for a given assessment type.
 */
export function passThresholdFor(assessmentType) {
  if (assessmentType === 'course_quiz') return ACADEMY_PROVENANCE.coursePassPct;
  // A test-out skips the course's lessons, so it asks for more than the quiz.
  if (assessmentType === 'course_testout') return ACADEMY_TESTOUT_PASS_PCT;
  if (assessmentType === 'phase_exam') return ACADEMY_PROVENANCE.examPassPct;
  if (assessmentType === 'capstone') return ACADEMY_PROVENANCE.capstonePassPct;
  if (assessmentType === 'warmup') return 70;
  return 0; // placement always completes and routes the learner
}

function makePrng(seed) {
  if (seed === undefined || seed === null) {
    return () => crypto.randomBytes(4).readUInt32BE(0) / 0x100000000;
  }
  let h = 2166136261 >>> 0;
  const str = String(seed);
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fisherYates(items, rand) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Shuffle question order and each question's option order for a fresh attempt,
 * preserving every questionId and optionId for blind server grading.
 */
export function shuffleAssessmentForAttempt(questions, seed = null) {
  if (!Array.isArray(questions) || questions.length === 0) return [];
  const rand = makePrng(seed);
  const shuffledQuestions = fisherYates(questions, rand);
  return shuffledQuestions.map((q) => ({
    ...q,
    options: Array.isArray(q.options) ? fisherYates(q.options, rand) : [],
  }));
}

/**
 * Pick 5 balanced questions (one per lesson when available) from a 10-question
 * course bank for the Rapid Course Test-Out.
 */
export function selectCourseTestoutQuestions(courseQuestions, seed = null) {
  if (!Array.isArray(courseQuestions) || courseQuestions.length === 0) return [];
  const rand = makePrng(seed);
  const byLesson = new Map();
  for (const q of courseQuestions) {
    const key = q.reviewLessonId || q.id;
    if (!byLesson.has(key)) byLesson.set(key, []);
    byLesson.get(key).push(q);
  }
  const picked = [];
  for (const group of byLesson.values()) {
    const chosen = group[Math.floor(rand() * group.length)];
    if (chosen) picked.push(chosen);
    if (picked.length >= 5) break;
  }
  if (picked.length < 5) {
    const pickedIds = new Set(picked.map((q) => q.id));
    for (const q of fisherYates(courseQuestions, rand)) {
      if (!pickedIds.has(q.id)) {
        picked.push(q);
        pickedIds.add(q.id);
      }
      if (picked.length >= 5) break;
    }
  }
  return shuffleAssessmentForAttempt(picked.slice(0, 5), seed);
}

/**
 * Grade submitted answers exclusively against the authoritative server bank.
 */
export function gradeAssessment({ assessmentType, targetId, questions, submittedAnswers }) {
  const answerMap = new Map();
  if (Array.isArray(submittedAnswers)) {
    for (const item of submittedAnswers) {
      if (item && typeof item.questionId === 'string') {
        answerMap.set(item.questionId, String(item.selectedOptionId ?? ''));
      }
    }
  } else if (submittedAnswers && typeof submittedAnswers === 'object') {
    for (const [qid, optId] of Object.entries(submittedAnswers)) {
      answerMap.set(String(qid), String(optId ?? ''));
    }
  }

  const results = [];
  let correctCount = 0;

  for (const q of questions) {
    const selectedOptionId = answerMap.get(q.id) ?? null;
    const isCorrect = selectedOptionId !== null && selectedOptionId === q.correctOptionId;
    if (isCorrect) correctCount += 1;
    results.push({
      questionId: q.id,
      versionId: q.versionId,
      prompt: q.prompt,
      selectedOptionId,
      correctOptionId: q.correctOptionId,
      isCorrect,
      explanation: q.explanation,
      conceptTag: q.conceptTag,
      reviewLessonId: q.reviewLessonId || null,
      visual: q.visual || null,
      options: (q.options || []).map((o) => ({ id: o.id, label: o.label || o.text || '' })),
    });
  }

  const totalCount = questions.length;
  const scorePct = totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0;
  const threshold = passThresholdFor(assessmentType);
  const passed = assessmentType === 'placement' ? true : scorePct >= threshold;
  const conceptBreakdown = computeConceptBreakdown(results);

  return {
    assessmentType,
    targetId,
    correctCount,
    totalCount,
    scorePct,
    passThreshold: threshold,
    passed,
    conceptBreakdown,
    results,
  };
}

// The live table already has a UUID primary key. A per-draft ID is scoped
// to its account, target and bank and can be safely replayed after a lost response.
export function officialSubmissionReceiptId(userId, assessmentType, targetId, bankVersion, submissionId) {
  const bytes = crypto.createHash('sha256').update(JSON.stringify([userId, assessmentType, targetId, bankVersion, submissionId])).digest();
  bytes[6] = (bytes[6] & 0x0f) | 0x80;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.subarray(0, 16).toString('hex');
  return [hex.slice(0,8), hex.slice(8,12), hex.slice(12,16), hex.slice(16,20), hex.slice(20)].join('-');
}


export function matchesRecordedSelections(original, answers) {
  if (!Array.isArray(original) || original.length !== answers.length) return false;
  const submitted = new Map(answers.map(answer => [answer.questionId, answer]));
  return original.every(row => {
    const selected = submitted.get(row.questionId);
    return selected && row.versionId === selected.versionId && row.selectedOptionId === selected.selectedOptionId;
  });
}

/** Rebuild feedback from the delivered revision and its saved adjudication. */
export function restoreRecordedAssessment({ assessmentType, targetId, questions, receipt }) {
  const catalog = new Map(questions.map(question => [question.id, question]));
  const entries = Array.isArray(receipt.submitted_answers) ? receipt.submitted_answers : [];
  const results = entries.filter(entry => entry?.questionId && typeof entry.isCorrect === 'boolean').map(entry => {
    const current = catalog.get(entry.questionId);
    const exact = entry.versionId && entry.versionId === current?.versionId ? current : null;
    const selectedOptionId = entry.selectedOptionId ?? null;
    const options = entry.offeredOptions || exact?.options || (selectedOptionId
      ? [{ id: selectedOptionId, label: `Recorded Choice ${String(selectedOptionId).toUpperCase()}` }] : []);
    return {
      questionId: entry.questionId,
      versionId: entry.versionId || entry.questionId,
      prompt: entry.prompt || exact?.prompt || `Recorded Question ${entry.questionId}`,
      selectedOptionId,
      correctOptionId: entry.correctOptionId || exact?.correctOptionId || null,
      isCorrect: entry.isCorrect,
      explanation: entry.explanation || exact?.explanation || '',
      conceptTag: entry.conceptTag || exact?.conceptTag || 'recorded-assessment',
      reviewLessonId: entry.reviewLessonId || exact?.reviewLessonId || null,
      visual: entry.visual || exact?.visual || null,
      options: options.map(option => ({ id: option.id, label: option.label || option.text || '' })),
    };
  });
  return {
    assessmentType, targetId, correctCount: results.filter(row => row.isCorrect).length,
    totalCount: receipt.total_count, scorePct: receipt.score_pct,
    passThreshold: passThresholdFor(assessmentType), passed: true,
    conceptBreakdown: computeConceptBreakdown(results), results,
  };
}

/**
 * Group graded assessment results by conceptTag so learners see an instant
 * per-concept accuracy scorecard with remedial lesson jump links.
 */
export function computeConceptBreakdown(results = []) {
  const byTag = new Map();
  for (const r of results || []) {
    const tag = String(r.conceptTag || 'fundamentals').trim() || 'fundamentals';
    const prev = byTag.get(tag) || {
      conceptTag: tag,
      label: formatConceptLabel(tag),
      correctCount: 0,
      totalCount: 0,
      reviewLessonId: r.reviewLessonId || null,
    };
    prev.totalCount += 1;
    if (r.isCorrect) prev.correctCount += 1;
    if (!prev.reviewLessonId && r.reviewLessonId) prev.reviewLessonId = r.reviewLessonId;
    byTag.set(tag, prev);
  }
  return Array.from(byTag.values())
    .map((item) => {
      const lessonMeta = item.reviewLessonId ? getLessonMetaById(item.reviewLessonId) : null;
      return {
        ...item,
        accuracyPct: item.totalCount > 0 ? Math.round((item.correctCount / item.totalCount) * 100) : 0,
        courseHref: lessonMeta
          ? `/hub/training/academy/${lessonMeta.phaseId}/${lessonMeta.courseId}?lesson=${lessonMeta.id}`
          : course2LessonHref(item.reviewLessonId),
      };
    })
    .sort((a, b) => a.accuracyPct - b.accuracyPct || b.totalCount - a.totalCount);
}

/**
 * Determine recommended starting phase & unlocked phase from the 6-question
 * Diagnostic Placement Quiz.
 *   0-2 correct -> Phase 1 (True Zero)
 *   3-4 correct -> Phase 2 unlocked (Fast-track past basic rules)
 *   5-6 correct -> Phase 3 unlocked (Fast-track past rules + lingo/etiquette)
 */
export function placementRecommendation(correctCount, totalCount) {
  const pct = totalCount > 0 ? (correctCount / totalCount) * 100 : 0;
  if (correctCount >= 5 || pct >= 83) {
    return {
      recommendedPhase: 3,
      recommendedDay: 11,
      unlockedPhase: 3,
      tierLabel: 'Casual Player Fast-Track (Start At Phase 3: Preflop & Math)',
    };
  }
  if (correctCount >= 3 || pct >= 50) {
    return {
      recommendedPhase: 2,
      recommendedDay: 6,
      unlockedPhase: 2,
      tierLabel: 'Table-Ready Fast-Track (Start At Phase 2: Lingo & Casino Etiquette)',
    };
  }
  return {
    recommendedPhase: 1,
    recommendedDay: 1,
    unlockedPhase: 1,
    tierLabel: 'True Zero Track (Start At Phase 1, Day 1: Absolute Basics)',
  };
}

/**
 * Advance streak and apply automatic 1-day Streak Shield protection when the
 * user missed exactly one calendar day in America/Chicago.
 */
export function computeUpdatedStreak({
  currentStreak = 0,
  bestStreak = 0,
  streakShields = 1,
  lastActivityDate = null,
  todayDate = chicagoDateString(),
}) {
  if (lastActivityDate === todayDate) {
    return {
      streakDays: Math.max(1, currentStreak),
      bestStreakDays: Math.max(bestStreak, currentStreak, 1),
      streakShields,
      lastActivityDate: todayDate,
      shieldConsumed: false,
    };
  }

  let nextStreak = 1;
  let nextShields = streakShields;
  let shieldConsumed = false;

  if (lastActivityDate) {
    const prev = new Date(`${lastActivityDate}T12:00:00Z`);
    const curr = new Date(`${todayDate}T12:00:00Z`);
    const diffDays = Math.round((curr.getTime() - prev.getTime()) / (24 * 60 * 60 * 1000));
    if (diffDays === 1) {
      nextStreak = currentStreak + 1;
    } else if (diffDays === 2 && streakShields > 0 && currentStreak > 0) {
      nextStreak = currentStreak + 1;
      nextShields = streakShields - 1;
      shieldConsumed = true;
    } else {
      nextStreak = 1;
    }
  }

  return {
    streakDays: nextStreak,
    bestStreakDays: Math.max(bestStreak, nextStreak),
    streakShields: nextShields,
    lastActivityDate: todayDate,
    shieldConsumed,
  };
}

/**
 * Compute Leitner spaced-repetition next review state for a question.
 */
export function nextLeitnerState(existingRow, isCorrect, now = new Date()) {
  if (!isCorrect) {
    const nextReviewAt = new Date(now.getTime() + LEITNER_INTERVAL_DAYS[1] * 86400_000).toISOString();
    return {
      leitner_box: 1,
      miss_count: (existingRow?.miss_count || 0) + 1,
      next_review_at: nextReviewAt,
      mastered_at: null,
    };
  }
  const currentBox = existingRow?.leitner_box || 1;
  const nextBox = Math.min(4, currentBox + 1);
  if (currentBox >= 4) {
    return {
      leitner_box: 4,
      miss_count: existingRow?.miss_count || 1,
      next_review_at: now.toISOString(),
      mastered_at: now.toISOString(),
    };
  }
  const intervalDays = LEITNER_INTERVAL_DAYS[nextBox] || 7;
  return {
    leitner_box: nextBox,
    miss_count: existingRow?.miss_count || 1,
    next_review_at: new Date(now.getTime() + intervalDays * 86400_000).toISOString(),
    mastered_at: null,
  };
}

/**
 * Compute the 5-Pillar Readiness Dashboard scores (0-100 each) from verified
 * lesson progress and server-graded assessment attempts.
 *   - 50% weight: lessons completed in that phase (20 lessons per phase)
 *   - 25% weight: average best course quiz score in that phase
 *   - 25% weight: best phase boss exam score
 */
export function computeFivePillarReadiness({ completedLessonIds = new Set(), bestScoresByTarget = {} }) {
  return FIVE_PILLARS.map((pillar) => {
    const phase = getPhaseById(pillar.phaseId);
    if (!phase) {
      return { ...pillar, scorePct: 0, lessonsCompleted: 0, lessonsTotal: 0, examPassed: false };
    }
    const phaseLessons = phase.courses.flatMap((c) => c.lessons);
    const lessonsCompleted = phaseLessons.filter((l) => completedLessonIds.has(l.id)).length;
    const lessonRatio = phaseLessons.length > 0 ? lessonsCompleted / phaseLessons.length : 0;

    const courseQuizAvg =
      phase.courses.reduce((acc, c) => acc + (bestScoresByTarget[c.id]?.scorePct || 0), 0) /
      Math.max(1, phase.courses.length);

    const examBest = bestScoresByTarget[phase.examId] || null;
    const examScore = examBest?.scorePct || 0;

    const scorePct = Math.min(
      100,
      Math.round(lessonRatio * 50 + (courseQuizAvg / 100) * 25 + (examScore / 100) * 25)
    );

    return {
      ...pillar,
      scorePct,
      lessonsCompleted,
      lessonsTotal: phaseLessons.length,
      examScorePct: examScore,
      examPassed: Boolean(examBest?.passed),
    };
  });
}

/**
 * Find the next uncompleted lesson in unlocked phases so the user always has a
 * 1-tap "Continue Learning" action.
 */
export function computeNextRecommendedLesson({ completedLessonIds = new Set(), highestUnlockedPhase = 1 }) {
  for (const lesson of ALL_LESSONS) {
    if (lesson.phaseNumber > highestUnlockedPhase) continue;
    if (!completedLessonIds.has(lesson.id)) return lesson;
  }
  return ALL_LESSONS[ALL_LESSONS.length - 1] || null;
}

export function chicagoCalendarYear(date = new Date()) {
  return Number(chicagoDateString(date).slice(0, 4));
}

/**
 * Generate a deterministic-format, verifiable Graduation Certificate code
 * (e.g., SP-Z2H-2026-A9F4C2) using cryptographic randomness in America/Chicago.
 */
export function generateCertificateCode(yearOrDate = chicagoCalendarYear()) {
  const year =
    yearOrDate instanceof Date ? chicagoCalendarYear(yearOrDate) : yearOrDate;
  const token = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `SP-Z2H-${year}-${token}`;
}

/**
 * Resolve which milestone (if any) a passed assessment unlocks.
 */
export function milestoneForPassedAssessment(assessmentType, targetId) {
  if (assessmentType === 'capstone' && targetId === CAPSTONE_EXAM.id) {
    return {
      milestoneKey: CAPSTONE_EXAM.rewardActionKey,
      badgeSlug: CAPSTONE_EXAM.badgeSlug,
      badgeName: CAPSTONE_EXAM.badgeName,
      diamonds: CAPSTONE_EXAM.rewardDiamonds,
      unlocksPhase: 5,
      grantsGraduation: true,
    };
  }
  if (assessmentType === 'phase_exam') {
    const phase = ACADEMY_PHASES.find((p) => p.examId === targetId);
    if (!phase) return null;
    return {
      milestoneKey: phase.rewardActionKey,
      badgeSlug: phase.badgeSlug,
      badgeName: phase.badgeName,
      diamonds: phase.rewardDiamonds,
      unlocksPhase: Math.min(5, phase.number + 1),
      grantsGraduation: false,
    };
  }
  return null;
}

/**
 * Bonus Diamond rewards earned by a passed assessment, in addition to any
 * phase or capstone milestone. Each one is keyed by its course or exam so it
 * can be paid once per target, ever.
 */
export function bonusRewardsForAssessment(assessmentType, targetId, graded) {
  const rewards = [];
  if (!graded?.passed) return rewards;
  // A passed test-out counts as passing the course quiz. Both share one
  // milestone key and one ledger reference, so the course pays once, ever.
  if ((assessmentType === 'course_quiz' || assessmentType === 'course_testout') && getCourseById(targetId)) {
    const r = ACADEMY_BONUS_REWARDS.courseComplete;
    rewards.push({ actionKey: r.actionKey, milestoneKey: `${r.actionKey}:${targetId}`, badgeSlug: r.badgeSlug,
      badgeName: r.label, diamonds: r.diamonds, targetId });
  }
  const examTarget = assessmentType === 'capstone' ? targetId === CAPSTONE_EXAM.id :
    assessmentType === 'phase_exam' && ACADEMY_PHASES.some(p => p.examId === targetId);
  if (examTarget && graded.totalCount > 0 && graded.correctCount === graded.totalCount) {
    const r = ACADEMY_BONUS_REWARDS.perfectExam;
    rewards.push({ actionKey: r.actionKey, milestoneKey: `${r.actionKey}:${targetId}`, badgeSlug: r.badgeSlug,
      badgeName: r.label, diamonds: r.diamonds, targetId });
  }
  return rewards;
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const SORTED_LINGO_FOR_MATCH = [...ACADEMY_LINGO].sort((a, b) => b.term.length - a.term.length);

function matchesWholePhrase(haystack, phrase) {
  const clean = String(phrase || '').trim().toLowerCase();
  if (clean.length < 2) return false;
  const re = new RegExp(`(?<![a-z0-9])${escapeRegex(clean)}(?![a-z0-9])`, 'i');
  return re.test(haystack);
}

const GENERIC_STREET_SLUGS = new Set(['flop', 'turn', 'river', 'preflop', 'pot', 'bet', 'call', 'fold', 'raise', 'check']);

const FOLLOW_UP_PREFIXES = Object.freeze({
  exampleHand: /^show me an example hand for:\s*/i,
  quizMe: /^quiz me on this concept:\s*/i,
  oneSentence: /^explain in 1 sentence:\s*/i,
});

function firstCleanSentence(text, fallback) {
  const cleaned = String(text || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[\u2013\u2014]/g, '-')
    .trim();
  if (!cleaned) return fallback;
  const match = cleaned.match(/^[^.!?]+[.!?]/);
  return match ? match[0].trim() : `${cleaned.replace(/[.!?]*$/, '')}.`;
}

function findMatchingLingo(topicLower) {
  if (!topicLower || topicLower.length >= 140) return null;
  const wordCount = topicLower.split(/\s+/).length;
  return (
    SORTED_LINGO_FOR_MATCH.find((entry) => {
      if (GENERIC_STREET_SLUGS.has(entry.slug) && wordCount > 4) return false;
      const baseTerm = entry.term.replace(/\s*\([^)]*\)\s*/g, '').trim();
      const slugWords = entry.slug.replace(/-/g, ' ');
      return (
        matchesWholePhrase(topicLower, entry.term) ||
        (baseTerm.length >= 3 && matchesWholePhrase(topicLower, baseTerm)) ||
        (slugWords.length >= 3 && matchesWholePhrase(topicLower, slugWords))
      );
    }) || null
  );
}

/**
 * The reader page a learner is asking about, built on the server from the
 * lesson itself (never from text the browser sends): its title and its
 * narration, the same words the page voice reads aloud.
 */
export function readerPageContext(lessonId, pageIndex) {
  const index = pageIndex;
  if (typeof lessonId !== 'string' || !Number.isInteger(index) || index < 0 || index > 200) return null;
  const lesson = getLessonContent(lessonId) || getCourse2LessonContent(lessonId);
  if (!lesson) return null;
  const page = buildLessonReaderPages(lesson)[index];
  // Teaching pages only: a check or quiz page's text would walk toward its answer.
  if (!page || page.kind !== 'teaching') return null;
  const text = readerPageNarration(page, 'en').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  return { pageIndex: index, title: String(page.title || lesson.headline || '').trim(), text };
}

/** Up to `limit` glossary terms the page text uses, longest first. */
function lingoTermsIn(textLower, limit = 2) {
  const found = [];
  for (const entry of SORTED_LINGO_FOR_MATCH) {
    if (GENERIC_STREET_SLUGS.has(entry.slug)) continue;
    const baseTerm = entry.term.replace(/\s*\([^)]*\)\s*/g, '').trim();
    if (baseTerm.length >= 3 && matchesWholePhrase(textLower, baseTerm) && !found.some((f) => f.slug === entry.slug)) {
      found.push(entry);
      if (found.length >= limit) break;
    }
  }
  return found;
}

/** A plain-words answer about one reader page. */
export function buildPageAnswer(pageContext, phase = 1) {
  const plain = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const sentences = (pageContext.text.match(/[^.!?]+[.!?]+/g) || [pageContext.text]).map((sentence) => sentence.trim())
    .filter((sentence, i) => !(i === 0 && plain(sentence) === plain(pageContext.title)));
  const gist = sentences.slice(0, 3).join(' ');
  const terms = lingoTermsIn(pageContext.text.toLowerCase());
  const glossary = terms.map((t) => `**${t.term}:** ${t.shortDef}`).join('\n');
  return {
    reply: `**This Page In Plain Words: ${pageContext.title}**\n${gist}` + (glossary ? `\n\n**Words On This Page:**\n${glossary}` : ''),
    phaseGuard: `About page ${pageContext.pageIndex + 1} of this lesson · Phase ${phase} beginner level.`,
    page: { index: pageContext.pageIndex, title: pageContext.title },
    suggestedPrompts: [
      'Explain this page like I am brand new',
      'Give me an example hand for this page',
      'What is the #1 beginner mistake here?',
    ],
  };
}

function classifyTopicDomain(topicLower) {
  if (/pot odd|rule of 4|outs|equity|flush draw|straight draw|call or fold/.test(topicLower)) {
    return 'pot_odds';
  }
  if (/flush|straight|kicker|beat|tie|split|chop|odd chip|counterfeit|wheel/.test(topicLower)) {
    return 'hand_rankings';
  }
  if (/one[- ]?chip|string bet|out of turn|muck|slowroll|etiquette|floor|angle|verbal/.test(topicLower)) {
    return 'etiquette';
  }
  if (/multi[- ]?way|4[- ]?way|limped pot|isolat/.test(topicLower)) {
    return 'multiway';
  }
  if (/limp|position|button|utg|open|raise first|tight/.test(topicLower)) {
    return 'position';
  }
  if (/\bplo\b|omaha|four cards|4 cards|two hole cards/.test(topicLower)) {
    return 'plo';
  }
  if (/\bspr\b|stack[- ]?to[- ]?pot|commit/.test(topicLower)) {
    return 'spr';
  }
  if (/bankroll|variance|downswing|tilt|buy[- ]?in|bad beat|stop[- ]?loss/.test(topicLower)) {
    return 'bankroll';
  }
  if (/bluff|semi[- ]?bluff|value bet|c[- ]?bet|continuation|calling station/.test(topicLower)) {
    return 'bluff_cbet';
  }
  return 'general';
}

function buildExampleHandFollowUp({ topicDisplay, domain, matchedLingo, content, meta, phase }) {
  const halfPotNeed = pct(requiredEquity(50, 100), 1);
  const flushTurn = pct(hitOnRiver(9), 1);
  const lowSpr = stackToPot(150, 50).toFixed(1);

  if (domain === 'pot_odds') {
    return {
      reply:
        `**Example Hand (Pot Odds & Rule of 4 & 2):**\n` +
        `• **Your cards:** A♥ 9♥. The board is K♥ 7♥ 2♣ 4♦. One card remains.\n` +
        `• **The bet:** Your opponent goes all-in for 50 chips into a pot of 100. A call would make the final pot 200.\n` +
        `• **The math:** For this exercise, assume each of the nine unseen hearts wins and every other river loses. Your chance to win is 9 in 46, or ${flushTurn}.\n` +
        `• **Your choice:** Fold. Paying 50 to contest 200 requires ${halfPotNeed} equity before rake. The draw falls short.`,
      phaseGuard: `Example Hand · Computed via pokerMath.js · Phase ${phase}.`,
      suggestedPrompts: [
        `Quiz me on this concept: ${topicDisplay}`,
        `Explain in 1 sentence: ${topicDisplay}`,
        'What are dirty outs?',
      ],
    };
  }
  if (domain === 'hand_rankings') {
    return {
      reply:
        `**Example Hand (Best 5-Card Hand & Kickers):**\n` +
        `• **Preflop:** You open A♠ K♦ on the Button; Big Blind calls with A♥ J♣.\n` +
        `• **Board:** A♣ 8♦ 8♠ 4♣ 2♥ (Pot 60).\n` +
        `• **Showdown:** Both players make Two Pair (Aces and Eights), so the 5th card breaks the tie. Your 5-card hand is A-A-8-8-**K**, beating A-A-8-8-**J**.\n` +
        `• **Winning Play:** Never split a pot unnecessarily: always count the exact best 5 cards and check the kicker.`,
      phaseGuard: `Example Hand · Hand Rankings · Phase ${phase}.`,
      suggestedPrompts: [
        `Quiz me on this concept: ${topicDisplay}`,
        `Explain in 1 sentence: ${topicDisplay}`,
        'How does counterfeited two-pair happen?',
      ],
    };
  }
  if (domain === 'etiquette') {
    return {
      reply:
        `**Example Hand (Verbal-First & One-Chip Rule):**\n` +
        `• **Spot:** Live 1/2 cash game. Under The Gun opens to 10 chips.\n` +
        `• **Mistake To Avoid:** Silently tossing a single 25-chip across the line counts as a **Call of 10**, NOT a raise to 25 (One-Chip Rule).\n` +
        `• **Winning Play:** Clearly announce **"Raise to 25"** *before* touching chips, then place the 25-chip forward in one smooth motion. Verbal-first protects you from both the One-Chip Rule and String Bets.`,
      phaseGuard: `Example Hand · Live TDA Etiquette · Phase ${phase}.`,
      suggestedPrompts: [
        `Quiz me on this concept: ${topicDisplay}`,
        `Explain in 1 sentence: ${topicDisplay}`,
        'Who shows their cards first at showdown?',
      ],
    };
  }
  if (domain === 'multiway') {
    return {
      reply:
        `**Example Hand (Isolation Raising Multiway Limpers):**\n` +
        `• **Preflop:** Two players limp for 2 chips each in a 1/2 game. You look down at A♠ Q♠ on the Button.\n` +
        `• **The Math:** Standard live open (3 BB = 6) + 1 BB per limper (+4) = **10 chips** (5 BB).\n` +
        `• **Flop (Pot 23, heads-up in position):** Q♦ 7♣ 3♠. One limper called and checks.\n` +
        `• **Winning Play:** Bet 14 for clean value. Isolating preflop turned a messy 4-way pot into a profitable heads-up pot in position.`,
      phaseGuard: `Example Hand · Multiway & Isolation · Phase ${phase}.`,
      suggestedPrompts: [
        `Quiz me on this concept: ${topicDisplay}`,
        `Explain in 1 sentence: ${topicDisplay}`,
        'Explain SPR (Stack-To-Pot Ratio) simply',
      ],
    };
  }
  if (domain === 'position') {
    return {
      reply:
        `**Example Hand (Button Positional Advantage):**\n` +
        `• **Preflop:** Folded to you on the Button with K♠ J♠; you open to 2.5 BB and only the Big Blind calls.\n` +
        `• **Flop (Pot 5.5 BB):** K♦ 8♣ 3♥. Big Blind checks to you.\n` +
        `• **Why Position Prints Chips:** Because you act last on every street, you see their check first, control the pot size, bet 2 BB for thin value on the flop, and get to check back weak turns for free.\n` +
        `• **Winning Play:** Open wider on the Button and stay tight Under The Gun.`,
      phaseGuard: `Example Hand · Seat Position · Phase ${phase}.`,
      suggestedPrompts: [
        `Quiz me on this concept: ${topicDisplay}`,
        `Explain in 1 sentence: ${topicDisplay}`,
        'Why should I fold 75% of hands preflop?',
      ],
    };
  }
  if (domain === 'plo') {
    return {
      reply:
        `**Example Hand (PLO Must-Use-Exactly-Two Rule):**\n` +
        `• **Your 4 Hole Cards:** A♠ K♦ Q♣ 9♥ (only ONE spade).\n` +
        `• **Board:** J♠ 8♠ 4♠ 2♠ 7♦ (four spades on the board).\n` +
        `• **Showdown Reality:** In Holdem, A♠ makes the nut flush. In PLO, you MUST use **exactly two** hole cards and **exactly three** board cards, so you have **ZERO flush** (only Ace-high!).\n` +
        `• **Winning Play:** Always verify two matching suits in your hand before calling big bets on four-flush PLO boards.`,
      phaseGuard: `Example Hand · PLO Rules · Phase ${phase}.`,
      suggestedPrompts: [
        `Quiz me on this concept: ${topicDisplay}`,
        `Explain in 1 sentence: ${topicDisplay}`,
        'Explain SPR (Stack-To-Pot Ratio) simply',
      ],
    };
  }
  if (domain === 'spr') {
    return {
      reply:
        `**Example Hand (Low SPR Commitment):**\n` +
        `• **Preflop:** You 3-bet A♠ A♣ on the Button to 25 chips; Cutoff calls (175 effective stacks).\n` +
        `• **Flop (Pot 50, Stack Behind 150):** Q♦ 8♠ 4♣. SPR = 150 / 50 = **${lowSpr}**.\n` +
        `• **Why SPR Decides The Hand:** At SPR under 4, overpairs and Top Pair Top Kicker are committed. You bet 20 flop, 45 turn, and smoothly jam 85 on the river.\n` +
        `• **Winning Play:** Stack off confidently with strong one-pair hands at low SPR, and slow down with one pair at SPR 9+.`,
      phaseGuard: `Example Hand · SPR Math · Phase ${phase}.`,
      suggestedPrompts: [
        `Quiz me on this concept: ${topicDisplay}`,
        `Explain in 1 sentence: ${topicDisplay}`,
        'When should I c-bet vs check back on the flop?',
      ],
    };
  }
  if (domain === 'bankroll') {
    return {
      reply:
        `**Example Hand (Variance & Process Over Results):**\n` +
        `• **Preflop:** You get all-in preflop for 100 BB with A♠ A♥ against K♦ K♣ (you are an 82% favorite).\n` +
        `• **Board:** K♠ 9♣ 4♦ 2♥ 7♠. Villain spikes a 2-out King and wins the pot.\n` +
        `• **The Math:** Even an 82% favorite loses nearly 1 out of 5 times. With a 30-buy-in cushion and a 3-buy-in stop-loss, one cooler never threatens your game.\n` +
        `• **Winning Play:** Grade the preflop decision as A+, take a 60-second breath, and never chase losses.`,
      phaseGuard: `Example Hand · Bankroll & Tilt Control · Phase ${phase}.`,
      suggestedPrompts: [
        `Quiz me on this concept: ${topicDisplay}`,
        `Explain in 1 sentence: ${topicDisplay}`,
        'How do I beat a calling station?',
      ],
    };
  }
  if (domain === 'bluff_cbet') {
    return {
      reply:
        `**Example Hand (Dry-Board C-Bet vs. Semi-Bluff):**\n` +
        `• **Preflop:** You open A♠ Q♠ from the Cutoff (2.5 BB); Big Blind calls.\n` +
        `• **Flop (Pot 5.5 BB):** K♠ 7♠ 2♦. Big Blind checks.\n` +
        `• **Why Betting Works:** You hold the nut flush draw (nine unseen spades) plus an Ace overcard on a board that hits your preflop raising range hard.\n` +
        `• **Winning Play:** Bet 2 BB (about 36% of the pot) as a high-equity semi-bluff: you either win the pot immediately or draw to the nuts if called.`,
      phaseGuard: `Example Hand · Postflop C-Bet & Semi-Bluff · Phase ${phase}.`,
      suggestedPrompts: [
        `Quiz me on this concept: ${topicDisplay}`,
        `Explain in 1 sentence: ${topicDisplay}`,
        'Explain pot odds and the Rule of 4 and 2',
      ],
    };
  }
  if (matchedLingo) {
    return {
      reply:
        `**Example Hand For ${matchedLingo.term}:**\n` +
        `• **Concept:** ${matchedLingo.shortDef}\n` +
        `• **At The Felt:** ${matchedLingo.example}\n` +
        `• **Habit Check:** Pause before acting, confirm your seat and pot size, and apply **${matchedLingo.term}** deliberately instead of guessing.`,
      phaseGuard: `Example Hand · Lingo Application · Phase ${phase}.`,
      suggestedPrompts: [
        `Quiz me on this concept: ${topicDisplay}`,
        `Explain in 1 sentence: ${topicDisplay}`,
        'Give me the #1 beginner mistake to avoid here',
      ],
    };
  }
  if (content) {
    return {
      reply:
        `**Example Hand For "${content.headline}":**\n` +
        `• **Setup:** 6-max 100 BB table, you are on the Button holding A♠ Q♦ after folded action, opening to 2.5 BB and facing a Big Blind call (Pot 5.5 BB).\n` +
        `• **Key Spot:** On a Q♣ 8♦ 3♠ flop, apply this lesson's core rule: ${firstCleanSentence(content.summary, content.headline)}\n` +
        `• **Avoid The Trap:** ${firstCleanSentence(content.beginnerTrap, 'Do not guess without checking pot size and position.')}\n` +
        `• **Winning Play:** ${firstCleanSentence(content.proTip, 'Bet clearly for value and protect your stack.')}`,
      phaseGuard: `Example Hand · ${meta?.courseNumber || `Phase ${phase}`}.`,
      suggestedPrompts: [
        `Quiz me on this concept: ${topicDisplay}`,
        `Explain in 1 sentence: ${topicDisplay}`,
        'What is the #1 beginner mistake to avoid here?',
      ],
    };
  }
  return {
    reply:
      `**Example Hand (Core ABC Winning Blueprint):**\n` +
      `• **Preflop:** Folded to you on the Button with A♠ K♦. Open to 2.5 BB; Big Blind calls.\n` +
      `• **Flop (Pot 5.5 BB):** K♣ 7♦ 2♠ (dry board). Big Blind checks. You c-bet 2 BB (33% pot) for value.\n` +
      `• **Turn (Pot 9.5 BB):** 4♥ (safe brick). Big Blind checks. You bet 6 BB for clean value.\n` +
      `• **Winning Play:** Position + strong starting hand + disciplined value sizing wins steadily without fancy bluffs.`,
    phaseGuard: `Example Hand · Phase ${phase} Foundations.`,
    suggestedPrompts: [
      `Quiz me on this concept: ${topicDisplay}`,
      `Explain in 1 sentence: ${topicDisplay}`,
      'Explain pot odds and the Rule of 4 and 2',
    ],
  };
}

function buildQuizMeFollowUp({ topicDisplay, domain, matchedLingo, content, meta, phase }) {
  const halfPotNeed = pct(requiredEquity(50, 100), 1);

  if (domain === 'pot_odds') {
    return {
      reply:
        `**Quick Check (Pot Odds & Outs):**\n` +
        `On the turn, assume exactly nine of the 46 unseen cards win for you. The pot is 100 chips and your opponent goes all-in for 50. What does the price tell you?\n` +
        `A) Call because there are two more cards to come\n` +
        `B) Fold because nine chances in 46 is less than the ${halfPotNeed} needed to call\n` +
        `C) Call because all flush draws have 50% equity\n` +
        `D) Raise to get a cheaper river\n\n` +
        `**Answer Key:** **B**. One river remains. The call risks 50 for a final pot of 200. You win about one time in five and need one in four before rake.`,
      phaseGuard: `Mini Quiz · pokerMath.js Verified · Phase ${phase}.`,
      suggestedPrompts: [
        `Show me an example hand for: ${topicDisplay}`,
        `Explain in 1 sentence: ${topicDisplay}`,
        'What are dirty outs?',
      ],
    };
  }
  if (domain === 'hand_rankings') {
    return {
      reply:
        `**Quick Check (Best 5-Card Hand):**\n` +
        `Board is K♠ K♦ 9♣ 9♥ 4♠. Player 1 holds A♣ 2♣ and Player 2 holds Q♦ J♦. Who wins the pot?\n` +
        `A) Split pot because the board has two pair\n` +
        `B) Player 2 because Q and J are both higher than 2\n` +
        `C) Player 1 because their best 5-card hand is K-K-9-9-A, beating K-K-9-9-Q\n` +
        `D) Player 2 because diamonds outrank clubs\n\n` +
        `**Answer Key:** **C**. Both players use the board's Kings and Nines, so the single highest fifth card (Ace kicker vs. Queen kicker) wins the entire pot.`,
      phaseGuard: `Mini Quiz · Hand Rankings · Phase ${phase}.`,
      suggestedPrompts: [
        `Show me an example hand for: ${topicDisplay}`,
        `Explain in 1 sentence: ${topicDisplay}`,
        'Why does a Flush beat a Straight?',
      ],
    };
  }
  if (domain === 'etiquette') {
    return {
      reply:
        `**Quick Check (Live Casino Rules):**\n` +
        `Facing a 10-chip bet in a live cardroom, you silently toss one green 25-chip across the line without saying a word. What is the official TDA ruling?\n` +
        `A) Automatic raise to 25\n` +
        `B) Official Call of 10 (change returned) under the One-Chip Rule\n` +
        `C) Your hand is declared dead\n` +
        `D) You may choose whether it is a call or raise afterward\n\n` +
        `**Answer Key:** **B**. Under the One-Chip Rule, silently dropping a single oversized chip facing a bet ALWAYS counts as a Call unless you announce "Raise" first.`,
      phaseGuard: `Mini Quiz · TDA Rules · Phase ${phase}.`,
      suggestedPrompts: [
        `Show me an example hand for: ${topicDisplay}`,
        `Explain in 1 sentence: ${topicDisplay}`,
        'How do I prevent an accidental String Bet?',
      ],
    };
  }
  if (domain === 'multiway') {
    return {
      reply:
        `**Quick Check (Multiway & Limped Pots):**\n` +
        `Four players see a cheap limped flop of J♣ 9♦ 6♣ and you missed completely with A♠ 4♦. What is the best default play?\n` +
        `A) Fire a huge pot-sized bluff to push all 3 players out\n` +
        `B) Check and give up without burning chips into 3 opponents\n` +
        `C) Min-bet to see where you are at\n` +
        `D) Move all-in immediately\n\n` +
        `**Answer Key:** **B**. In 4-way pots, someone almost always connected with the flop or a strong draw. Save your bluffs for heads-up spots and focus on clean value multiway.`,
      phaseGuard: `Mini Quiz · Multiway Pots · Phase ${phase}.`,
      suggestedPrompts: [
        `Show me an example hand for: ${topicDisplay}`,
        `Explain in 1 sentence: ${topicDisplay}`,
        'Explain SPR (Stack-To-Pot Ratio) simply',
      ],
    };
  }
  if (domain === 'position') {
    return {
      reply:
        `**Quick Check (Position & Preflop Discipline):**\n` +
        `Why is the Dealer Button (BTN) the most profitable seat at a poker table?\n` +
        `A) The Button gets dealt higher cards mathematically\n` +
        `B) The Button never has to post blinds in any hand\n` +
        `C) The Button acts LAST on the flop, turn, and river with maximum information\n` +
        `D) The Button always wins ties automatically\n\n` +
        `**Answer Key:** **C**. Acting last on every postflop street lets you see opponents' actions before committing chips, control pot sizes, and extract thinner value.`,
      phaseGuard: `Mini Quiz · Seat Position · Phase ${phase}.`,
      suggestedPrompts: [
        `Show me an example hand for: ${topicDisplay}`,
        `Explain in 1 sentence: ${topicDisplay}`,
        'What hands should I play from Under The Gun?',
      ],
    };
  }
  if (domain === 'plo') {
    return {
      reply:
        `**Quick Check (Pot-Limit Omaha Rule):**\n` +
        `In PLO, you hold A♠ K♥ Q♦ J♣ and the board runs out 9♠ 7♠ 4♠ 2♠ 8♣. What is your hand?\n` +
        `A) Nut Ace-High Flush\n` +
        `B) Straight\n` +
        `C) Ace-High only (NO flush, because you only hold one spade)\n` +
        `D) Two Pair\n\n` +
        `**Answer Key:** **C**. PLO requires using EXACTLY two hole cards and EXACTLY three board cards. With only one spade in your hand, you cannot make a flush.`,
      phaseGuard: `Mini Quiz · PLO Transition · Phase ${phase}.`,
      suggestedPrompts: [
        `Show me an example hand for: ${topicDisplay}`,
        `Explain in 1 sentence: ${topicDisplay}`,
        'Explain SPR (Stack-To-Pot Ratio) simply',
      ],
    };
  }
  if (domain === 'spr') {
    return {
      reply:
        `**Quick Check (Stack-To-Pot Ratio):**\n` +
        `The flop pot is 50 chips and the smaller remaining stack is 150 chips (SPR = 3). You hold A♠ Q♦ on Q♣ 7♥ 2♠. How should you plan the hand?\n` +
        `A) Check-fold because one pair is never good\n` +
        `B) Play confidently for all chips because Top Pair Top Kicker is strong at SPR 3\n` +
        `C) Always check down all three streets\n` +
        `D) Fold to any bet over 10 chips\n\n` +
        `**Answer Key:** **B**. Low SPR (under 4) commits strong one-pair hands like Overpairs and Top Pair Top Kicker, whereas high SPR (9+) requires Two Pair or better to stack off.`,
      phaseGuard: `Mini Quiz · SPR Strategy · Phase ${phase}.`,
      suggestedPrompts: [
        `Show me an example hand for: ${topicDisplay}`,
        `Explain in 1 sentence: ${topicDisplay}`,
        'When should I c-bet vs check back on the flop?',
      ],
    };
  }
  if (domain === 'bankroll') {
    return {
      reply:
        `**Quick Check (Bankroll & Tilt Discipline):**\n` +
        `You play great poker for an hour, get all-in as an 80% favorite twice, and lose both hands. What is the winning pro response?\n` +
        `A) Move up in stakes immediately to win the chips back faster\n` +
        `B) Start bluffing every hand to punish the table\n` +
        `C) Respect your stop-loss, review decision quality, and end the session calm if tilt creeps in\n` +
        `D) Abandon pot odds math because cards are random\n\n` +
        `**Answer Key:** **C**. Short-term variance makes even 80% favorites lose sometimes. Protecting your stop-loss and grading process over outcomes is how winners survive swings.`,
      phaseGuard: `Mini Quiz · Bankroll & Mindset · Phase ${phase}.`,
      suggestedPrompts: [
        `Show me an example hand for: ${topicDisplay}`,
        `Explain in 1 sentence: ${topicDisplay}`,
        'How do I beat a calling station?',
      ],
    };
  }
  if (domain === 'bluff_cbet') {
    return {
      reply:
        `**Quick Check (Exploits & Value Betting):**\n` +
        `You are heads-up against a loose Calling Station who hates folding any pair. You miss your draw on the river. What is the highest-EV play?\n` +
        `A) Fire a huge river bluff to force them off bottom pair\n` +
        `B) Check and give up, saving your big bets for value hands against Calling Stations\n` +
        `C) Min-bet every river with zero equity\n` +
        `D) Slow-play all your monsters and bluff all your misses\n\n` +
        `**Answer Key:** **B**. Never pure-bluff a Calling Station: print chips by value-betting strong hands relentlessly and giving up missed draws cheaply.`,
      phaseGuard: `Mini Quiz · Postflop Blueprint · Phase ${phase}.`,
      suggestedPrompts: [
        `Show me an example hand for: ${topicDisplay}`,
        `Explain in 1 sentence: ${topicDisplay}`,
        'Explain SPR (Stack-To-Pot Ratio) simply',
      ],
    };
  }
  if (content?.quickCheck && Array.isArray(content.quickCheck.options) && content.quickCheck.options.length >= 2) {
    const { options, answerIndex, prompt, feedback } = content.quickCheck;
    const correctLetter = String.fromCharCode(65 + answerIndex);
    const optLines = options.map((opt, idx) => `${String.fromCharCode(65 + idx)}) ${opt}`).join('\n');
    return {
      reply:
        `**Quick Check (${content.headline}):**\n` +
        `${prompt}\n` +
        `${optLines}\n\n` +
        `**Answer Key:** **${correctLetter}**. ${feedback}`,
      phaseGuard: `Mini Quiz · ${meta?.courseNumber || `Phase ${phase}`}.`,
      suggestedPrompts: [
        `Show me an example hand for: ${topicDisplay}`,
        `Explain in 1 sentence: ${topicDisplay}`,
        'What is the #1 beginner mistake to avoid here?',
      ],
    };
  }
  if (matchedLingo) {
    return {
      reply:
        `**Quick Check (${matchedLingo.term}):**\n` +
        `Which description accurately matches **${matchedLingo.term}** at the poker table?\n` +
        `A) ${matchedLingo.shortDef}\n` +
        `B) A mandatory rule that forces every player to show both hole cards after folding\n` +
        `C) A house bonus paid only when spades beat hearts in a tie\n` +
        `D) Always limping from Under The Gun with any two suited cards\n\n` +
        `**Answer Key:** **A**. Example at the table: ${matchedLingo.example}`,
      phaseGuard: `Mini Quiz · Lingo Check · Phase ${phase}.`,
      suggestedPrompts: [
        `Show me an example hand for: ${topicDisplay}`,
        `Explain in 1 sentence: ${topicDisplay}`,
        'Give me the #1 beginner mistake to avoid here',
      ],
    };
  }
  return {
    reply:
      `**Quick Check (Zero-To-Hero Fundamentals):**\n` +
      `Which single habit improves a beginner's long-term win rate the fastest?\n` +
      `A) Playing 60% of starting hands so you do not get bored\n` +
      `B) Raising first in with disciplined seat-based ranges instead of open-limping\n` +
      `C) Bluffing into four callers on wet boards\n` +
      `D) Judging every decision strictly by whether you won that single pot\n\n` +
      `**Answer Key:** **B**. Tight-aggressive preflop discipline eliminates most expensive beginner mistakes before the flop is even dealt.`,
    phaseGuard: `Mini Quiz · Phase ${phase} Foundations.`,
    suggestedPrompts: [
      `Show me an example hand for: ${topicDisplay}`,
      `Explain in 1 sentence: ${topicDisplay}`,
      'Explain pot odds and the Rule of 4 and 2',
    ],
  };
}

function buildOneSentenceFollowUp({ topicDisplay, domain, matchedLingo, content, meta, phase }) {
  const halfPotNeed = pct(requiredEquity(50, 100), 1);

  const byDomain = {
    pot_odds: `A half-pot all-in requires ${halfPotNeed} equity before rake; estimate clean outs times two with one card to come or times four with two cards guaranteed.`,
    hand_rankings: `Every player builds the single strongest 5-card hand from their 2 hole cards and 5 board cards, with Flush beating Straight, kickers breaking ties, and suits never breaking ties.`,
    etiquette: `Announce your action verbally before touching chips, keep your cards protected, and speak up for the Floor whenever anything at a live table feels unclear.`,
    multiway: `Raise to isolate limpers with strong hands preflop, and postflop bet your strong value hands big while cutting pure bluffs near zero against three or more callers.`,
    position: `Act last from the Button as often as possible and raise first in with tighter early-position ranges instead of open-limping into multiway traps.`,
    plo: `In Pot-Limit Omaha you must always use exactly two of your four hole cards and exactly three of the five board cards, so never mistake a single suited card for a flush.`,
    spr: `Stack-To-Pot Ratio (effective stack divided by flop pot) tells you to commit strong one-pair hands at low SPR under 4 and exercise caution with single pairs at high SPR of 9 or more.`,
    bankroll: `Keep a 25 to 30 buy-in study cushion and a strict 3-buy-in stop-loss so normal short-term card variance never pushes you into tilt.`,
    bluff_cbet: `Bet either for value so worse hands call or as a high-equity semi-bluff with two ways to win, using small c-bets on dry boards and zero pure bluffs against calling stations.`,
  };

  let oneSentence = byDomain[domain] || null;
  if (!oneSentence && matchedLingo) {
    oneSentence = firstCleanSentence(
      `${matchedLingo.term} means ${matchedLingo.shortDef.charAt(0).toLowerCase()}${matchedLingo.shortDef.slice(1)}`,
      `${matchedLingo.term} is a core poker term you will hear at live and online tables.`
    );
  }
  if (!oneSentence && content) {
    oneSentence = firstCleanSentence(content.summary || content.proTip, `${content.headline} builds repeatable winning decisions street by street.`);
  }
  if (!oneSentence) {
    oneSentence = `Play tight-aggressive ranges in position, compare your outs to pot odds before calling draws, and judge every hand by decision quality rather than one river card.`;
  }

  return {
    reply: oneSentence,
    phaseGuard: `1-Sentence Takeaway · ${meta?.courseNumber || `Phase ${phase}`}.`,
    suggestedPrompts: [
      `Show me an example hand for: ${topicDisplay}`,
      `Quiz me on this concept: ${topicDisplay}`,
      'What is the #1 beginner mistake to avoid here?',
    ],
  };
}

/**
 * Pure Phase-Locked "Explain Like I'm Brand New" Jarvis Beginner Tutor engine.
 * Uses strict word-boundary lingo matching (preventing short-slug false matches
 * like "co" inside "count" or generic words like "flop" hijacking math questions)
 * and live pokerMath.js calculations.
 */
/**
 * What kind of reply buildBeginnerAnswer gave, for the Ask About This Page
 * question log: 'page' (the page in plain words), 'lesson_summary' (a general
 * summary of the lesson), 'none' (nothing matched) or 'specific' (a handler
 * that answers the question itself: a glossary term, a topic, a trap, a myth).
 */
export function answerKindFor(answer) {
  if (!answer || typeof answer !== 'object') return 'none';
  if (answer.answerKind === 'lesson_summary' || answer.answerKind === 'none') return answer.answerKind;
  if (answer.page && Number.isInteger(answer.page.index)) return 'page';
  return 'specific';
}

export function buildBeginnerAnswer({ question, lessonId, phaseNumber, currentPhase, pageIndex }) {
  const rawQuestion = String(question || '').trim();
  const phase = Math.min(5, Math.max(1, Number(phaseNumber ?? currentPhase) || 1));
  const meta = lessonId ? getLessonMetaById(lessonId) : null;
  const content = lessonId ? getLessonContent(lessonId) : null;

  // 0. Dedicated handlers for Jarvis follow-up prompt prefixes
  if (FOLLOW_UP_PREFIXES.exampleHand.test(rawQuestion)) {
    const topicDisplay =
      rawQuestion.replace(FOLLOW_UP_PREFIXES.exampleHand, '').trim() ||
      content?.headline ||
      'this concept';
    const topicLower = topicDisplay.toLowerCase();
    return buildExampleHandFollowUp({
      topicDisplay,
      domain: classifyTopicDomain(topicLower),
      matchedLingo: findMatchingLingo(topicLower),
      content,
      meta,
      phase,
    });
  }
  if (FOLLOW_UP_PREFIXES.quizMe.test(rawQuestion)) {
    const topicDisplay =
      rawQuestion.replace(FOLLOW_UP_PREFIXES.quizMe, '').trim() ||
      content?.headline ||
      'this concept';
    const topicLower = topicDisplay.toLowerCase();
    return buildQuizMeFollowUp({
      topicDisplay,
      domain: classifyTopicDomain(topicLower),
      matchedLingo: findMatchingLingo(topicLower),
      content,
      meta,
      phase,
    });
  }
  if (FOLLOW_UP_PREFIXES.oneSentence.test(rawQuestion)) {
    const topicDisplay =
      rawQuestion.replace(FOLLOW_UP_PREFIXES.oneSentence, '').trim() ||
      content?.headline ||
      'this concept';
    const topicLower = topicDisplay.toLowerCase();
    return buildOneSentenceFollowUp({
      topicDisplay,
      domain: classifyTopicDomain(topicLower),
      matchedLingo: findMatchingLingo(topicLower),
      content,
      meta,
      phase,
    });
  }

  const q = rawQuestion.toLowerCase();

  const isDefinitionQuery =
    /^(?:what\s+(?:is|does|are)\b|define\b|meaning\s+of\b)/i.test(q) ||
    q.split(/\s+/).length <= 3;

  // 1. Direct word-boundary lingo match for explicit definition queries (excluding generic street words when part of a longer question)
  const matchedLingo = q.length < 120 ? findMatchingLingo(q) : null;
  if (matchedLingo && isDefinitionQuery) {
    return {
      reply: `**${matchedLingo.term}** (${matchedLingo.category}): ${matchedLingo.shortDef} Example at the table: ${matchedLingo.example}`,
      phaseGuard: `Explained at Phase ${phase} beginner level.`,
      suggestedPrompts: [
        'Give me the #1 beginner mistake to avoid here',
        'Summarize this lesson in 3 simple bullet points',
        'How does this help me win at a real table?',
      ],
    };
  }

  // 2. Pot odds / Rule of 4 and 2 math questions
  if (/pot odd|rule of 4|outs|equity|flush draw|straight draw|call or fold/.test(q)) {
    const flushFlop = pct(hitByRiver(9), 1);
    const flushTurn = pct(hitOnRiver(9), 1);
    const halfPotNeed = pct(requiredEquity(50, 100), 1);
    const fullPotNeed = pct(requiredEquity(100, 100), 1);
    return {
      reply:
        `Keep poker math dead-simple with two steps:\n` +
        `1. **Your Chance To Hit (Rule of 4 & 2):** Count cards that complete your hand ("outs"). Multiply by **4 on the flop** or **2 on the turn**. For a 9-out flush draw, 9×4 = about 36% by the river (exact: ${flushFlop}) and 9×2 = about 18% on the river (exact: ${flushTurn}).\n` +
        `2. **The Price To Call (Pot Odds):** Facing a **half-pot bet**, you need **${halfPotNeed}** equity to break even. Facing a **full-pot bet**, you need **${fullPotNeed}**.\n` +
        `Compare the price with your chance of winning. A flop call can face another bet on the turn. Use the two-card estimate when the call guarantees both cards.`,
      phaseGuard: `Computed live via Smarter.Poker pokerMath.js at Phase ${phase} level.`,
      suggestedPrompts: [
        'What are dirty outs?',
        'What is implied odds in plain English?',
        'When should I fold a gutshot straight draw?',
      ],
    };
  }

  // 3. Hand ranking / kicker / flush vs straight / counterfeit questions
  if (/flush|straight|kicker|beat|tie|split|chop|odd chip|counterfeit|wheel/.test(q)) {
    return {
      reply:
        `Always remember the **Best 5-Card Rule**: every player makes the strongest possible 5-card poker hand using any combination of their 2 private cards and the 5 shared board cards (2+3, 1+4, or even 0+5 "playing the board").\n` +
        `• **Flush beats Straight** (five of the same suit is rarer than five in sequence).\n` +
        `• **Kickers** are your leftover side cards in that 5-card hand that break ties (Ace-King beats Ace-Queen on an Ace-high board).\n` +
        `• **Suits NEVER break ties** - identical 5-card ranks split the pot, and if there is an odd extra chip, it goes to the player closest to the left of the Dealer Button.`,
      phaseGuard: `Explained at Phase ${phase} beginner level - zero jargon.`,
      suggestedPrompts: [
        'What does "playing the board" mean?',
        'How does counterfeited two-pair happen?',
        'Why is A-2-3-4-5 a valid straight?',
      ],
    };
  }

  // 4. Casino rules & etiquette questions
  if (/one[- ]?chip|string bet|out of turn|muck|slowroll|etiquette|floor|angle|verbal/.test(q)) {
    return {
      reply:
        `Three golden casino rules keep you 100% safe at any live table:\n` +
        `1. **Say It First ("Verbal Is Binding"):** Say "Raise to 25" or "Call" *before* touching chips. That prevents both **String Bets** and the **One-Chip Rule** (where silently tossing one oversized chip facing a bet ALWAYS counts as a Call).\n` +
        `2. **Protect Your Cards:** Put a chip on your cards so the dealer never accidentally sweeps them into the dead **muck**.\n` +
        `3. **One Player To A Hand:** Never react to the board or talk about what you folded while other players still have cards. If anything ever feels fishy, calmly say **"Floor!"** - that is what the Floor Director is there for.`,
      phaseGuard: `TDA & live cardroom standard explained at Phase ${phase} level.`,
      suggestedPrompts: [
        'Who shows their cards first at showdown?',
        'Why is limping bad before the flop?',
        'How do I check into a live poker room waitlist?',
      ],
    };
  }

  // 5a. Multiway & Limped Pots (checked before generic preflop limp so "multiway limped pots" gets multiway coaching)
  if (/multi[- ]?way|4[- ]?way|limped pot|isolat/.test(q)) {
    return {
      reply:
        `In **Multiway & Limped Pots** (3-5 players seeing the flop), tighten up immediately:\n` +
        `• **Before The Flop:** Punish limpers with strong hands using an **Isolation Raise** (3x BB + 1x per limper) to play heads-up in position.\n` +
        `• **After The Flop:** Almost NEVER pure-bluff into 3+ callers (someone usually hit a piece). Value-bet your strong hands (Two Pair, Sets, Top Pair Top Kicker) big, and check back medium one-pair hands to control the pot.`,
      phaseGuard: `Live Multiway Survival · Phase ${phase} level.`,
      suggestedPrompts: [
        'Explain SPR (Stack-To-Pot Ratio) simply',
        'When should I semi-bluff instead of calling?',
        'Explain the One-Chip Rule in 10 seconds',
      ],
    };
  }

  // 5. Preflop limping / position questions
  if (/limp|position|button|utg|open|raise first|tight/.test(q)) {
    return {
      reply:
        `**Position** means acting *after* your opponents - you get to watch what they do before risking a single chip. That makes the **Button (BTN)** the most profitable seat and **Under The Gun (UTG)** the tightest.\n` +
        `**Never open-limp** (just calling the Big Blind when nobody has raised yet): raising gives you a chance to win the pot immediately, builds a bigger pot when you hold strong cards, and keeps you from playing 5-way mystery pots where even Pocket Aces get cracked.`,
      phaseGuard: `Explained at Phase ${phase} beginner level.`,
      suggestedPrompts: [
        'What hands should I play from Under The Gun?',
        'Why should I fold 75% of hands preflop?',
        'What is a dominated hand?',
      ],
    };
  }

  // 5b. PLO / Omaha 2-card rule
  if (/\bplo\b|omaha|four cards|4 cards|two hole cards/.test(q)) {
    return {
      reply:
        `The #1 rule of **Pot-Limit Omaha (PLO)** is non-negotiable: you MUST use **EXACTLY TWO** of your 4 hole cards and **EXACTLY THREE** of the 5 board cards.\n` +
        `• Holding a lone Ace of Spades on a 4-spade board is **ZERO flush** in PLO (you need a second spade in your hand!).\n` +
        `• Because everyone holds 6 two-card combinations, one pair almost never wins a big pot - focus on connected, double-suited hands that make the **nuts** (best possible hand).`,
      phaseGuard: `PLO Transition Guide · Phase ${phase} beginner level.`,
      suggestedPrompts: [
        'Explain SPR (Stack-To-Pot Ratio) simply',
        'How should I play multiway limped pots?',
        'How many buy-ins do I need for variance?',
      ],
    };
  }

  // 5c. SPR (Stack-To-Pot Ratio) & Commitment
  if (/\bspr\b|stack[- ]?to[- ]?pot|commit/.test(q)) {
    const lowSpr = stackToPot(150, 50).toFixed(1);
    const highSpr = stackToPot(300, 25).toFixed(1);
    return {
      reply:
        `**SPR (Stack-To-Pot Ratio)** = Effective Stack divided by the Flop Pot. It tells you how strong your hand needs to be to play for all your chips:\n` +
        `• **Low SPR (under 4, e.g. 150 stack / 50 pot = SPR ${lowSpr}):** Top Pair Good Kicker and Overpairs are happy to get all-in.\n` +
        `• **High SPR (9+, e.g. 300 stack / 25 pot = SPR ${highSpr}):** One pair is fragile - keep the pot small with single pairs and hunt Sets, Two Pair, Straights, and Nut Flushes.`,
      phaseGuard: `Computed via Smarter.Poker pokerMath.js · Phase ${phase} level.`,
      suggestedPrompts: [
        'When should I c-bet vs check back on the flop?',
        'How do I beat a calling station?',
        'Explain pot odds and the Rule of 4 and 2',
      ],
    };
  }

  // 5d. Bankroll Management, Variance & Tilt
  if (/bankroll|variance|downswing|tilt|buy[- ]?in|bad beat|stop[- ]?loss/.test(q)) {
    return {
      reply:
        `Even winning players lose sessions because short-term cards have **Variance** - judge yourself on decision quality, never a single river card:\n` +
        `• **30-Buy-In Cushion:** Keep your play-credit or study bankroll sized at **25-30 buy-ins** so normal swings never affect your decisions.\n` +
        `• **3-Buy-In Stop-Loss:** If frustration or fatigue ("**Tilt**") creeps in, lock up the session early and log 2 tricky hands in Session Notes instead of playing tired.`,
      phaseGuard: `Mental Game & Bankroll Math · Phase ${phase} level.`,
      suggestedPrompts: [
        'How do I beat a calling station?',
        'What is the #1 rule of PLO?',
        'Explain pot odds and the Rule of 4 and 2',
      ],
    };
  }

  // 5e. Bluffing, Semi-Bluffs, C-Betting & Value Betting
  if (/bluff|semi[- ]?bluff|value bet|c[- ]?bet|continuation|calling station/.test(q)) {
    return {
      reply:
        `Every bet you make should have ONE clear job:\n` +
        `1. **Value Bet:** Bet because worse hands will call you (against loose **Calling Stations**, value-bet big and cut your bluffs to near zero!).\n` +
        `2. **Semi-Bluff:** Bet with a strong draw (like a 9-out Flush Draw or 8-out Open-Ended Straight Draw) so you win TWO ways - either they fold now, or you hit your winning card.\n` +
        `3. **C-Betting (Continuation Betting):** Bet small (33% pot) often on dry, unpaired flops (like K-7-2 rainbow), and check more often on wet connected boards (like J-10-8 two-tone).`,
      phaseGuard: `Postflop Blueprint · Phase ${phase} level.`,
      suggestedPrompts: [
        'How should I play multiway limped pots?',
        'Explain SPR (Stack-To-Pot Ratio) simply',
        'Explain pot odds and the Rule of 4 and 2',
      ],
    };
  }

  // 5f. Non-definition lingo fallback if no broader topic handler matched
  if (matchedLingo) {
    return {
      reply: `**${matchedLingo.term}** (${matchedLingo.category}): ${matchedLingo.shortDef} Example at the table: ${matchedLingo.example}`,
      phaseGuard: `Explained at Phase ${phase} beginner level.`,
      suggestedPrompts: [
        'Give me the #1 beginner mistake to avoid here',
        'Summarize this lesson in 3 simple bullet points',
        'How does this help me win at a real table?',
      ],
    };
  }

  // 5z. Asked from a reader page ("Ask About This Page"): anything no specific
  // handler above answered is about that page, so explain that page.
  const pageContext = pageIndex === undefined || pageIndex === null ? null : readerPageContext(lessonId, pageIndex);
  if (pageContext && !/mistake|trap|avoid|myth/.test(q)) {
    return buildPageAnswer(pageContext, phase);
  }

  // 6. Lesson-specific context fallback
  if (content) {
    if (/mistake|trap|avoid/.test(q) && content.beginnerTrap) {
      return {
        reply: `**#1 Beginner Trap In "${content.headline}":**\n${content.beginnerTrap}\n\n**Do This Instead:** ${content.proTip || content.summary}`,
        phaseGuard: `Tailored to ${meta?.courseNumber || ''} · Phase ${phase}.`,
        suggestedPrompts: [
          'Bust a common myth about this topic',
          'Summarize this lesson in 3 bullets',
          'Explain how this shows up at a real table',
        ],
      };
    }
    if (/myth/.test(q) && content.mythBuster) {
      return {
        reply: `**Myth:** "${content.mythBuster.myth}"\n\n**Reality:** ${content.mythBuster.truth}`,
        phaseGuard: `Tailored to ${meta?.courseNumber || ''} · Phase ${phase}.`,
        suggestedPrompts: [
          'What is the #1 mistake beginners make here?',
          'Summarize this lesson in 3 bullets',
        ],
      };
    }
    const bullets = (content.keyTakeaways || []).map((t) => `• ${t}`).join('\n');
    return {
      reply:
        `**${content.headline} - In Plain English:**\n${content.summary}\n\n` +
        (bullets ? `**Remember These 3 Things:**\n${bullets}\n\n` : '') +
        (content.proTip ? `**Pro Habit:** ${content.proTip}` : ''),
      phaseGuard: `Tailored to ${meta?.courseTitle || 'Academy Lesson'} · Phase ${phase}.`,
      // A general lesson summary, not an answer to the question asked.
      answerKind: 'lesson_summary',
      suggestedPrompts: [
        'What is the #1 beginner mistake to avoid here?',
        'Bust a common myth about this lesson',
        'Explain pot odds and Rule of 4 and 2 simply',
      ],
    };
  }

  return {
    reply:
      `Great question! Focus on one habit at a time: know your best 5-card hand, respect your seat position, never open-limp, bet for value or as a smart semi-bluff, and judge yourself by decision quality - never a single river card. Tap any lesson or lingo word to go deeper!`,
    phaseGuard: `Jarvis Beginner Tutor · Phase ${phase} vocabulary mode.`,
    // Nothing matched the question: the general habits reply.
    answerKind: 'none',
    suggestedPrompts: [
      'Why does a Flush beat a Straight?',
      'Explain the One-Chip Rule in 10 seconds',
      'Explain pot odds and the Rule of 4 and 2',
    ],
  };
}

function formatConceptLabel(tag) {
  return String(tag || 'fundamentals')
    .replace(/[_-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((w) => {
      if (/^(tda|bb|sb|utg|btn|co|hj|ev|spr|icm|plo|mtt|cbet|3bet|gto)$/i.test(w)) {
        return w.toUpperCase();
      }
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(' ');
}

function labIdForConceptTag(tag, courseLabId) {
  if (courseLabId) return courseLabId;
  const s = String(tag || '').toLowerCase();
  if (/kicker|rank|flush|straight|showdown|counterfeit|wheel/.test(s)) return 'showdown-judge';
  if (/position|button|utg|blind|order|seat/.test(s)) return 'position-radar';
  if (/pot_odd|outs|equity|rule_of|math|draw/.test(s)) return 'pot-odds-outs';
  if (/chip|stack|sizing|bet_size/.test(s)) return 'chip-stack-speed';
  if (/one_chip|string|floor|etiquette|tda|muck|verbal/.test(s)) return 'floor-ruling';
  if (/range|open|preflop|limp|dominat/.test(s)) return 'hand-matrix';
  if (/flop|turn|river|texture|cbet|multiway/.test(s)) return 'board-texture';
  return 'felt-lab';
}

/**
 * Aggregate Top 3 weakest beginner concept tags from the learner's Mistake Vault
 * and assessment history, paired with direct remedial lesson & lab deep links.
 */
export function computeBeginnerLeakRadar({ reviewQueueRows = [], attempts = [] } = {}) {
  const byTag = new Map();

  for (const row of reviewQueueRows || []) {
    const tag = String(row.concept_tag || '').trim();
    if (!tag) continue;
    const isMastered = Boolean(row.mastered_at);
    const weight = isMastered ? 0 : Math.max(1, Number(row.miss_count || 1));
    if (weight <= 0) continue;
    const prev = byTag.get(tag) || {
      conceptTag: tag,
      missCount: 0,
      activeVaultCount: 0,
      reviewLessonId: row.review_lesson_id || null,
    };
    prev.missCount += weight;
    prev.activeVaultCount += 1;
    if (!prev.reviewLessonId && row.review_lesson_id) {
      prev.reviewLessonId = row.review_lesson_id;
    }
    byTag.set(tag, prev);
  }

  const coveredCourseIds = new Set();
  for (const entry of byTag.values()) {
    const meta = entry.reviewLessonId ? getLessonMetaById(entry.reviewLessonId) : null;
    if (meta?.courseId) coveredCourseIds.add(meta.courseId);
  }

  if (byTag.size < 3 && Array.isArray(attempts)) {
    for (const att of attempts) {
      if (byTag.size >= 3) break;
      if (att.passed || !att.target_id) continue;
      const score = Number(att.score_pct || 0);
      if (score >= 80) continue;
      const meta = ALL_LESSONS.find((l) => l.courseId === att.target_id || l.phaseId === att.target_id);
      if (!meta) continue;
      const tag = `${meta.courseId}_review`;
      if (byTag.has(tag) || coveredCourseIds.has(meta.courseId)) continue;
      const prev = {
        conceptTag: tag,
        missCount: Math.max(1, Number(att.total_count || 1) - Number(att.correct_count || 0)),
        activeVaultCount: 0,
        reviewLessonId: meta.id,
      };
      byTag.set(tag, prev);
      coveredCourseIds.add(meta.courseId);
    }
  }

  return Array.from(byTag.values())
    .sort((a, b) => b.missCount - a.missCount || b.activeVaultCount - a.activeVaultCount)
    .slice(0, 3)
    .map((entry, idx) => {
      const lessonMeta = entry.reviewLessonId ? getLessonMetaById(entry.reviewLessonId) : null;
      const course2Lesson = lessonMeta ? null : getCourse2LessonMeta(entry.reviewLessonId);
      const courseHref = lessonMeta
        ? `/hub/training/academy/${lessonMeta.phaseId}/${lessonMeta.courseId}?lesson=${lessonMeta.id}`
        : course2LessonHref(entry.reviewLessonId) || '/hub/training/academy/phase-1/course-1-1';
      const labId = labIdForConceptTag(entry.conceptTag, lessonMeta?.labId);
      const labHref = lessonMeta
        ? `/hub/training/academy/${lessonMeta.phaseId}/${lessonMeta.courseId}?tab=lab`
        : '/hub/training/academy/felt-lab';
      return {
        rank: idx + 1,
        conceptTag: entry.conceptTag,
        label: formatConceptLabel(entry.conceptTag),
        missCount: entry.missCount,
        activeVaultCount: entry.activeVaultCount,
        reviewLessonId: lessonMeta?.id || entry.reviewLessonId || null,
        reviewLessonTitle: lessonMeta?.title || course2Lesson?.title || 'Review Core Concept',
        courseNumber: lessonMeta?.courseNumber || null,
        courseTitle: lessonMeta?.courseTitle || null,
        courseHref,
        labId,
        labHref,
      };
    });
}

/**
 * Summarize completed Interactive Lab & Felt Lab runs into personal-best records,
 * Tier 1-5 clearance state, and whether any lab was played today in America/Chicago.
 */
export function summarizeAcademyLabRuns(labRuns = [], milestonesOrNow = [], maybeNow = undefined) {
  let milestones = [];
  let now = maybeNow;
  if (Array.isArray(milestonesOrNow)) {
    milestones = milestonesOrNow;
  } else if (milestonesOrNow !== undefined && milestonesOrNow !== null) {
    now = milestonesOrNow;
  }

  const parsedNow =
    now instanceof Date
      ? now
      : now !== undefined && now !== null
        ? new Date(now)
        : new Date();
  const todayChicago = Number.isNaN(parsedNow.getTime())
    ? chicagoDateString(new Date())
    : chicagoDateString(parsedNow);

  const bestByLab = {};
  const clearedTiers = new Set();
  let labActiveToday = false;

  for (const run of labRuns || []) {
    const labId = String(run.lab_id || '').trim();
    if (!labId) continue;
    const acc = Number(run.accuracy_pct || 0);
    const total = Number(run.total_count || 0);
    const streak = Number(run.best_streak || 0);
    const tier = run.tier != null ? Number(run.tier) : null;

    if (!labActiveToday && run.created_at) {
      const rawCreated = String(run.created_at).trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(rawCreated)) {
        if (rawCreated === todayChicago) labActiveToday = true;
      } else {
        const createdDate = new Date(rawCreated);
        if (!Number.isNaN(createdDate.getTime()) && chicagoDateString(createdDate) === todayChicago) {
          labActiveToday = true;
        }
      }
    }

    const prev = bestByLab[labId];
    if (
      !prev ||
      acc > prev.bestAccuracyPct ||
      streak > prev.bestStreak ||
      (tier != null && tier > (prev.highestTier || 0))
    ) {
      bestByLab[labId] = {
        labId,
        runsCount: (prev?.runsCount || 0) + 1,
        bestAccuracyPct: Math.max(prev?.bestAccuracyPct || 0, acc),
        bestStreak: Math.max(prev?.bestStreak || 0, streak),
        highestTier: Math.max(prev?.highestTier || 0, tier || 0),
        lastPlayedAt: prev?.lastPlayedAt || run.created_at || null,
      };
    } else {
      prev.runsCount += 1;
    }

    if (labId === 'felt-lab' && tier >= 1 && tier <= 5 && total >= 10 && acc >= 80) {
      clearedTiers.add(tier);
    }
  }

  const hasChampionMilestone = (milestones || []).some(
    (m) => m.badge_slug === 'felt-lab-champion' || m.milestone_key === 'academy_felt_lab_champion'
  );

  return {
    totalLabRuns: Array.isArray(labRuns) ? labRuns.length : 0,
    labActiveToday: Boolean(labActiveToday),
    bestByLab,
    feltLabTiersCleared: [...clearedTiers].sort((a, b) => a - b),
    feltLabChampion: hasChampionMilestone || clearedTiers.has(5),
  };
}

/**
 * Personalized Days 31-60 Post-Graduation Intermediate Training Schedule
 * tailored to the graduate's chosen goal track, pointing strictly to verified
 * Smarter.Poker Training Library games and tools.
 */
export function buildDays31To60Roadmap(goalTrack = 'live_cash') {
  const track = String(goalTrack || 'live_cash');

  const trackBlueprints = {
    live_cash: {
      trackTitle: 'Live 1/2 & 1/3 Cash Game Transition',
      summary: 'Move From Zero-To-Hero Fundamentals Into Confident 100bb Live Cash Execution.',
      weeks: [
        {
          week: 5,
          days: 'Days 31-37',
          title: 'Preflop Discipline & Isolation Raises',
          focus: 'Punish Multiway Limpers In Position And Defend Your Big Blind Profitably.',
          gameId: 'cash-001',
          gameLabel: 'BTN Open & Isolation Drills',
          toolHref: '/tools/iso-calculator',
          toolLabel: 'Iso-Raise Calculator',
          dailyGoal: '15 Hands/Day At 80% Accuracy',
        },
        {
          week: 6,
          days: 'Days 38-44',
          title: 'Flop C-Betting & Multiway Survival',
          focus: 'Separate High-Frequency Dry Flops From Check-Heavy Wet Multiway Boards.',
          gameId: 'cash-002',
          gameLabel: 'Flop C-Bet Fundamentals',
          toolHref: '/tools/board-texture-analyzer',
          toolLabel: 'Board Texture Analyzer',
          dailyGoal: '15 Hands/Day + 1 Felt Lab Tier 4 Run',
        },
        {
          week: 7,
          days: 'Days 45-51',
          title: 'Big Blind Defense & 3-Bet Pots',
          focus: 'Stop Over-Folding To Button Opens And Navigate Smaller SPR 3-Bet Pots.',
          gameId: 'cash-003',
          gameLabel: 'Big Blind Defense Trainer',
          toolHref: '/tools/3bet-calculator',
          toolLabel: '3-Bet Sizing Calculator',
          dailyGoal: '20 Hands/Day At 80% Accuracy',
        },
        {
          week: 8,
          days: 'Days 52-60',
          title: 'River Value Betting & Session Logging',
          focus: 'Extract Thin Value From Calling Stations And Log Every Live Session.',
          gameId: 'cash-012',
          gameLabel: 'River Value & Bluff-Catching',
          toolHref: '/hub/training/session-notes',
          toolLabel: 'Session Notes Journal',
          dailyGoal: '20 Hands/Day + Clear Felt Lab Tier 5',
        },
      ],
    },
    home_game: {
      trackTitle: 'Home Game & Friendly Cash Mastery',
      summary: 'Beat Loose, Splashy Home Games With Tight-Aggressive Value And Clean Hosting.',
      weeks: [
        {
          week: 5,
          days: 'Days 31-37',
          title: 'Crushing Multiway Limped Pots',
          focus: 'Size Up Isolation Raises And Protect Top Pair Against Sticky Callers.',
          gameId: 'cash-006',
          gameLabel: 'Position Play Mastery',
          toolHref: '/tools/home-game-kit',
          toolLabel: 'Home Game Kit & Chip Planner',
          dailyGoal: '15 Hands/Day At 80% Accuracy',
        },
        {
          week: 6,
          days: 'Days 38-44',
          title: 'Value Betting Thick & Avoiding Hero Bluffs',
          focus: 'Print Chips With Big Hands Instead Of Running Fancy Bluffs Into Calling Stations.',
          gameId: 'cash-002',
          gameLabel: 'Flop C-Bet Value Drills',
          toolHref: '/tools/pot-odds-calculator',
          toolLabel: 'Pot Odds Calculator',
          dailyGoal: '15 Hands/Day + 10 Chip Stack Speed Reps',
        },
        {
          week: 7,
          days: 'Days 45-51',
          title: 'Deep-Stack Turn & River Control',
          focus: 'Keep Medium Hands In Small Pots And Build Big Pots With Sets And Flushes.',
          gameId: 'cash-024',
          gameLabel: 'Turn Decision Blueprint',
          toolHref: '/tools/spr-calculator',
          toolLabel: 'SPR Strategy Calculator',
          dailyGoal: '15 Hands/Day At 80% Accuracy',
        },
        {
          week: 8,
          days: 'Days 52-60',
          title: 'Run & Win Your Own Home Game',
          focus: 'Manage Blinds, Payouts, And Side Pots Like A Seasoned Tournament Director.',
          gameId: 'cash-012',
          gameLabel: 'River Showdown Decisions',
          toolHref: '/tools/home-game-director',
          toolLabel: 'Home Game Director',
          dailyGoal: '20 Hands/Day + Clear Felt Lab Tier 5',
        },
      ],
    },
    online_cash: {
      trackTitle: 'Online Micro-Stakes 6-Max Grinder',
      summary: 'Sharpen Tight 6-Max Ranges, Fast Pot-Odds Math, And Structured Study Sessions.',
      weeks: [
        {
          week: 5,
          days: 'Days 31-37',
          title: '6-Max Opening & Position Discipline',
          focus: 'Lock In Clean UTG-Through-BTN Opening Charts Without Hesitation.',
          gameId: 'cash-001',
          gameLabel: 'BTN Preflop Trainer',
          toolHref: '/tools/preflop-ranges',
          toolLabel: 'Preflop Range Charts',
          dailyGoal: '20 Hands/Day At 82% Accuracy',
        },
        {
          week: 6,
          days: 'Days 38-44',
          title: '3-Betting & Facing 3-Bets',
          focus: 'Build Linear Value 3-Bets And Stop Cold-Calling Dominated Offsuit Broadways.',
          gameId: 'cash-007',
          gameLabel: '3-Bet Pot Trainer',
          toolHref: '/tools/3bet-calculator',
          toolLabel: '3-Bet Sizing Calculator',
          dailyGoal: '20 Hands/Day At 80% Accuracy',
        },
        {
          week: 7,
          days: 'Days 45-51',
          title: 'Flop & Turn Continuation Strategy',
          focus: 'Identify High-Equity Turn Barrels And Discipline Checks On Bad Runouts.',
          gameId: 'cash-024',
          gameLabel: 'Turn Barrel Trainer',
          toolHref: '/tools/variance-calculator',
          toolLabel: 'Variance Simulator',
          dailyGoal: '20 Hands/Day + Review Mistake Vault',
        },
        {
          week: 8,
          days: 'Days 52-60',
          title: 'River Bluff-Catching & Leak Review',
          focus: 'Use Blockers And Pot Odds To Make Calm River Calls And Disciplined Folds.',
          gameId: 'cash-012',
          gameLabel: 'River Decision Mastery',
          toolHref: '/hub/training/study-plan',
          toolLabel: 'Weekly Study Plan Generator',
          dailyGoal: '25 Hands/Day + Clear Felt Lab Tier 5',
        },
      ],
    },
    mtt: {
      trackTitle: 'Multi-Table Tournament (MTT) Transition',
      summary: 'Master Short-Stack Push/Fold, Ante Theft, Bubble ICM, And Deep Run Patience.',
      weeks: [
        {
          week: 5,
          days: 'Days 31-37',
          title: '10bb-20bb Push/Fold Mastery',
          focus: 'Stop Blinding Out Short-Stacked With Verified Nash Push/Fold Thresholds.',
          gameId: 'mtt-001',
          gameLabel: 'MTT Push/Fold Trainer',
          toolHref: '/tools/push-fold-calculator',
          toolLabel: 'Push/Fold Calculator',
          dailyGoal: '20 Hands/Day At 85% Accuracy',
        },
        {
          week: 6,
          days: 'Days 38-44',
          title: 'Ante Theft & Late-Position Pressure',
          focus: 'Attack Tight Stacks When Antes Enter Play To Keep Your Stack Healthy.',
          gameId: 'mtt-011',
          gameLabel: 'MTT Ante Theft Trainer',
          toolHref: '/tools/m-ratio-calculator',
          toolLabel: 'M-Ratio Calculator',
          dailyGoal: '20 Hands/Day At 80% Accuracy',
        },
        {
          week: 7,
          days: 'Days 45-51',
          title: 'Bounty & Bubble ICM Awareness',
          focus: 'Adjust Calling Ranges Around Pay Jumps And Progressive Knockout Bounties.',
          gameId: 'mtt-005',
          gameLabel: 'PKO Bounty Hunter Trainer',
          toolHref: '/tools/icm-calculator',
          toolLabel: 'ICM Payout Calculator',
          dailyGoal: '20 Hands/Day At 80% Accuracy',
        },
        {
          week: 8,
          days: 'Days 52-60',
          title: 'Final Table Aggression & Endurance',
          focus: 'Apply Pressure In Key River Spots While Protecting Your Tournament Life.',
          gameId: 'mtt-024',
          gameLabel: 'Tournament Bluffing & Pressure',
          toolHref: '/tools/mtt-grind-planner',
          toolLabel: 'MTT Session Planner',
          dailyGoal: '25 Hands/Day + Clear Felt Lab Tier 5',
        },
      ],
    },
  };

  return trackBlueprints[track] || trackBlueprints.live_cash;
}
