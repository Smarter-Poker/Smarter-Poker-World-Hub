import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
    resolveNotificationMuteTarget,
    fetchMutedNotificationTypes,
    setNotificationTypeEnabled,
} from '../src/lib/notificationTypeMute.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('resolveNotificationMuteTarget maps real production notification types to PUSH_TYPES entries', () => {
    assert.deepEqual(resolveNotificationMuteTarget({ type: 'club_invite_joined' })?.key, 'club_announcement');
    assert.deepEqual(resolveNotificationMuteTarget({ type: 'promo_play_through' })?.key, 'bonus');
    assert.deepEqual(resolveNotificationMuteTarget({ type: 'tournament_cash' })?.key, 'tournament_starting');
    assert.deepEqual(resolveNotificationMuteTarget({ type: 'waitlist_seat_open' })?.key, 'seat_open');
    assert.deepEqual(resolveNotificationMuteTarget({ type: 'diamond_spin_settlement' })?.key, 'cashier');
    assert.deepEqual(resolveNotificationMuteTarget({ type: 'like' })?.key, 'like');
    assert.equal(resolveNotificationMuteTarget({ type: 'admin_test' }), null);
});

test('fetchMutedNotificationTypes returns only keys explicitly set to false', async () => {
    const muted = await fetchMutedNotificationTypes('tok', async () => ({
        ok: true,
        json: async () => ({ prefs: { like: false, bonus: true, venue_alert: false } }),
    }));
    assert.deepEqual([...muted].sort(), ['like', 'venue_alert']);
});

test('setNotificationTypeEnabled sends PATCH /api/notifications/push-types and refuses silent failure', async () => {
    const calls = [];
    await setNotificationTypeEnabled('bonus', false, 'tok-abc', async (url, init) => {
        calls.push({ url, method: init.method, body: JSON.parse(init.body), auth: init.headers.Authorization });
        return { ok: true, json: async () => ({ ok: true }) };
    });
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0], {
        url: '/api/notifications/push-types',
        method: 'PATCH',
        body: { key: 'bonus', enabled: false },
        auth: 'Bearer tok-abc',
    });

    await assert.rejects(
        () => setNotificationTypeEnabled('bonus', false, 'tok-abc', async () => ({
            ok: false,
            json: async () => ({ error: 'DB unavailable' }),
        })),
        /DB unavailable/
    );
});

test('HubNotificationsFeed wires 500ms long-press, context menu, options button, and Don\'t Receive sheet with Undo', () => {
    const src = read('src/components/notifications/HubNotificationsFeed.jsx');
    assert.match(src, /onTouchStart=\{\(e\) => startLongPress\(n, e\)\}/);
    assert.match(src, /onTouchMove=\{moveLongPress\}/);
    assert.match(src, /onContextMenu=\{\(e\) => \{/);
    assert.match(src, /data-testid="notif-action-sheet"/);
    assert.match(src, /Don't Receive \$\{muteTarget\.label\} Notifications/);
    assert.match(src, /Turn On \$\{muteTarget\.label\} Notifications/);
    assert.match(src, /data-testid="notif-mute-undo-bar"/);
});
