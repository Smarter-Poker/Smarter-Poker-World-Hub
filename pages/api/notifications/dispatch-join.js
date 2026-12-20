import { getSupabaseAdmin } from '../../../lib/supabaseAdmin';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { afterJoin } from '../../../src/lib/push/fastClubJoin.mjs';

// Browser-side invite RPCs commit directly. The caller can only wake their
// own fresh, already-issued push. No recipient, content or outcome is exposed.
export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Allow', 'POST');
    if (req.method !== 'POST') return res.status(405).end();
    if (!applyRateLimit(req, res, LIMITS.write)) return;
    if (req.body && Object.keys(req.body).length) return res.status(400).end();
    try {
        const db = getSupabaseAdmin();
        const { user } = await getServerUserWithFallback(req, db);
        if (!user?.id) return res.status(401).end();
        afterJoin(db, user.id);
        return res.status(202).end();
    } catch {
        return res.status(503).end();
    }
}
