/**
 * POKER ACADEMY: GUEST LESSON CARRYOVER & PENDING REWARD HOOK
 * ===========================================================================
 * Client-safe helpers that read completed guest lesson receipts stored via
 * `guestReaderReceipts.mjs`, surface an honest pending-reward signup hook
 * after Lesson 1, and idempotently claim completed guest receipts into the
 * authenticated account via POST /api/training/academy/lesson-complete.
 *
 * Guarantees:
 *   - Receipts are forgotten ONLY after the server acknowledges them (2xx).
 *   - Network errors, 401/409/5xx, or missing tokens never discard progress.
 *   - Concurrent calls for the same receipt are deduplicated in flight.
 * ===========================================================================
 */

import { ALL_LESSONS } from '../../content/academy/curriculum.js';
import { FIRST_LESSON_ID } from '../../content/academy/lessonRegistry.mjs';
import {
  forgetGuestReceipt,
  latestGuestCompletion,
  readGuestReceipt,
} from './guestReaderReceipts.mjs';

export const GUEST_RECEIPT_PREFIX = 'sp_academy_guest_topic_receipt_v1:';
export const GUEST_SIGNUP_HREF = '/auth/signup?redirect=/hub/training/academy&source=academy-lesson-1';
export const GUEST_LOGIN_HREF = '/auth/login?redirect=/hub/training/academy';
export const LESSON_COMPLETE_ENDPOINT = '/api/training/academy/lesson-complete';

const LESSON_INDEX_BY_ID = new Map(ALL_LESSONS.map((lesson, idx) => [lesson.id, idx + 1]));
const PREVIEW_FREE_LESSON_IDS = Object.freeze(
  ALL_LESSONS.filter((lesson) => lesson.previewFree).map((lesson) => lesson.id)
);

const inFlightClaims = new Map();

export function isValidCompletedGuestReceipt(receipt) {
  return Boolean(
    receipt &&
      typeof receipt === 'object' &&
      !Array.isArray(receipt) &&
      receipt.completed === true &&
      typeof receipt.lessonId === 'string' &&
      receipt.lessonId.trim().length > 0 &&
      typeof receipt.guestProof === 'string' &&
      receipt.guestProof.length > 0 &&
      Number.isSafeInteger(receipt.readerPage) &&
      receipt.readerPage >= 1
  );
}

function normalizeReceipt(raw) {
  if (!isValidCompletedGuestReceipt(raw)) return null;
  const lessonId = raw.lessonId.trim();
  const lessonNumber =
    Number.isSafeInteger(raw.lessonNumber) && raw.lessonNumber >= 1
      ? raw.lessonNumber
      : LESSON_INDEX_BY_ID.get(lessonId) || 1;
  return {
    lessonId,
    lessonNumber,
    readerPage: raw.readerPage,
    guestProof: raw.guestProof,
    completed: true,
  };
}

function listStorageKeys(storage) {
  if (!storage) return [];
  const keys = [];
  try {
    if (typeof storage.length === 'number' && typeof storage.key === 'function') {
      for (let i = 0; i < storage.length; i += 1) {
        const key = storage.key(i);
        if (typeof key === 'string') keys.push(key);
      }
      return keys;
    }
    return Object.keys(storage);
  } catch {
    return [];
  }
}

function readReceiptFromStorage(storage, key) {
  if (!storage || typeof storage.getItem !== 'function') return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    return normalizeReceipt(JSON.parse(raw));
  } catch {
    return null;
  }
}

function defaultStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    return null;
  }
  return null;
}

/**
 * Collect all valid completed guest lesson receipts (`guestProof`, `completed === true`)
 * stored via `guestReaderReceipts.mjs` (both persistent localStorage and in-tab WeakMap).
 * Returned in ascending curriculum order so Lesson 1 is always claimed first.
 */
export function collectGuestCompletedLessons({ storage } = {}) {
  const byLessonId = new Map();
  const consider = (candidate, preferExisting = false) => {
    const receipt = normalizeReceipt(candidate);
    if (!receipt) return;
    const prev = byLessonId.get(receipt.lessonId);
    if (!prev) {
      byLessonId.set(receipt.lessonId, receipt);
      return;
    }
    if (!preferExisting && receipt.readerPage >= prev.readerPage) {
      byLessonId.set(receipt.lessonId, receipt);
    }
  };

  if (storage) {
    for (const key of listStorageKeys(storage)) {
      if (!key.startsWith(GUEST_RECEIPT_PREFIX)) continue;
      const suffix = key.slice(GUEST_RECEIPT_PREFIX.length);
      consider(readReceiptFromStorage(storage, key), suffix === latestGuestCompletion);
    }
  } else {
    for (const id of PREVIEW_FREE_LESSON_IDS) {
      consider(readGuestReceipt(id), false);
    }
    const browserStorage = defaultStorage();
    for (const key of listStorageKeys(browserStorage)) {
      if (!key.startsWith(GUEST_RECEIPT_PREFIX)) continue;
      const suffix = key.slice(GUEST_RECEIPT_PREFIX.length);
      consider(readReceiptFromStorage(browserStorage, key), suffix === latestGuestCompletion);
    }
    consider(readGuestReceipt(latestGuestCompletion), true);
  }

  return [...byLessonId.values()].sort((a, b) => {
    const idxA = LESSON_INDEX_BY_ID.get(a.lessonId) ?? a.lessonNumber;
    const idxB = LESSON_INDEX_BY_ID.get(b.lessonId) ?? b.lessonNumber;
    if (idxA !== idxB) return idxA - idxB;
    return a.lessonId.localeCompare(b.lessonId);
  });
}

