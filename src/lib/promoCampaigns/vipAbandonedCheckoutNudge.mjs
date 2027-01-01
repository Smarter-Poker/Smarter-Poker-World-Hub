/**
 * Once-ever recovery nudge when an unpaid $1 first-month VIP Checkout Session
 * expires or fails async payment (pages/api/store/webhooks/stripe.js -> handleCheckoutExpired).
 *
 * Reassures the player that no charge was made and lets them retry anytime with
 * Apple Pay, Google Pay, Cash App Pay, Link or another card.
 *
 * Enforces:
 *  - Real human check via isRealHumanSignup(authUser, profile)
 *  - Live eligibility check via resolveVipIntroOffer(supabase, authUser) (only sends if eligible === true)
 *  - Player opt-outs and strict once-per-player idempotency via createPromoLimit (fn_promo_message_claim)
 *  - Completely fail-open: never throws, so a webhook can never 500 on a nudge error
 */
import { isRealHumanSignup } from '../acquisition/ownerNewUserAlert.mjs';
import { resolveVipIntroOffer } from '../store/vipIntroEligibility.js';
import { VIP_INTRO_OFFER } from '../store/vipIntroOffer.mjs';
import { VIP_SIGNUP_PROMO, VIP_SIGNUP_PROMO_COPY } from '../store/vipSignupPromo.mjs';
import { KINGS_CLUB_ID } from '../welcomeBack/run.mjs';
import { createPromoLimit } from './promoLimit.mjs';

export const VIP_ABANDONED_CHECKOUT_STAGE = 'vip_checkout_abandoned';
export const VIP_ABANDONED_CHECKOUT_MESSENGER_URL =
    'https://smarter.poker/hub/vip-membership/monthly?entry=vip_checkout_recovery&next=%2Fhub%2Fmessenger';
export const VIP_ABANDONED_CHECKOUT_PUSH_URL =
    '/hub/vip-membership/monthly?entry=vip_checkout_recovery';

const SUPPORT_USER_ID = '7f5b582a-b07e-40c6-81cc-35fbfd74b885';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const INACTIVE_PROFILE_STATUSES = new Set(['banned', 'suspended', 'deleted', 'closed']);

export const vipAbandonedCheckoutKey = (userId) => `vip-checkout-abandoned:${userId}`;

/** True only for an unpaid $1 intro VIP subscription Checkout Session (never Commander). */
export function isAbandonedVipIntroCheckoutSession(session) {
    if (!session || typeof session !== 'object') return false;
    const metadata = session.metadata || {};
    if (String(metadata.venue_id || '').trim()) return false;
    if (session.mode !== 'subscription' || metadata.type !== 'subscription') return false;
    if (metadata.vip_intro_offer !== VIP_INTRO_OFFER.metadataValue) return false;
    if (session.payment_status === 'paid') return false;
    const userId = typeof metadata.user_id === 'string' ? metadata.user_id.trim() : '';
    return UUID_RE.test(userId);
}

/** Pure copy builder for the Messenger DM and push/bell notice (zero em dashes). */
export function vipAbandonedCheckoutCopy() {
    const { priceUsd, chips, diamonds } = VIP_SIGNUP_PROMO;
    const terms = VIP_SIGNUP_PROMO_COPY.renewalDisclosure;
    return {
        title: `$${priceUsd} VIP Ready: No Charge Was Made Earlier`,
        body: `Try Again Anytime With Apple Pay, Google Pay, Cash App Pay, Link Or Another Card For ${chips} Chips + ${diamonds} Diamonds + 1 Month Of VIP.`,
        message: `No Charge Was Made Earlier. Your $${priceUsd} First Month Of VIP (${chips} Chips, ${diamonds} Diamonds And 1 Month Of VIP) Is Unlocked And Ready Whenever You Want To Try Apple Pay, Google Pay, Cash App Pay, Link Or Another Card.\n${VIP_ABANDONED_CHECKOUT_MESSENGER_URL}\n\n${terms}`,
        messengerUrl: VIP_ABANDONED_CHECKOUT_MESSENGER_URL,
        pushUrl: VIP_ABANDONED_CHECKOUT_PUSH_URL,
    };
}

async function sendRecoveryMessengerDm(supabase, userId, content) {
    const { data: club, error: clubErr } = await supabase
        .from('clubs')
        .select('owner_id')
        .eq('id', KINGS_CLUB_ID)
        .limit(1)
        .maybeSingle();
    if (!clubErr && club?.owner_id) {
        const clubSend = await supabase.rpc('fn_send_club_welcome_text', {
            p_club: KINGS_CLUB_ID,
            p_recipient: userId,
            p_sender: club.owner_id,
            p_content: content,
            p_revision: 1,
            p_kind: VIP_ABANDONED_CHECKOUT_STAGE,
        });
        if (clubSend?.error) return clubSend.error.message;
        if (clubSend?.data?.status !== 'cancelled') return clubSend?.data?.status || 'no_answer';
    }

    const { data: blocks, error: blockErr } = await supabase
        .from('messenger_blocked')
        .select('blocker_id')
        .or(`and(blocker_id.eq.${userId},blocked_id.eq.${SUPPORT_USER_ID}),and(blocker_id.eq.${SUPPORT_USER_ID},blocked_id.eq.${userId})`)
        .limit(1);
    if (blockErr) return blockErr.message;
    if (Array.isArray(blocks) && blocks.length > 0) return 'blocked';

    const thread = await supabase.rpc('fn_get_or_create_conversation', {
        p_user_id: SUPPORT_USER_ID,
        p_other_user_id: userId,
    });
    if (thread?.error || !thread?.data?.conversation_id) {
        return thread?.error?.message || 'no_conversation';
    }
    const { error: insertErr } = await supabase.from('social_messages').insert({
        conversation_id: thread.data.conversation_id,
        sender_id: SUPPORT_USER_ID,
        content,
        message_type: 'text',
        media_metadata: { welcome_kind: VIP_ABANDONED_CHECKOUT_STAGE },
    });
    return insertErr ? insertErr.message : 'sent';
}

