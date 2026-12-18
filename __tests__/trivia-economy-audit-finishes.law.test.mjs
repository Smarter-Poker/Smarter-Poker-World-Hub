// THE DAILY TRIVIA ECONOMY AUDIT PROVES "NO DUPLICATE REFERENCES" FROM THE
// UNIQUE INDEX, NOT BY SCANNING THE PLATFORM'S LEDGER (ledger row 193).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('../supabase/migrations/', import.meta.url);
const FIX = '20261218164159_trivia_economy_audit_proves_uniqueness_by_index.sql';

test('the fix pins the body it replaces, keeps the scan only as a fallback and proves its own run time', () => {
  const sql = readFileSync(new URL(FIX, dir), 'utf8');
  assert.match(sql, /f751513b1a1d7b802a9a78bb990b0dce/);
  assert.match(sql, /i\.indisunique AND i\.indisvalid AND i\.indisready/);
  assert.match(sql, /v_duplicate_refs := 0;/);
  assert.match(sql, /IF took >= 4 THEN RAISE EXCEPTION/);
});

test('no later migration puts the unguarded scan back', () => {
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.sql') && n > FIX)) {
    const sql = readFileSync(new URL(name, dir), 'utf8');
    if (!/CREATE OR REPLACE FUNCTION public\.run_trivia_economy_audit_v1/i.test(sql)) continue;
    assert.match(sql, /indisunique/, `${name} must keep the unique-index proof`);
  }
});
