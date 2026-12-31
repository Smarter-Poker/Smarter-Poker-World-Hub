// The six host loop items, on production's own functions (PostgreSQL 17):
// a block closes every way in, one tap says "I'm here", a review is asked for
// once, hosts hear about local demand, regulars are invited to host once, and
// a listing is hidden only behind a question that was delivered.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { scratchRoot, postgresEnv } from './helpers/postgres-scratch.mjs';

const root = resolve(import.meta.dirname, '..');
const migrations = join(root, 'supabase/migrations');
const migration = join(migrations, readdirSync(migrations).find((f) => f.endsWith('_home_game_host_loop.sql')));
const noShow = join(migrations, readdirSync(migrations).find((f) => f.endsWith('_home_game_no_show_needs_a_roll.sql')));
const installed = join(root, '__tests__/fixtures/home-game-host-loop-installed.sql');
const tool = (name) => [process.env.PG17_BINDIR && join(process.env.PG17_BINDIR, name),
  join('/opt/homebrew/opt/postgresql@17/bin', name), join('/usr/lib/postgresql/17/bin', name)].filter(Boolean).find(existsSync);
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
let serial = 1000;
const next = () => id(++serial);
let dir, port, env;
const run = (args, input) => execFileSync(tool('psql'), ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', ...args],
  { env, input, encoding: 'utf8', stdio: 'pipe', maxBuffer: 32 * 1024 * 1024 }).trim();
const sql = (input) => run([], input);
const as = (user, body, role = 'authenticated') => sql(`BEGIN; SELECT set_config('request.jwt.claim.sub','${user}',true), set_config('request.jwt.claim.role','${role}',true) \\g /dev/null
SET LOCAL ROLE ${role}; ${body}; COMMIT;`);
const refused = (work, code) => assert.throws(work, (error) => { assert.match(String(error.stderr), new RegExp(`ERROR:\\s+${code}\\b`)); return true; });

// It is about two in the afternoon where these games are, whenever this runs.
const shift = ((14 - new Date().getUTCHours() + 36) % 24) - 12;
const ZONE = `Etc/GMT${shift > 0 ? '-' : '+'}${Math.abs(shift)}`;
const NIGHT = `Etc/GMT${shift + 12 > 14 ? '+' : '-'}${shift + 12 > 14 ? 12 - shift : shift + 12}`;

function person() { const u = next(); sql(`INSERT INTO auth.users(id,email) VALUES('${u}','${u}@example.com')`); return u; }
function group(owner, over = {}) {
  const g = { id: next(), name: 'Friday Room', city: 'Oak Lawn', state: 'IL', zone: ZONE, private: false, approval: false, days: 0, code: null, ...over };
  sql(`INSERT INTO commander_home_groups(id,name,owner_id,city,state,timezone,is_private,requires_approval,is_active,created_at,last_activity_at,invite_code,club_code,latitude,longitude,settings)
   VALUES('${g.id}','${g.name}','${owner}','${g.city}','${g.state}','${g.zone}',${g.private},${g.approval},true,now()-interval '${g.days} days',now()-interval '${g.days} days',
    'INV${serial}','CLB${serial}',${g.lat ?? 'NULL'},${g.lng ?? 'NULL'},'{}');
   INSERT INTO commander_home_members(group_id,user_id,role,status) VALUES('${g.id}','${owner}','owner','approved');
   UPDATE commander_home_groups SET last_activity_at=created_at WHERE id='${g.id}'`);
  return g.id;
}
const member = (g, u, status = 'approved') => sql(`INSERT INTO commander_home_members(group_id,user_id,role,status) VALUES('${g}','${u}','member','${status}')`);
/** A game that starts `hours` from now on its own wall clock. */
function game(g, host, hours, over = {}) {
  const e = next();
  sql(`INSERT INTO commander_home_games(id,group_id,host_id,title,game_type,stakes,buyin_min,buyin_max,max_players,format,scheduled_date,start_time,status,timezone,created_at)
   SELECT '${e}','${g}','${host}','${over.title ?? 'Friday Night'}','${over.type ?? 'nlhe'}','${over.stakes ?? '$1/$2'}',${over.min ?? 100},${over.max ?? 300},${over.seats ?? 9},'cash',
    t::date,t::time,'${over.status ?? 'scheduled'}','${over.zone ?? ZONE}',now()-interval '${over.made ?? 0} days'
   FROM (SELECT (now() + interval '${hours} hours') AT TIME ZONE '${over.zone ?? ZONE}' t) x`);
  return e;
}
const reply = (e, u, response = 'yes', here = false) => sql(`INSERT INTO commander_home_rsvps(game_id,user_id,response,checked_in_at,checked_in_by) VALUES('${e}','${u}','${response}',${here ? "now(),'" + u + "'" : 'NULL,NULL'})`);
const block = (a, b) => sql(`INSERT INTO blocked_users(blocker_id,blocked_id) VALUES('${a}','${b}')`);
const notices = (u, type) => JSON.parse(sql(`SELECT coalesce(jsonb_agg(to_jsonb(n) ORDER BY created_at),'[]') FROM notifications n WHERE user_id='${u}' AND type='${type}'`));
const status = (g, u) => sql(`SELECT status FROM commander_home_members WHERE group_id='${g}' AND user_id='${u}'`);
const join_ = (g, u) => JSON.parse(as(u, `SELECT join_home_group('${g}','${u}',NULL)`));
const age = (g, days) => sql(`UPDATE commander_home_groups SET created_at=now()-interval '${days} days', last_activity_at=now()-interval '${days} days' WHERE id='${g}'`);

