// LAW (2026-12-20, TRAINING-REQUEST-CAPS-1): normal use of Training and the
// Personal Assistant can never be answered with "Too many requests".
//
// What happened. Four pages were BUILT to call a route more often than the
// route was set to accept:
//   1. Leak Finder asked for audit progress every 2 seconds (30 a minute) on a
//      route that accepted 30 requests a minute in total, then treated three
//      refusals as a broken audit and stopped showing progress.
//   2. The Arena sends one request per decision. Speed Grind and Multi-Table
//      send far more than the generic 30-a-minute write cap, a refused answer
//      was re-sent 250 ms and 500 ms later (inside the refused minute), and
//      every saved answer re-sent the whole queue of unsent answers.
//   3. The batch answer helper had the same in-window retry.
//   4. Flashcards saved the complete review state once per graded card on a
//      30-a-minute route and ignored the refusals, so the server copy fell
//      behind without anyone being told.
// Each cause is pinned below. Where a cap exists it is computed from the
// page's own pacing constants, and the cap is still a cap.
import test from 'node:test';
import { TOOL_RECORDS_SAVE } from '../src/lib/requestPace/pacedRouteBudget.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import { applyRateLimit, LIMITS } from '../src/lib/apiRateLimit.js';
import { createThrottleGate, retryAfterMs } from '../src/lib/retryAfter.mjs';
import {
    LEAK_AUDIT_DIRECT_READ_ALLOWANCE, LEAK_AUDIT_LIMITS, LEAK_AUDIT_MAX_CONSECUTIVE_FAILURES,
    LEAK_AUDIT_OPEN_VIEWS, LEAK_AUDIT_POLL_CEILING, LEAK_AUDIT_POLL_INTERVAL_MS,
    LEAK_AUDIT_START_ALLOWANCE, LEAK_AUDIT_WINDOW_MS, createLeakAuditPollState,
} from '../src/lib/personal-assistant/leakAuditBudget.mjs';
import {
    ANSWERS_PER_PERSON_CEILING, ANSWERS_PER_TABLE_CEILING, ANSWER_RECORDING_LIMIT, ANSWER_WINDOW_MS,
    FASTEST_DECISION_MS, LIVE_ANSWER_CEILING, MAX_SIMULTANEOUS_TABLES, MAX_THROTTLE_WAITS_PER_ANSWER,
    NEXT_STREET_LIMIT, OUTBOX_FLUSH_CEILING, OUTBOX_MAX_FAILURES_PER_RUN, OUTBOX_RETRY_BACKOFF_MS,
    RECORD_OUTBOX_MAX_ENTRIES, SERVER_ERROR_RETRY_DELAYS_MS, SPEED_GRIND_ADVANCE_DELAY_MS,
} from '../src/lib/training/answerRecordingBudget.mjs';
import {
    RECORD_QUESTION_URL, createOutboxFlushPacer, flushAnswerOutbox, sendAnswerRecording,
} from '../src/lib/training/answerRecordingTransport.mjs';
import { enqueueOutboxAnswer, loadTrainingOutbox } from '../src/lib/training/gtoTrainerOutbox.mjs';
import {
    FLASHCARD_LEAVE_SAVE_ALLOWANCE, FLASHCARD_SAVE_CEILING, FLASHCARD_SAVE_MAX_WAIT_MS,
    FLASHCARD_SAVE_MIN_INTERVAL_MS, FLASHCARD_SAVE_PAUSE_MS, FLASHCARD_SAVE_WINDOW_MS,
    FLASHCARD_TIMED_SAVE_CEILING, classifySnapshotSaveResponse, createSnapshotSaveCoalescer,
} from '../src/lib/training/snapshotSaveCoalescer.mjs';
// 2026-12-21: ceilings use the shared closed-window count (window / gap + 1), not Math.ceil.
import { mostCallsInWindow } from '../src/lib/requestPace/windowCeiling.mjs';

const read = path => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
let sessions = 0;
// A fresh signed-in caller: its own session token and its own network address.
const caller = url => {
    const n = ++sessions;
    return { url, headers: { authorization: `Bearer ${'h'.repeat(40)}.caps-session-${String(n).padStart(19, '0')}`, 'x-real-ip': `203.0.113.${n}` } };
};
const response = () => ({ statusCode: 200, headers: {}, headersSent: false, setHeader(k, v) { this.headers[k] = v; }, status(v) { this.statusCode = v; return this; }, json(v) { this.body = v; this.headersSent = true; return this; } });

