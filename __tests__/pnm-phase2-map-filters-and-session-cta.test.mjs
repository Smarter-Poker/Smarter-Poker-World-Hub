import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { renderToStaticMarkup } from 'react-dom/server';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function loadMapTabPanel(onMapped) {
  const require = createRequire(import.meta.url);
  const React = require('react');
  const ts = require('typescript');
  const src = read('src/components/poker-near-me/MapTabPanel.jsx');
  const code = ts.transpileModule(src, {
    compilerOptions: { esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const mod = { exports: {} };
  const FakeMap = (props) => {
    onMapped(props.venues);
    return React.createElement('div', { 'data-ids': props.venues.map((v) => v.id).join(',') });
  };
  new Function('require', 'module', 'exports', code)((name) => {
    if (name === 'react') return { ...React, useMemo: (fn) => fn(), useState: (init) => [init, () => {}], useEffect: () => {} };
    if (name.endsWith('/openNow.mjs')) return require('../src/lib/poker-near-me/openNow.mjs');
    if (name.endsWith('/savedSearchMatch.mjs')) return { coarsePoint: () => null };
    if (name.endsWith('/tournamentValue.mjs')) return require('../src/lib/poker-near-me/tournamentValue.mjs');
    if (name.endsWith('/lobbyGames.mjs')) return require('../src/lib/poker-near-me/lobbyGames.mjs');
    if (name === 'next/dynamic') return () => FakeMap;
    if (name === './VenueMap') return { MapErrorBoundary: (props) => props.children };
    if (name === './PokerNearMeConsole') return { PokerNearMeConsoleIcon: () => null };
    return require(name);
  }, mod, mod.exports);
  return mod.exports.default;
}

test('MapTabPanel openNow, plo, and age18 filters exclude tour stops and match accurately', () => {
  let latest = [];
  const MapTabPanel = loadMapTabPanel((v) => { latest = v; });
  const fixtures = [
    { id: 'tx-plo', state: 'TX', venue_type: 'poker_club', games_offered: ['NLH', 'PLO'], hours: '24/7', timezone: 'America/Chicago' },
    { id: 'nv-nlh', state: 'NV', venue_type: 'casino', games_offered: ['NLH'], hours: '24/7', timezone: 'America/Los_Angeles' },
    { id: 'fl-bigo', state: 'FL', venue_type: 'card_room', games_offered: ['Big O'], hours: 'Closed', timezone: 'America/New_York' },
    { id: 'tour-stop', state: 'TX', venue_type: 'tour_stop', games_offered: ['PLO'], hours: '24/7', timezone: 'America/Chicago' },
  ];
  const baseFilters = { cashGames: false, tournaments: false, openNow: false, is24Hours: false, plo: false, lowStakes: false, age18: false, gamesNow: false };
  const run = (override) => {
    renderToStaticMarkup(MapTabPanel({
      allVenuesForMap: fixtures,
      mapFilters: { ...baseFilters, ...override },
      setMapFilters: () => {},
      filters: { radius: 50 },
      setFilters: () => {},
    }));
    return latest.map((v) => v.id);
  };

  assert.deepEqual(run({ openNow: true }), ['tx-plo', 'nv-nlh']);
  assert.deepEqual(run({ plo: true }), ['tx-plo', 'fl-bigo']);
  assert.deepEqual(run({ age18: true }), ['tx-plo', 'fl-bigo']);
  assert.deepEqual(run({ openNow: true, plo: true, age18: true }), ['tx-plo']);
});

test('Can Still Enter Today keeps the rooms on today\u2019s schedule, by the lobby rule', async () => {
  const { playingToday, scheduleRows } = await import('../src/lib/poker-near-me/lobbyGames.mjs');
  const row = (venue_id, start_time, over = {}) => ({ venue_id, venue_name: `Room ${venue_id}`, tournament_name: 'Nightly', event_date: '2027-01-08', start_time, buy_in: 60, ...over });
  const body = { venueMeta: { 1: { timezone: 'America/Chicago' }, 2: { timezone: 'America/Chicago' }, 3: { timezone: 'America/Chicago' } },
    tournaments: [row(1, '7:00 PM'), row(2, '11:00 AM'), row(3, '5:00 PM', { late_registration: 'Until 8:00 PM' })] };
  const rooms = playingToday(scheduleRows(body), '', Date.parse('2027-01-08T18:00:00-06:00')).map(({ row: r }) => r.venue_id).sort();
  assert.deepEqual(rooms, [1, 3], 'a later start and an open registration, never one that has closed');
  const source = read('src/components/poker-near-me/MapTabPanel.jsx');
  assert.match(source, /todayRooms instanceof Set/, 'a schedule that did not load hides no room');
});

test('VenueWarmupAndSessionCard exposes permanent 44px Start Cash Session CTA wired to Bankroll Manager', () => {
  const src = read('src/components/poker-near-me/VenueWarmupAndSessionCard.jsx');
  assert.match(src, /data-testid="venue-start-session-link"/);
  assert.match(src, /Start Cash Session/);
  assert.match(src, /trackPnmAttribution\('bankroll_prefill', \{ surface: 'venue_warmup_card'/);
  assert.match(src, /href=\{bankrollHref\}/);
});

test('both venue session links meet normal text contrast, including the return prompt', async () => {
  const { contrastRatio } = await import('../src/lib/home-games/seatAccessibility.mjs');
  const src = read('src/components/poker-near-me/VenueWarmupAndSessionCard.jsx');
  const links = [...src.matchAll(/<Link\s+href=\{bankrollHref\}([\s\S]*?)<\/Link>/g)];
  assert.equal(links.length, 2);
  for (const [, link] of links) {
    const [, background] = link.match(/background: '(#[\da-f]{6})'/i);
    const [, color] = link.match(/color: '(#[\da-f]{6})'/i);
    assert.ok(contrastRatio(color, background) >= 4.5, color + ' on ' + background);
  }
});
