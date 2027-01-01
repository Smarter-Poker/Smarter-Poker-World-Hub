/**
 * GET  /api/growth/arena-referral  - the signed-in player's invite link and counts
 * POST /api/growth/arena-referral  - { action: 'bind', code } or { action: 'qualify' }
 *
 * Identity always comes from the session. A body user id is ignored.
 * Bind and qualify are idempotent. Play chips are granted by the database.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { bindArenaInvite, referralCard, requestOrigin, settleArenaReferrals } from '../../../src/lib/growth/growthServer.mjs';
import { verifyPlayerToHostClockBounty } from '../../../src/lib/growth/growthEventLifecycle.server.mjs';

let _supabase = null;
let _supabaseUrl = null;
function getSupabase() {
    const currentUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
    const currentKey = requireServiceRoleKey('api/growth/arena-referral');
    if (!_supabase || _supabaseUrl !== currentUrl) {
        _supabase = currentUrl ? createClient(currentUrl, currentKey) : createClient();
        _supabaseUrl = currentUrl;
    }
    return _supabase;
}

export default async function handler(req, res) {
    try {
        res.setHeader('Cache-Control', 'private, no-store');
        if (req.method !== 'GET' && req.method !== 'POST') {
            return res.status(405).json({ ok: false, error: 'Method not allowed' });
        }
        if (!applyRateLimit(req, res, req.method === 'GET' ? LIMITS.read : LIMITS.write)) return undefined;

        const supabase = getSupabase();
        const { user, error: authErr } = await getServerUserWithFallback(req, supabase);
        if (authErr || !user?.id) return res.status(401).json({ ok: false, error: 'Not authenticated' });

        const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();

        if (req.method === 'GET') {
            const outcome = await referralCard(supabase, user.id, requestOrigin(req));
            if (!outcome.ok) {
                return res.status(outcome.status || 500).json({ ok: false, reason: outcome.reason, error: outcome.error || null });
            }
            return res.status(200).json({ ok: true, storage: outcome.storage, ...outcome.card });
        }

        const action = String(req.body?.action || '');
        if (action === 'bind') {
            const outcome = await bindArenaInvite(supabase, {
                userId: user.id,
                code: req.body?.code,
                metadata: user.user_metadata || {},
                accessToken: token,
            });
            if (!outcome.ok) {
                return res.status(outcome.status || 500).json({ ok: false, reason: outcome.reason, error: outcome.error || null });
            }
            return res.status(200).json({ ok: true, ...outcome.result });
        }
        if (action === 'qualify') {
            const [outcome, hostClockBounty] = await Promise.all([
                settleArenaReferrals(supabase, user.id, token),
                verifyPlayerToHostClockBounty(supabase, {
                    referringUserId: user.id,
                    tableCode: req.body?.tableCode || req.body?.code || null,
                    leadId: req.body?.leadId || null,
                }).catch(() => ({ ok: false, qualified: false })),
            ]);
            if (!outcome.ok) {
                return res.status(outcome.status || 500).json({ ok: false, reason: outcome.reason, error: outcome.error || null });
            }
            return res.status(200).json({ ok: true, ...outcome.result, hostClockBounty });
        }
        if (action === 'verify_host_bounty' || action === 'verify_clock_bounty') {
            const bountyOutcome = await verifyPlayerToHostClockBounty(supabase, {
                referringUserId: user.id,
                tableCode: req.body?.tableCode || req.body?.code || null,
                leadId: req.body?.leadId || null,
            });
            if (!bountyOutcome.ok) {
                return res.status(500).json({ ok: false, reason: bountyOutcome.reason || 'bounty_check_failed' });
            }
            return res.status(200).json({ ...bountyOutcome, ok: true });
        }
        return res.status(400).json({ ok: false, error: 'Unknown action' });
    } catch (err) {
        if (sendServiceKeyMissing(res, err)) return undefined;
        try { reportApiError(err, req); } catch (_e) { console.warn('[growth] arena referral:', _e?.message || _e); }
        if (!res.headersSent) return res.status(500).json({ ok: false, error: 'Referral request failed' });
        return undefined;
    }
}
