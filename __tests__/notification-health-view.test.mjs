import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isNotificationHealth, rowsFor, totals, windowDays, rowTone, typeLabel, dayLabel } from '../src/lib/notificationHealth.mjs';

const fixture = {
    schemaVersion: 1, observedAt: '2026-12-11T14:28:12Z', timeZone: 'America/Chicago', firstDay: '2026-12-05', lastDay: '2026-12-11',
    rows: [
        { day: '2026-12-10', type: 'club_invite_joined', created: 15, queued: 15, sent: 3, digested: 11, skipped: 1, failed: 0, waiting: 0, tracked: 0, displayed: 0 },
        { day: '2026-12-11', type: 'club_invite_joined', created: 1, queued: 1, sent: 0, digested: 0, skipped: 0, failed: 1, waiting: 0, tracked: 0, displayed: 0 },
        { day: '2026-12-11', type: 'reliability_escalation', created: 0, queued: 3, sent: 3, digested: 0, skipped: 0, failed: 0, waiting: 0, tracked: 3, displayed: 2 },
    ],
    joinReceipts: { states: { queued: 13 }, unqueued: [] },
};

test('a well-formed answer is accepted and a malformed one is unavailable, never zero', () => {
    assert.equal(isNotificationHealth(fixture), true);
    assert.equal(isNotificationHealth({ ...fixture, schemaVersion: 2 }), false);
    assert.equal(isNotificationHealth({ ...fixture, rows: [{ ...fixture.rows[0], sent: 99 }] }), false, 'more outcomes than queued');
    assert.equal(isNotificationHealth({ ...fixture, rows: [{ ...fixture.rows[2], displayed: 4 }] }), false, 'displayed beyond tracked');
    assert.equal(isNotificationHealth({ ...fixture, joinReceipts: null }), false);
    assert.equal(isNotificationHealth(null), false);
});

test('a day, or all seven, folds by type; totals and tones read from the rows', () => {
    assert.deepEqual(windowDays(fixture), ['2026-12-11', '2026-12-10', '2026-12-09', '2026-12-08', '2026-12-07', '2026-12-06', '2026-12-05']);
    const all = rowsFor(fixture, 'all');
    assert.equal(all[0].type, 'club_invite_joined');
    assert.equal(all[0].created, 16);
    assert.equal(all[0].digested, 11);
    assert.equal(rowTone(all[0]), 'danger');
    const today = rowsFor(fixture, '2026-12-11');
    assert.equal(totals(today).displayed, 2);
    assert.equal(totals(today).tracked, 3);
    assert.equal(typeLabel('club_invite_joined'), 'Club Invite Joined');
    assert.equal(dayLabel('2026-12-11', '2026-12-11'), 'Today');
    assert.equal(dayLabel('all', '2026-12-11'), 'All 7 Days');
});

test('the route reads one admin-checked database statement and never writes', () => {
    const src = fs.readFileSync(new URL('../pages/api/admin/notification-health-data.js', import.meta.url), 'utf8');
    assert.match(src, /rpc\('fn_notification_health_by_type', \{ p_user_id: user\.id \}\)/);
    assert.match(src, /export default withAdminSecondFactor\(handler\)/);
    assert.match(src, /status\(403\)/);
    assert.doesNotMatch(src, /\.(insert|update|upsert|delete)\(/);
    const page = fs.readFileSync(new URL('../pages/admin/notification-health.js', import.meta.url), 'utf8');
    assert.doesNotMatch(page, /—/);
});
