/**
 * LAW: a search-intent landing page exists only with real content, and the
 * page, the sitemap and every link agree on which ones exist (PNM search
 * visibility, 2026-12-01; src/lib/poker-near-me/intentPages.mjs).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  INTENT_GAMES,
  MIN_GAME_ROOMS,
  MIN_STATE_TOURNAMENTS,
  MIN_CITY_TOURNAMENTS,
  gameIntentInventory,
  roomsForGame,
  tournamentIntentInventory,
  tournamentsForIntent,
  tournamentPageQualifies,
  isBudgetTournament,
  gamePageTitle,
  tournamentPageTitle,
} from '../src/lib/poker-near-me/intentPages.mjs';
import { buildPokerVenueSitemapUrls } from '../src/lib/poker-near-me/sitemapRoutes.js';
import { buildIntentPageSchema } from '../src/lib/poker-near-me/intentPageSchema.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const PAGE_FILES = [
  'pages/hub/poker-near-me/in/[state]/games/[game].js',
  'pages/hub/poker-near-me/in/[state]/tournaments/[intent].js',
  'pages/hub/poker-near-me/in/[state]/[city]/[when].js',
];

function room(id, state, games, extra = {}) {
  return { id, name: `Room ${id}`, state, city: 'Austin', venue_type: 'card_room', games_offered: games, is_active: true, ...extra };
}

test('a game page needs at least MIN_GAME_ROOMS listed rooms with that game', () => {
  const plo = INTENT_GAMES.find((g) => g.slug === 'plo');
  const venues = [
    room(1, 'TX', ['NLH', 'PLO']), room(2, 'TX', ['PLO']), room(3, 'TX', ['PLO']),
    room(4, 'TX', ['PLO'], { is_active: false }), room(5, 'TX', ['PLO'], { venue_type: 'series' }),
    room(6, 'NV', ['PLO']), room(7, 'NV', ['PLO']),
  ];
  assert.equal(MIN_GAME_ROOMS, 3);
  assert.equal(roomsForGame(venues, 'TX', plo).length, 3, 'inactive rooms and non-rooms do not count');
  const inventory = gameIntentInventory(venues);
  assert.deepEqual(inventory.map((e) => e.path), ['/hub/poker-near-me/in/tx/games/plo'], 'Nevada has two rooms: no page');
  // The sitemap lists exactly the pages the inventory says exist.
  const sitemapPaths = buildPokerVenueSitemapUrls(venues).map((u) => u.path).filter((p) => p.includes('/games/'));
  assert.deepEqual(sitemapPaths, ['/hub/poker-near-me/in/tx/games/plo']);
});

function row(i, extra = {}) {
  return { venue_id: 100 + (i % 3), venue_name: `Room ${i % 3}`, tournament_name: `Event ${i}`, event_date: '2026-12-05', start_time: `${1 + i}:00 PM`, buy_in: 60, city: 'Tampa', state: 'FL', ...extra };
}

test('tournament pages need real tournaments: a floor, a room spread, and a real buy-in for under-100', () => {
  assert.equal(isBudgetTournament({ buy_in: 100 }), true);
  assert.equal(isBudgetTournament({ buy_in: 0 }), false, 'a zero is not a stored buy-in');
  assert.equal(isBudgetTournament({ buy_in: null }), false);
  assert.equal(isBudgetTournament({ buy_in: 101 }), false);

  const dates = ['2026-12-05'];
  const rows = Array.from({ length: MIN_STATE_TOURNAMENTS }, (_, i) => row(i));
  const picked = tournamentsForIntent(rows, { state: 'FL', intent: 'under-100', dates });
  assert.equal(picked.length, MIN_STATE_TOURNAMENTS);
  assert.equal(tournamentPageQualifies(picked), true);
  assert.equal(tournamentPageQualifies(picked.slice(0, MIN_STATE_TOURNAMENTS - 1)), false);
  const oneRoom = rows.map((r) => ({ ...r, venue_id: 100, venue_name: 'Room 0' }));
  assert.equal(tournamentPageQualifies(tournamentsForIntent(oneRoom, { state: 'FL', intent: 'under-100', dates })), false, 'one room is a venue page, not a state page');
  // Duplicates of the same tournament count once.
  assert.equal(tournamentsForIntent([...rows, ...rows], { state: 'FL', intent: 'under-100', dates }).length, MIN_STATE_TOURNAMENTS);
  // Rows outside the window, the state or the buy-in never count.
  const strays = [row(1, { event_date: '2026-12-20' }), row(2, { state: 'GA' }), row(3, { buy_in: 250 })];
  assert.equal(tournamentsForIntent(strays, { state: 'FL', intent: 'under-100', dates }).length, 0);

  const inventory = tournamentIntentInventory(rows, { budgetDates: dates, weekendDates: dates });
  assert.deepEqual(inventory.map((e) => e.path).sort(), [
    '/hub/poker-near-me/in/fl/tampa/this-week',
    '/hub/poker-near-me/in/fl/tampa/this-weekend',
    '/hub/poker-near-me/in/fl/tournaments/this-week',
    '/hub/poker-near-me/in/fl/tournaments/this-weekend',
    '/hub/poker-near-me/in/fl/tournaments/under-100',
  ]);
  assert.equal(MIN_CITY_TOURNAMENTS, 5);
});

test('every intent page answers 404 below its floor and serves its own canonical', () => {
  assert.equal(PAGE_FILES.length, 3);
  for (const file of PAGE_FILES) {
    const src = read(file);
    assert.match(src, /notFound: true/, `${file} must 404 when it has nothing to show`);
    assert.match(src, /getServerSideProps/, `${file} must be server rendered`);
    assert.match(src, /redirect: \{ destination: canonicalPath, permanent: true \}/, `${file} must redirect non-canonical spellings`);
    assert.match(src, /res\.statusCode = 503/, `${file} must not 404 a page whose data could not be read`);
  }
});

test('titles say what people search for, in Title Case, with no em dash', () => {
  const plo = INTENT_GAMES.find((g) => g.slug === 'plo');
  assert.equal(gamePageTitle(plo, 'Texas'), 'PLO Games In Texas');
  assert.equal(tournamentPageTitle('under-100', 'Florida'), 'Daily Poker Tournaments Under $100 In Florida');
  assert.equal(tournamentPageTitle('this-week', 'Chicago'), 'Poker Tournaments This Week In Chicago');
  assert.equal(tournamentPageTitle('this-weekend', 'Las Vegas'), 'Poker Tournaments This Weekend In Las Vegas');
  const sources = [...PAGE_FILES, 'src/components/poker-near-me/PokerNearMeIntentPage.jsx', 'src/lib/poker-near-me/intentPages.mjs', 'src/lib/poker-near-me/intentPagesServer.mjs'];
  assert.equal(sources.length, 6);
  for (const file of sources) {
    assert.doesNotMatch(read(file), /—/, `${file} must not carry an em dash`);
    assert.doesNotMatch(read(file), /href[=:]\s*[{'"`]*\/hub\/poker-near-me['"`]/, `${file} must not link the redirecting /hub/poker-near-me`);
  }
});

test('intent page JSON-LD lists the page rooms or events and nothing else', () => {
  const schema = buildIntentPageSchema({
    title: 'Poker Tournaments This Weekend In Tampa',
    description: 'x',
    canonical: '/hub/poker-near-me/in/fl/tampa/this-weekend',
    breadcrumbs: [{ name: 'Poker Near Me', href: '/hub/poker-near-me/lobby' }],
    tournaments: [row(1, { venue_timezone: 'America/New_York' }), row(2, { buy_in: null })],
  });
  const list = schema['@graph'].find((n) => n['@type'] === 'ItemList');
  assert.equal(list.itemListElement.length, 2);
  assert.equal(list.itemListElement[0].item.startDate, '2026-12-05T14:00:00-05:00');
  assert.equal(list.itemListElement[1].item.offers, undefined);
  const page = schema['@graph'].find((n) => n['@type'] === 'CollectionPage');
  assert.equal(page.url, 'https://smarter.poker/hub/poker-near-me/in/fl/tampa/this-weekend');
});

test('thin schedules stay non-indexable 404s without loading a second router', async () => {
  const { sparseIntentResponse } = await import('../src/lib/poker-near-me/intentPagesServer.mjs');
  const headers = {};
  const res = { setHeader: (name, value) => { headers[name] = value; } };
  const state = { name: 'Illinois', code: 'IL', slug: 'il' };
  assert.deepEqual(sparseIntentResponse(res, state), { props: { state, sparse: true } });
  assert.equal(res.statusCode, 404);
  assert.match(headers['X-Robots-Tag'], /noindex/);
  assert.match(headers['Cache-Control'], /no-store/);
  for (const file of PAGE_FILES) {
    assert.match(read(file), /return sparseIntentResponse\(res, state\)/);
    assert.match(read(file), /if \(sparse\) return <SparseIntentPage state=\{state\}/);
  }
});
