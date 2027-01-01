/**
 * The gate every promotional message passes (2026-12-25): one a player a day,
 * 9 AM to 8 PM, never to someone who said stop, a text only to someone who said
 * yes, and always with the address and the way to stop it.
 *
 * The senders do not check anything. The job hands them these transports in
 * place of the real ones, and a message is let through, held or refused here by
 * its key. sendRules.mjs answers for the hour and the player's own choices; the
 * database decides the one a day, under one lock a player (fn_promo_message_claim),
 * and keeps every promotional notice in public.low_chip_notices. The chip notices
 * (lowChipsNotice.mjs) claim in the same table under the same lock.
 *
 * Two answers that are not a send, and every sender must tell them apart:
 *   held     try again later: write no receipt, the next hourly run asks again
 *   blocked  the player's own choice: final, do not count it as a failure
 *
 * A message whose key is not listed below is not sent and is reported, so a new
 * sender has to be classified before it can reach a player.
 */
import { TRACKED_STAGES } from './noticeVisits.mjs';
import { completeMarketingEmail } from '../email/marketingFooter.mjs';
import { ensureSmsStopFooter, inSendHours, promoRefusal } from './sendRules.mjs';

/**
 * promo  the hour, the player's choices, and one a day
 * news   the hour and the player's choices, but neither held for nor counted in
 *        the one a day: chips arrived, or something they have is about to end.
 *        A text is the exception: it is recorded, because two a month is every text
 * owner  the owner's own announcement: as news, and it takes the player's day
 * timed  the owner set the minute (2026-12-31): the player's choices, but not the
 *        hour, because they joined 20 minutes ago. Never held for the one a day,
 *        and takes the player's day, so nothing else follows it that day. Only a
 *        real choice stops it, never the switch's default (sendRules.mjs).
 * free   none of these: a receipt for what the player just did, or something
 *        they asked for by name. No code or password ever comes through here.
 */
export const MESSAGE_RULES = Object.freeze([
    // Welcome back (welcomeBack/run.mjs): the chips themselves, then two reminders.
    [/^welcome-back-(?:club|play)-nudge-/, 'promo', 'welcome_back'],
    [/^welcome-back-/, 'news', 'welcome_back_chips'],
    [/^tournament-relaunch-/, 'owner', 'announcement'],
    [/^announcement-/, 'owner', 'announcement'],
    // The broadcast an administrator sends from Newsletter Operations (dispatch.mjs).
    [/^broadcast-/, 'owner', 'announcement'],
    // New player emails (seo/organicWelcomeDripRunner.mjs). A saved event is asked for.
    [/^organic-welcome-day(0|1|3)-/, 'promo', 'new_player_day'],
    [/^organic-habit-day(7|21)-/, 'promo', 'new_player_day'],
    [/^organic-vip-day(25)-/, 'promo', 'new_player_day'],
    [/^series-event-reminder-/, 'free'],
    [/^push:tournament_starting$/, 'free'],
    // Daily retention (promoCampaigns/lifecycleEngine.mjs).
    [/^lifecycle:(unverified_48h|welcome_back_21d|vip_diamond_nudge):/, 'promo', 'lifecycle_'],
    // Course reminders the student's own streak and cards raise, with their own switch.
    [/^push:academy_reminder$/, 'free'],
    [/^kings-club-invite-25(?:-rem72)?:/, 'promo', 'club_invite'],
    [/^step2-recovery:/, 'promo', 'finish_signup'],
    // The $1 VIP offer 20 minutes after joining KINGS CLUB, plus one 48-72h reminder (vipSignupNudge.mjs).
    [/^vip-signup-20m:/, 'timed', 'vip_signup_20m'],
    [/^vip-signup-48h:/, 'promo', 'vip_signup_48h'],
    // Once-ever recovery nudge after an unpaid $1 VIP Checkout Session expires (vipAbandonedCheckoutNudge.mjs).
    [/^vip-checkout-abandoned:/, 'timed', 'vip_checkout_abandoned'],
    // What a Facebook signup must verify before the free 25 chips (verifyForChips.mjs).
    [/^verify-for-chips:/, 'timed', 'verify_for_chips'],
    // "Your 25 Free Chips Are Waiting", by email, and its later reminder (chipsWaitingEmail.mjs).
    [/^chips-waiting:/, 'timed', 'chips_waiting'],
    [/^chips-waiting-again:/, 'timed', 'chips_waiting_again'],
    [/^join-club:/, 'promo', 'join_club'],
    [/^page-setup:/, 'promo', 'page_setup'],
    [/^referral-verification:/, 'free'],
    // KINGS CLUB ad offers (acquisition/kingsClubAdOfferPayout.mjs). Paid is the receipt.
    [/^kc-ad-offer-paid:/, 'free'],
    [/^push:kings_club_ad_offer_unlocked$/, 'free'],
    [/^kc-ad-offer-welcome-sms:/, 'news', 'ad_offer_paid'],
    [/^kc-offer-verify-nudge:/, 'news', 'ad_offer_verify'],
    [/^kc-ticket-expiry-warn:/, 'news', 'ad_offer_expiring'],
    [/^kc-offer-first-hand-nudge:/, 'promo', 'ad_offer_first_hand'],
    [/^kc-chips25-dormant-7d:/, 'promo', 'ad_offer_waiting'],
    [/^kc-low-chip-reload:/, 'promo', 'ad_offer_reload'],
    // An administrator's reminder that a ticket is ready (api/admin/host-ticket-action.js).
    [/^kings-ticket-ready:/, 'news', 'ticket_ready'],
]);

