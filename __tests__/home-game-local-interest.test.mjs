// LOOKING FOR A GAME AND LOCAL INTEREST (2026-12-30).
//
// Why it broke: the local request form posted "Local Area", "US" when a room
// had no area, and said nothing when the database refused. The host's demand
// panel read saved-search keys no saved search has, so it always said there was
// no demand. An empty search offered nothing to do. A signed-out player who
// tapped Sign In To Claim This Seat came back without the seat. Two pages sent
// and stored the exact GPS fix.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, mount, sourceOf, world } from './helpers/home-game-screen.mjs';
import {
  REQUEST_DAYS, REQUEST_GAMES, REQUEST_STAKES, aggregateInterest, countPlayers, hostInterestHref, hostPrefill, interestPhrase,
  normalizeRequest, readArea, readLocalInterest, readReturnedRequest, requestReturnPath, sameRequest,
} from '../src/lib/home-games/localInterest.mjs';

const CARD = 'src/components/home-games/LookingForGame.jsx';
const ROUTE = 'pages/api/public/home-games/interest.js';
const ask = (user_id, extra = {}) => ({ user_id, city: 'Austin', state: 'TX', game_type: 'NLH', stakes: '$1/$2', preferred_day: 'Friday', ...extra });
const crowd = (n, extra) => Array.from({ length: n }, (_, i) => ask('u' + i, extra));
const plain = value => JSON.parse(JSON.stringify(value));

test('a group needs three different players, however each one spelled it', () => {
  assert.deepEqual(aggregateInterest([ask('a'), ask('b'), ask('b'), ask('b')]), [], 'one player asking three times is one player');
  const groups = aggregateInterest([ask('a'), ask('b', { city: ' austin ', state: 'tx', game_type: 'nlhe', stakes: '1/2', preferred_day: 'fridays' }),
    ask('c', { city: 'AUSTIN', state: 'Texas', game_type: "No Limit Hold'em", stakes: '$1 / $2', preferred_day: 'Fri' }), ask('d', { preferred_day: 'Sunday' })]);
  assert.deepEqual(groups, [{ city: 'Austin', state: 'TX', game_type: 'NLH', stakes: '$1/$2', preferred_day: 'Friday', players: 3 }]);
  assert.equal(interestPhrase({ ...groups[0], players: 5 }), '5 Players Near Austin Want $1/$2 NLH On Fridays');
  assert.equal(interestPhrase({ ...groups[0], stakes: 'Any Stakes', preferred_day: 'Any Day' }), '3 Players Near Austin Want NLH At Any Stakes On Any Day');
  assert.deepEqual(aggregateInterest(crowd(4), { city: 'Dallas' }), []);
  assert.equal(aggregateInterest(crowd(4), { city: 'austin' })[0].players, 4);
});

test('players near a city are counted once each, never below three, and never give a small group away', () => {
  const mixed = [ask('a'), ask('a', { game_type: 'PLO' }), ask('b', { stakes: '$2/$5' }), ask('c', { preferred_day: 'Sunday' })];
  assert.equal(countPlayers(mixed, 'austin'), 3, 'three people who each want something else');
  assert.equal(countPlayers(mixed.slice(0, 3), 'Austin'), 0);
  assert.equal(countPlayers(mixed, 'Dallas'), 0);
  assert.equal(countPlayers(mixed, ''), 0, 'no city, no count');
  const beside = n => [...crowd(3), ...Array.from({ length: n }, (_, i) => ask('x' + i, { stakes: '$5/$10', preferred_day: REQUEST_DAYS[i + 1] }))];
  assert.deepEqual([0, 1, 2, 3].map(n => countPlayers(beside(n), 'Austin')), [3, 3, 3, 6]);
});

