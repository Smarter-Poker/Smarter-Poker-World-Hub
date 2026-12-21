/**
 * CALLER-OWNED ROUTES ACT AS THE CALLER (2026-12-10, security swarm W3-A).
 *
 * These routes read or change rows that belong to the signed-in caller alone
 * (notifications, device sessions, assistant, live-help and Geeves threads,
 * Sandbox and Training history). They used the service-role client, which
 * bypasses row-level security, so one missing `.eq('user_id', ...)` would have
 * returned or changed every account's rows. They now send those queries
 * through src/lib/server/callerSupabase.js: the caller's own token, the
 * publishable key, and the database's row policies (read from production's
 * pg_policies on 2026-12-10: each table below has an auth.uid() = user_id rule
 * for the command the route runs).
 *
 * Each case runs the REAL route file. The service-role client is a double that
 * records every table it is asked for; the caller client is another. A case
 * FAILS before the fix (the table went through the service role) and passes
 * after it (the table went through the caller's client, with the caller's
 * token). Run as build-safety-gate CHECK 8 does:
 *   node --experimental-vm-modules --test __tests__/caller-owned-routes-act-as-the-caller.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE_ROOT = process.env.H2_SOURCE_ROOT ? resolve(process.env.H2_SOURCE_ROOT) : ROOT;
const ME = '0f8fad5b-d9cb-469f-a165-70867728950e';
const TOKEN = 'unit-test-caller-access-token-not-a-jwt-0123456789';
const SESSION = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

function fakeDb(label, log) {
  const from = (table) => {
    log.push({ via: label, table });
    const builder = new Proxy({}, {
      get(_t, prop) {
        if (prop === 'then') {
          return (ok, ko) => Promise.resolve({ data: [], error: null, count: 0 }).then(ok, ko);
        }
        if (prop === 'maybeSingle' || prop === 'single') return () => Promise.resolve({ data: null, error: null });
        return () => builder;
      },
    });
    return builder;
  };
  return {
    from,
    rpc: async (name) => { log.push({ via: label, table: `rpc:${name}` }); return { data: null, error: null }; },
    auth: { getUser: async () => ({ data: { user: { id: ME } }, error: null }), getClaims: async () => ({ data: { claims: { sub: ME } }, error: null }) },
    storage: { from: () => ({}) },
  };
}

function synthetic(exported) {
  const keys = Object.keys(exported);
  return new vm.SyntheticModule(keys, function () { for (const k of keys) this.setExport(k, exported[k]); });
}

function resolveFile(base) {
  for (const c of [base, `${base}.js`, `${base}.mjs`, join(base, 'index.js')]) if (existsSync(c) && !c.endsWith('/')) return c;
  return null;
}

/** Load a route with the given doubles; every other import is the real module. */
async function loadWith(relativePath, doubles) {
  const absolute = join(SOURCE_ROOT, relativePath);
  const seen = new Map();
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
    if (!/supabase|serverAuth|callerSupabase/i.test(text) || /module\.exports|require\(/.test(text) && !/^import /m.test(text)) {
      // A module that cannot reach the database is used as it is.
      const ns = await import(pathToFileURL(file).href);
      const mod = synthetic({ ...ns, ...(('default' in ns) ? {} : { default: ns }) });
      seen.set(file, mod);
      return mod;
    }
    const mod = new vm.SourceTextModule(readFileSync(file, 'utf8'), {
      identifier: file,
      importModuleDynamically: async (s) => { const m = await link(s, { identifier: file }); if (m.status === 'unlinked') await m.link(link); if (m.status === 'linked') await m.evaluate(); return m; },
    });
    seen.set(file, mod);
    return mod;
  }
  const root = new vm.SourceTextModule(readFileSync(absolute, 'utf8'), {
    identifier: absolute,
    importModuleDynamically: async (s) => { const m = await link(s, { identifier: absolute }); if (m.status === 'unlinked') await m.link(link); if (m.status === 'linked') await m.evaluate(); return m; },
  });
  await root.link(link);
  await root.evaluate();
  return root.namespace;
}

function fakeRes() {
  return {
    statusCode: 200, headers: {}, body: undefined, headersSent: false,
    setHeader(n, v) { this.headers[String(n).toLowerCase()] = v; return this; },
    getHeader(n) { return this.headers[String(n).toLowerCase()]; },
    status(c) { this.statusCode = c; return this; },
    json(v) { this.body = v; this.headersSent = true; return this; },
    send(v) { this.body = v; this.headersSent = true; return this; },
    end() { this.headersSent = true; return this; },
  };
}

