/**
 * POST /api/growth/attribution
 * Persist first-touch landing, referrer, UTM and ref onto the signed-in user row.
 * Identity comes from the session, never from a body userId.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { attributionRowFromMetadata, recentAccount } from '../../../src/lib/growth/signupAttribution.mjs';

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return res.status(405).json({ error: 'Method Not Allowed' });
    }
    if (!applyRateLimit(req, res, LIMITS.write)) return;

    let supabase;
    try {
        supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('growth/attribution'));
    } catch (error) {
        return sendServiceKeyMissing(res, error);
    }

    const { user, error: authError, status } = await getServerUserWithFallback(req, supabase);
    if (status === 503) return res.status(503).json({ error: 'Your Session Could Not Be Checked. Please Try Again.' });
    if (authError || !user) return res.status(401).json({ error: 'Please Sign In' });

    let account;
    try { account = await recentAccount(supabase, user.id); }
    catch { return res.status(503).json({ error: 'Your Account Could Not Be Read. Please Try Again.' }); }
    if (!account) return res.status(200).json({ ok: true, skipped: 'existing_account' });

    // What signup saved on the account wins; this browser only fills what is missing.
    const sent = req.body?.attribution;
    const row = attributionRowFromMetadata({ ...(sent && typeof sent === 'object' ? sent : {}), ...(account.user_metadata || {}) });
    if (!row) return res.status(200).json({ ok: true, skipped: 'empty' });

    const at = Date.parse(row.captured_at || '');
    const captured = new Date(at <= Date.now() ? at : Date.now()).toISOString();

    const { data, error } = await supabase.rpc('fn_growth_record_signup_attribution', {
        p_user: user.id,
        p_landing: row.landing_path,
        p_referrer: row.referrer_host,
        p_utm_source: row.utm_source,
        p_utm_medium: row.utm_medium,
        p_utm_campaign: row.utm_campaign,
        p_utm_term: row.utm_term,
        p_utm_content: row.utm_content,
        p_fbclid: row.fbclid,
        p_gclid: row.gclid,
        p_rdt_cid: row.rdt_cid,
        p_ref_code: row.ref_code,
        p_captured_at: captured,
    });
    if (error || data?.ok !== true) return res.status(503).json({ error: 'Attribution Could Not Be Saved. Please Try Again.' });
    return res.status(200).json({ ok: true });
}
