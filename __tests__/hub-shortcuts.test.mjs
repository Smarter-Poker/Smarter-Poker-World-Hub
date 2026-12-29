import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  EMPTY_SHORTCUTS, MAX_PINS, accountCopy, cleanShortcuts, describePlace, isPlace, movePinUp, pagePlaceId, readShortcuts,
  countedAs, isRemembered, mergeShortcuts, placeActivity, playerPlace, roomPlace, rowHeading, rowIds, togglePin, withAnswer, withPlace, writeShortcuts,
} from '../src/lib/hub/shortcuts.mjs';
import { navigationReport } from '../src/lib/admin/hubNavigation.mjs';
import { validCount } from '../src/lib/hub/navigationCounts.mjs';
import { gamesStrip, leftClub } from '../src/lib/hub/myGames.mjs';
import { RECENT_WORLD_CARD_IDS, normalizeRecentWorldVisits, recentWorldHeading, resolveRecentWorldCardId, selectRecentWorldCards } from '../src/state/recentWorldVisits.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const JAQK = 'ec9aa5ee-d23f-4397-8c4c-36bc156cda7d';
const CLUB = 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
const page = pagePlaceId(JAQK);
const named = withPlace(EMPTY_SHORTCUTS, { id: page, name: 'Club JAQK', image: 'https://x.test/a.webp' });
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
  assert.deepEqual([rowHeading([]), rowHeading(['news']), rowHeading(mine.pins)], [null, 'rowMixed', 'rowMine']);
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
  writeShortcuts('dan', togglePin(withPlace(named, { id: other, name: 'Another Page' }), page), box);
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
  assert.match(read('src/components/hub/PinToHubButton.jsx'), /recordRecentWorldVisit\(id, userId\)/);
  assert.match(read('pages/hub/social-pages/[pageId].js'), /<PinToHubButton place=\{pagePlace\(page\)\} userId=\{user\?\.id\}/);
});

test('each blue box shows what the player chose, and a held seat still comes first', () => {
  const now = new Date(2026, 11, 25, 9, 0);
  const club = { id: CLUB, name: 'KINGS CLUB' };
  const games = { club, clubs: [club, { id: JAQK, name: 'Second' }], cashGames: 10, players: 12, nextEvent: { id: 'f', startsAt: new Date(2026, 11, 25, 13, 0).toISOString() } };
  const left = describePlace(page, named.places);
  const second = { id: 'club:' + JAQK, kind: 'club', label: 'Second', href: '/hub/club-arena/clubs/' + JAQK };
  assert.deepEqual(gamesStrip(games, now, { left }).main, { href: '/hub/social-pages/' + JAQK, title: 'Club JAQK', detail: 'Visit Page', counted: 'social-page' });
  assert.equal(gamesStrip(games, now, { left }).side.title, 'Next Event', 'the other box is untouched');
  assert.equal(gamesStrip(games, now, { left }).custom, true);
  assert.equal(gamesStrip(games, now, { left: { ...second, id: 'club:' + CLUB, label: 'KINGS CLUB' } }).main.detail, '10 Cash Games · 12 Players');
  assert.deepEqual(gamesStrip(games, now, { right: second }).side, { href: second.href, title: 'Second', detail: 'Open Your Club Lobby', counted: 'poker-club' });
  assert.equal(gamesStrip(games, now, { right: 'none' }).side, undefined);
  assert.equal(gamesStrip(null, now, { left }).main.title, 'Club JAQK', 'a chosen page does not wait for live games');
  const seated = gamesStrip({ ...games, seat: { id: 't', name: 'NLH 1/2' } }, now, { left, right: second });
  assert.deepEqual([seated.main.title, seated.side.title], ['Back To Your Table', 'Second']);
  const gone = { ...second, id: 'club:00000000-0000-4000-8000-000000000009' };
  assert.equal(gamesStrip(games, now, { left: gone }).main.title, 'KINGS CLUB', 'a club they left falls back');
  assert.equal(gamesStrip(games, now).custom, undefined);
});