// Load a real API route with its imports replaced by fakes. Anything a route
// imports that the test did not name becomes a do-nothing function: these
// tests only drive the route as far as its request cap and sign-in check.
function loadRoute(path, named) {
    const inert = () => undefined;
    const mocks = new Proxy(named, { get: (target, key) => (key in target ? target[key] : key === '__esModule' ? true : inert) });
    const code = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const mod = { exports: {} };
    new Function('require', 'module', 'exports', 'process', 'console', code)(() => mocks, mod, mod.exports, { env: { SUPABASE_SERVICE_ROLE_KEY: 'local-fixture', NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid' } }, { warn() {}, error() {}, log() {} });
    return mod.exports;
}

// A fake HTTP response as fetch would return it.
const httpResponse = (status, body = {}, headers = {}) => ({
    status, ok: status >= 200 && status < 300,
    headers: { get: name => headers[name] ?? headers[String(name).toLowerCase()] ?? null },
    clone() { return this; },
    async json() { return body; },
});
const refusal = seconds => httpResponse(429, { error: 'Too many requests', retryAfter: seconds }, { 'Retry-After': String(seconds) });

// A clock the test moves by hand; sleeping moves it.
function fakeClock(start = 1_000_000) {
    const clock = { t: start, sleeps: [] };
    clock.now = () => clock.t;
    clock.sleep = async ms => { clock.sleeps.push(ms); clock.t += ms; };
    return clock;
}

// ════════════════════════════════════════════════════════════════════════════
// Shared: how long a refused caller waits
// ════════════════════════════════════════════════════════════════════════════
test('a refusal is waited out for exactly what the server said, from the header or the body', () => {
    assert.equal(retryAfterMs(refusal(37)), 37_000);
    assert.equal(retryAfterMs(httpResponse(429, {}, {}), { retryAfter: 12 }), 12_000);
    assert.equal(retryAfterMs(httpResponse(429), null, { fallbackMs: 5_000 }), 5_000, 'no figure from the server: fall back, never zero');
    assert.equal(retryAfterMs(refusal(0)), 1_000, 'never send again in under a second');
    assert.equal(retryAfterMs(refusal(9_999), null, { maxMs: 61_000 }), 61_000, 'never wait longer than one window');
});

// ════════════════════════════════════════════════════════════════════════════
// 1. Leak Finder audit progress
// ════════════════════════════════════════════════════════════════════════════
test('the audit caps are computed from the poll interval, and progress asks no longer share the start allowance', () => {
    assert.equal(LEAK_AUDIT_POLL_CEILING, mostCallsInWindow(LEAK_AUDIT_POLL_INTERVAL_MS, LEAK_AUDIT_WINDOW_MS) * LEAK_AUDIT_OPEN_VIEWS);
    assert.equal(LEAK_AUDIT_LIMITS.read.max, LEAK_AUDIT_POLL_CEILING + LEAK_AUDIT_DIRECT_READ_ALLOWANCE);
    assert.equal(LEAK_AUDIT_LIMITS.write.max, LEAK_AUDIT_START_ALLOWANCE);
    assert.equal(LEAK_AUDIT_LIMITS.read.windowMs, LEAK_AUDIT_WINDOW_MS);
    // Two caps on one address are two counters only while the caps differ.
    assert.notEqual(LEAK_AUDIT_LIMITS.read.max, LEAK_AUDIT_LIMITS.write.max, 'equal caps would merge the read and start counters again');
});

function auditRoute() {
    const exportsOf = loadRoute('pages/api/assistant/leaks/audit-jobs.js', {
        applyRateLimit, LEAK_AUDIT_LIMITS, LIMITS,
        createClient: () => ({}),
        getServerUserWithFallback: async () => ({ user: { id: '00000000-0000-4000-8000-000000000002' } }),
        checkSandboxAccess: async () => ({ allowed: true, accessLevel: 'full' }),
        isFeatureAccessible: () => true,
        kickAuditWorker: async () => ({ ok: true }),
        publicAuditJob: job => job,
    });
    const job = { id: 'job-1', status: 'running', progress: {}, lease_expires_at: new Date(Date.now() + 60_000).toISOString() };
    const chain = { select: () => chain, eq: () => chain, order: () => chain, limit: () => chain, maybeSingle: async () => ({ data: job, error: null }) };
    exportsOf._setSupabaseForTesting({ from: () => chain, rpc: async () => ({ data: job, error: null }) });
    return exportsOf.default;
}

test('the real audit route accepts a full minute of progress asks from every open view AND a full allowance of starts', async () => {
    const handler = auditRoute();
    const req = caller('/api/assistant/leaks/audit-jobs');
    const send = async method => { const res = response(); await handler({ ...req, method, body: {} }, res); return res; };
    const refused = [];
    // Interleaved the way the page sends them: a start, then the progress asks.
    const pollsPerStart = Math.ceil(LEAK_AUDIT_POLL_CEILING / LEAK_AUDIT_START_ALLOWANCE);
    let polls = 0;
    for (let i = 0; i < LEAK_AUDIT_START_ALLOWANCE; i++) {
        const started = await send('POST');
        if (started.statusCode !== 202) refused.push(`start ${i + 1}: ${started.statusCode} ${started.body?.error}`);
        for (let j = 0; j < pollsPerStart && polls < LEAK_AUDIT_POLL_CEILING; j++, polls++) {
            const res = await send('GET');
            if (res.statusCode !== 200) refused.push(`progress ask ${polls + 1}: ${res.statusCode} ${res.body?.error}`);
        }
    }
    for (let i = 0; i < LEAK_AUDIT_DIRECT_READ_ALLOWANCE; i++) { const res = await send('GET'); if (res.statusCode !== 200) refused.push(`restore ${i + 1}: ${res.statusCode}`); }
    assert.equal(polls, LEAK_AUDIT_POLL_CEILING);
    assert.deepEqual(refused, []);
    // Each cap is still a cap.
    const overRead = await send('GET');
    assert.equal(overRead.statusCode, 429);
    assert.equal(overRead.body.error, 'Too many requests');
    assert.ok(Number(overRead.headers['Retry-After']) >= 1, 'the refusal says how long to wait');
    assert.equal((await send('POST')).statusCode, 429);
});

test('the audit route does not fall back to one shared counter', () => {
    const route = read('pages/api/assistant/leaks/audit-jobs.js');
    assert.match(route, /applyRateLimit\(req, res, req\.method === 'GET' \? LEAK_AUDIT_LIMITS\.read : LEAK_AUDIT_LIMITS\.write\)/);
    assert.doesNotMatch(route, /max:\s*\d+/, 'no literal cap in the route');
});

test('a refused progress ask pauses the watcher for Retry-After and is never counted as a failure', () => {
    const clock = fakeClock();
    const state = createLeakAuditPollState({ now: clock.now });
    const refused = Object.assign(new Error('Too many requests'), { status: 429, retryAfterMs: 41_000 });
    // The old watcher stopped on the third refusal in a row.
    for (let i = 0; i < 10; i++) assert.deepEqual(state.onError(refused), { stop: false, throttled: true }, `refusal ${i + 1}`);
    assert.equal(state.maySend(), false, 'no ask while the server has ordered a wait');
    clock.t += 40_999;
    assert.equal(state.maySend(), false);
    clock.t += 1;
    assert.equal(state.maySend(), true, 'asking resumes when the wait is over');
    // Real failures still stop it, and a refusal in between does not reset or add to the count.
    const broken = Object.assign(new Error('Audit progress is temporarily unavailable.'), { status: 503 });
    assert.equal(state.onError(broken).stop, false);
    assert.equal(state.onError(refused).stop, false);
    assert.equal(state.onError(broken).stop, false);
    assert.equal(state.onError(broken).stop, true, `stops after ${LEAK_AUDIT_MAX_CONSECUTIVE_FAILURES} real failures in a row`);
    const fresh = createLeakAuditPollState({ now: clock.now });
    assert.equal(fresh.onError(Object.assign(new Error('Authentication required'), { status: 401 })).stop, true, 'a signed-out watcher stops at once');
    fresh.resetFailures();
    fresh.onError(broken); fresh.onSuccess(); fresh.onError(broken); fresh.onError(broken);
    assert.equal(fresh.onError(broken).stop, true, 'a success resets the count');
});

test('the Leak Finder hook polls on the shared interval and hands refusals to the pause logic', () => {
    const hook = read('src/hooks/useAssistant.js');
    assert.match(hook, /setInterval\(poll, LEAK_AUDIT_POLL_INTERVAL_MS\)/);
    assert.doesNotMatch(hook, /setInterval\(poll,\s*\d/, 'no literal poll interval');
    assert.match(hook, /if \(response\.status === 429\) err\.retryAfterMs = retryAfterMs\(response, payload\);/);
    assert.match(hook, /if \(!pollState\.maySend\(\)\) return;/);
    assert.match(hook, /const \{ stop, throttled \} = pollState\.onError\(err\);/);
    assert.doesNotMatch(hook, /consecutiveErrors/, 'the watcher must not keep its own failure count that includes refusals');
});

// ════════════════════════════════════════════════════════════════════════════
// 2 + 3. Recording Training answers
// ════════════════════════════════════════════════════════════════════════════
test('the answer caps are computed from the Arena\'s pace and table count', () => {
    assert.equal(ANSWERS_PER_TABLE_CEILING, mostCallsInWindow(SPEED_GRIND_ADVANCE_DELAY_MS + FASTEST_DECISION_MS, ANSWER_WINDOW_MS));
    assert.equal(ANSWERS_PER_PERSON_CEILING, mostCallsInWindow(FASTEST_DECISION_MS, ANSWER_WINDOW_MS));
    assert.equal(LIVE_ANSWER_CEILING, Math.min(ANSWERS_PER_TABLE_CEILING * MAX_SIMULTANEOUS_TABLES, ANSWERS_PER_PERSON_CEILING));
    assert.equal(OUTBOX_FLUSH_CEILING, RECORD_OUTBOX_MAX_ENTRIES + mostCallsInWindow(OUTBOX_RETRY_BACKOFF_MS, ANSWER_WINDOW_MS) * OUTBOX_MAX_FAILURES_PER_RUN);
    assert.equal(ANSWER_RECORDING_LIMIT.max, LIVE_ANSWER_CEILING + OUTBOX_FLUSH_CEILING);
    assert.equal(NEXT_STREET_LIMIT.max, LIVE_ANSWER_CEILING);
    assert.equal(ANSWER_RECORDING_LIMIT.windowMs, ANSWER_WINDOW_MS);
    // One Speed Grind table alone is built to pass the generic write cap.
    assert.ok(ANSWERS_PER_TABLE_CEILING > LIMITS.write.max, 'the generic write cap is below what one Speed Grind table sends by design');
    assert.ok(LIVE_ANSWER_CEILING >= ANSWERS_PER_TABLE_CEILING, 'the cap covers at least one table at full pace');
});

test('the pages use the constants the caps were computed from', () => {
    const table = read('src/components/training/games/UniversalDynamicTable.jsx');
    assert.match(table, /setTimeout\(\(\) => \{ onNextHand\(\); \}, SPEED_GRIND_ADVANCE_DELAY_MS\)/);
    assert.doesNotMatch(table, /setTimeout\(\(\) => \{ onNextHand\(\); \}, \d/, 'no literal Speed Grind delay');
    const multi = read('pages/hub/training/multi-table.js');
    assert.match(multi, /requested >= 2 && requested <= MAX_SIMULTANEOUS_TABLES\)/);
    assert.match(multi, /const TABLE_COUNT_OPTIONS = Array\.from\(\{ length: MAX_SIMULTANEOUS_TABLES - 1 \}/);
    assert.match(multi, /\{TABLE_COUNT_OPTIONS\.map\(\(n\) => \(/);
    assert.doesNotMatch(multi, /\[2, 3, 4\]\.map/, 'no literal table-count list');
    const hook = read('src/hooks/useGTOTrainer.js');
    assert.match(hook, /enqueueOutboxAnswer\(ownerId, submissionPayload, RECORD_OUTBOX_MAX_ENTRIES\)/);
    assert.doesNotMatch(hook, /const RECORD_OUTBOX_MAX_ENTRIES\s*=/, 'the queue size has one definition, in the budget module');
});

function answerRoute(path, limitName, limit) {
    const exportsOf = loadRoute(path, {
        applyRateLimit, LIMITS, [limitName]: limit,
        createClient: () => ({}),
        // No verified user: the route answers 401 straight after its cap check,
        // which is all this test needs to see whether the cap let it through.
        getServerUserWithFallback: async () => ({ user: null, error: new Error('fixture: not signed in'), status: 401 }),
        withTiming: () => undefined,
    });
    return exportsOf.default;
}

for (const [name, path, limitName, limit] of [
    ['record-question', 'pages/api/training/record-question.js', 'ANSWER_RECORDING_LIMIT', ANSWER_RECORDING_LIMIT],
    ['next-street', 'pages/api/training/next-street.js', 'NEXT_STREET_LIMIT', NEXT_STREET_LIMIT],
]) {
    test(`the real ${name} route lets the busiest designed minute through its cap, and refuses the request after it`, async () => {
        const handler = answerRoute(path, limitName, limit);
        const req = caller(`/api/training/${name}`);
        const send = async () => { const res = response(); await handler({ ...req, method: 'POST', body: {} }, res); return res; };
        const refused = [];
        for (let i = 0; i < limit.max; i++) { const res = await send(); if (res.statusCode === 429) refused.push(i + 1); }
        assert.deepEqual(refused, [], `requests refused inside the designed pace of ${limit.max} a minute`);
        const over = await send();
        assert.equal(over.statusCode, 429, 'the cap is still a cap');
        assert.equal(over.body.error, 'Too many requests');
        assert.ok(Number(over.headers['Retry-After']) >= 1);
        assert.equal(over.body.retryAfter, Number(over.headers['Retry-After']));
    });

    test(`the ${name} route does not fall back to the generic write cap`, () => {
        const route = read(path);
        assert.match(route, new RegExp(`applyRateLimit\\(req, res, ${limitName}\\)`));
        assert.doesNotMatch(route, /applyRateLimit\(req, res, LIMITS\.write\)/);
    });
}

test('a refused answer waits out Retry-After and is then recorded; it is never re-sent inside the refused window', async () => {
    const clock = fakeClock();
    const gate = createThrottleGate({ now: clock.now, sleep: clock.sleep });
    const sentAt = [];
    const replies = [refusal(37), httpResponse(200, { success: true })];
    const result = await sendAnswerRecording(async () => { sentAt.push(clock.t); return replies.shift(); }, { gate, sleep: clock.sleep, retryNetworkErrors: true });
    assert.equal(result.status, 200, 'the answer is recorded after the wait');
    assert.equal(sentAt.length, 2);
    assert.ok(sentAt[1] - sentAt[0] >= 37_000, `second send came ${sentAt[1] - sentAt[0]} ms after the refusal; the server said 37 s`);
    assert.deepEqual(clock.sleeps, [37_000], 'one wait, of the length the server gave: no 250 ms / 500 ms retries');
});

test('every table on the page waits together: a refusal on one holds back the others', async () => {
    const clock = fakeClock();
    const gate = createThrottleGate({ now: clock.now, sleep: clock.sleep });
    const sentAt = [];
    const refusedAt = clock.t;
    const first = await sendAnswerRecording(async () => { sentAt.push(clock.t); return sentAt.length === 1 ? refusal(20) : httpResponse(200); }, { gate, sleep: clock.sleep });
    assert.equal(first.status, 200);
    // A second table refused later closes the gate again; a third table that
    // answers during that wait must not send until it is over.
    gate.close(15_000);
    const closedAt = clock.t;
    const other = await sendAnswerRecording(async () => { sentAt.push(clock.t); return httpResponse(200); }, { gate, sleep: clock.sleep });
    assert.equal(other.status, 200);
    assert.ok(sentAt[1] - refusedAt >= 20_000);
    assert.ok(sentAt[2] - closedAt >= 15_000, 'a sender that never saw the refusal still waits for it');
});

test('an answer that is refused again after its wait is reported, not hammered', async () => {
    const clock = fakeClock();
    const gate = createThrottleGate({ now: clock.now, sleep: clock.sleep });
    let sends = 0;
    const result = await sendAnswerRecording(async () => { sends += 1; return refusal(30); }, { gate, sleep: clock.sleep, retryNetworkErrors: true });
    assert.equal(result.status, 429, 'the caller gets the refusal to show and queue');
    assert.equal(sends, MAX_THROTTLE_WAITS_PER_ANSWER + 1);
    assert.equal(gate.isOpen(), false, 'and the gate stays closed for the queued-answer sender');
});

test('server errors and dropped connections keep their short retries', async () => {
    const clock = fakeClock();
    const gate = createThrottleGate({ now: clock.now, sleep: clock.sleep });
    const replies = [httpResponse(503), httpResponse(502), httpResponse(200)];
    assert.equal((await sendAnswerRecording(async () => replies.shift(), { gate, sleep: clock.sleep })).status, 200);
    assert.deepEqual(clock.sleeps, [...SERVER_ERROR_RETRY_DELAYS_MS]);
    let sends = 0;
    assert.equal((await sendAnswerRecording(async () => { sends += 1; return httpResponse(500); }, { gate, sleep: clock.sleep })).status, 500);
    assert.equal(sends, SERVER_ERROR_RETRY_DELAYS_MS.length + 1, 'three tries in all, as before');
    sends = 0;
    await assert.rejects(sendAnswerRecording(async () => { sends += 1; throw new Error('offline'); }, { gate, sleep: clock.sleep, retryNetworkErrors: true }), /offline/);
    assert.equal(sends, SERVER_ERROR_RETRY_DELAYS_MS.length + 1);
    sends = 0;
    await assert.rejects(sendAnswerRecording(async () => { sends += 1; throw new Error('offline'); }, { gate, sleep: clock.sleep }), /offline/);
    assert.equal(sends, 1, 'the batch helper never retried a dropped connection and still does not');
    assert.equal((await sendAnswerRecording(async () => httpResponse(409), { gate, sleep: clock.sleep })).status, 409, 'a rejection is returned at once');
});

function memoryStorage() {
    const map = new Map();
    return { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => { map.set(k, String(v)); }, removeItem: k => { map.delete(k); } };
}
function queuedAnswers(count, userId = 'user-1') {
    const storage = memoryStorage();
    for (let i = 0; i < count; i++) enqueueOutboxAnswer(userId, { userId, submissionId: `sub-${i}`, idempotencyKey: `sub-${i}`, questionId: `q-${i}` }, RECORD_OUTBOX_MAX_ENTRIES, storage);
    return storage;
}

test('re-sending queued answers stops at the first refusal and sends nothing more until the wait is over', async () => {
    const clock = fakeClock();
    const gate = createThrottleGate({ now: clock.now, sleep: clock.sleep });
    const pacer = createOutboxFlushPacer({ gate, now: clock.now });
    const storage = queuedAnswers(RECORD_OUTBOX_MAX_ENTRIES);
    const calls = [];
    const refusing = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return refusal(45); };
    // The old sender posted all 25 into the refused window, on every saved answer.
    const first = await flushAnswerOutbox(refusing, 'user-1', { pacer, storage });
    assert.equal(calls.length, 1, 'one refusal is enough to stop the run');
    assert.equal(calls[0].url, RECORD_QUESTION_URL);
    assert.deepEqual(first, { flushed: 0, remaining: RECORD_OUTBOX_MAX_ENTRIES });
    for (let i = 0; i < 40; i++) { clock.t += 450; await flushAnswerOutbox(refusing, 'user-1', { pacer, storage, force: i % 2 === 0 }); }
    assert.equal(calls.length, 1, 'no automatic or asked-for run sends while the server has ordered a wait');
    clock.t += 45_000;
    const accepted = [];
    const after = await flushAnswerOutbox(async (url, init) => { accepted.push(JSON.parse(init.body).submissionId); return httpResponse(200); }, 'user-1', { pacer, storage });
    assert.deepEqual(after, { flushed: RECORD_OUTBOX_MAX_ENTRIES, remaining: 0 }, 'nothing was lost: every queued answer is sent once the wait is over');
    assert.deepEqual(accepted, Array.from({ length: RECORD_OUTBOX_MAX_ENTRIES }, (_, i) => `sub-${i}`), 'oldest first, each exactly once');
});

test('several saved answers at once start one re-send run, not one each', async () => {
    const clock = fakeClock();
    const pacer = createOutboxFlushPacer({ gate: createThrottleGate({ now: clock.now, sleep: clock.sleep }), now: clock.now });
    const storage = queuedAnswers(10);
    let calls = 0;
    const slow = async () => { calls += 1; await new Promise(resolve => setImmediate(resolve)); return httpResponse(200); };
    // Four tables each save an answer in the same moment.
    const results = await Promise.all([1, 2, 3, 4].map(() => flushAnswerOutbox(slow, 'user-1', { pacer, storage })));
    assert.equal(calls, 10, 'each queued answer was sent once');
    for (const result of results) assert.deepEqual(result, { flushed: 10, remaining: 0 });
});

test('a whole minute of answers against a failing server cannot push re-sends past the budget', async () => {
    const clock = fakeClock();
    const pacer = createOutboxFlushPacer({ gate: createThrottleGate({ now: clock.now, sleep: clock.sleep }), now: clock.now });
    const storage = queuedAnswers(RECORD_OUTBOX_MAX_ENTRIES);
    let calls = 0;
    const failing = async () => { calls += 1; return httpResponse(503); };
    // One trigger per Speed Grind answer for a full window (the old sender: 25 requests per trigger).
    for (let elapsed = 0; elapsed < ANSWER_WINDOW_MS; elapsed += SPEED_GRIND_ADVANCE_DELAY_MS) {
        await flushAnswerOutbox(failing, 'user-1', { pacer, storage });
        clock.t += SPEED_GRIND_ADVANCE_DELAY_MS;
    }
    const failedBudget = mostCallsInWindow(OUTBOX_RETRY_BACKOFF_MS, ANSWER_WINDOW_MS) * OUTBOX_MAX_FAILURES_PER_RUN;
    assert.ok(calls <= failedBudget, `${calls} failed re-sends in a minute; the budget is ${failedBudget}`);
    assert.ok(calls >= OUTBOX_MAX_FAILURES_PER_RUN, 'it does keep trying');
    assert.equal(loadTrainingOutbox('user-1', null, storage).length, RECORD_OUTBOX_MAX_ENTRIES, 'unsent answers stay queued');
    // The run asked for before completion is not held back by our own back-off.
    const before = calls;
    await flushAnswerOutbox(failing, 'user-1', { pacer, storage, force: true });
    assert.equal(calls - before, OUTBOX_MAX_FAILURES_PER_RUN);
    // An answer the server rejects for good leaves the queue, as before.
    clock.t += OUTBOX_RETRY_BACKOFF_MS;
    const rejected = await flushAnswerOutbox(async () => httpResponse(422), 'user-1', { pacer, storage });
    assert.deepEqual(rejected, { flushed: RECORD_OUTBOX_MAX_ENTRIES, remaining: 0 });
});

test('the Arena hook and the batch helper send answers only through the paced sender', () => {
    const hook = read('src/hooks/useGTOTrainer.js');
    const helper = read('src/components/training/utils/questionGenerator.js');
    // The part of each file that records an answer (the hook has other, unrelated request loops).
    const hookRecorder = hook.slice(hook.indexOf('const submissionPayload = {'), hook.indexOf('const isPendingAnswerEntryActive'));
    const helperRecorder = helper.slice(helper.indexOf('export async function recordAnsweredQuestion'));
    for (const [path, whole, recorder] of [['useGTOTrainer.js', hook, hookRecorder], ['questionGenerator.js', helper, helperRecorder]]) {
        assert.ok(recorder.length > 500, `${path}: the answer recorder was not found; update this law with its new form`);
        assert.match(recorder, /sendAnswerRecording\(/, `${path} must use the paced sender`);
        assert.doesNotMatch(recorder, /setTimeout|attempt\s*[<+=]/, `${path} must not run its own retry loop or delay`);
        assert.equal((whole.match(/'\/api\/training\/record-question'/g) || []).length, 1, `${path} posts answers from one place`);
        assert.match(recorder, /sendAnswerRecording\(\s*\(\) => \w+\('\/api\/training\/record-question', /, `${path} must not post answers around the paced sender`);
    }
    assert.match(hook, /return flushAnswerOutbox\(trainingFetchFn, activeUserId, options\);/);
    assert.equal((hook.match(/flushFailedAnswerOutbox\(trainingFetch, userId, \{ force: true \}\)/g) || []).length, 2, 'only coming back online and the drain before completion skip the back-off');
    assert.equal((hook.match(/flushFailedAnswerOutbox\(trainingFetch, userId\)/g) || []).length, 1, 'the run after each saved answer is the paced, automatic one');
});

// ════════════════════════════════════════════════════════════════════════════
// 4. Flashcards review state
// ════════════════════════════════════════════════════════════════════════════
// Timers the test fires by hand.
function fakeTimers(clock) {
    let seq = 0;
    const timers = new Map();
    const settle = async () => { for (let i = 0; i < 6; i++) await new Promise(resolve => setImmediate(resolve)); };
    return {
        setTimer: (fn, ms) => { const id = ++seq; timers.set(id, { fn, at: clock.t + ms }); return id; },
        clearTimer: id => { timers.delete(id); },
        async advance(ms) {
            const end = clock.t + ms;
            for (;;) {
                const due = [...timers.entries()].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
                if (!due) break;
                timers.delete(due[0]);
                clock.t = Math.max(clock.t, due[1].at);
                due[1].fn();
                await settle();
            }
            clock.t = end;
            await settle();
        },
    };
}

test('the flashcard save pace fits inside the tool-records save cap with room to spare', () => {
    // 2026-12-21: a limiter window is closed at both ends, so saves one interval apart fit window / interval + 1 times.
    assert.equal(FLASHCARD_TIMED_SAVE_CEILING, Math.floor(FLASHCARD_SAVE_WINDOW_MS / FLASHCARD_SAVE_MIN_INTERVAL_MS) + 1);
    assert.equal(FLASHCARD_SAVE_CEILING, FLASHCARD_TIMED_SAVE_CEILING + FLASHCARD_LEAVE_SAVE_ALLOWANCE);
    assert.ok(FLASHCARD_SAVE_CEILING <= LIMITS.write.max, `Flashcards can send ${FLASHCARD_SAVE_CEILING} saves a minute; tool-records accepts ${LIMITS.write.max}`);
    assert.ok(FLASHCARD_SAVE_PAUSE_MS <= FLASHCARD_SAVE_MAX_WAIT_MS);
    // 2026-12-21: the route's save cap is now TOOL_RECORDS_SAVE.limit, computed in
    // src/lib/requestPace/pacedRouteBudget.mjs from the planner and study-notes save
    // pace. It is the same 30 a minute this pace was fitted to, and the same counter.
    assert.match(read('pages/api/training/tool-records.js'), /const limitGroup = req\.method === 'GET' \? LIMITS\.read : TOOL_RECORDS_SAVE\.limit;/, 'the cap this pace was fitted to');
    assert.equal(TOOL_RECORDS_SAVE.limit.max, LIMITS.write.max);
    assert.equal(TOOL_RECORDS_SAVE.limit.windowMs, LIMITS.write.windowMs);
});

test('a minute of fast grading sends a handful of saves, and the last card graded is the state the server ends with', async () => {
    const clock = fakeClock();
    const timers = fakeTimers(clock);
    const sent = [];
    const saver = createSnapshotSaveCoalescer({ send: async snapshot => { sent.push({ at: clock.t, snapshot }); return { ok: true }; }, now: clock.now, ...timers });
    const started = clock.t;
    // One card a second for a minute: the old page sent 60 saves to a 30-a-minute route.
    for (let card = 1; card <= 60; card++) { saver.update({ graded: card }); await timers.advance(1_000); }
    assert.ok(sent.length <= FLASHCARD_TIMED_SAVE_CEILING, `${sent.length} saves in a minute; the ceiling is ${FLASHCARD_TIMED_SAVE_CEILING}`);
    assert.ok(sent.length >= 10, 'progress is still saved while grading continues, not only at the end');
    for (let i = 1; i < sent.length; i++) assert.ok(sent[i].at - sent[i - 1].at >= FLASHCARD_SAVE_MIN_INTERVAL_MS, 'timed saves keep their minimum spacing');
    await timers.advance(FLASHCARD_SAVE_MAX_WAIT_MS + FLASHCARD_SAVE_MIN_INTERVAL_MS);
    assert.deepEqual(sent.at(-1).snapshot, { graded: 60 }, 'the final state reaches the server');
    assert.equal(saver.hasUnsent(), false);
    assert.ok(sent.at(-1).at - started <= 60_000 + FLASHCARD_SAVE_MAX_WAIT_MS + FLASHCARD_SAVE_MIN_INTERVAL_MS);
    // A single graded card is saved after the short pause, not held for the long one.
    const before = sent.length;
    saver.update({ graded: 61 });
    await timers.advance(FLASHCARD_SAVE_MIN_INTERVAL_MS + FLASHCARD_SAVE_PAUSE_MS);
    assert.equal(sent.length, before + 1);
});

test('leaving the page sends the unsent state at once, and a refused or failed save is kept and sent again', async () => {
    const clock = fakeClock();
    const timers = fakeTimers(clock);
    const sent = [];
    const replies = [];
    const saver = createSnapshotSaveCoalescer({ send: async (snapshot, how) => { sent.push({ at: clock.t, snapshot, keepalive: how.keepalive }); return replies.shift() || { ok: true }; }, now: clock.now, ...timers });
    saver.update({ graded: 1 });
    saver.update({ graded: 2 });
    await saver.flush({ keepalive: true });
    assert.deepEqual(sent.map(entry => entry.snapshot), [{ graded: 2 }], 'only the newest state is sent');
    assert.equal(sent[0].keepalive, true, 'sent so that it survives the page closing');
    assert.deepEqual(await saver.flush({ keepalive: true }), { ok: true, sent: false }, 'nothing unsent: leaving sends nothing');

    // Refused: kept, not re-sent until the server's wait is over, then sent.
    replies.push({ ok: false, refused: true, retryAfterMs: 30_000 });
    saver.update({ graded: 3 });
    await timers.advance(FLASHCARD_SAVE_MIN_INTERVAL_MS);
    assert.equal(sent.length, 2);
    assert.equal(saver.hasUnsent(), true, 'the refused state is not thrown away (the old page ignored the refusal)');
    await saver.flush({ keepalive: true });
    await timers.advance(29_000 - FLASHCARD_SAVE_MIN_INTERVAL_MS);
    assert.equal(sent.length, 2, 'nothing is sent inside the refused window, not even on leaving');
    saver.update({ graded: 4 });
    await timers.advance(1_000);
    assert.equal(sent.length, 2, 'a newly graded card does not break the wait either');
    await timers.advance(2_000);
    assert.equal(sent.length, 3);
    assert.deepEqual(sent[2].snapshot, { graded: 4 }, 'the newest state goes out when the wait is over');
    assert.ok(sent[2].at - sent[1].at >= 30_000);

    // A server error: kept and retried later. A rejection the server will never accept: dropped.
    replies.push({ ok: false });
    saver.update({ graded: 5 });
    await timers.advance(FLASHCARD_SAVE_MIN_INTERVAL_MS);
    assert.equal(saver.hasUnsent(), true);
    await timers.advance(FLASHCARD_SAVE_WINDOW_MS);
    assert.deepEqual(sent.at(-1).snapshot, { graded: 5 });
    assert.equal(saver.hasUnsent(), false);
    replies.push({ ok: false, terminal: true });
    saver.update({ graded: 6 });
    await timers.advance(FLASHCARD_SAVE_WINDOW_MS);
    assert.equal(saver.hasUnsent(), false);

    assert.deepEqual(await classifySnapshotSaveResponse(httpResponse(200)), { ok: true });
    assert.deepEqual(await classifySnapshotSaveResponse(refusal(22)), { ok: false, refused: true, retryAfterMs: 22_000 });
    assert.deepEqual(await classifySnapshotSaveResponse(httpResponse(503)), { ok: false, terminal: false });
    assert.deepEqual(await classifySnapshotSaveResponse(httpResponse(413)), { ok: false, terminal: true });
});

test('the Flashcards page saves through the coalescer, never once per graded card', () => {
    const page = read('pages/hub/training/flashcards.js');
    const posts = page.match(/authedFetch\('\/api\/training\/tool-records', \{/g) || [];
    assert.equal(posts.length, 1, 'one save call site');
    const grade = page.slice(page.indexOf('const manualAdvance = (quality) => {'), page.indexOf('const masteredPct'));
    assert.ok(grade.length > 0, 'the grading handler was not found; update this law with its new form');
    assert.doesNotMatch(grade, /authedFetch|fetch\(/, 'grading a card must not send a request itself');
    assert.match(grade, /lastGradeRef\.current = \{ cardId: current\.id, category: current\.cat, quality, nextStats \};/);
    assert.match(page, /sm2SaverRef\.current = createSnapshotSaveCoalescer\(\{/);
    assert.match(page, /sm2SaverRef\.current\.update\(\{\s*tool_id: 'flashcards',\s*record_key: 'sm2_state',\s*record_type: 'sm2_review',/, 'the record that is saved is unchanged');
    assert.match(page, /sm2Data,\s*sm2Snapshot: sm2Data,/);
    assert.match(page, /window\.addEventListener\('pagehide', flushOnLeave\);/);
    assert.match(page, /document\.addEventListener\('visibilitychange', flushWhenHidden\);/);
    assert.match(page, /return \(\) => \{[^}]*void saver\.flush\(\{ keepalive: true \}\);\s*\};/, 'leaving the page inside the app flushes too');
});
