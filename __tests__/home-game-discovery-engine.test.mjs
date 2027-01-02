// The Home Game discovery engine: what it can read, what it may never lose,
// and what staff and players are told. Real modules and screens, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { parseHomeGameFeed } from '../src/lib/home-games/collector.mjs';
import { expiredListings, refreshSource, renewListing, sourceFailure, sourceInput } from '../src/lib/home-games/importServer.mjs';
import { allAcknowledged, duplicateMatches, findDuplicates } from '../src/lib/home-games/importDuplicates.mjs';
import { discoveryCoverage, searchHistory, sourceHealth } from '../src/lib/home-games/discoveryCoverage.mjs';
import { closeSuggestion, openSuggestions, readSuggestion, saveSuggestion, suggestionInput, SUGGESTION_SUBJECT } from '../src/lib/home-games/gameSuggestion.mjs';
import { importFreshness } from '../src/lib/home-games/importFreshness.mjs';
import { STARTER_SOURCES } from '../src/lib/home-games/starterSources.mjs';
import { load, mount, world } from './helpers/home-game-screen.mjs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const feed = { url: 'https://clubs.example/events', city: 'Amarillo', state: 'TX', timezone: 'America/Chicago', format: 'json' };
const now = Date.parse('2026-01-10T10:00Z');
const parse = (rows, source) => parseHomeGameFeed({ ...feed, ...source }, JSON.stringify(rows), now);
const ad = text => parseHomeGameFeed({ ...feed, format: 'text' }, text, now).games[0];
const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');

// A small PostgREST stand-in: filters really filter, and updates really write.
function database(tables, { refuse } = {}) {
  const log = [];
  const field = (row, key) => key.split('.').reduce((value, part) => value?.[part], row);
  return { tables, log, rpc: async (name, args) => { log.push([name, args]); return { data: args.p_games.length }; },
    from(table) {
      const tests = [];
      let patch, insert, range, single;
      const add = check => { tests.push(check); return query; };
      const query = {
        select: () => query, order: () => query,
        eq: (k, v) => add(row => field(row, k) === v), in: (k, v) => add(row => v.includes(field(row, k))),
        is: (k, v) => add(row => (field(row, k) ?? null) === v),
        gt: (k, v) => add(row => field(row, k) > v), lte: (k, v) => add(row => field(row, k) <= v),
        ilike: (k, v) => add(row => String(field(row, k)).toLowerCase() === v.toLowerCase()),
        or: value => add(value.startsWith('frequency.not.is.null') ? row => row.frequency != null || row.starts_at > value.split('starts_at.gt.')[1] : () => true),
        update: values => { patch = values; return query; }, insert: values => { insert = values; return query; },
        limit: n => { range = [0, n - 1]; return query; }, range: (a, b) => { range = [a, b]; return query; },
        maybeSingle: () => { single = true; return query; },
        then(done, failed) { return Promise.resolve().then(() => {
          if (refuse?.includes(table)) return { data: null, error: { code: '42501' } };
          const rows = tables[table] ??= [];
          if (insert) {
            if (rows.some(row => row.id === insert.id)) return { error: { code: '23505' } };
            rows.push({ created_at: '2026-01-01', ...insert });
            return { data: null, error: null };
          }
          let found = rows.filter(row => tests.every(check => check(row)));
          if (patch) { found.forEach(row => Object.assign(row, patch)); log.push(['update', table, patch]); }
          if (range) found = found.slice(range[0], range[1] + 1);
          return { data: structuredClone(single ? found[0] || null : found), error: null };
        }).then(done, failed); },
      };
      return query;
    } };
}

test('fingerprints of ads the first parser accepted never change, so a suppressed listing stays suppressed', () => {
  // Recorded from the parser as first shipped (e2deb7c74). A new value here
  // is a listing staff removed coming back as a new one.
  for (const [row, source, fingerprint] of [
    [{ name: 'Friday Night Home Poker', description: 'Weekly $1/$2 NLHE, looking for players' }, {}, 'ad8e8537043d20b3340531746a7cb48797baf5223534366766799ddaac5cd19f'],
    [{ name: 'Weekly Home Poker', description: "Texas Hold'em every Friday" }, {}, '380faa9eb872e0c8a17005ca0426a223ef65ea6337812e122f5b4914095e0195'],
    [{ name: 'Weekly Home Poker', description: '5-card Omaha hi-lo' }, {}, '380faa9eb872e0c8a17005ca0426a223ef65ea6337812e122f5b4914095e0195'],
    [{ name: 'PLO Home Game', description: 'Pot limit Omaha hi-lo, biweekly' }, {}, '3920d840309c2d09d9586138e7b71f68ea2b9df343b7b61c2a9de35f039a2dca'],
    [{ name: 'Home Poker Fridays', description: 'Each Friday NLH', startDate: '2026-02-06T19:30' }, {}, '59ef3fa022cba019d2b2598bbbf00b6d742b2ba5bd3c4fe601ce5958074379c2'],
    [{ name: 'Home Game', description: 'Monthly dealers choice $1/3', startDate: '2026-02-06T19:30' }, {}, '7975742b6d9465f8cebe0cc695bfeeebc14efd0a7111d6b0fdaee291a148aee8'],
    [{ name: 'Weekly Home Poker', description: 'NLH' }, { state: 'Texas' }, '980c67a898b2e4698387e65aa071f5883d0701930fb1372194901de85ee1d781'],
  ]) assert.equal(parse(row, source).games[0].fingerprint, fingerprint, row.name + ' ' + row.description);
});

