// LAW: a public game a person found is checked, credited, re-read by itself and never
// exposes a private host (2027-01-01).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { foundGame, addFoundGame, addNewTowns, confirmLeagueNights, FOUND_BY_SCHEDULE, placeAddresses, lookUpTown, mappedPhone, nextNight, nightLabel, recheckNumbers, refreshPublicGames, remindSavedGames, whosePhone, zoneOf, LEAGUE_FEEDS, LEAGUE_OFFICES, LEAGUE_SCHEDULES, streetWithZip, tidyBar, onSchedule, ORGANIZER_LOGOS, organizerLogo, publicGameFigures, recheckFoundGames, scheduleNights, stillAdvertised, usPhone, calledOff, offLabel, lastNight, askAfterGames, tellNewGames, tellPokerWeek } from '../src/lib/home-games/foundGames.mjs';
import { US_STATE_TIME_ZONES } from '../src/lib/poker-near-me/pnmToday.mjs';
import { countTap, pokerNightEvents, publicFilters, publicGamesInTown, publicImports, publicLeague, refreshSource, saveGames, voteOnGame, sourceFailure , nightCalendar, countGap, isPersonsBrowser, pokerTonight, areaPoint, nightsNearTown, visitGame, townAlert, myTownAlert, saveSettings, mySettings, goToGame } from '../src/lib/home-games/importServer.mjs';
import { knownTowns, leagueSlug, milesToTown, publicGameLeagues, publicGameTowns } from '../src/lib/home-games/geoDirectoryServer.mjs';
import { sourceHealth } from '../src/lib/home-games/discoveryCoverage.mjs';
import { weekRows } from '../src/lib/dailyDigest/homeGames.mjs';
import { queueGameInvitations } from '../src/lib/growth/claimInvitations.server.mjs';
import { hasCommercialProspectPageSignals, isMeetupTopicPage, isPokerNewsDesk, runsAGame } from '../src/lib/growth/pokerLeadEngine.mjs';
import { problems } from './home-game-migrations-meet-the-applier-laws.law.test.mjs';
import { liveNames } from './home-game-migrations-pass-the-live-table-guard.law.test.mjs';
import { findPublicGameTrouble, findPublicPageTrouble } from '../scripts/ci/home-games-qa-identity.mjs';
import { hostPrefill } from '../src/lib/home-games/localInterest.mjs';
import { PUSH_TYPE_KEYS } from '../src/lib/push/push-prefs.js';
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
    assert.ok(phone || email); if (phone) assert.equal(usPhone(phone), phone); assert.match(page, /^https?:\/\//, 'the page that prints the number'); if (email) assert.match(email, /^[^@\s]+@[^@\s]+\.[a-z]+$/);
  }
});

test('the daily email says how many public nights are listed, reachable and about to end', async () => {
  const counts = [751, 459, 275, 3, 2]; const asked = [];
  const db = { from: () => { const mine = asked.push([]) - 1; const q = new Proxy({}, { get: (_, key) => (key === 'then' ? (done) => done({ count: counts[mine], data: [{ taps: 4 }, { taps: 5 }], error: null }) : (...args) => { asked[mine].push([key, ...args]); return q; }) }); return q; } };
  const publicGames = await publicGameFigures(db, NOW);
  assert.deepEqual(publicGames, { listed: 751, reachable: 459, ending: 275, waiting: 3, disagree: 2, calls: 9 });
  assert.ok(asked[2].some(([k, c, v]) => k === 'lte' && c === 'expires_at' && v === '2027-01-11T12:00:00.000Z'));
  const last = (week) => weekRows({ poker_near_me_week: week }).slice(7).map((row) => [row[0], row[1], row[3]]);
  assert.deepEqual(last({ publicGames }), [['Public Poker Nights', '751', false], ['Nights About To End', '275', true], ['Calls From Poker Nights', '9', false], ['Nights Waiting For Review', '3', false], ['Phone Numbers In Doubt', '2', false]]);
  assert.deepEqual(last({ publicGames: { ...publicGames, ending: 0, calls: 0, waiting: 0, disagree: 0 } }), [['Public Poker Nights', '751', false]]);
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
    tables[table] ??= [];
    const rows = () => tables[table].filter((row) => tests.every((check) => check(row)));
    const act = () => {
      if (mode === 'upsert') { const old = tables[table].find((row) => patch.keys.every((k) => row[k] === patch.row[k])); if (old) Object.assign(old, patch.row); else tables[table].push({ ...patch.row }); return []; }
      if (mode === 'insert') { const row = { id: table + tables[table].length, ...(table === 'notifications' && { created_at: new Date(0).toISOString() }), ...(table === 'pnm_game_imports' && { status: 'review' }), ...patch }; tables[table].push(row); return [row]; }
      const hit = rows().slice(0, size);
      if (mode === 'delete') { tables[table] = tables[table].filter((row) => !hit.includes(row)); return hit; }
      if (mode === 'update') { hit.forEach((row) => Object.assign(row, patch)); log.push([table, patch]); }
      return hit;
    };
    const at = (row, key) => (key.includes('->>') ? row[key.split('->>')[0]]?.[key.split('->>')[1]] : row[key]);
    const q = { select: () => q, order: () => q, limit: (n) => { size = n; return q; }, insert: (v) => { mode = 'insert'; patch = v; return q; }, update: (v) => { mode = 'update'; patch = v; return q; },
      eq: (k, v) => { tests.push((row) => at(row, k) === v); return q; }, gte: (k, v) => { tests.push((row) => row[k] >= v); return q; }, in: (k, v) => { tests.push((row) => v.includes(row[k])); return q; },
      ilike: (k, v) => { tests.push((row) => String(row[k]).toLowerCase().includes(v.replaceAll('%', '').toLowerCase())); return q; },
      neq: (k, v) => { tests.push((row) => row[k] !== v); return q; }, is: (k, v) => { tests.push((row) => (row[k] ?? null) === v); return q; },
      gt: (k, v) => { tests.push((row) => row[k] > v); return q; }, lt: (k, v) => { tests.push((row) => row[k] < v); return q; },
      not: (k, _is, v) => { tests.push((row) => row[k] !== v); return q; }, range: (a, b) => q.limit(b - a + 1), delete: () => { mode = 'delete'; return q; }, upsert: (row, { onConflict }) => { mode = 'upsert'; patch = { row, keys: onConflict.split(',') }; return q; },
      // Only "column.is.null,column.lt.value" is asked of it.
      or: (rule, { referencedTable } = {}) => { if (referencedTable) return q; const column = rule.split('.')[0]; const limit = rule.split('.lt.')[1]; tests.push((row) => (row[column] ?? null) === null || row[column] < limit); return q; },
      maybeSingle: async () => ({ data: act()[0] || null, error: null }), then: (done) => { const data = act(); return done({ data, count: data.length, error: null }); } };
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
  assert.match((await addFoundGame(db, lanes({ venue_name: 'Lanes - Sunset' }), ACTOR, NOW)).error, /Already Listed In/, 'the same words in another order are one bar');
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
  const counts = await confirmLeagueNights(db, { now: later, schedules, feeds: {}, read: async ({ url }) => { if (url.endsWith('down')) throw Error('refused'); return html; } });
  assert.deepEqual(counts, { confirmed: 2, unread: 1, found: 0, published: 0, retimed: 0, doubted: 0, off: 0 });
  assert.deepEqual(db.tables.pnm_game_imports.map((row) => row.expires_at === end), [false, true, true, true, false, true], 'only a printed night is kept; nothing is revived, ended or taken from another league');
  assert.equal(db.tables.pnm_game_imports[0].expires_at, '2027-02-01T12:00:00.000Z');
  assert.deepEqual(db.tables.pnm_game_sources.map((row) => row.last_run === old), [false, true, true], 'a page is opened again while any of its nights is unconfirmed');
  for (const pages of Object.values(LEAGUE_SCHEDULES)) for (const url of pages) assert.match(url, /^https:\/\/barpokeropen\.com\/leagues\/[a-z0-9/-]+$/);
  const read3 = []; for (let day = 0; day < 3; day += 1) await confirmLeagueNights(memory({ pnm_game_imports: [] }), { now: later + day * 86400000, feeds: {}, read: async ({ url }) => { read3.push(url); return ''; } });
  assert.equal(read3.length, 3 * Object.values(LEAGUE_SCHEDULES).flat().length, 'every league is read every day, because a page shows only the next few');
});

test('the collector never touches a page a person read, because it would expire every game on it', async () => {
  const source = { id: 's', url: 'https://league.example/x', enabled: true, read_by: 'person' };
  const refusal = await refreshSource({ from() { throw Error('touched'); } }, source).catch((error) => error);
  assert.match(sourceFailure(refusal), /A Person Read This Page/);
  assert.match(read('src/lib/home-games/collectorSchedule.mjs'), /\.eq\('read_by', 'collector'\)/);
  assert.equal(sourceHealth(source).label, 'Read By A Person');
  assert.match(sourceHealth({ ...source, failed: true }).label, /Not Confirmed/);
});

