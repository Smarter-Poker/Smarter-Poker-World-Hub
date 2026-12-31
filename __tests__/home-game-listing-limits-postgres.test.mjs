// Free listing needs spam limits (2026-12-31), on production's own functions
// (PostgreSQL 17): a verified phone, the installed write quotas, five public
// groups and three new groups a day per account, one public listing per name
// and place, and a copied listing sent to the staff reports.
//
// Why it broke: the installed quota skips service_role, and the create route
// inserts as service_role, so no group made on the site was ever counted.
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { promisify } from 'node:util';
import { trustErrorMessage } from '../src/lib/home-games/trustMessages.mjs';
import { scratchRoot, postgresEnv } from './helpers/postgres-scratch.mjs';

const root = resolve(import.meta.dirname, '..');
const fx = (f) => join(root, '__tests__/fixtures', f);
const mig = (f) => join(root, 'supabase/migrations', f);
const LIMITS = mig('20261231061000_home_game_listing_limits.sql');
const tool = (name) => [process.env.PG17_BINDIR && join(process.env.PG17_BINDIR, name),
  join('/opt/homebrew/opt/postgresql@17/bin', name), join('/usr/lib/postgresql/17/bin', name)].filter(Boolean).find(existsSync);
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
let serial = 1000;
const next = () => id(++serial);
let dir, port, env;
const argv = () => ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-p', String(port), '-U', 'postgres'];
const run = (args, input) => execFileSync(tool('psql'), [...argv(), ...args], { env, input, encoding: 'utf8', stdio: 'pipe', maxBuffer: 32 * 1024 * 1024 }).trim();
const sql = (input) => run([], input);
const claims = (user, role) => `SELECT set_config('request.jwt.claim.sub','${user || ''}',true), set_config('request.jwt.claim.role','${role}',true) \\g /dev/null\n`;
// The site's own writes: the create route holds the service role, the browser the player's.
const site = (body) => sql(`BEGIN; ${claims('', 'service_role')} ${body}; COMMIT;`);
const player = (user, body) => sql(`BEGIN; ${claims(user, 'authenticated')} ${body}; COMMIT;`);
function refused(work, code, detail) {
  assert.throws(work, (error) => {
    assert.match(String(error.stderr), new RegExp(`ERROR:\\s+${code}\\b`));
    if (detail) assert.match(String(error.stderr), new RegExp(`DETAIL:\\s+${detail}\\b`));
    return true;
  });
}
function host({ phone = true } = {}) {
  const u = next();
  sql(`INSERT INTO auth.users(id,email,email_confirmed_at) VALUES('${u}','${u}@example.com',now());
    INSERT INTO public.profiles(id,username,phone_verified) VALUES('${u}','H${serial}',${phone});
    INSERT INTO public.hg_terms_acceptance(user_id,kind,version) VALUES('${u}','host',1)`);
  return u;
}
const insert = (owner, over = {}) => {
  const g = { id: next(), name: `Game ${serial}`, city: 'Oak Lawn', state: 'IL', private: false, ...over };
  return [g.id, `INSERT INTO public.commander_home_groups(id,name,owner_id,city,state,is_private,is_active) VALUES('${g.id}','${g.name}','${owner}','${g.city}','${g.state}',${g.private},true)`];
};
const create = (owner, over) => { const [g, body] = insert(owner, over); site(body); return g; };
const nextDay = (owner) => sql(`UPDATE public.hg_trust_events SET at = at - interval '25 hours' WHERE actor='${owner}'`);
const reports = (g) => JSON.parse(sql(`SELECT coalesce(jsonb_agg(jsonb_build_object('reporter',reporter,'topic',topic,'note',note) ORDER BY created_at),'[]') FROM public.hg_reports WHERE group_id='${g}'`));

