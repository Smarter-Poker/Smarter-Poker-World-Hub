import { useEffect, useState } from 'react';
import NightlyReminderButton from '../NightlyReminderButton';
import { TriviaGlassAction } from '../console/TriviaConsole';
import { eventClockLabel, isNightlySlot } from './eventSlots.mjs';
import { nextNightlyAfter } from './tournamentModel.mjs';

/**
 * Shown to a player who arrives after registration closed (8:00 PM CT sharp)
 * and is not entered. The bracket, the pool and the seeding are locked at the
 * start instant, so there is no late entry: the honest next steps are to watch
 * tonight live and to be reminded for the next event with one tap.
 */
export default function NightlyLateArrivalCard({ tournament, signedIn, onSignIn, onWatchLive, onOpenEvent }) {
    const [next, setNext] = useState(null);
    const currentId = tournament?.tournamentId || null;
    const startsAt = tournament?.startsAt || null;

    useEffect(() => {
        if (!currentId) return undefined;
        const controller = new AbortController();
        (async () => {
            try {
                const response = await fetch('/api/trivia/nightly/schedule?days=3', {
                    method: 'GET', cache: 'no-store', signal: controller.signal,
                });
                const payload = await response.json().catch(() => null);
                if (controller.signal.aborted || !response.ok || payload?.success !== true) return;
                setNext(nextNightlyAfter(payload.instances, { tournamentId: currentId, startsAt }));
            } catch {
                // The watch-live action below does not depend on this lookup.
            }
        })();
        return () => controller.abort();
    }, [currentId, startsAt]);

    if (!tournament) return null;
    const closedClock = eventClockLabel(tournament);
    const isNightly = isNightlySlot(tournament);
    const heading = closedClock === '8:00 PM CT'
        ? 'Registration Closed At 8:00 PM CT'
        : `Registration Closed At ${closedClock}`;
    const closedPhrase = isNightly ? 'So Entry Is Closed Tonight.' : 'So Entry Is Closed For This Event.';
    const fallbackNextPhrase = isNightly
        ? ', And Enter Tomorrow Before 8:00 PM CT.'
        : ', And Enter Before The Next Start.';
    return (
        <section className="tt-late tt-section" data-nightly-late-arrival="true" aria-labelledby="tt-late-title">
            <h2 id="tt-late-title" className="tc-label">{heading}</h2>
            <p className="tt-run__notice tc-ink--silver">
                The Bracket Locked When Round 1 Started, {closedPhrase} Watch It Play Out Live
                {next ? `, And Get A Reminder For ${next.label}.` : fallbackNextPhrase}
            </p>
            <div className="tt-actions">
                {typeof onWatchLive === 'function' ? (
                    <TriviaGlassAction label="Watch Live Bracket" ink="green" onClick={onWatchLive} />
                ) : null}
                {next ? (
                    <NightlyReminderButton
                        tournamentId={next.tournamentId}
                        signedIn={signedIn}
                        entered={false}
                        onSignIn={onSignIn}
                    />
                ) : null}
                {next && typeof onOpenEvent === 'function' ? (
                    <TriviaGlassAction label={`Open ${next.label}`} ink="blue" onClick={() => onOpenEvent(next.tournamentId)} />
                ) : null}
            </div>
        </section>
    );
}