// Inside a suite: a file-level hook belongs to every test of a run that loads
// many files in one process (helpers/shared-run.mjs).
describe('home game host loop on PostgreSQL 17', () => {
before(async () => {
  assert.ok(tool('initdb'), 'PostgreSQL 17 is required');
  dir = mkdtempSync(join(scratchRoot(), 'hg-host-loop-'));
  port = await new Promise((done, reject) => { const s = net.createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => done(p)); }); });
  env = postgresEnv();
  execFileSync(tool('initdb'), ['-D', join(dir, 'data'), '-U', 'postgres', '-A', 'trust', '--no-locale', '-E', 'UTF8'], { env, stdio: 'pipe' });
  execFileSync(tool('pg_ctl'), ['-D', join(dir, 'data'), '-w', '-o', `-F -p ${port} -h 127.0.0.1 -k ${dir}`, '-l', join(dir, 'log'), 'start'], { env, stdio: 'pipe' });
  run(['-f', installed]);

  // What was wrong, on the functions as production had them.
  const host = person(), ana = person();
  const g = group(host);
  block(host, ana);
  assert.equal(join_(g, ana).status, 'approved', 'a blocked player joined by code');
  member(g, person());
  const old = group(host, { days: 50 });
  sql(`UPDATE commander_home_groups SET inactivity_warning_sent_at=NULL WHERE id='${old}'`);
  assert.equal(sql(`SELECT is_currently_visible FROM get_home_group_visibility_status('${old}')`), 'f', 'a group nobody warned was hidden at 45 days');
  sql(`UPDATE commander_home_groups SET inactivity_hidden_sent_at=now() WHERE id='${old}'`);
  run(['-f', migration]);
  assert.equal(sql(`SELECT count(*) FROM commander_home_groups WHERE coalesce(inactivity_hidden_sent_at,inactivity_warning_sent_at) IS NOT NULL`), '0', 'installing hides nobody');
  assert.equal(sql('SELECT count(*) FROM notifications'), '0', 'installing tells nobody anything');
  assert.equal(status(g, ana), 'approved', 'a member from before keeps the membership');
  assert.throws(() => run(['-f', migration]), /already installed/);
  run(['-f', join(root, '__tests__/fixtures/home-game-no-show-installed.sql')]);
  run(['-f', noShow]);
  sql(`DELETE FROM commander_home_groups; DELETE FROM commander_home_members; DELETE FROM blocked_users;
    -- One game per date is its own rule; these games would collide on it by the clock.
    DROP INDEX uq_commander_home_games_one_active_per_group_per_date`);
}, { timeout: 120000 });
after(() => {
  try { execFileSync(tool('pg_ctl'), ['-D', join(dir, 'data'), '-m', 'immediate', 'stop'], { env, stdio: 'pipe' }); } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a block, whoever made it, answers every way in as an unknown group', () => {
  for (const direction of ['host', 'player']) {
    const host = person(), ana = person(), bo = person();
    const g = group(host), closed = group(host, { approval: true });
    if (direction === 'host') block(host, ana); else block(ana, host);
    const unknown = () => join_(next(), ana);
    refused(unknown, 'GROUP_NOT_FOUND');
    refused(() => join_(g, ana), 'GROUP_NOT_FOUND');
    refused(() => join_(closed, ana), 'GROUP_NOT_FOUND');
    sql(`INSERT INTO commander_home_invite_tokens(group_id,created_by,token) VALUES('${g}','${host}','tok${serial}')`);
    refused(() => as(ana, `SELECT redeem_home_group_invite_token('tok${serial}','${ana}')`, 'service_role'), 'GROUP_NOT_FOUND');
    refused(() => as(host, `SELECT manage_home_group_member('${g}','${ana}','invite','${host}')`), 'GROUP_NOT_FOUND');
    // The browser's own insert: every status it can send ends as pending.
    for (const sent of ['pending', 'approved', 'declined'])
      refused(() => as(ana, `INSERT INTO commander_home_members(group_id,user_id,status) VALUES('${closed}','${ana}','${sent}')`), 'GROUP_NOT_FOUND');
    const e = game(closed, host, 48);
    sql(`INSERT INTO social_pages(owner_id,page_type,name,linked_entity_type,linked_entity_id,is_public,slug) VALUES('${host}','home_game','Room','home_group','${closed}',true,'room-${serial}')`);
    refused(() => as(ana, `SELECT request_public_home_game_seat('${closed}','${e}','${ana}')`), 'GROUP_NOT_FOUND');
    assert.equal(status(g, ana) + status(closed, ana), '');
    assert.equal(join_(g, bo).status, 'approved', 'everybody else still joins');
    assert.equal(join_(closed, bo).status, 'pending');
  }
});

