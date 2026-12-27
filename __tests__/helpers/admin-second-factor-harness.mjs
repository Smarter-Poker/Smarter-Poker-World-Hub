/**
 * Harness for the admin second-factor tests (2026-12-08).
 *
 * It runs the REAL middleware.ts and the REAL route files: the middleware is
 * transpiled (types stripped, nothing else rewritten) and linked against the
 * real next/server and the real proof verifier; a route file is linked
 * unmodified against the doubles a test names, and an import nobody named
 * fails the test instead of resolving to something by accident.
 *
 * H2_SOURCE_ROOT points the loaders at another checkout, so the restricted
 * cases can be shown failing on the code before the fix:
 *   H2_SOURCE_ROOT=<origin/main checkout> node --experimental-vm-modules --test <file>
 */
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { serviceRoleKeyDoubleFor } from './service-role-key-double.mjs';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SOURCE_ROOT = process.env.H2_SOURCE_ROOT ? resolve(process.env.H2_SOURCE_ROOT) : ROOT;
export const ON_FIXED_SOURCE = SOURCE_ROOT === ROOT;

const require = createRequire(import.meta.url);

export const ADMIN = '11111111-1111-4111-8111-111111111111';
export const OTHER = '22222222-2222-4222-8222-222222222222';
export const SIGNING_SECRET = 'unit-test-mfa-signing-secret-0123456789';
export const ADMIN_ROUTE_SECRET = 'unit-test-admin-route-secret-abcdef';
export const CRON_SECRET = 'unit-test-cron-secret-abcdef0123';

/** An unsigned JWT-shaped bearer. Signature checking belongs to the doubles. */
export function bearerFor(sub) {
  const enc = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `Bearer ${enc({ alg: 'HS256', typ: 'JWT' })}.${enc({ sub, role: 'authenticated' })}.c2lnbmF0dXJl`;
}

