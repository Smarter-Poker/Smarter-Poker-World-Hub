/**
 * Executes the real handlers of POST /api/live-help/report-bug,
 * GET|POST /api/friends and POST /api/messenger/start-conversation, and the
 * real src/lib/emailService.js. No network, no credentials, no mail provider.
 * Run: node --experimental-vm-modules --test __tests__/support-mail-and-account-id-inputs-are-plain-values.test.mjs
 *
 * WHY (route audit WH-D1, 2026-12-10).
 * 1. report-bug answers signed-out callers and mails the support inbox. Its
 *    `priority` field went into the email's HTML and subject as sent, so any
 *    caller could put markup (a fake sign-in link, a tracking image) into a
 *    staff email, and a non-string value threw. The ticket email behind
 *    /api/live-help/create-ticket placed subject, description and the display
 *    name in its HTML unescaped.
 * 2. /api/friends?action=status and /api/messenger/start-conversation placed a
 *    caller-supplied "account id" inside a PostgREST or() filter, which is
 *    parsed as text. Anything that is not an account id is now refused before
 *    the filter is built.
 *
 * The restricted cases fail on the code before the fix (ROUTE_SOURCE_REF for
 * the routes; the emailService cases load the working tree).
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import * as postgrestInput from '../src/lib/security/postgrestInput.mjs';
import { ROOT, fakeRes, loadRoute, routeSource } from './helpers/route-harness.mjs';
import path from 'node:path';
import { serviceRoleKeyDoubleFor, isServiceRoleKeySpecifier } from './helpers/service-role-key-double.mjs';
// 2026-12-11 (security wave 2): routes resolve their server key through src/lib/server/serviceRoleKey.js;
// these suites run as a configured server.
const SERVICE_ROLE_KEY_DOUBLE = serviceRoleKeyDoubleFor();


const USER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const MARKUP = '<img src=x onerror=alert(1)><a href="https://evil.example/login">Sign in</a>';

/** A whole-file vm load that also answers `await import(...)` with stubs. */
async function loadWithDynamicImports(source, identifier, stubs, env = {}) {
  const context = vm.createContext({
    console: { log() {}, warn() {}, error() {}, info() {}, debug() {} },
    process: { env }, Buffer, URL, Date, JSON, Math, Promise, setTimeout, clearTimeout,
  });
  const synthetic = (exports) => new vm.SyntheticModule(Object.keys(exports), function () {
    for (const [key, value] of Object.entries(exports)) this.setExport(key, value);
  }, { context });
  const resolve = (specifier) => {
    const name = specifier.split('/').at(-1).replace(/\.(mjs|cjs|js)$/, '');
    if (!stubs[name] && name === 'serviceRoleKey') return synthetic(SERVICE_ROLE_KEY_DOUBLE);
    if (!stubs[name]) throw new Error(`Unexpected import in ${identifier}: ${specifier}`);
    return synthetic(stubs[name]);
  };
  const module = new vm.SourceTextModule(source, {
    context, identifier,
    importModuleDynamically: async (specifier) => {
      const stub = resolve(specifier);
      await stub.link(() => { throw new Error('stub has no imports'); });
      await stub.evaluate();
      return stub;
    },
  });
  await module.link(resolve);
  await module.evaluate();
  return module.namespace;
}

function mailStubs(sent) {
  return {
    resend: { Resend: class { constructor() { this.emails = { send: async (mail) => { sent.push(mail); return { data: { id: 'mail-1' }, error: null }; } }; } } },
    resendAccount: { resendApiKey: () => 'test-only', resendFrom: (from) => from },
  };
}

async function reportBug(body, { signedIn = false } = {}) {
  const sent = [];
  const rpc = [];
  const db = {
    rpc: async (name, args) => { rpc.push({ name, args }); return { data: { success: true, ticket_id: '33333333-3333-4333-8333-333333333333', message_id: 'm1' }, error: null }; },
    from: () => { const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: { username: 'kitchen_table' }, error: null }) }; return q; },
  };
  const route = await loadWithDynamicImports(await routeSource('pages/api/live-help/report-bug.js'), 'pages/api/live-help/report-bug.js', {
    serverAuth: { getServerUserWithFallback: async () => (signedIn ? { user: { id: USER, email: 'player@example.com' }, error: null } : { user: null, error: null }) },
    supabaseServerClient: { createClient: () => db },
    // The durable report cap has its own law (bug-reports-are-counted-across-servers); here it lets every report through.
    apiRateLimit: { applyRateLimit: () => true, applyDurableRateLimit: async () => true, durableCallerKey: () => 'a:test', LIMITS: { write: {} } },
    crossServerCaps: { bugReportLimit: () => ({ key: 'bug-report:test', max: 10, windowSeconds: 3600 }) },
    apiErrorHandler: { reportApiError() {} },
    ...mailStubs(sent),
  }, { SUPABASE_SERVICE_ROLE_KEY: 'test-only', NEXT_PUBLIC_SUPABASE_URL: 'https://db.invalid' });
  const res = fakeRes();
  await route.default({ method: 'POST', headers: signedIn ? { authorization: 'Bearer token' } : {}, body }, res);
  return { res, sent, rpc };
}

