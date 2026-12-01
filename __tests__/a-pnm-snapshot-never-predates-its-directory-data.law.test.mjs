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

test('the snapshot check refuses a snapshot older than the newest pnm_ migration', () => {
  assert.match(check, /export function newestPnmMigrationAt\(names\)/);
  assert.match(check, /_pnm_\[a-z0-9_\]\+\\\.sql\$/);
  assert.match(check, /readdir\(resolve\(process\.cwd\(\), 'supabase\/migrations'\)\)/);
  assert.match(check, /if \(newestPnm && !\(generatedAt >= newestPnm\.at\)\) \{\s*throw new Error/);
});

test('the check runs in prebuild, so an out-of-date snapshot cannot deploy', () => {
  assert.match(pkg.scripts.prebuild, /node scripts\/check-pnm-directory-snapshot\.mjs/);
});
