// LAW (2026-12-20): a request the rate limiter refuses is counted, reaches the
// database in bounded batches, and shows in the Daily Operations Digest.
//
// Why: the messenger showed "Too many requests" for days and nothing recorded
// it. A refusal left no trace, so the cause had to be reproduced by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { rateLimit } from '../src/lib/apiRateLimit.js';
import {
    BURST_WAIT_MS, MAX_PENDING_KEYS, MAX_ROWS, MIN_FLUSH_GAP_MS,
    flushRefusals, noteRefusal, pendingRefusals, refusalRoute, resetRefusalsForTest,
} from '../src/lib/rateLimitRefusals.mjs';
import { LIMITER_REFUSALS_ATTENTION_AT, addLimiterRefusalAttention, loadLimiterRefusals } from '../src/lib/dailyDigest/assemble.mjs';
import { limiterRefusalRows, buildHtml, buildText } from '../src/lib/dailyDigest/render.mjs';

const read = path => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const KEY = { NEXT_PUBLIC_SUPABASE_URL: 'https://db.example.test', SUPABASE_SERVICE_ROLE_KEY: 'law-fixture-key', VERCEL_ENV: 'production' };

// A fake clock and network: sleeps are collected and released by the test.
function harness({ ok = true } = {}) {
    const sent = [], sleeps = [], deferred = [];
    let now = 1_000_000, answer = ok;
    const deps = {
        env: KEY, now: () => now, defer: work => deferred.push(work),
        sleep: ms => new Promise(resolve => sleeps.push({ ms, resolve })),
        fetch: async (url, options) => { sent.push({ url, rows: JSON.parse(options.body).p_rows, headers: options.headers }); return { ok: answer, status: answer ? 200 : 503 }; },
    };
    return { deps, sent, sleeps, deferred, advance: ms => { now += ms; }, fail: () => { answer = false; }, heal: () => { answer = true; },
        release: async () => { const pending = sleeps.splice(0); pending.forEach(s => s.resolve()); await Promise.all(deferred.splice(0)); } };
}

test('a route is recorded without any id', () => {
    assert.equal(refusalRoute('/api/messenger/continuity?x=1'), '/api/messenger/continuity');
    assert.equal(refusalRoute('/api/clubs/2d1cd6c3-5700-4af9-a271-d4863fdab20d/members/42'), '/api/clubs/:id/members/:id');
    assert.equal(refusalRoute('/api/join/AbCdEfGhIjKlMnOpQrStUvWxYz0123'), '/api/join/:id');
    assert.equal(refusalRoute('durable:sign-in-device:2d1cd6c3-5700-4af9-a271-d4863fdab20d'), 'durable:sign-in-device::id');
    assert.equal(refusalRoute('/api/x/<script>'), '/api/x/script');
    assert.ok(refusalRoute('/' + 'a/'.repeat(200)).length <= 120);
});

test('five hundred refusals become one database call', async () => {
    resetRefusalsForTest();
    const h = harness();
    for (let i = 0; i < 500; i++) noteRefusal('/api/messenger/continuity', '30/60000', h.deps);
    assert.equal(h.sent.length, 0, 'nothing is sent while the request is being answered');
    assert.equal(h.sleeps.length, 1, 'one batch is scheduled, not one per refusal');
    assert.equal(h.deferred.length, 1, 'the batch is handed to the platform to finish after the response');
    await h.release();
    assert.deepEqual(h.sent.map(s => s.rows), [[{ route: '/api/messenger/continuity', cap: '30/60000', n: 500 }]]);
    assert.equal(h.sent[0].url, 'https://db.example.test/rest/v1/rpc/fn_record_rate_limit_refusals');
    assert.equal(pendingRefusals().size, 0);
});

test('one instance sends at most one batch per gap, however hard it is hit', async () => {
    resetRefusalsForTest();
    const h = harness();
    noteRefusal('/api/a', '30/60000', h.deps);
    assert.equal(h.sleeps[0].ms, BURST_WAIT_MS, 'the first refusal after a quiet spell waits only for the burst to finish');
    await h.release();
    h.advance(1000);
    noteRefusal('/api/a', '30/60000', h.deps);
    assert.equal(h.sleeps[0].ms, MIN_FLUSH_GAP_MS - 1000, 'the next batch waits out the gap');
    await h.release();
    assert.equal(h.sent.length, 2);
});

