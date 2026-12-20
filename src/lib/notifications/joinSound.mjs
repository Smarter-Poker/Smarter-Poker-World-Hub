import { isVisibleNotification } from '../notificationVisibility.mjs';

// This is only an audible cue. The feed and badge are always independent of
// autoplay, storage and locking support. A hidden app leaves sound to push.
export async function playJoinSound(row, currentUser, browser = window, now = Date.now()) {
    const userId = row?.user_id;
    const age = now - Date.parse(row?.created_at);
    if (!browser.location.pathname.startsWith('/hub') || !userId || !row.id || !Number.isFinite(age) || age > 60_000 || age < -60_000 ||
        !row.data?.join_delivery || row.data.join_sound_off || row.read || row.is_read ||
        !isVisibleNotification(row, userId)) return false;
    const key = 'sp:join-sound:' + userId;
    const play = async () => {
        if (browser.document.visibilityState !== 'visible' || currentUser() !== userId) return false;
        // Without durable storage skip this optional cue rather than ring every tab.
        const store = browser.localStorage;
        const record = JSON.parse(store.getItem(key) || '{}');
        const recent = (record.recent || []).filter(item => now - item.at <= 120_000);
        if (recent.some(item => item.id === row.id)) return false;
        const quiet = now - record.last < 3000;
        recent.push({ id: row.id, at: now });
        store.setItem(key, JSON.stringify({ last: quiet ? record.last : now, recent: recent.slice(-128) }));
        if (quiet) return false;
        const audio = new browser.Audio('/audio/chip-stack.mp3');
        audio.volume = 0.35;
        await audio.play();
        return true;
    };
    try {
        if (browser.navigator.locks?.request) return await browser.navigator.locks.request(key, play);
        return browser.document.hasFocus() ? await play() : false;
    } catch {
        return false;
    }
}