test('ordinary country, state and event type spellings match the approved area, and other areas still do not', () => {
  const row = { name: 'Weekly Home Poker', description: 'NLH' };
  const at = address => parse({ ...row, location: { address } }).games.length;
  for (const addressCountry of ['US', 'USA', 'U.S.A.', 'United States', 'United States of America', { name: 'USA' }]) {
    for (const addressRegion of ['TX', 'Texas', 'texas']) assert.equal(at({ addressCountry, addressRegion }), 1);
  }
  for (const other of [{ addressRegion: 'Oklahoma' }, { addressRegion: 'OK' }, { addressCountry: 'Mexico' }, { addressLocality: 'Austin' }]) assert.equal(at(other), 0);
  assert.equal(parse({ ...row, country: 'Canada', state: 'Ontario' }, { country: 'CA', state: 'Ontario' }).games.length, 1);
  const html = type => parseHomeGameFeed({ ...feed, format: 'html' },
    '<script type="application/ld+json">' + JSON.stringify({ '@type': type, ...row }) + '</script>', now).games.length;
  assert.equal(html(['Event']), 1);
  assert.equal(html(['Thing', 'SocialEvent']), 1);
  assert.throws(() => html(['Organization']));
  assert.equal(parse({ ...row, location: [{ '@type': 'Place' }, { '@type': ['VirtualLocation'] }] }).games.length, 0);
  const input = state => sourceInput({ ...feed, country: 'US', state, permission: 'Partner feed rights', authorized: true }, uuid(1));
  assert.equal(input('Texas').state, 'TX');
  assert.equal(input('tx').state, 'TX');
  assert.equal(input('Tejas'), null);
});

test('home game, league and foreign weekly wording is read; casinos, card rooms and other sports are not', () => {
  for (const [text, frequency] of [
    ['Home game Fridays 7pm, NLH', 'weekly'], ['Poker home game each Friday', 'weekly'], ['Homegame each week, hold em', 'weekly'],
    ['Home cash game Friday nights', 'weekly'], ['Poker league every Tuesday', 'weekly'], ['Bar poker Thursdays', 'weekly'], ['Pub poker weekly', 'weekly'],
    ['Weekly home poker, not a casino', 'weekly'], ['Weekly home poker. Not a casino or card room.', 'weekly'],
    ['Partida de póker en casa todos los viernes', 'weekly'], ['Póker en casa, partida en casa semanal', 'weekly'],
    ['Poker à domicile chaque jeudi', 'weekly'], ['Poker à domicile hebdomadaire', 'weekly'],
    ['Pôquer em casa toda sexta-feira', 'weekly'], ['Pôquer em casa semanal', 'weekly'],
    ['Home poker first Friday of the month', 'monthly'], ['Home poker alternate Fridays', 'biweekly'],
  ]) assert.equal(ad(text)?.frequency, frequency, text);
  assert.equal(ad('Poker league every Tuesday').name, 'Amarillo Poker League');
  // 2026-12-30: a bar night is called one, not left as a general public game.
  assert.equal(ad('Bar poker Thursdays').name, 'Amarillo Bar Poker Game');
  for (const text of ['Home game Fridays 7pm', 'Home game vs Tigers each Friday', 'Weekly poker league at Lone Star Casino', 'Poker league weekly at Joe Card Room',
    'Bar poker weekly in the poker room', 'Weekly home poker at the casino, not a card room', 'Pôquer em casa semanal online', 'Partida de póker en casa cada viernes, cancelada',
    'Home poker, no Fridays', 'Weekly poker league, seat fee $5']) assert.equal(ad(text), undefined, text);
});

test('game types follow ordinary names, and two games are never labelled as one', () => {
  for (const [words, type] of [['holdem', 'NLH'], ['NL holdem', 'NLH'], ["Texas Hold 'em", 'NLH'], ['Omaha', 'PLO'], ['5-card Omaha', 'PLO5'], ['five card Omaha', 'PLO5'],
    ['6 card Omaha', 'PLO6'], ['Omaha hi-lo', 'PLO8'], ['Omaha hi/lo', 'PLO8'], ['5 card Omaha hi-lo', 'Big O'], ['limit holdem', null], ['Texas holdem and Omaha', null]]) {
    assert.equal(ad('Weekly home poker ' + words).game_type, type, words);
  }
});

test('stakes are read in common forms and a date, buy-in or clock time is never taken for one', () => {
  for (const [words, stakes] of [['1/3 NLH', '1/3'], ['NLH 1/3 every Friday', '1/3'], ['every Friday 1/3 NLH', '1/3'], ['$1-$2 holdem', '$1/$2'], ['25c/50c', '25c/50c'], ['25¢/50¢', '25c/50c'],
    ['1/2/5', '1/2/5'], ['$1/$2/$5', '$1/$2/$5'], ['($1/$3)', '$1/$3'], ['blinds .25/.50', '.25/.50'],
    ['on 1/3 NLH', null], ['Friday 1/3 NLH', null], ['NLH 12/25', null], ['NLH 1/3/2026', null], ['NLH 5/10/25', null], ['cash game 1/2 at 7pm', null], ['cash game 1/2 7pm', null],
    ['home game 1/3', null], ['$100-$200 buy in', null], ['$5-$10 buy in', null], ['buy in $5-$10', null]]) {
    assert.equal(ad('Weekly home poker ' + words).stakes, stakes, words);
  }
});

test('different ads under one title are reported, and a plain repeat is not', () => {
  const row = { name: 'Home Poker', description: 'Weekly NLH $1/$2 Fridays 7pm' };
  assert.equal(parse([row, { ...row, description: 'Weekly NLH $2/$5 Mondays 8pm' }]).merged, 1);
  assert.equal(parse([row, row, { ...row, description: 'Weekly NLH' }]).merged, undefined);
});

const listing = extra => ({ id: uuid(9), source_id: uuid(1), fingerprint: 'f', name: 'Amarillo NLH Home Game', city: 'Amarillo', state: 'TX', game_type: 'NLH', stakes: '$1/$2',
  frequency: 'weekly', starts_at: null, status: 'published', reviewed_by: uuid(2), reviewed_at: 'x', expires_at: '2999-01-01T00:00:00.000Z', pnm_game_sources: { enabled: true }, ...extra });
function serve(t, body) {
  t.mock.method(https, 'get', (url, options, next) => {
    if (url.endsWith('/robots.txt')) { const none = Object.assign(Readable.from([Buffer.from('missing')]), { statusCode: 404, complete: true, headers: {} }); next(none); return none; }
    const res = Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), { statusCode: 200, complete: true, headers: { 'content-type': 'application/json' } });
    next(res);
    return res;
  });
}
const source = { ...feed, id: uuid(1), enabled: true };

