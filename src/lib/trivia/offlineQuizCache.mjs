/**
 * Offline Cache & Hydration Helper for Static SEO Poker Quizzes.
 *
 * Persists static quiz topics in localStorage under `sp-trivia-offline-quizzes-v1`.
 * Pure ESM, 100% SSR-safe, zero PII, zero DB writes.
 */

export const OFFLINE_QUIZ_CACHE_KEY = 'sp-trivia-offline-quizzes-v1';
const MAX_CACHED_TOPICS = 64;

function resolveStorage(explicitStorage) {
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

function readCacheMap(store) {
    if (!store || typeof store.getItem !== 'function') return {};
    try {
        const raw = store.getItem(OFFLINE_QUIZ_CACHE_KEY);
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
        return parsed;
    } catch {
        return {};
    }
}

function writeCacheMap(store, map) {
    if (!store || typeof store.setItem !== 'function') return { ok: false, savedSlugs: new Set(), totalCached: 0 };
    try {
        const entries = Object.entries(map);
        const boundedEntries = entries.length > MAX_CACHED_TOPICS
            ? entries
                .sort((a, b) => (Number(b[1]?.cachedAt) || 0) - (Number(a[1]?.cachedAt) || 0))
                .slice(0, MAX_CACHED_TOPICS)
            : entries;
        const bounded = Object.fromEntries(boundedEntries);
        store.setItem(OFFLINE_QUIZ_CACHE_KEY, JSON.stringify(bounded));
        return {
            ok: true,
            savedSlugs: new Set(boundedEntries.map(([slug]) => slug)),
            totalCached: boundedEntries.length,
        };
    } catch {
        return { ok: false, savedSlugs: new Set(), totalCached: 0 };
    }
}

function normalizeQuizQuestion(q) {
    if (!q || typeof q !== 'object') return null;
    const id = String(q.id || '').trim();
    const question = String(q.question || '').trim();
    const options = Array.isArray(q.options) ? q.options.map((o) => String(o ?? '').trim()).filter(Boolean) : [];
    const correctIndex = Number(q.correctIndex);
    const explanation = String(q.explanation || '').trim();
    if (!id || !question || options.length < 2) return null;
    if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= options.length) return null;
    return {
        id,
        question,
        options,
        correctIndex,
        explanation,
    };
}

function normalizeQuizTopic(topic, existingEntry = null, nowMs = Date.now()) {
    if (!topic || typeof topic !== 'object' || Array.isArray(topic)) return null;
    const slug = String(topic.slug || '').trim().toLowerCase();
    if (!slug || !/^[a-z0-9-]+$/.test(slug)) return null;

    const incomingQuestions = Array.isArray(topic.questions)
        ? topic.questions.map(normalizeQuizQuestion).filter(Boolean)
        : [];
    const existingQuestions = Array.isArray(existingEntry?.questions)
        ? existingEntry.questions.map(normalizeQuizQuestion).filter(Boolean)
        : [];
    // Never let a shorter deck (e.g., 3-question embed preview) clobber a longer
    // cached full deck (e.g., 5-question topic page) for the same slug.
    const preservedQuestions = incomingQuestions.length > 0 && incomingQuestions.length >= existingQuestions.length
        ? incomingQuestions
        : existingQuestions;

    const questionCount = preservedQuestions.length > 0
        ? preservedQuestions.length
        : Number.isInteger(Number(topic.questionCount)) && Number(topic.questionCount) > 0
            ? Number(topic.questionCount)
            : 5;

    return {
        slug,
        title: String(topic.title || existingEntry?.title || slug).trim(),
        heading: String(topic.heading || topic.title || existingEntry?.heading || slug).trim(),
        eyebrow: String(topic.eyebrow || existingEntry?.eyebrow || '').trim(),
        description: String(topic.description || existingEntry?.description || '').trim(),
        educationalLevel: String(topic.educationalLevel || existingEntry?.educationalLevel || 'Intermediate').trim(),
        relatedTrainingHref: String(topic.relatedTrainingHref || existingEntry?.relatedTrainingHref || '/hub/training').trim(),
        questionCount,
        questions: preservedQuestions,
        cachedAt: Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now(),
    };
}

/**
 * Cache a single static SEO quiz topic in localStorage.
 */
export function cacheOfflineQuizTopic(topic, { storage = null, nowMs = Date.now() } = {}) {
    const store = resolveStorage(storage);
    if (!store) return false;
    const current = readCacheMap(store);
    const slug = String(topic?.slug || '').trim().toLowerCase();
    const normalized = normalizeQuizTopic(topic, current[slug] || null, nowMs);
    if (!normalized) return false;
    current[normalized.slug] = normalized;
    const writeResult = writeCacheMap(store, current);
    return writeResult.ok;
}

/**
 * Read a cached static SEO quiz topic by slug.
 */
export function readOfflineQuizTopic(slug, { storage = null } = {}) {
    const cleanSlug = String(slug || '').trim().toLowerCase();
    if (!cleanSlug) return null;
    const store = resolveStorage(storage);
    if (!store) return null;
    const current = readCacheMap(store);
    const entry = current[cleanSlug];
    if (!entry || typeof entry !== 'object') return null;
    return entry;
}

/**
 * List all cached static SEO quiz topic slugs.
 */
export function listCachedOfflineQuizSlugs({ storage = null } = {}) {
    const store = resolveStorage(storage);
    if (!store) return [];
    const current = readCacheMap(store);
    return Object.keys(current).filter((slug) => /^[a-z0-9-]+$/.test(slug));
}

/**
 * Sync a batch of static SEO quiz topics into localStorage in one atomic write.
 * Preserves previously cached full question sets when syncing summary cards.
 */
export function syncAllStaticQuizTopicsOffline(topics, { storage = null, nowMs = Date.now() } = {}) {
    const store = resolveStorage(storage);
    if (!store || !Array.isArray(topics)) {
        return { synced: 0, totalCached: 0 };
    }
    const current = readCacheMap(store);
    const attemptedSlugs = new Set();
    for (const topic of topics) {
        const slug = String(topic?.slug || '').trim().toLowerCase();
        const normalized = normalizeQuizTopic(topic, current[slug] || null, nowMs);
        if (!normalized) continue;
        current[normalized.slug] = normalized;
        attemptedSlugs.add(normalized.slug);
    }
    const writeResult = writeCacheMap(store, current);
    if (!writeResult.ok) {
        return {
            synced: 0,
            totalCached: listCachedOfflineQuizSlugs({ storage: store }).length,
        };
    }
    let clampedSynced = 0;
    for (const slug of attemptedSlugs) {
        if (writeResult.savedSlugs.has(slug)) clampedSynced += 1;
    }
    return {
        synced: clampedSynced,
        totalCached: writeResult.totalCached,
    };
}
