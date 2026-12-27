/**
 * `low_chips` lifecycle trigger (Dan, 2026-12-24: "send an email and text if
 * they are out of chips, or very low to re up and or deposit").
 *
 * Also the promo reminder approved the same day: locked promo chips and no play
 * for 7 days. It is one more stage of the same list, so skips and caps are shared.
 *
 * FIRST_PLAY (2026-12-25): promo chips in the wallet and never one buy-in, 3 to 72
 * hours after they arrive. Its own list (fn_first_play_candidates), same skips,
 * same caps, once ever. If one list cannot be read the other is still sent, and
 * the run says so and opens the store alert (funnelHealthAlerts.mjs).
 *
 * The database decides who is OUT, LOW or holding a PROMO, who may not be contacted and whether
 * the First Deposit Bonus is theirs (fn_low_chips_candidates), and hands out
 * each notice once (fn_low_chips_claim: one per spell, one per 7 days, two per
 * 30 days, all channels together; none within 24 hours of any other promotional
 * message, promoLimit.mjs). This module sends it.
 *
 * Unlike the daily triggers it runs on every hourly fire, so a bust is caught
 * the same day, and it keeps its receipts in public.low_chip_notices, so it
 * neither trips nor uses the daily gate of the other three.
 *
 * It fails closed: if the players, their choices or the unsubscribe list cannot
 * be read, it throws and nobody is contacted. A crash after a claim means one
 * missed notice, never two: texts have no idempotency key.
 */
import { sendSms as defaultSendSms } from '../dailyDigest/delivery.mjs';
import {
    DEFAULT_PROMO_FROM,
    DEFAULT_SITE_URL,
    makeUnsubscribeToken,
    normalizeDeliverableEmail,
    sendablePhone,
} from './dispatch.mjs';
import { LOW_CHIPS_REPLY_TO, buildLowChipsCopy } from './lowChipsEmail.mjs';
import {
    SYNTHETIC_USERNAME_RE,
    defaultSendLifecycleEmail,
    renderLifecycleEmail,
} from './lifecycleEngine.mjs';
import { SEND_FROM_HOUR, SEND_UNTIL_HOUR, inSendHours, isSourceSuppressedForLifecycle, textsUsedUp } from './sendRules.mjs';

export { SEND_FROM_HOUR, SEND_UNTIL_HOUR, inSendHours };

const LISTS = [
    ['low chips', (sb) => sb.rpc('fn_low_chips_candidates')],
    ['first play', (sb) => sb.rpc('fn_first_play_candidates')],
];

/** Both lists; one that cannot be read is named, and the other still goes out. */
async function loadCandidates(sb) {
    const rows = [];
    const unreadable = [];
    for (const [name, read] of LISTS) {
        const { data, error } = await read(sb);
        if (error || !Array.isArray(data)) unreadable.push(`${name} players unreadable: ${error?.message || 'no rows returned'}`);
        else rows.push(...data);
    }
    return { rows, unreadable };
}

/** Who asked, on the newsletter list, not to be mailed (unsubscribed, wire only, snoozed). */
async function loadSuppressions(sb, nowMs) {
    const emails = new Set();
    const users = new Set();
    const phones = new Set();
    for (let from = 0; ; from += 1000) {
        const { data, error } = await sb.from('newsletter_subscribers')
            .select('id, email, user_id, is_active, source').order('id', { ascending: true }).range(from, from + 999);
        if (error || !Array.isArray(data)) throw new Error(`unsubscribe list unreadable: ${error?.message || 'no rows returned'}`);
        for (const row of data) {
            if (row.is_active !== false && !isSourceSuppressedForLifecycle(row.source, nowMs)) continue;
            const raw = String(row.email || '').trim();
            if (/^sms:/i.test(raw)) phones.add(sendablePhone(raw));
            else emails.add(normalizeDeliverableEmail(raw));
            if (row.user_id) users.add(String(row.user_id));
        }
        if (data.length < 1000) return { emails, users, phones };
    }
}

/** What this player gets now, or why nothing. Pure. */
export function decideLowChips(row, suppressed, now = new Date()) {
    const email = normalizeDeliverableEmail(row.email);
    if (row.blocked) return { skip: row.blocked };
    if (SYNTHETIC_USERNAME_RE.test(String(row.username || ''))) return { skip: 'test_account' };
    const given = sendablePhone(row.phone);
    const phone = row.sms_consent === true && !suppressed.phones.has(given) ? given : null;
    const listed = suppressed.users.has(String(row.user_id)) || (email !== null && suppressed.emails.has(email));
    // Off for email and push. A text the player asked for by name still goes.
    const off = row.marketing_off === true ? 'marketing_off' : listed ? 'unsubscribed' : null;
    if (off && !phone) return { skip: off };
    if (!inSendHours(row.timezone, now)) return { skip: 'quiet_hours' };
    return { email: off ? null : email, phone, push: !off && (row.stage === 'promo' || row.stage === 'first_play' || row.reload_pushed !== true) };
}

const bump = (map, key) => { map[key] = (map[key] || 0) + 1; };

