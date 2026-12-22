// LAW (2026-12-21): a refusal of a real signed-in player is recorded under that
// player and alerted on, a route that nearly refuses is visible before it does,
// and our own MCP server is not refused as a signed-out stranger.
//
// RATELIMIT-REFUSALS-NAME-THE-PLAYER-1, RATELIMIT-NEAR-MISS-1.
//
// What people saw, and why:
//   - A player refused again and again (the messenger, 2026-12-20) reached
//     nobody: the hourly alert needs 100 refusals on one server in one batch,
//     and the record held no account, so support could not answer for one
//     player. Now a PROVEN account (signature verified) is recorded per hour
//     for 14 days and more than PLAYER_REFUSALS_ALERT_ABOVE refusals in one
//     hour, across all servers, emails the owner once that hour. An unproven
//     token names nobody; sampled telemetry never counts.
//   - Nothing showed a route at 80% of its cap until it refused people. Now
//     each counter that reaches 80% in a window is counted in memory and sent
//     in the same batch as refusals, with no database write per request.
//   - /api/poker/series: 67 refusals on 2026-12-21 from "signed out, no page".
//     Every page calls it once per view (CDN-cached for 5 to 15 minutes), so
//     the cap stays. The MCP tools read it from the server's own address with
//     no page and no sign-in, so every MCP client on one server shared one
//     signed-out allowance. Those loopback reads now carry the same verified
//     internal token server-rendered pages use; the outside caller is still
//     counted once at /api/mcp.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { loadRoute } from './helpers/route-harness.mjs';
import * as rateLimitHealthModule from '../src/lib/rateLimitHealth.mjs';
import { rateLimit, resetRateLimitCountsForTest } from '../src/lib/apiRateLimit.js';
import {
    flushRefusals, nearMissAt, pendingAccountRefusals, pendingNearMisses, pendingRefusals, resetRefusalsForTest, noteNearMiss,
} from '../src/lib/rateLimitRefusals.mjs';
import { PLAYER_REFUSALS_ALERT_ABOVE, alertOnPlayerRefusals, playerAlertWorthy } from '../src/lib/rateLimitRefusalAlert.mjs';
import {
    BUDGETED_ROUTES, buildRateLimitHealth, lookBackStart, sizedFor, summarizeRefusalTrail, trailAccount,
} from '../src/lib/rateLimitHealth.mjs';

const read = path => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const SECRET = 'law-fixture-jwt-secret-name-the-player-0001';
const LIVE = { NEXT_PUBLIC_SUPABASE_URL: 'https://db.example.test', SUPABASE_SERVICE_ROLE_KEY: 'law-fixture-key', VERCEL_ENV: 'production', SUPABASE_JWT_SECRET: SECRET };
const b64 = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const account = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
function signedIn(n) {
    const head = b64({ alg: 'HS256', typ: 'JWT' });
    const body = b64({ sub: account(n), role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 });
    return `${head}.${body}.${crypto.createHmac('sha256', SECRET).update(`${head}.${body}`).digest('base64url')}`;
}
const request = (path, bearer, ip) => ({ url: path, headers: { ...(bearer ? { authorization: `Bearer ${bearer}` } : {}), 'x-real-ip': ip } });

// Sets the live-site environment for one test only and puts everything back.
async function live(run, extra = {}) {
    const env = { ...LIVE, ...extra };
    const saved = Object.fromEntries(Object.keys(env).map(k => [k, process.env[k]]));
    Object.assign(process.env, env);
    resetRefusalsForTest(); resetRateLimitCountsForTest();
    try { await run(); } finally {
        for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
        resetRefusalsForTest(); resetRateLimitCountsForTest();
    }
}

test('a proven player is recorded by account; an unproven token and a sampled beacon are not', () => live(() => {
    const cap = { max: 2, windowMs: 60_000 };
    const player = request('/api/law/name-the-player', signedIn(7), '198.51.100.71');
    for (let i = 0; i < 5; i++) rateLimit(player, cap);
    assert.deepEqual([...pendingAccountRefusals()], [[`${account(7)} /api/law/name-the-player 2/60000`, 3]]);

    const madeUp = request('/api/law/name-the-player', `${'m'.repeat(40)}.made-up-token-0000000001`, '198.51.100.72');
    for (let i = 0; i < 5; i++) rateLimit(madeUp, cap);
    const beacon = request('/api/law/name-the-player-beacon', signedIn(8), '198.51.100.73');
    for (let i = 0; i < 5; i++) rateLimit(beacon, { ...cap, sampled: true });
    assert.equal(pendingAccountRefusals().size, 1, 'only the proven, unsampled player is named');
    assert.equal(pendingRefusals().get('/api/law/name-the-player 2/60000'), 6, 'the totals still count everyone');
}));

