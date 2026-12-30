// A FAILED BACKGROUND REFRESH NEVER DESTROYS WHAT WAS ALREADY VERIFIED (2026-12-22).
//
// Nine Home Games loaders each answered every failure the same way: they
// replaced the screen with an error. A dropped packet or one 503 closed a
// seated player's lineup, threw away a half-written message and turned "My
// Games" into "No Home Games Found", although nobody had refused anything.
//
// THE RULE (src/lib/home-games/keepLastRead.mjs):
//   no answer (offline, dead request, 408, 429, 5xx): keep the same account's
//   last verified data and say that it may have changed;
//   a refusal (401, 403, a raised code): clear it.
//
// Each loader below is really rendered, read once, then refused an answer.
// A NEW LOADER: a Home Games file that reads again in the background must be
// added here. Fix the loader if a case turns red; never remove a row.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { ROOT, load, mount, world } from './helpers/home-game-screen.mjs';

const DAY = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
const NOTE = /May Have Changed/;
const game = { id: 'g1', group_id: 'r1', title: 'Friday Marker', name: 'Marker Room', status: 'scheduled', scheduled_date: DAY,
  start_time: '19:00:00', zone: 'America/Chicago', timezone: 'America/Chicago', game_type: 'nlhe', max_players: 9 };
const room = { id: 'r1', name: 'Marker Room', owner_id: 'host', max_players: 9, city: 'Austin', state: 'TX', club_code: 'ABC123' };
const rpcs = answers => request => ({ status: 200, body: answers[request.rpc] ?? {} });

const LOADERS = [
  { file: 'src/components/home-games/usePokerNights.js', screen: 'pages/hub/my-poker-nights.js', marker: /Marker Room/,
    server: rpcs({ hg_my_nights: { rooms: [{ id: 'r1', name: 'Marker Room' }], events: [{ ...game, my_rsvp: 'yes' }], invitations: [] } }) },
  { file: 'src/components/home-games/HomeGameLineup.jsx', props: { groupId: 'r1', userId: 'ana' }, marker: /Friday Marker/,
    server: rpcs({ hg_board: { events: [{ ...game, date: DAY, time: '19:00:00', zone: 'America/Chicago', tables: [], queue: [], rsvps: [] }] } }),
    // Offline a player is told to reconnect instead (they must verify the seat).
    offline: /Reconnect To Verify Your Seat/ },
  { file: 'src/components/home-games/HomeGamesSeatReservation.jsx', props: { gameId: 'g1', currentUserId: 'ana' }, marker: 'SeatGridTable',
    server: () => ({ status: 200, body: { success: true, data: { tables: [{ id: 't1', table_number: 1, capacity: 9, reservations: [] }] } } }) },
  { file: 'src/components/home-games/HomeCommunity.jsx', props: { groupId: 'r1', userId: 'ana' }, marker: /Friday Marker/,
    server: rpcs({ hg_night: { ok: true, room, upcoming: [game], history: [], people: [], posts: [], polls: [], leaders: [], live: [] } }),
    refresh: async env => { await env.hide(true); await env.hide(false); } },
  { file: 'src/components/home-games/HomePlanner.jsx', props: { groupId: 'r1', initialGame: 'g1' }, marker: /Welcome Marker/,
    server: rpcs({ hg_planner: { success: true, welcome: 'Welcome Marker', games: [game], messages: [], people: [], arrivals: [], carpools: [], templates: [], venues: [], invites: [], notes: [] } }) },
  { file: 'src/components/home-games/PrivateAlbum.jsx', props: { groupId: 'r1' }, marker: /Album Marker/,
    server: () => ({ status: 200, body: { ok: true, share: false, anniversaries: [], photos: [{ id: 'p1', album: 'Album Marker', caption: 'Table', author: 'Ben', created: DAY }] } }) },
  { file: 'src/components/home-games/GameDesk.jsx', props: { groupId: 'r1', userId: 'ana', initialGame: 'g1' }, marker: /Friday Marker/,
    server: rpcs({ hg_game_desk: { ok: true, staff: false, games: [game], items: [], people: [], help: [], zone: 'America/Chicago' } }) },
  { file: 'pages/hub/commander/home-games/index.js', marker: 'GroupCard',
    server: ({ url = '' }) => ({ status: 200, body: url.includes('/groups') ? { groups: [room] } : { events: [game] } }) },
  { file: 'pages/hub/commander/home-games/[id].js', query: { id: 'r1' }, marker: /Marker Room/,
    server: ({ url = '', rpc }) => rpc ? { status: 200, body: [] } : { status: 200, body:
      /\/members$/.test(url) ? { success: true, members: [] } : /\/posts$/.test(url) ? { success: true, posts: [] } :
      /events\?/.test(url) ? { events: [game] } : { success: true, group: room, my_membership: null } } },
];

