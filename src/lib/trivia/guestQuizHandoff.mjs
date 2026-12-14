/**
 * Guest-To-Registered Quiz Handoff Utility.
 *
 * Pure ESM, 100% SSR-safe helper that stores a guest's completed static SEO
 * quiz score in localStorage (4-hour TTL) with sessionStorage mirror/fallback
 * so the Trivia Lobby and Daily Trivia Ready screen can greet them seamlessly
 * after sign-in/sign-up, even across new tabs or OAuth redirects.
 */

export const GUEST_QUIZ_HANDOFF_KEY = 'sp-trivia-guest-quiz-handoff-v1';
export const GUEST_QUIZ_HANDOFF_TTL_MS = 4 * 60 * 60 * 1000;

function resolveStorages(explicitStorage) {
    if (explicitStorage && typeof explicitStorage.getItem === 'function') {
        return [explicitStorage];
    }
    if (typeof window === 'undefined') return [];
    const stores = [];
    try {
        if (window.localStorage && typeof window.localStorage.getItem === 'function') {
            stores.push(window.localStorage);
        }
    } catch {
        // Ignore private-mode / quota restrictions on localStorage.
    }
    try {
        if (window.sessionStorage && typeof window.sessionStorage.getItem === 'function') {
            stores.push(window.sessionStorage);
        }
    } catch {
        // Ignore sessionStorage restrictions.
    }
    return stores;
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
 * Persist a guest quiz completion record into localStorage (with sessionStorage
 * mirror/fallback so same-tab and cross-tab flows both work seamlessly).
 * Returns the stored record or null when inputs or storage are unavailable.
 */
export function saveGuestQuizHandoff(
    { topicSlug, topicTitle, score, total, source = 'seo_quiz' } = {},
    { storage = null, nowMs = Date.now() } = {},
) {
    const stores = resolveStorages(storage);
    if (stores.length === 0) return null;

    const record = sanitizeHandoffRecord({
        topicSlug,
        topicTitle,
        score,
        total,
        source,
        savedAt: Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now(),
    });
    if (!record) return null;

    const serialized = JSON.stringify(record);
    let wroteAny = false;
    for (const store of stores) {
        if (typeof store.setItem !== 'function') continue;
        try {
            store.setItem(GUEST_QUIZ_HANDOFF_KEY, serialized);
            wroteAny = true;
        } catch {
            // Best-effort mirror across available storages.
        }
    }
    return wroteAny ? record : null;
}

/**
 * Clear any stored guest quiz handoff record.
 */
export function clearGuestQuizHandoff({ storage = null } = {}) {
    const stores = resolveStorages(storage);
    if (stores.length === 0) return false;
    let clearedAny = false;
    for (const store of stores) {
        if (typeof store.removeItem !== 'function') continue;
        try {
            store.removeItem(GUEST_QUIZ_HANDOFF_KEY);
            clearedAny = true;
        } catch {
            // Ignore remove errors on restricted storage.
        }
    }
    return clearedAny;
}

/**
 * Read the current unexpired guest quiz handoff record without clearing it.
 * Checks localStorage first, then falls back to sessionStorage.
 * Automatically evicts expired or corrupt records.
 */
export function readGuestQuizHandoff(nowMs = Date.now(), { storage = null } = {}) {
    const stores = resolveStorages(storage);
    if (stores.length === 0) return null;

    const now = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
    for (const store of stores) {
        if (typeof store.getItem !== 'function') continue;
        let raw = null;
        try {
            raw = store.getItem(GUEST_QUIZ_HANDOFF_KEY);
        } catch {
            continue;
        }
        if (!raw) continue;

        let parsed = null;
        try {
            parsed = JSON.parse(raw);
        } catch {
            clearGuestQuizHandoff({ storage: store });
            continue;
        }

        const record = sanitizeHandoffRecord(parsed);
        if (!record) {
            clearGuestQuizHandoff({ storage: store });
            continue;
        }

        if (now < record.savedAt - 60_000 || (now - record.savedAt) > GUEST_QUIZ_HANDOFF_TTL_MS) {
            clearGuestQuizHandoff({ storage: store });
            continue;
        }

        return record;
    }

    return null;
}

/**
 * Parse a guest quiz handoff record from URL query parameters
 * (`?quizTopic=...&quizScore=...&quizTotal=...`) so embed CTAs opening in a
 * new tab preserve the player's completed quiz result.
 */
export function readGuestQuizHandoffFromUrl(query, nowMs = Date.now()) {
    if (!query) return null;
    const readParam = (key) => {
        if (typeof URLSearchParams !== 'undefined' && query instanceof URLSearchParams) {
            return query.get(key);
        }
        if (typeof query === 'string') {
            try {
                const params = new URLSearchParams(query.startsWith('?') ? query.slice(1) : query);
                return params.get(key);
            } catch {
                return null;
            }
        }
        if (typeof query === 'object') {
            const val = query[key];
            return Array.isArray(val) ? val[0] : val;
        }
        return null;
    };

    const topicSlug = readParam('quizTopic') ?? readParam('topicSlug');
    const rawScore = readParam('quizScore') ?? readParam('score');
    const rawTotal = readParam('quizTotal') ?? readParam('total');
    const trimmedTopic = topicSlug === null || topicSlug === undefined ? '' : String(topicSlug).trim();
    const trimmedScore = rawScore === null || rawScore === undefined ? '' : String(rawScore).trim();
    const trimmedTotal = rawTotal === null || rawTotal === undefined ? '' : String(rawTotal).trim();
    if (!trimmedTopic || trimmedScore === '' || trimmedTotal === '') {
        return null;
    }
    const topicTitle = readParam('quizTitle') ?? readParam('topicTitle') ?? trimmedTopic;
    const source = readParam('quizSource') ?? readParam('source') ?? 'embed_quiz';
    return sanitizeHandoffRecord({
        topicSlug: trimmedTopic,
        topicTitle,
        score: Number(trimmedScore),
        total: Number(trimmedTotal),
        source,
        savedAt: Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now(),
    });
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