test('one batch carries totals, the player record and near misses; the player alert fires above the stated number', () => live(async () => {
    const sent = [];
    let hourTotal = PLAYER_REFUSALS_ALERT_ABOVE + 1;
    const fetch = async (url, options) => {
        const body = JSON.parse(options.body);
        sent.push({ url, body });
        if (url.endsWith('/fn_record_rate_limit_account_refusals')) {
            return { ok: true, status: 200, json: async () => body.p_rows.map(r => ({ account: r.account, hour_refusals: hourTotal, top_route: r.route })) };
        }
        if (url.endsWith('/check_rate_limit_strict')) return { ok: true, status: 200, json: async () => true };
        return { ok: true, status: 200, json: async () => 1 };
    };
    const deps = { env: { ...LIVE, DAILY_DIGEST_TO: 'owner@example.test', RESEND_API_KEY: 're_law_fixture' }, fetch, now: () => 0, sleep: async () => {}, defer: null };

    const cap = { max: 10, windowMs: 60_000 };
    const player = request('/api/law/name-the-player-batch', signedIn(9), '198.51.100.91');
    for (let i = 0; i < 12; i++) rateLimit(player, cap);
    assert.deepEqual([...pendingNearMisses()], [['/api/law/name-the-player-batch 10/60000', 1]], 'reaching 8 of 10 is noted once per window');
    await flushRefusals(deps);
    const rpcs = sent.map(s => s.url.split('/').at(-1));
    assert.deepEqual(rpcs.filter(r => r.startsWith('fn_')), ['fn_record_rate_limit_refusals', 'fn_record_rate_limit_refusal_sources', 'fn_record_rate_limit_account_refusals', 'fn_record_rate_limit_near_misses']);
    assert.deepEqual(sent.find(s => s.url.endsWith('account_refusals')).body.p_rows, [{ account: account(9), route: '/api/law/name-the-player-batch', cap: '10/60000', n: 2 }]);
    const claim = sent.find(s => s.url.endsWith('/check_rate_limit_strict'));
    assert.equal(claim.body.p_key, `refusal-alert:player:${account(9)}`, 'one email per player per hour, claimed across servers');
    const mail = sent.find(s => s.url === 'https://api.resend.com/emails');
    assert.match(mail.body.subject, /^A Signed-In Player Was Refused 6 Times This Hour$/);
    assert.doesNotMatch(mail.body.text, /\u2014/);

    // At the stated number, not above it: no email.
    hourTotal = PLAYER_REFUSALS_ALERT_ABOVE;
    assert.equal(await alertOnPlayerRefusals([{ account: account(9), hour_refusals: hourTotal }], { env: deps.env, fetch, url: LIVE.NEXT_PUBLIC_SUPABASE_URL, key: 'k' }), 0);
    assert.deepEqual(playerAlertWorthy([{ account: 'not-an-account', hour_refusals: 99 }]), []);
}));

test('a near miss alone is still sent, and a failed detail send is kept for the next batch', () => live(async () => {
    const sent = [];
    let ok = false;
    const deps = { env: LIVE, now: () => 0, sleep: async () => {}, defer: null,
        fetch: async (url, options) => { sent.push({ url, rows: JSON.parse(options.body).p_rows }); return { ok, status: ok ? 200 : 503, json: async () => [] }; } };
    for (let i = 0; i < 8; i++) rateLimit(request('/api/law/near-only', null, '198.51.100.92'), { max: 10, windowMs: 60_000 });
    assert.equal(pendingRefusals().size, 0);
    await flushRefusals(deps);
    assert.deepEqual([...pendingNearMisses()], [['/api/law/near-only 10/60000', 1]], 'kept after a failed send');
    ok = true;
    await flushRefusals(deps);
    assert.deepEqual(sent.at(-1).rows, [{ route: '/api/law/near-only', cap: '10/60000', n: 1 }]);
    assert.equal(pendingNearMisses().size, 0);
    assert.equal(nearMissAt(4), 0, 'a cap too small to come close on records nothing');
    assert.equal(nearMissAt(120), 96);
}));