test('an empty answer cannot clear a source with live listings', async t => {
  serve(t, []);
  const db = database({ pnm_game_imports: [listing()], pnm_game_sources: [{ ...source }] });
  await assert.rejects(refreshSource(db, source), error => /Current Listings Were Kept/.test(sourceFailure(error)));
  assert.ok(!db.log.some(([name]) => name === 'pnm_game_ingest'));
  assert.equal(db.tables.pnm_game_sources[0].failed, true);
  const quiet = database({ pnm_game_imports: [listing({ status: 'suppressed' }), listing({ expires_at: '2020-01-01' })], pnm_game_sources: [source] });
  await refreshSource(quiet, source);
  assert.equal(quiet.log.at(-1)[0], 'pnm_game_ingest', 'a source with nothing to lose may report an empty day');
  assert.equal(sourceFailure(Error('password=secret')), null);
});

test('a recurring game is stored without its moving date, a single game keeps its date, and better facts return to review', async t => {
  const soon = new Date(Date.now() + 5 * 86400000).toISOString();
  serve(t, [{ name: 'Weekly Home Poker', description: "Texas Hold'em", startDate: soon }, { name: 'Home Poker Night', description: 'NLH', startDate: soon }]);
  const fingerprint = parseHomeGameFeed(feed, JSON.stringify([{ name: 'Weekly Home Poker', description: "Texas Hold'em", startDate: soon }])).games[0].fingerprint;
  const stored = listing({ fingerprint, name: 'Amarillo Home Game', game_type: null });
  const removed = listing({ id: uuid(8), fingerprint, status: 'suppressed', game_type: null });
  const db = database({ pnm_game_imports: [stored, removed], pnm_game_sources: [source] });
  await refreshSource(db, source);
  const games = db.log.find(([name]) => name === 'pnm_game_ingest')[1].p_games;
  assert.deepEqual(games.map(game => [game.frequency, game.starts_at]), [['weekly', null], [null, soon]]);
  assert.deepEqual([stored.name, stored.game_type, stored.status, stored.reviewed_by], ['Amarillo NLH Home Game', 'NLH', 'review', null]);
  assert.deepEqual([removed.game_type, removed.status], [null, 'suppressed']);
});

test('renewal returns only an expired, undecided game to review, for at most thirty days', async () => {
  const past = '2026-01-01T00:00:00.000Z';
  const at = new Date(now);
  const renew = async row => { const db = database({ pnm_game_imports: [row] }); return renewListing(db, row.id, at); };
  const weekly = listing({ expires_at: past, starts_at: past });
  assert.equal(await renew(weekly), true);
  assert.deepEqual([weekly.status, weekly.reviewed_by, weekly.reviewed_at, weekly.starts_at, weekly.expires_at], ['review', null, null, null, '2026-02-09T10:00:00.000Z']);
  const dated = listing({ frequency: null, expires_at: past, starts_at: '2026-01-20T00:00:00.000Z' });
  assert.equal(await renew(dated), true);
  assert.equal(dated.expires_at, dated.starts_at);
  const finished = listing({ frequency: null, expires_at: past, starts_at: past });
  for (const row of [listing(), listing({ status: 'suppressed', expires_at: past }), listing({ status: 'claimed', expires_at: past }), finished]) assert.equal(await renew(row), false);
  const db = database({ pnm_game_imports: [finished, listing(), listing({ id: uuid(7), expires_at: past }), listing({ status: 'suppressed', expires_at: past })] });
  assert.deepEqual((await expiredListings(db, 0, at)).map(row => row.id), [uuid(7)]);
});

const group = extra => ({ id: uuid(20), name: 'Panhandle Poker', city: 'amarillo', state: 'Texas', default_game_type: 'nlhe', default_stakes: '$1/$2', is_active: true, is_private: false, owner_id: 'private', ...extra });
test('a possible duplicate is shown before publishing and private groups are never revealed', async () => {
  const [match] = duplicateMatches(listing(), [group()]);
  assert.equal(match.certain, true);
  assert.ok(!('owner_id' in match));
  assert.equal(duplicateMatches(listing({ stakes: '1/2' }), [group()]).length, 1);
  assert.equal(duplicateMatches(listing({ stakes: null }), [group({ default_game_type: 'mixed' })])[0].certain, false);
  for (const other of [{ is_private: true }, { is_active: false }, { city: 'Austin' }, { state: 'OK' }, { default_game_type: 'plo' }, { default_stakes: '$5/$10' }]) {
    assert.deepEqual(duplicateMatches(listing(), [group(other)]), []);
  }
  const db = database({ commander_home_groups: [group(), group({ id: uuid(21), is_private: true })] });
  assert.deepEqual((await findDuplicates(db, [listing()])).get(uuid(9)).map(row => row.id), [uuid(20)]);
  assert.equal(allAcknowledged([match], undefined), false);
  assert.equal(allAcknowledged([match], [uuid(21)]), false);
  assert.equal(allAcknowledged([match], [uuid(20)]), true);
  await assert.rejects(findDuplicates(database({}, { refuse: ['commander_home_groups'] }), [listing()]));
  const route = read('pages/api/admin/game-discovery.js');
  assert.ok(route.indexOf('allAcknowledged(duplicates, req.body.acknowledged)') < route.indexOf("status: action === 'publish' ? 'published'"), 'the server checks before it publishes');
});

test('coverage keeps last month, hides small groups of people and never turns an unread part into zero', async () => {
  const runs = [{ id: 1, metro: 'austin', started_at: '2025-11-03T00:00:00Z', result_count: 4, failed: false }];
  assert.equal((await searchHistory(database({ pnm_game_search_runs: runs }))).austin.lastSearch, runs[0].started_at);
  const tables = { pnm_game_search_runs: [{ id: 2, metro: 'austin', started_at: '2025-12-03T00:00:00Z', result_count: null, failed: true }, ...runs],
    pnm_game_imports: [listing({ city: 'Austin', state: 'Texas' }), listing({ city: 'Austin', expires_at: '2020' })],
    pnm_search_gaps: [{ surface: 'global-search', filters: {}, city: 'Austin', state: 'TX', search_count: 7 }, { surface: 'global-search', filters: { type: 'tournaments' }, city: 'Austin', state: 'TX', search_count: 90 }],
    commander_home_local_requests: [1, 1, 1, 2].map((user, i) => ({ id: i, user_id: 'player-' + user, city: 'Austin', state: 'TX', status: 'open' })) };
  const rows = await discoveryCoverage(database(tables));
  assert.deepEqual(rows[0], { id: 'austin', city: 'Austin', state: 'TX', searchKnown: true, active: 1, emptySearches: 7, requests: 'Fewer Than 3',
    search: { lastSearch: runs[0].started_at, lastResults: 4, lastAttempt: '2025-12-03T00:00:00Z', searches: 2, failures: 1 } });
  assert.doesNotMatch(JSON.stringify(rows), /player-/);
  const partial = await discoveryCoverage(database(tables, { refuse: ['commander_home_local_requests', 'pnm_game_search_runs'] }));
  const austin = partial.find(row => row.id === 'austin');
  assert.deepEqual([austin.requests, austin.search, austin.searchKnown, austin.active], [null, null, false, 1]);
  await assert.rejects(discoveryCoverage(database({}, { refuse: Object.keys(tables) })));
});

