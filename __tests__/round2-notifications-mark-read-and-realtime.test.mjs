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
