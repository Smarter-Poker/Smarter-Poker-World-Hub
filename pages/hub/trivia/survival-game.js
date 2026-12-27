/**
 * SURVIVAL MODE - 10 Level Progressive Trivia Game
 * Route: /hub/trivia/survival-game
 *
 * System:
 * - 10 Levels, 20 questions each
 * - Level 1: 85% accuracy (17/20 correct)
 * - Each level adds 2% until Level 8: 99% (20/20 - can miss 0)
 * - Levels 9-10: 100% accuracy required (20/20)
 * - Increasing difficulty as levels progress
 *
 * Server-authoritative run: each LEVEL is its own session.
 * /api/trivia/session-start deals (and permutes) the level's 20 questions,
 * session-answer grades each tap under the binding-first-answer rule, and
 * session-submit settles the level via the engine's survival formula
 * (per-correct with an escalating multiplier, 60/session cap) under the
 * daily cap - the client never receives an answer key.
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
import { getAuthUser } from '../../../src/lib/authUtils';
import { useAvatar } from '../../../src/contexts/AvatarContext';
import PageTransition from '../../../src/components/transitions/PageTransition';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import TriviaConsole from '../../../src/components/trivia/console/TriviaConsole';
import TriviaHelpButton from '../../../src/components/trivia/TriviaHelpButton';
import ResponsiveModeArt from '../../../src/components/trivia/console/ResponsiveModeArt';
import { TRIVIA_INTRO_ART_SURVIVAL } from '../../../src/config/triviaIntroArt.mjs';
import { toTitleCase } from '../../../src/lib/trivia/titleCase';
import { formatTriviaDisplayNumber } from '../../../src/lib/trivia/formatTriviaDisplayNumber';
import DiamondEngine from '../../../src/services/DiamondEngine';
import { busEmit } from '../../../src/engine/EventBus';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import TriviaErrorBoundary from '../../../src/components/trivia/TriviaErrorBoundary';
import TriviaAnswerOption from '../../../src/components/trivia/TriviaAnswerOption';
import TriviaCardText from '../../../src/components/trivia/TriviaCardText';
import { preloadTriviaDeckAhead } from '../../../src/lib/trivia/preloadTriviaCards';
import { getAdaptiveDifficultyTier } from '../../../src/lib/trivia/adaptiveDifficulty.mjs';
import TriviaQuestionProgress from '../../../src/components/trivia/TriviaQuestionProgress';
import useTriviaKeyboardControls from '../../../src/hooks/useTriviaKeyboardControls';
import useTriviaSessionShell from '../../../src/hooks/useTriviaSessionShell';
import {
    isTriviaAutoAdvanceEnabled,
    isTriviaScreenShakeEnabled,
    notifyTriviaPreferenceRuntime,
    TRIVIA_PREFERENCES_EVENT,
    TRIVIA_RUNTIME_SETTINGS_KEY,
} from '../../../src/hooks/useTriviaPreferenceRuntime';
import { recordWrongAnswerIntoSpacedRepetition } from '../../../src/lib/trivia/spacedRepetition.mjs';
import { isValidTriviaUuid } from '../../../src/lib/trivia/socialGrowthHelpers.mjs';
import { shareResult } from '../../../src/lib/trivia/shareResult';
import { DAILY_DIAMOND_CAPS, calculateDiamonds } from '../../../src/lib/trivia/triviaEngine';
import useServerGradedRun from '../../../src/hooks/useServerGradedRun';
import { isRetiredTriviaRunError } from '../../../src/lib/trivia/runRecoveryPolicy.mjs';
import { startErrorMessage } from '../../../src/lib/trivia/noRepeatPolicy.mjs';
import * as triviaAudio from '../../../src/lib/trivia/triviaAudio';
import { triggerTriviaHaptic } from '../../../src/lib/trivia/triviaHaptics';
import { isCardOnlyHandOption } from '../../../src/lib/trivia/pokerCardText.mjs';
import ReportQuestionButton from '../../../src/components/trivia/ReportQuestionButton';
import TriviaNetworkBanner from '../../../src/components/trivia/TriviaNetworkBanner';
import useTriviaQuestion from '../../../src/hooks/useTriviaQuestion';
import useTriviaTimer from '../../../src/hooks/useTriviaTimer';
import { getAccessToken } from '../../../src/lib/authUtils';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import { HubPageSummarySchema } from '../../../src/components/seo/HubPageSummary';
import { readOwnProfile } from '../../../src/lib/ownProfile';
import {
    createAccountOperationScope,
    isStaleAccountOperation,
    shouldGateAccountOwnedRender,
} from '../../../src/lib/trivia/accountOperationScope.mjs';
const Phase9SettlementReceipt = dynamic(
    () => import('../../../src/components/trivia/phase9/Phase9SettlementReceipt'),
    { ssr: false },
);
const TriviaKeyboardShortcutsModal = dynamic(
    () => import('../../../src/components/trivia/TriviaKeyboardShortcutsModal'),
    { ssr: false },
);
import { projectPhase9Recovery } from '../../../src/components/trivia/phase9/phase9RunModel.mjs';
import usePhase9ReducedMotion from '../../../src/components/trivia/phase9/usePhase9ReducedMotion';

const GAME_ENTRY_COST = 10; // restored with server-graded adoption - rewards pay via award_trivia_run now
// Daily cap comes from triviaEngine so the lobby and the payout agree.
// Display-only here: the ACTUAL clamp is applied by /api/trivia/session-submit
// when it settles each level.
const DAILY_DIAMOND_CAP = Number.isFinite(DAILY_DIAMOND_CAPS.survival) ? DAILY_DIAMOND_CAPS.survival : 80;

// Level configuration: 10 levels, starting at 85%, +2% per level
const LEVEL_CONFIG = [
    { level: 1, accuracyRequired: 85, minCorrect: 17, difficulty: 'easy' },
    { level: 2, accuracyRequired: 87, minCorrect: 18, difficulty: 'easy' },
    { level: 3, accuracyRequired: 89, minCorrect: 18, difficulty: 'medium' },
    { level: 4, accuracyRequired: 91, minCorrect: 19, difficulty: 'medium' },
    { level: 5, accuracyRequired: 93, minCorrect: 19, difficulty: 'medium' },
    { level: 6, accuracyRequired: 95, minCorrect: 19, difficulty: 'hard' },
    { level: 7, accuracyRequired: 97, minCorrect: 20, difficulty: 'hard' },
    { level: 8, accuracyRequired: 99, minCorrect: 20, difficulty: 'hard' },
    { level: 9, accuracyRequired: 100, minCorrect: 20, difficulty: 'hard' },
    { level: 10, accuracyRequired: 100, minCorrect: 20, difficulty: 'hard' }
];

const QUESTIONS_PER_LEVEL = 20;

function survivalLevelStorageKey(accountId) {
    return `trivia:survival-level:v1:${accountId}`;
}

function writeRecoveredLevel(accountId, level) {
    try { window.localStorage.setItem(survivalLevelStorageKey(accountId), String(level)); }
    catch (_error) { /* the shared run hook will already refuse custody when storage is unavailable */ }
}

function authoritativeSurvivalLevel(value) {
    return Number.isInteger(value) && value >= 1 && value <= LEVEL_CONFIG.length
        ? value
        : null;
}

function authoritativeSurvivalCorrect(value) {
    return Number.isInteger(value) && value >= 0 && value <= QUESTIONS_PER_LEVEL
        ? value
        : null;
}

function clearRecoveredLevel(accountId) {
    try { window.localStorage.removeItem(survivalLevelStorageKey(accountId)); }
    catch (_error) { /* best-effort projection cleanup */ }
}

