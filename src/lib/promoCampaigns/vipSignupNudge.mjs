/**
 * The $1 VIP offer, 20 minutes after a player joins KINGS CLUB (Dan, 2026-12-31):
 *
 *   "nudge every player who doesn't sign up for the $1 VIP to do it 20 minutes
 *    after they join the Kings Club. They should receive a message and a push
 *    notification, and if they aren't online an email."
 *
 * One Messenger message from the club owner, one bell notice that also rings the
 * phone, and an email when the player is not online. Once ever for each player.
 *
 * Who: a real person with an active player seat in the club, never staff, who has
 * never subscribed by card and whom Card checkout would sell the $1 month to
 * (now, or once their email is verified). Never decided from is_vip: a member on
 * the free week still has the offer (CLAUDE.md 10.46).
 *
 * It rides /api/messenger/dispatch-scheduled, which runs every minute, because an
 * hourly job cannot keep a 20 minute promise. A joiner stays due for two hours, so
 * a short outage is caught up and a release never reaches back to older members.
 *
 * Every send goes through promoLimit.mjs, which keeps the player's own choices and
 * the receipt in low_chip_notices. The receipt is claimed before anything is sent:
 * a crash is one missed message, never two.
 */
import { isRealHumanSignup } from '../acquisition/ownerNewUserAlert.mjs';
import { PRESENCE_WINDOW_MS } from '../presenceHeartbeat.mjs';
import { VIP_SIGNUP_PROMO, VIP_SIGNUP_PROMO_COPY } from '../store/vipSignupPromo.mjs';
import { KINGS_CLUB_ID, WELCOME_BACK_FROM } from '../welcomeBack/run.mjs';
import { POSTAL_ADDRESS } from '../email/postalAddress.mjs';

export const VIP_NUDGE_STAGE = 'vip_signup_20m';
export const VIP_NUDGE_AFTER_MS = 20 * 60_000;
export const VIP_NUDGE_UNTIL_MS = 2 * 3_600_000;
export const VIP_PAGE = '/hub/vip-membership';
const SITE = 'https://smarter.poker';
const SUPPORT_LINE = '708-886-3172';
const { priceUsd, chips, diamonds } = VIP_SIGNUP_PROMO;
const TERMS = VIP_SIGNUP_PROMO_COPY.renewalDisclosure;

export const vipNudgeKey = (userId) => `vip-signup-20m:${userId}`;
const screenName = (username) => (username && !/^Player[0-9a-f]{8,}$/i.test(username) ? String(username).slice(0, 28) : null);
const vipLink = (via) => `${VIP_PAGE}?src=vip-nudge-${via}`;

/** Every word of the nudge, for the message, the push and the email. Pure. */
export function vipNudgeCopy(username) {
    const name = screenName(username);
    const offer = `Join VIP For $${priceUsd} And Get ${chips} Chips, ${diamonds} Diamonds And One Month Of VIP.`;
    return {
        title: `$${priceUsd} VIP: ${chips} Chips + ${diamonds} Diamonds`,
        body: `${offer} ${VIP_SIGNUP_PROMO_COPY.renewalDisclosureShort}`,
        message: `${name ? `Hi ${name}! ` : ''}${offer}\n${SITE}${vipLink('message')}\n\n${TERMS}`,
        subject: `Get ${chips} Chips, ${diamonds} Diamonds And A Month Of VIP For $${priceUsd}`,
        lead: `Hi ${name || 'There'}, Welcome To KINGS CLUB. Your $${priceUsd} VIP Offer Is Ready.`,
        offer,
    };
}

