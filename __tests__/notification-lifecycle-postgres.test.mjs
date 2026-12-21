import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { tmpdir } from 'node:os';
import { mkdtempSync } from 'node:fs';
import { postgresEnv } from './helpers/postgres-scratch.mjs';
const migration = name => readFileSync(new URL('../supabase/migrations/'+name+'.sql',import.meta.url),'utf8');
const files = ['20261221032300_notification_event_receipts','20261221032259_notification_attention_slots','20261221032301_notification_attention','20261221032302_inbox_delivery_check','20261221032305_notification_receipt_privacy'].map(migration);
test('Immutable event receipts, owner separation, atomic optional pacing and self-only inbox checks', async () => {
    const bin = [process.env.PHASE6_POSTGRES_BIN, process.env.PG17_BINDIR, '/usr/lib/postgresql/17/bin', '/opt/homebrew/opt/postgresql@17/bin']
        .find(candidate => candidate && existsSync(join(candidate, 'initdb')));
    assert.ok(bin,'PostgreSQL 17 is required');
    const dir = mkdtempSync(join(tmpdir(),'join-pg-'));
    const data = join(dir, 'data');
    const portProbe = createServer();
    await new Promise((resolve, reject) => portProbe.once('error', reject).listen(0, '127.0.0.1', resolve));
    const port = portProbe.address().port;
    await new Promise(resolve => portProbe.close(resolve));
    const run = (tool, args) => execFileSync(join(bin, tool), args, { encoding: 'utf8', env: postgresEnv(), stdio: 'pipe' });
    let started = false;
    let pool;
    const closedConnections = [];
    try {
        assert.match(run('postgres', ['--version']), /\b17\./);
        run('initdb', ['--no-sync', '-D', data, '-U', 'postgres', '-A', 'trust', '--no-locale', '--encoding=UTF8']);
        run('pg_ctl', ['-D', data, '-l', join(dir, 'server.log'), '-o', `-c listen_addresses=127.0.0.1 -c unix_socket_directories='' -p ${port}`, '-w', 'start']);
        started = true;
        pool = new pg.Pool({ host: '127.0.0.1', port, user: 'postgres', database: 'postgres', max: 8 });
        // pg-pool may resolve end() before all idle clients finish their socket close.
        pool.on('connect', client => {
            closedConnections.push(new Promise(resolve => client.once('end', resolve)));
        });
        const value = async (query, params) => Object.values((await pool.query(query, params)).rows[0])[0];
        const q = (text,params)=>pool.query(text,params);
        const user=randomUUID(), other=randomUUID(), event=randomUUID();
        await q(`
          CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
          CREATE TABLE public.notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,type text,title text,
              message text,data jsonb,read boolean,is_read boolean,read_at timestamptz,action_url text);
          CREATE TABLE public.notification_preferences(user_id uuid PRIMARY KEY,preferences jsonb,updated_at timestamptz);
          CREATE TABLE public.table_seats(user_id uuid,status text,is_sitting_out boolean,left_at timestamptz,terminal_closed_at timestamptz);
          CREATE TABLE public.push_outbox(id uuid PRIMARY KEY,recipient_user_id uuid,status text,created_at timestamptz DEFAULT now());
          CREATE TABLE public.operational_notification_destinations(notification_id uuid,recipient_user_id uuid,original_notification jsonb);
          CREATE FUNCTION public.fn_is_owner_operational_notification(uuid,text,text,jsonb) RETURNS boolean LANGUAGE sql AS 'SELECT $2=''operational''';
          CREATE FUNCTION public.fn_try_record_owner_notification(uuid) RETURNS void LANGUAGE SQL AS 'SELECT';
          CREATE OR REPLACE FUNCTION public.sync_notification_read_state()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE v_read boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_read := COALESCE(NEW.read_at IS NOT NULL, false) OR COALESCE(NEW.is_read, false) OR COALESCE(NEW.read, false);
  ELSE
    IF (NEW.read_at IS DISTINCT FROM OLD.read_at) THEN v_read := NEW.read_at IS NOT NULL;
    ELSIF (NEW.is_read IS DISTINCT FROM OLD.is_read) THEN v_read := COALESCE(NEW.is_read, false);
    ELSIF (NEW.read IS DISTINCT FROM OLD.read) THEN v_read := COALESCE(NEW.read, false);
    ELSE v_read := COALESCE(NEW.read_at IS NOT NULL, false) OR COALESCE(NEW.is_read, false) OR COALESCE(NEW.read, false);
    END IF;
  END IF;
  NEW.is_read := v_read; NEW.read := v_read;
  IF v_read THEN NEW.read_at := COALESCE(NEW.read_at, now()); ELSE NEW.read_at := NULL; END IF;
  RETURN NEW;
END; $function$;
          CREATE TRIGGER sync BEFORE INSERT OR UPDATE ON notifications FOR EACH ROW EXECUTE FUNCTION public.sync_notification_read_state();
        `);
        const rollback = source => source.slice(source.indexOf('-- BEGIN;')).replace(/^-- ?/gm,'');
        await q(rollback(files[0]));
        await q('CREATE TRIGGER zz_capture_owner_notification_destination BEFORE INSERT ON notifications FOR EACH ROW EXECUTE FUNCTION public.fn_capture_owner_notification_destination()');
        const emit=(who=user,kind='new_message',data={message_id:event})=>q('INSERT INTO notifications(user_id,type,data) VALUES ($1,$2,$3)',[who,kind,data]);
        await emit(); await emit();
        assert.equal(await value('select count(*)::int from notifications'),2,'before: repeated immutable event');
        await q('TRUNCATE notifications');
        for (const sql of files) await q(sql);
        await assert.rejects(q('SET LOCAL ROLE authenticated; SELECT * FROM notification_event_receipts'),/permission denied/);
        assert.equal((await Promise.all(Array.from({length:12},()=>emit()))).filter(r=>r.rowCount).length,1);
        await q('UPDATE notifications SET read=true');
        assert.equal((await emit()).rowCount,0);
        assert.equal(await value('SELECT bool_and(is_read) FROM notifications'),true);
        await emit(other); await emit(user,'new_message',{message_id:randomUUID()});
        await emit(user,'ticket_received'); await emit(user,'ticket_received');
        await emit(user,'new_message',{}); await emit(user,'new_message',{});
        await emit(user,'operational');
        assert.equal(await value('select count(*)::int from notifications'),8);
        assert.equal(await value('select count(*)::int from operational_notification_destinations'),1);
        const good={social:5,streams:0,reminders:0,focus:true};
        const save=(options,prev=null)=>value('select set_notification_attention($1,$2,$3)',[user,options,prev]);
        await q("insert into notification_preferences(user_id,preferences) values ($1,'{\"keep\":true}')",[user]);
        await assert.rejects(save({...good,other:1}),{code:'22023'});
        assert.deepEqual(await save(good),good);
        assert.equal((await save({...good,social:60})).conflict,true);
        assert.equal(await value("select preferences->'keep' from notification_preferences"),true);
        const ids=Array.from({length:9},()=>randomUUID());
        await q("insert into push_outbox(id,recipient_user_id,status) select unnest($1::uuid[]),$2,'processing'",[ids,user]);
        const reserve=(id,topic='social')=>value('select reserve_optional_push($1)',[JSON.stringify([{id,topic}])]).then(r=>r[id]);
        const results=await Promise.all(ids.map(id=>reserve(id)));
        assert.equal(results.filter(r=>r==='allow').length,1);
        assert.equal(results.filter(r=>r==='category_cooldown').length,8);
        assert.equal(await reserve(ids[results.indexOf('allow')]),'allow');
        await q("insert into table_seats(user_id,status) values ($1,'active')",[user]);
        assert.equal(await reserve(ids[0],'streams'),'playing_focus');
        await q('update table_seats set left_at=now()');
        assert.equal(await reserve(ids[0],'streams'),'allow');
        const op=randomUUID();
        const check=(id=op,actor=user)=>value('select run_inbox_delivery_check($1,$2)',[actor,id]);
        const rows=await Promise.all(Array.from({length:6},()=>check()));
        assert.equal(new Set(rows).size,1);
        await q('UPDATE notifications SET read=true WHERE id=$1',[rows[0]]);
        assert.equal(await check(),rows[0]);
        assert.equal(await value('SELECT is_read FROM notifications WHERE id=$1',[rows[0]]),true);
        assert.notEqual(await check(randomUUID()),rows[0]);
        assert.notEqual(await check(op,other),rows[0]);
        assert.equal(await value("SELECT count(*)::int FROM notifications WHERE type='system' AND read=false AND data->>'_push'='none'"),2);
        // Isolated negative control: a later broad grant and permissive policy
        // still cannot expose a different user's event, slot or diagnostic.
        for (const table of ['notification_event_receipts','notification_attention_slots','inbox_delivery_checks']) {
            const client=await pool.connect();
            try {
                await client.query('BEGIN');
                await client.query('GRANT SELECT ON '+table+' TO authenticated');
                await client.query('CREATE POLICY accidental_exposure ON '+table+' FOR SELECT TO authenticated USING (true)');
                await client.query('SET LOCAL ROLE authenticated');
                assert.equal((await client.query('SELECT * FROM '+table)).rowCount,0);
            } finally {
                await client.query('ROLLBACK');
                client.release();
            }
        }
        for(const sql of [...files].reverse()) await q(rollback(sql));
    } finally {
        if (pool) {
            await pool.end();
            await Promise.all(closedConnections);
        }
        if (started) run('pg_ctl', ['-D', data, '-m', 'smart', '-w', 'stop']);
        if (process.platform !== 'darwin') rmSync(dir, { recursive: true, force: true });
    }
});
