import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  extractClockMessageText,
  resolveTournamentVenue,
  resolveTournamentTimeZone,
  formatTournamentStartTime,
  formatTournamentPrizePool,
} from '../src/lib/poker-near-me/commanderTournamentDisplay.mjs';
import { buildLocationDirectorySchema } from '../src/lib/poker-near-me/structuredData.js';
import { mapCommanderTournamentRow } from '../src/lib/poker-near-me/commanderTournamentBridge.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 35 P0: extractClockMessageText prevents React Error #31 on Commander object announcements', () => {
  assert.equal(extractClockMessageText(null), null);
  assert.equal(extractClockMessageText('   '), null);
  assert.equal(extractClockMessageText('Break in 5 minutes'), 'Break in 5 minutes');
  assert.equal(
    extractClockMessageText({
      id: 'msg-1',
      text: 'Registration closing in 5 minutes',
      type: 'announcement',
      expires_at: '2026-12-16T20:00:00Z',
    }),
    'Registration closing in 5 minutes',
  );
  assert.equal(extractClockMessageText({ message: 'Final Table Redraw' }), 'Final Table Redraw');
  assert.equal(extractClockMessageText({ id: 'msg-empty', text: '  ' }), null);

  const clockSrc = read('pages/hub/commander/tournament/[id]/clock.js');
  assert.match(clockSrc, /extractClockMessageText\(clock\?\.currentMessage\)/);
});

test('Phase 35 P0: buildLocationDirectorySchema rejects null/empty/(0,0)/out-of-range coordinates (no Null Island)', () => {
  const schema = buildLocationDirectorySchema({
    canonicalUrl: 'https://smarter.poker/hub/poker-near-me/in/nv',
    pageTitle: 'Nevada Poker Rooms',
    description: 'Live poker rooms in Nevada.',
    breadcrumbs: [{ name: 'Home', url: 'https://smarter.poker/' }],
    listName: 'Nevada Poker Rooms',
    venues: [
      { id: 1, name: 'Ungeocoded Null', city: 'Las Vegas', state: 'NV', latitude: null, longitude: null },
      { id: 2, name: 'Ungeocoded Empty', city: 'Reno', state: 'NV', latitude: '', longitude: '' },
      { id: 3, name: 'Null Island Zero', city: 'Henderson', state: 'NV', latitude: 0, longitude: 0 },
      { id: 4, name: 'Out Of Range', city: 'Sparks', state: 'NV', latitude: 120, longitude: -200 },
      { id: 5, name: 'Bellagio Poker Room', city: 'Las Vegas', state: 'NV', latitude: 36.1126, longitude: -115.1767 },
    ],
  });

  const itemList = schema['@graph'].find((n) => n['@type'] === 'ItemList');
  assert.ok(itemList, 'ItemList node must exist');
  const byName = Object.fromEntries(itemList.itemListElement.map((el) => [el.name, el.item]));

  assert.equal(byName['Ungeocoded Null'].geo, undefined);
  assert.equal(byName['Ungeocoded Empty'].geo, undefined);
  assert.equal(byName['Null Island Zero'].geo, undefined);
  assert.equal(byName['Out Of Range'].geo, undefined);
  assert.deepEqual(byName['Bellagio Poker Room'].geo, {
    '@type': 'GeoCoordinates',
    latitude: 36.1126,
    longitude: -115.1767,
  });
});

test('Phase 35 P0/P1: tournament venue resolution, state timezone fallback, and prize pool formatting', () => {
  const payload = {
    venue_id: 1828,
    poker_venues: { id: 1828, name: 'Bellagio Poker Room', state: 'NV' },
  };
  assert.deepEqual(resolveTournamentVenue(payload), {
    id: 1828,
    name: 'Bellagio Poker Room',
    state: 'NV',
    timezone: null,
  });
  assert.equal(resolveTournamentTimeZone(payload), 'America/Los_Angeles');
  const formatted = formatTournamentStartTime('2026-12-16T20:00:00Z', payload);
  assert.match(formatted, /12:00\s*PM.*P[SD]T/);
  assert.equal(formatTournamentStartTime('not-a-date', payload), 'TBD');

  // Prize pool GTD label only when guaranteed pool is displayed
  assert.equal(formatTournamentPrizePool({ actual_prizepool: 15000, guaranteed_pool: 10000 }), '$15,000');
  assert.equal(formatTournamentPrizePool({ actual_prizepool: 6000, guaranteed_pool: 10000 }), '$10,000 GTD');
  assert.equal(formatTournamentPrizePool({ actual_prizepool: 0, guaranteed_pool: 0 }), 'TBD');

  const regSrc = read('pages/hub/commander/tournament/[id]/register.js');
  assert.match(regSrc, /resolveTournamentVenue\(tournament\)/);
  assert.match(regSrc, /formatTournamentPrizePool\(tournament\)/);
  assert.match(regSrc, /const data = await res\.json\(\)\.catch\(\(\) => null\)/);
});

test('Phase 35 P1: mapCommanderTournamentRow rejects is_test_data and venues/[id] SSR includes registering + filters test rows', () => {
  const venue = { id: 1828, name: 'Bellagio', state: 'NV', timezone: 'America/Los_Angeles' };
  const baseRow = {
    id: 't-1',
    venue_id: 1828,
    name: 'Daily Deepstack',
    scheduled_start: '2026-12-20T19:00:00Z',
    buyin_amount: 100,
    buyin_fee: 20,
    status: 'registering',
  };
  assert.equal(mapCommanderTournamentRow({ ...baseRow, settings: { is_test_data: true } }, venue), null);
  assert.equal(mapCommanderTournamentRow({ ...baseRow, settings: { test_batch: 'qa-1' } }, venue), null);
  assert.ok(mapCommanderTournamentRow(baseRow, venue), 'real registering tournament must map');

  const venuePage = read('pages/hub/venues/[id].js');
  assert.match(venuePage, /'registering'/);
  assert.match(venuePage, /is_test_data !== true/);
  assert.match(venuePage, /map\(\(\{ settings: _s, \.\.\.pub \}\) => pub\)/);
});

test('Phase 35 P1/P2: intent page renders Club Commander Live, promotions drops PII & stale high hands, calendar folds ICS + HEAD, claim-venue uses external anchor', () => {
  const intentSrc = read('src/components/poker-near-me/PokerNearMeIntentPage.jsx');
  assert.match(intentSrc, /room\.commander_enabled \|\| room\.commander_venue_id/);
  assert.match(intentSrc, /'Club Commander Live'/);

  const promosSrc = read('pages/api/poker/promotions.js');
  assert.doesNotMatch(promosSrc, /\.select\('id, venue_id, hand_rank, prize_amount, player_name/);
  assert.match(promosSrc, /\.gte\('created_at', highHandCutoffIso\)/);

  const calSrc = read('pages/api/poker/calendar-feed.js');
  assert.match(calSrc, /export (?:function foldIcsLine|\{ foldIcsLine \})/);
  assert.match(calSrc, /lines\.map\(foldIcsLine\)\.join/);
  assert.match(calSrc, /if \(req\.method === 'HEAD'\) return res\.status\(200\)\.end\(\);/);
  assert.match(calSrc, /t\.commander_tournament_id \|\| null/);

  const claimSrc = read('pages/hub/poker-near-me/claim-venue.js');
  assert.match(claimSrc, /href=\{`https:\/\/commander\.smarter\.poker\$\{commanderLaunchUrl\}`\}/);
});