describe('home game listing limits on PostgreSQL 17', () => {
before(async () => {
  assert.ok(tool('initdb'), 'PostgreSQL 17 is required');
  dir = mkdtempSync(join(scratchRoot(), 'hg-limits-'));
  port = await new Promise((done, reject) => { const s = net.createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => done(p)); }); });
  env = postgresEnv();
  execFileSync(tool('initdb'), ['-D', join(dir, 'data'), '-U', 'postgres', '-A', 'trust', '--no-locale', '-E', 'UTF8'], { env, stdio: 'pipe' });
  execFileSync(tool('pg_ctl'), ['-D', join(dir, 'data'), '-w', '-o', `-F -p ${port} -h 127.0.0.1 -k ${dir}`, '-l', join(dir, 'log'), 'start'], { env, stdio: 'pipe' });
  sql(`CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;
    CREATE SCHEMA auth; CREATE SCHEMA extensions; CREATE SCHEMA smarter_private;
    CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, raw_app_meta_data jsonb DEFAULT '{}', email_confirmed_at timestamptz, deleted_at timestamptz, banned_until timestamptz);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.role',true),'')$$`);
  for (const f of [fx('home-game-round3-prelude.sql'), mig('20261218015901_home_game_feature_switches_schema.sql'), fx('home-game-round3-switch-functions.sql'),
    mig('20261218041000_home_game_round3_schema.sql'), mig('20261218041100_home_game_round3.sql'), mig('20261218041200_home_game_group_gates_attach.sql'),
    fx('home-game-report-inbox-route.sql'), fx('home-game-report-inbox-installed.sql'), fx('home-game-write-quotas-installed.sql')]) run(['-f', f]);
  for (const [fn, md5] of [['public.fn_hg_enforce_quotas_on_write()', '5f1651d9cb0d1b09e9a4e28138e243be'], ['smarter_private.hg_group_gates()', 'd2e85eaa3ec34a265b506832fddf90de']])
    assert.equal(sql(`SELECT md5(pg_get_functiondef('${fn}'::regprocedure))`), md5, `${fn} is the production body`);
  const staff = host(), support = host();
  sql(`INSERT INTO public.bug_report_routing(recipient_user_id,sender_user_id) VALUES('${staff}','${support}')`);

  // What was wrong: the site's own writes were never counted.
  const eager = host();
  for (let i = 0; i < 21; i += 1) create(eager);
  refused(() => player(eager, insert(eager)[1]), 'GROUP_QUOTA_EXCEEDED');
  const before_ = sql(`SELECT md5(string_agg(to_jsonb(g)::text, '' ORDER BY id)) FROM public.commander_home_groups g`);
  run(['-f', LIMITS]);
  assert.equal(sql(`SELECT md5(string_agg(to_jsonb(g)::text, '' ORDER BY id)) FROM public.commander_home_groups g`), before_, 'installing changes no group');
  // An account already over every limit keeps and edits what it has.
  site(`UPDATE public.commander_home_groups SET name = name || ' Renamed', city = 'Alsip', is_private = false, is_active = true WHERE owner_id='${eager}'`);
  assert.equal(sql(`SELECT count(*) FROM public.commander_home_groups WHERE owner_id='${eager}' AND is_active AND NOT is_private`), '21');
  refused(() => create(eager, { private: true }), 'GROUP_QUOTA_EXCEEDED');
}, { timeout: 120000 });
after(() => {
  try { execFileSync(tool('pg_ctl'), ['-D', join(dir, 'data'), '-m', 'immediate', 'stop'], { env, stdio: 'pipe' }); } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a public group needs a verified phone, whoever writes it; a private one does not', () => {
  const u = host({ phone: false });
  refused(() => create(u), 'HOST_VERIFICATION_REQUIRED');
  const g = create(u, { private: true });
  refused(() => site(`UPDATE public.commander_home_groups SET is_private=false WHERE id='${g}'`), 'HOST_VERIFICATION_REQUIRED');
  sql(`UPDATE public.profiles SET phone_verified=true WHERE id='${u}'`);
  site(`UPDATE public.commander_home_groups SET is_private=false WHERE id='${g}'`);
});

test('the installed quotas hold for a player: twenty groups, fifty links, one hundred games', () => {
  const u = host(), g = create(u);
  sql(`INSERT INTO public.commander_home_groups(name,owner_id,is_private,is_active) SELECT 'P' || n, '${u}', true, true FROM generate_series(1,19) n`);
  refused(() => player(u, insert(u, { private: true })[1]), 'GROUP_QUOTA_EXCEEDED');
  sql(`INSERT INTO public.commander_home_invite_tokens(group_id,created_by,token) SELECT '${g}','${u}','T${serial}-' || n FROM generate_series(1,49) n`);
  const link = (n) => player(u, `INSERT INTO public.commander_home_invite_tokens(group_id,created_by,token) VALUES('${g}','${u}','L${serial}-${n}')`);
  link(1); refused(() => link(2), 'TOKEN_QUOTA_EXCEEDED');
  sql(`INSERT INTO public.commander_home_games(group_id,host_id,scheduled_date,start_time,status) SELECT '${g}','${u}',current_date + n,'20:00','scheduled' FROM generate_series(1,99) n`);
  const game = (n) => player(u, `INSERT INTO public.commander_home_games(group_id,host_id,scheduled_date,start_time,status) VALUES('${g}','${u}',current_date + ${n},'20:00','scheduled')`);
  game(200); refused(() => game(201), 'SCHEDULED_GAMES_QUOTA_EXCEEDED');
});

