import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_BASE_URL,
  MESSENGER_ROUTE,
  evaluateClientCrashRegression,
  evaluateCriticalCronHealth,
  evaluateHealthCheck,
  evaluatePostDeploySlo,
  evaluateRouteCheck,
  loadCriticalJobs,
  normalizeCronJobName,
  parseArgs,
  parseCriticalJobsFromDispatcher,
  runPostDeploySlo,
} from '../scripts/ci/check-post-deploy-slo.mjs';

const execFileAsync = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT_PATH = path.join(ROOT, 'scripts/ci/check-post-deploy-slo.mjs');
const SHA_GOOD = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2';
const SHA_OTHER = 'f0e1d2c3b4a5f0e1d2c3b4a5f0e1d2c3b4a5f0e1';

test('evaluateHealthCheck passes on HTTP 200 status ok with matching full or short SHA', () => {
  const full = evaluateHealthCheck({
    httpStatus: 200,
    body: { status: 'ok', commitSha: SHA_GOOD, version: SHA_GOOD },
    expectedSha: SHA_GOOD,
  });
  assert.equal(full.ok, true);
  assert.equal(full.shaMatch, true);
  assert.equal(full.observedSha, SHA_GOOD);

  const prefix = evaluateHealthCheck({
    httpStatus: 200,
    body: { status: 'ok', commitSha: SHA_GOOD },
    expectedSha: SHA_GOOD.slice(0, 8),
  });
  assert.equal(prefix.ok, true);
  assert.equal(prefix.shaMatch, true);

  const noExpected = evaluateHealthCheck({
    httpStatus: 200,
    body: { status: 'ok', version: SHA_GOOD },
  });
  assert.equal(noExpected.ok, true);
  assert.equal(noExpected.shaMatch, null);
});

test('evaluateHealthCheck fails on SHA mismatch, non-200 HTTP, degraded status, or network error', () => {
  const mismatch = evaluateHealthCheck({
    httpStatus: 200,
    body: { status: 'ok', commitSha: SHA_OTHER },
    expectedSha: SHA_GOOD,
  });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.shaMatch, false);
  assert.match(mismatch.reason, /Commit SHA mismatch/);

  const localSha = evaluateHealthCheck({
    httpStatus: 200,
    body: { status: 'ok', commitSha: 'local' },
    expectedSha: SHA_GOOD,
  });
  assert.equal(localSha.ok, false);
  assert.equal(localSha.shaMatch, false);

  const http500 = evaluateHealthCheck({
    httpStatus: 500,
    body: { status: 'ok', commitSha: SHA_GOOD },
    expectedSha: SHA_GOOD,
  });
  assert.equal(http500.ok, false);
  assert.match(http500.reason, /HTTP 500/);

  const degraded = evaluateHealthCheck({
    httpStatus: 200,
    body: { status: 'degraded', commitSha: SHA_GOOD },
    expectedSha: SHA_GOOD,
  });
  assert.equal(degraded.ok, false);
  assert.match(degraded.reason, /degraded/);

  const netErr = evaluateHealthCheck({
    expectedSha: SHA_GOOD,
    error: new Error('ECONNREFUSED'),
  });
  assert.equal(netErr.ok, false);
  assert.match(netErr.reason, /ECONNREFUSED/);
});

test('evaluateRouteCheck passes on HTTP 200 messenger SSR and fails on HTTP 500 or Next /_error', () => {
  const ok = evaluateRouteCheck({
    route: MESSENGER_ROUTE,
    httpStatus: 200,
    contentType: 'text/html; charset=utf-8',
    bodySnippet: '<html><script id="__NEXT_DATA__">{"page":"/hub/messenger"}</script></html>',
  });
  assert.equal(ok.ok, true);

  const http500 = evaluateRouteCheck({
    route: MESSENGER_ROUTE,
    httpStatus: 500,
    bodySnippet: 'Internal Server Error',
  });
  assert.equal(http500.ok, false);
  assert.match(http500.reason, /HTTP 500/);

  const maskedError = evaluateRouteCheck({
    route: MESSENGER_ROUTE,
    httpStatus: 200,
    bodySnippet: '<script id="__NEXT_DATA__">{"page":"/_error","err":{"statusCode":500}}</script>',
  });
  assert.equal(maskedError.ok, false);
  assert.match(maskedError.reason, /\/_error/);
});

