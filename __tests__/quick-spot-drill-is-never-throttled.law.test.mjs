/**
 * LAW: A QUICK SPOT DRILL ANSWER IS NEVER REFUSED IN ORDINARY PLAY, AND A
 * REFUSED ONE IS NOT LOST (QUICK-DRILL-REQUEST-BUDGET-1, 2026-12-21)
 *
 * What a person saw: after about thirty spots in a minute the drill stopped
 * saving results (the leak panels stayed where they were), and in a verified
 * leak review it said the answer was not recorded and to tap again, which was
 * refused again.
 *
 * Cause: one POST per answered spot to /api/sandbox/coach-result and to
 * /api/assistant/leaks/drill-answer, both on the generic 30-a-minute write
 * cap, from a drill with no pause of its own between spots. A refused answer
 * was not sent again.
 *
 * How it got in: both routes took the generic write cap when they were
 * written, and the timed-callers check recorded the pair as "about one every
 * 2.5 s" (24 a minute), an estimate of a person, not something the drill
 * enforces.
 *
 * The rule: the drill sends through src/lib/sandbox/quickDrillTransport.mjs,
 * which never starts two sends to one route closer together than the gap in
 * src/lib/sandbox/quickDrillBudget.mjs; each route's cap is computed from that
 * gap; a refused answer waits for the time the server names and is sent once
 * more with the same body.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { loadRoute, fakeRes, ROOT } from './helpers/route-harness.mjs';
import { applyRateLimit, rateLimit } from '../src/lib/apiRateLimit.js';
import { classifyRouteSource } from '../scripts/ci/timed-callers-scan.mjs';
import { FASTEST_DECISION_MS } from '../src/lib/training/answerRecordingBudget.mjs';
import * as budget from '../src/lib/sandbox/quickDrillBudget.mjs';
import { createDrillLane, sendDrillWrite } from '../src/lib/sandbox/quickDrillTransport.mjs';

const {
    QUICK_DRILL_ANSWER_LIMIT, QUICK_DRILL_MAX_WAITS_PER_ANSWER, QUICK_DRILL_MIN_SEND_GAP_MS,
    QUICK_DRILL_RESULT_LIMIT, QUICK_DRILL_SENDS_PER_WINDOW, QUICK_DRILL_WINDOW_MS,
} = budget;

const read = (file) => readFileSync(`${ROOT}/${file}`, 'utf8');

/** A clock the test moves; sleeping moves it. */
function fakeClock(start = 1_000_000) {
    let at = start;
    return { now: () => at, sleep: async (ms) => { at += ms; }, advance: (ms) => { at += ms; } };
}

/**
 * A clock for many senders at once: a sleep is a timer, and `run()` moves time
 * to each timer in order, the way a browser would.
 */
function schedulerClock(start = 1_000_000) {
    let at = start;
    const timers = [];
    const settle = () => new Promise((resolve) => setImmediate(resolve));
    return {
        now: () => at,
        sleep: (ms) => new Promise((resolve) => timers.push({ due: at + ms, resolve })),
        async run() {
            await settle();
            while (timers.length) {
                timers.sort((a, b) => a.due - b.due);
                const timer = timers.shift();
                at = Math.max(at, timer.due);
                timer.resolve();
                await settle();
            }
        },
    };
}

const refusal = (seconds) => new Response(JSON.stringify({ error: 'Too many requests', retryAfter: seconds }), {
    status: 429, headers: { 'Content-Type': 'application/json', 'Retry-After': String(seconds) },
});
const accepted = () => new Response(JSON.stringify({ success: true }), { status: 200 });

test('the caps are computed from the drill pace, one counter per route', () => {
    assert.equal(QUICK_DRILL_MIN_SEND_GAP_MS, FASTEST_DECISION_MS, 'the gap is the quickest a person answers a dealt spot');
    // A limiter window is closed at both ends: sends one gap apart fit window / gap + 1 times.
    assert.equal(QUICK_DRILL_SENDS_PER_WINDOW, Math.floor(QUICK_DRILL_WINDOW_MS / QUICK_DRILL_MIN_SEND_GAP_MS) + 1);
    for (const limit of [QUICK_DRILL_RESULT_LIMIT, QUICK_DRILL_ANSWER_LIMIT]) {
        assert.equal(limit.max, QUICK_DRILL_SENDS_PER_WINDOW);
        assert.equal(limit.windowMs, QUICK_DRILL_WINDOW_MS);
        assert.ok(limit.scope, 'its own scope, so other writes on the path keep their own counter');
    }
    assert.notEqual(QUICK_DRILL_RESULT_LIMIT.scope, QUICK_DRILL_ANSWER_LIMIT.scope);
    assert.equal(QUICK_DRILL_MAX_WAITS_PER_ANSWER, 1, 'a refused answer is sent once more, not in a loop');
});