test('three new groups in a day, by the site or the browser, and deleting one does not give the turn back', () => {
  const u = host();
  const first = create(u, { private: true }); create(u, { private: true });
  player(u, insert(u, { private: true })[1]);
  refused(() => create(u, { private: true }), 'RATE_LIMITED', 'new_group');
  site(`DELETE FROM public.commander_home_groups WHERE id='${first}'`);
  refused(() => player(u, insert(u, { private: true })[1]), 'RATE_LIMITED', 'new_group');
  create(host(), { private: true }); // another account is not held up
  nextDay(u);
  create(u, { private: true });
  // A refused create spends nothing.
  const v = host({ phone: false });
  for (let i = 0; i < 4; i += 1) refused(() => create(v), 'HOST_VERIFICATION_REQUIRED');
  create(v, { private: true });
  // Maintenance with no request role is exempt, as in the installed quota.
  for (let i = 0; i < 4; i += 1) sql(insert(u, { private: true })[1]);
});

test('five public groups; the sixth waits however it becomes public', () => {
  const u = host(), five = [];
  for (let i = 0; i < 5; i += 1) { five.push(create(u)); nextDay(u); }
  refused(() => create(u), 'PUBLIC_LISTING_QUOTA_EXCEEDED');
  const quiet = create(u, { private: true });
  refused(() => player(u, `UPDATE public.commander_home_groups SET is_private=false WHERE id='${quiet}'`), 'PUBLIC_LISTING_QUOTA_EXCEEDED');
  site(`UPDATE public.commander_home_groups SET name='New Name', is_private=false, is_active=true WHERE id='${five[0]}'`); // an edit of a public one
  // Closing one makes room for one, and the closed one cannot slip back.
  site(`UPDATE public.commander_home_groups SET is_active=false WHERE id='${five[0]}'`);
  site(`UPDATE public.commander_home_groups SET is_private=false WHERE id='${quiet}'`);
  refused(() => site(`UPDATE public.commander_home_groups SET is_active=true WHERE id='${five[0]}'`), 'PUBLIC_LISTING_QUOTA_EXCEEDED');
  site(`UPDATE public.commander_home_groups SET is_private=true WHERE id='${quiet}'`);
  site(`UPDATE public.commander_home_groups SET is_active=true WHERE id='${five[0]}'`);
});

