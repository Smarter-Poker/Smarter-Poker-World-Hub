/**
 * ZERO-TO-HERO POKER ACADEMY - MASTERY INTELLIGENCE & STUDY DATA EXPORT
 * ===========================================================================
 * Client- and SSR-safe analytics helpers:
 *   - computePillarFreshness: 5-pillar decay & refresher triggers (14+ days / due cards)
 *   - diagnoseBehavioralLeaks: Top 3 plain-English habit diagnoses from real evidence
 *   - buildAcademyStudyDataExport: Zero-PII downloadable JSON study snapshot
 * ===========================================================================
 */

import {
  ACADEMY_PHASES,
  ALL_COURSES,
  FIVE_PILLARS,
  getLessonMetaById,
} from '../../content/academy/curriculum.js';
import { loadAcademyPrefs, safeGetItem } from './academyPrefs.js';
import { FIRST_LESSON_HREF, FIRST_LESSON_ID, lessonIdForTopic } from '../../content/academy/lessonRegistry.mjs';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const REFRESH_THRESHOLD_DAYS = 14;
const LESSON_ID_PATTERN = /^lesson-[1-5]-[1-4]-[1-5]$/;

const COURSE_BY_ID = new Map(ALL_COURSES.map((c) => [c.id, c]));
const PHASE_NUMBER_BY_ID = new Map(ACADEMY_PHASES.map((p) => [p.id, p.number]));

// Each lab's review lesson is named by topic (lessonRegistry.mjs).
const LAB_REMEDIAL_MAP = Object.freeze({
  'showdown-judge': {
    title: 'Showdown Hand-Reading Slips',
    habit: 'You Are Misreading Best Five-Card Combinations Or Kicker Tie-Breakers At Showdown.',
    lessonTopic: 'break-a-tie',
  },
  'table-flow': {
    title: 'Action Order And Street Flow Hesitation',
    habit: 'You Are Losing Track Of Clockwise Preflop Versus Postflop Action Order.',
    lessonTopic: 'whose-turn-is-it',
  },
  'position-radar': {
    title: 'Positional Awareness Leak',
    habit: 'You Are Treating Early Seats Like Late Seats Instead Of Tightening Out Of Position.',
    lessonTopic: 'why-acting-last-helps',
  },
  'chip-stack-speed': {
    title: 'Stack Depth And Big-Blind Sizing Drift',
    habit: 'You Are Counting Raw Chips Instead Of Anchoring Decisions To Effective Big Blinds.',
    lessonTopic: 'count-your-chips',
  },
  'lingo-decoder': {
    title: 'Table Vocabulary Gaps',
    habit: 'Unfamiliar Poker Shorthand Is Slowing Down Your In-Hand Decision Reading.',
    lessonTopic: 'name-the-first-bets',
  },
  'floor-ruling': {
    title: 'Live Casino Rule And Etiquette Risk',
    habit: 'Silent Chip Motions Or Unclear Verbal Declarations Risk Costly Floor Rulings.',
    lessonTopic: 'call-with-one-chip',
  },
  'hand-matrix': {
    title: 'Preflop Range Discipline Leak',
    habit: 'You Are Entering Too Many Marginal Offsuit Hands From Tight Early Positions.',
    lessonTopic: 'be-first-to-raise',
  },
  'pot-odds-outs': {
    title: 'Direct Pot Odds Miscalculation',
    habit: 'You Are Calling Draws Without Comparing Required Pot Odds Against Clean Outs.',
    lessonTopic: 'estimate-a-draw',
  },
  'board-texture': {
    title: 'Board Texture And Sizing Mismatch',
    habit: 'You Are Using One Static Bet Size Across Both Dry Rainbow And Wet Coordinated Boards.',
    lessonTopic: 'read-the-flop',
  },
  'felt-lab': {
    title: 'Multi-Street Felt Lab Decision Leak',
    habit: 'Your Turn And River Decisions Are Drifting Away From Your Flop Plan.',
    lessonTopic: 'read-the-turn-card',
  },
  'plo-variant-trap': {
    title: 'PLO Exactly-Two Card Rule Trap',
    habit: 'You Are Evaluating Omaha Hands Using Holdem Single-Card Flush Or Board-Trips Shortcuts.',
    lessonTopic: 'before-your-first-visit',
  },
  'villain-story': {
    title: 'Opponent Line-Reading Blind Spot',
    habit: 'You Are Focusing Only On Your Two Cards Instead Of Checking Whether Villain Story Fits.',
    lessonTopic: 'frequent-callers',
  },
});

