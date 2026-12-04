// LAW: A POKER NEAR ME SNAPSHOT NEVER PREDATES THE DIRECTORY DATA IT MIRRORS
// (2026-11-30, reliability incident 997045a4, pnm-directory-health). PR #3455
// committed a snapshot generated at 04:22 UTC alongside pnm_ migrations applied
// at 04:37 and 04:39 UTC that unlisted 10 venues; the static fallback kept
// them and live/snapshot drift exceeded its budget. The prebuild snapshot check
// now refuses a snapshot generated before the newest pnm_ migration on main.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const check = readFileSync(new URL('../scripts/check-pnm-directory-snapshot.mjs', import.meta.url), 'utf8');
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

test('the snapshot check refuses a snapshot older than the newest pnm_ or poker_venues-mutating migration', () => {
  assert.match(check, /export function newestPnmMigrationAt\(names\)/);
  assert.match(check, /export function migrationMutatesPokerVenues\(sql\)/);
  assert.match(check, /export async function newestDirectoryMigrationAt\(migrationsDir\)/);
  assert.match(check, /_pnm_\[a-z0-9_\]\+\\\.sql\$/);
  assert.match(check, /newestDirectoryMigrationAt\(resolve\(process\.cwd\(\), 'supabase\/migrations'\)\)/);
  assert.match(check, /if \(newestPnm && !\(generatedAt >= newestPnm\.at\)\) \{\s*throw new Error/);
});

test('non-_pnm_ migrations mutating poker_venues are detected while comments and unrelated SQL are ignored', () => {
  // Verify the exported SQL matcher logic directly without executing the CLI entry point.
  const reMatch = check.match(/const POKER_VENUES_MUTATION_RE = (\/[\s\S]*?\/i);/);
  assert.ok(reMatch, 'POKER_VENUES_MUTATION_RE must be defined');
  const mutationRe = new RegExp(reMatch[1].slice(1, -2), 'i');
  const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[^\n]*/g, '');

  assert.equal(mutationRe.test(strip('UPDATE public.poker_venues SET is_active = false WHERE id = 1;')), true);
  assert.equal(mutationRe.test(strip('DELETE FROM poker_venues WHERE id = 1;')), true);
  assert.equal(mutationRe.test(strip('INSERT INTO public.poker_venues (name) VALUES (\'Test\');')), true);
  assert.equal(mutationRe.test(strip('-- UPDATE public.poker_venues SET is_active = false;\nSELECT * FROM public.poker_venues;')), false);
  assert.equal(mutationRe.test(strip('UPDATE public.profiles SET username = \'foo\';')), false);
});

test('the check runs in prebuild, so an out-of-date snapshot cannot deploy', () => {
  assert.match(pkg.scripts.prebuild, /node scripts\/check-pnm-directory-snapshot\.mjs/);
});
