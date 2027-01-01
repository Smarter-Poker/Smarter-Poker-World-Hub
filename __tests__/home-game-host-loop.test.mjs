// THE HOST LOOP ON THE SCREENS (2026-12-30): "I'm Here", "Yes, Keep It Listed",
// "Host Your Own Game", the hourly notices, and a refusal that never says who
// blocked whom. The database side is home-game-host-loop-postgres.test.mjs.
//
// Why it broke: a player could check in only with a numbered seat, and any day
// before the game, so nobody ever did. With no check-ins there was nobody to
// ask for a review, and the question itself was switched off by default. A
// quiet listing vanished at 45 days without the host being asked. Players who
// blocked each other still met through a join code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, mount, sourceOf, world } from './helpers/home-game-screen.mjs';
import { arrivalWindow } from '../src/lib/home-games/arrivalWindow.mjs';
import { homeGameJoinOutcome, NO_SUCH_GAME } from '../src/lib/home-games/joinOutcome.mjs';
import { hostOwnHref, hostPrefill, readDemand } from '../src/lib/home-games/localInterest.mjs';
import { HOST_NOTICES_MINUTE, sendHostNotices } from '../src/lib/home-games/hostNotices.mjs';
import { mapRpcError } from '../src/lib/home-games/rpcErrors.mjs';
import { eventToTypeKey, pushTypeAllowed, PUSH_TYPES } from '../src/lib/push/push-prefs.js';
import { homeGamePushActions } from '../src/lib/push/push-actions.mjs';

const HOUR = 3600000;
const GAME = '11111111-1111-4111-8111-1111111111aa';
const GROUP = '11111111-1111-4111-8111-1111111111bb';
const plain = value => JSON.parse(JSON.stringify(value));
const startsIn = hours => new Date(Date.now() + hours * HOUR).toISOString();

test('the window opens two hours before and closes six hours after', () => {
  const start = Date.parse('2026-12-31T01:00:00Z');
  for (const [at, expected] of [[-2.01, 'early'], [-2, 'open'], [0, 'open'], [6, 'open'], [6.01, 'closed']]) assert.equal(arrivalWindow(start, start + at * HOUR), expected, String(at));
  assert.equal(arrivalWindow(null), null);
  assert.equal(arrivalWindow('soon'), null);
});

const openHere = async (props, server) => {
  const env = world({ server });
  const { default: ImHere } = load('src/components/home-games/ImHere.jsx', env);
  const done = [];
  const screen = await mount(ImHere, { gameId: GAME, starts: startsIn(1), onDone: () => { done.push(1); }, ...props }, env);
  return { env, screen, done };
};
test('one tap records the arrival, says so, and a double tap sends one request', async () => {
  const { env, screen, done } = await openHere({}, () => ({ status: 200, body: { ok: true, here: new Date().toISOString(), already: false } }));
  const button = screen.button('I’m Here');
  assert.ok(button);
  await screen.do(() => Promise.all([button.props.onClick(), button.props.onClick()]));
  assert.deepEqual(plain(env.requests), [{ rpc: 'hg_player_here', args: { p_game: GAME } }]);
  assert.match(screen.text(), /You Are Checked In · /);
  assert.equal(screen.button('I’m Here'), undefined);
  assert.equal(done.length, 1);
  await screen.close();
});

test('offline sends nothing and claims nothing; a refusal is shown in words', async () => {
  const off = await openHere({}, () => ({ status: 200, body: {} }));
  await off.env.connect(false);
  await off.screen.do(() => off.screen.button('I’m Here').props.onClick());
  assert.equal(off.env.requests.length, 0);
  assert.match(off.screen.text(), /You Are Offline\. Reconnect And Tap Again\./);
  assert.ok(off.screen.button('I’m Here'), 'it can be tapped again');
  const no = await openHere({}, () => ({ status: 400, body: { error: 'ARRIVAL_NOT_OPEN' } }));
  await no.screen.do(() => no.screen.button('I’m Here').props.onClick());
  assert.match(no.screen.text(), /Check In Opens Two Hours Before The Game\./);
  const lost = await openHere({}, () => ({ status: 200, body: {} }));
  await lost.screen.do(() => lost.screen.button('I’m Here').props.onClick());
  assert.match(lost.screen.text(), /Could Not Confirm\. Try Again\./);
  assert.doesNotMatch(lost.screen.text(), /You Are Checked In/);
});

