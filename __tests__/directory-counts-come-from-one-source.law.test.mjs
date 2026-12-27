/**
 * DIRECTORY COUNTS COME FROM ONE SOURCE
 *
 * /features/poker-near-me used to say "500+ Legal Poker Rooms" and
 * "800+ Weekly Tournaments" while the live directory held 524 rooms across
 * 42 states and 1,930 served events in the current week. Marketing floors
 * drifted from the directory. Every public room, state and weekly tournament
 * count now comes from venueCount / venueStats and tournamentDirectoryFacts /
 * tournamentStats. This law fails if a page types a different figure.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  VENUE_COUNT,
  VENUE_COUNT_LABEL,
  VERIFIED_LISTED_VENUES,
  VENUE_STATE_COUNT,
  SNAPSHOT_VENUE_STATS,
  publicVenueTotalLabel,
} from '../src/lib/venueCount.mjs';
import {
  DIRECTORY_WEEK_EVENTS,
  WEEKLY_TOURNAMENT_LABEL,
} from '../src/lib/research/tournamentDirectoryFacts.mjs';
import { SNAPSHOT_TOURNAMENT_STATS } from '../src/lib/server/tournamentStats.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const SOURCE_EXT = new Set(['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.json', '.txt', '.xml']);

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(rel, out);
    else if (SOURCE_EXT.has(path.extname(entry.name))) out.push(rel);
  }
  return out;
}

const FACT_MODULES = new Set([
  path.join('src', 'lib', 'venueCount.mjs'),
  path.join('src', 'lib', 'research', 'tournamentDirectoryFacts.mjs'),
  path.join('src', 'lib', 'server', 'tournamentStats.mjs'),
]);

test('the public room, state and weekly tournament labels are the exact directory figures', () => {
  assert.equal(VENUE_COUNT, VERIFIED_LISTED_VENUES);
  assert.equal(VENUE_COUNT_LABEL, String(VERIFIED_LISTED_VENUES));
  assert.equal(SNAPSHOT_VENUE_STATS.label, VENUE_COUNT_LABEL);
  assert.equal(SNAPSHOT_VENUE_STATS.stateCount, VENUE_STATE_COUNT);
  assert.equal(publicVenueTotalLabel(VERIFIED_LISTED_VENUES), VENUE_COUNT_LABEL);
  assert.equal(WEEKLY_TOURNAMENT_LABEL, String(DIRECTORY_WEEK_EVENTS));
  assert.equal(SNAPSHOT_TOURNAMENT_STATS.label, WEEKLY_TOURNAMENT_LABEL);
  assert.equal(SNAPSHOT_TOURNAMENT_STATS.weekEvents, DIRECTORY_WEEK_EVENTS);
});

test('no page hard-codes a room, state or weekly tournament marketing count', () => {
  const files = [...walk('src'), ...walk('pages'), ...walk('public')].filter((f) => !FACT_MODULES.has(f));
  const roomMarketing = /\b(?:500\+|520\+|524\+)\s+(?:Legal\s+)?(?:Live\s+)?(?:US\s+)?(?:Poker\s+)?(?:Rooms?|Venues?|Cardrooms?)\b/g;
  const weeklyMarketing = /\b(?:800\+|824\+|1900\+|1930\+)\s+(?:Weekly|Listed Weekly)\b/g;
  const staleWeekly = /\b800\+\s+(?:Weekly|Torneos|Torneios|Wöchentlichen|Tournois|Tornei|Listed Weekly|Tournaments A Week)\b/g;
  const typedExactRooms = new RegExp(`\\b${VERIFIED_LISTED_VENUES}\\s+(?:Legal\\s+)?(?:Live\\s+)?(?:US\\s+)?(?:Poker\\s+)?(?:Rooms?|Venues?|Cardrooms?)\\b`, 'g');
  const typedStates = /\b(?:42|41|40)\s+(?:US\s+)?States\b/g;
  const violations = [];
  for (const rel of files) {
    const src = read(rel);
    for (const m of src.matchAll(roomMarketing)) violations.push(`${rel}: marketing room count "${m[0]}"`);
    for (const m of src.matchAll(weeklyMarketing)) violations.push(`${rel}: marketing weekly count "${m[0]}"`);
    for (const m of src.matchAll(staleWeekly)) violations.push(`${rel}: stale weekly count "${m[0]}"`);
    // Static crawler files may state the snapshot exact count. Source pages must
    // read the shared label instead of typing 524.
    if (!rel.startsWith(`public${path.sep}`) && !rel.startsWith('public/')) {
      for (const m of src.matchAll(typedExactRooms)) {
        if (!/VENUE_COUNT_LABEL|currentRoomLabel|useRoomLabel|listedVenues/.test(src)) {
          violations.push(`${rel}: typed room count "${m[0]}"`);
        }
      }
    }
    for (const m of src.matchAll(typedStates)) {
      if (!/VENUE_STATE_COUNT|stateCount|venueStatesCount|currentStateCount/.test(src)) {
        violations.push(`${rel}: typed state count "${m[0]}"`);
      }
    }
  }
  assert.deepEqual(violations, [], `directory counts must come from the shared source:\n  ${violations.join('\n  ')}`);
});

test('the Poker Near Me feature page renders the shared room and weekly labels', () => {
  const src = read('pages/features/poker-near-me.js');
  assert.match(src, /useVenueStats/);
  assert.match(src, /weeklyLabel/);
  assert.match(src, /getTournamentStatsProps/);
  assert.doesNotMatch(src, /500\+/);
  assert.doesNotMatch(src, /800\+/);
  assert.match(read('pages/api/ai/facts.js'), /weeklyTournamentsCount/);
  assert.match(read('src/lib/server/tournamentStats.mjs'), /countServedWeekEvents/);
});
