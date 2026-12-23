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
 *   2. The row's switch is off NOW. The switch is the row's preference key
 *      (notificationRowPrefKey: the type's key, or ops_<kind> for an owner
 *      operations alert), and "off now" is prefIsOff: false, or a snooze whose
 *      instant has not passed (Club Arena 20261218051241). An expired snooze is
 *      on. A phone:<key> switch only stops the push and never hides a row.
 *      This covers rows that arrived before the switch, rows of a type the
 *      database map does not know yet, and a snooze that is still running.
 *
 * The database queries leave both kinds out in SQL, so a page of results is
 * never spent on rows that will not be shown. The in-memory predicates below
 * are the same rule for Realtime payloads and cached lists.
 */
import {
    notificationTypesForKeys, notificationRowPrefKey, prefIsOff,
    PUSH_TYPE_KEYS, OPS_PREF_KEY_RE, OPS_ALERT_SOURCE, OWNER_ATTENTION_SOURCE,
} from '../push/push-prefs.js';
import { isStoredTurnedOff, NOT_TICKET_SIGNUP_OR_FILTER } from '../notificationVisibility.mjs';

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

/**
 * The switches that hide rows right now: a real type key or an ops_<kind> key
 * whose value is off now (false or a live snooze). phone:<key> entries never
 * hide a row, so they are never in this set.
 */
export function turnedOffKeysFromPrefs(prefs, now = Date.now()) {
    const out = new Set();
    if (!prefs || typeof prefs !== 'object') return out;
    for (const [key, value] of Object.entries(prefs)) {
        if (!PUSH_TYPE_KEYS.has(key) && !OPS_PREF_KEY_RE.test(key)) continue;
        if (prefIsOff(value, now)) out.add(key);
    }
    return out;
}

/** True when the row's switch (type key or ops_<kind>) is in `turnedOffKeys`. */
export function isTypeTurnedOff(row, turnedOffKeys) {
    if (!turnedOffKeys || turnedOffKeys.size === 0) return false;
    const key = notificationRowPrefKey(row?.type, row?.data);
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
 *
 * An owner operations alert answers to its ops_<kind> switch, not to its
 * type's switch, so rows of a type hidden only because its switch is off are
 * kept here when they are owner alerts, and judged by opsAlertOrFilter.
 */
export function visibleTypeOrFilter(baseOrFilter, turnedOffKeys, extraHiddenTypes = []) {
    const base = String(baseOrFilter || '').match(/type\.not\.in\.\(([^)]*)\)/)?.[1]?.split(',').filter(Boolean) || [];
    const fromKeys = notificationTypesForKeys([...(turnedOffKeys || [])].filter((k) => PUSH_TYPE_KEYS.has(k)));
    const hidden = [...new Set([...base, ...extraHiddenTypes, ...fromKeys])]
        .filter((t) => /^[a-z0-9_]+$/.test(t));
    if (hidden.length === 0) return baseOrFilter;
    const switchOnly = fromKeys.filter((t) => !base.includes(t) && !extraHiddenTypes.includes(t) && /^[a-z0-9_]+$/.test(t));
    const opsExemption = switchOnly.length > 0
        ? `,and(type.in.(${switchOnly.join(',')}),data->>source.in.(${OPS_ALERT_SOURCE},${OWNER_ATTENTION_SOURCE}))`
        : '';
    return `type.is.null,type.not.in.(${hidden.join(',')})${opsExemption}`;
}

/**
 * PostgREST `or` filter that drops owner operations alerts whose ops_<kind>
 * switch is off now, and keeps every other row (null-safe at each step), or
 * null when no ops switch is off. `owner-attention` rows default their kind to
 * `'money'` (`ops_money`) when `data.kind` is absent.
 */
export function opsAlertOrFilter(turnedOffKeys) {
    const kinds = [...(turnedOffKeys || [])].filter((k) => OPS_PREF_KEY_RE.test(k)).map((k) => k.slice(4)).sort();
    if (kinds.length === 0) return null;
    const joinedKinds = kinds.join(',');
    const ownerRealClause =
        `and(data->>source.eq.${OPS_ALERT_SOURCE},data->>kind.is.null),` +
        `and(data->>source.eq.${OPS_ALERT_SOURCE},data->>kind.not.in.(${joinedKinds}))`;
    const ownerAttentionClause = kinds.includes('money')
        ? `and(data->>source.eq.${OWNER_ATTENTION_SOURCE},data->>kind.not.is.null,data->>kind.not.in.(${joinedKinds}))`
        : `and(data->>source.eq.${OWNER_ATTENTION_SOURCE},data->>kind.is.null),and(data->>source.eq.${OWNER_ATTENTION_SOURCE},data->>kind.not.in.(${joinedKinds}))`;
    return `data->>source.is.null,data->>source.not.in.(${OPS_ALERT_SOURCE},${OWNER_ATTENTION_SOURCE}),${ownerRealClause},${ownerAttentionClause}`;
}

