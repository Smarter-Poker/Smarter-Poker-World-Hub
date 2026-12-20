#!/usr/bin/env node
// DRAFT AUTOSAVE, VERIFIED AGAINST THE PUBLISHED API (2026-11-09).
//
// Searching the published bundle proved the "Save Draft To Account" banner is
// gone. It proved nothing about whether a draft actually saves. This drives
// the REAL continuity controller — the same module both messenger surfaces
// build — over the REAL deployed endpoint as the designated test identity,
// across two owned fixture conversations that address no person.
//
// Scope: the draft field only, on the two fixture conversations, plus one
// send into fixture A. No other conversation, account, field or endpoint.
//
// COMPOSER BURST (2026-12-20). People saw "Too many requests" with a Retry
// control above the composer while typing. No live check could see that: the
// API steps below never load the page, and messenger-live-check.mjs answers
// every continuity call the page makes with its own refusal. runComposerBurst
// opens the real messenger page as the same test identity, types, scrolls and
// sends in fixture A the way a quick person does, and fails if the server
// answers any /api/messenger/continuity call with 429 or the page ever shows
// that text. Its extra scope: the reading position of fixture A, reading
// fixture A, and labelled sends into fixture A. See allowedBurstBrowserRequest.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { APP_ORIGIN, AUTH_ORIGIN, validateConfiguration } from './messenger-live-configuration.mjs';
import { createContinuityController } from '../../src/lib/messengerContinuity.mjs';
import * as continuityBudget from '../../src/lib/messenger/continuityBudget.mjs';

export const FIXTURE_TITLE = 'Messenger Verification Only';
export const OFFICIAL_FINGERPRINT = '9fec7638c003ad1c';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The surface debounce both messenger surfaces apply to a draft edit.
export const SURFACE_DEBOUNCE_MS = 600;

export function draftConfiguration(env) {
  validateConfiguration(env);
  assert.equal(env.MESSENGER_VERIFY_MODE, 'isolated-draft-autosave', 'Explicit isolated-draft-autosave mode is required');
  for (const key of ['MESSENGER_FIXTURE_CONVERSATION_ID', 'MESSENGER_FIXTURE_SECOND_CONVERSATION_ID']) {
    assert.match(env[key] || '', UUID, `${key} must be an exact fixture UUID`);
  }
  const a = env.MESSENGER_FIXTURE_CONVERSATION_ID;
  const b = env.MESSENGER_FIXTURE_SECOND_CONVERSATION_ID;
  assert.notEqual(a, b, 'Two distinct fixture conversations are required');
  return { a, b, label: FIXTURE_TITLE };
}

