// Host figures for the daily email, the alert switches the database did not
// know, and the canary the live check runs (2026-12-31), on production's own
// functions (PostgreSQL 17).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { notificationTypePrefKeyMap } from '../src/lib/push/push-prefs.js';
import { scratchRoot, postgresEnv } from './helpers/postgres-scratch.mjs';

const root = resolve(import.meta.dirname, '..');
const fx = (f) => join(root, '__tests__/fixtures', f);
const mig = (f) => join(root, 'supabase/migrations', f);
const FILE = mig('20261231061100_home_game_host_figures_and_alert_switches.sql');
const tool = (name) => [process.env.PG17_BINDIR && join(process.env.PG17_BINDIR, name),
  join('/opt/homebrew/opt/postgresql@17/bin', name), join('/usr/lib/postgresql/17/bin', name)].filter(Boolean).find(existsSync);
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
let serial = 1000;
const next = () => id(++serial);
let dir, port, env;
const run = (args, input) => execFileSync(tool('psql'), ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', ...args],
  { env, input, encoding: 'utf8', stdio: 'pipe', maxBuffer: 32 * 1024 * 1024 }).trim();
const sql = (input) => run([], input);
const json = (input) => JSON.parse(sql(input));
const DAY = '2026-12-30';
const at = (days, clock = '12:00') => `(date '${DAY}' - ${days} + time '${clock}') AT TIME ZONE 'America/Chicago'`;
function person({ email, marked = false } = {}) {
  const u = next();
  sql(`INSERT INTO auth.users(id,email,raw_app_meta_data) VALUES('${u}','${email || `${u}@example.com`}','${marked ? '{"home_games_qualification_fixture":true}' : '{}'}')`);
  return u;
}
function group(owner, { made = 100, isPrivate = true, settings = '{}' } = {}) {
  const g = next();
  sql(`INSERT INTO commander_home_groups(id,name,owner_id,city,state,timezone,is_private,is_active,created_at,last_activity_at,invite_code,club_code,settings)
    VALUES('${g}','Room ${serial}','${owner}','Oak Lawn','IL','America/Chicago',${isPrivate},true,${at(made)},now(),'I${serial}','C${serial}','${settings}');
    INSERT INTO commander_home_members(group_id,user_id,role,status) VALUES('${g}','${owner}','owner','approved')`);
  return g;
}
const accept = (u, days, clock) => sql(`INSERT INTO hg_terms_acceptance(user_id,kind,version,accepted_at) SELECT '${u}','host',coalesce(max(version),0)+1,${at(days, clock)} FROM hg_terms_acceptance WHERE user_id='${u}'`);
// What the settings history trigger writes when a host changes who can see the group.
const show = (g, open, days) => sql(`INSERT INTO commander_home_audit_log(group_id,target_type,target_id,action,metadata,created_at)
  VALUES('${g}','group','${g}','group.settings_changed','{"fields":["is_private"],"before":{"is_private":${open}},"after":{"is_private":${!open}}}',${at(days)}); UPDATE commander_home_groups SET is_private=${!open} WHERE id='${g}'`);
function played(g, owner, days, { status = 'completed', by } = {}) {
  const e = next();
  sql(`INSERT INTO commander_home_games(id,group_id,host_id,title,game_type,format,scheduled_date,start_time,status,timezone) VALUES('${e}','${g}','${owner}','Night','nlhe','cash',date '${DAY}' - ${days},'19:00','${status}','America/Chicago')`);
  if (by) {
    if (by !== owner) sql(`INSERT INTO commander_home_members(group_id,user_id,role,status) SELECT '${g}','${by}','member','approved' WHERE NOT EXISTS (SELECT 1 FROM commander_home_members WHERE group_id='${g}' AND user_id='${by}')`);
    sql(`INSERT INTO commander_home_rsvps(game_id,user_id,response,checked_in_at,checked_in_by) VALUES('${e}','${by}','yes',now(),'${owner}')`);
  }
  return e;
}
const figures = (day = DAY) => json(`SELECT hg_daily_summary('${day}') -> 'hosts'`);

