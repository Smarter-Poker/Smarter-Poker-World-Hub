/**
 * Security lane WH-E2 (2026-12-10). The Lows and Mediums the 2026-12-10 World
 * Hub route audits left open, each run through its real handler (or real
 * library module) with every import replaced by a stand-in. No network, no
 * database, no credentials.
 *
 *   1. GET /api/training/health ran eight count queries per hit behind an
 *      in-memory per-instance limiter only. One probe per instance per window
 *      now serves every caller.
 *   2. src/lib/clawbot.js verifyCronAuth said yes to every request when
 *      NODE_ENV was 'development'.
 *   3. POST and PUT /api/social/pages/posts stored media_urls as sent.
 *   4. POST /api/messenger/send-message let a player send message_type
 *      'system'.
 *   5. POST /api/auth/ensure-profile took the email from the body, matched it
 *      against every profile and updated the matched profile.
 *   6. Six signed-in model routes (translate, live help, dealer reference,
 *      three avatar generators) had no durable per-account cost limit.
 *   7. The /api/mcp SSE branch held an anonymous connection open until the
 *      function timed out.
 *   8. /api/admin/scraper-health fell back to the anon key.
 *   9. /api/training/study-groups (list and detail) returned the owner's
 *      account id to signed-in viewers.
 *  10. Fifteen public reads had no rate limit at all.
 *
 * Restricted cases fail on the code before the fix:
 *   ROUTE_SOURCE_REF=HEAD node --experimental-vm-modules --test <this file>
 * (run against the commit before this lane's change).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import * as exactEmailPattern from '../src/lib/security/exactEmailPattern.mjs';
import { fakeDb, fakeRes, loadRoute, routeSource } from './helpers/route-harness.mjs';
import * as pacedRouteBudget from '../src/lib/requestPace/pacedRouteBudget.mjs';

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const ENV = { NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid', SUPABASE_SERVICE_ROLE_KEY: 'unit-test' };

const baseName = (specifier) => specifier.split('/').at(-1).replace(/\.(mjs|cjs|js)$/, '');

/**
 * Every import of the route as a recording stand-in, with `overrides` taking
 * precedence. Built from the source that is actually loaded, so the same test
 * runs against the tree before the fix (ROUTE_SOURCE_REF).
 */
async function stubbedImports(routePath, overrides, touched) {
  const source = await routeSource(routePath);
  const imports = {};
  const stub = (name) => function stubbed(...args) {
    touched.push(name);
    return new Proxy(function chain() {}, {
      get(_t, prop) {
        if (prop === 'then') return (resolve) => resolve({ data: null, error: null, count: 0 });
        return (..._a) => this;
      },
      apply() { return this; },
    });
  };
  for (const match of source.matchAll(/^import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"];?/gm)) {
    const clause = match[1];
    const name = baseName(match[2]);
    if (overrides[name]) { imports[name] = overrides[name]; continue; }
    const exports = {};
    const defaultName = clause.match(/^([A-Za-z_$][\w$]*)/);
    if (defaultName) exports.default = stub(`${name}.default`);
    const named = clause.match(/\{([^}]*)\}/);
    if (named) {
      for (const part of named[1].split(',').map((p) => p.trim()).filter(Boolean)) {
        const exported = part.split(/\s+as\s+/)[0].trim();
        exports[exported] = stub(`${name}.${exported}`);
      }
    }
    imports[name] = exports;
  }
  return imports;
}

// ── 1. Training health ───────────────────────────────────────────────────────

async function healthRoute(counter) {
  const db = {
    from(table) {
      counter.push(table);
      const chain = new Proxy({}, {
        get(_t, prop) {
          if (prop === 'then') return (resolve) => resolve({ data: [{ id: 1 }], count: 40, error: null });
          return () => chain;
        },
      });
      return chain;
    },
    async rpc(name) { counter.push(`rpc:${name}`); return { data: [{ game_id: 'g1', active_count: 30 }], error: null }; },
  };
  return loadRoute('pages/api/training/health.js', {
    imports: {
      supabaseServerClient: { createClient: () => db },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {} } },
      trainingApiUtils: { withTiming() {} },
      apiErrorHandler: { reportApiError() {} },
      TRAINING_LIBRARY: { default: [{ id: 'g1' }] },
      pioV31GameIds: { PIO_V31_CATALOG_GAME_IDS: ['g1'] },
    },
    globals: { process: { env: ENV } },
  });
}

