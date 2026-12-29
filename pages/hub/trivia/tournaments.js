// Page-scoped world CSS (site-wide payload budget): only this page renders tournament markup.
import '../../../src/styles/worlds/trivia-console-tournaments.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/router';
import SEOHead from '../../../src/components/seo/SEOHead';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import { HubPageSummarySchema } from '../../../src/components/seo/HubPageSummary';
import PageTransition from '../../../src/components/transitions/PageTransition';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import TriviaErrorBoundary from '../../../src/components/trivia/TriviaErrorBoundary';
import TriviaHelpButton from '../../../src/components/trivia/TriviaHelpButton';
import TriviaNetworkBanner from '../../../src/components/trivia/TriviaNetworkBanner';
import TriviaConsole from '../../../src/components/trivia/console/TriviaConsole';
import TriviaConsoleDialog from '../../../src/components/trivia/console/TriviaConsoleDialog';
import ResponsiveModeArt from '../../../src/components/trivia/console/ResponsiveModeArt';
import { TriviaGlassAction } from '../../../src/components/trivia/console/TriviaConsole';
import useTriviaRealtimeSync, { computeJitteredPollDelay } from '../../../src/hooks/useTriviaRealtimeSync';
import {
    NIGHTLY_ANSWER_RETRY_DELAYS_MS,
    NIGHTLY_LIVE_RELOAD_MIN_INTERVAL_MS,
    createReloadGate,
} from '../../../src/lib/trivia/requestBudget.mjs';
import useTriviaKeyboardControls from '../../../src/hooks/useTriviaKeyboardControls';
import NightlyReminderButton from '../../../src/components/trivia/NightlyReminderButton';
import RoundOpenLiveToast from '../../../src/components/trivia/tournaments/RoundOpenLiveToast';
import NightlyEnteredAlertPrompt from '../../../src/components/trivia/tournaments/NightlyEnteredAlertPrompt';
import NightlyKnockedOutNextSteps, { NightlyPvpShortcut } from '../../../src/components/trivia/tournaments/NightlyKnockedOutNextSteps';
import NightlySpectatorBanner from '../../../src/components/trivia/NightlySpectatorBanner';
import ClubTriviaNightsPanel from '../../../src/components/trivia/ClubTriviaNightsPanel';
import { TournamentCommandDeck, useTournamentFrameInsets } from '../../../src/components/trivia/tournaments/TournamentLiveDeck';
import TournamentEventSwitcher from '../../../src/components/trivia/tournaments/TournamentEventSwitcher';
import { eventClockLabel, eventEyebrow, isNightlySlot } from '../../../src/components/trivia/tournaments/eventSlots.mjs';
import { RoundStartSplash, TournamentDeskSkeleton } from '../../../src/components/trivia/tournaments/TournamentLiveMoments';
const RoundRecapPanel = dynamic(
    () => import('../../../src/components/trivia/tournaments/TournamentLiveDeck').then((mod) => mod.RoundRecapPanel),
    { ssr: false },
);
const TournamentCelebration = dynamic(
    () => import('../../../src/components/trivia/tournaments/TournamentLiveMoments').then((mod) => mod.TournamentCelebration),
    { ssr: false },
);
const TournamentBracketTree = dynamic(
    () => import('../../../src/components/trivia/tournaments/TournamentBracketTree'),
    { ssr: false },
);
const TournamentHighlightsCard = dynamic(
    () => import('../../../src/components/trivia/tournaments/TournamentHighlightsCard'),
    { ssr: false },
);
const MonthlyChampionshipPanel = dynamic(
    () => import('../../../src/components/trivia/MonthlyChampionshipPanel'),
    { ssr: false },
);
const FriendChallengePanel = dynamic(
    () => import('../../../src/components/trivia/FriendChallengePanel'),
    { ssr: false },
);
const ShareResultCardModal = dynamic(
    () => import('../../../src/components/trivia/ShareResultCardModal'),
    { ssr: false },
);
const PostSettlementReviewDrawer = dynamic(
    () => import('../../../src/components/trivia/PostSettlementReviewDrawer'),
    { ssr: false },
);
const TriviaKeyboardShortcutsModal = dynamic(
    () => import('../../../src/components/trivia/TriviaKeyboardShortcutsModal'),
    { ssr: false },
);
const WatchFinalSpectatorPanel = dynamic(
    () => import('../../../src/components/trivia/WatchFinalSpectatorPanel'),
    { ssr: false },
);
import { TRIVIA_INTRO_ART_TOURNAMENTS } from '../../../src/config/triviaIntroArt.mjs';
import { useAvatar } from '../../../src/contexts/AvatarContext';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import { authedFetch } from '../../../src/lib/authUtils';
import { createCompetitiveJourneyTracker } from '../../../src/lib/trivia/competitiveJourneyAnalytics.mjs';
import { captureTriviaReferral } from '../../../src/lib/trivia/referralAttribution.mjs';
import NightlyAttendanceStreak from '../../../src/components/trivia/tournaments/NightlyAttendanceStreak';
import NightlyLateArrivalCard from '../../../src/components/trivia/tournaments/NightlyLateArrivalCard';
import { nightlyDisplayName } from '../../../src/lib/trivia/nightlyDisplayName.mjs';
import { buildClockAnchor, chooseClockAnchor, conservativeNowMs, displayNowMs, monotonicNow } from '../../../src/lib/trivia/nightlyClock.mjs';
import { buildPvpCategoryBreakdown } from '../../../src/components/trivia/pvp/pvpModel.mjs';
import { dramaticRevealCorrect, dramaticRevealWrong, finalAnswerLock, playFinalTableSting, questionSpotlightDeal } from '../../../src/lib/trivia/triviaAudio';
import { triggerTriviaHaptic } from '../../../src/lib/trivia/triviaHaptics';
import { triviaTournamentPageReleaseResult } from '../../../src/lib/trivia/tournamentReleaseControl.mjs';
import { isTriviaPvpReleased } from '../../../src/lib/trivia/pvpReleaseControl.mjs';
import {
    TournamentBracketViewport,
    TournamentEventLedger,
    TournamentFieldList,
    TournamentHistory,
    TournamentMyRun,
    TournamentQuestionStage,
    TournamentReceipt,
    TournamentResults,
    TournamentStateBanner,
    TournamentTabs,
} from '../../../src/components/trivia/tournaments/TournamentSections';
import {
    buildPostRoundRecap,
    chooseTournamentInstance,
    createTournamentActionLease,
    createTournamentRequestAuthority,
    deriveOpponentProgressPulse,
    findMyBracketFocus,
    firstOpenQuestion,
    mergeOpenedQuestion,
    msUntilRoundOpens,
    nextLockedPosition,
    resolveTournamentTabParam,
    shouldAutoOpenRound,
    pendingAfterTournamentContextSupersession,
    isTournamentActionCurrent,
    knockedOutNextSteps,
    nightlyPvpShortcutVisible,
    formatCountdown,
    secondsUntil,
    tournamentConnectedPollDelay,
    tournamentEntryDialogAction,
    tournamentErrorMessage,
    tournamentPollDelay,
    tournamentViewState,
} from '../../../src/components/trivia/tournaments/tournamentModel.mjs';

const PAGE_PATH = '/hub/trivia/tournaments';
const BRACKET_PAGE_SIZE = 64;
const FIELD_PAGE_SIZE = 50;
const RESULTS_PAGE_SIZE = 50;
const HISTORY_PAGE_SIZE = 20;
const EVENT_REQUEST_LANES = Object.freeze(['core', 'bracket', 'spectator', 'field', 'results', 'receipt', 'action']);

export function getServerSideProps({ res } = {}) {
    const result = triviaTournamentPageReleaseResult(process.env, res);
    // The Nightly result invites a finished entrant into 1v1 only while PvP is released.
    if (result?.props) result.props = { ...result.props, pvpEnabled: isTriviaPvpReleased(process.env) };
    return result;
}

class TournamentApiError extends Error {
    constructor(code, status, body = {}) {
        super(tournamentErrorMessage(code));
        this.name = 'TournamentApiError';
        this.code = code;
        this.status = status;
        this.body = body;
    }
}

function nightlyUrl(action, params = {}) {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
    }
    const query = search.toString();
    return `/api/trivia/nightly/${action}${query ? `?${query}` : ''}`;
}

async function nightlyRequest(action, { method = 'GET', params, body, signal } = {}) {
    const startedAt = monotonicNow();
    const response = await authedFetch(nightlyUrl(action, params), {
        method,
        signal,
        ...(body ? { body: JSON.stringify(body) } : {}),
    });
    let payload = {};
    try {
        payload = await response.json();
    } catch {
        payload = {};
    }
    if (!response.ok || payload?.success !== true) {
        const code = response.status === 429 ? 'rate_limited' : payload?.error || 'internal_error';
        throw new TournamentApiError(code, response.status, payload);
    }
    // Round-trip timing for the server-anchored clock (never sent anywhere).
    Object.defineProperty(payload, '__timing', { value: { startedAt, receivedAt: monotonicNow() }, enumerable: false });
    return payload;
}

