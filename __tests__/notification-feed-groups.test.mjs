import test from 'node:test';
import assert from 'node:assert/strict';
import { groupNotificationsByDate, notificationDateLabel } from '../src/lib/notificationFeedGroups.mjs';

const now = new Date(2026, 9, 5, 12);

test('notification date labels give the feed stable, human-sized sections', () => {
  assert.equal(notificationDateLabel('2026-10-05T01:00:00', now), 'Today');
  assert.equal(notificationDateLabel('2026-10-04T23:00:00', now), 'Yesterday');
  assert.equal(notificationDateLabel('2026-10-01T23:00:00', now), 'Earlier This Week');
  assert.equal(notificationDateLabel('2026-09-28T23:00:00', now), 'Earlier');
  assert.equal(notificationDateLabel('not-a-date', now), 'Earlier');
});

test('grouping preserves every row and its source order', () => {
  const rows = [
    { id: 'newest', created_at: '2026-10-05T11:00:00Z', read: false },
    { id: 'also-new', created_at: '2026-10-05T09:00:00Z', read: true },
    { id: 'yesterday', created_at: '2026-10-04T09:00:00Z', read: false },
    { id: 'older', created_at: '2026-09-20T09:00:00Z', read: false },
  ];
  const groups = groupNotificationsByDate(rows, now);
  assert.deepEqual(groups.map(group => [group.label, group.notifications.map(row => row.id)]), [
    ['Today', ['newest', 'also-new']],
    ['Yesterday', ['yesterday']],
    ['Earlier', ['older']],
  ]);
  assert.equal(groups.flatMap(group => group.notifications).filter(row => !row.read).length, 3);
});

import { groupNotificationsByClub, isClubAdmission, matchesJoinFilter, shouldDismissSwipe } from '../src/lib/notificationFeedGroups.mjs';
import { isVisibleNotification } from '../src/lib/notificationVisibility.mjs';

test('action filters resolve independently and never erase a confirmed join', () => {
  const row = { type: 'club_invite_joined', data: { join_delivery: true, join_favorite: true },
    joinNotice: { state: 'active', canWelcome: true, ticket: { status: 'Review Needed' } } };
  for (const filter of ['joins', 'favorite', 'welcome', 'ticket', 'attention']) assert.equal(matchesJoinFilter(row, filter), true);
  row.joinNotice.welcomed = true;
  assert.equal(matchesJoinFilter(row, 'welcome'), false);
  assert.equal(matchesJoinFilter(row, 'attention'), true);
  row.joinNotice.ticket.status = 'Issued';
  assert.equal(matchesJoinFilter(row, 'attention'), false);
  assert.equal(matchesJoinFilter(row, 'joins'), true);
  row.joinNotice.ticket.status = 'Pending';
  row.data.join_closed = true;
  assert.equal(matchesJoinFilter(row, 'attention'), false);
  assert.equal(isClubAdmission({ type: 'club_invite_joined', data: { membership_status: 'pending' } }), false);
  assert.equal(isClubAdmission({ type: 'member_joined' }), true);
});

test('dismissed history never overrides hidden fixture, private, turned-off or other notification boundaries', () => {
  const row = { type: 'member_joined', data: { join_dismissed: true } };
  assert.equal(isVisibleNotification(row, 'owner'), false);
  assert.equal(isVisibleNotification(row, 'owner', true), true);
  for (const flag of ['join_fixture', 'in_app_disabled', 'turned_off']) {
    assert.equal(isVisibleNotification({ ...row, data: { ...row.data, [flag]: true } }, 'owner', true), false);
  }
  assert.equal(isVisibleNotification({ ...row, type: 'like' }, 'owner', true), false);
  assert.equal(isVisibleNotification({ type: 'member_joined' }, 'owner', true), false);
});

test('club grouping never merges clubs sharing a name and swipe requires a deliberate horizontal gesture', () => {
  const rows = ['a', 'b', 'a'].map((clubId, i) => ({ id: i, joinNotice: { clubName: 'Same Name', clubId } }));
  assert.deepEqual(groupNotificationsByClub(rows).map(group => group.notifications.map(n => n.id)), [[0, 2], [1]]);
  const start = { id: 1, x: 250, y: 30 };
  assert.equal(shouldDismissSwipe(start, { clientX: 110, clientY: 24 }, 1), true);
  for (const [clientX, clientY, id] of [[110, 110, 1], [205, 31, 1], [360, 31, 1], [100, 20, 2]]) {
    assert.equal(shouldDismissSwipe(start, { clientX, clientY }, id), false);
  }
});
