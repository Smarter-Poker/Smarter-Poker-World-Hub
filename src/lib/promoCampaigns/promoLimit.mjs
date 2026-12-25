/**
 * One promotional message a player a day, across every automatic sender in the
 * hourly job (2026-12-25).
 *
 * The senders do not check anything. The job hands them these transports in
 * place of the real ones, and a message is let through, held or refused here by
 * its key. The database decides, under one lock a player (fn_promo_message_claim),
 * and keeps every promotional notice in public.low_chip_notices. The chip notices
 * (lowChipsNotice.mjs) claim in the same table under the same lock.
 *
 * A message whose key is not listed below is not sent and is reported, so a new
 * sender has to be classified before it can reach a player.
 */

/**
 * promo  held when the player had another promotional message in the last 24 hours
 * owner  the owner's own announcement: never held, and takes the player's day
 * free   never held and not counted: chips arrived, a deadline, a verification or
 *        payment the player started, or something they asked for
 */
export const MESSAGE_RULES = Object.freeze([
    // Welcome back (welcomeBack/run.mjs): the chips themselves, then two reminders.
    [/^welcome-back-(?:club|play)-nudge-/, 'promo', 'welcome_back'],
    [/^welcome-back-/, 'free'],
    [/^tournament-relaunch-/, 'owner', 'announcement'],
    [/^announcement-/, 'owner', 'announcement'],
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
    [/^join-club:/, 'promo', 'join_club'],
    [/^referral-verification:/, 'free'],
    // KINGS CLUB ad offers (acquisition/kingsClubAdOfferPayout.mjs).
    [/^kc-ad-offer-paid:/, 'free'],
    [/^kc-ad-offer-welcome-sms:/, 'free'],
    [/^kc-offer-verify-nudge:/, 'free'],
    [/^kc-ticket-expiry-warn:/, 'free'],
    [/^kc-offer-first-hand-nudge:/, 'promo', 'ad_offer_first_hand'],
    [/^kc-chips25-dormant-7d:/, 'promo', 'ad_offer_waiting'],
    [/^kc-low-chip-reload:/, 'promo', 'ad_offer_reload'],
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

const HELD = Object.freeze({ ok: false, held: true, error: 'held: one promotional message a day' });

/**
 * The transports to hand to every sender. `summary` is for the job's answer and
 * for the store alert: `errors` must be empty after a good run.
 */
export function createPromoLimit(sb, { sendEmail, sendSms, notify, summary = { allowed: 0, held: 0, errors: [] } }) {
    const fail = (why) => { if (summary.errors.length < 10) summary.errors.push(why); };

    async function through(key, channel, userId, send) {
        const rule = classifyMessage(key);
        if (!rule) {
            fail(`${channel} not sent: "${String(key || 'no key').replace(UUID_AT_END, '...').slice(0, 60)}" is not classified`);
            return { ok: false, held: true, error: 'held: this message is not classified' };
        }
        if (rule.kind === 'free') return send();
        const player = userId || UUID_AT_END.exec(key)?.[1];
        const { data: claim, error } = await sb.rpc('fn_promo_message_claim', {
            p_user: player || null, p_stage: rule.stage, p_key: String(key).slice(0, 200), p_channel: channel, p_limited: rule.kind === 'promo',
        });
        const refused = error || !claim ? `${rule.stage} ${channel}: ${error?.message || 'no answer'}` : null;
        if (refused) fail(refused);
        // The sender lost its own receipt; the player has the message.
        if (claim?.reason === 'already_sent') return { ok: true, id: null, alreadySent: true };
        // An announcement goes out even when the limit cannot be read; a promotion does not.
        if (!claim?.ok && !(refused && rule.kind === 'owner')) { summary.held += 1; return HELD; }

        summary.allowed += 1;
        let result;
        try { result = await send(); } catch (e) { result = { ok: false, error: String(e?.message || e) }; }
        if (claim?.id) {
            const { error: lost } = await sb.rpc('fn_promo_message_finish', {
                p_id: claim.id, p_channel: channel, p_result: result?.ok ? 'sent' : `failed: ${String(result?.error || result?.refused || 'refused').slice(0, 160)}`,
            });
            if (lost) fail(`${rule.stage} ${channel} receipt: ${lost.message}`);
        }
        return result;
    }

    return {
        summary,
        sendEmail: ({ messageKey, userId, ...mail }) => through(messageKey || mail.idempotencyKey, 'email', userId, () => sendEmail(mail)),
        sendSms: (body, { messageKey, userId, ...to } = {}) => through(messageKey, 'sms', userId, () => sendSms(body, to)),
        notify: (client, { messageKey, ...args }) => through(messageKey || `push:${args.type}`, 'push', args.userId, () => notify(client, args)),
        /** For a sender that writes its own bell row: `send` runs only when allowed and answers { ok }. */
        push: (messageKey, userId, send) => through(messageKey, 'push', userId, send),
    };
}
