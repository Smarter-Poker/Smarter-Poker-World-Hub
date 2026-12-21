// REFUSED-REQUESTS-READ-PLAINLY-EVERYWHERE-1 (2026-12-21)
//
// What people saw: the limiter's raw text "Too many requests" on pages that
// call a route with plain `fetch` and print the server's `error` / `message`.
// The plain sentence reached only callers of authedFetch.
//
// Law: the site-wide fetch patch (pages/_app.js) passes every answer of one
// of our own routes through `plainRefusals` (src/lib/refusedRequest.mjs).
//   - the limiter's generic 429 JSON comes back with the same status, the
//     same Retry-After and `retryAfter`, a plain sentence and `refused: true`;
//   - a route's own reason, a body that is not JSON, any other status and any
//     other address come back as the very same object, unread;
//   - nothing is sent again;
//   - no page code compares against, or prints, the limiter's literal text.
// Every behaviour test drives the real functions with a fake sender. No
// global, timer or process state is touched.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as refusals from '../src/lib/refusedRequest.mjs';
import { runawayResponse } from '../src/lib/requestRunawayGuard.mjs';

const { createRefusalAwareFetch, refusalMessage } = refusals;
// Read off the namespace so that, on code without the rewrite, each test
// fails by name instead of the whole file failing to load.
const plainRefusals = (...args) => {
    assert.equal(typeof refusals.plainRefusals, 'function', 'src/lib/refusedRequest.mjs exports plainRefusals');
    return refusals.plainRefusals(...args);
};

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const ORIGIN = 'https://smarter.poker';
const EM_DASH = '\u2014';
const RAW = /too many requests|rate limit exceeded/i;

// The limiter's two exact answers (src/lib/apiRateLimit.js, lines 321 and 362).
const LIMITER_BODY = (seconds) => ({ success: false, error: 'Too many requests', message: 'Rate limit exceeded. Please try again later.', retryAfter: seconds });
const DURABLE_BODY = (seconds) => ({ success: false, error: 'Too many requests', retryAfter: seconds });

function answer(status, body, headers = {}) {
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    return new Response(text, { status, headers: { 'Content-Type': typeof body === 'string' ? 'text/plain' : 'application/json; charset=utf-8', ...headers } });
}
const refusal = (seconds, body = LIMITER_BODY(seconds), headers = {}) => answer(429, body, { 'Retry-After': String(seconds), 'Cache-Control': 'private, no-store', ...headers });

// The fetch patch's own shape: send, then hand the promise to plainRefusals.
function patched(sender, calls = []) {
    return (input, init) => {
        calls.push({ input, init });
        return plainRefusals(input, sender(input, init), ORIGIN);
    };
}

function assertPlain(message) {
    assert.equal(typeof message, 'string');
    assert.ok(message.length > 0);
    assert.ok(!message.includes(EM_DASH), `no em dash: ${message}`);
    assert.ok(!RAW.test(message), `never the raw server text: ${message}`);
    for (const word of message.split(/\s+/)) assert.match(word, /^[A-Z0-9]/, `Title Case: "${word}" in "${message}"`);
}

test('the limiter generic refusal reads plainly: same status, Retry-After and retryAfter, and code gets refused: true', async () => {
    for (const body of [LIMITER_BODY(17), DURABLE_BODY(17)]) {
        const calls = [];
        const res = await patched(async () => refusal(17, body), calls)('/api/friends/request', { method: 'POST', body: '{}' });

        assert.equal(calls.length, 1, 'a refused write is sent once, never again');
        assert.equal(res.status, 429);
        assert.equal(res.ok, false);
        assert.equal(res.headers.get('Retry-After'), '17');
        assert.equal(res.headers.get('Cache-Control'), 'private, no-store');
        assert.match(res.headers.get('Content-Type'), /json/);

        const data = await res.json(); // the caller reads the body as it always did
        assert.equal(data.retryAfter, 17);
        assert.equal(data.success, false, 'every other field is kept');
        assert.equal(data.refused, true);
        assert.equal(data.error, refusalMessage(17_000));
        assert.equal(data.error, 'Slow Down A Moment. Try Again In 17 Seconds.');
        assert.equal(data.message, data.error, 'the generic second line (or none) is the sentence too');
        assertPlain(data.error);
        assertPlain(data.message);
    }
});

test('an absolute address on this origin, a URL and a Request are our routes too; the answer keeps its address', async () => {
    const send = patched(async (input) => {
        const res = refusal(5);
        Object.defineProperty(res, 'url', { value: String(input?.url ?? input) });
        return res;
    });
    for (const input of [`${ORIGIN}/api/social/feed`, new URL(`${ORIGIN}/api/social/feed`), new Request(`${ORIGIN}/api/social/feed`)]) {
        const res = await send(input);
        assert.equal(res.url, `${ORIGIN}/api/social/feed`);
        assertPlain((await res.json()).error);
    }
});

