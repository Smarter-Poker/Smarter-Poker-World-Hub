import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SEOHead from '../../../src/components/seo/SEOHead';
import { authedFetch, getAccessToken, getAuthUser } from '../../../src/lib/authUtils';
import { supabase } from '../../../src/lib/supabase';
import { useAvatar } from '../../../src/contexts/AvatarContext';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import PageTransition from '../../../src/components/transitions/PageTransition';
import TriviaErrorBoundary from '../../../src/components/trivia/TriviaErrorBoundary';
import TriviaHelpButton from '../../../src/components/trivia/TriviaHelpButton';
import TriviaNetworkBanner from '../../../src/components/trivia/TriviaNetworkBanner';
import TriviaCardText from '../../../src/components/trivia/TriviaCardText';
import TriviaKeyboardShortcutsModal from '../../../src/components/trivia/TriviaKeyboardShortcutsModal';
import TriviaConsole from '../../../src/components/trivia/console/TriviaConsole';
import ResponsiveModeArt from '../../../src/components/trivia/console/ResponsiveModeArt';
import useTriviaKeyboardControls from '../../../src/hooks/useTriviaKeyboardControls';
import { TRIVIA_STUDY_ART } from '../../../src/config/triviaStudyArt.mjs';
import {
    getTrainingSpotForCategory,
    resolveSpotLevelTrainingLink,
    TRAINING_SPOT_MAP,
} from '../../../src/lib/trivia/trainingSpotMap.mjs';
import { buildDistractorCoachingNotes } from '../../../src/lib/trivia/distractorCoaching.mjs';
import {
    publishTriviaTabEvent,
    subscribeTriviaTabEvents,
} from '../../../src/lib/trivia/multiTabSync.mjs';
import {
    formatStudyDeckExport,
    loadStudyBookmarks,
    loadStudySrsState,
    resolveStudyQueryParams,
    saveStudyBookmarks,
    toggleStudyBookmark,
} from '../../../src/lib/trivia/studySpacedRepetition.mjs';
import {
    SPACED_REPETITION_MAX_BOX,
    SPACED_REPETITION_MIN_BOX,
    SPACED_REPETITION_STORAGE_PREFIX,
    getQuestionBoxMeta,
    readSpacedRepetitionMap,
    recordSpacedReviewOutcome,
    resetSpacedRepetitionCard,
    sortStudyItemsBySpacedDue,
    syncSpacedRepetitionWithServer,
} from '../../../src/lib/trivia/spacedRepetition.mjs';
import { buildSpoilerFreeSpotShareText } from '../../../src/lib/trivia/referralAttribution.mjs';
import { createStudyReviewSender } from '../../../src/lib/trivia/studyReviewSender.mjs';
import useOnlineStatus from '../../../src/hooks/useOnlineStatus';
import TriviaFormulaPill from '../../../src/components/trivia/TriviaFormulaPill';
import ReportQuestionButton from '../../../src/components/trivia/ReportQuestionButton';
import { isValidTriviaUuid } from '../../../src/lib/trivia/socialGrowthHelpers.mjs';
import {
    clearOfflineStudyCache,
    loadOfflineStudyDeck,
    saveOfflineStudyDeck,
} from '../../../src/lib/trivia/offlineStudyCache.mjs';
import { formatTriviaDisplayNumber } from '../../../src/lib/trivia/formatTriviaDisplayNumber';
import useTrainingBus from '../../../src/hooks/useTrainingBus';

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];
const DRILL_QUESTION_LIMIT = 10;
const OMAHA_PLO_FILTER_ID = 'omaha_plo';
const OMAHA_PLO_MATCH_RE = /\b(?:plo|omaha|pot[\s-]?limit\s+omaha|four[\s-]?card|wrap\s+draw)\b/i;

function isOmahaPloStudyItem(item) {
    if (!item || typeof item !== 'object') return false;
    const cat = String(item.category || '').toLowerCase();
    if (cat === 'omaha_plo' || cat.includes('plo') || cat.includes('omaha')) return true;
    const text = `${String(item.question || '')} ${String(item.explanation || '')}`;
    return OMAHA_PLO_MATCH_RE.test(text);
}
const STUDY_MODE_TABS = [
    { id: 'revenge_queue', label: 'Active Leaks' },
    { id: 'due_today', label: 'Due Today' },
    { id: 'weakest_category', label: 'Weakest Category' },
    { id: 'bookmarked', label: 'Bookmarked' },
    { id: 'all', label: 'All Misses' },
    { id: 'mastered', label: 'Mastered' },
];

function persistCanonicalSpacedMap(uid, map) {
    if (!uid || typeof window === 'undefined') return;
    try {
        window.localStorage?.setItem(`${SPACED_REPETITION_STORAGE_PREFIX}${uid}`, JSON.stringify(map || {}));
    } catch {
        // Ignore quota/storage errors.
    }
}

function parseTimestampMs(raw) {
    if (raw === null || raw === undefined || raw === '') return 0;
    const asNum = Number(raw);
    if (Number.isFinite(asNum) && asNum >= 0) return Math.trunc(asNum);
    if (typeof raw === 'string') {
        const parsed = Date.parse(raw);
        if (Number.isFinite(parsed) && parsed >= 0) return Math.trunc(parsed);
    }
    return 0;
}

function normalizeServerSrsEntries(payload) {
    const out = {};
    if (!payload || typeof payload !== 'object') return out;
    const rawList = Array.isArray(payload.entries)
        ? payload.entries
        : Array.isArray(payload.items)
            ? payload.items
            : Array.isArray(payload.records)
                ? payload.records
                : Array.isArray(payload.cards)
                    ? payload.cards
                    : null;
    if (rawList) {
        for (const row of rawList) {
            if (!row || typeof row !== 'object') continue;
            const qid = String(row.questionId ?? row.question_id ?? row.id ?? '').trim();
            if (!qid) continue;
            const rawBox = Math.trunc(Number(row.box ?? row.leitner_box ?? 1));
            const box = Number.isFinite(rawBox) ? Math.max(1, Math.min(SPACED_REPETITION_MAX_BOX, rawBox)) : 1;
            const nextDueAt = parseTimestampMs(row.nextDueAt ?? row.next_due_at ?? row.dueAt ?? row.due_at ?? 0);
            const lastReviewedAt = parseTimestampMs(row.lastReviewedAt ?? row.last_reviewed_at ?? 0);
            const updatedAt = parseTimestampMs(row.updatedAt ?? row.updated_at ?? lastReviewedAt);
            const misses = Math.max(0, Math.trunc(Number(row.misses ?? row.totalMisses ?? row.total_misses ?? 0) || 0));
            const hasBookmark = typeof row.bookmarked === 'boolean';
            out[qid] = {
                box,
                nextDueAt,
                lastReviewedAt,
                streak: Math.max(0, Math.trunc(Number(row.streak ?? row.correctStreak ?? row.correct_streak ?? row.consecutive_correct ?? 0) || 0)),
                reviews: Math.max(0, Math.trunc(Number(row.reviews ?? row.totalReviews ?? row.total_reviews ?? row.review_count ?? 0) || 0)),
                ...(misses > 0 ? { misses } : {}),
                ...(hasBookmark ? { bookmarked: row.bookmarked } : {}),
                ...(updatedAt > 0 ? { updatedAt } : {}),
            };
        }
        return out;
    }
    const rawMap = payload.srsMap || payload.map || payload.state;
    if (rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap)) {
        for (const [qid, row] of Object.entries(rawMap)) {
            if (!qid || !row || typeof row !== 'object') continue;
            const rawBox = Math.trunc(Number(row.box ?? 1));
            const box = Number.isFinite(rawBox) ? Math.max(1, Math.min(SPACED_REPETITION_MAX_BOX, rawBox)) : 1;
            const nextDueAt = parseTimestampMs(row.nextDueAt ?? row.dueAt ?? 0);
            const lastReviewedAt = parseTimestampMs(row.lastReviewedAt ?? 0);
            const updatedAt = parseTimestampMs(row.updatedAt ?? row.updated_at ?? lastReviewedAt);
            const misses = Math.max(0, Math.trunc(Number(row.misses ?? row.totalMisses ?? row.total_misses ?? 0) || 0));
            const hasBookmark = typeof row.bookmarked === 'boolean';
            out[qid.trim()] = {
                box,
                nextDueAt,
                lastReviewedAt,
                streak: Math.max(0, Math.trunc(Number(row.streak ?? 0) || 0)),
                reviews: Math.max(0, Math.trunc(Number(row.reviews ?? 0) || 0)),
                ...(misses > 0 ? { misses } : {}),
                ...(hasBookmark ? { bookmarked: row.bookmarked } : {}),
                ...(updatedAt > 0 ? { updatedAt } : {}),
            };
        }
    }
    return out;
}

function mergeSpacedMaps(baseMap, incomingMap) {
    const merged = { ...(baseMap || {}) };
    for (const [qid, inc] of Object.entries(incomingMap || {})) {
        if (!qid || !inc) continue;
        const cur = merged[qid];
        if (!cur) {
            merged[qid] = inc;
            continue;
        }
        const incUpdated = Number(inc.updatedAt ?? inc.lastReviewedAt) || 0;
        const curUpdated = Number(cur.updatedAt ?? cur.lastReviewedAt) || 0;
        const incReviews = Number(inc.reviews) || 0;
        const curReviews = Number(cur.reviews) || 0;
        const incMisses = Number(inc.misses) || 0;
        const curMisses = Number(cur.misses) || 0;

        if (incUpdated > curUpdated) {
            const bookmarked = typeof inc.bookmarked === 'boolean'
                ? inc.bookmarked
                : cur.bookmarked === true;
            merged[qid] = {
                ...inc,
                ...(Math.max(curMisses, incMisses) > 0 ? { misses: Math.max(curMisses, incMisses) } : {}),
                ...(bookmarked ? { bookmarked: true } : { bookmarked: false }),
            };
        } else if (incUpdated === curUpdated) {
            const pickIncoming = incReviews > curReviews || incMisses > curMisses;
            const winner = pickIncoming ? inc : cur;
            const unionBookmarked = cur.bookmarked === true || inc.bookmarked === true;
            merged[qid] = {
                ...winner,
                ...(Math.max(curMisses, incMisses) > 0 ? { misses: Math.max(curMisses, incMisses) } : {}),
                ...(unionBookmarked ? { bookmarked: true } : {}),
            };
        } else if (inc.bookmarked === true && typeof cur.bookmarked !== 'boolean') {
            merged[qid] = {
                ...cur,
                bookmarked: true,
            };
        }
    }
    return merged;
}

function buildFiveBoxMissDrillDeck(items, spacedMap, limit = DRILL_QUESTION_LIMIT, nowMs = Date.now()) {
    if (!Array.isArray(items) || items.length === 0) return [];
    const safeLimit = Math.max(1, Math.trunc(Number(limit) || DRILL_QUESTION_LIMIT));
    const unmastered = items.filter((item) => !getQuestionBoxMeta(spacedMap, item.questionId, nowMs).isMastered);
    const pool = unmastered.length > 0 ? unmastered : items;
    return sortStudyItemsBySpacedDue(pool, spacedMap, nowMs).slice(0, safeLimit);
}

