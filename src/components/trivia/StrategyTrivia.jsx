/**
 * STRATEGY TRIVIA MODE - Shared component for MTT, Cash, ICM, GTO modes
 *
 * SERVER-AUTHORITATIVE RUNS: /api/trivia/session-start deals (and permutes)
 * the questions, session-answer grades each tap under the binding
 * first-answer rule, and session-submit caps and pays through a locked RPC.
 * The client never receives an answer key, never grades, and never credits
 * diamonds - the direct browser-side balance-credit RPC this component used
 * to settle through lost authenticated EXECUTE on 2026-08-03 (migration
 * 20260803140000), so every reward silently failed while the entry fee
 * still charged.
 */

import QuestionShow, { useQuestionRace } from './QuestionShow';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/router';
import React, { useState, useEffect, useRef } from 'react';
import { supabase } from '../../../src/lib/supabase';
import { busEmit } from '../../../src/engine/EventBus';
import { getAccessToken, getAuthUser } from '../../../src/lib/authUtils';
import { useAvatar } from '../../../src/contexts/AvatarContext';
import PageTransition from '../../../src/components/transitions/PageTransition';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import PokerCardSvg from './PokerCardSvg';
import {
    calculateDiamonds,
    DAILY_DIAMOND_CAPS,
    TRIVIA_MODES,
    getModeConfig,
    getCategoryName,
} from '../../../src/lib/trivia/triviaEngine';
import useServerGradedRun from '../../../src/hooks/useServerGradedRun';
import useTriviaKeyboardControls from '../../hooks/useTriviaKeyboardControls';
import { isTriviaAutoAdvanceEnabled, isTriviaScreenShakeEnabled } from '../../hooks/useTriviaPreferenceRuntime';
import { recordWrongAnswerIntoSpacedRepetition } from '../../lib/trivia/spacedRepetition.mjs';
import { isValidTriviaUuid } from '../../lib/trivia/socialGrowthHelpers.mjs';
import { preloadTriviaDeckAhead } from '../../lib/trivia/preloadTriviaCards';
import { getTrainingSpotForCategory } from '../../lib/trivia/trainingSpotMap.mjs';
import { toTitleCase } from '../../../src/lib/trivia/titleCase';
import { formatTriviaDisplayNumber } from '../../lib/trivia/formatTriviaDisplayNumber';
import GTOScenarioDisplay from './GTOScenarioDisplay';
import ReportQuestionButton from './ReportQuestionButton';
import TriviaCardText from './TriviaCardText';
import { isCardOnlyHandOption } from '../../lib/trivia/pokerCardText.mjs';
import TriviaQuestionProgress from './TriviaQuestionProgress';
import TriviaNetworkBanner from './TriviaNetworkBanner';
import TriviaSkeleton from './TriviaSkeleton';
import * as triviaAudio from '../../lib/trivia/triviaAudio';
import { triggerTriviaHaptic } from '../../lib/trivia/triviaHaptics';
import TriviaConsole from './console/TriviaConsole';
import TriviaHelpButton from './TriviaHelpButton';
import TriviaConsoleDialog from './console/TriviaConsoleDialog';
import TriviaResultSummaryCard from './TriviaResultSummaryCard';
import PostSettlementReviewDrawer from './PostSettlementReviewDrawer';
import ShareResultCardModal from './ShareResultCardModal';
const TriviaKeyboardShortcutsModal = dynamic(() => import('./TriviaKeyboardShortcutsModal'), { ssr: false });
import { VipUpgradePrompt } from '../vip/VipKit';
import ResponsiveModeArt from './console/ResponsiveModeArt';
import { TRIVIA_INTRO_ART_CASH, TRIVIA_INTRO_ART_GTO, TRIVIA_INTRO_ART_ICM, TRIVIA_INTRO_ART_MTT } from '../../config/triviaIntroArt.mjs';
import {
    buildStrategyQuestionContext,
    readStrategySolverMetadata,
    strategyQuestionIntegrity,
    strategyResumeProgress,
} from './strategyExperienceModel.mjs';
import { createSoloJourneyTracker } from '../../lib/trivia/soloJourneyAnalytics.mjs';
import { startErrorMessage } from '../../lib/trivia/noRepeatPolicy.mjs';
import {
    createAccountOperationScope,
    isStaleAccountOperation,
} from '../../lib/trivia/accountOperationScope.mjs';
import {
    clearQuizProgress,
    loadQuizProgress,
    saveQuizProgress,
} from '../../lib/trivia/quizProgressStore.mjs';

/** Format poker text: enforce BB/SB spacing and capitalization rules */
function formatPokerText(text) {
    if (!text) return text;
    return text
        // Normalize "31 BB" / "31bb" -> "31BB" (compact form, no space).
        // The old comment claimed it ADDED a space and gave "31BB -> 31BB"
        // as the example, which contradicted the replacement below.
        .replace(/(\d+)\s*(BB|bb|Bb|bB)/g, '$1BB')
        // Capitalize poker position abbreviations
        .replace(/\b(btn|Btn)\b/gi, 'BTN')
        .replace(/\b(sb|Sb|sB)\b/g, 'SB')
        .replace(/\b(utg|Utg)\b/gi, 'UTG')
        .replace(/\b(hj|Hj)\b/gi, 'HJ')
        .replace(/\b(co|Co)\b/g, 'CO')
        .replace(/\b(mp|Mp)\b/g, 'MP')
        .replace(/\bip\b/gi, 'IP')
        .replace(/\boop\b/gi, 'OOP')
        // Hyphenated blind terms
        .replace(/\bbig[- ]blind\b/gi, 'Big-Blind')
        .replace(/\bsmall[- ]blind\b/gi, 'Small-Blind');
}
import DiamondEngine from '../../services/DiamondEngine';
import useVIP from '../../hooks/useVIP';
import { readOwnProfile } from '../../lib/ownProfile';

/**
 * Entry price for the strategy modes.
 *
 * TRIVIA_MODES is the single source of truth for entry cost. It now declares
 * diamondCost: 10 for mtt/cash/icm/gto, so the local
 * STRATEGY_ENTRY_COST_FALLBACK that used to live here is gone — the lobby's
 * advertised price, the direct-URL price and the actual charge all read the
 * same field and cannot drift apart.
 */
function getEntryCost(mode) {
    const configured = getModeConfig(mode)?.diamondCost;
    return Number.isFinite(configured) && configured > 0 ? configured : 0;
}

const QUESTIONS_PER_GAME = 20;
const FINAL_ANSWER_LOCK_MS = 350;

/** True when the OS asks for reduced motion (SSR-safe). */
function prefersReducedMotion() {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
    catch { return false; }
}

// Strategy mode configuration - display only. The question draw itself is
// server-side: /api/trivia/session-start resolves each mode through
// CATEGORY_MAPPINGS in triviaEngine.ts (gto spans five categories there,
// including gto_scenarios, which the old client-side list here was missing).
// Keeping a second category list in this file would just let the two drift.
const STRATEGY_MODES = {
    mtt: {
        title: 'MTT Scenarios',
        subtitle: 'Tournament Situations',
        station: 'Tournament Decision Room',
        description: 'Read The Blind Level, Stack Pressure, Position And Payout Stage Before You Commit To A Tournament Line.'
    },
    cash: {
        title: 'Cash Game',
        subtitle: 'Deep Stack Scenarios',
        station: 'High-Limit Cash Room',
        description: 'Work Through Real Cash-Table Decisions With Stakes, Effective Stack, Position, Street And Pot Context In View.'
    },
    icm: {
        title: 'ICM & Chip EV',
        subtitle: 'Equity Decisions',
        station: 'Tournament Equity Desk',
        description: 'Separate Chips Gained From Payout Equity Gained, Then Choose The Line That Fits The Actual Tournament Pressure.'
    },
    gto: {
        title: 'GTO Master',
        subtitle: 'Game Theory Spots',
        station: 'Game Theory Booth',
        description: 'Lock Your Decision First, Then Read The Server-Released Frequency Mix, Range Distribution And EV Without Invented Solver Numbers.'
    }
};

// Each table's own destination art (intro-v1), distinct from its lobby
// thumbnail: a picture on the glass, every changing value printed beside it.
const MODE_ART = {
    mtt: TRIVIA_INTRO_ART_MTT,
    cash: TRIVIA_INTRO_ART_CASH,
    icm: TRIVIA_INTRO_ART_ICM,
    gto: TRIVIA_INTRO_ART_GTO,
};

// ════════════════════════════════════════════════
// Graphic Playing Card Renderer
// ════════════════════════════════════════════════
function PlayingCard({ card, size = 'inline' }) {
    if (!card) return null;

    const suit = card[card.length - 1]?.toLowerCase();
    const rank = card.slice(0, -1)?.toUpperCase();
    const SUIT_CONFIG = {
        s: { file: 'spades', label: 'Spades' },
        h: { file: 'hearts', label: 'Hearts' },
        d: { file: 'diamonds', label: 'Diamonds' },
        c: { file: 'clubs', label: 'Clubs' },
    };
    const config = SUIT_CONFIG[suit] || SUIT_CONFIG.s;
    const svgSize = size === 'inline' ? 'mini' : size === 'small' ? 'hero' : 'board';

    return (
        <PokerCardSvg
            rank={rank}
            suit={config.file}
            size={svgSize}
            className="strategy-playing-card"
            title={`${rank} Of ${config.label}`}
        />
    );
}

/**
 * Render poker card notation (Ah, Ks, 10d, 4c) as graphic cards.
 *
 * Two bugs fixed here:
 *  1. The regex carried the /i flag, so ordinary English matched: "as", "ah",
 *     "ad", "ac" all became playing cards. Canonical notation is an UPPERCASE
 *     rank plus a LOWERCASE suit, so the flag is gone.
 *  2. The pipeline title-cased FIRST, which manufactured "As" out of every
 *     mid-sentence "as" and then matched it. Matching now runs on the raw
 *     string and the caller's text transform (toTitleCase) is applied to the
 *     non-card fragments only.
 *
 * A lone letter-ranked token ("As", "Ad") is still ambiguous with English, so
 * letter ranks only render as a card when they sit next to another card token
 * ("AhKs", "Ah Ks 7d"). Digit ranks ("7d", "10c") are unambiguous and always
 * render. Worst case a real card renders as plain text — never the reverse.
 *
 * @param {string} text
 * @param {(s: string) => string} [transform] applied to non-card fragments
 */