test('restricted: a signed-out caller cannot put markup into the support email through priority', async () => {
  const { res, sent, rpc } = await reportBug({ subject: 'Table froze', description: 'It froze on the river.', priority: MARKUP });
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].html.includes('<img'), false, 'no caller markup in the HTML');
  assert.equal(sent[0].html.includes('evil.example'), false);
  assert.equal(sent[0].subject.includes('<'), false);
  assert.match(sent[0].subject, /^\[MEDIUM\] Bug Report: Table froze$/);
  assert.equal(rpc[0].args.p_priority, 'medium', 'an unknown priority is stored as medium');
});

test('restricted: a priority that is not text is medium, not a server error after the report was stored', async () => {
  const { res, sent } = await reportBug({ subject: 'Table froze', description: 'It froze.', priority: { toUpperCase: 1 } });
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.match(sent[0].subject, /^\[MEDIUM\]/);
});

test('restricted: the report is bounded before it is stored or mailed', async () => {
  const { rpc, sent } = await reportBug({ subject: 's'.repeat(5000), description: 'd'.repeat(50000), currentPage: 'p'.repeat(5000), userAgent: 'u'.repeat(5000) });
  assert.equal(rpc[0].args.p_subject.length, 200);
  assert.equal(rpc[0].args.p_description.length, 5000);
  assert.equal(rpc[0].args.p_current_page.length, 300);
  assert.equal(rpc[0].args.p_user_agent.length, 300);
  assert.ok(sent[0].html.length < 20000);
});

test('legitimate: the widget report still files and mails with its chosen priority', async () => {
  const { res, sent, rpc } = await reportBug({ subject: 'Avatar missing', description: 'Line one\nLine two', priority: 'high', currentPage: '/hub', userAgent: 'Test Browser' }, { signedIn: true });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(rpc[0].args.p_priority, 'high');
  assert.equal(rpc[0].args.p_sender_id, USER);
  assert.match(sent[0].subject, /^\[HIGH\] Bug Report: Avatar missing$/);
  assert.match(sent[0].html, /Line one<br>Line two/);
  assert.match(sent[0].html, /kitchen_table/);
});

test('restricted: the ticket email escapes everything the player typed', async () => {
  const sent = [];
  const service = await loadWithDynamicImports(await readFile(path.join(ROOT, 'src/lib/emailService.js'), 'utf8'), 'src/lib/emailService.js', mailStubs(sent));
  await service.sendTicketNotification({
    ticketId: '33333333-3333-4333-8333-333333333333', userId: USER, userEmail: 'player@example.com',
    userName: `Dana ${MARKUP}`, subject: MARKUP, description: `first\n${MARKUP}`, priority: `high"><script>`, conversationId: null,
  });
  const { html, subject } = sent[0];
  assert.equal(/<img|<a href="https:\/\/evil|<script/.test(html), false, 'no player markup survives');
  assert.match(html, /&lt;img src=x/);
  assert.match(html, /first<br>&lt;img/);
  assert.match(html, /<span class="priority medium">medium<\/span>/);
  assert.match(subject, /^\[MEDIUM\] Support Ticket #33333333$/);
  assert.equal(service.ticketPriority('HIGH'), 'high');
  assert.equal(service.ticketPriority(undefined), 'medium');
});

function friendsDb() {
  const asked = { or: [], inserts: [] };
  const q = {
    select: () => q, limit: () => q, neq: () => q, eq: () => q, order: () => q, range: () => q, in: () => q,
    or(expression) { asked.or.push(expression); return q; },
    insert(row) { asked.inserts.push(row); return q; },
    maybeSingle: async () => ({ data: { id: 'f1' }, error: null }),
    then(resolve, reject) { return Promise.resolve({ data: [{ user_id: USER, friend_id: OTHER, status: 'accepted' }], error: null }).then(resolve, reject); },
  };
  return { asked, from: () => q };
}

async function friends(req) {
  const db = friendsDb();
  const route = await loadRoute('pages/api/friends/index.js', {
    imports: {
      supabaseServerClient: { createClient: () => db },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {}, read: {} } },
      serverAuth: { getServerUserWithFallback: async () => ({ user: { id: USER } }) },
      apiErrorHandler: { reportApiError() {} },
      postgrestInput: { ...postgrestInput },
    },
    globals: { process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'test-only' } } },
  });
  const res = fakeRes();
  await route.default({ headers: { authorization: 'Bearer token' }, query: {}, body: {}, ...req }, res);
  return { res, asked: db.asked };
}

