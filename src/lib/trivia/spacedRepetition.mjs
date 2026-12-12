/**
 * Pure ESM Leitner / SM-2 Spaced-Repetition Engine for Trivia Study Deck.
 *
 * Boxes 1-5 with escalating review intervals [1, 3, 7, 14, 30] days.
 * Box >= 5 represents Mastered status.
 * Persists strictly in account-scoped localStorage (`sp-trivia-sr-v1:${accountId}`).
 * 100% SSR-safe: all window/localStorage accesses are guarded.
 */

export const SPACED_REPETITION_MS_PER_DAY = 24 * 60 * 60 * 1000;
export const SPACED_REPETITION_MIN_BOX = 1;
export const SPACED_REPETITION_MAX_BOX = 5;
export const SPACED_REPETITION_INTERVAL_DAYS = Object.freeze([1, 3, 7, 14, 30]);
export const SPACED_REPETITION_STORAGE_PREFIX = 'sp-trivia-sr-v1:';

function resolveAccountKey(accountId) {
    const clean = typeof accountId === 'string' ? accountId.trim() : '';
    if (!clean) return null;
    return `${SPACED_REPETITION_STORAGE_PREFIX}${clean}`;
}

function resolveStorage(explicitStorage = null) {
    if (explicitStorage && typeof explicitStorage.getItem === 'function') {
        return explicitStorage;
    }
    if (typeof window === 'undefined') return null;
    try {
        return window.localStorage || null;
    } catch {
        return null;
    }
}

function clampBox(value) {
    const num = Math.trunc(Number(value));
    if (!Number.isFinite(num) || num < SPACED_REPETITION_MIN_BOX) return SPACED_REPETITION_MIN_BOX;
    if (num > SPACED_REPETITION_MAX_BOX) return SPACED_REPETITION_MAX_BOX;
    return num;
}

function normalizeRecord(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const box = clampBox(raw.box);
    const nextDueAt = Number.isFinite(Number(raw.nextDueAt)) && Number(raw.nextDueAt) >= 0
        ? Math.trunc(Number(raw.nextDueAt))
        : 0;
    const lastReviewedAt = Number.isFinite(Number(raw.lastReviewedAt)) && Number(raw.lastReviewedAt) >= 0
        ? Math.trunc(Number(raw.lastReviewedAt))
        : 0;
    const streak = Number.isFinite(Number(raw.streak)) && Number(raw.streak) >= 0
        ? Math.trunc(Number(raw.streak))
        : 0;
    const reviews = Number.isFinite(Number(raw.reviews)) && Number(raw.reviews) >= 0
        ? Math.trunc(Number(raw.reviews))
        : 0;
    return {
        box,
        nextDueAt,
        lastReviewedAt,
        streak,
        reviews,
    };
}

function sanitizeMap(rawMap) {
    if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return {};
    const out = {};
    for (const [qid, entry] of Object.entries(rawMap)) {
        const cleanQid = typeof qid === 'string' ? qid.trim() : '';
        if (!cleanQid) continue;
        const normalized = normalizeRecord(entry);
        if (normalized) out[cleanQid] = normalized;
    }
    return out;
}

function intervalDaysForBox(box) {
    const idx = clampBox(box) - 1;
    return SPACED_REPETITION_INTERVAL_DAYS[idx] ?? SPACED_REPETITION_INTERVAL_DAYS[0];
}

function itemQuestionId(item) {
    if (!item || typeof item !== 'object') return '';
    const id = item.questionId ?? item.question_id ?? item.id ?? '';
    return typeof id === 'string' ? id.trim() : '';
}

/**
 * Read the account-scoped spaced-repetition map from localStorage.
 * Always returns a plain object keyed by questionId; safe on SSR.
 */
export function readSpacedRepetitionMap(accountId, storage = null) {
    const key = resolveAccountKey(accountId);
    if (!key) return {};
    const store = resolveStorage(storage);
    if (!store || typeof store.getItem !== 'function') return {};
    try {
        const raw = store.getItem(key);
        if (!raw) return {};
        return sanitizeMap(JSON.parse(raw));
    } catch {
        return {};
    }
}

/**
 * Record a review outcome for a question:
 * - Correct answer: promotes Leitner box by +1 (up to Box 5 = Mastered) and
 *   schedules nextDueAt using the [1, 3, 7, 14, 30]-day interval ladder.
 * - Incorrect answer: demotes back to Box 1 and marks due immediately (`nowMs`).
 * Persists to `sp-trivia-sr-v1:${accountId}` and returns the updated map.
 */