/** Run `fn` with environment variables set, then put every one back. */
export async function withEnv(vars, fn) {
  const before = {};
  for (const [key, value] of Object.entries(vars)) {
    before[key] = Object.hasOwn(process.env, key) ? process.env[key] : undefined;
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    return await fn();
  } finally {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

/** The environment every second-factor case starts from. */
export const BASE_ENV = Object.freeze({
  MFA_SESSION_SECRET: SIGNING_SECRET,
  SUPABASE_JWT_SECRET: undefined,
  SUPABASE_SERVICE_ROLE_KEY: 'unit-test-service-role-key-0123456789',
  ADMIN_ROUTE_SECRET,
  CRON_SECRET,
});

export function fakeRes() {
  return {
    statusCode: 200,
    headers: {},
    body: undefined,
    headersSent: false,
    writableEnded: false,
    setHeader(name, value) { this.headers[String(name).toLowerCase()] = value; return this; },
    getHeader(name) { return this.headers[String(name).toLowerCase()]; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; this.headersSent = true; this.writableEnded = true; return this; },
    send(value) { this.body = value; this.headersSent = true; this.writableEnded = true; return this; },
    end() { this.headersSent = true; this.writableEnded = true; return this; },
  };
}

export function fakeReq({ method = 'GET', headers = {}, body, query = {}, url = '/api/test' } = {}) {
  const lower = {};
  for (const [key, value] of Object.entries(headers)) lower[key.toLowerCase()] = value;
  return { method, headers: lower, body, query, url, socket: { remoteAddress: '127.0.0.1' } };
}

function synthetic(exported) {
  const keys = Object.keys(exported);
  return new vm.SyntheticModule(keys, function () {
    for (const key of keys) this.setExport(key, exported[key]);
  });
}

async function nativeNamespace(specifierOrPath) {
  const ns = await import(specifierOrPath);
  const out = {};
  for (const key of Object.keys(ns)) out[key] = ns[key];
  return out;
}

/**
 * Load the real middleware.ts. Its imports are supplied as: next/server
 * (real), the geo list (the real JSON), the proof verifier (real), the paid
 * Academy landing rule (real), the Supabase helper it does not call on API paths (a stub that fails loudly if
 * it ever is) and the /start landing helper (answers null, as it does for
 * every API path).
 */
export async function loadMiddleware() {
  assert.ok(vm.SourceTextModule, 'run with node --experimental-vm-modules, as build-safety-gate CHECK 8 does');
  const ts = require('typescript');
  const source = readFileSync(join(SOURCE_ROOT, 'middleware.ts'), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = new vm.SourceTextModule(code, { identifier: 'middleware.ts' });
  await module.link(async (specifier) => {
    if (specifier === 'next/server') return synthetic({ ...require('next/server') });
    if (specifier === './config/geo-blocks.json') {
      return synthetic({ default: JSON.parse(readFileSync(join(SOURCE_ROOT, 'config/geo-blocks.json'), 'utf8')) });
    }
    if (specifier === './src/lib/supabaseServer') {
      return synthetic({ createMiddlewareClient: () => { throw new Error('createMiddlewareClient is not expected on an API path'); } });
    }
    if (specifier === './src/lib/redditStart/edge.mjs') {
      // Decides only the /start landing pages; it never answers an API path.
      return synthetic({ startResponse: () => null });
    }
    if (specifier === './src/lib/adminMfaProof.js') {
      return synthetic(await nativeNamespace(pathToFileURL(join(SOURCE_ROOT, specifier)).href));
    }
    if (specifier === './src/lib/trivia/contentOperationPolicy.mjs') {
      return synthetic(await nativeNamespace(pathToFileURL(join(SOURCE_ROOT, specifier)).href));
    }
    if (specifier === './src/lib/academy/paidAcademyEntry.mjs') {
      // The real paid-landing rule (zero imports). It only ever redirects a
      // GET of /, /hub, /hub/training or /learn, so it answers null on every
      // API path, and the real one is loaded so that stays proven, not assumed.
      return synthetic(await nativeNamespace(pathToFileURL(join(SOURCE_ROOT, specifier)).href));
    }
    if (specifier === './src/lib/security/decoyCredentials.mjs') {
      // Decoy check has its own suite (__tests__/decoy-credentials.test.mjs);
      // non-decoy traffic passes straight through to the admin gate below.
      return synthetic({ presentsDecoy: async () => null, requestAddress: () => '' });
    }
    throw new Error(`Unexpected middleware import: ${specifier}`);
  });
  await module.evaluate();
  const { NextRequest } = require('next/server');
  const middleware = module.namespace.middleware;
  return {
    middleware,
    /** Call the middleware the way the platform does and summarise the answer. */
    async call({ path, method = 'GET', headers = {}, geo } = {}) {
      const request = new NextRequest(`https://smarter.poker${path}`, { method, headers });
      if (geo) Object.defineProperty(request, 'geo', { value: geo, configurable: true });
      const response = await middleware(request);
      const passed = response.headers.get('x-middleware-next') === '1';
      let body = null;
      if (!passed) {
        try { body = await response.clone().json(); } catch { body = null; }
      }
      return { status: response.status, passed, body, headers: response.headers };
    },
  };
}

/**
 * Load a real route file, unmodified. `doubles` maps an import specifier
 * (exactly as the file writes it) to its exports; `real` lists specifiers to
 * load for real from this checkout. Anything else throws.
 */
export async function loadRoute(relativePath, { doubles = {}, real = [] } = {}) {
  assert.ok(vm.SourceTextModule, 'run with node --experimental-vm-modules, as build-safety-gate CHECK 8 does');
  const absolute = join(SOURCE_ROOT, relativePath);
  const module = new vm.SourceTextModule(readFileSync(absolute, 'utf8'), {
    identifier: relativePath,
    importModuleDynamically: (specifier) => { throw new Error(`Unexpected dynamic import in ${relativePath}: ${specifier}`); },
  });
  await module.link(async (specifier) => {
    if (Object.hasOwn(doubles, specifier)) return synthetic(doubles[specifier]);
    if (/\/src\/lib\/server\/serviceRoleKey(\.js)?$/.test(specifier)) {
      // 2026-12-11 (security wave 2): the server-key resolver, as a configured server.
      return synthetic(serviceRoleKeyDoubleFor(() => process.env));
    }
    if (specifier.endsWith('/src/lib/adminSecondFactor.js')) {
      // Always the wrapper from THIS checkout: it is what is under test.
      return synthetic(await nativeNamespace(pathToFileURL(join(ROOT, 'src/lib/adminSecondFactor.js')).href));
    }
    if (specifier.endsWith('/src/lib/offerwall/fraudGate.mjs') && !real.includes(specifier) && !Object.hasOwn(doubles, specifier)) {
      // Existing launch/start fixtures do not stub fraud tables. The gate
      // fail-opens in production when a check cannot be read; tests that are
      // not about fraud keep that same allow unless they pass a double.
      return synthetic({
        evaluateMicroTaskFraud: async () => ({ action: 'allow', reasons: [], holdCredit: false }),
        startBlockedResponse: (decision) => ({
          ok: false,
          code: 'micro_task_fraud_blocked',
          error: 'This Task Cannot Be Started From This Device Or Network. If You Think This Is A Mistake, Contact Support.',
          reasons: decision?.reasons || [],
        }),
      });
    }
    if (real.includes(specifier)) {
      const target = specifier.startsWith('.')
        ? pathToFileURL(resolve(dirname(absolute), specifier)).href
        : specifier;
      const ns = await nativeNamespace(target);
      if (!('default' in ns) && !specifier.startsWith('.')) ns.default = ns;
      return synthetic(ns);
    }
    throw new Error(`Unexpected import in ${relativePath}: ${specifier}`);
  });
  await module.evaluate();
  return module.namespace;
}

/** Doubles for the wrapper's own lookups, installed with the module's test seam. */
export function guardDeps({
  users = { [bearerFor(ADMIN)]: ADMIN, [bearerFor(OTHER)]: OTHER },
  factors = { [ADMIN]: { enabled: true }, [OTHER]: { enabled: true } },
  profiles = { [ADMIN]: { role: 'admin', is_admin: false }, [OTHER]: { role: 'player', is_admin: false } },
  policies = {},
  now = () => Date.now(),
  calls = { getUser: 0, loadFactor: 0, loadProfile: 0, loadPolicy: 0 },
} = {}) {
  return {
    calls,
    env: process.env,
    now,
    async getUser(req) {
      calls.getUser += 1;
      const id = users[req?.headers?.authorization];
      return id ? { user: { id } } : { user: null };
    },
    async loadFactor(userId) {
      calls.loadFactor += 1;
      const row = factors[userId];
      if (row instanceof Error) throw row;
      return row || null;
    },
    async loadProfile(userId) {
      calls.loadProfile += 1;
      const row = profiles[userId];
      if (row instanceof Error) throw row;
      return row || null;
    },
    /** public.staff_second_factor_policy rows by scope; none means "not installed" (ON). */
    async loadPolicy(scope) {
      calls.loadPolicy = (calls.loadPolicy || 0) + 1;
      const row = policies[scope];
      if (row instanceof Error) throw row;
      return row || null;
    },
  };
}
