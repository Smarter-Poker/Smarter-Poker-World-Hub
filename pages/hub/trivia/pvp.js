import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SEOHead from '../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import TriviaErrorBoundary from '../../../src/components/trivia/TriviaErrorBoundary';
import TriviaHelpButton from '../../../src/components/trivia/TriviaHelpButton';
import TriviaNetworkBanner from '../../../src/components/trivia/TriviaNetworkBanner';
import FriendChallengePanel from '../../../src/components/trivia/FriendChallengePanel';
import PvpCompetitiveExperience from '../../../src/components/trivia/pvp/PvpCompetitiveExperience';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import { HubPageSummarySchema } from '../../../src/components/seo/HubPageSummary';
import { useAvatar } from '../../../src/contexts/AvatarContext';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import useTriviaRealtimeSync from '../../../src/hooks/useTriviaRealtimeSync';
import { getFreshAccessToken } from '../../../src/lib/authUtils';
import { eloTierInk } from '../../../src/lib/trivia/integrityAndElo.mjs';
import { triviaPvpPageReleaseResult } from '../../../src/lib/trivia/pvpReleaseControl.mjs';
import { VALID_CHALLENGE_STAKES } from '../../../src/lib/trivia/socialGrowthHelpers.mjs';

const CHALLENGE_CODE_RE = /^[A-Z0-9]{6,16}$/;
const PVP_REALTIME_EVENTS = ['match_update', 'ticket_update', 'state_update', 'settlement_update'];
const TriviaKeyboardShortcutsModal = dynamic(
    () => import('../../../src/components/trivia/TriviaKeyboardShortcutsModal'),
    { ssr: false },
);

// The route remains private until both the Phase 5 database contract and its
// server release flag are enabled. Horse eligibility has its own independent
// flag and is shown exactly as the server exposes it.
export function getServerSideProps({ res } = {}) {
    return triviaPvpPageReleaseResult(process.env, res);
}

function formatExactElo(value) {
    const num = Number(value);
    return Number.isFinite(num) ? Math.round(num).toLocaleString('en-US') : '1,200';
}

function formatExactCount(value) {
    const num = Number(value);
    return Number.isFinite(num) ? Math.max(0, Math.round(num)).toLocaleString('en-US') : '0';
}

function PvpEloHeaderBadge({ rating, loading, realtimeActive = false, realtimeConnected = false }) {
    if (loading && !rating) {
        return (
            <section className="trivia-pvp-elo-banner" aria-label="Your PvP Elo Rating">
                <div className="trivia-pvp-elo-banner__meta">
                    <span className="tc-label">Ranked PvP Elo</span>
                    {' '}
                    <strong className="trivia-pvp-elo-banner__score">Loading Rating</strong>
                </div>
            </section>
        );
    }
    if (!rating) return null;
    const rawTierInk = eloTierInk(rating.tier);
    const tierInk = rawTierInk === 'gold' ? 'blue' : rawTierInk;
    const recordLabel = rating.gamesPlayed > 0
        ? `${formatExactCount(rating.wins)}W / ${formatExactCount(rating.losses)}L / ${formatExactCount(rating.ties)}T`
        : 'Unrated';

    return (
        <section className="trivia-pvp-elo-banner" aria-label="Your PvP Elo Rating" data-elo-tier={rating.tier}>
            <div className="trivia-pvp-elo-banner__meta">
                <span className="tc-label trivia-pvp-elo-banner__label">Ranked PvP Elo</span>
                {' '}
                <span className={`trivia-pvp-elo-badge tc-ink--${tierInk}`}>{rating.tier}</span>
                {' '}
                <strong className="trivia-pvp-elo-banner__score">{formatExactElo(rating.elo)} Elo</strong>
                {Number.isInteger(rating.rank) && rating.rank > 0 ? (
                    <>
                        {' '}
                        <span className="trivia-pvp-elo-banner__detail" data-elo-rank={rating.rank}>
                            Rank #{formatExactCount(rating.rank)}
                        </span>
                    </>
                ) : null}
                {' '}
                <span className="trivia-pvp-elo-banner__detail">Peak {formatExactElo(rating.peakElo)}</span>
                {' '}
                <span className="trivia-pvp-elo-banner__detail">Record {recordLabel}</span>
                {realtimeActive ? (
                    <>
                        {' '}
                        <span
                            className={`trivia-pvp-elo-badge ${realtimeConnected ? 'tc-ink--green' : 'tc-ink--silver'}`}
                            data-realtime-sync={realtimeConnected ? 'connected' : 'fallback'}
                        >
                            {realtimeConnected ? 'Realtime Live' : 'Polling Sync'}
                        </span>
                    </>
                ) : null}
            </div>
            {' '}
            <Link href="/hub/trivia/leaderboard?board=pvp_elo" className="tc-word trivia-pvp-elo-link">
                PvP Elo Leaderboard
            </Link>
        </section>
    );
}

