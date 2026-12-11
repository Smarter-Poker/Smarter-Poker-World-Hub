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
const migrationName = readdirSync(join(ROOT, 'supabase/migrations')).find((f) => /^\d{14}_academy_study_groups\.sql$/.test(f));
const sql = readFileSync(join(ROOT, 'supabase/migrations', migrationName), 'utf8');

test('the migration is one transaction with a lock timeout and no foreign key onto a hot table', () => {
  assert.equal((sql.match(/^BEGIN;/gm) || []).length, 1);
  assert.equal((sql.match(/^COMMIT;/gm) || []).length, 1);
  assert.match(sql, /SET LOCAL lock_timeout/);
  const refs = [...sql.matchAll(/REFERENCES\s+([\w.]+)/g)].map((m) => m[1]);
  assert.deepEqual(refs, ['public.academy_study_groups']);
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

test('the board exposes a display name and avatar, never the full name or email', () => {
  const board = sql.slice(sql.indexOf('fn_academy_study_group_board(p_user uuid)'));
  assert.doesNotMatch(board.slice(0, board.indexOf('$fn$;')), /full_name|email|phone/);
  assert.match(board, /'avatar_url', p\.avatar_url/);
});
