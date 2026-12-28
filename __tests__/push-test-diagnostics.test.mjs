/**
 * Runs the actual test route, client adapter and settings click handler with
 * local transports. Provider acceptance and endpoint history cannot establish
 * that this test displayed a banner or played a sound.
 *
 * Run: node --test __tests__/push-test-diagnostics.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const ROUTE = read('pages/api/push/test.js');
const CLIENT = read('src/lib/push-client.js');
const TOGGLE = read('src/components/notifications/PushNotificationToggle.jsx');
const USER = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000002';
const ENDPOINT = 'https://web.push.apple.com/fixture-current-phone';
const OUTBOX = '00000000-0000-4000-8000-000000000003';
const NOW = Date.parse('2026-12-10T20:40:00.000Z');
const RECENT = new Date(NOW).toISOString();
const OLD = '2026-12-01T12:00:00.000Z';
const copy = (value) => JSON.parse(JSON.stringify(value));
const activePhone = (overrides = {}) => ({
    endpoint: ENDPOINT, device_label: 'Fixture Phone', is_active: true,
    last_used_at: RECENT, last_receipt_at: OLD, ...overrides,
});

async function route({
    body = { endpoint: ENDPOINT }, method = 'POST', rows = [activePhone()],
    queryError = null, queryThrows = false, user = USER, role = 'member',
    configured = true, limited = false,
    delivery = { sent: true, accepted: 1, outboxId: OUTBOX, reason: 'delivered' },
} = {}) {
    const state = { sends: [], scopes: [], selected: [], lookups: 0, status: null, body: null };
    const supabase = {
        from(table) {
            const query = {
                select(columns) { state.selected.push(columns); return query; },
                eq(column, value) { state.scopes.push([table, column, value]); return query; },
                async maybeSingle() {
                    if (table === 'push_subscriptions') return {data: rows.find(r => r.endpoint === body.endpoint && r.is_active), error: queryError};
                    return { data: role ? { role } : null, error: null }; },
                then(resolve, reject) {
                    state.lookups += 1;
                    const result = queryThrows
                        ? Promise.reject(new Error('fixture database unavailable'))
                        : Promise.resolve({ data: rows, error: queryError });
                    return result.then(resolve, reject);
                },
            };
            return query;
        },
    };
    class FixedDate extends Date {
        constructor(value) { super(value === undefined ? NOW : value); }
        static now() { return NOW; }
    }
    const context = {
        waitUntil: promise => { state.task = promise; },
        setTimeout: (resolve, ms) => { state.delay = ms; state.release = resolve; },
        Date: FixedDate,
        randomUUID: () => "aaaaaaaa-0000-4000-8000-000000000123",
        createClient: () => supabase,
        getServerUserWithFallback: async () => ({ user: user ? { id: user } : null }),
        applyRateLimit: (_req, res) => { if (limited) res.status(429); return !limited; },
        isPushConfigured: () => configured,
        enqueuePush: async (_db, args) => { state.sends.push(copy(args)); return delivery; },
    };
    const source = ROUTE.replace(/^import .*$/gm, '')
        .replace('export default async function handler', 'async function handler');
    vm.runInNewContext(source + '\nglobalThis.handler = handler;', context);
    const res = {
        setHeader() {},
        status(code) { state.status = code; return res; },
        json(value) { state.body = copy(value); return res; },
    };
    await context.handler({ method, body }, res);
    return state;
}

async function client(response, { enrolled = { ok: true, endpoint: ENDPOINT }, status = 200, failFetch = false } = {}) {
    const order = [];
    const start = CLIENT.indexOf('export async function sendTestPush()');
    const end = CLIENT.indexOf('\n}\n', start) + 3;
    assert.ok(start >= 0 && end > start, 'the actual sendTestPush function must be present');
    const context = {
        isWebPushSupported: () => true,
        notificationPermission: () => 'granted',
        isOptedOut: () => false,
        enablePush: async () => { order.push('enroll'); return enrolled; },
        authHeaders: () => ({}),
        withTimeout: async (promise) => promise,
        fetch: async (url, init) => {
            order.push({ url, body: JSON.parse(init.body) });
            if (failFetch) throw new Error('fixture offline');
            return { ok: status < 400, status, json: async () => response };
        },
    };
    vm.runInNewContext(CLIENT.slice(start, end).replace('export ', '') + '\nglobalThis.run = sendTestPush;', context);
    return { result: copy(await context.run()), order };
}

async function click(result, { testing = false, mounted = true } = {}) {
    const start = TOGGLE.indexOf('const handleTest = async () => {');
    const end = TOGGLE.indexOf('\n    };', start) + 7;
    assert.ok(start >= 0 && end > start, 'the actual settings click handler must be present');
    const state = { toasts: [], subscribed: [], busy: [], calls: 0, loaded: 0 };
    const context = {
        testing, mounted: { current: mounted },
        setTesting: (value) => state.busy.push(value),
        sendTestPush: async () => { state.calls += 1; return result; },
        toast: (type, message) => state.toasts.push({ type, message }),
        setSubscribed: (value) => state.subscribed.push(value),
        setPermission: () => {},
        notificationPermission: () => 'granted',
        loadDevices: () => { state.loaded += 1; },
        isIos: () => true,
    };
    vm.runInNewContext(TOGGLE.slice(start, end) + '\nglobalThis.run = handleTest;', context);
    await context.run();
    return state;
}

for (const receipt of [null, OLD, RECENT]) {
    test('provider acceptance keeps this test receipt and presentation unknown: ' + receipt, async () => {
        const state = await route({ rows: [activePhone({ last_receipt_at: receipt })] });
        assert.equal(state.status, 200);
        assert.equal(state.body.ok, true, 'legacy transport result remains available');
        assert.equal(state.body.thisDevice, true, 'legacy timestamp hint remains compatible');
        assert.equal(state.body.providerAccepted, true);
        assert.equal(state.body.deviceReceiptUnknown, true);
        assert.equal(state.body.presentationUnknown, true);
        assert.equal(state.body.thisDeviceEnrolled, true);
        assert.equal(state.body.thisDeviceProviderAcceptedRecently, true);
        assert.equal(state.body.lastDeviceReceiptAt, receipt, 'endpoint history is reported only as history');
        assert.equal(state.body.queued, false);
        assert.doesNotMatch(state.sends[0].body, /working on this device|banner.*shown|sound.*played/i);
        assert.ok(state.selected.some((columns) => columns.includes('last_receipt_at')));
        assert.ok(state.scopes.some(([table, column, value]) => table === 'push_subscriptions' && column === 'user_id' && value === USER));
        assert.doesNotMatch(JSON.stringify(state.body), /web\.push\.apple\.com/, 'endpoint capabilities are not returned');
    });
}

for (const options of [{ queryError: { message: 'unavailable' } }, { queryThrows: true }, { rows: null }]) {
    test('an unreadable subscription report stays unknown: ' + JSON.stringify(options), async () => {
        const state = await route(options);
        assert.equal(state.body.providerAccepted, true, 'a read failure does not undo provider acceptance');
        assert.equal(state.body.deviceStatusUnknown, true);
        assert.equal(state.body.thisDeviceEnrolled, null);
        assert.equal(state.body.thisDeviceProviderAcceptedRecently, null);
        assert.equal(state.body.thisDevice, null);
        assert.doesNotMatch(state.body.thisDeviceReason || '', /not enrolled|not registered/i);
        assert.equal(state.body.presentationUnknown, true);
        const adapted = await client(state.body);
        assert.equal(adapted.result.thisDeviceProviderAcceptedRecently, null);
        const view = await click(adapted.result);
        assert.equal(view.toasts[0].message, 'Test sent to your account. Delivery to this device remains unconfirmed.');
        assert.deepEqual(view.subscribed, [], 'an unreadable report cannot change enrollment state');
    });
}

test('a confirmed absent subscription is distinguished from an unreadable one and a queue', async () => {
    const state = await route({ rows: [], delivery: { sent: false, accepted: 0, outboxId: OUTBOX, reason: 'queued_for_retry' } });
    assert.equal(state.body.thisDeviceEnrolled, false);
    assert.equal(state.body.deviceStatusUnknown, false);
    assert.equal(state.body.providerAccepted, false);
    assert.equal(state.body.reason, 'no_subscription');
    assert.equal(state.body.queued, false);
});

test('another device accepting a test never establishes that this device is enrolled', async () => {
    const state = await route({ rows: [activePhone({ endpoint: ENDPOINT + '-other' })] });
    assert.equal(state.body.providerAccepted, true);
    assert.equal(state.body.thisDeviceEnrolled, false);
    assert.equal(state.body.thisDevice, false);
    assert.equal(state.body.lastDeviceReceiptAt, null);
});

test('a recent sibling acceptance does not hide the enrolled phone having no recent acceptance through the API, adapter and handler', async () => {
    const api = await route({ rows: [
        activePhone({ last_used_at: OLD }),
        activePhone({ endpoint: ENDPOINT + '-sibling', device_label: 'Fixture Desktop' }),
    ] });
    assert.equal(api.body.providerAccepted, true);
    assert.equal(api.body.thisDeviceEnrolled, true);
    assert.equal(api.body.deviceStatusUnknown, false);
    assert.equal(api.body.thisDevice, false, 'the legacy device distinction remains available');
    assert.equal(api.body.thisDeviceProviderAcceptedRecently, false);
    assert.deepEqual(api.body.devices, [
        { label: 'Fixture Phone', reached: false },
        { label: 'Fixture Desktop', reached: true },
    ]);
    const adapted = await client(api.body);
    assert.equal(adapted.result.providerAccepted, true);
    assert.equal(adapted.result.thisDeviceEnrolled, true);
    assert.equal(adapted.result.thisDeviceProviderAcceptedRecently, false);
    assert.equal(adapted.result.deviceReceiptUnknown, true);
    assert.equal(adapted.result.presentationUnknown, true);
    const view = await click(adapted.result);
    assert.deepEqual(view.toasts, [{ type: 'info', message: 'Test sent to your account. Delivery to this device remains unconfirmed.' }]);
    assert.equal(view.loaded, 1);
});

test('a queued test without provider acceptance is reported as queued', async () => {
    const state = await route({ rows: [activePhone({ last_used_at: OLD })], delivery: { sent: false, accepted: 0, outboxId: OUTBOX, reason: 'queued_for_retry' } });
    assert.equal(state.body.providerAccepted, false);
    assert.equal(state.body.queued, true);
    assert.equal(state.body.thisDeviceEnrolled, true);
    assert.equal(state.body.thisDeviceProviderAcceptedRecently, false);
    assert.equal(state.body.presentationUnknown, true);
});

test('a send with no durable queue row cannot claim that it is queued', async () => {
    const state = await route({ delivery: { sent: false, accepted: 0, outboxId: null, reason: 'outbox_insert_failed' } });
    assert.equal(state.body.providerAccepted, false);
    assert.equal(state.body.queued, false);
});

for (const reason of ['mute_all', 'push_disabled']) {
    test('the self-test still respects the explicit stop preference: ' + reason, async () => {
        const state = await route({ delivery: { skipped: true, sent: false, accepted: 0, reason } });
        assert.equal(state.body.providerAccepted, false);
        assert.equal(state.body.queued, false);
        assert.equal(state.body.reason, reason);
        assert.ok(state.body.hint);
        assert.equal(state.lookups, 0);
    });
}

test('authentication, admin targeting, configuration and method boundaries remain enforced', async () => {
    for (const [options, status] of [
        [{ method: 'GET' }, 405], [{ configured: false }, 503],
        [{ user: null }, 401], [{ body: { user_id: OTHER } }, 403],
    ]) {
        const state = await route(options);
        assert.equal(state.status, status);
        assert.equal(state.sends.length, 0);
    }
    const limited = await route({ limited: true });
    assert.equal(limited.sends.length, 0);
    const admin = await route({ role: 'admin', body: { user_id: OTHER, endpoint: ENDPOINT } });
    assert.equal(admin.sends[0].userId, OTHER);
    assert.equal(admin.sends[0].event, 'admin_test');
    assert.equal(admin.body.thisDeviceEnrolled, null, 'a caller endpoint is not another user device');
});

test('the real client heals first and passes the explicit diagnostic states without promoting a receipt', async () => {
    const api = await route({ rows: [activePhone({ last_receipt_at: RECENT })] });
    const state = await client(api.body);
    assert.equal(state.order[0], 'enroll');
    assert.deepEqual(state.order[1], { url: '/api/push/test', body: { endpoint: ENDPOINT } });
    assert.equal(state.result.providerAccepted, true);
    assert.equal(state.result.thisDeviceEnrolled, true);
    assert.equal(state.result.thisDeviceProviderAcceptedRecently, true);
    assert.equal(state.result.deviceReceiptUnknown, true);
    assert.equal(state.result.presentationUnknown, true);
    assert.equal(state.result.lastDeviceReceiptAt, RECENT);
});

test('the client remains honest with an older deployed test API', async () => {
    const state = await client({ ok: true, sent: 1, thisDevice: true });
    assert.equal(state.result.providerAccepted, true);
    assert.equal(state.result.deviceReceiptUnknown, true);
    assert.equal(state.result.presentationUnknown, true);
    assert.equal(state.result.thisDeviceEnrolled, null, 'legacy acceptance is not an enrollment observation');
    assert.equal(state.result.thisDeviceProviderAcceptedRecently, null, 'an older report cannot fill an explicit observation');
});

test('the client preserves queue and missing-subscription outcomes', async () => {
    for (const response of [
        { ok: false, providerAccepted: false, queued: true, thisDeviceEnrolled: true, reason: 'queued_for_retry' },
        { ok: false, providerAccepted: false, queued: false, thisDeviceEnrolled: false, reason: 'no_subscription' },
    ]) {
        const state = await client(response);
        assert.equal(state.result.queued, response.queued);
        assert.equal(state.result.thisDeviceEnrolled, response.thisDeviceEnrolled);
        assert.equal(state.result.reason, response.reason);
    }
});

test('the client does not retry a failed enrollment, HTTP request or network request', async () => {
    const enrollment = await client({}, { enrolled: { ok: false, error: 'fixture refusal' } });
    assert.equal(enrollment.result.ok, false);
    assert.equal(enrollment.order.length, 1);
    for (const options of [{ status: 500 }, { failFetch: true }]) {
        const state = await client({ error: 'fixture failure' }, options);
        assert.equal(state.result.ok, false);
        assert.equal(state.order.length, 2);
    }
});

test('the actual settings handler reports a sent test without declaring display success', async () => {
    for (const recent of [true, false, null]) {
        const state = await click({ ok: recent, thisDevice: recent, providerAccepted: true, thisDeviceEnrolled: true, thisDeviceProviderAcceptedRecently: recent, sent: 1, deviceReceiptUnknown: true, presentationUnknown: true });
        assert.deepEqual(state.toasts, [{ type: 'info', message: recent === true
            ? 'Test sent. Check this device for the notification.'
            : 'Test sent to your account. Delivery to this device remains unconfirmed.' }]);
        assert.equal(state.loaded, 1);
        assert.deepEqual(state.busy, [true, false]);
    }
    assert.match(TOGGLE, /Notification Center/);
    assert.match(TOGGLE, /Banners, Sounds, Silent Mode, And Focus/);
    assert.doesNotMatch(TOGGLE, /Last Time A Notification Actually Appeared/i);
});

test('the actual settings handler distinguishes queued, missing and unknown device states', async () => {
    const queued = await click({ ok: false, providerAccepted: false, queued: true, thisDeviceEnrolled: true });
    assert.equal(queued.toasts[0].message, 'Test saved for retry. Delivery has not been confirmed.');
    assert.doesNotMatch(queued.toasts[0].message, /^Test sent/);
    const absent = await click({ ok: false, providerAccepted: true, thisDeviceEnrolled: false, reason: 'no_subscription' });
    assert.equal(absent.toasts[0].type, 'error');
    assert.match(absent.toasts[0].message, /not registered/i);
    const unknown = await click({ ok: false, providerAccepted: true, thisDeviceEnrolled: null, deviceStatusUnknown: true });
    assert.equal(unknown.toasts[0].message, 'Test sent to your account. Delivery to this device remains unconfirmed.');
    assert.doesNotMatch(unknown.toasts[0].message, /not registered|not enrolled/i);
});

test('busy and unmounted settings do not send duplicate tests or update a departed screen', async () => {
    const busy = await click({}, { testing: true });
    assert.equal(busy.calls, 0);
    const departed = await click({ providerAccepted: true }, { mounted: false });
    assert.equal(departed.calls, 1);
    assert.equal(departed.toasts.length, 0);
    assert.equal(departed.loaded, 0);
});

test('lock-screen test acknowledges first and then sends once to this enrollment only', async () => {
    const body = { lockScreen: true, endpoint: ENDPOINT, title: 'ignored', delaySeconds: 0 };
    const state = await route({ body });
    assert.equal(state.status, 202);
    assert.equal(state.body.deviceReceiptUnknown, true);
    assert.equal(state.body.presentationUnknown, true);
    assert.equal(state.sends.length, 0);
    assert.equal(state.delay, 40000);
    assert.ok(state.scopes.some(([t,k,v]) => t === 'push_subscriptions' && k === 'user_id' && v === USER));
    state.release();
    await state.task;
    assert.equal(state.sends.length, 1);
    assert.equal(state.sends[0].event, 'self_test');
    assert.equal(state.sends[0].userId, USER);
    assert.equal(state.sends[0].testEndpoint, ENDPOINT);
    assert.equal(state.body.testTag, 'lock-test-aaaaaaaa-0000-4000-8000-000000000123');
    assert.equal(state.sends[0].tag, state.body.testTag);
    assert.equal(state.body.testId, '000291');
    assert.equal(state.sends[0].body, 'Lock Screen Test ' + state.body.testId);
    for (const request of [{ rows: [] }, { user: null }, { limited: true }, { queryError: {} },
        { body: { lockScreen: true } }, { role: 'admin', body: { ...body, user_id: OTHER } }]) {
        const refused = await route({ body, ...request });
        assert.ok(refused.status >= 400);
        assert.equal(refused.task, undefined);
        assert.equal(refused.sends.length, 0);
    }
});

test('lock test client requests just the active endpoint and never reenrolls an opted-out device', async () => {
    const start = CLIENT.indexOf('export async function requestLockScreenTest()');
    const end = CLIENT.indexOf('\n}', start) + 2;
    const requests = [];
    const context = {
        isOptedOut: () => false, notificationPermission: () => 'granted',
        getLocalSubscriptionEndpoint: async () => ENDPOINT,
        authHeaders: () => ({}), withTimeout: async p => p,
        fetch: async (url, init) => {
            requests.push([url, JSON.parse(init.body)]);
            return {status: 202, json: async () => ({testId:'12345'})};
        },
    };
    vm.runInNewContext(CLIENT.slice(start,end).replace('export ', '') + '\nglobalThis.run = requestLockScreenTest;',context);
    assert.equal((await context.run()).testId, '12345');
    context.isOptedOut = () => true;
    assert.equal(await context.run(), null);
    assert.deepEqual(requests, [['/api/push/test', {endpoint:ENDPOINT, lockScreen:true}]]);
});

test('the lock test handles a double tap once and ignores a response after an account switch', async () => {
    const start = TOGGLE.indexOf('const handleLockTest = async () => {');
    const end = TOGGLE.indexOf('\n    };', start) + 7;
    let release, calls = 0, current = USER;
    const remembered = [];
    const context = {
        testing: false, lockRequest: { current: false }, muteAll: false,
        mounted: { current: true }, account: USER, getAuthUserId: () => current,
        setTesting() {}, checkVersion: { current: 0 }, setLockTest() {},
        requestLockScreenTest() {
            calls++;
            return new Promise(resolve => { release = resolve; });
        },
        rememberLockTest(account, result) { remembered.push(account); return result; },
        toast() { assert.fail('no late or duplicate notification'); },
    };
    vm.runInNewContext(TOGGLE.slice(start, end) + '\nglobalThis.run = handleLockTest;', context);
    const first = context.run();
    await context.run();
    assert.equal(calls, 1);
    current = OTHER;
    release({ testId: '000291' });
    await first;
    assert.deepEqual(remembered, []);
    assert.equal(context.lockRequest.current, false);
    current = USER;
    const next = context.run();
    release({ testId: '000292' });
    await next;
    assert.deepEqual(remembered, [USER]);
    assert.match(TOGGLE, /document\.addEventListener\('visibilitychange', refresh\)/);
    assert.match(TOGGLE, /Only You Can Confirm Where It Appeared/);
});
