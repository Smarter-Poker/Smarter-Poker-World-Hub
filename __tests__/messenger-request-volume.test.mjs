// 2026-12-05: the World Hub's database request volume (Supabase cost programme).
// Edge logs 2026-12-05 23:00-23:10 UTC: ~7,100 World Hub server requests per
// ten minutes, most of them the messenger badge poll and dock refreshes. These
// tests pin the three root causes that were removed:
//   1. every keyset read asked once more after a short page (always empty);
//   2. the dock and feed asked fn_club_notice_unread_counts once per club;
//   3. the badge polled get-header-stats every 30 s and the dock re-read the
//      whole inbox for every incoming message, hidden tabs included.
import aliasComponents from './helpers/messengerAlias.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getMessengerWorkspace, getMessengerClubs, getMessengerUnreadSummary, PAGE_ROWS, POSTGREST_MAX_ROWS } from '../src/lib/messengerWorkspace.mjs';
import { createRefreshGate } from '../src/lib/messenger/refreshGate.mjs';

const user = '00000000-0000-4000-8000-000000000001';
const uuid = (prefix, n) => `${prefix}${String(n).padStart(12, '0')}`;
const clubId = n => uuid('10000000-0000-4000-8000-', n);
const pageId = n => uuid('20000000-0000-4000-8000-', n);
const thread = (inbox, n) => uuid(`3${String(inbox).padStart(7, '0')}-0000-4000-8000-`, n);

function account({ clubs = 4, perInbox = 12 } = {}) {
    const rows = [];
    for (let inbox = 0; inbox <= clubs; inbox++) {
        for (let n = 1; n <= perInbox; n++) {
            rows.push({ conversation_id: thread(inbox, n), context: inbox ? pageId(inbox) : null, is_group: true, title: 'Group',
                unread_count: n === 1 ? 1 : 0, last_message_at: new Date(Date.UTC(2026, 0, 1) + n * 60000).toISOString() });
        }
    }
    const tables = {
        club_members: Array.from({ length: clubs }, (_, i) => ({ user_id: user, club_id: clubId(i + 1), role: 'owner', status: 'active', membership_lifecycle_status: 'active', is_active: true })),
        clubs: Array.from({ length: clubs }, (_, i) => ({ id: clubId(i + 1), name: `Club ${i + 1}`, owner_id: user })),
        social_pages: Array.from({ length: clubs }, (_, i) => ({ id: pageId(i + 1), linked_entity_id: clubId(i + 1), linked_entity_type: 'club' })),
        club_messenger_staff_notice_groups: [], accounting_conversations: [], social_messages: [], messenger_conversation_state: [],
        social_conversations: rows.map(r => ({ id: r.conversation_id, is_request: false, last_message_preview: 'hi', group_name: 'Group' })),
        social_conversation_participants: [],
    };
    const trips = { tables: {}, rpcs: {}, total: 0 };
    const db = {
        from(table) {
            let data = [...(tables[table] || [])]; let order = null; let limit = Infinity;
            const q = {
                select() { return q; },
                eq(k, v) { data = data.filter(r => r[k] === v); return q; },
                neq(k, v) { data = data.filter(r => r[k] !== v); return q; },
                gt(k, v) { data = data.filter(r => r[k] > v); return q; },
                not(k) { data = data.filter(r => r[k] != null); return q; },
                contains() { data = []; return q; },
                in(k, values) { const wanted = new Set(values); data = data.filter(r => wanted.has(r[k])); return q; },
                order(k) { order = k; return q; },
                limit(n) { limit = n; return q; },
                then(resolve, reject) {
                    trips.total++; trips.tables[table] = (trips.tables[table] || 0) + 1;
                    if (order) data.sort((a, b) => String(a[order]).localeCompare(String(b[order])));
                    return Promise.resolve({ data: data.slice(0, Math.min(limit, POSTGREST_MAX_ROWS)), error: null }).then(resolve, reject);
                },
            };
            return q;
        },
        async rpc(name, args) {
            trips.total++; trips.rpcs[name] = (trips.rpcs[name] || 0) + 1;
            if (name === 'fn_get_user_conversations') return { data: rows.filter(r => r.context === (args.p_context_entity_id ?? null)), error: null };
            if (name === 'fn_club_notice_unread_counts') return { data: Object.fromEntries(args.p_clubs.map(id => [id, 2])), error: null };
            return { data: [], error: null };
        },
    };
    return { db, trips, tables };
}

