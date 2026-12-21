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
const sql = readFileSync(new URL('../supabase/migrations/20261221032100_notification_center.sql',import.meta.url),'utf8');
test('Private inbox settings and reversible mark-all are atomic and revision checked', async () => {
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
        const actor = randomUUID(), other = randomUUID(), page = randomUUID();
        const [one,two,three,read,hidden,cross] = Array.from({length:6},()=>randomUUID());
        await q(`
            CREATE ROLE anon;
            CREATE ROLE authenticated;
            CREATE ROLE service_role;
            CREATE TABLE notifications(id uuid PRIMARY KEY,user_id uuid, read boolean default false,
                is_read boolean default false,read_at timestamptz,data jsonb);
            CREATE VIEW personal_notifications AS TABLE notifications;
            CREATE FUNCTION fn_notification_has_personal_destination(uuid,uuid) RETURNS boolean LANGUAGE sql
                AS 'SELECT $1 <> ''${hidden}''::uuid';
            CREATE TABLE notification_reads(notification_id uuid,user_id uuid,read_at timestamptz,
                UNIQUE(notification_id,user_id));
            CREATE TABLE page_followers(user_id uuid,page_type text,page_id text);
            CREATE TABLE page_notifications(id uuid,page_type text,page_id text);
            INSERT INTO page_followers VALUES ('${actor}','club','a');
            INSERT INTO page_notifications VALUES ('${page}','club','a'),(gen_random_uuid(),'club','b');
        `);
        await q(sql);
        const command = (cmd,revision=0,data=null,user=actor) => value(
            'SELECT notification_center_change($1,$2,$3,$4)',[user,cmd,revision,JSON.stringify(data)]);
        assert.equal((await command('get')).revision,0);
        assert.equal(await value("select has_function_privilege('anon','notification_center_change(uuid,text,bigint,jsonb)','execute')"),false);
        assert.equal(await value("select has_table_privilege('authenticated','notification_center_states','select')"),false);
        const a = {folders:[{name:'Club News'}]}, b = {folders:[{name:'Club Business'}]};
        const results = await Promise.all([command('save',0,a),command('save',0,b)]);
        assert.equal(results.filter(r=>r.conflict).length,1);
        assert.deepEqual((await command('get')).settings,results.find(r=>!r.conflict).settings);
        assert.equal((await command('get',0,null,other)).settings,null);
        await q("INSERT INTO notifications(id,user_id) SELECT unnest($1::uuid[]),$2",[[one,two,three,read,hidden],actor]);
        await q("INSERT INTO notifications(id,user_id) VALUES ($1,$2)",[cross,other]);
        await q('UPDATE notifications SET read=true WHERE id=$1',[read]);
        const ids = [one,two,three,read,hidden,cross];
        await q('ALTER TABLE notification_reads ADD CONSTRAINT forced_failure CHECK(false)');
        await assert.rejects(command('mark',1,ids),/forced_failure/);
        assert.equal(await value('SELECT count(*)::int FROM notifications WHERE read'),1);
        await q('ALTER TABLE notification_reads DROP CONSTRAINT forced_failure');
        assert.equal((await command('mark',1,ids)).affected,4);
        const latest = await command('get');
        assert.equal(latest.undo,4);
        assert.ok(latest.undoRemainingMs>590000 && latest.undoRemainingMs<=600000);
        assert.equal((await command('mark',1,ids)).conflict,true);
        assert.equal(await value('SELECT count(*)::int FROM notifications WHERE read'),4);
        assert.equal(await value('SELECT notification_id FROM notification_reads'),page);
        await q('UPDATE notifications SET data=$1 WHERE id=$2',[{join_dismissed:true},three]);
        await q('INSERT INTO notifications(id,user_id) VALUES (gen_random_uuid(),$1)',[actor]);
        assert.deepEqual((await command('undo',2)).changed.sort(),[one,two,'poker-'+page].sort());
        assert.equal((await command('undo',2)).conflict,true);
        assert.equal(await value('SELECT count(*)::int FROM notification_reads'),0);
        assert.equal(await value('SELECT count(*)::int FROM notifications WHERE read'),2);
        await command('mark',3,ids);
        await q("UPDATE notification_center_states SET undo_before=now()-interval '1 second'");
        assert.equal((await command('undo',4)).conflict,true);
        assert.equal((await command('get')).undoRemainingMs,0);
        await q(sql.slice(sql.indexOf('-- BEGIN;')).replace(/^-- ?/gm,''));
    } finally {
        if (pool) {
            await pool.end();
            await Promise.all(closedConnections);
        }
        if (started) run('pg_ctl', ['-D', data, '-m', 'smart', '-w', 'stop']);
        if (process.platform !== 'darwin') rmSync(dir, { recursive: true, force: true });
    }
});
