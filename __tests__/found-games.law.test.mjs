// LAW: a public game a person found is checked, credited, re-read by itself and never
// exposes a private host (2027-01-01).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { foundGame, addFoundGame, confirmLeagueNights, LEAGUE_OFFICES, LEAGUE_SCHEDULES, onSchedule, ORGANIZER_LOGOS, organizerLogo, publicGameFigures, recheckFoundGames, scheduleNights, stillAdvertised, usPhone } from '../src/lib/home-games/foundGames.mjs';
import { publicFilters, publicGamesInTown, publicImports, refreshSource, sourceFailure } from '../src/lib/home-games/importServer.mjs';
import { milesToTown, publicGameTowns } from '../src/lib/home-games/geoDirectoryServer.mjs';
import { sourceHealth } from '../src/lib/home-games/discoveryCoverage.mjs';
import { weekRows } from '../src/lib/dailyDigest/homeGames.mjs';
import { queueGameInvitations } from '../src/lib/growth/claimInvitations.server.mjs';
import { hasCommercialProspectPageSignals, isMeetupTopicPage, isPokerNewsDesk, runsAGame } from '../src/lib/growth/pokerLeadEngine.mjs';
import { problems } from './home-game-migrations-meet-the-applier-laws.law.test.mjs';
import { liveNames } from './home-game-migrations-pass-the-live-table-guard.law.test.mjs';
import { lintMigration } from '../scripts/ci/migration-security-lint.mjs';

const ACTOR = '11111111-1111-4111-8111-111111111111';
const NOW = new Date('2027-01-01T12:00:00Z');
const bar = (over = {}) => ({ kind: 'bar_league', organizer: 'Free Poker Network', venue_name: 'Demma’s Bar & Grill', city: 'Oak Lawn', state: 'IL', timezone: 'America/Chicago',
  day: 'Friday', time: '19:00', rate: 'weekly', cost: 'Free', url: 'https://league.example/venues/demmas?utm=1', phone: '(708) 555-0142', email: 'Info@League.example',
  contact_url: 'https://league.example/contact', contact_proof: 'https://league.example/venues/demmas', ...over });
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('a found bar game becomes one plain listing with its organizer kept beside it', () => {
  const { source, contact, listing } = foundGame(bar(), ACTOR, NOW);
  assert.equal(listing.name, "Free Poker Network At Demma's Bar & Grill, Friday 7:00 PM");
  assert.deepEqual([listing.frequency, listing.stakes, listing.state], ['weekly', 'Free', 'IL']);
  assert.equal(source.url, 'https://league.example/venues/demmas', 'no query travels into the registry');
  const page = (url) => foundGame(bar({ url }), ACTOR, NOW).source.url;
  assert.equal(page('https://league.example/venue.php?venueId=875'), 'https://league.example/venue.php?venueId=875', 'a league page number stays');
  for (const query of ['?token=abc', '?venueId=875&key=x', '?id=abcdefghijkl', '?email=a']) assert.equal(page('https://league.example/v' + query), 'https://league.example/v', query);
  assert.equal(source.read_by, 'person');
  assert.deepEqual([contact.phone, contact.email, contact.checked_on], ['+17085550142', 'info@league.example', '2027-01-01']);
  assert.equal(foundGame(bar({ cost: null, phone: '', email: '' }), ACTOR, new Date('2027-05-01')).listing.fingerprint, listing.fingerprint, 'the same night is the same game later');
  assert.equal(foundGame(bar({ organizer: 'American Legion Post 21', venue_name: 'American Legion Post 21 (Bath)' }), ACTOR, NOW).listing.name, 'American Legion Post 21 Poker, Friday 7:00 PM');
  const monthly = foundGame(bar({ rate: 'monthly', which_week: '2nd' }), ACTOR, NOW).listing;
  assert.equal(monthly.name, "Free Poker Network At Demma's Bar & Grill, 2nd Friday 7:00 PM");
  assert.notEqual(monthly.fingerprint, listing.fingerprint);
  assert.match(foundGame(bar({ rate: 'monthly', which_week: '1st and last' }), ACTOR, NOW).listing.name, /, 1st And Last Friday 7:00 PM$/);
  assert.match(foundGame(bar({ rate: 'monthly', which_week: 'most' }), ACTOR, NOW).error, /Write The Week/);
  assert.notEqual(foundGame(bar({ day: 'Monday' }), ACTOR, NOW).listing.fingerprint, listing.fingerprint);
});

