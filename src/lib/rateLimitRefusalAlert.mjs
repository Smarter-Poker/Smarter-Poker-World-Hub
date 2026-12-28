// Tells the owner within the hour when requests are being refused in volume,
// or when the guess counter cannot be read. RATELIMIT-REFUSAL-ALERT-1
//
// 2026-12-21: refusals reach the Daily Operations Digest, which is read once a
// day. The messenger refusals of 2026-12-20 would have gone a day unseen. This
// runs inside the batch the recorder already sends (src/lib/rateLimitRefusals.mjs):
// no timer, no scheduled job, no watcher. It only acts on a batch that exists.
//
// What triggers an email:
//   - one server instance refused SPIKE_PER_BATCH or more requests on one
//     route within one batch (a batch covers at least 15 seconds), or
//   - a route named "unavailable:..." appears: the durable counter could not be
//     read, so sign-in codes, backup codes or promo codes are being refused
//     for everyone until the database answers again, or
//   - one signed-in player (a PROVEN account) was refused more than
//     PLAYER_REFUSALS_ALERT_ABOVE times in one UTC hour across all servers
//     (alertOnPlayerRefusals, below; since 2026-12-21).
//
// One email per route per hour across all servers: the hour is claimed in the
// database with the durable counter (check_rate_limit_strict, cap 1 per 3600 s).
// If the claim cannot be made, nothing is sent; the digest still shows the rows.
//
// No node: imports. This is in the browser build graph through apiRateLimit.js.
import { resendApiKey, resendFrom } from './email/resendAccount.mjs';

export const SPIKE_PER_BATCH = 100;
export const ALERT_WINDOW_SECONDS = 3600;
export const MAX_ALERTS_PER_BATCH = 3;
export const UNAVAILABLE_PREFIX = 'unavailable:';
// Telemetry a page never waits on (speed beacons) is sampled past its cap, not
// refused: a crowd on one network is expected, nobody saw it, no email.
export const SAMPLED_SUFFIX = ':sampled';

/** The rows of one batch that deserve an email, worst first. */
export function alertWorthy(rows) {
    return (Array.isArray(rows) ? rows : [])
        .filter(row => row && typeof row.route === 'string' && !String(row.cap || '').endsWith(SAMPLED_SUFFIX)
            && (row.route.startsWith(UNAVAILABLE_PREFIX) || Number(row.n) >= SPIKE_PER_BATCH))
        .sort((a, b) => Number(b.route.startsWith(UNAVAILABLE_PREFIX)) - Number(a.route.startsWith(UNAVAILABLE_PREFIX)) || Number(b.n) - Number(a.n))
        .slice(0, MAX_ALERTS_PER_BATCH);
}

/** Plain words for the owner. No ids reach here: routes arrive already stripped. */
export function alertText(row) {
    const n = Number(row.n) || 0;
    if (row.route.startsWith(UNAVAILABLE_PREFIX)) {
        const what = row.route.slice(UNAVAILABLE_PREFIX.length) || 'a protected action';
        return {
            subject: 'Protected Requests Are Being Refused: The Guess Counter Cannot Be Read',
            text: `The database counter that limits guesses could not be read ${n} time${n === 1 ? '' : 's'} in the last minute for "${what}".\n\n`
                + 'While this lasts, that action is refused for everyone (it fails safe). It clears by itself when the database answers again.\n\n'
                + 'If this repeats, check the database health first.',
        };
    }
    return {
        subject: `Requests Are Being Refused: ${row.route}`,
        text: `One server refused ${n} requests to ${row.route} in under a minute (limit ${row.cap}).\n\n`
            + 'Either a page is calling this route more often than the route accepts, or someone is hammering it.\n\n'
            + 'Today\'s totals are in the Daily Operations Digest under "Requests Refused For Volume".',
    };
}

function recipients(env) {
    return String(env.DAILY_DIGEST_TO || '').split(',').map(s => s.trim()).filter(Boolean);
}

const recentAlertSentAt = new Map();

function isWithinRollingCooldown(claimKey, nowMs) {
    const prev = recentAlertSentAt.get(claimKey);
    return prev !== undefined && (nowMs - prev) < ALERT_WINDOW_SECONDS * 1000;
}

function recordAlertSent(claimKey, nowMs) {
    if (recentAlertSentAt.size > 500) recentAlertSentAt.clear();
    recentAlertSentAt.set(claimKey, nowMs);
}

export function resetAlertCooldownForTest() {
    recentAlertSentAt.clear();
}

/**
 * Send at most MAX_ALERTS_PER_BATCH emails for one recorded batch. Resolves to
 * the number sent. Never throws.
 */
