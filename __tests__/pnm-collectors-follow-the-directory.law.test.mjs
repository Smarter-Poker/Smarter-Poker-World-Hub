// The collectors collect only rooms the directory lists (2026-12-01).
//
// Why this law exists: the PokerAtlas live-games collector admitted every US
// room on PokerAtlas, and the series collector matched venues through
// data/all-venues.json (regenerated 2026-11-11). A room the directory retired
// as closed (Roundtree) kept fresh live-game rows on /api/poker/live-tables,
// and retired rooms' dead websites kept being fetched. Both collectors now
// read the listed rooms from the database, and these checks keep their rule
// identical to the site's listed-room rule in listedRooms.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
  EXCLUDED_VENUE_IDS,
  NON_ROOM_VENUE_TYPES,
  VERIFIED_OR_NOT_SELF_REGISTERED_OR,
} from '../src/lib/poker-near-me/listedRooms.mjs';
import { VERIFIED_VENUE_QUALITIES } from '../src/lib/poker-near-me/publicVenuePrivacy.mjs';

const VIEW = 'pnm_listed_room_pokeratlas_slugs';
const read = (p) => readFileSync(p, 'utf8');
const quoted = (xs) => xs.map((x) => `'${x}'`).join(', ');

function latestViewDefinition() {
  const files = readdirSync('supabase/migrations').filter((f) => f.endsWith('.sql')).sort();
  assert.ok(files.length > 100, `Expected the migration history, found ${files.length} files`);
  const defining = files.filter((f) => read(`supabase/migrations/${f}`).includes(`create or replace view public.${VIEW}`));
  assert.ok(defining.length, `a migration defines public.${VIEW}`);
  return read(`supabase/migrations/${defining.at(-1)}`).replace(/\s+/g, ' ');
}

test('the collectors\' view applies the site\'s listed-room rule', () => {
  const sql = latestViewDefinition();
  for (const clause of [
    'v.is_active',
    'v.is_suppressed = false',
    'v.canonical_venue_id is null',
    `coalesce(v.data_quality, '') not in (${quoted(VERIFIED_VENUE_QUALITIES)})`,
    "coalesce(v.source, '') = 'self_registration'",
    `v.venue_type not in (${quoted(NON_ROOM_VENUE_TYPES)})`,
  ]) assert.ok(sql.includes(clause), `view keeps: ${clause}`);
  for (const id of EXCLUDED_VENUE_IDS) assert.ok(sql.includes(`v.id <> ${id}`), `view excludes ${id}`);
  assert.match(sql, /grant select on public\.pnm_listed_room_pokeratlas_slugs to service_role/);
  assert.match(sql, /revoke all on public\.pnm_listed_room_pokeratlas_slugs from public, anon, authenticated, service_role/);
});

// 2026-12-05: the live-games collector also required each listed slug in the
// checked-in crawl file data/pokeratlas-slug-map.json, so 49 of 520 listed
// slugs were never fetched (46 the crawl never saw, 3 it had captured under an
// activity-feed caption). The directory read alone now builds the roster; the
// file supplies display labels and nothing else.
test('the live-games collector reads every listed slug, and only listed slugs', () => {
  const src = read('scripts/pokeratlas-live-daemon.py');
  assert.ok(src.includes(`LISTED_ROOM_SLUG_VIEW = '${VIEW}'`));
  assert.match(src, /MIN_LISTED_DIRECTORY_SLUGS = 300\n/, 'a short directory read is refused');
  assert.match(src, /listed = _listed_directory_pokeratlas_slugs\(\)\n\s+if listed is None:\n\s+return \[\]/, 'a failed directory read collects nothing');
  assert.match(src, /for slug in sorted\(listed\):/, 'the roster is walked from the directory read');
  assert.match(src, /for slug in labels if slug in admitted_slugs/, 'a slug-map label is used only for a listed slug');
  assert.doesNotMatch(src, /us_rooms|MIN_VERIFIED_US_ROOMS|listed_slugs_absent_from_slug_map/, 'membership in the slug map filters nothing');
});

test('the series collector matches series to listed rooms with the same rule', () => {
  const src = read('scripts/poker_series_scraper.py');
  assert.ok(src.includes(`"&or=(${VERIFIED_OR_NOT_SELF_REGISTERED_OR})"`), 'same verified-or-not-self-registered rule');
  assert.ok(src.includes(`venue_type=not.in.(${NON_ROOM_VENUE_TYPES.join(',')})`));
  for (const rule of ['is_active=eq.true', 'is_suppressed=eq.false', 'canonical_venue_id=is.null']) assert.ok(src.includes(rule));
});

test('the daily tournament collector enforces the listed-room rule and paginates directory reads', () => {
  const src = read('scripts/tournament-schedule-daemon.py');
  assert.ok(src.includes(VERIFIED_OR_NOT_SELF_REGISTERED_OR), 'enforces verified-or-not-self-registered predicate');
  assert.ok(src.includes(`EXCLUDED_VENUE_IDS = (${EXCLUDED_VENUE_IDS.join(', ')})`), 'excludes non-room venue IDs');
  for (const rule of ['is_active=eq.true', 'is_suppressed=eq.false', 'canonical_venue_id=is.null']) {
    assert.ok(src.includes(rule), `daily collector keeps ${rule}`);
  }
  assert.match(src, /def _sb_get_all_checked\(/, 'paginates directory reads beyond PostgREST 1000-row ceiling');
});

test('no collector reads or installs the retired checked-in catalog', () => {
  for (const f of ['scripts/pokeratlas-live-daemon.py', 'scripts/poker_series_scraper.py', 'scripts/tournament-schedule-daemon.py']) {
    assert.doesNotMatch(read(f), /\/ 'data' \/ 'all-venues\.json'/, `${f} reads no checked-in venue catalog`);
  }
  assert.doesNotMatch(read('scripts/local_scraper_runtime.py'), /INPUTS = \([^)]*all-venues\.json/);
  assert.doesNotMatch(read('scripts/local_scraper_runtime.py'), /'master_poker_series_list\.json', 'all-venues\.json'/);
});

// 2026-12-01: 40 rooms showed a PokerAtlas page as their own website, written
// by a discover_slugs.py fallback. A constraint now refuses it at the database.
test('a venue website is never a poker directory page', () => {
  const files = readdirSync('supabase/migrations').filter((f) => f.endsWith('.sql'));
  assert.ok(files.length > 100, `Expected the migration history, found ${files.length} files`);
  const sql = files.map((f) => read(`supabase/migrations/${f}`)).join('\n').replace(/\s+/g, ' ');
  assert.ok(sql.includes('add constraint poker_venues_website_is_not_a_directory_page'), 'the constraint exists');
  assert.match(sql, /website !~\* '\^https\?:\/\/\(\[a-z0-9-\]\+\\\.\)\*\(pokeratlas\\\.com\|bravo\\\.poker\|thehendonmob\\\.com\)/);
  const discover = read('scripts/discover_slugs.py');
  assert.doesNotMatch(discover, /\{"website": found_source\["url"\]\}/, 'a schedule source is never written as the website');
});
