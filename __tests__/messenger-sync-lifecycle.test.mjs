import * as feedSync from '../src/lib/notifications/feedSync.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { isMessageId, visibleMessageBoundary } from '../src/lib/messengerContinuity.mjs';
import { persistReadWithRetry as realPersistReadWithRetry, readFailureMessage } from '../src/lib/messengerReadRetry.mjs';
import { dockFailureText, isOfficialBroadcastAccount, SMARTER_POKER_OFFICIAL_ID } from '../src/components/messenger/dock/dockState.mjs';
// Retries run without real delays in these fixtures.
const persistReadWithRetry = (attempt, options) => realPersistReadWithRetry(attempt, { ...options, wait: async () => {} });

const messenger = readFileSync('pages/hub/messenger.js', 'utf8');
const notifications = readFileSync('src/components/notifications/HubNotificationsFeed.jsx', 'utf8');
const slice = (source, from, to) => source.slice(source.indexOf(from), source.indexOf(to, source.indexOf(from)));
function evaluate(code, context, returned) {
    return new Function(...Object.keys(context), `${code}\nreturn ${returned};`)(...Object.values(context));
}
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const response = data => ({ ok: true, json: async () => data });
const compareMessageTimestamps = evaluate(slice(messenger, 'function compareMessageTimestamps(', '// ═══════════════════════════════════════════════════════════════════════════'), {}, 'compareMessageTimestamps');
const readMessageId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function readFixture() {
    const state = { requests: [], broadcasts: [], receipts: [], cleared: [], refreshes: [], toasts: [], hidden: false };
    const workspaceRef = { current: 'scope-a' }, activeConversationRef = { current: { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' } };
    const readReceiptsMountedRef = { current: true };
    const code = slice(messenger, '    const markConversationRead =', '    const loadMessages =');
    const read = evaluate(code, {
        workspaceKey: 'scope-a', workspaceRef, activeConversationRef, combinedInboxRef: { current: false }, getHiddenMessageIds: () => new Set(), markConversationReadRef: {},
        document: { get visibilityState() { return state.hidden ? 'hidden' : 'visible'; } },
        user: { id: 'account-a' }, getAccessToken: () => 'fixture',
        authedFetch: (url, options) => { const pending = deferred(); state.requests.push({ url, options, ...pending }); return pending.promise; },
        setConversations: update => state.cleared.push(update([{ id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', unreadCount: 2 }])),
        loadConversationsRef: { current: (...args) => state.refreshes.push(args) },
        preferencesRef: { current: {} }, typingChannelRef: { current: { send: async msg => { state.receipts.push(msg); } } },
        refreshUnread: () => state.refreshes.push('header'), announceMessengerActivity: () => state.refreshes.push('activity'), broadcastSync: (...args) => state.broadcasts.push(args),
        setToast: toast => state.toasts.push(toast), console: { warn() {} }, persistReadWithRetry, readFailureMessage, readReceiptsMountedRef,
    }, 'markConversationRead');
    return { state, read, workspaceRef, activeConversationRef, readReceiptsMountedRef };
}

test('incoming reads never persist for a hidden or different conversation', async () => {
    const f = readFixture(); f.state.hidden = true;
    await f.read('cccccccc-cccc-4ccc-8ccc-cccccccccccc', readMessageId); f.state.hidden = false;
    await f.read('conversation-b', readMessageId);
    assert.equal(f.state.requests.length, 0);
});

test('visible reads wait for persistence, then invalidate inbox and publish the receipt', async () => {
    const f = readFixture(), pending = f.read('cccccccc-cccc-4ccc-8ccc-cccccccccccc', readMessageId);
    assert.equal(f.state.cleared.length, 0); assert.equal(f.state.receipts.length, 0);
    assert.deepEqual(JSON.parse(f.state.requests[0].options.body), { conversationId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', throughMessageId: readMessageId });
    f.state.requests[0].resolve(response({ success: true, readThrough: '2026-09-26T20:00:00.123001Z' })); await pending;
    assert.equal(f.state.cleared.length, 0, 'a bounded receipt refreshes counts without clearing later arrivals');
    assert.deepEqual(f.state.refreshes[0], ['account-a', { invalidate: true }]);
    assert.equal(f.state.receipts[0].payload.conversationId, 'cccccccc-cccc-4ccc-8ccc-cccccccccccc');
    assert.equal(f.state.receipts[0].payload.readThrough, '2026-09-26T20:00:00.123001Z');
    assert.equal(f.state.broadcasts.length, 1);
});

test('temporary or missing message ids never produce a read request', async () => {
    const f = readFixture();
    await f.read('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
    await f.read('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'temp-123');
    assert.equal(f.state.requests.length, 0);
});

test('rejected reads retain counts and a delayed read never sends on the newly selected channel', async () => {
    const failed = readFixture(), write = failed.read('cccccccc-cccc-4ccc-8ccc-cccccccccccc', readMessageId);
    failed.state.requests[0].resolve(response({ success: false })); await write;
    assert.equal(failed.state.cleared.length, 0); assert.equal(failed.state.broadcasts.length, 0);
    assert.equal(failed.state.toasts.length, 1);
    const moved = readFixture(), old = moved.read('cccccccc-cccc-4ccc-8ccc-cccccccccccc', readMessageId);
    moved.activeConversationRef.current = { id: 'conversation-b' };
    moved.workspaceRef.current = 'scope-b';
    moved.state.requests[0].resolve(response({ success: true })); await old;
    assert.equal(moved.state.receipts.length, 0); assert.equal(moved.state.broadcasts.length, 0);
});

test('the actual incoming-message subscription schedules a scoped read after displaying the message', async () => {
    const handlers = [], profile = deferred(), candidates = [], painted = [], presenceAsked = [];
    const workspaceRef = { current: 'scope-a' }, activeConversationRef = { current: { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' } };
    const channel = { on(_type, spec, handler) { handlers.push({ spec, handler }); return this; }, subscribe() { return this; } };
    const query = { select() { return this; }, eq() { return this; }, maybeSingle() { return profile.promise; } };
    const block = slice(messenger, '    // Subscribe to real-time messages for ACTIVE conversation', '    // A rendered row outside the viewport');
    let incomingRead;
    const f = readFixture();
    evaluate(block, {
        useEffect: fn => fn(), user: { id: 'account-a' }, activeConversation: { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' },
        workspaceKey: 'scope-a', workspaceRef, activeConversationRef, getHiddenMessageIds: () => new Set(),
        supabase: { channel: () => channel, from: () => query },
        preferencesRef: { current: { messageSounds: false } }, profileCacheRef: { current: new Map() }, PROFILE_CACHE_MAX: 50,
        setMessages: update => painted.push(update([])), setIncomingRead: value => { candidates.push(value); },
        setConversations: update => update([]), typingChannelRef: { current: null }, loadMessagesRef: {},
        historyWindowRef: { current: { hasNewer: false } }, incomingRead, messages: [], compareMessageTimestamps, markConversationReadRef: { current: f.read },
        refreshPresence: ids => presenceAsked.push(...ids), setOtherUserLastSeen() {},
    }, 'undefined');
    const handler = handlers.find(h => h.spec.event === 'INSERT').handler;
    const event = { new: { id: readMessageId, sender_id: 'account-b', conversation_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', content: 'Hello', created_at: '2026-09-26T20:00:00Z' } };
    const pending = handler(event); profile.resolve({ data: { id: 'account-b' } }); await pending;
    assert.equal(painted[0][0].id, readMessageId);
    // Their message is activity: the header asks the presence door again (2026-11-11).
    assert.deepEqual(presenceAsked, ['account-b']);
    assert.deepEqual(candidates, [{ scope: 'scope-a', conversationId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', messageId: readMessageId }]);
    const effect = slice(messenger, '    // A rendered row outside the viewport', '    // Typing indicator broadcast');
    evaluate(effect, { useEffect: fn => fn(), incomingRead: candidates[0], workspaceRef, messages: painted[0], compareMessageTimestamps,
        isMessageId, visibleMessageBoundary, document: { visibilityState: 'visible' }, activeConversationRef,
        visibleReadRef: { current: null }, lastVisibleReadRef: { current: null }, pendingScrollRef: { current: null },
        requestAnimationFrame: fn => { fn(); return 1; }, cancelAnimationFrame() {},
        messagesContainerRef: { current: { getBoundingClientRect: () => ({ top: 0, bottom: 100, left: 0, right: 100 }), querySelectorAll: () => [{ dataset: { messageId: readMessageId }, getBoundingClientRect: () => ({ top: 0, bottom: 50, left: 0, right: 100 }) }] } },
        markConversationReadRef: { current: f.read } }, 'undefined');
    assert.equal(f.state.requests.length, 1);
    f.state.requests[0].resolve(response({ success: true }));
    workspaceRef.current = 'scope-b';
    await handler(event);
    assert.equal(candidates.length, 1, 'late prior-workspace message ignored');
});

function inboxFixture() {
    const pending = [], painted = [];
    const workspaceRef = { current: 'scope-a' };
    const code = slice(messenger, '    const loadConversations =', '    const markConversationRead =');
    const load = evaluate(code, {
        workspaceKey: 'scope-a', workspaceRef, workspaceSelection: { clubId: 'club-a', folder: 'messages' },
        loadConvInFlightRef: { current: null }, inboxRequestSequence: { current: 0 }, loadConversationsRef: {},
        isOnline: () => true, getAccessToken: () => 'fixture',
        authedFetch: () => { const p = deferred(); pending.push(p); return p.promise; },
        conversationsRef: { current: [] }, loadedWorkspaceUnreadRef: { current: { key: null, byConv: new Map(), counts: null, noticeBoardUnread: null } }, activeConversationRef: { current: null }, preferencesRef: { current: {} },
        announceMessengerActivity() {}, dockFailureText,
        setConversations: rows => painted.push(rows), setWorkspaceUnread: counts => painted.push(counts),
        setClubAccess() {}, setWeeklyPreview() {}, setInboxError() {}, setLoading() {}, setConnectionStatus() {}, setFeedOlder() {},
    }, 'loadConversations');
    return { load, pending, painted, workspaceRef };
}

test('post-read inbox invalidation starts a fresh request and ignores the delayed unread snapshot', async () => {
    const f = inboxFixture(); const old = f.load('account-a'), joined = f.load('account-a');
    assert.equal(f.pending.length, 1);
    const fresh = f.load('account-a', { invalidate: true }); assert.equal(f.pending.length, 2);
    f.pending[1].resolve(response({ success: true, conversations: [], unreadCounts: { messages: 0, invoices: 0 } })); await fresh;
    f.pending[0].resolve(response({ success: true, conversations: [{ id: 'old', unreadCount: 32 }], unreadCounts: { messages: 32 } }));
    await Promise.all([old, joined]);
    assert.equal(f.painted.length, 2); assert.deepEqual(f.painted[1].counts, { messages: 0, invoices: 0 });
});

test('notification snapshots obey request ordering and persisted read invalidation', async () => {
    const pending = [], painted = [], feedRequestSequence = { current: 0 };
    const code = slice(notifications, '    const fetchNotifications =', '    // ── Delete notification');
    const fetchFeed = evaluate(code, {
        ...feedSync, accountId: 'account-a',
        useCallback: fn => fn, mounted: { current: true }, getAuthUser: () => ({ id: 'account-a' }),
        getAccessToken: async () => 'fixture', setUser() {}, setLoading() {}, feedRequestSequence,
        paginationRef: { current: { cursor: null, loading: false } }, setNextCursor() {}, setLoadingMore() {},
        fetch: () => { const p = deferred(); pending.push(p); return p.promise; }, isVisibleNotification: () => true,
        setNotifications: rows => painted.push(rows), notificationsRef: { current: [] },
        localStorage: { setItem() {} }, notificationCache: () => '',
    }, 'fetchNotifications');
    const first = fetchFeed(); await Promise.resolve();
    feedSync.invalidateFeedReads('account-a'); // A persisted write arrived before the second snapshot.
    const second = fetchFeed(); await Promise.resolve();
    pending[1].resolve(response({ success: true, notifications: [{ id: 'notice', read: true }] })); await second;
    pending[0].resolve(response({ success: true, notifications: [{ id: 'notice', read: false }] })); await first;
    assert.deepEqual(painted, [[{ id: 'notice', read: true }]]);
    const beforeRead = fetchFeed(); await Promise.resolve(); feedRequestSequence.current++;
    pending[2].resolve(response({ success: true, notifications: [{ id: 'notice', read: false }] })); await beforeRead;
    assert.equal(painted.length, 1);
});

test('notification broadcasts refresh peer instances including matching React ids in another window', () => {
    let receive, refreshes = 0, rows = [{ id: 'delete-me' }, { id: 'keep-me' }];
    const code = slice(notifications, "        const cleanupNotifBc = listenBroadcast(", "        window.addEventListener('sp:join-details'");
    evaluate(code, {
        ...feedSync, catchUp: () => refreshes++, listenBroadcast: (_channel, handler) => { receive = handler; }, mounted: { current: true },
        BROADCAST_TAB_ID: 'window-a', instanceId: 'feed-a', user: { id: 'account-a' }, fetchNotifications: () => refreshes++,
        setNotifications: update => { rows = update(rows); },
    }, 'undefined');
    receive({ action: 'refresh_notifications', tabId: 'window-a', instanceId: 'feed-a' }); assert.equal(refreshes, 0);
    receive({ action: 'refresh_notifications', tabId: 'window-b', instanceId: 'feed-a' });
    receive({ action: 'refresh_notifications', tabId: 'window-a', instanceId: 'feed-b' });
    assert.equal(refreshes, 2);
    receive({ action: 'mark_all_read', userId: 'another-account' }); assert.equal(refreshes, 2);
    receive({ action: 'delete', id: 'delete-me', tabId: 'window-a' }); assert.equal(rows.length, 2);
    receive({ action: 'delete', id: 'delete-me', tabId: 'window-b' });
    assert.deepEqual(rows, [{ id: 'keep-me' }]); assert.equal(refreshes, 2, 'optimistic delete must not fetch pre-delete state');
});

test('Messenger return and cross-window events use current workspace handlers without reading a hidden window', () => {
    const listeners = new Map(), calls = [];
    let visibility = 'hidden', online = true, receive, cleanup;
    const code = slice(messenger, '    useEffect(() => {\n        const goOnline =', '    // Load user and conversations');
    evaluate(code, {
        useEffect: fn => { cleanup = fn(); }, isOnline: () => online,
        document: { get visibilityState() { return visibility; }, addEventListener: (name, fn) => listeners.set(name, fn), removeEventListener: name => listeners.delete(name) },
        window: { addEventListener: (name, fn) => listeners.set(name, fn), removeEventListener: name => listeners.delete(name) },
        navigator: { onLine: true }, setConnectionStatus() {},
        goOnlineUserRef: { current: { id: 'current-user' } }, activeConversationRef: { current: { id: 'active' } },
        loadConversationsRef: { current: (...args) => calls.push(['inbox', ...args]) }, loadMessagesRef: { current: id => calls.push(['messages', id]) },
        listenBroadcast: (_channel, fn) => { receive = fn; return () => { receive = null; }; },
    }, 'undefined');
    listeners.get('visibilitychange')(); assert.equal(calls.length, 0);
    receive('refresh_unread'); assert.deepEqual(calls, [['inbox', 'current-user', { invalidate: true }]]);
    visibility = 'visible'; online = false; listeners.get('visibilitychange')(); assert.equal(calls.length, 1);
    online = true; listeners.get('visibilitychange')(); assert.equal(calls.length, 3);
    assert.deepEqual(calls[2], ['messages', 'active']);
    cleanup(); assert.equal(listeners.size, 0); assert.equal(receive, null);
});

test('a failed visible read releases its boundary so an explicit second read can persist', async () => {
    const f = readFixture();
    const workspaceRef = f.workspaceRef;
    const lastVisibleReadRef = { current: null };
    const visibleReadRef = { current: null };
    const code = slice(messenger, '    // A rendered row outside the viewport', '    // Typing indicator broadcast');
    evaluate(code, {
        useEffect() {}, incomingRead: null, workspaceRef, activeConversationRef: f.activeConversationRef,
        messages: [{ id: readMessageId, conversation_id: f.activeConversationRef.current.id }],
        pendingScrollRef: { current: null }, lastVisibleReadRef, visibleReadRef,
        document: { visibilityState: 'visible' }, isMessageId, visibleMessageBoundary,
        messagesContainerRef: { current: { getBoundingClientRect: () => ({ top: 0, bottom: 100 }), querySelectorAll: () => [{ dataset: { messageId: readMessageId }, getBoundingClientRect: () => ({ top: 0, bottom: 50, left: 0, right: 100 }) }] } },
        markConversationReadRef: { current: f.read },
    }, 'undefined');
    visibleReadRef.current();
    visibleReadRef.current();
    assert.equal(f.state.requests.length, 1, 'coalesce the same in-flight boundary');
    f.state.requests[0].resolve(response({ success: false }));
    for (let i = 0; i < 8; i++) await Promise.resolve();
    visibleReadRef.current();
    assert.equal(f.state.requests.length, 2, 'failure must not permanently suppress this displayed boundary');
    f.state.requests[1].resolve(response({ success: true, readThrough: '2026-10-09T20:00:00Z' }));
    for (let i = 0; i < 8; i++) await Promise.resolve();
    visibleReadRef.current();
    assert.equal(f.state.requests.length, 2, 'acknowledged boundary stays deduplicated');
    assert.equal(f.state.broadcasts.length, 1);
    assert.ok(f.state.refreshes.includes('header'));
});

test('a late failure cannot unlock a replacement attempt at the same visible boundary', async () => {
    const pending = deferred(), lastVisibleReadRef = { current: null }, visibleReadRef = { current: null };
    const conversationId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    evaluate(slice(messenger, '    // A rendered row outside the viewport', '    // Typing indicator broadcast'), {
        useEffect() {}, incomingRead: null, workspaceRef: { current: 'scope-a' },
        activeConversationRef: { current: { id: conversationId } }, messages: [{ id: readMessageId, conversation_id: conversationId }],
        pendingScrollRef: { current: null }, lastVisibleReadRef, visibleReadRef,
        document: { visibilityState: 'visible' }, isMessageId, visibleMessageBoundary,
        messagesContainerRef: { current: { getBoundingClientRect: () => ({ top: 0, bottom: 100 }), querySelectorAll: () => [{ dataset: { messageId: readMessageId }, getBoundingClientRect: () => ({ top: 0, bottom: 50, left: 0, right: 100 }) }] } },
        markConversationReadRef: { current: () => pending.promise },
    }, 'undefined');
    visibleReadRef.current();
    const replacement = { key: lastVisibleReadRef.current.key };
    lastVisibleReadRef.current = replacement;
    pending.resolve(false);
    for (let i = 0; i < 8; i++) await Promise.resolve();
    assert.equal(lastVisibleReadRef.current, replacement);
});

function deletionFixture() {
 const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', original={id,content:'Original'}, arrival={id:'later',content:'Concurrent arrival'};
 const state={rows:[original],requests:[],toasts:[],events:[],writes:[]};
 const hidden=new Set(), workspaceRef={current:'scope-a'},activeConversationRef={current:{id:'conversation-a'}};
 const cache=new Map([['conversation-a',[original]]]);
 state.previews=[{id:'conversation-a',last_message_preview:'Original',lastMessage:'Original'}];
 state.reloads=[];
 const remove=evaluate(slice(messenger,'    const refreshOfficialPreview =','    // Handle message editing'),{
  isOfficialBroadcastAccount,setConversations:update=>{state.previews=update(state.previews);},
  loadConversationsRef:{current:(...args)=>state.reloads.push(args)},
  user:{id:'account-a'},activeConversation:{id:'conversation-a'},workspaceRef,activeConversationRef,localStorage:{setItem:(...args)=>state.writes.push(args)},
  deletionFlightsRef:{current:new Set()},getHiddenMessageIds:()=>hidden,messageCacheRef:{current:cache},getAccessToken:()=> 'fixture',
  authedFetch:(_url,options)=>{const request=deferred();state.requests.push({...request,options});return request.promise;},
  setMessages:update=>{state.rows=update(state.rows);},setToast:toast=>state.toasts.push(toast),saveJarvisHistory(){},isMessageId,
  busEmit:{dataMutated:(...args)=>state.events.push(args)},refreshUnread:()=>state.events.push('unread'),broadcastSync:()=>state.events.push('sync'),console:{warn(){}},
 },'handleDeleteMessage');
 return {id,original,arrival,state,hidden,cache,remove,workspaceRef,activeConversationRef};
}
test('message deletion waits for persistence then prevents cached resurrection and refreshes both counts',async()=>{
 const f=deletionFixture(),pending=f.remove(f.id);
 assert.deepEqual(f.state.rows,[f.original]);assert.deepEqual(f.state.toasts,[]);
 assert.deepEqual(JSON.parse(f.state.requests[0].options.body),{messageId:f.id,deleteType:'for_me'});
 f.state.rows.push(f.arrival);
 f.state.requests[0].resolve(response({success:true}));assert.equal(await pending,true);
 assert.deepEqual(f.state.rows,[f.arrival]);assert.deepEqual(f.cache.get('conversation-a'),[]);assert.equal(f.hidden.has(f.id),true);
 assert.equal(f.state.writes[0][0],'sp-hidden-messages:account-a');assert.equal(f.state.events.length,3);
});
test('the official preview clears and reloads only after account-only deletion is acknowledged',async()=>{
 const f=deletionFixture();
 f.activeConversationRef.current.otherUser={id:SMARTER_POKER_OFFICIAL_ID};
 const pending=f.remove(f.id);
 assert.equal(f.state.previews[0].last_message_preview,'Original');
 assert.deepEqual(f.state.reloads,[]);
 f.state.requests[0].resolve(response({success:true}));
 assert.equal(await pending,true);
 assert.equal(f.state.previews[0].last_message_preview,null);
 assert.equal(f.state.previews[0].lastMessage,null);
 assert.deepEqual(f.state.reloads,[['account-a',{invalidate:true}]]);
});
test('rejected deletion preserves the message and concurrent arrivals with no false success or snapshot rollback',async()=>{
 const f=deletionFixture(),pending=f.remove(f.id,'for_everyone');f.state.rows.push(f.arrival);
 f.state.requests[0].resolve(response({success:false}));assert.equal(await pending,false);
 assert.deepEqual(f.state.rows,[f.original,f.arrival]);assert.equal(f.hidden.size,0);assert.equal(f.state.events.length,0);
 assert.equal(f.state.toasts.at(-1).type,'error');
 const retry=f.remove(f.id,'for_everyone');assert.equal(f.state.requests.length,2);f.state.requests[1].resolve(response({success:true}));await retry;
});
test('duplicate deletion is bounded and late acknowledgement never changes another account workspace',async()=>{
 const f=deletionFixture(),pending=f.remove(f.id);assert.equal(await f.remove(f.id),false);assert.equal(f.state.requests.length,1);
 f.workspaceRef.current='scope-b';f.activeConversationRef.current={id:'conversation-b'};
 f.state.rows=[f.arrival];f.cache.set('conversation-a',[f.arrival]);f.state.requests[0].resolve(response({success:true}));await pending;
 assert.deepEqual(f.state.rows,[f.arrival]);assert.deepEqual(f.cache.get('conversation-a'),[f.arrival]);assert.equal(f.state.toasts.length,0);
 assert.equal(f.state.writes[0][0],'sp-hidden-messages:account-a');
});

test('existing browser deletions migrate once and do not bleed into the next account',()=>{
 const user={id:'account-a'},values=new Map([['sp-hidden-messages',JSON.stringify([readMessageId])]]);
 const reader=evaluate(slice(messenger,'    const getHiddenMessageIds =','    const deletionFlightsRef ='),{
  user,deletedMessageIdsRef:{current:new Map()},legacyDeletionOwnerRef:{current:null},isMessageId,
  localStorage:{getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)},
 },'getHiddenMessageIds');
 assert.equal(reader().has(readMessageId),true);assert.equal(values.has('sp-hidden-messages'),false);
 assert.deepEqual(JSON.parse(values.get('sp-hidden-messages:account-a')),[readMessageId]);
 user.id='account-b';assert.equal(reader().size,0);
});

const failedResponse = (status, data = { success: false }) => ({ ok: false, status, json: async () => data });
const settle = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

test('a transient read failure retries quietly and succeeds without a toast', async () => {
    const f = readFixture(), write = f.read('cccccccc-cccc-4ccc-8ccc-cccccccccccc', readMessageId);
    f.state.requests[0].resolve(failedResponse(503)); await settle();
    assert.equal(f.state.requests.length, 2, 'a 503 is retried');
    f.state.requests[1].resolve(response({ success: true, readThrough: '2026-11-06T20:00:00Z' }));
    assert.equal(await write, true);
    assert.equal(f.state.toasts.length, 0);
    assert.equal(f.state.broadcasts.length, 1);
});

test('a read failure that outlasts every retry shows one toast and no receipt', async () => {
    const f = readFixture(), write = f.read('cccccccc-cccc-4ccc-8ccc-cccccccccccc', readMessageId);
    for (let i = 0; i < 3; i++) { await settle(); f.state.requests[i].resolve(failedResponse(503)); }
    assert.equal(await write, false);
    assert.equal(f.state.requests.length, 3);
    assert.equal(f.state.toasts.length, 1);
    assert.doesNotMatch(f.state.toasts[0].message, /Reopen/);
    assert.equal(f.state.broadcasts.length, 0); assert.equal(f.state.receipts.length, 0);
});

test('a refused read is final at once, and leaving the conversation abandons the retry silently', async () => {
    const refused = readFixture(), write = refused.read('cccccccc-cccc-4ccc-8ccc-cccccccccccc', readMessageId);
    refused.state.requests[0].resolve(failedResponse(403)); assert.equal(await write, false);
    assert.equal(refused.state.requests.length, 1); assert.equal(refused.state.toasts.length, 1);
    const left = readFixture(), pending = left.read('cccccccc-cccc-4ccc-8ccc-cccccccccccc', readMessageId);
    left.activeConversationRef.current = { id: 'conversation-b' };
    left.state.requests[0].resolve(failedResponse(503)); assert.equal(await pending, false);
    assert.equal(left.state.requests.length, 1); assert.equal(left.state.toasts.length, 0);
});

test('the final read error names the cause: connection, server, session or permission', async () => {
    const cases = [
        [() => Promise.reject(new TypeError('Failed to fetch')), /Check Your Connection/],
        [() => Promise.resolve(failedResponse(503)), /Server Is Not Responding/],
        [() => Promise.resolve(failedResponse(401)), /Session Has Expired/],
        [() => Promise.resolve(failedResponse(403)), /No Longer Have Access/],
        [() => Promise.resolve(response({ success: false })), /^Read Status Could Not Be Saved\.$/],
    ];
    for (const [answer, expected] of cases) {
        const f = readFixture(), write = f.read('cccccccc-cccc-4ccc-8ccc-cccccccccccc', readMessageId);
        for (let i = 0; i < 3; i++) {
            await settle();
            if (!f.state.requests[i]) break;
            answer().then(f.state.requests[i].resolve, error => { f.state.requests[i].resolve(Promise.reject(error)); });
        }
        assert.equal(await write, false);
        assert.equal(f.state.toasts.length, 1, String(expected));
        assert.match(f.state.toasts[0].message, expected);
        assert.equal(f.state.broadcasts.length, 0); assert.equal(f.state.receipts.length, 0); assert.equal(f.state.refreshes.length, 0);
        if (!/Connection|Server/.test(String(expected))) assert.equal(f.state.requests.length, 1, 'a refusal is not retried');
        else assert.equal(f.state.requests.length, 3, 'a connection or server failure uses every retry');
    }
});

test('a page that unmounts during a retry wait sends nothing more and shows nothing', async () => {
    const f = readFixture(), write = f.read('cccccccc-cccc-4ccc-8ccc-cccccccccccc', readMessageId);
    f.readReceiptsMountedRef.current = false;
    f.state.requests[0].resolve(failedResponse(503));
    assert.equal(await write, false);
    assert.equal(f.state.requests.length, 1);
    assert.equal(f.state.toasts.length, 0);
});