test('source health puts failing feeds first', () => {
  const base = { enabled: true, created_at: '2025-01-01', last_run: '2026-01-10T01:00:00Z', accepted: 3, failed: false };
  const health = extra => sourceHealth({ ...base, ...extra }, now).label;
  assert.deepEqual([health({ failed: true }), health({ last_run: '2026-01-08' }), health({ last_run: null }), health({ accepted: 0 }), health({}), health({ enabled: false }), health({ enabled: false, failed: true })],
    ['Failed', 'Overdue', 'Overdue', 'Nothing Accepted', 'Healthy', 'Paused', 'Paused By Website Rules']);
  assert.equal(health({ last_run: null, created_at: '2026-01-10T09:00Z' }), 'Never Run');
});

const idea = { url: 'https://league.example/amarillo', kind: 'league', city: 'Amarillo', state: 'Texas' };
test('a suggestion is a checked public link, kept once per player, and never opened', async t => {
  const get = t.mock.method(https, 'get', () => { throw Error('A suggested link was opened'); });
  const input = suggestionInput(idea);
  assert.equal(input.state, 'TX');
  for (const bad of [{ url: 'http://league.example' }, { url: 'https://10.0.0.1/' }, { url: 'https://league.example/?code=1' }, { url: 'https://league.example/invite/abc' },
    { url: 'https://smarter.poker/x' }, { url: 'https://league.example/123-Main-St' }, { city: '12 Oak St' }, { state: 'ZZ' }, { kind: '__proto__' }, { url: null }]) {
    assert.equal(suggestionInput({ ...idea, ...bad }), null, JSON.stringify(bad));
  }
  const db = database({ live_help_tickets: [] });
  const tickets = db.tables.live_help_tickets;
  assert.deepEqual((await Promise.all([saveSuggestion(db, 'ana', input), saveSuggestion(db, 'ana', input)])).sort(), ['duplicate', 'saved'], 'two taps, one ticket');
  assert.equal(await saveSuggestion(db, 'ana', { ...input, url: 'https://www.league.example/amarillo/' }), 'duplicate');
  assert.equal(await saveSuggestion(db, 'ben', input), 'saved');
  assert.deepEqual([tickets.length, tickets[0].subject, tickets[0].priority], [2, SUGGESTION_SUBJECT, 'low']);
  tickets.push({ id: uuid(30), subject: SUGGESTION_SUBJECT, status: 'open', description: 'Link: javascript:alert(1)' }, { id: uuid(31), subject: 'Bug', status: 'open', description: 'Private' });
  const shown = await openSuggestions(db, 0);
  assert.equal(shown.length, 3);
  assert.equal(shown[0].url, idea.url);
  assert.doesNotMatch(JSON.stringify(shown), /javascript|Private|"ana"|user_id/);
  assert.equal(readSuggestion({ description: 'Type: Home Game\nArea: Austin, TX\nLink: http://bad.example' }), null);
  assert.equal(await closeSuggestion(db, uuid(31)), false, 'other tickets are out of reach');
  assert.equal(await closeSuggestion(db, tickets[0].id), true);
  assert.equal(await saveSuggestion(db, 'ana', input), 'saved', 'a closed link may be suggested again');
  for (let i = 0; i < 4; i++) await saveSuggestion(db, 'ana', { ...input, url: 'https://league.example/' + i });
  assert.equal(await saveSuggestion(db, 'ana', { ...input, url: 'https://league.example/last' }), 'full');
  assert.equal(get.mock.callCount(), 0);
  const route = read('pages/api/public/home-games/suggest.js');
  assert.match(route, /applyRateLimit\(req, res, LIMITS.write\)/);
  assert.ok(route.indexOf('getServerUserWithFallback(req, db)') < route.indexOf('saveSuggestion(db, auth.user.id'));
});

test('players see how old a sighting is, and an old one asks for confirmation', () => {
  const seen = days => importFreshness(new Date(now - days * 86400000).toISOString(), now);
  assert.deepEqual([seen(0.5), seen(1), seen(2), seen(7)].map(row => row.label), ['Seen In The Last Day', 'Seen 1 Day Ago', 'Seen 2 Days Ago', 'Seen 7 Days Ago']);
  assert.deepEqual([seen(6).aging, seen(7).aging], [false, true]);
  assert.equal(importFreshness(null, now), null);
  assert.match(read('src/components/home-games/ImportedHomeGames.jsx'), /freshness.aging && <strong[^>]*>Needs Confirmation/);
});

const page = { success: true, metrics: null, requests: [], sources: [{ ...source, health: { label: 'Healthy' }, permission: 'x' }], expired: [listing({ id: uuid(7), name: 'Old Game' })],
  suggestions: [{ id: uuid(30), url: idea.url, type: 'Poker League', city: 'Amarillo', state: 'TX' }], listings: [listing({ status: 'review', reviewed_by: null, duplicates: [] })] };
async function discovery() {
  const env = world({ server: () => ({ status: 200, body: page }) });
  env.window.confirm = () => true;
  const ui = load('src/components/admin/GameDiscovery.jsx', env, {
    link: { __esModule: true, default: 'a' },
    adminClientFetch: { buildAdminMfaHref: () => '/auth/mfa?stepUp=1', adminFetch: async (url, init) => ({ response: await env.fetch(url, init) }) },
  });
  const view = await mount(ui.default, {}, env);
  await view.do(() => view.button('Refresh Discovery').props.onClick());
  return { env, view };
}