/**
 * Deliver the once-per-player abandoned $1 VIP checkout recovery nudge.
 * Completely fail-open: never throws.
 */
export async function sendVipAbandonedCheckoutRecoveryNudge(
    supabase,
    {
        userId,
        sessionId = null,
        notifyFn = null,
        resolveOffer = resolveVipIntroOffer,
        createGate = createPromoLimit,
        now = () => new Date(),
    } = {}
) {
    try {
        const cleanUserId = typeof userId === 'string' ? userId.trim() : '';
        if (!supabase || !UUID_RE.test(cleanUserId)) {
            return { sent: false, reason: 'invalid_user' };
        }
        if (typeof supabase?.auth?.admin?.getUserById !== 'function') {
            return { sent: false, reason: 'auth_admin_unavailable' };
        }

        const [authRes, profileRes] = await Promise.all([
            Promise.resolve().then(() => supabase.auth.admin.getUserById(cleanUserId)),
            Promise.resolve().then(() =>
                supabase
                    .from('profiles')
                    .select('id, username, email, is_horse, status')
                    .eq('id', cleanUserId)
                    .maybeSingle()
            ),
        ]);
        const authUser = authRes?.data?.user || null;
        if (authRes?.error || !authUser) {
            return { sent: false, reason: 'auth_user_missing' };
        }
        if (profileRes?.error || !profileRes?.data) {
            return { sent: false, reason: 'profile_missing' };
        }
        const profile = profileRes.data;
        const profileStatus = String(profile.status || '').trim().toLowerCase();
        if (profileStatus && INACTIVE_PROFILE_STATUSES.has(profileStatus)) {
            return { sent: false, reason: 'profile_inactive' };
        }
        if (!isRealHumanSignup(authUser, profile)) {
            return { sent: false, reason: 'not_real_human' };
        }

        const offer = await resolveOffer(supabase, authUser);
        if (offer?.eligible !== true) {
            return { sent: false, reason: offer?.reason || 'not_eligible' };
        }

        let resolvedNotify = typeof notifyFn === 'function' ? notifyFn : null;
        if (!resolvedNotify) {
            try {
                const mod = await import('../notify');
                resolvedNotify = mod?.notify || mod?.default || null;
            } catch {
                resolvedNotify = null;
            }
        }

        const copy = vipAbandonedCheckoutCopy();
        const key = vipAbandonedCheckoutKey(cleanUserId);
        const email = authUser.email || profile.email || undefined;
        const gate = createGate(supabase, {
            ...(resolvedNotify ? { notify: resolvedNotify } : {}),
            now,
        });

        let dmStatus = 'not_run';
        let bellOk = false;
        const gated = await gate.push(
            key,
            cleanUserId,
            async () => {
                dmStatus = await sendRecoveryMessengerDm(supabase, cleanUserId, copy.message).catch(
                    (err) => String(err?.message || err)
                );
                if (dmStatus !== 'sent') {
                    console.warn('[vip-abandoned-checkout-nudge] messenger not sent:', dmStatus);
                }
                if (typeof resolvedNotify === 'function') {
                    const bell = await resolvedNotify(supabase, {
                        userId: cleanUserId,
                        type: 'vip',
                        title: copy.title,
                        body: copy.body,
                        url: copy.pushUrl,
                        tag: key,
                        data: {
                            source: VIP_ABANDONED_CHECKOUT_STAGE,
                            ...(sessionId ? { session_id: String(sessionId).slice(0, 120) } : {}),
                        },
                    });
                    bellOk = Boolean(bell?.ok);
                }
                return bellOk || dmStatus === 'sent'
                    ? { ok: true }
                    : { ok: false, error: 'recovery_delivery_failed' };
            },
            { email }
        );

        if (gated?.alreadySent) {
            return { sent: false, duplicate: true, reason: 'already_sent' };
        }
        if (gated?.blocked) {
            return { sent: false, blocked: true, reason: gated.error || 'blocked' };
        }
        if (gated?.held) {
            return { sent: false, held: true, reason: gated.error || 'held' };
        }
        return {
            sent: Boolean(gated?.ok),
            messaged: dmStatus === 'sent',
            notified: bellOk,
            reason: gated?.ok ? null : gated?.error || 'delivery_failed',
        };
    } catch (error) {
        console.warn(
            '[vip-abandoned-checkout-nudge] recovery nudge failed (non-blocking):',
            error?.message || error
        );
        return { sent: false, reason: 'exception' };
    }
}
