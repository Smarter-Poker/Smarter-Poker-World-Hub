// LAW: RE-INSERTING OR UPDATING A TRAINING CACHE ROW NEVER DRIFTS EVENT COUNTERS
// (2026-12-06, reliability incident 46645774-29cb-405b-8907-da5177f6c17c,
// scope /api/cron/training-cache-drift-audit).
//
// When a previously quarantined deterministic question_id is re-inserted into
// public.training_question_cache, its immutable receipts remain in
// public.training_question_events. Leaving counters at 0 on INSERT (or letting
// a content/policy UPDATE overwrite them, or skipping cache counter updates in
// snapshot-recovery answers) causes fn_training_cache_run_drift_audit to report
// counterDriftRows > 0 -> HTTP 503 -> CRITICAL OpenClawOperationalAlert.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const dir = new URL('../supabase/migrations/', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();

function newestDefining(pattern) {
  const matches = files.filter((f) => pattern.test(readFileSync(new URL(f, dir), 'utf8')));
  assert.ok(matches.length > 0, `no migration defines ${pattern}`);
  const file = matches.at(-1);
  return { file, sql: readFileSync(new URL(file, dir), 'utf8') };
}

test('newest fn_training_cache_stamp_row hydrates counters from training_question_events on INSERT and preserves OLD on UPDATE', () => {
  const { file, sql } = newestDefining(/CREATE OR REPLACE FUNCTION public\.fn_training_cache_stamp_row\(\)/);
  assert.ok(file >= '20261206170000', `newest fn_training_cache_stamp_row is ${file}`);
  assert.match(sql, /IF TG_OP = 'INSERT' THEN/);
  assert.match(sql, /FROM public\.training_question_events e\s+WHERE e\.question_id = NEW\.question_id/);
  assert.match(sql, /NEW\.served_count := v_served;/);
  assert.match(sql, /NEW\.answered_count := v_answered;/);
  assert.match(sql, /NEW\.correct_count := v_correct;/);
  assert.match(sql, /NEW\.completed_count := v_completed;/);
  assert.match(sql, /ELSIF TG_OP = 'UPDATE' THEN/);
  assert.match(sql, /NEW\.served_count := OLD\.served_count;/);
  assert.match(sql, /NEW\.answered_count := OLD\.answered_count;/);
  assert.match(sql, /NEW\.correct_count := OLD\.correct_count;/);
  assert.match(sql, /NEW\.completed_count := OLD\.completed_count;/);
});

test('newest fn_training_record_answer_cache_event_v1 synchronizes active cache counters on snapshot-recovery answers', () => {
  const { file, sql } = newestDefining(
    /CREATE OR REPLACE FUNCTION public\.fn_training_record_answer_cache_event_v1\(/
  );
  assert.ok(file >= '20261206170000', `newest fn_training_record_answer_cache_event_v1 is ${file}`);
  assert.match(sql, /ELSIF v_cache\.id IS NOT NULL THEN/);
  assert.match(sql, /UPDATE public\.training_question_cache c\s+SET answered_count = coalesce\(c\.answered_count, 0\) \+ 1/);
});
