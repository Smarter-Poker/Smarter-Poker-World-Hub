// Who is invited to host, on production's own functions (PostgreSQL 17,
// 2026-12-31): an unfinished setup, a group its own host closed, or three games
// played. Never a host staff closed, a banned account, a switched-off notice, a
// night hour or a test account, and nobody waits behind members who cannot be told.
//
// Why it broke: the installed run took two hundred members by id before asking
// the hour and the switch, so the same two hundred could hold it up for good.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import { after, before, beforeEach, describe, test } from 'node:test';
import { scratchRoot, postgresEnv } from './helpers/postgres-scratch.mjs';

const root = resolve(import.meta.dirname, '..');
const dirOf = join(root, 'supabase/migrations');
const mig = (end) => join(dirOf, readdirSync(dirOf).find((f) => f.endsWith(end)));
const fx = (f) => join(root, '__tests__/fixtures', f);
const FILE = mig('_home_game_invites_members_who_showed_a_sign.sql');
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
// About two in the afternoon, and about two in the morning, whenever this runs.
const zoneAt = (hour) => { const h = ((hour - new Date().getUTCHours() + 36) % 24) - 12; return `Etc/GMT${h > 0 ? '-' : '+'}${Math.abs(h)}`; };
const DAY = zoneAt(14), NIGHT = zoneAt(2);

function person({ email, marked } = {}) {
  const u = next();
  sql(`INSERT INTO auth.users(id,email,raw_app_meta_data) VALUES('${u}','${email || `${u}@example.com`}','${marked ? '{"home_games_qualification_fixture":true}' : '{}'}')`);
  return u;
}
function draft(u, { days = 5, name = 'My Game', step = 2, zone = DAY } = {}) {
  sql(`INSERT INTO hg_setup_drafts(owner,draft,updated_at) VALUES('${u}','${JSON.stringify({ step, fields: { name, timezone: zone } })}',now()-interval '${days} days')`);
  return u;
}
function group(owner, { zone = DAY, settings = '{}', days = 200 } = {}) {
  const g = next();
  sql(`INSERT INTO commander_home_groups(id,name,owner_id,city,state,timezone,is_private,is_active,created_at,last_activity_at,invite_code,club_code,settings)
    VALUES('${g}','Room','${owner}','Oak Lawn','IL','${zone}',true,true,now()-interval '${days} days',now()-interval '${days} days','I${serial}','C${serial}','${settings}');
    INSERT INTO commander_home_members(group_id,user_id,role,status) VALUES('${g}','${owner}','owner','approved')`);
  return g;
}
// The manage page's own call, then moved back in time.
const age = (g, days) => sql(`UPDATE commander_home_audit_log SET created_at=now()-interval '${days} days' WHERE group_id='${g}' AND created_at > now()-interval '1 hour'`);
const close = (g, owner, days) => { as(owner, `SELECT hg_set_group_active('${g}',false)`); age(g, days); };
const open = (g, owner, days) => { as(owner, `SELECT hg_set_group_active('${g}',true)`); age(g, days); };
const staffClose = (g, days) => { as('', `SELECT hg_set_group_active('${g}',false)`, 'service_role'); age(g, days); };
function regular(u, { games = 3, g, zone = DAY } = {}) {
  const host = person(); const room = g || group(host, { zone });
  sql(`INSERT INTO commander_home_members(group_id,user_id,role,status) VALUES('${room}','${u}','member','approved')`);
  for (let i = 1; i <= games; i += 1) {
    const e = next();
    sql(`INSERT INTO commander_home_games(id,group_id,host_id,title,game_type,format,scheduled_date,start_time,status,timezone) VALUES('${e}','${room}','${host}','N','nlhe','cash',current_date-${10 * i + (serial % 7)},'19:00','completed','${zone}');
      INSERT INTO commander_home_rsvps(game_id,user_id,response,checked_in_at,checked_in_by) VALUES('${e}','${u}','yes',now()-interval '${10 * i} days','${host}')`);
  }
  return u;
}
const send = () => Number(sql('SELECT hg_send_host_invites()'));
const got = (u) => JSON.parse(sql(`SELECT coalesce(jsonb_agg(jsonb_build_array(title,link)),'[]') FROM notifications WHERE user_id='${u}' AND type='home_host_invite'`));
const FINISH = ['Finish Setting Up Your Game', '/hub/my-poker-nights#host-your-own'];
const PLAY = ['Ready To Host Your Own Game?', '/hub/my-poker-nights#host-your-own'];
const again = (g) => ['Ready To Host Again?', `/hub/commander/home-games/${g}/manage`];

