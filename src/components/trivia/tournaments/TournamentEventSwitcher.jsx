import { chicagoDateKey, eventSwitchLabel, hasSecondDailyEvent, switchableEvents } from './eventSlots.mjs';

/**
 * Lets a player move between the public events when the schedule carries more
 * than one per day (the 1 PM CT second start, off unless the owner enables it).
 * With the standing single 8 PM CT event it renders nothing.
 */
export default function TournamentEventSwitcher({ instances, selectedId, nowMs, onSelect, disabled = false }) {
    if (!hasSecondDailyEvent(instances)) return null;
    const events = switchableEvents(instances, { limit: 3 });
    if (events.length < 2) return null;
    const today = chicagoDateKey(nowMs);
    return (
        <nav className="tt-event-switch" aria-label="Choose Event" data-event-switcher="true">
            {events.map(event => (
                <button
                    key={event.tournamentId}
                    type="button"
                    className="tc-word"
                    aria-pressed={event.tournamentId === selectedId}
                    disabled={disabled}
                    onClick={() => { if (event.tournamentId !== selectedId) onSelect?.(event.tournamentId); }}
                >
                    {eventSwitchLabel(event, today)}
                    {event.state === 'live' || event.state === 'settling' ? ' (Live)' : ''}
                </button>
            ))}
        </nav>
    );
}
