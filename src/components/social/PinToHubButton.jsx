import { useEffect } from 'react';
import { useHubShortcuts } from '../../hooks/useHubShortcuts';
import { MAX_PINS, pagePlaceId, readShortcuts, togglePin, withPlace, writeShortcuts } from '../../lib/hub/shortcuts.mjs';
import { recordRecentWorldVisit } from '../../state/recentWorldVisits.mjs';
import toast from '../../stores/toastStore';

/** Remember this page as a place of its own, and let the player keep it on their Hub. */
export default function PinToHubButton({ page, userId, className, style }) {
    const { shortcuts, change } = useHubShortcuts(userId ?? null);
    const id = pagePlaceId(page.id);
    useEffect(() => {
        // A guest has no shortcuts of their own, so it counts as Social Media.
        if (!userId) { recordRecentWorldVisit('social-media', null); return; }
        if (!page.name) return;
        writeShortcuts(userId, withPlace(readShortcuts(userId), id, page.name, page.avatar_url));
        recordRecentWorldVisit(id, userId);
    }, [userId, id, page.name, page.avatar_url]);
    if (!userId) return null;
    const pinned = shortcuts.pins.includes(id);
    const toggle = async () => {
        if (!pinned && shortcuts.pins.length >= MAX_PINS) {
            toast.error('Your Hub Row Is Full. Remove One Under Edit On The World Hub.');
            return;
        }
        const result = await change(all => togglePin(withPlace(all, id, page.name, page.avatar_url), id));
        if (result.ok) toast.success(pinned ? 'Removed From Your World Hub' : 'Pinned To Your World Hub');
        else toast.error('Saved On This Device Only. Please Try Again.');
    };
    return (
        <button type="button" aria-pressed={pinned} className={className} style={style} onClick={toggle} data-pin-to-hub>
            <svg width="14" height="14" viewBox="0 0 24 24" fill={pinned ? '#1877F2' : 'none'} stroke="#1877F2" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" /></svg>
            {pinned ? 'On My Hub' : 'Add To My Hub'}
        </button>
    );
}