test('the page size stays below the production gateway row cap, so a short page is the last page', () => {
    assert.ok(PAGE_ROWS <= POSTGREST_MAX_ROWS);
    assert.equal(POSTGREST_MAX_ROWS, 1000);
});

test('a short page ends a keyset read with no trailing empty request', async () => {
    const { db, trips } = account({ clubs: 4 });
    const clubs = await getMessengerClubs(db, user);
    assert.equal(clubs.length, 4);
    assert.equal(trips.tables.club_members, 1);
    assert.equal(trips.tables.clubs, 1);
    assert.equal(trips.tables.social_pages, 1);
});

test('a full page still continues, so no membership beyond the first page is lost', async () => {
    const { db, trips } = account({ clubs: PAGE_ROWS + 5, perInbox: 0 });
    const clubs = await getMessengerClubs(db, user);
    assert.equal(clubs.length, PAGE_ROWS + 5);
    assert.equal(trips.tables.club_members, 2);
});

test('a dock refresh asks for every club notice-board count in one call', async () => {
    const { db, trips } = account({ clubs: 6 });
    const dock = await getMessengerWorkspace(db, user, { workspace: 'dock' });
    assert.equal(trips.rpcs.fn_club_notice_unread_counts, 1);
    assert.equal(dock.success, true);
    const feed = account({ clubs: 6 });
    await getMessengerWorkspace(feed.db, user, { workspace: 'feed' });
    assert.equal(feed.trips.rpcs.fn_club_notice_unread_counts, 1);
    // Same fixture before this change: dock 48 requests, feed 55.
    assert.ok(trips.total <= 33, `dock made ${trips.total} requests`);
    assert.ok(feed.trips.total <= 40, `feed made ${feed.trips.total} requests`);
});

test('the unread summary keeps exact counts with fewer requests', async () => {
    const { db, trips } = account({ clubs: 4 });
    const summary = await getMessengerUnreadSummary(db, user);
    // One unread thread per inbox (personal + 4 clubs) plus 2 notice posts per club.
    assert.equal(summary.total, 5 + 4 * 2);
    assert.equal(trips.rpcs.fn_club_notice_unread_counts, 1);
    // Same fixture before this change: 27 requests (dock 36, feed 41).
    assert.ok(trips.total <= 19, `unread summary made ${trips.total} requests`);
});

test('the refresh gate collapses a burst into one read plus one trailing read', async () => {
    const reads = [];
    let release;
    const gate = createRefreshGate(catchUp => { reads.push(catchUp); return new Promise(resolve => { release = resolve; }); });
    assert.equal(gate.request(), 'started');
    assert.equal(gate.request(), 'queued');
    assert.equal(gate.request(true), 'queued');
    assert.equal(gate.request(), 'queued');
    release(); await new Promise(r => setImmediate(r));
    assert.deepEqual(reads, [false, true], 'the trailing read carries the catch-up any collapsed request asked for');
    release(); await new Promise(r => setImmediate(r));
    assert.equal(reads.length, 2);
});

