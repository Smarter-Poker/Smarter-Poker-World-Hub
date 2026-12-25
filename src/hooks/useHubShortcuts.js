import { useCallback, useEffect, useState } from 'react';
import { readHubPreferences, saveHubPreferences } from '../lib/hub/preferencesSync.mjs';
import {
    EMPTY_SHORTCUTS, GAMES_STALE, SHORTCUTS_CHANGED, accountCopy, cleanShortcuts, isPagePlace, readShortcuts, withPlace, writeShortcuts,
} from '../lib/hub/shortcuts.mjs';
import { supabase } from '../lib/supabase';

const choices = value => JSON.stringify([value.left, value.right, value.pins]);

/** Bring the account's choices to this device, then refresh the names it shows. */
async function syncFromAccount(userId, isLive) {
    const before = choices(readShortcuts(userId));
    const saved = await readHubPreferences(supabase, userId);
    if (!isLive() || !saved) return;
    let now = readShortcuts(userId);
    // A choice made while this was loading is newer than the answer.
    if (saved.shortcuts && choices(now) === before) {
        const account = cleanShortcuts(saved.shortcuts);
        now = writeShortcuts(userId, { ...account, places: { ...now.places, ...account.places } });
    }
    const pages = Object.keys(now.places).filter(isPagePlace);
    if (!pages.length) return;
    const { data } = await supabase.from('social_pages').select('id, name, avatar_url').in('id', pages.map(id => id.slice(5)));
    if (!isLive() || !data?.length) return;
    now = readShortcuts(userId);
    const renamed = data.reduce((all, page) => {
        const known = all.places['page:' + page.id];
        return !known || (known.name === page.name && known.image === page.avatar_url) ? all : withPlace(all, 'page:' + page.id, page.name, page.avatar_url);
    }, now);
    if (renamed !== now) writeShortcuts(userId, renamed);
}

/** One player's pinned places and blue boxes, on every device they sign in to. */
export function useHubShortcuts(userId = null, { sync = false } = {}) {
    const [shortcuts, setShortcuts] = useState(EMPTY_SHORTCUTS);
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
        syncFromAccount(userId, () => live).catch(() => {});
        return () => { live = false; };
    }, [userId, sync]);
    const change = useCallback(async edit => {
        if (!userId) return { ok: false };
        const next = writeShortcuts(userId, edit(readShortcuts(userId)));
        const result = await saveHubPreferences(supabase, userId, { shortcuts: accountCopy(next) });
        window.dispatchEvent(new Event(GAMES_STALE));
        return result;
    }, [userId]);
    return { shortcuts, change };
}
