// LAW (2026-12-18): the Home Games signed-in live check plays only as its two
// isolated, marked fixtures, its live step never holds the service
// credential, and a failed step still cancels the game it scheduled.
//
// Why: every Home Games proof ran on scratch PostgreSQL or mocks, so nothing
// noticed that no account created since 2026-04-27 could join a Home Game
// (ONBOARDING_REQUIRED, Club Arena #13644). The live check found it on its
// first run. These rules keep it safe to run after every deployment.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import {
  HOME_GAMES_QA_FIXTURES, assertHomeGamesQaUser, assertHomeGamesQaProfile, HOME_GAMES_QA_FORBIDDEN_ACCOUNT_IDS, runHostLoopCanary, findPublicTestClubs,
} from '../scripts/ci/home-games-qa-identity.mjs';
import { anHourFromNowInChicago, runHomeGamesLiveCheck, seatsOf, tomorrowInChicago, QA_SEAT } from '../scripts/qualification/homeGamesLive.mjs';

const marked = (role, over = {}) => ({
  id: role === 'host' ? 'aaaaaaaa-0000-4000-8000-000000000001' : 'aaaaaaaa-0000-4000-8000-000000000002',
  email: HOME_GAMES_QA_FIXTURES[role].email,
  app_metadata: { home_games_qualification_fixture: true, purpose: 'home-games-qualification', fixture_role: role },
  user_metadata: { username: HOME_GAMES_QA_FIXTURES[role].alias },
  ...over,
});

test('only the marked probe fixtures pass, each in its own role', () => {
  for (const role of ['host', 'player']) {
    assert.ok(HOME_GAMES_QA_FIXTURES[role].email.endsWith('@probe.smarter.poker'));
    assert.equal(assertHomeGamesQaUser(marked(role), role), marked(role).id);
  }
  assert.throws(() => assertHomeGamesQaUser(marked('host'), 'player'));
  assert.throws(() => assertHomeGamesQaUser(marked('host', { app_metadata: {} }), 'host'), /unmarked/);
  assert.throws(() => assertHomeGamesQaUser(marked('host', { email: 'daniel@smarter.poker' }), 'host'));
  assert.throws(() => assertHomeGamesQaUser(marked('host', { id: HOME_GAMES_QA_FORBIDDEN_ACCOUNT_IDS[0] }), 'host'));
  assert.throws(() => assertHomeGamesQaUser(marked('host', { app_metadata: { ...marked('host').app_metadata, role: 'admin' } }), 'host'));
  assert.throws(() => assertHomeGamesQaUser(marked('host', { user_metadata: { username: 'KingFish' } }), 'host'));
  assert.throws(() => assertHomeGamesQaProfile({ id: 'x', is_horse: true }, 'x'), /horse/);
});