test('a hidden tab reads nothing until it is visible, then reads exactly once', async () => {
    let hidden = true;
    const reads = [];
    const gate = createRefreshGate(async catchUp => { reads.push(catchUp); }, { isHidden: () => hidden });
    for (let i = 0; i < 25; i++) assert.equal(gate.request(), 'deferred');
    assert.equal(reads.length, 0);
    hidden = false;
    assert.equal(gate.wake(false), 'started');
    await new Promise(r => setImmediate(r));
    assert.deepEqual(reads, [false]);
    assert.equal(gate.wake(false), 'idle', 'a focus with nothing deferred reads nothing');
    assert.equal(gate.wake(true), 'started', 'a return from hidden always catches up');
});

test('a read that fails does not wedge the gate', async () => {
    let calls = 0;
    const gate = createRefreshGate(async () => { calls++; throw new Error('Messages Are Unavailable'); });
    gate.request(); await new Promise(r => setImmediate(r));
    gate.request(); await new Promise(r => setImmediate(r));
    assert.equal(calls, 2);
});

test('the dock routes every automatic re-read through the gate and spends nothing while hidden', () => {
    const dock = readFileSync(new URL('../src/components/messenger/dock/MessengerDock.jsx', import.meta.url), 'utf8');
    assert.match(dock, /createRefreshGate\(/);
    assert.doesNotMatch(dock, /void refresh\(/, 'no direct, ungated inbox read');
    assert.match(dock, /if \(documentIsHidden\(\)\) \{ gate\.current\.request\(true\); return; \}/);
    assert.match(dock, /announceMessengerActivity\(\)/);
    // No new realtime subscription was added for this: still exactly one channel.
    assert.equal((dock.match(/postgres_changes/g) || []).length, 1);
});

test('the unread badge is change-driven: no 30 second poll, idle and hidden tabs never poll', () => {
    const hook = readFileSync(new URL('../src/hooks/useUnreadCount.jsx', import.meta.url), 'utf8');
    assert.doesNotMatch(hook, /setInterval\(tick, 30000\)/);
    assert.match(hook, /UNREAD_DRIFT_CHECK_MS = 120000/);
    assert.match(hook, /addEventListener\(MESSENGER_ACTIVITY_EVENT, onActivity\)/);
    assert.match(hook, /if \(isHidden\(\)\) return;/);
    assert.match(hook, /UNREAD_IDLE_AFTER_MS\) \{ missedWhileIdle = true; return; \}/);
    // The notifications channel already existed; no new postgres_changes table.
    const tablesWatched = [...hook.matchAll(/table: '([a-z_]+)'/g)].map(m => m[1]);
    assert.deepEqual([...new Set(tablesWatched)].sort(), ['club_notice_board', 'notifications']);
});

test('the Messenger page inbox poll skips hidden and idle tabs, wakes once from hidden, and announces unread deltas', () => {
    const page = readFileSync(new URL('../pages/hub/messenger.js', import.meta.url), 'utf8');
    assert.match(page, /if \(document\.visibilityState === 'hidden'\) return;\n\s*if \(Date\.now\(\) - lastInputAt > UNREAD_IDLE_AFTER_MS\) \{\n\s*missedWhileIdle = true;\n\s*return;\n\s*\}\n\s*loadConversationsRef\.current\?\.\(user\.id\);/);
    assert.match(page, /if \(event\?\.type === 'focus' && !wasHidden\) return;/);
    assert.match(page, /if \(now - lastWakeAt < 1000\) return;/);
    assert.match(page, /if \(convUnreadChanged \|\| countsChanged\) \{\n\s*announceMessengerActivity\(\);\n\s*\}/);
});

test('P0-A: ClubArenaWorkspace overlays live unreadCounts and noticeBoardUnread for the active club immediately', async () => {
    const { createRequire } = await import('node:module');
    const require = createRequire(import.meta.url);
    const React = require('react');
    const { renderToStaticMarkup } = require('react-dom/server');
    const ts = require('typescript');
    const code = ts.transpileModule(
        readFileSync(new URL('../src/components/messenger/ClubArenaWorkspace.js', import.meta.url), 'utf8'),
        { fileName: 'ClubArenaWorkspace.jsx', compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 } }
    ).outputText;
    const mod = { exports: {} };
    new Function('require', 'module', 'exports', code)(require, mod, mod.exports);
    const ClubArenaWorkspace = mod.exports.default;
    const theme = { card: '#fff', text: '#111', border: '#ccc', textSec: '#555', blue: '#007bff' };
    const clubs = [{ id: 'a', name: 'First Club', canManage: true }, { id: 'b', name: 'Second Club', canManage: false }];
    const noop = () => {};

    // Stale global snapshot says 0 for club 'a' and 2 for club 'b', while active club 'a'
    // just received 3 unread messages + 1 unread invoice + 2 unread notices.
    const incomingHtml = renderToStaticMarkup(React.createElement(ClubArenaWorkspace, {
        clubs, open: true, clubId: 'a', folder: 'messages', theme,
        onEnter: noop, onExit: noop, onFolder: noop,
        unreadCounts: { messages: 3, invoices: 1 },
        noticeBoardUnread: 2,
        clubUnread: { a: { messages: 0, invoices: 0 }, b: { messages: 2, invoices: 0 } },
        clubNoticeUnread: { a: 0, b: 0 },
    }));
    assert.match(incomingHtml, /aria-label="8 Unread"/, 'Club Arena header badge must include live active club unread counts');
    assert.match(incomingHtml, /First Club \(6 Unread\)/, 'active club option must match live unreadCounts + noticeBoardUnread');
    assert.match(incomingHtml, /Second Club \(2 Unread\)/, 'other clubs retain global snapshot counts');

    // Stale global snapshot still says 4 unread on club 'a' right after reading them all.
    const clearedHtml = renderToStaticMarkup(React.createElement(ClubArenaWorkspace, {
        clubs, open: true, clubId: 'a', folder: 'messages', theme,
        onEnter: noop, onExit: noop, onFolder: noop,
        unreadCounts: { messages: 0, invoices: 0 },
        noticeBoardUnread: 0,
        clubUnread: { a: { messages: 4, invoices: 0 }, b: { messages: 0, invoices: 0 } },
        clubNoticeUnread: { a: 1, b: 0 },
    }));
    assert.doesNotMatch(clearedHtml, /First Club \(\d+ Unread\)/, 'active club option drops immediately when read');
    assert.doesNotMatch(clearedHtml, /Unread/, 'zero unreads across all clubs hides all badges immediately');
});