test('evaluateClientCrashRegression fails on any crash at/after --since and passes when none exist', () => {
  const since = '2026-12-16T22:00:00.000Z';

  const clean = evaluateClientCrashRegression({ crashes: [], since });
  assert.equal(clean.ok, true);
  assert.equal(clean.crashCount, 0);

  const olderOnly = evaluateClientCrashRegression({
    crashes: [{ id: 10, created_at: '2026-12-16T21:59:59.000Z', route: '/hub/messenger', message: 'old crash' }],
    since,
  });
  assert.equal(olderOnly.ok, true);
  assert.equal(olderOnly.crashCount, 0);

  const regression = evaluateClientCrashRegression({
    crashes: [{
      id: 11,
      created_at: '2026-12-16T22:01:00.000Z',
      route: '/hub/messenger',
      section: 'Messenger',
      error_name: 'ReferenceError',
      message: 'Cannot access X before initialization',
      build_sha: SHA_GOOD,
    }],
    since,
  });
  assert.equal(regression.ok, false);
  assert.equal(regression.crashCount, 1);
  assert.equal(regression.crashes[0].route, '/hub/messenger');
  assert.match(regression.reason, /1 new client_crash_log/);

  const queryError = evaluateClientCrashRegression({ since, error: new Error('HTTP 503') });
  assert.equal(queryError.ok, false);
  assert.match(queryError.reason, /HTTP 503/);
});

test('evaluateCriticalCronHealth detects consecutive critical cron failures while respecting thresholds and recoveries', () => {
  const criticalJobs = {
    '/cron/table-socket-probe': 3,
    '/internal/login-bridge-probe': 2,
    '/cron/signup-welcome-back': 2,
  };

  // Single transient failure below threshold passes; older errors before a newer success pass;
  // leading in-flight 'running' row is ignored.
  const healthy = evaluateCriticalCronHealth({
    criticalJobs,
    rows: [
      { id: 10, job_name: '/cron/table-socket-probe', status: 'error', started_at: '2026-12-16T22:10:00Z' },
      { id: 9, job_name: '/cron/table-socket-probe', status: 'error', started_at: '2026-12-16T22:05:00Z' },
      { id: 8, job_name: '/cron/table-socket-probe', status: 'success', started_at: '2026-12-16T22:00:00Z' },
      { id: 7, job_name: '/commander/internal/login-bridge-probe', status: 'running', started_at: '2026-12-16T22:12:00Z' },
      { id: 6, job_name: '/commander/internal/login-bridge-probe', status: 'success', started_at: '2026-12-16T21:22:00Z' },
      { id: 5, job_name: '/commander/internal/login-bridge-probe', status: 'error', started_at: '2026-12-16T20:22:00Z' },
      { id: 4, job_name: '/commander/internal/login-bridge-probe', status: 'error', started_at: '2026-12-16T19:22:00Z' },
    ],
  });
  assert.equal(healthy.ok, true);
  assert.deepEqual(healthy.failingJobs, []);

  // Two consecutive failures on /commander/internal/login-bridge-probe (threshold 2) fails,
  // even if a new 'running' attempt just started at the head.
  const failing = evaluateCriticalCronHealth({
    criticalJobs,
    rows: [
      { id: 22, job_name: '/commander/internal/login-bridge-probe', status: 'running', started_at: '2026-12-16T22:22:00Z' },
      { id: 21, job_name: '/commander/internal/login-bridge-probe', status: 'error', started_at: '2026-12-16T21:22:00Z', error: '503 timeout' },
      { id: 20, job_name: '/commander/internal/login-bridge-probe', status: 'failed', started_at: '2026-12-16T20:22:00Z', error: '500' },
      { id: 19, job_name: '/commander/internal/login-bridge-probe', status: 'success', started_at: '2026-12-16T19:22:00Z' },
    ],
  });
  assert.equal(failing.ok, false);
  assert.equal(failing.failingJobs.length, 1);
  assert.equal(failing.failingJobs[0].job_name, '/internal/login-bridge-probe');
  assert.equal(failing.failingJobs[0].consecutive_failures, 2);
  assert.equal(failing.failingJobs[0].threshold, 2);
  assert.match(failing.reason, /\/internal\/login-bridge-probe/);
});

