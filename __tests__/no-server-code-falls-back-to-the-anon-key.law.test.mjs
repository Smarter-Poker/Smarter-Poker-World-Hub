/**
 * LAW (2026-12-11, security wave 2): NO SERVER CODE FALLS BACK FROM THE SERVER
 * KEY TO THE PUBLIC ANON KEY.
 *
 * About 240 server files built their database client with
 *   process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
 * and the shared createClient did the same for a caller that passed no key.
 * With the server key missing every one of them silently ran as the anon
 * role: reads came back empty, writes were refused, and routes answered
 * "not found" or "0" instead of a server fault. They now ask
 * src/lib/server/serviceRoleKey.js, which returns the server key
 * (SUPABASE_SECRET_KEY first, then the legacy name) or fails closed: a logged
 * [SERVICE_ROLE_KEY_MISSING] alert and a 503 with code SERVICE_ROLE_KEY_MISSING.
 *
 * Proofs:
 *   1. source: the fallback (either order, any spacing, one line or several)
 *      appears in no file under pages/, src/, lib/, app/ or
 *      vendor/commander-shared/src, except the DEFERRED files below, each of
 *      which must still have it (the list only shrinks);
 *   2. the resolver never returns the anon key, prefers the app's own secret
 *      key, and answers 503;
 *   3. the shared createClient override never builds an anon client for a
 *      caller that names no key;
 *   4. execution: real routes run with the server key ABSENT and an anon key
 *      present answer 503 SERVICE_ROLE_KEY_MISSING and never build a client
 *      with the anon key. FAILS before the change (they built an anon client
 *      and answered 401/404/200/500).
 * Pre-fix run: NO_ANON_FALLBACK_SOURCE_ROOT=<checkout of the base> node --experimental-vm-modules --test <this file>
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE_ROOT = process.env.NO_ANON_FALLBACK_SOURCE_ROOT ? resolve(process.env.NO_ANON_FALLBACK_SOURCE_ROOT) : ROOT;
const ANON = 'law-test-public-anon-key-0123456789';
const SECRET = 'sb_secret_lawtestlawtestlawtest0123';

export const FALLBACK = /SERVICE_ROLE_KEY['"]?\s*\)?\s*\|\|[^;,{}]{0,160}?ANON_KEY|ANON_KEY['"]?\s*\)?\s*\|\|[^;,{}]{0,160}?SERVICE_ROLE_KEY/;
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');

// Files changed by open pull requests on 2026-12-11. Converting them here
// would collide with that work; each converts once its PR merges. The list
// may only shrink: an entry that no longer has the fallback must be removed.
const DEFERRED = {
  'pages/api/auth/commander-sso.js': 'open PR #3959',
  'pages/api/auth/mfa/send-code.js': 'open PR #3962',
  'pages/api/email/send-verification.js': 'open PR #3962',
  'pages/api/poker-brain/decide.js': 'open PR #3960',
  'pages/api/poker/checkins.js': 'open PR #3960',
  'pages/api/poker/checkins/streak.js': 'open PR #3958',
  'pages/api/poker/engine/tournament.js': 'open PR #3960',
  'pages/api/poker/venue-alerts.js': 'open PR #3960',
  'pages/api/public/venue/[id].js': 'open PR #3960',
  'pages/api/sms/send-otp.js': 'open PR #3962',
  'pages/api/social/pages/games.js': 'open PR #3960',
  'pages/api/social/upload-url.js': 'open PR #3958',
  'pages/api/venues/[...slug].js': 'open PR #3960',
  'pages/hub/social-pages/[pageId].js': 'open PR #3960',
  // Dead in this app (every caller imports the fixed local override
  // src/lib/home-games/rpcBridge.js; scripts/check-vendor-drift.mjs CHECK B).
  // Fixed upstream in Smarter-Poker/commander-shared#135. The pre-commit auth
  // scan refuses any edit to this file because a comment in it names
  // supabase.auth.getUser, so it comes back with the next vendor refresh.
  'vendor/commander-shared/src/lib/home-games/rpcBridge.js': 'commander-shared#135 (vendor refresh)',
};

const SCANNED = ['pages', 'src', 'lib', 'app', 'vendor/commander-shared/src', 'middleware.ts', 'middleware.js', 'instrumentation.js'];
function walk(rel, out = []) {
  const abs = join(SOURCE_ROOT, rel);
  if (!existsSync(abs)) return out;
  if (!statSync(abs).isDirectory()) { out.push(rel); return out; }
  for (const name of readdirSync(abs)) if (name !== 'node_modules') walk(`${rel}/${name}`, out);
  return out;
}
function serverFiles() {
  // The checkout's tracked files; a plain tree (the pre-fix run) is walked.
  const out = SOURCE_ROOT === ROOT
    ? execFileSync('git', ['ls-files', '--', ...SCANNED], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8 }).split('\n').filter(Boolean)
    : SCANNED.flatMap((rel) => walk(rel));
  return out.filter((f) => /\.(m?js|cjs|jsx|ts|tsx)$/.test(f) && !/(^|\/)(__tests__|tests?)\//.test(f) && !/\.test\./.test(f));
}

test('source: no server file falls back from the server key to the anon key', () => {
  const files = serverFiles();
  assert.ok(files.length > 1000, `the scan really reads the tree (${files.length} files)`);
  const offenders = files.filter((f) => FALLBACK.test(stripComments(readFileSync(join(SOURCE_ROOT, f), 'utf8'))));
  const unexpected = offenders.filter((f) => !(f in DEFERRED));
  assert.deepEqual(unexpected, [], 'use requireServiceRoleKey / serviceRoleKeyOrNull from src/lib/server/serviceRoleKey.js');
  for (const f of Object.keys(DEFERRED)) {
    assert.ok(offenders.includes(f), `${f} no longer falls back: remove it from DEFERRED`);
  }
});

test('source: the scan recognises every fallback shape it guards against', () => {
  for (const shape of [
    'const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;',
    "createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY ||\n    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-key')",
    'const k = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;',
    "const k = getEnv('SUPABASE_SERVICE_ROLE_KEY') || getEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY');",
    'const k = env.NEXT_PUBLIC_SUPABASE_ANON_KEY || env.SUPABASE_SERVICE_ROLE_KEY;',
    'const r = key || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;',
  ]) assert.ok(FALLBACK.test(shape), shape);
  for (const fine of [
    "const key = requireServiceRoleKey('x');",
    'const key = typeof window !== "undefined"\n  ? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY\n  : serviceRoleKeyOrNull("x");',
    'const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;\nconst service = process.env.SUPABASE_SERVICE_ROLE_KEY;',
  ]) assert.ok(!FALLBACK.test(fine), fine);
});

// ── the resolver ─────────────────────────────────────────────────────────────
async function withEnv(env, fn) {
  const names = ['SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'NEXT_PUBLIC_SUPABASE_URL'];
  const before = Object.fromEntries(names.map((n) => [n, process.env[n]]));
  for (const n of names) delete process.env[n];
  Object.assign(process.env, env);
  try { return await fn(); } finally {
    for (const n of names) { if (before[n] === undefined) delete process.env[n]; else process.env[n] = before[n]; }
  }
}
function quietErrors() {
  const lines = [];
  const original = console.error;
  console.error = (...a) => { lines.push(a.join(' ')); };
  return { lines, restore: () => { console.error = original; } };
}

test('resolver: the server key or a 503, never the anon key; the app\'s own secret key first', async () => {
  const mod = existsSync(join(SOURCE_ROOT, 'src/lib/server/serviceRoleKey.js')) ? await loadWith('src/lib/server/serviceRoleKey.js', {}) : null;
  assert.ok(mod, 'src/lib/server/serviceRoleKey.js exists');
  const log = quietErrors();
  try {
    await withEnv({ NEXT_PUBLIC_SUPABASE_ANON_KEY: ANON }, () => {
      let thrown = null;
      try { mod.requireServiceRoleKey('law'); } catch (e) { thrown = e; }
      assert.equal(thrown?.code, 'SERVICE_ROLE_KEY_MISSING');
      assert.equal(thrown?.statusCode, 503);
      assert.equal(mod.serviceRoleKeyOrNull('law'), null);
      assert.equal(log.lines.filter((l) => l.includes('[SERVICE_ROLE_KEY_MISSING]')).length, 1, 'one alert line per process');
      const res = { headers: {}, headersSent: false, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; this.headersSent = true; return this; } };
      assert.equal(mod.sendServiceKeyMissing(res, thrown), true);
      assert.equal(res.statusCode, 503);
      assert.equal(res.body.code, 'SERVICE_ROLE_KEY_MISSING');
      assert.equal(mod.sendServiceKeyMissing(res, new Error('other')), false);
    });
    await withEnv({ NEXT_PUBLIC_SUPABASE_ANON_KEY: ANON, SUPABASE_SERVICE_ROLE_KEY: 'legacy-server-key-0123456789' }, () => {
      assert.equal(mod.requireServiceRoleKey('law'), 'legacy-server-key-0123456789');
    });
    await withEnv({ SUPABASE_SECRET_KEY: SECRET, SUPABASE_SERVICE_ROLE_KEY: 'legacy-server-key-0123456789' }, () => {
      assert.equal(mod.requireServiceRoleKey('law'), SECRET);
    });
    await withEnv({ SUPABASE_SECRET_KEY: 'sb_publishable_notaserverkey0123456', NEXT_PUBLIC_SUPABASE_ANON_KEY: ANON }, () => {
      assert.throws(() => mod.requireServiceRoleKey('law'), /not configured/);
    });
  } finally { log.restore(); }
});

// ── loading real modules with doubles ────────────────────────────────────────
function synthetic(exported) {
  const keys = Object.keys(exported);
  return new vm.SyntheticModule(keys, function () { for (const k of keys) this.setExport(k, exported[k]); });
}
function resolveFile(base) {
  for (const c of [base, `${base}.js`, `${base}.mjs`, join(base, 'index.js')]) if (existsSync(c) && !c.endsWith('/')) return c;
  return null;
}
async function loadWith(relativePath, doubles) {
  const absolute = join(SOURCE_ROOT, relativePath);
  const seen = new Map();
  const dyn = (file) => async (s) => { const m = await link(s, { identifier: file }); if (m.status === 'unlinked') await m.link(link); if (m.status === 'linked') await m.evaluate(); return m; };
  async function link(specifier, referencing) {
    const fromFile = referencing?.identifier || absolute;
    for (const [suffix, value] of Object.entries(doubles)) {
      if (specifier === suffix || specifier.endsWith(suffix)) return synthetic(value);
    }
    if (!specifier.startsWith('.')) {
      const ns = await import(specifier);
      return synthetic({ ...ns, ...(('default' in ns) ? {} : { default: ns }) });
    }
    const file = resolveFile(resolve(dirname(fromFile), specifier));
    if (!file) throw new Error(`Cannot resolve ${specifier} from ${fromFile}`);
    if (seen.has(file)) return seen.get(file);
    const text = readFileSync(file, 'utf8');
    if (!/supabase|serverAuth|serviceRoleKey/i.test(text) || /module\.exports|require\(/.test(text) && !/^import /m.test(text)) {
      const ns = await import(pathToFileURL(file).href);
      const mod = synthetic({ ...ns, ...(('default' in ns) ? {} : { default: ns }) });
      seen.set(file, mod);
      return mod;
    }
    const mod = new vm.SourceTextModule(text, { identifier: file, importModuleDynamically: dyn(file) });
    seen.set(file, mod);
    return mod;
  }
  const root = new vm.SourceTextModule(readFileSync(absolute, 'utf8'), { identifier: absolute, importModuleDynamically: dyn(absolute) });
  await root.link(link);
  await root.evaluate();
  return root.namespace;
}

test('shared client: a caller that names no key never gets an anon client', async () => {
  const built = [];
  const shared = { createClient: (_url, key) => { built.push(key); return { from: () => ({}) }; } };
  const log = quietErrors();
  try {
    await withEnv({ NEXT_PUBLIC_SUPABASE_ANON_KEY: ANON, NEXT_PUBLIC_SUPABASE_URL: 'https://law.invalid' }, async () => {
      const ns = await loadWith('src/lib/supabaseServerClient.js', { '@smarter-poker/commander-shared/lib/supabaseServerClient': shared });
      let client;
      assert.doesNotThrow(() => { client = ns.createClient('https://law.invalid', process.env.SUPABASE_SERVICE_ROLE_KEY); }, 'building at import must not throw');
      assert.throws(() => client.from('profiles'), (e) => e.code === 'SERVICE_ROLE_KEY_MISSING');
      assert.ok(!built.includes(ANON), 'no client was built with the anon key');
      ns.createClient('https://law.invalid', 'explicit-anon-for-a-caller-token');
      assert.deepEqual(built, ['explicit-anon-for-a-caller-token'], 'a named key is passed through');
    });
    await withEnv({ SUPABASE_SERVICE_ROLE_KEY: 'legacy-server-key-0123456789' }, async () => {
      const ns = await loadWith('src/lib/supabaseServerClient.js', { '@smarter-poker/commander-shared/lib/supabaseServerClient': shared });
      built.length = 0;
      ns.createClient('https://law.invalid');
      assert.deepEqual(built, ['legacy-server-key-0123456789']);
    });
  } finally { log.restore(); }
});

// ── execution: real routes without the server key ───────────────────────────
function fakeRes() {
  return {
    statusCode: 200, headers: {}, body: undefined, headersSent: false,
    setHeader(n, v) { this.headers[String(n).toLowerCase()] = v; return this; },
    getHeader(n) { return this.headers[String(n).toLowerCase()]; },
    removeHeader(n) { delete this.headers[String(n).toLowerCase()]; },
    status(c) { this.statusCode = c; return this; },
    json(v) { this.body = v; this.headersSent = true; return this; },
    send(v) { this.body = v; this.headersSent = true; return this; },
    end() { this.headersSent = true; return this; },
  };
}
function recordingClient(key, built) {
  built.push(key);
  const builder = new Proxy(function () {}, {
    get(_t, prop) {
      if (prop === 'then') return (ok, ko) => Promise.resolve({ data: null, error: null, count: 0 }).then(ok, ko);
      return () => builder;
    },
    apply() { return builder; },
  });
  return {
    from: () => builder, rpc: () => builder, storage: { from: () => builder },
    auth: { getUser: async () => ({ data: { user: null }, error: { message: 'no session' } }), getClaims: async () => ({ data: null, error: { message: 'no' } }) },
  };
}

const ROUTES = [
  ['pages/api/social/share-count.js', { method: 'POST', body: { postId: 'p', destination: 'copy' } }],
  ['pages/api/auth/mfa/check-trusted.js', { method: 'POST', body: {} }],
  ['pages/api/hendonmob/auto-sync.js', { method: 'GET' }],
  ['pages/api/home-games/tables/[tableId]/start.js', { method: 'POST', body: {} }],
  ['pages/api/news/articles.js', { method: 'GET' }],
  ['pages/api/rewards/daily-login.js', { method: 'GET' }],
  ['pages/api/poker/checkins/global-leaderboard.js', { method: 'GET' }],
  ['pages/api/rewards/share.js', { method: 'POST', body: {} }],
  ['pages/api/social/live-session.js', { method: 'GET' }],
  ['pages/api/employee/venues.js', { method: 'GET' }],
];

for (const [route, request] of ROUTES) {
  test(`execution: ${route} without the server key answers 503 and never runs as anon (FAILS before the change)`, async () => {
    const built = [];
    const log = quietErrors();
    const warn = console.warn;
    console.warn = () => {};
    try {
      await withEnv({ NEXT_PUBLIC_SUPABASE_ANON_KEY: ANON, NEXT_PUBLIC_SUPABASE_URL: 'https://law.invalid' }, async () => {
        const ns = await loadWith(route, {
          'src/lib/supabaseServerClient': { createClient: (_u, key) => recordingClient(key, built) },
          'src/lib/supabaseServerClient.js': { createClient: (_u, key) => recordingClient(key, built) },
          '@supabase/supabase-js': { createClient: (_u, key) => recordingClient(key, built) },
          'src/lib/serverAuth': {
            getServerUserWithFallback: async (_req, client) => { if (client) client.from('auth_probe'); return { user: { id: '0f8fad5b-d9cb-469f-a165-70867728950e' }, error: null, status: 200 }; },
            getServerUser: async () => ({ id: '0f8fad5b-d9cb-469f-a165-70867728950e' }),
            verifySupabaseJwt: async () => null,
          },
          'src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: new Proxy({}, { get: () => ({ max: 1000, windowMs: 1000 }) }), rateLimit: () => true },
          'src/lib/apiErrorHandler': { reportApiError: () => {}, withErrorHandler: (h) => h },
        });
        const res = fakeRes();
        await ns.default({ method: request.method, body: request.body, query: {}, url: `/${route}`,
          headers: { authorization: 'Bearer law-test-token-0123456789abcdef', 'content-type': 'application/json' },
          socket: { remoteAddress: '127.0.0.1' } }, res);
        assert.ok(!built.includes(ANON), `${route} built a client with the anon key`);
        assert.equal(res.statusCode, 503, `${route} answered ${res.statusCode} ${JSON.stringify(res.body)}`);
        assert.equal(res.body?.code, 'SERVICE_ROLE_KEY_MISSING');
      });
    } finally { log.restore(); console.warn = warn; }
  });
}
