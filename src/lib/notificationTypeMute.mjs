import {
    PUSH_TYPES,
    PUSH_TYPE_KEYS,
    OPS_KIND_RE,
    OPS_PREF_KEY_RE,
    OPS_ALERT_SOURCE,
    OWNER_ATTENTION_SOURCE,
    getPushTypeInfo,
    notificationRowPrefKey,
    prefIsOff,
} from './push/push-prefs.js';

export { OPS_KIND_RE };
export const LONG_PRESS_MS = 500;
export const LONG_PRESS_MOVE_PX = 10;

/**
 * Return ordered metadata for every notification category the player turned
 * off. A turned-off type is not "muted": it is not received at all (Dan,
 * 2026-12-17), so these are listed only in the Turned Off manager, where each
 * can be turned back on.
 */
const OPS_KIND_LABELS = {
    hand_delay: 'Delay Between Hands',
    migrations: 'Migrations Not Installed',
};

function labelForOpsKind(kind) {
    const known = OPS_KIND_LABELS[kind];
    if (known) return `Ops Alerts: ${known}`;
    const human = String(kind)
        .split('_')
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
    return `Ops Alerts: ${human || kind}`;
}

export function listTurnedOffNotificationTargets(mutedKeys) {
    if (!mutedKeys) return [];
    const keySet = mutedKeys instanceof Set ? mutedKeys : new Set(mutedKeys);
    if (keySet.size === 0) return [];
    const standardTargets = PUSH_TYPES.filter((t) => keySet.has(t.key)).map((t) => ({
        key: t.key,
        label: t.label,
        desc: t.desc,
        group: t.group,
    }));
    const opsTargets = [...keySet]
        .filter((k) => typeof k === 'string' && OPS_PREF_KEY_RE.test(k))
        .sort()
        .map((key) => ({
            key,
            label: labelForOpsKind(key.slice(4)),
            desc: 'Owner operational alert category',
            group: 'Rewards and Account',
        }));
    return [...standardTargets, ...opsTargets];
}

/** Former name, kept so older imports keep working. */
export const listMutedNotificationTargets = listTurnedOffNotificationTargets;

/**
 * True when the row's type is one the player turned off. Such a row is never
 * listed and never counted: it is left out, not painted "Muted". Mirrors Club
 * Arena's isNotificationTypeTurnedOff (src/lib/notificationTypeMute.ts).
 */
export function isNotificationTypeTurnedOff(notification, turnedOffKeys) {
    if (!turnedOffKeys || turnedOffKeys.size === 0 || !notification) return false;
    // The row's own switch: its type's key, or ops_<kind> for an owner
    // operations alert (push-prefs.js notificationRowPrefKey).
    const key = notificationRowPrefKey(notification.type, notification.data);
    return key !== null && turnedOffKeys.has(key);
}

/**
 * Resolve a notification row into the preference category that "Don't Receive
 * These Notifications" toggles. Returns null for ungated/diagnostic rows.
 */
export function resolveNotificationMuteTarget(notification) {
    if (!notification || typeof notification !== 'object') return null;
    const data = notification.data;
    if (data && typeof data === 'object') {
        if (data.source === OPS_ALERT_SOURCE && typeof data.kind === 'string' && OPS_KIND_RE.test(data.kind)) {
            return {
                key: `ops_${data.kind}`,
                label: labelForOpsKind(data.kind),
                desc: 'Owner operational alert category',
                group: 'Rewards and Account',
            };
        }
        if (data.source === OWNER_ATTENTION_SOURCE) {
            const kind = typeof data.kind === 'string' && OPS_KIND_RE.test(data.kind) ? data.kind : 'money';
            return {
                key: `ops_${kind}`,
                label: labelForOpsKind(kind),
                desc: 'Owner operational alert category',
                group: 'Rewards and Account',
            };
        }
    }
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
 * Load the authenticated user's turned-off notification type keys from
 * GET /api/notifications/push-types (default-on model: only explicit false).
 */
export async function fetchTurnedOffNotificationTypes(token, request = fetch) {
    if (!token) return new Set();
    const res = await request('/api/notifications/push-types', {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
    });
    if (!res.ok) throw new Error('Could Not Load Notification Preferences');
    const data = await res.json();
    const prefs = data?.prefs && typeof data.prefs === 'object' ? data.prefs : {};
    // Off now: false, or a snooze whose instant has not passed (an expired
    // snooze is on). phone:<key> only stops the push, so it never hides a row
    // and never lists a type as turned off.
    const now = Date.now();
    return new Set(Object.entries(prefs)
        .filter(([key, value]) => (PUSH_TYPE_KEYS.has(key) || OPS_PREF_KEY_RE.test(key)) && prefIsOff(value, now))
        .map(([key]) => key));
}

/** Former name, kept so older imports keep working. */
export const fetchMutedNotificationTypes = fetchTurnedOffNotificationTypes;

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