test('a private host is reached through their public page only', () => {
  const home = bar({ kind: 'home_group', organizer: 'Naperville Poker Club', venue_name: '', url: 'https://www.meetup.com/naperville-poker/', contact_url: null, day: null, time: null, rate: null });
  assert.match(foundGame(home, ACTOR, NOW).error, /Public Page Only/);
  assert.match(foundGame({ ...home, email: null }, ACTOR, NOW).error, /Public Page Only/);
  const made = foundGame({ ...home, email: null, phone: null }, ACTOR, NOW);
  assert.deepEqual([made.contact.phone, made.contact.email, made.contact.contact_url], [null, null, 'https://www.meetup.com/naperville-poker/']);
  assert.match(read('supabase/migrations/20270101103000_public_games_found_by_a_person.sql'), /kind <> 'home_group' OR \(phone IS NULL AND email IS NULL\)/, 'and the database refuses it too');
});

test('a bar whose page names no phone is reached through its league\'s own office, and nothing else is', () => {
  const bare = { phone: null, email: null };
  const fpn = foundGame(bar(bare), ACTOR, NOW).contact;
  assert.deepEqual([fpn.phone, fpn.proof_url], ['+17012939400', 'https://freepokernetwork.com/contact'], 'and the proof is the page that prints it');
  assert.equal(foundGame(bar({ ...bare, organizer: 'Rock N Roll (RnR) Poker League' }), ACTOR, NOW).contact.email, 'info@rnrpokerleague.com');
  assert.equal(foundGame(bar(), ACTOR, NOW).contact.phone, '+17085550142', "the bar's own number is never replaced");
  assert.equal(foundGame(bar({ phone: null }), ACTOR, NOW).contact.phone, null, 'nor mixed with one of its own');
  assert.equal(foundGame(bar({ ...bare, organizer: 'Another League' }), ACTOR, NOW).contact.phone, null);
  assert.equal(foundGame(bar({ ...bare, kind: 'home_group' }), ACTOR, NOW).contact.phone, null, 'a private host never gets one');
  for (const { phone, email, page } of Object.values(LEAGUE_OFFICES)) {
    assert.equal(usPhone(phone), phone); assert.match(page, /^https:\/\/.*contact/); if (email) assert.match(email, /^[^@\s]+@[^@\s]+\.[a-z]+$/);
  }
});

test('the daily email says how many public nights are listed, reachable and about to end', async () => {
  const counts = [751, 459, 275]; const asked = [];
  const db = { from: () => { const mine = asked.push([]) - 1; const q = new Proxy({}, { get: (_, key) => (key === 'then' ? (done) => done({ count: counts[mine], error: null }) : (...args) => { asked[mine].push([key, ...args]); return q; }) }); return q; } };
  const publicGames = await publicGameFigures(db, NOW);
  assert.deepEqual(publicGames, { listed: 751, reachable: 459, ending: 275 });
  assert.ok(asked[2].some(([k, c, v]) => k === 'lte' && c === 'expires_at' && v === '2027-01-11T12:00:00.000Z'));
  const last = (week) => weekRows({ poker_near_me_week: week }).slice(7).map((row) => [row[0], row[1], row[3]]);
  assert.deepEqual(last({ publicGames }), [['Public Poker Nights', '751', false], ['Nights About To End', '275', true]]);
  assert.deepEqual(last({ publicGames: { ...publicGames, ending: 0 } }), [['Public Poker Nights', '751', false]]);
  assert.deepEqual(last({ publicGames: null }), [['Public Poker Nights', 'Unavailable', true]], 'unread is never a zero');
  const broken = { from: () => { const q = new Proxy({}, { get: (_, key) => (key === 'then' ? (done) => done({ count: null, error: { message: 'down' } }) : () => q) }); return q; } };
  await assert.rejects(publicGameFigures(broken, NOW));
});

