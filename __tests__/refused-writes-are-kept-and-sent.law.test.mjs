// REFUSED-WRITES-ARE-KEPT-AND-SENT-1, REFUSED-RETRIES-WAIT-FOR-THE-SERVER-1,
// PROMO-CHECK-LOCKOUT-1 (2026-12-21)
//
// What people saw:
//   1. A live comment or a club post comment refused with "Too many requests"
//      disappeared: the box was cleared before the send and nothing gave the
//      text back. Posts, reviews, notes and profile saves showed an error and
//      the person had to press again, usually inside the refused minute.
//   2. Three client helpers retried a refusal 250 ms to 2.5 s later, inside the
//      60-second window the server had just refused, so every retry was
//      refused too.
//   3. The sign-up promo check said "Try Again In A Few Minutes" with no
//      number and checked again on every edit while locked out.
//
// Law:
//   - a typed write whose route refuses only before it writes is sent again by
//     itself after the wait the server NAMED, bounded, and a page keeps the
//     text until the write is stored;
//   - no client code retries a 429 on its own timer without the server's wait;
//   - a promo lockout names its wait and sends nothing while it holds.
// Every behaviour test drives the real module with fakes passed in; nothing
// changes process state at import time.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// A namespace import, so each test names what is missing instead of the whole file failing to load.
import * as refused from '../src/lib/refusedRequest.mjs';

const { createRefusalAwareFetch, readRefusalPlainly } = refused;
const sendKeptWrite = (...args) => refused.sendKeptWrite(...args);
const keptWriteFailure = (...args) => refused.keptWriteFailure(...args);

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function refusal(seconds, body) {
    const headers = { 'Content-Type': 'application/json' };
    if (seconds !== null) headers['Retry-After'] = String(seconds);
    return new Response(JSON.stringify(body ?? { error: 'Too many requests', ...(seconds !== null ? { retryAfter: seconds } : {}) }), { status: 429, headers });
}
const stored = () => new Response(JSON.stringify({ success: true }), { status: 201, headers: { 'Content-Type': 'application/json' } });

function harness(script) {
    let t = 5_000_000;
    const calls = [];
    const clock = { now: () => t, sleep: async (ms) => { t += ms; } };
    const sender = async (input, init) => {
        calls.push({ at: t, input, init });
        const next = script.length > 1 ? script.shift() : script[0];
        return typeof next === 'function' ? next() : next;
    };
    return { calls, clock, sender };
}

const post = (text) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: text }) });

// ── 1. A refused typed write is kept and sent ──────────────────────────────

test('a refused comment waits exactly the named time, goes again with the same text, and says Sending', async () => {
    const h = harness([() => refusal(12), stored]);
    const notices = [];
    const res = await sendKeptWrite('/api/social/interactions', post('nice hand'), {
        fetchImpl: h.sender, ...h.clock, onSending: (n) => notices.push(n), notify: null,
    });
    assert.equal(res.status, 201);
    assert.equal(h.calls.length, 2);
    assert.equal(h.calls[1].at - h.calls[0].at, 12_000, 'nothing leaves inside the refused window');
    assert.equal(h.calls[1].init.body, h.calls[0].init.body, 'the same typed text is sent');
    assert.ok(!('refusalRetry' in h.calls[0].init) && !('onRefusalWait' in h.calls[0].init), 'markers never reach fetch');
    assert.equal(notices.length, 1);
    assert.match(notices[0].message, /^Sending\.\.\. /);
    assert.doesNotMatch(notices[0].message, /\u2014|too many requests/i);
});

test('a refusal that names no wait, or a wait over a minute, is never sent again by itself', async () => {
    for (const seconds of [null, 900]) {
        const h = harness([() => refusal(seconds), stored]);
        const res = await sendKeptWrite('/api/x', post('a'), { fetchImpl: h.sender, ...h.clock, notify: null });
        assert.equal(res.status, 429, `retryAfter ${seconds}`);
        assert.equal(h.calls.length, 1, `retryAfter ${seconds}: one send only`);
    }
    const h = harness([() => refusal(900)]);
    const res = await sendKeptWrite('/api/x', post('a'), { fetchImpl: h.sender, ...h.clock, notify: null });
    assert.equal(await keptWriteFailure(res, 'fallback'), 'Slow Down A Moment. Try Again In About 15 Minutes.');
    // A route's own reason with no named wait (a daily review limit) is kept as written.
    const own = refusal(null, { success: false, error: 'Too many reviews today, please try again tomorrow' });
    assert.equal(await keptWriteFailure(own, 'Too many reviews today, please try again tomorrow'), 'Too many reviews today, please try again tomorrow');
});

