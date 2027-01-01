/**
 * Tells a Facebook signup what to verify before the free 25 chips are paid
 * (Dan, 2026-12-31): "they have to verify there email and phone number before
 * they get the free chips, make sure that is checked and notification sent."
 *
 * Facebook lets a person skip sharing the email, so an account can have none.
 * The database decides who is waiting and on what
 * (fn_signup_chips_waiting_on_verification) and refuses to pay until it is done
 * (fn_ca_signup_bonus answers 'email_not_verified'). This only tells them: one
 * bell notice that also rings the phone, 15 minutes after signing up, once ever.
 * The receipt is low_chip_notices, stage verify_for_chips (promoLimit.mjs).
 * The bell alone reached nobody (2026-12-31: 29 told, 0 with phone alerts on, 1 back
 * since), so chipsWaitingEmail.mjs emails whoever still needs only the phone step.
 *
 * It rides /api/messenger/dispatch-scheduled, which runs every minute.
 */
import { isRealHumanSignup } from '../acquisition/ownerNewUserAlert.mjs';
import { rangPhone } from './promoLimit.mjs';

export const VERIFY_FOR_CHIPS_STAGE = 'verify_for_chips';
export const VERIFY_PAGE = '/hub/verify-phone';
export const verifyForChipsKey = (userId) => `verify-for-chips:${userId}`;

export function verifyForChipsCopy({ needsEmail, needsPhone }) {
    const what = needsEmail && needsPhone ? 'Email And Phone Number' : needsEmail ? 'Email' : 'Phone Number';
    return {
        title: `Verify Your ${what} To Get 25 Free Chips`,
        body: needsEmail && needsPhone
            ? 'Your 25 Chip Bonus Is Waiting. Verify Your Phone Number, Then Your Email, And We Add The Chips To Your Wallet.'
            : needsEmail
                ? 'Your Phone Number Is Verified. Verify Your Email And We Add Your 25 Chip Bonus To Your Wallet.'
                : 'Your 25 Chip Bonus Is Waiting. Verify Your Phone Number And We Add The Chips To Your Wallet.',
    };
}

export async function runVerifyForChips(sb, { push, notify, limit = 10, deadline = Infinity }) {
    const out = { due: 0, told: 0, phones: 0, skipped: 0, blocked: 0, held: 0, failed: 0 };
    const { data, error } = await sb.rpc('fn_signup_chips_waiting_on_verification', { p_limit: 50 });
    if (error) throw new Error(`fn_signup_chips_waiting_on_verification: ${error.message}`);
    const people = data || [];
    out.due = people.length;
    for (const person of people) {
        if (out.told >= limit || Date.now() >= deadline) break;
        const userId = person.user_id;
        try {
            const { data: auth, error: authError } = await sb.auth.admin.getUserById(userId);
            if (authError || !auth?.user) throw new Error(`auth: ${authError?.message || 'no such user'}`);
            if (!isRealHumanSignup(auth.user)) { out.skipped++; continue; }
            const copy = verifyForChipsCopy({ needsEmail: person.needs_email === true, needsPhone: person.needs_phone === true });
            const sent = await push(verifyForChipsKey(userId), userId, async () => {
                const bell = await notify(sb, {
                    userId, type: 'bonus', ...copy, url: VERIFY_PAGE,
                    tag: `verify-for-chips:${userId}`, data: { source: VERIFY_FOR_CHIPS_STAGE },
                });
                if (rangPhone(bell)) out.phones++;
                return bell?.ok ? { ok: true } : { ok: false, error: 'the notice was not written' };
            }, { email: auth.user.email });
            if (sent.held) out.held++;
            else if (sent.blocked) out.blocked++;
            else if (sent.ok) out.told++;
            else out.failed++;
        } catch (e) {
            out.failed++;
            console.error('[verify-for-chips]', String(e?.message || e));
        }
    }
    return out;
}
