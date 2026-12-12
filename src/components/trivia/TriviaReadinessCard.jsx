/**
 * TRIVIA READINESS CARD
 *
 * Reusable #SMARTERDESIGN Hub/Profile Trivia Readiness & Trophy Showcase card.
 * Displays Daily Streak, Elo Tier, Nightly/Matinee Countdown, Seat Ticket badge,
 * Due Leaks count, and a direct CTA to /hub/trivia.
 * 100% SSR-safe, zero unguarded browser globals, Title Case UI copy.
 */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { authedFetch } from '../../lib/authUtils';
import {
    formatNightlyClock,
    loadNightlySchedule,
    nightlyCountdownModel,
    nightlyServerOffsetMs,
    pickNextNightly,
} from '../../lib/trivia/nightlyScheduleClient.mjs';

function formatEloDisplay(eloTier, eloRating) {
    const cleanTier = typeof eloTier === 'string' && eloTier.trim() ? eloTier.trim() : '';
    const numericElo = Number(eloRating);
    if (cleanTier && Number.isFinite(numericElo) && numericElo > 0) {
        return `${cleanTier} ${Math.round(numericElo).toLocaleString('en-US')}`;
    }
    if (cleanTier) return cleanTier;
    if (Number.isFinite(numericElo) && numericElo > 0) {
        return `${Math.round(numericElo).toLocaleString('en-US')} Elo`;
    }
    return 'Unrated';
}

