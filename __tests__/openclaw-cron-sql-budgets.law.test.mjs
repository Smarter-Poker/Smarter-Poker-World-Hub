// LAW: OPENCLAW CRON RPCs STAY INSIDE EXPLICIT STATEMENT TIMEOUTS AND AVOID
// N+1 / NESTED-LOOP FULL SCANS (2026-12-16, OpenClawFleetLongSilence event
// 456741 & OpenClawJobStale siblings).
//
// Between Dec 13 and Dec 16, 2026, three service_role cron RPCs repeatedly hit
// PostgREST's implicit 8 s statement_timeout because they lacked explicit
// function-level timeouts and used unindexed / row-by-row / nested-loop plans:
//   1. fn_training_cache_run_drift_audit(date) — 7 consecutive timeouts ->
//      4,765+ min OpenClawFleetLongSilence.
//   2. trivia_tournament_scheduler_tick / start / settle — 10 timeouts on
//      256-entrant start (512-statement loop) and settle (768 subqueries).
//   3. fn_claim_video_reel_candidate_sources(text, integer) — 80,656-buffer
//      nested-loop anti-join over 27k enrichment records every 10 min.
//
// This law pins the newest SQL definitions and indexes so none of those
// regressions can silently return.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const dir = new URL('../supabase/migrations/', import.meta.url);
const files = readdirSync(dir).filter((f) => /^\d{14}_.*\.sql$/.test(f)).sort();
const read = (f) => readFileSync(new URL(f, dir), 'utf8');

function newestDefining(pattern) {
  const matches = files.filter((f) => pattern.test(read(f)));
  assert.ok(matches.length > 0, `no migration matched ${pattern}`);
  return { file: matches.at(-1), sql: read(matches.at(-1)) };
}

test('training-cache drift audit declares explicit 25s timeout, active summary filter, and covering indexes', () => {
  const idx = files.find((f) => /training_question_cache_dirty_pending_idx/.test(read(f)));
  assert.ok(idx, 'migration creating training_question_cache_dirty_pending_idx must exist');
  const idxSql = read(idx);
  assert.match(idxSql, /CREATE INDEX CONCURRENTLY IF NOT EXISTS training_question_cache_dirty_pending_idx/);
  assert.match(idxSql, /CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_solved_spots_gold_hash_checksum_cover/);
  assert.match(idxSql, /CREATE INDEX CONCURRENTLY IF NOT EXISTS training_question_events_question_counters_cover_idx/);
  assert.doesNotMatch(idxSql, /\bBEGIN\s*;/i, 'CONCURRENTLY index migration must stay non-transactional');

  const { file, sql } = newestDefining(/CREATE OR REPLACE FUNCTION public\.fn_training_cache_run_drift_audit\(/);
  assert.ok(file >= '20261216164100_', `newest drift audit is ${file}`);
  assert.match(sql, /SET statement_timeout\s*(=|TO)\s*'25s'/);
  assert.match(sql, /FROM public\.training_question_cache\s+WHERE quality_status IN \('active', 'active_fallback'\)/);
});

test('trivia nightly scheduler tick sets 18s timeout and start/settle use set-based CTEs', () => {
  const { file: tickFile, sql: tickSql } = newestDefining(
    /ALTER FUNCTION public\.trivia_tournament_scheduler_tick\(uuid,\s*bigint,\s*boolean,\s*integer\)\s+SET statement_timeout/
  );
  assert.ok(tickFile >= '20261216164200_', `newest trivia tick timeout is ${tickFile}`);
  assert.match(tickSql, /SET statement_timeout\s*=\s*'18s'/);

  const { file: startFile, sql: startSql } = newestDefining(
    /CREATE OR REPLACE FUNCTION public\.trivia_tournament_start\(/
  );
  assert.ok(startFile >= '20261216164200_', `newest trivia_tournament_start is ${startFile}`);
  assert.match(startSql, /seeded_entrants AS MATERIALIZED/);
  assert.match(startSql, /updated_matchups AS \(/);
  assert.match(startSql, /inserted_seats AS \(/);

  const { file: settleFile, sql: settleSql } = newestDefining(
    /CREATE OR REPLACE FUNCTION public\.trivia_tournament_settle\(/
  );
  assert.ok(settleFile >= '20261216164200_', `newest trivia_tournament_settle is ${settleFile}`);
  assert.match(settleSql, /seat_stats AS \(/);
  assert.match(settleSql, /match_wins AS \(/);
});

test('video-reel candidate claim sets 20s timeout and uses materialized anti-join', () => {
  const { file, sql } = newestDefining(
    /CREATE OR REPLACE FUNCTION public\.fn_claim_video_reel_candidate_sources\(/
  );
  assert.ok(file >= '20261216164300_', `newest video-reel candidate claim is ${file}`);
  assert.match(sql, /SET statement_timeout\s*(=|TO)\s*'20s'/);
  assert.match(sql, /existing_candidates AS MATERIALIZED/);
  assert.match(sql, /eligible_enrichment AS MATERIALIZED/);
  assert.match(sql, /md5\(pg_get_functiondef\('public\.fn_claim_video_reel_candidate_sources\(text,integer\)'::regprocedure\)\)/);
});
