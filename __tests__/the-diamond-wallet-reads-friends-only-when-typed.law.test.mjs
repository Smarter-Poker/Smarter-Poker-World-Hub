/**
 * Owner, 2027-01-01: "diamond wallet should not 'load all friends' to start the
 * page off, it should just have the search bar and only load when something is
 * typed."
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const SRC = readFileSync(
  new URL('../src/components/store/DiamondWalletModal.jsx', import.meta.url),
  'utf8'
);

test('only the search bar asks for the friend list, and only once it has text', () => {
  const calls = SRC.match(/fetchFriends\(\)/g) || [];
  assert.equal(calls.length, 1);
  assert.match(
    SRC,
    /setFriendSearch\(e\.target\.value\);\s*if \(e\.target\.value\.trim\(\)\) fetchFriends\(\);/
  );
});

test('a failed read is never shown as having no matching friends', () => {
  assert.match(SRC, /useState\(null\); \/\/ null until read/);
  assert.match(SRC, /transferFriends === null \? \(/);
});