test('a route that wrote its own reason gets the very same answer back, unread', async () => {
    const own = [
        { error: 'Code Already Sent. Wait 42 Seconds.', retryAfter: 42 },
        { error: 'Too many verification codes requested. Try again in a few minutes.' },
        { error: 'rate_limited', code: 'WAIT_A_MINUTE' },
        { success: false, message: 'Rate limit exceeded. Please try again later.' }, // no generic `error`
        ['Too many requests'],
        'Too many requests',
        null,
    ];
    for (const body of own) {
        const original = refusal(42, body);
        const res = await patched(async () => original)('/api/sms/send-otp', { method: 'POST' });
        assert.equal(res, original, `untouched: ${JSON.stringify(body)}`);
        assert.equal(res.bodyUsed, false, 'the caller can still read it');
        assert.equal(await res.text(), typeof body === 'string' ? body : JSON.stringify(body));
    }
});

test('a generic error beside a route-specific second line keeps that line (the browser runaway guard answer)', async () => {
    const stopped = runawayResponse({ retryAfterMs: 30_000 });
    const res = await patched(async () => stopped)('/api/video/status');
    const data = await res.json();
    assert.equal(res.status, 429);
    assert.equal(res.headers.get('Retry-After'), '30');
    assert.equal(res.headers.get('X-Stopped-In-Browser'), 'request-runaway-guard');
    assert.equal(data.error, 'Slow Down A Moment. Try Again In 30 Seconds.');
    assert.equal(data.message, 'This Page Sent Too Many Requests. Please Wait A Moment.');
    assert.equal(data.stoppedInBrowser, true);
    assert.equal(data.retryAfter, 30);
});

test('a body that is not JSON, a stream, an oversized or broken body and any other status are never read or rebuilt', async () => {
    const cases = [
        answer(429, 'Too many requests', { 'Retry-After': '9' }),
        answer(429, '<html>Too many requests</html>', { 'Content-Type': 'text/html' }),
        answer(429, 'data: {"error":"Too many requests"}\n\n', { 'Content-Type': 'text/event-stream' }),
        new Response(JSON.stringify(LIMITER_BODY(9)), { status: 429 }), // no JSON content type
        answer(429, '{"error":"Too many requests"', { 'Content-Type': 'application/json' }), // broken
        answer(429, { error: 'Too many requests', filler: 'x'.repeat(5000) }),
        answer(200, { error: 'Too many requests' }),
        answer(503, { error: 'Too many requests' }),
        answer(401, { error: 'Unauthorized' }),
    ];
    for (const original of cases) {
        const res = await patched(async () => original)('/api/news/list');
        assert.equal(res, original);
        assert.equal(res.bodyUsed, false);
    }
});

test('addresses that are not our routes are not even looked at: the same promise comes back', () => {
    const others = [
        'https://abc.supabase.co/rest/v1/profiles',
        'https://engine.smarter.poker/api/action', // another origin, even with /api/
        '/hub/club-arena/build-info.json',
        '/_next/data/build/hub.json',
        'api/relative-without-slash',
        new URL('https://cdn.example.com/api/x'),
        undefined,
    ];
    for (const input of others) {
        const sent = Promise.resolve(refusal(3));
        assert.equal(plainRefusals(input, sent, ORIGIN), sent, String(input));
    }
    const notAPromise = { status: 429 };
    assert.equal(plainRefusals('/api/x', notAPromise, ORIGIN), notAPromise);
});

test('a failed request still fails the same way, and an answer that was already read is left alone', async () => {
    const boom = new TypeError('Failed to fetch');
    await assert.rejects(patched(async () => { throw boom; })('/api/friends/list'), (err) => err === boom);

    const used = refusal(4);
    await used.text();
    assert.equal(await patched(async () => used)('/api/friends/list'), used);
});

test('sign-in, payments, table and self-handled routes keep everything their own code reads (status, Retry-After, retryAfter)', async () => {
    for (const route of ['/api/auth/mfa/send-code', '/api/store/checkout', '/api/poker/engine/chat', '/api/messenger/send-message',
        '/api/training/record-answer', '/api/trivia/play', '/api/gto/questions', '/api/jarvis/chat', '/api/club-arena/cashier', '/api/calls/start']) {
        const res = await patched(async () => refusal(11))(route, { method: 'POST' });
        assert.equal(res.status, 429, route);
        assert.equal(res.headers.get('Retry-After'), '11', route);
        const data = await res.clone().json();
        assert.equal(data.retryAfter, 11, route);
        assert.equal(data.success, false, route);
        assert.equal(data.refused, true, route);
    }
});

