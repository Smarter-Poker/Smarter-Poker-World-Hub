/**
 * A notification type the player turned off is never shown and never pushed.
 *
 * Dan, 2026-12-17, after turning Daily Missions off: "notifications shouldn't
 * be shown as 'muted' if you shut one off, they should just stop being
 * received if the user doesn't want them."
 *
 * Two signals, both honoured everywhere a notification is listed, counted or
 * pushed:
 *
 *   1. data.turned_off = true. The shared database (Club Arena migration
 *      20261218015640, trigger ab_notification_type_turned_off) stores a row of
 *      a turned-off type already read and marked this way. The row is never
 *      dropped, because producers read their row back after inserting it.
 *   2. The row's type maps (push-prefs.js) to a key the player has turned off
 *      now. That covers rows that arrived before the switch, rows of a type the
 *      database map does not know yet, and the moment before the trigger is
 *      installed.
 *
 * The database queries leave both kinds out in SQL, so a page of results is
 * never spent on rows that will not be shown. The in-memory predicates below
 * are the same rule for Realtime payloads and cached lists.
 */
import { eventToTypeKey, notificationTypesForKeys, PUSH_TYPE_KEYS } from '../push/push-prefs.js';
import { isStoredTurnedOff } from '../notificationVisibility.mjs';

export { isStoredTurnedOff };

export const TURNED_OFF_DATA_KEY = 'turned_off';

/**
 * PostgREST `or` filter that KEEPS a row unless data.turned_off is true.
 *
 * Not a plain negated equality filter: that compiles to
 * NOT (data->>'turned_off' = 'true'), which is NULL (so the row is dropped)
 * for every row whose data is null or lacks the key, i.e. almost every row.
 * Measured on production 2026-12-17: rows with data IS NULL exist.
 */
export const NOT_TURNED_OFF_OR_FILTER = 'data->>turned_off.is.null,data->>turned_off.neq.true';

/** The preference keys explicitly turned off (default-on: only `false` counts). */
export function turnedOffKeysFromPrefs(prefs) {
    const out = new Set();
    if (!prefs || typeof prefs !== 'object') return out;
    for (const [key, value] of Object.entries(prefs)) {
        if (value === false && PUSH_TYPE_KEYS.has(key)) out.add(key);
    }
    return out;
}

/** True when the row's type resolves to a key in `turnedOffKeys`. */
export function isTypeTurnedOff(row, turnedOffKeys) {
    if (!turnedOffKeys || turnedOffKeys.size === 0) return false;
    const key = eventToTypeKey(row?.type);
    return key !== null && turnedOffKeys.has(key);
}

/** One predicate for every list and count: hidden if either signal says so. */
export function isHiddenAsTurnedOff(row, turnedOffKeys) {
    return isStoredTurnedOff(row) || isTypeTurnedOff(row, turnedOffKeys);
}

/**
 * Widen a null-safe `type` visibility filter (FEED_VISIBLE_TYPE_OR_FILTER,
 * `type.is.null,type.not.in.(...)`) with extra hidden types and every raw type
 * of a turned-off key. Raw types are [a-z0-9_] identifiers from push-prefs.js
 * or an allowlist, never free user input, so they are safe inside the in-list.
 * type IS NULL rows stay visible: SQL `type NOT IN (...)` alone is UNKNOWN for
 * them.
 */
export function visibleTypeOrFilter(baseOrFilter, turnedOffKeys, extraHiddenTypes = []) {
    const base = String(baseOrFilter || '').match(/type\.not\.in\.\(([^)]*)\)/)?.[1]?.split(',').filter(Boolean) || [];
    const hidden = [...new Set([...base, ...extraHiddenTypes, ...notificationTypesForKeys(turnedOffKeys || [])])]
        .filter((t) => /^[a-z0-9_]+$/.test(t));
    if (hidden.length === 0) return baseOrFilter;
    return `type.is.null,type.not.in.(${hidden.join(',')})`;
}

/**
 * Read the player's turned-off keys. Throws on a refused read: an unreadable
 * preference is not "nothing is turned off" (CLAUDE.md 10.86 rule 2).
 */
export async function loadTurnedOffKeys(supabase, userId) {
    if (!userId) return new Set();
    const { data, error } = await supabase
        .from('notification_preferences')
        .select('push_type_prefs')
        .eq('user_id', userId)
        .maybeSingle();
    if (error) throw new Error(`Notification Preferences Unavailable: ${error.message || error}`);
    return turnedOffKeysFromPrefs(data?.push_type_prefs);
}

/**
 * Of the given notification ids, which are stored turned off. Used by the push
 * dispatcher so a row stored turned off is never pushed, even if the player
 * turned the type back on between the insert and the send. Throws on a refused
 * read so the caller can hold the rows instead of guessing.
 */
export async function findTurnedOffNotificationIds(supabase, ids) {
    const unique = [...new Set((ids || []).filter((id) => typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id)))];
    const out = new Set();
    for (let i = 0; i < unique.length; i += 100) {
        const chunk = unique.slice(i, i + 100);
        const { data, error } = await supabase
            .from('notifications')
            .select('id')
            // in-list: bounded to 100 ids per request
            .in('id', chunk)
            .eq('data->>turned_off', 'true')
            .limit(chunk.length);
        if (error) throw new Error(`Turned Off Check Unavailable: ${error.message || error}`);
        for (const row of data || []) out.add(row.id);
    }
    return out;
}
