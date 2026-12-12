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
 *
 * Learning report (owner decision views), computed on the server:
 *   - lessonFunnel: every lesson in curriculum order with learners who reached
 *     it, completed it, and how many of those completers never reached the
 *     next lesson (drop-off).
 *   - missedQuestions: the most-missed graded questions of the CURRENT bank
 *     release (an answer counts only when its saved versionId equals the live
 *     question's versionId), with the review lesson and open Mistake Vault
 *     cards. Prompt text only: no options, keys or explanations leave here.
 * Signup funnel and most confusing pages (src/lib/academy/academyFunnelReport.server.mjs):
 *   - funnel: accounts created in the period -> started / finished Lesson 1
 *     -> finished Chapter 1-5 -> finished Course 1 -> started / finished
 *     Course 2, with step and overall conversion.
 *   - confusingPages.wrongAnswers: reader pages ranked by first-answer wrong
 *     rate (reader_answer telemetry, minimum sample per page).
 *   - confusingPages.stops: reader pages ranked by learners who stopped there
 *     and have not returned for 7+ days (academy_lesson_progress).
 * Entry first-screen A/B test (src/lib/academy/entryExperiment.mjs):
 *   - entryExperiment: per variant, exposures, starts of Lesson 1 and start
 *     rate, all / organic / paid, from academy_entry_* telemetry in the period.
 * Graduate funnel and Course 1 summary (src/lib/academy/academyGraduateFunnel.server.mjs):
 *   - graduateFunnel: graduated -> saw the First Seat card -> pressed it ->
 *     took a Club Arena seat -> finished 20 hands (academy_first_seat_funnel).
 *   - course1Summary: started Lesson 1, completed the last lesson, and the
 *     lessons that lose the most learners, from learningReport.lessonFunnel.
 * Wave 1-3 program health & 1x Diamond cap audit (src/lib/academy/academyProgramHealth.server.mjs):
 *   - programHealth: Play Limits, First Week At The Tables, Study Groups,
 *     Spaced Review Queue, Course 2 Progress, and live 590-Diamond 1x cap audit.
 * Counting runs in public.academy_learning_report (migration
 * 20261209220100_academy_learning_report.sql). When that function is not
 * installed the same math runs over bounded, paged reads and the response
 * says the sample was capped.
 * ===========================================================================
 */

import { sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey.js';
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import crypto from 'crypto';
import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import { ACADEMY_PHASES, ALL_COURSES, ALL_LESSONS, getLessonMetaById } from '../../../src/content/academy/curriculum.js';
import { getQuestionById } from '../../../src/content/academy/questionBank.server.js';
import { loadAcademyFunnelReport } from '../../../src/lib/academy/academyFunnelReport.server.mjs';
import { ENTRY_EVENTS, buildEntryExperimentReport } from '../../../src/lib/academy/entryExperiment.mjs';
import { buildCourse1Summary, loadGraduateFunnel } from '../../../src/lib/academy/academyGraduateFunnel.server.mjs';
import { loadAcademyProgramHealth } from '../../../src/lib/academy/academyProgramHealth.server.mjs';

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

// ─── Learning report ────────────────────────────────────────────────────────

export const LEARNING_REPORT_RPC = 'academy_learning_report';
/** A question needs this many answers before its miss rate is ranked. */
export const MISSED_QUESTION_MIN_ANSWERS = 5;
export const MISSED_QUESTION_LIMIT = 25;
/** Paged-read ceilings when the aggregate RPC is absent (rows per page, pages). */
export const PAGED_READ_SIZE = 1000;
export const PAGED_PROGRESS_PAGES = 20;
export const PAGED_ATTEMPT_READ_SIZE = 250;
export const PAGED_ATTEMPT_PAGES = 4;
export const PAGED_VAULT_PAGES = 10;

function count(value) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function pct(part, whole) {
  return whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0;
}

function isMissingFunctionError(err) {
  if (!err) return false;
  const code = String(err.code || '');
  return code === 'PGRST202' || code === '42883' || /could not find the function|function .* does not exist/i.test(String(err.message || ''));
}

/**
 * Per-lesson learner counts from raw progress rows (user_id, lesson_id,
 * status). `continued` is exact: completers of a lesson who have any row for
 * the next lesson in curriculum order.
 */
export function lessonStatsFromProgressRows(rows, lessonOrder = ALL_LESSONS.map((l) => l.id)) {
  const reachedBy = new Map();
  const completedBy = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const lessonId = typeof row?.lesson_id === 'string' ? row.lesson_id : '';
    const userId = typeof row?.user_id === 'string' ? row.user_id : '';
    if (!lessonId || !userId) continue;
    if (!reachedBy.has(lessonId)) reachedBy.set(lessonId, new Set());
    reachedBy.get(lessonId).add(userId);
    if (row.status === 'completed') {
      if (!completedBy.has(lessonId)) completedBy.set(lessonId, new Set());
      completedBy.get(lessonId).add(userId);
    }
  }
  const stats = new Map();
  lessonOrder.forEach((lessonId, index) => {
    const reached = reachedBy.get(lessonId) || new Set();
    const completed = completedBy.get(lessonId) || new Set();
    const nextReached = reachedBy.get(lessonOrder[index + 1]) || new Set();
    let continued = 0;
    for (const userId of completed) if (nextReached.has(userId)) continued += 1;
    stats.set(lessonId, { reached: reached.size, completed: completed.size, continued });
  });
  return stats;
}

/** Where learners stop: every lesson in curriculum order. */
export function buildLessonFunnel(lessonStats, { viewsByLesson } = {}) {
  const stats = lessonStats instanceof Map ? lessonStats : new Map();
  const views = viewsByLesson instanceof Map ? viewsByLesson : new Map();
  return ALL_LESSONS.map((lesson, index) => {
    const row = stats.get(lesson.id) || {};
    const reached = count(row.reached);
    const completed = Math.min(count(row.completed), reached || count(row.completed));
    const isLast = index === ALL_LESSONS.length - 1;
    const continued = isLast ? 0 : Math.min(count(row.continued), completed);
    const stoppedAfter = isLast ? 0 : completed - continued;
    return {
      order: index + 1,
      lessonId: lesson.id,
      title: lesson.title,
      courseId: lesson.courseId,
      courseTitle: lesson.courseTitle,
      phaseId: lesson.phaseId,
      reached,
      completed,
      completionPct: pct(completed, reached),
      stalledInLesson: Math.max(0, reached - completed),
      nextLessonId: isLast ? null : ALL_LESSONS[index + 1].id,
      continuedToNext: continued,
      stoppedAfter,
      dropOffPct: isLast ? null : pct(stoppedAfter, completed),
      views: count(views.get(lesson.id)),
    };
  });
}

/**
 * Most-missed graded questions of the current bank release.
 * `questionStats` rows: { question_id, version_id, attempts, misses }.
 */
export function buildMissedQuestions(questionStats, {
  vaultOpen,
  minAnswers = MISSED_QUESTION_MIN_ANSWERS,
  limit = MISSED_QUESTION_LIMIT,
  lookupQuestion = getQuestionById,
} = {}) {
  const vault = vaultOpen instanceof Map ? vaultOpen : new Map();
  const totals = new Map();
  let staleAnswers = 0;
  for (const row of Array.isArray(questionStats) ? questionStats : []) {
    const questionId = typeof row?.question_id === 'string' ? row.question_id : '';
    const question = questionId ? lookupQuestion(questionId) : null;
    const attempts = count(row?.attempts);
    if (!question || !question.versionId || row.version_id !== question.versionId) {
      staleAnswers += attempts;
      continue;
    }
    const entry = totals.get(questionId) || { question, attempts: 0, misses: 0 };
    entry.attempts += attempts;
    entry.misses += Math.min(count(row.misses), attempts);
    totals.set(questionId, entry);
  }
  const floor = Math.max(1, count(minAnswers));
  const ranked = [...totals.values()]
    .filter((entry) => entry.attempts >= floor && entry.misses > 0)
    .map(({ question, attempts, misses }) => {
      const lesson = question.reviewLessonId ? getLessonMetaById(question.reviewLessonId) : null;
      return {
        questionId: question.id,
        prompt: question.prompt,
        reviewLessonId: question.reviewLessonId || null,
        reviewLessonTitle: lesson?.title || null,
        courseTitle: lesson?.courseTitle || null,
        attempts,
        misses,
        missRatePct: pct(misses, attempts),
        openVaultCards: count(vault.get(question.id)),
      };
    })
    .sort((a, b) => b.missRatePct - a.missRatePct || b.misses - a.misses || (a.questionId < b.questionId ? -1 : 1));
  return {
    questions: ranked.slice(0, Math.max(0, count(limit))),
    rankedCount: ranked.length,
    minAnswers: floor,
    staleAnswersExcluded: staleAnswers,
  };
}

/** Graded answers grouped by (questionId, versionId) from attempt rows. */
export function questionStatsFromAttemptRows(rows) {
  const grouped = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (row?.assessment_type === 'warmup') continue;
    const entries = Array.isArray(row?.submitted_answers) ? row.submitted_answers : [];
    for (const entry of entries) {
      if (typeof entry?.questionId !== 'string' || typeof entry.isCorrect !== 'boolean') continue;
      const key = `${entry.questionId}\u0000${entry.versionId || ''}`;
      const item = grouped.get(key) || { question_id: entry.questionId, version_id: entry.versionId || null, attempts: 0, misses: 0 };
      item.attempts += 1;
      if (!entry.isCorrect) item.misses += 1;
      grouped.set(key, item);
    }
  }
  return [...grouped.values()];
}