test('restricted: callers of the training health probe share one database probe (FAILS before the fix)', async () => {
  const counter = [];
  const route = await healthRoute(counter);
  const first = fakeRes();
  await route.default({ method: 'GET', headers: {}, query: {} }, first);
  const second = fakeRes();
  await route.default({ method: 'GET', headers: { 'x-real-ip': '203.0.113.9' }, query: {} }, second);
  const third = fakeRes();
  await Promise.all([route.default({ method: 'GET', headers: {}, query: {} }, third), route.default({ method: 'GET', headers: {}, query: {} }, fakeRes())]);
  assert.equal(first.statusCode, 200, JSON.stringify(first.body));
  assert.equal(counter.length, 8, `one probe of eight reads for four callers, got ${counter.length}: ${counter.join(', ')}`);
  assert.equal(second.body.slo.solvedSpotsValidated, 40);
  assert.equal(second.body.timestamp, first.body.timestamp, 'the shared answer says when it was measured');
});

test('legitimate: the health answer still reports status, checks and SLO figures, and stays uncached by the CDN', async () => {
  const route = await healthRoute([]);
  const res = fakeRes();
  await route.default({ method: 'GET', headers: {}, query: {} }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.status, 'ok');
  assert.equal(res.body.checks.supabase, 'ok');
  assert.equal(res.body.slo.minQuestionsPerSolverGame, 30);
  assert.match(String(res.headers['cache-control']), /no-store/);
  const post = fakeRes();
  await route.default({ method: 'POST', headers: {}, query: {} }, post);
  assert.equal(post.statusCode, 405);
});

// ── 2. clawbot cron guard ────────────────────────────────────────────────────

async function clawbot(env) {
  return loadRoute('src/lib/clawbot.js', {
    imports: {
      'supabase-js': { createClient: () => ({}) },
      operationalAlerts: { authorizedAlert: (req, expected) => String(req.headers?.authorization || '') === `Bearer ${expected}` },
    },
    globals: { process: { env }, fetch: () => { throw new Error('network'); } },
  });
}

test('restricted: NODE_ENV=development no longer opens the clawbot cron guard (FAILS before the fix)', async () => {
  const lib = await clawbot({ NODE_ENV: 'development', CRON_SECRET: 's'.repeat(32) });
  assert.equal(lib.verifyCronAuth({ headers: {} }), false);
  assert.equal(lib.verifyCronAuth({ headers: { authorization: 'Bearer wrong' } }), false);
});

test('legitimate: the clawbot cron guard admits the cron secret', async () => {
  const lib = await clawbot({ NODE_ENV: 'development', CRON_SECRET: 's'.repeat(32) });
  assert.equal(lib.verifyCronAuth({ headers: { authorization: `Bearer ${'s'.repeat(32)}` } }), true);
  const unset = await clawbot({ NODE_ENV: 'production' });
  assert.equal(unset.verifyCronAuth({ headers: { authorization: 'Bearer anything' } }), false);
});

// ── 3. Page post media ───────────────────────────────────────────────────────

const PAGE = 'f0000000-0000-4000-8000-000000000001';

async function pagePosts(method, body) {
  const db = fakeDb({
    social_page_posts: [{ id: 'post-1', author_id: A, page_id: PAGE, media_urls: [] }],
    social_pages: [{ id: PAGE, owner_id: A, allow_member_posts: true, name: 'Page', page_type: 'club', is_public: true }],
    social_posts: [],
  });
  const route = await loadRoute('pages/api/social/pages/posts.js', {
    imports: {
      serverAuth: { getServerUserWithFallback: async () => ({ user: null }) },
      supabaseServerClient: { createClient: () => db },
      'auth-middleware': { requireAuth: async () => ({ id: A }) },
      apiErrorHandler: { reportApiError() {} },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {}, read: {} } },
      socialPrivacyServer: { isHomeGameSocialPage: () => false, homeGamePagePublicFlags: async () => new Map(), homeGameSocialWriteAccess: async () => ({ allowed: true }) },
    },
    globals: { process: { env: ENV } },
  });
  const res = fakeRes();
  await route.default({ method, headers: { authorization: 'Bearer t' }, query: {}, body }, res);
  return { res, db };
}

