import { useEffect, useState } from 'react';
import { authedFetch } from '../../../lib/authUtils';
import { nightlyInviteFromSchedule } from '../tournaments/tournamentModel.mjs';
import styles from './DailyTriviaBroadcast.module.css';

/**
 * "Play Tonight's Nightly" call to action under the Daily Trivia result.
 * The server schedule (trivia_tournament_schedule_v1 through
 * /api/trivia/nightly/schedule) decides everything shown: which Nightly is
 * open, its projected prize pool, and whether this account's first Nightly is
 * free. When the schedule cannot be read the card still links to the Nightly.
 */
export default function NightlyInviteCard() {
    const [invite, setInvite] = useState(null);

    useEffect(() => {
        let alive = true;
        (async () => {
            try {
                const response = await authedFetch('/api/trivia/nightly/schedule?days=2');
                const payload = await response.json().catch(() => ({}));
                if (!alive || !response.ok || payload?.success !== true) return;
                setInvite(nightlyInviteFromSchedule(payload));
            } catch {
                // The fallback link below still works without the schedule.
            }
        })();
        return () => { alive = false; };
    }, []);

    if (invite?.entered) {
        return (
            <section className={styles.nightlyInvite} aria-labelledby="daily-nightly-invite" data-testid="daily-nightly-invite">
                <h2 id="daily-nightly-invite" className="tc-label">Tonight’s Nightly Trivia</h2>
                <p className="tc-ink--green">You Are Entered. Round 1 Starts At 8 PM CT.</p>
                <a className="tc-word" href={invite.href}>Open Tonight’s Nightly</a>
            </section>
        );
    }

    return (
        <section className={styles.nightlyInvite} aria-labelledby="daily-nightly-invite" data-testid="daily-nightly-invite">
            <h2 id="daily-nightly-invite" className="tc-label">Tonight’s Nightly Trivia</h2>
            <p>8 PM CT. Single Elimination. A Full 256-Seat Bracket.</p>
            {invite?.projectedLine ? <p className="tc-ink--blue">{invite.projectedLine}</p> : null}
            {invite?.firstNightlyFree ? <p className="tc-ink--green" data-testid="daily-nightly-free">Your First Nightly Is Free</p> : null}
            {!invite?.firstNightlyFree && invite?.seatTicket ? <p className="tc-ink--green" data-testid="daily-nightly-seat">Your Daily Seat Is Free</p> : null}
            <a className="tc-word" href={invite?.href || '/hub/trivia/tournaments'} data-testid="daily-nightly-cta">Play Tonight’s Nightly</a>
        </section>
    );
}
