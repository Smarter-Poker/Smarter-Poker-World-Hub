/**
 * POST /api/training/academy/lesson-complete
 * ═══════════════════════════════════════════════════════════════════════════
 * Records lesson and/or interactive lab completion server-side against
 * canonical curriculum.js, enforces phase unlock rules, updates streak &
 * automatic Streak Shield protection, and returns the fresh progress snapshot.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { getServerUserWithFallback } from '../../../../src/lib/serverAuth';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { withTiming } from '../../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { getLessonMetaById } from '../../../../src/content/academy/curriculum';
import { computeUpdatedStreak } from '../../../../src/lib/academy/academyEngine.server';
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

const ACADEMY_ENROLLMENT_COLUMNS = 'user_id, current_phase, current_day, highest_unlocked_phase, goal_track, placement_completed, placement_score_pct, streak_days, best_streak_days, streak_shields, last_activity_date, started_at, graduated_at, certificate_code, updated_at';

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

    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const lessonId = typeof body.lessonId === 'string' ? body.lessonId.trim() : '';
    const labCompleted = Boolean(body.labCompleted);
    const meta = getLessonMetaById(lessonId);
    if (!meta) {
      return res.status(400).json({ success: false, error: 'Unknown lessonId' });
    }

    // Ensure enrollment row exists and check phase lock
    let { data: enrollment, error: enrollErr } = await supabase
      .from('academy_enrollments')
      .select(ACADEMY_ENROLLMENT_COLUMNS)
      .eq('user_id', user.id)
      .maybeSingle();

    if (enrollErr) throw enrollErr;

    if (!enrollment) {
      const { data: created, error: createErr } = await supabase
        .from('academy_enrollments')
        .upsert(
          {
            user_id: user.id,
            current_phase: 1,
            current_day: 1,
            highest_unlocked_phase: 1,
            streak_shields: 1,
          },
          { onConflict: 'user_id' }
        )
        .select(ACADEMY_ENROLLMENT_COLUMNS)
        .maybeSingle();
      if (createErr) throw createErr;
      enrollment = created;
    }

    if (meta.phaseNumber > (enrollment.highest_unlocked_phase || 1)) {
      return res.status(403).json({
        success: false,
        code: 'ACADEMY_PHASE_LOCKED',
        error: `Complete Phase ${meta.phaseNumber - 1} Boss Exam (or Placement Quiz) to unlock Phase ${meta.phaseNumber}.`,
      });
    }

    const nowIso = new Date().toISOString();

    const { data: existingLesson, error: existingLessonErr } = await supabase
      .from('academy_lesson_progress')
      .select('lab_completed')
      .eq('user_id', user.id)
      .eq('lesson_id', meta.id)
      .maybeSingle();
    if (existingLessonErr) throw existingLessonErr;

    const { error: upsertLessonErr } = await supabase
      .from('academy_lesson_progress')
      .upsert(
        {
          user_id: user.id,
          phase_id: meta.phaseId,
          course_id: meta.courseId,
          lesson_id: meta.id,
          status: 'completed',
          lab_completed: Boolean(existingLesson?.lab_completed || labCompleted),
          completed_at: nowIso,
          updated_at: nowIso,
        },
        { onConflict: 'user_id,lesson_id' }
      );
    if (upsertLessonErr) throw upsertLessonErr;

    const streakUpdate = computeUpdatedStreak({
      currentStreak: enrollment.streak_days || 0,
      bestStreak: enrollment.best_streak_days || 0,
      streakShields: enrollment.streak_shields ?? 1,
      lastActivityDate: enrollment.last_activity_date,
    });

    const nextDay = Math.max(enrollment.current_day || 1, meta.day || 1);
    const nextPhase = Math.max(enrollment.current_phase || 1, meta.phaseNumber || 1);

    const { error: updateEnrollErr } = await supabase
      .from('academy_enrollments')
      .update({
        current_phase: nextPhase,
        current_day: Math.min(30, nextDay),
        streak_days: streakUpdate.streakDays,
        best_streak_days: streakUpdate.bestStreakDays,
        streak_shields: streakUpdate.streakShields,
        last_activity_date: streakUpdate.lastActivityDate,
        updated_at: nowIso,
      })
      .eq('user_id', user.id);

    if (updateEnrollErr) throw updateEnrollErr;

    const snapshot = await loadAcademyProgressSnapshot(supabase, user.id);
    return res.status(200).json({
      success: true,
      lessonId: meta.id,
      shieldConsumed: streakUpdate.shieldConsumed,
      ...snapshot,
    });
  } catch (error) {
    try {
      reportApiError(error, req);
    } catch (_) {}
    console.warn('[AcademyLessonComplete] Error:', error?.message || error);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
