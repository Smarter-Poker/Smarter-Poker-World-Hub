import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  EMPTY_SHORTCUTS, MAX_PINS, accountCopy, cleanShortcuts, describePlace, isPlace, movePinUp, pagePlaceId, readShortcuts,
  rowHeading, rowIds, togglePin, withPlace, writeShortcuts,
} from '../src/lib/hub/shortcuts.mjs';
import { gamesStrip } from '../src/lib/hub/myGames.mjs';
import { RECENT_WORLD_CARD_IDS, normalizeRecentWorldVisits, resolveRecentWorldCardId, selectRecentWorldCards } from '../src/state/recentWorldVisits.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const JAQK = 'ec9aa5ee-d23f-4397-8c4c-36bc156cda7d';
const CLUB = 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
const page = pagePlaceId(JAQK);
const named = withPlace(EMPTY_SHORTCUTS, page, 'Club JAQK', 'https://x.test/a.webp');
const storage = () => { const data = new Map(); return { data, getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }; };

test('a social page can be pinned to the row and opens at its own address', () => {
  const mine = togglePin(named, page);
  assert.deepEqual(mine.pins, [page]);
  assert.deepEqual(describePlace(page, mine.places), { id: page, kind: 'page', label: 'Club JAQK', image: 'https://x.test/a.webp', href: '/hub/social-pages/' + JAQK });
  assert.deepEqual(togglePin(mine, page).pins, []);
  assert.deepEqual(rowIds(mine.pins, ['news', 'training', 'trivia', 'poker-tools']), [page, 'news', 'training', 'trivia']);
  assert.deepEqual(['news', 'training'].map(id => describePlace(id).kind), ['feature', 'feature']);
});

test('the row holds four pins, keeps their order and says what it is', () => {
  let mine = EMPTY_SHORTCUTS;
  for (const id of ['news', 'training', 'trivia', 'tournaments', 'messenger']) mine = togglePin(mine, id);
  assert.deepEqual(mine.pins, ['news', 'training', 'trivia', 'tournaments']);
  assert.equal(mine.pins.length, MAX_PINS);
  assert.deepEqual(movePinUp(mine, 'trivia').pins, ['news', 'trivia', 'training', 'tournaments']);
  assert.equal(movePinUp(mine, 'news'), mine);
  assert.deepEqual([rowHeading([], 'Start Here'), rowHeading(['news'], 'x'), rowHeading(mine.pins, 'x')], ['Start Here', 'Shortcuts And Recent', 'My Shortcuts']);
  for (const id of RECENT_WORLD_CARD_IDS) if (id !== 'club-commander') assert.ok(isPlace(id), id);
});

test('damaged or hostile saved choices never become a link', () => {
  for (const bad of [null, 'x', [], 7]) assert.equal(cleanShortcuts(bad), EMPTY_SHORTCUTS);
  const evil = cleanShortcuts({
    left: 'https://evil.test', right: 'page:../../evil', pins: ['//evil.test', 'page:' + JAQK, { href: 'x' }, '__proto__', 'news', 'news'],
    places: { [page]: { name: '  Club   JAQK ', image: 'javascript:alert(1)' }, 'page:nope': { name: 'x' } },
  });
  assert.deepEqual(evil, { left: 'auto', right: 'auto', pins: [page, 'news'], places: { [page]: { name: 'Club JAQK', image: null } } });
  assert.deepEqual(cleanShortcuts({ pins: [page] }).pins, [], 'a page without a name is not shown');
  assert.equal(cleanShortcuts({ places: { [page]: { name: 'x', image: '//evil.test/a.png' } } }).places[page].image, null);
});

test('choices belong to one account and the account copy never holds the pages visited', () => {
  const box = storage();
  const other = pagePlaceId('00000000-0000-4000-8000-000000000001');
  writeShortcuts('dan', togglePin(withPlace(named, other, 'Another Page'), page), box);
  assert.deepEqual(readShortcuts('dan', box).pins, [page]);
  assert.equal(readShortcuts('someone-else', box), EMPTY_SHORTCUTS);
  assert.equal(readShortcuts(null, box), EMPTY_SHORTCUTS);
  assert.ok(readShortcuts('dan', box).places[other]);
  assert.deepEqual(Object.keys(accountCopy(readShortcuts('dan', box)).places), [page]);
});