for (const [label, media] of [
  ['an object', { url: 'x' }],
  ['a list holding a number', [42]],
  ['a list holding an empty string', ['   ']],
  ['an address over 2048 characters', ['https://x.invalid/' + 'a'.repeat(2100)]],
  ['eleven addresses', Array.from({ length: 11 }, (_, i) => `https://x.invalid/${i}.jpg`)],
]) {
  test(`restricted: a page post update refuses media_urls that is ${label} (FAILS before the fix)`, async () => {
    const { res, db } = await pagePosts('PUT', { id: 'post-1', media_urls: media });
    assert.equal(res.statusCode, 400, JSON.stringify(res.body));
    assert.equal(db.writes.length, 0);
  });
  test(`restricted: a new page post refuses media_urls that is ${label} (FAILS before the fix)`, async () => {
    const { res, db } = await pagePosts('POST', { page_id: PAGE, content: 'Hello', media_urls: media });
    assert.equal(res.statusCode, 400, JSON.stringify(res.body));
    assert.equal(db.writes.filter((w) => w.table === 'social_page_posts').length, 0);
  });
}

test('legitimate: a page post update with a list of addresses, or with no media field, is stored', async () => {
  const urls = ['https://fixture.invalid/storage/v1/object/public/social-media/photos/a/1.jpg'];
  const { res, db } = await pagePosts('PUT', { id: 'post-1', media_urls: urls, content: 'Edited' });
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.deepEqual(db.tables.social_page_posts[0].media_urls, urls);
  const plain = await pagePosts('PUT', { id: 'post-1', content: 'Only text' });
  assert.equal(plain.res.statusCode, 200, JSON.stringify(plain.res.body));
});

// ── 4. Messenger 'system' type ───────────────────────────────────────────────