test('what cannot be listed is refused in plain words', () => {
  for (const [over, why] of [[{ kind: 'x' }, /Kind/], [{ day: null }, /Day/], [{ rate: null }, /How Often/], [{ venue_name: 'Lucky Card House' }, /Room Directory/],
    [{ organizer: 'Joe 312-555-0142 555' }, /Leave Links/], [{ venue_name: '12 Maple Street' }, /Street Addresses/], [{ url: 'ftp://x.example' }, /HTTPS/], [{ url: 'https://127.0.0.1/' }, /HTTPS|Page Address/],
    [{ phone: '12345' }, /Phone/], [{ email: 'nobody' }, /Email/], [{ timezone: 'Nowhere' }, /Time Zone/], [{ state: 'ZZ' }, /State/], [{ cost: '10% rake' }, /Rake|rake/]]) {
    assert.match(foundGame(bar(over), ACTOR, NOW).error || 'accepted', why, JSON.stringify(over));
  }
  assert.equal(usPhone('1-708-555-0142 ext 4'), '+17085550142');
  assert.equal(usPhone('(012) 555-0142'), null);
});

function memory(tables) {
  const log = [];
  return { tables, log, from(table) {
    const tests = []; let mode = 'read', patch, size = Infinity;
    const rows = () => tables[table].filter((row) => tests.every((check) => check(row)));
    const act = () => {
      if (mode === 'insert') { const row = { id: table + tables[table].length, ...patch }; tables[table].push(row); return [row]; }
      const hit = rows().slice(0, size);
      if (mode === 'update') { hit.forEach((row) => Object.assign(row, patch)); log.push([table, patch]); }
      return hit;
    };
    const q = { select: () => q, order: () => q, limit: (n) => { size = n; return q; }, insert: (v) => { mode = 'insert'; patch = v; return q; }, update: (v) => { mode = 'update'; patch = v; return q; },
      eq: (k, v) => { tests.push((row) => row[k] === v); return q; }, in: (k, v) => { tests.push((row) => v.includes(row[k])); return q; },
      gt: (k, v) => { tests.push((row) => row[k] > v); return q; }, lt: (k, v) => { tests.push((row) => row[k] < v); return q; },
      maybeSingle: async () => ({ data: act()[0] || null, error: null }), then: (done) => done({ data: act(), error: null }) };
    return q;
  } };
}

test('one page can carry many nights, each game is saved once, and a feed is never taken over', async () => {
  const db = memory({ pnm_game_sources: [], pnm_game_imports: [], pnm_game_contacts: [] });
  assert.ok((await addFoundGame(db, bar(), ACTOR, NOW)).id);
  assert.ok((await addFoundGame(db, bar({ day: 'Monday', phone: '(708) 555-0143' }), ACTOR, NOW)).id);
  assert.match((await addFoundGame(db, bar(), ACTOR, NOW)).error, /Already Listed/);
  assert.deepEqual([db.tables.pnm_game_sources.length, db.tables.pnm_game_imports.length], [1, 2]);
  assert.deepEqual(db.tables.pnm_game_contacts.map((c) => [c.listing_id, c.phone]), [['pnm_game_imports0', '+17085550142'], ['pnm_game_imports1', '+17085550143']]);
  const feed = memory({ pnm_game_sources: [{ id: 's', url: 'https://league.example/venues/demmas', read_by: 'collector' }], pnm_game_imports: [], pnm_game_contacts: [] });
  assert.match((await addFoundGame(feed, bar(), ACTOR, NOW)).error, /Collected As A Feed/);
});

test('one bar printed under two neighboring towns is one game, and a chain in another city is its own', async () => {
  const db = memory({ pnm_game_sources: [], pnm_game_imports: [], pnm_game_contacts: [] });
  const lanes = (over) => bar({ organizer: 'DeepStacks Poker League', venue_name: 'Sunset Lanes', city: 'St. Louis', state: 'MO', ...over });
  assert.ok((await addFoundGame(db, lanes(), ACTOR, NOW)).id);
  db.tables.pnm_game_imports[0].status = 'published';
  const again = await addFoundGame(db, lanes({ city: 'Webster Groves', url: 'https://www.meetup.com/deepstackspoker/' }), ACTOR, NOW);
  assert.match(again.error, /Already Listed In St\. Louis/);
  assert.match((await addFoundGame(db, lanes({ city: 'Lemay Township', venue_name: '- Sunset Lanes -' }), ACTOR, NOW)).error, /Already Listed In/, 'a dash is not a second bar');
  assert.ok((await addFoundGame(db, lanes({ city: 'Montgomery City' }), ACTOR, NOW)).id, 'seventy miles away is another bar');
  assert.ok((await addFoundGame(db, lanes({ city: 'Webster Groves', day: 'Monday' }), ACTOR, NOW)).id, 'another night is another game');
});

