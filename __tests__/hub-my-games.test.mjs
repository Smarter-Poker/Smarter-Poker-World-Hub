import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createRouteContext, loadModule, response } from './helpers/api-route-vm.mjs';
import { gamesStrip, startsIn } from '../src/lib/hub/myGames.mjs';
import { HUB_SWITCHES, forgetSwitches, readSwitchedOff, switchedOff } from '../src/lib/hub/switches.mjs';
import { validCount } from '../src/lib/hub/navigationCounts.mjs';

const now = new Date(2026, 11, 22, 9, 0);
const club = { id: 'c1', name: 'KINGS CLUB' };
const at = (...time) => new Date(...time).toISOString();

test('a held seat comes before everything, then the club, then a first club', () => {
  assert.deepEqual(gamesStrip({ club, cashGames: 4, players: 9, seat: { id: 't 1', name: 'NLH 1/2' } }, now),
    { kind: 'seat', main: { href: '/hub/club-arena/table/t%201', title: 'Back To Your Table', detail: 'NLH 1/2' } });
  const strip = gamesStrip({ club, cashGames: 4, players: 1, nextEvent: { id: 'f1', startsAt: at(2026, 11, 22, 13, 30) } }, now);
  assert.deepEqual(strip.main, { href: '/hub/club-arena/clubs/c1', title: 'KINGS CLUB', detail: '4 Cash Games · 1 Player', counts: true });
  assert.deepEqual(strip.side, { href: '/hub/club-arena/tournaments/f1', title: 'Next Event', detail: '1:30 PM' });
  assert.equal(gamesStrip({ club: null, cashGames: 0, players: 0 }, now).kind, 'join');
});

test('it never invents games: full, empty, late and unreadable answers all say something true', () => {
  assert.equal(gamesStrip({ club, cashGames: 1, players: 0 }, now).main.detail, '1 Cash Game · 0 Players');
  assert.equal(gamesStrip({ club, cashGames: 0, players: 0 }, now).main.detail, '0 Cash Games · 0 Players');
  assert.equal(gamesStrip({ club, cashGames: 'x', players: -3 }, now).main.detail, 'Open Your Club Lobby');
  assert.equal(gamesStrip({ club, nextEvent: { id: 'f', startsAt: at(2026, 11, 22, 8) } }, now).side, undefined);
  assert.equal(gamesStrip({ club, nextEvent: { id: 'f', startsAt: 'soon' } }, now).side, undefined);
  for (const nothing of [null, undefined, 'x']) assert.equal(gamesStrip(nothing, now).kind, 'arena');
  assert.equal(startsIn(at(2026, 11, 22, 9, 12), now), 'In 12 Minutes');
  assert.equal(startsIn(at(2026, 11, 22, 9, 1), now), 'In 1 Minute');
  assert.equal(startsIn(at(2026, 11, 23, 0, 30), now), 'Tomorrow 12:30 AM');
});

test('every word the strip shows starts with a capital', () => {
  for (const games of [null, { club: null }, { club, cashGames: 2, players: 0 }, { club }, { seat: { id: 'x' } }, { club, cashGames: 1, players: 2, nextEvent: { id: 'f', startsAt: at(2026, 11, 22, 9, 5) } }]) {
    const { main, side } = gamesStrip(games, now);
    for (const text of [main.title, main.detail, side?.title, side?.detail].filter(Boolean)) {
      for (const word of text.split(/[\s-]+/)) assert.match(word, /^[A-Z0-9·?]/, text);
    }
  }
  for (const target of ['club-arena', 'join-club', 'tournaments']) assert.equal(validCount('open', target, 'games'), true);
});

