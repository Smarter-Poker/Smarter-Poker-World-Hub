// REFUSED-REQUESTS-EXPLAIN-AND-RETRY-1 (2026-12-21)
//
// What people saw: the raw server text "Too many requests" and no retry.
// Law: the shared client transport (authedFetch) answers a 429 in one place.
//   - a read waits exactly as long as the server named, then is sent again;
//   - a write is never sent a second time on its own;
//   - the waits are bounded;
//   - no request leaves inside the refused window;
//   - the person reads a plain Title Case sentence, never the server's text.
// Every test drives the real module with a fake sender and a fake clock that
// are passed in. No global timer or process state is touched.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    REFUSAL_MAX_WAITS,
    REFUSAL_SELF_HANDLED_PREFIXES,
    createRefusalAwareFetch,
    describeRefusal,
    fetchWithRefusalRetry,
    isReplaySafe,
    onRefusalNotice,
    refusalMessage,
} from '../src/lib/refusedRequest.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const EM_DASH = '\u2014';
const RAW = /too many requests/i;

// The limiter's exact answer (src/lib/apiRateLimit.js).
function refusal(seconds, body = { error: 'Too many requests', retryAfter: seconds }) {
    return new Response(JSON.stringify(body), {
        status: 429,
        headers: { 'Content-Type': 'application/json', 'Retry-After': String(seconds) },
    });
}
const served = (body = { ok: true }) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });

// A clock that only moves when something sleeps, and a sender that records
// when each request left and answers from a script.
function harness(script) {
    let t = 1_000_000;
    const calls = [];
    const clock = {
        now: () => t,
        sleep: async (ms) => { t += ms; },
    };
    const sender = async (input, init) => {
        calls.push({ at: t, input, init });
        const next = script.length > 1 ? script.shift() : script[0];
        return typeof next === 'function' ? next() : next;
    };
    return { calls, clock, sender, advance: (ms) => { t += ms; } };
}

function assertPlain(message) {
    assert.equal(typeof message, 'string');
    assert.ok(message.length > 0);
    assert.ok(!message.includes(EM_DASH), `no em dash: ${message}`);
    assert.ok(!RAW.test(message), `never the raw server text: ${message}`);
    for (const word of message.split(/\s+/)) {
        assert.match(word, /^[A-Z0-9]/, `Title Case, every word: "${word}" in "${message}"`);
    }
}

test('a refused read waits the named time, then is sent again and served', async () => {
    const h = harness([() => refusal(20), () => served({ rows: 3 })]);
    const notices = [];
    const authed = createRefusalAwareFetch(h.sender, { ...h.clock, notify: (n) => notices.push(n) });

    const response = await authed('/api/social/feed?page=1', {});

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { rows: 3 });
    assert.equal(h.calls.length, 2, 'one refused send and one retry');
    assert.ok(h.calls[1].at - h.calls[0].at >= 20_000, 'the retry never leaves inside the refused window');
    assert.equal(notices.length, 1);
    assert.equal(notices[0].message, 'Slow Down A Moment. Retrying In 20 Seconds.');
    assert.equal(notices[0].waitMs, 20_000);
    assertPlain(notices[0].message);
});

test('a refused write is never sent a second time; it comes back with a plain sentence and the wait', async () => {
    const h = harness([() => refusal(20)]);
    const notices = [];
    const authed = createRefusalAwareFetch(h.sender, { ...h.clock, notify: (n) => notices.push(n) });

    const response = await authed('/api/store/checkout', { method: 'POST', body: JSON.stringify({ sku: 'x' }) });

    assert.equal(h.calls.length, 1, 'a write that may have executed is not replayed');
    assert.equal(response.status, 429, 'the refusal is still a refusal');
    assert.equal(response.headers.get('Retry-After'), '20');
    const body = await response.json();
    assert.equal(body.retryAfter, 20);
    assert.equal(body.refused, true);
    assert.equal(body.error, 'Slow Down A Moment. Try Again In 20 Seconds.');
    assertPlain(body.error);
    assert.equal(notices.length, 0, 'nothing is "retrying", so nothing says so');
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
        assert.equal(isReplaySafe('/api/x', { method }), false, `${method} is not replayed`);
    }
});

test('a write the caller marks safe (the server deduplicates it) is retried, with the same body, after the wait', async () => {
    const h = harness([() => refusal(7), () => served()]);
    const authed = createRefusalAwareFetch(h.sender, { ...h.clock, notify: () => {} });
    const sent = JSON.stringify({ requestId: 'r-1', text: 'hi' });

    const response = await authed('/api/live-help/message', { method: 'POST', body: sent, refusalRetry: 'safe' });

    assert.equal(response.status, 200);
    assert.equal(h.calls.length, 2);
    assert.equal(h.calls[1].init.body, sent);
    assert.ok(h.calls[1].at - h.calls[0].at >= 7_000);
    assert.ok(!('refusalRetry' in h.calls[0].init), 'the marker never reaches fetch');
    assert.equal(isReplaySafe('/api/x', { method: 'POST', refusalRetry: 'safe', body: { getReader() {} } }), false, 'a stream body cannot be sent twice');
});