export async function runLowChipsNotices(sb, {
    dryRun = true,
    now = new Date(),
    limit = 50,
    deadline = Infinity,
    siteUrl = DEFAULT_SITE_URL,
    sendEmailFn = defaultSendLifecycleEmail,
    sendSmsFn = defaultSendSms,
    notifyFn = null,
} = {}) {
    const { rows, unreadable } = await loadCandidates(sb);
    const suppressed = rows.length ? await loadSuppressions(sb, now.getTime()) : null;
    const out = { dryRun, due: { out: 0, low: 0, promo: 0, first_play: 0 }, withEmail: 0, withText: 0, withBonus: 0, withHost: 0, skipped: {}, emailed: 0, texted: 0, belled: 0, pushed: 0, failed: 0, failedStages: [] };
    if (unreadable.length) out.error = unreadable.join('; ');

    const due = [];
    const seen = new Set();
    for (const row of rows) {
        const plan = decideLowChips(row, suppressed, now);
        if (plan.skip) { bump(out.skipped, plan.skip); continue; }
        // On both lists: the first one is about the chips they have been playing.
        if (seen.has(row.user_id)) { bump(out.skipped, 'on_both_lists'); continue; }
        seen.add(row.user_id);
        due.push({ row, plan });
        out.due[row.stage] += 1;
        if (plan.email) out.withEmail += 1;
        if (plan.phone) out.withText += 1;
        if (row.bonus_percent) out.withBonus += 1;
        if (row.host_kind) out.withHost += 1;
    }
    if (dryRun) return out;

    const site = String(siteUrl).replace(/\/+$/, '');
    const byStage = {};
    for (const { row, plan } of due.slice(0, limit)) {
        if (Date.now() >= deadline) { out.stoppedAtDeadline = true; break; }
        // Two texts a month is every sender's. Asked first so that a text-only notice is not used up;
        // the claim asks again under the player's lock.
        if (plan.phone) {
            let used;
            try { used = await textsUsedUp(sb, row.user_id, now); } catch { bump(out.skipped, 'texts_unreadable'); continue; }
            if (used) {
                plan.phone = null;
                bump(out.skipped, 'text_cap');
                if (!plan.email && !(notifyFn && plan.push)) continue;
            }
        }
        const { data: claim, error } = await sb.rpc('fn_low_chips_claim', {
            p_user: row.user_id, p_stage: row.stage, p_bust_key: row.bust_key,
        });
        if (error || !claim?.ok) { bump(out.skipped, error ? 'claim_failed' : claim?.reason || 'claim_failed'); continue; }

        const lowChips = {
            stage: row.stage, chips: Number(row.chips), clubId: row.club_id, clubName: row.club_name,
            bonusPercent: Number(row.bonus_percent) || 0, bonusMax: Number(row.bonus_max) || 0,
            hostKind: row.host_kind || null, code: claim.code || null,
            promo: row.promo || null, timezone: row.timezone || null,
        };
        const copy = buildLowChipsCopy(lowChips, site);
        const channels = {};
        // Another job may have sent the month's second text since it was counted above.
        if (plan.phone && claim.text_ok === false) {
            plan.phone = null;
            channels.sms = `${NOT_SENT}: two texts this month already`;
            bump(out.skipped, 'text_cap');
        }
        if (plan.email) {
            const token = encodeURIComponent(makeUnsubscribeToken(plan.email));
            const unsubscribeUrl = `${site}/api/news/subscribe?unsubscribe=${token}`;
            const mail = renderLifecycleEmail({
                trigger: 'low_chips', username: row.username, userId: row.user_id, lowChips, siteUrl: site,
                unsubscribeUrl, preferencesUrl: `${site}/hub/email-preferences?token=${token}`,
            });
            channels.email = await attempt(() => sendEmailFn({
                to: [plan.email], subject: mail.subject, html: mail.html, text: mail.text,
                from: process.env.NEWS_DIGEST_FROM || DEFAULT_PROMO_FROM,
                replyTo: LOW_CHIPS_REPLY_TO,
                idempotencyKey: `low-chips:${claim.id}`,
                headers: { 'List-Unsubscribe': `<${unsubscribeUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
            }));
            if (channels.email === 'sent') out.emailed += 1;
        }
        if (plan.phone) {
            channels.sms = await attempt(() => sendSmsFn(copy.sms, { to: plan.phone, sb }));
            if (channels.sms === 'sent') out.texted += 1;
        }
        if (notifyFn && plan.push) {
            // The bell row and the phone alert are two results: a player with no phone alerts on has only the bell.
            let alert = null;
            channels.bell = await attempt(async () => {
                const res = await notifyFn(sb, {
                    userId: row.user_id, type: 'bonus', title: copy.headline, body: copy.body,
                    url: copy.path, tag: `low-chips:${claim.id}`, data: { source: 'low_chips', stage: row.stage, club_id: row.club_id },
                });
                alert = res?.push || null;
                return res;
            });
            if (channels.bell === 'sent') {
                out.belled += 1;
                channels.push = phoneAlertResult(alert);
                if (channels.push === 'sent') out.pushed += 1;
            }
        }
        const tried = Object.values(channels).filter((c) => !c.startsWith(NOT_SENT));
        const lost = tried.filter((c) => c !== 'sent').length;
        out.failed += lost;
        const tally = byStage[row.stage] ||= { sent: 0, failed: 0 };
        tally.sent += tried.length - lost;
        tally.failed += lost;
        const { error: finishError } = await sb.rpc('fn_low_chips_finish', { p_id: claim.id, p_channels: channels });
        if (finishError) bump(out.skipped, 'receipt_not_saved');
    }
    out.failedStages = Object.keys(byStage).filter((stage) => byStage[stage].failed > 0 && byStage[stage].sent === 0);
    return out;
}

const NOT_SENT = 'not sent';

/** What became of the phone alert. No device, or alerts off, is not a failure. */
export function phoneAlertResult(push) {
    if (push?.sent || (push?.outboxId && !push.skipped)) return 'sent';
    return `${NOT_SENT}: ${String(push?.reason || 'no phone alert').slice(0, 120)}`;
}

async function attempt(send) {
    try {
        const res = await send();
        return res?.ok ? 'sent' : `failed: ${String(res?.error || res?.refused || 'refused').slice(0, 160)}`;
    } catch (e) {
        return `failed: ${String(e?.message || e).slice(0, 160)}`;
    }
}