export default function TriviaReadinessCard({
    dailyStreak = 0,
    dailyCompleted = false,
    eloTier = '',
    eloRating = null,
    hasSeatTicket = false,
    dueLeaksCount = 0,
    signedIn = false,
    tournamentsEnabled = true,
    countdownOverride = null,
    trophyCount = null,
}) {
    const [scheduleEvent, setScheduleEvent] = useState(null);
    const [serverOffsetMs, setServerOffsetMs] = useState(0);
    const [nowMs, setNowMs] = useState(0);

    useEffect(() => {
        if (!tournamentsEnabled || countdownOverride) return undefined;
        let active = true;
        loadNightlySchedule({
            fetchImpl: signedIn ? authedFetch : undefined,
            scope: signedIn ? 'viewer' : 'anon',
        }).then((result) => {
            if (!active || !result) return;
            const next = pickNextNightly(result.payload);
            if (!next) return;
            const offset = nightlyServerOffsetMs(result.payload, result.receivedAtMs);
            setServerOffsetMs(offset);
            setNowMs(Date.now() + offset);
            setScheduleEvent(next);
        });
        return () => {
            active = false;
        };
    }, [countdownOverride, signedIn, tournamentsEnabled]);

    useEffect(() => {
        if (!scheduleEvent || !['registration', 'scheduled', 'held'].includes(scheduleEvent.state)) {
            return undefined;
        }
        const timer = window.setInterval(() => setNowMs(Date.now() + serverOffsetMs), 1000);
        return () => window.clearInterval(timer);
    }, [scheduleEvent, serverOffsetMs]);

    const countdownModel = countdownOverride
        ? null
        : (scheduleEvent ? nightlyCountdownModel(scheduleEvent, nowMs) : null);

    const countdownText = countdownOverride
        ? String(countdownOverride)
        : countdownModel
            ? (countdownModel.state === 'countdown'
                ? `${countdownModel.eventShortName || 'Nightly Trivia'} In ${formatNightlyClock(countdownModel.seconds)}`
                : countdownModel.label)
            : (tournamentsEnabled ? '1 PM & 8 PM CT Daily' : 'Daily Trivia Live');

    const safeStreak = Math.max(0, Math.floor(Number(dailyStreak) || 0));
    const safeDueLeaks = Math.max(0, Math.floor(Number(dueLeaksCount) || 0));
    const effectiveSeatTicket = Boolean(
        hasSeatTicket || (scheduleEvent?.viewer?.seatTicket === true && scheduleEvent?.viewer?.entered !== true),
    );
    const safeTrophies = Number.isFinite(Number(trophyCount)) && Number(trophyCount) >= 0
        ? Math.floor(Number(trophyCount))
        : null;

    return (
        <section
            className="smarterdesign sd-panel"
            data-trivia-readiness-card="true"
            aria-label="Poker Trivia Readiness"
            style={{
                padding: '18px',
                borderRadius: '12px',
                background: '#0a1829',
                border: '1px solid #445e77',
                color: '#f2f7ff',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
            }}
        >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <div>
                    <div style={{ fontSize: '12px', fontWeight: 700, color: '#86daff', letterSpacing: '0.03em' }}>
                        Poker Trivia Readiness
                    </div>
                    <h2 style={{ margin: '2px 0 0', fontSize: '18px', fontWeight: 700, color: '#f2f7ff' }}>
                        Trophy &amp; Arena Status
                    </h2>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                    {effectiveSeatTicket ? (
                        <span
                            data-readiness-seat-ticket="true"
                            style={{
                                padding: '4px 10px',
                                borderRadius: '999px',
                                background: 'rgba(74, 222, 128, 0.14)',
                                border: '1px solid #4ade80',
                                color: '#4ade80',
                                fontSize: '12px',
                                fontWeight: 700,
                            }}
                        >
                            Seat Ticket Ready
                        </span>
                    ) : null}
                    {safeTrophies !== null ? (
                        <span
                            data-readiness-trophies="true"
                            style={{
                                padding: '4px 10px',
                                borderRadius: '999px',
                                background: '#040d18',
                                border: '1px solid #86daff',
                                color: '#86daff',
                                fontSize: '12px',
                                fontWeight: 700,
                            }}
                        >
                            {`${safeTrophies.toLocaleString('en-US')} ${safeTrophies === 1 ? 'Trophy' : 'Trophies'}`}
                        </span>
                    ) : null}
                </div>
            </div>

            <dl
                style={{
                    margin: 0,
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))',
                    gap: '10px',
                }}
            >
                <div style={{ padding: '10px 12px', borderRadius: '8px', background: '#040d18', border: '1px solid #243951' }}>
                    <dt style={{ fontSize: '12px', color: '#bdd0e2', marginBottom: '4px' }}>Daily Streak</dt>
                    <dd style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: dailyCompleted ? '#4ade80' : '#f2f7ff' }}>
                        {safeStreak > 0 ? `${safeStreak.toLocaleString('en-US')}-Day Streak` : 'Start Today'}
                    </dd>
                </div>

                <div style={{ padding: '10px 12px', borderRadius: '8px', background: '#040d18', border: '1px solid #243951' }}>
                    <dt style={{ fontSize: '12px', color: '#bdd0e2', marginBottom: '4px' }}>PvP Elo Tier</dt>
                    <dd style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: '#86daff' }}>
                        {formatEloDisplay(eloTier, eloRating)}
                    </dd>
                </div>

                <div style={{ padding: '10px 12px', borderRadius: '8px', background: '#040d18', border: '1px solid #243951' }}>
                    <dt style={{ fontSize: '12px', color: '#bdd0e2', marginBottom: '4px' }}>Next Tournament</dt>
                    <dd
                        data-readiness-countdown="true"
                        role="timer"
                        aria-live="off"
                        style={{ margin: 0, fontSize: '14px', fontWeight: 700, color: '#f2f7ff', fontVariantNumeric: 'tabular-nums' }}
                    >
                        {countdownText}
                    </dd>
                </div>

                <div style={{ padding: '10px 12px', borderRadius: '8px', background: '#040d18', border: '1px solid #243951' }}>
                    <dt style={{ fontSize: '12px', color: '#bdd0e2', marginBottom: '4px' }}>Due Leaks</dt>
                    <dd
                        data-readiness-due-leaks="true"
                        style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: safeDueLeaks > 0 ? '#86daff' : '#4ade80' }}
                    >
                        {safeDueLeaks > 0 ? `${safeDueLeaks.toLocaleString('en-US')} Due Now` : 'All Caught Up'}
                    </dd>
                </div>
            </dl>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                <Link
                    href="/hub/trivia"
                    prefetch={false}
                    data-readiness-open-trivia="true"
                    className="sd-button sd-primary"
                    style={{
                        minHeight: '44px',
                        padding: '0 16px',
                        borderRadius: '8px',
                        background: '#0c4ea9',
                        border: '1px solid #86daff',
                        color: '#f2f7ff',
                        fontSize: '13px',
                        fontWeight: 700,
                        textDecoration: 'none',
                        display: 'inline-flex',
                        alignItems: 'center',
                    }}
                >
                    Open Trivia Arena
                </Link>
                {safeDueLeaks > 0 ? (
                    <Link
                        href="/hub/trivia/study?filter=due"
                        prefetch={false}
                        data-readiness-study-leaks="true"
                        className="sd-button"
                        style={{
                            minHeight: '44px',
                            padding: '0 14px',
                            borderRadius: '8px',
                            background: '#040d18',
                            border: '1px solid #86daff',
                            color: '#86daff',
                            fontSize: '13px',
                            fontWeight: 700,
                            textDecoration: 'none',
                            display: 'inline-flex',
                            alignItems: 'center',
                        }}
                    >
                        {`Drill ${safeDueLeaks} Due ${safeDueLeaks === 1 ? 'Leak' : 'Leaks'}`}
                    </Link>
                ) : null}
                {effectiveSeatTicket ? (
                    <Link
                        href="/hub/trivia/tournaments"
                        prefetch={false}
                        data-readiness-use-ticket="true"
                        className="sd-button"
                        style={{
                            minHeight: '44px',
                            padding: '0 14px',
                            borderRadius: '8px',
                            background: '#040d18',
                            border: '1px solid #4ade80',
                            color: '#4ade80',
                            fontSize: '13px',
                            fontWeight: 700,
                            textDecoration: 'none',
                            display: 'inline-flex',
                            alignItems: 'center',
                        }}
                    >
                        Use Free Seat Ticket
                    </Link>
                ) : null}
            </div>
        </section>
    );
}