// Rows as barpokeropen.com printed them on January 1, 2027, and our own listings of them.
const scheduleRow = (date, time, venue, town) => `<tr>\n<td>\n ${date}\n</td><td> ${time} </td>\n<td> ${venue}\n</td><td>${town}</td><td class="x"><a href="https://www.google.com/maps/place/1"><i></i></a></td></tr>`;
const WEEK = [['Mon 01/04', '7:00 pm', 'Boulevard Bar &amp; Grill', 'Delray Beach, FL', 'Boulevard Bar & Grill, Monday 7:00 PM', 'Boynton Beach'],
  ['Sat 01/02', '7:30 pm', 'Night Owl', 'Boynton Beach, FL', 'Nightowl Bar & Grill, Saturday 7:30 PM', 'Boynton Beach'],
  ['Sat 01/02', '7:00 pm', 'Majors DraftHouse', 'Boynton Beach, FL', "Major's Drafthouse, Saturday 7:00 PM", 'Boynton Beach'],
  ['Sun 01/03', '7:00 pm', 'Duffys Hypoloxo', 'Boynton Beach, FL', "Duffy's Hypoluxo, Sunday 1:00 PM", 'Boynton Beach'],
  ['Sun 01/03', '7:00 pm', 'VFW Golden Gate Post 7721', 'Naples, FL', 'VFW Post 7721 Naples, Sunday 2:00 PM', 'Naples'],
  ['Tue 01/05', '4:00 pm', 'Funky Buddha', 'Oakland Park, FL', 'Funky Buddha Brewery, Tuesday 4:00 PM', 'Oakland Park'],
  ['Tue 01/05', '7:00 pm', 'Canlon&#039;s', 'Staten Island, NY', "Canlon's Restaurant, Tuesday 6:30 PM", 'Staten Island'],
  ['Wed 01/06', '7:00 pm', 'The Sandbar &amp; Grille - Wed', 'Fort Myers, FL', 'The Sandbar & Grille, Wednesday 7:00 PM', 'Fort Myers']];
test('a league whose own site refuses a robot is confirmed by the schedule another site prints', async () => {
  const html = '<table>' + WEEK.map(([date, time, venue, town]) => scheduleRow(date, time, venue, town)).join('')
    + scheduleRow('Sat 01/03', '3:00 pm', 'Wrong Weekday', 'Jupiter, FL') + scheduleRow('Sat 03/15', '3:00 pm', 'Last Call', 'Springville, UT') + scheduleRow('#1', '12', 'A Player', '9') + '</table>';
  const nights = scheduleNights(html, NOW.getTime());
  assert.equal(nights.length, WEEK.length, 'old results, a date off its weekday and the leader board are not nights');
  for (const [, , venue, , listing, city] of WEEK) assert.equal(onSchedule(nights, { name: 'No Limit Pub Poker Tour At ' + listing, city }), true, venue);
  for (const [listing, city] of [['Boulevard Bar & Grill, Thursday 7:00 PM', 'Boynton Beach'], ['Sand Bar Marco Island, Wednesday 7:00 PM', 'Marco Island'], ["Tim Finnegan's, Monday 7:00 PM", 'Delray Beach'], ['The Snuggery, Sunday 6:30 PM', 'Naples']]) {
    assert.equal(onSchedule(nights, { name: 'No Limit Pub Poker Tour At ' + listing, city }), false, listing);
  }
  const end = '2027-01-31T10:00:00.000Z';
  const game = (id, name, over = {}) => ({ id, name: 'No Limit Pub Poker Tour At ' + name, city: 'Boynton Beach', source_id: id, status: 'published', expires_at: end, 'pnm_game_contacts.organizer': 'No Limit Pub Poker Tour', ...over });
  const old = '2026-12-01T00:00:00.000Z';
  const db = memory({ pnm_game_sources: ['on', 'off', 'page'].map((id) => ({ id, read_by: 'person', last_run: old, failed: true })), pnm_game_imports: [game('on', "Major's Drafthouse, Saturday 7:00 PM"), game('off', "Murphy's Grill, Monday 7:00 PM"), game('gone', "Major's Drafthouse, Saturday 7:00 PM", { status: 'suppressed' }), game('other', "Major's Drafthouse, Saturday 7:00 PM", { 'pnm_game_contacts.organizer': 'Another League' }),
    game('p1', "Night Owl, Saturday 7:30 PM", { source_id: 'page' }), game('p2', "Murphy's Grill, Monday 7:00 PM", { source_id: 'page' })] });
  const schedules = { 'No Limit Pub Poker Tour': ['https://s.example/a', 'https://s.example/down'] };
  const later = NOW.getTime() + 86400000;
  const counts = await confirmLeagueNights(db, { now: later, schedules, read: async ({ url }) => { if (url.endsWith('down')) throw Error('refused'); return html; } });
  assert.deepEqual(counts, { confirmed: 2, unread: 1 });
  assert.deepEqual(db.tables.pnm_game_imports.map((row) => row.expires_at === end), [false, true, true, true, false, true], 'only a printed night is kept; nothing is revived, ended or taken from another league');
  assert.equal(db.tables.pnm_game_imports[0].expires_at, '2027-02-01T12:00:00.000Z');
  assert.deepEqual(db.tables.pnm_game_sources.map((row) => row.last_run === old), [false, true, true], 'a page is opened again while any of its nights is unconfirmed');
  for (const pages of Object.values(LEAGUE_SCHEDULES)) for (const url of pages) assert.match(url, /^https:\/\/barpokeropen\.com\/leagues\/[a-z0-9/-]+$/);
  assert.match(read('pages/api/internal/pnm-integrity-refresh.js'), /confirmLeagueNights\(getSupabase\(\)\)[\s\S]*recheckFoundGames\(getSupabase\(\)\)/);
});

