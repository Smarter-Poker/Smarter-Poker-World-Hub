/**
 * Deterministic Leitner Spaced-Repetition & Zero-Reward Miss Drill Helpers
 *
 * Pure isomorphic module (Node + browser). Operates strictly over already-settled
 * missed questions returned by GET /api/trivia/study-misses and persists client-side
 * Leitner box progress in account-scoped localStorage. Never calls any reward,
 * wager, or session-grading API.
 */

import { TRAINING_SPOT_MAP } from './trainingSpotMap.mjs';

export const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const LEITNER_MIN_BOX = 1;
export const LEITNER_MAX_BOX = 4;

export const LEITNER_INTERVAL_DAYS = Object.freeze({
    1: 0,
    2: 1,
    3: 3,
    4: 7,
});

export const STUDY_SRS_STORAGE_PREFIX = 'smarter_trivia_study_srs_v1:';

export function getStudySrsStorageKey(userId) {
    const cleanId = typeof userId === 'string' ? userId.trim() : '';
    if (!cleanId) return null;
    return `${STUDY_SRS_STORAGE_PREFIX}${cleanId}`;
}

export function normalizeSrsEntry(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const rawBox = Number(raw.box);
    const box = Number.isInteger(rawBox)
        ? Math.min(Math.max(rawBox, LEITNER_MIN_BOX), LEITNER_MAX_BOX)
        : LEITNER_MIN_BOX;
    const nextDueAt = Number.isFinite(Number(raw.nextDueAt)) ? Number(raw.nextDueAt) : 0;
    const lastReviewedAt = Number.isFinite(Number(raw.lastReviewedAt)) ? Number(raw.lastReviewedAt) : 0;
    const correctStreak = Number.isInteger(Number(raw.correctStreak)) && Number(raw.correctStreak) >= 0
        ? Number(raw.correctStreak)
        : 0;
    return {
        box,
        nextDueAt,
        lastReviewedAt,
        correctStreak,
    };
}

export function sanitizeStudySrsState(rawState) {
    if (!rawState || typeof rawState !== 'object' || Array.isArray(rawState)) return {};
    const clean = {};
    for (const [questionId, entry] of Object.entries(rawState)) {
        if (typeof questionId !== 'string' || !questionId.trim()) continue;
        const normalized = normalizeSrsEntry(entry);
        if (normalized) {
            clean[questionId] = normalized;
        }
    }
    return clean;
}

export function loadStudySrsState(userId, storage = null) {
    const key = getStudySrsStorageKey(userId);
    if (!key) return {};
    const store = storage || (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store || typeof store.getItem !== 'function') return {};
    try {
        const raw = store.getItem(key);
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        return sanitizeStudySrsState(parsed);
    } catch (_err) {
        return {};
    }
}

export function saveStudySrsState(userId, state, storage = null) {
    const key = getStudySrsStorageKey(userId);
    if (!key) return false;
    const store = storage || (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store || typeof store.setItem !== 'function') return false;
    try {
        const clean = sanitizeStudySrsState(state);
        store.setItem(key, JSON.stringify(clean));
        return true;
    } catch (_err) {
        return false;
    }
}

/**
 * Pure Leitner state transition for a single reviewed question.
 * - gotIt === true: increments box up to 4 and schedules nextDueAt by box interval (1d, 3d, 7d).
 * - gotIt === false: resets to box 1 with nextDueAt = nowMs (due immediately).
 */
export function recordStudyReview(state, questionId, gotIt, nowMs = Date.now()) {
    const safeState = sanitizeStudySrsState(state);
    const qid = typeof questionId === 'string' ? questionId.trim() : '';
    if (!qid) return safeState;

    const now = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
    const prev = safeState[qid] || {
        box: LEITNER_MIN_BOX,
        nextDueAt: 0,
        lastReviewedAt: 0,
        correctStreak: 0,
    };

    const nextBox = gotIt === true
        ? Math.min(LEITNER_MAX_BOX, prev.box + 1)
        : LEITNER_MIN_BOX;
    const intervalDays = LEITNER_INTERVAL_DAYS[nextBox] ?? 0;
    const nextDueAt = gotIt === true
        ? now + intervalDays * MS_PER_DAY
        : now;

    return {
        ...safeState,
        [qid]: {
            box: nextBox,
            nextDueAt,
            lastReviewedAt: now,
            correctStreak: gotIt === true ? prev.correctStreak + 1 : 0,
        },
    };
}

