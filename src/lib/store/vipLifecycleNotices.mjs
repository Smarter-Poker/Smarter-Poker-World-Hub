/**
 * VIP LIFECYCLE NOTICES: what a Card member is told after signup.
 *
 * Four notices, all driven by signed Stripe webhook events (no schedule):
 *   1. intro confirmation  - the $1 first invoice was paid: what was charged
 *      today, what renews, when, and how to cancel;
 *   2. first renewal reminder - Stripe's `invoice.upcoming` before the first
 *      full-price invoice of a $1 subscription;
 *   3. renewal reward - settled awards for a paid renewal;
 *   4. payment failed - a renewal invoice was not paid.
 *
 * Every figure and date is read from the Stripe objects of the event, never
 * from a constant, so a notice cannot state one amount while Stripe charges
 * another. A builder returns null whenever the objects are not exactly the
 * case the notice was written for.
 *
 * Exactly once: each notice has a dedupe key. The in-app `notifications` row
 * carrying that key is written BEFORE the email is attempted and is the
 * durable record; the same key is the email provider's Idempotency-Key.
 * Delivery never throws: a notice must not be able to fail the webhook that
 * settles the membership.
 */
import { VIP_SIGNUP_PROMO } from './vipSignupPromo.mjs';
import { vipCancellationReceipt } from './vipCancelTerms.mjs';
import { createHash } from 'node:crypto';
import { isFullPriceVipCharge, isSettledVipAward, vipPaymentModeMatches } from './vipPromoAwards.mjs';
import { VIP_INTRO_OFFER } from './vipIntroOffer.mjs';
import { VIP_PAYMENT_FAILED_COPY } from './vipPaymentFailedCopy.mjs';
import { KINGS_CLUB_ID } from '../welcomeBack/run.mjs';

export const VIP_NOTICE_TYPES = Object.freeze({
    introConfirmation: 'vip_intro_confirmation',
    firstRenewalReminder: 'vip_first_renewal_reminder',
    renewalReward: 'vip_renewal_reward',
    paymentFailed: 'vip_payment_failed',
});

export const VIP_MANAGE_PATH = '/hub/vip-membership/manage';
export const VIP_MANAGE_URL = `https://smarter.poker${VIP_MANAGE_PATH}`;
export const VIP_YEARLY_PITCH =
    '$200/Year Is Two Months Free Versus Monthly. After Your First Renewal You Can Switch To Yearly.';
export const VIP_PAYMENT_FAILED_DM_TEXT =
    `Your VIP Renewal Did Not Go Through. VIP Access Is Paused Until Your Card Is Updated. Tap Below To Update Your Card In Your VIP Command Center And Unlock This Month's 25 Promo Chips And 500 Diamonds:\n${VIP_MANAGE_URL}`;

const SUPPORT_USER_ID = '7f5b582a-b07e-40c6-81cc-35fbfd74b885';

const NOTICE_TIME_ZONE = 'America/Chicago';

function objectId(value) {
    if (typeof value === 'string') return value.trim() || null;
    if (value && typeof value.id === 'string') return value.id.trim() || null;
    return null;
}

