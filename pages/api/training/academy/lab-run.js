/**
 * POST /api/training/academy/lab-run
 * ═══════════════════════════════════════════════════════════════════════════
 * Persists a completed Interactive Lab or Felt Lab (Tiers 1-5) run to
 * public.academy_lab_runs. When the learner clears Felt Lab Tier 5
 * (>= 10 hands, >= 80% accuracy), awards the server-verified
 * 'felt-lab-champion' mastery badge in academy_milestones (0 extra Diamonds,
 * strictly preserving the 300-Diamond lifetime Academy reward cap).
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { getServerUserWithFallback } from '../../../../src/lib/serverAuth';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { withTiming } from '../../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { ACADEMY_PROVENANCE } from '../../../../src/content/academy/curriculum';
import { loadAcademyProgressSnapshot } from './progress';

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

const VALID_LAB_IDS = new Set([
  'showdown-judge',
  'table-flow',
  'position-radar',
  'lingo-decoder',
  'floor-ruling',
  'hand-matrix',
  'pot-odds-outs',
  'board-texture',
  'chip-stack-speed',
  'felt-lab',
]);

export default async function handler(req, res) {
  try {
    withTiming(res);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization');

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    if (!applyRateLimit(req, res, LIMITS.write)) return;

    const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (!token) {
      return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    const supabase = getSupabase();
    const { user, error: authError } = await getServerUserWithFallback(req, supabase);
    if (authError || !user?.id) {
      return res.status(401).json({ success: false, error: 'Invalid token' });
    }

    const body = req.body || {};
    const labId = String(body.labId || '').trim();
    if (!VALID_LAB_IDS.has(labId)) {
      return res.status(400).json({ success: false, error: 'Valid labId is required' });
    }

    const mode = String(body.mode || 'default').trim().slice(0, 64) || 'default';
    const rawTier = body.tier != null ? Number(body.tier) : null;
    const tier =
      rawTier != null && Number.isInteger(rawTier) && rawTier >= 1 && rawTier <= 5 ? rawTier : null;

    const totalCount = Math.max(0, Math.min(500, Math.floor(Number(body.totalCount || 0))));
    const correctCount = Math.max(
      0,
      Math.min(totalCount, Math.floor(Number(body.correctCount || 0)))
    );
    const accuracyPct =
      totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : Math.max(0, Math.min(100, Math.round(Number(body.accuracyPct || 0))));
    const bestStreak = Math.max(0, Math.min(500, Math.floor(Number(body.bestStreak || 0))));
    const durationSec = Math.max(0, Math.min(7200, Math.floor(Number(body.durationSec || 0))));
    const safeMetadata =
      body.metadata && typeof body.metadata === 'object' && !Array.isArray(body.metadata)
        ? body.metadata
        : {};

    const nowIso = new Date().toISOString();

    const { data: runRow, error: insertErr } = await supabase
      .from('academy_lab_runs')
      .insert({
        user_id: user.id,
        lab_id: labId,
        mode,
        tier,
        correct_count: correctCount,
        total_count: totalCount,
        accuracy_pct: accuracyPct,
        best_streak: bestStreak,
        duration_sec: durationSec,
        metadata: safeMetadata,
        created_at: nowIso,
      })
      .select('id, lab_id, tier, accuracy_pct, best_streak, created_at')
      .maybeSingle();

    if (insertErr) throw insertErr;

    let badgeAwarded = null;
    if (labId === 'felt-lab' && tier === 5 && totalCount >= 10 && accuracyPct >= 80) {
      const { data: existingBadge, error: badgeReadErr } = await supabase
        .from('academy_milestones')
        .select('id')
        .eq('user_id', user.id)
        .eq('milestone_key', 'academy_felt_lab_champion')
        .maybeSingle();
      if (badgeReadErr) throw badgeReadErr;

      if (!existingBadge) {
        const { error: badgeWriteErr } = await supabase.from('academy_milestones').upsert(
          {
            user_id: user.id,
            milestone_key: 'academy_felt_lab_champion',
            badge_slug: 'felt-lab-champion',
            diamonds_awarded: 0,
            award_reason: 'mastery_badge_only',
            awarded_at: nowIso,
          },
          { onConflict: 'user_id,milestone_key' }
        );
        if (badgeWriteErr) throw badgeWriteErr;
        badgeAwarded = {
          milestoneKey: 'academy_felt_lab_champion',
          badgeSlug: 'felt-lab-champion',
          badgeName: 'Felt Lab Champion',
          diamondsAwarded: 0,
          firstTime: true,
        };
      }
    }

    const progress = await loadAcademyProgressSnapshot(supabase, user.id);

    return res.status(200).json({
      success: true,
      authority: ACADEMY_PROVENANCE.authority,
      run: runRow,
      badgeAwarded,
      progress,
    });
  } catch (error) {
    try {
      reportApiError(error, req);
    } catch (_) {}
    console.warn('[AcademyLabRun] Error:', error?.message || error);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