export function isItemDueForReview(item, srsState, nowMs = Date.now()) {
    if (!item || !item.questionId) return false;
    const safeState = srsState && typeof srsState === 'object' ? srsState : {};
    const entry = normalizeSrsEntry(safeState[item.questionId]);
    if (!entry) return true;
    if (entry.box <= LEITNER_MIN_BOX) return true;
    return entry.nextDueAt <= nowMs;
}

export function isItemMastered(item, srsState, nowMs = Date.now()) {
    if (!item || !item.questionId) return false;
    const safeState = srsState && typeof srsState === 'object' ? srsState : {};
    const entry = normalizeSrsEntry(safeState[item.questionId]);
    if (!entry) return false;
    return entry.box >= LEITNER_MAX_BOX && entry.nextDueAt > nowMs;
}

export function getLeitnerBoxLabel(entry, nowMs = Date.now()) {
    const normalized = normalizeSrsEntry(entry);
    if (!normalized) return 'Box 1 (Due Now)';
    if (normalized.box >= LEITNER_MAX_BOX && normalized.nextDueAt > nowMs) {
        return 'Box 4 (Mastered - 7d)';
    }
    if (normalized.box <= LEITNER_MIN_BOX || normalized.nextDueAt <= nowMs) {
        return `Box ${normalized.box} (Due Now)`;
    }
    const days = LEITNER_INTERVAL_DAYS[normalized.box] ?? 0;
    return `Box ${normalized.box} (${days}d Interval)`;
}

function compareDeckItems(a, b, safeState, nowMs, weakestCategory) {
    const aDue = isItemDueForReview(a, safeState, nowMs) ? 0 : 1;
    const bDue = isItemDueForReview(b, safeState, nowMs) ? 0 : 1;
    if (aDue !== bDue) return aDue - bDue;

    const aWeak = weakestCategory && a.category === weakestCategory ? 0 : 1;
    const bWeak = weakestCategory && b.category === weakestCategory ? 0 : 1;
    if (aWeak !== bWeak) return aWeak - bWeak;

    const aBox = normalizeSrsEntry(safeState[a.questionId])?.box ?? LEITNER_MIN_BOX;
    const bBox = normalizeSrsEntry(safeState[b.questionId])?.box ?? LEITNER_MIN_BOX;
    if (aBox !== bBox) return aBox - bBox;

    const aMiss = Number(a.missCount) || 1;
    const bMiss = Number(b.missCount) || 1;
    if (aMiss !== bMiss) return bMiss - aMiss;

    const aId = String(a.questionId || '');
    const bId = String(b.questionId || '');
    return aId.localeCompare(bId);
}

/**
 * Partitions missed questions into Leitner study buckets:
 * - dueToday: box 1 or nextDueAt <= nowMs
 * - weakestCategory / weakestCategoryItems: category with highest total misses
 * - mastered: box 4 and not currently due
 * - counts: { dueToday, weakestCategory, all, mastered }
 */
export function partitionStudyDeck(items, srsState, nowMs = Date.now()) {
    const list = Array.isArray(items) ? items.filter((item) => item && typeof item.questionId === 'string') : [];
    const safeState = sanitizeStudySrsState(srsState);
    const now = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();

    const categoryTotals = new Map();
    for (const item of list) {
        const cat = typeof item.category === 'string' && item.category.trim() ? item.category.trim() : null;
        if (!cat) continue;
        const prev = categoryTotals.get(cat) || { missSum: 0, itemCount: 0 };
        prev.missSum += Math.max(1, Number(item.missCount) || 1);
        prev.itemCount += 1;
        categoryTotals.set(cat, prev);
    }

    let weakestCategory = null;
    let bestStats = null;
    for (const [cat, stats] of categoryTotals.entries()) {
        if (
            !bestStats
            || stats.missSum > bestStats.missSum
            || (stats.missSum === bestStats.missSum && stats.itemCount > bestStats.itemCount)
            || (stats.missSum === bestStats.missSum && stats.itemCount === bestStats.itemCount && cat.localeCompare(weakestCategory) < 0)
        ) {
            weakestCategory = cat;
            bestStats = stats;
        }
    }

    const dueToday = list
        .filter((item) => isItemDueForReview(item, safeState, now))
        .sort((a, b) => compareDeckItems(a, b, safeState, now, weakestCategory));

    const weakestCategoryItems = weakestCategory
        ? list
            .filter((item) => item.category === weakestCategory)
            .sort((a, b) => compareDeckItems(a, b, safeState, now, weakestCategory))
        : [];

    const mastered = list
        .filter((item) => isItemMastered(item, safeState, now))
        .sort((a, b) => String(a.questionId).localeCompare(String(b.questionId)));

    return {
        dueToday,
        weakestCategory,
        weakestCategoryItems,
        mastered,
        counts: {
            dueToday: dueToday.length,
            weakestCategory: weakestCategoryItems.length,
            all: list.length,
            mastered: mastered.length,
        },
    };
}

