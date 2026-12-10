import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import * as gate from '../src/lib/push/push-gate.js';

const SENDER = '11111111-1111-4111-8111-111111111111';
const RECIPIENT = '22222222-2222-4222-8222-222222222222';
const REQUEST = '44444444-4444-4444-8444-444444444444';
const OUTBOX = '77777777-7777-4777-8777-777777777777';
const SECOND_OUTBOX = '88888888-8888-4888-8888-888888888888';
const SECOND_RECIPIENT = '99999999-9999-4999-8999-999999999999';
const CONVERSATION = '33333333-3333-4333-8333-333333333333';

function outbox(overrides = {}) {
    return { id: OUTBOX, recipient_user_id: RECIPIENT, event: 'new_message',
        title: 'Message from Fixture Sender', body: 'Fixture message',
        url: `/hub/messenger?c=${CONVERSATION}`, tag: `msg-${CONVERSATION}`,
        icon_url: '/fixture-avatar.png', badge_url: null, image_url: null,
        status: 'pending', attempts: 0, claimed_at: null,
        created_at: new Date().toISOString(), next_attempt_at: null, ...overrides };
}

// Execute the maintained helper with the real shared preference functions.
// Only database/provider I/O is replaced. Native PostgreSQL qualification
// independently proves receipt provenance, claim predicates and concurrent SQL.
function fixture(options = {}) {
    const rows = structuredClone(options.rows || [outbox()]);
    const claims = [], providers = [], writes = [], reads = [];
    let claimNumber = 0;
    const db = {
        async rpc(name, args) {
            claims.push({ name, args });
            assert.equal(name, 'fn_claim_message_push');
            assert.deepEqual(args, { p_sender_id: SENDER, p_request_id: REQUEST });
            if (options.claimThrows) throw new Error('Claim transport unavailable');
            if (options.claimError) return { data: null, error: { code: '08006' } };
            if (Object.hasOwn(options, 'claimData')) return { data: options.claimData };
            // A database claim result is an exclusive grant to deliver. Mutate
            // before yielding so competing helper calls see distinct results.
            const claimed = rows.filter(row => row.status === 'pending' && row.attempts < 5
                && Date.parse(row.created_at) >= Date.now() - 3_600_000
                && (!row.next_attempt_at || Date.parse(row.next_attempt_at) <= Date.now()));
            const claimedAt = `2026-12-10T20:30:00.${String(++claimNumber).padStart(6, '0')}+00:00`;
            for (const row of claimed) Object.assign(row, {
                status: 'processing', attempts: row.attempts + 1, claimed_at: claimedAt,
            });
            return { data: structuredClone(claimed) };
        },
        from(table) {
            const query = { table, filters: [], values: null };
            const matches = row => query.filters.every(([kind, key, value]) =>
                kind === 'eq' ? row[key] === value : kind === 'in' ? value.includes(row[key])
                    : kind === 'gte' ? row[key] >= value : false);
            const execute = async () => {
                if (query.values) {
                    assert.equal(table, 'push_outbox', 'delivery must not write a notification or insert an outbox');
                    writes.push(structuredClone(query));
                    options.beforeUpdate?.(rows, query);
                    if (options.updateThrows) throw new Error('Update unavailable');
                    if (options.updateError) return { data: null, error: { code: '08006' } };
                    if (options.suppressUpdate) return { data: [] };
                    const targets = rows.filter(matches);
                    for (const row of targets) Object.assign(row, query.values);
                    return { data: targets.map(row => ({ id: row.id })) };
                }
                reads.push(structuredClone(query));
                if (table === 'notification_preferences' || table === 'user_notification_preferences') {
                    if (options.preferenceThrows) throw new Error('Preferences unavailable');
                    if (options.preferenceError) return { data: null, error: { code: '08006' } };
                    const source = table === 'notification_preferences' ? options.prefs : options.legacy;
                    return { data: (source || []).filter(matches) };
                }
                assert.equal(table, 'push_outbox');
                if (options.countThrows) throw new Error('Daily count unavailable');
                if (options.countError) return { data: null, error: { code: '08006' } };
                return { data: (options.sentRows || rows).filter(matches) };
            };
            const chain = {
                select(columns) { query.columns = columns; return chain; },
                update(values) { query.values = values; return chain; },
                eq(key, value) { query.filters.push(['eq', key, value]); return chain; },
                in(key, value) { query.filters.push(['in', key, value]); return chain; },
                gte(key, value) { query.filters.push(['gte', key, value]); return chain; },
                then(resolve, reject) { return Promise.resolve().then(execute).then(resolve, reject); },
            };
            return chain;
        },
    };
    const dependencies = {
        './push-gate': gate,
        './web-push': { isPushConfigured: () => options.webConfigured !== false },
        './fcm': { isFcmConfigured: () => options.fcmConfigured === true },
        './push-deliver': { deliverPushNow: async (client, recipient, payload) => {
            assert.equal(client, db);
            providers.push({ recipient, payload });
            if (options.deliver) return options.deliver(recipient, payload);
            if (options.providerThrows) throw new Error('Provider acknowledgment unknown');
            return options.delivery || { attempted: 1, accepted: 1, expired: 0, errors: [] };
        } },
    };
    const source = fs.readFileSync('src/lib/push/message-delivery.js', 'utf8');
    const code = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const module = { exports: {} };
    new Function('require', 'module', 'exports', 'console', code)(name => {
        assert.ok(dependencies[name], `Unexpected dependency ${name}`);
        return dependencies[name];
    }, module, module.exports, { warn() {} });
    return { rows, claims, providers, writes, reads, db,
        run: () => module.exports.deliverCommittedMessagePushes(db, SENDER, REQUEST,
            Object.hasOwn(options, 'expectedIds') ? options.expectedIds : rows.map(row => row.id)) };
}

