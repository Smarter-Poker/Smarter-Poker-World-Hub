/**
 * LAW: a bug report is counted where a new server cannot forget it
 * (2026-12-21).
 *
 * What was wrong. POST /api/live-help/report-bug takes signed-out callers and,
 * on every call, files a support ticket and mails the fixed support inbox. The
 * only thing in front of it was the in-memory limiter (30 a minute), whose
 * counters live inside one server instance: a caller who reached new instances
 * started at zero each time and could fill the inbox and spend the mail
 * account's sending allowance.
 *
 * How it got in: the route was written with "Rate limit: prevent spam" and the
 * generic write cap, before the site ran on many short-lived instances; the
 * 2026-12-21 sweep moved the three routes that mail an address the caller
 * types and left this one, which mails a fixed address.
 *
 * The law, proved by running the REAL route file with the REAL
 * src/lib/apiRateLimit.js and src/lib/security/crossServerCaps.mjs against a
 * stand-in check_rate_limit_strict:
 *   1. reports beyond the cap are refused with 429 even though every request
 *      is served by a NEW instance (fresh in-memory counters), and for a
 *      signed-in caller carries a different token and a different address;
 *   2. once refused, no ticket is filed and no mail is sent;
 *   3. ordinary use inside the cap answers exactly as before;
 *   4. a counter that cannot be read, or a caller that cannot be named,
 *      refuses (503) and nothing is reached;
 *   5. the in-memory check stays in front.
 *
 * Run: node --experimental-vm-modules --test __tests__/bug-reports-are-counted-across-servers.law.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import nodeCrypto from 'node:crypto';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { createRouteContext, loadModule, response, strictLimiter } from './helpers/api-route-vm.mjs';
import { serviceRoleKeyDoubleFor } from './helpers/service-role-key-double.mjs';
import * as caps from '../src/lib/security/crossServerCaps.mjs';

const ROUTE = 'pages/api/live-help/report-bug.js';
const ENV = {
    SUPABASE_SERVICE_ROLE_KEY: 'unit-test',
    NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid',
    CRON_SECRET: 'unit-test-cron-secret-0123456789',
};
// The generic in-memory caps (src/lib/apiRateLimit.js LIMITS on main).
const LIMITS = { write: { max: 30, windowMs: 60_000 }, read: { max: 120, windowMs: 60_000 } };
const USER = '44444444-4444-4444-8444-444444444444';
const TICKET = '55555555-5555-4555-8555-555555555555';
const REPORT = { subject: 'Table froze', description: 'It froze on the river.', priority: 'high', currentPage: '/hub', userAgent: 'Test Browser' };

let seq = 0;
const freshToken = () => `Bearer ${nodeCrypto.randomBytes(24).toString('hex')}${++seq}`;
const freshAddress = () => `198.51.100.${(++seq % 250) + 1}`;
const brokenCounter = async () => ({ data: null, error: { message: 'counter down' } });

/** What the route can reach: the counter, the ticket function and the mail sender, each recorded. */
function world({ limiter = strictLimiter() } = {}) {
    const rpcCalls = [];
    const mails = [];
    const db = {
        async rpc(name, args) {
            rpcCalls.push({ name, args });
            if (name === 'check_rate_limit_strict') return limiter(args);
            if (name === 'fn_submit_bug_report_to_admin') return { data: { success: true, ticket_id: TICKET, message_id: 'm1' }, error: null };
            return { data: null, error: { message: `function ${name} not stubbed` } };
        },
        from: () => { const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: { username: 'kitchen_table' }, error: null }) }; return q; },
    };
    return { db, rpcCalls, mails };
}
const counterKeys = (w) => w.rpcCalls.filter((c) => c.name === 'check_rate_limit_strict').map((c) => c.args.p_key);
const tickets = (w) => w.rpcCalls.filter((c) => c.name === 'fn_submit_bug_report_to_admin').length;

/**
 * One request served by a NEW server instance: a new context and a new copy of
 * the real limiter, so every in-memory counter is zero. The route's
 * `await import('resend')` is answered with a recording sender.
 */
