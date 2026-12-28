/**
 * GET /api/admin/signup-attribution
 * Owner report of signups by landing page and source. Counts only.
 */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';

async function handler(req, res) {
    if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        return res.status(405).json({ error: 'Method Not Allowed' });
    }
    if (!applyRateLimit(req, res, LIMITS.read)) return;

    let supabase;
    try {
        supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('admin/signup-attribution'));
    } catch (error) {
        return sendServiceKeyMissing(res, error);
    }
    res.setHeader('Cache-Control', 'private, no-store');
    const days = Math.max(1, Math.min(90, Number(req.query.days) || 30));
    const { data, error } = await supabase.rpc('fn_growth_signup_attribution_report', { p_days: days });
    if (error || !data) return res.status(503).json({ error: 'The Signup Report Could Not Be Read. Please Try Again.' });
    return res.status(200).json(data);
}

export default withAdminSecondFactor(handler);
