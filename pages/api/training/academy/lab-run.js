/**
 * POST /api/training/academy/lab-run
 * ═══════════════════════════════════════════════════════════════════════════
 * Persists a completed Interactive Lab or Felt Lab (Tiers 1-5) run to
 * public.academy_lab_runs. When the learner clears Felt Lab Tier 5
 * (>= 10 hands, >= 80% accuracy), awards the server-verified
 * 'felt-lab-champion' mastery badge in academy_milestones with 0 Diamonds.
 * These runs are scored in the browser, so they never pay. The Diamonds for
 * the badge come only from a server-graded Champion Run
 * (/api/training/academy/felt-champion-run).
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { getServerUserWithFallback } from '../../../../src/lib/serverAuth.js';
import { createClient } from '../../../../src/lib/supabaseServerClient.js';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit.js';
import { withTiming, withTrainingQueryTimeout } from '../../../../src/utils/trainingApiUtils.js';
import { reportApiError } from '../../../../src/lib/apiErrorHandler.js';
import { ACADEMY_PROVENANCE } from '../../../../src/content/academy/curriculum.js';
import { computeUpdatedStreak } from '../../../../src/lib/academy/academyEngine.server.js';
import { loadAcademyProgressSnapshot } from './progress.js';

import { loadReaderEnrollment } from '../../../../src/lib/academy/readerCheckpoint.server.mjs';
import { storePracticeRun, validPracticeRunId } from '../../../../src/lib/academy/storePracticeRun.mjs';

const ACADEMY_ENROLLMENT_COLUMNS =
  'user_id, current_phase, current_day, highest_unlocked_phase, goal_track, placement_completed, placement_score_pct, streak_days, best_streak_days, streak_shields, last_activity_date, started_at, graduated_at, certificate_code, updated_at';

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

// 'felt-lab-champion' is deliberately absent: that lab id marks a
// server-graded Champion Run receipt, written only by felt-champion-run.js.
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
  'plo-variant-trap',
  'villain-story',
  'felt-lab-orbit',
]);

const MAX_METADATA_BYTES = 16 * 1024;

function parseIntBound(val, min, max, fallback = min) {
  if (val === null || val === undefined || (typeof val === 'string' && val.trim() === '')) {
    return fallback;
  }
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

export function createAcademyLabRunHandler(deps = {}) {
  return async function handler(req, res) {
  try {
    withTiming(res);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization');

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    if (deps.rateLimitFn ? !deps.rateLimitFn(req, res, LIMITS.write) : !applyRateLimit(req, res, LIMITS.write)) return;

    const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (!token) {
      return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    const supabase = deps.supabase || getSupabase();
    const resolveUser = deps.getUser || getServerUserWithFallback;
    const { user, error: authError } = await resolveUser(req, supabase);
    if (authError || !user?.id) {
      return res.status(401).json({ success: false, error: 'Invalid token' });
    }

    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    if (body.expectedUserId && body.expectedUserId !== user.id) {
      return res.status(409).json({ success: false, code: 'ACADEMY_READER_ACCOUNT_CHANGED',
        error: 'Reopen this activity under the current account.' });
    }
    const labId = String(body.labId || '').trim();
    if (!VALID_LAB_IDS.has(labId)) {
      return res.status(400).json({ success: false, error: 'Valid labId is required' });
    }

    const mode = String(body.mode || 'default').trim().slice(0, 64) || 'default';
    const rawTier =
      body.tier !== null && body.tier !== undefined && String(body.tier).trim() !== ''
        ? Number(body.tier)
        : null;
    const tier =
      rawTier !== null && Number.isInteger(rawTier) && rawTier >= 1 && rawTier <= 5 ? rawTier : null;

    const totalCount = parseIntBound(body.totalCount, 0, 500, 0);
    const correctCount = parseIntBound(body.correctCount, 0, totalCount, 0);
    const rawFallbackAccuracy =
      body.accuracyPct !== null &&
      body.accuracyPct !== undefined &&
      String(body.accuracyPct).trim() !== '' &&
      Number.isFinite(Number(body.accuracyPct))
        ? Math.max(0, Math.min(100, Math.round(Number(body.accuracyPct))))
        : 0;
    const accuracyPct =
      totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : rawFallbackAccuracy;
    const bestStreak = parseIntBound(body.bestStreak, 0, 500, 0);
    const durationSec = parseIntBound(body.durationSec, 0, 7200, 0);

    let safeMetadata = {};
    if (body.metadata && typeof body.metadata === 'object' && !Array.isArray(body.metadata)) {
      let serialized = '';
      try {
        serialized = JSON.stringify(body.metadata);
      } catch {
        return res.status(400).json({ success: false, error: 'Invalid metadata payload' });
      }
      if (Buffer.byteLength(serialized, 'utf8') > MAX_METADATA_BYTES) {
        return res.status(400).json({
          success: false,
          error: 'Metadata payload exceeds 16KB limit',
        });
      }
      safeMetadata = JSON.parse(serialized);
    }

    const now = deps.now ? new Date(deps.now) : new Date();
    const nowIso = now.toISOString();

    if (body.clientRunId !== undefined && !validPracticeRunId(body.clientRunId)) {
      return res.status(400).json({ success: false, error: 'Invalid practice run ID' });
    }
    const runRow = await storePracticeRun(supabase, {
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
    }, body.clientRunId);
    if (!runRow) return res.status(409).json({ success: false, error: 'Practice run ID already used' });

    if (totalCount > 0) {
      const enrollment = await loadReaderEnrollment(supabase, user.id, ACADEMY_ENROLLMENT_COLUMNS);

      const streakUpdate = computeUpdatedStreak({
        currentStreak: enrollment?.streak_days || 0,
        bestStreak: enrollment?.best_streak_days || 0,
        streakShields: enrollment?.streak_shields ?? 1,
        lastActivityDate: enrollment?.last_activity_date || null,
        ...(deps.now ? { todayDate: undefined } : {}),
      });

      const computedStreak = deps.now
        ? computeUpdatedStreak({
            currentStreak: enrollment?.streak_days || 0,
            bestStreak: enrollment?.best_streak_days || 0,
            streakShields: enrollment?.streak_shields ?? 1,
            lastActivityDate: enrollment?.last_activity_date || null,
            todayDate: new Intl.DateTimeFormat('en-CA', {
              timeZone: 'America/Chicago',
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
            }).format(now),
          })
        : streakUpdate;

      const { error: updateEnrollErr } = await supabase
        .from('academy_enrollments')
        .update({
          streak_days: computedStreak.streakDays,
          best_streak_days: computedStreak.bestStreakDays,
          ...(computedStreak.shieldConsumed ? { streak_shields: computedStreak.streakShields } : {}),
          last_activity_date: computedStreak.lastActivityDate,
          updated_at: nowIso,
        })
        .eq('user_id', user.id);
      if (updateEnrollErr) throw updateEnrollErr;
    }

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
          { onConflict: 'user_id,milestone_key', ignoreDuplicates: true }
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

    const loadSnapshot = deps.loadProgressSnapshotFn || loadAcademyProgressSnapshot;
    const progress = await withTrainingQueryTimeout(
      loadSnapshot(supabase, user.id),
      6_500,
      'ACADEMY_LAB_RUN_TIMEOUT',
    );

    return res.status(200).json({
      success: true,
      authority: ACADEMY_PROVENANCE.authority,
      run: runRow,
      badgeAwarded,
      progress,
    });
  } catch (error) {
    if (error?.code === 'ACADEMY_LAB_RUN_TIMEOUT') {
      return res.status(503).json({
        success: false,
        code: 'ACADEMY_LAB_RUN_TIMEOUT',
        error: 'Academy lab run timed out. Please retry shortly.',
      });
    }
    try {
      reportApiError(error, req);
    } catch (_) {}
    console.warn('[AcademyLabRun] Error:', error?.message || error);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
  };
}

export default createAcademyLabRunHandler();
