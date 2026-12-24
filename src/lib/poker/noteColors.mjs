/**
 * How a player note's colour is drawn on the World Hub.
 *
 * `stored` is what /api/poker/player-notes speaks and is never changed here.
 * `ink` is the paint. Two stored labels (orange and yellow) reach this screen as
 * '#F39C12'; no surface on Smarter.Poker draws yellow, amber or gold, so that tag
 * is painted ice. Saving still sends the stored value.
 */
export const NOTE_COLORS = Object.freeze([
    { stored: '#B0B3B8', ink: '#c3d2e0', label: 'Neutral' },
    { stored: '#E74C3C', ink: '#f0495a', label: 'Aggressive' },
    { stored: '#2ECC71', ink: '#2ecc71', label: 'Passive/Calling Station' },
    { stored: '#F39C12', ink: '#74dfff', label: 'Unpredictable' },
    { stored: '#9B59B6', ink: '#9b59d6', label: 'Shark/Pro' },
    { stored: '#3498DB', ink: '#1f6fe0', label: 'Tight/Nit' },
]);

export const DEFAULT_NOTE_COLOR = NOTE_COLORS[0].stored;

/** The tag for a stored value. A value this screen does not know reads Neutral. */
export function noteColor(stored) {
    const key = String(stored || '').toUpperCase();
    return NOTE_COLORS.find((tag) => tag.stored.toUpperCase() === key) || NOTE_COLORS[0];
}
