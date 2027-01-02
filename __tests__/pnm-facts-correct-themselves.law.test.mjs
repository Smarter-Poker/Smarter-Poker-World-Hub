/** Owner order 2027-01-02: 258 rooms said "$1/$2" with nothing behind it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isFiller, realStakes, reopenedHours, stakesFromGames } from '../src/lib/poker-near-me/realStakes.mjs';
import { correctRoomFacts } from '../src/lib/ops/pokerNearMeWatch.mjs';
import { parseCanonicalCashGame } from '../src/lib/poker-near-me/gameTaxonomy.mjs';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const game = (name, runs = 'Always') => ({ game: name, runs, canonical: parseCanonicalCashGame(name) });

test('filler is known by naming no game, and nobody else\u2019s stakes are touched', () => {
  for (const filler of [['$1/$2'], ['$1/$2', '$1/$3'], ['1/2', '2/5']]) assert.equal(isFiller(filler), true);
  for (const real of [['$1/$3 NLH'], ['$1/$2', '$2/$5 NLH'], ['1/3 No Limit Holdem'], [], null, ['$3-$20 Spread Limit Hold\'em']]) assert.equal(isFiller(real), false, JSON.stringify(real));
});

test('real stakes are the steady games first, and a spread is a spread', () => {
  assert.deepEqual(stakesFromGames([game('2/5 Pot Limit Omaha Hi'), game('2/100 Spread Limit Holdem'), game('1/3 No Limit Holdem'), game('25/50 No Limit Holdem', 'Rarely'), game('4/8 Limit Omaha 8/b', 'Weekends')]),
    ['$1/$3 NLH', '$2/$5 PLO', "$2-$100 Spread Limit Hold'em", '$4/$8 Limit Omaha 8/b']);
  assert.deepEqual(realStakes([{ id: 1, stakes_cash: ['$1/$2'] }, { id: 2, stakes_cash: ['$1/$2'] }, { id: 3, stakes_cash: ['$2/$5 NLH'] }], [{ venue_id: 1, games: [game('1/3 No Limit Holdem')] }]),
    [{ id: 1, stakes: ['$1/$3 NLH'] }, { id: 2, stakes: [] }]);
});

test('a room reopens on the day it said, and not before', () => {
  const hours = 'Listed as temporarily closed until January 14, then Mon-Wed Closed, Thu-Sun 11am-2am (call before you go)';
  assert.equal(reopenedHours(hours, Date.parse('2027-01-13T18:00:00Z')), null);
  assert.equal(reopenedHours(hours, Date.parse('2027-01-14T18:00:00Z')), 'Mon-Wed Closed, Thu-Sun 11am-2am');
  assert.equal(reopenedHours(hours.replace('January 14', 'December 28'), Date.parse('2027-01-02T18:00:00Z')), null, 'nobody reopens on a guess about the year');
  assert.equal(reopenedHours('Listed as temporarily closed (call before you go)', Date.now()), null);
});

test('the hourly pass writes only over what it read, and never trusts an empty feed', async () => {
  const rooms = [{ id: 1, hours: null, stakes_cash: ['$1/$2'] }, { id: 9, hours: null, stakes_cash: ['$2/$5 NLH'] }];
  const run = async (venues) => {
    const wrote = [];
    const from = () => ({ select: () => ({ eq: () => ({ limit: async () => ({ data: rooms, error: null }) }) }),
      update: (values) => { const seen = { values, where: [] }; const query = { then: (ok) => { wrote.push(seen); return Promise.resolve({ error: null }).then(ok); } }; for (const name of ['eq', 'contains', 'containedBy']) query[name] = (...args) => { seen.where.push([name, ...args]); return query; }; return query; } });
    const answer = await correctRoomFacts({ from }, { nowMs: Date.parse('2027-01-02T10:12:00Z'), fetchImpl: async () => ({ ok: true, json: async () => ({ venues }) }) });
    return { answer, wrote };
  };
  const full = Array.from({ length: 250 }, (_, index) => ({ venue_id: index + 1, games: [game('1/3 No Limit Holdem')] }));
  const { answer, wrote } = await run(full);
  assert.deepEqual(answer, { stakes: 1, reopened: 0 });
  assert.deepEqual(wrote[0].values, { stakes_cash: ['$1/$3 NLH'] });
  assert.ok(wrote[0].where.some(([name, field]) => name === 'containedBy' && field === 'stakes_cash'));
  assert.equal((await run([])).wrote.length, 0);
  assert.deepEqual(await correctRoomFacts(null, { nowMs: Date.parse('2027-01-02T10:30:00Z') }), { skipped: true });
  assert.match(read('pages/api/cron/critical-pager.js'), /try \{ const corrected = await correctRoomFacts\(sb\)/);
});

test('a page view waits for a person, everything a player does is sent at once', async (t) => {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  t.after(() => { delete globalThis.window; if (before) Object.defineProperty(globalThis, 'navigator', before); });
  const handlers = {};
  const sent = [];
  globalThis.window = { addEventListener: (name, run) => { handlers[name] = run; }, removeEventListener: (name) => { delete handlers[name]; }, localStorage: { getItem: () => null }, matchMedia: () => ({ matches: true }) };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { webdriver: false, sendBeacon: (_, blob) => { sent.push(blob); return true; } } });
  const { trackPnmAttribution } = await import(new URL('../src/lib/poker-near-me/attribution.js', import.meta.url).href + '?nobody-yet');
  trackPnmAttribution('page_view', { surface: 'lobby' });
  assert.equal(sent.length, 0);
  trackPnmAttribution('directions_click', {});
  assert.equal(sent.length, 1);
  handlers.pointerdown({ isTrusted: false });
  assert.equal(sent.length, 1, 'a page cannot pretend to be a hand');
  handlers.pointerdown({ isTrusted: true });
  assert.equal(sent.length, 2);
  trackPnmAttribution('page_view', { surface: 'map' });
  assert.equal(sent.length, 3, 'the same person on the next page');
});

test('the live check touches what a player touches', () => {
  const check = read('scripts/qualification/pokerNearMeLive.mjs');
  for (const words of ['The full screen controls are whole and can be tapped', 'The map says where the player is', 'A table estimate says what it rests on', 'elementFromPoint']) assert.ok(check.includes(words), words);
});

test('far from the room the phone comes first, and a tournament nobody rechecked says so', async () => {
  const area = { lat: 41.72, lng: -87.75 };
  const bar = read('src/components/poker-near-me/VenueMobileActionBar.jsx');
  const source = bar.slice(bar.indexOf('const LONG_DRIVE_MILES'), bar.indexOf('export default function')).replace('export function', 'function');
  const { milesBetween } = await import('../src/lib/poker-near-me/nearbyRooms.mjs');
  const isLongDrive = new Function('milesBetween', `${source}; return isLongDrive;`)(milesBetween);
  assert.equal(isLongDrive({ latitude: 41.69, longitude: -87.5 }, area), false);
  assert.equal(isLongDrive({ latitude: 43.04, longitude: -87.91 }, area), true);
  for (const unknown of [[{ latitude: null, longitude: null }, area], [{ latitude: 43, longitude: -87 }, null], [null, area]]) assert.equal(isLongDrive(...unknown), false);
  assert.ok(bar.indexOf('{far && hasValidPhone && callButton}') < bar.indexOf('{navLinks?.googleMaps &&'));
  const { isOldListing } = await import('../src/lib/poker-near-me/venueLastChecked.mjs');
  const now = Date.parse('2027-01-02T12:00:00Z');
  assert.deepEqual([isOldListing('2026-12-20', now), isOldListing('2026-12-01', now), isOldListing(null, now)], [false, true, true]);
});

test('a room has one button to follow it, and the page asks what was missing', () => {
  const page = read('pages/hub/venues/[id].js');
  const buttons = page.slice(page.indexOf('<RoomAnswer'), page.indexOf('data-testid="venue-stake-alert-btn"'));
  assert.match(buttons, /venue\.venue_type === 'home_game' \? \(\s*<button\s+aria-pressed=\{isFollowed\}\s+onClick=\{handleFollow\}/);
  assert.match(page, /<FoundIt venueId=\{venue\.id\} \/>/);
  assert.match(page, /data-testid="facts-checked"/);
  const route = read('pages/api/poker/search-telemetry.js');
  for (const event of ['found_it', 'not_found', 'missing']) assert.match(route, new RegExp(`'${event}'`));
});
