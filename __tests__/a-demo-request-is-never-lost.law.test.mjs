/**
 * A CLUB COMMANDER DEMO REQUEST IS NEVER LOST (2026-12-31).
 *
 * A room that asks to be shown Club Commander is the result this product is
 * measured by. Before this law:
 *   - a contact who had set up a table before was answered "Room Sandbox
 *     Provisioned" while nothing at all was saved and nobody was told;
 *   - the demo page sent its requests under another name, so none was ever
 *     recorded or counted as a demo request;
 *   - the demo buttons on /start/poker-club refused everybody without a token;
 *   - a notice that failed on every channel looked the same as one that arrived.
 * This runs the real route against an in-memory table.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as engine from '../src/lib/growth/pokerLeadEngine.mjs';
import * as tokens from '../src/lib/growth/pokerLeadTokens.server.mjs';
import * as lifecycle from '../src/lib/growth/growthEventLifecycle.server.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const TABLE = 'growth_captured_leads';

/** One table with the constraints that matter here, and real filters. */
function memoryDb({ rows = [], fail = {} } = {}) {
  const tables = { [TABLE]: rows, notifications: [] };
  let seq = 0;
  let clock = 0;
  const cell = (row, col) => {
    const [name, key] = col.split('->>');
    const value = key ? row[name]?.[key] : row[name];
    return value === undefined ? null : value;
  };
  const holds = (whole, part) => Object.entries(part).every(([k, v]) => whole?.[k] === v);
  const from = (table) => {
    const list = tables[table] || (tables[table] = []);
    const q = { op: 'select', where: [], patch: null, span: null };
    const run = async () => {
      await null;
      const broken = fail[`${table}:${q.op}`];
      if (broken) return { data: null, count: null, error: { message: 'refused' } };
      const hit = list.filter((r) => q.where.every((w) => w(r)));
      if (q.op === 'insert' || q.op === 'upsert') {
        const same = table === TABLE
          && list.find((r) => r.vertical === q.patch.vertical && r.contact_key === q.patch.contact_key);
        if (same && q.op === 'insert') return { data: null, error: { code: '23505', message: 'duplicate' } };
        if (same && q.keep) return { data: [], error: null };
        if (same) { Object.assign(same, structuredClone(q.patch)); return { data: [structuredClone(same)], error: null }; }
        const row = { id: `00000000-0000-4000-8000-${String(seq += 1).padStart(12, '0')}`, step_completed: 1, triage_status: 'new', ...structuredClone(q.patch) };
        list.push(row);
        return { data: [structuredClone(row)], error: null };
      }
      if (q.op === 'update') {
        for (const r of hit) {
          Object.assign(r, structuredClone(q.patch));
          // Two writes in one millisecond are still two versions of the row.
          if (q.patch.updated_at) r.updated_at = `${q.patch.updated_at}#${clock += 1}`;
        }
      }
      const out = q.span ? hit.slice(q.span[0], q.span[1] + 1) : hit;
      return { data: structuredClone(out), count: hit.length, error: null };
    };
    const api = {
      select: () => api,
      insert: (v) => { q.op = 'insert'; q.patch = v; return api; },
      upsert: (v, o) => { q.op = 'upsert'; q.patch = v; q.keep = o?.ignoreDuplicates === true; return api; },
      update: (v) => { q.op = 'update'; q.patch = v; return api; },
      eq: (c, v) => { q.where.push((r) => cell(r, c) === v); return api; },
      neq: (c, v) => { q.where.push((r) => cell(r, c) !== v); return api; },
      is: (c, v) => { q.where.push((r) => cell(r, c) === v); return api; },
      not: (c, _op, v) => { q.where.push((r) => cell(r, c) !== v); return api; },
      in: (c, v) => { q.where.push((r) => v.includes(cell(r, c))); return api; },
      contains: (c, v) => { q.where.push((r) => holds(r[c], v)); return api; },
      or: () => api, ilike: () => api, gte: () => api, order: () => api, limit: () => api,
      range: (a, b) => { q.span = [a, b]; return api; },
      maybeSingle: async () => { const r = await run(); return { ...r, data: Array.isArray(r.data) ? r.data[0] || null : null }; },
      then: (ok, bad) => run().then(ok, bad),
    };
    return api;
  };
  return { from, rpc: async () => ({ data: null, error: null }), tables, rows: list => tables[list || TABLE] };
}