test('the setup form shows the real count beside a finished city, and nothing otherwise', async () => {
  const open = async (props, reply) => {
    const env = world({ server: () => reply });
    const Card = load('src/components/home-games/LocalPlayersWaiting.jsx', env).default;
    const view = await mount(Card, props, env);
    assert.equal(env.requests.length, 0, 'nothing is asked while the host types');
    await env.wait(700);
    return { env, view };
  };
  const body = { success: true, groups: [] };
  const shown = await open({ city: 'austin', state: 'TX' }, { status: 200, body: { ...body, players: 5 } });
  assert.equal(shown.view.text(), '5 Players Near Austin Are Looking For A Game');
  assert.match(shown.env.requests[0].url, /interest\?state=TX&city=Austin$/);
  for (const reply of [{ status: 200, body }, { status: 200, body: { ...body, players: 2 } }, { status: 503, body: { success: false } }]) {
    assert.equal((await open({ city: 'Austin', state: 'TX' }, reply)).view.text(), '');
  }
  for (const place of [{ city: '', state: 'TX' }, { city: 'Austin', state: '' }, { city: '12 Elm St', state: 'TX' }, { city: 'Austin', state: 'T' }]) {
    assert.equal((await open(place, { status: 200, body: { ...body, players: 9 } })).env.requests.length, 0, JSON.stringify(place));
  }
  assert.match(sourceOf('pages/hub/commander/home-games/create.js'), /<LocalPlayersWaiting city=\{formData\.city\} state=\{formData\.state\} \/>/);
});

test('an address, a placeholder or an unreadable request is never a place', () => {
  for (const extra of [{ city: '123 Main St' }, { city: 'Local Area' }, { state: 'US' }, { game_type: 'call me' }, { stakes: 'whatever' }, { preferred_day: 'soon' }, { city: null }]) {
    assert.equal(normalizeRequest(ask('a', extra)), null, JSON.stringify(extra));
    assert.deepEqual(aggregateInterest(crowd(5, extra)), []);
  }
  assert.equal(sameRequest(ask('a'), ask('b', { city: 'austin', stakes: '1/2' })), true);
  assert.equal(sameRequest(ask('a'), ask('a', { stakes: '$2/$5' })), false);
  assert.deepEqual(readArea('Oak Lawn, IL'), { city: 'Oak Lawn', state: 'IL' });
  for (const label of ['', 'General Location', 'Dropped Pin', '12 Elm St, Austin, TX']) assert.deepEqual(readArea(label), { city: '', state: '' });
});

test('every choice the card offers survives the trip through the database spelling', () => {
  for (const { value } of REQUEST_GAMES) assert.equal(normalizeRequest(ask('a', { game_type: value })).game_type, value);
  for (const stakes of REQUEST_STAKES) assert.equal(normalizeRequest(ask('a', { stakes })).stakes, stakes);
  for (const preferred_day of REQUEST_DAYS) assert.equal(normalizeRequest(ask('a', { preferred_day })).preferred_day, preferred_day);
});

test('choices survive sign in, and Host This Game fills the wizard', () => {
  const form = { city: 'Austin', state: 'TX', game_type: 'PLO', stakes: '$2/$5', preferred_day: 'Any Day' };
  const path = requestReturnPath({ pathname: '/hub/home-games', search: '?state=TX&lfg_city=Old' }, form);
  assert.match(path, /^\/hub\/home-games\?state=TX&/);
  assert.deepEqual(readReturnedRequest(path.slice(path.indexOf('?'))), form);
  assert.equal(readReturnedRequest('?state=TX'), null);
  assert.equal(readReturnedRequest('?lfg_city=1+Main+St&lfg_state=ZZ').city, '');
  const options = ['$1/$2', 'Custom'];
  const link = group => hostPrefill(hostInterestHref(group).split('?')[1], options);
  assert.deepEqual(link(normalizeRequest(ask('a'))), { city: 'Austin', state: 'TX', game_type: 'nlhe', stakes: '$1/$2', recurring: true, schedule_days: ['friday'] });
  assert.deepEqual(link(form), { city: 'Austin', state: 'TX', game_type: 'plo', stakes: 'Custom', custom_stakes: '$2/$5' });
  assert.equal(hostPrefill('?city=Austin&state=TX', options), null);
  const wizard = sourceOf('pages/hub/commander/home-games/create.js');
  for (const game of REQUEST_GAMES) assert.ok(wizard.includes(`{ value: '${game.wizard}', label:`), game.wizard);
  assert.match(wizard, /hostPrefill\(window\.location\.search,STAKES_OPTIONS\)/);
});

