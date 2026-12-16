/**
 * GET /api/training/academy/certificate
 * ═══════════════════════════════════════════════════════════════════════════
 * Verifies and returns Zero-to-Hero Graduation Certificate data:
 *   - Public verification mode: GET ?code=SP-Z2H-2026-XXXXXX
 *   - Authenticated self mode: GET with Bearer token
 * Never fabricates a certificate; only returns rows where graduated_at IS NOT NULL.
 * The certificate carries public counts read on the server from the graduate's
 * own academy_milestones (perfectExamCount, coursesPassedCount,
 * academyDiamondsEarned) beside the capstone score; never milestone keys,
 * award dates or reasons. The OpenGraph diploma reads this endpoint so the
 * shared image prints the same verified numbers.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { getServerUserWithFallback } from '../../../../src/lib/serverAuth';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { withTiming, withTrainingQueryTimeout } from '../../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { ACADEMY_PROVENANCE } from '../../../../src/content/academy/curriculum';

import { loadCertificateDetails } from '../../../../src/lib/academy/certificateDetails.server.mjs';

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    _supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY
    );
  }
  return _supabase;
}

const CODE_RE = /^SP-Z2H-\d{4}-[A-F0-9]{6}$/i;

export default async function handler(req, res) {
  try {
    withTiming(res);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization');

    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    if (!applyRateLimit(req, res, LIMITS.read)) return;

    const supabase = getSupabase();
    const rawCode = typeof req.query.code === 'string' ? req.query.code.trim().toUpperCase() : '';

    let enrollment = null;

    if (rawCode) {
      if (!CODE_RE.test(rawCode)) {
        return res.status(400).json({ success: false, error: 'Invalid certificate code format' });
      }
      const { data, error } = await withTrainingQueryTimeout(
        supabase
          .from('academy_enrollments')
          .select('user_id, graduated_at, certificate_code, goal_track, best_streak_days, started_at')
          .eq('certificate_code', rawCode)
          .not('graduated_at', 'is', null)
          .maybeSingle(),
        6_500,
        'ACADEMY_CERTIFICATE_TIMEOUT',
      );
      if (error) throw error;
      enrollment = data;
    } else {
      const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
      if (!token) {
        return res.status(401).json({ success: false, error: 'Certificate code or authentication required' });
      }
      const { user, error: authError } = await getServerUserWithFallback(req, supabase);
      if (authError || !user?.id) {
        return res.status(401).json({ success: false, error: 'Invalid token' });
      }
      const { data, error } = await withTrainingQueryTimeout(
        supabase
          .from('academy_enrollments')
          .select('user_id, graduated_at, certificate_code, goal_track, best_streak_days, started_at')
          .eq('user_id', user.id)
          .not('graduated_at', 'is', null)
          .maybeSingle(),
        6_500,
        'ACADEMY_CERTIFICATE_TIMEOUT',
      );
      if (error) throw error;
      enrollment = data;
    }

    if (!enrollment) {
      return res.status(404).json({
        success: false,
        verified: false,
        error: 'No verified graduation certificate found.',
      });
    }

    const certificate = await loadCertificateDetails(supabase, enrollment);
    return res.status(200).json({
      success: true,
      verified: true,
      authority: ACADEMY_PROVENANCE.authority,
      certificate,
    });
  } catch (error) {
    if (error?.code === 'ACADEMY_CERTIFICATE_TIMEOUT') {
      return res.status(503).json({
        success: false,
        code: 'ACADEMY_CERTIFICATE_TIMEOUT',
        error: 'Academy certificate lookup timed out. Please retry shortly.',
      });
    }
    try {
      reportApiError(error, req);
    } catch (_) {}
    console.warn('[AcademyCertificate] Error:', error?.message || error);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