test('a player and a poker room can be pinned, and only a room is remembered from a visit', () => {
  const dan = playerPlace({ id: JAQK, username: 'king fish'.replace(' ', '.'), display_name: 'Dan', avatar_url: 'https://x.test/me.png', arena_avatar_url: '/a.webp', use_avatar_as_profile_pic: true });
  const room = roomPlace({ id: 42, name: 'The Card Room', logo_url: 'https://x.test/l.png' });
  const mine = [dan, room].reduce((all, place) => togglePin(withPlace(all, place), place.id), EMPTY_SHORTCUTS);
  assert.deepEqual(mine.pins.map(id => describePlace(id, mine.places).href), ['/hub/user/king.fish', '/hub/venues/42']);
  assert.equal(describePlace(dan.id, mine.places).image, '/a.webp', 'the picture the player chose');
  for (const slug of ['a/b', '../x', '', null, 'a b']) assert.deepEqual(cleanShortcuts({ places: { [dan.id]: { name: 'x', slug } } }).places, {}, String(slug));
  assert.deepEqual([dan.id, room.id, page].map(isRemembered), [false, true, true]);
  assert.equal(resolveRecentWorldCardId('/hub/venues/42'), null, 'the room records itself');
  assert.equal(resolveRecentWorldCardId('/hub/user/dan'), 'social-media', 'a profile visit names nobody');
  assert.deepEqual(['news', page, dan.id, room.id, 'requests'].map(countedAs), ['news', 'social-page', 'player-profile', 'poker-room', 'requests']);
});

test('a place that is gone is marked, never linked, and comes back if it returns', () => {
  const gone = withAnswer(named, { found: {}, gone: [page, 'page:nope'] });
  assert.equal(describePlace(page, gone.places).gone, true);
  assert.equal(gamesStrip({ club: { id: CLUB, name: 'KINGS CLUB' }, clubs: [{ id: CLUB }] }, new Date(), { left: describePlace(page, gone.places) }).main.title, 'KINGS CLUB');
  const back = withAnswer(gone, { found: { [page]: { name: 'New Name', image: null } } });
  assert.deepEqual(back.places[page], { name: 'New Name', image: null });
  assert.equal(withAnswer(named, {}), named, 'nothing learned changes nothing');
  const card = read('src/world/HubPlaceCard.jsx');
  assert.ok(card.indexOf('if (place.gone) return <button') < card.indexOf('href: place.href'));
});

test('a pin says what is live, then what is new since the last visit', () => {
  const posts = ['2026-12-25T10:00:00Z', '2026-12-20T10:00:00Z'];
  assert.deepEqual(placeActivity({ tables: 3, posts }, '2026-12-24T00:00:00Z'), { short: '3 Live', long: '3 Tables Live' });
  assert.deepEqual(placeActivity({ tables: 0, posts }, '2026-12-24T00:00:00Z'), { short: '1 New', long: '1 New Post' });
  assert.equal(placeActivity({ tables: 0, posts }, undefined), null, 'never visited is not "new"');
  assert.equal(placeActivity({ tables: 0, posts }, '2026-12-26T00:00:00Z'), null);
  assert.equal(placeActivity(undefined, undefined), null);
});

test('the strip puts the player\'s own tournament ahead of the next event, and in front when it is close', () => {
  const now = new Date(2026, 11, 25, 12, 0);
  const at = minutes => new Date(now.getTime() + minutes * 60000).toISOString();
  const club = { id: CLUB, name: 'KINGS CLUB' };
  const games = { club, clubs: [club], live: { [CLUB]: { cashGames: 10, players: 12, unionTables: 10, nextEvent: { id: 'f', startsAt: at(300) } } } };
  const strip = (entered, boxes, more) => gamesStrip({ ...games, entered, ...more }, now, boxes);
  const later = strip({ id: 't', startsAt: at(180) });
  assert.deepEqual([later.kind, later.main.title, later.side.title, later.side.detail], ['club', 'KINGS CLUB', 'Your Tournament', 'Starts 3:00 PM']);
  const soon = strip({ id: 't', startsAt: at(12) });
  assert.deepEqual([soon.kind, soon.main.detail, soon.main.href, soon.side.title], ['tournament', 'Starts In 12 Minutes', '/hub/club-arena/tournaments/t', 'KINGS CLUB']);
  assert.equal(strip({ id: 't', startsAt: at(-3) }).main.detail, 'Starting Now');
  assert.equal(strip({ id: 't', startsAt: at(-90), live: true }).main.detail, 'Playing Now');
  const left = describePlace(page, named.places);
  assert.deepEqual([strip({ id: 't', startsAt: at(40) }, { left }).main.title, strip({ id: 't', startsAt: at(40) }, { left }).side.title], ['Club JAQK', 'Your Tournament']);
  assert.equal(strip({ id: 't', startsAt: at(10) }, { left }).main.title, 'Your Tournament');
  assert.equal(strip({ id: 't', startsAt: at(10) }, {}, { seat: { id: 's' } }).kind, 'seat');
  assert.equal(strip({ id: 't', startsAt: 'soon' }).side.title, 'Next Event');
});

