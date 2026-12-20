/*
 * The draft-autosave probe may only ever touch its own fixture (2026-11-09).
 *
 * The probe signs in as the designated test identity against the published
 * app, so its request allowlist is the thing standing between a verification
 * run and a real person's conversation. These run offline.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { APP_ORIGIN, AUTH_ORIGIN } from '../scripts/ci/messenger-live-configuration.mjs';
import {
  FIXTURE_TITLE, SURFACE_DEBOUNCE_MS, draftConfiguration, allowedDraftRequest,
  BURST_REFUSAL, BURST_SENDS, allowedBurstBrowserRequest, burstForwardedBody, composerPacing, runComposerBurst,
} from '../scripts/ci/messenger-draft-autosave-live.mjs';
import { DRAFT_SAVE_DELAY_MS, POSITION_SAVE_DELAY_MS } from '../src/lib/messenger/continuityBudget.mjs';

const id = n => `00000000-0000-5000-8000-${String(n).padStart(12, '0')}`;
const env = {
  TEST_USER_EMAIL: 'fixture@example.invalid', TEST_USER_PASSWORD: 'fixture-value',
  NEXT_PUBLIC_SUPABASE_URL: AUTH_ORIGIN, NEXT_PUBLIC_SUPABASE_ANON_KEY: 'fixture-key',
  MESSENGER_EXPECTED_SHA: 'a'.repeat(40), MESSENGER_VERIFY_MODE: 'isolated-draft-autosave',
  MESSENGER_FIXTURE_CONVERSATION_ID: id(1), MESSENGER_FIXTURE_SECOND_CONVERSATION_ID: id(2),
};
const fixture = draftConfiguration(env);
const route = APP_ORIGIN + '/api/messenger/continuity';
const write = (conversationId, text, expectedRevision = 0) => ({ action: 'write', conversationId, field: 'draft', expectedRevision, value: { text, replyToId: null } });
const allow = (method, url, body) => allowedDraftRequest(method, url, body, fixture);

test('configuration demands the explicit mode and two distinct fixture conversations', () => {
  assert.throws(() => draftConfiguration({ ...env, MESSENGER_VERIFY_MODE: 'isolated-continuity' }));
  assert.throws(() => draftConfiguration({ ...env, MESSENGER_FIXTURE_SECOND_CONVERSATION_ID: id(1) }));
  assert.throws(() => draftConfiguration({ ...env, MESSENGER_FIXTURE_SECOND_CONVERSATION_ID: 'not-a-uuid' }));
  assert.throws(() => draftConfiguration({ ...env, TEST_USER_PASSWORD: '' }));
  assert.equal(SURFACE_DEBOUNCE_MS, 600);
});

const social = { workspace: 'social', folder: 'messages' };

test('both read shapes the controller sends are permitted, and only for owned scope', () => {
  // A refused read is indistinguishable from an empty draft, so the allowlist
  // must admit exactly what the controller sends: one conversation, or the
  // whole social workspace.
  assert.equal(allow('POST', route, { action: 'read', conversationId: fixture.a, workspace: social }), true);
  assert.equal(allow('POST', route, { action: 'read', conversationId: fixture.b, workspace: social }), true);
  assert.equal(allow('POST', route, { action: 'read', workspace: social }), true);
  assert.equal(allow('POST', route, { action: 'read', conversationId: id(99), workspace: social }), false);
  assert.equal(allow('POST', route, { action: 'read', workspace: { workspace: 'club', clubId: id(5) } }), false);
  assert.equal(allow('POST', route, { action: 'read', conversationId: fixture.a, workspace: social, savedCursor: {} }), false);
  assert.equal(allow('POST', route, write(id(99), `${FIXTURE_TITLE}: x`)), false);
});

test('only the draft field, only labelled text, and never another endpoint or origin', () => {
  assert.equal(allow('POST', route, write(fixture.a, `${FIXTURE_TITLE}: x`)), true);
  assert.equal(allow('POST', route, write(fixture.a, '')), true, 'clearing a draft is part of the contract');
  assert.equal(allow('POST', route, write(fixture.a, 'unlabelled text')), false);
  assert.equal(allow('POST', route, { ...write(fixture.a, `${FIXTURE_TITLE}: x`), field: 'pin' }), false);
  assert.equal(allow('POST', route, { ...write(fixture.a, `${FIXTURE_TITLE}: x`), field: 'saved' }), false);
  assert.equal(allow('POST', route, { ...write(fixture.a, `${FIXTURE_TITLE}: x`), value: { text: `${FIXTURE_TITLE}: x`, replyToId: id(3) } }), false);
  assert.equal(allow('POST', route, { ...write(fixture.a, `${FIXTURE_TITLE}: x`), expectedRevision: -1 }), false);
  assert.equal(allow('GET', route, { action: 'read', conversationId: fixture.a }), false);
  assert.equal(allow('POST', APP_ORIGIN + '/api/messenger/delete-conversation', { conversationId: fixture.a }), false);
  assert.equal(allow('POST', APP_ORIGIN + '/api/messenger/mark-read', { conversationId: fixture.a }), false);
  assert.equal(allow('POST', 'https://example.invalid/api/messenger/continuity', { action: 'read', conversationId: fixture.a }), false);
  assert.equal(allow('POST', route + '?x=1', { action: 'read', conversationId: fixture.a }), false);
});

test('the one send may only reach fixture A with labelled content', () => {
  const send = APP_ORIGIN + '/api/messenger/send-message';
  assert.equal(allow('POST', send, { conversationId: fixture.a, content: `${FIXTURE_TITLE}: Sent 1` }), true);
  assert.equal(allow('POST', send, { conversationId: fixture.b, content: `${FIXTURE_TITLE}: Sent 1` }), false);
  assert.equal(allow('POST', send, { conversationId: fixture.a, content: 'hello' }), false);
  assert.equal(allow('POST', send, { conversationId: id(99), content: `${FIXTURE_TITLE}: Sent 1` }), false);
});

test('the CLI fails closed before any network call and writes a sanitized receipt', () => {
  const dir = mkdtempSync(join(tmpdir(), 'messenger-draft-autosave-'));
  try {
    const result = spawnSync(process.execPath, ['scripts/ci/messenger-draft-autosave-live.mjs'],
      { env: { PATH: process.env.PATH, MESSENGER_EVIDENCE_DIR: dir }, encoding: 'utf8', timeout: 20000 });
    assert.ifError(result.error);
    assert.equal(result.status, 1, 'an unconfigured run must fail');
    const receipt = JSON.parse(readFileSync(join(dir, 'result.json'), 'utf8'));
    assert.equal(receipt.status, 'failed');
    assert.ok(receipt.error, 'the receipt names why it refused');
    const text = JSON.stringify(receipt);
    assert.equal(/fixture-value|password|anon-key|Bearer |eyJ/i.test(text), false, 'no credential may reach the receipt');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ─────────────────────────── Composer burst ───────────────────────────────
// The burst drives the real messenger page as the test identity, so its guard
// has to admit what that page needs and nothing that reaches past fixture A.
const burstAllow = (method, url, body) => allowedBurstBrowserRequest(method, url, body, fixture);
const app = path => APP_ORIGIN + path;
const label = `${FIXTURE_TITLE}: Burst`;
const position = (conversationId, messageId = id(7), offset = -12) => ({ action: 'write', conversationId, field: 'position', expectedRevision: 3, value: { messageId, offset } });
const sendBody = (conversationId, content) => ({ requestId: id(40), conversationId, content, message_type: 'text', media_metadata: null });

test('the burst guard admits what the messenger page needs for fixture A', () => {
  const allowed = [
    ['GET', app('/hub/messenger?conversation=' + fixture.a), null],
    ['GET', app('/_next/static/chunks/pages/hub/messenger-abc.js'), null],
    ['HEAD', app('/images/global-header/avatar.png'), null],
    ['GET', app('/api/friends?action=list'), null],
    ['GET', app('/api/health'), null],
    ['GET', AUTH_ORIGIN + '/rest/v1/profiles?select=id&id=eq.' + id(9), null],
    ['GET', AUTH_ORIGIN + '/auth/v1/user', null],
    ['POST', app('/api/user/get-header-stats'), {}],
    ['POST', app('/api/messenger/get-conversations'), { workspace: 'feed', clubId: null, folder: 'messages', window: 40, pinnedIds: [] }],
    ['POST', app('/api/messenger/get-conversations'), { workspace: 'resolve', conversationId: fixture.a }],
    ['POST', app('/api/messenger/get-messages'), { conversationId: fixture.a, userId: id(8), limit: 50, firstUnread: false }],
    ['POST', app('/api/messenger/mark-read'), { conversationId: fixture.a, throughMessageId: id(7), includeIssuerThreads: true }],
    ['POST', route, { action: 'read', workspace: social }],
    ['POST', route, { action: 'read', conversationId: fixture.a, workspace: social }],
    ['POST', route, write(fixture.a, `${label} typed`, 4)],
    ['POST', route, write(fixture.a, '', 5)],
    ['POST', route, position(fixture.a)],
    ['POST', route, position(fixture.a, null, 0)],
    ['POST', app('/api/messenger/send-message'), sendBody(fixture.a, `${label} Message 1\nLine 1`)],
  ];
  for (const [method, url, body] of allowed) assert.equal(burstAllow(method, url, body), true, `${method} ${url} ${JSON.stringify(body)}`);
});

test('the burst guard refuses everything that reaches past fixture A', () => {
  const refused = [
    // another conversation, by every door
    ['POST', route, write(id(99), `${label} x`)],
    ['POST', route, position(id(99))],
    ['POST', route, position(fixture.b)],
    ['POST', route, write(fixture.b, `${label} x`)],
    ['POST', route, { action: 'read', conversationId: id(99), workspace: social }],
    ['POST', route, { action: 'read', conversationId: fixture.b, workspace: social }],
    ['POST', app('/api/messenger/get-messages'), { conversationId: id(99), limit: 50 }],
    ['POST', app('/api/messenger/get-messages'), {}],
    ['POST', app('/api/messenger/mark-read'), { conversationId: id(99), throughMessageId: id(7) }],
    ['POST', app('/api/messenger/mark-read'), { conversationId: fixture.a }],
    ['POST', app('/api/messenger/mark-read'), { conversationId: fixture.a, throughMessageId: id(7), everything: true }],
    ['POST', app('/api/messenger/get-conversations'), { workspace: 'resolve', conversationId: id(99) }],
    ['POST', app('/api/messenger/get-conversations'), { workspace: 'club', clubId: id(5), folder: 'messages' }],
    ['POST', app('/api/messenger/get-conversations'), { workspace: 'feed', clubId: id(5) }],
    ['POST', app('/api/messenger/get-conversations'), { workspace: 'invoice-question', invoiceId: id(6), conversationId: fixture.a }],
    ['POST', app('/api/user/get-header-stats'), { conversationId: id(99) }],
    // text that is not labelled, and fields the burst never owns
    ['POST', route, write(fixture.a, 'unlabelled text')],
    ['POST', route, { ...write(fixture.a, `${label} x`), value: { text: `${label} x`, replyToId: id(3) } }],
    ['POST', route, { ...write(fixture.a, `${label} x`), field: 'pin', value: true }],
    ['POST', route, { ...write(fixture.a, `${label} x`), field: 'saved', value: { messageId: id(7), saved: true } }],
    ['POST', route, { ...write(fixture.a, `${label} x`), expectedRevision: -1 }],
    ['POST', route, { ...write(fixture.a, `${label} x`), extra: 1 }],
    ['POST', route, { ...position(fixture.a), value: { messageId: 'not-a-message', offset: 0 } }],
    ['POST', route, { ...position(fixture.a), value: { messageId: id(7), offset: 100001 } }],
    ['POST', route, { action: 'read', workspace: { workspace: 'club', clubId: id(5) } }],
    ['POST', route, { action: 'read', workspace: social, savedCursor: {} }],
    ['POST', route, null],
    // sends
    ['POST', app('/api/messenger/send-message'), sendBody(fixture.b, `${label} Message 1`)],
    ['POST', app('/api/messenger/send-message'), sendBody(id(99), `${label} Message 1`)],
    ['POST', app('/api/messenger/send-message'), sendBody(fixture.a, 'hello')],
    ['POST', app('/api/messenger/send-message'), { ...sendBody(fixture.a, `${label} Message 1`), message_type: 'image' }],
    ['POST', app('/api/messenger/send-message'), { ...sendBody(fixture.a, `${label} Message 1`), media_metadata: { url: 'x' } }],
    // other endpoints, methods, query strings and origins
    ['POST', app('/api/messenger/delete-conversation'), { conversationId: fixture.a }],
    ['POST', app('/api/messenger/delete-message'), { conversationId: fixture.a, messageId: id(7) }],
    ['POST', app('/api/messenger/mark-all-read'), {}],
    ['POST', app('/api/messenger/react-message'), { conversationId: fixture.a }],
    ['POST', app('/api/auth/ensure-profile'), {}],
    ['POST', app('/api/social/presence'), { ids: [id(9)] }],
    ['POST', route + '?x=1', { action: 'read', workspace: social }],
    ['POST', app('/api/messenger/send-message?x=1'), sendBody(fixture.a, `${label} Message 1`)],
    ['GET', route, null],
    ['GET', app('/api/messenger/get-conversations'), null],
    ['GET', app('/api/friends?action=remove&id=' + id(9)), null],
    ['GET', app('/api/notifications/feed'), null],
    ['PUT', route, write(fixture.a, `${label} x`)],
    ['DELETE', app('/hub/messenger'), null],
    ['POST', 'https://example.invalid/api/messenger/continuity', { action: 'read', workspace: social }],
    ['GET', 'https://example.invalid/tracker.js', null],
    ['POST', AUTH_ORIGIN + '/rest/v1/profiles', { username: 'x' }],
    ['PATCH', AUTH_ORIGIN + '/rest/v1/profiles?id=eq.' + id(9), { username: 'x' }],
    ['POST', AUTH_ORIGIN + '/rest/v1/rpc/anything', {}],
    ['GET', AUTH_ORIGIN + '/rest/v1/rpc/anything', null],
    ['POST', AUTH_ORIGIN + '/auth/v1/token?grant_type=refresh_token', {}],
    ['GET', 'not a url', null],
  ];
  for (const [method, url, body] of refused) assert.equal(burstAllow(method, url, body), false, `${method} ${url} ${JSON.stringify(body)}`);
  assert.equal(allowedBurstBrowserRequest('POST', route, write(fixture.a, `${label} x`), null), false, 'no fixture, no request');
});

test('a refusal by the guard can never look like the fault under test, and a read receipt is narrowed', () => {
  assert.notEqual(BURST_REFUSAL.status, 429);
  assert.equal(/too many/i.test(BURST_REFUSAL.body), false);
  assert.equal(JSON.parse(BURST_REFUSAL.body).retryAfter, undefined);
  assert.deepEqual(JSON.parse(burstForwardedBody(app('/api/messenger/mark-read'), { conversationId: fixture.a, throughMessageId: id(7), includeIssuerThreads: true })),
    { conversationId: fixture.a, throughMessageId: id(7) });
  assert.equal(burstForwardedBody(route, write(fixture.a, `${label} x`)), undefined);
});

test('typing pauses straddle the page save delay, whatever it is set to', () => {
  for (const budget of [undefined, { DRAFT_SAVE_DELAY_MS: 600, POSITION_SAVE_DELAY_MS: 400 },
    { DRAFT_SAVE_DELAY_MS: 600, PAGE_DRAFT_SAVE_DELAY_MS: 1500, POSITION_SAVE_DELAY_MS: 400, CONTINUITY_WINDOW_MS: 60000 }]) {
    const pacing = composerPacing(budget);
    const drafts = budget ? Object.entries(budget).filter(([name]) => /DRAFT/.test(name)).map(([, value]) => value) : [DRAFT_SAVE_DELAY_MS];
    assert.ok(pacing.shortPause < Math.min(...drafts), 'the short pause must not let a save fire');
    assert.ok(pacing.longPause > Math.max(...drafts), 'the long pause must let a save fire');
    assert.ok(pacing.scrollPause > (budget?.POSITION_SAVE_DELAY_MS ?? POSITION_SAVE_DELAY_MS));
    assert.ok(pacing.settle > Math.max(...drafts));
  }
  assert.throws(() => composerPacing({ CONTINUITY_WINDOW_MS: 60000 }), /save delays are missing/);
});

// A stand-in for Playwright and the messenger page. It behaves as the page
// does at the level the burst can see: a typed draft saves once the save delay
// passes without a keystroke, a scroll saves the reading position, a send is
// followed by the draft clear, and every request goes through the burst's own
// route handler. Time is simulated, so twenty seconds of typing takes none.
const SECRET = 'eyJ-fixture-session-value';
const PAGE_TEXT = 'Private Page Words';
function fakeMessenger({ continuityStatus = () => 200, sendStatus = () => 200, text = false, retry = false, rogue = null } = {}) {
  const seen = { forwarded: [], refusals: [], continuity: 0, sends: 0, launched: 0, closed: 0, unrouted: 0 };
  const page$ = { draft: '', draftDirty: 0, positionDirty: 0, revision: 0, clock: 0 };
  let handler = null;
  const call = async (method, url, body) => {
    let outcome = null;
    await handler({
      request: () => ({ method: () => method, url: () => url, postDataJSON: () => { if (body == null) throw new Error('no body'); return body; } }),
      continue: async () => { outcome = { status: 200 }; },
      abort: async () => { outcome = { aborted: true }; },
      fulfill: async options => { outcome = options.response ? { status: options.response.status() } : { status: options.status, body: options.body }; },
      fetch: async (options = {}) => {
        const sent = options.postData ? JSON.parse(options.postData) : body;
        seen.forwarded.push({ url, body: sent });
        const path = new URL(url).pathname;
        const status = path === '/api/messenger/continuity' ? continuityStatus(++seen.continuity, sent)
          : path === '/api/messenger/send-message' ? sendStatus(++seen.sends) : 200;
        return { status: () => status, ok: () => status === 200,
          json: async () => (status === 200 ? { success: true, msgId: id(500 + seen.sends), content: `${PAGE_TEXT} ${SECRET}` } : { error: 'Too many requests', retryAfter: 30 }) };
      },
    });
    if (outcome && outcome.status === BURST_REFUSAL.status && outcome.body === BURST_REFUSAL.body) seen.refusals.push(`${method} ${url}`);
    if (outcome?.aborted) seen.refusals.push(`${method} ${url}`);
    return outcome;
  };
  const saveDraft = () => call('POST', route, write(fixture.a, page$.draft, page$.revision++));
  const savePosition = () => call('POST', route, position(fixture.a, id(7), -(page$.revision++)));
  const sleep = async ms => {
    page$.clock += ms;
    if (page$.draftDirty && page$.clock - page$.draftDirty >= DRAFT_SAVE_DELAY_MS) { page$.draftDirty = 0; await saveDraft(); }
    if (page$.positionDirty && page$.clock - page$.positionDirty >= POSITION_SAVE_DELAY_MS) { page$.positionDirty = 0; await savePosition(); }
  };
  const box = {
    waitFor: async () => {},
    fill: async value => { page$.draft = value; page$.draftDirty = page$.clock; },
    pressSequentially: async (value, { delay = 0 } = {}) => { page$.clock += delay * value.length; page$.draft += value; page$.draftDirty = page$.clock; },
  };
  const page = {
    on: () => {}, setDefaultTimeout: () => {},
    goto: async url => {
      await call('GET', url, null);
      await call('GET', 'https://cdn.example.invalid/sdk.js', null);
      await call('POST', app('/api/auth/ensure-profile'), {});
      await call('POST', app('/api/user/get-header-stats'), {});
      await call('POST', route, { action: 'read', workspace: social });
      await call('POST', route, { action: 'read', conversationId: fixture.a, workspace: social });
      await call('POST', app('/api/messenger/get-messages'), { conversationId: fixture.a, limit: 50, firstUnread: false });
      await call('POST', app('/api/messenger/mark-read'), { conversationId: fixture.a, throughMessageId: id(7), includeIssuerThreads: true });
      if (rogue) await call(...rogue);
    },
    getByRole: () => box,
    getByTitle: () => ({ click: async () => {
      const content = page$.draft;
      page$.draft = ''; page$.draftDirty = 0;
      await call('POST', app('/api/messenger/send-message'), sendBody(fixture.a, content));
      await saveDraft(); // the draft clear that follows a send
    } }),
    locator: () => ({ evaluate: async () => { page$.positionDirty = page$.clock; return 640; } }),
    evaluate: async fn => {
      if (fn.name === 'readBurstSignals') return { text, retry };
      if (fn.name === 'hideBurstTab') { if (page$.positionDirty) { page$.positionDirty = 0; await savePosition(); } return true; }
      throw new Error(`unexpected page function ${fn.name}`);
    },
  };
  const context = {
    addInitScript: async () => {}, routeWebSocket: async () => {},
    route: async (_pattern, fn) => { handler = fn; },
    newPage: async () => page,
    unrouteAll: async () => { seen.unrouted++; }, close: async () => { seen.closed++; },
  };
  const chromium = { launch: async () => { seen.launched++; return { newContext: async () => context, close: async () => { seen.closed++; } }; } };
  return { seen, deps: { chromium, sleep, now: () => page$.clock } };
}
const session = { access_token: SECRET, refresh_token: SECRET, user: { id: id(8) } };
const burstRun = async options => {
  const fake = fakeMessenger(options);
  const report = { checks: [] };
  let error = null;
  try { await runComposerBurst({ session, fixture, report, deps: fake.deps }); } catch (failure) { error = failure; }
  return { ...fake, report, error, receipt: JSON.stringify({ ...report, error: error?.message }) };
};
const clean = receipt => assert.equal(
  new RegExp(`password|Bearer|eyJ|${PAGE_TEXT}|${FIXTURE_TITLE}|fixture-value`, 'i').test(receipt), false,
  'no credential, page text or fixture text may reach the receipt');

test('a clean composer burst passes and records counts, statuses and nothing the page said', async () => {
  const { report, error, receipt, seen } = await burstRun();
  assert.equal(error, null);
  const burst = report.burst;
  assert.equal(burst.status, 'passed');
  assert.equal(burst.continuity429, 0);
  assert.equal(burst.sendsConfirmed, BURST_SENDS);
  assert.ok(burst.typingCycles >= 10, 'about twenty seconds of typing is many bursts');
  assert.ok(burst.draftSaves >= burst.typingCycles, `every long pause saved a draft (${burst.draftSaves} saves, ${burst.typingCycles} bursts)`);
  assert.ok(burst.positionSaves >= 5, `scrolling and leaving saved the reading position (${burst.positionSaves})`);
  assert.ok(burst.reads >= 2);
  assert.equal(burst.tooManyRequestsTextSeen, false);
  assert.equal(burst.retryContinuitySeen, false);
  assert.equal(burst.responses.length, burst.continuityAnswers);
  for (const entry of burst.responses) assert.deepEqual(Object.keys(entry).sort(), ['action', 'field', 'status']);
  assert.match(burst.proves, /each server instance/);
  assert.match(burst.proves, /messenger-autosave-is-never-throttled\.law\.test\.mjs/);
  assert.equal(report.checks.length, 1);
  // Requests the page made outside scope were refused, counted, and did not decide the result.
  assert.equal(burst.refusedByProbe.total, 2);
  assert.equal(burst.refusedByProbe.underTest, 0);
  assert.deepEqual(burst.refusedByProbe.requests, ['GET cdn.example.invalid', 'POST /api/auth/ensure-profile']);
  // Nothing left the browser for another conversation, and the read receipt was narrowed.
  for (const { url, body } of seen.forwarded) {
    assert.equal(new URL(url).origin, APP_ORIGIN);
    if (body?.conversationId) assert.equal(body.conversationId, fixture.a);
    assert.equal(body?.includeIssuerThreads, undefined);
  }
  assert.ok(seen.unrouted === 1 && seen.closed === 2, 'the browser is always closed');
  clean(receipt);
});

test('one continuity 429 fails the burst', async () => {
  const { report, error, receipt } = await burstRun({ continuityStatus: n => (n === 9 ? 429 : 200) });
  assert.match(error?.message || '', /answered 1 of \d+ continuity requests with 429/);
  assert.equal(report.burst.status, 'failed');
  assert.equal(report.burst.continuity429, 1);
  assert.equal(report.burst.proves, undefined, 'a failed run claims nothing');
  assert.equal(report.checks.length, 0, 'a failed burst adds no passing check');
  clean(receipt);
});

test('visible Too Many Requests text fails the burst even when every answer was 200', async () => {
  const { report, error, receipt } = await burstRun({ text: true });
  assert.match(error?.message || '', /showed Too Many Requests text/);
  assert.equal(report.burst.tooManyRequestsTextSeen, true);
  assert.equal(report.burst.continuity429, 0);
  clean(receipt);
});

test('a Retry Continuity control, or a send that is not confirmed, fails the burst', async () => {
  const retry = await burstRun({ retry: true });
  assert.match(retry.error?.message || '', /Retry Continuity control appeared/);
  const lost = await burstRun({ sendStatus: n => (n === 3 ? 500 : 200) });
  assert.match(lost.error?.message || '', /Only 4 of 5 messages were confirmed sent/);
  const throttled = await burstRun({ sendStatus: n => (n === 2 ? 429 : 200) });
  assert.match(throttled.error?.message || '', /A send was answered with 429/);
  for (const run of [retry, lost, throttled]) { assert.equal(run.report.burst.status, 'failed'); clean(run.receipt); }
});

test('a continuity request refused by the probe itself is inconclusive, never a pass and never a 429', async () => {
  const { report, error, seen, receipt } = await burstRun({ rogue: ['POST', route, { ...write(fixture.a, `${label} x`), field: 'pin', value: true }] });
  assert.match(error?.message || '', /^Inconclusive: the probe itself refused 1 continuity or send requests/);
  assert.equal(report.burst.continuity429, 0);
  assert.equal(report.burst.refusedByProbe.underTest, 1);
  assert.equal(seen.forwarded.some(({ body }) => body?.field === 'pin'), false, 'the refused request never left the browser');
  clean(receipt);
});

test('a browser failure is reported by phase only, never with the browser message', async () => {
  const fake = fakeMessenger();
  const report = { checks: [] };
  const chromium = { launch: async () => { throw new Error(`${PAGE_TEXT} ${SECRET} password`); } };
  await assert.rejects(runComposerBurst({ session, fixture, report, deps: { ...fake.deps, chromium } }),
    error => error.message === 'Composer burst could not complete during browser-start (Error)');
  clean(JSON.stringify(report));
});