describe('home game host figures on PostgreSQL 17', () => {
before(async () => {
  assert.ok(tool('initdb'), 'PostgreSQL 17 is required');
  dir = mkdtempSync(join(scratchRoot(), 'hg-figures-'));
  port = await new Promise((done, reject) => { const s = net.createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => done(p)); }); });
  env = postgresEnv();
  execFileSync(tool('initdb'), ['-D', join(dir, 'data'), '-U', 'postgres', '-A', 'trust', '--no-locale', '-E', 'UTF8'], { env, stdio: 'pipe' });
  execFileSync(tool('pg_ctl'), ['-D', join(dir, 'data'), '-w', '-o', `-F -p ${port} -h 127.0.0.1 -k ${dir}`, '-l', join(dir, 'log'), 'start'], { env, stdio: 'pipe' });
  for (const f of [fx('home-game-host-loop-installed.sql'), mig('20261231010000_home_game_host_loop.sql'), fx('home-game-no-show-installed.sql'),
    mig('20261231043000_home_game_no_show_needs_a_roll.sql'), fx('home-game-daily-summary-installed.sql')]) run(['-f', f]);
  assert.equal(sql(`SELECT md5(pg_get_functiondef('public.hg_daily_summary(date)'::regprocedure))`), '9741c045c73afdf3b82566035ac199c9', 'the production body');
  assert.equal(sql(`SELECT count(*) FROM unnest(ARRAY['home_game_review_prompt','home_local_demand','home_host_invite']) t WHERE fn_notification_type_pref_key(t) IS NOT NULL`), '0', 'what was wrong');
  run(['-f', FILE]);
  assert.throws(() => run(['-f', FILE]), /already exists/);
}, { timeout: 120000 });
after(() => {
  try { execFileSync(tool('pg_ctl'), ['-D', join(dir, 'data'), '-m', 'immediate', 'stop'], { env, stdio: 'pipe' }); } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the database files every alert under the switch Alert Settings shows, and nothing else moved', () => {
  const map = notificationTypePrefKeyMap();
  for (const type of ['home_game_review', 'home_host_tips', 'home_game_review_prompt', 'home_local_demand', 'home_host_invite'])
    assert.equal(sql(`SELECT fn_notification_type_pref_key('${type}')`), map[type], type);
  const snapshot = JSON.parse(readFileSync(fx('fn-notification-type-pref-key.snapshot.json'), 'utf8')).map;
  assert.deepEqual(json(`SELECT jsonb_object_agg(t, fn_notification_type_pref_key(t)) FROM jsonb_object_keys('${JSON.stringify(snapshot)}') t`), snapshot, 'the checked-in snapshot is this function');
  // A switched-off notice is stored as turned off, as for every other type.
  const u = person();
  sql(`INSERT INTO notification_preferences(user_id,push_type_prefs) VALUES('${u}','{"home_host_tips":false}');
    INSERT INTO notifications(user_id,type,title,message,data) VALUES('${u}','home_local_demand','T','M','{}'),('${u}','home_game_review_prompt','T','M','{}')`);
  assert.deepEqual(json(`SELECT jsonb_object_agg(type, coalesce(data->>'turned_off','no')) FROM notifications WHERE user_id='${u}'`), { home_local_demand: 'true', home_game_review_prompt: 'no' });
});

test('hosts signed up, listings published and first games played, for the day and the seven days', () => {
  assert.deepEqual(figures(), { signedUp: 0, signedUpWeek: 0, published: 0, publishedWeek: 0, firstGames: 0, firstGamesWeek: 0 });
  const ana = person(), bo = person(), cy = person(), old = person(), guest = person();
  accept(ana, 0, '23:59'); accept(bo, 6, '00:00'); accept(old, 7, '23:59'); accept(cy, -1, '00:00');
  accept(old, 0); // agreeing to a newer version is not signing up again
  sql(`INSERT INTO hg_terms_acceptance(user_id,kind,version,accepted_at) VALUES('${guest}','player_age',1,${at(0)})`);
  assert.deepEqual([figures().signedUp, figures().signedUpWeek], [1, 2]);

  group(ana, { made: 0, isPrivate: false });
  group(ana, { made: 0 }); // private: never published
  const opened = group(bo, { made: 90 }); show(opened, false, 3);
  const early = group(cy, { made: 90, isPrivate: false }); show(early, true, 5); show(early, false, 0); // public in September, back today
  const closed = group(bo, { made: 2, isPrivate: false }); show(closed, true, 1); // published, then hidden
  assert.deepEqual([figures().published, figures().publishedWeek], [1, 3]);

  const g = group(ana), h = group(bo), k = group(cy), o = group(old);
  played(g, ana, 0, { by: guest }); played(g, ana, 1, { status: 'cancelled', by: guest });
  played(h, bo, 0); played(h, bo, 1, { by: bo }); // finished on its own; only the host was there
  played(k, cy, 4, { by: guest }); played(k, cy, 0, { by: guest }); // the first was four days ago
  played(o, old, 30, { by: guest }); played(o, old, 0, { by: guest });
  assert.deepEqual([figures().firstGames, figures().firstGamesWeek], [1, 2]);
  // A seat at the table is a record too.
  const e = played(h, bo, 2);
  sql(`INSERT INTO commander_home_seat_reservations(table_id,seat_number,user_id,claimed_by_user_id,status,seated_at,seat_event_id) VALUES(gen_random_uuid(),3,'${guest}','${guest}','released',now(),'${e}')`);
  assert.equal(figures().firstGamesWeek, 3);
  assert.deepEqual(figures('2020-01-01'), { signedUp: 0, signedUpWeek: 0, published: 0, publishedWeek: 0, firstGames: 0, firstGamesWeek: 0 });
});