test('a failed staff action keeps the page, gives the reason and offers verification', async () => {
  const { env, view } = await discovery();
  try {
    assert.match(view.text(), /Old Game/);
    assert.match(view.text(), /Poker League · Amarillo, TX/);
    env.server = () => ({ status: 409, body: { success: false, error: 'The Website Did Not Answer. Try Again Later.' } });
    await view.do(() => view.button('Collect').props.onClick());
    assert.match(view.text(), /The Website Did Not Answer/);
    assert.match(view.text(), /Old Game/);
    env.server = () => ({ status: 403, body: { success: false, requiresMfa: true } });
    await view.do(() => view.button('Renew For Review').props.onClick());
    assert.deepEqual(env.requests.at(-1).body, { action: 'renew', id: uuid(7) });
    assert.ok(view.root.findAllByType('a').some(link => link.props.href === '/auth/mfa?stepUp=1'));
    assert.match(view.text(), /Old Game/);
    env.failing = 'dead';
    await view.do(() => view.button('Refresh Discovery').props.onClick());
    assert.match(view.text(), /Could Not Confirm/);
    assert.match(view.text(), /Old Game/);
  } finally { await view.close(); }
});

test('publishing shows a match found at the last moment and sends exactly what staff acknowledged', async () => {
  const { env, view } = await discovery();
  const publish = () => view.do(() => view.root.findAll(node => node.type === 'form' && node.findAllByType('button').some(button => button.children.includes('Publish')))[0].props.onSubmit({ preventDefault() {} }));
  try {
    const matches = duplicateMatches(listing(), [group()]);
    env.server = () => ({ status: 409, body: { success: false, error: 'Check Each Match', duplicates: matches } });
    await publish();
    assert.deepEqual(env.requests.at(-1).body.acknowledged, []);
    assert.match(view.text(), /Panhandle Poker/);
    assert.match(view.text(), /I Checked Each Match/);
    env.server = () => ({ status: 200, body: page });
    await publish();
    assert.deepEqual(env.requests.find(row => row.body?.acknowledged?.length).body, { action: 'publish', id: uuid(9), acknowledged: [uuid(20)] });
  } finally { await view.close(); }
});

test('the coverage board shows words for what is unknown', async () => {
  const env = world();
  const ui = load('src/components/admin/GameDiscoveryCoverage.jsx', env);
  const row = { id: 'austin', city: 'Austin', state: 'TX', search: null, searchKnown: false, active: null, emptySearches: 7, requests: 'Fewer Than 3' };
  const view = await mount(ui.default, { rows: [row, { ...row, id: 'dallas', searchKnown: true, active: 2 }] }, env);
  try { assert.match(view.text(), /Search History Unavailable.*Active Listings · Unavailable.*Fewer Than 3.*Unsearched.*Active Listings · 2/); } finally { await view.close(); }
  assert.match(read('src/components/admin/GameDiscovery.jsx'), /usage.history\[place.id\]\?.lastSearch/);
});

test('the suggestion form sends once, keeps entries on failure and asks a signed-out player to sign in', async () => {
  const form = async user => {
    const env = world({ user });
    const LobbyPodConsole = load('src/components/poker-near-me/lobby/LobbyPodConsole.jsx', env);
    const ui = load('src/components/home-games/SuggestHomeGame.jsx', env, { LobbyPodConsole, link: { __esModule: true, default: 'a' },
      authUtils: { getAuthUserId: () => env.user, getAccessToken: () => (env.user ? 'token' : null) } });
    const view = await mount(ui.default, { defaultState: 'TX' }, env);
    await view.do(() => view.root.findByType('button').props.onClick());
    return { env, view };
  };
  const out = await form(null);
  assert.match(out.view.text(), /Sign In To Suggest A Game/);
  assert.equal(out.view.root.findAllByType('form').length, 0);
  await out.view.close();
  const { env, view } = await form('ana');
  try {
    const type = (index, value) => view.do(() => view.root.findAllByType('input')[index].props.onChange({ target: { value } }));
    const submit = () => view.root.findByType('form').props.onSubmit({ preventDefault() {} });
    await type(0, idea.url);
    await type(1, 'Amarillo');
    env.server = () => ({ status: 409, body: { success: false, error: 'You Already Suggested This Link.' } });
    await view.do(submit);
    assert.match(view.text(), /Already Suggested/);
    assert.equal(view.root.findAllByType('input')[0].props.value, idea.url);
    env.server = () => ({ status: 200, body: { success: true } });
    await view.do(() => Promise.all([submit(), submit()]));
    assert.equal(env.requests.length, 2);
    assert.deepEqual(env.requests[1].body, { url: idea.url, kind: 'home', city: 'Amarillo', state: 'TX' });
    assert.match(view.text(), /Sent For Review. It Is Not Listed Yet/);
  } finally { await view.close(); }
  assert.match(read('src/components/home-games/ImportedHomeGames.jsx'), /<SuggestHomeGame defaultState=/);
});

async function route(file, db, req) {
  const [importServer, importDuplicates, coverage, gameSuggestion, metroSearchServer] = await Promise.all(
    ['importServer', 'importDuplicates', 'discoveryCoverage', 'gameSuggestion', 'metroSearchServer'].map(name => import('../src/lib/home-games/' + name + '.mjs')));
  const handler = load(file, world(), { importServer, importDuplicates, discoveryCoverage: coverage, gameSuggestion, metroSearchServer,
    adminSecondFactor: { withAdminSecondFactor: inner => inner }, apiSupabase: { getServiceSupabase: () => db },
    apiRateLimit: { applyRateLimit: () => true, LIMITS: {} },
    serverAuth: { getServerUserWithFallback: async () => ({ user: req.signedIn && { id: uuid(5) } }) } }).default;
  const res = { setHeader() {}, status(code) { this.code = code; return this; }, json(body) { this.body = JSON.parse(JSON.stringify(body)); return this; } };
  await handler({ query: {}, headers: {}, adminSecondFactor: { userId: uuid(2) }, ...req }, res);
  return res;
}
const admin = (db, body) => route('pages/api/admin/game-discovery.js', db, body ? { method: 'POST', body } : { method: 'GET' });

