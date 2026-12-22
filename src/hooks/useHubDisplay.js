import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_DISPLAY, DISPLAY_CHANGED, cleanDisplay, loadTranslation, readDisplay, saveDisplay } from '../lib/hub/display.mjs';
import { readHubPreferences, saveHubPreferences } from '../lib/hub/preferencesSync.mjs';
import { supabase } from '../lib/supabase';

/** One player's text size, contrast, motion and language, shared by every Hub surface. */
export function useHubDisplay(userId = null) {
    // The server and the first client render agree on the defaults.
    const [display, setDisplay] = useState(DEFAULT_DISPLAY);
    const [words, setWords] = useState(/** @type {any} */ (null));
    useEffect(() => {
        const sync = () => setDisplay(readDisplay());
        sync();
        window.addEventListener(DISPLAY_CHANGED, sync);
        return () => window.removeEventListener(DISPLAY_CHANGED, sync);
    }, []);
    useEffect(() => {
        if (!userId) return undefined;
        let live = true;
        readHubPreferences(supabase, userId).then(saved => {
            if (live && saved?.display) saveDisplay(cleanDisplay(saved.display));
        }).catch(() => {});
        return () => { live = false; };
    }, [userId]);
    useEffect(() => {
        let live = true;
        // A language file that does not arrive leaves the English words in place.
        loadTranslation(display.language).then(next => { if (live) setWords(next); }).catch(() => { if (live) setWords(null); });
        return () => { live = false; };
    }, [display.language]);
    const change = useCallback(patch => {
        const next = saveDisplay(patch);
        if (userId) saveHubPreferences(supabase, userId, { display: next });
    }, [userId]);
    return { display, words, change };
}