test('the collector never touches a page a person read, because it would expire every game on it', async () => {
  const source = { id: 's', url: 'https://league.example/x', enabled: true, read_by: 'person' };
  const refusal = await refreshSource({ from() { throw Error('touched'); } }, source).catch((error) => error);
  assert.match(sourceFailure(refusal), /A Person Read This Page/);
  assert.match(read('src/lib/home-games/collectorSchedule.mjs'), /\.eq\('read_by', 'collector'\)/);
  assert.equal(sourceHealth(source).label, 'Read By A Person');
  assert.match(sourceHealth({ ...source, failed: true }).label, /Not Confirmed/);
});

test('a page is read again after two weeks: what it still advertises stays, the rest ends on its own date', async () => {
  const old = '2026-12-10T00:00:00.000Z', end = '2027-01-10T00:00:00.000Z';
  const source = (id, url) => ({ id, url, enabled: true, read_by: 'person', failed: false, last_run: old });
  const game = (id, source_id, day) => ({ id, source_id, name: 'League At Anchor Pub, ' + day + ' 7:00 PM', status: 'published', expires_at: end, last_seen_at: old });
  const db = memory({ pnm_game_sources: [source('a', 'https://league.example/a'), source('b', 'https://league.example/b'), source('c', 'https://www.facebook.com/pub'),
    { ...source('d', 'https://league.example/d'), last_run: '2026-12-31T00:00:00.000Z' }],
  pnm_game_imports: [game('a1', 'a', 'Friday'), game('a2', 'a', '2nd And 4th Monday'), game('b1', 'b', 'Friday'), game('c1', 'c', 'Friday')] });
  const opened = [];
  const counts = await recheckFoundGames(db, { now: NOW.getTime(), read: async ({ url }) => { opened.push(url); if (url.endsWith('/b')) throw Error('refused'); return '<h1>Poker At The Anchor Pub</h1><p>Every Friday 7 PM</p><script>Monday</script>'; } });
  assert.deepEqual(counts, { kept: 1, unconfirmed: 3 });
  assert.deepEqual(opened, ['https://league.example/a', 'https://league.example/b'], 'a social page proves nothing to a robot, and a recent read waits');
  const byId = Object.fromEntries(db.tables.pnm_game_imports.map((row) => [row.id, row]));
  assert.equal(byId.a1.expires_at, '2027-01-31T12:00:00.000Z');
  for (const id of ['a2', 'b1', 'c1']) { assert.equal(byId[id].expires_at, end); assert.equal(byId[id].status, 'published'); }
  assert.deepEqual(db.tables.pnm_game_sources.map((row) => row.failed), [false, true, true, false]);
  assert.equal(stillAdvertised('<p>Trivia every Friday at Anchor Pub</p>', 'League At Anchor Pub, Friday 7:00 PM'), false);
  const calendar = '<p>Poker</p><p>Friday: Boulevard Mondays, The Harbor</p>';
  assert.equal(stillAdvertised(calendar, 'Tour At Boulevard Bar & Grill, Friday 7:00 PM'), true);
  assert.equal(stillAdvertised(calendar, 'Tour At Derailed, Friday 7:00 PM'), false, 'a bar that left the league page is not kept by the bars that stayed');
  // Time runs out after the first page: the second is not marked as read.
  const two = memory({ pnm_game_sources: [source('a', 'https://league.example/a'), source('b', 'https://league.example/b')], pnm_game_imports: [] });
  let clock = 0;
  await recheckFoundGames(two, { now: NOW.getTime(), clockNow: () => clock, read: async () => { clock += 90000; return ''; } });
  assert.deepEqual(two.tables.pnm_game_sources.map((row) => row.last_run === old), [false, true]);
});