test('the original committed row delivers inline with the existing payload and exact claim fence', async () => {
    const f = fixture();
    assert.deepEqual(await f.run(), { claimed: 1, accepted: 1 });
    assert.equal(f.rows.length, 1);
    assert.equal(f.rows[0].id, OUTBOX);
    assert.equal(f.rows[0].status, 'sent');
    assert.equal(f.rows[0].attempts, 1);
    assert.equal(f.rows[0].failure_reason, null);
    assert.deepEqual(f.providers, [{ recipient: RECIPIENT, payload: {
        title: 'Message from Fixture Sender', body: 'Fixture message',
        url: `/hub/messenger?c=${CONVERSATION}`, tag: `msg-${CONVERSATION}`,
        icon: '/fixture-avatar.png', badge: undefined, image: undefined,
        data: { event: 'new_message', outboxId: OUTBOX },
    } }]);
    assert.deepEqual(f.writes[0].filters, [
        ['eq', 'id', OUTBOX], ['eq', 'status', 'processing'],
        ['eq', 'claimed_at', '2026-12-10T20:30:00.000001+00:00'],
    ]);
});

test('a completed retry and a competing request do not deliver another push', async () => {
    const completed = fixture();
    await completed.run();
    assert.deepEqual(await completed.run(), { claimed: 0, accepted: 0 });
    assert.equal(completed.providers.length, 1);
    const competing = fixture();
    const results = await Promise.all([competing.run(), competing.run()]);
    assert.equal(results.reduce((total, result) => total + result.claimed, 0), 1);
    assert.equal(competing.providers.length, 1);
    assert.equal(competing.rows[0].attempts, 1);
});

test('a confirmed provider failure releases the same row and an explicit retry recovers it once', async () => {
    const options = { delivery: { attempted: 1, accepted: 0, errors: [{ error: 'provider_unavailable' }] } };
    const f = fixture(options);
    assert.deepEqual(await f.run(), { claimed: 1, accepted: 0 });
    assert.equal(f.rows[0].status, 'pending');
    assert.equal(f.rows[0].claimed_at, null);
    assert.equal(f.rows[0].attempts, 1);
    assert.equal(f.rows[0].failure_reason, 'provider_unavailable');
    options.delivery = { attempted: 1, accepted: 1, errors: [] };
    await f.run();
    await f.run();
    assert.equal(f.rows.length, 1);
    assert.equal(f.rows[0].id, OUTBOX);
    assert.equal(f.rows[0].status, 'sent');
    assert.equal(f.rows[0].attempts, 2);
    assert.equal(f.providers.length, 2);
});

test('configuration preserves both supported transports and consumes no unconfigured attempt', async () => {
    const absent = fixture({ webConfigured: false, fcmConfigured: false });
    assert.deepEqual(await absent.run(), { claimed: 0, accepted: 0 });
    assert.equal(absent.claims.length, 0);
    assert.equal(absent.providers.length, 0);
    assert.equal(absent.rows[0].attempts, 0);
    const native = fixture({ webConfigured: false, fcmConfigured: true });
    assert.deepEqual(await native.run(), { claimed: 1, accepted: 1 });
});

