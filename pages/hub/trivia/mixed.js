/**
 * MIXED MODE — Route: /hub/trivia/mixed
 * Rotating category trivia with per-category stats tracking
 * Cycles through: History → Rules → Pro → History → ...
 */

import QuestionShow, { useQuestionRace } from '../../../src/components/trivia/QuestionShow';
import dynamic from 'next/dynamic';
import SEOHead from '../../../src/components/seo/SEOHead';
const VipUpgradePrompt = dynamic(
    () => import('../../../src/components/vip/VipKit').then((m) => m.VipUpgradePrompt),
    { ssr: false },
);
import { useRouter } from 'next/router';
import { useState, useEffect, useRef } from 'react';
import { supabase } from '../../../src/lib/supabase';
import { getAccessToken, getAuthUser, getSessionToken } from '../../../src/lib/authUtils';
import { useAvatar } from '../../../src/contexts/AvatarContext';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import TriviaConsole from '../../../src/components/trivia/console/TriviaConsole';
import TriviaHelpButton from '../../../src/components/trivia/TriviaHelpButton';
import ResponsiveModeArt from '../../../src/components/trivia/console/ResponsiveModeArt';
import { TRIVIA_INTRO_ART_MIXED } from '../../../src/config/triviaIntroArt.mjs';
import { toTitleCase } from '../../../src/lib/trivia/titleCase';
import { formatTriviaDisplayNumber } from '../../../src/lib/trivia/formatTriviaDisplayNumber';
import DiamondEngine from '../../../src/services/DiamondEngine';
import TriviaErrorBoundary from '../../../src/components/trivia/TriviaErrorBoundary';
import TriviaAnswerOption from '../../../src/components/trivia/TriviaAnswerOption';
import TriviaCardText from '../../../src/components/trivia/TriviaCardText';
import { preloadTriviaDeckAhead } from '../../../src/lib/trivia/preloadTriviaCards';
import { getAdaptiveDifficultyTier } from '../../../src/lib/trivia/adaptiveDifficulty.mjs';
import TriviaQuestionProgress from '../../../src/components/trivia/TriviaQuestionProgress';
import useTriviaKeyboardControls from '../../../src/hooks/useTriviaKeyboardControls';
import useTriviaSessionShell from '../../../src/hooks/useTriviaSessionShell';
import useTriviaQuestion from '../../../src/hooks/useTriviaQuestion';
import useTriviaTimer from '../../../src/hooks/useTriviaTimer';
import useServerGradedRun from '../../../src/hooks/useServerGradedRun';
import {
    isTriviaAutoAdvanceEnabled,
    isTriviaScreenShakeEnabled,
    notifyTriviaPreferenceRuntime,
    TRIVIA_PREFERENCES_EVENT,
    TRIVIA_RUNTIME_SETTINGS_KEY,
} from '../../../src/hooks/useTriviaPreferenceRuntime';
import { recordWrongAnswerIntoSpacedRepetition } from '../../../src/lib/trivia/spacedRepetition.mjs';
import { isValidTriviaUuid } from '../../../src/lib/trivia/socialGrowthHelpers.mjs';
import { busEmit } from '../../../src/engine/EventBus';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import { shareResult } from '../../../src/lib/trivia/shareResult';
import { getDailyDiamondsEarned } from '../../../src/lib/trivia/diamondCap';
import { calculateDiamonds, DAILY_DIAMOND_CAPS } from '../../../src/lib/trivia/triviaEngine';
import * as triviaAudio from '../../../src/lib/trivia/triviaAudio';
import { triggerTriviaHaptic } from '../../../src/lib/trivia/triviaHaptics';
import ReportQuestionButton from '../../../src/components/trivia/ReportQuestionButton';
import TriviaNetworkBanner from '../../../src/components/trivia/TriviaNetworkBanner';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import { HubPageSummarySchema } from '../../../src/components/seo/HubPageSummary';
import { readOwnProfile } from '../../../src/lib/ownProfile';
import { createAccountOperationScope, isStaleAccountOperation } from '../../../src/lib/trivia/accountOperationScope.mjs';
const Phase9SettlementReceipt = dynamic(
    () => import('../../../src/components/trivia/phase9/Phase9SettlementReceipt'),
    { ssr: false },
);
const Phase9RunReview = dynamic(
    () => import('../../../src/components/trivia/phase9/Phase9RunReview'),
    { ssr: false },
);
const TriviaKeyboardShortcutsModal = dynamic(
    () => import('../../../src/components/trivia/TriviaKeyboardShortcutsModal'),
    { ssr: false },
);
import { orderDealerChoiceQuestions, projectPhase9Recovery } from '../../../src/components/trivia/phase9/phase9RunModel.mjs';
import usePhase9ReducedMotion from '../../../src/components/trivia/phase9/usePhase9ReducedMotion';
import { startErrorMessage } from '../../../src/lib/trivia/noRepeatPolicy.mjs';

const GAME_ENTRY_COST = 10; // restored with server-graded adoption - rewards pay via award_trivia_run now
// Cap comes from triviaEngine so the lobby and the payout can never disagree.
// The local literal was 10 — below a single 10-diamond entry fee, which made
// the mode net-negative by construction.
const DAILY_DIAMOND_CAP = Number.isFinite(DAILY_DIAMOND_CAPS.mixed) ? DAILY_DIAMOND_CAPS.mixed : 40;

const CATEGORIES = [
    { id: 'poker_history', name: 'History', dbCategories: ['poker_history', 'famous_hands', 'player_profiles', 'tournament_facts'] },
    { id: 'rule_knowledge', name: 'Rules', dbCategories: ['rule_knowledge'] },
    { id: 'gto_theory', name: 'Pro', dbCategories: ['gto_theory'] },
    // NEW STRATEGY CATEGORIES
    { id: 'mtt_situations', name: 'MTT', dbCategories: ['mtt_situations'] },
    { id: 'cash_game_situations', name: 'Cash', dbCategories: ['cash_game_situations'] },
    { id: 'icm_chip_ev', name: 'ICM', dbCategories: ['icm_chip_ev'] },
    { id: 'gto_scenarios', name: 'GTO', dbCategories: ['gto_scenarios'] }
];

// Server-dealt sessions draw across the mode's categories - the old exact
// 3-per-category client-side deal is necessarily gone.
const QUESTIONS_PER_SESSION = 21;

// The server labels questions with db-level category names; map each one back
// to the page's seven display groups so the per-category stat panels keep
// working.
function displayCategoryFor(dbCategory) {
    const cat = CATEGORIES.find(c => c.dbCategories.includes(dbCategory));
    return cat ? cat.id : 'poker_history';
}

function prepareDealerChoiceQuestions(questions) {
    const tagged = (Array.isArray(questions) ? questions : []).map(question => ({
        ...question,
        displayCategory: displayCategoryFor(question?.category),
    }));
    return orderDealerChoiceQuestions(tagged, CATEGORIES.map(category => category.id));
}

function emptyCategoryStats() {
    return Object.fromEntries(CATEGORIES.map(category => [category.id, { answered: 0, correct: 0 }]));
}

