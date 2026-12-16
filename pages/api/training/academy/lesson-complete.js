/**
 * POST /api/training/academy/lesson-complete
 * ═══════════════════════════════════════════════════════════════════════════
 * Records lesson and/or interactive lab completion server-side against
 * canonical curriculum.js, enforces phase unlock rules, updates streak &
 * automatic Streak Shield protection, and returns the fresh progress snapshot.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { randomUUID } from 'node:crypto';
import { getServerUserWithFallback } from '../../../../src/lib/serverAuth';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { withTiming, withTrainingQueryTimeout } from '../../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { getLessonMetaById } from '../../../../src/content/academy/curriculum';
import { computeUpdatedStreak } from '../../../../src/lib/academy/academyEngine.server';
import { loadAcademyProgressSnapshot } from './progress';
import {
  canClaimPreview, claimablePreviewPage, guestCheckpoint, guestReceiptSecret, loadReaderEnrollment, loadReaderOrder, outOfOrder,
  readGuestReceipt, readerTopics, verifyTopic,
} from '../../../../src/lib/academy/readerCheckpoint.server.mjs';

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

export function createLessonCheckpointHandler(deps = {}) {
  return async function handler(req, res) {
  try {
    withTiming(res);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization');

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    if (!(deps.rateLimitFn || applyRateLimit)(req, res, LIMITS.write)) return;
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const guestCookie = req.cookies?.sp_academy_preview;
    const guestBrowser = typeof guestCookie === 'string' && /^[a-f0-9-]{36}$/.test(guestCookie) ? guestCookie : null;
    if (body.action === 'guest-advance' || body.action === 'guest-complete') {
      const browser = guestBrowser || randomUUID();
      const result = guestCheckpoint(body, deps.guestSecret || guestReceiptSecret(), browser);
      if (result.status === 200 && !guestBrowser) {
        const secure = process.env.NODE_ENV === 'production' && req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
        res.setHeader('Set-Cookie', `sp_academy_preview=${browser}; HttpOnly; SameSite=Lax; Path=/api/training/academy; Max-Age=31536000${secure}`);
      }
      return res.status(result.status).json(result.data);
    }
    if (body.action && !['advance', 'complete', 'claim-preview', 'claim-preview-page'].includes(body.action)) {
      return res.status(400).json({ success: false, error: 'Unknown checkpoint action' });
    }

    const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (!token) {
      return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    const supabase = deps.supabase || getSupabase();
    const { user, error: authError } = await (deps.getUser || getServerUserWithFallback)(req, supabase);
    if (authError || !user?.id) {
      return res.status(401).json({ success: false, error: 'Invalid token' });
    }

    if (body.expectedUserId && body.expectedUserId !== user.id) {
      return res.status(409).json({ success: false, code: 'ACADEMY_READER_ACCOUNT_CHANGED',
        error: 'Reopen this lesson under the current account.' });
    }
    const lessonId = typeof body.lessonId === 'string' ? body.lessonId.trim() : '';
    const meta = getLessonMetaById(lessonId);
    if (!meta) {
      return res.status(400).json({ success: false, error: 'Unknown lessonId' });
    }

    const { rows, order } = await withTrainingQueryTimeout(
      loadReaderOrder(supabase, user.id),
      6_500,
      'ACADEMY_LESSON_COMPLETE_TIMEOUT',
    );
    const row = rows.find(value => value.lesson_id === lessonId);
    const limit = readerTopics(lessonId).length;
    const snapshot = () => (deps.loadSnapshot || loadAcademyProgressSnapshot)(supabase, user.id);
    const success = async (shieldConsumed = false) => res.status(200).json({
      success: true, lessonId, shieldConsumed, ...(await snapshot()),
    });
    const advanceReceipt = readerPage => res.status(200).json({ success: true, userId: user.id, lessonId, readerPage });

    if (row?.status === 'completed') return (body.action === 'advance' || body.action === 'claim-preview-page') ? advanceReceipt(limit) : await success();
    if (!order.canReadLesson(lessonId)) {
      const result = outOfOrder(order.next);
      return res.status(result.status).json(result.data);
    }

    const claim = body.action === 'claim-preview';
    const partialClaim = body.action === 'claim-preview-page';
    let claimPage;
    if (claim || partialClaim) {
      const proof = readGuestReceipt(body.guestProof, deps.guestSecret || guestReceiptSecret(), guestBrowser);
      claimPage = partialClaim ? claimablePreviewPage(lessonId, proof) : null;
      if (partialClaim ? !claimPage : !canClaimPreview(lessonId, proof)) {
        return res.status(422).json({ success: false, code: 'ACADEMY_PREVIEW_PROOF_REQUIRED',
          error: 'Read the preview again to earn verified account credit.' });
      }
    } else {
      const error = verifyTopic({ lessonId, page: body.page, answerIndex: body.answerIndex, complete: body.action !== 'advance' }, row?.reader_page || 1);
      if (error) return res.status(error.status).json(error.data);
    }

    // Insert-on-conflict-do-nothing never resets a concurrent or historical learner.
    if (!row) {
      const { error } = await supabase.from('academy_lesson_progress').upsert({
        user_id: user.id, lesson_id: lessonId, phase_id: meta.phaseId, course_id: meta.courseId,
        status: 'in_progress', reader_page: 1, lab_completed: false,
      }, { onConflict: 'user_id,lesson_id', ignoreDuplicates: true });
      if (error) throw error;
    }
    const nowIso = new Date().toISOString();
    if (body.action === 'advance' || partialClaim) {
      const reached = row?.reader_page || 1;
      const targetPage = partialClaim ? claimPage : body.page + 1;
      if (targetPage <= reached) return advanceReceipt(reached);
      const update = supabase.from('academy_lesson_progress')
        .update({ reader_page: targetPage, updated_at: nowIso }).eq('user_id', user.id)
        .eq('lesson_id', lessonId).eq('status', 'in_progress');
      // Only the authenticated preview receipt can cover several already-read
      // topics at once. A later account checkpoint always wins.
      const { error } = partialClaim ? await update.lt('reader_page', targetPage) : await update.eq('reader_page', body.page);
      if (error) throw error;
      // A concurrent duplicate may have reached this or another later page.
      const { data: saved, error: readErr } = await supabase.from('academy_lesson_progress')
        .select('status, reader_page').eq('user_id', user.id).eq('lesson_id', lessonId).maybeSingle();
      if (readErr) throw readErr;
      if (!saved) return res.status(409).json({ success: false, code: 'ACADEMY_CHECKPOINT_CHANGED',
        error: 'Your saved lesson changed. Reopen it to continue.' });
      return advanceReceipt(saved.status === 'completed' ? limit : saved.reader_page);
    }

    const enrollment = await loadReaderEnrollment(supabase, user.id, ACADEMY_ENROLLMENT_COLUMNS);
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
        ...(streakUpdate.shieldConsumed ? { streak_shields: streakUpdate.streakShields } : {}),
        last_activity_date: streakUpdate.lastActivityDate,
        updated_at: nowIso,
      })
      .eq('user_id', user.id);

    if (updateEnrollErr) throw updateEnrollErr;

    let finish = supabase.from('academy_lesson_progress')
      .update({ status: 'completed', completed_at: nowIso, updated_at: nowIso, reader_page: limit })
      .eq('user_id', user.id).eq('lesson_id', lessonId).eq('status', 'in_progress');
    if (!claim) finish = finish.eq('reader_page', limit);
    const { error: finishError } = await finish;
    if (finishError) throw finishError;
    return await success(streakUpdate.shieldConsumed);
  } catch (error) {
    if (error?.code === 'ACADEMY_LESSON_COMPLETE_TIMEOUT') {
      return res.status(503).json({
        success: false,
        code: 'ACADEMY_LESSON_COMPLETE_TIMEOUT',
        error: 'Academy lesson checkpoint timed out. Please retry shortly.',
      });
    }
    try {
      reportApiError(error, req);
    } catch (_) {}
    console.warn('[AcademyLessonComplete] Error:', error?.message || error);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
  };
}

export default createLessonCheckpointHandler();
