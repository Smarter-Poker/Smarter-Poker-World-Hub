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
import TriviaCardText from '../../../src/components/trivia/TriviaCardText';
import TriviaKeyboardShortcutsModal from '../../../src/components/trivia/TriviaKeyboardShortcutsModal';
import TriviaConsole from '../../../src/components/trivia/console/TriviaConsole';
import ResponsiveModeArt from '../../../src/components/trivia/console/ResponsiveModeArt';
import useTriviaKeyboardControls from '../../../src/hooks/useTriviaKeyboardControls';
import { TRIVIA_STUDY_ART } from '../../../src/config/triviaStudyArt.mjs';
import {
    getTrainingSpotForCategory,
    TRAINING_SPOT_MAP,
} from '../../../src/lib/trivia/trainingSpotMap.mjs';
import {
    buildMissDrillQuestions,
    buildNightlyWarmupSprintDeck,
    buildWeakSpotSmartPracticeDeck,
    formatStudyDeckExport,
    getLeitnerBoxLabel,
    isItemMastered,
    loadStudyBookmarks,
    loadStudySrsState,
    partitionStudyDeck,
    recordStudyReview,
    resolveStudyQueryParams,
    saveStudyBookmarks,
    saveStudySrsState,
    toggleStudyBookmark,
} from '../../../src/lib/trivia/studySpacedRepetition.mjs';
import {
    countDueSpacedReviews,
    getQuestionBoxMeta,
    readSpacedRepetitionMap,
    recordSpacedReviewOutcome,
    sortStudyItemsBySpacedDue,
} from '../../../src/lib/trivia/spacedRepetition.mjs';
import { buildSpoilerFreeSpotShareText } from '../../../src/lib/trivia/referralAttribution.mjs';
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
const REVENGE_QUEUE_STORAGE_KEY = 'sp.trivia.revenge-queue.v1';
const REVENGE_REVIEW_INTERVAL_MS = 3 * 24 * 60 * 60 * 1000;
const REVENGE_MASTERY_TARGET = 2;

const STUDY_MODE_TABS = [
    { id: 'revenge_queue', label: 'Revenge Queue' },
    { id: 'due_today', label: 'Due Today' },
    { id: 'weakest_category', label: 'Weakest Category' },
    { id: 'bookmarked', label: 'Bookmarked' },
    { id: 'all', label: 'All Misses' },
    { id: 'mastered', label: 'Mastered' },
];

function normalizeRevengeEntry(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const rawConsecutive = Number(raw.consecutiveCorrect);
    const consecutiveCorrect = Number.isInteger(rawConsecutive) && rawConsecutive >= 0
        ? Math.min(REVENGE_MASTERY_TARGET, rawConsecutive)
        : 0;
    const lastReviewedAt = Number.isFinite(Number(raw.lastReviewedAt)) && Number(raw.lastReviewedAt) > 0
        ? Number(raw.lastReviewedAt)
        : 0;
    return {
        consecutiveCorrect,
        lastReviewedAt,
        mastered: consecutiveCorrect >= REVENGE_MASTERY_TARGET,
    };
}

function sanitizeRevengeMap(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out = {};
    for (const [qid, entry] of Object.entries(raw)) {
        if (typeof qid !== 'string' || !qid.trim()) continue;
        const clean = normalizeRevengeEntry(entry);
        if (clean) out[qid] = clean;
    }
    return out;
}

function loadRevengeQueueState(uid) {
    if (!uid || typeof window === 'undefined') return {};
    try {
        const raw = window.localStorage.getItem(REVENGE_QUEUE_STORAGE_KEY);
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
        return sanitizeRevengeMap(parsed[uid]);
    } catch (_err) {
        return {};
    }
}

function saveRevengeQueueState(uid, nextMap) {
    if (!uid || typeof window === 'undefined') return false;
    try {
        const raw = window.localStorage.getItem(REVENGE_QUEUE_STORAGE_KEY);
        const existing = raw ? JSON.parse(raw) : {};
        const root = existing && typeof existing === 'object' && !Array.isArray(existing) ? existing : {};
        root[uid] = sanitizeRevengeMap(nextMap);
        window.localStorage.setItem(REVENGE_QUEUE_STORAGE_KEY, JSON.stringify(root));
        return true;
    } catch (_err) {
        return false;
    }
}

