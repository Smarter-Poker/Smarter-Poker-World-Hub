/**
 * AN OWNER ALERT SHOWS ITS OWN HEADLINE (2026-12-30).
 *
 * The hub printed 'Tables Have Stopped Dealing' over QUICKSHOP POKER 2027, an
 * event that had only not started. See withOwnerAlertHeadline.
 *
 * Run: node --test __tests__/an-owner-alert-shows-its-own-headline.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withOwnerAlertHeadline } from '../src/lib/notifications/operationalCopy.mjs';

const DETAIL =
    'QUICKSHOP POKER 2027 (POW poker) was due at Dec 30, 3:15 PM and has not started, 15 minutes late.';
const alert = {
    id: 1,
    title: 'Tables Have Stopped Dealing',
    message: `Tournament Did Not Start\n${DETAIL}`,
    data: { source: 'owner-real-alert', kind: 'dealing', alert: 'TournamentNeverStarted' },
};

test('the headline becomes the title and is not printed twice', () => {
    const shown = withOwnerAlertHeadline(alert);
    assert.equal(shown.title, 'Tournament Did Not Start');
    assert.equal(shown.message, DETAIL);
    assert.equal(alert.title, 'Tables Have Stopped Dealing', 'the stored row is not changed');
});

test('every other row is returned as it came', () => {
    const rows = [
        { ...alert, message: '1 MTT(s) past their start time and never started' },
        { ...alert, message: 'NLH 1/2 (Kings Club) has stopped for 3 minutes.\nPLO 1/2 has stopped.' },
        { ...alert, message: null },
        { ...alert, data: { ...alert.data, kind: 'money' } },
        { ...alert, data: { source: 'club' } },
        { ...alert, data: null },
        { id: 2, title: 'A Player', message: 'Hello\nthere', type: 'new_message' },
        undefined,
    ];
    for (const row of rows) assert.equal(withOwnerAlertHeadline(row), row);
});

test('both feeds and the live socket use it', () => {
    const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
    assert.match(read('pages/api/notifications/feed.js'), /combined\.map\(withOwnerAlertHeadline\)/);
    assert.match(read('pages/api/notifications/list.js'), /rows\.map\(withOwnerAlertHeadline\)/);
    assert.match(
        read('src/components/notifications/HubNotificationsFeed.jsx'),
        /const n = withOwnerAlertHeadline\(payload\.new\)/
    );
});
