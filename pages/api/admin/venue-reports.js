/**
 * Admin Venue Report Triage API
 *   GET   /api/admin/venue-reports?status=open&limit=100
 *   PATCH /api/admin/venue-reports  { report_id, status: 'resolved' | 'dismissed', apply_venue_patch?: { phone, website, hours_weekday, hours_weekend } }
 *
 * Strictly requires authenticated platform admin + MFA enrollment for mutations.
 * Never cached in shared storage.
 */
import { getServiceSupabase as getSupabase } from '../../../src/lib/apiSupabase';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { requireMfaEnrolled } from '../../../src/lib/mfaGate';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import directorySnapshot from '../../../data/poker-venue-directory-snapshot.json';

const ADMIN_ROLES = ['admin', 'superadmin', 'god'];
const ALLOWED_STATUSES = new Set(['open', 'resolved', 'dismissed']);
const ALLOWED_PATCH_FIELDS = new Set(['phone', 'website', 'hours_weekday', 'hours_weekend']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const SNAPSHOT_VENUES = Array.isArray(directorySnapshot)
  ? directorySnapshot
  : (directorySnapshot?.venues || []);
const VENUE_BY_ID = new Map(SNAPSHOT_VENUES.filter((v) => v?.id != null).map((v) => [Number(v.id), v]));

async function requirePlatformAdmin(req, res) {
  const supabase = getSupabase();
  const { user } = await getServerUserWithFallback(req, supabase);
  if (!user?.id) {
    res.status(401).json({ success: false, error: 'Not authenticated' });
    return null;
  }
  const { data: profile, error } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();
  if (error || !profile || !ADMIN_ROLES.includes(profile.role)) {
    res.status(403).json({ success: false, error: 'Platform admin access required' });
    return null;
  }
  return { ...user, platformRole: profile.role };
}

function sanitizeVenuePatch(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!ALLOWED_PATCH_FIELDS.has(k)) continue;
    if (typeof v !== 'string') continue;
    const trimmed = v.trim().slice(0, 200);
    if (!trimmed) continue;
    if (k === 'website') {
      try {
        const parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
        if (!['http:', 'https:'].includes(parsed.protocol)) continue;
        out.website = parsed.toString();
      } catch {
        continue;
      }
    } else {
      out[k] = trimmed;
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!['GET', 'PATCH'].includes(req.method)) {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, req.method === 'PATCH' ? LIMITS.write : LIMITS.read)) return;

  try {
    const admin = await requirePlatformAdmin(req, res);
    if (!admin) return;
    const supabase = getSupabase();

    if (req.method === 'GET') {
      const statusRaw = String(Array.isArray(req.query.status) ? req.query.status[0] : (req.query.status || 'open')).toLowerCase();
      const limitRaw = parseInt(String(Array.isArray(req.query.limit) ? req.query.limit[0] : (req.query.limit || '100')), 10);
      const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(200, limitRaw)) : 100;

      let query = supabase
        .from('pnm_venue_reports')
        .select('id, venue_id, field, tournament_ref, details, status, created_at, resolved_at')
        .order('created_at', { ascending: false })
        .limit(limit);
      if (statusRaw !== 'all' && ALLOWED_STATUSES.has(statusRaw)) {
        query = query.eq('status', statusRaw);
      }

      const { data: rows, error } = await query;
      if (error) throw error;

      const reports = (rows || []).map((r) => {
        const meta = VENUE_BY_ID.get(Number(r.venue_id));
        return {
          ...r,
          venue_name: meta?.name || null,
          venue_slug: meta?.slug || null,
          venue_state: meta?.state || null,
        };
      });

      return res.status(200).json({ success: true, count: reports.length, reports });
    }

    // PATCH — requires MFA enrollment
    const mfaGate = await requireMfaEnrolled(req, supabase, admin);
    if (!mfaGate.ok) {
      return res.status(mfaGate.status || 403).json({
        success: false,
        error: mfaGate.reason || 'MFA challenge required',
        requiresMfa: true,
        requiresEnrollment: mfaGate.requiresEnrollment === true,
      });
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const reportId = String(body.report_id || '').trim();
    const nextStatus = String(body.status || '').trim().toLowerCase();
    if (!UUID_RE.test(reportId)) {
      return res.status(400).json({ success: false, error: 'Valid report_id UUID is required' });
    }
    if (!['resolved', 'dismissed'].includes(nextStatus)) {
      return res.status(400).json({ success: false, error: 'status must be resolved or dismissed' });
    }

    const { data: existing, error: fetchErr } = await supabase
      .from('pnm_venue_reports')
      .select('id, venue_id, status')
      .eq('id', reportId)
      .maybeSingle();
    if (fetchErr) throw fetchErr;
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Report not found' });
    }

    const venuePatch = nextStatus === 'resolved' ? sanitizeVenuePatch(body.apply_venue_patch) : null;
    let appliedVenuePatch = null;
    if (venuePatch && existing.venue_id) {
      const { error: vErr } = await supabase
        .from('poker_venues')
        .update({ ...venuePatch, updated_at: new Date().toISOString() })
        .eq('id', existing.venue_id);
      if (vErr) throw vErr;
      appliedVenuePatch = venuePatch;
    }

    const resolvedAt = new Date().toISOString();
    const { data: updated, error: updErr } = await supabase
      .from('pnm_venue_reports')
      .update({ status: nextStatus, resolved_at: resolvedAt })
      .eq('id', reportId)
      .select('id, venue_id, status, resolved_at')
      .maybeSingle();
    if (updErr) throw updErr;

    return res.status(200).json({
      success: true,
      report: updated,
      applied_venue_patch: appliedVenuePatch,
    });
  } catch (err) {
    try { reportApiError(err, req); } catch (_) { /* ignore */ }
    console.warn('[admin/venue-reports] Error:', err?.message || err);
    return res.status(500).json({ success: false, error: 'Venue report triage error' });
  }
}
