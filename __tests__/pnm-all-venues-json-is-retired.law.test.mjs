// all-venues.json is retired (2026-12-01).
//
// It was a 658-row export from April 2026, checked in twice and served
// publicly at /data/all-venues.json. By December it listed 277 rooms the
// directory had retired, a closed room among them, while missing 155 that the
// directory lists. It also published internal account fields such as
// commander_tier, commission_type and staff_pin_required. Ten production
// routes read it, so series cross-links, tour maps, live-game names and the
// venue fallback all answered from a catalog that nobody refreshed.
//
// The directory snapshot pair is now the only checked-in venue data. It is a
// projection of the live directory and is refreshed at every production build.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const READS_THE_RETIRED_FILE = /all-venues\.json['"`]|'all-venues\.json'/;

function sourceFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...sourceFiles(path));
    else if (/\.(m?js|jsx|ts|tsx)$/.test(name)) out.push(path);
  }
  return out;
}

test('neither copy of all-venues.json, nor the script that wrote them, exists', () => {
  for (const path of ['data/all-venues.json', 'public/data/all-venues.json', 'scripts/sync_supabase_to_json.js']) {
    assert.equal(existsSync(path), false, `${path} is retired`);
  }
});

test('no page, API route or library reads it', () => {
  const files = [...sourceFiles('pages'), ...sourceFiles('src')];
  assert.ok(files.length > 500, `only ${files.length} source files were read`);
  const readers = files.filter((file) => READS_THE_RETIRED_FILE.test(readFileSync(file, 'utf8')));
  assert.deepEqual(readers, []);
  assert.doesNotMatch(readFileSync('scripts/apply-venue-integrity-to-json.mjs', 'utf8'), READS_THE_RETIRED_FILE);
});
