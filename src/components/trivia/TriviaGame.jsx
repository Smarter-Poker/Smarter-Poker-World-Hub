/**
 * TRIVIA GAME - Core gameplay component with addictive game mechanics
 * 
 * Features:
 * - Fire Mode / Combo System (3+ streak = fire, escalating multipliers)
 * - Escalating Stakes (risk diamonds, cash out option)
 * - Live countdown numerals (gold, red at 10 seconds or less)
 * - Ghost Opponent integration
 * - Synthesized sound effects
 *
 * #ClubArenaConsole: the game prints flat onto the console glass it sits in.
 * Progress, clock, stakes and the head-to-head are label / value rows; the
 * question is copy; answers, hints and actions are lit words. Nothing here
 * draws a ring, gauge, bar, card or gradient. Styles: trivia-console-play.css.
 */

import QuestionShow, { useQuestionRace } from './QuestionShow';
import { useState, useEffect, useRef } from 'react';
import { busEmit } from '../../engine/EventBus';
import HintButtons, { applyHint } from './HintButtons';
import GhostOpponent from './GhostOpponent';
import TriviaFormulaPill from './TriviaFormulaPill';
import TriviaAnswerOption from './TriviaAnswerOption';
import TriviaCardText from './TriviaCardText';
import TriviaConsoleDialog from './console/TriviaConsoleDialog';
import TriviaQuestionProgress from './TriviaQuestionProgress';
import TriviaNetworkBanner from './TriviaNetworkBanner';
import ReportQuestionButton from './ReportQuestionButton';
import { isCardOnlyHandOption } from '../../lib/trivia/pokerCardText.mjs';
import { toTitleCase } from '../../lib/trivia/titleCase';
import { preloadTriviaDeckAhead } from '../../lib/trivia/preloadTriviaCards';
import { recordWrongAnswerIntoSpacedRepetition } from '../../lib/trivia/spacedRepetition.mjs';
import { isValidTriviaUuid } from '../../lib/trivia/socialGrowthHelpers.mjs';
import { getAccessToken } from '../../lib/authUtils';
import * as audio from '../../lib/trivia/triviaAudio';
import { triggerTriviaHaptic } from '../../lib/trivia/triviaHaptics';
import useVIP from '../../hooks/useVIP';
import useTriviaTimer from '../../hooks/useTriviaTimer';
import useTriviaKeyboardControls from '../../hooks/useTriviaKeyboardControls';
import { isTriviaAutoAdvanceEnabled, isTriviaScreenShakeEnabled } from '../../hooks/useTriviaPreferenceRuntime';
import { CASH_OUT_MIN_ANSWERED, STAKE_VALUES, computeStakePot } from '../../lib/trivia/arcadeStakes';

const POST_ADVANCE_TAP_GUARD_MS = 220;
const FINAL_ANSWER_LOCK_MS = 350;

/** Sentinels stored in answers[] for questions the player never answered. */
const SKIP_SENTINELS = new Set([-1, -2]);

/**
 * Score an answers array against the question list.
 *
 * Skipped questions (bought with the Skip hint) are NEUTRAL: excluded from
 * both the numerator and the denominator. Previously a paid skip recorded -1,
 * which the completion filter compared against correct_index and counted as
 * WRONG - the player paid 10 diamonds to get a strictly worse result than
 * guessing at random.
 */
function scoreAnswers(answers, questions) {
    let correct = 0;
    let skipped = 0;
    (answers || []).forEach((a, i) => {
        if (SKIP_SENTINELS.has(a)) { skipped += 1; return; }
        if (a === questions[i]?.correct_index) correct += 1;
    });
    const total = Math.max(1, (questions?.length || 0) - skipped);
    return { correct, skipped, total };
}

/** True when the OS asks for reduced motion (SSR-safe). */
function prefersReducedMotion() {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
    catch { return false; }
}

function questionIntegrityIssue(question) {
    if (!question || typeof question !== 'object') return 'The question record is missing.';
    if (typeof question.id !== 'string' || !question.id) return 'The question identity is missing.';
    if (typeof question.question !== 'string' || !question.question.trim()) return 'The question text is missing.';
    if (!Array.isArray(question.options) || question.options.length < 2) return 'The answer choices are incomplete.';
    if (question.options.some(option => typeof option !== 'string' || !option.trim())) return 'One or more answer choices are invalid.';
    return null;
}

