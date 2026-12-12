/**
 * POKER ACADEMY WAVE 3 LANE D: OPERATOR PROGRAM HEALTH & 1X DIAMOND CAP AUDIT
 * ===========================================================================
 * Verifies:
 *   1. aggregateAcademyProgramHealth: normal data, empty data, boundary cap
 *      values (590 => withinCap: true, 591 => withinCap: false,
 *      earnersAboveCapCount: 1), Course 2 started/completed/completedAll math,
 *      and strict zero-PII output guarantee (no user_id UUIDs, emails, group
 *      names, or invite codes anywhere in serialized JSON).
 *   2. loadAcademyProgramHealth: bounded .limit(5000) selects with minimal
 *      non-PII columns, missing-table graceful degradation (42P01 / PGRST205),
 *      and sampled: true when any query reaches the 5000 row limit.
 *   3. createAdminAcademyAnalyticsHandler: fail-closed 401 when signed out,
 *      200 with operator secret + programHealth payload, missing-table warning
 *      forwarding, and additive error isolation when loadProgramHealthFn throws.
 *   4. Static hygiene & security contracts on academyProgramHealth.server.mjs,
 *      pages/api/admin/academy-analytics.js, and pages/admin/academy-analytics.js.
 * ===========================================================================
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

import * as curriculumMod from '../src/content/academy/curriculum.js';
import * as questionBankMod from '../src/content/academy/questionBank.server.js';
import * as funnelReportMod from '../src/lib/academy/academyFunnelReport.server.mjs';
import * as entryExperimentMod from '../src/lib/academy/entryExperiment.mjs';
import * as graduateFunnelMod from '../src/lib/academy/academyGraduateFunnel.server.mjs';
import * as programHealthMod from '../src/lib/academy/academyProgramHealth.server.mjs';
import {
  ACADEMY_LIFETIME_DIAMOND_CAP,
  COURSE2_TOTAL_LESSONS,
  PROGRAM_HEALTH_ROW_LIMIT,
  aggregateAcademyProgramHealth,
  loadAcademyProgramHealth,
} from '../src/lib/academy/academyProgramHealth.server.mjs';
import { COURSE2_LESSONS } from '../src/content/academy/course2/course2Curriculum.mjs';
import { ACADEMY_MAX_LIFETIME_DIAMONDS } from '../src/lib/academy/academyRewardCatalog.mjs';
import { serviceRoleKeyDoubleFor, isServiceRoleKeySpecifier } from './helpers/service-role-key-double.mjs';

const SERVICE_ROLE_KEY_DOUBLE = serviceRoleKeyDoubleFor();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const UUID_A = '11111111-1111-4111-8111-111111111111';
const UUID_B = '22222222-2222-4222-8222-222222222222';
const UUID_C = '33333333-3333-4333-8333-333333333333';

function loadAdminApi(overrides = {}) {
  const absPath = path.join(ROOT, 'pages/api/admin/academy-analytics.js');
  const out = ts.transpileModule(fs.readFileSync(absPath, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    fileName: absPath,
  }).outputText;
  const mod = { exports: {} };
  const localRequire = (spec) => {
    if (Object.hasOwn(overrides, spec)) return overrides[spec];
    if (spec === 'crypto') return require('node:crypto');
    if (spec.includes('curriculum')) return curriculumMod;
    if (spec.includes('questionBank.server')) return questionBankMod;
    if (spec.includes('academyFunnelReport.server')) return funnelReportMod;
    if (spec.includes('entryExperiment')) return entryExperimentMod;
    if (spec.includes('academyGraduateFunnel.server')) return graduateFunnelMod;
    if (spec.includes('academyProgramHealth.server')) return programHealthMod;
    if (spec.includes('adminSecondFactor')) return { withAdminSecondFactor: (h) => h };
    if (spec.includes('apiSupabase')) return { getServiceSupabase: () => null };
    if (spec.includes('serverAuth')) return { getServerUserWithFallback: async () => ({ user: null }) };
    if (spec.includes('apiRateLimit')) return { applyRateLimit: () => true, LIMITS: { read: {} } };
    if (spec.includes('apiErrorHandler')) return { reportApiError: () => {} };
    if (isServiceRoleKeySpecifier(spec)) return SERVICE_ROLE_KEY_DOUBLE;
    throw new Error(`unexpected import ${spec}`);
  };
  new vm.Script(`(function(exports, require, module){\n${out}\n})`, { filename: absPath })
    .runInThisContext()(mod.exports, localRequire, mod);
  return mod.exports;
}

function makeRes() {
  return {
    statusCode: 200,
    body: null,
    headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

function createMockSupabase(tables = {}, { tableErrors = {} } = {}) {
  const calls = [];
  return {
    calls,
    from(table) {
      const q = { table, selectCols: null, filters: [], limitN: null, rangeArgs: null };
      calls.push(q);
      const execute = () => {
        if (tableErrors[table]) {
          return Promise.resolve({ data: null, error: tableErrors[table] });
        }
        let rows = (tables[table] || []).filter((r) => q.filters.every((fn) => fn(r)));
        if (q.rangeArgs) rows = rows.slice(q.rangeArgs[0], q.rangeArgs[1] + 1);
        if (q.limitN != null) rows = rows.slice(0, q.limitN);
        return Promise.resolve({ data: rows, error: null });
      };
      const builder = {
        select(cols) { q.selectCols = cols; return builder; },
        eq(c, v) { q.filters.push((r) => r[c] === v); return builder; },
        neq(c, v) { q.filters.push((r) => r[c] !== v); return builder; },
        is(c, v) { q.filters.push((r) => (r[c] ?? null) === v); return builder; },
        not() { return builder; },
        gte(c, v) { q.filters.push((r) => r[c] != null && String(r[c]) >= String(v)); return builder; },
        in(c, list) { q.filters.push((r) => list.includes(r[c])); return builder; },
        order() { return builder; },
        limit(n) { q.limitN = n; return builder; },
        range(a, b) { q.rangeArgs = [a, b]; return builder; },
        maybeSingle() { return execute().then((r) => ({ ...r, data: r.data ? r.data[0] || null : null })); },
        then(res, rej) { return execute().then(res, rej); },
      };
      return builder;
    },
    rpc() {
      return Promise.resolve({ data: null, error: { code: 'PGRST202', message: 'missing' } });
    },
  };
}

// ===========================================================================
// 1. Pure aggregation: normal, empty, boundary cap values, zero-PII
// ===========================================================================

test('aggregateAcademyProgramHealth computes all Wave 1-3 KPIs accurately and leaks zero PII', () => {
  assert.equal(ACADEMY_LIFETIME_DIAMOND_CAP, 590);
  assert.equal(ACADEMY_LIFETIME_DIAMOND_CAP, ACADEMY_MAX_LIFETIME_DIAMONDS);
  assert.equal(COURSE2_TOTAL_LESSONS, 20);

  const now = Date.parse('2026-12-12T12:00:00Z');
  const cutoffIso = '2026-12-01T00:00:00Z';

  const fullCourse2ForA = COURSE2_LESSONS.map((lesson) => ({
    user_id: UUID_A,
    lesson_id: lesson.id,
    status: 'completed',
    completed_at: '2026-12-10T00:00:00Z',
  }));

  const report = aggregateAcademyProgramHealth({
    playLimits: [
      { user_id: UUID_A, session_minutes: 60, stop_loss_buyins: 2, tilt_check_passed: true },
      { user_id: UUID_B, session_minutes: 90, stop_loss_buyins: 3, tilt_check_passed: true },
      { user_id: UUID_C, session_minutes: 45, stop_loss_buyins: 1, tilt_check_passed: false },
    ],
    firstWeekDays: [
      // UUID_A completed all 7 days (5 correct, 2 incorrect)
      ...[1, 2, 3, 4, 5, 6, 7].map((day_number) => ({
        user_id: UUID_A,
        day_number,
        hand_correct: day_number <= 5,
      })),
      // UUID_B completed Day 1 and Day 2 (both correct)
      { user_id: UUID_B, day_number: 1, hand_correct: true },
      { user_id: UUID_B, day_number: 2, hand_correct: true },
      // Duplicate row for UUID_B Day 1 must be deduplicated
      { user_id: UUID_B, day_number: 1, hand_correct: false },
    ],
    studyGroups: [
      { id: 'grp-1', name: 'Secret Home Crew', invite_code: 'ABCD2345' },
      { id: 'grp-2', name: 'Private Grinder Squad', invite_code: 'EFGH6789' },
    ],
    studyGroupMembers: [
      { group_id: 'grp-1', user_id: UUID_A },
      { group_id: 'grp-1', user_id: UUID_B },
      { group_id: 'grp-1', user_id: UUID_C },
      { group_id: 'grp-2', user_id: UUID_A },
      { group_id: 'grp-2', user_id: UUID_B },
    ],
    reviewQueue: [
      { id: 'rq-1', next_review_at: '2026-12-11T00:00:00Z', mastered_at: null }, // active + due now
      { id: 'rq-2', next_review_at: null, mastered_at: null }, // active + due now (no date)
      { id: 'rq-3', next_review_at: '2026-12-15T00:00:00Z', mastered_at: null }, // active + future
      { id: 'rq-4', next_review_at: '2026-12-10T00:00:00Z', mastered_at: '2026-12-11T00:00:00Z' }, // mastered
    ],
    milestones: [
      { user_id: UUID_A, diamonds_awarded: 485, awarded_at: '2026-11-20T00:00:00Z' },
      { user_id: UUID_A, diamonds_awarded: 70, awarded_at: '2026-12-05T00:00:00Z' },
      { user_id: UUID_A, diamonds_awarded: 35, awarded_at: '2026-12-11T00:00:00Z' }, // total 590 (exact cap)
      { user_id: UUID_B, diamonds_awarded: 25, awarded_at: '2026-12-10T00:00:00Z' },
      { user_id: UUID_C, diamonds_awarded: 0, awarded_at: '2026-12-10T00:00:00Z' }, // pending unpaid row
    ],
    course2Progress: [
      ...fullCourse2ForA,
      { user_id: UUID_B, lesson_id: 'lesson-c2-a-1', status: 'completed', completed_at: '2026-12-11T00:00:00Z' },
      { user_id: UUID_B, lesson_id: 'lesson-c2-a-2', status: 'in_progress', completed_at: '2026-12-11T00:00:00Z' },
      { user_id: UUID_C, lesson_id: 'lesson-c2-a-1', completed_at: null },
      // Course 1 row must be ignored by Course 2 stats
      { user_id: UUID_C, lesson_id: 'lesson-1-1-1', status: 'completed', completed_at: '2026-12-11T00:00:00Z' },
    ],
    now,
    cutoffIso,
    sampled: false,
  });

  assert.deepEqual(report.playLimits, {
    totalLearners: 3,
    tiltCheckPassedCount: 2,
    tiltCheckPassRatePct: 66.7,
    avgSessionMinutes: 65,
    avgStopLossBuyins: 2,
  });

  assert.deepEqual(report.firstWeek, {
    activeLearners: 2,
    totalDaysCompleted: 9,
    dayCompletionsByDay: { 1: 2, 2: 2, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1 },
    handAccuracyPct: 77.8,
    completedAllSevenCount: 1,
  });

  assert.deepEqual(report.studyGroups, {
    totalGroups: 2,
    totalMembers: 5,
    avgGroupSize: 2.5,
  });

  assert.deepEqual(report.spacedReview, {
    totalCards: 4,
    activeCards: 3,
    dueNowCards: 2,
    masteredCards: 1,
    masteryRatePct: 25,
  });

  assert.deepEqual(report.course2, {
    learnersStarted: 3,
    totalLessonsCompleted: 21,
    learnersCompletedAll: 1,
  });

  assert.deepEqual(report.diamondCapAudit, {
    capDiamonds: 590,
    totalMilestonesCount: 5,
    totalDiamondsPaidAllTime: 615,
    totalDiamondsPaidInRange: 130,
    uniqueEarners: 2,
    maxDiamondsSingleLearner: 590,
    earnersAboveCapCount: 0,
    withinCap: true,
  });

  assert.equal(report.sampled, false);

  // Zero-PII output guarantee: no UUIDs, group names, invite codes, or user_id keys in output JSON
  const serialized = JSON.stringify(report);
  for (const forbidden of [UUID_A, UUID_B, UUID_C, 'Secret Home Crew', 'ABCD2345', 'EFGH6789', 'user_id', 'invite_code']) {
    assert.ok(!serialized.includes(forbidden), `zero-PII violation: found ${forbidden}`);
  }
  assert.doesNotMatch(serialized, /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
});

test('aggregateAcademyProgramHealth handles empty inputs cleanly with zero NaN values', () => {
  const empty = aggregateAcademyProgramHealth({});
  assert.deepEqual(empty, {
    playLimits: {
      totalLearners: 0,
      tiltCheckPassedCount: 0,
      tiltCheckPassRatePct: 0,
      avgSessionMinutes: 0,
      avgStopLossBuyins: 0,
    },
    firstWeek: {
      activeLearners: 0,
      totalDaysCompleted: 0,
      dayCompletionsByDay: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 },
      handAccuracyPct: 0,
      completedAllSevenCount: 0,
    },
    studyGroups: {
      totalGroups: 0,
      totalMembers: 0,
      avgGroupSize: 0,
    },
    spacedReview: {
      totalCards: 0,
      activeCards: 0,
      dueNowCards: 0,
      masteredCards: 0,
      masteryRatePct: 0,
    },
    course2: {
      learnersStarted: 0,
      totalLessonsCompleted: 0,
      learnersCompletedAll: 0,
    },
    diamondCapAudit: {
      capDiamonds: 590,
      totalMilestonesCount: 0,
      totalDiamondsPaidAllTime: 0,
      totalDiamondsPaidInRange: 0,
      uniqueEarners: 0,
      maxDiamondsSingleLearner: 0,
      earnersAboveCapCount: 0,
      withinCap: true,
    },
    sampled: false,
  });
});

test('diamondCapAudit boundary values: 590 is withinCap: true, 591 triggers withinCap: false and earnersAboveCapCount: 1', () => {
  const atCap = aggregateAcademyProgramHealth({
    milestones: [
      { user_id: UUID_A, diamonds_awarded: 500, awarded_at: '2026-12-10T00:00:00Z' },
      { user_id: UUID_A, diamonds_awarded: 90, awarded_at: '2026-12-11T00:00:00Z' },
    ],
  });
  assert.equal(atCap.diamondCapAudit.maxDiamondsSingleLearner, 590);
  assert.equal(atCap.diamondCapAudit.earnersAboveCapCount, 0);
  assert.equal(atCap.diamondCapAudit.withinCap, true);

  const overCap = aggregateAcademyProgramHealth({
    milestones: [
      { user_id: UUID_A, diamonds_awarded: 500, awarded_at: '2026-12-10T00:00:00Z' },
      { user_id: UUID_A, diamonds_awarded: 91, awarded_at: '2026-12-11T00:00:00Z' },
      { user_id: UUID_B, diamonds_awarded: 590, awarded_at: '2026-12-11T00:00:00Z' },
    ],
  });
  assert.equal(overCap.diamondCapAudit.maxDiamondsSingleLearner, 591);
  assert.equal(overCap.diamondCapAudit.earnersAboveCapCount, 1);
  assert.equal(overCap.diamondCapAudit.withinCap, false);
  assert.doesNotMatch(JSON.stringify(overCap), new RegExp(UUID_A));
});

// ===========================================================================
// 2. Bounded loader: limits, minimal selects, missing-table degradation, sampled
// ===========================================================================

test('loadAcademyProgramHealth enforces bounded .limit(5000), selects minimal columns, and tolerates missing tables', async () => {
  const db = createMockSupabase(
    {
      academy_play_limits: [
        { user_id: UUID_A, session_minutes: 60, stop_loss_buyins: 2, tilt_check_passed: true },
      ],
      academy_study_groups: [{ id: 'grp-1' }],
      academy_study_group_members: [{ group_id: 'grp-1' }, { group_id: 'grp-1' }],
      academy_review_queue: [{ id: 'rq-1', next_review_at: '2026-12-01T00:00:00Z', mastered_at: null }],
      academy_milestones: [{ user_id: UUID_A, diamonds_awarded: 50, awarded_at: '2026-12-10T00:00:00Z' }],
      academy_lesson_progress: [
        { user_id: UUID_A, phase_id: 'course-2', lesson_id: 'lesson-c2-a-1', status: 'completed', completed_at: '2026-12-10T00:00:00Z' },
      ],
    },
    {
      tableErrors: {
        academy_first_week_days: { code: '42P01', message: 'relation "academy_first_week_days" does not exist' },
      },
    }
  );

  const result = await loadAcademyProgramHealth(db, {
    cutoffIso: '2026-12-01T00:00:00Z',
    now: Date.parse('2026-12-12T00:00:00Z'),
  });

  assert.equal(result.programHealth.playLimits.totalLearners, 1);
  assert.equal(result.programHealth.firstWeek.activeLearners, 0);
  assert.equal(result.programHealth.studyGroups.totalGroups, 1);
  assert.equal(result.programHealth.studyGroups.totalMembers, 2);
  assert.equal(result.programHealth.spacedReview.dueNowCards, 1);
  assert.equal(result.programHealth.course2.totalLessonsCompleted, 1);
  assert.equal(result.programHealth.diamondCapAudit.totalDiamondsPaidInRange, 50);
  assert.equal(result.programHealth.sampled, false);
  assert.deepEqual(result.warnings, ['academy_first_week_days table not yet migrated']);

  // Every query must have an explicit .limit(5000) and never select PII columns
  assert.equal(db.calls.length, 7);
  for (const call of db.calls) {
    assert.equal(call.limitN, PROGRAM_HEALTH_ROW_LIMIT, `${call.table} must pass .limit(${PROGRAM_HEALTH_ROW_LIMIT})`);
    assert.doesNotMatch(
      String(call.selectCols || ''),
      /\b(name|invite_code|email|username|display_name|award_reason|owner_id)\b/i,
      `${call.table} must never select PII columns`
    );
  }

  // Also test PGRST205 missing-table code
  const pgrstDb = createMockSupabase({}, {
    tableErrors: {
      academy_play_limits: { code: 'PGRST205', message: 'Could not find the table public.academy_play_limits' },
    },
  });
  const pgrstRes = await loadAcademyProgramHealth(pgrstDb, { cutoffIso: '2026-12-01T00:00:00Z' });
  assert.ok(pgrstRes.warnings.includes('academy_play_limits table not yet migrated'));
  assert.equal(pgrstRes.programHealth.playLimits.totalLearners, 0);
});

test('loadAcademyProgramHealth marks sampled: true and warns when any table hits the 5000 row ceiling', async () => {
  const cappedMilestones = Array.from({ length: PROGRAM_HEALTH_ROW_LIMIT }, (_, i) => ({
    user_id: `u-${i}`,
    diamonds_awarded: 5,
    awarded_at: '2026-12-10T00:00:00Z',
  }));
  const db = createMockSupabase({ academy_milestones: cappedMilestones });
  const result = await loadAcademyProgramHealth(db, { cutoffIso: '2026-12-01T00:00:00Z' });
  assert.equal(result.programHealth.sampled, true);
  assert.equal(result.programHealth.diamondCapAudit.totalMilestonesCount, PROGRAM_HEALTH_ROW_LIMIT);
  assert.ok(result.warnings.some((w) => /capped sample/i.test(w)));
});

// ===========================================================================
// 3. Handler integration: 401 signed out, 200 operator secret, error isolation
// ===========================================================================

test('createAdminAcademyAnalyticsHandler enforces 401 signed out, serves programHealth with operator secret, and isolates loader errors', async () => {
  const api = loadAdminApi();
  assert.equal(typeof api.createAdminAcademyAnalyticsHandler, 'function');

  // 1. Signed-out caller gets 401 and triggers zero program health reads
  let healthLoaderCalled = false;
  const anonDb = createMockSupabase({});
  const anonRes = makeRes();
  await api.createAdminAcademyAnalyticsHandler({
    supabase: anonDb,
    rateLimitFn: () => true,
    loadProgramHealthFn: async () => {
      healthLoaderCalled = true;
      return { programHealth: aggregateAcademyProgramHealth({}), warnings: [] };
    },
  })({ method: 'GET', query: { days: '30' }, headers: {} }, anonRes);
  assert.equal(anonRes.statusCode, 401);
  assert.equal(healthLoaderCalled, false);
  assert.equal(anonRes.body.programHealth, undefined);

  // 2. Operator secret returns 200 with additive programHealth + forwarded warnings
  const prevSecret = process.env.ADMIN_ROUTE_SECRET;
  process.env.ADMIN_ROUTE_SECRET = 'w3d-test-operator-secret-999';
  try {
    const okDb = createMockSupabase({
      academy_play_limits: [
        { user_id: UUID_A, session_minutes: 60, stop_loss_buyins: 2, tilt_check_passed: true },
      ],
      academy_milestones: [
        { user_id: UUID_A, diamonds_awarded: 120, awarded_at: new Date().toISOString() },
      ],
    });
    const okRes = makeRes();
    await api.createAdminAcademyAnalyticsHandler({
      supabase: okDb,
      rateLimitFn: () => true,
      loadFunnelReportFn: async () => ({ funnel: null, confusingPages: null }),
      loadGraduateFunnelFn: async () => ({ steps: [], sampled: false, followed: 0 }),
    })({ method: 'GET', query: { days: '30' }, headers: { 'x-admin-secret': 'w3d-test-operator-secret-999' } }, okRes);
    assert.equal(okRes.statusCode, 200);
    assert.equal(okRes.body.success, true);
    assert.equal(okRes.body.programHealth.playLimits.totalLearners, 1);
    assert.equal(okRes.body.programHealth.diamondCapAudit.maxDiamondsSingleLearner, 120);
    assert.equal(okRes.body.programHealth.diamondCapAudit.withinCap, true);
    assert.ok(!JSON.stringify(okRes.body).includes(UUID_A), 'handler response must never leak user UUIDs');

    // 3. Additive error isolation: when loadProgramHealthFn throws, rest of console stays 200
    const errRes = makeRes();
    await api.createAdminAcademyAnalyticsHandler({
      supabase: okDb,
      rateLimitFn: () => true,
      loadFunnelReportFn: async () => ({ funnel: null, confusingPages: null }),
      loadGraduateFunnelFn: async () => ({ steps: [], sampled: false, followed: 0 }),
      loadProgramHealthFn: async () => {
        throw new Error('simulated program health outage');
      },
    })({ method: 'GET', query: { days: '7' }, headers: { 'x-admin-secret': 'w3d-test-operator-secret-999' } }, errRes);
    assert.equal(errRes.statusCode, 200);
    assert.equal(errRes.body.success, true);
    assert.equal(errRes.body.programHealth, null);
    assert.ok(errRes.body.warnings.includes('program health unavailable'));
    assert.ok(errRes.body.kpis, 'core KPIs still returned when program health fails');
  } finally {
    if (prevSecret === undefined) delete process.env.ADMIN_ROUTE_SECRET;
    else process.env.ADMIN_ROUTE_SECRET = prevSecret;
  }
});

// ===========================================================================
// 4. Static UI, security & #SmarterDesign hygiene checks
// ===========================================================================

test('server module and admin console page obey security, zero-PII, and #SmarterDesign hygiene laws', () => {
  const serverSrc = read('src/lib/academy/academyProgramHealth.server.mjs');
  assert.doesNotMatch(serverSrc, /\.single\(\)/);
  assert.doesNotMatch(serverSrc, /@supabase\/supabase-js/);
  assert.doesNotMatch(serverSrc, /NEXT_PUBLIC_SUPABASE_ANON_KEY|SUPABASE_ANON_KEY/);
  assert.doesNotMatch(serverSrc, /is_horse|isHorse/);
  const serverCode = serverSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  const fromCount = (serverCode.match(/\.from\(/g) || []).length;
  const limitCount = (serverCode.match(/\.limit\(PROGRAM_HEALTH_ROW_LIMIT\)/g) || []).length;
  assert.equal(fromCount, 7);
  assert.equal(limitCount, 7, 'every Supabase query in academyProgramHealth.server.mjs must carry an explicit .limit(...)');

  const pageSrc = read('pages/admin/academy-analytics.js');
  assert.doesNotMatch(pageSrc, /academyProgramHealth\.server/, 'client page must never import server module');
  assert.match(pageSrc, /aria-label="Program Health And 1x Diamond Cap Audit"/);
  assert.match(pageSrc, /aria-label="First Week Day 1 To 7 Breakdown Table"/);
  assert.match(pageSrc, /Within 1x Cap/);
  assert.match(pageSrc, /Cap Review Needed/);
  assert.match(pageSrc, /data-diamond-cap-status=/);
  assert.match(pageSrc, /data-first-week-day=/);
  assert.doesNotMatch(pageSrc, /\p{Extended_Pictographic}/u, 'zero emojis');
  assert.doesNotMatch(pageSrc, /[—–]/, 'zero em-dashes or en-dashes');
  assert.doesNotMatch(pageSrc, /\$\d+/, 'zero $<digit> currency copy');
  assert.doesNotMatch(pageSrc, /~\d+/, 'zero ~<digit> tilde copy');
  assert.doesNotMatch(pageSrc, /fontSize:\s*(?:1[01]|[0-9])\b/, 'zero sub-12px fonts');
});
