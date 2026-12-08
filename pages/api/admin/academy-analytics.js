/**
 * GET /api/admin/academy-analytics?days=7|30|90
 * ===========================================================================
 * Operator analytics aggregation endpoint for Zero-To-Hero Poker Academy.
 *
 * Auth (fail-closed):
 *   - x-admin-secret matching ADMIN_ROUTE_SECRET or ADMIN_SECRET
 *   - Authorization: Bearer <CRON_SECRET> or x-cron-secret matching CRON_SECRET
 *   - Authenticated Bearer JWT whose profile has is_admin=true or role in
 *     admin / superadmin / god / owner
 *
 * Queries:
 *   - public.academy_funnel_events (bounded .limit(5000), filtered by days)
 *   - public.academy_duel_challenges (bounded .limit(1000))
 *
 * Returns zero-PII funnel KPIs, Phase 1-5 drop-off, top courses, interactive
 * lab breakdowns, and recent signed Friend Duels.
 * ===========================================================================
 */

import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import crypto from 'crypto';
import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import { ACADEMY_PHASES, ALL_COURSES } from '../../../src/content/academy/curriculum.js';

const ALLOWED_DAYS = new Set([7, 30, 90]);
const ADMIN_ROLES = new Set(['admin', 'superadmin', 'god', 'owner']);

const COURSE_BY_ID = new Map(ALL_COURSES.map((c) => [c.id, c]));

