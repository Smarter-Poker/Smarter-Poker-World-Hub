/**
 * LAW (2026-12-13): World Hub public Club Commander proxy routes
 * (`/commander/prefill`, `/commander/pass`, `/commander/pass/*`,
 * `/api/commander/public/member-prefill`, `/api/commander/public/member-pass`).
 *
 * 1. CRITICAL C1 — Geo-Block Allowlist:
 *    All 5 paths MUST be allowlisted in BOTH `config/geo-blocks.json`
 *    (`allow_paths`) AND `middleware.ts` (`AUTH_ALWAYS_ALLOW`) so live
 *    poker-club players in restricted US states (WA, UT, LA, ID, MT, SD, IN,
 *    MI, MS, TN) and international visitors are NEVER 307-redirected to
 *    `/jurisdiction-blocked` (or 451'd) before `vercel.json` proxies to
 *    Club Commander.
 *
 * 2. LOW L1 — Search-Engine Indexing Shield:
 *    BOTH `next.config.js` AND `vercel.json` MUST emit
 *    `X-Robots-Tag: noindex, nofollow` on `/commander/pass/:path*` and
 *    `/commander/prefill` so private member pass tokens and QR registration
 *    pre-fill URLs are never indexed.
 *
 * 3. Proxy Continuity:
 *    `vercel.json` MUST continue proxying `/commander/:path*` and
 *    `/api/commander/:path*` to `https://commander.smarter.poker/...` without
 *    earlier rules shadowing the public prefill/pass endpoints.
 *
 * Runs directly under `node --test` (no `--experimental-vm-modules` needed)
 * and inside Build Safety Gate CHECK 8 via `__tests__/_test-guards-exist.test.mjs`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import * as paidAcademyEntry from '../src/lib/academy/paidAcademyEntry.mjs';
import * as adminMfaProof from '../src/lib/adminMfaProof.js';
import * as decoyCredentials from '../src/lib/security/decoyCredentials.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const require = createRequire(import.meta.url);

const REQUIRED_ALLOW_PATHS = [
  '/commander/prefill',
  '/commander/pass',
  '/commander/pass/',
  '/api/commander/public/member-prefill',
  '/api/commander/public/member-pass',
];

function extractStringArrayLiterals(source, constName) {
  const match = source.match(new RegExp(`const\\s+${constName}\\s*=\\s*\\[([\\s\\S]*?)\\];`));
  assert.ok(match, `middleware.ts must declare ${constName}`);
  const withoutComments = match[1]
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
  const values = [];
  for (const m of withoutComments.matchAll(/['"]([^'"]+)['"]/g)) {
    values.push(m[1]);
  }
  return values;
}

/**
 * Compile and execute the real `middleware.ts` in CommonJS via TypeScript's
 * transpiler so this law runs under both plain `node --test` and CHECK 8
 * (`node --experimental-vm-modules --test`) against the real `next/server`.
 */
