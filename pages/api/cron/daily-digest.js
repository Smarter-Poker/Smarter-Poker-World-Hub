/**
 * /api/cron/daily-digest - Smarter.Poker Daily Operations Digest
 * ═══════════════════════════════════════════════════════════════════════════
 * One email to every admin at 7:00 AM Central about the previous Central day,
 * built and delivered the same way as the Pep Nation Lab daily digest:
 * straight data (no AI), one Resend email per admin, plus a bell notification.
 *
 *   1. public.fn_sp_daily_digest(day) returns every metric, the 7 day series,
 *      month to date, the Monday week card and the Needs Your Attention items
 *      (each already handed to the alert-fixing fleet, with its status).
 *   2. Provider spend (Twilio, Vercel) is added from their billing APIs.
 *   3. Admins are read from profiles.is_admin (the admin dashboard's own gate),
 *      each gets the email through Resend, and the run is recorded in
 *      public.sp_daily_digest_runs (one row per day, so a retry never sends twice).
 *
 * Schedule (vercel.json): 0,20,40 0-5,12-23 * * * UTC, covering 7:00 AM through
 * 11:59 PM Central across both CST and CDT. Firings before 7:00 AM Central skip
 * without touching the database; from 7:00 AM Central onward, fn_sp_digest_claim
 * makes every tick after the first successful send an idempotent no-op while
 * allowing automatic same-day recovery if a provider outage spans the 7 AM hour.
 *
 * On Monday (and Tuesday, as a catch-up) the claimed run also asks Club
 * Commander to email each room's owners their weekly report
 * (src/lib/commanderWeeklyReport.mjs). A manual ?day= run never does.
 *
 * Manual use (CRON_SECRET): ?day=YYYY-MM-DD runs a past day, &force=1 re-sends
 * a day already sent, &dry=1 returns the rendered HTML without sending.
 * The 8:15 AM watchdog (fn_sp_digest_watchdog) pages if no send is recorded;
 * once a late catch-up send records status='sent', the database trigger resolves
 * sp-digest-missing:<day> automatically.
 * ═══════════════════════════════════════════════════════════════════════════
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { validateCronAuth } from '../../../src/utils/cron-auth';
import { withCronHealth } from '../../../src/lib/cronHealth';
import { assembleDigest, loadDigestData, renderDigest } from '../../../src/lib/dailyDigest/assemble.mjs';
import { adminRecipients, sendEmail } from '../../../src/lib/dailyDigest/delivery.mjs';
import { shouldSkipDailyDigest } from '../../../src/lib/dailyDigest/schedule.mjs';
import { notify } from '../../../src/lib/notify';
import { isWeeklyReportDay, triggerCommanderWeeklyReport } from '../../../src/lib/commanderWeeklyReport.mjs';
import { triggerCommanderExportPurge } from '../../../src/lib/commanderExportPurge.mjs';
import {
    resolveOwnerEodSignupTarget,
    runOwnerEndOfDaySignupSummary,
} from '../../../src/lib/acquisition/ownerEndOfDaySignupSummary.mjs';

export const config = { maxDuration: 300 };

function admin() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return null;
    return createClient(url, key, { auth: { persistSession: false } });
}

function chicagoNow() {
    const parts = Object.fromEntries(
        new Intl.DateTimeFormat('en-US', {
            timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false,
        }).formatToParts(new Date()).map((p) => [p.type, p.value]),
    );
    return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) % 24 };
}

function previousDay(isoDate) {
    const d = new Date(`${isoDate}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10);
}

async function handler(req, res) {
    try {
        if (!validateCronAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
    } catch {
        return res.status(500).json({ error: 'Cron authentication is not configured' });
    }

    const sb = admin();
    if (!sb) return res.status(500).json({ error: 'Supabase service role not configured' });

    const now = chicagoNow();
    const manualDay = typeof req.query?.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.day) ? req.query.day : null;
    const force = req.query?.force === '1';
    const dry = req.query?.dry === '1';

    // Scheduled 3x/day Owner Lead Digest (8:00 AM, 12:00 PM Noon, 5:00 PM CT):
    // fires at exact :00 on this existing cron schedule (deduped durably per slotKey).
    if (!manualDay && !dry && (now.hour === 8 || now.hour === 12 || now.hour === 17)) {
        try {
            const { maybeTriggerScheduledOwnerDigestFromEvents } = await import(
                '../../../src/lib/growth/growthEventLifecycle.server.mjs'
            );
            await maybeTriggerScheduledOwnerDigestFromEvents(sb);
        } catch (err) {
            console.warn('[daily-digest] scheduled owner lead digest:', err?.message || err);
        }
    }

    // End-of-day owner signup summary (owner policy, 2026-12-28): runs once at
    // 11:00 PM Central (with midnight catch-up) on this existing cron schedule,
    // completely isolated from the 7 AM daily operations digest.
    let eodSignupSummary = null;
    if (!manualDay && !dry) {
        const eodTarget = resolveOwnerEodSignupTarget({ date: now.date, hour: now.hour });
        if (eodTarget.run) {
            eodSignupSummary = await runOwnerEndOfDaySignupSummary(sb, { day: eodTarget.day })
                .catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 200) }));
            if (!eodSignupSummary?.ok && !eodSignupSummary?.skipped) {
                console.warn('[daily-digest] owner EOD signup summary:', eodSignupSummary?.error || 'unknown error');
            }
        }
    }

    const eodFailed = Boolean(eodSignupSummary && eodSignupSummary.ok === false);
    const eodError = eodFailed ? (eodSignupSummary.error || 'eod_summary_failed') : null;

    const skipReason = shouldSkipDailyDigest({ hour: now.hour, manualDay });
    if (skipReason) {
        if (eodFailed) {
            res.cronFailureReason = 'owner_eod_signup_summary_failed';
            return res.status(500).json({
                ok: false,
                skipped: true,
                reason: skipReason,
                eodError,
                eod_signup_summary: eodSignupSummary,
            });
        }
        return res.status(200).json({ ok: true, skipped: true, reason: skipReason, ...(eodSignupSummary ? { eod_signup_summary: eodSignupSummary } : {}) });
    }
    const day = manualDay || previousDay(now.date);

    if (dry) {
        // a preview never files alerts
        const out = await assembleDigest(sb, day, { dispatch: false });
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).send(out.html);
    }

    const { data: claimed, error: claimErr } = await sb.rpc('fn_sp_digest_claim', { p_day: day, p_force: force });
    if (claimErr) return res.status(500).json({ ok: false, error: `claim: ${claimErr.message}` });
    if (!claimed) {
        if (eodFailed) {
            res.cronFailureReason = 'owner_eod_signup_summary_failed';
            return res.status(500).json({
                ok: false,
                skipped: true,
                reason: 'already sent or in progress',
                day,
                eodError,
                eod_signup_summary: eodSignupSummary,
            });
        }
        return res.status(200).json({ ok: true, skipped: true, reason: 'already sent or in progress', day, ...(eodSignupSummary ? { eod_signup_summary: eodSignupSummary } : {}) });
    }

    // Club Commander's weekly owner emails ride this one claimed run (Monday,
    // with Tuesday as a catch-up). Commander skips a week it already sent, and
    // nothing here can fail the digest.
    let commanderWeekly = null;
    if (!manualDay && isWeeklyReportDay(now.date)) {
        commanderWeekly = await triggerCommanderWeeklyReport().catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 200) }));
        if (!commanderWeekly.ok) console.warn('[daily-digest] commander weekly owner report:', commanderWeekly.error || commanderWeekly.status);
    }

    // Club Commander removes expired export files from its private Storage
    // bucket once a day on this claimed run. Exports expire after 7 days, and
    // Commander also clears a room's expired files when that room exports.
    let commanderExportPurge = null;
    if (!manualDay) {
        commanderExportPurge = await triggerCommanderExportPurge().catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 200) }));
        if (!commanderExportPurge.ok) console.warn('[daily-digest] commander export purge:', commanderExportPurge.error || commanderExportPurge.status);
    }

    // Same delivery as the Pep Nation Lab digest: one email per admin through
    // Resend with a personal greeting, plus an in-app bell notification.
    const admins = await adminRecipients(sb);
    const recipients = admins.map((a) => a.email);
    try {
        let firstId = null;
        const errors = [];
        let out = null;
        // The reads are heavy and identical for every admin: load them once,
        // then only the greeting differs per recipient.
        const loaded = admins.length ? await loadDigestData(sb, day) : null;
        for (const a of admins) {
            out = renderDigest(day, loaded, { recipientName: a.name });
            const sent = await sendEmail({
                to: [a.email], subject: out.subject, html: out.html, text: out.text,
                idempotencyKey: force ? undefined : `sp-daily-digest-${day}-${a.id || a.email}`,
            });
            if (sent.ok) firstId = firstId || sent.id;
            else errors.push(sent.error);
            if (a.id) {
                await notify(sb, {
                    userId: a.id, type: 'system', withPush: false, url: '/admin',
                    title: `Daily Digest: ${out.subject.replace(/^\[[^\]]*\]\s*/, '').replace(/^Smarter\.Poker Daily Digest - /, '')}`,
                    body: `${(out.digest.attention || []).length} items need attention. The full digest is in your email.`,
                }).catch(() => null);
            }
        }
        if (!out) out = await assembleDigest(sb, day);
        const ok = admins.length > 0 && errors.length < admins.length;
        const error = admins.length ? (errors.length ? errors.join('; ').slice(0, 1000) : null) : 'No admin account has an email address';
        await sb.rpc('fn_sp_digest_finish', {
            p_day: day,
            p_status: ok ? 'sent' : 'failed',
            p_resend_id: firstId,
            p_recipients: recipients,
            p_subject: out.subject,
            p_ai_summary: null,
            p_digest: out.digest,
            p_error: ok ? (errors.length ? error : null) : error,
        });
        if (!ok) return res.status(502).json({ ok: false, day, error, ...(eodError ? { eodError } : {}) });
        return res.status(200).json({
            ok: true,
            day,
            resend_id: firstId,
            subject: out.subject,
            recipients: recipients.length,
            attention: (out.digest.attention || []).length,
            commander_weekly: commanderWeekly,
            commander_export_purge: commanderExportPurge,
            ...(eodSignupSummary ? { eod_signup_summary: eodSignupSummary } : {}),
            ...(eodError ? { eodError } : {}),
        });
    } catch (err) {
        const msg = String(err?.message || err).slice(0, 1000);
        await sb.rpc('fn_sp_digest_finish', {
            p_day: day, p_status: 'failed', p_resend_id: null, p_recipients: recipients,
            p_subject: null, p_ai_summary: null, p_digest: null, p_error: msg,
        });
        console.error('[daily-digest] failed', msg);
        return res.status(500).json({ ok: false, day, error: msg });
    }
}

export default withCronHealth('daily-digest', handler);