function fakeDb(answer) {
  const calls = [];
  const query = new Proxy({}, { get: (_t, key) => (...args) => {
    calls.push([key, ...args]);
    return key === 'range' ? Promise.resolve(answer(args)) : query;
  } });
  return { calls, from: name => { calls.push(['from', name]); return query; } };
}

test('the read is bounded, open, recent and never reads a note', async () => {
  const now = Date.parse('2026-12-30T12:00:00Z');
  const db = fakeDb(([from]) => ({ data: from === 0 ? crowd(1000) : [ask('late')], error: null }));
  const { groups, players } = await readLocalInterest(db, { state: 'TX', city: 'Austin' }, now);
  assert.equal(groups[0].players, 1001, 'a second page is read');
  assert.equal(players, 1001);
  const said = JSON.stringify(db.calls);
  assert.match(said, /\["eq","status","open"\]/);
  assert.match(said, /\["gte","created_at","2026-11-30T12:00:00.000Z"\]/);
  assert.doesNotMatch(said, /notes/);
  await assert.rejects(readLocalInterest(fakeDb(() => ({ data: null, error: new Error('down') })), { state: 'TX' }));
  const endless = fakeDb(() => ({ data: crowd(1000), error: null }));
  await assert.rejects(readLocalInterest(endless, { state: 'TX' }), /Incomplete/);
  assert.equal(endless.calls.filter(call => call[0] === 'range').length, 10);
});

async function callRoute(query, answer, { method = 'GET', allowed = true } = {}) {
  const env = world();
  const LIMITS = { read: { max: 120 } };
  const seen = [];
  const route = load(ROUTE, env, {
    serviceRoleKey: { requireServiceRoleKey: () => 'key' },
    supabaseServerClient: { createClient: () => fakeDb(answer) },
    apiRateLimit: { LIMITS, applyRateLimit: (_req, _res, limit) => { seen.push(limit); return allowed; } },
    apiErrorHandler: { reportApiError() {} },
  }).default;
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  await route({ method, query }, res);
  assert.equal(seen[0], LIMITS.read);
  return res;
}

test('the public route shows groups only, says no more than not enough yet, and a failure is a 503', async () => {
  const rows = [...crowd(3, { notes: 'secret', id: 'row-id' }), ask('x', { stakes: '$5/$10' }), ask('y', { stakes: '$5/$10' })];
  const good = await callRoute({ state: 'tx', city: 'austin' }, () => ({ data: rows, error: null }));
  assert.equal(good.statusCode, 200);
  assert.deepEqual(plain(good.body), { success: true, status: 'ready', groups: [{ city: 'Austin', state: 'TX', game_type: 'NLH', stakes: '$1/$2', preferred_day: 'Friday', players: 3 }], players: 3 },
    'five players ask, but five beside a group of three would give away the other two');
  assert.match(good.headers['Cache-Control'], /s-maxage=300/);
  const none = plain((await callRoute({ state: 'TX' }, () => ({ data: [], error: null }))).body);
  assert.deepEqual(plain((await callRoute({ state: 'TX' }, () => ({ data: crowd(2), error: null }))).body), none, 'two players look exactly like none');
  assert.deepEqual(none, { success: true, status: 'not_enough_yet', groups: [] });
  const down = await callRoute({ state: 'TX' }, () => ({ data: null, error: { message: 'timeout' } }));
  assert.equal(down.statusCode, 503);
  assert.equal(down.headers['Cache-Control'], 'no-store');
  assert.equal(down.body.groups, undefined);
  for (const query of [{}, { state: 'ZZ' }, { state: ['TX', 'IL'] }, { state: 'TX', city: '123 Main St' }]) {
    assert.equal((await callRoute(query, () => ({ data: [], error: null }))).statusCode, 400, JSON.stringify(query));
  }
  assert.equal((await callRoute({ state: 'TX' }, () => ({ data: [], error: null }), { method: 'POST' })).statusCode, 405);
  assert.equal((await callRoute({ state: 'TX' }, () => ({ data: [], error: null }), { allowed: false })).statusCode, undefined);
});

