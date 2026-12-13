import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { persistMarkAllNotificationsRead } from '../src/lib/notificationReads.mjs';
import { listMutedNotificationTargets } from '../src/lib/notificationTypeMute.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('persistMarkAllNotificationsRead marks both social and poker/page inboxes read', async () => {
    const calls = [];
    const fakeFetch = async (url, init) => {
        calls.push({ url, method: init.method, body: JSON.parse(init.body), auth: init.headers.Authorization });
        return { ok: true, json: async () => ({ success: true }) };
    };
    const ok = await persistMarkAllNotificationsRead('tok-123', fakeFetch);
    assert.equal(ok, true);
    assert.equal(calls.length, 2);
    assert.deepEqual(
        calls.map((c) => [c.url, c.method, c.body]).sort(),
        [
            ['/api/notifications/mark-read', 'POST', {}],
            ['/api/poker/notifications', 'PUT', { mark_all: true }],
        ],
    );
});

test('UniversalHeader updates liveNotificationCount on EventType.NOTIFICATIONS_READ and getHeaderStats', () => {
    const src = read('src/components/ui/UniversalHeader.js');
    assert.match(src, /eventBus\.on\(EventType\.NOTIFICATIONS_READ,[\s\S]*?allRead === true[\s\S]*?setLiveNotificationCount\(0\)/);
    assert.match(src, /eventBus\.on\(EventType\.NOTIFICATIONS_READ,[\s\S]*?setLiveNotificationCount\(\(prev\)/);
    assert.match(src, /setNotificationCount\(result\.notificationCount\);\s*\n\s*setLiveNotificationCount\(result\.notificationCount\);/);
});

test('HubNotificationsFeed mark-all button calls markAllAsRead and clears liveNotificationCount', () => {
    const src = read('src/components/notifications/HubNotificationsFeed.jsx');
    assert.match(src, /persistMarkAllNotificationsRead/);
    assert.match(src, /const markAllAsRead = async/);
    assert.match(src, /setLiveNotificationCount\(0\)/);
    assert.match(src, /Math\.max\(unreadCount, liveNotificationCount \|\| 0\) > 0/);
});

test('All World Hub public.notifications Realtime listeners authenticate via realtime.setAuth', () => {
    const supabaseSrc = read('src/lib/supabase.ts');
    assert.match(supabaseSrc, /onAuthStateChange[\s\S]*?realtime\?\.setAuth/);

    const callSrc = read('src/components/calls/CallProvider.jsx');
    assert.match(callSrc, /supabase\.realtime\.setAuth\(token\)/);

    const socialSrc = read('pages/hub/social-media/index.js');
    assert.match(socialSrc, /supabase\.realtime\.setAuth\(token\)/);
    assert.match(socialSrc, /event:\s*'UPDATE'[\s\S]*?table:\s*'notifications'/);
});

test('No World Hub messaging path bypasses fn_send_message_once or /api/messenger/send-message', () => {
    const hostSrc = read('pages/api/home-games/message-host.js');
    assert.match(hostSrc, /rpc\('fn_send_message_once'/);
    assert.match(hostSrc, /deliverCommittedMessagePushes/);
    assert.doesNotMatch(hostSrc, /rpc\('fn_send_message'/);

    const socialSvc = read('src/services/SocialService.js');
    assert.match(socialSvc, /fetch\('\/api\/messenger\/send-message'/);
    assert.doesNotMatch(socialSvc, /\.from\('social_messages'\)\s*\.insert\(/);
});

test('listMutedNotificationTargets maps muted preference keys to ordered metadata', () => {
    assert.deepEqual(listMutedNotificationTargets(new Set()), []);
    assert.deepEqual(listMutedNotificationTargets(null), []);

    const items = listMutedNotificationTargets(new Set(['comment', 'like', 'unknown_key']));
    assert.equal(items.length, 2);
    assert.deepEqual(items.map((item) => item.key), ['like', 'comment']);
    assert.equal(items[0].label, 'Post Likes');
    assert.equal(items[1].label, 'Comments');
});

test('HubNotificationsFeed exposes Muted Notifications quick-manager and per-row Muted pill', () => {
    const src = read('src/components/notifications/HubNotificationsFeed.jsx');
    assert.match(src, /listMutedNotificationTargets/);
    assert.match(src, /data-testid="notif-muted-manager-trigger"/);
    assert.match(src, /data-testid="notif-muted-manager-sheet"/);
    assert.match(src, /data-testid="notif-row-muted-pill"/);
    assert.match(src, /Muted Notifications/);
    assert.match(src, /Turn On/);
});

test('Club Arena NotificationBell in World Hub syncs allRead: true and offers per-type mute', () => {
    const src = read('src/components/club-arena/NotificationBell.js');
    assert.match(src, /action:\s*'mark_all_read'/);
    assert.match(src, /allRead:\s*true/);
    assert.match(src, /resolveNotificationMuteTarget/);
    assert.match(src, /setNotificationTypeEnabled/);
    assert.match(src, /Don't Receive \$\{muteTarget\.label\} Notifications/);
    assert.match(src, /Turn On \$\{muteTarget\.label\} Notifications/);
});

test('Social Media notification drawer supports long-press and options per-type mute with Undo', () => {
    const src = read('pages/hub/social-media/index.js');
    assert.match(src, /resolveNotificationMuteTarget/);
    assert.match(src, /setNotificationTypeEnabled/);
    assert.match(src, /onTouchStart/);
    assert.match(src, /onContextMenu/);
    assert.match(src, /Don't Receive \$\{muteTarget\.label\} Notifications/);
    assert.match(src, /Turn On \$\{muteTarget\.label\} Notifications/);
});

test('24h hardening: useUnreadCount syncNotificationCount accepts functional updaters and is memoized', () => {
    const src = read('src/hooks/useUnreadCount.jsx');
    assert.match(src, /const syncNotificationCount = useCallback\(\(nextOrUpdater\) =>/);
    assert.match(src, /typeof nextOrUpdater === 'function'/);
});

test('24h hardening: push-dispatch checks Supabase errors on push_subscriptions and push_outbox writes', () => {
    const src = read('pages/api/cron/push-dispatch.js');
    assert.match(src, /const \{ data: subs, error: subsErr \} = await supabase/);
    assert.match(src, /if \(subsErr\)/);
    assert.match(src, /const \{ error: carrierErr \} = await supabase\.from\('push_outbox'\)/);
    assert.match(src, /const \{ error: sentErr \} = await supabase\.from\('push_outbox'\)/);
});

test('24h hardening: pageOverlayStore awaits persistMarkAllNotificationsRead before emitting notifCleared', () => {
    const src = read('src/stores/pageOverlayStore.js');
    assert.match(src, /persistMarkAllNotificationsRead/);
    const persistIdx = src.indexOf('await persistMarkAllNotificationsRead');
    const clearIdx = src.indexOf('set({ notifCleared:');
    assert.ok(persistIdx > -1 && clearIdx > persistIdx, 'notifCleared must fire after persistMarkAllNotificationsRead');
});

test('24h hardening: push-types fails closed on GET error with no-store and mark-read rejects invalid IDs', () => {
    const pushTypes = read('pages/api/notifications/push-types.js');
    assert.match(pushTypes, /Cache-Control', 'private, no-store'/);
    assert.match(pushTypes, /error: loadErr/);
    assert.match(pushTypes, /status\(503\)/);

    const markRead = read('pages/api/notifications/mark-read.js');
    assert.match(markRead, /if \(safeIds\.length === 0\)\s*\{\s*return res\.status\(400\)/);
});

test('24h hardening: all 15 audited production notification types map to canonical push preference keys', async () => {
    const { eventToTypeKey } = await import('../src/lib/push/push-prefs.js');
    const expected = [
        ['rakeback_received', 'cashier'],
        ['settlement', 'cashier'],
        ['financial_attestation', 'cashier'],
        ['accounting_invoice_detail', 'cashier'],
        ['financial_digest', 'cashier'],
        ['club_monthly_pnl', 'cashier'],
        ['financial_incident', 'cashier'],
        ['weekly_payout_report', 'cashier'],
        ['union_statements_issued', 'cashier'],
        ['weekly_horse_promo_report', 'cashier'],
        ['weekly_settlement_summary', 'cashier'],
        ['club_invite_signup', 'club_announcement'],
        ['club_invite_verified', 'club_announcement'],
        ['weekly_wire_published', 'system'],
        ['monthly_magazine_published', 'system'],
    ];
    for (const [raw, canonical] of expected) {
        assert.equal(eventToTypeKey(raw), canonical, `Expected ${raw} -> ${canonical}`);
    }
});

test('24h hardening: cross-surface smarter_poker_notif_prefs_sync and UniversalHeader mark_all_read broadcast', () => {
    assert.match(read('src/components/notifications/HubNotificationsFeed.jsx'), /smarter_poker_notif_prefs_sync/);
    assert.match(read('src/components/club-arena/NotificationBell.js'), /smarter_poker_notif_prefs_sync/);
    assert.match(read('pages/hub/social-media/index.js'), /smarter_poker_notif_prefs_sync/);
    assert.match(read('src/components/ui/UniversalHeader.js'), /action === 'mark_all_read'/);
});

test('TODO upgrades: poker notifications mark_all paginates past 100 rows with no-store, undo auto-dismisses, and bell/drawer expose Muted manager', () => {
    const pokerNotifs = read('pages/api/poker/notifications.js');
    assert.match(pokerNotifs, /MAX_BATCHES = 10/);
    assert.match(pokerNotifs, /Cache-Control', 'private, no-store'/);

    const feed = read('src/components/notifications/HubNotificationsFeed.jsx');
    assert.match(feed, /setTimeout\(\(\) => setUndoMute\(null\), 8000\)/);

    const bell = read('src/components/club-arena/NotificationBell.js');
    assert.match(bell, /setTimeout\(\(\) => setMuteNotice\(null\), 8000\)/);
    assert.match(bell, /data-testid="bell-muted-manager-trigger"/);
    assert.match(bell, /data-testid="bell-muted-manager-panel"/);

    const social = read('pages/hub/social-media/index.js');
    assert.match(social, /setTimeout\(\(\) => setNotifUndoMute\(null\), 8000\)/);
    assert.match(social, /data-testid="social-muted-manager-trigger"/);
    assert.match(social, /data-testid="social-muted-manager-panel"/);
    assert.match(social, /if \(cancelled\) return;[\s\S]*?setNotifications/);
});


test('root-cause hardening: delete and mark-read refuse silent 0-row outcomes and HubNotificationsFeed surfaces delete refusals', () => {
    const deleteApi = read('pages/api/notifications/delete.js');
    assert.match(deleteApi, /Cache-Control['"],\s*['"]private, no-store['"]/);
    assert.match(deleteApi, /if \(deletedCount === 0\)[\s\S]*?status\(404\)[\s\S]*?success:\s*false/);

    const markReadApi = read('pages/api/notifications/mark-read.js');
    assert.match(markReadApi, /batchRows[\s\S]*?\.select\('id'\)/);
    assert.match(markReadApi, /singleRows[\s\S]*?\.select\('id'\)/);
    assert.match(markReadApi, /allRows[\s\S]*?\.select\('id'\)/);
    assert.match(markReadApi, /if \(updatedCount === 0\)[\s\S]*?status\(404\)[\s\S]*?success:\s*false/);

    const feed = read('src/components/notifications/HubNotificationsFeed.jsx');
    assert.match(feed, /typeof data\?\.deleted === 'number' && data\.deleted === 0/);
    assert.match(feed, /toast\.error\('Notification Could Not Be Dismissed\. Please Try Again\.'\)/);
});


test('root-cause hardening: all notification readers share callerSupabase RLS boundary with writers and mark-all verifies 0 remaining unread', () => {
    for (const file of [
        'pages/api/notifications/feed.js',
        'pages/api/notifications/list.js',
        'pages/api/user/get-header-stats.js',
    ]) {
        const src = read(file);
        assert.match(src, /import\s+\{\s*callerSupabase\s*\}\s+from\s+['"][^'"]+server\/callerSupabase['"]/, `${file} must import callerSupabase`);
        assert.match(src, /callerSupabase\(req\)\s*\.from\('personal_notifications'\)/, `${file} must read personal_notifications through callerSupabase(req)`);
    }

    const markRead = read('pages/api/notifications/mark-read.js');
    assert.match(markRead, /from\('personal_notifications'\)[\s\S]*?remainingUnread/);
    assert.match(markRead, /if \(\(remainingUnread \|\| 0\) > 0\)[\s\S]*?status\(500\)[\s\S]*?success:\s*false/);

    const bell = read('src/components/club-arena/NotificationBell.js');
    assert.match(bell, /setMuteError\('Could Not Mark Notifications Read\. Please Try Again\.'\)/);
    assert.match(bell, /const markItemRead = async/);
    assert.match(bell, /persistNotificationReads\(\[notif\.id\], token\)/);

    const social = read('pages/hub/social-media/index.js');
    assert.match(social, /receipt\?\.success !== true/);
    assert.match(social, /markReadFiredRef\.current = false;[\s\S]*?toast\.error\('Could Not Mark Notifications Read\. Please Try Again\.'\)/);
});
