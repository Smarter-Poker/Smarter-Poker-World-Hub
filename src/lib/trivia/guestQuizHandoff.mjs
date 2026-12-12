/**
 * Guest-To-Registered Quiz Handoff Utility.
 *
 * Pure ESM, 100% SSR-safe helper that stores a guest's completed static SEO
 * quiz score in sessionStorage (4-hour TTL) so the Trivia Lobby and Daily
 * Trivia Ready screen can greet them seamlessly after sign-in/sign-up.
 */

export const GUEST_QUIZ_HANDOFF_KEY = 'sp-trivia-guest-quiz-handoff-v1';
export const GUEST_QUIZ_HANDOFF_TTL_MS = 4 * 60 * 60 * 1000;

function resolveStorage(explicitStorage) {
    if (explicitStorage && typeof explicitStorage.getItem === 'function') {
        return explicitStorage;
    }
    if (typeof window === 'undefined') return null;
    try {
        return window.sessionStorage || null;
    } catch {
        return null;
    }
}

function sanitizeText(value, maxLen) {
    const clean = String(value ?? '').trim().replace(/\s+/g, ' ');
    return clean.length > maxLen ? clean.slice(0, maxLen) : clean;
}

function sanitizeHandoffRecord(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const topicSlug = sanitizeText(raw.topicSlug, 120).toLowerCase();
    if (!topicSlug || !/^[a-z0-9-]+$/.test(topicSlug)) return null;

    const totalNum = Number(raw.total);
    const scoreNum = Number(raw.score);
    if (!Number.isInteger(totalNum) || totalNum < 1 || totalNum > 100) return null;
    if (!Number.isInteger(scoreNum) || scoreNum < 0 || scoreNum > totalNum) return null;

    const savedAt = Number(raw.savedAt);
    if (!Number.isFinite(savedAt) || savedAt <= 0) return null;

    const topicTitle = sanitizeText(raw.topicTitle, 160) || topicSlug;
    const source = sanitizeText(raw.source, 60) || 'seo_quiz';

    return {
        topicSlug,
        topicTitle,
        score: scoreNum,
        total: totalNum,
        source,
        savedAt,
    };
}

/**
 * Persist a guest quiz completion record into sessionStorage.
 * Returns the stored record or null when inputs or storage are unavailable.
 */
export function saveGuestQuizHandoff(
    { topicSlug, topicTitle, score, total, source = 'seo_quiz' } = {},
    { storage = null, nowMs = Date.now() } = {},
) {
    const store = resolveStorage(storage);
    if (!store || typeof store.setItem !== 'function') return null;

    const record = sanitizeHandoffRecord({
        topicSlug,
        topicTitle,
        score,
        total,
        source,
        savedAt: Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now(),
    });
    if (!record) return null;

    try {
        store.setItem(GUEST_QUIZ_HANDOFF_KEY, JSON.stringify(record));
        return record;
    } catch {
        return null;
    }
}

/**
 * Clear any stored guest quiz handoff record.
 */
export function clearGuestQuizHandoff({ storage = null } = {}) {
    const store = resolveStorage(storage);
    if (!store || typeof store.removeItem !== 'function') return false;
    try {
        store.removeItem(GUEST_QUIZ_HANDOFF_KEY);
        return true;
    } catch {
        return false;
    }
}

/**
 * Read the current unexpired guest quiz handoff record without clearing it.
 * Automatically evicts expired or corrupt records.
 */
export function readGuestQuizHandoff(nowMs = Date.now(), { storage = null } = {}) {
    const store = resolveStorage(storage);
    if (!store || typeof store.getItem !== 'function') return null;

    let raw = null;
    try {
        raw = store.getItem(GUEST_QUIZ_HANDOFF_KEY);
    } catch {
        return null;
    }
    if (!raw) return null;

    let parsed = null;
    try {
        parsed = JSON.parse(raw);
    } catch {
        clearGuestQuizHandoff({ storage: store });
        return null;
    }

    const record = sanitizeHandoffRecord(parsed);
    if (!record) {
        clearGuestQuizHandoff({ storage: store });
        return null;
    }

    const now = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
    if (now < record.savedAt - 60_000 || (now - record.savedAt) > GUEST_QUIZ_HANDOFF_TTL_MS) {
        clearGuestQuizHandoff({ storage: store });
        return null;
    }

    return record;
}

/**
 * Read and immediately clear the guest quiz handoff record (one-shot carry-over).
 */
export function consumeGuestQuizHandoff(nowMs = Date.now(), { storage = null } = {}) {
    const record = readGuestQuizHandoff(nowMs, { storage });
    if (!record) return null;
    clearGuestQuizHandoff({ storage });
    return record;
}
