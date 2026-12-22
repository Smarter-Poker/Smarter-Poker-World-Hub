/**
 * GET /api/admin/meta-lookalike-seed
 *
 * Owner-only export of a SHA-256 hashed Meta Customer List CSV containing
 * dual-verified active/VIP real human players (`phone_verified = true`,
 * `email_verified = true`, and either `total_hands_played >= minHands` or
 * `is_vip = true`) for 1-click upload into Meta Ads Manager to seed a
 * high-value Lookalike Audience.
 *
 * Security invariants:
 *   - Protected by `withAdminSecondFactor` + constant-time `x-admin-secret`
 *     OR verified Supabase Bearer JWT with platform admin profile.
 *   - Zero plaintext email, phone, name, city, or state ever leaves the server:
 *     every PII column is normalized per Meta Customer List spec and SHA-256 hashed.
 *   - Formula-injection safe CSV quoting on every cell.
 */
import { withAdminSecondFactor, isPlatformAdminProfile } from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { authorizedAlert } from '../../../src/lib/operationalAlerts.mjs';
import { buildMetaLookalikeCsv } from '../../../src/lib/meta/adCreativeRoi.mjs';

export { buildMetaLookalikeCsv };

const ADMIN_ROLES = new Set(['admin', 'superadmin', 'god']);

function isAuthorizedAdminProfile(profile) {
  if (typeof isPlatformAdminProfile === 'function') return isPlatformAdminProfile(profile);
  if (!profile || typeof profile !== 'object') return false;
  if (profile.is_admin === true) return true;
  return ADMIN_ROLES.has(String(profile.role || '').trim().toLowerCase());
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Allow', 'GET');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  try {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
    const srKey = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    if (!url || !anonKey || !srKey) {
      return res.status(500).json({ error: 'Server misconfigured (missing Supabase env)' });
    }

    const hasAdminSecret = authorizedAlert(req, process.env.ADMIN_ROUTE_SECRET, 'x-admin-secret');
    const adm = createClient(url, srKey, { auth: { persistSession: false } });
    if (!hasAdminSecret && !req.adminSecondFactor?.userId) {
      const auth = req.headers.authorization;
      if (!auth?.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Auth token required' });
      }
      const sb = createClient(url, anonKey, { auth: { persistSession: false } });
      const { data: userData, error: uErr } = await sb.auth.getUser(auth.slice(7));
      if (uErr || !userData?.user) {
        return res.status(401).json({ error: 'Invalid or expired token' });
      }
      const { data: profile } = await adm
        .from('profiles')
        .select('is_admin, role')
        .eq('id', userData.user.id)
        .maybeSingle();
      if (!isAuthorizedAdminProfile(profile)) {
        return res.status(403).json({ error: 'Forbidden - admin only' });
      }
    }

    const rawMinHands = Number(req.query?.minHands);
    const minHands = Number.isFinite(rawMinHands)
      ? Math.max(1, Math.min(1000, Math.floor(rawMinHands)))
      : 10;

    const { data: profiles, error } = await adm
      .from('profiles')
      .select('id, username, email, phone, full_name, city, state, country, total_hands_played, is_vip, is_horse')
      .eq('phone_verified', true)
      .eq('email_verified', true)
      .or(`total_hands_played.gte.${minHands},is_vip.eq.true`)
      .order('total_hands_played', { ascending: false })
      .limit(1000);

    if (error) {
      return res.status(503).json({ error: 'Lookalike seed export temporarily unavailable' });
    }

    const { csv, rowCount } = buildMetaLookalikeCsv(profiles || []);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="smarter-poker-meta-lookalike-seed.csv"');
    res.setHeader('X-Seed-Row-Count', String(rowCount));
    return res.status(200).send(csv);
  } catch (err) {
    try { reportApiError(err, req); } catch { /* ignore */ }
    if (!res.headersSent) return res.status(500).json({ error: 'Internal server error' });
  }
}

export default withAdminSecondFactor(handler);
