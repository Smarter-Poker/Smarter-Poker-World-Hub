/**
 * Referral fraud verdicts used by unit tests and mirrored by
 * public.fn_growth_referral_fraud_verdict. The database is the authority at
 * award time; this module exists so the same rules can be proven without a
 * live ledger write.
 */

export const REFERRAL_DAILY_PAID_CAP = 10;

function digits(value) {
    return String(value || '').replace(/\D/g, '');
}

export function phonesMatch(a, b) {
    const left = digits(a);
    const right = digits(b);
    if (left.length < 7 || right.length < 7) return false;
    const aTail = left.slice(-10);
    const bTail = right.slice(-10);
    return aTail === bTail || left.endsWith(right) || right.endsWith(left);
}

export function devicesOverlap(referrerKeys, refereeKeys) {
    const left = new Set((referrerKeys || []).map((k) => String(k || '').trim()).filter(Boolean));
    if (left.size === 0) return false;
    return (refereeKeys || []).some((k) => left.has(String(k || '').trim()));
}

/**
 * @returns {{ hold: boolean, reason: string|null }}
 */
export function referralFraudVerdict({
    referrerId,
    refereeId,
    referrerPhone,
    refereePhone,
    referrerDevices,
    refereeDevices,
    paidToday,
    dailyCap = REFERRAL_DAILY_PAID_CAP,
} = {}) {
    if (!referrerId || !refereeId) return { hold: true, reason: 'invalid_input' };
    if (referrerId === refereeId) return { hold: true, reason: 'self_referral' };
    if (phonesMatch(referrerPhone, refereePhone)) return { hold: true, reason: 'same_phone' };
    if (devicesOverlap(referrerDevices, refereeDevices)) return { hold: true, reason: 'same_device' };
    const paid = Number(paidToday);
    if (Number.isFinite(paid) && paid >= dailyCap) return { hold: true, reason: 'daily_cap' };
    return { hold: false, reason: null };
}