function positiveCents(value) {
    const cents = Number(value);
    return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

/** "$1", "$20", "$19.99". Null for anything that is not a positive whole cent amount. */
export function formatNoticeUsd(value) {
    const cents = positiveCents(value);
    if (cents === null) return null;
    return cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`;
}

/** Stripe epoch seconds as "December 27, 2026". Null when it is not a real instant. */
export function formatNoticeDate(seconds) {
    const value = Number(seconds);
    if (!Number.isSafeInteger(value) || value <= 0) return null;
    const date = new Date(value * 1000);
    if (!Number.isFinite(date.getTime())) return null;
    return date.toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        timeZone: NOTICE_TIME_ZONE,
    });
}

function singleRecurringPrice(subscription) {
    const items = Array.isArray(subscription?.items?.data) ? subscription.items.data : [];
    if (items.length !== 1) return null;
    const price = items[0]?.price;
    const cents = positiveCents(price?.unit_amount);
    if (!cents || price?.currency !== 'usd') return null;
    return { cents, interval: price?.recurring?.interval || null };
}

function isIntroSubscription(subscription) {
    return subscription?.metadata?.vip_intro_offer === VIP_INTRO_OFFER.metadataValue;
}

function emailHtml({ headline, lines, ctaLabel, ctaUrl, finePrint }) {
    const paragraphs = lines
        .map((line) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#e8edf5;">${line}</p>`)
        .join('');
    return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${headline}</title></head>
<body style="margin:0;padding:0;background:#05070c;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#05070c;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#0d131d;border:1px solid #2b3a52;border-radius:14px;">
<tr><td style="padding:22px 26px;border-bottom:1px solid #2b3a52;font-size:13px;letter-spacing:2px;color:#86daff;font-weight:700;">SMARTER.POKER VIP</td></tr>
<tr><td style="padding:26px;">
<h1 style="margin:0 0 18px;font-size:22px;line-height:1.3;color:#ffffff;">${headline}</h1>
${paragraphs}
<p style="margin:22px 0 6px;"><a href="${ctaUrl}" style="display:inline-block;padding:13px 26px;background:#0954b6;color:#ffffff;text-decoration:none;border-radius:999px;font-size:15px;font-weight:700;">${ctaLabel}</a></p>
</td></tr>
<tr><td style="padding:18px 26px;border-top:1px solid #2b3a52;font-size:12px;line-height:1.6;color:#8f9bb0;">${finePrint}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

function emailText({ headline, lines, ctaLabel, ctaUrl, finePrint }) {
    return [headline, '', ...lines, '', `${ctaLabel}: ${ctaUrl}`, '', finePrint].join('\n');
}

function composeNotice({ type, dedupeKey, title, message, headline, lines, ctaLabel, finePrint, data }) {
    const email = { headline, lines, ctaLabel, ctaUrl: VIP_MANAGE_URL, finePrint };
    return {
        type,
        dedupeKey,
        title,
        message,
        link: VIP_MANAGE_PATH,
        data,
        email: {
            subject: headline,
            html: emailHtml(email),
            text: emailText(email),
        },
    };
}

const FINE_PRINT =
    'You Are Receiving This Billing Notice Because Of Your Smarter.Poker VIP Card Subscription. Manage It, Or Cancel It Anytime After The First 10 Days Of Activation, At smarter.poker/hub/vip-membership/manage.';

/**
 * Notice 1. The first invoice of a $1 subscription was paid.
 * `invoice` is the signed `invoice.payment_succeeded` object.
 */
export function buildVipIntroConfirmationNotice({ subscription, invoice, tier, status, award } = {}) {
    const subscriptionId = objectId(subscription);
    const price = singleRecurringPrice(subscription);
    const charged = formatNoticeUsd(invoice?.amount_paid);
    const renewalDate = formatNoticeDate(subscription?.current_period_end);
    if (!subscriptionId
        || status !== 'active'
        || tier !== VIP_INTRO_OFFER.plan
        || !isIntroSubscription(subscription)
        || objectId(invoice?.subscription) !== subscriptionId
        || !isSettledVipAward('signup', award)
        || invoice?.paid !== true
        || invoice?.billing_reason !== 'subscription_create'
        || Number(invoice?.amount_paid) !== VIP_INTRO_OFFER.firstPeriodCents
        || !price
        || price.interval !== VIP_INTRO_OFFER.interval
        || !charged
        || !renewalDate) {
        return null;
    }
    const regular = formatNoticeUsd(price.cents);
    const chips = award.chips === 25 ? '25 Chips Posted.'
        : award.chips_status === 'phone_not_verified' ? 'Verify Your Phone For Your 25 Signup Chips.'
        : award.chips_status === 'waiting_for_club_join' ? 'Finish Joining Your Invited Club For Your 25 Signup Chips.'
        : 'Signup Chips Were Not Added. Contact VIP Support For Help.';
    const receipt = '500 Diamonds Posted. ' + chips;
    const ending = subscription.cancel_at_period_end === true;
    const terms = ending
        ? `Your Membership Is Set To End On ${renewalDate}. You Will Not Be Charged Again.`
        : `Then ${regular} On ${renewalDate} And Every Month After Until You Cancel.`;
    return composeNotice({
        type: VIP_NOTICE_TYPES.introConfirmation,
        dedupeKey: `${VIP_NOTICE_TYPES.introConfirmation}:${subscriptionId}`,
        title: 'Welcome To VIP',
        message: `${charged} Charged Today. ${terms}${ending ? '' : ' Cancel Anytime After The First 10 Days Of Activation.'} ${receipt}`,
        headline: `Welcome To VIP: ${charged} Charged Today`,
        lines: [
            `Your Card Was Charged ${charged} Today For Your First Month Of Smarter.Poker VIP.`,
            receipt,
            terms,
            ...(ending ? [] : [
                'Each Paid Renewal Includes 25 Promo Chips, 500 Diamonds And A Month Of VIP.',
                'Cancel From Your VIP Command Center Anytime After The First 10 Days Of Activation. Your Access Continues Until The End Of The Period You Paid For.',
            ]),
        ],
        ctaLabel: ending ? 'View VIP Benefits' : 'Manage Or Cancel VIP',
        finePrint: FINE_PRINT,
        data: {
            source: 'vip_lifecycle',
            charged_cents: Number(invoice.amount_paid),
            renewal_cents: ending ? null : price.cents,
            renewal_at: Number(subscription.current_period_end),
        },
    });
}

/**
 * Notice 2. Stripe announced the next invoice of a $1 subscription whose only
 * invoice so far is the $1 one, so the announced invoice is the first
 * full-price charge. `upcomingInvoice` is the signed `invoice.upcoming`
 * object; `subscription.latest_invoice` must be expanded.
 */
export function buildVipFirstRenewalReminderNotice({ subscription, upcomingInvoice, tier, userId } = {}) {
    const subscriptionId = objectId(subscription);
    const latestInvoice = subscription?.latest_invoice;
    const price = singleRecurringPrice(subscription);
    const amountDue = positiveCents(upcomingInvoice?.amount_due);
    const renewalDate = formatNoticeDate(subscription?.current_period_end);
    if (!subscriptionId
        || subscription?.status !== 'active'
        || subscription?.cancel_at_period_end !== false
        || subscription.cancel_at != null
        || subscription.pause_collection != null
        || subscription.metadata?.type !== 'subscription'
        || subscription.metadata?.venue_id
        || tier !== VIP_INTRO_OFFER.plan
        || !isIntroSubscription(subscription)
        || !userId
        || subscription?.metadata?.user_id !== userId
        || objectId(upcomingInvoice?.subscription) !== subscriptionId
        || !objectId(subscription.customer)
        || objectId(upcomingInvoice?.customer) !== objectId(subscription.customer)
        || upcomingInvoice.currency !== 'usd'
        || !latestInvoice
        || typeof latestInvoice !== 'object'
        || !objectId(latestInvoice)
        || objectId(latestInvoice.subscription) !== subscriptionId
        || objectId(latestInvoice.customer) !== objectId(subscription.customer)
        || latestInvoice.status !== 'paid' || latestInvoice.paid !== true
        || latestInvoice.currency !== 'usd'
        || latestInvoice.billing_reason !== 'subscription_create'
        || Number(latestInvoice.amount_paid) !== VIP_INTRO_OFFER.firstPeriodCents
        || !price
        || price.interval !== VIP_INTRO_OFFER.interval
        || !amountDue
        || amountDue !== price.cents
        || !renewalDate) {
        return null;
    }
    const amount = formatNoticeUsd(amountDue);
    return composeNotice({
        type: VIP_NOTICE_TYPES.firstRenewalReminder,
        dedupeKey: `${VIP_NOTICE_TYPES.firstRenewalReminder}:${subscriptionId}:${Number(subscription.current_period_end)}`,
        title: 'Your VIP Renews Soon',
        message: `${amount} On ${renewalDate}. Includes 25 Promo Chips, 500 Diamonds And A Month Of VIP. Cancel Anytime.`,
        headline: `Your VIP Renews Soon: ${amount} On ${renewalDate}`,
        lines: [
            `Your $1 First Month Ends Soon. Your Card Will Be Charged ${amount} On ${renewalDate}, And ${amount} Every Month After Until You Cancel.`,
            'Each Paid Renewal Includes 25 Promo Chips, 500 Diamonds And A Month Of VIP.',
            'Cancel Anytime Before That Date And You Will Not Be Charged. Your Access Continues Until The End Of The Period You Paid For.',
            VIP_YEARLY_PITCH,
        ],
        ctaLabel: 'Manage Or Cancel VIP',
        finePrint: FINE_PRINT,
        data: {
            source: 'vip_lifecycle',
            renewal_cents: amountDue,
            renewal_at: Number(subscription.current_period_end),
        },
    });
}

// The success of a payment alone does not prove either award posted.
export function buildVipRenewalRewardNotice({ subscription, invoice, tier, status, award } = {}) {
    if (!isSettledVipAward('renewal', award)) return null;
    const subscriptionId = objectId(subscription);
    const invoiceId = objectId(invoice);
    const amount = formatNoticeUsd(invoice?.amount_paid);
    if (!subscriptionId
        || !invoiceId
        || status !== 'active'
        || objectId(invoice?.subscription) !== subscriptionId
        || !isFullPriceVipCharge(subscription, invoice, tier)
        || invoice?.paid !== true
        || !amount) {
        return null;
    }
    const nextDate = formatNoticeDate(subscription?.current_period_end);
    const first = invoice.billing_reason === 'subscription_create';
    const event = first ? 'VIP Started' : 'VIP Renewed';
    const title = award.amount === VIP_SIGNUP_PROMO.renewalChips
        ? `${event}: +25 Promo Chips & +500 Diamonds`
        : `${event}: +500 Diamonds`;
    const receipt = award.amount === VIP_SIGNUP_PROMO.renewalChips
        ? '25 Promo Chips And 500 Diamonds Have Been Credited To Your Account.'
        : '500 Diamonds Posted. Promo Chips Were Not Added. Contact VIP Support For Help.';
    const nextLine = subscription.cancel_at_period_end === true || subscription.cancel_at != null
        ? 'Your Card Subscription Is Scheduled To End And Will Not Renew.'
        : nextDate
          ? `Your Next Renewal Is Scheduled For ${nextDate}.`
          : 'You Can Manage Your Plan Anytime In The VIP Command Center.';
    return composeNotice({
        type: VIP_NOTICE_TYPES.renewalReward,
        dedupeKey: `${VIP_NOTICE_TYPES.renewalReward}:${invoiceId}`,
        title,
        message: `Your ${amount} VIP ${first ? 'Payment' : 'Renewal'} Went Through. ${receipt}`,
        headline: title,
        lines: [
            `Your ${amount} Smarter.Poker VIP ${first ? 'Payment' : 'Renewal Payment'} Went Through.`,
            receipt,
            nextLine,
        ],
        ctaLabel: 'Open VIP Command Center',
        finePrint: FINE_PRINT,
        data: {
            source: 'vip_lifecycle',
            tier: tier || null,
            amount_paid_cents: Number(invoice.amount_paid),
            renewal_promo_chips: award.amount,
            renewal_diamonds: award.diamonds,
        },
    });
}

/**
 * Payment-failed notice: sent once per unpaid renewal invoice, even if Stripe
 * retries it.
 */
export function buildVipPaymentFailedNotice({ subscription, invoice, status } = {}) {
    const subscriptionId = objectId(subscription);
    const invoiceId = objectId(invoice);
    const amount = formatNoticeUsd(invoice?.amount_due);
    if (!subscriptionId
        || !invoiceId
        || !['past_due', 'unpaid'].includes(status)
        // Failed attempts can arrive after a later invoice is past due.
        // The member can act only on the current, still-open invoice.
        || objectId(subscription.latest_invoice) !== invoiceId
        || !vipPaymentModeMatches(subscription, invoice)
        || !objectId(subscription.customer) || objectId(invoice?.customer) !== objectId(subscription.customer)
        || invoice?.currency !== 'usd' || invoice.status !== 'open'
        || objectId(invoice?.subscription) !== subscriptionId
        || invoice?.billing_reason !== 'subscription_cycle'
        || invoice?.paid !== false
        || !amount) {
        return null;
    }
    const retryDate = formatNoticeDate(invoice?.next_payment_attempt);
    const retryLine = retryDate
        ? `The Card Will Be Tried Again On ${retryDate}.`
        : 'No Further Automatic Attempt Is Scheduled.';
    return composeNotice({
        type: VIP_NOTICE_TYPES.paymentFailed,
        dedupeKey: `${VIP_NOTICE_TYPES.paymentFailed}:${invoiceId}`,
        title: 'VIP Payment Failed',
        message: `Your ${amount} VIP Renewal Did Not Go Through. ${VIP_PAYMENT_FAILED_COPY.accessOff} Update Your Card To Get VIP Back, With This Month's 25 Promo Chips And 500 Diamonds.`,
        headline: `Your ${amount} VIP Renewal Did Not Go Through`,
        lines: [
            `We Could Not Charge Your Card ${amount} For Your Smarter.Poker VIP Renewal. ${VIP_PAYMENT_FAILED_COPY.accessOff}`,
            retryLine,
            "Choose Update Card In Your VIP Command Center And Check Your Open Invoice. A Paid Renewal Includes 25 Promo Chips And 500 Diamonds. Do Not Start Another Signup.",
        ],
        ctaLabel: VIP_PAYMENT_FAILED_COPY.cta,
        finePrint: FINE_PRINT,
        data: {
            source: 'vip_lifecycle',
            amount_due_cents: Number(invoice.amount_due),
            next_attempt_at: retryDate ? Number(invoice.next_payment_attempt) : null,
        },
    });
}

async function readMemberEmail(supabase, userId) {
    const { data, error } = await supabase
        .from('profiles')
        .select('email')
        .eq('id', userId)
        .maybeSingle();
    if (!error && typeof data?.email === 'string' && data.email.trim()) return data.email.trim();
    try {
        const result = await supabase.auth?.admin?.getUserById?.(userId);
        const email = result?.data?.user?.email;
        return typeof email === 'string' && email.trim() ? email.trim() : null;
    } catch {
        return null;
    }
}

// Reuse notifications' UUID primary key as a concurrent delivery guard.
// UUIDv8, derived from this recipient and this server-owned event. Neither
// the public row nor the push payload needs a Stripe identifier.
function noticeRowId(userId, key) {
    const bytes = createHash('sha256').update(JSON.stringify(['vip_lifecycle', userId, key])).digest();
    bytes[6] = (bytes[6] & 0x0f) | 0x80;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = bytes.toString('hex', 0, 16);
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export function createVipPaymentFailedPushSender(enqueuePushFn) {
    return async ({ supabase, userId, notice }) => {
        if (typeof enqueuePushFn !== 'function') {
            return { ok: false, skipped: true, reason: 'push_sender_unavailable' };
        }
        const push = await enqueuePushFn(supabase, {
            userId,
            title: notice.title,
            body: notice.message,
            url: notice.link || VIP_MANAGE_PATH,
            event: notice.type,
            tag: `${VIP_NOTICE_TYPES.paymentFailed}:${userId}`,
            data: { source: 'vip_lifecycle', type: notice.type },
        });
        return {
            ok: Boolean(push?.sent || push?.outboxId),
            sent: Boolean(push?.sent),
            outboxId: push?.outboxId || null,
            skipped: Boolean(push?.skipped),
            reason: push?.reason || null,
        };
    };
}

async function resolveDefaultPaymentFailedPushSender() {
    try {
        const mod = await import('../push/push-enqueue');
        const fn = mod?.enqueuePush || mod?.default?.enqueuePush;
        return typeof fn === 'function' ? createVipPaymentFailedPushSender(fn) : null;
    } catch {
        return null;
    }
}

export async function sendVipPaymentFailedMessengerDm({ supabase, userId, content = VIP_PAYMENT_FAILED_DM_TEXT } = {}) {
    if (!supabase || !userId || typeof supabase.rpc !== 'function') {
        return { ok: false, skipped: true, reason: 'rpc_unavailable' };
    }
    const { data: club, error: clubError } = await supabase
        .from('clubs')
        .select('owner_id')
        .eq('id', KINGS_CLUB_ID)
        .limit(1)
        .maybeSingle();
    if (!clubError && club?.owner_id) {
        const clubRes = await supabase.rpc('fn_send_club_welcome_text', {
            p_club: KINGS_CLUB_ID,
            p_recipient: userId,
            p_sender: club.owner_id,
            p_content: content,
            p_revision: 1,
            p_kind: VIP_NOTICE_TYPES.paymentFailed,
        });
        if (clubRes?.error) {
            return { ok: false, error: clubRes.error.message };
        }
        if (clubRes?.data?.status === 'sent') {
            return { ok: true, sender: 'kings_club_owner' };
        }
        if (clubRes?.data?.status && clubRes.data.status !== 'cancelled') {
            return { ok: false, reason: clubRes.data.status };
        }
    }

    const { data: blocks, error: blockError } = await supabase
        .from('messenger_blocked')
        .select('blocker_id')
        .or(`and(blocker_id.eq.${userId},blocked_id.eq.${SUPPORT_USER_ID}),and(blocker_id.eq.${SUPPORT_USER_ID},blocked_id.eq.${userId})`)
        .limit(1);
    if (blockError) return { ok: false, error: blockError.message };
    if (Array.isArray(blocks) && blocks.length > 0) {
        return { ok: false, skipped: true, reason: 'blocked' };
    }

    const thread = await supabase.rpc('fn_get_or_create_conversation', {
        p_user_id: SUPPORT_USER_ID,
        p_other_user_id: userId,
    });
    if (thread?.error || !thread?.data?.conversation_id) {
        return { ok: false, error: thread?.error?.message || 'no_conversation' };
    }
    const { error: msgError } = await supabase.from('social_messages').insert({
        conversation_id: thread.data.conversation_id,
        sender_id: SUPPORT_USER_ID,
        content,
        message_type: 'text',
        media_metadata: { welcome_kind: VIP_NOTICE_TYPES.paymentFailed },
    });
    return msgError ? { ok: false, error: msgError.message } : { ok: true, sender: 'support' };
}

/**
 * Record the notice once and email it once (plus Mobile/Web Push and Messenger DM
 * for paymentFailed notices). Resolves to one of:
 *   'sent'            in-app row written and email accepted by the provider
 *   'recorded'        in-app row written, email not sent (reason in the row)
 *   'duplicate'       this dedupe key was already recorded; nothing done
 *   'ledger_failed'   the record could not be read or written; nothing sent
 * Never throws.
 */
export async function deliverVipLifecycleNotice({
    supabase,
    userId,
    notice,
    sendEmail,
    sendPush,
    sendMessengerDm,
    log = () => {},
} = {}) {
    try {
        if (!supabase || !userId || !notice?.dedupeKey || typeof sendEmail !== 'function') {
            return 'ledger_failed';
        }
        const rowId = noticeRowId(userId, notice.dedupeKey);
        // Also recognize legacy records which used the provider key directly.
        const { data: existing, error: existingError } = await supabase
            .from('notifications')
            .select('id')
            .eq('user_id', userId)
            .eq('type', notice.type)
            .in('data->>dedupe_key', [notice.dedupeKey, rowId])
            .limit(1);
        if (existingError || !Array.isArray(existing)) {
            log(`[vip-notice] ${notice.type} ledger read failed: ${existingError?.message || 'no rows'}`);
            return 'ledger_failed';
        }
        if (existing.length) return 'duplicate';

        const isPaymentFailed = notice.type === VIP_NOTICE_TYPES.paymentFailed;
        const pushSender =
            isPaymentFailed && sendPush !== false
                ? typeof sendPush === 'function'
                    ? sendPush
                    : typeof supabase?.rpc === 'function'
                      ? await resolveDefaultPaymentFailedPushSender()
                      : null
                : null;
        const dmSender =
            isPaymentFailed && sendMessengerDm !== false
                ? typeof sendMessengerDm === 'function'
                    ? sendMessengerDm
                    : typeof supabase?.rpc === 'function'
                      ? sendVipPaymentFailedMessengerDm
                      : null
                : null;

        const initialData = {
            ...notice.data,
            dedupe_key: rowId,
            email: 'pending',
            ...(pushSender ? { _push: 'inline' } : {}),
        };

        const { data: inserted, error: insertError } = await supabase
            .from('notifications')
            .insert({
                id: rowId,
                user_id: userId,
                type: notice.type,
                title: notice.title,
                message: notice.message,
                link: notice.link,
                data: initialData,
            })
            .select('id')
            .maybeSingle();
        if (insertError?.code === '23505' && insertError.message?.includes('notifications_pkey')) {
            return 'duplicate';
        }
        if (insertError || !inserted?.id) {
            log(`[vip-notice] ${notice.type} ledger write failed: ${insertError?.message || 'no row'}`);
            return 'ledger_failed';
        }

        const to = await readMemberEmail(supabase, userId);
        const result = to
            ? await sendEmail({
                to,
                subject: notice.email.subject,
                html: notice.email.html,
                text: notice.email.text,
                idempotencyKey: notice.dedupeKey,
            })
            : { ok: false, error: 'no_email_on_file' };
        const emailState = result?.ok ? 'sent' : `failed:${String(result?.error || 'unknown').slice(0, 80)}`;
        if (!result?.ok) log(`[vip-notice] ${notice.type} email not sent: ${emailState}`);

        const extraChannelStates = {};
        if (pushSender) {
            try {
                const pushRes = await pushSender({
                    supabase,
                    userId,
                    notice,
                    dedupeKey: notice.dedupeKey,
                    rowId,
                });
                extraChannelStates.push = pushRes?.sent
                    ? 'sent'
                    : pushRes?.ok
                      ? 'queued'
                      : pushRes?.skipped
                        ? `skipped:${String(pushRes?.reason || 'skipped').slice(0, 60)}`
                        : `failed:${String(pushRes?.error || pushRes?.reason || 'unknown').slice(0, 80)}`;
            } catch (pushErr) {
                extraChannelStates.push = `failed:${String(pushErr?.message || pushErr).slice(0, 80)}`;
                log(`[vip-notice] ${notice.type} push failed: ${extraChannelStates.push}`);
            }
        }
        if (dmSender) {
            try {
                const dmRes = await dmSender({
                    supabase,
                    userId,
                    notice,
                    content: VIP_PAYMENT_FAILED_DM_TEXT,
                    dedupeKey: notice.dedupeKey,
                });
                extraChannelStates.messenger = dmRes?.ok
                    ? 'sent'
                    : dmRes?.skipped
                      ? `skipped:${String(dmRes?.reason || 'skipped').slice(0, 60)}`
                      : `failed:${String(dmRes?.error || dmRes?.reason || 'unknown').slice(0, 80)}`;
            } catch (dmErr) {
                extraChannelStates.messenger = `failed:${String(dmErr?.message || dmErr).slice(0, 80)}`;
                log(`[vip-notice] ${notice.type} messenger DM failed: ${extraChannelStates.messenger}`);
            }
        }

        try {
            const { error: stateError } = await supabase
                .from('notifications')
                .update({
                    data: {
                        ...notice.data,
                        dedupe_key: rowId,
                        email: emailState,
                        ...(pushSender ? { _push: 'inline' } : {}),
                        ...extraChannelStates,
                    },
                })
                .eq('id', inserted.id);
            if (stateError) log(`[vip-notice] ${notice.type} email state not recorded: ${stateError.message}`);
        } catch (stateError) {
            log(`[vip-notice] ${notice.type} email state not recorded: ${stateError?.message || stateError}`);
        }
        return result?.ok ? 'sent' : 'recorded';
    } catch (error) {
        log(`[vip-notice] ${notice?.type || 'unknown'} delivery failed: ${error?.message || error}`);
        return 'ledger_failed';
    }
}

// Both the verified cancel response and the signed subscription update can
// arrive first. Stripe's cancellation instant distinguishes a later re-cancel
// in the same term. Never expose the provider key or the member's reason.
export async function recordVipCancellation(supabase, userId, subscription) {
    if (!userId || !subscription?.id || subscription.cancel_at_period_end !== true) return null;
    try {
        const paid = ['active', 'trialing'].includes(subscription.status);
        const end = subscription.current_period_end;
        const term = Number.isSafeInteger(end) && end > 0 ? new Date(end * 1000).toISOString() : null;
        const receipt = vipCancellationReceipt({
            cancelAtPeriodEnd: true, isVip: paid, paymentDue: !paid, currentPeriodEnd: term,
        });
        const id = noticeRowId(userId, ['cancel', subscription.id, subscription.canceled_at || end]);
        const { data, error } = await supabase.from('notifications').insert({
            id, user_id: userId, type: 'vip_cancellation_confirmed', ...receipt,
            link: VIP_MANAGE_PATH, data: { dedupe_key: id, period_end: term },
        }).select('id').maybeSingle();
        if (error?.code === '23505' && error.message?.includes('notifications_pkey')) return 'duplicate';
        if (error || data?.id !== id) throw new Error('Unconfirmed VIP Cancellation Notice');
        return 'recorded';
    } catch {
        console.warn('[vip-notice] cancellation receipt could not be recorded');
        return 'ledger_failed';
    }
}
