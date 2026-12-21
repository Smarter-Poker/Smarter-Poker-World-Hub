/**
 * Pure ESM Leitner / SM-2 Spaced-Repetition Engine for Trivia Study Deck.
 *
 * Boxes 1-5 with escalating review intervals [1, 3, 7, 14, 30] days.
 * Box >= 5 represents Mastered status.
 * Persists strictly in account-scoped localStorage (`sp-trivia-sr-v1:${accountId}`).
 * 100% SSR-safe: all window/localStorage accesses are guarded.
 */

import {
    SRS_MISS_BATCH_MAX,
    SRS_MISS_FLUSH_DELAY_MS,
    SRS_MISS_RETRY_DELAY_MS,
} from './requestBudget.mjs';

export const SPACED_REPETITION_MS_PER_DAY = 24 * 60 * 60 * 1000;
export const SPACED_REPETITION_MIN_BOX = 1;
export const SPACED_REPETITION_MAX_BOX = 5;
export const SPACED_REPETITION_INTERVAL_DAYS = Object.freeze([1, 3, 7, 14, 30]);
export const SPACED_REPETITION_STORAGE_PREFIX = 'sp-trivia-sr-v1:';
export const LEGACY_STUDY_SRS_STORAGE_PREFIX = 'smarter_trivia_study_srs_v1:';
export const LEGACY_STUDY_SRS_BARE_KEY = 'smarter_trivia_study_srs_v1';
const LEGACY_MIGRATION_MARKER_PREFIX = 'sp-trivia-sr-migrated-v1:';

function resolveLegacyAccountKey(accountId) {
    const clean = typeof accountId === 'string' ? accountId.trim() : '';
    if (!clean) return null;
    return `${LEGACY_STUDY_SRS_STORAGE_PREFIX}${clean}`;
}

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
    const streakSource = raw.streak ?? raw.correctStreak ?? raw.correct_streak;
    const streak = Number.isFinite(Number(streakSource)) && Number(streakSource) >= 0
        ? Math.trunc(Number(streakSource))
        : 0;
    const reviewsSource = raw.reviews ?? raw.totalReviews ?? raw.total_reviews;
    const reviews = Number.isFinite(Number(reviewsSource)) && Number(reviewsSource) >= 0
        ? Math.trunc(Number(reviewsSource))
        : 0;
    const missesSource = raw.misses ?? raw.totalMisses ?? raw.total_misses;
    const misses = Number.isFinite(Number(missesSource)) && Number(missesSource) >= 0
        ? Math.trunc(Number(missesSource))
        : 0;
    const bookmarked = raw.bookmarked === true;
    const updatedAtSource = raw.updatedAt ?? raw.updated_at ?? lastReviewedAt;
    const updatedAt = Number.isFinite(Number(updatedAtSource)) && Number(updatedAtSource) >= 0
        ? Math.trunc(Number(updatedAtSource))
        : lastReviewedAt;
    return {
        box,
        nextDueAt,
        lastReviewedAt,
        streak,
        reviews,
        ...(misses > 0 ? { misses } : {}),
        ...(bookmarked ? { bookmarked: true } : {}),
        ...(updatedAt > 0 ? { updatedAt } : {}),
    };
}

