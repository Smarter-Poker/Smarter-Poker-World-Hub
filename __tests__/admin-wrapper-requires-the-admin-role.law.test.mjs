/**
 * LAW: a route exported through withAdminSecondFactor is admin-only unless it
 * says otherwise and is on the list below (2026-12-10, lane WH-D3).
 *
 * Cause. withAdminSecondFactor(handler) with no options did not check the
 * admin role: a GET went straight to the handler, and a write needed only a
 * signed-in account with a second-factor proof, and any player can enrol a
 * factor. Each of the 34 routes exported that way happened to carry its own
 * role check, so nothing was open, but nothing made the next route carry one.
 *
 * Fix. The default is now adminSession 'always': the wrapper itself requires
 * a verified platform admin (or a listed machine credential) on every method.
 * A route whose legitimate callers are not platform admins passes
 * adminSession 'handler' and must be listed in HANDLER_AUTHORISED with the
 * check it relies on.
 *
 * What this file proves, by running the REAL wrapper and the REAL route files
 * (every import of a route is replaced by a recording stand-in, so "the
 * handler was entered" is observable and nothing reaches a database):
 *
 *   1. the bare wrapper refuses a signed-in non-admin on a read and on a
 *      write, even with a valid second-factor proof;
 *   2. every wrapped route still admits its legitimate callers: a platform
 *      admin, the admin route secret, the cron secret where the route lists
 *      it, and, for the listed staff routes, a non-admin session (their own
 *      check decides);
 *   3. every route that is NOT on the list refuses a non-admin and an
 *      anonymous caller before its handler runs;
 *   4. the list is exact: no route opts out without an entry, no entry is
 *      stale, and each entry still contains the check it names.
 *
 * Cases 1 and 3 FAIL on the code before the fix. To see it, point the loaders
 * at a checkout of the earlier commit:
 *   ROUTE_SOURCE_ROOT=<checkout of 82fac9b6> node --experimental-vm-modules --test <this file>
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE_ROOT = process.env.ROUTE_SOURCE_ROOT ? resolve(process.env.ROUTE_SOURCE_ROOT) : ROOT;
const ON_FIXED_SOURCE = SOURCE_ROOT === ROOT;
const read = (file) => readFileSync(join(SOURCE_ROOT, file), 'utf8');

const wrapperModule = await import(pathToFileURL(join(SOURCE_ROOT, 'src/lib/adminSecondFactor.js')).href);
const proofModule = await import(pathToFileURL(join(SOURCE_ROOT, 'src/lib/adminMfaProof.js')).href);
const { withAdminSecondFactor, _setAdminSecondFactorDepsForTests } = wrapperModule;
const { MFA_SESSION_COOKIE, mintMfaProofToken } = proofModule;

const ADMIN = '11111111-1111-4111-8111-111111111111';
const PLAYER = '22222222-2222-4222-8222-222222222222';
const SIGNING_SECRET = 'unit-test-mfa-signing-secret-0123456789';
const ADMIN_ROUTE_SECRET = 'unit-test-admin-route-secret-abcdef';
const CRON_SECRET = 'unit-test-cron-secret-abcdef0123';
const ENV = {
  MFA_SESSION_SECRET: SIGNING_SECRET,
  SUPABASE_JWT_SECRET: undefined,
  SUPABASE_SERVICE_ROLE_KEY: 'unit-test-service-role-key-0123456789',
  NEXT_PUBLIC_SUPABASE_URL: 'https://unit-test.invalid',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'unit-test-anon-key',
  ADMIN_ROUTE_SECRET,
  CRON_SECRET,
};

/**
 * Routes that authorise their own callers, and the line of their source that
 * does it. Adding a route here is a decision that non-admins may reach its
 * handler: name the check, and make sure a test of that route refuses a
 * plain player.
 */