async function loadRoute(db, sendInstantOwnerWhaleAlert, onLimit = () => true, more = {}) {
  const { createRouteContext, loadModule, response } = await import('./helpers/api-route-vm.mjs');
  const route = await loadModule('pages/api/growth/capture.js', {
    apiSupabase: { getServiceSupabase: () => db },
    apiRateLimit: { applyRateLimit: (_req, _res, limit) => onLimit(limit), LIMITS: { read: {}, write: {} } },
    apiErrorHandler: { reportApiError() {} },
    pokerLeadEngine: engine,
    'pokerLeadTokens.server': tokens,
    'growthReceiptDelivery.server': { sendGrowthCaptureReceipt: async () => ({}) },
    'growthEventLifecycle.server': { broadcastTableWebPush: async () => {}, matchVendorRfpProvidersAndAlert: async () => ({}), sendInstantOwnerWhaleAlert, ...more },
    indexingService: { submitToIndexNow: async () => ({ ok: true }) },
    firstTouch: { parseFirstTouchCookie: () => null },
    serverAuth: { getServerUserWithFallback: async () => ({ user: null }) },
  }, createRouteContext({ structuredClone }));
  return async (body) => {
    const res = response();
    await route.namespace.default({ method: 'POST', headers: {}, query: {}, url: '/api/growth/capture', body }, res);
    return res;
  };
}

const ASK = {
  action: 'request_commander_demo', roomName: 'Riverbend Card Room', name: 'Alex Moreno',
  email: 'alex@riverbendcards.com', phone: '', tables: '12', message: 'Can It Run Two Lists?',
  source: '/club-commander/pricing', elapsedMs: 9000,
};
const told = (over = {}) => {
  const calls = [];
  const send = async (_db, lead, options) => { calls.push({ lead, options }); return { ok: true, alerted: true, bellOk: true, emailSent: true, ...over }; };
  return { calls, send };
};
const establishedHost = () => ({
  id: '11111111-1111-4111-8111-111111111111', vertical: 'poker_clubs', contact_key: 'email:alex@riverbendcards.com',
  table_code: 'PC-HOST01', capture_token_hash: 'keep-me', step_completed: 2, email: 'alex@riverbendcards.com',
  organization_name: 'Riverbend Main Floor', display_name: 'Alex M.', triage_status: 'contacted',
  created_at: '2026-11-01T00:00:00.000Z', updated_at: '2026-11-01T00:00:00.000Z',
  tool_config: { hostPinHash: 'pin', triageStatus: 'contacted' },
});

test('a request from the form is saved, the owner is told, and the outcome is kept', async () => {
  const db = memoryDb();
  const { calls, send } = told();
  const res = await (await loadRoute(db, send))(ASK);
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.equal(res.body.demoRequested, true);
  assert.equal(res.body.leadId, undefined, 'an unproven visitor is told nothing about the row');
  assert.equal(res.body.tableCode, undefined);
  const [row] = db.rows();
  const [request] = row.tool_config.demoRequests;
  assert.deepEqual(
    [request.roomName, request.name, request.email, request.tables, request.message, request.source],
    ['Riverbend Card Room', 'Alex Moreno', 'alex@riverbendcards.com', 12, 'Can It Run Two Lists?', '/club-commander/pricing'],
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.reason, 'commander_demo');
  assert.equal(row.tool_config.demoNotice.status, 'sent');
  assert.deepEqual([...row.tool_config.demoNotice.channels], ['bell', 'email']);
});

