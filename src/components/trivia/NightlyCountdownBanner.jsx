import { useEffect, useState } from 'react';
import Link from 'next/link';
import { authedFetch } from '../../lib/authUtils';
import {
    exactDiamonds,
    formatCountdown,
    secondsUntil,
} from './tournaments/tournamentModel.mjs';
import { eventDayWord, eventShortClockLabel, eventSlotName } from './tournaments/eventSlots.mjs';

const DISMISS_KEY_PREFIX = 'sp.trivia.nightly-countdown-dismissed:';

/**
 * Lightweight, dismissible Nightly Trivia countdown banner shown when an
 * upcoming or live Nightly Tournament is open for registration or starting
 * soon. Reads the authoritative /api/trivia/nightly/schedule DTO and never
 * fabricates prize pools or free-entry eligibility.
 */
export default function NightlyCountdownBanner({ enabled = true, signedIn = false }) {
    const [event, setEvent] = useState(null);
    const [nowMs, setNowMs] = useState(() => Date.now());
    const [dismissedId, setDismissedId] = useState('');

    useEffect(() => {
        if (!enabled) return undefined;
        let active = true;
        const controller = new AbortController();
        const requestImpl = signedIn ? authedFetch : fetch;
        (async () => {
            try {
                const response = await requestImpl('/api/trivia/nightly/schedule?days=2', {
                    method: 'GET',
                    signal: controller.signal,
                    cache: 'no-store',
                });
                const payload = await response.json().catch(() => null);
                if (!active || !response.ok || payload?.success !== true) return;
                const instances = Array.isArray(payload.instances) ? payload.instances : [];
                const next = instances.find((item) => (
                    item
                    && item.scheduleKind === 'public_nightly'
                    && ['registration', 'scheduled', 'held', 'live'].includes(item.state)
                ));
                if (!next) return;
                try {
                    const stored = window.sessionStorage?.getItem(`${DISMISS_KEY_PREFIX}${next.tournamentId}`);
                    if (stored === '1') setDismissedId(next.tournamentId);
                } catch {
                    // Storage unavailable; banner remains dismissible in state.
                }
                setEvent(next);
                setNowMs(Date.now());
            } catch {
                // Non-blocking promotional banner.
            }
        })();
        return () => {
            active = false;
            controller.abort();
        };
    }, [enabled, signedIn]);

    useEffect(() => {
        if (!event || !['registration', 'scheduled', 'held'].includes(event.state)) return undefined;
        const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, [event]);

    if (!enabled || !event || dismissedId === event.tournamentId) return null;

    const startsIn = secondsUntil(event.startsAt, nowMs);
    const isLive = event.state === 'live';
    const isHeld = event.state === 'held';
    const isEntered = event.viewer?.entered === true;
    const isFreeFirst = event.viewer?.firstNightlyFree === true && !isEntered;
    const poolAmount = event.prizePoolBasis === 'projected' && Number(event.projectedPrizePool) > 0
        ? Number(event.projectedPrizePool)
        : Number(event.estimatedPrizePool || 0);
    const poolLabel = poolAmount > 0
        ? `${exactDiamonds(poolAmount)} Diamond ${event.prizePoolBasis === 'projected' ? 'Projected Pool' : 'Pool'}`
        : `${eventShortClockLabel(event)} ${eventSlotName(event)} Bracket`;

    const handleDismiss = () => {
        setDismissedId(event.tournamentId);
        try {
            window.sessionStorage?.setItem(`${DISMISS_KEY_PREFIX}${event.tournamentId}`, '1');
        } catch {
            // Ignore storage write errors.
        }
    };

    const ctaHref = `/hub/trivia/tournaments?tournamentId=${encodeURIComponent(event.tournamentId)}`;
    const ctaLabel = isEntered
        ? 'Open My Run'
        : isLive
            ? 'Watch Live Bracket'
            : isFreeFirst
                ? 'Enter Free Tonight'
                : 'Enter Nightly';

    return (
        <section
            data-nightly-countdown-banner="true"
            aria-label="Tonight Nightly Trivia Countdown"
            className="smarterdesign sd-panel"
            style={{
                marginBottom: '16px',
                padding: '12px 16px',
                border: '1px solid #86daff',
                background: '#0a1829',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                flexWrap: 'wrap',
            }}
        >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span className="tc-label" style={{ color: '#86daff' }}>
                        {isLive ? 'Nightly Trivia Live Now' : isHeld ? 'Nightly Field Locked' : `${eventDayWord(event)} At ${eventShortClockLabel(event)}`}
                    </span>
                    {isFreeFirst ? (
                        <span className="tc-ink--green" style={{ fontSize: '0.82rem', fontWeight: 700 }}>
                            Your First Nightly Is Free
                        </span>
                    ) : null}
                </div>
                <strong style={{ color: '#f2f7ff', fontSize: '0.96rem' }}>
                    {isLive
                        ? `Single Elimination In Progress | ${poolLabel}`
                        : startsIn !== null && startsIn > 0
                            ? `Starts In ${formatCountdown(startsIn)} | ${poolLabel}`
                            : `Registration Open | ${poolLabel}`}
                </strong>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <Link
                    href={ctaHref}
                    className="sd-button sd-primary"
                    data-nightly-countdown-cta="true"
                    style={{
                        minHeight: '44px',
                        padding: '8px 14px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        textDecoration: 'none',
                    }}
                >
                    {ctaLabel}
                </Link>
                <button
                    type="button"
                    className="tc-word tc-ink--silver"
                    aria-label="Dismiss Nightly Countdown Banner"
                    onClick={handleDismiss}
                    style={{
                        minHeight: '44px',
                        padding: '8px 10px',
                        border: '1px solid #445e77',
                        borderRadius: '8px',
                        background: '#050607',
                        color: '#bdd0e2',
                        cursor: 'pointer',
                    }}
                >
                    Dismiss
                </button>
            </div>
        </section>
    );
}
