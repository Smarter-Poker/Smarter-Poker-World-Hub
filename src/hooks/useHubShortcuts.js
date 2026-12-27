import { useCallback, useEffect, useMemo, useState } from 'react';
import { getAccessToken } from '../lib/authUtils';
import { countNavigation } from '../lib/hub/navigationCounts.mjs';
import {
    EMPTY_SHORTCUTS, GAMES_STALE, SHORTCUTS_CHANGED, countedAs, isLookedUp, placeActivity, readShortcuts, withAnswer, writeShortcuts,
} from '../lib/hub/shortcuts.mjs';
import { changeShortcuts, syncFromAccount } from '../lib/hub/shortcutsAccount.mjs';
import { supabase } from '../lib/supabase';

const FRESH_MS = 60000;

/** Ask what the shown places are called and doing now. No answer changes nothing. */
async function askPlaces(userId) {
    const ids = Object.keys(readShortcuts(userId).places).filter(isLookedUp);
    const token = getAccessToken();
    if (!ids.length || !token) return null;
    const response = await fetch(`/api/hub/places?ids=${ids.join(',')}`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
    return response.ok ? response.json() : null;
}

/** Totals only: a kind of place, never which one. */
function countChange(before, after) {
    for (const id of after.pins) if (!before.pins.includes(id)) countNavigation('pin', countedAs(id), 'row');
    for (const side of ['left', 'right']) {
        if (after[side] !== before[side] && !['auto', 'none'].includes(after[side])) countNavigation('pin', countedAs(after[side]), side + '-box');
    }
}

/** One player's pinned places and blue boxes, on every device they sign in to. */
export function useHubShortcuts(userId = null, { sync = false, follow = sync, words = null } = {}) {
    const [shortcuts, setShortcuts] = useState(EMPTY_SHORTCUTS);
    const [answer, setAnswer] = useState(null);
    useEffect(() => {
        const read = () => setShortcuts(readShortcuts(userId));
        const changed = event => {
            if (event.detail?.userId === userId) setShortcuts(event.detail.shortcuts);
        };
        read();
        window.addEventListener(SHORTCUTS_CHANGED, changed);
        window.addEventListener('storage', read);
        return () => { window.removeEventListener(SHORTCUTS_CHANGED, changed); window.removeEventListener('storage', read); };
    }, [userId]);
    // Another device may have pinned or removed this since the last visit here.
    useEffect(() => {
        if (!userId || !follow || sync) return undefined;
        let live = true;
        syncFromAccount(supabase, userId, () => live).catch(() => {});
        return () => { live = false; };
    }, [userId, follow, sync]);
    useEffect(() => {
        if (!userId || !sync) return undefined;
        let live = true;
        let asked = 0;
        const refresh = async () => {
            if (document.hidden || Date.now() - asked < FRESH_MS) return;
            asked = Date.now();
            try {
                const now = await askPlaces(userId);
                if (!live || !now) return;
                setAnswer({ userId, found: now.found });
                const before = readShortcuts(userId);
                const after = withAnswer(before, now);
                if (after !== before) writeShortcuts(userId, after);
            } catch { /* Offline: the saved names stay. */ }
        };
        syncFromAccount(supabase, userId, () => live).catch(() => {}).finally(() => { if (live) refresh(); });
        // Tables open and close while the Hub stays on screen, and a new pin has its own.
        const timer = window.setInterval(refresh, FRESH_MS + 1000);
        const again = () => { asked = 0; refresh(); };
        document.addEventListener('visibilitychange', refresh);
        window.addEventListener(GAMES_STALE, again);
        return () => {
            live = false;
            window.clearInterval(timer);
            document.removeEventListener('visibilitychange', refresh);
            window.removeEventListener(GAMES_STALE, again);
        };
    }, [userId, sync]);
    const activity = useMemo(() => {
        const found = answer?.userId === userId ? answer?.found ?? {} : {};
        return Object.fromEntries(Object.entries(found).map(([id, now]) => [id, placeActivity(now, shortcuts.places[id]?.seen, words)]).filter(([, text]) => text));
    }, [answer, userId, shortcuts.places, words]);
    const change = useCallback(async edit => {
        if (!userId) return { ok: false, kept: EMPTY_SHORTCUTS };
        const result = await changeShortcuts(supabase, userId, edit);
        countChange(result.before, result.next);
        window.dispatchEvent(new Event(GAMES_STALE));
        return result;
    }, [userId]);
    return { shortcuts, activity, change };
}
