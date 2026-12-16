#!/usr/bin/env node
/**
 * Training Post-Deploy Read-Only Canary
 * -----------------------------------------------------------------------------
 * Standalone fast canary verifying live Training APIs, OG cards, fail-closed
 * auth guards, RFC 9110 Allow headers, and public HTML SSR JSON-LD schemas.
 *
 * Usage:
 *   node scripts/ci/training-post-deploy-canary.mjs --base-url https://smarter.poker
 */
import { fileURLToPath } from 'node:url';

const DEFAULT_BASE_URL = 'https://smarter.poker';
const DEFAULT_TIMEOUT_MS = 15_000;

export function parseCanaryArgs(argv = process.argv.slice(2)) {
  let baseUrl = DEFAULT_BASE_URL;
  let timeoutMs = DEFAULT_TIMEOUT_MS;
  let strictSlo = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--base-url' && argv[i + 1]) {
      baseUrl = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--base-url=')) {
      baseUrl = arg.slice('--base-url='.length);
    } else if (arg === '--timeout-ms' && argv[i + 1]) {
      const parsed = Number(argv[i + 1]);
      if (Number.isFinite(parsed) && parsed >= 1000) timeoutMs = Math.floor(parsed);
      i += 1;
    } else if (arg.startsWith('--timeout-ms=')) {
      const parsed = Number(arg.slice('--timeout-ms='.length));
      if (Number.isFinite(parsed) && parsed >= 1000) timeoutMs = Math.floor(parsed);
    } else if (arg === '--strict-slo') {
      strictSlo = true;
    } else if (!arg.startsWith('-') && /^https?:\/\//i.test(arg)) {
      baseUrl = arg;
    }
  }

  return {
    baseUrl: baseUrl.replace(/\/+$/, ''),
    timeoutMs,
    strictSlo,
  };
}

function extractValidJsonLdBlocks(html) {
  const regex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  const parsedBlocks = [];
  const parseErrors = [];
  let match;
  while ((match = regex.exec(html)) !== null) {
    const raw = String(match[1] || '').trim();
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        parsedBlocks.push(parsed);
      }
    } catch (err) {
      parseErrors.push(String(err?.message || err));
    }
  }
  return { parsedBlocks, parseErrors };
}

export function latencyBudgetMsForCheck(name) {
  const label = String(name || '');
  if (label.startsWith('SSR GET ')) return 1_500;
  if (label.includes('/api/training/health')) return 3_500;
  return 2_500;
}