export default function MixedModePage() {
    useTrainingBus('trivia-mixed');
    const router = useRouter();
    const { user: avatarUser, loading: authLoading } = useAvatar();
    const [userId, setUserId] = useState(null);
    const accountOperationScopeRef = useRef(null);
    if (!accountOperationScopeRef.current) {
        accountOperationScopeRef.current = createAccountOperationScope();
    }
    const resolvedAccountId = authLoading
        ? userId
        : (avatarUser?.id || getAuthUser()?.id || null);
    if (!authLoading) accountOperationScopeRef.current.transition(resolvedAccountId);
    const [userDiamonds, setUserDiamonds] = useState(0);
    const [isVip, setIsVip] = useState(false);
    const [showOutOfDiamonds, setShowOutOfDiamonds] = useState(false);

    const [gameState, setGameState] = useState('loading'); // loading, ready, playing, results
    const [questions, setQuestions] = useState([]);
    const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
    // Server-authoritative run: /api/trivia/session-start deals (and permutes)
    // the questions, session-answer grades each tap, session-submit caps and
    // pays - the client never receives an answer key.
    const serverRun = useServerGradedRun('mixed', {
        accountId: resolvedAccountId,
        accessTokenProvider: getAccessToken,
    });
    // Current question's server verdict (wasCorrect / correctDisplayIndex /
    // explanation); null until session-answer resolves, cleared on advance.
    const [verdict, setVerdict] = useState(null);
    // Locks taps from the moment of the tap until the question advances, so a
    // slow session-answer round-trip cannot accept a second answer.
    const answerLockRef = useRef(false);

    // TRAIN-WIRE-TRIVIA-HOOK-1 - shared trivia answer-state plumbing.
    // Taps route through gradeAnswer() below instead of trivia.selectAnswer:
    // the hook's local grading needs a client-side answer key this page no
    // longer receives, so the reveal is driven through the hook's setters
    // once the server verdict arrives.
    const trivia = useTriviaQuestion(questions[currentQuestionIndex]);
    const { selectedAnswer, showResult } = trivia;
    const [settings, setSettings] = useState({ timerEnabled: true, autoAdvanceOnCorrect: false });
    const settingsRef = useRef(settings);
    settingsRef.current = settings;

    // TRAIN-WIRE-TRIVIA-TIMER-2 - first shared shot-clock hook adopter
    const race = useQuestionRace({
        mode: 'mixed', question: questions[currentQuestionIndex],
        active: gameState === 'playing' && !authLoading, external: true,
        locked: trivia.showResult || trivia.selectedAnswer !== null,
    });
    const timer = useTriviaTimer({
        initialTime: race.seconds,
        hold: race.reading,
        showResult: trivia.showResult || settings.timerEnabled === false,
        gameState: settings.timerEnabled === false ? 'paused' : gameState,
        onTimeout: handleTimeout,
    });

    const resetShotClock = () => {
        if (settingsRef.current?.timerEnabled === false) {
            timer.setIsTimerRunning(false);
            return;
        }
        timer.resetTimer();
    };

    // Per-category stats for current session
    const [categoryStats, setCategoryStats] = useState(emptyCategoryStats);

    // Cumulative mastery from database
    const [categoryMastery, setCategoryMastery] = useState({});

    const [totalCorrect, setTotalCorrect] = useState(0);
    const [streak, setStreak] = useState(0);
    const [muted, setMuted] = useState(false);
    const [diamondsEarned, setDiamondsEarned] = useState(0);
    const [capReached, setCapReached] = useState(false);
    const [earnedTodayCap, setEarnedTodayCap] = useState(0); // diamonds earned today (for cap display)
    const [loadError, setLoadError] = useState(null);
    const [answerError, setAnswerError] = useState(null);
    const [settlementResult, setSettlementResult] = useState(null);
    const [accessToken, setAccessToken] = useState(null); // for ReportQuestionButton
    const answersRef = useRef([]); // per index: { questionId, displayIndex, wasCorrect } from the server verdict

    const isStartingRef = useRef(false); // Prevent double-click race
    const initRequestRef = useRef(0); // Retires stale account reads after an auth boundary
    const accountIdentityRef = useRef(null);
    const gameStateRef = useRef(gameState);
    gameStateRef.current = gameState;
    const startOperationRef = useRef(null);
    const forceNewStartRef = useRef(false);
    const answerOperationRef = useRef(null);
    const pendingAnswerRef = useRef(null);
    const advanceTimeoutRef = useRef(null);
    const shareStatusTimeoutRef = useRef(null);
    const [shareStatus, setShareStatus] = useState('');
    const streakRef = useRef(0);
    const lastHeartbeatTickRef = useRef(null);
    const reduceMotion = usePhase9ReducedMotion();

    useEffect(() => {
        if (typeof window === 'undefined') return undefined;
        const syncPrefs = (event) => {
            if (event?.type === 'storage' && event.key && event.key !== TRIVIA_RUNTIME_SETTINGS_KEY) return;
            try {
                const raw = event?.detail || JSON.parse(localStorage.getItem(TRIVIA_RUNTIME_SETTINGS_KEY) || '{}');
                if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
                    setSettings({
                        timerEnabled: raw.timerEnabled !== false,
                        autoAdvanceOnCorrect: raw.autoAdvanceOnCorrect === true,
                    });
                }
            } catch {
                // Keep defaults when storage is unreadable.
            }
        };
        syncPrefs();
        window.addEventListener('storage', syncPrefs);
        window.addEventListener(TRIVIA_PREFERENCES_EVENT, syncPrefs);
        return () => {
            window.removeEventListener('storage', syncPrefs);
            window.removeEventListener(TRIVIA_PREFERENCES_EVENT, syncPrefs);
        };
    }, []);

    useEffect(() => () => {
        if (advanceTimeoutRef.current) {
            clearTimeout(advanceTimeoutRef.current);
            advanceTimeoutRef.current = null;
        }
        if (shareStatusTimeoutRef.current) {
            clearTimeout(shareStatusTimeoutRef.current);
            shareStatusTimeoutRef.current = null;
        }
    }, []);

    useEffect(() => {
        setMuted(triviaAudio.isMuted());
        return triviaAudio.onMuteChange(setMuted);
    }, []);

    useEffect(() => {
        if (settings.timerEnabled === false) {
            timer.setIsTimerRunning(false);
            lastHeartbeatTickRef.current = null;
        }
    }, [settings.timerEnabled, timer.setIsTimerRunning]);

    useEffect(() => {
        if (settings.timerEnabled === false || gameState !== 'playing' || !timer.isTimerRunning || showResult || timer.timeLeft <= 0) {
            lastHeartbeatTickRef.current = null;
            return;
        }
        if (timer.timeLeft <= 5 && lastHeartbeatTickRef.current !== timer.timeLeft) {
            lastHeartbeatTickRef.current = timer.timeLeft;
            triviaAudio.clockHeartbeatTick(timer.timeLeft);
        }
    }, [settings.timerEnabled, gameState, timer.isTimerRunning, showResult, timer.timeLeft]);

    useEffect(() => {
        // Wait for AvatarContext to resolve — with an empty dep array this
        // effect used to run once while authLoading was still true and never
        // again, leaving the page stuck on the skeleton forever after a hard
        // load. Deps below re-fire it when auth resolves.
        if (authLoading) return;
        const resolvedUser = avatarUser || getAuthUser();
        const nextAccountId = resolvedUser?.id || null;
        const identityChanged = accountIdentityRef.current !== nextAccountId;
        accountIdentityRef.current = nextAccountId;
        const operationScope = accountOperationScopeRef.current.transition(nextAccountId);
        const request = ++initRequestRef.current;
        let cancelled = false;
        const isCurrent = () => !cancelled
            && initRequestRef.current === request
            && accountOperationScopeRef.current.isCurrent(operationScope);
        if (identityChanged) {
            if (advanceTimeoutRef.current) {
                clearTimeout(advanceTimeoutRef.current);
                advanceTimeoutRef.current = null;
            }
            startOperationRef.current = null;
            forceNewStartRef.current = false;
            answerOperationRef.current = null;
            isStartingRef.current = false;
            answerLockRef.current = false;
            savePhaseRef.current = 0;
            serverResultRef.current = null;
            answersRef.current = [];
            streakRef.current = 0;
            setStreak(0);
            setQuestions([]);
            setCurrentQuestionIndex(0);
            setVerdict(null);
            setUserDiamonds(0);
            setIsVip(false);
            setAccessToken(null);
            setCategoryMastery({});
            setEarnedTodayCap(0);
            setSaveErrorPayload(null);
            setLoadError(null);
            setAnswerError(null);
            setSettlementResult(null);
            setCategoryStats(emptyCategoryStats());
            setTotalCorrect(0);
            setDiamondsEarned(0);
            setCapReached(false);
            setGameState('loading');
        }
        async function initialize() {
            const user = resolvedUser;
            if (!user) {
                if (!isCurrent()) return;
                // Never leave the last account attached to recovery custody
                // while the authenticated context is signed out.
                setUserId(null);
                setAccessToken(null);
                setIsVip(false);
                setUserDiamonds(0);
                setGameState('ready');
                return;
            }

            setUserId(user.id);

            // Session token for the report-question API.
            // getSessionToken() (from authUtils) reads from localStorage and
            // avoids the async auth-lock held by the Supabase session API.
            setAccessToken(getSessionToken() || null);

            // Check VIP status
            await DiamondEngine.init(user.id);
            const vipStatus = await DiamondEngine.isVIP();
            if (!isCurrent()) return;
            setIsVip(vipStatus);

            // Load user diamonds
            const { data: profile } = await readOwnProfile(supabase, 'diamonds', { expectId: user.id });
            if (!isCurrent()) return;

            if (profile) {
                setUserDiamonds(profile.diamonds || 0);
            }

            // Load category mastery
            const { data: mastery } = await supabase
                .from('trivia_category_mastery')
                .select('*')
                .eq('user_id', user.id)
                .limit(50) // category mastery
            if (!isCurrent()) return;

            if (mastery) {
                const masteryMap = {};
                mastery.forEach(m => {
                    masteryMap[m.category] = m;
                });
                setCategoryMastery(masteryMap);
            }

            // Diamonds already earned today in mixed mode (cap awareness UI)
            try {
                const earnedToday = await getDailyDiamondsEarned(supabase, user.id, 'mixed');
                if (!isCurrent()) return;
                setEarnedTodayCap(earnedToday);
            } catch (e) { console.warn('[Mixed] Cap fetch failed:', e); }

            // Questions are dealt by the server when a game starts - nothing
            // to preload here. Never kick an active or settled run back to ready
            // when a same-identity auth refresh completes in the background.
            if (!isCurrent()) return;
            if (identityChanged || gameStateRef.current === 'loading') {
                setGameState('ready');
            }
        }

        initialize();
        return () => { cancelled = true; };
    }, [authLoading, avatarUser?.id]);

    // Realtime: Refresh diamond balance when scores change
    useEffect(() => {
        if (!userId) return;
        const _ch = supabase
            .channel(`trivia-mixed:${userId}`)
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'trivia_scores', filter: `user_id=eq.${userId}` }, async () => {
                const operationScope = accountOperationScopeRef.current.capture();
                if (operationScope.identity !== userId) return;
                try {
                    const { data: profile } = await readOwnProfile(supabase, 'diamonds', { expectId: userId });
                    if (!accountOperationScopeRef.current.isCurrent(operationScope)) return;
                    if (profile) setUserDiamonds(profile.diamonds || 0);
                } catch (e) {
                    console.warn('[Mixed] Realtime refresh failed:', e);
                }
            })
            .subscribe();
        return () => { supabase.removeChannel(_ch); };
    }, [userId]);

    // Per-answer server grading. Lock the tap immediately, record it with
    // /api/trivia/session-answer (the first answer per question is BINDING
    // server-side), then reveal from the verdict. A failed call unlocks so the
    // player can re-tap - the endpoint is idempotent per question, so a retry
    // cannot double-record.
    async function gradeAnswer(displayIndex) {
        const operationScope = accountOperationScopeRef.current.capture();
        if (operationScope.identity !== (userId || null)) return;
        if (answerLockRef.current || trivia.showResult) return;
        const q = questions[currentQuestionIndex];
        if (!q || typeof q.id !== 'string') return;
        const pending = pendingAnswerRef.current;
        const lockedDisplayIndex = (pending && pending.questionId === q.id && Number.isInteger(pending.displayIndex))
            ? pending.displayIndex
            : displayIndex;
        const answerOperation = { operationScope, questionId: q.id };
        answerLockRef.current = true;
        answerOperationRef.current = answerOperation;
        timer.setIsTimerRunning(false);
        setAnswerError(null);
        trivia.setSelectedAnswer(lockedDisplayIndex); // instant visual lock on the tap
        if (lockedDisplayIndex >= 0) {
            pendingAnswerRef.current = { questionId: q.id, displayIndex: lockedDisplayIndex };
            triviaAudio.finalAnswerLock();
            triggerTriviaHaptic('lock');
        }
        try {
            const v = await serverRun.answer({ questionId: q.id, displayIndex: lockedDisplayIndex });
            if (!accountOperationScopeRef.current.isCurrent(operationScope)) return;
            pendingAnswerRef.current = null;
            const authoritativeIndex = Number.isInteger(v?.storedDisplayIndex) ? v.storedDisplayIndex : lockedDisplayIndex;
            trivia.setSelectedAnswer(authoritativeIndex);
            applyVerdict(q, authoritativeIndex, v, operationScope);
        } catch (e) {
            console.warn('[Mixed] Answer grading failed:', e?.message || e);
            if (!accountOperationScopeRef.current.isCurrent(operationScope)
                || isStaleAccountOperation(e)) return;
            if (lockedDisplayIndex < 0) {
                pendingAnswerRef.current = null;
                // Timeout skip that could not reach the server: no re-tap is
                // possible, so record it locally (session-submit still grades
                // it server-side) and advance without a reveal.
                recordAnswer(q, -1, false);
                advanceOrFinish(operationScope);
            } else {
                // Keep pendingAnswerRef locked to the originally tapped option so retries stay binding.
                trivia.setSelectedAnswer(null);
                answerLockRef.current = false;
                if (settingsRef.current?.timerEnabled !== false && timer.timeLeft > 0) timer.setIsTimerRunning(true);
                setAnswerError('Could Not Submit That Answer. Tap Again To Retry Your Locked Choice.');
            }
        } finally {
            if (answerOperationRef.current === answerOperation) answerOperationRef.current = null;
        }
    }

    // Side effects that used to key off the client-computed isCorrect now key
    // off the server verdict.
    function applyVerdict(q, displayIndex, v, operationScope) {
        timer.setIsTimerRunning(false);
        setVerdict(v);
        trivia.setShowResult(true);
        recordAnswer(q, displayIndex, v?.wasCorrect === true, v);
        if (v?.wasCorrect === true && (settings.autoAdvanceOnCorrect === true || isTriviaAutoAdvanceEnabled())) {
            advanceOrFinish(operationScope);
        }
    }

    function recordAnswer(q, displayIndex, wasCorrect, verdictObj = null) {
        const category = q.displayCategory || 'poker_history';
        setCategoryStats(prev => ({
            ...prev,
            [category]: {
                answered: (prev[category]?.answered || 0) + 1,
                correct: (prev[category]?.correct || 0) + (wasCorrect ? 1 : 0)
            }
        }));
        answersRef.current[currentQuestionIndex] = { questionId: q.id, displayIndex, wasCorrect };
        if (wasCorrect) {
            streakRef.current += 1;
            setStreak(streakRef.current);
            setTotalCorrect(prev => prev + 1);
            setDiamondsEarned(prev => prev + 1);
            if (streakRef.current > 0 && streakRef.current % 5 === 0) {
                triviaAudio.milestoneFanfare();
                triggerTriviaHaptic('streak');
            } else {
                triviaAudio.dramaticRevealCorrect(streakRef.current);
                triggerTriviaHaptic(streakRef.current >= 3 ? 'streak' : 'correct');
            }
            busEmit.decisionCorrect(totalCorrect + 1);
        } else {
            streakRef.current = 0;
            setStreak(0);
            triviaAudio.dramaticRevealWrong();
            triggerTriviaHaptic('wrong');
            busEmit.decisionIncorrect(totalCorrect);
            if (isTriviaScreenShakeEnabled()) busEmit.screenShake('light');
            if (!verdictObj?.voided && userId && isValidTriviaUuid(q?.id)) {
                recordWrongAnswerIntoSpacedRepetition(userId, q.id, accessToken || getAccessToken());
            }
        }
    }

    function advanceNow(operationScope = accountOperationScopeRef.current.capture()) {
        if (advanceTimeoutRef.current) {
            clearTimeout(advanceTimeoutRef.current);
            advanceTimeoutRef.current = null;
        }
        if (!accountOperationScopeRef.current.isCurrent(operationScope)) return;
        if (currentQuestionIndex + 1 >= questions.length) {
            finishGame();
        } else {
            triviaAudio.questionSpotlightDeal();
            triggerTriviaHaptic('deal');
            pendingAnswerRef.current = null;
            setCurrentQuestionIndex(prev => prev + 1);
            setVerdict(null);
            trivia.reset();
            answerLockRef.current = false;
            resetShotClock();
        }
    }

    function advanceOrFinish(operationScope) {
        if (advanceTimeoutRef.current) clearTimeout(advanceTimeoutRef.current);
        advanceTimeoutRef.current = setTimeout(() => {
            advanceTimeoutRef.current = null;
            if (!accountOperationScopeRef.current.isCurrent(operationScope)) return;
            if (typeof document !== 'undefined' && document.querySelector('[role="dialog"][aria-modal="true"]')) {
                return;
            }
            if (currentQuestionIndex + 1 >= questions.length) {
                finishGame();
            } else {
                triviaAudio.questionSpotlightDeal();
                triggerTriviaHaptic('deal');
                pendingAnswerRef.current = null;
                setCurrentQuestionIndex(prev => prev + 1);
                setVerdict(null);
                trivia.reset();
                answerLockRef.current = false;
                resetShotClock();
            }
        }, 1200);
    }

    async function handleShareMixedResult() {
        const result = await shareResult({
            sessionId: serverResultRef.current?.sessionId,
            mode: 'Mixed',
            score: totalCorrect,
            total: questions.length,
            diamonds: diamondsEarned,
        });
        const statusText = result === 'copied'
            ? 'Result Copied To Clipboard.'
            : result === 'shared'
                ? 'Result Shared.'
                : 'Clipboard Access Was Unavailable.';
        setShareStatus(statusText);
        if (shareStatusTimeoutRef.current) clearTimeout(shareStatusTimeoutRef.current);
        shareStatusTimeoutRef.current = setTimeout(() => {
            shareStatusTimeoutRef.current = null;
            setShareStatus('');
        }, 3000);
    }

    async function resumeServerRun() {
        if (isStartingRef.current) return;
        if (!userId) {
            router.push('/auth/login?redirect=/hub/trivia/mixed');
            return;
        }
        const operationScope = accountOperationScopeRef.current.capture();
        if (operationScope.identity !== userId) return;
        const startOperation = { operationScope };
        isStartingRef.current = true;
        startOperationRef.current = startOperation;
        setLoadError(null);
        setGameState('loading');
        try {
            const resumed = await serverRun.resume({ count: QUESTIONS_PER_SESSION });
            if (!accountOperationScopeRef.current.isCurrent(operationScope)) return;
            if (resumed?.resumedSettlement && resumed.settlement) {
                const settled = resumed.settlement;
                serverResultRef.current = settled;
                setSettlementResult(settled);
                const settledCorrect = Math.max(0, Number(settled.correct) || 0);
                const settledTotal = Math.max(0, Number(settled.total) || QUESTIONS_PER_SESSION);
                const settledAward = Math.max(0, Number(settled.diamondsAwarded) || 0);
                setTotalCorrect(settledCorrect);
                setDiamondsEarned(settledAward);
                setCapReached(settledAward < calculateDiamonds('mixed', settledCorrect, settledTotal));
                setGameState('results');
                return;
            }

            const resumedQuestions = prepareDealerChoiceQuestions(resumed?.questions);
            if (resumedQuestions.length === 0) throw new Error('resume_questions_missing');
            const projection = projectPhase9Recovery(resumedQuestions);
            const restoredStats = emptyCategoryStats();
            const restoredAnswers = [];
            resumedQuestions.forEach((question, index) => {
                const answerState = projection.verdicts[index];
                if (!answerState) return;
                const category = question.displayCategory;
                restoredStats[category].answered += 1;
                if (answerState.wasCorrect === true) restoredStats[category].correct += 1;
                restoredAnswers[index] = {
                    questionId: question.id,
                    displayIndex: answerState.storedDisplayIndex,
                    wasCorrect: answerState.wasCorrect === true,
                };
            });

            setQuestions(resumedQuestions);
            answersRef.current = restoredAnswers;
            streakRef.current = 0;
            setStreak(0);
            setCategoryStats(restoredStats);
            setTotalCorrect(projection.correctCount);
            setDiamondsEarned(projection.correctCount);
            setCurrentQuestionIndex(Math.min(projection.questionIndex, Math.max(0, resumedQuestions.length - 1)));
            setVerdict(null);
            setAnswerError(null);
            setSettlementResult(null);
            answerLockRef.current = false;
            trivia.reset();
            resetShotClock();

            if (projection.complete) {
                await finishGame({ roster: resumedQuestions, recordedAnswers: restoredAnswers });
            } else {
                setGameState('playing');
            }
        } catch (error) {
            if (!accountOperationScopeRef.current.isCurrent(operationScope)
                || isStaleAccountOperation(error)) return;
            console.warn('[Mixed] Resume failed:', error?.message || error);
            setLoadError(startErrorMessage(error, 'Could Not Resume This Account-Scoped Run. Check Your Connection And Try Again.'));
            setGameState('error');
        } finally {
            if (startOperationRef.current === startOperation) {
                startOperationRef.current = null;
                isStartingRef.current = false;
            }
        }
    }

    async function startGame() {
        const forceNew = forceNewStartRef.current;
        forceNewStartRef.current = false;
        if (!userId) {
            setLoadError('Please Sign In To Play Mixed Trivia.');
            setGameState('error');
            return;
        }
        if (!forceNew && serverRun.hasRecoverableSession) return resumeServerRun();
        if (isStartingRef.current) return;
        const operationScope = accountOperationScopeRef.current.capture();
        if (operationScope.identity !== (userId || null)) return;
        const startOperation = { operationScope };
        isStartingRef.current = true;
        startOperationRef.current = startOperation;
        try {
        setLoadError(null);
        setGameState('loading');

        // Open the server session BEFORE any charge, so a start failure can
        // never eat an entry fee. The server deals (and permutes) the
        // questions - they are used VERBATIM, because reshuffling them or
        // their options would break the display-index mapping the grader
        // uses. The draw spans the mode's categories server-side.
        let served;
        try {
            served = await serverRun.start({ count: QUESTIONS_PER_SESSION });
            if (!accountOperationScopeRef.current.isCurrent(operationScope)) return;
        } catch (e) {
            console.warn('[Mixed] Server session start failed:', e?.message || e);
            if (!accountOperationScopeRef.current.isCurrent(operationScope)
                || isStaleAccountOperation(e)) return;
            // A 402 is the balance gate, not a connection problem: show the
            // Not Enough Diamonds state alone instead of both messages.
            if (e?.status === 402) {
                setShowOutOfDiamonds(true);
                setGameState('ready');
                return;
            }
            setLoadError(startErrorMessage(e, 'Could Not Start The Game. Please Try Again In A Moment.'));
            setGameState('error');
            return;
        }
        if (!served || !Array.isArray(served.questions) || served.questions.length === 0) {
            // Keep the start nonce/session pointer. A successful RPC can have
            // charged before a malformed response is detected client-side;
            // retrying must re-adopt that same entry, never start another.
            setLoadError('The Dealt Questions Could Not Be Confirmed. Retry This Same Entry Request.');
            setGameState('error');
            return;
        }
        // Dealer's Choice display order rotates through every populated
        // category bay without changing question ids or option order.
        const dealtQuestions = prepareDealerChoiceQuestions(served.questions);

        if (Number.isFinite(served.newBalance)) setUserDiamonds(served.newBalance);
        if (served.entryState === 'charged' && served.entryCost > 0) {
            busEmit.diamondsSpent(served.entryCost, 'Mixed entry');
        }
        setQuestions(dealtQuestions);
        setCurrentQuestionIndex(0);
        trivia.reset();
        setVerdict(null);
        answerLockRef.current = false;
        setTotalCorrect(0);
        setDiamondsEarned(0);
        setCapReached(false);
        setSettlementResult(null);
        setAnswerError(null);
        serverResultRef.current = null;
        savePhaseRef.current = 0;
        answersRef.current = [];
        streakRef.current = 0;
        setStreak(0);
        setCategoryStats(emptyCategoryStats());
        resetShotClock();
        setGameState('playing');
        } finally {
            if (startOperationRef.current === startOperation) {
                startOperationRef.current = null;
                isStartingRef.current = false;
            }
        }
    }

    function handleTimeout() {
        timer.setIsTimerRunning(false);
        if (settingsRef.current?.timerEnabled === false) return;
        gradeAnswer(-1); // records a skip server-side and reveals the answer
    }

    const [saveErrorPayload, setSaveErrorPayload] = useState(null);
    const savePhaseRef = useRef(0); // 0=none, 1=settled, 2=mastery, 3=history, 4=score
    // Server settlement result, kept in a ref so a saving_error retry re-uses
    // the already-paid result instead of re-submitting a closed session.
    const serverResultRef = useRef(null);

    useEffect(() => {
        if (gameState === 'results' && serverResultRef.current?.sessionId) {
            serverRun.acknowledgeSettlement();
        }
    }, [gameState, diamondsEarned, serverRun.acknowledgeSettlement]);

    async function finishGame({ roster = questions, recordedAnswers = answersRef.current } = {}) {
        const operationScope = accountOperationScopeRef.current.capture();
        if (operationScope.identity !== (userId || null)) return;
        const isCurrentAccountOperation = () => accountOperationScopeRef.current.isCurrent(operationScope);
        timer.setIsTimerRunning(false);
        setGameState('saving');

        if (!userId) {
            setGameState('results');
            return;
        }

        // Provisional client-side count, used ONLY for the saving_error copy -
        // every number that persists below comes from the server settlement.
        const provisionalCorrect = recordedAnswers.filter(a => a && a.wasCorrect).length;

        try {
            // Phase 1: settle the run server-side (only if not already settled).
            // The server grades from the answers it stored at tap time - the
            // array below only fills in questions that never reached
            // session-answer - then applies the daily cap and pays through a
            // locked RPC. No client-side crediting, ever.
            if (savePhaseRef.current < 1) {
                const submitAnswers = roster.map((q, idx) => {
                    const a = recordedAnswers[idx];
                    return {
                        questionId: q.id,
                        displayIndex: (a && Number.isInteger(a.displayIndex)) ? a.displayIndex : -1
                    };
                });
                const result = await serverRun.submit(submitAnswers);
                if (!isCurrentAccountOperation()) return;
                serverResultRef.current = result;
                setSettlementResult(result);
                savePhaseRef.current = 1;

                // Local balance from the server's post-award number, with a
                // fresh profiles read as the fallback.
                if (Number.isFinite(result?.newBalance)) {
                    setUserDiamonds(result.newBalance);
                } else {
                    const { data: profile } = await readOwnProfile(supabase, 'diamonds', { expectId: userId });
                    if (!isCurrentAccountOperation()) return;
                    if (profile) setUserDiamonds(profile.diamonds || 0);
                }
                if ((result?.diamondsAwarded || 0) > 0) {
                    busEmit.diamondsEarned(result.diamondsAwarded, 'Mixed Mode');
                    if (!reduceMotion) busEmit.celebration('confetti');
                }
            }
            const settled = serverResultRef.current || {};
            const awarded = Number.isFinite(settled.diamondsAwarded) ? settled.diamondsAwarded : 0;
            const serverCorrect = Number.isFinite(settled.correct) ? settled.correct : provisionalCorrect;
            const serverTotal = Number.isFinite(settled.total) ? settled.total : roster.length;
            if (!isCurrentAccountOperation()) return;

            // Settlement atomically owns history, mastery and skip telemetry.
            // The page only consumes the verified result and renders it.
            savePhaseRef.current = Math.max(savePhaseRef.current, 3);

            // Phase 4: session-submit already persisted the verified score in
            // the payout transaction. Browsers cannot insert score rows.
            if (savePhaseRef.current < 4) {
                savePhaseRef.current = 4;
            }

            // Success! The results screen shows the server-settled numbers -
            // the award was already cap-clamped and paid server-side, so an
            // award below the correct count means the daily cap absorbed the
            // difference.
            setTotalCorrect(serverCorrect);
            setDiamondsEarned(awarded);
            setCapReached(awarded < calculateDiamonds('mixed', serverCorrect, serverTotal));
            setEarnedTodayCap(prev => Math.min(DAILY_DIAMOND_CAP, prev + awarded));

            // Game saved — reset phase for next game
            setGameState('results');
            setSaveErrorPayload(null);
            savePhaseRef.current = 0;
        } catch (e) {
            console.warn('[Mixed] Failed to save results:', e);
            if (!isCurrentAccountOperation() || isStaleAccountOperation(e)) return;
            // Save failed (network drop) -> Provide Retry UI (savePhaseRef preserves progress)
            setSaveErrorPayload({ actualCorrect: provisionalCorrect, actualDiamonds: provisionalCorrect });
            setGameState('saving_error');
        }
    }

    // Retry function for network drops — resumes from where it left off
    const handleRetrySave = () => {
        setGameState('saving');
        setSaveErrorPayload(null);
        finishGame(); // savePhaseRef skips already-completed steps
    };

    // Play Again - the server deals a FRESH set for every session (the
    // just-played questions are now in trivia_user_question_history), and
    // startGame() opens the new session BEFORE charging another entry fee.
    async function playAgain() {
        serverRun.acknowledgeSettlement();
        forceNewStartRef.current = true;
        await startGame();
    }

    const currentQuestion = questions[currentQuestionIndex];
    useEffect(() => {
        if (gameState === 'playing' && questions.length > 0) {
            preloadTriviaDeckAhead(questions, currentQuestionIndex, 2);
        }
    }, [gameState, questions, currentQuestionIndex]);
    const sessionShell = useTriviaSessionShell({
        userId,
        enabled: gameState === 'playing' && Boolean(currentQuestion),
        hasBlockingModal: showOutOfDiamonds,
    });
    useTriviaKeyboardControls({
        enabled: sessionShell.keyboardActive,
        optionCount: currentQuestion?.options?.length || 0,
        canSelect: sessionShell.keyboardActive && selectedAnswer === null && !showResult,
        canAdvance: sessionShell.keyboardActive && showResult,
        onSelectOption: gradeAnswer,
        onAdvance: () => advanceNow(),
    });
    const currentCategory = CATEGORIES.find(c => c.id === currentQuestion?.displayCategory) || CATEGORIES[0];
    const currentCategoryBay = Math.max(0, CATEGORIES.findIndex(category => category.id === currentCategory.id));
    const nextCategory = CATEGORIES[(currentCategoryBay + 1) % CATEGORIES.length];
    // The pill is a short painted slot (about eight characters at 375px);
    // longer state, balance and timer copy is printed on the glass below.
    const balanceLabel = isVip ? 'VIP' : 'Ready';
    const stateLabel = showOutOfDiamonds ? 'Balance' : ({
        loading: 'Loading',
        ready: !userId ? 'Sign In' : serverRun.hasRecoverableSession ? 'Resume' : balanceLabel,
        playing: settings.timerEnabled !== false ? `${formatTriviaDisplayNumber(timer.timeLeft)} Sec` : 'Live',
        saving: 'Saving',
        saving_error: 'Retry',
        error: 'Error',
        results: `${formatTriviaDisplayNumber(totalCorrect)} Of ${formatTriviaDisplayNumber(questions.length)}`,
    }[gameState] || balanceLabel);

    const mixedCostLabel = isVip ? 'VIP Free' : `${formatTriviaDisplayNumber(GAME_ENTRY_COST)} Diamonds`;
    const primaryAction = showOutOfDiamonds
        ? { label: 'Get Diamonds', onClick: () => router.push('/hub/diamond-store') }
        : gameState === 'ready'
            ? !userId
                ? { label: 'Sign In To Play', onClick: () => router.push('/auth/login?redirect=/hub/trivia/mixed') }
                : serverRun.hasRecoverableSession
                    ? { label: 'Resume Mixed Run', onClick: resumeServerRun }
                    : { label: `Start Mixed (${mixedCostLabel})`, onClick: startGame }
            : gameState === 'error'
                ? serverRun.hasRecoverableSession
                    ? { label: 'Retry Resume', onClick: resumeServerRun }
                    : { label: 'Try Again', onClick: startGame }
                : gameState === 'saving_error'
                    ? { label: 'Retry Save', onClick: handleRetrySave }
                    : gameState === 'results'
                        ? { label: `Play Again (${mixedCostLabel})`, onClick: playAgain }
                        : null;

    const secondaryAction = showOutOfDiamonds
        ? { label: 'Close', onClick: () => setShowOutOfDiamonds(false) }
        : (gameState === 'ready' || gameState === 'error' || gameState === 'results')
            ? { label: 'Back To Lobby', onClick: () => router.push('/hub/trivia') }
            : null;

    return (
        <TriviaErrorBoundary pageName="Mixed Mode">
            <>
                <SEOHead
                    title="Mixed Trivia - All Categories"
                    description="Mixed Poker Trivia On Smarter.Poker: enter a server-verified Dealer's Choice rotation across seven poker disciplines with category breakdowns and a verified receipt."
                    canonical="/hub/trivia/mixed"
                    ogImage="https://smarter.poker/api/og/tool-card?tool=trivia&badge=MIXED+MODE&title=Mixed+Poker+Trivia&subtitle=Dealer%27s+Choice+Rotation+Across+Seven+Disciplines"
                />
                <HubPageSummarySchema page="trivia-mixed" />

                <div
                    className="smarterdesign trivia-challenge-page trivia-challenge-page--mixed"
                    data-trivia-family="challenge"
                    data-trivia-surface="mixed"
                    data-game-state={gameState}
                >
                    <UniversalHeader pageDepth={2} />

                    <main className="trivia-challenge-shell" aria-labelledby="mixed-trivia-title">
                        <TriviaConsole
                            className="trivia-challenge-console"
                            eyebrow="Seven Category Challenge"
                            title="Mixed Trivia"
                            titleAs="h1"
                            titleId="mixed-trivia-title"
                            subtitle="Every Poker Discipline"
                            pill={stateLabel}
                            onPillClick={stateLabel === 'Resume' ? resumeServerRun : undefined}
                            onClose={gameState === 'playing' ? () => router.push('/hub/trivia') : undefined}
                            headerAction={(
                                <TriviaHelpButton
                                    ariaLabel="Mixed Trivia Help"
                                    eyebrow="Seven Category Challenge"
                                    title="About Mixed Trivia"
                                    subtitle="Every Poker Discipline, Scoring And Rewards"
                                >
                                    <HubPageSummary page="trivia-mixed" />
                                </TriviaHelpButton>
                            )}
                            aria-labelledby="mixed-trivia-title"
                            primaryAction={primaryAction}
                            secondaryAction={secondaryAction}
                        >
                            {showOutOfDiamonds && (
                                <section
                                    className="trivia-challenge-alert"
                                    role="alert"
                                    aria-labelledby="mixed-diamonds-title"
                                >
                                    <h2 id="mixed-diamonds-title">Not Enough Diamonds</h2>
                                    <p>
                                        Each Game Costs {formatTriviaDisplayNumber(GAME_ENTRY_COST)} Diamonds.
                                        Get More Diamonds Or Upgrade To VIP For Unlimited Access.
                                    </p>
                                    <VipUpgradePrompt
                                        accountId={userId}
                                        enabled={showOutOfDiamonds}
                                        title="Play Unlimited With VIP"
                                        copy="VIP Members Play Every Trivia Mode Free."
                                    />
                                </section>
                            )}

                            {(gameState === 'loading' || gameState === 'saving') && (
                                <div className="trivia-challenge-state" role="status" aria-live="polite">
                                    <p>{gameState === 'saving' ? 'Securing Your Result' : 'Preparing Mixed Trivia'}</p>
                                </div>
                            )}

                            {gameState === 'saving_error' && (
                                <section className="trivia-challenge-state trivia-challenge-state--error" role="alert">
                                    <h2>Network Disconnected</h2>
                                    <p>
                                        We Could Not Save Your Score Of {formatTriviaDisplayNumber(saveErrorPayload?.actualCorrect)} Correct Answers.
                                        Check Your Connection And Retry To Protect {formatTriviaDisplayNumber(saveErrorPayload?.actualDiamonds)} Diamonds.
                                    </p>
                                </section>
                            )}

                            {gameState === 'error' && (
                                <section className="trivia-challenge-state trivia-challenge-state--error" role="alert">
                                    <h2>Mixed Trivia Could Not Start</h2>
                                    <p>{loadError || 'Something Went Wrong While Preparing The Game.'}</p>
                                </section>
                            )}

                            {gameState === 'ready' && (
                                <section className="trivia-challenge-intro phase9-intro-layout" aria-labelledby="mixed-ready-title">
                                    <ResponsiveModeArt art={TRIVIA_INTRO_ART_MIXED} priority />
                                    <div className="phase9-intro-copy">
                                    <h2 id="mixed-ready-title">One Run Through Every Discipline</h2>
                                    <p>
                                        Answer {formatTriviaDisplayNumber(QUESTIONS_PER_SESSION)} Server-Dealt Questions
                                        Across History, Rules, Pro, Tournament, Cash, ICM, And GTO Play.
                                    </p>
                                    {!userId && (
                                        <p className="trivia-challenge-notice" role="status">
                                            Sign In To Start Or Recover A Server-Verified Run.
                                        </p>
                                    )}
                                    {userId && serverRun.hasRecoverableSession && (
                                        <p className="trivia-challenge-notice" role="status">
                                            Your Existing Entry Is Safe. Resume It Without Paying Again.
                                        </p>
                                    )}
                                    <dl className="trivia-challenge-stats">
                                        <div className="trivia-challenge-stat">
                                            <dt>Questions</dt>
                                            <dd>{formatTriviaDisplayNumber(QUESTIONS_PER_SESSION)}</dd>
                                        </div>
                                        <div className="trivia-challenge-stat">
                                            <dt>Categories</dt>
                                            <dd>{formatTriviaDisplayNumber(CATEGORIES.length)}</dd>
                                        </div>
                                        <div className="trivia-challenge-stat">
                                            <dt>Entry</dt>
                                            <dd>{mixedCostLabel}</dd>
                                        </div>
                                        <div className="trivia-challenge-stat">
                                            <dt>Daily Reward Cap</dt>
                                            <dd>{formatTriviaDisplayNumber(DAILY_DIAMOND_CAP)}</dd>
                                        </div>
                                    </dl>
                                    {userId && (
                                        <ul className="tc-rows" aria-label="Your Balance">
                                            <li className="tc-row">
                                                <span className="tc-row__label">Your Balance</span>
                                                <span className="tc-row__value tc-ink--cyan">{formatTriviaDisplayNumber(userDiamonds)} Diamonds</span>
                                            </li>
                                        </ul>
                                    )}
                                    <ul className="trivia-challenge-list" aria-label="Dealer's Choice Rotation Order">
                                        {CATEGORIES.map((category, index) => (
                                            <li key={category.id}>
                                                <span className="tc-ink--blue">Bay {formatTriviaDisplayNumber(index + 1)}</span>
                                                {' - '}{category.name}
                                            </li>
                                        ))}
                                    </ul>
                                    <p className="trivia-challenge-note">
                                        Dealer's Choice Rotates Through Each Populated Bay Before Returning To The First.
                                    </p>
                                    </div>
                                </section>
                            )}

                            {gameState === 'playing' && currentQuestion && (
                                <section className="trivia-challenge-stage" aria-labelledby="mixed-question-title">
                                    <TriviaNetworkBanner />
                                    {answerError && <p className="trivia-challenge-alert" role="alert">{answerError}</p>}
                                    <dl className="trivia-challenge-stats trivia-challenge-stats--compact">
                                        <div className="trivia-challenge-stat">
                                            <dt>Category</dt>
                                            <dd>{currentCategory.name}</dd>
                                        </div>
                                        <div className="trivia-challenge-stat">
                                            <dt>Dealer's Choice</dt>
                                            <dd>
                                                Bay {formatTriviaDisplayNumber(currentCategoryBay + 1)} Of {formatTriviaDisplayNumber(CATEGORIES.length)}
                                                <span className="sr-only">. Next Category {nextCategory.name}</span>
                                            </dd>
                                        </div>
                                        {settings.timerEnabled !== false && (
                                            <div className="trivia-challenge-stat">
                                                <dt>Time</dt>
                                                <dd className={timer.timeLeft <= 5 && timer.timeLeft > 0 ? 'trivia-clock-urgent' : undefined} aria-live="off">{formatTriviaDisplayNumber(timer.timeLeft)} Seconds</dd>
                                            </div>
                                        )}
                                        <div className="trivia-challenge-stat">
                                            <dt>Daily Rewards</dt>
                                            <dd>
                                                {formatTriviaDisplayNumber(Math.min(DAILY_DIAMOND_CAP, earnedTodayCap + diamondsEarned))}
                                                {' Of '}
                                                {formatTriviaDisplayNumber(DAILY_DIAMOND_CAP)}
                                            </dd>
                                        </div>
                                    </dl>

                                    <div className="trivia-challenge-toolbar">
                                        <button
                                            type="button"
                                            className="trivia-challenge-action trivia-sound-toggle"
                                            onClick={() => {
                                                const nextMuted = triviaAudio.toggleMute();
                                                try {
                                                    const existing = JSON.parse(localStorage.getItem(TRIVIA_RUNTIME_SETTINGS_KEY) || '{}') || {};
                                                    localStorage.setItem(TRIVIA_RUNTIME_SETTINGS_KEY, JSON.stringify({
                                                        ...existing,
                                                        soundEffects: !nextMuted,
                                                    }));
                                                    notifyTriviaPreferenceRuntime();
                                                } catch {}
                                            }}
                                            aria-label={muted ? 'Turn Sound On' : 'Turn Sound Off'}
                                            aria-pressed={muted}
                                        >
                                            {muted ? 'Sound Off' : 'Sound On'}
                                        </button>
                                    </div>

                                    <div className="trivia-play-topbar">
                                        <div className="trivia-play-topbar__row">
                                            <span className="trivia-play-topbar__count trivia-challenge-progress-label">
                                                Question {formatTriviaDisplayNumber(currentQuestionIndex + 1)} Of {formatTriviaDisplayNumber(questions.length)}
                                            </span>
                                            <div className="trivia-play-topbar__badges">
                                                {(() => {
                                                    const adaptiveTier = getAdaptiveDifficultyTier({ streak, questionIndex: currentQuestionIndex, totalQuestions: 10 });
                                                    return (
                                                        <span
                                                            className={`trivia-play-topbar__badge tc-ink--${adaptiveTier.consoleInk}`}
                                                            data-adaptive-tier={adaptiveTier.id}
                                                            title={adaptiveTier.subtitle}
                                                        >
                                                            {adaptiveTier.label}
                                                        </span>
                                                    );
                                                })()}
                                                <span className="trivia-play-topbar__badge">{currentCategory.name}</span>
                                                {settings.timerEnabled !== false && (
                                                    <span className={`trivia-play-topbar__badge${timer.timeLeft <= 5 && timer.timeLeft > 0 ? ' trivia-clock-urgent' : ''}`} aria-live="off">
                                                        {formatTriviaDisplayNumber(timer.timeLeft)}s
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                        <TriviaQuestionProgress
                                            total={questions.length}
                                            currentIndex={currentQuestionIndex}
                                            streak={streak}
                                            label={`Question ${currentQuestionIndex + 1} Of ${questions.length}`}
                                        />
                                    </div>

                                    <QuestionShow race={race} remaining={timer.timeLeft} index={currentQuestionIndex} total={questions.length} streak={streak} outcome={verdict?.wasCorrect} />
                                        <h2 id="mixed-question-title" className="trivia-challenge-question">
                                        <TriviaCardText text={currentQuestion.question} formatText={toTitleCase} structured />
                                    </h2>

                                    <div className="trivia-challenge-options">
                                        {/* TRAIN-WIRE-TRIVIA-ANSWER-OPTION-1: shared option primitive */}
                                        {currentQuestion.options.map((option, idx) => (
                                            <TriviaAnswerOption
                                                key={idx}
                                                index={idx}
                                                option={toTitleCase(option)}
                                                rawOption={option}
                                                formatText={toTitleCase}
                                                selectedAnswer={selectedAnswer}
                                                correctIndex={verdict ? verdict.correctDisplayIndex : null}
                                                showResult={showResult}
                                                disabled={selectedAnswer !== null || showResult}
                                                onSelect={gradeAnswer}
                                            />
                                        ))}
                                    </div>

                                    {showResult && (
                                        <button
                                            type="button"
                                            className="trivia-challenge-action"
                                            onClick={() => advanceNow()}
                                        >
                                            {currentQuestionIndex + 1 >= questions.length ? 'See Results' : 'Next Question'}
                                        </button>
                                    )}

                                    {showResult && verdict?.communitySplit && Number(verdict.communitySplit.totalAnswers) > 0 && (() => {
                                        const split = verdict.communitySplit;
                                        const totalAnswers = Number(split.totalAnswers) || 0;
                                        const correctPct = Math.max(0, Math.min(100, Math.round(Number(split.correctPct) || 0)));
                                        const pcts = Array.isArray(split.displayOptionPcts) ? split.displayOptionPcts : [];
                                        return (
                                            <div
                                                data-community-split="true"
                                                aria-label="Live Community Answer Split"
                                                style={{
                                                    marginTop: '10px',
                                                    padding: '10px 12px',
                                                    borderRadius: '8px',
                                                    border: '1px solid #243951',
                                                    background: '#040d18',
                                                    display: 'flex',
                                                    flexDirection: 'column',
                                                    gap: '6px',
                                                }}
                                            >
                                                <strong className="tc-ink--cyan" style={{ fontSize: '12px' }}>
                                                    Field: {correctPct}% Correct ({totalAnswers} Answers)
                                                </strong>
                                                {pcts.length > 0 ? (
                                                    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${pcts.length}, minmax(0, 1fr))`, gap: '6px' }}>
                                                        {pcts.map((pct, idx) => {
                                                            const clamped = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
                                                            return (
                                                                <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '11px' }}>
                                                                    <span className="tc-ink--silver" style={{ fontWeight: 700 }}>
                                                                        {String.fromCharCode(65 + idx)}: {clamped}%
                                                                    </span>
                                                                    <div style={{ height: '5px', borderRadius: '999px', background: '#0e2236', overflow: 'hidden' }} aria-hidden="true">
                                                                        <div style={{ width: `${Math.max(4, clamped)}%`, height: '100%', background: '#1981ec' }} />
                                                                    </div>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                ) : null}
                                            </div>
                                        );
                                    })()}

                                    {showResult && verdict?.explanation && (
                                        <section className="trivia-challenge-explanation" aria-labelledby="mixed-explanation-title">
                                            <h3 id="mixed-explanation-title">Why This Is Correct</h3>
                                            <p><TriviaCardText text={verdict.explanation} formatText={toTitleCase} cardStyle="mini" /></p>
                                        </section>
                                    )}
                                    {showResult && (
                                        <div className="trivia-challenge-report">
                                            <ReportQuestionButton
                                                key={currentQuestion.id}
                                                questionId={currentQuestion.id}
                                                sessionId={serverRun.sessionId}
                                                accountId={userId}
                                                userToken={accessToken}
                                            />
                                        </div>
                                    )}

                                    <dl className="trivia-challenge-stats trivia-challenge-stats--categories">
                                        {CATEGORIES.map(category => {
                                            const stats = categoryStats[category.id];
                                            return (
                                                <div key={category.id} className="trivia-challenge-stat">
                                                    <dt>{category.name}</dt>
                                                    <dd>
                                                        {formatTriviaDisplayNumber(stats.correct)}
                                                        {' Of '}
                                                        {formatTriviaDisplayNumber(stats.answered)}
                                                    </dd>
                                                </div>
                                            );
                                        })}
                                    </dl>
                                </section>
                            )}

                            {gameState === 'results' && (
                                <section className="trivia-challenge-state trivia-challenge-state--results" aria-labelledby="mixed-results-title">
                                    <h2 id="mixed-results-title">Mixed Trivia Complete</h2>
                                    <dl className="trivia-challenge-stats">
                                        <div className="trivia-challenge-stat">
                                            <dt>Correct Answers</dt>
                                            <dd>
                                                {formatTriviaDisplayNumber(totalCorrect)}
                                                {' Of '}
                                                {formatTriviaDisplayNumber(questions.length)}
                                            </dd>
                                        </div>
                                        <div className="trivia-challenge-stat">
                                            <dt>Diamonds Earned</dt>
                                            <dd>{formatTriviaDisplayNumber(diamondsEarned)}</dd>
                                        </div>
                                    </dl>

                                    {capReached && (
                                        <p className="trivia-challenge-note">
                                            Daily Diamond Cap Reached At {formatTriviaDisplayNumber(DAILY_DIAMOND_CAP)}.
                                            Correct Answers Still Count Toward Category Mastery.
                                        </p>
                                    )}

                                    <section className="trivia-challenge-breakdown" aria-labelledby="mixed-breakdown-title">
                                        <h3 id="mixed-breakdown-title">Category Breakdown</h3>
                                        <dl className="trivia-challenge-stats trivia-challenge-stats--categories">
                                            {CATEGORIES.map(category => {
                                                const stats = categoryStats[category.id];
                                                const accuracy = stats.answered > 0
                                                    ? Math.round((stats.correct / stats.answered) * 100)
                                                    : 0;
                                                const masteryLevel = categoryMastery[category.id]?.mastery_level;
                                                return (
                                                    <div key={category.id} className="trivia-challenge-stat">
                                                        <dt>{category.name}</dt>
                                                        <dd>
                                                            {formatTriviaDisplayNumber(stats.correct)}
                                                            {' Of '}
                                                            {formatTriviaDisplayNumber(stats.answered)}
                                                            {' | '}
                                                            {formatTriviaDisplayNumber(accuracy)}%
                                                            {masteryLevel != null
                                                                ? ` | Level ${formatTriviaDisplayNumber(masteryLevel)}`
                                                                : ''}
                                                        </dd>
                                                    </div>
                                                );
                                            })}
                                        </dl>
                                    </section>

                                    <Phase9RunReview
                                        questions={questions}
                                        settlement={settlementResult}
                                        title="Review Missed Questions"
                                    />

                                    <Phase9SettlementReceipt
                                        settlement={settlementResult}
                                        modeLabel="Mixed"
                                        correctCount={totalCorrect}
                                        totalQuestions={settlementResult?.total || questions.length}
                                    />

                                    <button
                                        type="button"
                                        className="trivia-challenge-action"
                                        onClick={() => void handleShareMixedResult()}
                                    >
                                        Share Result
                                    </button>
                                    {shareStatus && (
                                        <p className="trivia-challenge-note tc-ink--green" role="status" aria-live="polite">
                                            {shareStatus}
                                        </p>
                                    )}
                                </section>
                            )}
                        </TriviaConsole>
                    </main>
                </div>
                <TriviaKeyboardShortcutsModal />
            </>
        </TriviaErrorBoundary>
    );
}
