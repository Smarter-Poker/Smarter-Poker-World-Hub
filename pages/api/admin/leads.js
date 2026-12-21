/**
 * GET / PATCH /api/admin/leads
 *
 * Owner-only Facebook Leads CRM backend.
 * Reads smarter_private.lead_contacts joined with live auth.users / profiles
 * (signup & VIP conversion), newsletter_subscribers (opt-out / bounce), and
 * meta_lead_ads_intake (Meta CAPI CRM sync) via service_role-only RPCs
 * `public.fn_admin_leads_list` and `public.fn_admin_lead_update`.
 *
 * Auth (either):
 *   - x-admin-secret header matching ADMIN_ROUTE_SECRET (constant-time)
 *   - Verified Supabase Bearer JWT with profiles.is_admin = true or admin role
 */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { authorizedAlert } from '../../../src/lib/operationalAlerts.mjs';
import { summarizeLeadsForAdmin } from '../../../src/lib/meta/leadAdminSummary.mjs';

const ADMIN_ROLES = new Set(['admin', 'superadmin', 'god']);
const VALID_STATUSES = new Set(['new', 'contacted', 'joined', 'bad_number', 'archived']);
const LEAD_ID_RE = /^[0-9]{5,30}$/;

async function verifyAdmin(req, url, anonKey, srKey) {
  if (authorizedAlert(req, process.env.ADMIN_ROUTE_SECRET, 'x-admin-secret')) {
    return { ok: true };
  }
  const auth = req.headers.authorization;
  if (!auth?.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Auth token required' };
  }
  const sb = createClient(url, anonKey, { auth: { persistSession: false } });
  const { data: userData, error: uErr } = await sb.auth.getUser(auth.slice(7));
  if (uErr || !userData?.user) {
    return { ok: false, status: 401, error: 'Invalid or expired token' };
  }
  const adm = createClient(url, srKey, { auth: { persistSession: false } });
  const { data: profile } = await adm
    .from('profiles')
    .select('is_admin, role')
    .eq('id', userData.user.id)
    .maybeSingle();
  if (!profile || (profile.is_admin !== true && !ADMIN_ROLES.has(profile.role))) {
    return { ok: false, status: 403, error: 'Forbidden - admin only' };
  }
  return { ok: true };
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Allow', 'GET, PATCH');

  if (req.method !== 'GET' && req.method !== 'PATCH') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, req.method === 'PATCH' ? LIMITS.write : LIMITS.read)) return;

  try {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
    const srKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    if (!url || !anonKey || !srKey) {
      return res.status(500).json({ error: 'Server misconfigured (missing Supabase env)' });
    }

    const gate = await verifyAdmin(req, url, anonKey, srKey);
    if (!gate.ok) {
      return res.status(gate.status).json({ error: gate.error });
    }

    const adm = createClient(url, srKey, { auth: { persistSession: false } });

    if (req.method === 'PATCH') {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const leadId = typeof body.lead_id === 'string' ? body.lead_id.trim() : '';
      if (!LEAD_ID_RE.test(leadId)) {
        return res.status(400).json({ error: 'Invalid lead_id' });
      }
      const status = body.admin_status == null ? null : String(body.admin_status).trim();
      if (status !== null && !VALID_STATUSES.has(status)) {
        return res.status(400).json({ error: 'Invalid admin_status' });
      }
      const notes = body.admin_notes === undefined ? null : String(body.admin_notes ?? '').slice(0, 2000);
      const { data, error } = await adm.rpc('fn_admin_lead_update', {
        p_lead_id: leadId,
        p_admin_status: status,
        p_admin_notes: notes,
      });
      if (error) {
        return res.status(500).json({ error: error.message || 'Update failed' });
      }
      if (!data) {
        return res.status(404).json({ error: 'Lead not found' });
      }
      return res.status(200).json({ ok: true, lead: data });
    }

    const limit = Math.max(1, Math.min(1000, Number(req.query.limit) || 300));
    const { data, error } = await adm.rpc('fn_admin_leads_list', { p_limit: limit });
    if (error) {
      return res.status(500).json({ error: error.message || 'Failed to load leads' });
    }
    const leads = Array.isArray(data?.leads) ? data.leads : [];
    const totalCount = Number.isFinite(Number(data?.total_count)) ? Number(data.total_count) : leads.length;
    const { summary, byAd } = summarizeLeadsForAdmin(leads);
    return res.status(200).json({
      leads,
      totalCount,
      watcher: data?.watcher || null,
      summary,
      byAd,
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    try { reportApiError(err, req); } catch { /* noop */ }
    if (!res.headersSent) return res.status(500).json({ error: 'Internal server error' });
  }
}

export default withAdminSecondFactor(handler);
