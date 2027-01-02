/**
 * push-gate.js -- SERVER ONLY. The single preference gate, batched.
 *
 * WHY THIS MODULE EXISTS
 * The gate used to live privately inside push-enqueue.js, which meant it ran
 * only on the inline path. Anything that reached push_outbox another way --
 * including the DB trigger that mirrors every `notifications` row -- was
 * delivered with NO preference check at all. A user with push switched off
 * would still have been pushed.
 *
 * It is also the wrong moment to decide. A row can sit in the outbox for
 * minutes (or hours, after an incident). Evaluating consent at SEND time, not
 * at QUEUE time, means a user who mutes at 22:00 is not pushed by a row that
 * was queued at 21:58.
 *
 * Everything here is batched: one query for N recipients, then pure in-memory
 * decisions. The dispatch cron gates up to 100 rows per run and must not turn
 * that into 200 round trips.
 */

import {
    eventToTypeKey, pushTypeAllowed, phonePushOff,
    legacyPrefAllowed, LEGACY_PREF_COLUMNS,
    choseQuietHours, isQuietNow, isUrgentType, isDiagnosticEvent,
    OPT_IN_PUSH_TYPES,
} from './push-prefs.js';
export { HELD_UNTIL_MORNING_EVENTS } from './push-prefs.js';
// Extension is REQUIRED, not stylistic. webpack resolves either form, but raw
// `node --test` does not, so without it this module cannot be imported by a
// test at all -- which is why the gate had no behavioural coverage while the
// commonest event on the platform was falling straight through it.

/**
 * Load both preference tables for a set of users in two queries total.
 * @returns {Promise<Map<string, { prefs: object|null, legacy: object|null }>>}
 */
export async function loadGateContext(supabase, userIds, { strict = false } = {}) {
    const ids = Array.from(new Set((userIds || []).filter(Boolean)));
    const ctx = new Map();
    if (!supabase || ids.length === 0) return ctx;

    const [prefsRes, legacyRes] = await Promise.all([
        supabase
            .from('notification_preferences')
            .select('user_id, push_enabled, mute_all, push_type_prefs, quiet_hours_start, quiet_hours_end, quiet_hours_tz, daily_push_cap, preferences')
            .in('user_id', ids),
        supabase
            .from('user_notification_preferences')
            .select(['user_id', ...LEGACY_PREF_COLUMNS].join(','))
            .in('user_id', ids),
    ]);

    const unavailable = !!(prefsRes?.error || legacyRes?.error || !Array.isArray(prefsRes?.data) || !Array.isArray(legacyRes?.data));
    if (strict && unavailable) {
        throw new Error('Push preference lookup failed');
    }

    // A failed read must not silence anyone. Missing context = default-allow,
    // which is the same posture the per-user gate has always taken.
    const prefsById = new Map((prefsRes?.data || []).map((r) => [r.user_id, r]));
    const legacyById = new Map((legacyRes?.data || []).map((r) => [r.user_id, r]));
    for (const id of ids) {
        ctx.set(id, { prefs: prefsById.get(id) || null, legacy: legacyById.get(id) || null, ...(unavailable ? { unavailable } : {}) });
    }
    return ctx;
}

/**
 * Pure decision. No IO, so it is trivially testable.
 * The daily cap is NOT evaluated here -- it needs a count query. Callers that
 * care about it pass `sentToday`.
 *
 * @returns {{ allowed: boolean, reason: string }}
 */
export function gateDecision({ prefs, legacy, unavailable } = {}, event, opts = {}) {
    // opts.prefKey: the switch a specific notification row answers to when it
    // is not its type's (owner operations alerts use ops_<kind>; see
    // notificationRowPrefKey in push-prefs.js). Urgency stays the type's.
    const key = typeof opts.prefKey === 'string' && opts.prefKey ? opts.prefKey : eventToTypeKey(event);
    // Diagnostics count as urgent for courtesy limits: a "Send Test" swallowed
    // by quiet hours reports a broken subscription that is perfectly healthy.
    const urgent = isUrgentType(key) || isDiagnosticEvent(event);

    const topic = attentionTopic(key);
    if (topic && unavailable) return { allowed: false, reason:'preferences_unavailable' };
    if (!prefs) {
        // High-pay alerts stay off until the player turns the switch on.
        if (OPT_IN_PUSH_TYPES.has(key)) return { allowed: false, reason: `type_opt_in:${key}` };
        // No new-style row, but a legacy opt-out must still be honoured.
        if (!legacyPrefAllowed(legacy, key)) return { allowed: false, reason: `legacy_disabled:${key}` };
        // A failed read is not "never chose": it silences nobody.
        if (!unavailable && !urgent && !opts.confirmedJoin && !opts.askedFor && isQuietNow(null, event, key, opts.now)) {
            return { allowed: false, reason: 'quiet_hours' };
        }
        return { allowed: true, reason: 'no_prefs_row_default_allow' };
    }

    if (prefs.mute_all === true) return { allowed: false, reason: 'mute_all' };
    if (opts.confirmedJoin && prefs.preferences?.club_join?.push === false) return { allowed: false, reason: 'club_join_push_disabled' };
    if (prefs.push_enabled === false) return { allowed: false, reason: 'push_disabled' };
    // Off now (false or a live snooze), or its phone switch is off
    // (phone:<key> = false keeps the bell row and drops only the push).
    if (!pushTypeAllowed(prefs.push_type_prefs, key, opts.now ?? Date.now())) {
        return { allowed: false, reason: phonePushOff(prefs.push_type_prefs, key) ? `phone_disabled:${key}` : `type_disabled:${key}` };
    }
    if (!legacyPrefAllowed(legacy, key)) return { allowed: false, reason: `legacy_disabled:${key}` };

    // A confirmed join has its own switches (preferences.club_join), so only a
    // window the player chose holds it, never the default.
    // A reminder the player set for one tournament is the same: 10:35 PM is when it is useful.
    const quietPrefs = (opts.confirmedJoin || opts.askedFor) && !choseQuietHours(prefs) ? null : prefs;
    if (!urgent && quietPrefs && isQuietNow(quietPrefs, event, key, opts.now)) {
        return { allowed: false, reason: 'quiet_hours' };
    }

    const cap = Number(prefs.daily_push_cap || 0);
    if (!urgent && cap > 0 && typeof opts.sentToday === 'number' && opts.sentToday >= cap) {
        return { allowed: false, reason: `daily_cap_reached:${cap}` };
    }

    const attention = prefs.preferences?.attention;
    if (topic && (attention?.focus === true || attention?.[topic] > 0)) {
        return { allowed: true, reason:'allowed', topic };
    }
    return { allowed: true, reason: 'allowed' };
}

