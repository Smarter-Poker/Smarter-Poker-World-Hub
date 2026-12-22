/**
 * POKER ACADEMY TIER 1 INTEGRITY, REWARDS & ANALYTICS GUARD REGRESSION SUITE
 * ===========================================================================
 * Verifies all three Tier 1 Lane A invariants:
 *   1. Flat 1x Diamond rewards on all `academy_*` action keys in
 *      `public.award_diamonds_v2` (migration 20261212030623) + catalog totals
 *      (max 590 Diamonds / $5.90 USD, never multiplied).
 *   2. Synthetic / CI / loopback analytics guard (`isSyntheticAnalyticsRequest`)
 *      protecting `/api/training/academy/telemetry` and `/api/training/academy/tutor`
 *      and all four Academy Playwright E2E specs without breaking CI unit tests.
 *   3. Privacy & retention hardening on `academy_page_questions`: `@handle`
 *      scrubbing (after email/URL scrubbing) and bounded 90-day pruning wired
 *      into `retentionReminderRunner.mjs` with zero new cron schedules.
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

import {
  SYNTHETIC_ANALYTICS_HEADER,
  isLoopbackOrLocalHost,
  isSyntheticAnalyticsRequest,
} from '../src/lib/academy/isSyntheticAnalyticsRequest.mjs';
import {
  ACADEMY_MAX_LIFETIME_DIAMONDS,
  ACADEMY_REWARD_MULTIPLIER,
} from '../src/lib/academy/academyRewardCatalog.mjs';
import { ACADEMY_REWARD_ACTION_KEYS } from '../src/lib/academy/academyRewardLedger.server.mjs';
import { academyDiamondRewardTotal } from '../src/content/academy/curriculum.js';
import { course2DiamondRewardTotal } from '../src/content/academy/course2/course2Curriculum.mjs';
import { firstWeekDiamondRewardTotal } from '../src/content/academy/firstWeekPlan.mjs';
import * as academyEngineMod from '../src/lib/academy/academyEngine.server.js';
import * as pageQuestionLogMod from '../src/lib/academy/pageQuestionLog.server.mjs';
import * as syntheticGuardMod from '../src/lib/academy/isSyntheticAnalyticsRequest.mjs';
import { runAcademyRetentionReminders } from '../src/lib/academy/retentionReminderRunner.mjs';
import { lintMigration } from '../scripts/ci/migration-security-lint.mjs';
import { checkMigrationColumnSafety } from '../scripts/ci/check-migration-column-safety.mjs';
import { auditMigration } from '../scripts/ci/check-explicit-table-access.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function loadApiModule(relPath, overrides = {}) {
  const absPath = path.join(ROOT, relPath);
  const transpiled = ts.transpileModule(fs.readFileSync(absPath, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: absPath,
  }).outputText;

  const mod = { exports: {} };
  const localRequire = (specifier) => {
    if (Object.hasOwn(overrides, specifier)) return overrides[specifier];
    if (specifier.includes('isSyntheticAnalyticsRequest')) return syntheticGuardMod;
    if (specifier.includes('pageQuestionLog.server')) return pageQuestionLogMod;
    if (specifier.includes('academyEngine.server')) return academyEngineMod;
    if (specifier.includes('supabaseServerClient')) return { createClient: () => null };
    if (specifier.includes('apiSupabase')) return { getServiceSupabase: () => null };
    if (specifier.includes('serviceRoleKey')) return { sendServiceKeyMissing: () => false };
    if (specifier.includes('apiRateLimit')) return { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } };
    if (specifier.includes('trainingApiUtils')) return { withTiming: () => {}, withTrainingQueryTimeout: (p) => p };
    if (specifier.includes('apiErrorHandler')) return { reportApiError: () => {} };
    if (specifier === '@vercel/functions') return { waitUntil: () => {} };
    if (specifier.startsWith('.')) return createRequire(absPath)(specifier);
    return require(specifier);
  };

  new vm.Script(`(function(exports, require, module, __filename, __dirname) {\n${transpiled}\n})`, {
    filename: absPath,
  }).runInThisContext()(mod.exports, localRequire, mod, absPath, path.dirname(absPath));

  return mod.exports;
}

function makeRes() {
  const headers = new Map();
  return {
    statusCode: 200,
    body: null,
    headers,
    setHeader(k, v) {
      headers.set(String(k).toLowerCase(), v);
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

// ===========================================================================
// 1. Flat 1x Diamond multiplier exemption for all Academy action keys
// ===========================================================================

test('1a. migration 20261212030623 pins all academy_* action keys to 1x and passes every SQL lint', () => {
  const rel = 'supabase/migrations/20261212030623_academy_no_diamond_multiplier.sql';
  const sql = read(rel);

  assert.match(sql, /\bBEGIN;/);
  assert.match(sql, /SET LOCAL lock_timeout = '5s';/);
  assert.match(sql, /\bCOMMIT;/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.award_diamonds_v2\(/);
  assert.match(sql, /SECURITY DEFINER/);
  assert.match(sql, /SET search_path = public, pg_temp/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.award_diamonds_v2\(uuid, text, text, text, jsonb\)\s+FROM PUBLIC, anon, authenticated;/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.award_diamonds_v2\(uuid, text, text, text, jsonb\)\s+TO service_role;/);
  assert.match(sql, /GRANT DELETE ON TABLE public\.academy_page_questions TO service_role;/);

  const fnStart = sql.indexOf('AS $function$');
  const fnEnd = sql.indexOf('$function$;');
  assert.ok(fnStart > 0 && fnEnd > fnStart, 'function body markers present');
  const body = sql.slice(fnStart, fnEnd);

  // Preserves critical concurrency, kill switch, and single-multiplier invariants.
  assert.match(body, /pg_advisory_xact_lock/);
  assert.match(body, /FROM public\.profiles pr[\s\S]*FOR UPDATE;/);
  assert.match(body, /FROM public\.ca_payout_freeze/);
  assert.equal(body.split('ROUND(v_requested * v_multiplier)').length - 1, 1, 'multiplier applied exactly once');
  assert.match(
    body,
    /IF p_action_key = 'daily_v1_mission'\s+OR p_action_key LIKE 'academy\\_%' ESCAPE '\\' THEN\s+v_multiplier := 1\.00;\s+END IF;/,
    'both daily_v1_mission and academy_* are pinned to 1.00x before multiplication',
  );

  // Security & schema lints must report zero findings.
  assert.deepEqual(lintMigration(sql), []);
  assert.deepEqual(auditMigration(sql), []);
  const colCheck = checkMigrationColumnSafety({ repoRoot: ROOT, files: [rel] });
  assert.equal(colCheck.ok, true);
  assert.deepEqual(colCheck.violations, []);
});

test('1b. every Academy reward action key matches academy_% and flat 1x lifetime total is exactly 590 Diamonds ($5.90)', () => {
  assert.equal(ACADEMY_REWARD_MULTIPLIER, 1);
  assert.equal(ACADEMY_MAX_LIFETIME_DIAMONDS, 590);
  assert.equal(ACADEMY_REWARD_ACTION_KEYS.length, 12);
  for (const key of ACADEMY_REWARD_ACTION_KEYS) {
    assert.match(key, /^academy_[a-z0-9_]+$/, `action key ${key} must match academy\\_%`);
  }
  const c1 = academyDiamondRewardTotal().total;
  const c2 = course2DiamondRewardTotal().total;
  const fw = firstWeekDiamondRewardTotal().total;
  assert.equal(c1, 485);
  assert.equal(c2, 70);
  assert.equal(fw, 35);
  assert.equal(c1 + c2 + fw, ACADEMY_MAX_LIFETIME_DIAMONDS);
});

// ===========================================================================
// 2. Synthetic analytics guard (pure helper + telemetry API + tutor API + E2E)
// ===========================================================================

test('2a. isSyntheticAnalyticsRequest classifies CI, Playwright, loopback, header, and production hosts cleanly', () => {
  assert.equal(SYNTHETIC_ANALYTICS_HEADER, 'x-academy-synthetic-test');

  // Production request with empty env is NOT synthetic.
  assert.equal(isSyntheticAnalyticsRequest({ headers: { host: 'smarter.poker' } }, {}), false);
  assert.equal(
    isSyntheticAnalyticsRequest(
      { headers: { 'x-forwarded-host': 'smarter.poker', host: '127.0.0.1:3000' } },
      {},
    ),
    false,
    'reverse proxy forwarding real production host is not synthetic',
  );
  assert.equal(isSyntheticAnalyticsRequest({ headers: {} }, {}), false);
  assert.equal(isSyntheticAnalyticsRequest(null, {}), false);

  // Environment flags
  for (const env of [
    { CI: 'true' },
    { CI: '1' },
    { PLAYWRIGHT_TEST: '1' },
    { NEXT_PUBLIC_E2E_MOCK: '1' },
  ]) {
    assert.equal(
      isSyntheticAnalyticsRequest({ headers: { host: 'smarter.poker' } }, env),
      true,
      JSON.stringify(env),
    );
  }

  // Loopback & .local hosts
  for (const host of [
    'localhost',
    'localhost:3000',
    '127.0.0.1',
    '127.0.0.1:3099',
    '127.0.1.1:8080',
    '[::1]',
    '[::1]:3000',
    '::1',
    '0.0.0.0:3000',
    'dev.localhost:3000',
    'studio.local',
    '127.0.0.1:3099, smarter.poker',
  ]) {
    assert.equal(isLoopbackOrLocalHost(host), true, `expected loopback/local: ${host}`);
    assert.equal(isSyntheticAnalyticsRequest({ headers: { host } }, {}), true, host);
    assert.equal(isSyntheticAnalyticsRequest({ headers: { 'x-forwarded-host': host } }, {}), true, host);
  }
  assert.equal(isLoopbackOrLocalHost('smarter.poker'), false);
  assert.equal(isLoopbackOrLocalHost('localhost.smarter.poker'), false);

  // Explicit synthetic header (object and Fetch Headers, case-insensitive)
  assert.equal(
    isSyntheticAnalyticsRequest(
      { headers: { host: 'smarter.poker', 'x-academy-synthetic-test': '1' } },
      {},
    ),
    true,
  );
  assert.equal(
    isSyntheticAnalyticsRequest(
      { headers: { host: 'smarter.poker', 'X-Academy-Synthetic-Test': 'TRUE' } },
      {},
    ),
    true,
  );
  const fetchHeaders = new Headers({ host: 'smarter.poker', 'x-academy-synthetic-test': '1' });
  assert.equal(isSyntheticAnalyticsRequest({ headers: fetchHeaders }, {}), true);
});

test('2b. telemetry endpoint skips Supabase writes for synthetic requests while keeping validation and CI unit-test compatibility', async () => {
  const { createAcademyTelemetryHandler } = loadApiModule('pages/api/training/academy/telemetry.js');
  const inserted = [];
  const mockDb = {
    from(table) {
      return {
        async insert(row) {
          inserted.push({ table, row });
          return { error: null };
        },
      };
    },
  };

  // Production request persists cleanly.
  const prodHandler = createAcademyTelemetryHandler({
    supabase: mockDb,
    rateLimitFn: () => true,
    env: { VERCEL_ENV: 'production' },
  });
  const prodRes = makeRes();
  await prodHandler(
    { method: 'POST', headers: { host: 'smarter.poker' }, body: { eventType: 'lesson_view', lessonId: 'lesson-1-1-1' } },
    prodRes,
  );
  assert.equal(prodRes.statusCode, 200);
  assert.deepEqual(prodRes.body, { success: true, recorded: true, persisted: true });
  assert.equal(inserted.length, 1);

  // CI=true, loopback host, and explicit synthetic header all return 200 skipped and write ZERO rows.
  for (const [label, depsOverride, headers] of [
    ['CI=true', { env: { CI: 'true' } }, { host: 'smarter.poker' }],
    ['PLAYWRIGHT_TEST=1', { env: { PLAYWRIGHT_TEST: '1' } }, { host: 'smarter.poker' }],
    ['loopback host', { env: {} }, { host: '127.0.0.1:3099' }],
    ['localhost x-forwarded-host', { env: {} }, { 'x-forwarded-host': 'localhost:3000' }],
    ['synthetic header', { env: {} }, { host: 'smarter.poker', 'x-academy-synthetic-test': '1' }],
  ]) {
    const h = createAcademyTelemetryHandler({
      supabase: mockDb,
      rateLimitFn: () => true,
      ...depsOverride,
    });
    const r = makeRes();
    await h(
      { method: 'POST', headers, body: { eventType: 'reader_page_view', lessonId: 'lesson-1-1-1', result: 'page-1' } },
      r,
    );
    assert.equal(r.statusCode, 200, label);
    assert.deepEqual(r.body, { success: true, skipped: 'synthetic' }, label);
  }
  assert.equal(inserted.length, 1, 'no synthetic telemetry row may touch Supabase');

  // Validation still rejects PII even on synthetic requests.
  const piiRes = makeRes();
  await prodHandler(
    {
      method: 'POST',
      headers: { host: '127.0.0.1:3099', 'x-academy-synthetic-test': '1' },
      body: { eventType: 'lesson_view', email: 'bad@example.com' },
    },
    piiRes,
  );
  assert.equal(piiRes.statusCode, 400);

  // A preview deployment is not CI and not loopback, and it holds the real key: it stores nothing.
  for (const env of [{ VERCEL_ENV: 'preview' }, { VERCEL_ENV: 'development' }, {}]) {
    const previewRes = makeRes();
    await createAcademyTelemetryHandler({ supabase: mockDb, rateLimitFn: () => true, env })(
      { method: 'POST', headers: { host: 'world-hub-git-branch.vercel.app' }, body: { eventType: 'lesson_view', lessonId: 'lesson-1-1-1' } },
      previewRes,
    );
    assert.equal(previewRes.statusCode, 200);
    assert.deepEqual(previewRes.body, { success: true, recorded: true, persisted: false });
  }
  assert.equal(inserted.length, 1, 'only the production site stores a funnel row');

  // Existing unit-test ergonomics: injecting deps.supabase without deps.env still works under process.env.CI=true.
  // The row is stored only on the production site, so this block says it is one.
  const prevCi = process.env.CI;
  const prevVercelEnv = process.env.VERCEL_ENV;
  process.env.CI = 'true';
  process.env.VERCEL_ENV = 'production';
  try {
    const unitTestHandler = createAcademyTelemetryHandler({
      supabase: mockDb,
      rateLimitFn: () => true,
    });
    const utRes = makeRes();
    await unitTestHandler(
      { method: 'POST', headers: {}, body: { eventType: 'lesson_view', lessonId: 'lesson-1-1-2' } },
      utRes,
    );
    assert.equal(utRes.statusCode, 200);
    assert.equal(utRes.body.persisted, true);
    assert.equal(inserted.length, 2);
  } finally {
    if (prevCi === undefined) delete process.env.CI;
    else process.env.CI = prevCi;
    if (prevVercelEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = prevVercelEnv;
  }
});

test('2c. tutor endpoint returns real answers for synthetic requests without inserting into academy_page_questions', async () => {
  const { default: tutorHandler } = loadApiModule('pages/api/training/academy/tutor.js');
  const inserted = [];
  const deferred = [];
  const mockDb = {
    from(table) {
      return {
        async insert(row) {
          inserted.push({ table, row });
          return { error: null };
        },
      };
    },
  };

  // Real production request logs the question and returns the beginner answer.
  const prodRes = makeRes();
  await tutorHandler(
    {
      method: 'POST',
      headers: { host: 'smarter.poker' },
      body: { question: 'Explain this page like I am brand new', lessonId: 'lesson-1-1-1', pageIndex: 0 },
    },
    prodRes,
    { supabase: mockDb, env: {}, defer: (p) => deferred.push(p) },
  );
  await Promise.all(deferred);
  assert.equal(prodRes.statusCode, 200);
  assert.equal(prodRes.body.success, true);
  assert.match(prodRes.body.reply, /This Page In Plain Words/);
  assert.equal(inserted.length, 1);

  // Synthetic requests still get the exact real beginner answer, but write ZERO rows.
  for (const [label, env, headers] of [
    ['CI=true', { CI: 'true' }, { host: 'smarter.poker' }],
    ['loopback host', {}, { host: '127.0.0.1:3099' }],
    ['synthetic header', {}, { host: 'smarter.poker', 'x-academy-synthetic-test': '1' }],
  ]) {
    const synRes = makeRes();
    const synDeferred = [];
    await tutorHandler(
      {
        method: 'POST',
        headers,
        body: { question: 'Explain this page like I am brand new', lessonId: 'lesson-1-1-1', pageIndex: 0 },
      },
      synRes,
      { supabase: mockDb, env, defer: (p) => synDeferred.push(p) },
    );
    await Promise.all(synDeferred);
    assert.equal(synRes.statusCode, 200, label);
    assert.equal(synRes.body.success, true, label);
    assert.match(synRes.body.reply, /This Page In Plain Words/, label);
    assert.equal(synDeferred.length, 0, `${label} must not queue a page question insert`);
  }
  assert.equal(inserted.length, 1, 'no synthetic tutor question may touch Supabase');
});

test('2d. all four Academy Playwright specs tag telemetry and tutor requests with the synthetic header', () => {
  for (const spec of [
    'e2e/training-poker-academy.spec.ts',
    'e2e/academy-mobile-devices.spec.ts',
    'e2e/012-academy-home-first-step.spec.ts',
    'e2e/training-poker-academy-mobile-webkit.spec.ts',
  ]) {
    const src = read(spec);
    assert.match(src, /x-academy-synthetic-test/, `${spec} must tag synthetic requests`);
    assert.match(src, /telemetry\|tutor/, `${spec} must guard both telemetry and tutor routes`);
  }
});

// ===========================================================================
// 3. Privacy scrubbing (@handles) and bounded 90-day retention pruning
// ===========================================================================

test('3a. scrubQuestionText strips @handles cleanly without breaking emails, links, or poker terms', () => {
  const { scrubQuestionText } = pageQuestionLogMod;
  assert.equal(scrubQuestionText('@poker_pro what is a kicker?'), '[handle] what is a kicker?');
  assert.equal(scrubQuestionText('tell @first.last and @user-42 to fold'), 'tell [handle] and [handle] to fold');
  assert.equal(scrubQuestionText('reach me at alice.smith@poker.io or @alice_smith'), 'reach me at [email] or [handle]');
  assert.equal(scrubQuestionText('check https://mastodon.social/@hero/123 and @villain'), 'check [link] and [handle]');
  assert.equal(scrubQuestionText('follow @dan_123.'), 'follow [handle].');
  assert.equal(scrubQuestionText('at 1/2 NLH ($1/$2 @ 100bb), is 3-betting AKs good?'), 'at 1/2 NLH ($1/$2 @ 100bb), is 3-betting AKs good?');
  assert.equal(scrubQuestionText('ignore single-char @a and midword A@K'), 'ignore single-char @a and midword A@K');
});

test('3b. pruneOldPageQuestions enforces bounded batching (<=100 IDs per .in()) and handles errors safely', async () => {
  const { pruneOldPageQuestions, PRUNE_ID_CHUNK } = pageQuestionLogMod;
  assert.equal(PRUNE_ID_CHUNK, 100);

  const now = Date.parse('2026-12-12T00:00:00Z');
  const rows = [];
  for (let i = 1; i <= 250; i += 1) {
    rows.push({ id: i, created_at: '2026-08-01T00:00:00Z' });
  }
  rows.push({ id: 999, created_at: '2026-12-10T00:00:00Z' });

  const inSizes = [];
  const fakeSb = {
    from(table) {
      assert.equal(table, 'academy_page_questions');
      let op = 'select';
      let cutoff = null;
      let limitN = null;
      let ids = null;
      const run = async () => {
        if (op === 'select') {
          const matched = rows.filter((r) => r.created_at < cutoff).slice(0, limitN);
          return { data: matched.map((r) => ({ id: r.id })), error: null };
        }
        inSizes.push(ids.length);
        const removed = [];
        for (let i = rows.length - 1; i >= 0; i -= 1) {
          if (ids.includes(rows[i].id)) {
            removed.push({ id: rows[i].id });
            rows.splice(i, 1);
          }
        }
        return { data: removed, error: null };
      };
      const api = {
        select: () => api,
        delete: () => { op = 'delete'; return api; },
        lt: (_c, v) => { cutoff = v; return api; },
        order: () => api,
        limit: (n) => { limitN = n; return api; },
        in: (_c, list) => { ids = list; return api; },
        then: (res, rej) => run().then(res, rej),
      };
      return api;
    },
  };

  const out = await pruneOldPageQuestions(fakeSb, { now, batchLimit: 250 });
  assert.equal(out.ok, true);
  assert.equal(out.deleted, 250);
  assert.equal(out.truncated, true);
  assert.deepEqual(inSizes, [100, 100, 50]);
  assert.deepEqual(rows.map((r) => r.id), [999]);

  // Error & null client never throw.
  assert.equal((await pruneOldPageQuestions(null)).ok, false);
  const broken = {
    from: () => ({
      select: () => ({
        lt: () => ({
          order: () => ({
            limit: async () => ({ data: null, error: { code: '42501', message: 'denied' } }),
          }),
        }),
      }),
    }),
  };
  const failed = await pruneOldPageQuestions(broken, { now });
  assert.equal(failed.ok, false);
  assert.equal(failed.deleted, 0);
});

test('3c. retentionReminderRunner prunes 90-day page questions during evening runs and skips outside window or on dryRun', async () => {
  // 19:17 America/Chicago on 2026-12-11 (inside evening window)
  const EVENING = new Date('2026-12-12T01:17:00Z');
  // 12:17 America/Chicago on 2026-12-11 (outside evening window)
  const NOON = new Date('2026-12-11T18:17:00Z');

  function makeRunnerDb(initialQuestions) {
    const questions = [...initialQuestions];
    const deleteCalls = [];
    return {
      questions,
      deleteCalls,
      from(table) {
        let op = 'select';
        let cutoff = null;
        let limitN = null;
        let inIds = null;
        const run = async () => {
          if (table !== 'academy_page_questions') return { data: [], error: null };
          if (op === 'select') {
            const matched = questions.filter((q) => q.created_at < cutoff).slice(0, limitN);
            return { data: matched.map((q) => ({ id: q.id })), error: null };
          }
          deleteCalls.push([...inIds]);
          const removed = [];
          for (let i = questions.length - 1; i >= 0; i -= 1) {
            if (inIds.includes(questions[i].id)) {
              removed.push({ id: questions[i].id });
              questions.splice(i, 1);
            }
          }
          return { data: removed, error: null };
        };
        const api = {
          select: () => api,
          delete: () => { op = 'delete'; return api; },
          eq: () => api,
          gt: () => api,
          gte: () => api,
          lt: (_c, v) => { cutoff = v; return api; },
          lte: () => api,
          is: () => api,
          in: (_c, list) => { inIds = list; return api; },
          order: () => api,
          limit: (n) => { limitN = n; return api; },
          range: () => api,
          then: (res, rej) => run().then(res, rej),
        };
        return api;
      },
    };
  }

  const seedRows = [
    { id: 10, created_at: '2026-08-01T00:00:00Z' },
    { id: 11, created_at: '2026-12-10T00:00:00Z' },
  ];

  // Outside evening window -> does not prune.
  const noonDb = makeRunnerDb(seedRows);
  await runAcademyRetentionReminders(noonDb, { notify: async () => ({ ok: true }), now: NOON });
  assert.equal(noonDb.questions.length, 2);
  assert.equal(noonDb.deleteCalls.length, 0);

  // dryRun -> does not prune.
  const dryDb = makeRunnerDb(seedRows);
  await runAcademyRetentionReminders(dryDb, { now: EVENING, dryRun: true });
  assert.equal(dryDb.questions.length, 2);
  assert.equal(dryDb.deleteCalls.length, 0);

  // Evening live run -> prunes expired question, keeps recent question.
  const liveDb = makeRunnerDb(seedRows);
  const summary = await runAcademyRetentionReminders(liveDb, {
    notify: async () => ({ ok: true }),
    now: EVENING,
  });
  assert.equal(summary.prunedPageQuestions, 1);
  assert.deepEqual(liveDb.questions.map((q) => q.id), [11]);
});