export function isDrillableStudyItem(item) {
    if (!item || typeof item !== 'object') return false;
    if (typeof item.questionId !== 'string' || !item.questionId.trim()) return false;
    if (typeof item.question !== 'string' || !item.question.trim()) return false;
    if (!Array.isArray(item.options) || item.options.length < 2) return false;
    if (!item.options.every((opt) => typeof opt === 'string' && opt.trim().length > 0)) return false;
    if (!Number.isInteger(item.correctIndex)) return false;
    if (item.correctIndex < 0 || item.correctIndex >= item.options.length) return false;
    return true;
}

/**
 * Selects up to `limit` valid drill questions prioritized by due status, weakest category,
 * lowest Leitner box, and highest miss count. Pure and deterministic.
 */
export function buildMissDrillQuestions(items, srsState, limit = 10, nowMs = Date.now()) {
    const safeLimit = Number.isFinite(Number(limit)) ? Math.max(0, Math.floor(Number(limit))) : 10;
    if (safeLimit === 0) return [];

    const validItems = (Array.isArray(items) ? items : []).filter(isDrillableStudyItem);
    if (validItems.length === 0) return [];

    const safeState = sanitizeStudySrsState(srsState);
    const now = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
    const { weakestCategory } = partitionStudyDeck(validItems, safeState, now);

    return validItems
        .slice()
        .sort((a, b) => compareDeckItems(a, b, safeState, now, weakestCategory))
        .slice(0, safeLimit);
}

/**
 * Parses and allowlists URL query parameters for /hub/trivia/study deep-links:
 *   - queue=revenge -> studyMode: 'revenge_queue'
 *   - category=<valid TRAINING_SPOT_MAP key> -> categoryFilter
 *   - drill=1 | drill=true -> autoDrill: true (zero-reward local practice only)
 */
export function resolveStudyQueryParams(query) {
    const safeQuery = query && typeof query === 'object' ? query : {};
    const first = (val) => (Array.isArray(val) ? val[0] : val);

    const rawQueue = first(safeQuery.queue);
    const queue = typeof rawQueue === 'string' && rawQueue.trim().toLowerCase() === 'revenge'
        ? 'revenge'
        : null;

    const rawCategory = first(safeQuery.category);
    const normalizedCategory = typeof rawCategory === 'string' ? rawCategory.trim().toLowerCase() : '';
    const category = normalizedCategory && Object.prototype.hasOwnProperty.call(TRAINING_SPOT_MAP, normalizedCategory)
        ? normalizedCategory
        : null;

    const ALLOWED_STUDY_TABS = new Set(['due_today', 'revenge_queue', 'weakest_category', 'bookmarked', 'all', 'mastered']);
    const rawTab = first(safeQuery.tab);
    const normalizedTab = typeof rawTab === 'string' ? rawTab.trim().toLowerCase() : '';
    const tab = ALLOWED_STUDY_TABS.has(normalizedTab) ? normalizedTab : null;

    const rawDrill = first(safeQuery.drill);
    const normalizedDrill = typeof rawDrill === 'string' ? rawDrill.trim().toLowerCase() : '';
    const autoDrill = normalizedDrill === '1' || normalizedDrill === 'true';

    return {
        queue,
        ...(tab ? { tab } : {}),
        category,
        autoDrill,
    };
}

/**
 * Builds a validated /hub/trivia/study deep-link targeting a specific Trivia
 * category and optionally launching the zero-reward local Miss Practice Drill.
 */
export function buildStudyMissDrillHref(category, { autoDrill = true } = {}) {
    const normalized = typeof category === 'string' ? category.trim().toLowerCase() : '';
    const params = new URLSearchParams();
    if (normalized && Object.prototype.hasOwnProperty.call(TRAINING_SPOT_MAP, normalized)) {
        params.set('category', normalized);
    }
    if (autoDrill) {
        params.set('drill', '1');
    }
    const qs = params.toString();
    return qs ? `/hub/trivia/study?${qs}` : '/hub/trivia/study';
}