test('no button before or after the window, and a recorded arrival replaces it', async () => {
  const early = await openHere({ starts: startsIn(5) });
  assert.equal(early.screen.button('I’m Here'), undefined);
  assert.match(early.screen.text(), /Check In Opens Two Hours Before The Game\./);
  assert.equal((await openHere({ starts: startsIn(-7) })).screen.text(), '');
  assert.match((await openHere({ starts: startsIn(-7), asked: true })).screen.text(), /Check In Is Closed/);
  assert.match((await openHere({ arrived: true })).screen.text(), /You Are Checked In/);
});

test('the lineup and My Poker Nights both offer it, and the host can take it back', () => {
  const lineup = sourceOf('src/components/home-games/HomeGameLineup.jsx');
  assert.match(lineup, /\{\(own \|\| game\.response==='yes'\) && <ImHere /, 'a yes is enough, with no seat number');
  assert.doesNotMatch(lineup, /reservation:own\.mine\}\)\}>Check In</, 'one way to say it, not two');
  assert.match(lineup, /hg_undo_arrival/);
  assert.match(sourceOf('pages/hub/my-poker-nights.js'), /<ImHere key=\{next\.id\}/);
  const css = sourceOf('src/components/home-games/HomeGameLineup.module.css');
  assert.match(css, /\.imHereButton \{\s*width:100%; min-height:56px/);
  const url = `/hub/commander/home-games/${GROUP}?lineupEvent=${GAME}#lineup`;
  const push = homeGamePushActions({ event: 'home_game_reminder', homeIntent: 'started', url });
  assert.deepEqual([push.actions[0].title, push.actionUrls.here], ['I’m Here', url.replace('#', '&rsvpAction=here#')]);
});

const openKeep = async (props, server) => {
  const env = world({ server });
  const { default: KeepListing } = load('src/components/home-games/KeepListing.jsx', env);
  return { env, screen: await mount(KeepListing, { groupId: GROUP, ...props }, env) };
};
const listing = over => ({ status: 200, body: { ok: true, group: GROUP, kept: false, asked: false, hidden: false, listed: true, hides_at: null, ...over } });
test('a host page is silent until there is a question, and one tap answers it', async () => {
  assert.equal((await openKeep({}, () => listing())).screen.text(), '');
  assert.equal((await openKeep({}, () => ({ status: 500, body: {} }))).screen.text(), '', 'a failed read is not bad news');
  const { env, screen } = await openKeep({}, r => listing(r.args.p_keep ? { kept: true } : { asked: true, hides_at: '2027-01-13T18:00:00Z' }));
  assert.match(screen.text(), /Is Your Game Still Running\?.*Before January 13/s);
  await screen.do(() => screen.button('Yes, Keep It Listed').props.onClick({ stopPropagation() {} }));
  assert.deepEqual(plain(env.requests.map(r => r.args.p_keep)), [false, true]);
  assert.match(screen.text(), /Your Game Stays Listed/);
  const gone = await openKeep({}, () => listing({ hidden: true, listed: false }));
  assert.match(gone.screen.text(), /Off Public Search/);
  assert.ok(gone.screen.button('List It Again'));
});

test('the notification itself carries the button, and an unconfirmed answer is not a yes', async () => {
  const { env, screen } = await openKeep({ inline: true }, () => listing());
  assert.equal(env.requests.length, 0, 'a list of notices reads nothing');
  await screen.do(() => screen.button('Yes, Keep It Listed').props.onClick({ stopPropagation() {} }));
  assert.match(screen.text(), /Could Not Confirm\. Try Again\./);
  const feed = sourceOf('src/components/notifications/HubNotificationsFeed.jsx');
  assert.match(feed, /<KeepListing groupId=\{n\.data\.group_id\} inline/);
  assert.match(sourceOf('pages/hub/commander/home-games/[id]/manage.js'), /isGroupStaff && <KeepListing /);
});

