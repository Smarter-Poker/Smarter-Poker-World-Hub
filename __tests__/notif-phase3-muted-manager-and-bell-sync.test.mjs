import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { listMutedNotificationTargets } from '../src/lib/notificationTypeMute.mjs';

const ROOT = process.cwd();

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
    const src = fs.readFileSync(
        path.join(ROOT, 'src/components/notifications/HubNotificationsFeed.jsx'),
        'utf8'
    );
    assert.match(src, /listMutedNotificationTargets/);
    assert.match(src, /data-testid="notif-muted-manager-trigger"/);
    assert.match(src, /data-testid="notif-muted-manager-sheet"/);
    assert.match(src, /data-testid="notif-row-muted-pill"/);
    assert.match(src, /Muted Notifications/);
    assert.match(src, /Turn On/);
});

test('Club Arena NotificationBell in World Hub syncs allRead: true and offers per-type mute', () => {
    const src = fs.readFileSync(
        path.join(ROOT, 'src/components/club-arena/NotificationBell.js'),
        'utf8'
    );
    assert.match(src, /action:\s*'mark_all_read'/);
    assert.match(src, /allRead:\s*true/);
    assert.match(src, /resolveNotificationMuteTarget/);
    assert.match(src, /setNotificationTypeEnabled/);
    assert.match(src, /Don't Receive \$\{muteTarget\.label\} Notifications/);
    assert.match(src, /Turn On \$\{muteTarget\.label\} Notifications/);
});

test('Social Media notification drawer supports long-press and options per-type mute with Undo', () => {
    const src = fs.readFileSync(
        path.join(ROOT, 'pages/hub/social-media/index.js'),
        'utf8'
    );
    assert.match(src, /resolveNotificationMuteTarget/);
    assert.match(src, /setNotificationTypeEnabled/);
    assert.match(src, /onTouchStart/);
    assert.match(src, /onContextMenu/);
    assert.match(src, /Don't Receive \$\{muteTarget\.label\} Notifications/);
    assert.match(src, /Turn On \$\{muteTarget\.label\} Notifications/);
});