function renderTextWithCards(text, transform) {
    if (!text) return null;
    const apply = typeof transform === 'function' ? transform : (s => s);
    const cardRegex = /\b(10|[2-9]|[TJQKA])([shdc])\b/g;

    const matches = [];
    let m;
    while ((m = cardRegex.exec(text)) !== null) {
        matches.push({ start: m.index, end: m.index + m[0].length, rank: m[1], suit: m[2] });
    }
    if (matches.length === 0) return apply(text);

    // A letter-ranked token counts only when it neighbours another candidate
    // (allowing at most one space between, e.g. "Ah Ks 7d").
    const isDigitRank = r => /^(10|[2-9])$/.test(r);
    const keep = matches.map((cur, i) => {
        if (isDigitRank(cur.rank)) return true;
        const prev = matches[i - 1];
        const next = matches[i + 1];
        const adjacent = (a, b) => a && b && (b.start - a.end) <= 1;
        return adjacent(prev, cur) || adjacent(cur, next);
    });

    const result = [];
    let cursor = 0;
    matches.forEach((match, i) => {
        if (!keep[i]) return;
        if (match.start > cursor) result.push(apply(text.slice(cursor, match.start)));
        result.push(
            <PlayingCard key={`c${match.start}`} card={`${match.rank}${match.suit}`} size="inline" />
        );
        cursor = match.end;
    });
    if (cursor < text.length) result.push(apply(text.slice(cursor)));
    return result;
}