const INVITE = { games: 4, game_type: 'plo', stakes: '$2/$5', buyin_min: 200, buyin_max: 1000, max_players: 8 };
const openInvite = async server => {
  const env = world({ server });
  const { default: HostYourOwn } = load('src/components/home-games/HostYourOwn.jsx', env);
  return { env, screen: await mount(HostYourOwn, {}, env) };
};
test('the host card appears only for an invited player and stays away once dismissed', async () => {
  assert.equal((await openInvite(() => ({ status: 200, body: { ok: true, invite: null } }))).screen.text(), '');
  const { env, screen } = await openInvite(r => ({ status: 200, body: { ok: true, invite: r.args.p_dismiss ? null : INVITE } }));
  assert.match(screen.text(), /Host Your Own Game.*You Have Played 4 Home Games/s);
  const link = screen.root.findAll(node => node.type === 'a')[0].props.href;
  assert.equal(link, hostOwnHref(INVITE));
  await screen.do(() => screen.button('No Thanks').props.onClick());
  assert.equal(env.requests.at(-1).args.p_dismiss, true);
  assert.equal(screen.text(), '');
  const stuck = await openInvite(r => (r.args.p_dismiss ? { status: 500, body: {} } : { status: 200, body: { ok: true, invite: INVITE } }));
  await stuck.screen.do(() => stuck.screen.button('No Thanks').props.onClick());
  assert.match(stuck.screen.text(), /Could Not Save That/, 'the card does not pretend');
});

test('a setup left unfinished is offered back once, and discarding it is asked for and confirmed', async () => {
  const saved = { step: 3, saved_at: '2026-12-20T18:00:00Z', fields: { name: 'Secret Name', city: 'Joliet' } };
  const server = clear => r => (r.rpc === 'hg_setup_draft_load' ? { status: 200, body: saved } : r.rpc === 'hg_setup_draft_clear' ? clear : { status: 200, body: { ok: true, invite: INVITE } });
  const { env, screen } = await openInvite(server({ status: 200, body: { cleared: true } }));
  assert.match(screen.text(), /Finish Setting Up Your Game/);
  assert.doesNotMatch(screen.text(), /Host Your Own Game|Secret/, 'one card, and no saved words on it');
  assert.equal(screen.root.findAll(node => node.type === 'a')[0].props.href, '/hub/commander/home-games/create');
  await screen.do(() => screen.button('Discard Setup').props.onClick());
  assert.equal(env.requests.some(r => r.rpc === 'hg_setup_draft_clear'), false);
  await screen.do(() => screen.button('Keep It').props.onClick());
  await screen.do(() => screen.button('Discard Setup').props.onClick());
  await screen.do(() => screen.button('Yes, Discard It').props.onClick());
  assert.equal(env.requests.at(-1).rpc, 'hg_setup_draft_clear');
  assert.equal(screen.text(), '');
  const stuck = await openInvite(server({ status: 500, body: {} }));
  await stuck.screen.do(() => stuck.screen.button('Discard Setup').props.onClick());
  await stuck.screen.do(() => stuck.screen.button('Yes, Discard It').props.onClick());
  assert.match(stuck.screen.text(), /Could Not Save That/);
});

test('the setup wizard opens with the usual game and nothing else', () => {
  const stakes = ['$1/$2', '$2/$5', 'Custom'];
  const fill = (over = {}) => hostPrefill(hostOwnHref({ ...INVITE, ...over }).split('?')[1], stakes);
  assert.deepEqual(fill(), { game_type: 'plo', stakes: '$2/$5', min_buyin: 200, max_buyin: 1000, max_players: 8 });
  assert.deepEqual(fill({ stakes: '1/3', game_type: 'nlhe' }), { game_type: 'nlhe', stakes: 'Custom', custom_stakes: '$1/$3', min_buyin: 200, max_buyin: 1000, max_players: 8 });
  assert.deepEqual(fill({ stakes: 'Friendly', buyin_min: 900, buyin_max: 100, max_players: 900 }), { game_type: 'plo' }, 'nothing the wizard would refuse');
  assert.equal(hostPrefill('from=my_games', stakes), null);
  const link = hostOwnHref({ ...INVITE, name: 'Secret Room', address: '1 Main St', host: 'x' });
  assert.doesNotMatch(link, /Secret|Main|host=/);
});