test('current and legacy consent, quiet hours and the daily cap gate the committed row at delivery', async () => {
    const hour = new Date().getUTCHours();
    const cases = [
        [{ mute_all: true }, null, 'mute_all'],
        [{ push_enabled: false }, null, 'push_disabled'],
        [{ push_type_prefs: { new_message: false } }, null, 'type_disabled:new_message'],
        [null, { messenger_alerts: false }, 'legacy_disabled:new_message'],
        [{ quiet_hours_start: (hour + 18) % 24, quiet_hours_end: (hour + 6) % 24, quiet_hours_tz: 'UTC' }, null, 'quiet_hours'],
        [{ daily_push_cap: 2 }, null, 'daily_cap_reached:2'],
    ];
    for (const [prefs, legacy, reason] of cases) {
        const f = fixture({
            prefs: prefs ? [{ user_id: RECIPIENT, ...prefs }] : [],
            legacy: legacy ? [{ user_id: RECIPIENT, ...legacy }] : [],
            sentRows: [1, 2].map(() => ({ recipient_user_id: RECIPIENT, status: 'sent', sent_at: new Date().toISOString() })),
        });
        assert.deepEqual(await f.run(), { claimed: 1, accepted: 0 }, reason);
        assert.equal(f.providers.length, 0, reason);
        assert.equal(f.rows[0].status, 'skipped', reason);
        assert.equal(f.rows[0].failure_reason, reason);
        assert.equal(f.writes[0].filters[2][1], 'claimed_at');
    }
});

test('unknown consent or daily counts defer without spending a provider attempt', async () => {
    for (const options of [{ preferenceThrows: true }, { preferenceError: true },
        { countThrows: true, prefs: [{ user_id: RECIPIENT, daily_push_cap: 2 }] },
        { countError: true, prefs: [{ user_id: RECIPIENT, daily_push_cap: 2 }] }]) {
        const f = fixture(options);
        await assert.rejects(f.run(), /consent could not be confirmed; 0 release/);
        assert.equal(f.providers.length, 0);
        assert.equal(f.rows[0].status, 'pending');
        assert.equal(f.rows[0].claimed_at, null);
        assert.equal(f.rows[0].attempts, 0);
        assert.equal(f.rows[0].failure_reason, 'message_push_consent_unavailable');
        assert.deepEqual(f.writes[0].filters, [
            ['eq', 'id', OUTBOX], ['eq', 'status', 'processing'],
            ['eq', 'claimed_at', '2026-12-10T20:30:00.000001+00:00'],
        ]);
        Object.assign(options, { preferenceThrows: false, preferenceError: false, countThrows: false, countError: false });
        assert.deepEqual(await f.run(), { claimed: 1, accepted: 1 });
        assert.equal(f.rows[0].attempts, 1, 'only the actual provider attempt consumes the budget');
    }
});

test('a failed consent-read release never overwrites a newer claimant or pretends it was confirmed', async () => {
    for (const options of [{ updateError: true }, { suppressUpdate: true },
        { beforeUpdate(rows) { rows[0].claimed_at = '2026-12-10T20:45:00.123456+00:00'; rows[0].attempts = 4; } }]) {
        const f = fixture({ ...options, preferenceThrows: true });
        await assert.rejects(f.run(), /consent could not be confirmed; 1 release/);
        assert.equal(f.providers.length, 0);
        assert.equal(f.rows[0].status, 'processing');
        assert.equal(f.rows[0].attempts, options.beforeUpdate ? 4 : 1);
    }
});

test('no subscription is terminal for this original and the final failed attempt respects the budget', async () => {
    const none = fixture({ delivery: { accepted: 0, errors: [{ error: 'no_subscription' }] } });
    await none.run();
    await none.run();
    assert.equal(none.rows[0].status, 'skipped');
    assert.equal(none.rows[0].failure_reason, 'no_subscription');
    assert.equal(none.providers.length, 1);
    const exhausted = fixture({ rows: [outbox({ attempts: 4 })],
        delivery: { accepted: 0, errors: [{ error: 'unavailable' }] } });
    await exhausted.run();
    await exhausted.run();
    assert.equal(exhausted.rows[0].status, 'failed');
    assert.equal(exhausted.rows[0].attempts, 5);
    assert.equal(exhausted.providers.length, 1);
});