async function report(w, { address, user = null, env = ENV, body = REPORT, method = 'POST' } = {}) {
    const context = createRouteContext({
        process: { env, getBuiltinModule: (name) => (name === 'node:crypto' ? nodeCrypto : null) },
        Date, JSON, Object, Number, String, Array, Set, Map, Math, parseInt, parseFloat, Promise, Boolean, RegExp, Error, RangeError,
        console: { warn() {}, log() {}, error() {}, debug() {}, info() {} },
    });
    const apiRateLimit = await loadModule('src/lib/apiRateLimit.js', { apiRateLimit: { LIMITS } }, context);
    const stubs = {
        apiRateLimit,
        crossServerCaps: { ...caps },
        serviceRoleKey: serviceRoleKeyDoubleFor(() => env),
        serverAuth: { getServerUserWithFallback: async () => (user ? { user, error: null } : { user: null, error: 'none' }) },
        supabaseServerClient: { createClient: () => w.db },
        apiErrorHandler: { reportApiError() {} },
        resend: { Resend: class { constructor() { this.emails = { send: async (mail) => { w.mails.push(mail); return { data: { id: `mail-${w.mails.length}` }, error: null }; } }; } } },
        resendAccount: { resendApiKey: () => 'test-only', resendFrom: (from) => from },
    };
    const resolve = (specifier) => {
        const name = specifier.split('/').at(-1).replace(/\.(mjs|cjs|js)$/, '');
        const dep = stubs[name];
        if (!dep) throw new Error(`Unexpected import in ${ROUTE}: ${specifier}`);
        if (dep instanceof vm.Module) return dep;
        return new vm.SyntheticModule(Object.keys(dep), function () {
            for (const [key, value] of Object.entries(dep)) this.setExport(key, value);
        }, { context });
    };
    const route = new vm.SourceTextModule(await readFile(new URL(`../${ROUTE}`, import.meta.url), 'utf8'), {
        context,
        identifier: ROUTE,
        importModuleDynamically: async (specifier) => {
            const stub = resolve(specifier);
            await stub.link(() => { throw new Error('stub has no imports'); });
            await stub.evaluate();
            return stub;
        },
    });
    await route.link(resolve);
    await route.evaluate();
    const res = response();
    await route.namespace.default({
        method,
        headers: { 'x-real-ip': address, ...(user ? { authorization: freshToken() } : {}) },
        url: '/api/live-help/report-bug',
        body,
        query: {},
        socket: {},
    }, res);
    return res;
}

test('the caps: ten an hour for an account, twenty an hour for an address, one hour', () => {
    assert.equal(caps.BUG_REPORTS_PER_ACCOUNT_PER_WINDOW, 10, 'past anything one person files by hand in an hour');
    assert.equal(caps.BUG_REPORTS_PER_ADDRESS_PER_WINDOW, 20, 'an address can be a whole card room');
    assert.equal(caps.BUG_REPORT_WINDOW_SECONDS, 3600);
    assert.deepEqual(caps.bugReportLimit({ userId: USER, callerKey: 'a:ignored' }), { key: `bug-report:u:${USER}`, max: 10, windowSeconds: 3600 });
    assert.deepEqual(caps.bugReportLimit({ callerKey: 'a:abc' }), { key: 'bug-report:a:abc', max: 20, windowSeconds: 3600 });
    assert.equal(caps.bugReportLimit({}).key, null, 'a caller that cannot be named has no key, which the route refuses');
});

test('signed out: one address gets the hourly reports and no more across new instances; a refused report files no ticket and sends no mail', async () => {
    const cap = caps.BUG_REPORTS_PER_ADDRESS_PER_WINDOW;
    const w = world();
    const answers = [];
    for (let i = 0; i < cap + 6; i++) answers.push(await report(w, { address: '203.0.113.9' }));
    assert.deepEqual(answers.slice(0, cap).map((r) => r.statusCode), Array(cap).fill(200));
    assert.deepEqual(answers.slice(cap).map((r) => r.statusCode), Array(6).fill(429));
    assert.equal(tickets(w), cap, 'no ticket once refused');
    assert.equal(w.mails.length, cap, 'no mail once refused');
    for (const r of answers.slice(cap)) {
        assert.equal(r.body.success, false);
        assert.equal(r.body.retryAfter, 3600);
        assert.equal(r.headers['Retry-After'], '3600');
    }
    const keys = [...new Set(counterKeys(w))];
    assert.equal(keys.length, 1, 'one counter for the address');
    assert.match(keys[0], /^bug-report:a:[0-9a-f]{32}$/);
    assert.equal(keys[0].includes('203.0.113.9'), false, 'the address itself is never stored');
});