/** The card with a server that keeps requests the way the RPC does. */
async function openCard(props = { area: 'Austin, TX' }, { groups = [], open = [], refuse = {}, account = 'ana', search = '' } = {}) {
  const store = [...open];
  const env = world({ search, server: ({ rpc, args, url }) => {
    if (url) return refuse.interest ? { status: 503, body: { success: false } } : { status: 200, body: { success: true, groups } };
    if (rpc !== 'hg_local_game_requests') return null;
    if (refuse[args.p_action]) return { status: refuse[args.p_action], body: { error: 'connection lost' } };
    if (args.p_action === 'create') store.push({ id: 'r' + store.length, mine: true, ...args.p_data });
    if (args.p_action === 'close') store.splice(store.findIndex(row => row.id === args.p_data.request_id), 1);
    return { status: 200, body: { ok: true, requests: store } };
  } });
  env.window.location.pathname = '/hub/home-games';
  const view = await mount(load(CARD, env, { useHomeAccount: { useHomeAccount: () => account } }).default, props, env);
  const submit = () => view.do(() => view.root.findByType('form').props.onSubmit({ preventDefault() {} }));
  const actions = kind => env.requests.filter(r => r.args?.p_action === kind);
  return { env, view, submit, actions };
}

test('the card posts a real place, says so, lists it with a close, and refuses the same request twice', async () => {
  const { view, submit, actions } = await openCard();
  try {
    await submit();
    assert.deepEqual(plain(actions('create')[0].args.p_data), { city: 'Austin', state: 'TX', game_type: 'NLH', stakes: '$1/$2', preferred_day: 'Friday', notes: '' });
    assert.match(view.text(), /Request Posted For Austin, TX/);
    assert.match(view.text(), /Your Open Requests/);
    assert.ok(actions('list').every(r => r.args.p_data.city === 'Austin' && r.args.p_data.state === 'TX'), 'listed by area: the nationwide list stops at 40');
    await submit();
    assert.equal(actions('create').length, 1);
    assert.match(view.text(), /You Already Have This Request Open/);
    await view.do(() => view.button('Close').props.onClick());
    assert.match(view.text(), /Request Closed/);
    assert.doesNotMatch(view.text(), /Your Open Requests/);
  } finally { await view.close(); }
});

test('without a place nothing is posted, and every failure is said out loud', async () => {
  const blank = await openCard({ area: 'General Location' });
  await blank.submit();
  assert.equal(blank.actions('create').length, 0, 'never "Local Area", "US"');
  assert.match(blank.view.text(), /Enter A City And Choose A State/);
  await blank.view.close();
  for (const [refuse, words] of [[{ create: 500 }, /Was Not Posted/], [{ create: 429 }, /Too Many Requests/], [{ list: 500 }, /Nothing Was Posted/], [{ create: 401 }, /Sign In Expired/]]) {
    const { view, submit } = await openCard(undefined, { refuse });
    await submit();
    assert.match(view.text(), words);
    assert.doesNotMatch(view.text(), /Request Posted For/);
    await view.close();
  }
});

test('interest is shown with a host link, and a failed read never looks like no interest', async () => {
  const groups = [{ city: 'Austin', state: 'TX', game_type: 'NLH', stakes: '$1/$2', preferred_day: 'Friday', players: 5 }];
  const shown = await openCard(undefined, { groups });
  assert.match(shown.view.text(), /5 Players Near Austin Want \$1\/\$2 NLH On Fridays/);
  assert.match(shown.view.root.findAllByType('a')[0].props.href, /^\/hub\/commander\/home-games\/create\?from=local_interest&city=Austin/);
  await shown.view.close();
  const none = await openCard();
  assert.match(none.view.text(), /Not Enough Local Interest To Show Yet/);
  await none.view.close();
  const failed = await openCard(undefined, { refuse: { interest: true } });
  assert.match(failed.view.text(), /Local Interest Is Unavailable Right Now/);
  assert.doesNotMatch(failed.view.text(), /Not Enough/);
  await failed.view.close();
});