test('a page is read again every week: what it still advertises stays, the rest ends on its own date', async () => {
  const old = '2026-12-10T00:00:00.000Z', end = '2027-01-10T00:00:00.000Z';
  const source = (id, url) => ({ id, url, enabled: true, read_by: 'person', failed: false, last_run: old });
  const game = (id, source_id, day) => ({ id, source_id, name: 'League At Anchor Pub, ' + day + ' 7:00 PM', status: 'published', expires_at: end, last_seen_at: old });
  const db = memory({ pnm_game_sources: [source('a', 'https://league.example/a'), source('b', 'https://league.example/b'), source('c', 'https://www.facebook.com/pub'),
    { ...source('d', 'https://league.example/d'), last_run: '2026-12-31T00:00:00.000Z' }],
  pnm_game_imports: [game('a1', 'a', 'Friday'), game('a2', 'a', '2nd And 4th Monday'), game('b1', 'b', 'Friday'), game('c1', 'c', 'Friday')] });
  const opened = [];
  const counts = await recheckFoundGames(db, { now: NOW.getTime(), read: async ({ url }) => { opened.push(url); if (url.endsWith('/b')) throw Error('refused'); return '<h1>Poker At The Anchor Pub</h1><p>Every Friday 7 PM</p><script>Monday</script>'; } });
  assert.deepEqual(counts, { kept: 1, silent: 2, ended: 1 });
  assert.deepEqual(opened, ['https://league.example/a', 'https://league.example/b'], 'a social page proves nothing to a robot, and a recent read waits');
  const byId = Object.fromEntries(db.tables.pnm_game_imports.map((row) => [row.id, row]));
  assert.equal(byId.a1.expires_at, '2027-01-31T12:00:00.000Z');
  assert.equal(byId.a2.expires_at, end, 'a page that answered and dropped the night lets it end');
  for (const id of ['b1', 'c1']) assert.equal(byId[id].expires_at, '2027-03-10T00:00:00.000Z', 'a page that refuses a robot proves nothing: 90 days from when it was last seen');
  for (const id of ['a2', 'b1', 'c1']) { assert.equal(byId[id].last_seen_at, old, 'and it is never called seen'); assert.equal(byId[id].status, 'published'); }
  const missing = memory({ pnm_game_sources: [source('a', 'https://league.example/a')], pnm_game_imports: [game('a1', 'a', 'Friday')] });
  await recheckFoundGames(missing, { now: NOW.getTime(), read: async () => { throw Object.assign(Error('Unexpected Source Response'), { gone: true }); } });
  assert.equal(missing.tables.pnm_game_imports[0].expires_at, end, 'a page that was taken down lets it end');
  assert.match(read('src/lib/home-games/collectorSource.mjs'), /gone: \[404, 410\]\.includes/);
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
  assert.deepEqual(listings[0].contact, { organizer: 'League', kind: 'bar', phone: '+17085550142', url: 'https://league.example/', whose: 'Bar' });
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
  assert.deepEqual(usual.asked.find(([k]) => k === 'or'), ['or', 'phone.not.is.null,email.not.is.null,kind.eq.home_group', { referencedTable: 'pnm_game_contacts' }]);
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
  const organizers = new Set([...JSON.parse(read('docs/home-games/public-games-2027-01-01.json')).map((row) => row.o),
    ...['more-leagues', 'twelve-leagues'].flatMap((file) => JSON.parse(read(`docs/home-games/${file}-2027-01-01.json`)).games).map((row) => row.contact.organizer)]);
  const shown = new Set([...organizers].map(organizerLogo).filter((cell) => cell !== null));
  assert.equal(shown.size, ORGANIZER_LOGOS.length, 'every saved logo belongs to a listed organizer');
  assert.ok(ORGANIZER_LOGOS.length <= 50, 'the picture holds ten rows of five: a new name needs a new cell');
  assert.match(read('src/components/poker-near-me/NearestRooms.jsx'), /cell > 49[\s\S]*'500% 1000%'[\s\S]*Math\.floor\(cell \/ 5\) \* 100 \/ 9/, 'the page cuts the same ten rows');
  const picture = readFileSync(new URL('../public/images/home-games/organizer-logos.webp', import.meta.url));
  assert.deepEqual([picture.readUInt16LE(26) & 0x3fff, picture.readUInt16LE(28) & 0x3fff], [960, 1200], 'and the picture really has ten rows of 120');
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
  assert.deepEqual([town.city, town.games.length, town.nights, town.games[0].contact.phone], ['St. Louis', 1, 2, '+13145550142'], 'the address drops the dot and the page keeps it');
  assert.deepEqual(await publicGamesInTown(db(() => ({ data: rows, error: null })), 'MO', 'nowhere'), { city: null, games: [], nights: 0 });
  for (const file of ['pages/hub/home-games/in/index.js', 'pages/hub/home-games/in/[state]/index.js', 'pages/sitemap.xml.js', 'src/lib/seo/sitemapBuilders.mjs']) assert.match(read(file), /publicGameTowns\(supabase/, file);
  assert.doesNotMatch(read('src/lib/home-games/geoDirectoryServer.mjs'), /^import /m, 'the sitemap builders also run where node: modules do not exist');
  assert.match(read('pages/hub/home-games/in/[state]/[city].js'), /publicGamesInTown\(supabase, stateCode, citySlug\)/);
});

const night = (name, over = {}) => ({ id: name, name, city: 'Oak Lawn', state: 'IL', country: 'US', frequency: 'weekly', last_seen_at: NOW.toISOString(),
  pnm_game_sources: { enabled: true, timezone: 'America/Chicago' }, pnm_game_votes: [], ...over,
  pnm_game_contacts: { organizer: 'Free Poker Network', kind: 'bar_league', phone: '+17085550142', contact_url: 'https://l.example/', ...over.contact } });
const answers = (rows) => { const q = new Proxy({}, { get: (_, key) => () => (key === 'range' ? { data: rows, error: null } : q) }); return q; };

test('a night is dated in its own town, and a week we do not know is never called tonight', () => {
  const when = (name, now, frequency = 'weekly', timezone = 'America/Chicago') => { const n = nextNight({ name, frequency, timezone }, new Date(now)); return n && nightLabel(n, name, frequency); };
  // Friday, January 1, 2027, 6 PM in Chicago is already Saturday in London.
  assert.equal(when('A At B, Friday 7:00 PM', '2027-01-02T00:00:00Z'), 'Tonight 7:00 PM');
  assert.equal(when('A At B, Friday 7:00 PM', '2027-01-02T03:30:00Z'), 'Tonight 7:00 PM', 'still worth the drive two and a half hours in');
  assert.equal(when('A At B, Friday 7:00 PM', '2027-01-02T04:30:00Z'), 'Fri, Jan 8 7:00 PM');
  assert.equal(when('A At B, Friday 1:00 PM', '2027-01-01T15:00:00Z'), 'Today 1:00 PM');
  assert.equal(when('A At B, Saturday 7:00 PM', '2027-01-02T00:00:00Z'), 'Tomorrow 7:00 PM');
  assert.equal(when('A At B, 2nd And 4th Monday 7:00 PM', '2027-01-02T00:00:00Z', 'monthly'), 'Mon, Jan 11 7:00 PM');
  assert.equal(when('A At B, Last Friday 7:00 PM', '2027-01-02T00:00:00Z', 'monthly'), 'Fri, Jan 29 7:00 PM');
  assert.equal(when('A At B, Friday 7:00 PM', '2027-01-02T00:00:00Z', 'biweekly'), 'Friday 7:00 PM, Every Other Week');
  assert.equal(when('Naperville Poker Club', '2027-01-02T00:00:00Z'), null);
});

test('one bar is one card with all its nights, tonight comes first near the player, and distance wins far away', async () => {
  const rows = [night('FPN At Demma\'s, Monday 7:00 PM'), night('FPN At Demma\'s, Friday 7:00 PM'), night('FPN At Sunday Pub, Sunday 7:00 PM', { city: 'Chicago' }),
    night('FPN At Far Bar, Friday 7:00 PM', { city: 'Springfield', state: 'VA' })];
  const now = new Date('2027-01-02T00:00:00Z');
  const { listings, total } = await publicImports(answers(rows), publicFilters({ lat: '41.88', lng: '-87.63', bars: '1' }), now);
  assert.equal(total, 3);
  assert.deepEqual(listings.map((row) => [row.title, row.when]), [["FPN At Demma's", 'Tonight 7:00 PM'], ['FPN At Sunday Pub', 'Sunday 7:00 PM'], ['FPN At Far Bar', 'Tonight 7:00 PM']]);
  assert.deepEqual(listings[0].nights.map((one) => one.name), ['Friday 7:00 PM', 'Monday 7:00 PM']);
  assert.equal(listings[0].starts, '2027-01-01T19:00:00-06:00');
  const one = await publicImports(answers(rows.slice(1, 2).concat(rows[0])), { id: rows[1].id, bars: true, offset: 0, limit: 1 }, now);
  assert.equal(one.listings[0].nights.length, 2, "a bar's own page shows its other nights");
});

test('a street is shown for a public bar and never for a private host, even if one were stored', async () => {
  const place = { address: '1 Main St, Oak Lawn, IL 60453', lat: 41.72, lng: -87.75 };
  const { listings: [bar] } = await publicImports(answers([night('FPN At Demma\'s, Friday 7:00 PM', { stakes: 'Free', contact: place })]), publicFilters({ bars: '1' }), NOW);
  assert.equal(bar.contact.address, place.address);
  const [event] = pokerNightEvents([bar], 'https://smarter.poker/x');
  assert.deepEqual([event.startDate, event.location.address.streetAddress, event.eventSchedule.byDay, event.isAccessibleForFree], ['2027-01-01T19:00:00-06:00', '1 Main St', 'https://schema.org/Friday', true]);
  const { listings: [home] } = await publicImports(answers([night('Club, Friday 7:00 PM', { contact: { ...place, kind: 'home_group', phone: null, email: 'x@y.co' } })]), publicFilters({ bars: '1' }), NOW);
  assert.deepEqual(Object.keys(home.contact).sort(), ['kind', 'logo', 'organizer', 'phone', 'url'], 'the page the host chose, and nothing else');
  assert.deepEqual(pokerNightEvents([{ ...home, contact: { ...home.contact, address: place.address } }], 'x'), []);
  const sql = read('supabase/migrations/20270101190645_public_game_places_votes_and_saves.sql');
  assert.match(sql, /kind <> 'home_group' OR \(address IS NULL AND lat IS NULL AND other_phone IS NULL\)/, 'and the database refuses it too');
  assert.deepEqual(problems(sql), []); assert.deepEqual(lintMigration(sql), []);
  const town = await publicGamesInTown(answers([night('Club, Friday 7:00 PM', { contact: { kind: 'home_group', phone: null } })]), 'IL', 'oak-lawn', NOW);
  assert.equal(town.games.length, 0, 'a private host is never on a page a search engine reads');
});

test('a button says whose phone rings, and a number another source disputes says so', async () => {
  const whose = (over, name = 'X At Y, Friday 7:00 PM') => whosePhone({ kind: 'bar_league', phone: '+17085550142', ...over }, name);
  assert.deepEqual([whose({}), whose({ phone: LEAGUE_OFFICES.freepokernetwork.phone }), whose({}, 'X, Friday'), whose({ kind: 'vfw' }), whose({ kind: 'senior' }), whose({ kind: 'charity' })], ['Bar', 'League', 'League', 'Lodge', 'Center', 'Organizer']);
  const contacts = (rows) => memory({ pnm_game_contacts: rows.map((row, i) => ({ listing_id: 'l' + i, kind: 'bar', phone: '+17085550142', other_phone: null, phone_checked_on: null, proof_url: 'https://bar.example/' + i, lat: 41, lng: -87, pnm_game_imports: { name: 'FPN At Anchor Pub, Friday 7:00 PM', city: 'Oak Lawn', state: 'IL', status: 'published' }, 'pnm_game_imports.status': 'published', ...row })) });
  const db = contacts([{}, { other_phone: '+17085550199' }, { other_phone: '+17085550199' }, { phone: LEAGUE_OFFICES.freepokernetwork.phone }]);
  const said = ['+17085550177', '+17085550142', null];
  const asked = [];
  const counts = await recheckNumbers(db, { now: NOW.getTime(), ask: async () => { asked.push(1); return said[asked.length - 1]; }, read: async ({ url }) => (url.endsWith('/3') ? 'Call (701) 293-9400' : 'No number here') });
  assert.deepEqual(counts, { differ: 1, agree: 2, silent: 1 });
  assert.deepEqual(db.tables.pnm_game_contacts.map((row) => row.other_phone), ['+17085550177', null, '+17085550199', null], 'an answer changes it, silence never does');
  assert.deepEqual(new Set(db.tables.pnm_game_contacts.map((row) => row.phone)).size, 2, 'the shown number is never replaced');
  assert.equal(asked.length, 3, "a league's office is not compared with a bar");
  const map = (elements) => async () => ({ ok: true, json: async () => ({ elements }) });
  const spot = { name: 'FPN At Anchor Pub, Friday 7:00 PM', lat: 41, lng: -87 };
  assert.equal(await mappedPhone(spot, map([{ tags: { name: 'Corner Cafe', phone: '708-555-0100' } }, { tags: { name: 'The Anchor', phone: '+1 708-555-0177;x' } }])), '+17085550177');
  assert.equal(await mappedPhone(spot, map([{ tags: { name: 'Corner Cafe', phone: '708-555-0100' } }])), null, 'a neighbor is not the bar');
  const { listings } = await publicImports(answers([night('FPN At D, Friday 7:00 PM', { contact: { other_phone: '+17085550199' } })]), publicFilters({}), NOW);
  assert.deepEqual([listings[0].contact.unsure, JSON.stringify(listings).includes('0199')], [true, false]);
});

// 2027-01-01: every listed page was opened with this reader. 115 games on pages that answered
// were about to end on January 31, because the page keeps its week in data or prints no day.
test('a page that keeps its week in data is read there, and a page that prints no day ends nothing', async () => {
  const week = (day, season) => `{\\"schedule\\":[{\\"day\\":\\"${day}\\",\\"times\\":[\\"7:00 PM\\"]}],\\"current_data\\":{\\"current_season\\":${season}}}`;
  const league = (...days) => `<title>Demma&#x27;s Bar Poker League</title><p>TOC Date: Sat, Nov 07, 2026</p><script>self.push("${days.map((day) => week(day, '\\"Winter 2027\\"')).join(',')},${week('Thursday', 'null')}")</script>`;
  const name = "Free Poker Network At Demma's Bar & Grill, ";
  assert.equal(stillAdvertised(league('Friday', 'Tuesday'), name + 'Tuesday 7:00 PM'), true);
  assert.equal(stillAdvertised(league('Friday'), name + 'Tuesday 7:00 PM'), false, 'the league moved it');
  assert.equal(stillAdvertised(league('Friday'), name + 'Saturday 7:00 PM'), false, 'an old championship date is not its week');
  assert.equal(stillAdvertised(league('Friday'), name + 'Thursday 7:00 PM'), false, 'a league that stopped stays in the data without a season');
  assert.equal(stillAdvertised('<p>Poker every Saturday</p><p>PNC Club, 21 Railroad Ave</p>', 'Tour At Portuguese National Club, Saturday 12:30 PM', '21 Railroad Avenue, Stoughton, MA 02075'), true, 'a renamed bar is found by its door');
  assert.equal(stillAdvertised('<h1>Poker At Millerville Club</h1><p>6:30 PM Registration</p>', 'Eastern Poker Tour At The Millerville Club, Friday 6:30 PM'), null);
  const end = '2027-01-31T00:00:00.000Z', seen = '2027-01-01T00:00:00.000Z';
  const db = memory({ pnm_game_sources: [{ id: 's', url: 'https://league.example/s', enabled: true, read_by: 'person', last_run: '2026-12-20T00:00:00.000Z' }],
    pnm_game_imports: [{ id: 'g', source_id: 's', name: 'Tour At Millerville Club, Friday 6:30 PM', status: 'published', expires_at: end, last_seen_at: seen }] });
  assert.deepEqual(await recheckFoundGames(db, { now: NOW.getTime(), read: async () => '<h1>Poker At Millerville Club</h1>' }), { kept: 0, silent: 1, ended: 0 });
  assert.equal(db.tables.pnm_game_imports[0].expires_at, '2027-04-01T00:00:00.000Z');
  assert.equal(db.tables.pnm_game_imports[0].last_seen_at, seen, 'it is not called seen, so its card says Needs Confirmation');
  // Fifty-one of its nights were switched off for the winter and still carried the winter's name.
  const off = (one) => '\\"is_active\\":false,' + one, live = (one) => '\\"is_active\\":true,' + one;
  const at = (...leagues) => stillAdvertised('<p>Free Poker At Muggs</p><script>' + leagues.join(',') + '</script>', 'Free Poker Network At Muggs, Tuesday 7:00 PM');
  assert.deepEqual([at(live(week('Tuesday', '\\"Winter 2027\\"'))), at(off(week('Tuesday', '\\"Winter 2027\\"'))), at(off(week('Tuesday', '\\"Winter 2027\\"')), live(week('Friday', '\\"Winter 2027\\"'))), at(live(week('Tuesday', 'null')))], [true, false, false, null]);
});

test('the daily round keeps to its time, and a step that fails is named and stops no other', async () => {
  const bad = { from: () => { throw Error('down'); } };
  const calls = [];
  bad.rpc = async (name, { p_day }) => { calls.push([name, p_day]); return { data: 3, error: null }; };
  const { undo, ...all } = await refreshPublicGames(bad, { until: Infinity, clockNow: () => Date.parse('2027-01-02T05:20:00Z') });
  assert.deepEqual([undo, calls], [{ changed: 3 }, [['pnm_game_nightly_begin', '2027-01-01'], ['pnm_game_nightly_finish', '2027-01-01']]], 'the night is kept before the first step and closed after the last, under its Central date');
  const { undo: blind, ...nothing } = await refreshPublicGames({ ...bad, rpc: async () => ({ error: { message: 'down' } }) }, { until: Infinity });
  assert.match(blind.error, /Nothing Was Changed/);
  assert.deepEqual(nothing, {}, 'a night that could not be undone is not started');
  assert.deepEqual(Object.keys(all), ['leagueNights', 'foundGames', 'newTowns', 'places', 'numbers']);
  for (const step of Object.values(all)) assert.equal(step.error, 'down');
  assert.deepEqual(await refreshPublicGames(bad, { until: 5, clockNow: () => 6 }), { ...Object.fromEntries(Object.keys(all).map((name) => [name, { error: 'No Time Left Today' }])), undo: { changed: 3 } });
  let asked = 0;
  const streets = memory({ pnm_game_contacts: [1, 2].map((id) => ({ listing_id: id, kind: 'bar', address: id + ' Main St, Naples, FL 34102', lat: null })) });
  await placeAddresses(streets, { until: 5, clockNow: () => 6, fetcher: async () => { asked += 1; } });
  assert.equal(asked, 0);
  const job = read('pages/api/internal/pnm-integrity-refresh.js');
  assert.match(job, /publicGames = refreshPublicGames\([\s\S]*await refreshDueContacts/, 'the two long waits run side by side');
  assert.match(job, /catch \(error\)[\s\S]*await publicGames\?\.catch/, 'a fault elsewhere never stops the public games half way');
  assert.match(job, /res\.cronFailureReason = broken/);
  assert.ok(Number(/PUBLIC_GAMES_MS = (\d+)/.exec(job)[1]) <= Number(/maxDuration: (\d+)/.exec(job)[1]) * 1000 - 60000);
});

test('a night keeps its own town\'s clock, even on a page that covers many states', async () => {
  const page = { state: 'MN', timezone: 'America/Chicago' };
  assert.equal(zoneOf({ state: 'IN', pnm_game_sources: page }), 'America/Indiana/Indianapolis');
  assert.equal(zoneOf({ state: 'MN', pnm_game_sources: [page] }), 'America/Chicago');
  assert.equal(zoneOf({ state: 'FL', pnm_game_sources: { state: 'FL', timezone: 'America/Chicago' } }), 'America/Chicago', 'the Panhandle keeps the clock a person chose');
  const db = memory({ pnm_game_sources: [], pnm_game_imports: [], pnm_game_contacts: [] });
  const on = (over) => addFoundGame(db, bar({ url: 'https://league.example/venues', ...over }), ACTOR, NOW);
  assert.ok((await on({ state: 'NE', city: 'Omaha' })).id);
  assert.match((await on({ state: 'NE', city: 'Scottsbluff', timezone: 'America/Denver', venue_name: 'Oasis' })).error, /Another Clock/);
  assert.ok((await on({ state: 'NV', city: 'Las Vegas', timezone: 'America/Los_Angeles', venue_name: 'Joe\'s Bar' })).id);
  for (const file of ['src/lib/home-games/foundGames.mjs', 'src/lib/home-games/importServer.mjs']) assert.doesNotMatch(read(file), /pnm_game_sources\]\.flat\(\)\[0\]\?\.timezone/, 'nothing reads a page\'s clock past zoneOf');
});

test('fifteen places nobody can find do not hold back the sixteenth', async () => {
  const lost = Array.from({ length: 20 }, (_, i) => ({ id: i, state: 'WY', city: 'Lost ' + String.fromCharCode(65 + i), status: 'published' }));
  const asked = new Set();
  for (const day of [0, 1, 2]) await addNewTowns(memory({ pnm_game_towns: [], pnm_game_imports: lost }), { now: NOW.getTime() + day * 86400000, lookUp: async (_, city) => { asked.add(city); return null; } });
  assert.equal(asked.size, 20);
});

test('a town nobody has placed is looked up once, so its games stay in a nearby search', async () => {
  const db = memory({ pnm_game_towns: [], pnm_game_imports: [{ id: 1, state: 'IL', city: 'Oak Lawn', status: 'published' }, { id: 2, state: 'IL', city: 'Newtown', status: 'published' }, { id: 3, state: 'WY', city: 'Nowhere', status: 'review' }] });
  const asked = [];
  assert.deepEqual(await addNewTowns(db, { lookUp: async (state, city) => { asked.push(city); return city === 'Newtown' ? [41.9, -87.7] : null; } }), { added: 1, unknown: 1 });
  assert.deepEqual(asked.sort(), ['Newtown', 'Nowhere']);
  const towns = await knownTowns(db);
  assert.ok(milesToTown({ lat: 41.88, lng: -87.63 }, 'Newtown', 'IL', towns) < 10);
  assert.equal(milesToTown({ lat: 41.88, lng: -87.63 }, 'Newtown', 'IL'), null, 'the fixed list alone could not');
  const zip = (body) => async () => ({ ok: true, json: async () => body });
  assert.deepEqual(await lookUpTown('IL', 'Newtown', zip({ places: [{ 'place name': 'Newtown', latitude: '41', longitude: '-87' }, { 'place name': 'Newtown', latitude: '42', longitude: '-88' }, { 'place name': 'Other', latitude: '20', longitude: '-70' }] })), [41.5, -87.5]);
  assert.equal(await lookUpTown('IL', 'Newtown', async () => { throw Error('down'); }), null);
  assert.match(read('pages/api/admin/game-discovery.js'), /addFoundGame\(db[\s\S]*addNewTowns\(db\)/);
});

test('one player can keep a game listed, and it takes two to hide one', async () => {
  const id = '27477f09-e095-4b5b-9deb-4de1ed5d962d';
  const fresh = (votes = []) => memory({ profiles: [{ id: ACTOR, created_at: '2026-06-01T00:00:00Z' }, { id: 'new', created_at: '2026-12-31T00:00:00Z' }], pnm_game_imports: [{ id, status: 'published', expires_at: '2027-01-05T00:00:00.000Z' }], pnm_game_votes: votes.map((vote, i) => ({ listing_id: id, user_id: 'p' + i, vote, voted_at: NOW.toISOString() })) });
  let db = fresh();
  assert.deepEqual(await voteOnGame(db, { id, vote: 'running', user: ACTOR }, NOW), { votes: { running: 1, closed: 0 }, hidden: false });
  assert.equal(db.tables.pnm_game_imports[0].expires_at, '2027-01-31T12:00:00.000Z');
  assert.equal((await voteOnGame(db, { id, vote: 'closed', user: ACTOR }, NOW)).votes.closed, 1, 'one player has one word, and may change it');
  assert.equal(db.tables.pnm_game_imports[0].status, 'published');
  db = fresh(['closed']);
  await voteOnGame(db, { id, vote: 'running', user: ACTOR }, NOW);
  assert.equal(db.tables.pnm_game_imports[0].expires_at, '2027-01-05T00:00:00.000Z', 'a disputed game is not kept longer');
  db = fresh(['closed']);
  assert.equal((await voteOnGame(db, { id, vote: 'closed', user: ACTOR }, NOW)).hidden, true);
  assert.equal(db.tables.pnm_game_imports[0].status, 'review');
  assert.deepEqual(await voteOnGame(db, { id, vote: 'running', user: ACTOR }, NOW), { missing: true }, 'a vote never brings a hidden game back');
  assert.ok((await voteOnGame(db, { id, vote: 'maybe', user: ACTOR }, NOW)).error);
  db = fresh(['closed']);
  assert.match((await voteOnGame(db, { id, vote: 'closed', user: 'new' }, NOW)).error, /After Three Days/, 'two fresh accounts cannot hide a rival bar');
  assert.equal(db.tables.pnm_game_votes.length, 1);
  assert.ok((await voteOnGame(db, { id, vote: 'running', user: 'new' }, NOW)).votes);
  db.tables.pnm_game_votes.push(...Array.from({ length: 15 }, (_, i) => ({ listing_id: 'x' + i, user_id: ACTOR, vote: 'running', voted_at: NOW.toISOString() })));
  assert.match((await voteOnGame(db, { id, vote: 'running', user: ACTOR }, NOW)).error, /Enough Answers/);
  db = fresh(['closed', 'closed', 'running']);
  db.tables.pnm_game_votes[2].user_id = ACTOR;
  assert.deepEqual(await voteOnGame(db, { id, vote: 'none', user: ACTOR }, NOW), { votes: { running: 0, closed: 2 }, hidden: false }, 'taking a word back hides nothing');
  assert.equal(db.tables.pnm_game_votes.length, 2);
  const calls = []; const rpc = { rpc: async (...args) => { calls.push(args); return { error: null }; } };
  assert.equal(await countTap(rpc, { id, kind: 'call' }), true); assert.equal(await countTap(rpc, { id, kind: 'x' }), false);
  assert.deepEqual(calls, [['pnm_game_tap', { p_listing: id, p_kind: 'call' }]], 'a tap carries no player');
  for (const ids of [[], ['x'], Array(15).fill(id), 'x']) assert.ok((await saveGames(db, { ids, on: true, user: ACTOR })).error);
});

test('a saved game reminds its own player once, on its day, before it starts', async () => {
  const saved = (name, over = {}) => ({ user_id: ACTOR, listing_id: name, reminded_on: null, 'pnm_game_imports.status': 'published', 'pnm_game_imports.expires_at': '2027-02-01',
    pnm_game_imports: { name, city: 'Oak Lawn', frequency: 'weekly', pnm_game_sources: { timezone: 'America/Chicago', enabled: true } }, ...over });
  const other = (user_id, rest) => ({ ...saved('FPN At Demma\'s, Friday 7:00 PM'), user_id, ...rest });
  const db = memory({ notifications: [], responsible_gaming_limits: [{ user_id: 'limited', daily_loss_limit: 50 }], notification_preferences: [{ user_id: 'muted', mute_all: true }], pnm_game_saves: [other('limited'), other('muted'), saved('FPN At Demma\'s, Friday 7:00 PM'), saved('FPN At Demma\'s, Saturday 7:00 PM'), saved('FPN At Early, Friday 9:30 AM'), saved('FPN At Sent, Friday 8:00 PM', { reminded_on: '2027-01-01' })] });
  const at = (time) => remindSavedGames(db, new Date('2027-01-01T' + time + ':00Z'));
  assert.deepEqual(await at('16:00'), { due: false });
  assert.equal((await at('14:12')).sent, 0, 'eight in the morning is too early');
  assert.equal((await at('16:12')).sent, 1);
  assert.equal((await at('17:12')).sent, 0, 'once');
  assert.equal(db.tables.notifications.length, 1, 'nobody with a play limit, and nobody who muted us');
  const [notice] = db.tables.notifications;
  assert.deepEqual([notice.user_id, notice.type, notice.message], [ACTOR, 'venue_alert', "FPN At Demma's In Oak Lawn, Tonight 7:00 PM. Call Before You Go."]);
  assert.match(read('pages/api/cron/push-dispatch.js'), /remindSavedGames\(supabase\)\.catch/);
  assert.ok(PUSH_TYPE_KEYS.has(notice.type), 'a player has a switch that turns it off');
});

test('a league has one page for every bar, and both sitemaps list it', async () => {
  const rows = ['A', 'B', 'C'].map((bar) => night(`League At ${bar}, Friday 7:00 PM`, { contact: { organizer: bar === 'A' ? 'Rock N Roll (RnR) Poker League' : 'Rock N Roll Poker League' } })).concat(night('Solo At D, Friday 7:00 PM', { contact: { organizer: 'Solo League' } }));
  assert.deepEqual(await publicGameLeagues(answers(rows)), [{ slug: 'rock-n-roll-poker-league', organizer: 'Rock N Roll Poker League', count: 3, states: ['IL'] }], 'one bar is not a league page');
  assert.equal((await publicLeague(answers(rows), 'rock-n-roll-poker-league', NOW)).games.length, 3);
  assert.equal(leagueSlug("Everybody's Poker League"), 'everybodys-poker-league');
  for (const file of ['pages/sitemap.xml.js', 'src/lib/seo/sitemapBuilders.mjs']) assert.match(read(file), /publicGameLeagues\(supabase\)/, file);
  assert.match(read('pages/hub/home-games/in/[state]/[city].js'), /params\?\.state === 'league'/);
});

test('the live check fails when the poker nights are leaving, not a month later', async () => {
  const ask = (...counts) => { let n = 0; return findPublicGameTrouble({ from: () => { const mine = n++; const q = new Proxy({}, { get: (_, key) => (key === 'then' ? (done) => done({ count: counts[mine], data: mine === 4 ? silent : null, error: null }) : () => q) }); return q; } }, NOW.getTime()); };
  let silent = [];
  assert.equal(await ask(749, 0, 0, 78), null);
  silent = [{ organizer: 'AHL Poker', failing_since: '2026-12-28T05:20:00+00:00' }];
  assert.match(await ask(749, 0, 0, 78), /AHL Poker \(since 2026-12-28\) has not been readable for 3 days/, 'one league of twenty is named');
  silent = [];
  assert.match(await ask(12, 0, 0, 5), /only 12/);
  assert.match(await ask(400, 300, 0, 5), /left the directory/);
  assert.match(await ask(749, 0, 300, 5), /end within 7 days/);
  assert.match(await ask(749, 0, 0, 0), /not working/);
  await assert.rejects(ask(null, 0, 0, 0), /could not be counted/);
  assert.match(read('scripts/ci/home-games-qa-identity.mjs'), /const trouble = await findPublicGameTrouble\(admin\) \|\| await findPublicPageTrouble\(\)/);
});

test('a claimed listing opens the setup form with its nights, and nothing else can fill it', () => {
  const filled = hostPrefill('?from=listing&name=FPN+At+Demma%27s&city=Oak+Lawn&state=IL&days=friday.monday.x&time=19.00', []);
  assert.deepEqual(filled, { name: "FPN At Demma's", city: 'Oak Lawn', state: 'IL', recurring: true, schedule_days: ['friday', 'monday'], start_time: '19:00' });
  for (const bad of ['name=%3Cb%3E&city=Oak+Lawn&state=IL', 'name=Game&city=1+Main+St&state=IL', 'name=Game&city=Joliet&state=Illinois']) assert.equal(hostPrefill('?from=listing&' + bad, []), null, bad);
});

test('a night the league prints and we do not list is added with its street, and published once a second week proves it', async () => {
  const at = (date, venue, town, street, time = '7:00 pm') => `<tr><td>${date}</td><td>${time}</td><td>${venue}</td><td>${town}</td><td><a href="https://www.google.com/maps/place/${street}">x</a></td></tr>`;
  const week = (html) => '<table>' + html + at('Mon 01/04', 'Known Pub', 'Stoughton, MA', '1+Main+St%2C+Stoughton%2C+MA+02072') + '</table>';
  const first = week(at('Sat 01/02', 'Harbor Bar - SATURDAYS', 'Jupiter, FL', '5+Ocean+Ave%2C+Suite+2%2C+Jupiter%2C+FL+33477') + at('Tue 01/05', 'Twice Tavern (Tues)', 'Naples, FL', '9+Bay+St%2C%2C+Naples%2C+FL+34102') + at('Tue 01/12', 'Twice Tavern (Tues)', 'Naples, FL', '9+Bay+St%2C%2C+Naples%2C+FL+34102')
    + at('Sat 01/02', 'DeepStacks USA', 'St. Louis, MO', '1+DeepStacks%2C+St.+Louis%2C+MO+63130') + at('Sat 01/02', 'No Street Inn', 'Jupiter, FL', 'Jupiter%2C+FL'));
  const source = { created_by: ACTOR, timezone: 'America/New_York' };
  const db = memory({ pnm_game_sources: [], pnm_game_contacts: [{ listing_id: 'k', kind: 'bar_league', address: null }], pnm_game_imports: [{ id: 'k', name: 'DeepStacks Poker League At Known Pub, Monday 7:00 PM', city: 'Stoughton', state: 'MA', source_id: 's', status: 'published',
    expires_at: '2027-01-31T00:00:00.000Z', 'pnm_game_contacts.organizer': 'DeepStacks Poker League', pnm_game_contacts: { organizer: 'DeepStacks Poker League', address: null }, pnm_game_sources: source }] });
  const run = (html, now) => confirmLeagueNights(db, { now, feeds: {}, schedules: { 'DeepStacks Poker League': ['https://barpokeropen.com/leagues/deepstacks-poker-league'] }, read: async () => html });
  assert.deepEqual(await run(first, NOW.getTime()), { confirmed: 1, unread: 0, found: 2, published: 1, retimed: 0, doubted: 0, off: 0 });
  assert.equal(db.tables.pnm_game_contacts[0].address, '1 Main St, Stoughton, MA 02072', 'a listed bar gains the street its league prints');
  const added = db.tables.pnm_game_imports.slice(1);
  assert.deepEqual(added.map((row) => [row.name, row.status || 'review']), [['DeepStacks Poker League At Harbor Bar, Saturday', 'review'], ['DeepStacks Poker League At Twice Tavern, Tuesday', 'published']], 'no clock is copied from a league whose clock we cannot trust');
  assert.deepEqual(db.tables.pnm_game_contacts.slice(1).map((row) => row.address), ['5 Ocean Ave, Suite 2, Jupiter, FL 33477', '9 Bay St, Naples, FL 34102']);
  assert.equal(added[1].reviewed_at, undefined, 'nobody is said to have looked');
  for (const row of added) Object.assign(row, { first_seen_at: NOW.toISOString(), status: row.status || 'review', reviewed_at: row.reviewed_at ?? null, 'pnm_game_sources.permission': FOUND_BY_SCHEDULE, 'pnm_game_contacts.organizer': 'DeepStacks Poker League', pnm_game_contacts: { address: 'x' }, pnm_game_sources: source });
  assert.equal(db.tables.pnm_game_sources[0].permission, FOUND_BY_SCHEDULE);
  const later = (date) => week(at('Sat ' + date, 'Harbor Bar', 'Jupiter, FL', '5+Ocean+Ave%2C+Jupiter%2C+FL+33477')).replace('Mon 01/04', 'Mon 01/18');
  assert.equal((await run(later('01/02'), NOW.getTime() + 6 * 86400000)).published, 0, 'a holiday game still printed a week later is not a second week');
  assert.equal((await run(later('01/09'), NOW.getTime() + 7 * 86400000)).published, 0);
  added[0].pnm_game_votes = [{ vote: 'closed' }, { vote: 'closed' }];
  assert.equal((await run(later('01/16'), NOW.getTime() + 10 * 86400000)).published, 0, 'players called it closed, so a person decides');
  added[0].pnm_game_votes = [];
  assert.equal((await run(later('01/16'), NOW.getTime() + 10 * 86400000)).published, 1);
  assert.equal(added[0].status, 'published');
});

test('a league that prints its whole week with every bar\'s phone is read every day, one bar under one name', async () => {
  for (const [typed, name] of [['Crofton Cantina Wednesday', 'Crofton Cantina'], ["TGI Friday's (Charlotte) - Friday", "TGI Friday's"], ['Lincoln Social --> Wednesday Nights', 'Lincoln Social'], ["AJ's Bar and Grill...Sunday", "AJ's Bar and Grill"], ['The Old Fire Station #3 - Wednesday', 'The Old Fire Station #3'], ['The Cedar Stump Pub -Troutman (formally Catawba)', 'The Cedar Stump Pub - Troutman'], ["Gentleman Jim's", "Gentleman Jim's"], ['Cheers @ Rainbow Springs', 'Cheers At Rainbow Springs'], ["Gentlemen's Club", ''], ['The Mens Club - Charlotte', ''], ['Capital Cabaret', '']]) assert.equal(tidyBar(typed), name, typed);
  const tavern = (over) => ({ tavernName: 'Harbor Pub - Monday', city: 'leland', address: '113 Village Road NE', zipcode: ' 28451', tavernPhone: '(910) 555-0142', timezone: 'Eastern Standard Time', tournamentDate: '2027-01-04T00:00:00',
    tournamentList: [{ tournamentDateTime: '2027-01-04T21:00:00' }, { tournamentDateTime: '2027-01-04T19:00:00' }], ...over });
  const wtp = (...rows) => LEAGUE_FEEDS['World Tavern Poker'].nights(JSON.stringify({ data: rows }));
  assert.deepEqual(wtp(tavern()), [{ day: 'Monday', date: '2027-01-04', time: '7:00 PM', venue: 'Harbor Pub', words: 'Harbor Pub Leland', city: 'Leland', state: 'NC', phone: '+19105550142', address: '113 Village Road NE, Leland, NC 28451', several: true, weekly: true, timezone: 'America/New_York' }], 'the first start of the night, in a town spelled as a town');
  assert.equal(wtp(tavern({ city: 'Cookeville', address: '565 S, Jefferson St, Cookeville, TN 38501', zipcode: '38501', timezone: 'Central Standard Time' }))[0].address, '565 S Jefferson St, Cookeville, TN 38501');
  for (const [zipcode, timezone, clock] of [['38501', 'Eastern Standard Time', 'America/Chicago'], ['37862', 'Central Standard Time', 'America/New_York'], ['37355', 'Central Standard Time', 'America/Chicago'], ['37311', 'Eastern Standard Time', 'America/New_York'], ['42301', 'Central Standard Time', 'America/Chicago'], ['46383', 'Eastern Standard Time', 'America/Chicago']]) {
    assert.equal(wtp(tavern({ zipcode, timezone }))[0].timezone, clock, zipcode + ': a state with two clocks');
  }
  assert.equal(wtp(tavern({ city: 'Herndon', zipcode: '20170' }))[0].state, 'VA', 'Northern Virginia shares its first two digits with Washington');
  assert.equal(wtp(tavern({ timezone: 'Mountain Standard Time' }))[0].timezone, 'America/New_York', 'and a state with one clock is never moved by a slip');
  assert.equal(wtp(tavern({ address: 'PO Box 2571' }))[0].address, null, 'a post box is not a door');
  const room = (over, venue) => ({ scheduleType: 'weekly', isActive: true, sessions: [{ isActive: true, startTime: '19:00:00' }], venue: { name: 'Anchor Grill', city: 'Plano', state: 'Texas', zipCode: '75024', streetAddress: '5800 Legacy Dr', streetAddress2: 'C-11', phoneNumber: '(469) 555-0142', email: 'private@mail.example', venueRepresentative: 'Jane Doe', ...venue }, ...over });
  const ahl = LEAGUE_FEEDS['AHL Poker'].nights(JSON.stringify([room(), room({ notes: 'QUALIFIED ONLY' }), room({ notes: 'Coming Soon' }), room({ scheduleType: 'special' }), room({ isActive: false })]), 'https://ahlpoker.com/api/tournaments/date/2027-01-08');
  assert.deepEqual(ahl.map((night) => [night.venue, night.day, night.time, night.state, night.address]), [['Anchor Grill', 'Friday', '7:00 PM', 'TX', '5800 Legacy Dr, Unit C-11, Plano, TX 75024']], 'only a weekly night anybody may join');
  assert.ok(!/Jane|private@/.test(JSON.stringify(ahl)), "a representative's own mailbox never leaves the answer");
  const ipc = LEAGUE_FEEDS['Interstate Poker Club'].nights('<h3>Sunday Tournaments</h3><table><tr><td><a href="LocationDetail.php?locid=780">Rusty Barrel Bar &amp; Grill</a></td><td nowrap>Marietta</td><td nowrap>1:00pm</td></tr></table>', '', NOW.getTime());
  assert.deepEqual(ipc.map((night) => [night.venue, night.city, night.state, night.day, night.date, night.time]), [['Rusty Barrel Bar & Grill', 'Marietta', 'GA', 'Sunday', '2027-01-03', '1:00 PM']]);
  const plain = wtp(tavern({ tavernName: 'Sports Bar & Grill' }), tavern({ tavernName: 'B1 Tavern - Monday' }));
  for (const name of ['Sports Bar & Grill', 'B1 Tavern']) { const game = { name: `World Tavern Poker At ${name}, Monday 7:00 PM`, city: 'Leland', state: 'NC' }; assert.equal(onSchedule(plain, game), true, 'a bar with a plain or short name is still confirmed'); assert.equal(onSchedule(plain, { ...game, city: 'Raleigh' }), false); }
  assert.equal(ipc[0].detail, 'https://interstatepokerclub.com/LocationDetail.php?locid=780');
  const hsp = (path, bar, day, region, city, time, off = 0) => `<a href="/venue/${path}"><h3><strong>${bar}</strong><span>${day}</span></h3><h3>${region}</h3><h3>${city}</h3><h3>${time}</h3><h3><strong>Jo Dealer</strong><span>Nick</span></h3><h2 class="cancel" data-cancelled="${off}"></h2></a>`;
  const stax = LEAGUE_FEEDS['High Stax Poker'].nights('<h3>Venues Today</h3>' + hsp(9, 'Seen Above', 'Monday', 'TX', 'Irving', '7:00 PM') + '<div class="content-box all-venues"></div>'
    + hsp(463, 'Buffalo Wild Wings • Kissimmee', 'Friday', 'CFL', 'Kissimmee', '7:00 PM') + hsp(33, 'Goat Lips Chew &amp; Brewhouse', 'Friday', 'PCOLA', 'Pensacola', '6:30 PM') + hsp(34, 'Off Pub', 'Sunday', 'NC', 'New Bern', '2:00 PM', 1) + hsp(36, 'Events • TX', '', 'TX', '', ''), '', NOW.getTime());
  assert.deepEqual(stax.map((night) => [night.venue, night.city, night.state, night.day, night.date, night.time, night.timezone, night.detail]), [['Buffalo Wild Wings - Kissimmee', 'Kissimmee', 'FL', 'Friday', '2027-01-01', '7:00 PM', 'America/New_York', 'https://www.highstaxpoker.net/venue/463'],
    ['Goat Lips Chew & Brewhouse', 'Pensacola', 'FL', 'Friday', '2027-01-01', '6:30 PM', 'America/Chicago', 'https://www.highstaxpoker.net/venue/33'],
    ['Off Pub', 'New Bern', 'NC', 'Sunday', '2027-01-03', '2:00 PM', 'America/New_York', 'https://www.highstaxpoker.net/venue/34']], 'Pensacola is an hour behind');
  assert.deepEqual(stax.map((night) => Boolean(night.off)), [false, false, true], 'a night that is off this week is marked off');
  assert.ok(!/Dealer|Nick/.test(JSON.stringify(stax)), 'a dealer is not the contact of a bar');
  for (const [organizer, { page, urls }] of Object.entries(LEAGUE_FEEDS)) { const hosts = new Set([page, ...urls(NOW.getTime())].map((url) => new URL(url).origin)); assert.equal(hosts.size, 1, organizer); assert.equal(LEAGUE_FEEDS[organizer].keepOnly === true, [...hosts][0].startsWith('http:'), organizer + ': a page that is not secure may only keep a night'); }

  const source = { url: 'https://worldtavernpoker.com/upcomingevents?findagame=7', created_by: ACTOR, state: 'NC', timezone: 'America/New_York' };
  const end = '2027-01-31T00:00:00.000Z', old = '2026-12-01T00:00:00.000Z';
  const held = (id, name) => ({ id, name: 'World Tavern Poker At ' + name, city: 'Leland', state: 'NC', source_id: 's', status: 'published', expires_at: end, 'pnm_game_contacts.organizer': 'World Tavern Poker', pnm_game_contacts: { organizer: 'World Tavern Poker', address: 'x' }, pnm_game_sources: source });
  const other = { id: 'h', name: 'Harbor Lights Poker, Tuesday 7:00 PM', city: 'Wilmington', state: 'NC', source_id: 'z', status: 'published', expires_at: end, pnm_game_contacts: { organizer: 'Harbor Lights', phone: '+19105550199', address: null } };
  const tables = () => ({ pnm_game_sources: [{ id: 's', read_by: 'person', last_run: old, failed: true, ...source }], pnm_game_contacts: [], pnm_game_imports: [held('k', 'Harbor Pub, Monday 7:00 PM'), held('gone', 'Closed Pub, Monday 7:00 PM'), other] });
  const week = [tavern(), tavern({ tavernName: 'Bayside Pub', address: '9 Bay St', tavernPhone: '(910) 555-0177' }), tavern({ tavernName: 'Bayside Pub', address: '9 Bay St', tavernPhone: '(910) 555-0177', tournamentDate: '2027-01-11T00:00:00' }),
    tavern({ tavernName: 'Lights', address: '4 Pier Rd', tavernPhone: '(910) 555-0199', tournamentDate: '2027-01-05T00:00:00' }), tavern({ tavernName: 'Far Pub', city: 'Nowhere', address: '3 Lost Rd' })];
  const feeds = { 'World Tavern Poker': { ...LEAGUE_FEEDS['World Tavern Poker'], urls: () => ['https://worldtavernpoker.com/1', 'https://worldtavernpoker.com/2'] } };
  const run = (db, second) => confirmLeagueNights(db, { now: NOW.getTime(), schedules: {}, feeds, lookUp: async (_, city) => (city === 'Nowhere' ? null : [34, -78]), readFeed: async (url) => { if (url.endsWith('2')) return second(); return JSON.stringify({ data: week }); } });
  const db = memory(tables());
  assert.deepEqual(await run(db, () => '{"data":[]}'), { confirmed: 1, unread: 0, found: 1, published: 1, retimed: 0, doubted: 0, off: 0 }, 'the other host already has that bar that night, and a town nobody can find is not added');
  const added = db.tables.pnm_game_imports[3];
  assert.deepEqual([added.name, added.city, db.tables.pnm_game_contacts[0].phone, db.tables.pnm_game_contacts[0].address], ['World Tavern Poker At Bayside Pub, Monday', 'Leland', '+19105550177', '9 Bay St, Leland, NC 28451']);
  assert.equal(added.source_id, 's', "a new bar joins its state's own page");
  assert.equal(db.tables.pnm_game_imports[1].expires_at, end, 'a night the league dropped ends on its own date');
  assert.notEqual(db.tables.pnm_game_sources[0].last_run, old, 'and its empty looking page is not asked to keep it');
  const half = memory(tables());
  assert.equal((await run(half, () => { throw Error('down'); })).unread, 1);
  assert.equal(half.tables.pnm_game_sources[0].last_run, old, 'half a league proves nothing about a missing night');
  const shape = memory(tables());
  assert.deepEqual(await run(shape, () => '<html>moved</html>').then(({ unread, confirmed }) => [unread, confirmed]), [1, 1], 'a page that changed its shape is counted as unread');
});

test('a new bar whose league prints its street on another page is opened once, and added only with that street', async () => {
  const feed = LEAGUE_FEEDS['Interstate Poker Club'];
  const row = (id, bar) => `<tr><td><a href="LocationDetail.php?locid=${id}">${bar}</a></td><td nowrap>Marietta</td><td nowrap>7:00pm</td></tr>`;
  const source = { url: 'https://interstatepokerclub.com/LocationDetail.php?locid=1', created_by: ACTOR, state: 'GA', timezone: 'America/New_York' };
  const db = memory({ pnm_game_sources: [], pnm_game_contacts: [], pnm_game_imports: [{ id: 'k', name: 'Interstate Poker Club At Known Pub, Monday 7:00 PM', city: 'Marietta', state: 'GA', source_id: 's', status: 'published', expires_at: '2027-01-31T00:00:00.000Z', 'pnm_game_contacts.organizer': 'Interstate Poker Club', pnm_game_contacts: { address: 'x' }, pnm_game_sources: source }] });
  const opened = [];
  const counts = await confirmLeagueNights(db, { now: NOW.getTime(), schedules: {}, feeds: { 'Interstate Poker Club': { ...feed, urls: () => ['https://interstatepokerclub.com/LocationSearch.php?day=1'] } }, lookUp: async () => [34, -84], readFeed: async (url) => {
    opened.push(url.split('?')[1]);
    if (url.includes('day=')) return '<h3>Monday Tournaments</h3><table>' + row(1, 'Known Pub') + row(2, 'Rusty Barrel') + row(3, 'Streetless Inn') + '</table>';
    return url.endsWith('=2') ? `<div class=tblTopText>Rusty Barrel Bar & Grill</div>\n<table>\n<tr>\n<td width=150><a href='https://www.facebook.com/x/'><img src='x.png' border=0></a></td>\n<td align=left valign=top width=254>138 Powers Ferry Rd<br>Marietta, GA&nbsp;30067<br>6785032385<br>\n   <a href='https://www.facebook.com/x/'>Visit Official Website</a><br>Region: <a href="/LocationSearch.php?region=2">GA North</a></td></tr></table>` : '<p>Coming soon</p>';
  } });
  assert.deepEqual(counts, { confirmed: 1, unread: 0, found: 1, published: 1, retimed: 0, doubted: 0, off: 0 }, 'a page that prints its week by the day has said the game is weekly');
  assert.deepEqual(opened, ['day=1', 'locid=2', 'locid=3'], 'a bar we list is not opened again');
  assert.deepEqual([db.tables.pnm_game_contacts[0].phone, db.tables.pnm_game_contacts[0].address, db.tables.pnm_game_sources[0].url], ['+16785032385', '138 Powers Ferry Rd, Marietta, GA 30067', 'https://interstatepokerclub.com/LocationDetail.php?locid=2']);
  const stax = LEAGUE_FEEDS['High Stax Poker'].place('<a class="address-link" data-address="108 Bartram Oaks Walk Ste 101, Fruit Cove, FL 32259">x</a>');
  assert.deepEqual(stax, { street: '108 Bartram Oaks Walk Ste 101', city: 'Fruit Cove', state: 'FL', zip: '32259' });
});

test('the four leagues whose nights could not be checked are read the way each prints its week', async () => {
  const now = NOW.getTime();
  const bars = (organizer, body) => LEAGUE_FEEDS[organizer].nights(body, '', now).map((night) => [night.day, night.venue, night.city, night.time, night.street]);
  const row = (over) => ({ gameAt: '2027-01-02 14:00:00', canceled: 0, eventType: 1, venueName: 'Corner Tap', venueAddress: '12 Main St', venueCity: 'Largo', venueState: 'FL', hostName: 'Jo Dealer', ...over });
  const gpf = JSON.stringify({ rows: [row(), row({ canceled: 1 }), row({ eventType: 2 })] });
  assert.deepEqual(LEAGUE_FEEDS['Global Poker Federation'].nights(gpf, '', now).map((night) => [night.venue, Boolean(night.off)]), [['Corner Tap', false], ['Corner Tap', true]], 'a cancelled night is marked off');
  assert.ok(!/Dealer/.test(JSON.stringify(LEAGUE_FEEDS['Global Poker Federation'].nights(gpf))));
  assert.deepEqual(bars('Shenanigans Events', "<p>Sundays</p><p>&#8203; Gentleman Jim's @ 1pm</p><p>1324 Lincoln Rd E, Vallejo, CA</p><p>Fridays</p><p>Sporty's Lounge @ 6:30pm</p><p>(Formerly known as Harry's)</p><p>833 Texas Street, Fairfield, CA</p>"),
    [['Sunday', "Gentleman Jim's", 'Vallejo', '1:00 PM', '1324 Lincoln Rd E'], ['Friday', "Sporty's Lounge", 'Fairfield', '6:30 PM', '833 Texas Street']]);
  assert.deepEqual(bars('MAD Poker', "<p>Monday &#8203;</p><p>The Ranger Tavern , game starts at 7:0 0 . 9520 N. Lombard, Portland, OR</p><p>Jo Dealer, Director 503-555-0142</p><p>Brightwood Tavern , game starts at 6:30 . 63010 E Brightwood Br Rd, Brightwood, OR</p><p>Jo Dealer, Director 503-555-0142 ON HOLD UNTIL NEW OWNERSHIP IS COMPLETE</p><p>Tuesday</p><p>Gator's Pub , g ame starts at 1:00 . 11475 Pacific Hwy, Tigard, OR</p>").map((night) => night.slice(0, 3)),
    [['Monday', 'The Ranger Tavern', 'Portland'], ['Tuesday', "Gator's Pub", 'Tigard']], 'a night on hold is not confirmed');
  const mlp = '<h5><strong>Mondays</strong></h5><p dir="ltr"><strong>Smitty\'s Bar</strong><br>209 S Gex St. <br>LaPlata, MO<br>660-555-0142 <br>6:00 &amp; 8:00 </p><h5>Tuesdays</h5><p>Fulton Bowling Lanes<br>530 Commons Drive<br>Fulton, MO 64251<br>6:30 PM</p><h5>Thursdays</h5><p>Fraternal Order of Eagles<br>Aerie #2669<br>1408 N. Morley<br>Moberly, MO 65070</p>';
  const legends = LEAGUE_FEEDS['Missouri Legends Poker League'].nights(mlp, '', now);
  for (const [bar, city, day] of [["Smitty's Bar", 'LaPlata', 'Monday'], ['Fulton Bowling Lanes', 'Fulton', 'Tuesday'], ['Fraternal Order of Eagles Aerie #2669', 'Moberly', 'Thursday']]) {
    for (const other of ['Monday', 'Tuesday', 'Thursday']) assert.equal(onSchedule(legends, { name: `Missouri Legends Poker League At ${bar}, ${other} 6:30 PM`, city, state: 'MO' }), other === day, bar + ' on ' + other);
  }

  const end = '2027-01-31T00:00:00.000Z';
  const held = (organizer, name, city, state, over) => ({ id: name, name, city, state, source_id: 's', status: 'published', expires_at: end, 'pnm_game_contacts.organizer': organizer, pnm_game_contacts: { organizer, address: 'x', phone: null, ...over }, pnm_game_sources: { url: 'https://league.example/x', created_by: ACTOR, state, timezone: US_STATE_TIME_ZONES[state] } });
  const only = (organizer) => ({ [organizer]: LEAGUE_FEEDS[organizer] });
  const http = memory({ pnm_game_sources: [], pnm_game_contacts: [], pnm_game_imports: [held('Missouri Legends Poker League', "Missouri Legends Poker League At Smitty's Bar, Monday 6:00 PM", 'LaPlata', 'MO')] });
  assert.deepEqual(await confirmLeagueNights(http, { now, schedules: {}, feeds: only('Missouri Legends Poker League'), readFeed: async () => mlp, zipOf: async () => { throw Error('never asked'); } }), { confirmed: 1, unread: 0, found: 0, published: 0, retimed: 0, doubted: 0, off: 0 }, 'a page that is not secure keeps a night and adds none');

  const added = memory({ pnm_game_sources: [], pnm_game_contacts: [], pnm_game_imports: [held('Global Poker Federation', 'Global Poker Federation At Old Tap, Monday 7:00 PM', 'Largo', 'FL')] });
  const counts = await confirmLeagueNights(added, { now, schedules: {}, feeds: only('Global Poker Federation'), readFeed: async () => gpf, lookUp: async () => [27.9, -82.7], zipOf: async ({ street, city, state }) => `${street}, ${city}, ${state} 33770` });
  assert.deepEqual([counts.found, added.tables.pnm_game_contacts[0]?.address], [1, '12 Main St, Largo, FL 33770'], 'a street without its ZIP is completed by the Census');
  const census = (matchedAddress) => ({ rest: 0, fetcher: async (url) => ({ ok: true, json: async () => (url.includes('census') ? { result: { addressMatches: [{ matchedAddress, coordinates: { x: -82.7, y: 27.9 } }] } } : []) }) });
  assert.equal(await streetWithZip({ street: '12 Main St', city: 'Largo', state: 'FL' }, census('12 MAIN ST, LARGO, FL, 33770')), '12 Main St, Largo, FL 33770');
  assert.equal(await streetWithZip({ street: '12 Main St', city: 'Largo', state: 'FL' }, census('12 MAIN ST, LARGO, MD, 20774')), null, 'never another state');

  const typo = memory({ pnm_game_sources: [], pnm_game_contacts: [], pnm_game_imports: [held('World Tavern Poker', 'World Tavern Poker At Mill Brewing, Monday 7:00 PM', 'Woodbridge', 'NJ', { phone: '+17325550142' })] });
  const wtp = (tavernPhone) => JSON.stringify({ data: [{ tavernName: 'Mill Brewing', city: 'Woodbridge', address: '8 Main St', zipcode: '28078', tavernPhone, timezone: 'Eastern Standard Time', tournamentDate: '2027-01-04T00:00:00', tournamentList: [{ tournamentDateTime: '2027-01-04T19:00:00' }] }] });
  const read = async (phone) => (await confirmLeagueNights(typo, { now, schedules: {}, feeds: { 'World Tavern Poker': { ...LEAGUE_FEEDS['World Tavern Poker'], urls: () => ['https://worldtavernpoker.com/1'] } }, readFeed: async () => wtp(phone), lookUp: async () => null })).confirmed;
  assert.deepEqual([await read('(732) 555-0142'), await read('(704) 555-0199')], [1, 0], "the bar's own number and day settle a mistyped ZIP, and nothing less does");
});

test('a name printed with a coded apostrophe or dash is still the same bar', () => {
  assert.equal(stillAdvertised('<h1>Pub Poker</h1><p>Wednesday: Zee&#8217;s Tavern &#8211; 7:00 PM</p>', "Pub Poker Championship At Zee's Tavern, Wednesday 7:00 PM"), true);
});

test('one bar cannot be listed twice for one night by a host and a league', async () => {
  const db = memory({ pnm_game_sources: [], pnm_game_contacts: [], pnm_game_imports: [{ id: 'a', name: "Demma's Night, Friday 7:00 PM", city: 'Oak Lawn', state: 'IL', status: 'published', pnm_game_contacts: { phone: '+17085550142', address: null } }, { id: 'b', name: 'Free Poker Network At The Elm, Friday 7:00 PM', city: 'Oak Lawn', state: 'IL', status: 'published', pnm_game_contacts: { phone: LEAGUE_OFFICES.freepokernetwork.phone } }] });
  assert.match((await addFoundGame(db, bar(), ACTOR, NOW)).error, /Already Has That Night: Demma's Night/);
  assert.ok((await addFoundGame(db, bar({ time: '21:30' }), ACTOR, NOW)).id, 'a second game later that night is its own');
  const chain = (street) => bar({ venue_name: 'Draft House ' + street, phone: '(919) 659-5500', permission: FOUND_BY_SCHEDULE, address: `${street} Main St, Oak Lawn, IL 60453` });
  for (const street of ['12', '90']) { assert.ok((await addFoundGame(db, chain(street), ACTOR, NOW)).id, 'a chain with one number and two doors is two bars'); db.tables.pnm_game_imports.at(-1).pnm_game_contacts = db.tables.pnm_game_contacts.at(-1); }
  assert.ok((await addFoundGame(db, bar({ venue_name: 'Oak Pub', phone: null, email: null }), ACTOR, NOW)).id, "two bars reached through one league's office are two bars");
});

test('a printed street is put on the map, and one the map does not know is left alone', async () => {
  const db = memory({ pnm_game_contacts: [{ listing_id: 1, kind: 'bar', address: '5 Ocean Ave, Suite 2, Jupiter, FL 33477', lat: null }, { listing_id: 2, kind: 'bar', address: '9 Nowhere, Naples, FL 34102', lat: null }, { listing_id: 3, kind: 'home_group', address: '7 Secret, Naples, FL 34102', lat: null }] });
  const asked = [];
  const fetcher = async (url) => { asked.push(new URL(url).searchParams.get('address') || new URL(url).searchParams.get('q')); if (url.includes('openstreetmap')) return { ok: true, json: async () => [{ lat: '26.1', lon: '-81.8', address: { 'ISO3166-2-lvl4': 'US-FL', postcode: '34102', road: 'Nowhere' } }] }; return { ok: true, json: async () => ({ result: { addressMatches: url.includes('Ocean') ? [{ matchedAddress: '5 OCEAN AVE, JUPITER, FL, 33477', coordinates: { x: -80.071234567, y: 26.93 } }] : [] } }) }; };
  assert.deepEqual(await placeAddresses(db, { fetcher, rest: 0 }), { placed: 1, unknown: 1 });
  assert.deepEqual([...new Set(asked)].sort(), ['5 Ocean Ave, Jupiter, FL 33477', '9 Nowhere, Naples, FL 34102'], 'a private street is never sent anywhere');
  assert.deepEqual(db.tables.pnm_game_contacts.map((row) => [row.lat, row.lng]), [[26.93, -80.07123], [null, undefined], [null, undefined]]);
});

test('a door the Census does not know is asked of OpenStreetMap, and only the same house number there counts', async () => {
  const at = async (found) => {
    const db = memory({ pnm_game_contacts: [{ listing_id: 1, kind: 'bar', address: '518 Main St, Cando, ND 58324', lat: null }] });
    await placeAddresses(db, { rest: 0, fetcher: async (url) => ({ ok: true, json: async () => (url.includes('census') ? { result: { addressMatches: [] } } : [{ lat: '48.4898085', lon: '-99.2033675', address: { house_number: '518', road: 'Main Street', 'ISO3166-2-lvl4': 'US-ND', postcode: '58324', ...found } }]) }) });
    return db.tables.pnm_game_contacts[0].lat;
  };
  assert.deepEqual([await at({}), await at({ house_number: '51' }), await at({ 'ISO3166-2-lvl4': 'US-SD' }), await at({ postcode: '56501' }), await at({ road: 'South 12th Street' })], [48.48981, null, null, null, null]);
});

test('a street is never cut by the word for a unit, and a door with a letter is still looked up', async () => {
  const asked = [];
  const known = (road, house_number) => ({ rest: 0, fetcher: async (url) => { asked.push(new URL(url).searchParams.get('address') || new URL(url).searchParams.get('q')); return { ok: true, json: async () => (url.includes('census') ? {} : [{ lat: '47.6', lon: '-122.3', address: { road, house_number, 'ISO3166-2-lvl4': 'US-WA', postcode: '98101' } }]) }; } });
  for (const [street, number] of [['1700 Stewart St', '1700'], ['12 Steele Ave', '12'], ['9 Unity Rd', '9'], ['12B Main St', '12B'], ['N6356 Lake Rd', 'N6356']]) {
    const found = await streetWithZip({ street, city: 'Seattle', state: 'WA' }, known(street.slice(street.indexOf(' ') + 1), number));
    assert.equal(asked.at(-1), street + ', Seattle, WA');
    assert.equal(found, /^\d/.test(street) ? street + ', Seattle, WA 98101' : null, street);
  }
  assert.equal(await streetWithZip({ street: '1700 Stewart St', city: 'Seattle', state: 'WA' }, known('Southwest 107th Street', '1700')), null, 'the same number on another road is another door');
  await streetWithZip({ street: '5 Main St, Ste 400', city: 'Seattle', state: 'WA' }, known('Main Street', '5'));
  assert.equal(asked.at(-1), '5 Main St, Seattle, WA');
});

test('a league page cannot lend one bar the street, the town or the week of another', async () => {
  const now = NOW.getTime();
  const names = (organizer, body) => LEAGUE_FEEDS[organizer].nights(body, '', now).map((night) => night.venue);
  assert.deepEqual(names('Shenanigans Events', '<p>Mondays</p><p>Oak Tap @ 7pm</p><p>Address TBA</p><p>Elm Bar @ 7pm</p><p>110 Peabody Rd, Vacaville, CA</p><p>Fridays</p><p>12/19/26 - Ash Bar @ 1pm</p><p>5 Main St, Vallejo, CA</p><p>Specialty Games</p><p>Fir Bar @ 1pm</p><p>6 Main St, Vallejo, CA</p>'), ['Elm Bar']);
  assert.deepEqual(names('MAD Poker', '<p>Monday</p><p>Oak Tap, game starts at 6:30. 1 Main St, Salem, OR</p><p>Jo Dealer</p><p>ON HOLD</p><p>Elm Bar, game starts at 6:30. 2 Main St, Salem, OR</p>'), ['Elm Bar']);
  assert.equal(LEAGUE_FEEDS['MAD Poker'].nights('<p>Tuesday</p><p>Park City Pub, game starts at 7:00. 8025 NE Sandy Blvd Portland, OR</p>', '', now)[0].city, 'Portland', 'a missing comma');
  const lodge = LEAGUE_FEEDS['Missouri Legends Poker League'].nights('<h5>Thursdays</h5><p>Eagles Lodge<br>1 Main St<br>La Plata, MO</p>', '', now);
  for (const [city, here] of [['LaPlata', true], ['Mexico', false]]) assert.equal(onSchedule(lodge, { name: 'Missouri Legends Poker League At Eagles Lodge, Thursday 6:30 PM', city, state: 'MO' }), here, city);
  const rows = [{ gameAt: null }, { gameAt: 5 }, { gameAt: '2027-01-02 14:00:00', venueCity: 'Largo (N' }, { gameAt: '2027-01-02 14:00:00', venueCity: 'Largo' }].map((row) => ({ eventType: 1, venueName: 'Corner Tap', venueAddress: '12 Main St', venueState: 'FL', venueCity: 'Largo', ...row }));
  assert.ok(names('Global Poker Federation', JSON.stringify({ rows })).length >= 1, 'one broken row does not lose the league');
});

test('a league page built to be slow is read in a moment, and a slow map service stops at the end of its time', async () => {
  for (const piece of [' game starts at 1.', '<br', '<script', '<']) {
    const began = Date.now();
    LEAGUE_FEEDS['MAD Poker'].nights('<p>Monday</p>' + piece.repeat(Math.floor(500000 / piece.length)), '', NOW.getTime());
    assert.ok(Date.now() - began < 3000, piece + ' took ' + (Date.now() - began));
  }
  const games = Array.from({ length: 7 }, (_, i) => ({ id: 'g' + i, name: `Global Poker Federation At Tap Number${i}, Saturday 2:00 PM`, city: 'Largo', state: 'FL', source_id: 's', status: 'published', expires_at: '2027-01-31T00:00:00.000Z', 'pnm_game_contacts.organizer': 'Global Poker Federation', pnm_game_contacts: { address: null, phone: null }, pnm_game_sources: { url: 'https://www.gpf.poker/', created_by: ACTOR, state: 'FL' } }));
  const body = JSON.stringify({ rows: games.map((_, i) => ({ gameAt: '2027-01-02 14:00:00', eventType: 1, venueName: 'Tap Number' + i, venueAddress: i + ' Main St', venueCity: 'Largo', venueState: 'FL' })) });
  const tried = async (day, until) => { const asked = []; await confirmLeagueNights(memory({ pnm_game_sources: [], pnm_game_contacts: [], pnm_game_imports: structuredClone(games) }), { now: NOW.getTime() + day * 86400000, until, schedules: {}, feeds: { 'Global Poker Federation': LEAGUE_FEEDS['Global Poker Federation'] }, readFeed: async () => body, zipOf: async ({ street }) => { asked.push(street); return null; } }); return asked; };
  assert.deepEqual(await tried(0, 0), []);
  assert.equal(new Set([...await tried(0), ...await tried(1)]).size, 7, 'streets nobody can complete never hold back the others');
});

test('a map never answers with the other side of town, another road, or two doors far apart', async () => {
  const at = (x, y, matchedAddress) => ({ matchedAddress, coordinates: { x, y } });
  const census = (...addressMatches) => ({ rest: 0, fetcher: async (url) => ({ ok: true, json: async () => (url.includes('census') ? { result: { addressMatches } } : []) }) });
  const found = async (street, ...answers) => Boolean(await streetWithZip({ street, city: 'Town', state: 'MN' }, census(...answers.map(([line, x = -94, y = 45]) => at(x, y, line + ', TOWN, MN, 56379')))));
  for (const [street, answer, right] of [
    ['736 S Benton Dr', '736 BENTON DR N', false], ['464 SW Port Rd', '464 SE PORT RD', false], ['98 MN-8', '98 8TH AVE SE', false], ['131 Forks of The River Parkway', '131 RIVERPARK WAY', false],
    ['736 South Benton Dr', '736 S BENTON DR', true], ['104 E. Third Street', '104 E 3RD ST', true], ['104 E. Third Street', '104 E 3RD AVE', false], ['19330 SW 83 Place Rd', '19330 SW 83RD PLACE RD', true], ['4904 West Ave', '4904 WEST AVE', true],
    ['5506 Hartford Rd', '5506 HARFORD RD', true], ['12 Avenue E', '12 AVE E', true], ['12 E St', '12 E ST', true], ['1200 N St NW', '1200 N ST NW', true], ['1200 N St NW', '1200 M ST NW', false], ['100 Lane Ave', '100 LANE AVE', true],
    ['100 Parkway', '100 PARKWAY', true], ['100 N.W. 5th St', '100 NW 5TH ST', true], ["100 O'Brien Rd", '100 O BRIEN RD', true], ['100 McDonald Rd', '100 MC DONALD RD', true], ['100 MLK Blvd', '100 MARTIN LUTHER KING JR BLVD', true],
    ['100 Eleventh St', '100 11TH ST', true], ['100 S Main St Bldg E', '100 S MAIN ST', true], ['100 Northwest Hwy', '100 W NORTHWEST HWY', true],
    ['100 Park Ave', '100 PARK ST', false], ['100 1st St', '100 1ST AVE', false], ['100 County Road 5', '100 STATE HWY 5', false], ['100 Morris St', '100 NORRIS ST', false], ['100 State St', '100 MAIN ST', false], ["150 King's Highway", '150 KINGS HWY', true], ['608 MN-2', '608 STATE HWY 2', true], ['20833 Hwy 410 E', '20833 STATE RTE 410', true],
  ]) assert.equal(await found(street, [answer]), right, street + ' answered by ' + answer);
  assert.equal(await found('301 W US Highway 136', ['301 US HWY 136'], ['301 E US HWY 136']), false, 'the road without its side may be the other side');
  assert.equal(await found('2138 Main Blvd', ['2138 MAIN BLVD N', -94, 45], ['2138 MAIN BLVD N', -94, 45.1]), false, 'two doors seven miles apart');
});

test('Rock N Roll prints its bars on one page and its week on another, and no player or dealer is kept', async () => {
  const now = Date.parse('2027-01-02T03:00:00Z');
  const bar = (slug, name, street) => `<a href="/${slug}" title="${name}"\n   class="locations-holder"\n style="x"><h3>${name}</h3><div><span>${street}</span></div></a>`;
  const card = (when, slug, hours) => `<h3>${when}</h3>\n <a href="/${slug}"><div class="event-name">x</div></a><div>Dealers: Jo Dealer</div><div class="stat-number">${hours}</div><div>Sam Player</div>`;
  const body = bar('jacks', 'Jack&#x2019;s Rum Bar &amp; Grille - Davie - Mondays', '3890 Davie Road Davie') + bar('bobs', "Bob G's Wings n Things SATURDAYS", '9060 W Commercial Blvd')
    + card('Today', 'bobs', '6:30 pm - 11:00 pm') + card('Monday, January 4, 2027', 'jacks', '12:30 pm - 4:30 pm') + card('Monday, January 4, 2027', 'gone', '6:00 pm - 9:00 pm');
  const nights = LEAGUE_FEEDS['Rock N Roll Poker League'].nights(body, '', now);
  assert.deepEqual(nights.map((n) => [n.day, n.date, n.time, n.venue, n.city, n.street]), [['Friday', '2027-01-01', '6:30 PM', "Bob G's Wings n Things", 'Sunrise', '9060 W Commercial Blvd'], ['Monday', '2027-01-04', '12:30 PM', "Jack's Rum Bar & Grille", 'Davie', '3890 Davie Road']], 'today is today in Florida');
  assert.ok(!/Dealer|Player/.test(JSON.stringify(nights)));
  const tomorrow = (at) => LEAGUE_FEEDS['Rock N Roll Poker League'].nights(bar('bobs', "Bob G's", '9060 W Commercial Blvd') + card('Tomorrow', 'bobs', '6:30 pm - 11:00 pm'), '', Date.parse(at))[0].date;
  assert.deepEqual([tomorrow('2027-03-14T04:30:00Z'), tomorrow('2027-11-07T04:30:00Z')], ['2027-03-14', '2027-11-08'], 'a clock change does not move tomorrow');
  assert.throws(() => LEAGUE_FEEDS['Rock N Roll Poker League'].nights(card('Today', 'bobs', '6:30 pm - 11:00 pm'), '', now), /Changed/, 'a bar list that changed its shape is a page not read');
});

const week = (organizer, body) => LEAGUE_FEEDS[organizer].nights(body, '', NOW.getTime()).map((night) => [night.day, night.time, night.venue, night.city, night.state]);
const fpnBars = (...rows) => JSON.stringify({ data: rows.map(([alias, name, city, state, lng = '-97']) => ({ alias, name, city, state, lng, address: '1 Main St' })) });
const fpnGames = (...rows) => JSON.stringify({ data: { items: rows.map(([alias, start_date, start_time, name = 'Sun Jan 03 2027']) => ({ name, start_date, start_time, venue: { alias }, top_players: [{ name: 'Pat Player' }] })) } });
test('Free Poker Network is read from its list of bars and its nights by date, and only a weekly night counts', async () => {
  const feed = LEAGUE_FEEDS['Free Poker Network'];
  const bars = fpnBars(['tap', 'Corner’s Tap & Grill', 'Plano', 'Il'], ['two', 'Two Games Bar', 'Fargo', 'ND'], ['west', 'Edge Saloon', 'Medora', 'ND', '-103.5'], ['web', 'Play Online', 'Cloud City', 'Earth', null]);
  const nights = feed.nights(bars + '\n' + fpnGames(['tap', '2027-01-03', '19:00:00'], ['two', '2027-01-03', '18:00:00'], ['two', '2027-01-03', '15:00:00'], ['west', '2027-01-03', '14:00:00'], ['web', '2027-01-03', '16:00:00'], ['tap', '2027-01-04', '12:00:00', "Captain's Table"], ['gone', '2027-01-03', '12:00:00']));
  assert.deepEqual(nights.map((night) => [night.day, night.time, night.venue, night.city, night.state, Boolean(night.several)]),
    [['Sunday', '7:00 PM', "Corner's Tap & Grill", 'Plano', 'IL', false], ['Sunday', '3:00 PM', 'Two Games Bar', 'Fargo', 'ND', true], ['Sunday', '2:00 PM', 'Edge Saloon', 'Medora', 'ND', false]]);
  assert.ok(!/Pat Player/.test(JSON.stringify(nights)));
  assert.equal(nights[2].detail, undefined, 'a bar whose clock is not certain is confirmed and never added');
  assert.throws(() => feed.nights(fpnBars() + '\n' + fpnGames()), /Changed/);
  assert.throws(() => feed.nights(bars + '\n{"data":{"games":[]}}'));
  const page = (phone) => `<p>● 12 Main St, Plano, IL 60545, USA, Plano, IL, 60545</p>${phone ? `<a href="tel:${phone}">call</a>` : ''}<a href="tel:7012939400">701-293-9400</a>`;
  assert.deepEqual(feed.place(page('6305550142')), { street: '12 Main St, Plano, IL 60545, USA', city: 'Plano', state: 'IL', zip: '60545', phone: '+16305550142' });
  assert.equal(feed.place(page('')).phone, undefined, 'the league office is not the bar');
  // The list of bars is read once for ten pages, and a new bar is added under a name made of plain words.
  const db = memory({ pnm_game_sources: [], pnm_game_contacts: [], pnm_game_imports: [{ id: 'g', name: 'Free Poker Network At Two Games Bar, Sunday 3:00 PM', city: 'Fargo', state: 'ND', source_id: 's', status: 'published', expires_at: '2027-01-31T00:00:00.000Z', 'pnm_game_contacts.organizer': 'Free Poker Network', pnm_game_contacts: { address: 'x', phone: null }, pnm_game_sources: { url: 'https://freepokernetwork.com/venues/two', created_by: ACTOR, state: 'ND' } }] });
  const asked = [];
  const counts = await confirmLeagueNights(db, { now: NOW.getTime(), schedules: {}, feeds: { 'Free Poker Network': feed }, lookUp: async () => [41, -88], zipOf: async () => null,
    readFeed: async (url) => { asked.push(url); return url.endsWith('/map') ? bars : url.includes('/upcoming-games') ? fpnGames(['tap', /page=1&/.test(url) ? '2027-01-03' : '2027-01-10', '19:00:00'], ['two', '2027-01-03', '15:00:00']) : page('6305550142'); } });
  assert.deepEqual([counts.confirmed, counts.found, counts.published, counts.unread], [1, 1, 1, 0]);
  assert.equal(asked.length, 12, 'the bars once, ten pages and the new bar');
  assert.deepEqual(db.tables.pnm_game_imports[1].name, "Free Poker Network At Corner's Tap & Grill, Sunday", 'one known start is too few to trust the clock of the page');
  assert.deepEqual([db.tables.pnm_game_contacts[0].address, db.tables.pnm_game_contacts[0].phone], ['12 Main St, Plano, IL 60545', '+16305550142']);
});

test('the leagues that keep a WordPress calendar are read from it, without its single events', () => {
  const event = (title, start_date, venue = []) => ({ title, start_date, status: 'publish', all_day: false, url: 'https://league.example/event/x/2027-01-06/', venue, organizer: [{ email: 'host@league.example' }] });
  const rocky = JSON.stringify({ total_pages: 1, events: [event('(Loveland) Wednesday Night Poker at Corner&#8217;s Grill &#8211; Rocky Mountain Poker Venues', '2027-01-06 18:00:00'),
    event('(Denver) Wednesday Night Poker at The Hill Inn &#8211; Rocky Mountain Poker Venues', '2027-01-06 19:00:00', { venue: 'Hill Inn', address: '12 Elm Street', city: 'Denver', zip: '80212', phone: '(303) 555-0142' }),
    event('(Timnath) Tuesday Night Poker at Mill &#8211; Rocky Mountain Poker Venues', '2027-01-05 17:00:00', { venue: 'Mill Works &#8211; Timnath', address: '4 Main Street', city: 'Timnath', zip: '80547' }),
    event('(Loveland) Brewery Quarterly Poker Tournament &#8211; Rocky Mountain Poker Venues', '2027-01-04 17:30:00', { venue: 'Brewery', city: 'Loveland' })] });
  assert.deepEqual(week('Rocky Mountain Poker Venues', rocky), [['Wednesday', '6:00 PM', "Corner's Grill", 'Loveland', 'CO'], ['Wednesday', '7:00 PM', 'The Hill Inn', 'Denver', 'CO'], ['Tuesday', '5:00 PM', 'Mill Works', 'Timnath', 'CO']]);
  const hill = LEAGUE_FEEDS['Rocky Mountain Poker Venues'].nights(rocky)[1];
  assert.deepEqual([hill.address, hill.phone, /host@/.test(JSON.stringify(hill))], ['12 Elm Street, Denver, CO 80212', '+13035550142', false]);
  const allIn = JSON.stringify({ total_pages: 1, events: [event('Keg&#8217;s Public House', '2027-01-07 19:00:00', { venue: 'Kegs', address: '10 Oak Xing', city: 'Woodstock', state: 'GA', zip: '30114' }), event('Monthly &#8211; Kegs &#8211; 2pm', '2027-01-03 14:00:00', { venue: 'Kegs' }), event('Kegs Ladies Event', '2027-01-09 14:00:00', { venue: 'Kegs', city: 'Woodstock' })] });
  assert.deepEqual(week('All In Poker League', allIn), [['Thursday', '7:00 PM', "Keg's Public House", 'Woodstock', 'GA']]);
  assert.equal(LEAGUE_FEEDS['All In Poker League'].nights(allIn)[0].address, null, 'its typed ZIP is not trusted');
  for (const body of ['{"total_pages":2,"events":[]}', '{"data":[]}']) assert.throws(() => week('Rocky Mountain Poker Venues', body), /Changed/);
});

test('seven leagues that print a plain week are read the way each prints it', () => {
  const nqv = '<p>Monday</p><p>-</p><p>Sunday</p><h3>Monday</h3><table><tr><td><a href="venues/610" title="1 Main St, Cocoa, FL 32922&lt;br /&gt;">Sam\'s Bar &amp; Grill (smoking venue)</a></td><td><a href="venues/610">Noon</a></td><td><a href="city&#35;x">Cocoa/Port St. John</a></td></tr></table><h3>Friday</h3><table><tr><td><a href="venues/12">Dock House</a></td><td><a href="venues/12">11:30 AM</a></td><td>Cocoa Village</td></tr></table>';
  assert.deepEqual(week('Not Quite Vegas', nqv), [['Monday', '12:00 PM', "Sam's Bar & Grill", 'Cocoa', 'FL'], ['Friday', '11:30 AM', 'Dock House', 'Cocoa', 'FL']]);
  assert.deepEqual(LEAGUE_FEEDS['Not Quite Vegas'].place('<h1>Dock House - Cocoa</h1><p>(321) 555-0142</p><p>12 Pine Dr # 83, Cocoa, FL 32922</p>'), { street: '12 Pine Dr # 83', city: 'Cocoa', state: 'FL', zip: '32922', phone: '(321) 555-0142' });

  const tgl = '<p>VENUES</p><p>Corner Sports Bar</p><p>- Sundays - Early Registration 1-1:30pm w/ 1st game 2pm &amp; 2nd game following</p><p>- Tuesdays - Early Registration 6-6:30pm w/ 1st game 7pm</p><p>12 Main St, Shelbyville, TN 37160</p><p>Smyrna Tap</p><p>- Mondays - Early Registration 6-6:30pm w/ 1st game 7pm</p><p>55 South Lowry Street Smyrna, TN 37167</p><p>Pat Host - (615) 555-0142</p>';
  assert.deepEqual(week('The Gamblers League', tgl), [['Sunday', '2:00 PM', 'Corner Sports Bar', 'Shelbyville', 'TN'], ['Tuesday', '7:00 PM', 'Corner Sports Bar', 'Shelbyville', 'TN'], ['Monday', '7:00 PM', 'Smyrna Tap', 'Smyrna', 'TN']]);
  const [first, , last] = LEAGUE_FEEDS['The Gamblers League'].nights(tgl, '', NOW.getTime());
  assert.deepEqual([first.several, last.address, /Pat Host|5550142/.test(JSON.stringify([first, last]))], [true, '55 South Lowry Street, Smyrna, TN 37167', false]);

  const fra = (day, ...rows) => `<h2 class="fre-schedule-day">${day}</h2><ul>` + rows.map(([at, bar]) => `<li><span class="fre-schedule-time">${at}</span> <span class="fre-schedule-venue"> <a href="https://www.freerollatlanta.com/venue/${bar.toLowerCase()}/">${bar}</a></span></li>`).join('') + '</ul>';
  const atlanta = fra('Saturday 1/2', ['1:00 PM', 'Corner'], ['3:00 PM', 'Corner']) + fra('Monday 1/5', ['7:00 PM', 'Wrongday']) + fra('Sunday 3/7', ['7:00 PM', 'Faraway']);
  assert.deepEqual(week('Freeroll Atlanta', atlanta), [['Saturday', '1:00 PM', 'Corner', 'Atlanta', 'GA']], 'a date on another weekday, or months away, is not read');
  assert.equal(LEAGUE_FEEDS['Freeroll Atlanta'].nights(atlanta, '', NOW.getTime())[0].several, true);

  const card = (bar, start, label = 'Weekly Tournament') => `<article class="venue-card"><h3> <a href="/pages/venues/profile.cfm?id=CTAB12"> ${bar} </a></h3><p class="venue-location"><span>&#9679;</span> Long Branch , NJ </p><p>${label}</p><span class="venue-time-label">Early Bonus By</span> <strong>7:30 PM</strong><span class="venue-time-label">Start Time</span> <strong>${start}</strong></article>`;
  assert.deepEqual(week('Down To The Felt Amateur Poker League', `<h2>Thursday</h2>${card('Nip &amp; Tap', '8:00 PM')}${card('Final Room', '4:00 PM', 'Tournament Of Champions')}`), [['Thursday', '8:00 PM', 'Nip & Tap', 'Long Branch', 'NJ']]);
  const felt = LEAGUE_FEEDS['Down To The Felt Amateur Poker League'].place('<p>Address</p><p>23 Norwood Ave</p><p>Long Branch,<br>NJ 07740</p><p>Phone</p><p>732.555.0142</p>');
  assert.deepEqual([felt.street, felt.city, felt.zip, usPhone(felt.phone)], ['23 Norwood Ave', 'Long Branch', '07740', '+17325550142']);

  const ppl = '<p>Mondays: The SOCIAL bar &amp; grill</p><p>7:00 &amp; 9:30 13410 W 62nd Ter.</p><p>Tuesdays: Mr T\'z Bar &amp; Grill</p><p>7:00 &amp; 10:00 10400 Mastin St. OP, KS</p><p>Wednesdays: To be determined: Accepting New Bar Venues</p><p>Thursdays: CornersBar&amp;Grill</p><p>7:00&amp;10:00 12227 w 87th St. Lenexa,KS</p><p>Fridays: Unknown Town Bar</p><p>7:00 11 Oak St</p>';
  assert.deepEqual(week('Prestige Poker League', ppl), [['Monday', '7:00 PM', 'The SOCIAL bar & grill', 'Shawnee', 'KS'], ['Tuesday', '7:00 PM', "Mr T'z Bar & Grill", 'Overland Park', 'KS'], ['Thursday', '7:00 PM', 'Corners Bar & Grill', 'Lenexa', 'KS']]);

  const ppc = '<p>Zed\'s Tavern</p><p>10 Park Rd</p><p>Charlotte, NC 28210</p><p>704-555-0142</p>\n<p>Monday: Zed&#8217;s &#8211; 8:00 PM</p><p>Friday:</p><p>Zed\'s Tavern &#8211; Pat Winner</p>';
  assert.deepEqual(week('Pub Poker Championship', ppc), [['Monday', '8:00 PM', "Zed's Tavern", 'Charlotte', 'NC']]);
  assert.throws(() => week('Pub Poker Championship', '<p>Monday: Zed&#8217;s &#8211; 8:00 PM</p>'), /Changed/);

  const epl = '<p>Sundays | 4:30 pm</p><p>Costa - 10 S. Main Street</p><p>Venue Prize: $50</p><p>Wednesdays | 6:30 pm</p><p>Kegs and Barrels</p><p>61 S. Buffalo #110</p>';
  assert.deepEqual(LEAGUE_FEEDS["Everybody's Poker League"].nights(epl, '', NOW.getTime()).map((night) => [night.day, night.time, night.venue, night.street]), [['Sunday', '4:30 PM', 'Costa', '10 S. Main Street'], ['Wednesday', '6:30 PM', 'Kegs & Barrels', '61 S. Buffalo #110']]);
  // A page in another shape gives nothing, never a wrong night.
  for (const organizer of ['Not Quite Vegas', 'The Gamblers League', 'Freeroll Atlanta', 'Down To The Felt Amateur Poker League', 'Prestige Poker League', "Everybody's Poker League"]) assert.deepEqual(week(organizer, '<h1>New Site</h1><p>Poker Every Monday At 7:00 PM</p><p>Corner Tap, 12 Main St</p>'), [], organizer);
});

test('a bar that moved its start is shown at the new one, unless the whole page moved', async () => {
  const game = (i, time) => ({ id: 'g' + i, name: `Global Poker Federation At Number${i} Tap, Saturday ${time}`, city: 'Largo', state: 'FL', source_id: 's', status: 'published', expires_at: '2027-01-31T00:00:00.000Z', 'pnm_game_contacts.organizer': 'Global Poker Federation', pnm_game_contacts: { address: 'x', phone: null }, pnm_game_sources: { url: 'https://www.gpf.poker/', created_by: ACTOR, state: 'FL' } });
  const after = async (times, more = []) => {
    const db = memory({ pnm_game_sources: [], pnm_game_contacts: [], pnm_game_imports: times.map((time, i) => game(i, time)) });
    const rows = times.map((_, i) => ({ gameAt: '2027-01-02 18:30:00', eventType: 1, venueName: `Number${i} Tap`, venueAddress: '1 Main St', venueCity: 'Largo', venueState: 'FL' })).concat(more);
    const { retimed } = await confirmLeagueNights(db, { now: NOW.getTime(), schedules: {}, feeds: { 'Global Poker Federation': LEAGUE_FEEDS['Global Poker Federation'] }, readFeed: async () => JSON.stringify({ rows }), zipOf: async () => null });
    return [retimed, db.tables.pnm_game_imports[0].name.split(', ')[1]];
  };
  assert.deepEqual(await after(['7:00 PM', '6:30 PM', '6:30 PM']), [1, 'Saturday 6:30 PM']);
  assert.deepEqual(await after(['7:00 PM', '6:30 PM', '6:30 PM'], [{ gameAt: '2027-01-09 19:00:00', eventType: 1, venueName: 'Number0 Tap', venueAddress: '1 Main St', venueCity: 'Largo', venueState: 'FL' }]), [0, 'Saturday 7:00 PM'], 'a start still printed on another date stays');
  const moved = (games, rows) => {
    const body = JSON.stringify({ rows: rows.map(([gameAt, venueCity = 'Largo']) => ({ gameAt: '2027-01-' + gameAt + ':00', eventType: 1, venueName: 'Corner Tap', venueAddress: '1 Main St', venueCity, venueState: 'FL' })) });
    const db = memory({ pnm_game_sources: [], pnm_game_contacts: [], pnm_game_imports: games.map(([when, city = 'Largo'], i) => ({ ...game(i, '7:00 PM'), name: 'Global Poker Federation At Corner Tap, ' + when, city })) });
    return confirmLeagueNights(db, { now: NOW.getTime(), schedules: {}, feeds: { 'Global Poker Federation': LEAGUE_FEEDS['Global Poker Federation'] }, readFeed: async () => body, zipOf: async () => null, lookUp: async () => null }).then(() => db.tables.pnm_game_imports.slice(0, games.length).map((row) => row.name.split(', ')[1]));
  };
  assert.deepEqual(await moved([['Saturday 7:00 PM', 'Tampa'], ['Saturday 8:00 PM', 'Ocala']], [['02 20:00', 'Ocala']]), ['Saturday 7:00 PM', 'Saturday 8:00 PM'], 'one town never sets the clock of another');
  assert.deepEqual(await moved([['Saturday 7:00 PM', 'Tampa'], ['Saturday 7:00 PM', 'Ocala']], [['02 19:00', 'Ocala'], ['02 18:30', 'Tampa']]), ['Saturday 6:30 PM', 'Saturday 7:00 PM']);
  assert.deepEqual(await moved([['Saturday 4:00 PM'], ['Saturday 7:00 PM']], [['02 16:30'], ['02 19:30']]), ['Saturday 4:00 PM', 'Saturday 7:00 PM'], 'two starts a night are left alone');
  assert.deepEqual(await moved([['Saturday 7:00 PM']], [['02 16:30'], ['02 19:30']]), ['Saturday 7:00 PM']);
  assert.deepEqual(await moved([['2nd Saturday 7:00 PM']], [['16 15:00']]), ['2nd Saturday 7:00 PM'], 'a monthly night never takes another week');
  const ahl = JSON.stringify([{ scheduleType: 'weekly', isActive: true, sessions: [{ isActive: true, startTime: '16:00' }, { isActive: true, startTime: '19:00' }], venue: { name: 'Corner Tap', city: 'Plano', state: 'TX', zipCode: '75093', streetAddress: '1 Main St' } }]);
  assert.equal(LEAGUE_FEEDS['AHL Poker'].nights(ahl, 'https://ahlpoker.com/api/tournaments/date/2027-01-02')[0].several, true, 'a league that prints two sessions says so');
  assert.deepEqual(await after(['7:00 PM', '7:00 PM', '7:00 PM']), [0, 'Saturday 7:00 PM']);
});

test('a town with only bar nights never tells a player to request a seat, and both copies of the questions are one', () => {
  const page = readFileSync('pages/hub/home-games/in/[state]/[city].js', 'utf8');
  assert.match(page, /const barsOnly = games\.length === 0;/);
  assert.match(page, /mainEntity: cityFaqs\.map/);
  assert.match(page, /faqs=\{cityFaqs\}/);
  assert.equal(page.split('How Do I Request A Seat In A').length, 2, 'the question is written once');
  const bars = page.slice(page.indexOf('barsOnly ? ['), page.indexOf('] : [', page.indexOf('barsOnly ? [')));
  assert.ok(bars.length > 100 && !/Request A Seat|Message The Host/.test(bars));
});

test('a night a league calls off is shown as off, and one it calls on again is taken back', async () => {
  const now = NOW.getTime();
  for (const [line, date] of [['*No game on 12/15/26*', null], ['No Game on 1/12/27', '2027-01-12'], ['*No game on 1/12*', '2027-01-12'], ['No poker on New Year’s Day', '2027-01-01'], ['No game limits', null], ['No game on 13/45/27', null]]) assert.equal(calledOff(line, now), date, line);
  const shen = LEAGUE_FEEDS['Shenanigans Events'].nights("<p>Fridays</p><p>Sporty's Lounge @ 6:30pm</p><p>*No game on 1/8/27*</p><p>833 Texas Street, Fairfield, CA</p>", '', now);
  assert.deepEqual(shen.map((night) => [night.venue, night.date, Boolean(night.off)]), [["Sporty's Lounge", '2027-01-01', false], ["Sporty's Lounge", '2027-01-08', true]]);

  const game = { name: 'Some League At Corner Tap, Monday 7:00 PM', frequency: 'weekly', timezone: 'America/Chicago' };
  const noon = new Date('2027-01-04T18:00:00Z');
  const off = nextNight({ ...game, closed: ['2027-01-04'] }, noon);
  assert.deepEqual([off.date, offLabel(off), nightLabel(off, game.name)], ['2027-01-11', 'No Game Tonight', 'Mon, Jan 11 7:00 PM']);
  assert.equal(offLabel(nextNight(game, noon)), '');
  assert.equal(offLabel(nextNight({ ...game, closed: ['2027-01-11'] }, noon)), '', 'a later closed week does not hide tonight');

  const source = { url: 'https://www.highstaxpoker.net/venues', created_by: ACTOR, state: 'NC', timezone: 'America/New_York' };
  const db = memory({ pnm_game_sources: [], pnm_game_contacts: [], pnm_game_imports: [{ id: 'k', name: 'High Stax Poker At Off Pub, Sunday 2:00 PM', city: 'New Bern', state: 'NC', source_id: 's', status: 'published', expires_at: '2027-01-31T00:00:00.000Z', 'pnm_game_contacts.organizer': 'High Stax Poker', pnm_game_contacts: { address: 'x' }, pnm_game_sources: source }] });
  const page = (flag) => `<div class="all-venues"></div><a href="/venue/34"><h3><strong>Off Pub</strong><span>Sunday</span></h3><h3>NC</h3><h3>New Bern</h3><h3>2:00 PM</h3><h2 data-cancelled="${flag}"></h2></a>`;
  const run = (flag, at) => confirmLeagueNights(db, { now: at, schedules: {}, feeds: { 'High Stax Poker': LEAGUE_FEEDS['High Stax Poker'] }, lookUp: async () => [35, -77], readFeed: async () => { if (flag === null) throw Error('down'); return page(flag); } });
  assert.equal((await run(1, now)).off, 1);
  assert.deepEqual(db.tables.pnm_game_closures.map((row) => [row.listing_id, row.off_on]), [['k', '2027-01-03']]);
  assert.equal(db.tables.pnm_league_reads[0].failing_since, null, 'a league with one night, called off, was still read');
  await run(null, now + 1000);
  assert.equal(db.tables.pnm_game_closures.length, 1, 'a page that did not answer takes nothing back');
  const since = db.tables.pnm_league_reads[0].failing_since;
  assert.ok(since);
  await run(null, now + 86400000);
  assert.equal(db.tables.pnm_league_reads[0].failing_since, since, 'the first failure is kept');
  assert.equal((await run(0, now + 86400000 + 1000)).off, 0);
  assert.deepEqual([db.tables.pnm_game_closures.length, db.tables.pnm_league_reads[0].failing_since], [0, null]);
});

test('a game goes into a calendar on its own town\'s clock, twelve nights at most, without its closed dates', async () => {
  const row = (over) => ({ id: 'a', name: 'Corner League At Bar, With Comma, Monday 7:00 PM', state: 'IL', frequency: 'weekly', status: 'published', 'pnm_game_sources.enabled': true, expires_at: '2027-02-01T00:00:00.000Z',
    pnm_game_sources: { state: 'IL', timezone: 'America/Chicago' }, pnm_game_closures: [{ off_on: '2027-01-04' }, { off_on: '2027-01-18' }], pnm_game_contacts: { kind: 'bar', phone: '+17085550142', address: '9 Main St, Joliet, IL 60431' }, ...over });
  const file = (over) => nightCalendar(memory({ pnm_game_imports: [row(over)] }), 'a', new Date('2027-01-03T18:00:00Z')).then((text) => text && text.replace(/\r\n /g, ''));
  const text = await file();
  for (const line of ['DTSTART;TZID=America/Chicago:20270111T190000', 'DTEND;TZID=America/Chicago:20270111T220000', 'RRULE:FREQ=WEEKLY;COUNT=12', 'EXDATE;TZID=America/Chicago:20270118T190000', 'SUMMARY:Corner League At Bar\\, With Comma', 'LOCATION:9 Main St\\, Joliet\\, IL 60431']) assert.ok(text.includes(line + '\r\n'), line + '\n' + text);
  assert.ok(!text.includes('EXDATE;TZID=America/Chicago:20270104'), 'a date before the first is not an exception');
  assert.match(await file({ name: 'Corner League At Bar, 1st And 3rd Monday 11:00 PM', frequency: null, pnm_game_closures: [] }), /DTSTART;TZID=America\/Chicago:20270104T230000\r\nDTEND;TZID=America\/Chicago:20270105T020000\r\nRRULE:FREQ=MONTHLY;BYDAY=1MO,3MO;COUNT=12/);
  assert.match(await file({ name: 'Corner League At Bar, Last Friday 7:00 PM', frequency: 'monthly' }), /BYDAY=-1FR/);
  assert.equal(await file({ frequency: 'biweekly' }), null, 'a week we do not know is not promised');
  assert.equal(await file({ name: 'Corner League At Bar, Monday' }), null);
  assert.ok(!/9 Main|7085550142/.test(await file({ pnm_game_contacts: { kind: 'home_group', phone: '+17085550142', address: '9 Main St' } })), 'a private host is never written into a file');
});

test('a town searched and found empty is counted, and nothing else is', async () => {
  const calls = [];
  const db = { rpc: async (name, args) => { calls.push([name, args]); return { error: null }; } };
  const search = { city: 'TULSA', state: 'ok', offset: 0 };
  await countGap(db, search, 0);
  for (const [over, total] of [[{}, 3], [{ offset: 20 }, 0], [{ day: 'Friday' }, 0], [{ prize: 'cash' }, 0], [{ start: 'late' }, 0], [{ city: '' }, 0], [{}, null]]) await countGap(db, { ...search, ...over }, total);
  assert.deepEqual(calls, [['pnm_game_gap', { p_state: 'OK', p_city: 'tulsa' }]]);
  const safari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 20_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/20.1 Mobile/15E148 Safari/604.1';
  for (const [agent, person] of [[safari, true], [safari.replace('Version', 'HeadlessChrome'), false], ['Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', false], ['curl/8.5', false], [undefined, false]]) assert.equal(isPersonsBrowser(agent), person, agent);
  assert.match(read('pages/api/public/home-games/imported.js'), /if \(isPersonsBrowser\(req\.headers\['user-agent'\]\)\) await countGap/);
  assert.match(read('src/components/home-games/ImportedHomeGames.jsx'), /function tap\(id, kind\) \{[^}]*if \(isAutomatedBrowser\(\)\) return;/, 'the scorecard counts players, not our own checks');
});

test('the World Hub offers one game near home that starts in the next six hours', async () => {
  const at = (id, name, city, contact = {}) => ({ id, name, city, state: 'FL', status: 'published', frequency: 'weekly', 'pnm_game_sources.enabled': true, expires_at: '2027-02-01T00:00:00.000Z', pnm_game_sources: { state: 'FL', timezone: 'America/New_York' }, pnm_game_contacts: { kind: 'bar', organizer: 'League', phone: '+17275550142', ...contact } });
  const db = memory({ pnm_game_towns: [{ state: 'FL', city: 'Largo', lat: 27.91, lng: -82.79 }, { state: 'FL', city: 'Miami', lat: 25.76, lng: -80.19 }],
    pnm_game_imports: [at('far', 'League At Far Bar, Monday 7:00 PM', 'Miami'), at('host', 'Private Host Poker, Monday 7:00 PM', 'Largo', { kind: 'home_group', phone: null }), at('near', 'League At Near Bar, Monday 7:00 PM', 'Largo'), at('later', 'League At Later Bar, Tuesday 7:00 PM', 'Largo')] });
  const ask = (time, town = { city: 'largo', state: 'FL' }) => pokerTonight(db, town, new Date(time));
  assert.deepEqual(await ask('2027-01-04T19:00:00Z'), { id: 'near', name: 'League At Near Bar', clock: '7:00 PM', miles: 0 });
  assert.equal(await ask('2027-01-04T14:00:00Z'), null, 'not at nine in the morning');
  assert.equal(await ask('2027-01-05T01:00:00Z'), null, 'not once it has started');
  for (const town of [{ city: 'Nowhere', state: 'FL' }, { city: 'Largo', state: 'Florida' }, { city: null, state: 'FL' }]) assert.equal(await ask('2027-01-04T19:00:00Z', town), null);

  // An area the device shared answers for itself, and each area has its own miles.
  const miles = async (text) => (await ask('2027-01-04T19:00:00Z', areaPoint(text)))?.miles;
  assert.equal(await miles('27.91,-82.79'), 0);
  assert.equal(await miles('28.06,-82.79'), 10);
  assert.equal(await miles('27.91,-82.79'), 0, 'a player ten miles away does not change it');
  assert.equal(await miles('40.71,-74.01'), undefined, 'nothing within 25 miles');
  const nights = await nightsNearTown(db, { city: 'Largo', state: 'FL', limit: 8 }, new Date('2027-01-04T19:00:00Z'));
  assert.equal(nights.at(-1).id, 'later', 'tonight before tomorrow');
  assert.ok(nights.every((row) => row.miles === 0), 'Miami is not near Largo');
  assert.equal((await nightsNearTown(db, { city: 'Nowhere', state: 'FL', limit: 8 })).length, 0);
});

test('an area is a place to about a mile, or it is refused', () => {
  assert.deepEqual(areaPoint('27.91,-82.79'), { lat: 27.91, lng: -82.79 });
  for (const text of ['27.912,-82.79', '27.91,-82.7901', '0,0', '0.00,0.00', '91,0', '10,181', '27.91', '27.91, -82.79', 'NaN,NaN', '1e1,2', '', undefined, null, ['27.91,-82.79'], { lat: 27.91, lng: -82.79 }]) assert.equal(areaPoint(text), null, String(text));
});

test('the answers kept for ten minutes never grow past their limit', async () => {
  let reads = 0;
  const table = { pnm_game_towns: [], pnm_game_imports: [] };
  const inner = memory(table);
  const db = { ...inner, from: (name) => { if (name === 'pnm_game_imports') reads++; return inner.from(name); } };
  const now = new Date('2027-03-01T19:00:00Z');
  const at = (n) => pokerTonight(db, { lat: 30 + Math.floor(n / 100) / 100, lng: -90 - (n % 100) / 100 }, now);
  for (let n = 0; n < 501; n++) await at(n);
  const before = reads;
  await at(500);
  assert.equal(reads, before, 'the newest is kept');
  await at(0);
  assert.ok(reads > before, 'the oldest made room');
});

const ID = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
test('a player who went says how it was, for a night that really met, and it counts as still running', async () => {
  const game = { name: 'League At Bar, Monday 7:00 PM', frequency: 'weekly', timezone: 'America/Chicago' };
  for (const [time, date] of [['2027-01-05T00:00:00Z', '2026-12-28'], ['2027-01-05T02:00:00Z', '2027-01-04'], ['2027-01-07T18:00:00Z', '2027-01-04']]) assert.equal(lastNight(game, new Date(time)), date, time);
  assert.equal(lastNight({ ...game, closed: ['2027-01-04'] }, new Date('2027-01-06T18:00:00Z'), 5), null, 'a night the league called off was not played');
  assert.equal(lastNight({ ...game, name: 'League At Bar, 1st Monday 7:00 PM' }, new Date('2027-01-20T18:00:00Z'), 35), '2027-01-04');

  const row = { id: ID(1), name: game.name, city: 'Joliet', state: 'IL', status: 'published', frequency: 'weekly', expires_at: '2027-01-20T00:00:00.000Z', 'pnm_game_sources.enabled': true, pnm_game_sources: { state: 'IL', timezone: 'America/Chicago' }, pnm_game_contacts: { kind: 'bar', organizer: 'League', phone: '+17085550142' } };
  const db = memory({ profiles: [{ id: ACTOR, created_at: '2026-06-01T00:00:00Z' }], pnm_game_imports: [row] });
  const now = new Date('2027-01-05T18:00:00Z');
  const went = (over) => visitGame(db, { id: ID(1), tables: '3', prize: 'gift', again: true, user: ACTOR, ...over }, now);
  assert.equal((await went()).went_on, '2027-01-04');
  await went({ tables: '4' });
  assert.equal(db.tables.pnm_game_visits.length, 1, 'a second answer for one night replaces the first');
  assert.equal(db.tables.pnm_game_votes[0].vote, 'running');
  for (const over of [{ tables: 0 }, { tables: 31 }, { tables: 'x' }, { prize: 'a call girl' }, { again: 'yes' }, { id: 'x' }]) assert.ok((await went(over)).error, JSON.stringify(over));
  assert.equal((await went({ id: ID(2) })).missing, true);
  row.pnm_game_visits = [{ user_id: 'a', went_on: '2026-12-14', table_count: 9, prize: 'cash', again: false }, { user_id: 'a', went_on: '2027-01-04', table_count: 4, prize: 'gift', again: true }, { user_id: 'b', went_on: '2026-12-28', table_count: 2, prize: 'gift', again: false }, { user_id: 'c', went_on: '2026-12-21', table_count: null, prize: 'food', again: null }, { user_id: 'd', went_on: '2026-08-01', table_count: 30, prize: 'cash', again: true }];
  const [shown] = (await publicImports(db, { id: ID(1), bars: true, offset: 0, limit: 1 }, now)).listings;
  assert.deepEqual(shown.went, { players: 3, tables: 4, prize: 'gift', again: 1, asked: 2 }, 'one player is one voice, the last four months count, and nobody is named');
  const filtered = async (over) => (await publicImports(db, { bars: true, offset: 0, limit: 5, ...over }, now)).listings.length;
  assert.deepEqual([await filtered({ prize: 'gift' }), await filtered({ prize: 'cash' }), await filtered({ start: 'late' }), await filtered({ start: 'day' })], [1, 0, 1, 0]);
  for (const bad of [{ start: 'noon' }, { prize: 'x' }, { start: 'constructor' }]) assert.equal(publicFilters(bad), null);

  assert.deepEqual(await goToGame(db, { id: ID(1), on: true, user: ACTOR }, now), { going: true, on_date: '2027-01-11', players: 1 });
  await goToGame(db, { id: ID(1), on: true, user: ACTOR }, now);
  assert.equal(db.tables.pnm_game_going.length, 1);
  row.pnm_game_going = [{ on_date: '2027-01-11' }, { on_date: '2027-01-11' }, { on_date: '2027-01-04' }];
  assert.equal((await publicImports(db, { id: ID(1), bars: true, offset: 0, limit: 1 }, now)).listings[0].going, 2, 'only the next night is counted');
  assert.deepEqual((await mySettings(db, ACTOR, now)).going, [[ID(1), '2027-01-11']], 'the date says which night, so last week is not next week');
  assert.deepEqual(await goToGame(db, { id: ID(1), on: false, user: ACTOR }, now), { going: false, on_date: '2027-01-11', players: 0 });
  assert.equal(db.tables.pnm_game_going.length, 0);
  assert.equal((await goToGame(db, { id: ID(2), on: true, user: ACTOR }, now)).missing, true);
});

test('the morning after a saved game its player is asked once a month, and only if it met', async () => {
  const save = (listing_id, name, over = {}) => ({ user_id: ACTOR, listing_id, asked_on: null, saved_at: '2026-12-01T00:00:00Z', 'pnm_game_imports.status': 'published', 'pnm_game_imports.expires_at': '2027-02-01',
    pnm_game_imports: { name, city: 'Oak Lawn', state: 'IL', frequency: 'weekly', pnm_game_closures: [], pnm_game_sources: { state: 'IL', timezone: 'America/Chicago', enabled: true } }, ...over });
  const db = memory({ responsible_gaming_limits: [{ user_id: 'limited', daily_loss_limit: 50 }], notification_preferences: [], pnm_game_saves: [save('a', 'FPN At Demma\'s, Thursday 7:00 PM'), save('b', 'FPN At Other, Friday 7:00 PM'), save('c', 'FPN At Asked, Thursday 7:00 PM', { asked_on: '2026-12-20' }),
    save('d', 'FPN At New, Thursday 7:00 PM', { saved_at: '2027-01-01T15:00:00Z' }), save('e', 'FPN At Limit, Thursday 7:00 PM', { user_id: 'limited' }), save('f', 'FPN At Unsure, Thursday 7:00 PM', { pnm_game_imports: { ...save('f', 'FPN At Unsure, Thursday 7:00 PM').pnm_game_imports, frequency: 'biweekly' } }),
    save('g', 'FPN At Closed, Thursday 7:00 PM', { pnm_game_imports: { ...save('g', 'FPN At Closed, Thursday 7:00 PM').pnm_game_imports, pnm_game_closures: [{ off_on: '2026-12-31' }] } })] });
  const at = (time) => askAfterGames(db, new Date('2027-01-01T' + time + ':00Z'));
  assert.deepEqual(await at('18:12'), { due: false });
  assert.equal((await at('15:22')).sent, 0, 'nine in the morning is too early');
  assert.equal((await at('18:22')).sent, 1);
  assert.equal((await at('19:22')).sent, 0);
  const [notice] = db.tables.notifications;
  assert.deepEqual([notice.type, notice.link, notice.data.date], ['venue_alert', '/hub/home-games/imported/a#went', '2026-12-31']);
  db.tables.pnm_game_saves.forEach((row) => { row.asked_on = null; });
  assert.deepEqual((await saveSettings(db, { remind: true, ask_after: false, user: ACTOR })).settings, { remind: true, ask_after: false });
  assert.ok((await saveSettings(db, { remind: 'x', ask_after: false, user: ACTOR })).error);
  assert.equal((await at('20:22')).sent, 0, 'a player who switched it off is not asked');
  assert.deepEqual((await mySettings(db, ACTOR)).settings, { remind: true, ask_after: false });
  for (const job of ['askAfterGames', 'tellNewGames', 'tellPokerWeek']) assert.match(read('pages/api/cron/push-dispatch.js'), new RegExp(job + '\\(supabase(?:, publicImports)?\\)\\.catch'));
});

test('a player who names a town hears once about each new game within 25 miles', async () => {
  const game = (id, city, published_at, over) => ({ id, name: `League At ${id}, Monday 7:00 PM`, city, state: 'FL', status: 'published', published_at, expires_at: '2027-02-01T00:00:00.000Z', pnm_game_contacts: { kind: 'bar', phone: '+17275550142' }, ...over });
  const db = memory({ responsible_gaming_limits: [], notification_preferences: [], pnm_game_towns: [{ state: 'FL', city: 'Largo', lat: 27.91, lng: -82.79 }, { state: 'FL', city: 'Miami', lat: 25.76, lng: -80.19 }],
    pnm_game_imports: [game('Old', 'Largo', '2027-01-01T00:00:00.000Z'), game('Far', 'Miami', '2027-01-03T00:00:00.000Z'), game('Near', 'Largo', '2027-01-03T00:00:00.000Z'), game('Mute', 'Largo', '2027-01-03T00:00:00.000Z', { pnm_game_contacts: { kind: 'bar', phone: null, email: null } })] });
  assert.match((await townAlert(db, { on: true, city: 'Nowhere', state: 'FL', user: ACTOR })).error, /Do Not Know That Town/);
  assert.deepEqual(await townAlert(db, { on: true, city: 'largo ', state: 'fl', user: ACTOR }, new Date('2027-01-02T00:00:00Z')), { alert: { city: 'Largo', state: 'FL', new_games: true, weekly: false } });
  assert.equal((await myTownAlert(db, ACTOR)).city, 'Largo');
  const at = (time) => tellNewGames(db, new Date(time));
  assert.deepEqual(await at('2027-01-04T18:32:00Z'), { due: false }, 'once a day');
  assert.equal((await at('2027-01-04T17:32:00Z')).sent, 1);
  assert.equal((await at('2027-01-05T17:32:00Z')).sent, 0, 'never twice about one game');
  const [notice] = db.tables.notifications;
  assert.deepEqual([notice.title, notice.message, notice.link], ['A New Poker Night Near You', 'League At Near, Monday 7:00 PM. Within 25 Miles Of Largo. Call Before You Go.', '/hub/home-games/imported/Near']);
  // One quiet town far away never stops another player's alert, and three in a week is enough.
  db.tables.pnm_game_area_alerts.push({ user_id: 'quiet', state: 'AK', city: 'Nome', lat: 64, lng: -165, new_games: true, told_through: '2026-01-01T00:00:00.000Z' });
  db.tables.pnm_game_imports.push(game('Later', 'Largo', '2027-01-06T00:00:00.000Z'));
  for (const one of [1, 2]) db.tables.notifications.push({ user_id: ACTOR, type: 'venue_alert', data: { kind: 'new_poker_nights' }, created_at: `2027-01-0${3 + one}T17:32:00.000Z` });
  db.tables.notifications[0].created_at = '2027-01-04T17:32:00.000Z';
  assert.equal((await at('2027-01-07T17:32:00Z')).sent, 0, 'three in a week is enough');
  assert.equal((await at('2027-01-13T17:32:00Z')).sent, 1, 'and it is told once there is room');
  const weekly = { on: true, city: 'Largo', state: 'FL', user: ACTOR, weekly: true, newGames: false };
  assert.deepEqual((await townAlert(db, weekly)).alert, { city: 'Largo', state: 'FL', new_games: false, weekly: true });
  const list = async (_, filters) => { assert.deepEqual([filters.radius, filters.limit], [25, 200]); return { listings: [...Array.from({ length: 5 }, (_, i) => ({ id: 'n' + i, title: 'League At Near ' + i, when: 'Tonight 7:00 PM', starts: '2027-01-15T19:00:00-05:00' })), { id: 'z', title: 'Far Away', when: 'Fri, Jan 29', starts: '2027-01-29T19:00:00-05:00' }] }; };
  for (const early of ['2027-01-13T21:42:00Z', '2027-01-14T17:42:00Z']) assert.deepEqual(await tellPokerWeek(db, list, new Date(early)), { due: false }, 'Thursday afternoon only');
  assert.equal((await tellPokerWeek(db, list, new Date('2027-01-14T21:42:00Z'))).sent, 1);
  assert.equal((await tellPokerWeek(db, list, new Date('2027-01-14T21:59:00Z'))).sent, 0, 'once a week');
  assert.equal(db.tables.notifications.at(-1).message, 'League At Near 0, Tonight 7:00 PM. League At Near 1, Tonight 7:00 PM. League At Near 2, Tonight 7:00 PM. And 2 More Within 25 Miles Of Largo. Call Before You Go.');
  assert.equal((await townAlert(db, { ...weekly, weekly: false })).alert, null, 'both switched off is off');
  await townAlert(db, { on: false, user: ACTOR });
  assert.ok(!db.tables.pnm_game_area_alerts.some((row) => row.user_id === ACTOR));
});

test('a start that jumps by hours waits for a second night, and one staff put back is never believed again', async () => {
  const now = NOW.getTime();
  const db = memory({ pnm_game_sources: [], pnm_game_contacts: [], pnm_game_imports: ['Cody Bar, Sunday 1:00 PM', 'Near Bar, Monday 7:00 PM'].map((name, i) => ({ id: 'g' + i, name: 'High Stax Poker At ' + name, city: 'Largo', state: 'FL', status: 'published', source_id: 's', expires_at: '2027-02-28T00:00:00.000Z', 'pnm_game_contacts.organizer': 'High Stax Poker',
    pnm_game_contacts: { address: 'x' }, pnm_game_sources: { url: 'https://www.highstaxpoker.net/venues', created_by: ACTOR, state: 'FL', timezone: 'America/New_York' } })) });
  const night = (bar, day, start) => `<a href="/venue/34"><h3><strong>${bar}</strong><span>${day}</span></h3><h3>TAMPA</h3><h3>Largo</h3><h3>${start}</h3><h2 data-cancelled="0"></h2></a>`;
  const run = (cody, near, days) => confirmLeagueNights(db, { now: now + days * 86400000, schedules: {}, feeds: { 'High Stax Poker': LEAGUE_FEEDS['High Stax Poker'] }, lookUp: async () => [27, -82], readFeed: async () => '<div class="all-venues"></div>' + night('Cody Bar', 'Sunday', cody) + night('Near Bar', 'Monday', near) });
  const starts = () => db.tables.pnm_game_imports.slice(0, 2).map((game) => game.name.slice(game.name.indexOf('day ') + 4));
  assert.deepEqual((({ retimed, doubted }) => [retimed, doubted])(await run('7:00 PM', '6:30 PM', 0)), [1, 1]);
  assert.deepEqual(starts(), ['1:00 PM', '6:30 PM'], 'half an hour is believed, six hours is not yet');
  await run('7:00 PM', '6:30 PM', 0);
  assert.deepEqual(starts(), ['1:00 PM', '6:30 PM'], 'the same night twice is still one night');
  await run('1:00 PM', '6:30 PM', 1);
  assert.equal(db.tables.pnm_game_start_hints.length, 0, 'a page that changes its mind starts over');
  await run('7:00 PM', '6:30 PM', 2); await run('7:00 PM', '6:30 PM', 3);
  assert.deepEqual(starts(), ['7:00 PM', '6:30 PM']);
  db.tables.pnm_game_imports[1].name = db.tables.pnm_game_imports[1].name.replace('6:30', '7:00');
  db.tables.pnm_game_start_hints = [{ listing_id: 'g1', start: '6:30 PM', first_seen: 'infinity' }];
  await run('7:00 PM', '6:30 PM', 4);
  assert.deepEqual(starts(), ['7:00 PM', '7:00 PM'], 'staff put this one back');
  await run('7:00 PM', '8:00 PM', 5);
  assert.equal(starts()[1], '8:00 PM', 'a new start is a new question');
  await run('7:00 PM', '6:30 PM', 6); await run('7:00 PM', '6:30 PM', 7);
  assert.equal(starts()[1], '8:00 PM', 'and the refusal is still remembered');
});

test('a night called off stays off until it has passed, on a page that no longer prints it', async () => {
  const day = 86400000, friday = Date.parse('2027-01-08T05:20:00Z');
  const game = (id, organizer, name, city, state) => ({ id, name: `${organizer} At ${name}`, city, state, status: 'published', source_id: 's', expires_at: '2027-02-28T00:00:00.000Z', 'pnm_game_contacts.organizer': organizer, pnm_game_contacts: { address: 'x' }, pnm_game_sources: { url: 'https://x.example/', created_by: ACTOR, state, timezone: 'America/New_York' } });
  const org = 'Global Poker Federation';
  const db = memory({ pnm_game_sources: [], pnm_game_contacts: [], pnm_game_imports: [game('tampa', org, 'Moose Lodge, Friday 7:00 PM', 'Tampa', 'FL'), game('ocala', org, 'Moose Lodge, Friday 7:00 PM', 'Ocala', 'FL')] });
  const row = (city, date, canceled) => ({ eventType: 1, eventName: 'x', venueName: 'Moose Lodge', venueCity: city, venueState: 'Florida', venueAddress: '1 Main St', gameAt: date + 'T19:00:00', canceled });
  const run = (now, rows) => confirmLeagueNights(db, { now, schedules: {}, feeds: { [org]: LEAGUE_FEEDS[org] }, lookUp: async () => [27, -82], readFeed: async () => JSON.stringify({ rows }) });
  await run(friday - day, [row('Tampa', '2027-01-08', true), row('Ocala', '2027-01-08', false)]);
  const off = () => db.tables.pnm_game_closures.map((one) => [one.listing_id, one.off_on]);
  assert.deepEqual(off(), [['tampa', '2027-01-08']], 'a bar of the same name in another town is not that bar');
  await run(friday, [row('Tampa', '2027-01-15', false), row('Ocala', '2027-01-15', false)]);
  assert.deepEqual(off(), [['tampa', '2027-01-08']], 'a page that starts tomorrow has said nothing about tonight');
  const shen = (now) => LEAGUE_FEEDS['Shenanigans Events'].nights("<p>Mondays</p><p>Pub @ 6:30pm</p><p>*No game on 1/4/27*</p><p>833 Texas Street, Fairfield, CA</p>", '', now).map((night) => [night.date, Boolean(night.off)]);
  assert.deepEqual(shen(Date.parse('2027-01-01T05:20:00Z')), [['2027-01-11', false], ['2027-01-04', true]], 'in its own week the closed night is not also a night it plays');
});

test('the live check opens the list, a shared link and a calendar file as a signed out player', async () => {
  const good = { list: JSON.stringify({ listings: [{ id: 'h', starts: 'x', title: 'Home', contact: { kind: 'home_group' } }, { id: 'a', starts: 'x', title: "Joe's League At Bar", contact: { kind: 'bar' } }] }),
    calendar: 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nDTSTART;TZID=America/Chicago:20270104T190000\r\nEND:VCALENDAR\r\n', page: '<title>Joe&#x27;s League At Bar In Joliet, IL</title>' };
  const ask = (over = {}, status = 200) => findPublicPageTrouble(async (url) => { const body = { ...good, ...over }[url.includes('calendar=') ? 'calendar' : url.includes('/hub/') ? 'page' : 'list']; return { ok: status === 200, status, text: async () => body }; }, '');
  assert.equal(await ask(), null);
  assert.match(await ask({ calendar: '{"success":false}' }), /calendar file/);
  assert.match(await ask({ page: '<title>Unclaimed Home Game</title>' }), /shared link/);
  assert.match(await ask({ list: '{"listings":[]}' }), /next date/);
  assert.match(await ask({}, 503), /answer 503/);
});

test('a shared bar has its own name and one address, and a private host has neither', () => {
  const page = read('pages/hub/home-games/imported/[id].js');
  assert.match(page, /contact\.kind === 'home_group'\) return \{ props: \{ bar: null \} \}/);
  assert.match(page, /: <SEOHead noindex/);
  assert.match(page, /map\(\(night\) => night\.id\)\.sort\(\)\[0\]/, 'every night of a bar names one page for search engines');
});

test('the bar poker list is as wide as the phone on Home Games Near Me', () => {
  const page = readFileSync(new URL('../pages/hub/home-games/near-me.js', import.meta.url), 'utf8');
  const centered = page.match(/style=\{\{[^}]*margin: '[^']*auto[^}]*\}\}/g);
  assert.ok(centered.length >= 2);
  for (const style of centered) assert.match(style, /width: '100%'|textAlign/, 'a centered child of a grid shrinks to its words');
  assert.match(readFileSync(new URL('../scripts/qualification/pokerNearMeLive.mjs', import.meta.url), 'utf8'), /home-games\/near-me[\s\S]*width >= 280/, 'and the live phone check measures it');
});

test('the live phone check does not call a request it cut off itself a crash', () => {
  const source = readFileSync(new URL('../scripts/qualification/pokerNearMeLive.mjs', import.meta.url), 'utf8');
  const cutOff = Function('return ' + /const cutOff = (.+);/.exec(source)[1])();
  for (const said of ['/smarter.poker/api/health due to access control checks.', 'https://smarter.poker/api/poker/follow?page_type=venue&page_id=3096 due to access control checks.', '/pixel-config.reddit.com/pixels/a2_x/config due to access control checks.']) assert.match(said, cutOff);
  for (const said of ['https://elsewhere.example/api due to access control checks.', 'https://elsewhere.example/?u=/smarter.poker due to access control checks.', "undefined is not an object (evaluating 'a.b')", 'Load failed']) assert.doesNotMatch(said, cutOff);
});