describe('home game host invitations on PostgreSQL 17', () => {
before(async () => {
  assert.ok(tool('initdb'), 'PostgreSQL 17 is required');
  dir = mkdtempSync(join(scratchRoot(), 'hg-invites-'));
  port = await new Promise((done, reject) => { const s = net.createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => done(p)); }); });
  env = postgresEnv();
  execFileSync(tool('initdb'), ['-D', join(dir, 'data'), '-U', 'postgres', '-A', 'trust', '--no-locale', '-E', 'UTF8'], { env, stdio: 'pipe' });
  execFileSync(tool('pg_ctl'), ['-D', join(dir, 'data'), '-w', '-o', `-F -p ${port} -h 127.0.0.1 -k ${dir}`, '-l', join(dir, 'log'), 'start'], { env, stdio: 'pipe' });
  for (const f of [fx('home-game-host-loop-installed.sql'), mig('_home_game_host_loop.sql'), fx('home-game-no-show-installed.sql'), mig('_home_game_no_show_needs_a_roll.sql'),
    fx('home-game-daily-summary-installed.sql'), mig('_home_game_host_figures.sql'), mig('_home_game_setup_drafts_schema.sql'), fx('home-game-host-invites-installed.sql')]) run(['-f', f]);
  assert.equal(sql(`SELECT md5(pg_get_functiondef('public.hg_send_host_invites()'::regprocedure))`), '7b73357f238dc6312913733d7f382698', 'the production body');
  const waiting = draft(person());
  assert.equal(send(), 0, 'what was wrong: a started setup was no sign');
  run(['-f', FILE]);
  assert.equal(sql('SELECT count(*) FROM notifications'), '0', 'installing invites nobody');
  assert.equal(send(), 1); assert.deepEqual(got(waiting), [FINISH]);
  assert.throws(() => run(['-f', FILE]), /HOME_GAMES_PREIMAGE_CHANGED/);
}, { timeout: 120000 });
after(() => {
  try { execFileSync(tool('pg_ctl'), ['-D', join(dir, 'data'), '-m', 'immediate', 'stop'], { env, stdio: 'pipe' }); } finally { rmSync(dir, { recursive: true, force: true }); }
});
describe('host invitations', () => {
beforeEach(() => sql(`DELETE FROM notifications; DELETE FROM hg_host_notices; DELETE FROM hg_setup_drafts; DELETE FROM commander_home_rsvps; DELETE FROM commander_home_games;
  DELETE FROM commander_home_audit_log; DELETE FROM commander_home_members; DELETE FROM commander_home_groups; DELETE FROM notification_preferences`));

test('each sign has its own words, the strongest is used, and it is one invitation ever', () => {
  const a = draft(person()), b = person(), c = regular(person()), all = person();
  const gb = group(b); close(gb, b, 40);
  const ga = group(all); close(ga, all, 40); draft(all);
  assert.equal(send(), 4);
  assert.deepEqual([got(a), got(b), got(c), got(all)], [[FINISH], [again(gb)], [PLAY], [FINISH]]);
  assert.equal(send(), 0);
  sql(`DELETE FROM hg_setup_drafts; UPDATE hg_host_notices SET sent_at=now()-interval '400 days'`);
  assert.equal(send(), 0, 'another sign a year later is not another invitation');
  const put = draft(person()); as(put, 'SELECT hg_host_invite(true)');
  assert.equal(send(), 0, 'a card put away is an answer');
});

test('a setup counts from three days to sixty, and only when something was set up', () => {
  const none = [draft(person(), { days: 2.9 }), draft(person(), { days: 61 }), draft(person(), { name: ' ', step: 1 }), regular(person(), { games: 2 })];
  const past = draft(person(), { name: '', step: 3 }), named = draft(person(), { step: 1 });
  const busy = draft(person()); group(busy);
  assert.equal(send(), 2);
  assert.equal(got(past).length + got(named).length, 2);
  for (const u of [...none, busy]) assert.deepEqual(got(u), []);
});

test('a group its host closed is asked about from thirty days to a year, counted from the closing', () => {
  const early = person(), late = person(), back = person(), two = person();
  close(group(early), early, 29); // quiet for two hundred days, closed last month
  close(group(late), late, 366);
  const g = group(back); close(g, back, 90); open(g, back, 60);
  close(group(two), two, 50); group(two);
  assert.equal(send(), 0);
  close(g, back, 45);
  assert.equal(send(), 1); assert.deepEqual(got(back), [again(g)]);
});

test('a host whose group staff, a moderator or a merge closed is never invited, by any sign', () => {
  const closedBy = {
    staff: (g) => staffClose(g, 40),
    'staff after the host': (g, u) => { close(g, u, 90); open(g, u, 80); staffClose(g, 40); },
    'a moderator': (g, u) => { close(g, u, 40); sql(`INSERT INTO commander_home_audit_log(group_id,actor_id,target_type,target_id,action) VALUES('${g}','${next()}','group','${g}','moderation.hide_content')`); },
    'a merge': (g, u) => { close(g, u, 40); sql(`INSERT INTO commander_home_audit_log(group_id,target_type,target_id,action) VALUES('${next()}','group','${g}','group.duplicate_merged')`); },
    'nobody recorded': (g) => sql(`UPDATE commander_home_groups SET is_active=false WHERE id='${g}'`),
    'a co-host': (g, u) => { close(g, u, 40); sql(`UPDATE commander_home_audit_log SET actor_id='${next()}' WHERE group_id='${g}'`); },
  };
  for (const [who, how] of Object.entries(closedBy)) {
    const u = person(); how(group(u), u);
    const v = draft(person()); how(group(v), v);
    assert.equal(send(), 0, who);
    assert.deepEqual([got(u), got(v)], [[], []], who);
  }
  // A dismissed report and a warning did not close anything.
  const w = person(), g = group(w); close(g, w, 40);
  sql(`INSERT INTO commander_home_audit_log(group_id,target_type,target_id,action) VALUES('${g}','group','${g}','moderation.dismiss'),('${g}','group','${g}','moderation.warn_author')`);
  assert.equal(send(), 1);
});

test('a banned, deleted, underage or test account is never invited', () => {
  const refuse = {
    banned: (u) => sql(`UPDATE auth.users SET banned_until=now()+interval '1 year' WHERE id='${u}'`),
    'banned by email': (u) => sql(`UPDATE auth.users SET email='B.ad+x@gmail.com' WHERE id='${u}'; INSERT INTO banned_signup_emails(email_key) VALUES('bad@gmail.com')`),
    'banned by account': (u) => sql(`INSERT INTO banned_signup_emails(email_key,banned_profile_id) VALUES('other','${u}')`),
    deleted: (u) => sql(`UPDATE auth.users SET deleted_at=now() WHERE id='${u}'`),
    'deleted profile': (u) => sql(`INSERT INTO profiles(id,status) VALUES('${u}','deleted')`),
    'under review': (u) => sql(`INSERT INTO hg_age_flags(user_id) VALUES('${u}')`),
    underage: (u) => sql(`INSERT INTO hg_age_flags(user_id,reviewed_at,outcome) VALUES('${u}',now(),'confirmed')`),
    'banned author': (u) => sql(`INSERT INTO commander_home_content_reports(reporter_id,reported_type,reported_id,reason_category,status,content_author_id,action_taken) VALUES('${next()}','post','${next()}','spam','actioned','${u}','ban_author')`),
    'cert account': (u) => sql(`INSERT INTO ca_cert_accounts VALUES('${u}',true)`),
  };
  for (const [why, how] of Object.entries(refuse)) {
    const a = draft(person()), b = person(), c = regular(person());
    close(group(b), b, 40);
    for (const u of [a, b, c]) how(u);
    assert.equal(send(), 0, why);
    sql('DELETE FROM banned_signup_emails; DELETE FROM hg_setup_drafts; DELETE FROM commander_home_rsvps; DELETE FROM commander_home_groups');
  }
  draft(person({ marked: true })); draft(person({ email: 'x@probe.smarter.poker' }));
  const host = person({ marked: true }), qa = group(host, { settings: '{"qualification_fixture":true}' });
  regular(person(), { g: qa });
  close(qa, host, 40);
  assert.equal(send(), 0, 'the release check\'s accounts, group and games');
  // A ban that ended and a flag that was cleared are over.
  const ok = draft(person());
  sql(`UPDATE auth.users SET banned_until=now()-interval '1 day' WHERE id='${ok}'; INSERT INTO hg_age_flags(user_id,reviewed_at,outcome) VALUES('${ok}',now(),'cleared')`);
  assert.equal(send(), 1);
});

test('nobody is told at night or with Hosting Opportunities off, and both can be told later', () => {
  const a = draft(person(), { zone: NIGHT }), b = person(), c = regular(person(), { zone: NIGHT }), off = draft(person()), odd = draft(person(), { zone: 'Mars/Base' });
  close(group(b, { zone: NIGHT }), b, 40);
  sql(`INSERT INTO notification_preferences(user_id,push_type_prefs) VALUES('${off}','{"home_host_tips":false}')`);
  const chicago = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: 'numeric', hourCycle: 'h23' }).format());
  assert.equal(send(), chicago >= 10 && chicago < 20 ? 1 : 0, 'an unknown zone is Chicago time and never stops the run');
  for (const u of [a, b, c, off]) assert.deepEqual(got(u), []);
  sql(`DELETE FROM hg_setup_drafts WHERE owner='${odd}'; DELETE FROM notification_preferences;
    UPDATE hg_setup_drafts SET draft=jsonb_set(draft,'{fields,timezone}','"${DAY}"'); UPDATE commander_home_groups SET timezone='${DAY}'; UPDATE commander_home_games SET timezone='${DAY}'`);
  assert.equal(send(), 4);
});