// ── the real routes, the real limiter ──────────────────────────────────────

const ROUTES = [
    {
        path: 'pages/api/sandbox/_routes/coach-result.js',
        url: '/api/sandbox/coach-result',
        imports: {
            supabaseServerClient: { createClient: () => ({}) },
            serverAuth: { getServerUserWithFallback: async () => ({ user: null, status: 401 }) },
            apiErrorHandler: { reportApiError() {} },
            contextAuthority: { checkSandboxAccess: async () => ({ allowed: true, accessLevel: 'full' }), isFeatureAccessible: () => true },
            persistenceContract: { ephemeralResult: (v) => v, persistedResult: (v) => v, persistenceFailure: (error) => ({ success: false, error }) },
            actionGrading: { gradeAction: () => ({}) },
        },
    },
    {
        path: 'pages/api/assistant/leaks/drill-answer.js',
        url: '/api/assistant/leaks/drill-answer',
        imports: {
            supabaseServerClient: { createClient: () => ({}) },
            serverAuth: { getServerUserWithFallback: async () => ({ user: null, error: 'none', status: 401 }) },
            contextAuthority: { checkSandboxAccess: async () => ({ allowed: true, accessLevel: 'full' }), isFeatureAccessible: () => true },
            drillTelemetry: { openDrillBatch: () => null, gradeDrillAnswer: () => null },
        },
    },
];

async function handlerOf(route) {
    const loaded = await loadRoute(route.path, {
        imports: { ...route.imports, apiRateLimit: { applyRateLimit, LIMITS: { write: { max: 30, windowMs: 60_000 } } }, quickDrillBudget: budget },
        globals: { process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_ROLE_KEY: 'server-key' } } },
    });
    return loaded.default;
}

for (const [index, route] of ROUTES.entries()) {
    test(`${route.path}: a spot every two seconds for a minute, then a spot every second, is never refused; past the cap is`, async () => {
        const handler = await handlerOf(route);
        const address = `203.0.113.${40 + index}`;
        const post = async () => {
            const res = fakeRes();
            await handler({ method: 'POST', url: route.url, headers: { 'x-real-ip': address, 'content-length': '120' }, body: {}, query: {} }, res);
            return res.statusCode;
        };
        const statuses = [];
        // Every send of one window lands in one real instant here, which is the
        // worst case for the limiter: 30 (a spot every two seconds) plus 60 (a
        // spot every second) is 90 in the window.
        for (let i = 0; i < 90; i += 1) statuses.push(await post());
        assert.equal(statuses.filter((status) => status === 429).length, 0, 'the old cap of 30 refused the 31st');
        // The cap is still a cap: the rest of the allowance passes, the next is refused.
        for (let i = 90; i < QUICK_DRILL_SENDS_PER_WINDOW; i += 1) assert.notEqual(await post(), 429);
        assert.equal(await post(), 429, 'one past the computed cap is refused');
    });

    test(`${route.path}: the cap comes from the budget module, not a generic or typed-in number`, () => {
        const caps = classifyRouteSource(route.path, read(route.path)).capsFor('POST');
        assert.ok(caps.length > 0, 'the route applies a limiter');
        assert.deepEqual([...new Set(caps.map((cap) => cap.kind))], ['budget']);
    });
}

// ── the drill's sender ─────────────────────────────────────────────────────

test('the sender never starts two sends closer together than the gap, however fast answers arrive, and drops none', async () => {
    const clock = schedulerClock();
    const lane = createDrillLane(clock);
    const sentAt = [];
    // 150 answers handed over at the same instant (far faster than any person).
    const all = [];
    for (let i = 0; i < 150; i += 1) {
        all.push(sendDrillWrite(async () => { sentAt.push(clock.now()); return accepted(); }, { lane }));
    }
    await clock.run();
    const responses = await Promise.all(all);
    assert.equal(responses.length, 150);
    assert.ok(responses.every((response) => response.status === 200), 'every answer was sent');
    const ordered = [...sentAt].sort((a, b) => a - b);
    for (let i = 1; i < ordered.length; i += 1) {
        assert.ok(ordered[i] - ordered[i - 1] >= QUICK_DRILL_MIN_SEND_GAP_MS, `send ${i} started ${ordered[i] - ordered[i - 1]} ms after the one before`);
    }
    // So no window of the limiter can hold more than the cap.
    for (const start of ordered) {
        const inWindow = ordered.filter((at) => at >= start && at < start + QUICK_DRILL_WINDOW_MS).length;
        assert.ok(inWindow <= QUICK_DRILL_RESULT_LIMIT.max, `${inWindow} sends in one window`);
    }
});

