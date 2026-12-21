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

import { burstRows, memberCount, priorityKeys, joinDay, shouldReadSwipe, joinHistoryScope } from '../src/lib/notificationFeedGroups.mjs';

const member = (id, clubId = 'club', playerId = id) => ({
  id, type: 'member_joined', created_at: '2026-11-01T06:04:00Z',
  joinNotice: { playerId, clubId, clubName: 'Kings Club', state: 'active', needsOnboarding: true },
});

test('join bursts count IDs once, retain each admission and never consume unrelated or pinned rows', () => {
  const rows = [member('a'), member('b'), member('q','other'), member('c'), member('d','club','c'),
    { ...member('e'), type:'system' }, member('f')];
  assert.equal(memberCount(rows), 5);
  const closed = burstRows(rows, [], ['f']);
  assert.deepEqual(closed.map(row=>row.id), [undefined,'q','e','f']);
  assert.equal(closed[0].count, 3);
  const opened = burstRows(rows, [closed[0].burst], ['f']);
  assert.deepEqual(opened.map(row=>row.id), [undefined,'a','b','c','d','q','e','f']);
  assert.deepEqual(burstRows(rows.slice(0,3), [], []), rows.slice(0,3));
  assert.equal(burstRows(Array.from({length:10000},(_,i)=>member(String(i))), [], [])[0].count, 10000);
});

test('attention uses active onboarding and unused ticket status, respects snoozes and stale histories', () => {
  const row = member('a');
  assert.equal(matchesJoinFilter(row,'attention'),true);
  assert.equal(matchesJoinFilter(row,'attention',{snooze:{a:1000}},999),false);
  assert.equal(matchesJoinFilter(row,'attention',{snooze:{a:1000}},1000),true);
  assert.equal(matchesJoinFilter(row,'snoozed',{snooze:{a:1000}},999),true);
  assert.equal(matchesJoinFilter(row,'pinned',{pins:['a']}),true);
  row.joinNotice.needsOnboarding = false;
  row.joinNotice.ticket = { unused:true };
  assert.equal(matchesJoinFilter(row,'unused'),true);
  row.joinNotice.stale = true;
  assert.equal(matchesJoinFilter(row,'attention'),false);
  assert.equal(matchesJoinFilter(row,'joins'),true);
  assert.equal(shouldReadSwipe({x:0,y:2,id:'a'},{clientX:90,clientY:2},'a'),true);
  assert.equal(shouldReadSwipe({x:0,y:2,id:'a'},{clientX:90,clientY:2},'b'),false);
});

test('priorities distinguish club and campaign IDs and referrals even with identical club names', () => {
  const first=member('a'), other=member('b','other');
  first.joinNotice.campaign=other.joinNotice.campaign='Launch';
  first.type='club_invite_joined'; first.data={join_delivery:true};
  const keys=priorityKeys(first);
  assert.equal(keys.length,3);
  for (const {key} of keys) {
    assert.equal(matchesJoinFilter(first,'priority',{priority:[key]}), true);
    assert.equal(matchesJoinFilter(other,'priority',{priority:[key]}), false);
  }
});

test('local calendar days honor spring/fall transitions and optional history bounds', () => {
  const tz=process.env.TZ;
  try {
    process.env.TZ='America/Chicago';
    for (const [stamp,hours] of [['2026-03-08T12:00Z',23],['2026-11-01T12:00Z',25]]) {
      const {start,end}=joinDay(Date.parse(stamp));
      assert.equal(end-start, hours*3600000);
      const scope=new URLSearchParams(joinHistoryScope({filter:'today',query:'A & B'},Date.parse(stamp)));
      assert.equal(scope.get('search'),'A & B');
      assert.equal(Date.parse(scope.get('since')),start);
      assert.equal(Date.parse(scope.get('until')),end);
    }
  } finally { if (tz) process.env.TZ=tz; else delete process.env.TZ; }
});
