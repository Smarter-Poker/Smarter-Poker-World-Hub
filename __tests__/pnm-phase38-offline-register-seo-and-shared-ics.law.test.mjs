/**
 * Phase 38: Offline Registration Caching, Dynamic Tournament SEO Metadata,
 * Deduplicated RFC 5545 ICS Line Folding, and Location Page Commander Live Signals.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 38: tournament register page caches last synced details offline and disables mutations while offline', () => {
  const src = read('pages/hub/commander/tournament/[id]/register.js');
  assert.match(src, /const \[isOfflineCached, setIsOfflineCached\] = useState\(false\);/);
  assert.match(src, /cmd_register_cache_\$\{id\}/);
  assert.match(src, /Offline: Showing Last Synced Details/);
  assert.match(src, /disabled=\{registering \|\| isOfflineCached\}/);
  assert.match(src, /title=\{registerSeoTitle\}/);
  assert.match(src, /description=\{registerSeoDescription\}/);
  assert.match(src, /noindex=\{true\}/);
});

test('Phase 38: tournament live clock page sets dynamic tournament SEO title and description while keeping noindex', () => {
  const src = read('pages/hub/commander/tournament/[id]/clock.js');
  assert.match(src, /title=\{clockSeoTitle\}/);
  assert.match(src, /description=\{clockSeoDescription\}/);
  assert.match(src, /noindex=\{true\}/);
});

test('Phase 38: calendar-feed.js reuses shared foldIcsLine from commanderTournamentDisplay.mjs without local duplication', () => {
  const src = read('pages/api/poker/calendar-feed.js');
  assert.match(src, /import \{ foldIcsLine \} from '\.\.\/\.\.\/\.\.\/src\/lib\/poker-near-me\/commanderTournamentDisplay\.mjs';/);
  assert.match(src, /export \{ foldIcsLine \};/);
  assert.doesNotMatch(src, /export function foldIcsLine\(/);
});

test('Phase 38: PokerNearMeLocationPage surfaces Club Commander Live count and appends ref=pnm_location on Commander room links', () => {
  const src = read('src/components/poker-near-me/PokerNearMeLocationPage.jsx');
  assert.match(src, /const commanderLiveCount = useMemo\(/);
  assert.match(src, /label: 'Club Commander Live'/);
  assert.match(src, /\?ref=pnm_location/);
});