export const STUDY_BOOKMARKS_STORAGE_PREFIX = 'smarter_trivia_study_bookmarks_v1:';
const MAX_STUDY_BOOKMARKS = 100;

export function getStudyBookmarksStorageKey(userId) {
    const cleanId = typeof userId === 'string' ? userId.trim() : '';
    if (!cleanId) return null;
    return `${STUDY_BOOKMARKS_STORAGE_PREFIX}${cleanId}`;
}

export function sanitizeStudyBookmarkItem(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const questionId = typeof raw.questionId === 'string' ? raw.questionId.trim() : '';
    const question = typeof raw.question === 'string' ? raw.question.trim() : '';
    const options = Array.isArray(raw.options)
        ? raw.options.filter((opt) => typeof opt === 'string' && opt.trim().length > 0)
        : [];
    const correctIndex = Number(raw.correctIndex);
    if (!questionId || !question || options.length < 2) return null;
    if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= options.length) return null;
    const category = typeof raw.category === 'string' && raw.category.trim()
        ? raw.category.trim().toLowerCase()
        : 'general';
    const spot = Object.prototype.hasOwnProperty.call(TRAINING_SPOT_MAP, category)
        ? TRAINING_SPOT_MAP[category]
        : null;
    return {
        questionId,
        question,
        options,
        correctIndex,
        category,
        categoryLabel: typeof raw.categoryLabel === 'string' && raw.categoryLabel.trim()
            ? raw.categoryLabel.trim()
            : (spot?.categoryLabel || 'Poker Trivia'),
        difficulty: ['easy', 'medium', 'hard'].includes(raw.difficulty) ? raw.difficulty : 'medium',
        explanation: typeof raw.explanation === 'string' ? raw.explanation.trim() : '',
        savedAt: typeof raw.savedAt === 'string' && raw.savedAt.trim() ? raw.savedAt.trim() : new Date().toISOString(),
        bookmarked: true,
    };
}

export function sanitizeStudyBookmarks(rawList) {
    if (!Array.isArray(rawList)) return [];
    const seen = new Set();
    const out = [];
    for (const entry of rawList) {
        const clean = sanitizeStudyBookmarkItem(entry);
        if (!clean || seen.has(clean.questionId)) continue;
        seen.add(clean.questionId);
        out.push(clean);
        if (out.length >= MAX_STUDY_BOOKMARKS) break;
    }
    return out;
}

export function loadStudyBookmarks(userId, storage = null) {
    const key = getStudyBookmarksStorageKey(userId);
    if (!key) return [];
    const store = storage || (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store || typeof store.getItem !== 'function') return [];
    try {
        const raw = store.getItem(key);
        if (!raw) return [];
        return sanitizeStudyBookmarks(JSON.parse(raw));
    } catch {
        return [];
    }
}

export function saveStudyBookmarks(userId, items, storage = null) {
    const key = getStudyBookmarksStorageKey(userId);
    if (!key) return false;
    const store = storage || (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store || typeof store.setItem !== 'function') return false;
    try {
        store.setItem(key, JSON.stringify(sanitizeStudyBookmarks(items)));
        return true;
    } catch {
        return false;
    }
}

export function toggleStudyBookmark(existingList, candidate) {
    const list = sanitizeStudyBookmarks(existingList);
    const clean = sanitizeStudyBookmarkItem(candidate);
    if (!clean) return { items: list, saved: false };
    const exists = list.some((entry) => entry.questionId === clean.questionId);
    if (exists) {
        return {
            items: list.filter((entry) => entry.questionId !== clean.questionId),
            saved: false,
        };
    }
    return {
        items: [clean, ...list].slice(0, MAX_STUDY_BOOKMARKS),
        saved: true,
    };
}

/**
 * Builds a spoiler-free Wordle-style text grid from a Trivia result's
 * 'C' / 'W' / 'S' verdict string plus a "Beat My Score" challenge URL.
 */
