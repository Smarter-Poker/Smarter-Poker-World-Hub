import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { getVenueOpenStatus } from '../src/lib/poker-near-me/openNow.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const sql = read('supabase/migrations/20261229071015_pnm_confirmed_directory_art.sql');

test('two Westland hosts sharing an organizer keep separate schedule sources ahead of fuzzy matching', () => {
  const discovery = read('scripts/discover_slugs.py');
  // Exercise only the pure resolver. Importing the whole collector reads local
  // credentials and prepares a real scrape, neither of which belongs in tests.
  const resolver = discovery.slice(discovery.indexOf('WESTLAND_HOSTS ='), discovery.indexOf('GEMINI_URLS ='));
  const rooms = [
    { id: 2968, name: 'Krazy Kopz at Vision Lanes', city: 'Westland', state: 'MI' },
    { id: 3091, name: 'Krazy Kopz @ The Ivory Room', city: 'Westland', state: 'MI' },
  ];
  const inputs = [...rooms, { ...rooms[1], name: rooms[0].name }, { ...rooms[0], city: 'Detroit' }];
  const result = JSON.parse(execFileSync('python3', ['-B', '-c', resolver + '\nimport sys, json\nprint(json.dumps([westland_source(v) for v in json.load(sys.stdin)]))'], {
    input: JSON.stringify(inputs), encoding: 'utf8',
  }));
  assert.deepEqual(result.map(v => v?.slug ?? null), ['krazy-kopz-westland', 'krazy-kopz-the-ivory-room-westland', null, null]);
  assert.ok(sql.includes(result[1].url));
  assert.match(discovery, /found_source = westland_source\(v\)[\s\S]*?if vid in WESTLAND_HOSTS and not found_source:[\s\S]*?continue[\s\S]*?\(\(\) if found_source else pa_library.items\(\)\)/);
});

test('the Ivory Room address, pin and overnight hours change together without promoting the listing', () => {
  const changes = [...sql.matchAll(/UPDATE public\.poker_venues\s+SET ([\s\S]+?)\s+WHERE ([\s\S]+?);/g)];
  assert.equal(changes.length, 2);
  const [, set, where] = changes[0];
  assert.match(where, /id = 3091 AND name = 'Krazy Kopz @ The Ivory Room'/);
  assert.match(where, /address = '38250 Ford Road'/);
  assert.match(where, /data_quality = 'unverified' AND source IS NULL/);
  assert.match(set, /address = '33500 Ford Rd', zip = '48185'/);
  assert.match(set, /latitude = 42\.3251228, longitude = -83\.37117/);
  assert.doesNotMatch(set, /logo_url|data_quality|is_active|is_suppressed/);
  assert.match(set, /hours_weekday = NULL/);
  const venue = { timezone: 'America/Detroit', hours: set.match(/hours = '([^']+)'/)[1] };
  const status = instant => getVenueOpenStatus(venue, new Date(instant)).state;
  assert.equal(status('2026-12-29T18:00Z'), 'open');
  assert.equal(status('2026-12-31T06:00Z'), 'closing_soon');
  assert.equal(status('2026-12-31T07:00Z'), 'closed');
  assert.equal(status('2026-12-31T18:00Z'), 'closed');
  assert.equal(status('2027-01-03T18:00Z'), 'closed');
  assert.match(changes[1][2], /id = 3651 AND name = 'Rimrock Lodge Poker Room'/);
  assert.equal(changes[1][1], "website = 'https://www.rimrocklodgemontana.com/poker'");
});