test('both boxes carry their own club counts, even for shared tables', () => {
  const second = '00000000-0000-4000-8000-000000000002';
  const games = {
    club: { id: CLUB, name: 'KINGS CLUB' }, clubs: [{ id: CLUB }, { id: second }],
    live: { [CLUB]: { cashGames: 10, players: 12, unionTables: 10 }, [second]: { cashGames: 4, players: 1, unionTables: 3 } },
  };
  const right = { id: 'club:' + second, kind: 'club', label: 'Second', href: '/x' };
  const strip = gamesStrip(games, new Date(), { right });
  assert.deepEqual([strip.main.detail, strip.side.detail], ['10 Cash Games · 12 Players', '4 Cash Games · 1 Player']);
});

test('an agent sees waiting cash outs by themselves; an owner only when they choose to', () => {
  const club = { id: CLUB, name: 'KINGS CLUB' };
  const games = requests => ({ club, clubs: [club], requests });
  const now = new Date();
  assert.deepEqual(gamesStrip(games({ toMe: 2, waiting: 3, clubId: CLUB }), now).side, { href: `/hub/club-arena/clubs/${CLUB}/cashier`, title: 'Cash Out Requests', detail: '2 Waiting' });
  assert.equal(gamesStrip(games({ toMe: 0, waiting: 3, clubId: CLUB }), now).side, undefined, 'owners are not notified (Dan, 2026-10-23)');
  const right = describePlace('requests');
  assert.equal(gamesStrip(games({ toMe: 0, waiting: 3, clubId: CLUB }), now, { right }).side.detail, '3 Waiting');
  assert.equal(gamesStrip(games(null), now, { right }).side, undefined, 'a player has none to see');
});

test('no Hub file holds a pattern an older iPhone cannot read', () => {
  // One lookbehind stops the whole file from loading before iOS 16.4.
  for (const file of execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'src/world', 'src/lib/hub', 'src/hooks/useHub*', 'src/components/hub', 'src/state/recentWorldVisits.mjs'], { cwd: new URL('..', import.meta.url), encoding: 'utf8' }).split('\n').filter(name => /\.(m?js|jsx|tsx?)$/.test(name))) {
    assert.doesNotMatch(read(file), /\(\?<[=!]/, file);
  }
});

test('pins are counted by kind, and only from places and spots on the list', () => {
  assert.ok(validCount('pin', 'social-page', 'row') && validCount('pin', 'news', 'left-box') && validCount('open', 'poker-room', 'shortcuts'));
  for (const bad of [['pin', page, 'row'], ['pin', 'social-page', 'search'], ['open', 'social-page', 'card'], ['pin', 'nope', 'row']]) assert.equal(validCount(...bad), false, bad.join());
  assert.deepEqual(navigationReport([{ kind: 'pin', target: 'social-page', source: 'row', total: 3 }]).pinned, [{ name: 'A Social Page', count: 3 }]);
  assert.match(read('supabase/migrations/20261225180534_hub_navigation_counts_pins.sql'), /'tour','pin'\)/);
});

