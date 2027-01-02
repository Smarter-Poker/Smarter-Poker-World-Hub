/**
 * The $1 VIP offer, 2 hours after a player joins KINGS CLUB (Dan, 2026-12-31):
 *
 *   "nudge every player who doesn't sign up for the $1 VIP to do it 20 minutes
 *    after they join the Kings Club. They should receive a message and a push
 *    notification, and if they aren't online an email."
 *
 * Dan, 2027-01-01: "MOVE THE $1 VIP NUDGE TO 2 HOURS AFTER THEY JOIN."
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
 * hourly job cannot keep a promise to the minute. A joiner stays due for two more
 * hours, so a short outage is caught up and a release never reaches back to older members.
 *
 * The same day he added every account that has not signed up, wherever they play:
 * message, push and email for all of them, online or not. runVipSignupSweep works
 * through them once, 9 AM to 8 PM, and is over on VIP_SWEEP.until. It shares the
 * receipt with the nudge above, so nobody is told twice.
 *
 * Messenger draws the message as a card with the email's art and a button
 * (components/messenger/VipOfferCard.jsx here, and the dock in Club Arena), known
 * by its welcome_kind. An app opened before the card existed shows the words and link.
 *
 * Every send goes through promoLimit.mjs, which keeps the player's own choices and
 * the receipt in low_chip_notices. The receipt is claimed before anything is sent:
 * a crash is one missed message, never two.
 */
import { isRealHumanSignup } from '../acquisition/ownerNewUserAlert.mjs';
import { PRESENCE_WINDOW_MS } from '../presenceHeartbeat.mjs';
import { VIP_SIGNUP_PROMO, VIP_SIGNUP_PROMO_COPY } from '../store/vipSignupPromo.mjs';
import { KINGS_CLUB_ID, WELCOME_BACK_FROM } from '../welcomeBack/run.mjs';
import { rangPhone } from './promoLimit.mjs';
import { inSendHours } from './sendRules.mjs';
import { POSTAL_ADDRESS } from '../email/postalAddress.mjs';

/** Named for its first timing. Stored receipts and message cards use it, so it never changes: a new name would tell everybody twice. */
export const VIP_NUDGE_STAGE = 'vip_signup_20m';
export const VIP_NUDGE_AFTER_MS = 2 * 3_600_000;
export const VIP_NUDGE_UNTIL_MS = 4 * 3_600_000;
export const VIP_FOLLOWUP_STAGE = 'vip_signup_48h';
export const VIP_FOLLOWUP_AFTER_MS = 48 * 3_600_000;
export const VIP_FOLLOWUP_UNTIL_MS = 72 * 3_600_000;
/** Accounts opened before this are swept once; later ones get the 2 hour nudge. */
export const VIP_SWEEP = Object.freeze({ openedBefore: '2026-12-31T20:00:00Z', until: '2027-01-04T02:00:00Z' });
/** The $1 month's own page, where the card is entered. */
export const VIP_PAGE = '/hub/vip-membership/monthly';
/** Smarter.Poker Support: writes to a player the club owner shares no club with. */
const SUPPORT_USER_ID = '7f5b582a-b07e-40c6-81cc-35fbfd74b885';
const SITE = 'https://smarter.poker';
const SUPPORT_LINE = '708-886-3172';
const { priceUsd, chips, diamonds } = VIP_SIGNUP_PROMO;
const TERMS = VIP_SIGNUP_PROMO_COPY.renewalDisclosure;

export const vipNudgeKey = (userId) => `vip-signup-20m:${userId}`;
export const vipFollowupKey = (userId) => `vip-signup-48h:${userId}`;
/** Only rules out test accounts early. A Facebook player's profile can have no email while the login has one, so tellPlayer decides from the login. */
const mayBePlayer = (profile) => !profile.email || isRealHumanSignup({ email: profile.email }, profile);
const screenName = (username) => (username && !/^Player[0-9a-f]{8,}$/i.test(username) ? String(username).slice(0, 28) : null);
const vipLink = (via) => `${VIP_PAGE}?entry=vip_nudge_${via}`;
/** The same page through the notice's own code, which remembers the visit (pages/go/c). */
const tracked = (url, via, code) => (code ? `/go/c/${code}?via=${via}` : url);
const vipFollowupLink = (via) => `${VIP_PAGE}?entry=vip_nudge_48h_${via}`;

