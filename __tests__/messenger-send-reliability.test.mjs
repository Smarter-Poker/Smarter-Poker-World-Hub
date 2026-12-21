import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import { verifyAccountingMessage } from '../src/lib/accountingMessage.mjs';
import { parseMessageMedia } from '../src/lib/messenger/messageMedia.mjs';

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const CONVERSATION = '33333333-3333-4333-8333-333333333333';
const REQUEST = '44444444-4444-4444-8444-444444444444';
const MESSAGE = '55555555-5555-4555-8555-555555555555';
const PAGE = '66666666-6666-4666-8666-666666666666';
const OUTBOX = '77777777-7777-4777-8777-777777777777';

// Execute the maintained route with only its external I/O replaced. Database
// atomicity and concurrent duplicate writes have separate PostgreSQL coverage.
function fixture(options = {}) {
    const calls = [], deliveries = [], access = [], presence = [], draftAccess = [];
    // The sender's draft for this conversation, as the database holds it.
    const draft = { text: 'Fixture Draft', replyToId: null, revision: 4, ...options.draft };
    let sendCount = 0;
    const db = {
        from(table) {
            const query = { table, filters: [] };
            calls.push(query);
            const result = () => {
                const others = query.filters.some(([kind]) => kind === 'neq');
                const fault = table === 'messenger_blocked' ? options.blocks
                    : table === 'social_conversation_participants' ? (others ? options.others : options.participant)
                    : table === 'social_pages' ? options.page : table === 'club_members' ? options.membership : null;
                if (fault === 'throw') throw new Error('Fixture Lookup Unavailable');
                if (fault === 'error') return { data: null, error: { code: '08006', message: 'Fixture Lookup Unavailable' } };
                if (table === 'social_conversation_participants') return { data: others ? [{ user_id: OTHER }] : fault === 'missing' ? null : { id: 'participant' } };
                if (table === 'messenger_blocked') return { data: options.blocked ? [{ blocker_id: OTHER, blocked_id: USER }] : [] };
                if (table === 'social_pages') return { data: options.pageData || null };
                if (table === 'club_members') return { data: options.membershipData || null };
                if (table === 'profiles') return { data: { username: 'Fixture Sender', avatar_url: '/fixture.png' } };
                throw new Error(`Unexpected Table ${table}`);
            };
            const chain = {
                select() { return this; },
                eq(k, v) { query.filters.push(['eq', k, v]); return this; },
                neq(k, v) { query.filters.push(['neq', k, v]); return this; },
                or() { return this; },
                maybeSingle: async () => result(),
                then(resolve, reject) { return Promise.resolve().then(result).then(resolve, reject); },
            };
            return chain;
        },
        async rpc(name, args) {
            calls.push({ name, args });
            // The same compare-and-set the real function does: a write is
            // accepted only against the revision it expects.
            if (name === 'fn_messenger_continuity_write') {
                if (options.draftClear === 'throw') throw new Error('Fixture Draft Transport Failure');
                if (options.draftClear === 'error') return { data: null, error: { code: '08006', message: 'Fixture Draft Unavailable' } };
                if (options.draftClear === 'hang') return new Promise(() => {});
                if (options.draftClear === 'malformed') return { data: { success: true } };
                if (args.p_field !== 'draft' || args.p_expected_revision !== draft.revision) {
                    return { data: { success: false, field: args.p_field, revision: draft.revision, value: { text: draft.text, replyToId: draft.replyToId } } };
                }
                Object.assign(draft, args.p_value, { revision: draft.revision + 1 });
                return { data: { success: true, field: 'draft', revision: draft.revision, value: args.p_value } };
            }
            if (options.rpcThrow) throw new Error('Fixture Transport Failure');
            if (options.rpcError) return { data: null, error: options.rpcError };
            if (options.receipt !== undefined) return { data: options.receipt };
            return { data: { success: true, message_id: MESSAGE, replayed: sendCount++ > 0,
                notifications_committed: true,
                push_outbox_ids: args.p_content.startsWith('[CALL_RECEIPT]') ? [] : [OUTBOX] } };
        },
    };
    // The real draft writer, with only its workspace lookup replaced.
    const continuityServer = { exports: {} };
    new Function('require', 'module', 'exports', ts.transpileModule(fs.readFileSync('src/lib/messengerContinuityServer.mjs', 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText)(() => ({ getMessengerWorkspace: async (_db, userId, request) => {
        draftAccess.push({ userId, request });
        if (options.draftClear === 'denied') throw Object.assign(new Error('Workspace Unavailable'), { status: 403 });
        return { conversation: { id: request.conversationId } };
    } }), continuityServer, continuityServer.exports);
    const mocks = {
        clearDraftAfterSend: continuityServer.exports.clearDraftAfterSend,
        randomUUID: () => REQUEST,
        createClient: () => db,
        getServerUserWithFallback: async () => ({ user: options.unauthenticated ? null : { id: USER } }),
        applyRateLimit: () => !options.limited, LIMITS: { write: {} }, reportApiError() {},
        sanitizeMessage: content => content.replace(/<script>.*?<\/script>/g, '[Removed Malicious Code]'),
        // The real reader: the route recognises an attachment from the
        // content itself, so the lock screen never shows its markup.
        parseMessageMedia: content => {
            if (options.previewThrows) throw new Error('Preview Unavailable');
            return parseMessageMedia(content);
        },
        // Routes authorize one conversation through the same resolve rules.
        authorizeMessengerConversation: (db, userId, conversationId) =>
            mocks.getMessengerWorkspace(db, userId, { workspace: 'resolve', conversationId }),
        getMessengerWorkspace: async (_db, userId, request) => {
            access.push({ userId, request });
            if (options.workspaceStatus) throw Object.assign(new Error('Workspace Unavailable'), { status: options.workspaceStatus });
        },
        // Sending is activity (2026-11-11): the route stamps the sender.
        stampSenderPresence: async (client, userId) => { presence.push({ client, userId }); return true; },
        deliverCommittedMessagePushes: async (...args) => {
            deliveries.push(args);
            if (options.deliveryWait) await options.deliveryWait;
            if (options.deliveryThrows) throw new Error('Delivery Unavailable');
            return { claimed: deliveries.length === 1 ? 1 : 0, accepted: deliveries.length === 1 ? 1 : 0 };
        },
    };
    const source = fs.readFileSync('pages/api/messenger/send-message.js', 'utf8');
    const code = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const module = { exports: {} };
    new Function('require', 'module', 'exports', 'process', 'console', code)(
        () => mocks, module, module.exports, { env: { SUPABASE_SERVICE_ROLE_KEY: 'local-fixture' } }, { warn() {} });
    return { calls, deliveries, access, presence, db, draft, draftAccess, async run(body = {}, request = {}) {
        let status = 200, payload;
        await module.exports.default({ method: 'POST', headers: { authorization: 'Bearer local-fixture' },
            body: { conversationId: CONVERSATION, requestId: REQUEST, content: 'Fixture Message', ...body }, ...request }, {
            status(value) { status = value; return this; }, json(value) { payload = value; return this; }, setHeader() {},
        });
        return { status, payload };
    } };
}

for (const lookup of ['participant', 'others', 'blocks']) {
    for (const failure of ['error', 'throw']) {
        test(`a ${lookup} lookup ${failure} fails closed before a send`, async () => {
            const f = fixture({ [lookup]: failure });
            const result = await f.run();
            assert.equal(result.status, 503);
            assert.equal(result.payload.success, false);
            assert.equal(f.calls.filter(c => c.name).length, 0);
            assert.equal(f.deliveries.length, 0);
        });
    }
}

test('a denied identity, nonparticipant, or mutual block cannot send', async () => {
    for (const [options, expected] of [[{ unauthenticated: true }, 401], [{ participant: 'missing' }, 403], [{ blocked: true }, 403]]) {
        const f = fixture(options);
        assert.equal((await f.run()).status, expected);
        assert.equal(f.calls.filter(c => c.name).length, 0);
    }
});

test('missing credentials and wrong methods are rejected before access checks', async () => {
    for (const [request, expected] of [[{ headers: {} }, 401], [{ method: 'GET' }, 405]]) {
        const f = fixture();
        assert.equal((await f.run({}, request)).status, expected);
        assert.equal(f.calls.length, 0);
    }
});

test('supplied invalid request IDs never become fresh sends', async () => {
    for (const requestId of ['', null, {}, [], 1, 'not-a-uuid']) {
        const f = fixture();
        assert.equal((await f.run({ requestId })).status, 400);
        assert.equal(f.calls.length, 0);
    }
});

test('new sends preserve authenticated identity, canonical payload and existing response fields', async () => {
    const f = fixture();
    const result = await f.run({ userId: OTHER, content: '<script>bad()</script>Hello', message_type: 'image', media_metadata: { url: 'fixture' } });
    assert.equal(result.status, 200);
    assert.deepEqual(result.payload, { success: true, msgId: MESSAGE, content: '[Removed Malicious Code]Hello', requestId: REQUEST, replayed: false });
    assert.deepEqual(f.calls.find(c => c.name), { name: 'fn_send_message_once', args: {
        p_conversation_id: CONVERSATION, p_sender_id: USER, p_request_id: REQUEST,
        p_content: '[Removed Malicious Code]Hello', p_message_type: 'image', p_metadata: { url: 'fixture' },
        p_notification_preview: 'Sent a photo',
    } });
    assert.deepEqual(f.access, [{ userId: USER, request: { workspace: 'resolve', conversationId: CONVERSATION } }]);
    assert.deepEqual(f.deliveries, [[f.db, USER, REQUEST, [OUTBOX]]], 'only authenticated identity and committed IDs reach delivery');
    assert.equal(f.calls.some(call => call.table === 'profiles'), false, 'sender display identity belongs to the transaction');
    assert.deepEqual(f.presence, [{ client: f.db, userId: USER }], 'the authenticated sender, never a body-supplied id, is stamped active');
    assert.equal((await f.run({ content: '<script>bad()</script>Hello', message_type: 'image', media_metadata: { url: 'fixture' } })).payload.replayed, true);
    assert.equal(f.presence.length, 1, 'a replayed send is not new activity');
});

test('an attachment sent as ordinary text still reads as an attachment on the lock screen', async () => {
    const photo = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/social-media-messages/a/b.png';
    const f = fixture();
    await f.run({ userId: OTHER, content: `[Image](${photo})` });
    assert.equal(f.calls.find(call => call.name).args.p_notification_preview, 'Sent a photo');

    const voice = fixture();
    await voice.run({ userId: OTHER, content: `[Audio](${photo})|dur:9` });
    assert.equal(voice.calls.find(call => call.name).args.p_notification_preview, 'Sent a voice message');
});

test('retry keeps the persisted message ID and claims only the original request delivery', async () => {
    const f = fixture();
    const original = await f.run();
    const retry = await f.run();
    assert.equal(original.payload.msgId, retry.payload.msgId);
    assert.equal(retry.payload.replayed, true);
    assert.deepEqual(f.deliveries, [[f.db, USER, REQUEST, [OUTBOX]], [f.db, USER, REQUEST, [OUTBOX]]]);
    assert.deepEqual(f.calls.filter(c => c.name).map(c => c.args.p_request_id), [REQUEST, REQUEST]);
});

test('legacy callers receive a generated operation ID while keeping the established payload shape', async () => {
    const f = fixture();
    const result = await f.run({ requestId: undefined });
    assert.equal(result.status, 200);
    assert.equal(result.payload.requestId, REQUEST);
    assert.equal(f.calls.find(c => c.name).args.p_request_id, REQUEST);
});

test('a reused key with a different payload is an explicit conflict', async () => {
    const f = fixture({ rpcError: { code: '23505', message: 'Message Request Conflicts With Previous Send' } });
    const result = await f.run();
    assert.equal(result.status, 409);
    assert.equal(result.payload.error, 'Message Request Conflicts With Previous Send');
    assert.equal(f.deliveries.length, 0);
});

test('transaction authorization remains authoritative and unrelated unique failures are not payload conflicts', async () => {
    for (const [rpcError, expected] of [[{ code: '42501' }, 403], [{ code: '23505', message: 'Unrelated Unique Failure' }, 503]]) {
        const f = fixture({ rpcError });
        assert.equal((await f.run()).status, expected);
        assert.equal(f.deliveries.length, 0);
    }
});

test('failed or malformed persistence receipts cannot become send success', async () => {
    for (const options of [{ rpcThrow: true }, { rpcError: { code: '08006' } }, { receipt: { success: false, message_id: MESSAGE } },
        { receipt: { success: true } }, { receipt: { success: true, message_id: 'bad', replayed: false } },
        { receipt: { success: true, message_id: MESSAGE } }]) {
        const f = fixture(options);
        assert.equal((await f.run()).status, 503);
        assert.equal(f.deliveries.length, 0);
        assert.equal(f.presence.length, 0, 'unconfirmed persistence cannot mark the sender active');
    }
});

test('workspace privacy and temporary errors are enforced before persistence', async () => {
    for (const status of [403, 404, 503]) {
        const f = fixture({ workspaceStatus: status });
        assert.equal((await f.run()).status, status);
        assert.equal(f.calls.filter(c => c.name).length, 0);
        assert.equal(f.deliveries.length, 0);
    }
});

test('club identity is server derived, and failed verification remains retryable', async () => {
    const input = { media_metadata: { is_club_identity: true, club_id: PAGE, club_name: 'Forged Club', club_avatar: 'forged' } };
    const verified = fixture({ pageData: { id: PAGE, owner_id: USER, name: 'Verified Club', avatar_url: 'verified' } });
    assert.equal((await verified.run(input)).status, 200);
    assert.deepEqual(verified.calls.find(c => c.name).args.p_metadata, { is_club_identity: true, club_id: PAGE, club_name: 'Verified Club', club_avatar: 'verified' });
    const unverified = fixture();
    assert.equal((await unverified.run(input)).status, 200);
    assert.deepEqual(unverified.calls.find(c => c.name).args.p_metadata, {});
    for (const page of ['error', 'throw']) {
        const unavailable = fixture({ page });
        assert.equal((await unavailable.run(input)).status, 503);
        assert.equal(unavailable.calls.filter(c => c.name).length, 0);
    }
    for (const membership of ['error', 'throw']) {
        const unavailable = fixture({ pageData: { id: PAGE, owner_id: OTHER, linked_entity_type: 'club', linked_entity_id: 'club' }, membership });
        assert.equal((await unavailable.run(input)).status, 503);
        assert.equal(unavailable.calls.filter(c => c.name).length, 0);
    }
});

test('delivery failure never changes a committed message and notification intent to a send failure', async () => {
    const f = fixture({ deliveryThrows: true });
    const result = await f.run();
    assert.equal(result.status, 200);
    assert.equal(result.payload.msgId, MESSAGE);
});

test('the send route awaits its immediate delivery attempt before completing the response', async () => {
    let release;
    const deliveryWait = new Promise(resolve => { release = resolve; });
    const f = fixture({ deliveryWait });
    let responded = false;
    const running = f.run().then(result => { responded = true; return result; });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(f.deliveries.length, 1);
    assert.equal(responded, false);
    release();
    assert.equal((await running).status, 200);
});

test('a failed first delivery is attempted on the same original request after dependency recovery', async () => {
    const options = { deliveryThrows: true };
    const f = fixture(options);
    const original = await f.run();
    options.deliveryThrows = false;
    const retry = await f.run();
    assert.equal(original.status, 200);
    assert.equal(retry.status, 200);
    assert.equal(retry.payload.msgId, original.payload.msgId);
    assert.equal(retry.payload.replayed, true);
    assert.deepEqual(f.deliveries, [[f.db, USER, REQUEST, [OUTBOX]], [f.db, USER, REQUEST, [OUTBOX]]]);
    assert.equal(f.presence.length, 1);
});

test('a missing notification migration or malformed atomic receipt cannot silently use the old send path', async () => {
    const valid = { success: true, message_id: MESSAGE, replayed: false,
        notifications_committed: true, push_outbox_ids: [OUTBOX] };
    for (const change of [
        { notifications_committed: undefined }, { notifications_committed: 'true' },
        { notifications_committed: false, push_outbox_ids: [] },
        { push_outbox_ids: undefined }, { push_outbox_ids: null },
        { push_outbox_ids: ['invalid'] }, { push_outbox_ids: [OUTBOX, OUTBOX] },
        { notifications_committed: false, replayed: true },
    ]) {
        const f = fixture({ receipt: { ...valid, ...change } });
        assert.equal((await f.run()).status, 503);
        assert.equal(f.deliveries.length, 0);
        assert.equal(f.presence.length, 0, 'the complete atomic receipt is required before stamping presence');
        assert.equal(f.calls.filter(call => call.name).length, 1, 'no fallback RPC or second message');
    }
    const missing = fixture({ rpcError: { code: 'PGRST202', message: 'Seven-argument overload missing' } });
    assert.equal((await missing.run()).status, 503);
    assert.equal(missing.calls.filter(call => call.name).length, 1);
    assert.equal(missing.presence.length, 0, 'a missing overload cannot mark the sender active');
});

test('legacy replays and committed empty fanout never manufacture a push', async () => {
    for (const receipt of [
        { success: true, message_id: MESSAGE, replayed: true, notifications_committed: false, push_outbox_ids: [] },
        { success: true, message_id: MESSAGE, replayed: false, notifications_committed: true, push_outbox_ids: [] },
    ]) {
        const f = fixture({ receipt });
        assert.equal((await f.run()).status, 200);
        assert.equal(f.deliveries.length, 0);
    }
    const call = fixture();
    assert.equal((await call.run({ content: '[CALL_RECEIPT]{"status":"ended"}' })).status, 200);
    assert.equal(call.deliveries.length, 0, 'the database receipt owns call-notification suppression');
});

test('preview failure happens before a message can commit', async () => {
    const f = fixture({ previewThrows: true });
    assert.equal((await f.run()).status, 503);
    assert.equal(f.calls.filter(call => call.name).length, 0);
    assert.equal(f.deliveries.length, 0);
});

test('plain-text previews never cut a Unicode character into an invalid RPC argument', async () => {
    const pair = String.fromCodePoint(0x1f600);
    const f = fixture();
    assert.equal((await f.run({ content: 'x'.repeat(139) + pair + 'suffix' })).status, 200);
    const preview = f.calls.find(call => call.name).args.p_notification_preview;
    assert.equal(preview, 'x'.repeat(139) + pair);
    assert.equal(Array.from(preview).length, 140);
    assert.equal(Buffer.from(preview, 'utf8').toString('utf8'), preview);
});

function historyFixture(options = {}) {
    const ownMessage = { id: MESSAGE, conversation_id: CONVERSATION, sender_id: USER,
        content: 'Fixture Message', message_type: 'text', media_metadata: {}, profiles: { id: USER } };
    const messages = options.messages || [ownMessage];
    const queries = [];
    const mocks = {
        createClient: () => ({ rpc: async name => {
            assert.equal(name, 'fn_get_reactions_for_messages');
            return { data: [] };
        }, from(table) {
            const query = { table, filters: [] }; queries.push(query);
            return {
                select(columns) { query.columns = columns; return this; },
                eq(key, value) { query.filters.push([key, value]); return this; },
                in(key, ids) { query.ids = ids; assert.equal(key, 'id'); return this; },
                then(resolve, reject) { return Promise.resolve().then(() => {
                    if (options.failure === 'throw') throw new Error('Transport Failed');
                    if (options.failure === 'error') return { data: null, error: { code: '08006' } };
                    if (options.rows) return { data: options.rows };
                    return { data: query.ids.map(id => ({ id, request_id: options.legacy ? null : REQUEST })) };
                }).then(resolve, reject); },
            };
        } }),
        getServerUserWithFallback: async () => ({ user: { id: USER } }),
        readMessengerMessages: async (_db, userId, request) => {
            assert.equal(userId, USER);
            assert.equal(request.conversationId, CONVERSATION);
            if (options.denied) throw Object.assign(new Error('Denied'), { status: 403 });
            return messages;
        },
        verifyAccountingMessage, applyRateLimit: () => true, LIMITS: { read: {} }, reportApiError() {},
    };
    const code = ts.transpileModule(fs.readFileSync('pages/api/messenger/get-messages.js', 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const module = { exports: {} };
    new Function('require', 'module', 'exports', 'process', 'console', code)(() => mocks, module, module.exports,
        { env: { SUPABASE_SERVICE_ROLE_KEY: 'local-fixture' } }, { warn() {} });
    return { queries, ownMessage, async run() {
        let status = 200, payload;
        await module.exports.default({ method: 'POST', headers: { authorization: 'Bearer local-fixture' },
            body: { conversationId: CONVERSATION, userId: OTHER } }, {
            setHeader() {},
            status(value) { status = value; return this; }, json(value) { payload = value; return this; },
        });
        return { status, payload };
    } };
}

test('message history enriches the authorized own page and preserves request identity through normalization', async () => {
    const f = historyFixture();
    const { status, payload } = await f.run();
    assert.equal(status, 200);
    assert.equal(payload.messages[0].request_id, REQUEST);
    assert.equal(payload.messages[0].id, MESSAGE);
    assert.equal(payload.messages[0].text, 'Fixture Message');
    assert.deepEqual(f.queries, [{ table: 'social_messages', columns: 'id,request_id',
        filters: [['conversation_id', CONVERSATION], ['sender_id', USER]], ids: [MESSAGE] }]);
    assert.equal((await historyFixture({ legacy: true }).run()).payload.messages[0].request_id, null);
});

test('request enrichment never queries another sender or a page the reader denied', async () => {
    const peer = historyFixture({ messages: [{ id: OTHER, sender_id: OTHER, content: 'Peer Message', media_metadata: {} }] });
    const result = await peer.run();
    assert.equal(result.status, 200);
    assert.equal(peer.queries.length, 0);
    assert.equal(Object.hasOwn(result.payload.messages[0], 'request_id'), false);
    const denied = historyFixture({ denied: true });
    assert.equal((await denied.run()).status, 403);
    assert.equal(denied.queries.length, 0);
});

test('request enrichment batches only IDs from the returned visible own page', async () => {
    const { ownMessage } = historyFixture();
    const ownMessages = Array.from({ length: 101 }, (_, i) => ({ ...ownMessage, id: `77777777-7777-4777-8777-${String(i).padStart(12, '0')}` }));
    const peer = { ...ownMessage, id: OTHER, sender_id: OTHER };
    const f = historyFixture({ messages: [...ownMessages, peer] });
    assert.equal((await f.run()).status, 200);
    assert.deepEqual(f.queries.map(q => q.ids.length), [100, 1]);
    assert.deepEqual(new Set(f.queries.flatMap(q => q.ids)), new Set(ownMessages.map(m => m.id)));
});

test('unavailable or incomplete request enrichment cannot silently break committed-send recovery', async () => {
    for (const options of [{ failure: 'error' }, { failure: 'throw' }, { rows: [] },
        { rows: [{ id: OTHER, request_id: REQUEST }] }, { rows: [{ id: MESSAGE }] },
        { rows: [{ id: MESSAGE, request_id: 'invalid' }] }]) {
        assert.equal((await historyFixture(options).run()).status, 503);
    }
});

// A SEND CLEARS ITS DRAFT (2026-12-20). Every sent message used to be followed
// by a second request that emptied the draft. The send does it now, after the
// message is committed, through the same writer and revision check as any
// other draft save.
const SENT = { success: true, msgId: MESSAGE, content: 'Fixture Message', requestId: REQUEST, replayed: false };
const draftWrites = f => f.calls.filter(call => call.name === 'fn_messenger_continuity_write');

test('a send carrying the draft\'s current revision clears that draft and returns its new revision', async () => {
    const f = fixture();
    const result = await f.run({ expectedDraftRevision: 4 });
    assert.equal(result.status, 200);
    assert.deepEqual(result.payload, { ...SENT, draftRevision: 5 }, 'every existing field is unchanged; one is added');
    assert.deepEqual([f.draft.text, f.draft.replyToId, f.draft.revision], ['', null, 5]);
    assert.deepEqual(draftWrites(f).map(call => call.args), [{ p_user_id: USER, p_conversation_id: CONVERSATION, p_field: 'draft',
        p_expected_revision: 4, p_value: { text: '', replyToId: null } }], 'the sender\'s own draft, in this conversation, at the revision sent');
    assert.deepEqual(f.draftAccess, [{ userId: USER, request: { workspace: 'resolve', conversationId: CONVERSATION } }], 'the writer repeats its own access check');
    const names = f.calls.filter(call => call.name).map(call => call.name);
    assert.deepEqual(names, ['fn_send_message_once', 'fn_messenger_continuity_write'], 'only after the message is committed');
    assert.equal(f.deliveries.length, 1); assert.equal(f.presence.length, 1);
    // The message itself is what it always was.
    assert.deepEqual(f.calls.find(call => call.name === 'fn_send_message_once').args, {
        p_conversation_id: CONVERSATION, p_sender_id: USER, p_request_id: REQUEST, p_content: 'Fixture Message',
        p_message_type: 'text', p_metadata: {}, p_notification_preview: 'Fixture Message' });
});

test('a replayed send clears nothing, even when it carries a revision that would match', async () => {
    const f = fixture();
    await f.run({ expectedDraftRevision: 4 });
    Object.assign(f.draft, { text: 'A Newer Draft', revision: 6 });
    const retry = await f.run({ expectedDraftRevision: 6 });
    assert.deepEqual(retry.payload, { ...SENT, replayed: true });
    assert.equal(draftWrites(f).length, 1, 'only the first, committed send touched the draft');
    assert.deepEqual([f.draft.text, f.draft.revision], ['A Newer Draft', 6]);
});

test('a draft changed on another device is left alone and the send still succeeds', async () => {
    const f = fixture({ draft: { text: 'Changed On Another Device', revision: 7 } });
    const result = await f.run({ expectedDraftRevision: 4 });
    assert.equal(result.status, 200);
    assert.deepEqual(result.payload, SENT, 'no revision is returned, so the client clears the draft itself');
    assert.deepEqual([f.draft.text, f.draft.revision], ['Changed On Another Device', 7]);
    assert.equal(f.deliveries.length, 1);
});

for (const draftClear of ['throw', 'error', 'denied', 'malformed', 'hang']) {
    test(`a draft clear that ends in "${draftClear}" never fails or holds up the sent message`, async () => {
        const f = fixture({ draftClear });
        const started = Date.now();
        const result = await f.run({ expectedDraftRevision: 4 });
        assert.equal(result.status, 200);
        assert.deepEqual(result.payload, SENT);
        assert.ok(Date.now() - started < 4000, 'the answer waits a bounded time at most');
        assert.equal(f.calls.filter(call => call.name === 'fn_send_message_once').length, 1);
        assert.equal(f.deliveries.length, 1, 'push delivery is unaffected');
        assert.deepEqual([f.draft.text, f.draft.revision], ['Fixture Draft', 4]);
    });
}

test('absent or malformed draft information is harmless: the send is exactly what it was', async () => {
    for (const expectedDraftRevision of [undefined, null, '4', -1, 4.5, Number.MAX_SAFE_INTEGER + 1, {}, [4], true]) {
        const f = fixture();
        const result = await f.run(expectedDraftRevision === undefined ? {} : { expectedDraftRevision });
        assert.equal(result.status, 200, String(expectedDraftRevision));
        assert.deepEqual(result.payload, SENT);
        assert.equal(draftWrites(f).length, 0);
        assert.equal(f.draftAccess.length, 0);
    }
});

test('a send that is refused or fails never reaches the draft', async () => {
    for (const options of [{ unauthenticated: true }, { participant: 'missing' }, { blocked: true }, { limited: true }, { workspaceStatus: 403 },
        { rpcError: { code: '42501' } }, { rpcThrow: true }, { receipt: { success: false } }]) {
        const f = fixture(options);
        const result = await f.run({ expectedDraftRevision: 4 });
        assert.notEqual(result.payload?.success, true, JSON.stringify(options));
        assert.equal(draftWrites(f).length, 0, JSON.stringify(options));
        assert.deepEqual([f.draft.text, f.draft.revision], ['Fixture Draft', 4]);
    }
});

test('the draft clear sits after the message commit and every earlier check keeps its place', () => {
    const route = fs.readFileSync('pages/api/messenger/send-message.js', 'utf8');
    const order = ["applyRateLimit(req, res, LIMITS.write)", "if (!token) return res.status(401)", "getServerUserWithFallback(req, getSupabase())",
        ".from('social_conversation_participants')", "authorizeMessengerConversation(getSupabase(), userId, conversationId)", ".from('messenger_blocked')",
        "rpc('fn_send_message_once'", "|| (!rpcResult.notifications_committed && (!rpcResult.replayed || outboxIds.length !== 0))) throw unavailable();",
        "clearDraftAfterSend(getSupabase(), userId, conversationId, expectedDraftRevision)", "stampSenderPresence(getSupabase(), userId)",
        "deliverCommittedMessagePushes(getSupabase(), userId, requestId, outboxIds)", "await draftCleared", "return res.json({ success: true, msgId: realMsgId"];
    const positions = order.map(text => route.indexOf(text));
    assert.ok(positions.every(position => position >= 0), `missing: ${order.filter((_, index) => positions[index] < 0)}`);
    assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
    assert.match(route, /const draftCleared = !rpcResult\.replayed && Number\.isSafeInteger\(expectedDraftRevision\) && expectedDraftRevision >= 0\n/);
});

test('a welcome committed by another sender returns a conflict without another dispatch', async () => {
    const f = fixture({ rpcError: { code: '23505', message: 'Club Member Already Welcomed' } });
    const result = await f.run({ expectedDraftRevision: 4 });
    assert.equal(result.status, 409);
    assert.equal(result.payload.code, 'already_welcomed');
    assert.equal(f.deliveries.length, 0);
    assert.equal(f.presence.length, 0);
    assert.equal(draftWrites(f).length, 0);
    assert.deepEqual([f.draft.text, f.draft.revision], ['Fixture Draft', 4]);
});
