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
 * The owner is paged by email and in Smarter.Poker Messenger, never by text
 * (Dan, 2026-12-24; src/lib/ops/ownerMessenger.mjs). sp_critical_pages.sms_at
 * and need_sms keep their names and now mean the Messenger message.
 *
 * It also asks Twilio whether texts work at all (src/lib/ops/textChannel.mjs),
 * because players still get texts from that account.
 * ═══════════════════════════════════════════════════════════════════════════
 */
import { createClient } from '@supabase/supabase-js';
import { validateCronAuth } from '../../../src/utils/cron-auth';
import { withCronHealth } from '../../../src/lib/cronHealth';
import { adminRecipients, sendEmail } from '../../../src/lib/dailyDigest/delivery.mjs';
import { esc } from '../../../src/lib/dailyDigest/render.mjs';
import { watchHetznerSilence } from '../../../src/lib/ops/hetznerSilence.mjs';
import { messageOwner } from '../../../src/lib/ops/ownerMessenger.mjs';
import { watchTextChannel } from '../../../src/lib/ops/textChannel.mjs';
import { keepListings } from '../../../src/lib/poker-near-me/listingsBackup.mjs';
import { correctRoomFacts, watchPokerNearMe, watchRoomFacts } from '../../../src/lib/ops/pokerNearMeWatch.mjs';
import { watchScheduledJobs } from '../../../src/lib/ops/scheduledJobWatch.mjs';
import { watchCommanderSaves } from '../../../src/lib/ops/commanderSaveWatch.mjs';
import commanderEvaluateGameAlerts from '../internal/commander-evaluate-game-alerts';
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

