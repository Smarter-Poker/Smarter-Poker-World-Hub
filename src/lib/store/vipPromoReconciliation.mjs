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
        if (!id || inv?.paid !== true) return false;
        return !signupByInvoice.has(id);
    });

    const missingRenewal = (paidRenewalInvoices || []).filter((inv) => {
        const id = String(inv?.id || inv?.stripe_invoice_id || '').trim();
        if (!id || inv?.paid !== true) return false;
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

export function summarizeFailedVipPromoAwards({ signupAwards = [], renewalAwards = [] } = {}) {
    const failedSignup = (signupAwards || []).filter(
        (row) => row?.diamonds_status === 'failed' || row?.chips_status === 'failed'
    );
    const failedRenewal = (renewalAwards || []).filter(
        (row) => row?.status === 'failed'
    );
    return {
        ok: failedSignup.length === 0 && failedRenewal.length === 0,
        failedSignup,
        failedRenewal,
        failedTotal: failedSignup.length + failedRenewal.length,
    };
}