export default function TriviaGame({
    questions,
    mode,
    timeLimit = null,
    onComplete,
    onAnswer,
    userDiamonds = 0,
    onDiamondsChange,
    enableHints = true,
    enableStakes = false,     // Escalating diamond stakes
    enableGhostOpponent = true, // Show ghost opponent
    ghostAccuracy = null,        // Community accuracy for ghost opponent (0-1 or null)
    friendGhost = null,          // Optional real friend-ghost Daily run splits
    // Optional: called with the hint the player could not afford, so the page
    // can open its own out-of-diamonds / store modal instead of leaving
    // HintButtons' inline toast as the only feedback.
    onNeedDiamonds = null,
    // Optional server-authoritative grader:
    //   async ({questionId, displayIndex, questionIndex})
    //     => {wasCorrect, correctDisplayIndex, explanation}
    // When null (every existing mode) behavior is unchanged: questions carry
    // correct_index and grading stays client-side. When set, questions have
    // NO correct_index, so nothing can be revealed until the verdict returns.
    serverGrader = null,
    // Optional (additive): print Report Question under the answers. The
    // report route requires a signed-in bearer token.
    enableReport = false,
    reportToken = null,
    reportSessionId = null,
    reportAccountId = null,
    accountId = null,
    onQuestionReported = null,
    onRetry = null,
    onInvalidQuestionRefresh = null,
    onLeaveAndSave = null,
    onProgressCheckpoint = null,
    resumedBannerLabel = null,
    canStartFresh = false,
    onStartFresh = null,
    seatTicketCallout = null,
    // Recovery starts on the first unanswered server question. Earlier slots
    // are projected from the server's binding answer state; final grading still
    // reads the durable session, never a browser-reconstructed answer key.
    initialQuestionIndex = 0,
    initialAnswers = null,
    initialVerdicts = null,
    initialCorrectCount = 0,
    initialStreak = 0,
}) {
    const recoveredIndex = Number.isInteger(initialQuestionIndex)
        ? Math.min(Math.max(0, initialQuestionIndex), Math.max(0, (questions?.length || 1) - 1))
        : 0;
    const recoveredAnswers = Array.isArray(initialAnswers)
        ? [...initialAnswers]
        : Array(recoveredIndex);
    const recoveredVerdicts = initialVerdicts && typeof initialVerdicts === 'object'
        ? { ...initialVerdicts }
        : {};
    const recoveredCorrectCount = Math.max(0, Math.floor(Number(initialCorrectCount) || 0));
    const recoveredStreak = Math.max(0, Math.floor(Number(initialStreak) || 0));
    const recoveredStakePot = enableStakes
        ? computeStakePot(
            Object.entries(recoveredVerdicts)
                .map(([idxKey, v]) => ({ idx: Number(idxKey), v }))
                .filter(({ idx, v }) => Number.isInteger(idx) && idx >= 0 && v)
                .sort((a, b) => a.idx - b.idx)
                .map(({ idx, v }) => ({
                    questionIndex: idx,
                    result: v.skipped ? 'skip' : v.wasCorrect ? 'correct' : 'wrong',
                })),
        ).pot
        : 0;
    const [currentIndex, setCurrentIndex] = useState(recoveredIndex);
    const [selectedAnswer, setSelectedAnswer] = useState(null);
    const [lockingAnswerIndex, setLockingAnswerIndex] = useState(null);
    const [showExplanation, setShowExplanation] = useState(false);
    const [answers, setAnswers] = useState(() => recoveredAnswers);
    const [isLocked, setIsLocked] = useState(false);
    const [isAnswerPending, setIsAnswerPending] = useState(false);
    const [answerError, setAnswerError] = useState(null);
    const [invalidQuestionError, setInvalidQuestionError] = useState(null);
    const [invalidQuestionNeedsRefresh, setInvalidQuestionNeedsRefresh] = useState(false);
    const [isInvalidSkipPending, setIsInvalidSkipPending] = useState(false);
    // Synchronous ref lock prevents same-frame double-taps from overwriting
    // pendingAnswerRef or double-submitting before React commits isLocked.
    const answerLockRef = useRef(false);
    // Brief post-advance tap guard prevents an Arcade auto-advance tap slip.
    const postAdvanceGuardUntilRef = useRef(0);
    const { isVip } = useVIP();
    const [reduceMotion, setReduceMotion] = useState(false);

    // Hint system state
    const [hintsUsed, setHintsUsed] = useState({ fifty_fifty: false, skip: false, extra_time: false });
    const [eliminatedOptions, setEliminatedOptions] = useState([]);
    const [diamonds, setDiamonds] = useState(userDiamonds);

    // ══ NEW: Combo / Fire Mode state ══
    const [streak, setStreak] = useState(recoveredStreak);
    const [showCombo, setShowCombo] = useState(false);
    const [isFireMode, setIsFireMode] = useState(false);
    const [showStreakLost, setShowStreakLost] = useState(false);

    // ══ NEW: Visual juice state ══
    const [showCorrectFlash, setShowCorrectFlash] = useState(false);
    const [showWrongShake, setShowWrongShake] = useState(false);
    const [floatingDiamonds, setFloatingDiamonds] = useState([]);
    const [showBust, setShowBust] = useState(false);

    // ══ NEW: Stakes state ══
    const [stakePot, setStakePot] = useState(recoveredStakePot);
    const [cashedOut, setCashedOut] = useState(false);

    // ══ NEW: Game active state for ghost opponent ══
    const [isGameActive, setIsGameActive] = useState(true);
    const [correctCount, setCorrectCount] = useState(recoveredCorrectCount);
    const [questionOutcomes, setQuestionOutcomes] = useState(() => {
        const seeded = [];
        Object.entries(recoveredVerdicts).forEach(([idxKey, v]) => {
            const idx = Number(idxKey);
            if (Number.isInteger(idx) && idx >= 0 && v) {
                seeded[idx] = v.wasCorrect ? 'correct' : 'wrong';
            }
        });
        return seeded;
    });

    // ══ NEW: Audio mute (SSR-safe default, hydrated in useEffect) ══
    const [muted, setMuted] = useState(false);

    // ══ Live Community Split (populated ONLY post-answer from session-answer verdict) ══
    const [communitySplits, setCommunitySplits] = useState({});
    const communitySplitsSummaryRef = useRef([]);

    const startTimeRef = useRef(Date.now());
    const gameContainerRef = useRef(null);
    const opponentDataRef = useRef({ score: null, name: null });
    const ghostSyncRef = useRef(null);
    const stakePotRef = useRef(recoveredStakePot); // Ref to avoid stale closure in advanceQuestion
    const confettiRef = useRef(null); // Lazy-loaded canvas-confetti
    const answersRef = useRef(answers); // Ref mirror of answers - avoids stale closure in auto-complete
    const streakRef = useRef(recoveredStreak); // Ref mirror of streak
    const isFireModeRef = useRef(false);
    // A server answer is first-answer-wins. Keep the exact attempted answer
    // across an uncertain response so Retry can only replay that same answer;
    // unlocking the options here would let the screen claim a different choice
    // from the one the server already committed.
    const pendingAnswerRef = useRef(null);
    const answerRequestRef = useRef(false);
    const invalidSkipRequestRef = useRef(false);

    // Server-graded verdicts keyed by questionIndex. The ref is written
    // synchronously alongside the state so the 800ms arcade auto-advance and
    // the timer-expiry auto-complete always score against the latest verdicts
    // rather than a stale render's copy.
    const [verdicts, setVerdicts] = useState(() => recoveredVerdicts);
    const verdictsRef = useRef(recoveredVerdicts);
    const storeVerdict = (questionIndex, verdict) => {
        verdictsRef.current = { ...verdictsRef.current, [questionIndex]: verdict };
        setVerdicts(verdictsRef.current);
    };

    // Phase 67: track all pending setTimeouts so unmount can cancel them.
    // Without this, the 8+ ephemeral timeouts (correct-flash, combo-popup,
    // wrong-shake, streak-lost, bust, floating-diamond cleanup, auto-advance,
    // cash-out completion) would fire on an unmounted component, causing
    // React 'setState on unmounted' warnings AND potential double-onComplete
    // calls if the user navigated away mid-cash-out (the 2-second cash-out
    // setTimeout would still fire onComplete on the dead parent).
    const pendingTimeoutsRef = useRef(new Set());
    const isMountedRef = useRef(true);
    const completedRef = useRef(false); // guards onComplete from double-firing

    useEffect(() => {
        if (completedRef.current || typeof onProgressCheckpoint !== 'function') return;
        if (!Array.isArray(questions) || questions.length === 0) return;
        onProgressCheckpoint({
            currentIndex,
            answers,
            verdicts,
            correctCount,
            streak,
        });
    }, [answers, correctCount, currentIndex, onProgressCheckpoint, questions, streak, verdicts]);
    const safeSetTimeout = (fn, delay) => {
        const id = setTimeout(() => {
            pendingTimeoutsRef.current.delete(id);
            if (isMountedRef.current) fn();
        }, delay);
        pendingTimeoutsRef.current.add(id);
        return id;
    };
    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
            for (const id of pendingTimeoutsRef.current) clearTimeout(id);
            pendingTimeoutsRef.current.clear();
        };
    }, []);

    // Lazy-load confetti on first use (reduces initial bundle)
    const fireConfetti = async (opts) => {
        try {
            if (!confettiRef.current) {
                const mod = await import('canvas-confetti');
                confettiRef.current = mod.default || mod;
            }
            confettiRef.current(opts);
        } catch (e) { console.warn('[App] Handled exception:', e?.message || e); }
    };

    const currentQuestion = questions[currentIndex];
    const isArcadeMode = mode === 'arcade';
    const useTensionLock = !reduceMotion && !isArcadeMode;

    const waitRemainingLockIn = (startedAt) => {
        if (!useTensionLock || !startedAt) return Promise.resolve();
        const remaining = FINAL_ANSWER_LOCK_MS - (Date.now() - startedAt);
        if (remaining <= 0) return Promise.resolve();
        return new Promise((resolve) => {
            safeSetTimeout(resolve, remaining);
        });
    };

    // Verdict-aware scoring. With a serverGrader the client never holds
    // correct_index, so correctness is the count of server verdicts marked
    // correct instead of an answers-vs-key comparison. Used by all three
    // completion paths (advance, timer expiry, cash-out).
    const scoreCurrent = (answersArr) => {
        if (!serverGrader) return scoreAnswers(answersArr, questions);
        let skipped = 0;
        (answersArr || []).forEach((a) => { if (SKIP_SENTINELS.has(a)) skipped += 1; });
        const correct = Object.values(verdictsRef.current).filter(v => v?.wasCorrect).length;
        const total = Math.max(1, (questions?.length || 0) - skipped);
        return { correct, skipped, total };
    };

    // ── Multiplier from streak ──
    const getMultiplierForStreak = (streakVal) => {
        if (streakVal >= 7) return 5;
        if (streakVal >= 5) return 3;
        if (streakVal >= 3) return 2;
        return 1;
    };
    const getMultiplier = () => getMultiplierForStreak(streak);

    const resolveFinalOpponentData = () => {
        if (enableGhostOpponent && typeof ghostSyncRef.current?.flush === 'function') {
            const flushed = ghostSyncRef.current.flush();
            if (flushed && typeof flushed === 'object') {
                opponentDataRef.current = {
                    score: flushed.score ?? opponentDataRef.current.score,
                    name: flushed.name ?? opponentDataRef.current.name,
                };
            }
        }
        return opponentDataRef.current;
    };

    // ══ TIMER ══
    // Was a hand-rolled setInterval that (a) decremented by 1 per >=1000ms
    // tick, so a "180 second" clock ran measurably long and paid an arcade
    // time bonus for time that never existed, and (b) called side effects
    // (audio, setIsGameActive) from INSIDE a setState updater, which React 18
    // may invoke twice. The shared hook is deadline-anchored and keeps its
    // updater pure. pauseOnHide:false - arcade is a paid, leaderboarded mode,
    // so hiding the tab must not stop the clock.
    const {
        timeLeft: timeRemaining,
        setTimeLeft: setTimeRemaining,
        setIsTimerRunning,
        resetTimer,
        getPreciseTimeLeft,
    } = useTriviaTimer({
        initialTime: timeLimit || 0,
        showResult: false,
        gameState: 'playing',
        playingState: 'playing',
        pauseOnHide: false,
        onTimeout: () => {
            // Expiry is detected in the hook and reported here exactly once;
            // the auto-complete effect below does the scoring.
            setIsGameActive(false);
        },
    });

    // Start the clock once on mount for timed modes.
    useEffect(() => {
        if (timeLimit) resetTimer(timeLimit);
        else setIsTimerRunning(false);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [timeLimit]);

    // Countdown audio, driven by the displayed value rather than from inside
    // the updater. Guarded so it cannot fire after the game ends.
    const lastBeepRef = useRef(null);
    useEffect(() => {
        if (!timeLimit || !isGameActive || timeRemaining <= 0) return;
        if (lastBeepRef.current === timeRemaining) return;
        lastBeepRef.current = timeRemaining;
        if (timeRemaining <= 5) audio.clockHeartbeatTick(timeRemaining);
        else if (timeRemaining <= 10) audio.timerTick();
    }, [timeRemaining, isGameActive, timeLimit]);

    // Warn user before leaving during active game.
    // currentIndex > 0 alone skipped question 1 - a stakes player who answered
    // the first question already has real diamonds on the table.
    useEffect(() => {
        const handler = (e) => {
            if (isGameActive && (currentIndex > 0 || stakePotRef.current > 0)) {
                e.preventDefault();
                e.returnValue = '';
            }
        };
        window.addEventListener('beforeunload', handler);
        return () => window.removeEventListener('beforeunload', handler);
    }, [isGameActive, currentIndex]);

    // Keep the local diamond copy in sync with the parent's authoritative
    // balance. Previously seeded once at mount and then only decremented
    // locally, so hint affordability checks drifted from the real balance.
    useEffect(() => {
        setDiamonds(userDiamonds);
    }, [userDiamonds]);

    // Mute is global state in triviaAudio; hydrate on mount and subscribe so a toggle
    // in another component (or another tab) keeps this icon truthful without SSR drift.
    useEffect(() => {
        setReduceMotion(prefersReducedMotion());
        setMuted(audio.isMuted());
        return audio.onMuteChange(setMuted);
    }, []);

    // Keep refs in sync with state (for auto-complete closure)
    useEffect(() => { answersRef.current = answers; }, [answers]);
    useEffect(() => { streakRef.current = streak; }, [streak]);
    useEffect(() => { isFireModeRef.current = isFireMode; }, [isFireMode]);
    useEffect(() => {
        preloadTriviaDeckAhead(questions, currentIndex);
    }, [questions, currentIndex]);

    // Reset post-answer community split cache whenever a fresh deck loads.
    useEffect(() => {
        setCommunitySplits({});
        communitySplitsSummaryRef.current = [];
    }, [questions]);

    // Auto-complete game when timer expires (arcade mode).
    // Phase 67: completedRef guard prevents double-onComplete race. Race
    // scenario: user clicks answer at 1s left → selectAnswer auto-advances
    // (800ms setTimeout → onComplete) → simultaneously timer ticks to 0
    // → setIsGameActive(false) + setTimeRemaining(0) → this effect ALSO
    // fires onComplete. Parent would record the score / award diamonds
    // twice. The ref ensures onComplete fires at most once per mount.
    useEffect(() => {
        if (!timeLimit || timeRemaining > 0 || isGameActive || isAnswerPending) return;
        if (completedRef.current) return;
        completedRef.current = true;
        audio.bustDrop();
        const timeSpent = Math.floor((Date.now() - startTimeRef.current) / 1000);
        const a = answersRef.current;
        const { correct, skipped, total } = scoreCurrent(a);
        const finalOpponent = resolveFinalOpponentData();
        onComplete({
            answers: a, correctCount: correct, totalQuestions: total,
            skippedCount: skipped,
            timeSpent, timeRemaining: 0,
            stakePot: enableStakes ? stakePotRef.current : undefined,
            streak: streakRef.current,
            opponentScore: finalOpponent.score,
            opponentName: finalOpponent.name,
            communitySplitsSummary: [...communitySplitsSummaryRef.current],
        });
    // questions, onComplete, enableStakes are stable props - safe to omit from deps
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [timeRemaining, isGameActive, timeLimit, isAnswerPending]);

    // ── Spawn floating diamond ──
    const spawnFloatingDiamond = (value) => {
        const id = Date.now() + Math.random();
        setFloatingDiamonds(prev => [...prev, { id, value }]);
        // Phase 67: safeSetTimeout instead of setTimeout - was leaking the
        // setFloatingDiamonds call onto unmounted parents when the user
        // navigated away during the 1.2s animation window.
        safeSetTimeout(() => {
            setFloatingDiamonds(prev => prev.filter(d => d.id !== id));
        }, 1200);
    };

    // ══ ANSWER SELECTION ══
    // Shared correct/wrong side-effect sequence for BOTH grading paths - the
    // synchronous client-keyed one (correct_index) and the async serverGrader
    // one. Factored out so the server path replays exactly the same effects
    // once the verdict arrives instead of duplicating this block.
    const applyVerdict = (correct, index, newAnswers, verdict = null) => {
        audio.playCardSnap();
        setQuestionOutcomes((prev) => {
            const next = [...prev];
            next[currentIndex] = correct ? 'correct' : 'wrong';
            return next;
        });
        if (correct) {
            // ── CORRECT ──
            const prevStreak = streakRef.current;
            const newStreak = prevStreak + 1;
            streakRef.current = newStreak;
            if (newStreak > 0 && newStreak % 5 === 0) {
                audio.milestoneFanfare();
                triggerTriviaHaptic('streak');
            } else {
                audio.dramaticRevealCorrect(newStreak);
                triggerTriviaHaptic(newStreak >= 3 ? 'streak' : 'correct');
            }
            setShowCorrectFlash(true);
            safeSetTimeout(() => setShowCorrectFlash(false), 500);
            busEmit.decisionCorrect(newStreak);

            setStreak(newStreak);
            setCorrectCount(prev => prev + 1);

            // Fire mode activation
            if (newStreak >= 3 && !isFireModeRef.current) {
                isFireModeRef.current = true;
                setIsFireMode(true);
                audio.fireWhoosh();
            }

            // Combo popup
            if (newStreak >= 2) {
                audio.streakDing(newStreak);
                setShowCombo(true);
                safeSetTimeout(() => setShowCombo(false), 1500);
            }

            // Stakes pot
            if (enableStakes) {
                const stakeValue = STAKE_VALUES[Math.min(currentIndex, STAKE_VALUES.length - 1)] * getMultiplierForStreak(prevStreak);
                const nextPot = stakePotRef.current + stakeValue;
                stakePotRef.current = nextPot;
                setStakePot(nextPot);
                spawnFloatingDiamond(stakeValue);
            } else {
                spawnFloatingDiamond(1);
            }

            // Confetti burst
            fireConfetti({
                particleCount: isFireModeRef.current ? 36 : 18,
                spread: 58,
                origin: { y: 0.7 },
                colors: ['#4ade80', '#86daff', '#f2f7ff'],
                disableForReducedMotion: true,
            });

        } else {
            // ── WRONG ──
            const prevStreak = streakRef.current;
            audio.dramaticRevealWrong();
            triggerTriviaHaptic('wrong');
            if (isTriviaScreenShakeEnabled()) {
                setShowWrongShake(true);
                safeSetTimeout(() => setShowWrongShake(false), 400);
                busEmit.screenShake('light');
            }
            busEmit.decisionIncorrect(prevStreak);

            // Auto-seed missed question into Box 1 of the canonical SRS deck
            if (!verdict?.voided) {
                const srsAccountId = reportAccountId || accountId;
                const missedQuestionId = typeof currentQuestion?.id === 'string' ? currentQuestion.id.trim() : '';
                if (srsAccountId && isValidTriviaUuid(missedQuestionId)) {
                    const srsToken = reportToken || (typeof getAccessToken === 'function' ? getAccessToken() : null);
                    recordWrongAnswerIntoSpacedRepetition(srsAccountId, missedQuestionId, srsToken);
                }
            }

            // Break streak
            if (prevStreak >= 2) {
                setShowStreakLost(true);
                safeSetTimeout(() => setShowStreakLost(false), 1500);
            }
            streakRef.current = 0;
            setStreak(0);
            isFireModeRef.current = false;
            setIsFireMode(false);

            // Stakes: bust!
            if (enableStakes && stakePotRef.current > 0) {
                audio.bustDrop();
                setShowBust(true);
                safeSetTimeout(() => setShowBust(false), 2000);
                stakePotRef.current = 0;
                setStakePot(0);
            }
        }

        if (onAnswer) {
            onAnswer({ questionIndex: currentIndex, answerIndex: index, isCorrect: correct });
        }

        // Auto-advance in arcade mode
        if (isArcadeMode) {
            safeSetTimeout(() => advanceQuestion(newAnswers), 800);
        }
    };

    const submitServerAnswer = async (attempt, { lockStartedAt = 0 } = {}) => {
        if (!serverGrader || !attempt || answerRequestRef.current) return;
        answerRequestRef.current = true;
        setIsAnswerPending(true);
        setAnswerError(null);
        try {
            const verdict = await serverGrader(attempt);
            if (!isMountedRef.current) return;
            if (lockStartedAt > 0) await waitRemainingLockIn(lockStartedAt);
            if (!isMountedRef.current) return;
            setLockingAnswerIndex(null);
            // session-answer reports the server's binding choice. On a replay
            // this can differ from a stale client tap, so the authoritative
            // stored index must drive reveal, review and final submission.
            const storedIndex = Number.isInteger(verdict?.storedDisplayIndex)
                && verdict.storedDisplayIndex >= 0
                && verdict.storedDisplayIndex < (currentQuestion?.options?.length || 0)
                ? verdict.storedDisplayIndex
                : attempt.displayIndex;
            setSelectedAnswer(storedIndex);
            storeVerdict(attempt.questionIndex, verdict);
            if (verdict?.communitySplit && typeof verdict.communitySplit === 'object') {
                const qidKey = typeof attempt.questionId === 'string'
                    ? attempt.questionId.trim().toLowerCase()
                    : '';
                if (qidKey) {
                    setCommunitySplits((prev) => ({ ...prev, [qidKey]: verdict.communitySplit }));
                    const totalAnswers = Math.max(0, Number(verdict.communitySplit.totalAnswers) || 0);
                    if (totalAnswers > 0) {
                        const existingIdx = communitySplitsSummaryRef.current.findIndex(
                            (entry) => entry.questionIndex === attempt.questionIndex,
                        );
                        const summaryEntry = {
                            questionIndex: attempt.questionIndex,
                            questionId: qidKey,
                            wasCorrect: Boolean(verdict?.wasCorrect),
                            correctPct: Math.max(0, Math.min(100, Math.round(Number(verdict.communitySplit.correctPct) || 0))),
                            totalAnswers,
                        };
                        if (existingIdx >= 0) {
                            communitySplitsSummaryRef.current[existingIdx] = summaryEntry;
                        } else {
                            communitySplitsSummaryRef.current.push(summaryEntry);
                            communitySplitsSummaryRef.current.sort((a, b) => a.questionIndex - b.questionIndex);
                        }
                    }
                }
            }
            const newAnswers = [...answersRef.current];
            newAnswers[attempt.questionIndex] = storedIndex;
            answersRef.current = newAnswers;
            setAnswers(newAnswers);
            pendingAnswerRef.current = null;
            answerRequestRef.current = false;
            setIsAnswerPending(false);
            applyVerdict(!!verdict?.wasCorrect, storedIndex, newAnswers, verdict);
        } catch (err) {
            console.warn('[TriviaGame] serverGrader failed; the same answer remains locked for retry:', err?.message || err);
            if (!isMountedRef.current) return;
            setLockingAnswerIndex(null);
            answerRequestRef.current = false;
            setIsAnswerPending(false);
            setAnswerError('Your Answer Was Not Confirmed. Retry This Same Answer To Continue.');
        }
    };

    // Release the synchronous answer lock only once the next question renders,
    // and enforce a brief post-advance tap guard in Arcade auto-advance mode.
    useEffect(() => {
        answerLockRef.current = false;
        if (isArcadeMode && currentIndex > recoveredIndex) {
            postAdvanceGuardUntilRef.current = Date.now() + POST_ADVANCE_TAP_GUARD_MS;
        }
    }, [currentIndex, isArcadeMode, recoveredIndex]);

    const retryPendingAnswer = () => {
        const pending = pendingAnswerRef.current;
        if (!serverGrader || !pending || answerRequestRef.current || !isGameActive || completedRef.current) return;
        if (verdictsRef.current[pending.questionIndex]) {
            pendingAnswerRef.current = null;
            return;
        }
        if (typeof onRetry === 'function') onRetry('answer');
        submitServerAnswer(pending);
    };

    const selectAnswer = (index) => {
        if (
            answerLockRef.current
            || isLocked
            || selectedAnswer !== null
            || Date.now() < postAdvanceGuardUntilRef.current
        ) return;

        answerLockRef.current = true;
        audio.finalAnswerLock();
        triggerTriviaHaptic('lock');
        setSelectedAnswer(index);
        setIsLocked(true);
        const lockStartedAt = useTensionLock ? Date.now() : 0;
        if (useTensionLock) setLockingAnswerIndex(index);

        if (serverGrader) {
            const attempt = {
                questionId: currentQuestion.id,
                displayIndex: index,
                questionIndex: currentIndex,
            };
            pendingAnswerRef.current = attempt;
            submitServerAnswer(attempt, { lockStartedAt });
            return;
        }

        if (useTensionLock) {
            safeSetTimeout(() => {
                setLockingAnswerIndex(null);
                const correct = index === currentQuestion.correct_index;
                const newAnswers = [...answersRef.current, index];
                setAnswers(newAnswers);
                applyVerdict(correct, index, newAnswers);
            }, FINAL_ANSWER_LOCK_MS);
            return;
        }

        const correct = index === currentQuestion.correct_index;
        const newAnswers = [...answers, index];
        setAnswers(newAnswers);
        applyVerdict(correct, index, newAnswers);
    };

    // ══ ADVANCE ══
    // advancedForIndexRef: two rapid clicks on Next both ran
    // setCurrentIndex(prev => prev + 1), skipping a question. The skipped
    // question never got an answer appended, so from that point answers[i]
    // was scored against questions[i+1] - corrupted score AND reward.
    const advancedForIndexRef = useRef(-1);
    const advanceQuestion = (currentAnswers = answers) => {
        if (advancedForIndexRef.current === currentIndex) return;
        advancedForIndexRef.current = currentIndex;

        if (currentIndex >= questions.length - 1) {
            // Phase 67: guard against the timer-expiry useEffect ALSO firing
            // onComplete in the same tick when the user finishes the last
            // question right as time hits 0 in arcade mode.
            if (completedRef.current) return;
            completedRef.current = true;
            setIsTimerRunning(false);
            setIsGameActive(false);
            const timeSpent = Math.floor((Date.now() - startTimeRef.current) / 1000);
            const { correct, skipped, total } = scoreCurrent(currentAnswers);
            const finalOpponent = resolveFinalOpponentData();
            if (correct === total) audio.victoryFanfare();
            onComplete({
                answers: currentAnswers, correctCount: correct,
                totalQuestions: total, skippedCount: skipped, timeSpent,
                // Read the live clock, not the value captured when the
                // 800ms arcade auto-advance closure was created (up to ~1s
                // stale, which inflated the arcade time bonus).
                timeRemaining: timeLimit ? Math.floor(getPreciseTimeLeft()) : 0,
                stakePot: enableStakes ? stakePotRef.current : undefined,
                streak: streakRef.current,
                opponentScore: finalOpponent.score,
                opponentName: finalOpponent.name,
                communitySplitsSummary: [...communitySplitsSummaryRef.current],
            });
        } else {
            audio.playChipRiffle();
            audio.questionSpotlightDeal();
            triggerTriviaHaptic('deal');
            setCurrentIndex(prev => prev + 1);
            setSelectedAnswer(null);
            setLockingAnswerIndex(null);
            setShowExplanation(false);
            setIsLocked(false);
            setIsAnswerPending(false);
            setAnswerError(null);
            setInvalidQuestionError(null);
            setInvalidQuestionNeedsRefresh(false);
            pendingAnswerRef.current = null;
            answerRequestRef.current = false;
            setEliminatedOptions([]);
        }
    };

    const skipInvalidQuestion = async () => {
        if (invalidSkipRequestRef.current) return;
        if (invalidQuestionError && typeof onRetry === 'function') onRetry('invalid_question');
        invalidSkipRequestRef.current = true;
        setIsInvalidSkipPending(true);
        setInvalidQuestionError(null);
        setInvalidQuestionNeedsRefresh(false);
        try {
            // The client cannot declare a question void. The answer route
            // verifies the installed eligibility view and only permits this
            // advance when the exact served question is authoritatively void.
            if (!serverGrader || typeof currentQuestion?.id !== 'string') {
                throw new Error('authoritative_question_validation_unavailable');
            }
            const verdict = await serverGrader({
                questionId: currentQuestion.id,
                displayIndex: -1,
                questionIndex: currentIndex,
                invalidQuestion: true,
            });
            if (!isMountedRef.current) return;
            if (verdict?.voided !== true || verdict?.outcome !== 'voided') {
                throw new Error('question_still_valid');
            }
            storeVerdict(currentIndex, verdict);
            const newAnswers = [...answersRef.current];
            newAnswers[currentIndex] = -1;
            answersRef.current = newAnswers;
            setAnswers(newAnswers);
            onAnswer?.({ questionIndex: currentIndex, answerIndex: -1, isCorrect: null, skipped: true });
            advanceQuestion(newAnswers);
        } catch (skipError) {
            console.warn('[TriviaGame] invalid-question skip was not confirmed:', skipError?.message || skipError);
            if (isMountedRef.current) {
                const requiresRefresh = skipError?.message === 'question_still_valid'
                    || skipError?.message === 'authoritative_question_validation_unavailable';
                setInvalidQuestionNeedsRefresh(requiresRefresh);
                setInvalidQuestionError(skipError?.message === 'question_still_valid'
                    ? 'The Server Still Marks This Question Valid. Resume The Run To Refresh Its Verified Copy.'
                    : 'The Question Could Not Be Verified As Void. Retry Validation To Continue.');
            }
        } finally {
            invalidSkipRequestRef.current = false;
            if (isMountedRef.current) setIsInvalidSkipPending(false);
        }
    };

    // ══ CASH OUT (stakes mode) ══
    const handleCashOut = () => {
        if (!enableStakes || stakePot <= 0) return;
        // Phase 67: guard against double-trigger if user double-clicks
        // Cash Out, AND against onComplete also firing from auto-advance
        // / timer-expiry paths during the 2-second cash-out animation.
        if (completedRef.current) return;
        completedRef.current = true;
        audio.cashOutKaChing();
        setCashedOut(true);
        setIsGameActive(false);
        setIsTimerRunning(false);

        // Do NOT call onDiamondsChange here - handleComplete in [mode].js handles the award

        fireConfetti({
            particleCount: 100, spread: 70, origin: { y: 0.5 },
            colors: ['#86daff', '#1877f2', '#35d95a'],
            disableForReducedMotion: true,
        });

        const timeSpent = Math.floor((Date.now() - startTimeRef.current) / 1000);
        // Capture ref-based values NOW to avoid stale closure in 2s setTimeout
        const cashOutAnswers = [...answersRef.current];
        const { correct: cashOutCC, skipped: cashOutSkipped, total: cashOutTotal } =
            scoreCurrent(cashOutAnswers);
        const cashOutStreak = streakRef.current;
        const cashOutStakePot = stakePotRef.current;
        const cashOutTimeRemaining = timeLimit ? Math.floor(getPreciseTimeLeft()) : 0;
        const finalOpponent = resolveFinalOpponentData();
        const cashOutCommunitySplits = [...communitySplitsSummaryRef.current];
        safeSetTimeout(() => {
            onComplete({
                answers: cashOutAnswers, correctCount: cashOutCC, totalQuestions: cashOutTotal,
                skippedCount: cashOutSkipped,
                timeSpent, timeRemaining: cashOutTimeRemaining,
                stakePot: cashOutStakePot, cashedOut: true, streak: cashOutStreak,
                opponentScore: finalOpponent.score,
                opponentName: finalOpponent.name,
                communitySplitsSummary: cashOutCommunitySplits,
            });
        }, 2000);
    };

    // ══ KEYBOARD CONTROLS ══
    // 1-4 / A-D pick an answer, Enter advances, Esc moves focus to Cash Out
    // (focus, never an instant cash-out - a stray Esc must not move diamonds).
    const cashOutBtnRef = useRef(null);
    const answerConfirmed = (!serverGrader || Boolean(verdicts[currentIndex])) && lockingAnswerIndex === null;
    const canAdvanceQuestion = selectedAnswer !== null && answerConfirmed && !isAnswerPending;

    // Declare revealedCorrectIndex & currentExplanation BEFORE hooks/effects
    // read them (fixes Temporal Dead Zone crash on first answered question).
    const revealedCorrectIndex = serverGrader
        ? (verdicts[currentIndex]?.correctDisplayIndex ?? null)
        : (currentQuestion?.correct_index ?? null);
    const currentExplanation = serverGrader
        ? (verdicts[currentIndex]?.explanation ?? null)
        : (currentQuestion?.explanation ?? null);

    useTriviaKeyboardControls({
        enabled: Boolean(currentQuestion),
        optionCount: currentQuestion?.options?.length || 0,
        canSelect: selectedAnswer === null && !isLocked && Boolean(currentQuestion),
        canAdvance: !isArcadeMode && canAdvanceQuestion,
        eliminatedIndices: eliminatedOptions,
        onSelectOption: selectAnswer,
        onAdvance: advanceQuestion,
    });

    const triggerReportButton = (container) => {
        if (!enableReport || !currentQuestion?.id) return false;
        const reportBtn = container?.querySelector?.('.trivia-coaching-actions button, .trivia-game__actions button[aria-label*="Report"], [data-report-question-btn="true"]');
        if (reportBtn && !reportBtn.disabled) {
            reportBtn.click();
            return true;
        }
        return false;
    };

    const isCorrectReveal = !isArcadeMode
        && canAdvanceQuestion
        && revealedCorrectIndex !== null
        && selectedAnswer === revealedCorrectIndex;

    useEffect(() => {
        if (!isCorrectReveal || !isTriviaAutoAdvanceEnabled()) return undefined;
        const timer = window.setTimeout(() => {
            if (typeof document !== 'undefined' && document.querySelector('[role="dialog"][aria-modal="true"]:not([data-reveal-dialog="true"])')) {
                return;
            }
            advanceQuestion();
        }, 1100);
        return () => window.clearTimeout(timer);
    }, [isCorrectReveal, currentIndex]);

    const onGameKeyDown = (e) => {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        const target = e.target;
        if (target?.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"], [aria-modal="true"]')) return;
        if (e.key === 'Escape' && cashOutBtnRef.current) {
            e.preventDefault();
            cashOutBtnRef.current.focus();
            return;
        }
        if ((e.key === 'r' || e.key === 'R') && triggerReportButton(gameContainerRef.current)) {
            e.preventDefault();
        }
    };

    const onRevealKeyDown = (e) => {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        const target = e.target;
        if (target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
        if (target?.closest?.('[role="dialog"][aria-modal="true"]:not([data-reveal-dialog="true"])')) return;
        if (e.key === 'm' || e.key === 'M') {
            e.preventDefault();
            audio.toggleMute();
            return;
        }
        if ((e.key === 'r' || e.key === 'R') && triggerReportButton(e.currentTarget)) {
            e.preventDefault();
            return;
        }
        if (!isArcadeMode && canAdvanceQuestion && (e.key === 'Enter' || e.key === ' ')) {
            const interactive = target?.closest?.('button:not(:disabled), a, summary');
            if (!interactive) {
                e.preventDefault();
                advanceQuestion();
            }
        }
    };

    const getDifficultyInk = (difficulty) => {
        switch (difficulty) {
            case 'easy': return 'tc-ink--green';
            case 'medium': return 'tc-ink--cyan';
            case 'hard': return 'tc-ink--red';
            default: return 'tc-ink--muted';
        }
    };

    const getCategoryName = (category) => {
        const names = {
            poker_history: 'Poker History',
            famous_hands: 'Famous Hands',
            gto_theory: 'GTO Theory',
            gto_scenarios: 'GTO Scenarios',
            mtt_situations: 'MTT Scenarios',
            cash_game_situations: 'Cash Game',
            icm_chip_ev: 'ICM And Chip EV',
            player_profiles: 'Player Profiles',
            tournament_facts: 'Tournament Facts',
            rule_knowledge: 'Rules & Etiquette',
        };
        return names[category] || 'General';
    };

    const integrityIssue = questionIntegrityIssue(currentQuestion);
    const race = useQuestionRace({
        mode, question: currentQuestion, sessionId: reportSessionId,
        active: isGameActive && !integrityIssue,
        locked: selectedAnswer !== null || isLocked || isAnswerPending,
        onExpire: () => { if (!completedRef.current) selectAnswer(-1); },
    });
    if (integrityIssue) {
        return (
            <div className="trivia-game" data-question-state="invalid">
                <div className="trivia-console-state">
                    <h2>Question Unavailable</h2>
                    <p role="alert">{integrityIssue} The Server Will Decide Whether To Exclude It From The Final Grade.</p>
                    {invalidQuestionError ? <p className="tc-ink--red" role="alert">{invalidQuestionError}</p> : null}
                    <button
                        type="button"
                        className="tc-word"
                        onClick={invalidQuestionNeedsRefresh && onInvalidQuestionRefresh
                            ? onInvalidQuestionRefresh
                            : skipInvalidQuestion}
                        disabled={isInvalidSkipPending}
                    >
                        {isInvalidSkipPending
                            ? 'Checking Question'
                            : invalidQuestionNeedsRefresh && onInvalidQuestionRefresh
                                ? 'Reload Verified Question'
                                : 'Skip Unavailable Question'}
                    </button>
                </div>
            </div>
        );
    }

    const multiplier = getMultiplier();
    const answeredCount = serverGrader
        ? Object.keys(verdicts).length
        : answers.filter((a) => a !== undefined && a !== null && !SKIP_SENTINELS.has(a)).length;
    const canCashOut = enableStakes
        && answeredCount >= CASH_OUT_MIN_ANSWERED
        && stakePot > 0
        && selectedAnswer === null;

    const stakeForQuestion = STAKE_VALUES[Math.min(currentIndex, STAKE_VALUES.length - 1)] * multiplier;
    const clockInk = timeRemaining <= 10 ? 'tc-ink--red' : 'tc-ink--cyan';
    const latestFloat = floatingDiamonds.length > 0 ? floatingDiamonds[floatingDiamonds.length - 1] : null;
    // One live status line replaces the old popups. Priority: the outcome
    // that matters most to the player right now.
    const flash = cashedOut
        ? { text: `Cashed Out +${stakePotRef.current} Diamonds`, ink: 'tc-ink--green', role: 'status' }
        : showBust
            ? { text: 'Busted!', ink: 'tc-ink--red', role: 'alert' }
            : showStreakLost
                ? { text: 'Streak Lost!', ink: 'tc-ink--red', role: 'status' }
                : showCombo
                    ? { text: `${streak} In A Row!${multiplier > 1 ? ` ${multiplier}X` : ''}`, ink: 'tc-ink--cyan', role: 'status' }
                    : null;

    return (
        <div
            className={`trivia-game ${isFireMode ? 'fire-mode' : ''} ${showWrongShake && !reduceMotion && isTriviaScreenShakeEnabled() ? 'screen-shake' : ''} ${showCorrectFlash ? 'correct-flash' : ''}`}
            ref={gameContainerRef}
            tabIndex={0}
            onKeyDown={onGameKeyDown}
            aria-label="Trivia Game. Use Number Or Letter Keys To Choose An Answer."
            data-resumed-from={recoveredIndex}
        >
            {/* Screen-reader running commentary: score and time pressure are
                otherwise conveyed only by colour. */}
            <div className="trivia-sr-only" role="status" aria-live="polite">
                {`Question ${currentIndex + 1} of ${questions.length}. ${correctCount} correct so far.`}
            </div>

            <TriviaNetworkBanner
                hasPendingRetry={Boolean(serverGrader && answerError && pendingAnswerRef.current && !verdicts[currentIndex])}
                isRetrying={isAnswerPending}
                onRetryNow={retryPendingAnswer}
                onReconnect={retryPendingAnswer}
            />

            {resumedBannerLabel ? (
                <div
                    data-quiz-resumed-banner="true"
                    role="status"
                    style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        marginBottom: '10px',
                        padding: '8px 12px',
                        borderRadius: '8px',
                        border: '1px solid #86daff',
                        background: '#0a1829',
                    }}
                >
                    <span className="tc-label" style={{ color: '#86daff' }}>
                        {resumedBannerLabel}
                    </span>
                    {canStartFresh && typeof onStartFresh === 'function' ? (
                        <button
                            type="button"
                            data-quiz-start-fresh="true"
                            onClick={onStartFresh}
                            style={{
                                minHeight: '44px',
                                padding: '0 12px',
                                borderRadius: '6px',
                                border: '1px solid #445e77',
                                background: '#040d18',
                                color: '#f2f7ff',
                                fontSize: '12px',
                                fontWeight: 700,
                                cursor: 'pointer',
                            }}
                        >
                            Start Fresh
                        </button>
                    ) : null}
                </div>
            ) : null}

            {seatTicketCallout ? (
                <p
                    data-daily-seat-ticket-callout="true"
                    className="trivia-console-copy tc-ink--green"
                    style={{ margin: '0 0 10px', fontSize: '13px', fontWeight: 700 }}
                >
                    {seatTicketCallout}
                </p>
            ) : null}

            {/* ════ Clean single-row playing header + slim progress ticker ════ */}
            <div className="trivia-play-topbar">
                <div className="trivia-play-topbar__row">
                    <span className="trivia-play-topbar__count question-count">
                        Question {currentIndex + 1} Of {questions.length}
                    </span>
                    <div className="trivia-play-topbar__badges">
                        {timeLimit && (
                            <span className={`trivia-play-topbar__badge trivia-game__clock ${clockInk}${timeRemaining <= 5 && timeRemaining > 0 ? ' trivia-clock-urgent' : ''}`}>
                                {Math.floor(Math.max(0, timeRemaining) / 60)}:{String(Math.max(0, timeRemaining) % 60).padStart(2, '0')}
                                <span className="trivia-sr-only" role="timer" aria-live="assertive">
                                    {timeRemaining === 10 || timeRemaining === 5
                                        ? `${timeRemaining} seconds remaining`
                                        : ''}
                                </span>
                            </span>
                        )}
                        {enableStakes && (
                            <span className={`trivia-play-topbar__badge stakes-bar stake-value ${showBust ? 'busted tc-ink--red' : 'tc-ink--cyan'}`}>
                                {stakePot} Diamonds{multiplier > 1 ? ` · ${multiplier}X` : ''}
                            </span>
                        )}
                        {isFireMode && (
                            <span className="trivia-play-topbar__badge tc-ink--red">
                                {streak} Streak
                            </span>
                        )}
                    </div>
                </div>
                <TriviaQuestionProgress
                    total={questions.length}
                    currentIndex={currentIndex}
                    outcomes={questionOutcomes}
                    streak={streak}
                    label={`Question ${currentIndex + 1} Of ${questions.length}`}
                />
            </div>

            {/* ════ Ghost Opponent ════ */}
            {enableGhostOpponent && (
                <GhostOpponent
                    totalQuestions={questions.length}
                    currentQuestionIndex={currentIndex}
                    playerCorrectCount={correctCount}
                    isGameActive={isGameActive}
                    realAccuracy={ghostAccuracy}
                    friendGhost={friendGhost}
                    // Ghost "thinking" time scales with question difficulty -
                    // without this it always used the flat 1-4s fallback.
                    questionDifficulty={currentQuestion?.difficulty}
                    scoreStateRef={ghostSyncRef}
                    onScoreUpdate={(score, name) => {
                        opponentDataRef.current = { score, name };
                    }}
                    onOpponentResult={(score, name) => {
                        opponentDataRef.current = { score, name };
                    }}
                />
            )}

            {/* ════ Live status line (combo, streak lost, bust, cash out) ════ */}
            <div className="trivia-game__flash" aria-live="polite">
                {flash ? (
                    <p className={`trivia-game__flash-text ${flash.ink}`} role={flash.role}>{flash.text}</p>
                ) : latestFloat ? (
                    <p key={latestFloat.id} className={`trivia-game__flash-text tc-ink--green ${reduceMotion ? '' : 'is-rising'}`}>
                        +{latestFloat.value} Diamonds
                    </p>
                ) : null}
            </div>

            {/* ════ Question ════ */}
            <div key={currentIndex} className="question-card">
                {enableStakes && (
                    <div className="question-meta">
                        <span className="question-stake tc-ink--cyan">
                            {stakeForQuestion} Diamonds
                        </span>
                    </div>
                )}

                <QuestionShow race={race} index={currentIndex} total={questions.length} streak={streak} outcome={verdicts[currentIndex]?.wasCorrect} />
                {/* Question Text */}
                <h2 className="question-text">
                    <TriviaCardText text={currentQuestion.question} formatText={toTitleCase} structured />
                </h2>

                {/* Answer Options: the shared console answer control, so every
                    Trivia surface prints selected, correct, incorrect and
                    removed states the same way. Nothing is revealed until the
                    verdict exists (revealedCorrectIndex stays null). */}
                <div
                    className="options"
                    style={{ minHeight: '248px' }}
                    aria-busy={isAnswerPending}
                    data-pending={isAnswerPending ? 'true' : 'false'}
                >
                    {currentQuestion.options.map((option, index) => {
                        const revealed = selectedAnswer !== null && revealedCorrectIndex !== null && lockingAnswerIndex === null;
                        const isLocking = lockingAnswerIndex === index && !revealed;
                        return (
                            <TriviaAnswerOption
                                key={`${currentQuestion.id}-${index}`}
                                index={index}
                                option={toTitleCase(option)}
                                rawOption={option}
                                formatText={toTitleCase}
                                selectedAnswer={selectedAnswer}
                                correctIndex={revealed ? revealedCorrectIndex : -1}
                                showResult={revealed}
                                eliminated={eliminatedOptions.includes(index)}
                                disabled={isLocked || eliminatedOptions.includes(index)}
                                onSelect={selectAnswer}
                                className={isLocking ? 'trivia-option--locking' : ''}
                                announceResult
                            />
                        );
                    })}
                </div>

                {serverGrader && isAnswerPending && (
                    <p className="trivia-console-copy tc-ink--blue" role="status" aria-live="polite">
                        Checking Answer
                    </p>
                )}

                {serverGrader && answerError && (
                    <div className="explanation-section">
                        <p className="trivia-question-report-error" role="alert">{answerError}</p>
                        <button
                            type="button"
                            className="tc-word"
                            onClick={() => {
                                if (typeof onRetry === 'function') onRetry('answer');
                                submitServerAnswer(pendingAnswerRef.current);
                            }}
                            disabled={isAnswerPending || !pendingAnswerRef.current}
                        >
                            Retry Answer
                        </button>
                    </div>
                )}

                {/* Hint Buttons. Force-disabled under a serverGrader: the
                    50/50 hint needs the answer key client-side, which is
                    exactly what server grading removes. */}
                {enableHints && !isArcadeMode && !serverGrader && selectedAnswer === null && (
                    <div className="hints-section">
                        <HintButtons
                            userDiamonds={diamonds}
                            // Only the +30s hint depends on a clock. HintButtons
                            // used to disable ALL THREE when hasTimeLimit was
                            // false, which killed the entire diamond-sink in every
                            // mode without a clock (daily/history/rules/pro all
                            // have timeLimit: null). It now gates per-hint, so the
                            // truthful value is passed here AND extra_time is
                            // listed as disabled - belt and braces, since paying
                            // for +30s with no timer must never be possible.
                            hasTimeLimit={!!timeLimit}
                            // Let the page surface its own out-of-diamonds
                            // modal; HintButtons falls back to its inline
                            // notice when no handler is supplied.
                            onNeedDiamonds={onNeedDiamonds}
                            questionId={currentQuestion?.id}
                            optionCount={Array.isArray(currentQuestion?.options) ? currentQuestion.options.length : null}
                            disabledHints={[
                                ...Object.entries(hintsUsed || {}).filter(([, used]) => used).map(([id]) => id),
                                ...(timeLimit ? [] : ['extra_time']),
                            ]}
                            onUseHint={(hint) => {
                                // Defence in depth: never charge for +30s when
                                // there is no clock to add it to.
                                if (hint.id === 'extra_time' && !timeLimit) return;
                                const result = applyHint(hint.id, currentQuestion, { eliminatedOptions, timeRemaining });
                                // A hint that cannot act on this question (50/50
                                // on two answers) is never charged or spent.
                                if (result.unavailable) return;
                                if (result.hiddenOptions) setEliminatedOptions(result.hiddenOptions);
                                if (result.addTime) setTimeRemaining(prev => (prev || 0) + result.addTime);
                                // Phase 67 fix: was passing [...answers, -1] only to
                                // advanceQuestion as a parameter, but for non-last
                                // questions advanceQuestion ignores the param and just
                                // bumps the UI. The React `answers` state never got the
                                // -1, so the next selectAnswer's `setAnswers([...answers, index])`
                                // missed the skipped slot - array indices were off-by-one
                                // vs the questions[] array, causing misaligned scoring at
                                // game end (filter compared answer N to question N-1).
                                // Always update React state AND pass the same array to
                                // advanceQuestion for the last-question case.
                                if (result.skipQuestion) {
                                    const newAnswers = [...answers, -1];
                                    setAnswers(newAnswers);
                                    advanceQuestion(newAnswers);
                                }

                                if (!isVip) {
                                    setDiamonds(prev => prev - hint.cost);
                                    onDiamondsChange?.(-hint.cost);
                                }
                                setHintsUsed(prev => ({ ...prev, [hint.id]: true }));
                            }}
                        />
                    </div>
                )}

                {/* Post-Answer Reveal Popup Modal: pops directly onto screen with
                    matching #SMARTERDESIGN typography, crisp cards, green Next Question,
                    and red Leave And Save so mobile players never have to scroll. */}
                {!isArcadeMode && canAdvanceQuestion && (() => {
                    const wasCorrect = revealedCorrectIndex !== null && selectedAnswer === revealedCorrectIndex;
                    const correctOptionText = revealedCorrectIndex !== null && Array.isArray(currentQuestion?.options)
                        ? (currentQuestion.options[revealedCorrectIndex] || '')
                        : '';
                    return (
                        <TriviaConsoleDialog
                            open={true}
                            onClose={() => advanceQuestion()}
                            closeOnBackdrop={false}
                            isRevealDialog={true}
                            eyebrow={getCategoryName(currentQuestion?.category)}
                            title={wasCorrect ? 'Correct!' : 'Incorrect'}
                            subtitle={`Question ${currentIndex + 1} Of ${questions.length}`}
                            pill={wasCorrect ? (streak >= 2 ? `${streak} Streak` : 'Correct') : 'Missed'}
                            pillInk={wasCorrect ? 'green' : 'red'}
                            secondaryAction={typeof onLeaveAndSave === 'function' ? {
                                label: 'Leave And Save',
                                onClick: onLeaveAndSave,
                                ink: 'red',
                                borderTone: 'red',
                            } : undefined}
                            primaryAction={{
                                label: currentIndex >= questions.length - 1 ? 'See Results' : 'Next Question',
                                onClick: () => advanceQuestion(),
                                ink: 'green',
                                borderTone: 'green',
                            }}
                            inlineFoot={typeof onLeaveAndSave === 'function'}
                        >
                            <div className="trivia-reveal-modal-body" data-reveal-modal="true" onKeyDown={onRevealKeyDown}>
                                {correctOptionText && (
                                    <ul className="tc-rows">
                                        <li className="tc-row">
                                            <span className="tc-row__label">Correct Answer</span>
                                            <span className="tc-row__value tc-ink--green">
                                                <TriviaCardText
                                                    text={correctOptionText}
                                                    formatText={toTitleCase}
                                                    cardStyle={isCardOnlyHandOption(correctOptionText) ? 'hole' : 'mini'}
                                                />
                                            </span>
                                        </li>
                                    </ul>
                                )}
                                {currentExplanation && (
                                    <div className="explanation-content">
                                        <p className="trivia-console-copy trivia-reveal-explanation">
                                            <TriviaCardText text={currentExplanation} formatText={toTitleCase} cardStyle="mini" />
                                        </p>
                                        <TriviaFormulaPill
                                            question={currentQuestion?.question || ''}
                                            explanation={currentExplanation}
                                            category={currentQuestion?.category || mode || ''}
                                        />
                                    </div>
                                )}
                                {(() => {
                                    const qidKey = typeof currentQuestion?.id === 'string'
                                        ? currentQuestion.id.trim().toLowerCase()
                                        : '';
                                    const split = verdicts[currentIndex]?.communitySplit
                                        || (qidKey ? communitySplits[qidKey] : null);
                                    const totalAnswers = Number(split?.totalAnswers) || 0;
                                    if (!split || totalAnswers <= 0) return null;
                                    const pcts = Array.isArray(split.displayOptionPcts) ? split.displayOptionPcts : [];
                                    let topIdx = 0;
                                    let topPct = -1;
                                    pcts.forEach((p, idx) => {
                                        const val = Number(p) || 0;
                                        if (val > topPct) {
                                            topPct = val;
                                            topIdx = idx;
                                        }
                                    });
                                    const topLetter = String.fromCharCode(65 + topIdx);
                                    const correctPct = Math.max(0, Math.min(100, Math.round(Number(split.correctPct) || 0)));
                                    return (
                                        <div
                                            data-community-split="true"
                                            aria-label="Live Community Answer Split"
                                            style={{
                                                padding: '10px 12px',
                                                borderRadius: '8px',
                                                border: '1px solid #243951',
                                                background: '#040d18',
                                                display: 'flex',
                                                flexDirection: 'column',
                                                gap: '6px',
                                            }}
                                        >
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '12px' }}>
                                                <strong className="tc-ink--cyan">
                                                    {pcts.length > 0 && topPct >= 0
                                                        ? `${Math.round(topPct)}% Of Players Picked ${topLetter}`
                                                        : `Field: ${correctPct}% Correct (${totalAnswers} Answers)`}
                                                </strong>
                                                {pcts.length > 0 ? (
                                                    <span className="tc-ink--silver">
                                                        Field: {correctPct}% Correct ({totalAnswers} Answers)
                                                    </span>
                                                ) : null}
                                            </div>
                                            {pcts.length > 0 ? (
                                                <div style={{ display: 'grid', gridTemplateColumns: `repeat(${pcts.length}, minmax(0, 1fr))`, gap: '6px' }}>
                                                    {pcts.map((pct, idx) => {
                                                        const clamped = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
                                                        const isTop = idx === topIdx;
                                                        return (
                                                            <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '11px' }}>
                                                                <span className={isTop ? 'tc-ink--cyan' : 'tc-ink--muted'} style={{ fontWeight: 700 }}>
                                                                    {String.fromCharCode(65 + idx)}: {clamped}%
                                                                </span>
                                                                <div style={{ height: '5px', borderRadius: '999px', background: '#0e2236', overflow: 'hidden' }} aria-hidden="true">
                                                                    <div style={{ width: `${Math.max(4, clamped)}%`, height: '100%', background: isTop ? '#86daff' : '#1981ec' }} />
                                                                </div>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            ) : null}
                                        </div>
                                    );
                                })()}
                                {enableReport && currentQuestion?.id ? (
                                    <div className="trivia-coaching-actions">
                                        <ReportQuestionButton
                                            key={`modal-report-${currentQuestion.id}`}
                                            questionId={currentQuestion.id}
                                            userToken={reportToken}
                                            sessionId={reportSessionId}
                                            accountId={reportAccountId || accountId}
                                            onDone={onQuestionReported}
                                        />
                                    </div>
                                ) : null}
                            </div>
                        </TriviaConsoleDialog>
                    );
                })()}

                {/* ════ Actions: lit words on the glass ════ */}
                <div className="trivia-game__actions">
                    {canCashOut && (
                        <button
                            type="button"
                            className="cash-out-btn tc-word tc-ink--cyan"
                            onClick={handleCashOut}
                            ref={cashOutBtnRef}
                            aria-label={`Cash Out ${stakePot} Diamonds And End The Game`}
                        >
                            Cash Out {stakePot} Diamonds
                        </button>
                    )}
                    <button
                        type="button"
                        className="mute-toggle tc-word"
                        onClick={() => { audio.toggleMute(); }}
                        aria-label={muted ? 'Turn Sound On' : 'Turn Sound Off'}
                        aria-pressed={muted}
                        title={muted ? 'Turn Sound On' : 'Turn Sound Off'}
                    >
                        {muted ? 'Sound Off' : 'Sound On'}
                    </button>
                    {enableReport && currentQuestion?.id ? (
                        <ReportQuestionButton
                            key={currentQuestion.id}
                            questionId={currentQuestion.id}
                            userToken={reportToken}
                            sessionId={reportSessionId}
                            accountId={reportAccountId || accountId}
                            onDone={onQuestionReported}
                        />
                    ) : null}
                </div>
            </div>
        </div>
    );
}