function normalizeQuestionId(raw) {
    return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

function isAuthenticatedSrsAccount(accountId, authToken) {
    if (typeof authToken === 'string' && authToken.trim().length > 0) return true;
    const cleanId = typeof accountId === 'string' ? accountId.trim().toLowerCase() : '';
    if (!cleanId || cleanId === 'guest' || cleanId === 'anon' || cleanId === 'anonymous' || cleanId.startsWith('guest:')) {
        return false;
    }
    return true;
}

function sanitizeMap(rawMap) {
    if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return {};
    const out = {};
    for (const [qid, entry] of Object.entries(rawMap)) {
        const cleanQid = normalizeQuestionId(qid);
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
    return normalizeQuestionId(id);
}

/**
 * One-time idempotent migration from legacy `smarter_trivia_study_srs_v1`
 * localStorage keys into the canonical `sp-trivia-sr-v1:${accountId}` map.
 * Never overwrites existing canonical entries for a question.
 */
export function migrateLegacySpacedRepetitionStorage(accountId, storage = null) {
    const key = resolveAccountKey(accountId);
    if (!key) return {};
    const store = resolveStorage(storage);
    if (!store || typeof store.getItem !== 'function') return {};

    const cleanAccount = String(accountId).trim();
    const markerKey = `${LEGACY_MIGRATION_MARKER_PREFIX}${cleanAccount}`;

    let current = {};
    try {
        const rawCurrent = store.getItem(key);
        if (rawCurrent) current = sanitizeMap(JSON.parse(rawCurrent));
    } catch {
        current = {};
    }

    try {
        if (store.getItem(markerKey) === '1') {
            return current;
        }
    } catch {
        // Proceed best-effort if marker read fails.
    }

    const legacyKeys = [resolveLegacyAccountKey(cleanAccount), LEGACY_STUDY_SRS_BARE_KEY].filter(Boolean);
    let merged = { ...current };
    let changed = false;

    for (const legacyKey of legacyKeys) {
        try {
            const rawLegacy = store.getItem(legacyKey);
            if (!rawLegacy) continue;
            const parsedLegacy = sanitizeMap(JSON.parse(rawLegacy));
            for (const [qid, entry] of Object.entries(parsedLegacy)) {
                if (!merged[qid]) {
                    merged[qid] = entry;
                    changed = true;
                }
            }
        } catch {
            // Ignore malformed legacy entries.
        }
    }

    if (typeof store.setItem === 'function') {
        try {
            if (changed) {
                store.setItem(key, JSON.stringify(merged));
            }
            store.setItem(markerKey, '1');
        } catch {
            // Ignore quota/storage failures.
        }
    }

    return merged;
}

/**
 * Read the account-scoped spaced-repetition map from localStorage,
 * automatically performing one-time migration from legacy `smarter_trivia_study_srs_v1`.
 * Always returns a plain object keyed by questionId; safe on SSR.
 */
export function readSpacedRepetitionMap(accountId, storage = null) {
    return migrateLegacySpacedRepetitionStorage(accountId, storage);
}

/**
 * Record a review outcome for a question:
 * - Correct answer: promotes Leitner box by +1 (up to Box 5 = Mastered) and
 *   schedules nextDueAt using the [1, 3, 7, 14, 30]-day interval ladder.
 * - Incorrect answer: demotes back to Box 1 and marks due immediately (`nowMs`).
 * Persists to `sp-trivia-sr-v1:${accountId}` and returns the updated map.
 */
export function recordSpacedReviewOutcome(accountId, questionId, wasCorrect, nowMs = Date.now(), storage = null) {
    const qid = normalizeQuestionId(questionId);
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

    const nextMisses = (existing?.misses || 0) + (wasCorrect === true ? 0 : 1);
    const updated = {
        ...current,
        [qid]: {
            box: nextBox,
            nextDueAt,
            lastReviewedAt: safeNow,
            streak: wasCorrect === true ? (existing?.streak || 0) + 1 : 0,
            reviews: (existing?.reviews || 0) + 1,
            ...(nextMisses > 0 ? { misses: nextMisses } : {}),
            ...(existing?.bookmarked ? { bookmarked: true } : {}),
            updatedAt: safeNow,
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
    const rawTrimmed = typeof questionId === 'string' ? questionId.trim() : '';
    const qid = rawTrimmed.toLowerCase();
    const safeMap = map && typeof map === 'object' ? map : {};
    const entry = qid
        ? normalizeRecord(safeMap[qid] ?? safeMap[rawTrimmed])
        : null;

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

/**
 * Count how many tracked leaks in an account's spaced-repetition map are
 * currently due for review. Excludes mastered (`box >= 5`) cards unless
 * `includeMastered: true` is explicitly passed.
 */
export function countDueSpacedLeaks(accountId, nowMs = Date.now(), storage = null, { includeMastered = false } = {}) {
    const safeNow = Number.isFinite(Number(nowMs)) ? Math.trunc(Number(nowMs)) : Date.now();
    const map = readSpacedRepetitionMap(accountId, storage);
    let dueCount = 0;
    for (const qid of Object.keys(map)) {
        const meta = getQuestionBoxMeta(map, qid, safeNow);
        if (!includeMastered && meta.box >= SPACED_REPETITION_MAX_BOX) continue;
        if (meta.isDue) dueCount += 1;
    }
    return dueCount;
}

// ── Wrong answers leave in batches (TRIVIA-REQUEST-BUDGET-1) ───────────────
// A wrong answer used to send its own `seed_misses` call. A 30-second Time
// Attack game can miss more questions than the route accepts calls in a
// minute, the refused calls were not repeated, and those questions never
// reached the account's review list. Misses now wait in one queue per account
// and leave together: SRS_MISS_FLUSH_DELAY_MS after the first one, and at once
// when the page is left. A send the server refuses or that fails on the
// network keeps its ids and offers them again after the wait the server names.
const SRS_MISS_QUEUE_MAX = SRS_MISS_BATCH_MAX * 5;
const missQueues = new Map();
let missLeaveListenerBound = false;

function bindMissLeaveListener() {
    if (missLeaveListenerBound || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    missLeaveListenerBound = true;
    const leave = () => flushSpacedRepetitionMisses({ leaving: true });
    window.addEventListener('pagehide', leave);
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') leave();
        });
    }
}

function armMissQueue(queue, delayMs) {
    if (queue.timer !== null) return;
    queue.timer = setTimeout(() => {
        queue.timer = null;
        sendMissBatch(queue, false);
    }, delayMs);
    // A waiting batch must not hold a Node process (tests, server render) open.
    if (queue.timer && typeof queue.timer.unref === 'function') queue.timer.unref();
}

function takeMissBatch(queue) {
    // The route counts one miss per id per call, so a question missed twice
    // while waiting goes out in two calls and both misses are counted.
    const batch = [];
    const seen = new Set();
    while (queue.ids.length > 0 && batch.length < SRS_MISS_BATCH_MAX && !seen.has(queue.ids[0])) {
        const id = queue.ids.shift();
        seen.add(id);
        batch.push(id);
    }
    return batch;
}

function retryAfterMs(response) {
    let seconds = NaN;
    try {
        seconds = Number(response?.headers?.get?.('Retry-After'));
    } catch {
        seconds = NaN;
    }
    return Number.isFinite(seconds) && seconds > 0
        ? Math.max(SRS_MISS_RETRY_DELAY_MS, Math.ceil(seconds) * 1000)
        : SRS_MISS_RETRY_DELAY_MS;
}

function sendMissBatch(queue, leaving) {
    // Only a page that is being left may send while a send is under way:
    // the ids queued since then would otherwise be lost with the page.
    if ((queue.sending > 0 && !leaving) || queue.ids.length === 0) return;
    const batch = takeMissBatch(queue);
    if (batch.length === 0) return;
    queue.sending += 1;
    const settle = (keepBatch, delayMs) => {
        queue.sending -= 1;
        if (keepBatch) queue.ids.unshift(...batch);
        if (queue.ids.length > 0 && queue.sending === 0) armMissQueue(queue, delayMs);
    };
    let request;
    try {
        request = queue.doFetch('/api/trivia/study-srs', {
            method: 'POST',
            credentials: 'same-origin',
            headers: queue.headers,
            body: JSON.stringify({ action: 'seed_misses', questionIds: batch }),
            // Lets the send finish after the page that made it is gone.
            ...(leaving ? { keepalive: true } : {}),
        });
    } catch {
        settle(true, SRS_MISS_RETRY_DELAY_MS);
        return;
    }
    Promise.resolve(request).then((response) => {
        if (response && response.ok) { settle(false, SRS_MISS_FLUSH_DELAY_MS); return; }
        const status = Number(response?.status) || 0;
        // Refused for now (429) or a server fault: the same ids go again later.
        // Any other refusal (a bad id, signed out) would be refused again; the
        // device's own list still holds those misses and the Study page merge
        // carries them to the account.
        if (status === 429 || status >= 500 || status === 0) settle(true, retryAfterMs(response));
        else settle(false, SRS_MISS_FLUSH_DELAY_MS);
    }, () => settle(true, SRS_MISS_RETRY_DELAY_MS));
}

function queueSpacedRepetitionMiss(accountKey, qid, headers, doFetch) {
    let queue = missQueues.get(accountKey);
    if (!queue) {
        queue = { ids: [], headers, doFetch, timer: null, sending: 0 };
        missQueues.set(accountKey, queue);
    }
    // The newest sign-in token and fetch are the ones the batch leaves with.
    queue.headers = headers;
    queue.doFetch = doFetch;
    queue.ids.push(qid);
    if (queue.ids.length > SRS_MISS_QUEUE_MAX) queue.ids.splice(0, queue.ids.length - SRS_MISS_QUEUE_MAX);
    bindMissLeaveListener();
    if (queue.sending === 0) armMissQueue(queue, SRS_MISS_FLUSH_DELAY_MS);
}

/**
 * Send every waiting wrong answer now. Called with `{ leaving: true }` when
 * the page is hidden or closed; safe to call at any time.
 */
export function flushSpacedRepetitionMisses({ leaving = false } = {}) {
    for (const queue of missQueues.values()) {
        if (queue.ids.length === 0 || (queue.sending > 0 && !leaving)) continue;
        if (queue.timer !== null) {
            clearTimeout(queue.timer);
            queue.timer = null;
        }
        sendMissBatch(queue, leaving);
        // A page that is going away sends everything it holds, not one batch.
        while (leaving && queue.ids.length > 0) sendMissBatch(queue, true);
    }
}

/** How many wrong answers are waiting to be sent (all accounts). */
export function pendingSpacedRepetitionMissCount() {
    let total = 0;
    for (const queue of missQueues.values()) total += queue.ids.length;
    return total;
}

/**
 * Seed a wrong answer into Box 1 (due immediately) in localStorage AND
 * queue it for the account's review list (`POST /api/trivia/study-srs`,
 * `seed_misses`, sent in batches).
 */
export function recordWrongAnswerIntoSpacedRepetition(
    accountId,
    questionId,
    authToken = null,
    { nowMs = Date.now(), storage = null, fetchImpl = null } = {},
) {
    const qid = normalizeQuestionId(questionId);
    const safeNow = Number.isFinite(Number(nowMs)) ? Math.trunc(Number(nowMs)) : Date.now();
    const current = readSpacedRepetitionMap(accountId, storage);
    if (!qid) return current;

    const existing = current[qid] || null;
    const updated = {
        ...current,
        [qid]: {
            box: SPACED_REPETITION_MIN_BOX,
            nextDueAt: safeNow,
            lastReviewedAt: existing?.lastReviewedAt || 0,
            streak: 0,
            reviews: existing?.reviews || 0,
            misses: (existing?.misses || 0) + 1,
            ...(existing?.bookmarked ? { bookmarked: true } : {}),
            updatedAt: safeNow,
        },
    };

    const key = resolveAccountKey(accountId);
    const store = resolveStorage(storage);
    if (key && store && typeof store.setItem === 'function') {
        try {
            store.setItem(key, JSON.stringify(updated));
        } catch {
            // Ignore storage errors.
        }
    }

    const doFetch = typeof fetchImpl === 'function'
        ? fetchImpl
        : (typeof fetch === 'function' ? fetch : null);
    if (doFetch && isAuthenticatedSrsAccount(accountId, authToken)) {
        const headers = { 'Content-Type': 'application/json' };
        if (typeof authToken === 'string' && authToken.trim()) {
            headers.Authorization = authToken.startsWith('Bearer ') ? authToken : `Bearer ${authToken.trim()}`;
        }
        try {
            queueSpacedRepetitionMiss(String(accountId), qid, headers, doFetch);
        } catch {
            // The review-list sync must never interrupt gameplay.
        }
    }

    return updated;
}

/**
 * Reset a single spaced-repetition card back to Box 1 (due immediately) without
 * incrementing `misses`, and fire-and-forget sync `{ action: 'reset', questionId }`
 * when authenticated.
 */
export function resetSpacedRepetitionCard(
    questionId,
    { accountId = null, authToken = null, nowMs = Date.now(), storage = null, fetchImpl = null } = {},
) {
    const qid = normalizeQuestionId(questionId);
    const safeNow = Number.isFinite(Number(nowMs)) ? Math.trunc(Number(nowMs)) : Date.now();
    const current = readSpacedRepetitionMap(accountId, storage);
    if (!qid) return current;

    const existing = current[qid] || null;
    const preservedMisses = existing?.misses || 0;
    const updated = {
        ...current,
        [qid]: {
            box: SPACED_REPETITION_MIN_BOX,
            nextDueAt: safeNow,
            lastReviewedAt: existing?.lastReviewedAt || 0,
            streak: 0,
            reviews: existing?.reviews || 0,
            ...(preservedMisses > 0 ? { misses: preservedMisses } : {}),
            ...(existing?.bookmarked ? { bookmarked: true } : {}),
            updatedAt: safeNow,
        },
    };

    const key = resolveAccountKey(accountId);
    const store = resolveStorage(storage);
    if (key && store && typeof store.setItem === 'function') {
        try {
            store.setItem(key, JSON.stringify(updated));
        } catch {
            // Ignore storage errors.
        }
    }

    const doFetch = typeof fetchImpl === 'function'
        ? fetchImpl
        : (typeof fetch === 'function' ? fetch : null);
    if (doFetch && isAuthenticatedSrsAccount(accountId, authToken)) {
        const headers = { 'Content-Type': 'application/json' };
        if (typeof authToken === 'string' && authToken.trim()) {
            headers.Authorization = authToken.startsWith('Bearer ') ? authToken : `Bearer ${authToken.trim()}`;
        }
        try {
            const req = doFetch('/api/trivia/study-srs', {
                method: 'POST',
                credentials: 'same-origin',
                headers,
                body: JSON.stringify({ action: 'reset', questionId: qid }),
            });
            if (req && typeof req.catch === 'function') {
                req.catch(() => {});
            }
        } catch {
            // Fire-and-forget sync must never interrupt study flow.
        }
    }

    return updated;
}

/**
 * Bidirectionally synchronize localStorage spaced-repetition state with
 * `/api/trivia/study-srs` (merges local entries up in batches of 100 without
 * clobbering newer server rows, then pulls authoritative server cards back into
 * localStorage).
 */
export async function syncSpacedRepetitionWithServer(
    accountId,
    authToken = null,
    { storage = null, fetchImpl = null } = {},
) {
    const localMap = readSpacedRepetitionMap(accountId, storage);
    const doFetch = typeof fetchImpl === 'function'
        ? fetchImpl
        : (typeof fetch === 'function' ? fetch : null);
    if (!doFetch || !isAuthenticatedSrsAccount(accountId, authToken)) {
        return { ok: false, map: localMap, synced: false };
    }

    const headers = { 'Content-Type': 'application/json' };
    if (typeof authToken === 'string' && authToken.trim()) {
        headers.Authorization = authToken.startsWith('Bearer ') ? authToken : `Bearer ${authToken.trim()}`;
    }

    try {
        const allEntries = Object.entries(localMap).map(([questionId, rec]) => ({
            questionId: normalizeQuestionId(questionId),
            box: rec.box,
            nextDueAt: rec.nextDueAt,
            lastReviewedAt: rec.lastReviewedAt,
            streak: rec.streak,
            reviews: rec.reviews,
            misses: rec.misses || 0,
            bookmarked: rec.bookmarked === true,
            updatedAt: rec.updatedAt || rec.lastReviewedAt || 0,
        }));

        const BATCH_SIZE = 100;
        for (let start = 0; start < allEntries.length; start += BATCH_SIZE) {
            const batch = allEntries.slice(start, start + BATCH_SIZE);
            const postRes = await doFetch('/api/trivia/study-srs', {
                method: 'POST',
                credentials: 'same-origin',
                headers,
                body: JSON.stringify({ action: 'merge_local', entries: batch }),
            });
            if (!postRes || !postRes.ok) {
                return { ok: false, map: localMap, synced: false };
            }
        }

        const getRes = await doFetch('/api/trivia/study-srs', {
            method: 'GET',
            credentials: 'same-origin',
            headers: headers.Authorization ? { Authorization: headers.Authorization } : {},
        });
        if (!getRes || !getRes.ok) {
            return { ok: false, map: localMap, synced: false };
        }
        const payload = await getRes.json().catch(() => null);
        if (!payload || payload.ok !== true || !Array.isArray(payload.cards)) {
            return { ok: false, map: localMap, synced: false };
        }

        const merged = { ...localMap };
        for (const card of payload.cards) {
            const qid = normalizeQuestionId(card?.questionId);
            if (!qid) continue;
            const dueMs = card.dueAt ? Date.parse(card.dueAt) : 0;
            const revMs = card.lastReviewedAt ? Date.parse(card.lastReviewedAt) : 0;
            const updMs = card.updatedAt ? Date.parse(card.updatedAt) : revMs;
            merged[qid] = normalizeRecord({
                box: card.box,
                nextDueAt: Number.isFinite(dueMs) && dueMs > 0 ? dueMs : 0,
                lastReviewedAt: Number.isFinite(revMs) && revMs > 0 ? revMs : 0,
                streak: card.correctStreak,
                reviews: card.totalReviews,
                misses: card.totalMisses,
                bookmarked: card.bookmarked === true,
                updatedAt: Number.isFinite(updMs) && updMs > 0 ? updMs : 0,
            }) || merged[qid];
        }

        const key = resolveAccountKey(accountId);
        const store = resolveStorage(storage);
        if (key && store && typeof store.setItem === 'function') {
            try {
                store.setItem(key, JSON.stringify(merged));
            } catch {
                // Ignore storage quota errors.
            }
        }

        return {
            ok: true,
            synced: true,
            map: merged,
            dueCount: Number(payload.dueCount) || 0,
            bookmarkedCount: Number(payload.bookmarkedCount) || 0,
            totalTracked: Number(payload.totalTracked) || payload.cards.length,
        };
    } catch {
        return { ok: false, map: localMap, synced: false };
    }
}