test('authedFetch over the patched fetch: not rewritten twice, a write still sent once, a read still waits the named time', async () => {
    let t = 5_000;
    const sentAt = [];
    const script = [() => refusal(20), () => answer(200, { ok: true })];
    const windowFetch = patched(async () => { sentAt.push(t); return script.length > 1 ? script.shift()() : script[0](); });
    const authed = createRefusalAwareFetch(windowFetch, { now: () => t, sleep: async (ms) => { t += ms; }, notify: () => {} });

    const read1 = await authed('/api/friends/list', {});
    assert.equal(read1.status, 200);
    assert.deepEqual(sentAt, [5_000, 25_000], 'the read waited the 20 seconds the header named');

    sentAt.length = 0;
    const writes = [];
    const authedWrite = createRefusalAwareFetch(patched(async () => { writes.push(1); return refusal(8); }), { now: () => t, sleep: async (ms) => { t += ms; }, notify: () => {} });
    const res = await authedWrite('/api/friends/request', { method: 'POST', body: '{}' });
    assert.equal(writes.length, 1);
    const data = await res.json();
    assert.equal(data.error, 'Slow Down A Moment. Try Again In 8 Seconds.');
    assert.equal(data.refused, true);
    assert.equal(data.retryAfter, 8);
});

test('the table chat line reads the machine field, and still reads the raw answer before the rewrite has loaded', async () => {
    const source = read('src/hooks/useTableConnection.js');
    const body = source.match(/export function chatRefusalMessage\(reply\) \{\n([\s\S]*?)\n\}\n/);
    assert.ok(body, 'chatRefusalMessage is where it was');
    const chatRefusalMessage = new Function('reply', body[1]);

    const rewritten = await (await patched(async () => refusal(12))('/api/poker/engine/chat', { method: 'POST' })).json();
    assert.equal(chatRefusalMessage(rewritten), 'Chat Not Sent - Too Many Messages. Try Again In 12 Seconds');
    assert.equal(chatRefusalMessage(LIMITER_BODY(12)), 'Chat Not Sent - Too Many Messages. Try Again In 12 Seconds');
    assert.equal(chatRefusalMessage({ refused: true }), 'Chat Not Sent - Too Many Messages. Try Again Shortly');
    assert.equal(chatRefusalMessage({ error: 'Chat Is Off At This Table' }), 'Chat Not Sent - Chat Is Off At This Table');
});