export default function SurvivalGamePage() {
    useTrainingBus('trivia-survival-game');
    const router = useRouter();
    const { user: avatarUser, loading: authLoading } = useAvatar();
    const [userId, setUserId] = useState(null);
    const accountOperationScopeRef = useRef(null);
    if (!accountOperationScopeRef.current) {
        accountOperationScopeRef.current = createAccountOperationScope();
    }
    // Never continue a previous account's live mutation while authentication
    // is unresolved. Recovery remains durable and is re-adopted only after
    // AvatarContext resolves the current identity.
    const resolvedAccountId = authLoading
        ? null
        : (avatarUser?.id || getAuthUser()?.id || null);
    accountOperationScopeRef.current.transition(resolvedAccountId);

    // Game state
    const [gameState, setGameState] = useState('lobby'); // lobby, playing, levelComplete, gameOver, victory
    const [currentLevel, setCurrentLevel] = useState(1);
    const [questions, setQuestions] = useState([]);
    const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
    const [correctCount, setCorrectCount] = useState(0);
    const [incorrectCount, setIncorrectCount] = useState(0);
    const [streak, setStreak] = useState(0);
    const [totalDiamondsEarned, setTotalDiamondsEarned] = useState(0);
    // What session-submit ACTUALLY credited for the most recently settled
    // level, after the server applied the per-session and daily caps. The
    // level-complete card used to render the old client formula (level * 2),
    // which the server does not pay.
    const [lastLevelAwarded, setLastLevelAwarded] = useState(null);
    // True once the daily cap has clipped an award during this run.
    const [capReachedThisRun, setCapReachedThisRun] = useState(false);
    const [settlementResult, setSettlementResult] = useState(null);

    // TRAIN-WIRE-TRIVIA-HOOK-5 — selectedAnswer/showResult managed by shared hook
    const currentQuestion = questions[currentQuestionIndex];
    useEffect(() => {
        if (gameState === 'playing' && questions.length > 0) {
            preloadTriviaDeckAhead(questions, currentQuestionIndex, 2);
        }
    }, [gameState, questions, currentQuestionIndex]);
    const trivia = useTriviaQuestion(currentQuestion);

    // Game Settings (persist to localStorage)
    const [settings, setSettings] = useState({
        haptics: true,      // Vibration feedback
        audio: true,        // Heartbeat sounds
        screenShake: true,  // Screen shake effect
        intensity: 'high',  // 'low', 'medium', 'high'
        timerEnabled: true, // Shot clock preference
    });
    const settingsRef = useRef(settings);
    settingsRef.current = settings;
    const settingsLoadedRef = useRef(false);

    // TRAIN-WIRE-TRIVIA-TIMER-5 — shared shot-clock hook (autoResumeOnVisible=false: explicit Resume UI)
    const race = useQuestionRace({
        mode: 'survival', question: questions[currentQuestionIndex], level: currentLevel,
        active: gameState === 'playing' && !authLoading, external: true,
        locked: trivia.showResult || trivia.selectedAnswer !== null,
    });
    const timer = useTriviaTimer({
        initialTime: race.seconds, hold: race.reading,
        showResult: trivia.showResult || settings.timerEnabled === false,
        gameState: settings.timerEnabled === false ? 'paused' : gameState,
        onTimeout: handleTimeOut,
        autoResumeOnVisible: false,
    });

    const resetShotClock = () => {
        if (settingsRef.current?.timerEnabled === false) {
            timer.setIsTimerRunning(false);
            return;
        }
        timer.resetTimer();
    };

    const syncSoundMutePreference = (nextMuted) => {
        triviaAudio.setMuted(Boolean(nextMuted));
        try {
            let existing = {};
            try { existing = JSON.parse(localStorage.getItem(TRIVIA_RUNTIME_SETTINGS_KEY) || '{}') || {}; } catch { existing = {}; }
            localStorage.setItem(TRIVIA_RUNTIME_SETTINGS_KEY, JSON.stringify({
                ...existing,
                soundEffects: !nextMuted,
            }));
            notifyTriviaPreferenceRuntime();
        } catch (e) { console.warn('[survival-game.js]', e); }
    };

    // Server-authoritative run: one session PER LEVEL. session-start deals
    // the level's 20 questions, session-answer grades each tap, and
    // session-submit settles the level. No client-side crediting.
    const serverRun = useServerGradedRun('survival', {
        accountId: resolvedAccountId,
        accessTokenProvider: getAccessToken,
    });
    const survivalParentSessionRef = useRef(null);
    // Current question's server verdict (wasCorrect / correctDisplayIndex);
    // null until session-answer resolves, cleared on advance. The reveal is
    // driven entirely from this - the client holds no answer key.
    const [verdict, setVerdict] = useState(null);
    // Locks taps from the moment of the tap until the question advances, so a
    // slow session-answer round-trip cannot accept a second answer.
    const answerLockRef = useRef(false);
    // Answers recorded by the server THIS LEVEL, in tap order:
    // { questionId, displayIndex }. This is what session-submit grades from;
    // paid skips are binding -1 answers with a separate immutable receipt.
    const sessionAnswersRef = useRef([]);
    // questionId -> per-tap verdict, for the post-level review panel. The old
    // panel read correct_index off the question; that key no longer exists
    // client-side, so the review is rebuilt from what the server revealed.
    const verdictsRef = useRef(new Map());

    const [userDiamonds, setUserDiamonds] = useState(0); // Current diamond balance

    // Lifeline usage tracking (max 3 per level, skip costs 5 diamonds).
    // NOTE: the 50/50 and Double Chance lifelines are gone with the move to
    // server grading - 50/50 needs the answer key the client no longer
    // receives, and Double Chance needs a second attempt the binding
    // first-answer rule cannot honour. Skip survives through the dedicated
    // paid-skip authority, which atomically binds a distinct -1 answer.
    const [lifelinesUsedThisLevel, setLifelinesUsedThisLevel] = useState(0);
    const LIFELINE_COST = 5;
    const MAX_LIFELINES_PER_LEVEL = 3;

    // Skip Question Lifeline state
    const [skipUsedThisQuestion, setSkipUsedThisQuestion] = useState(false);

    // 24-Second Shot Clock State
    const [screenShake, setScreenShake] = useState(false);
    const [isPaused, setIsPaused] = useState(false); // Visibility-based pause
    const lastHeartbeatTickRef = useRef(null);

    useEffect(() => {
        if (!authLoading) return;
        timer.setIsTimerRunning(false);
        setIsPaused(false);
        setGameState(previous => previous === 'lobby' ? previous : 'lobby');
    }, [authLoading, timer.setIsTimerRunning]);

    const reduceMotion = usePhase9ReducedMotion();

    // NOTE: the speed-bonus diamonds are gone with the move to server
    // grading. The server pays the engine's survival formula and nothing
    // else, so a client-side "+3 for answering fast" was a promise the
    // settlement could never honour (endless.js dropped its streak/speed
    // math for the same reason).
    // Settings panel visibility is component state, never persisted. It used to
    // be stored inside the `settings` object, which is written to localStorage
    // 'trivia_settings' — so leaving with the panel open made it auto-open over
    // the board forever, here and in endless.js (shared storage key).
    const [showSettingsPanel, setShowSettingsPanel] = useState(false);
    const [accessToken, setAccessToken] = useState(null);
    // Surfaced for both a failed lifeline purchase and a failed answer
    // submission (was lifelineError; the grading path needs it too).
    const [actionError, setActionError] = useState(null);
    const [timeoutRetryQuestionId, setTimeoutRetryQuestionId] = useState(null);
    const [isTimeoutRetrying, setIsTimeoutRetrying] = useState(false);

    // User state
    const [isLoading, setIsLoading] = useState(false);
    const [userProgress, setUserProgress] = useState({ highestLevel: 0 });
    const [isVip, setIsVip] = useState(false);
    const [showOutOfDiamonds, setShowOutOfDiamonds] = useState(false);
    const [levelLoadError, setLevelLoadError] = useState(null);
    const [showReview, setShowReview] = useState(false);

    // Only the server receipt owns entitlement and balance. A cached balance
    // or VIP read may be stale, so it must never block a valid request before
    // the paid-skip authority can answer (including an authoritative 402).
    const lifelineLocked = lifelinesUsedThisLevel >= MAX_LIFELINES_PER_LEVEL;

    const startTimeRef = useRef(null);
    // Mirrors of correctCount/incorrectCount for the async verdict path -
    // setState is asynchronous, so the advance/settle closures read these
    // instead of a possibly stale state value.
    const correctCountRef = useRef(0);
    const incorrectCountRef = useRef(0);
    const streakRef = useRef(0);
    const answerTimeoutRef = useRef(null); // Cleanup on unmount
    const actionErrorTimerRef = useRef(null);
    const shareStatusTimeoutRef = useRef(null);
    const [shareStatus, setShareStatus] = useState('');
    const isStartingRef = useRef(false); // Prevent double-click race
    // FIX(audit #8): synchronous in-flight lock for paid lifelines. The "used"
    // state flags are only set AFTER the awaited charge RPC resolves, so a
    // double-tap passed the guards twice and produced two unique-reference
    // deductions (undedupable by design) for a single lifeline.
    const lifelineBusyRef = useRef(false);
    const accountLoadRef = useRef(0);
    const accountIdentityRef = useRef(null);
    const startOperationRef = useRef(null);
    const forceNewLevelRef = useRef(false);
    const answerOperationRef = useRef(null);
    const lifelineOperationRef = useRef(null);

    // ── SOUND: one switch, globally ────────────────────────────────────
    // triviaAudio owns the mute flag for the whole trivia system; this page's
    // `settings.audio` is now a read-only mirror of !triviaAudio.isMuted().
    // It used to be an independent third switch, so muting here left
    // TriviaGame and endless.js loud.
    useEffect(() => {
        const sync = (m) => setSettings(prev => (prev.audio === !m ? prev : { ...prev, audio: !m }));
        sync(triviaAudio.isMuted());
        return triviaAudio.onMuteChange(sync);
    }, []);

    // Initialize
    useEffect(() => {
        if (authLoading) return;
        const request = ++accountLoadRef.current;
        const user = avatarUser || getAuthUser();
        const nextAccountId = user?.id || null;
        const identityChanged = accountIdentityRef.current !== nextAccountId;
        accountIdentityRef.current = nextAccountId;
        const operationScope = accountOperationScopeRef.current.transition(nextAccountId);
        if (identityChanged) {
            if (answerTimeoutRef.current) {
                clearTimeout(answerTimeoutRef.current);
                answerTimeoutRef.current = null;
            }
            if (actionErrorTimerRef.current) {
                clearTimeout(actionErrorTimerRef.current);
                actionErrorTimerRef.current = null;
            }
            if (shareStatusTimeoutRef.current) {
                clearTimeout(shareStatusTimeoutRef.current);
                shareStatusTimeoutRef.current = null;
            }
            setShareStatus('');
            startOperationRef.current = null;
            forceNewLevelRef.current = false;
            answerOperationRef.current = null;
            lifelineOperationRef.current = null;
            isStartingRef.current = false;
            answerLockRef.current = false;
            lifelineBusyRef.current = false;
            survivalParentSessionRef.current = null;
            savePhaseRef.current = 0;
            serverResultRef.current = null;
            sessionAnswersRef.current = [];
            verdictsRef.current = new Map();
            setQuestions([]);
            setUserDiamonds(0);
            setUserProgress({ highestLevel: 0 });
            setIsVip(false);
            setLastLevelAwarded(null);
            setSettlementResult(null);
            setTotalDiamondsEarned(0);
            setCorrectCount(0);
            setIncorrectCount(0);
            setStreak(0);
            setLifelinesUsedThisLevel(0);
            setSkipUsedThisQuestion(false);
            setTimeoutRetryQuestionId(null);
            setIsTimeoutRetrying(false);
            setSaveErrorPayload(null);
            setActionError(null);
            streakRef.current = 0;
            setIsPaused(false);
            setGameState('lobby');
        }
        if (user) {
            setUserId(user.id);
            try { setAccessToken(getAccessToken()); } catch (e) { /* anonymous report still allowed */ }
            loadUserProgress(user.id, request, operationScope);
            loadUserDiamonds(user.id, request, operationScope);
            // Check VIP status
            (async () => {
                await DiamondEngine.init(user.id);
                const v = await DiamondEngine.isVIP();
                if (request !== accountLoadRef.current
                    || !accountOperationScopeRef.current.isCurrent(operationScope)) return;
                setIsVip(v);
            })();
        } else {
            // The durable run pointer is account-scoped. Clear the resolved
            // identity immediately so a signed-out browser cannot retain the
            // previous account's custody in this mounted page.
            setUserId(null);
            setAccessToken(null);
            setIsVip(false);
            setUserDiamonds(0);
            setUserProgress({ highestLevel: 0 });
        }
        // Load settings from the shared 'trivia_settings' store that
        // /hub/trivia/settings now writes to (one settings system).
        try {
            const savedSettings = localStorage.getItem('trivia_settings');
            if (savedSettings) {
                const parsed = JSON.parse(savedSettings) || {};
                delete parsed.showPanel;
                // `audio` is owned by triviaAudio (mirror effect above) — a
                // stale copy in this blob would silently un-mute the player.
                delete parsed.audio;
                setSettings(prev => ({ ...prev, ...parsed }));
            }
        } catch (e) { console.warn("[survival-game.js]", e); }
        settingsLoadedRef.current = true;
    }, [avatarUser?.id, authLoading]);

    // Realtime: Sync diamond balance when it changes externally
    useEffect(() => {
        if (!userId) return;
        const _ch = supabase
            .channel(`trivia-survival:${userId}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles', filter: `id=eq.${userId}` }, async () => {
                const operationScope = accountOperationScopeRef.current.capture();
                if (operationScope.identity !== userId) return;
                try {
                    const { data } = await readOwnProfile(supabase, 'diamonds', { expectId: userId });
                    if (!accountOperationScopeRef.current.isCurrent(operationScope)) return;
                    if (data) setUserDiamonds(data.diamonds || 0);
                } catch (e) {
                    console.warn('[Survival] Realtime diamond refresh failed:', e);
                }
            })
            .subscribe();
        return () => { supabase.removeChannel(_ch); };
    }, [userId]);

    useEffect(() => {
        if (settings.timerEnabled === false) {
            timer.setIsTimerRunning(false);
            setScreenShake(false);
            lastHeartbeatTickRef.current = null;
        }
    }, [settings.timerEnabled, timer.setIsTimerRunning]);

    useEffect(() => {
        if (typeof window === 'undefined') return undefined;
        const onPrefSync = (event) => {
            if (event?.type === 'storage' && event.key && event.key !== TRIVIA_RUNTIME_SETTINGS_KEY) return;
            try {
                const raw = event?.detail || JSON.parse(localStorage.getItem(TRIVIA_RUNTIME_SETTINGS_KEY) || '{}');
                if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
                    setSettings(prev => ({
                        ...prev,
                        ...(typeof raw.timerEnabled === 'boolean' ? { timerEnabled: raw.timerEnabled } : {}),
                        ...(typeof raw.haptics === 'boolean' ? { haptics: raw.haptics } : {}),
                        ...(typeof raw.screenShake === 'boolean' ? { screenShake: raw.screenShake } : {}),
                        ...(typeof raw.intensity === 'string' ? { intensity: raw.intensity } : {}),
                    }));
                }
            } catch {}
        };
        window.addEventListener('storage', onPrefSync);
        window.addEventListener(TRIVIA_PREFERENCES_EVENT, onPrefSync);
        return () => {
            window.removeEventListener('storage', onPrefSync);
            window.removeEventListener(TRIVIA_PREFERENCES_EVENT, onPrefSync);
        };
    }, []);

    // Save settings to localStorage when changed. Merged so this page never
    // clobbers keys owned by the settings page (difficulty / timerEnabled / ...).
    // Guarded by settingsLoadedRef so initial default state never wipes saved prefs.
    useEffect(() => {
        if (!settingsLoadedRef.current) return;
        try {
            let existing = {};
            try { existing = JSON.parse(localStorage.getItem('trivia_settings') || '{}') || {}; } catch (e) { existing = {}; }
            const ownedPersistable = {
                haptics: settings.haptics,
                screenShake: settings.screenShake,
                intensity: settings.intensity,
                soundEffects: settings.audio,
            };
            localStorage.setItem('trivia_settings', JSON.stringify({ ...existing, ...ownedPersistable }));
            notifyTriviaPreferenceRuntime();
        } catch (e) { console.warn("[survival-game.js]", e); }
    }, [settings.haptics, settings.screenShake, settings.intensity, settings.audio]);

    // Unmount-only cleanup for the question-advance timeout.
    //
    // This used to live in the per-tick side-effect cleanup below. That effect
    // re-runs on every timer tick / showResult flip, so its PREVIOUS cleanup
    // cancelled the 1200ms/1500ms advance timeout that selectAnswer/handleTimeOut
    // had just scheduled — the level froze on the revealed answer and never
    // advanced or evaluated. Clearing it only on unmount fixes the soft-lock.
    useEffect(() => {
        return () => {
            if (answerTimeoutRef.current) clearTimeout(answerTimeoutRef.current);
            if (actionErrorTimerRef.current) clearTimeout(actionErrorTimerRef.current);
            if (shareStatusTimeoutRef.current) clearTimeout(shareStatusTimeoutRef.current);
        };
    }, []);

    // Visibility-based timer pause (when user leaves app/tab)
    // Hook stops the countdown; page only sets isPaused so resume overlay appears.
    useEffect(() => {
        const handleVisibilityChange = () => {
            if (document.hidden && gameState === 'playing' && timer.isTimerRunning) setIsPaused(true);
        };
        document.addEventListener('visibilitychange', handleVisibilityChange);
        return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
    }, [gameState, timer.isTimerRunning]);

    // Side-effects only — reacts to timer.timeLeft ticks for haptics and screenShake.
    // triviaAudio.clockHeartbeatTick below owns the single global-mute-respecting heartbeat.
    useEffect(() => {
        if (settings.timerEnabled === false || !timer.isTimerRunning || trivia.showResult || reduceMotion || isPaused) {
            setScreenShake(false);
            return;
        }

        const t = timer.timeLeft;

        // Haptic feedback routed through triggerTriviaHaptic so global haptics preference is honored
        if (settings.haptics && t <= 8 && t > 0) {
            triggerTriviaHaptic(t <= 3 ? 'wrong' : 'tap');
        }

        // Screen shake at 3 seconds (if enabled)
        if (settings.screenShake && t <= 3 && t > 0) setScreenShake(true);
        else setScreenShake(false);
    }, [settings.timerEnabled, timer.isTimerRunning, trivia.showResult, timer.timeLeft, settings.haptics, settings.screenShake, reduceMotion, isPaused]);

    // Single rising 5-second Millionaire heartbeat pulse (honors global mute, reduced motion, shot-clock preference & local audio setting)
    useEffect(() => {
        if (settings.timerEnabled === false || gameState !== 'playing' || isPaused || !timer.isTimerRunning || trivia.showResult || timer.timeLeft <= 0) {
            lastHeartbeatTickRef.current = null;
            return;
        }
        if (!reduceMotion && settings.audio && timer.timeLeft <= 5 && lastHeartbeatTickRef.current !== timer.timeLeft) {
            lastHeartbeatTickRef.current = timer.timeLeft;
            triviaAudio.clockHeartbeatTick(timer.timeLeft);
        }
    }, [settings.timerEnabled, gameState, isPaused, timer.isTimerRunning, trivia.showResult, timer.timeLeft, reduceMotion, settings.audio]);

    // Handle timeout - recorded server-side as a skip (displayIndex -1),
    // which session-answer grades as wrong, so the verdict path counts the
    // miss and reveals the correct answer exactly like a wrong tap.
    function handleTimeOut() {
        timer.setIsTimerRunning(false);
        setScreenShake(false);
        if (authLoading) return;
        if (settingsRef.current?.timerEnabled === false) return;
        if (!reduceMotion && settings.haptics) triggerTriviaHaptic('wrong');
        gradeAnswer(-1);
    }

    function holdExpiredQuestionForRetry(questionId, roster = questions, message = null) {
        const retryIndex = roster.findIndex(question => question?.id === questionId);
        if (retryIndex < 0) return false;
        setCurrentQuestionIndex(retryIndex);
        setVerdict(null);
        trivia.reset();
        setSkipUsedThisQuestion(false);
        setTimeoutRetryQuestionId(questionId);
        setIsTimeoutRetrying(false);
        setIsPaused(false);
        answerLockRef.current = true;
        timer.setIsTimerRunning(false);
        setActionError(message || 'Time Expired. Confirm This Exact Expired Answer With The Server Before Play Can Continue.');
        return true;
    }

    function retryExpiredQuestion() {
        gradeAnswer(-1, { allowPendingTimeoutRetry: true });
    }

    function leaveRetiredLevel(error) {
        if (!isRetiredTriviaRunError(error)) return false;
        serverRun.reset();
        answerLockRef.current = false;
        lifelineBusyRef.current = false;
        sessionAnswersRef.current = [];
        verdictsRef.current = new Map();
        serverResultRef.current = null;
        savePhaseRef.current = 0;
        setQuestions([]);
        setTimeoutRetryQuestionId(null);
        setIsTimeoutRetrying(false);
        setSkipUsedThisQuestion(false);
        setActionError(null);
        setSaveErrorPayload(null);
        setSettlementResult(null);
        setLastLevelAwarded(null);
        streakRef.current = 0;
        setStreak(0);
        setIsPaused(false);
        setGameState('lobby');
        setLevelLoadError('That Server Level Is Closed Or Expired. Its Custody Was Retired; Start A Fresh Level.');
        timer.setIsTimerRunning(false);
        return true;
    }

    async function loadUserDiamonds(
        uid,
        request = accountLoadRef.current,
        operationScope = accountOperationScopeRef.current.capture(),
    ) {
        try {
            const { data } = await readOwnProfile(supabase, 'diamonds', { expectId: uid });
            if (request !== accountLoadRef.current
                || !accountOperationScopeRef.current.isCurrent(operationScope)) return;
            if (data) setUserDiamonds(data.diamonds || 0);
        } catch (e) {
            if (!accountOperationScopeRef.current.isCurrent(operationScope)) return;
            console.warn('[Survival] Diamond balance load failed:', e);
        }
    }

    async function loadUserProgress(
        uid,
        request = accountLoadRef.current,
        operationScope = accountOperationScopeRef.current.capture(),
    ) {
        try {
            const { data } = await supabase
                .from('survival_progress')
                .select('highest_level, last_played')
                .eq('user_id', uid)
                .maybeSingle();
            if (request !== accountLoadRef.current
                || !accountOperationScopeRef.current.isCurrent(operationScope)) return;
            if (data) {
                setUserProgress({ highestLevel: data.highest_level || 0 });
            }
        } catch (e) {
            if (!accountOperationScopeRef.current.isCurrent(operationScope)) return;
            console.warn('[App] Handled exception:', e?.message || e);
        }
    }

    async function resumeServerLevel() {
        if (isStartingRef.current) return;
        if (!userId) {
            router.push('/auth/login?redirect=/hub/trivia/survival-game');
            return;
        }
        const operationScope = accountOperationScopeRef.current.capture();
        if (operationScope.identity !== userId) return;
        const startOperation = { operationScope };
        isStartingRef.current = true;
        startOperationRef.current = startOperation;
        setIsLoading(true);
        setLevelLoadError(null);
        setGameState('loading_level');
        try {
            let resumed = await serverRun.resume({ count: QUESTIONS_PER_LEVEL });
            if (!accountOperationScopeRef.current.isCurrent(operationScope)) return;
            const recoveredLevel = authoritativeSurvivalLevel(
                resumed?.survivalLevel ?? resumed?.settlement?.survivalLevel);
            if (recoveredLevel === null) throw new Error('survival_level_authority_missing');
            const recoveredConfig = LEVEL_CONFIG[recoveredLevel - 1];
            if (!resumed?.resumedSettlement
                && (!Number.isInteger(resumed?.requiredCorrect)
                    || resumed.requiredCorrect !== recoveredConfig.minCorrect)) {
                throw new Error('survival_level_authority_mismatch');
            }
            setCurrentLevel(recoveredLevel);
            writeRecoveredLevel(userId, recoveredLevel);

            if (resumed?.resumedSettlement && resumed.settlement) {
                const settled = resumed.settlement;
                const correct = authoritativeSurvivalCorrect(settled.correct);
                if (correct === null) throw new Error('survival_score_authority_missing');
                const awarded = Math.max(0, Number(settled.diamondsAwarded) || 0);
                const passedRecovered = correct >= recoveredConfig.minCorrect;
                serverResultRef.current = settled;
                setSettlementResult(settled);
                survivalParentSessionRef.current = passedRecovered ? (settled.sessionId || null) : null;
                correctCountRef.current = correct;
                setCorrectCount(correct);
                setLastLevelAwarded(awarded);
                setTotalDiamondsEarned(awarded);
                setGameState(passedRecovered
                    ? (recoveredLevel >= LEVEL_CONFIG.length ? 'victory' : 'levelComplete')
                    : 'gameOver');
                return;
            }

            // A reload can occur after the shot clock expired but before the
            // binding -1 receipt reached the browser. Replay that exact,
            // account/session-scoped mutation before gameplay is enabled.
            let timeoutReplayFailure = null;
            let timeoutReplayTerminal = false;
            const pendingTimeoutQuestionId = resumed?.pendingTimeoutQuestionId;
            if (typeof pendingTimeoutQuestionId === 'string') {
                try {
                    const receipt = await serverRun.answer({
                        questionId: pendingTimeoutQuestionId,
                        displayIndex: -1,
                    });
                    if (!accountOperationScopeRef.current.isCurrent(operationScope)) return;
                    resumed = {
                        ...resumed,
                        pendingTimeoutQuestionId: null,
                        terminalFailureCount: Number.isInteger(receipt?.terminalFailureCount)
                            ? receipt.terminalFailureCount
                            : resumed.terminalFailureCount,
                        runMissLimitReached: typeof receipt?.runMissLimitReached === 'boolean'
                            ? receipt.runMissLimitReached
                            : resumed.runMissLimitReached,
                        questions: (Array.isArray(resumed.questions) ? resumed.questions : []).map(question => (
                            question?.id === pendingTimeoutQuestionId
                                ? {
                                    ...question,
                                    state: 'answered',
                                    answerState: {
                                        storedDisplayIndex: -1,
                                        wasCorrect: receipt?.wasCorrect === true,
                                        correctDisplayIndex: Number.isInteger(receipt?.correctDisplayIndex)
                                            ? receipt.correctDisplayIndex
                                            : -1,
                                        outcome: receipt?.outcome || 'skip',
                                        explanation: typeof receipt?.explanation === 'string' ? receipt.explanation : null,
                                        ...(receipt?.voided === true ? { voided: true } : {}),
                                    },
                                }
                                : question
                        )),
                    };
                } catch (error) {
                    if (!accountOperationScopeRef.current.isCurrent(operationScope)
                        || isStaleAccountOperation(error)) return;
                    const code = error?.payload?.error || error?.code || error?.message;
                    if (code === 'run_miss_limit_reached') {
                        timeoutReplayTerminal = true;
                        resumed = {
                            ...resumed,
                            terminalFailureCount: Number.isInteger(error?.payload?.terminalFailureCount)
                                ? error.payload.terminalFailureCount
                                : resumed.terminalFailureCount,
                            runMissLimitReached: true,
                        };
                    } else {
                        timeoutReplayFailure = {
                            questionId: code === 'position_out_of_order'
                                && typeof error?.payload?.priorQuestionId === 'string'
                                ? error.payload.priorQuestionId
                                : pendingTimeoutQuestionId,
                            message: code === 'position_out_of_order'
                                ? 'An Earlier Expired Question Still Needs Server Confirmation. Confirm It Before The Level Resumes.'
                                : 'The Expired Answer Is Still Waiting For Server Confirmation. Retry It To Resume This Level.',
                        };
                    }
                }
            }

            const resumedQuestions = Array.isArray(resumed?.questions) ? resumed.questions : [];
            if (resumedQuestions.length < QUESTIONS_PER_LEVEL) throw new Error('resume_questions_missing');
            if (!Number.isInteger(resumed?.terminalFailureCount)
                || resumed.terminalFailureCount < 0
                || typeof resumed?.runMissLimitReached !== 'boolean') {
                throw new Error('resume_run_boundary_missing');
            }
            const projection = projectPhase9Recovery(resumedQuestions, {
                countPaidSkipsAsWrong: true,
                authoritativeFailureCount: resumed.terminalFailureCount,
            });
            const restoredVerdicts = new Map();
            resumedQuestions.forEach((question, index) => {
                if (projection.verdicts[index]) restoredVerdicts.set(question.id, projection.verdicts[index]);
            });
            setQuestions(resumedQuestions);
            sessionAnswersRef.current = projection.recordedAnswers;
            verdictsRef.current = restoredVerdicts;
            correctCountRef.current = projection.correctCount;
            incorrectCountRef.current = projection.wrongCount;
            streakRef.current = 0;
            setStreak(0);
            setCorrectCount(projection.correctCount);
            setIncorrectCount(projection.wrongCount);
            setCurrentQuestionIndex(Math.min(projection.questionIndex, resumedQuestions.length - 1));
            setVerdict(null);
            setSettlementResult(null);
            setLastLevelAwarded(null);
            setLifelinesUsedThisLevel(Math.min(
                MAX_LIFELINES_PER_LEVEL,
                Math.max(0, Number(resumed.paidSkipCount) || 0),
            ));
            setSkipUsedThisQuestion(false);
            setIsPaused(false);
            startTimeRef.current = Date.now();

            if (timeoutReplayFailure) {
                if (!holdExpiredQuestionForRetry(
                    timeoutReplayFailure.questionId,
                    resumedQuestions,
                    timeoutReplayFailure.message,
                )) throw new Error('resume_timeout_question_missing');
                setGameState('playing');
                return;
            }

            setTimeoutRetryQuestionId(null);
            setIsTimeoutRetrying(false);
            answerLockRef.current = false;
            trivia.reset();
            resetShotClock();

            const remaining = resumedQuestions.length - projection.questionIndex;
            if (timeoutReplayTerminal || projection.complete || resumed.runMissLimitReached === true
                || projection.correctCount + remaining < recoveredConfig.minCorrect) {
                setGameState('saving_progress');
                await saveLevelResult(operationScope, recoveredLevel);
            } else {
                setGameState('playing');
            }
        } catch (error) {
            if (!accountOperationScopeRef.current.isCurrent(operationScope)
                || isStaleAccountOperation(error)) return;
            console.warn('[Survival] Resume failed:', error?.message || error);
            setLevelLoadError(startErrorMessage(error, 'Could Not Resume This Account-Scoped Level. Check Your Connection And Try Again.'));
            setGameState('lobby');
        } finally {
            if (startOperationRef.current === startOperation) {
                startOperationRef.current = null;
                isStartingRef.current = false;
                if (accountOperationScopeRef.current.isCurrent(operationScope)) setIsLoading(false);
            }
        }
    }

    async function startLevel(level) {
        const forceNew = forceNewLevelRef.current;
        forceNewLevelRef.current = false;
        if (!userId) {
            setLevelLoadError('Please Sign In To Play Survival Trivia.');
            setGameState('lobby');
            return;
        }
        if (!forceNew && serverRun.hasRecoverableSession) return resumeServerLevel();
        if (isStartingRef.current) return;
        const operationScope = accountOperationScopeRef.current.capture();
        if (operationScope.identity !== (userId || null)) return;
        const startOperation = { operationScope };
        isStartingRef.current = true;
        startOperationRef.current = startOperation;
        try {
        setLevelLoadError(null);
        setCurrentLevel(level);
        // A level-one retry keeps the settled parent id so the server can
        // recognise it as the same run. A true new run arrives with no parent.

        // Reset the per-level save pipeline. A stale phase or settlement from
        // the previous level would make this level skip its own submit and
        // re-report the old numbers.
        savePhaseRef.current = 0;
        serverResultRef.current = null;
        setSettlementResult(null);
        sessionAnswersRef.current = [];
        verdictsRef.current = new Map();
        setSaveErrorPayload(null);

        // Open the level's server session BEFORE any charge, so a start
        // failure can never eat an entry fee. The served questions are used
        // VERBATIM - their options are already permuted into grading order,
        // so reshuffling them would break the display-index mapping the
        // grader uses. The 60-day non-repeat exclusion now lives server-side
        // in session-start (each settled level writes its questions into
        // trivia_user_question_history before the next level starts).
        setQuestions([]);
        setGameState('loading_level');
        let served;
        setIsLoading(true);
        try {
            served = await serverRun.start({
                count: QUESTIONS_PER_LEVEL,
                difficulty: LEVEL_CONFIG[level - 1].difficulty,
                parentSessionId: survivalParentSessionRef.current,
            });
            if (!accountOperationScopeRef.current.isCurrent(operationScope)) return;
        } catch (e) {
            console.warn('[Survival] Server session start failed:', e?.message || e);
            if (!accountOperationScopeRef.current.isCurrent(operationScope)
                || isStaleAccountOperation(e)) return;
            // A 402 is the balance gate, not a connection problem: show the
            // Not Enough Diamonds state alone instead of both messages.
            if (e?.status === 402) {
                setShowOutOfDiamonds(true);
                setGameState('lobby');
                return;
            }
            setLevelLoadError(startErrorMessage(e, 'We Could Not Load This Level. Please Check Your Connection And Try Again.'));
            setGameState('lobby');
            return;
        } finally {
            if (accountOperationScopeRef.current.isCurrent(operationScope)) setIsLoading(false);
        }
        // A SHORT set is a load failure too: the level grades against
        // minCorrect out of QUESTIONS_PER_LEVEL, so entering with fewer
        // questions than the denominator is unwinnable by construction.
        // Preserve custody because the server may already have charged this
        // session; retry re-adopts the same entry instead of starting another.
        if (!served || !Array.isArray(served.questions) || served.questions.length < QUESTIONS_PER_LEVEL) {
            setLevelLoadError('We Could Not Confirm A Full Set For This Level. Retry This Same Entry Request.');
            setGameState('lobby');
            return;
        }

        const servedLevel = authoritativeSurvivalLevel(served.survivalLevel);
        if (servedLevel === null
            || !Number.isInteger(served.requiredCorrect)
            || served.requiredCorrect !== LEVEL_CONFIG[servedLevel - 1].minCorrect) {
            setLevelLoadError('The Server Could Not Confirm This Level Boundary. Resume This Same Entry To Recover It Safely.');
            setGameState('lobby');
            return;
        }
        setCurrentLevel(servedLevel);
        if (Number.isFinite(served.newBalance)) setUserDiamonds(served.newBalance);
        if (served.entryState === 'charged' && served.entryCost > 0) {
            busEmit.diamondsSpent(served.entryCost, 'Survival entry');
        }
        setQuestions(served.questions);
        writeRecoveredLevel(userId, servedLevel);
        setCurrentQuestionIndex(0);
        setCorrectCount(0);
        setIncorrectCount(0);
        correctCountRef.current = 0;
        incorrectCountRef.current = 0;
        streakRef.current = 0;
        setStreak(0);
        setIsPaused(false);
        trivia.reset();
        setVerdict(null);
        answerLockRef.current = false;
        setLastLevelAwarded(null);
        setSkipUsedThisQuestion(false);
        setTimeoutRetryQuestionId(null);
        setIsTimeoutRetrying(false);
        setActionError(null);
        setLifelinesUsedThisLevel(Math.min(
            MAX_LIFELINES_PER_LEVEL,
            Math.max(0, Number(served.paidSkipCount) || 0),
        ));
        setScreenShake(false);
        setGameState('playing');
        resetShotClock();
        startTimeRef.current = Date.now();
        } finally {
            if (startOperationRef.current === startOperation) {
                startOperationRef.current = null;
                isStartingRef.current = false;
            }
        }
    }

    // The server atomically derives VIP/price, locks the level, enforces the
    // three-skip cap, posts the Diamond debit (when owed), records the binding
    // -1 answer and returns one immutable receipt. Retrying this exact
    // session/question replays that receipt without another debit.
    async function useSkipQuestion() {
        if (trivia.showResult || skipUsedThisQuestion || answerLockRef.current) return;
        const operationScope = accountOperationScopeRef.current.capture();
        if (operationScope.identity !== (userId || null)) return;
        const question = questions[currentQuestionIndex];
        const sessionId = serverRun.sessionId;
        if (!question?.id || !sessionId) return;
        if (lifelinesUsedThisLevel >= MAX_LIFELINES_PER_LEVEL) {
            // Lifeline limit reached — silently prevent
            return;
        }
        // FIX(audit #8): synchronous lock BEFORE the awaited charge — the state
        // guards above don't re-render fast enough to stop a double-tap, which
        // charged twice and skipped two questions.
        if (lifelineBusyRef.current) return;
        const lifelineOperation = { operationScope };
        lifelineBusyRef.current = true;
        lifelineOperationRef.current = lifelineOperation;
        answerLockRef.current = true;
        setSkipUsedThisQuestion(true);
        timer.setIsTimerRunning(false);
        let completed = false;
        try {
            const skipReceipt = await serverRun.paidSkip({ questionId: question.id });
            if (!accountOperationScopeRef.current.isCurrent(operationScope)) return;
            if (!skipReceipt || skipReceipt.storedDisplayIndex !== -1
                || skipReceipt.outcome !== 'skip'
                || !Number.isInteger(skipReceipt.paidSkipCount)
                || skipReceipt.paidSkipCount < 1
                || skipReceipt.paidSkipCount > MAX_LIFELINES_PER_LEVEL
                || !Number.isInteger(skipReceipt.terminalFailureCount)
                || skipReceipt.terminalFailureCount < 0
                || typeof skipReceipt.runMissLimitReached !== 'boolean') {
                throw new Error('paid_skip_not_recorded');
            }
            setUserDiamonds(skipReceipt.newBalance);
            // `vip`/`entitlementWasVip` describe the original immutable
            // transaction. The separately locked profile projection is the
            // only receipt field that may update the current membership UI.
            setIsVip(skipReceipt.currentVipEligible === true);
            if (skipReceipt.newlyCharged && skipReceipt.diamondsCharged > 0) {
                busEmit.diamondsSpent(skipReceipt.diamondsCharged, 'trivia_lifeline');
            }
            if (!sessionAnswersRef.current.some(answer => answer.questionId === question.id)) {
                sessionAnswersRef.current.push({ questionId: question.id, displayIndex: -1 });
            }
            setLifelinesUsedThisLevel(skipReceipt.paidSkipCount);
            incorrectCountRef.current = skipReceipt.terminalFailureCount;
            setIncorrectCount(incorrectCountRef.current);

            completed = true;

            // A confirmed paid skip consumes one of the fixed 20 scoring
            // positions as non-correct. Apply the same mathematical terminal
            // boundary as a wrong answer so the browser never advances into a
            // question the server has already made unreachable.
            const levelLength = questions.length || QUESTIONS_PER_LEVEL;
            const remainingQuestions = levelLength - currentQuestionIndex - 1;
            const maxPossibleCorrect = correctCountRef.current + remainingQuestions;
            if (skipReceipt.runMissLimitReached === true
                || currentQuestionIndex + 1 >= levelLength
                || maxPossibleCorrect < LEVEL_CONFIG[currentLevel - 1].minCorrect) {
                setGameState('saving_progress');
                saveLevelResult(operationScope);
            } else {
                advanceToNextQuestion();
            }
        } catch (error) {
            if (!accountOperationScopeRef.current.isCurrent(operationScope)
                || isStaleAccountOperation(error)) return;
            console.warn('[Survival] Paid skip record failed:', error?.message || error);
            const code = error?.payload?.error || error?.code || error?.message;
            if (leaveRetiredLevel(error)) {
                completed = true;
                return;
            }
            if (Number.isInteger(error?.payload?.newBalance)) {
                setUserDiamonds(error.payload.newBalance);
            }
            if (Number.isInteger(error?.payload?.paidSkipCount)) {
                setLifelinesUsedThisLevel(Math.min(MAX_LIFELINES_PER_LEVEL, error.payload.paidSkipCount));
            }
            if (Number.isInteger(error?.payload?.terminalFailureCount)) {
                incorrectCountRef.current = Math.max(0, error.payload.terminalFailureCount);
                setIncorrectCount(incorrectCountRef.current);
            }
            if (code === 'position_out_of_order') {
                completed = true;
                const priorQuestionId = typeof error?.payload?.priorQuestionId === 'string'
                    ? error.payload.priorQuestionId
                    : null;
                if (!priorQuestionId || !holdExpiredQuestionForRetry(
                    priorQuestionId,
                    questions,
                    'An Earlier Expired Question Still Needs Server Confirmation Before A Paid Skip Can Be Used.',
                )) {
                    setTimeoutRetryQuestionId(null);
                    setIsTimeoutRetrying(false);
                    answerLockRef.current = true;
                    timer.setIsTimerRunning(false);
                    setActionError('The Server Requested An Earlier Question That Is Missing From This Level. Reload And Resume The Same Level Before Continuing.');
                }
            } else if (error?.status === 402 || code === 'insufficient_diamonds') {
                setShowOutOfDiamonds(true);
                setActionError(null);
            } else if (code === 'paid_skip_limit_reached') {
                setActionError('The Server-Verified Three-Skip Limit Has Been Reached For This Level.');
            } else if (code === 'run_miss_limit_reached') {
                completed = true;
                setActionError(null);
                setGameState('saving_progress');
                saveLevelResult(operationScope);
            } else {
                setActionError('The Skip Was Not Confirmed. Retry This Question; A Committed Receipt Cannot Charge Twice.');
            }
        } finally {
            if (!completed && accountOperationScopeRef.current.isCurrent(operationScope)) {
                answerLockRef.current = false;
                setSkipUsedThisQuestion(false);
                timer.setIsTimerRunning(true);
            }
            if (lifelineOperationRef.current === lifelineOperation) {
                lifelineOperationRef.current = null;
                lifelineBusyRef.current = false;
            }
        }
    }

    // Per-answer server grading. Lock the tap immediately, record it with
    // /api/trivia/session-answer (the first answer per question is BINDING
    // server-side), then reveal from the verdict. Positive-answer failures
    // unlock for another tap. A failed shot-clock
    // timeout never advances locally: its exact -1 mutation remains locked to
    // this question until the idempotent server receipt succeeds.
    async function gradeAnswer(displayIndex, { allowPendingTimeoutRetry = false } = {}) {
        const operationScope = accountOperationScopeRef.current.capture();
        if (operationScope.identity !== (userId || null)) return;
        const q = questions[currentQuestionIndex];
        if (!q || typeof q.id !== 'string') return;
        const pendingTimeoutId = timeoutRetryQuestionId || serverRun.pendingTimeoutQuestionId;
        const retryingTimeout = displayIndex === -1
            && allowPendingTimeoutRetry
            && pendingTimeoutId === q.id;
        if (answerOperationRef.current) return;
        if ((answerLockRef.current && !retryingTimeout) || trivia.showResult) return;
        const answerOperation = { operationScope };
        answerOperationRef.current = answerOperation;
        answerLockRef.current = true;
        timer.setIsTimerRunning(false);
        if (displayIndex === -1) {
            setTimeoutRetryQuestionId(q.id);
            setIsTimeoutRetrying(true);
        }
        if (displayIndex >= 0) {
            trivia.setSelectedAnswer(displayIndex); // instant visual lock on the tap
            triviaAudio.finalAnswerLock();
            triggerTriviaHaptic('lock');
        }
        try {
            const v = await serverRun.answer({ questionId: q.id, displayIndex });
            if (!accountOperationScopeRef.current.isCurrent(operationScope)) return;
            if (displayIndex === -1) {
                setTimeoutRetryQuestionId(null);
                setIsTimeoutRetrying(false);
                setActionError(null);
            }
            applyVerdict(q, displayIndex, v, operationScope);
        } catch (e) {
            if (!accountOperationScopeRef.current.isCurrent(operationScope)
                || isStaleAccountOperation(e)) return;
            console.warn('[Survival] Answer grading failed:', e?.message || e);
            const code = e?.payload?.error || e?.code || e?.message;
            if (leaveRetiredLevel(e)) return;
            if (Number.isInteger(e?.payload?.terminalFailureCount)) {
                incorrectCountRef.current = Math.max(0, e.payload.terminalFailureCount);
                setIncorrectCount(incorrectCountRef.current);
            }
            if (code === 'run_miss_limit_reached') {
                setTimeoutRetryQuestionId(null);
                setIsTimeoutRetrying(false);
                setGameState('saving_progress');
                saveLevelResult(operationScope);
            } else if (code === 'position_out_of_order') {
                const priorQuestionId = typeof e?.payload?.priorQuestionId === 'string'
                    ? e.payload.priorQuestionId
                    : null;
                if (!priorQuestionId || !holdExpiredQuestionForRetry(
                    priorQuestionId,
                    questions,
                    'An Earlier Expired Question Still Needs Server Confirmation. Confirm It Before Returning To This Question.',
                )) {
                    setTimeoutRetryQuestionId(null);
                    setIsTimeoutRetrying(false);
                    answerLockRef.current = true;
                    timer.setIsTimerRunning(false);
                    setActionError('The Server Requested An Earlier Question That Is Missing From This Level. Reload And Resume The Same Level Before Continuing.');
                }
            } else if (displayIndex < 0) {
                // Fail closed on the same expired question. The hook retained
                // its durable pendingTimeoutQuestionId before transport, so
                // this explicit retry can safely replay the exact -1 write.
                holdExpiredQuestionForRetry(q.id);
            } else {
                // Unlock and let the player re-tap; give the shot clock back.
                trivia.setSelectedAnswer(null);
                answerLockRef.current = false;
                setActionError('Could Not Submit That Answer. Please Tap It Again.');
                if (actionErrorTimerRef.current) clearTimeout(actionErrorTimerRef.current);
                actionErrorTimerRef.current = setTimeout(() => {
                    actionErrorTimerRef.current = null;
                    if (accountOperationScopeRef.current.isCurrent(operationScope)) setActionError(null);
                }, 3000);
                timer.setIsTimerRunning(true);
            }
        } finally {
            if (answerOperationRef.current === answerOperation) answerOperationRef.current = null;
        }
    }

    // Side effects that used to key off the client-held correct_index now key
    // off the server verdict. Zero answer-key reads in the play path.
    function applyVerdict(q, displayIndex, v, operationScope) {
        if (!accountOperationScopeRef.current.isCurrent(operationScope)) return;
        setVerdict(v);
        trivia.setShowResult(true);
        sessionAnswersRef.current.push({ questionId: q.id, displayIndex });
        // Kept for the post-level review panel (question text + revealed
        // correct option) - the submit's perQuestion drives history instead.
        verdictsRef.current.set(q.id, v);

        const hasAuthoritativeFailureCount = Number.isInteger(v?.terminalFailureCount)
            && v.terminalFailureCount >= 0;
        if (hasAuthoritativeFailureCount) {
            incorrectCountRef.current = v.terminalFailureCount;
            setIncorrectCount(incorrectCountRef.current);
        }

        const config = LEVEL_CONFIG[currentLevel - 1];
        const levelLength = questions.length || QUESTIONS_PER_LEVEL;
        const remainingQuestions = levelLength - currentQuestionIndex - 1;

        if (v?.wasCorrect === true) {
            correctCountRef.current += 1;
            streakRef.current += 1;
            setCorrectCount(correctCountRef.current);
            setStreak(streakRef.current);
            if (streakRef.current > 0 && streakRef.current % 5 === 0) {
                triviaAudio.milestoneFanfare();
                triggerTriviaHaptic('streak');
            } else {
                triviaAudio.dramaticRevealCorrect(streakRef.current);
                triggerTriviaHaptic(streakRef.current >= 3 ? 'streak' : 'correct');
            }
            busEmit.decisionCorrect(correctCountRef.current);
            const maxPossibleCorrect = correctCountRef.current + remainingQuestions;
            const isTerminal = v?.runMissLimitReached === true
                || currentQuestionIndex + 1 >= levelLength
                || maxPossibleCorrect < config.minCorrect;
            if (isTerminal || isTriviaAutoAdvanceEnabled()) {
                scheduleAdvanceOrSettle(1200, operationScope, v?.runMissLimitReached === true);
            }
        } else {
            if (!hasAuthoritativeFailureCount) incorrectCountRef.current += 1;
            streakRef.current = 0;
            setStreak(0);
            setIncorrectCount(incorrectCountRef.current);
            triviaAudio.dramaticRevealWrong();
            triggerTriviaHaptic('wrong');
            busEmit.decisionIncorrect(correctCountRef.current);
            if (isTriviaScreenShakeEnabled()) busEmit.screenShake('light');
            if (!v?.voided && userId && isValidTriviaUuid(q?.id)) {
                recordWrongAnswerIntoSpacedRepetition(userId, q.id, accessToken || getAccessToken());
            }
            const maxPossibleCorrect = correctCountRef.current + remainingQuestions;
            const isTerminal = v?.runMissLimitReached === true
                || currentQuestionIndex + 1 >= levelLength
                || maxPossibleCorrect < config.minCorrect;
            if (isTerminal) {
                scheduleAdvanceOrSettle(1500, operationScope, v?.runMissLimitReached === true);
            }
        }
    }

    function advanceOrSettleNow(operationScope = accountOperationScopeRef.current.capture(), forceTerminal = false) {
        if (answerTimeoutRef.current) {
            clearTimeout(answerTimeoutRef.current);
            answerTimeoutRef.current = null;
        }
        if (!accountOperationScopeRef.current.isCurrent(operationScope)) return;
        const config = LEVEL_CONFIG[currentLevel - 1];
        const levelLength = questions.length || QUESTIONS_PER_LEVEL;
        const remainingQuestions = levelLength - currentQuestionIndex - 1;
        const maxPossibleCorrect = correctCountRef.current + remainingQuestions;
        if (forceTerminal || verdict?.runMissLimitReached === true || currentQuestionIndex + 1 >= levelLength
            || maxPossibleCorrect < config.minCorrect) {
            setGameState('saving_progress');
            saveLevelResult(operationScope);
        } else {
            advanceToNextQuestion();
        }
    }

    // After the reveal: advance within the level, or settle the level when it
    // is finished OR mathematically unwinnable. The unwinnable early-out is
    // the most common fail path; settling it (rather than jumping straight to
    // gameOver) pays the per-correct reward for what WAS answered and records
    // history/scores through the same pipeline as a finished level.
    function scheduleAdvanceOrSettle(delayMs, operationScope, forceTerminal = false) {
        const config = LEVEL_CONFIG[currentLevel - 1];
        // Boundary from the ACTUAL loaded set, falling back to the constant
        // only if state is somehow empty.
        const levelLength = questions.length || QUESTIONS_PER_LEVEL;
        const remainingQuestions = levelLength - currentQuestionIndex - 1;
        const maxPossibleCorrect = correctCountRef.current + remainingQuestions;
        const isTerminal = forceTerminal || currentQuestionIndex + 1 >= levelLength || maxPossibleCorrect < config.minCorrect;

        if (answerTimeoutRef.current) clearTimeout(answerTimeoutRef.current);
        answerTimeoutRef.current = setTimeout(() => {
            answerTimeoutRef.current = null;
            if (!accountOperationScopeRef.current.isCurrent(operationScope)) return;
            if (!isTerminal && typeof document !== 'undefined' && document.querySelector('[role="dialog"][aria-modal="true"]')) {
                return;
            }
            if (isTerminal) {
                setGameState('saving_progress');
                saveLevelResult(operationScope);
            } else {
                advanceToNextQuestion();
            }
        }, delayMs);
    }

    async function handleShareSurvivalResult() {
        const result = await shareResult({
            sessionId: serverResultRef.current?.sessionId,
            mode: 'Survival',
            score: correctCount,
            total: QUESTIONS_PER_LEVEL,
            diamonds: totalDiamondsEarned,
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

    function advanceToNextQuestion() {
        triviaAudio.questionSpotlightDeal();
        triggerTriviaHaptic('deal');
        setCurrentQuestionIndex(prev => prev + 1);
        trivia.reset();
        setVerdict(null);
        setSkipUsedThisQuestion(false);
        answerLockRef.current = false;
        resetShotClock();
    }

    const [saveErrorPayload, setSaveErrorPayload] = useState(null);
    const savePhaseRef = useRef(0); // 0=none, 1=settled, 2=progress, 3=history, 4=score
    // Server settlement result for the level, kept in a ref so a saving_error
    // retry re-uses the already-paid result instead of re-submitting a closed
    // session.
    const serverResultRef = useRef(null);

    useEffect(() => {
        if (['levelComplete', 'gameOver', 'victory'].includes(gameState)
            && serverResultRef.current?.sessionId) {
            serverRun.acknowledgeSettlement();
            if (userId) clearRecoveredLevel(userId);
        }
    }, [gameState, lastLevelAwarded, serverRun.acknowledgeSettlement, userId]);

    /**
     * Settle the level with the server and persist the results. Runs for
     * every way a level ends - pass, fail, unwinnable early-out, or a paid
     * skip on the last question. session-submit grades from the answers the
     * server stored at tap time, pays the engine's survival formula through
     * a locked RPC (per-correct with escalating multiplier, 60/session cap,
     * 80/day cap) and returns the authoritative correct count - the client
     * tally is only a provisional display until this resolves.
     */
    async function saveLevelResult(
        operationScope = accountOperationScopeRef.current.capture(),
        level = currentLevel,
    ) {
        if (!accountOperationScopeRef.current.isCurrent(operationScope)
            || operationScope.identity !== (userId || null)) return;
        const isCurrentAccountOperation = () => accountOperationScopeRef.current.isCurrent(operationScope);
        try {
            // Phase 1: settle this level's session server-side (only if not
            // already settled). Paid skips and timeouts were already bound
            // through session-answer and their displayIndex -1 receipts are
            // replayed against the fixed 20-question denominator.
            if (savePhaseRef.current < 1) {
                let submitted;
                if (!serverRun.sessionId && serverRun.hasRecoverableSession) {
                    const resumed = await serverRun.resume({ count: QUESTIONS_PER_LEVEL });
                    if (!resumed?.resumedSettlement || !resumed.settlement) {
                        throw new Error('survival_settlement_replay_missing');
                    }
                    submitted = resumed.settlement;
                } else {
                    submitted = await serverRun.submit(
                        sessionAnswersRef.current.map(a => ({
                            questionId: a.questionId,
                            displayIndex: a.displayIndex
                        }))
                    );
                }
                if (!isCurrentAccountOperation()) return;
                const submittedLevel = authoritativeSurvivalLevel(submitted?.survivalLevel);
                if (submittedLevel === null) throw new Error('survival_level_authority_missing');
                const submittedCorrect = authoritativeSurvivalCorrect(submitted?.correct);
                if (submittedCorrect === null) throw new Error('survival_score_authority_missing');
                const submittedConfig = LEVEL_CONFIG[submittedLevel - 1];
                const passedSubmitted = Boolean(submittedConfig) && submittedCorrect >= submittedConfig.minCorrect;
                serverResultRef.current = submitted;
                setSettlementResult(submitted);
                survivalParentSessionRef.current = passedSubmitted ? submitted.sessionId : null;
                setCurrentLevel(submittedLevel);
                writeRecoveredLevel(userId, submittedLevel);
                savePhaseRef.current = 1;

                // Local balance from the server's post-award number, with a
                // fresh profiles read as the fallback.
                if (Number.isFinite(submitted?.newBalance)) {
                    setUserDiamonds(submitted.newBalance);
                } else if (userId) {
                    const { data: profile } = await readOwnProfile(supabase, 'diamonds', { expectId: userId });
                    if (!isCurrentAccountOperation()) return;
                    if (profile) setUserDiamonds(profile.diamonds || 0);
                }

                const awardedNow = Number.isFinite(submitted?.diamondsAwarded) ? submitted.diamondsAwarded : 0;
                setLastLevelAwarded(awardedNow);
                // The running total advances by what the server ACTUALLY
                // credited - never by a client formula.
                setTotalDiamondsEarned(prev => prev + awardedNow);
                // Display-only cap detection: calculateDiamonds IS the
                // server's uncapped survival formula, so paying less than it
                // means the daily cap clipped this level. No client clamp is
                // applied anywhere - the server already did.
                const uncapped = calculateDiamonds('survival', submittedCorrect, QUESTIONS_PER_LEVEL);
                if (awardedNow < uncapped) setCapReachedThisRun(true);
                if (awardedNow > 0) {
                    busEmit.diamondsEarned(awardedNow, `Survival Level ${submittedLevel}`);
                    if (!reduceMotion) busEmit.celebration('confetti');
                }
            }

            const settled = serverResultRef.current || {};
            const settledLevel = authoritativeSurvivalLevel(settled.survivalLevel);
            if (settledLevel === null) throw new Error('survival_level_authority_missing');
            const serverCorrect = authoritativeSurvivalCorrect(settled.correct);
            if (serverCorrect === null) throw new Error('survival_score_authority_missing');
            const config = LEVEL_CONFIG[settledLevel - 1];
            setCurrentLevel(settledLevel);
            writeRecoveredLevel(userId, settledLevel);
            // The submit's `correct` is authoritative: if the client tally
            // and the server count disagree, the server wins.
            const passed = serverCorrect >= config.minCorrect;
            correctCountRef.current = serverCorrect;
            setCorrectCount(serverCorrect);

            // Phase 2: Upsert survival progress (pass only; only if not
            // already updated). Non-fatal: `survival_progress` is created by
            // no migration in this repo - throwing here would trap a player
            // who has ALREADY been paid in phase 1 inside a Retry loop that
            // could never succeed if the table is missing/mis-permissioned.
            if (savePhaseRef.current < 2) {
                if (passed && userId) {
                    const { error: progressErr } = await supabase
                        .from('survival_progress')
                        .upsert({
                            user_id: userId,
                            highest_level: Math.max(settledLevel, userProgress.highestLevel),
                            last_played: new Date().toISOString()
                        }, { onConflict: 'user_id' });
                    if (!isCurrentAccountOperation()) return;
                    if (progressErr) {
                        console.warn('[Survival] Progress upsert failed (non-fatal):', progressErr.message);
                    }
                    setUserProgress(prev => ({
                        ...prev,
                        highestLevel: Math.max(settledLevel, prev.highestLevel)
                    }));
                }
                savePhaseRef.current = 2;
            }

            // Settlement atomically finalized history, mastery and skip
            // telemetry from the binding server answers.
            savePhaseRef.current = Math.max(savePhaseRef.current, 3);

            // Phase 4: session-submit persisted the verified score atomically.
            if (savePhaseRef.current < 4) {
                savePhaseRef.current = 4;
            }

            // Success! Level saved — reset phase for the next level, and let
            // the SERVER's correct count decide pass/fail.
            if (!isCurrentAccountOperation()) return;
            setSaveErrorPayload(null);
            savePhaseRef.current = 0;
            if (passed) {
                setGameState(settledLevel >= LEVEL_CONFIG.length ? 'victory' : 'levelComplete');
            } else {
                setGameState('gameOver');
            }
        } catch (e) {
            if (!isCurrentAccountOperation() || isStaleAccountOperation(e)) return;
            console.warn('[Survival] Failed to save level result:', e);
            if (leaveRetiredLevel(e)) return;
            // Save failed (network drop) -> Provide Retry UI (savePhaseRef
            // preserves progress; serverResultRef keeps an already-paid
            // settlement so a retry never re-submits a closed session).
            setSaveErrorPayload({ level });
            setGameState('saving_error');
        }
    }

    // Retry function for network drops — resumes from where it left off
    const handleRetrySave = () => {
        setGameState('saving_progress');
        setSaveErrorPayload(null);
        saveLevelResult(); // savePhaseRef skips already-completed steps
    };

    function continueToNextLevel() {
        serverRun.acknowledgeSettlement();
        forceNewLevelRef.current = true;
        startLevel(currentLevel + 1);
    }

    function restartFromLevel(_level) {
        survivalParentSessionRef.current = null;
        setTotalDiamondsEarned(0);
        setCapReachedThisRun(false);
        serverRun.acknowledgeSettlement();
        forceNewLevelRef.current = true;
        startLevel(1);
    }

    function backToLobby() {
        router.push('/hub/trivia');
    }

    const config = LEVEL_CONFIG[currentLevel - 1];
    const livesRemaining = Math.max(0, (QUESTIONS_PER_LEVEL - config.minCorrect + 1) - incorrectCount);

    // Questions the player got wrong this level, with the right answer, for
    // the post-run review panel on the game-over screen. Built from the
    // per-tap server verdicts - the client holds no answer key, so a question
    // whose verdict never arrived (offline timeout) simply does not appear.
    const reviewMissed = questions
        .map((q) => ({ q, v: q && q.id != null ? verdictsRef.current.get(q.id) : undefined }))
        .filter(({ v }) => v && v.wasCorrect !== true)
        .map(({ q, v }, i) => ({
            id: q.id ?? `missed-${i}`,
            question: q.question,
            correctOption: (Array.isArray(q.options) && Number.isInteger(v.correctDisplayIndex) && v.correctDisplayIndex >= 0)
                ? q.options[v.correctDisplayIndex]
                : ''
        }));

    const activeTimeoutRetryQuestionId = timeoutRetryQuestionId || serverRun.pendingTimeoutQuestionId;
    const timeoutRetryRequired = gameState === 'playing'
        && Boolean(currentQuestion?.id)
        && activeTimeoutRetryQuestionId === currentQuestion.id;
    // The pill is a short painted slot (about eight characters at 375px);
    // longer state, balance and timer copy is printed on the glass below.
    const balanceLabel = !userId ? 'Sign In' : serverRun.hasRecoverableSession ? 'Resume' : isVip ? 'VIP' : 'Ready';
    const hasActiveContinuation = Boolean(survivalParentSessionRef.current) && userProgress.highestLevel > 0;
    const nextAvailableLevel = Math.min(userProgress.highestLevel + 1, LEVEL_CONFIG.length);
    const survivalCostLabel = isVip ? 'VIP Free' : `${formatTriviaDisplayNumber(GAME_ENTRY_COST)} Diamonds`;
    const startNewRunLabel = `Start New Run (Level 1) - ${survivalCostLabel}`;
    const stateLabel = showOutOfDiamonds
        ? 'Balance'
        : gameState === 'playing' && isPaused
            ? 'Paused'
            : {
                lobby: balanceLabel,
                loading_level: 'Dealing',
                playing: timeoutRetryRequired ? 'Confirm' : `Level ${formatTriviaDisplayNumber(currentLevel)}`,
                saving_progress: 'Saving',
                saving_error: 'Retry',
                levelComplete: 'Cleared',
                gameOver: 'Failed',
                victory: 'Victory',
            }[gameState] || balanceLabel;

    const resumeGame = () => {
        setIsPaused(false);
        if (settingsRef.current?.timerEnabled !== false) {
            timer.setIsTimerRunning(true);
        }
    };

    const pauseGame = () => {
        if (gameState !== 'playing') return;
        timer.setIsTimerRunning(false);
        setIsPaused(true);
    };

    const primaryAction = showOutOfDiamonds
        ? { label: 'Get Diamonds', onClick: () => router.push('/hub/diamond-store') }
        : gameState === 'playing' && isPaused
            ? { label: 'Resume Game', onClick: resumeGame }
            : gameState === 'lobby'
                ? !userId
                    ? { label: 'Sign In To Play', onClick: () => router.push('/auth/login?redirect=/hub/trivia/survival-game') }
                    : serverRun.hasRecoverableSession
                        ? { label: 'Resume Saved Level', onClick: resumeServerLevel, disabled: isLoading }
                        : hasActiveContinuation
                            ? {
                                label: `Continue From Level ${formatTriviaDisplayNumber(nextAvailableLevel)} (Free)`,
                                onClick: () => startLevel(nextAvailableLevel),
                                disabled: isLoading,
                                'aria-disabled': isLoading,
                            }
                            : {
                                label: startNewRunLabel,
                                onClick: () => startLevel(1),
                                disabled: isLoading,
                                'aria-disabled': isLoading,
                            }
                : gameState === 'playing'
                    ? timeoutRetryRequired
                        ? { label: isTimeoutRetrying ? 'Confirming Expired Answer' : 'Retry Expired Answer', onClick: retryExpiredQuestion, disabled: isTimeoutRetrying }
                        : { label: 'Pause Game', onClick: pauseGame }
                : gameState === 'saving_error'
                    ? { label: 'Retry Save', onClick: handleRetrySave }
                    : gameState === 'levelComplete'
                        ? {
                            // Short enough for the painted plate face at 375px.
                            label: `Play Level ${formatTriviaDisplayNumber(currentLevel + 1)}`,
                            onClick: continueToNextLevel,
                        }
                        : gameState === 'gameOver'
                            ? {
                                label: startNewRunLabel,
                                onClick: () => restartFromLevel(1),
                            }
                            : gameState === 'victory'
                                ? { label: 'Return To Trivia Hub', onClick: backToLobby }
                                : null;

    const secondaryAction = showOutOfDiamonds
        ? { label: 'Close', onClick: () => setShowOutOfDiamonds(false) }
        : gameState === 'lobby'
            ? { label: 'Back To Lobby', onClick: backToLobby }
            : gameState === 'levelComplete'
                ? { label: 'Save And Exit', onClick: backToLobby }
                : gameState === 'gameOver'
                    ? { label: 'Back To Lobby', onClick: backToLobby }
                    : null;

    const sessionShell = useTriviaSessionShell({
        userId,
        enabled: gameState === 'playing' && Boolean(currentQuestion),
        isPaused,
        showSettingsPanel,
        hasBlockingModal: showOutOfDiamonds,
    });
    const survivalLevelLength = questions.length || QUESTIONS_PER_LEVEL;
    const survivalTerminalAfterVerdict = Boolean(
        verdict?.runMissLimitReached === true
        || currentQuestionIndex + 1 >= survivalLevelLength
        || (correctCount + (survivalLevelLength - currentQuestionIndex - 1)) < config.minCorrect,
    );
    useTriviaKeyboardControls({
        enabled: sessionShell.keyboardActive && !isPaused && !showSettingsPanel,
        optionCount: currentQuestion?.options?.length || 0,
        canSelect: sessionShell.keyboardActive && !isPaused && !showSettingsPanel && trivia.selectedAnswer === null && !trivia.showResult && !timeoutRetryRequired,
        canAdvance: sessionShell.keyboardActive && !isPaused && !showSettingsPanel && trivia.showResult && !timeoutRetryRequired,
        onSelectOption: gradeAnswer,
        onAdvance: () => advanceOrSettleNow(),
    });

    const accountBoundaryPending = shouldGateAccountOwnedRender({
        loading: authLoading,
        resolvedIdentity: resolvedAccountId,
        loadedIdentity: userId,
    });
    if (accountBoundaryPending) {
        return (
            <TriviaErrorBoundary pageName="Survival Mode">
                <>
                    <SEOHead title="Survival Poker Trivia: One Life" description="Survival Poker Trivia On Smarter.Poker: enter one progressive server-verified run, clear ten rising checkpoints, protect limited lives, and receive a verified level ledger." canonical="/hub/trivia/survival-game" ogImage="https://smarter.poker/api/og/tool-card?tool=trivia&badge=SURVIVAL+MODE&title=Survival+Poker+Trivia&subtitle=Ten+Rising+Checkpoints+%7C+Protect+Your+Lives" />
                    <HubPageSummarySchema page="trivia-survival" />
                    <div className="smarterdesign trivia-challenge-page trivia-challenge-page--survival" data-trivia-family="challenge" data-trivia-surface="survival-game" data-game-state="loading">
                        <UniversalHeader pageDepth={2} />
                        <PageTransition>
                            <main className="trivia-challenge-shell" aria-labelledby="survival-trivia-title">
                                <TriviaConsole className="trivia-challenge-console" eyebrow="Ten Level Challenge" title="Survival Trivia" titleAs="h1" titleId="survival-trivia-title" subtitle="Clear Every Level" pill="Loading" headerAction={<TriviaHelpButton ariaLabel="Survival Trivia Help" eyebrow="Ten Level Challenge" title="About Survival Trivia" subtitle="Ten Checkpoints, Accuracy Thresholds And Lives"><HubPageSummary page="trivia-survival" /></TriviaHelpButton>} aria-labelledby="survival-trivia-title" secondaryAction={{ label: 'Back To Trivia', onClick: () => router.push('/hub/trivia') }}>
                                    <section className="trivia-challenge-intro phase9-intro-layout" aria-label="Loading Account Run">
                                        <ResponsiveModeArt art={TRIVIA_INTRO_ART_SURVIVAL} priority />
                                        <p className="trivia-challenge-notice" role="status">Loading The Authoritative Run For This Account</p>
                                    </section>
                                </TriviaConsole>
                            </main>
                        </PageTransition>
                    </div>
                </>
            </TriviaErrorBoundary>
        );
    }

    return (
        <TriviaErrorBoundary pageName="Survival Mode">
            <>
                {/* INDEXED LIKE EVERY OTHER TRIVIA MODE (AEO phase 3,
                    2026-09-18). This carried noindex while endless, mixed, time
                    attack, head to head, tournaments and the leaderboard were all
                    indexed, so "poker trivia survival mode" had nothing to land
                    on. The noindex was honest when the page was a bare game
                    screen with nineteen words; it now carries the same
                    server-rendered description as its six siblings. The
                    deprecated shim at /hub/trivia/survival keeps its noindex and
                    stays out of the sitemap, which is correct for a redirect. */}
                <SEOHead
                    title="Survival Poker Trivia: One Life"
                    description="Survival Poker Trivia On Smarter.Poker: enter one progressive server-verified run, clear ten rising checkpoints, protect limited lives, and receive a verified level ledger."
                    canonical="/hub/trivia/survival-game"
                    ogImage="https://smarter.poker/api/og/tool-card?tool=trivia&badge=SURVIVAL+MODE&title=Survival+Poker+Trivia&subtitle=Ten+Rising+Checkpoints+%7C+Protect+Your+Lives"
                />
                <HubPageSummarySchema page="trivia-survival" />

                <div
                    className="smarterdesign trivia-challenge-page trivia-challenge-page--survival"
                    data-trivia-family="challenge"
                    data-trivia-surface="survival-game"
                    data-game-state={gameState}
                    data-screen-shake={screenShake ? 'active' : 'idle'}
                >
                    <UniversalHeader pageDepth={2} />

                    <PageTransition>
                        <main className="trivia-challenge-shell" aria-labelledby="survival-trivia-title">
                            <TriviaConsole
                                className="trivia-challenge-console"
                                eyebrow="Ten Level Challenge"
                                title="Survival Trivia"
                                titleAs="h1"
                                titleId="survival-trivia-title"
                                subtitle="Clear Every Level"
                                pill={stateLabel}
                                onPillClick={stateLabel === 'Resume' ? resumeServerLevel : undefined}
                                onClose={gameState === 'playing' || gameState === 'paused' ? () => router.push('/hub/trivia') : undefined}
                                headerAction={(
                                    <TriviaHelpButton
                                        ariaLabel="Survival Trivia Help"
                                        eyebrow="Ten Level Challenge"
                                        title="About Survival Trivia"
                                        subtitle="Ten Checkpoints, Accuracy Thresholds And Lives"
                                    >
                                        <HubPageSummary page="trivia-survival" />
                                    </TriviaHelpButton>
                                )}
                                aria-labelledby="survival-trivia-title"
                                primaryAction={primaryAction}
                                secondaryAction={secondaryAction}
                            >
                                {showOutOfDiamonds && (
                                    <section
                                        className="trivia-challenge-alert"
                                        role="alert"
                                        aria-labelledby="survival-diamonds-title"
                                    >
                                        <h2 id="survival-diamonds-title">Not Enough Diamonds</h2>
                                        <p>
                                            A New Run Costs {formatTriviaDisplayNumber(GAME_ENTRY_COST)} Diamonds.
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

                                {gameState === 'lobby' && (
                                    <section className="trivia-challenge-intro phase9-intro-layout" aria-labelledby="survival-ready-title">
                                        <ResponsiveModeArt art={TRIVIA_INTRO_ART_SURVIVAL} priority />
                                        <div className="phase9-intro-copy">
                                        <h2 id="survival-ready-title">Choose Your Starting Level</h2>
                                        <p>
                                            Clear {formatTriviaDisplayNumber(QUESTIONS_PER_LEVEL)} Questions Per Level
                                            As The Required Accuracy Climbs From 85% To 100%.
                                        </p>

                                        {levelLoadError && (
                                            <p className="trivia-challenge-alert" role="alert">{levelLoadError}</p>
                                        )}
                                        {!userId && (
                                            <p className="trivia-challenge-notice" role="status">
                                                Sign In To Start Or Recover A Server-Verified Run.
                                            </p>
                                        )}
                                        {userId && serverRun.hasRecoverableSession && (
                                            <p className="trivia-challenge-notice" role="status">
                                                A Saved Level Is Waiting. Resume It Without Starting Or Charging Another Run.
                                            </p>
                                        )}

                                        <dl className="trivia-challenge-stats">
                                            <div className="trivia-challenge-stat">
                                                <dt>Levels</dt>
                                                <dd>{formatTriviaDisplayNumber(LEVEL_CONFIG.length)}</dd>
                                            </div>
                                            <div className="trivia-challenge-stat">
                                                <dt>Questions Per Level</dt>
                                                <dd>{formatTriviaDisplayNumber(QUESTIONS_PER_LEVEL)}</dd>
                                            </div>
                                            <div className="trivia-challenge-stat">
                                                <dt>Best Level</dt>
                                                <dd>{formatTriviaDisplayNumber(userProgress.highestLevel)}</dd>
                                            </div>
                                            <div className="trivia-challenge-stat">
                                                <dt>Daily Reward Cap</dt>
                                                <dd>{formatTriviaDisplayNumber(DAILY_DIAMOND_CAP)}</dd>
                                            </div>
                                        </dl>
                                        <ul className="tc-rows" aria-label="Entry Summary">
                                            <li className="tc-row">
                                                <span className="tc-row__label">Entry Cost</span>
                                                <span className={`tc-row__value ${isVip || hasActiveContinuation ? 'tc-ink--green' : 'tc-ink--cyan'}`}>
                                                    {hasActiveContinuation ? 'Free Continuation' : survivalCostLabel}
                                                </span>
                                            </li>
                                            {userId && (
                                                <li className="tc-row">
                                                    <span className="tc-row__label">Your Balance</span>
                                                    <span className="tc-row__value tc-ink--cyan">{formatTriviaDisplayNumber(userDiamonds)} Diamonds</span>
                                                </li>
                                            )}
                                        </ul>

                                        <div className="trivia-challenge-levels" aria-label="Survival Level Progression">
                                            {LEVEL_CONFIG.map(level => {
                                                const isLaunchable = hasActiveContinuation
                                                    ? level.level === nextAvailableLevel
                                                    : level.level === 1;
                                                const isCompleted = level.level <= userProgress.highestLevel;
                                                return (
                                                    <button
                                                        key={level.level}
                                                        type="button"
                                                        className="trivia-challenge-level"
                                                        onClick={() => startLevel(hasActiveContinuation ? nextAvailableLevel : 1)}
                                                        disabled={!userId || !isLaunchable || isLoading || serverRun.hasRecoverableSession}
                                                        aria-label={`Level ${level.level}, ${level.accuracyRequired}% Required, ${!userId ? 'Sign In Required' : serverRun.hasRecoverableSession ? 'Resume Saved Level First' : isLaunchable ? 'Ready To Start' : isCompleted ? 'Best Reached' : 'Locked'}`}
                                                    >
                                                        <span>Level {formatTriviaDisplayNumber(level.level)}</span>
                                                        <span>{formatTriviaDisplayNumber(level.accuracyRequired)}% Required</span>
                                                        <span>{!userId ? 'Sign In' : serverRun.hasRecoverableSession ? 'Resume Saved Level' : isLaunchable ? 'Ready' : isCompleted ? 'Best Reached' : 'Locked'}</span>
                                                    </button>
                                                );
                                            })}
                                        </div>

                                        <p className="trivia-challenge-note">
                                            Passing A Level Continues Free To The Next Level. Failing Or Starting Over Begins A New Paid Run At Level 1.
                                        </p>
                                        </div>
                                    </section>
                                )}

                                {gameState === 'loading_level' && (
                                    <div className="trivia-challenge-state" role="status" aria-live="polite">
                                        <p>Dealing Level {formatTriviaDisplayNumber(currentLevel)}</p>
                                    </div>
                                )}

                                {gameState === 'saving_progress' && (
                                    <div className="trivia-challenge-state" role="status" aria-live="polite">
                                        <p>Securing Your Survival Progress</p>
                                    </div>
                                )}

                                {gameState === 'saving_error' && (
                                    <section className="trivia-challenge-state trivia-challenge-state--error" role="alert">
                                        <h2>Network Disconnected</h2>
                                        <p>
                                            We Could Not Save Progress For Level {formatTriviaDisplayNumber(saveErrorPayload?.level)}.
                                            Check Your Connection And Retry To Protect This Level And Its Reward.
                                        </p>
                                    </section>
                                )}

                                {gameState === 'playing' && currentQuestion && isPaused && (
                                    <section className="trivia-challenge-state trivia-challenge-state--paused" role="status">
                                        <h2>Game Paused</h2>
                                        <p>
                                            {settings.timerEnabled !== false
                                                ? `You Left The Screen With ${formatTriviaDisplayNumber(timer.timeLeft)} Seconds Remaining.`
                                                : 'Your Survival Level Is Paused.'}
                                        </p>
                                        <button
                                            type="button"
                                            className="trivia-challenge-action"
                                            onClick={resumeGame}
                                        >
                                            Resume Game
                                        </button>
                                    </section>
                                )}

                                {gameState === 'playing' && currentQuestion && !isPaused && (
                                    <section
                                        className={`trivia-challenge-stage${screenShake ? ' trivia-challenge-stage--shaking' : ''}`}
                                        aria-labelledby="survival-question-title"
                                    >
                                        <TriviaNetworkBanner />
                                        {actionError && (
                                            <p className="trivia-challenge-alert" role="alert">{actionError}</p>
                                        )}
                                        {timeoutRetryRequired && (
                                            <section className="trivia-challenge-state trivia-challenge-state--error" role="alert" aria-live="assertive" aria-labelledby="survival-timeout-retry-title">
                                                <h3 id="survival-timeout-retry-title">Expired Answer Needs Confirmation</h3>
                                                <p id="survival-timeout-retry-copy">The Level Is Locked On This Question Until Its Exact Timeout Is Recorded By The Server.</p>
                                                <button
                                                    type="button"
                                                    className="trivia-challenge-action"
                                                    onClick={retryExpiredQuestion}
                                                    disabled={isTimeoutRetrying}
                                                    aria-describedby="survival-timeout-retry-copy"
                                                >
                                                    {isTimeoutRetrying ? 'Confirming Expired Answer' : 'Retry Expired Answer'}
                                                </button>
                                            </section>
                                        )}

                                        <dl className="trivia-challenge-stats trivia-challenge-stats--compact">
                                            <div className="trivia-challenge-stat">
                                                <dt>Level</dt>
                                                <dd>{formatTriviaDisplayNumber(currentLevel)}</dd>
                                            </div>
                                            <div className="trivia-challenge-stat">
                                                <dt>Correct</dt>
                                                <dd>{formatTriviaDisplayNumber(correctCount)}</dd>
                                            </div>
                                            <div className="trivia-challenge-stat">
                                                <dt>Wrong</dt>
                                                <dd>{formatTriviaDisplayNumber(incorrectCount)}</dd>
                                            </div>
                                            <div className="trivia-challenge-stat" data-tone="accent">
                                                <dt>Lives Remaining</dt>
                                                <dd>{formatTriviaDisplayNumber(livesRemaining)}</dd>
                                            </div>
                                            <div className="trivia-challenge-stat">
                                                <dt>Checkpoint</dt>
                                                <dd>{formatTriviaDisplayNumber(currentLevel)} Of {formatTriviaDisplayNumber(LEVEL_CONFIG.length)}</dd>
                                            </div>
                                            <div className="trivia-challenge-stat">
                                                <dt>Diamonds</dt>
                                                <dd>{formatTriviaDisplayNumber(totalDiamondsEarned)}</dd>
                                            </div>
                                            {settings.timerEnabled !== false && (
                                                <div className="trivia-challenge-stat">
                                                    <dt>Time</dt>
                                                    <dd className={timer.timeLeft <= 5 && timer.timeLeft > 0 ? 'trivia-clock-urgent' : undefined} aria-live="off">{formatTriviaDisplayNumber(timer.timeLeft)} Seconds</dd>
                                                </div>
                                            )}
                                        </dl>

                                        <div className="trivia-challenge-toolbar">
                                            <button
                                                type="button"
                                                className="trivia-challenge-action"
                                                onClick={() => setShowSettingsPanel(prev => !prev)}
                                                aria-expanded={showSettingsPanel}
                                                aria-controls="survival-game-settings"
                                            >
                                                {showSettingsPanel ? 'Close Settings' : 'Game Settings'}
                                            </button>
                                            <button
                                                type="button"
                                                className="trivia-challenge-action trivia-sound-toggle"
                                                onClick={() => syncSoundMutePreference(settings.audio)}
                                                aria-label={settings.audio ? 'Turn Sound Off' : 'Turn Sound On'}
                                                aria-pressed={!settings.audio}
                                            >
                                                {settings.audio ? 'Sound On' : 'Sound Off'}
                                            </button>
                                            {lifelinesUsedThisLevel > 0 && (
                                                <span className="trivia-challenge-note">
                                                    Lifelines {formatTriviaDisplayNumber(lifelinesUsedThisLevel)}
                                                    {' Of '}
                                                    {formatTriviaDisplayNumber(MAX_LIFELINES_PER_LEVEL)}
                                                </span>
                                            )}
                                        </div>

                                        {showSettingsPanel && (
                                            <section
                                                id="survival-game-settings"
                                                className="trivia-challenge-settings"
                                                aria-labelledby="survival-settings-title"
                                            >
                                                <h3 id="survival-settings-title">Game Settings</h3>
                                                <div className="trivia-challenge-setting">
                                                    <span id="survival-audio-label">Sound Effects</span>
                                                    <button
                                                        type="button"
                                                        role="switch"
                                                        aria-labelledby="survival-audio-label"
                                                        aria-checked={settings.audio}
                                                        className="trivia-challenge-switch"
                                                        onClick={() => syncSoundMutePreference(settings.audio)}
                                                    >
                                                        {settings.audio ? 'On' : 'Off'}
                                                    </button>
                                                </div>
                                                <div className="trivia-challenge-setting">
                                                    <span id="survival-haptics-label">Haptic Vibration</span>
                                                    <button
                                                        type="button"
                                                        role="switch"
                                                        aria-labelledby="survival-haptics-label"
                                                        aria-checked={!reduceMotion && settings.haptics}
                                                        disabled={reduceMotion}
                                                        className="trivia-challenge-switch"
                                                        onClick={() => setSettings(prev => ({ ...prev, haptics: !prev.haptics }))}
                                                    >
                                                        {reduceMotion ? 'Reduced' : settings.haptics ? 'On' : 'Off'}
                                                    </button>
                                                </div>
                                                <div className="trivia-challenge-setting">
                                                    <span id="survival-shake-label">Screen Shake</span>
                                                    <button
                                                        type="button"
                                                        role="switch"
                                                        aria-labelledby="survival-shake-label"
                                                        aria-checked={!reduceMotion && settings.screenShake}
                                                        disabled={reduceMotion}
                                                        className="trivia-challenge-switch"
                                                        onClick={() => setSettings(prev => ({ ...prev, screenShake: !prev.screenShake }))}
                                                    >
                                                        {reduceMotion ? 'Reduced' : settings.screenShake ? 'On' : 'Off'}
                                                    </button>
                                                </div>
                                                <fieldset className="trivia-challenge-setting-group">
                                                    <legend>Intensity</legend>
                                                    <div className="trivia-challenge-actions">
                                                        {['low', 'medium', 'high'].map(level => (
                                                            <button
                                                                key={level}
                                                                type="button"
                                                                className="trivia-challenge-action"
                                                                aria-pressed={settings.intensity === level}
                                                                onClick={() => setSettings(prev => ({ ...prev, intensity: level }))}
                                                            >
                                                                {toTitleCase(level)}
                                                            </button>
                                                        ))}
                                                    </div>
                                                </fieldset>
                                            </section>
                                        )}

                                        <div className="trivia-play-topbar">
                                            <div className="trivia-play-topbar__row">
                                                <span className="trivia-play-topbar__count trivia-challenge-progress-label">
                                                    Level {formatTriviaDisplayNumber(currentLevel)} · Question {formatTriviaDisplayNumber(currentQuestionIndex + 1)} Of {formatTriviaDisplayNumber(QUESTIONS_PER_LEVEL)}
                                                </span>
                                                <div className="trivia-play-topbar__badges">
                                                    {(() => {
                                                        const adaptiveTier = getAdaptiveDifficultyTier({ streak, questionIndex: currentQuestionIndex });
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
                                                    <span className="trivia-play-topbar__badge">
                                                        {formatTriviaDisplayNumber(correctCount)} / {formatTriviaDisplayNumber(config.minCorrect)} Needed
                                                    </span>
                                                </div>
                                            </div>
                                            <TriviaQuestionProgress
                                                total={QUESTIONS_PER_LEVEL}
                                                currentIndex={currentQuestionIndex}
                                                streak={streak}
                                                label={`Question ${currentQuestionIndex + 1} Of ${QUESTIONS_PER_LEVEL}`}
                                            />
                                        </div>
                                        <QuestionShow race={race} remaining={timer.timeLeft} index={currentQuestionIndex} total={questions.length} streak={streak} outcome={verdict?.wasCorrect} />
                                        <h2 id="survival-question-title" className="trivia-challenge-question">
                                            <TriviaCardText text={currentQuestion.question} formatText={toTitleCase} structured />
                                        </h2>

                                        <div className="trivia-challenge-options">
                                            {currentQuestion.options?.map((option, index) => (
                                                <TriviaAnswerOption
                                                    variant="inline"
                                                    key={`${currentQuestion.id}-${index}`}
                                                    index={index}
                                                    option={toTitleCase(option)}
                                                    rawOption={option}
                                                    formatText={toTitleCase}
                                                    selectedAnswer={trivia.selectedAnswer}
                                                    correctIndex={verdict ? verdict.correctDisplayIndex : null}
                                                    showResult={trivia.showResult}
                                                    disabled={trivia.selectedAnswer !== null || trivia.showResult || timeoutRetryRequired}
                                                    onSelect={gradeAnswer}
                                                />
                                            ))}
                                        </div>

                                        {!trivia.showResult && (
                                            <button
                                                type="button"
                                                className="trivia-challenge-action trivia-challenge-action--lifeline"
                                                onClick={useSkipQuestion}
                                                disabled={lifelineLocked || skipUsedThisQuestion || answerLockRef.current}
                                            >
                                                Skip Question | {isVip ? 'VIP Included' : `${formatTriviaDisplayNumber(LIFELINE_COST)} Diamonds`}
                                            </button>
                                        )}

                                        {trivia.showResult && (
                                            <button
                                                type="button"
                                                className="trivia-challenge-action"
                                                onClick={() => advanceOrSettleNow()}
                                            >
                                                {survivalTerminalAfterVerdict ? 'See Level Results' : 'Next Question'}
                                            </button>
                                        )}

                                        {trivia.showResult && verdict?.communitySplit && Number(verdict.communitySplit.totalAnswers) > 0 && (() => {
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

                                        {trivia.showResult && verdict?.explanation && (
                                            <section className="trivia-challenge-explanation" aria-labelledby="survival-explanation-title">
                                                <h3 id="survival-explanation-title">Why This Is Correct</h3>
                                                <p><TriviaCardText text={verdict.explanation} formatText={toTitleCase} cardStyle="mini" /></p>
                                            </section>
                                        )}

                                        {trivia.showResult && currentQuestion?.id != null && (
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
                                    </section>
                                )}

                                {gameState === 'levelComplete' && (
                                    <section className="trivia-challenge-state trivia-challenge-state--results" aria-labelledby="survival-level-complete-title">
                                        <h2 id="survival-level-complete-title">
                                            Level {formatTriviaDisplayNumber(currentLevel)} Complete
                                        </h2>
                                        <dl className="trivia-challenge-stats">
                                            <div className="trivia-challenge-stat">
                                                <dt>Correct Answers</dt>
                                                <dd>
                                                    {formatTriviaDisplayNumber(correctCount)}
                                                    {' Of '}
                                                    {formatTriviaDisplayNumber(QUESTIONS_PER_LEVEL)}
                                                </dd>
                                            </div>
                                            <div className="trivia-challenge-stat">
                                                <dt>Accuracy</dt>
                                                <dd>{formatTriviaDisplayNumber(Math.round((correctCount / QUESTIONS_PER_LEVEL) * 100))}%</dd>
                                            </div>
                                            <div className="trivia-challenge-stat">
                                                <dt>Level Reward</dt>
                                                <dd>{formatTriviaDisplayNumber(lastLevelAwarded ?? 0)} Diamonds</dd>
                                            </div>
                                            <div className="trivia-challenge-stat">
                                                <dt>Run Total</dt>
                                                <dd>{formatTriviaDisplayNumber(totalDiamondsEarned)} Diamonds</dd>
                                            </div>
                                        </dl>
                                        <p className="trivia-challenge-note">
                                            Rewards Scale With Correct Answers And Streaks.
                                            Each Level Pays Up To 60 Diamonds With An {formatTriviaDisplayNumber(DAILY_DIAMOND_CAP)} Diamond Daily Cap.
                                        </p>
                                    </section>
                                )}

                                {gameState === 'gameOver' && (
                                    <section className="trivia-challenge-state trivia-challenge-state--results" aria-labelledby="survival-game-over-title">
                                        <h2 id="survival-game-over-title">
                                            Level {formatTriviaDisplayNumber(currentLevel)} Failed
                                        </h2>
                                        <dl className="trivia-challenge-stats">
                                            <div className="trivia-challenge-stat">
                                                <dt>Correct Answers</dt>
                                                <dd>
                                                    {formatTriviaDisplayNumber(correctCount)}
                                                    {' Of '}
                                                    {formatTriviaDisplayNumber(
                                                        Math.max(
                                                            Number(settlementResult?.total) || 0,
                                                            questions.length || QUESTIONS_PER_LEVEL,
                                                            currentQuestionIndex + 1,
                                                        ),
                                                    )}
                                                </dd>
                                            </div>
                                            <div className="trivia-challenge-stat">
                                                <dt>Required</dt>
                                                <dd>
                                                    {formatTriviaDisplayNumber(config.minCorrect)}
                                                    {' Of '}
                                                    {formatTriviaDisplayNumber(QUESTIONS_PER_LEVEL)}
                                                </dd>
                                            </div>
                                            <div className="trivia-challenge-stat">
                                                <dt>Accuracy Target</dt>
                                                <dd>{formatTriviaDisplayNumber(config.accuracyRequired)}%</dd>
                                            </div>
                                            <div className="trivia-challenge-stat">
                                                <dt>Diamonds Earned</dt>
                                                <dd>{formatTriviaDisplayNumber(totalDiamondsEarned)}</dd>
                                            </div>
                                        </dl>
                                        <p className="trivia-challenge-note">
                                            Retries Are Free. You Only Pay To Start A New Run.
                                        </p>
                                        {capReachedThisRun && (
                                            <p className="trivia-challenge-note">
                                                Daily Earning Cap Reached. The Server Trimmed Some Level Payouts.
                                            </p>
                                        )}

                                        {reviewMissed.length > 0 && (
                                            <section className="trivia-challenge-review" aria-labelledby="survival-review-title">
                                                <h3 id="survival-review-title">Missed Questions</h3>
                                                <button
                                                    type="button"
                                                    className="trivia-challenge-action"
                                                    onClick={() => setShowReview(prev => !prev)}
                                                    aria-expanded={showReview}
                                                    aria-controls="survival-review-list"
                                                >
                                                    {showReview ? 'Hide Review' : `Review ${formatTriviaDisplayNumber(reviewMissed.length)} Missed ${reviewMissed.length === 1 ? 'Question' : 'Questions'}`}
                                                </button>
                                                {showReview && (
                                                    <ol id="survival-review-list" className="trivia-challenge-list">
                                                        {reviewMissed.map(item => (
                                                            <li key={item.id}>
                                                                <p><TriviaCardText text={item.question} formatText={toTitleCase} cardStyle="mini" /></p>
                                                                <p>
                                                                    Correct Answer:{' '}
                                                                    <TriviaCardText
                                                                        text={item.correctOption || ''}
                                                                        formatText={toTitleCase}
                                                                        cardStyle={isCardOnlyHandOption(item.correctOption) ? 'hole' : 'mini'}
                                                                    />
                                                                </p>
                                                            </li>
                                                        ))}
                                                    </ol>
                                                )}
                                            </section>
                                        )}

                                        <button
                                            type="button"
                                            className="trivia-challenge-action"
                                            onClick={() => void handleShareSurvivalResult()}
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

                                {gameState === 'victory' && (
                                    <section className="trivia-challenge-state trivia-challenge-state--results" aria-labelledby="survival-victory-title">
                                        <h2 id="survival-victory-title">Survival Master</h2>
                                        <p>You Completed All {formatTriviaDisplayNumber(LEVEL_CONFIG.length)} Levels.</p>
                                        <dl className="trivia-challenge-stats">
                                            <div className="trivia-challenge-stat">
                                                <dt>Diamonds Earned</dt>
                                                <dd>{formatTriviaDisplayNumber(totalDiamondsEarned)}</dd>
                                            </div>
                                            <div className="trivia-challenge-stat">
                                                <dt>Final Accuracy Target</dt>
                                                <dd>100%</dd>
                                            </div>
                                        </dl>
                                        <button
                                            type="button"
                                            className="trivia-challenge-action"
                                            onClick={() => void handleShareSurvivalResult()}
                                        >
                                            Share Victory
                                        </button>
                                        {shareStatus && (
                                            <p className="trivia-challenge-note tc-ink--green" role="status" aria-live="polite">
                                                {shareStatus}
                                            </p>
                                        )}
                                    </section>
                                )}

                                {['levelComplete', 'gameOver', 'victory'].includes(gameState) && (
                                    <Phase9SettlementReceipt
                                        settlement={settlementResult}
                                        modeLabel={`Survival Level ${currentLevel}`}
                                        correctCount={correctCount}
                                        totalQuestions={settlementResult?.total || QUESTIONS_PER_LEVEL}
                                    />
                                )}
                            </TriviaConsole>
                        </main>
                    </PageTransition>
                </div>
                <TriviaKeyboardShortcutsModal />
            </>
        </TriviaErrorBoundary>
    );
}