async function call(path, { session, db, req = {}, proof } = {}) {
  const res = response();
  res.end = () => { res.headersSent = true; };
  const route = await loadModule(path, {
    serverAuth: { getServerUserWithFallback: async () => session },
    apiSupabase: { getServiceSupabase: () => db },
    apiRateLimit: { applyRateLimit: () => true, LIMITS: {} },
    adminSecondFactor: { withAdminSecondFactor: handler => handler },
    switches: { HUB_SWITCHES, switchedOff },
    intentPagesServer: { requestOrigin: () => 'https://smarter.poker' }, tonightNearTown: { roomTournamentTonight: async () => null },
    operatorAudit: { auditOperatorAction: async () => ({ ok: true }) },
  }, createRouteContext());
  await route.namespace.default({ method: 'GET', headers: {}, query: { userId: randomUUID() }, adminSecondFactor: proof, ...req }, res);
  return res;
}

test('games are read for the verified session only', async () => {
  const user = { id: randomUUID(), role: 'authenticated' };
  const asked = [];
  const db = { rpc: async (name, args) => { asked.push([name, { ...args }]); return { data: { club: null } }; } };
  assert.equal((await call('pages/api/hub/my-games.js', { session: { user }, db })).statusCode, 200);
  assert.deepEqual(asked, [['hub_my_games', { p_user_id: user.id }]]);
  for (const session of [{}, { user, error: 'revoked' }, { user: { ...user, role: 'anon' } }]) {
    assert.equal((await call('pages/api/hub/my-games.js', { session, db })).statusCode, 401);
  }
  assert.equal((await call('pages/api/hub/my-games.js', { session: { user }, db, req: { method: 'POST' } })).statusCode, 405);
  assert.equal(asked.length, 1);
  const down = { rpc: async () => ({ error: {} }) };
  assert.equal((await call('pages/api/hub/my-games.js', { session: { user }, db: down })).statusCode, 503);
});