test('restricted: a crafted "account id" never reaches the friendship filter', async () => {
  for (const targetUserId of [`${OTHER}),status.eq.accepted,and(user_id.neq.${USER}`, 'x,status.eq.accepted', `${OTHER}%`]) {
    const { res, asked } = await friends({ method: 'GET', query: { action: 'status', targetUserId } });
    assert.equal(res.statusCode, 400, targetUserId);
    assert.deepEqual(asked.or, [], 'no filter was built from it');
  }
  const { res, asked } = await friends({ method: 'POST', body: { friend_id: 'not-an-id' } });
  assert.equal(res.statusCode, 400);
  assert.deepEqual(asked.inserts, []);
});

test('legitimate: friend status and a friend request with real account ids work as before', async () => {
  const status = await friends({ method: 'GET', query: { action: 'status', targetUserId: OTHER } });
  assert.equal(status.res.statusCode, 200);
  assert.equal(status.res.body.data.status, 'friends');
  assert.equal(status.asked.or.length, 1);
  const request = await friends({ method: 'POST', body: { friend_id: OTHER } });
  assert.equal(request.res.statusCode, 201);
  assert.deepEqual(JSON.parse(JSON.stringify(request.asked.inserts)), [{ user_id: USER, friend_id: OTHER, status: 'pending' }]);
});

import { directRecipientVisible } from '../src/lib/messengerWorkspace.mjs';
async function startConversation(otherUserId, retired=false) {
  const asked = { or: [], rpc: [] };
  const q = {
    select: () => q, eq: () => q, limit: () => q, update: () => q,
    or(expression) { asked.or.push(expression); return q; },
    maybeSingle: async () => ({ data: null, error: null }),
    then(resolve, reject) { return Promise.resolve({ data: [], error: null }).then(resolve, reject); },
  };
  const db = { from: () => q, rpc: async (name, args) => { asked.rpc.push({ name, args }); if(name==='fn_ca_is_cert_account') return {data:retired && args.p_user_id===OTHER}; return { data: { success: true, conversation_id: 'c1', created: true }, error: null }; } };
  const route = await loadRoute('pages/api/messenger/start-conversation.js', {
    imports: {
      serverAuth: { getServerUserWithFallback: async () => ({ user: { id: USER }, error: null }) },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {} } },
      supabaseServerClient: { createClient: () => db },
      messengerWorkspace: { directRecipientVisible },
      inBatches: { findSharedConversation: async () => ({ data: null, error: null }) },
      postgrestInput: { ...postgrestInput },
    },
    globals: { process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'test-only' } } },
  });
  const res = fakeRes();
  await route.default({ method: 'POST', headers: { authorization: 'Bearer token' }, body: { otherUserId } }, res);
  return { res, asked };
}

test('restricted: start-conversation refuses anything that is not an account id before the block lookup', async () => {
  for (const value of [`${OTHER}),and(blocker_id.eq.${USER}`, { id: OTHER }, 'everyone']) {
    const { res, asked } = await startConversation(value);
    assert.equal(res.statusCode, 400);
    assert.deepEqual(asked.or, []);
    assert.deepEqual(asked.rpc, []);
  }
});

test('legitimate: start-conversation with a real account id checks blocks and opens the conversation', async () => {
  const { res, asked } = await startConversation(OTHER);
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.equal(res.body.conversationId, 'c1');
  assert.equal(asked.or.length, 1);
  assert.deepEqual(asked.rpc.map(call=>call.name), ['fn_ca_is_cert_account','fn_get_or_create_conversation']);
});

test('a retired recipient cannot create or reopen a direct conversation',async()=>{
  const {res,asked}=await startConversation(OTHER,true);
  assert.equal(res.statusCode,404);
  assert.deepEqual(asked.rpc.map(call=>call.name),['fn_ca_is_cert_account','fn_ca_is_cert_account']);
});