function createUuid() {
    const webCrypto = typeof crypto !== 'undefined' ? crypto : null;
    if (typeof webCrypto?.randomUUID === 'function') return webCrypto.randomUUID();
    if (typeof webCrypto?.getRandomValues !== 'function') throw new Error('secure_random_unavailable');
    const bytes = new Uint8Array(16);
    webCrypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function entryNonce(tournamentId) {
    const key = `trivia-nightly-entry:${tournamentId}`;
    try {
        const existing = sessionStorage.getItem(key);
        if (existing) return existing;
        const nonce = createUuid();
        sessionStorage.setItem(key, nonce);
        return nonce;
    } catch {
        return createUuid();
    }
}

function displayError(error) {
    if (error?.name === 'AbortError') return '';
    if (error instanceof TournamentApiError) return error.message;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return tournamentErrorMessage('offline');
    return tournamentErrorMessage('internal_error');
}

function calendarStamp(value) {
    const date = new Date(value || '');
    if (Number.isNaN(date.getTime())) return '';
    return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function isMatineeTournament(tournament) {
    if (!tournament) return false;
    return tournament.localStartTime === '13:00'
        || String(tournament.scheduleKey || '').startsWith('matinee:')
        || !isNightlySlot(tournament);
}

function downloadCalendarReminder(tournament) {
    const startsAt = calendarStamp(tournament?.startsAt);
    if (!startsAt || typeof document === 'undefined') return;
    const plannedEndAt = calendarStamp(tournament?.plannedEndAt);
    const isMatinee = isMatineeTournament(tournament);
    const slotSlug = isMatinee ? 'matinee' : 'nightly';
    const clockLabel = eventClockLabel(tournament);
    const slotLabel = isMatinee ? 'Trivia Matinee Tournament' : 'Nightly Trivia Tournament';
    const title = nightlyDisplayName(tournament?.name, `Smarter.Poker ${slotLabel}`).replace(/[\r\n,;]/g, ' ');
    const lines = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Smarter.Poker//Nightly Trivia//EN',
        'CALSCALE:GREGORIAN',
        'BEGIN:VEVENT',
        `UID:${tournament.tournamentId}@smarter.poker`,
        `DTSTAMP:${calendarStamp(new Date().toISOString())}`,
        `DTSTART:${startsAt}`,
        ...(plannedEndAt ? [`DTEND:${plannedEndAt}`] : []),
        `SUMMARY:${title}`,
        `DESCRIPTION:${slotLabel} At ${clockLabel}. Open Smarter.Poker To Enter Or Resume Your Run.`,
        `URL:https://smarter.poker${PAGE_PATH}?tournamentId=${encodeURIComponent(tournament.tournamentId)}`,
        'BEGIN:VALARM',
        'TRIGGER:-PT3M',
        'ACTION:DISPLAY',
        `DESCRIPTION:${slotLabel} Starts In 3 Minutes At ${clockLabel}.`,
        'END:VALARM',
        'END:VEVENT',
        'END:VCALENDAR',
    ];
    const blob = new Blob([`${lines.join('\r\n')}\r\n`], { type: 'text/calendar;charset=utf-8' });
    const href = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = href;
    link.download = `smarter-poker-${slotSlug}-trivia-${tournament.localDate || 'event'}.ics`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(href);
}

export default function TournamentsPage({ pvpEnabled = false }) {
    useTrainingBus('trivia-tournaments');
    const { user, loading: authLoading } = useAvatar();
    const accountKey = authLoading ? 'auth-loading' : user?.id ? `account:${user.id}` : 'signed-out';

    // Account-owned tournament state lives below this keyed boundary. Logging
    // out or changing accounts destroys the complete prior instance (including
    // its request effects and refs) before a new account can render.
    return <TournamentPageExperience key={accountKey} user={user} authLoading={authLoading} pvpEnabled={pvpEnabled} />;
}

function TournamentPageExperience({ user, authLoading, pvpEnabled = false }) {
    const router = useRouter();
    const signedIn = Boolean(user?.id);

    const [pageState, setPageState] = useState('loading');
    const [pageError, setPageError] = useState('');
    const [online, setOnline] = useState(true);
    const [tournamentId, setTournamentId] = useState(null);
    const [tournament, setTournament] = useState(null);
    const [scheduleInstances, setScheduleInstances] = useState([]);
    const [summary, setSummary] = useState(null);
    const [myRun, setMyRun] = useState(null);
    const [currentMatch, setCurrentMatch] = useState(null);
    const [receipt, setReceipt] = useState(null);
    const [bracket, setBracket] = useState(null);
    const [spectatorMatchups, setSpectatorMatchups] = useState([]);
    const [field, setField] = useState(null);
    const [results, setResults] = useState(null);
    const [history, setHistory] = useState(null);
    const [activeTab, setActiveTab] = useState('run');
    const [detailsOpen, setDetailsOpen] = useState(false);
    const pageRootRef = useRef(null);
    useTournamentFrameInsets(pageRootRef);
    const [answerFeedback, setAnswerFeedback] = useState(null);
    const [recapDialogKey, setRecapDialogKey] = useState('');
    const [celebrationKey, setCelebrationKey] = useState('');
    const [bracketRound, setBracketRound] = useState(1);
    const [bracketQuery, setBracketQuery] = useState('');
    const [fieldQuery, setFieldQuery] = useState('');
    const [loading, setLoading] = useState({ core: false, bracket: true, field: true, results: true, receipt: true, history: true });
    const [errors, setErrors] = useState({ core: '', bracket: '', field: '', results: '', receipt: '', history: '' });
    const [pending, setPending] = useState('');
    const [dialogError, setDialogError] = useState(null);
    const [session, setSession] = useState(null);
    const [activeQuestion, setActiveQuestion] = useState(null);
    const [selectedAnswer, setSelectedAnswer] = useState(null);
    const [answerSyncing, setAnswerSyncing] = useState(false);
    const [playError, setPlayError] = useState('');
    const [walkthroughDismissed, setWalkthroughDismissed] = useState(true);
    const [clockAnchor, setClockAnchor] = useState(null);
    const [nowMs, setNowMs] = useState(0);
    // Never ahead of the server: the automatic time-out skip waits for this clock.
    const [timeoutNowMs, setTimeoutNowMs] = useState(0);
    const [shareCardOpen, setShareCardOpen] = useState(false);
    const [reviewSessionId, setReviewSessionId] = useState('');
    const [viewingHistoricalId, setViewingHistoricalId] = useState(null);
    const [bracketFocusToken, setBracketFocusToken] = useState(0);
    const [eliminationLeak, setEliminationLeak] = useState(null);
    const [pvpRivalries, setPvpRivalries] = useState([]);
    const [queuedOfflineAnswer, setQueuedOfflineAnswer] = useState(null);

    const pendingOfflineAnswerRef = useRef(null);
    const bracketTouchedRef = useRef(false);
    const pendingBracketOffsetRef = useRef(0);
    const fieldRequestedForIdRef = useRef(null);
    const resultsSettledReloadedForIdRef = useRef(null);
    const desktopDefaultAppliedRef = useRef(false);
    const autoResumeRef = useRef(new Set());
    const authWarmupRef = useRef(new Set());
    const timeoutSentRef = useRef(null);
    const answerNonceRef = useRef(new Map());
    const tournamentIdRef = useRef(null);
    const skipNextCoreLoadRef = useRef(null);
    const requestAuthorityRef = useRef(null);
    const journeyTrackerRef = useRef(null);
    if (!requestAuthorityRef.current) {
        requestAuthorityRef.current = createTournamentRequestAuthority();
    }
    if (!journeyTrackerRef.current) {
        journeyTrackerRef.current = createCompetitiveJourneyTracker();
    }

    useEffect(() => {
        const now = Date.now();
        setNowMs(now);
        setTimeoutNowMs(now);
        return () => requestAuthorityRef.current.invalidateAll();
    }, []);

    // Show-up tracking: allow-listed engagement events only (no ids, no answers).
    const trackEngagement = useCallback((action, extra = {}) => {
        journeyTrackerRef.current?.track('nightly_tournament', 'engagement', {
            source: 'nightly_tournament',
            action,
            ...extra,
        });
    }, []);
    const engagementTabSeenRef = useRef(false);
    useEffect(() => {
        // The first value is the default tab, not a choice the player made.
        if (!engagementTabSeenRef.current) { engagementTabSeenRef.current = true; return; }
        trackEngagement('view_tab', { tab: activeTab });
    }, [activeTab, trackEngagement]);
    useEffect(() => {
        if (detailsOpen) trackEngagement('open_event_details');
    }, [detailsOpen, trackEngagement]);
    useEffect(() => {
        if (typeof document === 'undefined') return undefined;
        const actions = { enter: 'deck_enter', play: 'deck_play', 'sign-in': 'deck_sign_in' };
        const onDeckTap = (event) => {
            const kind = event.target?.closest?.('[data-deck-cta]')?.getAttribute('data-deck-cta');
            if (kind && actions[kind]) trackEngagement(actions[kind]);
        };
        document.addEventListener('click', onDeckTap, true);
        return () => document.removeEventListener('click', onDeckTap, true);
    }, [trackEngagement]);

    // Single authoritative URL-tab resolver: explicit deep-link query params
    // (?tab=club-nights, ?clubCode=..., ?challenge=...) ALWAYS take precedence
    // over the desktop min-width: 900px 'bracket' default.
    useEffect(() => {
        if (!router.isReady) return;
        const tabParam = typeof router.query?.tab === 'string' ? router.query.tab.trim().toLowerCase() : '';
        const clubCodeParam = String(router.query?.clubCode || router.query?.clubId || '').trim();
        const challengeParam = typeof router.query?.challenge === 'string' ? router.query.challenge.trim() : '';
        if (tabParam === 'club-nights' || clubCodeParam) { desktopDefaultAppliedRef.current = true; setActiveTab('club-nights'); return; }
        if (challengeParam) { desktopDefaultAppliedRef.current = true; setActiveTab('challenges'); return; }
        const resolvedTab = resolveTournamentTabParam(tabParam);
        if (resolvedTab) { desktopDefaultAppliedRef.current = true; setActiveTab(resolvedTab); return; }
        if (!desktopDefaultAppliedRef.current && typeof window !== 'undefined' && window.matchMedia('(min-width: 900px)').matches) {
            desktopDefaultAppliedRef.current = true;
            setActiveTab('bracket');
        }
    }, [router.isReady, router.query?.challenge, router.query?.clubCode, router.query?.clubId, router.query?.tab]);

    useEffect(() => {
        if (!router.isReady) return;
        const rawRound = typeof router.query?.round === 'string' ? Number.parseInt(router.query.round, 10) : NaN;
        if (Number.isInteger(rawRound) && rawRound >= 1 && rawRound <= 9) {
            bracketTouchedRef.current = true;
            setBracketRound(rawRound);
            if (!router.query?.tab && !router.query?.clubCode && !router.query?.clubId && !router.query?.challenge) {
                desktopDefaultAppliedRef.current = true;
                setActiveTab('bracket');
            }
        }
    }, [router.isReady, router.query?.challenge, router.query?.clubCode, router.query?.clubId, router.query?.round, router.query?.tab]);

    useEffect(() => {
        journeyTrackerRef.current.track('nightly_tournament', 'impression', {
            source: 'nightly_tournament',
            state: authLoading ? 'auth_loading' : signedIn ? pageState : 'signed_out',
        });
    }, [authLoading, pageState, signedIn]);

    useEffect(() => {
        if (!myRun?.entered || !receipt?.entry?.reference || !receipt?.entry?.journalId) return;
        journeyTrackerRef.current.track('nightly_tournament', 'commitment', {
            source: 'nightly_tournament',
            action: 'enter',
            state: 'ready',
        });
    }, [myRun?.entered, receipt?.entry?.journalId, receipt?.entry?.reference]);

    useEffect(() => {
        const settlementState = String(receipt?.settlement?.state || '').toLowerCase();
        if (!['settled', 'refunded', 'voided'].includes(settlementState)
            || !receipt?.settlement?.settlementId
            || !receipt?.settlement?.idempotencyKey) return;

        let settlementKind = null;
        if (settlementState === 'voided') settlementKind = 'void';
        else if (receipt?.refund) {
            if (!receipt.refund.reference) return;
            settlementKind = 'refund';
        } else if (Number(receipt?.payout?.amount) > 0) {
            if (!receipt.payout.reference) return;
            settlementKind = 'payout';
        } else if (settlementState === 'settled') settlementKind = 'zero_payout';
        if (!settlementKind) return;

        journeyTrackerRef.current.track('nightly_tournament', 'verified_settlement_receipt', {
            source: 'nightly_tournament',
            state: 'verified',
            settlement_kind: settlementKind,
        });
    }, [receipt]);

    const setLaneLoading = useCallback((lane, value) => {
        setLoading(current => ({ ...current, [lane]: value }));
    }, []);
    const setLaneError = useCallback((lane, value) => {
        setErrors(current => ({ ...current, [lane]: value }));
    }, []);
    const anchorClock = useCallback(payload => {
        if (!payload?.serverTime) return;
        const timing = payload.__timing || { startedAt: null, receivedAt: monotonicNow() };
        const next = buildClockAnchor({ serverTime: payload.serverTime, ...timing });
        if (!next) return;
        setClockAnchor(current => {
            const chosen = chooseClockAnchor(current, next);
            setNowMs(displayNowMs(chosen));
            setTimeoutNowMs(conservativeNowMs(chosen));
            return chosen;
        });
    }, []);

    const resetTournamentContext = useCallback(() => {
        requestAuthorityRef.current.invalidate(EVENT_REQUEST_LANES);
        setPending('');
        setTournament(null);
        setSummary(null);
        setMyRun(null);
        setCurrentMatch(null);
        setReceipt(null);
        setBracket(null);
        setSpectatorMatchups([]);
        setField(null);
        setResults(null);
        setSession(null);
        setActiveQuestion(null);
        setSelectedAnswer(null);
        setPlayError('');
        setDialogError(null);
        setShareCardOpen(false);
        setReviewSessionId('');
        setBracketRound(1);
        setBracketQuery('');
        setFieldQuery('');
        setLoading(current => ({
            ...current,
            core: false,
            bracket: true,
            field: true,
            results: true,
            receipt: true,
        }));
        setErrors(current => ({
            ...current,
            core: '',
            bracket: '',
            field: '',
            results: '',
            receipt: '',
        }));
        bracketTouchedRef.current = false;
        pendingBracketOffsetRef.current = 0;
        fieldRequestedForIdRef.current = null;
        resultsSettledReloadedForIdRef.current = null;
        autoResumeRef.current.clear();
        timeoutSentRef.current = null;
        answerNonceRef.current.clear();
        pendingOfflineAnswerRef.current = null;
        setQueuedOfflineAnswer(null);
    }, []);

    const beginTournamentAction = useCallback(() => (
        createTournamentActionLease(requestAuthorityRef.current, tournamentIdRef.current)
    ), []);

    const canAdoptTournamentAction = useCallback(actionLease => (
        isTournamentActionCurrent(
            requestAuthorityRef.current,
            actionLease,
            tournamentIdRef.current,
        )
    ), []);

    const beginTournamentContext = useCallback((nextTournamentId, { skipCoreLoad = false } = {}) => {
        const nextId = nextTournamentId || null;
        const changed = tournamentIdRef.current !== nextId;
        if (changed) resetTournamentContext();
        tournamentIdRef.current = nextId;
        skipNextCoreLoadRef.current = changed && skipCoreLoad ? nextId : null;
        setTournamentId(nextId);
        return changed;
    }, [resetTournamentContext]);

    useEffect(() => {
        const tick = window.setInterval(() => {
            setNowMs(displayNowMs(clockAnchor));
            setTimeoutNowMs(conservativeNowMs(clockAnchor));
        }, 1000);
        return () => window.clearInterval(tick);
    }, [clockAnchor]);

    useEffect(() => {
        setOnline(navigator.onLine);
        const handleOnline = () => setOnline(true);
        const handleOffline = () => setOnline(false);
        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);
        return () => {
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
        };
    }, []);

    const requestedEventId = typeof router.query?.event === 'string'
        ? router.query.event
        : (typeof router.query?.tournamentId === 'string' ? router.query.tournamentId : null);
    const requestedEventIdRef = useRef(requestedEventId);
    requestedEventIdRef.current = requestedEventId;

    const loadSchedule = useCallback(async (signal, requestLease) => {
        const payload = await nightlyRequest('schedule', { params: { days: 8 }, signal });
        if (!requestAuthorityRef.current.isCurrent(requestLease)) return null;
        anchorClock(payload);
        const selected = chooseTournamentInstance(payload.instances, requestedEventIdRef.current);
        setViewingHistoricalId(null);
        beginTournamentContext(selected?.tournamentId || null);
        setScheduleInstances(Array.isArray(payload.instances) ? payload.instances : []);
        setTournament(selected);
        if (!selected) setPageState('ready');
        return selected;
    }, [anchorClock, beginTournamentContext]);

    const switchToScheduledEvent = useCallback((eventId) => {
        if (!eventId) return false;
        const cached = scheduleInstances.find(item => item?.tournamentId === eventId) || null;
        const nextQuery = { ...router.query, tournamentId: eventId };
        delete nextQuery.event;
        if (cached) {
            setViewingHistoricalId(null);
            beginTournamentContext(cached.tournamentId);
            setTournament(cached);
        }
        void router.replace({ pathname: router.pathname, query: nextQuery }, undefined, { shallow: true });
        return Boolean(cached);
    }, [beginTournamentContext, router, scheduleInstances]);

    const loadCore = useCallback(async (id, { signal, quiet = false } = {}) => {
        if (!id || !online) return;
        const requestLease = requestAuthorityRef.current.begin('core');
        if (!quiet) setLaneLoading('core', true);
        setLaneError('core', '');
        try {
            const summaryPromise = nightlyRequest('summary', { params: { tournamentId: id }, signal });
            const runPromise = signedIn
                ? nightlyRequest('my-run', { params: { tournamentId: id }, signal }).catch(error => ({ _error: error }))
                : Promise.resolve(null);
            const [summaryPayload, runPayload] = await Promise.all([summaryPromise, runPromise]);
            if (tournamentIdRef.current !== id || !requestAuthorityRef.current.isCurrent(requestLease)) return;
            anchorClock(summaryPayload);
            setSummary(summaryPayload);
            setTournament(summaryPayload.tournament);
            const currentRound = Number(summaryPayload.currentRound || 1);
            if (!bracketTouchedRef.current && currentRound > 0) setBracketRound(currentRound);
            if (runPayload?._error) {
                setLaneError('core', displayError(runPayload._error));
                setMyRun(null);
                setCurrentMatch(null);
            } else if (runPayload) {
                anchorClock(runPayload);
                setMyRun(runPayload);
                if (runPayload.current?.matchupId) {
                    try {
                        const matchup = await nightlyRequest('match', { params: { tournamentId: id, matchupId: runPayload.current.matchupId }, signal });
                        if (tournamentIdRef.current !== id || !requestAuthorityRef.current.isCurrent(requestLease)) return;
                        setCurrentMatch(matchup);
                    } catch (error) {
                        if (error?.name !== 'AbortError'
                            && tournamentIdRef.current === id
                            && requestAuthorityRef.current.isCurrent(requestLease)) {
                            setLaneError('core', displayError(error));
                        }
                    }
                } else {
                    setCurrentMatch(null);
                }
            } else {
                setMyRun(null);
                setCurrentMatch(null);
            }
            setPageState('ready');
        } catch (error) {
            if (error?.name === 'AbortError'
                || tournamentIdRef.current !== id
                || !requestAuthorityRef.current.isCurrent(requestLease)) return;
            const message = displayError(error);
            if (quiet) setLaneError('core', message);
            else {
                setPageError(message);
                setPageState('error');
            }
        } finally {
            if (tournamentIdRef.current === id
                && requestAuthorityRef.current.isCurrent(requestLease)) {
                setLaneLoading('core', false);
            }
        }
    }, [anchorClock, online, setLaneError, setLaneLoading, signedIn]);

    const loadBracket = useCallback(async (offset = 0, signal, roundOverride = null) => {
        if (!tournamentId || !online) return null;
        const id = tournamentId;
        const targetRound = Number.isInteger(roundOverride) && roundOverride > 0 ? roundOverride : bracketRound;
        const requestLease = requestAuthorityRef.current.begin('bracket');
        setLaneLoading('bracket', true);
        setLaneError('bracket', '');
        try {
            const payload = await nightlyRequest('bracket', { params: { tournamentId: id, round: targetRound, offset, limit: BRACKET_PAGE_SIZE }, signal });
            if (tournamentIdRef.current !== id || !requestAuthorityRef.current.isCurrent(requestLease)) return null;
            setBracket(payload);
            return payload;
        } catch (error) {
            if (error?.name !== 'AbortError'
                && tournamentIdRef.current === id
                && requestAuthorityRef.current.isCurrent(requestLease)) {
                setLaneError('bracket', displayError(error));
            }
            return null;
        } finally {
            if (tournamentIdRef.current === id && requestAuthorityRef.current.isCurrent(requestLease)) {
                setLaneLoading('bracket', false);
            }
        }
    }, [bracketRound, online, setLaneError, setLaneLoading, tournamentId]);

    const loadSpectatorMatchups = useCallback(async (signal) => {
        if (!tournamentId || !online) return;
        const state = tournament?.state;
        if (!['held', 'live', 'settling', 'settled'].includes(state)) {
            setSpectatorMatchups([]);
            return;
        }
        const totalRounds = Number(summary?.field?.rounds || tournament?.format?.rounds || 0);
        const currentRound = Number(summary?.currentRound || tournament?.currentRound || 1);
        const semiRound = totalRounds >= 2 ? totalRounds - 1 : 1;
        const finalRound = totalRounds >= 1 ? totalRounds : currentRound;
        const targetRounds = state === 'settled' || (totalRounds >= 2 && currentRound >= semiRound)
            ? Array.from(new Set([finalRound, semiRound].filter((r) => Number.isInteger(r) && r >= 1)))
            : [Math.max(1, currentRound)];

        const id = tournamentId;
        const requestLease = requestAuthorityRef.current.begin('spectator');
        try {
            const responses = await Promise.all(
                targetRounds.map((round) => nightlyRequest('bracket', {
                    params: { tournamentId: id, round, offset: 0, limit: 4 },
                    signal,
                }).catch(() => null)),
            );
            if (tournamentIdRef.current !== id || !requestAuthorityRef.current.isCurrent(requestLease)) return;
            const merged = [];
            const seenIds = new Set();
            for (const payload of responses) {
                for (const item of payload?.items || []) {
                    if (!item || (item.matchupId && seenIds.has(item.matchupId))) continue;
                    if (item.matchupId) seenIds.add(item.matchupId);
                    merged.push(item);
                }
            }
            setSpectatorMatchups(merged);
        } catch (error) {
            if (error?.name === 'AbortError') return;
        }
    }, [online, summary?.currentRound, summary?.field?.rounds, tournament?.currentRound, tournament?.format?.rounds, tournament?.state, tournamentId]);

    const loadField = useCallback(async (offset = 0, signal, overrides = null) => {
        if (!tournamentId || !online) return;
        const id = tournamentId;
        const effectiveQuery = typeof overrides?.query === 'string' ? overrides.query.trim() : fieldQuery.trim();
        const requestLease = requestAuthorityRef.current.begin('field');
        fieldRequestedForIdRef.current = id;
        if (!overrides?.quiet) setLaneLoading('field', true);
        setLaneError('field', '');
        try {
            const payload = await nightlyRequest('field', { params: { tournamentId: id, offset, limit: FIELD_PAGE_SIZE, q: effectiveQuery }, signal });
            if (tournamentIdRef.current !== id || !requestAuthorityRef.current.isCurrent(requestLease)) return;
            setField(payload);
        } catch (error) {
            if (error?.name !== 'AbortError'
                && tournamentIdRef.current === id
                && requestAuthorityRef.current.isCurrent(requestLease)) {
                setLaneError('field', displayError(error));
            }
        } finally {
            if (tournamentIdRef.current === id && requestAuthorityRef.current.isCurrent(requestLease)) {
                setLaneLoading('field', false);
            }
        }
    }, [fieldQuery, online, setLaneError, setLaneLoading, tournamentId]);

    const loadResults = useCallback(async (offset = 0, signal) => {
        if (!tournamentId || !online) return;
        const id = tournamentId;
        const requestLease = requestAuthorityRef.current.begin('results');
        setLaneLoading('results', true);
        setLaneError('results', '');
        try {
            const payload = await nightlyRequest('results', { params: { tournamentId: id, offset, limit: RESULTS_PAGE_SIZE }, signal });
            if (tournamentIdRef.current !== id || !requestAuthorityRef.current.isCurrent(requestLease)) return;
            setResults(payload);
        } catch (error) {
            if (error?.name !== 'AbortError'
                && tournamentIdRef.current === id
                && requestAuthorityRef.current.isCurrent(requestLease)) {
                setLaneError('results', displayError(error));
            }
        } finally {
            if (tournamentIdRef.current === id && requestAuthorityRef.current.isCurrent(requestLease)) {
                setLaneLoading('results', false);
            }
        }
    }, [online, setLaneError, setLaneLoading, tournamentId]);

    const loadReceipt = useCallback(async (signal, overrideId = null) => {
        const id = typeof overrideId === 'string' && overrideId ? overrideId : tournamentId;
        if (!id || !signedIn || !online) return;
        const requestLease = requestAuthorityRef.current.begin('receipt');
        setLaneLoading('receipt', true);
        setLaneError('receipt', '');
        try {
            const payload = await nightlyRequest('receipt', { params: { tournamentId: id }, signal });
            if (tournamentIdRef.current !== id || !requestAuthorityRef.current.isCurrent(requestLease)) return;
            setReceipt(payload);
        } catch (error) {
            if (error?.name === 'AbortError'
                || tournamentIdRef.current !== id
                || !requestAuthorityRef.current.isCurrent(requestLease)) return;
            if (error?.code === 'not_entered') setReceipt(null);
            else setLaneError('receipt', displayError(error));
        } finally {
            if (tournamentIdRef.current === id && requestAuthorityRef.current.isCurrent(requestLease)) {
                setLaneLoading('receipt', false);
            }
        }
    }, [online, setLaneError, setLaneLoading, signedIn, tournamentId]);

    const loadHistory = useCallback(async (offset = 0, signal) => {
        if (!signedIn || !online) return;
        const requestLease = requestAuthorityRef.current.begin('history');
        setLaneLoading('history', true);
        setLaneError('history', '');
        try {
            const payload = await nightlyRequest('history', { params: { offset, limit: HISTORY_PAGE_SIZE }, signal });
            if (requestAuthorityRef.current.isCurrent(requestLease)) {
                setHistory({ ...payload, offset, limit: HISTORY_PAGE_SIZE });
            }
        } catch (error) {
            if (error?.name !== 'AbortError' && requestAuthorityRef.current.isCurrent(requestLease)) {
                setLaneError('history', displayError(error));
            }
        } finally {
            if (requestAuthorityRef.current.isCurrent(requestLease)) setLaneLoading('history', false);
        }
    }, [online, setLaneError, setLaneLoading, signedIn]);

    const openHistoricalReceipt = useCallback(async historicalTournamentId => {
        if (!historicalTournamentId || pending || !signedIn) return;
        if (!online) {
            setLaneError('history', tournamentErrorMessage('offline'));
            return;
        }
        const requestLease = requestAuthorityRef.current.begin('context');
        setPending('history-receipt');
        setLaneError('history', '');
        try {
            const [summaryPayload, receiptPayload, runPayload] = await Promise.all([
                nightlyRequest('summary', { params: { tournamentId: historicalTournamentId } }),
                nightlyRequest('receipt', { params: { tournamentId: historicalTournamentId } }),
                nightlyRequest('my-run', { params: { tournamentId: historicalTournamentId } })
                    .catch(error => ({ _error: error })),
            ]);
            if (!requestAuthorityRef.current.isCurrent(requestLease)) return;
            beginTournamentContext(historicalTournamentId, { skipCoreLoad: true });
            setViewingHistoricalId(historicalTournamentId);
            anchorClock(summaryPayload);
            setSummary(summaryPayload);
            setTournament(summaryPayload.tournament || null);
            const currentRound = Number(summaryPayload.currentRound || 1);
            if (currentRound > 0) setBracketRound(currentRound);
            setReceipt(receiptPayload);
            setLaneLoading('receipt', false);
            if (runPayload?._error) {
                setLaneError('core', displayError(runPayload._error));
            } else {
                anchorClock(runPayload);
                setMyRun(runPayload);
                if (runPayload.current?.matchupId) autoResumeRef.current.add(runPayload.current.matchupId);
            }
            setPageState('ready');
            setActiveTab('receipt');
            window.scrollTo({ top: 0, behavior: 'smooth' });
        } catch (error) {
            if (error?.name !== 'AbortError' && requestAuthorityRef.current.isCurrent(requestLease)) {
                setLaneError('history', displayError(error));
            }
        } finally {
            if (requestAuthorityRef.current.isCurrent(requestLease)) setPending('');
        }
    }, [anchorClock, beginTournamentContext, online, pending, setLaneError, setLaneLoading, signedIn]);

    const bootstrap = useCallback(async signal => {
        const requestLease = requestAuthorityRef.current.begin('context');
        setPending(pendingAfterTournamentContextSupersession);
        if (!online) {
            setPageError(tournamentErrorMessage('offline'));
            setPageState('error');
            return;
        }
        setPageState('loading');
        setPageError('');
        try {
            await loadSchedule(signal, requestLease);
        } catch (error) {
            if (error?.name === 'AbortError' || !requestAuthorityRef.current.isCurrent(requestLease)) return;
            setPageError(displayError(error));
            setPageState('error');
        }
    }, [loadSchedule, online]);

    useEffect(() => {
        if (authLoading) return undefined;
        const controller = new AbortController();
        void bootstrap(controller.signal);
        return () => controller.abort();
    }, [authLoading, bootstrap]);

    useEffect(() => {
        if (!tournamentId || authLoading) return undefined;
        if (skipNextCoreLoadRef.current === tournamentId) {
            skipNextCoreLoadRef.current = null;
            return undefined;
        }
        const controller = new AbortController();
        void loadCore(tournamentId, { signal: controller.signal });
        return () => controller.abort();
    }, [authLoading, loadCore, tournamentId]);

    useEffect(() => {
        if (!router.isReady || !requestedEventId || pageState !== 'ready' || scheduleInstances.length === 0) return;
        if (tournamentIdRef.current === requestedEventId) return;
        const cached = scheduleInstances.find(item => item?.tournamentId === requestedEventId);
        if (!cached) return;
        setViewingHistoricalId(null);
        beginTournamentContext(cached.tournamentId);
        setTournament(cached);
    }, [beginTournamentContext, pageState, requestedEventId, router.isReady, scheduleInstances]);

    useEffect(() => {
        if (!tournamentId || pageState !== 'ready') return undefined;
        const controller = new AbortController();
        const initialOffset = pendingBracketOffsetRef.current || 0;
        pendingBracketOffsetRef.current = 0;
        void loadBracket(initialOffset, controller.signal);
        return () => controller.abort();
    }, [bracketRound, loadBracket, pageState, tournamentId]);

    useEffect(() => {
        if (!tournamentId || pageState !== 'ready') return undefined;
        const controller = new AbortController();
        void loadSpectatorMatchups(controller.signal);
        return () => controller.abort();
    }, [loadSpectatorMatchups, pageState, tournamentId]);

    useEffect(() => {
        const controller = new AbortController();
        if (activeTab === 'field' && !field && fieldRequestedForIdRef.current !== tournamentId) {
            void loadField(0, controller.signal);
        }
        if (activeTab === 'results' && !results) void loadResults(0, controller.signal);
        if (activeTab === 'history' && signedIn && !history) void loadHistory(0, controller.signal);
        return () => controller.abort();
    }, [activeTab, field, history, loadField, loadHistory, loadResults, results, signedIn, tournamentId]);

    useEffect(() => {
        if (!tournamentId || tournament?.state !== 'settled') return undefined;
        if (resultsSettledReloadedForIdRef.current === tournamentId) return undefined;
        if (activeTab !== 'results' && results === null) return undefined;
        resultsSettledReloadedForIdRef.current = tournamentId;
        const controller = new AbortController();
        void loadResults(0, controller.signal);
        return () => controller.abort();
    }, [activeTab, loadResults, results, tournament?.state, tournamentId]);

    useEffect(() => {
        if (!signedIn || !tournamentId) return undefined;
        const needsReceipt = (activeTab === 'receipt' && !receipt)
            || (myRun?.entered && ['settled', 'settling', 'cancelled'].includes(tournament?.state));
        if (!needsReceipt) return undefined;
        const controller = new AbortController();
        void loadReceipt(controller.signal);
        return () => controller.abort();
    }, [activeTab, loadReceipt, myRun?.entered, receipt, signedIn, tournament?.state, tournamentId]);

    const activeRun = Boolean(myRun?.current);
    const activeEvent = ['held', 'live', 'settling'].includes(tournament?.state);
    const basePollDelay = tournamentPollDelay({
        state: tournament?.state,
        activeRun,
        startsAt: tournament?.startsAt,
        nowMs,
    });
    const connectedPollDelay = tournamentConnectedPollDelay({
        state: tournament?.state,
        activeRun,
        startsAt: tournament?.startsAt,
        nowMs,
    });

    // One gate for the timer poll and the server's pushes. Each used to
    // reload on its own, so in a busy round every finished seat added a
    // reload (up to three bracket reads) on top of the poll, and the bracket
    // route's 120 reads a minute could run out. Through the gate two reloads
    // are never closer than the fastest poll, however many pushes arrive.
    const liveReloadGateRef = useRef(null);
    if (liveReloadGateRef.current === null) {
        liveReloadGateRef.current = createReloadGate({ minIntervalMs: NIGHTLY_LIVE_RELOAD_MIN_INTERVAL_MS });
    }
    useEffect(() => {
        const gate = liveReloadGateRef.current;
        return () => gate.cancel();
    }, []);
    const pushWantsFieldRef = useRef(false);

    const runPushReload = useCallback(() => {
        if (!tournamentId || !online) return;
        const wantsField = pushWantsFieldRef.current;
        pushWantsFieldRef.current = false;
        void loadCore(tournamentId, { quiet: true });
        if (activeTab === 'bracket' || activeEvent) {
            void loadBracket(bracket?.offset || 0);
        }
        if (wantsField && (activeTab === 'field' || field !== null)) {
            void loadField(field?.offset || 0, undefined, { quiet: true });
        }
        if (activeEvent || tournament?.state === 'settled') {
            void loadSpectatorMatchups();
        }
    }, [activeEvent, activeTab, bracket?.offset, field, loadBracket, loadCore, loadField, loadSpectatorMatchups, online, tournament?.state, tournamentId]);
    // A reload the gate holds back runs later, with the page as it is then.
    const runPushReloadRef = useRef(runPushReload);
    runPushReloadRef.current = runPushReload;

    const handleRealtimePush = useCallback((syncEvent) => {
        if (syncEvent?.event === 'tournament_update' || syncEvent?.source === 'reconnect') {
            pushWantsFieldRef.current = true;
        }
        liveReloadGateRef.current.request(() => runPushReloadRef.current());
    }, []);

    const realtimeSync = useTriviaRealtimeSync({
        channelName: tournamentId ? `trivia:tournament:${tournamentId}` : null,
        enabled: Boolean(tournamentId && pageState === 'ready' && online),
        broadcastEvents: ['tournament_update', 'bracket_update', 'round_update', 'settlement_update'],
        fallbackPollMs: basePollDelay,
        connectedPollMs: connectedPollDelay,
        onSync: handleRealtimePush,
    });

    useEffect(() => {
        if (!tournamentId || pageState !== 'ready' || !online) return undefined;
        let stopped = false;
        let timer = null;
        const controller = new AbortController();
        const delay = realtimeSync.effectivePollMs;
        const poll = async () => {
            // A push reload ran a moment ago: wait out the rest of the gap
            // instead of reading the same state twice.
            if (!liveReloadGateRef.current.claim()) {
                timer = window.setTimeout(poll, Math.max(1, liveReloadGateRef.current.msUntilAllowed()));
                return;
            }
            await loadCore(tournamentId, { quiet: true, signal: controller.signal });
            if (!stopped && (activeTab === 'bracket' || activeEvent)) {
                await loadBracket(bracket?.offset || 0, controller.signal);
            }
            if (!stopped && (activeEvent || tournament?.state === 'settled')) {
                await loadSpectatorMatchups(controller.signal);
            }
            if (!stopped) timer = window.setTimeout(poll, computeJitteredPollDelay(delay));
        };
        timer = window.setTimeout(poll, computeJitteredPollDelay(delay));
        return () => {
            stopped = true;
            controller.abort();
            if (timer) window.clearTimeout(timer);
        };
    }, [activeEvent, activeTab, bracket?.offset, loadBracket, loadCore, loadSpectatorMatchups, online, pageState, realtimeSync.effectivePollMs, tournament?.state, tournamentId]);

    const hydrateSession = useCallback(async (sessionDto, actionLease) => {
        if (!canAdoptTournamentAction(actionLease)) return false;
        setSession(sessionDto);
        setPlayError('');
        const alreadyOpen = firstOpenQuestion(sessionDto);
        if (alreadyOpen) {
            // A successful server view is the authority after an unknown answer
            // outcome. Re-enable the same unanswered question and re-arm its
            // timeout submission; answerNonceRef deliberately stays intact so
            // the retry keeps the original operation identity.
            setSelectedAnswer(null);
            timeoutSentRef.current = null;
            setActiveQuestion(alreadyOpen);
            journeyTrackerRef.current.track('nightly_tournament', 'play', {
                source: 'nightly_tournament',
                action: 'resume_play',
                state: 'playing',
            });
            return true;
        }
        const nextPosition = nextLockedPosition(sessionDto);
        if (nextPosition === null) {
            setActiveQuestion(null);
            await loadCore(actionLease.tournamentId, { quiet: true });
            return canAdoptTournamentAction(actionLease);
        }
        const opened = await nightlyRequest('play', {
            method: 'POST',
            body: { tournamentId: actionLease.tournamentId, action: 'question', position: nextPosition },
        });
        if (!canAdoptTournamentAction(actionLease)) return false;
        const merged = mergeOpenedQuestion(sessionDto, opened.question);
        setSession(merged);
        setActiveQuestion(opened.question);
        if (firstOpenQuestion(merged)) {
            journeyTrackerRef.current.track('nightly_tournament', 'play', {
                source: 'nightly_tournament',
                action: 'open_play',
                state: 'playing',
            });
        }
        return true;
    }, [canAdoptTournamentAction, loadCore]);

    // Returns 'opened' | 'finished' | 'retry' | 'stop'. The server 'open' action
    // is idempotent: it starts the seat's questions the first time and returns
    // the same server session on every later call, so it is also the resume
    // path. (2026-11-28: auto-calling 'view' for a seat that had never opened
    // answered no_session, the page showed a dead-end retry and the only human
    // in the field was eliminated as a no-show without seeing a question.)
    const openOrResume = useCallback(async (action, { auto = false } = {}) => {
        if (!tournamentId || pending) return 'retry';
        const actionLease = beginTournamentAction();
        setPending(action === 'view' ? 'resume' : 'play');
        if (!auto) setPlayError('');
        try {
            journeyTrackerRef.current.track('nightly_tournament', 'intent', {
                source: 'nightly_tournament',
                action: action === 'view' ? 'resume_play' : 'open_play',
                state: action === 'view' ? 'resume' : 'ready',
            });
            let payload;
            try {
                payload = await nightlyRequest('play', {
                    method: 'POST',
                    body: { tournamentId: actionLease.tournamentId, action },
                });
            } catch (error) {
                // An unopened seat has no session to view: open it instead.
                if (action !== 'view' || error?.code !== 'no_session') throw error;
                payload = await nightlyRequest('play', {
                    method: 'POST',
                    body: { tournamentId: actionLease.tournamentId, action: 'open' },
                });
            }
            if (!canAdoptTournamentAction(actionLease)) return 'stop';
            setPlayError('');
            if (payload.seat_finished) {
                setSession(null);
                setActiveQuestion(null);
                await loadCore(actionLease.tournamentId, { quiet: true });
                return 'finished';
            }
            const adopted = await hydrateSession(payload.session || payload, actionLease);
            if (adopted && canAdoptTournamentAction(actionLease)) {
                window.scrollTo({ top: 0, behavior: 'smooth' });
            }
            return adopted ? 'opened' : 'stop';
        } catch (error) {
            if (!canAdoptTournamentAction(actionLease)) return 'stop';
            const code = error?.code;
            if (code === 'round_not_open') {
                // The countdown wake-up below retries at the server's opensAt.
                return 'retry';
            }
            if (['round_deadline_passed', 'no_live_seat', 'not_entered'].includes(code)) {
                setPlayError(code === 'round_deadline_passed'
                    ? 'This Round Has Closed. The Server Is Deciding The Match.'
                    : '');
                await loadCore(actionLease.tournamentId, { quiet: true });
                return 'stop';
            }
            setPlayError(displayError(error));
            return 'retry';
        } finally {
            setAnswerSyncing(false);
            if (canAdoptTournamentAction(actionLease)) setPending('');
        }
    }, [beginTournamentAction, canAdoptTournamentAction, hydrateSession, loadCore, pending, tournamentId]);

    // Track whether the player is looking at the page. Questions are never
    // started in a hidden tab; coming back to the page (for example from the
    // round-live push) refreshes the run at once so play starts immediately.
    const [pageVisible, setPageVisible] = useState(true);
    const wasHiddenRef = useRef(false);
    useEffect(() => {
        if (typeof document === 'undefined') return undefined;
        const update = () => {
            const visible = document.visibilityState !== 'hidden';
            if (!visible) wasHiddenRef.current = true;
            setPageVisible(visible);
        };
        update();
        document.addEventListener('visibilitychange', update);
        return () => document.removeEventListener('visibilitychange', update);
    }, []);
    useEffect(() => {
        if (!pageVisible || !wasHiddenRef.current || !tournamentId || pageState !== 'ready') return;
        wasHiddenRef.current = false;
        void loadCore(tournamentId, { quiet: true });
    }, [loadCore, pageState, pageVisible, tournamentId]);

    // Round live: start the player's questions automatically.
    useEffect(() => {
        const current = myRun?.current;
        const matchupId = current?.matchupId;
        if (!shouldAutoOpenRound({ current, session, pending, pageVisible })) return;
        if (autoResumeRef.current.has(matchupId)) return;
        autoResumeRef.current.add(matchupId);
        void openOrResume('open', { auto: true }).then(outcome => {
            // Transient failures may try again on the next run refresh.
            if (outcome === 'retry') autoResumeRef.current.delete(matchupId);
        });
    }, [myRun, openOrResume, pageVisible, pending, session]);

    // Countdown: wake exactly when the server opens the round instead of
    // waiting for the next poll.
    const countdownOpensAt = myRun?.current?.phase === 'countdown' ? myRun.current.opensAt : null;
    useEffect(() => {
        if (!countdownOpensAt || !tournamentId) return undefined;
        const waitMs = msUntilRoundOpens(countdownOpensAt, nowMs);
        if (waitMs === null) return undefined;
        const timer = window.setTimeout(() => {
            void loadCore(tournamentId, { quiet: true });
        }, waitMs);
        return () => window.clearTimeout(timer);
        // nowMs is read once per opensAt; re-arming every tick would never fire.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [countdownOpensAt, loadCore, tournamentId]);

    // Pre-8-PM silent auth token warmup: proactively refresh the session JWT
    // once per tournament within 5 minutes of start/round-open via authUtils
    // so Round 1 never stalls on an expired access token at 8:00:00 PM CT.
    useEffect(() => {
        if (!signedIn || !tournamentId) return undefined;
        const targetIso = countdownOpensAt || tournament?.startsAt || null;
        if (!targetIso) return undefined;
        const targetMs = Date.parse(targetIso);
        if (!Number.isFinite(targetMs)) return undefined;
        const remainingMs = targetMs - nowMs;
        if (remainingMs <= 0 || remainingMs > 5 * 60 * 1000) return undefined;
        const warmupKey = `${tournamentId}:${targetIso}`;
        if (authWarmupRef.current.has(warmupKey)) return undefined;
        authWarmupRef.current.add(warmupKey);
        void import('../../../src/lib/authUtils')
            .then(({ getFreshAccessToken }) => getFreshAccessToken?.())
            .catch(() => { /* non-blocking warmup */ });
        return undefined;
    }, [countdownOpensAt, nowMs, signedIn, tournament?.startsAt, tournamentId]);

    // One-time account-scoped "How Nightly Works" walkthrough dismissal state.
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const storageKey = `sp:trivia:nightly:walkthrough:${user?.id || 'guest'}`;
        try {
            setWalkthroughDismissed(window.localStorage.getItem(storageKey) === '1');
        } catch (_err) {
            setWalkthroughDismissed(false);
        }
    }, [user?.id]);

    const dismissWalkthrough = useCallback(() => {
        setWalkthroughDismissed(true);
        if (typeof window === 'undefined') return;
        const storageKey = `sp:trivia:nightly:walkthrough:${user?.id || 'guest'}`;
        try {
            window.localStorage.setItem(storageKey, '1');
        } catch (_err) {
            // Storage unavailable; local state stays dismissed for this session.
        }
    }, [user?.id]);

    const enterTournament = useCallback(async (overrideTournamentId = null) => {
        const explicitId = typeof overrideTournamentId === 'string' && overrideTournamentId ? overrideTournamentId : null;
        const targetId = explicitId || tournamentIdRef.current || tournamentId;
        if (!targetId || pending) return;
        if (!signedIn) {
            const target = explicitId
                ? `${PAGE_PATH}?tournamentId=${encodeURIComponent(explicitId)}`
                : (typeof router.asPath === 'string' && router.asPath.startsWith(PAGE_PATH)
                    ? router.asPath
                    : PAGE_PATH);
            void router.push(`/auth/login?redirect=${encodeURIComponent(target)}`);
            return;
        }
        if (explicitId && explicitId !== tournamentIdRef.current) {
            tournamentIdRef.current = explicitId;
            setTournamentId(explicitId);
        }
        const actionLease = createTournamentActionLease(requestAuthorityRef.current, targetId);
        setPending('enter');
        try {
            journeyTrackerRef.current.track('nightly_tournament', 'intent', {
                source: 'nightly_tournament',
                action: 'enter',
                state: 'ready',
            });
            await nightlyRequest('enter', {
                method: 'POST',
                body: {
                    tournamentId: targetId,
                    clientNonce: entryNonce(targetId),
                },
            });
            if (!canAdoptTournamentAction(actionLease)) return;
            await loadCore(targetId, { quiet: true });
            if (!canAdoptTournamentAction(actionLease)) return;
            await loadReceipt(undefined, targetId);
            if (canAdoptTournamentAction(actionLease)) {
                if (field !== null) void loadField(field?.offset || 0);
                const narrowViewport = typeof window === 'undefined' || window.innerWidth < 900;
                setActiveTab(narrowViewport ? 'run' : 'bracket');
            }
        } catch (error) {
            if (canAdoptTournamentAction(actionLease)) {
                const code = error?.code || 'internal_error';
                setDialogError({ code, message: displayError(error) });
                if (code === 'participant_already_entered' || code === 'first_nightly_free_not_eligible') {
                    void loadCore(targetId, { quiet: true });
                }
            }
        } finally {
            setAnswerSyncing(false);
            if (canAdoptTournamentAction(actionLease)) setPending('');
        }
    }, [canAdoptTournamentAction, field, loadCore, loadField, loadReceipt, pending, router, signedIn, tournamentId]);

    const refreshSession = useCallback(async () => {
        if (!tournamentId || pending) return;
        const actionLease = beginTournamentAction();
        setPending('resume');
        setPlayError('');
        try {
            const payload = await nightlyRequest('play', {
                method: 'POST',
                body: { tournamentId: actionLease.tournamentId, action: 'view' },
            });
            if (!canAdoptTournamentAction(actionLease)) return;
            if (payload.seat_finished) {
                setSession(null);
                setActiveQuestion(null);
                await loadCore(actionLease.tournamentId, { quiet: true });
                return;
            }
            await hydrateSession(payload.session || payload, actionLease);
        } catch (error) {
            if (!canAdoptTournamentAction(actionLease)) return;
            setPlayError(displayError(error));
            setSession(null);
            setActiveQuestion(null);
            await loadCore(actionLease.tournamentId, { quiet: true });
        } finally {
            if (canAdoptTournamentAction(actionLease)) {
                setAnswerSyncing(false);
                setPending('');
            }
        }
    }, [beginTournamentAction, canAdoptTournamentAction, hydrateSession, loadCore, pending, tournamentId]);

    const answerInFlightRef = useRef(false);
    const submitAnswer = useCallback(async displayIndex => {
        if (!tournamentId || !activeQuestion?.id || pending || answerInFlightRef.current) return;
        answerInFlightRef.current = true;
        const actionLease = beginTournamentAction();
        const questionId = activeQuestion.id;
        setSelectedAnswer(displayIndex);
        setPending('answer');
        setPlayError('');
        const attemptKey = questionId;
        let nonce = answerNonceRef.current.get(attemptKey);
        if (!nonce) {
            nonce = createUuid();
            answerNonceRef.current.set(attemptKey, nonce);
        }
        try {
            let payload = null;
            const retryDelays = NIGHTLY_ANSWER_RETRY_DELAYS_MS;
            for (let attempt = 0; attempt <= retryDelays.length; attempt += 1) {
                try {
                    payload = await nightlyRequest('play', {
                        method: 'POST',
                        body: {
                            tournamentId: actionLease.tournamentId,
                            action: 'answer',
                            questionId,
                            displayIndex,
                            clientNonce: nonce,
                        },
                    });
                    break;
                } catch (err) {
                    const isNativeNetworkError = !(err instanceof TournamentApiError) && err?.name !== 'AbortError';
                    const transient = Boolean(
                        isNativeNetworkError
                        || err?.retryable
                        || err?.code === 'retryable_conflict'
                        || err?.code === 'network_error'
                        || err?.status === 503
                        || err?.status === 502
                        || err?.status === 504,
                    );
                    if (!transient || attempt >= retryDelays.length || !canAdoptTournamentAction(actionLease)) {
                        throw err;
                    }
                    setAnswerSyncing(true);
                    await new Promise((resolve) => window.setTimeout(resolve, retryDelays[attempt]));
                    if (!canAdoptTournamentAction(actionLease)) return;
                }
            }
            setAnswerSyncing(false);
            if (!canAdoptTournamentAction(actionLease)) return;
            // Answer feedback: the server decides what a player may learn. A
            // verdict is shown only when the response carries one; otherwise the
            // choice is confirmed as locked and the verdicts play in the recap.
            const verdict = typeof payload?.wasCorrect === 'boolean' ? payload.wasCorrect : null;
            const feedbackState = displayIndex < 0
                ? 'skipped'
                : verdict === true ? 'correct' : verdict === false ? 'wrong' : 'locked';
            setAnswerFeedback({ questionId, index: displayIndex, state: feedbackState });
            if (feedbackState === 'correct') { dramaticRevealCorrect(); triggerTriviaHaptic('correct'); }
            else if (feedbackState === 'wrong') { dramaticRevealWrong(); triggerTriviaHaptic('wrong'); }
            else if (feedbackState === 'locked') { finalAnswerLock(); triggerTriviaHaptic('lock'); }
            await new Promise((resolve) => window.setTimeout(resolve, 280));
            if (!canAdoptTournamentAction(actionLease)) return;
            setAnswerFeedback(null);
            setSelectedAnswer(null);
            if (payload.seat_finished) {
                setSession(null);
                setActiveQuestion(null);
                await loadCore(actionLease.tournamentId, { quiet: true });
            } else {
                const view = await nightlyRequest('play', {
                    method: 'POST',
                    body: { tournamentId: actionLease.tournamentId, action: 'view' },
                });
                if (!canAdoptTournamentAction(actionLease)) return;
                await hydrateSession(view, actionLease);
            }
        } catch (error) {
            if (!canAdoptTournamentAction(actionLease)) return;
            const isOfflineDrop = (typeof navigator !== 'undefined' && !navigator.onLine)
                || (!online && !(error instanceof TournamentApiError));
            if (isOfflineDrop) {
                pendingOfflineAnswerRef.current = {
                    tournamentId: actionLease.tournamentId,
                    questionId,
                    displayIndex,
                    clientNonce: nonce,
                };
                setQueuedOfflineAnswer({ questionId, displayIndex });
                setPlayError('');
                return;
            }
            setPlayError(displayError(error));
            if (['answer_late', 'position_out_of_order', 'question_not_open', 'session_closed', 'session_expired'].includes(error?.code)) {
                setSelectedAnswer(null);
            }
        } finally {
            answerInFlightRef.current = false;
            if (canAdoptTournamentAction(actionLease)) {
                setAnswerFeedback(null);
                setAnswerSyncing(false);
                setPending('');
            }
        }
    }, [activeQuestion, beginTournamentAction, canAdoptTournamentAction, hydrateSession, loadCore, online, pending, tournamentId]);

    useEffect(() => {
        if (typeof window === 'undefined') return undefined;
        const flushQueuedAnswer = () => {
            const queued = pendingOfflineAnswerRef.current;
            if (!queued || answerInFlightRef.current || pending) return;
            if (queued.tournamentId !== tournamentIdRef.current) {
                pendingOfflineAnswerRef.current = null;
                setQueuedOfflineAnswer(null);
                return;
            }
            if (queued.questionId !== activeQuestion?.id) {
                pendingOfflineAnswerRef.current = null;
                setQueuedOfflineAnswer(null);
                return;
            }
            pendingOfflineAnswerRef.current = null;
            setQueuedOfflineAnswer(null);
            void submitAnswer(queued.displayIndex);
        };
        if (online && pendingOfflineAnswerRef.current) {
            flushQueuedAnswer();
        }
        window.addEventListener('online', flushQueuedAnswer);
        return () => window.removeEventListener('online', flushQueuedAnswer);
    }, [activeQuestion?.id, online, pending, submitAnswer]);

    const currentOpponentKey = myRun?.current?.opponent?.entrantId || myRun?.current?.opponent?.displayName || '';
    useEffect(() => {
        if (!signedIn || !currentOpponentKey) {
            setPvpRivalries([]);
            return undefined;
        }
        const controller = new AbortController();
        const { signal } = controller;
        (async () => {
            try {
                const res = await authedFetch('/api/trivia/pvp/rivalries?limit=12', {
                    method: 'GET',
                    cache: 'no-store',
                    signal,
                });
                if (!res.ok || signal.aborted) return;
                const payload = await res.json().catch(() => null);
                if (!signal.aborted && payload?.success === true && Array.isArray(payload.rivalries)) {
                    setPvpRivalries(payload.rivalries);
                }
            } catch {
                // Non-blocking rivalry lookup; bracket tree remains authoritative.
            }
        })();
        return () => controller.abort();
    }, [currentOpponentKey, signedIn]);

    useTriviaKeyboardControls({
        enabled: Boolean(activeQuestion && session && pageState === 'ready'),
        optionCount: Array.isArray(activeQuestion?.options) ? activeQuestion.options.length : 0,
        canSelect: Boolean(activeQuestion && !pending && selectedAnswer === null),
        canAdvance: false,
        onSelectOption: submitAnswer,
    });

    const finishRound = useCallback(async () => {
        if (!tournamentId || pending) return;
        const actionLease = beginTournamentAction();
        setPending('finish');
        setPlayError('');
        try {
            await nightlyRequest('play', {
                method: 'POST',
                body: { tournamentId: actionLease.tournamentId, action: 'finish' },
            });
            if (!canAdoptTournamentAction(actionLease)) return;
            setSession(null);
            setActiveQuestion(null);
            await loadCore(actionLease.tournamentId, { quiet: true });
        } catch (error) {
            if (canAdoptTournamentAction(actionLease)) setPlayError(displayError(error));
        } finally {
            if (canAdoptTournamentAction(actionLease)) {
                setAnswerSyncing(false);
                setPending('');
            }
        }
    }, [beginTournamentAction, canAdoptTournamentAction, loadCore, pending, tournamentId]);

    const questionSeconds = useMemo(() => secondsUntil(activeQuestion?.deadlineAt, nowMs), [activeQuestion?.deadlineAt, nowMs]);
    // The header pill carries the round's own clock; the ring carries the question's.
    const roundSecondsLeft = useMemo(
        () => secondsUntil(myRun?.current?.deadlineAt || session?.expiresAt || null, nowMs),
        [myRun?.current?.deadlineAt, nowMs, session?.expiresAt],
    );
    // The skip the page sends by itself waits for the clock that can only run
    // behind the server, so lag never costs a question the server would accept.
    const timeoutSeconds = useMemo(() => secondsUntil(activeQuestion?.deadlineAt, timeoutNowMs), [activeQuestion?.deadlineAt, timeoutNowMs]);
    useEffect(() => {
        if (!activeQuestion?.id || timeoutSeconds !== 0 || pending || timeoutSentRef.current === activeQuestion.id) return;
        timeoutSentRef.current = activeQuestion.id;
        // Never overwrite an unresolved answer attempt (which already owns this
        // question's clientNonce) with a synthetic skip. Read authoritative server
        // state instead so an already-recorded choice is preserved.
        if (pendingOfflineAnswerRef.current) {
            void refreshSession();
            return;
        }
        if (selectedAnswer !== null || Boolean(playError)) {
            void refreshSession();
            return;
        }
        void submitAnswer(-1);
    }, [activeQuestion?.id, pending, playError, timeoutSeconds, refreshSession, selectedAnswer, submitAnswer]);
    useEffect(() => {
        setSelectedAnswer(null);
        timeoutSentRef.current = null;
        if (pendingOfflineAnswerRef.current && pendingOfflineAnswerRef.current.questionId !== activeQuestion?.id) {
            pendingOfflineAnswerRef.current = null;
            setQueuedOfflineAnswer(null);
        }
        if (activeQuestion?.id) {
            try { questionSpotlightDeal(); } catch (_err) { /* audio optional */ }
        }
    }, [activeQuestion?.id]);

    const signIn = useCallback(() => {
        const target = typeof router.asPath === 'string' && router.asPath.startsWith(PAGE_PATH)
            ? router.asPath
            : PAGE_PATH;
        void router.push(`/auth/login?redirect=${encodeURIComponent(target)}`);
    }, [router]);

    const selectRound = useCallback(round => {
        bracketTouchedRef.current = true;
        setBracketRound(round);
        setBracket(null);
        setBracketQuery('');
    }, []);

    const opponentPulse = useMemo(
        () => deriveOpponentProgressPulse({ currentMatch, myRun, session, tournament }),
        [currentMatch, myRun, session, tournament],
    );
    const postRoundRecap = useMemo(
        () => buildPostRoundRecap({ myRun, summary, receipt }),
        [myRun, receipt, summary],
    );

    // Post-Elimination "Why You Busted" 1-card leak summary (only unlocks once
    // server settlement opens /api/trivia/session-review for the lost round).
    // The review stays locked until the round closes for every matchup, so the
    // read repeats when the bracket moves to its next round.
    const eliminationReviewRound = Number(summary?.currentRound) || 0;
    useEffect(() => {
        const lostSessionId = postRoundRecap?.result === 'lost' ? postRoundRecap?.sessionId : null;
        if (!signedIn || !lostSessionId) {
            setEliminationLeak(null);
            return undefined;
        }
        const controller = new AbortController();
        const { signal } = controller;
        (async () => {
            try {
                const res = await authedFetch(
                    `/api/trivia/session-review?sessionId=${encodeURIComponent(lostSessionId)}`,
                    { method: 'GET', cache: 'no-store', signal },
                );
                if (!res.ok || signal.aborted) return;
                const payload = await res.json().catch(() => null);
                if (signal.aborted || !payload?.success || !Array.isArray(payload.items)) return;
                const missed = payload.items.filter((item) => item && !item.wasCorrect && !item.isCorrect && !item.correct);
                const breakdown = buildPvpCategoryBreakdown(payload.items);
                const weakest = breakdown[0] || null;
                setEliminationLeak({
                    sessionId: lostSessionId,
                    roundNumber: postRoundRecap.roundNumber,
                    missedCount: missed.length,
                    totalQuestions: payload.items.length,
                    weakestCategory: weakest,
                    decidedReason: postRoundRecap.decidedReason || null,
                });
            } catch (_err) {
                // Non-blocking leak summary; recap card stays authoritative.
            }
        })();
        return () => controller.abort();
    }, [eliminationReviewRound, postRoundRecap?.decidedReason, postRoundRecap?.result, postRoundRecap?.roundNumber, postRoundRecap?.sessionId, signedIn]);
    const myBracketFocus = useMemo(
        () => findMyBracketFocus({ myRun }),
        [myRun],
    );

    // End-of-round recap: opens once for each round the server resolves, the
    // way a finished cash or tournament session shows its summary.
    const recapKey = postRoundRecap && postRoundRecap.result !== 'bye' && tournamentId
        ? `${tournamentId}:${postRoundRecap.roundNumber}:${postRoundRecap.result}`
        : '';
    useEffect(() => {
        if (!recapKey || !signedIn || typeof window === 'undefined') return;
        const storageKey = `sp.trivia.nightly-recap-seen:${recapKey}`;
        try {
            if (window.sessionStorage?.getItem(storageKey) === '1') return;
            window.sessionStorage?.setItem(storageKey, '1');
        } catch {
            // Storage unavailable: the recap still opens once for this page view.
        }
        setRecapDialogKey(recapKey);
    }, [recapKey, signedIn]);
    // Champion or paid finish: one full-screen celebration per event, from the
    // settlement receipt only. Keyed strictly on tournament + status without
    // pending/receipt churn so the modal fires at most once per event.
    const celebrationStatus = myRun?.entrant?.status === 'champion'
        ? 'champion'
        : (Number(receipt?.payout?.amount) > 0 ? 'paid' : '');
    const celebrateKind = tournamentId && myRun?.entered && celebrationStatus
        ? `${tournamentId}:${celebrationStatus}`
        : '';
    useEffect(() => {
        if (!celebrateKind || !signedIn || typeof window === 'undefined') return;
        const storageKey = `sp.trivia.nightly-celebrated:${celebrateKind}`;
        try {
            if (window.sessionStorage?.getItem(storageKey) === '1') return;
            window.sessionStorage?.setItem(storageKey, '1');
        } catch {
            // Storage unavailable: the celebration still shows once for this page view.
        }
        setCelebrationKey(celebrateKind);
    }, [celebrateKind, signedIn]);
    const recapDialogOpen = Boolean(recapDialogKey && recapDialogKey === recapKey && postRoundRecap && !activeQuestion && !(celebrationKey && celebrationKey === celebrateKind));
    const celebrationOpen = Boolean(celebrationKey && celebrationKey === celebrateKind && !activeQuestion);
    useEffect(() => {
        if (recapDialogOpen) trackEngagement('open_recap');
    }, [recapDialogOpen, trackEngagement]);

    const findBracketPageOffset = useCallback(async (id, targetRound, targetMatchupId) => {
        const slotCandidates = [
            myBracketFocus?.slot,
            myBracketFocus?.isActive ? myRun?.current?.matchIndex : null,
            myBracketFocus?.isActive ? myRun?.current?.slot : null,
            currentMatch?.matchup?.matchupId === targetMatchupId ? currentMatch.matchup.slot : null,
        ];
        for (const raw of slotCandidates) {
            if (raw !== null && raw !== undefined && raw !== '' && Number.isFinite(Number(raw)) && Number(raw) >= 0) {
                return Math.floor(Math.trunc(Number(raw)) / BRACKET_PAGE_SIZE) * BRACKET_PAGE_SIZE;
            }
        }
        if (targetRound === bracketRound && Array.isArray(bracket?.items)
            && bracket.items.some(item => item?.matchupId === targetMatchupId)) {
            return Number(bracket.offset || 0);
        }
        if (targetMatchupId && online) {
            try {
                const matchPayload = await nightlyRequest('match', {
                    params: { tournamentId: id, matchupId: targetMatchupId },
                });
                const matchSlot = matchPayload?.matchup?.slot;
                if (matchSlot !== null && matchSlot !== undefined && matchSlot !== '' && Number.isFinite(Number(matchSlot)) && Number(matchSlot) >= 0) {
                    return Math.floor(Math.trunc(Number(matchSlot)) / BRACKET_PAGE_SIZE) * BRACKET_PAGE_SIZE;
                }
            } catch {
                // Fall through to bracket page scan.
            }
            const totalMatchups = Number(targetRound === bracketRound ? bracket?.total : 0)
                || Math.ceil((Number(summary?.field?.bracketSize || tournament?.bracketCapacity || 256)) / (2 ** Math.max(0, targetRound - 1)));
            const maxOffset = Math.max(0, Math.min(totalMatchups, 512));
            for (let offset = 0; offset < maxOffset; offset += BRACKET_PAGE_SIZE) {
                if (tournamentIdRef.current !== id) return null;
                if (targetRound === bracketRound && Number(bracket?.offset || 0) === offset && Array.isArray(bracket?.items)) {
                    continue;
                }
                try {
                    const page = await nightlyRequest('bracket', {
                        params: { tournamentId: id, round: targetRound, offset, limit: BRACKET_PAGE_SIZE },
                    });
                    if (tournamentIdRef.current !== id) return null;
                    if ((page?.items || []).some(item => item?.matchupId === targetMatchupId)) {
                        return offset;
                    }
                    const serverTotal = Number(page?.total || 0);
                    if (serverTotal > 0 && offset + BRACKET_PAGE_SIZE >= serverTotal) break;
                    if (!page?.items || page.items.length < BRACKET_PAGE_SIZE) break;
                } catch {
                    break;
                }
            }
        }
        const seedNumber = Number(myRun?.entrant?.seedNumber ?? myRun?.entrant?.seed);
        if (targetRound === 1 && Number.isInteger(seedNumber) && seedNumber > 0) {
            return 0;
        }
        return 0;
    }, [bracket?.items, bracket?.offset, bracket?.total, bracketRound, currentMatch?.matchup?.matchupId, currentMatch?.matchup?.slot, myBracketFocus?.isActive, myBracketFocus?.slot, myRun?.current?.matchIndex, myRun?.current?.slot, myRun?.entrant?.seed, myRun?.entrant?.seedNumber, online, summary?.field?.bracketSize, tournament?.bracketCapacity]);

    const jumpToMyMatch = useCallback(async () => {
        if (!myBracketFocus || !tournamentId) return;
        const id = tournamentId;
        const targetRound = myBracketFocus.roundNumber || bracketRound;
        const targetMatchupId = myBracketFocus.matchupId;
        setBracketQuery('');
        setActiveTab('bracket');
        const targetOffset = await findBracketPageOffset(id, targetRound, targetMatchupId);
        if (targetOffset === null || tournamentIdRef.current !== id) return;
        if (targetRound !== bracketRound) {
            pendingBracketOffsetRef.current = targetOffset;
            selectRound(targetRound);
        } else {
            const alreadyLoaded = Number(bracket?.offset || 0) === targetOffset
                && Array.isArray(bracket?.items)
                && bracket.items.some(item => item?.matchupId === targetMatchupId);
            if (!alreadyLoaded) {
                await loadBracket(targetOffset, undefined, targetRound);
            }
        }
        if (tournamentIdRef.current !== id) return;
        setBracketFocusToken(token => token + 1);
    }, [bracket?.items, bracket?.offset, bracketRound, findBracketPageOffset, loadBracket, myBracketFocus, selectRound, tournamentId]);

    const viewState = tournamentViewState({ tournament, myRun, receipt, session, nowMs });
    const title = nightlyDisplayName(tournament?.name);
    const reviewableHistoryRounds = useMemo(
        () => (Array.isArray(myRun?.history) ? myRun.history.filter(row => Boolean(row?.sessionId)) : []),
        [myRun?.history],
    );
    const settledShareSessionId = reviewableHistoryRounds.length > 0
        ? reviewableHistoryRounds[reviewableHistoryRounds.length - 1].sessionId
        : null;
    const isSettledOrEliminated = Boolean(
        tournament?.state === 'settled'
        || myRun?.entrant?.status === 'eliminated'
        || myRun?.entrant?.status === 'champion'
        || ['settled', 'eliminated', 'champion', 'paid'].includes(viewState),
    );
    const canShareResult = Boolean(
        signedIn
        && myRun?.entered
        && isSettledOrEliminated
        && !['registration', 'scheduled', 'held'].includes(tournament?.state),
    );
    // A finished run (knocked out, paid or settled) gets one-tap next steps:
    // the reminder for the next Nightly from the schedule already read, the
    // live bracket, the share card and a 1v1.
    const knockedOutSteps = useMemo(
        () => (signedIn ? knockedOutNextSteps({ viewState, myRun, tournament, instances: scheduleInstances, nowMs }) : null),
        [myRun, nowMs, scheduleInstances, signedIn, tournament, viewState],
    );
    const enterNextTournament = useCallback((nextEventId) => {
        if (!nextEventId) return;
        const nextEvent = scheduleInstances.find(item => item?.tournamentId === nextEventId) || null;
        switchToScheduledEvent(nextEventId);
        const canEnter = nextEvent
            ? nextEvent.state === 'registration'
            : Boolean(knockedOutSteps?.next?.tournamentId === nextEventId && knockedOutSteps.next.registrationOpen);
        if (canEnter) {
            void enterTournament(nextEventId);
        }
    }, [enterTournament, knockedOutSteps?.next?.registrationOpen, knockedOutSteps?.next?.tournamentId, scheduleInstances, switchToScheduledEvent]);

    const followBracket = useCallback(() => {
        const liveRound = Number(summary?.currentRound) || 0;
        const finalRound = Number(
            summary?.field?.rounds
            || tournament?.format?.rounds
            || (tournament?.bracketCapacity ? Math.round(Math.log2(tournament.bracketCapacity)) : 8),
        ) || 8;
        setDetailsOpen(false);
        selectRound(['live', 'settling'].includes(tournament?.state) && liveRound > 0 ? liveRound : finalRound);
        setActiveTab('bracket');
    }, [selectRound, summary?.currentRound, summary?.field?.rounds, tournament?.bracketCapacity, tournament?.format?.rounds, tournament?.state]);
    const entryDialogAction = tournamentEntryDialogAction(dialogError?.code);
    const terminalDialog = entryDialogAction === 'diamonds';
    const dialogPrimaryAction = entryDialogAction === 'diamonds'
        ? { label: 'Get Diamonds', onClick: () => router.push('/hub/diamond-store') }
        : entryDialogAction === 'retry'
            ? { label: 'Retry Entry', onClick: () => { setDialogError(null); void enterTournament(); } }
            : entryDialogAction === 'refresh'
                ? { label: 'Refresh Entry Terms', onClick: () => { setDialogError(null); void loadCore(tournamentId, { quiet: true }); } }
                : undefined;

    function renderCenterPane() {
        if (activeTab === 'field') {
            return (
                <TournamentFieldList
                    field={field}
                    loading={loading.field}
                    error={errors.field}
                    query={fieldQuery}
                    onQuery={setFieldQuery}
                    onSearch={() => loadField(0)}
                    onPage={offset => loadField(offset)}
                    onRetry={() => loadField(field?.offset || 0)}
                />
            );
        }
        if (activeTab === 'results') {
            return (
                <TournamentResults results={results} summary={summary} loading={loading.results} error={errors.results} onPage={offset => loadResults(offset)} onRetry={() => loadResults(results?.offset || 0)} />
            );
        }
        if (activeTab === 'championship') {
            return <MonthlyChampionshipPanel />;
        }
        if (activeTab === 'challenges') {
            return <FriendChallengePanel signedIn={signedIn} onSignIn={signIn} />;
        }
        if (activeTab === 'receipt') {
            return (
                <TournamentReceipt
                    receipt={receipt}
                    tournament={tournament}
                    myRun={myRun}
                    loading={loading.receipt}
                    error={errors.receipt}
                    signedIn={signedIn}
                    onSignIn={signIn}
                    onRetry={() => loadReceipt()}
                    onReturnCurrent={viewingHistoricalId ? () => {
                        setViewingHistoricalId(null);
                        setActiveTab('run');
                        void bootstrap();
                    } : null}
                />
            );
        }
        if (activeTab === 'history') {
            return <TournamentHistory history={history} loading={loading.history} error={errors.history} signedIn={signedIn} pending={pending === 'history-receipt'} onSignIn={signIn} onOpenReceipt={openHistoricalReceipt} onPage={offset => loadHistory(offset)} onRetry={() => loadHistory(history?.offset || 0)} />;
        }
        return (
            <>
                {myRun?.entered ? (
                    <TournamentBracketTree
                        tournament={tournament}
                        summary={summary}
                        myRun={myRun}
                        currentMatch={currentMatch}
                        bracket={bracket}
                        session={session}
                        rivalries={pvpRivalries}
                        onSelectRound={selectRound}
                        onJumpToMyMatch={myBracketFocus ? jumpToMyMatch : null}
                    />
                ) : null}
                <TournamentBracketViewport
                    tournamentId={tournamentId}
                    bracket={bracket}
                    summary={summary}
                    myRun={myRun}
                    loading={loading.bracket}
                    error={errors.bracket}
                    round={bracketRound}
                    query={bracketQuery}
                    onQuery={setBracketQuery}
                    onRound={selectRound}
                    onPage={offset => loadBracket(offset)}
                    onRetry={() => loadBracket(bracket?.offset || 0)}
                    focusToken={bracketFocusToken}
                    onJumpToMyMatch={myBracketFocus ? jumpToMyMatch : null}
                />
            </>
        );
    }

    const isMatineeEvent = isMatineeTournament(tournament);
    const slotClock = eventClockLabel(tournament);
    const slotEyebrow = eventEyebrow(tournament);
    const slotTitleShort = isMatineeEvent ? 'Trivia Matinee' : 'Nightly Trivia';
    const slotTitleFull = isMatineeEvent ? 'Trivia Matinee Tournament' : 'Nightly Trivia Tournament';
    const slotConsoleEyebrow = isMatineeEvent ? 'Matinee Tournament' : 'Nightly Tournament';

    const tournamentHelpAction = (
        <TriviaHelpButton
            ariaLabel={isMatineeEvent ? 'Trivia Matinee Tournament Help' : 'Nightly Trivia Tournament Help'}
            eyebrow={slotEyebrow}
            title={isMatineeEvent ? 'About Trivia Matinee Tournaments' : 'About Nightly Trivia Tournaments'}
            subtitle="Server-Timed Single Elimination, Entry And Payouts"
        >
            <HubPageSummary page="trivia-tournaments" />
        </TriviaHelpButton>
    );

    useEffect(() => {
        if (!router.isReady) return;
        captureTriviaReferral(router.query);
    }, [router.isReady, router.query]);

    // Pre-8-PM idle asset warmup for registered players so Round 1 opens cleanly at 8:00:00 PM CT.
    useEffect(() => {
        if (typeof window === 'undefined' || !myRun?.entered || activeQuestion) return undefined;
        const scheduleIdle = typeof window.requestIdleCallback === 'function'
            ? (cb) => window.requestIdleCallback(cb, { timeout: 3000 })
            : (cb) => window.setTimeout(cb, 800);
        const cancelIdle = typeof window.cancelIdleCallback === 'function'
            ? (id) => window.cancelIdleCallback(id)
            : (id) => window.clearTimeout(id);
        const handle = scheduleIdle(() => {
            void import('../../../src/components/trivia/PostSettlementReviewDrawer');
            void import('../../../src/components/trivia/ShareResultCardModal');
        });
        return () => cancelIdle(handle);
    }, [activeQuestion, myRun?.entered]);

    // Live browser tab caption so desktop players in background tabs never miss lock or round start.
    // Writes only when the computed title changes and never resets document.title inside the ticking cleanup
    // (which flickered the tab title every second and clobbered the destination route title on SPA navigation).
    const finalTableStingPlayedRef = useRef('');
    useEffect(() => {
        if (!tournamentId || !myRun?.entered || tournament?.state !== 'live') return;
        const liveRoundNumber = Number(myRun?.current?.roundNumber || summary?.currentRound || tournament?.currentRound || 0);
        const totalRounds = Number(
            summary?.field?.rounds
            || tournament?.format?.rounds
            || (tournament?.bracketCapacity ? Math.round(Math.log2(tournament.bracketCapacity)) : 0),
        );
        if (totalRounds >= 2 && liveRoundNumber >= totalRounds) {
            const stingKey = `${tournamentId}:${liveRoundNumber}`;
            if (finalTableStingPlayedRef.current !== stingKey) {
                finalTableStingPlayedRef.current = stingKey;
                try { playFinalTableSting(); } catch { /* audio optional */ }
            }
        }
    }, [myRun?.current?.roundNumber, myRun?.entered, summary?.currentRound, summary?.field?.rounds, tournament?.bracketCapacity, tournament?.currentRound, tournament?.format?.rounds, tournament?.state, tournamentId]);

    useEffect(() => {
        if (typeof document === 'undefined') return undefined;
        const liveRoundNumber = Number(myRun?.current?.roundNumber || summary?.currentRound || tournament?.currentRound || 0);
        const baseTitle = `${slotTitleFull} | Smarter.Poker`;
        let nextTitle = baseTitle;
        if (activeQuestion && liveRoundNumber > 0) {
            nextTitle = `Round ${liveRoundNumber} Live | ${slotTitleShort}`;
        } else if (viewState === 'settling') {
            nextTitle = `Settling Round | ${slotTitleShort}`;
        } else if (viewState === 'champion') {
            nextTitle = `Champion! | ${slotTitleShort}`;
        } else if (nowMs > 0 && tournament?.startsAt && ['registration', 'scheduled'].includes(tournament.state)) {
            const diffSec = Math.max(0, Math.floor((Date.parse(tournament.startsAt) - nowMs) / 1000));
            if (diffSec > 0 && diffSec <= 3600) {
                const mm = String(Math.floor(diffSec / 60)).padStart(2, '0');
                const ss = String(diffSec % 60).padStart(2, '0');
                nextTitle = `(${mm}:${ss}) ${slotTitleShort} | Smarter.Poker`;
            }
        }
        if (document.title !== nextTitle) {
            document.title = nextTitle;
        }
        return undefined;
    }, [activeQuestion, myRun?.current?.roundNumber, nowMs, slotTitleFull, slotTitleShort, summary?.currentRound, tournament?.currentRound, tournament?.startsAt, tournament?.state, viewState]);

    const sharedRoundNum = typeof router.query?.round === 'string' ? Number.parseInt(router.query.round, 10) : NaN;
    const isSharedInvite = router.query?.ref === 'trivia_invite';
    const dynamicOgTitle = Number.isInteger(sharedRoundNum) && sharedRoundNum >= 1 && sharedRoundNum <= 9
        ? `${slotTitleShort} Round ${sharedRoundNum} Bracket`
        : isSharedInvite
            ? 'Join Me At 1 PM Matinee & 8 PM Nightly CT Poker Trivia'
            : '1 PM Matinee & 8 PM Nightly CT Poker Trivia Tournaments';
    const dynamicOgBadge = isMatineeEvent ? '1+PM+CT+MATINEE' : '1+PM+%26+8+PM+CT';
    const dynamicOgImage = `https://smarter.poker/api/og/tool-card?tool=trivia&badge=${dynamicOgBadge}&title=${encodeURIComponent(dynamicOgTitle)}&subtitle=${encodeURIComponent('First Event Free | 100 Diamonds Bracket | 1 PM Matinee & 8 PM Nightly CT')}`;

    // Club Nights owns its own schedule and authorization. A public bracket
    // loading, ending or failing must not cover a club invite or reset its run.
    const showClubNights = activeTab === 'club-nights' && !activeQuestion;
    return (
        <TriviaErrorBoundary pageName="Tournaments">
            <PageTransition>
                <SEOHead
                    title="Poker Trivia: 1 PM Matinee, 8 PM Nightly CT"
                    description="Smarter.Poker Trivia Tournaments Run Daily At 1 PM Matinee And 8 PM Nightly Central With Server-Timed Rounds, Full 256-Seat Brackets, Exact Diamond Terms, And Verifiable Settlement Receipts."
                    canonical={PAGE_PATH}
                    ogImage={dynamicOgImage}
                    calendarUrl="https://smarter.poker/api/trivia/nightly-calendar.ics"
                />
                <HubPageSummarySchema page="trivia-tournaments" />
                <div ref={pageRootRef} className="smarterdesign trivia-console-standalone trivia-tournaments-page" data-trivia-surface="tournaments" data-game-state={activeQuestion ? 'playing' : viewState}>
                    <UniversalHeader pageDepth={2} />
                    {showClubNights ? (
                        <main className="tt-shell" aria-labelledby="tt-club-nights-title">
                            <ClubTriviaNightsPanel
                                signedIn={signedIn}
                                onSignIn={signIn}
                                onTournaments={() => { setDetailsOpen(false); setActiveTab('run'); }}
                            />
                        </main>
                    ) : (
                    <main className="tt-shell" aria-labelledby="trivia-tournaments-title">
                        {pageState === 'loading' ? (
                            <TriviaConsole eyebrow="Trivia Bracket" title="Trivia Tournament" titleAs="h1" titleId="trivia-tournaments-title" subtitle="1 PM Matinee & 8 PM Nightly CT" pill="Loading" pillInk="muted" headerAction={tournamentHelpAction}>
                                <TournamentDeskSkeleton />
                            </TriviaConsole>
                        ) : null}

                        {pageState === 'error' ? (
                            <TriviaConsole
                                eyebrow="Trivia Bracket"
                                title="Tournament Unavailable"
                                titleAs="h1"
                                titleId="trivia-tournaments-title"
                                subtitle="No Entry Was Changed"
                                pill={online ? 'Retry' : 'Offline'}
                                pillInk="red"
                                headerAction={tournamentHelpAction}
                                secondaryAction={{ label: 'Back To Trivia', onClick: () => router.push('/hub/trivia') }}
                                primaryAction={{ label: 'Retry', onClick: () => bootstrap() }}
                            >
                                <TournamentStateBanner title={online ? 'Tournament Desk Did Not Answer' : 'Reconnect To Resume'} message={pageError} tone="red" role="alert" />
                            </TriviaConsole>
                        ) : null}

                        {pageState === 'ready' && !tournament ? (
                            <TriviaConsole
                                eyebrow="Trivia Bracket"
                                title="No Tournament Published"
                                titleAs="h1"
                                titleId="trivia-tournaments-title"
                                subtitle="1 PM Matinee & 8 PM Nightly CT"
                                pill="No Event"
                                pillInk="muted"
                                headerAction={tournamentHelpAction}
                                primaryAction={{ label: 'Refresh Schedule', onClick: () => bootstrap() }}
                            >
                                <ResponsiveModeArt art={TRIVIA_INTRO_ART_TOURNAMENTS} priority />
                                <TournamentStateBanner title="No Event In This Schedule Window" message="The Server Has Not Published A Nightly Tournament Yet. No Entry Or Diamond Hold Was Created." tone="muted" />
                                <ClubTriviaNightsPanel signedIn={signedIn} onSignIn={signIn} />
                            </TriviaConsole>
                        ) : null}

                        {pageState === 'ready' && tournament && activeQuestion ? (
                            <TriviaConsole
                                eyebrow={slotConsoleEyebrow}
                                title={`Round ${myRun?.current?.roundNumber || summary?.currentRound || 1}`}
                                titleAs="h1"
                                titleId="trivia-tournaments-title"
                                subtitle={`Question ${activeQuestion.position} Of ${session?.questionCount || tournament.format?.questionsPerRound || ''}`}
                                pill={roundSecondsLeft !== null ? `Round ${formatCountdown(roundSecondsLeft)}` : 'Round Live'}
                                pillInk={roundSecondsLeft !== null && roundSecondsLeft <= 30 ? 'red' : 'blue'}
                                headerAction={tournamentHelpAction}
                            >
                                <TriviaNetworkBanner />
                                {!online ? <TournamentStateBanner title="Connection Lost" message="Your Answer State Remains On The Server. Reconnect And Resume Before Sending Another Action." tone="red" role="alert" /> : null}
                                {queuedOfflineAnswer ? (
                                    <div data-offline-answer-queued="true">
                                        <TournamentStateBanner
                                            title="Reconnecting - Answer Queued"
                                            message="Your Selected Answer Is Safely Queued And Will Submit Automatically The Moment Your Connection Returns."
                                            tone="blue"
                                            role="status"
                                        />
                                    </div>
                                ) : null}
                                <TournamentQuestionStage
                                    session={session}
                                    question={activeQuestion}
                                    secondsLeft={questionSeconds}
                                    selected={selectedAnswer}
                                    pending={Boolean(pending)}
                                    syncing={answerSyncing}
                                    error={playError}
                                    onAnswer={submitAnswer}
                                    onSkip={() => submitAnswer(-1)}
                                    onFinish={finishRound}
                                    onRetry={refreshSession}
                                    opponentPulse={opponentPulse}
                                    feedback={answerFeedback && answerFeedback.questionId === activeQuestion.id ? answerFeedback : null}
                                    shotClockSeconds={Number(tournament.format?.shotClockSeconds) || 20}
                                />
                            </TriviaConsole>
                        ) : null}

                        {pageState === 'ready' && tournament && !activeQuestion ? (
                            <TriviaConsole
                                eyebrow={eventEyebrow(tournament)}
                                title={title}
                                titleAs="h1"
                                titleId="trivia-tournaments-title"
                                subtitle="Server-Timed Single Elimination"
                                pill={viewState.replace(/-/g, ' ')}
                                pillInk={['open', 'entered', 'advance', 'champion', 'paid', 'refunded'].includes(viewState) ? 'green' : ['cancelled', 'refund', 'eliminated'].includes(viewState) ? 'red' : 'blue'}
                                headerAction={tournamentHelpAction}
                            >
                                <TriviaNetworkBanner />
                                <RoundOpenLiveToast
                                    signedIn={signedIn}
                                    tournamentId={tournamentId}
                                    tournamentState={tournament?.state}
                                    myRun={myRun}
                                    activeQuestion={activeQuestion}
                                    session={session}
                                    nowMs={nowMs}
                                    pending={pending}
                                    onPlayRound={() => {
                                        setDetailsOpen(false);
                                        setActiveTab('run');
                                        void openOrResume('open');
                                    }}
                                />
                                <TournamentEventSwitcher
                                    instances={scheduleInstances}
                                    selectedId={tournamentId}
                                    nowMs={nowMs}
                                    disabled={Boolean(pending)}
                                    onSelect={switchToScheduledEvent}
                                />
                                <NightlySpectatorBanner
                                    tournament={tournament}
                                    summary={summary}
                                    myRun={myRun}
                                    featuredMatchups={spectatorMatchups.length > 0 ? spectatorMatchups : (bracket?.items || []).slice(0, 4)}
                                    followCandidates={bracket?.items || []}
                                    champion={summary?.result?.champion || null}
                                    nowMs={nowMs}
                                    realtimeConnected={realtimeSync.connected}
                                    onWatchRound={(round) => {
                                        selectRound(round);
                                        setActiveTab('bracket');
                                    }}
                                />
                                {tournament?.state === 'live' ? (
                                    <WatchFinalSpectatorPanel
                                        tournament={tournament}
                                        summary={summary}
                                        myRun={myRun}
                                        matchups={spectatorMatchups.length > 0 ? spectatorMatchups : (bracket?.items || []).slice(0, 4)}
                                        nowMs={nowMs}
                                        onWatchRound={(round) => {
                                            selectRound(round);
                                            setActiveTab('bracket');
                                        }}
                                    />
                                ) : null}
                                {!online ? <TournamentStateBanner title="Connection Lost" message="Displayed Tournament Data May Be Stale. Reconnect Before Entering Or Playing." tone="red" role="alert" /> : null}
                                {errors.core ? <TournamentStateBanner title="Run Refresh Delayed" message={errors.core} tone="red" role="alert" action={{ label: 'Retry Run', onClick: () => loadCore(tournamentId, { quiet: true }) }} /> : null}
                                {playError ? (
                                    <TournamentStateBanner
                                        title="Round Not Opened Yet"
                                        message={playError}
                                        tone="red"
                                        role="alert"
                                        action={myRun?.current?.phase === 'playing'
                                            ? { label: pending === 'play' ? 'Opening Your Questions' : 'Play Round Now', onClick: () => { void openOrResume('open'); } }
                                            : { label: 'Refresh From Server', onClick: () => loadCore(tournamentId, { quiet: true }) }}
                                    />
                                ) : null}
                                {!walkthroughDismissed ? (
                                    <section
                                        data-nightly-walkthrough="true"
                                        aria-label={`How ${slotTitleShort} Works`}
                                        style={{
                                            marginBottom: '12px',
                                            padding: '12px 14px',
                                            border: '1px solid #86daff',
                                            borderRadius: '8px',
                                            background: '#0a1829',
                                            display: 'flex',
                                            flexDirection: 'column',
                                            gap: '8px',
                                        }}
                                    >
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                            <strong style={{ color: '#f2f7ff', fontSize: '0.92rem' }}>{`How ${slotTitleShort} Works (3 Steps)`}</strong>
                                            <button
                                                type="button"
                                                onClick={dismissWalkthrough}
                                                style={{
                                                    minHeight: '44px',
                                                    padding: '6px 12px',
                                                    border: '1px solid #445e77',
                                                    borderRadius: '6px',
                                                    background: '#050607',
                                                    color: '#86daff',
                                                    fontSize: '0.82rem',
                                                    fontWeight: 700,
                                                    cursor: 'pointer',
                                                }}
                                            >
                                                Got It
                                            </button>
                                        </div>
                                        <ol style={{ margin: 0, paddingLeft: '18px', color: '#bdd0e2', fontSize: '0.85rem', lineHeight: 1.45 }}>
                                            <li>{`Enter Before ${slotClock} (First Event Free For New Accounts, Then 100 Diamonds).`}</li>
                                            <li>{`Stay On This Page At ${slotClock}: Each 5-Minute Round Opens Automatically And Sends A Push Alert.`}</li>
                                            <li>Top 8 Split The Prize Pool; Tied Scores Are Decided By Faster Total Answer Time.</li>
                                        </ol>
                                    </section>
                                ) : null}
                                {/* Stage: on desktop the deck and Event Ledger hold one column and the
                                    open view the other; on phones it dissolves and the deck leads. */}
                                <div className="tt-stage" data-tournament-stage="true">
                                <TournamentCommandDeck
                                    tournament={tournament}
                                    summary={summary}
                                    myRun={myRun}
                                    receipt={receipt}
                                    viewState={viewState}
                                    nowMs={nowMs}
                                    signedIn={signedIn}
                                    pending={pending}
                                    onEnter={enterTournament}
                                    onSignIn={signIn}
                                    onPlay={() => { void openOrResume('open'); }}
                                    detailsOpen={detailsOpen}
                                    onToggleDetails={() => setDetailsOpen(open => !open)}
                                />
                                <NightlyAttendanceStreak
                                    signedIn={signedIn}
                                    nowMs={nowMs}
                                    entered={Boolean(myRun?.entered || tournament.viewer?.entered)}
                                />
                                {viewState === 'closed' && !myRun?.entered && !tournament.viewer?.entered ? (
                                    <NightlyLateArrivalCard
                                        tournament={tournament}
                                        signedIn={signedIn}
                                        onSignIn={signIn}
                                        onWatchLive={() => { setDetailsOpen(false); setActiveTab('bracket'); }}
                                        onOpenEvent={switchToScheduledEvent}
                                    />
                                ) : null}
                                {viewState === 'entered' && tournament
                                    ? <NightlyEnteredAlertPrompt tournamentId={tournamentId} tournament={tournament} />
                                    : (viewState === 'entered' ? <NightlyEnteredAlertPrompt tournamentId={tournamentId} /> : null)}
                                {knockedOutSteps ? (
                                    <NightlyKnockedOutNextSteps
                                        steps={knockedOutSteps}
                                        signedIn={signedIn}
                                        onSignIn={signIn}
                                        onFollowBracket={followBracket}
                                        onShare={canShareResult ? () => setShareCardOpen(true) : null}
                                        onEnterNext={enterNextTournament}
                                        pvpEnabled={pvpEnabled}
                                        authState={authLoading ? 'loading' : signedIn ? 'authenticated' : 'signed-out'}
                                        accountKey={user?.id || null}
                                    />
                                ) : null}
                                {!knockedOutSteps && pvpEnabled && nightlyPvpShortcutVisible(viewState) ? <NightlyPvpShortcut /> : null}
                                {!myRun?.entered && !tournament.viewer?.entered ? <ResponsiveModeArt art={TRIVIA_INTRO_ART_TOURNAMENTS} priority /> : null}
                                <div className="tt-console-grid" data-active-tab={activeTab} data-details-open={detailsOpen ? 'true' : 'false'}>
                                    <TournamentEventLedger
                                        tournament={tournament}
                                        summary={summary}
                                        nowMs={nowMs}
                                        onReminder={() => downloadCalendarReminder(tournament)}
                                        reminderSlot={(
                                            <NightlyReminderButton
                                                tournamentId={tournamentId}
                                                tournament={tournament}
                                                signedIn={signedIn}
                                                entered={Boolean(myRun?.entered || tournament?.viewer?.entered)}
                                                onSignIn={signIn}
                                            />
                                        )}
                                    />
                                    <TournamentTabs value={activeTab} onChange={(tab) => { setDetailsOpen(false); setActiveTab(tab); }} />
                                    <div className="tt-center">{renderCenterPane()}</div>
                                    <TournamentMyRun
                                        tournament={tournament}
                                        summary={summary}
                                        myRun={myRun}
                                        receipt={receipt}
                                        currentMatch={currentMatch}
                                        nowMs={nowMs}
                                        signedIn={signedIn}
                                        pending={pending}
                                        onEnter={enterTournament}
                                        onSignIn={signIn}
                                        onPlay={() => { void openOrResume('open'); }}
                                        opponentPulse={opponentPulse}
                                        postRoundRecap={postRoundRecap}
                                        eliminationLeak={eliminationLeak}
                                        myBracketFocus={myBracketFocus}
                                        onJumpToMyMatch={myBracketFocus ? jumpToMyMatch : null}
                                        onReviewSession={setReviewSessionId}
                                         onWatchFinalTable={() => {
                                            const finalRound = Number(
                                                summary?.field?.rounds
                                                || tournament?.format?.rounds
                                                || (tournament?.bracketCapacity ? Math.round(Math.log2(tournament.bracketCapacity)) : 8),
                                            ) || 8;
                                            selectRound(finalRound);
                                            setActiveTab('bracket');
                                        }}
                                        roadToFinalSlot={
                                            activeTab === 'run'
                                            && myRun?.entered
                                            && ['live', 'settling', 'settled'].includes(tournament?.state) ? (
                                                <details className="tt-run-road" data-run-road-to-final="true">
                                                    <summary className="tt-run-road__summary">My Road To The Final</summary>
                                                    <div className="tt-run-road__body">
                                                        <TournamentBracketTree
                                                            tournament={tournament}
                                                            summary={summary}
                                                            myRun={myRun}
                                                            currentMatch={currentMatch}
                                                            bracket={bracket}
                                                            session={session}
                                                            rivalries={pvpRivalries}
                                                            onSelectRound={selectRound}
                                                            onJumpToMyMatch={myBracketFocus ? jumpToMyMatch : null}
                                                        />
                                                    </div>
                                                </details>
                                            ) : null
                                        }
                                    />
                                </div>
                                </div>
                                {tournament?.state === 'settled' ? (
                                    <div style={{ marginTop: '12px' }}>
                                        <TournamentHighlightsCard
                                            tournamentId={tournamentId}
                                            settled
                                        />
                                    </div>
                                ) : null}
                                {signedIn && (canShareResult || reviewableHistoryRounds.length > 0) ? (
                                    <div className="tt-actions" style={{ marginTop: '12px', display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                                        {canShareResult ? (
                                            <TriviaGlassAction
                                                label="Share Result Card"
                                                ink="blue"
                                                onClick={() => setShareCardOpen(true)}
                                            />
                                        ) : null}
                                        {reviewableHistoryRounds.map((row, idx) => (
                                            <TriviaGlassAction
                                                key={row.matchupId || row.sessionId || idx}
                                                label={reviewableHistoryRounds.length > 1
                                                    ? `Review Round ${row.roundNumber || idx + 1} Questions`
                                                    : 'Review Settled Questions'}
                                                ink="blue"
                                                onClick={() => setReviewSessionId(row.sessionId)}
                                            />
                                        ))}
                                    </div>
                                ) : null}
                            </TriviaConsole>
                        ) : null}
                    </main>
                    )}
                </div>
                <ShareResultCardModal
                    open={shareCardOpen && canShareResult}
                    onClose={() => setShareCardOpen(false)}
                    mode="tournaments"
                    score={Number(myRun?.entrant?.matchesWon ?? myRun?.history?.filter?.(r => r?.result === 'won' || r?.result === 'bye')?.length ?? 0)}
                    total={Number(summary?.field?.rounds || myRun?.history?.length || 0)}
                    diamonds={Number(receipt?.payout?.amount || 0)}
                    player={myRun?.entrant?.displayName || user?.user_metadata?.username || 'Tournament Player'}
                    shareUrl="https://smarter.poker/hub/trivia/tournaments"
                    sessionId={settledShareSessionId}
                    tournamentId={tournament?.tournamentId || tournamentId || null}
                    entryId={myRun?.entrant?.entrantId || tournament?.viewer?.entrantId || null}
                />
                <PostSettlementReviewDrawer
                    open={Boolean(reviewSessionId)}
                    onClose={() => setReviewSessionId('')}
                    sessionId={reviewSessionId}
                    title="Tournament Round Review"
                />
                {pageState === 'ready' && tournament ? (
                    <RoundStartSplash current={myRun?.current || null} nowMs={nowMs} hasQuestion={Boolean(activeQuestion)} />
                ) : null}
                {celebrationOpen ? (
                    <TournamentCelebration
                        tournament={tournament}
                        myRun={myRun}
                        receipt={receipt}
                        viewState={viewState}
                        onClose={() => setCelebrationKey('')}
                        onShare={canShareResult ? () => { setCelebrationKey(''); setShareCardOpen(true); } : null}
                    />
                ) : null}
                <TriviaConsoleDialog
                    open={recapDialogOpen}
                    onClose={() => setRecapDialogKey('')}
                    eyebrow={slotConsoleEyebrow}
                    title={postRoundRecap ? `Round ${postRoundRecap.roundNumber} Recap` : 'Round Recap'}
                    pill={postRoundRecap?.resultLabel || 'Recap'}
                    pillInk={postRoundRecap?.resultInk || 'blue'}
                    primaryAction={{ label: 'Continue', onClick: () => setRecapDialogKey('') }}
                >
                    {recapDialogOpen ? (
                        <div className="trivia-tournaments-page tt-recap-dialog">
                            <RoundRecapPanel
                                recap={postRoundRecap}
                                myRun={myRun}
                                nowMs={nowMs}
                                onReviewSession={(sessionId) => { setRecapDialogKey(''); setReviewSessionId(sessionId); }}
                                onViewBracket={myBracketFocus ? () => { setRecapDialogKey(''); jumpToMyMatch(); } : null}
                            />
                        </div>
                    ) : null}
                </TriviaConsoleDialog>
                <TriviaConsoleDialog
                    open={Boolean(dialogError)}
                    onClose={() => setDialogError(null)}
                    eyebrow={slotConsoleEyebrow}
                    title={terminalDialog ? 'Not Enough Diamonds' : 'Entry Not Completed'}
                    pill="No Charge"
                    pillInk="red"
                    secondaryAction={{ label: 'Close', onClick: () => setDialogError(null) }}
                    primaryAction={dialogPrimaryAction}
                >
                    <p className="trivia-console-copy tc-ink--red" role="alert">{dialogError?.message}</p>
                    <p className="trivia-console-copy tc-ink--muted">A Failed Or Duplicate Request Never Creates A Second Tournament Charge.</p>
                </TriviaConsoleDialog>
                <TriviaKeyboardShortcutsModal />
            </PageTransition>
        </TriviaErrorBoundary>
    );
}