test('the waits are bounded: a route that keeps refusing is asked 1 + maxWaits times, then the refusal is returned', async () => {
    const h = harness([() => refusal(30)]);
    const authed = createRefusalAwareFetch(h.sender, { ...h.clock, notify: () => {} });

    const response = await authed('/api/news/latest', {});

    assert.equal(REFUSAL_MAX_WAITS, 2);
    assert.equal(h.calls.length, 1 + REFUSAL_MAX_WAITS);
    for (let i = 1; i < h.calls.length; i += 1) {
        assert.ok(h.calls[i].at - h.calls[i - 1].at >= 30_000, `send ${i + 1} waited out the window`);
    }
    assert.equal(response.status, 429);
    assertPlain((await response.json()).error);

    const h0 = harness([() => refusal(30)]);
    const once = await fetchWithRefusalRetry(h0.sender, '/api/news/latest', {}, { ...h0.clock, maxWaits: 0 });
    assert.equal(h0.calls.length, 1);
    assert.equal(once.status, 429);
});

test('reads of one refused route wait together: a later read does not ask the server inside the window, and one notice is shown', async () => {
    const h = harness([() => refusal(15), () => served(), () => served()]);
    const notices = [];
    let second;
    const authed = createRefusalAwareFetch(h.sender, {
        ...h.clock,
        notify: (n) => {
            notices.push(n);
            // A second read of the same route starts while the window is closed.
            second = authed('/api/friends/list?tab=online', {});
        },
    });

    const a = await authed('/api/friends/list', {});
    const b = await second;

    assert.equal(a.status, 200);
    assert.equal(b.status, 200);
    assert.equal(h.calls.length, 3, 'the second read was sent once, not refused first');
    const refusedAt = h.calls[0].at;
    for (const call of h.calls.slice(1)) {
        assert.ok(call.at - refusedAt >= 15_000, 'no send between the refusal and the end of its window');
    }
    assert.equal(notices.length, 1, 'one notice for one refused window');
});

test('a caller that leaves the page stops the wait', async () => {
    let t = 0;
    const calls = [];
    const controller = new AbortController();
    const authed = createRefusalAwareFetch(async () => { calls.push(t); return refusal(40); }, {
        now: () => t,
        sleep: () => new Promise(() => {}), // never finishes on its own
        notify: () => controller.abort(),
    });

    await assert.rejects(authed('/api/notifications/list', { signal: controller.signal }), (error) => error?.name === 'AbortError');
    assert.equal(calls.length, 1);
});

test('routes whose own senders already wait out a refusal are left exactly as they were', async () => {
    assert.deepEqual([...REFUSAL_SELF_HANDLED_PREFIXES], ['/api/training/', '/api/gto/', '/api/jarvis/', '/api/messenger/', '/api/trivia/']);
    for (const url of ['/api/training/record-question', '/api/messenger/continuity', '/api/trivia/session-answer', '/api/gto/solve', '/api/jarvis/ask']) {
        const h = harness([() => refusal(20)]);
        const authed = createRefusalAwareFetch(h.sender, { ...h.clock, notify: () => assert.fail('no notice') });
        const response = await authed(url, {});
        assert.equal(h.calls.length, 1, `${url} is sent once`);
        assert.deepEqual(await response.json(), { error: 'Too many requests', retryAfter: 20 }, `${url} answer untouched`);
    }
});

test('a route that wrote its own reason keeps it; only the limiter generic text is replaced', async () => {
    const own = { error: 'A Code Was Already Sent. Check Your Phone.', retryAfter: 45, alreadySent: true };
    const h = harness([() => refusal(45, own)]);
    const authed = createRefusalAwareFetch(h.sender, { ...h.clock, notify: () => {} });
    const response = await authed('/api/sms/send-otp', { method: 'POST', body: '{}' });
    assert.deepEqual(await response.json(), own);

    const html = harness([() => new Response('<html>busy</html>', { status: 429, headers: { 'Retry-After': '3' } })]);
    const plain = await createRefusalAwareFetch(html.sender, { ...html.clock, notify: () => {} })('/api/x', { method: 'POST' });
    assert.equal(await plain.text(), '<html>busy</html>');
});

