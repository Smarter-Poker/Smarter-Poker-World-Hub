// REGRESSION (2026-12-18): no account created since 2026-04-27 could join a
// Home Game, claim a seat or RSVP. The older onboarding gate
// (fn_hg_require_onboarded_on_write) refused with ONBOARDING_REQUIRED unless
// profiles.home_games_onboarded_at was set, and only the retired welcome flow
// ever set it. Found by the first signed-in production check. Club Arena
// #13644 (20261218035500) lets a current Home Game terms or age acceptance
// satisfy it. This installs that exact file on PostgreSQL 17 against
// production's own pre-image and proves who is let through and who is not.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { scratchRoot, postgresEnv } from './helpers/postgres-scratch.mjs';

const root = resolve(import.meta.dirname, '..');
const preimage = join(root, '__tests__/fixtures/home-game-onboarding-gate-preimage.sql');
const migration = join(root, 'supabase/migrations/20261218035500_home_game_terms_satisfy_the_onboarding_gate.sql');
function tool(name) {
  return [process.env.PG17_BINDIR && join(process.env.PG17_BINDIR, name),
    join('/opt/homebrew/opt/postgresql@17/bin', name), join('/usr/lib/postgresql/17/bin', name)].filter(Boolean).find(existsSync);
}
async function portNumber() {
  const server = net.createServer();
  await new Promise((done, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', done); });
  const port = server.address().port;
  await new Promise((done) => server.close(done));
  return port;
}

test('a current terms or age acceptance satisfies the onboarding gate; nothing else new does', async () => {
  const base = process.env.HOME_GAMES_OWNER_POSTGRES_ROOT || scratchRoot();
  assert.ok(base && existsSync(base) && tool('initdb') && tool('pg_ctl') && tool('psql'), 'Required PostgreSQL tools/root must exist; no skipped proof');
  const scratch = mkdtempSync(join(base, 'run-')); const data = join(scratch, 'data');
  const port = await portNumber(); let started = false;
  const args = ['-h','127.0.0.1','-p',String(port),'-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-Atq'];
  const query = (sql) => execFileSync(tool('psql'), [...args,'-c',sql], { encoding:'utf8', stdio:['ignore','pipe','pipe'] }).trim();
  const file = (path) => execFileSync(tool('psql'), [...args,'-f',path], { encoding:'utf8', stdio:['ignore','pipe','pipe'] });
  const fails = (sql) => { try { query(sql); return null; } catch (e) { return String(e.stderr || e.message); } };
  const as = (uid, role = 'authenticated') => `SELECT set_config('request.jwt.claim.sub','${uid}',false), set_config('request.jwt.claim.role','${role}',false);`;
  const follow = (uid) => `${as(uid)} INSERT INTO public.commander_home_group_follows VALUES (gen_random_uuid(), '${uid}');`;
  try {
    execFileSync(tool('initdb'), ['-D',data,'-U','postgres','-A','trust','--no-locale','--encoding=UTF8'], {stdio:'ignore'});
    execFileSync(tool('pg_ctl'), ['-D',data,'-l',join(scratch,'postgres.log'),'-o',`-F -p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`,'-w','start'], {stdio:'ignore',env:postgresEnv()}); started=true;
    query(`CREATE ROLE authenticated NOLOGIN; CREATE ROLE anon NOLOGIN; CREATE ROLE service_role NOLOGIN;
      CREATE SCHEMA auth; CREATE SCHEMA smarter_private;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.role',true),'')$$;
      CREATE TABLE public.profiles(id uuid PRIMARY KEY, home_games_onboarded_at timestamptz);
      CREATE TABLE public.hg_terms_acceptance(user_id uuid, kind text, version int, accepted_at timestamptz);
      CREATE FUNCTION smarter_private.hg_terms_version(p_kind text) RETURNS integer LANGUAGE sql IMMUTABLE SET search_path TO 'pg_catalog' AS $$ SELECT CASE p_kind WHEN 'host' THEN 1 WHEN 'player_age' THEN 1 END $$;
      CREATE TABLE public.commander_home_group_follows(group_id uuid, user_id uuid);`);
    file(preimage);
    assert.equal(query(`SELECT md5(pg_get_functiondef('public.fn_hg_require_onboarded_on_write()'::regprocedure))`), '81ba1c9f7404ff990e28aeacfc35abf3', 'the fixture is production pre-image');
    query(`CREATE TRIGGER trg_hg_require_onboarded BEFORE INSERT ON public.commander_home_group_follows FOR EACH ROW EXECUTE FUNCTION public.fn_hg_require_onboarded_on_write()`);
    const fresh = '11111111-1111-4111-8111-111111111111';
    query(`INSERT INTO public.hg_terms_acceptance VALUES ('${fresh}','player_age',1,now())`);
    assert.match(fails(follow(fresh)) || '', /ONBOARDING_REQUIRED/, 'before the fix an age-confirmed new account is refused (the production defect)');

    file(migration);
    assert.equal(query(`SELECT md5(pg_get_functiondef('public.fn_hg_require_onboarded_on_write()'::regprocedure))`), '5f531115981144d727cb2fb90796e230');
    assert.equal(fails(follow(fresh)), null, 'a current age confirmation satisfies the gate');
    const host = '22222222-2222-4222-8222-222222222222';
    query(`INSERT INTO public.hg_terms_acceptance VALUES ('${host}','host',1,now())`);
    assert.equal(fails(follow(host)), null, 'current host terms satisfy the gate');
    const stale = '33333333-3333-4333-8333-333333333333';
    query(`INSERT INTO public.hg_terms_acceptance VALUES ('${stale}','player_age',0,now())`);
    assert.match(fails(follow(stale)) || '', /ONBOARDING_REQUIRED/, 'an outdated acceptance does not');
    const nobody = '44444444-4444-4444-8444-444444444444';
    assert.match(fails(follow(nobody)) || '', /ONBOARDING_REQUIRED/, 'an account with neither is still refused');
    const old = '55555555-5555-4555-8555-555555555555';
    query(`INSERT INTO public.profiles VALUES ('${old}', now() - interval '200 days')`);
    assert.equal(fails(follow(old)), null, 'an onboarded account stays onboarded');
    assert.equal(fails(`${as(nobody, 'service_role')} INSERT INTO public.commander_home_group_follows VALUES (gen_random_uuid(), '${nobody}')`), null, 'the service role is not gated');
    assert.equal(fails(`${as(nobody)} INSERT INTO public.commander_home_group_follows VALUES (gen_random_uuid(), '${fresh}')`), null, 'a write naming someone else is not this gate');
  } finally {
    if (started) execFileSync(tool('pg_ctl'), ['-D',data,'-m','fast','-w','stop'], {stdio:'ignore'});
    rmSync(scratch, { recursive: true, force: true });
  }
});