function loadRealMiddleware({ geoBlocksOverride } = {}) {
  const ts = require('typescript');
  const nextServer = require('next/server');
  const realGeoBlocks = JSON.parse(read('config/geo-blocks.json'));
  const geoBlocksPayload = geoBlocksOverride ?? realGeoBlocks;

  const transpiled = ts.transpileModule(read('middleware.ts'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: 'middleware.ts',
  }).outputText;

  const mod = { exports: {} };
  const sandboxRequire = (specifier) => {
    if (specifier === 'next/server') return nextServer;
    if (specifier === './config/geo-blocks.json') return geoBlocksPayload;
    if (specifier === './src/lib/supabaseServer') {
      return {
        createMiddlewareClient: () => {
          throw new Error('createMiddlewareClient must not be called on public Commander routes');
        },
      };
    }
    if (specifier === './src/lib/redditStart/edge.mjs') {
      // Only answers GET /start and /start/signup; returns null on every other route.
      return { startResponse: () => null };
    }
    if (specifier === './src/lib/academy/paidAcademyEntry.mjs') return paidAcademyEntry;
    if (specifier === './src/lib/security/decoyCredentials.mjs') return decoyCredentials;
    if (specifier === './src/lib/adminMfaProof.js') return adminMfaProof;
    throw new Error(`Unexpected import in middleware.ts: ${specifier}`);
  };

  vm.runInNewContext(transpiled, {
    exports: mod.exports,
    module: mod,
    require: sandboxRequire,
    process,
    console,
    URL,
    URLSearchParams,
    Headers,
    Request,
    Response,
    TextEncoder,
    TextDecoder,
    crypto: globalThis.crypto,
    atob: globalThis.atob,
    btoa: globalThis.btoa,
    fetch: globalThis.fetch,
    Set,
    Map,
    Uint8Array,
    Promise,
    Date,
    encodeURIComponent,
    decodeURIComponent,
  });

  const { middleware, config } = mod.exports;
  assert.equal(typeof middleware, 'function', 'middleware.ts must export middleware()');

  async function invoke({ urlPath, method = 'GET', geo, headers = {} }) {
    const req = new nextServer.NextRequest(`https://smarter.poker${urlPath}`, { method, headers });
    if (geo) {
      Object.defineProperty(req, 'geo', { value: geo, configurable: true });
    }
    const res = await middleware(req);
    const passed = res.headers.get('x-middleware-next') === '1';
    let body = null;
    if (!passed && (res.headers.get('content-type') || '').includes('application/json')) {
      try {
        body = await res.clone().json();
      } catch {
        body = null;
      }
    }
    return {
      status: res.status,
      passed,
      location: res.headers.get('location'),
      geoBlocked: res.headers.get('x-geo-blocked'),
      body,
      headers: res.headers,
    };
  }

  return { middleware, config, invoke };
}

async function loadNextConfig() {
  const mod = { exports: {} };
  const nextConfigRequire = createRequire(path.join(ROOT, 'next.config.js'));
  vm.runInNewContext(read('next.config.js'), {
    module: mod,
    exports: mod.exports,
    require: (name) =>
      name === '@ducanh2912/next-pwa'
        ? { default: () => (cfg) => cfg }
        : nextConfigRequire(name),
    __dirname: ROOT,
    process,
    console,
  });
  return mod.exports;
}

function resolveHeadersFor(rules, pathname) {
  const { pathToRegexp } = require('next/dist/compiled/path-to-regexp');
  const resolved = new Map();
  for (const rule of rules) {
    if (pathToRegexp(rule.source).test(pathname)) {
      for (const h of rule.headers || []) {
        resolved.set(String(h.key).toLowerCase(), String(h.value));
      }
    }
  }
  return resolved;
}

test('C1: all 5 public Club Commander paths are allowlisted in BOTH config/geo-blocks.json and middleware.ts AUTH_ALWAYS_ALLOW', () => {
  const geoBlocks = JSON.parse(read('config/geo-blocks.json'));
  const jsonAllow = new Set(geoBlocks.allow_paths || []);
  const mwAllow = new Set(extractStringArrayLiterals(read('middleware.ts'), 'AUTH_ALWAYS_ALLOW'));

  for (const requiredPath of REQUIRED_ALLOW_PATHS) {
    assert.equal(
      jsonAllow.has(requiredPath),
      true,
      `config/geo-blocks.json allow_paths must include "${requiredPath}"`,
    );
    assert.equal(
      mwAllow.has(requiredPath),
      true,
      `middleware.ts AUTH_ALWAYS_ALLOW must include "${requiredPath}" as a belt-and-braces guard`,
    );
  }

  // Sanity guard: restricted US states and denied countries remain enforced.
  for (const state of ['WA', 'UT', 'LA', 'ID', 'MT', 'SD', 'IN', 'MI', 'MS', 'TN']) {
    assert.ok(
      (geoBlocks.restricted_us_states || []).includes(state),
      `config/geo-blocks.json restricted_us_states must still list ${state}`,
    );
  }
});

