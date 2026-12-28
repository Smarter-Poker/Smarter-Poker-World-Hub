/**
 * Poker Academy wave 2 (insight lane):
 *   1. Owner learning report in /api/admin/academy-analytics: lesson-by-lesson
 *      funnel and most-missed graded questions of the current bank, from the
 *      aggregate RPC or bounded paged reads, behind the unchanged admin gate.
 *   2. Mistake Vault reminders and warm-up name the due cards that come from
 *      the lessons the learner just finished, and show them first.
 *   3. The verified graduation certificate carries server-read counts
 *      (capstone score, perfect exams, courses passed, Academy Diamonds) and
 *      a one-tap share.
 */
import { test } from 'node:test';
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
  RECENT_LESSONS_LABEL,
  countRecentItems,
  orderWarmupQuestions,
  prioritizeByRecentStudy,
  recentQuestionIds,
  recentRank,
  recentStudyScopes,
  resolveRecentStudyScope,
} from '../src/lib/academy/recentStudyFocus.mjs';
import {
  buildReminderMessage,
  countRecentDueCards,
  selectAcademyReminders,
} from '../src/lib/academy/retentionReminders.mjs';
import { runAcademyRetentionReminders } from '../src/lib/academy/retentionReminderRunner.mjs';
import {
  buildCertificateSharePayload,
  certificateAchievementLine,
  fetchVerifiedCertificateStats,
  publicCertificateStats,
  summarizeAcademyMilestones,
} from '../src/lib/academy/certificateStats.mjs';
import { loadCertificateDetails } from '../src/lib/academy/certificateDetails.server.mjs';
import { serviceRoleKeyDoubleFor, isServiceRoleKeySpecifier } from './helpers/service-role-key-double.mjs';
// 2026-12-11 (security wave 2): routes resolve their server key through src/lib/server/serviceRoleKey.js;
// these suites run as a configured server.
const SERVICE_ROLE_KEY_DOUBLE = serviceRoleKeyDoubleFor();


const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const { ALL_LESSONS, getLessonMetaById } = curriculumMod;
const { COURSE_QUIZ_BANKS, ACADEMY_QUESTION_BANK_VERSION } = questionBankMod;

// ---------------------------------------------------------------------------
// Load the admin API the way Next would compile it, with injectable modules.
// ---------------------------------------------------------------------------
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

const api = loadAdminApi();

function fakeDb(tables, { rpc } = {}) {
  const calls = [];
  const from = (table) => {
    const q = { table, filters: [], rangeArgs: null, limitN: null, sort: null };
    calls.push(q);
    const run = () => {
      if (tables.__fail?.includes(table)) return Promise.resolve({ data: null, error: { code: 'XX000', message: `${table} down` } });
      let rows = (tables[table] || []).filter((r) => q.filters.every((f) => f(r)));
      if (q.sort) rows = [...rows].sort((a, b) => (a[q.sort.col] < b[q.sort.col] ? -1 : 1) * (q.sort.asc ? 1 : -1));
      if (q.rangeArgs) rows = rows.slice(q.rangeArgs[0], q.rangeArgs[1] + 1);
      if (q.limitN != null) rows = rows.slice(0, q.limitN);
      return Promise.resolve({ data: rows, error: null });
    };
    const api = {
      select: () => api,
      eq: (c, v) => { q.filters.push((r) => r[c] === v); return api; },
      neq: (c, v) => { q.filters.push((r) => r[c] !== v); return api; },
      is: (c, v) => { q.filters.push((r) => (r[c] ?? null) === v); return api; },
      gte: (c, v) => { q.filters.push((r) => r[c] != null && String(r[c]) >= String(v)); return api; },
      lte: (c, v) => { q.filters.push((r) => r[c] != null && String(r[c]) <= String(v)); return api; },
      lt: (c, v) => { q.filters.push((r) => r[c] != null && r[c] < v); return api; },
      gt: (c, v) => { q.filters.push((r) => r[c] > v); return api; },
      in: (c, list) => { q.inSize = list.length; q.filters.push((r) => list.includes(r[c])); return api; },
      order: (col, opts = {}) => { q.sort = { col, asc: opts.ascending !== false }; return api; },
      limit: (n) => { q.limitN = n; return api; },
      range: (a, b) => { q.rangeArgs = [a, b]; return api; },
      maybeSingle: () => run().then((r) => ({ ...r, data: r.data ? r.data[0] || null : null })),
      then: (res, rej) => run().then(res, rej),
    };
    return api;
  };
  return {
    calls,
    from,
    rpc: async (name, args) => {
      calls.push({ rpc: name, args });
      if (rpc) return rpc(name, args);
      return { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };
    },
  };
}

function makeRes() {
  return {
    statusCode: 200, body: null, headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
  };
}

