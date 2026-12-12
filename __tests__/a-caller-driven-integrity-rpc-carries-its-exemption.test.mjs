// A CALLER-DRIVEN INTEGRITY RPC CARRIES ITS EXEMPTION (Production Alerts,
// drift incident 778d0d84, 2026-12-10).
//
// The World Hub shares the public schema with Club Arena, and Club Arena's
// daily public.fn_ca_orphaned_checks_watch opens a drift incident for every
// public function whose name looks like an integrity check
// ('conservation', '_check', '_audit', '_watch', 'integrity') that no cron
// job runs, no other function calls, fn_ca_conservation_sweep does not
// read, and public.ca_check_sweep_exemptions does not excuse with a reason.
//
// 20261209165352_reward_integrity_snapshot.sql created
// reward_integrity_snapshot_v1, an RPC the owner liability API calls with
// its own cohorts, and carried no reason. The watch opened 778d0d84 the next
// morning and the chip-integrity attestation went to "attention needed".
//
// This test mirrors the watch's predicate over every World Hub migration from
// that one forward: a migration that creates such a function must be matched
// by an exemption (with a reason) or a cron schedule in this repository's
// migrations. Earlier files are left to the live watch, which has already
// judged them.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import test from 'node:test';

const root = resolve(import.meta.dirname, '..');
const migrationsDir = join(root, 'supabase/migrations');
export const FIRST_GUARDED_VERSION = '20261209165352';

// Kept identical to public.fn_ca_orphaned_checks() as read live 2026-12-10.
const CHECK_NAME = /(conservation|_check$|_audit$|_watch$|integrity)/;
const OTHER_PRODUCT = /^(trivia_|pnm_)/;
const DOOR_ARGS = /(p_actor|p_op_id|p_case_id|p_request_id|p_value|p_session_id)/;

export function stripSqlComments(sql) {
  return sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');
}

export function orphanCandidates(sql) {
  const out = [];
  const re = /create\s+(?:or\s+replace\s+)?function\s+"?public"?\."?([a-z0-9_]+)"?\s*\(([^)]*)\)\s*returns\s+([a-z_.]+)/gi;
  for (const m of stripSqlComments(sql).matchAll(re)) {
    const [, name, args, returns] = m;
    const lname = name.toLowerCase();
    if (!CHECK_NAME.test(lname) || OTHER_PRODUCT.test(lname) || lname.includes('selftest')) continue;
    if (returns.toLowerCase() === 'trigger') continue;
    if (DOOR_ARGS.test(args.toLowerCase())) continue;
    out.push(lname);
  }
  return out;
}

export function excusedNames(sql) {
  const body = stripSqlComments(sql);
  const names = new Set();
  for (const m of body.matchAll(/insert\s+into\s+(?:public\.)?ca_check_sweep_exemptions[\s\S]*?;/gi)) {
    for (const v of m[0].matchAll(/\(\s*'([a-z0-9_]+)'\s*,\s*'((?:[^']|'')+)'/gi)) {
      if (v[2].trim().length >= 20) names.add(v[1].toLowerCase());
    }
  }
  for (const m of body.matchAll(/cron\.schedule\s*\([\s\S]*?\)\s*;/gi)) {
    for (const n of m[0].matchAll(/([a-z0-9_]+)\s*\(/gi)) names.add(n[1].toLowerCase());
  }
  return names;
}

function migrationFiles() {
  return readdirSync(migrationsDir).filter(f => /^\d{14}_.*\.sql$/.test(f)).sort();
}

test('the predicate matches the live watch on the case that opened 778d0d84', () => {
  const created = readFileSync(join(migrationsDir, '20261209165352_reward_integrity_snapshot.sql'), 'utf8');
  assert.deepEqual(orphanCandidates(created), ['reward_integrity_snapshot_v1']);
  assert.deepEqual(orphanCandidates('CREATE FUNCTION public.trivia_integrity_review_queue_v1(p_limit int) RETURNS jsonb'), []);
  assert.deepEqual(orphanCandidates('CREATE FUNCTION public.fn_x_integrity(p_actor uuid) RETURNS jsonb'), []);
  assert.deepEqual(orphanCandidates('CREATE FUNCTION public.fn_x_integrity() RETURNS trigger'), []);
  assert.deepEqual(orphanCandidates('CREATE FUNCTION smarter_private.fn_x_integrity() RETURNS jsonb'), []);
  assert.deepEqual(orphanCandidates('-- CREATE FUNCTION public.fn_x_audit() RETURNS jsonb'), []);
  assert.deepEqual(orphanCandidates('CREATE OR REPLACE FUNCTION public.fn_x_watch() RETURNS integer'), ['fn_x_watch']);
});

test('an exemption counts only with a reason', () => {
  assert.ok(excusedNames("INSERT INTO public.ca_check_sweep_exemptions (proname, reason) VALUES ('fn_x_watch', 'an operator reader that answers a question it is asked');").has('fn_x_watch'));
  assert.ok(!excusedNames("INSERT INTO public.ca_check_sweep_exemptions (proname, reason) VALUES ('fn_x_watch', 'x');").has('fn_x_watch'));
  assert.ok(excusedNames("SELECT cron.schedule('x', '0 * * * *', $$SELECT public.fn_x_watch()$$);").has('fn_x_watch'));
});

test('every guarded World Hub migration that creates a check-shaped public function says why nothing schedules it', () => {
  const files = migrationFiles();
  const excused = new Set();
  for (const f of files) for (const n of excusedNames(readFileSync(join(migrationsDir, f), 'utf8'))) excused.add(n);
  const missing = [];
  for (const f of files.filter(f => f.slice(0, 14) >= FIRST_GUARDED_VERSION)) {
    for (const name of orphanCandidates(readFileSync(join(migrationsDir, f), 'utf8'))) {
      if (!excused.has(name)) missing.push(`${f}: public.${name}`);
    }
  }
  assert.deepEqual(missing, [],
    'Club Arena\'s fn_ca_orphaned_checks_watch will open a drift incident for each of these. ' +
    'Schedule it, have fn_ca_conservation_sweep read it, or INSERT INTO public.ca_check_sweep_exemptions (proname, reason) ' +
    'in the same migration with the reason nothing schedules it.');
});