function safeSecretEqual(candidate, expected) {
  if (!candidate || !expected || typeof candidate !== 'string' || typeof expected !== 'string') {
    return false;
  }
  const a = Buffer.from(candidate, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function hasOperatorSecret(req) {
  const headerAdminSecret = typeof req.headers['x-admin-secret'] === 'string'
    ? req.headers['x-admin-secret'].trim()
    : '';
  const headerCronSecret = typeof req.headers['x-cron-secret'] === 'string'
    ? req.headers['x-cron-secret'].trim()
    : '';
  const authHeader = typeof req.headers.authorization === 'string'
    ? req.headers.authorization.trim()
    : '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  const adminRouteSecret = (process.env.ADMIN_ROUTE_SECRET || '').trim();
  const adminSecret = (process.env.ADMIN_SECRET || '').trim();
  const cronSecret = (process.env.CRON_SECRET || '').trim();

  if (adminRouteSecret && safeSecretEqual(headerAdminSecret, adminRouteSecret)) return true;
  if (adminSecret && safeSecretEqual(headerAdminSecret, adminSecret)) return true;
  if (cronSecret && (safeSecretEqual(headerCronSecret, cronSecret) || safeSecretEqual(bearerToken, cronSecret))) {
    return true;
  }
  return false;
}

async function requireAdminAccess(req, res, supabase) {
  if (hasOperatorSecret(req)) {
    return { mode: 'secret' };
  }

  const authResult = await getServerUserWithFallback(req, supabase);
  if (authResult?.unavailable) {
    res.status(503).json({ success: false, error: 'Authentication service temporarily unavailable' });
    return null;
  }

  const user = authResult?.user;
  if (!user?.id) {
    res.status(401).json({ success: false, error: 'Authentication required' });
    return null;
  }

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('role, is_admin')
    .eq('id', user.id)
    .maybeSingle();

  const roleLower = typeof profile?.role === 'string' ? profile.role.trim().toLowerCase() : '';
  const isAuthorized = Boolean(profile?.is_admin === true || ADMIN_ROLES.has(roleLower));
  if (error || !profile || !isAuthorized) {
    res.status(403).json({ success: false, error: 'Platform admin access required' });
    return null;
  }

  return { mode: 'jwt', role: roleLower || 'admin' };
}

function parseDaysParam(raw) {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const parsed = Number.parseInt(String(value ?? '30'), 10);
  return ALLOWED_DAYS.has(parsed) ? parsed : 30;
}

function isMissingRelationError(err) {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '');
  return code === '42P01' || /does not exist|relation .* not found/i.test(msg);
}

export function aggregateAcademyAnalytics(
  events,
  duels,
  { days = 30, cutoffIso = '', placementAttempts = [] } = {}
) {
  const safeEvents = Array.isArray(events) ? events : [];
  const safeDuels = Array.isArray(duels) ? duels : [];
  const dbPlacementAttempts = Array.isArray(placementAttempts)
    ? placementAttempts.filter(
        (row) => !cutoffIso || !row?.graded_at || String(row.graded_at) >= cutoffIso
      ).length
    : Math.max(0, Math.floor(Number(placementAttempts || 0)));

  let lessonViews = 0;
  let lessonCompletions = 0;
  let telemetryPlacementStarts = 0;
  let telemetryPlacementCompletions = 0;
  let labRuns = 0;

  const phaseBuckets = new Map(
    ACADEMY_PHASES.map((phase) => [
      phase.id,
      {
        phaseId: phase.id,
        number: phase.number,
        title: phase.title,
        totalEvents: 0,
        lessonViews: 0,
        lessonCompletions: 0,
        labRuns: 0,
        examSubmits: 0,
      },
    ])
  );

  const courseBuckets = new Map();
  const labBuckets = new Map();

  for (const row of safeEvents) {
    const type = String(row?.event_type || '').trim().toLowerCase();
    const phaseId = typeof row?.phase_id === 'string' ? row.phase_id.trim() : '';
    const courseId = typeof row?.course_id === 'string' ? row.course_id.trim() : '';
    const labId = typeof row?.lab_id === 'string' ? row.lab_id.trim() : '';
    const result = typeof row?.result === 'string' && row.result.trim() ? row.result.trim() : 'recorded';
    const durationSec = Number.isFinite(Number(row?.duration_sec)) ? Math.max(0, Number(row.duration_sec)) : 0;

    if (type === 'lesson_view') lessonViews += 1;
    if (type === 'lesson_complete') lessonCompletions += 1;
    if (type === 'placement_start') telemetryPlacementStarts += 1;
    if (type === 'placement_complete') {
      telemetryPlacementCompletions += 1;
    } else if (
      type === 'exam_submit' &&
      (phaseId === 'placement' ||
        courseId === 'placement' ||
        result.toLowerCase().includes('placement'))
    ) {
      telemetryPlacementCompletions += 1;
    }
    if (type === 'lab_complete' || type === 'lab_run') labRuns += 1;

    const resolvedPhaseId =
      phaseBuckets.has(phaseId)
        ? phaseId
        : courseId && COURSE_BY_ID.has(courseId)
          ? COURSE_BY_ID.get(courseId).phaseId
          : '';

    if (resolvedPhaseId && phaseBuckets.has(resolvedPhaseId)) {
      const bucket = phaseBuckets.get(resolvedPhaseId);
      bucket.totalEvents += 1;
      if (type === 'lesson_view') bucket.lessonViews += 1;
      if (type === 'lesson_complete') bucket.lessonCompletions += 1;
      if (type === 'lab_complete' || type === 'lab_run') bucket.labRuns += 1;
      if (type === 'exam_submit') bucket.examSubmits += 1;
    }

    if (courseId && (type === 'lesson_view' || type === 'lesson_complete')) {
      const courseMeta = COURSE_BY_ID.get(courseId);
      let entry = courseBuckets.get(courseId);
      if (!entry) {
        entry = {
          courseId,
          title: courseMeta?.title || courseId,
          phaseId: courseMeta?.phaseId || resolvedPhaseId || 'unknown',
          lessonViews: 0,
          lessonCompletions: 0,
        };
        courseBuckets.set(courseId, entry);
      }
      if (type === 'lesson_view') entry.lessonViews += 1;
      if (type === 'lesson_complete') entry.lessonCompletions += 1;
    }

    if (labId && (type === 'lab_complete' || type === 'lab_run')) {
      let lab = labBuckets.get(labId);
      if (!lab) {
        lab = {
          labId,
          totalRuns: 0,
          totalDurationSec: 0,
          results: {},
        };
        labBuckets.set(labId, lab);
      }
      lab.totalRuns += 1;
      lab.totalDurationSec += durationSec;
      lab.results[result] = (lab.results[result] || 0) + 1;
    }
  }

  const placementCompletions = Math.max(telemetryPlacementCompletions, dbPlacementAttempts);
  const normalizedPlacementStarts = Math.max(telemetryPlacementStarts, placementCompletions);

  const windowDuels = cutoffIso
    ? safeDuels.filter((d) => typeof d?.created_at === 'string' && d.created_at >= cutoffIso)
    : safeDuels;

  const duelCreatedCount = windowDuels.length;
  let duelRematchCount = 0;
  let duelsWithRematch = 0;
  for (const duel of windowDuels) {
    const rematches = Math.max(0, Number(duel?.rematch_count || 0));
    duelRematchCount += rematches;
    if (rematches > 0) duelsWithRematch += 1;
  }
  const duelConversionPct =
    duelCreatedCount > 0
      ? Math.round((duelsWithRematch / duelCreatedCount) * 1000) / 10
      : 0;

  const topCourses = Array.from(courseBuckets.values())
    .map((c) => ({
      ...c,
      completionPct:
        c.lessonViews > 0
          ? Math.min(100, Math.round((c.lessonCompletions / c.lessonViews) * 1000) / 10)
          : c.lessonCompletions > 0
            ? 100
            : 0,
    }))
    .sort((a, b) => b.lessonCompletions - a.lessonCompletions || b.lessonViews - a.lessonViews)
    .slice(0, 10);

  const topLabs = Array.from(labBuckets.values())
    .map((lab) => ({
      labId: lab.labId,
      totalRuns: lab.totalRuns,
      avgDurationSec: lab.totalRuns > 0 ? Math.round(lab.totalDurationSec / lab.totalRuns) : 0,
      results: lab.results,
    }))
    .sort((a, b) => b.totalRuns - a.totalRuns)
    .slice(0, 15);

  const recentDuels = safeDuels.slice(0, 15).map((row) => ({
    code: String(row.duel_code || ''),
    creatorName: String(row.creator_name || 'Academy Challenger'),
    mode: row.mode === 'floor' ? 'floor' : 'showdown',
    score: Number(row.score || 0),
    total: Number(row.total || 5),
    rematchCount: Math.max(0, Number(row.rematch_count || 0)),
    bestChallengerScore:
      row.best_challenger_score !== null && row.best_challenger_score !== undefined
        ? Number(row.best_challenger_score)
        : null,
    createdAt: row.created_at || null,
  }));

  return {
    days,
    kpis: {
      totalEvents: safeEvents.length,
      lessonViews,
      lessonCompletions,
      placementStarts: normalizedPlacementStarts,
      placementCompletions,
      labRuns,
      duelCreatedCount,
      duelRematchCount,
      duelConversionPct,
    },
    phaseDropoff: Array.from(phaseBuckets.values()),
    topCourses,
    topLabs,
    recentDuels,
  };
}

export function createAcademyAnalyticsHandler(deps = {}) {
  return async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  if (deps.rateLimitFn ? !deps.rateLimitFn(req, res, LIMITS.read) : !applyRateLimit(req, res, LIMITS.read)) return;

  try {
    const supabase = deps.supabase || getServiceSupabase();
    const admin = deps.requireAdminFn
      ? await deps.requireAdminFn(req, res, supabase)
      : await requireAdminAccess(req, res, supabase);
    if (!admin) return;

    const days = parseDaysParam(req.query?.days);
    const cutoffIso = new Date(Date.now() - days * 86_400_000).toISOString();

    const [eventsRes, duelsRes, placementAttemptsRes] = await Promise.all([
      supabase
        .from('academy_funnel_events')
        .select('event_type, phase_id, course_id, lesson_id, lab_id, result, duration_sec, created_at')
        .gte('created_at', cutoffIso)
        .order('created_at', { ascending: false })
        .limit(5000),
      supabase
        .from('academy_duel_challenges')
        .select('duel_code, creator_name, mode, score, total, rematch_count, best_challenger_score, created_at')
        .order('created_at', { ascending: false })
        .limit(1000),
      supabase
        .from('academy_assessment_attempts')
        .select('id, graded_at')
        .eq('assessment_type', 'placement')
        .gte('graded_at', cutoffIso)
        .order('graded_at', { ascending: false })
        .limit(5000),
    ]);

    const warnings = [];
    let eventRows = [];
    if (eventsRes.error) {
      if (isMissingRelationError(eventsRes.error)) {
        warnings.push('academy_funnel_events table not yet migrated');
      } else {
        throw eventsRes.error;
      }
    } else {
      eventRows = eventsRes.data || [];
    }

    let duelRows = [];
    if (duelsRes.error) {
      if (isMissingRelationError(duelsRes.error)) {
        warnings.push('academy_duel_challenges table not yet migrated');
      } else {
        throw duelsRes.error;
      }
    } else {
      duelRows = duelsRes.data || [];
    }

    let placementAttemptRows = [];
    if (placementAttemptsRes?.error) {
      if (isMissingRelationError(placementAttemptsRes.error)) {
        warnings.push('academy_assessment_attempts table not yet migrated');
      } else {
        throw placementAttemptsRes.error;
      }
    } else {
      placementAttemptRows = placementAttemptsRes?.data || [];
    }

    const report = aggregateAcademyAnalytics(eventRows, duelRows, {
      days,
      cutoffIso,
      placementAttempts: placementAttemptRows,
    });

    return res.status(200).json({
      success: true,
      generatedAt: new Date().toISOString(),
      warnings,
      ...report,
    });
  } catch (err) {
    try {
      reportApiError(err, req);
    } catch (_) {}
    console.warn('[admin/academy-analytics] Error:', err?.message || err);
    return res.status(500).json({ success: false, error: 'Unable to load academy analytics' });
  }
  };
}

export default withAdminSecondFactor(createAcademyAnalyticsHandler());
