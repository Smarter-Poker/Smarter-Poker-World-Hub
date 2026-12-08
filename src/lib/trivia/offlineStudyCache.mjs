/**
 * Account-isolated Offline Study Deck Cache.
 *
 * Allows authenticated players to keep drilling their zero-reward missed-hand
 * Study deck while offline (flights, subways, weak cellular) and queue
 * mastery review events to sync on reconnect.
 *
 * Security & Isolation Invariants:
 * - Every storage key is strictly scoped by `userId` (`sp.trivia.offline-study.v1.<userId>`).
 * - Only sanitized, zero-reward study items (id, question, options, correctIndex,
 *   explanation, category, difficulty) are persisted — NEVER tokens or receipts.
 * - `clearOfflineStudyCache(userId)` wipes a user's snapshot on account switch
 *   or sign-out so Account B can never see Account A's missed spots.
 */

export const OFFLINE_STUDY_CACHE_PREFIX = 'sp.trivia.offline-study.v1.';
export const OFFLINE_STUDY_QUEUE_PREFIX = 'sp.trivia.offline-study-queue.v1.';
export const MAX_OFFLINE_STUDY_ITEMS = 120;
export const MAX_OFFLINE_QUEUE_EVENTS = 200;

function safeStorage(storageOverride) {
    if (storageOverride) return storageOverride;
    if (typeof window === 'undefined') return null;
    try {
        return window.localStorage;
    } catch {
        return null;
    }
}

function normalizeUserKey(userId) {
    const clean = String(userId || '').trim();
    return clean.length >= 6 ? clean : '';
}

function sanitizeStudyItem(item) {
    if (!item || typeof item !== 'object') return null;
    const id = String(item.question_id || item.questionId || item.id || '').trim();
    const question = String(item.question || '').trim();
    const options = Array.isArray(item.options) ? item.options.map((o) => String(o ?? '')).slice(0, 4) : [];
    const correctIndex = Number.isInteger(item.correct_index)
        ? item.correct_index
        : Number.isInteger(item.correctIndex)
            ? item.correctIndex
            : -1;
    if (!id || !question || options.length < 2 || correctIndex < 0 || correctIndex >= options.length) {
        return null;
    }
    return {
        id,
        question_id: id,
        question,
        options,
        correct_index: correctIndex,
        explanation: String(item.explanation || '').trim(),
        category: String(item.category || 'gto_scenarios').trim(),
        difficulty: String(item.difficulty || 'medium').trim(),
        miss_count: Math.max(1, Number(item.miss_count ?? item.missCount ?? 1) || 1),
    };
}

export function saveOfflineStudyDeck(userId, items, { storage = null, now = Date.now() } = {}) {
    const uid = normalizeUserKey(userId);
    const store = safeStorage(storage);
    if (!uid || !store) return { saved: 0 };
    const sanitized = (Array.isArray(items) ? items : [])
        .map(sanitizeStudyItem)
        .filter(Boolean)
        .slice(0, MAX_OFFLINE_STUDY_ITEMS);
    try {
        store.setItem(
            `${OFFLINE_STUDY_CACHE_PREFIX}${uid}`,
            JSON.stringify({
                version: 1,
                userId: uid,
                savedAt: now,
                items: sanitized,
            }),
        );
        return { saved: sanitized.length, savedAt: now };
    } catch {
        return { saved: 0 };
    }
}

export function loadOfflineStudyDeck(userId, { storage = null } = {}) {
    const uid = normalizeUserKey(userId);
    const store = safeStorage(storage);
    if (!uid || !store) return { items: [], savedAt: null };
    try {
        const raw = store.getItem(`${OFFLINE_STUDY_CACHE_PREFIX}${uid}`);
        if (!raw) return { items: [], savedAt: null };
        const parsed = JSON.parse(raw);
        if (!parsed || parsed.userId !== uid || !Array.isArray(parsed.items)) {
            return { items: [], savedAt: null };
        }
        return {
            items: parsed.items.map(sanitizeStudyItem).filter(Boolean),
            savedAt: Number.isFinite(Number(parsed.savedAt)) ? Number(parsed.savedAt) : null,
        };
    } catch {
        return { items: [], savedAt: null };
    }
}

export function queueOfflineStudyReview(userId, { questionId, mastered = false, answeredCorrectly = false } = {}, { storage = null, now = Date.now() } = {}) {
    const uid = normalizeUserKey(userId);
    const store = safeStorage(storage);
    const qid = String(questionId || '').trim();
    if (!uid || !store || !qid) return [];
    const existing = loadOfflineStudyQueue(uid, { storage: store });
    const next = [
        ...existing.filter((entry) => entry.questionId !== qid),
        { questionId: qid, mastered: Boolean(mastered), answeredCorrectly: Boolean(answeredCorrectly), recordedAt: now },
    ].slice(-MAX_OFFLINE_QUEUE_EVENTS);
    try {
        store.setItem(`${OFFLINE_STUDY_QUEUE_PREFIX}${uid}`, JSON.stringify({ userId: uid, events: next }));
    } catch {
        // Non-blocking storage quota fallback
    }
    return next;
}

export function loadOfflineStudyQueue(userId, { storage = null } = {}) {
    const uid = normalizeUserKey(userId);
    const store = safeStorage(storage);
    if (!uid || !store) return [];
    try {
        const raw = store.getItem(`${OFFLINE_STUDY_QUEUE_PREFIX}${uid}`);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!parsed || parsed.userId !== uid || !Array.isArray(parsed.events)) return [];
        return parsed.events;
    } catch {
        return [];
    }
}

export function clearOfflineStudyQueue(userId, { storage = null } = {}) {
    const uid = normalizeUserKey(userId);
    const store = safeStorage(storage);
    if (!uid || !store) return;
    try {
        store.removeItem(`${OFFLINE_STUDY_QUEUE_PREFIX}${uid}`);
    } catch {
        // Ignore storage removal errors
    }
}

export function clearOfflineStudyCache(userId, { storage = null } = {}) {
    const uid = normalizeUserKey(userId);
    const store = safeStorage(storage);
    if (!uid || !store) return;
    try {
        store.removeItem(`${OFFLINE_STUDY_CACHE_PREFIX}${uid}`);
        store.removeItem(`${OFFLINE_STUDY_QUEUE_PREFIX}${uid}`);
    } catch {
        // Ignore storage removal errors
    }
}
