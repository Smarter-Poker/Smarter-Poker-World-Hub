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
    assert.match(limiter, /if \(!rep\.ok\) noteRefusal\(req\.url, /);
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
