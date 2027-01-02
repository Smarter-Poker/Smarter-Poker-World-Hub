import { useEffect, useState } from 'react';
import { getAccessToken, getAuthUserId } from '../lib/authUtils';
import { GAMES_STALE } from '../lib/hub/shortcuts.mjs';
import { sharedArea } from '../lib/home-games/openSeatsNearby.mjs';

const FRESH_MS = 60000;

/** Live games for one signed-in player. A failed read shows nothing, never an old seat count. */
export function useHubGames(userId, { left = '', right = '', review = false } = {}) {
    const params = new URLSearchParams();
    if (left.startsWith('club:')) params.set('left', left.slice(5));
    if (right.startsWith('club:')) params.set('right', right.slice(5));
    if (review) params.set('review', '1');
    const search = params.toString() ? '?' + params : '';
    const [state, setState] = useState(/** @type {any} */ (null));
    useEffect(() => {
        if (!userId) { setState(null); return undefined; }
        let live = true;
        let asked = 0;
        let sequence = 0;
        const read = async () => {
            if (document.hidden || Date.now() - asked < FRESH_MS) return;
            asked = Date.now();
            const turn = ++sequence;
            let games = null;
            try {
                const token = getAccessToken();
                if (!token) { setState(null); return; }
                // In a header, never the address: addresses are written to logs.
                const near = sharedArea(userId);
                const response = await fetch(`/api/hub/my-games${search}`, { headers: { Authorization: `Bearer ${token}`, ...(near && { 'X-Hub-Near': near }) }, cache: 'no-store' });
                if (response.ok) games = await response.json();
            } catch { /* Offline: the strip steps aside. */ }
            if (live && turn === sequence && getAuthUserId() === userId) setState(games && { userId, search, games });
        };
        read();
        // Refreshed on return to the Hub, and each minute only while it is on screen.
        const timer = window.setInterval(read, FRESH_MS + 1000);
        document.addEventListener('visibilitychange', read);
        // A newly pinned club needs its own tables and seats at once.
        const again = () => { asked = 0; read(); };
        window.addEventListener(GAMES_STALE, again);
        return () => { live = false; window.clearInterval(timer); document.removeEventListener('visibilitychange', read); window.removeEventListener(GAMES_STALE, again); };
    }, [userId, search]);
    return state && state.userId === userId && state.search === search ? state.games : null;
}
