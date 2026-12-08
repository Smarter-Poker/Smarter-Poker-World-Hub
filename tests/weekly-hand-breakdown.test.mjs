import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    buildWeeklyHandEmail,
    cronAuthorized,
    createWeeklyHandStore,
    handleUnsubscribe,
    handleWeeklyHandCron,
    issueForDate,
    loadWeeklyHandContent,
    makeWeeklyHandToken,
    runWeeklyHandBreakdown,
    selectRecipients,
    verifyWeeklyHandToken,
    weekKeyFromDate,
} from '../src/lib/retention/weeklyHandBreakdown.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ALICE = '11111111-1111-4111-8111-111111111111';
const BOB = '22222222-2222-4222-8222-222222222222';
const CARA = '33333333-3333-4333-8333-333333333333';
const ENV = {
    CRON_SECRET: 'cron-secret-test',
    NEWSLETTER_UNSUBSCRIBE_SECRET: 'unsub-secret-test',
    RESEND_API_KEY: 're_test_key',
    DIGEST_PUBLIC_BASE_URL: 'https://smarter.poker',
};

function mockRes() {
    return {
        statusCode: 200,
        headers: {},
        body: null,
        setHeader(name, value) { this.headers[name] = value; return this; },
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; },
        send(body) { this.body = body; return this; },
    };
}

function memoryStore(users, { optedOut = [], sent = [] } = {}) {
    const sends = new Map();
    const out = new Set(optedOut.map((id) => id.toLowerCase()));
    for (const id of sent) sends.set(id.toLowerCase(), { id: `sent-${id}`, status: 'sent' });
    let seq = 0;
    return {
        sends,
        optedOut: out,
        async listUsers() { return users; },
        async listOptedOut() { return [...out]; },
        async listSent() {
            return [...sends.entries()].filter(([, row]) => row.status === 'sent').map(([id]) => id);
        },
        async claimSend({ userId }) {
            const key = userId.toLowerCase();
            if (sends.has(key)) return { claimed: false, reason: 'duplicate' };
            const id = `claim-${++seq}`;
            sends.set(key, { id, status: 'pending' });
            return { claimed: true, id };
        },
        async markSent(id, resendId) {
            for (const row of sends.values()) {
                if (row.id === id) {
                    row.status = 'sent';
                    row.resendId = resendId;
                }
            }
        },
        async releaseClaim(id) {
            for (const [userId, row] of sends) {
                if (row.id === id) sends.delete(userId);
            }
        },
        async unsubscribe(userId) { out.add(userId.toLowerCase()); },
    };
}