test('a signed-out player signs in and comes back to the same page and choices', async () => {
  const { view, actions } = await openCard(undefined, { account: false, search: '?radius=50' });
  const link = view.root.findAllByType('a').find(a => a.props.href.startsWith('/auth/login?redirect='));
  const back = decodeURIComponent(link.props.href.split('redirect=')[1]);
  assert.match(back, /^\/hub\/home-games\?radius=50&lfg_city=Austin&lfg_state=TX/);
  assert.equal(actions('list').length, 0);
  await view.close();
  const again = await openCard({}, { search: '?lfg_city=Dallas&lfg_state=TX&lfg_game_type=PLO&lfg_stakes=$2/$5&lfg_preferred_day=Sunday' });
  await again.submit();
  assert.deepEqual(plain(again.actions('create')[0].args.p_data), { city: 'Dallas', state: 'TX', game_type: 'PLO', stakes: '$2/$5', preferred_day: 'Sunday', notes: '' });
  await again.view.close();
  assert.match(sourceOf('pages/hub/poker-near-me/lobby.js'), /key\.startsWith\('lfg_'\)\) params\.set\(key, value\)/, 'the lobby rewrites its address before the pod loads');
});

test('typing a city sends nothing until the player leaves the field', async () => {
  const { env, view } = await openCard();
  const before = env.requests.length;
  const input = () => view.root.findByType('input').props;
  await view.do(() => input().onChange({ target: { value: 'Dall' } }));
  await view.do(() => input().onChange({ target: { value: 'Dallas' } }));
  assert.equal(env.requests.length, before);
  await view.do(() => input().onBlur());
  assert.equal(env.requests.length, before + 2, 'one list and one interest read');
  await view.close();
});

test('sign in to claim a seat keeps the seat', async () => {
  const env = world();
  const Panel = load('src/components/home-games/PlayerPhase3Panel.jsx', env).default;
  const view = await mount(Panel, { groupId: 'g', nextGame: { id: 'game 1' }, seatDestination: id => '/hub/home-games/club?seatEvent=' + encodeURIComponent(id) }, env);
  const link = view.root.findAllByType('a').find(a => /Claim This Seat/.test(a.children.join('')));
  assert.equal(link.props.href, '/auth/login?redirect=' + encodeURIComponent('/hub/home-games/club?seatEvent=game%201'));
  assert.equal(view.find('LookingForGame').length, 1);
  await view.close();
  assert.match(sourceOf('pages/hub/home-games/[slug].js'), /seatDestination=\{seatDestination\}/);
});

test('the host sees real local interest, own city first, and a failure is not "no demand"', async () => {
  const group = (city, players) => ({ city, state: 'TX', game_type: 'NLH', stakes: '$1/$2', preferred_day: 'Friday', players });
  for (const failing of [false, true]) {
    const env = world({ server: ({ rpc, url }) => {
      if (url) return failing ? { status: 503, body: { success: false } } : { status: 200, body: { success: true, groups: [group('Dallas', 9), group('Austin', 4)] } };
      if (rpc === 'from:commander_home_groups') return { status: 200, body: { city: 'Austin', state: 'TX' } };
      return failing ? { status: 500, body: {} } : { status: 200, body: { ok: true, demand: [], attribution: [] } };
    } });
    const Pack = load('src/components/home-games/GameNightPowerPack.jsx', env).default;
    const view = await mount(Pack, { groupId: 'g', canManage: true }, env);
    const panel = view.root.findAllByType('details').find(d => d.findByType('summary').children.join('').includes('Local Player Interest'));
    await view.do(() => panel.props.onToggle({ currentTarget: { open: true } }));
    if (failing) {
      assert.match(view.text(), /Local Interest Could Not Be Loaded/);
      assert.match(view.text(), /Source Attribution Could Not Be Loaded/);
      assert.doesNotMatch(view.text(), /Not Enough|No Attributed Visits/);
    } else {
      assert.ok(view.text().indexOf('4 Players Near Austin') < view.text().indexOf('9 Players Near Dallas'));
      assert.match(view.text(), /4 Players Near Austin/);
    }
    await view.close();
  }
});