test('two hundred are told in a run, strongest and longest waiting first, and nobody waits behind members who cannot be told', () => {
  const crowd = (n, from, zone, days) => sql(`INSERT INTO auth.users(id,email) SELECT ('00000000-0000-4000-8000-' || lpad((${from} + i)::text,12,'0'))::uuid, i || '-${from}@example.com' FROM generate_series(1,${n}) i;
    INSERT INTO hg_setup_drafts(owner,draft,updated_at) SELECT ('00000000-0000-4000-8000-' || lpad((${from} + i)::text,12,'0'))::uuid, '{"step":2,"fields":{"name":"G","timezone":"${zone}"}}', now()-interval '${days} days' FROM generate_series(1,${n}) i`);
  // Lower ids than everybody else: asleep, and switched off.
  crowd(210, 100, NIGHT, 50); crowd(210, 400, DAY, 50);
  sql(`INSERT INTO notification_preferences(user_id,push_type_prefs) SELECT owner,'{"home_host_tips":false}' FROM hg_setup_drafts WHERE draft #>> '{fields,timezone}' = '${DAY}'`);
  const third = regular(person());
  crowd(205, 5000, DAY, 10);
  const oldest = draft(person(), { days: 30 });
  assert.equal(send(), 200);
  assert.equal(got(oldest).length, 1, 'the longest waiting, though the highest id');
  assert.deepEqual(got(third), [], 'a weaker sign waits its turn');
  assert.equal(send(), 7, 'the rest go in the next run, past 420 who cannot be told');
  assert.deepEqual(got(third), [PLAY]);
});

