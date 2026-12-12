/**
 * Asks Club Commander to delete expired export files from its private
 * Storage bucket (commander-exports). Commander has no scheduler of its own
 * and its database has no outbound HTTP, so this rides the morning digest's
 * one claimed run, like the weekly owner report. Commander deletes only
 * files whose export has already expired and logs every run to
 * cron_execution_log. Never throws: the digest must not fail because
 * Commander is unreachable.
 */
import { mintRelayTicket, RELAY_PURPOSE_EXPORT_PURGE } from './relayTicket.js';

const DEFAULT_URL = 'https://commander.smarter.poker/api/internal/purge-expired-export-files';

export async function triggerCommanderExportPurge({ env = process.env, fetchImpl = fetch, timeoutMs = 45000 } = {}) {
    const secret = env.SUPABASE_JWT_SECRET;
    if (!secret) return { ok: false, error: 'SUPABASE_JWT_SECRET not configured' };
    const payload = JSON.stringify({});
    try {
        const res = await fetchImpl(env.COMMANDER_EXPORT_PURGE_URL || DEFAULT_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-relay-ticket': mintRelayTicket(secret, RELAY_PURPOSE_EXPORT_PURGE, payload),
            },
            body: JSON.stringify({ payload }),
            signal: AbortSignal.timeout(timeoutMs),
        });
        const body = await res.json().catch(() => ({}));
        return {
            ok: res.ok && body?.ok === true,
            status: res.status,
            purged: Number(body?.purged) || 0,
            failed: Number(body?.failed) || 0,
            checked: Number(body?.checked) || 0,
            ...(res.ok ? {} : { error: String(body?.error || `status ${res.status}`).slice(0, 200) }),
        };
    } catch (err) {
        return { ok: false, error: String(err?.message || err).slice(0, 200) };
    }
}
