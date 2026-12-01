/**
 * ZERO-TO-HERO POKER ACADEMY — SERVER AUTHORITATIVE ENGINE
 * ═══════════════════════════════════════════════════════════════════════════
 * Pure, deterministic server logic for:
 *   - Stripping answer keys before client delivery (blind grading boundary)
 *   - Grading placement, course quizzes, phase boss exams, capstone & warmups
 *   - Computing 5-Pillar Readiness scores, phase unlocks & current Day (1-30)
 *   - Advancing Leitner spaced-repetition review intervals (1d -> 3d -> 7d -> 14d)
 *   - Computing streaks & automatic 1-day Streak Shield protection
 *   - Generating stable, verifiable graduation certificate codes
 *
 * Server-only module: never imported by browser bundles.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import crypto from 'node:crypto';
import {
  ACADEMY_PHASES,
  ACADEMY_PROVENANCE,
  ALL_LESSONS,
  CAPSTONE_EXAM,
  FIVE_PILLARS,
  getPhaseById,
} from '../../content/academy/curriculum.js';

export const LEITNER_INTERVAL_DAYS = Object.freeze({
  1: 1,
  2: 3,
  3: 7,
  4: 14,
});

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
export function sanitizeQuestionForClient(question) {
  if (!question || typeof question !== 'object') return null;
  const options = Array.isArray(question.options)
    ? question.options.map((opt) => ({
        id: String(opt.id),
        label: String(opt.label || opt.text || ''),
      }))
    : [];
  return {
    id: String(question.id),
    prompt: String(question.prompt || ''),
    category: question.category || null,
    conceptTag: question.conceptTag || null,
    reviewLessonId: question.reviewLessonId || null,
    visual: question.visual || null,
    options,
  };
}

/**
 * Return the minimum passing percentage for a given assessment type.
 */
export function passThresholdFor(assessmentType) {
  if (assessmentType === 'course_quiz') return ACADEMY_PROVENANCE.coursePassPct;
  if (assessmentType === 'phase_exam') return ACADEMY_PROVENANCE.examPassPct;
  if (assessmentType === 'capstone') return ACADEMY_PROVENANCE.capstonePassPct;
  if (assessmentType === 'warmup') return 70;
  return 0; // placement always completes and routes the learner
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

  return {
    assessmentType,
    targetId,
    correctCount,
    totalCount,
    scorePct,
    passThreshold: threshold,
    passed,
    results,
  };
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

/**
 * Generate a deterministic-format, verifiable Graduation Certificate code
 * (e.g., SP-Z2H-2026-A9F4C2) using cryptographic randomness.
 */
export function generateCertificateCode(year = new Date().getUTCFullYear()) {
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