test('a request that was waiting cannot be approved or answered after a block; a member is untouched', () => {
  const host = person(), ana = person(), bo = person();
  const g = group(host, { approval: true });
  member(g, ana, 'pending'); member(g, bo);
  const e = game(g, host, 48);
  reply(e, ana, 'maybe');
  block(ana, host); block(bo, host);
  refused(() => as(host, `SELECT manage_home_group_member('${g}','${ana}','approve','${host}')`), 'GROUP_NOT_FOUND');
  refused(() => sql(`UPDATE commander_home_rsvps SET response='yes' WHERE game_id='${e}' AND user_id='${ana}'`), 'GROUP_NOT_FOUND');
  sql(`UPDATE commander_home_rsvps SET reminder_1h_sent_at=now() WHERE user_id='${ana}'; UPDATE commander_home_rsvps SET response='no' WHERE user_id='${ana}'`);
  sql(`UPDATE commander_home_members SET last_read_posts_at=now(), status='approved' WHERE group_id='${g}' AND user_id='${bo}'`);
  reply(e, bo);
  assert.equal(status(g, bo), 'approved');
});

test('I am here: one tap by a player who said yes, only around the game, and once', () => {
  const host = person(), ana = person(), bo = person(), eve = person();
  const g = group(host);
  for (const u of [ana, bo]) member(g, u);
  const here = (u, e) => JSON.parse(as(u, `SELECT hg_player_here('${e}')`));
  const stamp = (e, u) => JSON.parse(sql(`SELECT to_jsonb(r) FROM commander_home_rsvps r WHERE game_id='${e}' AND user_id='${u}'`));
  const early = game(g, host, 2.2), late = game(g, host, -6.2, { status: 'in_progress' });
  sql(`UPDATE commander_home_games SET status='cancelled' WHERE id='${early}'`);
  sql(`UPDATE commander_home_games SET status='scheduled' WHERE id='${early}'`);
  reply(early, ana); reply(late, ana);
  refused(() => here(ana, early), 'ARRIVAL_NOT_OPEN');
  refused(() => here(ana, late), 'ARRIVAL_CLOSED');
  assert.equal(stamp(early, ana).checked_in_at, null);

  const e = game(g, host, 1.9);
  refused(() => here(ana, e), 'SEAT_REQUIRED');
  reply(e, ana); reply(e, bo, 'maybe');
  refused(() => here(bo, e), 'SEAT_REQUIRED');
  refused(() => here(eve, e), 'GAME_UNAVAILABLE');
  refused(() => sql(`SELECT hg_player_here('${e}')`), 'AUTH_REQUIRED');
  const first = here(ana, e);
  assert.deepEqual([first.ok, first.already], [true, false]);
  assert.equal(stamp(e, ana).checked_in_by, ana, 'the record says who vouched');
  const again = here(ana, e);
  assert.deepEqual([again.already, again.here], [true, first.here]);
  const board = JSON.parse(as(ana, `SELECT hg_board('${g}')`)).events.find((x) => x.id === e);
  assert.equal(board.here, first.here, 'the lineup knows, with no seat number');

  // The host corrects it, and nobody else can.
  const mine = sql(`SELECT id FROM commander_home_members WHERE group_id='${g}' AND user_id='${ana}'`);
  refused(() => as(ana, `SELECT hg_undo_arrival('${e}',NULL,'${mine}')`), 'HOST_ONLY');
  as(host, `SELECT hg_undo_arrival('${e}',NULL,'${mine}')`);
  assert.deepEqual([stamp(e, ana).checked_in_at, stamp(e, ana).checked_in_by], [null, null]);
  assert.equal(here(ana, e).already, false, 'and the player can tap again');
  refused(() => as(ana, `UPDATE commander_home_rsvps SET checked_in_at=now() WHERE game_id='${early}' AND user_id='${ana}'`), 'HOST_ONLY_FIELD');
});

