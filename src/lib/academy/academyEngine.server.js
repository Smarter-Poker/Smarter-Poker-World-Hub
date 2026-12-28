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
  const match = cleaned.match(/^.*?[.!?](?=\s|$)/);
  return match ? match[0].trim() : `${cleaned.replace(/[.!?]*$/, '')}.`;
}

// Prefer the whole term: "semi-bluff" must not match the shorter alias "bluff".
function exactLingo(topicLower) {
  const subject = topicLower.replace(/^(?:what (?:is|are)|define|meaning of)\s+(?:(?:a|an|the)\s+)?/, '').replace(/[.?!]+$/, '').trim();
  const normalize = value => value.toLowerCase().replace(/-/g, ' ');
  const key = normalize(subject);
  return ACADEMY_LINGO.find(entry => normalize(entry.term) === key) ||
    ACADEMY_LINGO.find(entry => normalize(entry.slug) === key || normalize(entry.term.split(' (')[0]) === key) ||
    ACADEMY_LINGO.find(entry => entry.aliases?.some(alias => normalize(alias) === key));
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
        (entry.aliases || []).some(alias => matchesWholePhrase(topicLower, alias)) ||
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
export function buildPageAnswer(pageContext, phase = 1, level = `Phase ${phase} beginner level`) {
  const plain = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const sentences = pageContext.text.split(/(?<=[.!?])\s+/).map((sentence) => sentence.trim())
    .filter((sentence, i) => !(i === 0 && plain(sentence) === plain(pageContext.title)));
  const gist = sentences.slice(0, 3).join(' ') || pageContext.text;
  const terms = lingoTermsIn(pageContext.text.toLowerCase());
  const glossary = terms.map((t) => `**${t.term}:** ${t.shortDef}`).join('\n');
  return {
    reply: `**This Page In Plain Words: ${pageContext.title}**\n${gist}` + (glossary ? `\n\n**Words On This Page:**\n${glossary}` : ''),
    phaseGuard: `About page ${pageContext.pageIndex + 1} of this lesson · ${level}.`,
    page: { index: pageContext.pageIndex, title: pageContext.title },
    suggestedPrompts: [
      'Explain this page like I am brand new',
      'Give me an example hand for this page',
      'What is the #1 beginner mistake here?',
    ],
  };
}

const COACH_TOPICS = {
  pot_odds: {
    title: 'Pot Odds & Outs',
    answer: `**Rule of 4 & 2.** Count clean outs, cards you expect to give you the winning hand. Multiply by four for a rough percentage with two cards to come, or two with one card to come. With nine flush outs on the flop, the chance of hitting by the river is ${pct(hitByRiver(9), 1)}. With nine outs on the turn it is ${pct(hitOnRiver(9), 1)}. Hitting a draw can still leave you behind.\n**Pot odds.** Divide the call by the final pot including your call. Heads-up with no rake or more betting, a half-pot bet requires ${pct(requiredEquity(50, 100), 1)} equity and a pot-sized bet requires ${pct(requiredEquity(100, 100), 1)}. Use the two-card estimate to price a flop call only if it buys both remaining cards.`,
    example: `You hold A♥ 9♥ on K♥ 7♥ 2♣ 4♦. Your opponent goes all-in for 50 chips into 100. Calling would make the final pot 200.\nSuppose only the nine unseen hearts win. You have 9 chances in 46, or ${pct(hitOnRiver(9), 1)}. You need 50 ÷ 200 = ${pct(requiredEquity(50, 100), 1)} before rake. Fold under these assumptions.`,
    takeaway: 'When a call closes the betting, compare your equity with the call divided by the final pot after fees.',
    quiz: ['On the turn you win on nine of 46 rivers. Heads-up, your opponent goes all-in for 50 into 100. With no rake, what should you do?', ['Call because two cards remain', 'Fold because 9 in 46 falls short of 50 in 200', 'Call because all flush draws have 50% equity'], 1, 'Only the river remains. Your chance of winning is just under 20% and the call requires 25%.'],
  },
  hand_rankings: {
    title: 'Hand Rankings & Kickers',
    answer: `**Best 5-Card Rule.** At a Hold’em showdown, use zero, one or two hole cards with the board to make your strongest five. A flush beats a straight in standard high poker. There are fewer ways to make a five-card flush than a five-card straight. A full house, four of a kind or a straight flush beats an ordinary flush.\n**Kickers.** Compare the ranks that define the hand first, then any remaining cards in the best five from highest to lowest. If the hands still tie, split the pot. Suits do not break ties. In a TDA high-only button game, the first tied seat clockwise from the button gets the first odd chip.`,
    example: 'You have A♠ K♦ and the big blind has A♥ J♣. The board is A♣ 8♦ 8♠ 4♣ 2♥. Both of you have aces and eights. Your best five are A-A-8-8-K. The big blind has A-A-8-8-J. Your king kicker wins.',
    takeaway: 'In Hold’em compare the best five cards for each player and split the pot if the hands tie in rank.',
    quiz: ['The board is K♠ K♦ 9♣ 9♥ 4♠. You have A♣ 2♣ and your opponent holds Q♦ J♦. Who wins in Hold’em?', ['You split because the board has two pair', 'Your opponent wins because both cards beat a two', 'You win with the ace kicker'], 2, 'K-K-9-9-A beats K-K-9-9-Q. The two in your hand plays no part.'],
  },
  etiquette: {
    title: 'Live Table Rules',
    answer: 'Wait for your turn and announce your intended action clearly. Under Poker TDA tournament rules, silently putting out a single oversized chip when facing a bet is a call. To raise, declare the total first and put the chips out in one motion. A **string bet** involves multiple movements without a prior declaration that commits the amount.\nKeep your cards visible and protected, avoid discussing a live hand, and ask the dealer to pause for a floor ruling if action is unclear. Cash rooms may use different house rules.',
    example: 'At a tournament using TDA rules, blinds are 1/2 and the first player raises to 10. You have no chips committed on this street. If you silently put out one chip worth 25, you call 10 and receive 15 in change. To raise to 25, say “Raise to 25” before putting out the chip.',
    takeaway: 'In turn, declare your intended raise total before moving chips and ask the dealer about unfamiliar house rules.',
    quiz: ['In a TDA tournament you face a bet of 10 with no prior chips in front of you. You silently put out a single chip worth 25. What is the ruling?', ['Raise to 25', 'Call for 10 with 15 in change', 'Your hand is dead'], 1, 'Under Rule 46 a single oversized chip facing a bet is a call unless you declare a raise first.'],
  },
  multiway: {
    title: 'Multiway Pots & Isolation Raises',
    answer: 'A **multiway pot** has at least three players. A limped pot reaches the flop without a preflop raise and can also be heads-up.\nAn **Isolation Raise** over limpers aims to narrow the field. With a strong hand in position, try three big blinds plus one per limper as a starting size. Adjust for stacks and how often players call. Against several opponents, pure bluffs generally work less often because everyone must fold. Before betting for value, name the weaker hands that may call.',
    example: 'In a 1/2 game, two players limp for 2 each. On the button with A♠ Q♠ you raise to 10. Both blinds and one limper fold. The other limper calls.\nThe pot before rake is 25 chips (10 from you + 10 from the caller + 2 from the folded limper + 1 and 2 from the blinds). On Q♦ 7♣ 3♠ your opponent checks. A bet of 14 can get value from weaker queens. Consider how often this opponent calls and how much is left behind.',
    takeaway: 'A raise over limpers may narrow the field, but if several players call, consider how many hands can continue before bluffing.',
    quiz: ['Four players see J♣ 9♦ 6♣ in a limped pot. You have A♠ 4♦ on the button. Everyone checks to you. Without reads, what is a reasonable default?', ['Bluff the pot', 'Check back and reassess the turn', 'Go all-in'], 1, 'You have ace-high with little chance to improve to a strong hand. Three players would have to fold for a bluff to work immediately.'],
  },
  position: {
    title: 'Position & Opening Ranges',
    answer: 'Being **in position** means acting after an opponent. In Hold’em the button acts last on the first pass of each postflop betting round. A raise can reopen the action.\nAt a full six-handed table without a straddle, under the gun acts first preflop. With five players still to act, start with a tighter range than you would use on the button. Open-limping means being first to enter voluntarily by calling the big blind. Raising first in gives you a chance to win immediately.',
    example: 'With the small blind at half a big blind, everyone folds to you on the button with K♠ J♠. You raise to 2.5 BB, the small blind folds and the big blind calls. With no antes or rake the pot is 5.5 BB.\nOn K♦ 8♣ 3♥ the big blind checks. Now you can check back or bet for value against weaker kings and eights. If you bet 2 BB, that is about 36% of the pot.',
    takeaway: 'You can usually open more hands on the button than under the gun because fewer players remain and you have position after the flop.',
    quiz: ['What advantage does the button have after the flop in Hold’em?', ['Better cards on average', 'Priority in ties', 'Acting last on the first pass of each betting round'], 2, 'You can see which opponents check or bet before choosing your action.'],
  },
  plo: {
    title: 'Pot-Limit Omaha',
    answer: 'In standard four-card **Pot-Limit Omaha (PLO)**, use **exactly two** hole cards and **exactly three** board cards to make your hand. Four hole cards give you six possible pairs of cards to try.\nFor a flush you need at least two cards of the same suit in your hand and at least three of that suit on the board. Even four spades on the board cannot make you a spade flush if you hold only one spade.',
    example: 'You hold A♠ K♦ Q♣ 9♥. The board is J♠ 8♠ 4♠ 2♠ 7♦. You cannot combine the ace with four board spades. Your strongest legal five are A♠ K♦ J♠ 8♠ 7♦, giving you ace-high.',
    takeaway: 'In Omaha use exactly two hole cards and exactly three board cards, even when the board itself shows a straight or a flush.',
    quiz: ['In PLO, you hold A♠ K♥ Q♦ J♣ on 9♠ 7♠ 4♠ 2♠ 8♣. What do you have?', ['Ace-high flush', 'Straight', 'Ace-high'], 2, 'The best legal five are A-K-9-8-7. Only one hole card is a spade.'],
  },
  spr: {
    title: 'Stack-To-Pot Ratio',
    answer: `**Stack-To-Pot Ratio (SPR)** measures how much is left to bet. Heads-up, divide the smaller remaining stack by the pot at the start of the street.\nWith 150 behind and a pot of 50, SPR is ${stackToPot(150, 50).toFixed(1)}. With 300 behind and a pot of 25, SPR is ${stackToPot(300, 25).toFixed(1)}. At the lower ratio it takes fewer pot-sized bets to get all-in. Consider the board, the action and the hands your opponent can have before risking your stack.`,
    example: 'You hold A♠ A♣ on Q♦ 8♠ 4♣. Heads-up with 50 in the pot and 150 effective behind, your flop SPR is 150 ÷ 50 = 3. You bet 20 and get called. The turn pot is now 90 and the effective stack is 130. The new SPR is about 1.44. Reassess the next card and action before putting in the rest.',
    takeaway: 'A lower SPR leaves less room for more bets, but one pair can still be a fold against a strong range.',
    quiz: ['Heads-up on Q♣ 7♥ 2♠, the pot is 50 and the smaller remaining stack is 150. You hold A♠ Q♦. How does SPR affect your decision?', ['You must fold one pair', 'SPR is 3, so consider betting for value and reassess if raised', 'SPR is 3, so you must go all-in'], 1, 'Top pair with the best kicker can earn value from weaker queens. SPR describes the remaining depth without determining the best play.'],
  },
  bankroll: {
    title: 'Variance & Play Limits',
    answer: 'Even strong favorites can lose. **Variance** measures how widely results vary around their expected value. The number of buy-ins needed depends on the game, your edge and your tolerance for risk. A guideline such as 25-30 buy-ins for cash games cannot guarantee safety.\nSet a time limit and a loss limit using only money you can afford to lose. Stop sooner if frustration or fatigue affects your decisions. Avoid chasing losses.',
    example: 'You get all-in preflop with A♠ A♥ against K♦ K♣. The board runs out K♠ 9♣ 4♦ 2♥ 7♠. Three kings beat your pair of aces.\nYou were a strong favorite at the time of the decision. Review the choice using the information you had then. If the loss makes you want to raise the stakes, stop playing.',
    takeaway: 'Set limits before you play, judge each decision using the information available at the time and stop if you feel tempted to chase losses.',
    quiz: ['You lose two hands as a strong favorite and reach your preset loss limit. What should you do?', ['Move up in stakes', 'Try to bluff the next pot', 'End the session and review later'], 2, 'A strong hand can lose. The previous two results give you no guarantee of winning the next hand.'],
  },
  bluff_cbet: {
    title: 'Value Bets, Bluffs & Continuation Bets',
    answer: '**Value bet.** Aim to get called by weaker hands. Against someone who calls too often, look for more value bets and bluff less. Against a tight player who folds too often, consider bluffing more selectively where their range is weak.\n**Semi-bluff.** Bet or raise with a draw that can improve if called. A bet can also deny equity by making a weaker hand fold before it improves.\n**Continuation bet.** When you raised last preflop and bet the flop before anyone else bets, that is a c-bet. It can be for value or as a bluff. A small bet can work on a dry flop that favors your range. Larger bets can suit strong hands and selected draws when weaker hands will pay to continue.',
    example: 'You open A♠ Q♠ to 2.5 BB in the cutoff. Only the big blind calls. With a half-blind from the folded small blind and no fees or antes, the pot is 5.5 BB. On K♠ 7♠ 2♦ the big blind checks.\nBetting 2 BB (about 36% of the pot) is a continuation bet and a semi-bluff. Your opponent may fold, call or raise. You have a draw to the ace-high flush, though even hitting it cannot guarantee the pot.',
    takeaway: 'Before betting, ask which weaker hands might call, which stronger hands might fold and how your hand could improve.',
    quiz: ['A player who calls most pairs checks to you on the river. You missed your draw and have very little showdown value. What is a reasonable default?', ['Always make a big bluff', 'Check back and look for future value bets', 'Always make the smallest bet'], 1, 'A bluff needs enough folds. Against a frequent caller, weaker hands may also pay you more often when you do bet for value.'],
  },
  tournament: {
    title: 'Short Tournament Stacks',
    answer: 'At 15 big blinds, even a small raise uses a meaningful share of your stack. Antes increase what you can win before the flop. In a tournament you can be eliminated, and a payout jump can make risking chips more costly than the same decision in a cash game. Compare folding, a smaller raise and shoving based on your seat, effective stacks and the payout structure.',
    example: 'With 15 BB behind on the button, you face blinds of 0.5 and 1 BB and a 1 BB big blind ante. There are 2.5 BB in the pot before voluntary action. If you raise to 2 BB, you retain 13 BB. Plan how to respond to a shove before you open.',
    takeaway: 'In tournaments, compare the blinds and antes with your stack and account for the cost of elimination near payout jumps.',
    quiz: ['Blinds are 0.5 and 1 BB with a 1 BB big blind ante. How much is in the pot before voluntary action?', ['1 BB', '1.5 BB', '2.5 BB'], 2, 'Add the two blinds and the ante. The ante adds to the pot without reducing the price of a call.'],
  },
  general: {
    title: 'Hold’em Fundamentals',
    answer: 'Try naming a poker term, asking about a decision such as calling a draw, or opening a lesson to get an example from that lesson.',
    example: 'You raise A♠ K♦ to 2.5 BB on the button. Only the big blind calls. Including the folded small blind of 0.5 BB, the pot is 5.5 BB before fees and without antes.\nOn K♣ 7♦ 2♠ the big blind checks. You bet 2 BB (about 36% of the pot) for value and get called. The turn pot is 9.5 BB. The 4♥ gives 6-5 a straight, so consider which hands called before deciding whether to bet again.',
    takeaway: 'Check your position, the pot and your opponent’s possible hands before deciding whether to commit more chips.',
    quiz: ['Which habit helps when choosing an opening hand at a six-handed table?', ['Play any two suited cards', 'Consider your seat and the players left to act', 'Decide based only on the last hand you won'], 1, 'The more players still to act, the more chances someone has a strong hand.'],
  },
};

function classifyTopicDomain(topic) {
  // Specific games and decisions take priority over words like "flush" and "beat".
  if (/\bplo\b|omaha/.test(topic)) return 'plo';
  if (/bankroll|variance|downswing|tilt|buy[- ]?in|bad beat|stop[- ]?loss/.test(topic)) return 'bankroll';
  if (/\bspr\b|stack[- ]?to[- ]?pot|commitment/.test(topic)) return 'spr';
  if (/one[- ]?chip|string bet|out of turn|muck|slow[- ]?roll|etiquette|floor|angle|verbal/.test(topic)) return 'etiquette';
  if (/multi[- ]?way|4[- ]?way|limped pot|isolat/.test(topic)) return 'multiway';
  if (/turn raise|bluff|value bet|\bc[- ]?bet|continuation bet|calling station|equity denial/.test(topic)) return 'bluff_cbet';
  if (/pot odd|rule of (?:4|four)|\bouts\b|equity|flush draw|straight draw|call or fold/.test(topic)) return 'pot_odds';
  if (/flush|straight|kicker|\bbeats?\b|\bties?\b|split|chop|odd chip|counterfeit|wheel|playing the board|hand ranking|hole cards/.test(topic)) return 'hand_rankings';
  if (/tournament|\bmtt\b|\bicm\b/.test(topic)) return 'tournament';
  if (/limp|position|button|\butg\b|under the gun|open|raise first|tight/.test(topic)) return 'position';
  return 'general';
}

function quickCheck(title, [prompt, options, answerIndex, feedback]) {
  const letter = i => String.fromCharCode(65 + i);
  const lines = options.map((option, i) => `${letter(i)}) ${option}`);
  return [`**Quick Check (${title})**`, prompt, ...lines, '', `**Answer Key:** **${letter(answerIndex)}**. ${feedback}`].join('\n');
}

function followUpPrompts(topicDisplay) {
  return [
    `Show me an example hand for: ${topicDisplay}`,
    `Quiz me on this concept: ${topicDisplay}`,
    `Explain in 1 sentence: ${topicDisplay}`,
  ];
}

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

// Answer the concrete questions offered by the reader before broad topic matches.
function specificAnswer(q) {
  if (/dirty outs?/.test(q)) return 'A **dirty out** improves your hand but may also give an opponent a better one. If a card completes your straight and puts a third heart on board, an opponent with two hearts could make a flush. Discount that out when estimating your chance to win.';
  if (/counterfeit/.test(q)) return 'You hold A♦ 2♦ on 7♠ 7♣ 2♥. You have sevens and twos. After K♠ and K♥, your best five are K-K-7-7-A. The two no longer plays. This is called **counterfeiting**.';
  if (/playing the board/.test(q)) return 'In Hold’em you **play the board** when your best five cards can all come from the board. You split only with players whose hands tie yours, and you lose if anyone makes a stronger hand.';
  if (/wheel|a-2-3-4-5/.test(q)) return 'An ace can count low in A-2-3-4-5, a five-high straight called the **wheel**, or high in 10-J-Q-K-A. A straight cannot wrap around from king through ace to two.';
  if (/who (?:shows|tables)|showdown order/.test(q)) return 'Under TDA rules, if nobody volunteers at a non-all-in showdown, the last bettor or raiser on the final betting round shows first. If everyone checked that round, the first player who would act shows first. With a player all-in, table all live hands once all betting is complete.';
  if (/turn raise/.test(q)) return 'When facing a turn raise, subtract what you already bet from the raise total to get your call price. Compare the hands that would raise for value with likely draws and bluffs. Consider whether you could face another bet on the river.';
  if (/angle[- ]?shoot/.test(q)) return 'Pause before acting. Keep your cards and chips protected, describe the action to the dealer and ask for a floor ruling if necessary. Avoid arguing with the other player.';
  if (/out of turn/.test(q)) return 'Under TDA Rule 55A in a multiway hand, return action to the skipped player. An early bet binds if the action facing that bettor stays the same. An out-of-turn fold binds. Under Rule 55B heads-up, a player who checks out of turn may only call or fold if the other player bets on that street.';
  if (/dominat/.test(q)) return 'A hand is **dominated** when it shares a key card rank with a stronger hand and has few ways to pull ahead. For example, A-J is often in trouble against A-K. If both pair only the ace, the king kicker wins.';
  return null;
}

export function buildBeginnerAnswer({ question, lessonId, phaseNumber, currentPhase, pageIndex }) {
  const raw = String(question || '').trim();
  const content = lessonId ? getLessonContent(lessonId) || getCourse2LessonContent(lessonId) : null;
  const phase = Math.min(5, Math.max(1, Math.trunc(Number(content?.phaseNumber ?? phaseNumber ?? currentPhase) || 1)));
  const course2 = getCourse2LessonMeta(lessonId);
  const prefix = Object.entries(FOLLOW_UP_PREFIXES).find(([, pattern]) => pattern.test(raw));
  const mode = prefix?.[0] || (/^(?:give|show) me an example (?:hand )?for this (?:page|lesson)/i.test(raw) ? 'exampleHand' : null);
  const topic = (prefix ? raw.replace(prefix[1], '') : raw).trim().slice(0, 140);
  const q = topic.toLowerCase();
  const isLessonRequest = /^(?:(?:explain|summari[sz]e|give me an example hand for|show me an example hand for) )?(?:this|my) (?:lesson|page|concept)\b|mistake|myth|trap to avoid/.test(q);
  const domain = isLessonRequest && content ? 'general' : classifyTopicDomain(q);
  const card = COACH_TOPICS[domain];
  const exact = isLessonRequest ? null : exactLingo(q);
  const term = isLessonRequest ? null : exact || findMatchingLingo(q);
  const lesson = domain === 'general' && !term ? content : null;
  const glossary = domain === 'general' || (exact && !['spr', 'pot-odds', 'isolation-raise', 'position', 'variance', 'one-chip-rule', 'c-bet', 'semi-bluff'].includes(exact.slug)) ? term : null;
  const title = lesson?.headline || glossary?.term || card.title;
  const prompts = followUpPrompts(lesson ? 'this lesson' : topic || card.title);
  const answer = (reply, label, suggestedPrompts = prompts) => ({
    reply,
    domain: label === 'Glossary' ? term.term : title,
    phaseGuard: `${label} · ${course2 ? 'Course 2' : `Phase ${phase}`}`,
    suggestedPrompts,
  });

  if (mode === 'exampleHand') {
    const example = lesson?.workedExample || (glossary ? `${glossary.shortDef}\n${glossary.example}` : card.example);
    return answer(`**Example Hand (${title})**\n${example}`, 'Worked example', prompts.slice(1));
  }
  if (mode === 'quizMe') {
    const check = lesson?.quickCheck;
    let quiz = card.quiz;
    if (check) quiz = [check.prompt, check.options, check.answerIndex, check.feedback];
    else if (glossary) {
      const index = ACADEMY_LINGO.indexOf(glossary);
      const other = ACADEMY_LINGO[(index + Math.floor(ACADEMY_LINGO.length / 2)) % ACADEMY_LINGO.length];
      const choices = [glossary.shortDef, other.shortDef];
      quiz = [`Which definition describes ${glossary.term}?`, index % 2 ? choices.reverse() : choices, index % 2, glossary.example];
    }
    return answer(quickCheck(title, quiz), 'Practice question', [prompts[0], prompts[2]]);
  }
  if (mode === 'oneSentence') {
    return answer(firstCleanSentence(lesson?.summary || glossary?.shortDef, card.takeaway), 'One-sentence takeaway', prompts.slice(0, 2));
  }

  const specific = domain === 'plo' ? null : specificAnswer(q);
  if (specific && !exact) return answer(specific, 'At the table');

  if (term && (exact || domain === 'general')) {
    return answer(`**${term.term}** (${term.category})\n${term.shortDef}\n${term.example}`, 'Glossary', followUpPrompts(term.term));
  }
  if (domain !== 'general') return answer(card.answer, card.title);

  const page = readerPageContext(lessonId, pageIndex);
  if (page && !/mistake|trap|avoid|myth|summari[sz]e this lesson/.test(q)) return buildPageAnswer(page, phase, course2 ? 'Course 2' : undefined);
  if (content) {
    const label = content.headline;
    if (/mistake|trap|avoid/.test(q) && content.beginnerTrap) {
      return answer(`**Common Mistake (${label})**\n${content.beginnerTrap}\n\n**Try This**\n${content.proTip || content.summary}`, label);
    }
    if (/myth/.test(q) && content.mythBuster) {
      return answer(`**Myth**\n${content.mythBuster.myth}\n\n**Reality**\n${content.mythBuster.truth}`, label);
    }
    const points = [...(content.keyTakeaways || [])];
    if (points.length < 3 && content.proTip && !points.includes(content.proTip)) points.push(content.proTip);
    const bullets = points.slice(0, 3).map(t => `• ${t}`).join('\n');
    return {
      ...answer([`**${label}**`, content.summary, bullets, points.includes(content.proTip) ? '' : content.proTip].filter(Boolean).join('\n\n'), label),
      answerKind: 'lesson_summary',
    };
  }

  return {
    ...answer(card.answer, 'Beginner coach', ['Why does a flush beat a straight?', 'Explain the one-chip rule', 'Explain pot odds and the Rule of 4 and 2']),
    answerKind: 'none',
  };
}

function formatConceptLabel(tag) {
  return String(tag || 'fundamentals')
    .replace(/[_-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((w) => {
      if (/^cbet$/i.test(w)) return 'C-Bet';
      if (/^3bet$/i.test(w)) return '3-Bet';
      if (/^(tda|bb|sb|utg|btn|co|hj|ev|spr|icm|plo|mtt|gto|nlh)$/i.test(w)) {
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

export { buildDays31To60Roadmap } from './academyRoadmap.mjs';