export function recordSpacedReviewOutcome(accountId, questionId, wasCorrect, nowMs = Date.now(), storage = null) {
    const qid = typeof questionId === 'string' ? questionId.trim() : '';
    const current = readSpacedRepetitionMap(accountId, storage);
    if (!qid) return current;

    const safeNow = Number.isFinite(Number(nowMs)) ? Math.trunc(Number(nowMs)) : Date.now();
    const existing = current[qid] || null;
    const prevBox = existing ? clampBox(existing.box) : 0;

    let nextBox;
    let nextDueAt;
    if (wasCorrect === true) {
        nextBox = existing
            ? Math.min(SPACED_REPETITION_MAX_BOX, prevBox + 1)
            : 2;
        const intervalDays = intervalDaysForBox(nextBox);
        nextDueAt = safeNow + intervalDays * SPACED_REPETITION_MS_PER_DAY;
    } else {
        nextBox = SPACED_REPETITION_MIN_BOX;
        nextDueAt = safeNow;
    }

    const updated = {
        ...current,
        [qid]: {
            box: nextBox,
            nextDueAt,
            lastReviewedAt: safeNow,
            streak: wasCorrect === true ? (existing?.streak || 0) + 1 : 0,
            reviews: (existing?.reviews || 0) + 1,
        },
    };

    const key = resolveAccountKey(accountId);
    const store = resolveStorage(storage);
    if (key && store && typeof store.setItem === 'function') {
        try {
            store.setItem(key, JSON.stringify(updated));
        } catch {
            // Ignore quota/storage failures so study drills never crash.
        }
    }

    return updated;
}

/**
 * Derive display & scheduling metadata for a single question from a spaced map.
 */
export function getQuestionBoxMeta(map, questionId, nowMs = Date.now()) {
    const safeNow = Number.isFinite(Number(nowMs)) ? Math.trunc(Number(nowMs)) : Date.now();
    const qid = typeof questionId === 'string' ? questionId.trim() : '';
    const safeMap = map && typeof map === 'object' ? map : {};
    const entry = qid ? normalizeRecord(safeMap[qid]) : null;

    if (!entry) {
        return {
            box: SPACED_REPETITION_MIN_BOX,
            intervalDays: intervalDaysForBox(SPACED_REPETITION_MIN_BOX),
            isDue: true,
            isMastered: false,
            label: 'Box 1',
            statusLabel: 'Box 1 · Due Now',
            nextDueAt: 0,
            lastReviewedAt: 0,
            streak: 0,
            reviews: 0,
        };
    }

    const isMastered = entry.box >= SPACED_REPETITION_MAX_BOX;
    const isDue = entry.box <= SPACED_REPETITION_MIN_BOX || entry.nextDueAt <= safeNow;
    const intervalDays = intervalDaysForBox(entry.box);
    const label = isMastered ? 'Mastered' : `Box ${entry.box}`;

    let statusLabel;
    if (isMastered && !isDue) {
        statusLabel = 'Box 5 · Mastered';
    } else if (isMastered && isDue) {
        statusLabel = 'Mastered · Refresh Due';
    } else if (isDue) {
        statusLabel = `Box ${entry.box} · Due Now`;
    } else {
        const remainingDays = Math.max(1, Math.ceil((entry.nextDueAt - safeNow) / SPACED_REPETITION_MS_PER_DAY));
        statusLabel = `Box ${entry.box} · In ${remainingDays}d`;
    }

    return {
        box: entry.box,
        intervalDays,
        isDue,
        isMastered,
        label,
        statusLabel,
        nextDueAt: entry.nextDueAt,
        lastReviewedAt: entry.lastReviewedAt,
        streak: entry.streak,
        reviews: entry.reviews,
    };
}

/**
 * Purely sort study items so due cards appear first, then lowest Leitner box,
 * then earliest nextDueAt, then highest missCount. Does not mutate `items`.
 */
export function sortStudyItemsBySpacedDue(items, map, nowMs = Date.now()) {
    if (!Array.isArray(items)) return [];
    const safeNow = Number.isFinite(Number(nowMs)) ? Math.trunc(Number(nowMs)) : Date.now();
    const safeMap = map && typeof map === 'object' ? map : {};

    return items
        .map((item, originalIndex) => ({
            item,
            originalIndex,
            meta: getQuestionBoxMeta(safeMap, itemQuestionId(item), safeNow),
        }))
        .sort((a, b) => {
            if (a.meta.isDue !== b.meta.isDue) {
                return a.meta.isDue ? -1 : 1;
            }
            if (a.meta.box !== b.meta.box) {
                return a.meta.box - b.meta.box;
            }
            if (a.meta.nextDueAt !== b.meta.nextDueAt) {
                return a.meta.nextDueAt - b.meta.nextDueAt;
            }
            const missA = Number(a.item?.missCount) || 0;
            const missB = Number(b.item?.missCount) || 0;
            if (missA !== missB) {
                return missB - missA;
            }
            return a.originalIndex - b.originalIndex;
        })
        .map((entry) => entry.item);
}

/**
 * Count how many study items are currently due for spaced-repetition review.
 */
export function countDueSpacedReviews(items, map, nowMs = Date.now()) {
    if (!Array.isArray(items) || items.length === 0) return 0;
    const safeNow = Number.isFinite(Number(nowMs)) ? Math.trunc(Number(nowMs)) : Date.now();
    const safeMap = map && typeof map === 'object' ? map : {};
    let dueCount = 0;
    for (const item of items) {
        const qid = itemQuestionId(item);
        if (!qid) continue;
        if (getQuestionBoxMeta(safeMap, qid, safeNow).isDue) {
            dueCount += 1;
        }
    }
    return dueCount;
}