export function buildSpoilerFreeShareGrid({
    grid = '',
    mode = 'daily',
    modeTitle = 'Daily Trivia',
    correct = 0,
    total = 0,
    streak = 0,
    ref = 'trivia_share',
    baseUrl = 'https://smarter.poker',
} = {}) {
    const raw = String(grid || '').trim().toUpperCase();
    const safeCorrect = Math.max(0, Math.floor(Number(correct) || 0));
    const safeTotal = Math.max(0, Math.floor(Number(total) || 0));
    const safeStreak = Math.max(0, Math.floor(Number(streak) || 0));
    const symbols = Array.from(raw)
        .filter((ch) => ch === 'C' || ch === 'W' || ch === 'S')
        .map((ch) => (ch === 'C' ? '🟩' : ch === 'W' ? '🟥' : '⬜'));
    const rows = [];
    for (let idx = 0; idx < symbols.length; idx += 5) {
        rows.push(symbols.slice(idx, idx + 5).join(''));
    }
    const cleanMode = typeof mode === 'string' && /^[a-z0-9-]+$/i.test(mode.trim()) ? mode.trim().toLowerCase() : 'daily';
    const cleanRef = typeof ref === 'string' && /^[a-z0-9_-]{1,32}$/i.test(ref.trim()) ? ref.trim() : '';
    const challengeUrl = `${baseUrl}/hub/trivia/${cleanMode}?targetScore=${safeCorrect}${cleanRef ? `&ref=${encodeURIComponent(cleanRef)}` : ''}`;
    const header = [
        `Smarter.Poker ${modeTitle || 'Poker Trivia'}`,
        safeTotal > 0 ? `${safeCorrect}/${safeTotal}` : null,
        safeStreak > 0 ? `${safeStreak}-Day Streak` : null,
    ].filter(Boolean).join(' | ');
    return [
        header,
        ...(rows.length > 0 ? rows : []),
        `Beat My Score: ${challengeUrl}`,
    ].join('\n');
}

/**
 * Combines account-level trivia_category_mastery rows and settled missed items
 * to rank categories by coaching priority (lowest accuracy + highest miss load).
 * Pure, deterministic, zero side effects.
 */
export function computeCategoryWeaknessWeights(masteryRows = [], missedItems = []) {
    const statsByCat = new Map();

    const ensure = (rawCat) => {
        const key = typeof rawCat === 'string' ? rawCat.trim().toLowerCase() : '';
        if (!key) return null;
        if (!statsByCat.has(key)) {
            statsByCat.set(key, {
                category: key,
                label: TRAINING_SPOT_MAP[key]?.categoryLabel || key.replace(/_/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase()),
                totalAnswered: 0,
                correctCount: 0,
                missCount: 0,
                missedItemCount: 0,
            });
        }
        return statsByCat.get(key);
    };

    for (const row of Array.isArray(masteryRows) ? masteryRows : []) {
        if (!row || typeof row !== 'object') continue;
        const entry = ensure(row.category);
        if (!entry) continue;
        const total = Math.max(0, Math.floor(Number(row.total_answered) || 0));
        const correct = Math.min(total, Math.max(0, Math.floor(Number(row.correct_count) || 0)));
        entry.totalAnswered += total;
        entry.correctCount += correct;
    }

    for (const item of Array.isArray(missedItems) ? missedItems : []) {
        if (!item || typeof item !== 'object') continue;
        const entry = ensure(item.category);
        if (!entry) continue;
        entry.missCount += Math.max(1, Math.floor(Number(item.missCount) || 1));
        entry.missedItemCount += 1;
    }

    const ranked = [];
    for (const entry of statsByCat.values()) {
        const accuracyPct = entry.totalAnswered > 0
            ? Math.round((entry.correctCount / entry.totalAnswered) * 100)
            : null;
        const sampleWeight = entry.totalAnswered > 0 ? Math.min(1, entry.totalAnswered / 10) : 0;
        const accuracyGapScore = accuracyPct === null ? 0 : (100 - accuracyPct) * sampleWeight;
        const missLoadScore = entry.missCount * 8 + entry.missedItemCount * 4;
        const weaknessScore = Number((accuracyGapScore + missLoadScore).toFixed(2));
        ranked.push({
            ...entry,
            accuracyPct,
            weaknessScore,
        });
    }

    ranked.sort((a, b) => (
        b.weaknessScore - a.weaknessScore
        || b.missCount - a.missCount
        || a.category.localeCompare(b.category)
    ));
    return ranked;
}

/**
 * Builds a zero-reward Weak-Spot Smart Practice deck weighted by
 * trivia_category_mastery accuracy gaps + Leitner due status + miss density.
 */