test('players see the published phone and page, and an email only where an organization has no phone', async () => {
  const row = { id: ACTOR, name: 'x', pnm_game_sources: { enabled: true }, pnm_game_contacts: { organizer: 'League', kind: 'bar', phone: '+17085550142', contact_url: 'https://league.example/', email: 'info@league.example' } };
  const db = new Proxy({}, { get: (_, key) => (...args) => (key === 'range' ? { data: [row] } : db) });
  const { listings } = await publicImports(db, { limit: 20, offset: 0 });
  assert.deepEqual(listings[0].contact, { organizer: 'League', kind: 'bar', phone: '+17085550142', url: 'https://league.example/' });
  const shown = async (over) => { Object.assign(row.pnm_game_contacts, over); return (await publicImports(db, { limit: 20, offset: 0 })).listings[0].contact.email; };
  assert.equal(await shown({ phone: null }), 'info@league.example');
  assert.equal(await shown({ kind: 'home_group' }), undefined, 'a private host is never given out');
  const asked = [];
  const log = new Proxy({}, { get: (_, key) => (...args) => { asked.push([key, ...args]); return key === 'range' ? { data: [] } : log; } });
  await publicImports(log, publicFilters({ state: 'IL', day: 'Friday' }));
  assert.ok(asked.some(([k, column, like]) => k === 'ilike' && column === 'name' && like === '%, %Friday%'), 'a player can ask for one night');
  assert.deepEqual(asked.filter(([k]) => k === 'order').map(([, c]) => c), ['state', 'city', 'name', 'id'], 'listed by place');
  assert.equal(publicFilters({ day: 'Fri%' }), null);
  const card = read('src/components/home-games/ImportedHomeGames.jsx');
  assert.match(card, /rel="noopener noreferrer nofollow"/); assert.match(card, /'tel:' \+ contact\.phone/);
});