const LAT = 30.267153, LNG = -97.743061;
const locate = env => { env.navigator.geolocation = { getCurrentPosition: yes => yes({ coords: { latitude: LAT, longitude: LNG } }) }; };
function gpsWorld(groups, stored) {
  const env = world({ server: ({ url }) => (url ? { status: 200, body: { success: true, groups, pagination: { has_more: false } } } : null) });
  const kept = new Map(stored ? [['sp-user-gps', JSON.stringify({ lat: LAT, lng: LNG, time: Date.now(), ...stored })]] : []);
  env.globals.localStorage = { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: k => kept.delete(k) };
  const answer = env.globals.fetch;
  env.globals.fetch = async (...args) => ({ ...await answer(...args), headers: { get: () => 'application/json' } });
  locate(env);
  return { env, kept };
}
const manualOrigin = { manualOnly: () => false, manualArea: () => null };
const useOriginPicker = { __esModule: true, default: () => ({ manual: false, open() {}, picker: null, rememberRadius() {} }) };
const localDiscovery = { savedDiscovery: () => null, homeGameRadius: () => 50 };
const roughOnly = (env, kept) => {
  const urls = env.requests.filter(r => r.url?.includes('discover')).map(r => new URL(r.url, 'https://smarter.poker').searchParams);
  assert.ok(urls.length > 0);
  for (const params of urls) assert.deepEqual([params.get('lat'), params.get('lng')], ['30.27', '-97.74']);
  if (kept) assert.deepEqual([JSON.parse(kept.get('sp-user-gps')).lat, JSON.parse(kept.get('sp-user-gps')).lng], [30.27, -97.74]);
};

test('Open Seats Near You stores and sends a rounded location only', async () => {
  const { env, kept } = gpsWorld([]);
  const List = load('src/components/home-games/OpenSeatsNearby.jsx', env, { manualOrigin, useOriginPicker, localDiscovery,
    useHomeFeatureSwitches: { __esModule: true, default: () => ({ open_seats_nearby: true }) } }).default;
  const view = await mount(List, {}, env);
  await view.do(() => view.button('Use My Location').props.onClick());
  roughOnly(env, kept);
  await view.close();
});

const nightOf = (matches, reset = () => {}) => ({ useNightDirectory: () => ({ matches, controls: null, loading: false, failed: false, reset }), listingFields: () => ({}), NightBadges: () => null });
const useAvatarOf = { useAvatar: () => ({ user: null }) };
async function nearMe(groups, { stored, night = nightOf([]) } = {}) {
  const { env, kept } = gpsWorld(groups, stored);
  const Page = load('pages/hub/home-games/near-me.js', env, { manualOrigin, useOriginPicker, localDiscovery, NightDirectory: night, AvatarContext: useAvatarOf }).default;
  return { env, kept, view: await mount(Page, {}, env) };
}

test('Home Games Near Me rounds a new fix and a precise one another page left', async () => {
  const fresh = await nearMe([]);
  await fresh.view.do(() => fresh.view.root.findAllByType('button').find(b => b.children.includes('Use My Location')).props.onClick());
  roughOnly(fresh.env, fresh.kept);
  await fresh.view.close();
  const old = await nearMe([], { stored: { label: 'Austin, TX' } });
  roughOnly(old.env);
  assert.equal(old.view.find('LookingForGame')[0].props.area, 'Austin, TX', 'an empty result offers the card, with the known city');
  await old.view.close();
});

test('night filters that hide every game offer a way back, not just a zero', async () => {
  let cleared = 0;
  const { view } = await nearMe([{ id: 'a', name: 'Game' }], { stored: {}, night: nightOf([], () => { cleared += 1; }) });
  assert.match(view.text(), /No Games Match Your Filters/);
  assert.equal(view.find('LookingForGame').length, 1);
  await view.do(() => view.button('Clear Game Night Filters').props.onClick());
  assert.equal(cleared, 1);
  await view.close();
});

test('every empty Home Games result offers the card, and only once the answer is known', () => {
  assert.match(sourceOf('pages/hub/home-games.js'), /!night\.loading && !night\.failed && <LookingForGame /);
  assert.match(sourceOf('src/components/poker-near-me/lobby/PodHomeGames.jsx'), /returned \|\| \(noMatches && matches\.length === 0 && !loading && !failed\)/);
  assert.match(sourceOf('pages/hub/home-games/in/[state]/index.js'), /<LookingForGame state=\{stateSlugToCode\(stateSlug\)\} \/>/);
});
