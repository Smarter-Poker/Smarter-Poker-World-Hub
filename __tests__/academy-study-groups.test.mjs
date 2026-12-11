/**
 * Academy study groups: private groups joined only by link, members see only
 * their own group, and every write goes through a service-role function that
 * takes the user id the API read from the verified JWT.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const MIGRATIONS = join(ROOT, 'supabase/migrations');
const files = readdirSync(MIGRATIONS);
const relationsName = files.find((f) => /^\d{14}_academy_study_groups\.sql$/.test(f));
const functionsName = files.find((f) => /^\d{14}_academy_study_group_functions\.sql$/.test(f));
const relationsSql = readFileSync(join(MIGRATIONS, relationsName), 'utf8');
const functionsSql = readFileSync(join(MIGRATIONS, functionsName), 'utf8');
const sql = `${relationsSql}\n${functionsSql}`;

test('two migrations, each one transaction with a lock timeout and no foreign key onto a hot table', () => {
  assert.ok(relationsName < functionsName, 'the relations install before the functions');
  for (const file of [relationsSql, functionsSql]) {
    assert.equal((file.match(/^BEGIN;/gm) || []).length, 1);
    assert.equal((file.match(/^COMMIT;/gm) || []).length, 1);
    assert.match(file, /SET LOCAL lock_timeout/);
  }
  const refs = [...sql.matchAll(/REFERENCES\s+([\w.]+)/g)].map((m) => m[1]);
  assert.deepEqual(refs, ['public.academy_study_groups']);
});

test('the guarded DDL file names no live relation, and the functions file holds no guarded statement', () => {
  // The live-relation DDL guard scans the whole message text when it holds
  // CREATE INDEX, ALTER TABLE or CREATE POLICY (refused 2026-12-11 21:38 UTC).
  assert.doesNotMatch(relationsSql, /\b(profiles?|tables|hand_history|seats?|tournaments?)\b/i);
  assert.doesNotMatch(functionsSql, /^\s*(CREATE (UNIQUE )?INDEX|ALTER TABLE|CREATE POLICY|CREATE TABLE)/im);
});

test('both tables have RLS with member-only read policies and no client write grant', () => {
  for (const t of ['academy_study_groups', 'academy_study_group_members']) {
    assert.match(sql, new RegExp(`ALTER TABLE public\\.${t} ENABLE ROW LEVEL SECURITY`));
    assert.match(sql, new RegExp(`REVOKE ALL ON TABLE public\\.${t} FROM PUBLIC, anon, authenticated, service_role`));
    assert.match(sql, new RegExp(`GRANT SELECT ON TABLE public\\.${t} TO authenticated;`));
  }
  assert.match(sql, /CREATE POLICY academy_study_groups_member_read[\s\S]*?USING \(public\.fn_academy_is_study_group_member\(id\)\)/);
  assert.match(sql, /CREATE POLICY academy_study_group_members_member_read[\s\S]*?USING \(public\.fn_academy_is_study_group_member\(group_id\)\)/);
  assert.doesNotMatch(sql, /CREATE POLICY[^;]*FOR (INSERT|UPDATE|DELETE|ALL)/);
});

test('the write and board functions run only for service_role and enforce the caps', () => {
  for (const fn of ['create(uuid, text, integer)', 'join(uuid, text)', 'leave(uuid, uuid)', 'board(uuid)']) {
    assert.match(sql, new RegExp(`REVOKE ALL ON FUNCTION public\\.fn_academy_study_group_${fn.replace(/[()]/g, '\\$&')} FROM PUBLIC, anon, authenticated;`));
    assert.match(sql, new RegExp(`GRANT EXECUTE ON FUNCTION public\\.fn_academy_study_group_${fn.replace(/[()]/g, '\\$&')} TO service_role;`));
  }
  assert.match(sql, />= 8 THEN\s+RETURN jsonb_build_object\('ok', false, 'error', 'group_full'\)/);
  assert.match(sql, />= 3 THEN\s+RETURN jsonb_build_object\('ok', false, 'error', 'too_many_groups'\)/);
  assert.match(sql, /WHERE invite_code = v_code FOR UPDATE/);
});

test('the board exposes a display name and lesson counts, nothing else about a member', () => {
  const start = sql.indexOf('CREATE FUNCTION public.fn_academy_study_group_board(p_user uuid)');
  const board = sql.slice(start, sql.indexOf('$fn$;', start));
  assert.doesNotMatch(board, /full_name|email|phone|avatar|last_activity|joined_at'|'user_id'/);
  const keys = [...board.slice(board.indexOf("'members'")).matchAll(/^\s+'(\w+)',/gm)].map((m) => m[1]);
  assert.deepEqual(keys, ['is_you', 'is_owner', 'name', 'lessons_done', 'course1_done']);
  assert.match(board, /p\.display_name[\s\S]*p\.username[\s\S]*p\.alias[\s\S]*'Player #'/);
});

test('guessing an invite code is slowed down in the database, and no browser can touch the attempts', () => {
  const start = sql.indexOf('CREATE FUNCTION public.fn_academy_study_group_join(');
  const joinFn = sql.slice(start, sql.indexOf('$fn$;', start));
  const lock = joinFn.indexOf('pg_advisory_xact_lock');
  const limit = joinFn.indexOf("'slow_down'");
  const lookup = joinFn.indexOf('WHERE invite_code = v_code FOR UPDATE');
  assert.ok(lock > 0 && lock < limit && limit < lookup, 'lock, then the miss limit, then the lookup');
  assert.match(joinFn, /interval '1 hour'\) >= 10 THEN/);
  assert.match(joinFn, /INSERT INTO public\.academy_study_group_join_attempts \(user_id\) VALUES \(p_user\);\s+RETURN jsonb_build_object\('ok', false, 'error', 'not_found'\)/);
  assert.match(sql, /ALTER TABLE public\.academy_study_group_join_attempts ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /REVOKE ALL ON TABLE public\.academy_study_group_join_attempts FROM PUBLIC, anon, authenticated, service_role/);
  assert.doesNotMatch(sql, /GRANT[^;]*academy_study_group_join_attempts[^;]*TO[^;]*(anon|authenticated|PUBLIC)/);
  assert.doesNotMatch(sql, /CREATE POLICY[^;]*academy_study_group_join_attempts/);
});

test('every function is SECURITY DEFINER with a pinned search_path and closed to anon', () => {
  const fns = [...sql.matchAll(/^CREATE FUNCTION public\.(\w+)\([^)]*\)[\s\S]*?AS \$fn\$/gm)];
  assert.equal(fns.length, 5);
  for (const m of fns) {
    assert.match(m[0], /SECURITY DEFINER\s+SET search_path = public, pg_temp/, m[1]);
    assert.match(sql, new RegExp(`REVOKE ALL ON FUNCTION public\\.${m[1]}\\([^)]*\\) FROM PUBLIC, anon`), m[1]);
  }
  assert.doesNotMatch(sql, /CREATE OR REPLACE FUNCTION/);
});