// Reads again in the background, but is not a loader of what a player sees.
const NOT_LOADERS = {
  'src/components/home-games/ImportedHomeGames.jsx': 'public access revalidation must hide suppressed imports even on connection loss, covered by poker-near-me-console-home-games.test.mjs',
  'pages/hub/home-games/[slug].js': 'public access revalidation must hide revoked listings even on connection loss, covered by poker-near-me-console-home-games.test.mjs',
  'src/components/home-games/MembershipCheck.jsx': 'clears codes when hidden or offline, only explicit actions contact the server',
  'src/components/home-games/manage/SettingsOverview.jsx': 'updates cutoff time on visibility, listing preview requires an explicit click',
  'src/components/home-games/RoomCompanion.jsx': 'asks for the screen lock again when the page returns; reads nothing',
  'src/components/home-games/listenToLineup.js': 'the shared subscription; it holds no data',
  'src/components/home-games/manage/tabChunk.jsx': 'downloads code, not data, and retries by itself',
  'pages/hub/commander/home-games/[id]/manage.js': 'the host console; its reads are pinned by home-game-manage-split.test.mjs',
  'src/components/home-games/GameNightPowerPack.jsx': 'recalculates local bomb-pot and dealer countdown clocks on visibility; reads nothing',
  'src/components/home-games/PlayerPhase3Panel.jsx': 'updates local waitlist offer countdown clock on visibility; reads nothing',
};

async function open(row) {
  const env = world({ server: row.server });
  // The lineup view re-exports the real subscription. A generic JSX stub
  // cannot return its unsubscribe function when the planner or desk closes.
  const sub = load('src/components/home-games/listenToLineup.js', env);
  const screen = load(row.screen || row.file, env, {
    HomeGameLineup: {__esModule: true, default: () => null, listenToLineup: sub.listenToLineup},
  });
  Object.assign(env.router.query, row.query);
  const view = await mount(screen.default, row.props || {}, env);
  const shows = () => (typeof row.marker === 'string' ? view.find(row.marker).length > 0 : row.marker.test(view.text()));
  assert.ok(shows(), `${row.file} shows its first answer: ${view.text().slice(0, 300)}`);
  assert.doesNotMatch(view.text(), NOTE);
  return { env, view, shows };
}

for (const row of LOADERS) {
  for (const failing of ['dead', 503, 429]) {
    test(`${row.file}: a refresh with no answer (${failing}) keeps what was verified and says so`, async () => {
      const { env, view, shows } = await open(row);
      env.failing = failing;
      const before = env.requests.length;
      await (row.refresh || env.refresh)(env);
      assert.ok(env.requests.length > before, 'it did ask again');
      assert.ok(shows(), 'the verified data is still there');
      assert.match(view.text(), NOTE);
      env.failing = null;
      await env.wait(30000);
      assert.ok(shows());
      assert.doesNotMatch(view.text(), NOTE, 'the next good answer removes the note by itself');
      await view.close();
    });
  }

  test(`${row.file}: losing the connection never reads as a refusal`, async () => {
    const { env, view, shows } = await open(row);
    await env.connect(false);
    await env.refresh();
    if (row.offline) assert.match(view.text(), row.offline);
    else assert.ok(shows(), 'the verified data is still there: ' + view.text().slice(0, 200));
    await env.connect(true);
    await env.wait(30000);
    assert.ok(shows());
    await view.close();
  });

  test(`${row.file}: a refusal still clears it`, async () => {
    const { env, view, shows } = await open(row);
    env.failing = 403;
    await (row.refresh || env.refresh)(env);
    assert.equal(shows(), false, 'refused data must not stay on the screen');
    assert.doesNotMatch(view.text(), NOTE);
    await view.close();
  });
}

test('every Home Games file that reads again in the background is listed', () => {
  const files = [];
  const walk = dir => readdirSync(path.join(ROOT, dir)).forEach(name => {
    const file = `${dir}/${name}`;
    if (statSync(path.join(ROOT, file)).isDirectory()) walk(file);
    else if (/\.(jsx?|mjs)$/.test(name)) files.push(file);
  });
  ['src/components/home-games', 'pages/hub/commander/home-games', 'pages/hub/home-games', 'pages/home-game'].forEach(walk);
  files.push('pages/hub/my-poker-nights.js');
  const background = files.filter(file => /addEventListener\('(online|focus|visibilitychange)'|postgres_changes|listenToLineup\(/.test(readFileSync(path.join(ROOT, file), 'utf8')));
  const known = new Set([...LOADERS.map(row => row.file), ...Object.keys(NOT_LOADERS)]);
  assert.deepEqual(background.filter(file => !known.has(file)), [], 'add the loader to LOADERS and make it keep its verified data');
  assert.deepEqual([...known].filter(file => !background.includes(file)), [], 'a listed file no longer refreshes; update the list');
});

test('every loader decides through the shared rule and shows its note', () => {
  for (const { file, screen } of LOADERS) {
    const source = readFileSync(path.join(ROOT, file), 'utf8');
    assert.match(source, /isNoAnswer\(|every\(isNoAnswer\)|!isRefusal\(/, file);
    assert.ok(readFileSync(path.join(ROOT, screen || file), 'utf8').split('MAY_HAVE_CHANGED').length > 2, (screen || file) + ' shows the note');
  }
});
