import Link from 'next/link';
import useNextNightly from '../../hooks/useNextNightly';
import { formatNightlyClock } from '../../lib/trivia/nightlyScheduleClient.mjs';
import styles from './NightlyHubCountdown.module.css';

/**
 * Countdown plate for the World Hub's Trivia card. It belongs to that card:
 * WorldHub renders it only while the Trivia card is the centred card, in the
 * empty band under the card, so it never covers artwork and never appears as
 * a free-standing promotion. It reserves no layout (absolute inside the
 * carousel stage) and renders nothing when no Nightly is upcoming.
 */
export default function NightlyHubCountdown({ active = false }) {
    const { countdown } = useNextNightly({ enabled: active });
    if (!active || !countdown) return null;
    const href = countdown.tournamentId
        ? `/hub/trivia/tournaments?tournamentId=${encodeURIComponent(countdown.tournamentId)}`
        : '/hub/trivia/tournaments';
    const clock = countdown.seconds !== null && countdown.seconds > 0 ? formatNightlyClock(countdown.seconds) : '';
    return (
        <Link
            href={href}
            prefetch={false}
            className={styles.plate}
            data-hub-nightly-countdown={countdown.state}
            aria-label={clock ? `${countdown.label} ${clock}. 8 PM CT. Open The Tournament.` : `${countdown.label}. Open The Tournament.`}
        >
            <span className={styles.label}>{countdown.label}</span>
            {clock ? <span className={styles.clock} role="timer" aria-hidden="true">{clock}</span> : null}
            <span className={styles.when}>8 PM CT</span>
        </Link>
    );
}
