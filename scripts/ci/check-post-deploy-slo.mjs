#!/usr/bin/env node
/**
 * Post-Deploy Synthetic SLO Verification Gate
 * ---------------------------------------------------------------------------
 * Verifies production readiness immediately after a World Hub deployment:
 *   1. GET <baseUrl>/api/health returns HTTP 200, status === 'ok', and matches
 *      --expected-sha when provided.
 *   2. GET <baseUrl>/hub/messenger returns HTTP 200 without an SSR /_error
 *      payload (regression guard for the 2026-12-15 messenger crash).
 *   3. Optional read-only Supabase SLO summary check (enabled automatically
 *      when SUPABASE_URL / NEXT_PUBLIC_SUPABASE_URL and
 *      SUPABASE_SERVICE_ROLE_KEY are provided via environment secrets; never
 *      hardcoded or logged):
 *        - fails if any new public.client_crash_log row appeared at/after
 *          --since;
 *        - fails if any critical OpenClaw cron in public.cron_execution_log
 *          failed consecutively (reaching its CRITICAL_JOBS threshold).
 *
 * Pure evaluator functions are exported so unit tests can verify every
 * pass/fail branch deterministically without network access.
 *
 * Usage:
 *   node scripts/ci/check-post-deploy-slo.mjs [options]
 *   npm run verify:slo -- --base-url https://smarter.poker --expected-sha <sha>
 *
 * Options:
 *   --base-url <url>                      Target origin (default: https://smarter.poker)
 *   --url <url>                           Alias for --base-url
 *   --expected-sha <sha>                  Commit SHA expected on /api/health
 *   --since <iso>                         ISO-8601 UTC floor for client_crash_log
 *                                         (default: 15 minutes before now)
 *   --timeout-ms <ms>                     Per-request timeout (default: 10000)
 *   --min-consecutive-cron-failures <n>   Fallback consecutive failure threshold (default: 2)
 *   --require-supabase                    Fail instead of skipping if Supabase env is absent
 *   --json                                Print structured JSON result to stdout
 *
 * Exit codes:
 *   0 = all checks passed
 *   1 = one or more SLO checks failed
 *   2 = invalid CLI arguments or script error
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_BASE_URL = 'https://smarter.poker';
export const MESSENGER_ROUTE = '/hub/messenger';
export const DEFAULT_TIMEOUT_MS = 10_000;
export const MAX_TIMEOUT_MS = 60_000;
export const DEFAULT_SINCE_LOOKBACK_MS = 15 * 60_000;
export const DEFAULT_CRON_CONSECUTIVE_FAILURES = 2;

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DEFAULT_DISPATCHER_PATH = path.join(REPO_ROOT, 'scripts', 'openclaw-cron-dispatcher.py');
const HEX_SHA_RE = /^[0-9a-f]{7,40}$/i;

function normalizeHexSha(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().toLowerCase();
  return HEX_SHA_RE.test(trimmed) ? trimmed : null;
}

export function normalizeCronJobName(name) {
  if (typeof name !== 'string') return '';
  let normalized = name.trim();
  if (normalized.startsWith('/api/')) normalized = normalized.slice(4);
  if (normalized.startsWith('/commander/internal/')) {
    normalized = normalized.slice('/commander'.length);
  }
  return normalized;
}

/**
 * Parse CRITICAL_JOBS = { '/api/...': threshold, ... } from
 * scripts/openclaw-cron-dispatcher.py without executing Python.
 */
export function parseCriticalJobsFromDispatcher(source) {
  if (typeof source !== 'string' || !source.trim()) return {};
  const startMatch = source.match(/^CRITICAL_JOBS\s*=\s*\{/m);
  if (!startMatch || startMatch.index === undefined) return {};
  const openIdx = source.indexOf('{', startMatch.index);
  let depth = 0;
  let endIdx = -1;
  for (let i = openIdx; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) {
        endIdx = i;
        break;
      }
    }
  }
  if (endIdx === -1) return {};
  const block = source.slice(openIdx + 1, endIdx);
  const jobs = {};
  for (const rawLine of block.split('\n')) {
    const code = rawLine.split('#')[0];
    const m = code.match(/['"]([^'"]+)['"]\s*:\s*(\d+)/);
    if (!m) continue;
    const jobName = normalizeCronJobName(m[1]);
    const threshold = Number.parseInt(m[2], 10);
    if (jobName && Number.isSafeInteger(threshold) && threshold >= 1) {
      jobs[jobName] = threshold;
    }
  }
  return jobs;
}