test('the directory lists the games a player can reach, unless all of them are asked for', async () => {
  const ask = async (query) => { const asked = []; const log = new Proxy({}, { get: (_, key) => (...args) => { asked.push([key, ...args]); return key === 'range' ? { data: [], count: 459 } : log; } });
    const answer = await publicImports(log, publicFilters(query)); return { asked, answer }; };
  const usual = await ask({});
  assert.equal(usual.answer.total, 459);
  assert.match(usual.asked.find(([k]) => k === 'select')[1], /pnm_game_contacts!inner\(/);
  assert.deepEqual(usual.asked.find(([k]) => k === 'or'), ['or', 'phone.not.is.null,email.not.is.null', { referencedTable: 'pnm_game_contacts' }]);
  for (const query of [{ all: '1' }, { id: ACTOR }]) assert.ok(!(await ask(query)).asked.some(([k]) => k === 'or'), 'a direct link opens any listing');
  for (const bad of [{ all: 'x' }, { lat: '41.8' }, { radius: '50' }, { lat: '91', lng: '0' }, { lat: '41.8', lng: '-87.6', radius: '9999' }, { lat: '41.8', lng: 'x' }]) assert.equal(publicFilters(bad), null, JSON.stringify(bad));
});

test('with a place to measure from, the nearest town comes first and nothing outside the radius is shown', async () => {
  const at = (city, state, organizer = 'Free Poker Network') => ({ id: city, name: city, city, state, pnm_game_contacts: { organizer, kind: 'bar', phone: '+17085550142', contact_url: 'https://x.example/' } });
  const rows = [at('Springfield', 'VA'), at('Joliet', 'IL'), at('Nowhere', 'IL'), at('Oak Lawn', 'IL')];
  const states = []; const db = new Proxy({}, { get: (_, key) => (...args) => { if (key === 'in') states.push(args[1]); return key === 'range' ? { data: rows } : db; } });
  const near = (more) => publicImports(db, publicFilters({ lat: '41.88', lng: '-87.63', ...more }));
  const every = await near({});
  assert.deepEqual(every.listings.map((g) => g.id), ['Oak Lawn', 'Joliet', 'Springfield', 'Nowhere'], 'a town we cannot place is last, not lost');
  const close = await near({ radius: '50', limit: '1' });
  assert.deepEqual([close.listings[0].id, close.total, close.hasMore], ['Oak Lawn', 2, true]);
  assert.ok(close.listings[0].miles > 5 && close.listings[0].miles < 20 && Number.isInteger(close.listings[0].miles));
  assert.ok(states[0].includes('IL') && states[0].includes('IN') && !states[0].includes('TX'));
});

test('every listed town can be placed, and a town is matched by its whole name', () => {
  const chicago = { lat: 41.88, lng: -87.63 };
  for (const { c, st } of JSON.parse(read('docs/home-games/public-games-2027-01-01.json'))) assert.notEqual(milesToTown(chicago, c, st), null, c + ', ' + st);
  assert.ok(milesToTown(chicago, 'Sheridan', 'IL') > 45, 'Sheridan is not Fort Sheridan');
  assert.ok(milesToTown({ lat: 33.75, lng: -84.39 }, 'Milton', 'GA') < 35, 'Milton is not Hamilton');
  assert.equal(milesToTown(chicago, 'constructor', 'IL'), null);
});

test('an organizer with a logo shows it, from a file on this site', () => {
  const organizers = new Set(JSON.parse(read('docs/home-games/public-games-2027-01-01.json')).map((row) => row.o));
  const shown = new Set([...organizers].map(organizerLogo).filter((cell) => cell !== null));
  assert.equal(shown.size, ORGANIZER_LOGOS.length, 'every saved logo belongs to a listed organizer');
  assert.ok(ORGANIZER_LOGOS.length <= 30, 'the picture holds six rows of five: a new name needs a new cell');
  assert.match(read('src/components/poker-near-me/NearestRooms.jsx'), /cell > 29[\s\S]*'500% 600%'[\s\S]*Math\.floor\(cell \/ 5\) \* 20/, 'the page cuts the same six rows');
  assert.ok(existsSync(new URL('../public/images/home-games/organizer-logos.webp', import.meta.url)));
  assert.equal(organizerLogo('Free Poker Network'), 6);
  assert.equal(organizerLogo('Rock N Roll (RnR) Poker League'), organizerLogo('Rock N Roll Poker League'));
  for (const name of ['American Legion Post 21', 'Wheeler-Young VFW Post 201', 'constructor', null]) assert.equal(organizerLogo(name), null);
});

test('a player with a question or a complaint, a topic page and a site without poker are not home game hosts', () => {
  for (const text of ['Who should muck cards at showdown? I have a question from a tournament.', 'Ace high straight on the table in Texas Hold em, who wins?', 'App gets stuck when you RSVP. Money, money, money.', 'I was participating in a tournament and a debate broke out.']) assert.equal(runsAGame(text), false, text);
  for (const text of ['I host a weekly home game for 9 players', "We're running a 20-player tournament tonight", 'Our Friday night poker league needs a clock', 'Hosting 18 players for Friday']) assert.equal(runsAGame(text), true, text);
  for (const title of ['Poker groups - Meetup', 'Free Poker groups - Meetup', "No Limit Texas Hold 'em groups - Meetup", 'Poker Tournaments - Meetup', 'Poker - Meetup', 'Poker Training groups - Meetup', 'Poker grupları - Meetup']) assert.equal(isMeetupTopicPage(title), true, title);
  for (const desk of ['PokerNews', 'Poker.org', 'ABC News & Headlines – Australian Broadcasting']) assert.equal(isPokerNewsDesk(desk), true, desk);
  for (const local of ['Greeley Tribune', 'HamletHub', 'Meetup', "Everybody's Poker League"]) assert.equal(isPokerNewsDesk(local), false, local);
  for (const title of ['The Naperville Poker Club - Meetup', 'BULLDOG POKER Group in BROOKLYN - Meetup', 'Suburban Philadelphia Poker Group - Meetup', 'Chicago Poker Exchange - Meetup', 'Ladies Poker Group of LA - Meetup']) assert.equal(isMeetupTopicPage(title), false, title);
  for (const vertical of ['home_games', 'bar_leagues']) {
    assert.equal(hasCommercialProspectPageSignals('<title>SanMar</title><p>Wholesale apparel, bags and caps for your club, bar and event. Gift cards and tournament shirts.</p>', vertical), false);
    assert.equal(hasCommercialProspectPageSignals('<title>Lakes League</title><p>Free poker at local bars every week.</p>', vertical), true);
  }
});

test('the change is safe to install', () => {
  const sql = read('supabase/migrations/20270101103000_public_games_found_by_a_person.sql');
  assert.deepEqual(problems(sql), []);
  assert.deepEqual(lintMigration(sql), []);
  assert.deepEqual(liveNames(sql).named, []);
  assert.match(sql, /REVOKE ALL ON public\.pnm_game_contacts FROM PUBLIC, anon, authenticated/);
});

test('every town with a reachable game has a page, and the state pages, the town pages and both sitemaps count it', async () => {
  const rows = [['MO', 'St. Louis'], ['MO', 'St. Louis'], ['CO', 'Colorado Springs']].map(([state, city], id) => ({ id, state, city, name: 'League At Pub, Friday 7:00 PM', pnm_game_contacts: { organizer: 'League', kind: 'bar', phone: '+13145550142', contact_url: 'https://l.example/' } }));
  const db = (answer) => { const asked = []; const q = new Proxy({ asked }, { get: (t, key) => (key === 'asked' ? asked : (...args) => { asked.push([key, ...args]); return key === 'range' ? answer(args[0]) : q; }) }); return q; };
  const one = db(() => ({ data: rows, error: null }));
  assert.deepEqual(await publicGameTowns(one), [{ state: 'MO', city: 'St. Louis', count: 2 }, { state: 'CO', city: 'Colorado Springs', count: 1 }]);
  assert.ok(one.asked.some(([k, rule]) => k === 'or' && /phone\.not\.is\.null,email\.not\.is\.null/.test(rule)), 'only games a player can reach make a page');
  const many = db((start) => ({ data: Array.from({ length: start ? 5 : 1000 }, () => rows[0]), error: null }));
  assert.equal((await publicGameTowns(many, ['MO']))[0].count, 1005, 'past the first thousand');
  await assert.rejects(publicGameTowns(db(() => ({ data: null, error: Error('down') }))), /down/);
  const town = await publicGamesInTown(db(() => ({ data: rows.slice(0, 2), error: null })), 'MO', 'st-louis');
  assert.deepEqual([town.city, town.games.length, town.games[0].contact.phone], ['St. Louis', 2, '+13145550142'], 'the address drops the dot and the page keeps it');
  assert.deepEqual(await publicGamesInTown(db(() => ({ data: rows, error: null })), 'MO', 'nowhere'), { city: null, games: [] });
  for (const file of ['pages/hub/home-games/in/index.js', 'pages/hub/home-games/in/[state]/index.js', 'pages/sitemap.xml.js', 'src/lib/seo/sitemapBuilders.mjs']) assert.match(read(file), /publicGameTowns\(supabase/, file);
  assert.doesNotMatch(read('src/lib/home-games/geoDirectoryServer.mjs'), /^import /m, 'the sitemap builders also run where node: modules do not exist');
  assert.match(read('pages/hub/home-games/in/[state]/[city].js'), /publicGamesInTown\(supabase, stateCode, citySlug\)/);
});
