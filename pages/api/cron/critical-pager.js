/**
 * /api/cron/critical-pager - instant pages for money-critical conditions
 * ═══════════════════════════════════════════════════════════════════════════
 * Every 5 minutes. public.fn_sp_critical_scan() finds conditions that should
 * not wait for the morning digest (ledger invariant broken, unexplained chip
 * supply, a tournament stuck RUNNING, a failed Stripe webhook or payment
 * dispute, Diamond Spins funded below 2,500, the digest itself not delivered),
 * records each once in public.sp_critical_pages, hands it to the alert-fixing
 * chat, and returns pending delivery bookkeeping. Tournament failures remain
 * in that durable chat route and never duplicate delivery to email or SMS.
 * Other critical page types retain their existing delivery policy.
 *
 * Before the scan it checks that Hetzner's every-minute jobs are still running
 * (src/lib/ops/hetznerSilence.mjs). This route runs on Vercel, so it can still
 * page when all of Hetzner is down. After the pages it reads which Hetzner jobs
 * are failing and which database calls are near their limit
 * (src/lib/ops/scheduledJobWatch.mjs).
 *
 * It also asks Twilio whether texts work at all (src/lib/ops/textChannel.mjs).
 * While they do not, no page is texted: each refused text used up one of the
 * five attempts its email shares, so a closed text account could lose an email.
 * ═══════════════════════════════════════════════════════════════════════════
 */
import { createClient } from '@supabase/supabase-js';
import { validateCronAuth } from '../../../src/utils/cron-auth';
import { withCronHealth } from '../../../src/lib/cronHealth';
import { adminRecipients, ownerPhone, sendEmail, sendSms, smsNumberSuppressed } from '../../../src/lib/dailyDigest/delivery.mjs';
import { esc } from '../../../src/lib/dailyDigest/render.mjs';
import { watchHetznerSilence } from '../../../src/lib/ops/hetznerSilence.mjs';
import { watchTextChannel, TEXT_CHANNEL_RULE } from '../../../src/lib/ops/textChannel.mjs';
import { watchScheduledJobs } from '../../../src/lib/ops/scheduledJobWatch.mjs';
import { watchCommanderSaves } from '../../../src/lib/ops/commanderSaveWatch.mjs';
import { watchMagazine } from '../../../src/lib/magazine/magazineWatchdog.mjs';
import { runTriviaFailover } from '../../../src/lib/ops/triviaFailoverDriver.mjs';
import { dispatchBackupPage } from '../../../src/lib/ops/backupPageChannel.mjs';
import { notifyTriviaChallengeAccepted } from '../../../src/lib/trivia/challengeNotifications.mjs';

export const config = { maxDuration: 60 };

function admin() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return null;
    return createClient(url, key, { auth: { persistSession: false } });
}

function pageEmail(p, { textsDown = false, ownerPhoneRefused = false } = {}) {
    const when = new Date(p.detected_at).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    const subject = `[Critical] Smarter.Poker: ${p.title}`.slice(0, 200);
    const detail = JSON.stringify(p.detail || {}, null, 2);
    const note = textsDown && p.rule !== TEXT_CHANNEL_RULE
        ? 'Texts are not working, so this page came by email only.'
        : ownerPhoneRefused
            ? 'The configured owner alert phone number was permanently refused by the carrier (e.g. Twilio 30005); update DIGEST_ALERT_PHONE / MY_PHONE_NUMBER in Vercel so critical texts can reach you.'
            : '';
    const html = `<!doctype html><html><body style="margin:0;background:#05070a;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;">`
        + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px;">`
        + `<table role="presentation" width="100%" style="max-width:600px;background:#0b0f14;border:1px solid #ef4444;border-radius:12px;"><tr><td style="padding:24px;">`
        + `<div style="color:#4fc1b3;font-weight:800;letter-spacing:3px;font-size:16px;">SMARTER.POKER</div>`
        + `<div style="color:#ef4444;font-weight:800;font-size:13px;letter-spacing:1.2px;margin-top:16px;">CRITICAL PAGE</div>`
        + `<div style="color:#ffffff;font-size:20px;font-weight:700;margin-top:6px;">${esc(p.title)}</div>`
        + `<div style="color:#8a97a8;font-size:12px;margin-top:6px;">Detected ${esc(when)} Central. Already sent to the alert-fixing fleet; it will show in tomorrow's digest with its status.</div>`
        + (note ? `<div style="color:#ef4444;font-size:12px;margin-top:6px;">${esc(note)}</div>` : '')
        + `<pre style="margin-top:16px;background:#121821;color:#e7edf3;padding:12px;border-radius:8px;font-size:12px;white-space:pre-wrap;">${esc(detail)}</pre>`
        + `</td></tr></table></td></tr></table></body></html>`;
    const text = `CRITICAL PAGE\n${p.title}\nDetected ${when} Central.\n${note ? `${note}\n` : ''}\n${detail}`;
    return { subject, html, text };
}