test('a numbered seat follows the same clock, for the tap and for the older Check In', () => {
  const host = person(), ana = person(), bo = person();
  const g = group(host); member(g, ana); member(g, bo);
  const seat = (e, u, status_ = 'reserved', number = 3) => {
    const t = next(), r = next();
    sql(`INSERT INTO commander_home_game_tables(id,game_id,table_number,game_type,format,max_seats,status,is_default) VALUES('${t}','${e}',${number},'nlhe','cash',9,'open_for_rsvp',false);
      INSERT INTO commander_home_seat_reservations(id,table_id,seat_event_id,seat_number,user_id,claimed_by_user_id,status,is_guest) VALUES('${r}','${t}','${e}',${number},'${u}','${u}','${status_}',false)`);
    return r;
  };
  const arrived = (r) => sql(`SELECT arrival_at IS NOT NULL FROM commander_home_seat_reservations WHERE id='${r}'`);
  const tomorrow = game(g, host, 26); reply(tomorrow, ana);
  const far = seat(tomorrow, ana);
  refused(() => as(ana, `SELECT hg_lineup_action('${tomorrow}','checkin','{"reservation":"${far}"}')`), 'ARRIVAL_NOT_OPEN');
  as(host, `SELECT hg_lineup_action('${tomorrow}','checkin','{"reservation":"${far}"}')`);
  assert.equal(arrived(far), 't', 'the host decides for themselves');
  as(host, `SELECT hg_undo_arrival('${tomorrow}','${far}')`);
  assert.equal(arrived(far), 'f');
  sql(`UPDATE commander_home_games SET status='cancelled' WHERE id='${tomorrow}'`);
  const tonight = game(g, host, 0.5); reply(tonight, ana); reply(tonight, bo);
  const near = seat(tonight, ana), playing = seat(tonight, bo, 'seated', 4);
  as(ana, `SELECT hg_player_here('${tonight}')`);
  assert.equal(arrived(near), 't', 'the seat shows the arrival too');
  refused(() => as(host, `SELECT hg_undo_arrival('${tonight}','${playing}')`), 'ALREADY_SEATED');
});

test('a game that started before midnight stays on My Poker Nights while a tap still counts', () => {
  const host = person(), ana = person();
  // One in the morning where the game is, and the game began at ten.
  const h = ((1 - new Date().getUTCHours() + 36) % 24) - 12;
  const zone = `Etc/GMT${h > 0 ? '-' : '+'}${Math.abs(h)}`;
  const g = group(host, { zone }); member(g, ana);
  const e = game(g, host, -3, { zone }); reply(e, ana);
  const old = game(group(host, { zone }), host, -8, { zone });
  const ids = JSON.parse(as(ana, 'SELECT hg_my_nights(true)')).events.map((x) => x.id);
  assert.deepEqual(ids, [e]);
  assert.ok(old);
});

const recap = () => JSON.parse(sql('SELECT fn_home_game_recap_prompt()')).prompts_sent;
test('each checked-in player is asked for one review, and nobody else is', () => {
  const host = person(), owner = person(), ana = person(), bo = person(), cy = person(), dee = person();
  const g = group(owner);
  for (const u of [host, ana, bo, cy, dee]) member(g, u);
  const e = game(g, host, -20, { status: 'completed', title: 'Omaha Night' });
  for (const u of [host, owner, ana, dee]) reply(e, u, 'yes', true);
  reply(e, bo); // said yes, never recorded as there
  sql(`INSERT INTO commander_home_game_reviews(game_id,reviewer_id,rating) VALUES('${e}','${dee}',5)`);
  const early = game(g, host, -5, { status: 'completed' }), stale = game(g, host, -24 * 8, { status: 'completed' });
  const night = game(g, host, -20, { status: 'completed', zone: NIGHT }), called = game(g, host, -21, { status: 'cancelled' });
  for (const x of [early, stale, night, called]) reply(x, cy, 'yes', true);
  // A later edit to the game does not push the request back.
  sql(`UPDATE commander_home_games SET updated_at=now() WHERE id='${e}'`);
  assert.equal(recap(), 1);
  assert.equal(recap(), 0, 'once');
  const [n] = notices(ana, 'home_game_review_prompt');
  assert.deepEqual([n.title, n.link], ['How Was Omaha Night?', `/hub/commander/home-games/${g}?review=${e}`]);
  for (const u of [host, owner, bo, cy, dee]) assert.equal(notices(u, 'home_game_review_prompt').length, 0);
});