export function loadCriticalJobs(dispatcherPath = DEFAULT_DISPATCHER_PATH) {
  if (!fs.existsSync(dispatcherPath)) return {};
  const src = fs.readFileSync(dispatcherPath, 'utf8');
  return parseCriticalJobsFromDispatcher(src);
}

/**
 * Parse CLI flags and environment configuration (never logs or echoes secrets).
 */
export function parseArgs(argv = [], env = process.env) {
  const args = Array.isArray(argv) ? argv : [];
  const takeValue = (idx, flag) => {
    const token = args[idx];
    const eq = token.indexOf('=');
    if (eq !== -1) return { value: token.slice(eq + 1), nextIdx: idx };
    const next = args[idx + 1];
    if (next === undefined || next.startsWith('--')) {
      throw new Error(`Missing value for ${flag}`);
    }
    return { value: next, nextIdx: idx + 1 };
  };

  let baseUrl = DEFAULT_BASE_URL;
  let expectedSha = null;
  let since = null;
  let timeoutMs = DEFAULT_TIMEOUT_MS;
  let defaultCronThreshold = DEFAULT_CRON_CONSECUTIVE_FAILURES;
  let requireSupabase = false;
  let json = false;

  for (let i = 0; i < args.length; i += 1) {
    const token = args[i];
    if (token === '--') continue;
    if (token === '--json') {
      json = true;
    } else if (token === '--require-supabase') {
      requireSupabase = true;
    } else if (token === '--base-url' || token.startsWith('--base-url=') || token === '--url' || token.startsWith('--url=')) {
      const { value, nextIdx } = takeValue(i, '--base-url');
      baseUrl = value.trim().replace(/\/+$/, '');
      i = nextIdx;
    } else if (token === '--expected-sha' || token.startsWith('--expected-sha=')) {
      const { value, nextIdx } = takeValue(i, '--expected-sha');
      expectedSha = value.trim() || null;
      i = nextIdx;
    } else if (token === '--since' || token.startsWith('--since=')) {
      const { value, nextIdx } = takeValue(i, '--since');
      const parsed = Date.parse(value.trim());
      if (!Number.isFinite(parsed)) {
        throw new Error(`Invalid --since ISO timestamp: "${value}"`);
      }
      since = new Date(parsed).toISOString();
      i = nextIdx;
    } else if (token === '--timeout-ms' || token.startsWith('--timeout-ms=')) {
      const { value, nextIdx } = takeValue(i, '--timeout-ms');
      const parsed = Number.parseInt(value, 10);
      if (!Number.isSafeInteger(parsed) || parsed < 100 || parsed > MAX_TIMEOUT_MS) {
        throw new Error(`Invalid --timeout-ms (expected 100..${MAX_TIMEOUT_MS}): "${value}"`);
      }
      timeoutMs = parsed;
      i = nextIdx;
    } else if (
      token === '--min-consecutive-cron-failures'
      || token.startsWith('--min-consecutive-cron-failures=')
    ) {
      const { value, nextIdx } = takeValue(i, '--min-consecutive-cron-failures');
      const parsed = Number.parseInt(value, 10);
      if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 20) {
        throw new Error(`Invalid --min-consecutive-cron-failures (expected 1..20): "${value}"`);
      }
      defaultCronThreshold = parsed;
      i = nextIdx;
    } else {
      throw new Error(`Unknown argument: "${token}"`);
    }
  }

  if (!/^https?:\/\/[^/\s]+/i.test(baseUrl)) {
    throw new Error(`Invalid --base-url: "${baseUrl}"`);
  }

  const supabaseUrl = String(env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '') || null;
  const supabaseServiceRoleKey = String(env.SUPABASE_SERVICE_ROLE_KEY || '').trim() || null;

  return {
    baseUrl,
    expectedSha,
    since,
    timeoutMs,
    defaultCronThreshold,
    requireSupabase,
    json,
    supabaseUrl,
    supabaseServiceRoleKey,
  };
}

/**
 * Pure evaluator for GET <baseUrl>/api/health.
 */