function recordRevengeReview(prevState, questionId, isCorrect, nowMs = Date.now()) {
    const safe = sanitizeRevengeMap(prevState);
    const qid = typeof questionId === 'string' ? questionId.trim() : '';
    if (!qid) return safe;
    const prev = safe[qid] || { consecutiveCorrect: 0, lastReviewedAt: 0, mastered: false };
    const nextConsecutive = isCorrect
        ? Math.min(REVENGE_MASTERY_TARGET, prev.consecutiveCorrect + 1)
        : 0;
    return {
        ...safe,
        [qid]: {
            consecutiveCorrect: nextConsecutive,
            lastReviewedAt: Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now(),
            mastered: nextConsecutive >= REVENGE_MASTERY_TARGET,
        },
    };
}

function isRevengeGraduated(entry) {
    return Boolean(entry && entry.consecutiveCorrect >= REVENGE_MASTERY_TARGET);
}

function isRevengeDueNow(entry, nowMs = Date.now()) {
    if (isRevengeGraduated(entry)) return false;
    if (!entry || !entry.lastReviewedAt) return true;
    return (nowMs - entry.lastReviewedAt) >= REVENGE_REVIEW_INTERVAL_MS;
}

function getRevengeStatusLabel(entry) {
    const count = Math.min(REVENGE_MASTERY_TARGET, Math.max(0, Number(entry?.consecutiveCorrect) || 0));
    if (count >= REVENGE_MASTERY_TARGET) return '2/2 Mastered';
    return `${count}/2`;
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
    const [masteredIds, setMasteredIds] = useState([]);
    const [srsState, setSrsState] = useState({});
    const [spacedMap, setSpacedMap] = useState({});
    const [dueNowOnly, setDueNowOnly] = useState(false);
    const [revengeState, setRevengeState] = useState({});
    const [bookmarkedItems, setBookmarkedItems] = useState([]);
    const [categoryMastery, setCategoryMastery] = useState([]);
    const [hideMastered, setHideMastered] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [reloadKey, setReloadKey] = useState(0);

    // Zero-reward local practice drill state (never calls session-start or session-submit)
    const [drillActive, setDrillActive] = useState(false);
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
        if (studyQuery.queue === 'revenge') {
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
            if (studyQuery.queue !== 'revenge' && !studyQuery.tab) {
                setStudyMode('all');
            }
            setCurrentIndex(0);
            setIsFlipped(false);
        }
    }, [router.isReady, studyQuery.category, studyQuery.queue, studyQuery.tab]);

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
            setMasteredIds([]);
            setCategoryCounts({});
            setCategoryMastery([]);
            setTotalMissed(0);
            setSrsState({});
            setSpacedMap({});
            setDueNowOnly(false);
            setRevengeState({});
            setBookmarkedItems([]);
            setDrillActive(false);
            setDrillQuestions([]);
            setDrillIndex(0);
            setDrillSelectedOption(null);
            setDrillResults([]);
            setDrillCompleted(false);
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
                setMasteredIds([]);
                setCategoryMastery([]);
                setDrillActive(false);
                setDrillQuestions([]);
                setDrillIndex(0);
                setDrillSelectedOption(null);
                setDrillResults([]);
                setDrillCompleted(false);
                autoDrillAppliedKeyRef.current = '';
            }
            return resolved.id;
        });
        setSrsState(loadStudySrsState(resolved.id));
        setSpacedMap(readSpacedRepetitionMap(resolved.id));
        setRevengeState(loadRevengeQueueState(resolved.id));
        setBookmarkedItems(loadStudyBookmarks(resolved.id));
        loadDeck(categoryFilter, cancelled);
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

    const applySrsReview = useCallback((questionId, gotIt) => {
        const now = Date.now();
        setSrsState((prev) => {
            const next = recordStudyReview(prev, questionId, gotIt, now);
            if (userId) {
                saveStudySrsState(userId, next);
            }
            return next;
        });
        if (userId) {
            const nextSpaced = recordSpacedReviewOutcome(userId, questionId, gotIt, now);
            setSpacedMap(nextSpaced);
        }
        setRevengeState((prev) => {
            const next = recordRevengeReview(prev, questionId, gotIt, now);
            if (userId) {
                saveRevengeQueueState(userId, next);
            }
            return next;
        });
    }, [userId]);

    const deckPartition = useMemo(
        () => partitionStudyDeck(items, srsState),
        [items, srsState],
    );

    const revengeQueueItems = useMemo(() => {
        const now = Date.now();
        return items
            .filter((item) => !isRevengeGraduated(revengeState[item.questionId]))
            .slice()
            .sort((a, b) => {
                const entryA = revengeState[a.questionId];
                const entryB = revengeState[b.questionId];
                const dueA = isRevengeDueNow(entryA, now) ? 0 : 1;
                const dueB = isRevengeDueNow(entryB, now) ? 0 : 1;
                if (dueA !== dueB) return dueA - dueB;

                const streakA = Number(entryA?.consecutiveCorrect) || 0;
                const streakB = Number(entryB?.consecutiveCorrect) || 0;
                if (streakA !== streakB) return streakA - streakB;

                const tsA = Number(entryA?.lastReviewedAt) || 0;
                const tsB = Number(entryB?.lastReviewedAt) || 0;
                if (tsA !== tsB) return tsA - tsB;

                return (Number(b.missCount) || 1) - (Number(a.missCount) || 1);
            });
    }, [items, revengeState]);

    const revengeDueCount = useMemo(() => {
        const now = Date.now();
        return revengeQueueItems.filter((item) => isRevengeDueNow(revengeState[item.questionId], now)).length;
    }, [revengeQueueItems, revengeState]);

    const revengeGraduatedCount = useMemo(
        () => items.filter((item) => isRevengeGraduated(revengeState[item.questionId])).length,
        [items, revengeState],
    );

    const filteredBookmarks = useMemo(() => {
        if (categoryFilter === 'all') return bookmarkedItems;
        return bookmarkedItems.filter((item) => item.category === categoryFilter);
    }, [bookmarkedItems, categoryFilter]);

    const mergedMasteredItems = useMemo(() => {
        const seen = new Set(deckPartition.mastered.map((card) => card.questionId));
        const merged = [...deckPartition.mastered];
        for (const item of items) {
            if (!seen.has(item.questionId) && isRevengeGraduated(revengeState[item.questionId])) {
                seen.add(item.questionId);
                merged.push(item);
            }
        }
        return merged;
    }, [deckPartition.mastered, items, revengeState]);

    const modeItems = useMemo(() => {
        if (studyMode === 'revenge_queue') return revengeQueueItems;
        if (studyMode === 'due_today') return deckPartition.dueToday;
        if (studyMode === 'weakest_category') return deckPartition.weakestCategoryItems;
        if (studyMode === 'bookmarked') return filteredBookmarks;
        if (studyMode === 'mastered') return mergedMasteredItems;
        return items;
    }, [deckPartition, filteredBookmarks, items, mergedMasteredItems, revengeQueueItems, studyMode]);

    const dueNowSpacedCount = useMemo(
        () => countDueSpacedReviews(items, spacedMap),
        [items, spacedMap],
    );

    const masteredSet = useMemo(() => new Set(masteredIds), [masteredIds]);
    const visibleItems = useMemo(() => {
        let filtered = modeItems;
        if (dueNowOnly && studyMode !== 'mastered') {
            filtered = filtered.filter((card) => getQuestionBoxMeta(spacedMap, card.questionId).isDue);
        }
        if (hideMastered && studyMode !== 'mastered') {
            filtered = filtered.filter((card) => (
                !masteredSet.has(card.questionId)
                && !isItemMastered(card, srsState)
                && !getQuestionBoxMeta(spacedMap, card.questionId).isMastered
                && !isRevengeGraduated(revengeState[card.questionId])
            ));
        }
        return sortStudyItemsBySpacedDue(filtered, spacedMap);
    }, [dueNowOnly, hideMastered, masteredSet, modeItems, revengeState, spacedMap, srsState, studyMode]);

    const safeIndex = visibleItems.length > 0 ? Math.min(currentIndex, visibleItems.length - 1) : 0;
    const activeCard = visibleItems[safeIndex] || null;
    const activeSpot = activeCard
        ? (activeCard.trainingSpot || getTrainingSpotForCategory(activeCard.category))
        : null;
    const activeRevengeEntry = activeCard ? revengeState[activeCard.questionId] : null;
    const activeRevengeLabel = getRevengeStatusLabel(activeRevengeEntry);
    const activeSpacedMeta = activeCard
        ? getQuestionBoxMeta(spacedMap, activeCard.questionId)
        : null;
    const isCardMastered = activeCard
        ? (isRevengeGraduated(activeRevengeEntry) || isItemMastered(activeCard, srsState) || Boolean(activeSpacedMeta?.isMastered))
        : false;
    const activeBoxLabel = activeCard
        ? (activeSpacedMeta?.statusLabel || getLeitnerBoxLabel(srsState[activeCard.questionId]))
        : 'Box 1 · Due Now';

    const sessionMasteredInDeck = useMemo(
        () => items.filter((card) => (
            masteredSet.has(card.questionId)
            || isItemMastered(card, srsState)
            || isRevengeGraduated(revengeState[card.questionId])
        )).length,
        [items, masteredSet, revengeState, srsState],
    );

    const drillCandidates = useMemo(() => {
        if (studyMode === 'bookmarked' && filteredBookmarks.length > 0) {
            return buildMissDrillQuestions(filteredBookmarks, srsState, DRILL_QUESTION_LIMIT);
        }
        if (studyMode === 'revenge_queue' && revengeQueueItems.length > 0) {
            return revengeQueueItems.slice(0, DRILL_QUESTION_LIMIT);
        }
        return buildMissDrillQuestions(items.length > 0 ? items : filteredBookmarks, srsState, DRILL_QUESTION_LIMIT);
    }, [filteredBookmarks, items, revengeQueueItems, srsState, studyMode]);

    const smartPracticeDeck = useMemo(
        () => buildWeakSpotSmartPracticeDeck(
            items.length > 0 ? items : filteredBookmarks,
            categoryMastery,
            srsState,
            DRILL_QUESTION_LIMIT,
        ),
        [categoryMastery, filteredBookmarks, items, srsState],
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
        setCurrentIndex(0);
        setIsFlipped(false);
    };

    const handleToggleGotIt = () => {
        if (!activeCard) return;
        const qid = activeCard.questionId;
        const nextGotIt = !isCardMastered;
        const currentRevengeStreak = Number(revengeState[qid]?.consecutiveCorrect) || 0;
        applySrsReview(qid, nextGotIt);
        const willGraduate = nextGotIt && (currentRevengeStreak + 1 >= REVENGE_MASTERY_TARGET);
        setMasteredIds((prev) => (
            willGraduate
                ? (prev.includes(qid) ? prev : [...prev, qid])
                : (!nextGotIt ? prev.filter((id) => id !== qid) : prev)
        ));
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
            ? buildMissDrillQuestions(filteredBookmarks, srsState, DRILL_QUESTION_LIMIT, Date.now())
            : studyMode === 'revenge_queue' && revengeQueueItems.length > 0
                ? revengeQueueItems.slice(0, DRILL_QUESTION_LIMIT)
                : buildMissDrillQuestions(items.length > 0 ? items : filteredBookmarks, srsState, DRILL_QUESTION_LIMIT, Date.now());
        if (selected.length === 0) return;
        setDrillQuestions(selected);
        setDrillIndex(0);
        setDrillSelectedOption(null);
        setDrillResults([]);
        setDrillCompleted(false);
        setDrillActive(true);
    }, [filteredBookmarks, items, revengeQueueItems, srsState, studyMode]);

    const handleStartSmartPractice = useCallback(() => {
        const { questions: selected } = buildWeakSpotSmartPracticeDeck(
            items.length > 0 ? items : filteredBookmarks,
            categoryMastery,
            srsState,
            DRILL_QUESTION_LIMIT,
            Date.now(),
        );
        if (selected.length === 0) return;
        setDrillQuestions(selected);
        setDrillIndex(0);
        setDrillSelectedOption(null);
        setDrillResults([]);
        setDrillCompleted(false);
        setDrillActive(true);
    }, [categoryMastery, filteredBookmarks, items, srsState]);

    const handleStartWarmupSprint = useCallback(() => {
        const selected = buildNightlyWarmupSprintDeck(
            items.length > 0 ? items : filteredBookmarks,
            srsState,
            5,
            Date.now(),
        );
        if (selected.length === 0) return;
        setDrillQuestions(selected);
        setDrillIndex(0);
        setDrillSelectedOption(null);
        setDrillResults([]);
        setDrillCompleted(false);
        setDrillActive(true);
    }, [filteredBookmarks, items, srsState]);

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
        const prevConsecutive = Number(revengeState[question.questionId]?.consecutiveCorrect) || 0;
        setDrillSelectedOption(optionIdx);
        applySrsReview(question.questionId, isCorrect);
        if (isCorrect && prevConsecutive + 1 >= REVENGE_MASTERY_TARGET) {
            setMasteredIds((prev) => (prev.includes(question.questionId) ? prev : [...prev, question.questionId]));
        } else if (!isCorrect) {
            setMasteredIds((prev) => prev.filter((id) => id !== question.questionId));
        }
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
        setBookmarkedItems((prev) => {
            const { items: next } = toggleStudyBookmark(prev, activeCard);
            saveStudyBookmarks(userId, next);
            return next;
        });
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
                                        <p>Every Missed Poker Trivia Question Enters Your Personal Spaced-Repetition Deck Organized Across Four Leitner Boxes.</p>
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
                                ) : isEmptyDeck ? (
                                    <section className="trivia-progress-empty">
                                        <p className="trivia-progress-empty-copy">
                                            {categoryFilter === 'all'
                                                ? 'No Missed Questions Recorded Yet. Play Any Trivia Mode To Build Your Personal Study Deck.'
                                                : 'No Missed Questions Found In This Category.'}
                                        </p>
                                        {categoryFilter !== 'all' ? (
                                            <button
                                                type="button"
                                                className="tc-word study-inline-btn"
                                                onClick={() => handleSelectCategory('all')}
                                            >
                                                Show All Categories
                                            </button>
                                        ) : null}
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
                                                        background: drillCompleted ? '#4ade80' : '#1981ec',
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
                                                        onClick={handleStartMissDrill}
                                                    >
                                                        Drill Again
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
                                                    <span
                                                        className={`study-badge ${isRevengeGraduated(revengeState[currentDrillCard.questionId]) ? 'study-badge--revenge-done' : 'study-badge--revenge'}`}
                                                        data-revenge-mastery="true"
                                                    >
                                                        {`Revenge ${getRevengeStatusLabel(revengeState[currentDrillCard.questionId])}`}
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
                                                    </section>
                                                ) : null}

                                                <div className="study-card__actions">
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
                                                    Revenge Queue Spaced Repetition
                                                </span>
                                                <span className="study-revenge-banner__meta">
                                                    {`Due For Review: ${formatTriviaDisplayNumber(revengeDueCount)} \u2022 Waiting: ${formatTriviaDisplayNumber(revengeQueueItems.length)} \u2022 Graduated (2/2 Mastered): ${formatTriviaDisplayNumber(revengeGraduatedCount)}`}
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
                                                        ? 'Every Hand In Your Revenge Queue Has Graduated At 2/2 Mastered. Switch Tabs To Review All Misses.'
                                                        : studyMode === 'bookmarked'
                                                            ? 'No Bookmarked Spots Saved Yet. Tap Save To Study Deck On Any Reviewed Question To Pin It Here.'
                                                            : studyMode === 'due_today'
                                                                ? 'All Due Cards Are Caught Up For Today. Switch To All Misses Or Mastered To Review More.'
                                                                : studyMode === 'mastered'
                                                                    ? 'No Cards Have Reached Leitner Box 4 Mastered Yet.'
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
                                                    <span
                                                        className={`study-badge ${isRevengeGraduated(activeRevengeEntry) ? 'study-badge--revenge-done' : 'study-badge--revenge'}`}
                                                        data-revenge-mastery="true"
                                                    >
                                                        {`Revenge ${activeRevengeLabel}`}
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
                                                    </section>
                                                ) : null}

                                                <div className="study-card__actions">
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
                                                            ? '2/2 Mastered (Reset)'
                                                            : (Number(activeRevengeEntry?.consecutiveCorrect) || 0) === 1
                                                                ? 'Mark Got It (2/2 Graduate)'
                                                                : 'Mark Got It (1/2)'}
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
                        border-image: url('/images/smarterdesign/chrome-readout.webp') 16 / 4px stretch;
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
                        border-image: url('/images/smarterdesign/chrome-row.webp') 13 / 3px stretch;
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
                        border-image: url('/images/smarterdesign/chrome-active.webp') 11 / 3px stretch;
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
                        border-image: url('/images/smarterdesign/chrome-stat.webp') 16 / 4px stretch;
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
                        border-image: url('/images/smarterdesign/chrome-readout.webp') 16 / 4px stretch;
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
                        border-image: url('/images/smarterdesign/chrome-row.webp') 13 / 3px stretch;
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
                        border: 2px solid #4ade80;
                        background: rgba(34, 197, 94, 0.22);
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
                        border-image: url('/images/smarterdesign/chrome-stat.webp') 16 / 4px stretch;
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
                        background: rgba(74, 222, 128, 0.2);
                        border: 1px solid #4ade80;
                        color: #c8ffd2;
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
                        background: rgba(74, 222, 128, 0.16);
                        border: 1px solid #4ade80;
                        color: #4ade80;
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
                        background: rgba(34, 197, 94, 0.2);
                        border-color: #4ade80;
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
                        color: #4ade80;
                    }
                    .study-option__tag--wrong {
                        color: #ff5b6e;
                    }
                    .study-explanation {
                        padding: 12px 14px;
                        border: 1px solid #4ade80;
                        background: rgba(34, 197, 94, 0.14);
                    }
                    .study-explanation__heading {
                        margin: 0 0 6px 0;
                        font-size: 13px;
                        font-weight: 800;
                        color: #4ade80;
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
                        border-image: url('/images/smarterdesign/chrome-row.webp') 13 / 3px stretch;
                        background: var(--sd-control, #0e2236);
                        color: #f2f7ff;
                        touch-action: manipulation;
                    }
                    .study-btn--drill-cta {
                        border-image: url('/images/smarterdesign/chrome-active.webp') 11 / 3px stretch;
                        background: var(--sd-cobalt, #0c4ea9);
                        color: #f2f7ff;
                    }
                    .study-btn--drill-cta:disabled {
                        opacity: 0.55;
                        cursor: not-allowed;
                    }
                    .study-btn--flip {
                        border-image: url('/images/smarterdesign/chrome-active.webp') 11 / 3px stretch;
                        background: var(--sd-cobalt, #0c4ea9);
                        color: #f2f7ff;
                    }
                    .study-btn--gotit {
                        border-image: none;
                        border: 2px solid #4ade80;
                        background: #0a1829;
                        color: #4ade80;
                    }
                    .study-btn--mastered {
                        border-image: none;
                        border: 2px solid #4ade80;
                        background: rgba(34, 197, 94, 0.24);
                        color: #f2f7ff;
                    }
                    .study-btn--train {
                        border-image: url('/images/smarterdesign/chrome-active.webp') 11 / 3px stretch;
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
                        border-image: url('/images/smarterdesign/chrome-row.webp') 13 / 3px stretch;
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