async function sendMessage(messageType) {
  const conversation = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const sent = [];
  const db = fakeDb({ social_conversation_participants: [{ id: 'p1', conversation_id: conversation, user_id: A }] }, {
    rpc: {
      fn_send_message_once: async (args) => { sent.push(args); return { data: { success: true, message_id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', replayed: false }, error: null }; },
    },
  });
  const touched = [];
  const imports = await stubbedImports('pages/api/messenger/send-message.js', {
    serverAuth: { getServerUserWithFallback: async () => ({ user: { id: A }, error: null }) },
    supabaseServerClient: { createClient: () => db },
    apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {} } },
    messageSanitizer: { sanitizeMessage: (text) => text },
    apiErrorHandler: { reportApiError() {} },
    crypto: { randomUUID: () => '99999999-9999-4999-8999-999999999999' },
    messengerWorkspace: { authorizeMessengerConversation: async () => true },
    senderPresence: { stampSenderPresence: async () => {} },
  }, touched);
  const route = await loadRoute('pages/api/messenger/send-message.js', { imports, globals: { process: { env: ENV } } });
  const res = fakeRes();
  await route.default({
    method: 'POST',
    headers: { authorization: 'Bearer t' },
    body: { conversationId: conversation, content: 'Hello there', message_type: messageType },
  }, res);
  return { res, sent };
}

test('restricted: a player cannot send a message typed as a system notice (FAILS before the fix)', async () => {
  const { sent } = await sendMessage('system');
  assert.equal(sent.length, 1, 'the message itself is still sent');
  assert.equal(sent[0].p_message_type, 'text');
});

test('legitimate: shared posts, gifs and images keep their types', async () => {
  for (const type of ['shared_post', 'gif', 'image', 'text']) {
    const { sent } = await sendMessage(type);
    assert.equal(sent[0].p_message_type, type);
  }
});

// ── 5. ensure-profile email ──────────────────────────────────────────────────

async function ensureProfile({ accountEmail, bodyEmail }) {
  const calls = [];
  const victim = { id: B, username: 'victim', full_name: null, email: 'victim@fixture.invalid', avatar_url: null, created_at: '2026-01-01T00:00:00Z' };
  const db = {
    from(table) {
      const entry = { table, calls: [] };
      calls.push(entry);
      const chain = new Proxy({}, {
        get(_t, prop) {
          if (prop === 'then') {
            return (resolve) => {
              const ilike = entry.calls.find(([m]) => m === 'ilike');
              if (table === 'profiles' && ilike) {
                const wanted = String(ilike[2]).replace(/\\(.)/g, '$1').toLowerCase();
                return resolve({ data: wanted === victim.email ? victim : null, error: null });
              }
              return resolve({ data: null, error: null });
            };
          }
          return (...args) => { entry.calls.push([prop, ...args]); return chain; };
        },
      });
      return chain;
    },
    async rpc() { return { data: null, error: null }; },
  };
  const touched = [];
  const imports = await stubbedImports('pages/api/auth/ensure-profile.js', {
    serverAuth: { getServerUserWithFallback: async () => ({ user: { id: A, email: accountEmail }, error: null }) },
    supabaseServerClient: { createClient: () => db },
    apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {} } },
    apiErrorHandler: { reportApiError() {} },
    antiAbuse: { isDisposableEmail: () => false, normalizeEmail: (e) => String(e).toLowerCase(), hashEmail: () => 'h' },
    welcomePackage: { welcomePackageAlreadyPaid: async () => ({ paid: false }) },
    exactEmailPattern,
  }, touched);
  const route = await loadRoute('pages/api/auth/ensure-profile.js', { imports, globals: { process: { env: ENV } } });
  const res = fakeRes();
  await route.default({
    method: 'POST',
    headers: { authorization: 'Bearer t' },
    body: { user_id: A, email: bodyEmail, full_name: 'Intruder Name', metadata: { avatar_url: 'https://evil.invalid/a.png' } },
  }, res);
  const victimUpdates = calls.filter((c) => c.table === 'profiles' && c.calls.some(([m]) => m === 'update') && c.calls.some(([m, col, val]) => m === 'eq' && col === 'id' && val === B));
  const ilikes = calls.flatMap((c) => c.calls.filter(([m]) => m === 'ilike').map(([, , v]) => v));
  return { res, victimUpdates, ilikes };
}

test('restricted: an email in the body cannot touch another account\'s profile (FAILS before the fix)', async () => {
  const { victimUpdates, ilikes } = await ensureProfile({ accountEmail: 'me@fixture.invalid', bodyEmail: 'victim@fixture.invalid' });
  assert.equal(victimUpdates.length, 0, 'the other profile is not updated');
  assert.ok(!ilikes.some((v) => String(v).includes('victim')), `the duplicate check used ${ilikes.join(', ')}`);
});

test('legitimate: the account\'s own verified email still finds and links its earlier profile', async () => {
  const { victimUpdates, ilikes } = await ensureProfile({ accountEmail: 'victim@fixture.invalid', bodyEmail: undefined });
  assert.deepEqual(ilikes, ['victim@fixture.invalid']);
  assert.equal(victimUpdates.length, 1, 'same address on the verified account: the earlier profile is linked as before');
});

// ── 6. Durable per-account limits on model calls ─────────────────────────────

function durableLimiter(refuse) {
  const keys = [];
  return {
    keys,
    rpc: async (name, args) => {
      if (name === 'check_rate_limit_strict') { keys.push(args.p_key); return { data: !refuse, error: null }; }
      return { data: null, error: null };
    },
    applyDurableRateLimit: async (supabase, res, { key, max, windowSeconds }) => {
      const { data } = await supabase.rpc('check_rate_limit_strict', { p_key: key, p_limit: max, p_window_seconds: windowSeconds });
      if (data !== true) { res.status(429).json({ success: false, error: 'Too many requests' }); return false; }
      return true;
    },
  };
}