test('a visited social page is remembered by name, in place of Social Media', () => {
  assert.equal(resolveRecentWorldCardId('/hub/social-pages/club-jaqk-louisville'), null, 'the page records itself');
  assert.equal(resolveRecentWorldCardId('/hub/social-pages'), 'social-media');
  assert.equal(resolveRecentWorldCardId('/hub/social-pages/create'), 'social-media');
  assert.equal(resolveRecentWorldCardId('/hub/social-pages/x/manage'), 'social-media');
  assert.deepEqual(normalizeRecentWorldVisits([page, 'page:nope', 'news']), [page, 'news']);
  assert.equal(selectRecentWorldCards([page], [...RECENT_WORLD_CARD_IDS, page])[0], page);
  assert.ok(!selectRecentWorldCards([page]).includes(page), 'without a name it is not shown');
  assert.match(read('src/components/social/PinToHubButton.jsx'), /recordRecentWorldVisit\(id, userId\)/);
  assert.match(read('pages/hub/social-pages/[pageId].js'), /<PinToHubButton page=\{page\} userId=\{user\?\.id\}/);
});

test('each blue box shows what the player chose, and a held seat still comes first', () => {
  const now = new Date(2026, 11, 25, 9, 0);
  const club = { id: CLUB, name: 'KINGS CLUB' };
  const games = { club, clubs: [club, { id: JAQK, name: 'Second' }], tables: 10, seats: 12, freeBuy: { id: 'f', startsAt: new Date(2026, 11, 25, 13, 0).toISOString() } };
  const left = describePlace(page, named.places);
  const second = { id: 'club:' + JAQK, kind: 'club', label: 'Second', href: '/hub/club-arena/clubs/' + JAQK };
  assert.deepEqual(gamesStrip(games, now, { left }).main, { href: '/hub/social-pages/' + JAQK, title: 'Club JAQK', detail: 'Visit Page' });
  assert.equal(gamesStrip(games, now, { left }).side.title, 'Next Free Buy', 'the other box is untouched');
  assert.equal(gamesStrip(games, now, { left }).custom, true);
  assert.equal(gamesStrip(games, now, { left: { ...second, id: 'club:' + CLUB, label: 'KINGS CLUB' } }).main.detail, '10 Tables · 12 Open Seats');
  assert.deepEqual(gamesStrip(games, now, { right: second }).side, { href: second.href, title: 'Second', detail: 'Open Your Club Lobby' });
  assert.equal(gamesStrip(games, now, { right: 'none' }).side, undefined);
  assert.equal(gamesStrip(null, now, { left }).main.title, 'Club JAQK', 'a chosen page does not wait for live games');
  const seated = gamesStrip({ ...games, seat: { id: 't', name: 'NLH 1/2' } }, now, { left, right: second });
  assert.deepEqual([seated.main.title, seated.side.title], ['Back To Your Table', 'Second']);
  const gone = { ...second, id: 'club:00000000-0000-4000-8000-000000000009' };
  assert.equal(gamesStrip(games, now, { left: gone }).main.title, 'KINGS CLUB', 'a club they left falls back');
  assert.equal(gamesStrip(games, now).custom, undefined);
});

test('saving goes through the shared preference writer and refreshes the live games', () => {
  const hook = read('src/hooks/useHubShortcuts.js');
  assert.match(hook, /saveHubPreferences\(supabase, userId, \{ shortcuts: accountCopy\(next\) \}\)/);
  assert.match(hook, /dispatchEvent\(new Event\(GAMES_STALE\)\)/);
  assert.match(read('src/hooks/useHubGames.js'), /addEventListener\(GAMES_STALE, again\)/);
  assert.match(read('src/world/WorldHub.tsx'), /dynamic\(\(\) => import\('\.\/HubShortcutsPanel'\)/);
});