test('a review request that did not arrive is not recorded as sent', () => {
  const host = person(), ana = person();
  const g = group(host); member(g, ana);
  const e = game(g, host, -20, { status: 'completed' }); reply(e, ana, 'yes', true);
  sql(`INSERT INTO notification_preferences(user_id,push_type_prefs) VALUES('${ana}','{"home_game_review":false}')`);
  assert.equal(recap(), 0);
  sql(`ALTER TABLE notifications ADD CONSTRAINT broken CHECK (type <> 'home_game_review_prompt') NOT VALID; DELETE FROM notification_preferences`);
  assert.equal(recap(), 0);
  sql('ALTER TABLE notifications DROP CONSTRAINT broken');
  assert.equal(recap(), 1, 'so it is still owed, and sent when it can be');
});

const demand = (rows) => Number(sql(`SELECT hg_send_demand_alerts('${JSON.stringify(rows)}')`));
const want = (players, over = {}) => ({ city: 'Austin', key: 'austin', states: ['TX', 'Texas'], game: 'NLH', label: 'NLH', players, ...over });
test('three different players near a host make one notice, with no names and no smaller count', () => {
  const host = person(), players = [person(), person(), person(), person()];
  const g = group(host, { city: 'Austin', state: 'TX' }); game(g, host, 48);
  const near = person(); game(group(near, { city: 'Round Rock', state: 'Texas', lat: 30.5083, lng: -97.6789 }), near, 48);
  const far = person(); game(group(far, { city: 'Dallas', state: 'TX', lat: 32.77, lng: -96.79 }), far, 48);
  const asleep = person(); game(group(asleep, { city: 'Austin', state: 'TX', zone: NIGHT }), asleep, 48);
  const gone = person(); group(gone, { city: 'Austin', state: 'TX', days: 90 });
  const quiet = person(); game(group(quiet, { city: 'Austin', state: 'TX' }), quiet, 48);
  sql(`INSERT INTO notification_preferences(user_id,push_type_prefs) VALUES('${quiet}','{"home_host_tips":false}')`);

  assert.equal(demand([want([players[0], players[1], players[1]])]), 0, 'two players are never a group');
  assert.equal(demand([want([host, players[0], players[1]])]), 1, 'a host is not their own demand');
  assert.equal(notices(host, 'home_local_demand').length, 0);
  assert.equal(notices(near, 'home_local_demand')[0].title, '3 Players Near Austin Want NLH');
  assert.equal(demand([want(players)]), 1);
  const [n] = notices(host, 'home_local_demand');
  assert.deepEqual([n.title, n.link], ['4 Players Near Austin Want NLH', `/hub/commander/home-games/${g}/manage?tab=events&action=schedule`]);
  assert.ok(!players.some((p) => JSON.stringify(n).includes(p)), 'no player leaves the database');
  for (const u of [far, asleep, gone, quiet]) assert.equal(notices(u, 'home_local_demand').length, 0);

  assert.equal(demand([want(players)]), 0, 'the same place and game wait fourteen days');
  assert.equal(demand([want(players, { game: 'PLO', label: 'PLO' })]), 0, 'and one such notice a day is enough');
  sql(`UPDATE hg_host_notices SET sent_at=now()-interval '2 days'`);
  assert.equal(demand([want(players), want(players, { game: 'PLO', label: 'PLO' })]), 2, 'another game may be told the next day');
  sql(`UPDATE hg_host_notices SET sent_at=now()-interval '15 days'`);
  assert.equal(demand([want(players)]), 2);
  const cert = person(); sql(`INSERT INTO ca_cert_accounts VALUES('${cert}',true)`);
  sql('DELETE FROM hg_host_notices');
  assert.equal(demand([want([cert, players[0], players[1]])]), 0, 'a test account is not a player');
  refused(() => as(host, `SELECT hg_send_demand_alerts('[]')`), 'permission denied');
});

