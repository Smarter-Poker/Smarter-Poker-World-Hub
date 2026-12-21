import { useCallback, useEffect, useState } from 'react';
import { getAuthUser } from '../lib/authUtils';
import { getNewsPreferences, updateNewsPreferences } from '../services/newsPreferences';
import { cleanFollow, cleanFollows } from '../lib/news/storyDesk.mjs';

const KEY = 'news_follows';
const CHANGED = 'sp-news-follows-changed';

function readLocal() {
    try {
        return cleanFollows(JSON.parse(localStorage.getItem(KEY) || '[]'));
    } catch {
        return [];
    }
}

/**
 * The people, tours and sources this reader follows. Kept on the account
 * (`news_preferences.follows`) when signed in, and on this device otherwise.
 */
export function useNewsFollows() {
    const [follows, setFollows] = useState([]);
    const [alerts, setAlerts] = useState(false);
    const [userId, setUserId] = useState(null);

    useEffect(() => {
        let live = true;
        const local = readLocal();
        setFollows(local);
        const id = getAuthUser()?.id || null;
        setUserId(id);
        if (id) {
            getNewsPreferences(id).then((prefs) => {
                if (!live) return;
                setAlerts(prefs.pushNotifications === true);
                if (Array.isArray(prefs.follows)) {
                    setFollows(cleanFollows(prefs.follows));
                } else if (local.length > 0) {
                    // Followed before signing in on this device: keep it.
                    updateNewsPreferences(id, { follows: local }).catch(() => {});
                }
            });
        }
        const sync = (event) => live && setFollows(cleanFollows(event.detail));
        window.addEventListener(CHANGED, sync);
        return () => {
            live = false;
            window.removeEventListener(CHANGED, sync);
        };
    }, []);

    const isFollowing = useCallback((name) => follows.some((f) => f.toLowerCase() === cleanFollow(name).toLowerCase()), [follows]);

    const toggleFollow = useCallback(async (name) => {
        const clean = cleanFollow(name);
        const next = cleanFollows(isFollowing(clean) ? follows.filter((f) => f.toLowerCase() !== clean.toLowerCase()) : [clean, ...follows]);
        const show = (list) => window.dispatchEvent(new CustomEvent(CHANGED, { detail: list }));
        show(next);
        try {
            if (userId) await updateNewsPreferences(userId, { follows: next });
            else localStorage.setItem(KEY, JSON.stringify(next));
            return true;
        } catch {
            show(follows);
            return false;
        }
    }, [follows, isFollowing, userId]);

    /** Asks this device for permission first, so "on" is never a promise we cannot keep. */
    const setAlertsOn = useCallback(async (on) => {
        if (!userId) return { ok: false, error: 'Sign In To Get Alerts.' };
        if (on) {
            const { enablePush } = await import('../lib/push-client');
            const result = await enablePush();
            if (!result.ok) return result;
        }
        try {
            await updateNewsPreferences(userId, { pushNotifications: on });
            setAlerts(on);
            return { ok: true };
        } catch {
            return { ok: false, error: 'Alerts Could Not Be Saved. Try Again.' };
        }
    }, [userId]);

    return { follows, isFollowing, toggleFollow, alerts, setAlertsOn, signedIn: Boolean(userId) };
}
