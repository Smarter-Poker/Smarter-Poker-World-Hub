/**
 * POST /api/club-arena/join-request-decision
 * Body: { clubId, playerId, decision: 'approve' | 'deny' }
 *
 * Answers a "requested to join" notice from the notice itself (Dan,
 * 2026-12-11). The decision is the existing club path,
 * `fn_review_join_request`, called UNDER THE OPERATOR'S OWN SESSION: the
 * function reads auth.uid(), checks the session is live and that the caller
 * is the club's owner, co-owner or admin, and approves (status -> active) or
 * declines (pending row deleted) only a row that is still pending. This route
 * adds no privilege; the service-role client here only READS the membership
 * afterwards so the answer can say what is true now.
 *
 * Idempotent by construction: a second answer, or an answer after another
 * operator answered, finds no pending row, so the RPC changes nothing and the
 * reply carries the current state (`already_approved`, `already_declined`).
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { decisionOutcome, membershipState } from '../../../src/lib/notifications/clubJoinNotice.mjs';
import { invalidateFeedCache } from '../notifications/feed';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let serviceClient;
const service = () => serviceClient ||= createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const userClient = (token) => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
});

function bearer(req) {
    const value = Array.isArray(req?.headers?.authorization) ? req.headers.authorization[0] : req?.headers?.authorization;
    return String(value || '').match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || null;
}

async function readState(db, clubId, playerId) {
    const { data, error } = await db.from('club_members').select('status')
        .eq('club_id', clubId).eq('user_id', playerId).maybeSingle();
    if (error) throw error;
    return membershipState(data);
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization');
    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return res.status(405).json({ success: false, error: 'Method Not Allowed' });
    }
    if (!applyRateLimit(req, res, LIMITS.write)) return;
    try {
        const db = service();
        const token = bearer(req);
        const { user } = await getServerUserWithFallback(req, db);
        if (!user?.id || !token) return res.status(401).json({ success: false, error: 'Sign In To Answer This Request' });
        const clubId = String(req.body?.clubId || '').toLowerCase();
        const playerId = String(req.body?.playerId || '').toLowerCase();
        const decision = req.body?.decision;
        if (!UUID.test(clubId) || !UUID.test(playerId) || (decision !== 'approve' && decision !== 'deny')) {
            return res.status(400).json({ success: false, error: 'Club, Player And Decision Are Required' });
        }
        const rpc = await userClient(token).rpc('fn_review_join_request', {
            p_club_id: clubId, p_user_id: playerId, p_approve: decision === 'approve',
        });
        if (rpc.error) {
            const message = String(rpc.error.message || '');
            if (rpc.error.code === '28000' || /SESSION_REVOKED/.test(message)) {
                return res.status(401).json({ success: false, error: 'Your Session Ended. Sign In Again.' });
            }
            if (/Not authorized/i.test(message)) {
                return res.status(403).json({ success: false, error: 'Only The Club Owner, CO Owner Or An Admin Can Answer Join Requests' });
            }
            throw rpc.error;
        }
        const result = rpc.data && typeof rpc.data === 'object' ? rpc.data : {};
        if (result.success !== true && result.code === 'operating_access_required') {
            return res.status(409).json({ success: false, error: result.error || 'The Club Cannot Admit Members Right Now', code: result.code });
        }
        const state = await readState(db, clubId, playerId);
        const outcome = decisionOutcome({ decision, rpcSucceeded: result.success === true, state });

        if (decision === 'approve' && result.success === true && state === 'active') {
            await import('../../../src/lib/push/fastClubJoin.mjs')
                .then(({ afterJoin }) => afterJoin(db, playerId, clubId))
                .catch(() => console.warn('[JoinPush] Dispatch deferred'));
        }
        invalidateFeedCache(user.id);
        return res.status(200).json({ success: true, outcome, state, clubId, playerId });
    } catch (error) {
        console.warn('[JoinRequestDecision] Failed', error?.code || error?.message || 'unknown');
        return res.status(503).json({ success: false, error: 'The Decision Could Not Be Confirmed. Refresh Before Trying Again.' });
    }
}