test('a notice that was not delivered is not recorded, and the next member still is', () => {
  const a = draft(person(), { days: 9 }), b = draft(person(), { days: 5 });
  sql(`ALTER TABLE notifications ADD CONSTRAINT broken CHECK (user_id <> '${a}') NOT VALID`);
  assert.equal(send(), 1); assert.equal(got(b).length, 1);
  sql('ALTER TABLE notifications DROP CONSTRAINT broken');
  assert.equal(send(), 1); assert.equal(got(a).length, 1);
});

test('the live check canary still passes with these rules, and keeps nothing', () => {
  const host = person({ marked: true }), player = person({ marked: true }), real = draft(person());
  const g = group(host, { settings: '{"qualification_fixture":true}' });
  sql(`INSERT INTO commander_home_members(group_id,user_id,role,status) VALUES('${g}','${player}','member','approved')`);
  assert.deepEqual(JSON.parse(as('', `SELECT hg_host_loop_canary('${host}','${player}','${g}')`, 'service_role')), { ok: true });
  assert.equal(sql('SELECT (SELECT count(*) FROM notifications) + (SELECT count(*) FROM hg_host_notices)'), '0');
  assert.equal(send(), 1); assert.deepEqual(got(real), [FINISH], 'a real member\'s invitation was not spent');
});

test('only the service sends, and nobody reads the rules', () => {
  assert.throws(() => as(person(), 'SELECT hg_send_host_invites()'), (e) => /permission denied/.test(String(e.stderr)));
  assert.equal(sql(`SELECT count(*) FROM pg_proc p CROSS JOIN unnest(ARRAY['anon','authenticated','service_role']) r
    WHERE p.proname IN ('hg_closed_by_owner_at','hg_may_be_invited_to_host') AND has_function_privilege(r, p.oid, 'EXECUTE')`), '0');
});
});
});