test('someone who set up a table before is saved too, and their room settings stay as they were', async () => {
  for (const body of [
    ASK,
    { step: 1, vertical: 'poker_clubs', email: ASK.email, organizationName: 'Someone Else Typed This', elapsedMs: 9000, toolConfig: { commanderDemoRequested: true } },
  ]) {
    const db = memoryDb({ rows: [establishedHost()] });
    const { calls, send } = told();
    const res = await (await loadRoute(db, send))(body);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.demoRequested, true, 'the answer says the demo request itself was saved');
    const [row] = db.rows();
    assert.equal(db.rows().length, 1);
    assert.equal(row.tool_config.demoRequests.length, 1);
    assert.deepEqual(
      [row.organization_name, row.capture_token_hash, row.tool_config.hostPinHash],
      ['Riverbend Main Floor', 'keep-me', 'pin'],
    );
    assert.equal(row.triage_status, 'new', 'a new ask goes back in the queue');
    assert.equal(calls.length, 1);
  }
});

test('a room card that asks for a demo reports whether that request was saved', async () => {
  const card = { step: 1, vertical: 'poker_clubs', roleType: 'club_manager', email: ASK.email, organizationName: 'Riverbend', elapsedMs: 9000, landingPath: '/hub/venues/9', toolConfig: { commanderDemoRequested: true } };
  const db = memoryDb();
  const { calls, send } = told();
  const res = await (await loadRoute(db, send))(card);
  assert.equal(res.body.demoRequested, true);
  assert.equal(db.rows()[0].tool_config.demoRequests[0].source, '/hub/venues/9');
  assert.deepEqual(calls.map((c) => c.options.reason), ['commander_demo'], 'one room, one notice');
  const without = await (await loadRoute(memoryDb(), send))({ ...card, toolConfig: {} });
  assert.equal(without.body.demoRequested, undefined);
  assert.match(read('src/components/growth/UnclaimedVenueB2BClaimCard.jsx'), /demoSaved: body\.demoRequested === true/);
});

test('a failed save is an error, and nobody is told about a request that does not exist', async () => {
  for (const fail of [{ [`${TABLE}:upsert`]: true }, { [`${TABLE}:select`]: true }]) {
    const { calls, send } = told();
    const res = await (await loadRoute(memoryDb({ fail }), send))(ASK);
    assert.equal(res.statusCode, 500);
    assert.notEqual(res.body.ok, true);
    assert.match(res.body.error, /Was Not Saved/);
    assert.equal(calls.length, 0);
  }
});

test('a failed notice keeps the request, shows as failed, and is tried again on the next ask', async () => {
  const { loadCommanderDemoReport } = await import('../src/lib/growth/commanderDemoRequest.server.mjs');
  for (const broken of [
    async () => { throw new Error('mail is down'); },
    async () => ({ ok: true, alerted: true, bellOk: false, emailSent: false, smsSent: false }),
  ]) {
    const db = memoryDb();
    const res = await (await loadRoute(db, broken))(ASK);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.demoRequested, true);
    let report = await loadCommanderDemoReport(db);
    assert.equal(report.total, 1);
    assert.equal(report.recent[0].notice.status, 'failed');
    const { calls, send } = told();
    await (await loadRoute(db, send))(ASK);
    assert.equal(calls.length, 1);
    report = await loadCommanderDemoReport(db);
    assert.equal(report.total, 1);
    assert.equal(report.recent[0].notice.status, 'sent');
  }
});

test('sending twice, even at the same moment, is one request and one notice', async () => {
  const db = memoryDb();
  let notices = 0;
  // The real notice takes the row's one-notice lock first; so does this one.
  const send = async (store, lead) => {
    const claimed = await store.from(TABLE)
      .update({ tool_config: { ...lead.tool_config, demoAlertedAt: 'now' }, updated_at: 'claimed' })
      .eq('id', lead.id).is('tool_config->>demoAlertedAt', null).select('id');
    if (claimed.data.length === 0) return { ok: true, alerted: false, reason: 'already_alerted_or_locked' };
    notices += 1;
    return { ok: true, alerted: true, bellOk: true };
  };
  const post = await loadRoute(db, send);
  const answers = await Promise.all([post(ASK), post(ASK)]);
  assert.deepEqual(answers.map((r) => r.statusCode), [200, 200]);
  await post({ ...ASK, message: 'One More Thing' });
  assert.equal(db.rows().length, 1);
  assert.equal(db.rows()[0].tool_config.demoRequests.length, 1);
  assert.equal(db.rows()[0].tool_config.demoRequests[0].message, 'One More Thing');
  assert.equal(notices, 1);
});

