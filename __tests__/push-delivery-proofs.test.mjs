// Delivery proofs (2026-12-11, lane L2).
//
// 1. Important pushes (club join notices, messages, seat offers...) carry a
//    per-device receipt on BOTH delivery paths: the dispatcher and the
//    immediate deliverPushNow path that message and inline sends use. The
//    service workers acknowledge whatever receipt they are handed, so the
//    allowlist alone decides which notices can prove display.
// 2. A weekly rakeback push held by quiet hours is released without a due
//    time push_outbox's CHECK refuses, so the run never fails and the row is
//    delivered once the window opens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import * as gate from '../src/lib/push/push-gate.js';
import * as turnedOff from '../src/lib/notifications/turnedOff.mjs';
import * as joinDevices from '../src/lib/push/joinDeviceDelivery.mjs';
import * as deviceReceipt from '../src/lib/push/device-receipt.js';
import * as pushDigest from '../src/lib/push/push-digest.mjs';
import * as pushActions from '../src/lib/push/push-actions.mjs';
import * as deliveryPolicy from '../src/lib/notifications/deliveryPolicy.mjs';
import * as operationalCopy from '../src/lib/notifications/operationalCopy.mjs';

function load(path, modules) {
    const source = readFileSync(new URL(path, import.meta.url), 'utf8');
    const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const exports = {};
    new Function('require', 'exports', code)(id => {
        assert.ok(id in modules, `Unexpected dependency ${id}`);
        return modules[id];
    }, exports);
    return exports;
}

const OUTBOX = '00000000-0000-4000-8000-0000000000a1';
const USER = '00000000-0000-4000-8000-0000000000b1';
const WEB = '00000000-0000-4000-8000-0000000000c1';
const NATIVE = '00000000-0000-4000-8000-0000000000c2';

function deliverFixture() {
    const sends = [], mints = [];
    const subs = [{ id: WEB, user_id: USER, endpoint: 'https://web.push.apple.com/x', transport: 'webpush' },
        { id: NATIVE, user_id: USER, endpoint: 'fcm-token', transport: 'fcm' }];
    const db = {
        from() {
            const q = { select() { return q; }, eq() { return q; }, update() { return q; },
                then(resolve) { return Promise.resolve({ data: subs, error: null }).then(resolve); } };
            return q;
        },
        async rpc(name, args) { mints.push({ name, args }); return { data: true, error: null }; },
    };
    const mod = load('../src/lib/push/push-deliver.js', {
        '../notifications/deliveryPolicy.mjs': deliveryPolicy,
        './web-push': { isPushConfigured: () => true },
        './fcm': { isFcmConfigured: () => true },
        './send-push': { sendPush: async (sub, payload) => { sends.push({ sub, payload }); return { ok: true }; }, SUBSCRIPTION_COLUMNS: '*' },
        './device-receipt': deviceReceipt,
        './receipt-gap.mjs': { notePushAccepted: async () => false },
    });
    return { db, sends, mints, deliverPushNow: mod.deliverPushNow };
}

for (const event of ['club_invite_joined', 'new_message']) {
    test(`the immediate path gives a ${event} push a receipt on its Web Push device only`, async () => {
        const f = deliverFixture();
        const payload = { title: 'T', body: 'B', data: { event, outboxId: OUTBOX } };
        const result = await f.deliverPushNow(f.db, USER, payload);
        assert.equal(result.accepted, 2);
        assert.equal(f.mints.length, 1, 'only the Web Push device is minted');
        assert.equal(f.mints[0].name, 'fn_mint_push_receipt');
        assert.equal(f.mints[0].args.p_outbox_id, OUTBOX);
        assert.equal(f.mints[0].args.p_subscription_id, WEB);
        const web = f.sends.find(s => s.sub.id === WEB).payload;
        const native = f.sends.find(s => s.sub.id === NATIVE).payload;
        assert.equal(web.data.receipt.id, OUTBOX);
        assert.equal(deviceReceipt.hashReceiptToken(web.data.receipt.token), f.mints[0].args.p_token_sha256);
        assert.equal(native.data.receipt, undefined);
        assert.equal(payload.data.receipt, undefined, 'the shared payload is never mutated');
    });
}