test('a failed send is kept and added to the next batch', async () => {
    resetRefusalsForTest();
    const h = harness();
    h.fail();
    noteRefusal('/api/a', '30/60000', h.deps); noteRefusal('/api/a', '30/60000', h.deps);
    await h.release();
    assert.deepEqual([...pendingRefusals()], [['/api/a 30/60000', 2]]);
    h.heal(); h.advance(MIN_FLUSH_GAP_MS);
    noteRefusal('/api/a', '30/60000', h.deps);
    await h.release();
    assert.deepEqual(h.sent.at(-1).rows, [{ route: '/api/a', cap: '30/60000', n: 3 }]);
});

test('memory and batch size are bounded, and nothing is kept without a service key', async () => {
    resetRefusalsForTest();
    const h = harness();
    for (let i = 0; i < MAX_PENDING_KEYS + 50; i++) noteRefusal(`/api/route-${String.fromCharCode(97 + (i % 26))}${'x'.repeat(i % 7)}-${i < 26 ? '' : 'n'.repeat(1 + Math.floor(i / 26))}`, '1/1', h.deps);
    assert.ok(pendingRefusals().size <= MAX_PENDING_KEYS + 1);
    assert.ok(pendingRefusals().has('other other'), 'overflow is counted under one name, not dropped');
    assert.equal(await flushRefusals(h.deps), MAX_ROWS);
    assert.equal(h.sent[0].rows.length, MAX_ROWS);
    resetRefusalsForTest();
    noteRefusal('/api/a', '30/60000', { ...h.deps, env: {} });
    assert.equal(pendingRefusals().size, 0);
    assert.doesNotThrow(() => noteRefusal(null, null, { env: KEY, sleep: () => { throw new Error('boom'); }, defer: null }));
    resetRefusalsForTest();
});