export function evaluateHealthCheck({ httpStatus = null, body = null, expectedSha = null, error = null } = {}) {
  const base = {
    name: 'api_health',
    ok: false,
    httpStatus,
    status: body && typeof body === 'object' ? (body.status ?? null) : null,
    observedSha: null,
    expectedSha: expectedSha || null,
    shaMatch: expectedSha ? false : null,
    reason: null,
  };

  if (error) {
    return { ...base, reason: `GET /api/health failed: ${String(error?.message || error)}` };
  }
  if (httpStatus !== 200) {
    return { ...base, reason: `GET /api/health returned HTTP ${httpStatus} (expected 200)` };
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ...base, reason: 'GET /api/health returned non-object JSON payload' };
  }
  const observedRaw = (typeof body.commitSha === 'string' && body.commitSha.trim())
    || (typeof body.version === 'string' && body.version.trim())
    || null;
  base.observedSha = observedRaw;

  if (body.status !== 'ok') {
    return { ...base, reason: `GET /api/health reported status "${String(body.status)}" (expected "ok")` };
  }

  if (expectedSha) {
    const normExpected = normalizeHexSha(expectedSha);
    const normObserved = normalizeHexSha(observedRaw);
    if (!normExpected) {
      return { ...base, shaMatch: false, reason: `Expected SHA "${expectedSha}" is not a valid hex commit SHA` };
    }
    if (!normObserved) {
      return {
        ...base,
        shaMatch: false,
        reason: `Commit SHA mismatch: expected "${expectedSha}", /api/health reported "${String(observedRaw)}"`,
      };
    }
    // Full 40-char expected SHA requires exact equality; shorter prefix (>=7)
    // matches an observed SHA that starts with that prefix.
    const matched = normExpected.length === 40
      ? normObserved === normExpected
      : (normObserved === normExpected || normObserved.startsWith(normExpected));
    if (!matched) {
      return {
        ...base,
        shaMatch: false,
        reason: `Commit SHA mismatch: expected "${expectedSha}", observed "${observedRaw}"`,
      };
    }
    base.shaMatch = true;
  }

  return { ...base, ok: true, reason: null };
}

/**
 * Pure evaluator for GET <baseUrl>/hub/messenger (or any synthetic page route).
 */
export function evaluateRouteCheck({
  route = MESSENGER_ROUTE,
  httpStatus = null,
  contentType = null,
  bodySnippet = null,
  error = null,
} = {}) {
  const base = {
    name: `route:${route}`,
    route,
    ok: false,
    httpStatus,
    contentType: contentType || null,
    reason: null,
  };

  if (error) {
    return { ...base, reason: `GET ${route} failed: ${String(error?.message || error)}` };
  }
  if (httpStatus !== 200) {
    return { ...base, reason: `GET ${route} returned HTTP ${httpStatus} (expected 200)` };
  }
  if (typeof bodySnippet === 'string' && /"page"\s*:\s*"\/_error"/.test(bodySnippet)) {
    return { ...base, reason: `GET ${route} rendered Next.js /_error page despite HTTP 200` };
  }
  return { ...base, ok: true, reason: null };
}

/**
 * Pure evaluator for public.client_crash_log rows at/after `since`.
 */
export function evaluateClientCrashRegression({ crashes = null, since = null, error = null } = {}) {
  const base = {
    name: 'supabase_client_crash_log',
    ok: false,
    since: since || null,
    crashCount: 0,
    crashes: [],
    reason: null,
  };

  if (error) {
    return { ...base, reason: `client_crash_log query failed: ${String(error?.message || error)}` };
  }
  if (!Array.isArray(crashes)) {
    return { ...base, reason: 'client_crash_log query returned non-array payload' };
  }

  const sinceMs = since ? Date.parse(since) : NaN;
  const matched = crashes.filter((row) => {
    if (!row || typeof row !== 'object') return false;
    if (!Number.isFinite(sinceMs)) return true;
    const createdMs = row.created_at ? Date.parse(row.created_at) : NaN;
    // Fail closed if a row returned from the gte query lacks a parseable timestamp.
    return !Number.isFinite(createdMs) || createdMs >= sinceMs;
  });

  if (matched.length > 0) {
    const sample = matched.slice(0, 10).map((row) => ({
      id: row.id ?? null,
      created_at: row.created_at ?? null,
      route: row.route ?? null,
      section: row.section ?? null,
      error_name: row.error_name ?? null,
      message: typeof row.message === 'string' ? row.message.slice(0, 160) : null,
      build_sha: row.build_sha ?? null,
    }));
    return {
      ...base,
      ok: false,
      crashCount: matched.length,
      crashes: sample,
      reason: `Detected ${matched.length} new client_crash_log crash(es) since ${since || 'window start'}`,
    };
  }

  return { ...base, ok: true, crashCount: 0, crashes: [], reason: null };
}

