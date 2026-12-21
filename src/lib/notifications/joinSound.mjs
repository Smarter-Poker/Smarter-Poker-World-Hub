import { isVisibleNotification } from '../notificationVisibility.mjs';

// One decoded, regression-tested asset. Keep the choice local to this
// browser and account, and never treat a stored value as a media URL.
export const joinTones = [
    { id: 'classic', label: 'Classic', rate: 1 },
    { id: 'low', label: 'Low Chime', rate: 0.8 },
    { id: 'bright', label: 'Bright Chime', rate: 1.25 },
];
const toneKey = user => 'sp:join-tone:' + user;
export function readJoinTone(user, browser = window) {
    try {
        const id = user && browser.localStorage.getItem(toneKey(user));
        return joinTones.find(tone => tone.id === id) || joinTones[0];
    } catch { return joinTones[0]; }
}

export function saveJoinTone(user, id, browser = window) {
    if (!user || !joinTones.some(tone => tone.id === id)) return false;
    try {
        browser.localStorage.setItem(toneKey(user), id);
        return readJoinTone(user, browser).id === id;
    } catch { return false; }
}

export function joinAudio(user, volume, browser = window) {
    const audio = new browser.Audio('/audio/club-join.wav');
    audio.volume = volume / 100;
    const tone = readJoinTone(user, browser);
    if (tone.rate !== 1) {
        audio.preservesPitch = false;
        audio.playbackRate = tone.rate;
    }
    return audio;
}

// This is only an audible cue. The feed and badge are always independent of
// autoplay, storage and locking support. A hidden app leaves sound to push.
export async function playJoinSound(row, currentUser, browser = window, now = Date.now(), getToken) {
    const userId = row?.user_id;
    const age = now - Date.parse(row?.data?.event_at || row?.created_at);
    const volume = Number.isFinite(row?.data?.join_volume) ? Math.min(100, row.data.join_volume) : 35;
    if (!browser.location.pathname.startsWith('/hub') || !userId || !row.id || !Number.isFinite(age) || age >= 60_000 || age < -60_000 ||
        volume <= 0 || browser.navigator.onLine === false || row.data?.join_delivery !== true ||
        row.data.join_was_dismissed || row.data.join_closed || row.data.recovered || row.data.join_sound_off || row.read || row.is_read ||
        !isVisibleNotification(row, userId)) return false;
    const key = 'sp:join-sound:' + userId;
    const play = async () => {
        if (browser.document.visibilityState !== 'visible' || currentUser() !== userId) return false;
        // Without durable storage skip this optional cue rather than ring every tab.
        const store = browser.localStorage;
        if (row.data.join_primary_device && row.data.join_primary_device !== store.getItem('smarter-poker-push-device-id')) return false;
        const record = JSON.parse(store.getItem(key) || '{}');
        const recent = (record.recent || []).filter(item => now - item.at <= 120_000);
        if (recent.some(item => item.id === row.id)) return false;
        const quiet = now - record.last < 3000;
        recent.push({ id: row.id, at: now });
        store.setItem(key, JSON.stringify({ last: quiet ? record.last : now, recent: recent.slice(-128) }));
        if (quiet) return false;
        // A single account can have several visible browsers. The same
        // server decision gates both push delivery and this optional cue.
        if (typeof getToken !== 'function') return false;
        const token = getToken();
        if (!token || browser.navigator.userActivation?.hasBeenActive === false) return false;
        const res = await browser.fetch('/api/notifications/join-settings', {
            method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
            body: JSON.stringify({ accountId: userId, id: row.id, device: store.getItem('smarter-poker-push-device-id') }),
        });
        if (!res.ok || (await res.json()).claimed !== true || currentUser() !== userId ||
            browser.document.visibilityState !== 'visible' || Date.now() - now > 5000 || age + Date.now() - now >= 60_000) return false;
        const audio = joinAudio(userId, volume, browser);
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
