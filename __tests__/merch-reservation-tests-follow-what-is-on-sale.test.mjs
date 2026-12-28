import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ALWAYS, WITH_SIZES_ON_SALE, missingTests } from '../scripts/ci/lib/merch-reservation-tests.mjs';

const named = (names) => names.map((test_name) => ({ test_name, ok: true }));

test('with a size on sale, all seven are owed', () => {
  assert.deepEqual(missingTests(named(ALWAYS), [{ id: 'tee' }]), WITH_SIZES_ON_SALE);
  assert.deepEqual(missingTests(named([...ALWAYS, ...WITH_SIZES_ON_SALE]), [{ id: 'tee' }]), []);
});
test('with no size on sale, only the two size tests may be absent', () => {
  assert.deepEqual(missingTests(named(ALWAYS), []), []);
  assert.deepEqual(missingTests(named(ALWAYS.slice(1)), []), [ALWAYS[0]]);
  assert.equal(missingTests(null, []).length, 5);
});
test('what is on sale could not be read: all seven are owed', () => {
  for (const answer of [undefined, null, { message: 'no' }])
    assert.deepEqual(missingTests(named(ALWAYS), answer), WITH_SIZES_ON_SALE);
});
test('the check asks what is on sale and still refuses a failed test', () => {
  const source = readFileSync('scripts/check-economy-invariants.mjs', 'utf8');
  assert.match(source, /merchandise_items\?select=id&is_active=eq\.true&has_variants=eq\.true/);
  assert.match(source, /tests\.filter\(\(t\) => t\.ok !== true\)/);
});
