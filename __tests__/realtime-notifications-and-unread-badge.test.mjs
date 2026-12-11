import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

test('useUnreadCount authenticates Realtime before subscribing to public.notifications and syncs the app badge', () => {
    const src = read('src/hooks/useUnreadCount.jsx');
    const authIdx = src.indexOf('supabase.realtime.setAuth');
    const subIdx = src.indexOf('.subscribe(');
    assert.ok(authIdx !== -1, 'useUnreadCount must call supabase.realtime.setAuth before subscribing');
    assert.ok(subIdx > authIdx, 'supabase.realtime.setAuth must happen before channel.subscribe()');
    assert.match(src, /navigator\.setAppBadge\(/, 'useUnreadCount must update the PWA app badge');
    assert.match(src, /navigator\.clearAppBadge\(/, 'useUnreadCount must clear the PWA app badge when total is 0');
    assert.match(src, /setNotificationCount:\s*syncNotificationCount/, 'UnreadContext must expose setNotificationCount');
});

test('HubNotificationsFeed authenticates Realtime before subscribing and applies UPDATE read flips', () => {
    const src = read('src/components/notifications/HubNotificationsFeed.jsx');
    const authIdx = src.indexOf('supabase.realtime.setAuth');
    const subIdx = src.indexOf('.subscribe()');
    assert.ok(authIdx !== -1, 'HubNotificationsFeed must call supabase.realtime.setAuth before subscribing');
    assert.ok(subIdx > authIdx, 'supabase.realtime.setAuth must happen before _ch.subscribe()');
    assert.match(src, /const nowRead = payload\.new\.read === true \|\| payload\.new\.is_read === true/, 'UPDATE handler must reflect read flips in real time');
});

test('UniversalHeader updates liveNotificationCount (rendered badge) when notifCleared arrives', () => {
    const src = read('src/components/ui/UniversalHeader.js');
    assert.match(src, /setNotificationCount:\s*setLiveNotificationCount/, 'UniversalHeader must consume setNotificationCount from useUnreadCount');
    assert.match(src, /if\s*\(notifCleared\s*&&\s*typeof notifCleared\.count === 'number'\)[\s\S]*?setLiveNotificationCount\(notifCleared\.count\)/, 'notifCleared effect must update liveNotificationCount');
});

test('unread-count API uses private no-store, no stale lambda cache, and checks neither read nor is_read is true', () => {
    const src = read('pages/api/notifications/unread-count.js');
    assert.match(src, /Cache-Control.*private, no-store/, 'unread-count must set Cache-Control: private, no-store');
    assert.doesNotMatch(src, /CACHE_TTL_MS/, 'unread-count must not cache counts in per-lambda memory');
    assert.match(src, /\.not\('read', 'is', true\)\s*\.not\('is_read', 'is', true\)/, 'unread-count must use .not(read, is, true).not(is_read, is, true)');
});
