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
  assert.equal(ad('Bar poker Thursdays').name, 'Amarillo Public Poker Game');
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
  assert.deepEqual([health({ failed: true }), health({ last_run: '2026-01-08' }), health({ last_run: null }), health({ accepted: 0 }), health({}), health({ enabled: false, failed: true })],
    ['Failed', 'Overdue', 'Overdue', 'Nothing Accepted', 'Healthy', 'Paused']);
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