// Fixture: lessons 1..3 of course 1.1 and real graded questions.
const L1 = ALL_LESSONS[0].id;
const L2 = ALL_LESSONS[1].id;
const L3 = ALL_LESSONS[2].id;
const [Q1, Q2, Q3] = COURSE_QUIZ_BANKS['course-1-1'];
const answer = (q, isCorrect, over = {}) => ({ questionId: q.id, versionId: q.versionId, bankVersion: ACADEMY_QUESTION_BANK_VERSION, isCorrect, selectedOptionId: 'a', ...over });

function learningTables() {
  const progress = [];
  let id = 0;
  const add = (user, lesson, status) => progress.push({ id: `p${String(++id).padStart(4, '0')}`, user_id: user, lesson_id: lesson, status });
  // u1..u4 reach L1. u1,u2,u3 complete it. u1,u2 open L2 (u3 stops after L1). u4 stalls in L1.
  for (const u of ['u1', 'u2', 'u3']) add(u, L1, 'completed');
  add('u4', L1, 'in_progress');
  add('u1', L2, 'completed');
  add('u2', L2, 'in_progress');
  // u1 opens L3.
  add('u1', L3, 'in_progress');
  const now = new Date().toISOString();
  const attempts = [];
  // Q1: 6 answers, 4 misses (66.7%). Q2: 5 answers, 1 miss (20%). Q3: 2 answers (below the floor).
  for (let i = 0; i < 6; i += 1) attempts.push({ id: `a${i}`, assessment_type: 'course_quiz', graded_at: now, submitted_answers: [answer(Q1, i >= 4)] });
  for (let i = 0; i < 5; i += 1) attempts.push({ id: `b${i}`, assessment_type: 'course_quiz', graded_at: now, submitted_answers: [answer(Q2, i !== 0)] });
  attempts.push({ id: 'c0', assessment_type: 'course_quiz', graded_at: now, submitted_answers: [answer(Q3, false), answer(Q3, false)] });
  // Stale version and warm-up answers must not count.
  for (let i = 0; i < 9; i += 1) attempts.push({ id: `s${i}`, assessment_type: 'course_quiz', graded_at: now, submitted_answers: [answer(Q2, false, { versionId: `${Q2.id}@old` })] });
  for (let i = 0; i < 9; i += 1) attempts.push({ id: `w${i}`, assessment_type: 'warmup', graded_at: now, submitted_answers: [answer(Q2, false)] });
  const vault = [
    { id: 'v1', question_id: Q1.id, mastered_at: null },
    { id: 'v2', question_id: Q1.id, mastered_at: null },
    { id: 'v3', question_id: Q1.id, mastered_at: '2026-12-01T00:00:00Z' },
  ];
  return { academy_lesson_progress: progress, academy_assessment_attempts: attempts, academy_review_queue: vault, academy_funnel_events: [], academy_duel_challenges: [] };
}

test('lesson funnel math: reached, completed and exact stop-after-lesson counts in curriculum order', () => {
  const stats = api.lessonStatsFromProgressRows(learningTables().academy_lesson_progress);
  const funnel = api.buildLessonFunnel(stats, { viewsByLesson: new Map([[L1, 7]]) });
  assert.equal(funnel.length, ALL_LESSONS.length, 'every lesson, in order');
  assert.deepEqual(funnel.map((r) => r.lessonId), ALL_LESSONS.map((l) => l.id));
  const [r1, r2, r3] = funnel;
  assert.deepEqual(
    { reached: r1.reached, completed: r1.completed, continued: r1.continuedToNext, stopped: r1.stoppedAfter, drop: r1.dropOffPct, stalled: r1.stalledInLesson, views: r1.views },
    { reached: 4, completed: 3, continued: 2, stopped: 1, drop: 33.3, stalled: 1, views: 7 }
  );
  assert.equal(r1.completionPct, 75);
  assert.equal(r1.title, ALL_LESSONS[0].title);
  assert.deepEqual({ reached: r2.reached, completed: r2.completed, continued: r2.continuedToNext, stopped: r2.stoppedAfter, drop: r2.dropOffPct }, { reached: 2, completed: 1, continued: 1, stopped: 0, drop: 0 });
  assert.deepEqual({ reached: r3.reached, completed: r3.completed, drop: r3.dropOffPct }, { reached: 1, completed: 0, drop: 0 });
  const last = funnel[funnel.length - 1];
  assert.equal(last.dropOffPct, null, 'the last lesson has no next lesson');
  assert.equal(last.nextLessonId, null);
});

