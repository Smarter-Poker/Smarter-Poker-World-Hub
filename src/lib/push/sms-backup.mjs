/**
 * sms-backup.mjs -- SERVER ONLY. The SMS delivery channel for important
 * notices no device displayed (2026-12-11).
 *
 * Runs inside the existing push dispatcher (pages/api/cron/push-dispatch.js),
 * once per pass, before that pass's sends. It is a delivery channel, not a
 * repair job: the decision that a notice needs a text is made once, from the
 * notice's own push outcome and device receipts, and recorded once.
 *
 * Order for every candidate (fn_notice_sms_backup_candidates, Club Arena
 * migration 20261211142733):
 *   1. consent and courtesy, decided here: sms_enabled not off, mute_all off,
 *      the person's own per-type choice for this event on, outside quiet hours;
 *   2. fn_claim_notice_sms_backup records the ONE decision for this notice
 *      (UNIQUE push_outbox_id). It declines with the reason from step 1, or a
 *      notice displayed/read since step 0, or the daily cap. Only a 'sending'
 *      claim is texted;
 *   3. sendSms (the platform's Twilio sender; carrier-refused numbers refused);
 *   4. fn_finish_notice_sms_backup records sent / failed / unconfirmed.
 * A crash between 2 and 4 leaves the row 'sending': it is never texted again.
 * Twilio has no idempotency key, so at most one text beats at least one.
 *
 * CONTRACT: never throws. Returns a summary for the dispatcher's stats.
 */
import { sendSms as platformSendSms } from '../dailyDigest/delivery.mjs';
import { eventToTypeKey, pushTypeAllowed, isWithinQuietHours } from './push-prefs.js';
import {
    RULES, WAIT_MINUTES, MAX_AGE_MINUTES, DAILY_CAP, CANDIDATE_LIMIT, DEFAULT_QUIET_HOURS, smsBackupBody,
} from '../../config/smsBackupNotices.mjs';

const E164 = /^\+[1-9][0-9]{7,14}$/;

/** A stored phone as E.164, or null. Same rule as the other notice senders. */
export function dialable(raw) {
    const s = String(raw || '').trim();
    const digits = s.replace(/\D/g, '');
    if (!digits || digits.startsWith('0')) return null;
    let out = null;
    if (s.startsWith('+')) out = `+${digits}`;
    else if (digits.length === 10) out = `+1${digits}`;
    else if (digits.length === 11 && digits.startsWith('1')) out = `+${digits}`;
    return out && E164.test(out) ? out : null;
}

/**
 * Pure consent decision. `prefs` is the notification_preferences row (or null).
 * @returns {string|null} a decline reason, or null when a text may go.
 */
export function smsDeclineReason(prefs, event, now = new Date()) {
    if (prefs?.mute_all === true) return 'mute_all';
    if (prefs?.sms_enabled === false) return 'sms_disabled';
    if (prefs && !pushTypeAllowed(prefs.push_type_prefs, eventToTypeKey(event))) return 'type_disabled';
    const own = prefs && prefs.quiet_hours_start != null && prefs.quiet_hours_end != null && prefs.quiet_hours_tz;
    if (isWithinQuietHours(own ? prefs : DEFAULT_QUIET_HOURS, now)) return 'quiet_hours';
    return null;
}

const timedOut = (error) => /timeout|timed out|aborted/i.test(String(error || ''));

export async function dispatchNoticeSmsBackups(supabase, {
    sendSms = platformSendSms, now = () => new Date(), deadline = Date.now() + 20_000, log = () => {},
} = {}) {
    const summary = { candidates: 0, sent: 0, failed: 0, unconfirmed: 0, declined: 0, skipped: 0, errors: [] };
    try {
        if (!supabase || typeof sendSms !== 'function') {
            summary.errors.push('not_configured');
            return summary;
        }
        const { data: rows, error } = await supabase.rpc('fn_notice_sms_backup_candidates', {
            p_rules: RULES, p_wait_minutes: WAIT_MINUTES, p_max_age_minutes: MAX_AGE_MINUTES, p_limit: CANDIDATE_LIMIT,
        });
        if (error) { summary.errors.push(`candidates: ${String(error.message || error).slice(0, 200)}`); return summary; }
        const list = Array.isArray(rows) ? rows : [];
        summary.candidates = list.length;
        if (!list.length) return summary;

        // Strict read: a failed preference lookup texts nobody this pass.
        const ids = [...new Set(list.map((r) => r.recipient_user_id).filter(Boolean))];
        const { data: prefRows, error: prefError } = await supabase
            .from('notification_preferences')
            .select('user_id, mute_all, sms_enabled, push_type_prefs, quiet_hours_start, quiet_hours_end, quiet_hours_tz')
            // in-list: bounded by CANDIDATE_LIMIT (50) recipients per pass
            .in('user_id', ids);
        if (prefError || !Array.isArray(prefRows)) {
            summary.errors.push('preferences_unavailable');
            summary.skipped = list.length;
            return summary;
        }
        const prefs = new Map(prefRows.map((p) => [p.user_id, p]));
        const textedPhones = new Set();

        for (const row of list) {
            if (Date.now() >= deadline) { summary.skipped += 1; continue; }
            const to = dialable(row.phone);
            let reason = smsDeclineReason(prefs.get(row.recipient_user_id) || null, row.event, now());
            if (!reason && !to) reason = 'undialable';
            // Two accounts can share a phone; never text one line twice in a pass.
            if (!reason && textedPhones.has(to)) reason = 'duplicate_phone';

            const { data: claim, error: claimError } = await supabase.rpc('fn_claim_notice_sms_backup', {
                p_push_outbox_id: row.push_outbox_id, p_daily_cap: DAILY_CAP, p_decline_reason: reason,
            });
            if (claimError || !claim || claim.ok !== true) {
                if (claimError) summary.errors.push(`claim: ${String(claimError.message || claimError).slice(0, 200)}`);
                summary.skipped += 1;
                continue;
            }
            if (claim.result !== 'sending' || typeof claim.backup_id !== 'string') { summary.declined += 1; continue; }

            textedPhones.add(to);
            let res;
            try {
                res = await sendSms(smsBackupBody(row), { to, sb: supabase });
            } catch (e) {
                res = { ok: false, error: `threw: ${e?.message || e}` };
            }
            const status = res?.ok ? 'sent' : (timedOut(res?.error) ? 'unconfirmed' : 'failed');
            summary[status] += 1;
            const { data: finished, error: finishError } = await supabase.rpc('fn_finish_notice_sms_backup', {
                p_backup_id: claim.backup_id,
                p_status: status,
                p_reason: res?.ok ? null : String(res?.suppressed ? 'suppressed' : (res?.error || 'unknown')).slice(0, 300),
                p_provider_message_id: res?.ok ? (res?.id || null) : null,
            });
            if (finishError || finished !== true) summary.errors.push(`finish ${claim.backup_id}: unconfirmed`);
        }
        log(`[sms-backup] candidates ${summary.candidates}: sent ${summary.sent}, failed ${summary.failed}, unconfirmed ${summary.unconfirmed}, declined ${summary.declined}, skipped ${summary.skipped}`);
        return summary;
    } catch (e) {
        summary.errors.push(`threw: ${String(e?.message || e).slice(0, 200)}`);
        return summary;
    }
}

export default { dispatchNoticeSmsBackups, smsDeclineReason, dialable };