const request = (user_id, over = {}) => ({ user_id, city: 'Austin', state: 'TX', game_type: 'NLH', stakes: '$1/$2', preferred_day: 'Friday', ...over });
const dispatcher = (rows, over = {}) => {
  const calls = [];
  const query = new Proxy({}, { get: (_t, key) => (key === 'then' ? (done, bad) => Promise.resolve({ data: rows, error: over.read || null }).then(done, bad) : () => query) });
  return { calls, from: () => query, rpc: async (name, args) => { calls.push([name, args]); return over[name] || { data: name === 'fn_home_game_recap_prompt' ? { prompts_sent: 2 } : 1, error: null }; } };
};
const due = Date.UTC(2026, 11, 30, 18, HOST_NOTICES_MINUTE);
test('demand joins stakes and days, needs three players, and sends ids only to the database', async () => {
  const db = dispatcher([request('a'), request('b', { stakes: '$2/$5', preferred_day: 'Any Day' }), request('c', { city: 'austin', state: 'Texas' }), request('c'),
    request('a', { game_type: 'PLO' }), request('b', { game_type: 'PLO' }), request('d', { city: '12 Elm St' })]);
  const demand = await readDemand(db, due);
  assert.deepEqual(demand, [{ city: 'Austin', key: 'austin', states: ['TX', 'Texas'], game: 'NLH', label: 'NLH', players: ['a', 'b', 'c'] }]);
  const stats = await sendHostNotices(db, due);
  assert.deepEqual(stats, { due: true, reviews: 2, demand: 1, invites: 1, rewards: 1 });
  assert.deepEqual(db.calls.map(([name]) => name), ['fn_home_game_recap_prompt', 'hg_send_demand_alerts', 'hg_send_host_invites', 'hg_pay_first_game_rewards']);
  const two = dispatcher([request('a'), request('b')]);
  await sendHostNotices(two, due);
  assert.ok(!two.calls.some(([name]) => name === 'hg_send_demand_alerts'), 'two players are never mentioned');
});

test('the lane runs one minute an hour, never throws, and one failure does not stop the others', async () => {
  const idle = dispatcher([]);
  assert.deepEqual(await sendHostNotices(idle, due + 60000), { due: false });
  assert.equal(idle.calls.length, 0);
  const bad = dispatcher([], { read: { message: 'down' }, fn_home_game_recap_prompt: { data: null, error: { message: 'down' } } });
  assert.deepEqual(await sendHostNotices(bad, due), { due: true, reviews: -1, demand: -1, invites: 1, rewards: 1 });
  const route = sourceOf('pages/api/cron/push-dispatch.js');
  assert.match(route, /sendHostNotices\(supabase\)\.catch\(/);
  assert.doesNotMatch(route, /homeIncomplete[^\n]*hostNotices/, 'it never fails the push run');
});

test('each new notice has a switch the player can find, and off means off', () => {
  for (const [type, key] of [['home_game_review_prompt', 'home_game_review'], ['home_local_demand', 'home_host_tips'], ['home_host_invite', 'home_host_tips'],
    ['home_group_stale_warning', 'home_group_request']]) {
    assert.equal(eventToTypeKey(type), key);
    assert.ok(PUSH_TYPES.some(item => item.key === key && item.group === 'Home Games' && item.label));
    assert.equal(pushTypeAllowed({ [key]: false }, key), false);
  }
});

test('a blocked player reads exactly what a player with a wrong room reads', () => {
  const raised = { code: 'P0001', message: 'GROUP_NOT_FOUND' };
  assert.deepEqual(mapRpcError(raised), { status: 404, error: 'GROUP_NOT_FOUND', message: 'Home Game Not Found.' });
  const shapes = [{ success: false, error: 'GROUP_NOT_FOUND' }, { success: false, error: { code: 'GROUP_NOT_FOUND', message: 'GROUP_NOT_FOUND' } },
    { success: false, error: 'Group not found' }, { success: false, code: 'GROUP_NOT_FOUND', error: 'Something Went Wrong' }];
  for (const shape of shapes) assert.deepEqual(homeGameJoinOutcome(shape), { state: 'error', message: NO_SUCH_GAME });
  assert.doesNotMatch(NO_SUCH_GAME, /block/i);
  for (const code of ['GAME_NOT_FOUND', 'TABLE_NOT_FOUND', 'MEMBER_NOT_FOUND', 'RESERVATION_NOT_FOUND']) assert.doesNotMatch(mapRpcError({ code: 'P0001', message: code }).message, /[A-Z]_[A-Z]/);
  assert.equal(homeGameJoinOutcome({ success: false, error: { code: 'X', message: 'Ask The Host.' } }).message, 'Ask The Host.');
});
