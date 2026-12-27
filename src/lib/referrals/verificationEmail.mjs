/**
 * Emails a referred player who still has to verify (Dan, 2026-12-23).
 *
 * The database picks who is told and writes the bell and push notice once
 * (fn_send_referral_verification_reminders). None of the first players waiting
 * had push alerts on, so the same notice is also emailed. One email per notice:
 * the notice is stamped after a send, and the provider key repeats nothing if
 * the stamp is lost. No texts: an unverified phone has not been proven theirs.
 */
import { shell, UNSUBSCRIBE_URL, WELCOME_BACK_FROM } from '../welcomeBack/run.mjs';

const WINDOW_MS = 72 * 3_600_000;
const SITE = 'https://smarter.poker';

export function verificationEmail({ username, step, path }) {
    const what = step === 'email' ? 'Email' : 'Phone Number';
    const subject = `Complete Your Verification By Verifying Your ${what}`;
    const name = /^Player[0-9a-f]{8,}$/i.test(username || '') ? 'there' : (username || 'there');
    const lead = `you are one step away. Verify your ${what.toLowerCase()} and the referral bonus is released to you and the friend who invited you.`;
    const url = SITE + path;
    const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return {
        subject,
        text: `Hi ${name},\n\n${lead[0].toUpperCase()}${lead.slice(1)}\n\nVerify now: ${url}\n\nSmarter.Poker\n\nManage or turn off these emails: ${UNSUBSCRIBE_URL}`,
        html: shell({ subject, heading: 'Complete Your Verification', lead: `Hi ${esc(name)}, ${lead}`, cta: `Verify My ${what}`, ctaUrl: url, foot: 'It takes less than a minute.' }),
    };
}

export async function emailReferralVerification(sb, { sendEmail, now = Date.now(), limit = 40, deadline = Infinity } = {}) {
    const read = async (query, what) => {
        const { data, error } = await query;
        if (error) throw new Error(`${what}: ${error.message}`);
        return data || [];
    };
    const notices = (await read(sb.from('notifications').select('id,user_id,data,metadata,action_url')
        .eq('type', 'bonus').eq('data->>source', 'referral_verification')
        .gte('created_at', new Date(now - WINDOW_MS).toISOString()).order('created_at').limit(500), 'notifications'))
        .filter((n) => !n.metadata?.email_sent_at && n.data?.turned_off !== true).slice(0, Math.min(limit, 100));
    const out = { emailed: 0, emailFailed: 0 };
    if (!notices.length) return out;
    const ids = notices.map((n) => n.user_id);
    // in-list: bounded to 100 ids by the slice above
    const people = new Map((await read(sb.from('profiles').select('id,username,email,phone_verified,email_verified').in('id', ids), 'profiles')).map((p) => [p.id, p]));
    // in-list: bounded to 100 ids by the slice above
    const prefs = new Map((await read(sb.from('notification_preferences').select('user_id,mute_all,email_enabled').in('user_id', ids), 'preferences')).map((p) => [p.user_id, p]));
    for (const notice of notices) {
        if (Date.now() > deadline) break;
        const person = people.get(notice.user_id);
        const pref = prefs.get(notice.user_id);
        const step = notice.data?.step;
        if (!person?.email || pref?.mute_all === true || pref?.email_enabled === false) continue;
        if (step === 'phone' ? person.phone_verified === true : person.email_verified === true) continue;
        const sent = await sendEmail({
            to: [person.email], from: WELCOME_BACK_FROM, headers: { 'List-Unsubscribe': `<${UNSUBSCRIBE_URL}>` },
            idempotencyKey: `referral-verification:${notice.id}`,
            ...verificationEmail({ username: person.username, step, path: notice.action_url || '/hub/verify-phone' }),
        });
        if (!sent?.ok) { out.emailFailed++; continue; }
        out.emailed++;
        const { error } = await sb.from('notifications')
            .update({ metadata: { ...(notice.metadata || {}), email_sent_at: new Date(now).toISOString() } }).eq('id', notice.id);
        if (error) throw new Error(`stamp: ${error.message}`);
    }
    return out;
}