test('the staff route reads every section, refuses an unacknowledged duplicate and renews only expired games', async () => {
  const db = database({ commander_home_groups: [group()], pnm_game_sources: [{ ...source, last_run: null, created_at: '2020-01-01' }, { ...source, id: uuid(3), failed: true }], live_help_tickets: [],
    pnm_game_imports: [listing({ status: 'review', reviewed_by: null }), listing({ id: uuid(7), expires_at: '2020-01-01', status: 'review' })] });
  const metrics = db.rpc;
  db.rpc = async (name, args) => (name === 'pnm_game_metrics' ? { data: { totals: {} } } : metrics(name, args));
  const first = await admin(db);
  assert.equal(first.code, 200);
  assert.deepEqual(first.body.sources.map(row => row.health.label), ['Failed', 'Overdue']);
  assert.deepEqual([first.body.listings.length, first.body.listings[0].duplicates.length, first.body.expired[0].id], [1, 1, uuid(7)]);
  const refused = await admin(db, { action: 'publish', id: uuid(9) });
  assert.deepEqual([refused.code, refused.body.duplicates[0].id, db.tables.pnm_game_imports[0].status], [409, uuid(20), 'review']);
  assert.equal((await admin(db, { action: 'publish', id: uuid(9), acknowledged: [uuid(20)] })).code, 200);
  assert.equal(db.tables.pnm_game_imports[0].status, 'published');
  assert.equal((await admin(db, { action: 'renew', id: uuid(9) })).code, 409);
  assert.equal((await admin(db, { action: 'renew', id: uuid(7) })).code, 200);
  assert.ok(db.tables.pnm_game_imports[1].expires_at > new Date().toISOString());
  // A staff pause clears the failure, so paused and failed only ever means the website's own rules.
  assert.equal((await admin(db, { action: 'disable', id: uuid(3) })).code, 200);
  assert.deepEqual([db.tables.pnm_game_sources[1].enabled, db.tables.pnm_game_sources[1].failed], [false, false]);
});

test('Remove Logo takes one organizer off every bar it runs, leaves the others, and can be undone', async () => {
  const contact = (n, organizer) => ({ listing_id: uuid(n), organizer, logo_hidden: false });
  const db = database({ pnm_game_contacts: [contact(40, 'Corner League'), contact(41, 'Corner League'), contact(42, 'Other League')] });
  const hidden = () => db.tables.pnm_game_contacts.map(row => row.logo_hidden);
  assert.equal((await admin(db, { action: 'hideLogo', id: uuid(41) })).code, 200);
  assert.deepEqual(hidden(), [true, true, false]);
  assert.equal((await admin(db, { action: 'showLogo', id: uuid(40) })).code, 200);
  assert.deepEqual(hidden(), [false, false, false]);
  assert.notEqual((await admin(db, { action: 'hideLogo', id: uuid(49) })).code, 200, 'an unknown listing is refused');
  assert.deepEqual(hidden(), [false, false, false]);
});

test('the public suggestion route needs a signed-in player and answers a repeat plainly', async () => {
  const db = database({ live_help_tickets: [] });
  const send = (signedIn, body = idea) => route('pages/api/public/home-games/suggest.js', db, { method: 'POST', signedIn, body, headers: { authorization: 'Bearer x' } });
  assert.equal((await send(false)).code, 401);
  assert.equal((await send(true, { ...idea, url: 'http://x.example' })).code, 400);
  assert.equal((await send(true)).code, 200);
  assert.equal((await send(true)).code, 409);
  assert.equal(db.tables.live_help_tickets.length, 1);
  assert.equal(db.tables.live_help_tickets[0].user_id, uuid(5));
});

// Trimmed from what each organizer's calendar held on 2026-12-30: real titles,
// dates and venues, with organizer contacts and advertising copy taken out.
const calendars = ['morton-grove', 'brainerd-lakes', 'all-in-league', 'kirbys', 'clancys', 'lobo'];
const wednesday = Date.parse('2026-12-30T18:00Z');
const calendar = (n, at = wednesday) => parseHomeGameFeed(STARTER_SOURCES[n], read('__tests__/fixtures/poker-calendars/' + calendars[n] + '.ics'), at);
const lines = ({ games }) => games.map(game => [game.name, game.game_type, game.frequency, game.starts_at?.slice(0, 16)].join(' | '));

test('every starter calendar is read as what it is, one listing per regular night', () => {
  assert.equal(STARTER_SOURCES.length, calendars.length);
  assert.deepEqual(calendars.map((_, n) => lines(calendar(n))), [
    ['Morton Grove Senior Poker Club At Morton Grove Civic Center, Thursday 1:30 PM |  | weekly | 2026-12-31T19:30',
      'Morton Grove Senior Poker Club At Morton Grove Civic Center, Friday 11:30 AM |  | weekly | 2027-01-01T17:30'],
    ["Brainerd NLH Poker League At Yesterday's Gone Bar & Grill, Monday 6:00 PM | NLH |  | 2027-01-12T00:00",
      'Brainerd NLH Poker League At The Woods at B*Merri, Monday 6:00 PM | NLH |  | 2027-02-16T00:00'],
    ['Woodstock Poker League At Rally Point Grille, Wednesday 7:00 PM |  |  | 2026-12-31T00:00',
      "Woodstock Poker League At D'Floridian, Monday 7:00 PM |  |  | 2027-01-05T00:00", 'Woodstock Poker League At Keegans, Thursday 7:00 PM |  |  | 2027-01-08T00:00'],
    ["Wichita NLH Bar Poker Game At Kirby's Beer Store, Wednesday 7:00 PM | NLH | biweekly | 2026-12-31T01:00"],
    ["Bradenton NLH Bar Poker Game At Clancy's Irish Pub & Grill, Monday 6:00 PM | NLH | weekly | 2027-01-04T23:00",
      "Bradenton Bar Poker Game At Clancy's Irish Pub & Grill, Tuesday 2:00 PM |  | weekly | 2027-01-05T19:00"],
    ['Albuquerque Public Poker Game At The Historic Lobo Theater & Event Center, Thursday 7:00 PM |  |  | 2027-01-01T02:00',
      'Albuquerque Bar Poker Game At The Historic Lobo Theater & Event Center, Tuesday 7:00 PM |  | weekly | 2027-01-06T02:00'],
  ]);
  const everything = JSON.stringify(calendars.map((_, n) => calendar(n)));
  assert.doesNotMatch(everything, /Home Game|Dempster|Cortez|Alfalfa|Hwy|example\.com|League Host/);
  assert.equal(calendar(0).rejected, 2, 'the closure and the mahjong club are skipped, and merged nights are not');
  assert.equal(calendar(5).games[1].fingerprint, calendar(5, Date.parse('2027-01-13T18:00Z')).games[0].fingerprint, 'a removed night stays removed next week');
});