test('the release check and other test accounts are never hosts', () => {
  const was = figures(), guest = person();
  const cert = person(); sql(`INSERT INTO ca_cert_accounts VALUES('${cert}',true)`);
  for (const u of [person({ marked: true }), person({ email: `x${serial}@probe.smarter.poker` }), cert]) {
    accept(u, 0); played(group(u, { made: 0, isPrivate: false }), u, 0, { by: guest });
  }
  assert.deepEqual(figures(), was);
});

const pair = () => {
  const host = person({ marked: true }), player = person({ marked: true });
  const g = group(host, { settings: '{"qualification_fixture":true}' });
  sql(`INSERT INTO commander_home_members(group_id,user_id,role,status) VALUES('${g}','${player}','member','approved')`);
  return { host, player, g };
};
const canary = (h, p, g) => json(`BEGIN; SELECT set_config('request.jwt.claim.role','service_role',true) \\g /dev/null
SET LOCAL ROLE service_role; SELECT hg_host_loop_canary('${h}','${p}','${g}'); COMMIT;`);
const everything = () => sql(`SELECT md5(string_agg(x, '|')) FROM (
  SELECT to_jsonb(t)::text x FROM notifications t UNION ALL SELECT to_jsonb(t)::text FROM commander_home_games t UNION ALL SELECT to_jsonb(t)::text FROM commander_home_groups t
  UNION ALL SELECT to_jsonb(t)::text FROM commander_home_rsvps t UNION ALL SELECT to_jsonb(t)::text FROM hg_host_notices t UNION ALL SELECT to_jsonb(t)::text FROM commander_home_audit_log t ORDER BY 1) y`);

test('the canary plays the review request, demand alert and host invite and leaves nothing, for real players too', () => {
  const { host, player, g } = pair();
  // A real player whose own request is due: the canary neither sends nor spends it.
  const real = person(), owner = person(); const rg = group(owner);
  sql(`UPDATE commander_home_groups SET timezone='Etc/GMT' WHERE id='${rg}'`);
  played(rg, owner, 0, { by: real });
  const was = everything();
  assert.deepEqual(canary(host, player, g), { ok: true });
  assert.equal(everything(), was);
  assert.deepEqual(canary(host, player, g), { ok: true }, 'and again');
  assert.equal(everything(), was);
});

test('the canary names the step that broke, and still leaves nothing', () => {
  const { host, player, g } = pair();
  for (const [step, type] of [['review', 'home_game_review_prompt'], ['demand', 'home_local_demand'], ['invite', 'home_host_invite']]) {
    sql(`ALTER TABLE notifications ADD CONSTRAINT broken CHECK (type <> '${type}') NOT VALID`);
    const was = everything();
    const got = canary(host, player, g);
    assert.deepEqual([got.ok, got.step], [false, step]);
    assert.equal(everything(), was);
    sql('ALTER TABLE notifications DROP CONSTRAINT broken');
  }
});

test('the canary refuses every account but the release check\'s own, and every caller but the service', () => {
  const { host, player, g } = pair(), real = person(), realGroup = group(real);
  const no = (...a) => assert.throws(() => canary(...a), (e) => /Release check accounts required/.test(String(e.stderr)));
  no(real, player, realGroup); no(host, real, g); no(host, player, realGroup); no(player, host, g);
  sql(`UPDATE commander_home_groups SET is_private=false WHERE id='${g}'`);
  no(host, player, g);
  assert.throws(() => sql(`SET ROLE authenticated; SELECT hg_host_loop_canary('${host}','${player}','${g}')`), (e) => /permission denied/.test(String(e.stderr)));
});
});