test('what the sender sends in its busiest minute passes the real limiter at the real cap', async () => {
    const clock = schedulerClock();
    const lane = createDrillLane(clock);
    const req = { url: '/api/sandbox/coach-result', headers: { 'x-real-ip': '203.0.113.77' } };
    let refused = 0;
    let inFirstWindow = 0;
    const start = clock.now();
    const all = [];
    for (let i = 0; i < 400; i += 1) {
        all.push(sendDrillWrite(async () => {
            if (clock.now() - start <= QUICK_DRILL_WINDOW_MS) {
                inFirstWindow += 1;
                if (!rateLimit(req, QUICK_DRILL_RESULT_LIMIT).ok) refused += 1;
            }
            return accepted();
        }, { lane }));
    }
    await clock.run();
    await Promise.all(all);
    assert.equal(inFirstWindow, QUICK_DRILL_SENDS_PER_WINDOW, 'the sender used the whole allowance and no more');
    assert.equal(refused, 0);
});

test('an ordinary answer is sent at once: the pace only holds an answer that arrives inside the gap', async () => {
    const clock = fakeClock();
    const lane = createDrillLane(clock);
    const sentAt = [];
    const send = async () => { sentAt.push(clock.now()); return accepted(); };
    const first = clock.now();
    await sendDrillWrite(send, { lane });
    clock.advance(2_000);
    const second = clock.now();
    await sendDrillWrite(send, { lane });
    assert.deepEqual(sentAt, [first, second]);
});

test('a refused answer waits for the time the server names and is sent once more with the same request', async () => {
    const clock = fakeClock();
    const lane = createDrillLane(clock);
    const sends = [];
    const waits = [];
    const response = await sendDrillWrite(async () => {
        sends.push(clock.now());
        return sends.length === 1 ? refusal(37) : accepted();
    }, { lane, onWait: (ms) => waits.push(ms) });
    assert.equal(response.status, 200, 'the answer was recorded, not lost');
    assert.equal(sends.length, 2);
    assert.ok(sends[1] - sends[0] >= 37_000, `sent again ${sends[1] - sends[0]} ms later, inside the refused window`);
    assert.deepEqual(waits, [37_000], 'the page is told how long the wait is');
});

test('a second refusal is given back to the page, never looped on, and the next answer joins the wait', async () => {
    const clock = fakeClock();
    const lane = createDrillLane(clock);
    const sends = [];
    const response = await sendDrillWrite(async () => { sends.push(clock.now()); return refusal(20); }, { lane });
    assert.equal(response.status, 429);
    assert.equal(sends.length, 1 + QUICK_DRILL_MAX_WAITS_PER_ANSWER);
    const refusedAt = sends.at(-1);
    const waits = [];
    const next = await sendDrillWrite(async () => { sends.push(clock.now()); return accepted(); }, { lane, onWait: (ms) => waits.push(ms) });
    assert.equal(next.status, 200);
    assert.ok(sends.at(-1) - refusedAt >= 20_000, 'nothing is sent into the refused window');
    assert.equal(waits.length, 1, 'the person is told about the wait they joined');
});

test('a drill that was restarted does not wait out a refusal for the old run', async () => {
    const clock = fakeClock();
    const lane = createDrillLane(clock);
    let sends = 0;
    const response = await sendDrillWrite(async () => { sends += 1; return refusal(30); }, { lane, shouldContinue: () => false });
    assert.equal(response.status, 429);
    assert.equal(sends, 1);
});

test('wiring: the drill sends both answers through the paced sender and shows the wait', () => {
    const drill = read('src/components/sandbox/QuickSpotDrill.jsx');
    assert.match(drill, /sendDrillWrite\(\(\) => authedFetch\('\/api\/sandbox\/coach-result'[\s\S]{0,400}lane: quickDrillResultLane/);
    assert.match(drill, /sendDrillWrite\(async \(\) => \{[\s\S]{0,700}authedFetch\('\/api\/assistant\/leaks\/drill-answer'[\s\S]{0,900}lane: quickDrillAnswerLane/);
    const calls = drill.match(/authedFetch\('\/api\/(sandbox\/coach-result|assistant\/leaks\/drill-answer)'/g) || [];
    assert.equal(calls.length, 2, 'the two calls above are the only ones: no drill answer leaves outside the paced sender');
    assert.match(drill, /refusalMessage\(waitMs, \{ retrying: true \}\)/);
    assert.match(drill, /data-testid="drill-answer-wait-notice"/);
    assert.match(drill, /response\.status === 429\) throw new Error\(describeRefusal\(response, json\)\.message\)/, 'a final refusal is a plain sentence, never the server text');
});