export default function PvPPage({ pvpHorsesEnabled = false }) {
    useTrainingBus('trivia-pvp');
    const router = useRouter();
    const { user, loading } = useAvatar();
    const [matchActive, setMatchActive] = useState(false);
    const [ratingVersion, setRatingVersion] = useState(0);
    const [viewerRating, setViewerRating] = useState(null);
    const [preMatchRating, setPreMatchRating] = useState(null);
    const [ratingLoading, setRatingLoading] = useState(false);
    const [pairedToast, setPairedToast] = useState(null);
    const viewerRatingRef = useRef(null);
    const lastPairedToastMatchRef = useRef(null);
    const [syncContext, setSyncContext] = useState({
        active: false,
        state: 'idle',
        ticketId: null,
        matchId: null,
        basePollMs: null,
        heartbeatSeconds: null,
    });
    const [realtimeEventCount, setRealtimeEventCount] = useState(0);
    const [activeChallenge, setActiveChallenge] = useState(null);
    const [pairedMatchId, setPairedMatchId] = useState(null);
    const [settledMatch, setSettledMatch] = useState(null);
    const [settledSessionId, setSettledSessionId] = useState('');
    const [rematchDraft, setRematchDraft] = useState(null);
    const [rematchStake, setRematchStake] = useState(null);
    const friendChallengeDockRef = useRef(null);

    const challengeCode = useMemo(() => {
        const raw = typeof router.query?.challenge === 'string'
            ? router.query.challenge.trim().toUpperCase()
            : '';
        return CHALLENGE_CODE_RE.test(raw) ? raw : '';
    }, [router.query?.challenge]);

    const queryStake = useMemo(() => {
        const parsed = Number(router.query?.stake);
        return Number.isInteger(parsed) && VALID_CHALLENGE_STAKES.includes(parsed) ? parsed : null;
    }, [router.query?.stake]);

    const preferredStake = activeChallenge?.stakeAmount ?? rematchStake ?? queryStake ?? null;

    const handleRealtimePush = useCallback(() => {
        setRealtimeEventCount((count) => count + 1);
    }, []);

    // Keep trivia:pvp:user:${user.id} subscribed whenever signed in on /hub/trivia/pvp
    // (including idle) so a waiting challenger immediately wakes when their friend accepts.
    const realtimeChannelName = useMemo(() => {
        if (!user?.id) return null;
        if (syncContext.active && syncContext.matchId) return `trivia:pvp:match:${syncContext.matchId}`;
        if (syncContext.active && syncContext.ticketId) return `trivia:pvp:ticket:${syncContext.ticketId}`;
        return `trivia:pvp:user:${user.id}`;
    }, [syncContext.active, syncContext.matchId, syncContext.ticketId, user?.id]);

    const fallbackPollMs = syncContext.basePollMs || 2000;
    const connectedPollMs = useMemo(() => {
        if (syncContext.state === 'searching') {
            return Math.max(500, Math.min(fallbackPollMs, 2000));
        }
        return Math.min(Math.max(fallbackPollMs * 3, 6000), 10000);
    }, [fallbackPollMs, syncContext.state]);

    const realtimeSync = useTriviaRealtimeSync({
        channelName: realtimeChannelName,
        enabled: Boolean(user?.id && realtimeChannelName),
        broadcastEvents: PVP_REALTIME_EVENTS,
        fallbackPollMs,
        connectedPollMs,
        onSync: handleRealtimePush,
    });

    const handleMatchActiveChange = useCallback((isActive) => {
        const active = Boolean(isActive);
        setMatchActive(active);
        if (active) {
            if (viewerRatingRef.current) {
                setPreMatchRating(viewerRatingRef.current);
            }
            setSettledMatch(null);
            setSettledSessionId('');
            setRematchDraft(null);
        }
    }, []);

    const handleClearRematchDraft = useCallback(() => {
        setRematchDraft(null);
    }, []);

    const handleRequestRematch = useCallback((request = null) => {
        if (!request || typeof request !== 'object') return;
        const parsedStake = Number(request.stake);
        const validStake = Number.isInteger(parsedStake) && VALID_CHALLENGE_STAKES.includes(parsedStake)
            ? parsedStake
            : null;
        if (validStake) {
            setRematchStake(validStake);
        }
        // A new entry at a chosen stake never drafts a direct Friend Challenge.
        if (request.openEntry) {
            setRematchDraft(null);
            return;
        }
        const opponentName = typeof request.opponentName === 'string' ? request.opponentName.trim() : '';
        if (!opponentName || opponentName.toLowerCase() === 'smarter horse') {
            setRematchDraft(null);
            return;
        }
        setRematchDraft({
            stake: validStake ?? 25,
            matchId: typeof request.matchId === 'string' && request.matchId.trim() ? request.matchId.trim() : null,
            opponentId: typeof request.opponentId === 'string' && request.opponentId.trim() ? request.opponentId.trim() : null,
            opponentName,
            requestedAt: Date.now(),
        });
        if (typeof window !== 'undefined') {
            window.requestAnimationFrame(() => {
                friendChallengeDockRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
            });
        }
    }, []);

    const handleMatchSettled = useCallback((settledInfo = null) => {
        setRatingVersion((count) => count + 1);
        if (settledInfo && typeof settledInfo === 'object') {
            setSettledMatch(settledInfo.match || null);
            setSettledSessionId(settledInfo.sessionId || settledInfo.match?.mySessionId || '');
        }
    }, []);

    const handleSyncContextChange = useCallback((nextContext) => {
        setSyncContext((prev) => {
            if (
                prev.active === nextContext.active
                && prev.state === nextContext.state
                && prev.ticketId === nextContext.ticketId
                && prev.matchId === nextContext.matchId
                && prev.basePollMs === nextContext.basePollMs
                && prev.heartbeatSeconds === nextContext.heartbeatSeconds
            ) {
                return prev;
            }
            return nextContext;
        });
    }, []);

    const handleChallengeLoaded = useCallback(({ challenge, pvpHandoff } = {}) => {
        if (!challenge) return;
        const resolvedMatchId = pvpHandoff?.matchId || challenge.matchId || null;
        const nextChallenge = {
            ...challenge,
            matchId: resolvedMatchId,
            pvpHandoff: pvpHandoff || challenge.pvpHandoff || null,
        };
        setActiveChallenge((prev) => {
            if (
                prev?.challengeCode === nextChallenge.challengeCode
                && prev?.status === nextChallenge.status
                && prev?.matchId === nextChallenge.matchId
            ) {
                return prev;
            }
            return nextChallenge;
        });
        if (resolvedMatchId) {
            setPairedMatchId(resolvedMatchId);
        }
        if (resolvedMatchId || pvpHandoff?.paired) {
            setRealtimeEventCount((count) => count + 1);
            const toastKey = resolvedMatchId || nextChallenge.challengeCode || 'paired';
            if (lastPairedToastMatchRef.current !== toastKey) {
                lastPairedToastMatchRef.current = toastKey;
                setPairedToast({
                    code: nextChallenge.challengeCode || '',
                    stakeAmount: nextChallenge.stakeAmount ?? pvpHandoff?.stakeAmount ?? null,
                    matchId: resolvedMatchId,
                    message: 'Rematch Accepted - Loading Your Live Direct Duel Now.',
                });
            }
        }
    }, []);

    const handleChallengeAccepted = useCallback(({ challenge, pvpHandoff, stakeAmount, challengeCode: acceptedCode, matchId } = {}) => {
        if (challenge || pvpHandoff) {
            const resolvedMatchId = matchId || pvpHandoff?.matchId || challenge?.matchId || null;
            const isPaired = Boolean(pvpHandoff?.paired || resolvedMatchId);
            const resolvedCode = acceptedCode || challenge?.challengeCode || pvpHandoff?.challengeCode || '';
            const resolvedStake = stakeAmount ?? challenge?.stakeAmount ?? pvpHandoff?.stakeAmount ?? null;
            setActiveChallenge({
                ...(challenge || {}),
                challengeCode: resolvedCode,
                stakeAmount: resolvedStake,
                matchId: resolvedMatchId,
                pvpHandoff: pvpHandoff || challenge?.pvpHandoff || null,
            });
            if (resolvedMatchId) {
                setPairedMatchId(resolvedMatchId);
            }
            if (isPaired) {
                setRealtimeEventCount((count) => count + 1);
                const toastKey = resolvedMatchId || resolvedCode || 'paired';
                if (lastPairedToastMatchRef.current !== toastKey) {
                    lastPairedToastMatchRef.current = toastKey;
                    setPairedToast({
                        code: resolvedCode,
                        stakeAmount: resolvedStake,
                        matchId: resolvedMatchId,
                        message: 'Direct Duel Accepted - Entering Live Match Now.',
                    });
                }
            }
        }
    }, []);

    const handleChallengeSignIn = useCallback(() => {
        const target = typeof router.asPath === 'string' && router.asPath.startsWith('/hub/trivia/pvp')
            ? router.asPath
            : (challengeCode
                ? `/hub/trivia/pvp?challenge=${encodeURIComponent(challengeCode)}`
                : '/hub/trivia/pvp');
        void router.push(`/auth/login?redirect=${encodeURIComponent(target)}`);
    }, [challengeCode, router]);

    useEffect(() => {
        // Unconditionally clear all account-scoped PvP page state on sign-out AND A->B account switch.
        setActiveChallenge(null);
        setMatchActive(false);
        setSyncContext({
            active: false,
            state: 'idle',
            ticketId: null,
            matchId: null,
            basePollMs: null,
            heartbeatSeconds: null,
        });
        setPairedMatchId(null);
        setSettledMatch(null);
        setSettledSessionId('');
        setRematchDraft(null);
        setRematchStake(null);
        setPreMatchRating(null);
        setViewerRating(null);
        setPairedToast(null);
        viewerRatingRef.current = null;
        lastPairedToastMatchRef.current = null;
    }, [user?.id]);

    useEffect(() => {
        if (syncContext.active && syncContext.matchId && (activeChallenge?.challengeCode || pairedMatchId)) {
            const toastKey = syncContext.matchId;
            if (lastPairedToastMatchRef.current !== toastKey) {
                lastPairedToastMatchRef.current = toastKey;
                setPairedToast({
                    code: activeChallenge?.challengeCode || '',
                    stakeAmount: activeChallenge?.stakeAmount ?? null,
                    matchId: syncContext.matchId,
                    message: 'Opponent Accepted Your Rematch - Live Match Ready.',
                });
            }
        }
    }, [activeChallenge?.challengeCode, activeChallenge?.stakeAmount, pairedMatchId, syncContext.active, syncContext.matchId]);

    useEffect(() => {
        if (!pairedToast) return undefined;
        const timer = window.setTimeout(() => {
            setPairedToast(null);
        }, 8000);
        return () => window.clearTimeout(timer);
    }, [pairedToast]);

    useEffect(() => {
        if (!user?.id) {
            setViewerRating(null);
            setRatingLoading(false);
            return undefined;
        }
        let cancelled = false;
        const controller = new AbortController();
        setRatingLoading(true);
        (async () => {
            try {
                const headers = { Accept: 'application/json' };
                try {
                    const token = await getFreshAccessToken();
                    if (token) headers.Authorization = `Bearer ${token}`;
                } catch (_tokenError) {
                    // Fallback to session cookie when token helper is unavailable.
                }
                const response = await fetch('/api/trivia/pvp/ratings?limit=1', {
                    method: 'GET',
                    headers,
                    credentials: 'include',
                    cache: 'no-store',
                    signal: controller.signal,
                });
                const payload = await response.json().catch(() => null);
                if (cancelled) return;
                if (response.ok && payload?.success === true && payload.viewer) {
                    viewerRatingRef.current = payload.viewer;
                    setViewerRating(payload.viewer);
                }
            } catch (_error) {
                // Rating badge is non-blocking; never disrupt match lobby or gameplay.
            } finally {
                if (!cancelled) setRatingLoading(false);
            }
        })();
        return () => {
            cancelled = true;
            controller.abort();
        };
    }, [ratingVersion, user?.id]);

    return (
        <TriviaErrorBoundary pageName="Head To Head Trivia">
            <SEOHead
                title="Head To Head Poker Trivia"
                description="Play Server-Graded Head To Head Poker Trivia With A Server-Quoted Diamond Stake, Live Matchmaking, Shared Questions And A Durable Settlement Record."
                canonical="/hub/trivia/pvp"
                ogImage="https://smarter.poker/api/og/tool-card?tool=trivia&badge=1V1+PVP+BATTLE&title=Head+To+Head+Poker+Trivia&subtitle=Server-Quoted+Diamond+Stakes+%7C+Live+Elo+Ratings"
            />
            <HubPageSummarySchema page="trivia-pvp" />
            <div
                className="smarterdesign trivia-console-standalone trivia-pvp-page"
                data-trivia-surface="pvp"
            >
                <UniversalHeader pageDepth={2} />
                <main className="trivia-pvp-shell" aria-labelledby="pvp-title">
                    <TriviaNetworkBanner />
                    {user?.id ? (
                        <PvpEloHeaderBadge
                            rating={viewerRating}
                            loading={ratingLoading}
                            realtimeActive={syncContext.active}
                            realtimeConnected={realtimeSync.connected}
                        />
                    ) : null}
                    {pairedToast ? (
                        <div
                            className="trivia-pvp-paired-toast"
                            data-pvp-paired-toast="true"
                            role="status"
                            aria-live="polite"
                        >
                            <div>
                                <strong className="tc-ink--green">Server-Synced Rematch Paired</strong>
                                <p style={{ margin: '4px 0 0', color: '#f2f7ff' }}>
                                    {pairedToast.message}
                                    {pairedToast.code ? ` (${pairedToast.code}${pairedToast.stakeAmount ? ` | ${formatExactCount(pairedToast.stakeAmount)} Diamonds` : ''})` : ''}
                                </p>
                            </div>
                            <button
                                type="button"
                                className="tc-word tc-ink--blue"
                                style={{
                                    minHeight: '44px',
                                    padding: '6px 12px',
                                    border: '1px solid #86daff',
                                    borderRadius: '8px',
                                    background: '#050607',
                                    color: '#f2f7ff',
                                    cursor: 'pointer',
                                }}
                                onClick={() => setPairedToast(null)}
                            >
                                Dismiss
                            </button>
                        </div>
                    ) : null}
                    {challengeCode && !matchActive ? (
                        <div ref={friendChallengeDockRef} className="sd-panel trivia-pvp-challenge-dock" data-challenge-priority="incoming">
                            <FriendChallengePanel
                                key={`incoming-${user?.id || 'signed-out'}`}
                                signedIn={Boolean(user?.id)}
                                onSignIn={handleChallengeSignIn}
                                initialCode={challengeCode}
                                shareBasePath="/hub/trivia/pvp"
                                onChallengeLoaded={handleChallengeLoaded}
                                onChallengeAccepted={handleChallengeAccepted}
                                rematchDraft={rematchDraft}
                                onClearRematchDraft={handleClearRematchDraft}
                            />
                        </div>
                    ) : null}
                    <PvpCompetitiveExperience
                        key={user?.id || 'signed-out'}
                        user={user}
                        authLoading={loading}
                        pvpHorsesEnabled={pvpHorsesEnabled}
                        onMatchActiveChange={handleMatchActiveChange}
                        onMatchSettled={handleMatchSettled}
                        onSyncContextChange={handleSyncContextChange}
                        onRequestRematch={handleRequestRematch}
                        realtimeConnected={realtimeSync.connected}
                        realtimePollMs={realtimeSync.effectivePollMs}
                        realtimeEventCount={realtimeEventCount}
                        preferredStake={preferredStake}
                        activeChallenge={activeChallenge}
                        pairedMatchId={pairedMatchId}
                        settledSessionId={settledSessionId}
                        settledMatch={settledMatch}
                        preMatchRating={preMatchRating}
                        postMatchRating={viewerRating}
                        headerAction={(
                            <TriviaHelpButton
                                ariaLabel="Head To Head PvP Help"
                                eyebrow="Head To Head"
                                title="About PvP Poker Trivia"
                                subtitle="Server-Quoted Stakes, Matchmaking And Settlement"
                            >
                                <HubPageSummary page="trivia-pvp" />
                            </TriviaHelpButton>
                        )}
                        friendChallengeSlot={!challengeCode && !matchActive ? (
                            <div ref={friendChallengeDockRef} className="sd-panel trivia-pvp-challenge-dock" data-challenge-priority="standard">
                                <FriendChallengePanel
                                    key={`standard-${user?.id || 'signed-out'}`}
                                    signedIn={Boolean(user?.id)}
                                    onSignIn={handleChallengeSignIn}
                                    initialCode={challengeCode}
                                    shareBasePath="/hub/trivia/pvp"
                                    onChallengeLoaded={handleChallengeLoaded}
                                    onChallengeAccepted={handleChallengeAccepted}
                                    rematchDraft={rematchDraft}
                                    onClearRematchDraft={handleClearRematchDraft}
                                />
                            </div>
                        ) : null}
                    />
                </main>
            </div>
            <TriviaKeyboardShortcutsModal />
            <style jsx>{`
                .trivia-pvp-shell {
                    min-height: 540px;
                }
                .trivia-pvp-challenge-dock {
                    margin: 14px 0;
                    padding: 14px 16px;
                }
                .trivia-pvp-paired-toast {
                    margin: 12px 0;
                    padding: 12px 14px;
                    border: 1px solid #86daff;
                    border-radius: 8px;
                    background: #0a1829;
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 12px;
                    flex-wrap: wrap;
                }
            `}</style>
        </TriviaErrorBoundary>
    );
}
