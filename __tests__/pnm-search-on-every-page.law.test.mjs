/**
 * Search is one tap from every Poker Near Me page, and review scores cost one
 * request. 2026-12-31: the Venues page had no visible way to open search, and
 * each visit sent 13 requests for scores almost no room has.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const TABS = read('pages/hub/poker-near-me/[pnmTab].js');
const LOBBY = read('pages/hub/poker-near-me/lobby.js');

test('the shared navigation carries a Search button that always opens a search', () => {
  const nav = read('src/components/poker-near-me/PokerNearMeFamilyNav.jsx');
  assert.match(nav, /aria-label="Search Poker Near Me"[^>]*onClick=\{openSearch\}/);
  assert.match(nav, /if \(window\.dispatchEvent\(new Event\('pnm:open-search', \{ cancelable: true \}\)\)\) setSearchOpen\(true\)/);
  assert.match(nav, /searchOpen \? <GlobalSearchOverlay isOpen/);
  for (const page of [TABS, LOBBY]) {
    assert.match(page, /const openSearch = \(event\) => \{ event\.preventDefault\(\); setShowGlobalSearch\(true\); \};/, 'a page with its own search claims the button, so two never open');
  }
});

test('review scores are one request, and the server answers it without an id list', () => {
  for (const page of [TABS, LOBBY]) {
    assert.match(page, /fetch\('\/api\/poker\/reviews\?stats_only=true'\)/);
    assert.doesNotMatch(page, /venue_ids=' \+ (?:ids|chunk)\.join/);
  }
  const api = read('pages/api/poker/reviews.js');
  assert.match(api, /if \(stats_only === 'true' && \(venue_ids \|\| !venue_id\)\)/);
  assert.match(api, /if \(ids\) ratingQuery = ratingQuery\.in\('venue_id', ids\)/);
});

test('a refreshed copy of the same room does not download its schedules again', () => {
  const page = read('pages/hub/venues/[id].js');
  assert.match(page, /var scheduleOwner = venue\?\.venue_type === 'home_game' \? venue : Boolean\(venue\);/);
  assert.match(page, /fetchGameSchedule\(\);\n  \}, \[id, scheduleOwner\]\);/);
  assert.match(page, /fetchTournamentSchedule\(\);\n  \}, \[id, scheduleOwner\]\);/);
  assert.match(page, /\}, \[nearbyKey, id\]\);/);
  assert.doesNotMatch(page, /\}, \[venue, id, locationConflict\]\);/);
});

test('a tournament card draws its buttons and its links in one typeface', () => {
  // A browser gives <button> its own font; Report Outdated and + Plan did not match.
  const card = /\n\s*\.card-link \{([^}]*)\}/.exec(read('pages/hub/daily-tournaments.js'))[1];
  assert.match(card, /font-family: inherit;/);
  assert.match(card, /font-size: [\d.]+(?:px|rem);/);
});