const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The frame of the low chips notice (lowChipsEmail.mjs) with the VIP page's own art (smarterdesign/vip-collection.webp). The gate adds the player's own unsubscribe link. */
export function vipNudgeEmail(username, { site = SITE } = {}) {
    const copy = vipNudgeCopy(username);
    const url = `${site}${vipLink('email')}`;
    const art = `${site}/images/email/`;
    const F = 'font-family:Helvetica,Arial,sans-serif;';
    const pill = `color:#ffffff;${F}font-size:18px;line-height:58px;font-weight:bold;text-align:center;`;
    const help = `Questions? Text Our Customer Service Number At ${SUPPORT_LINE}.`;
    const prize = (big, small, file) => `<td align="center" width="33%" style="padding:14px 4px;"><img src="${art}${file}" width="150" alt="" border="0" style="display:block;width:100%;max-width:150px;height:auto;border:0;border-radius:10px;margin:0 auto 6px;"><div style="${F}font-size:32px;line-height:38px;font-weight:bold;color:#ffffff;">${big}</div><div style="${F}font-size:13px;line-height:18px;color:#9fb0c4;">${small}</div></td>`;
    const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"><title>${esc(copy.subject)}</title></head>
<body style="margin:0;padding:0;background:#06080c;color:#ffffff;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#06080c" style="background:#06080c;"><tr><td align="center" style="padding:28px 10px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#121a24" style="max-width:600px;width:100%;background:#121a24;background-image:linear-gradient(180deg,#263140 0%,#121a24 34%,#0a0e14 100%);border:1px solid #38465a;border-top:1px solid #9fb0c4;border-bottom:1px solid #04060a;border-radius:18px;">
<tr><td height="3" style="font-size:0;line-height:0;background:#2f8dea;background-image:linear-gradient(90deg,#121a24 0%,#2f8dea 28%,#d9f1ff 50%,#2f8dea 72%,#121a24 100%);border-radius:18px 18px 0 0;">&nbsp;</td></tr>
<tr><td align="center" style="padding:24px 24px 14px;"><img src="${art}smarter-poker-logo.png" width="150" alt="Smarter.Poker" border="0" style="display:block;width:150px;height:auto;border:0;color:#ffffff;${F}font-size:22px;font-weight:bold;"></td></tr>
<tr><td align="center" style="padding:0 1px;"><img src="${art}vip-pass-hero.jpg" width="598" alt="" border="0" style="display:block;width:100%;max-width:598px;height:auto;border:0;"></td></tr>
<tr><td align="center" style="padding:12px 24px 4px;${F}font-size:28px;line-height:34px;font-weight:bold;color:#ffffff;">${esc(VIP_SIGNUP_PROMO_COPY.offerTitle)}</td></tr>
<tr><td align="center" style="padding:4px 34px 18px;${F}font-size:15px;line-height:23px;color:#b4c0ce;">${esc(copy.lead)}</td></tr>
<tr><td style="padding:0 22px 20px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0b1017" style="background:#0b1017;background-image:linear-gradient(180deg,#05080c 0%,#0f1620 60%,#1a2431 100%);border:1px solid #2c3949;border-top:1px solid #04060a;border-bottom:1px solid #7c8ea3;border-radius:14px;">
<tr>${prize(chips, 'Chips', 'vip-reward-chips.jpg')}${prize(diamonds, 'Diamonds', 'vip-reward-diamonds.jpg')}${prize('1', 'Month Of VIP', 'vip-reward-month.jpg')}</tr></table></td></tr>
<tr><td align="center" style="padding:4px 12px 14px;"><table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" style="background:#1767c4;border-radius:29px;box-shadow:0 0 22px rgba(64,160,255,.55);"><a href="${esc(url)}" style="display:block;text-decoration:none;${pill}"><img src="${art}btn-join-vip.png" width="300" height="58" alt="${esc(VIP_SIGNUP_PROMO_COPY.offerCta)}" border="0" style="display:block;width:300px;height:58px;border:0;outline:none;${pill}"></a></td></tr></table></td></tr>
<tr><td align="center" style="padding:4px 34px 8px;${F}font-size:14px;line-height:22px;color:#b4c0ce;">${esc(TERMS)}</td></tr>
<tr><td align="center" style="padding:0 34px 18px;${F}font-size:13px;line-height:20px;color:#8493a5;">${esc(VIP_SIGNUP_PROMO_COPY.offerChipsNote)}</td></tr>
<tr><td align="center" style="padding:16px 30px 24px;border-top:1px solid #243040;${F}font-size:13px;line-height:20px;color:#b4c0ce;">${help}</td></tr>
</table></td></tr></table></body></html>`;
    const text = [copy.subject, '', copy.lead, '', copy.offer, '', `${VIP_SIGNUP_PROMO_COPY.offerCta}: ${url}`, '', TERMS, VIP_SIGNUP_PROMO_COPY.offerChipsNote, '', help, '', `Smarter.Poker, ${POSTAL_ADDRESS}`].join('\n');
    return { subject: copy.subject, html, text };
}

async function rows(query, what) {
    const { data, error } = await query;
    if (error) throw new Error(`${what}: ${error.message}`);
    return data || [];
}

/**
 * One pass. `push` and `sendEmail` are the gate's (promoLimit.mjs), `notify` is
 * the master bell and phone gateway, `resolveOffer` is checkout's own decision.
 */
export async function runVipSignupNudges(sb, { push, sendEmail, notify, resolveOffer, now = Date.now(), limit = 10, deadline = Infinity }) {
    const out = { due: 0, told: 0, messaged: 0, emailed: 0, notOffered: 0, blocked: 0, held: 0, failed: 0 };
    const joined = await rows(sb.from('club_members').select('user_id, joined_at')
        .eq('club_id', KINGS_CLUB_ID).eq('role', 'player').eq('is_active', true).in('status', ['active', 'approved'])
        .gte('joined_at', new Date(now - VIP_NUDGE_UNTIL_MS).toISOString())
        .lte('joined_at', new Date(now - VIP_NUDGE_AFTER_MS).toISOString())
        .order('joined_at').limit(100), 'club_members');
    if (!joined.length) return out;
    const ids = joined.map((m) => m.user_id);
    const [people, told, clubs] = await Promise.all([
        rows(sb.from('profiles').select('id, username, email, is_horse, last_seen').in('id', ids.slice(0, 100)), 'profiles'),
        rows(sb.from('low_chip_notices').select('user_id').eq('stage', VIP_NUDGE_STAGE).in('user_id', ids.slice(0, 100)), 'low_chip_notices'),
        rows(sb.from('clubs').select('owner_id').eq('id', KINGS_CLUB_ID).limit(1), 'clubs'),
    ]);
    const owner = clubs[0]?.owner_id;
    if (!owner) throw new Error('clubs: KINGS CLUB has no owner to send from');
    const person = new Map(people.map((p) => [p.id, p]));
    const done = new Set(told.map((n) => n.user_id));
    const waiting = ids.filter((id) => !done.has(id) && isRealHumanSignup({ email: person.get(id)?.email }, person.get(id)));
    out.due = waiting.length;

    let sends = 0;
    for (const userId of waiting) {
        if (sends >= limit || Date.now() >= deadline) break;
        try {
            const { data: auth, error } = await sb.auth.admin.getUserById(userId);
            if (error || !auth?.user) throw new Error(`auth: ${error?.message || 'no such user'}`);
            if (!isRealHumanSignup(auth.user, person.get(userId))) { out.notOffered++; continue; }
            const offer = await resolveOffer(sb, auth.user);
            // Unknown is not a no: the next minute asks again.
            if (offer?.eligible == null) { out.held++; continue; }
            if (offer.eligible !== true && offer.reason !== 'verify_contact') { out.notOffered++; continue; }

            const profile = person.get(userId);
            const copy = vipNudgeCopy(profile.username);
            const key = vipNudgeKey(userId);
            const sent = await push(key, userId, async () => {
                const { data, error: refused } = await sb.rpc('fn_send_club_welcome_text', {
                    p_club: KINGS_CLUB_ID, p_recipient: userId, p_sender: owner, p_content: copy.message, p_revision: 1, p_kind: VIP_NUDGE_STAGE,
                });
                // The phone still rings when Messenger refuses (a block between the two, say).
                if (!refused && data?.status === 'sent') out.messaged++;
                else console.warn('[vip-signup-nudge] message not sent:', refused?.message || data?.status || 'no answer');
                const bell = await notify(sb, {
                    userId, type: 'vip', title: copy.title, body: copy.body, url: vipLink('push'),
                    tag: `vip-signup-nudge:${userId}`, data: { source: VIP_NUDGE_STAGE, club_id: KINGS_CLUB_ID },
                });
                return bell?.ok ? { ok: true } : { ok: false, error: 'the notice was not written' };
            });
            if (sent.held) { out.held++; continue; }
            if (sent.blocked) { out.blocked++; continue; }
            sends++;
            if (sent.ok) out.told++; else out.failed++;

            const online = now - Date.parse(profile.last_seen || '') < PRESENCE_WINDOW_MS;
            const email = auth.user.email || profile.email;
            if (online || !email) continue;
            const mail = await sendEmail({ to: [email], from: WELCOME_BACK_FROM, userId, idempotencyKey: key, ...vipNudgeEmail(profile.username) });
            if (mail.ok) out.emailed++;
            else if (!mail.blocked) out.failed++;
        } catch (e) {
            out.failed++;
            console.error('[vip-signup-nudge]', String(e?.message || e));
        }
    }
    return out;
}
