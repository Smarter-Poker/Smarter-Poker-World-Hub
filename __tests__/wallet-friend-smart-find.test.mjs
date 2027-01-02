import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findFriends, friendSearchLength } from '../src/lib/store/friendSmartFind.mjs';

const friends = [
  { id: 'a', display_name: 'The River King', username: 'kingofrivers', player_number: 1253 },
  { id: 'b', display_name: 'River', username: 'river1', player_number: 42 },
  { id: 'c', display_name: 'Riverboat', username: null, player_number: 1042 },
  { id: 'd', display_name: null, username: 'Jos\u00e9Luis', player_number: 9 },
];
const ids = (text, list = friends) => findFriends(list, text).map((f) => f.id);

test('nothing is suggested before two letters', () => {
  assert.deepEqual(ids('r'), []);
  assert.deepEqual(ids(' r '), []);
  assert.equal(friendSearchLength(' @r! '), 1);
});
test('the name itself is first, then starts-with, then a word inside', () => {
  assert.deepEqual(ids('river'), ['b', 'c', 'a']);
});
test('a player number finds its player, with or without the sign', () => {
  assert.deepEqual(ids('1253'), ['a']);
  assert.deepEqual(ids('#1042'), ['c']);
  assert.deepEqual(ids('1254'), [], 'a wrong digit is somebody else');
});
test('accents are ignored and one slip is forgiven only when nothing matches', () => {
  assert.deepEqual(ids('jose'), ['d']);
  assert.deepEqual(ids('rivreboat'), ['c']);
  assert.ok(!ids('rivreboat').includes('b'));
});
test('a missing list or empty names never throw', () => {
  assert.deepEqual(ids('river', null), []);
  assert.deepEqual(ids('river', [{ id: 'x' }]), []);
});

test('a gift is the whole number typed, never a reading of "1.5" or "1e3"', () => {
  const src = readFileSync(
    new URL('../src/components/store/DiamondWalletModal.jsx', import.meta.url),
    'utf8'
  );
  assert.ok(src.includes('parseWholeDiamonds(transferAmount)'));
  assert.ok(!src.includes('parseInt(transferAmount'));
});
