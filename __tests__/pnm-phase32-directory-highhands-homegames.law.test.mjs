import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 32: venue detail renders verified Commander high hands and live clock metadata', () => {
  const venuePage = read('pages/hub/venues/[id].js');
  assert.match(venuePage, /data-testid="commander-high-hands"/);
  assert.match(venuePage, /Recent Verified High Hands/);
  assert.match(venuePage, /at\.late_reg_open/);
  assert.match(venuePage, /at\.average_stack/);
  assert.match(venuePage, /at\.tables_remaining/);
  assert.match(venuePage, /new Date\(startDate \+ 'T00:00:00Z'\)/);
});

test('Phase 32: home-games discovery and events calendar expose tournament format, starting_stack, and structure', () => {
  // 2026-12-22: discovery's core moved to discoverServer.mjs; the route answers with it.
  assert.match(read('pages/api/public/home-games/discover.js'), /await discoverHomeGames\(getSupabase, req\.query\)/);
  const discoverApi = read('src/lib/home-games/discoverServer.mjs');
  const homeGamesPage = read('pages/hub/home-games.js');
  const eventsApi = read('pages/api/poker/events-calendar.js');

  assert.match(discoverApi, /format,\s*structure,\s*starting_stack,\s*buyin_min,\s*buyin_max/);
  assert.match(discoverApi, /next_game_format:/);
  assert.match(discoverApi, /next_game_starting_stack:/);
  assert.match(discoverApi, /next_game_structure:/);
  assert.match(homeGamesPage, /venue\.next_game_format === 'tournament'/);
  assert.match(homeGamesPage, /venue\.next_game_starting_stack/);
  assert.match(eventsApi, /format,\s*starting_stack,\s*structure/);
  assert.match(eventsApi, /starting_stack:\s*hg\.starting_stack/);
  assert.match(eventsApi, /structure:\s*hg\.structure/);
});

test('Phase 32: events-calendar aligns SSR initialDateKey with America/New_York and pins mapEvents weekday filter to UTC', () => {
  const eventsPage = read('pages/hub/events-calendar.js');
  assert.match(eventsPage, /Intl\.DateTimeFormat\('en-CA',\s*\{\s*timeZone:\s*'America\/New_York'\s*\}\)\.format\(new Date\(\)\)/);
  assert.match(eventsPage, /new Date\(e\.event_date \+ 'T12:00:00Z'\)/);
  assert.doesNotMatch(eventsPage, /new Date\(e\.event_date \+ 'T12:00:00'\)/);
});