test('the workflow keeps the service credential out of the live step and sets up only by hand', () => {
  const wf = readFileSync(new URL('../.github/workflows/home-games-live-check.yml', import.meta.url), 'utf8');
  const steps = wf.split(/\n      - /);
  const live = steps.find((s) => s.includes('Play the game night on production'));
  assert.ok(live && !live.includes('SUPABASE_SERVICE_ROLE_KEY'), 'the live step must not hold the service credential');
  const setup = steps.find((s) => s.includes('home-games-qa-identity.mjs setup'));
  assert.match(setup, /if: github\.event_name == 'workflow_dispatch' && inputs\.identity_setup/);
  assert.match(wf, /deployment_status:/);
  // A daily backup on the cron allowlist, and the 30-hour staleness alert.
  assert.match(wf, /schedule:\n\s+- cron: '23 19 \* \* \*'/);
  assert.match(wf, /staleness:[\s\S]*if: github\.event_name == 'schedule'[\s\S]*-ge 30/);
  assert.match(readFileSync(new URL('../.github/workflows/build-safety-gate.yml', import.meta.url), 'utf8'), / home-games-live-check"/);
  assert.match(readFileSync(new URL('../CLAUDE.md', import.meta.url), 'utf8'), /`home-games-live-check\.yml` — daily 19:23 UTC/);
  assert.match(wf, /contains\(github\.event\.deployment_status\.environment, 'Production'\)/);
  assert.match(wf, /Forget the sessions[\s\S]*if: always\(\)[\s\S]*rm -f/);
  const script = readFileSync(new URL('../scripts/qualification/homeGamesLive.mjs', import.meta.url), 'utf8');
  assert.match(script, /the live step must not hold the service credential/);
});

test('helpers read the board and pick a future date', () => {
  const board = { events: [{ id: 'g', tables: [{ id: 't', seats: [{ seat: 5, mine: 'r-1' }, { seat: 2, mine: null }] }] }] };
  assert.deepEqual(seatsOf(board, 'g'), { taken: [5, 2], mine: [5], reservations: ['r-1'] });
  assert.equal(seatsOf(board, 'other'), null);
  assert.equal(tomorrowInChicago(new Date('2026-03-08T05:30:00Z')), '2026-03-08');
  assert.equal(tomorrowInChicago(new Date('2026-11-01T05:30:00Z')), '2026-11-02');
  const seats=board.events[0].tables[0].seats;
  seats.push({seat:5});
  assert.throws(()=>seatsOf(board,'g'),/duplicate table seat/);
  seats.pop();
  seats.push({seat:4,mine:'r-1'});
  assert.throws(()=>seatsOf(board,'g'),/duplicate reservation/);
  assert.equal(tomorrowInChicago(new Date('2026-12-18T05:30:00Z')), '2026-12-18');
  assert.equal(tomorrowInChicago(new Date('2026-12-18T07:30:00Z')), '2026-12-19');
});

function harness({ rosterLeak=false, game = {}, claimStatus = 201, alert = true, swept = true, room = {}, staffReportLeak=false, staffLeak = false, arrival = {}, sticky = '' } = {}) {
  const nights = { saved: false, going: false, alert: null, settings: { remind: true, ask_after: true } };
  let night = null; // the second game: null, then { said, here }
  const calls = [];
  let search = null;
  let deadline;
  let mine = false;
  global.fetch = async (url, init) => {
    const route = url.replace('https://smarter.poker', '');
    calls.push(`${init.method} ${route}`);
    const reply = (status, json) => ({ status, text: async () => JSON.stringify(json) });
    if (route === '/api/admin/pnm-search-gaps?home=1') return staffReportLeak?reply(200,{home:{}}):reply(403,{});
    if (route === '/api/commander/home-games/events') {
      if (JSON.parse(init.body).title === 'Release Check Arrival') { night = { said: false, here: null }; return reply(201, { event: { id: 'game-2' } }); }
      deadline = JSON.parse(init.body).rsvp_closes_at;
      return reply(201, { event: { id: 'game-1' } });
    }
    if (route === '/api/commander/home-games/events/game-1' && init.method === 'GET')
      return reply(200,{event:{id:'game-1', rsvp_closes_at:deadline, ...game}});
    if (route === '/api/commander/home-games/events/game-2/rsvp') { night.said = JSON.parse(init.body).response === 'yes'; return reply(200, { success: true }); }
    if (route === '/api/commander/home-games/events/game-2' && init.method === 'DELETE') { night = null; return reply(200, { success: true }); }
    if (route.startsWith('/api/home-games/tables?')) return reply(200, { success: true, data: [{ id: 'table-1' }] });
    if (route === '/api/home-games/seats/claim') { if (claimStatus === 201) mine = true; return reply(claimStatus, claimStatus === 201 ? { reservationId: 'r-1' } : { error: 'ONBOARDING_REQUIRED' }); }
    if (route === '/api/home-games/seats/r-1/release') { mine = false; return reply(200, { success: true }); }
    if (route === '/api/commander/home-games/events/game-1') return reply(200, { success: true });
    if (route === '/api/commander/home-games/groups/group-1') return reply(200, {group:{id:'group-1',is_private:true,...room},my_membership:{id:'m',status:'approved'}});
    if (route === '/api/home-games/membership-proof') {
      const body = JSON.parse(init.body);
      if (body.action === 'issue') return reply(200,{success:true,code:'A'.repeat(32),validMs:100000});
      return init.headers.Authorization.endsWith('host') && body.code === 'A'.repeat(32) ? reply(200,{success:true,membershipId:'m'}) : reply(403,{});
    }
    if (route === '/api/live/room-camera') return reply(200, { host: init.headers.Authorization.endsWith('host'), live: false });
    if (route.startsWith('/api/public/home-games/imported')) {
      const row = { id: 'bar-1', starts: '2027-01-11T19:00:00-05:00' };
      assert.ok(init.headers.Authorization.endsWith('player'));
      if (init.method === 'GET') return reply(200, route.endsWith('?saved=1') ? { listings: nights.saved ? [row] : [], going: nights.going ? [['bar-1', '2027-01-11']] : [], alert: nights.alert, settings: nights.settings } : { listings: [{ id: 'off', starts: row.starts, off: 'No Game Tonight' }, row] });
      const body = JSON.parse(init.body);
      if (body.action === sticky) return reply(200, {});
      if (body.action === 'visit') return reply(400, {});
      if (body.action === 'save' || body.action === 'unsave') nights.saved = body.action === 'save';
      if (body.action.endsWith('going')) nights.going = body.action === 'going';
      if (body.action.endsWith('alert')) nights.alert = body.action === 'alert' ? { city: body.city, new_games: body.new_games, weekly: body.weekly } : null;
      if (body.action === 'settings') nights.settings = { remind: body.remind, ask_after: body.ask_after };
      return reply(200, { going: nights.going, players: 1, on_date: '2027-01-11' });
    }
    return reply(404, {});
  };
  const createClient = (_url, _key, opts) => ({
    from: () => {
      const q = { select: () => q, contains: () => q, limit: async () => ({ data: mine && alert ? [{ id: 'n-1' }] : [], error: null }) };
      return q;
    },
    rpc: async (name, args) => {
      const who = opts.global.headers.Authorization;
      if (name==='hg_waitlist_offer') {
        assert.equal(args.p_game,'game-1');
        assert.equal(args.p_action,'read');
        return {data:{ok:true,can_manage:who.endsWith('host'),confirmed:rosterLeak?[{}]:[],waitlist:[],offers:[]}};
      }
      if (name==='hg_group_policy') {
        return {data:{group_id:args.p_group,is_staff:who.endsWith('host'),waitlist_priority_mode:'fifo',noshow_grace_minutes:20,rules_version:1},error:null};
      }
      if (name==='hg_potluck_manage') {
        return {data:{ok:true,items:[]},error:null};
      }
      if (name==='hg_guest_sponsor_manage') {
        return {data:{game_id:args.p_game,guests:[]},error:null};
      }
      if (name==='hg_waitlist_cascade_sweep') {
        return who.endsWith('host')
          ? {data:{scope:'game',game_id:args.p_game,expired_count:0,waitlist_priority_mode:'fifo'},error:null}
          : {data:null,error:{message:'FORBIDDEN'}};
      }
      if (name === 'hg_player_here') {
        assert.equal(args.p_game, 'game-2');
        assert.ok(who.endsWith('player'));
        if (arrival.refused) return { data: null, error: { message: arrival.refused } };
        if (!night.said) return { data: null, error: { message: 'SEAT_REQUIRED' } };
        const already = Boolean(night.here) && !arrival.twice;
        night.here = night.here || '2026-12-31T20:00:00Z';
        return { data: { ok: true, here: night.here, already }, error: null };
      }
      if (name === 'hg_undo_arrival') {
        assert.deepEqual(args, { p_game: 'game-2', p_member: 'm' });
        if (!who.endsWith('host') && !arrival.playerUndo) return { data: null, error: { message: 'HOST_ONLY' } };
        night.here = null;
        return { data: { ok: true }, error: null };
      }
      if (name === 'hg_host_invite') { assert.deepEqual(args, { p_dismiss: false }, 'the card is never put away'); return { data: { ok: true, invite: null }, error: null }; }
      if (name==='hg_night') return {data:{private:true,owner:who.endsWith('host'),staff:staffLeak||who.endsWith('host'),posts:[]}};
      if (name.startsWith('hg_') && name.includes('search')) {
        calls.push(name);
        assert.ok(who.endsWith('player'), 'only the player holds a search');
        if (name === 'hg_save_search') search = { id: 's-1', name: args.p_name, value: args.p_value, hasLocation: false, alerts: false, checked: false };
        if (name === 'hg_set_saved_search_alerts') search = { ...search, alerts: args.p_on, checked: swept };
        if (name === 'hg_remove_saved_search') search = null;
        return { data: { limit: 8, alertsPaused: false, searches: search ? [search] : [] }, error: null };
      }
      const seats = mine ? [{ seat: QA_SEAT, mine: who.endsWith('player') ? 'r-1' : null }] : [];
      return { data: { events: [{ id: 'game-1', tables: [{ id: 'table-1', seats }] }, ...(night ? [{ id: 'game-2', here: night.here, tables: [] }] : [])] }, error: null };
    },
  });
  const sessions = { host: { access_token: 'host' }, player: { access_token: 'player' }, groupId: 'group-1' };
  return { calls, createClient, sessions, nights };
}

test('a full night passes and cancels the game', async () => {
  const h = harness();
  const report = await runHomeGamesLiveCheck({ sessions: h.sessions, createClient: h.createClient, anonKey: 'anon', sleepMs: 1 });
  assert.equal(report.ok, true, JSON.stringify(report));
  assert.equal(report.cancelled, true);
  assert.ok(h.calls.includes('DELETE /api/commander/home-games/events/game-1'));
  assert.deepEqual(h.calls.filter((one) => !one.includes('/imported')).slice(-5), [
    'hg_remove_saved_search', 'GET /api/commander/home-games/groups/group-1',
    ...Array(3).fill('POST /api/home-games/membership-proof'),
  ]);
  assert.ok(!JSON.stringify(report).includes("A".repeat(32)));
  assert.ok(report.steps.some((s) => s.name === 'the player\'s Seat Reserved alert arrives' && s.ok));
  assert.ok(h.calls.includes('POST /api/live/room-camera'));
  assert.ok(report.steps.some((x) => x.name === 'a player checks in once, and only the host can take it back' && x.ok));
  assert.ok(report.steps.some((x) => x.name === 'the player reads their own Ready To Host card' && x.ok));
  assert.ok(h.calls.includes('DELETE /api/commander/home-games/events/game-2'));
});

test('the check-in game starts an hour from now on the Chicago clock, across midnight', () => {
  assert.deepEqual(anHourFromNowInChicago(new Date('2026-12-31T20:05:40Z')), { scheduled_date: '2026-12-31', start_time: '15:05' });
  assert.deepEqual(anHourFromNowInChicago(new Date('2027-01-01T05:30:00Z')), { scheduled_date: '2027-01-01', start_time: '00:30' });
  assert.deepEqual(anHourFromNowInChicago(new Date('2026-07-01T04:10:00Z')), { scheduled_date: '2026-07-01', start_time: '00:10' });
});

test('a check-in that is refused, counted twice or undone by a player fails, and the game is still cancelled', async () => {
  for (const [arrival, said] of [[{ refused: 'ARRIVAL_CLOSED' }, /a player with no reply checked in/], [{ twice: true }, /recorded again/], [{ playerUndo: true }, /a player took an arrival back/]]) {
    const h = harness({ arrival });
    const report = await runHomeGamesLiveCheck({ sessions: h.sessions, createClient: h.createClient, anonKey: 'anon', sleepMs: 1 });
    assert.equal(report.ok, false);
    assert.match(report.failure, said);
    assert.ok(h.calls.includes('DELETE /api/commander/home-games/events/game-2'), 'the game never stays on the board');
    assert.ok(!h.calls.some((c) => c.startsWith('hg_save')), 'nothing runs after a failure');
  }
});

// The review request, demand alert and host invite are sent by the database on
// a schedule. They are played by the marked pair only, inside one transaction
// that undoes itself, in a step of their own.
test('the host loop check runs for the marked pair, says which notice broke, and holds the service credential alone', async () => {
  const admin = ({ answer, users = [marked('host'), marked('player')], group = { id: 'group-1' } }) => {
    const calls = [];
    const q = { select: () => q, eq: () => q, then: (done) => Promise.resolve({ data: group ? [group] : [], error: null }).then(done) };
    return { calls, auth: { admin: { listUsers: async () => ({ data: { users } }) } }, from: () => q, rpc: async (name, args) => { calls.push([name, args]); return answer; } };
  };
  const good = admin({ answer: { data: { ok: true }, error: null } });
  assert.deepEqual(await runHostLoopCanary(good), { ok: true });
  assert.deepEqual(good.calls, [['hg_host_loop_canary', { p_host: marked('host').id, p_player: marked('player').id, p_group: 'group-1' }]]);
  assert.deepEqual(await runHostLoopCanary(admin({ answer: { data: { ok: false, step: 'demand', error: 'x' }, error: null } })), { ok: false, failure: 'the local demand alert: x' });
  assert.equal((await runHostLoopCanary(admin({ answer: { data: null, error: null } }))).ok, false, 'no answer is not a pass');
  await assert.rejects(runHostLoopCanary(admin({ answer: { data: null, error: { message: 'missing' } } })), /refused: missing/);
  await assert.rejects(runHostLoopCanary(admin({ users: [marked('host')] })), /fixture-missing/);
  await assert.rejects(runHostLoopCanary(admin({ users: [marked('host', { app_metadata: {} }), marked('player')] })), /unmarked account/);
  await assert.rejects(runHostLoopCanary(admin({ group: null })), /fixture-missing/);
  const steps = readFileSync(new URL('../.github/workflows/home-games-live-check.yml', import.meta.url), 'utf8').split(/\n      - /);
  const night = steps.findIndex((x) => x.includes('Play the game night on production'));
  const canary = steps.findIndex((x) => x.includes('home-games-qa-identity.mjs host-loop-canary'));
  assert.ok(night > 0 && canary > night, 'it runs after the game night, so its failure is the one reported');
  assert.match(steps[canary], /HOME_GAMES_LIVE_REPORT/);
  assert.doesNotMatch(steps[canary], /continue-on-error|if:/);
});

test('a refused claim fails the check and still cancels the game', async () => {
  const h = harness({ claimStatus: 403 });
  const report = await runHomeGamesLiveCheck({ sessions: h.sessions, createClient: h.createClient, anonKey: 'anon', sleepMs: 1 });
  assert.equal(report.ok, false);
  assert.match(report.failure, /claim returned 403/);
  assert.equal(report.cancelled, true, 'the scheduled game is cancelled even after a failure');
  assert.equal(report.steps.find((s) => !s.ok).name, `player claims Seat ${QA_SEAT}`);
});

test('a Seat Reserved alert that never arrives fails the check and still cancels', async () => {
  const h = harness({ alert: false });
  const report = await runHomeGamesLiveCheck({ sessions: h.sessions, createClient: h.createClient, anonKey: 'anon', sleepMs: 1 });
  assert.equal(report.ok, false);
  assert.match(report.failure, /no Seat Reserved alert/);
  assert.equal(report.cancelled, true);
});

// REGRESSION (2026-12-18): the first full run on production claimed Seat 5 and
// then failed itself, because it read `mine === true` while hg_board returns the
// reservation id. The fake had been written with a boolean.
test('the fake board has the shape the installed hg_board returns', () => {
  const dir = new URL('../supabase/migrations/', import.meta.url);
  const bodies = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(new URL(f, dir), 'utf8')).filter((sql) => /FUNCTION public\.hg_board\(/.test(sql));
  assert.ok(bodies.length > 0, 'hg_board was found');
  assert.match(bodies.at(-1), /'mine',\s*CASE WHEN r\.user_id=viewer[^\n]*THEN r\.id END/);
});

test('a sweep that never checks the search fails, and the search is still removed', async () => {
  const h = harness({ swept: false });
  const report = await runHomeGamesLiveCheck({ sessions: h.sessions, createClient: h.createClient, anonKey: 'anon', sleepMs: 0.01 });
  assert.equal(report.ok, false);
  assert.match(report.failure, /did not finish a check/);
  assert.equal(h.calls.at(-1), 'hg_remove_saved_search');
});

test('the deployed Home Games test must be on protected main and runs without privileged credentials',()=>{
  const wf=readFileSync(new URL('../.github/workflows/home-games-live-check.yml',import.meta.url),'utf8');
  const steps=wf.split(/\n      - /);
  const select=steps.find(s=>s.includes('Select the signed-in test'));
  const live=steps.find(s=>s.includes('Play the game night on production'));
  assert.ok(select && live && steps.indexOf(select)<steps.findIndex(s=>s.includes('Mint sessions')));
  assert.ok(!select.includes('SUPABASE_SERVICE_ROLE_KEY'));
  let position=-1;
  for(const part of ['https://smarter.poker/api/health','.commitSha','^[0-9a-f]{40}$','compare/$sha...main',
    '.merge_base_commit.sha','[[ "$ancestor" == "$sha" ]]','homeGamesLive.mjs?ref=$sha','node --check .served/qualification/homeGamesLive.mjs']) {
    const index=select.indexOf(part);
    assert.ok(index>position,part);
    position=index;
  }
  assert.ok(live.includes('node .served/qualification/homeGamesLive.mjs'));
  assert.doesNotMatch(live,/GH_TOKEN|SUPABASE_SERVICE_ROLE_KEY|github\.token/);
});

test('a private fixture that turned public, exposed its address or gave staff access to a player cannot schedule',async()=>{
  for (const changes of [{room:{is_private:false}},{room:{address:'Private Example'}},{room:{invite_code:'private-code'}},{staffLeak:true}]) {
    const h=harness(changes);
    const report=await runHomeGamesLiveCheck({sessions:h.sessions,createClient:h.createClient,anonKey:'anon',sleepMs:1});
    assert.equal(report.ok,false);
    assert.equal(report.gameId,null);
    assert.equal(h.calls.some(c=>c.startsWith('POST')),false);
    assert.doesNotMatch(JSON.stringify(report),/Private Example|private-code/);
  }
});

test('staff report exposure stops qualification before scheduling', async()=>{
  const h=harness({staffReportLeak:true});
  const report=await runHomeGamesLiveCheck({sessions:h.sessions, createClient:h.createClient,anonKey:'anon',sleepMs:1});
  assert.equal(report.ok,false);
  assert.ok(h.calls.includes('GET /api/admin/pnm-search-gaps?home=1'));
  assert.ok(!h.calls.some(c=>c.startsWith('POST ')));
});

test('a separate pair requires explicit setup on main and never accepts identity inputs', async () => {
  const { isWalkthrough } = await import('../scripts/ci/home-games-qa-identity.mjs');
  const env = { HOME_GAMES_QA_JOURNEY: '1', GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REF: 'refs/heads/main' };
  assert.equal(isWalkthrough({}), false);
  assert.equal(isWalkthrough(env), true);
  for (const change of [{ GITHUB_ACTIONS: 'false' }, { GITHUB_EVENT_NAME: 'schedule' }, { GITHUB_EVENT_NAME: 'deployment_status' },
    { GITHUB_REF: 'refs/heads/another' }, { HOME_GAMES_QA_JOURNEY: 'another-user' }]) {
    assert.throws(() => isWalkthrough({ ...env, ...change }));
  }
  const wf = readFileSync(new URL('../.github/workflows/home-games-live-check.yml', import.meta.url), 'utf8');
  assert.match(wf, /fresh_walkthrough:\s+description:[^\n]+\s+type: boolean\s+default: false/);
  assert.match(wf, /inputs\.fresh_walkthrough &&\s+\(!inputs\.identity_setup \|\| github\.ref != 'refs\/heads\/main'\)/);
});

test('walkthrough creates only passwordless isolated accounts, proves private enrollment, and resumes safely', async (t) => {
  const env = { HOME_GAMES_QA_JOURNEY: '1', GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REF: 'refs/heads/main' };
  const saved = { ...process.env };
  let qa;
  try {
    Object.assign(process.env, env);
    // Instantiate the module separately from the scheduled fixtures above.
    const fixtureModule = new URL('../scripts/ci/home-games-qa-identity.mjs', import.meta.url);
    fixtureModule.searchParams.set('scenario', 'walkthrough');
    qa = await import(fixtureModule.href);
  } finally {
    for (const key of Object.keys(env)) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
  const users = [];
  const rows = { commander_home_groups: [], profiles: [], social_pages: [], commander_home_members: [] };
  const admin = {
    auth: { admin: {
      listUsers: async () => ({ data: { users } }),
      createUser: async (input) => {
        assert.ok(!('password' in input));
        const role = input.app_metadata.fixture_role;
        assert.equal(input.email, `home-games-journey-${role}@probe.smarter.poker`);
        const user = { ...input, id: marked(role).id };
        users.push(user);
        rows.profiles.push({ id: user.id, username: input.user_metadata.username, role: 'player', is_horse: false });
        return { data: { user } };
      },
      getUserById: async (id) => ({ data: { user: users.find(user => user.id === id) } }),
      generateLink: async ({ email }) => ({ data: { properties: { hashed_token: email } } }),
    } },
    from(table) {
      let data = rows[table];
      return {
        select() { return this; },
        eq(key, value) { data = data.filter(row => row[key] === value); return this; },
        then(resolve) { resolve({ data }); },
        maybeSingle: async () => ({ data: data[0] }),
        upsert: async ({ email_enabled }) => {
          assert.equal(table, 'notification_preferences');
          assert.equal(email_enabled, false);
          return {};
        },
      };
    },
  };
  const anon = { auth: { verifyOtp: async ({ token_hash }) => {
    const user = users.find(u => u.email === token_hash);
    return { data: { session: { user, access_token: user.app_metadata.fixture_role } } };
  } } };
  let accepted = true;
  const createClient = (_, __, options) => ({
    rpc: async (name, { p_kind, p_version }) => {
      assert.equal(name, 'hg_accept_terms');
      assert.equal(options.global.headers.Authorization, p_kind === 'host' ? 'Bearer host' : 'Bearer player');
      return { data: { accepted, kind: p_kind, version: p_version, acceptedAt: '2026-12-26T12:00:00Z' } };
    },
  });
  const setup = () => qa.setupHomeGamesQa({ admin, anon, createClient });
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const { method, headers, body, redirect } = options;
    const route = new URL(url);
    assert.equal(route.origin, qa.SITE_ORIGIN);
    assert.equal(redirect, 'error');
    requests.push([method, headers.Authorization]);
    if (route.pathname === '/api/commander/home-games/groups') {
      const group = { ...JSON.parse(body), owner_id: users[0].id, id: 'group', club_code: 'QA-CODE', is_active: true };
      rows.commander_home_groups.push(group);
      rows.social_pages.push({ linked_entity_type: 'home_group', linked_entity_id: group.id, owner_id: group.owner_id, is_public: false });
      return Response.json({ group }, { status: 201 });
    }
    if (route.pathname === '/api/commander/home-games/join/QA-CODE') {
      rows.commander_home_members.push({ user_id: users[1].id, group_id: 'group', id: 'member', role: 'member', status: 'pending' });
      return Response.json({ group: { id: 'group' }, status: 'pending' });
    }
    assert.equal(route.pathname, '/api/commander/home-games/groups/group/members');
    assert.deepEqual(JSON.parse(body), { member_id: 'member', action: 'approve' });
    rows.commander_home_members[0].status = 'approved';
    return Response.json({ member: rows.commander_home_members[0] });
  });
  const receipt = await setup();
  assert.deepEqual(receipt.created, { host: true, player: true, group: true, membership: true });
  assert.equal(receipt.initialMembership, 'pending');
  assert.doesNotMatch(JSON.stringify(receipt), /QA-CODE|@|token|session/i);
  for (const role of ['host', 'player']) assert.throws(() => qa.assertHomeGamesQaUser(marked(role), role));
  assert.deepEqual((await setup()).created, { host: false, player: false, group: false, membership: false });
  assert.equal(users.length, 2);
  assert.deepEqual(requests, [['POST', 'Bearer host'], ['POST', 'Bearer player'], ['PUT', 'Bearer host']]);
  rows.commander_home_members[0].status = 'banned';
  await assert.rejects(setup(), /only pending/);
  rows.social_pages[0].is_public = true;
  await assert.rejects(setup(), /must be private/);
  accepted = false;
  await assert.rejects(setup(), /Terms Not Recorded/);
  users[0].app_metadata.purpose = 'home-games-qualification';
  await assert.rejects(setup());
  assert.equal(requests.length, 3);
});