export async function runTrainingPostDeployCanary({
  baseUrl = DEFAULT_BASE_URL,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  strictSlo = false,
  fetchImpl = globalThis.fetch,
} = {}) {
  const startedAt = Date.now();
  const normalizedBase = String(baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const checks = [];
  let observedCommitSha = null;

  async function runCheck(name, fn) {
    const checkStart = Date.now();
    const budgetMs = latencyBudgetMsForCheck(name);
    try {
      const detail = await fn();
      const durationMs = Date.now() - checkStart;
      const withinBudget = durationMs <= budgetMs;
      checks.push({
        name,
        ok: true,
        durationMs,
        budgetMs,
        withinBudget,
        detail: detail || null,
      });
    } catch (err) {
      const durationMs = Date.now() - checkStart;
      checks.push({
        name,
        ok: false,
        durationMs,
        budgetMs,
        withinBudget: durationMs <= budgetMs,
        error: String(err?.message || err),
      });
    }
  }

  const timedFetch = (path, init = {}) =>
    fetchImpl(`${normalizedBase}${path}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
      ...init,
    });

  // 1. /api/health
  await runCheck('GET /api/health', async () => {
    const res = await timedFetch('/api/health');
    if (res.status !== 200) throw new Error(`Expected HTTP 200, received ${res.status}`);
    const body = await res.json();
    const commitSha = String(body?.commitSha || '').trim();
    if (!commitSha) throw new Error('Missing commitSha in /api/health response');
    observedCommitSha = commitSha;
    return { status: res.status, commitSha };
  });

  // 2. /api/training/health
  await runCheck('GET /api/training/health', async () => {
    const res = await timedFetch('/api/training/health');
    if (res.status !== 200) throw new Error(`Expected HTTP 200, received ${res.status}`);
    const serverTiming = res.headers.get('server-timing') || '';
    if (!serverTiming) throw new Error('Missing Server-Timing header on /api/training/health');
    const body = await res.json();
    if (body?.status !== 'ok') {
      throw new Error(`Expected status "ok", received "${String(body?.status)}"`);
    }
    const gamesBelowFloor = Array.isArray(body?.gamesBelowFloor)
      ? body.gamesBelowFloor
      : body?.slo?.gamesBelowFloor;
    if (!Array.isArray(gamesBelowFloor) || gamesBelowFloor.length !== 0) {
      throw new Error(`Expected gamesBelowFloor to be [], received ${JSON.stringify(gamesBelowFloor)}`);
    }
    return {
      status: res.status,
      serverTiming,
      gamesBelowFloorCount: gamesBelowFloor.length,
    };
  });

  // 3. /api/training/spot-of-the-day
  await runCheck('GET /api/training/spot-of-the-day', async () => {
    const res = await timedFetch('/api/training/spot-of-the-day');
    if (res.status !== 200) throw new Error(`Expected HTTP 200, received ${res.status}`);
    const body = await res.json();
    if (body?.success !== true) {
      throw new Error(`Expected success: true, received ${JSON.stringify(body?.success)}`);
    }
    return { status: res.status, success: true };
  });

  // 4. OG SVG Cards
  for (const ogPath of ['/api/og/training-daily-card', '/api/og/training-diagnostic-card']) {
    await runCheck(`GET ${ogPath}`, async () => {
      const res = await timedFetch(ogPath);
      if (res.status !== 200) throw new Error(`Expected HTTP 200, received ${res.status}`);
      const text = await res.text();
      if (!text.includes('<svg')) {
        throw new Error(`Response from ${ogPath} does not contain <svg markup`);
      }
      return { status: res.status, contentType: res.headers.get('content-type') || '' };
    });
  }

  // 5. Fail-closed 401 auth routes
  for (const authPath of [
    '/api/training/preferences',
    '/api/training/range-library',
    '/api/training/coach-assignments',
    '/api/training/ops-funnel',
    '/api/training/roi-correlation',
    '/api/training/replay-hand-drill',
    '/api/training/admin-inventory?view=health',
  ]) {
    await runCheck(`GET ${authPath} (401 fail-closed)`, async () => {
      const res = await timedFetch(authPath);
      if (res.status !== 401) {
        throw new Error(`Expected HTTP 401 fail-closed, received ${res.status}`);
      }
      return { status: res.status };
    });
  }

  // 6. RFC 9110 405 with Allow header on PUT /api/training/health
  await runCheck('PUT /api/training/health (405 + Allow)', async () => {
    const res = await timedFetch('/api/training/health', { method: 'PUT' });
    if (res.status !== 405) throw new Error(`Expected HTTP 405, received ${res.status}`);
    const allow = res.headers.get('allow') || '';
    if (!allow) throw new Error('Missing RFC 9110 Allow header on 405 response');
    return { status: res.status, allow };
  });

  // 7. Public HTML SSR checks with valid application/ld+json
  for (const route of ['/hub/training', '/hub/training/spot-lab', '/hub/training/daily-challenge']) {
    await runCheck(`SSR GET ${route} (200 + JSON-LD)`, async () => {
      const res = await timedFetch(route, {
        headers: { Accept: 'text/html,application/xhtml+xml' },
      });
      if (res.status !== 200) throw new Error(`Expected HTTP 200, received ${res.status}`);
      const html = await res.text();
      const { parsedBlocks, parseErrors } = extractValidJsonLdBlocks(html);
      if (parseErrors.length > 0) {
        throw new Error(`Malformed application/ld+json block(s): ${parseErrors.join('; ')}`);
      }
      if (parsedBlocks.length === 0) {
        throw new Error(`No valid application/ld+json script tag found on ${route}`);
      }
      return { status: res.status, jsonLdBlocks: parsedBlocks.length };
    });
  }

  // 8. Wave P/S Proof-of-Math & Truth Classification SSR checks
  await runCheck('SSR GET /hub/training/glossary (200 + Proof Of Math)', async () => {
    const res = await timedFetch('/hub/training/glossary', {
      headers: { Accept: 'text/html,application/xhtml+xml' },
    });
    if (res.status !== 200) throw new Error(`Expected HTTP 200, received ${res.status}`);
    const html = await res.text();
    if (!html.includes('Proof Of Math') || !html.includes('data-training-board-texture-explorer')) {
      throw new Error('Missing Proof Of Math or Board-Texture Explorer markers on /hub/training/glossary');
    }
    return { status: res.status, hasMethodology: true };
  });

  await runCheck('SSR GET /hub/training/drills/cash-002 (200 + Content Basis)', async () => {
    const res = await timedFetch('/hub/training/drills/cash-002', {
      headers: { Accept: 'text/html,application/xhtml+xml' },
    });
    if (res.status !== 200) throw new Error(`Expected HTTP 200, received ${res.status}`);
    const html = await res.text();
    if (!html.includes('data-drill-truth-code="SOLVER_VERIFIED"') || !html.includes('data-training-methodology-link="true"')) {
      throw new Error('Missing SOLVER_VERIFIED truth badge or Proof Of Math link on /hub/training/drills/cash-002');
    }
    return { status: res.status, truthCode: 'SOLVER_VERIFIED' };
  });

  // 9. Wave U Jarvis Adaptive Curriculum & Session Dashboard SSR checks
  await runCheck('SSR GET /hub/training/jarvis (200 + Study Curriculum)', async () => {
    const res = await timedFetch('/hub/training/jarvis', {
      headers: { Accept: 'text/html,application/xhtml+xml' },
    });
    if (res.status !== 200) throw new Error(`Expected HTTP 200, received ${res.status}`);
    const html = await res.text();
    if (!html.includes('data-jarvis-study-curriculum="true"') || !html.includes('data-jarvis-quick-prompts="true"')) {
      throw new Error('Missing Wave U study curriculum or quick prompts markers on /hub/training/jarvis');
    }
    return { status: res.status, hasStudyCurriculum: true };
  });

  await runCheck('SSR GET /hub/training/session-dashboard (200)', async () => {
    const res = await timedFetch('/hub/training/session-dashboard', {
      headers: { Accept: 'text/html,application/xhtml+xml' },
    });
    if (res.status !== 200) throw new Error(`Expected HTTP 200, received ${res.status}`);
    const html = await res.text();
    if (!html.includes('__NEXT_DATA__')) {
      throw new Error('Missing Next.js SSR payload on /hub/training/session-dashboard');
    }
    return { status: res.status };
  });

  // 10. Wave W Spoiler-Free Spot OG Card consumer contract
  await runCheck('GET /api/og/training-daily-card?spoilerFree=1 (Spot Card SVG)', async () => {
    const res = await timedFetch('/api/og/training-daily-card?gameId=cash-002&street=flop&spot=BTN+vs+BB+80BB&board=As+7d+2c&spoilerFree=1');
    if (res.status !== 200) throw new Error(`Expected HTTP 200, received ${res.status}`);
    const body = await res.text();
    if (!body.includes('BTN vs BB 80BB') || !body.includes('As 7d 2c') || !body.includes('cash-002')) {
      throw new Error('Spoiler-free OG card did not render spot, board, and gameId parameters');
    }
    return { status: res.status, spotRendered: true };
  });

  const passedCount = checks.filter((c) => c.ok).length;
  const failedCount = checks.length - passedCount;
  const overBudgetCount = checks.filter((c) => !c.withinBudget).length;
  const maxDurationMs = checks.reduce((max, c) => Math.max(max, Number(c.durationMs) || 0), 0);

  return {
    ok: failedCount === 0 && (!strictSlo || overBudgetCount === 0),
    baseUrl: normalizedBase,
    checkedAt: new Date().toISOString(),
    commitSha: observedCommitSha,
    durationMs: Date.now() - startedAt,
    maxDurationMs,
    passedCount,
    failedCount,
    overBudgetCount,
    checks,
  };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const { baseUrl, timeoutMs, strictSlo } = parseCanaryArgs(process.argv.slice(2));
  const receipt = await runTrainingPostDeployCanary({ baseUrl, timeoutMs, strictSlo });
  console.log(JSON.stringify(receipt, null, 2));
  process.exit(receipt.ok ? 0 : 1);
}