async function run(route, { method = 'GET', body, query = {} } = {}) {
  const env = { NEXT_PUBLIC_SUPABASE_URL: 'https://unit-test.invalid', SUPABASE_SERVICE_ROLE_KEY: 'unit-test-service-role-key-0123456789' };
  const before = {};
  for (const [k, v] of Object.entries(env)) { before[k] = process.env[k]; process.env[k] = v; }
  try {
  const log = [];
  const tokens = [];
  const service = fakeDb('service', log);
  const caller = fakeDb('caller', log);
  const user = { id: ME, email: 'unit@test.invalid' };
  const ns = await loadWith(route, {
    'src/lib/supabaseServerClient': { createClient: () => service },
    'src/lib/supabaseServerClient.js': { createClient: () => service },
    'src/lib/serverAuth': {
      getServerUserWithFallback: async () => ({ user, error: null, status: 200 }),
      getServerUser: async () => user,
      verifySupabaseJwt: async () => null,
    },
    'src/lib/auth-middleware': { requireAuth: async () => user, optionalAuth: async () => user },
    // Supply an already-authorized DM so the real route must ask about
    // the caller's platform role before resolving any private name.
    ...(route === 'pages/api/messenger/get-conversations.js' ? {
      'src/lib/messengerWorkspace.mjs': {
        getMessengerWorkspace: async () => ({ success: true, conversations: [{ otherUser: { id: SESSION } }] }),
      },
    } : {}),
    'src/lib/server/callerSupabase': {
      callerSupabase: (req) => { tokens.push(req?.headers?.authorization); return caller; },
      bearerTokenFrom: () => TOKEN,
    },
    'src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: new Proxy({}, { get: () => ({ max: 1000, windowMs: 1000 }) }) },
    'src/lib/apiErrorHandler': { reportApiError: () => {}, withErrorHandler: (h) => h },
    '@supabase/supabase-js': { createClient: () => service },
  });
  const req = {
    method, body, query, url: `/${route}`,
    headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
    socket: { remoteAddress: '127.0.0.1' },
  };
  const res = fakeRes();
  await ns.default(req, res);
  return { log, tokens, res };
  } finally {
    for (const [k, v] of Object.entries(before)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
}

const CASES = [
  ['pages/api/messenger/get-conversations.js', { method: 'POST', body: { workspace: 'dock' } }, ['rpc:fn_is_platform_admin']],
  // 2026-12-11 (security wave 2): the last caller-owned routes from the W3-A
  // backlog. Policies and column grants read the same day (profiles: SELECT
  // and UPDATE of hendon_* / display_name / username for authenticated, own
  // row on UPDATE; academy_*: SELECT user_id = auth.uid()).
  ['pages/api/hendonmob/sync.js', { method: 'GET' }, ['profiles']],
  ['pages/api/training/drill-pack.js', { method: 'POST', body: { gameId: 'cash-002' } }, ['profiles']],
  ['pages/api/training/academy/assessment.js', { method: 'GET', query: { type: 'warmup', targetId: 'mistake-vault' } }, ['academy_enrollments', 'academy_review_queue', 'academy_lesson_progress']],
  ['pages/api/notifications/center.js', { method: 'POST', body: { command: 'mark', revision: 0 } }, ['personal_notifications']],
  ['pages/api/notifications/mark-read.js', { method: 'POST', body: {} }, ['notifications', 'personal_notifications']],
  ['pages/api/notifications/mark-seen.js', { method: 'POST', body: {} }, ['notifications']],
  ['pages/api/notifications/delete.js', { method: 'POST', body: { id: SESSION } }, ['rpc:dismiss_personal_notifications']],
  ['pages/api/notifications/unread-count.js', { method: 'GET' }, ['personal_notifications']],
  ['pages/api/notifications/feed.js', { method: 'GET', query: { bust: '1' } }, ['personal_notifications']],
  ['pages/api/notifications/list.js', { method: 'GET' }, ['personal_notifications']],
  ['pages/api/user/get-header-stats.js', { method: 'GET' }, ['personal_notifications']],
  ['pages/api/auth/sessions/list.js', { method: 'GET' }, ['user_sessions']],
  ['pages/api/auth/sessions/revoke.js', { method: 'POST', body: { sessionId: SESSION } }, ['user_sessions']],
  ['pages/api/geeves/conversations.js', { method: 'GET' }, ['geeves_conversations']],
  ['pages/api/live-help/conversations.js', { method: 'GET' }, ['live_help_conversations']],
  ['pages/api/live-help/get-conversation.js', { method: 'GET', query: { conversationId: SESSION } }, ['live_help_conversations']],
  ['pages/api/assistant/stats.js', { method: 'GET' }, ['user_assistant_stats', 'sandbox_sessions', 'ca_hand_facts']],
  ['pages/api/sandbox/_routes/coach-accuracy.js', { method: 'GET' }, ['sandbox_coach_accuracy', 'sandbox_coach_results']],
  ['pages/api/sandbox/_routes/macro-analysis.js', { method: 'GET' }, ['sandbox_coach_results']],
  ['pages/api/sandbox/_routes/saved-hands.js', { method: 'GET' }, ['sandbox_saved_hands']],
  ['pages/api/sandbox/_routes/session-stats.js', { method: 'GET' }, ['sandbox_coach_accuracy', 'sandbox_coach_results']],
  ['pages/api/sandbox/_routes/sessions.js', { method: 'GET' }, ['sandbox_sessions']],
  ['pages/api/gto/get-weak-spots.js', { method: 'GET' }, ['training_sessions']],
  ['pages/api/gto/generate-adaptive.js', { method: 'POST', body: {} }, ['training_sessions']],
  ['pages/api/training/analytics.js', { method: 'GET' }, ['training_sessions']],
  ['pages/api/training/diagnostic.js', { method: 'GET' }, ['training_answers']],
  ['pages/api/training/get-progress.js', { method: 'GET' }, ['training_progress']],
  ['pages/api/training/get-sessions.js', { method: 'GET' }, ['training_sessions']],
  ['pages/api/training/gto-reports.js', { method: 'GET' }, ['training_sessions']],
  ['pages/api/training/leak-review-queue.js', { method: 'GET' }, ['training_answers']],
  ['pages/api/training/recommendations.js', { method: 'GET' }, ['training_sessions']],
  ['pages/api/training/coaching-summary.js', { method: 'POST', body: { sessionId: SESSION } }, ['training_sessions']],
  // 2026-12-11 (security lane X3), policies read the same day.
  ['pages/api/poker/checkins/streak.js', { method: 'GET' }, ['venue_checkins']],
  ['pages/api/video/transcode-status.js', { method: 'GET', query: { postId: '7c9e6679-7425-40de-944b-e07fc1f90ae7' } }, ['social_posts']],
  ['pages/api/live/heartbeat.js', { method: 'POST', body: { stream_id: SESSION } }, ['live_streams']],
  ['pages/api/live/leave-stream.js', { method: 'POST', body: { stream_id: SESSION } }, ['live_viewers']],
];

for (const [route, request, tables] of CASES) {
  test(`${route}: the caller's own rows are read through the caller's token, never the service role (FAILS before the fix)`, async () => {
    const { log, tokens } = await run(route, request);
    for (const table of tables) {
      const viaService = log.filter((q) => q.table === table && q.via === 'service');
      const viaCaller = log.filter((q) => q.table === table && q.via === 'caller');
      assert.equal(viaService.length, 0, `${table} went through the service-role client`);
      assert.ok(viaCaller.length > 0, `${table} was not queried through the caller client (log: ${JSON.stringify(log)})`);
    }
    assert.ok(tokens.length > 0 && tokens.every((t) => t === `Bearer ${TOKEN}`), 'the caller client is built from this request');
  });
}

test('every route that imports callerSupabase is covered here', async () => {
  const { execFileSync } = await import('node:child_process');
  const importing = execFileSync('git', ['grep', '-l', 'server/callerSupabase', '--', 'pages/api'], { cwd: ROOT, encoding: 'utf8' })
    .split('\n').filter(Boolean).sort();
  const converted = CASES.map(([r]) => r);
  assert.deepEqual(importing, [...converted].sort(), 'a route that reads as the caller needs a case above');
  for (const r of converted) {
    assert.match(readFileSync(join(ROOT, r), 'utf8'), /callerSupabase/, `${r} imports callerSupabase`);
  }
  assert.ok(converted.length >= 20);
});

test('callerSupabase sends the caller token with the publishable key, never the service key, and refuses without a token', async () => {
  const made = [];
  const ns = await loadWith('src/lib/server/callerSupabase.js', {
    '../supabaseServerClient': { createClient: (url, key, options) => { made.push({ url, key, options }); return {}; } },
  });
  const env = { SUPABASE_SERVICE_ROLE_KEY: 'unit-test-service-role-key-not-real', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'unit-test-publishable-key-not-real', NEXT_PUBLIC_SUPABASE_URL: 'https://unit-test.invalid' };
  const before = {};
  for (const [k, v] of Object.entries(env)) { before[k] = process.env[k]; process.env[k] = v; }
  try {
    ns.callerSupabase({ headers: { authorization: `Bearer ${TOKEN}` } });
    ns.callerSupabase(TOKEN);
    assert.equal(made.length, 2);
    for (const m of made) {
      assert.equal(m.key, 'unit-test-publishable-key-not-real');
      assert.notEqual(m.key, env.SUPABASE_SERVICE_ROLE_KEY);
      assert.equal(m.options.global.headers.Authorization, `Bearer ${TOKEN}`);
      assert.equal(m.options.auth.persistSession, false);
    }
    assert.throws(() => ns.callerSupabase({ headers: {} }), /no caller token/);
    assert.throws(() => ns.callerSupabase({ headers: { authorization: 'Basic abc' } }), /no caller token/);
    assert.equal(ns.bearerTokenFrom({ headers: { authorization: `bearer ${TOKEN}` } }), TOKEN);
  } finally {
    for (const [k, v] of Object.entries(before)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});
