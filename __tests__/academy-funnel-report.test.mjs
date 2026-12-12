/**
 * POKER ACADEMY ADMIN: SIGNUP FUNNEL AND MOST CONFUSING PAGES (2026-12-10)
 *
 * Pins src/lib/academy/academyFunnelReport.server.mjs (the math), the reader
 * telemetry it depends on (readerTelemetry.mjs, academyTelemetry.js and
 * /api/training/academy/telemetry), the LessonCanvas wiring, the admin route
 * fields and the admin page sections.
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
  CONFUSING_MIN_ANSWERS,
  CONFUSING_MIN_REACHED,
  FIRST_LESSON_ID,
  FUNNEL_STEP_DEFS,
  STOP_AFTER_DAYS,
  buildSignupFunnel,
  buildStopPages,
  buildWrongAnswerPages,
  describeReaderPage,
  loadAcademyFunnelReport,
} from '../src/lib/academy/academyFunnelReport.server.mjs';
import {
  createReaderTelemetry,
  parseReaderResult,
  readerAnswerEvent,
  readerPageViewEvent,
} from '../src/lib/academy/readerTelemetry.mjs';
import { ACADEMY_TELEMETRY_EVENT_TYPES, recordAcademyFunnelEvent } from '../src/lib/academy/academyTelemetry.js';
import { serviceRoleKeyDoubleFor, isServiceRoleKeySpecifier } from './helpers/service-role-key-double.mjs';
// 2026-12-11 (security wave 2): routes resolve their server key through src/lib/server/serviceRoleKey.js;
// these suites run as a configured server.
const SERVICE_ROLE_KEY_DOUBLE = serviceRoleKeyDoubleFor();


const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const DAY = 86_400_000;

// ─── Reader telemetry ──────────────────────────────────────────────────────

test('reader events carry the lesson and page, and parse back', () => {
  assert.deepEqual(readerPageViewEvent('lesson-1-1-1', 3), { eventType: 'reader_page_view', lessonId: 'lesson-1-1-1', result: 'page-3' });
  assert.deepEqual(readerAnswerEvent('lesson-c2-b-4', 12, false), { eventType: 'reader_answer', lessonId: 'lesson-c2-b-4', result: 'page-12-incorrect' });
  assert.equal(readerAnswerEvent('lesson-1-1-1', 2, true).result, 'page-2-correct');
  for (const bad of [['lesson-9-9-9', 1], ['lesson-1-1-1', 0], ['lesson-1-1-1', 100], ['lesson-1-1-1', 1.5], [null, 1]]) {
    assert.equal(readerPageViewEvent(...bad), null, String(bad));
  }
  assert.equal(readerAnswerEvent('lesson-1-1-1', 2, 'yes'), null);
  assert.deepEqual(parseReaderResult('page-3'), { page: 3, outcome: 'view' });
  assert.deepEqual(parseReaderResult('page-12-incorrect'), { page: 12, outcome: 'incorrect' });
  assert.equal(parseReaderResult('80pct'), null);
  assert.equal(parseReaderResult('page-0'), null);
});

test('each page view and each page first answer is sent once', () => {
  const sent = [];
  const t = createReaderTelemetry((e) => sent.push(e));
  assert.equal(t.pageViewed('lesson-1-1-1', 1), true);
  assert.equal(t.pageViewed('lesson-1-1-1', 1), false);
  assert.equal(t.answered('lesson-1-1-1', 1, false), true);
  assert.equal(t.answered('lesson-1-1-1', 1, true), false, 'a retry is not a second first answer');
  assert.equal(t.answered('lesson-1-1-1', 2, true), true);
  assert.equal(sent.length, 3);
  const throwing = createReaderTelemetry(() => { throw new Error('offline'); });
  assert.equal(throwing.pageViewed('lesson-1-1-1', 1), true, 'telemetry never interrupts reading');
});

test('the client queue and the server endpoint both accept the reader events', async () => {
  assert.ok(ACADEMY_TELEMETRY_EVENT_TYPES.includes('reader_page_view'));
  assert.ok(ACADEMY_TELEMETRY_EVENT_TYPES.includes('reader_answer'));
  // Without a window the client validates and accepts without sending.
  assert.equal(recordAcademyFunnelEvent(readerAnswerEvent('lesson-c2-a-1', 4, false)), true);
  assert.equal(recordAcademyFunnelEvent({ eventType: 'reader_answer', lessonId: 'lesson-1-1-1', result: 'page-4-maybe' }), true,
    'an unknown result is dropped from the payload, never sent raw');
  const src = read('pages/api/training/academy/telemetry.js');
  assert.match(src, /'reader_page_view',\s*\n\s*'reader_answer',/);
  const client = read('src/lib/academy/academyTelemetry.js');
  assert.match(client, /lessonId: \/\^\(\?:lesson-\[1-5\]-\[1-4\]-\[1-5\]\|lesson-c2-\[a-d\]-\[1-5\]\)\$\//);
  assert.match(client, /page-\[1-9\]\\d\?\(\?:-\(\?:correct\|incorrect\)\)\?/);
});

test('the lesson reader reports page views and first answers', () => {
  const src = read('src/components/training/academy/LessonCanvas.jsx');
  assert.match(src, /import \{ createReaderTelemetry \} from '..\/..\/..\/lib\/academy\/readerTelemetry\.mjs';/);
  assert.match(src, /readerTelemetryRef\.current\?\.recorder\.pageViewed\(visibleLessonId, pageNumber\)/);
  assert.match(src, /readerTelemetryRef\.current\?\.recorder\.answered\(lesson\?\.id, readerPageRef\.current, Boolean\(correct\)\)/, 'page activities');
  assert.match(src, /function handleSelectQuick\(idx\) \{[\s\S]{0,200}recorder\.answered\(lesson\?\.id, pageNumber, idx === page\?\.question\?\.answerIndex\)/, 'check questions');
  assert.match(src, /function selectPracticeChoice\(index\) \{\s*readerTelemetryRef\.current\?\.recorder\.answered\(lesson\?\.id, pageNumber, index === page\?\.question\?\.answerIndex\);/, 'practice questions');
  assert.match(src, /isCheck \? handleSelectQuick\(index\) : selectPracticeChoice\(index\)/);
});

// ─── Funnel ────────────────────────────────────────────────────────────────

test('the funnel follows the signup cohort through Course 1 and Course 2', () => {
  assert.deepEqual(FUNNEL_STEP_DEFS.map((s) => s.key), [
    'signed_up', 'started_lesson_1', 'finished_lesson_1',
    'finished_chapter_1', 'finished_chapter_2', 'finished_chapter_3', 'finished_chapter_4', 'finished_chapter_5',
    'finished_course_1', 'started_course_2', 'finished_course_2',
  ]);
  assert.equal(FIRST_LESSON_ID, 'lesson-1-1-1');
  const steps = buildSignupFunnel({
    signupIds: ['a', 'b', 'c', 'd'],
    progressRows: [
      { user_id: 'a', lesson_id: 'lesson-1-1-1', status: 'completed' },
      { user_id: 'a', lesson_id: 'lesson-c2-a-1', status: 'in_progress' },
      { user_id: 'b', lesson_id: 'lesson-1-1-1', status: 'completed' },
      { user_id: 'c', lesson_id: 'lesson-1-1-1', status: 'in_progress' },
      { user_id: 'old', lesson_id: 'lesson-1-1-1', status: 'completed' },
    ],
    passedAttempts: [
      ...['phase-1', 'phase-2', 'phase-3', 'phase-4', 'phase-5', 'capstone', 'c2-final'].map((target_id) => ({ user_id: 'a', target_id, passed: true })),
      { user_id: 'b', target_id: 'phase-1', passed: true },
      { user_id: 'old', target_id: 'phase-1', passed: true },
    ],
    enrollments: [{ user_id: 'b', graduated_at: null }, { user_id: 'old', graduated_at: '2026-12-01T00:00:00Z' }],
  });
  const by = Object.fromEntries(steps.map((s) => [s.key, s]));
  assert.equal(by.signed_up.count, 4);
  assert.equal(by.started_lesson_1.count, 3);
  assert.equal(by.started_lesson_1.stepConversionPct, 75);
  assert.equal(by.finished_lesson_1.count, 2);
  assert.equal(by.finished_lesson_1.stepConversionPct, 66.7);
  assert.equal(by.finished_chapter_1.count, 2);
  assert.equal(by.finished_chapter_2.count, 1);
  assert.equal(by.finished_course_1.count, 1);
  assert.equal(by.started_course_2.count, 1);
  assert.equal(by.finished_course_2.count, 1);
  assert.equal(by.finished_course_2.overallConversionPct, 25);
  const empty = buildSignupFunnel({});
  assert.equal(empty[0].count, 0);
  assert.equal(empty[0].overallConversionPct, 0);
  assert.equal(empty[1].stepConversionPct, 0);
});

// ─── Most confusing pages ──────────────────────────────────────────────────

function answers(lessonId, page, right, wrong) {
  return [
    ...Array.from({ length: right }, () => ({ event_type: 'reader_answer', lesson_id: lessonId, result: `page-${page}-correct` })),
    ...Array.from({ length: wrong }, () => ({ event_type: 'reader_answer', lesson_id: lessonId, result: `page-${page}-incorrect` })),
  ];
}

test('wrong-answer pages rank by first-answer wrong rate with a minimum sample', () => {
  assert.equal(CONFUSING_MIN_ANSWERS, 10);
  const events = [
    ...answers('lesson-1-1-1', 2, 6, 4),
    ...answers('lesson-1-1-2', 3, 2, 8),
    ...answers('lesson-1-1-3', 1, 0, 9),
    { event_type: 'reader_page_view', lesson_id: 'lesson-1-1-1', result: 'page-2' },
    { event_type: 'reader_page_view', lesson_id: 'lesson-1-1-1', result: 'page-2' },
    { event_type: 'lesson_view', lesson_id: 'lesson-1-1-1', result: 'page-2-incorrect' },
    { event_type: 'reader_answer', lesson_id: 'lesson-1-1-1', result: '80pct' },
  ];
  const out = buildWrongAnswerPages(events);
  assert.deepEqual(out.pages.map((p) => [p.lessonId, p.page, p.wrongRatePct]), [['lesson-1-1-2', 3, 80], ['lesson-1-1-1', 2, 40]]);
  assert.equal(out.pages[1].views, 2);
  assert.equal(out.pages[1].answers, 10);
  assert.equal(out.belowSampleCount, 1, 'nine answers is below the floor, however wrong');
  assert.equal(out.totalAnswers, 29);
  assert.equal(out.pages[0].lessonTitle, describeReaderPage('lesson-1-1-2', 3).lessonTitle);
  assert.ok(out.pages[0].pageTitle, 'page titles come from the reader pages');
  assert.ok(!('answerIndex' in out.pages[0]));
});

test('stop pages count learners idle for 7+ days on their last page, with a minimum reach', () => {
  assert.equal(STOP_AFTER_DAYS, 7);
  assert.equal(CONFUSING_MIN_REACHED, 5);
  const now = Date.parse('2026-12-10T00:00:00Z');
  const ago = (days) => new Date(now - days * DAY).toISOString();
  const pagesFor = () => new Array(6).fill({ title: 'Topic' });
  const rows = [];
  // Six learners reach lesson-1-1-1 page 4; three stop there long ago.
  for (let i = 0; i < 3; i += 1) rows.push({ user_id: `stop${i}`, lesson_id: 'lesson-1-1-1', status: 'in_progress', reader_page: 4, updated_at: ago(10) });
  // Two are still active (not stops) and one moved on.
  rows.push({ user_id: 'fresh1', lesson_id: 'lesson-1-1-1', status: 'in_progress', reader_page: 5, updated_at: ago(2) });
  rows.push({ user_id: 'fresh2', lesson_id: 'lesson-1-1-1', status: 'in_progress', reader_page: 4, updated_at: ago(6) });
  rows.push({ user_id: 'moved', lesson_id: 'lesson-1-1-1', status: 'completed', reader_page: 6, updated_at: ago(30), completed_at: ago(30) });
  rows.push({ user_id: 'moved', lesson_id: 'lesson-1-1-2', status: 'in_progress', reader_page: 1, updated_at: ago(1) });
  // A graduate idle on a Course 1 lesson is not a stop.
  rows.push({ user_id: 'grad', lesson_id: 'lesson-1-1-1', status: 'in_progress', reader_page: 4, updated_at: ago(40) });
  // Too few learners reach this page for it to rank.
  rows.push({ user_id: 'lonely', lesson_id: 'lesson-2-1-1', status: 'in_progress', reader_page: 2, updated_at: ago(20) });
  const out = buildStopPages(rows, { now, pagesFor, finishedCourse1: new Set(['grad']) });
  assert.equal(out.pages.length, 1);
  const [top] = out.pages;
  assert.equal(top.lessonId, 'lesson-1-1-1');
  assert.equal(top.page, 4);
  assert.equal(top.endOfLesson, false);
  assert.equal(top.stopped, 3);
  assert.equal(top.reached, 7, 'three stops, two active, the mover and the graduate all reached page 4');
  assert.equal(top.stopRatePct, 42.9);
  assert.equal(out.stoppedLearners, 4);
  assert.equal(out.belowSampleCount, 1);
  assert.equal(out.learnersWithProgress, 8);
});

test('a learner who finished a lesson and never opened the next stops after its last page', () => {
  const now = Date.parse('2026-12-10T00:00:00Z');
  const pagesFor = () => new Array(3).fill({ title: 'Topic' });
  const rows = Array.from({ length: 5 }, (_, i) => ({ user_id: `u${i}`, lesson_id: 'lesson-1-1-1', status: 'completed',
    reader_page: 3, updated_at: new Date(now - 9 * DAY).toISOString() }));
  rows.push({ user_id: 'last', lesson_id: 'lesson-1-1-1', status: 'in_progress', reader_page: 3, updated_at: new Date(now - 9 * DAY).toISOString() });
  const out = buildStopPages(rows, { now, pagesFor, minReached: 1 });
  const end = out.pages.find((p) => p.endOfLesson);
  const onPage = out.pages.find((p) => !p.endOfLesson);
  assert.equal(end.stopped, 5);
  assert.equal(end.reached, 5);
  assert.equal(onPage.page, 3);
  assert.equal(onPage.stopped, 1, 'still reading the last page is not the same spot as having finished it');
});

// ─── Loader and admin route ────────────────────────────────────────────────

function fakeDb(tables, { failTable } = {}) {
  const calls = [];
  return {
    calls,
    from(table) {
      const call = { table, filters: [], rangeArgs: null };
      calls.push(call);
      const builder = {
        select() { return builder; },
        gte(col, v) { call.filters.push((r) => String(r[col] ?? '') >= v); return builder; },
        eq(col, v) { call.filters.push((r) => r[col] === v); return builder; },
        in(col, list) { call.filters.push((r) => list.includes(r[col])); return builder; },
        is() { return builder; },
        neq() { return builder; },
        order() { return builder; },
        limit() { return builder; },
        range(from, to) {
          call.rangeArgs = [from, to];
          if (table === failTable) return Promise.resolve({ data: null, error: { code: 'XX000', message: 'boom' } });
          const rows = (tables[table] || []).filter((r) => call.filters.every((f) => f(r)));
          return Promise.resolve({ data: rows.slice(from, to + 1), error: null });
        },
        then(resolve) {
          const rows = (tables[table] || []).filter((r) => call.filters.every((f) => f(r)));
          return Promise.resolve({ data: rows, error: null }).then(resolve);
        },
      };
      return builder;
    },
    rpc() { return Promise.resolve({ data: null, error: { code: 'PGRST202', message: 'missing' } }); },
  };
}

function funnelTables(now) {
  const iso = (days) => new Date(now - days * DAY).toISOString();
  return {
    profiles: [{ id: 'new1', created_at: iso(2) }, { id: 'new2', created_at: iso(3) }, { id: 'old', created_at: iso(200) }],
    academy_lesson_progress: [
      { id: 'p1', user_id: 'new1', lesson_id: 'lesson-1-1-1', status: 'completed', reader_page: 8, updated_at: iso(1) },
      { id: 'p2', user_id: 'old', lesson_id: 'lesson-1-1-1', status: 'completed', reader_page: 8, updated_at: iso(100) },
    ],
    academy_assessment_attempts: [
      { id: 'a1', user_id: 'new1', target_id: 'phase-1', passed: true },
      { id: 'a2', user_id: 'new2', target_id: 'phase-1', passed: false },
    ],
    academy_enrollments: [{ user_id: 'new1', graduated_at: null }],
    academy_funnel_events: [
      ...answers('lesson-1-1-1', 2, 1, 9).map((r) => ({ ...r, created_at: iso(1) })),
      ...answers('lesson-1-1-1', 3, 1, 9).map((r) => ({ ...r, created_at: iso(60) })),
    ],
  };
}

test('the loader reads bounded pages and keeps the period for signups and answers', async () => {
  const now = Date.now();
  const db = fakeDb(funnelTables(now));
  const out = await loadAcademyFunnelReport(db, { cutoffIso: new Date(now - 30 * DAY).toISOString(), now });
  const by = Object.fromEntries(out.funnel.steps.map((s) => [s.key, s.count]));
  assert.equal(by.signed_up, 2);
  assert.equal(by.started_lesson_1, 1);
  assert.equal(by.finished_lesson_1, 1);
  assert.equal(by.finished_chapter_1, 1, 'a failed attempt is not a finished chapter');
  assert.deepEqual(out.confusingPages.wrongAnswers.pages.map((p) => p.page), [2], 'answers outside the period are left out');
  assert.equal(out.sampled, false);
  for (const call of db.calls) assert.ok(call.rangeArgs, `${call.table} read is paged`);
});

function loadAdminApi() {
  const absPath = path.join(ROOT, 'pages/api/admin/academy-analytics.js');
  const out = ts.transpileModule(fs.readFileSync(absPath, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    fileName: absPath,
  }).outputText;
  const mod = { exports: {} };
  const localRequire = (spec) => {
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
    statusCode: 200, body: null, headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('the admin route returns the funnel and confusing pages behind the same admin gate', async () => {
  const api = loadAdminApi();
  const now = Date.now();
  const db = fakeDb(funnelTables(now));
  const res = makeRes();
  await api.createAcademyAnalyticsHandler({ supabase: db, rateLimitFn: () => true, requireAdminFn: async () => ({ mode: 'secret' }) })(
    { method: 'GET', query: { days: '30' }, headers: {} }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.funnel.steps[0].count, 2);
  assert.equal(res.body.confusingPages.wrongAnswers.pages.length, 1);
  assert.ok(res.body.confusingPages.stops);

  const anonDb = fakeDb(funnelTables(now));
  const anon = makeRes();
  await api.createAcademyAnalyticsHandler({ supabase: anonDb, rateLimitFn: () => true })({ method: 'GET', query: {}, headers: {} }, anon);
  assert.equal(anon.statusCode, 401);
  assert.equal(anon.body.funnel, undefined);
  assert.ok(!anonDb.calls.some((c) => c.table === 'academy_lesson_progress'), 'nothing is read before the gate');

  const brokenDb = fakeDb(funnelTables(now), { failTable: 'academy_enrollments' });
  const broken = makeRes();
  await api.createAcademyAnalyticsHandler({ supabase: brokenDb, rateLimitFn: () => true, requireAdminFn: async () => ({ mode: 'secret' }) })(
    { method: 'GET', query: { days: '7' }, headers: {} }, broken);
  assert.equal(broken.statusCode, 200, 'a funnel failure never takes the console down');
  assert.equal(broken.body.funnel, null);
  assert.ok(broken.body.warnings.includes('signup funnel unavailable'));
});

test('the admin page shows the funnel and both confusing-page tables in the console style', () => {
  const page = read('pages/admin/academy-analytics.js');
  for (const label of ['Signup To Graduate Funnel', 'Most Confusing Pages By Wrong Answers', 'Most Confusing Pages By Stops']) {
    assert.match(page, new RegExp(`<section className=\\{consoleStyles\\.panel\\} style=\\{S\\.section\\} aria-label="${label}">`), label);
    assert.match(page, new RegExp(`<div className=\\{consoleStyles\\.tableWell\\}[^>]*aria-label="${label} Table">`), `${label} table`);
  }
  assert.match(page, /const signupFunnel = Array\.isArray\(data\?\.funnel\?\.steps\)/);
  assert.match(page, /After The Last Page/);
  assert.doesNotMatch(page, /academyFunnelReport\.server/, 'the client page never imports the server module');
});
