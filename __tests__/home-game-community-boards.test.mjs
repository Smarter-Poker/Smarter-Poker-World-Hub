import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { leaderboard, seasonCalendar, recapCardLines, recapFileName } from '../src/lib/home-games/communityBoards.mjs';

test('the leaderboard shows only scored (opted-in) players, ranked with ties', () => {
  const rows = leaderboard([
    { person: 'Ann', score: 12 }, { person: 'Ben', score: null, introduction: 'hi' }, { person: 'Cal', score: 12 },
    { person: 'Dee', score: 4 }, { person: 'Eve' },
  ], { qualify: 10 });
  assert.deepEqual(rows, [
    { name: 'Ann', score: 12, rank: 1, qualified: true }, { name: 'Cal', score: 12, rank: 1, qualified: true },
    { name: 'Dee', score: 4, rank: 3, qualified: false },
  ]);
  assert.deepEqual(leaderboard(null), []);
});

test('the season calendar lists in-season games by month', () => {
  const season = { first_day: '2026-12-01', last_day: '2027-01-31' };
  const months = seasonCalendar([
    { id: 'b', scheduled_date: '2027-01-05', start_time: '19:00:00', title: 'B', timezone: 'America/Chicago' },
    { id: 'a', scheduled_date: '2026-12-20', start_time: '18:00:00' },
    { id: 'x', scheduled_date: '2027-02-01' }, { id: 'c', scheduled_date: '2026-12-21', status: 'cancelled' },
  ], season);
  assert.deepEqual(months.map((m) => m.label), ['December 2026', 'January 2027']);
  assert.deepEqual(months[0].games[0], { id: 'a', title: 'Poker Night', date: '2026-12-20', time: '18:00', zone: '' });
  assert.deepEqual(seasonCalendar([{ id: 'a', scheduled_date: '2026-12-20' }], null), []);
});

test('the recap card draws only the server card fields', () => {
  const card = { group: 'Friday Night', title: 'Holiday Game', date: '2026-12-12', players: 9, tables: 1, hours: 3.5, champion: 'Ann',
    address: '1 Main St', people: ['Ben'] };
  const lines = recapCardLines(card);
  assert.deepEqual(lines, ['Friday Night', 'Holiday Game · 2026-12-12', '9 Players · 1 Table · 3.5 Hours', 'Champion · Ann', 'Smarter.Poker Home Games']);
  assert.ok(!lines.join(' ').includes('Main St') && !lines.join(' ').includes('Ben'));
  assert.deepEqual(recapCardLines({ group: 'G', date: '2026-12-12', players: 1, tables: 0, hours: null, champion: null }),
    ['G', '2026-12-12', '1 Player · 0 Tables', 'Smarter.Poker Home Games']);
  assert.equal(recapCardLines(null), null, 'no card until the recap is published');
  assert.equal(recapFileName(card), 'friday-night-recap-2026-12-12.png');
});

test('the community page has Leaderboards, Season Calendar and recap cards', () => {
  const src = readFileSync(new URL('../src/components/home-games/HomeCommunity.jsx', import.meta.url), 'utf8');
  assert.match(src, /leaders:'Leaderboards'/);
  assert.match(src, /season:'Season Calendar'/);
  assert.match(src, /\{tab==='leaders' && <Leaderboard groupId=\{groupId\}\/>\}/);
  assert.match(src, /<RecapCards groupId=\{groupId\}\/>/);
  const boards = readFileSync(new URL('../src/components/home-games/CommunityBoards.jsx', import.meta.url), 'utf8');
  assert.match(boards, /const lines=recapCardLines\(d\.card\)/);
  assert.match(boards, /canvas\.toBlob/);
  assert.doesNotMatch(boards, /\.address\b|location_name/);
});
