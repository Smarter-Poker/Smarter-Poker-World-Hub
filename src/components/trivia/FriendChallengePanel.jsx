import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { TriviaGlassAction } from './console/TriviaConsole';
import { authedFetch } from '../../lib/authUtils';
import { computeJitteredPollDelay } from '../../lib/trivia/realtimeJitter.mjs';
import { VALID_CHALLENGE_STAKES } from '../../lib/trivia/socialGrowthHelpers.mjs';
import {
    DIAMOND_STORE_ROUTE,
    friendChallengeAcceptError,
    friendChallengeCreateError,
} from './friendChallengeCopy.mjs';

const CHALLENGE_CODE_RE = /^[A-Z0-9]{6,16}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** How often an open challenge's owner re-reads the list (jittered by 20 %). */
export const OPEN_CHALLENGE_POLL_MS = 10_000;

export default function FriendChallengePanel({
    signedIn = false,
    onSignIn,
    initialCode = '',
    shareBasePath = '/hub/trivia/pvp',
    onChallengeLoaded = null,
    onChallengeAccepted = null,
    rematchDraft = null,
    onClearRematchDraft = null,
}) {
    const router = useRouter();
    const [stake, setStake] = useState(25);
    const [incoming, setIncoming] = useState(null);
    const [loadingIncoming, setLoadingIncoming] = useState(false);
    const [incomingError, setIncomingError] = useState('');
    const [myChallenges, setMyChallenges] = useState([]);
    const [created, setCreated] = useState(null);
    const [busy, setBusy] = useState('');
    const [notice, setNotice] = useState('');
    const [error, setError] = useState('');
    // The error message that earned a Get Diamonds link. Compared with the
    // current error, so any later message drops the link on its own.
    const [storeLinkError, setStoreLinkError] = useState('');
    const incomingReqIdRef = useRef(0);
    const listReqIdRef = useRef(0);

    const rawCodeFromQuery = typeof router.query?.challenge === 'string'
        ? router.query.challenge.trim().toUpperCase()
        : String(initialCode || '').trim().toUpperCase();
    const codeFromQuery = CHALLENGE_CODE_RE.test(rawCodeFromQuery) ? rawCodeFromQuery : '';

    const loadIncoming = useCallback(async (code, signal) => {
        const reqId = ++incomingReqIdRef.current;
        if (!code || !CHALLENGE_CODE_RE.test(code)) {
            setIncoming(null);
            setLoadingIncoming(false);
            setIncomingError('');
            return;
        }
        setLoadingIncoming(true);
        setIncomingError('');
        try {
            const response = await authedFetch(`/api/trivia/challenges?code=${encodeURIComponent(code)}`, { method: 'GET', signal });
            const payload = await response.json().catch(() => ({}));
            if (signal?.aborted || incomingReqIdRef.current !== reqId) return;
            if (response.ok && payload?.success && payload.challenge) {
                setIncoming(payload.challenge);
                setError('');
                setIncomingError('');
                if (typeof onChallengeLoaded === 'function') {
                    onChallengeLoaded({
                        challenge: payload.challenge,
                        pvpHandoff: payload.pvpHandoff || null,
                    });
                }
            } else {
                setIncoming(null);
                const msg = payload?.error
                    ? 'That Friend Challenge Link Is Expired Or Unavailable.'
                    : 'Could Not Load That Friend Challenge Right Now. Please Retry.';
                setIncomingError(msg);
                setError(msg);
            }
        } catch (err) {
            if (err?.name === 'AbortError' || signal?.aborted || incomingReqIdRef.current !== reqId) return;
            setIncoming(null);
            const networkMsg = 'Network Error While Loading Friend Challenge. Check Your Connection And Retry.';
            setIncomingError(networkMsg);
            setError(networkMsg);
        } finally {
            // A replaced read never ends the loading state of the one that replaced it.
            if (!signal?.aborted && incomingReqIdRef.current === reqId) setLoadingIncoming(false);
        }
    }, [onChallengeLoaded]);

    const loadMyChallenges = useCallback(async (signal) => {
        const reqId = ++listReqIdRef.current;
        if (!signedIn) {
            setMyChallenges([]);
            setCreated(null);
            return;
        }
        try {
            const response = await authedFetch('/api/trivia/challenges?limit=10', { method: 'GET', signal });
            const payload = await response.json().catch(() => ({}));
            if (signal?.aborted || listReqIdRef.current !== reqId) return;
            if (response.ok && payload?.success && Array.isArray(payload.items)) {
                setMyChallenges(payload.items);
            }
        } catch (err) {
            if (err?.name === 'AbortError' || signal?.aborted || listReqIdRef.current !== reqId) return;
            // Non-blocking secondary list
        }
    }, [signedIn]);

    useEffect(() => {
        if (!codeFromQuery) {
            incomingReqIdRef.current += 1;
            setIncoming(null);
            setLoadingIncoming(false);
            setIncomingError('');
            return undefined;
        }
        const controller = new AbortController();
        void loadIncoming(codeFromQuery, controller.signal);
        return () => controller.abort();
    }, [codeFromQuery, loadIncoming, signedIn]);

    useEffect(() => {
        const controller = new AbortController();
        void loadMyChallenges(controller.signal);
        return () => controller.abort();
    }, [loadMyChallenges]);

    // While this player has an open challenge out, re-read the list now and then,
    // so an answer is seen within seconds whoever the invited player is. Reading
    // is also what lets the server act on an answer that is due (ledger 187).
    const hasOpenOwnChallenge = myChallenges.some((item) => item?.isOwner && item?.status === 'open');
    useEffect(() => {
        if (!signedIn || !hasOpenOwnChallenge || typeof window === 'undefined') return undefined;
        let timer = null;
        let disposed = false;
        const tick = async () => {
            if (disposed) return;
            if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
                await loadMyChallenges();
            }
            if (!disposed) timer = window.setTimeout(tick, computeJitteredPollDelay(OPEN_CHALLENGE_POLL_MS));
        };
        timer = window.setTimeout(tick, computeJitteredPollDelay(OPEN_CHALLENGE_POLL_MS));
        return () => {
            disposed = true;
            if (timer) window.clearTimeout(timer);
        };
    }, [hasOpenOwnChallenge, loadMyChallenges, signedIn]);

    // Pre-fill the quoted stake when a Rematch draft arrives.
    // Never auto-create or auto-charge: the player must explicitly tap Create Rematch Link.
    useEffect(() => {
        if (!rematchDraft) return;
        const requestedStake = Number(rematchDraft.stakeAmount ?? rematchDraft.stake);
        if (Number.isInteger(requestedStake) && VALID_CHALLENGE_STAKES.includes(requestedStake)) {
            setStake(requestedStake);
        }
        setCreated(null);
        setError('');
        setNotice('');
    }, [rematchDraft]);

    const challengeShareUrl = (challengeCode) => {
        const origin = typeof window !== 'undefined' && window.location?.origin
            ? window.location.origin
            : 'https://smarter.poker';
        const basePath = shareBasePath && shareBasePath.startsWith('/') ? shareBasePath : '/hub/trivia/pvp';
        return `${origin}${basePath}?challenge=${encodeURIComponent(challengeCode)}`;
    };

    const handleCopyLink = async (challengeCode) => {
        const link = challengeShareUrl(challengeCode);
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
            try {
                await navigator.clipboard.writeText(link);
                setNotice(`Challenge Link Copied: ${challengeCode}`);
                return;
            } catch {
                // Fall through to display link
            }
        }
        setNotice(`Share Code: ${challengeCode}`);
    };

    const handleShareLink = async (challenge) => {
        const link = challengeShareUrl(challenge.challengeCode);
        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
            try {
                await navigator.share({
                    title: 'Smarter.Poker 1v1 Trivia Challenge',
                    text: `Play Me In A ${challenge.stakeAmount} Diamond Poker Trivia Duel On Smarter.Poker`,
                    url: link,
                });
                setNotice('Challenge Invite Shared.');
                return;
            } catch (err) {
                if (err?.name === 'AbortError') return;
            }
        }
        await handleCopyLink(challenge.challengeCode);
    };

    const handleCreate = async () => {
        if (!signedIn) {
            onSignIn?.();
            return;
        }
        setBusy('create');
        setError('');
        setStoreLinkError('');
        setNotice('');
        try {
            const rawMatchId = typeof rematchDraft?.matchId === 'string' ? rematchDraft.matchId.trim() : '';
            const rematchMatchId = UUID_RE.test(rawMatchId) ? rawMatchId : '';
            const rawOpponentId = typeof rematchDraft?.opponentId === 'string' ? rematchDraft.opponentId.trim() : '';
            const challengedUserId = UUID_RE.test(rawOpponentId) ? rawOpponentId : undefined;
            const requestBody = rematchMatchId
                ? {
                    action: 'rematch',
                    matchId: rematchMatchId,
                    stakeAmount: stake,
                    expiresMinutes: 30,
                }
                : {
                    action: 'create',
                    stakeAmount: stake,
                    expiresMinutes: 30,
                    ...(challengedUserId ? { challengedUserId } : {}),
                };
            const response = await authedFetch('/api/trivia/challenges', {
                method: 'POST',
                body: JSON.stringify(requestBody),
            });
            const payload = await response.json().catch(() => ({}));
            if (!response.ok || payload?.success !== true) {
                throw new Error(payload?.error || 'challenge_create_failed');
            }
            setCreated(payload.challenge);
            if (typeof onClearRematchDraft === 'function' && rematchDraft) {
                onClearRematchDraft();
            }
            setNotice(
                rematchMatchId
                    ? `Rematch Invite ${payload.challenge.challengeCode} Sent For ${payload.challenge.stakeAmount} Diamonds.`
                    : `Duel Invite ${payload.challenge.challengeCode} Created For ${payload.challenge.stakeAmount} Diamonds.`,
            );
            void loadMyChallenges();
        } catch (err) {
            const refusal = friendChallengeCreateError(err?.message || '');
            setError(refusal.message);
            setStoreLinkError(refusal.offerDiamondStore ? refusal.message : '');
        } finally {
            setBusy('');
        }
    };

    const handleAccept = async (challengeCode) => {
        if (!signedIn) {
            onSignIn?.();
            return;
        }
        setBusy(`accept:${challengeCode}`);
        setError('');
        setNotice('');
        try {
            const response = await authedFetch('/api/trivia/challenges', {
                method: 'POST',
                body: JSON.stringify({ action: 'accept', challengeCode }),
            });
            const payload = await response.json().catch(() => ({}));
            if (!response.ok || payload?.success !== true) {
                throw new Error(payload?.error || 'Could Not Accept Challenge.');
            }
            setIncoming(payload.challenge);
            const matchedStake = payload.stakeAmount ?? payload.pvpHandoff?.stakeAmount ?? payload.challenge?.stakeAmount ?? null;
            const resolvedCode = payload.challengeCode ?? payload.challenge?.challengeCode ?? challengeCode;
            const targetRoute = payload.pvpHandoff?.route
                || `/hub/trivia/pvp?challenge=${encodeURIComponent(resolvedCode)}${matchedStake ? `&stake=${matchedStake}` : ''}`;
            const resolvedMatchId = payload.matchId ?? payload.pvpHandoff?.matchId ?? payload.challenge?.matchId ?? null;
            const isPaired = Boolean(payload.pvpHandoff?.paired || resolvedMatchId);
            if (typeof onChallengeAccepted === 'function') {
                onChallengeAccepted({
                    challenge: payload.challenge,
                    pvpHandoff: payload.pvpHandoff || null,
                    stakeAmount: matchedStake,
                    challengeCode: resolvedCode,
                    matchId: resolvedMatchId,
                });
            }
            if (router.pathname === '/hub/trivia/pvp') {
                setNotice(
                    isPaired
                        ? 'Match Paired: Entering Live Duel...'
                        : matchedStake
                            ? `Challenge Accepted. ${matchedStake} Diamond Stake Selected. Confirm Server Quote To Join.`
                            : 'Challenge Accepted. Confirm Your Server Quote Below To Join.',
                );
                void router.replace(targetRoute, undefined, { shallow: true });
            } else {
                setNotice(isPaired ? 'Match Paired: Entering Live Duel...' : 'Challenge Accepted. Opening 1v1 PvP Desk...');
                void router.push(targetRoute);
            }
        } catch (err) {
            const refusal = friendChallengeAcceptError(err?.message || '');
            setError(refusal.message);
            setStoreLinkError(refusal.offerDiamondStore ? refusal.message : '');
        } finally {
            setBusy('');
        }
    };

    const handleCancel = async (challengeCode) => {
        setBusy(`cancel:${challengeCode}`);
        setError('');
        setNotice('');
        try {
            const response = await authedFetch('/api/trivia/challenges', {
                method: 'POST',
                body: JSON.stringify({ action: 'cancel', challengeCode }),
            });
            const payload = await response.json().catch(() => ({}));
            if (!response.ok || payload?.success !== true) {
                throw new Error(payload?.error || 'Could Not Cancel Challenge.');
            }
            if (created?.challengeCode === challengeCode) setCreated(null);
            setNotice(`Challenge ${challengeCode} Cancelled.`);
            void loadMyChallenges();
        } catch {
            setError('Could Not Cancel That Challenge.');
        } finally {
            setBusy('');
        }
    };

    const openOwnChallenges = myChallenges.filter((item) => item.isOwner && item.status === 'open');
    const fromSoloQuiz = router.query?.fromQuiz === '1';
    const rematchOpponentName = typeof rematchDraft?.opponentName === 'string' && rematchDraft.opponentName.trim()
        ? rematchDraft.opponentName.trim()
        : '';

    return (
        <section className="tt-section" aria-labelledby="trivia-friend-challenge-title" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div className="tt-section-head">
                <h2 id="trivia-friend-challenge-title" className="tc-label">Direct Friend Challenge</h2>
                <span className="tc-ink--blue">1v1 Duel Invite</span>
            </div>

            {fromSoloQuiz && !rematchOpponentName ? (
                <div
                    data-from-quiz-challenge-callout="true"
                    role="status"
                    style={{
                        padding: '10px 12px',
                        borderRadius: '8px',
                        border: '1px solid #4ade80',
                        background: '#0a1829',
                    }}
                >
                    <p className="trivia-console-copy tc-ink--green" style={{ margin: 0, fontWeight: 700 }}>
                        Nice Quiz Finish: Pick A Stake Below To Create A 1v1 Trivia Challenge Link And Send It To A Friend.
                    </p>
                </div>
            ) : null}

            {rematchOpponentName ? (
                <div
                    data-rematch-draft="true"
                    data-rematch-stake={stake}
                    style={{
                        border: '1px solid #86daff',
                        background: '#0a1829',
                        padding: '12px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                    }}
                >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                        <strong className="tc-ink--blue" data-preserve-case="true">
                            Rematch With {rematchOpponentName} - {stake} Diamonds
                        </strong>
                        {typeof onClearRematchDraft === 'function' ? (
                            <button
                                type="button"
                                className="tc-word tc-ink--silver"
                                style={{
                                    minHeight: '44px',
                                    padding: '6px 12px',
                                    border: '1px solid #445e77',
                                    background: '#050607',
                                    color: '#bdd0e2',
                                }}
                                onClick={onClearRematchDraft}
                            >
                                Clear Rematch
                            </button>
                        ) : null}
                    </div>
                    <p className="trivia-console-copy tc-ink--silver" style={{ margin: 0 }}>
                        Confirm Your Stake Below And Tap Create Rematch Link. No Diamonds Are Charged Until You Confirm.
                    </p>
                </div>
            ) : null}

            {loadingIncoming ? (
                <div
                    data-friend-challenge-loading="true"
                    role="status"
                    aria-live="polite"
                    style={{
                        border: '1px solid #445e77',
                        background: '#0a1829',
                        padding: '12px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                    }}
                >
                    <strong className="tc-ink--blue">Loading Friend Challenge {codeFromQuery}...</strong>
                </div>
            ) : null}

            {!loadingIncoming && incomingError && codeFromQuery ? (
                <div
                    data-friend-challenge-error="true"
                    role="alert"
                    style={{
                        border: '1px solid #f02849',
                        background: '#0a1829',
                        padding: '12px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                    }}
                >
                    <strong className="tc-ink--red">{incomingError}</strong>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                        <TriviaGlassAction
                            label="Retry Loading Challenge"
                            ink="blue"
                            onClick={() => void loadIncoming(codeFromQuery)}
                        />
                    </div>
                </div>
            ) : null}

            {incoming ? (
                <div style={{ border: '1px solid #86daff', background: '#0a1829', padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <strong className="tc-ink--blue">
                        Challenge From {incoming.challengerDisplayName} ({incoming.stakeAmount} Diamonds)
                    </strong>
                    <p className="trivia-console-copy tc-ink--silver" style={{ margin: 0 }}>
                        Code {incoming.challengeCode} | Status: {incoming.status}
                    </p>
                    {incoming.canAccept ? (
                        <TriviaGlassAction
                            label={busy === `accept:${incoming.challengeCode}` ? 'Accepting' : signedIn ? 'Accept Challenge And Enter PvP' : 'Sign In To Accept'}
                            ink="green"
                            disabled={Boolean(busy)}
                            onClick={() => handleAccept(incoming.challengeCode)}
                        />
                    ) : null}
                </div>
            ) : null}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }} role="radiogroup" aria-label="Challenge Stake Amount">
                {VALID_CHALLENGE_STAKES.map((amount) => (
                    <button
                        key={amount}
                        type="button"
                        role="radio"
                        aria-checked={stake === amount}
                        className={`tc-word ${stake === amount ? 'tc-ink--blue' : 'tc-ink--silver'}`}
                        style={{
                            minHeight: '44px',
                            padding: '6px 12px',
                            border: stake === amount ? '1px solid #86daff' : '1px solid #445e77',
                            background: stake === amount ? '#0c55c0' : '#0a1829',
                            color: stake === amount ? '#f2f7ff' : '#bdd0e2',
                        }}
                        onClick={() => setStake(amount)}
                    >
                        {amount} Diamonds
                    </button>
                ))}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                <TriviaGlassAction
                    label={
                        busy === 'create'
                            ? 'Creating'
                            : !signedIn
                                ? (rematchOpponentName ? 'Sign In To Rematch' : 'Sign In To Challenge A Friend')
                                : rematchOpponentName
                                    ? `Create ${stake} Diamond Rematch Link`
                                    : `Create ${stake} Diamond Duel Link`
                    }
                    ink="blue"
                    disabled={Boolean(busy)}
                    onClick={handleCreate}
                />
            </div>

            {created ? (
                <div style={{ border: '1px solid #86daff', background: '#0a1829', padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <strong className="tc-ink--blue">Invite Ready: {created.challengeCode}</strong>
                    <p className="trivia-console-copy tc-ink--silver" style={{ margin: 0, wordBreak: 'break-all' }}>
                        {challengeShareUrl(created.challengeCode)}
                    </p>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                        <TriviaGlassAction label="Copy Duel Link" ink="blue" onClick={() => handleCopyLink(created.challengeCode)} />
                        <TriviaGlassAction label="Share Invite" ink="green" onClick={() => handleShareLink(created)} />
                    </div>
                </div>
            ) : null}

            {notice ? <p className="trivia-console-copy tc-ink--green" role="status" style={{ margin: 0 }}>{notice}</p> : null}
            {error ? <p className="trivia-console-copy tc-ink--red" role="alert" style={{ margin: 0 }}>{error}</p> : null}
            {error && storeLinkError === error ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                    <TriviaGlassAction label="Get Diamonds" ink="blue" onClick={() => router.push(DIAMOND_STORE_ROUTE)} />
                </div>
            ) : null}

            {openOwnChallenges.length > 0 ? (
                <ul className="tc-rows" aria-label="Your Open Friend Challenges">
                    {openOwnChallenges.map((item) => (
                        <li key={item.id} className="tc-row">
                            <span className="tc-row__label">
                                {item.challengeCode} ({item.stakeAmount} Diamonds)
                            </span>
                            <span className="tc-row__value" style={{ display: 'inline-flex', gap: '8px', alignItems: 'center' }}>
                                <button
                                    type="button"
                                    className="tc-word tc-ink--blue"
                                    style={{ minHeight: '44px', padding: '6px 10px' }}
                                    onClick={() => handleCopyLink(item.challengeCode)}
                                >
                                    Copy
                                </button>
                                <button
                                    type="button"
                                    className="tc-word tc-ink--red"
                                    style={{ minHeight: '44px', padding: '6px 10px' }}
                                    disabled={busy === `cancel:${item.challengeCode}`}
                                    onClick={() => handleCancel(item.challengeCode)}
                                >
                                    Cancel
                                </button>
                            </span>
                        </li>
                    ))}
                </ul>
            ) : null}
        </section>
    );
}