// Every request this probe may make. Anything else is refused before it is sent.
export function allowedDraftRequest(method, address, body, fixture) {
  let target;
  try { target = new URL(address); } catch { return false; }
  if (!fixture || target.origin !== APP_ORIGIN || target.search || target.hash || method !== 'POST') return false;
  const owned = id => id === fixture.a || id === fixture.b;
  if (target.pathname === '/api/messenger/continuity') {
    // The controller sends `workspace` on both read shapes, and a
    // whole-workspace read carries no conversationId at all.
    if (body?.action === 'read') {
      const keys = Object.keys(body).sort().join(',');
      if (keys === 'action,workspace') return body.workspace?.workspace === 'social';
      return keys === 'action,conversationId,workspace' && owned(body.conversationId) && body.workspace?.workspace === 'social';
    }
    if (!owned(body?.conversationId)) return false;
    return body.action === 'write' && body.field === 'draft'
      && Number.isSafeInteger(body.expectedRevision) && body.expectedRevision >= 0
      && body.value && typeof body.value.text === 'string' && body.value.replyToId === null
      && (body.value.text === '' || body.value.text.startsWith(FIXTURE_TITLE));
  }
  if (target.pathname === '/api/messenger/send-message') {
    return body?.conversationId === fixture.a && typeof body.content === 'string'
      && body.content.startsWith(FIXTURE_TITLE);
  }
  return false;
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// ───────────────────────── Composer burst ─────────────────────────────────
export const BURST_TYPING_MS = 20_000;
export const BURST_SENDS = 5;
export const BURST_SEND_GAP_MS = 2_500;
// What a request outside the burst's scope is answered with. Deliberately not
// a 429 and not the words the check looks for, so the guard can never produce
// the fault it is looking for.
export const BURST_REFUSAL = Object.freeze({
  status: 403, contentType: 'application/json', body: '{"success":false,"error":"Outside Verification Scope"}',
});
const READ_METHODS = new Set(['GET', 'HEAD']);
const plain = value => !!value && typeof value === 'object' && !Array.isArray(value);
const keysOf = value => Object.keys(value).sort().join(',');
const labelled = text => typeof text === 'string' && text.startsWith(FIXTURE_TITLE);
const revisionOk = value => Number.isSafeInteger(value) && value >= 0;

// Every request the real messenger page may make during the burst. Anything
// else is answered with BURST_REFUSAL (or dropped, for another site) before it
// leaves the browser. Stricter than allowMutation in messenger-live-check.mjs:
// that one lets every GET through and any inbox or history read; this one
// names the reads and ties every conversation id to fixture A.
export function allowedBurstBrowserRequest(method, address, body, fixture) {
  let target;
  try { target = new URL(address); } catch { return false; }
  if (!fixture || !UUID.test(fixture.a || '') || target.username || target.password) return false;
  const path = target.pathname;
  if (target.origin === AUTH_ORIGIN) {
    // Signed-in reads the page makes directly (its own profile row, the
    // session check) and public avatars. Never a write, never a function call.
    const readable = path === '/auth/v1/user' || path.startsWith('/storage/v1/object/public/')
      || (path.startsWith('/rest/v1/') && !path.startsWith('/rest/v1/rpc'));
    return readable && (READ_METHODS.has(method) || method === 'OPTIONS');
  }
  if (target.origin !== APP_ORIGIN) return false;
  if (READ_METHODS.has(method)) {
    // The app's own pages, scripts, styles and images.
    if (path !== '/api' && !path.startsWith('/api/')) return true;
    if (path === '/api/health') return !target.search;
    return path === '/api/friends' && target.search === '?action=list';
  }
  if (method !== 'POST' || target.search || target.hash || !plain(body)) return false;
  const a = fixture.a;
  if (path === '/api/user/get-header-stats') return !('conversationId' in body);
  if (path === '/api/messenger/get-conversations') {
    if (body.workspace === 'resolve') return keysOf(body) === 'conversationId,workspace' && body.conversationId === a;
    // The social inbox list. Never a club or invoice workspace, never another conversation.
    return body.workspace === 'feed' && !body.clubId && !('conversationId' in body) && !('invoiceId' in body);
  }
  if (path === '/api/messenger/get-messages') return body.conversationId === a;
  if (path === '/api/messenger/mark-read') {
    // includeIssuerThreads would reach sibling threads; it is accepted here
    // only because burstForwardedBody removes it before the request is sent.
    return body.conversationId === a && UUID.test(body.throughMessageId || '')
      && Object.keys(body).every(key => ['conversationId', 'throughMessageId', 'includeIssuerThreads'].includes(key));
  }
  if (path === '/api/messenger/continuity') {
    if (body.action === 'read') {
      const keys = keysOf(body);
      if (keys === 'action,workspace') return body.workspace?.workspace === 'social';
      return keys === 'action,conversationId,workspace' && body.conversationId === a && body.workspace?.workspace === 'social';
    }
    if (body.action !== 'write' || body.conversationId !== a || !revisionOk(body.expectedRevision)
      || keysOf(body) !== 'action,conversationId,expectedRevision,field,value' || !plain(body.value)) return false;
    if (body.field === 'draft') {
      return keysOf(body.value) === 'replyToId,text' && body.value.replyToId === null
        && (body.value.text === '' || labelled(body.value.text));
    }
    if (body.field === 'position') {
      return keysOf(body.value) === 'messageId,offset'
        && (body.value.messageId === null || UUID.test(body.value.messageId || ''))
        && Number.isInteger(body.value.offset) && Math.abs(body.value.offset) <= 100000;
    }
    return false;
  }
  if (path === '/api/messenger/send-message') {
    return keysOf(body) === 'content,conversationId,media_metadata,message_type,requestId'
      && body.conversationId === a && labelled(body.content) && body.message_type === 'text'
      && body.media_metadata === null && UUID.test(body.requestId || '');
  }
  return false;
}

// The body actually sent for an allowed request. Only a read receipt is
// narrowed: it is forwarded for fixture A alone.
export function burstForwardedBody(address, body) {
  if (new URL(address).pathname !== '/api/messenger/mark-read') return undefined;
  return JSON.stringify({ conversationId: body.conversationId, throughMessageId: body.throughMessageId });
}

// Pauses derived from the page's own save delays, so they stay shorter and
// longer than the delay whatever it is changed to.
export function composerPacing(budget = continuityBudget) {
  const delays = pattern => Object.entries(budget)
    .filter(([name, value]) => pattern.test(name) && /DELAY/.test(name) && /_MS$/.test(name) && Number.isFinite(value) && value > 0)
    .map(([, value]) => value);
  const draft = delays(/DRAFT/);
  const position = delays(/POSITION/);
  assert.ok(draft.length && position.length, 'The composer save delays are missing from continuityBudget.mjs');
  return {
    shortPause: Math.max(50, Math.floor(Math.min(...draft) / 3)), // a pause in typing that must NOT save
    longPause: Math.max(...draft) + 300,                           // a pause that must save
    scrollPause: Math.max(...position) + 300,
    settle: Math.max(...draft, ...position) + 3200,                // outlast every delay in play, as step 8 does
  };
}

// These three run inside the page.
function watchBurstSignals() {
  const seen = { text: false, retry: false };
  window.__burstSignals = seen;
  let queued = false;
  const check = () => {
    queued = false;
    const body = document.body;
    if (!body) return;
    if (/too many requests/i.test(body.textContent || '')) seen.text = true;
    if (body.querySelector('button[aria-label="Retry Continuity"]')) seen.retry = true;
  };
  new MutationObserver(() => { if (!queued) { queued = true; setTimeout(check, 100); } })
    .observe(document, { subtree: true, childList: true, characterData: true });
}
function readBurstSignals() {
  const seen = window.__burstSignals || {};
  const body = document.body;
  return {
    text: seen.text === true || /too many requests/i.test((body && (body.innerText || body.textContent)) || ''),
    retry: seen.retry === true || !!(body && body.querySelector('button[aria-label="Retry Continuity"]')),
  };
}
function hideBurstTab() {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  document.dispatchEvent(new Event('visibilitychange'));
  // The page saves what is still pending when it is left (useMessengerContinuity
  // listens for pagehide), so both leave signals are sent.
  window.dispatchEvent(new Event('pagehide'));
  return true;
}

// What a pass means, and what it does not.
const BURST_PROVES = 'A signed-in session on the published messenger page typed, scrolled and sent in the fixture '
  + 'conversation and the server never refused a save or a re-read for being too frequent. The server counts '
  + 'requests separately on each server instance, so this shows a person was not refused; it does not prove the '
  + 'allowance arithmetic. That proof is offline: __tests__/messenger-autosave-is-never-throttled.law.test.mjs.';

export async function runComposerBurst({ session, fixture, report, deps = {} }) {
  const sleepFor = deps.sleep || sleep;
  const now = deps.now || Date.now;
  const typingMs = deps.typingMs ?? BURST_TYPING_MS;
  const pacing = composerPacing(deps.budget);
  const responses = [];   // one per continuity answer: { action, field, status } and nothing else
  const sends = [];       // one per send answer: { status, confirmed }
  const refused = { total: 0, underTest: 0, requests: [] };
  const signals = { text: false, retry: false, observations: 0 };
  const burst = { status: 'running', typingMs, typingCycles: 0, paneScrollable: false, pageErrors: 0 };
  report.burst = burst;
  let pending = 0, openedRead = false, phase = 'browser-start', browser, context, verdict = null;

  const summarize = () => {
    const count = test => responses.filter(test).length;
    Object.assign(burst, {
      draftSaves: count(r => r.action === 'write' && r.field === 'draft' && r.status === 200),
      positionSaves: count(r => r.action === 'write' && r.field === 'position' && r.status === 200),
      reads: count(r => r.action === 'read' && r.status === 200),
      continuityAnswers: responses.length,
      continuity429: count(r => r.status === 429),
      continuityOtherFailures: count(r => r.status !== 200 && r.status !== 429),
      sendsAnswered: sends.length,
      sendsConfirmed: sends.filter(s => s.confirmed).length,
      sendStatuses: sends.map(s => s.status),
      tooManyRequestsTextSeen: signals.text,
      retryContinuitySeen: signals.retry,
      observations: signals.observations,
      refusedByProbe: refused,
      responses: [...responses],
    });
  };
  const until = async (done, limit) => {
    const started = now();
    while (!done()) {
      if (now() - started >= limit) return false;
      await sleepFor(200);
    }
    return true;
  };
  const noteRefusal = (method, target, underTest) => {
    refused.total++;
    if (underTest) refused.underTest++;
    let entry = `${method} ${target ? (target.origin === APP_ORIGIN ? target.pathname.replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi, ':id').slice(0, 80) : target.host) : 'unreadable'}`;
    if (/password|bearer|eyJ|token/i.test(entry)) entry = `${method} (masked)`;
    if (!refused.requests.includes(entry) && refused.requests.length < 25) refused.requests.push(entry);
  };

  try {
    const chromium = deps.chromium || (await import('playwright')).chromium;
    browser = await chromium.launch({ headless: true });
    context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    // No stored auth files, HARs, traces, screenshots or page text.
    await context.addInitScript(({ currentSession }) => {
      localStorage.setItem('smarter-poker-auth', JSON.stringify(currentSession));
      localStorage.setItem(`sp_firstrun_notif_v2_${currentSession.user.id}`, String(Date.now()));
      sessionStorage.setItem('social-intro-seen', 'true');
    }, { currentSession: session });
    await context.addInitScript(watchBurstSignals);
    // The burst is about saves over HTTP, not live delivery or presence.
    await context.routeWebSocket('**/*', socket => socket.close());
    await context.route('**/*', async route => {
      const request = route.request();
      const method = request.method();
      const address = request.url();
      let target = null;
      try { target = new URL(address); } catch { /* refused below */ }
      let body = null;
      if (!READ_METHODS.has(method) && method !== 'OPTIONS') { try { body = request.postDataJSON(); } catch { body = null; } }
      const path = target?.origin === APP_ORIGIN ? target.pathname : '';
      const underTest = path === '/api/messenger/continuity' || path === '/api/messenger/send-message';
      if (!allowedBurstBrowserRequest(method, address, body, fixture)) {
        noteRefusal(method, target, underTest);
        if (target?.origin === APP_ORIGIN) return route.fulfill({ ...BURST_REFUSAL });
        return route.abort('blockedbyclient');
      }
      if (READ_METHODS.has(method) || method === 'OPTIONS') return route.continue();
      pending++;
      try {
        const postData = burstForwardedBody(address, body);
        const response = await route.fetch({ maxRedirects: 0, ...(postData === undefined ? {} : { postData }) });
        const status = response.status();
        if (path === '/api/messenger/continuity') {
          responses.push({ action: body.action, field: body.action === 'write' ? body.field : null, status });
          if (body.action === 'read' && body.conversationId === fixture.a) openedRead = true;
        } else if (path === '/api/messenger/send-message') {
          const data = await response.json().catch(() => null);
          sends.push({ status, confirmed: status === 200 && data?.success === true });
        }
        return await route.fulfill({ response });
      } catch {
        // The request never got an answer (network, or the page went away).
        if (path === '/api/messenger/continuity') responses.push({ action: body.action, field: body.action === 'write' ? body.field : null, status: 0 });
        else if (path === '/api/messenger/send-message') sends.push({ status: 0, confirmed: false });
        return route.abort().catch(() => {});
      } finally { pending--; }
    });

    const page = await context.newPage();
    page.on('pageerror', () => { burst.pageErrors++; });
    page.setDefaultTimeout(30000);
    const observe = async () => {
      const seen = await page.evaluate(readBurstSignals).catch(() => null);
      if (!seen) return;
      signals.observations++;
      if (seen.text) signals.text = true;
      if (seen.retry) signals.retry = true;
    };
    const pane = page.locator('[data-messenger-message-scroll]');
    const scrollTo = async fraction => {
      const range = await pane.evaluate((element, part) => {
        const most = element.scrollHeight - element.clientHeight;
        element.scrollTop = Math.max(0, Math.round(most * part));
        return most;
      }, fraction).catch(() => 0);
      if (range > 0) burst.paneScrollable = true;
    };

    phase = 'open-conversation';
    await page.goto(`${APP_ORIGIN}/hub/messenger?conversation=${fixture.a}`, { waitUntil: 'domcontentloaded' });
    const box = page.getByRole('textbox', { name: 'Message', exact: true });
    await box.waitFor({ state: 'visible' });
    // The page reads this conversation's saved state when it opens; typing
    // before that lands would race the very thing being measured.
    assert.ok(await until(() => openedRead, 30000), 'the page never read the fixture conversation');
    await observe();

    // Type in short bursts for about twenty seconds. The labelled title goes
    // in first, in one step, so no save can ever carry unlabelled text.
    phase = 'typing';
    const runId = randomUUID();
    await box.fill(`${FIXTURE_TITLE}: Burst ${runId} `);
    const words = ['quick', 'draft', 'typed', 'in', 'short', 'bursts'];
    const typingStarted = now();
    while (now() - typingStarted < typingMs) {
      const cycle = burst.typingCycles++;
      await box.pressSequentially(words[cycle % words.length], { delay: 35 });
      await sleepFor(pacing.shortPause);            // shorter than the save delay
      await box.pressSequentially(' ', { delay: 35 });
      if (cycle % 4 === 3) await scrollTo([0.5, 1, 0.25, 1][(cycle >> 2) % 4]);
      await observe();
      await sleepFor(pacing.longPause);             // longer than the save delay
      await observe();
    }

    // Five labelled messages a few seconds apart, some sent before the typing
    // pause has elapsed and some after. Each is tall so the pane can scroll.
    phase = 'sending';
    const sendControl = page.getByTitle('Send Message');
    for (let index = 1; index <= BURST_SENDS; index++) {
      const answered = sends.length;
      const lines = Array.from({ length: 11 }, (_, line) => `Line ${line + 1}`).join('\n');
      await box.fill(`${FIXTURE_TITLE}: Burst ${runId} Message ${index}\n${lines}`);
      await sleepFor(index % 2 ? pacing.shortPause : pacing.longPause);
      await sendControl.click();
      await until(() => sends.length > answered, 20000);
      await observe();
      await sleepFor(BURST_SEND_GAP_MS);
    }

    phase = 'scrolling';
    for (const fraction of [0.5, 0.1, 0.7, 1]) {
      await scrollTo(fraction);
      await sleepFor(pacing.scrollPause);
      await observe();
    }

    // Leave with a reading-position change still pending, so the save that
    // happens on the way out is exercised too.
    phase = 'leaving';
    await scrollTo(0.4);
    await page.evaluate(hideBurstTab).catch(() => null);
    await sleepFor(pacing.settle); // the page's own draft clear after the last send lands here
    await until(() => pending === 0, 15000);
    await observe();

    phase = 'verdict';
    summarize();
    if (burst.continuity429 > 0) verdict = `The server answered ${burst.continuity429} of ${responses.length} continuity requests with 429`;
    else if (sends.some(s => s.status === 429)) verdict = 'A send was answered with 429';
    else if (signals.text) verdict = 'The page showed Too Many Requests text';
    else if (refused.underTest > 0) verdict = `Inconclusive: the probe itself refused ${refused.underTest} continuity or send requests the page made, so this run says nothing about throttling`;
    else if (signals.retry) verdict = 'A Retry Continuity control appeared above the composer';
    else if (burst.sendsConfirmed < BURST_SENDS) verdict = `Only ${burst.sendsConfirmed} of ${BURST_SENDS} messages were confirmed sent`;
    else if (signals.observations === 0 || burst.draftSaves === 0) verdict = 'Inconclusive: the page was not observed saving a typed draft';
  } catch (error) {
    // Never the browser's own message: it can quote the page.
    summarize();
    const earlier = burst.continuity429 > 0 ? `; before that the server answered ${burst.continuity429} continuity requests with 429`
      : signals.text ? '; before that the page showed Too Many Requests text' : '';
    verdict = `Composer burst could not complete during ${phase} (${error?.code === 'ERR_ASSERTION' ? error.message : error?.name || 'Error'})${earlier}`;
  } finally {
    try { await context?.unrouteAll({ behavior: 'wait' }); } catch { /* closing anyway */ }
    try { await context?.close(); } catch { /* closing anyway */ }
    try { await browser?.close(); } catch { /* closing anyway */ }
  }
  if (verdict) { burst.status = 'failed'; throw new Error(verdict); }
  burst.status = 'passed';
  burst.proves = BURST_PROVES; // stated only for a run that passed
  if (burst.positionSaves === 0) burst.note = 'No reading-position save was observed; the pane did not scroll far enough to change the saved position.';
  report.checks.push(`Composer burst on the published page: ${burst.draftSaves} draft saves, ${burst.positionSaves} reading-position saves, `
    + `${burst.reads} re-reads and ${burst.sendsConfirmed} sends, none refused as too frequent and no Too Many Requests text shown`);
  return burst;
}

export async function runDraftAutosave() {
  const evidenceDir = process.env.MESSENGER_EVIDENCE_DIR || 'test-results/messenger-draft-autosave-live';
  await mkdir(evidenceDir, { recursive: true });
  const report = {
    observedAt: new Date().toISOString(), status: 'running', checks: [], cleanup: 'not-needed',
    limitation: 'Steps 1 to 9 use the authenticated deployed API with the real continuity controller, not a browser. '
      + 'The composer burst is the only browser step: it checks that typing, scrolling and sending on the real page '
      + 'are never refused as too frequent, and nothing else about rendering. Cross-tab storage events are not asserted. '
      + 'The fixture carries one message each because a conversation with no messages is not listed by '
      + 'fn_get_user_conversations, so a whole-workspace read does not carry its state; such a draft is '
      + 'recovered only by opening that conversation by id.',
  };
  let fixture, session, post, sentMessageId = null;
  try {
    fixture = draftConfiguration(process.env);
    report.expectedSha = process.env.MESSENGER_EXPECTED_SHA;
    report.fixture = { a: fixture.a, b: fixture.b };

    const health = async () => {
      const response = await fetch(`${APP_ORIGIN}/api/health`, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(20000) });
      const data = await response.json();
      assert.ok(response.ok && data.status === 'ok', 'Production health is not healthy');
      assert.equal(data.commitSha, report.expectedSha, 'Published revision differs from expected protected SHA');
      report.deploymentId = data.deploymentId;
      return data;
    };
    await health();

    const { createClient } = await import('@supabase/supabase-js');
    const auth = createClient(AUTH_ORIGIN, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    const signedIn = await auth.auth.signInWithPassword({ email: process.env.TEST_USER_EMAIL, password: process.env.TEST_USER_PASSWORD });
    session = signedIn.data?.session;
    assert.ok(!signedIn.error && session?.access_token, 'Configured test identity could not authenticate; no fallback used');
    const verified = await auth.auth.getUser(session.access_token);
    assert.ok(!verified.error && verified.data?.user?.id === session.user.id, 'Test identity verification failed');
    report.accountFingerprint = createHash('sha256').update(session.user.id).digest('hex').slice(0, 16);
    assert.equal(report.accountFingerprint, OFFICIAL_FINGERPRINT, 'Only the established official test identity may run this probe');
    const actorId = session.user.id;

    post = async (route, body, expectedStatus = 200) => {
      assert.equal(allowedDraftRequest('POST', APP_ORIGIN + route, body, fixture), true, 'Request is outside exact draft fixture scope');
      const response = await fetch(APP_ORIGIN + route, {
        method: 'POST', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(20000),
        headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (expectedStatus !== null) assert.equal(response.status, expectedStatus, `Fixture API returned ${response.status}, expected ${expectedStatus}`);
      return { ok: response.ok, status: response.status, body: data };
    };

    // A browser-shaped storage, and a controller built exactly as the surfaces
    // build it. A fresh controller with EMPTY storage is what a reload is.
    const makeStorage = () => {
      const data = new Map();
      return { get length() { return data.size; }, key: i => [...data.keys()][i],
        getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: k => data.delete(k), data };
    };
    const makeController = storage => createContinuityController({
      actorId, workspace: { workspace: 'social', folder: 'messages' }, storage,
      request: body => post('/api/messenger/continuity', body, null).then(r => ({ ok: r.ok, status: r.status, body: r.body })),
    });

    // The surface debounce, reproduced exactly: edit now, write after 600ms.
    const typeInto = (controller, conversationId, text) => {
      controller.edit(conversationId, 'draft', { text, replyToId: null });
      return new Promise(resolve => setTimeout(() => resolve(controller.write(conversationId, 'draft')), SURFACE_DEBOUNCE_MS));
    };
    const draftOf = (controller, id) => controller.state(id).draft.text;
    // A read that fails is recorded on the controller rather than thrown, so
    // every read is asserted to have actually happened. Without this a refused
    // request reads as an empty draft and a lost draft reads as a pass.
    const readOk = async (controller, conversationId = null) => {
      await controller.read(conversationId);
      const failures = [...controller.errors.values()].filter(e => e.read);
      assert.deepEqual(failures.map(e => e.message), [],
        `A continuity read failed instead of returning state${conversationId ? ` for ${conversationId}` : ''}`);
    };

    const textA = `${FIXTURE_TITLE}: Draft A ${randomUUID()}`;
    const textB = `${FIXTURE_TITLE}: Draft B ${randomUUID()}`;

    // ── 1. A fresh fixture holds no draft ───────────────────────────────
    const typist = makeController(makeStorage());
    await readOk(typist, fixture.a);
    await readOk(typist, fixture.b);
    assert.equal(draftOf(typist, fixture.a), '', 'Fixture A already contains a draft');
    assert.equal(draftOf(typist, fixture.b), '', 'Fixture B already contains a draft');
    assert.equal(typist.state(fixture.a).draft.revision, 0, 'Fixture A is not fresh; inspect the owning outcome before reuse');
    assert.equal(typist.state(fixture.b).draft.revision, 0, 'Fixture B is not fresh; inspect the owning outcome before reuse');
    report.checks.push('Both fixture conversations started with no stored draft, from reads that succeeded');

    // ── 2. Typing saves after the debounce, with no prompt to press ─────
    typist.edit(fixture.a, 'draft', { text: `${FIXTURE_TITLE}: partial`, replyToId: null });
    typist.edit(fixture.a, 'draft', { text: textA, replyToId: null });
    assert.equal(typist.state(fixture.a).draft.dirty, true, 'An unsaved draft should be marked dirty while typing');
    await sleep(SURFACE_DEBOUNCE_MS);
    await typist.write(fixture.a, 'draft');
    assert.equal(typist.state(fixture.a).draft.dirty, false, 'Draft remained unsaved after the debounce elapsed');
    assert.ok(typist.state(fixture.a).draft.revision > 0, 'Draft save did not advance the stored revision');
    report.checks.push('Typing saved the draft after the surface debounce with no user action');

    // ── 3. Switching conversations preserves BOTH drafts ────────────────
    await typeInto(typist, fixture.b, textB);
    assert.equal(draftOf(typist, fixture.a), textA, 'Switching conversations disturbed the first draft');
    assert.equal(draftOf(typist, fixture.b), textB, 'Second conversation did not keep its own draft');
    report.checks.push('Two conversations each kept their own draft');

    // ── 4. A reload recovers both from the account, not from the device ─
    // Two reloads, because the surfaces perform two different reads: the whole
    // workspace when the app loads, and one conversation when it is opened.
    const reloaded = makeController(makeStorage());
    await readOk(reloaded);
    assert.equal(draftOf(reloaded, fixture.a), textA, 'Draft A did not survive a reload with empty device storage');
    assert.equal(draftOf(reloaded, fixture.b), textB, 'Draft B did not survive a reload with empty device storage');
    assert.equal(reloaded.state(fixture.a).draft.dirty, false, 'A recovered draft must not be marked unsaved');

    const opened = makeController(makeStorage());
    await readOk(opened, fixture.a);
    assert.equal(draftOf(opened, fixture.a), textA, 'Opening the conversation did not recover its draft');
    report.checks.push('A fresh client with empty device storage recovered both drafts from the account, '
      + 'through a whole-workspace read and through opening one conversation');

    // ── 5. The draft belongs to this account and this conversation ──────
    const direct = await post('/api/messenger/continuity', { action: 'read', conversationId: fixture.a, workspace: { workspace: 'social', folder: 'messages' } });
    const state = direct.body.state || direct.body.states?.[fixture.a];
    assert.equal(state.draft.text, textA, 'Direct API read returned a different draft');
    assert.notEqual(textA, textB, 'Fixture texts must differ for the scoping check to mean anything');
    const anonymous = await fetch(`${APP_ORIGIN}/api/messenger/continuity`, {
      method: 'POST', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(20000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'read', conversationId: fixture.a }),
    });
    assert.equal(anonymous.status, 401, 'An unauthenticated reader must not reach a stored draft');
    report.checks.push('The stored draft is scoped to its conversation and refused to an unauthenticated reader');

    // ── 6. A stale write is a conflict that keeps the typed text ────────
    const conflicted = makeController(makeStorage());
    await readOk(conflicted, fixture.a);
    conflicted.state(fixture.a).draft.revision = 0; // a device that missed the newer revision
    const localText = `${FIXTURE_TITLE}: Conflicting local ${randomUUID()}`;
    conflicted.edit(fixture.a, 'draft', { text: localText, replyToId: null });
    await conflicted.write(fixture.a, 'draft');
    const conflictState = conflicted.state(fixture.a).draft;
    assert.equal(conflictState.conflict, true, 'A stale draft write must be reported as a conflict');
    assert.equal(conflictState.text, localText, 'A conflict must keep the text the person typed');
    assert.equal(conflictState.remote?.text, textA, 'A conflict must carry the other device’s draft to choose from');
    assert.equal(draftOf(conflicted, fixture.a), localText, 'The typed text must remain visible during a conflict');
    report.checks.push('A cross-device conflict kept the typed text and offered the stored one');

    // ── 7. A failed save keeps the text and reports it ──────────────────
    const offline = createContinuityController({
      actorId, workspace: { workspace: 'social', folder: 'messages' }, storage: makeStorage(),
      request: async () => { throw new Error('Network Unavailable'); },
    });
    const unsent = `${FIXTURE_TITLE}: Unsaved ${randomUUID()}`;
    offline.edit(fixture.a, 'draft', { text: unsent, replyToId: null });
    await offline.write(fixture.a, 'draft');
    assert.equal(draftOf(offline, fixture.a), unsent, 'A failed save must not discard the typed text');
    assert.equal(offline.state(fixture.a).draft.dirty, true, 'A failed save must leave the draft marked unsaved');
    const failure = offline.errors.get(`${fixture.a}:draft`);
    assert.ok(failure?.message, 'A failed save must surface a message the surface can show');
    assert.equal(failure.field, 'draft', 'The reported failure must name the draft field');
    report.checks.push(`A failed save kept the text and reported "${failure.message}"`);

    // ── 8. Sending clears the draft, and no pending save restores it ────
    const sender = makeController(makeStorage());
    await readOk(sender, fixture.a);
    assert.equal(draftOf(sender, fixture.a), textA, 'The draft to be sent was not loaded');
    const outgoing = `${FIXTURE_TITLE}: Sent ${randomUUID()}`;
    sender.edit(fixture.a, 'draft', { text: outgoing, replyToId: null });
    const captured = { ...sender.state(fixture.a).draft };
    // The send happens while the typing debounce is still pending, which is
    // the case a stale timer could resurrect the text in.
    const sent = await post('/api/messenger/send-message', { conversationId: fixture.a, content: outgoing });
    assert.equal(sent.body.success, true, 'Fixture send failed');
    sentMessageId = sent.body.msgId || null;
    assert.equal(sender.clearDraftIfUnchanged(fixture.a, captured), true, 'Send did not clear an unchanged draft');
    await sleep(SURFACE_DEBOUNCE_MS + 3200); // outlast every debounce in play
    await sender.write(fixture.a, 'draft');
    assert.equal(draftOf(sender, fixture.a), '', 'A pending save restored the sent draft');
    const afterSend = makeController(makeStorage());
    await readOk(afterSend, fixture.a);
    assert.equal(draftOf(afterSend, fixture.a), '', 'The account still holds the draft that was already sent');
    report.checks.push('Sending cleared the draft and no pending save restored it');

    // ── 8b. The real page, typed into quickly, is never told to slow down ─
    await runComposerBurst({ session, fixture, report });

    // ── 9. Clearing B leaves the fixture as it was found ────────────────
    await typeInto(reloaded, fixture.b, '');
    const finalRead = makeController(makeStorage());
    await readOk(finalRead);
    assert.equal(draftOf(finalRead, fixture.a), '', 'Fixture A was not left empty');
    assert.equal(draftOf(finalRead, fixture.b), '', 'Fixture B was not left empty');
    report.cleanup = 'fixture drafts cleared; the fixture messages this run sent are retained for the owning cleanup';
    report.sentMessageId = sentMessageId;

    await health();
    report.status = 'passed';
  } catch (error) {
    report.status = 'failed';
    report.error = error?.message || String(error);
  }
  await writeFile(`${evidenceDir}/result.json`, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = await runDraftAutosave();
  process.exit(report.status === 'passed' ? 0 : 1);
}
