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
  getLessonMetaById,
  getPhaseById,
} from '../../content/academy/curriculum.js';
import { getLessonContent } from '../../content/academy/lessonsIndex.js';
import { ACADEMY_LINGO } from '../../content/academy/lingo.js';
import {
  hitByRiver,
  hitOnRiver,
  pct,
  requiredEquity,
} from '../learn/pokerMath.js';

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

/**
 * Pure Phase-Locked "Explain Like I'm Brand New" Jarvis Beginner Tutor engine.
 * Uses strict word-boundary lingo matching (preventing short-slug false matches
 * like "co" inside "count" or generic words like "flop" hijacking math questions)
 * and live pokerMath.js calculations.
 */
export function buildBeginnerAnswer({ question, lessonId, phaseNumber, currentPhase }) {
  const q = String(question || '').trim().toLowerCase();
  const phase = Math.min(5, Math.max(1, Number(phaseNumber ?? currentPhase) || 1));
  const meta = lessonId ? getLessonMetaById(lessonId) : null;
  const content = lessonId ? getLessonContent(lessonId) : null;

  const isDefinitionQuery =
    /^(?:what\s+(?:is|does|are)\b|define\b|meaning\s+of\b)/i.test(q) ||
    q.split(/\s+/).length <= 3;

  // 1. Direct word-boundary lingo match for explicit definition queries (excluding generic street words when part of a longer question)
  const matchedLingo =
    q.length < 120
      ? SORTED_LINGO_FOR_MATCH.find((entry) => {
          if (GENERIC_STREET_SLUGS.has(entry.slug) && q.split(/\s+/).length > 4) return false;
          const baseTerm = entry.term.replace(/\s*\([^)]*\)\s*/g, '').trim();
          const slugWords = entry.slug.replace(/-/g, ' ');
          return (
            matchesWholePhrase(q, entry.term) ||
            (baseTerm.length >= 3 && matchesWholePhrase(q, baseTerm)) ||
            (slugWords.length >= 3 && matchesWholePhrase(q, slugWords))
          );
        })
      : null;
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
        `If your chance to hit is higher than the price to call, calling makes chips long-term!`,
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

  // 5b. Non-definition lingo fallback if no broader topic handler matched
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
    suggestedPrompts: [
      'Why does a Flush beat a Straight?',
      'Explain the One-Chip Rule in 10 seconds',
      'Explain pot odds and the Rule of 4 and 2',
    ],
  };
}