test('the start page can ask without a saved token, and a stranger still cannot act on a room', async () => {
  const { calls, send } = told();
  const db = memoryDb();
  const post = await loadRoute(db, send);
  const asked = await post({ action: 'request_commander_demo', tableCode: 'PC-HOST01', email: ASK.email, preferredWindow: 'Morning', source: '/start/poker-club' });
  assert.equal(asked.statusCode, 200, JSON.stringify(asked.body));
  assert.equal(asked.body.demoRequested, true);
  assert.equal(calls.length, 1);
  assert.equal((await post({ action: 'request_commander_demo', tableCode: 'PC-HOST01' })).statusCode, 403);
});

test('missing or wrong details, robots and floods are refused by the server', async () => {
  const { calls, send } = told();
  const db = memoryDb();
  const limits = [];
  const post = await loadRoute(db, send, (limit) => { limits.push(limit); return true; });
  for (const [change, field] of [
    [{ roomName: ' ' }, 'roomName'], [{ name: '' }, 'name'], [{ email: '' }, 'email'],
    [{ email: 'not-an-email' }, 'email'], [{ email: '', phone: '123' }, 'phone'], [{ tables: 'many' }, 'tables'],
    [{ email: 'a@mailinator.com' }, 'email'],
  ]) {
    const res = await post({ ...ASK, ...change });
    assert.equal(res.statusCode, 400, JSON.stringify(change));
    assert.equal(res.body.field, field, JSON.stringify([change, res.body]));
    assert.ok(res.body.error);
  }
  assert.equal((await post({ ...ASK, website_url: 'http://spam' })).statusCode, 400);
  assert.equal((await post({ ...ASK, elapsedMs: 20 })).statusCode, 400);
  assert.equal(db.rows().length, 0);
  assert.equal(calls.length, 0);
  assert.ok(limits.some((l) => l?.scope === 'commander-demo' && l.max <= 10));
});

test('a browser cannot write a demo request into a row through toolConfig', async () => {
  const db = memoryDb();
  await (await loadRoute(db, told().send))({
    step: 1, vertical: 'poker_clubs', email: ASK.email, elapsedMs: 9000,
    toolConfig: { demoRequestedAt: '2026-01-01T00:00:00Z', demoRequests: [{ id: 'x', at: '2026-01-01T00:00:00Z' }] },
  });
  assert.equal(db.rows()[0].tool_config.demoRequestedAt, undefined);
  assert.equal(db.rows()[0].tool_config.demoRequests, undefined);
});

test('the owner notice carries what is needed to call back, once per ask', async () => {
  const db = memoryDb({ rows: [{ ...establishedHost(), tool_config: { demoRequestedAt: '2026-12-31T00:00:00.000Z' } }] });
  const sent = [];
  const notifyFn = async (_db, payload) => { sent.push(payload); db.tables.notifications.push({ user_id: payload.userId, data: payload.data }); return { ok: true }; };
  const tell = (demoRequest) => lifecycle.sendInstantOwnerWhaleAlert(db, db.rows()[0], {
    reason: 'commander_demo', demoRequest, notifyFn, fetchImpl: async () => ({ ok: false, status: 500, json: async () => ({}), text: async () => '' }),
  });
  const first = { id: 'ask-1', name: 'Alex Moreno', phone: '+15125550188', email: ASK.email, tables: 12, source: '/club-commander/pricing', message: 'Two Lists?' };
  assert.equal((await tell(first)).alerted, true);
  for (const part of ['Alex Moreno', '+15125550188', '12', '/club-commander/pricing', 'Two Lists?']) assert.ok(sent[0].body.includes(part), part);
  assert.match(sent[0].url, /tab=demos/);
  assert.equal((await tell(first)).alerted, false, 'the same ask is not sent twice');
  db.rows()[0].tool_config.demoAlertedAt = null; // what a new ask does
  assert.equal((await tell({ ...first, id: 'ask-2' })).alerted, true, 'asking again later is a new notice');
  assert.equal(sent.length, 2);
});

