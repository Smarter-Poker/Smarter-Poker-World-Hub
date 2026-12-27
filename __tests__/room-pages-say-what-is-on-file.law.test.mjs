/**
 * City and state room pages (2026-12-23).
 *
 * What broke:
 *  - The directory holds games, stakes and hours for most rooms, and the city
 *    and state pages printed none of it: a card was a name and a town.
 *  - Their questions were answered with sentences that fit any place: every
 *    city "typically" spread Omaha and mixed games, every state hosted
 *    tournaments (three have none on file), and every room had "real-time
 *    table counts", which the directory has never had.
 *  - City pages whose rooms are only a name and an address were offered to
 *    search engines.
 *
 * Why: locationAeo.mjs took only a count and three names, so it could not say
 * anything true about a place, and the sitemap listed every city it saw.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildLocationPaaQuestions } from '../src/lib/seo/locationAeo.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const facts = () => import('../src/lib/poker-near-me/roomFacts.mjs');
const ROOMS = [
  { id: 1, name: 'North Room', city: 'Reno', state: 'NV', venue_type: 'poker_club', games_offered: ['NLH', 'Roulette'], stakes_cash: ['1/3', '$1/$3', '2/5 No Limit Holdem'], hours_weekday: '10:00am - 2:00am', hours_weekend: '10:00am - 4:00am', has_tournaments: true },
  { id: 2, name: 'Bare Room', city: 'Elko', state: 'NV', venue_type: 'poker_club' },
];
const answers = (args) => buildLocationPaaQuestions(args).map((q) => `${q.question} ${q.answer}`).join('\n');

test('a room says its games, stakes, hours and tournaments, and nothing it does not have', async () => {
  const { roomFactLines, roomHasDetails } = await facts();
  assert.deepEqual(roomFactLines(ROOMS[0]), ['NLH', '$1/$3, $2/$5', 'Weekdays 10:00am - 2:00am, Weekends 10:00am - 4:00am', 'Runs Tournaments']);
  assert.deepEqual(roomFactLines(ROOMS[1]), []);
  assert.equal(roomHasDetails(ROOMS[1]), false);
  assert.match(read('src/components/poker-near-me/PokerNearMeLocationPage.jsx'), /roomFactLines\(venue\)\.map/);
});

test('answers come from the rooms on the page', () => {
  const reno = answers({ stateName: 'Nevada', stateCode: 'NV', city: 'Reno', venueCount: 1, topVenues: [ROOMS[0]] });
  assert.match(reno, /North Room: NLH; \$1\/\$3, \$2\/\$5/);
  assert.match(reno, /NLH At 1 Room/);
  assert.doesNotMatch(reno, /PLO|Mixed|Omaha|Roulette/, 'no game the rooms do not list');
  const elko = answers({ stateName: 'Nevada', stateCode: 'NV', city: 'Elko', venueCount: 1, topVenues: [ROOMS[1]] });
  assert.doesNotMatch(elko, /What Poker Games Are Offered/, 'a question with no data is left out');
});

test('no place is given real-time counts, or tournaments it has none of', () => {
  for (const args of [
    { stateName: 'Delaware', stateCode: 'DE', venueCount: 1, topVenues: [ROOMS[1]] },
    { stateName: 'Nevada', stateCode: 'NV', city: 'Elko', venueCount: 1, topVenues: [ROOMS[1]] },
    {},
  ]) {
    const text = answers(args);
    assert.doesNotMatch(text, /real-time|verified table counts|typically spread|host daily tournaments/i);
    assert.doesNotMatch(text, /Are Poker Tournaments Hosted/);
  }
});

test('a city with nothing on file is noindex and out of the sitemap; its room page stays', async () => {
  const { buildPokerVenueSitemapUrls } = await import('../src/lib/poker-near-me/sitemapRoutes.js');
  const paths = buildPokerVenueSitemapUrls(ROOMS).map((u) => u.path);
  assert.ok(paths.includes('/hub/poker-near-me/in/nv/reno'));
  assert.ok(!paths.includes('/hub/poker-near-me/in/nv/elko'));
  assert.ok(paths.includes('/hub/venues/2'));
  assert.match(read('src/components/poker-near-me/PokerNearMeLocationPage.jsx'), /noindex=\{directoryCount === 0 \|\| Boolean\(city && !cityPageHasDetails\(venues\)\)\}/);
});