test('an empty claim cannot be bypassed for an old, deferred, exhausted or already-owned original', async () => {
    for (const row of [outbox({ created_at: new Date(Date.now() - 3_600_001).toISOString() }),
        outbox({ next_attempt_at: new Date(Date.now() + 60_000).toISOString() }),
        outbox({ attempts: 5 }), outbox({ status: 'processing' }), outbox({ status: 'sent' })]) {
        const f = fixture({ rows: [row] });
        assert.deepEqual(await f.run(), { claimed: 0, accepted: 0 });
        assert.equal(f.providers.length, 0);
        assert.equal(f.writes.length, 0);
    }
});

test('failed, malformed or duplicated claims never reach a provider', async () => {
    const valid = outbox({ status: 'processing', attempts: 1, claimed_at: new Date().toISOString() });
    for (const options of [{ claimThrows: true }, { claimError: true }, { claimData: null },
        { claimData: [null] }, { claimData: [valid, valid] },
        ...[{ id: 'invalid' }, { id: SECOND_OUTBOX }, { recipient_user_id: null }, { event: 'incoming_call' },
            { status: 'pending' }, { claimed_at: null }, { claimed_at: 'invalid' },
            { attempts: 0 }, { attempts: 6 }, { attempts: '1' }].map(change => ({ claimData: [{ ...valid, ...change }] }))]) {
        const f = fixture(options);
        await assert.rejects(f.run());
        assert.equal(f.providers.length, 0);
        assert.equal(f.writes.length, 0);
    }
});

test('only the validated committed receipt IDs can authorize a claim attempt', async () => {
    for (const expectedIds of [null, ['invalid'], [OUTBOX, OUTBOX]]) {
        const f = fixture({ expectedIds });
        await assert.rejects(f.run(), /Invalid message push request/);
        assert.equal(f.claims.length, 0);
        assert.equal(f.providers.length, 0);
    }
    const empty = fixture({ expectedIds: [] });
    assert.deepEqual(await empty.run(), { claimed: 0, accepted: 0 });
    assert.equal(empty.claims.length, 0);
});

test('an unconfirmed final update is visible and cannot immediately send the original again', async () => {
    for (const options of [{ updateThrows: true }, { updateError: true }, { suppressUpdate: true }]) {
        const f = fixture(options);
        await assert.rejects(f.run(), /delivery incomplete/);
        assert.equal(f.rows[0].status, 'processing');
        assert.deepEqual(await f.run(), { claimed: 0, accepted: 0 });
        assert.equal(f.providers.length, 1);
    }
});

test('an older completion cannot finalise a replacement claim with the same processing status', async () => {
    const replacement = '2026-12-10T20:45:01.123456+00:00';
    const f = fixture({ beforeUpdate(rows) { rows[0].claimed_at = replacement; } });
    await assert.rejects(f.run(), /delivery incomplete/);
    assert.equal(f.rows[0].status, 'processing');
    assert.equal(f.rows[0].claimed_at, replacement);
    assert.equal(f.rows[0].sent_at, undefined);
});

test('an unknown provider outcome keeps its claim instead of authorizing an immediate duplicate', async () => {
    const f = fixture({ providerThrows: true });
    await assert.rejects(f.run(), /delivery incomplete/);
    assert.equal(f.rows[0].status, 'processing');
    assert.equal(f.writes.length, 0);
    await f.run();
    assert.equal(f.providers.length, 1);
});

test('all recipient attempts finish before one failure is reported', async () => {
    let release;
    const second = new Promise(resolve => { release = resolve; });
    const f = fixture({ rows: [outbox(), outbox({ id: SECOND_OUTBOX, recipient_user_id: SECOND_RECIPIENT })],
        async deliver(recipient) {
            if (recipient === RECIPIENT) throw new Error('Unknown provider result');
            await second;
            return { accepted: 1, errors: [] };
        } });
    let settled = false;
    const running = f.run().catch(error => { settled = true; throw error; });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(f.providers.length, 2);
    assert.equal(settled, false);
    release();
    await assert.rejects(running, /delivery incomplete/);
    assert.equal(f.rows.find(row => row.id === SECOND_OUTBOX).status, 'sent');
    assert.equal(f.rows.find(row => row.id === OUTBOX).status, 'processing');
});

test('the existing Safety Gate executes this delivery regression', () => {
    const workflow = fs.readFileSync('.github/workflows/build-safety-gate.yml', 'utf8');
    assert.match(workflow, /__tests__\/message-push-delivery\.test\.mjs/);
});
