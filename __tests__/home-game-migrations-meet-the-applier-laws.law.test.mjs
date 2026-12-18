// Law (2026-12-17): a Home Games migration is written to the rules of the
// repository that installs it.
//
// Why it broke: the fourteen round two migrations were written and proven here,
// then recorded in Club Arena, whose applier is the only route to production.
// Club Arena refused them on its first required checks for rules this
// repository had never run: rollback notes after COMMIT, no live proof, no lock
// timeout, an index built inside the transaction on an existing relation,
// replaced functions whose grants were named in a grouped statement or not at
// all, and pinned functions with no declared post-image. Each refusal costs a
// three-hour merge window. This test applies the same rules here, so a Home
// Games migration is installable before it leaves this repository.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dirs = [join(root, 'supabase/migrations'), join(root, '__tests__/fixtures')];
const FROM = '20261217183046';
const files = dirs.flatMap(d => readdirSync(d).filter(f => /^\d{14}_home_game.*\.sql$/.test(f) && f >= FROM).map(f => ({ f, sql: readFileSync(join(d, f), 'utf8') })));
const code = sql => sql.replace(/--[^\n]*/g, '');
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function problems(sql) {
  const out = [];
  const body = code(sql);
  if (!/\nCOMMIT;\s*$/.test(sql)) out.push('nothing may follow COMMIT;');
  if ((body.match(/^BEGIN;/gm) || []).length !== 1) out.push('exactly one BEGIN;');
  if (!/^-- @live-proof: .+/m.test(sql)) out.push('declare a -- @live-proof: line');
  if (!/\bSET\s+LOCAL\s+lock_timeout\b/i.test(body)) out.push('SET LOCAL lock_timeout');
  if (/[\u2013\u2014]/.test(sql)) out.push('no long dashes');
  const begin = body.search(/^BEGIN;/m);
  const created = new Set([...body.matchAll(/\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?([a-z0-9_]+)/gi)].map(m => m[1]));
  for (const m of body.slice(begin).matchAll(/\bCREATE\s+(?:UNIQUE\s+)?INDEX\s+(?!CONCURRENTLY)(?:IF\s+NOT\s+EXISTS\s+)?([a-z0-9_]+)\s+ON\s+(?:public\.)?([a-z0-9_]+)/gi))
    if (!created.has(m[2])) out.push(`index ${m[1]} on existing ${m[2]} must be built CONCURRENTLY before BEGIN;`);
  for (const m of body.matchAll(/\bCREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(public|smarter_private)\.([a-z0-9_]+)\s*\(/gi)) {
    // A private function gets a statement of its own; a public one may share a
    // statement, but must be named in one (Club Arena reads both forms so).
    const own = new RegExp(`\\bREVOKE\\s+(?:ALL|EXECUTE)\\s+ON\\s+FUNCTION\\s+${m[1]}\\.${esc(m[2])}\\s*\\([^)]*\\)\\s+FROM\\s+[^;]*\\bPUBLIC\\b`, 'i');
    const named = new RegExp(`\\bREVOKE\\s+(?:ALL|EXECUTE)\\s+ON\\s+FUNCTION\\b[^;]*\\b${m[1]}\\.${esc(m[2])}\\s*\\([^;]*\\bFROM\\s+[^;]*\\bPUBLIC\\b`, 'i');
    if (!(m[1] === 'smarter_private' ? own : named).test(body)) out.push(`${m[1]}.${m[2]}: name it in a REVOKE ... FROM PUBLIC${m[1] === 'smarter_private' ? ' statement of its own' : ''}`);
  }
  for (const m of body.matchAll(/md5\(pg_get_functiondef\('([^']+)'::regprocedure\)\)\s+IS\s+DISTINCT\s+FROM/gi)) {
    const name = m[1].split('(')[0];
    if (!new RegExp(`^-- @live-proof: md5\\(pg_get_functiondef\\('${esc(name)}\\(`, 'm').test(sql)) out.push(`${name}: declare its post-image md5 as a live proof`);
  }
  return out;
}

test('the checker refuses each shape Club Arena refused on 2026-12-17', () => {
  const good = "-- @live-proof: true\nBEGIN;\nSET LOCAL lock_timeout='3s';\nCOMMIT;\n";
  assert.deepEqual(problems(good), []);
  assert.ok(problems(good + '-- Rollback: drop it\n').includes('nothing may follow COMMIT;'));
  assert.ok(problems(good.replace('-- @live-proof: true\n', '')).includes('declare a -- @live-proof: line'));
  assert.ok(problems(good.replace("SET LOCAL lock_timeout='3s';\n", '')).includes('SET LOCAL lock_timeout'));
  assert.ok(problems(good.replace('COMMIT;', 'CREATE INDEX a ON public.hg_alert_log(x);\nCOMMIT;')).some(p => p.startsWith('index a')));
  assert.deepEqual(problems(good.replace('COMMIT;', 'CREATE TABLE public.t(x int);\nCREATE INDEX a ON public.t(x);\nCOMMIT;')), []);
  const fn = 'CREATE OR REPLACE FUNCTION smarter_private.f() RETURNS int LANGUAGE sql AS $$ SELECT 1 $$;\n';
  assert.ok(problems(good.replace('COMMIT;', fn + 'COMMIT;')).some(p => p.startsWith('smarter_private.f')));
  assert.ok(problems(good.replace('COMMIT;', fn + 'REVOKE ALL ON FUNCTION smarter_private.g(), smarter_private.f() FROM PUBLIC;\nCOMMIT;')).some(p => p.startsWith('smarter_private.f')));
  assert.deepEqual(problems(good.replace('COMMIT;', fn + 'REVOKE ALL ON FUNCTION smarter_private.f() FROM PUBLIC, anon;\nCOMMIT;')), []);
  const pin = "DO $$ BEGIN IF md5(pg_get_functiondef('public.f()'::regprocedure)) IS DISTINCT FROM 'x' THEN RAISE EXCEPTION 'drift'; END IF; END $$;\n";
  assert.ok(problems(good.replace('COMMIT;', pin + 'COMMIT;')).some(p => p.includes('post-image')));
});

test('every Home Games migration from round two on meets the applier laws', () => {
  assert.ok(files.length >= 16, `expected the round two migrations, found ${files.length}`);
  assert.deepEqual(files.flatMap(({ f, sql }) => problems(sql).map(p => `${f}: ${p}`)), []);
});