test('P0-B: MessengerDock skips workspace=resolve when popups/notifications are off or chat is expanded, and coalesces bursts per conversationId', async (t) => {
    const { createRequire } = await import('node:module');
    const vm = await import('node:vm');
    const require = createRequire(import.meta.url);
    const React = require('react');
    const renderer = require('react-test-renderer');
    const esbuild = require('esbuild');
    const dockStateMod = await import('../src/components/messenger/dock/dockState.mjs');
    const refreshGateMod = await import('../src/lib/messenger/refreshGate.mjs');
    const continuityOwnerMod = await import('../src/components/messenger/dock/dockContinuityOwner.mjs');
    const previewMod = await import('../src/lib/messengerPreview.mjs');

    const bundled = esbuild.transformSync(
        readFileSync(new URL('../src/components/messenger/dock/MessengerDock.jsx', import.meta.url), 'utf8'),
        { loader: 'jsx', format: 'cjs' }
    ).code;

    const actorId = '00000000-0000-4000-8000-000000000099';
    const convA = '30000000-0000-4000-8000-000000000001';
    const convB = '30000000-0000-4000-8000-000000000002';
    let msgSeq = 0;
    const nextMsgId = () => `40000000-0000-4000-8000-${String(++msgSeq).padStart(12, '0')}`;

    async function mountDock({ popupsPref = 'true', notificationsPref = true, initialStored = [] } = {}) {
        const resolveCalls = [];
        let holdResolve = null;
        let onInsert = null;
        let activityEvents = 0;
        const localMap = new Map([
            [`${dockStateMod.DOCK_STORAGE_PREFIX}popups:${actorId}`, popupsPref],
        ]);
        const sessionMap = new Map([
            [`${dockStateMod.DOCK_STORAGE_PREFIX}${actorId}`, JSON.stringify(initialStored)],
        ]);
        const makeStorage = map => ({
            getItem: k => (map.has(k) ? map.get(k) : null),
            setItem: (k, v) => map.set(k, String(v)),
            removeItem: k => map.delete(k),
        });
        const win = {
            innerHeight: 900,
            innerWidth: 1440,
            visualViewport: { height: 900, offsetTop: 0, addEventListener() {}, removeEventListener() {} },
            addEventListener(type, fn) { if (type === refreshGateMod.MESSENGER_ACTIVITY_EVENT) win._onActivity = fn; },
            removeEventListener() {},
            dispatchEvent(ev) { if (ev?.type === refreshGateMod.MESSENGER_ACTIVITY_EVENT) activityEvents++; return true; },
        };
        const doc = {
            visibilityState: 'visible',
            documentElement: {
                clientWidth: 1440,
                style: { getPropertyValue: () => '', setProperty() {}, removeProperty() {} },
            },
            addEventListener() {},
            removeEventListener() {},
        };
        class FakeMutationObserver { observe() {} disconnect() {} }
        const services = {
            supabase: {
                auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
                channel: () => {
                    const ch = {
                        on(_t, _f, cb) { onInsert = cb; return ch; },
                        subscribe(cb) { if (cb) cb('SUBSCRIBED'); return ch; },
                    };
                    return ch;
                },
                removeChannel() {},
            },
            getAuthUser: () => ({ id: actorId }),
            getPreferences: async () => ({ notifications: notificationsPref }),
            listenBroadcast: () => () => {},
            openMessenger() {},
            request: async (_url, opts) => {
                const body = JSON.parse(opts.body);
                if (body.workspace === 'resolve') {
                    resolveCalls.push(body.conversationId);
                    if (holdResolve) await holdResolve;
                    return {
                        ok: true,
                        json: async () => ({
                            success: true,
                            conversations: [{ id: body.conversationId }],
                            conversation: { id: body.conversationId, title: 'Club Thread', unreadCount: 1 },
                        }),
                    };
                }
                return { ok: true, json: async () => ({ success: true, conversations: [] }) };
            },
        };
        const mod = { exports: {} };
        const customRequire = (spec) => {
            if (spec === 'react') return React;
            if (spec === './DockIcons') return { MessageCircle: () => null, X: () => null, ExternalLink: () => null, Settings: () => null, Check: () => null };
            if (spec === './dockState.mjs') return dockStateMod;
            if (spec === './PokerAlias') return aliasComponents;
            if (spec === './MessengerChat') return { __esModule: true, default: () => null };
            if (spec === './dockContinuityOwner.mjs') return continuityOwnerMod;
            if (spec.endsWith('messengerPreview.mjs')) return previewMod;
            if (spec.endsWith('refreshGate.mjs')) return {
                ...refreshGateMod,
                documentIsHidden: () => doc.visibilityState === 'hidden',
                announceMessengerActivity: () => { activityEvents++; },
            };
            return require(spec);
        };
        vm.runInNewContext(bundled, {
            React,
            require: customRequire, module: mod, exports: mod.exports,
            window: win, document: doc,
            localStorage: makeStorage(localMap), sessionStorage: makeStorage(sessionMap),
            MutationObserver: FakeMutationObserver, CustomEvent: class { constructor(type) { this.type = type; } },
            setTimeout, clearTimeout, Date, Math, Promise, Map, Set, Number, String, JSON, Array, Object, Error, TypeError,
        });
        let tree;
        await renderer.act(async () => {
            tree = renderer.create(React.createElement(mod.exports.default, { services }));
            await new Promise(r => setImmediate(r));
        });
        t.after(() => renderer.act(() => tree.unmount()));
        return {
            resolveCalls,
            get activityEvents() { return activityEvents; },
            setHold(p) { holdResolve = p; },
            emitIncoming(convId) {
                onInsert({ new: { id: nextMsgId(), conversation_id: convId, sender_id: '00000000-0000-4000-8000-000000000077' } });
            },
        };
    }

    // 1. Popups disabled in dock -> 0 workspace=resolve calls, activity event still announced
    const popupsOff = await mountDock({ popupsPref: 'false', notificationsPref: true });
    await renderer.act(async () => {
        popupsOff.emitIncoming(convA);
        await new Promise(r => setImmediate(r));
    });
    assert.equal(popupsOff.resolveCalls.length, 0, 'popups off must make 0 resolve calls');
    assert.equal(popupsOff.activityEvents, 1, 'badge activity event still fires');

    // 2. Account notifications=false -> 0 workspace=resolve calls
    const notifsOff = await mountDock({ popupsPref: 'true', notificationsPref: false });
    await renderer.act(async () => {
        notifsOff.emitIncoming(convA);
        await new Promise(r => setImmediate(r));
    });
    assert.equal(notifsOff.resolveCalls.length, 0, 'notifications=false must make 0 resolve calls');

    // 3. Conversation already expanded in dock -> 0 incoming resolve calls after initial restore
    const expanded = await mountDock({ popupsPref: 'true', notificationsPref: true, initialStored: [{ id: convA, minimized: false }] });
    const afterRestoreCount = expanded.resolveCalls.length;
    assert.equal(afterRestoreCount, 1, 'restored chat resolved once on mount');
    await renderer.act(async () => {
        expanded.emitIncoming(convA);
        await new Promise(r => setImmediate(r));
    });
    assert.equal(expanded.resolveCalls.length, afterRestoreCount, 'expanded chat skips redundant incoming resolve');

    // 4. Burst of 8 incoming messages in convB coalesces into 1 in-flight + 1 trailing resolve
    const burst = await mountDock({ popupsPref: 'true', notificationsPref: true });
    let releaseFirst;
    burst.setHold(new Promise(r => { releaseFirst = r; }));
    await renderer.act(async () => {
        for (let i = 0; i < 8; i++) burst.emitIncoming(convB);
        await new Promise(r => setImmediate(r));
    });
    assert.equal(burst.resolveCalls.length, 1, 'only 1 in-flight resolve during burst');
    burst.setHold(null);
    await renderer.act(async () => {
        releaseFirst();
        await new Promise(r => setImmediate(r));
        await new Promise(r => setImmediate(r));
    });
    assert.equal(burst.resolveCalls.length, 2, 'burst of 8 collapses into 1 in-flight + 1 trailing resolve');
});

