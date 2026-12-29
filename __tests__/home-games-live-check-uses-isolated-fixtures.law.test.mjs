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
  HOME_GAMES_QA_FIXTURES, assertHomeGamesQaUser, assertHomeGamesQaProfile, HOME_GAMES_QA_FORBIDDEN_ACCOUNT_IDS,
} from '../scripts/ci/home-games-qa-identity.mjs';
import { runHomeGamesLiveCheck, seatsOf, tomorrowInChicago, QA_SEAT } from '../scripts/qualification/homeGamesLive.mjs';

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

function harness({ claimStatus = 201, alert = true, swept = true, room = {}, staffReportLeak=false, staffLeak = false } = {}) {
  const calls = [];
  let search = null;
  let mine = false;
  global.fetch = async (url, init) => {
    const route = url.replace('https://smarter.poker', '');
    calls.push(`${init.method} ${route}`);
    const reply = (status, json) => ({ status, text: async () => JSON.stringify(json) });
    if (route === '/api/admin/pnm-search-gaps?home=1') return staffReportLeak?reply(200,{home:{}}):reply(403,{});
    if (route === '/api/commander/home-games/events') return reply(201, { event: { id: 'game-1' } });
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
    return reply(404, {});
  };
  const createClient = (_url, _key, opts) => ({
    from: () => {
      const q = { select: () => q, contains: () => q, limit: async () => ({ data: mine && alert ? [{ id: 'n-1' }] : [], error: null }) };
      return q;
    },
    rpc: async (name, args) => {
      const who = opts.global.headers.Authorization;
      if (name==='hg_night') return {data:{private:true,owner:who.endsWith('host'),staff:staffLeak||who.endsWith('host'),posts:[]}};
      if (name.startsWith('hg_') && name.includes('search')) {
        calls.push(name);
        assert.ok(who.endsWith('player'), 'only the player holds a search');
        if (name === 'hg_save_search') search = { id: 's-1', name: args.p_name, alerts: false, checked: false };
        if (name === 'hg_set_saved_search_alerts') search = { ...search, alerts: args.p_on, checked: swept };
        if (name === 'hg_remove_saved_search') search = null;
        return { data: { limit: 8, alertsPaused: false, searches: search ? [search] : [] }, error: null };
      }
      const seats = mine ? [{ seat: QA_SEAT, mine: who.endsWith('player') ? 'r-1' : null }] : [];
      return { data: { events: [{ id: 'game-1', tables: [{ id: 'table-1', seats }] }] }, error: null };
    },
  });
  const sessions = { host: { access_token: 'host' }, player: { access_token: 'player' }, groupId: 'group-1' };
  return { calls, createClient, sessions };
}

test('a full night passes and cancels the game', async () => {
  const h = harness();
  const report = await runHomeGamesLiveCheck({ sessions: h.sessions, createClient: h.createClient, anonKey: 'anon', sleepMs: 1 });
  assert.equal(report.ok, true, JSON.stringify(report));
  assert.equal(report.cancelled, true);
  assert.ok(h.calls.includes('DELETE /api/commander/home-games/events/game-1'));
  assert.deepEqual(h.calls.slice(-5), [
    'hg_remove_saved_search', 'GET /api/commander/home-games/groups/group-1',
    ...Array(3).fill('POST /api/home-games/membership-proof'),
  ]);
  assert.ok(!JSON.stringify(report).includes("A".repeat(32)));
  assert.ok(report.steps.some((s) => s.name === 'the player\'s Seat Reserved alert arrives' && s.ok));
  assert.ok(h.calls.includes('POST /api/live/room-camera'));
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
