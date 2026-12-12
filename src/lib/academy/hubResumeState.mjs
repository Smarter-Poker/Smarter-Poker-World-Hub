/**
 * WORLD HUB HOME: POKER ACADEMY RESUME STATE (pure, lightweight, client-safe)
 * ===========================================================================
 * Reads locally cached Academy progress or a saved guest Lesson 1 receipt
 * with ZERO network requests and ZERO curriculum bundle imports so World Hub
 * home initial SSR, LCP, and mobile JS budgets stay completely untouched.
 *
 * Returns null (zero DOM rendered) for:
 *   - Fresh/default visitors with no Academy progress or guest receipt
 *   - Graduated Academy learners
 *   - Learners who dismissed the resume bar for their current lesson
 * ===========================================================================
 */

import { LESSON_SLOTS } from '../../content/academy/lessonRegistry.mjs';
import { latestGuestCompletion } from './guestReaderReceipts.mjs';

const FIRST_SLOT = LESSON_SLOTS[0];
const SECOND_SLOT = LESSON_SLOTS[1];
const THIRD_SLOT = LESSON_SLOTS[2];

export const HUB_RESUME_DISMISS_PREFIX = 'sp_academy_hub_resume_dismissed_v1:';
export const ACADEMY_PROGRESS_CACHE_KEY = 'sp_academy_progress_cache_v1';
export const ACADEMY_LAST_VISITED_KEY = 'sp_academy_last_visited_v1';
export const ACADEMY_STUDY_NOTES_OWNER_KEY = 'sp_academy_study_notes_owner_v1';
export const GUEST_RECEIPT_PREFIX = 'sp_academy_guest_topic_receipt_v1:';

const COURSE_1_LESSON_RE = /^lesson-([1-5])-([1-4])-([1-5])$/;
const DEFAULT_MINUTES_LEFT = 3;

export function lessonNumberFromId(lessonId) {
  const match = COURSE_1_LESSON_RE.exec(String(lessonId || '').trim());
  if (!match) return null;
  const phase = Number(match[1]);
  const course = Number(match[2]);
  const order = Number(match[3]);
  return (phase - 1) * 20 + (course - 1) * 5 + order;
}

function clampMinutes(value) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < 1) return DEFAULT_MINUTES_LEFT;
  return Math.min(15, n);
}

function resolveStorage(storage) {
  if (storage) return storage;
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    return null;
  }
  return null;
}

