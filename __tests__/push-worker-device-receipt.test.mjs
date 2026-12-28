/**
 * PER-PUSH DEVICE RECEIPT (2026-11-11). Runs the real source of BOTH push
 * workers (public/push/sw.js, which owns current enrollments, and the root
 * worker/index.js for legacy rows) in a controlled service-worker global and
 * dispatches real push events at them. Proves: a push carrying data.receipt is
 * acknowledged exactly once to /api/push/delivery-receipt, as 'displayed' after
 * the banner or 'received' when the OS refused it; a failed acknowledgement
 * never stops or repeats a notification; a push without a receipt sends none.
 *
 * It does not prove a physical device displayed anything.
 *
 * Run: node --test __tests__/push-worker-device-receipt.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const WORKERS = ['public/push/sw.js', 'worker/index.js'];
const ENDPOINT = 'https://web.push.apple.com/test-endpoint';
const RECEIPT = { id: 'aaaaaaaa-0000-4000-8000-000000000001', token: 'ab'.repeat(32) };
const PATH = '/api/push/delivery-receipt';

function loadWorker(file, { showNotification, fetchImpl, visibleClient = false, storage } = {}) {
    const listeners = {};
    const fetches = [];
    const shown = [];
    const self = {
        caches: storage,
        addEventListener: (type, fn) => { listeners[type] = fn; },
        skipWaiting: () => {},
        clients: {
            claim: async () => {},
            matchAll: async () => visibleClient ? [{ visibilityState: 'visible', focused: true, postMessage() {} }] : [],
            openWindow: async () => null,
        },
        location: { origin: 'https://smarter.poker' },
        navigator: {},
        atob: (s) => Buffer.from(s, 'base64').toString('binary'),
        registration: {
            getNotifications: async () => [],
            showNotification: showNotification || (async (title, options) => { shown.push({ title, options }); }),
            pushManager: { getSubscription: async () => ({ endpoint: ENDPOINT }) },
        },
    };
    const fetch = async (url, init) => {
        fetches.push({ url, init });
        if (fetchImpl) return fetchImpl(url, init);
        return { ok: true, status: 200 };
    };
    // worker/index.js is an ES module bundled by next-pwa; strip import lines
    // so the push handler can run in a plain script context.
    const source = readFileSync(join(ROOT, file), 'utf8').replace(/^import .*$/gm, '');
    vm.runInNewContext(source, { self, fetch, console, URL, setTimeout, clearTimeout, Response, caches: {} });
    return { listeners, fetches, shown };
}

async function dispatchPush(worker, payload) {
    let settled;
    worker.listeners.push({
        data: { json: () => payload, text: () => JSON.stringify(payload) },
        waitUntil: (p) => { settled = p; },
    });
    assert.ok(settled, 'the push handler must extend the event lifetime with waitUntil');
    await settled;
}

const escalation = (receipt = RECEIPT) => ({
    title: 'Reliability Escalation', body: 'Engine', url: '/hub/messenger', tag: 'reliability:x',
    data: { event: 'reliability_escalation', outboxId: RECEIPT.id, ...(receipt ? { receipt } : {}) },
});

for (const file of WORKERS) {
    test(file + ': Home Game proof is scoped and never copied to the banner', async()=>{
        const worker=loadWorker(file,{});
        const push=escalation({...RECEIPT,scope:'home'});
        push.data.event='home_game_reminder';
        await dispatchPush(worker,push);
        const acks=worker.fetches.filter(f=>f.url===PATH);
        assert.equal(acks.length,1);
        assert.deepEqual(JSON.parse(acks[0].init.body),{...RECEIPT,stage:'displayed',scope:'home'});
        assert.ok(!JSON.stringify(worker.shown).includes(RECEIPT.token));
    });
    test(file + ': ordinary nested metadata survives with the existing visible-app alert intent', async () => {
        for (const event of ['new_message', 'self_test']) {
            const worker = loadWorker(file, { visibleClient: true });
            await dispatchPush(worker, {
                title: 'New Message', body: 'A fixture message', url: '/hub/messenger',
                tag: 'message:fixture', data: { event, outboxId: RECEIPT.id },
            });
            assert.equal(worker.shown.length, 1, 'an open visible app must not suppress the notification');
            const options = worker.shown[0].options;
            assert.equal(options.data.event, event);
            assert.equal(options.data.outboxId, RECEIPT.id);
            assert.equal(options.data.url, '/hub/messenger');
            assert.equal(options.body, 'A Fixture Message', 'the existing title-case presentation is unchanged');
            assert.equal(options.tag, 'message:fixture');
            assert.equal(options.renotify, true, 'the existing tagged-message alert behavior is preserved');
            assert.equal('silent' in options, false, 'the app does not request silent presentation');
        }
    });

    test(file + ': top-level metadata remains authoritative with a nested fallback', async () => {
        for (const nested of [{}, { event: 'nested-event', outboxId: 'nested-id' }]) {
            const worker = loadWorker(file);
            await dispatchPush(worker, { title: 'Legacy Message', event: 'top-event', outboxId: 'top-id', data: nested });
            assert.equal(worker.shown[0].options.data.event, 'top-event');
            assert.equal(worker.shown[0].options.data.outboxId, 'top-id');
        }
        const worker = loadWorker(file);
        await dispatchPush(worker, { title: 'Nested Message', event: null, outboxId: null, data: { event: 'new_message', outboxId: RECEIPT.id } });
        assert.equal(worker.shown[0].options.data.event, 'new_message');
        assert.equal(worker.shown[0].options.data.outboxId, RECEIPT.id);
    });

    test(file + ': the minimal-options fallback retains ordinary metadata and its tag', async () => {
        const shown = [];
        const worker = loadWorker(file, {
            showNotification: async (title, options) => {
                shown.push({ title, options });
                if (shown.length === 1) throw new TypeError('options rejected');
            },
        });
        await dispatchPush(worker, { title: 'Message', tag: 'message:fixture', data: { event: 'new_message', outboxId: RECEIPT.id } });
        assert.equal(shown.length, 2);
        assert.equal(shown[1].options.data.event, 'new_message');
        assert.equal(shown[1].options.data.outboxId, RECEIPT.id);
        assert.equal(shown[1].options.tag, 'message:fixture');
        assert.equal(shown[1].options.renotify, false, 'the existing reduced-options fallback is unchanged');
        assert.equal(worker.fetches.filter((f) => f.url === '/api/push/receipt').length, 1);
    });

    test(file + ': only display metadata is copied and receipt tokens stay private', async () => {
        const worker = loadWorker(file);
        const payload = escalation();
        payload.data.privateField = 'PRIVATE-FIELD';
        payload.data.body = 'PRIVATE-BODY';
        await dispatchPush(worker, payload);
        assert.doesNotMatch(JSON.stringify(worker.shown), new RegExp(RECEIPT.token + '|PRIVATE-'));
        const acks = worker.fetches.filter((f) => f.url === PATH);
        assert.equal(acks.length, 1);
        assert.deepEqual(JSON.parse(acks[0].init.body), { ...RECEIPT, stage: 'displayed' });
    });

    test(file + ': accounting redaction stays canonical when nested metadata disagrees', async () => {
        const worker = loadWorker(file);
        await dispatchPush(worker, {
            title: 'PRIVATE-ACCOUNT', body: 'PRIVATE-AMOUNT', event: 'accounting_invoice',
            tag: 'accounting:fixture', renotify: true,
            data: { event: 'new_message', outboxId: RECEIPT.id, accountingNotificationId: 'invoice-id', privateField: 'PRIVATE-DETAIL' },
        });
        const shown = worker.shown[0];
        assert.equal(shown.title, 'New Accounting Notice');
        assert.equal(shown.options.body, 'Open Smarter Poker To View');
        assert.equal(shown.options.data.event, 'accounting_invoice');
        assert.equal(shown.options.data.outboxId, RECEIPT.id);
        assert.equal(shown.options.data.accountingNotificationId, 'invoice-id');
        assert.equal(shown.options.renotify, false);
        assert.doesNotMatch(JSON.stringify(shown), /PRIVATE-/);
    });

    test(`${file}: a displayed escalation is acknowledged once, after display`, async () => {
        const order = [];
        const worker = loadWorker(file, {
            showNotification: async () => { order.push('shown'); },
            fetchImpl: async (url) => { order.push(url); return { ok: true, status: 200 }; },
        });
        await dispatchPush(worker, escalation());
        const acks = worker.fetches.filter((f) => f.url === PATH);
        assert.equal(acks.length, 1);
        assert.deepEqual(JSON.parse(acks[0].init.body), { ...RECEIPT, stage: 'displayed' });
        assert.equal(acks[0].init.method, 'POST');
        assert.equal(acks[0].init.keepalive, true);
        assert.ok(order.indexOf('shown') < order.indexOf(PATH), 'acknowledged only after display');
        assert.equal(worker.fetches.filter((f) => f.url === '/api/push/receipt').length, 1, 'the endpoint receipt is unchanged');
    });

    test(`${file}: the minimal-options fallback still counts as displayed`, async () => {
        let calls = 0;
        const worker = loadWorker(file, {
            showNotification: async () => { calls += 1; if (calls === 1) throw new TypeError('options rejected'); },
        });
        await dispatchPush(worker, escalation());
        const acks = worker.fetches.filter((f) => f.url === PATH);
        assert.equal(acks.length, 1);
        assert.equal(JSON.parse(acks[0].init.body).stage, 'displayed');
    });

    test(`${file}: a banner the OS refused is acknowledged as received, not displayed`, async () => {
        const worker = loadWorker(file, { showNotification: async () => { throw new Error('refused'); } });
        await dispatchPush(worker, escalation());
        const acks = worker.fetches.filter((f) => f.url === PATH);
        assert.equal(acks.length, 1);
        assert.equal(JSON.parse(acks[0].init.body).stage, 'received');
    });

    test(`${file}: a failing acknowledgement never blocks or repeats the notification`, async () => {
        const worker = loadWorker(file, {
            fetchImpl: async (url) => { if (url === PATH) throw new Error('offline'); return { ok: true, status: 200 }; },
        });
        await dispatchPush(worker, escalation());
        assert.equal(worker.shown.length, 1);
        assert.equal(worker.fetches.filter((f) => f.url === PATH).length, 1, 'one attempt, no retry');
        const rejecting = loadWorker(file, { fetchImpl: async () => ({ ok: false, status: 404 }) });
        await dispatchPush(rejecting, escalation());
        assert.equal(rejecting.fetches.filter((f) => f.url === PATH).length, 1);
    });

    test(`${file}: a push without a valid receipt sends no acknowledgement`, async () => {
        for (const receipt of [null, { id: RECEIPT.id, token: 'short' }, { id: 5, token: RECEIPT.token }, 'x']) {
            const worker = loadWorker(file);
            await dispatchPush(worker, escalation(receipt));
            assert.equal(worker.shown.length, 1);
            assert.equal(worker.fetches.filter((f) => f.url === PATH).length, 0, JSON.stringify(receipt));
        }
    });
}

test('closed-app test persists only the matching device outcome across a Settings restart', async () => {
    const testTag = 'lock-test-aaaaaaaa-0000-4000-8000-000000000123';
    const request = { testTag, delaySeconds: 40, testId: '000291' };
    const payload = { title: 'Smarter Poker', body: 'Lock Screen Test 000291', tag: testTag, data: { event: 'self_test' } };
    const local = new Map();
    let record, clock = 100000;
    const storage = { open: async name => {
        assert.equal(name, 'sp-lock-test-v1');
        return {
            put: async (key, res) => {
                assert.equal(key, '/push/last-lock-test');
                record = await res.json();
            },
            match: async key => key === '/push/last-lock-test' && record && Response.json(record),
        };
    }};
    function reopen() {
        const context = {
            Date: { now: () => clock }, window: { caches: storage },
            localStorage: { getItem: key => local.get(key) || null, setItem: (key, value) => local.set(key, value) },
        };
        const source = readFileSync(join(ROOT, 'src/lib/push/lockTestResult.mjs'), 'utf8').replace(/export function|export async function/g, match => match.slice(7));
        vm.runInNewContext(source, context);
        return context;
    }
    assert.equal(reopen().rememberLockTest('a', request).stage, 'pending');
    assert.equal(await reopen().checkLockTest('b'), null);
    clock += 41000;
    const worker = loadWorker(WORKERS[0], { storage });
    const stage = async () => (await reopen().checkLockTest('a')).stage;
    assert.equal(await stage(), 'unknown');
    await dispatchPush(worker, { ...payload, data: { event: 'admin_test' } });
    assert.equal(record, undefined);
    await dispatchPush(worker, { ...payload, tag: testTag.replace('aaaaaaaa','bbbbbbbb') });
    assert.equal(await stage(), 'unknown', 'same visible digits are insufficient');
    await dispatchPush(worker, payload);
    assert.equal(await stage(), 'accepted');
    assert.deepEqual(record, { tag: testTag, stage: 'accepted' });
    assert.equal(worker.shown.length, 3);
    assert.equal(await reopen().checkLockTest('b'), null);
    record = null;
    const refused = loadWorker(WORKERS[0], { storage, showNotification: async () => { throw new Error('denied'); } });
    await dispatchPush(refused, payload);
    assert.equal(await stage(), 'received');
    const broken = loadWorker(WORKERS[0], { storage: { open: async () => { throw new Error('quota'); } } });
    await dispatchPush(broken, payload);
    assert.equal(broken.shown.length, 1);
    clock += 86400000;
    assert.equal(await reopen().checkLockTest('a'), null);
});