const HANDLER_AUTHORISED = Object.freeze({
  'pages/api/admin/academy-analytics.js': {
    why: 'the owner role and the operator secrets are admitted beside platform admins',
    check: /await requireAdminAccess\(req, res, supabase\)/,
  },
  'pages/api/admin/execute-sql.js': {
    why: 'a console operator holding sql.execute need not be a platform admin',
    check: /operatorHoldsPermission\([\s\S]{0,200}PERMISSIONS\.SQL_EXECUTE/,
  },
  'pages/api/admin/promo-campaign.js': {
    why: 'pages/api/news/promo-campaign.js admits the cron secret, the operator key or a platform admin',
    check: /import promoCampaignHandler from '\.\.\/news\/promo-campaign';/,
  },
  'pages/api/admin/scraper-health.js': {
    why: 'a console operator holding console.read need not be a platform admin',
    check: /operatorHoldsPermission\([\s\S]{0,200}PERMISSIONS\.CONSOLE_READ\)/,
  },
  'pages/api/admin/trivia-integrity.js': {
    why: 'trivia operators are not platform admins',
    check: /client\.rpc\('trivia_operator_context_v1'/,
  },
  'pages/api/admin/trivia-nightly-showup.js': {
    why: 'trivia operators are not platform admins',
    check: /client\.rpc\('trivia_operator_context_v1'/,
  },
  'pages/api/admin/trivia-operations.js': {
    why: 'trivia operators are not platform admins',
    check: /client\.rpc\('trivia_operator_context_v1'/,
  },
  'pages/api/admin/trivia-ops-watchdog.js': {
    why: 'platform admin, trivia operator or the machine secret',
    check: /access !== 'allowed' && !requireAdminSecret\(req, res/,
  },
  'pages/api/admin/trivia-pool-curate.js': {
    why: 'platform admin or trivia operator',
    check: /if \(!context\.allowed && !isAdminProfile\)/,
  },
  'pages/api/admin/trivia-pool-status.js': {
    why: 'platform admin, trivia operator or the machine secret',
    check: /access !== 'allowed' && !requireAdminSecret\(req, res/,
  },
  'pages/api/admin/trivia-preflight.js': {
    why: 'platform admin or trivia operator',
    check: /await requireTriviaOperator\(req, res, client\)/,
  },
  'pages/api/admin/trivia-question-edit.js': {
    why: 'platform admin or trivia operator (curator/supervisor); exact preview/save content policy keeps verified session and curation authority',
    check: /await requireTriviaQuestionEditor\(req, res, client\)/,
  },
  'pages/api/admin/trivia-question-reports.js': {
    why: 'a machine secret only, never a session',
    check: /if \(!requireAdminSecret\(req, res, \{ label: 'trivia-question-reports' \}\)\) return;/,
  },
  'pages/api/admin/trivia-reports-workbench.js': {
    why: 'platform admin or trivia operator',
    check: /await requireTriviaOperator\(req, res, client\)/,
  },
  'pages/api/admin/trivia-slo-and-integrity.js': {
    why: 'platform admin, trivia operator or the machine secret',
    check: /await requireTriviaAdminOperator\(req, res, client\)/,
  },
  'pages/api/admin/trivia-telemetry.js': {
    why: 'platform admin, trivia operator or the machine secret',
    check: /await requireTriviaAdminOperator\(req, res, client\)/,
  },
});

// emergency-cleanup: retired to a 410 tombstone on 2026-12-10 (lane WH-D5).
const TOMBSTONES = new Set(['pages/api/admin/exec-sql.js', 'pages/api/admin/emergency-cleanup.js']);

function listFiles(dir) {
  const out = [];
  for (const entry of readdirSync(join(SOURCE_ROOT, dir))) {
    const rel = `${dir}/${entry}`;
    if (statSync(join(SOURCE_ROOT, rel)).isDirectory()) out.push(...listFiles(rel));
    else out.push(rel);
  }
  return out.sort();
}

const WRAPPED_ROUTES = [...listFiles('pages/api/admin'), ...listFiles('pages/api/clawbot')]
  .filter((file) => !TOMBSTONES.has(file));

// ------------------------------------------------------------------ doubles

const bearerFor = (sub) => {
  const enc = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `Bearer ${enc({ alg: 'HS256', typ: 'JWT' })}.${enc({ sub, role: 'authenticated' })}.c2lnbmF0dXJl`;
};
const proofCookie = async (userId) => `${MFA_SESSION_COOKIE}=${await mintMfaProofToken(userId, Date.now(), SIGNING_SECRET)}`;

/** The wrapper's own lookups: one admin, one player, both with an enabled factor. */
function guardDeps() {
  const users = { [bearerFor(ADMIN)]: ADMIN, [bearerFor(PLAYER)]: PLAYER };
  const profiles = { [ADMIN]: { role: 'admin', is_admin: false }, [PLAYER]: { role: 'player', is_admin: false } };
  return {
    env: process.env,
    now: () => Date.now(),
    async getUser(req) {
      const id = users[req?.headers?.authorization];
      return id ? { user: { id } } : { user: null };
    },
    async loadFactor() { return { enabled: true }; },
    async loadProfile(userId) { return profiles[userId] || null; },
  };
}

async function withEnv(vars, fn) {
  const before = {};
  for (const [key, value] of Object.entries(vars)) {
    before[key] = Object.hasOwn(process.env, key) ? process.env[key] : undefined;
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try { return await fn(); } finally {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

function fakeRes() {
  return {
    statusCode: 200, headers: {}, body: undefined, headersSent: false, writableEnded: false,
    setHeader(name, value) { this.headers[String(name).toLowerCase()] = value; return this; },
    getHeader(name) { return this.headers[String(name).toLowerCase()]; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; this.headersSent = true; this.writableEnded = true; return this; },
    send(value) { this.body = value; this.headersSent = true; this.writableEnded = true; return this; },
    end() { this.headersSent = true; this.writableEnded = true; return this; },
  };
}

function fakeReq(method, headers = {}) {
  const lower = {};
  for (const [key, value] of Object.entries(headers)) lower[key.toLowerCase()] = value;
  return { method, headers: lower, body: {}, query: {}, url: '/api/admin/test', socket: { remoteAddress: '127.0.0.1' } };
}

/**
 * A stand-in for anything a route imports. It can be called, constructed,
 * read, awaited, iterated (empty) and printed, and it counts every call, so a
 * handler that starts running is seen. A budget stops a loop that would never
 * end on stand-in data.
 */
function recorder() {
  const state = { calls: 0 };
  const make = () => new Proxy(function standIn() {}, {
    get(_target, prop) {
      if (prop === 'then' || prop === Symbol.asyncIterator) return undefined;
      if (prop === Symbol.iterator) return function* empty() {};
      if (prop === Symbol.toPrimitive) return () => 'stand-in';
      if (prop === 'length') return 0;
      return make();
    },
    apply() {
      state.calls += 1;
      if (state.calls > 5000) throw new Error('stand-in call budget spent');
      return make();
    },
    construct() {
      state.calls += 1;
      if (state.calls > 5000) throw new Error('stand-in call budget spent');
      return make();
    },
  });
  return { state, make };
}

/** Export names a source file takes from each module it imports. */
function importedNames(source) {
  const bySpecifier = new Map();
  const add = (specifier, name) => {
    if (!bySpecifier.has(specifier)) bySpecifier.set(specifier, new Set());
    if (name) bySpecifier.get(specifier).add(name);
  };
  const statement = /^import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"];?/gm;
  for (const match of source.matchAll(statement)) {
    const [, clause, specifier] = match;
    add(specifier, null);
    const named = clause.match(/\{([\s\S]*?)\}/);
    if (named) {
      for (const part of named[1].split(',')) {
        const name = part.trim().split(/\s+as\s+/)[0].trim();
        if (name) add(specifier, name);
      }
    }
    const head = clause.replace(/\{[\s\S]*?\}/, '').replace(/\*\s+as\s+\w+/, '').replace(/,/g, '').trim();
    if (head) add(specifier, 'default');
  }
  for (const match of source.matchAll(/^import\s+['"]([^'"]+)['"];?/gm)) add(match[1], null);
  for (const match of source.matchAll(/^export\s+\{([\s\S]*?)\}\s+from\s+['"]([^'"]+)['"];?/gm)) {
    add(match[2], null);
    for (const part of match[1].split(',')) {
      const name = part.trim().split(/\s+as\s+/)[0].trim();
      if (name) add(match[2], name);
    }
  }
  return bySpecifier;
}

/** Load a real route file. Only the wrapper is real; every other import is a stand-in. */
async function loadWrappedRoute(file) {
  assert.ok(vm.SourceTextModule, 'run with node --experimental-vm-modules, as build-safety-gate CHECK 8 does');
  const source = read(file);
  const names = importedNames(source);
  const { state, make } = recorder();
  const module = new vm.SourceTextModule(source, {
    identifier: file,
    importModuleDynamically: () => { throw new Error(`Unexpected dynamic import in ${file}`); },
  });
  await module.link(async (specifier) => {
    if (specifier.endsWith('/src/lib/adminSecondFactor.js')) {
      const keys = Object.keys(wrapperModule);
      return new vm.SyntheticModule(keys, function init() {
        for (const key of keys) this.setExport(key, wrapperModule[key]);
      });
    }
    const keys = [...(names.get(specifier) || [])];
    return new vm.SyntheticModule(keys, function init() {
      for (const key of keys) this.setExport(key, make());
    });
  });
  // A few routes read CommonJS helpers with require(); give them stand-ins too.
  const hadRequire = Object.hasOwn(globalThis, 'require');
  const previousRequire = globalThis.require;
  globalThis.require = () => make();
  try {
    await module.evaluate();
  } finally {
    if (hadRequire) globalThis.require = previousRequire;
    else delete globalThis.require;
  }
  state.calls = 0;
  return { route: module.namespace.default, state };
}

const WRAPPER_REFUSALS = new Set(['forbidden', 'unauthorized', 'mfa_required', 'auth_unavailable', 'mfa_unavailable', 'mfa_not_configured']);

/** Call a loaded route and say whether its handler ran. */
async function call(loaded, method, headers) {
  loaded.state.calls = 0;
  const res = fakeRes();
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('no network in this test'); };
  let thrown = null;
  try {
    await loaded.route(fakeReq(method, headers), res);
  } catch (err) {
    thrown = err;
  } finally {
    globalThis.fetch = realFetch;
  }
  const refusedByWrapper = !thrown && loaded.state.calls === 0
    && [401, 403, 503].includes(res.statusCode) && WRAPPER_REFUSALS.has(res.body?.code);
  return { status: res.statusCode, code: res.body?.code, entered: !refusedByWrapper, calls: loaded.state.calls };
}

// ------------------------------------------------------------------ 1. the bare wrapper

test('a route wrapped with no options refuses a signed-in non-admin on a read and on a write (FAILS on the code before the fix)', async () => {
  await withEnv(ENV, async () => {
    let reached = 0;
    const route = withAdminSecondFactor(async (_req, res) => { reached += 1; return res.status(200).json({ ok: true }); }, undefined, guardDeps());
    assert.equal(route.adminSecondFactor.adminSession, 'always', 'the default is the strict rule');

    for (const method of ['GET', 'POST', 'PATCH', 'DELETE']) {
      const res = fakeRes();
      await route(fakeReq(method, { authorization: bearerFor(PLAYER), cookie: await proofCookie(PLAYER) }), res);
      assert.equal(res.statusCode, 403, `${method} by a player with a valid proof`);
      assert.equal(res.body.code, 'forbidden');
    }
    const anonymous = fakeRes();
    await route(fakeReq('GET'), anonymous);
    assert.equal(anonymous.statusCode, 401, 'a read with no session is refused, not handed to the handler');
    assert.equal(reached, 0, 'the handler never ran for a non-admin');

    const adminRead = fakeRes();
    await route(fakeReq('GET', { authorization: bearerFor(ADMIN) }), adminRead);
    assert.equal(adminRead.statusCode, 200, 'an admin read needs no proof');
    const adminWriteNoProof = fakeRes();
    await route(fakeReq('POST', { authorization: bearerFor(ADMIN) }), adminWriteNoProof);
    assert.equal(adminWriteNoProof.statusCode, 403, 'an admin write still needs the proof');
    assert.equal(adminWriteNoProof.body.code, 'mfa_required');
    const adminWrite = fakeRes();
    await route(fakeReq('POST', { authorization: bearerFor(ADMIN), cookie: await proofCookie(ADMIN) }), adminWrite);
    assert.equal(adminWrite.statusCode, 200);
    const machine = fakeRes();
    await route(fakeReq('POST', { 'x-admin-secret': ADMIN_ROUTE_SECRET }), machine);
    assert.equal(machine.statusCode, 200, 'the admin route secret stands in for a session');
    assert.equal(reached, 3);
  });
});

test('only the exact opt-out relaxes the rule: a misspelt option is the strict rule', async () => {
  if (!ON_FIXED_SOURCE) return;
  for (const value of ['Handler', 'handlers', 'none', '', null, 0, true]) {
    assert.equal(withAdminSecondFactor(() => {}, { adminSession: value }).adminSecondFactor.adminSession, 'always', String(value));
  }
  assert.equal(withAdminSecondFactor(() => {}, { adminSession: 'handler' }).adminSecondFactor.adminSession, 'handler');
});

// ------------------------------------------------------------------ 2 and 3. every real route

test('every wrapped route admits its legitimate callers, and every route off the list refuses a non-admin before its handler runs (FAILS on the code before the fix)', async () => {
  assert.ok(WRAPPED_ROUTES.length >= 46, `expected the admin and clawbot routes, found ${WRAPPED_ROUTES.length}`);
  await withEnv(ENV, async () => {
    _setAdminSecondFactorDepsForTests(guardDeps());
    try {
      const strictRoutes = [];
      for (const file of WRAPPED_ROUTES) {
        const loaded = await loadWrappedRoute(file);
        const config = loaded.route.adminSecondFactor;
        assert.ok(config, `${file} is exported through the wrapper`);
        const listed = Object.hasOwn(HANDLER_AUTHORISED, file);

        // Legitimate callers, every route.
        const adminRead = await call(loaded, 'GET', { authorization: bearerFor(ADMIN), cookie: await proofCookie(ADMIN) });
        assert.ok(adminRead.entered, `${file}: a platform admin read reaches the handler (${adminRead.status} ${adminRead.code})`);
        const adminWrite = await call(loaded, 'POST', { authorization: bearerFor(ADMIN), cookie: await proofCookie(ADMIN) });
        assert.ok(adminWrite.entered, `${file}: a platform admin write with a proof reaches the handler (${adminWrite.status} ${adminWrite.code})`);
        const adminSecret = await call(loaded, 'GET', { 'x-admin-secret': ADMIN_ROUTE_SECRET });
        if (['pages/api/admin/arena-onboarding.js', 'pages/api/admin/hub-switches.js',
          'pages/api/admin/organizer-contacts.js', 'pages/api/admin/organizer-invites.js'].includes(file)) {
          // Organizer contacts and claims, individual history lookups, and turning a Hub feature off for every
          // player, require an auditable human administrator.
          assert.equal(config.secondFactor, 'all');
          assert.equal(config.adminSession, 'always');
          assert.deepEqual(config.machine, []);
          for (const attempt of [adminSecret, await call(loaded, 'POST', { 'x-admin-secret': ADMIN_ROUTE_SECRET })]) {
            assert.deepEqual([attempt.entered, attempt.status, attempt.code, attempt.calls],
              [false, 401, 'unauthorized', 0], file + ': a machine secret is refused');
          }
        } else {
          assert.ok(adminSecret.entered, `${file}: the admin route secret reaches the handler (${adminSecret.status} ${adminSecret.code})`);
        }
        if (config.machine.includes('cron-secret')) {
          const cron = await call(loaded, 'GET', { authorization: `Bearer ${CRON_SECRET}` });
          assert.ok(cron.entered, `${file}: the cron secret it lists reaches the handler`);
        }

        const playerRead = await call(loaded, 'GET', { authorization: bearerFor(PLAYER), cookie: await proofCookie(PLAYER) });
        const playerWrite = await call(loaded, 'POST', { authorization: bearerFor(PLAYER), cookie: await proofCookie(PLAYER) });
        const anonymousRead = await call(loaded, 'GET', {});
        if (listed) {
          // Staff routes: the handler's own check decides, so it must be reached.
          assert.ok(playerRead.entered, `${file}: a non-admin session reaches the route's own check`);
          assert.ok(playerWrite.entered, `${file}: a non-admin write with a proof reaches the route's own check`);
          if (config.machine.includes('cron-secret') === false) {
            const cron = await call(loaded, 'GET', { authorization: `Bearer ${CRON_SECRET}` });
            assert.ok(cron.entered, `${file}: a machine bearer on a read still reaches the route's own check`);
          }
        } else {
          strictRoutes.push(file);
          assert.deepEqual(
            { entered: playerRead.entered, status: playerRead.status, code: playerRead.code, calls: playerRead.calls },
            { entered: false, status: 403, code: 'forbidden', calls: 0 },
            `${file}: a non-admin read is refused before the handler runs`
          );
          assert.deepEqual(
            { entered: playerWrite.entered, status: playerWrite.status, code: playerWrite.code, calls: playerWrite.calls },
            { entered: false, status: 403, code: 'forbidden', calls: 0 },
            `${file}: a non-admin write is refused before the handler runs`
          );
          assert.deepEqual(
            { entered: anonymousRead.entered, status: anonymousRead.status, code: anonymousRead.code },
            { entered: false, status: 401, code: 'unauthorized' },
            `${file}: an anonymous read is refused before the handler runs`
          );
        }
      }
      assert.ok(strictRoutes.length >= 33, `most routes are strict, found ${strictRoutes.length}`);
      assert.ok(strictRoutes.includes('pages/api/admin/users/delete-gdpr.js'));
      assert.ok(strictRoutes.includes('pages/api/admin/venue-contributions.js'));
      // emergency-cleanup was retired to a 410 tombstone on 2026-12-10 (lane WH-D5).
      assert.ok(!strictRoutes.includes('pages/api/admin/emergency-cleanup.js'));
      assert.ok(strictRoutes.includes('pages/api/admin/load-test.js'));
    } finally {
      _setAdminSecondFactorDepsForTests(null);
    }
  });
});

// ------------------------------------------------------------------ 4. the list is exact

test('a route opts out of the admin rule only if it is listed here, and every entry still holds the check it names', () => {
  if (!ON_FIXED_SOURCE) return;
  const optedOut = [];
  for (const file of WRAPPED_ROUTES) {
    const source = read(file);
    const exported = source.match(/^export default withAdminSecondFactor\(.*$/m);
    assert.ok(exported, `${file} is exported through withAdminSecondFactor`);
    if (/adminSession\s*:/.test(exported[0]) && !/adminSession: 'always'/.test(exported[0])) optedOut.push(file);
    // The option is written on the export line, as a literal, so this law can read it.
    assert.doesNotMatch(exported[0], /adminSession:\s*(?!\s|'always'|'handler')/, `${file}: adminSession is a literal on the export line`);
    assert.doesNotMatch(exported[0], /\.\.\.|options\b|opts\b/, `${file}: the options are written out, not spread from a variable`);
  }
  assert.deepEqual(optedOut.sort(), Object.keys(HANDLER_AUTHORISED).sort(),
    'a route that passes adminSession: handler must be added to HANDLER_AUTHORISED with the check it relies on, and a stale entry removed');
  for (const [file, entry] of Object.entries(HANDLER_AUTHORISED)) {
    assert.match(read(file), entry.check, `${file} still makes its own check (${entry.why})`);
    assert.ok(entry.why.length > 10);
  }
  // Operator-console routes use the operator wrapper, which refuses a route
  // whose permission is unknown; nothing under pages/api/horses may reach for
  // the admin wrapper's opt-out instead.
  for (const file of listFiles('pages/api/horses')) {
    assert.doesNotMatch(read(file), /adminSession: 'handler'/, file);
  }
});

test('the wrapper source states the default and fails closed on an unreadable profile', () => {
  if (!ON_FIXED_SOURCE) return;
  const source = read('src/lib/adminSecondFactor.js');
  assert.match(source, /const adminSession = options\.adminSession === 'handler' \? 'handler' : 'always';/);
  assert.doesNotMatch(source, /options\.adminSession === 'always' \? 'always' : 'handler'/);
  assert.match(source, /Admin Access Could Not Be Checked\. Try Again/);
});
