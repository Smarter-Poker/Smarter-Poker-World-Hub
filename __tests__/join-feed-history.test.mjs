// Isolated RLS, racing restores and recovery on the same receipt.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import test from 'node:test';
import { postgresEnv } from './helpers/postgres-scratch.mjs';

const migration = name => readFileSync(new URL('../supabase/migrations/' + name + '.sql', import.meta.url), 'utf8');
const setup = migration('20261220205400_confirmed_club_join_delivery');
const restore = migration('20261220224101_restore_dismissed_join');
const member = '00000000-0000-4000-8000-000000000001';
const club = '00000000-0000-4000-8000-000000000002';
const viewer = '00000000-0000-4000-8000-000000000003';
const other = '00000000-0000-4000-8000-000000000004';

test('Only the owner can restore an eligible dismissal once per revision, preserving all later updates', async () => {
    const bin = [process.env.PHASE6_POSTGRES_BIN, process.env.PG_BINDIR, process.env.PG17_BINDIR, '/opt/homebrew/opt/postgresql@17/bin',
        '/usr/local/opt/postgresql@17/bin', '/usr/lib/postgresql/17/bin'].find(dir => dir && existsSync(join(dir, 'initdb')));
    assert.ok(bin, 'PostgreSQL 17 server tools required');
    const root = mkdtempSync(join(tmpdir(), 'cj'));
    const data = join(root, 'd');
    const run = (tool, args) => execFileSync(join(bin, tool), args, { stdio: 'pipe', env: postgresEnv() });
    const { Client } = createRequire(import.meta.url)('pg');
    const clients = [];
    let started = false;
    try {
        run('initdb', ['-D', data, '-U', 'postgres', '--no-locale', '--encoding=UTF8', '-A', 'trust']);
        run('pg_ctl', ['-D', data, '-w', '-o', "-c listen_addresses='' -c unix_socket_directories='" + root + "' -c fsync=off -c timezone=UTC", '-l', join(root, 'log'), 'start']);
        started = true;
        for (let i = 0; i < 2; i++) {
            const conn = new Client({ host: root, user: 'postgres', database: 'postgres' });
            await conn.connect();
            clients.push(conn);
        }
        const [a, b] = clients;
        await a.query(readFileSync(new URL('./fixtures/confirmed-club-join.sql',import.meta.url),'utf8'));
        await a.query(setup.slice(setup.indexOf('create function public.dismiss_personal_notifications'), setup.indexOf('grant execute on function public.dismiss_personal_notifications(uuid[]) to authenticated;') + 'grant execute on function public.dismiss_personal_notifications(uuid[]) to authenticated;'.length));
        await a.query(restore);
        const insert = async (owner, extra) => (await a.query(
            "insert into notifications(user_id,actor_id,type,data) values ($1,$2,'member_joined',$3) returning id",
            [owner,member,{club_id: club, join_delivery:true, ...extra}])).rows[0].id;
        const mine = await insert(viewer, {});
        const foreign = await insert(other, {join_dismissed:true});
        const blocked = await insert(viewer, {join_dismissed:true,in_app_disabled:true});
        for (const client of clients) {
            await client.query("SELECT set_config('test.uid',$1,false)",[viewer]);
            await client.query('SET ROLE authenticated');
        }
        const undo = async (conn,id,revision='') =>
            (await conn.query('select * from public.restore_dismissed_join($1,$2)',[id,revision])).rowCount;
        const dismiss = async () => (await a.query('select * from public.dismiss_personal_notifications($1)',[[mine]])).rowCount;
        assert.equal(await undo(a, mine),0);
        assert.equal(await undo(a, foreign),0);
        assert.equal(await undo(a, blocked),0);
        assert.equal(await dismiss(),1);
        await a.query("update notifications set data=data||jsonb_build_object('welcome_sent_at','sent') where id=$1",[mine]);
        const raced = await Promise.all([undo(a,mine),undo(b,mine)]);
        assert.equal(raced[0]+raced[1],1);
        const get = async () => (await a.query('select * from notifications where id=$1',[mine])).rows[0];
        const restored = await get();
        assert.equal(restored.read && restored.is_read,true);
        assert.equal(restored.data.welcome_sent_at,'sent');
        assert.equal(restored.data.join_dismissed,undefined);
        assert.equal(restored.data.join_was_dismissed,true);
        assert.equal(await dismiss(),1);
        assert.equal(await undo(a,mine),0,'stale undo cannot undo a later dismissal');
        assert.equal(await undo(a,mine,restored.data.join_restore_revision),1);
        await a.query('RESET ROLE');
        assert.equal((await a.query('select * from notifications')).rowCount,3);
        assert.equal((await a.query('select * from push_outbox')).rowCount,0);
        await a.query('SET ROLE anon');
        await assert.rejects(undo(a,mine),/permission denied/);
    } finally {
        await Promise.all(clients.map(c => c.end()));
        if (started) run('pg_ctl', ['-D', data, '-m', 'immediate', 'stop']);
        // Local Mac scratch is cleaned by the owner's guarded task cleanup.
        if (process.platform !== 'darwin') rmSync(root, { recursive: true, force: true });
    }
});
