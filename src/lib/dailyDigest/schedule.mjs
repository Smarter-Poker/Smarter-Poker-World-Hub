/**
 * Schedule window gate for /api/cron/daily-digest.
 *
 * Root cause (incident 02393f0f-6ef6-4149-98bc-fe91a6371205, 2026-12-02):
 * Previously daily-digest.js skipped every hour except now.hour === 7 and
 * vercel.json only scheduled 0,20,40 12,13 * * *. When Vercel paused
 * smarter.poker (HTTP 402 DEPLOYMENT_DISABLED) from 03:01 to 10:51 AM Central,
 * all six 7 AM Central firings missed and the digest could never catch up once
 * the site recovered, leaving DailyDigest.not_delivered escalated indefinitely.
 *
 * Contract:
 *   - Manual ?day=YYYY-MM-DD runs at any hour.
 *   - Automated runs skip strictly before 7:00 AM Central (hour < 7).
 *   - From 7:00 AM through 11:59 PM Central (hour >= 7), automated runs attempt
 *     delivery for previousDay(now.date). public.fn_sp_digest_claim is atomic
 *     and idempotent per day, so once delivered, all later same-day ticks exit
 *     immediately as no-ops while any outage spanning 7 AM self-recovers on the
 *     next scheduled tick and resolves sp-digest-missing:<day>.
 */
export const DAILY_DIGEST_START_HOUR_CT = 7;

export function shouldSkipDailyDigest({ hour, manualDay = null }) {
    if (manualDay) return null;
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
        return `invalid Central hour (${hour})`;
    }
    if (hour < DAILY_DIGEST_START_HOUR_CT) {
        return `before 7 AM Central (hour ${hour})`;
    }
    return null;
}