function chicagoDateString(dateOrMs = Date.now()) {
  const d = dateOrMs instanceof Date ? dateOrMs : new Date(Number(dateOrMs));
  if (Number.isNaN(d.getTime())) {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Chicago',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  }
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Chicago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

function toChicagoCalendarDate(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    const ms = Date.parse(trimmed);
    if (Number.isFinite(ms) && ms > 0) return chicagoDateString(ms);
    return null;
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return chicagoDateString(value);
  }
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return chicagoDateString(value);
  }
  return null;
}

function diffChicagoCalendarDays(fromDateStr, toDateStr) {
  if (!fromDateStr || !toDateStr) return 0;
  const fromNoonUtc = Date.parse(`${fromDateStr}T12:00:00Z`);
  const toNoonUtc = Date.parse(`${toDateStr}T12:00:00Z`);
  if (!Number.isFinite(fromNoonUtc) || !Number.isFinite(toNoonUtc)) return 0;
  return Math.max(0, Math.round((toNoonUtc - fromNoonUtc) / MS_PER_DAY));
}

function parseTimestampMs(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  if (typeof value === 'string' && value.trim()) {
    const trimmed = value.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const noonUtc = Date.parse(`${trimmed}T12:00:00Z`);
      return Number.isFinite(noonUtc) ? noonUtc : null;
    }
    const ms = Date.parse(trimmed);
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  return null;
}

function buildLessonHref(lessonId) {
  const meta = lessonId ? getLessonMetaById(lessonId) : null;
  if (meta) {
    return `/hub/training/academy/${meta.phaseId}/${meta.courseId}?lesson=${meta.id}`;
  }
  return FIRST_LESSON_HREF;
}

function extractPhaseNumberFromTarget(targetId) {
  if (typeof targetId !== 'string') return null;
  const phaseMatch = /^phase-([1-5])$/.exec(targetId.trim());
  if (phaseMatch) return Number(phaseMatch[1]);
  const courseMatch = /^course-([1-5])-[1-4]$/.exec(targetId.trim());
  if (courseMatch) return Number(courseMatch[1]);
  const lessonMatch = /^lesson-([1-5])-[1-4]-[1-5]$/.exec(targetId.trim());
  if (lessonMatch) return Number(lessonMatch[1]);
  return null;
}