test('the count is by page and by week, and an unread count is never a zero', async () => {
  const { loadCommanderDemoReport } = await import('../src/lib/growth/commanderDemoRequest.server.mjs');
  const now = new Date('2026-12-31T12:00:00Z');
  const ago = (days) => new Date(now.getTime() - days * 86400000).toISOString();
  const row = (id, demoRequests, extra = {}) => ({ id, tool_config: { demoRequestedAt: demoRequests.at(-1).at, demoRequests, ...extra } });
  const rows = [
    row('a', [{ id: '1', at: ago(20), source: '/compare/x' }, { id: '2', at: ago(1), source: '/club-commander' }]),
    row('b', [{ id: '3', at: ago(3), source: '/club-commander' }]),
    row('c', [{ id: '3', at: ago(3), source: '/club-commander' }], { mergedIntoLeadId: 'b' }),
    row('d', [{ id: '4', at: ago(2), source: '/club-commander' }], { isSyntheticProbe: true }),
    { id: 'e', landing_path: '/start/poker-club?x=1', tool_config: { demoRequestedAt: ago(100) } },
    { id: 'f', tool_config: {} },
  ];
  const report = await loadCommanderDemoReport(memoryDb({ rows }), now);
  assert.deepEqual([report.total, report.last7, report.last30], [4, 2, 3]);
  assert.deepEqual(report.bySource.map((s) => [s.source, s.last7, s.last30, s.total]), [
    ['/club-commander', 2, 2, 2], ['/compare/x', 0, 1, 1], ['/start/poker-club', 0, 0, 1],
  ]);
  assert.deepEqual(report.byWeek.map((w) => w.total), [0, 0, 0, 0, 0, 1, 0, 2]);

  assert.deepEqual(await loadCommanderDemoReport(memoryDb({ fail: { [`${TABLE}:select`]: true } })), { status: 'unavailable' });
  assert.equal((await loadCommanderDemoReport(memoryDb())).total, 0, 'a real zero is still a zero');
  const panel = read('src/components/growth/clients/AdminDemoRequestsPanel.jsx');
  assert.match(panel, /report\.status !== 'measured'[\s\S]{0,400}Could Not Be Read/);
  assert.match(read('src/components/growth/clients/AdminGrowthLeadsClient.jsx'), /setDemoReport\(json\.demoRequests \|\| \{ status: 'unavailable' \}\)/);
  assert.match(read('pages/api/admin/growth-leads.js'), /loadCommanderDemoReport\(adm\)/);
});

const CALL_ASKS = [
  [{ action: 'request_whisper_callback', phone: '(512) 555-0199', organizationName: 'Riverbend', tables: 10, source: '/club-commander/demo' }, 'callback'],
  [{ action: 'book_setup_call', phone: '(512) 555-0199', organizationName: 'Riverbend', preferredSlot: 'Tomorrow 10:00 AM CT', source: '/start/poker-club' }, 'setup_call'],
];

test('"call me" and "book a setup call" are saved first, like any other demo request', async () => {
  for (const [ask, kind] of CALL_ASKS) {
    const automatic = [];
    const more = (outcome) => ({
      notifyOwnerHotSetupAction: async () => outcome,
      initiateTwilioWhisperBridgeCall: async () => { automatic.push('call'); return { initiated: true }; },
      dispatchSetupCallBookingReceipt: async () => { automatic.push('email'); return { sent: true }; },
    });
    // Saved, told, counted, and an existing room keeps its settings.
    const host = { ...establishedHost(), contact_key: 'phone:+15125550199', phone_e164: '+15125550199' };
    const db = memoryDb({ rows: [host] });
    const res = await (await loadRoute(db, null, undefined, more({ ok: true, bellOk: true })))(ask);
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    const [row] = db.rows();
    assert.deepEqual([...row.tool_config.demoRequests[0].kinds], [kind]);
    assert.equal(row.tool_config.demoNotice.status, 'sent');
    assert.deepEqual([row.organization_name, row.capture_token_hash, row.sms_opt_in], ['Riverbend Main Floor', 'keep-me', undefined]);

    // A failed save is an error: no call, no email, no "queued".
    automatic.length = 0;
    const lost = await (await loadRoute(memoryDb({ fail: { [`${TABLE}:upsert`]: true } }), null, undefined, more({ ok: true, bellOk: true })))(ask);
    assert.equal(lost.statusCode, 500);
    assert.equal(lost.body.ok, false);
    assert.deepEqual(automatic, []);

    // A failed notice is kept as failed.
    const quiet = memoryDb();
    await (await loadRoute(quiet, null, undefined, more({ ok: true, bellOk: false })))(ask);
    assert.equal(quiet.rows()[0].tool_config.demoNotice.status, 'failed');

    // Opted out: saved and told, but nothing automatic.
    automatic.length = 0;
    const out = memoryDb();
    out.tables.growth_suppressions = [{ id: 's', normalized_value: '+15125550199' }];
    const answered = await (await loadRoute(out, null, undefined, more({ ok: true, bellOk: true })))(ask);
    assert.equal(answered.statusCode, 200);
    assert.equal(out.rows()[0].tool_config.demoRequests.length, 1);
    assert.deepEqual(automatic, []);
  }
});