export async function alertOnRefusals(rows, { env = globalThis.process?.env || {}, fetch: send = globalThis.fetch, url, key, now = Date.now } = {}) {
    try {
        const worthy = alertWorthy(rows);
        const to = recipients(env);
        const mailKey = resendApiKey(env);
        if (!worthy.length || !to.length || !mailKey || !url || !key || typeof send !== 'function') return 0;
        let sent = 0;
        for (const row of worthy) {
            const claimKey = `refusal-alert:${row.route}`.slice(0, 240);
            const nowMs = now();
            if (isWithinRollingCooldown(claimKey, nowMs)) continue;
            const claim = await send(`${url}/rest/v1/rpc/check_rate_limit_strict`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
                body: JSON.stringify({ p_key: claimKey, p_limit: 1, p_window_seconds: ALERT_WINDOW_SECONDS }),
            });
            if (!claim?.ok || (await claim.json().catch(() => null)) !== true) continue;
            const { subject, text } = alertText(row);
            const from = resendFrom(`Smarter.Poker <${String(env.RESEND_FROM_EMAIL || '').trim() || 'alerts@smarter.poker'}>`, env);
            const mail = await send('https://api.resend.com/emails', {
                method: 'POST',
                headers: { Authorization: `Bearer ${mailKey}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ from, to, subject, text }),
            });
            if (mail?.ok) {
                recordAlertSent(claimKey, nowMs);
                sent += 1;
            }
        }
        return sent;
    } catch {
        return 0;
    }
}

// ── One signed-in player refused again and again (RATELIMIT-REFUSALS-NAME-THE-PLAYER-1, 2026-12-21) ──
// The volume alert above needs 100 refusals on one server in one batch, so a
// single real player refused ten times in an hour never reached anybody. The
// database answers, for each proven account in a batch, its refusals this UTC
// hour across every route and every server (fn_record_rate_limit_account_refusals).
// More than PLAYER_REFUSALS_ALERT_ABOVE in one hour is worth an email: a page
// built inside its budget refuses a person at most a couple of times. Sampled
// telemetry never reaches this record, so it never counts.
export const PLAYER_REFUSALS_ALERT_ABOVE = 5;
const ACCOUNT_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The accounts in one answer that deserve an email, most refused first. */
export function playerAlertWorthy(answer) {
    return (Array.isArray(answer) ? answer : [])
        .filter(row => row && typeof row.account === 'string' && ACCOUNT_SHAPE.test(row.account)
            && Number(row.hour_refusals) > PLAYER_REFUSALS_ALERT_ABOVE)
        .sort((a, b) => Number(b.hour_refusals) - Number(a.hour_refusals))
        .slice(0, MAX_ALERTS_PER_BATCH);
}

/** Plain words for the owner. The account id lets an admin open that player's trail; no name, email or address. */
export function playerAlertText(row) {
    const n = Number(row.hour_refusals) || 0;
    const route = typeof row.top_route === 'string' && row.top_route ? row.top_route : 'a route';
    const page = typeof row.top_page === 'string' && row.top_page && row.top_page !== 'unknown' ? row.top_page : '';
    return {
        subject: `A Signed-In Player Was Refused ${n} Times This Hour`,
        text: `One signed-in player was refused ${n} times in the current hour, most often on ${route}${page ? ` (from ${page})` : ''}.\n\n`
            + 'A page that stays inside its budget refuses a person at most a couple of times, so either a page is calling faster than its route allows or this account is running something in a loop.\n\n'
            + `Account: ${row.account.toLowerCase()}\n`
            + (page ? `Top page: ${page}\n` : '')
            + `Their last 14 days of refusals: /api/admin/refusal-trail?account=${row.account.toLowerCase()} (admin sign-in required).`,
    };
}

/** At most MAX_ALERTS_PER_BATCH emails, one per account per hour across all servers. Never throws. */
export async function alertOnPlayerRefusals(answer, { env = globalThis.process?.env || {}, fetch: send = globalThis.fetch, url, key, now = Date.now } = {}) {
    try {
        const worthy = playerAlertWorthy(answer);
        const to = recipients(env);
        const mailKey = resendApiKey(env);
        if (!worthy.length || !to.length || !mailKey || !url || !key || typeof send !== 'function') return 0;
        let sent = 0;
        for (const row of worthy) {
            const claimKey = `refusal-alert:player:${row.account.toLowerCase()}`;
            const nowMs = now();
            if (isWithinRollingCooldown(claimKey, nowMs)) continue;
            const claim = await send(`${url}/rest/v1/rpc/check_rate_limit_strict`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
                body: JSON.stringify({ p_key: claimKey, p_limit: 1, p_window_seconds: ALERT_WINDOW_SECONDS }),
            });
            if (!claim?.ok || (await claim.json().catch(() => null)) !== true) continue;
            const { subject, text } = playerAlertText(row);
            const from = resendFrom(`Smarter.Poker <${String(env.RESEND_FROM_EMAIL || '').trim() || 'alerts@smarter.poker'}>`, env);
            const mail = await send('https://api.resend.com/emails', {
                method: 'POST',
                headers: { Authorization: `Bearer ${mailKey}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ from, to, subject, text }),
            });
            if (mail?.ok) {
                recordAlertSent(claimKey, nowMs);
                sent += 1;
            }
        }
        return sent;
    } catch {
        return 0;
    }
}