test('KINGS defaults ahead of recent play and a selected club supplies both its counts and event', async () => {
  const kings = { id: 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4', name: 'KINGS CLUB' };
  const other = { id: randomUUID(), name: 'Second' };
  const session = { user: { id: randomUUID(), role: 'authenticated' } };
  const filters = [];
  // The lobby's own count: cash and tournament players, far more than sit at the cash tables.
  let playing = id => ({ data: id === other.id ? 161 : 0 });
  const db = {
    rpc: async (name, args) => {
      if (name === 'get_club_players_playing') return playing(args.p_club_key);
      return { data: name === 'hub_my_games' ? { club: other, clubs: [other, kings], freeBuy: { id: 'wrong' } } : null };
    },
    from(table) {
      let scope = '';
      const query = {
        select() { return this; }, not() { return this; }, eq() { return this; }, is() { return this; }, in() { return this; },
        order() { return this; }, limit() { return this; }, gt() { return this; },
        or(value) { filters.push(value); if (value.startsWith('club_id.')) scope = value; return this; },
        then(done) {
          const second = scope.includes(other.id);
          done({ data: table === 'union_clubs' ? [{ union_id: 'shared' }]
            : table === 'cash_games' ? second ? [{ tables: [{}, {}] }, { tables: [{ lifecycle: 'closed' }] }] : []
            : [{ id: second ? 'paid' : 'free', start_time: at(2026, 11, 22, 9, 10) }] });
        },
      };
      return query;
    },
  };
  const { body } = await call('pages/api/hub/my-games.js', { session, db, req: { query: { left: other.id, right: 'foreign' } } });
  assert.equal(body.club.id, kings.id);
  assert.equal(body.clubs[0].id, kings.id);
  assert.equal(gamesStrip(body, now).main.detail, '0 Cash Games · 0 Players');
  assert.equal(body.live.foreign, undefined);
  assert.ok(filters.includes('club_id.eq.' + other.id + ',union_id.eq.shared'));
  assert.ok(filters.every(f => !f.includes('foreign')));
  const left = { kind: 'club', id: 'club:' + other.id, label: other.name, href: '/second' };
  const { main, side } = gamesStrip(body, now, { left });
  assert.equal(main.detail, '1 Cash Game · 161 Players');
  assert.equal(side.title, 'Next Event');
  assert.equal(side.href, '/hub/club-arena/tournaments/paid');
  assert.ok(!JSON.stringify(body).includes('user_id'));
  delete body.live[other.id].nextEvent;
  assert.equal(gamesStrip(body, now, { left }).side, undefined);
  // An unreadable count is never replaced by a different one.
  playing = () => ({ error: {} });
  const unread = await call('pages/api/hub/my-games.js', { session, db, req: { query: { left: other.id } } });
  assert.equal(gamesStrip(unread.body, now, { left }).main.detail, 'Open Your Club Lobby');
});

test('the Hub player count is the club lobby count, never a second way of counting', () => {
  const route = readFileSync(new URL('../pages/api/hub/my-games.js', import.meta.url), 'utf8');
  assert.match(route, /db\.rpc\('get_club_players_playing', \{ p_club_key: id \}\)/);
  assert.doesNotMatch(route, /table_seats/);
});

test('a switch turns one known feature off, and an unreadable list leaves the Hub whole', async () => {
  assert.deepEqual(switchedOff([{ feature: 'search', enabled: false }, { feature: 'views', enabled: true }, { feature: 'nope', enabled: false }]), ['search']);
  for (const ask of [async () => { throw new Error('offline'); }, async () => ({ ok: false }), async () => ({ ok: true, json: async () => ({ off: 'search' }) })]) {
    forgetSwitches();
    assert.deepEqual(await readSwitchedOff(ask), []);
  }
  forgetSwitches();
  assert.deepEqual(await readSwitchedOff(async () => ({ ok: true, json: async () => ({ off: ['tour', 'x'] }) })), ['tour']);
  forgetSwitches();
});

test('switches that cannot be read answer calmly: nothing is off, nothing is kept, and the live check is told', async () => {
  const from = result => ({ from: () => ({ select: async () => result }) });
  const down = await call('pages/api/hub/switches.js', { db: from({ error: { message: 'offline' } }) });
  assert.equal(down.statusCode, 200);
  assert.deepEqual({ ...down.body, off: [...down.body.off] }, { off: [], unread: true });
  assert.equal(down.headers['cache-control'] ?? down.headers['Cache-Control'], 'no-store');
  const up = await call('pages/api/hub/switches.js', { db: from({ data: [{ feature: 'tour', enabled: false }] }) });
  assert.deepEqual([up.statusCode, [...up.body.off], up.body.unread], [200, ['tour'], undefined]);
  assert.match(readFileSync(new URL('../e2e/hub-live.spec.ts', import.meta.url), 'utf8'), /unread, 'the off switches can be read'/);
});

test('only an administrator with a second factor can flip a switch', async () => {
  const saved = [];
  const db = { from: () => ({ upsert: async row => { saved.push(row.feature); return {}; }, select: async () => ({ data: [{ feature: 'search', enabled: false }] }) }) };
  const flip = (proof, body) => call('pages/api/admin/hub-switches.js', { db, proof, req: { method: 'POST', body } });
  const mfa = { kind: 'mfa', userId: randomUUID() };
  assert.equal((await flip({ kind: 'none' }, { feature: 'search', enabled: false })).statusCode, 403);
  assert.equal((await flip(mfa, { feature: 'nope', enabled: false })).statusCode, 400);
  assert.equal((await flip(mfa, { feature: 'search', enabled: 'no' })).statusCode, 400);
  assert.deepEqual(saved, []);
  const { statusCode, body } = await flip(mfa, { feature: 'search', enabled: false });
  assert.equal(statusCode, 200);
  assert.deepEqual(saved, ['search']);
  assert.equal(body.switches.length, HUB_SWITCHES.length);
  assert.equal(body.switches.find(item => item.id === 'search').enabled, false);
});

test('the house table is black everywhere the Hub falls back to one', async () => {
  const { readFileSync, existsSync } = await import('node:fs');
  const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  assert.match(read('src/lib/clubArenaTheme.js'), /ARENA_DEFAULT_SKIN_ID = 'classic_black'/);
  assert.ok(existsSync(new URL('../public/hub/table-theme/tables/skin_classic_black-opt-v1.webp', import.meta.url)));
  for (const path of ['src/lib/clubArenaTheme.js', 'src/lib/academy/graduationHandoff.mjs', 'pages/hub/personal-assistant/sandbox.js',
    'src/components/sandbox/SandboxPokerTable.jsx', 'src/components/sandbox/TableCustomizers.jsx',
    'src/components/training/academy/labs/FeltLabThemePicker.jsx', 'src/components/training/games/UniversalDynamicTable.jsx']) {
    assert.doesNotMatch(read(path), /(\|\||return|useState\(|tableSkinId =|'default-dark':) ?'(classic_green|classic-green)'/, path);
  }
});

test('a signed-out visitor has no games and no crash', () => {
  // undefined === undefined once let a guest through and blanked the whole Hub.
  return import('node:fs').then(({ readFileSync }) => {
    assert.match(readFileSync(new URL('../src/hooks/useHubGames.js', import.meta.url), 'utf8'), /return state && state\.userId === userId/);
  });
});

test('the live check reads, never writes, and its alert says what failed', async () => {
  const { readFileSync } = await import('node:fs');
  const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  const flow = read('.github/workflows/hub-live-check.yml');
  assert.match(read('.github/workflows/build-safety-gate.yml'), / hub-live-check /);
  assert.match(read('CLAUDE.md'), /`hub-live-check\.yml` — every four hours/);
  assert.doesNotMatch(flow, /TEST_USER|PASSWORD|contents: write/, 'it signs in with a minted session, never a password');
  const browserStep = flow.slice(flow.indexOf('- name: Check the published World Hub'));
  assert.match(flow, /vip-menu-qa-identity\.mjs mint-session "\$RUNNER_TEMP\/hub-live-session\.json"/);
  assert.doesNotMatch(browserStep, /SERVICE_ROLE/, 'the browser step never holds the service credential');
  assert.match(browserStep, /rm -f "\$RUNNER_TEMP\/hub-live-session\.json"/);
  const config = read('playwright.hub-live.config.ts');
  assert.doesNotMatch(config, /00-auth|user\.json/);
  const { VIP_MENU_QA_DEVICE_ID } = await import('../scripts/ci/vip-menu-qa-identity.mjs');
  assert.ok(config.includes(`value: '${VIP_MENU_QA_DEVICE_ID}'`), 'the player keeps its one device');
  assert.match(config, /trace: 'off', video: 'off'/, 'a trace would carry the session');
  assert.match(read('e2e/hub-live.spec.ts'), /method\(\) !== 'GET' && WRITES\.test/);
  const { reasons } = await import('../scripts/ci/hub-live-reason.mjs');
  assert.match(reasons({}), /not a pass/);
  assert.equal(reasons({ suites: [{ suites: [{ specs: [{ title: 'search opens', tests: [{ projectName: 'hub-live-phone', results: [{ status: 'timedOut', error: { message: 'no button\nstack' } }] }] }] }] }] }),
    '- search opens (hub-live-phone): no button');
});

test('a slow phone starts in the grid, and a view the player picked always wins', async () => {
  const { readHubView } = await import('../src/world/hubViewPreference.mjs');
  const saved = value => ({ getItem: () => value });
  for (const nav of [{ deviceMemory: 2 }, { deviceMemory: 0.5 }, { connection: { saveData: true } }, { connection: { effectiveType: 'slow-2g' } }]) {
    assert.equal(readHubView(saved(null), nav), 'grid');
    assert.equal(readHubView(saved('carousel'), nav), 'carousel');
  }
  for (const nav of [undefined, {}, { deviceMemory: 4 }, { connection: { effectiveType: '4g' } }]) assert.equal(readHubView(saved(null), nav), 'carousel');
  assert.equal(readHubView({ getItem() { throw new Error('blocked'); } }, {}), 'carousel');
});

test('small pictures of the cards are small files, and every card version is allowed', async () => {
  const { readFileSync } = await import('node:fs');
  const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  const { cardImage } = await import('../src/lib/hub/cardImage.mjs');
  const made = cardImage('/cards/trivia.webp?v=x1', '42px', [48, 96]);
  assert.equal(made.srcSet, '/_next/image?url=%2Fcards%2Ftrivia.webp%3Fv%3Dx1&w=48&q=75 48w, /_next/image?url=%2Fcards%2Ftrivia.webp%3Fv%3Dx1&w=96&q=75 96w');
  for (const other of ['https://x.y/a.webp', '/cards/../secret.webp', undefined]) assert.deepEqual(cardImage(other, '1px', [48]), { src: other });
  const config = read('next.config.js');
  for (const [, search] of (read('src/orbs/manifest/registry.ts') + read('src/orbs/manifest/hubCardSections.js')).matchAll(/\/cards\/[a-z0-9-]+\.webp(\?v=[a-z0-9-]+)/g)) {
    assert.ok(config.includes("search: '" + search + "'"), search + ' must be listed in next.config.js images.localPatterns');
  }
  const sizes = [...config.match(/imageSizes: \[(.*?)\]/)[1].split(', '), ...config.match(/deviceSizes: \[(.*?)\]/)[1].split(', ')].map(Number);
  for (const file of ['src/world/HubCardGrid.jsx', 'src/world/RecentWorldCards.jsx', 'src/world/HubWhatsThis.jsx', 'src/world/components/GlobalSearch.tsx']) {
    for (const [, list] of read(file).matchAll(/cardImage\([^[]*?(\[[\d, ]+\])/g)) for (const width of JSON.parse(list)) assert.ok(sizes.includes(width), file + ' ' + width);
  }
});

test('a pin change drops stale activity and same-millisecond refreshes keep the latest result', async () => {
  const { readFileSync } = await import('node:fs');
  const code = readFileSync(new URL('../src/hooks/useHubGames.js',import.meta.url),'utf8')
    .replace(/^import .*$/gm,'').replace('export function','function');
  let state, cleanup, again, deps;
  const requests = [];
  const hook = Function('useState','useEffect','document','window','getAuthUserId','getAccessToken','fetch','GAMES_STALE','Date','sharedArea',code+'; return useHubGames')(
    () => [state, next => { state = next; }],
    (run,keys) => { if (JSON.stringify(keys) !== deps) { cleanup?.(); deps = JSON.stringify(keys); cleanup = run(); } },
    {hidden:false,addEventListener(){},removeEventListener(){}},
    {setInterval(){},clearInterval(){},addEventListener(_,fn){again=fn;},removeEventListener(){}},
    ()=>'a', ()=>'token', (url,{headers})=>new Promise(resolve=>requests.push({url, near:headers['X-Hub-Near'], finish:body=>resolve({ok:true,json:async()=>body})})),
    'stale',{now:()=>100000},user=>user === 'a' ? '27.91,-82.79' : null);
  const pin = left => hook('a',{left:'club:'+left});
  pin('one');
  requests[0].finish('one');
  await new Promise(setImmediate);
  assert.equal(pin('one'),'one');
  assert.equal(pin('two'),null);
  assert.equal(requests[1].url,'/api/hub/my-games?left=two');
  again();
  requests[2].finish('fresh');
  await new Promise(setImmediate);
  requests[1].finish('stale');
  await new Promise(setImmediate);
  assert.equal(pin('two'),'fresh');
  assert.equal(hook('b',{}),null);
  assert.deepEqual(requests.map(one => one.near), ['27.91,-82.79', '27.91,-82.79', '27.91,-82.79', undefined], 'a shared area travels in a header, never the address');
  cleanup();
});
