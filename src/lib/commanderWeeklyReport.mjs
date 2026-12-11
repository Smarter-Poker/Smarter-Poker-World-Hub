/**
 * Asks Club Commander to send each room's owners their weekly report.
 *
 * It rides the morning digest run (pages/api/cron/daily-digest.js) rather than
 * owning a schedule: on Monday the digest's one claimed run of the day calls
 * this, and Tuesday's calls it again as a catch-up. Commander records each
 * room's week and skips a recorded one, so a second call sends nothing twice.
 * Never throws: the digest must not fail because Commander is unreachable.
 */
import { mintRelayTicket, RELAY_PURPOSE_WEEKLY_REPORT } from './relayTicket.js';

const DEFAULT_URL = 'https://commander.smarter.poker/api/internal/weekly-owner-report';

/** Monday or Tuesday, for a YYYY-MM-DD date key. */
export function isWeeklyReportDay(dateKey) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || ''))) return false;
    const dow = new Date(`${dateKey}T12:00:00Z`).getUTCDay();
    return dow === 1 || dow === 2;
}

export async function triggerCommanderWeeklyReport({ env = process.env, fetchImpl = fetch, dry = false, timeoutMs = 45000 } = {}) {
    const secret = env.SUPABASE_JWT_SECRET;
    if (!secret) return { ok: false, error: 'SUPABASE_JWT_SECRET not configured' };
    const payload = JSON.stringify(dry ? { dry: true } : {});
    try {
        const res = await fetchImpl(env.COMMANDER_WEEKLY_REPORT_URL || DEFAULT_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-relay-ticket': mintRelayTicket(secret, RELAY_PURPOSE_WEEKLY_REPORT, payload),
            },
            body: JSON.stringify({ payload }),
            signal: AbortSignal.timeout(timeoutMs),
        });
        const body = await res.json().catch(() => ({}));
        return {
            ok: res.ok && body?.ok === true,
            status: res.status,
            rooms: Number(body?.rooms) || 0,
            sent: Number(body?.sent) || 0,
            results: Array.isArray(body?.results)
                ? body.results.slice(0, 50).map((r) => ({ venue_id: r.venue_id, sent: r.sent, skipped: r.skipped || null }))
                : [],
            ...(res.ok ? {} : { error: String(body?.error || `status ${res.status}`).slice(0, 200) }),
        };
    } catch (err) {
        return { ok: false, error: String(err?.message || err).slice(0, 200) };
    }
}