function humanizeConceptTag(tag) {
  const raw = String(tag || '').trim();
  if (!raw) return 'Core Poker Concept';
  return raw
    .split(/[_\-\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

function safeReadLocalJson(key, fallback) {
  try {
    const raw = safeGetItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

/**
 * Compute per-pillar freshness (0..100), days since last touch, due Mistake Vault count,
 * and refresher flag (true when pillar has progress > 0 and is untouched 14+ days or has due cards).
 */
export function computePillarFreshness(progress, nowMs = Date.now()) {
  const safeNow = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
  const completedIds = Array.isArray(progress?.completedLessonIds)
    ? progress.completedLessonIds
    : Array.isArray(progress?.completedLessons)
      ? progress.completedLessons
      : [];
  const pillarsArray = Array.isArray(progress?.pillars) ? progress.pillars : [];
  const pillarScoresMap =
    progress?.pillarScores && typeof progress.pillarScores === 'object'
      ? progress.pillarScores
      : {};
  const recentAttempts = Array.isArray(progress?.recentAttempts) ? progress.recentAttempts : [];
  const bestScores =
    progress?.bestScoresByTarget && typeof progress.bestScoresByTarget === 'object'
      ? progress.bestScoresByTarget
      : {};
  const dueReviews = Array.isArray(progress?.dueReviews) ? progress.dueReviews : [];
  const enrollmentLastDate = toChicagoCalendarDate(
    progress?.enrollment?.lastActivityDate || progress?.lastActivityDate
  );
  const todayChicagoDate = chicagoDateString(safeNow);

  return FIVE_PILLARS.map((pillar) => {
    const phaseNum = PHASE_NUMBER_BY_ID.get(pillar.phaseId) || 1;
    const phasePrefix = `lesson-${phaseNum}-`;
    const phaseCompletedCount = completedIds.filter(
      (id) => typeof id === 'string' && id.startsWith(phasePrefix)
    ).length;

    const fromArray = pillarsArray.find((p) => p?.id === pillar.id)?.scorePct;
    const fromMap = pillarScoresMap[pillar.id];
    const derivedPct = Math.round((phaseCompletedCount / 20) * 100);
    const rawScore = fromArray ?? fromMap ?? derivedPct;
    const scorePct = Math.max(0, Math.min(100, Math.round(Number(rawScore) || 0)));

    let lastActivityMs = null;
    let lastActivityChicagoDate = null;

    for (const attempt of recentAttempts) {
      if (extractPhaseNumberFromTarget(attempt?.targetId) === phaseNum) {
        const rawGradedAt = attempt?.gradedAt || attempt?.graded_at;
        const ts = parseTimestampMs(rawGradedAt);
        if (ts && (!lastActivityMs || ts > lastActivityMs)) {
          lastActivityMs = ts;
          lastActivityChicagoDate = toChicagoCalendarDate(rawGradedAt);
        }
      }
    }

    for (const [targetId, entry] of Object.entries(bestScores)) {
      if (extractPhaseNumberFromTarget(targetId) === phaseNum) {
        const rawGradedAt = entry?.gradedAt || entry?.graded_at;
        const ts = parseTimestampMs(rawGradedAt);
        if (ts && (!lastActivityMs || ts > lastActivityMs)) {
          lastActivityMs = ts;
          lastActivityChicagoDate = toChicagoCalendarDate(rawGradedAt);
        }
      }
    }

    if (!lastActivityChicagoDate && scorePct > 0 && enrollmentLastDate) {
      lastActivityChicagoDate = enrollmentLastDate;
    }

    const dueReviewCount = dueReviews.filter((item) => {
      const lessonId = item?.review_lesson_id || item?.reviewLessonId || '';
      return typeof lessonId === 'string' && lessonId.startsWith(phasePrefix);
    }).length;

    const hasProgress =
      scorePct > 0 || phaseCompletedCount > 0 || Boolean(lastActivityChicagoDate);

    let daysSinceActivity = null;
    let freshnessPct = 0;
    if (hasProgress) {
      daysSinceActivity = lastActivityChicagoDate
        ? diffChicagoCalendarDays(lastActivityChicagoDate, todayChicagoDate)
        : 0;
      const decayDays = Math.max(0, daysSinceActivity - 3);
      const timeDecay = Math.round(decayDays * 3.5);
      const duePenalty = dueReviewCount * 8;
      freshnessPct = Math.max(10, Math.min(100, 100 - timeDecay - duePenalty));
    }

    const needsRefresher =
      hasProgress &&
      ((daysSinceActivity !== null && daysSinceActivity >= REFRESH_THRESHOLD_DAYS) ||
        dueReviewCount > 0);

    const firstCourseId = `course-${phaseNum}-1`;

    return {
      pillarId: pillar.id,
      phaseId: pillar.phaseId,
      name: pillar.name,
      scorePct,
      freshnessPct,
      daysSinceActivity,
      dueReviewCount,
      needsRefresher,
      refresherHref: `/hub/training/academy/${pillar.phaseId}/${firstCourseId}`,
    };
  });
}

/**
 * Synthesize real assessment attempts, Mistake Vault due cards, Beginner Leak Radar,
 * and lab performance into up to 3 plain-English behavioral leak diagnoses.
 * Returns [] when progress has no recorded evidence (zero generic fallback noise).
 */
export function diagnoseBehavioralLeaks(progress) {
  if (!progress || typeof progress !== 'object') return [];

  const candidates = [];
  const seenKeys = new Set();

  const pushCandidate = (entry) => {
    if (!entry || !entry.key || seenKeys.has(entry.key)) return;
    seenKeys.add(entry.key);
    candidates.push(entry);
  };

  // 1. Direct Beginner Leak Radar evidence (highest-signal concept misses)
  const leakRadar = Array.isArray(progress.beginnerLeakRadar)
    ? progress.beginnerLeakRadar
    : Array.isArray(progress.leakRadar)
      ? progress.leakRadar
      : [];
  for (const item of leakRadar) {
    if (!item || typeof item !== 'object') continue;
    const misses = Math.max(1, Number(item.missCount || item.miss_count || 1));
    const lessonId = item.reviewLessonId || item.review_lesson_id || null;
    const conceptTitle = item.label || humanizeConceptTag(item.conceptTag || item.concept_tag);
    const reviewHref =
      typeof item.courseHref === 'string' && item.courseHref.startsWith('/hub/training/academy/')
        ? item.courseHref
        : buildLessonHref(lessonId);
    const severity = misses >= 3 ? 'high' : misses >= 2 ? 'medium' : 'low';
    const weight = (severity === 'high' ? 300 : severity === 'medium' ? 200 : 120) + misses * 15;
    pushCandidate({
      key: `concept:${item.conceptTag || conceptTitle.toLowerCase()}`,
      id: `leak-${item.conceptTag || candidates.length + 1}`,
      severity,
      title: `${conceptTitle} Habit Leak`,
      habitDescription: `Repeated Misses In ${conceptTitle} Suggest Guessing Under Pressure Instead Of Applying The Core Rule Consistently.`,
      reviewHref,
      source: 'leak_radar',
      evidenceCount: misses,
      _weight: weight,
    });
  }

  // 2. Due Mistake Vault spaced-repetition cards
  const dueReviews = Array.isArray(progress.dueReviews) ? progress.dueReviews : [];
  const dueByConcept = new Map();
  for (const card of dueReviews) {
    if (!card || typeof card !== 'object') continue;
    const tag = String(card.concept_tag || card.conceptTag || '').trim();
    const lessonId = card.review_lesson_id || card.reviewLessonId || null;
    if (!tag && !lessonId) continue;
    const mapKey = tag || lessonId;
    const prev = dueByConcept.get(mapKey) || { tag, lessonId, count: 0, minBox: 5 };
    prev.count += 1;
    const box = Number(card.leitner_box || card.leitnerBox || 1);
    if (Number.isFinite(box) && box < prev.minBox) prev.minBox = box;
    dueByConcept.set(mapKey, prev);
  }
  for (const [mapKey, grp] of dueByConcept.entries()) {
    const label = humanizeConceptTag(grp.tag || 'Spaced Review Spot');
    const severity = grp.minBox <= 1 && grp.count >= 2 ? 'high' : 'medium';
    const weight = (severity === 'high' ? 260 : 185) + grp.count * 12;
    pushCandidate({
      key: `concept:${grp.tag || mapKey}`,
      id: `vault-${mapKey}`,
      severity,
      title: `${label} Recall Drift`,
      habitDescription: `Mistake Vault Cards For ${label} Are Overdue For Active Recall And Need One Focused Review Pass.`,
      reviewHref: buildLessonHref(grp.lessonId),
      source: 'mistake_vault',
      evidenceCount: grp.count,
      _weight: weight,
    });
  }

  // 3. Recent failed or low-scoring assessments
  const recentAttempts = Array.isArray(progress.recentAttempts) ? progress.recentAttempts : [];
  for (const attempt of recentAttempts) {
    if (!attempt || typeof attempt !== 'object') continue;
    const scorePct = Number(attempt.scorePct ?? attempt.score_pct);
    const passed = Boolean(attempt.passed);
    if (passed && scorePct >= 85) continue;
    if (!Number.isFinite(scorePct)) continue;

    const targetId = String(attempt.targetId || attempt.target_id || '').trim();
    const course = COURSE_BY_ID.get(targetId);
    const phaseNum = extractPhaseNumberFromTarget(targetId);
    let title = 'Assessment Accuracy Dip';
    let reviewHref = '/hub/training/academy/phase-1/course-1-1';
    if (course) {
      title = `${course.title} Leak`;
      const firstLesson = course.lessons?.[0]?.id;
      reviewHref = buildLessonHref(firstLesson);
    } else if (phaseNum) {
      title = `Phase ${phaseNum} Boss Exam Gap`;
      const phaseHrefs = {
        1: '/hub/training/academy/phase-1/course-1-1',
        2: '/hub/training/academy/phase-2/course-2-1',
        3: '/hub/training/academy/phase-3/course-3-1',
        4: '/hub/training/academy/phase-4/course-4-1',
        5: '/hub/training/academy/phase-5/course-5-1',
      };
      reviewHref = phaseHrefs[phaseNum] || '/hub/training/academy/phase-1/course-1-1';
    }

    const severity = !passed || scorePct < 65 ? 'high' : 'medium';
    const weight = (severity === 'high' ? 240 : 160) + Math.max(0, 100 - scorePct);
    pushCandidate({
      key: `attempt:${targetId || reviewHref}`,
      id: `attempt-${targetId || candidates.length + 1}`,
      severity,
      title,
      habitDescription: `Scored ${Math.round(scorePct)}% On ${course ? course.title : targetId || 'Recent Checkpoint'}, Indicating Unsteady Decision Rules In This Module.`,
      reviewHref,
      source: 'assessment',
      evidenceCount: Math.round(scorePct),
      _weight: weight,
    });
  }

  // 4. Lab runs below 75% accuracy
  const bestByLab =
    progress.labSummary?.bestByLab && typeof progress.labSummary.bestByLab === 'object'
      ? progress.labSummary.bestByLab
      : {};
  for (const [labId, stats] of Object.entries(bestByLab)) {
    const acc = Number(stats?.bestAccuracyPct ?? stats?.accuracyPct);
    if (!Number.isFinite(acc) || acc >= 75) continue;
    const meta = LAB_REMEDIAL_MAP[labId];
    const severity = acc < 55 ? 'high' : 'medium';
    const weight = (severity === 'high' ? 225 : 150) + Math.max(0, 80 - acc);
    pushCandidate({
      key: `lab:${labId}`,
      id: `lab-${labId}`,
      severity,
      title: meta ? meta.title : `${humanizeConceptTag(labId)} Lab Leak`,
      habitDescription: meta
        ? meta.habit
        : `Lab Accuracy Currently Sits At ${Math.round(acc)}%, Showing Repeatable Execution Mistakes Under Drill Conditions.`,
      reviewHref: buildLessonHref(lessonIdForTopic(meta?.lessonTopic) || FIRST_LESSON_ID),
      source: 'lab',
      evidenceCount: Math.round(acc),
      _weight: weight,
    });
  }

  return candidates
    .sort((a, b) => b._weight - a._weight)
    .slice(0, 3)
    .map(({ _weight, key, ...rest }) => rest);
}

/**
 * Package the learner's Academy progress and local study artifacts into a clean,
 * portable JSON export object (`schemaVersion: 'sp-academy-export-v1'`) with ZERO tokens or PII.
 */
export function buildAcademyStudyDataExport(progress = null) {
  const enrollmentRaw = progress?.enrollment && typeof progress.enrollment === 'object'
    ? progress.enrollment
    : {};

  const enrollment = {
    currentPhase: Number(enrollmentRaw.currentPhase || 1),
    currentDay: Number(enrollmentRaw.currentDay || 1),
    highestUnlockedPhase: Number(enrollmentRaw.highestUnlockedPhase || 1),
    goalTrack: typeof enrollmentRaw.goalTrack === 'string' ? enrollmentRaw.goalTrack : 'live_cash',
    placementCompleted: Boolean(enrollmentRaw.placementCompleted),
    placementScorePct:
      enrollmentRaw.placementScorePct !== undefined && enrollmentRaw.placementScorePct !== null
        ? Number(enrollmentRaw.placementScorePct)
        : null,
    streakDays: Number(enrollmentRaw.streakDays || 0),
    bestStreakDays: Number(enrollmentRaw.bestStreakDays || 0),
    streakShields: Number(enrollmentRaw.streakShields || 0),
    lastActivityDate: enrollmentRaw.lastActivityDate || null,
    startedAt: enrollmentRaw.startedAt || null,
    graduatedAt: enrollmentRaw.graduatedAt || null,
    certificateCode: enrollmentRaw.certificateCode || null,
  };

  const completedLessonIds = Array.isArray(progress?.completedLessonIds)
    ? progress.completedLessonIds.filter((id) => typeof id === 'string')
    : Array.isArray(progress?.completedLessons)
      ? progress.completedLessons.filter((id) => typeof id === 'string')
      : [];

  const pillarList = Array.isArray(progress?.pillars) ? progress.pillars : [];
  const pillarMap =
    progress?.pillarScores && typeof progress.pillarScores === 'object'
      ? progress.pillarScores
      : {};
  const pillarScores = FIVE_PILLARS.map((pillar) => {
    const score = Number(
      pillarList.find((p) => p?.id === pillar.id)?.scorePct ?? pillarMap[pillar.id] ?? 0
    );
    return {
      id: pillar.id,
      phaseId: pillar.phaseId,
      name: pillar.name,
      scorePct: Math.max(0, Math.min(100, Math.round(Number.isFinite(score) ? score : 0))),
    };
  });

  const rawLab = progress?.labSummary && typeof progress.labSummary === 'object'
    ? progress.labSummary
    : {};
  const resolvedTotalLabRuns = Number(rawLab.totalLabRuns ?? rawLab.totalRuns ?? 0);
  const safeTotalRuns = Number.isFinite(resolvedTotalLabRuns)
    ? Math.max(0, Math.floor(resolvedTotalLabRuns))
    : 0;
  const labSummary = {
    totalLabRuns: safeTotalRuns,
    totalRuns: safeTotalRuns,
    feltLabTiersCleared: Array.isArray(rawLab.feltLabTiersCleared)
      ? rawLab.feltLabTiersCleared.filter((t) => Number.isFinite(Number(t))).map(Number)
      : [],
    feltLabChampion: Boolean(rawLab.feltLabChampion),
    bestByLab: rawLab.bestByLab && typeof rawLab.bestByLab === 'object' ? rawLab.bestByLab : {},
  };

  const rawNotes = safeReadLocalJson('sp_academy_lesson_notes_v1', []);
  const rawBookmarks = safeReadLocalJson('sp_academy_bookmarks_v1', []);
  const rawLingoMastered = safeReadLocalJson('sp_academy_lingo_mastered_v1', []);
  const prefs = loadAcademyPrefs();

  return {
    schemaVersion: 'sp-academy-export-v1',
    exportedAt: new Date().toISOString(),
    product: 'Smarter.Poker Zero-To-Hero Poker Academy',
    enrollment,
    completedLessonIds,
    pillarScores,
    labSummary,
    localStudyState: {
      notes: Array.isArray(rawNotes) ? rawNotes : [],
      bookmarks: Array.isArray(rawBookmarks) ? rawBookmarks : [],
      lingoMastered: Array.isArray(rawLingoMastered) ? rawLingoMastered : [],
      prefs,
    },
  };
}