const MODEL_ROUTES = [
  ['pages/api/translate.js', { text: 'Hola amigo', target: 'en' }, 'translate-model'],
  ['pages/api/live-help/send-message.js', { conversationId: C, content: 'I need help' }, 'live-help-model'],
  ['pages/api/jarvis/dealer-reference.js', { query: 'Where does the button go?' }, 'dealer-reference-model'],
  ['pages/api/avatar/generate-from-text.js', { prompt: 'A calm poker player' }, 'avatar-image-model'],
  ['pages/api/avatar/generate-from-photo.js', { photoBase64: 'data:image/png;base64,AAAA', prompt: 'x' }, 'avatar-image-model'],
  ['pages/api/avatar/edit-avatar.js', { imageUrl: 'https://fixture.invalid/a.png', editPrompt: 'smile' }, 'avatar-image-model'],
];

async function modelRoute(routePath, body, refuse) {
  const limiter = durableLimiter(refuse);
  const modelCalls = [];
  const db = { ...fakeDb({ live_help_conversations: [{ id: C, user_id: A }] }), rpc: limiter.rpc, storage: { from: () => ({ upload: async () => ({ error: null }), getPublicUrl: () => ({ data: { publicUrl: 'https://x.invalid/a.png' } }) }) } };
  const grok = new Proxy({}, { get() { modelCalls.push('grok'); throw new Error('model reached'); } });
  const touched = [];
  const imports = await stubbedImports(routePath, {
    serverAuth: { getServerUserWithFallback: async () => ({ user: { id: A }, error: null }) },
    supabaseServerClient: { createClient: () => db },
    apiRateLimit: { applyRateLimit: () => true, applyDurableRateLimit: limiter.applyDurableRateLimit, LIMITS: { ai: {}, write: {}, read: {} } },
    apiErrorHandler: { reportApiError() {} },
    grokClient: { getGrokClient: () => grok },
  }, touched);
  const route = await loadRoute(routePath, {
    imports,
    globals: {
      process: { env: { ...ENV, ANTHROPIC_API_KEY: 'unit-test', XAI_API_KEY: 'unit-test', GROK_API_KEY: 'unit-test' } },
      fetch: async () => { modelCalls.push('fetch'); throw new Error('model reached'); },
    },
  });
  const res = fakeRes();
  try {
    await route.default({ method: 'POST', headers: { authorization: 'Bearer t' }, query: {}, body }, res);
  } catch (_) { /* a route that lets the stand-in model throw is still judged by what it reached */ }
  return { res, modelCalls, keys: limiter.keys, touched };
}

for (const [routePath, body, keyPrefix] of MODEL_ROUTES) {
  test(`restricted: ${routePath} stops at the durable per-account cap before any model call (FAILS before the fix)`, async () => {
    const { res, modelCalls, keys, touched } = await modelRoute(routePath, body, true);
    assert.equal(res.statusCode, 429, JSON.stringify(res.body));
    assert.deepEqual(modelCalls, []);
    assert.ok(!touched.some((name) => /^(grokClient|sharp|agentPrompts|knowledgeInjection)/.test(name)), touched.join(', '));
    assert.equal(keys[0], `${keyPrefix}:min:${A}`);
  });
}

test('legitimate: under the cap the durable check counts both a minute and a day key for the signed-in account', async () => {
  const { keys } = await modelRoute('pages/api/jarvis/dealer-reference.js', { query: 'Button?' }, false);
  assert.deepEqual(keys, [`dealer-reference-model:min:${A}`, `dealer-reference-model:day:${A}`]);
});

// ── 7. MCP SSE ───────────────────────────────────────────────────────────────

test('restricted: the MCP event stream is closed by the server instead of held until the function times out (FAILS before the fix)', async () => {
  const timers = [];
  const route = await loadRoute('pages/api/mcp/index.js', {
    imports: {
      mcpServer: { handleMcpRpc: async () => ({}), MCP_SERVER_INFO: {}, MCP_TOOLS: [], MCP_PROMPTS: [], MCP_RESOURCE_TEMPLATES: [], buildA2AAgentCard: () => ({}) },
      seriesSeo: { originFrom: () => 'https://smarter.poker' },
      venueStats: { getVenueStats: async () => ({}) },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {} } },
    },
    globals: {
      setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
      clearTimeout: () => {},
      setInterval: () => 1,
      clearInterval: () => {},
    },
  });
  let ended = false;
  const writes = [];
  const res = { ...fakeRes(), writableEnded: false, write(chunk) { writes.push(chunk); return true; }, end() { ended = true; this.writableEnded = true; } };
  await route.default({ method: 'GET', headers: { accept: 'text/event-stream' }, query: {}, on() {} }, res);
  assert.match(writes[0], /event: endpoint/);
  const close = timers.find((t) => t.ms <= 60_000);
  assert.ok(close, 'a close timer is armed');
  close.fn();
  assert.equal(ended, true);
});

