/**
 * GET /api/training/academy/certificate
 * ═══════════════════════════════════════════════════════════════════════════
 * Verifies and returns Zero-to-Hero Graduation Certificate data:
 *   - Public verification mode: GET ?code=SP-Z2H-2026-XXXXXX
 *   - Authenticated self mode: GET with Bearer token
 * Never fabricates a certificate; only returns rows where graduated_at IS NOT NULL.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { getServerUserWithFallback } from '../../../../src/lib/serverAuth';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { withTiming } from '../../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { ACADEMY_PROVENANCE } from '../../../../src/content/academy/curriculum';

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
      const { data, error } = await supabase
        .from('academy_enrollments')
        .select('user_id, graduated_at, certificate_code, goal_track, best_streak_days, started_at')
        .eq('certificate_code', rawCode)
        .not('graduated_at', 'is', null)
        .maybeSingle();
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
      const { data, error } = await supabase
        .from('academy_enrollments')
        .select('user_id, graduated_at, certificate_code, goal_track, best_streak_days, started_at')
        .eq('user_id', user.id)
        .not('graduated_at', 'is', null)
        .maybeSingle();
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

    const [profileRes, capstoneRes, milestonesRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('username, display_name, avatar_url')
        .eq('id', enrollment.user_id)
        .maybeSingle(),
      supabase
        .from('academy_assessment_attempts')
        .select('score_pct, correct_count, total_count, graded_at')
        .eq('user_id', enrollment.user_id)
        .eq('assessment_type', 'capstone')
        .eq('passed', true)
        .order('score_pct', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('academy_milestones')
        .select('badge_slug, awarded_at')
        .eq('user_id', enrollment.user_id),
    ]);

    if (profileRes.error) throw profileRes.error;
    if (capstoneRes.error) throw capstoneRes.error;
    if (milestonesRes.error) throw milestonesRes.error;

    const profile = profileRes.data || {};
    const displayName = profile.display_name || profile.username || 'Smarter.Poker Graduate';

    return res.status(200).json({
      success: true,
      verified: true,
      authority: ACADEMY_PROVENANCE.authority,
      certificate: {
        code: enrollment.certificate_code,
        recipientName: displayName,
        graduatedAt: enrollment.graduated_at,
        startedAt: enrollment.started_at,
        goalTrack: enrollment.goal_track,
        bestStreakDays: enrollment.best_streak_days || 0,
        capstoneScorePct: capstoneRes.data?.score_pct ?? null,
        badgesEarned: (milestonesRes.data || []).map((m) => m.badge_slug),
        issuer: 'Smarter.Poker Training Academy',
      },
    });
  } catch (error) {
    try {
      reportApiError(error, req);
    } catch (_) {}
    console.warn('[AcademyCertificate] Error:', error?.message || error);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