test('two requests at the same moment cannot both take the last place', async () => {
  const u = host();
  for (let i = 0; i < 4; i += 1) { create(u); nextDay(u); }
  const work = promisify(execFile);
  const go = () => work(tool('psql'), [...argv(), '-c', `SELECT set_config('request.jwt.claim.role','service_role',true); ${insert(u)[1]}; SELECT pg_sleep(0.3)`], { env });
  const done = await Promise.allSettled([go(), go(), go()]);
  assert.equal(done.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(sql(`SELECT count(*) FROM public.commander_home_groups WHERE owner_id='${u}' AND NOT is_private`), '5');
});

test('one account cannot list the same game twice, however it is typed', () => {
  const u = host();
  const g = create(u, { name: 'The Friday Game', city: 'St. Louis', state: 'MO' });
  const again = { name: ' the friday  game!', city: 'st louis', state: 'mo' };
  refused(() => create(u, again), 'DUPLICATE_LISTING');
  const hidden = create(u, { ...again, private: true });
  refused(() => site(`UPDATE public.commander_home_groups SET is_private=false WHERE id='${hidden}'`), 'DUPLICATE_LISTING');
  create(u, { ...again, city: 'Kansas City' });
  site(`UPDATE public.commander_home_groups SET description='Better words' WHERE id='${g}'`);
  // Names in another alphabet are compared by their letters.
  const v = host();
  create(v, { name: 'Покер', city: 'Chicago' }); create(v, { name: 'Холдем', city: 'Chicago' });
  assert.deepEqual(reports(g), []);
});

test('a copy of another host\'s listing is kept and goes to the staff reports once', () => {
  const real = host(), copier = host();
  const same = { name: 'Lakeview Poker Night', city: 'Chicago' };
  const original = create(real, same);
  sql(`UPDATE public.commander_home_groups SET created_at = now() - interval '9 days' WHERE id='${original}'`);
  const copy = create(copier, { name: 'LAKEVIEW POKER NIGHT', city: 'chicago' });
  assert.equal(sql(`SELECT is_active AND NOT is_private FROM public.commander_home_groups WHERE id='${copy}'`), 't', 'it is still listed');
  const [r] = reports(copy);
  assert.equal(r.reporter, null, 'no player is named as the reporter');
  assert.equal(r.topic, 'misleading');
  assert.match(r.note, /^Automatic Check: .*From A Different Account, Created \d{4}-\d\d-\d\d\. It Is Still Listed\.$/);
  assert.deepEqual(reports(original), []);
  const sent = sql(`SELECT content FROM public.social_messages WHERE content LIKE '%Automatic Check%' ORDER BY created_at DESC LIMIT 1`);
  assert.match(sent, /Reporter: Anonymous User/); assert.ok(!sent.includes(real) && !sent.includes(copier));
  assert.equal(sql(`SELECT count(*) FROM public.bug_report_deliveries WHERE status<>'delivered'`), '0');

  // Answered means answered: hiding and showing it again raises nothing new.
  const flip = () => { site(`UPDATE public.commander_home_groups SET is_private=true WHERE id='${copy}'`); site(`UPDATE public.commander_home_groups SET is_private=false WHERE id='${copy}'`); };
  flip(); assert.equal(reports(copy).length, 1);
  sql(`UPDATE public.hg_reports SET resolved_at=now(), resolved_by='${real}'`);
  flip(); assert.equal(reports(copy).length, 1);
  // The original coming back is not the copy.
  site(`UPDATE public.commander_home_groups SET is_private=true WHERE id='${original}'`); site(`UPDATE public.commander_home_groups SET is_private=false WHERE id='${original}'`);
  assert.deepEqual(reports(original), []);

  // Taking the name later, by an edit, is a copy too, and the edit is kept.
  const sly = create(host(), { name: 'Something Else', city: 'Chicago' });
  assert.deepEqual(reports(sly), []);
  site(`UPDATE public.commander_home_groups SET name='Lakeview Poker Night' WHERE id='${sly}'`);
  assert.equal(reports(sly).length, 1);
  // A private group with the same name is nobody's copy.
  assert.deepEqual(reports(create(host(), { ...same, private: true })), []);
});

test('a listing survives when the staff report cannot be written', () => {
  create(host(), { name: 'Fault Room' });
  sql(`ALTER TABLE public.hg_reports ADD CONSTRAINT broken CHECK (reporter IS NOT NULL) NOT VALID`);
  const g = create(host(), { name: 'Fault Room' });
  sql('ALTER TABLE public.hg_reports DROP CONSTRAINT broken');
  assert.equal(sql(`SELECT count(*) FROM public.commander_home_groups WHERE id='${g}'`), '1');
  assert.deepEqual(reports(g), []);
});

test('every refusal has its own sentence, and nobody can call the new functions', () => {
  const words = ['PUBLIC_LISTING_QUOTA_EXCEEDED', 'DUPLICATE_LISTING', 'GROUP_QUOTA_EXCEEDED'].map((message) => trustErrorMessage({ code: 'P0001', message }));
  words.push(trustErrorMessage({ message: 'RATE_LIMITED', details: 'new_group' }));
  assert.equal(new Set(words).size, 4);
  for (const w of words) assert.match(w, /^(?:[A-Z][A-Za-z']*[.,]? ?)+$/);
  assert.equal(sql(`SELECT count(*) FROM pg_proc p CROSS JOIN unnest(ARRAY['anon','authenticated','service_role']) r
    WHERE p.proname IN ('hg_listing_limits','hg_copied_listing','hg_listing_key') AND has_function_privilege(r, p.oid, 'EXECUTE')`), '0');
});
});
