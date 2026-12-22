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
import { createHash } from 'node:crypto';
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

// Installation history is immutable. The inherited fallback in the deadline
// keys shipped before this check ran. Pin both sides of that exact transition.
// Removing or editing either file or history receipt must fail this check.
const inherited = '20261221122017_home_game_confirmation_epoch.sql';
const corrected = '20261221123546_home_game_alert_room_clock.sql';
test('the installed reminder transition is intact and all consumers use the room clock', () => {
  const {files} = JSON.parse(readFileSync(new URL('../supabase/history/installed-after-baseline.json',import.meta.url)));
  for (const [file,digest] of [
    [inherited,'f37bbb69bd635930a902b338a3f625e4b8205ad4581dde94ddf2f110630392d0'],
    [corrected,'e8b846a00a3e402ed81af6997755cf5b8fa37bc6520abf12e7e6c7a3512976e5']
  ]) {
    const src = readFileSync(new URL(file,dir));
    assert.equal(createHash('sha256').update(src).digest('hex'),digest);
    const receipt = files.find(entry=>entry.path==='supabase/migrations/'+file);
    assert.equal(receipt?.installedVersion,file.slice(0,14));
    assert.equal(receipt?.sha256,digest);
  }
  const current=readFileSync(new URL(corrected,dir),'utf8');
  for (const routine of ['hg_match_due','hg_filter_alert','hg_match_eligible']) {
    const body=current.split('CREATE OR REPLACE FUNCTION smarter_private.'+routine+'(')[1].split('$function$')[1];
    assert.match(body,/AT TIME ZONE coalesce\(nullif\([ae]\.timezone,''\),(?:g\.timezone|\(SELECT timezone FROM public\.commander_home_groups)/i);
    assert.deepEqual(foreignFallbacks(body),[]);
  }
});

test('no new Home Games migration introduces a foreign fallback and the installed history is exact', () => {
  const offenders = [];
  for (const name of readdirSync(dir).filter((n) => /^\d{14}_.*\.sql$/.test(n) && n.slice(0, 14) > BASELINE).sort()) {
    const sql = readFileSync(new URL(name, dir), 'utf8').replace(/^\s*--.*$/gm, '');
    if (!isHomeGames(name, sql)) continue;
    for (const hit of foreignFallbacks(sql)) offenders.push(`${name}: ${hit}`);
  }
  // Count every occurrence, including the immutable four expressions. No
  // wildcard exclusions by date, directory, function or migration name.
  assert.deepEqual(offenders, Array(4).fill(inherited + ": UTC in coalesce(nullif(e.timezone,''),nullif(g.timezone,''),'UTC')"), 'use the group zone (commander_home_groups.timezone is NOT NULL) or the canonical default only');
});

// LAW (2026-12-22): the database runs in UTC, so CURRENT_DATE is already
// tomorrow from 6 PM Central. Six Home Games functions compared a game's date
// with it: a host could not add a game for tonight, and tonight's tournament
// vanished from members' lists every evening. "Today" is
// (now() AT TIME ZONE <the game's or group's zone>)::date. A window padded by
// whole days (current_date-1, retention) is not a claim about tonight.
// The repair itself is the one file that must name what it removes.
const eveningRepair = /_home_game_evening_dates_savers_live_sender\.sql$/;
test('no Home Games migration takes today from the database clock', () => {
  const names = readdirSync(dir).filter((n) => /^\d{14}_.*\.sql$/.test(n) && n.slice(0, 14) > BASELINE);
  assert.equal(names.filter((n) => eveningRepair.test(n)).length, 1, 'the repair is in place');
  const offenders = names.filter((name) => {
    if (eveningRepair.test(name)) return false;
    const sql = readFileSync(new URL(name, dir), 'utf8').replace(/^\s*--.*$/gm, '');
    return isHomeGames(name, sql) && /scheduled_date\s*(?:<=?|>=?|=|BETWEEN)\s*(?:current_date|now\(\)::date)\s*(?![-+\s])/i.test(sql);
  });
  assert.deepEqual(offenders, [], "use today in the game's own time zone");
});

test("the tournament card shows the host's own date, never a UTC reading of it", () => {
  const card = readFileSync(new URL('../src/components/home-games/TournamentList.jsx', import.meta.url), 'utf8');
  assert.match(card, /formatDate\(t\.scheduled_date \|\| t\.scheduled_at_iso\)/);
});
