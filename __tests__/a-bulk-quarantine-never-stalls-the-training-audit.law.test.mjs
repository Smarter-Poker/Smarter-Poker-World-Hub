// LAW: A BULK QUARANTINE NEVER STALLS THE TRAINING DRIFT AUDIT (2026-11-30,
// reliability incident 997045a4, scope /api/cron/training-cache-drift-audit).
// One migration held 2,320 rows; the audit's quarantine step moved them all
// in one statement, passed PostgREST's 8 s budget, rolled back, and left them
// for the next run forever. Each call now moves a bounded batch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const dir = new URL('../supabase/migrations/', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
const defining = files.filter((f) =>
  /CREATE OR REPLACE FUNCTION public\.fn_training_cache_quarantine_invalid\(\)/.test(readFileSync(new URL(f, dir), 'utf8'))
);

test('the newest definition of the quarantine step moves a bounded batch', () => {
  const newest = defining.at(-1);
  assert.ok(newest >= '20261130134010', `newest definition is ${newest}`);
  const body = readFileSync(new URL(newest, dir), 'utf8');
  const limit = /LIMIT (\d+)/.exec(body);
  assert.ok(limit, 'the batch must carry a LIMIT');
  assert.ok(Number(limit[1]) <= 250, 'a batch must fit well inside the 8 s budget');
  assert.match(body, /JOIN batch b ON b\.id = c\.id/);
});
