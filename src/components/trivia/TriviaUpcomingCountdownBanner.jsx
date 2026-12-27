import { useEffect, useState } from 'react';
import Link from 'next/link';
import { authedFetch } from '../../lib/authUtils';
import TriviaReminderDock from './TriviaReminderDock';
import {
    loadNightlySchedule,
    nightlyServerOffsetMs,
    pickNextNightly,
} from '../../lib/trivia/nightlyScheduleClient.mjs';
import {
    dismissUpcomingBanner,
    evaluateUpcomingTriviaBanner,
} from '../../lib/trivia/upcomingBannerModel.mjs';
import {
    evaluateRoundOpenAlert,
    fireRoundOpenBrowserNotification,
    markRoundOpenAlerted,
    markRoundOpenDismissed,
} from '../../lib/trivia/roundOpenAlertModel.mjs';

/**
 * Cross-Promo Countdown & Open-Round Pill (`TriviaUpcomingCountdownBanner.jsx`)
 *
 * - Activates inside the 20-minute pre-start window (and first 2 minutes of
 *   late/open start if still joinable) before the 1:00 PM CT and 8:00 PM CT
 *   Trivia tournaments.
 * - Also alerts signed-in registered entrants when a live round (1..8) opens
 *   while they are browsing another Trivia page.
 * - Floats above the footer and never moves the page (`TriviaReminderDock`).
 * - Shares `loadNightlySchedule` cache so mounting alongside existing banners
 *   costs zero duplicate schedule requests.
 */