test('describeRefusal: a response or an error becomes { refused, waitMs, message }', () => {
    const fromResponse = describeRefusal(refusal(20), { error: 'Too many requests', retryAfter: 20 });
    assert.deepEqual(fromResponse, { refused: true, waitMs: 20_000, statedMs: 20_000, message: 'Slow Down A Moment. Try Again In 20 Seconds.' });

    const error = Object.assign(new Error('HTTP 429'), { status: 429, retryAfter: 1 });
    const fromError = describeRefusal(error, null, { retrying: true });
    assert.deepEqual(fromError, { refused: true, waitMs: 1_000, statedMs: 1_000, message: 'Slow Down A Moment. Retrying In 1 Second.' });

    assert.deepEqual(describeRefusal(served()), { refused: false, waitMs: 0, message: '' });
    assert.deepEqual(describeRefusal(new Error('offline')), { refused: false, waitMs: 0, message: '' });

    for (const ms of [0, 1, 999, 1_000, 1_001, 20_000, 60_000]) {
        assertPlain(refusalMessage(ms));
        assertPlain(refusalMessage(ms, { retrying: true }));
    }
});

test('the default notice reaches a subscribed presenter, and a broken presenter never breaks the request', async () => {
    const seen = [];
    const stopBroken = onRefusalNotice(() => { throw new Error('presenter broke'); });
    const stop = onRefusalNotice((notice) => seen.push(notice.message));
    try {
        const h = harness([() => refusal(5), () => served()]);
        const response = await createRefusalAwareFetch(h.sender, h.clock)('/api/rewards/summary', {});
        assert.equal(response.status, 200);
        assert.deepEqual(seen, ['Slow Down A Moment. Retrying In 5 Seconds.']);
    } finally {
        stop();
        stopBroken();
    }
});

test('wiring: authedFetch (both twins) sends through the refusal-aware wrapper, and the site-wide toast shows the notice', () => {
    for (const file of ['src/lib/authUtils.js', 'src/lib/authUtils.ts']) {
        const source = read(file);
        assert.match(source, /import \{ createRefusalAwareFetch \} from '\.\/refusedRequest\.mjs';/, `${file} imports the wrapper`);
        assert.match(source, /createRefusalAwareFetch\(\(url[^)]*\) => performAuthedFetch\(url, options\)\)/, `${file} wraps its inner transport`);
        const body = source.slice(source.indexOf('export async function authedFetch('));
        const fn = body.slice(0, body.indexOf('\n}\n'));
        assert.match(fn, /return refusalAwareAuthedFetch\(url, options\);/, `${file} authedFetch uses it`);
        assert.ok(!/return performAuthedFetch\(url, options\);/.test(fn), `${file} authedFetch has no path around it`);
    }
    const container = read('src/components/ui/ToastContainer.js');
    assert.match(container, /onRefusalNotice\(/);
    assert.match(container, /toast\.info\(message/);
    assert.match(read('pages/_app.js'), /<ToastContainer \/>/, 'the presenter is mounted for every page');
});

// ── An hourly or daily cap (bug reports, email codes, newsletter, geocode) ──
// The wording used to be cut to 61 seconds whatever the server said, so a
// person refused for an hour read "Try Again In 61 Seconds", and a read was
// sent again after a minute only to be refused again.

test('a long wait is worded in minutes or hours, never as 61 seconds', () => {
    const hour = describeRefusal(refusal(3600), { error: 'Too many requests', retryAfter: 3600 });
    assert.equal(hour.message, 'Slow Down A Moment. Try Again In About 60 Minutes.');
    assert.equal(hour.statedMs, 3_600_000);
    assert.ok(hour.waitMs <= 61_000, 'the wait used for scheduling stays bounded');
    assertPlain(hour.message);

    assert.equal(refusalMessage(12 * 3600 * 1000), 'Slow Down A Moment. Try Again In About 12 Hours.');
    assert.equal(refusalMessage(15 * 60 * 1000), 'Slow Down A Moment. Try Again In About 15 Minutes.');
    assert.equal(refusalMessage(60_000), 'Slow Down A Moment. Try Again In 60 Seconds.');
    assert.equal(refusalMessage(1_000), 'Slow Down A Moment. Try Again In 1 Second.');

    const retrying = describeRefusal(refusal(3600), null, { retrying: true });
    assert.ok(!/Retrying/.test(retrying.message), 'nothing retries an hour-long wait, so it is never worded as retrying');
});

test('a read refused for an hour is not sent again after a minute; the page gets the real wait at once', async () => {
    const h = harness([() => refusal(3600)]);
    const notices = [];
    const authed = createRefusalAwareFetch(h.sender, { ...h.clock, notify: (n) => notices.push(n) });
    const response = await authed('/api/geocode/lookup', { method: 'GET' });
    assert.equal(h.calls.length, 1, 'sent once');
    assert.equal(notices.length, 0, 'no "retrying" notice');
    assert.equal(response.status, 429);
    const body = await response.json();
    assert.equal(body.error, 'Slow Down A Moment. Try Again In About 60 Minutes.');
    assert.equal(body.retryAfter, 3600, 'the server\'s own number is kept');
    assert.equal(body.refused, true);
});