const ics = (events, header = '') => 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\n' + header + events.map(event => 'BEGIN:VEVENT\r\n' + event.join('\r\n') + '\r\nEND:VEVENT\r\n').join('') + 'END:VCALENDAR\r\n';
const night = ['UID:a', 'SUMMARY:Bar Poker', 'DTSTART;TZID=America/Chicago:20251106T190000'];
const nights = (rule, ...more) => parseHomeGameFeed({ ...feed, format: 'text' }, ics([[...night, 'RRULE:' + rule], ...more]), now).games;

test('repeat rules, exceptions and time zones give real dates, and an unclear rule gives none', () => {
  const next = (rule, ...more) => nights(rule, ...more).map(game => game.frequency + ' ' + game.starts_at);
  assert.deepEqual(next('FREQ=WEEKLY'), ['weekly 2026-01-16T01:00:00.000Z']);
  assert.deepEqual(next('FREQ=WEEKLY;INTERVAL=2;BYDAY=TH'), ['biweekly 2026-01-16T01:00:00.000Z']);
  assert.deepEqual(next('FREQ=MONTHLY;BYDAY=1TH'), ['monthly 2026-02-06T01:00:00.000Z']);
  assert.deepEqual(next('FREQ=MONTHLY;BYDAY=-1TH'), ['monthly 2026-01-30T01:00:00.000Z']);
  assert.deepEqual(next('FREQ=WEEKLY;BYDAY=TU,TH').length, 2);
  for (const rule of ['FREQ=WEEKLY;COUNT=3', 'FREQ=WEEKLY;UNTIL=20260101T000000Z', 'FREQ=WEEKLY;BYSETPOS=1', 'FREQ=YEARLY', 'FREQ=MONTHLY;BYDAY=9TH']) assert.deepEqual(next(rule), [], rule);
  const change = (...rest) => ['UID:a', 'SUMMARY:Bar Poker', 'RECURRENCE-ID;TZID=America/Chicago:20260115T190000', ...rest];
  assert.equal(next('FREQ=WEEKLY', change('DTSTART;TZID=America/Chicago:20260115T190000', 'STATUS:CANCELLED'))[0], 'weekly 2026-01-23T01:00:00.000Z');
  const skip = parseHomeGameFeed({ ...feed, format: 'text' }, ics([[...night, 'RRULE:FREQ=WEEKLY', 'EXDATE;TZID=America/Chicago:20260115T190000,20260122T190000']]), now).games;
  assert.equal(skip[0].starts_at, '2026-01-30T01:00:00.000Z');
  const at = start => parseHomeGameFeed({ ...feed, format: 'text' }, ics([['UID:b', 'SUMMARY:Bar Poker', start]]), now).games[0]?.starts_at;
  assert.equal(at('DTSTART:20260116T010000Z'), '2026-01-16T01:00:00.000Z');
  assert.equal(at('DTSTART:20260115T190000'), '2026-01-16T01:00:00.000Z', 'a floating time belongs to the approved area');
  assert.equal(at('DTSTART;TZID=Central Standard Time:20260115T190000'), '2026-01-16T01:00:00.000Z');
  for (const start of ['DTSTART;VALUE=DATE:20260115', 'DTSTART;TZID=Mars/Base:20260115T190000', 'DTSTART;TZID=America/Chicago:20260308T023000']) assert.equal(at(start), undefined, start);
});

test('a calendar never publishes a home, a private entry, another city or a motorcycle ride', () => {
  const one = (...rest) => parseHomeGameFeed({ ...feed, format: 'text' }, ics([['UID:a', 'DTSTART;TZID=America/Chicago:20260115T190000', ...rest]]), now).games[0]?.name;
  assert.equal(one('SUMMARY:Poker', "LOCATION:Joe's Tavern\\, 12 Main St\\, Amarillo\\, TX 79101\\, USA"), "Amarillo Bar Poker Game At Joe's Tavern, Thursday 7:00 PM");
  assert.equal(one('SUMMARY:Poker', "LOCATION:Joe's House\\, 12 Main St\\, Amarillo\\, TX 79101"), 'Amarillo Public Poker Game, Thursday 7:00 PM');
  assert.equal(one('SUMMARY:Poker fundraiser', 'LOCATION:VFW Post 1475\\, Amarillo\\, TX'), 'Amarillo Charity Poker Event At VFW Post 1475, Thursday 7:00 PM');
  assert.equal(one('SUMMARY:Poker', 'LOCATION:VFW Post 1475\\, Amarillo\\, TX'), 'Amarillo Lodge Poker Game At VFW Post 1475, Thursday 7:00 PM');
  for (const row of [['SUMMARY:Poker', 'LOCATION:The Pub\\, Austin\\, TX'], ['SUMMARY:Poker', 'CLASS:PRIVATE'], ['SUMMARY:Poker', 'STATUS:TENTATIVE'],
    ['SUMMARY:Poker Run'], ['SUMMARY:Poker at the casino'], ['SUMMARY:Lone Star Poker Club'], ['SUMMARY:Bingo']]) assert.equal(one(...row), undefined, row.join());
  assert.throws(() => parseHomeGameFeed({ ...feed, format: 'text' }, ics([night]).replace('END:VCALENDAR', ''), now), /Incomplete Source Markup/);
});

test('structured pages with entities, nested events, one-line addresses and no length are read', () => {
  const event = { '@type': 'Event', name: 'Texas Hold&#8217;em', description: '&lt;p&gt;Every Friday&lt;/p&gt;', startDate: '2026-01-16T19:00:00-06:00', endDate: '2026-01-16T19:00:00-06:00' };
  const pub = { '@type': 'Place', name: 'Joe&#039;s Pub', address: '12 Main St, Amarillo, TX 79101' };
  const page = body => parseHomeGameFeed({ ...feed, format: 'html' }, '<script type="application/ld+json">' + JSON.stringify(body) + '</script>', now).games.map(game => game.name + ' | ' + game.game_type);
  const expected = ["Amarillo NLH Bar Poker Game At Joe's Pub | NLH"];
  assert.deepEqual(page({ ...event, location: pub }), expected);
  assert.deepEqual(page([{ '@graph': [{ '@type': 'Organization' }, { ...event, location: pub }] }]), expected);
  assert.deepEqual(page({ '@graph': { ...event, location: pub } }), expected);
  assert.deepEqual(page({ '@type': 'EventSeries', name: 'Winter Season', location: pub, subEvent: [event] }), expected);
  assert.deepEqual(page({ ...event, location: { ...pub, address: '12 Main St, Austin, TX 78701' } }), []);
  assert.equal(ad('Weekly poker night at the VFW Post, NLH').name, 'Amarillo NLH Lodge Poker Game');
});

