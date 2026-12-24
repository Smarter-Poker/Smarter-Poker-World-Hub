// LAW (Dan, 2026-12-24, NOTIFICATION-DELETE-UNCAPPED-1): "add a clear all, and
// don't put restrictions on how many notifications a user can delete".
//
// What happened: a player three hours old cleared her list one row at a time
// and was refused 13 times by the generic 30-writes-a-minute cap.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { applyRateLimit, LIMITS, resetRateLimitCountsForTest } from '../src/lib/apiRateLimit.js';
import { withTurnedOffFilters } from '../src/lib/notifications/turnedOff.mjs';
import { FEED_VISIBLE_TYPE_OR_FILTER } from '../src/lib/notificationVisibility.mjs';

const ROUTE = 'pages/api/notifications/delete.js';
const SECRET = 'law-fixture-jwt-secret-0123456789abcdef';
const ME = '00000000-0000-4000-8000-000000000001';
const uuid = n => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const b64 = v => Buffer.from(JSON.stringify(v)).toString('base64url');
const signed = secret => {
    const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: ME, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}`;
    return `${body}.${crypto.createHmac('sha256', secret).update(body).digest('base64url')}`;
};
const THROUGH = '2026-12-24T03:21:43.666799+00:00';

/** The real route over a small notifications table whose RPC keeps the database's 100-id rule. */
async function route(rows, { stuck = false } = {}) {
    const state = { rows, batches: [], filters: [] };
    const db = {
        from(table) {
            assert.equal(table, 'personal_notifications', 'the caller view decides what may be cleared');
            let cut = null, limit = Infinity;
            const q = {
                select: () => q, or: f => { state.filters.push(f); return q; }, order: () => q,
                eq: (key, value) => { assert.deepEqual([key, value], ['user_id', ME]); return q; },
                lte: (_key, value) => { cut = value; return q; },
                limit: n => { limit = n; return q; },
                then: (yes, no) => Promise.resolve({ error: null, data: state.rows
                    .filter(r => r.visible !== false && Date.parse(r.created_at) <= Date.parse(cut)).slice(0, limit).map(r => ({ id: r.id })) }).then(yes, no),
            };
            return q;
        },
        async rpc(name, { p_ids }) {
            assert.equal(name, 'dismiss_personal_notifications');
            assert.ok(p_ids.length >= 1 && p_ids.length <= 100, 'the database refuses more than 100 ids');
            state.batches.push(p_ids.length);
            if (stuck) return { data: [], error: null };
            const gone = state.rows.filter(r => p_ids.includes(r.id));
            state.rows = state.rows.filter(r => !p_ids.includes(r.id));
            return { data: gone.map(r => ({ id: r.id })), error: null };
        },
    };
    const exports = {
        recordJoinInteraction: async () => {}, requireServiceRoleKey: () => 'fixture', sendServiceKeyMissing: () => false,
        createClient: () => db, callerSupabase: () => db, reportApiError() {},
        getServerUserWithFallback: async () => ({ user: { id: ME } }),
        applyRateLimit, LIMITS, invalidateFeedCache() {}, invalidateUnreadCache() {},
        withTurnedOffFilters, FEED_VISIBLE_TYPE_OR_FILTER,
    };
    const context = vm.createContext({ process: { env: {} }, console: { warn() {} } });
    const mod = new vm.SourceTextModule(readFileSync(ROUTE, 'utf8'), { context });
    await mod.link(() => new vm.SyntheticModule(Object.keys(exports), function () {
        for (const [k, v] of Object.entries(exports)) this.setExport(k, v);
    }, { context }));
    await mod.evaluate();
    return { state, async post(body, bearer = signed(SECRET)) {
        const out = { statusCode: 200, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
        await mod.namespace.default({ method: 'POST', url: '/api/notifications/delete', body,
            headers: { authorization: `Bearer ${bearer}`, 'x-real-ip': '203.0.113.9' } }, out);
        return out;
    } };
}
const list = (n, at = '2026-12-20T00:00:00+00:00') => Array.from({ length: n }, (_, i) => ({ id: uuid(i + 1), created_at: at }));

function law(name, run) {
    test(name, async () => {
        const saved = process.env.SUPABASE_JWT_SECRET;
        process.env.SUPABASE_JWT_SECRET = SECRET;
        resetRateLimitCountsForTest();
        try { await run(); } finally {
            resetRateLimitCountsForTest();
            if (saved === undefined) delete process.env.SUPABASE_JWT_SECRET; else process.env.SUPABASE_JWT_SECRET = saved;
        }
    });
}

law('a signed-in player deletes 500 notifications one at a time in a minute and is never refused', async () => {
    const f = await route(list(500));
    for (let i = 1; i <= 500; i++) assert.equal((await f.post({ id: uuid(i) })).statusCode, 200, `delete ${i}`);
    assert.equal(f.state.rows.length, 0);
});

law('a caller whose sign-in is not proven is still counted', async () => {
    const f = await route(list(100));
    const answers = [];
    // One caller is one token. Signed inside the loop, its expiry changed when a
    // second ticked over, and the 31 calls were counted as two callers.
    const bearer = signed('another-secret-another-secret-00');
    for (let i = 1; i <= 31; i++) answers.push((await f.post({ id: uuid(i) }, bearer)).statusCode);
    assert.equal(answers.at(-1), 429);
});

law('any number of ids goes in one request', async () => {
    const f = await route(list(250));
    const out = await f.post({ ids: list(250).map(r => r.id) });
    assert.deepEqual([out.statusCode, out.body.deleted], [200, 250]);
    assert.deepEqual(f.state.batches, [100, 100, 50]);
});

law('Clear All removes every listed row in one request, and only those', async () => {
    const later = { id: uuid(90001), created_at: '2026-12-24T03:30:00+00:00' };
    const chat = { id: uuid(90002), created_at: '2026-12-20T00:00:00+00:00', visible: false };
    const f = await route([...list(2345), later, chat]);
    const out = await f.post({ all: true, through: THROUGH });
    assert.deepEqual([out.statusCode, out.body.success, out.body.deleted, out.body.done], [200, true, 2345, true]);
    assert.deepEqual(f.state.rows, [later, chat], 'a row nobody has seen and a chat row are kept');
    assert.ok(f.state.filters.includes(FEED_VISIBLE_TYPE_OR_FILTER), 'chat rows are left out by the list filter');
    const again = await f.post({ all: true, through: THROUGH });
    assert.deepEqual([again.statusCode, again.body.deleted, again.body.done], [200, 0, true]);
});

law('Clear All that cannot remove anything fails out loud instead of looping', async () => {
    const f = await route(list(3), { stuck: true });
    assert.equal((await f.post({ all: true, through: THROUGH })).statusCode, 500);
    assert.equal(f.state.batches.length, 1);
});

law('an ambiguous Clear All deletes nothing', async () => {
    const f = await route(list(3));
    for (const body of [{ all: true }, { all: 'yes', through: THROUGH }, { all: true, through: 'now' },
        { all: true, through: THROUGH, ids: [uuid(1)] }, { all: true, through: THROUGH, id: uuid(1) }, { all: false, through: THROUGH }]) {
        assert.equal((await f.post(body)).statusCode, 400);
    }
    assert.equal(f.state.rows.length, 3);
});
