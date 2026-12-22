// Real PostgreSQL, one isolated socket, two competing callers. The fixture
// supplies only the auth/counter state, never runs signup or sends messages.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import test from 'node:test';
import { makeScratchDir, postgresEnv } from './helpers/postgres-scratch.mjs';

const { Client } = createRequire(import.meta.url)('pg');
const migrations = new URL('../supabase/migrations/', import.meta.url);
function migration(suffix) {
  const files = readdirSync(migrations).filter(name => name.endsWith('_' + suffix + '.sql'));
  assert.equal(files.length, 1);
  return readFileSync(new URL(files[0], migrations), 'utf8');
}
// Use the existing production counter fixture without loading unrelated
// financial and messaging helpers or sending welcome messages.
const setup = readFileSync(new URL('../scripts/ci/fixtures/arena-login-setup.sql', import.meta.url), 'utf8');
const counter = setup.match(/CREATE OR REPLACE FUNCTION smarter_private\.record_player_login\([\s\S]+?\$function\$;/)?.[0];
assert.ok(counter, 'Missing login counter fixture');
const fixture = `
  CREATE ROLE anon;
  CREATE ROLE authenticated;
  CREATE ROLE service_role;
  CREATE SCHEMA auth;
  CREATE SCHEMA smarter_private;
  CREATE TABLE auth.users (
    id uuid PRIMARY KEY, created_at timestamptz, last_sign_in_at timestamptz,
    is_anonymous boolean, deleted_at timestamptz
  );
  CREATE TABLE smarter_private.player_login_counts (
    user_id uuid PRIMARY KEY, logins integer NOT NULL, last_sign_in_at timestamptz NOT NULL,
    updated_at timestamptz
  );
  ${counter}
  CREATE FUNCTION smarter_private.on_auth_sign_in() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF NEW.last_sign_in_at IS NOT NULL AND NOT NEW.is_anonymous THEN
      PERFORM smarter_private.record_player_login(NEW.id, NEW.last_sign_in_at,
        CASE WHEN TG_OP='UPDATE' THEN OLD.last_sign_in_at END);
    END IF;
    RETURN NULL;
  END $$;
  CREATE TRIGGER zz_count_player_login_on_signup AFTER INSERT ON auth.users FOR EACH ROW
    WHEN (NEW.last_sign_in_at IS NOT NULL) EXECUTE FUNCTION smarter_private.on_auth_sign_in();
  CREATE TRIGGER zz_count_player_login_on_sign_in AFTER UPDATE OF last_sign_in_at ON auth.users FOR EACH ROW
    WHEN (NEW.last_sign_in_at IS DISTINCT FROM OLD.last_sign_in_at) EXECUTE FUNCTION smarter_private.on_auth_sign_in();
  ALTER DEFAULT PRIVILEGES GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES GRANT ALL ON TABLES TO anon, authenticated, service_role;
`;
test('Hub tutorial admission on PostgreSQL 17', async t => {
  const bin = [process.env.PG17_BINDIR, process.env.PHASE6_POSTGRES_BIN,
    '/opt/homebrew/opt/postgresql@17/bin', '/usr/local/opt/postgresql@17/bin',
    '/usr/lib/postgresql/17/bin'].find(dir => dir && existsSync(join(dir, 'initdb')));
  assert.ok(bin, 'PostgreSQL 17 tools required');
  const run = (tool, args) => execFileSync(join(bin, tool), args, { stdio: 'pipe', env: postgresEnv() });
  const root = makeScratchDir('hubtour-', 'FIRST_HUB_PG_ROOT');
  const data = join(root, 'data');
  const clients = [];
  let started = false;
  try {
    run('initdb', ['-D', data, '-U', 'postgres', '-A', 'trust', '--no-locale', '--encoding=UTF8']);
    run('pg_ctl', ['-D', data, '-w', '-l', join(root, 'log'), '-o',
      "-F -p 5432 -c listen_addresses='' -c unix_socket_directories='" + root + "'", 'start']);
    started = true;
    for (let i = 0; i < 3; i++) {
      const client = new Client({ host: root, port: 5432, user: 'postgres', database: 'postgres' });
      await client.connect();
      clients.push(client);
    }
    const [db, a, b] = clients;
    await db.query(fixture);
    await db.query(migration('hub_tutorial_storage'));
    await db.query(migration('claim_hub_tutorial'));
    await db.query(migration('hub_tutorial_waits_until_seen'));
    const claim = async (client, user, world = 'poker') => (await client.query(
      'SELECT public.claim_hub_tutorial($1,$2) AS admitted', [user, world])).rows[0].admitted;
    const receipts = async user => (await db.query(
      'SELECT world,claimed_at::text,xmin::text FROM public.hub_tutorial_claims WHERE user_id=$1 ORDER BY world',
      [user])).rows;
    const seed = async ({ anonymous = false, age = '1 minute', created = '1 hour', deleted = false } = {}) => {
      const user = randomUUID();
      await db.query(`INSERT INTO auth.users VALUES ($1,statement_timestamp()-$2::interval,
        statement_timestamp()-$3::interval,$4,CASE WHEN $5 THEN statement_timestamp() END)`,
      [user, created, age, anonymous, deleted]);
      return user;
    };
    const signIn = user => db.query('UPDATE auth.users SET last_sign_in_at=statement_timestamp() WHERE id=$1', [user]);

    await t.test('no caller role can alter the cutoff or receipts, and only the service can call', async () => {
      const user = await seed({ created: '0 seconds', age: '0 seconds' });
      for (const role of ['anon', 'authenticated', 'service_role']) {
        await a.query('SET ROLE ' + role);
        if (role !== 'service_role') {
          await assert.rejects(claim(a, user), { code: '42501' });
          await assert.rejects(a.query('SELECT * FROM public.hub_tutorial_claims'), { code: '42501' });
        }
        await assert.rejects(a.query("INSERT INTO public.hub_tutorial_claims (user_id,world) VALUES ($1,'media')", [user]), { code: '42501' });
        await assert.rejects(a.query('DELETE FROM public.hub_tutorial_claims'), { code: '42501' });
        await assert.rejects(a.query('UPDATE public.hub_tutorial_launch SET activated_at=now()'), { code: '42501' });
      }
      assert.deepEqual(await receipts(user), []);
    });
    await a.query('SET ROLE service_role');
    await b.query('SET ROLE service_role');

    await t.test('prelaunch accounts cannot start Poker but get independent first visits', async () => {
      const user = await seed();
      assert.equal(await claim(a, user), false);
      for (const world of ['media', 'training']) {
        const outcomes = await Promise.all([claim(a, user, world), claim(b, user, world)]);
        assert.deepEqual(outcomes.sort(), [false, true]);
        assert.equal(await claim(b, user, world), false);
      }
      assert.deepEqual((await receipts(user)).map(row => row.world), ['media', 'training']);
    });
    // Move only the local fixture cutoff back to model delayed verification.
    await db.query("UPDATE public.hub_tutorial_launch SET activated_at=now()-interval '2 days'");

    await t.test('unknown, deleted, guest, unsigned and invalid requests cannot spend a receipt', async () => {
      for (const user of [null, randomUUID(), await seed({ deleted: true }), await seed({ anonymous: true }),
        await seed({ anonymous: null }), await seed({ age: null }), await seed({ age: '-1 minute' })]) {
        for (const world of ['poker', 'training', 'media']) assert.equal(await claim(a, user, world), false);
        assert.deepEqual(await receipts(user), []);
      }
      const user = await seed();
      for (const world of [null, 'social', 'Poker', '']) assert.equal(await claim(a, user, world), false);
      assert.deepEqual(await receipts(user), []);
    });

    // Regression: login number one and a 30 minute clock used to decide this, so
    // a player who tapped away or came back later never got the tour at all.
    await t.test('a new player keeps the Poker tour until it has been shown once', async () => {
      const late = await seed({ age: '31 minutes' });
      const returning = await seed({ age: '31 minutes' });
      await signIn(returning);
      assert.equal((await db.query('SELECT logins FROM smarter_private.player_login_counts WHERE user_id=$1',
        [returning])).rows[0].logins, 2);
      const uncounted = await seed();
      await db.query('DELETE FROM smarter_private.player_login_counts WHERE user_id=$1', [uncounted]);
      for (const user of [late, returning, uncounted]) {
        assert.equal(await claim(a, user), true);
        await signIn(user);
        assert.equal(await claim(b, user), false);
        assert.equal((await receipts(user)).length, 1);
      }
      // An account from before launch is never interrupted, however it signs in.
      const veteran = await seed({ created: '3 days' });
      await signIn(veteran);
      assert.equal(await claim(a, veteran), false);
      assert.deepEqual(await receipts(veteran), []);
    });

    await t.test('OAuth signup, immediate repeat sign-in, and delayed OTP each get one Poker admission', async () => {
      const instant = await seed({ created: '0 seconds', age: '0 seconds' });
      assert.equal(await claim(a, instant), true);
      const delayed = await seed({ age: null });
      assert.equal(await claim(b, delayed), false);
      await signIn(delayed);
      await signIn(delayed);
      assert.equal(await claim(b, delayed), true);
      await signIn(delayed);
      assert.equal(await claim(a, delayed), false);
      assert.equal((await receipts(delayed)).length, 1);
    });

    await t.test('two devices get one winner and no retry can replay a committed admission', async () => {
      const user = await seed();
      const outcomes = await Promise.all([claim(a, user), claim(b, user)]);
      assert.deepEqual(outcomes.sort(), [false, true]);
      const original = await receipts(user);
      assert.equal(original.length, 1);
      assert.equal(await claim(a, user), false);
      assert.equal(await claim(b, user), false);
      assert.deepEqual(await receipts(user), original);
      assert.equal(await claim(a, await seed()), true);
    });

    await t.test('an abandoned transaction leaves the claim available', async () => {
      const user = await seed();
      await a.query('BEGIN');
      assert.equal(await claim(a, user), true);
      await a.query('ROLLBACK');
      assert.deepEqual(await receipts(user), []);
      assert.equal(await claim(b, user), true);
    });

    await t.test('a sign-in in progress never delays or refuses the tour', async () => {
      const user = await seed();
      await db.query('BEGIN');
      try {
        await db.query('UPDATE smarter_private.player_login_counts SET logins=2 WHERE user_id=$1', [user]);
        await a.query("SET lock_timeout='100ms'");
        assert.equal(await claim(a, user), true);
      } finally {
        await db.query('COMMIT');
        await a.query('RESET lock_timeout');
      }
      assert.equal(await claim(b, user), false);
    });
  } finally {
    await Promise.allSettled(clients.map(client => client.end()));
    if (started) run('pg_ctl', ['-D', data, '-m', 'immediate', '-w', 'stop']);
    rmSync(root, { recursive: true, force: true });
  }
});
