/**
 * Notification health by type and Chicago day (Dan, 2026-12-11).
 * Validates fn_notification_health_by_type's answer and folds it for display.
 * Missing or malformed data is "unavailable", never a healthy zero.
 */
const count = (v) => Number.isSafeInteger(v) && v >= 0;
const day = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const stamp = (v) => typeof v === 'string' && Number.isFinite(Date.parse(v));
export const FIELDS = ['created', 'queued', 'sent', 'digested', 'skipped', 'failed', 'waiting', 'tracked', 'displayed'];

export function isNotificationHealth(data) {
    if (!data || data.schemaVersion !== 1 || data.timeZone !== 'America/Chicago') return false;
    if (!stamp(data.observedAt) || !day(data.firstDay) || !day(data.lastDay)) return false;
    if (!Array.isArray(data.rows)) return false;
    for (const r of data.rows) {
        if (typeof r?.type !== 'string' || !day(r.day) || !FIELDS.every((f) => count(r[f]))) return false;
        if (r.sent + r.digested + r.skipped + r.failed + r.waiting > r.queued) return false;
        if (r.displayed > r.tracked || r.tracked > r.queued) return false;
    }
    const j = data.joinReceipts;
    if (!j || typeof j.states !== 'object' || j.states === null || Array.isArray(j.states)) return false;
    if (!Object.values(j.states).every(count) || !Array.isArray(j.unqueued)) return false;
    return j.unqueued.every((u) => typeof u?.clubId === 'string' && count(u.attempts) && stamp(u.updatedAt));
}

/** Every Chicago day in the window, newest first. */
export function windowDays(data) {
    const out = [];
    const end = Date.parse(`${data.lastDay}T12:00:00Z`);
    const start = Date.parse(`${data.firstDay}T12:00:00Z`);
    for (let t = end; t >= start; t -= 86_400_000) out.push(new Date(t).toISOString().slice(0, 10));
    return out;
}

/** Rows for one day (or every day when `selected` is 'all'), summed by type, busiest first. */
export function rowsFor(data, selected) {
    const byType = new Map();
    for (const r of data.rows) {
        if (selected !== 'all' && r.day !== selected) continue;
        const acc = byType.get(r.type) || Object.fromEntries([['type', r.type], ...FIELDS.map((f) => [f, 0])]);
        for (const f of FIELDS) acc[f] += r[f];
        byType.set(r.type, acc);
    }
    return [...byType.values()].sort((a, b) => (b.created + b.queued) - (a.created + a.queued) || a.type.localeCompare(b.type));
}

export function totals(rows) {
    return Object.fromEntries(FIELDS.map((f) => [f, rows.reduce((s, r) => s + r[f], 0)]));
}

/** A type's row reads as a problem when a push failed or a queued push never left. */
export function rowTone(r) {
    if (r.failed > 0) return 'danger';
    if (r.waiting > 0) return 'attention';
    return 'normal';
}

/** "club_invite_joined" -> "Club Invite Joined" */
export function typeLabel(type) {
    return String(type).split('_').filter(Boolean).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

export function dayLabel(iso, lastDay) {
    if (iso === 'all') return 'All 7 Days';
    if (iso === lastDay) return 'Today';
    const d = new Date(`${iso}T12:00:00Z`);
    return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
}
