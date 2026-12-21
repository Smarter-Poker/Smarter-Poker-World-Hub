// LAW (2026-12-21): a refused Training question request waits for the time the
// server names, and a fast Study drill is never answered "Too many requests".
//
// What happened (three leftovers of the December 20 request-cap sweep):
//   1. useGTOTrainer.js, reissue-questions: a 429 was sent again 250 ms and
//      500 ms later, inside the refused minute.
//   2. useGTOTrainer.js, batch-preload: the same loop.
//   3. The Trivia Study page sent one `review` call per graded card against
//      the generic 30-writes-a-minute cap and ignored the refusal, so the
//      account's review list fell behind the device's.
// Fixes: both question loops use the paced sender
// (src/lib/training/questionDeliveryTransport.mjs); graded cards leave through
// one paced queue (src/lib/trivia/studyReviewSender.mjs) and the route's cap is
// computed from that pace (src/lib/trivia/requestBudget.mjs, section 1b).
//
// Run: node --experimental-vm-modules --test __tests__/gto-trainer-retries-and-study-saves.law.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import * as limiter from '../src/lib/apiRateLimit.js';
import * as retryAfter from '../src/lib/retryAfter.mjs';
import * as budget from '../src/lib/trivia/requestBudget.mjs';

const { applyRateLimit, LIMITS } = limiter;
const read = path => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
// The two new modules are loaded inside each test, so on code without them
// every test fails by name instead of the file failing to load.
const questionDelivery = () => import('../src/lib/training/questionDeliveryTransport.mjs');
const studySender = () => import('../src/lib/trivia/studyReviewSender.mjs');

let sessions = 0;
// A fresh signed-in caller: its own session token and its own network address.
const caller = url => {
    const n = ++sessions;
    return { url, query: {}, headers: { authorization: `Bearer ${'g'.repeat(40)}.study-law-${String(n).padStart(21, '0')}`, 'x-real-ip': `192.0.2.${n}` } };
};
const fakeRes = () => ({ statusCode: 200, headers: {}, headersSent: false, setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; }, status(v) { this.statusCode = v; return this; }, json(v) { this.body = v; this.headersSent = true; return this; } });
const httpResponse = (status, body = {}, headers = {}) => ({
    status, ok: status >= 200 && status < 300,
    headers: { get: name => headers[name] ?? headers[String(name).toLowerCase()] ?? null },
    clone() { return this; },
    async json() { return body; },
});
const refusal = seconds => httpResponse(429, { error: 'Too many requests', retryAfter: seconds }, { 'Retry-After': String(seconds) });
const settle = async () => { for (let i = 0; i < 8; i++) await new Promise(resolve => setImmediate(resolve)); };