test('saving goes through the shared preference writer and refreshes the live games', () => {
  const hook = read('src/hooks/useHubShortcuts.js');
  // What saving does is run for real in hub-shortcuts-account.test.mjs.
  assert.match(hook, /await changeShortcuts\(supabase, userId, edit\)/);
  assert.doesNotMatch(hook, /saveHubPreferences|update_hub_preferences/, 'one way to save');
  assert.match(hook, /dispatchEvent\(new Event\(GAMES_STALE\)\)/);
  assert.match(read('src/hooks/useHubGames.js'), /addEventListener\(GAMES_STALE, again\)/);
  assert.match(read('src/world/WorldHub.tsx'), /dynamic\(\(\) => import\('\.\/HubShortcutsPanel'\)/);
});

test('two devices add to one account and neither wipes the other', () => {
  const has = (pins, more) => ({ ...EMPTY_SHORTCUTS, pins, ...more });
  const merged = (base, device, account) => mergeShortcuts(base, device, account);
  assert.deepEqual(merged(null, has(['news']), has(['trivia', 'training'], { left: 'news' })), has(['trivia', 'training', 'news'], { left: 'news', places: {} }), 'a new device adds, never erases');
  assert.deepEqual(merged(has(['news', 'trivia']), has(['trivia']), has(['news', 'trivia', 'training'])).pins, ['trivia', 'training'], 'a removal here stands beside a pin added there');
  assert.deepEqual(merged(has(['news']), has(['news', 'trivia']), has([])).pins, ['trivia'], 'a removal there stands beside a pin added here');
  assert.deepEqual(merged(has(['news', 'trivia']), has(['trivia', 'news']), has(['news', 'trivia'])).pins, ['trivia', 'news'], 'the order chosen here is kept');
  assert.equal(merged(has([], { right: 'none' }), has([], { right: 'none' }), has([], { right: 'news' })).right, 'news', 'an untouched box follows the account');
  assert.equal(merged(has([]), has(['news', 'trivia', 'training', 'messenger', 'tournaments'].slice(0, 1)), has(['trivia', 'training', 'messenger', 'tournaments'])).pins.length, MAX_PINS);
});

test('a choice survives a save that failed, and full storage never brings back an old one', () => {
  const box = storage();
  writeShortcuts('u', { ...EMPTY_SHORTCUTS, pins: ['news'] }, box);
  const full = { ...box, setItem: () => { throw new Error('QuotaExceededError'); } };
  writeShortcuts('u', { ...EMPTY_SHORTCUTS, pins: ['news', 'trivia'] }, full);
  assert.deepEqual(readShortcuts('u', full).pins, ['news', 'trivia']);
  writeShortcuts('u', { ...EMPTY_SHORTCUTS, pins: ['trivia'] }, box);
  assert.deepEqual(readShortcuts('u', box).pins, ['trivia']);
});

test('a club the player left is marked, and an unread answer never says so', () => {
  assert.equal(leftClub('club:' + CLUB, { clubs: [] }), true);
  for (const games of [null, {}, { clubs: [{ id: CLUB }] }]) assert.equal(leftClub('club:' + CLUB, games), false);
  assert.equal(leftClub(page, { clubs: [] }), false);
  const panel = read('src/world/HubShortcutsPanel.jsx');
  assert.match(panel, /clubs = null/);
  assert.match(panel, /const isGone = missing && \(missing\.gone \|\| \(clubs && /);
  assert.match(read('src/world/WorldHub.tsx'), /clubs=\{liveGames\?\.clubs \?\? null\}/);
});

test('an agent opens their own cash out queue; management opens the cashier', () => {
  const games = staff => ({ club: { id: CLUB, name: 'KINGS CLUB' }, clubs: [{ id: CLUB }], requests: { toMe: 1, waiting: 1, clubId: CLUB, staff } });
  assert.equal(gamesStrip(games(false)).side.href, `/hub/club-arena/agent-dashboard?club=${CLUB}&tab=cashouts`);
  assert.equal(gamesStrip(games(true)).side.href, `/hub/club-arena/clubs/${CLUB}/cashier`);
});

test('a tournament bagged for another day is kept but never leads', () => {
  const strip = gamesStrip({ club: { id: CLUB, name: 'KINGS CLUB' }, entered: { id: 't', startsAt: '2026-12-20T10:00:00Z', live: false, bagged: true } });
  assert.deepEqual([strip.kind, strip.side.title, strip.side.detail], ['club', 'Your Tournament', 'Chips Bagged For The Next Day']);
});

test('the strip speaks the chosen language, with that language\'s clock and numbers', async () => {
  const { loadTranslation } = await import('../src/lib/hub/display.mjs');
  const now = new Date(2026, 11, 25, 12, 0);
  const games = { club: { id: CLUB, name: 'KINGS CLUB' }, live: { [CLUB]: { cashGames: 14, players: 1, unionTables: 14, nextEvent: { id: 'f', startsAt: new Date(2026, 11, 25, 19, 30) } } } };
  const english = JSON.stringify(gamesStrip(games, now));
  for (const language of ['es', 'pt', 'fr', 'de']) {
    const words = await loadTranslation(language);
    const { main, side } = gamesStrip(games, now, { words, language });
    assert.match(side.detail, /^19:30$/, language);
    for (const text of [main.detail, side.title]) assert.doesNotMatch(text, /Tables|Seat|Open|Next|undefined|\{\d\}/, language + ': ' + text);
    assert.notEqual(JSON.stringify({ main, side }), english);
  }
});

test('a count of one is said as one, in every language', async () => {
  const { loadTranslation } = await import('../src/lib/hub/display.mjs');
  const one = { club: { id: CLUB, name: 'KINGS CLUB' }, live: { [CLUB]: { cashGames: 1, players: 1, unionTables: 1 } } };
  const said = { es: ['1 jugador', '1 nueva'], pt: ['1 jogador', '1 novo'], fr: ['1 joueur', '1 nouveau'], de: ['1 Spieler', '1 neu'] };
  for (const [language, [player, fresh]] of Object.entries(said)) {
    const words = await loadTranslation(language);
    assert.ok(gamesStrip(one, new Date(), { words, language }).main.detail.endsWith(player), language);
    assert.equal(placeActivity({ posts: ['2026-12-25T10:00:00Z'] }, '2026-12-24T00:00:00Z', words).short, fresh, language);
  }
});

test('the row heading and its button are phrases, never English left in the code', async () => {
  const { WORDS } = await import('../src/lib/hub/words.mjs');
  const headings = [[['news'], []], [['news'], ['news']], [['news', 'trivia'], ['news']]].map(([cards, recent]) => recentWorldHeading(cards, recent));
  assert.deepEqual(headings.map(name => WORDS[name]), ['Start Here', 'Recently Visited', 'Recent And Suggested']);
  assert.match(read('src/world/WorldHub.tsx'), /phrase\(words, rowHeading\(shortcuts\.pins\) \?\? suggestedHeading\)/);
  assert.match(read('src/world/WorldHub.tsx'), /editLabel=\{phrase\(words, 'cutTitle'\)\}/);
  assert.match(read('src/world/RecentWorldCards.jsx'), /aria-label=\{editLabel\}/);
  // The buttons around the cards: no label or button text is written in one language.
  for (const file of ['src/world/HubTools.jsx', 'src/world/HubCardGrid.jsx', 'src/world/HubShortcutsPanel.jsx']) {
    assert.doesNotMatch(read(file), /(?:aria-label|title|placeholder)="|>\s*[A-Z][a-z]+ [A-Z][A-Za-z ]+\s*</, file);
  }
});

test('reading the same pins again never moves the reader', () => {
  const panel = read('src/world/HubShortcutsPanel.jsx');
  assert.match(panel, /if \(shown\.current === order\) return;/);
  assert.doesNotMatch(panel, /\.focus\(\)/, 'focus never scrolls the page');
});

test('a long name in the second box can never take more than half of the strip', () => {
  assert.match(read('src/world/HubGames.module.css'), /grid-auto-columns: fit-content\(50%\)/);
});

test('room pins keep their complete name and refresh an old photo to the venue logo', () => {
  const name = 'Rivers Casino and Poker Room at the Waterfront in the Entertainment District';
  const room = roomPlace({ id: 42, name, logo_url: '/logo.webp', profile_photo_url: '/photo.webp' });
  const old = withPlace(EMPTY_SHORTCUTS, { ...room, name: 'Rivers', image: '/photo.webp' });
  const saved = cleanShortcuts(withAnswer(old, { found: { [room.id]: room } }));
  assert.equal(saved.places[room.id].name, name);
  assert.equal(saved.places[room.id].image, '/logo.webp');
  assert.match(roomPlace({ id: 1823, name }).image, /plates\/1823\.webp$/);
  const css = read('src/world/HubPlaceCard.module.css');
  assert.doesNotMatch(css, /line-clamp|ellipsis|overflow-wrap: anywhere/);
  assert.match(css, /\.card\s*\{[^}]*height: 100%/);
  assert.doesNotMatch(css, /border-image:.*\/cards\//);
  const rail = read('src/world/WorldHubLayout.module.css');
  assert.match(rail, /\.recentCards > li > :is\(a, button\)::after\s*\{[^}]*inset: 0;[^}]*pointer-events: none;[^}]*border: 3px solid transparent;[^}]*border-image: url\('\/images\/smarterdesign\/chrome-row\.webp'\) 13 \/ 3px stretch/);
  assert.match(read('src/world/WorldHubLayout.module.css'), /\.recentCards > li\s*\{[^}]*aspect-ratio: 2 \/ 3/);
});