test('the immediate path mints nothing for an unlisted event or a push without an outbox row', async () => {
    for (const payload of [{ title: 'T', data: { event: 'friend_request', outboxId: OUTBOX } },
        { title: 'T', data: { event: 'new_message' } }]) {
        const f = deliverFixture();
        await f.deliverPushNow(f.db, USER, payload);
        assert.equal(f.mints.length, 0);
        assert.ok(f.sends.every(s => s.payload === payload));
    }
});

test('a failed mint still sends the push unchanged', async () => {
    const f = deliverFixture();
    f.db.rpc = async () => { throw new Error('offline'); };
    const payload = { title: 'T', data: { event: 'club_invite_joined', outboxId: OUTBOX } };
    const result = await f.deliverPushNow(f.db, USER, payload);
    assert.equal(result.accepted, 2);
    assert.ok(f.sends.every(s => s.payload === payload));
});

test('both service workers acknowledge a join-notice receipt after showing it, whatever the event', () => {
    for (const file of ['../public/push/sw.js', '../worker/index.js']) {
        const source = readFileSync(new URL(file, import.meta.url), 'utf8');
        const start = source.indexOf('function readDeliveryReceipt(');
        assert.ok(start > 0, file);
        const body = source.slice(start, source.indexOf('\n}\n', start) + 2);
        assert.doesNotMatch(body, /event/, `${file} must not filter receipts by event`);
        const read = new Function(`${body}; return readDeliveryReceipt;`)();
        const token = 'a'.repeat(64);
        assert.deepEqual(read({ event: 'club_invite_joined', outboxId: OUTBOX, receipt: { id: OUTBOX, token } }), { id: OUTBOX, token });
        assert.match(source, /sendDeliveryReceipt\(deliveryReceipt, displayed \? 'displayed' : 'received'\)/, file);
    }
});

