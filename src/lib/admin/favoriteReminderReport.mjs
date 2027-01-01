/**
 * Favorite Tournament Reminders, the staff readout (2026-12-31).
 *
 * The numbers come from one Club Arena database function that only the service
 * role may call: fn_tournament_favorite_reminder_report(p_days). This file
 * holds the request logic (the route passes in the service client) and the
 * arithmetic the page shows, so both are tested without a server.
 *
 * Three answers: the report, "not installed yet" (the function is missing),
 * and unavailable. A missing function is never drawn as a row of zeros.
 */
import { isFunctionMissing } from '../notifications/favoriteReminderOptions.mjs';

export const REPORT_DAY_CHOICES = Object.freeze([2, 7, 14, 30]);
export const DEFAULT_REPORT_DAYS = 7;

const count = (value) => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};

export function parseReportDays(raw) {
    const n = Number(Array.isArray(raw) ? raw[0] : raw);
    if (raw === undefined || raw === null || raw === '') return DEFAULT_REPORT_DAYS;
    return Number.isInteger(n) && n >= 1 && n <= 30 ? n : null;
}

export function isFavoriteReminderReport(data) {
    return !!data && typeof data === 'object' && !Array.isArray(data) && Array.isArray(data.days)
        && data.days.every((d) => d && typeof d === 'object' && typeof d.day === 'string');
}

/** Whole percent of players told while unregistered who registered afterwards, or null with nobody told. */
export function conversionRate(registeredAfter, toldUnregistered) {
    const told = count(toldUnregistered);
    if (told === 0) return null;
    return Math.round((count(registeredAfter) / told) * 1000) / 10;
}

/** The headline tiles and per-day rows the page draws. */
export function summarizeFavoriteReminderReport(report) {
    const days = [...report.days]
        .sort((a, b) => String(b.day).localeCompare(String(a.day)))
        .map((d) => ({
            day: d.day,
            editionsTold: count(d.editions_told),
            players: count(d.players),
            queued: count(d.pushes_queued),
            sent: count(d.pushes_sent),
            skipped: count(d.pushes_skipped),
            failed: count(d.pushes_failed),
            waiting: count(d.pushes_waiting),
            bellOnly: count(d.bell_only),
            skippedByPlayer: count(d.skipped_by_player),
            toldUnregistered: count(d.told_unregistered),
            registeredAfter: count(d.registered_after),
            conversion: conversionRate(d.registered_after, d.told_unregistered),
            changeNotices: count(d.change_notices),
            queuedLate: count(d.queued_late),
            skipReasons: Object.entries(d.skip_reasons && typeof d.skip_reasons === 'object' ? d.skip_reasons : {})
                .map(([reason, n]) => ({ reason, count: count(n) }))
                .filter((r) => r.count > 0)
                .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason)),
        }));
    const sum = (key) => days.reduce((total, d) => total + d[key], 0);
    const skipTotals = new Map();
    for (const d of days) for (const r of d.skipReasons) skipTotals.set(r.reason, (skipTotals.get(r.reason) || 0) + r.count);
    return {
        generatedAt: report.generated_at || null,
        activeStars: count(report.active_stars),
        playersWithStars: count(report.players_with_stars),
        playersWithDevice: count(report.players_with_stars_and_a_device),
        stuckNow: count(report.stuck_now),
        sent: sum('sent'),
        failed: sum('failed'),
        queuedLate: sum('queuedLate'),
        toldUnregistered: sum('toldUnregistered'),
        registeredAfter: sum('registeredAfter'),
        conversion: conversionRate(sum('registeredAfter'), sum('toldUnregistered')),
        skipReasons: [...skipTotals].map(([reason, n]) => ({ reason, count: n }))
            .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason)),
        days,
    };
}

/** GET only. `db` is the service-role client; the admin guard wraps the route. */
export async function handleFavoriteReminderReport(req, res, { db }) {
    res.setHeader('Cache-Control', 'private, no-store');
    if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        return res.status(405).json({ error: 'Method Not Allowed' });
    }
    const days = parseReportDays(req.query?.days);
    if (days === null) return res.status(400).json({ error: 'days Must Be A Whole Number From 1 To 30' });
    try {
        const { data, error } = await db.rpc('fn_tournament_favorite_reminder_report', { p_days: days });
        if (isFunctionMissing(error)) return res.status(200).json({ installed: false, days });
        if (error || !isFavoriteReminderReport(data)) {
            return res.status(503).json({ error: 'The Favorite Reminder Report Is Unavailable. Please Try Again.' });
        }
        return res.status(200).json({ installed: true, days, report: data });
    } catch {
        return res.status(503).json({ error: 'The Favorite Reminder Report Is Unavailable. Please Try Again.' });
    }
}

const REASON_LABEL = {
    mute_all: 'Muted Everything',
    push_disabled: 'Push Switched Off',
    type_disabled: 'Category Switched Off',
    legacy_disabled: 'Category Switched Off',
    quiet_hours: 'Quiet Hours',
    daily_cap_reached: 'Daily Limit Reached',
    no_subscription: 'No Device Enrolled',
    too_stale_to_deliver: 'Too Old To Be Useful',
    time_budget_exhausted: 'Deferred To Next Run',
};

/** "type_disabled:tournament_favorite" reads as its family; an unknown reason is shown as written, in title case. */
export function reasonLabel(reason) {
    const family = String(reason || '').split(':')[0];
    if (REASON_LABEL[family]) return REASON_LABEL[family];
    const words = family.split('_').filter(Boolean).map((w) => w.charAt(0).toUpperCase() + w.slice(1));
    return words.join(' ') || 'Unknown';
}
