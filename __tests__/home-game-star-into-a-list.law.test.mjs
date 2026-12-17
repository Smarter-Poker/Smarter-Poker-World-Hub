// LAW (2026-12-17): never `SELECT * INTO a, b, c`.
//
// smarter_private.hg_match_notice read a four-column VALUES list
// (code, title, body, category) with `SELECT * INTO heading, detail, kind`.
// PL/pgSQL assigns by position and drops the extra column without a word, so
// every opt-in alert stored the code as its title, the title as its message
// and the message body as its preference category. A push still arrived, so
// it looked delivered; muting a category did nothing and reports were filed
// under sentences. Fixed by 20261217041000, which names the three columns.
// A star into a single record variable is fine and is not matched here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('../supabase/migrations/', import.meta.url);
const STAR_INTO_LIST = /SELECT\s+(?:\w+\.)?\*\s+INTO\s+(?:STRICT\s+)?\w+\s*,/i;
// The defect and everything before it is installed history and is not replayed.
const FIRST_GOVERNED = '20261217041000';

test('the pattern recognises the defect and leaves a record target alone', () => {
  assert.match('SELECT * INTO heading,detail,kind FROM (VALUES', STAR_INTO_LIST);
  assert.match('select m.* into a , b from t m', STAR_INTO_LIST);
  assert.doesNotMatch('SELECT * INTO rec FROM public.hg_alert_settings', STAR_INTO_LIST);
  assert.doesNotMatch('SELECT messages.title,messages.body INTO heading,detail FROM x', STAR_INTO_LIST);
  const broken = readFileSync(new URL('20261217031000_home_game_match_actions.sql', dir), 'utf8');
  assert.match(broken, STAR_INTO_LIST, 'the migration that carried the defect still shows it');
});

test('no migration from the fix onward assigns a star to a list of variables', () => {
  const offenders = readdirSync(dir)
    .filter((name) => /^\d{14}_.*\.sql$/.test(name) && name.slice(0, 14) >= FIRST_GOVERNED)
    // Comment lines are skipped: the fix quotes the old line in its rollback notes.
    .filter((name) => STAR_INTO_LIST.test(readFileSync(new URL(name, dir), 'utf8').replace(/^\s*--.*$/gm, '')));
  assert.deepEqual(offenders, [], 'name the columns: SELECT t.a, t.b INTO x, y');
});

test('the fix names its columns', () => {
  const fix = readFileSync(new URL('20261217041000_home_game_alert_categories.sql', dir), 'utf8');
  assert.match(fix, /SELECT messages\.title,\s*messages\.body,\s*messages\.category INTO heading,\s*detail,\s*kind/);
});