// ── 8. Scraper health and the anon key ───────────────────────────────────────

test('restricted: scraper health answers 503 with no service key and never builds an anon client (FAILS before the fix)', async () => {
  const keysUsed = [];
  const touched = [];
  const imports = await stubbedImports('pages/api/admin/scraper-health.js', {
    adminSecondFactor: { withAdminSecondFactor: (handler) => handler },
    supabaseServerClient: { createClient: (url, key) => { keysUsed.push(key); return { auth: { getUser: async () => ({ data: { user: { id: A } }, error: null }) }, from: () => fakeDb().from('x') }; } },
    apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {} } },
    operatorGate: { operatorHoldsPermission: async () => ({ ok: true }) },
    permissions: { PERMISSIONS: { CONSOLE_READ: 'console.read' } },
  }, touched);
  const route = await loadRoute('pages/api/admin/scraper-health.js', {
    imports,
    globals: { process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-key' } } },
  });
  const res = fakeRes();
  await route.default({ method: 'GET', headers: { authorization: 'Bearer t' }, query: {} }, res);
  assert.equal(res.statusCode, 503, JSON.stringify(res.body));
  assert.deepEqual(keysUsed, []);
});

// ── 9. Study group owner ids ─────────────────────────────────────────────────

const GROUP = '12121212-1212-4212-8212-121212121212';

async function studyGroups(routePath, query = {}) {
  const db = fakeDb({
    training_study_groups: [{ id: GROUP, owner_id: B, name: 'Grinders', format: 'Cash', stakes: 'All', timezone: 'UTC', focus: 'Review', schedule: 'Flexible', level: 'Any', max_members: 8, created_at: '2026-12-01T00:00:00Z' }],
    training_study_group_members: [{ group_id: GROUP, user_id: B, role: 'owner', joined_at: '2026-12-01T00:00:00Z' }],
    profiles: [{ id: B, username: 'bob', display_name: 'Bob', avatar_url: null }],
  });
  const route = await loadRoute(routePath, {
    imports: {
      supabaseServerClient: { createClient: () => db },
      serverAuth: { getServerUserWithFallback: async () => ({ user: { id: A }, error: null }) },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
      trainingApiUtils: { withTiming() {}, withTrainingQueryTimeout: (promise) => promise },
    },
    globals: { process: { env: ENV } },
  });
  const res = fakeRes();
  await route.default({ method: 'GET', headers: { authorization: 'Bearer t' }, query: { ...query } }, res);
  return res;
}

test('restricted: the signed-in study group list and detail carry no owner account id (FAILS before the fix)', async () => {
  const list = await studyGroups('pages/api/training/study-groups.js');
  assert.equal(list.statusCode, 200, JSON.stringify(list.body));
  assert.equal(Object.hasOwn(list.body.groups[0], 'owner_id'), false);
  const detail = await studyGroups('pages/api/training/study-groups/[groupId].js', { groupId: GROUP });
  assert.equal(detail.statusCode, 200, JSON.stringify(detail.body));
  assert.equal(Object.hasOwn(detail.body.group, 'owner_id'), false);
});

test('legitimate: a signed-in viewer still learns whether they own or joined the group, and sees its members', async () => {
  const list = await studyGroups('pages/api/training/study-groups.js');
  assert.equal(list.body.groups[0].owned, false);
  assert.equal(list.body.groups[0].joined, false);
  assert.equal(list.body.groups[0].members, 1);
  const detail = await studyGroups('pages/api/training/study-groups/[groupId].js', { groupId: GROUP });
  assert.equal(detail.body.group.owned, false);
  assert.equal(detail.body.members[0].profile.username, 'bob');
});

// ── 10. Public reads with no rate limit ──────────────────────────────────────