async function readPaged(build, pageSize, maxPages) {
  const rows = [];
  for (let page = 0; page < maxPages; page += 1) {
    const from = page * pageSize;
    const { data, error } = await build().range(from, from + pageSize - 1);
    if (error) return { rows, error, capped: false };
    const batch = Array.isArray(data) ? data : [];
    rows.push(...batch);
    if (batch.length < pageSize) return { rows, error: null, capped: false };
  }
  return { rows, error: null, capped: true };
}

/**
 * Load the learning report: aggregate RPC first, bounded paged reads when the
 * RPC is not installed. Never throws for a missing object; returns warnings.
 */
export async function loadLearningReport(supabase, { cutoffIso, viewsByLesson } = {}) {
  const warnings = [];
  let lessonStats = new Map();
  let questionStats = [];
  let vaultOpen = new Map();
  let source = 'aggregate';
  let sampled = false;

  const rpc = typeof supabase?.rpc === 'function'
    ? await supabase.rpc(LEARNING_REPORT_RPC, {
        p_since: cutoffIso,
        p_lesson_order: ALL_LESSONS.map((l) => l.id),
      })
    : { data: null, error: { code: 'PGRST202', message: 'rpc unavailable' } };

  if (!rpc.error && rpc.data && typeof rpc.data === 'object') {
    for (const row of Array.isArray(rpc.data.lessons) ? rpc.data.lessons : []) {
      if (typeof row?.lesson_id === 'string') lessonStats.set(row.lesson_id, row);
    }
    questionStats = Array.isArray(rpc.data.questions) ? rpc.data.questions : [];
    for (const row of Array.isArray(rpc.data.vault) ? rpc.data.vault : []) {
      if (typeof row?.question_id === 'string') vaultOpen.set(row.question_id, count(row.open));
    }
  } else if (rpc.error && !isMissingFunctionError(rpc.error)) {
    throw rpc.error;
  } else {
    source = 'paged';
    const [progress, attempts, vault] = await Promise.all([
      readPaged(() => supabase
        .from('academy_lesson_progress')
        .select('user_id, lesson_id, status')
        .order('id', { ascending: true }), PAGED_READ_SIZE, PAGED_PROGRESS_PAGES),
      readPaged(() => supabase
        .from('academy_assessment_attempts')
        .select('assessment_type, submitted_answers')
        .neq('assessment_type', 'warmup')
        .gte('graded_at', cutoffIso)
        .order('graded_at', { ascending: false }), PAGED_ATTEMPT_READ_SIZE, PAGED_ATTEMPT_PAGES),
      readPaged(() => supabase
        .from('academy_review_queue')
        .select('question_id')
        .is('mastered_at', null)
        .order('id', { ascending: true }), PAGED_READ_SIZE, PAGED_VAULT_PAGES),
    ]);
    for (const [name, result] of [['academy_lesson_progress', progress], ['academy_assessment_attempts', attempts], ['academy_review_queue', vault]]) {
      if (result.error) {
        if (isMissingRelationError(result.error)) warnings.push(`${name} table not yet migrated`);
        else throw result.error;
      }
      if (result.capped) sampled = true;
    }
    lessonStats = lessonStatsFromProgressRows(progress.rows);
    questionStats = questionStatsFromAttemptRows(attempts.rows);
    for (const row of vault.rows) {
      if (typeof row?.question_id === 'string') vaultOpen.set(row.question_id, (vaultOpen.get(row.question_id) || 0) + 1);
    }
    if (sampled) warnings.push('learning report read a capped sample; install academy_learning_report for full counts');
  }

  return {
    warnings,
    learningReport: {
      source,
      sampled,
      lessonFunnel: buildLessonFunnel(lessonStats, { viewsByLesson }),
      missedQuestions: buildMissedQuestions(questionStats, { vaultOpen }),
    },
  };
}