test('the private host can accept only the exact incoming player request and leaves accepted threads alone',async()=>{
  const {pendingWalkthroughRequest}=await import('../scripts/ci/home-games-qa-identity.mjs');
  const thread={id:'thread',is_group:false,is_request:true,request_sender_id:'player'};
  assert.equal(pendingWalkthroughRequest(thread,'thread','player'),true);
  assert.equal(pendingWalkthroughRequest({...thread,is_request:false},'thread','player'),false);
  for(const invalid of [null,{}, {...thread,is_group:true},{...thread,id:'other'},
    {...thread,is_request:null},{...thread,request_sender_id:'other'}]){
    assert.throws(()=>pendingWalkthroughRequest(invalid,'thread','player'));
  }
});

test('a lost deadline or exposed location fails the night and still cancels the fixture', async () => {
  for (const game of [{rsvp_closes_at:null},{address:'private'},{commander_home_groups:{latitude:41.81}}]) {
    const h = harness({game});
    const report = await runHomeGamesLiveCheck({sessions:h.sessions, createClient:h.createClient, anonKey:'anon', sleepMs:1});
    assert.equal(report.ok,false);
    assert.match(report.failure,/deadline changed|location reached/);
    assert.equal(report.cancelled,true);
    assert.ok(!h.calls.includes('POST /api/home-games/seats/claim'));
  }
});