/** Every word of the nudge, for the message, the push and the email. Pure. */
export function vipNudgeCopy(username, { justJoined = true } = {}) {
    const name = screenName(username);
    const offer = `Join VIP For $${priceUsd} And Get ${chips} Chips, ${diamonds} Diamonds And One Month Of VIP.`;
    return {
        title: `$${priceUsd} VIP: ${chips} Chips + ${diamonds} Diamonds`,
        body: `${offer} ${VIP_SIGNUP_PROMO_COPY.renewalDisclosureShort}`,
        message: `${name ? `Hi ${name}! ` : ''}${offer}\n${SITE}${vipLink('message')}\n\n${TERMS}`,
        subject: `Get ${chips} Chips, ${diamonds} Diamonds And A Month Of VIP For $${priceUsd}`,
        lead: `Hi ${name || 'There'}, ${justJoined ? 'Welcome To KINGS CLUB. ' : ''}Your $${priceUsd} VIP Offer Is Ready.`,
        offer,
    };
}

const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The frame of the low chips notice (lowChipsEmail.mjs) with the VIP page's own art (smarterdesign/vip-collection.webp). The gate adds the player's own unsubscribe link. */
export function vipNudgeEmail(username, { site = SITE, justJoined = true } = {}) {
    const copy = vipNudgeCopy(username, { justJoined });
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

/** Pure copy for the single 48-to-72-hour follow-up reminder to unconverted KINGS CLUB players. */
export function vipFollowupCopy(username) {
    const name = screenName(username);
    const offer = `Join VIP For $${priceUsd} And Get ${chips} Chips, ${diamonds} Diamonds And One Month Of VIP.`;
    return {
        title: `$${priceUsd} VIP Still Available: ${chips} Chips + ${diamonds} Diamonds`,
        body: `Your $${priceUsd} First Month Of VIP Is Still Ready. ${offer} ${VIP_SIGNUP_PROMO_COPY.renewalDisclosureShort}`,
        message: `${name ? `Hi ${name}! ` : ''}Your $${priceUsd} First Month Of VIP Is Still Unlocked. ${offer}\n${SITE}${vipFollowupLink('message')}&next=%2Fhub%2Fmessenger\n\n${TERMS}`,
        subject: `Still Unlocked: ${chips} Chips, ${diamonds} Diamonds And A Month Of VIP For $${priceUsd}`,
        lead: `Hi ${name || 'There'}, Your $${priceUsd} KINGS CLUB VIP Offer Is Still Unlocked And Ready.`,
        offer,
    };
}

/** Email HTML and text for the 48-to-72-hour follow-up reminder (reuses the VIP artwork frame). */
export function vipFollowupEmail(username, { site = SITE } = {}) {
    const copy = vipFollowupCopy(username);
    const url = `${site}${vipFollowupLink('email')}`;
    const base = vipNudgeEmail(username, { site, justJoined: false });
    const nudgeUrl = `${site}${vipLink('email')}`;
    const baseCopy = vipNudgeCopy(username, { justJoined: false });
    const html = base.html
        .replaceAll(esc(baseCopy.subject), esc(copy.subject))
        .replaceAll(esc(baseCopy.lead), esc(copy.lead))
        .replaceAll(esc(nudgeUrl), esc(url));
    const help = `Questions? Text Our Customer Service Number At ${SUPPORT_LINE}.`;
    const text = [copy.subject, '', copy.lead, '', copy.offer, '', `${VIP_SIGNUP_PROMO_COPY.offerCta}: ${url}`, '', TERMS, VIP_SIGNUP_PROMO_COPY.offerChipsNote, '', help, '', `Smarter.Poker, ${POSTAL_ADDRESS}`].join('\n');
    return { subject: copy.subject, html, text };
}

async function rows(query, what) {
    const { data, error } = await query;
    if (error) throw new Error(`${what}: ${error.message}`);
    return data || [];
}

async function pages(build, what) {
    const all = [];
    for (let from = 0; ; from += 1000) {
        const page = await rows(build().range(from, from + 999), what);
        all.push(...page);
        if (page.length < 1000) return all;
    }
}

const newTally = () => ({ due: 0, told: 0, phones: 0, messaged: 0, emailed: 0, notOffered: 0, blocked: 0, held: 0, failed: 0 });

/** The club owner writes to their own members; Support writes to everybody else. */
async function sendMessage(sb, owner, userId, content, kind = VIP_NUDGE_STAGE) {
    const club = await sb.rpc('fn_send_club_welcome_text', {
        p_club: KINGS_CLUB_ID, p_recipient: userId, p_sender: owner, p_content: content, p_revision: 1, p_kind: kind,
    });
    if (club.error) return club.error.message;
    if (club.data?.status !== 'cancelled') return club.data?.status || 'no answer';
    const blocks = await rows(sb.from('messenger_blocked').select('blocker_id')
        .or(`and(blocker_id.eq.${userId},blocked_id.eq.${SUPPORT_USER_ID}),and(blocker_id.eq.${SUPPORT_USER_ID},blocked_id.eq.${userId})`).limit(1), 'messenger_blocked');
    if (blocks.length) return 'blocked';
    const thread = await sb.rpc('fn_get_or_create_conversation', { p_user_id: SUPPORT_USER_ID, p_other_user_id: userId });
    if (thread.error || !thread.data?.conversation_id) return thread.error?.message || 'no conversation';
    const { error } = await sb.from('social_messages').insert({
        conversation_id: thread.data.conversation_id, sender_id: SUPPORT_USER_ID, content, message_type: 'text', media_metadata: { welcome_kind: kind },
    });
    return error ? error.message : 'sent';
}

async function clubOwner(sb) {
    const [club] = await rows(sb.from('clubs').select('owner_id').eq('id', KINGS_CLUB_ID).limit(1), 'clubs');
    if (!club?.owner_id) throw new Error('clubs: KINGS CLUB has no owner to send from');
    return club.owner_id;
}

/** Offers it to one player. True when something was sent. */
async function tellPlayer(sb, profile, out, { push, sendEmail, notify, resolveOffer, owner, now, justJoined, followup = false }) {
    const userId = profile.id;
    try {
        const { data: auth, error } = await sb.auth.admin.getUserById(userId);
        if (error || !auth?.user) throw new Error(`auth: ${error?.message || 'no such user'}`);
        if (!isRealHumanSignup(auth.user, profile)) { out.notOffered++; return false; }
        const offer = await resolveOffer(sb, auth.user);
        // Unknown is not a no: the next minute asks again.
        if (offer?.eligible == null) { out.held++; return false; }
        if (offer.eligible !== true && offer.reason !== 'verify_contact') { out.notOffered++; return false; }

        const stage = followup ? VIP_FOLLOWUP_STAGE : VIP_NUDGE_STAGE;
        const copy = followup ? vipFollowupCopy(profile.username) : vipNudgeCopy(profile.username, { justJoined });
        const key = followup ? vipFollowupKey(userId) : vipNudgeKey(userId);
        const pushUrl = followup ? vipFollowupLink('push') : vipLink('push');
        const pushTag = followup ? `vip-signup-48h:${userId}` : `vip-signup-nudge:${userId}`;
        const email = auth.user.email || profile.email;
        const sent = await push(key, userId, async (_player, code) => {
            // The phone still rings when Messenger refuses (a block between the two, say).
            const message = await sendMessage(sb, owner, userId, copy.message, stage).catch((e) => String(e?.message || e));
            if (message === 'sent') out.messaged++;
            else console.warn('[vip-signup-nudge] message not sent:', message);
            const bell = await notify(sb, {
                userId, type: 'vip', title: copy.title, body: copy.body, url: tracked(pushUrl, 'push', code),
                tag: pushTag, data: { source: stage },
            });
            if (rangPhone(bell)) out.phones++;
            return bell?.ok ? { ok: true } : { ok: false, error: 'the notice was not written' };
        }, { email });
        if (sent.held) { out.held++; return false; }
        if (sent.blocked) { out.blocked++; return false; }
        if (sent.ok) out.told++; else out.failed++;

        const online = now - Date.parse(profile.last_seen || '') < PRESENCE_WINDOW_MS;
        if (!email || ((justJoined || followup) && online)) return true;
        const mailContent = followup ? vipFollowupEmail(profile.username) : vipNudgeEmail(profile.username, { justJoined });
        const mail = await sendEmail({ to: [email], from: WELCOME_BACK_FROM, userId, idempotencyKey: key, ...mailContent, compose: (code) => trackedMail(mailContent, followup ? vipFollowupLink('email') : vipLink('email'), code) });
        if (mail.ok) out.emailed++;
        else if (!mail.blocked) out.failed++;
        return true;
    } catch (e) {
        out.failed++;
        console.error('[vip-signup-nudge]', String(e?.message || e));
        return false;
    }
}

async function tellThem(sb, people, { limit, deadline, ...tools }) {
    const out = newTally();
    out.due = people.length;
    if (!people.length) return out;
    const owner = await clubOwner(sb);
    let sends = 0;
    for (const profile of people) {
        if (sends >= limit || Date.now() >= deadline) break;
        if (await tellPlayer(sb, profile, out, { ...tools, owner })) sends++;
    }
    return out;
}

/**
 * Whoever joined 2 hours ago. `push` and `sendEmail` are the gate's
 * (promoLimit.mjs), `notify` is the master bell and phone gateway, `resolveOffer`
 * is checkout's own decision.
 */
export async function runVipSignupNudges(sb, { now = Date.now(), limit = 10, deadline = Infinity, ...tools }) {
    const joined = await rows(sb.from('club_members').select('user_id, joined_at')
        .eq('club_id', KINGS_CLUB_ID).eq('role', 'player').eq('is_active', true).in('status', ['active', 'approved'])
        .gte('joined_at', new Date(now - VIP_NUDGE_UNTIL_MS).toISOString())
        .lte('joined_at', new Date(now - VIP_NUDGE_AFTER_MS).toISOString())
        .order('joined_at').limit(100), 'club_members');
    if (!joined.length) return newTally();
    const ids = joined.map((m) => m.user_id);
    const [people, told] = await Promise.all([
        rows(sb.from('profiles').select('id, username, email, is_horse, last_seen').in('id', ids.slice(0, 100)), 'profiles'),
        rows(sb.from('low_chip_notices').select('user_id').eq('stage', VIP_NUDGE_STAGE).in('user_id', ids.slice(0, 100)), 'low_chip_notices'),
    ]);
    const done = new Set(told.map((n) => n.user_id));
    const waiting = people.filter((p) => !done.has(p.id) && mayBePlayer(p));
    return tellThem(sb, waiting, { ...tools, now, limit, deadline, justJoined: true });
}

/** The same words, with the button going through the notice's own code. */
function trackedMail({ html, text, ...mail }, link, code) {
    const [from, to] = [`${SITE}${link}`, `${SITE}${tracked(link, 'email', code)}`];
    return { ...mail, html: html.replaceAll(esc(from), esc(to)), text: text.replaceAll(from, to) };
}

/**
 * Single 48-to-72-hour second-chance $1 VIP reminder for active KINGS CLUB player
 * members who still have not subscribed. Gated as 'promo' (9 AM to 8 PM Central,
 * max 1 promo per player per day via fn_promo_message_claim, full opt-out respect).
 */
export async function runVipSignupFollowupNudges(sb, { now = Date.now(), limit = 10, deadline = Infinity, ...tools }) {
    if (!inSendHours(null, new Date(now))) return newTally();
    const joined = await rows(sb.from('club_members').select('user_id, joined_at')
        .eq('club_id', KINGS_CLUB_ID).eq('role', 'player').eq('is_active', true).in('status', ['active', 'approved'])
        .gte('joined_at', new Date(now - VIP_FOLLOWUP_UNTIL_MS).toISOString())
        .lte('joined_at', new Date(now - VIP_FOLLOWUP_AFTER_MS).toISOString())
        .order('joined_at').limit(100), 'club_members');
    if (!joined.length) return newTally();
    const ids = joined.map((m) => m.user_id);
    const [people, told] = await Promise.all([
        rows(sb.from('profiles').select('id, username, email, is_horse, last_seen').in('id', ids.slice(0, 100)), 'profiles'),
        rows(sb.from('low_chip_notices').select('user_id').eq('stage', VIP_FOLLOWUP_STAGE).in('user_id', ids.slice(0, 100)), 'low_chip_notices'),
    ]);
    const done = new Set(told.map((n) => n.user_id));
    const waiting = people.filter((p) => !done.has(p.id) && mayBePlayer(p));
    return tellThem(sb, waiting, { ...tools, now, limit, deadline, justJoined: false, followup: true });
}

/** Every other account that has not signed up, a few a minute, once. Null when it is over or it is night. */
export async function runVipSignupSweep(sb, { now = Date.now(), limit = 10, deadline = Infinity, ...tools }) {
    if (now >= Date.parse(VIP_SWEEP.until) || !inSendHours(null, new Date(now))) return null;
    // Whoever is settled is left out in bulk, so they never use up the minute.
    const [people, told, subscribed, off, unsubscribed] = await Promise.all([
        pages(() => sb.from('profiles').select('id, username, email, is_horse, last_seen').or('is_horse.is.null,is_horse.eq.false')
            .not('email', 'is', null).not('email', 'ilike', '%.invalid').lt('created_at', VIP_SWEEP.openedBefore)
            .order('created_at', { ascending: false }).order('id'), 'profiles'),
        pages(() => sb.from('low_chip_notices').select('user_id').eq('stage', VIP_NUDGE_STAGE).order('id'), 'low_chip_notices'),
        pages(() => sb.from('vip_subscriptions').select('user_id').not('stripe_subscription_id', 'is', null).not('stripe_subscription_id', 'like', 'diamond_%').order('id'), 'vip_subscriptions'),
        pages(() => sb.from('notification_preferences').select('user_id').eq('mute_all', true).order('user_id'), 'notification_preferences'),
        pages(() => sb.from('email_preferences').select('user_id').not('unsubscribed_at', 'is', null).order('user_id'), 'email_preferences'),
    ]);
    const settled = new Set([...told, ...subscribed, ...off, ...unsubscribed].map((row) => row.user_id));
    const waiting = people.filter((p) => !settled.has(p.id) && !/^deleted-/i.test(p.username || '') && mayBePlayer(p));
    return tellThem(sb, waiting, { ...tools, now, limit, deadline, justJoined: false });
}