/**
 * Apply every turned-off filter to a personal_notifications query: the type
 * filter, the stored turned_off filter and, when an ops switch is off, the
 * ops filter. Each `.or()` is a separate PostgREST parameter, ANDed together.
 */
export function withTurnedOffFilters(query, baseOrFilter, turnedOffKeys, extraHiddenTypes = [], dismissedOnly = false) {
    let q = query
        .or(visibleTypeOrFilter(baseOrFilter, turnedOffKeys, extraHiddenTypes))
        .or(NOT_TURNED_OFF_OR_FILTER)
        .or(NOT_TICKET_SIGNUP_OR_FILTER)
        .or('data->>in_app_disabled.is.null,data->>in_app_disabled.neq.true')
        .or('data->>join_fixture.is.null,data->>join_fixture.neq.true');
    q = dismissedOnly ? q.eq('data->>join_dismissed', 'true')
        : q.or('data->>join_dismissed.is.null,data->>join_dismissed.neq.true');
    const ops = opsAlertOrFilter(turnedOffKeys);
    if (ops) q = q.or(ops);
    return q;
}

/**
 * Read the player's turned-off keys. Throws on a refused read: an unreadable
 * preference is not "nothing is turned off" (CLAUDE.md 10.86 rule 2).
 */
export async function loadTurnedOffKeys(supabase, userId, now = Date.now()) {
    if (!userId) return new Set();
    const { data, error } = await supabase
        .from('notification_preferences')
        .select('push_type_prefs')
        .eq('user_id', userId)
        .maybeSingle();
    if (error) throw new Error(`Notification Preferences Unavailable: ${error.message || error}`);
    return turnedOffKeysFromPrefs(data?.push_type_prefs, now);
}

/**
 * What the push dispatcher needs to know about each notification it is asked
 * to push: whether it is stored turned off (never pushed, whatever the switch
 * says now) and the switch it answers to (ops_<kind> for an owner operations
 * alert, which its outbox row cannot carry). Throws on a refused read so the
 * caller can hold the rows instead of guessing.
 * @returns {Promise<Map<string, { turnedOff: boolean, prefKey: string|null }>>}
 */
export async function loadNotificationPushFacts(supabase, ids) {
    const unique = [...new Set((ids || []).filter((id) => typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id)))];
    const out = new Map();
    for (let i = 0; i < unique.length; i += 100) {
        const chunk = unique.slice(i, i + 100);
        const { data, error } = await supabase
            .from('notifications')
            .select('id, user_id, type, read, is_read, data')
            // in-list: bounded to 100 ids per request
            .in('id', chunk)
            .limit(chunk.length);
        if (error) throw new Error(`Notification Push Facts Unavailable: ${error.message || error}`);
        for (const row of data || []) {
            out.set(row.id, {
                turnedOff: isStoredTurnedOff(row) || String(row.data?.join_dismissed) === 'true' || row.data?.join_was_dismissed === true,
                prefKey: notificationRowPrefKey(row.type, row.data),
                data: row.data || null,
                ...(row.data?.join_delivery === true ? {
                    confirmedJoin: true, userId: row.user_id, soundOff: row.data.join_sound_off === true,
                    playerId: row.data.referee_id, role: row.data.recipient_role, clubId: row.data.club_id,
                    feedOff: row.data.in_app_disabled === true,
                    recovered: row.data.recovered === true, pushOff: row.data.join_push_off === true,
                    // Feed suppression pre-reads a row by design; it is not a display receipt.
                    seen: !row.data.in_app_disabled && (row.read === true || row.is_read === true),
                } : {}),
            });
        }
    }
    return out;
}

/** Of the given notification ids, which are stored turned off. */
export async function findTurnedOffNotificationIds(supabase, ids) {
    const facts = await loadNotificationPushFacts(supabase, ids);
    return new Set([...facts].filter(([, f]) => f.turnedOff).map(([id]) => id));
}