function readJson(store, key) {
  if (!store || typeof store.getItem !== 'function') return null;
  try {
    const raw = store.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function hubResumeDismissKey(scopeKey) {
  const clean = typeof scopeKey === 'string' && scopeKey.trim() ? scopeKey.trim() : 'guest';
  return `${HUB_RESUME_DISMISS_PREFIX}${clean}`;
}

export function isHubResumeDismissed(scopeKey, lessonId = '', storage = null) {
  const store = resolveStorage(storage);
  if (!store || typeof store.getItem !== 'function') return false;
  try {
    const raw = store.getItem(hubResumeDismissKey(scopeKey));
    if (!raw) return false;
    if (raw === '1') return true;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return false;
    if (lessonId && parsed.lessonId && parsed.lessonId === lessonId) return true;
    if (!parsed.lessonId && parsed.dismissed === true) return true;
    return false;
  } catch {
    return false;
  }
}

export function dismissHubResume(scopeKey, lessonId = '', storage = null) {
  const store = resolveStorage(storage);
  if (!store || typeof store.setItem !== 'function') return false;
  try {
    const payload = lessonId
      ? JSON.stringify({ dismissed: true, lessonId, dismissedAt: Date.now() })
      : '1';
    store.setItem(hubResumeDismissKey(scopeKey), payload);
    return true;
  } catch {
    return false;
  }
}

function buildLessonUrl({ phaseId, courseId, lessonId, readerPage = 1 }) {
  if (!phaseId || !courseId || !lessonId) return '/hub/training/academy';
  const base = `/hub/training/academy/${encodeURIComponent(phaseId)}/${encodeURIComponent(courseId)}?lesson=${encodeURIComponent(lessonId)}`;
  const page = Number(readerPage);
  if (Number.isInteger(page) && page > 1) return `${base}&page=${page}`;
  return base;
}

function readValidGuestReceipt(store, id) {
  const receipt = readJson(store, GUEST_RECEIPT_PREFIX + id);
  if (
    receipt &&
    typeof receipt.guestProof === 'string' &&
    receipt.guestProof.length > 0 &&
    Number.isSafeInteger(receipt.readerPage) &&
    receipt.readerPage >= 1
  ) {
    return receipt;
  }
  return null;
}

function resolveGuestResume(store, explicitReceipts = null) {
  const list = Array.isArray(explicitReceipts) ? explicitReceipts : [];
  const l1 =
    list.find((r) => r?.lessonId === FIRST_SLOT.id) ||
    readValidGuestReceipt(store, FIRST_SLOT.id);
  const l2 =
    list.find((r) => r?.lessonId === SECOND_SLOT.id) ||
    readValidGuestReceipt(store, SECOND_SLOT.id);
  const latest =
    list[list.length - 1] ||
    readValidGuestReceipt(store, latestGuestCompletion);

  const anyReceipt = l2 || l1 || latest;
  if (!anyReceipt) return null;

  // Guest completed Lesson 1 & Lesson 2 -> invite back to Academy to save and unlock Lesson 3
  if (l2?.completed === true) {
    const lessonId = THIRD_SLOT.id;
    if (isHubResumeDismissed('guest', lessonId, store)) return null;
    return {
      mode: 'guest',
      scopeKey: 'guest',
      lessonId,
      lessonNumber: 3,
      minutesLeft: 3,
      href: '/hub/training/academy',
      label: 'Continue Poker Academy · Lesson 3 · About 3 Min Left',
      ctaLabel: 'Continue Lesson',
    };
  }

  // Guest completed Lesson 1 -> jump right into Lesson 2
  if (l1?.completed === true) {
    const lessonId = SECOND_SLOT.id;
    const page = l2 && !l2.completed && l2.readerPage > 1 ? l2.readerPage : 1;
    if (isHubResumeDismissed('guest', lessonId, store)) return null;
    return {
      mode: 'guest',
      scopeKey: 'guest',
      lessonId,
      lessonNumber: 2,
      minutesLeft: 3,
      href: buildLessonUrl({
        phaseId: SECOND_SLOT.phaseId,
        courseId: SECOND_SLOT.courseId,
        lessonId,
        readerPage: page,
      }),
      label: 'Continue Poker Academy · Lesson 2 · About 3 Min Left',
      ctaLabel: 'Continue Lesson',
    };
  }

  // Guest has a saved partial Lesson 1 receipt (or other valid receipt)
  const targetId = typeof anyReceipt.lessonId === 'string' && COURSE_1_LESSON_RE.test(anyReceipt.lessonId)
    ? anyReceipt.lessonId
    : FIRST_SLOT.id;
  const match = COURSE_1_LESSON_RE.exec(targetId);
  const phaseId = match ? `phase-${match[1]}` : FIRST_SLOT.phaseId;
  const courseId = match ? `course-${match[1]}-${match[2]}` : FIRST_SLOT.courseId;
  const lessonNumber = lessonNumberFromId(targetId) || 1;
  if (isHubResumeDismissed('guest', targetId, store)) return null;
  return {
    mode: 'guest',
    scopeKey: 'guest',
    lessonId: targetId,
    lessonNumber,
    minutesLeft: DEFAULT_MINUTES_LEFT,
    href: buildLessonUrl({
      phaseId,
      courseId,
      lessonId: targetId,
      readerPage: anyReceipt.readerPage,
    }),
    label: `Continue Poker Academy · Lesson ${lessonNumber} · About ${DEFAULT_MINUTES_LEFT} Min Left`,
    ctaLabel: 'Continue Lesson',
  };
}

/**
 * Pure read-only resolver for World Hub home Academy resume state.
 * Never makes a network call. Returns null whenever there is no active
 * non-graduated progress or saved guest receipt.
 */
export function readHubResumeState({ userId = null, storage = null, receipts = null } = {}) {
  const store = resolveStorage(storage);
  const cleanUserId = typeof userId === 'string' && userId.trim() ? userId.trim() : null;

  if (!cleanUserId) {
    return resolveGuestResume(store, receipts);
  }

  if (!store) return null;

  const cacheEnvelope = readJson(store, ACADEMY_PROGRESS_CACHE_KEY);
  const cachedOwner = typeof cacheEnvelope?.userId === 'string' ? cacheEnvelope.userId.trim() : null;
  const snapshot =
    cachedOwner && cachedOwner === cleanUserId
      ? cacheEnvelope.data || cacheEnvelope.snapshot || null
      : null;

  if (snapshot && typeof snapshot === 'object') {
    const totalCount = Number(snapshot.summary?.totalLessonsCount || 100);
    const completedCount = Math.max(
      Number(snapshot.summary?.completedLessonsCount || 0),
      Array.isArray(snapshot.completedLessonIds) ? snapshot.completedLessonIds.length : 0
    );
    const graduated = Boolean(
      snapshot.enrollment?.graduatedAt ||
        snapshot.summary?.capstonePassed ||
        (totalCount > 0 && completedCount >= totalCount)
    );
    if (graduated) return null;

    const readerPages = snapshot.readerPages && typeof snapshot.readerPages === 'object'
      ? snapshot.readerPages
      : {};
    const hasPartialPage = Object.values(readerPages).some((p) => Number(p) > 1);

    if (completedCount > 0 || hasPartialPage) {
      const next = snapshot.nextLesson && typeof snapshot.nextLesson === 'object' ? snapshot.nextLesson : null;
      const lessonId = typeof next?.id === 'string' ? next.id : '';
      const lessonNumber =
        lessonNumberFromId(lessonId) || Math.min(totalCount, Math.max(1, completedCount + 1));
      const minutesLeft = clampMinutes(next?.durationMin ?? DEFAULT_MINUTES_LEFT);
      const earnedPage = lessonId ? Number(readerPages[lessonId] || 1) : 1;
      const href =
        next?.phaseId && next?.courseId && lessonId
          ? buildLessonUrl({
              phaseId: next.phaseId,
              courseId: next.courseId,
              lessonId,
              readerPage: earnedPage,
            })
          : '/hub/training/academy';
      const dismissTarget = lessonId || `lesson-${lessonNumber}`;
      if (isHubResumeDismissed(cleanUserId, dismissTarget, store)) return null;
      return {
        mode: 'member',
        scopeKey: cleanUserId,
        lessonId: dismissTarget,
        lessonNumber,
        lessonTitle: next?.title || `Lesson ${lessonNumber}`,
        minutesLeft,
        completedCount,
        totalCount,
        href,
        label: `Continue Poker Academy · Lesson ${lessonNumber} · About ${minutesLeft} Min Left`,
        ctaLabel: 'Continue Lesson',
      };
    }
  }

  // Fallback for signed-in learner with a user-scoped last-visited lesson pointer
  let notesOwner = null;
  try {
    notesOwner = store.getItem(ACADEMY_STUDY_NOTES_OWNER_KEY)?.trim() || null;
  } catch {
    notesOwner = null;
  }
  if (notesOwner === cleanUserId) {
    const visited = readJson(store, ACADEMY_LAST_VISITED_KEY);
    const visitLessonId =
      visited?.tab === 'lab' ? visited?.lastReadLessonId : visited?.lessonId;
    const visitNumber = lessonNumberFromId(visitLessonId);
    if (visitLessonId && visitNumber && visited?.phaseId && visited?.courseId) {
      if (isHubResumeDismissed(cleanUserId, visitLessonId, store)) return null;
      const page = visited?.tab === 'lab' ? visited?.lastReadPage : visited?.readerPage;
      return {
        mode: 'member',
        scopeKey: cleanUserId,
        lessonId: visitLessonId,
        lessonNumber: visitNumber,
        lessonTitle: visited.lessonTitle || `Lesson ${visitNumber}`,
        minutesLeft: DEFAULT_MINUTES_LEFT,
        completedCount: 0,
        totalCount: 100,
        href: buildLessonUrl({
          phaseId: visited.phaseId,
          courseId: visited.courseId,
          lessonId: visitLessonId,
          readerPage: page,
        }),
        label: `Continue Poker Academy · Lesson ${visitNumber} · About ${DEFAULT_MINUTES_LEFT} Min Left`,
        ctaLabel: 'Continue Lesson',
      };
    }
  }

  return null;
}