test('the template renders the hand, the tip, Train Free, and an unsubscribe link', () => {
    const issues = loadWeeklyHandContent();
    assert.equal(issues.length, 4);
    const slugs = issues.map((issue) => issue.slug);
    assert.deepEqual(slugs, [
        'ace-jack-vs-a-3-bet',
        'why-limping-loses',
        'c-betting-dry-boards',
        'stack-discipline-basics',
    ]);
    for (const issue of issues) {
        for (const word of issue.headline.split(' ')) {
            assert.match(word, /^[A-Z0-9]/, `${issue.headline} is Title Case`);
        }
        const link = `https://smarter.poker/api/retention/unsubscribe?t=token-${issue.slug}`;
        const mail = buildWeeklyHandEmail(issue, { unsubscribeHref: link });
        assert.match(mail.subject, /^Weekly Hand Breakdown: /);
        assert.match(mail.html, new RegExp(issue.headline));
        assert.match(mail.html, /Quick Tip/);
        assert.match(mail.html, new RegExp(issue.tip.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
        assert.match(mail.html, /href="https:\/\/smarter\.poker"/);
        assert.match(mail.html, />Train Free</);
        assert.match(mail.html, new RegExp(link.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
        assert.match(mail.text, new RegExp(issue.breakdown.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
        assert.match(mail.text, new RegExp(link.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
        assert.doesNotMatch(`${issue.headline}\n${issue.breakdown}\n${issue.tip}\n${mail.html}\n${mail.text}`, /\$|1 chip =|Bankroll Manager|gambl|~/i);
        assert.match(mail.html, /play-money chips/i);
        assert.match(mail.html, /#f2f7ff/);
        assert.match(mail.html, /#bdd0e2/);
    }
});

test('the same week keeps one issue and the next week advances', () => {
    const first = new Date('2026-12-01T16:00:00Z');
    const next = new Date('2026-12-08T16:00:00Z');
    assert.equal(weekKeyFromDate(first), weekKeyFromDate(new Date('2026-12-03T16:00:00Z')));
    assert.notEqual(weekKeyFromDate(first), weekKeyFromDate(next));
    assert.notEqual(issueForDate(first).slug, issueForDate(next).slug);
    assert.match(weekKeyFromDate(first), /^\d{4}-W\d{2}$/);
});

test('a signed unsubscribe link opts the account out once, and a bad link does not', async () => {
    const store = memoryStore([{ id: ALICE, email: 'alice@example.com' }]);
    const token = makeWeeklyHandToken(ALICE, ENV);
    assert.equal(verifyWeeklyHandToken(token, ENV), ALICE);
    assert.equal(verifyWeeklyHandToken(token, { ...ENV, NEWSLETTER_UNSUBSCRIBE_SECRET: 'other', CRON_SECRET: 'other' }), null);
    assert.equal(verifyWeeklyHandToken('not-a-token', ENV), null);

    const first = mockRes();
    await handleUnsubscribe({ method: 'GET', query: { t: token } }, first, { env: ENV, store });
    assert.equal(first.statusCode, 200);
    assert.match(String(first.body), /You Are Unsubscribed/);
    assert.match(String(first.body), /Train Free/);
    assert.equal(store.optedOut.has(ALICE), true);

    const again = mockRes();
    await handleUnsubscribe({ method: 'POST', query: { t: token } }, again, { env: ENV, store });
    assert.equal(again.statusCode, 200);
    assert.equal(again.body.unsubscribed, true);
    assert.equal(store.optedOut.size, 1);

    const bad = mockRes();
    await handleUnsubscribe({ method: 'GET', query: { t: 'bogus.token' } }, bad, { env: ENV, store });
    assert.equal(bad.statusCode, 400);
    assert.match(String(bad.body), /This Unsubscribe Link Is Not Valid/);
    assert.equal(store.optedOut.size, 1);
});

test('the cron route rejects a missing or wrong secret and stays inert without Resend', async () => {
    const calls = [];
    const store = memoryStore([{ id: ALICE, email: 'alice@example.com' }]);
    const sendEmail = async (message) => { calls.push(message.to); return { ok: true, id: 'email-1' }; };

    const missing = mockRes();
    await handleWeeklyHandCron({ method: 'GET', headers: {}, query: {} }, missing, { env: ENV, store, sendEmail });
    assert.equal(missing.statusCode, 401);

    const wrong = mockRes();
    await handleWeeklyHandCron(
        { method: 'POST', headers: { authorization: 'Bearer nope' }, query: {} },
        wrong,
        { env: ENV, store, sendEmail },
    );
    assert.equal(wrong.statusCode, 401);

    const unset = mockRes();
    await handleWeeklyHandCron(
        { method: 'GET', headers: { authorization: 'Bearer cron-secret-test' }, query: {} },
        unset,
        { env: { ...ENV, CRON_SECRET: '' }, store, sendEmail },
    );
    assert.equal(unset.statusCode, 401);
    assert.equal(cronAuthorized({ headers: {} }, ENV), false);
    assert.equal(calls.length, 0);

    const inert = mockRes();
    await handleWeeklyHandCron(
        { method: 'GET', headers: { authorization: 'Bearer cron-secret-test' }, query: {} },
        inert,
        { env: { ...ENV, RESEND_API_KEY: '', RESEND_BULK_API_KEY: '' }, store, sendEmail },
    );
    assert.equal(inert.statusCode, 200);
    assert.equal(inert.body.inert, true);
    assert.equal(inert.body.reason, 'resend_not_configured');
    assert.equal(inert.body.sent, 0);
    assert.equal(calls.length, 0);
    assert.equal(store.sends.size, 0);
});

test('a signed-up user is opted in, an opted-out user is skipped, and the same week is not sent twice', async () => {
    const users = [
        { id: ALICE, email: 'alice@example.com', is_horse: true },
        { id: BOB, email: 'bob@example.com' },
        { id: CARA, email: 'cara@example.com' },
        { id: 'not-a-user', email: 'skip@example.com' },
    ];
    const chosen = selectRecipients(users, [BOB.toUpperCase()], []);
    assert.deepEqual(chosen.map((user) => user.id), [ALICE, CARA]);

    const store = memoryStore(users, { optedOut: [BOB] });
    const calls = [];
    let caraFails = true;
    const sendEmail = async (message) => {
        calls.push(message);
        if (message.to === 'cara@example.com' && caraFails) return { ok: false, error: 'resend 500' };
        return { ok: true, id: `id-${message.to}` };
    };
    const now = new Date('2026-12-01T16:00:00Z');
    const first = await runWeeklyHandBreakdown({ env: ENV, now, store, sendEmail });
    assert.equal(first.sent, 1);
    assert.equal(first.failed, 1);
    assert.deepEqual(calls.map((message) => message.to).sort(), ['alice@example.com', 'cara@example.com']);
    assert.equal(store.sends.get(ALICE).status, 'sent');
    assert.equal(store.sends.has(CARA), false);
    assert.match(calls[0].headers['List-Unsubscribe'], /\/api\/retention\/unsubscribe\?t=/);
    assert.equal(calls[0].idempotencyKey, `weekly-hand/${first.weekKey}/${calls[0].to === 'alice@example.com' ? ALICE : CARA}`);

    calls.length = 0;
    caraFails = false;
    const second = await runWeeklyHandBreakdown({ env: ENV, now, store, sendEmail });
    assert.equal(second.sent, 1);
    assert.deepEqual(calls.map((message) => message.to), ['cara@example.com']);

    calls.length = 0;
    store.sends.set(CARA, { id: 'sent-cara', status: 'sent' });
    const third = await runWeeklyHandBreakdown({ env: ENV, now, store, sendEmail });
    assert.equal(third.sent, 0);
    assert.equal(third.skipped, 0);
    assert.equal(calls.length, 0);
    assert.equal(store.sends.get(ALICE).status, 'sent');
    assert.equal(store.sends.get(CARA).status, 'sent');
});

test('a duplicate claim is skipped and a failed send can be retried next pass', async () => {
    const store = memoryStore([
        { id: ALICE, email: 'alice@example.com' },
        { id: BOB, email: 'bob@example.com' },
    ]);
    store.sends.set(ALICE, { id: 'already', status: 'sent' });
    const calls = [];
    const first = await runWeeklyHandBreakdown({
        env: ENV,
        now: new Date('2026-12-01T16:00:00Z'),
        store,
        sendEmail: async (message) => {
            calls.push(message.to);
            return { ok: false, error: 'down' };
        },
    });
    assert.equal(first.sent, 0);
    assert.equal(first.failed, 1);
    assert.deepEqual(calls, ['bob@example.com']);
    assert.equal(store.sends.has(BOB), false);

    const second = await runWeeklyHandBreakdown({
        env: ENV,
        now: new Date('2026-12-01T17:00:00Z'),
        store,
        sendEmail: async () => ({ ok: true, id: 'recovered' }),
    });
    assert.equal(second.sent, 1);
    assert.equal(store.sends.get(BOB).status, 'sent');
    assert.equal(store.sends.get(BOB).resendId, 'recovered');
    assert.equal(store.sends.get(ALICE).status, 'sent');
});

test('a unique violation on the send log is not a second send', async () => {
    const calls = [];
    const sb = {
        from() {
            const api = {
                select(columns) { calls.push(columns); return api; },
                eq() { return api; },
                insert() { return api; },
                async maybeSingle() {
                    if (calls.at(-1) === 'id') return { data: null, error: { code: '23505' } };
                    return { data: { id: 'row-1', status: 'sent', created_at: new Date().toISOString() }, error: null };
                },
            };
            return api;
        },
    };
    const store = createWeeklyHandStore(sb);
    const claim = await store.claimSend({ userId: ALICE, weekKey: '2026-W49', slug: 'ace-jack-vs-a-3-bet' });
    assert.deepEqual(claim, { claimed: false, reason: 'duplicate' });
});

test('a stale pending send can be claimed again after a crash', async () => {
    let reads = 0;
    const sb = {
        from() {
            const api = {
                select() { return api; },
                eq() { return api; },
                insert() { return api; },
                async maybeSingle() {
                    reads += 1;
                    if (reads === 1) return { data: null, error: { code: '23505' } };
                    return {
                        data: {
                            id: 'row-stale',
                            status: 'pending',
                            created_at: new Date(Date.now() - 20 * 60 * 1000).toISOString(),
                        },
                        error: null,
                    };
                },
            };
            return api;
        },
    };
    const store = createWeeklyHandStore(sb);
    const claim = await store.claimSend({ userId: ALICE, weekKey: '2026-W49', slug: 'ace-jack-vs-a-3-bet' });
    assert.deepEqual(claim, { claimed: true, id: 'row-stale', reclaimed: true });
});

test('the route is scheduled Tuesday 16:00 UTC through Open Claw and stays out of vercel.json', () => {
    const dispatcher = fs.readFileSync(path.join(root, 'scripts/openclaw-cron-dispatcher.py'), 'utf8');
    assert.match(dispatcher, /\('\/api\/retention\/weekly-hand-breakdown',\s*dict\(day_of_week='tue', hour=16, minute=0\)\)/);
    const vercel = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
    assert.equal((vercel.crons || []).some((cron) => String(cron.path || '').includes('weekly-hand')), false);
    const route = fs.readFileSync(path.join(root, 'pages/api/retention/weekly-hand-breakdown.js'), 'utf8');
    assert.match(route, /function getSupabase\(/);
    assert.doesNotMatch(route, /from '@supabase\/supabase-js'/);
    assert.doesNotMatch(route, /\.single\(\)/);
    const migration = fs.readFileSync(path.join(root, 'supabase/migrations/20261203083000_weekly_hand_breakdown_email.sql'), 'utf8');
    assert.match(migration, /ENABLE ROW LEVEL SECURITY/);
    assert.match(migration, /email_preferences_update_own/);
    const middleware = fs.readFileSync(path.join(root, 'middleware.ts'), 'utf8');
    assert.match(middleware, /'\/api\/retention\/unsubscribe'/);
});