const UUID_AT_END = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/** What a message is, by its key. Null: nobody has classified it. Pure. */
export function classifyMessage(key) {
    for (const [pattern, kind, stage] of MESSAGE_RULES) {
        const found = pattern.exec(String(key || ''));
        if (found) return { kind, stage: stage ? stage + (/(_|day)$/.test(stage) ? found[1] : '') : null };
    }
    return null;
}

/** The notice's own short code, or null: an unreadable code costs the count, never the message. */
async function noticeCode(sb, id) {
    try {
        const { data } = await sb.from('low_chip_notices').select('code').eq('id', id).limit(1);
        return /^[0-9a-f]{12}$/.test(data?.[0]?.code || '') ? data[0].code : null;
    } catch { return null; }
}

/** Did this notify() answer reach a phone, and not only the bell? */
export const rangPhone = (bell) => Number(bell?.push?.accepted) > 0 || bell?.push?.sent === true;

const HELD = Object.freeze({ ok: false, held: true, error: 'held: one promotional message a day' });
const NIGHT = Object.freeze({ ok: false, held: true, error: 'held: promotions go out from 9 AM to 8 PM Central' });

/**
 * The transports to hand to every sender. `summary` is for the job's answer and
 * for the store alert: `errors` must be empty after a good run.
 */
export function createPromoLimit(sb, { sendEmail, sendSms, notify, now = () => new Date(), summary = { allowed: 0, held: 0, errors: [] } }) {
    const fail = (why) => { if (summary.errors.length < 10) summary.errors.push(why); };
    const hold = (answer) => { summary.held += 1; return answer; };

    async function through(key, channel, { userId, email, phone }, send) {
        const rule = classifyMessage(key);
        if (!rule) {
            fail(`${channel} not sent: "${String(key || 'no key').replace(UUID_AT_END, '...').slice(0, 60)}" is not classified`);
            return { ok: false, held: true, error: 'held: this message is not classified' };
        }
        const player = userId || UUID_AT_END.exec(key)?.[1];
        if (rule.kind === 'free') return send(player);

        const at = now();
        if (rule.kind !== 'timed' && !inSendHours(null, at)) return hold(NIGHT);
        let refusal;
        try {
            if (!player) throw new Error('the message names no player');
            refusal = await promoRefusal(sb, { channel, userId: player, email, phone, now: at, onlyRealChoices: rule.kind === 'timed' });
        } catch (e) {
            // Nobody is messaged on a guess, not even with an announcement.
            fail(`${rule.stage} ${channel}: ${String(e?.message || e).slice(0, 160)}`);
            return hold({ ok: false, held: true, error: 'held: the player\'s choices could not be read' });
        }
        if (refusal) {
            summary.blocked = (summary.blocked || 0) + 1;
            return { ok: false, blocked: true, error: `not sent: ${refusal}` };
        }
        if (rule.kind === 'news' && channel !== 'sms') { summary.allowed += 1; return send(player); }

        const { data: claim, error } = await sb.rpc('fn_promo_message_claim', {
            p_user: player, p_stage: rule.stage, p_key: String(key).slice(0, 200), p_channel: channel, p_limited: rule.kind === 'promo',
        });
        const refused = error || !claim ? `${rule.stage} ${channel}: ${error?.message || 'no answer'}` : null;
        if (refused) fail(refused);
        // The sender lost its own receipt; the player has the message.
        if (claim?.reason === 'already_sent') return { ok: true, id: null, alreadySent: true };
        // An announcement goes out even when the limit cannot be read; a promotion does not.
        if (!claim?.ok && !(refused && rule.kind === 'owner')) return hold(HELD);

        summary.allowed += 1;
        const code = claim?.id && TRACKED_STAGES.includes(rule.stage) ? await noticeCode(sb, claim.id) : null;
        let result;
        try { result = await send(player, code); } catch (e) { result = { ok: false, error: String(e?.message || e) }; }
        if (claim?.id) {
            const { error: lost } = await sb.rpc('fn_promo_message_finish', {
                p_id: claim.id, p_channel: channel, p_result: result?.ok ? 'sent' : `failed: ${String(result?.error || result?.refused || 'refused').slice(0, 160)}`,
            });
            if (lost) fail(`${rule.stage} ${channel} receipt: ${lost.message}`);
        }
        return result;
    }

    const isPromo = (key) => classifyMessage(key)?.kind !== 'free';
    return {
        summary,
        /** `compose(code)` writes a tracked email once its notice has a code to put in the link. */
        sendEmail: ({ messageKey, userId, compose, ...mail }) => {
            const key = messageKey || mail.idempotencyKey;
            const email = Array.isArray(mail.to) ? mail.to[0] : mail.to;
            return through(key, 'email', { userId, email }, (player, code) => {
                const whole = compose ? { ...mail, ...compose(code) } : mail;
                return sendEmail(isPromo(key) ? completeMarketingEmail(whole, player) : whole);
            });
        },
        sendSms: (body, { messageKey, userId, ...to } = {}) => through(messageKey, 'sms', { userId, phone: to.to }, () => sendSms(isPromo(messageKey) ? ensureSmsStopFooter(body) : body, to)),
        notify: (client, { messageKey, ...args }) => through(messageKey || `push:${args.type}`, 'push', { userId: args.userId }, () => notify(client, args)),
        /**
         * For a sender that writes its own bell row: `send` runs only when allowed and answers { ok }.
         * The receipt says push: "sent" when the bell was written. It is NOT proof a phone rang:
         * most players have no phone alerts on (2026-12-31: 29 "sent", 0 phones). Count phones with
         * notify()'s own answer (rangPhone below), and give an email to whoever it did not reach.
         */
        push: (messageKey, userId, send, { email } = {}) => through(messageKey, 'push', { userId, email }, send),
    };
}
