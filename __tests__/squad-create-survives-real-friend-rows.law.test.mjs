/**
 * LAW: SQUAD BUILDER SURVIVES REAL /api/friends ROWS (2026-11-29).
 *
 * Alert 450503 (2026-11-28/29 Daily Digest: 77 app crashes, 62+28 on
 * /hub/commander/squads/create):
 *   pages/hub/commander/squads/create.js filtered friends with
 *   `f.name.toLowerCase()`, while GET /api/friends (action=list) selects
 *   `id, display_name, username, avatar_url, is_vip` with NO `name` field.
 *   Every signed-in player with at least one friend crashed on first render
 *   with `TypeError: Cannot read properties of undefined (reading 'toLowerCase')`.
 *
 * This law pins:
 *   1. normalizeFriend / normalizeFriends always produce guaranteed string
 *      `name` and `username` fields from real /api/friends rows (and tolerate
 *      missing display_name, missing username, null rows, and non-array inputs).
 *   2. filterFriends is null-safe on both raw API rows and normalized rows.
 *   3. pages/hub/commander/squads/create.js routes friend loading and search
 *      through normalizeFriends + filterFriends, validates Array.isArray for
 *      venues, and never calls bare `f.name.toLowerCase()` or `f.username.toLowerCase()`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  normalizeFriend,
  normalizeFriends,
  filterFriends,
} from '../src/lib/commander/friendSearch.js';

const PAGE_SRC = fs.readFileSync(
  path.join(process.cwd(), 'pages/hub/commander/squads/create.js'),
  'utf8'
);

test('normalizeFriends handles real /api/friends rows with no name field', () => {
  const apiRows = [
    { id: 'u1', display_name: 'Danimal', username: 'danimal', avatar_url: null, is_vip: true },
    { id: 'u2', display_name: null, username: 'acehigh', avatar_url: null, is_vip: false },
    { id: 'u3', display_name: '', username: null, avatar_url: null, is_vip: false },
    null,
    undefined,
    { display_name: 'MissingId' },
  ];

  const normalized = normalizeFriends(apiRows);
  assert.equal(normalized.length, 3);
  assert.equal(normalized[0].name, 'Danimal');
  assert.equal(normalized[0].username, 'danimal');
  assert.equal(normalized[1].name, 'acehigh');
  assert.equal(normalized[1].username, 'acehigh');
  assert.equal(normalized[2].name, 'Player');
  assert.equal(normalized[2].username, '');
});

test('normalizeFriends and normalizeFriend tolerate non-arrays and malformed inputs', () => {
  assert.deepEqual(normalizeFriends(null), []);
  assert.deepEqual(normalizeFriends(undefined), []);
  assert.deepEqual(normalizeFriends({}), []);
  assert.equal(normalizeFriend(null), null);
  assert.equal(normalizeFriend('bad'), null);
});

test('filterFriends never throws on real /api/friends rows or missing fields', () => {
  const rawApiRows = [
    { id: 'u1', display_name: 'KingFish', username: 'kingfish' },
    { id: 'u2', display_name: null, username: 'river_rat' },
    { id: 'u3' },
  ];
  const normalized = normalizeFriends(rawApiRows);

  assert.equal(filterFriends(normalized, '').length, 3);
  assert.equal(filterFriends(normalized, 'king').length, 1);
  assert.equal(filterFriends(normalized, 'KING')[0].id, 'u1');
  assert.equal(filterFriends(normalized, 'river')[0].id, 'u2');
  assert.equal(filterFriends(normalized, 'player')[0].id, 'u3');

  // Even raw unnormalized API rows with no `name` field must never throw.
  assert.equal(filterFriends(rawApiRows, 'king').length, 1);
  assert.deepEqual(filterFriends(null, 'king'), []);
  assert.equal(filterFriends(normalized, null).length, 3);
});

test('pages/hub/commander/squads/create.js uses normalizeFriends and filterFriends without bare .toLowerCase() on f.name', () => {
  assert.match(PAGE_SRC, /import\s+\{\s*normalizeFriends\s*,\s*filterFriends\s*\}\s+from\s+['"][^'"]*friendSearch['"]/);
  assert.match(PAGE_SRC, /setFriends\(\s*normalizeFriends\(/);
  assert.match(PAGE_SRC, /filterFriends\(\s*friends\s*,\s*searchQuery\s*\)/);
  assert.match(PAGE_SRC, /Array\.isArray\(\s*data\.data\?\.venues\s*\)/);
  assert.doesNotMatch(PAGE_SRC, /\bf\.name\.toLowerCase\s*\(/);
  assert.doesNotMatch(PAGE_SRC, /\bf\.username\.toLowerCase\s*\(/);
});