// A clock the test moves by hand; sleeping moves it.
function fakeClock(start = 5_000_000) {
    const clock = { t: start, sleeps: [] };
    clock.now = () => clock.t;
    clock.sleep = async ms => { clock.sleeps.push(ms); clock.t += ms; };
    return clock;
}
// Timers the test fires by hand.
function fakeTimers(clock) {
    let seq = 0;
    const timers = new Map();
    return {
        setTimer: (fn, ms) => { const id = ++seq; timers.set(id, { fn, at: clock.t + ms }); return id; },
        clearTimer: id => { timers.delete(id); },
        async advance(ms) {
            await settle(); // let a send already under way finish and arm its timer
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
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

// ════════════════════════════════════════════════════════════════════════════
// 1 and 2. Training question packs: reissue-questions and batch-preload
// ════════════════════════════════════════════════════════════════════════════
for (const senderName of ['sendQuestionReissue', 'sendQuestionPreload']) {
    test(`${senderName}: a refused request waits out Retry-After and is never sent again inside the refused window`, async () => {
        const send = (await questionDelivery())[senderName];
        const clock = fakeClock();
        const gate = retryAfter.createThrottleGate({ now: clock.now, sleep: clock.sleep });
        const sentAt = [];
        const answers = [refusal(37), httpResponse(200, { questions: [{}] })];
        const result = await send(async () => { sentAt.push(clock.t); return answers.shift(); }, { gate, sleep: clock.sleep });
        assert.equal(result.status, 200);
        assert.equal(sentAt.length, 2);
        assert.ok(sentAt[1] - sentAt[0] >= 37_000, `sent again ${sentAt[1] - sentAt[0]} ms after a refusal that named 37 seconds`);
        assert.deepEqual(clock.sleeps.filter(ms => ms < 1_000), [], 'no 250 ms or 500 ms try after a refusal');
    });

    test(`${senderName}: a request refused again after its wait is handed back, not hammered`, async () => {
        const send = (await questionDelivery())[senderName];
        const clock = fakeClock();
        const gate = retryAfter.createThrottleGate({ now: clock.now, sleep: clock.sleep });
        let sends = 0;
        const result = await send(async () => { sends += 1; return refusal(20); }, { gate, sleep: clock.sleep });
        assert.equal(result.status, 429, 'the caller gets the refusal and shows its own message');
        assert.equal(sends, 2, 'one wait, one more send, then stop');
    });

    test(`${senderName}: a server error keeps its two short tries, and a stop thrown by the caller sends nothing more`, async () => {
        const send = (await questionDelivery())[senderName];
        const clock = fakeClock();
        const gate = retryAfter.createThrottleGate({ now: clock.now, sleep: clock.sleep });
        let sends = 0;
        const result = await send(async () => { sends += 1; return httpResponse(503); }, { gate, sleep: clock.sleep });
        assert.equal(result.status, 503);
        assert.equal(sends, 3);
        assert.deepEqual(clock.sleeps, [250, 500]);

        // The Training session changes while a refusal is being waited out.
        let leaseActive = true;
        let afterStop = 0;
        const stop = new Error('session changed');
        const pending = send(async () => {
            if (!leaseActive) throw stop;
            afterStop += 1;
            leaseActive = false;
            return refusal(30);
        }, { gate, sleep: clock.sleep });
        await assert.rejects(pending, error => error === stop);
        assert.equal(afterStop, 1, 'nothing is sent for a session that is gone');
    });
}

test('the two routes have their own gates, shared by every trainer on the page', async () => {
    const delivery = await questionDelivery();
    assert.notEqual(delivery.questionPreloadGate, delivery.questionReissueGate, 'the routes count separately');
    delivery.questionReissueGate.close(5_000);
    assert.equal(delivery.questionPreloadGate.isOpen(), true, 'a refused reissue does not hold back a preload');
    assert.equal(delivery.questionReissueGate.isOpen(), false);
    delivery.questionReissueGate.reset();
});

test('the Arena hook fetches question packs only through the paced senders', () => {
    const hook = read('src/hooks/useGTOTrainer.js');
    const reissue = hook.slice(hook.indexOf('const immutableBody = JSON.stringify(reissueBody);'), hook.indexOf('const recoverCachedQuestions = useCallback'));
    assert.ok(reissue.length > 300, 'the reissue request was not found; update this law with its new form');
    assert.match(reissue, /await sendQuestionReissue\(\(\) => \{/);
    assert.equal((hook.match(/'\/api\/training\/reissue-questions'/g) || []).length, 1, 'questions are reissued from one place');
    assert.doesNotMatch(reissue, /setTimeout|attempt\s*[<+=]/, 'no retry loop or delay of its own');

    const preload = hook.slice(hook.indexOf('if (!data) {', hook.indexOf('if (isStandardSession && browserIsOffline)')), hook.indexOf('// Safe JSON parsing to prevent Unexpected Token'));
    assert.ok(preload.length > 200, 'the batch preload request was not found; update this law with its new form');
    assert.match(preload, /await sendQuestionPreload\(\(\) => \{/);
    assert.match(preload, /return trainingFetch\(apiUrl\);/);
    assert.doesNotMatch(preload, /setTimeout|attempt\s*[<+=]/, 'no retry loop or delay of its own');

    // No request loop anywhere in the hook may answer a refusal with a short timer.
    assert.doesNotMatch(hook, /status === 429[^\n]*\n(?:[^\n]*\n){0,3}[^\n]*setTimeout\(resolve, 250/, 'a 429 is never followed by a 250 ms retry');
});

// ════════════════════════════════════════════════════════════════════════════
// 3. Study page graded cards
// ════════════════════════════════════════════════════════════════════════════
test('the Study write cap is computed from the page\'s own pace', () => {
    const W = budget.TRIVIA_BUDGET_WINDOW_MS;
    assert.equal(budget.STUDY_REVIEW_TIMED_POSTS_PER_WINDOW, Math.floor(W / budget.STUDY_REVIEW_MIN_INTERVAL_MS) + 1);
    assert.equal(
        budget.STUDY_SRS_POST_LIMIT.max,
        budget.SRS_MISS_POSTS_PER_WINDOW + budget.STUDY_REVIEW_TIMED_POSTS_PER_WINDOW
            + budget.STUDY_REVIEW_LEAVE_POST_ALLOWANCE + budget.STUDY_DIRECT_POST_ALLOWANCE,
    );
    assert.equal(budget.STUDY_SRS_POST_LIMIT.windowMs, W);
    const route = read('pages/api/trivia/study-srs.js');
    assert.match(route, /const limitConfig = req\.method === 'POST' \? STUDY_SRS_POST_LIMIT : LIMITS\.read;/);
    assert.match(route, /import \{ STUDY_SRS_POST_LIMIT \} from '..\/..\/..\/src\/lib\/trivia\/requestBudget\.mjs';/);
    assert.equal(budget.STUDY_REVIEW_QUEUE_MAX, Number(route.match(/const MAX_MERGE_LOCAL = (\d+);/)?.[1]), 'the leave call fits one merge batch');
});

// The real route, with everything after its cap replaced by do-nothing fakes.
function studyRoute() {
    const named = {
        applyRateLimit, LIMITS,
        STUDY_SRS_POST_LIMIT: budget.STUDY_SRS_POST_LIMIT,
        serviceRoleKeyOrNull: () => null,
        SERVICE_ROLE_KEY_MISSING: 'SERVICE_ROLE_KEY_MISSING',
    };
    const inert = () => undefined;
    const mocks = new Proxy(named, { get: (target, key) => (key in target ? target[key] : key === '__esModule' ? true : inert) });
    const code = ts.transpileModule(read('pages/api/trivia/study-srs.js'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const mod = { exports: {} };
    new Function('require', 'module', 'exports', 'process', 'console', code)(() => mocks, mod, mod.exports, { env: {} }, { warn() {}, error() {}, log() {} });
    return mod.exports.default;
}

test('a minute of the fastest drill, a full minute of miss batches and every direct call all pass the real route; the call after is refused', async () => {
    const { createStudyReviewSender } = await studySender();
    const handler = studyRoute();
    const req = caller('/api/trivia/study-srs');
    const statuses = [];
    const post = async (body) => {
        const res = fakeRes();
        await handler({ ...req, method: 'POST', body }, res);
        statuses.push(res.statusCode);
        return res;
    };
    const clock = fakeClock();
    const timers = fakeTimers(clock);
    const delivered = [];
    const sender = createStudyReviewSender({
        send: async (body) => {
            const res = await post(body);
            if (res.statusCode === 429) return refusal(Number(res.headers['Retry-After']));
            delivered.push(body.questionId);
            return httpResponse(200);
        },
        readRecord: () => null,
        now: clock.now,
        ...timers,
    });
    // A card graded every 600 ms for a whole minute: 100 cards, far past the old cap of 30.
    const graded = [];
    for (let elapsed = 0; elapsed < budget.TRIVIA_BUDGET_WINDOW_MS; elapsed += 600) {
        const id = uuid(graded.length + 1);
        graded.push(id);
        sender.enqueue({ action: 'review', questionId: id, wasCorrect: true });
        await timers.advance(600);
    }
    const inTheMinute = statuses.length;
    assert.ok(graded.length > LIMITS.write.max, 'the drill grades more cards than the generic cap took');
    assert.ok(inTheMinute <= budget.STUDY_REVIEW_TIMED_POSTS_PER_WINDOW, `${inTheMinute} review calls in the minute, ceiling ${budget.STUDY_REVIEW_TIMED_POSTS_PER_WINDOW}`);
    assert.ok(inTheMinute > LIMITS.write.max, 'the paced queue itself needs more than the old generic cap');
    // The rest of the same minute's allowance: miss batches and direct calls.
    for (let i = 0; i < budget.SRS_MISS_POSTS_PER_WINDOW + budget.STUDY_DIRECT_POST_ALLOWANCE; i++) await post({});
    for (let i = statuses.length; i < budget.STUDY_SRS_POST_LIMIT.max; i++) await post({});
    assert.equal(statuses.filter(code => code === 429).length, 0, 'nothing inside the designed minute is refused');
    const over = await post({});
    assert.equal(over.statusCode, 429, 'the cap is still a cap');
    assert.equal(over.body.error, 'Too many requests');
    assert.ok(Number(over.headers['Retry-After']) >= 1);
    assert.deepEqual(delivered, graded.slice(0, delivered.length), 'cards arrive once each, in the order they were graded');
});

test('graded cards start at least the pacing interval apart, and the first one leaves at once', async () => {
    const { createStudyReviewSender } = await studySender();
    const clock = fakeClock();
    const timers = fakeTimers(clock);
    const sentAt = [];
    const sender = createStudyReviewSender({ send: async () => { sentAt.push(clock.t); return httpResponse(200); }, readRecord: () => null, now: clock.now, ...timers });
    const start = clock.t;
    for (let i = 0; i < 5; i++) sender.enqueue({ action: 'review', questionId: uuid(100 + i), wasCorrect: i % 2 === 0 });
    await settle();
    assert.deepEqual(sentAt, [start], 'the first card is not delayed and the rest wait');
    await timers.advance(budget.STUDY_REVIEW_MIN_INTERVAL_MS * 5);
    assert.equal(sentAt.length, 5);
    for (let i = 1; i < sentAt.length; i++) assert.ok(sentAt[i] - sentAt[i - 1] >= budget.STUDY_REVIEW_MIN_INTERVAL_MS);
    assert.equal(sender.pendingCount(), 0);
});

test('a refused review waits for the time the server names and is then sent again; it is not dropped and not hammered', async () => {
    const { createStudyReviewSender } = await studySender();
    const clock = fakeClock();
    const timers = fakeTimers(clock);
    const calls = [];
    const answers = [refusal(45)];
    const sender = createStudyReviewSender({
        send: async (body) => { calls.push({ at: clock.t, body }); return answers.shift() || httpResponse(200); },
        readRecord: () => null, now: clock.now, ...timers,
    });
    const first = { action: 'review', questionId: uuid(201), wasCorrect: false };
    sender.enqueue(first);
    sender.enqueue({ action: 'review', questionId: uuid(202), wasCorrect: true });
    await timers.advance(44_000);
    assert.equal(calls.length, 1, 'nothing at all is sent inside the refused window');
    assert.equal(sender.pendingCount(), 2, 'the refused card is still waiting');
    await timers.advance(1_000 + budget.STUDY_REVIEW_MIN_INTERVAL_MS);
    assert.deepEqual(calls.map(call => call.body.questionId), [uuid(201), uuid(201), uuid(202)], 'the same review first, then the next card');
    assert.equal(calls[1].body, first);
    assert.equal(sender.pendingCount(), 0);

    // Refused every time: sent STUDY_REVIEW_MAX_SENDS times, a full wait apart, then handed to the merge.
    const always = [];
    const stubborn = createStudyReviewSender({ send: async (body) => { always.push({ at: clock.t, action: body.action }); return refusal(60); }, readRecord: () => null, now: clock.now, ...timers });
    stubborn.enqueue({ action: 'review', questionId: uuid(203), wasCorrect: true });
    await timers.advance(10 * 60_000);
    assert.equal(always.length, budget.STUDY_REVIEW_MAX_SENDS);
    for (let i = 1; i < always.length; i++) assert.ok(always[i].at - always[i - 1].at >= 60_000);
});

test('a review that may have run is never replayed; its finished state goes up in the leave call', async () => {
    const { createStudyReviewSender } = await studySender();
    const clock = fakeClock();
    const timers = fakeTimers(clock);
    const calls = [];
    const answers = [httpResponse(500), null /* dropped connection */, httpResponse(400)];
    const records = { [uuid(301)]: { box: 3, nextDueAt: 9, lastReviewedAt: 8, streak: 2, reviews: 4, misses: 1, updatedAt: 8 }, [uuid(302)]: { box: 1, nextDueAt: 7, lastReviewedAt: 7, streak: 0, reviews: 1, updatedAt: 7 } };
    const sender = createStudyReviewSender({
        send: async (body, how) => {
            calls.push({ body, keepalive: how.keepalive });
            if (body.action === 'merge_local') return httpResponse(200);
            const answer = answers.shift();
            if (answer === null) throw new TypeError('Failed to fetch');
            return answer;
        },
        readRecord: id => records[id] || null, now: clock.now, ...timers,
    });
    for (const id of [uuid(301), uuid(302), uuid(303)]) sender.enqueue({ action: 'review', questionId: id, wasCorrect: true });
    await timers.advance(budget.STUDY_REVIEW_MIN_INTERVAL_MS * 4);
    assert.deepEqual(calls.map(call => call.body.questionId), [uuid(301), uuid(302), uuid(303)], 'each review is sent once');
    sender.flushOnLeave();
    await settle();
    const merge = calls.at(-1);
    assert.equal(merge.body.action, 'merge_local');
    assert.equal(merge.keepalive, true, 'the call is allowed to finish after the page is gone');
    assert.deepEqual(merge.body.entries.map(entry => entry.questionId), [uuid(301), uuid(302)], 'the server error and the dropped connection; the 400 is final');
    assert.deepEqual(merge.body.entries[0], { questionId: uuid(301), box: 3, nextDueAt: 9, lastReviewedAt: 8, streak: 2, reviews: 4, misses: 1, bookmarked: false, updatedAt: 8 });
    assert.equal(sender.pendingCount(), 0);
    sender.flushOnLeave();
    await settle();
    assert.equal(calls.length, 4, 'nothing waiting, nothing sent');
});

test('leaving the page sends every waiting card in one call, and a refused leave call keeps them for the next', async () => {
    const { createStudyReviewSender } = await studySender();
    const clock = fakeClock();
    const timers = fakeTimers(clock);
    const calls = [];
    let refuseMerge = true;
    const sender = createStudyReviewSender({
        send: async (body, how) => {
            calls.push({ body, keepalive: how.keepalive });
            if (body.action === 'merge_local' && refuseMerge) { refuseMerge = false; return refusal(30); }
            return httpResponse(200);
        },
        readRecord: id => ({ box: 2, nextDueAt: 1, lastReviewedAt: 1, streak: 1, reviews: 1, updatedAt: Number(id.slice(-3)) }),
        now: clock.now, ...timers,
    });
    const ids = Array.from({ length: 12 }, (_, i) => uuid(400 + i));
    for (const id of ids) sender.enqueue({ action: 'review', questionId: id, wasCorrect: true });
    await settle();
    assert.equal(calls.length, 1, 'one review has left; eleven wait for their turn');
    sender.flushOnLeave();
    await settle();
    assert.equal(calls.length, 2, 'one leave call, not eleven');
    assert.equal(calls[1].body.action, 'merge_local');
    assert.equal(calls[1].keepalive, true);
    assert.deepEqual(calls[1].body.entries.map(entry => entry.questionId).sort(), ids.slice(1).sort());
    await timers.advance(5 * 60_000);
    assert.equal(calls.length, 2, 'the refused leave call is not repeated on a timer');
    assert.equal(sender.pendingCount(), 11, 'the states are kept');
    sender.flushOnLeave();
    await settle();
    assert.equal(calls.length, 3);
    assert.deepEqual(calls[2].body.entries.map(entry => entry.questionId).sort(), ids.slice(1).sort(), 'the same states go with the next leave call');
    assert.equal(sender.pendingCount(), 0);
});

test('the Study page grades through the paced queue, never one call per card', () => {
    const page = read('pages/hub/trivia/study.js');
    assert.match(page, /import \{ createStudyReviewSender \} from '..\/..\/..\/src\/lib\/trivia\/studyReviewSender\.mjs';/);
    const grade = page.slice(page.indexOf('const applySrsReview = useCallback('), page.indexOf('const handleResetMasteredCard = useCallback('));
    assert.ok(grade.length > 300, 'applySrsReview was not found; update this law with its new form');
    assert.match(grade, /reviewSenderRef\.current\?\.enqueue\(\{\s*action: 'review',/);
    assert.doesNotMatch(grade, /authedFetch\(|fetch\(/, 'a graded card must not send its own call');
    assert.equal((page.match(/wasCorrect: Boolean\(gotIt\)/g) || []).length, 1, 'one place builds a review call');
    assert.match(page, /window\.addEventListener\('pagehide', leave\);/);
    assert.match(page, /if \(document\.visibilityState === 'hidden'\) leave\(\);/);
    const sender = read('src/lib/trivia/studyReviewSender.mjs');
    assert.match(sender, /STUDY_REVIEW_MIN_INTERVAL_MS/, 'the queue is paced by the constant the cap is computed from');
    assert.match(sender, /import \{ retryAfterMs \} from '..\/retryAfter\.mjs';/);
});
