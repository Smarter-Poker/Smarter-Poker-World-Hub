import { useEffect, useRef } from 'react';
import { getAuthUserId } from '../../lib/authUtils';
import { useHubDisplay } from '../../hooks/useHubDisplay';
import { useHubShortcuts } from '../../hooks/useHubShortcuts';
import { MAX_PINS, isRemembered, placeKind, readShortcuts, togglePin, withPlace, writeShortcuts } from '../../lib/hub/shortcuts.mjs';
import { phrase } from '../../lib/hub/words.mjs';
import { recordRecentWorldVisit } from '../../state/recentWorldVisits.mjs';
import toast from '../../stores/toastStore';

const GUEST_WORLD = { page: 'social-media', room: 'poker-near-me' };

/** Keep this page, player or room on the World Hub. Pages and rooms are also remembered by name. */
export default function PinToHubButton({ place, userId, className, style, starColor = '#1877F2' }) {
    const { shortcuts, change } = useHubShortcuts(userId ?? null, { follow: true });
    const { words } = useHubDisplay();
    const latest = useRef(place);
    latest.current = place;
    const { id, name, image, slug } = place;
    useEffect(() => {
        if (!isRemembered(id)) return;
        // A guest has no shortcuts of their own, so the visit counts for its world.
        // Pages learn who is signed in a moment after they draw; that is not a guest.
        if (!userId) { if (!getAuthUserId()) recordRecentWorldVisit(GUEST_WORLD[placeKind(id)], null); return; }
        if (!name) return;
        writeShortcuts(userId, withPlace(readShortcuts(userId), { ...latest.current, seen: new Date().toISOString() }));
        recordRecentWorldVisit(id, userId);
    }, [userId, id, name, image, slug]);
    if (!userId || !name) return null;
    const pinned = shortcuts.pins.includes(id);
    const toggle = async () => {
        if (!pinned && shortcuts.pins.length >= MAX_PINS) { toast.error(phrase(words, 'hubFull')); return; }
        const result = await change(all => togglePin(withPlace(all, latest.current), id));
        // Another device may have filled the row first.
        if (result.ok && !pinned && !readShortcuts(userId).pins.includes(id)) toast.error(phrase(words, 'hubFull'));
        else if (result.ok) toast.success(phrase(words, pinned ? 'unpinned' : 'pinned'));
        else toast.error(phrase(words, 'savedHere'));
    };
    return (
        <button type="button" aria-pressed={pinned} className={className} style={style} onClick={toggle} data-pin-to-hub>
            <svg width="14" height="14" viewBox="0 0 24 24" fill={pinned ? starColor : 'none'} stroke={starColor} strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" /></svg>
            {phrase(words, pinned ? 'onHub' : 'addHub')}
        </button>
    );
}