test('a regular of three finished games is invited to host once, with the game and nothing about whose it was', () => {
  sql('DELETE FROM commander_home_rsvps'); // earlier players may be regulars by now
  const host = person(), ana = person(), bo = person();
  const g = group(host, { name: 'Secret Room' }); member(g, ana); member(g, bo);
  const invite = (u, dismiss = false) => JSON.parse(as(u, `SELECT hg_host_invite(${dismiss})`)).invite;
  const play = (u, days, over) => { const e = game(g, host, -24 * days, { status: 'completed', ...over }); reply(e, u, 'yes', true); return e; };
  const sent = () => Number(sql('SELECT hg_send_host_invites()'));
  play(ana, 30, { type: 'plo', stakes: '$2/$5', min: 200, max: 1000, seats: 8 }); play(ana, 20);
  assert.equal(invite(ana), null, 'two is not three');
  reply(game(g, host, -24 * 9, { status: 'completed' }), ana); // a yes nobody recorded
  reply(game(g, host, -24 * 8, { status: 'cancelled' }), ana, 'yes', true);
  assert.equal(invite(ana), null);
  assert.equal(sent(), 0);
  play(ana, 10, { min: 50, max: 250 });
  assert.deepEqual(invite(ana), { games: 3, game_type: 'nlhe', stakes: '$1/$2', buyin_min: 50, buyin_max: 250, max_players: 9 });
  assert.equal(sent(), 1);
  assert.equal(sent(), 0, 'one notification ever');
  assert.equal(notices(ana, 'home_host_invite')[0].link, '/hub/my-poker-nights#host-your-own');
  assert.ok(invite(ana), 'the card stays until it is put away');
  assert.equal(invite(ana, true), null);
  assert.equal(invite(ana), null);
  for (const d of [30, 20, 10]) play(bo, d);
  assert.equal(invite(bo, true), null);
  assert.equal(sent(), 0, 'a dismissed card is never followed by a notification');
  for (const d of [30, 20, 10]) { const e = game(g, host, -24 * d, { status: 'completed' }); reply(e, host, 'yes', true); }
  assert.equal(invite(host), null, 'a host is not invited to host');
});

const sweep = () => JSON.parse(sql('SELECT fn_home_group_stale_sweep(35, 45)'));
const marks = (g) => JSON.parse(sql(`SELECT jsonb_build_object('asked',inactivity_warning_sent_at IS NOT NULL,'hidden',inactivity_hidden_sent_at IS NOT NULL) FROM commander_home_groups WHERE id='${g}'`));
const shown = (g) => sql(`SELECT is_currently_visible FROM get_home_group_visibility_status('${g}')`) === 't';
const clean = () => sql('DELETE FROM commander_home_groups');
test('a quiet listing is asked once, waits fourteen days, and is hidden only then', () => {
  clean();
  const host = person();
  const g = group(host, { days: 59 });
  sweep();
  assert.deepEqual(marks(g), { asked: false, hidden: false });
  age(g, 61);
  // The strangers who keep asking to join do not keep it alive.
  member(g, person(), 'pending');
  assert.equal(sweep().warnings_sent, 1, 'the nightly job still passes 35 and 45');
  const asked = notices(host, 'home_group_stale_warning');
  assert.equal(asked[0].title, 'Is Your Game Still Running?');
  assert.equal(sweep().warnings_sent, 0);
  sql(`UPDATE commander_home_groups SET inactivity_warning_sent_at=now()-interval '13 days' WHERE id='${g}'`);
  sweep();
  assert.equal(shown(g), true, 'thirteen days is still time to answer');
  sql(`UPDATE commander_home_groups SET inactivity_warning_sent_at=now()-interval '15 days' WHERE id='${g}'`);
  assert.equal(sweep().hidden_notices_sent, 1);
  assert.deepEqual([shown(g), sql(`SELECT is_active FROM commander_home_groups WHERE id='${g}'`), notices(host, 'home_group_stale_warning').length], [false, 't', 1]);
  assert.equal(JSON.parse(as(host, `SELECT hg_board('${g}')`)).canReserve, true, 'the group itself still works');

  // One tap brings it back, and only by somebody who runs it.
  refused(() => as(person(), `SELECT hg_keep_listing('${g}',true)`), 'NOT_GROUP_STAFF');
  assert.deepEqual((({ hidden, listed }) => ({ hidden, listed }))(JSON.parse(as(host, `SELECT hg_keep_listing('${g}')`))), { hidden: true, listed: false });
  assert.equal(JSON.parse(as(host, `SELECT hg_keep_listing('${g}',true)`)).listed, true);
  assert.equal(shown(g), true);
  sweep();
  assert.deepEqual(marks(g), { asked: false, hidden: false }, 'the answer counts as activity');
});