function pageEmail(p) {
    const when = new Date(p.detected_at).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    const subject = `[Critical] Smarter.Poker: ${p.title}`.slice(0, 200);
    const detail = JSON.stringify(p.detail || {}, null, 2);
    const html = `<!doctype html><html><body style="margin:0;background:#05070a;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;">`
        + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px;">`
        + `<table role="presentation" width="100%" style="max-width:600px;background:#0b0f14;border:1px solid #ef4444;border-radius:12px;"><tr><td style="padding:24px;">`
        + `<div style="color:#62b6e4;font-weight:800;letter-spacing:3px;font-size:16px;">SMARTER.POKER</div>`
        + `<div style="color:#ef4444;font-weight:800;font-size:13px;letter-spacing:1.2px;margin-top:16px;">CRITICAL PAGE</div>`
        + `<div style="color:#ffffff;font-size:20px;font-weight:700;margin-top:6px;">${esc(p.title)}</div>`
        + `<div style="color:#8a97a8;font-size:12px;margin-top:6px;">Detected ${esc(when)} Central. Already sent to the alert-fixing fleet; it will show in tomorrow's digest with its status.</div>`
        + `<pre style="margin-top:16px;background:#121821;color:#e7edf3;padding:12px;border-radius:8px;font-size:12px;white-space:pre-wrap;">${esc(detail)}</pre>`
        + `</td></tr></table></td></tr></table></body></html>`;
    const text = `CRITICAL PAGE\n${p.title}\nDetected ${when} Central.\n\n${detail}`;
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

    // Opens or closes the alert about texts to players. It decides nothing here.
    let texts;
    try { texts = await watchTextChannel(sb); } catch (err) { texts = { error: err?.message || String(err) }; }

    const { data, error } = await sb.rpc('fn_sp_critical_scan');
    if (error) return res.status(500).json({ ok: false, error: `scan: ${error.message}` });

    const results = [];
    for (const p of data?.pending || []) {
        // fn_sp_critical_scan commits the operational alert before returning it.
        // Keep delivery receipts honest: routing here does not mean a message or email was sent.
        if (p.rule === 'stuck_tournament' || p.detail?.tournament_id) {
            results.push({ id: p.id, rule: p.rule, destination: 'codex', emailed: false, messaged: false, errors: [] });
            continue;
        }
        // Owner policy (2026-12-28): magazine refresh/writer alerts are non-money,
        // non-outage notices and belong in the single Daily Digest email rather than
        // standalone critical-pager emails. Mark delivered so they do not retry.
        if (typeof p.rule === 'string' && p.rule.startsWith('magazine_')) {
            if (p.need_email || p.need_sms) {
                await sb.rpc('fn_sp_critical_mark', { p_id: p.id, p_emailed: true, p_sms: true, p_error: null });
            }
            results.push({ id: p.id, rule: p.rule, destination: 'daily_digest', emailed: false, messaged: false, errors: [] });
            continue;
        }
        let emailed = false;
        let messaged = false;
        const errors = [];
        if (p.need_email) {
            const msg = pageEmail(p);
            const r = await sendEmail({ to: (await adminRecipients(sb)).map((a) => a.email), ...msg, idempotencyKey: `sp-critical-page-${p.id}` });
            emailed = r.ok;
            if (!r.ok) errors.push(r.error);
        }
        if (p.need_sms) {
            const r = await messageOwner(sb, p);
            messaged = r.ok;
            if (!r.ok) errors.push(r.error);
        }
        // Best-effort backup channels (Admin Web Push + JSON Webhook).
        // Isolated from `errors` and `fn_sp_critical_mark` so a missing env var or
        // backup failure never consumes one of the 5 attempts or prevents Email delivery.
        // Only fan out when email or the message is due on this tick, so a page
        // that is fully delivered never pushes again.
        let backup = null;
        if (p.need_email || p.need_sms) {
            try {
                backup = await dispatchBackupPage(sb, p);
            } catch {
                backup = { delivered: false };
            }
            await sb.rpc('fn_sp_critical_mark', { p_id: p.id, p_emailed: emailed, p_sms: messaged, p_error: errors.length ? errors.join(' | ') : null });
        }
        results.push({ id: p.id, rule: p.rule, emailed, messaged, backup, errors });
    }
    // Failover for the 1-minute Hetzner Trivia tournament & horse driver.
    // Runs AFTER owner critical pages are sent and is bounded + fail-open so a
    // Trivia RPC error is reported in `triviaFailover` without blocking alerts.
    let triviaFailover;
    try {
        triviaFailover = await runTriviaFailover(sb, {
            hetznerSilent: hetzner?.silent === true,
            notifyAccepted: notifyTriviaChallengeAccepted,
            report: true,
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

    // Every quarter hour: does Poker Near Me still answer with rooms, tables and tournaments?
    let pokerNearMe;
    try { pokerNearMe = await watchPokerNearMe(sb); } catch (err) { pokerNearMe = { error: err?.message || String(err) }; }
    try { const facts = await watchRoomFacts(sb); if (!facts.skipped) pokerNearMe = { ...pokerNearMe, facts }; } catch (err) { pokerNearMe = { ...pokerNearMe, facts: { error: err?.message || String(err) } }; }

    try { const corrected = await correctRoomFacts(sb); if (!corrected.skipped) pokerNearMe = { ...pokerNearMe, corrected }; } catch (err) { pokerNearMe = { ...pokerNearMe, corrected: { error: err?.message || String(err) } }; }

    try { const listings = await keepListings(sb); if (!listings.skipped) pokerNearMe = { ...pokerNearMe, listings }; } catch (err) { pokerNearMe = { ...pokerNearMe, listings: { error: err?.message || String(err) } }; }

    let commanderSaves;
    try { commanderSaves = await watchCommanderSaves(sb); } catch (err) { commanderSaves = { error: err?.message || String(err) }; }

    let commanderGameAlerts = { ok: false, skipped: true };
    try {
        let captureStatus = 200;
        let captureBody = null;
        const syntheticReq = {
            method: 'GET',
            headers: { authorization: req.headers?.authorization || '' },
            query: {},
            body: {},
            socket: { remoteAddress: '127.0.0.1' },
        };
        const syntheticRes = {
            setHeader() {},
            status(code) { captureStatus = code; return this; },
            json(payload) { captureBody = payload; return this; },
            end() { return this; },
        };
        await commanderEvaluateGameAlerts(syntheticReq, syntheticRes);
        commanderGameAlerts = { ok: captureStatus >= 200 && captureStatus < 300, status: captureStatus, ...(captureBody && typeof captureBody === 'object' ? { evaluated: captureBody.evaluated, notified: captureBody.notified } : {}) };
    } catch (err) {
        commanderGameAlerts = { ok: false, error: String(err?.message || err).slice(0, 200) };
    }

    // A page that did not go out is a failed run: on 2026-12-18 a drill found
    // the text account had been closed for twelve days and nothing had said so.
    const ok = !hetzner.error && !texts.error && !jobs.error && !commanderSaves.error && !magazine.error && !pokerNearMe.error && results.every((r) => r.errors.length === 0);
    return res.status(ok ? 200 : 500).json({ ok, new: data?.new ?? 0, sent: results, hetzner, texts, jobs, pokerNearMe, commanderSaves, commanderGameAlerts, magazine, triviaFailover });
}

export default withCronHealth('critical-pager', handler);
