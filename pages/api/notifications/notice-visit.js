/**
 * POST /api/notifications/notice-visit  { via: 'message' | 'email' | 'push', reminder?: true }
 *
 * A signed-in player opened the $1 VIP page from its nudge. It is remembered on
 * the nudge's own receipt (low_chip_notices.opened, fn_low_chips_visit), once a
 * channel, so Newsletter Operations can say which of the three brought them.
 *
 * New emails and phone alerts pass through /go/c/<code>, which already records
 * the visit. The Messenger card has one fixed address for everybody, and the
 * messages of 2026-12-31 carry no code: those are matched here, by the session.
 * The caller names only the channel; whose notice it is comes from the session.
 */
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { recordOwnNoticeVisit } from '../../../src/lib/promoCampaigns/noticeVisits.mjs';

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return res.status(405).json({ success: false, error: 'POST Only' });
    }
    if (!applyRateLimit(req, res, LIMITS.write)) return undefined;
    try {
        const sb = createClient();
        const { user } = await getServerUserWithFallback(req, sb);
        if (!user) return res.status(401).json({ success: false, error: 'Sign In Required' });
        const via = req.body?.via;
        if (!['message', 'email', 'push'].includes(via)) return res.status(400).json({ success: false, error: 'Unknown Channel' });
        return res.status(200).json({ success: true, recorded: await recordOwnNoticeVisit(sb, user.id, via, req.body?.reminder === true ? 'vip_signup_48h' : 'vip_signup_20m') });
    } catch (err) {
        try { reportApiError(err, req); } catch (_e) { /* reporting never changes the answer */ }
        return res.status(500).json({ success: false, error: 'Not Recorded' });
    }
}