test('no question delivered, no hiding: a switched-off notice, a failed one and a host who paid to stay', () => {
  clean();
  const host = person(), other = person(), paid = person();
  const g = group(host, { days: 200 }), b = group(other, { days: 200 }), p = group(paid, { days: 200 });
  const secret = group(person(), { days: 200, private: true });
  sql(`INSERT INTO notification_preferences(user_id,push_type_prefs) VALUES('${host}','{"home_group_request":false}');
    UPDATE commander_home_groups SET visibility_override_until=now()+interval '1 year' WHERE id='${p}';
    CREATE FUNCTION public.t_drop() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.user_id='${other}' THEN RETURN NULL; END IF; RETURN NEW; END $$;
    CREATE TRIGGER t_drop BEFORE INSERT ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.t_drop()`);
  const result = sweep();
  assert.deepEqual([result.warnings_sent, result.hidden_notices_sent], [0, 0]);
  for (const x of [g, b, p]) assert.deepEqual([marks(x), shown(x)], [{ asked: false, hidden: false }, true]);
  assert.deepEqual(marks(secret), { asked: false, hidden: false });
  sql('DROP FUNCTION public.t_drop() CASCADE');
});

test('what counts as a running game: one ahead, one really played, or the host doing something', () => {
  clean();
  const host = person(), ana = person();
  const make = () => { const g = group(host, { days: 200 }); return g; };
  const ahead = make(); game(ahead, host, 72, { made: 100 });
  const played = make(); reply(game(played, host, -24 * 20, { status: 'completed', made: 100 }), host, 'yes', true);
  const posted = make(); sql(`INSERT INTO commander_home_posts(group_id,author_id,content,created_at) VALUES('${posted}','${host}','New chairs',now()-interval '5 days')`);
  const edited = make(); sql(`INSERT INTO commander_home_audit_log(group_id,actor_id,target_type,action,created_at) VALUES('${edited}','${host}','group','updated',now()-interval '5 days')`);
  // Not signs of life: the clock closing a game nobody recorded, a stranger's
  // post, and nights the calendar wrote from the typical day.
  const clock = make(); game(clock, host, -24 * 20, { status: 'completed', made: 100 });
  const chatter = make(); sql(`INSERT INTO commander_home_posts(group_id,author_id,content) VALUES('${chatter}','${ana}','Is This Still On?')`);
  const text = make();
  const auto = game(text, host, 72);
  sql(`INSERT INTO commander_home_audit_log(group_id,target_type,target_id,action) VALUES('${text}','game','${auto}','auto_generated')`);
  sweep();
  assert.deepEqual([ahead, played, posted, edited].map((g) => marks(g).asked), [false, false, false, false]);
  assert.deepEqual([clock, chatter, text].map((g) => marks(g).asked), [true, true, true]);
  member(text, ana); reply(auto, ana);
  sweep();
  assert.equal(marks(text).asked, false, 'a player who said yes makes a calendar night real');
});

test('a new game relists at once, and one the calendar wrote does not', () => {
  clean();
  const host = person();
  const g = group(host, { days: 200 });
  const hide = () => sql(`UPDATE commander_home_groups SET inactivity_warning_sent_at=now()-interval '20 days', inactivity_hidden_sent_at=now()-interval '1 day' WHERE id='${g}'`);
  hide();
  const e = next();
  sql(`BEGIN; INSERT INTO commander_home_games(id,group_id,host_id,game_type,format,scheduled_date,start_time,status) VALUES('${e}','${g}','${host}','nlhe','cash',current_date+5,'19:00','scheduled');
    INSERT INTO commander_home_audit_log(group_id,target_type,target_id,action) VALUES('${g}','game','${e}','auto_generated'); COMMIT`);
  assert.equal(marks(g).hidden, true);
  game(g, host, 100);
  assert.deepEqual(marks(g), { asked: false, hidden: false });
  hide();
  as(host, `SELECT hg_set_group_active('${g}',false)`); as(host, `SELECT hg_set_group_active('${g}',true)`);
  assert.deepEqual(marks(g), { asked: false, hidden: false }, 'reopening the group relists it too');
});