const PUBLIC_READS = [
  ['pages/api/public/live-games/nearby.js', { lat: '36.1', lng: '-115.1' }],
  ['pages/api/public/venue/[id].js', { id: '1' }],
  ['pages/api/public/venue/[id]/reviews.js', { id: '1' }],
  ['pages/api/public/venue/[id]/photos.js', { id: '1' }],
  ['pages/api/public/venue/[id]/posts.js', { id: '1' }],
  ['pages/api/social/pages/schedule.js', { page_id: PAGE }],
  ['pages/api/ai/series/index.js', {}],
  ['pages/api/ai/venues/index.js', {}],
  ['pages/api/ai/venues/[id].js', { id: '1' }],
  ['pages/api/news/source-boxes.js', {}],
  ['pages/api/news/leaderboard.js', {}],
  ['pages/api/games/[slug].js', { slug: 'cash-001' }],
  ['pages/api/poker/checkins/batch-counts.js', { venue_ids: '1,2' }],
  ['pages/api/poker/venue-dedup.js', {}],
  ['pages/api/proxy.js', { url: 'https://example.com/article' }],
];

for (const [routePath, query] of PUBLIC_READS) {
  test(`restricted: ${routePath} answers 429 over the read limit before touching anything (FAILS before the fix)`, async () => {
    const touched = [];
    const imports = await stubbedImports(routePath, {
      apiRateLimit: {
        applyRateLimit: (_req, res) => { res.status(429).json({ success: false, error: 'Too many requests' }); return false; },
        verifiedAccountId: () => null, // the public club floor read asks who is calling (signed-out room, 2026-12-21)
        LIMITS: { read: {} },
      },
      // The real pace module: countedCaller only picks which cap counts this caller (2026-12-21).
      pacedRouteBudget,
    }, touched);
    const route = await loadRoute(routePath, {
      imports,
      globals: { process: { env: ENV }, fetch: async () => { touched.push('fetch'); throw new Error('network'); }, setInterval: () => 0 },
    });
    touched.length = 0; // module evaluation does not count, only the request
    const res = fakeRes();
    try {
      await route.default({ method: 'GET', headers: {}, query, url: '/x', socket: { remoteAddress: '203.0.113.1' } }, res);
    } catch (_) { /* judged by status and what it touched */ }
    assert.equal(res.statusCode, 429, `${routePath}: ${JSON.stringify(res.body)}`);
    assert.deepEqual(touched.filter((name) => !/apiErrorHandler/.test(name)), []);
  });
}

test('Club schedule only lists explicitly published venue events and public cover fields', async () => {
  const routePath = 'pages/api/social/pages/schedule.js';
  const reads = [];
  const db = {
    from(table) {
      const filters = {};
      if (table === 'commander_tournaments') reads.push(filters);
      const chain = {
        eq(k, v) { filters[k] = v; return this; },
        is(k, v) { filters[k] = v; return this; },
        in() { return this; }, order() { return this; }, or() { return this; },
        gte() { return this; }, select() { return this; },
        maybeSingle() { return { data: { linked_venue_id: '88', is_public: true } }; },
        limit() { return { data: [
          { id: A, calendar_cover: 'trophy', settings: { clock_state: 'private' } },
          { id: B, calendar_cover: 'https://other.invalid/image.webp' },
        ] }; },
      };
      return chain;
    },
  };
  const imports = await stubbedImports(routePath, {
    apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {} } },
    supabaseServerClient: { createClient: () => db },
    serviceRoleKey: { requireServiceRoleKey: () => 'test', sendServiceKeyMissing: () => false },
  }, []);
  const route = await loadRoute(routePath, { imports, globals: { process: { env: ENV } } });
  const res = fakeRes();
  await route.default({ method: 'GET', query: { page_id: A } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(reads.length, 2);
  for (const filter of reads) {
    assert.equal(filter.venue_id, 88);
    assert.equal(filter.broadcast_to_smarter, true);
    assert.equal(filter['settings->>test_batch'], null);
  }
  assert.match(res.body.data[0].cover_url, /trophy\.webp$/);
  assert.equal(res.body.data[1].cover_url, null);
  assert.equal(JSON.stringify(res.body).includes('clock_state'), false);
});