test('most-missed questions: current bank version only, warm-ups excluded, floor applied, no answer key shipped', () => {
  const stats = api.questionStatsFromAttemptRows(learningTables().academy_assessment_attempts);
  const out = api.buildMissedQuestions(stats, { vaultOpen: new Map([[Q1.id, 2]]) });
  assert.equal(out.minAnswers, 5);
  assert.equal(out.staleAnswersExcluded, 9, 'answers to an older versionId are left out and counted');
  assert.deepEqual(out.questions.map((q) => q.questionId), [Q1.id, Q2.id], 'Q3 has only 2 answers, below the floor');
  const [top, second] = out.questions;
  assert.deepEqual({ attempts: top.attempts, misses: top.misses, rate: top.missRatePct, vault: top.openVaultCards }, { attempts: 6, misses: 4, rate: 66.7, vault: 2 });
  assert.deepEqual({ attempts: second.attempts, misses: second.misses, rate: second.missRatePct }, { attempts: 5, misses: 1, rate: 20 });
  assert.equal(top.prompt, Q1.prompt);
  assert.equal(top.reviewLessonId, Q1.reviewLessonId);
  assert.equal(top.reviewLessonTitle, getLessonMetaById(Q1.reviewLessonId).title);
  for (const q of out.questions) {
    assert.deepEqual(Object.keys(q).sort(), ['attempts', 'courseTitle', 'missRatePct', 'misses', 'openVaultCards', 'prompt', 'questionId', 'reviewLessonId', 'reviewLessonTitle']);
  }
  const json = JSON.stringify(out);
  assert.doesNotMatch(json, /correctOptionId|explanation|"options"/);
});

test('handler: the aggregate RPC and the bounded paged fallback produce the same report', async () => {
  const tables = learningTables();
  // RPC path: the fake aggregates exactly what the SQL function would.
  const rpcDb = fakeDb(tables, {
    rpc: (name, args) => {
      assert.equal(name, 'academy_learning_report');
      assert.deepEqual(args.p_lesson_order, ALL_LESSONS.map((l) => l.id), 'curriculum order is passed to the database');
      assert.match(args.p_since, /^\d{4}-\d{2}-\d{2}T/);
      const lessonStats = api.lessonStatsFromProgressRows(tables.academy_lesson_progress);
      return {
        data: {
          lessons: [...lessonStats].filter(([, v]) => v.reached > 0).map(([lesson_id, v]) => ({ lesson_id, ...v })),
          questions: api.questionStatsFromAttemptRows(tables.academy_assessment_attempts),
          vault: [{ question_id: Q1.id, open: 2 }],
        },
        error: null,
      };
    },
  });
  // The signup funnel reads its own rows (academy-funnel-report.test.mjs); it
  // is stubbed here so this test still proves the learning report's
  // aggregate path reads no raw rows.
  const handlerA = api.createAcademyAnalyticsHandler({ supabase: rpcDb, rateLimitFn: () => true, requireAdminFn: async () => ({ mode: 'secret' }),
    loadFunnelReportFn: async () => ({ funnel: null, confusingPages: null }),
    loadProgramHealthFn: async () => ({ programHealth: null, warnings: [] }) });
  const resA = makeRes();
  await handlerA({ method: 'GET', query: { days: '30' }, headers: {} }, resA);
  assert.equal(resA.statusCode, 200);
  assert.equal(resA.body.learningReport.source, 'aggregate');
  assert.ok(!rpcDb.calls.some((c) => c.table === 'academy_lesson_progress'), 'the aggregate path reads no raw rows');

  const pagedDb = fakeDb(tables);
  const handlerB = api.createAcademyAnalyticsHandler({ supabase: pagedDb, rateLimitFn: () => true, requireAdminFn: async () => ({ mode: 'secret' }) });
  const resB = makeRes();
  await handlerB({ method: 'GET', query: { days: '30' }, headers: {} }, resB);
  assert.equal(resB.statusCode, 200);
  assert.equal(resB.body.learningReport.source, 'paged');
  assert.equal(resB.body.learningReport.sampled, false);
  assert.deepEqual(resB.body.learningReport.lessonFunnel, resA.body.learningReport.lessonFunnel);
  assert.deepEqual(resB.body.learningReport.missedQuestions, resA.body.learningReport.missedQuestions);
  for (const table of ['academy_lesson_progress', 'academy_assessment_attempts', 'academy_review_queue']) {
    const reads = pagedDb.calls.filter((c) => c.table === table);
    assert.ok(reads.some((c) => c.rangeArgs), `${table} fallback read is paged`);
    for (const call of reads) {
      assert.ok(call.rangeArgs || call.limitN != null, `${table} read has no bound`);
      if (call.rangeArgs) assert.ok(call.rangeArgs[1] - call.rangeArgs[0] + 1 <= api.PAGED_READ_SIZE);
    }
  }
});

test('handler: the paged fallback stops at its ceiling and says the sample was capped', async () => {
  const progress = [];
  const pages = api.PAGED_PROGRESS_PAGES + 1;
  for (let i = 0; i < api.PAGED_READ_SIZE * pages; i += 1) progress.push({ id: `p${String(i).padStart(7, '0')}`, user_id: `u${i}`, lesson_id: L1, status: 'completed' });
  const db = fakeDb({ ...learningTables(), academy_lesson_progress: progress });
  const out = await api.loadLearningReport(db, { cutoffIso: '2026-01-01T00:00:00Z' });
  const progressReads = db.calls.filter((c) => c.table === 'academy_lesson_progress');
  assert.equal(progressReads.length, api.PAGED_PROGRESS_PAGES, 'never more pages than the ceiling');
  assert.equal(out.learningReport.sampled, true);
  assert.ok(out.warnings.some((w) => /capped sample/.test(w)));
  assert.equal(out.learningReport.lessonFunnel[0].reached, api.PAGED_READ_SIZE * api.PAGED_PROGRESS_PAGES);
});