export default function StrategyTrivia({ mode }) {
    const router = useRouter();
    const config = STRATEGY_MODES[mode] || STRATEGY_MODES.mtt;
    const soloJourneyTrackerRef = useRef(null);
    if (!soloJourneyTrackerRef.current) soloJourneyTrackerRef.current = createSoloJourneyTracker();
    const soloRunLifecycleRef = useRef({ active: false, settled: false, mode, state: 'playing' });
    const resumeRetryRef = useRef(false);

    useEffect(() => () => {
        const lifecycle = soloRunLifecycleRef.current;
        if (lifecycle.active && !lifecycle.settled) {
            soloJourneyTrackerRef.current.track(lifecycle.mode, 'abandon', {
                surface: 'strategy',
                abandon_state: lifecycle.state === 'settling' ? 'settling' : 'playing',
            });
        }
    }, []);

    // ═══════════════════════════════════════════════════════════════
    // HARDENED: Source VIP status from centralized useVIP hook
    // (server-verified via AvatarContext → /api/vip/check-status)
    // instead of independently calling DiamondEngine.isVIP()
    // ═══════════════════════════════════════════════════════════════
    const { isVip, userId: vipUserId, initializing: vipInitializing } = useVIP();
    // Reactive auth — was empty-deps useEffect with getAuthUser(). If auth
    // wasn't hydrated when the component first mounted (common during cold
    // SSR-hydration), localUserId stayed null forever and the user got an
    // anon flow even after login. Drives the init useEffect.
    const { user: avatarUser, loading: avatarLoading } = useAvatar();

    // Game state
    const [gameState, setGameState] = useState('lobby'); // lobby, playing, results
    const [showOutOfDiamonds, setShowOutOfDiamonds] = useState(false);
    const [questions, setQuestions] = useState([]);
    const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
    const [selectedAnswer, setSelectedAnswer] = useState(null);
    const [lockingAnswerIndex, setLockingAnswerIndex] = useState(null);
    const [showResult, setShowResult] = useState(false);
    const [correctCount, setCorrectCount] = useState(0);
    const [streak, setStreak] = useState(0);
    const [questionOutcomes, setQuestionOutcomes] = useState([]);
    const [reviewDrawerOpen, setReviewDrawerOpen] = useState(false);
    const [shareCardOpen, setShareCardOpen] = useState(false);
    const [reduceMotion, setReduceMotion] = useState(false);
    const [muted, setMuted] = useState(false);
    const isMountedRef = useRef(true);
    const lockTimeoutRef = useRef(null);
    const lastHeartbeatTickRef = useRef(null);

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
            if (lockTimeoutRef.current) {
                clearTimeout(lockTimeoutRef.current);
                lockTimeoutRef.current = null;
            }
        };
    }, []);

    useEffect(() => {
        setReduceMotion(prefersReducedMotion());
        setMuted(triviaAudio.isMuted());
        return triviaAudio.onMuteChange(setMuted);
    }, []);

    useEffect(() => {
        if (gameState !== 'results') {
            setReviewDrawerOpen(false);
            setShareCardOpen(false);
        }
    }, [gameState]);

    // Current question's server verdict (wasCorrect / correctDisplayIndex /
    // explanation); null until session-answer resolves, cleared on advance.
    // The whole reveal is driven from this.
    const [verdict, setVerdict] = useState(null);
    const [answerPending, setAnswerPending] = useState(false);
    const [answerFailure, setAnswerFailure] = useState(null);
    // Locks taps from the moment of the tap until the question advances, so a
    // slow session-answer round-trip cannot accept a second answer.
    const answerLockRef = useRef(false);
    // Server settlement result, kept in a ref so a settlement retry re-uses
    // the already-paid result instead of re-submitting a closed session.
    const serverResultRef = useRef(null);

    // NOTE: the 50/50 and Skip lifelines are gone with the move to server
    // grading. 50/50 needs the answer key the client no longer receives. Skip
    // survived on endless/survival because their payout is per-correct and an
    // omitted question costs nothing there - but these modes are graded on
    // accuracy over the FULL served roster, so a server-scored skip counts as
    // unanswered (wrong). Charging 5 diamonds for an action strictly worse
    // than guessing is not defensible, so Skip is removed rather than
    // recharged through DiamondEngine.

    // Phase 68: actually-awarded amount + error message, surfaced from
    // finishGame to the results screen so the displayed diamonds match
    // reality when settlement fails (was always showing the calculated
    // amount even when the balance never moved).
    const [resultActualAwarded, setResultActualAwarded] = useState(null);
    const [resultAwardError, setResultAwardError] = useState(null);
    // Final tally for the results screen: server-graded correct / total.
    const [resultSummary, setResultSummary] = useState(null);
    const [resultCapped, setResultCapped] = useState(false);
    const [settlementReceipt, setSettlementReceipt] = useState(null);
    const [settlementReplayed, setSettlementReplayed] = useState(false);
    const [balanceRefreshDelayed, setBalanceRefreshDelayed] = useState(false);
    const [entryReceipt, setEntryReceipt] = useState(null);
    // Entry-flow error (session-start failure, signed-out, etc.)
    const [entryError, setEntryError] = useState(null);
    const [isPreparing, setIsPreparing] = useState(false);
    const [resumeNotice, setResumeNotice] = useState(null);
    const [isOnline, setIsOnline] = useState(true);
    const [runContract, setRunContract] = useState(null);
    const [runExpiresAt, setRunExpiresAt] = useState(null);
    const [timerSeconds, setTimerSeconds] = useState(null);

    // User data — userId from useVIP, fallback to getAuthUser
    const [localUserId, setLocalUserId] = useState(null);
    const authIdentityRef = useRef(null);
    const accountOperationScopeRef = useRef(null);
    if (!accountOperationScopeRef.current) {
        accountOperationScopeRef.current = createAccountOperationScope();
    }
    const userId = avatarLoading
        ? (vipUserId || localUserId)
        : (avatarUser?.id || getAuthUser()?.id || null);
    if (!avatarLoading) accountOperationScopeRef.current.transition(userId);
    const [userDiamonds, setUserDiamonds] = useState(0);
    const [isLoading, setIsLoading] = useState(true);

    // Server-authoritative run: session-start deals (and permutes) the
    // questions, session-answer grades each tap, session-submit caps and
    // pays. The durable adapter scopes recovery to this account and resolves
    // a fresh token for every request, so auth rotation and reload do not
    // orphan a charged run.
    const serverRun = useServerGradedRun(mode, {
        accountId: userId,
        accessTokenProvider: getAccessToken,
    });

    useEffect(() => {
        if (gameState === 'results' && settlementReceipt?.sessionId) {
            serverRun.acknowledgeSettlement();
        }
    }, [gameState, settlementReceipt?.sessionId, serverRun.acknowledgeSettlement]);

    const isStartingRef = useRef(false); // Prevent double-click race
    const startOperationRef = useRef(null);
    const answerOperationRef = useRef(null);
    // Per question index: { questionId, displayIndex } as recorded through
    // session-answer at tap time. This is what session-submit grades from;
    // questions that never reached session-answer are filled in as -1
    // (unanswered) at submit, which the server scores as wrong.
    const answersRef = useRef([]);

    const finishedRef = useRef(false);      // finishGame runs at most once per game
    const advanceLockRef = useRef(false);   // Next button double-click guard
    const gameSurfaceRef = useRef(null);
    const questionHeadingRef = useRef(null);
    const timedOutQuestionRef = useRef(null);

    // Entry price for this mode (config first, see getEntryCost).
    const entryCost = getEntryCost(mode);

    const currentQuestion = questions[currentQuestionIndex];
    const currentQuestionId = typeof currentQuestion?.id === 'string' && currentQuestion.id
        ? currentQuestion.id
        : null;
    const currentQuestionIntegrity = strategyQuestionIntegrity(currentQuestion);
    const currentContext = buildStrategyQuestionContext(mode, currentQuestion);
    const contractTimer = runContract?.timer && typeof runContract.timer === 'object'
        ? runContract.timer
        : null;
    const timerDeadline = currentQuestion?.deadlineAt
        || currentQuestion?.deadline_at
        || contractTimer?.deadlineAt
        || contractTimer?.deadline_at
        || null;
    const timerDeadlineMs = typeof timerDeadline === 'string' || typeof timerDeadline === 'number'
        ? Date.parse(String(timerDeadline))
        : NaN;
    const hasAuthoritativeShotClock = contractTimer?.kind === 'shot_clock'
        && Number.isFinite(timerDeadlineMs);

    // Initialize. Re-runs on auth resolution so the user is properly wired up
    // even if AvatarContext was still loading on first render.
    useEffect(() => {
        if (avatarLoading) return;
        const user = avatarUser || getAuthUser();
        const nextUserId = user?.id || null;
        const identityChanged = authIdentityRef.current !== nextUserId;
        const previousUserId = authIdentityRef.current;
        authIdentityRef.current = nextUserId;
        accountOperationScopeRef.current.transition(nextUserId);
        if (nextUserId) setLocalUserId(nextUserId);
        else setLocalUserId(null);
        if (identityChanged) {
            // A result or balance from account A must never survive under
            // account B. The old account's durable recovery record remains
            // stored under its own key and can be resumed after switching back.
            setUserDiamonds(0);
            setQuestions([]);
            setCurrentQuestionIndex(0);
            setSelectedAnswer(null);
            setLockingAnswerIndex(null);
            setShowResult(false);
            setCorrectCount(0);
            setStreak(0);
            setQuestionOutcomes([]);
            setVerdict(null);
            setAnswerPending(false);
            setAnswerFailure(null);
            setResultActualAwarded(null);
            setResultAwardError(null);
            setResultSummary(null);
            setResultCapped(false);
            setSettlementReceipt(null);
            setSettlementReplayed(false);
            setEntryReceipt(null);
            setEntryError(null);
            setRunContract(null);
            setRunExpiresAt(null);
            setResumeNotice(null);
            setIsPreparing(false);
            setBalanceRefreshDelayed(false);
            answersRef.current = [];
            serverResultRef.current = null;
            startOperationRef.current = null;
            answerOperationRef.current = null;
            isStartingRef.current = false;
            answerLockRef.current = false;
            finishedRef.current = false;
            if (previousUserId) setGameState('lobby');
        }
        if (user) {
            loadUserDiamonds(user.id);
            DiamondEngine.init(user.id);
        }
        setIsLoading(false);
    }, [avatarUser?.id, avatarLoading]);

    useEffect(() => {
        if (typeof window === 'undefined') return undefined;
        const update = () => setIsOnline(window.navigator.onLine !== false);
        update();
        window.addEventListener('online', update);
        window.addEventListener('offline', update);
        return () => {
            window.removeEventListener('online', update);
            window.removeEventListener('offline', update);
        };
    }, []);

    async function loadUserDiamonds(uid) {
        const operationScope = accountOperationScopeRef.current.capture();
        if (operationScope.identity !== uid) return;
        try {
            const { data: profile } = await readOwnProfile(supabase, 'diamonds', { expectId: uid });
            if (authIdentityRef.current !== uid
                || !accountOperationScopeRef.current.isCurrent(operationScope)) return;
            if (profile) {
                setUserDiamonds(profile.diamonds || 0);
            }
        } catch (e) {
            console.warn('[StrategyTrivia] Failed to load diamonds:', e);
            // Never leave a prior account's balance visible after an auth
            // boundary if the fresh profile read fails.
            if (authIdentityRef.current === uid
                && accountOperationScopeRef.current.isCurrent(operationScope)) setUserDiamonds(0);
        }
    }

    async function adoptServedRun(served, operationScope) {
        if (!accountOperationScopeRef.current.isCurrent(operationScope)) return false;
        if (!served || !Array.isArray(served.questions) || served.questions.length === 0) {
            setEntryError('The Server Did Not Return A Playable Roster. Retry This Same Entry Request.');
            return false;
        }

        // Questions and options stay in the server's order. Reordering either
        // would break the persisted display-index mapping used by grading.
        const set = served.questions;
        soloJourneyTrackerRef.current.beginRun(served.sessionId || serverRun.sessionId);
        soloRunLifecycleRef.current = { active: true, settled: false, mode, state: 'playing' };
        const progress = strategyResumeProgress(set);
        const restoredCorrect = set.filter(question => question?.answerState?.wasCorrect === true).length;
        let restoredStreak = 0;
        for (const question of set) {
            const state = question?.answerState || question?.answer || null;
            if (!state) break;
            if (state?.voided === true || state?.outcome === 'voided') continue;
            if (state?.wasCorrect === true) restoredStreak += 1;
            else restoredStreak = 0;
        }
        answersRef.current = set.map(question => {
            const state = question?.answerState || question?.answer || null;
            const displayIndex = Number(state?.storedDisplayIndex);
            return Number.isInteger(displayIndex)
                ? {
                    questionId: question.id,
                    displayIndex,
                    voided: state?.voided === true || state?.outcome === 'voided',
                }
                : null;
        });

        if (Number.isFinite(served.newBalance)) setUserDiamonds(served.newBalance);
        if (served.entryState === 'charged' && served.entryCost > 0 && served.resumed !== true) {
            busEmit.diamondsSpent(served.entryCost, `${config.title} Entry`);
        }

        finishedRef.current = false;
        advanceLockRef.current = false;
        answerLockRef.current = false;
        serverResultRef.current = null;
        setQuestions(set);
        setResultActualAwarded(null);
        setResultAwardError(null);
        setResultSummary(null);
        setResultCapped(false);
        setSettlementReceipt(null);
        setSettlementReplayed(false);
        setBalanceRefreshDelayed(false);
        setRunContract(served.contract && typeof served.contract === 'object' ? served.contract : null);
        setRunExpiresAt(served.expiresAt || null);
        setTimerSeconds(null);
        setEntryReceipt({
            sessionId: served.sessionId || serverRun.sessionId || null,
            entryCost: Number(served.entryCost) || 0,
            entryState: served.entryState || 'free',
            resumed: served.resumed === true,
        });
        setGameState('playing');
        setCurrentQuestionIndex(progress.firstUnanswered >= 0 ? progress.firstUnanswered : Math.max(0, set.length - 1));
        setCorrectCount(restoredCorrect);
        setStreak(restoredStreak);
        setLockingAnswerIndex(null);
        setQuestionOutcomes(set.map((question) => {
            const state = question?.answerState || question?.answer || null;
            if (!state) return null;
            if (state?.voided === true || state?.outcome === 'voided') return null;
            if (typeof state?.wasCorrect === 'boolean') return state.wasCorrect ? 'correct' : 'wrong';
            return null;
        }));
        setVerdict(null);
        setSelectedAnswer(null);
        setAnswerPending(false);
        setAnswerFailure(null);
        setShowResult(false);
        setEntryError(null);
        setResumeNotice(served.resumed === true
            ? `Resumed At Question ${Math.min(set.length, progress.answered + 1)} Of ${set.length}. Previously Locked Answers Stay Binding.`
            : null);

        if (userId && set.length > 0 && !progress.allAnswered) {
            saveQuizProgress({
                userId,
                sessionId: served.sessionId || serverRun.sessionId || null,
                mode,
                questions: set,
                currentIndex: progress.firstUnanswered >= 0 ? progress.firstUnanswered : Math.max(0, set.length - 1),
                answers: answersRef.current.map((a) => (a && Number.isInteger(a.displayIndex) ? a.displayIndex : null)),
                correctCount: restoredCorrect,
                streak: restoredStreak,
            });
        }

        if (progress.allAnswered) {
            setResumeNotice('Every Answer Was Already Locked. Recovering The Authoritative Settlement Receipt.');
            await finishGame(set, restoredCorrect, operationScope);
        }
        return true;
    }

    /** Start a new server-owned run. An uncertain response keeps its durable
     * nonce, so the next tap retries the same entry instead of charging twice. */
    async function startGame() {
        if (isStartingRef.current) return;
        const operationScope = accountOperationScopeRef.current.capture();
        if (operationScope.identity !== (userId || null)) return;
        const startOperation = { operationScope };
        // Race: isVip is false until the async VIP check resolves.
        if (vipInitializing) return;
        if (entryError) {
            soloJourneyTrackerRef.current.track(mode, 'retry', { surface: 'strategy', retry_kind: 'start' });
        }
        isStartingRef.current = true;
        startOperationRef.current = startOperation;
        setEntryError(null);
        setResumeNotice(null);
        setIsPreparing(true);
        try {
            // Session-start needs an authenticated caller; fail with a clear
            // message instead of a generic start error.
            if (!userId) {
                setEntryError('Please Sign In To Play This Mode.');
                return;
            }
            if (!isOnline) {
                setEntryError('You Are Offline. Reconnect, Then Retry This Same Entry Request.');
                return;
            }

            // 1. Open the server session first. No charge has happened yet.
            let served;
            try {
                served = await serverRun.start({ count: QUESTIONS_PER_GAME });
                if (!accountOperationScopeRef.current.isCurrent(operationScope)) return;
            } catch (e) {
                console.warn('[StrategyTrivia] Server session start failed:', e?.message || e);
                if (!accountOperationScopeRef.current.isCurrent(operationScope)
                    || isStaleAccountOperation(e)) return;
                if (e?.status === 402) {
                    setShowOutOfDiamonds(true);
                    return;
                }
                setEntryError(startErrorMessage(e, 'The Start Result Could Not Be Confirmed. Retry Uses The Same Entry Request And Cannot Create A Second Charge.'));
                return;
            }
            await adoptServedRun(served, operationScope);
        } finally {
            if (startOperationRef.current === startOperation) {
                startOperationRef.current = null;
                isStartingRef.current = false;
                if (accountOperationScopeRef.current.isCurrent(operationScope)) setIsPreparing(false);
            }
        }
    }

    async function resumeGame() {
        if (isStartingRef.current || typeof serverRun.resume !== 'function') return;
        const operationScope = accountOperationScopeRef.current.capture();
        if (operationScope.identity !== (userId || null)) return;
        const startOperation = { operationScope };
        if (resumeRetryRef.current) {
            soloJourneyTrackerRef.current.track(mode, 'retry', { surface: 'strategy', retry_kind: 'resume' });
            resumeRetryRef.current = false;
        }
        if (!userId) {
            router.push(`/auth/login?redirect=/hub/trivia/${mode}`);
            return;
        }
        if (!isOnline) {
            setEntryError('You Are Offline. Reconnect To Resume This Run.');
            return;
        }
        isStartingRef.current = true;
        startOperationRef.current = startOperation;
        setEntryError(null);
        setIsPreparing(true);
        try {
            const served = await serverRun.resume();
            if (!accountOperationScopeRef.current.isCurrent(operationScope)) return;
            if (served?.resumedSettlement === true && served.settlement) {
                soloRunLifecycleRef.current = { active: true, settled: false, mode, state: 'settling' };
                const recoveredEntry = Array.isArray(served.settlement?.receipt?.transactions)
                    ? served.settlement.receipt.transactions.find(transaction => transaction?.role === 'entry')
                    : null;
                const recoveredSettlement = {
                    ...served.settlement,
                    sessionId: served.settlement.sessionId || served.sessionId || serverRun.recoverableSession?.sessionId || null,
                    replayed: true,
                };
                finishedRef.current = false;
                serverResultRef.current = recoveredSettlement;
                setEntryReceipt({
                    sessionId: recoveredSettlement.sessionId,
                    entryCost: recoveredEntry && Number.isFinite(Number(recoveredEntry.amount))
                        ? Math.abs(Number(recoveredEntry.amount))
                        : 0,
                    entryState: recoveredEntry ? 'charged' : 'confirmed',
                    resumed: true,
                });
                setResumeNotice('The Existing Settlement Receipt Was Recovered. No New Entry Or Payout Was Created.');
                await finishGame([], Number(recoveredSettlement.correct) || 0, operationScope);
                return;
            }
            await adoptServedRun(served, operationScope);
        } catch (error) {
            console.warn('[StrategyTrivia] Session resume failed:', error?.message || error);
            if (!accountOperationScopeRef.current.isCurrent(operationScope)
                || isStaleAccountOperation(error)) return;
            resumeRetryRef.current = true;
            setEntryError(error?.status === 410
                ? 'The Server Confirmed That This Run Expired And Can No Longer Be Resumed.'
                : startErrorMessage(error, 'The Run Could Not Be Resumed Yet. Retry Keeps The Same Session And Entry Receipt.'));
        } finally {
            if (startOperationRef.current === startOperation) {
                startOperationRef.current = null;
                isStartingRef.current = false;
                if (accountOperationScopeRef.current.isCurrent(operationScope)) setIsPreparing(false);
            }
        }
    }

    const race = useQuestionRace({
        mode, question: currentQuestion, sessionId: serverRun.sessionId,
        active: gameState === 'playing' && currentQuestionIntegrity.ok && !hasAuthoritativeShotClock,
        locked: showResult || selectedAnswer !== null || answerPending || Boolean(answerFailure),
        onExpire: handleTimeout,
    });

    function handleTimeout() {
        gradeAnswer(-1); // records the timeout server-side and reveals the answer
    }

    /**
     * Per-answer server grading. Lock the tap immediately, record it with
     * /api/trivia/session-answer (the first answer per question is BINDING
     * server-side), then reveal from the verdict. A failed call unlocks so
     * the player can re-tap - the endpoint is idempotent per question, so a
     * retry cannot double-record. displayIndex -1 is the shot-clock timeout.
     */
    async function gradeAnswer(displayIndex, { retry = false, invalidQuestion = false } = {}) {
        const operationScope = accountOperationScopeRef.current.capture();
        if (operationScope.identity !== (userId || null)) return;
        const retryingSameIntent = retry
            && answerFailure
            && answerFailure.questionId === questions[currentQuestionIndex]?.id
            && answerFailure.displayIndex === displayIndex
            && answerFailure.invalidQuestion === invalidQuestion;
        if (answerLockRef.current || showResult || (selectedAnswer !== null && !retryingSameIntent)) return;
        if (retryingSameIntent) {
            soloJourneyTrackerRef.current.track(mode, 'retry', {
                surface: 'strategy',
                retry_kind: invalidQuestion ? 'invalid_question' : 'answer',
            });
        }
        const q = questions[currentQuestionIndex];
        if (!q || typeof q.id !== 'string') return;
        const currentlyOnline = typeof window !== 'undefined'
            ? window.navigator.onLine !== false
            : isOnline;
        if (!currentlyOnline) {
            setAnswerFailure({
                questionId: q.id,
                displayIndex,
                invalidQuestion,
                message: invalidQuestion
                    ? 'You Are Offline. Reconnect To Verify This Unavailable Question With The Server.'
                    : 'You Are Offline. Reconnect To Lock This Same Answer.',
            });
            if (displayIndex >= 0) setSelectedAnswer(displayIndex);
            return;
        }
        const answerOperation = { operationScope, questionId: q.id };
        answerLockRef.current = true;
        answerOperationRef.current = answerOperation;
        setAnswerPending(true);
        setAnswerFailure(null);
        const shouldTensionLock = !reduceMotion && displayIndex >= 0 && !invalidQuestion;
        const lockStartedAt = shouldTensionLock ? Date.now() : 0;
        if (shouldTensionLock) setLockingAnswerIndex(displayIndex);
        if (displayIndex >= 0 && !invalidQuestion) {
            triviaAudio.finalAnswerLock();
            triggerTriviaHaptic('lock');
        }
        if (displayIndex >= 0) setSelectedAnswer(displayIndex); // instant visual lock on the tap
        try {
            const v = await serverRun.answer({ questionId: q.id, displayIndex, invalidQuestion });
            if (!accountOperationScopeRef.current.isCurrent(operationScope)) return;
            // Solver/explanation metadata is reveal-only. Refuse any receipt
            // that is not for the exact session and question whose answer was
            // just bound before allowing that metadata into React state.
            if (v?.questionId !== q.id || v?.sessionId !== serverRun.sessionId) {
                const receiptError = new Error('answer_receipt_mismatch');
                receiptError.code = 'answer_receipt_mismatch';
                throw receiptError;
            }
            if (lockStartedAt > 0) {
                const remainingLockMs = FINAL_ANSWER_LOCK_MS - (Date.now() - lockStartedAt);
                if (remainingLockMs > 0) {
                    await new Promise((resolve) => {
                        if (lockTimeoutRef.current) clearTimeout(lockTimeoutRef.current);
                        lockTimeoutRef.current = setTimeout(() => {
                            lockTimeoutRef.current = null;
                            resolve();
                        }, remainingLockMs);
                    });
                }
            }
            if (!isMountedRef.current || !accountOperationScopeRef.current.isCurrent(operationScope)) return;
            setLockingAnswerIndex(null);
            const storedDisplayIndex = Number.isInteger(v?.storedDisplayIndex)
                ? v.storedDisplayIndex
                : displayIndex;
            answersRef.current[currentQuestionIndex] = {
                questionId: q.id,
                displayIndex: storedDisplayIndex,
                voided: v?.voided === true || v?.outcome === 'voided',
            };
            setSelectedAnswer(storedDisplayIndex >= 0 ? storedDisplayIndex : null);
            setVerdict(v);
            setShowResult(true);
            // Side effects key off the server verdict, never a local compare.
            if (v?.voided === true || v?.outcome === 'voided') {
                setResumeNotice('The Server Verified This Question As Unavailable. It Was Voided And Does Not Count Against The Run.');
            } else if (v?.wasCorrect === true) {
                const nextCorrectCount = correctCount + 1;
                const nextStreak = streak + 1;
                setQuestionOutcomes((prev) => {
                    const next = [...prev];
                    next[currentQuestionIndex] = 'correct';
                    return next;
                });
                setCorrectCount(prev => prev + 1);
                setStreak(nextStreak);
                if (nextStreak > 0 && nextStreak % 5 === 0) {
                    triviaAudio.milestoneFanfare();
                    triggerTriviaHaptic('streak');
                } else {
                    triviaAudio.dramaticRevealCorrect(nextStreak);
                    triggerTriviaHaptic(nextStreak >= 3 ? 'streak' : 'correct');
                }
                busEmit.decisionCorrect(nextCorrectCount);
                // Millionaire celebratory confetti burst (lazy-loaded, reduced-motion safe)
                import('canvas-confetti')
                    .then((mod) => {
                        const confetti = mod.default || mod;
                        confetti({
                            particleCount: nextStreak >= 3 ? 32 : 16,
                            spread: 58,
                            origin: { y: 0.68 },
                            colors: ['#4ade80', '#86daff', '#f2f7ff'],
                            disableForReducedMotion: true,
                        });
                    })
                    .catch(() => {});
            } else {
                setQuestionOutcomes((prev) => {
                    const next = [...prev];
                    next[currentQuestionIndex] = 'wrong';
                    return next;
                });
                setStreak(0);
                triviaAudio.dramaticRevealWrong();
                triggerTriviaHaptic('wrong');
                busEmit.decisionIncorrect(correctCount);
                if (isTriviaScreenShakeEnabled()) busEmit.screenShake('light');
                if (!v?.voided && userId && isValidTriviaUuid(q?.id)) {
                    recordWrongAnswerIntoSpacedRepetition(userId, q.id, getAccessToken());
                }
            }
        } catch (e) {
            console.warn('[StrategyTrivia] Answer grading failed:', e?.message || e);
            if (!accountOperationScopeRef.current.isCurrent(operationScope)
                || isStaleAccountOperation(e)) return;
            setLockingAnswerIndex(null);
            const serverCode = e?.payload?.error || e?.code || e?.message;
            const requiresRefresh = invalidQuestion
                && serverCode === 'question_still_valid'
                && e?.payload?.retryable === true;
            // The server may have committed the first answer before the
            // response was lost. Keep the exact intent locked and retry only
            // that display index; allowing a different tap would make the UI
            // disagree with first-answer-wins persistence.
            setAnswerFailure({
                questionId: q.id,
                displayIndex,
                invalidQuestion,
                requiresRefresh,
                message: requiresRefresh
                    ? 'The Server Revalidated This Question. Refresh The Same Run To Restore Its Authoritative Play Data.'
                    : invalidQuestion
                        ? 'The Server Void Check Was Not Confirmed. Retry The Same Check; No Local Score Change Was Made.'
                        : displayIndex < 0
                            ? 'The Timeout Result Was Not Confirmed. Retry Records The Same Timeout.'
                            : 'The Answer Result Was Not Confirmed. Retry Locks This Same Answer.',
            });
            answerLockRef.current = false;
        } finally {
            if (answerOperationRef.current === answerOperation) {
                answerOperationRef.current = null;
                if (accountOperationScopeRef.current.isCurrent(operationScope)) setAnswerPending(false);
            }
        }
    }

    function retryPendingStrategyAnswer() {
        if (gameState !== 'playing' || showResult || answerPending || answerLockRef.current) return;
        if (!answerFailure || answerFailure.requiresRefresh) return;
        if (answerFailure.questionId !== currentQuestion?.id) return;
        if (
            hasAuthoritativeShotClock
            && Number.isFinite(timerDeadlineMs)
            && Date.now() >= timerDeadlineMs
            && answerFailure.displayIndex >= 0
        ) {
            return;
        }
        gradeAnswer(answerFailure.displayIndex, {
            retry: true,
            invalidQuestion: Boolean(answerFailure.invalidQuestion),
        });
    }

    // Strategy tables are untimed unless the server-issued run contract says
    // otherwise. A shot clock is rendered and enforced only from its absolute
    // server deadline; the client never invents a 60-second rule or pauses an
    // authoritative deadline while the tab is hidden.
    useEffect(() => {
        if (!hasAuthoritativeShotClock || gameState !== 'playing' || showResult || !currentQuestion?.id) {
            setTimerSeconds(null);
            return undefined;
        }

        const tick = () => {
            const remaining = Math.max(0, Math.ceil((timerDeadlineMs - Date.now()) / 1000));
            setTimerSeconds(remaining);
            if (remaining === 0 && timedOutQuestionRef.current !== currentQuestion.id) {
                timedOutQuestionRef.current = currentQuestion.id;
                handleTimeout();
            }
        };
        tick();
        const intervalId = window.setInterval(tick, 250);
        const onVisibility = () => {
            if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
                tick();
            }
        };
        if (typeof document !== 'undefined') {
            document.addEventListener('visibilitychange', onVisibility);
        }
        return () => {
            window.clearInterval(intervalId);
            if (typeof document !== 'undefined') {
                document.removeEventListener('visibilitychange', onVisibility);
            }
        };
    }, [currentQuestion?.id, gameState, hasAuthoritativeShotClock, showResult, timerDeadlineMs]);

    useEffect(() => {
        if (!hasAuthoritativeShotClock || gameState !== 'playing' || showResult || timerSeconds == null || timerSeconds <= 0) {
            lastHeartbeatTickRef.current = null;
            return;
        }
        if (timerSeconds <= 5 && lastHeartbeatTickRef.current !== timerSeconds) {
            lastHeartbeatTickRef.current = timerSeconds;
            triviaAudio.clockHeartbeatTick(timerSeconds);
        }
    }, [hasAuthoritativeShotClock, gameState, showResult, timerSeconds]);

    function nextQuestion() {
        // Double-clicking Next used to run setCurrentQuestionIndex(prev+1)
        // twice, skipping a question with no answer recorded and misaligning
        // answers[] against questions[] for the rest of the game.
        if (advanceLockRef.current) return;
        advanceLockRef.current = true;

        if (currentQuestionIndex + 1 >= questions.length) {
            finishGame();
            return;
        }
        triviaAudio.questionSpotlightDeal();
        triggerTriviaHaptic('deal');
        setCurrentQuestionIndex(prev => prev + 1);
        setVerdict(null);
        setSelectedAnswer(null);
        setLockingAnswerIndex(null);
        setAnswerFailure(null);
        setAnswerPending(false);
        setShowResult(false);
        answerLockRef.current = false;
    }

    // Release the advance lock once the new question has rendered.
    useEffect(() => {
        advanceLockRef.current = false;
        if (gameState === 'playing') {
            questionHeadingRef.current?.focus();
            if (userId && Array.isArray(questions) && questions.length > 0) {
                saveQuizProgress({
                    userId,
                    sessionId: serverRun.sessionId || null,
                    mode,
                    questions,
                    currentIndex: currentQuestionIndex,
                    answers: answersRef.current.map((a) => (a && Number.isInteger(a.displayIndex) ? a.displayIndex : null)),
                    correctCount,
                    streak,
                });
            }
        }
    }, [correctCount, currentQuestionIndex, gameState, mode, questions, serverRun.sessionId, streak, userId]);

    const autoResumeStrategyRef = useRef('');
    useEffect(() => {
        if (isLoading || gameState !== 'lobby' || !userId || !isOnline || isPreparing || isStartingRef.current) return;
        const checkpoint = loadQuizProgress({ userId, mode });
        if (!checkpoint || !serverRun.hasRecoverableSession) return;
        const latchKey = `${mode}:${userId}:${serverRun.recoverableSession?.sessionId || checkpoint.sessionId || 'auto'}`;
        if (autoResumeStrategyRef.current === latchKey) return;
        autoResumeStrategyRef.current = latchKey;
        void resumeGame();
    }, [gameState, isLoading, isOnline, isPreparing, mode, serverRun.hasRecoverableSession, serverRun.recoverableSession?.sessionId, userId]);

    /**
     * Settle the run server-side. /api/trivia/session-submit grades from the
     * answers stored at tap time (the array below only fills in questions
     * that never reached session-answer), applies the accuracy tiers, the
     * perfect bonus and the per-mode daily cap, and pays through a locked
     * RPC. No client-side crediting, ever.
     *
     * Retry-safe: the settled result lives in serverResultRef, so a retry
     * after a network drop re-uses the already-paid result instead of
     * re-submitting a closed session, and finishedRef reopens on failure so
     * the results screen's retry button can run settlement again.
     */
    async function finishGame(
        questionSet = questions,
        correctOverride = correctCount,
        operationScope = accountOperationScopeRef.current.capture(),
    ) {
        if (operationScope.identity !== (userId || null)
            || !accountOperationScopeRef.current.isCurrent(operationScope)) return;
        const isCurrentAccountOperation = () => accountOperationScopeRef.current.isCurrent(operationScope);
        if (finishedRef.current) return;
        finishedRef.current = true;
        if (soloRunLifecycleRef.current.active) soloRunLifecycleRef.current.state = 'settling';

        const activeQuestions = Array.isArray(questionSet) ? questionSet : questions;

        let settled = serverResultRef.current;
        if (!settled) {
            const submitAnswers = activeQuestions.map((q, idx) => {
                const a = answersRef.current[idx];
                return {
                    questionId: q.id,
                    displayIndex: (a && Number.isInteger(a.displayIndex)) ? a.displayIndex : -1,
                };
                });
            try {
                settled = await serverRun.submit(submitAnswers);
                if (!isCurrentAccountOperation()) return;
                if (!settled) {
                    // The hook's in-flight guard swallowed a concurrent call;
                    // let that call finish the game instead of settling zeros.
                    finishedRef.current = false;
                    return;
                }
                serverResultRef.current = settled;
            } catch (e) {
                console.warn('[StrategyTrivia] CRITICAL: settlement failed - run not yet paid:', e?.message || e);
                if (!isCurrentAccountOperation() || isStaleAccountOperation(e)) return;
                soloJourneyTrackerRef.current.track(mode, 'settlement', {
                    surface: 'strategy',
                    settlement_outcome: 'failed',
                });
                // Reopen so the results screen's retry can run settlement
                // again. On a transient failure the session is still open
                // server-side (the hook only discards it on 409/410), so a
                // retry pays; correct/total shown meanwhile come from the
                // per-tap verdicts.
                finishedRef.current = false;
                setResultSummary({ correct: null, total: null, pending: true });
                setResultActualAwarded(null);
                setResultAwardError(e?.message || 'Settlement failed');
                setResultCapped(false);
                setSettlementReceipt(null);
                setSettlementReplayed(false);
                setGameState('results');
                return;
            }
        }

        const awarded = Number.isFinite(settled?.diamondsAwarded) ? settled.diamondsAwarded : 0;
        const serverCorrect = Number.isFinite(settled?.correct) ? settled.correct : correctOverride;
        const serverTotal = Number.isFinite(settled?.total) ? settled.total : activeQuestions.length;

        // Display-only cap awareness: the server pays the same accuracy tiers
        // as calculateDiamonds and clamps to the mode's daily cap, so an
        // award below the uncapped formula means the cap absorbed the rest.
        const rawExpected = calculateDiamonds(mode, serverCorrect, serverTotal, 0);
        const capped = awarded < rawExpected;
        setResultCapped(capped);

        // Local balance from the server's post-award number, with a fresh
        // profiles read as the fallback.
        if (Number.isFinite(settled?.newBalance)) {
            setUserDiamonds(settled.newBalance);
            setBalanceRefreshDelayed(false);
        } else if (userId) {
            try {
                const { data: freshProfile } = await readOwnProfile(supabase, 'diamonds', { expectId: userId });
                if (!isCurrentAccountOperation()) return;
                if (freshProfile) {
                    setUserDiamonds(freshProfile.diamonds || 0);
                    setBalanceRefreshDelayed(false);
                } else {
                    setBalanceRefreshDelayed(true);
                }
            } catch (e) {
                console.warn('[StrategyTrivia] Balance refresh failed:', e?.message || e);
                if (!isCurrentAccountOperation()) return;
                setBalanceRefreshDelayed(true);
            }
        }

        if (!isCurrentAccountOperation()) return;

        // A replay is proof of the original settlement, not a second earning
        // event. Do not duplicate wallet analytics or celebration side effects.
        if (settled?.replayed !== true && awarded > 0) {
            busEmit.diamondsEarned(awarded, `${config.title} Reward`);
        }
        if (settled?.replayed !== true && serverTotal > 0 && serverCorrect >= serverTotal) {
            busEmit.celebration('confetti');
        }

        // session-submit persists the verified score atomically with payout.
        // Client INSERT is intentionally revoked so leaderboard and wheel
        // tokens cannot be forged from devtools.

        // No client-side history write: session-start already recorded the
        // served roster into trivia_user_question_history at serve time, so
        // the 60-day non-repeat guarantee holds even for abandoned runs.

        setResultSummary({ correct: serverCorrect, total: serverTotal });
        setResultActualAwarded(awarded);
        setResultAwardError(null);
        // Preserve the server's durable evidence verbatim. In particular, do
        // not rebuild a shallow client receipt that drops transaction rows,
        // request identity, settlement reference or result hash.
        setSettlementReceipt(settled?.receipt && typeof settled.receipt === 'object'
            ? settled.receipt
            : null);
        setSettlementReplayed(settled?.replayed === true);
        if (userId) {
            clearQuizProgress({ userId, mode });
        }
        setResumeNotice(null);
        setGameState('results');
        soloJourneyTrackerRef.current.track(mode, 'settlement', {
            surface: 'strategy',
            settlement_outcome: settled?.replayed === true ? 'replayed' : 'verified',
        });
        if (capped) {
            soloJourneyTrackerRef.current.track(mode, 'cap', { surface: 'strategy', cap_state: 'applied' });
        }
        soloJourneyTrackerRef.current.track(mode, 'completion', { surface: 'strategy' });
        soloRunLifecycleRef.current = { active: false, settled: true, mode, state: 'settling' };
    }

    // Keyboard shortcuts are scoped to the focused strategy surface. A key
    // pressed in the global header, report dialog or any interactive control
    // can never answer or advance a question behind that control.
    useTriviaKeyboardControls({
        enabled: gameState === 'playing' && Boolean(currentQuestion),
        optionCount: currentQuestion?.options?.length || 0,
        canSelect: !showResult && selectedAnswer === null && !answerFailure && currentQuestionIntegrity.ok && !answerPending,
        canAdvance: showResult && Boolean(verdict),
        onSelectOption: (index) => {
            void gradeAnswer(index);
        },
        onAdvance: () => {
            void nextQuestion();
        },
    });

    useEffect(() => {
        if (gameState !== 'playing') return;
        preloadTriviaDeckAhead(questions, currentQuestionIndex);
    }, [gameState, questions, currentQuestionIndex]);

    useEffect(() => {
        if (gameState !== 'playing' || !showResult || verdict?.wasCorrect !== true) return undefined;
        if (!isTriviaAutoAdvanceEnabled()) return undefined;
        const timer = window.setTimeout(() => {
            if (typeof document !== 'undefined' && document.querySelector('[role="dialog"][aria-modal="true"]:not([data-reveal-dialog="true"])')) {
                return;
            }
            void nextQuestion();
        }, 1100);
        return () => window.clearTimeout(timer);
    }, [gameState, showResult, verdict, currentQuestionIndex]);


    if (isLoading) {
        // Was a bare 'Loading...' string on an empty page for the flagship
        // strategy modes; the shared skeleton is what every other trivia
        // entry point shows.
        return (
            <PageTransition>
                <main className="trivia-console-standalone">
                    <TriviaConsole title={config.title} eyebrow="Strategy Table" pill="Loading" titleAs="h1">
                        <TriviaSkeleton label={`Loading ${config.title}`} />
                    </TriviaConsole>
                    <TriviaKeyboardShortcutsModal />
                </main>
            </PageTransition>
        );
    }

    const timerInk = hasAuthoritativeShotClock && timerSeconds != null && timerSeconds <= 10 ? 'red' : 'cyan';
    const timerDisplay = showResult
        ? 'Locked'
        : hasAuthoritativeShotClock && timerSeconds != null
            ? timerSeconds
            : 'Untimed';
    const runExpiryLabel = runExpiresAt && Number.isFinite(Date.parse(runExpiresAt))
        ? new Date(runExpiresAt).toLocaleString()
        : null;
    const lobbyPrimaryAction = !userId
        ? { label: 'Sign In To Play', onClick: () => router.push(`/auth/login?redirect=/hub/trivia/${mode}`), disabled: vipInitializing }
        : serverRun.hasRecoverableSession
            ? { label: isPreparing ? 'Recovering Run' : 'Resume Run', onClick: resumeGame, disabled: isPreparing || !isOnline }
            : { label: isPreparing ? 'Dealing In' : entryError ? 'Retry Start' : 'Start Challenge', onClick: startGame, disabled: isPreparing || vipInitializing || !isOnline };
    const primaryAction = gameState === 'lobby'
        ? lobbyPrimaryAction
        : gameState === 'playing' && showResult
            ? {
                label: currentQuestionIndex + 1 >= questions.length ? 'See Results' : 'Next Question',
                onClick: nextQuestion,
                ink: 'green',
                borderTone: 'green',
            }
            : gameState === 'results'
                ? resultAwardError
                    ? {
                        label: 'Retry Settlement',
                        onClick: () => {
                            soloJourneyTrackerRef.current.track(mode, 'retry', { surface: 'strategy', retry_kind: 'settlement' });
                            finishGame();
                        },
                        disabled: !isOnline,
                    }
                    : { label: isPreparing ? 'Dealing In' : 'Play Again', onClick: startGame, disabled: isPreparing || vipInitializing || !isOnline }
                : undefined;

    const playingSecondaryAction = gameState === 'playing' && showResult
        ? {
            label: 'Leave And Save',
            onClick: () => router.push('/hub/trivia'),
            ink: 'red',
            borderTone: 'red',
        }
        : undefined;

    return (
        <PageTransition>
            <Head>
                <title>{config.title} - Smarter.Poker Trivia</title>
            </Head>

            <div className="smarterdesign strategy-trivia" data-strategy-mode={mode} data-game-state={gameState}>
                <UniversalHeader pageDepth={2} />

                <TriviaConsoleDialog
                    open={showOutOfDiamonds}
                    onClose={() => setShowOutOfDiamonds(false)}
                    eyebrow="Vault Access Required"
                    title="Not Enough Diamonds"
                    subtitle={`This Table Requires ${entryCost} Diamonds`}
                    pill="Balance"
                    pillInk="blue"
                    secondaryAction={{ label: 'Close', onClick: () => setShowOutOfDiamonds(false) }}
                    primaryAction={{ label: 'Get Diamonds', onClick: () => router.push('/hub/diamond-store') }}
                >
                    <p className="trivia-console-copy">
                        You Need {entryCost} Diamonds To Play. Visit The Diamond Store To Get More.
                    </p>
                    {userId ? (
                        <ul className="tc-rows">
                            <li className="tc-row">
                                <span className="tc-row__label">Your Balance</span>
                                <span className="tc-row__value tc-ink--red">{formatTriviaDisplayNumber(userDiamonds)} Diamonds</span>
                            </li>
                            <li className="tc-row">
                                <span className="tc-row__label">Entry</span>
                                <span className="tc-row__value">{entryCost} Diamonds</span>
                            </li>
                        </ul>
                    ) : null}
                    {/* A non-VIP account that has not claimed the phone
                        verification reward sees that offer here first; Skip
                        shows the VIP price (Dan, 2026-11-27). */}
                    {userId && isVip === false && !vipInitializing ? (
                        <VipUpgradePrompt
                            accountId={userId}
                            enabled={showOutOfDiamonds}
                            title="Play Unlimited With VIP"
                            copy="VIP Members Play Every Trivia Mode Free."
                        />
                    ) : null}
                </TriviaConsoleDialog>

                <main className="content">
                    <TriviaConsole
                        className="strategy-console"
                        eyebrow="Strategy Table"
                        title={config.title}
                        subtitle={config.subtitle}
                        pill={gameState === 'lobby' ? (isPreparing ? 'Dealing' : serverRun.hasRecoverableSession ? 'Resume' : 'Ready') : gameState === 'playing' ? 'Live' : 'Results'}
                        pillInk={gameState === 'playing' ? 'green' : 'blue'}
                        onPillClick={gameState === 'lobby' && serverRun.hasRecoverableSession && !isPreparing && isOnline ? resumeGame : undefined}
                        onClose={gameState === 'playing' ? () => router.push('/hub/trivia') : undefined}
                        headerAction={(
                            <TriviaHelpButton
                                ariaLabel={`${config.title} Help`}
                                eyebrow="Strategy Table"
                                title={`About ${config.title}`}
                                subtitle={config.subtitle}
                            >
                                <p>{config.description || 'Test Your Poker Strategy Across Server-Scored Scenarios With Detailed Coaching Explanations.'}</p>
                                <p>Every Run Confirms Entry Terms And VIP Eligibility Upfront And Records Verified Results To Your Stats And Study Deck.</p>
                                {gameState === 'playing' && (runExpiryLabel || entryReceipt) && (
                                    <ul className="tc-rows" aria-label="Run Contract">
                                        <li className="tc-row">
                                            <span className="tc-row__label">Entry State</span>
                                            <span className="tc-row__value">{toTitleCase(entryReceipt?.entryState || 'Confirmed')}</span>
                                        </li>
                                        {runExpiryLabel && (
                                            <li className="tc-row">
                                                <span className="tc-row__label">Session Expires</span>
                                                <span className="tc-row__value">{runExpiryLabel}</span>
                                            </li>
                                        )}
                                    </ul>
                                )}
                                {gameState === 'playing' && currentContext?.items?.length > 0 && (
                                    <ul className="tc-rows" aria-label={currentContext.heading}>
                                        {currentContext.items
                                            .filter((item) => item?.value && item.value !== 'Not Stated In This Spot')
                                            .map((item) => (
                                                <li className="tc-row" key={item.label}>
                                                    <span className="tc-row__label">{item.label}</span>
                                                    <span className={`tc-row__value${item.ink ? ` tc-ink--${item.ink}` : ''}`}>{item.value}</span>
                                                </li>
                                            ))}
                                    </ul>
                                )}
                            </TriviaHelpButton>
                        )}
                        titleAs="h1"
                        secondaryAction={playingSecondaryAction || ((gameState === 'lobby' || gameState === 'results')
                            ? { label: 'Back To Lobby', onClick: () => router.push('/hub/trivia') }
                            : undefined)}
                        primaryAction={primaryAction}
                        inlineFoot={Boolean(playingSecondaryAction)}
                    >
                    {entryError && (
                        <p className="strategy-alert tc-ink--red" role="alert">
                            {entryError}
                        </p>
                    )}
                    <TriviaNetworkBanner
                        hasPendingRetry={Boolean(
                            gameState === 'playing'
                            && !showResult
                            && answerFailure
                            && !answerFailure.requiresRefresh
                            && answerFailure.questionId === currentQuestion?.id
                        )}
                        isRetrying={answerPending}
                        onRetryNow={retryPendingStrategyAnswer}
                        onReconnect={retryPendingStrategyAnswer}
                    />
                    {!isOnline && (
                        <p className="strategy-alert tc-ink--cyan" role="status">
                            Offline. Your Current Run Identity Is Preserved. Reconnect To Continue.
                        </p>
                    )}
                    {resumeNotice && (
                        <p className="strategy-alert tc-ink--blue" role="status" aria-live="polite">
                            {resumeNotice}
                        </p>
                    )}

                    {/* LOBBY STATE: the mode's text-free scene on the glass,
                        then the live table terms as engraved rows. The
                        console's own action starts the run. */}
                    {gameState === 'lobby' && (
                        <div className="strategy-lobby">
                            <div className="strategy-lobby__art">
                                <ResponsiveModeArt art={MODE_ART[mode] || MODE_ART.mtt} priority />
                            </div>
                            <div className="strategy-lobby__brief">
                                <p className="strategy-station tc-label">{config.station}</p>
                                <p className="strategy-description">{config.description}</p>
                                {serverRun.hasRecoverableSession && (
                                    <p className="strategy-recovery tc-ink--cyan" role="status">
                                        A Previous Run Is Ready To Resume. Its Locked Answers And Entry Receipt Stay Binding.
                                    </p>
                                )}
                            {/* Questions are dealt by the server when the game
                                starts, so the only wait worth showing is the
                                session-start + charge round-trip itself. */}
                                {isPreparing && (
                                    <p className="strategy-status tc-label" role="status">{serverRun.hasRecoverableSession ? 'Recovering Run' : 'Dealing In'}</p>
                                )}
                                <ul className="tc-rows strategy-terms" aria-label={`${config.title} Table Terms`}>
                                <li className="tc-row">
                                    <span className="tc-row__label">Questions</span>
                                    <span className="tc-row__value">{QUESTIONS_PER_GAME}</span>
                                </li>
                                <li className="tc-row">
                                    <span className="tc-row__label">Decision Clock</span>
                                    <span className="tc-row__value">{mode === 'icm' ? 30 : 25} Seconds After Reading</span>
                                </li>
                                <li className="tc-row">
                                    <span className="tc-row__label">Entry</span>
                                    <span className="tc-row__value">{isVip ? 'Free With VIP' : <>{entryCost} Diamonds</>}</span>
                                </li>
                                {/* Reward copy mirrors what session-submit
                                    actually pays: the base reward needs 70%+
                                    accuracy, the bonus needs a perfect run,
                                    and the mode's daily cap bounds the total. */}
                                <li className="tc-row">
                                    <span className="tc-row__label">Reward At 70% Accuracy</span>
                                    <span className="tc-row__value tc-ink--green">{TRIVIA_MODES[mode]?.diamondReward || 5} Diamonds</span>
                                </li>
                                <li className="tc-row">
                                    <span className="tc-row__label">Perfect Score Bonus</span>
                                    <span className="tc-row__value tc-ink--green">+{TRIVIA_MODES[mode]?.perfectBonus || 10} Diamonds</span>
                                </li>
                                <li className="tc-row">
                                    <span className="tc-row__label">Daily Reward Cap</span>
                                    <span className="tc-row__value">{DAILY_DIAMOND_CAPS[mode] || 40} Diamonds</span>
                                </li>
                                {userId && (
                                    <li className="tc-row">
                                        <span className="tc-row__label">Your Balance</span>
                                        <span className="tc-row__value tc-ink--cyan">{formatTriviaDisplayNumber(userDiamonds)} Diamonds</span>
                                    </li>
                                )}
                                </ul>
                            </div>
                        </div>
                    )}

                    {/* PLAYING STATE */}
                    {gameState === 'playing' && currentQuestion && (
                        <div
                            ref={gameSurfaceRef}
                            className="game-area"
                            tabIndex={-1}
                        >
                            {/* Clean, minimal top strip: Question counter, optional live server
                                countdown (never an "Untimed" placeholder), and slim 20-step ticker. */}
                            <div className="game-top-bar">
                                {resumeNotice ? (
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
                                            {resumeNotice}
                                        </span>
                                        <button
                                            type="button"
                                            data-quiz-start-fresh="true"
                                            onClick={() => {
                                                if (userId) clearQuizProgress({ userId, mode });
                                                serverRun.discardRecovery?.();
                                                setResumeNotice(null);
                                                soloRunLifecycleRef.current = { active: false, settled: false, mode, state: 'playing' };
                                                setGameState('lobby');
                                            }}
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
                                    </div>
                                ) : null}
                                <div className="game-header">
                                    <div className="progress tc-label" role="status" aria-live="polite">
                                        Question {currentQuestionIndex + 1} Of {questions.length}
                                    </div>
                                    {hasAuthoritativeShotClock && (
                                        <div className="strategy-clock" data-warning={timerInk === 'red' ? 'true' : 'false'}>
                                            <span className={`strategy-clock__value tc-ink--${timerInk}${!showResult && timerSeconds != null && timerSeconds <= 5 && timerSeconds > 0 ? ' trivia-clock-urgent' : ''}`} aria-hidden="true">
                                                {timerDisplay}
                                            </span>
                                            <span className="sr-only" role="timer" aria-live="assertive">
                                                {showResult
                                                    ? 'Decision Locked'
                                                    : [30, 10, 5, 0].includes(timerSeconds)
                                                    ? `${timerSeconds} seconds remaining`
                                                    : ''}
                                            </span>
                                        </div>
                                    )}
                                </div>

                                <TriviaQuestionProgress
                                    total={questions.length}
                                    currentIndex={currentQuestionIndex}
                                    outcomes={questionOutcomes}
                                    streak={streak}
                                    label={`Question ${currentQuestionIndex + 1} Of ${questions.length}`}
                                />
                            </div>

                            <QuestionShow race={race} streak={streak} outcome={verdict?.wasCorrect} index={currentQuestionIndex} total={questions.length} />
                            <div className="question-content-area">
                                <h2 ref={questionHeadingRef} className="question-text" tabIndex={-1}>
                                    <TriviaCardText
                                        text={currentQuestion.question}
                                        formatText={s => formatPokerText(toTitleCase(s))}
                                        structured
                                    />
                                </h2>
                            </div>

                            {!currentQuestionIntegrity.ok && !showResult && (
                                <div className="strategy-question-fault" role="alert">
                                    <p className="strategy-alert tc-ink--red">
                                        {currentQuestionId
                                            ? 'This Question Is Missing Required Play Data And Cannot Accept An Answer. Verify It With The Server To Void It Without Affecting Your Score.'
                                            : 'This Question Is Missing Its Server Identity. Refresh The Same Run To Restore The Authoritative Question Before Continuing.'}
                                    </p>
                                    <button
                                        type="button"
                                        className="tc-word"
                                        onClick={currentQuestionId
                                            ? () => gradeAnswer(-1, { invalidQuestion: true })
                                            : resumeGame}
                                        disabled={answerPending || isPreparing || Boolean(answerFailure) || !isOnline}
                                    >
                                        {currentQuestionId ? 'Verify And Void Question' : 'Refresh Question From Server'}
                                    </button>
                                    <ReportQuestionButton
                                        key={`${serverRun.sessionId || 'no-session'}:${currentQuestion.id}`}
                                        questionId={currentQuestion.id}
                                        sessionId={serverRun.sessionId}
                                        accountId={userId}
                                        userToken={getAccessToken()}
                                    />
                                </div>
                            )}

                            {currentQuestionIntegrity.ok && (
                            <div className="bottom-actions-area" data-revealed={showResult ? 'true' : 'false'}>
                                <div className="options" data-short-choices={currentQuestion.options.every(option => option.length <= 16)}>
                                    {/* Options are rendered in the server's display
                                        order, verbatim - reshuffling them would break
                                        the display-index mapping the grader uses. The
                                        reveal highlights come from the verdict's
                                        correctDisplayIndex; before it resolves there
                                        is nothing to leak. */}
                                    {currentQuestion.options.map((option, index) => {
                                        const revealCorrectIndex = (showResult && verdict) ? verdict.correctDisplayIndex : null;
                                        const isCardHand = isCardOnlyHandOption(option);
                                        const isLocking = lockingAnswerIndex === index && !showResult;
                                        let optionClass = isCardHand ? 'option trivia-answer-option--hole-cards' : 'option';
                                        if (isLocking) {
                                            optionClass += ' trivia-option--locking';
                                        }
                                        if (revealCorrectIndex != null) {
                                            if (index === revealCorrectIndex) {
                                                optionClass += ' correct';
                                            } else if (index === selectedAnswer) {
                                                optionClass += ' incorrect';
                                            }
                                        }

                                        const letter = String.fromCharCode(65 + index);
                                        return (
                                            <button
                                                key={index}
                                                type="button"
                                                className={optionClass}
                                                onClick={() => gradeAnswer(index)}
                                                disabled={showResult || selectedAnswer !== null || answerPending || Boolean(answerFailure)}
                                                data-trivia-answer
                                                data-card-option={isCardHand ? 'true' : undefined}
                                                aria-pressed={selectedAnswer === index}
                                                aria-label={`Answer ${letter}: ${option}`}
                                            >
                                                <span className="option-letter" aria-hidden>
                                                    {letter}
                                                </span>
                                                <span className="option-text">
                                                    <TriviaCardText
                                                        text={option}
                                                        formatText={s => formatPokerText(toTitleCase(s))}
                                                        cardStyle={isCardHand ? 'hole' : 'mini'}
                                                    />
                                                </span>
                                                {revealCorrectIndex != null && index === revealCorrectIndex && (
                                                    <span className="sr-only">Correct Answer</span>
                                                )}
                                                {revealCorrectIndex != null && index === selectedAnswer && index !== revealCorrectIndex && (
                                                    <span className="sr-only">Your Answer, Incorrect</span>
                                                )}
                                            </button>
                                        );
                                    })}
                                </div>

                                {/* The 50/50 and Skip lifeline buttons that lived
                                    here are gone with the move to server grading -
                                    see the note by the serverRun declaration. */}
                            </div>
                            )}

                            {answerPending && (
                                <p className="strategy-answer-state tc-ink--blue" role="status" aria-live="polite">
                                    Locking This Answer With The Server
                                </p>
                            )}
                            {answerFailure && (
                                <div className="strategy-answer-retry" role="alert">
                                    <p className="strategy-alert tc-ink--red">{answerFailure.message}</p>
                                    <button
                                        type="button"
                                        className="tc-word"
                                        onClick={answerFailure.requiresRefresh
                                            ? resumeGame
                                            : () => gradeAnswer(answerFailure.displayIndex, {
                                                retry: true,
                                                invalidQuestion: answerFailure.invalidQuestion === true,
                                            })}
                                        disabled={answerPending || isPreparing || !isOnline}
                                    >
                                        {answerFailure.requiresRefresh
                                            ? 'Refresh Question From Server'
                                            : answerFailure.invalidQuestion
                                                ? 'Retry Same Void Check'
                                                : answerFailure.displayIndex < 0
                                                    ? 'Retry Same Timeout'
                                                    : 'Retry Same Answer'}
                                    </button>
                                </div>
                            )}

                            {/* Analysis panel — real solver metadata only.
                                Everything here is driven by the SERVER
                                verdict: the question object carries no
                                correct_index and no explanation, so the
                                reveal (badge, best line, coaching text)
                                reads correctDisplayIndex / wasCorrect /
                                explanation from session-answer. */}
                            {showResult && verdict && (() => {
                                const options = Array.isArray(currentQuestion.options) ? currentQuestion.options : [];
                                const wasVoided = verdict.voided === true || verdict.outcome === 'voided';
                                const solver = readStrategySolverMetadata(
                                    verdict.solverMetadata,
                                    verdict.correctDisplayIndex >= 0
                                        ? (options[verdict.correctDisplayIndex] || '')
                                        : '',
                                    options
                                );
                                const hasSolverData = solver.frequencyRows.length > 0 || Boolean(solver.evAnalysis);
                                const wasCorrect = verdict.wasCorrect === true;
                                const correctText = verdict.correctDisplayIndex >= 0
                                    ? (options[verdict.correctDisplayIndex] || '')
                                    : '';

                                return (
                                    <TriviaConsoleDialog
                                        open={true}
                                        isRevealDialog={true}
                                        onClose={nextQuestion}
                                        closeOnBackdrop={false}
                                        eyebrow={config.title}
                                        title={wasVoided ? 'Question Voided' : wasCorrect ? 'Correct!' : 'Incorrect'}
                                        subtitle={`Question ${currentQuestionIndex + 1} Of ${questions.length}`}
                                        pill={wasVoided ? 'Voided' : wasCorrect ? 'Correct' : 'Missed'}
                                        pillInk={wasVoided ? 'blue' : wasCorrect ? 'green' : 'red'}
                                        secondaryAction={{
                                            label: 'Leave And Save',
                                            onClick: () => router.push('/hub/trivia'),
                                            ink: 'red',
                                            borderTone: 'red',
                                        }}
                                        primaryAction={{
                                            label: currentQuestionIndex + 1 >= questions.length ? 'See Results' : 'Next Question',
                                            onClick: nextQuestion,
                                            ink: 'green',
                                            borderTone: 'green',
                                        }}
                                        inlineFoot={true}
                                    >
                                        <div className="answer-analysis trivia-reveal-modal-body" data-reveal-modal="true">
                                            {/* Result verdict */}
                                            <p
                                                className={`answer-verdict tc-ink--${wasVoided ? 'blue' : wasCorrect ? 'green' : 'red'}`}
                                                data-correct={wasVoided ? 'voided' : wasCorrect ? 'true' : 'false'}
                                                role="status"
                                            >
                                                {wasVoided ? 'Question Voided' : wasCorrect ? 'Correct' : 'Incorrect'}
                                            </p>

                                            {wasVoided ? (
                                                <div className="coaching-notes">
                                                    <p className="coaching-notes__head tc-label">Authoritative Review</p>
                                                    <p className="coaching-notes__body">
                                                        The Server Verified That This Question Is Unavailable. It Is Excluded From The Graded Total And Does Not Affect Your Score.
                                                    </p>
                                                </div>
                                            ) : hasSolverData ? (
                                                <GTOScenarioDisplay
                                                    key={`${userId}:${serverRun.sessionId}:${currentQuestion.id}`}
                                                    questionId={currentQuestion.id}
                                                    questionText={currentQuestion.question}
                                                    sessionId={serverRun.sessionId}
                                                    accountId={userId}
                                                    mode={mode}
                                                    category={currentQuestion.category}
                                                    action={solver.preferredAction || correctText}
                                                    preferredFrequency={solver.preferredFrequency}
                                                    explanation={verdict.explanation}
                                                    evAnalysis={solver.evAnalysis}
                                                    alternateLines={solver.alternateLines}
                                                    frequencyRows={solver.frequencyRows}
                                                    rangeSummary={solver.rangeSummary}
                                                    isCorrectAnswer={wasCorrect}
                                                    showDetails={true}
                                                />
                                            ) : (
                                                <div className="coaching-notes">
                                                    <p className="coaching-notes__head tc-label">Coaching Notes</p>
                                                    <ul className="tc-rows">
                                                        <li className="tc-row">
                                                            <span className="tc-row__label">Best Line</span>
                                                            <span className="tc-row__value coaching-notes__answer">
                                                                <TriviaCardText
                                                                    text={correctText}
                                                                    formatText={s => formatPokerText(toTitleCase(s))}
                                                                    cardStyle={isCardOnlyHandOption(correctText) ? 'hole' : 'mini'}
                                                                />
                                                            </span>
                                                        </li>
                                                    </ul>
                                                    {verdict.explanation && (
                                                        <p className="coaching-notes__body">
                                                            <TriviaCardText
                                                                text={verdict.explanation}
                                                                formatText={s => formatPokerText(toTitleCase(s))}
                                                                cardStyle="mini"
                                                            />
                                                        </p>
                                                    )}
                                                    {!verdict.explanation && (
                                                        <p className="coaching-notes__body tc-ink--muted">
                                                            No Solver Frequency, Range Or EV Data Was Released For This Question.
                                                        </p>
                                                    )}
                                                </div>
                                            )}
                                            {!wasVoided && verdict?.communitySplit && Number(verdict.communitySplit.totalAnswers) > 0 && (() => {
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
                                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '12px' }}>
                                                            <strong className="tc-ink--cyan">
                                                                Field: {correctPct}% Correct ({totalAnswers} Answers)
                                                            </strong>
                                                        </div>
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
                                            <div className="trivia-coaching-actions" data-train-similar-spot={!wasCorrect ? 'true' : undefined}>
                                                {!wasCorrect && (() => {
                                                    const trainingSpot = getTrainingSpotForCategory(currentQuestion.category);
                                                    return (
                                                        <>
                                                            <Link
                                                                href={trainingSpot.href}
                                                                className="tc-word tc-ink--blue trivia-coaching-btn"
                                                            >
                                                                Train Similar Spot: {trainingSpot.label}
                                                            </Link>
                                                            <Link
                                                                href="/hub/trivia/study"
                                                                className="tc-word trivia-coaching-btn"
                                                            >
                                                                Study My Misses
                                                            </Link>
                                                        </>
                                                    );
                                                })()}
                                                <ReportQuestionButton
                                                    key={currentQuestion.id}
                                                    questionId={currentQuestion.id}
                                                    sessionId={serverRun.sessionId}
                                                    accountId={userId}
                                                    userToken={getAccessToken()}
                                                    onDone={(report) => soloJourneyTrackerRef.current.track(mode, 'report', {
                                                        surface: 'strategy',
                                                        report_outcome: report?.deduped === true ? 'deduped' : 'recorded',
                                                    })}
                                                />
                                            </div>
                                        </div>
                                    </TriviaConsoleDialog>
                                );
                            })()}

                            {/* Consistent 1-tap Sound On/Off toggle during gameplay */}
                            <div className="strategy-play-actions">
                                <button
                                    type="button"
                                    className="mute-toggle tc-word"
                                    onClick={() => triviaAudio.toggleMute()}
                                    aria-label={muted ? 'Turn Sound On' : 'Turn Sound Off'}
                                    aria-pressed={muted}
                                    title={muted ? 'Turn Sound On' : 'Turn Sound Off'}
                                >
                                    {muted ? 'Sound Off' : 'Sound On'}
                                </button>
                            </div>

                            {/* The next action lives in the console foot. */}
                        </div>
                    )}

                    {/* RESULTS STATE — every number here is the server's:
                        summary from session-submit's correct/total, awarded
                        from diamondsAwarded (already cap-clamped and paid). */}
                    {gameState === 'results' && (() => {
                        const summary = resultSummary || { correct: correctCount, total: questions.length };
                        const settlementPending = summary.pending === true || Boolean(resultAwardError);
                        const awarded = resultActualAwarded;
                        const hasMissedQuestions = !settlementPending && (summary.total - summary.correct > 0);
                        const settledSessionId = !settlementPending
                            ? (settlementReceipt?.sessionId || entryReceipt?.sessionId || null)
                            : null;
                        const activeAuthUser = avatarUser || getAuthUser();
                        const strategyPlayerName = activeAuthUser?.username
                            || activeAuthUser?.display_name
                            || activeAuthUser?.user_metadata?.username
                            || activeAuthUser?.user_metadata?.full_name
                            || activeAuthUser?.email?.split('@')[0]
                            || 'Smarter.Poker Player';
                        const strategyShareGrid = questionOutcomes.slice(0, 20).map((outcome) => (
                            outcome === 'correct' ? 'C' : outcome === 'wrong' ? 'W' : 'S'
                        )).join('');
                        return (
                            <div className="results">
                                <TriviaResultSummaryCard
                                    modeTitle={config.title}
                                    correct={summary.correct}
                                    total={summary.total}
                                    diamondsAwarded={awarded ?? 0}
                                    userDiamonds={userId ? userDiamonds : null}
                                    nextEntryLabel={isVip ? 'Free With VIP' : `${entryCost} Diamonds`}
                                    settlementPending={settlementPending}
                                    verifiedLabel={settlementReplayed ? 'Synced' : 'Verified'}
                                    sessionId={settlementReceipt?.sessionId || entryReceipt?.sessionId}
                                    resultHash={settlementReceipt?.resultHash}
                                >
                                    {settledSessionId ? (
                                        <button
                                            type="button"
                                            className="tc-word tc-ink--blue"
                                            data-strategy-verified-review="true"
                                            onClick={() => setReviewDrawerOpen(true)}
                                        >
                                            Verified Explanations & Study
                                        </button>
                                    ) : null}
                                    <button
                                        type="button"
                                        className="tc-word tc-ink--cyan"
                                        data-strategy-share-card="true"
                                        onClick={() => setShareCardOpen(true)}
                                    >
                                        Share Result Card
                                    </button>
                                    <Link
                                        href="/hub/trivia/tournaments?tab=challenges&fromQuiz=1"
                                        prefetch={false}
                                        className="tc-word tc-ink--green"
                                        data-challenge-friend-cta="true"
                                    >
                                        Challenge A Friend
                                    </Link>
                                    <button
                                        type="button"
                                        className="tc-word tc-ink--cyan"
                                        data-copy-duel-challenge-link="true"
                                        onClick={() => {
                                            const origin = typeof window !== 'undefined' && window.location?.origin
                                                ? window.location.origin
                                                : 'https://smarter.poker';
                                            const duelUrl = `${origin}/hub/trivia/tournaments?tab=challenges`;
                                            if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
                                                void navigator.share({
                                                    title: 'Smarter.Poker 1v1 Trivia Challenge',
                                                    text: `I Scored ${summary.correct}/${summary.total} In ${config.title}. Challenge Me In 1v1 Poker Trivia:`,
                                                    url: duelUrl,
                                                }).catch(() => {});
                                                return;
                                            }
                                            if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                                                void navigator.clipboard.writeText(duelUrl).catch(() => {});
                                            }
                                        }}
                                    >
                                        Copy Challenge Link
                                    </button>
                                    {hasMissedQuestions ? (
                                        <Link
                                            href="/hub/trivia/study?filter=due"
                                            className="tc-word tc-ink--blue"
                                            data-strategy-study-misses="true"
                                            data-drill-todays-misses="true"
                                        >
                                            Drill Today's Misses
                                        </Link>
                                    ) : null}
                                </TriviaResultSummaryCard>

                                {settledSessionId ? (
                                    <PostSettlementReviewDrawer
                                        open={reviewDrawerOpen}
                                        onClose={() => setReviewDrawerOpen(false)}
                                        sessionId={settledSessionId}
                                        title={`${config.title} Question Review`}
                                    />
                                ) : null}

                                <ShareResultCardModal
                                    open={shareCardOpen}
                                    onClose={() => setShareCardOpen(false)}
                                    mode={mode}
                                    score={summary.correct}
                                    total={summary.total}
                                    diamonds={awarded ?? 0}
                                    player={strategyPlayerName}
                                    grid={strategyShareGrid}
                                    sessionId={settledSessionId}
                                />

                                {resultCapped && (
                                    <p className="results-note tc-ink--cyan">
                                        Daily Reward Cap Reached For {config.title}. Play For The Score, Come Back Tomorrow For More Diamonds.
                                    </p>
                                )}

                                {balanceRefreshDelayed && !settlementPending && (
                                    <p className="results-note tc-ink--cyan" role="status">
                                        Settlement Is Confirmed, But The Wallet Balance Refresh Is Delayed. Your Verified Score And Reward Are Saved.
                                    </p>
                                )}

                                {resultAwardError && (
                                    <p className="strategy-alert tc-ink--red" role="alert">
                                        Your Run Settlement Is Still Pending ({toTitleCase(String(resultAwardError).replace(/_/g, ' '))}). Retry The Same Run; Do Not Start A New Entry.
                                        {/* finishGame reopened finishedRef on failure and
                                            the console action retries the same run. */}
                                    </p>
                                )}
                            </div>
                        );
                    })()}
                    </TriviaConsole>
                    <TriviaKeyboardShortcutsModal />
                </main>
            </div>
        </PageTransition>
    );
}
