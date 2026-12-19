import { useEffect, useState } from 'react';
import { authedFetch } from '../../../lib/authUtils';
import { chicagoDay, computeNightlyStreak } from '../../../lib/trivia/nightlyStreak.mjs';

/**
 * One quiet line under the live deck: how many days in a row this player has
 * entered a Nightly or Matinee. Read from their own history; it promises no reward.
 */
export default function NightlyAttendanceStreak({ signedIn, nowMs, entered = false }) {
    const [items, setItems] = useState(null);

    useEffect(() => {
        if (!signedIn) {
            setItems(null);
            return undefined;
        }
        const controller = new AbortController();
        (async () => {
            try {
                // Two events a day: 100 rows is the most the route returns.
                const response = await authedFetch('/api/trivia/nightly/history?limit=100', {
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
        // Re-read when the player enters, so today counts at once.
    }, [entered, signedIn]);

    if (!signedIn || !items) return null;
    const streak = computeNightlyStreak(items, chicagoDay(nowMs));
    if (streak.days === 0) return null;
    return (
        <p className="tt-streak" data-nightly-streak={streak.days}>
            <span className="tc-ink--blue">Nightly Streak</span>
            <strong className="tc-ink--green">{`${streak.days} Day${streak.days === 1 ? '' : 's'} In A Row`}</strong>
            <span className="tc-ink--silver">
                {streak.playedToday ? 'Today Counts.' : 'Enter Today To Keep It Going.'}
            </span>
        </p>
    );
}
