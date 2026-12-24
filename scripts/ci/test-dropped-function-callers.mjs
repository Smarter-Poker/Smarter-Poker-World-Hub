import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { DEFAULT_REPO_ROOT } from './check-migration-column-safety.mjs';
import { uncheckedDrops } from './check-dropped-function-callers.mjs';

const ask = (name) => `DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_proc WHERE prosrc ~* '\\m${name}\\s*\\(') THEN RAISE EXCEPTION 'still called'; END IF; END $$;`;

test('the migration that broke Commander checkouts is refused, by name', () => {
  const sql = fs.readFileSync(path.join(DEFAULT_REPO_ROOT, 'supabase/migrations/20260513_drop_zombie_functions.sql'), 'utf8');
  assert.ok(uncheckedDrops(sql).includes('calculate_session_comps'));
});

test('a drop passes only when the catalog is asked about that function', () => {
  const drop = 'DROP FUNCTION IF EXISTS public.calculate_session_comps(uuid);';
  assert.deepEqual(uncheckedDrops(drop), ['calculate_session_comps']);
  assert.deepEqual(uncheckedDrops(`${drop} ${ask('another_function')}`), ['calculate_session_comps']);
  assert.deepEqual(uncheckedDrops(`${drop} ${ask('calculate_session_comps')}`), []);
  assert.deepEqual(uncheckedDrops(`-- ${drop}`), []);
});

test('two in one statement are two questions; a recreated function is a replacement', () => {
  assert.deepEqual(uncheckedDrops('DROP FUNCTION public.a_one(uuid, text), b_two(integer);'), ['a_one', 'b_two']);
  assert.deepEqual(uncheckedDrops('DROP FUNCTION public.f_x(integer); CREATE FUNCTION public.f_x(p bigint) RETURNS bigint LANGUAGE sql AS $$ SELECT p $$;'), []);
});
