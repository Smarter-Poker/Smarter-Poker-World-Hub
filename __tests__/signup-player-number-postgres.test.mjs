import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import test from 'node:test';
import { makeScratchDir, postgresEnv } from './helpers/postgres-scratch.mjs';

function reserveFreePort() {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}
const root = new URL('../', import.meta.url);
const read = (file) => readFileSync(new URL(file, root), 'utf8');
const bindir = [process.env.PHASE6_POSTGRES_BIN, process.env.PG17_BINDIR, process.env.PG_BINDIR, '/opt/homebrew/opt/postgresql@17/bin', '/usr/lib/postgresql/17/bin', '/usr/lib/postgresql/16/bin'].filter(Boolean).find(p => existsSync(join(p, 'initdb')));
const previous = read('supabase/migrations/20261007220628_welcome_package_earned_by_phone_verification.sql').match(/CREATE OR REPLACE FUNCTION public\.handle_new_user\(\)[\s\S]*?\$function\$;/)[0];
const migration = read('supabase/migrations/20261018134229_signup_auth_uses_canonical_player_number.sql');

test('native signup skips occupied numbers, creates dependent rows, and preserves eligibility under concurrent signups', async () => {
  assert.ok(bindir, 'PostgreSQL binaries are required, never skip this regression');
  const scratch = makeScratchDir('signup-pg-', 'AGENT_TEST_ROOT');
  const port = await reserveFreePort();
  const args = ['-X', '-U', process.env.USER || 'runner', '-h', '127.0.0.1', '-p', String(port), '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-At'];
  const sql = input => execFileSync(join(bindir, 'psql'), args, { input, encoding: 'utf8', stdio: ['pipe','pipe','pipe'] }).trim();
  let started = false;
  try {
    execFileSync(join(bindir, 'initdb'), ['-D', join(scratch, 'data'), '-A', 'trust', '-U', process.env.USER || 'runner', '--no-locale'], { stdio:'pipe' });
    execFileSync(join(bindir, 'pg_ctl'), ['-D', join(scratch, 'data'), '-l', join(scratch, 'server.log'), '-o', `-h 127.0.0.1 -c unix_socket_directories= -p ${port}`, '-w', 'start'], { stdio:'pipe', env: postgresEnv() });
    started = true;
    sql(`CREATE SCHEMA auth;
      CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb DEFAULT '{}');
      CREATE TABLE profiles(id uuid PRIMARY KEY, full_name text, first_name text, last_name text, email text, username text, avatar_url text,
        player_number text UNIQUE, streak_count int, diamonds numeric, diamond_balance numeric, diamond_multiplier numeric, skill_tier text,
        access_tier text, is_vip boolean, vip_tier text, vip_expires_at timestamptz, created_at timestamptz, updated_at timestamptz,
        last_login timestamptz, last_active timestamptz, is_online boolean);
      CREATE TABLE signup_errors(user_id uuid,email text,trigger_name text,error_code text,error_msg text,raw_meta jsonb);
      CREATE TABLE user_diamonds(user_id uuid PRIMARY KEY REFERENCES profiles(id),balance numeric,lifetime_earned numeric);
      CREATE TABLE user_daily_streaks(user_id uuid PRIMARY KEY REFERENCES profiles(id));
      CREATE TABLE wallets(user_id uuid REFERENCES profiles(id),wallet_type text,balance numeric,locked_balance numeric,UNIQUE(user_id,wallet_type));
      CREATE SEQUENCE profiles_player_number_seq START 100;
      CREATE SEQUENCE player_number_seq START 100;
      CREATE FUNCTION is_reserved_username(text) RETURNS boolean LANGUAGE sql AS 'SELECT false';
      INSERT INTO profiles(id,player_number) VALUES ('00000000-0000-0000-0000-000000000001','100');
      ${previous}
      ${read('__tests__/fixtures/signup-allocator-functions.sql')}
      CREATE TRIGGER a_profile AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION handle_new_user();
      CREATE TRIGGER b_diamonds AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION initialize_user_diamonds();
      CREATE TRIGGER c_wallet AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION handle_new_user_v2_create_wallet();`);
    sql("INSERT INTO auth.users(id,email) VALUES ('00000000-0000-0000-0000-000000000002','before@example.invalid');");
    assert.equal(sql('SELECT count(*) FROM signup_errors'), '3', 'before fix: collision plus both FK cascades reproduced');
    assert.equal(sql("SELECT count(*) FROM profiles WHERE id='00000000-0000-0000-0000-000000000002'"), '0');
    sql(migration);
    sql('TRUNCATE signup_errors');
    const insert = n => `INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES ('00000000-0000-0000-0000-${String(n).padStart(12,'0')}','after${n}@example.invalid','{"full_name":"Signup Example","state":"CA"}');`;
    await Promise.all(Array.from({length:12}, (_,i) => new Promise((resolve,reject) => {
      const child = spawn(join(bindir,'psql'), args, { stdio:['pipe','pipe','pipe'] });
      let error=''; child.stderr.on('data', chunk => { error += chunk; });
      child.on('error',reject); child.on('exit', code => code===0 ? resolve() : reject(new Error(error)));
      child.stdin.end(insert(i+3));
    })));
    assert.equal(sql('SELECT count(*) FROM signup_errors'), '0');
    assert.equal(sql('SELECT count(*) FROM user_diamonds'), '12');
    assert.equal(sql('SELECT count(*) FROM wallets'), '12');
    assert.equal(sql("SELECT count(*) FROM profiles WHERE full_name='Signup Example' AND first_name='Signup' AND last_name='Example' AND access_tier='Restricted_Tier' AND is_vip=false AND vip_tier IS NULL AND vip_expires_at IS NULL AND diamonds=0 AND diamond_balance=0"), '12');
    assert.equal(sql('SELECT count(DISTINCT player_number) FROM profiles'), '13');
    assert.throws(() => sql(migration), /preimage changed/, 'replay refuses rather than silently editing another body');
    // Exercise contemporary account creation, including the actual trigger's
    // historical 15-character truncation and its catch-all exception handler.
    sql(`ALTER TABLE profiles ADD COLUMN city text, ADD COLUMN state text, ADD COLUMN country text;
      UPDATE profiles SET username = 'FixturePlayer' || player_number;
      CREATE UNIQUE INDEX idx_profiles_username_lower ON profiles (lower(username));
      CREATE OR REPLACE FUNCTION is_reserved_username(text) RETURNS boolean LANGUAGE sql AS 'SELECT lower($1) = ''admin''';`);
    const locationMigration = read('supabase/migrations/20261022163125_signup_location_reaches_profiles.sql');
    sql(locationMigration.match(/CREATE OR REPLACE FUNCTION public\.handle_new_user\(\)[\s\S]*?\$function\$;/)[0]);
    sql(read('supabase/migrations/20261206203400_keep_selected_signup_alias.sql'));
    const signup = (n, alias, strict) => `INSERT INTO auth.users (id,email,raw_user_meta_data) VALUES
      ('00000000-0000-0000-0000-${String(n).padStart(12, '0')}','alias${n}@example.invalid',
      '${JSON.stringify({ poker_alias: alias, ...(strict ? { signup_exact_alias: true } : {}) })}');`;
    const long = 'RiverPokerPlayer_201';
    assert.equal(long.length, 20);
    sql(signup(31, long, true));
    sql(signup(32, 'RiverPokerPlayer_202', true)); // Identical first 15 characters.
    assert.equal(sql("SELECT username FROM profiles WHERE email='alias31@example.invalid'"), long);
    assert.throws(() => sql(signup(33, long.toUpperCase(), true)), /duplicate key/);
    assert.throws(() => sql(signup(34, 'ADMIN', true)), /Invalid Poker Alias/);
    assert.throws(() => sql(signup(35, 'a', true)), /Invalid Poker Alias/);
    assert.equal(sql("SELECT count(*) FROM auth.users WHERE email IN ('alias33@example.invalid','alias34@example.invalid','alias35@example.invalid')"), '0', 'failed aliases cannot create a partial auth account');
    const contenders = await Promise.all([37, 38].map(n => new Promise((resolve, reject) => {
      const child = spawn(join(bindir, 'psql'), args, { stdio: ['pipe', 'ignore', 'pipe'] });
      let error = '';
      child.stderr.on('data', chunk => { error += chunk; });
      child.on('error', reject);
      child.on('close', code => resolve({ code, error }));
      child.stdin.end(signup(n, n === 37 ? 'Race_Name' : 'rACE_nAME', true));
    })));
    assert.equal(contenders.filter(x => x.code === 0).length, 1, 'only one simultaneous signup can own a handle');
    assert.match(contenders.find(x => x.code !== 0).error, /duplicate key/);
    assert.equal(sql("SELECT count(*) FROM auth.users WHERE email IN ('alias37@example.invalid','alias38@example.invalid')"), '1');
    sql(signup(36, 'AnotherLongExample19', false));
    assert.equal(sql("SELECT length(username) FROM profiles WHERE email='alias36@example.invalid'"), '15', 'other signup clients retain their existing behavior');

    // The official poker alias is independent of the publisher's public URL.
    // Rebuild the live preimage from the sole list addition. Its installed
    // MD5 is checked by the migration itself, including in this fixture.
    const reserve = read('supabase/migrations/20261221142316_reserve_official_donkeyfish_alias.sql');
    const definition = reserve.match(/CREATE OR REPLACE FUNCTION public\.is_reserved_username\([\s\S]*?\$function\$;/)[0];
    const guard = reserve.match(/CREATE OR REPLACE FUNCTION public\.fn_protect_profile_username_and_gate\(\)[\s\S]*?\$function\$;/)[0];
    // Preserve the installed function's original trailing space for the hash pin.
    const originalGuard = guard.replace(/  -- Official alias reservation\.[\s\S]*?  -- Trusted callers/, '  -- Trusted callers')
      .replace('NEW.social_profile_completed = true\n', 'NEW.social_profile_completed = true \n');
    const official = '2d1cd6c3-5700-4af9-a271-d4863fdab20d';
    sql(`ALTER TABLE profiles ADD COLUMN alias text, ADD COLUMN display_name text, ADD COLUMN social_profile_completed boolean, ADD COLUMN phone text;
      DROP FUNCTION is_reserved_username(text);
      ${definition.replace("'donkeyfish','kingfish'", "'kingfish'")}
      INSERT INTO profiles(id,username,alias,display_name)
        VALUES ('${official}', 'smarterpoker', 'SmarterPokerOfficial', 'Smarter.Poker Official');
      ${originalGuard}
      CREATE TRIGGER trg_protect_profile_username_and_gate BEFORE INSERT OR UPDATE ON profiles
        FOR EACH ROW EXECUTE FUNCTION fn_protect_profile_username_and_gate();`);
    assert.equal(sql("SELECT is_reserved_username('DonkeyFish')"), 'f');
    sql("UPDATE profiles SET alias = 'DONKEYFISH' WHERE player_number='100'");
    assert.throws(() => sql(reserve), /already in use/);
    sql("UPDATE profiles SET alias = NULL WHERE player_number='100'");
    sql(reserve);
    assert.equal(sql(`SELECT username,alias,display_name FROM profiles WHERE id='${official}'`),
      'smarterpoker|DonkeyFish|Smarter.Poker Official');
    assert.throws(() => sql(signup(91, 'donkeyFISH', true)), /Invalid Poker Alias/);
    assert.equal(sql("SELECT count(*) FROM auth.users WHERE email='alias91@example.invalid'"), '0');
    for (const col of ['username', 'alias']) {
      assert.throws(() => sql(`UPDATE profiles SET ${col}=' @DONKEYfish ' WHERE player_number='100'`), /Poker Alias Is Reserved/);
      assert.throws(() => sql(`INSERT INTO profiles(id,${col}) VALUES (gen_random_uuid(),'DonkeyFish')`), /Poker Alias Is Reserved/);
    }
    assert.throws(() => sql(`UPDATE profiles SET alias=NULL WHERE id='${official}'`), /Alias Is Locked/);
    sql(`UPDATE profiles SET alias=username WHERE id='${official}'`);
    assert.equal(sql(`SELECT alias FROM profiles WHERE id='${official}'`), 'DonkeyFish');
    sql("UPDATE profiles SET alias='RiverSeat77' WHERE player_number='100'");
    assert.throws(() => sql(reserve), /preimage changed/);
    sql(`DELETE FROM profiles WHERE id='${official}'`);
    assert.throws(() => sql("UPDATE profiles SET alias='DonkeyFish' WHERE player_number='100'"), /Poker Alias Is Reserved/);
  } finally {
    if (started) execFileSync(join(bindir,'pg_ctl'), ['-D',join(scratch,'data'),'-m','immediate','-w','stop'], {stdio:'pipe'});
    rmSync(scratch,{recursive:true,force:true});
  }
});