function buildFiveBoxWeakSpotDeck(items, categoryMastery, spacedMap, limit = DRILL_QUESTION_LIMIT, nowMs = Date.now()) {
    const safeItems = Array.isArray(items) ? items : [];
    const masteryByCategory = new Map();
    for (const row of Array.isArray(categoryMastery) ? categoryMastery : []) {
        if (!row?.category) continue;
        const answered = Math.max(0, Number(row.total_answered) || 0);
        const correct = Math.max(0, Number(row.correct_count) || 0);
        const pct = answered > 0 ? Math.round((correct / answered) * 100) : null;
        masteryByCategory.set(String(row.category), { answered, correct, accuracyPct: pct });
    }
    const byCat = new Map();
    for (const item of safeItems) {
        const cat = String(item?.category || 'general');
        const entry = byCat.get(cat) || { category: cat, missCount: 0, itemCount: 0 };
        entry.missCount += Math.max(1, Number(item.missCount) || 1);
        entry.itemCount += 1;
        byCat.set(cat, entry);
    }
    const topWeakCategories = Array.from(byCat.values())
        .map((entry) => {
            const mastery = masteryByCategory.get(entry.category) || null;
            const accuracyPct = mastery ? mastery.accuracyPct : null;
            const weaknessScore = (accuracyPct !== null ? (100 - accuracyPct) * 2 : 60) + entry.missCount * 8 + entry.itemCount * 4;
            return {
                category: entry.category,
                label: TRAINING_SPOT_MAP[entry.category]?.categoryLabel || entry.category,
                accuracyPct,
                missCount: entry.missCount,
                weaknessScore,
            };
        })
        .sort((a, b) => b.weaknessScore - a.weaknessScore);
    const weakRank = new Map(topWeakCategories.map((c, idx) => [c.category, idx]));
    const unmastered = safeItems.filter((item) => !getQuestionBoxMeta(spacedMap, item.questionId, nowMs).isMastered);
    const pool = unmastered.length > 0 ? unmastered : safeItems;
    const prioritized = [...pool].sort((a, b) => {
        const metaA = getQuestionBoxMeta(spacedMap, a.questionId, nowMs);
        const metaB = getQuestionBoxMeta(spacedMap, b.questionId, nowMs);
        if (metaA.isDue !== metaB.isDue) return metaA.isDue ? -1 : 1;
        const rankA = weakRank.has(a.category) ? weakRank.get(a.category) : 999;
        const rankB = weakRank.has(b.category) ? weakRank.get(b.category) : 999;
        if (rankA !== rankB) return rankA - rankB;
        if (metaA.box !== metaB.box) return metaA.box - metaB.box;
        return (Number(b.missCount) || 0) - (Number(a.missCount) || 0);
    });
    return {
        questions: prioritized.slice(0, Math.max(1, Math.trunc(Number(limit) || DRILL_QUESTION_LIMIT))),
        topWeakCategories: topWeakCategories.slice(0, 3),
    };
}

function buildFiveBoxWarmupSprintDeck(items, spacedMap, limit = 5, nowMs = Date.now()) {
    return buildFiveBoxMissDrillDeck(items, spacedMap, limit, nowMs);
}

function migrateLegacySrsIntoCanonical(uid, currentMap) {
    if (!uid || typeof window === 'undefined') return currentMap || {};
    const next = { ...(currentMap || {}) };
    let changed = false;
    try {
        const legacyMap = loadStudySrsState(uid);
        for (const [qid, legacy] of Object.entries(legacyMap || {})) {
            if (!qid || !legacy || typeof legacy !== 'object') continue;
            if (next[qid]) continue;
            const legacyBox = Math.trunc(Number(legacy.box) || 1);
            const mappedBox = legacyBox >= 4 ? SPACED_REPETITION_MAX_BOX : Math.max(1, Math.min(4, legacyBox));
            const dueVal = Number(legacy.dueAt ?? legacy.nextDueAt ?? 0);
            const reviewedVal = Number(legacy.lastReviewedAt ?? 0);
            next[qid] = {
                box: mappedBox,
                nextDueAt: Number.isFinite(dueVal) && dueVal >= 0 ? Math.trunc(dueVal) : 0,
                lastReviewedAt: Number.isFinite(reviewedVal) && reviewedVal >= 0 ? Math.trunc(reviewedVal) : 0,
                streak: Math.max(0, Math.trunc(Number(legacy.streak ?? 0) || 0)),
                reviews: Math.max(0, Math.trunc(Number(legacy.reviews ?? 1) || 1)),
            };
            changed = true;
        }
    } catch {
        // Ignore legacy migration read failures.
    }
    if (changed) {
        persistCanonicalSpacedMap(uid, next);
    }
    return next;
}

function normalizeLeakDrillQuestions(rawQuestions) {
    if (!Array.isArray(rawQuestions)) return [];
    return rawQuestions
        .map((q) => {
            if (!q || typeof q !== 'object') return null;
            const questionId = String(q.questionId ?? q.question_id ?? q.id ?? '').trim();
            const question = String(q.question ?? '').trim();
            const options = Array.isArray(q.options) ? q.options.map((opt) => String(opt ?? '')) : [];
            const correctIndex = Number.isInteger(Number(q.correctIndex ?? q.correct_index))
                ? Number(q.correctIndex ?? q.correct_index)
                : 0;
            if (!questionId || !question || options.length < 2) return null;
            const category = String(q.category || 'gto_theory');
            return {
                questionId,
                question,
                options,
                correctIndex,
                explanation: typeof q.explanation === 'string' ? q.explanation : '',
                category,
                categoryLabel: q.categoryLabel || TRAINING_SPOT_MAP[category]?.categoryLabel || category,
                difficulty: q.difficulty || 'medium',
                missCount: Number(q.missCount) || 1,
                lastMissedAt: q.lastMissedAt || null,
            };
        })
        .filter(Boolean);
}

function formatDifficulty(value) {
    if (value === 'easy') return 'Easy';
    if (value === 'hard') return 'Hard';
    return 'Medium';
}