test('the limiter counts every refusal and nothing else', () => {
    resetRefusalsForTest();
    const saved = { url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY, where: process.env.VERCEL_ENV, fetch: globalThis.fetch };
    process.env.NEXT_PUBLIC_SUPABASE_URL = KEY.NEXT_PUBLIC_SUPABASE_URL; process.env.SUPABASE_SERVICE_ROLE_KEY = KEY.SUPABASE_SERVICE_ROLE_KEY; process.env.VERCEL_ENV = 'production';
    globalThis.fetch = async () => ({ ok: true, status: 200 });
    try {
        const req = { url: '/api/law/refusal-count?secret=1', headers: { authorization: `Bearer ${'h'.repeat(40)}.refusal-law-session-0000000001`, 'x-real-ip': '198.51.100.201' } };
        for (let i = 0; i < 2; i++) assert.equal(rateLimit(req, { max: 2, windowMs: 60_000 }).ok, true);
        assert.equal(pendingRefusals().size, 0, 'an allowed request records nothing');
        for (let i = 0; i < 3; i++) assert.equal(rateLimit(req, { max: 2, windowMs: 60_000 }).ok, false);
        assert.deepEqual([...pendingRefusals()], [['/api/law/refusal-count 2/60000', 3]]);
    } finally {
        if (saved.url === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL; else process.env.NEXT_PUBLIC_SUPABASE_URL = saved.url;
        if (saved.key === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = saved.key;
        if (saved.where === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = saved.where;
        globalThis.fetch = saved.fetch; resetRefusalsForTest();
    }
    const limiter = read('src/lib/apiRateLimit.js');
    assert.match(limiter, /if \(!rep\.ok\) \{[\s\S]{0,400}noteRefusal\(req\.url, /);
    assert.match(limiter, /noteRefusal\(`durable:\$\{String\(key\)/, 'the durable limiter records its refusals too');
    assert.doesNotMatch(read('src/lib/rateLimitRefusals.mjs'), /from ['"]node:|require\(/, 'this module is in the browser build graph');
});

function fakeDb(rows, error = null) {
    const calls = [];
    const query = { select(v) { calls.push(['select', v]); return query; }, eq(k, v) { calls.push(['eq', k, v]); return query; },
        order(k, o) { calls.push(['order', k, o]); return query; }, limit(n) { calls.push(['limit', n]); return query; },
        then(resolve) { return Promise.resolve({ data: error ? null : rows, error }).then(resolve); } };
    return { calls, from(table) { calls.push(['from', table]); return query; } };
}

test('the digest reads the day, adds routes up across caps, and keeps the five busiest', async () => {
    const db = fakeDb([
        { route: '/api/messenger/continuity', cap: '30/60000', refusals: 70 }, { route: '/api/messenger/continuity', cap: '30/60000:address', refusals: 5 },
        { route: '/api/b', cap: '5/60000', refusals: 9 }, { route: '/api/c', cap: '5/60000', refusals: 8 }, { route: '/api/d', cap: '5/60000', refusals: 7 },
        { route: '/api/e', cap: '5/60000', refusals: 6 }, { route: '/api/f', cap: '5/60000', refusals: 1 }, { route: '/api/zero', cap: '5/60000', refusals: 0 },
    ]);
    const loaded = await loadLimiterRefusals(db, '2026-12-20');
    assert.deepEqual(db.calls.slice(0, 3), [['from', 'api_rate_limit_refusals'], ['select', 'route, cap, refusals'], ['eq', 'day', '2026-12-20']]);
    assert.equal(loaded.total, 106); assert.equal(loaded.route_count, 6);
    assert.deepEqual(loaded.routes.map(r => [r.route, r.refusals]), [['/api/messenger/continuity', 75], ['/api/b', 9], ['/api/c', 8], ['/api/d', 7], ['/api/e', 6]]);
    const digest = {};
    addLimiterRefusalAttention(digest, loaded);
    assert.equal(digest.attention.length, 1);
    assert.equal(digest.attention[0].rule, 'limiter_refusals_high');
    assert.match(digest.attention[0].title, /^106 requests were refused for volume \(most: \/api\/messenger\/continuity, 75\)$/);
    const rows = limiterRefusalRows(digest);
    assert.deepEqual(rows[0].slice(0, 2), ['Refused Requests', '106']);
    assert.deepEqual(rows[1], ['/api/messenger/continuity', '75', '', true]);
});

test('a quiet day shows nothing, and an unreadable table raises no false alarm', async () => {
    const quiet = {}; addLimiterRefusalAttention(quiet, await loadLimiterRefusals(fakeDb([]), '2026-12-20'));
    assert.deepEqual(limiterRefusalRows(quiet), []); assert.equal(quiet.attention, undefined);
    const below = {}; addLimiterRefusalAttention(below, { day: 'd', total: LIMITER_REFUSALS_ATTENTION_AT - 1, route_count: 1, routes: [{ route: '/api/a', refusals: LIMITER_REFUSALS_ATTENTION_AT - 1, caps: [] }] });
    assert.equal(below.attention, undefined, 'a handful of refusals is the limiter doing its job');
    const broken = {}; addLimiterRefusalAttention(broken, await loadLimiterRefusals(fakeDb(null, { message: 'relation missing' }), '2026-12-20'));
    assert.equal(broken.attention, undefined);
    assert.equal(limiterRefusalRows(broken)[0][1], 'Unavailable');
    const thrown = await loadLimiterRefusals({ from() { throw new Error('no client'); } }, '2026-12-20');
    assert.equal(thrown.error, 'no client');
    assert.deepEqual(limiterRefusalRows(null), []);
});

test('the digest is wired end to end and the table is closed to everyone but the service role', () => {
    const assemble = read('src/lib/dailyDigest/assemble.mjs');
    assert.match(assemble, /addLimiterRefusalAttention\(digest, await loadLimiterRefusals\(sb, day\)\);/);
    const render = read('src/lib/dailyDigest/render.mjs');
    assert.match(render, /body \+= limiterRefusalCard\(digest\);/);
    assert.match(render, /lines\.push\('', 'REQUESTS REFUSED FOR VOLUME'\);/);
    assert.equal(typeof buildHtml, 'function'); assert.equal(typeof buildText, 'function');
    const sql = read('supabase/migrations/20261220224302_api_rate_limit_refusals.sql');
    assert.match(sql, /alter table public\.api_rate_limit_refusals enable row level security;/);
    assert.match(sql, /revoke all on public\.api_rate_limit_refusals from public, anon, authenticated, service_role;\ngrant select on public\.api_rate_limit_refusals to service_role;/);
    assert.match(sql, /security definer\nset search_path = pg_catalog, public/);
    assert.match(sql, /revoke all on function public\.fn_record_rate_limit_refusals\(jsonb\) from public, anon, authenticated, service_role;\ngrant execute on function public\.fn_record_rate_limit_refusals\(jsonb\) to service_role;/);
    assert.doesNotMatch(sql, /^\s+(user_id|actor_id|ip|ip_address|token)\s/m, 'no column identifies a caller');
});

test('a test build or a preview deployment never records, even with the database key', async () => {
    for (const where of [undefined, 'preview', 'development']) {
        resetRefusalsForTest();
        const h = harness();
        const env = { ...KEY, VERCEL_ENV: where };
        noteRefusal('/api/trivia/rum-beacon', '30/60000', { ...h.deps, env });
        await h.release();
        assert.equal(await flushRefusals({ ...h.deps, env }), 0, `VERCEL_ENV=${where} sends nothing`);
        assert.equal(h.sent.length, 0, `VERCEL_ENV=${where} reached the database`);
    }
    resetRefusalsForTest();
});

// ── Same-hour alert (RATELIMIT-REFUSAL-ALERT-1, 2026-12-21) ─────────────────
import {
    ALERT_WINDOW_SECONDS, MAX_ALERTS_PER_BATCH, SPIKE_PER_BATCH, alertOnRefusals, alertText, alertWorthy,
} from '../src/lib/rateLimitRefusalAlert.mjs';
import { applyDurableRateLimit, durableRateLimitAllows } from '../src/lib/apiRateLimit.js';

const MAIL_ENV = { ...KEY, RESEND_API_KEY: 'law-mail-key', DAILY_DIGEST_TO: 'owner@example.test' };
function alertNet({ claim = true } = {}) {
    const calls = [];
    const fetch = async (url, options) => {
        calls.push({ url, body: JSON.parse(options.body) });
        if (url.includes('/rpc/check_rate_limit_strict')) return { ok: true, json: async () => claim };
        return { ok: true, json: async () => ({ id: 'mail-1' }) };
    };
    return { calls, fetch, mails: () => calls.filter(c => c.url.includes('api.resend.com')), claims: () => calls.filter(c => c.url.includes('check_rate_limit_strict')) };
}
const alertDeps = net => ({ env: MAIL_ENV, fetch: net.fetch, url: KEY.NEXT_PUBLIC_SUPABASE_URL, key: KEY.SUPABASE_SERVICE_ROLE_KEY });

test('only a spike or an unreadable counter is worth an email, and at most three per batch', () => {
    assert.deepEqual(alertWorthy([{ route: '/api/a', cap: '30/60000', n: SPIKE_PER_BATCH - 1 }]), []);
    assert.equal(alertWorthy([{ route: '/api/a', cap: '30/60000', n: SPIKE_PER_BATCH }]).length, 1);
    assert.equal(alertWorthy([{ route: 'unavailable:backup-code-check:mfa', cap: 'counter-unreadable', n: 1 }]).length, 1);
    const many = Array.from({ length: 9 }, (_, i) => ({ route: `/api/r${i}`, cap: '30/60000', n: SPIKE_PER_BATCH + i }));
    const picked = alertWorthy([...many, { route: 'unavailable:lead-phone-match:a', cap: 'counter-unreadable', n: 2 }]);
    assert.equal(picked.length, MAX_ALERTS_PER_BATCH);
    assert.equal(picked[0].route, 'unavailable:lead-phone-match:a', 'an unreadable counter comes first');
    assert.equal(picked[1].n, SPIKE_PER_BATCH + 8, 'then the worst spike');
});

test('the email is plain words with no em dash', () => {
    for (const row of [{ route: '/api/messenger/send-message', cap: '30/60000', n: 140 }, { route: 'unavailable:promo-redeem', cap: 'counter-unreadable', n: 1 }]) {
        const { subject, text } = alertText(row);
        assert.doesNotMatch(subject + text, /\u2014/);
        assert.ok(subject.length < 120 && text.length > 40);
    }
    assert.match(alertText({ route: '/api/x', cap: '30/60000', n: 140 }).text, /refused 140 requests to \/api\/x/);
    assert.match(alertText({ route: 'unavailable:promo-redeem', cap: 'counter-unreadable', n: 1 }).text, /refused for everyone/);
});

test('one email per route per hour: the hour is claimed in the database first', async () => {
    const row = { route: '/api/messenger/send-message', cap: '30/60000', n: 140 };
    const won = alertNet({ claim: true });
    assert.equal(await alertOnRefusals([row], alertDeps(won)), 1);
    assert.deepEqual(won.claims()[0].body, { p_key: 'refusal-alert:/api/messenger/send-message', p_limit: 1, p_window_seconds: ALERT_WINDOW_SECONDS });
    assert.equal(won.mails().length, 1);
    assert.deepEqual(won.mails()[0].body.to, ['owner@example.test']);

    const lost = alertNet({ claim: false });
    assert.equal(await alertOnRefusals([row], alertDeps(lost)), 0, 'another server already sent this hour');
    assert.equal(lost.mails().length, 0);

    const quiet = alertNet();
    assert.equal(await alertOnRefusals([{ ...row, n: 5 }], alertDeps(quiet)), 0);
    assert.equal(quiet.calls.length, 0, 'an ordinary batch costs nothing');

    const broken = { calls: [], fetch: async () => { throw new Error('network'); } };
    assert.equal(await alertOnRefusals([row], alertDeps(broken)), 0, 'a failed alert never throws into the batch');
    const noMail = alertNet();
    assert.equal(await alertOnRefusals([row], { ...alertDeps(noMail), env: KEY }), 0, 'no mail key or no recipient sends nothing');
    assert.equal(noMail.calls.length, 0);
});

test('the recorder hands every recorded batch to the alert, and only after the database took it', async () => {
    resetRefusalsForTest();
    const h = harness();
    const seen = [];
    const deps = { ...h.deps, alert: async rows => { seen.push(rows); return 0; } };
    for (let i = 0; i < 120; i++) noteRefusal('/api/a', '30/60000', deps);
    await h.release();
    assert.deepEqual(seen, [[{ route: '/api/a', cap: '30/60000', n: 120 }]]);
    resetRefusalsForTest();
    const down = harness({ ok: false });
    const unseen = [];
    noteRefusal('/api/a', '30/60000', { ...down.deps, alert: async rows => { unseen.push(rows); return 0; } });
    await down.release();
    assert.deepEqual(unseen, [], 'a batch the database refused is not alerted on; it is kept for the next one');
    resetRefusalsForTest();
});

test('a guess counter that cannot be read is recorded, with the account or address removed', async () => {
    resetRefusalsForTest();
    const saved = { url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY, where: process.env.VERCEL_ENV, fetch: globalThis.fetch };
    process.env.NEXT_PUBLIC_SUPABASE_URL = KEY.NEXT_PUBLIC_SUPABASE_URL; process.env.SUPABASE_SERVICE_ROLE_KEY = KEY.SUPABASE_SERVICE_ROLE_KEY; process.env.VERCEL_ENV = 'production';
    globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => false });
    try {
        const failing = { rpc: async () => ({ data: null, error: { message: 'connection refused' } }) };
        const throwing = { rpc: async () => { throw new Error('socket hang up'); } };
        const res = { statusCode: 0, status(code) { this.statusCode = code; return this; }, json() { return this; }, setHeader() {} };
        assert.equal(await applyDurableRateLimit(failing, res, { key: 'backup-code-check:mfa:4d1f0c1e-aaaa-bbbb-cccc-000000000001', max: 10, windowSeconds: 900 }), false);
        assert.equal(res.statusCode, 503, 'it still refuses');
        assert.equal(await durableRateLimitAllows(failing, { key: 'lead-phone-match:a:0123456789abcdef0123456789abcdef', max: 20, windowSeconds: 3600 }), false);
        assert.equal(await durableRateLimitAllows(throwing, { key: 'lead-phone-match:a:0123456789abcdef0123456789abcdef', max: 20, windowSeconds: 3600 }), false);
        assert.deepEqual([...pendingRefusals()].sort(), [
            ['unavailable:backup-code-check:mfa counter-unreadable', 1],
            ['unavailable:lead-phone-match:a counter-unreadable', 2],
        ]);
    } finally {
        for (const [name, value] of [['NEXT_PUBLIC_SUPABASE_URL', saved.url], ['SUPABASE_SERVICE_ROLE_KEY', saved.key], ['VERCEL_ENV', saved.where]]) {
            if (value === undefined) delete process.env[name]; else process.env[name] = value;
        }
        globalThis.fetch = saved.fetch; resetRefusalsForTest();
    }
});

test('the digest asks for attention at ONE unreadable counter, not at fifty', () => {
    const digest = { attention: [], needs_attention: [] };
    addLimiterRefusalAttention(digest, { day: '2026-12-21', total: 1, route_count: 1, routes: [{ route: 'unavailable:promo-redeem', refusals: 1, caps: ['counter-unreadable'] }] });
    const raised = JSON.stringify(digest);
    assert.match(raised, /limiter_refusals_high/);
    const calm = { attention: [], needs_attention: [] };
    addLimiterRefusalAttention(calm, { day: '2026-12-21', total: 3, route_count: 1, routes: [{ route: '/api/a', refusals: 3, caps: ['30/60000'] }] });
    assert.doesNotMatch(JSON.stringify(calm), /limiter_refusals_high/);
});

// ── Where a refusal came from, and route names that survive (2026-12-21) ────
import { pendingRefusalSources, refusalPage } from '../src/lib/rateLimitRefusals.mjs';

test('a long route NAME is kept; only a long run holding a digit is treated as an id', () => {
    assert.equal(refusalRoute('/api/club-arena/my-pending-chip-offer'), '/api/club-arena/my-pending-chip-offer');
    assert.equal(refusalRoute('/api/club-arena/smart-recommendations?club=1'), '/api/club-arena/smart-recommendations');
    assert.equal(refusalRoute('/api/x/eyJhbGciOiJFUzI1NiIsImtpZCI6IjEyMyJ9'), '/api/x/:id', 'a token-like run still goes');
    assert.equal(refusalRoute('/api/x/4d1f0c1e-aaaa-bbbb-cccc-000000000001/y'), '/api/x/:id/y');
    assert.equal(refusalRoute('/api/x/12345'), '/api/x/:id');
});

test('the page a refusal came from is kept without its query string or ids', () => {
    assert.equal(refusalPage('https://smarter.poker/hub/messenger?c=4d1f0c1e-aaaa-bbbb-cccc-000000000001'), '/hub/messenger');
    assert.equal(refusalPage('https://smarter.poker/hub/social-pages/4d1f0c1e-aaaa-bbbb-cccc-000000000001/manage'), '/hub/social-pages/:id/manage');
    assert.equal(refusalPage(undefined), 'unknown');
    assert.equal(refusalPage('not a url at all ://'), 'notaurlatall://'.replace(/[^A-Za-z0-9/:._[\]-]/g, ''));
});

test('each refusal is also recorded by page and signed-in state, sent in the same batch after the totals', async () => {
    resetRefusalsForTest();
    const calls = [];
    const fetch = async (url, options) => { calls.push({ url, body: JSON.parse(options.body) }); return { ok: true, status: 200, json: async () => 1 }; };
    let release;
    const deps = { env: KEY, fetch, defer: null, alert: async () => 0, sleep: () => new Promise(resolve => { release = resolve; }) };
    noteRefusal('/api/messenger/get-conversations', '120/60000', deps, { page: 'https://smarter.poker/hub/club-arena/table/123456', signedIn: true });
    noteRefusal('/api/messenger/get-conversations', '120/60000', deps, { page: 'https://smarter.poker/hub/club-arena/table/987654', signedIn: true });
    noteRefusal('/api/messenger/get-conversations', '120/60000', deps, { page: 'https://smarter.poker/hub/messenger', signedIn: false });
    noteRefusal('/api/x', '30/60000', deps);
    assert.deepEqual([...pendingRefusalSources()].sort(), [
        ['/api/messenger/get-conversations 120/60000 /hub/club-arena/table/:id in', 2],
        ['/api/messenger/get-conversations 120/60000 /hub/messenger out', 1],
    ]);
    release();
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(calls.map(c => c.url.split('/rpc/')[1]), ['fn_record_rate_limit_refusals', 'fn_record_rate_limit_refusal_sources']);
    assert.deepEqual(calls[0].body.p_rows.find(r => r.route.endsWith('get-conversations')), { route: '/api/messenger/get-conversations', cap: '120/60000', n: 3 }, 'totals are unchanged');
    assert.deepEqual(calls[1].body.p_rows, [
        { route: '/api/messenger/get-conversations', cap: '120/60000', page: '/hub/club-arena/table/:id', caller: 'in', n: 2 },
        { route: '/api/messenger/get-conversations', cap: '120/60000', page: '/hub/messenger', caller: 'out', n: 1 },
    ]);
    assert.equal(pendingRefusalSources().size, 0);
    resetRefusalsForTest();
});

test('a failed detail send never loses or delays the totals', async () => {
    resetRefusalsForTest();
    const calls = [];
    const fetch = async url => { calls.push(url); if (url.includes('refusal_sources')) throw new Error('down'); return { ok: true, status: 200, json: async () => 1 }; };
    noteRefusal('/api/a', '30/60000', { env: KEY, fetch, defer: null, alert: async () => 0, sleep: async () => {} }, { page: '/hub', signedIn: true });
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls.length, 2);
    assert.equal(pendingRefusals().size, 0, 'the totals were stored and are not sent twice');
    resetRefusalsForTest();
});

// ── Digest: where it came from, and the quarterly cap review (2026-12-21) ───
import { isCapReviewDay, loadCapReview } from '../src/lib/dailyDigest/assemble.mjs';

function reviewDb(tables) {
    return { from(name) {
        const filters = [];
        const q = {
            select() { return q; },
            eq(col, v) { filters.push(r => r[col] === v); return q; },
            in(col, vs) { filters.push(r => vs.includes(r[col])); return q; },
            gte(col, v) { filters.push(r => r[col] >= v); return q; },
            lte(col, v) { filters.push(r => r[col] <= v); return q; },
            order() { return q; },
            limit() { return Promise.resolve({ data: (tables[name] || []).filter(r => filters.every(f => f(r))), error: tables[name] ? null : { message: 'missing' } }); },
        };
        return q;
    } };
}

test('the digest says which page a route was mostly refused from and how much was signed in', async () => {
    const day = '2026-12-22';
    const sb = reviewDb({
        api_rate_limit_refusals: [{ day, route: '/api/club-arena/my-pending-chip-offer', cap: '120/60000', refusals: 119 }],
        api_rate_limit_refusal_sources: [
            { day, route: '/api/club-arena/my-pending-chip-offer', page: '/hub/club-arena/table/:id', caller: 'in', refusals: 100 },
            { day, route: '/api/club-arena/my-pending-chip-offer', page: '/hub/club-arena', caller: 'out', refusals: 19 },
        ],
    });
    const loaded = await loadLimiterRefusals(sb, day);
    assert.deepEqual(loaded.routes[0].from, { page: '/hub/club-arena/table/:id', refusals: 100, signed_in_share: 84 });
    assert.equal(loaded.review, undefined, 'no review on an ordinary day');
    const rows = limiterRefusalRows({ limiter_refusals: loaded });
    assert.match(rows[1][2], /Mostly from \/hub\/club-arena\/table\/:id \(100\); 84% signed in/);
    const noDetail = await loadLimiterRefusals(reviewDb({ api_rate_limit_refusals: [{ day, route: '/api/a', cap: '30/60000', refusals: 3 }] }), day);
    assert.equal(noDetail.routes[0].from, undefined, 'a missing detail table never breaks the totals');
    assert.equal(noDetail.total, 3);
});

test('four times a year the digest lists every route refused in the last 90 days', async () => {
    assert.deepEqual(['2027-01-01', '2027-04-01', '2027-07-01', '2027-10-01', '2027-01-02', '2027-02-01'].map(isCapReviewDay), [true, true, true, true, false, false]);
    const rows90 = [
        { day: '2026-12-30', route: '/api/a', cap: '30/60000', refusals: 40 },
        { day: '2026-12-31', route: '/api/a', cap: '30/60000', refusals: 5 },
        { day: '2026-11-15', route: '/api/b', cap: '120/60000', refusals: 500 },
        { day: '2026-09-01', route: '/api/old', cap: '30/60000', refusals: 9 },
    ];
    const review = await loadCapReview(reviewDb({ api_rate_limit_refusals: rows90 }), '2027-01-01');
    assert.equal(review.since, '2026-10-03');
    assert.deepEqual(review.routes, [
        { route: '/api/a', refusals: 45, days: 2, caps: ['30/60000'] },
        { route: '/api/b', refusals: 500, days: 1, caps: ['120/60000'] },
    ], 'most days first; older than 90 days left out');
    const loaded = await loadLimiterRefusals(reviewDb({ api_rate_limit_refusals: [...rows90, { day: '2027-01-01', route: '/api/a', cap: '30/60000', refusals: 1 }] }), '2027-01-01');
    assert.ok(loaded.review);
    const text = limiterRefusalRows({ limiter_refusals: loaded }).map(r => r.join(' | ')).join('\n');
    assert.match(text, /Quarterly Cap Review/);
    assert.match(text, /Review: \/api\/a \| 46 \| 3 days; cap 30\/60000/);
    assert.doesNotMatch(text, /\u2014/);
});

// ── A request with no page says what kind of client sent it (2026-12-22) ────
// RATELIMIT-REFUSAL-CLIENT-KIND-1. /api/poker/series was refused 67 and 83 times
// on two days with page "unknown"; nothing kept could tell a crawler from a script.
import { refusalClient, refusalOrigin } from '../src/lib/rateLimitRefusals.mjs';

test('a refusal with no page keeps the kind of client, never the User-Agent', async () => {
    assert.equal(refusalClient('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'), 'crawler');
    assert.equal(refusalClient('Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)'), 'crawler');
    assert.equal(refusalClient('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'), 'browser');
    assert.equal(refusalClient('python-requests/2.32.3'), 'script');
    assert.equal(refusalClient('curl/8.7.1'), 'script');
    assert.equal(refusalClient('node'), 'script');
    assert.equal(refusalClient('SomethingNobodyHasSeen/1.0'), 'script');
    assert.equal(refusalClient(''), 'unnamed');
    assert.equal(refusalClient(undefined), 'unnamed');

    assert.equal(refusalOrigin({ page: 'https://smarter.poker/hub/series/5001217', agent: 'curl/8.7.1' }), '/hub/series/:id', 'a page wins over the client kind');
    assert.equal(refusalOrigin({ page: undefined, agent: 'curl/8.7.1' }), 'no-page:script');
    assert.equal(refusalOrigin({ page: undefined }), 'unknown', 'a caller that passes no agent is recorded as before');
    // The label survives the database's own cleaning of the page column unchanged.
    for (const kind of ['crawler', 'script', 'browser', 'unnamed']) assert.equal(`no-page:${kind}`.replace(/[^A-Za-z0-9/:._[\]-]/g, ''), `no-page:${kind}`);

    resetRefusalsForTest();
    const deps = { env: KEY, fetch: async () => ({ ok: true, status: 200, json: async () => 1 }), defer: null, alert: async () => 0, sleep: () => new Promise(() => {}) };
    const secret = 'Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/) token=abc123';
    noteRefusal('/api/poker/series?id=5001217', '120/60000', deps, { page: undefined, signedIn: false, agent: secret });
    noteRefusal('/api/poker/series?id=5001218', '120/60000', deps, { page: undefined, signedIn: false, agent: 'python-requests/2.32.3' });
    assert.deepEqual([...pendingRefusalSources()].sort(), [
        ['/api/poker/series 120/60000 no-page:crawler out', 1],
        ['/api/poker/series 120/60000 no-page:script out', 1],
    ]);
    assert.doesNotMatch(JSON.stringify([...pendingRefusalSources()]), /Ahrefs|abc123|python/);
    resetRefusalsForTest();

    // The limiter hands the User-Agent over, so the label is not always "unnamed".
    const limiter = fs.readFileSync(new URL('../src/lib/apiRateLimit.js', import.meta.url), 'utf8');
    assert.match(limiter, /noteRefusal\([^\n]*agent: req\.headers\?\.\['user-agent'\]/);
});

test('the digest words a page-less refusal in plain English', () => {
    const rows = limiterRefusalRows({ limiter_refusals: { total: 83, route_count: 1, routes: [{ route: '/api/poker/series', refusals: 83, caps: ['120/60000'], from: { page: 'no-page:crawler', refusals: 83, signed_in_share: 0 } }] } });
    assert.match(rows[1][2], /Mostly from a crawler, not one of our pages \(83\); 0% signed in/);
    const page = limiterRefusalRows({ limiter_refusals: { total: 5, route_count: 1, routes: [{ route: '/api/a', refusals: 5, caps: ['120/60000'], from: { page: '/hub/messenger', refusals: 5, signed_in_share: 100 } }] } });
    assert.match(page[1][2], /Mostly from \/hub\/messenger \(5\)/);
});