function dispatchFixture({ quiet }) {
    const now = Date.now();
    const hour = new Date(now).getUTCHours();
    const row = { id: OUTBOX, recipient_user_id: USER, event: 'weekly_rakeback_credit', title: 'Rakeback', body: 'Credited',
        url: '/hub', status: 'pending', attempts: 0, accounting_notification_id: null, next_attempt_at: null,
        created_at: new Date(now - 3 * 3600_000).toISOString() };
    const state = { rows: [row], runs: [], sends: [], slot: false,
        prefs: [{ user_id: USER, push_enabled: true, mute_all: false, push_type_prefs: null, daily_push_cap: 0,
            quiet_hours_start: quiet ? (hour + 23) % 24 : null, quiet_hours_end: quiet ? (hour + 1) % 24 : null, quiet_hours_tz: 'UTC' }] };
    function from(table) {
        const filters = []; let patch = null, inserted = null, single = false;
        const q = {
            select() { return q; }, update(v) { patch = v; return q; }, insert(v) { inserted = v; return q; },
            eq(k, v) { filters.push(r => r[k] === v); return q; }, in(k, v) { filters.push(r => v.includes(r[k])); return q; },
            gte() { return q; }, limit() { return q; }, maybeSingle() { single = true; return q; },
            then(resolve, reject) { return Promise.resolve().then(() => {
                if (inserted) {
                    if (state.slot) return { data: null, error: { code: '23505' } };
                    state.slot = true; return { data: { id: 'run' }, error: null };
                }
                const source = table === 'push_outbox' ? state.rows : table === 'push_subscriptions'
                    ? state.subs || [{ id: WEB, user_id: USER, is_active: true, endpoint: 'x', transport: 'webpush' }]
                    : table === 'notification_preferences' ? state.prefs : table === 'user_notification_preferences' ? [] : state.runs;
                const matches = source.filter(r => filters.every(fn => fn(r)));
                if (patch && table === 'push_outbox') {
                    // push_outbox CHECK accounting_push_deferral_requires_typed_receipt.
                    for (const r of matches) {
                        const next = { ...r, ...patch };
                        if (next.next_attempt_at != null && next.accounting_notification_id == null) {
                            return { data: null, error: { code: '23514', message: 'accounting_push_deferral_requires_typed_receipt' } };
                        }
                    }
                }
                if (patch) for (const r of matches) Object.assign(r, patch);
                return { data: single ? (matches[0] || null) : matches.map(r => ({ ...r })), error: null };
            }).then(resolve, reject); },
        };
        return q;
    }
    const db = { from, async rpc(name) {
        if (name === 'hg_due_offers') {
            state.expirations = (state.expirations || 0) + 1;
            return { data: { ok: true, processed: 0 }, error: null };
        }
        if (name === 'hg_alert_dispatch') return state.alerts;
        if (name === 'requeue_stuck_push_outbox') return { data: 0, error: null };
        if (name === 'fn_mint_push_receipt') return { data: false, error: null };
        assert.equal(name, 'claim_push_outbox_batch');
        const claimed = state.rows.filter(r => r.status === 'pending' && r.attempts < 5);
        for (const r of claimed) Object.assign(r, { status: 'processing', claimed_at: new Date().toISOString(), attempts: r.attempts + 1 });
        return { data: claimed.map(r => ({ ...r })), error: null };
    }};
    const sendModule = { sendPush: async (sub, payload) => { state.sends.push(payload); return { ok: true }; }, SUBSCRIPTION_COLUMNS: '*' };
    const cron = load('../pages/api/cron/push-dispatch.js', {
        '../../../src/lib/push/satellite-award-messages.mjs': { dispatchSatelliteAwardMessages: async () => ({ sent: 0, skipped: 0, deferred: 0 }) },
        '../../../src/lib/email/weeklyRakeback.mjs': { deliverWeeklyRakebackEmails: async () => ({ sent: 0, unconfirmed: 0 }) },
        '../../../src/lib/push/homeGameEmail.mjs': { deliverHomeGameAlertEmails: async () => ({ sent: 0, unconfirmed: 0 }) },
        '../../../src/lib/home-games/hostNotices.mjs': { sendHostNotices: async () => ({ due: false }) },
        '../../../src/lib/home-games/importServer.mjs': { publicImports: async () => ({ listings: [] }) },
        '../../../src/lib/home-games/foundGames.mjs': Object.fromEntries(['remindSavedGames', 'askAfterGames', 'tellNewGames', 'tellPokerWeek'].map((name) => [name, async () => ({ due: false })])),
        '../../../src/lib/home-games/savedSearchAlerts.mjs': { sweepSavedSearchAlerts: async () => ({ paused: false, claimed: 0, checked: 0, alerted: 0, failed: 0, skipped: 0 }) },
        '../../../src/lib/push/clubJoinEmail.mjs': { deliverClubJoinEmails: async () => ({ sent: 0, unconfirmed: 0 }) },
        '../../../src/lib/notifications/deliveryPolicy.mjs': deliveryPolicy,
        '../../../src/lib/supabaseServerClient': { createClient: () => db },
        '../../../src/utils/cron-auth': { validateCronAuth: () => true },
        '../../../src/lib/cronHealth': { withCronHealth: (_n, h) => h },
        '../../../src/lib/push/web-push': { isPushConfigured: () => true },
        '../../../src/lib/push/send-push': sendModule,
        '../../../src/lib/push/push-deliver': { recordSendFailure: async () => false },
        '../../../src/lib/push/accounting-delivery': { isAccountingPush: () => false },
        '../../../src/lib/push/operational-push-routing.mjs': { routeOperationalPushRows: async (_c, rows) => ({ remaining: rows, routed: 0, pending: 0 }), routeQueuedOperationalPushes: async () => ({ routed: 0, pending: 0 }) },
        '../../../src/lib/push/tournament-reminder-delivery': { isTournamentReminder: () => false },
        '../../../src/lib/push/push-gate': gate,
        // 2026-12-17: a notification stored turned off is never pushed (the real check).
        '../../../src/lib/notifications/turnedOff.mjs': turnedOff,
        '../../../src/lib/push/device-receipt': deviceReceipt,
        '../../../src/lib/push/joinDeviceDelivery.mjs': joinDevices,
        '../../../src/lib/push/receipt-gap.mjs': { notePushAccepted: async () => false },
        '../../../src/lib/push/sms-backup.mjs': { dispatchNoticeSmsBackups: async () => ({ candidates: 0 }) },
        '../../../src/lib/push/push-digest.mjs': pushDigest,
        '../../../src/lib/push/push-actions.mjs': pushActions,
        '../../../src/lib/notifications/operationalCopy.mjs': operationalCopy,
    });
    const run = async () => {
        state.slot = false;
        const res = { code: 0, body: null, setHeader() {}, status(n) { this.code = n; return this; }, json(b) { this.body = b; return this; } };
        await cron.default({}, res); return res;
    };
    return { state, row, run };
}

