/**
 * ACADEMY BACKEND, SYNC, TELEMETRY, DUELS, CRON & SEO FORTRESS SUITE
 * ═══════════════════════════════════════════════════════════════════════════
 * Behavioral anti-regression proofs for all 10 Academy backend/sync/analytics
 * fixes + SEO starting-hand natural aliases + AcademyContextualBridge telemetry:
 *   1. grade.js: unpaid milestone retry + concurrent duplicate idempotency
 *   2. lab-run.js & academyEngine.server.js: streak advance, labActiveToday &
 *      America/Chicago generateCertificateCode year
 *   3. progress.js: accurate dueWarmupCount across >25 unmastered due items
 *   4. telemetry.js + academyTelemetry.js + admin/academy-analytics:
 *      placement_start / placement_complete & pack_* round-trip + DB placement fallback
 *   5. signup-welcome-back.js: strictly monotonic sequential deadlines (< 300_000)
 *   6. duel.js & duelContract.mjs: canonical DUEL_CODE_RE, unconfigured-secret
 *      verified:false, server-verified challengerAnswers, clientRematchId
 *      idempotent name update, and concurrent CAS rematch protection
 *   7. studyNotesSync.js: sp_academy_study_notes_owner_v1 cross-account isolation
 *   8. masteryIntelligence.js: totalLabRuns export + 20:00 CST daysSinceActivity === 0
 *   9. hands.js getStartingHand('aces') & all natural aliases + AcademyContextualBridge
 * ═══════════════════════════════════════════════════════════════════════════
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

import { getStartingHand, STARTING_HANDS } from '../src/content/learn/hands.js';
import { getAssessmentQuestions } from '../src/content/academy/questionBank.server.js';
import {
  DUEL_CODE_RE,
  chicagoDateString,
  generateCertificateCode,
  summarizeAcademyLabRuns,
} from '../src/lib/academy/academyEngine.server.js';
import {
  buildDeterministicDuelQuestions,
  gradeDuelChallengerAnswers,
  normalizeDuelCode,
} from '../src/lib/academy/duelContract.mjs';
import {
  ACADEMY_BOOKMARKS_KEY,
  ACADEMY_CASINO_WALKTHROUGH_KEY,
  ACADEMY_GRAD_BRIDGE_KEY,
  ACADEMY_LESSON_NOTES_KEY,
  ACADEMY_LINGO_MASTERED_KEY,
  ACADEMY_STUDY_NOTES_OWNER_KEY,
  clearUserScopedStudyNotesOnSignOut,
  loadLastVisitedForReader,
  saveLastVisitedForReader,
  flushPendingReaderPosition,
  resetReaderPositionCoalescer,
  hydrateAcademyStudyNotes,
} from '../src/lib/academy/studyNotesSync.js';
import { ACADEMY_LAST_VISITED_KEY } from '../src/lib/academy/academyPrefs.js';
import {
  buildAcademyStudyDataExport,
  computePillarFreshness,
} from '../src/lib/academy/masteryIntelligence.js';
import * as curriculumMod from '../src/content/academy/curriculum.js';
import * as questionBankMod from '../src/content/academy/questionBank.server.js';
import * as diamondRewardsMod from '../src/config/diamondRewards.js';
import * as academyEngineMod from '../src/lib/academy/academyEngine.server.js';
import * as duelContractMod from '../src/lib/academy/duelContract.mjs';
import * as storePracticeRunMod from '../src/lib/academy/storePracticeRun.mjs';
import * as courseLabResultMod from '../src/lib/academy/courseLabResult.mjs';

import * as readerCheckpointMod from '../src/lib/academy/readerCheckpoint.server.mjs';
import * as recentStudyFocusMod from '../src/lib/academy/recentStudyFocus.mjs';
import * as assessmentAttemptMod from '../src/lib/academy/assessmentAttempt.server.mjs';
import * as rewardLedgerMod from '../src/lib/academy/academyRewardLedger.server.mjs';
import * as funnelReportMod from '../src/lib/academy/academyFunnelReport.server.mjs';
import * as entryExperimentMod from '../src/lib/academy/entryExperiment.mjs';
import * as graduateFunnelMod from '../src/lib/academy/academyGraduateFunnel.server.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const React = require('react');
const ReactDOMServer = require('react-dom/server');

const transpiledApiCache = new Map();

function loadNextApiModule(relPath, overrides) {
  const absPath = path.join(ROOT, relPath);
  if (!overrides && transpiledApiCache.has(absPath)) {
    return transpiledApiCache.get(absPath);
  }
  const source = fs.readFileSync(absPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.React,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: absPath,
  }).outputText;

  const mod = { exports: {} };
  if (!overrides) transpiledApiCache.set(absPath, mod.exports);

  const localRequire = (specifier) => {
    if (overrides && Object.hasOwn(overrides, specifier)) return overrides[specifier];
    if (specifier === 'crypto' || specifier === 'node:crypto') return require('node:crypto');
    if (specifier.includes('curriculum')) return curriculumMod;
    if (specifier.includes('questionBank.server')) return questionBankMod;
    if (specifier.includes('academyEngine.server')) return academyEngineMod;
    if (specifier.includes('duelContract')) return duelContractMod;
    if (specifier.includes('storePracticeRun')) return storePracticeRunMod;
    if (specifier.endsWith('/assessmentSummary.mjs')) return createRequire(absPath)(specifier);
    if (specifier.includes('readerCheckpoint.server')) return readerCheckpointMod;
    if (specifier.includes('recentStudyFocus')) return recentStudyFocusMod;
    if (specifier.includes('assessmentAttempt.server')) return assessmentAttemptMod;
    if (specifier.includes('academyRewardLedger.server')) return rewardLedgerMod;
    if (specifier.includes('academyFunnelReport.server')) return funnelReportMod;
    if (specifier.includes('entryExperiment')) return entryExperimentMod;
    if (specifier.includes('academyGraduateFunnel.server')) return graduateFunnelMod;
    if (specifier.includes('courseLabResult')) return courseLabResultMod;
    if (specifier === './progress' || specifier === './progress.js') {
      return loadNextApiModule('pages/api/training/academy/progress.js');
    }
    if (specifier.includes('adminSecondFactor')) {
      return { withAdminSecondFactor: (handler) => handler };
    }
    // Tests pass deps.supabase; the caller-token client is never built here.
    if (specifier.includes('server/callerSupabase')) return { callerSupabase: () => { throw new Error('unmocked caller client'); } };
    if (specifier.includes('supabaseServerClient')) {
      return { createClient: () => null };
    }
    if (specifier.includes('apiSupabase')) {
      return { getServiceSupabase: () => null };
    }
    if (specifier.includes('serverAuth')) {
      return { getServerUserWithFallback: async () => ({ user: null, error: new Error('unmocked') }) };
    }
    if (specifier.includes('apiRateLimit')) {
      return { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } };
    }
    if (specifier.includes('trainingApiUtils')) {
      return { withTiming: () => {}, withTrainingQueryTimeout: (p) => p };
    }
    if (specifier.includes('apiErrorHandler')) {
      return { reportApiError: () => {} };
    }
    if (specifier.includes('awardGuard')) {
      return { safeAward: async () => ({ ok: false, data: null }) };
    }
    // Any other relative import resolves from the API file itself, as Next does.
    if (specifier.startsWith('.')) return createRequire(absPath)(specifier);
    return require(specifier);
  };

  new vm.Script(
    `(function(exports, require, module, __filename, __dirname) {\n${transpiled}\n})`,
    { filename: absPath }
  ).runInThisContext()(mod.exports, localRequire, mod, absPath, path.dirname(absPath));

  return mod.exports;
}

const { createLessonCheckpointHandler } = loadNextApiModule('pages/api/training/academy/lesson-complete.js');
const { createAcademyAssessmentHandler } = loadNextApiModule('pages/api/training/academy/assessment.js');
const { createAcademyGradeHandler: createSignedAttemptGradeHandler } = loadNextApiModule('pages/api/training/academy/grade.js');
// These suites predate server-issued attempts and exercise grading itself. The
// wrapper takes the attempt the assessment API would have issued to the same
// learner (one per draft submissionId, so replays keep their attempt). The
// attempt requirement is pinned in academy-private-assessments.test.mjs.
const TEST_ATTEMPT_SECRET = 'academy-fortress-attempt-secret';
function createAcademyGradeHandler(deps = {}) {
  const handler = createSignedAttemptGradeHandler({ attemptSecret: TEST_ATTEMPT_SECRET, ...deps });
  const issued = new Map();
  return async (req, res) => {
    const body = req.body;
    const type = body && typeof body === 'object' ? String(body.assessmentType || body.type || '') : '';
    if (type && !body.attempt && body.restoreRecordedPass !== true && deps.getUser &&
        assessmentAttemptMod.ATTEMPT_REQUIRED_TYPES.includes(type)) {
      const { user } = (await deps.getUser(req, deps.supabase)) || {};
      const targetId = type === 'capstone' ? 'capstone' : String(body.targetId || type);
      const questions = questionBankMod.getAssessmentQuestions(type, targetId);
      if (user?.id && questions) {
        const key = body.submissionId ? `${user.id}:${type}:${targetId}:${body.submissionId}` : null;
        let token = key && issued.get(key);
        if (!token) {
          token = assessmentAttemptMod.issueAssessmentAttempt({ secret: TEST_ATTEMPT_SECRET, userId: user.id, assessmentType: type,
            targetId, bankVersion: questionBankMod.ACADEMY_QUESTION_BANK_VERSION, questions }).token;
          if (key) issued.set(key, token);
        }
        req = { ...req, body: { ...body, attempt: token } };
      }
    }
    return handler(req, res);
  };
}
const { createAcademyLabRunHandler } = loadNextApiModule('pages/api/training/academy/lab-run.js');
const { loadAcademyProgressSnapshot, dailyStudySnapshot } = loadNextApiModule('pages/api/training/academy/progress.js');

test('daily study counts only the correct receipt types on the current Chicago day', () => {
  const now = new Date('2027-01-01T05:55:00Z');
  const prior = '2026-12-31T05:55:00Z';
  const recent = '2027-01-01T03:01:00Z';
  const empty = { date: '2026-12-31', warmup: false, lesson: false, assessment: false };
  assert.deepEqual(dailyStudySnapshot([
    { status: 'completed', completed_at: prior },
    { status: 'in_progress', completed_at: recent },
    { status: 'completed', completed_at: 'invalid' },
  ], [{ assessment_type: 'placement', graded_at: recent }], [{ assessment_type: 'warmup', graded_at: prior }], now), empty);
  const attempts = [{ assessment_type: 'phase_exam', target_id: 'phase-4', graded_at: recent }];
  const warmups = [{ assessment_type: 'warmup', graded_at: recent }];
  const lessons = [{ status: 'completed', completed_at: recent }];
  assert.deepEqual(dailyStudySnapshot(lessons, attempts, warmups, now),
    { ...empty, warmup: true, lesson: true, assessment: true });
  assert.deepEqual(dailyStudySnapshot(lessons, attempts, warmups, new Date('2027-01-01T06:00:00Z')),
    { ...empty, date: '2027-01-01' });
});
const { ALLOWED_EVENT_TYPES, createAcademyTelemetryHandler } = loadNextApiModule(
  'pages/api/training/academy/telemetry.js'
);
const { aggregateAcademyAnalytics, createAcademyAnalyticsHandler } = loadNextApiModule(
  'pages/api/admin/academy-analytics.js'
);
const {
  createAcademyDuelHandler,
  hasDuelSigningSecret,
  signDuelReceipt,
  verifyDuelSignature,
} = loadNextApiModule('pages/api/training/academy/duel.js');

function makeRes() {
  const headers = new Map();
  return {
    statusCode: 200,
    body: null,
    headers,
    setHeader(k, v) {
      headers.set(String(k).toLowerCase(), v);
    },
    getHeader(k) {
      return headers.get(String(k).toLowerCase());
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

function createStatefulAcademyDb(initial = {}, intercept = null) {
  let nextId = 1;
  const state = {
    training_tool_records: [...(initial.training_tool_records || [])],
    academy_enrollments: [...(initial.academy_enrollments || [])],
    academy_assessment_attempts: [...(initial.academy_assessment_attempts || [])],
    academy_review_queue: [...(initial.academy_review_queue || [])],
    academy_milestones: [...(initial.academy_milestones || [])],
    academy_lesson_progress: [...(initial.academy_lesson_progress || [])],
    academy_lab_runs: [...(initial.academy_lab_runs || [])],
    academy_funnel_events: [...(initial.academy_funnel_events || [])],
    academy_duel_challenges: [...(initial.academy_duel_challenges || [])],
  };

  function matchesFilters(row, filters) {
    return filters.every((fn) => fn(row));
  }

  function makeBuilder(tableName) {
    const rows = state[tableName];
    if (!rows) throw new Error(`Unknown mock table: ${tableName}`);

    const filters = [];
    let pendingAction = 'select';
    let pendingPayload = null;
    let pendingOptions = {};
    let limitCount = null;
    const sorters = [];

    const execute = async (expectSingle) => {
      await Promise.resolve();
      const intercepted = intercept?.(tableName, pendingAction, pendingPayload, state);
      if (intercepted) return intercepted;
      if (pendingAction === 'insert') {
        const items = Array.isArray(pendingPayload) ? pendingPayload : [pendingPayload];
        const inserted = [];
        for (const item of items) {
          if (['academy_lab_runs', 'academy_assessment_attempts'].includes(tableName) && item.id) {
            const dup = rows.find((r) => r.id === item.id);
            if (dup) return { data: null, error: { code: '23505', message: 'duplicate key' } };
          }
          if (tableName === 'academy_duel_challenges' && item.duel_code) {
            const dup = rows.find((r) => r.duel_code === item.duel_code);
            if (dup) return { data: null, error: { code: '23505', message: 'duplicate duel_code' } };
          }
          const created = { id: item.id || `${tableName}-${nextId++}`, ...item };
          rows.push(created);
          inserted.push({ ...created });
        }
        return {
          data: expectSingle ? inserted[0] ?? null : inserted,
          error: null,
        };
      }

      if (pendingAction === 'upsert') {
        const items = Array.isArray(pendingPayload) ? pendingPayload : [pendingPayload];
        const conflictCols = String(pendingOptions.onConflict || '')
          .split(',')
          .map((c) => c.trim())
          .filter(Boolean);
        const ignoreDuplicates = Boolean(pendingOptions.ignoreDuplicates);
        const returned = [];

        for (const item of items) {
          const existingIdx =
            conflictCols.length > 0
              ? rows.findIndex((r) => conflictCols.every((col) => r[col] === item[col]))
              : -1;
          if (existingIdx >= 0) {
            if (!ignoreDuplicates) {
              rows[existingIdx] = { ...rows[existingIdx], ...item };
              returned.push({ ...rows[existingIdx] });
            }
          } else {
            const created = { id: item.id || `${tableName}-${nextId++}`, ...item };
            rows.push(created);
            returned.push({ ...created });
          }
        }
        return {
          data: expectSingle ? returned[0] ?? null : returned,
          error: null,
        };
      }

      if (pendingAction === 'update') {
        const matched = rows.filter((r) => matchesFilters(r, filters));
        const updated = matched.map((target) => {
          Object.assign(target, pendingPayload);
          return { ...target };
        });
        return {
          data: expectSingle ? updated[0] ?? null : updated,
          error: null,
        };
      }

      // SELECT
      let result = rows.filter((r) => matchesFilters(r, filters)).map((r) => ({ ...r }));
      for (let i = sorters.length - 1; i >= 0; i -= 1) {
        const { col, ascending } = sorters[i];
        result.sort((a, b) => {
          if (a[col] === b[col]) return 0;
          if (a[col] === undefined || a[col] === null) return 1;
          if (b[col] === undefined || b[col] === null) return -1;
          return (a[col] < b[col] ? -1 : 1) * (ascending ? 1 : -1);
        });
      }
      if (limitCount !== null) {
        result = result.slice(0, limitCount);
      }
      return {
        data: expectSingle ? result[0] ?? null : result,
        error: null,
      };
    };

    const builder = {
      select() {
        return builder;
      },
      insert(payload) {
        pendingAction = 'insert';
        pendingPayload = payload;
        return builder;
      },
      upsert(payload, options = {}) {
        pendingAction = 'upsert';
        pendingPayload = payload;
        pendingOptions = options;
        return builder;
      },
      update(payload) {
        pendingAction = 'update';
        pendingPayload = payload;
        return builder;
      },
      eq(col, val) {
        filters.push((r) => r[col] === val);
        return builder;
      },
      neq(col, val) {
        filters.push((r) => r[col] !== val);
        return builder;
      },
      is(col, val) {
        filters.push((r) => (val === null ? r[col] === null || r[col] === undefined : r[col] === val));
        return builder;
      },
      lte(col, val) {
        filters.push((r) => r[col] !== null && r[col] !== undefined && String(r[col]) <= String(val));
        return builder;
      },
      gte(col, val) {
        filters.push((r) => r[col] !== null && r[col] !== undefined && String(r[col]) >= String(val));
        return builder;
      },
      lt(col, val) {
        filters.push(r => r[col] < val);
        return builder;
      },
      gt(col, val) {
        filters.push((r) => r[col] > val);
        return builder;
      },
      contains(col, obj) {
        filters.push((r) => {
          const target = r[col];
          if (!target || typeof target !== 'object') return false;
          return Object.entries(obj).every(([k, v]) => target[k] === v);
        });
        return builder;
      },
      order(col, { ascending = true } = {}) {
        sorters.push({ col, ascending });
        return builder;
      },
      limit(n) {
        limitCount = n;
        return builder;
      },
      single() { return execute(true); },
      maybeSingle() {
        return execute(true);
      },
      then(onFulfilled, onRejected) {
        return execute(false).then(onFulfilled, onRejected);
      },
    };

    return builder;
  }

  return {
    state,
    async rpc(name, args) {
      if (name === 'record_academy_reward_milestone') {
        const pass = state.academy_assessment_attempts.find(row => row.id === args.p_attempt_id && row.user_id === args.p_user_id && row.passed);
        assert.ok(pass, 'a reward needs the caller\'s own passing attempt');
        const course = args.p_milestone_key === `academy_course_complete:${pass.target_id}` && pass.assessment_type === 'course_quiz';
        const perfect = args.p_milestone_key === `academy_perfect_score:${pass.target_id}` &&
          ['phase_exam', 'capstone'].includes(pass.assessment_type) && pass.correct_count === pass.total_count;
        assert.ok(course || perfect, 'the reward must match its qualifying attempt');
        const had = state.academy_milestones.some(row => row.user_id === args.p_user_id && row.milestone_key === args.p_milestone_key);
        if (!had) state.academy_milestones.push({ id: 'milestone-' + nextId++, user_id: args.p_user_id,
          milestone_key: args.p_milestone_key, badge_slug: args.p_badge_slug, diamonds_awarded: args.p_diamonds_awarded,
          award_reason: args.p_award_reason, awarded_at: pass.graded_at });
        return { data: !had, error: null };
      }
      if (name === 'fn_upsert_academy_reader_position') {
        const existing = state.training_tool_records.find(
          (row) => row.user_id === args.p_user_id && row.tool_id === 'academy-study-notes' && row.record_key === 'reader-position'
        );
        if (!existing) {
          state.training_tool_records.push({
            id: 'tr-' + nextId++,
            user_id: args.p_user_id,
            tool_id: 'academy-study-notes',
            record_key: 'reader-position',
            record_type: 'reader-position',
            data: args.p_data,
            updated_at: args.p_updated_at,
          });
        } else if (String(existing.updated_at) < String(args.p_updated_at)) {
          existing.data = args.p_data;
          existing.updated_at = args.p_updated_at;
        }
        return { data: true, error: null };
      }
      assert.equal(name, 'record_academy_pass_milestone');
      const pass = state.academy_assessment_attempts.find(row => row.id === args.p_attempt_id && row.user_id === args.p_user_id && row.passed);
      assert.ok(pass);
      const owner = state.academy_enrollments.find(row => row.user_id === args.p_user_id);
      assert.ok(owner);
      const had = state.academy_milestones.some(row => row.user_id === args.p_user_id && row.milestone_key === args.p_milestone_key);
      if (!had) {
        state.academy_milestones.push({ id: 'milestone-' + nextId++, user_id: args.p_user_id,
          milestone_key: args.p_milestone_key, badge_slug: args.p_badge_slug, diamonds_awarded: args.p_diamonds_awarded,
          award_reason: args.p_award_reason, awarded_at: pass.graded_at });
        owner.streak_shields = Math.min(5, (owner.streak_shields ?? 1) + 1);
      }
      return { data: !had, error: null };
    },
    from(tableName) {
      return makeBuilder(tableName);
    },
  };
}

function completedFirstChapter(uid) {
  const phase = curriculumMod.ACADEMY_PHASES[0];
  return {
    academy_lesson_progress: phase.courses.flatMap(course => course.lessons.map(lesson => ({
      user_id: uid, lesson_id: lesson.id, status: 'completed',
    }))),
    academy_assessment_attempts: phase.courses.map(course => ({
      user_id: uid, assessment_type: 'course_quiz', target_id: course.id, passed: true, score_pct: 100,
    })),
  };
}

test('1. grade.js retries stranded unpaid milestone diamonds without extra shields and enforces concurrent duplicate idempotency', async () => {
  const phase1Questions = getAssessmentQuestions('phase_exam', 'phase-1');
  // One miss still passes the exam but earns no perfect-score bonus, so this
  // test exercises the phase milestone alone.
  const allCorrectAnswers = phase1Questions.map((q, index) => ({
    questionId: q.id,
    selectedOptionId: index === 0 ? q.options.find(option => option.id !== q.correctOptionId).id : q.correctOptionId,
  }));

  // Part A: Stranded diamonds_awarded === 0 retry recovery
  const dbRetry = createStatefulAcademyDb({
    ...completedFirstChapter('user-grade-1'),
    academy_enrollments: [
      {
        user_id: 'user-grade-1',
        current_phase: 1,
        current_day: 5,
        highest_unlocked_phase: 1,
        goal_track: 'live_cash',
        streak_days: 2,
        best_streak_days: 2,
        streak_shields: 1,
        last_activity_date: chicagoDateString(new Date()),
      },
    ],
  });

  let safeAwardCalls = 0;
  let shouldCatalogBeReady = false;
  const handlerRetry = createAcademyGradeHandler({
    supabase: dbRetry,
    rateLimitFn: () => true,
    getUser: async () => ({ user: { id: 'user-grade-1' }, error: null }),
    serviceRoleConfigured: true,
    safeAwardFn: async () => {
      safeAwardCalls += 1;
      if (!shouldCatalogBeReady) {
        return { ok: false, migrationMissing: true, data: null };
      }
      return { ok: true, data: { awarded: 25, reason: 'ok' } };
    },
  });

  const makeReq = () => ({
    method: 'POST',
    headers: { authorization: 'Bearer test-jwt' },
    body: {
      assessmentType: 'phase_exam',
      bankVersion: questionBankMod.ACADEMY_QUESTION_BANK_VERSION,
      targetId: 'phase-1',
      answers: allCorrectAnswers,
    },
  });

  // Attempt 1: catalog temporarily unavailable -> milestone row recorded with diamonds_awarded: 0, +1 shield granted
  const res1 = makeRes();
  await handlerRetry(makeReq(), res1);
  assert.equal(res1.statusCode, 200);
  assert.equal(safeAwardCalls, 1);
  assert.equal(res1.body.milestoneAwarded.firstTime, true);
  assert.equal(res1.body.milestoneAwarded.diamondsAwarded, 0);
  assert.equal(dbRetry.state.academy_milestones.length, 1);
  assert.equal(dbRetry.state.academy_milestones[0].diamonds_awarded, 0);
  assert.equal(dbRetry.state.academy_enrollments[0].streak_shields, 2);

  // Attempt 2: catalog now ready -> safeAward retried, diamonds_awarded updated to 25, shield NOT incremented again
  shouldCatalogBeReady = true;
  const res2 = makeRes();
  await handlerRetry(makeReq(), res2);
  assert.equal(res2.statusCode, 200);
  assert.equal(safeAwardCalls, 2);
  assert.equal(res2.body.milestoneAwarded.firstTime, false);
  assert.equal(res2.body.milestoneAwarded.diamondsAwarded, 25);
  assert.equal(dbRetry.state.academy_milestones[0].diamonds_awarded, 25);
  assert.equal(dbRetry.state.academy_enrollments[0].streak_shields, 2, 'must not grant second shield on retry');

  // Attempt 3: already paid -> safeAward NOT called again, milestoneAwarded is null, shield stays 2
  const res3 = makeRes();
  await handlerRetry(makeReq(), res3);
  assert.equal(res3.statusCode, 200);
  assert.equal(safeAwardCalls, 2, 'safeAward must not fire once diamonds_awarded > 0');
  assert.equal(res3.body.milestoneAwarded, null);
  assert.equal(dbRetry.state.academy_enrollments[0].streak_shields, 2);

  // Part B: Concurrent double-submit race when !existingMilestone
  const dbRace = createStatefulAcademyDb({
    ...completedFirstChapter('user-race-1'),
    academy_enrollments: [
      {
        user_id: 'user-race-1',
        current_phase: 1,
        current_day: 5,
        highest_unlocked_phase: 1,
        goal_track: 'live_cash',
        streak_days: 1,
        best_streak_days: 1,
        streak_shields: 1,
        last_activity_date: chicagoDateString(new Date()),
      },
    ],
  });

  let awardClaimed = false;
  const handlerRace = createAcademyGradeHandler({
    supabase: dbRace,
    rateLimitFn: () => true,
    getUser: async () => ({ user: { id: 'user-race-1' }, error: null }),
    serviceRoleConfigured: true,
    safeAwardFn: async () => {
      await new Promise((r) => setTimeout(r, 10));
      if (!awardClaimed) {
        awardClaimed = true;
        return { ok: true, data: { awarded: 25, reason: 'ok' } };
      }
      return { ok: true, data: { awarded: 0, reason: 'already_claimed_lifetime' } };
    },
  });

  const raceResA = makeRes();
  const raceResB = makeRes();
  await Promise.all([handlerRace(makeReq(), raceResA), handlerRace(makeReq(), raceResB)]);

  assert.equal(raceResA.statusCode, 200);
  assert.equal(raceResB.statusCode, 200);
  const firstTimeFlags = [
    raceResA.body.milestoneAwarded?.firstTime,
    raceResB.body.milestoneAwarded?.firstTime,
  ].sort();
  assert.deepEqual(firstTimeFlags, [false, true], 'exactly one concurrent request wins firstTime=true');
  assert.equal(dbRace.state.academy_milestones.length, 1);
  assert.equal(dbRace.state.academy_milestones[0].diamonds_awarded, 25);
  assert.equal(dbRace.state.academy_enrollments[0].streak_shields, 2, 'only +1 shield granted across race');
});

test('1b. course quizzes and perfect exams pay their Diamond bonus once per target, and a refused award is paid on the next pass', async () => {
  const uid = 'user-bonus-1';
  const enrollment = { user_id: uid, current_phase: 1, current_day: 5, highest_unlocked_phase: 1, goal_track: 'live_cash',
    streak_days: 1, best_streak_days: 1, streak_shields: 1, last_activity_date: chicagoDateString(new Date()) };
  const chapter = completedFirstChapter(uid);
  const db = createStatefulAcademyDb({
    academy_lesson_progress: chapter.academy_lesson_progress,
    academy_assessment_attempts: chapter.academy_assessment_attempts.filter(row => row.target_id !== 'course-1-4'),
    academy_enrollments: [enrollment],
  });
  const ledger = [];
  let refuse = true;
  const handler = createAcademyGradeHandler({
    supabase: db, rateLimitFn: () => true, serviceRoleConfigured: true,
    getUser: async () => ({ user: { id: uid }, error: null }),
    safeAwardFn: async (_db, args) => {
      if (ledger.some(row => row.p_reference_id === args.p_reference_id)) return { ok: true, data: { awarded: 0, reason: 'duplicate' } };
      if (args.p_action_key === 'academy_course_complete' && refuse) return { ok: true, data: { awarded: 0, reason: 'diamond_issuance_frozen' } };
      const amount = { academy_course_complete: 5, academy_perfect_score: 10, academy_phase_1_complete: 25 }[args.p_action_key];
      ledger.push(args);
      return { ok: true, data: { awarded: amount, reason: 'ok' } };
    },
  });
  const submit = async (assessmentType, targetId, missFirst = false) => {
    const questions = getAssessmentQuestions(assessmentType, targetId);
    const res = makeRes();
    await handler({ method: 'POST', headers: { authorization: 'Bearer test-jwt' }, body: {
      assessmentType, targetId, bankVersion: questionBankMod.ACADEMY_QUESTION_BANK_VERSION,
      answers: questions.map((q, index) => ({ questionId: q.id,
        selectedOptionId: missFirst && index === 0 ? q.options.find(o => o.id !== q.correctOptionId).id : q.correctOptionId })),
    } }, res);
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    return res.body;
  };

  const refused = await submit('course_quiz', 'course-1-4');
  assert.deepEqual(refused.rewardsAwarded.map(r => [r.milestoneKey, r.diamondsAwarded, r.awardReason]),
    [['academy_course_complete:course-1-4', 0, 'diamond_issuance_frozen']]);
  refuse = false;
  const paid = await submit('course_quiz', 'course-1-4');
  assert.deepEqual(paid.rewardsAwarded.map(r => [r.milestoneKey, r.diamondsAwarded, r.firstTime]),
    [['academy_course_complete:course-1-4', 5, false]]);
  const again = await submit('course_quiz', 'course-1-4');
  assert.deepEqual(again.rewardsAwarded, [], 'a course pays once');

  const imperfect = await submit('phase_exam', 'phase-1', true);
  assert.deepEqual(imperfect.rewardsAwarded.map(r => r.milestoneKey), ['academy_phase_1_complete']);
  const perfect = await submit('phase_exam', 'phase-1');
  assert.deepEqual(perfect.rewardsAwarded.map(r => [r.milestoneKey, r.diamondsAwarded]), [['academy_perfect_score:phase-1', 10]]);
  await submit('phase_exam', 'phase-1');

  assert.deepEqual(ledger.map(row => row.p_reference_id).sort(), [
    'academy_course_complete:course-1-4:' + uid, 'academy_perfect_score:phase-1:' + uid, 'academy_phase_1_complete_' + uid,
  ].sort());
  const keys = db.state.academy_milestones.map(row => [row.milestone_key, row.diamonds_awarded]).sort();
  assert.deepEqual(keys, [['academy_course_complete:course-1-4', 5], ['academy_perfect_score:phase-1', 10], ['academy_phase_1_complete', 25]]);
});

test('1c. the Academy reward ladder matches the Diamond catalog and its SQL rows', () => {
  const { REWARDS } = diamondRewardsMod;
  const { ACADEMY_BONUS_REWARDS, academyDiamondRewardTotal } = curriculumMod;
  const sql = [
    '20261208213100_academy_bonus_reward_catalog_and_lesson_order.sql',
    '20261209231000_academy_felt_lab_champion_reward.sql',
  ].map(file => fs.readFileSync(new URL(`../supabase/migrations/${file}`, import.meta.url), 'utf8')).join('\n');
  for (const reward of Object.values(ACADEMY_BONUS_REWARDS)) {
    const entry = REWARDS[reward.actionKey];
    assert.equal(entry?.diamonds, reward.diamonds);
    assert.equal(entry.serverOnly, true);
    assert.equal(entry.countsTowardDailyCap, false);
    assert.match(sql, new RegExp(`\\('${reward.actionKey}',\\s*${reward.diamonds},`));
  }
  assert.deepEqual(academyDiamondRewardTotal(), { milestones: 300, courses: 100, perfect: 60, labs: 25, total: 485 });
});

test('2. lab-run.js advances America/Chicago streak, summarizeAcademyLabRuns reports labActiveToday, and generateCertificateCode uses Chicago year', async () => {
  // 2027-01-01T03:30:00Z is 2026-12-31 21:30 CST in America/Chicago!
  const newYearsEveCst = new Date('2027-01-01T03:30:00.000Z');
  const certCode = generateCertificateCode(newYearsEveCst);
  assert.match(certCode, /^SP-Z2H-2026-[A-F0-9]{6}$/, 'must use America/Chicago calendar year 2026, not UTC 2027');

  const db = createStatefulAcademyDb({
    academy_enrollments: [
      {
        user_id: 'user-lab-1',
        current_phase: 1,
        current_day: 2,
        highest_unlocked_phase: 1,
        goal_track: 'live_cash',
        streak_days: 3,
        best_streak_days: 4,
        streak_shields: 1,
        last_activity_date: '2026-12-30',
      },
    ],
  });

  const labHandler = createAcademyLabRunHandler({
    supabase: db,
    rateLimitFn: () => true,
    getUser: async () => ({ user: { id: 'user-lab-1' }, error: null }),
    now: newYearsEveCst,
    loadProgressSnapshotFn: async (sb, uid) => ({
      enrollment: sb.state.academy_enrollments.find((e) => e.user_id === uid),
      labSummary: summarizeAcademyLabRuns(sb.state.academy_lab_runs, [], newYearsEveCst),
    }),
  });

  const res = makeRes();
  await labHandler(
    {
      method: 'POST',
      headers: { authorization: 'Bearer test-jwt' },
      body: {
        labId: 'pot-odds-outs',
        mode: 'default',
        correctCount: 9,
        totalCount: 10,
        bestStreak: 6,
        durationSec: 45,
      },
    },
    res
  );

  assert.equal(res.statusCode, 200);
  const updatedEnrollment = db.state.academy_enrollments[0];
  assert.equal(updatedEnrollment.streak_days, 4, 'lab-run with totalCount > 0 must increment streak');
  assert.equal(updatedEnrollment.best_streak_days, 4);
  assert.equal(updatedEnrollment.last_activity_date, '2026-12-31');
  assert.equal(res.body.progress.labSummary.labActiveToday, true);

  // Next day in Chicago -> labActiveToday becomes false
  const jan1NoonCst = new Date('2027-01-01T18:00:00.000Z');
  assert.equal(
    summarizeAcademyLabRuns(db.state.academy_lab_runs, jan1NoonCst).labActiveToday,
    false
  );
});

test('3. progress.js computes accurate dueWarmupCount across >25 unmastered due items instead of clamping at 25', async () => {
  const pastIso = new Date(Date.now() - 3600_000).toISOString();
  const futureIso = new Date(Date.now() + 86_400_000).toISOString();
  const reviewRows = [];
  for (let i = 1; i <= 38; i += 1) {
    reviewRows.push({
      id: `rq-due-${i}`,
      user_id: 'user-vault-38',
      question_id: `q-${i}`,
      concept_tag: 'pot_odds',
      review_lesson_id: 'lesson-3-4-2',
      leitner_box: 1,
      miss_count: 2,
      next_review_at: pastIso,
      mastered_at: null,
      updated_at: pastIso,
    });
  }
  reviewRows.push({
    id: 'rq-future',
    user_id: 'user-vault-38',
    question_id: 'q-future',
    concept_tag: 'pot_odds',
    review_lesson_id: 'lesson-3-4-2',
    leitner_box: 2,
    miss_count: 1,
    next_review_at: futureIso,
    mastered_at: null,
    updated_at: pastIso,
  });
  reviewRows.push({
    id: 'rq-mastered',
    user_id: 'user-vault-38',
    question_id: 'q-mastered',
    concept_tag: 'pot_odds',
    review_lesson_id: 'lesson-3-4-2',
    leitner_box: 4,
    miss_count: 1,
    next_review_at: pastIso,
    mastered_at: pastIso,
    updated_at: pastIso,
  });

  const db = createStatefulAcademyDb({
    academy_review_queue: reviewRows,
  });

  const snapshot = await loadAcademyProgressSnapshot(db, 'user-vault-38');
  assert.equal(snapshot.dueReviews.length, 25, 'dueReviews warmup payload stays bounded at 25');
  assert.equal(snapshot.summary.dueWarmupCount, 38, 'dueWarmupCount must reflect all 38 unmastered due items');
});

test('4. telemetry + admin/academy-analytics support placement_start, placement_complete, pack_* phaseIds, DB placement fallback, and mobile-safe UI contracts', async () => {
  assert.ok(ALLOWED_EVENT_TYPES.has('placement_start'));
  assert.ok(ALLOWED_EVENT_TYPES.has('placement_complete'));

  const db = createStatefulAcademyDb({
    academy_assessment_attempts: [
      { id: 'att-1', assessment_type: 'placement', graded_at: new Date().toISOString() },
      { id: 'att-2', assessment_type: 'placement', graded_at: new Date().toISOString() },
      { id: 'att-3', assessment_type: 'placement', graded_at: new Date().toISOString() },
    ],
  });

  // Only the production site stores funnel rows (isProductionRuntime), so this
  // handler is told it is the production site.
  const telemetryHandler = createAcademyTelemetryHandler({
    supabase: db,
    rateLimitFn: () => true,
    env: { VERCEL_ENV: 'production' },
  });

  // Client queue -> telemetry endpoint round-trip for placement_* and all 5 pack_* IDs
  const prevWindow = globalThis.window;
  let fakeNow = Date.now();
  const realDateNow = Date.now;
  Date.now = () => fakeNow;
  const scheduledTimers = [];
  const sessionMap = new Map();
  const postedPayloads = [];
  globalThis.window = {
    sessionStorage: {
      getItem: (k) => (sessionMap.has(k) ? sessionMap.get(k) : null),
      setItem: (k, v) => sessionMap.set(String(k), String(v)),
      removeItem: (k) => sessionMap.delete(String(k)),
    },
    navigator: { onLine: true },
    addEventListener: () => {},
    setTimeout: (fn, delay = 0) => {
      const id = scheduledTimers.length + 1;
      scheduledTimers.push({ id, at: fakeNow + Number(delay || 0), fn });
      return id;
    },
    clearTimeout: (id) => {
      const idx = scheduledTimers.findIndex((t) => t.id === id);
      if (idx >= 0) scheduledTimers.splice(idx, 1);
    },
    async fetch(_url, opts) {
      const parsed = JSON.parse(opts.body);
      postedPayloads.push(parsed);
      const tRes = makeRes();
      await telemetryHandler({ method: 'POST', body: parsed, headers: {} }, tRes);
      assert.equal(tRes.statusCode, 200);
      return { status: 200 };
    },
  };

  try {
    const telemetryClient = await import(`../src/lib/academy/academyTelemetry.js?fortress=${fakeNow}`);
    assert.ok(telemetryClient.ACADEMY_TELEMETRY_EVENT_TYPES.includes('placement_start'));
    assert.ok(telemetryClient.ACADEMY_TELEMETRY_EVENT_TYPES.includes('placement_complete'));

    assert.equal(telemetryClient.recordAcademyFunnelEvent('placement_start', { phaseId: 'placement' }), true);
    assert.equal(telemetryClient.recordAcademyFunnelEvent({ eventType: 'placement_complete', phaseId: 'placement', result: 'pass' }), true);

    for (const packId of ['pack_nine-max', 'pack_multiway', 'pack_plo', 'pack_bubble', 'pack_live-rules']) {
      assert.equal(
        telemetryClient.recordAcademyFunnelEvent({
          eventType: 'lab_complete',
          labId: 'felt-lab',
          phaseId: packId,
          result: '80pct',
        }),
        true,
        `${packId} must be accepted by STRUCTURAL_FIELDS.phaseId`
      );
    }

    for (let step = 0; step < 12; step += 1) {
      await new Promise((resolve) => setImmediate(resolve));
      if (scheduledTimers.length === 0) break;
      scheduledTimers.sort((a, b) => a.at - b.at);
      const next = scheduledTimers.shift();
      fakeNow = Math.max(fakeNow, next.at);
      next.fn();
    }
    await new Promise((resolve) => setImmediate(resolve));
  } finally {
    Date.now = realDateNow;
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }

  const deliveredEvents = postedPayloads.flatMap((p) => (Array.isArray(p.events) ? p.events : [p]));
  assert.equal(deliveredEvents.length, 7);
  for (const packId of ['pack_nine-max', 'pack_multiway', 'pack_plo', 'pack_bubble', 'pack_live-rules']) {
    assert.ok(
      db.state.academy_funnel_events.some((e) => e.phase_id === packId),
      `${packId} must persist in academy_funnel_events`
    );
  }

  // Admin analytics API merges telemetry (1 start, 1 complete) with 3 DB placement attempts -> completions=3, starts=3
  const analyticsHandler = createAcademyAnalyticsHandler({
    supabase: db,
    rateLimitFn: () => true,
    requireAdminFn: async () => ({ mode: 'secret' }),
  });
  const adminRes = makeRes();
  await analyticsHandler({ method: 'GET', query: { days: '30' }, headers: {} }, adminRes);
  assert.equal(adminRes.statusCode, 200);
  assert.equal(adminRes.body.kpis.placementCompletions, 3);
  assert.equal(adminRes.body.kpis.placementStarts, 3);

  // Also check when telemetryPlacementStarts (5) > dbPlacementAttempts (3) > telemetryPlacementCompletions (1)
  const agg = aggregateAcademyAnalytics(
    [
      { event_type: 'placement_start' },
      { event_type: 'placement_start' },
      { event_type: 'placement_start' },
      { event_type: 'placement_start' },
      { event_type: 'placement_start' },
      { event_type: 'placement_complete' },
    ],
    [],
    { days: 30, placementAttempts: [{ id: 1 }, { id: 2 }, { id: 3 }] }
  );
  assert.equal(agg.kpis.placementCompletions, 3);
  assert.equal(agg.kpis.placementStarts, 5);

  // Admin UI static hardening checks
  const adminUiSrc = fs.readFileSync(path.join(ROOT, 'pages/admin/academy-analytics.js'), 'utf8');
  assert.match(adminUiSrc, /authedFetch/);
  assert.doesNotMatch(adminUiSrc, /readLocalAccessToken/);
  assert.doesNotMatch(adminUiSrc, /\bfetch\s*\(/);
  assert.doesNotMatch(adminUiSrc, /fontSize:\s*(?:1[01]|[0-9])\b/, 'zero sub-12px font sizes in admin analytics');
  assert.match(adminUiSrc, /aria-pressed=\{active\}/);
  assert.match(adminUiSrc, /minHeight:\s*44/);
  assert.match(adminUiSrc, /repeat\(auto-fit,\s*minmax\(min\(100%,\s*320px\),\s*1fr\)\)/);
  assert.match(adminUiSrc, /overflowX:\s*'auto'/);
});

test('5. signup-welcome-back.js enforces strictly monotonic sequential deadlines (< 300_000)', () => {
  const cronSrc = fs.readFileSync(path.join(ROOT, 'pages/api/cron/signup-welcome-back.js'), 'utf8');
  const matches = [...cronSrc.matchAll(/deadline:\s*startedAt\s*\+\s*([0-9_]+)/g)];
  assert.ok(matches.length >= 5, `expected >= 5 sequential deadlines, found ${matches.length}`);

  const offsets = matches.map((m) => Number(m[1].replace(/_/g, '')));
  for (let i = 0; i < offsets.length; i += 1) {
    assert.ok(offsets[i] > 0 && offsets[i] < 300_000, `deadline offset ${offsets[i]} must be < 300_000`);
    if (i > 0) {
      assert.ok(
        offsets[i] > offsets[i - 1],
        `sequential deadline inversion: step ${i} (${offsets[i]}) <= step ${i - 1} (${offsets[i - 1]})`
      );
    }
  }

  assert.match(cronSrc, /organicDrip\s*=\s*await\s+runOrganicWelcomeDrip[\s\S]*?deadline:\s*startedAt\s*\+\s*265_000/);
  assert.match(cronSrc, /academyReminders\s*=\s*await\s+runAcademyRetentionReminders[\s\S]*?deadline:\s*startedAt\s*\+\s*292_000/);
});

test('6. duel.js enforces canonical DUEL_CODE_RE, unconfigured-secret verified:false, server-graded challengerAnswers, clientRematchId name update, and concurrent CAS rematch', async () => {
  assert.equal(DUEL_CODE_RE.source, '^SP-D-[A-Z0-9]{4,24}$');
  assert.equal(normalizeDuelCode('  sp-d-ab12cd34 '), 'SP-D-AB12CD34');
  assert.equal(normalizeDuelCode('INVALID-CODE'), '');

  // Unconfigured secret env -> verified: false (never pretends 'sp-academy-duel-v1' is verified)
  const emptyEnv = {};
  assert.equal(hasDuelSigningSecret(emptyEnv), false);
  const unverifiedSig = signDuelReceipt(
    { duelCode: 'SP-D-TEST01', mode: 'showdown', seed: 'SEED1', score: 4, total: 5 },
    emptyEnv
  );
  assert.equal(
    verifyDuelSignature(
      { duel_code: 'SP-D-TEST01', mode: 'showdown', seed: 'SEED1', score: 4, total: 5, signature: unverifiedSig },
      emptyEnv
    ),
    false
  );

  const dbUnconfigured = createStatefulAcademyDb();
  const duelHandlerUnconfigured = createAcademyDuelHandler({
    supabase: dbUnconfigured,
    rateLimitFn: () => true,
    env: emptyEnv,
    rematchReceipts: new Map(),
  });
  const unconfCreateRes = makeRes();
  await duelHandlerUnconfigured(
    {
      method: 'POST',
      headers: {},
      body: { action: 'create', mode: 'showdown', seed: 'Z2H-DUEL-9', score: 4, total: 5, creatorName: 'Alice' },
    },
    unconfCreateRes
  );
  assert.equal(unconfCreateRes.statusCode, 200);
  assert.equal(unconfCreateRes.body.duel.verified, false);

  // Configured real HMAC secret -> verified: true + CAS + server-graded challengerAnswers + clientRematchId
  const realEnv = { ACADEMY_DUEL_SECRET: 'test-fortress-hmac-secret-key-2026' };
  const db = createStatefulAcademyDb();
  const rematchReceipts = new Map();
  const duelHandler = createAcademyDuelHandler({
    supabase: db,
    rateLimitFn: () => true,
    env: realEnv,
    rematchReceipts,
  });

  const createRes = makeRes();
  await duelHandler(
    {
      method: 'POST',
      headers: {},
      body: { action: 'create', mode: 'showdown', seed: 'Z2H-SEED-77', score: 3, total: 5, creatorName: 'CreatorPro' },
    },
    createRes
  );
  assert.equal(createRes.statusCode, 200);
  assert.equal(createRes.body.duel.verified, true);
  const duelCode = createRes.body.duel.duelCode;
  assert.match(duelCode, DUEL_CODE_RE);

  // Server-verified challengerAnswers ignores spoofed challengerScore: 5 when only 2 answers are right
  const deck = buildDeterministicDuelQuestions('showdown', 'Z2H-SEED-77', 5);
  const wrongPickFor = (ans) => (ans === 'hero' ? 'opponent' : 'hero');
  const twoRightAnswers = deck.map((q, idx) => (idx < 2 ? q.correctAnswer : wrongPickFor(q.correctAnswer)));
  assert.equal(
    gradeDuelChallengerAnswers({
      mode: 'showdown',
      seed: 'Z2H-SEED-77',
      total: 5,
      challengerAnswers: twoRightAnswers,
    }).score,
    2
  );

  const rematch1Res = makeRes();
  await duelHandler(
    {
      method: 'POST',
      headers: {},
      body: {
        action: 'rematch',
        duelCode,
        challengerScore: 5, // spoofed high score must be ignored when challengerAnswers is present
        challengerAnswers: twoRightAnswers,
        challengerName: 'Academy Challenger',
        clientRematchId: 'rematch-session-alpha',
      },
    },
    rematch1Res
  );
  assert.equal(rematch1Res.statusCode, 200);
  assert.equal(rematch1Res.body.duel.rematchCount, 1);
  assert.equal(rematch1Res.body.duel.bestChallengerScore, 2);
  assert.equal(rematch1Res.body.duel.bestChallengerName, 'Academy Challenger');

  // Same clientRematchId updates challengerName cleanly without double-incrementing rematchCount
  const rematchRenameRes = makeRes();
  await duelHandler(
    {
      method: 'POST',
      headers: {},
      body: {
        action: 'rematch',
        duelCode,
        challengerAnswers: twoRightAnswers,
        challengerName: 'RenamedHero',
        clientRematchId: 'rematch-session-alpha',
      },
    },
    rematchRenameRes
  );
  assert.equal(rematchRenameRes.statusCode, 200);
  assert.equal(rematchRenameRes.body.duel.rematchCount, 1, 'same clientRematchId must be idempotent');
  assert.equal(rematchRenameRes.body.duel.bestChallengerName, 'RenamedHero');

  // Concurrent rematches (score 5 vs score 1) must both increment rematchCount via CAS and keep best score 5
  const allFiveRight = deck.map((q) => q.correctAnswer);
  const onlyOneRight = deck.map((q, idx) => (idx === 0 ? q.correctAnswer : wrongPickFor(q.correctAnswer)));
  const casResHigh = makeRes();
  const casResLow = makeRes();
  await Promise.all([
    duelHandler(
      {
        method: 'POST',
        headers: {},
        body: {
          action: 'rematch',
          duelCode,
          challengerAnswers: allFiveRight,
          challengerName: 'AceCrusher',
          clientRematchId: 'rematch-concurrent-high',
        },
      },
      casResHigh
    ),
    duelHandler(
      {
        method: 'POST',
        headers: {},
        body: {
          action: 'rematch',
          duelCode,
          challengerAnswers: onlyOneRight,
          challengerName: 'LateLowScorer',
          clientRematchId: 'rematch-concurrent-low',
        },
      },
      casResLow
    ),
  ]);

  assert.equal(casResHigh.statusCode, 200);
  assert.equal(casResLow.statusCode, 200);
  const finalRow = db.state.academy_duel_challenges[0];
  assert.equal(finalRow.rematch_count, 3, 'both concurrent rematches must increment rematch_count (1 -> 3)');
  assert.equal(finalRow.best_challenger_score, 5, 'lower concurrent rematch must never clobber higher score');
  assert.equal(finalRow.best_challenger_name, 'AceCrusher');
});

test('7. studyNotesSync.js isolates cross-account localStorage notes via sp_academy_study_notes_owner_v1', async () => {
  const prevWindow = globalThis.window;
  const store = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(String(k), String(v)),
      removeItem: (k) => store.delete(String(k)),
    },
  };

  try {
    // 1. Pre-login anonymous note is adopted once when User A logs in
    store.set(ACADEMY_LESSON_NOTES_KEY, JSON.stringify([{ id: 'n-anon', text: 'Anon Note', savedAt: 100 }]));
    store.set(ACADEMY_BOOKMARKS_KEY, JSON.stringify([{ id: 'b-user-a', title: 'Bookmark A', savedAt: 110 }]));
    store.set(ACADEMY_LINGO_MASTERED_KEY, JSON.stringify(['pot-odds']));
    store.set(ACADEMY_CASINO_WALKTHROUGH_KEY, JSON.stringify({ completed: true }));
    store.set(ACADEMY_GRAD_BRIDGE_KEY, JSON.stringify(['cash-001']));
    store.set(
      ACADEMY_LAST_VISITED_KEY,
      JSON.stringify({ phaseId: 'phase-2', courseId: 'course-2-1', visitedAt: 200 })
    );

    const userAPosts = [];
    const hydratedA = await hydrateAcademyStudyNotes('user-a', {
      getAccessTokenFn: () => 'token-user-a',
      authedFetchFn: async (_url, opts) => {
        if (opts?.method === 'POST') {
          userAPosts.push(JSON.parse(opts.body));
          return { ok: true };
        }
        return { ok: true, json: async () => ({ records: [] }) };
      },
    });

    assert.equal(store.get(ACADEMY_STUDY_NOTES_OWNER_KEY), 'user-a');
    assert.equal(hydratedA.notes.length, 1);
    assert.equal(userAPosts.length, 1, 'User A adopts anonymous notes once');

    // 2. User B logs in on the same shared browser -> User A's 6 keys are wiped BEFORE hydrating User B
    const userBPosts = [];
    const hydratedB = await hydrateAcademyStudyNotes('user-b', {
      getAccessTokenFn: () => 'token-user-b',
      authedFetchFn: async (_url, opts) => {
        if (opts?.method === 'POST') {
          userBPosts.push(JSON.parse(opts.body));
          return { ok: true };
        }
        return {
          ok: true,
          json: async () => ({
            records: [
              {
                user_id: 'user-b',
                payload: {
                  bookmarks: [],
                  notes: [{ id: 'n-user-b', text: 'Private To User B', savedAt: 300 }],
                  lingoMastered: ['spr'],
                  casinoWalkthrough: {},
                  gradBridge: [],
                },
              },
            ],
          }),
        };
      },
    });

    assert.equal(store.get(ACADEMY_STUDY_NOTES_OWNER_KEY), 'user-b');
    assert.equal(userBPosts.length, 0, 'User A local notes must NEVER push back into User B cloud store');
    assert.deepEqual(
      hydratedB.notes.map((n) => n.id),
      ['n-user-b'],
      'User A personal note must not bleed into User B'
    );
    assert.deepEqual(hydratedB.bookmarks, []);
    assert.deepEqual(hydratedB.lingoMastered, ['spr']);
    assert.deepEqual(hydratedB.casinoWalkthrough, {});
    assert.deepEqual(hydratedB.gradBridge, []);
    assert.equal(globalThis.window.localStorage.getItem(ACADEMY_LAST_VISITED_KEY), null);

    // 3. Explicit sign-out helper clears all 6 keys + owner stamp
    clearUserScopedStudyNotesOnSignOut();
    assert.equal(globalThis.window.localStorage.getItem(ACADEMY_STUDY_NOTES_OWNER_KEY), null);
    assert.equal(globalThis.window.localStorage.getItem(ACADEMY_LESSON_NOTES_KEY), null);
    assert.equal(globalThis.window.localStorage.getItem(ACADEMY_BOOKMARKS_KEY), null);
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
});

test('8. masteryIntelligence.js exports totalLabRuns accurately and returns daysSinceActivity === 0 at 20:00 CST', () => {
  // 2026-12-06T02:00:00Z === 2026-12-05 20:00:00 CST (America/Chicago)
  const eightPmCstMs = Date.parse('2026-12-06T02:00:00.000Z');
  const freshness = computePillarFreshness(
    {
      completedLessonIds: ['lesson-1-1-1', 'lesson-1-1-2'],
      enrollment: {
        lastActivityDate: '2026-12-05',
      },
    },
    eightPmCstMs
  );
  assert.equal(
    freshness[0].daysSinceActivity,
    0,
    'studying at 20:00 CST on 2026-12-05 must report 0 daysSinceActivity, never 1'
  );
  assert.equal(freshness[0].freshnessPct, 100);

  const exported = buildAcademyStudyDataExport({
    enrollment: { currentPhase: 2, currentDay: 8, streakDays: 5 },
    completedLessonIds: ['lesson-1-1-1'],
    labSummary: {
      totalLabRuns: 17,
      feltLabTiersCleared: [1, 2],
      feltLabChampion: false,
      bestByLab: { 'pot-odds-outs': { bestAccuracyPct: 90 } },
    },
  });
  assert.equal(exported.labSummary.totalLabRuns, 17);
  assert.equal(exported.labSummary.totalRuns, 17);
});

test('9. getStartingHand resolves all natural-language poker aliases and AcademyContextualBridge emits seo_micro_try with zero dollar signs', () => {
  const expectedAliases = [
    ['aces', 'pocket-aces'],
    ['pocket-rockets', 'pocket-aces'],
    ['bullets', 'pocket-aces'],
    ['kings', 'pocket-kings'],
    ['cowboys', 'pocket-kings'],
    ['queens', 'pocket-queens'],
    ['ladies', 'pocket-queens'],
    ['jacks', 'pocket-jacks'],
    ['hooks', 'pocket-jacks'],
    ['fishhooks', 'pocket-jacks'],
    ['tens', 'pocket-tens'],
    ['nines', 'pocket-nines'],
    ['eights', 'pocket-eights'],
    ['snowmen', 'pocket-eights'],
    ['sevens', 'pocket-sevens'],
    ['sixes', 'pocket-sixes'],
    ['fives', 'pocket-fives'],
    ['fours', 'pocket-fours'],
    ['threes', 'pocket-threes'],
    ['treys', 'pocket-threes'],
    ['deuces', 'pocket-deuces'],
    ['ducks', 'pocket-deuces'],
    ['twos', 'pocket-deuces'],
    ['big-slick', 'ace-king-suited'],
    ['ak', 'ace-king-suited'],
    ['aq', 'ace-queen-suited'],
  ];

  assert.equal(STARTING_HANDS.length, 169);
  for (const [alias, canonicalSlug] of expectedAliases) {
    const hand = getStartingHand(alias);
    assert.ok(hand, `getStartingHand('${alias}') must resolve`);
    assert.equal(hand.slug, canonicalSlug, `alias '${alias}' must resolve to '${canonicalSlug}'`);
  }
  assert.equal(getStartingHand('pocket-aces')?.slug, 'pocket-aces');
  assert.equal(getStartingHand('nonexistent-hand-slug'), null);

  // Verify AcademyContextualBridge.jsx has zero $ currency symbols in UI copy, zero ~ tildes, and calls recordAcademyFunnelEvent('seo_micro_try', ...)
  const bridgeAbs = path.join(ROOT, 'src/components/seo/AcademyContextualBridge.jsx');
  const bridgeSrc = fs.readFileSync(bridgeAbs, 'utf8');
  assert.doesNotMatch(bridgeSrc, /\$\s*\d/, 'AcademyContextualBridge.jsx must contain zero $ currency amounts');
  assert.doesNotMatch(bridgeSrc, /~/, 'AcademyContextualBridge.jsx must contain zero ~ tildes');
  assert.match(bridgeSrc, /recordAcademyFunnelEvent\(\s*['"]seo_micro_try['"]/);

  // Execute AcademyContextualBridge click handler in isolated VM to prove telemetry payload
  const transpiled = ts.transpileModule(bridgeSrc, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.React,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
    fileName: bridgeAbs,
  }).outputText;

  const recordedEvents = [];
  let capturedChoiceButtons = [];
  const mod = { exports: {} };
  const mockReact = {
    ...React,
    createElement(type, props, ...children) {
      if (type === 'button' && typeof props?.onClick === 'function' && props['aria-pressed'] !== undefined) {
        capturedChoiceButtons.push(props);
      }
      return React.createElement(type, props, ...children);
    },
  };
  const localRequire = (spec) => {
    if (spec === 'react') return mockReact;
    if (spec === 'next/link') {
      return ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children);
    }
    if (spec === 'lucide-react') {
      return new Proxy({}, { get: () => () => null });
    }
    if (spec.includes('SmarterScheduleAlertBar')) {
      return () => null;
    }
    if (spec.includes('academyTelemetry')) {
      return {
        recordAcademyFunnelEvent: (eventOrObj, meta) => {
          recordedEvents.push({ eventOrObj, meta });
          return true;
        },
      };
    }
    return require(spec);
  };
  new vm.Script(
    `(function(exports, require, module, __filename, __dirname) {\n${transpiled}\n})`,
    { filename: bridgeAbs }
  ).runInThisContext()(mod.exports, localRequire, mod, bridgeAbs, path.dirname(bridgeAbs));

  const BridgeComp = mod.exports.default;
  assert.doesNotMatch(
    JSON.stringify(mod.exports.ACADEMY_CONTEXTUAL_SPOTS),
    /\$/,
    'ACADEMY_CONTEXTUAL_SPOTS copy must contain zero $ symbols'
  );
  const html = ReactDOMServer.renderToStaticMarkup(
    mockReact.createElement(BridgeComp, { topic: 'hands' })
  );
  assert.doesNotMatch(html, /\$/);
  assert.match(html, /Zero-To-Hero Academy/);
  assert.equal(capturedChoiceButtons.length, 3);

  // Simulate clicking the winning option ('open-raise', index 1) and assert telemetry payload
  capturedChoiceButtons[1].onClick();
  assert.equal(recordedEvents.length, 1);
  assert.equal(recordedEvents[0].eventOrObj, 'seo_micro_try');
  assert.deepEqual(recordedEvents[0].meta, {
    phaseId: 'phase-3',
    courseId: 'course-3-1',
    lessonId: 'lesson-3-1-1',
    result: 'pass',
  });
});

test('10. academy-live-smoke.mjs verifies both /learn/hands/pocket-aces and /learn/hands/aces', () => {
  const smokeSrc = fs.readFileSync(path.join(ROOT, 'scripts/ci/academy-live-smoke.mjs'), 'utf8');
  assert.match(smokeSrc, /\/learn\/hands\/pocket-aces/);
  assert.match(smokeSrc, /\/learn\/hands\/aces/);
});


test('reading place preserves legacy visits, separates guests and accounts, and remembers the exact lab', () => {
  const previousWindow = globalThis.window;
  const storage = new Map();
  globalThis.window = { localStorage: {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key),
  } };
  try {
    const visit = { phaseId: 'phase-1', courseId: 'course-1-1', lessonId: 'lesson-1-1-1' };
    storage.set(ACADEMY_LAST_VISITED_KEY, JSON.stringify(visit));
    assert.equal(loadLastVisitedForReader(null).lessonId, visit.lessonId);
    saveLastVisitedForReader({ ...visit, lessonId: 'lesson-1-1-2' }, 'user-a');
    assert.equal(loadLastVisitedForReader('user-b'), null);
    assert.equal(loadLastVisitedForReader(null), null);
    saveLastVisitedForReader(visit, null);
    assert.equal(loadLastVisitedForReader(null).lessonId, visit.lessonId);
    assert.equal(loadLastVisitedForReader('user-a').lessonId, 'lesson-1-1-2');
    saveLastVisitedForReader({ ...visit, tab: 'lab', labId: 'villain-story' }, 'user-b');
    assert.equal(loadLastVisitedForReader('user-b').labId, 'villain-story');
    assert.equal(loadLastVisitedForReader('user-a'), null);
    assert.equal(loadLastVisitedForReader(null).lessonId, visit.lessonId);
  } finally {
    globalThis.window = previousWindow;
  }
});

test('lesson service enforces each topic, correct practice/check answers, non-prefix credit and idempotent concurrent retries', async () => {
  const [first, second, third] = curriculumMod.ALL_LESSONS;
  const db = createStatefulAcademyDb({
    academy_enrollments: [{ user_id: 'reader', highest_unlocked_phase: 5 }],
    academy_lesson_progress: [{ user_id: 'reader', lesson_id: third.id, status: 'completed', reader_page: 1, completed_at: 'original' }],
  });
  const topics = readerCheckpointMod.readerTopics(first.id);
  const handler = createLessonCheckpointHandler({
    supabase: db, getUser: async () => ({ user: { id: 'reader' } }), rateLimitFn: () => true,
    loadSnapshot: async () => ({ userId: 'reader', completedLessonIds: db.state.academy_lesson_progress
      .filter(row => row.user_id === 'reader' && row.status === 'completed').map(row => row.lesson_id) }),
  });
  async function post(body) {
    const res = makeRes();
    await handler({ method: 'POST', headers: { authorization: 'Bearer fixture' }, body }, res);
    return res;
  }
  assert.equal((await post({ lessonId: first.id, action: 'advance', page: 1, expectedUserId: 'other-reader' })).body.code, 'ACADEMY_READER_ACCOUNT_CHANGED');
  assert.equal((await post({ lessonId: second.id, action: 'advance', page: 1 })).statusCode, 409);
  assert.equal((await post({ lessonId: first.id })).statusCode, 409);
  assert.equal((await post({ lessonId: first.id, page: topics.length, answerIndex: topics.at(-1).question.answerIndex })).statusCode, 409);
  assert.equal((await post({ lessonId: first.id, action: 'claim-preview' })).statusCode, 422);
  for (const [index, topic] of topics.entries()) {
    const page = index + 1;
    const req = { lessonId: first.id, action: page === topics.length ? 'complete' : 'advance', page };
    if (topic.question) {
      assert.equal((await post({ ...req, answerIndex: -1 })).statusCode, 422);
      req.answerIndex = topic.question.answerIndex;
    }
    const responses = await Promise.all([post(req), post(req)]);
    assert.ok(responses.every(r => r.statusCode === 200), JSON.stringify(responses.map(r => r.body)));
    if (page < topics.length) {
      assert.ok(responses.every(r => r.body.readerPage === page + 1));
      assert.equal((await post({ lessonId: second.id, action: 'advance', page: 1 })).statusCode, 409);
    }
  }
  const row = db.state.academy_lesson_progress.find(item => item.lesson_id === first.id);
  const earnedAt = row.completed_at;
  assert.equal(row.status, 'completed');
  assert.equal((await post({ lessonId: first.id })).statusCode, 200);
  assert.equal(row.completed_at, earnedAt);
  assert.equal(db.state.academy_lesson_progress.find(item => item.lesson_id === third.id).completed_at, 'original');
  assert.equal((await post({ lessonId: second.id, action: 'advance', page: 1 })).statusCode, 200);
});

test('guest previews require a browser-bound signed chain and cannot grant out-of-order account credit', async () => {
  const [first, second, third] = curriculumMod.ALL_LESSONS;
  const secret = 'isolated-test-signing-key', browser = '00000000-0000-4000-abcd-000000000001';
  const guest = (body, client = browser) => readerCheckpointMod.guestCheckpoint(body, secret, client);
  assert.equal(guest({ action: 'guest-advance', lessonId: second.id, page: 1 }).status, 409);
  assert.equal(guest({ action: 'guest-advance', lessonId: third.id, page: 1 }).status, 403);
  let proof;
  for (const lesson of [first, second]) {
    const topics = readerCheckpointMod.readerTopics(lesson.id);
    for (const [index, topic] of topics.entries()) {
      const req = { action: index + 1 === topics.length ? 'guest-complete' : 'guest-advance',
        lessonId: lesson.id, page: index + 1, answerIndex: topic.question?.answerIndex, guestProof: proof };
      if (topic.question) assert.equal(guest({ ...req, answerIndex: -1 }).status, 422);
      const receipt = guest(req);
      assert.equal(receipt.status, 200);
      proof = receipt.data.guestProof;
    }
    assert.ok(readerCheckpointMod.canClaimPreview(lesson.id, readerCheckpointMod.readGuestReceipt(proof, secret, browser)));
  }
  assert.equal(readerCheckpointMod.readGuestReceipt(proof, secret, 'another-browser'), null);
  assert.equal(readerCheckpointMod.readGuestReceipt(proof, 'another-secret', browser), null);
  assert.equal(readerCheckpointMod.readGuestReceipt('tampered.' + proof.split('.')[1], secret, browser), null);
  const db = createStatefulAcademyDb();
  const handler = createLessonCheckpointHandler({ supabase: db, rateLimitFn: () => true, guestSecret: secret,
    getUser: async () => ({ user: { id: 'claimed' } }), loadSnapshot: async () => ({ userId: 'claimed' }) });
  async function claim(lessonId, guestProof) {
    const res = makeRes();
    await handler({ method: 'POST', headers: { authorization: 'Bearer fixture' }, cookies: { sp_academy_preview: browser },
      body: { action: 'claim-preview', lessonId, guestProof } }, res);
    return res.statusCode;
  }
  assert.equal(await claim(second.id, proof), 409);
  assert.equal(await claim(first.id, 'forged'), 422);
  assert.equal(await claim(first.id, proof), 200);
  assert.equal(await claim(second.id, proof), 200);
  assert.equal(await claim(third.id, proof), 422);
});

test('official assessments require preceding lessons and quizzes on fetch and submit and cannot be replaced by placement or a test-out', async () => {
  const uid = 'exam-reader', course = curriculumMod.ACADEMY_PHASES[0].courses[0];
  const db = createStatefulAcademyDb({ academy_enrollments: [{
    user_id: uid, current_phase: 1, highest_unlocked_phase: 5, current_day: 1, goal_track: 'live_cash',
  }], academy_assessment_attempts: [
    { user_id: uid, assessment_type: 'placement', target_id: course.id, passed: true },
  ] });
  const deps = { supabase: db, getUser: async () => ({ user: { id: uid } }), rateLimitFn: () => true,
    serviceRoleConfigured: true, loadProgressSnapshotFn: async () => ({ userId: uid }) };
  const fetchExam = createAcademyAssessmentHandler(deps), gradeExam = createAcademyGradeHandler(deps);
  async function exam(type, targetId, answers) {
    const res = makeRes();
    const req = { method: answers ? 'POST' : 'GET', headers: { authorization: 'Bearer fixture' },
      query: { type, targetId }, body: { assessmentType: type, targetId, bankVersion: questionBankMod.ACADEMY_QUESTION_BANK_VERSION, answers } };
    await (answers ? gradeExam : fetchExam)(req, res);
    return res;
  }
  const bank = questionBankMod.getAssessmentQuestions('course_quiz', course.id);
  const answers = bank.map(q => ({ questionId: q.id, selectedOptionId: q.correctOptionId }));
  // A test-out is offered only for the course being read (course 1-1 here), so
  // a later course's test-out is refused like any out-of-order assessment.
  const laterCourse = curriculumMod.ACADEMY_PHASES[0].courses[1];
  for (const [type, target] of [['course_quiz', course.id], ['course_testout', laterCourse.id], ['phase_exam', 'phase-1'], ['capstone', 'capstone']]) {
    assert.equal((await exam(type, target)).statusCode, 409);
    assert.equal((await exam(type, target, answers)).statusCode, 409);
  }
  assert.equal(db.state.academy_assessment_attempts.length, 1);
  db.state.academy_lesson_progress.push(...course.lessons.map(lesson => ({ user_id: uid, lesson_id: lesson.id, status: 'completed' })));
  const delivered = await exam('course_quiz', course.id);
  assert.equal(delivered.statusCode, 200);
  assert.equal(delivered.body.passedBefore, false);
  assert.equal(delivered.body.nextHref, null);
  assert.match(delivered.body.previousHref, /lesson=lesson-1-1-5&step=last$/);
  assert.deepEqual(delivered.body.questions.map(q => q.id), bank.map(q => q.id));
  assert.ok(delivered.body.questions.every(q => q.correctOptionId === undefined && q.explanation === undefined));
  assert.equal((await exam('course_testout', course.id, answers)).statusCode, 409);
  assert.equal((await exam('course_quiz', course.id, answers.slice(1))).statusCode, 422);
  assert.equal((await exam('course_quiz', course.id, answers)).statusCode, 200);
  const review = await exam('course_quiz', course.id);
  assert.equal(review.body.passedBefore, true);
  assert.match(review.body.nextHref, /lesson=lesson-1-2-1$/);
  const { order } = await readerCheckpointMod.loadReaderOrder(db, uid);
  assert.equal(order.next.id, curriculumMod.ACADEMY_PHASES[0].courses[1].lessons[0].id);
});


test('a verified unfinished guest preview transfers its furthest readable topic once and never grants completion', async () => {
  const [first, second] = curriculumMod.ALL_LESSONS;
  const uid = 'partial-reader', browser = '00000000-0000-4000-abcd-000000000001';
  const secret = 'preview-fixture-secret';
  const step2 = readerCheckpointMod.guestCheckpoint({ action: 'guest-advance', lessonId: first.id, page: 1 }, secret, browser).data;
  const db = createStatefulAcademyDb();
  const handler = createLessonCheckpointHandler({ supabase: db, guestSecret: secret, rateLimitFn: () => true,
    getUser: async () => ({ user: { id: uid } }), loadSnapshot: async () => ({ userId: uid }) });
  async function claim(lessonId, guestProof, owner = uid) {
    const res = makeRes();
    await handler({ method: 'POST', headers: { authorization: 'Bearer fixture' }, cookies: { sp_academy_preview: browser },
      body: { action: 'claim-preview-page', lessonId, guestProof, expectedUserId: owner } }, res);
    return res;
  }
  assert.equal((await claim(first.id, step2.guestProof)).body.readerPage, 2);
  const row = db.state.academy_lesson_progress[0];
  assert.equal(row.status, 'in_progress');
  assert.equal(row.reader_page, 2);
  assert.equal(db.state.academy_enrollments.length, 0, 'an unfinished lesson cannot add streak or graduation credit');
  row.reader_page = 3;
  const receipts = await Promise.all([claim(first.id, step2.guestProof), claim(first.id, step2.guestProof)]);
  assert.ok(receipts.every(res => res.body.readerPage === 3));
  assert.equal(row.reader_page, 3);
  assert.equal((await claim(first.id, step2.guestProof, 'previous-account')).statusCode, 409);
  assert.equal((await claim(second.id, step2.guestProof)).statusCode, 409);
  assert.equal((await claim(first.id, 'expired')).statusCode, 422);
  assert.equal((await claim(first.id, '')).statusCode, 422);
});

test('study hydration preserves edits made while opening My Study and discards a response after signing out', async () => {
  const previous = globalThis.window;
  const storage = new Map();
  globalThis.window = { localStorage: {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key),
  } };
  const before = { id: 'first', text: 'Old saved card', savedAt: 1 };
  const added = { id: 'second', text: 'New saved card', savedAt: 2 };
  try {
    for (const action of ['edit', 'sign-out']) {
      storage.clear();
      storage.set(ACADEMY_BOOKMARKS_KEY, JSON.stringify([before]));
      let token = 'session-a';
      let respond;
      const pending = new Promise(resolve => { respond = resolve; });
      const posts = [];
      const hydration = hydrateAcademyStudyNotes('learner-a', {
        getAccessTokenFn: () => token,
        authedFetchFn: async (_url, options) => {
          if (options?.method === 'POST') { posts.push(JSON.parse(options.body)); return { ok: true }; }
          return { ok: true, json: () => pending };
        },
      });
      if (action === 'edit') {
        storage.set(ACADEMY_BOOKMARKS_KEY, JSON.stringify([added]));
      } else {
        token = null;
        clearUserScopedStudyNotesOnSignOut();
      }
      respond({ records: [{ user_id: 'learner-a', payload: { bookmarks: [before], notes: [] } }] });
      const result = await hydration;
      if (action === 'edit') {
        assert.deepEqual(result.bookmarks, [added]);
        assert.deepEqual(JSON.parse(storage.get(ACADEMY_BOOKMARKS_KEY)), [added]);
        assert.deepEqual(posts.at(-1)?.payload.bookmarks, [added]);
      } else {
        assert.equal(result.synced, false);
        assert.equal(storage.has(ACADEMY_BOOKMARKS_KEY), false);
        assert.equal(storage.has(ACADEMY_STUDY_NOTES_OWNER_KEY), false);
        assert.equal(posts.length, 0);
      }
    }
  } finally { globalThis.window = previous; }
});

test('course score history preserves the complete earned score after more than 500 later attempts', async () => {
  const uid = 'historical-reader';
  const past = { id: '0000', user_id: uid, assessment_type: 'course_quiz', target_id: 'course-1-1',
    score_pct: 90, correct_count: 9, total_count: 10, passed: true, graded_at: '2025-01-01T00:00:00Z' };
  const db = createStatefulAcademyDb({
    academy_assessment_attempts: [past, ...Array.from({ length: 506 }, (_, i) => ({
      ...past, id: String(i+1).padStart(4, '0'), score_pct: 50, correct_count: 5,
      passed: false, graded_at: '2026-01-01T00:00:00Z',
    }))],
  });
  const { bestScoresByTarget } = await loadAcademyProgressSnapshot(db, uid);
  assert.equal(bestScoresByTarget[past.target_id].passed, true);
  assert.equal(bestScoresByTarget[past.target_id].scorePct, 90);
  assert.equal(bestScoresByTarget[past.target_id].correctCount, 9);
  assert.equal(bestScoresByTarget[past.target_id].gradedAt, past.graded_at);
});

test('two passing final quiz requests cannot replace an already issued certificate code or graduation time', async () => {
  const uid = 'graduate';
  let firstCode, replacements = 0;
  let graduationDate, repeatedDates = 0;
  const enrollment = {
    user_id: uid, current_phase: 5, highest_unlocked_phase: 5, current_day: 29, streak_shields: 1,
    get certificate_code() { return firstCode || null; },
    set certificate_code(value) { if (firstCode) replacements++; firstCode = value; },
    get graduated_at() { return graduationDate || null; },
    set graduated_at(value) { if (graduationDate) repeatedDates++; graduationDate = value; },
  };
  const db = createStatefulAcademyDb({
    academy_enrollments: [enrollment],
    academy_milestones: curriculumMod.ACADEMY_PHASES.map(phase => ({ user_id: uid, milestone_key: phase.rewardActionKey })),
    academy_lesson_progress: curriculumMod.ALL_LESSONS.map(lesson => ({ user_id: uid, lesson_id: lesson.id, status: 'completed' })),
    academy_assessment_attempts: [
      ...curriculumMod.ALL_COURSES.map(course => ({ user_id: uid, target_id: course.id, assessment_type: 'course_quiz', passed: true })),
      ...curriculumMod.ACADEMY_PHASES.map(phase => ({ user_id: uid, target_id: phase.examId, assessment_type: 'phase_exam', passed: true })),
    ],
  });
  const handle = createAcademyGradeHandler({ supabase: db, rateLimitFn: () => true, getUser: async () => ({ user: { id: uid } }),
    serviceRoleConfigured: false, loadProgressSnapshotFn: async () => ({ userId: uid }) });
  const answers = getAssessmentQuestions('capstone', 'capstone').map(q => ({ questionId: q.id, selectedOptionId: q.correctOptionId }));
  async function submit() {
    const res = makeRes();
    await handle({ method: 'POST', headers: { authorization: 'Bearer fixture' },
      body: { assessmentType: 'capstone', targetId: 'capstone', bankVersion: questionBankMod.ACADEMY_QUESTION_BANK_VERSION, answers } }, res);
    return res.statusCode;
  }
  assert.deepEqual(await Promise.all([submit(), submit()]), [200, 200]);
  assert.match(firstCode, /^SP-Z2H-/);
  assert.equal(replacements, 0);
  assert.equal(repeatedDates, 0);
});

test('a new learner can finish every authored page and assessment in order and graduate exactly once', async () => {
  const uid = 'full-curriculum-learner';
  const db = createStatefulAcademyDb();
  const awards = new Set();
  const deps = {
    supabase: db,
    getUser: async () => ({ user: { id: uid } }),
    rateLimitFn: () => true,
    serviceRoleConfigured: true,
    safeAwardFn: async (_, params) => {
      assert.equal(params.p_user_id, uid);
      assert.ok(!awards.has(params.p_reference_id), 'Each reward must only pay once');
      awards.add(params.p_reference_id);
      return { ok: true, data: { awarded: 1 } };
    },
  };
  const lessonHandler = createLessonCheckpointHandler(deps);
  const assessmentHandler = createAcademyAssessmentHandler(deps);
  const gradeHandler = createAcademyGradeHandler(deps);
  const headers = { authorization: 'Bearer isolated-learner' };
  async function request(handler, details, expectedStatus = 200) {
    const res = makeRes();
    await handler({ headers, ...details }, res);
    assert.equal(res.statusCode, expectedStatus, JSON.stringify({ details, response: res.body }));
    return res.body;
  }
  const units = [];
  for (const phase of curriculumMod.ACADEMY_PHASES) {
    for (const course of phase.courses) {
      for (const lesson of course.lessons) units.push({ type: 'lesson', id: lesson.id });
      units.push({ type: 'course_quiz', id: course.id });
    }
    units.push({ type: 'phase_exam', id: phase.examId });
  }
  units.push({ type: 'capstone', id: 'capstone' });
  for (const unit of units) {
    const { order } = await readerCheckpointMod.loadReaderOrder(db, uid);
    assert.equal(order.next.id, unit.id);
    if (unit.type === 'lesson') {
      const pages = readerCheckpointMod.readerTopics(unit.id);
      for (const [index, page] of pages.entries()) {
        const action = index + 1 === pages.length ? 'complete' : 'advance';
        const body = { lessonId: unit.id, page: index + 1, action, expectedUserId: uid };
        if (page.question) {
          body.answerIndex = (page.question.answerIndex + 1) % page.question.options.length;
          await request(lessonHandler, { method: 'POST', body }, 422);
          body.answerIndex = page.question.answerIndex;
        }
        const result = await request(lessonHandler, { method: 'POST', body });
        if (action === 'complete') {
          assert.ok(result.completedLessonIds.includes(unit.id));
          const repeated = await request(lessonHandler, { method: 'POST', body });
          assert.deepEqual(repeated.completedLessonIds, result.completedLessonIds);
        } else {
          assert.equal(result.readerPage, index + 2);
        }
      }
    } else {
      const query = { type: unit.type, targetId: unit.id };
      const fresh = await request(assessmentHandler, { method: 'GET', query });
      const bank = questionBankMod.getAssessmentQuestions(unit.type, unit.id);
      assert.deepEqual(fresh.questions.map(q => q.id), bank.map(q => q.id));
      assert.equal(fresh.passedBefore, false);
      const answers = bank.map(q => ({ questionId: q.id, selectedOptionId: q.correctOptionId }));
      const body = { assessmentType: unit.type, targetId: unit.id, bankVersion: questionBankMod.ACADEMY_QUESTION_BANK_VERSION, answers };
      await request(gradeHandler, { method: 'POST', body: { ...body, answers: answers.slice(1) } }, 422);
      await request(gradeHandler, { method: 'POST', body });
      const earned = await request(assessmentHandler, { method: 'GET', query });
      assert.equal(earned.passedBefore, true);
      assert.equal(earned.previousHref, fresh.previousHref);
      assert.ok(earned.nextHref);
    }
    if (unit.type !== 'capstone') {
      assert.ok(!db.state.academy_enrollments[0].certificate_code);
    }
  }
  const result = await loadAcademyProgressSnapshot(db, uid);
  assert.equal(result.completedLessonIds.length, curriculumMod.ALL_LESSONS.length);
  assert.equal(db.state.academy_lesson_progress.length, curriculumMod.ALL_LESSONS.length);
  assert.equal(result.summary.capstonePassed, true);
  assert.ok(result.enrollment.graduatedAt && result.enrollment.certificateCode);
  assert.equal((await readerCheckpointMod.loadReaderOrder(db, uid)).order.next.kind, 'complete');
  // Every answer was correct: the five phase badges and graduation, every
  // course quiz, and a perfect score on all six exams, each paid exactly once.
  assert.equal(awards.size, (curriculumMod.ACADEMY_PHASES.length + 1) * 2 + curriculumMod.ALL_COURSES.length);
  assert.equal([...awards].filter(ref => ref.startsWith('academy_course_complete:')).length, curriculumMod.ALL_COURSES.length);
});

test('a pending study sync cannot overwrite a second learner’s cloud snapshot after an account change', async () => {
  const { syncAcademyExtendedState } = await import('../src/lib/academy/studyNotesSync.js');
  const previous = globalThis.window;
  const store = new Map([['smarter-poker-auth', JSON.stringify({ user: { id: 'first' } })]]);
  globalThis.window = { localStorage: {
    getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: key => store.delete(key),
  } };
  try {
    const writes = [];
    syncAcademyExtendedState({ notes: [{ id: 'first-note', savedAt: 1 }] }, {
      getAccessTokenFn: () => 'fixture-session',
      authedFetchFn: async (_url, options) => { writes.push(options.body); return { ok: true }; },
      debounceMs: 5,
    });
    store.set('smarter-poker-auth', JSON.stringify({ user: { id: 'second' } }));
    await new Promise(resolve => setTimeout(resolve, 15));
    assert.equal(writes.length, 0);
  } finally { globalThis.window = previous; }
});

test('failed and queued My Study edits survive sign-out and switching accounts without uploading under another learner', async () => {
  const { persistAcademyStudyNotes, syncAcademyExtendedState } = await import('../src/lib/academy/studyNotesSync.js');
  const previous = globalThis.window;
  const store = new Map();
  globalThis.window = { localStorage: {
    getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)), removeItem: key => store.delete(key),
  } };
  const old = { id: 'removed', savedAt: 1 };
  const added = { id: 'new-bookmark', savedAt: 3 };
  const note = { id: 'new-note', text: 'Private to A', savedAt: 4 };
  const remote = { id: 'another-device', savedAt: 2 };
  try {
    for (const path of ['failed-sign-out', 'queued-switch']) {
      store.clear();
      let account;
      const signIn = id => {
        account = id;
        if (id) store.set('smarter-poker-auth', JSON.stringify({ user: { id } }));
        else store.delete('smarter-poker-auth');
      };
      const cloud = { A: { bookmarks: [old], notes: [] }, B: { bookmarks: [], notes: [] } };
      const writes = [];
      let accept = false;
      const opts = {
        getAccessTokenFn: () => account ? 'fixture' : null,
        authedFetchFn: async (_url, options) => {
          if (options?.method !== 'POST') return { ok: true, json: async () => ({ records: [{ user_id: account, payload: cloud[account] }] }) };
          const { payload, expectedUserId } = JSON.parse(options.body);
          assert.equal(expectedUserId, account);
          writes.push({ account, payload });
          if (accept) cloud[account] = payload;
          return { ok: accept };
        },
      };
      signIn('A');
      await hydrateAcademyStudyNotes('A', opts);
      const edit = { bookmarks: [added], notes: [note] };
      if (path === 'failed-sign-out') {
        assert.equal(await persistAcademyStudyNotes({ ...edit, ...opts }), false);
        signIn(null);
        clearUserScopedStudyNotesOnSignOut();
        assert.equal(store.has(ACADEMY_LESSON_NOTES_KEY), false);
      } else {
        syncAcademyExtendedState(edit, { ...opts, debounceMs: 5 });
      }
      accept = true;
      signIn('B');
      assert.deepEqual((await hydrateAcademyStudyNotes('B', opts)).notes, []);
      await new Promise(resolve => setTimeout(resolve, 15));
      assert.equal(writes.filter(e => e.account === 'B').length, 0);
      cloud.A.bookmarks.push(remote);
      signIn('A');
      const restored = await hydrateAcademyStudyNotes('A', opts);
      assert.deepEqual(restored.notes, [note], path);
      assert.deepEqual(restored.bookmarks, [added, remote], path);
      assert.deepEqual(cloud.A.notes, [note]);
      assert.deepEqual(cloud.A.bookmarks, [added, remote]);
      assert.equal(writes.at(-1).account, 'A');
      const total = writes.length;
      await hydrateAcademyStudyNotes('A', opts);
      assert.equal(writes.length, total, 'an acknowledged edit is not sent twice on another visit');
    }
  } finally { globalThis.window = previous; }
});

test('an earlier save acknowledgement cannot erase a newer failed study edit', async () => {
  const { persistAcademyStudyNotes } = await import('../src/lib/academy/studyNotesSync.js');
  const previous = globalThis.window;
  const store = new Map([['smarter-poker-auth', JSON.stringify({ user: { id: 'A' } })]]);
  globalThis.window = { localStorage: {
    getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)), removeItem: key => store.delete(key),
  } };
  try {
    let release;
    const started = new Promise(resolve => { release = resolve; });
    const getAccessTokenFn = () => 'fixture';
    const first = { id: 'same-note', text: 'First', savedAt: 1 };
    const last = { ...first, text: 'Newest draft', savedAt: 2 };
    const requests = [];
    const earlier = persistAcademyStudyNotes({ notes: [first], getAccessTokenFn, authedFetchFn: () => { requests.push('first'); return started; } });
    const newer = persistAcademyStudyNotes({ notes: [last], getAccessTokenFn, authedFetchFn: async () => { requests.push('second'); return { ok: false }; } });
    assert.deepEqual(requests, ['first'], 'a newer write waits until the preceding request settles');
    release({ ok: true });
    assert.deepEqual(await Promise.all([earlier, newer]), [true, false]);
    clearUserScopedStudyNotesOnSignOut();
    const restored = await hydrateAcademyStudyNotes('A', {
      getAccessTokenFn,
      authedFetchFn: async (_url, opts) => opts?.method === 'POST' ? { ok: true } :
        { ok: true, json: async () => ({ records: [{ payload: { notes: [first] } }] }) },
    });
    assert.deepEqual(restored.notes, [last]);
  } finally { globalThis.window = previous; }
});

test('only members send a visible teaching bookmark, rapid page turns coalesce, and an older acknowledgement cannot change the current page', async t => {
  const previousWindow = globalThis.window;
  t.after(() => {
    resetReaderPositionCoalescer();
    globalThis.window = previousWindow;
  });
  const store = new Map();
  globalThis.window = { localStorage: {
    getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: key => store.delete(key),
  } };
  const entry = { phaseId: 'phase-1', courseId: 'course-1-1', lessonId: 'lesson-1-1-1', tab: 'lesson' };
  const requests = [];
  const transport = (url, options) => new Promise(resolve => { requests.push({ url, options, resolve }); });
  saveLastVisitedForReader({ ...entry, readerPage: 3 }, null, transport);
  await flushPendingReaderPosition({ keepalive: true });
  assert.equal(requests.length, 0);
  const first = saveLastVisitedForReader({ ...entry, readerPage: 3 }, 'member', transport);
  const previous = saveLastVisitedForReader({ ...entry, readerPage: 2 }, 'member', transport);
  assert.ok(previous.visitedAt > first.visitedAt);
  // Rapid back-to-back page turns coalesce to one latest-wins POST rather than
  // hammering /api/training/tool-records on every page flip.
  assert.equal(requests.length, 0);
  const flushed = flushPendingReaderPosition({ keepalive: true });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, '/api/training/tool-records');
  assert.equal(requests[0].options.keepalive, true);
  const body = JSON.parse(requests[0].options.body);
  assert.equal(body.expectedUserId, 'member');
  assert.deepEqual(body.payload, { lastVisited: previous });
  requests[0].resolve({ ok: true });
  await flushed;
  assert.equal(loadLastVisitedForReader('member').readerPage, 2);
  saveLastVisitedForReader({ ...entry, readerPage: 1 }, 'member', async () => { throw Error('offline'); });
  await flushPendingReaderPosition({ keepalive: true });
  assert.equal(loadLastVisitedForReader('member').readerPage, 1);
  assert.equal(loadLastVisitedForReader('another'), null);
});

test('a fresh device chooses the most recent visible bookmark across compact and legacy study records', async t => {
  const previousWindow = globalThis.window;
  t.after(() => { globalThis.window = previousWindow; });
  const store = new Map();
  globalThis.window = { localStorage: {
    getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: key => store.delete(key),
  } };
  const visit = { phaseId: 'phase-1', courseId: 'course-1-1', lessonId: 'lesson-1-1-1', tab: 'lesson' };
  const position = { record_key: 'reader-position', payload: { lastVisited: { ...visit, readerPage: 2, visitedAt: 30 } } };
  const legacy = { record_key: 'study_notes_snapshot', payload: { notes: [], lastVisited: { ...visit, readerPage: 3, visitedAt: 20 } } };
  for (const [records, page] of [[[position], 2], [[legacy, position], 2], [[position, legacy], 2], [[legacy], 3]]) {
    store.clear();
    const result = await hydrateAcademyStudyNotes({ userId: 'member', getAccessTokenFn: () => 'fixture',
      authedFetchFn: async () => ({ ok: true, json: async () => ({ records }) }),
    });
    assert.equal(result.lastVisited.readerPage, page);
    assert.equal(loadLastVisitedForReader('member').readerPage, page);
  }
  store.clear();
  legacy.payload.lastVisited.visitedAt = 40;
  const result = await hydrateAcademyStudyNotes({ userId: 'member', getAccessTokenFn: () => 'fixture',
    authedFetchFn: async () => ({ ok: true, json: async () => ({ records: [position, legacy] }) }),
  });
  assert.equal(result.lastVisited.readerPage, 3);
});

test('out-of-order visible-page requests only replace older bookmarks for the authenticated learner', async () => {
  const db = createStatefulAcademyDb();
  let account = 'member';
  const handler = loadNextApiModule('pages/api/training/tool-records.js', {
    '../../../src/lib/serverAuth': { getServerUserWithFallback: async () => ({ user: { id: account } }) },
    '../../../src/lib/supabaseServerClient': { createClient: () => db },
    '../../../src/lib/training/gradingReceipt.mjs': {},
  }).default;
  async function send(readerPage, visitedAt, expectedUserId = account) {
    const res = makeRes();
    const lastVisited = { phaseId: 'phase-1', courseId: 'course-1-1', lessonId: 'lesson-1-1-1', tab: 'lesson', readerPage, visitedAt };
    await handler({ method: 'POST', headers: { authorization: 'Bearer fixture' }, body: {
      tool_id: 'academy-study-notes', record_key: 'reader-position', record_type: 'reader-position', expectedUserId, payload: { lastVisited },
    } }, res);
    return res.statusCode;
  }
  assert.equal(await send(3, 100), 200);
  assert.equal(await send(2, 200), 200);
  assert.equal(await send(3, 100), 200);
  assert.equal(await send(2, 200), 200);
  assert.equal(await send(0, 300), 400);
  account = 'another';
  assert.equal(await send(1, 400, 'member'), 409);
  assert.equal(await send(1, 400), 200);
  assert.deepEqual(db.state.training_tool_records.map(row => [row.user_id, row.data.lastVisited.readerPage]), [['member', 2], ['another', 1]]);
  assert.equal(db.state.academy_lesson_progress.length, 0);
});

test('automatic session refresh cannot save a pending My Study snapshot under the newly signed-in user', async () => {
  let writes = 0;
  const handler = loadNextApiModule('pages/api/training/tool-records.js', {
    '../../../src/lib/serverAuth': { getServerUserWithFallback: async () => ({ user: { id: 'B' } }) },
    '../../../src/lib/supabaseServerClient': { createClient: () => ({ from() { writes++; throw new Error('unexpected database write'); } }) },
    '../../../src/lib/training/gradingReceipt.mjs': {},
  }).default;
  const res = makeRes();
  await handler({ method: 'POST', headers: { authorization: 'Bearer fixture' }, body: {
    tool_id: 'academy-study-notes', expectedUserId: 'A', payload: { notes: [{ id: 'A-note' }] },
  } }, res);
  assert.equal(res.statusCode, 409);
  assert.equal(writes, 0);
});

test('study notes only report a cloud sync after the merged snapshot was accepted', async () => {
  const prior = globalThis.window;
  const note = { id: 'local-note', text: 'Keep on this device', savedAt: 1 };
  const store = new Map([[ACADEMY_LESSON_NOTES_KEY, JSON.stringify([note])]]);
  globalThis.window = { localStorage: {
    getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: key => store.delete(key),
  } };
  try {
    for (const records of [[], [{ user_id: 'reader', payload: { bookmarks: [], notes: [] } }]]) {
      const result = await hydrateAcademyStudyNotes('reader', {
        getAccessTokenFn: () => 'fixture',
        authedFetchFn: async (_url, options) => options?.method === 'POST' ? { ok: false } : { ok: true, json: async () => ({ records }) },
      });
      assert.deepEqual(result.notes, [note]);
      assert.equal(result.synced, false);
      assert.deepEqual(JSON.parse(store.get(ACADEMY_LESSON_NOTES_KEY)), [note]);
    }
  } finally { globalThis.window = prior; }
});

test('the My Study export includes confirmed progress when the browser disables device storage', () => {
  const previous = globalThis.window;
  globalThis.window = { get localStorage() { throw Error('Device storage disabled'); } };
  try {
    const exported = buildAcademyStudyDataExport({ completedLessonIds: ['lesson-1-1-1'] });
    assert.deepEqual(exported.completedLessonIds, ['lesson-1-1-1']);
    assert.deepEqual(exported.localStudyState.notes, []);
  } finally { globalThis.window = previous; }
});

test('interrupted graduation resumes the original passing attempt once, and a failed attempt insert never issues a certificate', async () => {
  const uid = 'interrupted-final';
  const seed = {
    academy_enrollments: [{ user_id: uid, current_phase: 5, highest_unlocked_phase: 5, current_day: 30, streak_shields: 1 }],
    academy_milestones: curriculumMod.ACADEMY_PHASES.map(p => ({ user_id: uid, milestone_key: p.rewardActionKey })),
    academy_lesson_progress: curriculumMod.ALL_LESSONS.map(l => ({ user_id: uid, lesson_id: l.id, status: 'completed' })),
    academy_assessment_attempts: [
      ...curriculumMod.ALL_COURSES.map(c => ({ user_id: uid, target_id: c.id, assessment_type: 'course_quiz', passed: true })),
      ...curriculumMod.ACADEMY_PHASES.map(p => ({ user_id: uid, target_id: p.examId, assessment_type: 'phase_exam', passed: true })),
    ],
  };
  let failAt = 'attempt';
  const db = createStatefulAcademyDb(seed, (table, operation, patch) => {
    if (failAt === 'attempt' && table === 'academy_assessment_attempts' && operation === 'insert' ||
        failAt === 'certificate' && table === 'academy_enrollments' && operation === 'update' && patch.certificate_code) {
      failAt = null;
      return { data: null, error: { code: '08006', message: 'fixture interruption' } };
    }
    return null;
  });
  let awards = 0;
  const deps = { supabase: db, rateLimitFn: () => true, getUser: async () => ({ user: { id: uid } }),
    serviceRoleConfigured: true, safeAwardFn: async (_db, params) => {
      // Count the graduation milestone; the perfect-score bonus is covered by 1b.
      if (params.p_action_key === 'academy_zero_to_hero_graduate') awards++;
      return { ok: true, data: { awarded: 50 } };
    } };
  const grade = createAcademyGradeHandler(deps), exam = createAcademyAssessmentHandler(deps);
  const answerSet = getAssessmentQuestions('capstone', 'capstone').map(q => ({ questionId: q.id, selectedOptionId: q.correctOptionId }));
  const submit = async (body) => {
    const res = makeRes();
    await grade({ method: 'POST', headers: { authorization: 'Bearer fixture' },
      body: { assessmentType: 'capstone', targetId: 'capstone', expectedUserId: uid, bankVersion: questionBankMod.ACADEMY_QUESTION_BANK_VERSION, ...body } }, res);
    return res;
  };
  assert.equal((await submit({ answers: answerSet })).statusCode, 500);
  assert.equal(db.state.academy_enrollments[0].certificate_code, undefined);
  assert.equal(awards, 0);
  assert.equal((await submit({ restoreRecordedPass: true })).statusCode, 409);
  failAt = 'certificate';
  assert.equal((await submit({ answers: answerSet })).statusCode, 500);
  const issued = () => db.state.academy_assessment_attempts.filter(x => x.assessment_type === 'capstone');
  assert.equal(issued().length, 1);
  assert.equal(db.state.academy_enrollments[0].certificate_code, undefined);
  assert.equal(awards, 1);
  // Simulate an older receipt, including an item which has since been retired.
  const savedReceipt = issued()[0];
  savedReceipt.submitted_answers[0] = { questionId: 'retired-capstone-question', selectedOptionId: 'd',
    prompt: 'Archived Table Decision', offeredOptions: [{ id: 'd', label: 'Archived Seat Choice' }], isCorrect: true };
  savedReceipt.question_ids[0] = 'retired-capstone-question';
  savedReceipt.submitted_answers[1] = { questionId: answerSet[1].questionId,
    selectedOptionId: 'historical-option', isCorrect: true };
  const original = { ...issued()[0] };
  const before = await loadAcademyProgressSnapshot(db, uid);
  assert.equal(before.bestScoresByTarget.capstone.pendingFinalization, true);
  const entry = makeRes();
  await exam({ method: 'GET', headers: { authorization: 'Bearer fixture' }, query: { type: 'capstone' } }, entry);
  assert.equal(entry.body.recoverPass, true);
  const wrongAccount = await submit({ restoreRecordedPass: true, expectedUserId: 'switched-account' });
  assert.equal(wrongAccount.statusCode, 409);
  const restored = await submit({ restoreRecordedPass: true });
  assert.equal(restored.statusCode, 200);
  assert.equal(restored.body.attemptId, original.id);
  assert.equal(restored.body.graded.scorePct, original.score_pct);
  assert.equal(restored.body.graded.results[0].prompt, 'Archived Table Decision');
  assert.equal(restored.body.graded.results[0].options[0].label, 'Archived Seat Choice');
  assert.equal(restored.body.graded.results[1].isCorrect, true);
  assert.equal(restored.body.graded.results[1].correctOptionId, null);
  assert.equal(restored.body.graded.results[1].selectedOptionId, 'historical-option');
  assert.equal(db.state.academy_review_queue.length, 0, 'A restored pass cannot create a new miss from a revised answer key.');

  assert.equal(restored.body.progress.userId, uid);
  assert.equal(restored.body.progress.enrollment.graduatedAt, original.graded_at);
  assert.equal(restored.body.progress.bestScoresByTarget.capstone.pendingFinalization, undefined);
  const firstCode = restored.body.progress.enrollment.certificateCode;
  assert.match(firstCode, /^SP-Z2H-/);
  assert.equal((await submit({ restoreRecordedPass: true })).body.progress.enrollment.certificateCode, firstCode);
  assert.deepEqual(issued(), [original]);
  assert.equal(awards, 1);
});

test('a newly opened practice tab cannot overwrite a concurrently established course enrollment or save for a switched account', async () => {
  const uid = 'practice-reader';
  let inserts = 0;
  const db = createStatefulAcademyDb({}, (table, operation, patch, state) => {
    if (table === 'academy_enrollments' && operation === 'upsert' && inserts++ === 0) {
      state.academy_enrollments.push({ user_id: uid, highest_unlocked_phase: 4, goal_track: 'mtt',
        current_day: 21, current_phase: 4, best_streak_days: 8, streak_shields: 3 });
    }
  });
  const handler = createAcademyLabRunHandler({ supabase: db, rateLimitFn: () => true,
    getUser: async () => ({ user: { id: uid } }), loadProgressSnapshotFn: async () => ({ userId: uid }) });
  const post = async expectedUserId => {
    const res = makeRes();
    await handler({ method: 'POST', headers: { authorization: 'Bearer fixture' },
      body: { labId: 'felt-lab', mode: 'guest_sync', totalCount: 1, correctCount: 1, expectedUserId } }, res);
    return res;
  };
  assert.equal((await post('other-owner')).statusCode, 409);
  assert.equal(db.state.academy_lab_runs.length, 0);
  assert.equal((await post(uid)).statusCode, 200);
  const enrollment = db.state.academy_enrollments[0];
  assert.equal(enrollment.current_day, 21);
  assert.equal(enrollment.current_phase, 4);
  assert.equal(enrollment.highest_unlocked_phase, 4);
  assert.equal(enrollment.goal_track, 'mtt');
  assert.equal(enrollment.streak_shields, 3);
});

test('official grades on the original schema recognize revisions and replay only the same answer set', async () => {
  const uid = 'official-original-schema', firstCourse = curriculumMod.ACADEMY_PHASES[0].courses[0];
  const db = createStatefulAcademyDb({academy_lesson_progress:firstCourse.lessons.map(lesson =>
    ({user_id:uid,lesson_id:lesson.id,status:'completed'}))});
  const deps = {supabase:db,rateLimitFn:()=>true,getUser:async()=>({user:{id:uid}}),
    loadProgressSnapshotFn:async()=>({userId:uid})};
  const assessment = createAcademyAssessmentHandler(deps), grade = createAcademyGradeHandler(deps);
  const raw = questionBankMod.getAssessmentQuestions('course_quiz',firstCourse.id);
  const sent = makeRes();await assessment({method:'GET',headers:{authorization:'Bearer fixture'},
    query:{type:'course_quiz',targetId:firstCourse.id}},sent);
  assert.equal(sent.body.bankVersion,questionBankMod.ACADEMY_QUESTION_BANK_VERSION);
  const answers = sent.body.questions.map((q,i) => ({questionId:q.id,versionId:q.versionId,selectedOptionId:
    i ? raw[i].correctOptionId : q.options.find(o=>o.id!==raw[i].correctOptionId).id}));
  const body={assessmentType:'course_quiz',targetId:firstCourse.id,expectedUserId:uid,
    bankVersion:sent.body.bankVersion,submissionId:'original-draft',answers};
  async function submit(overrides) {
    const res=makeRes();await grade({method:'POST',headers:{authorization:'Bearer fixture'},body:{...body,...overrides}},res);return res;
  }
  assert.equal((await submit({bankVersion:'retired-bank'})).body.code,'ACADEMY_ASSESSMENT_VERSION_CHANGED');
  assert.equal((await submit({bankVersion:undefined,answers:answers.map(({questionId,selectedOptionId})=>({questionId,selectedOptionId}))})).body.code,'ACADEMY_ASSESSMENT_VERSION_CHANGED');
  const accepted=await submit({});assert.equal(accepted.statusCode,200,JSON.stringify(accepted.body));
  const retry=await submit({});assert.equal(retry.body.attemptId,accepted.body.attemptId);
  const first=db.state.academy_assessment_attempts[0];
  assert.match(first.id,/^[a-f0-9-]{36}$/);
  assert.equal(first.bank_version,undefined);
  assert.deepEqual(first.submitted_answers[0].offeredOptions,sent.body.questions[0].options);
  assert.equal(first.submitted_answers[0].bankVersion,body.bankVersion);
  assert.equal(first.submitted_answers[0].isCorrect,false);
  assert.equal(db.state.academy_review_queue[0].miss_count,1);
  const changed=answers.map((answer,i)=>i?answer:{...answer,selectedOptionId:raw[0].correctOptionId});
  assert.equal((await submit({answers:changed})).body.code,'ACADEMY_SUBMISSION_CONFLICT');
  const retake=await submit({submissionId:'intentional-retake'});
  assert.equal(retake.statusCode,200);
  assert.notEqual(retake.body.attemptId,accepted.body.attemptId);
  assert.equal(db.state.academy_assessment_attempts.length,2);
  assert.equal(db.state.academy_review_queue[0].miss_count,2);
});