function resolveCriticalJobThresholds(criticalJobs, defaultThreshold) {
  const fallback = Number.isSafeInteger(defaultThreshold) && defaultThreshold >= 1
    ? defaultThreshold
    : DEFAULT_CRON_CONSECUTIVE_FAILURES;
  const map = new Map();
  if (criticalJobs instanceof Map) {
    for (const [key, rawThreshold] of criticalJobs.entries()) {
      const normalized = normalizeCronJobName(key);
      if (!normalized) continue;
      const threshold = Number.isSafeInteger(rawThreshold) && rawThreshold >= 1 ? rawThreshold : fallback;
      map.set(normalized, threshold);
    }
  } else if (Array.isArray(criticalJobs)) {
    for (const entry of criticalJobs) {
      const normalized = normalizeCronJobName(entry);
      if (normalized) map.set(normalized, fallback);
    }
  } else if (criticalJobs && typeof criticalJobs === 'object') {
    for (const [key, rawThreshold] of Object.entries(criticalJobs)) {
      const normalized = normalizeCronJobName(key);
      if (!normalized) continue;
      const threshold = Number.isSafeInteger(rawThreshold) && rawThreshold >= 1 ? rawThreshold : fallback;
      map.set(normalized, threshold);
    }
  }
  return map;
}

/**
 * Pure evaluator for consecutive failures across critical OpenClaw crons
 * in public.cron_execution_log.
 *
 * A run is healthy only when status === 'success'. An in-flight leading
 * 'running' row is ignored; consecutive non-success terminal rows at the head
 * of a critical job's history fail the SLO check once they reach that job's
 * threshold (default 2).
 */
export function evaluateCriticalCronHealth({
  rows = null,
  criticalJobs = {},
  defaultThreshold = DEFAULT_CRON_CONSECUTIVE_FAILURES,
  error = null,
} = {}) {
  const thresholds = resolveCriticalJobThresholds(criticalJobs, defaultThreshold);
  const base = {
    name: 'supabase_critical_crons',
    ok: false,
    checkedJobs: thresholds.size,
    failingJobs: [],
    reason: null,
  };

  if (error) {
    return { ...base, reason: `cron_execution_log query failed: ${String(error?.message || error)}` };
  }
  if (!Array.isArray(rows)) {
    return { ...base, reason: 'cron_execution_log query returned non-array payload' };
  }

  const grouped = new Map();
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const normalized = normalizeCronJobName(row.job_name);
    if (!normalized) continue;
    if (thresholds.size > 0 && !thresholds.has(normalized)) continue;
    if (!grouped.has(normalized)) grouped.set(normalized, []);
    grouped.get(normalized).push(row);
  }

  const failingJobs = [];
  const jobsToCheck = thresholds.size > 0 ? [...thresholds.keys()] : [...grouped.keys()];
  const fallback = Number.isSafeInteger(defaultThreshold) && defaultThreshold >= 1
    ? defaultThreshold
    : DEFAULT_CRON_CONSECUTIVE_FAILURES;

  for (const job of jobsToCheck) {
    const runs = (grouped.get(job) || []).slice().sort((a, b) => {
      const ta = a?.started_at ? Date.parse(a.started_at) : 0;
      const tb = b?.started_at ? Date.parse(b.started_at) : 0;
      if (tb !== ta) return tb - ta;
      return (Number(b?.id) || 0) - (Number(a?.id) || 0);
    });

    const threshold = thresholds.get(job) ?? fallback;
    let consecutiveFailures = 0;
    let latestError = null;
    let latestFailedAt = null;
    let sawTerminal = false;

    for (const run of runs) {
      const status = typeof run.status === 'string' ? run.status.trim().toLowerCase() : '';
      if (!sawTerminal && status === 'running') {
        continue;
      }
      sawTerminal = true;
      if (status === 'success') {
        break;
      }
      consecutiveFailures += 1;
      if (!latestFailedAt && run.started_at) latestFailedAt = run.started_at;
      if (!latestError && run.error) latestError = String(run.error).slice(0, 160);
    }

    if (consecutiveFailures >= threshold) {
      failingJobs.push({
        job_name: job,
        consecutive_failures: consecutiveFailures,
        threshold,
        latest_failed_at: latestFailedAt,
        latest_error: latestError,
      });
    }
  }

  if (failingJobs.length > 0) {
    const summary = failingJobs
      .map((f) => `${f.job_name} (${f.consecutive_failures}/${f.threshold} consecutive failures)`)
      .join(', ');
    return {
      ...base,
      ok: false,
      failingJobs,
      reason: `Critical OpenClaw cron consecutive failure(s): ${summary}`,
    };
  }

  return { ...base, ok: true, failingJobs: [], reason: null };
}