test('asking for a call after asking for a demo tells the owner again, as one request', async () => {
  const db = memoryDb();
  const { calls, send } = told();
  const bells = [];
  const post = await loadRoute(db, send, undefined, { notifyOwnerHotSetupAction: async (_db, o) => { bells.push(o); return { ok: true, bellOk: true }; } });
  await post({ ...ASK, email: '', phone: '(512) 555-0199' });
  await post(CALL_ASKS[0][0]);
  await post(CALL_ASKS[0][0]);
  assert.equal(calls.length, 1);
  assert.equal(bells.length, 1, 'the same ask twice rings once');
  assert.equal(db.rows()[0].tool_config.demoRequests.length, 1);
  assert.deepEqual([...db.rows()[0].tool_config.demoRequests[0].kinds], ['demo', 'callback']);
});

test('the real owner action reports which notices went out', async () => {
  const db = memoryDb({ rows: [establishedHost()] });
  const down = await lifecycle.notifyOwnerHotSetupAction(db, { title: 'T', leadRow: db.rows()[0], demoRequest: { id: 'x' }, notifyFn: async () => ({ ok: false }) });
  assert.deepEqual([down.bellOk, down.emailSent, down.smsSent], [false, false, false]);
  const up = await lifecycle.notifyOwnerHotSetupAction(db, { title: 'T', notifyFn: async () => ({ ok: true }) });
  assert.equal(up.bellOk, true);
});

test('a setup call time is still ahead, and the words claim no more than was done', async () => {
  const { setupCallSlots, callbackSavedText, setupCallSavedText } = await import('../src/lib/growth/commanderDemoRequest.mjs');
  const today = (iso) => setupCallSlots(new Date(iso)).filter((s) => s.startsWith('Today'));
  assert.equal(today('2026-12-31T16:00:00Z').length, 2);
  assert.deepEqual(today('2026-12-31T21:00:00Z'), ['Today 4:30 PM CT']);
  assert.deepEqual(today('2027-01-01T04:00:00Z'), []);
  assert.doesNotMatch(callbackSavedText({ phone: '1', bridgeInitiated: false }), /Now|60 Seconds/);
  assert.doesNotMatch(setupCallSavedText({ preferredSlot: 'S', receiptSent: false }), /Email|Confirmed/);
  const clients = ['ClubCommanderLiveDemoClient', 'PokerClubStartClient', 'PokerRoomRoiCalculatorClient']
    .map((n) => read(`src/components/growth/clients/${n}.jsx`));
  for (const src of clients) assert.doesNotMatch(src, /Setup Call Confirmed|Receipt Dispatched|Prospective Poker Room/);
  assert.doesNotMatch(clients[0], /Walkaway|Est\. |\/Yr/, 'no invented savings for a named room');
  assert.match(clients[0], /Example, Not Your Bill/);
  assert.doesNotMatch(read('pages/api/growth/capture.js'), /_testNowIso/, 'a visitor cannot move the clock past calling hours');
});

function pageFiles(dir) {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (
    e.isDirectory() ? pageFiles(`${dir}/${e.name}`) : e.name.endsWith('.js') ? [`${dir}/${e.name}`] : []));
}

