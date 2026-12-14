import { useEffect, useMemo, useState } from 'react';
import { TriviaGlassAction } from './console/TriviaConsole';
import {
    exactDiamonds,
    formatCountdown,
    participantLabel,
    secondsUntil,
} from './tournaments/tournamentModel.mjs';
import { toTitleCase } from '../../lib/trivia/titleCase';

const PICK_STORAGE_PREFIX = 'sp:trivia:watch-final-pick:';

function seatKey(seat) {
    if (!seat || typeof seat !== 'object') return '';
    const raw = seat.entrantId ?? seat.userId ?? seat.playerId ?? seat.id ?? seat.displayName ?? '';
    return String(raw).trim();
}

function roundStageTitle(roundNumber, totalRounds, semiRound, finalRound) {
    if (totalRounds >= 1 && roundNumber >= finalRound) return 'Championship Final';
    if (totalRounds >= 2 && roundNumber === semiRound) return 'Semifinals';
    return `Round ${exactDiamonds(roundNumber || 1)}`;
}

function readStoredPick(storageKey) {
    if (!storageKey || typeof window === 'undefined') return '';
    try {
        return String(window.sessionStorage?.getItem(storageKey) || '').trim();
    } catch {
        return '';
    }
}

export default function WatchFinalSpectatorPanel({
    tournament = null,
    summary = null,
    myRun = null,
    matchups = [],
    nowMs = null,
    onWatchRound = null,
}) {
    const tournamentId = String(tournament?.tournamentId || tournament?.id || '').trim();
    const storageKey = tournamentId ? `${PICK_STORAGE_PREFIX}${tournamentId}` : '';
    const [pickedChampionKey, setPickedChampionKey] = useState('');

    useEffect(() => {
        setPickedChampionKey(readStoredPick(storageKey));
    }, [storageKey]);

    const totalRounds = Number(summary?.field?.rounds || tournament?.format?.rounds || 0);
    const currentRound = Number(summary?.currentRound || tournament?.currentRound || 1);
    const semiRound = totalRounds >= 2 ? totalRounds - 1 : 1;
    const finalRound = totalRounds >= 1 ? totalRounds : currentRound;

    const safeMatchups = useMemo(
        () => (Array.isArray(matchups) ? matchups.filter(Boolean) : []),
        [matchups],
    );

    const contenders = useMemo(() => {
        const map = new Map();
        for (const matchup of safeMatchups) {
            const seats = Array.isArray(matchup.seats) ? matchup.seats : [];
            for (const seat of seats) {
                if (!seat) continue;
                const key = seatKey(seat);
                if (!key || map.has(key)) continue;
                map.set(key, {
                    key,
                    name: participantLabel(seat),
                    seed: seat.seed ?? null,
                    isHouse: seat.participantKind === 'horse',
                });
            }
        }
        return Array.from(map.values()).slice(0, 8);
    }, [safeMatchups]);

    const activeDeadlineSeconds = useMemo(() => {
        const roundsMeta = Array.isArray(summary?.rounds) ? summary.rounds : [];
        const matchRow = roundsMeta.find((row) => Number(row?.roundNumber) === currentRound);
        const deadlineIso = matchRow?.deadlineAt || null;
        if (!deadlineIso || !Number.isFinite(nowMs)) return null;
        return secondsUntil(deadlineIso, nowMs);
    }, [currentRound, nowMs, summary?.rounds]);

    if (!tournament || tournament.state !== 'live') return null;

    const isLateRound = totalRounds >= 2 ? currentRound >= semiRound : currentRound >= 1;
    const isViewerSpectating = !myRun?.entered || myRun?.entrant?.status === 'eliminated';
    if (!isLateRound && !isViewerSpectating) return null;

    const handlePickChampion = (key) => {
        const clean = String(key || '').trim();
        const next = clean === pickedChampionKey ? '' : clean;
        setPickedChampionKey(next);
        if (!storageKey || typeof window === 'undefined') return;
        try {
            if (next) window.sessionStorage?.setItem(storageKey, next);
            else window.sessionStorage?.removeItem(storageKey);
        } catch {
            // sessionStorage unavailable
        }
    };

    const pickedContender = contenders.find((item) => item.key === pickedChampionKey) || null;
    const stageTitle = roundStageTitle(currentRound, totalRounds, semiRound, finalRound);

    return (
        <section
            data-watch-final-rail="true"
            aria-label="Watch Final Live Spectator Rail"
            style={{
                border: '1px solid #86daff',
                borderRadius: '10px',
                background: '#0a1829',
                padding: '12px 14px',
                marginBottom: '12px',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
            }}
        >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    <span className="tc-label" style={{ color: '#86daff' }}>Watch Final Spectator Rail</span>
                    <strong style={{ color: '#f2f7ff', fontSize: '0.96rem' }}>
                        {`${stageTitle} Live`}
                    </strong>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    {activeDeadlineSeconds !== null ? (
                        <span
                            data-watch-final-clock="true"
                            style={{
                                padding: '4px 10px',
                                borderRadius: '999px',
                                border: activeDeadlineSeconds <= 30 ? '1px solid #ff5b6e' : '1px solid #445e77',
                                background: '#040d18',
                                color: activeDeadlineSeconds <= 30 ? '#ff5b6e' : '#86daff',
                                fontSize: '12px',
                                fontWeight: 700,
                            }}
                        >
                            {`Round Clock: ${formatCountdown(activeDeadlineSeconds)}`}
                        </span>
                    ) : null}
                    {typeof onWatchRound === 'function' ? (
                        <TriviaGlassAction
                            label={currentRound >= finalRound ? 'Open Final Bracket' : 'Watch Live Bracket'}
                            ink="blue"
                            onClick={() => onWatchRound(currentRound >= finalRound ? finalRound : currentRound)}
                        />
                    ) : null}
                </div>
            </div>

            {safeMatchups.length > 0 ? (
                <div
                    aria-label="Active Finalist Matchups"
                    style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
                        gap: '8px',
                    }}
                >
                    {safeMatchups.slice(0, 4).map((matchup) => {
                        const seatA = matchup.seats?.[0] || null;
                        const seatB = matchup.seats?.[1] || null;
                        const matchRound = Number(matchup.roundNumber || currentRound);
                        const matchStatus = toTitleCase(String(matchup.status || 'live').replace(/_/g, ' '));
                        return (
                            <article
                                key={matchup.matchupId || `${matchRound}-${matchup.slot}`}
                                style={{
                                    border: '1px solid #445e77',
                                    borderRadius: '8px',
                                    background: '#040d18',
                                    padding: '10px 12px',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: '6px',
                                }}
                            >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                                    <span style={{ color: '#86daff', fontSize: '12px', fontWeight: 700 }}>
                                        {roundStageTitle(matchRound, totalRounds, semiRound, finalRound)}
                                    </span>
                                    <span style={{ color: matchup.status === 'resolved' ? '#4ade80' : '#bdd0e2', fontSize: '12px', fontWeight: 700 }}>
                                        {matchStatus}
                                    </span>
                                </div>
                                {[seatA, seatB].map((seat, idx) => {
                                    const isWinner = Boolean(seat && matchup.winnerEntrantId && matchup.winnerEntrantId === seat.entrantId);
                                    const label = seat ? participantLabel(seat) : 'Awaiting Finalist';
                                    const scoreStr = !seat
                                        ? 'Pending'
                                        : seat.state === 'bye'
                                            ? 'Bye'
                                            : seat.correct !== null && seat.correct !== undefined
                                                ? `${exactDiamonds(seat.correct)} Correct / ${exactDiamonds(seat.answered)} Ans`
                                                : `${exactDiamonds(seat.answered)} Answered`;
                                    return (
                                        <div
                                            key={seat ? (seatKey(seat) || idx) : `empty-${idx}`}
                                            style={{
                                                display: 'flex',
                                                justifyContent: 'space-between',
                                                alignItems: 'center',
                                                gap: '8px',
                                                padding: '5px 8px',
                                                borderRadius: '6px',
                                                background: '#050607',
                                                border: isWinner ? '1px solid #4ade80' : '1px solid #445e77',
                                            }}
                                        >
                                            <strong style={{ color: isWinner ? '#4ade80' : '#f2f7ff', fontSize: '13px' }}>
                                                {label}
                                            </strong>
                                            <span style={{ color: isWinner ? '#4ade80' : '#bdd0e2', fontSize: '12px', fontWeight: 600 }}>
                                                {scoreStr}
                                            </span>
                                        </div>
                                    );
                                })}
                            </article>
                        );
                    })}
                </div>
            ) : (
                <p className="trivia-console-copy tc-ink--silver" style={{ margin: 0, fontSize: '13px' }}>
                    Live Finalist Matchups Stream Here Automatically As The Bracket Advances.
                </p>
            )}

            {contenders.length > 0 ? (
                <div
                    data-pick-champion-widget="true"
                    style={{
                        border: '1px solid #445e77',
                        borderRadius: '8px',
                        background: '#050607',
                        padding: '10px 12px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                    }}
                >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <strong style={{ color: '#f2f7ff', fontSize: '13px' }}>Pick The Champion</strong>
                        <span style={{ color: '#bdd0e2', fontSize: '12px' }}>
                            Just For Fun - Local Prediction Only (No Diamonds Wagered)
                        </span>
                    </div>
                    <div role="group" aria-label="Pick The Champion Prediction Selector" style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                        {contenders.map((contender) => {
                            const selected = contender.key === pickedChampionKey;
                            return (
                                <button
                                    key={contender.key}
                                    type="button"
                                    aria-pressed={selected}
                                    data-champion-pick={contender.key}
                                    onClick={() => handlePickChampion(contender.key)}
                                    style={{
                                        minHeight: '44px',
                                        padding: '6px 12px',
                                        borderRadius: '8px',
                                        border: selected ? '1px solid #4ade80' : '1px solid #445e77',
                                        background: selected ? '#0a1829' : '#040d18',
                                        color: selected ? '#4ade80' : '#f2f7ff',
                                        fontSize: '13px',
                                        fontWeight: 700,
                                        cursor: 'pointer',
                                    }}
                                >
                                    {selected ? `Picked: ${contender.name}` : contender.name}
                                </button>
                            );
                        })}
                    </div>
                    {pickedContender ? (
                        <p role="status" aria-live="polite" style={{ margin: 0, color: '#4ade80', fontSize: '12px', fontWeight: 700 }}>
                            {`Your Champion Pick: ${pickedContender.name} (Saved For This Session)`}
                        </p>
                    ) : null}
                </div>
            ) : null}
        </section>
    );
}