test('the waits are bounded', async () => {
    const h = harness([() => refusal(5)]);
    const res = await sendKeptWrite('/api/x', post('a'), { fetchImpl: h.sender, ...h.clock, notify: null });
    assert.equal(res.status, 429);
    assert.equal(refused.KEPT_WRITE_MAX_WAITS, 3);
    assert.equal(h.calls.length, refused.KEPT_WRITE_MAX_WAITS + 1);
});

test('authedFetch callers opt in with refusalRetry unsent; a plain write is still never re-sent', async () => {
    const kept = harness([() => refusal(3), stored]);
    const keptFetch = createRefusalAwareFetch(kept.sender, { ...kept.clock, notify: null });
    assert.equal((await keptFetch('/api/social/interactions', { ...post('a'), refusalRetry: 'unsent' })).status, 201);
    assert.equal(kept.calls.length, 2);

    const plain = harness([() => refusal(3), stored]);
    const plainFetch = createRefusalAwareFetch(plain.sender, { ...plain.clock, notify: null });
    assert.equal((await plainFetch('/api/social/interactions', post('a'))).status, 429);
    assert.equal(plain.calls.length, 1, 'rule 8: shared code never re-sends a write the caller did not mark');
});

test('a refusal already rewritten by the site-wide fetch patch is still kept and sent', async () => {
    const h = harness([async () => readRefusalPlainly(refusal(4)), stored]);
    const res = await sendKeptWrite('/api/x', post('a'), { fetchImpl: h.sender, ...h.clock, notify: null });
    assert.equal(res.status, 201);
    assert.equal(h.calls.length, 2);
});

// ── Wiring: every kept write goes to a route that refuses before it writes ──