export function buildWeakSpotSmartPracticeDeck(
    items,
    masteryRows = [],
    srsState = {},
    limit = 10,
    nowMs = Date.now(),
) {
    const safeLimit = Number.isFinite(Number(limit)) ? Math.max(0, Math.floor(Number(limit))) : 10;
    const validItems = (Array.isArray(items) ? items : []).filter(isDrillableStudyItem);
    const weights = computeCategoryWeaknessWeights(masteryRows, validItems);
    if (safeLimit === 0 || validItems.length === 0) {
        return { questions: [], topWeakCategories: weights.slice(0, 3) };
    }

    const weightMap = new Map(weights.map((entry) => [entry.category, entry.weaknessScore]));
    const safeState = sanitizeStudySrsState(srsState);
    const now = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();

    const ordered = validItems.slice().sort((a, b) => {
        const aDue = isItemDueForReview(a, safeState, now) ? 0 : 1;
        const bDue = isItemDueForReview(b, safeState, now) ? 0 : 1;
        if (aDue !== bDue) return aDue - bDue;

        const aWeight = weightMap.get(String(a.category || '').trim().toLowerCase()) || 0;
        const bWeight = weightMap.get(String(b.category || '').trim().toLowerCase()) || 0;
        if (aWeight !== bWeight) return bWeight - aWeight;

        const aBox = normalizeSrsEntry(safeState[a.questionId])?.box ?? LEITNER_MIN_BOX;
        const bBox = normalizeSrsEntry(safeState[b.questionId])?.box ?? LEITNER_MIN_BOX;
        if (aBox !== bBox) return aBox - bBox;

        const aMiss = Number(a.missCount) || 1;
        const bMiss = Number(b.missCount) || 1;
        if (aMiss !== bMiss) return bMiss - aMiss;

        return String(a.questionId || '').localeCompare(String(b.questionId || ''));
    });

    return {
        questions: ordered.slice(0, safeLimit),
        topWeakCategories: weights.slice(0, 3),
    };
}

const NIGHTLY_WARMUP_CATEGORIES = new Set([
    'icm_chip_ev',
    'mtt_situations',
    'gto_scenarios',
    'cash_game_situations',
]);

/**
 * Selects a crisp 5-question Pre-Nightly Warmup Sprint prioritizing high-value
 * strategy misses (ICM, MTT, GTO, Cash) before the 8 PM CT tournament.
 */
export function buildNightlyWarmupSprintDeck(items, srsState = {}, limit = 5, nowMs = Date.now()) {
    const safeLimit = Number.isFinite(Number(limit)) ? Math.max(0, Math.floor(Number(limit))) : 5;
    if (safeLimit === 0) return [];
    const valid = (Array.isArray(items) ? items : []).filter(isDrillableStudyItem);
    if (valid.length === 0) return [];
    const safeState = sanitizeStudySrsState(srsState);
    const now = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
    return valid.slice().sort((a, b) => {
        const aStrat = NIGHTLY_WARMUP_CATEGORIES.has(String(a.category || '').toLowerCase()) ? 0 : 1;
        const bStrat = NIGHTLY_WARMUP_CATEGORIES.has(String(b.category || '').toLowerCase()) ? 0 : 1;
        if (aStrat !== bStrat) return aStrat - bStrat;
        const aDue = isItemDueForReview(a, safeState, now) ? 0 : 1;
        const bDue = isItemDueForReview(b, safeState, now) ? 0 : 1;
        if (aDue !== bDue) return aDue - bDue;
        return (Number(b.missCount) || 1) - (Number(a.missCount) || 1)
            || String(a.questionId || '').localeCompare(String(b.questionId || ''));
    }).slice(0, safeLimit);
}

/**
 * Formats a Study Deck list into Markdown or CSV for personal solver review.
 */
export function formatStudyDeckExport(items, format = 'markdown') {
    const list = Array.isArray(items) ? items.filter(isDrillableStudyItem) : [];
    if (format === 'csv') {
        const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
        const header = ['QuestionId', 'Category', 'Difficulty', 'Question', 'CorrectAnswer', 'Explanation'].join(',');
        const rows = list.map((item) => [
            esc(item.questionId),
            esc(item.categoryLabel || item.category),
            esc(item.difficulty || 'medium'),
            esc(item.question),
            esc(item.options[item.correctIndex] || ''),
            esc(item.explanation || ''),
        ].join(','));
        return [header, ...rows].join('\n');
    }
    const lines = ['# Smarter.Poker Personal Trivia Study Deck', ''];
    list.forEach((item, idx) => {
        lines.push(`## ${idx + 1}. ${item.categoryLabel || item.category} (${item.difficulty || 'medium'})`);
        lines.push(item.question);
        lines.push(`- **Correct Answer:** ${item.options[item.correctIndex] || ''}`);
        if (item.explanation) lines.push(`- **Explanation:** ${item.explanation}`);
        lines.push('');
    });
    return lines.join('\n');
}
