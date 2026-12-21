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
const SEAT_TICKET_DISMISS_PREFIX = 'sp.trivia.seat-ticket-dismissed:';

function readDismissedSeatTicket(tournamentId) {
    if (!tournamentId || typeof window === 'undefined') return false;
    try {
        return window.sessionStorage?.getItem(`${SEAT_TICKET_DISMISS_PREFIX}${tournamentId}`) === '1';
    } catch {
        return false;
    }
}

function writeDismissedSeatTicket(tournamentId) {
    if (!tournamentId || typeof window === 'undefined') return;
    try {
        window.sessionStorage?.setItem(`${SEAT_TICKET_DISMISS_PREFIX}${tournamentId}`, '1');
    } catch {
        // Ignore storage write errors.
    }
}

function seatTicketMilestoneBucket(secondsRemaining) {
    if (!Number.isFinite(secondsRemaining) || secondsRemaining <= 0) return '';
    if (secondsRemaining <= 60) return 'Under 1 Minute Remaining';
    if (secondsRemaining <= 300) return '5 Minutes Or Less Remaining';
    if (secondsRemaining <= 600) return '10 Minutes Or Less Remaining';
    if (secondsRemaining <= 900) return '15 Minutes Or Less Remaining';
    if (secondsRemaining <= 1800) return '30 Minutes Or Less Remaining';
    return 'Registration Closing Within The Hour';
}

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
    tournamentsEnabled = true,
    event: eventOverride = null,
    nowMs: nowMsOverride = null,
    onVisibilityChange = null,
    placement = 'inline',
    topOffset = 'calc(var(--sp-header-height, var(--sp-hub-header-reserve, 68px)) + 8px)',
}) {
    const envTournamentsDisabled = (
        (typeof process !== 'undefined' && process?.env?.TRIVIA_TOURNAMENTS_ENABLED === 'false')
        || (typeof process !== 'undefined' && process?.env?.NEXT_PUBLIC_TRIVIA_TOURNAMENTS_ENABLED === 'false')
    );
    const effectiveEnabled = Boolean(enabled && tournamentsEnabled && !envTournamentsDisabled);
    const [fetchedEvent, setFetchedEvent] = useState(null);
    const [serverOffsetMs, setServerOffsetMs] = useState(0);
    const [liveNowMs, setLiveNowMs] = useState(0);
    const [dismissedId, setDismissedId] = useState('');

    useEffect(() => {
        if (!effectiveEnabled || !signedIn || eventOverride) {
            setFetchedEvent(null);
            return undefined;
        }
        let active = true;
        loadNightlySchedule({ fetchImpl: authedFetch, scope: 'viewer' }).then((result) => {
            if (!active || !result) return;
            if (result.payload?.tournamentsEnabled === false || result.payload?.enabled === false) {
                setFetchedEvent(null);
                return;
            }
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
    }, [effectiveEnabled, signedIn, eventOverride]);

    const activeEvent = eventOverride || fetchedEvent;
    const effectiveNowMs = Number.isFinite(Number(nowMsOverride)) ? Number(nowMsOverride) : liveNowMs;

    useEffect(() => {
        const tid = activeEvent?.tournamentId || '';
        if (tid && readDismissedSeatTicket(tid)) {
            setDismissedId(tid);
        }
    }, [activeEvent?.tournamentId]);

    useEffect(() => {
        if (!activeEvent || Number.isFinite(Number(nowMsOverride))) return undefined;
        if (!['registration', 'scheduled'].includes(activeEvent.state)) return undefined;
        const timer = window.setInterval(() => setLiveNowMs(Date.now() + serverOffsetMs), 1000);
        return () => window.clearInterval(timer);
    }, [activeEvent, nowMsOverride, serverOffsetMs]);

    const model = effectiveEnabled && signedIn
        ? evaluateSeatTicketCountdown(activeEvent, effectiveNowMs)
        : null;
    const isVisible = Boolean(model && dismissedId !== model.tournamentId);

    useEffect(() => {
        if (typeof onVisibilityChange === 'function') {
            onVisibilityChange(isVisible);
        }
    }, [isVisible, onVisibilityChange]);

    useEffect(() => {
        syncAppBadge(isVisible);
        return () => {
            if (isVisible) syncAppBadge(false);
        };
    }, [isVisible]);

    if (!isVisible || !model) return null;

    const milestoneText = seatTicketMilestoneBucket(model.secondsRemaining);
    const handleDismiss = () => {
        if (model.tournamentId) {
            writeDismissedSeatTicket(model.tournamentId);
            setDismissedId(model.tournamentId);
        } else {
            setDismissedId('dismissed');
        }
    };

    const pillContent = (
        <aside
            aria-label="Free Seat Ticket Reminder"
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
                marginBottom: placement === 'hub-top-band' ? '0' : '12px',
                borderRadius: '10px',
                background: 'rgba(10, 24, 41, 0.96)',
                border: '1px solid #4ade80',
                color: '#f2f7ff',
                fontSize: '13px',
                lineHeight: 1.4,
                pointerEvents: 'auto',
                width: '100%',
                maxWidth: placement === 'hub-top-band' ? '520px' : undefined,
                boxSizing: 'border-box',
            }}
        >
            <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
                {`${model.eventShortName} Free Seat Ticket Ready. ${milestoneText}.`}
            </span>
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
                    <strong role="timer" aria-live="off" style={{ color: '#86daff', fontVariantNumeric: 'tabular-nums' }}>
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
                    onClick={handleDismiss}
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

    if (placement === 'hub-top-band') {
        return (
            <div
                data-seat-ticket-top-band="true"
                style={{
                    position: 'fixed',
                    top: topOffset || 'calc(var(--sp-header-height, var(--sp-hub-header-reserve, 68px)) + 8px)',
                    left: '12px',
                    right: '12px',
                    zIndex: 8895,
                    display: 'flex',
                    justifyContent: 'center',
                    pointerEvents: 'none',
                }}
            >
                {pillContent}
            </div>
        );
    }

    return pillContent;
}
