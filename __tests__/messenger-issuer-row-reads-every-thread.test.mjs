// Owner, 2026-12-05: "message notifications need to disappear after you read
// them, even if they are invoice notifications." The combined inbox shows one
// row per invoice issuer carrying the unread total of every per-club thread
// that issuer sent; opening the row read only one thread, so the badge stayed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { markIssuerSiblingThreads, markConversationsReadToNewest } from '../src/lib/messengerIssuerReads.mjs';

function fakeDb({ threads, messages }) {
    const rpcs = [];
    const db = {
        rpcs,
        from(table) {
            const filters = [];
            const q = {
                select() { return q; },
                eq(column, value) { filters.push(row => row[column] === value); return q; },
                neq(column, value) { filters.push(row => row[column] !== value); return q; },
                not(column, op, value) { filters.push(row => row[column] !== value); return q; },
                order() { return q; },
                limit() { return q; },
                async maybeSingle() {
                    const rowsFor = table === 'accounting_conversations' ? threads : messages;
                    const found = rowsFor.filter(row => filters.every(f => f(row)));
                    const ordered = table === 'social_messages' ? found.sort((a, b) => b.created_at - a.created_at) : found;
                    return { data: ordered[0] || null, error: null };
                },
                then(resolve) {
                    resolve({ data: threads.filter(row => filters.every(f => f(row))), error: null });
                },
            };
            return q;
        },
        async rpc(name, args) { rpcs.push({ name, args }); return { data: { success: true }, error: null }; },
    };
    return db;
}

const threads = [
    { conversation_id: 'club-a', issuer_type: 'union', issuer_id: 'midway', recipient_id: 'owner' },
    { conversation_id: 'club-b', issuer_type: 'union', issuer_id: 'midway', recipient_id: 'owner' },
    { conversation_id: 'club-c', issuer_type: 'union', issuer_id: 'midway', recipient_id: 'owner' },
    { conversation_id: 'agent', issuer_type: 'union', issuer_id: 'midway', recipient_id: 'someone-else' },
    { conversation_id: 'other-issuer', issuer_type: 'club', issuer_id: 'deep-stack', recipient_id: 'owner' },
];
const messages = [
    { id: 'b-old', conversation_id: 'club-b', created_at: 1, is_deleted: false },
    { id: 'b-new', conversation_id: 'club-b', created_at: 2, is_deleted: false },
    { id: 'c-only', conversation_id: 'club-c', created_at: 1, is_deleted: null },
];

test('reading one issuer row reads that issuer\'s other threads for this reader only', async () => {
    const db = fakeDb({ threads, messages });
    const authorized = [];
    const marked = await markIssuerSiblingThreads(db, 'owner', 'club-a', {
        authorize: async (_db, userId, id) => { authorized.push([userId, id]); },
    });
    assert.equal(marked, 2);
    assert.deepEqual(authorized, [['owner', 'club-b'], ['owner', 'club-c']]);
    assert.deepEqual(db.rpcs.map(call => call.args), [
        { p_conversation_id: 'club-b', p_user_id: 'owner', p_through_message_id: 'b-new' },
        { p_conversation_id: 'club-c', p_user_id: 'owner', p_through_message_id: 'c-only' },
    ]);
});

test('a thread the reader cannot see is skipped, and a non-recipient reads nothing extra', async () => {
    const db = fakeDb({ threads, messages });
    const marked = await markIssuerSiblingThreads(db, 'owner', 'club-a', {
        authorize: async (_db, _userId, id) => { if (id === 'club-b') throw Object.assign(new Error('Private'), { status: 403 }); },
    });
    assert.equal(marked, 1);
    assert.deepEqual(db.rpcs.map(call => call.args.p_conversation_id), ['club-c']);

    const sender = fakeDb({ threads, messages });
    assert.equal(await markIssuerSiblingThreads(sender, 'someone-else', 'agent', { authorize: async () => {} }), 0);
    assert.equal(sender.rpcs.length, 0);
});

test('both combined views ask for the issuer threads; a club tab reads only its own thread', () => {
    const page = readFileSync(new URL('../pages/hub/messenger.js', import.meta.url), 'utf8');
    assert.match(page, /combinedInboxRef\.current = !workspaceSelection\.clubId;/);
    assert.match(page, /combinedInboxRef\.current \? \{ includeIssuerThreads: true \} : \{\}/);
    const dock = readFileSync(new URL('../src/components/messenger/dock/MessengerChat.jsx', import.meta.url), 'utf8');
    assert.match(dock, /includeIssuerThreads: true/);
    const route = readFileSync(new URL('../pages/api/messenger/mark-read.js', import.meta.url), 'utf8');
    assert.match(route, /includeIssuerThreads === true/);
});

test('Mark All Read reads each listed conversation to its newest message and counts refusals', async () => {
    const db = fakeDb({ threads, messages });
    const result = await markConversationsReadToNewest(db, 'owner', ['club-b', 'club-c', 'club-b', 'private'], {
        authorize: async (_db, _userId, id) => { if (id === 'private') throw new Error('Private'); },
    });
    assert.deepEqual(result, { marked: 2, failed: 1 });
    assert.deepEqual(db.rpcs.map(call => call.args.p_through_message_id), ['b-new', 'c-only']);
});

test('the inbox offers Mark All Read whenever the badge is lit, through the acknowledged route', () => {
    const page = readFileSync(new URL('../pages/hub/messenger.js', import.meta.url), 'utf8');
    assert.match(page, /totalUnreadCount > 0 && \(\s*<button[^>]*onClick=\{markAllConversationsRead\}/);
    assert.match(page, /'\/api\/messenger\/mark-all-read'/);
    const route = readFileSync(new URL('../pages/api/messenger/mark-all-read.js', import.meta.url), 'utf8');
    assert.match(route, /listUnreadMessengerConversationIds\(getSupabase\(\), user\.id\)/);
    assert.doesNotMatch(route, /req\.body\??\.userId|req\.query\.userId/);
});
