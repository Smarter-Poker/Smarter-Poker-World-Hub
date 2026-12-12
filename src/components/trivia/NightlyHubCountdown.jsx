import Link from 'next/link';
import useNextNightly from '../../hooks/useNextNightly';
import { formatNightlyClock, nightlyEventFacts } from '../../lib/trivia/nightlyScheduleClient.mjs';
import styles from './NightlyHubCountdown.module.css';

/**
 * Countdown plate for the World Hub's Trivia card. It belongs to that card:
 * WorldHub renders it only while the Trivia card is the centred card, in the
 * empty band under the card, so it never covers artwork and never appears as
 * a free-standing promotion. It reserves no layout (absolute inside the
 * carousel stage) and renders nothing when no Nightly is upcoming.
 */
export default function NightlyHubCountdown({ active = false }) {
    const { event, countdown } = useNextNightly({ enabled: active });
    if (!active || !countdown) return null;
    const href = countdown.tournamentId
        ? `/hub/trivia/tournaments?tournamentId=${encodeURIComponent(countdown.tournamentId)}`
        : '/hub/trivia/tournaments';
    const clock = countdown.seconds !== null && countdown.seconds > 0 ? formatNightlyClock(countdown.seconds) : '';
    // Pool and field come from the same shared schedule read: no extra request.
    const { poolLabel, enteredLabel } = nightlyEventFacts(event);
    const facts = [poolLabel, enteredLabel].filter(Boolean).join(' | ');
    const slotTimeLabel = countdown.slotTimeLabel || '8 PM CT';
    const spoken = `${countdown.label}${clock ? ` ${clock}` : ''}. ${slotTimeLabel}.${facts ? ` ${facts}.` : ''} Open The Tournament.`;
    return (
        <Link
            href={href}
            prefetch={false}
            className={styles.plate}
            data-hub-nightly-countdown={countdown.state}
            aria-label={spoken}
        >
            <span className={styles.top}>
                <span className={styles.label}>{countdown.label}</span>
                {clock ? <span className={styles.clock} role="timer" aria-hidden="true">{clock}</span> : null}
            </span>
            <span className={styles.meta} data-hub-nightly-facts={facts ? 'true' : 'false'}>
                <span className={styles.when}>{slotTimeLabel}</span>
                {facts ? <span>{facts}</span> : null}
            </span>
        </Link>
    );
}
