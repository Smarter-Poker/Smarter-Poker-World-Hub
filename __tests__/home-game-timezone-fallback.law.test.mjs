// LAW (2026-12-17): a Home Game group's time zone has one source of truth.
//
// Until 20261217161320 the column default and its trigger turned a missing
// zone into 'America/New_York' while the hg_* SQL helpers fell back to
// 'America/Chicago' and a few to 'UTC', so the same group meant different
// clocks in different places. commander_home_groups.timezone is now NOT NULL,
// validated against pg_timezone_names, refused (never rewritten) when blank,
// and defaults to 'America/Chicago'. A Home Games function therefore needs no
// fallback; if one is written anyway it may only name that same default.
// This test reads every Home Games migration newer than that fix and fails on
// a COALESCE over a time zone whose hard-coded fallback is any other zone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const BASELINE = '20261217161320';
const CANONICAL = 'America/Chicago';
const dir = new URL('../supabase/migrations/', import.meta.url);

// Every COALESCE(...) with up to two levels of nested parentheses.
const COALESCE = /coalesce\s*\(((?:[^()]|\((?:[^()]|\([^()]*\))*\))*)\)/gi;

export function foreignFallbacks(sql) {
  const found = [];
  for (const match of sql.matchAll(COALESCE)) {
    const args = match[1];
    if (!/time_?zone|\bzone\b|\btz\b/i.test(args)) continue;
    const last = /,\s*'([^']+)'(?:::text)?\s*$/.exec(args);
    if (last && last[1] !== CANONICAL) found.push(`${last[1]} in coalesce(${args.slice(0, 120)})`);
  }
  return found;
}

const isHomeGames = (name, sql) => /home_?games?|\bhg_/i.test(name) || /commander_home_|\bhg_[a-z_]+\s*\(/i.test(sql);

test('the detector finds a foreign fallback and accepts the canonical one or none', () => {
  assert.equal(foreignFallbacks("coalesce(nullif(e.timezone,''),nullif(g.timezone,''),'UTC')").length, 1);
  assert.equal(foreignFallbacks("COALESCE(g.timezone, 'America/New_York')").length, 1);
  assert.equal(foreignFallbacks("coalesce(nullif(e.timezone,''),g.timezone,'America/Chicago')").length, 0);
  assert.equal(foreignFallbacks("coalesce(nullif(e.timezone,''),g.timezone)").length, 0);
  assert.equal(foreignFallbacks("coalesce(p.name,'Guest')").length, 0, 'only time zone expressions');
});

test('the fix itself is in place', () => {
  const fix = readdirSync(dir).find((name) => name.startsWith(BASELINE));
  assert.ok(fix, 'the time zone source migration exists');
  const sql = readFileSync(new URL(fix, dir), 'utf8');
  assert.match(sql, /ALTER COLUMN timezone SET DEFAULT 'America\/Chicago'/);
  assert.match(sql, /RAISE EXCEPTION 'INVALID_TIMEZONE'/);
  assert.doesNotMatch(sql.split('-- ROLLBACK')[0], /NEW\.timezone\s*:=/, 'the trigger never rewrites a zone');
});

test('no Home Games migration after the fix hard-codes a different fallback zone', () => {
  const offenders = [];
  for (const name of readdirSync(dir).filter((n) => /^\d{14}_.*\.sql$/.test(n) && n.slice(0, 14) > BASELINE).sort()) {
    const sql = readFileSync(new URL(name, dir), 'utf8').replace(/^\s*--.*$/gm, '');
    if (!isHomeGames(name, sql)) continue;
    for (const hit of foreignFallbacks(sql)) offenders.push(`${name}: ${hit}`);
  }
  assert.deepEqual(offenders, [], 'use the group zone (commander_home_groups.timezone is NOT NULL) or the canonical default only');
});