async function handler(req, res) {
    try {
        if (!validateCronAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
    } catch {
        return res.status(500).json({ error: 'Cron authentication is not configured' });
    }
    const sb = admin();
    if (!sb) return res.status(500).json({ error: 'Supabase service role not configured' });

    // A failed silence check never holds back the other pages; it is reported
    // below as a failed run, which withCronHealth alerts on.
    let hetzner;
    try { hetzner = await watchHetznerSilence(sb); } catch (err) { hetzner = { error: err?.message || String(err) }; }

    // The magazine's missed-update alert (2026-12-22). It writes its page rows
    // before the scan below, so a missed refresh or release goes out this tick.
    let magazine;
    try { magazine = await watchMagazine(sb); } catch (err) { magazine = { error: err?.message || String(err) }; }

    // Unknown (an error) still tries the text: only a clear no skips it.
    let texts;
    try { texts = await watchTextChannel(sb); } catch (err) { texts = { error: err?.message || String(err) }; }

    // Surface when the configured owner alert number is on the carrier refusal list
    // (e.g. repeated Twilio 30005), without suppressing the owner page itself.
    let ownerPhoneRefused = false;
    try {
        const to = ownerPhone();
        if (to) ownerPhoneRefused = await smsNumberSuppressed(to, { sb });
    } catch {
        ownerPhoneRefused = false;
    }

    const { data, error } = await sb.rpc('fn_sp_critical_scan');
    if (error) return res.status(500).json({ ok: false, error: `scan: ${error.message}` });

    const results = [];
    for (const p of data?.pending || []) {
        // fn_sp_critical_scan commits the operational alert before returning it.
        // Keep delivery receipts honest: routing here does not mean SMS/email sent.
        if (p.rule === 'stuck_tournament' || p.detail?.tournament_id) {
            results.push({ id: p.id, rule: p.rule, destination: 'codex', emailed: false, texted: false, errors: [] });
            continue;
        }
        let emailed = false;
        let texted = false;
        const errors = [];
        if (p.need_email) {
            const msg = pageEmail(p, { textsDown: texts.working === false, ownerPhoneRefused });
            const r = await sendEmail({ to: (await adminRecipients(sb)).map((a) => a.email), ...msg, idempotencyKey: `sp-critical-page-${p.id}` });
            emailed = r.ok;
            if (!r.ok) errors.push(r.error);
        }
        const shouldTrySms = p.need_sms && p.rule !== TEXT_CHANNEL_RULE && texts.working !== false;
        if (shouldTrySms) {
            const r = await sendSms(`Smarter.Poker CRITICAL: ${p.title}`);
            texted = r.ok;
            if (!r.ok) errors.push(r.error);
        }
        // Best-effort Twilio-independent backup channels (Admin Web Push + JSON Webhook).
        // Isolated from `errors` and `fn_sp_critical_mark` so a missing env var or
        // backup failure never consumes one of the 5 attempts or prevents Email delivery.
        // Only fan out when a primary channel (email or eligible SMS) is actually due on
        // this tick: email-only `texts_down` rows and already-emailed rows waiting on SMS
        // recovery keep `sms_at IS NULL` in `fn_sp_critical_scan()`, so checking raw
        // `p.need_sms` re-pushed Web Push every 5 minutes for 24 hours.
        let backup = null;
        if (p.need_email || shouldTrySms) {
            try {
                backup = await dispatchBackupPage(sb, p);
            } catch {
                backup = { delivered: false };
            }
            await sb.rpc('fn_sp_critical_mark', { p_id: p.id, p_emailed: emailed, p_sms: texted, p_error: errors.length ? errors.join(' | ') : null });
        }
        results.push({ id: p.id, rule: p.rule, emailed, texted, backup, errors });
    }
    // Failover for the 1-minute Hetzner Trivia tournament & horse driver.
    // Runs AFTER owner critical pages are sent and is bounded + fail-open so a
    // Trivia RPC error is reported in `triviaFailover` without blocking alerts.
    let triviaFailover;
    try {
        triviaFailover = await runTriviaFailover(sb, {
            hetznerSilent: hetzner?.silent === true,
            notifyAccepted: notifyTriviaChallengeAccepted,
        });
    } catch (err) {
        triviaFailover = {
            triggered: false,
            staleSeconds: null,
            ok: false,
            error: String(err?.message || err).slice(0, 200),
        };
    }

    let jobs;
    try { jobs = await watchScheduledJobs(sb); } catch (err) { jobs = { error: err?.message || String(err) }; }

    let commanderSaves;
    try { commanderSaves = await watchCommanderSaves(sb); } catch (err) { commanderSaves = { error: err?.message || String(err) }; }

    // A page that did not go out is a failed run: on 2026-12-18 a drill found
    // the text account had been closed for twelve days and nothing had said so.
    const ok = !hetzner.error && !texts.error && !jobs.error && !commanderSaves.error && !magazine.error && results.every((r) => r.errors.length === 0);
    return res.status(ok ? 200 : 500).json({ ok, new: data?.new ?? 0, sent: results, hetzner, texts, ownerPhoneRefused, jobs, commanderSaves, magazine, triviaFailover });
}

export default withCronHealth('critical-pager', handler);
