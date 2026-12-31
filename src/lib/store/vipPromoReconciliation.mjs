/**
 * VIP PAID-INVOICE PROMO RECONCILIATION (2026-12-15)
 *
 * Pure, read-only reconciliation contract that compares paid Stripe VIP
 * invoices (intro $1 subscriptions and recurring $20/$200 renewals) against
 * recorded rows in `vip_signup_promo_awards` and `vip_renewal_promo_awards`.
 *
 * Surfaces any paid invoice whose promo award was missed (e.g. a dropped
 * webhook or failed grant) so operators can investigate without mutating data.
 */
import { VIP_SIGNUP_PROMO } from './vipSignupPromo.mjs';

function paidInvoice(inv) {
    return inv?.paid === true && !inv.refunded && !inv.disputed &&
        !inv.charge?.refunded && !inv.charge?.disputed && !(inv.charge?.amount_refunded > 0) &&
        (inv.amount_paid == null || inv.amount_paid > 0);
}

export function findMissingVipPromoAwards({
    paidIntroInvoices = [],
    paidRenewalInvoices = [],
    signupAwards = [],
    renewalAwards = [],
} = {}) {
    const signupByInvoice = new Set(
        (signupAwards || [])
            .map((row) => String(row?.stripe_invoice_id || '').trim())
            .filter(Boolean)
    );
    const renewalByInvoice = new Set(
        (renewalAwards || [])
            .map((row) => String(row?.stripe_invoice_id || '').trim())
            .filter(Boolean)
    );

    const missingIntro = (paidIntroInvoices || []).filter((inv) => {
        const id = String(inv?.id || inv?.stripe_invoice_id || '').trim();
        if (!id || !paidInvoice(inv)) return false;
        return !signupByInvoice.has(id);
    });

    const missingRenewal = (paidRenewalInvoices || []).filter((inv) => {
        const id = String(inv?.id || inv?.stripe_invoice_id || '').trim();
        if (!id || !paidInvoice(inv)) return false;
        return !renewalByInvoice.has(id);
    });

    return {
        ok: missingIntro.length === 0 && missingRenewal.length === 0,
        missingIntro,
        missingRenewal,
        checkedIntro: paidIntroInvoices.length,
        checkedRenewal: paidRenewalInvoices.length,
    };
}

// Paid, or waiting on a step the player is already asked to take.
const SETTLED = new Set(['granted', 'awarded', 'phone_not_verified', 'waiting_for_club_join']);

/** Every other answer is money taken and a reward not delivered. */
const isUnpaid = (status) => !SETTLED.has(status);

/**
 * Until 2026-12-18 this counted only the literal status 'failed', which the
 * signup award never writes, so Capalot's 'existing_player' refusal was
 * invisible in the daily digest.
 */
export function summarizeFailedVipPromoAwards({ signupAwards = [], renewalAwards = [] } = {}) {
    const failedSignup = (signupAwards || []).filter(
        (row) => !row?.reversed_at && (!['granted','awarded'].includes(row?.diamonds_status) ||
            isUnpaid(row?.chips_status) || ('diamonds' in row && row.diamonds !== 500) ||
            (['granted','awarded'].includes(row.chips_status) && 'chips_detail' in row &&
                row.chips_detail?.amount !== 25))
    );
    const failedRenewal = (renewalAwards || []).filter(
        (row) => !row?.reversed_at && (isUnpaid(row?.status) ||
            ('diamonds' in row && row.diamonds !== 500) || ('chips' in row && Number(row.chips) !== VIP_SIGNUP_PROMO.renewalChips))
    );
    return {
        ok: failedSignup.length === 0 && failedRenewal.length === 0,
        failedSignup,
        failedRenewal,
        failedTotal: failedSignup.length + failedRenewal.length,
    };
}
