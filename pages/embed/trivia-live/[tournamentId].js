/**
 * OBS / Streamer Broadcast Overlay: /embed/trivia-live/[tournamentId]
 *
 * Transparent-background live broadcast scoreboard for any 1 PM Matinee or
 * 8 PM Nightly Smarter.Poker Trivia Tournament.
 *
 * Query params:
 *   - ?aspect=16:9 (default) | 9:16
 *   - ?theme=transparent (default) | dark
 *
 * Polls public tournament summary + active bracket matchups with jittered
 * intervals (`computeJitteredPollDelay`), never reads profiles directly,
 * never leaks answer keys, zero SSR-unsafe browser APIs, zero window.alert.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { computeJitteredPollDelay } from '../../../src/lib/trivia/realtimeJitter.mjs';
import { isValidTriviaUuid } from '../../../src/lib/trivia/socialGrowthHelpers.mjs';
import { nightlyDisplayName } from '../../../src/lib/trivia/nightlyDisplayName.mjs';
import { isNightlySlot } from '../../../src/components/trivia/tournaments/eventSlots.mjs';
import {
    exactDiamonds,
    formatCountdown,
    participantLabel,
    secondsUntil,
} from '../../../src/components/trivia/tournaments/tournamentModel.mjs';

const OVERLAY_ALIAS_SLUGS = new Set(['latest', 'matinee', 'nightly']);

function resolveServerNowMs(payload) {
    if (!payload || typeof payload !== 'object') return null;
    const rawNum = Number(payload.serverNowMs ?? payload.server_now_ms);
    if (Number.isFinite(rawNum) && rawNum > 1_000_000_000_000) return rawNum;
    const rawTime = payload.serverTime ?? payload.server_time ?? null;
    if (typeof rawTime === 'number' && Number.isFinite(rawTime) && rawTime > 1_000_000_000_000) {
        return rawTime;
    }
    if (typeof rawTime === 'string' && rawTime.trim()) {
        const parsed = Date.parse(rawTime.trim());
        if (Number.isFinite(parsed) && parsed > 1_000_000_000_000) return parsed;
    }
    return null;
}

function isMatineeInstance(item) {
    if (!item) return false;
    return item.localStartTime === '13:00'
        || String(item.scheduleKey || '').startsWith('matinee:')
        || !isNightlySlot(item);
}

function eventStartTimeMs(item) {
    const ms = Date.parse(item?.startsAt || item?.startTime || '');
    return Number.isFinite(ms) ? ms : 0;
}

function pickTournamentForAlias(instances, alias) {
    const list = Array.isArray(instances) ? instances.filter((item) => item && isValidTriviaUuid(item.tournamentId)) : [];
    if (list.length === 0) return null;
    const slotList = alias === 'matinee'
        ? list.filter((item) => isMatineeInstance(item))
        : alias === 'nightly'
            ? list.filter((item) => !isMatineeInstance(item))
            : list;
    const pool = slotList.length > 0 ? slotList : list;
    const bySoonest = (a, b) => eventStartTimeMs(a) - eventStartTimeMs(b);
    const byNewest = (a, b) => eventStartTimeMs(b) - eventStartTimeMs(a);

    return [...pool].filter((item) => ['live', 'held', 'settling'].includes(String(item.state || '').toLowerCase())).sort(bySoonest)[0]
        || [...pool].filter((item) => String(item.state || '').toLowerCase() === 'registration').sort(bySoonest)[0]
        || [...pool].filter((item) => String(item.state || '').toLowerCase() === 'scheduled').sort(bySoonest)[0]
        || [...pool].filter((item) => String(item.state || '').toLowerCase() === 'settled').sort(byNewest)[0]
        || [...pool].sort(bySoonest)[0]
        || null;
}

function resolveSlotBadge(tournament) {
    if (!tournament) return 'Live Trivia';
    const isMatinee = tournament.localStartTime === '13:00'
        || String(tournament.scheduleKey || '').startsWith('matinee:')
        || !isNightlySlot(tournament);
    return isMatinee ? '1 PM Matinee' : '8 PM Nightly';
}

function resolveStateLabel(state, currentRound) {
    const normalized = String(state || '').toLowerCase();
    if (normalized === 'live') return currentRound ? `Round ${currentRound} Live` : 'Live Now';
    if (normalized === 'held') return 'Round Starting';
    if (normalized === 'settling') return 'Settling Round';
    if (normalized === 'settled') return 'Final Settled';
    if (normalized === 'registration') return 'Registration Open';
    if (normalized === 'cancelled') return 'Event Cancelled';
    return 'Scheduled';
}

function resolveRemainingCount(summary, tournament) {
    const bracketSize = Number(summary?.field?.bracketSize || tournament?.bracketCapacity || 0);
    const entrants = Number(
        summary?.field?.entrants
        || ((Number(tournament?.humansEntered) || 0) + (Number(tournament?.horsesEntered) || 0)),
    );
    const state = String(tournament?.state || '').toLowerCase();
    if (state === 'settled') return 1;
    const currentRound = Number(summary?.currentRound || 0);
    if (['live', 'held', 'settling'].includes(state) && bracketSize > 0 && currentRound >= 1) {
        const activeSlots = Math.max(2, Math.ceil(bracketSize / (2 ** (currentRound - 1))));
        return Math.min(entrants || activeSlots, activeSlots);
    }
    return entrants;
}

function formatSeatScore(seat) {
    if (!seat) return 'TBD';
    if (seat.state === 'bye') return 'Bye';
    if (seat.correct !== null && seat.correct !== undefined) {
        return `${exactDiamonds(seat.correct)} Pts`;
    }
    if (seat.answered !== null && seat.answered !== undefined) {
        return `Q${exactDiamonds(seat.answered)}`;
    }
    return 'Ready';
}

export default function EmbedTriviaLiveBroadcast() {
    const router = useRouter();
    const rawTournamentId = typeof router.query?.tournamentId === 'string'
        ? router.query.tournamentId.trim()
        : '';
    const aspectParam = typeof router.query?.aspect === 'string'
        ? router.query.aspect.trim()
        : '16:9';
    const themeParam = typeof router.query?.theme === 'string'
        ? router.query.theme.trim().toLowerCase()
        : 'transparent';

    const isVertical = aspectParam === '9:16';
    const isDarkTheme = themeParam === 'dark';
    const normalizedParam = rawTournamentId.toLowerCase();
    const aliasSlug = OVERLAY_ALIAS_SLUGS.has(normalizedParam) ? normalizedParam : '';
    const validId = isValidTriviaUuid(rawTournamentId) ? normalizedParam : '';

    const [resolvedTournamentId, setResolvedTournamentId] = useState('');
    const [summary, setSummary] = useState(null);
    const [matchups, setMatchups] = useState([]);
    const [loadError, setLoadError] = useState('');
    const [loading, setLoading] = useState(true);
    const [nowMs, setNowMs] = useState(0);
    const serverOffsetMsRef = useRef(0);

    const syncServerClock = useCallback((payload) => {
        const serverNow = resolveServerNowMs(payload);
        if (serverNow !== null) {
            const offset = serverNow - Date.now();
            serverOffsetMsRef.current = offset;
            setNowMs(Date.now() + offset);
        }
    }, []);

    useEffect(() => {
        setNowMs(Date.now() + serverOffsetMsRef.current);
        const tick = window.setInterval(() => {
            setNowMs(Date.now() + serverOffsetMsRef.current);
        }, 1000);
        return () => window.clearInterval(tick);
    }, []);

    const resolveActiveTournamentId = useCallback(async (signal) => {
        if (validId) return validId;
        if (!aliasSlug) return '';
        const scheduleRes = await fetch('/api/trivia/nightly/schedule?days=7', { cache: 'no-store', signal });
        const schedulePayload = await scheduleRes.json().catch(() => null);
        if (!scheduleRes.ok || schedulePayload?.success !== true) {
            throw new Error(schedulePayload?.error || 'broadcast_schedule_unavailable');
        }
        syncServerClock(schedulePayload);
        const picked = pickTournamentForAlias(schedulePayload.instances, aliasSlug);
        return picked?.tournamentId ? String(picked.tournamentId).toLowerCase() : '';
    }, [aliasSlug, syncServerClock, validId]);

    const fetchBroadcastSnapshot = useCallback(async (signal) => {
        const targetTournamentId = await resolveActiveTournamentId(signal);
        if (!targetTournamentId) {
            return { targetTournamentId: '', summaryPayload: null, bracketItems: [] };
        }
        const summaryRes = await fetch(
            `/api/trivia/nightly/summary?tournamentId=${encodeURIComponent(targetTournamentId)}`,
            { cache: 'no-store', signal },
        );
        const summaryPayload = await summaryRes.json().catch(() => null);
        if (!summaryRes.ok || summaryPayload?.success !== true) {
            throw new Error(summaryPayload?.error || 'broadcast_status_unavailable');
        }
        syncServerClock(summaryPayload);
        const totalRounds = Number(summaryPayload?.field?.rounds || summaryPayload?.tournament?.format?.rounds || 1);
        const currentRound = Number(summaryPayload?.currentRound || 1);
        const targetRound = summaryPayload?.tournament?.state === 'settled'
            ? Math.max(1, totalRounds)
            : Math.max(1, currentRound);

        let bracketItems = [];
        try {
            const bracketRes = await fetch(
                `/api/trivia/nightly/bracket?tournamentId=${encodeURIComponent(targetTournamentId)}&round=${targetRound}&offset=0&limit=4`,
                { cache: 'no-store', signal },
            );
            const bracketPayload = await bracketRes.json().catch(() => null);
            if (bracketRes.ok && bracketPayload?.success === true && Array.isArray(bracketPayload.items)) {
                bracketItems = bracketPayload.items;
            }
        } catch {
            // Keep prior bracket matchups if the secondary bracket read hiccups.
        }
        return { targetTournamentId, summaryPayload, bracketItems };
    }, [resolveActiveTournamentId, syncServerClock]);

    useEffect(() => {
        if (!router.isReady) return undefined;
        if (!validId && !aliasSlug) {
            setLoading(false);
            setLoadError('Provide A Valid Tournament ID Or Alias (latest, matinee, nightly) In The Overlay URL.');
            return undefined;
        }
        let stopped = false;
        let timerId = null;
        const controller = new AbortController();

        const poll = async () => {
            try {
                const snapshot = await fetchBroadcastSnapshot(controller.signal);
                if (stopped || !snapshot) return;
                if (!snapshot.summaryPayload) {
                    setResolvedTournamentId('');
                    setSummary(null);
                    setMatchups([]);
                    setLoadError('Waiting For Next Scheduled 1 PM Matinee Or 8 PM Nightly CT Event...');
                    setLoading(false);
                    timerId = window.setTimeout(poll, computeJitteredPollDelay(15000));
                    return;
                }
                setResolvedTournamentId(snapshot.targetTournamentId);
                setSummary(snapshot.summaryPayload);
                setMatchups(snapshot.bracketItems);
                setLoadError('');
                setLoading(false);
                const state = String(snapshot.summaryPayload?.tournament?.state || '').toLowerCase();
                const baseDelay = ['live', 'held', 'settling'].includes(state)
                    ? 4000
                    : state === 'settled'
                        ? 30000
                        : 10000;
                timerId = window.setTimeout(poll, computeJitteredPollDelay(baseDelay));
            } catch (err) {
                if (stopped || err?.name === 'AbortError') return;
                setLoading(false);
                setLoadError('Live Broadcast Feed Reconnecting...');
                timerId = window.setTimeout(poll, computeJitteredPollDelay(8000));
            }
        };

        void poll();
        return () => {
            stopped = true;
            controller.abort();
            if (timerId) window.clearTimeout(timerId);
        };
    }, [aliasSlug, fetchBroadcastSnapshot, router.isReady, validId]);

    const tournament = summary?.tournament || null;
    const slotBadge = resolveSlotBadge(tournament);
    const currentRound = Number(summary?.currentRound || 0);
    const totalRounds = Number(summary?.field?.rounds || tournament?.format?.rounds || 0);
    const stateLabel = resolveStateLabel(tournament?.state, currentRound);
    const remainingCount = resolveRemainingCount(summary, tournament);
    const prizePool = Number(
        summary?.result?.prizePool
        ?? tournament?.projectedPrizePool
        ?? tournament?.estimatedPrizePool
        ?? 0,
    );
    const champion = summary?.result?.champion || null;

    const activeRoundInfo = useMemo(() => {
        const rounds = Array.isArray(summary?.rounds) ? summary.rounds : [];
        return rounds.find((r) => Number(r?.roundNumber) === currentRound) || rounds[rounds.length - 1] || null;
    }, [currentRound, summary?.rounds]);

    const clockSeconds = useMemo(() => {
        if (!nowMs || !tournament) return null;
        if (['live', 'held'].includes(tournament.state) && activeRoundInfo?.deadlineAt) {
            return secondsUntil(activeRoundInfo.deadlineAt, nowMs);
        }
        if (['registration', 'scheduled'].includes(tournament.state) && tournament.startsAt) {
            return secondsUntil(tournament.startsAt, nowMs);
        }
        return null;
    }, [activeRoundInfo?.deadlineAt, nowMs, tournament]);

    const roundLabel = useMemo(() => {
        if (!currentRound) return 'Main Bracket';
        if (totalRounds > 0 && currentRound === totalRounds) return 'Championship Final';
        if (totalRounds >= 2 && currentRound === totalRounds - 1) return 'Semifinals';
        return totalRounds > 0 ? `Round ${currentRound} Of ${totalRounds}` : `Round ${currentRound}`;
    }, [currentRound, totalRounds]);

    const visibleMatchups = matchups.slice(0, isVertical ? 3 : 4);
    const isLiveTone = ['live', 'held', 'settling'].includes(String(tournament?.state || '').toLowerCase());

    return (
        <>
            <Head>
                <title>{tournament ? `${nightlyDisplayName(tournament.name)} | Live Broadcast Overlay` : 'Smarter.Poker Trivia Live Overlay'}</title>
                <meta name="robots" content="noindex, nofollow" />
            </Head>
            <style jsx global>{`
                html, body, #__next {
                    margin: 0;
                    padding: 0;
                    background: ${isDarkTheme ? '#040d18' : 'transparent'} !important;
                    overflow-x: hidden;
                    max-width: 100%;
                }
            `}</style>
            <main
                className="smarterdesign"
                data-trivia-live-embed="true"
                data-embed-aspect={isVertical ? '9:16' : '16:9'}
                data-embed-theme={isDarkTheme ? 'dark' : 'transparent'}
                data-embed-alias={aliasSlug || undefined}
                data-resolved-tournament-id={resolvedTournamentId || undefined}
                style={{
                    width: '100%',
                    maxWidth: isVertical ? '460px' : '1280px',
                    minHeight: isDarkTheme ? '100vh' : 'auto',
                    margin: '0 auto',
                    padding: isVertical ? '16px 14px' : '18px 22px',
                    boxSizing: 'border-box',
                    background: isDarkTheme ? '#040d18' : 'transparent',
                    color: '#f2f7ff',
                    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
                    overflowX: 'hidden',
                }}
            >
                <section
                    aria-label="Smarter.Poker Live Trivia Broadcast Scoreboard"
                    style={{
                        background: 'rgba(4, 13, 24, 0.9)',
                        border: '2px solid #445e77',
                        borderRadius: '14px',
                        padding: isVertical ? '14px' : '16px 20px',
                        boxShadow: '0 14px 36px rgba(0, 0, 0, 0.52)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '12px',
                    }}
                >
                    <header
                        style={{
                            display: 'flex',
                            flexDirection: isVertical ? 'column' : 'row',
                            justifyContent: 'space-between',
                            alignItems: isVertical ? 'flex-start' : 'center',
                            gap: '10px',
                            borderBottom: '1px solid rgba(134, 218, 255, 0.22)',
                            paddingBottom: '10px',
                        }}
                    >
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0 }}>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                                <span
                                    data-embed-slot-badge="true"
                                    style={{
                                        padding: '4px 10px',
                                        borderRadius: '999px',
                                        border: '1px solid #86daff',
                                        background: 'rgba(12, 85, 192, 0.42)',
                                        color: '#f2f7ff',
                                        fontSize: '12px',
                                        fontWeight: 800,
                                        letterSpacing: '0.03em',
                                    }}
                                >
                                    {slotBadge}
                                </span>
                                <span
                                    data-embed-status-pill="true"
                                    style={{
                                        padding: '4px 10px',
                                        borderRadius: '999px',
                                        border: `1px solid ${isLiveTone ? '#4ade80' : '#445e77'}`,
                                        background: isLiveTone ? 'rgba(74, 222, 128, 0.16)' : '#0a1829',
                                        color: isLiveTone ? '#4ade80' : '#86daff',
                                        fontSize: '12px',
                                        fontWeight: 700,
                                    }}
                                >
                                    {stateLabel}
                                </span>
                            </div>
                            <h1 style={{ margin: '2px 0 0', fontSize: isVertical ? '1.08rem' : '1.28rem', fontWeight: 800, color: '#f2f7ff', lineHeight: 1.2 }}>
                                {tournament ? nightlyDisplayName(tournament.name) : 'Smarter.Poker Live Trivia'}
                            </h1>
                        </div>

                        <div
                            style={{
                                display: 'flex',
                                flexWrap: 'wrap',
                                gap: '10px',
                                alignItems: 'center',
                            }}
                        >
                            {clockSeconds !== null ? (
                                <div
                                    role="timer"
                                    aria-label={`Round Clock ${formatCountdown(clockSeconds)}`}
                                    style={{
                                        padding: '6px 12px',
                                        borderRadius: '8px',
                                        border: `1px solid ${clockSeconds <= 30 ? '#ff5b6e' : '#86daff'}`,
                                        background: '#0a1829',
                                        textAlign: 'center',
                                        minWidth: '92px',
                                    }}
                                >
                                    <div style={{ fontSize: '11px', color: '#bdd0e2', fontWeight: 600 }}>
                                        {tournament?.state === 'live' ? 'Round Clock' : 'Starts In'}
                                    </div>
                                    <div style={{ fontSize: '1rem', fontWeight: 800, fontVariantNumeric: 'tabular-nums', color: clockSeconds <= 30 ? '#ff5b6e' : '#86daff' }}>
                                        {formatCountdown(clockSeconds)}
                                    </div>
                                </div>
                            ) : null}

                            <div
                                style={{
                                    padding: '6px 12px',
                                    borderRadius: '8px',
                                    border: '1px solid #445e77',
                                    background: '#0a1829',
                                    textAlign: 'center',
                                    minWidth: '84px',
                                }}
                            >
                                <div style={{ fontSize: '11px', color: '#bdd0e2', fontWeight: 600 }}>Field Left</div>
                                <div style={{ fontSize: '1rem', fontWeight: 800, fontVariantNumeric: 'tabular-nums', color: '#f2f7ff' }}>
                                    {exactDiamonds(remainingCount)}
                                </div>
                            </div>

                            <div
                                style={{
                                    padding: '6px 12px',
                                    borderRadius: '8px',
                                    border: '1px solid #445e77',
                                    background: '#0a1829',
                                    textAlign: 'center',
                                    minWidth: '96px',
                                }}
                            >
                                <div style={{ fontSize: '11px', color: '#bdd0e2', fontWeight: 600 }}>Prize Pool</div>
                                <div style={{ fontSize: '1rem', fontWeight: 800, fontVariantNumeric: 'tabular-nums', color: '#4ade80' }}>
                                    {exactDiamonds(prizePool)}
                                </div>
                            </div>
                        </div>
                    </header>

                    {loading ? (
                        <div role="status" style={{ padding: '12px', fontSize: '0.88rem', color: '#bdd0e2' }}>
                            Connecting To Smarter.Poker Broadcast Feed...
                        </div>
                    ) : loadError && !tournament ? (
                        <div role="alert" style={{ padding: '12px', fontSize: '0.88rem', color: '#ff5b6e' }}>
                            {loadError}
                        </div>
                    ) : (
                        <>
                            {champion ? (
                                <div
                                    data-embed-champion="true"
                                    style={{
                                        padding: '12px 14px',
                                        borderRadius: '10px',
                                        border: '1px solid #4ade80',
                                        background: 'rgba(74, 222, 128, 0.12)',
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                        gap: '10px',
                                        flexWrap: 'wrap',
                                    }}
                                >
                                    <div>
                                        <div style={{ fontSize: '12px', fontWeight: 700, color: '#4ade80' }}>Tournament Champion</div>
                                        <div style={{ fontSize: '1.1rem', fontWeight: 800, color: '#f2f7ff' }}>
                                            {participantLabel(champion)}
                                        </div>
                                    </div>
                                    <div style={{ fontSize: '1rem', fontWeight: 800, color: '#4ade80', fontVariantNumeric: 'tabular-nums' }}>
                                        {exactDiamonds(champion.payout || 0)} Diamonds
                                    </div>
                                </div>
                            ) : null}

                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                <span style={{ fontSize: '12px', fontWeight: 700, color: '#86daff' }}>
                                    Featured Tables: {roundLabel}
                                </span>
                                {loadError ? (
                                    <span style={{ fontSize: '12px', color: '#ff5b6e' }}>{loadError}</span>
                                ) : null}
                            </div>

                            {visibleMatchups.length === 0 ? (
                                <div style={{ padding: '10px 12px', borderRadius: '8px', background: '#0a1829', border: '1px solid #445e77', fontSize: '0.84rem', color: '#bdd0e2' }}>
                                    Bracket Pairings Lock When The Round Opens.
                                </div>
                            ) : (
                                <div
                                    style={{
                                        display: 'grid',
                                        gridTemplateColumns: isVertical ? '1fr' : 'repeat(auto-fit, minmax(240px, 1fr))',
                                        gap: '10px',
                                    }}
                                >
                                    {visibleMatchups.map((matchup, idx) => {
                                        const seats = Array.isArray(matchup.seats) ? matchup.seats : [];
                                        const home = seats[0] || null;
                                        const away = seats[1] || null;
                                        const homeWon = Boolean(matchup.winnerEntrantId && home?.entrantId === matchup.winnerEntrantId);
                                        const awayWon = Boolean(matchup.winnerEntrantId && away?.entrantId === matchup.winnerEntrantId);
                                        return (
                                            <article
                                                key={matchup.matchupId || idx}
                                                style={{
                                                    padding: '10px 12px',
                                                    borderRadius: '10px',
                                                    background: '#0a1829',
                                                    border: '1px solid #445e77',
                                                    display: 'flex',
                                                    flexDirection: 'column',
                                                    gap: '6px',
                                                }}
                                            >
                                                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', color: '#86daff', fontWeight: 700 }}>
                                                    <span>Table {Number.isFinite(Number(matchup.slot)) ? Number(matchup.slot) + 1 : idx + 1}</span>
                                                    <span>{matchup.status === 'resolved' ? 'Final' : 'Live'}</span>
                                                </div>
                                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', fontSize: '0.88rem' }}>
                                                    <span style={{ fontWeight: homeWon ? 800 : 600, color: homeWon ? '#4ade80' : '#f2f7ff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                        {home?.seed ? `#${home.seed} ` : ''}{participantLabel(home, 'TBD')}
                                                    </span>
                                                    <span style={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums', color: homeWon ? '#4ade80' : '#86daff' }}>
                                                        {formatSeatScore(home)}
                                                    </span>
                                                </div>
                                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', fontSize: '0.88rem' }}>
                                                    <span style={{ fontWeight: awayWon ? 800 : 600, color: awayWon ? '#4ade80' : '#bdd0e2', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                        {matchup.isBye ? 'Bye' : `${away?.seed ? `#${away.seed} ` : ''}${participantLabel(away, 'TBD')}`}
                                                    </span>
                                                    <span style={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums', color: awayWon ? '#4ade80' : '#86daff' }}>
                                                        {matchup.isBye ? 'Bye' : formatSeatScore(away)}
                                                    </span>
                                                </div>
                                            </article>
                                        );
                                    })}
                                </div>
                            )}
                        </>
                    )}

                    <footer
                        style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '8px',
                            flexWrap: 'wrap',
                            borderTop: '1px solid rgba(134, 218, 255, 0.16)',
                            paddingTop: '8px',
                            fontSize: '12px',
                            color: '#bdd0e2',
                        }}
                    >
                        <strong style={{ color: '#86daff' }}>Smarter.Poker Live Trivia</strong>
                        <span>Play Free Daily At Smarter.Poker/Hub/Trivia</span>
                    </footer>
                </section>
            </main>
        </>
    );
}
