// LAW: the Commander squad builder renders with the friend rows /api/friends
// actually returns.
//
// Production incident (2026-11-28 / 2026-11-29, DailyDigest.client_crash alert
// 450503): 66 rows in client_crash_log on /hub/commander/squads/create, every
// production build from 2026-11-28 17:32Z onward, all
//   TypeError: Cannot read properties of undefined (reading 'toLowerCase')
//
// Root cause: the page filtered friends with `f.name.toLowerCase()`, but
// /api/friends returns { id, display_name, username, avatar_url, is_vip }.
// There is no `name` column (legal names are owner-only), so the first render
// after the friends list loaded threw for any player with a friend.
//
// Fix: src/lib/commander/friendSearch.js normalizes every API row into a
// render-safe { id, name, username } and filters null-safely.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { normalizeFriends, filterFriends } from '../src/lib/commander/friendSearch.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'pages/hub/commander/squads/create.js'), 'utf8');
const API = fs.readFileSync(path.join(ROOT, 'pages/api/friends/index.js'), 'utf8');

// The exact row shape the default /api/friends list selects.
const apiRows = [
  { id: 'a', display_name: 'River Rat', username: 'riverrat', avatar_url: null, is_vip: false },
  { id: 'b', display_name: null, username: 'nitpicker', avatar_url: null, is_vip: true },
  { id: 'c', display_name: 'No Handle', username: null },
];

test('the default friends list selects display_name, not a name column', () => {
  assert.match(API, /resolveFriendIds\(allFriendIds, 'id, display_name, username, avatar_url, is_vip'\)/);
});

test('every API row normalizes to string name and username', () => {
  const friends = normalizeFriends(apiRows);
  assert.equal(friends.length, 3);
  for (const f of friends) {
    assert.equal(typeof f.name, 'string');
    assert.equal(typeof f.username, 'string');
  }
  assert.equal(friends[0].name, 'River Rat');
  assert.equal(friends[1].name, 'nitpicker');
  assert.equal(friends[2].username, '');
});

test('filtering API-shaped rows never throws and matches name or handle', () => {
  const friends = normalizeFriends(apiRows);
  assert.deepEqual(filterFriends(friends, '').map((f) => f.id), ['a', 'b', 'c']);
  assert.deepEqual(filterFriends(friends, 'RIVER').map((f) => f.id), ['a']);
  assert.deepEqual(filterFriends(friends, 'nit').map((f) => f.id), ['b']);
  // Raw, un-normalized rows and junk input must not throw either.
  assert.doesNotThrow(() => filterFriends(apiRows, 'x'));
  assert.deepEqual(filterFriends(null, 'x'), []);
  assert.deepEqual(normalizeFriends({ friends: [] }), []);
  assert.deepEqual(normalizeFriends([null, { username: 'no-id' }]), []);
});

test('the squad page goes through the normalizer and never dereferences a friend field', () => {
  assert.match(PAGE, /from '..\/..\/..\/..\/src\/lib\/commander\/friendSearch'/);
  assert.match(PAGE, /setFriends\(normalizeFriends\(data\.data\?\.friends\)\)/);
  assert.match(PAGE, /filterFriends\(friends, searchQuery\)/);
  assert.doesNotMatch(PAGE, /\bf\.(name|username)\.toLowerCase\(\)/);
});
