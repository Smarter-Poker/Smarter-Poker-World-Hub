/**
 * Pure ESM Spoiler-Free Shareable Mini-Quiz Codec for "Challenge Your Poker Group".
 *
 * Encodes 1-3 topic slugs, question count (5-10), creator display name/title,
 * and an optional deterministic seed into a compact URL-safe token.
 *
 * Security / Spoiler-Free Invariant:
 * - Never encodes answer keys, correctIndex values, or explanations in URLs.
 * - Resolves deterministically against PUBLIC_QUIZ_TOPICS using a seeded PRNG
 *   so every member of a poker group receives the exact same question sequence.
 */
import { PUBLIC_QUIZ_TOPICS } from './publicQuizTopics.mjs';

export const GROUP_QUIZ_MIN_QUESTIONS = 5;
export const GROUP_QUIZ_MAX_QUESTIONS = 10;
export const GROUP_QUIZ_MAX_TOPICS = 3;
export const GROUP_QUIZ_DEFAULT_TOPICS = Object.freeze(['gto-preflop-fundamentals', 'pot-odds-and-equity']);

const VALID_TOPIC_SLUGS = new Set(Object.keys(PUBLIC_QUIZ_TOPICS));

function sanitizeText(value, maxLen = 40, fallback = '') {
    if (typeof value !== 'string') return fallback;
    const cleaned = value
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim()
        .slice(0, maxLen);
    return cleaned || fallback;
}

function sanitizeSeed(seed) {
    if (typeof seed === 'number' && Number.isFinite(seed)) {
        return String(Math.abs(Math.trunc(seed))).slice(0, 16) || 'sp2026';
    }
    if (typeof seed === 'string') {
        const cleaned = seed.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16);
        if (cleaned) return cleaned;
    }
    return 'sp2026';
}

function clampQuestionCount(value) {
    const n = Math.trunc(Number(value));
    if (!Number.isFinite(n)) return GROUP_QUIZ_MIN_QUESTIONS;
    return Math.max(GROUP_QUIZ_MIN_QUESTIONS, Math.min(GROUP_QUIZ_MAX_QUESTIONS, n));
}

function normalizeTopics(rawTopics) {
    const list = Array.isArray(rawTopics)
        ? rawTopics
        : typeof rawTopics === 'string'
            ? rawTopics.split(',')
            : [];
    const unique = [];
    const seen = new Set();
    for (const entry of list) {
        const slug = typeof entry === 'string' ? entry.trim().toLowerCase() : '';
        if (!slug || seen.has(slug) || !VALID_TOPIC_SLUGS.has(slug)) continue;
        seen.add(slug);
        unique.push(slug);
        if (unique.length >= GROUP_QUIZ_MAX_TOPICS) break;
    }
    return unique;
}

/** Isomorphic UTF-8 -> base64url encoder (works in Node and all browsers). */
function toBase64Url(input) {
    const str = String(input ?? '');
    if (typeof Buffer !== 'undefined') {
        return Buffer.from(str, 'utf8')
            .toString('base64')
            .replace(/\+/g, '-')
            .replace(/\//g, '_')
            .replace(/=+$/g, '');
    }
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/** Isomorphic base64url -> UTF-8 decoder (works in Node and all browsers). */
function fromBase64Url(token) {
    const raw = typeof token === 'string' ? token.trim() : '';
    if (!raw || raw.length > 1024 || !/^[A-Za-z0-9_-]+$/.test(raw)) return null;
    const padded = raw.replace(/-/g, '+').replace(/_/g, '/')
        + '='.repeat((4 - (raw.length % 4)) % 4);
    try {
        if (typeof Buffer !== 'undefined') {
            return Buffer.from(padded, 'base64').toString('utf8');
        }
        const binary = atob(padded);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) {
            bytes[i] = binary.charCodeAt(i);
        }
        return new TextDecoder().decode(bytes);
    } catch {
        return null;
    }
}

/** Deterministic FNV-1a 32-bit string hash. */
function fnv1a32(str) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < str.length; i += 1) {
        hash ^= str.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }
    return hash >>> 0;
}