test('a weekly rakeback push held by quiet hours is released without a refused due time and sent once allowed', async () => {
    const f = dispatchFixture({ quiet: true });
    for (let minute = 0; minute < 6; minute++) {
        const res = await f.run();
        assert.equal(res.code, 200, JSON.stringify(res.body));
        assert.equal(res.body.deferred, 1);
        assert.equal(f.row.status, 'pending');
        assert.equal(f.row.attempts, 0, 'waiting never spends an attempt');
        assert.equal(f.row.next_attempt_at, null);
        assert.equal(f.row.failure_reason, 'quiet_hours');
    }
    assert.equal(f.state.sends.length, 0);
    // Off is 0 to 0. Null is a player who never chose, who has the default window.
    f.state.prefs[0].quiet_hours_start = 0; f.state.prefs[0].quiet_hours_end = 0;
    const res = await f.run();
    assert.equal(res.code, 200);
    assert.equal(f.row.status, 'sent');
    assert.equal(f.state.sends.length, 1);
});

test('a once-only rakeback notice waits out the night and still arrives, and nobody without a device is kept waiting', async () => {
    const f = dispatchFixture({ quiet: true });
    Object.assign(f.row, { event: 'rakeback_received', created_at: new Date(Date.now() - 5 * 60_000).toISOString() });
    assert.equal((await f.run()).body.deferred, 1);
    assert.deepEqual([f.row.status, f.row.attempts, f.row.failure_reason], ['pending', 0, 'quiet_hours']);
    f.row.created_at = new Date(Date.now() - 9 * 3600_000).toISOString();
    f.state.prefs[0].quiet_hours_start = 0; f.state.prefs[0].quiet_hours_end = 0;
    assert.equal((await f.run()).code, 200);
    assert.equal(f.row.status, 'sent', 'a row held for the night is not stale in the morning');

    const stale = dispatchFixture({ quiet: false });
    Object.assign(stale.row, { event: 'rakeback_received', created_at: new Date(Date.now() - 9 * 3600_000).toISOString() });
    Object.assign(stale.state.prefs[0], { quiet_hours_start: 0, quiet_hours_end: 0 });
    await stale.run();
    assert.deepEqual([stale.row.status, stale.row.failure_reason], ['skipped', 'too_stale_to_deliver'], 'an old row nobody held still is');

    const none = dispatchFixture({ quiet: true });
    Object.assign(none.row, { event: 'rakeback_received', created_at: new Date().toISOString() });
    none.state.subs = [];
    await none.run();
    assert.deepEqual([none.row.status, none.row.failure_reason], ['skipped', 'no_subscription']);
});

test('Home Game dispatch validates the original notification, consent and seat deadline', async () => {
    for (const outcome of ['allowed','expired','muted','unavailable']) {
        const f = dispatchFixture({quiet:false});
        Object.assign(f.row, {event:'home_game_seat', related_entity_id:WEB, created_at:new Date().toISOString(),
            url:'/hub/home-games/group?lineupEvent=' + USER + '&rsvpAction=seat#lineup'});
        f.state.alerts = outcome === 'unavailable' ? {error:{code:'missing'}} : {
            data: outcome === 'muted' ? {} : { [WEB]:{expires:new Date(Date.now()+(outcome === 'expired' ? -60000 : 60000)).toISOString()} },
        };
        const response = await f.run();
        assert.equal(f.state.expirations,1);
        assert.equal(f.state.sends.length,outcome === 'allowed' ? 1 : 0);
        assert.equal(response.code,outcome === 'unavailable' ? 503 : 200);
        if (outcome === 'allowed') {
            assert.equal(f.state.sends[0].data.actionUrls.seat,f.row.url);
            assert.ok(f.state.sends[0].data.expiresAt>Date.now());
        } else if (outcome === 'unavailable') {
            assert.equal(f.row.status,'pending');
            assert.equal(f.row.attempts,0);
        } else assert.equal(f.row.status,'skipped');
    }
});

test('dispatch delivers specific Home Game action URLs from the authenticated gate',async()=>{
    const f=dispatchFixture({quiet:false});
    const base='/hub/home-games/group?lineupEvent='+USER;
    Object.assign(f.row,{event:'home_game_reminder',related_entity_id:WEB,created_at:new Date().toISOString(),url:base+'#lineup'});
    f.state.alerts={data:{[WEB]:{intent:'confirmed'}}};
    assert.equal((await f.run()).code,200);
    assert.equal(f.state.sends.length,1);
    assert.deepEqual(f.state.sends[0].data.actionUrls,{view:base+'#lineup',calendar:base+'&rsvpAction=calendar#lineup'});
});
