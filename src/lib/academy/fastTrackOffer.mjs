/**
 * POKER ACADEMY: MID-COURSE FAST-TRACK SKIP PROMPT
 * ===========================================================================
 * Pure client-safe helper that detects when an early Chapter 1 learner is
 * breezing through basic lessons/quizzes and should be offered a compact,
 * dismissible shortcut to the Placement Test (/hub/poker-academy/placement-test).
 * ===========================================================================
 */

export const FAST_TRACK_DISMISS_PREFIX = 'sp_academy_fast_track_dismissed_v1:';
export const FAST_TRACK_PLACEMENT_HREF = '/hub/poker-academy/placement-test';
export const FAST_TRACK_MIN_EARLY_LESSONS = 2;
export const FAST_TRACK_HIGH_ACCURACY_PCT = 90;
export const CHAPTER_1_TOTAL_LESSONS = 20;

export const FAST_TRACK_OFFER_COPY = Object.freeze({
  kicker: 'Fast-Track Option',
  title: 'Already Know The Basics? Take The Placement Test To Skip Ahead',
  detail:
    'You Are Breezing Through Early Chapter 1 Material. Prove What You Know On The Placement Test To Credit The Remaining Basics.',
  ctaLabel: 'Take Placement Test',
  ctaHref: FAST_TRACK_PLACEMENT_HREF,
  dismissLabel: 'Keep Going In Order',
});

const CHAPTER_1_LESSON_RE = /^lesson-1-[1-4]-[1-5]$/;
const LATER_CHAPTER_LESSON_RE = /^lesson-[2-5]-[1-4]-[1-5]$/;
const CHAPTER_1_QUIZ_KEY_RE = /^(?:lesson-1-[1-4]-[1-5]|course-1-[1-4])$/;

function normalizeScoreEntry(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return { scorePct: raw, passed: raw >= 80 };
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const score = Number(raw.scorePct ?? raw.score ?? raw.accuracyPct);
  if (!Number.isFinite(score)) return null;
  const passed = typeof raw.passed === 'boolean' ? raw.passed : score >= 80;
  return { scorePct: score, passed };
}

function collectChapter1Scores(quizScores) {
  const entries = [];
  if (!quizScores || typeof quizScores !== 'object') return entries;

  if (Array.isArray(quizScores)) {
    for (const item of quizScores) {
      if (item && typeof item === 'object' && typeof item.targetId === 'string') {
        if (!CHAPTER_1_QUIZ_KEY_RE.test(item.targetId)) continue;
      }
      const norm = normalizeScoreEntry(item);
      if (norm) entries.push(norm);
    }
    return entries;
  }

  for (const [key, value] of Object.entries(quizScores)) {
    if (!CHAPTER_1_QUIZ_KEY_RE.test(key)) continue;
    const norm = normalizeScoreEntry(value);
    if (norm) entries.push(norm);
  }
  return entries;
}

/**
 * Returns true when a non-graduated learner who has not completed placement
 * and has not dismissed the prompt has demonstrated strong mastery of early
 * Chapter 1 lessons/quizzes (>= 2 early Chapter 1 lessons/quizzes passed at
 * 100%, or >= 2 early Chapter 1 lessons completed with >= 90% quiz accuracy).
 */
export function shouldOfferFastTrack({
  completedLessonIds = [],
  quizScores = {},
  graduated = false,
  placementCompleted = false,
  dismissed = false,
} = {}) {
  if (graduated || placementCompleted || dismissed) return false;

  const completedList = Array.isArray(completedLessonIds)
    ? completedLessonIds
    : completedLessonIds instanceof Set
      ? [...completedLessonIds]
      : [];
  const uniqueCompleted = [...new Set(completedList.filter((id) => typeof id === 'string'))];

  // Already past Chapter 1 basics — no need to offer a Chapter 1 fast-track.
  if (uniqueCompleted.some((id) => LATER_CHAPTER_LESSON_RE.test(id))) return false;
  if (quizScores && !Array.isArray(quizScores) && quizScores['phase-1']?.passed === true) {
    return false;
  }

  const chapter1CompletedCount = uniqueCompleted.filter((id) => CHAPTER_1_LESSON_RE.test(id)).length;
  if (chapter1CompletedCount >= CHAPTER_1_TOTAL_LESSONS) return false;

  const scores = collectChapter1Scores(quizScores);
  const perfectCount = scores.filter((s) => s.passed && s.scorePct >= 100).length;
  if (perfectCount >= FAST_TRACK_MIN_EARLY_LESSONS) return true;

  if (chapter1CompletedCount >= FAST_TRACK_MIN_EARLY_LESSONS && scores.length > 0) {
    const allPassedHigh = scores.some((s) => s.passed && s.scorePct >= FAST_TRACK_HIGH_ACCURACY_PCT);
    const avgScorePct = scores.reduce((sum, s) => sum + s.scorePct, 0) / scores.length;
    if (allPassedHigh && avgScorePct >= FAST_TRACK_HIGH_ACCURACY_PCT) return true;
  }

  return false;
}

export function fastTrackDismissKey(userId) {
  const scope = typeof userId === 'string' && userId.trim() ? userId.trim() : 'guest';
  return `${FAST_TRACK_DISMISS_PREFIX}${scope}`;
}

function getStorage(storage) {
  if (storage) return storage;
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    return null;
  }
  return null;
}

export function isFastTrackDismissed(userId, storage = null) {
  const store = getStorage(storage);
  if (!store || typeof store.getItem !== 'function') return false;
  try {
    return store.getItem(fastTrackDismissKey(userId)) === '1';
  } catch {
    return false;
  }
}

export function dismissFastTrackOffer(userId, storage = null) {
  const store = getStorage(storage);
  if (!store || typeof store.setItem !== 'function') return false;
  try {
    store.setItem(fastTrackDismissKey(userId), '1');
    return true;
  } catch {
    return false;
  }
}
