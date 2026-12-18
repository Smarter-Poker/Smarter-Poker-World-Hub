// The listing editor warns with the same screen the database enforces
// (LISTING_TEXT_NOT_ALLOWED). The PostgreSQL proof runs both screens over the
// same sentences: __tests__/home-game-trust-postgres.test.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { LISTING_TEXT_RULES, LISTING_TEXT_ALLOWANCES, listingTextProblem, listingFieldsProblem } from '../src/lib/home-games/listingText.mjs';

const root = resolve(import.meta.dirname, '..');
const migration = join(root, 'supabase/migrations/20261217183046_home_game_trust_safety.sql');

test('the SQL and JavaScript rule lists are identical, entry for entry', () => {
  const sql = readFileSync(migration, 'utf8');
  const block = sql.slice(sql.indexOf('-- listing-rules:begin'), sql.indexOf('-- listing-rules:end'));
  assert.ok(block.length > 100, 'the migration marks its rule block');
  const [rules, allowances] = block.split('hg_listing_text_allowances()').map(part => [...part.matchAll(/^\s+'(.*)',?$/gm)].map(m => m[1]));
  assert.deepEqual([...LISTING_TEXT_RULES], rules);
  assert.deepEqual([...LISTING_TEXT_ALLOWANCES], allowances);
  assert.ok(rules.length >= 15);
});

test('fees for hosting are refused in every common form', () => {
  for (const text of ['Rake', 'small rake', 'rake taken', 'Raked pots', 'house fee', 'House Cut', 'seat fee', 'seat charge',
    'time charge', 'table fee', 'hosting fee', 'host fee', 'juice', 'vig', 'vigorish', '5% of pot', '10 % of the pot',
    'percent of the pot', 'per hand fee', 'per-hand charge', 'cover charge', 'TABLE FEES']) {
    assert.match(listingTextProblem(text) || '', /^Remove "/, text);
  }
});

test('ordinary text and promises of no fee pass', () => {
  for (const text of ['drake', 'rakeback', 'bring snacks', 'fee-free', 'No Rake', 'rake-free game', 'zero seat fees',
    'never any house fee', 'without a rake', 'juicebox', 'vigilant hosts', 'Texas Hold em, 1/2 blinds', '', null, undefined]) {
    assert.equal(listingTextProblem(text), null, String(text));
  }
});

test('the reason names the wording to remove and the field it is in', () => {
  assert.equal(listingTextProblem('We charge a Seat Fee'), 'Remove "seat fee". Hosts Cannot Take A Rake, House Cut Or Any Fee For Hosting.');
  assert.deepEqual(listingFieldsProblem({ name: 'Friday', description: 'Small rake' }).field, 'description');
  assert.equal(listingFieldsProblem({ name: 'Friday', tagline: 'Friendly' }), null);
});