/** Deterministic Mulberry32 PRNG. */
function mulberry32(seedInt) {
    let a = seedInt >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * Encode a group quiz configuration into a compact, spoiler-free URL token.
 * Keys: t (topics), n (count), c (creatorName), g (groupTitle), s (seed).
 */
export function encodeGroupQuizConfig({
    topics = GROUP_QUIZ_DEFAULT_TOPICS,
    count = GROUP_QUIZ_MIN_QUESTIONS,
    creatorName = '',
    title = '',
    seed = 'sp2026',
} = {}) {
    const validTopics = normalizeTopics(topics);
    const resolvedTopics = validTopics.length > 0 ? validTopics : [...GROUP_QUIZ_DEFAULT_TOPICS];
    const resolvedCount = clampQuestionCount(count);
    const cleanCreator = sanitizeText(creatorName, 32, '');
    const cleanTitle = sanitizeText(title, 48, '');
    const cleanSeed = sanitizeSeed(seed);

    const compact = {
        v: 1,
        t: resolvedTopics,
        n: resolvedCount,
        s: cleanSeed,
    };
    if (cleanCreator) compact.c = cleanCreator;
    if (cleanTitle) compact.g = cleanTitle;

    return toBase64Url(JSON.stringify(compact));
}

/**
 * Decode and validate a group quiz token. Rejects malformed or unknown topics.
 */
export function decodeGroupQuizConfig(token) {
    const raw = typeof token === 'string' ? token.trim() : '';
    if (!raw || raw.length > 1024) {
        return { ok: false, error: 'invalid_group_quiz_token' };
    }
    const decodedJson = fromBase64Url(raw);
    if (!decodedJson) {
        return { ok: false, error: 'invalid_group_quiz_token' };
    }
    let parsed = null;
    try {
        parsed = JSON.parse(decodedJson);
    } catch {
        return { ok: false, error: 'invalid_group_quiz_token' };
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { ok: false, error: 'invalid_group_quiz_token' };
    }

    const topics = normalizeTopics(parsed.t ?? parsed.topics);
    if (topics.length === 0) {
        return { ok: false, error: 'no_valid_topics' };
    }

    const count = clampQuestionCount(parsed.n ?? parsed.count);
    const creatorName = sanitizeText(parsed.c ?? parsed.creatorName, 32, 'Poker Group Host');
    const title = sanitizeText(parsed.g ?? parsed.title, 48, 'Poker Group Challenge');
    const seed = sanitizeSeed(parsed.s ?? parsed.seed);

    return {
        ok: true,
        error: null,
        topics,
        count,
        creatorName,
        title,
        seed,
    };
}

/**
 * Deterministically resolve a group quiz config (or encoded token) into its
 * exact question deck from PUBLIC_QUIZ_TOPICS.
 */
export function resolveGroupQuizDeck(configOrToken) {
    const config = typeof configOrToken === 'string'
        ? decodeGroupQuizConfig(configOrToken)
        : (() => {
            const topics = normalizeTopics(configOrToken?.topics);
            if (topics.length === 0) return { ok: false, error: 'no_valid_topics' };
            return {
                ok: true,
                error: null,
                topics,
                count: clampQuestionCount(configOrToken?.count),
                creatorName: sanitizeText(configOrToken?.creatorName, 32, 'Poker Group Host'),
                title: sanitizeText(configOrToken?.title, 48, 'Poker Group Challenge'),
                seed: sanitizeSeed(configOrToken?.seed),
            };
        })();

    if (!config.ok) {
        return { ok: false, error: config.error, config: null, topicDetails: [], questions: [] };
    }

    const topicDetails = [];
    const pool = [];
    for (const slug of config.topics) {
        const topic = PUBLIC_QUIZ_TOPICS[slug];
        if (!topic || !Array.isArray(topic.questions)) continue;
        topicDetails.push({
            slug: topic.slug,
            title: topic.title,
            eyebrow: topic.eyebrow,
            educationalLevel: topic.educationalLevel || 'Intermediate',
        });
        for (const q of topic.questions) {
            pool.push({
                id: `${topic.slug}:${q.id}`,
                topicSlug: topic.slug,
                topicTitle: topic.title,
                question: q.question,
                options: Array.isArray(q.options) ? [...q.options] : [],
                correctIndex: q.correctIndex,
                explanation: q.explanation || '',
            });
        }
    }

    if (pool.length === 0) {
        return { ok: false, error: 'no_valid_questions', config: null, topicDetails: [], questions: [] };
    }

    const seedSignature = `${config.seed}|${config.topics.join(',')}|${config.count}`;
    const rand = mulberry32(fnv1a32(seedSignature));

    // Deterministic Fisher-Yates shuffle over the selected topic pool.
    const shuffled = [...pool];
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
        const j = Math.floor(rand() * (i + 1));
        const tmp = shuffled[i];
        shuffled[i] = shuffled[j];
        shuffled[j] = tmp;
    }

    const targetCount = Math.min(config.count, shuffled.length);
    const questions = shuffled.slice(0, targetCount);

    return {
        ok: true,
        error: null,
        config,
        topicDetails,
        questions,
    };
}

/**
 * Build a spoiler-free share URL for `/hub/trivia/group-quiz?q=...`.
 */
export function buildGroupQuizShareUrl(config, origin = 'https://smarter.poker') {
    const cleanOrigin = typeof origin === 'string' && origin.trim()
        ? origin.trim().replace(/\/+$/g, '')
        : 'https://smarter.poker';
    const encoded = encodeGroupQuizConfig(config);
    return `${cleanOrigin}/hub/trivia/group-quiz?q=${encodeURIComponent(encoded)}`;
}
