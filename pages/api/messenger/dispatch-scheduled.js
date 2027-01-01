/**
 * POST/GET /api/messenger/dispatch-scheduled
 *
 * Sends messenger_scheduled rows that have come due.
 *
 * WHY THIS EXISTS: scheduleMessage() has been writing rows with status
 * 'pending' since it shipped, the UI lists them and can cancel them - and
 * nothing anywhere ever delivered one. Not pages/api/cron (28 handlers), not
 * vercel.json crons, not the Open Claw dispatcher, not pg_cron, not any
 * Postgres function. The table was write-only, so a user who scheduled a
 * message got a confirmation and then silence.
 *
 * The work itself is in fn_messenger_dispatch_scheduled, which claims rows
 * FOR UPDATE SKIP LOCKED so overlapping runs cannot double-send, and marks a
 * row 'failed' rather than retrying forever when its sender has left the
 * conversation.
 *
 * WHY NOT IN pages/api/cron/: CLAUDE.md section 11.3 blocks net-new files in
 * that directory at CI, and forbids pg_cron for application logic. The
 * sanctioned shape is a CRON_SECRET bearer on a normal route driven by Open
 * Claw - the same pattern /api/news/digest and /api/club-arena/union-invoice
 * use. The second 10-minute club owner welcome follow-up was retired on
 * 2026-12-19 per owner instruction.
 *
 * After the scheduled messages it offers the $1 VIP month to whoever joined KINGS
 * CLUB 20 minutes ago (Dan, 2026-12-31; src/lib/promoCampaigns/vipSignupNudge.mjs).
 * It rides here because this is the job that runs every minute. A failure there is
 * reported and never turns the scheduled messages red.
 *
 * First it tells a Facebook signup what to verify before the free 25 chips
 * (src/lib/promoCampaigns/verifyForChips.mjs), and every fifth minute it emails
 * whoever still needs only the phone step (src/lib/promoCampaigns/chipsWaitingEmail.mjs).
 */
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { authorizedAlert } from '../../../src/lib/operationalAlerts.mjs';
import { sendBulkEmail, sendSms } from '../../../src/lib/dailyDigest/delivery.mjs';
import { notify } from '../../../src/lib/notify';
import { createPromoLimit } from '../../../src/lib/promoCampaigns/promoLimit.mjs';
import { runVipSignupNudges, runVipSignupFollowupNudges, runVipSignupSweep } from '../../../src/lib/promoCampaigns/vipSignupNudge.mjs';
import { runChipsWaitingEmail } from '../../../src/lib/promoCampaigns/chipsWaitingEmail.mjs';
import { runVerifyForChips } from '../../../src/lib/promoCampaigns/verifyForChips.mjs';
import { resolveVipIntroOffer } from '../../../src/lib/store/vipIntroEligibility';

export const config = { maxDuration: 60 };

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY not configured');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

function isCronCall(req) {
    // [2026-12-10] Constant-time compare (authorizedAlert); an unset secret
    // refuses everyone. Was `===` on both headers.
    const secret = process.env.CRON_SECRET;
    if (!secret) return false;
    return authorizedAlert(req, secret) || authorizedAlert(req, secret, 'x-cron-secret');
}

async function tellWhoMustVerify(sb, req) {
    try {
        const gate = createPromoLimit(sb, { sendEmail: sendBulkEmail, sendSms, notify });
        const told = await runVerifyForChips(sb, { push: gate.push, notify, deadline: Date.now() + 10_000 });
        if (told.failed || gate.summary.errors.length) {
            reportApiError(new Error(`verify for chips: ${told.failed} failed; ${gate.summary.errors.join('; ') || 'see the log'}`), req);
        }
        return told;
    } catch (err) {
        console.error('[verify-for-chips]', err?.message || err);
        try { reportApiError(err, req); } catch (_e) { /* reporting must not stop the messages */ }
        return { error: 'not run' };
    }
}

async function emailWhoseChipsWait(sb, req) {
    try {
        const gate = createPromoLimit(sb, { sendEmail: sendBulkEmail, sendSms, notify });
        const tools = { sendEmail: gate.sendEmail, deadline: Date.now() + 12_000 };
        const first = await runChipsWaitingEmail(sb, tools);
        const again = await runChipsWaitingEmail(sb, { ...tools, again: true });
        const failed = (first?.failed || 0) + (again?.failed || 0);
        if (failed || gate.summary.errors.length) {
            reportApiError(new Error(`chips waiting email: ${failed} failed; ${gate.summary.errors.join('; ') || 'see the log'}`), req);
        }
        return { first, again };
    } catch (err) {
        console.error('[chips-waiting-email]', err?.message || err);
        try { reportApiError(err, req); } catch (_e) { /* reporting must not stop the messages */ }
        return { error: 'not run' };
    }
}

async function offerVipToNewMembers(sb, req) {
    try {
        const gate = createPromoLimit(sb, { sendEmail: sendBulkEmail, sendSms, notify });
        const tools = { push: gate.push, sendEmail: gate.sendEmail, notify, resolveOffer: resolveVipIntroOffer, deadline: Date.now() + 28_000 };
        const joined = await runVipSignupNudges(sb, tools);
        const followup = await runVipSignupFollowupNudges(sb, tools);
        const everyone = await runVipSignupSweep(sb, tools);
        const failed = joined.failed + (followup?.failed || 0) + (everyone?.failed || 0);
        if (failed || gate.summary.errors.length) {
            reportApiError(new Error(`vip signup nudge: ${failed} failed; ${gate.summary.errors.join('; ') || 'see the log'}`), req);
        }
        return { joined, followup, everyone };
    } catch (err) {
        console.error('[vip-signup-nudge]', err?.message || err);
        try { reportApiError(err, req); } catch (_e) { /* reporting must not stop the messages */ }
        return { error: 'not run' };
    }
}

export default async function handler(req, res) {
    try {
        if (!['GET', 'POST'].includes(req.method)) {
            res.setHeader('Allow', 'GET, POST');
            return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        if (!isCronCall(req)) {
            if (!applyRateLimit(req, res, LIMITS.write)) return;
            return res.status(401).json({ success: false, error: 'Unauthorized' });
        }

        const limit = Math.min(parseInt(req.query?.limit, 10) || 200, 1000);
        const { data, error } = await getSupabase()
            .rpc('fn_messenger_dispatch_scheduled', { p_limit: limit });

        if (error) {
            console.warn('[dispatch-scheduled] failed:', error.message);
            return res.status(500).json({ success: false, error: error.message });
        }
        const verifyForChips = await tellWhoMustVerify(getSupabase(), req);
        const chipsWaiting = await emailWhoseChipsWait(getSupabase(), req);
        const vipNudges = await offerVipToNewMembers(getSupabase(), req);
        return res.status(200).json({ success: true, ...(data || {}), verifyForChips, chipsWaiting, vipNudges });
    } catch (err) {
        try { reportApiError(err, req); } catch (_e) { console.warn('[dispatch-scheduled] error reporting failed'); }
        console.error('[dispatch-scheduled] error:', err.message);
        if (!res.headersSent) {
            return res.status(500).json({ success: false, error: 'Internal server error' });
        }
    }
}
