/**
 * ENDLESS MODE - All Categories Random
 * Route: /hub/trivia/endless
 *
 * Endless questions from ALL categories combined randomly.
 * Answer until you miss three (wrong answers and timeouts both count).
 *
 * Server-authoritative run: /api/trivia/session-start deals (and permutes)
 * one 100-question roster for the whole run, session-answer grades each tap
 * under the binding-first-answer rule, and session-submit caps and pays per
 * correct answer - the client never receives an answer key.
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
import { TRIVIA_INTRO_ART_ENDLESS } from '../../../src/config/triviaIntroArt.mjs';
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
import { isRetiredTriviaRunError } from '../../../src/lib/trivia/runRecoveryPolicy.mjs';
import { shareResult } from '../../../src/lib/trivia/shareResult';
import { DAILY_DIAMOND_CAPS } from '../../../src/lib/trivia/triviaEngine';
import ReportQuestionButton from '../../../src/components/trivia/ReportQuestionButton';
import TriviaNetworkBanner from '../../../src/components/trivia/TriviaNetworkBanner';
import { getAccessToken } from '../../../src/lib/authUtils';
import * as triviaAudio from '../../../src/lib/trivia/triviaAudio';
import { triggerTriviaHaptic } from '../../../src/lib/trivia/triviaHaptics';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import { HubPageSummarySchema } from '../../../src/components/seo/HubPageSummary';
import { readOwnProfile } from '../../../src/lib/ownProfile';
import {
    createAccountOperationScope,
    isStaleAccountOperation,
    shouldGateAccountOwnedRender,
} from '../../../src/lib/trivia/accountOperationScope.mjs';
import {
    isIneligibleEndlessHighScoreProjection,
    isPersistedEndlessHighScoreProjection,
    isTerminalEndlessHighScoreProjection,
} from '../../../src/lib/trivia/highScoreProjectionPolicy.mjs';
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
import { projectPhase9Recovery } from '../../../src/components/trivia/phase9/phase9RunModel.mjs';
import usePhase9ReducedMotion from '../../../src/components/trivia/phase9/usePhase9ReducedMotion';
import { startErrorMessage } from '../../../src/lib/trivia/noRepeatPolicy.mjs';

const GAME_ENTRY_COST = 10; // restored with server-graded adoption - rewards pay via award_trivia_run now

// Roster size requested from /api/trivia/session-start. Endless ends on the
// third miss, which realistically lands well under 100 answers; unanswered
// served questions cost nothing (payout is per-correct and the submit omits
// them). If a player actually clears all 100, the run ends there - a fresh
// game is a fresh session.
const QUESTIONS_PER_SESSION = 100;

// The run ends on the third miss. Wrong answers and shot-clock timeouts both
// count; server-recorded paid skips do not.
const MAX_MISSES = 3;

// Daily cap comes from triviaEngine so the lobby price and the payout ceiling
// can never disagree. Display-only here: the ACTUAL clamp is applied by
// /api/trivia/session-submit when it settles the run.
const DAILY_DIAMOND_CAP = Number.isFinite(DAILY_DIAMOND_CAPS.endless) ? DAILY_DIAMOND_CAPS.endless : 40;

function authoritativeEndlessSettlement(settlement) {
    if (!Number.isInteger(settlement?.correct)
        || settlement.correct < 0
        || settlement.correct > QUESTIONS_PER_SESSION
        || !Number.isInteger(settlement?.diamondsAwarded)
        || settlement.diamondsAwarded < 0) return null;
    const projection = settlement?.highScoreProjection;
    if (isPersistedEndlessHighScoreProjection(projection)
        && projection.verifiedCorrect !== settlement.correct) return null;
    return {
        correct: settlement.correct,
        diamondsAwarded: settlement.diamondsAwarded,
    };
}

export default function EndlessModePage() {
    useTrainingBus('trivia-endless');
    const router = useRouter();
    const { user: avatarUser, loading: authLoading } = useAvatar();

    const [gameState, setGameState] = useState('ready'); // ready, playing, saving, saving_error, gameover
    const [questions, setQuestions] = useState([]);
    const [currentIndex, setCurrentIndex] = useState(0);
    // TRAIN-WIRE-TRIVIA-HOOK-4 — selectedAnswer/showResult managed by shared hook
    const currentQuestion = questions[currentIndex];
    useEffect(() => {
        if (gameState === 'playing' && questions.length > 0) {
            preloadTriviaDeckAhead(questions, currentIndex, 2);
        }
    }, [gameState, questions, currentIndex]);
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

    // TRAIN-WIRE-TRIVIA-TIMER-4 — shared shot-clock hook (autoResumeOnVisible=false: explicit Resume UI)
    const race = useQuestionRace({
        mode: 'endless', question: questions[currentIndex],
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
        } catch (e) { console.warn('[endless.js]', e); }
    };
    const [streak, setStreak] = useState(0);
    const [hotStreak, setHotStreak] = useState(0);
    const [diamondsEarned, setDiamondsEarned] = useState(0);
    // Misses this run (wrong answers + timeouts). The third one ends the game.
    const [misses, setMisses] = useState(0);
    // What session-submit ACTUALLY credited after the server applied the daily
    // cap. The results screen used to render the raw client running total, so
    // a capped player was told they earned diamonds that never reached their
    // balance.
    const [awardedDiamonds, setAwardedDiamonds] = useState(null);
    const [settlementResult, setSettlementResult] = useState(null);
    const [userId, setUserId] = useState(null);
    const accountOperationScopeRef = useRef(null);
    if (!accountOperationScopeRef.current) {
        accountOperationScopeRef.current = createAccountOperationScope();
    }
    // Authentication loading is an authority boundary, not permission to
    // keep mutating the previously resolved account. The durable recovery
    // pointer remains account-scoped and is re-adopted after identity resolves.
    const resolvedAccountId = authLoading
        ? null
        : (avatarUser?.id || getAuthUser()?.id || null);
    accountOperationScopeRef.current.transition(resolvedAccountId);
    const [isLoading, setIsLoading] = useState(true);
    const [highScore, setHighScore] = useState(0);
    const [highScoreResolved, setHighScoreResolved] = useState(false);
    const [highScorePersistenceError, setHighScorePersistenceError] = useState('');
    const [confirmedNewHighScore, setConfirmedNewHighScore] = useState(false);
    const [isVip, setIsVip] = useState(false);
    const [showOutOfDiamonds, setShowOutOfDiamonds] = useState(false);
    // Settings panel visibility. Deliberately NOT part of the persisted
    // `settings` object — it used to be stored inside it, so localStorage
    // 'trivia_settings' carried showPanel:true and the panel auto-opened over
    // the board on every future session (and in survival-game, which shares
    // the same storage key).
    const [showSettingsPanel, setShowSettingsPanel] = useState(false);
    const [accessToken, setAccessToken] = useState(null);
    const [loadError, setLoadError] = useState(null);

    // Server-authoritative run: session-start deals, session-answer grades
    // each tap, session-submit caps and pays. No client-side crediting.
    const serverRun = useServerGradedRun('endless', {
        accountId: resolvedAccountId,
        accessTokenProvider: getAccessToken,
    });
    // Current question's server verdict (wasCorrect / correctDisplayIndex);
    // null until session-answer resolves, cleared on advance. The reveal is
    // driven entirely from this - the client holds no answer key.
    const [verdict, setVerdict] = useState(null);
    // Locks taps from the moment of the tap until the question advances, so a
    // slow session-answer round-trip cannot accept a second answer.
    const answerLockRef = useRef(false);
    // Answers actually recorded by the server this game, in tap order:
    // { questionId, displayIndex }. This is what session-submit grades from;
    // paid skips are binding -1 answers with a separate immutable receipt.
    const sessionAnswersRef = useRef([]);
    const accountLoadRef = useRef(0);
    const accountIdentityRef = useRef(null);
    const startOperationRef = useRef(null);
    const forceNewStartRef = useRef(false);
    const answerOperationRef = useRef(null);
    const lifelineOperationRef = useRef(null);

    const [userDiamonds, setUserDiamonds] = useState(0);

    // Lifeline usage tracking (max 3 per game, skip costs 5 diamonds).
    // NOTE: the 50/50 and Double Chance lifelines are gone with the move to
    // server grading - 50/50 needs the answer key the client no longer
    // receives, and Double Chance needs a second attempt the binding
    // first-answer rule cannot honour. Skip survives through the dedicated
    // paid-skip authority, which atomically binds a distinct -1 answer.
    const [lifelinesUsedThisGame, setLifelinesUsedThisGame] = useState(0);
    const LIFELINE_COST = 5;
    const MAX_LIFELINES_PER_GAME = 3;
    // Only the server receipt owns entitlement and balance. A cached balance
    // or VIP read may be stale, so it must never block a valid request before
    // the paid-skip authority can answer (including an authoritative 402).
    const lifelineLocked = lifelinesUsedThisGame >= MAX_LIFELINES_PER_GAME;

    // Skip Question Lifeline state
    const [skipUsedThisQuestion, setSkipUsedThisQuestion] = useState(false);
    // Surfaced when a lifeline purchase or an answer submission fails (was
    // previously a console.warn only, so the button just looked dead).
    const [actionError, setActionError] = useState(null);
    const [timeoutRetryQuestionId, setTimeoutRetryQuestionId] = useState(null);
    const [isTimeoutRetrying, setIsTimeoutRetrying] = useState(false);

    // 24-Second Shot Clock State
    const [screenShake, setScreenShake] = useState(false);
    const [isPaused, setIsPaused] = useState(false); // Visibility-based pause
    const lastHeartbeatTickRef = useRef(null);

    useEffect(() => {
        if (!authLoading) return;
        timer.setIsTimerRunning(false);
        setIsPaused(false);
        setGameState(previous => previous === 'ready' ? previous : 'ready');
    }, [authLoading, timer.setIsTimerRunning]);

    // Refs to avoid stale closures in setTimeout-triggered saveGameResult
    const streakRef = useRef(0);
    const diamondsEarnedRef = useRef(0);
    const missesRef = useRef(0);
    const currentIndexRef = useRef(0);
    const answerTimeoutRef = useRef(null); // Cleanup on unmount
    const actionErrorTimerRef = useRef(null);
    const shareStatusTimeoutRef = useRef(null);
    const [shareStatus, setShareStatus] = useState('');
    const isStartingRef = useRef(false); // Prevent double-click race
    // FIX(audit #8): synchronous in-flight lock for paid lifelines. The "used"
    // state flags are set only AFTER the awaited charge, so a double-tap
    // passed the guards twice and produced two deductions for a single
    // lifeline.
    const lifelineBusyRef = useRef(false);

    const startTimeRef = useRef(null);
    const [gameDurationSec, setGameDurationSec] = useState(0);
    const reduceMotion = usePhase9ReducedMotion();

    // ── SOUND: one switch, globally ──────────────────────────────────
    // triviaAudio owns the mute flag for the whole trivia system. This page
    // used to keep an independent `settings.audio` boolean, so muting here left
    // TriviaGame loud (and vice versa) — three separate mute switches in total.
    // settings.audio is now a read-only mirror of !triviaAudio.isMuted().
    useEffect(() => {
        const sync = (m) => setSettings(prev => (prev.audio === !m ? prev : { ...prev, audio: !m }));
        sync(triviaAudio.isMuted());
        return triviaAudio.onMuteChange(sync);
    }, []);

    // Initialize
    useEffect(() => {
        if (authLoading) return;
        const resolvedUser = avatarUser || getAuthUser();
        const nextAccountId = resolvedUser?.id || null;
        const identityChanged = accountIdentityRef.current !== nextAccountId;
        accountIdentityRef.current = nextAccountId;
        const operationScope = accountOperationScopeRef.current.transition(nextAccountId);
        const request = ++accountLoadRef.current;
        let cancelled = false;
        const isCurrent = () => !cancelled
            && accountLoadRef.current === request
            && accountOperationScopeRef.current.isCurrent(operationScope);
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
            forceNewStartRef.current = false;
            answerOperationRef.current = null;
            lifelineOperationRef.current = null;
            isStartingRef.current = false;
            answerLockRef.current = false;
            lifelineBusyRef.current = false;
            savePhaseRef.current = 0;
            serverResultRef.current = null;
            sessionAnswersRef.current = [];
            setQuestions([]);
            setUserDiamonds(0);
            setIsVip(false);
            setAccessToken(null);
            setAwardedDiamonds(null);
            setSettlementResult(null);
            setSaveErrorPayload(null);
            setActionError(null);
            setStreak(0);
            setHotStreak(0);
            setDiamondsEarned(0);
            setMisses(0);
            setLifelinesUsedThisGame(0);
            setSkipUsedThisQuestion(false);
            setTimeoutRetryQuestionId(null);
            setIsTimeoutRetrying(false);
            setHighScore(0);
            setHighScoreResolved(false);
            setHighScorePersistenceError('');
            setConfirmedNewHighScore(false);
            streakRef.current = 0;
            diamondsEarnedRef.current = 0;
            missesRef.current = 0;
            currentIndexRef.current = 0;
            setIsPaused(false);
            setGameState('ready');
        }
        async function init() {
            const user = resolvedUser;
            if (user) {
                setUserId(user.id);
                try { setAccessToken(getAccessToken()); } catch (e) { /* anonymous report still allowed */ }
                // Check VIP status
                await DiamondEngine.init(user.id);
                const vipStatus = await DiamondEngine.isVIP();
                if (!isCurrent()) return;
                setIsVip(vipStatus);
                // Load the read-only public projection for the lobby. A failed
                // read is not a zero score; completed runs are compared and
                // projected by the server settlement authority below.
                try {
                    const { data, error } = await supabase
                        .from('endless_high_scores')
                        .select('high_score')
                        .eq('user_id', user.id)
                        .eq('mode', 'random')
                        .maybeSingle();
                    if (!isCurrent()) return;
                    if (error) throw error;
                    setHighScore(data?.high_score || 0);
                    setHighScoreResolved(true);
                    setHighScorePersistenceError('');
                } catch (e) {
                    console.warn('[Endless] High-score read failed:', e?.message || e);
                    if (isCurrent()) {
                        setHighScorePersistenceError('Your Existing High Score Could Not Be Displayed. Completed Runs Still Use The Server-Owned Record Authority.');
                    }
                }
                // Load user diamonds
                try {
                    const { data: profile } = await readOwnProfile(supabase, 'diamonds', { expectId: user.id });
                    if (!isCurrent()) return;
                    if (profile) setUserDiamonds(profile.diamonds || 0);
                } catch (e) {
                    console.warn('Failed to load diamonds:', e);
                }
            } else {
                // Account-scoped recovery must never inherit the previous
                // browser user's custody key after a sign-out/account switch.
                setUserId(null);
                setAccessToken(null);
                setIsVip(false);
                setUserDiamonds(0);
            }
            // Load settings from the shared 'trivia_settings' store that
            // /hub/trivia/settings now writes to (one settings system).
            // showPanel is stripped: it is component state, never persisted.
            try {
                const savedSettings = localStorage.getItem('trivia_settings');
                if (savedSettings) {
                    const parsed = JSON.parse(savedSettings) || {};
                    delete parsed.showPanel;
                    // `audio` is owned by triviaAudio (see the mirror effect
                    // below), not by this blob — otherwise a stale copy here
                    // silently un-mutes a player who muted somewhere else.
                    delete parsed.audio;
                    setSettings(prev => ({ ...prev, ...parsed }));
                }
            } catch (e) { console.warn("[endless.js]", e); }
            settingsLoadedRef.current = true;

            // Questions are dealt by the server when a game starts - nothing
            // to preload here.
            if (!isCurrent()) return;
            setIsLoading(false);
        }
        init();
        return () => { cancelled = true; };
    }, [avatarUser?.id, authLoading]);

    // Realtime: Refresh data when scores/diamonds change
    useEffect(() => {
        if (!userId) return;
        const _ch = supabase
            .channel(`trivia-endless:${userId}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'endless_high_scores', filter: `user_id=eq.${userId}` }, async () => {
                const operationScope = accountOperationScopeRef.current.capture();
                if (operationScope.identity !== userId) return;
                try {
                    const { data, error } = await supabase.from('endless_high_scores').select('high_score').eq('user_id', userId).eq('mode', 'random').maybeSingle();
                    if (!accountOperationScopeRef.current.isCurrent(operationScope)) return;
                    if (error) {
                        setHighScorePersistenceError('Your High Score Could Not Be Refreshed. Only A Server-Confirmed Projection Can Show A Record.');
                    } else {
                        setHighScore(data?.high_score || 0);
                        setHighScoreResolved(true);
                        setHighScorePersistenceError('');
                    }
                    const { data: profile } = await readOwnProfile(supabase, 'diamonds', { expectId: userId });
                    if (!accountOperationScopeRef.current.isCurrent(operationScope)) return;
                    if (profile) setUserDiamonds(profile.diamonds || 0);
                } catch (e) {
                    if (!accountOperationScopeRef.current.isCurrent(operationScope)) return;
                    console.warn('[Endless] Realtime refresh failed:', e);
                    setHighScorePersistenceError('Your High Score Could Not Be Refreshed. Only A Server-Confirmed Projection Can Show A Record.');
                }
            })
            .subscribe();
        return () => { supabase.removeChannel(_ch); };
    }, [userId]);

    function applyAuthoritativeHighScoreProjection(
        settlement,
        operationScope = accountOperationScopeRef.current.capture(),
    ) {
        if (operationScope.identity !== (userId || null)
            || !accountOperationScopeRef.current.isCurrent(operationScope)) return false;
        const projection = settlement?.highScoreProjection;
        if (isPersistedEndlessHighScoreProjection(projection)
            && projection.verifiedCorrect === settlement?.correct) {
            setHighScore(projection.highScore);
            setHighScoreResolved(true);
            setConfirmedNewHighScore(projection.improved);
            setHighScorePersistenceError('');
            return true;
        }
        setConfirmedNewHighScore(false);
        if (isIneligibleEndlessHighScoreProjection(projection)) {
            setHighScorePersistenceError('Your Run And Diamond Award Were Settled, But This Recovered Run Is Not Eligible For A High-Score Projection. No Record Claim Is Being Shown.');
            return true;
        }
        setHighScorePersistenceError('Your Run And Diamond Award Were Settled, But The Server High-Score Projection Is Still Pending. No Record Claim Is Being Shown.');
        return false;
    }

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

    // Save settings to localStorage when changed. Merges into whatever the
    // settings page stored so this page never clobbers keys it doesn't own
    // (difficulty / timerEnabled / hintsEnabled live in the same object).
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
        } catch (e) { console.warn("[endless.js]", e); }
    }, [settings.haptics, settings.screenShake, settings.intensity, settings.audio]);

    // Unmount-only cleanup for the question-advance timeout.
    //
    // This used to live in the per-tick side-effect cleanup below. Because that
    // effect re-runs on every timer tick / showResult flip, answering a question
    // scheduled the advance timeout and the effect's PREVIOUS cleanup then
    // cancelled it microseconds later — the board froze on the revealed answer
    // and never advanced, never saved and never reached game over. Keeping the
    // clear here means it only fires when the page actually unmounts.
    useEffect(() => {
        return () => {
            if (answerTimeoutRef.current) clearTimeout(answerTimeoutRef.current);
            if (actionErrorTimerRef.current) clearTimeout(actionErrorTimerRef.current);
            if (shareStatusTimeoutRef.current) clearTimeout(shareStatusTimeoutRef.current);
        };
    }, []);

    // Visibility-based pause: sets overlay UI (timer stopped by useTriviaTimer; resume is explicit here)
    useEffect(() => {
        const handleVisibilityChange = () => {
            if (document.hidden && gameState === 'playing' && timer.isTimerRunning) setIsPaused(true);
        };
        document.addEventListener('visibilitychange', handleVisibilityChange);
        return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
    }, [gameState, timer.isTimerRunning]);

    async function resumeServerRun() {
        if (isStartingRef.current) return;
        if (!userId) {
            router.push('/auth/login?redirect=/hub/trivia/endless');
            return;
        }
        const operationScope = accountOperationScopeRef.current.capture();
        if (operationScope.identity !== userId) return;
        const startOperation = { operationScope };
        isStartingRef.current = true;
        startOperationRef.current = startOperation;
        setIsLoading(true);
        setLoadError(null);
        try {
            let resumed = await serverRun.resume({ count: QUESTIONS_PER_SESSION });
            if (!accountOperationScopeRef.current.isCurrent(operationScope)) return;
            if (resumed?.resumedSettlement && resumed.settlement) {
                const settled = resumed.settlement;
                const authority = authoritativeEndlessSettlement(settled);
                if (!authority) throw new Error('invalid_endless_settlement_authority');
                serverResultRef.current = settled;
                setSettlementResult(settled);
                const correct = authority.correct;
                const awarded = authority.diamondsAwarded;
                streakRef.current = correct;
                diamondsEarnedRef.current = correct;
                setStreak(correct);
                setDiamondsEarned(correct);
                setAwardedDiamonds(awarded);
                applyAuthoritativeHighScoreProjection(settled, operationScope);
                setGameState('gameover');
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
                        nonPaidMissCount: Number.isInteger(receipt?.nonPaidMissCount)
                            ? receipt.nonPaidMissCount
                            : resumed.nonPaidMissCount,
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
                            nonPaidMissCount: Number.isInteger(error?.payload?.nonPaidMissCount)
                                ? error.payload.nonPaidMissCount
                                : resumed.nonPaidMissCount,
                            runMissLimitReached: true,
                        };
                    } else {
                        timeoutReplayFailure = {
                            questionId: code === 'position_out_of_order'
                                && typeof error?.payload?.priorQuestionId === 'string'
                                ? error.payload.priorQuestionId
                                : pendingTimeoutQuestionId,
                            message: code === 'position_out_of_order'
                                ? 'An Earlier Expired Question Still Needs Server Confirmation. Confirm It Before The Run Resumes.'
                                : 'The Expired Answer Is Still Waiting For Server Confirmation. Retry It To Resume This Run.',
                        };
                    }
                }
            }

            const resumedQuestions = Array.isArray(resumed?.questions) ? resumed.questions : [];
            if (resumedQuestions.length === 0) throw new Error('resume_questions_missing');
            if (!Number.isInteger(resumed?.nonPaidMissCount)
                || resumed.nonPaidMissCount < 0
                || typeof resumed?.runMissLimitReached !== 'boolean') {
                throw new Error('resume_run_boundary_missing');
            }
            const projection = projectPhase9Recovery(resumedQuestions, {
                authoritativeFailureCount: resumed.nonPaidMissCount,
            });
            setQuestions(resumedQuestions);
            sessionAnswersRef.current = projection.recordedAnswers;
            streakRef.current = projection.correctCount;
            diamondsEarnedRef.current = projection.correctCount;
            missesRef.current = projection.wrongCount;
            currentIndexRef.current = Math.min(projection.questionIndex, Math.max(0, resumedQuestions.length - 1));
            setStreak(projection.correctCount);
            setHotStreak(0);
            setDiamondsEarned(projection.correctCount);
            setMisses(projection.wrongCount);
            setCurrentIndex(currentIndexRef.current);
            setAwardedDiamonds(null);
            setSettlementResult(null);
            setVerdict(null);
            setIsPaused(false);
            setGameDurationSec(0);
            setLifelinesUsedThisGame(Math.min(
                MAX_LIFELINES_PER_GAME,
                Math.max(0, Number(resumed.paidSkipCount) || 0),
            ));
            setConfirmedNewHighScore(false);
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

            if (timeoutReplayTerminal || projection.complete || resumed.runMissLimitReached === true
                || projection.wrongCount >= MAX_MISSES) {
                setGameState('saving');
                await saveGameResult(operationScope);
            } else {
                setGameState('playing');
            }
        } catch (error) {
            if (!accountOperationScopeRef.current.isCurrent(operationScope)
                || isStaleAccountOperation(error)) return;
            console.warn('[Endless] Resume failed:', error?.message || error);
            setLoadError(startErrorMessage(error, 'Could Not Resume This Account-Scoped Run. Check Your Connection And Try Again.'));
            setGameState('ready');
        } finally {
            if (startOperationRef.current === startOperation) {
                startOperationRef.current = null;
                isStartingRef.current = false;
                if (accountOperationScopeRef.current.isCurrent(operationScope)) setIsLoading(false);
            }
        }
    }

    async function startGame() {
        const forceNew = forceNewStartRef.current;
        forceNewStartRef.current = false;
        if (!userId) {
            setLoadError('Please Sign In To Play Endless Trivia.');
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

        // Open the server session BEFORE resetting the prior run's settled
        // record or charging, so a failed "Play Again" from gameover never
        // wipes settlementResult into a broken "Retry Record Projection" loop.
        let served;
        setIsLoading(true);
        try {
            served = await serverRun.start({ count: QUESTIONS_PER_SESSION });
            if (!accountOperationScopeRef.current.isCurrent(operationScope)) return;
        } catch (e) {
            console.warn('[Endless] Server session start failed:', e?.message || e);
            if (!accountOperationScopeRef.current.isCurrent(operationScope)
                || isStaleAccountOperation(e)) return;
            // A 402 is the balance gate, not a connection problem: show the
            // Not Enough Diamonds state alone instead of both messages.
            if (e?.status === 402) {
                setShowOutOfDiamonds(true);
                return;
            }
            setLoadError(startErrorMessage(e, 'We Could Not Load Any Questions Right Now. Please Check Your Connection And Try Again.'));
            return;
        } finally {
            if (accountOperationScopeRef.current.isCurrent(operationScope)) setIsLoading(false);
        }
        if (!served || !Array.isArray(served.questions) || served.questions.length === 0) {
            // Preserve the durable start pointer: the server may already have
            // charged this session. Retry must re-adopt that same entry rather
            // than erase custody and create a second charge.
            setLoadError('We Could Not Confirm The Dealt Questions. Retry This Same Entry Request.');
            return;
        }

        // Reset the per-game save pipeline only after the new session is dealt.
        savePhaseRef.current = 0;
        serverResultRef.current = null;
        sessionAnswersRef.current = [];
        setSaveErrorPayload(null);
        setSettlementResult(null);
        setConfirmedNewHighScore(false);

        if (Number.isFinite(served.newBalance)) setUserDiamonds(served.newBalance);
        if (served.entryState === 'charged' && served.entryCost > 0) {
            busEmit.diamondsSpent(served.entryCost, 'Endless entry');
        }
        setQuestions(served.questions);
        setIsPaused(false);
        setGameState('playing');
        setStreak(0);
        setHotStreak(0);
        setDiamondsEarned(0);
        setMisses(0);
        setCurrentIndex(0);
        setGameDurationSec(0);
        streakRef.current = 0;
        diamondsEarnedRef.current = 0;
        missesRef.current = 0;
        setAwardedDiamonds(null);
        currentIndexRef.current = 0;
        setVerdict(null);
        answerLockRef.current = false;
        trivia.reset();
        // Reset all lifeline states for new game
        setSkipUsedThisQuestion(false);
        setTimeoutRetryQuestionId(null);
        setIsTimeoutRetrying(false);
        setActionError(null);
        setLifelinesUsedThisGame(Math.min(
            MAX_LIFELINES_PER_GAME,
            Math.max(0, Number(served.paidSkipCount) || 0),
        ));
        // Start shot clock
        resetShotClock();
        setScreenShake(false);
        startTimeRef.current = Date.now();
        } finally {
            if (startOperationRef.current === startOperation) {
                startOperationRef.current = null;
                isStartingRef.current = false;
            }
        }
    }

    // Side-effects of timer tick: haptics and screenShake.
    // useTriviaTimer owns the countdown; triviaAudio.clockHeartbeatTick owns the
    // single global-mute-respecting heartbeat below (never run a duplicate oscillator).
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

        // Screen shake (if enabled)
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

    // Handle timeout - one miss, not instant game over. The timeout is
    // recorded server-side as a skip (displayIndex -1), which session-answer
    // grades as wrong, so the verdict path counts the miss and reveals the
    // correct answer exactly like a wrong tap.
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
        setCurrentIndex(retryIndex);
        currentIndexRef.current = retryIndex;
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

    function leaveRetiredRun(error) {
        if (!isRetiredTriviaRunError(error)) return false;
        serverRun.reset();
        answerLockRef.current = false;
        lifelineBusyRef.current = false;
        sessionAnswersRef.current = [];
        serverResultRef.current = null;
        savePhaseRef.current = 0;
        setQuestions([]);
        setTimeoutRetryQuestionId(null);
        setIsTimeoutRetrying(false);
        setSkipUsedThisQuestion(false);
        setActionError(null);
        setSaveErrorPayload(null);
        setSettlementResult(null);
        setAwardedDiamonds(null);
        setIsPaused(false);
        setGameState('ready');
        setLoadError('That Server Run Is Closed Or Expired. Its Custody Was Retired; Start A Fresh Run.');
        timer.setIsTimerRunning(false);
        return true;
    }

    function finalizeDuration() {
        if (startTimeRef.current) {
            setGameDurationSec(Math.max(0, Math.round((Date.now() - startTimeRef.current) / 1000)));
        }
    }

    // The server atomically derives VIP/price, locks the run, enforces the
    // three-skip cap, posts the Diamond debit (when owed), records the binding
    // -1 answer and returns one immutable receipt. Retrying this exact
    // session/question replays that receipt without another debit.
    async function useSkipQuestion() {
        const operationScope = accountOperationScopeRef.current.capture();
        if (operationScope.identity !== (userId || null)) return;
        if (trivia.showResult || skipUsedThisQuestion || answerLockRef.current) return;
        const question = questions[currentIndexRef.current];
        const sessionId = serverRun.sessionId;
        if (!question?.id || !sessionId) return;
        if (lifelinesUsedThisGame >= MAX_LIFELINES_PER_GAME) {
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
                || skipReceipt.paidSkipCount > MAX_LIFELINES_PER_GAME
                || !Number.isInteger(skipReceipt.nonPaidMissCount)
                || skipReceipt.nonPaidMissCount < 0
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
            setLifelinesUsedThisGame(skipReceipt.paidSkipCount);
            const authoritativeMisses = Math.min(MAX_MISSES, skipReceipt.nonPaidMissCount);
            missesRef.current = authoritativeMisses;
            setMisses(authoritativeMisses);

            completed = true;

            // A replay can report that another device already reached the
            // terminal miss boundary after this skip originally committed.
            // Settle instead of advancing into a server-refused answer.
            if (skipReceipt.runMissLimitReached) {
                endRun(operationScope);
                return;
            }

            // Move to next question without penalty (keep streak). If the
            // roster somehow runs out, end the run instead of advancing into
            // an empty board.
            if (currentIndexRef.current + 1 >= questions.length) {
                endRun(operationScope);
                return;
            }
            triviaAudio.questionSpotlightDeal();
            triggerTriviaHaptic('deal');
            setCurrentIndex(prev => { const next = prev + 1; currentIndexRef.current = next; return next; });
            trivia.reset();
            setVerdict(null);
            setSkipUsedThisQuestion(false);
            answerLockRef.current = false;
            resetShotClock();
        } catch (error) {
            if (!accountOperationScopeRef.current.isCurrent(operationScope)
                || isStaleAccountOperation(error)) return;
            console.warn('[Endless] Paid skip record failed:', error?.message || error);
            const code = error?.payload?.error || error?.code || error?.message;
            if (leaveRetiredRun(error)) {
                completed = true;
                return;
            }
            if (Number.isInteger(error?.payload?.newBalance)) {
                setUserDiamonds(error.payload.newBalance);
            }
            if (Number.isInteger(error?.payload?.paidSkipCount)) {
                setLifelinesUsedThisGame(Math.min(MAX_LIFELINES_PER_GAME, error.payload.paidSkipCount));
            }
            if (Number.isInteger(error?.payload?.nonPaidMissCount)) {
                const authoritativeMisses = Math.min(MAX_MISSES, Math.max(0, error.payload.nonPaidMissCount));
                missesRef.current = authoritativeMisses;
                setMisses(authoritativeMisses);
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
                    setActionError('The Server Requested An Earlier Question That Is Missing From This Run. Reload And Resume The Same Run Before Continuing.');
                }
            } else if (error?.status === 402 || code === 'insufficient_diamonds') {
                setShowOutOfDiamonds(true);
                setActionError(null);
            } else if (code === 'paid_skip_limit_reached') {
                setActionError('The Server-Verified Three-Skip Limit Has Been Reached For This Run.');
            } else if (code === 'run_miss_limit_reached') {
                completed = true;
                setActionError(null);
                endRun(operationScope);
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
        const q = questions[currentIndex];
        if (!q || typeof q.id !== 'string') return;
        const pendingTimeoutId = timeoutRetryQuestionId || serverRun.pendingTimeoutQuestionId;
        const retryingTimeout = displayIndex === -1
            && allowPendingTimeoutRetry
            && pendingTimeoutId === q.id;
        if (answerOperationRef.current) return;
        if ((answerLockRef.current && !retryingTimeout) || trivia.showResult) return;
        const answerOperation = { operationScope, questionId: q.id };
        answerLockRef.current = true;
        answerOperationRef.current = answerOperation;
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
            console.warn('[Endless] Answer grading failed:', e?.message || e);
            if (!accountOperationScopeRef.current.isCurrent(operationScope)
                || isStaleAccountOperation(e)) return;
            const code = e?.payload?.error || e?.code || e?.message;
            if (leaveRetiredRun(e)) return;
            if (Number.isInteger(e?.payload?.nonPaidMissCount)) {
                const authoritativeMisses = Math.min(MAX_MISSES, Math.max(0, e.payload.nonPaidMissCount));
                missesRef.current = authoritativeMisses;
                setMisses(authoritativeMisses);
            }
            if (code === 'run_miss_limit_reached') {
                setTimeoutRetryQuestionId(null);
                setIsTimeoutRetrying(false);
                endRun(operationScope);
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
                    setActionError('The Server Requested An Earlier Question That Is Missing From This Run. Reload And Resume The Same Run Before Continuing.');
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

    // Side effects that used to key off the client-computed correct_index now
    // key off the server verdict. Zero answer-key reads in the play path.
    function applyVerdict(q, displayIndex, v, operationScope) {
        setVerdict(v);
        trivia.setShowResult(true);
        sessionAnswersRef.current.push({ questionId: q.id, displayIndex });

        const hasAuthoritativeMissCount = Number.isInteger(v?.nonPaidMissCount)
            && v.nonPaidMissCount >= 0;
        const authoritativeMissCount = hasAuthoritativeMissCount
            ? Math.min(MAX_MISSES, v.nonPaidMissCount)
            : null;
        if (hasAuthoritativeMissCount) {
            missesRef.current = authoritativeMissCount;
            setMisses(authoritativeMissCount);
        }

        if (v?.wasCorrect === true) {
            // Server payout is count-based for endless: 1 diamond per correct
            // answer (capped daily at settle time). The old streak-multiplier
            // and speed-bonus diamond math promised amounts the server never
            // pays, so the running total now mirrors the real formula.
            const nextStreak = streakRef.current + 1;
            setDiamondsEarned(prev => { const next = prev + 1; diamondsEarnedRef.current = next; return next; });
            setStreak(prev => { const next = prev + 1; streakRef.current = next; return next; });
            setHotStreak(prev => prev + 1);
            if (nextStreak > 0 && nextStreak % 5 === 0) {
                triviaAudio.milestoneFanfare();
                triggerTriviaHaptic('streak');
            } else {
                triviaAudio.dramaticRevealCorrect(nextStreak);
                triggerTriviaHaptic(nextStreak >= 3 ? 'streak' : 'correct');
            }
            busEmit.decisionCorrect(streakRef.current);
            if (v?.runMissLimitReached === true) {
                if (answerTimeoutRef.current) clearTimeout(answerTimeoutRef.current);
            if (actionErrorTimerRef.current) clearTimeout(actionErrorTimerRef.current);
                answerTimeoutRef.current = setTimeout(() => {
                    answerTimeoutRef.current = null;
                    if (accountOperationScopeRef.current.isCurrent(operationScope)) endRun(operationScope);
                }, 1000);
            } else if (isTriviaAutoAdvanceEnabled()) {
                scheduleAdvance(1000, operationScope);
            }
        } else {
            const missCount = hasAuthoritativeMissCount
                ? authoritativeMissCount
                : missesRef.current + 1;
            missesRef.current = missCount;
            setMisses(missCount);
            setHotStreak(0);
            triviaAudio.dramaticRevealWrong();
            triggerTriviaHaptic('wrong');
            busEmit.decisionIncorrect(streakRef.current);
            if (isTriviaScreenShakeEnabled()) busEmit.screenShake('medium');
            if (!v?.voided && userId && isValidTriviaUuid(q?.id)) {
                recordWrongAnswerIntoSpacedRepetition(userId, q.id, accessToken || getAccessToken());
            }
            if (v?.runMissLimitReached === true || missCount >= MAX_MISSES) {
                // Third miss: hold the reveal, then settle the run.
                if (answerTimeoutRef.current) clearTimeout(answerTimeoutRef.current);
            if (actionErrorTimerRef.current) clearTimeout(actionErrorTimerRef.current);
                answerTimeoutRef.current = setTimeout(() => {
                    answerTimeoutRef.current = null;
                    if (accountOperationScopeRef.current.isCurrent(operationScope)) endRun(operationScope);
                }, 1500);
            }
        }
    }

    function advanceNow(operationScope = accountOperationScopeRef.current.capture()) {
        if (answerTimeoutRef.current) {
            clearTimeout(answerTimeoutRef.current);
            answerTimeoutRef.current = null;
        }
        if (!accountOperationScopeRef.current.isCurrent(operationScope)) return;
        if (verdict?.runMissLimitReached === true || missesRef.current >= MAX_MISSES
            || currentIndexRef.current + 1 >= questions.length) {
            endRun(operationScope);
            return;
        }
        triviaAudio.questionSpotlightDeal();
        triggerTriviaHaptic('deal');
        setCurrentIndex(prev => { const next = prev + 1; currentIndexRef.current = next; return next; });
        setVerdict(null);
        trivia.reset();
        setSkipUsedThisQuestion(false);
        answerLockRef.current = false;
        resetShotClock();
    }

    // Advance to the next question after the reveal, or end the run when the
    // 100-question roster is exhausted (a fresh game is a fresh session).
    function scheduleAdvance(delayMs, operationScope) {
        if (answerTimeoutRef.current) clearTimeout(answerTimeoutRef.current);
        answerTimeoutRef.current = setTimeout(() => {
            answerTimeoutRef.current = null;
            if (!accountOperationScopeRef.current.isCurrent(operationScope)) return;
            if (typeof document !== 'undefined' && document.querySelector('[role="dialog"][aria-modal="true"]')) {
                return;
            }
            if (currentIndexRef.current + 1 >= questions.length) {
                endRun(operationScope);
                return;
            }
            triviaAudio.questionSpotlightDeal();
            triggerTriviaHaptic('deal');
            setCurrentIndex(prev => { const next = prev + 1; currentIndexRef.current = next; return next; });
            setVerdict(null);
            trivia.reset();
            setSkipUsedThisQuestion(false);
            answerLockRef.current = false;
            resetShotClock();
        }, delayMs);
    }

    async function handleShareEndlessResult() {
        const result = await shareResult({
            sessionId: serverResultRef.current?.sessionId,
            mode: 'Endless',
            score: streak,
            diamonds: creditedDiamonds,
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

    function endRun(operationScope = accountOperationScopeRef.current.capture()) {
        if (operationScope.identity !== (userId || null)
            || !accountOperationScopeRef.current.isCurrent(operationScope)) return;
        finalizeDuration();
        setGameState('saving');
        saveGameResult(operationScope);
    }

    const [saveErrorPayload, setSaveErrorPayload] = useState(null);
    const savePhaseRef = useRef(0); // 0=not settled, 1=authoritative settlement received
    // Server settlement result, kept in a ref so a saving_error retry re-uses
    // the already-paid result instead of re-submitting a closed session.
    const serverResultRef = useRef(null);

    // Keep the settling pointer through the response-to-render gap, then
    // retire it only after BOTH settlement and the high-score projection are
    // terminal. A pending projection is recoverable work, not success: the
    // same session/request custody must survive reload and an explicit retry.
    useEffect(() => {
        const projection = serverResultRef.current?.highScoreProjection;
        if (gameState === 'gameover'
            && serverResultRef.current?.sessionId
            && isTerminalEndlessHighScoreProjection(projection)) {
            serverRun.acknowledgeSettlement();
        }
    }, [gameState, awardedDiamonds, settlementResult, serverRun.acknowledgeSettlement, userId]);

    async function saveGameResult(operationScope = accountOperationScopeRef.current.capture()) {
        if (operationScope.identity !== (userId || null)
            || !accountOperationScopeRef.current.isCurrent(operationScope)) return;
        const isCurrentAccountOperation = () => accountOperationScopeRef.current.isCurrent(operationScope);
        if (!userId) {
            setGameState('gameover');
            return;
        }

        try {
            // Phase 1: settle the run server-side (only if not already
            // settled). The server grades from the answers it stored at tap
            // time, applies the daily cap and pays per correct answer through
            // a locked RPC - no client-side crediting, ever. Paid skips and
            // timeouts were already bound through session-answer and their
            // stable displayIndex -1 receipts are included in this replay.
            if (savePhaseRef.current < 1) {
                const submitted = await serverRun.submit(
                    sessionAnswersRef.current.map(a => ({
                        questionId: a.questionId,
                        displayIndex: a.displayIndex
                    }))
                );
                if (!isCurrentAccountOperation()) return;
                if (!authoritativeEndlessSettlement(submitted)) {
                    throw new Error('invalid_endless_settlement_authority');
                }
                serverResultRef.current = submitted;
                setSettlementResult(submitted);
                savePhaseRef.current = 1;

                // Local balance from the server's post-award number, with a
                // fresh profiles read as the fallback.
                if (Number.isFinite(submitted?.newBalance)) {
                    setUserDiamonds(submitted.newBalance);
                } else {
                    const { data: profile } = await readOwnProfile(supabase, 'diamonds', { expectId: userId });
                    if (!isCurrentAccountOperation()) return;
                    if (profile) setUserDiamonds(profile.diamonds || 0);
                }
                if ((submitted?.diamondsAwarded || 0) > 0) {
                    busEmit.diamondsEarned(submitted.diamondsAwarded, 'Endless Mode');
                }
            }
            const settled = serverResultRef.current || {};
            const authority = authoritativeEndlessSettlement(settled);
            if (!authority) throw new Error('invalid_endless_settlement_authority');
            const awarded = authority.diamondsAwarded;
            const serverCorrect = authority.correct;

            // Show what the server actually graded and credited, not what the
            // client hoped for.
            setAwardedDiamonds(awarded);
            setStreak(serverCorrect);
            streakRef.current = serverCorrect;
            setDiamondsEarned(serverCorrect);
            diamondsEarnedRef.current = serverCorrect;

            // session-submit projects the verified score through a max-only,
            // server-owned authority. The browser can read the public board,
            // but it cannot write or decide that a record improved.
            applyAuthoritativeHighScoreProjection(settled, operationScope);

            // Success! Game saved — reset phase for next game.
            setGameState('gameover');
            setSaveErrorPayload(null);
            savePhaseRef.current = 0;
        } catch (e) {
            console.warn('[Endless] Failed to save game result:', e);
            if (!isCurrentAccountOperation() || isStaleAccountOperation(e)) return;
            if (leaveRetiredRun(e)) return;
            // Save failed (network drop) -> Provide Retry UI (savePhaseRef preserves progress)
            setSaveErrorPayload({ finalDiamonds: diamondsEarnedRef.current, finalStreak: streakRef.current });
            setGameState('saving_error');
        }
    }

    // Retry function for network drops — resumes from where it left off
    const handleRetrySave = () => {
        setGameState('saving');
        setSaveErrorPayload(null);
        saveGameResult(); // savePhaseRef skips already-completed steps
    };

    const retryHighScoreProjection = async () => {
        if (isStartingRef.current || !userId) return;
        const operationScope = accountOperationScopeRef.current.capture();
        if (operationScope.identity !== userId) return;
        const retryOperation = { operationScope };
        isStartingRef.current = true;
        startOperationRef.current = retryOperation;
        setIsLoading(true);
        try {
            const resumed = await serverRun.resume({ count: QUESTIONS_PER_SESSION });
            if (!accountOperationScopeRef.current.isCurrent(operationScope)) return;
            if (!resumed?.resumedSettlement || !resumed.settlement) {
                throw new Error('projection_retry_settlement_missing');
            }
            const settled = resumed.settlement;
            if (!authoritativeEndlessSettlement(settled)) {
                throw new Error('invalid_endless_settlement_authority');
            }
            serverResultRef.current = settled;
            setSettlementResult(settled);
            applyAuthoritativeHighScoreProjection(settled, operationScope);
        } catch (error) {
            if (!accountOperationScopeRef.current.isCurrent(operationScope)
                || isStaleAccountOperation(error)) return;
            console.warn('[Endless] High-score projection retry failed:', error?.message || error);
            setHighScorePersistenceError('The Server High-Score Projection Is Still Pending. Retry The Same Settled Run; No Record Claim Is Being Shown.');
        } finally {
            if (startOperationRef.current === retryOperation) {
                startOperationRef.current = null;
                isStartingRef.current = false;
                if (accountOperationScopeRef.current.isCurrent(operationScope)) setIsLoading(false);
            }
        }
    };

    // Play Again - the server deals a FRESH roster for every session (the
    // just-played questions are now in trivia_user_question_history), and
    // startGame() opens the new session BEFORE charging another entry fee.
    function playAgain() {
        if (!isTerminalEndlessHighScoreProjection(
            serverResultRef.current?.highScoreProjection)) return;
        serverRun.acknowledgeSettlement();
        forceNewStartRef.current = true;
        startGame();
    }

    function pauseGame() {
        if (gameState !== 'playing') return;
        timer.setIsTimerRunning(false);
        setIsPaused(true);
    }

    function resumePausedGame() {
        setIsPaused(false);
        if (settingsRef.current?.timerEnabled !== false) {
            timer.setIsTimerRunning(true);
        }
    }


    const creditedDiamonds = awardedDiamonds != null ? awardedDiamonds : diamondsEarned;
    const highScoreProjectionPending = gameState === 'gameover'
        && Boolean(userId)
        && !isTerminalEndlessHighScoreProjection(settlementResult?.highScoreProjection);
    const activeTimeoutRetryQuestionId = timeoutRetryQuestionId || serverRun.pendingTimeoutQuestionId;
    const timeoutRetryRequired = gameState === 'playing'
        && Boolean(currentQuestion?.id)
        && activeTimeoutRetryQuestionId === currentQuestion.id;
    // The pill is a short painted slot (about eight characters at 375px);
    // longer state, balance and timer copy is printed on the glass below.
    const balanceLabel = isVip ? 'VIP' : 'Ready';
    const stateLabel = showOutOfDiamonds
        ? 'Balance'
        : gameState === 'playing' && isPaused
            ? 'Paused'
            : isLoading
                ? 'Loading'
                : {
                    ready: !userId ? 'Sign In' : serverRun.hasRecoverableSession ? 'Resume' : balanceLabel,
                    playing: timeoutRetryRequired
                        ? 'Confirm'
                        : (settings.timerEnabled !== false ? `${formatTriviaDisplayNumber(timer.timeLeft)} Sec` : 'Live'),
                    saving: 'Saving',
                    saving_error: 'Retry',
                    gameover: highScoreProjectionPending ? 'Retry' : 'Final',
                }[gameState] || balanceLabel;

    const endlessCostLabel = isVip ? 'VIP Free' : `${formatTriviaDisplayNumber(GAME_ENTRY_COST)} Diamonds`;
    const primaryAction = showOutOfDiamonds
        ? { label: 'Get Diamonds', onClick: () => router.push('/hub/diamond-store') }
        : gameState === 'playing' && isPaused
            ? { label: 'Resume Game', onClick: resumePausedGame }
        : gameState === 'ready'
            ? {
                label: !userId
                    ? 'Sign In To Play'
                    : serverRun.hasRecoverableSession
                        ? 'Resume Endless Run'
                        : loadError ? 'Try Again' : `Start Endless (${endlessCostLabel})`,
                onClick: !userId
                    ? () => router.push('/auth/login?redirect=/hub/trivia/endless')
                    : serverRun.hasRecoverableSession ? resumeServerRun : startGame,
                disabled: isLoading,
                'aria-disabled': isLoading,
            }
            : gameState === 'playing'
                ? timeoutRetryRequired
                    ? { label: isTimeoutRetrying ? 'Confirming Expired Answer' : 'Retry Expired Answer', onClick: retryExpiredQuestion, disabled: isTimeoutRetrying }
                    : { label: 'Pause Game', onClick: pauseGame }
            : gameState === 'saving_error'
                ? { label: 'Retry Save', onClick: handleRetrySave }
                : gameState === 'gameover'
                    ? highScoreProjectionPending
                        ? { label: isLoading ? 'Retrying Record Projection' : 'Retry Record Projection', onClick: retryHighScoreProjection, disabled: isLoading }
                        : { label: `Play Again (${endlessCostLabel})`, onClick: playAgain }
                    : null;

    const secondaryAction = showOutOfDiamonds
        ? { label: 'Close', onClick: () => setShowOutOfDiamonds(false) }
        : (gameState === 'ready' || gameState === 'gameover')
            ? { label: 'Back To Lobby', onClick: () => router.push('/hub/trivia') }
            : null;

    // While the opening state is still loading, the glass holds one short line.
    // Drawing the plates under it and then swapping in the full intro moved them
    // about 400px down the screen (a 0.10 layout shift, measured 2026-12-21, which
    // failed the mobile CLS budget on unrelated pull requests whenever the swap
    // landed inside the measured window). The plates now arrive with the intro.
    const openingStillLoading = gameState === 'ready' && isLoading && !showOutOfDiamonds;
    const consolePrimaryAction = openingStillLoading ? null : primaryAction;
    const consoleSecondaryAction = openingStillLoading ? null : secondaryAction;

    const sessionShell = useTriviaSessionShell({
        userId,
        enabled: gameState === 'playing' && Boolean(currentQuestion),
        isPaused,
        showSettingsPanel,
        hasBlockingModal: showOutOfDiamonds,
    });
    const answeredCount = Math.max(sessionAnswersRef.current.length, streak + misses);
    const endlessRunEndedAfterVerdict = Boolean(
        verdict?.runMissLimitReached === true
        || misses >= MAX_MISSES
        || currentIndex + 1 >= questions.length,
    );
    useTriviaKeyboardControls({
        enabled: sessionShell.keyboardActive && !isPaused && !showSettingsPanel,
        optionCount: currentQuestion?.options?.length || 0,
        canSelect: sessionShell.keyboardActive && !isPaused && !showSettingsPanel && trivia.selectedAnswer === null && !trivia.showResult && !timeoutRetryRequired,
        canAdvance: sessionShell.keyboardActive && !isPaused && !showSettingsPanel && trivia.showResult && !timeoutRetryRequired,
        onSelectOption: gradeAnswer,
        onAdvance: () => advanceNow(),
    });

    const accountBoundaryPending = shouldGateAccountOwnedRender({
        loading: authLoading,
        resolvedIdentity: resolvedAccountId,
        loadedIdentity: userId,
    });
    if (accountBoundaryPending) {
        return (
            <TriviaErrorBoundary pageName="Endless Mode">
                <>
                    <SEOHead title="Endless Trivia - Keep The Streak Alive" description="Endless Poker Trivia On Smarter.Poker: enter a server-verified run, answer until the third miss, use limited lifelines, and review the final settlement receipt." canonical="/hub/trivia/endless" ogImage="https://smarter.poker/api/og/tool-card?tool=trivia&badge=ENDLESS+MODE&title=Endless+Poker+Trivia&subtitle=Three-Miss+Streak+Challenge+%7C+Server-Verified+Runs" />
                    <HubPageSummarySchema page="trivia-endless" />
                    <div className="smarterdesign trivia-challenge-page trivia-challenge-page--endless" data-trivia-family="challenge" data-trivia-surface="endless" data-game-state="loading">
                        <UniversalHeader pageDepth={2} />
                        <PageTransition>
                            <main className="trivia-challenge-shell" aria-labelledby="endless-trivia-title">
                                <TriviaConsole className="trivia-challenge-console" eyebrow="Three Miss Challenge" title="Endless Trivia" titleAs="h1" titleId="endless-trivia-title" subtitle="Keep The Streak Alive" pill="Loading" headerAction={<TriviaHelpButton ariaLabel="Endless Trivia Help" eyebrow="Three Miss Challenge" title="About Endless Trivia" subtitle="Rules, Entry Cost And Lifelines"><HubPageSummary page="trivia-endless" /></TriviaHelpButton>} aria-labelledby="endless-trivia-title" secondaryAction={{ label: 'Back To Trivia', onClick: () => router.push('/hub/trivia') }}>
                                    <section className="trivia-challenge-intro phase9-intro-layout" aria-label="Loading Account Run">
                                        <ResponsiveModeArt art={TRIVIA_INTRO_ART_ENDLESS} priority />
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
        <TriviaErrorBoundary pageName="Endless Mode">
            <>
                <SEOHead
                    title="Endless Trivia - Keep The Streak Alive"
                    description="Endless Poker Trivia On Smarter.Poker: enter a server-verified run, answer until the third miss, use limited lifelines, and review the final settlement receipt."
                    canonical="/hub/trivia/endless"
                    ogImage="https://smarter.poker/api/og/tool-card?tool=trivia&badge=ENDLESS+MODE&title=Endless+Poker+Trivia&subtitle=Three-Miss+Streak+Challenge+%7C+Server-Verified+Runs"
                />
                <HubPageSummarySchema page="trivia-endless" />

                <div
                    className="smarterdesign trivia-challenge-page trivia-challenge-page--endless"
                    data-trivia-family="challenge"
                    data-trivia-surface="endless"
                    data-game-state={gameState}
                    data-screen-shake={screenShake ? 'active' : 'idle'}
                >
                    <UniversalHeader pageDepth={2} />

                    <PageTransition>
                        <main className="trivia-challenge-shell" aria-labelledby="endless-trivia-title">
                            <TriviaConsole
                                className="trivia-challenge-console"
                                eyebrow="Three Miss Challenge"
                                title="Endless Trivia"
                                titleAs="h1"
                                titleId="endless-trivia-title"
                                subtitle="Keep The Streak Alive"
                                pill={stateLabel}
                                onPillClick={stateLabel === 'Resume' ? resumeServerRun : undefined}
                                onClose={gameState === 'playing' || gameState === 'paused' ? () => router.push('/hub/trivia') : undefined}
                                headerAction={(
                                    <TriviaHelpButton
                                        ariaLabel="Endless Trivia Help"
                                        eyebrow="Three Miss Challenge"
                                        title="About Endless Trivia"
                                        subtitle="Rules, Entry Cost And Lifelines"
                                    >
                                        <HubPageSummary page="trivia-endless" />
                                    </TriviaHelpButton>
                                )}
                                aria-labelledby="endless-trivia-title"
                                primaryAction={consolePrimaryAction}
                                secondaryAction={consoleSecondaryAction}
                            >
                                {showOutOfDiamonds && (
                                    <section
                                        className="trivia-challenge-alert"
                                        role="alert"
                                        aria-labelledby="endless-diamonds-title"
                                    >
                                        <h2 id="endless-diamonds-title">Not Enough Diamonds</h2>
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

                                {gameState === 'ready' && isLoading && (
                                    <div className="trivia-challenge-state" role="status" aria-live="polite">
                                        <p>Preparing Endless Trivia</p>
                                    </div>
                                )}

                                {gameState === 'ready' && !isLoading && (
                                    <section className="trivia-challenge-intro phase9-intro-layout" aria-labelledby="endless-ready-title">
                                        <ResponsiveModeArt art={TRIVIA_INTRO_ART_ENDLESS} priority />
                                        <div className="phase9-intro-copy">
                                        <h2 id="endless-ready-title">Answer Until The Third Miss</h2>
                                        <p>
                                            Build The Longest Streak You Can Across A Server-Dealt
                                            Roster Of Every Poker Trivia Category.
                                        </p>
                                        {loadError && (
                                            <p className="trivia-challenge-alert" role="alert">{loadError}</p>
                                        )}
                                        {highScorePersistenceError && (
                                            <p className="trivia-challenge-notice" role="status">{highScorePersistenceError}</p>
                                        )}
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
                                                <dt>Questions Available</dt>
                                                <dd>{formatTriviaDisplayNumber(QUESTIONS_PER_SESSION)}</dd>
                                            </div>
                                            <div className="trivia-challenge-stat">
                                                <dt>Misses Allowed</dt>
                                                <dd>{formatTriviaDisplayNumber(MAX_MISSES)}</dd>
                                            </div>
                                            <div className="trivia-challenge-stat">
                                                <dt>Entry</dt>
                                                <dd>{endlessCostLabel}</dd>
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
                                        <p className="trivia-challenge-note">
                                            Each Correct Answer Earns One Diamond. Skips Do Not Count As Misses.
                                        </p>
                                        </div>
                                    </section>
                                )}

                                {gameState === 'saving' && (
                                    <div className="trivia-challenge-state" role="status" aria-live="polite">
                                        <p>Securing Your Endless Run</p>
                                    </div>
                                )}

                                {gameState === 'saving_error' && (
                                    <section className="trivia-challenge-state trivia-challenge-state--error" role="alert">
                                        <h2>Network Disconnected</h2>
                                        <p>
                                            We Could Not Save Your Score Of {formatTriviaDisplayNumber(saveErrorPayload?.finalStreak)}
                                            {' Correct Answers And '}
                                            {formatTriviaDisplayNumber(saveErrorPayload?.finalDiamonds)} Diamonds.
                                            Check Your Connection And Retry To Protect Your Rewards.
                                        </p>
                                    </section>
                                )}

                                {gameState === 'playing' && currentQuestion && isPaused && (
                                    <section className="trivia-challenge-state trivia-challenge-state--paused" role="status">
                                        <h2>Game Paused</h2>
                                        <p>
                                            You Left The Screen With {formatTriviaDisplayNumber(timer.timeLeft)} Seconds Remaining.
                                        </p>
                                        <button
                                            type="button"
                                            className="trivia-challenge-action"
                                            onClick={resumePausedGame}
                                        >
                                            Resume Game
                                        </button>
                                    </section>
                                )}

                                {gameState === 'playing' && currentQuestion && !isPaused && (
                                    <section
                                        className={`trivia-challenge-stage${screenShake ? ' trivia-challenge-stage--shaking' : ''}`}
                                        aria-labelledby="endless-question-title"
                                    >
                                        <TriviaNetworkBanner />
                                        {actionError && (
                                            <p className="trivia-challenge-alert" role="alert">{actionError}</p>
                                        )}
                                        {timeoutRetryRequired && (
                                            <section className="trivia-challenge-state trivia-challenge-state--error" role="alert" aria-live="assertive" aria-labelledby="endless-timeout-retry-title">
                                                <h3 id="endless-timeout-retry-title">Expired Answer Needs Confirmation</h3>
                                                <p id="endless-timeout-retry-copy">The Run Is Locked On This Question Until Its Exact Timeout Is Recorded By The Server.</p>
                                                <button
                                                    type="button"
                                                    className="trivia-challenge-action"
                                                    onClick={retryExpiredQuestion}
                                                    disabled={isTimeoutRetrying}
                                                    aria-describedby="endless-timeout-retry-copy"
                                                >
                                                    {isTimeoutRetrying ? 'Confirming Expired Answer' : 'Retry Expired Answer'}
                                                </button>
                                            </section>
                                        )}

                                        <dl className="trivia-challenge-stats trivia-challenge-stats--compact">
                                            <div className="trivia-challenge-stat">
                                                <dt>Streak</dt>
                                                <dd>{formatTriviaDisplayNumber(streak)}</dd>
                                            </div>
                                            <div className="trivia-challenge-stat">
                                                <dt>Diamonds</dt>
                                                <dd>{formatTriviaDisplayNumber(diamondsEarned)}</dd>
                                            </div>
                                            <div className="trivia-challenge-stat">
                                                <dt>Misses</dt>
                                                <dd>
                                                    {formatTriviaDisplayNumber(misses)}
                                                    {' Of '}
                                                    {formatTriviaDisplayNumber(MAX_MISSES)}
                                                </dd>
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
                                                aria-controls="endless-game-settings"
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
                                            {lifelinesUsedThisGame > 0 && (
                                                <span className="trivia-challenge-note">
                                                    Lifelines {formatTriviaDisplayNumber(lifelinesUsedThisGame)}
                                                    {' Of '}
                                                    {formatTriviaDisplayNumber(MAX_LIFELINES_PER_GAME)}
                                                </span>
                                            )}
                                        </div>

                                        {showSettingsPanel && (
                                            <section
                                                id="endless-game-settings"
                                                className="trivia-challenge-settings"
                                                aria-labelledby="endless-settings-title"
                                            >
                                                <h3 id="endless-settings-title">Game Settings</h3>
                                                <div className="trivia-challenge-setting">
                                                    <span id="endless-audio-label">Sound Effects</span>
                                                    <button
                                                        type="button"
                                                        role="switch"
                                                        aria-labelledby="endless-audio-label"
                                                        aria-checked={settings.audio}
                                                        className="trivia-challenge-switch"
                                                        onClick={() => syncSoundMutePreference(settings.audio)}
                                                    >
                                                        {settings.audio ? 'On' : 'Off'}
                                                    </button>
                                                </div>
                                                <div className="trivia-challenge-setting">
                                                    <span id="endless-haptics-label">Haptic Vibration</span>
                                                    <button
                                                        type="button"
                                                        role="switch"
                                                        aria-labelledby="endless-haptics-label"
                                                        aria-checked={!reduceMotion && settings.haptics}
                                                        disabled={reduceMotion}
                                                        className="trivia-challenge-switch"
                                                        onClick={() => setSettings(prev => ({ ...prev, haptics: !prev.haptics }))}
                                                    >
                                                        {reduceMotion ? 'Reduced' : settings.haptics ? 'On' : 'Off'}
                                                    </button>
                                                </div>
                                                <div className="trivia-challenge-setting">
                                                    <span id="endless-shake-label">Screen Shake</span>
                                                    <button
                                                        type="button"
                                                        role="switch"
                                                        aria-labelledby="endless-shake-label"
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
                                                    Question {formatTriviaDisplayNumber(currentIndex + 1)} Of {formatTriviaDisplayNumber(questions.length)}
                                                </span>
                                                {(() => {
                                                    const adaptiveTier = getAdaptiveDifficultyTier({ streak: hotStreak, questionIndex: currentIndex });
                                                    return (
                                                        <div className="trivia-play-topbar__badges">
                                                            <span
                                                                className={`trivia-play-topbar__badge tc-ink--${adaptiveTier.consoleInk}`}
                                                                data-adaptive-tier={adaptiveTier.id}
                                                                title={adaptiveTier.subtitle}
                                                            >
                                                                {adaptiveTier.label}
                                                            </span>
                                                        </div>
                                                    );
                                                })()}
                                            </div>
                                            <TriviaQuestionProgress
                                                total={questions.length}
                                                currentIndex={currentIndex}
                                                streak={hotStreak}
                                                label={`Question ${currentIndex + 1} Of ${questions.length}`}
                                            />
                                        </div>
                                        <QuestionShow race={race} remaining={timer.timeLeft} index={currentIndex} total={questions.length} streak={streak} outcome={verdict?.wasCorrect} />
                                        <h2 id="endless-question-title" className="trivia-challenge-question">
                                            <TriviaCardText text={currentQuestion.question} formatText={toTitleCase} structured />
                                        </h2>

                                        <div className="trivia-challenge-options">
                                            {/* TRAIN-WIRE-TRIVIA-ANSWER-OPTION-4: shared option primitive (inline variant) */}
                                            {currentQuestion.options?.map((option, index) => (
                                                <TriviaAnswerOption
                                                    variant="inline"
                                                    key={index}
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

                                        <p className="trivia-challenge-note">
                                            One Diamond Per Correct Answer | {formatTriviaDisplayNumber(DAILY_DIAMOND_CAP)} Daily Maximum
                                        </p>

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
                                            <section className="trivia-challenge-explanation" aria-labelledby="endless-explanation-title">
                                                <h3 id="endless-explanation-title">Why This Is Correct</h3>
                                                <p><TriviaCardText text={verdict.explanation} formatText={toTitleCase} cardStyle="mini" /></p>
                                            </section>
                                        )}

                                        {trivia.showResult && (
                                            <button
                                                type="button"
                                                className="trivia-challenge-action"
                                                onClick={() => advanceNow()}
                                            >
                                                {endlessRunEndedAfterVerdict ? 'View Run Summary' : 'Next Question'}
                                            </button>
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

                                {gameState === 'gameover' && (
                                    <section className="trivia-challenge-state trivia-challenge-state--results" aria-labelledby="endless-results-title">
                                        <h2 id="endless-results-title">Endless Run Complete</h2>
                                        {loadError && (
                                            <p className="trivia-challenge-alert" role="alert">{loadError}</p>
                                        )}
                                        <dl className="trivia-challenge-stats">
                                            <div className="trivia-challenge-stat">
                                                <dt>Correct Answers</dt>
                                                <dd>{formatTriviaDisplayNumber(streak)}</dd>
                                            </div>
                                            <div className="trivia-challenge-stat">
                                                <dt>Diamonds Earned</dt>
                                                <dd>{formatTriviaDisplayNumber(creditedDiamonds)}</dd>
                                            </div>
                                            <div className="trivia-challenge-stat">
                                                <dt>Best Streak</dt>
                                                <dd>{highScoreResolved ? formatTriviaDisplayNumber(highScore) : 'Unavailable'}</dd>
                                            </div>
                                            {gameDurationSec > 0 && (
                                                <div className="trivia-challenge-stat">
                                                    <dt>Run Time</dt>
                                                    <dd>
                                                        {formatTriviaDisplayNumber(Math.floor(gameDurationSec / 60))} Minutes
                                                        {' '}
                                                        {formatTriviaDisplayNumber(gameDurationSec % 60)} Seconds
                                                    </dd>
                                                </div>
                                            )}
                                        </dl>

                                        {awardedDiamonds != null && awardedDiamonds < diamondsEarned && (
                                            <p className="trivia-challenge-note">
                                                Daily Cap Reached. {formatTriviaDisplayNumber(awardedDiamonds)}
                                                {' Of '}
                                                {formatTriviaDisplayNumber(diamondsEarned)} Diamonds Credited.
                                            </p>
                                        )}

                                        {confirmedNewHighScore && (
                                            <p className="trivia-challenge-note" role="status">New High Score</p>
                                        )}

                                        {highScorePersistenceError && (
                                            <p className="trivia-challenge-alert" role="alert">{highScorePersistenceError}</p>
                                        )}

                                        <Phase9RunReview
                                            questions={questions}
                                            settlement={settlementResult}
                                            title="Review Missed Questions"
                                        />

                                        <Phase9SettlementReceipt
                                            settlement={settlementResult}
                                            modeLabel="Endless"
                                            correctCount={streak}
                                            totalQuestions={Number.isFinite(settlementResult?.total) ? settlementResult.total : answeredCount}
                                        />

                                        <button
                                            type="button"
                                            className="trivia-challenge-action"
                                            onClick={() => void handleShareEndlessResult()}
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
                    </PageTransition>
                </div>
                <TriviaKeyboardShortcutsModal />
            </>
        </TriviaErrorBoundary>
    );
}
