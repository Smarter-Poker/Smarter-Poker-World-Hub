import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { persistMarkAllNotificationsRead } from '../src/lib/notificationReads.mjs';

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