test('wiring: the app fetch patch loads the rewrite after the page starts and passes both of its answers through it', () => {
    const app = read('pages/_app.js');
    assert.doesNotMatch(app, /^import[^\n]*refusedRequest/m, 'not a static import: pages/_app.js has a module ceiling');
    assert.match(app, /let plainRefusals = null;\s*import\('\.\.\/src\/lib\/refusedRequest\.mjs'\)\s*\.then\(\(refusals\) => \{ plainRefusals = refusals\.plainRefusals; \}\)\s*\.catch\(/);
    // Until it arrives, each answer is returned exactly as before.
    assert.match(app, /const sent = _originalFetch\.call\(window, input, init\);\s*return plainRefusals \? plainRefusals\(input, sent, window\.location\.origin\) : sent;/);
    assert.match(app, /if \(runaway\) return plainRefusals \? plainRefusals\(input, runaway, window\.location\.origin\) : runaway;/);
    assert.equal(app.match(/_originalFetch\.call\(/g)?.length, 1, 'one send per call: the patch never sends again');
    assert.equal(app.match(/plainRefusals\(input, /g)?.length, 2);

    const lib = read('src/lib/refusedRequest.mjs');
    const from = lib.indexOf('export async function readRefusalPlainly');
    const to = lib.indexOf('export async function fetchWithRefusalRetry');
    assert.ok(from > 0 && to > from, 'the rewrite sits before the retrying sender');
    const rewrite = lib.slice(from, to).replace(/\/\*\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(rewrite, /fetchImpl|\bfetch\(|setTimeout|sleep\(/, 'the rewrite sends nothing and waits for nothing');
    assert.match(rewrite, /response\.clone\(\)\.text\(\)/, 'reads a copy, never the body the caller needs');
});

// ── Source scan: no page code depends on, or prints, the limiter's text ──

const CODE = /\.(?:js|jsx|ts|tsx|mjs)$/;
function clientFiles() {
    const out = [];
    const walk = (dir) => {
        for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
            const rel = `${dir}/${entry.name}`;
            if (entry.isDirectory()) {
                if (rel === 'pages/api' || entry.name === 'node_modules' || entry.name === '__tests__') continue;
                walk(rel);
            } else if (CODE.test(entry.name) && !/\.test\.[a-z]+$/.test(entry.name)) {
                out.push(rel);
            }
        }
    };
    walk('pages');
    walk('src');
    return out;
}

// Code only: whole-line and trailing comments are not what a person sees.
function codeLines(source) {
    return source
        .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '))
        .split('\n')
        .map((line) => (/^\s*\/\//.test(line) ? '' : line.replace(/\s\/\/\s.*$/, '')));
}

// The limiter's exact text as a string literal (its own casing), which is what
// a comparison or a hand-written fallback would hold. Page copy of its own
// ("Too Many Requests. Wait A Moment And Try Again.") is Title Case and is not this.
const LIMITER_LITERAL = /(['"`])(?:Too many requests|Rate limit exceeded\. Please try again later\.)[.!]?\1/;

// Where the literal may live: the server limiter and its record, the browser
// guard that answers in the limiter's shape, and one reader that must still
// understand the raw answer before the rewrite has loaded.
const LITERAL_ALLOWED = new Map([
    ['src/lib/apiRateLimit.js', null],
    ['src/lib/rateLimitRefusals.mjs', null],
    ['src/lib/requestRunawayGuard.mjs', 1],
    ['src/hooks/useTableConnection.js', 1],
]);

test('scan: no client code compares against or prints the limiter literal text', () => {
    const offenders = [];
    const seen = new Map();
    const files = clientFiles();
    assert.ok(files.length > 2000, `the walk found only ${files.length} files`);
    for (const rel of files) {
        const lines = codeLines(read(rel));
        lines.forEach((line, index) => {
            if (!LIMITER_LITERAL.test(line)) return;
            seen.set(rel, (seen.get(rel) || 0) + 1);
            if (!LITERAL_ALLOWED.has(rel)) offenders.push(`${rel}:${index + 1}: ${line.trim().slice(0, 120)}`);
        });
    }
    assert.deepEqual(offenders, [], 'read `refused === true` / `status === 429` and show describeRefusal(res, data).message instead:\n' + offenders.join('\n'));
    for (const [rel, most] of LITERAL_ALLOWED) {
        if (most !== null) assert.ok((seen.get(rel) || 0) <= most, `${rel} may hold the literal ${most} time(s), found ${seen.get(rel)}`);
    }
    // The one reader kept for the moment before the rewrite loads reads the machine field first.
    assert.match(read('src/hooks/useTableConnection.js'), /reply\?\.refused === true \|\| reply\?\.error === 'Too many requests'/);
});

// Code that decides something from refusal WORDS in a message. After the
// rewrite the words are the plain sentence, so a new matcher of this kind
// would silently stop matching. Each one here was read: its input is not a
// rewritten /api/ answer, or its fallback is the sentence itself.
const WORD_MATCHERS_ALLOWED = new Set([
    'src/lib/auth/sdk.js', // Supabase Auth SDK error text, not an /api/ answer
    'pages/auth/login.js', // Supabase Auth SDK error text, not an /api/ answer
    'pages/hub/personal-assistant/leaks.js', // falls through to showing the sentence
    'src/lib/expectedAuthRejections.mjs', // Supabase Auth "email/sms rate limit exceeded"
]);
const WORD_MATCHER = /(?:includes|startsWith|indexOf|search|match)\(\s*['"`][^'"`\n]*(?:too many|rate limit)|\/[^/\n]*(?:too.{0,3}many|rate\.\?limit|rate limit)[^/\n]*\/[a-z]*\.test\(/i;

test('scan: no new client code decides from the refusal wording instead of the status or `refused`', () => {
    const offenders = [];
    for (const rel of clientFiles()) {
        if (WORD_MATCHERS_ALLOWED.has(rel)) continue;
        codeLines(read(rel)).forEach((line, index) => {
            if (WORD_MATCHER.test(line)) offenders.push(`${rel}:${index + 1}: ${line.trim().slice(0, 120)}`);
        });
    }
    assert.deepEqual(offenders, [], 'decide from `res.status === 429` or `data.refused === true`:\n' + offenders.join('\n'));
    for (const rel of WORD_MATCHERS_ALLOWED) {
        assert.ok(codeLines(read(rel)).some((line) => WORD_MATCHER.test(line)), `${rel} no longer matches on wording: remove it from the allowlist`);
    }
});