test('every public read leaves a hidden group out and keeps a quiet one that was never asked', () => {
  clean();
  const host = person(), eve = person();
  const g = group(host, { days: 200, name: 'Zebra Room', lat: 41.72, lng: -87.75 });
  sql(`UPDATE commander_home_groups SET profile_photo_url='x', search_vector=to_tsvector('english','Zebra Room'), location_geog=point(-87.75,41.72) WHERE id='${g}';
    INSERT INTO social_pages(owner_id,page_type,name,linked_entity_type,linked_entity_id,is_public,slug) VALUES('${host}','home_game','Zebra Room','home_group','${g}',true,'zebra')`);
  const e = game(g, host, 30);
  sql(`UPDATE commander_home_games SET format='tournament', starting_stack=5000 WHERE id='${e}'`);
  const day = `(SELECT scheduled_date FROM commander_home_games WHERE id='${e}')`;
  const reads = {
    search: `SELECT count(*) FROM search_home_groups('Zebra') WHERE group_id='${g}'`,
    search2: `SELECT count(*) FROM search_home_groups_v2('Zebra') WHERE group_id='${g}'`,
    poker: `SELECT count(*) FROM search_poker_unified('Zebra') WHERE entity_id='${g}'`,
    entities: `SELECT search_unified_entities('Zebra')->>'total'`,
    facets: `SELECT (get_home_groups_facets()->>'total_discoverable')`,
    trending: `SELECT count(*) FROM get_trending_home_groups() WHERE group_id='${g}'`,
    profile: `SELECT count(*) FROM fn_list_user_public_home_groups('${host}')`,
    day: `SELECT count(*) FROM get_home_game_tournaments_for_date(${day})`,
    status: `SELECT is_currently_visible::int FROM get_home_group_visibility_status('${g}')`,
  };
  const night = () => Object.keys(JSON.parse(as(eve, `SELECT hg_night_directory(ARRAY['${g}']::uuid[])`))).length;
  const listed = () => Object.fromEntries(Object.entries(reads).map(([name, q]) => [name, Number(sql(q))]));
  const recommended = () => Number(as(eve, `SELECT count(*) FROM get_recommended_home_groups('${eve}')`, 'service_role'));
  const events = () => JSON.parse(as(eve, `SELECT rpc_hg_list_public_tournaments('${g}')`)).length;
  assert.deepEqual([...new Set(Object.values(listed()))], [1], JSON.stringify(listed()));
  assert.deepEqual([night(), recommended(), events()], [1, 1, 1]);
  sql(`UPDATE commander_home_groups SET inactivity_hidden_sent_at=now(), last_activity_at=now() WHERE id='${g}'`);
  assert.deepEqual([...new Set(Object.values(listed()))], [0], JSON.stringify(listed()));
  assert.deepEqual([night(), recommended(), events()], [0, 0, 0]);
  assert.equal(JSON.parse(as(host, `SELECT rpc_hg_list_public_tournaments('${g}')`)).length, 1, 'the owner still sees their own');
  // The visitor's own role can run the rule.
  assert.equal(as('', `SELECT count(*) FROM get_home_groups_facets()`, 'anon'), '1');
});
test('a missing check-in is a no-show only when the host was checking players in', () => {
  clean();
  const host = person(), ana = person(), bo = person(), cy = person();
  const g = group(host, { days: 5 });
  for (const u of [ana, bo, cy]) member(g, u);
  sql(`UPDATE commander_home_groups SET auto_ban_after_flakes=1 WHERE id='${g}'`);
  const missed = (e) => sql(`SELECT count(*) FROM commander_home_rsvps WHERE game_id='${e}' AND flaked`);
  const finish = (e) => as(host, `SELECT complete_home_game('${e}','${host}')`);
  const reliability = () => JSON.parse(as(host, `SELECT hg_member_reliability('${g}')`)).members;
  // Nobody at the door; then one player taps for himself. Neither is a roll.
  for (const tapped of [false, true]) {
    const e = game(g, host, -3);
    for (const u of [host, ana, bo]) reply(e, u);
    reply(e, cy, 'yes', tapped);
    finish(e);
    assert.equal(missed(e), '0');
  }
  const late = game(g, host, -60);
  reply(late, ana);
  sql('SELECT fn_home_game_auto_complete()');
  assert.equal(sql(`SELECT status FROM commander_home_games WHERE id='${late}'`), 'completed');
  assert.equal(missed(late), '0', 'the clock finishing a game accuses nobody');
  assert.equal(status(g, ana), 'approved');
  assert.deepEqual(reliability().map((m) => [m.user_id, m.attended, m.no_shows]), [[cy, 1, 0]], 'nothing recorded, nothing said');
  // The host checked one player in, so the one who never came is a no-show; the host is not.
  const e = game(g, host, -3);
  for (const u of [host, ana, bo]) reply(e, u);
  sql(`UPDATE commander_home_rsvps SET checked_in_at=now(), checked_in_by='${host}' WHERE game_id='${e}' AND user_id='${bo}'`);
  finish(e);
  assert.equal(sql(`SELECT string_agg(user_id::text,',') FROM commander_home_rsvps WHERE game_id='${e}' AND flaked`), ana);
  assert.equal(status(g, ana), 'banned', "the group's own rule still works on a real no-show");
  assert.equal(status(g, bo), 'approved');
});
});
