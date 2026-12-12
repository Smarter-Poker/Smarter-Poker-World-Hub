/**
 * SEAT TICKET COUNTDOWN PILL
 *
 * Persistent, non-intrusive #SMARTERDESIGN reminder pill rendered ONLY when a
 * signed-in player holds an unused Daily Seat Ticket within 60 minutes of the
 * 1:00 PM CT Matinee or 8:00 PM CT Nightly lock.
 *
 * Also syncs PWA app badging via navigator.setAppBadge / navigator.clearAppBadge
 * with strict feature detection and cleanup. Zero extra network requests when
 * mounted alongside NightlyCountdownBanner (reuses nightlyScheduleClient cache).
 */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { authedFetch } from '../../lib/authUtils';
import {
    formatNightlyClock,
    loadNightlySchedule,
    nightlyServerOffsetMs,
    pickNextNightly,
    resolveNightlySlotInfo,
} from '../../lib/trivia/nightlyScheduleClient.mjs';

const SEAT_TICKET_WINDOW_SECONDS = 60 * 60; // 60 minutes before lock

function syncAppBadge(active) {
    if (typeof navigator === 'undefined') return;
    try {
        if (active && typeof navigator.setAppBadge === 'function') {
            Promise.resolve(navigator.setAppBadge(1)).catch(() => {});
        } else if (!active && typeof navigator.clearAppBadge === 'function') {
            Promise.resolve(navigator.clearAppBadge()).catch(() => {});
        }
    } catch {
        // Ignore unsupported Badging API errors.
    }
}

export function evaluateSeatTicketCountdown(event, nowMs) {
    if (!event || typeof event !== 'object') return null;
    if (!['registration', 'scheduled'].includes(event.state)) return null;
    const isEntered = event.viewer?.entered === true;
    const hasUnusedTicket = event.viewer?.seatTicket === true && !isEntered;
    if (!hasUnusedTicket) return null;

    const lockMs = Date.parse(event.registrationClosesAt || event.startsAt || '');
    if (!Number.isFinite(lockMs) || !Number.isFinite(nowMs)) return null;

    const secondsRemaining = Math.ceil((lockMs - nowMs) / 1000);
    if (secondsRemaining <= 0 || secondsRemaining > SEAT_TICKET_WINDOW_SECONDS) {
        return null;
    }

    const slot = resolveNightlySlotInfo(event);
    return {
        tournamentId: event.tournamentId || '',
        secondsRemaining,
        clockText: formatNightlyClock(secondsRemaining),
        slotLabel: slot.clockLabel,
        eventShortName: slot.eventShortName,
        href: event.tournamentId
            ? `/hub/trivia/tournaments?tournamentId=${encodeURIComponent(event.tournamentId)}`
            : '/hub/trivia/tournaments',
    };
}

export default function SeatTicketCountdownPill({
    signedIn = false,
    enabled = true,
    event: eventOverride = null,
    nowMs: nowMsOverride = null,
}) {
    const [fetchedEvent, setFetchedEvent] = useState(null);
    const [serverOffsetMs, setServerOffsetMs] = useState(0);
    const [liveNowMs, setLiveNowMs] = useState(0);
    const [dismissedId, setDismissedId] = useState('');

    useEffect(() => {
        if (!enabled || !signedIn || eventOverride) {
            setFetchedEvent(null);
            return undefined;
        }
        let active = true;
        loadNightlySchedule({ fetchImpl: authedFetch, scope: 'viewer' }).then((result) => {
            if (!active || !result) return;
            const next = pickNextNightly(result.payload);
            if (!next) {
                setFetchedEvent(null);
                return;
            }
            const offset = nightlyServerOffsetMs(result.payload, result.receivedAtMs);
            setServerOffsetMs(offset);
            setLiveNowMs(Date.now() + offset);
            setFetchedEvent(next);
        });
        return () => {
            active = false;
        };
    }, [enabled, signedIn, eventOverride]);

    const activeEvent = eventOverride || fetchedEvent;
    const effectiveNowMs = Number.isFinite(Number(nowMsOverride)) ? Number(nowMsOverride) : liveNowMs;

    useEffect(() => {
        if (!activeEvent || Number.isFinite(Number(nowMsOverride))) return undefined;
        if (!['registration', 'scheduled'].includes(activeEvent.state)) return undefined;
        const timer = window.setInterval(() => setLiveNowMs(Date.now() + serverOffsetMs), 1000);
        return () => window.clearInterval(timer);
    }, [activeEvent, nowMsOverride, serverOffsetMs]);

    const model = enabled && signedIn
        ? evaluateSeatTicketCountdown(activeEvent, effectiveNowMs)
        : null;
    const isVisible = Boolean(model && dismissedId !== model.tournamentId);

    useEffect(() => {
        syncAppBadge(isVisible);
        return () => {
            if (isVisible) syncAppBadge(false);
        };
    }, [isVisible]);

    if (!isVisible || !model) return null;

    return (
        <aside
            role="status"
            aria-live="polite"
            data-seat-ticket-countdown-pill="true"
            data-seat-ticket-slot={model.slotLabel}
            className="smarterdesign"
            style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
                padding: '10px 14px',
                marginBottom: '12px',
                borderRadius: '10px',
                background: 'rgba(10, 24, 41, 0.96)',
                border: '1px solid #4ade80',
                color: '#f2f7ff',
                fontSize: '13px',
                lineHeight: 1.4,
            }}
        >
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', flex: '1 1 220px' }}>
                <span
                    style={{
                        padding: '2px 8px',
                        borderRadius: '999px',
                        background: 'rgba(74, 222, 128, 0.16)',
                        border: '1px solid #4ade80',
                        color: '#4ade80',
                        fontSize: '11px',
                        fontWeight: 700,
                    }}
                >
                    Free Seat Ticket
                </span>
                <span style={{ fontWeight: 600 }}>
                    {`${model.eventShortName} (${model.slotLabel}) Locks In `}
                    <strong style={{ color: '#86daff', fontVariantNumeric: 'tabular-nums' }}>
                        {model.clockText}
                    </strong>
                </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                <Link
                    href={model.href}
                    prefetch={false}
                    data-seat-ticket-use-link="true"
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
                    Use Seat Ticket
                </Link>
                <button
                    type="button"
                    aria-label="Dismiss Seat Ticket Reminder"
                    onClick={() => setDismissedId(model.tournamentId)}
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
    );
}
