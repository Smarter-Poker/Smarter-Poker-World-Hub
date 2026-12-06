// 2026-12-05: the World Hub's database request volume (Supabase cost programme).
// Edge logs 2026-12-05 23:00-23:10 UTC: ~7,100 World Hub server requests per
// ten minutes, most of them the messenger badge poll and dock refreshes. These
// tests pin the three root causes that were removed:
//   1. every keyset read asked once more after a short page (always empty);
//   2. the dock and feed asked fn_club_notice_unread_counts once per club;
//   3. the badge polled get-header-stats every 30 s and the dock re-read the
//      whole inbox for every incoming message, hidden tabs included.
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

test('the Messenger page inbox poll skips hidden tabs and one tab return reloads once', () => {
    const page = readFileSync(new URL('../pages/hub/messenger.js', import.meta.url), 'utf8');
    assert.match(page, /if \(document\.visibilityState === 'hidden'\) return;\n\s*loadConversationsRef\.current\?\.\(user\.id\);\n\s*\}, 30000\);/);
    assert.match(page, /if \(now - lastWakeAt < 1000\) return;/);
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
