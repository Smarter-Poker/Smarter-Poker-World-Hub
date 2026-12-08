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
import {
  DRIFT_AUDIT_ALERT_NAME,
  DRIFT_AUDIT_ALERT_SOURCE,
  DRIFT_AUDIT_JOB_PATH,
  handleTrainingCacheDriftAudit,
} from '../src/lib/training/driftAuditCron.mjs';

const dir = new URL('../supabase/migrations/', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();

function newestDefining(pattern) {
  const matches = files.filter((f) => pattern.test(readFileSync(new URL(f, dir), 'utf8')));
  assert.ok(matches.length > 0, `no migration defines ${pattern}`);
  const file = matches.at(-1);
  return { file, sql: readFileSync(new URL(file, dir), 'utf8') };
}

test('newest fn_training_cache_stamp_row hydrates counters on INSERT and non-active reactivation UPDATE, and preserves OLD on active UPDATE', () => {
  const { file, sql } = newestDefining(/CREATE OR REPLACE FUNCTION public\.fn_training_cache_stamp_row\(\)/);
  assert.ok(file >= '20261207005800', `newest fn_training_cache_stamp_row is ${file}`);
  assert.match(
    sql,
    /IF TG_OP = 'INSERT'\s+OR \(TG_OP = 'UPDATE' AND OLD\.quality_status NOT IN \('active', 'active_fallback'\)\) THEN/,
  );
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

test('newest fn_training_cache_quarantine_invalid soft-retires rows with event receipts and hard-deletes only zero-event rows', () => {
  const { file, sql } = newestDefining(
    /CREATE OR REPLACE FUNCTION public\.fn_training_cache_quarantine_invalid\(\)/
  );
  assert.ok(file >= '20261206190500', `newest fn_training_cache_quarantine_invalid is ${file}`);
  assert.match(sql, /LIMIT 200/);
  assert.match(sql, /JOIN batch b ON b\.id = c\.id/);
  assert.match(sql, /SET quality_status = 'retired'/);
  assert.match(sql, /AND EXISTS \(\s*SELECT 1\s*FROM public\.training_question_events e\s*WHERE e\.question_id = c\.question_id\s*\)/);
  assert.match(sql, /DELETE FROM public\.training_question_cache c[\s\S]*AND NOT EXISTS \(\s*SELECT 1\s*FROM public\.training_question_events e\s*WHERE e\.question_id = c\.question_id\s*\)/);
});

test('newest fn_training_cache_run_drift_audit sweeps recent 26-hour events and stamps on every run', () => {
  const { file, sql } = newestDefining(
    /CREATE OR REPLACE FUNCTION public\.fn_training_cache_run_drift_audit\(/
  );
  assert.ok(file >= '20261206190500', `newest fn_training_cache_run_drift_audit is ${file}`);
  assert.match(sql, /v_recent_cutoff timestamptz := now\(\) - interval '26 hours'/);
  assert.match(sql, /WITH recent_events AS MATERIALIZED \(/);
  assert.match(sql, /WHERE e\.occurred_at >= v_recent_cutoff/);
  assert.match(sql, /c\.contract_stamped_at >= v_recent_cutoff/);
  assert.match(sql, /'recentCounterWindowHours', 26/);
});

function makeRes() {
  const headers = {};
  return {
    statusCode: null,
    body: null,
    headers,
    setHeader(k, v) { headers[k] = v; },
    status(code) {
      this.statusCode = code;
      return {
        json: (payload) => {
          this.body = payload;
          return this;
        },
      };
    },
  };
}

test('drift-audit cron route enforces CRON_SECRET auth in both normal and verify-clear modes', async () => {
  const res1 = makeRes();
  await handleTrainingCacheDriftAudit(
    { method: 'GET', headers: {}, query: {} },
    res1,
    { cronSecret: 'test-secret', getSupabase: () => { throw new Error('must not touch DB'); } },
  );
  assert.equal(res1.statusCode, 401);

  const res2 = makeRes();
  await handleTrainingCacheDriftAudit(
    { method: 'GET', headers: { authorization: 'Bearer wrong' }, query: { mode: 'verify-clear' } },
    res2,
    { cronSecret: 'test-secret', getSupabase: () => { throw new Error('must not touch DB'); } },
  );
  assert.equal(res2.statusCode, 401);
});

test('drift-audit cron emits resolved heartbeat on healthy audit only when open firing alerts exist', async () => {
  const recorded = [];
  const healthyAudit = { runDate: '2026-12-06', status: 'healthy', findings: [], metrics: { counterDriftRows: 0 } };
  const fakeSupabase = {
    rpc: async (name) => {
      assert.equal(name, 'fn_training_cache_run_drift_audit');
      return { data: healthyAudit, error: null };
    },
  };

  // Case 1: open firing alert exists -> resolved event emitted
  const resOpen = makeRes();
  await handleTrainingCacheDriftAudit(
    { method: 'GET', headers: { authorization: 'Bearer test-secret' }, query: {} },
    resOpen,
    {
      cronSecret: 'test-secret',
      getSupabase: () => fakeSupabase,
      findOpen: async () => [{ id: 453891, event_key: '1e970de0-43c3-4068-98bf-e40f571c968c' }],
      record: async (events) => { recorded.push(...events); return [999001]; },
    },
  );
  assert.equal(resOpen.statusCode, 200);
  assert.equal(resOpen.body.healthy, true);
  assert.deepEqual(resOpen.body.resolvedAlertIds, [999001]);
  assert.equal(recorded.length, 1);
  assert.equal(recorded[0].source, DRIFT_AUDIT_ALERT_SOURCE);
  assert.equal(recorded[0].alertname, DRIFT_AUDIT_ALERT_NAME);
  assert.equal(recorded[0].status, 'resolved');
  assert.equal(recorded[0].event_key, '1e970de0-43c3-4068-98bf-e40f571c968c:resolved');
  assert.equal(recorded[0].payload.jobname, DRIFT_AUDIT_JOB_PATH);
  assert.equal(recorded[0].payload.resolves, '1e970de0-43c3-4068-98bf-e40f571c968c');

  // Case 2: no open firing alerts -> no inbox spam
  let recordCalled = false;
  const resNone = makeRes();
  await handleTrainingCacheDriftAudit(
    { method: 'GET', headers: { authorization: 'Bearer test-secret' }, query: {} },
    resNone,
    {
      cronSecret: 'test-secret',
      getSupabase: () => fakeSupabase,
      findOpen: async () => [],
      record: async () => { recordCalled = true; return []; },
    },
  );
  assert.equal(resNone.statusCode, 200);
  assert.equal(recordCalled, false);
  assert.deepEqual(resNone.body.resolvedAlertIds, []);
});

test('drift-audit verify-clear mode is read-only and emits resolved only when latest run is healthy and fresher than the open alert', async () => {
  let rpcCalled = false;
  const recorded = [];
  const fakeSupabase = {
    rpc: async () => { rpcCalled = true; return { data: null, error: null }; },
    from: (table) => {
      assert.equal(table, 'training_cache_audit_runs');
      return {
        select: () => ({
          order: () => ({
            limit: () => ({
              maybeSingle: async () => ({
                data: {
                  run_date: '2026-12-07',
                  status: 'healthy',
                  metrics: {},
                  findings: [],
                  run_count: 2,
                  completed_at: '2026-12-07T01:00:00.000Z',
                },
                error: null,
              }),
            }),
          }),
        }),
      };
    },
  };

  const res = makeRes();
  await handleTrainingCacheDriftAudit(
    { method: 'GET', headers: { authorization: 'Bearer test-secret', 'x-audit-mode': 'verify-clear' }, query: {} },
    res,
    {
      cronSecret: 'test-secret',
      nowMs: Date.parse('2026-12-07T02:00:00.000Z'),
      getSupabase: () => fakeSupabase,
      findOpen: async () => [{ id: 453891, event_key: 'ep-123', received_at: '2026-12-07T00:30:00.000Z' }],
      record: async (events) => { recorded.push(...events); return [999002]; },
    },
  );
  assert.equal(rpcCalled, false, 'verify-clear must not call mutating audit RPC');
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.mode, 'verify-clear');
  assert.deepEqual(res.body.resolvedAlertIds, [999002]);
  assert.equal(recorded[0].status, 'resolved');
  assert.equal(recorded[0].payload.verificationMode, 'verify-clear');
});

test('drift-audit verify-clear refuses to resolve a newer firing alert using a stale yesterday healthy row, missing completed_at, or >26h old row', async () => {
  const makeVerifySupabase = (row) => ({
    from: () => ({
      select: () => ({
        order: () => ({
          limit: () => ({
            maybeSingle: async () => ({ data: row, error: null }),
          }),
        }),
      }),
    }),
  });

  // Case 1: Yesterday's healthy row (completed_at < openAlert.received_at) must NOT resolve today's firing alert
  let recordCalled = false;
  const resYesterday = makeRes();
  await handleTrainingCacheDriftAudit(
    { method: 'GET', headers: { authorization: 'Bearer test-secret' }, query: { mode: 'verify-clear' } },
    resYesterday,
    {
      cronSecret: 'test-secret',
      nowMs: Date.parse('2026-12-07T06:00:00.000Z'),
      getSupabase: () => makeVerifySupabase({
        run_date: '2026-12-06',
        status: 'healthy',
        metrics: {},
        findings: [],
        run_count: 1,
        completed_at: '2026-12-06T23:00:00.000Z',
      }),
      findOpen: async () => [{ id: 453892, event_key: 'ep-today', received_at: '2026-12-07T05:00:00.000Z' }],
      record: async () => { recordCalled = true; return [999003]; },
    },
  );
  assert.equal(resYesterday.statusCode, 200);
  assert.equal(recordCalled, false, 'stale yesterday healthy row must not resolve newer firing alert');
  assert.deepEqual(resYesterday.body.resolvedAlertIds, []);
  assert.equal(resYesterday.body.skippedReason, 'audit_older_than_open_alert');

  // Case 2: Missing completed_at fails closed
  const resMissingTs = makeRes();
  await handleTrainingCacheDriftAudit(
    { method: 'GET', headers: { authorization: 'Bearer test-secret' }, query: { mode: 'verify-clear' } },
    resMissingTs,
    {
      cronSecret: 'test-secret',
      nowMs: Date.parse('2026-12-07T06:00:00.000Z'),
      getSupabase: () => makeVerifySupabase({
        run_date: '2026-12-07',
        status: 'healthy',
        metrics: {},
        findings: [],
        run_count: 1,
        completed_at: null,
      }),
      findOpen: async () => [{ id: 453893, event_key: 'ep-missing-ts', received_at: '2026-12-07T05:00:00.000Z' }],
      record: async () => { recordCalled = true; return [999004]; },
    },
  );
  assert.equal(resMissingTs.statusCode, 200);
  assert.equal(recordCalled, false, 'missing completed_at must fail closed');
  assert.deepEqual(resMissingTs.body.resolvedAlertIds, []);
  assert.equal(resMissingTs.body.skippedReason, 'missing_completed_at');

  // Case 3: Healthy row older than 26h fails closed even if completed_at > openAlert.received_at
  const resTooOld = makeRes();
  await handleTrainingCacheDriftAudit(
    { method: 'GET', headers: { authorization: 'Bearer test-secret' }, query: { mode: 'verify-clear' } },
    resTooOld,
    {
      cronSecret: 'test-secret',
      nowMs: Date.parse('2026-12-08T06:00:00.000Z'),
      getSupabase: () => makeVerifySupabase({
        run_date: '2026-12-06',
        status: 'healthy',
        metrics: {},
        findings: [],
        run_count: 1,
        completed_at: '2026-12-07T02:00:00.000Z',
      }),
      findOpen: async () => [{ id: 453894, event_key: 'ep-old', received_at: '2026-12-07T01:00:00.000Z' }],
      record: async () => { recordCalled = true; return [999005]; },
    },
  );
  assert.equal(resTooOld.statusCode, 200);
  assert.equal(recordCalled, false, 'healthy row older than 26h must fail closed');
  assert.deepEqual(resTooOld.body.resolvedAlertIds, []);
  assert.equal(resTooOld.body.skippedReason, 'audit_older_than_26h');
});

test('drift-audit cron returns 503 and never emits resolved when audit is unhealthy', async () => {
  let recordCalled = false;
  const res = makeRes();
  await handleTrainingCacheDriftAudit(
    { method: 'POST', headers: { authorization: 'Bearer test-secret' }, query: {} },
    res,
    {
      cronSecret: 'test-secret',
      getSupabase: () => ({
        rpc: async () => ({
          data: { runDate: '2026-12-06', status: 'warning', findings: [{ code: 'counter_reconciled', count: 1 }] },
          error: null,
        }),
      }),
      findOpen: async () => [{ id: 453891, event_key: 'ep-123' }],
      record: async () => { recordCalled = true; return []; },
    },
  );
  assert.equal(res.statusCode, 503);
  assert.equal(res.body.healthy, false);
  assert.equal(recordCalled, false);
});