test('handler: a learning report failure is a warning, never a 500 for the rest of the console', async () => {
  const db = fakeDb(learningTables(), { rpc: () => ({ data: null, error: { code: 'XX000', message: 'boom' } }) });
  const handler = api.createAcademyAnalyticsHandler({ supabase: db, rateLimitFn: () => true, requireAdminFn: async () => ({ mode: 'secret' }) });
  const res = makeRes();
  await handler({ method: 'GET', query: { days: '7' }, headers: {} }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.learningReport, null);
  assert.ok(res.body.warnings.includes('learning report unavailable'));
  assert.ok(res.body.kpis, 'the existing funnel view still answers');
});

test('admin gate is unchanged: anonymous 401, non-admin 403, admin 200, operator secret 200', async () => {
  const users = { 'tok-admin': 'admin-1', 'tok-player': 'player-1' };
  const gated = loadAdminApi({
    '../../../src/lib/serverAuth.js': {
      getServerUserWithFallback: async (req) => {
        const token = String(req.headers.authorization || '').replace(/^Bearer /, '');
        return { user: users[token] ? { id: users[token] } : null };
      },
    },
  });
  const tables = { ...learningTables(), profiles: [{ id: 'admin-1', role: 'owner', is_admin: false }, { id: 'player-1', role: 'player', is_admin: false }] };
  const run = async (headers) => {
    const db = fakeDb(tables);
    const res = makeRes();
    await gated.createAcademyAnalyticsHandler({ supabase: db, rateLimitFn: () => true })({ method: 'GET', query: {}, headers }, res);
    return { res, db };
  };
  const anon = await run({});
  assert.equal(anon.res.statusCode, 401);
  assert.ok(!anon.db.calls.some((c) => c.rpc || c.table === 'academy_lesson_progress'), 'nothing is read before the gate');
  const player = await run({ authorization: 'Bearer tok-player' });
  assert.equal(player.res.statusCode, 403);
  assert.equal(player.res.body.learningReport, undefined);
  const admin = await run({ authorization: 'Bearer tok-admin' });
  assert.equal(admin.res.statusCode, 200);
  assert.ok(admin.res.body.learningReport.lessonFunnel.length > 0);
  const prev = process.env.ADMIN_ROUTE_SECRET;
  process.env.ADMIN_ROUTE_SECRET = 'route-secret-for-test';
  try {
    const op = await run({ 'x-admin-secret': 'route-secret-for-test' });
    assert.equal(op.res.statusCode, 200);
  } finally {
    if (prev === undefined) delete process.env.ADMIN_ROUTE_SECRET; else process.env.ADMIN_ROUTE_SECRET = prev;
  }
  const src = read('pages/api/admin/academy-analytics.js');
  assert.match(src, /export default withAdminSecondFactor\(createAcademyAnalyticsHandler\(\), \{ adminSession: 'handler' \}\);/);
  assert.doesNotMatch(src, /\.single\(\)/);
});

