// LAW: THE TRAINING CACHE DRIFT AUDIT STAYS INSIDE ITS TIME BUDGET, AND NOBODY
// REPLACES IT FROM A STALE COPY (2026-12-06, reliability incident
// 46645774-29cb-405b-8907-da5177f6c17c, scope /api/cron/training-cache-drift-audit).
//
// The cron calls public.fn_training_cache_run_drift_audit(date) as service_role
// through PostgREST, which cancels a statement after 8 seconds. Three times the
// audit outgrew that budget:
//   2026-11-30  the quarantine step moved 2,320 rows in one statement;
//   2026-12-02  a 41,940-row seed met an inspection with no row cap;
//   2026-12-06  migration 20261206190500 replaced the whole function from a
//               copy older than the installed one and silently dropped the
//               2026-12-02 cap (48,809 rows, 25.8 s on its first run).
// The third is the one this law is for: the cap was correct in production and
// a full-body replace written from an old file removed it. So a migration that
// replaces a training cache function must first prove the installed body is
// the one it was written from, and the newest audit body must keep its caps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const dir = new URL('../supabase/migrations/', import.meta.url);
const files = readdirSync(dir).filter((f) => /^\d{14}_.*\.sql$/.test(f)).sort();
const read = (f) => readFileSync(new URL(f, dir), 'utf8');

const LAW_STARTS_AT = '20261206203317';
const AUDIT_DEFINITION =
  /CREATE OR REPLACE FUNCTION public\.fn_training_cache_run_drift_audit\(/;
const TRAINING_CACHE_FUNCTION = /fn_training_cache_[a-z0-9_]+/g;

function auditBody(sql) {
  const start = sql.search(AUDIT_DEFINITION);
  assert.ok(start >= 0, 'the migration defines the audit');
  const end = sql.indexOf('\n$$;', start);
  assert.ok(end > start, 'the audit body is closed with $$;');
  return sql.slice(start, end);
}

test('the newest audit definition caps every row-selecting step', () => {
  const defining = files.filter((f) => AUDIT_DEFINITION.test(read(f)));
  const newest = defining.at(-1);
  assert.ok(newest >= `${LAW_STARTS_AT}_`, `newest audit definition is ${newest}`);
  const body = auditBody(read(newest));

  const cap = (name) => {
    const match = new RegExp(`${name} constant integer := (\\d+);`).exec(body);
    assert.ok(match, `the audit declares ${name}`);
    return Number(match[1]);
  };
  // ~0.74 ms per inspected row measured on production (2026-12-06). 4,000
  // rows is about 3 s: the ceiling that still leaves the counter sweep and
  // the quarantine batches room inside 8 s.
  assert.ok(cap('v_inspection_cap') <= 4000, 'inspection must fit the 8 s budget');
  assert.ok(cap('v_dirty_cap') <= cap('v_inspection_cap'));
  assert.ok(cap('v_recent_counter_cap') <= 4000, 'the counter sweep must fit the 8 s budget');

  assert.match(body, /dirty_candidates AS MATERIALIZED[\s\S]*?LIMIT v_dirty_cap/);
  assert.match(body, /rotation_candidates AS MATERIALIZED[\s\S]*?LIMIT greatest\(\s*v_inspection_cap/);
  assert.match(body, /recent_due AS MATERIALIZED[\s\S]*?LIMIT v_recent_counter_cap/);
  // The inspection reads only the capped candidates.
  assert.match(body, /FROM candidate_ids ci\s+JOIN public\.training_question_cache c ON c\.id = ci\.id/);
  // The counter sweep reads only the inspected rows and the capped recent rows.
  assert.match(body, /c\.question_id = ANY\(v_audited_qids\)/);
});

test('the newest audit definition has no whole-table row selector', () => {
  const newest = files.filter((f) => AUDIT_DEFINITION.test(read(f))).at(-1);
  const body = auditBody(read(newest));
  // The clause that timed out on 2026-12-02 and came back on 2026-12-06:
  // selecting every solver and chart row regardless of the rotation.
  assert.doesNotMatch(body, /OR c\.source_classification IN/);
  // Every inspected clean row is stamped, so the rotation always moves on.
  const audited = /audited AS \(([\s\S]*?)RETURNING c\.id/.exec(body);
  assert.ok(audited, 'the audit stamps the rows it inspected');
  assert.match(audited[1], /SET contract_audited_at = clock_timestamp\(\)/);
  assert.doesNotMatch(audited[1], /i\.is_dirty/, 'clean rows must be stamped too or the rotation stalls');
  // The rotation orders by audit age, not by a fixed slice of a shard.
  assert.match(body, /ORDER BY c\.contract_audited_at, c\.id/);
});

test('the newest audit definition still reconciles the last 26 hours', () => {
  const newest = files.filter((f) => AUDIT_DEFINITION.test(read(f))).at(-1);
  const body = auditBody(read(newest));
  assert.match(body, /interval '26 hours'/);
  assert.match(body, /recent_events AS MATERIALIZED/);
  assert.match(body, /e\.occurred_at >= v_recent_cutoff/);
});

test('a migration that replaces a training cache function pins the installed body first', () => {
  const governed = files.filter((f) => f >= `${LAW_STARTS_AT}_`);
  assert.ok(governed.length >= 1, 'the migration that starts this law is present');
  for (const file of governed) {
    const sql = read(file);
    const replaced = new Set();
    for (const match of sql.matchAll(
      /CREATE OR REPLACE FUNCTION public\.(fn_training_cache_[a-z0-9_]+)\(/g,
    )) {
      replaced.add(match[1]);
    }
    // A counted text edit (pg_get_functiondef -> replace -> EXECUTE) replaces
    // a function without the words CREATE OR REPLACE appearing next to its name.
    if (/EXECUTE\s+v_def/.test(sql)) {
      for (const name of sql.match(TRAINING_CACHE_FUNCTION) || []) {
        if (new RegExp(`'public\\.${name}\\(`).test(sql)) replaced.add(name);
      }
    }
    for (const name of replaced) {
      const pinned = new RegExp(
        `md5\\(\\s*pg_get_functiondef\\(\\s*'public\\.${name}\\([^']*\\)'::regprocedure\\s*\\)\\s*\\)`,
      );
      assert.match(
        sql,
        pinned,
        `${file} replaces ${name} without first comparing md5(pg_get_functiondef(...)) of the installed body: read the installed function, not an old migration file`,
      );
      assert.match(
        sql,
        /IS DISTINCT FROM '[0-9a-f]{32}'/,
        `${file} must compare the installed body of ${name} with a recorded md5`,
      );
    }
  }
});

test('the migration that starts this law proves the budget before it commits', () => {
  const file = files.find((f) => f.startsWith(`${LAW_STARTS_AT}_`));
  assert.ok(file, 'migration 20261206203317 is present');
  const sql = read(file);
  assert.match(sql, /IS DISTINCT FROM '60eaaf01e48a4b9c7757a62268f8f252'/);
  assert.match(sql, /SET LOCAL statement_timeout = '8s';\s+v_r := public\.fn_training_cache_run_drift_audit\(/);
  assert.match(sql, /RAISE EXCEPTION 'probe-unwind';/);
});