test('C1 runtime: real middleware() permits /commander/prefill, /commander/pass/*, and public APIs for WA, MI, IN, all restricted US states, UK, and denied countries', async () => {
  const geoBlocks = JSON.parse(read('config/geo-blocks.json'));
  const { config, invoke } = loadRealMiddleware();

  // Prove the non-API matcher actually intercepts /commander/prefill and /commander/pass/* in production.
  const { pathToRegexp } = require('next/dist/compiled/path-to-regexp');
  const nonApiMatcher = pathToRegexp(config.matcher[0]);
  assert.equal(nonApiMatcher.test('/commander/prefill'), true, 'middleware matcher must cover /commander/prefill');
  assert.equal(nonApiMatcher.test('/commander/pass/v1.abc.def'), true, 'middleware matcher must cover /commander/pass/v1.abc.def');

  const sampleUrls = [
    '/commander/prefill?venue=1996',
    '/commander/pass',
    '/commander/pass/v1.abc.def',
    '/api/commander/public/member-prefill?venue=1996',
    '/api/commander/public/member-pass?token=v1.abc.def',
  ];

  const geosToAllow = [
    // Explicitly cited jurisdictions + every restricted US state
    { label: 'US-WA', geo: { country: 'US', region: 'WA' } },
    { label: 'US-MI', geo: { country: 'US', region: 'MI' } },
    { label: 'US-IN', geo: { country: 'US', region: 'IN' } },
    ...(geoBlocks.restricted_us_states || [])
      .filter((s) => !['WA', 'MI', 'IN'].includes(s))
      .map((s) => ({ label: `US-${s}`, geo: { country: 'US', region: s } })),
    { label: 'UK (GB)', geo: { country: 'GB', region: 'ENG' } },
    { label: 'US-TX', geo: { country: 'US', region: 'TX' } },
    { label: 'Denied-CN', geo: { country: 'CN' } },
    { label: 'Denied-RU', geo: { country: 'RU' } },
  ];

  for (const { label, geo } of geosToAllow) {
    for (const urlPath of sampleUrls) {
      const res = await invoke({ urlPath, geo });
      assert.equal(
        res.passed,
        true,
        `${label} request to ${urlPath} must pass middleware without geo-block (got status=${res.status}, location=${res.location}, geoBlocked=${res.geoBlocked})`,
      );
      assert.equal(res.status, 200, `${label} request to ${urlPath} must return 200 pass-through`);
      assert.equal(res.location, null, `${label} request to ${urlPath} must NOT redirect to /jurisdiction-blocked`);
      assert.equal(res.geoBlocked, null, `${label} request to ${urlPath} must NOT set x-geo-blocked`);
    }
  }

  // Belt-and-braces proof: even if config/geo-blocks.json allow_paths were emptied,
  // AUTH_ALWAYS_ALLOW in middleware.ts still keeps all 5 routes reachable.
  const hardened = loadRealMiddleware({
    geoBlocksOverride: { ...geoBlocks, allow_paths: [] },
  });
  for (const geo of [
    { country: 'US', region: 'WA' },
    { country: 'US', region: 'MI' },
    { country: 'US', region: 'IN' },
    { country: 'GB', region: 'ENG' },
  ]) {
    for (const urlPath of sampleUrls) {
      const res = await hardened.invoke({ urlPath, geo });
      assert.equal(
        res.passed,
        true,
        `AUTH_ALWAYS_ALLOW fallback must still permit ${urlPath} for ${geo.country}-${geo.region}`,
      );
    }
  }

  // Negative proof (no over-broadening): restricted states still hit /jurisdiction-blocked
  // on non-allowlisted /commander/* routes and lookalike prefix paths, and 451 on non-allowlisted APIs.
  for (const geo of [
    { country: 'US', region: 'WA' },
    { country: 'US', region: 'MI' },
    { country: 'US', region: 'IN' },
  ]) {
    for (const blockedPage of [
      '/commander/dashboard',
      '/commander/pass-evil',
      '/commander/prefill-evil',
      '/commander/prefill/extra',
    ]) {
      const res = await invoke({ urlPath: blockedPage, geo });
      assert.equal(res.passed, false, `${blockedPage} must remain geo-blocked for US-${geo.region}`);
      assert.equal(res.status, 307, `${blockedPage} must 307-redirect for US-${geo.region}`);
      assert.match(
        res.location || '',
        /\/jurisdiction-blocked\?reason=us-state%3A(WA|MI|IN)$/,
        `${blockedPage} must redirect to /jurisdiction-blocked`,
      );
      assert.equal(res.geoBlocked, `us-state:${geo.region}`);
    }

    for (const blockedApi of [
      '/api/commander/public/member-prefill-other',
      '/api/commander/public/member-pass-other',
    ]) {
      const res = await invoke({ urlPath: blockedApi, geo });
      assert.equal(res.passed, false, `${blockedApi} must remain geo-blocked for US-${geo.region}`);
      assert.equal(res.status, 451, `${blockedApi} must return 451 for US-${geo.region}`);
      assert.equal(res.body?.reason, `us-state:${geo.region}`);
    }
  }
});