test('the learning report migration is a service-role-only read function with assertions', () => {
  const sql = read('supabase/migrations/20261209220100_academy_learning_report.sql');
  assert.match(sql, /^-- TIER:/m);
  assert.match(sql, /^BEGIN;$/m);
  assert.match(sql, /^COMMIT;$/m);
  assert.match(sql, /CREATE FUNCTION public\.academy_learning_report\(p_since timestamptz, p_lesson_order text\[\]\)/);
  assert.match(sql, /STABLE/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.academy_learning_report\(timestamptz, text\[\]\)\s+FROM PUBLIC, anon, authenticated;/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.academy_learning_report\(timestamptz, text\[\]\)\s+TO service_role;/);
  assert.match(sql, /assessment_type <> 'warmup'/);
  assert.match(sql, /post-apply failed/);
  assert.doesNotMatch(sql, /INSERT|UPDATE|DELETE/);
  const page = read('pages/admin/academy-analytics.js');
  assert.match(page, /Where Learners Stop/);
  assert.match(page, /Most-Missed Graded Questions/);
  assert.doesNotMatch(page, /correctOptionId|\bfetch\s*\(/);
  assert.doesNotMatch(page, /fontSize:\s*(?:1[01]|[0-9])\b/);
});

// ---------------------------------------------------------------------------
// 2. From The Lessons You Just Finished.
// ---------------------------------------------------------------------------
const lessonOf = (courseId, n = 0) => ALL_LESSONS.filter((l) => l.courseId === courseId)[n].id;

test('recent study scope is the latest lesson row, and ranking is course, then phase, then the rest', () => {
  const scopes = recentStudyScopes([
    { user_id: 'a', lesson_id: lessonOf('course-1-1'), updated_at: '2026-12-01T10:00:00Z' },
    { user_id: 'a', lesson_id: lessonOf('course-1-2'), updated_at: '2026-12-03T10:00:00Z' },
    { user_id: 'b', lesson_id: lessonOf('course-2-1'), completed_at: '2026-12-02T10:00:00Z' },
  ]);
  assert.deepEqual(scopes.get('a'), { lessonId: lessonOf('course-1-2'), courseId: 'course-1-2', phaseId: 'phase-1' });
  assert.equal(scopes.get('b').courseId, 'course-2-1');
  const followOn = resolveRecentStudyScope('lesson-c2-a-2');
  assert.equal(recentRank('lesson-c2-a-3', followOn), 0);
  assert.equal(recentRank('lesson-c2-b-1', followOn), 1);
  assert.equal(recentRank(lessonOf('course-2-1'), followOn), 2);
  const scope = scopes.get('a');
  assert.equal(recentRank(lessonOf('course-1-2', 2), scope), 0);
  assert.equal(recentRank(lessonOf('course-1-1'), scope), 1);
  assert.equal(recentRank(lessonOf('course-3-1'), scope), 2);
  assert.equal(recentRank(null, scope), 2);
  assert.equal(recentRank(lessonOf('course-1-2'), null), 2);
  const items = [
    { question_id: 'x', review_lesson_id: lessonOf('course-3-1') },
    { question_id: 'y', review_lesson_id: lessonOf('course-1-1') },
    { question_id: 'z', review_lesson_id: lessonOf('course-1-2') },
    { question_id: 'w', review_lesson_id: lessonOf('course-4-1') },
  ];
  assert.deepEqual(prioritizeByRecentStudy(items, scope).map((i) => i.question_id), ['z', 'y', 'x', 'w']);
  assert.deepEqual(prioritizeByRecentStudy(items, null).map((i) => i.question_id), ['x', 'y', 'z', 'w'], 'no scope keeps the order');
  assert.equal(countRecentItems(items, scope), 2);
  assert.deepEqual([...recentQuestionIds(items, scope)].sort(), ['y', 'z']);
});

test('warm-up order and labels follow the due rows, since client questions carry no review lesson', () => {
  const due = [
    { question_id: 'q1', review_lesson_id: lessonOf('course-3-2') },
    { question_id: 'q2', review_lesson_id: lessonOf('course-2-1') },
    { question_id: 'q3', review_lesson_id: lessonOf('course-2-2') },
  ];
  const delivered = [{ id: 'q1' }, { id: 'q2' }, { id: 'q3' }];
  const scope = resolveRecentStudyScope(lessonOf('course-2-2'));
  assert.deepEqual(orderWarmupQuestions(delivered, due, scope).map((q) => q.id), ['q3', 'q2', 'q1']);
  assert.deepEqual(resolveRecentStudyScope({ courseId: 'course-2-2' }), { lessonId: null, courseId: 'course-2-2', phaseId: null });
  assert.equal(resolveRecentStudyScope(null), null);
  assert.equal(RECENT_LESSONS_LABEL, 'From The Lessons You Just Finished');
  const src = read('src/components/training/academy/MistakeVaultWarmup.jsx');
  assert.match(src, /orderWarmupQuestions\(data\.questions, dueReviews, resolveRecentStudyScope\(recentStudy\)\)/);
  assert.match(src, /\{RECENT_LESSONS_LABEL\}/);
  assert.match(src, /recentStudy = null/);
});

const NOW = new Date('2026-12-05T01:17:00Z'); // 19:17 Chicago, inside the window
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const enrollment = (n, over = {}) => ({ user_id: uid(n), streak_days: 4, streak_shields: 0, last_activity_date: '2026-12-03', graduated_at: null, ...over });
const dueCard = (n, lessonId, over = {}) => ({ user_id: uid(n), next_review_at: '2026-12-04T12:00:00Z', mastered_at: null, review_lesson_id: lessonId, ...over });

test('reminder copy names cards from the lessons just finished, and is unchanged without a scope', () => {
  const scopes = new Map([[uid(1), { courseId: 'course-2-1', phaseId: 'phase-2' }], [uid(2), { courseId: 'course-2-1', phaseId: 'phase-2' }]]);
  const due = [
    dueCard(1, lessonOf('course-2-1')), dueCard(1, lessonOf('course-2-2')), dueCard(1, lessonOf('course-4-1')),
    dueCard(2, lessonOf('course-2-1')),
    dueCard(1, lessonOf('course-2-1'), { next_review_at: '2026-12-09T00:00:00Z' }), // not due
  ];
  assert.deepEqual([...countRecentDueCards(due, scopes, NOW)], [[uid(1), 2], [uid(2), 1]]);
  const out = selectAcademyReminders({
    enrollments: [enrollment(1), enrollment(2, { streak_shields: 1 }), enrollment(3, { streak_shields: 1 })],
    dueRows: [...due, dueCard(3, lessonOf('course-2-1'))],
    subscribedUserIds: new Set([uid(1), uid(2), uid(3)]),
    recentScopes: scopes,
    now: NOW,
  });
  const by = Object.fromEntries(out.reminders.map((r) => [r.userId, r]));
  assert.equal(by[uid(1)].kind, 'streak');
  assert.equal(by[uid(1)].recentDueCount, 2);
  assert.equal(by[uid(1)].body, '2 review cards from the lessons you just finished are due, plus 1 more. Finish a new lesson or complete a lab today to extend your streak of 4 days.');
  assert.equal(by[uid(2)].kind, 'review');
  assert.equal(by[uid(2)].title, 'A Review Card From The Lessons You Just Finished');
  assert.equal(by[uid(2)].body, '1 review card from the lessons you just finished is due. A short review now keeps it fresh.');
  assert.equal(by[uid(2)].recentCourseId, 'course-2-1');
  assert.equal(by[uid(3)].recentDueCount, 0, 'no scope for this player');
  assert.equal(by[uid(3)].body, '1 review card is due. A short review now keeps it fresh.');
  assert.equal(by[uid(2)].url, '/hub/poker-academy#mistake-vault', 'deep link unchanged');
  for (const msg of [
    buildReminderMessage({ streakAtRisk: false, streakDays: 0, dueCount: 5, recentDueCount: 3 }),
    buildReminderMessage({ streakAtRisk: true, streakDays: 9, dueCount: 1, recentDueCount: 1 }),
  ]) {
    assert.match(msg.title, /^[A-Za-z0-9 .,]+$/);
    assert.match(msg.body, /^[A-Za-z0-9 .,]+$/);
  }
  assert.equal(buildReminderMessage({ streakAtRisk: false, streakDays: 0, dueCount: 1, recentDueCount: 4 }).body,
    '1 review card from the lessons you just finished is due. A short review now keeps it fresh.', 'recent never exceeds due');
});

function reminderTables() {
  return {
    academy_enrollments: [enrollment(1), enrollment(2)],
    academy_review_queue: [{ id: 'q1', ...dueCard(1, lessonOf('course-1-2')) }, { id: 'q2', ...dueCard(2, lessonOf('course-1-2')) }],
    academy_lesson_progress: [
      { id: 'l1', user_id: uid(1), lesson_id: lessonOf('course-1-2', 1), course_id: 'course-1-2', phase_id: 'phase-1', updated_at: '2026-12-03T20:00:00Z' },
      { id: 'l2', user_id: uid(2), lesson_id: lessonOf('course-3-1'), course_id: 'course-3-1', phase_id: 'phase-3', updated_at: '2026-12-03T20:00:00Z' },
    ],
    notifications: [],
    push_subscriptions: [{ id: 's1', user_id: uid(1), is_active: true }, { id: 's2', user_id: uid(2), is_active: true }],
    notification_preferences: [],
    user_notification_preferences: [],
  };
}

test('runner: reads the recent lesson bounded per chunk, keeps the channel, and degrades to plain copy', async () => {
  const tables = reminderTables();
  const sent = [];
  const db = fakeDb(tables);
  const notify = async (_sb, args) => { sent.push(args); return { ok: true }; };
  const out = await runAcademyRetentionReminders(db, { notify, now: NOW });
  assert.equal(out.sent, 2);
  const one = sent.find((s) => s.userId === uid(1));
  const two = sent.find((s) => s.userId === uid(2));
  assert.equal(one.type, 'academy_reminder');
  assert.equal(one.body, '1 review card from the lessons you just finished is due. Finish a new lesson or complete a lab today to extend your streak of 4 days.');
  assert.deepEqual(one.data, { source: 'academy_retention_reminder', reminder_date: '2026-12-04', kind: 'streak', streak_days: 4, due_cards: 1, recent_due_cards: 1, recent_course_id: 'course-1-2' });
  assert.equal(two.body, '1 review card is due. Finish a new lesson or complete a lab today to extend your streak of 4 days.', 'a card from another phase gets the plain copy');
  assert.equal(two.data.recent_due_cards, undefined);
  const progressReads = db.calls.filter((c) => c.table === 'academy_lesson_progress');
  assert.equal(progressReads.length, 1);
  assert.ok(progressReads[0].rangeArgs && progressReads[0].inSize <= 100, 'paged and chunked');

  const failing = reminderTables();
  failing.__fail = ['academy_lesson_progress'];
  const sent2 = [];
  const out2 = await runAcademyRetentionReminders(fakeDb(failing), { notify: async (_sb, a) => { sent2.push(a); return { ok: true }; }, now: NOW });
  assert.equal(out2.sent, 2, 'a failed recent-lesson read never costs a reminder');
  assert.equal(out2.chunksSkipped, 0);
  assert.equal(sent2.find((s) => s.userId === uid(1)).body, '1 review card is due. Finish a new lesson or complete a lab today to extend your streak of 4 days.');
});

// ---------------------------------------------------------------------------
// 3. Graduation share.
// ---------------------------------------------------------------------------
const MILESTONES = [
  { milestone_key: 'academy_phase_1_complete', badge_slug: 'table-ready', diamonds_awarded: 25, award_reason: 'private reason', awarded_at: '2026-11-01' },
  { milestone_key: 'academy_course_complete:course-1-1', badge_slug: 'course-complete', diamonds_awarded: 5 },
  { milestone_key: 'academy_course_complete:course-1-2', badge_slug: 'course-complete', diamonds_awarded: 5 },
  { milestone_key: 'academy_course_complete:course-1-2', badge_slug: 'course-complete', diamonds_awarded: 0 },
  { milestone_key: 'academy_perfect_score:phase-1', badge_slug: 'perfect-score', diamonds_awarded: 10 },
  { milestone_key: 'academy_perfect_score:', badge_slug: 'perfect-score', diamonds_awarded: 0 },
  { milestone_key: 'academy_course2_unit_complete:c2-unit-a', badge_slug: 'course2-unit-complete', diamonds_awarded: 5 },
  { milestone_key: 'academy_course2_final_complete:c2-final', badge_slug: 'course2-graduate', diamonds_awarded: 50 },
  { milestone_key: 'academy_future_track', badge_slug: 'future-badge', diamonds_awarded: 87 },
  { milestone_key: 'academy_zero_to_hero_graduate', badge_slug: 'zero-to-hero-graduate', diamonds_awarded: 100 },
];

test('milestone counts: courses passed, perfect exams and Academy Diamonds summed over the graduate rows', () => {
  assert.deepEqual(summarizeAcademyMilestones(MILESTONES), { perfectExamCount: 1, coursesPassedCount: 2, academyDiamondsEarned: 145 });
  const rewardCard = read('src/components/training/academy/AcademyDiamondRewardsCard.jsx');
  assert.match(rewardCard, /summarizeAcademyMilestones\(milestones\)\.academyDiamondsEarned/);
  assert.deepEqual(summarizeAcademyMilestones(null), { perfectExamCount: 0, coursesPassedCount: 0, academyDiamondsEarned: 0 });
  assert.deepEqual(summarizeAcademyMilestones([{ milestone_key: 'x', diamonds_awarded: -5 }]).academyDiamondsEarned, 0);
});

test('certificate details read the counts on the server and expose no milestone keys, dates or reasons', async () => {
  const db = fakeDb({
    profiles: [{ id: 'grad', username: 'grad_user', display_name: 'Grad Player' }],
    academy_assessment_attempts: [
      { user_id: 'grad', assessment_type: 'capstone', passed: true, score_pct: 92 },
      { user_id: 'grad', assessment_type: 'capstone', passed: true, score_pct: 88 },
    ],
    academy_milestones: [...MILESTONES.map((m) => ({ ...m, user_id: 'grad' })), { user_id: 'someone-else', milestone_key: 'academy_perfect_score:phase-2', badge_slug: 'perfect-score', diamonds_awarded: 10 }],
  });
  const cert = await loadCertificateDetails(db, { user_id: 'grad', certificate_code: 'SP-Z2H-2026-ABC123', graduated_at: '2026-12-07T00:00:00Z', goal_track: 'live_cash', best_streak_days: 9 });
  assert.equal(cert.capstoneScorePct, 92);
  assert.equal(cert.perfectExamCount, 1);
  assert.equal(cert.coursesPassedCount, 2);
  assert.equal(cert.academyDiamondsEarned, 145, 'only this graduate');
  assert.equal(cert.recipientName, 'Grad Player');
  assert.ok(cert.badgesEarned.includes('zero-to-hero-graduate'));
  assert.ok(!cert.badgesEarned.includes('course2-graduate'));
  assert.ok(!cert.badgesEarned.includes('future-badge'));
  const json = JSON.stringify(cert);
  assert.doesNotMatch(json, /academy_course_complete|academy_perfect_score|private reason|awarded_at|user_id|grad_user/);
  const milestoneRead = db.calls.find((c) => c.table === 'academy_milestones');
  assert.ok(milestoneRead.limitN > 0, 'the milestone read is bounded');
});

test('one-tap share payload: verify URL plus counts, and nothing for a malformed code', () => {
  const cert = { code: 'sp-z2h-2026-abc123', capstoneScorePct: 92, perfectExamCount: 1, coursesPassedCount: 2, academyDiamondsEarned: 145, recipientName: 'Grad' };
  const payload = buildCertificateSharePayload(cert);
  assert.equal(payload.url, 'https://smarter.poker/hub/training/academy/verify/SP-Z2H-2026-ABC123');
  assert.match(payload.text, /92% on the graduation capstone, 2 courses passed, 1 perfect exam, 145 Academy Diamonds earned/);
  assert.equal(payload.title, 'Verified Zero-To-Hero Poker Academy Certificate');
  assert.equal(buildCertificateSharePayload({ code: 'not-a-code' }), null);
  assert.equal(certificateAchievementLine({}), '');
  assert.deepEqual(Object.keys(publicCertificateStats({ ...cert, email: 'x@y.z' })).sort(), ['academyDiamondsEarned', 'capstoneScorePct', 'coursesPassedCount', 'perfectExamCount']);
  for (const text of [payload.title, payload.text]) assert.doesNotMatch(text, /[–—]/);

  const card = read('src/components/training/academy/GraduationCertificateCard.jsx');
  assert.match(card, /shareOrCopy\(payload\)/, 'Web Share API first with copy-link fallback via shareUtils');
  assert.match(card, /buildCertificateSharePayload\(certificate, origin\)/);
  assert.match(card, /'Share Certificate'/);
  for (const label of ['COURSES PASSED', 'PERFECT EXAMS', 'ACADEMY DIAMONDS', 'CAPSTONE SCORE']) assert.ok(card.includes(label), label);
  const verify = read('pages/hub/training/academy/verify/[code].js');
  const details = verify.indexOf('<details>');
  assert.ok(verify.indexOf('onClick={handleShareVerifiedDiploma}') < details, 'sharing on the verify page is one tap, not inside More Ways To Share');
  assert.match(verify, /certificateAchievementLine\(certificate\)/);
});

test('OpenGraph diploma prints only server-verified counts, and none when the record cannot be read', async () => {
  const good = { verified: true, certificate: { code: 'SP-Z2H-2026-ABC123', recipientName: 'Grad', graduatedAt: '2026-12-07T00:00:00Z', capstoneScorePct: 92, perfectExamCount: 1, coursesPassedCount: 2, academyDiamondsEarned: 145, badgesEarned: ['x'] } };
  let asked = '';
  const stats = await fetchVerifiedCertificateStats('https://smarter.poker/', 'sp-z2h-2026-abc123', {
    fetchFn: async (url) => { asked = url; return { ok: true, json: async () => good }; },
  });
  assert.equal(asked, 'https://smarter.poker/api/training/academy/certificate?code=SP-Z2H-2026-ABC123');
  assert.deepEqual(stats, { code: 'SP-Z2H-2026-ABC123', recipientName: 'Grad', graduatedAt: '2026-12-07T00:00:00Z', capstoneScorePct: 92, perfectExamCount: 1, coursesPassedCount: 2, academyDiamondsEarned: 145 });
  const mismatch = await fetchVerifiedCertificateStats('https://smarter.poker', 'SP-Z2H-2026-FFFFFF', { fetchFn: async () => ({ ok: true, json: async () => good }) });
  assert.equal(mismatch, null, 'a record for another code is not used');
  assert.equal(await fetchVerifiedCertificateStats('https://smarter.poker', 'SP-Z2H-2026-ABC123', { fetchFn: async () => ({ ok: false }) }), null);
  assert.equal(await fetchVerifiedCertificateStats('https://smarter.poker', 'SP-Z2H-2026-ABC123', { fetchFn: async () => { throw new Error('down'); } }), null);
  let called = false;
  assert.equal(await fetchVerifiedCertificateStats('https://smarter.poker', 'SP-Z2H-VERIFIED', { fetchFn: async () => { called = true; } }), null);
  assert.equal(called, false, 'an invalid code is never looked up');

  const og = read('pages/api/og/academy-certificate.js');
  assert.match(og, /fetchVerifiedCertificateStats\(url\.origin, code, \{ fetchFn: globalThis\.fetch \}\)/);
  assert.match(og, /verified\?\.recipientName \|\| url\.searchParams\.get\('name'\)/);
  for (const label of ['Courses Passed', 'Perfect Exams', 'Academy Diamonds']) assert.ok(og.includes(label), label);
  assert.doesNotMatch(og, /[–—]/);
});

test('owned and new files keep the repository code rules', () => {
  for (const rel of [
    'pages/admin/academy-analytics.js',
    'pages/api/admin/academy-analytics.js',
    'src/lib/academy/retentionReminders.mjs',
    'src/lib/academy/retentionReminderRunner.mjs',
    'src/lib/academy/recentStudyFocus.mjs',
    'src/lib/academy/certificateStats.mjs',
    'src/lib/academy/certificateDetails.server.mjs',
    'src/components/training/academy/MistakeVaultWarmup.jsx',
    'src/components/training/academy/GraduationCertificateCard.jsx',
    'pages/hub/training/academy/verify/[code].js',
    'pages/api/og/academy-certificate.js',
    'pages/api/training/academy/certificate.js',
  ]) {
    const src = read(rel);
    assert.doesNotMatch(src, /\.single\(\)/, rel);
    assert.doesNotMatch(src, /@supabase\/supabase-js/, rel);
    assert.doesNotMatch(src, /\p{Extended_Pictographic}/u, rel);
    assert.doesNotMatch(src, /is_horse|isHorse/, rel);
  }
  // The client warm-up and certificate card never import the answer bank.
  for (const rel of ['src/components/training/academy/MistakeVaultWarmup.jsx', 'src/components/training/academy/GraduationCertificateCard.jsx', 'src/lib/academy/recentStudyFocus.mjs', 'src/lib/academy/certificateStats.mjs', 'pages/admin/academy-analytics.js']) {
    assert.doesNotMatch(read(rel), /questionBank\.server/, rel);
  }
});
