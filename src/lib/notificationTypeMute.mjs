import { PUSH_TYPES, getPushTypeInfo } from './push/push-prefs.js';

export const LONG_PRESS_MS = 500;
export const LONG_PRESS_MOVE_PX = 10;

/**
 * Return ordered metadata for every currently muted notification category key.
 */
export function listMutedNotificationTargets(mutedKeys) {
    if (!mutedKeys) return [];
    const keySet = mutedKeys instanceof Set ? mutedKeys : new Set(mutedKeys);
    if (keySet.size === 0) return [];
    return PUSH_TYPES.filter((t) => keySet.has(t.key)).map((t) => ({
        key: t.key,
        label: t.label,
        desc: t.desc,
        group: t.group,
    }));
}

/**
 * Resolve a notification row into the preference category that "Don't Receive
 * These Notifications" toggles. Returns null for ungated/diagnostic rows.
 */
export function resolveNotificationMuteTarget(notification) {
    if (!notification || typeof notification !== 'object') return null;
    const info = getPushTypeInfo(notification.type);
    if (!info) return null;
    return {
        key: info.key,
        label: info.label,
        desc: info.desc,
        group: info.group,
    };
}

/**
 * Load the authenticated user's currently muted notification type keys from
 * GET /api/notifications/push-types (default-on model: only explicit false).
 */
export async function fetchMutedNotificationTypes(token, request = fetch) {
    if (!token) return new Set();
    const res = await request('/api/notifications/push-types', {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
    });
    if (!res.ok) throw new Error('Could Not Load Notification Preferences');
    const data = await res.json();
    const prefs = data?.prefs && typeof data.prefs === 'object' ? data.prefs : {};
    return new Set(Object.entries(prefs).filter(([, enabled]) => enabled === false).map(([key]) => key));
}

/**
 * Persist a per-type notification mute/unmute via PATCH /api/notifications/push-types.
 * Never swallows errors so the UI cannot claim a mute was saved when the DB refused it.
 */
export async function setNotificationTypeEnabled(key, enabled, token, request = fetch) {
    if (!key || !token) throw new Error('Missing Notification Preference Key Or Sign In');
    const res = await request('/api/notifications/push-types', {
        method: 'PATCH',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ key, enabled: Boolean(enabled) }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || data?.ok === false || data?.error) {
        throw new Error(data?.error || 'Could Not Save Notification Preference');
    }
    return data;
}