function formatDate(iso) {
    if (!iso) return 'Recently';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'Recently';
    return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function TriviaStudyDeck() {
    useTrainingBus('trivia-study');
    const router = useRouter();
    const online = useOnlineStatus();
    const { user: avatarUser, loading: avatarLoading } = useAvatar();
    const [copiedSpotNote, setCopiedSpotNote] = useState('');

    const [userId, setUserId] = useState(null);
    const [categoryFilter, setCategoryFilter] = useState('all');
    const [studyMode, setStudyMode] = useState('due_today');
    const [items, setItems] = useState([]);
    const [categoryCounts, setCategoryCounts] = useState({});
    const [totalMissed, setTotalMissed] = useState(0);
    const [currentIndex, setCurrentIndex] = useState(0);
    const [isFlipped, setIsFlipped] = useState(false);
    const [spacedMap, setSpacedMap] = useState({});
    const [dueNowOnly, setDueNowOnly] = useState(false);
    const [bookmarkedItems, setBookmarkedItems] = useState([]);
    const [categoryMastery, setCategoryMastery] = useState([]);
    const [hideMastered, setHideMastered] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [reloadKey, setReloadKey] = useState(0);
    const [leakDrillLoading, setLeakDrillLoading] = useState(false);
    const [leakDrillError, setLeakDrillError] = useState('');
    const [isSpeaking, setIsSpeaking] = useState(false);
    const [speechSupported, setSpeechSupported] = useState(false);

    const stopSpeech = useCallback(() => {
        if (typeof window !== 'undefined' && window.speechSynthesis && typeof window.speechSynthesis.cancel === 'function') {
            try {
                window.speechSynthesis.cancel();
            } catch {
                // Ignore synthesis cancellation errors in restricted browsers.
            }
        }
        setIsSpeaking(false);
    }, []);

    useEffect(() => {
        if (typeof window === 'undefined') return undefined;
        const supported = Boolean(
            window.speechSynthesis
            && typeof window.speechSynthesis.speak === 'function'
            && typeof window.SpeechSynthesisUtterance === 'function',
        );
        setSpeechSupported(supported);
        const handleVisibility = () => {
            if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
                stopSpeech();
            }
        };
        document.addEventListener('visibilitychange', handleVisibility);
        return () => {
            document.removeEventListener('visibilitychange', handleVisibility);
            stopSpeech();
        };
    }, [stopSpeech]);

    const handleToggleReadAloud = useCallback((card, includeAnswer = false) => {
        if (isSpeaking) {
            stopSpeech();
            return;
        }
        if (!card || typeof window === 'undefined' || !window.speechSynthesis || typeof window.SpeechSynthesisUtterance !== 'function') {
            return;
        }
        try {
            window.speechSynthesis.cancel();
            const parts = [String(card.question || '').trim()];
            if (Array.isArray(card.options) && card.options.length > 0) {
                card.options.forEach((opt, idx) => {
                    parts.push(`Option ${OPTION_LETTERS[idx] || idx + 1}: ${String(opt || '').trim()}`);
                });
            }
            if (includeAnswer) {
                const correctText = Array.isArray(card.options) ? card.options[card.correctIndex] : '';
                if (correctText) {
                    parts.push(`Correct answer: Option ${OPTION_LETTERS[card.correctIndex] || card.correctIndex + 1}, ${String(correctText).trim()}.`);
                }
                if (card.explanation) {
                    parts.push(String(card.explanation).trim());
                }
            }
            const utterance = new window.SpeechSynthesisUtterance(parts.filter(Boolean).join('. '));
            utterance.rate = 1.0;
            utterance.onend = () => setIsSpeaking(false);
            utterance.onerror = () => setIsSpeaking(false);
            setIsSpeaking(true);
            window.speechSynthesis.speak(utterance);
        } catch {
            setIsSpeaking(false);
        }
    }, [isSpeaking, stopSpeech]);

    // Zero-reward local practice drill state (never calls session-start or session-submit)
    const [drillActive, setDrillActive] = useState(false);
    const [activeDrillSource, setActiveDrillSource] = useState('due');
    const [drillQuestions, setDrillQuestions] = useState([]);
    const [drillIndex, setDrillIndex] = useState(0);
    const [drillSelectedOption, setDrillSelectedOption] = useState(null);
    const [drillResults, setDrillResults] = useState([]);
    const [drillCompleted, setDrillCompleted] = useState(false);
    const autoDrillAppliedKeyRef = useRef('');
    const loadedCategoryRef = useRef('all');
    const prevUserIdRef = useRef(null);

    const hydrateFromOfflineCache = useCallback((category) => {
        const activeUid = avatarUser?.id || getAuthUser()?.id || null;
        const cached = activeUid ? loadOfflineStudyDeck(activeUid) : { items: [] };
        if (cached.items.length === 0) return false;
        const counts = {};
        for (const item of cached.items) {
            const cat = String(item?.category || 'other');
            counts[cat] = (counts[cat] || 0) + 1;
        }
        const filtered = category === OMAHA_PLO_FILTER_ID
            ? cached.items.filter(isOmahaPloStudyItem)
            : category && category !== 'all'
                ? cached.items.filter((item) => item?.category === category)
                : cached.items;
        loadedCategoryRef.current = category || 'all';
        setItems(filtered);
        setCategoryCounts(counts);
        setTotalMissed(cached.items.length);
        setCurrentIndex(0);
        setIsFlipped(false);
        setLoadError('');
        return true;
    }, [avatarUser?.id]);

    const loadDeck = useCallback(async (category, cancelled) => {
        setLoadError('');
        setIsLoading(true);
        try {
            const params = new URLSearchParams({ limit: '50' });
            const isOmahaTheme = category === OMAHA_PLO_FILTER_ID;
            if (category && category !== 'all' && !isOmahaTheme) params.set('category', category);
            const resp = await authedFetch(`/api/trivia/study-misses?${params.toString()}`);
            if (cancelled()) return;
            if (resp.status === 401) {
                setUserId(null);
                setItems([]);
                setCategoryCounts({});
                setTotalMissed(0);
                setIsLoading(false);
                return;
            }
            const payload = await resp.json().catch(() => null);
            if (cancelled()) return;
            if (!resp.ok || !payload?.success) {
                if (resp.status >= 500 && hydrateFromOfflineCache(category)) {
                    setIsLoading(false);
                    return;
                }
                setLoadError('We Could Not Load Your Missed Questions Deck Right Now. Please Try Again.');
                setIsLoading(false);
                return;
            }
            loadedCategoryRef.current = category || 'all';
            const rawItems = Array.isArray(payload.items) ? payload.items : [];
            const nextItems = isOmahaTheme ? rawItems.filter(isOmahaPloStudyItem) : rawItems;
            setItems(nextItems);
            const activeUid = avatarUser?.id || getAuthUser()?.id || null;
            if (activeUid && (!category || category === 'all') && rawItems.length > 0) {
                saveOfflineStudyDeck(activeUid, rawItems);
            }
            setCategoryCounts(payload.categories && typeof payload.categories === 'object' ? payload.categories : {});
            setTotalMissed(Number(payload.totalMissed) || 0);
            setCurrentIndex(0);
            setIsFlipped(false);
        } catch (_err) {
            if (!cancelled()) {
                if (!hydrateFromOfflineCache(category)) {
                    setLoadError('We Could Not Load Your Missed Questions Deck Right Now. Please Try Again.');
                }
            }
        } finally {
            if (!cancelled()) setIsLoading(false);
        }
    }, [avatarUser?.id, hydrateFromOfflineCache]);

    const studyQuery = useMemo(
        () => resolveStudyQueryParams(router.isReady ? {
            queue: router.query?.queue,
            tab: router.query?.tab,
            category: router.query?.category,
            drill: router.query?.drill,
        } : null),
        [router.isReady, router.query?.category, router.query?.drill, router.query?.queue, router.query?.tab],
    );

    useEffect(() => {
        if (!router.isReady) return;
        const rawFilter = Array.isArray(router.query?.filter) ? router.query.filter[0] : router.query?.filter;
        const cleanFilter = typeof rawFilter === 'string' ? rawFilter.trim().toLowerCase() : '';
        if (cleanFilter === 'due') {
            setStudyMode('due_today');
            setDueNowOnly(true);
            setCurrentIndex(0);
            setIsFlipped(false);
        } else if (studyQuery.queue === 'revenge') {
            setStudyMode('revenge_queue');
            setCurrentIndex(0);
            setIsFlipped(false);
        } else if (studyQuery.tab) {
            setStudyMode(studyQuery.tab);
            setCurrentIndex(0);
            setIsFlipped(false);
        }
        if (studyQuery.category) {
            setCategoryFilter(studyQuery.category);
            if (cleanFilter !== 'due' && studyQuery.queue !== 'revenge' && !studyQuery.tab) {
                setStudyMode('all');
            }
            setCurrentIndex(0);
            setIsFlipped(false);
        }
    }, [router.isReady, router.query?.filter, studyQuery.category, studyQuery.queue, studyQuery.tab]);

    useEffect(() => {
        if (avatarLoading) return undefined;
        let stopped = false;
        const cancelled = () => stopped;
        const resolved = avatarUser || getAuthUser();
        if (!resolved?.id) {
            if (prevUserIdRef.current) {
                clearOfflineStudyCache(prevUserIdRef.current);
                prevUserIdRef.current = null;
            }
            setUserId(null);
            setItems([]);
            setCategoryCounts({});
            setCategoryMastery([]);
            setTotalMissed(0);
            setSpacedMap({});
            setDueNowOnly(false);
            setBookmarkedItems([]);
            setDrillActive(false);
            setDrillQuestions([]);
            setDrillIndex(0);
            setDrillSelectedOption(null);
            setDrillResults([]);
            setDrillCompleted(false);
            setLeakDrillError('');
            autoDrillAppliedKeyRef.current = '';
            setLoadError('');
            setIsLoading(false);
            return () => { stopped = true; };
        }
        if (prevUserIdRef.current && prevUserIdRef.current !== resolved.id) {
            clearOfflineStudyCache(prevUserIdRef.current);
        }
        prevUserIdRef.current = resolved.id;
        setUserId((prev) => {
            if (prev !== resolved.id) {
                setCategoryMastery([]);
                setDrillActive(false);
                setDrillQuestions([]);
                setDrillIndex(0);
                setDrillSelectedOption(null);
                setDrillResults([]);
                setDrillCompleted(false);
                setLeakDrillError('');
                autoDrillAppliedKeyRef.current = '';
            }
            return resolved.id;
        });
        const localCanonical = migrateLegacySrsIntoCanonical(resolved.id, readSpacedRepetitionMap(resolved.id));
        setSpacedMap(localCanonical);
        setBookmarkedItems(loadStudyBookmarks(resolved.id));
        loadDeck(categoryFilter, cancelled);
        const token = typeof getAccessToken === 'function' ? getAccessToken() : null;
        syncSpacedRepetitionWithServer(resolved.id, token)
            .catch(() => null)
            .then(() => {
                if (cancelled()) return null;
                return authedFetch('/api/trivia/study-srs?hydrateBookmarked=1', {
                    method: 'GET',
                    cache: 'no-store',
                    credentials: 'same-origin',
                });
            })
            .then((resp) => (resp && resp.ok ? resp.json().catch(() => null) : null))
            .then((payload) => {
                if (cancelled() || !payload) return;
                const serverMap = normalizeServerSrsEntries(payload);
                if (Object.keys(serverMap).length > 0) {
                    setSpacedMap((prev) => {
                        const merged = mergeSpacedMaps(prev, serverMap);
                        persistCanonicalSpacedMap(resolved.id, merged);
                        return merged;
                    });
                }
                const remoteBookmarks = normalizeLeakDrillQuestions(
                    Array.isArray(payload.bookmarkedQuestions) ? payload.bookmarkedQuestions : [],
                );
                if (remoteBookmarks.length > 0) {
                    setBookmarkedItems((prev) => {
                        const byId = new Map();
                        for (const entry of Array.isArray(prev) ? prev : []) {
                            if (entry?.questionId) byId.set(entry.questionId, entry);
                        }
                        for (const remote of remoteBookmarks) {
                            if (!byId.has(remote.questionId)) {
                                byId.set(remote.questionId, remote);
                            }
                        }
                        const mergedList = Array.from(byId.values());
                        saveStudyBookmarks(resolved.id, mergedList);
                        return mergedList;
                    });
                }
            })
            .catch(() => {
                // Keep local canonical SRS map when offline or endpoint unavailable.
            });
        supabase
            .from('trivia_category_mastery')
            .select('category, total_answered, correct_count, mastery_level')
            .eq('user_id', resolved.id)
            .then(({ data }) => {
                if (!cancelled() && Array.isArray(data)) {
                    setCategoryMastery(data);
                }
            })
            .catch(() => {
                // Non-blocking mastery enrichment; miss density still powers Smart Practice.
            });
        return () => { stopped = true; };
    }, [avatarLoading, avatarUser?.id, categoryFilter, loadDeck, reloadKey]);

    const reviewSenderRef = useRef(null);
    useEffect(() => {
        if (!userId) return undefined;
        const sender = createStudyReviewSender({
            send: (body, { keepalive }) => authedFetch('/api/trivia/study-srs', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify(body),
                ...(keepalive ? { keepalive: true } : {}),
            }),
            readRecord: (questionId) => {
                const map = readSpacedRepetitionMap(userId);
                return map[questionId] || map[String(questionId).toLowerCase()] || null;
            },
        });
        reviewSenderRef.current = sender;
        const leave = () => sender.flushOnLeave();
        const onVisibility = () => { if (document.visibilityState === 'hidden') leave(); };
        window.addEventListener('pagehide', leave);
        document.addEventListener('visibilitychange', onVisibility);
        return () => {
            window.removeEventListener('pagehide', leave);
            document.removeEventListener('visibilitychange', onVisibility);
            leave();
            if (reviewSenderRef.current === sender) reviewSenderRef.current = null;
        };
    }, [userId]);

    const applySrsReview = useCallback((questionId, gotIt) => {
        const now = Date.now();
        if (!userId || !questionId) return;
        const nextSpaced = recordSpacedReviewOutcome(userId, questionId, gotIt, now);
        setSpacedMap(nextSpaced);
        publishTriviaTabEvent('srs_updated', { action: 'review', questionId, gotIt: Boolean(gotIt) }, { accountId: userId });
        const updatedRecord = nextSpaced[questionId] || null;
        // TRIVIA-REQUEST-BUDGET-2: graded cards leave through the paced queue, never one
        // call per card straight from here (src/lib/trivia/studyReviewSender.mjs).
        reviewSenderRef.current?.enqueue({
            action: 'review',
            questionId,
            wasCorrect: Boolean(gotIt),
            ...(updatedRecord ? {
                box: updatedRecord.box,
                nextDueAt: updatedRecord.nextDueAt,
                streak: updatedRecord.streak,
                reviews: updatedRecord.reviews,
            } : {}),
        });
    }, [userId]);

    const handleResetMasteredCard = useCallback((questionId) => {
        const now = Date.now();
        if (!userId || !questionId) return;
        const token = typeof getAccessToken === 'function' ? getAccessToken() : null;
        const nextSpaced = resetSpacedRepetitionCard(questionId, {
            accountId: userId,
            authToken: token,
            nowMs: now,
        });
        setSpacedMap(nextSpaced);
        publishTriviaTabEvent('srs_updated', { action: 'reset', questionId }, { accountId: userId });
    }, [userId]);

    useEffect(() => {
        if (!userId) return undefined;
        return subscribeTriviaTabEvents((event) => {
            if (event?.type !== 'srs_updated') return;
            setSpacedMap(readSpacedRepetitionMap(userId));
            setBookmarkedItems(loadStudyBookmarks(userId));
        }, { accountId: userId });
    }, [userId]);

    const deckPartition = useMemo(() => {
        const now = Date.now();
        const dueToday = [];
        const mastered = [];
        const activeLeaks = [];
        const catTotals = new Map();
        for (const item of items) {
            const meta = getQuestionBoxMeta(spacedMap, item.questionId, now);
            if (meta.isMastered) {
                mastered.push(item);
            } else {
                activeLeaks.push(item);
                if (meta.isDue) {
                    dueToday.push(item);
                }
            }
            const cat = String(item.category || '');
            if (cat) {
                catTotals.set(cat, (catTotals.get(cat) || 0) + (Number(item.missCount) || 1));
            }
        }
        let weakestCategory = null;
        let weakestScore = -1;
        for (const [cat, score] of catTotals.entries()) {
            if (score > weakestScore) {
                weakestScore = score;
                weakestCategory = cat;
            }
        }
        const weakestCategoryItems = weakestCategory
            ? items.filter((item) => item.category === weakestCategory)
            : [];
        return {
            dueToday,
            mastered,
            activeLeaks,
            weakestCategory,
            weakestCategoryItems,
            counts: {
                all: items.length,
                dueToday: dueToday.length,
                mastered: mastered.length,
                activeLeaks: activeLeaks.length,
                weakestCategory: weakestCategoryItems.length,
            },
        };
    }, [items, spacedMap]);

    const revengeQueueItems = deckPartition.activeLeaks;
    const revengeDueCount = deckPartition.counts.dueToday;
    const revengeGraduatedCount = deckPartition.counts.mastered;

    const filteredBookmarks = useMemo(() => {
        if (categoryFilter === 'all') return bookmarkedItems;
        return bookmarkedItems.filter((item) => item.category === categoryFilter);
    }, [bookmarkedItems, categoryFilter]);

    const mergedMasteredItems = deckPartition.mastered;

    const modeItems = useMemo(() => {
        if (studyMode === 'revenge_queue') return revengeQueueItems;
        if (studyMode === 'due_today') return deckPartition.dueToday;
        if (studyMode === 'weakest_category') return deckPartition.weakestCategoryItems;
        if (studyMode === 'bookmarked') return filteredBookmarks;
        if (studyMode === 'mastered') return mergedMasteredItems;
        return items;
    }, [deckPartition, filteredBookmarks, items, mergedMasteredItems, revengeQueueItems, studyMode]);

    const dueNowSpacedCount = useMemo(
        () => items.filter((card) => {
            const meta = getQuestionBoxMeta(spacedMap, card.questionId);
            return meta.isDue && !meta.isMastered;
        }).length,
        [items, spacedMap],
    );

    const visibleItems = useMemo(() => {
        let filtered = modeItems;
        if (dueNowOnly && studyMode !== 'mastered') {
            filtered = filtered.filter((card) => {
                const meta = getQuestionBoxMeta(spacedMap, card.questionId);
                return meta.isDue && !meta.isMastered;
            });
        }
        if (hideMastered && studyMode !== 'mastered') {
            filtered = filtered.filter((card) => !getQuestionBoxMeta(spacedMap, card.questionId).isMastered);
        }
        return sortStudyItemsBySpacedDue(filtered, spacedMap);
    }, [dueNowOnly, hideMastered, modeItems, spacedMap, studyMode]);

    const safeIndex = visibleItems.length > 0 ? Math.min(currentIndex, visibleItems.length - 1) : 0;
    const activeCard = visibleItems[safeIndex] || null;
    const activeSpot = activeCard
        ? (activeCard.trainingSpot || getTrainingSpotForCategory(activeCard.category))
        : null;
    const activeSpotLevelLink = useMemo(
        () => (activeCard
            ? resolveSpotLevelTrainingLink(activeCard.question || '', activeCard.category || '', activeCard.subcategory || null)
            : null),
        [activeCard],
    );
    const activeDistractorNotes = useMemo(
        () => (activeCard && isFlipped
            ? buildDistractorCoachingNotes({
                question: activeCard.question || '',
                options: activeCard.options || [],
                correctIndex: activeCard.correctIndex,
                explanation: activeCard.explanation || '',
                category: activeCard.category || '',
                difficulty: activeCard.difficulty || '',
            })
            : []),
        [activeCard, isFlipped],
    );
    const activeSpacedMeta = activeCard
        ? getQuestionBoxMeta(spacedMap, activeCard.questionId)
        : null;
    const isCardMastered = Boolean(activeSpacedMeta?.isMastered);
    const activeBoxLabel = activeCard
        ? (activeSpacedMeta?.statusLabel || 'Box 1 · Due Now')
        : 'Box 1 · Due Now';

    const sessionMasteredInDeck = deckPartition.counts.mastered;

    const drillCandidates = useMemo(() => {
        if (studyMode === 'bookmarked' && filteredBookmarks.length > 0) {
            return buildFiveBoxMissDrillDeck(filteredBookmarks, spacedMap, DRILL_QUESTION_LIMIT);
        }
        if (studyMode === 'revenge_queue' && revengeQueueItems.length > 0) {
            return sortStudyItemsBySpacedDue(revengeQueueItems, spacedMap).slice(0, DRILL_QUESTION_LIMIT);
        }
        return buildFiveBoxMissDrillDeck(items.length > 0 ? items : filteredBookmarks, spacedMap, DRILL_QUESTION_LIMIT);
    }, [filteredBookmarks, items, revengeQueueItems, spacedMap, studyMode]);

    const smartPracticeDeck = useMemo(
        () => buildFiveBoxWeakSpotDeck(
            items.length > 0 ? items : filteredBookmarks,
            categoryMastery,
            spacedMap,
            DRILL_QUESTION_LIMIT,
        ),
        [categoryMastery, filteredBookmarks, items, spacedMap],
    );
    const primaryWeakSpot = smartPracticeDeck.topWeakCategories[0] || null;

    const weakestCategoryLabel = deckPartition.weakestCategory
        ? (TRAINING_SPOT_MAP[deckPartition.weakestCategory]?.categoryLabel || deckPartition.weakestCategory)
        : null;

    const categoryPills = useMemo(() => {
        const available = Object.entries(categoryCounts)
            .filter(([catId, count]) => catId !== OMAHA_PLO_FILTER_ID && Number(count) > 0)
            .sort((a, b) => Number(b[1]) - Number(a[1]));
        const omahaCount = Number(categoryCounts[OMAHA_PLO_FILTER_ID])
            || items.filter(isOmahaPloStudyItem).length;
        return [
            { id: 'all', label: 'All Misses', count: totalMissed },
            { id: OMAHA_PLO_FILTER_ID, label: 'Omaha / PLO', count: omahaCount },
            ...available.map(([catId, count]) => ({
                id: catId,
                label: TRAINING_SPOT_MAP[catId]?.categoryLabel || catId,
                count: Number(count) || 0,
            })),
        ];
    }, [categoryCounts, items, totalMissed]);

    const handleSelectCategory = (catId) => {
        if (catId === categoryFilter) return;
        setCategoryFilter(catId);
        setCurrentIndex(0);
        setIsFlipped(false);
    };

    const handleSelectStudyMode = (modeId) => {
        setStudyMode(modeId);
        setDueNowOnly(false);
        setCurrentIndex(0);
        setIsFlipped(false);
    };

    const handleToggleGotIt = () => {
        if (!activeCard) return;
        const qid = activeCard.questionId;
        if (isCardMastered) {
            handleResetMasteredCard(qid);
        } else {
            applySrsReview(qid, true);
        }
    };

    const handlePrev = () => {
        if (visibleItems.length === 0) return;
        setCurrentIndex((prev) => (prev <= 0 ? visibleItems.length - 1 : prev - 1));
        setIsFlipped(false);
    };

    const handleNext = () => {
        if (visibleItems.length === 0) return;
        setCurrentIndex((prev) => (prev >= visibleItems.length - 1 ? 0 : prev + 1));
        setIsFlipped(false);
    };

    const handleStartMissDrill = useCallback(() => {
        const selected = studyMode === 'bookmarked' && filteredBookmarks.length > 0
            ? buildFiveBoxMissDrillDeck(filteredBookmarks, spacedMap, DRILL_QUESTION_LIMIT, Date.now())
            : studyMode === 'revenge_queue' && revengeQueueItems.length > 0
                ? sortStudyItemsBySpacedDue(revengeQueueItems, spacedMap).slice(0, DRILL_QUESTION_LIMIT)
                : buildFiveBoxMissDrillDeck(items.length > 0 ? items : filteredBookmarks, spacedMap, DRILL_QUESTION_LIMIT, Date.now());
        if (selected.length === 0) return;
        setActiveDrillSource(studyMode === 'bookmarked' ? 'bookmarked' : (categoryFilter !== 'all' ? 'category' : 'due'));
        setDrillQuestions(selected);
        setDrillIndex(0);
        setDrillSelectedOption(null);
        setDrillResults([]);
        setDrillCompleted(false);
        setDrillActive(true);
    }, [categoryFilter, filteredBookmarks, items, revengeQueueItems, spacedMap, studyMode]);

    const handleStartSmartPractice = useCallback(() => {
        const { questions: selected } = buildFiveBoxWeakSpotDeck(
            items.length > 0 ? items : filteredBookmarks,
            categoryMastery,
            spacedMap,
            DRILL_QUESTION_LIMIT,
            Date.now(),
        );
        if (selected.length === 0) return;
        setActiveDrillSource('smart_practice');
        setDrillQuestions(selected);
        setDrillIndex(0);
        setDrillSelectedOption(null);
        setDrillResults([]);
        setDrillCompleted(false);
        setDrillActive(true);
    }, [categoryMastery, filteredBookmarks, items, spacedMap]);

    const handleStartWarmupSprint = useCallback(() => {
        const selected = buildFiveBoxWarmupSprintDeck(
            items.length > 0 ? items : filteredBookmarks,
            spacedMap,
            5,
            Date.now(),
        );
        if (selected.length === 0) return;
        setActiveDrillSource('warmup_sprint');
        setDrillQuestions(selected);
        setDrillIndex(0);
        setDrillSelectedOption(null);
        setDrillResults([]);
        setDrillCompleted(false);
        setDrillActive(true);
    }, [filteredBookmarks, items, spacedMap]);

    const handleLaunchTargetedLeakDrill = useCallback(async () => {
        if (leakDrillLoading) return;
        setLeakDrillLoading(true);
        setLeakDrillError('');
        try {
            const body = { count: DRILL_QUESTION_LIMIT };
            if (categoryFilter && categoryFilter !== 'all' && categoryFilter !== OMAHA_PLO_FILTER_ID) {
                body.category = categoryFilter;
            }
            const resp = await authedFetch('/api/trivia/study-leak-drill', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify(body),
            });
            const payload = await resp.json().catch(() => null);
            const rawQuestions = payload?.questions || payload?.items || payload?.deck || [];
            const normalized = normalizeLeakDrillQuestions(rawQuestions);
            if (!resp.ok || normalized.length === 0) {
                throw new Error(payload?.error || 'Could Not Load Targeted Leak Drill Questions.');
            }
            setActiveDrillSource('leak_drill');
            setDrillQuestions(normalized);
            setDrillIndex(0);
            setDrillSelectedOption(null);
            setDrillResults([]);
            setDrillCompleted(false);
            setDrillActive(true);
        } catch (err) {
            setLeakDrillError(err?.message || 'Could Not Launch Targeted Leak Drill Right Now. Please Try Again.');
        } finally {
            setLeakDrillLoading(false);
        }
    }, [categoryFilter, leakDrillLoading]);

    const handleDrillAgain = useCallback(() => {
        if (activeDrillSource === 'leak_drill') {
            void handleLaunchTargetedLeakDrill();
            return;
        }
        if (activeDrillSource === 'smart_practice') {
            handleStartSmartPractice();
            return;
        }
        if (activeDrillSource === 'warmup_sprint') {
            handleStartWarmupSprint();
            return;
        }
        handleStartMissDrill();
    }, [
        activeDrillSource,
        handleLaunchTargetedLeakDrill,
        handleStartMissDrill,
        handleStartSmartPractice,
        handleStartWarmupSprint,
    ]);

    const handleExportDeck = useCallback((format) => {
        const source = visibleItems.length > 0 ? visibleItems : items;
        if (source.length === 0 || typeof window === 'undefined') return;
        const content = formatStudyDeckExport(source, format);
        const mime = format === 'csv' ? 'text/csv;charset=utf-8' : 'text/markdown;charset=utf-8';
        const ext = format === 'csv' ? 'csv' : 'md';
        try {
            const blob = new Blob([content], { type: mime });
            const url = window.URL.createObjectURL(blob);
            const anchor = document.createElement('a');
            anchor.href = url;
            anchor.download = `smarter-poker-trivia-study-deck.${ext}`;
            document.body.appendChild(anchor);
            anchor.click();
            document.body.removeChild(anchor);
            window.URL.revokeObjectURL(url);
        } catch (_err) {
            // Export unavailable in restricted browser context.
        }
    }, [items, visibleItems]);

    const handleShareActiveSpot = useCallback(async () => {
        if (!activeCard) return;
        const text = buildSpoilerFreeSpotShareText({
            question: activeCard.question,
            options: activeCard.options,
            categoryLabel: activeCard.categoryLabel || 'Poker Trivia',
        });
        if (!text) return;
        try {
            if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(text);
                setCopiedSpotNote('Spoiler-Free Spot Copied');
                window.setTimeout(() => setCopiedSpotNote(''), 2200);
            }
        } catch (_err) {
            setCopiedSpotNote('');
        }
    }, [activeCard]);

    // Auto-start zero-reward local Practice Drill once when arriving from a
    // "Train Your Weakest Spot" deep-link (?category=...&drill=1).
    useEffect(() => {
        if (!router.isReady || !studyQuery.autoDrill || isLoading || loadError || !userId || drillActive) return;
        if (studyQuery.category && loadedCategoryRef.current !== studyQuery.category) return;
        if (drillCandidates.length === 0) return;
        const drillKey = `${userId}:${studyQuery.category || 'all'}:${studyQuery.queue || 'default'}`;
        if (autoDrillAppliedKeyRef.current === drillKey) return;
        autoDrillAppliedKeyRef.current = drillKey;
        handleStartMissDrill();
    }, [
        drillActive,
        drillCandidates.length,
        handleStartMissDrill,
        isLoading,
        loadError,
        router.isReady,
        studyQuery.autoDrill,
        studyQuery.category,
        studyQuery.queue,
        userId,
    ]);

    const handleDrillAnswer = (optionIdx) => {
        if (drillSelectedOption !== null || drillCompleted) return;
        const question = drillQuestions[drillIndex];
        if (!question) return;
        const isCorrect = optionIdx === question.correctIndex;
        setDrillSelectedOption(optionIdx);
        applySrsReview(question.questionId, isCorrect);
        setDrillResults((prev) => [
            ...prev,
            {
                questionId: question.questionId,
                category: question.category,
                correct: isCorrect,
            },
        ]);
    };

    const handleDrillNext = () => {
        if (drillIndex + 1 >= drillQuestions.length) {
            setDrillCompleted(true);
            return;
        }
        setDrillIndex((prev) => prev + 1);
        setDrillSelectedOption(null);
    };

    const handleExitDrill = () => {
        setDrillActive(false);
        setDrillCompleted(false);
        setDrillSelectedOption(null);
        setCurrentIndex(0);
        setIsFlipped(false);
    };

    const currentDrillCard = drillActive && !drillCompleted ? (drillQuestions[drillIndex] || null) : null;
    const currentDrillSpotLink = useMemo(
        () => (currentDrillCard && drillSelectedOption !== null
            ? resolveSpotLevelTrainingLink(currentDrillCard.question || '', currentDrillCard.category || '', currentDrillCard.subcategory || null)
            : null),
        [currentDrillCard, drillSelectedOption],
    );
    const currentDrillDistractorNotes = useMemo(
        () => (currentDrillCard && drillSelectedOption !== null
            ? buildDistractorCoachingNotes({
                question: currentDrillCard.question || '',
                options: currentDrillCard.options || [],
                correctIndex: currentDrillCard.correctIndex,
                explanation: currentDrillCard.explanation || '',
                category: currentDrillCard.category || '',
                difficulty: currentDrillCard.difficulty || '',
            })
            : []),
        [currentDrillCard, drillSelectedOption],
    );

    useEffect(() => {
        stopSpeech();
    }, [activeCard?.questionId, categoryFilter, currentDrillCard?.questionId, drillActive, drillIndex, safeIndex, stopSpeech, studyMode]);
    useTriviaKeyboardControls({
        enabled: !isLoading && Boolean(userId) && (Boolean(currentDrillCard) || (!drillActive && Boolean(activeCard))),
        optionCount: currentDrillCard ? (currentDrillCard.options?.length || 0) : 0,
        canSelect: Boolean(currentDrillCard) && drillSelectedOption === null,
        canAdvance: Boolean(currentDrillCard && drillSelectedOption !== null) || Boolean(!drillActive && activeCard),
        onSelectOption: currentDrillCard ? handleDrillAnswer : undefined,
        onAdvance: currentDrillCard
            ? handleDrillNext
            : () => setIsFlipped((prev) => !prev),
        onPrev: !drillActive && activeCard ? handlePrev : undefined,
        onNext: !drillActive && activeCard ? handleNext : undefined,
    });
    const drillCorrectCount = useMemo(
        () => drillResults.filter((r) => r.correct).length,
        [drillResults],
    );
    const drillWeakestSpot = useMemo(() => {
        const missesByCategory = new Map();
        for (const r of drillResults) {
            if (!r.correct && r.category) {
                missesByCategory.set(r.category, (missesByCategory.get(r.category) || 0) + 1);
            }
        }
        let targetCat = null;
        let maxCount = 0;
        for (const [cat, count] of missesByCategory.entries()) {
            if (count > maxCount || (count === maxCount && targetCat && cat.localeCompare(targetCat) < 0)) {
                targetCat = cat;
                maxCount = count;
            }
        }
        const resolvedCat = targetCat || deckPartition.weakestCategory || drillQuestions[0]?.category || null;
        return resolvedCat ? getTrainingSpotForCategory(resolvedCat) : null;
    }, [deckPartition.weakestCategory, drillQuestions, drillResults]);

    const tabCountFor = (tabId) => {
        if (tabId === 'revenge_queue') return revengeQueueItems.length;
        if (tabId === 'due_today') return deckPartition.counts.dueToday;
        if (tabId === 'weakest_category') return deckPartition.counts.weakestCategory;
        if (tabId === 'bookmarked') return filteredBookmarks.length;
        if (tabId === 'mastered') return mergedMasteredItems.length;
        return deckPartition.counts.all;
    };

    const handleToggleCardBookmark = () => {
        if (!userId || !activeCard) return;
        const qid = activeCard.questionId;
        const wasBookmarked = bookmarkedItems.some((entry) => entry.questionId === qid);
        setBookmarkedItems((prev) => {
            const { items: next } = toggleStudyBookmark(prev, activeCard);
            saveStudyBookmarks(userId, next);
            return next;
        });
        publishTriviaTabEvent('srs_updated', { action: 'bookmark', questionId: qid, bookmarked: !wasBookmarked }, { accountId: userId });
        authedFetch('/api/trivia/study-srs', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({
                action: 'bookmark',
                questionId: qid,
                bookmarked: !wasBookmarked,
            }),
        }).catch(() => {});
    };

    const signedOut = !isLoading && !userId;
    const isEmptyDeck = !isLoading && !loadError && Boolean(userId) && items.length === 0 && filteredBookmarks.length === 0;
    const allFilteredMastered = !isLoading && !loadError && Boolean(userId) && (items.length > 0 || filteredBookmarks.length > 0) && visibleItems.length === 0;

    return (
        <TriviaErrorBoundary pageName="Study Deck">
            <>
                <SEOHead
                    title="Study Your Misses - Personal Trivia Review Deck"
                    description="Review Your Missed Poker Trivia Questions With Explanations And Direct World Hub Training Links."
                    canonical="/hub/trivia/study"
                    ogImage="https://smarter.poker/api/og/tool-card?tool=trivia&badge=STUDY+DECK&title=Study+Your+Poker+Trivia+Misses&subtitle=Spaced+Repetition+Deck+%7C+5Q+Nightly+Warmup+Sprint"
                    noindex
                />
                <PageTransition>
                    <div className="smarterdesign trivia-progress-page trivia-progress-page--study" data-trivia-family="progress" data-trivia-surface="study">
                        <UniversalHeader pageDepth={2} />
                        <main className="trivia-progress-shell" aria-labelledby="trivia-study-title">
                            <TriviaConsole
                                className="trivia-progress-console"
                                eyebrow="Personal Review Desk"
                                title="Study Your Misses"
                                titleAs="h1"
                                titleId="trivia-study-title"
                                subtitle="Spaced-Repetition Deck And Practice Drill"
                                pill={isLoading
                                    ? 'Loading'
                                    : loadError
                                        ? 'Error'
                                        : signedOut
                                            ? 'Guest'
                                            : `${formatTriviaDisplayNumber(totalMissed)} ${totalMissed === 1 ? 'Miss' : 'Misses'}`}
                                pillInk={loadError ? 'red' : 'blue'}
                                headerAction={(
                                    <TriviaHelpButton
                                        ariaLabel="Study Your Misses Help"
                                        eyebrow="Personal Review Desk"
                                        title="About Study Your Misses"
                                        subtitle="Spaced-Repetition Deck And Practice Drill"
                                    >
                                        <p>Every Missed Poker Trivia Question Enters Your Personal Spaced-Repetition Deck Organized Across Five Leitner Boxes.</p>
                                        <p>Launch Zero-Cost Practice Drills Or Flip Flashcards To Read Full Explanations And Jump Straight Into Targeted World Hub Training.</p>
                                    </TriviaHelpButton>
                                )}
                                secondaryAction={{ label: 'Back To Stats', onClick: () => router.push('/hub/trivia/stats') }}
                                primaryAction={!isLoading && loadError
                                    ? { label: 'Retry', onClick: () => setReloadKey((k) => k + 1) }
                                    : signedOut
                                        ? { label: 'Sign In', onClick: () => router.push('/auth/login?redirect=/hub/trivia/study') }
                                        : { label: 'Play Trivia', onClick: () => router.push('/hub/trivia') }}
                            >
                                <TriviaNetworkBanner />
                                <ResponsiveModeArt art={TRIVIA_STUDY_ART} priority />

                                <div className="study-stage-container" style={{ minHeight: '460px' }}>
                                {isLoading ? (
                                    <div className="trivia-progress-state trivia-progress-state--loading" role="status" style={{ minHeight: '420px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                        <p>Loading Missed Questions</p>
                                    </div>
                                ) : loadError ? (
                                    <section className="trivia-progress-state trivia-progress-state--error" role="alert">
                                        <p>{loadError}</p>
                                    </section>
                                ) : signedOut ? (
                                    <section className="trivia-progress-empty">
                                        <p className="trivia-progress-empty-copy">Sign In To Study Your Personal Missed Questions Deck.</p>
                                    </section>
                                ) : drillActive ? (
                                    <section className="study-drill" aria-label="Zero-Reward Practice Drill" data-miss-drill-active="true">
                                        <div className="study-drill__banner" role="status">
                                            <span className="study-badge study-badge--zero-reward">
                                                Practice Drill - Zero Cost, Zero Rewards
                                            </span>
                                            <span className="study-drill__progress">
                                                {drillCompleted
                                                    ? `Completed ${drillQuestions.length} ${drillQuestions.length === 1 ? 'Question' : 'Questions'}`
                                                    : `Question ${drillIndex + 1} Of ${drillQuestions.length}`}
                                            </span>
                                        </div>
                                        {drillQuestions.length > 0 ? (
                                            <div
                                                role="progressbar"
                                                aria-label="Practice Drill Progress"
                                                aria-valuemin={0}
                                                aria-valuemax={drillQuestions.length}
                                                aria-valuenow={drillCompleted ? drillQuestions.length : Math.min(drillQuestions.length, drillResults.length)}
                                                style={{
                                                    width: '100%',
                                                    height: '6px',
                                                    borderRadius: '999px',
                                                    background: '#040d18',
                                                    border: '1px solid #243951',
                                                    overflow: 'hidden',
                                                    marginBottom: '10px',
                                                }}
                                            >
                                                <div
                                                    style={{
                                                        width: `${Math.round(((drillCompleted ? drillQuestions.length : drillResults.length) / drillQuestions.length) * 100)}%`,
                                                        height: '100%',
                                                        background: drillCompleted ? '#5b9dff' : '#1981ec',
                                                        borderRadius: '999px',
                                                    }}
                                                />
                                            </div>
                                        ) : null}

                                        {drillCompleted ? (
                                            <article className="study-card study-drill__summary" aria-label="Practice Drill Summary">
                                                <h2 className="study-card__question">
                                                    Drill Complete: {formatTriviaDisplayNumber(drillCorrectCount)} / {formatTriviaDisplayNumber(drillQuestions.length)} Correct
                                                </h2>
                                                <p className="study-drill__subcopy">
                                                    Your Spaced-Repetition Leitner Boxes Have Been Updated Automatically. Zero Diamonds Were Wagered Or Awarded.
                                                </p>

                                                <div className="study-card__actions">
                                                    {drillWeakestSpot ? (
                                                        <Link href={drillWeakestSpot.href} className="study-btn study-btn--train">
                                                            Train This Spot: {drillWeakestSpot.label}
                                                        </Link>
                                                    ) : null}
                                                    <button
                                                        type="button"
                                                        className="study-btn study-btn--flip"
                                                        disabled={activeDrillSource === 'leak_drill' && (leakDrillLoading || !online)}
                                                        onClick={handleDrillAgain}
                                                    >
                                                        {activeDrillSource === 'leak_drill' && leakDrillLoading ? 'Loading Drill...' : 'Drill Again'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="study-btn"
                                                        onClick={handleExitDrill}
                                                    >
                                                        Back To Study Deck
                                                    </button>
                                                </div>
                                            </article>
                                        ) : currentDrillCard ? (
                                            <article className="study-card" aria-label="Active Practice Drill Question">
                                                <header className="study-card__meta">
                                                    <span className="study-badge study-badge--category">{currentDrillCard.categoryLabel}</span>
                                                    <span className={`study-badge study-badge--${currentDrillCard.difficulty}`}>
                                                        {formatDifficulty(currentDrillCard.difficulty)}
                                                    </span>
                                                    <span className="study-badge study-badge--srs" data-spaced-box-badge="true">
                                                        {getQuestionBoxMeta(spacedMap, currentDrillCard.questionId).statusLabel}
                                                    </span>
                                                </header>

                                                <h2 className="study-card__question"><TriviaCardText text={currentDrillCard.question} structured /></h2>

                                                <div className="study-drill__options" role="group" aria-label="Practice Drill Answer Choices">
                                                    {currentDrillCard.options.map((optText, idx) => {
                                                        const isAnswered = drillSelectedOption !== null;
                                                        const isChosen = drillSelectedOption === idx;
                                                        const isCorrect = idx === currentDrillCard.correctIndex;
                                                        let stateClass = '';
                                                        if (isAnswered && isCorrect) stateClass = ' study-drill__option--correct';
                                                        else if (isAnswered && isChosen && !isCorrect) stateClass = ' study-drill__option--wrong';
                                                        return (
                                                            <button
                                                                key={`${currentDrillCard.questionId}-drill-${idx}`}
                                                                type="button"
                                                                disabled={isAnswered}
                                                                data-drill-option={idx}
                                                                className={`study-drill__option${stateClass}`}
                                                                onClick={() => handleDrillAnswer(idx)}
                                                            >
                                                                <span className="study-option__letter">{OPTION_LETTERS[idx] || String(idx + 1)}</span>
                                                                <span className="study-option__text"><TriviaCardText text={optText} cardStyle="mini" /></span>
                                                                {isAnswered && isCorrect ? (
                                                                    <span className="study-option__tag">Correct</span>
                                                                ) : isAnswered && isChosen && !isCorrect ? (
                                                                    <span className="study-option__tag study-option__tag--wrong">Review Again</span>
                                                                ) : null}
                                                            </button>
                                                        );
                                                    })}
                                                </div>

                                                {drillSelectedOption !== null ? (
                                                    <section className="study-explanation" aria-label="Drill Answer Explanation">
                                                        <h3 className="study-explanation__heading">
                                                            {drillSelectedOption === currentDrillCard.correctIndex
                                                                ? 'Got It - Leitner Box Advanced'
                                                                : 'Review Again - Reset To Box 1'}
                                                        </h3>
                                                        <p className="study-explanation__body">
                                                            <TriviaCardText text={currentDrillCard.explanation || 'Review The Correct Option Above And Drill Similar Spots In Training.'} cardStyle="mini" />
                                                        </p>
                                                        <TriviaFormulaPill
                                                            question={currentDrillCard.question || ''}
                                                            explanation={currentDrillCard.explanation || ''}
                                                            category={currentDrillCard.category || ''}
                                                        />
                                                        {currentDrillDistractorNotes.length > 0 ? (
                                                            <div
                                                                data-distractor-coaching="true"
                                                                style={{
                                                                    marginTop: '10px',
                                                                    padding: '10px 12px',
                                                                    borderRadius: '8px',
                                                                    border: '1px solid #445e77',
                                                                    background: '#040d18',
                                                                    display: 'flex',
                                                                    flexDirection: 'column',
                                                                    gap: '6px',
                                                                }}
                                                            >
                                                                <strong style={{ color: '#86daff', fontSize: '12px' }}>Why Other Options Miss</strong>
                                                                <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                                                    {currentDrillDistractorNotes.map((note) => (
                                                                        <li key={`drill-note-${currentDrillCard.questionId}-${note.index}`} style={{ fontSize: '12px', lineHeight: 1.45, color: '#bdd0e2' }}>
                                                                            <strong style={{ color: '#ff5b6e' }}>{`${note.label}: `}</strong>
                                                                            <span>{note.reason}</span>
                                                                        </li>
                                                                    ))}
                                                                </ul>
                                                            </div>
                                                        ) : null}
                                                        {currentDrillSpotLink?.href ? (
                                                            <div style={{ marginTop: '10px' }}>
                                                                <Link
                                                                    href={currentDrillSpotLink.href}
                                                                    data-spot-training-link="true"
                                                                    className="study-btn study-btn--train"
                                                                >
                                                                    {`${currentDrillSpotLink.badge ? `${currentDrillSpotLink.badge}: ` : ''}${currentDrillSpotLink.label}`}
                                                                </Link>
                                                            </div>
                                                        ) : null}
                                                    </section>
                                                ) : null}

                                                <div className="study-card__actions">
                                                    <button
                                                        type="button"
                                                        className="study-btn"
                                                        data-audio-study-toggle="true"
                                                        aria-pressed={isSpeaking}
                                                        disabled={!speechSupported}
                                                        onClick={() => handleToggleReadAloud(currentDrillCard, drillSelectedOption !== null)}
                                                    >
                                                        {isSpeaking ? 'Stop Audio' : 'Read Aloud'}
                                                    </button>
                                                    {drillSelectedOption !== null ? (
                                                        <button
                                                            type="button"
                                                            className="study-btn study-btn--flip"
                                                            onClick={handleDrillNext}
                                                        >
                                                            {drillIndex + 1 >= drillQuestions.length ? 'View Drill Summary' : 'Next Question'}
                                                        </button>
                                                    ) : null}
                                                    <button
                                                        type="button"
                                                        className="study-btn"
                                                        onClick={handleExitDrill}
                                                    >
                                                        Back To Study Deck
                                                    </button>
                                                    {userId && isValidTriviaUuid(currentDrillCard.questionId) ? (
                                                        <ReportQuestionButton
                                                            key={currentDrillCard.questionId}
                                                            questionId={currentDrillCard.questionId}
                                                            accountId={userId}
                                                            userToken={getAccessToken()}
                                                        />
                                                    ) : null}
                                                </div>
                                            </article>
                                        ) : null}
                                    </section>
                                ) : isEmptyDeck ? (
                                    <section className="trivia-progress-empty">
                                        <p className="trivia-progress-empty-copy">
                                            {categoryFilter === 'all'
                                                ? 'No Missed Questions Recorded Yet. Launch A Zero-Reward Targeted Leak Drill Or Play Any Trivia Mode To Build Your Personal Study Deck.'
                                                : 'No Missed Questions Found In This Category.'}
                                        </p>
                                        {leakDrillError ? (
                                            <p className="trivia-console-copy tc-ink--red" role="alert">{leakDrillError}</p>
                                        ) : null}
                                        <div className="study-empty-actions">
                                            <button
                                                type="button"
                                                data-launch-targeted-leak-drill="true"
                                                disabled={leakDrillLoading || !online}
                                                className="study-btn study-btn--drill-cta"
                                                onClick={() => void handleLaunchTargetedLeakDrill()}
                                            >
                                                {leakDrillLoading ? 'Loading 10-Hand Leak Drill...' : 'Launch Targeted Leak Drill (10 Hands)'}
                                            </button>
                                            {categoryFilter !== 'all' ? (
                                                <button
                                                    type="button"
                                                    className="tc-word study-inline-btn"
                                                    onClick={() => handleSelectCategory('all')}
                                                >
                                                    Show All Categories
                                                </button>
                                            ) : null}
                                        </div>
                                    </section>
                                ) : (
                                    <div className="study-deck-wrap">
                                        <p className="study-deck-note">
                                            Practice Review Deck. Practice Drill - Zero Cost, Zero Rewards. No Diamonds Are Wagered Or Awarded.
                                        </p>

                                        <div className="study-drill-launch-bar">
                                            <div className="study-drill-launch-bar__info">
                                                <span className="study-drill-launch-bar__title">
                                                    Active Spaced-Repetition Drill
                                                </span>
                                                <span className="study-drill-launch-bar__meta">
                                                    <span data-spaced-due-badge="true">Due Now: {formatTriviaDisplayNumber(dueNowSpacedCount)}</span>
                                                    {` · Due Today: ${formatTriviaDisplayNumber(deckPartition.counts.dueToday)}`}
                                                    {weakestCategoryLabel ? ` · Weakest: ${weakestCategoryLabel}` : ''}
                                                    {primaryWeakSpot && primaryWeakSpot.accuracyPct !== null
                                                        ? ` · Top Leak: ${primaryWeakSpot.label} (${primaryWeakSpot.accuracyPct}%)`
                                                        : ''}
                                                </span>
                                            </div>
                                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                                                <button
                                                    type="button"
                                                    data-launch-targeted-leak-drill="true"
                                                    disabled={leakDrillLoading || !online}
                                                    className="study-btn study-btn--drill-cta"
                                                    onClick={() => void handleLaunchTargetedLeakDrill()}
                                                >
                                                    {leakDrillLoading ? 'Loading 10-Hand Leak Drill...' : 'Launch Targeted Leak Drill (10 Hands)'}
                                                </button>
                                                <button
                                                    type="button"
                                                    data-nightly-warmup-sprint="true"
                                                    disabled={smartPracticeDeck.questions.length === 0}
                                                    className="study-btn"
                                                    onClick={handleStartWarmupSprint}
                                                >
                                                    5Q Nightly Warmup Sprint
                                                </button>
                                                <button
                                                    type="button"
                                                    data-smart-weak-spot-practice="true"
                                                    disabled={smartPracticeDeck.questions.length === 0}
                                                    className="study-btn study-btn--flip"
                                                    onClick={handleStartSmartPractice}
                                                >
                                                    Smart Weak-Spot Practice ({smartPracticeDeck.questions.length})
                                                </button>
                                                <button
                                                    type="button"
                                                    data-start-miss-drill="true"
                                                    disabled={drillCandidates.length === 0}
                                                    className="study-btn study-btn--drill-cta"
                                                    onClick={handleStartMissDrill}
                                                >
                                                    Quiz My Misses ({drillCandidates.length >= DRILL_QUESTION_LIMIT ? '10 Questions' : `${drillCandidates.length} ${drillCandidates.length === 1 ? 'Question' : 'Questions'}`})
                                                </button>
                                            </div>
                                        </div>
                                        {leakDrillError ? (
                                            <p className="trivia-console-copy tc-ink--red" role="alert" style={{ margin: 0 }}>{leakDrillError}</p>
                                        ) : null}

                                        <div className="study-mode-tabs" role="tablist" aria-label="Spaced Repetition Study Modes">
                                            {STUDY_MODE_TABS.map((tab) => {
                                                const isActive = studyMode === tab.id;
                                                return (
                                                    <button
                                                        key={tab.id}
                                                        type="button"
                                                        role="tab"
                                                        aria-selected={isActive}
                                                        data-study-mode-tab={tab.id}
                                                        className={`study-mode-tab${isActive ? ' study-mode-tab--active' : ''}`}
                                                        onClick={() => handleSelectStudyMode(tab.id)}
                                                    >
                                                        <span>{tab.label}</span>
                                                        {' '}
                                                        <span className="study-mode-tab__count">
                                                            {formatTriviaDisplayNumber(tabCountFor(tab.id))}
                                                        </span>
                                                    </button>
                                                );
                                            })}
                                        </div>

                                        {studyMode === 'revenge_queue' ? (
                                            <div className="study-revenge-banner" data-revenge-queue-banner="true" role="status">
                                                <span className="study-revenge-banner__title">
                                                    5-Box Leitner Spaced Repetition
                                                </span>
                                                <span className="study-revenge-banner__meta">
                                                    {`Due Now: ${formatTriviaDisplayNumber(revengeDueCount)} \u2022 Active Leaks (Boxes 1-4): ${formatTriviaDisplayNumber(revengeQueueItems.length)} \u2022 Mastered (Box 5): ${formatTriviaDisplayNumber(revengeGraduatedCount)}`}
                                                </span>
                                            </div>
                                        ) : null}

                                        <div className="study-session-bar">
                                            <span className="study-session-bar__count" role="status" aria-live="polite">
                                                Session Mastery: {formatTriviaDisplayNumber(sessionMasteredInDeck)} Of {formatTriviaDisplayNumber(items.length)} Got It
                                                {!online ? ' · Saved On Device (Offline)' : ''}
                                            </span>
                                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }} data-study-export="true" data-study-offline-status={online ? 'online' : 'offline'}>
                                                <button
                                                    type="button"
                                                    className="sd-button study-session-bar__toggle"
                                                    onClick={() => handleExportDeck('markdown')}
                                                >
                                                    <span>Export Markdown</span>
                                                </button>
                                                <button
                                                    type="button"
                                                    className="sd-button study-session-bar__toggle"
                                                    onClick={() => handleExportDeck('csv')}
                                                >
                                                    <span>Export CSV</span>
                                                </button>
                                                <button
                                                    type="button"
                                                    data-study-print-sheet="true"
                                                    className="sd-button study-session-bar__toggle"
                                                    onClick={() => { if (typeof window !== 'undefined') window.print(); }}
                                                >
                                                    <span>Print Study Sheet</span>
                                                </button>
                                                <button
                                                    type="button"
                                                    role="switch"
                                                    aria-checked={dueNowOnly}
                                                    data-spaced-due-filter="true"
                                                    className={`sd-button${dueNowOnly ? ' sd-primary' : ''} study-session-bar__toggle`}
                                                    onClick={() => {
                                                        setDueNowOnly((prev) => !prev);
                                                        setCurrentIndex(0);
                                                        setIsFlipped(false);
                                                    }}
                                                >
                                                    <span>Due Now ({formatTriviaDisplayNumber(dueNowSpacedCount)})</span>
                                                </button>
                                                <button
                                                    type="button"
                                                    role="switch"
                                                    aria-checked={hideMastered}
                                                    className={`sd-button${hideMastered ? ' sd-primary' : ''} study-session-bar__toggle`}
                                                    onClick={() => {
                                                        setHideMastered((prev) => !prev);
                                                        setCurrentIndex(0);
                                                        setIsFlipped(false);
                                                    }}
                                                >
                                                    <span>Hide Mastered: {hideMastered ? 'On' : 'Off'}</span>
                                                </button>
                                            </div>
                                        </div>

                                        <fieldset className="trivia-progress-filter study-filter-group">
                                            <legend className="tc-label">Filter By Category</legend>
                                            <div className="trivia-progress-filter__options">
                                                {categoryPills.map((pill) => (
                                                    <button
                                                        key={pill.id}
                                                        type="button"
                                                        className="tc-word trivia-progress-filter__option"
                                                        aria-pressed={categoryFilter === pill.id}
                                                        onClick={() => handleSelectCategory(pill.id)}
                                                    >
                                                        {pill.label} ({formatTriviaDisplayNumber(pill.count)})
                                                    </button>
                                                ))}
                                            </div>
                                        </fieldset>

                                        {allFilteredMastered ? (
                                            <section className="trivia-progress-empty">
                                                <p className="trivia-progress-empty-copy">
                                                    {studyMode === 'revenge_queue'
                                                        ? 'Every Hand In Your Active Leaks Queue Has Reached Leitner Box 5 Mastered. Switch Tabs To Review All Misses.'
                                                        : studyMode === 'bookmarked'
                                                            ? 'No Bookmarked Spots Saved Yet. Tap Save To Study Deck On Any Reviewed Question To Pin It Here.'
                                                            : studyMode === 'due_today'
                                                                ? 'All Due Cards Are Caught Up For Today. Switch To All Misses Or Mastered To Review More.'
                                                                : studyMode === 'mastered'
                                                                    ? 'No Cards Have Reached Leitner Box 5 Mastered Yet.'
                                                                    : 'Every Card In This Study Session Is Marked Got It.'}
                                                </p>
                                                <div className="study-empty-actions">
                                                    {hideMastered ? (
                                                        <button
                                                            type="button"
                                                            className="tc-word study-inline-btn"
                                                            onClick={() => setHideMastered(false)}
                                                        >
                                                            Show All Cards Again
                                                        </button>
                                                    ) : null}
                                                    {studyMode !== 'all' ? (
                                                        <button
                                                            type="button"
                                                            className="tc-word study-inline-btn"
                                                            onClick={() => handleSelectStudyMode('all')}
                                                        >
                                                            View All Misses
                                                        </button>
                                                    ) : null}
                                                    {studyMode === 'bookmarked' ? (
                                                        <Link href="/hub/trivia/daily" className="tc-word study-inline-btn">
                                                            Play Daily Trivia
                                                        </Link>
                                                    ) : null}
                                                </div>
                                            </section>
                                        ) : activeCard ? (
                                            <article className="study-card" aria-label="Missed Question Flashcard">
                                                <header className="study-card__meta">
                                                    <span className="study-badge study-badge--category">{activeCard.categoryLabel}</span>
                                                    <span className={`study-badge study-badge--${activeCard.difficulty}`}>
                                                        {formatDifficulty(activeCard.difficulty)}
                                                    </span>
                                                    <span className="study-badge study-badge--srs">
                                                        {activeBoxLabel}
                                                    </span>
                                                    <span className="study-card__counter">
                                                        Card {safeIndex + 1} Of {visibleItems.length}
                                                    </span>
                                                </header>

                                                <div className="study-card__submeta">
                                                    <span>Missed {formatTriviaDisplayNumber(activeCard.missCount)} {activeCard.missCount === 1 ? 'Time' : 'Times'}</span>
                                                    <span>Last Missed {formatDate(activeCard.lastMissedAt)}</span>
                                                </div>

                                                <h2 className="study-card__question"><TriviaCardText text={activeCard.question} structured /></h2>

                                                <ol className="study-options">
                                                    {activeCard.options.map((optText, idx) => {
                                                        const isCorrect = idx === activeCard.correctIndex;
                                                        const stateClass = isFlipped && isCorrect ? ' study-option--correct' : '';
                                                        return (
                                                            <li key={`${activeCard.questionId}-${idx}`} className={`study-option${stateClass}`}>
                                                                <span className="study-option__letter">{OPTION_LETTERS[idx] || String(idx + 1)}</span>
                                                                <span className="study-option__text"><TriviaCardText text={optText} cardStyle="mini" /></span>
                                                                {isFlipped && isCorrect ? (
                                                                    <span className="study-option__tag">Correct Answer</span>
                                                                ) : null}
                                                            </li>
                                                        );
                                                    })}
                                                </ol>

                                                {isFlipped ? (
                                                    <section className="study-explanation" aria-label="Answer Explanation">
                                                        <h3 className="study-explanation__heading">Explanation</h3>
                                                        <p className="study-explanation__body">
                                                            <TriviaCardText text={activeCard.explanation || 'Review The Correct Option Above And Drill Similar Spots In Training.'} cardStyle="mini" />
                                                        </p>
                                                        <TriviaFormulaPill
                                                            question={activeCard.question || ''}
                                                            explanation={activeCard.explanation || ''}
                                                            category={activeCard.category || ''}
                                                        />
                                                        {activeDistractorNotes.length > 0 ? (
                                                            <div
                                                                data-distractor-coaching="true"
                                                                style={{
                                                                    marginTop: '10px',
                                                                    padding: '10px 12px',
                                                                    borderRadius: '8px',
                                                                    border: '1px solid #445e77',
                                                                    background: '#040d18',
                                                                    display: 'flex',
                                                                    flexDirection: 'column',
                                                                    gap: '6px',
                                                                }}
                                                            >
                                                                <strong style={{ color: '#86daff', fontSize: '12px' }}>Why Other Options Miss</strong>
                                                                <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                                                    {activeDistractorNotes.map((note) => (
                                                                        <li key={`card-note-${activeCard.questionId}-${note.index}`} style={{ fontSize: '12px', lineHeight: 1.45, color: '#bdd0e2' }}>
                                                                            <strong style={{ color: '#ff5b6e' }}>{`${note.label}: `}</strong>
                                                                            <span>{note.reason}</span>
                                                                        </li>
                                                                    ))}
                                                                </ul>
                                                            </div>
                                                        ) : null}
                                                        {activeSpotLevelLink?.href ? (
                                                            <div style={{ marginTop: '10px' }}>
                                                                <Link
                                                                    href={activeSpotLevelLink.href}
                                                                    data-spot-training-link="true"
                                                                    className="study-btn study-btn--train"
                                                                >
                                                                    {`${activeSpotLevelLink.badge ? `${activeSpotLevelLink.badge}: ` : ''}${activeSpotLevelLink.label}`}
                                                                </Link>
                                                            </div>
                                                        ) : null}
                                                    </section>
                                                ) : null}

                                                <div className="study-card__actions">
                                                    <button
                                                        type="button"
                                                        className="study-btn"
                                                        data-audio-study-toggle="true"
                                                        aria-pressed={isSpeaking}
                                                        disabled={!speechSupported}
                                                        onClick={() => handleToggleReadAloud(activeCard, isFlipped)}
                                                    >
                                                        {isSpeaking ? 'Stop Audio' : 'Read Aloud'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="study-btn study-btn--flip"
                                                        onClick={() => setIsFlipped((prev) => !prev)}
                                                    >
                                                        {isFlipped ? 'Hide Answer' : 'Show Answer And Explanation'}
                                                    </button>

                                                    <button
                                                        type="button"
                                                        className={`study-btn ${isCardMastered ? 'study-btn--mastered' : 'study-btn--gotit'}`}
                                                        aria-pressed={isCardMastered}
                                                        onClick={handleToggleGotIt}
                                                    >
                                                        {isCardMastered
                                                            ? 'Box 5 Mastered (Reset To Box 1)'
                                                            : `Mark Got It (Advance From Box ${activeSpacedMeta?.box || 1})`}
                                                    </button>

                                                    <button
                                                        type="button"
                                                        className="study-btn"
                                                        data-study-bookmark-toggle="true"
                                                        aria-pressed={bookmarkedItems.some((entry) => entry.questionId === activeCard.questionId)}
                                                        onClick={handleToggleCardBookmark}
                                                    >
                                                        {bookmarkedItems.some((entry) => entry.questionId === activeCard.questionId)
                                                            ? 'Remove Bookmark'
                                                            : 'Bookmark Spot'}
                                                    </button>

                                                    <button
                                                        type="button"
                                                        className="study-btn"
                                                        data-share-poker-spot="true"
                                                        onClick={() => void handleShareActiveSpot()}
                                                    >
                                                        {copiedSpotNote || 'Share This Poker Spot'}
                                                    </button>

                                                    {activeSpot ? (
                                                        <Link href={activeSpot.href} className="study-btn study-btn--train">
                                                            Train This Spot: {activeSpot.label}
                                                        </Link>
                                                    ) : null}
                                                    {userId && isValidTriviaUuid(activeCard.questionId) ? (
                                                        <ReportQuestionButton
                                                            key={activeCard.questionId}
                                                            questionId={activeCard.questionId}
                                                            accountId={userId}
                                                            userToken={getAccessToken()}
                                                        />
                                                    ) : null}
                                                </div>

                                                {activeSpot ? (
                                                    <p className="study-card__specialty">
                                                        Training Focus: {activeSpot.specialty}
                                                    </p>
                                                ) : null}

                                                <nav className="study-nav" aria-label="Flashcard Navigation">
                                                    <button type="button" className="study-nav__btn" onClick={handlePrev}>
                                                        Previous Card
                                                    </button>
                                                    <button type="button" className="study-nav__btn" onClick={handleNext}>
                                                        Next Card
                                                    </button>
                                                </nav>
                                            </article>
                                        ) : null}
                                    </div>
                                )}
                                </div>
                            </TriviaConsole>
                        </main>
                    </div>
                </PageTransition>

                <style jsx>{`
                    .study-deck-wrap {
                        display: flex;
                        flex-direction: column;
                        gap: 16px;
                    }
                    .study-deck-note {
                        margin: 0;
                        font-size: 13px;
                        color: var(--tc-ink-silver, #bdd0e2);
                        text-align: center;
                    }
                    .study-drill-launch-bar {
                        display: flex;
                        flex-wrap: wrap;
                        align-items: center;
                        justify-content: space-between;
                        gap: 12px;
                        padding: 14px 16px;
                        border: 3px solid transparent;
                        border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-readout.webp') 16 / 4px stretch);
                        border-radius: var(--sd-body-radius);
                        outline: var(--sd-body-outline);
                        outline-offset: var(--sd-body-offset);
                        background: var(--sd-navy, #0a1829);
                        box-shadow: inset 0 1px 0 rgb(242 247 255 / 14%);
                    }
                    .study-drill-launch-bar__info {
                        display: flex;
                        flex-direction: column;
                        gap: 4px;
                    }
                    .study-drill-launch-bar__title {
                        font-size: 15px;
                        font-weight: 800;
                        color: #f2f7ff;
                    }
                    .study-drill-launch-bar__meta {
                        font-size: 12px;
                        color: #bdd0e2;
                    }
                    .study-mode-tabs {
                        display: grid;
                        grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
                        grid-auto-rows: 1fr;
                        align-items: stretch;
                        gap: 8px;
                    }
                    .study-mode-tab {
                        min-height: 44px;
                        display: inline-flex;
                        align-items: center;
                        justify-content: space-between;
                        gap: 8px;
                        width: 100%;
                        height: 100%;
                        padding: 10px 12px;
                        border: 2px solid transparent;
                        border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-row.webp') 13 / 3px stretch);
                        border-radius: var(--sd-body-radius);
                        outline: var(--sd-body-outline);
                        outline-offset: var(--sd-body-offset);
                        background: var(--sd-control, #0e2236);
                        color: #bdd0e2;
                        font-size: 13px;
                        font-weight: 800;
                        text-align: left;
                        cursor: pointer;
                        touch-action: manipulation;
                        transition: transform 140ms cubic-bezier(0.22, 1, 0.36, 1), opacity 140ms ease;
                    }
                    .study-mode-tab:active {
                        transform: scale(0.985);
                    }
                    .study-mode-tab--active {
                        border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-active.webp') 11 / 3px stretch);
                        border-radius: var(--sd-body-radius);
                        outline: var(--sd-body-outline);
                        outline-offset: var(--sd-body-offset);
                        background: var(--sd-cobalt, #0c4ea9);
                        color: #f2f7ff;
                    }
                    .study-mode-tab__count {
                        display: inline-flex;
                        align-items: center;
                        justify-content: center;
                        min-width: 24px;
                        padding: 2px 7px;
                        border-radius: 999px;
                        border: 1px solid #445e77;
                        background: #040d18;
                        font-size: 12px;
                        color: #f2f7ff;
                    }
                    .study-session-bar {
                        display: flex;
                        flex-wrap: wrap;
                        align-items: center;
                        justify-content: space-between;
                        gap: 12px;
                        padding: 12px 14px;
                        border: 3px solid transparent;
                        border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-stat.webp') 16 / 4px stretch);
                        border-radius: var(--sd-body-radius);
                        outline: var(--sd-body-outline);
                        outline-offset: var(--sd-body-offset);
                        background: var(--sd-navy, #0a1829);
                        box-shadow: inset 0 1px 0 rgb(242 247 255 / 12%);
                    }
                    .study-session-bar__count {
                        font-size: 13px;
                        font-weight: 800;
                        color: #86daff;
                    }
                    .study-session-bar__toggle {
                        display: inline-flex;
                        align-items: center;
                        justify-content: center;
                        gap: 8px;
                        min-height: 44px;
                        min-width: 44px;
                        padding: 8px 14px;
                        font-size: 13px;
                        font-weight: 700;
                        color: #f2f7ff;
                        cursor: pointer;
                        touch-action: manipulation;
                    }
                    .study-drill {
                        display: flex;
                        flex-direction: column;
                        gap: 14px;
                    }
                    .study-drill__banner {
                        display: flex;
                        flex-wrap: wrap;
                        align-items: center;
                        justify-content: space-between;
                        gap: 10px;
                        padding: 12px 14px;
                        border: 3px solid transparent;
                        border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-readout.webp') 16 / 4px stretch);
                        border-radius: var(--sd-body-radius);
                        outline: var(--sd-body-outline);
                        outline-offset: var(--sd-body-offset);
                        background: var(--sd-navy, #0a1829);
                    }
                    .study-drill__progress {
                        font-size: 13px;
                        font-weight: 800;
                        color: #f2f7ff;
                    }
                    .study-drill__options {
                        display: flex;
                        flex-direction: column;
                        gap: 10px;
                    }
                    .study-drill__option {
                        display: flex;
                        align-items: center;
                        gap: 10px;
                        width: 100%;
                        min-height: 44px;
                        padding: 11px 14px;
                        border: 2px solid transparent;
                        border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-row.webp') 13 / 3px stretch);
                        border-radius: var(--sd-body-radius);
                        outline: var(--sd-body-outline);
                        outline-offset: var(--sd-body-offset);
                        background: var(--sd-control, #0e2236);
                        color: #f2f7ff;
                        font-size: 14px;
                        text-align: left;
                        cursor: pointer;
                        touch-action: manipulation;
                    }
                    .study-drill__option:disabled {
                        cursor: default;
                    }
                    .study-drill__option--correct {
                        border-image: none;
                        border: 2px solid #5b9dff;
                        background: rgba(59, 130, 246, 0.22);
                        color: #f2f7ff;
                    }
                    .study-drill__option--wrong {
                        border-image: none;
                        border: 2px solid #ff5b6e;
                        background: rgba(239, 68, 68, 0.22);
                        color: #f2f7ff;
                    }
                    .study-drill__subcopy {
                        margin: 0;
                        font-size: 14px;
                        line-height: 1.5;
                        color: #bdd0e2;
                    }
                    .study-card {
                        display: flex;
                        flex-direction: column;
                        gap: 14px;
                        padding: 18px;
                        border: 3px solid transparent;
                        border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-stat.webp') 16 / 4px stretch);
                        border-radius: var(--sd-body-radius);
                        outline: var(--sd-body-outline);
                        outline-offset: var(--sd-body-offset);
                        background: var(--sd-navy, #0a1829);
                        box-shadow: inset 0 1px 0 rgb(242 247 255 / 12%);
                    }
                    .study-card__meta {
                        display: flex;
                        flex-wrap: wrap;
                        align-items: center;
                        gap: 8px;
                    }
                    .study-badge {
                        display: inline-flex;
                        align-items: center;
                        padding: 4px 10px;
                        border-radius: 999px;
                        font-size: 12px;
                        font-weight: 700;
                        letter-spacing: 0.03em;
                    }
                    .study-badge--category {
                        background: rgba(25, 129, 236, 0.22);
                        border: 1px solid #86daff;
                        color: #f2f7ff;
                    }
                    .study-badge--srs {
                        background: rgba(134, 218, 255, 0.14);
                        border: 1px solid #445e77;
                        color: #86daff;
                    }
                    .study-badge--revenge {
                        background: rgba(25, 129, 236, 0.24);
                        border: 1px solid #9ee3ff;
                        color: #f2f7ff;
                    }
                    .study-badge--revenge-done {
                        background: rgba(91, 157, 255, 0.2);
                        border: 1px solid #5b9dff;
                        color: #dbe8ff;
                    }
                    .study-revenge-banner {
                        display: flex;
                        flex-wrap: wrap;
                        align-items: center;
                        justify-content: space-between;
                        gap: 8px 14px;
                        padding: 10px 14px;
                        border: 1.5px solid #86daff;
                        background: #0a1829;
                        box-shadow: inset 0 1px 0 rgb(242 247 255 / 12%);
                    }
                    .study-revenge-banner__title {
                        font-size: 13px;
                        font-weight: 800;
                        color: #9ee3ff;
                    }
                    .study-revenge-banner__meta {
                        font-size: 12px;
                        font-weight: 700;
                        color: #bdd0e2;
                    }
                    .study-badge--zero-reward {
                        background: rgba(25, 129, 236, 0.28);
                        border: 1px solid #86daff;
                        color: #f2f7ff;
                    }
                    .study-badge--easy {
                        background: rgba(91, 157, 255, 0.16);
                        border: 1px solid #5b9dff;
                        color: #5b9dff;
                    }
                    .study-badge--medium {
                        background: rgba(134, 218, 255, 0.16);
                        border: 1px solid #86daff;
                        color: #86daff;
                    }
                    .study-badge--hard {
                        background: rgba(239, 68, 68, 0.18);
                        border: 1px solid #ff5b6e;
                        color: #ff5b6e;
                    }
                    .study-card__counter {
                        margin-left: auto;
                        font-size: 12px;
                        font-weight: 700;
                        color: #bdd0e2;
                    }
                    .study-card__submeta {
                        display: flex;
                        flex-wrap: wrap;
                        gap: 14px;
                        font-size: 12px;
                        color: #9ab0c7;
                    }
                    .study-card__question {
                        margin: 0;
                        font-size: 18px;
                        line-height: 1.45;
                        color: #f2f7ff;
                    }
                    .study-options {
                        list-style: none;
                        margin: 0;
                        padding: 0;
                        display: flex;
                        flex-direction: column;
                        gap: 8px;
                    }
                    .study-option {
                        display: flex;
                        align-items: center;
                        gap: 10px;
                        padding: 11px 12px;
                        border: 1px solid #445e77;
                        background: #040d18;
                        color: #f2f7ff;
                        font-size: 14px;
                    }
                    .study-option--correct {
                        background: rgba(59, 130, 246, 0.2);
                        border-color: #5b9dff;
                        color: #f2f7ff;
                    }
                    .study-option__letter {
                        width: 26px;
                        height: 26px;
                        flex-shrink: 0;
                        display: inline-flex;
                        align-items: center;
                        justify-content: center;
                        border: 1px solid #445e77;
                        background: var(--sd-control, #0e2236);
                        color: #86daff;
                        font-size: 12px;
                        font-weight: 800;
                    }
                    .study-option__text {
                        flex: 1;
                        line-height: 1.4;
                    }
                    .study-option__tag {
                        font-size: 12px;
                        font-weight: 800;
                        color: #5b9dff;
                    }
                    .study-option__tag--wrong {
                        color: #ff5b6e;
                    }
                    .study-explanation {
                        padding: 12px 14px;
                        border: 1px solid #5b9dff;
                        background: rgba(59, 130, 246, 0.14);
                    }
                    .study-explanation__heading {
                        margin: 0 0 6px 0;
                        font-size: 13px;
                        font-weight: 800;
                        color: #5b9dff;
                        letter-spacing: 0.04em;
                    }
                    .study-explanation__body {
                        margin: 0;
                        font-size: 14px;
                        line-height: 1.5;
                        color: #f2f7ff;
                    }
                    .study-card__actions {
                        display: flex;
                        flex-wrap: wrap;
                        gap: 10px;
                    }
                    .study-btn {
                        display: inline-flex;
                        align-items: center;
                        justify-content: center;
                        min-height: 44px;
                        padding: 10px 14px;
                        font-size: 13px;
                        font-weight: 800;
                        text-decoration: none;
                        cursor: pointer;
                        border: 2px solid transparent;
                        border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-row.webp') 13 / 3px stretch);
                        border-radius: var(--sd-body-radius);
                        outline: var(--sd-body-outline);
                        outline-offset: var(--sd-body-offset);
                        background: var(--sd-control, #0e2236);
                        color: #f2f7ff;
                        touch-action: manipulation;
                    }
                    .study-btn--drill-cta {
                        border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-active.webp') 11 / 3px stretch);
                        border-radius: var(--sd-body-radius);
                        outline: var(--sd-body-outline);
                        outline-offset: var(--sd-body-offset);
                        background: var(--sd-cobalt, #0c4ea9);
                        color: #f2f7ff;
                    }
                    .study-btn--drill-cta:disabled {
                        opacity: 0.55;
                        cursor: not-allowed;
                    }
                    .study-btn--flip {
                        border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-active.webp') 11 / 3px stretch);
                        border-radius: var(--sd-body-radius);
                        outline: var(--sd-body-outline);
                        outline-offset: var(--sd-body-offset);
                        background: var(--sd-cobalt, #0c4ea9);
                        color: #f2f7ff;
                    }
                    .study-btn--gotit {
                        border-image: none;
                        border: 2px solid #5b9dff;
                        background: #0a1829;
                        color: #5b9dff;
                    }
                    .study-btn--mastered {
                        border-image: none;
                        border: 2px solid #5b9dff;
                        background: rgba(59, 130, 246, 0.24);
                        color: #f2f7ff;
                    }
                    .study-btn--train {
                        border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-active.webp') 11 / 3px stretch);
                        border-radius: var(--sd-body-radius);
                        outline: var(--sd-body-outline);
                        outline-offset: var(--sd-body-offset);
                        background: var(--sd-cobalt, #0c4ea9);
                        color: #f2f7ff;
                    }
                    .study-card__specialty {
                        margin: 0;
                        font-size: 12px;
                        color: #86daff;
                    }
                    .study-nav {
                        display: flex;
                        justify-content: space-between;
                        gap: 12px;
                        padding-top: 8px;
                        border-top: 1px solid #445e77;
                    }
                    .study-nav__btn {
                        flex: 1;
                        min-height: 44px;
                        padding: 10px 12px;
                        border: 2px solid transparent;
                        border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-row.webp') 13 / 3px stretch);
                        border-radius: var(--sd-body-radius);
                        outline: var(--sd-body-outline);
                        outline-offset: var(--sd-body-offset);
                        background: var(--sd-control, #0e2236);
                        color: #f2f7ff;
                        font-size: 13px;
                        font-weight: 700;
                        cursor: pointer;
                    }
                    .study-empty-actions {
                        display: flex;
                        flex-wrap: wrap;
                        justify-content: center;
                        gap: 10px;
                    }
                    .study-inline-btn {
                        margin-top: 10px;
                        min-height: 44px;
                    }
                    @media (prefers-reduced-motion: reduce) {
                        .study-mode-tab {
                            transition: none;
                        }
                        .study-mode-tab:active {
                            transform: none;
                        }
                    }
                    @media print {
                        :global(header),
                        :global(nav),
                        :global(footer),
                        .study-mode-tabs,
                        .study-filter-group,
                        .study-session-bar,
                        .study-nav {
                            display: none !important;
                        }
                        .trivia-progress-page--study {
                            background: #ffffff !important;
                            color: #000000 !important;
                        }
                    }
                `}</style>
                <TriviaKeyboardShortcutsModal />
            </>
        </TriviaErrorBoundary>
    );
}