test('starter sources pass the registration checks, and only the calendar export switch may follow an address', () => {
  for (const { organizer, evidence, venue, ...row } of STARTER_SOURCES) {
    assert.ok(organizer && evidence);
    assert.match(row.permission, /No Written Permission On File/);
    assert.equal(sourceInput({ ...row, authorized: true }, uuid(1))?.url, row.url, row.url);
    assert.equal(sourceInput(row, uuid(1)), null, 'staff must confirm');
  }
  const url = value => sourceInput({ ...feed, country: 'US', permission: 'Partner feed rights', authorized: true, url: value }, uuid(1));
  assert.ok(url('https://calendar.google.com/calendar/ical/x%40group.calendar.google.com/public/basic.ics'));
  for (const bad of ['?ical=1&key=x', '?key=x&ical=1', '?ical=2', '?key=x?ical=1', '?ical=1#x']) assert.equal(url('https://feed.example/list/' + bad), null, bad);
});

test('an iCalendar answer is accepted from a source registered as text', async t => {
  const body = ics([[...night, 'RRULE:FREQ=WEEKLY']]);
  t.mock.method(https, 'get', (url, options, next) => {
    if (url.endsWith('/robots.txt')) { const none = Object.assign(Readable.from([Buffer.from('missing')]), { statusCode: 404, complete: true, headers: {} }); next(none); return none; }
    const res = Object.assign(Readable.from([Buffer.from(body)]), { statusCode: 200, complete: true, headers: { 'content-type': 'text/calendar; charset=UTF-8' } });
    next(res);
    return res;
  });
  const { collectHomeGames } = await import('../src/lib/home-games/collector.mjs');
  assert.equal((await collectHomeGames({ ...feed, format: 'text' })).games[0].frequency, 'weekly');
});

test('staff register a starter source in one confirmed tap through the ordinary add action', async () => {
  const { env, view } = await discovery();
  try {
    const asked = [];
    env.window.confirm = message => { asked.push(message); return asked.length > 1; };
    const label = 'Register ' + STARTER_SOURCES[0].organizer;
    const tap = () => view.do(() => view.root.findAllByType('button').find(button => [button.props.children].flat().join('') === label).props.onClick());
    const before = env.requests.length;
    await tap();
    assert.equal(env.requests.length, before, 'declining sends nothing');
    await tap();
    assert.match(asked[1], /No Written Permission Is On File/);
    const { organizer, evidence, venue, ...row } = STARTER_SOURCES[0];
    assert.deepEqual(env.requests.find(request => request.body?.action === 'add').body, { ...row, action: 'add', authorized: true });
  } finally { await view.close(); }
});

test('staff undo one night by its date, and see what players use', async () => {
  const db = database({});
  const calls = [];
  db.rpc = async (name, args) => { calls.push([name, args]); return { data: name === 'pnm_game_nightly_undo' ? { put_back: 4, hidden: 1, kept: 0 } : { weeks: [] }, error: null }; };
  const done = await admin(db, { action: 'undoNight', day: '2027-01-01' });
  assert.equal(done.code, 200);
  assert.deepEqual(JSON.parse(JSON.stringify(done.body?.undone ?? done.data?.undone ?? done.json?.undone ?? null)), { put_back: 4, hidden: 1, kept: 0 });
  assert.equal(JSON.stringify(calls[0]), JSON.stringify(['pnm_game_nightly_undo', { p_day: '2027-01-01' }]));
  for (const day of [undefined, '', "2027-01-01'; drop", '1/1/2027']) assert.equal((await admin(db, { action: 'undoNight', day })).code, 400);
  assert.equal(calls.filter(([name]) => name === 'pnm_game_nightly_undo').length, 1);

  const env = world({});
  const { GameScorecard } = load('src/components/admin/GameDiscoveryMetrics.jsx', env);
  const undone = [], shown = [];
  const card = { weeks: [{ week: '2026-12-28', used: { call: 3 } }], towns: [{ city: 'Largo', state: 'FL', views: 9, reached: 3 }], gaps: [{ city: 'Tulsa', state: 'OK', searches: 4 }],
    leagues: [{ organizer: 'AHL Poker', nights: 40, read_at: '2026-12-29T05:20:00+00:00', failing_since: '2026-12-30T05:20:00+00:00' }, { organizer: 'World Tavern Poker', nights: 200, read_at: '2027-01-01T05:20:00+00:00', failing_since: null }],
    nightly: [{ day: '2027-01-01', changed: 700, added: 2, renamed: 1, undone_at: null }, { day: '2026-12-31', changed: 5, added: 0, renamed: 0, undone_at: '2027-01-01T01:00:00+00:00' }] };
  const view = await mount(GameScorecard, { card, busy: false, onShow: day => shown.push(day), night: { day: '2027-01-01', changes: [{ id: 'a', name: 'League At Bar 1, Monday 1:00 PM', city: 'Largo', state: 'FL', added: false, changed: { name: ['League At Bar 1, Monday 1:00 PM', 'League At Bar 1, Monday 7:00 PM'] } }] }, onUndo: day => undone.push(day) }, env);
  try {
    for (const words of [/Largo, FL/, /Tulsa, OK/, /AHL Poker · Not Readable Since Dec 30/, /1 Of 2 Read/, /Name And Time: League At Bar 1, Monday 1:00 PM → League At Bar 1, Monday 7:00 PM/]) assert.match(view.text(), words);
    const buttons = view.root.findAllByType('button');
    assert.equal(buttons.length, 3, 'a night already undone can be read and not undone again');
    await view.do(() => buttons[0].props.onClick());
    assert.deepEqual(shown, ['2027-01-01']);
    await view.do(() => buttons[1].props.onClick());
    assert.deepEqual(undone, ['2027-01-01']);
  } finally { await view.close(); }
});
