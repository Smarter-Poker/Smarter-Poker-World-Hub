import { useCallback, useEffect, useMemo, useState } from 'react';
import { getAccessToken } from '../lib/authUtils';
import { countNavigation } from '../lib/hub/navigationCounts.mjs';
import { readHubPreferences, saveHubPreferences } from '../lib/hub/preferencesSync.mjs';
import {
    EMPTY_SHORTCUTS, GAMES_STALE, SHORTCUTS_CHANGED, accountCopy, cleanShortcuts, countedAs, isLookedUp, placeActivity, readShortcuts,
    withAnswer, writeShortcuts,
} from '../lib/hub/shortcuts.mjs';
import { supabase } from '../lib/supabase';

const choices = value => JSON.stringify([value.left, value.right, value.pins]);
const FRESH_MS = 60000;

/** Bring the account's choices to this device. */
async function syncFromAccount(userId, isLive) {
    const before = choices(readShortcuts(userId));
    const saved = await readHubPreferences(supabase, userId);
    if (!isLive() || !saved?.shortcuts) return;
    const now = readShortcuts(userId);
    // A choice made while this was loading is newer than the answer.
    if (choices(now) !== before) return;
    const account = cleanShortcuts(saved.shortcuts);
    writeShortcuts(userId, { ...account, places: { ...account.places, ...now.places } });
}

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
export function useHubShortcuts(userId = null, { sync = false } = {}) {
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
        syncFromAccount(userId, () => live).catch(() => {}).finally(() => { if (live) refresh(); });
        document.addEventListener('visibilitychange', refresh);
        return () => { live = false; document.removeEventListener('visibilitychange', refresh); };
    }, [userId, sync]);
    const activity = useMemo(() => {
        const found = answer?.userId === userId ? answer?.found ?? {} : {};
        return Object.fromEntries(Object.entries(found).map(([id, now]) => [id, placeActivity(now, shortcuts.places[id]?.seen)]).filter(([, text]) => text));
    }, [answer, userId, shortcuts.places]);
    const change = useCallback(async edit => {
        if (!userId) return { ok: false };
        const before = readShortcuts(userId);
        const next = writeShortcuts(userId, edit(before));
        countChange(before, next);
        const result = await saveHubPreferences(supabase, userId, { shortcuts: accountCopy(next) });
        window.dispatchEvent(new Event(GAMES_STALE));
        return result;
    }, [userId]);
    return { shortcuts, activity, change };
}