/** True when this decision needs a sentToday count to be complete. */
export function needsDailyCount({ prefs } = {}, event) {
    if (!prefs) return false;
    const key = eventToTypeKey(event);
    if (isUrgentType(key) || isDiagnosticEvent(event)) return false;
    return Number(prefs.daily_push_cap || 0) > 0;
}

/** Rolling-24h count of pushes actually delivered to a user. */
export async function countSentToday(supabase, userId) {
    try {
        const since = new Date(Date.now() - 86400_000).toISOString();
        const { count } = await supabase
            .from('push_outbox')
            .select('id', { count: 'exact', head: true })
            .eq('recipient_user_id', userId)
            .eq('status', 'sent')
            .gte('sent_at', since);
        return count || 0;
    } catch {
        return 0; // fail open
    }
}

/**
 * Batched form of countSentToday for a set of users.
 *
 * The dispatch cron gates a whole batch per run. Calling countSentToday once per
 * row turned the carefully batched gate back into an N+1 -- up to BATCH_LIMIT
 * sequential `count: exact` queries, awaited inside the send loop, competing
 * with the very TIME_BUDGET_MS that decides whether rows get requeued. One query
 * plus an in-memory tally does the same job.
 *
 * Fails open (missing entry -> 0), matching countSentToday.
 *
 * @returns {Promise<Map<string, number>>}
 */
export async function countSentTodayBatch(supabase, userIds, { strict = false } = {}) {
    const counts = new Map();
    const ids = Array.from(new Set((userIds || []).filter(Boolean)));
    if (!supabase || ids.length === 0) return counts;
    try {
        const since = new Date(Date.now() - 86400_000).toISOString();
        const pageSize = 1000;
        const maxPages = 10;
        for (let page = 0; page < maxPages; page += 1) {
            let query = supabase
                .from('push_outbox')
                .select('recipient_user_id')
                .in('recipient_user_id', ids)
                .eq('status', 'sent')
                .gte('sent_at', since);
            if (typeof query.order === 'function') {
                query = query.order('id', { ascending: true });
            }
            if (typeof query.range === 'function') {
                query = query.range(page * pageSize, (page + 1) * pageSize - 1);
            }
            const { data, error } = await query;
            if (error) {
                if (strict) throw new Error('Push daily count lookup failed');
                return counts;
            }
            const rows = data || [];
            for (const row of rows) {
                counts.set(row.recipient_user_id, (counts.get(row.recipient_user_id) || 0) + 1);
            }
            if (rows.length < pageSize || typeof query.range !== 'function') break;
        }
        return counts;
    } catch (error) {
        if (strict) throw error;
        return counts; // fail open
    }
}

export default { loadGateContext, gateDecision, needsDailyCount, countSentToday, countSentTodayBatch };


// Only these optional phone interruptions participate. The inbox, join
// receipts, calls, seats, messages, money and security keep their own rules.
function attentionTopic(key) {
    if (['like','comment','new_follow','friend_request','friend_accept','mention'].includes(key)) return 'social';
    if (['live','video_library_upload'].includes(key)) return 'streams';
    if (['academy_reminder','micro_task_reminder','micro_task_big_offer','personal_assistant_review_due','personal_assistant_weekly_digest','daily_challenge','nightly_invites'].includes(key)) return 'reminders';
    return null;
}

export async function reserveOptionalPush(db, items) {
    const decisions = new Map();
    if (!items.length) return decisions;
    let receipts;
    try {
        const { data, error } = await db.rpc('reserve_optional_push',{ p_items:items });
        if (!error) receipts = data;
    } catch { /* a missing decision is not permission to interrupt */ }
    for (const { id } of items) {
        const reason = receipts?.[id];
        if (reason !== 'allow') decisions.set(id, ['category_cooldown','playing_focus'].includes(reason)
            ? reason : 'attention_unconfirmed');
    }
    return decisions;
}
