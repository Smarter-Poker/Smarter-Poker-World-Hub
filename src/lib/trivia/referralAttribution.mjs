/**
 * First-Party Trivia Referral Attribution & Spoiler-Free Spot Share Helpers
 *
 * Pure isomorphic module (Node + browser). Validates allowlisted `?ref=` query
 * parameters, persists them across `/auth/login` redirects via sessionStorage
 * (fail-safe in SSR/private mode), and builds spoiler-free poker-spot discussion
 * prompts for Discord, X, and group chats.
 */

export const TRIVIA_REFERRAL_STORAGE_KEY = 'sp.trivia.referral.v1';

export const ALLOWED_TRIVIA_REFS = Object.freeze([
    'trivia_seo_quiz',
    'trivia_embed',
    'trivia_invite',
    'trivia_share',
    'trivia_spot',
    'hub_training',
    'hub_venue',
]);

const ALLOWED_SET = new Set(ALLOWED_TRIVIA_REFS);

export function normalizeTriviaRef(raw) {
    const val = Array.isArray(raw) ? raw[0] : raw;
    if (typeof val !== 'string') return null;
    const cleaned = val.trim().toLowerCase();
    return ALLOWED_SET.has(cleaned) ? cleaned : null;
}

/**
 * Reads `?ref=` from a URL/query object or window.location.search, validates it
 * against ALLOWED_TRIVIA_REFS, and stores it in sessionStorage so attribution
 * survives `/auth/login` redirects. Returns the active validated ref or null.
 */
export function captureTriviaReferral(queryOrSearch = null, storage = null) {
    let candidate = null;
    if (queryOrSearch && typeof queryOrSearch === 'object') {
        candidate = normalizeTriviaRef(queryOrSearch.ref);
    } else if (typeof queryOrSearch === 'string' && queryOrSearch.trim()) {
        try {
            const params = new URLSearchParams(queryOrSearch.startsWith('?') ? queryOrSearch : `?${queryOrSearch}`);
            candidate = normalizeTriviaRef(params.get('ref'));
        } catch {
            candidate = null;
        }
    } else if (typeof window !== 'undefined' && window.location?.search) {
        try {
            const params = new URLSearchParams(window.location.search);
            candidate = normalizeTriviaRef(params.get('ref'));
        } catch {
            candidate = null;
        }
    }

    const store = storage || (typeof window !== 'undefined' ? window.sessionStorage : null);
    if (candidate) {
        try {
            store?.setItem?.(TRIVIA_REFERRAL_STORAGE_KEY, candidate);
        } catch {
            // Private mode / quota errors never break navigation.
        }
        return candidate;
    }

    return getStoredTriviaReferral(store);
}

export function getStoredTriviaReferral(storage = null) {
    const store = storage || (typeof window !== 'undefined' ? window.sessionStorage : null);
    if (!store || typeof store.getItem !== 'function') return null;
    try {
        return normalizeTriviaRef(store.getItem(TRIVIA_REFERRAL_STORAGE_KEY));
    } catch {
        return null;
    }
}

/**
 * Builds a spoiler-free poker spot discussion prompt (question + A-D options,
 * never exposing the correct answer) for posting in Discord, X, or group chats.
 */
export function buildSpoilerFreeSpotShareText({
    question = '',
    options = [],
    categoryLabel = 'Poker Trivia',
    topicSlug = null,
    baseUrl = 'https://smarter.poker',
} = {}) {
    const cleanQuestion = String(question || '').replace(/\s+/g, ' ').trim();
    const cleanOptions = (Array.isArray(options) ? options : [])
        .map((opt) => String(opt || '').replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .slice(0, 6);
    if (!cleanQuestion || cleanOptions.length < 2) return '';

    const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
    const lines = [
        `Smarter.Poker Spot Check | ${String(categoryLabel || 'Poker Trivia').trim()}`,
        cleanQuestion,
        ...cleanOptions.map((opt, idx) => `${letters[idx] || idx + 1}) ${opt}`),
    ];
    const cleanSlug = typeof topicSlug === 'string' && /^[a-z0-9-]+$/i.test(topicSlug.trim())
        ? topicSlug.trim().toLowerCase()
        : null;
    const shareUrl = cleanSlug
        ? `${baseUrl}/hub/trivia/quiz/${cleanSlug}?ref=trivia_spot`
        : `${baseUrl}/hub/trivia/daily?ref=trivia_spot`;
    lines.push(`What Is Your Play? Test Yourself Free: ${shareUrl}`);
    return lines.join('\n');
}