test('the support trail and the health view say what happened and who a cap is sized for', () => {
    assert.equal(trailAccount(` ${account(3).toUpperCase()} `), account(3));
    assert.equal(trailAccount('1 or 1=1'), null);
    assert.equal(lookBackStart(new Date('2026-12-21T15:00:00Z'), 14), '2026-12-08T00:00:00.000Z');
    const trail = summarizeRefusalTrail(account(3), [
        { hour: '2026-12-20T10:00:00Z', route: '/api/a', cap: '30/60000', refusals: 2, last_refused_at: '2026-12-20T10:40:00Z' },
        { hour: '2026-12-21T09:00:00Z', route: '/api/a', cap: '30/60000', refusals: 3, last_refused_at: '2026-12-21T09:05:00Z' },
    ]);
    assert.deepEqual(trail.routes, [{ route: '/api/a', refusals: 5, caps: ['30/60000'], first_hour: '2026-12-20T10:00:00Z', last_refused_at: '2026-12-21T09:05:00Z' }]);
    const health = buildRateLimitHealth({
        refusals: [{ route: '/api/b', cap: '30/60000', refusals: 4 }],
        nearMisses: [{ route: '/api/b', cap: '30/60000', near_misses: 2 }, { route: '/api/poker/venues', cap: '120/60000:address', near_misses: 5 }],
    });
    assert.deepEqual(health.came_close, ['/api/poker/venues']);
    assert.match(health.routes.find(r => r.route === '/api/poker/venues').sized_for, /signed out, 10 people on one network/);
    assert.equal(sizedFor('/api/b'), null, 'no budget, no claim');
    // Every route the view describes really uses that budget, so it cannot describe a cap wrongly.
    const exportName = Object.fromEntries([...read('src/lib/requestPace/pacedRouteBudget.mjs').matchAll(/export const ([A-Z_]+) = paced\('([a-z-]+)'/g)].map(m => [m[2], m[1]]));
    for (const [route, budget] of Object.entries(BUDGETED_ROUTES)) {
        const file = `pages${route.replace(':id', '[id]')}.js`;
        assert.match(read(file), new RegExp(`\\b${exportName[budget.name]}\\b`), `${file} uses ${exportName[budget.name]}`);
    }
});

test('the admin views are admin only, read only, and refuse a malformed account', async () => {
    for (const file of ['pages/api/admin/refusal-trail.js', 'pages/api/admin/rate-limit-health.js']) {
        const src = read(file);
        assert.match(src, /export default withAdminSecondFactor\(create[A-Za-z]+Handler\(\)\);/, `${file} is behind the admin session`);
        assert.doesNotMatch(src, /adminSession:\s*'handler'/);
        assert.doesNotMatch(src, /\.(insert|update|upsert|delete|rpc)\(/, `${file} is read only`);
    }
    const { createRefusalTrailHandler } = await loadRoute('pages/api/admin/refusal-trail.js', { imports: {
        adminSecondFactor: { withAdminSecondFactor: handler => handler }, supabaseServerClient: { createClient: () => null },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {} } }, apiErrorHandler: { reportApiError: () => {} },
        rateLimitHealth: rateLimitHealthModule,
    } });
    const calls = [];
    const query = { select: v => (calls.push(['select', v]), query), eq: (k, v) => (calls.push(['eq', k, v]), query), gte: (k, v) => (calls.push(['gte', k, v]), query),
        order: () => query, limit: n => (calls.push(['limit', n]), query), then: resolve => Promise.resolve({ data: [], error: null }).then(resolve) };
    const handler = createRefusalTrailHandler({ env: LIVE, rateLimit: () => true, now: () => new Date('2026-12-21T15:00:00Z'), createClient: () => ({ from: t => (calls.push(['from', t]), query) }) });
    const res = () => { const r = { code: 0, body: null, headers: {} }; r.setHeader = (k, v) => { r.headers[k] = v; }; r.status = c => { r.code = c; return r; }; r.json = b => { r.body = b; return r; }; return r; };
    const bad = res(); await handler({ method: 'GET', query: { account: 'everyone' }, headers: {} }, bad);
    assert.equal(bad.code, 400);
    const good = res(); await handler({ method: 'GET', query: { account: account(5) }, headers: {} }, good);
    assert.equal(good.code, 200);
    assert.deepEqual(calls.slice(0, 4), [['from', 'api_rate_limit_account_refusals'], ['select', 'hour, route, cap, refusals, last_refused_at'], ['eq', 'account_id', account(5)], ['gte', 'hour', '2026-12-08T00:00:00.000Z']]);
    assert.equal(good.headers['Cache-Control'], 'private, no-store, max-age=0');
});