export default function TriviaUpcomingCountdownBanner({
    enabled = true,
    signedIn = false,
}) {
    const [event, setEvent] = useState(null);
    const [myRun, setMyRun] = useState(null);
    const [offsetMs, setOffsetMs] = useState(0);
    const [nowMs, setNowMs] = useState(0);
    const [dismissTick, setDismissTick] = useState(0);

    useEffect(() => {
        if (!enabled) return undefined;
        let active = true;
        setNowMs(Date.now());
        loadNightlySchedule({
            fetchImpl: signedIn ? authedFetch : undefined,
            scope: signedIn ? 'viewer' : 'anon',
        }).then((result) => {
            if (!active || !result) return;
            const next = pickNextNightly(result.payload);
            const offset = nightlyServerOffsetMs(result.payload, result.receivedAtMs);
            setOffsetMs(offset);
            setNowMs(Date.now() + offset);
            setEvent(next);

            if (signedIn && next?.state === 'live' && next?.viewer?.entered && next?.tournamentId) {
                authedFetch(`/api/trivia/nightly/my-run?tournamentId=${encodeURIComponent(next.tournamentId)}`, {
                    method: 'GET',
                    cache: 'no-store',
                })
                    .then((r) => (r.ok ? r.json() : null))
                    .then((payload) => {
                        if (active && payload?.success) setMyRun(payload);
                    })
                    .catch(() => {});
            } else {
                setMyRun(null);
            }
        });
        return () => {
            active = false;
        };
    }, [enabled, signedIn]);

    useEffect(() => {
        if (!enabled) return undefined;
        const timer = window.setInterval(() => {
            setNowMs(Date.now() + offsetMs);
        }, 1000);
        return () => window.clearInterval(timer);
    }, [enabled, offsetMs]);

    const openRoundAlert = enabled && signedIn && event?.state === 'live' && myRun?.entered
        ? evaluateRoundOpenAlert({
            signedIn,
            tournamentId: event.tournamentId,
            tournamentState: event.state,
            myRun,
            nowMs: nowMs || Date.now(),
        })
        : null;

    useEffect(() => {
        if (!openRoundAlert?.shouldFireTransition || !openRoundAlert.dedupeKey) return;
        markRoundOpenAlerted(undefined, openRoundAlert.dedupeKey);
        fireRoundOpenBrowserNotification(openRoundAlert, {
            onActivate: () => {
                if (typeof window !== 'undefined') {
                    window.location.assign(openRoundAlert.href);
                }
            },
        });
    }, [openRoundAlert]);

    void dismissTick;

    if (!enabled) return null;

    if (openRoundAlert?.bannerVisible) {
        return (
            <TriviaReminderDock>
            <aside
                data-trivia-open-round-cross-banner="true"
                aria-label="Active Tournament Round Open"
                className="smarterdesign"
                style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    padding: '10px 14px',
                    borderRadius: '10px',
                    border: '1px solid #4ade80',
                    background: 'rgba(10, 28, 38, 0.96)',
                    color: '#f2f7ff',
                    fontSize: '13px',
                }}
            >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', flex: '1 1 220px' }}>
                    <span className="tc-label tc-ink--green" style={{ fontSize: '11px', fontWeight: 800 }}>
                        Your Next Round Is Open
                    </span>
                    <strong>{openRoundAlert.headline}</strong>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Link
                        href={openRoundAlert.href}
                        prefetch={false}
                        data-open-round-play-link="true"
                        className="sd-button sd-primary"
                        style={{
                            minHeight: '44px',
                            padding: '0 14px',
                            borderRadius: '8px',
                            background: '#0c4ea9',
                            border: '1px solid #4ade80',
                            color: '#f2f7ff',
                            fontSize: '13px',
                            fontWeight: 700,
                            textDecoration: 'none',
                            display: 'inline-flex',
                            alignItems: 'center',
                        }}
                    >
                        {openRoundAlert.actionLabel}
                    </Link>
                    <button
                        type="button"
                        aria-label="Dismiss Open Round Banner"
                        onClick={() => {
                            markRoundOpenDismissed(undefined, openRoundAlert.dedupeKey);
                            setDismissTick((t) => t + 1);
                        }}
                        style={{
                            minHeight: '44px',
                            minWidth: '44px',
                            padding: '0 10px',
                            borderRadius: '8px',
                            background: '#040d18',
                            border: '1px solid #445e77',
                            color: '#bdd0e2',
                            fontSize: '13px',
                            fontWeight: 700,
                            cursor: 'pointer',
                        }}
                    >
                        Hide
                    </button>
                </div>
            </aside>
            </TriviaReminderDock>
        );
    }

    if (!nowMs) return null;

    const model = evaluateUpcomingTriviaBanner({
        nowMs,
        event,
        signedIn,
    });

    if (!model) return null;

    return (
        <TriviaReminderDock>
        <aside
            data-trivia-upcoming-countdown-banner="true"
            data-upcoming-slot={model.slot}
            data-dismiss-key={model.dismissKey}
            aria-label={`${model.eventLabel} Countdown`}
            className="smarterdesign"
            style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
                padding: '10px 14px',
                borderRadius: '10px',
                border: '1px solid #86daff',
                background: 'rgba(10, 24, 41, 0.96)',
                color: '#f2f7ff',
                fontSize: '13px',
                lineHeight: 1.4,
                width: '100%',
                boxSizing: 'border-box',
            }}
        >
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', flex: '1 1 220px' }}>
                <span
                    style={{
                        padding: '2px 8px',
                        borderRadius: '999px',
                        background: 'rgba(134, 218, 255, 0.14)',
                        border: '1px solid #86daff',
                        color: '#86daff',
                        fontSize: '11px',
                        fontWeight: 700,
                    }}
                >
                    {model.slotClockLabel}
                </span>
                <span style={{ fontWeight: 700 }}>
                    {model.isLateOpen ? (
                        `${model.eventLabel} Starting Now - `
                    ) : (
                        <>
                            {'Trivia Live In '}
                            <strong
                                role="timer"
                                aria-live="off"
                                style={{ color: '#4ade80', fontVariantNumeric: 'tabular-nums' }}
                            >
                                {model.clockText}
                            </strong>
                            {' - '}
                        </>
                    )}
                    <span style={{ color: '#86daff' }}>{model.valueBadge}</span>
                </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                <Link
                    href={model.href}
                    prefetch={false}
                    data-upcoming-banner-cta="true"
                    className="sd-button sd-primary"
                    style={{
                        minHeight: '44px',
                        padding: '0 14px',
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
                    {model.ctaLabel}
                </Link>
                <button
                    type="button"
                    aria-label={`Dismiss ${model.eventLabel} Countdown`}
                    data-upcoming-banner-dismiss="true"
                    onClick={() => {
                        dismissUpcomingBanner(model.dismissKey);
                        setDismissTick((t) => t + 1);
                    }}
                    style={{
                        minHeight: '44px',
                        minWidth: '44px',
                        padding: '0 10px',
                        borderRadius: '8px',
                        background: '#040d18',
                        border: '1px solid #445e77',
                        color: '#bdd0e2',
                        fontSize: '13px',
                        fontWeight: 700,
                        cursor: 'pointer',
                    }}
                >
                    Hide
                </button>
            </div>
        </aside>
        </TriviaReminderDock>
    );
}