function makeForgetter({ storage, forgetFn }) {
  if (typeof forgetFn === 'function') return forgetFn;
  if (storage && typeof storage.removeItem === 'function') {
    return (id, expectedProof) => {
      try {
        const key = GUEST_RECEIPT_PREFIX + id;
        const current = readReceiptFromStorage(storage, key);
        if (!expectedProof || current?.guestProof === expectedProof) {
          storage.removeItem(key);
        }
      } catch {
        // Ignore storage errors cleanly
      }
    };
  }
  return forgetGuestReceipt;
}

/**
 * Idempotently claim each completed guest lesson receipt into the signed-in account.
 * Forgets a receipt ONLY after the server confirms success (2xx, `success !== false`).
 * Never discards receipts on network failure or error responses, and deduplicates
 * concurrent in-flight claims so a receipt is never posted twice at the same time.
 */
export async function claimGuestCompletedLessons({
  accessToken,
  fetchImpl,
  expectedUserId = null,
  completedLessonIds = null,
  receipts = null,
  storage = null,
  forgetFn = null,
} = {}) {
  const cleanToken = typeof accessToken === 'string' ? accessToken.trim() : '';
  const fetchFn = typeof fetchImpl === 'function' ? fetchImpl : typeof fetch === 'function' ? fetch : null;
  const pending = Array.isArray(receipts)
    ? receipts.map(normalizeReceipt).filter(Boolean).sort((a, b) => a.lessonNumber - b.lessonNumber)
    : collectGuestCompletedLessons({ storage });

  if (!cleanToken || !fetchFn || pending.length === 0) {
    return {
      claimed: [],
      claimedCount: 0,
      skipped: [],
      failed: [],
      remaining: pending,
      lastSnapshot: null,
    };
  }

  const forget = makeForgetter({ storage, forgetFn });
  const doneSet = new Set(Array.isArray(completedLessonIds) ? completedLessonIds : []);
  const claimed = [];
  const skipped = [];
  const failed = [];
  let lastSnapshot = null;

  for (const receipt of pending) {
    if (doneSet.has(receipt.lessonId)) {
      forget(receipt.lessonId, receipt.guestProof);
      forget(latestGuestCompletion, receipt.guestProof);
      skipped.push(receipt.lessonId);
      continue;
    }

    const claimKey = `${cleanToken.slice(-16)}:${receipt.lessonId}:${receipt.guestProof}`;
    let claimPromise = inFlightClaims.get(claimKey);
    if (!claimPromise) {
      claimPromise = (async () => {
        const response = await fetchFn(LESSON_COMPLETE_ENDPOINT, {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${cleanToken}`,
          },
          body: JSON.stringify({
            action: 'claim-preview',
            lessonId: receipt.lessonId,
            guestProof: receipt.guestProof,
            ...(expectedUserId ? { expectedUserId } : {}),
          }),
        });
        let data = null;
        try {
          if (typeof response?.json === 'function') {
            data = await response.json();
          }
        } catch {
          data = null;
        }
        const acknowledged = Boolean(response?.ok && (data === null || data.success !== false));
        return { acknowledged, status: Number(response?.status || 0), data };
      })().finally(() => {
        inFlightClaims.delete(claimKey);
      });
      inFlightClaims.set(claimKey, claimPromise);
    }

    try {
      const outcome = await claimPromise;
      if (outcome.acknowledged) {
        forget(receipt.lessonId, receipt.guestProof);
        forget(latestGuestCompletion, receipt.guestProof);
        claimed.push(receipt.lessonId);
        if (outcome.data) lastSnapshot = outcome.data;
      } else {
        failed.push({ lessonId: receipt.lessonId, status: outcome.status });
        break;
      }
    } catch {
      failed.push({ lessonId: receipt.lessonId, status: 0 });
      break;
    }
  }

  const remaining = Array.isArray(receipts)
    ? pending.filter((r) => !claimed.includes(r.lessonId) && !skipped.includes(r.lessonId))
    : collectGuestCompletedLessons({ storage });

  return {
    claimed,
    claimedCount: claimed.length,
    skipped,
    failed,
    remaining,
    lastSnapshot,
  };
}

/**
 * Honest pending-reward signup hook copy when a guest has finished Lesson 1
 * (or additional free preview lessons) before creating an account.
 */
export function guestPendingRewardSummary(receipts) {
  const source = receipts === undefined ? collectGuestCompletedLessons() : receipts;
  const valid = (Array.isArray(source) ? source : []).map(normalizeReceipt).filter(Boolean);
  if (valid.length === 0) return null;

  const firstLessonCompleted = valid.some(
    (receipt) => receipt.lessonId === FIRST_LESSON_ID || receipt.lessonNumber === 1
  );

  let headline;
  if (valid.length === 1 && firstLessonCompleted) {
    headline = 'Lesson 1 Complete · Sign Up Free To Save Your Progress And Earn Course Diamonds';
  } else if (valid.length > 1) {
    headline = `${valid.length} Preview Lessons Complete · Sign Up Free To Save Your Progress And Earn Course Diamonds`;
  } else {
    headline = `Lesson ${valid[0].lessonNumber} Complete · Sign Up Free To Save Your Progress And Earn Course Diamonds`;
  }

  return {
    headline,
    detail:
      'Your Completed Preview Progress Carries Over Automatically As Soon As You Sign Up Free. Pass Course Quizzes And Chapter Exams To Earn Server-Verified Diamonds.',
    ctaLabel: 'Sign Up Free To Save Progress',
    ctaHref: GUEST_SIGNUP_HREF,
    loginLabel: 'Already Have An Account? Sign In',
    loginHref: GUEST_LOGIN_HREF,
    completedCount: valid.length,
    firstLessonCompleted,
    lessonIds: valid.map((receipt) => receipt.lessonId),
  };
}