test('the record keeps 14 days, takes only the service role, and never names a sampled caller', () => {
    const file = fs.readdirSync(new URL('../supabase/migrations/', import.meta.url)).find(f => f.endsWith('_rate_limit_refusals_name_the_player.sql'));
    const sql = read(`supabase/migrations/${file}`);
    assert.equal((sql.match(/^BEGIN;$/gm) || []).length, 1); assert.equal((sql.match(/^COMMIT;$/gm) || []).length, 1);
    assert.equal((sql.match(/security definer\s+set search_path = pg_catalog, public/g) || []).length, 2);
    assert.match(sql, /where hour < v_hour - interval '14 days'/);
    assert.match(sql, /v_cap like '%:sampled' then continue/);
    assert.doesNotMatch(sql, /grant [^;]* to (anon|authenticated|public)\b/i);
    for (const table of ['api_rate_limit_account_refusals', 'api_rate_limit_near_misses']) {
        assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security`));
        assert.match(sql, new RegExp(`revoke all on public\\.${table} from public, anon, authenticated, service_role`));
    }
});

test('an MCP read of the series list is our own loopback, not a signed-out stranger', async () => {
    const savedFetch = globalThis.fetch;
    const savedSecret = process.env.CRON_SECRET;
    const savedToken = process.env.INTERNAL_SSR_TOKEN;
    process.env.CRON_SECRET = 'law-fixture-cron-secret-0123456789';
    delete process.env.INTERNAL_SSR_TOKEN;
    const seen = [];
    globalThis.fetch = async (url, options = {}) => { seen.push({ url, headers: options.headers || {} }); return { ok: true, status: 200, json: async () => ({ success: true, data: { id: 1, name: 'Law Series' }, total: 1 }) }; };
    resetRateLimitCountsForTest();
    try {
        const { executeMcpTool } = await import('../src/lib/mcp/mcpServer.mjs');
        await executeMcpTool('get_series_details', { id: '1' }, { origin: 'https://smarter.poker' });
        await executeMcpTool('get_series_details', { id: '1' }, { origin: 'https://evil.example' });
        assert.equal(seen[0].url, 'https://smarter.poker/api/poker/series?id=1');
        assert.equal(seen[0].headers['User-Agent'], 'sp-ssr');
        // The header it sent is the one the limiter accepts: two calls over a cap of one both pass.
        const loop = { url: '/api/poker/series', headers: { 'user-agent': 'sp-ssr', 'x-sp-internal-ssr': seen[0].headers['x-sp-internal-ssr'], 'x-real-ip': '198.51.100.99' } };
        assert.equal(rateLimit(loop, { max: 1 }).ok, true); assert.equal(rateLimit(loop, { max: 1 }).ok, true);
        assert.equal(seen[1].headers['x-sp-internal-ssr'], undefined, 'the token never goes to another origin');
    } finally {
        globalThis.fetch = savedFetch;
        if (savedSecret === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = savedSecret;
        if (savedToken !== undefined) process.env.INTERNAL_SSR_TOKEN = savedToken;
        resetRateLimitCountsForTest();
    }
});

test('the near-miss counter itself: one count per route with ids removed, nothing without a server key, and a bounded number of routes', () => {
    resetRefusalsForTest();
    const deps = { env: LIVE, sleep: () => new Promise(() => {}), defer: null };
    try {
        noteNearMiss('/api/messenger/send/11111111-1111-4111-8111-111111111111?x=1', '30/60000', deps);
        noteNearMiss('/api/messenger/send/22222222-2222-4222-8222-222222222222', '30/60000', deps);
        const counted = [...pendingNearMisses()];
        assert.equal(counted.length, 1, 'two accounts on one route are one row');
        assert.equal(counted[0][1], 2);
        assert.doesNotMatch(counted[0][0], /1111|2222|x=1/, 'no id or query reaches the record');
        for (let i = 0; i < 1000; i += 1) noteNearMiss(`/api/route-${String.fromCharCode(97 + (i % 26))}${'abcdefghij'[Math.floor(i / 26) % 10]}${'klmnopqrst'[Math.floor(i / 260)]}`, '30/60000', deps);
        assert.ok(pendingNearMisses().size <= 201, 'memory is bounded');
        assert.equal(nearMissAt(4), 0, 'a cap below 5 has no near miss apart from the cap itself');
        assert.equal(nearMissAt(30), 24);
    } finally { resetRefusalsForTest(); }
    noteNearMiss('/api/messenger/send', '30/60000', { ...deps, env: { ...LIVE, VERCEL_ENV: 'preview' } });
    assert.equal(pendingNearMisses().size, 0, 'previews and CI are never counted as players');
});