test('P1-3 & P1-4: MessageRequests, NoticeBoard, BugReportInboxWidget, and CashoutRequestActions enforce hidden-tab & mount-read guards', () => {
    const requestsPage = readFileSync(new URL('../pages/hub/messenger/requests.js', import.meta.url), 'utf8');
    assert.match(requestsPage, /createRefreshGate\(/);
    assert.match(requestsPage, /payload\?\.eventType === 'UPDATE' && payload\.new\?\.is_request !== true && payload\.old\?\.is_request !== true/);
    assert.match(requestsPage, /document\.visibilityState === 'hidden'/);

    const noticeBoard = readFileSync(new URL('../src/components/messenger/NoticeBoard.jsx', import.meta.url), 'utf8');
    assert.match(noticeBoard, /const shouldRehydrate = everSubscribed \|\| sawDisconnect \|\| hadSocketEvents;/);
    assert.match(noticeBoard, /if \(!wasHidden\) return;/);

    const bugInbox = readFileSync(new URL('../src/components/messenger/BugReportInboxWidget.jsx', import.meta.url), 'utf8');
    assert.match(bugInbox, /const channel = conversationId\s*\?\s*supabase/);
    assert.doesNotMatch(bugInbox, /bug-reports:\$\{conversationId \|\| 'pending'\}/, 'must never subscribe unfiltered social_messages when !conversationId');
    assert.match(bugInbox, /filter: `conversation_id=eq\.\$\{conversationId\}`/);
    assert.match(bugInbox, /if \(!wasHidden && !dirtyWhileHidden\) return;/);

    const cashout = readFileSync(new URL('../src/components/messenger/CashoutRequestActions.js', import.meta.url), 'utf8');
    assert.match(cashout, /if \(initialCardRef\.current\) \{\s*setLoading\(false\);/);
    assert.match(cashout, /if \(!wasHidden\) return;/);
});

test('a dock mount reads its inbox once, on subscription, with a fallback if realtime never subscribes', () => {
    const dock = readFileSync(new URL('../src/components/messenger/dock/MessengerDock.jsx', import.meta.url), 'utf8');
    assert.match(dock, /const DOCK_FIRST_READ_FALLBACK_MS = 3000;/);
    const mount = dock.slice(dock.indexOf('let firstRead'), dock.indexOf('const stop = listenBroadcast'));
    // The only immediate reads in the mount are the fallback timer and subscribed().
    assert.equal((mount.match(/requestRefresh\(true\)/g) || []).length, 2);
    assert.match(mount, /if \(firstRead\) \{ clearTimeout\(firstRead\); firstRead = null; \}/);
});

test('the badge listens for exactly the event the dock announces', async () => {
    const gate = await import('../src/lib/messenger/refreshGate.mjs');
    const hook = readFileSync(new URL('../src/hooks/useUnreadCount.jsx', import.meta.url), 'utf8');
    assert.match(hook, new RegExp(`export const MESSENGER_ACTIVITY_EVENT = '${gate.MESSENGER_ACTIVITY_EVENT}';`));
});

import './messenger-workspace-single-pass-and-dock-coalesce.law.test.mjs';
import './messenger-club-page-metadata-cache.law.test.mjs';

test('a dock chat in a hidden tab is not re-read for every message, and is re-read when the tab is shown (MSGR-HIDDEN-DOCK-WAITS-1)', () => {
    const chat = readFileSync(new URL('../src/components/messenger/dock/MessengerChat.jsx', import.meta.url), 'utf8');
    const start = chat.indexOf('const refresh = payload => {');
    const body = chat.slice(start, chat.indexOf('\n        };', start) + '\n        };'.length);
    // Runs the chat's own handler: 40 messages arrive, then says how many reads were booked.
    const readsBooked = (visibilityState, nearBottom = true) => {
        const seen = { reads: 0, pill: 0 };
        const run = new Function('seen', 'document', 'nearBottom', `
            let refreshTimer = null;
            const current = () => true, loadMutationSeq = { current: 0 }, inFlightLoad = { current: null }, scroll = { current: null };
            const clearTimeout = () => {}, setTimeout = fn => { fn(); return 1; };
            const setNewAvailable = () => { seen.pill += 1; }, visibleMessageBoundary = () => null, load = () => { seen.reads += 1; };
            ${body}
            for (let i = 0; i < 40; i += 1) refresh({ eventType: 'INSERT' });`);
        run(seen, { visibilityState }, { current: nearBottom });
        return seen;
    };
    assert.equal(readsBooked('visible').reads, 40, 'premise: a visible chat reads');
    assert.equal(readsBooked('hidden').reads, 0, 'a hidden chat books no read');
    assert.equal(readsBooked('hidden', false).pill, 40, 'the new-messages pill is still raised for a reader who had scrolled up');
    assert.match(chat, /if \(document\.visibilityState === 'visible'\) \{ void load\(/, 'returning to the tab reads once');
});
