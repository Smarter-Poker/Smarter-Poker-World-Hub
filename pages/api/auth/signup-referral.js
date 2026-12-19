import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import {
    bindSignupReferral,
    enrichClubReferralDisplay,
    readOrPromoteSignupReferral,
    resolveSignupReferralCode,
} from '../../../src/lib/signupReferralBinding';

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return res.status(405).json({ error: 'Method Not Allowed' });
    }
    if (!applyRateLimit(req, res, LIMITS.read)) return;
    try {
        const { code, mode, kind } = req.body || {};
        if (!['read', 'link', 'manual'].includes(mode)) return res.status(400).json({ error: 'Unknown Referral Request' });
        const existing = await readOrPromoteSignupReferral(req, res);
        if (existing || mode === 'read') {
            const enriched = existing && typeof enrichClubReferralDisplay === 'function'
                ? await enrichClubReferralDisplay(existing)
                : existing;
            return res.status(200).json({ referral: enriched, locked: Boolean(enriched) });
        }
        const referral = mode === 'link' ? await bindSignupReferral(req, res, code, kind) : await resolveSignupReferralCode(code, kind);
        if (!referral) return res.status(400).json({ error: 'Referral Code Not Found', referral: null, locked: false });
        const enriched = typeof enrichClubReferralDisplay === 'function'
            ? await enrichClubReferralDisplay(referral)
            : referral;
        return res.status(200).json({ referral: enriched, locked: mode === 'link' });
    } catch {
        return res.status(503).json({ error: 'Your Referral Could Not Be Checked. Please Try Again.' });
    }
}
