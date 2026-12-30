import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import net from 'node:net';
import pg from 'pg';

test('accept is service-only, transactional, idempotent, scoped to player and serialized at the last slot', async t => {
  const bin = [process.env.PHASE6_POSTGRES_BIN, '/opt/homebrew/opt/postgresql@17/bin', '/usr/lib/postgresql/17/bin', '/usr/lib/postgresql/16/bin']
    .find(path => path && existsSync(join(path, 'initdb')));
  assert.ok(bin, 'PostgreSQL server tools required');
  const root = mkdtempSync(join(tmpdir(), 'portrait-'));
  const data = join(root, 'db');
  const run = (tool, ...args) => execFileSync(join(bin, tool), ['-D', data, ...args], {env:{PATH:bin,LC_ALL:'C'},stdio:'pipe'});
  const server = net.createServer();
  await new Promise((resolve,reject) => server.once('error',reject).listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise(resolve => server.close(resolve));
  run('initdb','-U','postgres','-A','trust','--no-locale','--encoding=UTF8');
  run('pg_ctl','-l',join(root,'log'),'-w','-o',"-p "+port+" -c listen_addresses=127.0.0.1 -c unix_socket_directories=''",'start');
  const pool = new pg.Pool({host:'127.0.0.1',port,user:'postgres',database:'postgres',ssl:false});
  t.after(async () => {
    await pool.end();
    run('pg_ctl','-m','immediate','-w','stop');
    if (process.platform !== 'darwin') rmSync(root, { recursive:true, force:true });
  });
  const user = randomUUID();
  const ids = Array.from({length:7}, () => randomUUID());
  await pool.query(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql stable as $$select current_setting('app.uid')::uuid$$;
    create schema storage;
    create table storage.objects(name text, bucket_id text, owner_id text, metadata jsonb);
    create table profiles(id uuid primary key, avatar_url text, arena_avatar_url text);
    create table user_avatars(user_id uuid primary key,avatar_type text,custom_image_url text,custom_prompt text,preset_avatar_id text,generation_timestamp timestamp,is_active boolean,updated_at timestamp);
    create table custom_avatar_gallery(id uuid default gen_random_uuid(),user_id uuid,image_url text,prompt text,is_deleted boolean default false);
    alter table custom_avatar_gallery enable row level security;
    create policy "Users can insert to their own custom gallery" on custom_avatar_gallery for insert with check(auth.uid()=user_id);
    create policy "Public read access" on custom_avatar_gallery for select using(true);
    create policy "Users can update their own custom gallery" on custom_avatar_gallery for update using(auth.uid()=user_id);
    grant select on profiles,user_avatars to authenticated;
    grant select,insert,update,delete on custom_avatar_gallery to authenticated, anon;
    grant usage on schema storage to service_role;
    grant select on storage.objects to service_role;
    grant select,insert,update on all tables in schema public to service_role;
  `);
  await pool.query(readFileSync('supabase/migrations/20261230183230_accept_generated_poker_avatar.sql','utf8'));
  await pool.query(readFileSync('supabase/migrations/20261230183231_private_avatar_gallery.sql','utf8'));
  // Migrate after the last client that inserts its own records has switched to the server.
  const insertGrant = async () => (await pool.query("select has_table_privilege('authenticated','custom_avatar_gallery','insert') as allowed")).rows[0].allowed;
  assert.equal(await insertGrant(),true);
  await pool.query(readFileSync('supabase/migrations/20261230183232_require_server_avatar_acceptance.sql','utf8'));
  assert.equal(await insertGrant(),false);
  await pool.query("insert into profiles values ($1,'social','original')",[user]);
  for (const id of ids) await pool.query(`insert into storage.objects values ($1,'custom-avatars',null,'{"mimetype":"image/png"}')`,['generated/'+user+'_'+id.replaceAll('-', '')+'.png']);
  const accept = async (id, vip = true, role='service_role') => {
    const client = await pool.connect();
    try {
      await client.query('set role '+role);
      return (await client.query("select accept_generated_poker_avatar($1,$2,'prompt',$3) as data",[user,id,vip])).rows[0].data;
    } finally { await client.query('reset role'); client.release(); }
  };
  await assert.rejects(accept(ids[0],true,'authenticated'),{code:'42501'});
  await assert.rejects(accept(randomUUID()),/preview unavailable/);
  await pool.query("alter table profiles add constraint refused check(arena_avatar_url='original')");
  await assert.rejects(accept(ids[0]),{code:'23514'});
  for (const table of ['custom_avatar_gallery','user_avatars']) assert.equal((await pool.query('select * from '+table)).rowCount,0);
  await pool.query('alter table profiles drop constraint refused');
  const pair = await Promise.all([accept(ids[0]),accept(ids[0])]);
  assert.equal(pair[0].id,pair[1].id);
  const browser = await pool.connect();
  try {
    await browser.query('set role authenticated');
    await browser.query("select set_config('app.uid',$1,false)",[randomUUID()]);
    assert.equal((await browser.query('select * from custom_avatar_gallery')).rowCount,0);
    await browser.query("select set_config('app.uid',$1,false)",[user]);
    await assert.rejects(browser.query('insert into custom_avatar_gallery(user_id,image_url,prompt) values ($1,$2,$3)',[user,'unverified','owner bypass']),{code:'42501'});
    await assert.rejects(browser.query('insert into custom_avatar_gallery default values'),{code:'42501'});
    await assert.rejects(browser.query('insert into custom_avatar_gallery(user_id) values ($1)',[randomUUID()]),{code:'42501'});
    await assert.rejects(browser.query("update custom_avatar_gallery set image_url='fake'"),{code:'42501'});
    assert.equal((await browser.query('update custom_avatar_gallery set is_deleted=true returning id')).rowCount,0);
    await pool.query("update profiles set arena_avatar_url='preset'; update user_avatars set is_active=false");
    assert.equal((await browser.query('update custom_avatar_gallery set is_deleted=true returning id')).rowCount,1);
    assert.equal((await browser.query('update custom_avatar_gallery set is_deleted=false')).rowCount,0);
  } finally { await browser.query('reset role'); browser.release(); }
  assert.equal((await accept(ids[1],false)).status,'full');
  for (const id of ids.slice(1,5)) assert.equal((await accept(id)).status,'saved');
  const last = await Promise.all(ids.slice(5).map(id => accept(id)));
  assert.deepEqual(last.map(r => r.status).sort(),['full','saved']);
  assert.equal((await accept(ids[1])).status,'changed');
  const row = (await pool.query('select p.*,a.custom_image_url from profiles p join user_avatars a on a.user_id=p.id')).rows[0];
  assert.equal(row.avatar_url,'social');
  assert.equal(row.arena_avatar_url,last.find(r => r.status==='saved').image_url);
  assert.equal(row.custom_image_url,row.arena_avatar_url);
});