test('staff roster exposure stops the walkthrough before a seat claim',async()=>{
  const h=harness({rosterLeak:true});
  const report=await runHomeGamesLiveCheck({sessions:h.sessions,createClient:h.createClient,anonKey:'anon',sleepMs:1});
  assert.equal(report.ok,false);
  assert.match(report.failure,/other players/);
  assert.equal(report.cancelled,true);
  assert.ok(!h.calls.includes('POST /api/home-games/seats/claim'));
});

// 2026-12-31: The Midway Club was hidden as a room, and its home game stayed public.
test('a test club left public fails the live check by name', async () => {
  const db = (answers) => { const asked = []; return { asked, from: (table) => { const q = new Proxy({}, { get: (_, key) => (key === 'then' ? (done) => done(answers[table]) : (...args) => { asked.push([table, key, ...args]); return q; }) }); return q; } }; };
  const shown = db({ poker_venues: { data: [{ home_group_id: 'g' }] }, commander_home_groups: { data: [{ name: 'The Midway Club' }] } });
  assert.deepEqual(await findPublicTestClubs(shown), ['The Midway Club']);
  assert.ok(shown.asked.some(([t, k, c, v]) => t === 'commander_home_groups' && k === 'eq' && c === 'is_private' && v === false));
  assert.deepEqual(await findPublicTestClubs(db({ poker_venues: { data: [] } })), []);
  await assert.rejects(findPublicTestClubs(db({ poker_venues: { data: null, error: { message: 'down' } } })), /could not be read: down/);
  assert.match(readFileSync(new URL('../scripts/ci/home-games-qa-identity.mjs', import.meta.url), 'utf8'), /a test club is public: [\s\S]{0,80}runHostLoopCanary\(admin\)/);
});

test('the public bar night leaves nothing behind, never says I Went, and fails on an answer that was not kept', async () => {
  const clean = { saved: false, going: false, alert: null, settings: { remind: true, ask_after: true } };
  const play = async (options) => { const h = harness(options); return [await runHomeGamesLiveCheck({ sessions: h.sessions, createClient: h.createClient, anonKey: 'anon', sleepMs: 1 }), h]; };
  const [good, h] = await play();
  assert.equal(good.ok, true, JSON.stringify(good));
  assert.deepEqual(h.nights, clean);
  for (const sticky of ['alert', 'settings', 'save']) {
    const [bad, left] = await play({ sticky });
    assert.match(bad.failure, /was not kept|were not kept/);
    assert.deepEqual(left.nights, clean, 'and it still takes back the rest');
  }
  for (const sticky of ['notgoing', 'unalert', 'unsave']) assert.match((await play({ sticky }))[0].failure, /still there/);
  const script = readFileSync(new URL('../scripts/qualification/homeGamesLive.mjs', import.meta.url), 'utf8');
  assert.equal(script.match(/action: 'visit'/g).length, 1, 'the one visit it sends is one the server must refuse');
  assert.doesNotMatch(script, /action: 'vote'/);
});
