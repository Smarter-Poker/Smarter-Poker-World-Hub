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
  stackToPot,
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
  if (assessmentType === 'course_quiz' || assessmentType === 'course_testout') {
    return ACADEMY_PROVENANCE.coursePassPct;
  }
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
          : null,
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

  if (byTag.size < 3 && Array.isArray(attempts)) {
    for (const att of attempts) {
      if (att.passed || !att.target_id) continue;
      const key = `target_${att.target_id}`;
      if (byTag.has(key)) continue;
      const score = Number(att.score_pct || 0);
      if (score >= 80) continue;
      const meta = ALL_LESSONS.find((l) => l.courseId === att.target_id || l.phaseId === att.target_id);
      if (!meta) continue;
      const tag = `${meta.courseId}_review`;
      const prev = byTag.get(tag) || {
        conceptTag: tag,
        missCount: 0,
        activeVaultCount: 0,
        reviewLessonId: meta.id,
      };
      prev.missCount += Math.max(1, Number(att.total_count || 1) - Number(att.correct_count || 0));
      byTag.set(tag, prev);
    }
  }

  return Array.from(byTag.values())
    .sort((a, b) => b.missCount - a.missCount || b.activeVaultCount - a.activeVaultCount)
    .slice(0, 3)
    .map((entry, idx) => {
      const lessonMeta = entry.reviewLessonId ? getLessonMetaById(entry.reviewLessonId) : null;
      const courseHref = lessonMeta
        ? `/hub/training/academy/${lessonMeta.phaseId}/${lessonMeta.courseId}?lesson=${lessonMeta.id}`
        : '/hub/training/academy/phase-1/course-1-1';
      const labId = labIdForConceptTag(entry.conceptTag, lessonMeta?.labId);
      const labHref = lessonMeta
        ? `/hub/training/academy/${lessonMeta.phaseId}/${lessonMeta.courseId}?tab=lab`
        : '/hub/training/academy/phase-5/course-5-4?tab=lab';
      return {
        rank: idx + 1,
        conceptTag: entry.conceptTag,
        label: lessonMeta ? `${formatConceptLabel(entry.conceptTag)}` : formatConceptLabel(entry.conceptTag),
        missCount: entry.missCount,
        activeVaultCount: entry.activeVaultCount,
        reviewLessonId: lessonMeta?.id || entry.reviewLessonId || null,
        reviewLessonTitle: lessonMeta?.title || 'Review Core Concept',
        courseNumber: lessonMeta?.courseNumber || null,
        courseHref,
        labId,
        labHref,
      };
    });
}

/**
 * Summarize completed Interactive Lab & Felt Lab runs into personal-best records
 * and Tier 1-5 clearance state.
 */
export function summarizeAcademyLabRuns(labRuns = [], milestones = []) {
  const bestByLab = {};
  const clearedTiers = new Set();

  for (const run of labRuns || []) {
    const labId = String(run.lab_id || '').trim();
    if (!labId) continue;
    const acc = Number(run.accuracy_pct || 0);
    const total = Number(run.total_count || 0);
    const streak = Number(run.best_streak || 0);
    const tier = run.tier != null ? Number(run.tier) : null;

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
