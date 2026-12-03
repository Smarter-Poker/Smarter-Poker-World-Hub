import { useEffect, useState } from 'react';
import { authedFetch } from '../../../lib/authUtils';
import { chicagoLocalDate, computeNightlyStreak } from '../../../lib/trivia/nightlyStreak.mjs';

/**
 * One quiet line under the live deck: how many nights in a row this player has
 * entered the Nightly. Read from their own history; it promises no reward.
 */
export default function NightlyAttendanceStreak({ signedIn, tournamentId, nowMs, entered = false, eventLocalDate = null }) {
    const [items, setItems] = useState(null);

    useEffect(() => {
        if (!signedIn) {
            setItems(null);
            return undefined;
        }
        const controller = new AbortController();
        (async () => {
            try {
                const response = await authedFetch('/api/trivia/nightly/history?limit=30', {
                    method: 'GET', cache: 'no-store', signal: controller.signal,
                });
                const payload = await response.json().catch(() => null);
                if (controller.signal.aborted || !response.ok || payload?.success !== true) return;
                setItems(Array.isArray(payload.items) ? payload.items : []);
            } catch {
                // A statistic only; the page works without it.
            }
        })();
        return () => controller.abort();
        // Re-read when the player enters tonight so the count moves at once.
    }, [entered, signedIn, tournamentId]);

    if (!signedIn || !items) return null;
    // History lists finished events. An entry already held for this event counts
    // from the moment it is made, on the night the event belongs to.
    const rows = entered && eventLocalDate
        ? [...items, { localDate: eventLocalDate, state: 'registration', entryState: 'entered' }]
        : items;
    const streak = computeNightlyStreak(rows, chicagoLocalDate(nowMs));
    if (!streak.alive) return null;
    const nights = `${streak.nights} Night${streak.nights === 1 ? '' : 's'} In A Row`;
    return (
        <p className="tt-streak" data-nightly-streak={streak.nights} role="status">
            <span className="tc-ink--blue">Nightly Streak</span>
            <strong className="tc-ink--green">{nights}</strong>
            <span className="tc-ink--silver">
                {streak.playedToday ? 'Tonight Counts.' : 'Enter Tonight To Keep It Going.'}
            </span>
        </p>
    );
}