test('vercel.json continues proxying /commander/:path* and /api/commander/:path* to commander.smarter.poker', () => {
  const vercel = JSON.parse(read('vercel.json'));
  const rewrites = vercel.rewrites || [];
  const { pathToRegexp } = require('next/dist/compiled/path-to-regexp');

  const pageProxyIdx = rewrites.findIndex(
    (r) =>
      r.source === '/commander/:path*'
      && r.destination === 'https://commander.smarter.poker/commander/:path*',
  );
  assert.ok(
    pageProxyIdx >= 0,
    'vercel.json must proxy /commander/:path* -> https://commander.smarter.poker/commander/:path*',
  );

  const apiProxyIdx = rewrites.findIndex(
    (r) =>
      r.source === '/api/commander/:path*'
      && r.destination === 'https://commander.smarter.poker/api/:path*',
  );
  assert.ok(
    apiProxyIdx >= 0,
    'vercel.json must proxy /api/commander/:path* -> https://commander.smarter.poker/api/:path*',
  );

  // Confirm none of the 5 public routes are shadowed by an earlier rewrite rule.
  const firstMatchFor = (pathname) =>
    rewrites.find((r) => pathToRegexp(r.source).test(pathname));

  assert.equal(
    firstMatchFor('/commander/prefill')?.destination,
    'https://commander.smarter.poker/commander/:path*',
  );
  assert.equal(
    firstMatchFor('/commander/pass/v1.abc.def')?.destination,
    'https://commander.smarter.poker/commander/:path*',
  );
  assert.equal(
    firstMatchFor('/api/commander/public/member-prefill')?.destination,
    'https://commander.smarter.poker/api/:path*',
  );
  assert.equal(
    firstMatchFor('/api/commander/public/member-pass')?.destination,
    'https://commander.smarter.poker/api/:path*',
  );
});

test('L1: next.config.js AND vercel.json emit X-Robots-Tag: noindex, nofollow on /commander/pass/:path* and /commander/prefill', async () => {
  const nextConfig = await loadNextConfig();
  const nextRules = await nextConfig.headers();
  const vercel = JSON.parse(read('vercel.json'));
  const vercelRules = vercel.headers || [];

  for (const [label, rules] of [
    ['next.config.js', nextRules],
    ['vercel.json', vercelRules],
  ]) {
    // Explicit rule presence
    for (const source of ['/commander/pass/:path*', '/commander/prefill']) {
      const rule = rules.find((r) => r.source === source);
      assert.ok(rule, `${label} must define a header rule for ${source}`);
      const xr = (rule.headers || []).find((h) => String(h.key).toLowerCase() === 'x-robots-tag');
      assert.ok(xr, `${label} rule for ${source} must set X-Robots-Tag`);
      assert.equal(xr.value, 'noindex, nofollow', `${label} rule for ${source} must emit "noindex, nofollow"`);
    }

    // Effective resolved headers on concrete runtime paths
    for (const concretePath of ['/commander/pass/v1.abc.def', '/commander/pass', '/commander/prefill']) {
      const resolved = resolveHeadersFor(rules, concretePath);
      assert.equal(
        resolved.get('x-robots-tag'),
        'noindex, nofollow',
        `${label} must resolve X-Robots-Tag: noindex, nofollow for ${concretePath}`,
      );
      // Confirm /commander/:path* Permissions-Policy is preserved alongside X-Robots-Tag
      assert.match(
        resolved.get('permissions-policy') || '',
        /serial=\(self\)/,
        `${label} must preserve Commander serial=(self) Permissions-Policy on ${concretePath}`,
      );
    }

    // Non-private Commander routes must NOT inherit noindex from these rules
    for (const otherPath of ['/commander', '/commander/login']) {
      const resolved = resolveHeadersFor(rules, otherPath);
      assert.equal(
        resolved.get('x-robots-tag'),
        undefined,
        `${label} must not attach X-Robots-Tag: noindex, nofollow to ${otherPath}`,
      );
    }
  }
});