test('signed out: another address is counted on its own', async () => {
    const w = world();
    for (let i = 0; i < caps.BUG_REPORTS_PER_ADDRESS_PER_WINDOW + 1; i++) await report(w, { address: '203.0.113.9' });
    const other = await report(w, { address: '198.51.100.200' });
    assert.equal(other.statusCode, 200);
    assert.equal(other.body.ticketId, TICKET);
});

test('signed in: one account gets its hourly reports and no more, across new instances, tokens and addresses', async () => {
    const cap = caps.BUG_REPORTS_PER_ACCOUNT_PER_WINDOW;
    const w = world();
    const user = { id: USER, email: 'player@example.com' };
    const statuses = [];
    for (let i = 0; i < cap + 4; i++) statuses.push((await report(w, { address: freshAddress(), user })).statusCode);
    assert.deepEqual(statuses.slice(0, cap), Array(cap).fill(200));
    assert.deepEqual(statuses.slice(cap), Array(4).fill(429));
    assert.equal(tickets(w), cap);
    assert.equal(w.mails.length, cap);
    assert.deepEqual([...new Set(counterKeys(w))], [`bug-report:u:${USER}`], 'one counter, named by the verified account');
});

test('legitimate: a report inside the cap files and mails exactly as before', async () => {
    const w = world();
    const res = await report(w, { address: '203.0.113.50', user: { id: USER, email: 'player@example.com' } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { success: true, ticketId: TICKET, message: 'Bug report submitted successfully' });
    const ticket = w.rpcCalls.find((c) => c.name === 'fn_submit_bug_report_to_admin');
    assert.equal(ticket.args.p_sender_id, USER);
    assert.equal(ticket.args.p_priority, 'high');
    assert.deepEqual([...w.mails[0].to], ['support@smarter.poker']);
    assert.match(w.mails[0].subject, /^\[HIGH\] Bug Report: Table froze$/);
});

test('a counter that cannot be read refuses, and nothing is filed or mailed', async () => {
    const w = world({ limiter: brokenCounter });
    const res = await report(w, { address: '203.0.113.9' });
    assert.equal(res.statusCode, 503);
    assert.equal(res.body.success, false);
    assert.equal(tickets(w), 0);
    assert.equal(w.mails.length, 0);
});

test('a signed-out caller that cannot be named (no server secret for the address key) is refused, never let through uncounted', async () => {
    const w = world();
    const res = await report(w, { address: '203.0.113.9', env: { ...ENV, CRON_SECRET: '' } });
    assert.equal(res.statusCode, 503);
    assert.equal(counterKeys(w).length, 0);
    assert.equal(tickets(w), 0);
    assert.equal(w.mails.length, 0);
});

test('the in-memory check stays in front, and a report that fails validation does not use up the allowance', async () => {
    const source = await readFile(new URL(`../${ROUTE}`, import.meta.url), 'utf8');
    const memory = source.indexOf('applyRateLimit(req, res, LIMITS.write)');
    const durable = source.indexOf('applyDurableRateLimit(getSupabase(), res, bugReportLimit(');
    const ticket = source.indexOf("rpc('fn_submit_bug_report_to_admin'");
    const mail = source.indexOf('resend.emails.send(');
    assert.ok(memory > 0 && durable > memory, 'in-memory limiter first, then the durable counter');
    assert.ok(ticket > durable && mail > durable, 'the counter is in front of the ticket and the mail');

    const w = world();
    const empty = await report(w, { address: '203.0.113.9', body: { subject: '', description: '' } });
    assert.equal(empty.statusCode, 400);
    const wrongMethod = await report(w, { address: '203.0.113.9', method: 'GET' });
    assert.equal(wrongMethod.statusCode, 405);
    assert.equal(counterKeys(w).length, 0);
});
