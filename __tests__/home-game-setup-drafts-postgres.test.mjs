// The server-side Home Game setup draft: one row per account, reachable only
// by its owner, with no precise location and no foreign media, 16 KB cap.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { scratchRoot, postgresEnv } from './helpers/postgres-scratch.mjs';

const root = resolve(import.meta.dirname, '..');
const schema = join(root, 'supabase/migrations/20261217183602_home_game_setup_drafts_schema.sql');
const migration = join(root, 'supabase/migrations/20261217183631_home_game_setup_drafts.sql');
const a = '11111111-1111-4111-8111-111111111111';
const b = '22222222-2222-4222-8222-222222222222';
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

test('setup drafts are private to their owner, sanitized and capped on PostgreSQL 17', async () => {
  const base = process.env.HOME_GAMES_OWNER_POSTGRES_ROOT || scratchRoot();
  assert.ok(base && existsSync(base) && tool('initdb') && tool('pg_ctl') && tool('psql'), 'Required PostgreSQL tools/root must exist; no skipped proof');
  const scratch = mkdtempSync(join(base, 'run-')); const data = join(scratch, 'data');
  const port = await portNumber(); let started = false;
  const args = ['-h','127.0.0.1','-p',String(port),'-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-Atq'];
  const query = sql => execFileSync(tool('psql'), [...args,'-c',sql], { encoding:'utf8', stdio:['ignore','pipe','pipe'] }).trim();
  const as = (id, sql) => query(`SET ROLE authenticated; SET request.jwt.claim.sub='${id}'; ${sql}`);
  const save = (id, draft) => JSON.parse(as(id, `SELECT hg_setup_draft_save($j$${JSON.stringify(draft)}$j$::jsonb)`));
  const load = id => { const v = as(id, 'SELECT hg_setup_draft_load()'); return v ? JSON.parse(v) : null; };
  try {
    execFileSync(tool('initdb'), ['-D',data,'-U','postgres','-A','trust','--no-locale','--encoding=UTF8'], {stdio:'ignore'});
    execFileSync(tool('pg_ctl'), ['-D',data,'-l',join(scratch,'postgres.log'),'-o',`-F -p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`,'-w','start'], {stdio:'ignore',env:postgresEnv()}); started=true;
    query(`CREATE ROLE authenticated NOLOGIN; CREATE ROLE anon NOLOGIN; CREATE ROLE service_role NOLOGIN;
      CREATE SCHEMA auth; CREATE SCHEMA extensions; CREATE SCHEMA smarter_private; GRANT USAGE ON SCHEMA public TO authenticated,anon;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      CREATE TABLE auth.users(id uuid PRIMARY KEY); INSERT INTO auth.users VALUES('${a}'),('${b}');`);
    for (const file of [schema, migration]) execFileSync(tool('psql'), [...args,'-f',file], { stdio:['ignore','pipe','pipe'] });

    const own = `https://x.supabase.co/storage/v1/object/public/media/social-pages/${a}/logo.png`;
    const theirs = `https://x.supabase.co/storage/v1/object/public/media/social-pages/${b}/logo.png`;
    const saved = save(a, { step: 4, fields: { name: 'Friday', description: 'Friendly 1/2 game', city: 'Chicago', state: 'IL',
      address: '1 Private Rd', zip_code: '60601', approximate_lat: 41.9, approximate_lng: -87.6, neighborhood: 'Loop',
      profile_photo_url: own, cover_photo_url: theirs,
      tournaments: [{ name: 'Sunday', address: 'Back Room', buy_in: 20 }] } });
    assert.ok(saved.saved_at);
    const draft = load(a);
    assert.equal(draft.step, 4);
    assert.equal(draft.fields.description, 'Friendly 1/2 game');
    assert.equal(draft.fields.city, 'Chicago'); assert.equal(draft.fields.state, 'IL');
    assert.equal(draft.fields.profile_photo_url, own, 'the owner\'s own upload is kept');
    assert.equal(draft.fields.cover_photo_url, undefined, 'another account\'s media is dropped');
    for (const key of ['address', 'zip_code', 'approximate_lat', 'approximate_lng', 'neighborhood']) assert.equal(draft.fields[key], undefined, key);
    assert.deepEqual(draft.fields.tournaments, [{ name: 'Sunday', buy_in: 20 }]);
    assert.doesNotMatch(JSON.stringify(draft), /Private Rd|Back Room|60601/);

    assert.equal(load(b), null, 'another account cannot read it');
    save(b, { step: 1, fields: { name: 'Mine' } });
    assert.equal(load(a).fields.name, 'Friday', 'and cannot overwrite it');
    assert.throws(() => as(b, 'SELECT * FROM hg_setup_drafts'), /permission denied/);
    assert.throws(() => query(`SET ROLE anon; SELECT hg_setup_draft_load()`), /permission denied/);
    assert.throws(() => as(a, 'SELECT smarter_private.hg_setup_draft_clean(\'{}\',null)'), /permission denied/);

    assert.throws(() => save(a, { step: 7, fields: {} }), /INVALID_DRAFT/);
    assert.throws(() => save(a, { step: 1 }), /INVALID_DRAFT/);
    assert.throws(() => save(a, { step: 1, fields: { name: 'x'.repeat(17000) } }), /DRAFT_TOO_LARGE/);
    assert.throws(() => query(`SELECT hg_setup_draft_load()`), /AUTH_REQUIRED/);

    as(a, 'SELECT hg_setup_draft_clear()');
    assert.equal(load(a), null);
    assert.equal(load(b).fields.name, 'Mine');
    query(`DELETE FROM auth.users WHERE id='${b}'`);
    assert.equal(query('SELECT count(*) FROM hg_setup_drafts'), '0', 'deleting the account deletes its draft');
  } finally {
    if (started) execFileSync(tool('pg_ctl'), ['-D',data,'-m','immediate','-w','stop'], {stdio:'ignore'});
    rmSync(scratch, { recursive:true, force:true });
  }
});