test('every Club Commander page leads to the demo and to the form', () => {
  const guide = read('src/components/seo/AiFanOutGuidePage.jsx');
  assert.match(guide, /startsWith\('\/club-commander\/'\) \? <CommanderDemoCallout \/>/);
  const missing = pageFiles('pages/club-commander')
    .filter((file) => file !== 'pages/club-commander/demo.js')
    .filter((file) => { const src = read(file); return !src.includes('<CommanderDemoCallout') && !/export default AiFanOutGuidePage/.test(src); });
  assert.deepEqual(missing, [], 'Render <CommanderDemoCallout /> near the top of these pages.');
  for (const file of [
    'pages/es/club-commander.js', 'pages/pt/club-commander.js', 'pages/features/club-commander.js',
    'pages/compare/club-commander-vs-pokeratlas.js', 'pages/reviews/[product].js',
    'src/components/growth/clients/PokerClubStartClient.jsx',
  ]) assert.match(read(file), /<CommanderDemoCallout/, file);

  const callout = read('src/components/commander/CommanderDemoCallout.jsx');
  assert.match(callout, /href=\{DEMO_PAGE_PATH\}/);
  assert.match(callout, /href=\{DEMO_FORM_HREF\}/);
  const demo = read('pages/club-commander/demo.js');
  assert.match(demo, /<CommanderDemoForm preview=/);
  assert.doesNotMatch(demo, /next\/dynamic/, 'the form is in the page itself, so a link to it lands on it');
  // The shell used to throw every in-app link to `/page#section` back to the top.
  assert.match(read('pages/_app.js'), /getElementById\(id\)[\s\S]{0,120}section\.scrollIntoView[\s\S]{0,200}setTimeout\(\(\) => requestAnimationFrame\(land\)/);
});

test('the pages say only what happened', () => {
  const form = read('src/components/commander/CommanderDemoForm.jsx');
  assert.match(form, /!res\.ok \|\| data\.demoRequested !== true/);
  assert.match(read('src/components/growth/clients/PokerClubStartClient.jsx'), /!res\.ok \|\| data\.demoRequested !== true/);
  const demoClient = read('src/components/growth/clients/ClubCommanderLiveDemoClient.jsx');
  const start = read('src/components/growth/clients/PokerClubStartClient.jsx');
  for (const src of [form, demoClient, start]) assert.doesNotMatch(src, /Confirmation Sent|Sandbox Provisioned/);
  assert.doesNotMatch(start, /commanderDemoRequested: true/, 'saving room details is not asking for a demo');
  const demo = read('pages/club-commander/demo.js');
  assert.match(demo, /let telemetry = null;/);
  assert.doesNotMatch(demo + demoClient, /runningCashGames: 6/, 'a failed read shows no numbers');
  const drip = read('src/lib/growth/growthEventLifecycle.server.mjs');
  assert.equal(drip.match(/hasCommanderDemoRequest\(r\)/g)?.length, 3, 'no drip email to someone waiting for a person');
});

test('a quote shows only with a real room, a person and a dated consent', async () => {
  const { ROOM_QUOTES, approvedRoomQuotes } = await import('../src/content/commander/roomQuotes.mjs');
  assert.equal(approvedRoomQuotes().length, ROOM_QUOTES.length, 'every quote in the file is complete');
  const now = new Date('2027-01-10T00:00:00Z');
  const full = { quote: 'Q', person: 'P', role: 'Manager', room: 'R', consentOn: '2027-01-02', consentRef: 'Email, 2 January 2027' };
  assert.equal(approvedRoomQuotes([full], now).length, 1);
  for (const key of Object.keys(full)) assert.equal(approvedRoomQuotes([{ ...full, [key]: '' }], now).length, 0, key);
  for (const consentOn of ['2027-02-30', '2027-06-01', 'yes']) assert.equal(approvedRoomQuotes([{ ...full, consentOn }], now).length, 0, consentOn);
  assert.match(read('src/components/commander/CommanderRoomQuotes.jsx'), /quotes\.length === 0\) return null/);
});