/**
 * Combine individual SLO check evaluations into one aggregate verdict.
 */
export function evaluatePostDeploySlo({
  healthCheck,
  routeChecks = [],
  crashCheck = null,
  cronCheck = null,
} = {}) {
  const checks = [
    ...(healthCheck ? [healthCheck] : []),
    ...(Array.isArray(routeChecks) ? routeChecks : []),
    ...(crashCheck ? [crashCheck] : []),
    ...(cronCheck ? [cronCheck] : []),
  ];
  const failures = checks
    .filter((check) => !check.ok)
    .map((check) => ({ name: check.name, reason: check.reason || 'failed' }));
  return {
    ok: checks.length > 0 && failures.length === 0,
    checks,
    failures,
    supabaseChecked: Boolean(crashCheck || cronCheck),
  };
}

async function fetchHealth(baseUrl, expectedSha, { fetchImpl, timeoutMs }) {
  try {
    const res = await fetchImpl(`${baseUrl}/api/health`, {
      method: 'GET',
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    let body = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    return evaluateHealthCheck({ httpStatus: res.status, body, expectedSha });
  } catch (error) {
    return evaluateHealthCheck({ expectedSha, error });
  }
}

async function fetchRoute(baseUrl, route, { fetchImpl, timeoutMs }) {
  try {
    const res = await fetchImpl(`${baseUrl}${route}`, {
      method: 'GET',
      headers: { Accept: 'text/html,application/xhtml+xml,*/*', 'Cache-Control': 'no-cache' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    let bodySnippet = null;
    if (typeof res.text === 'function') {
      try {
        bodySnippet = (await res.text()).slice(0, 16_384);
      } catch {
        bodySnippet = null;
      }
    }
    const contentType = typeof res.headers?.get === 'function' ? res.headers.get('content-type') : null;
    return evaluateRouteCheck({ route, httpStatus: res.status, contentType, bodySnippet });
  } catch (error) {
    return evaluateRouteCheck({ route, error });
  }
}

async function fetchClientCrashes(supabaseUrl, serviceKey, since, { fetchImpl, timeoutMs }) {
  try {
    const params = new URLSearchParams({
      select: 'id,created_at,boundary,section,route,error_name,message,build_sha',
      created_at: `gte.${since}`,
      order: 'created_at.desc',
      limit: '50',
    });
    const res = await fetchImpl(`${supabaseUrl}/rest/v1/client_crash_log?${params}`, {
      method: 'GET',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      return evaluateClientCrashRegression({ since, error: new Error(`HTTP ${res.status}`) });
    }
    const crashes = await res.json();
    return evaluateClientCrashRegression({ crashes, since });
  } catch (error) {
    return evaluateClientCrashRegression({ since, error });
  }
}

async function fetchCriticalCronRuns(supabaseUrl, serviceKey, criticalJobs, defaultThreshold, { fetchImpl, timeoutMs }) {
  const thresholds = resolveCriticalJobThresholds(criticalJobs, defaultThreshold);
  const jobEntries = [...thresholds.entries()];
  if (!jobEntries.length) {
    return evaluateCriticalCronHealth({ rows: [], criticalJobs: thresholds, defaultThreshold });
  }

  const allRows = [];
  const concurrency = Math.min(8, jobEntries.length);
  let cursor = 0;

  const worker = async () => {
    for (;;) {
      const idx = cursor;
      cursor += 1;
      if (idx >= jobEntries.length) return;
      const [jobName, threshold] = jobEntries[idx];
      const candidates = jobName.startsWith('/internal/')
        ? [jobName, `/commander${jobName}`]
        : [jobName];
      const limit = Math.max(threshold + 2, 5);
      const params = new URLSearchParams({
        select: 'id,job_name,status,started_at,error',
        order: 'started_at.desc',
        limit: String(limit),
      });
      if (candidates.length === 1) {
        params.set('job_name', `eq.${candidates[0]}`);
      } else {
        params.set('job_name', `in.(${candidates.join(',')})`);
      }
      const res = await fetchImpl(`${supabaseUrl}/rest/v1/cron_execution_log?${params}`, {
        method: 'GET',
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} querying ${jobName}`);
      }
      const rows = await res.json();
      if (!Array.isArray(rows)) {
        throw new Error(`Invalid cron_execution_log response for ${jobName}`);
      }
      allRows.push(...rows);
    }
  };

  try {
    await Promise.all(Array.from({ length: concurrency }, worker));
    return evaluateCriticalCronHealth({ rows: allRows, criticalJobs: thresholds, defaultThreshold });
  } catch (error) {
    return evaluateCriticalCronHealth({ criticalJobs: thresholds, defaultThreshold, error });
  }
}

/**
 * Execute all post-deploy SLO checks end-to-end with injectable fetch/clock.
 */
export async function runPostDeploySlo(options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const nowDate = typeof options.now === 'function' ? options.now() : (options.now instanceof Date ? options.now : new Date());
  const baseUrl = String(options.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const expectedSha = options.expectedSha || null;
  const timeoutMs = Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
    ? Math.min(options.timeoutMs, MAX_TIMEOUT_MS)
    : DEFAULT_TIMEOUT_MS;
  const since = options.since || new Date(nowDate.getTime() - DEFAULT_SINCE_LOOKBACK_MS).toISOString();
  const defaultCronThreshold = options.defaultCronThreshold ?? DEFAULT_CRON_CONSECUTIVE_FAILURES;

  const [healthCheck, messengerCheck] = await Promise.all([
    fetchHealth(baseUrl, expectedSha, { fetchImpl, timeoutMs }),
    fetchRoute(baseUrl, MESSENGER_ROUTE, { fetchImpl, timeoutMs }),
  ]);

  let crashCheck = null;
  let cronCheck = null;
  const hasSupabase = Boolean(options.supabaseUrl && options.supabaseServiceRoleKey);

  if (hasSupabase) {
    const criticalJobs = options.criticalJobs !== undefined ? options.criticalJobs : loadCriticalJobs();
    const cronPromise = options.criticalJobs === undefined && Object.keys(criticalJobs).length === 0
      ? Promise.resolve(evaluateCriticalCronHealth({
        criticalJobs: {},
        defaultThreshold: defaultCronThreshold,
        error: new Error('No CRITICAL_JOBS parsed from scripts/openclaw-cron-dispatcher.py'),
      }))
      : fetchCriticalCronRuns(
        options.supabaseUrl,
        options.supabaseServiceRoleKey,
        criticalJobs,
        defaultCronThreshold,
        { fetchImpl, timeoutMs },
      );
    [crashCheck, cronCheck] = await Promise.all([
      fetchClientCrashes(options.supabaseUrl, options.supabaseServiceRoleKey, since, { fetchImpl, timeoutMs }),
      cronPromise,
    ]);
  } else if (options.requireSupabase) {
    crashCheck = evaluateClientCrashRegression({
      since,
      error: new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required when --require-supabase is set'),
    });
  }

  return evaluatePostDeploySlo({
    healthCheck,
    routeChecks: [messengerCheck],
    crashCheck,
    cronCheck,
  });
}

function formatTextReport(result, config) {
  const lines = [];
  lines.push(`Post-Deploy Synthetic SLO Check (${config.baseUrl})`);
  for (const check of result.checks) {
    const icon = check.ok ? 'PASS' : 'FAIL';
    const detail = check.reason ? ` - ${check.reason}` : '';
    lines.push(`  [${icon}] ${check.name}${detail}`);
  }
  if (!result.supabaseChecked) {
    lines.push('  [SKIP] supabase_slo_summary (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not configured)');
  }
  lines.push(result.ok ? 'SLO_VERIFIED:true' : 'SLO_VERIFIED:false');
  return lines.join('\n');
}

async function main() {
  let config;
  try {
    config = parseArgs(process.argv.slice(2), process.env);
  } catch (err) {
    console.error(`ERROR: ${err.message}`);
    process.exit(2);
  }

  const result = await runPostDeploySlo(config);
  if (config.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(formatTextReport(result, config));
  }
  process.exit(result.ok ? 0 : 1);
}

const isMain = Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error(`ERROR: ${err?.stack || err?.message || err}`);
    process.exit(2);
  });
}