/** Anonymous lesson_view telemetry per lesson (already bounded upstream). */
export function lessonViewsFromEvents(events) {
  const views = new Map();
  for (const row of Array.isArray(events) ? events : []) {
    if (String(row?.event_type || '').toLowerCase() !== 'lesson_view') continue;
    const lessonId = typeof row?.lesson_id === 'string' ? row.lesson_id.trim() : '';
    if (lessonId) views.set(lessonId, (views.get(lessonId) || 0) + 1);
  }
  return views;
}

/** Academy entry A/B events in the period, paged (entryExperiment.mjs). */
export const ENTRY_EXPERIMENT_READ_PAGES = 20;
export async function loadEntryExperiment(supabase, { cutoffIso } = {}) {
  const result = await readPaged(() => supabase
    .from('academy_funnel_events')
    .select('event_type, result')
    // in-list: bounded to the two entry experiment event types.
    .in('event_type', ENTRY_EVENTS)
    .gte('created_at', cutoffIso)
    .order('created_at', { ascending: false }), PAGED_READ_SIZE, ENTRY_EXPERIMENT_READ_PAGES);
  if (result.error) throw result.error;
  return { ...buildEntryExperimentReport(result.rows), sampled: result.capped };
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

    // The learning report is additive: a failure there is reported and named
    // in warnings, and never takes the funnel and duel views down with it.
    let learning = { warnings: [], learningReport: null };
    try {
      learning = await loadLearningReport(supabase, {
        cutoffIso,
        viewsByLesson: lessonViewsFromEvents(eventRows),
      });
    } catch (learningErr) {
      try {
        reportApiError(learningErr, req);
      } catch (_) {}
      console.warn('[admin/academy-analytics] Learning report error:', learningErr?.message || learningErr);
      learning.warnings.push('learning report unavailable');
    }
    warnings.push(...learning.warnings);

    // Additive like the learning report: a failure is a named warning.
    let funnelReport = { funnel: null, confusingPages: null };
    try {
      const loadFunnel = deps.loadFunnelReportFn || loadAcademyFunnelReport;
      funnelReport = await loadFunnel(supabase, { cutoffIso });
      if (funnelReport?.sampled) warnings.push('signup funnel read a capped sample');
      if (funnelReport?.confusingPages?.topQuestions?.unavailable) warnings.push('academy_page_questions not readable yet; Top Questions By Page is empty');
    } catch (funnelErr) {
      try {
        reportApiError(funnelErr, req);
      } catch (_) {}
      console.warn('[admin/academy-analytics] Funnel report error:', funnelErr?.message || funnelErr);
      warnings.push('signup funnel unavailable');
    }

    // Entry first-screen A/B test, additive like the views above.
    let entryExperiment = null;
    try {
      entryExperiment = await (deps.loadEntryExperimentFn || loadEntryExperiment)(supabase, { cutoffIso });
      if (entryExperiment?.sampled) warnings.push('entry experiment read a capped sample');
    } catch (entryErr) {
      try {
        reportApiError(entryErr, req);
      } catch (_) {}
      console.warn('[admin/academy-analytics] Entry experiment error:', entryErr?.message || entryErr);
      warnings.push('entry experiment unavailable');
    }

    // Graduate first-seat funnel, additive like the views above.
    let graduateFunnel = null;
    try {
      const loadGraduates = deps.loadGraduateFunnelFn || loadGraduateFunnel;
      graduateFunnel = await loadGraduates(supabase);
      if (graduateFunnel?.sampled) warnings.push('graduate funnel followed the most recent graduates only');
    } catch (graduateErr) {
      try {
        reportApiError(graduateErr, req);
      } catch (_) {}
      console.warn('[admin/academy-analytics] Graduate funnel error:', graduateErr?.message || graduateErr);
      warnings.push('graduate funnel unavailable');
    }

    // Wave 1-3 program health & live 1x Diamond cap audit, additive like the views above.
    let programHealth = null;
    try {
      const loadProgramHealth = deps.loadProgramHealthFn || loadAcademyProgramHealth;
      const healthResult = await loadProgramHealth(supabase, { cutoffIso });
      if (healthResult && typeof healthResult === 'object' && 'programHealth' in healthResult) {
        programHealth = healthResult.programHealth || null;
        if (Array.isArray(healthResult.warnings) && healthResult.warnings.length > 0) {
          warnings.push(...healthResult.warnings);
        }
      } else {
        programHealth = healthResult || null;
      }
      if (programHealth?.sampled && !warnings.some((w) => /program health.*capped/i.test(w))) {
        warnings.push('program health read a capped sample');
      }
    } catch (healthErr) {
      try {
        reportApiError(healthErr, req);
      } catch (_) {}
      console.warn('[admin/academy-analytics] Program health error:', healthErr?.message || healthErr);
      warnings.push('program health unavailable');
    }

    return res.status(200).json({
      success: true,
      generatedAt: new Date().toISOString(),
      warnings,
      entryExperiment,
      ...report,
      learningReport: learning.learningReport,
      funnel: funnelReport?.funnel || null,
      confusingPages: funnelReport?.confusingPages || null,
      graduateFunnel,
      course1Summary: buildCourse1Summary(learning.learningReport?.lessonFunnel),
      programHealth,
    });
  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    try {
      reportApiError(err, req);
    } catch (_) {}
    console.warn('[admin/academy-analytics] Error:', err?.message || err);
    return res.status(500).json({ success: false, error: 'Unable to load academy analytics' });
  }
  };
}

export const createAdminAcademyAnalyticsHandler = createAcademyAnalyticsHandler;

// adminSession 'handler': this route authorises its own callers. requireAdminAccess: the owner role and the operator secrets are admitted beside platform admins.
// Listed in __tests__/admin-wrapper-requires-the-admin-role.law.test.mjs.
export default withAdminSecondFactor(createAcademyAnalyticsHandler(), { adminSession: 'handler' });
