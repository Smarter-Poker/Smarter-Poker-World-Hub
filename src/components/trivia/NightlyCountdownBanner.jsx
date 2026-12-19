import { useEffect, useState } from 'react';
import Link from 'next/link';
import { authedFetch } from '../../lib/authUtils';
import {
    loadNightlySchedule,
    nightlyServerOffsetMs,
    pickNextNightly,
} from '../../lib/trivia/nightlyScheduleClient.mjs';
import { NIGHTLY_BANNER_MAIN_LINES, nightlyBannerContent } from './nightlyBannerContent.mjs';

const DISMISS_KEY_PREFIX = 'sp.trivia.nightly-countdown-dismissed:';

/**
 * Nightly Trivia countdown banner on the Trivia lobby. Reads the authoritative
 * /api/trivia/nightly/schedule DTO (shared read) and never fabricates prize
 * pools or free-entry eligibility. Counts down on server time.
 */
export default function NightlyCountdownBanner({ enabled = true, signedIn = false, suppressed = false }) {
    const [event, setEvent] = useState(null);
    const [offsetMs, setOffsetMs] = useState(0);
    const [nowMs, setNowMs] = useState(0);
    const [dismissedId, setDismissedId] = useState('');

    useEffect(() => {
        if (!enabled) return undefined;
        let active = true;
        // One shared schedule read per page (nightlyScheduleClient): the World
        // Hub plate and this banner never cost two requests between them.
        loadNightlySchedule({ fetchImpl: signedIn ? authedFetch : undefined, scope: signedIn ? 'viewer' : 'anon' }).then((result) => {
            if (!active || !result) return;
            const next = pickNextNightly(result.payload);
            if (!next) {
                setEvent(null);
                return;
            }
            try {
                const stored = window.sessionStorage?.getItem(`${DISMISS_KEY_PREFIX}${next.tournamentId}`);
                if (stored === '1') setDismissedId(next.tournamentId);
            } catch {
                // Storage unavailable; banner remains dismissible in state.
            }
            const offset = nightlyServerOffsetMs(result.payload, result.receivedAtMs);
            setOffsetMs(offset);
            setNowMs(Date.now() + offset);
            setEvent(next);
        });
        return () => {
            active = false;
        };
    }, [enabled, signedIn]);

    useEffect(() => {
        if (!event || !['registration', 'scheduled', 'held'].includes(event.state)) return undefined;
        const timer = window.setInterval(() => setNowMs(Date.now() + offsetMs), 1000);
        return () => window.clearInterval(timer);
    }, [event, offsetMs]);

    if (!enabled || suppressed) return null;
    // A player's own Dismiss tap removes the banner (input-driven, not a shift).
    if (event && dismissedId === event.tournamentId) return null;

    const content = nightlyBannerContent(event, nowMs);

    const handleDismiss = () => {
        if (!event) return;
        setDismissedId(event.tournamentId);
        try {
            window.sessionStorage?.setItem(`${DISMISS_KEY_PREFIX}${event.tournamentId}`, '1');
        } catch {
            // Ignore storage write errors.
        }
    };

    return (
        <section
            data-nightly-countdown-banner="true"
            data-banner-state={content.state}
            aria-label="Daily Trivia Tournament Countdown"
            className="smarterdesign sd-panel"
            style={{
                marginBottom: '16px',
                padding: '12px 16px',
                border: '1px solid #86daff',
                background: '#0a1829',
                display: 'grid',
                gridTemplateRows: 'auto auto minmax(44px, auto)',
                rowGap: '8px',
                minWidth: 0,
            }}
        >
            <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
                {content.label}
            </span>
            <span
                className="tc-label"
                style={{ color: '#86daff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}
            >
                {content.label}
            </span>
            <strong
                data-nightly-countdown-line="true"
                role="timer"
                aria-live="off"
                style={{
                    color: '#f2f7ff',
                    fontSize: '0.96rem',
                    lineHeight: 1.3,
                    height: `${1.3 * NIGHTLY_BANNER_MAIN_LINES}em`,
                    minHeight: 44,
                    display: '-webkit-box',
                    WebkitBoxOrient: 'vertical',
                    WebkitLineClamp: NIGHTLY_BANNER_MAIN_LINES,
                    overflow: 'hidden',
                    fontVariantNumeric: 'tabular-nums',
                    minWidth: 0,
                }}
            >
                {content.line}
            </strong>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', minWidth: 0, minHeight: 44 }}>
                <Link
                    href={content.ctaHref}
                    prefetch={false}
                    className="sd-button sd-primary"
                    data-nightly-countdown-cta="true"
                    style={{
                        minHeight: '44px',
                        padding: '8px 14px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        textDecoration: 'none',
                        whiteSpace: 'nowrap',
                    }}
                >
                    {content.ctaLabel}
                </Link>
                <button
                    type="button"
                    className="tc-word tc-ink--silver"
                    aria-label="Dismiss Nightly Countdown Banner"
                    onClick={handleDismiss}
                    disabled={!content.dismissible}
                    style={{
                        minHeight: '44px',
                        padding: '8px 10px',
                        border: '1px solid #445e77',
                        borderRadius: '8px',
                        background: '#050607',
                        color: '#bdd0e2',
                        cursor: content.dismissible ? 'pointer' : 'default',
                        visibility: content.dismissible ? 'visible' : 'hidden',
                    }}
                >
                    Dismiss
                </button>
            </div>
        </section>
    );
}