const WRITE = /\.(?:insert|upsert|update)\(\s*[{[A-Za-z_]|\.rpc\(\s*['"`]|\.delete\(\s*\)/g;
const REFUSE = /applyRateLimit\(|applyDurableRateLimit\(|durableRateLimitAllows\(|status\(429\)/g;

// Reviewed: a later refusal that belongs to another method than the kept write.
const ROUTE_EXCEPTIONS = Object.freeze({
    'pages/api/poker/reviews.js': { methods: ['POST'], why: 'POST refuses at its limiter and its daily 429 before its insert; the later limiter guards only PATCH votes, after the DELETE branch' },
});

function routeFile(route) {
    for (const rel of [`pages${route}.js`, `pages${route}/index.js`]) if (fs.existsSync(path.join(ROOT, rel))) return rel;
    return null;
}

function refusesOnlyBeforeWriting(rel) {
    const s = read(rel);
    const writes = [...s.matchAll(WRITE)].map((m) => m.index);
    const refusals = [...s.matchAll(REFUSE)].map((m) => m.index);
    return refusals.length > 0 && (writes.length === 0 || Math.max(...refusals) < Math.min(...writes));
}

function clientFiles(dir, out = []) {
    for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
        const rel = `${dir}/${e.name}`;
        if (e.isDirectory()) {
            if (['node_modules', 'api'].includes(e.name) && (e.name !== 'api' || dir === 'pages')) continue;
            clientFiles(rel, out);
        } else if (/\.(jsx?|mjs|tsx?)$/.test(e.name)) out.push(rel);
    }
    return out;
}

function keptWriteCalls() {
    const calls = [];
    for (const rel of [...clientFiles('src'), ...clientFiles('pages')]) {
        if (rel === 'src/lib/refusedRequest.mjs') continue;
        const s = read(rel);
        for (const m of s.matchAll(/sendKeptWrite\(\s*['"`](\/api\/[^'"`?$]+)/g)) {
            const method = /method:\s*['"](\w+)['"]/.exec(s.slice(m.index, m.index + 600))?.[1] || 'GET';
            calls.push({ rel, route: m[1], method });
        }
        for (const m of s.matchAll(/refusalRetry:\s*['"]unsent['"]/g)) {
            const before = s.slice(Math.max(0, m.index - 900), m.index);
            const route = [...before.matchAll(/(?:authedFetch|fetch)\(\s*['"`](\/api\/[^'"`?$]+)/g)].pop()?.[1];
            const method = [...before.matchAll(/method:\s*['"](\w+)['"]/g)].pop()?.[1] || 'GET';
            calls.push({ rel, route: route || null, method });
        }
    }
    return calls;
}

test('every kept write names a route in this repository that refuses only before it writes', () => {
    const calls = keptWriteCalls();
    assert.ok(calls.length >= 15, `kept writes found: ${calls.length}`);
    const usedExceptions = new Set();
    for (const call of calls) {
        assert.ok(call.route, `${call.rel}: refusalRetry 'unsent' must sit in a call to a literal /api/ path`);
        const file = routeFile(call.route);
        assert.ok(file, `${call.rel}: ${call.route} is not a route of this repository, so its refusal order cannot be checked`);
        if (refusesOnlyBeforeWriting(file)) continue;
        const exception = ROUTE_EXCEPTIONS[file];
        assert.ok(exception, `${call.rel}: ${file} can answer 429 after it has written; a refusal there does not prove nothing was stored`);
        assert.ok(exception.methods.includes(call.method), `${call.rel}: ${call.method} ${call.route} is outside the reviewed exception`);
        usedExceptions.add(file);
    }
    for (const file of Object.keys(ROUTE_EXCEPTIONS)) {
        assert.ok(!refusesOnlyBeforeWriting(file), `${file}: the exception is no longer needed; delete it`);
        assert.ok(usedExceptions.has(file), `${file}: no kept write uses this exception; delete it`);
    }
});

test('the surfaces that lost or bounced typed text send it as a kept write', () => {
    const expected = {
        'src/components/social/LiveStreamViewer.jsx': ['/api/live/comment'],
        'src/components/social/GoLiveModal.jsx': ['/api/live/comment'],
        'pages/hub/lives.js': ['/api/live/comment', '/api/social/interactions'],
        'pages/club/[id].js': ['/api/social/interactions', '/api/social/pages/posts', '/api/social/pages/reviews'],
        'pages/hub/user/[username].js': ['/api/social/interactions'],
        'pages/hub/social-pages/[pageId].js': ['/api/social/pages/posts', '/api/social/pages/reviews'],
        'pages/hub/social-media/index.js': ['/api/social/pages/posts'],
        'src/components/social/SharedPostCreator.jsx': ['/api/social/pages/posts'],
        'src/components/social/ClubPageDashboard.jsx': ['/api/social/pages/posts'],
        'src/components/poker-near-me/VenueReviews.jsx': ['/api/poker/reviews'],
        'src/components/poker/VenueReviews.js': ['/api/poker/reviews'],
        'src/components/poker/PlayerNotes.js': ['/api/poker/player-notes'],
        'src/components/poker/PlayerNoteModal.jsx': ['/api/club-arena/player-notes'],
        'src/components/gates/SocialProfileCompletionGate.jsx': ['/api/profile/complete-social'],
    };
    const calls = keptWriteCalls();
    for (const [rel, routes] of Object.entries(expected)) {
        for (const route of routes) {
            assert.ok(calls.some((c) => c.rel === rel && c.route === route), `${rel} sends ${route} as a kept write`);
        }
    }
});

test('a cleared comment box is given back when the comment did not go', () => {
    for (const rel of ['src/components/social/LiveStreamViewer.jsx', 'src/components/social/GoLiveModal.jsx']) {
        const s = read(rel);
        assert.ok((s.match(/setCommentInput\(\(current\) => current \|\| text\)/g) || []).length >= 2, `${rel}: both failure paths give the text back`);
    }
    const club = read('pages/club/[id].js');
    assert.match(club, /const stored = await onComment\?\.\(post\.id, sent\);\s*if \(stored\) setCommentText/, 'the club post card clears only a stored comment');
    assert.match(club, /async function handleComment[\s\S]*?return true;[\s\S]*?return false;\s*\}/, 'handleComment reports whether the comment was stored');
});

test('the live comment slow mode names its wait, so a kept comment goes when it allows', () => {
    const s = read('pages/api/live/comment.js');
    assert.match(s, /res\.setHeader\('Retry-After', String\(waitSecs\)\);\s*return res\.status\(429\)\.json\(\{[\s\S]*?retryAfter: waitSecs/);
});

test('a refused check (429) does not lock a club chat idempotency key for five minutes', async () => {
    const { checkIdempotency } = await import('../src/lib/club-arena/idempotency.js');
    const key = `kept-write-law-${Date.now()}`;
    const reply = () => {
        const res = { statusCode: 200, body: null, headers: {}, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
        return res;
    };
    const req = { headers: { 'x-idempotency-key': key } };
    const first = reply();
    assert.equal(checkIdempotency(req, first), false);
    first.status(429).json({ error: 'Too many requests', retryAfter: 5 });
    const second = reply();
    assert.equal(checkIdempotency(req, second), false, 'the same message may go again after the wait');
});

// ── 2. Nobody retries a refusal on their own timer ─────────────────────────

test('no client code retries a 429 without the wait the server named', async () => {
    const { scan } = await import('../scripts/ci/hand-rolled-refusal-retry-scan.mjs');
    const { offenders, stale } = scan(ROOT);
    assert.deepEqual(offenders, [], 'route these through fetchWithRefusalRetry or read Retry-After');
    assert.deepEqual(stale, [], 'allowlist entries that no longer match must be deleted');
});

test('the Poker Near Me lobby read waits the named time before asking again', async (t) => {
    const { fetchWithRetry } = await import('../src/components/poker-near-me/lobby/PnmApiCache.js');
    const original = globalThis.fetch;
    t.after(() => { globalThis.fetch = original; });
    const sent = [];
    const answers = [() => refusal(1), () => new Response('{"ok":true}', { status: 200, headers: { 'Content-Type': 'application/json' } })];
    globalThis.fetch = async () => { sent.push(Date.now()); return answers.shift()(); };
    assert.deepEqual(await fetchWithRetry('/api/poker/venues?lat=1&lng=1'), { ok: true });
    assert.equal(sent.length, 2);
    assert.ok(sent[1] - sent[0] >= 950, `asked again after ${sent[1] - sent[0]} ms; the server said 1000`);
});

test('a refused read receipt waits the named time, and a long wait ends the retries', async (t) => {
    // The wait is a deadline minus now: a real clock ticking between the two reads 16,999 and fails the gate.
    const now = Date.now();
    t.mock.method(Date, 'now', () => now);
    const { persistReadWithRetry } = await import('../src/lib/messengerReadRetry.mjs');
    const waits = [];
    let calls = 0;
    const result = await persistReadWithRetry(async () => { calls += 1; throw Object.assign(new Error('x'), { status: 429, retryAfter: 17 }); }, { wait: async (ms) => { waits.push(ms); } });
    assert.equal(result.ok, false);
    assert.deepEqual(waits, [17_000, 17_000]);
    calls = 0;
    await persistReadWithRetry(async () => { calls += 1; throw Object.assign(new Error('x'), { status: 429, retryAfter: 3600 }); }, { wait: async () => {} });
    assert.equal(calls, 1, 'an hourly wait is not retried');
});

test('the Supabase retry helper does not retry a refusal 500 ms later', async () => {
    const { withRetry, isRetryable } = await import('../src/lib/supabaseRetry.js');
    assert.equal(isRetryable({ status: 429 }), false);
    let calls = 0;
    await withRetry(async () => { calls += 1; return { data: null, error: { status: 429, message: 'refused' } }; }, { baseDelay: 1 });
    assert.equal(calls, 1);
});

test('a refused venue offerings read is not asked again by the next card inside the window', async () => {
    const { fetchVenueOfferings } = await import('../src/lib/poker-near-me/venueOfferings.mjs');
    let calls = 0;
    const fetchImpl = async () => { calls += 1; return refusal(30); };
    const id = String(900_000_000 + (Date.now() % 1_000_000));
    await fetchVenueOfferings(id, fetchImpl);
    await fetchVenueOfferings(id, fetchImpl);
    assert.equal(calls, 1);
});

// ── 3. The promo check after a lockout ─────────────────────────────────────

test('a promo lockout names its wait, holds every check while it lasts, and then opens', async () => {
    const { createPromoCheckLockout } = await import('../src/lib/promo/promoCheckLockout.mjs');
    let t = 1_000_000;
    const lockout = createPromoCheckLockout({ now: () => t });
    const body = { valid: false, error: 'Too Many Wrong Codes From This Network. Try Again In A Few Minutes.', retryAfter: 900 };
    const message = lockout.refuse(refusal(900, body), body);
    assert.equal(message, 'Too Many Promo Code Checks From This Network. Try Again In About 15 Minutes.');
    assert.equal(lockout.isLocked(), true);
    t += 10 * 60_000;
    assert.equal(lockout.message(), 'Too Many Promo Code Checks From This Network. Try Again In About 5 Minutes.');
    t += 5 * 60_000;
    assert.equal(lockout.isLocked(), false);
    assert.equal(lockout.message(), '');
    assert.equal(lockout.refuse(new Response('{}', { status: 404 })), '', 'a wrong code is not a lockout');
});

test('the sign-up form sends no promo check while locked out and shows the lockout sentence', () => {
    const s = read('pages/auth/signup.js');
    const effect = s.slice(s.indexOf('const lockout = promoLockoutRef.current;'), s.indexOf('}, [formData.promoCode, promoRecheck]);'));
    assert.ok(effect.length > 0, 'the promo effect reads the lockout');
    const locked = effect.indexOf('if (lockout.isLocked())');
    assert.ok(locked > -1 && locked < effect.indexOf("fetch('/api/promo/validate-promo-code'"), 'the lockout is checked before any request');
    assert.match(effect, /if \(res\.status === 429\) \{\s*\/\/[^\n]*\n\s*setPromoError\(lockout\.refuse\(res, result\)\);/);
});