test('runPostDeploySlo executes full synthetic + optional Supabase checks end-to-end with mocked fetch', async () => {
  const since = '2026-12-16T22:00:00.000Z';
  const urlsSeen = [];
  const makeFetch = ({
    healthStatus = 200,
    healthBody = { status: 'ok', commitSha: SHA_GOOD },
    messengerStatus = 200,
    crashes = [],
    cronRows = [{ id: 1, job_name: '/cron/signup-welcome-back', status: 'success', started_at: '2026-12-16T22:05:00Z' }],
  } = {}) => async (url) => {
    urlsSeen.push(url);
    if (url.endsWith('/api/health')) {
      return { ok: healthStatus === 200, status: healthStatus, json: async () => healthBody };
    }
    if (url.endsWith('/hub/messenger')) {
      return {
        ok: messengerStatus === 200,
        status: messengerStatus,
        headers: { get: () => 'text/html; charset=utf-8' },
        text: async () => '<html>{"page":"/hub/messenger"}</html>',
      };
    }
    if (url.includes('/rest/v1/client_crash_log')) {
      return { ok: true, status: 200, json: async () => crashes };
    }
    if (url.includes('/rest/v1/cron_execution_log')) {
      return { ok: true, status: 200, json: async () => cronRows };
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  // 1. Healthy pass with Supabase SLO summary enabled.
  const pass = await runPostDeploySlo({
    baseUrl: 'https://smarter.poker',
    expectedSha: SHA_GOOD,
    since,
    supabaseUrl: 'https://test.supabase.co',
    supabaseServiceRoleKey: 'test-key-never-printed',
    criticalJobs: { '/cron/signup-welcome-back': 2 },
    fetchImpl: makeFetch(),
  });
  assert.equal(pass.ok, true);
  assert.equal(pass.supabaseChecked, true);
  assert.equal(pass.failures.length, 0);
  assert.ok(urlsSeen.some((u) => u.includes('/rest/v1/client_crash_log')));
  assert.ok(urlsSeen.some((u) => u.includes('/rest/v1/cron_execution_log')));

  // 2. SHA mismatch fails.
  const shaFail = await runPostDeploySlo({
    baseUrl: 'https://smarter.poker',
    expectedSha: SHA_GOOD,
    fetchImpl: makeFetch({ healthBody: { status: 'ok', commitSha: SHA_OTHER } }),
  });
  assert.equal(shaFail.ok, false);
  assert.equal(shaFail.supabaseChecked, false);
  assert.equal(shaFail.failures[0].name, 'api_health');

  // 3. Messenger HTTP 500 fails.
  const messengerFail = await runPostDeploySlo({
    baseUrl: 'https://smarter.poker',
    expectedSha: SHA_GOOD,
    fetchImpl: makeFetch({ messengerStatus: 500 }),
  });
  assert.equal(messengerFail.ok, false);
  assert.equal(messengerFail.failures[0].name, 'route:/hub/messenger');

  // 4. Client crash regression fails.
  const crashFail = await runPostDeploySlo({
    baseUrl: 'https://smarter.poker',
    expectedSha: SHA_GOOD,
    since,
    supabaseUrl: 'https://test.supabase.co',
    supabaseServiceRoleKey: 'test-key-never-printed',
    criticalJobs: { '/cron/signup-welcome-back': 2 },
    fetchImpl: makeFetch({
      crashes: [{ id: 99, created_at: '2026-12-16T22:02:00.000Z', route: '/hub/messenger', message: 'crash' }],
    }),
  });
  assert.equal(crashFail.ok, false);
  assert.equal(crashFail.failures[0].name, 'supabase_client_crash_log');

  // 5. Critical cron consecutive failure fails.
  const cronFail = await runPostDeploySlo({
    baseUrl: 'https://smarter.poker',
    expectedSha: SHA_GOOD,
    since,
    supabaseUrl: 'https://test.supabase.co',
    supabaseServiceRoleKey: 'test-key-never-printed',
    criticalJobs: { '/cron/signup-welcome-back': 2 },
    fetchImpl: makeFetch({
      cronRows: [
        { id: 2, job_name: '/cron/signup-welcome-back', status: 'error', started_at: '2026-12-16T22:05:00Z' },
        { id: 1, job_name: '/cron/signup-welcome-back', status: 'error', started_at: '2026-12-16T21:05:00Z' },
      ],
    }),
  });
  assert.equal(cronFail.ok, false);
  assert.equal(cronFail.failures[0].name, 'supabase_critical_crons');

  // 6. --require-supabase fails closed when Supabase secrets are missing.
  const missingSb = await runPostDeploySlo({
    baseUrl: 'https://smarter.poker',
    expectedSha: SHA_GOOD,
    requireSupabase: true,
    fetchImpl: makeFetch(),
  });
  assert.equal(missingSb.ok, false);
  assert.equal(missingSb.failures[0].name, 'supabase_client_crash_log');
});

test('parseArgs, real OpenClaw CRITICAL_JOBS parsing, package.json verify:slo wiring, and secret hygiene', () => {
  const parsed = parseArgs(
    ['--base-url', 'https://smarter.poker/', '--expected-sha=' + SHA_GOOD, '--since', '2026-12-16T22:00:00Z', '--json'],
    { SUPABASE_URL: 'https://proj.supabase.co/', SUPABASE_SERVICE_ROLE_KEY: 'secret-token' },
  );
  assert.equal(parsed.baseUrl, DEFAULT_BASE_URL);
  assert.equal(parsed.expectedSha, SHA_GOOD);
  assert.equal(parsed.since, '2026-12-16T22:00:00.000Z');
  assert.equal(parsed.json, true);
  assert.equal(parsed.supabaseUrl, 'https://proj.supabase.co');
  assert.throws(() => parseArgs(['--since', 'not-a-date'], {}), /Invalid --since/);
  assert.throws(() => parseArgs(['--base-url', 'ftp://bad'], {}), /Invalid --base-url/);
  assert.throws(() => parseArgs(['--unknown-flag'], {}), /Unknown argument/);

  const realJobs = loadCriticalJobs();
  assert.ok(Object.keys(realJobs).length >= 10, 'must parse real CRITICAL_JOBS from openclaw-cron-dispatcher.py');
  assert.equal(realJobs['/cron/table-socket-probe'], 3);
  assert.equal(realJobs['/internal/login-bridge-probe'], 2);
  assert.equal(normalizeCronJobName('/commander/internal/login-bridge-probe'), '/internal/login-bridge-probe');

  const syntheticParsed = parseCriticalJobsFromDispatcher(`
CRITICAL_JOBS = {
    '/api/cron/foo': 2, # comment
    '/api/internal/bar': 4,
}
`);
  assert.deepEqual(syntheticParsed, { '/cron/foo': 2, '/internal/bar': 4 });

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts['verify:slo'], 'node scripts/ci/check-post-deploy-slo.mjs');

  const agg = evaluatePostDeploySlo({
    healthCheck: { name: 'api_health', ok: true },
    routeChecks: [{ name: 'route:/hub/messenger', ok: true }],
  });
  assert.equal(agg.ok, true);
  assert.equal(agg.supabaseChecked, false);
});

test('CLI exits 0 on healthy pass, 1 on SLO failure, 2 on bad args, and never prints secrets', async (t) => {
  const secretSentinel = 'super-secret-service-role-sentinel-value';
  let mode = 'healthy';
  const server = http.createServer((req, res) => {
    if (req.url === '/api/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', commitSha: mode === 'sha_mismatch' ? SHA_OTHER : SHA_GOOD }));
      return;
    }
    if (req.url === '/hub/messenger') {
      res.writeHead(mode === 'messenger_500' ? 500 : 200, { 'Content-Type': 'text/html' });
      res.end(mode === 'messenger_500' ? 'Server Error' : '<html>{"page":"/hub/messenger"}</html>');
      return;
    }
    res.writeHead(404);
    res.end('Not Found');
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const cleanEnv = { PATH: process.env.PATH, TMPDIR: process.env.TMPDIR };

  const passRes = await execFileAsync(process.execPath, [
    SCRIPT_PATH, '--base-url', baseUrl, '--expected-sha', SHA_GOOD, '--json',
  ], { env: cleanEnv });
  const passJson = JSON.parse(passRes.stdout);
  assert.equal(passJson.ok, true);
  assert.equal(passJson.supabaseChecked, false);

  mode = 'sha_mismatch';
  await assert.rejects(
    execFileAsync(process.execPath, [SCRIPT_PATH, '--base-url', baseUrl, '--expected-sha', SHA_GOOD], {
      env: { ...cleanEnv, SUPABASE_SERVICE_ROLE_KEY: secretSentinel },
    }),
    (err) => {
      assert.equal(err.code, 1);
      assert.match(err.stdout, /SLO_VERIFIED:false/);
      assert.ok(!err.stdout.includes(secretSentinel) && !err.stderr.includes(secretSentinel));
      return true;
    },
  );

  await assert.rejects(
    execFileAsync(process.execPath, [SCRIPT_PATH, '--since', 'not-a-timestamp'], { env: cleanEnv }),
    (err) => {
      assert.equal(err.code, 2);
      assert.match(err.stderr, /Invalid --since/);
      return true;
    },
  );
});
