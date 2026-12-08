import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { makeScratchDir, postgresEnv } from './helpers/postgres-scratch.mjs';

const migrations = new URL('../supabase/migrations/', import.meta.url);
const before = readFileSync(new URL('20261203070000_growth_reddit_welcome_and_arena_referral.sql', migrations), 'utf8');
const upgrade = readFileSync(new URL('20261206202614_unlimited_arena_player_invites.sql', migrations), 'utf8');

// Run both versions against the original Arena schema in an isolated loopback cluster.
test('unlimited distinct Arena referrals, first attribution and first-hand grants', async t => {
    const bin = [process.env.PHASE6_POSTGRES_BIN, process.env.PG17_BINDIR, '/usr/lib/postgresql/17/bin', '/opt/homebrew/opt/postgresql@17/bin']
        .find(candidate => candidate && existsSync(join(candidate, 'initdb')));
    if (!bin) {
        if (process.env.CI === 'true') assert.fail('PostgreSQL 17 binaries are required');
        t.skip('Requires local PostgreSQL 17 binaries');
        return;
    }
    const dir = makeScratchDir('arena-invites-');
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
        run('initdb', ['-D', data, '-U', 'postgres', '-A', 'trust', '--no-locale', '--encoding=UTF8']);
        run('pg_ctl', ['-D', data, '-l', join(dir, 'server.log'), '-o', `-c listen_addresses=127.0.0.1 -c unix_socket_directories='' -p ${port}`, '-w', 'start']);
        started = true;
        pool = new pg.Pool({ host: '127.0.0.1', port, user: 'postgres', database: 'postgres', max: 8 });
        // pg-pool may resolve end() before all idle clients finish their socket close.
        pool.on('connect', client => {
            closedConnections.push(new Promise(resolve => client.once('end', resolve)));
        });
        const value = async (query, params) => Object.values((await pool.query(query, params)).rows[0])[0];
        await pool.query(`
            CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
            CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT NULL::uuid$$;
            CREATE TABLE public.user_badges(user_id uuid, badge_id text);
            CREATE TABLE public.played(user_id uuid PRIMARY KEY);
            CREATE FUNCTION public.fn_sp_player_has_played(uuid) RETURNS boolean LANGUAGE sql AS $$SELECT EXISTS(SELECT 1 FROM public.played WHERE user_id = $1)$$;
            CREATE FUNCTION public.fn_promo_disburse(text,uuid,text,uuid,numeric,text,uuid,uuid) RETURNS jsonb LANGUAGE sql AS $$SELECT '{"success":true}'::jsonb$$;
        `);
        await pool.query(before);
        const owner = randomUUID();
        const other = randomUUID();
        const friends = Array.from({ length: 100 }, () => randomUUID());
        await pool.query('INSERT INTO arena_invite_codes(user_id,code) VALUES ($1,$2),($3,$4)', [owner, 'friends1', other, 'friends2']);
        const bind = (friend, code, ...oldArguments) => {
            const args = [friend, code, ...oldArguments];
            return value(`SELECT public.fn_growth_bind_arena_invite(${args.map((_,i) => `$${i+1}`).join(',')})`, args);
        };
        for (const friend of friends.slice(0, 10)) assert.equal((await bind(friend, 'friends1', 10)).ok, true);
        assert.equal((await bind(friends[10], 'friends1', 10)).reason, 'daily_cap');
        await pool.query(upgrade);
        // Both current callers and deployed clients still passing the old parameter must work.
        const accepted = await Promise.all(friends.slice(10).map((friend, i) => i % 2 ? bind(friend, 'friends1', 1) : bind(friend, 'friends1')));
        assert.ok(accepted.every(result => result.ok && result.referrer_id === owner));
        assert.equal((await bind(owner, 'friends1')).reason, 'self_referral');
        assert.equal((await bind(randomUUID(), 'bad')).reason, 'invalid_code');
        assert.equal((await bind(randomUUID(), 'missing1')).reason, 'unknown_code');
        assert.equal((await bind(friends[0], 'friends2')).reason, 'already_referred');
        const disputed = randomUUID();
        const winners = await Promise.all([bind(disputed, 'friends1'), bind(disputed, 'friends2')]);
        assert.deepEqual(winners.map(r => r.reason).sort(), ['accepted', 'already_referred']);
        assert.equal(await value('SELECT referrer_id FROM arena_invites WHERE referee_id=$1', [disputed]), winners.find(r => r.ok).referrer_id);
        assert.equal((await value('SELECT fn_growth_settle_arena_referral($1)', [friends[10]])).reason, 'waiting_for_hand');
        await pool.query('INSERT INTO played SELECT unnest($1::uuid[])', [friends]);
        const settled = await pool.query('SELECT fn_growth_settle_arena_referral(id) AS result FROM unnest($1::uuid[]) id', [friends]);
        assert.ok(settled.rows.every(row => row.result.reason === 'rewarded'));
        assert.equal((await value('SELECT fn_growth_settle_arena_referral($1)', [friends[10]])).reason, 'nothing_pending');
        assert.equal(await value('SELECT count(*)::integer FROM growth_play_chip_grants WHERE status=\'posted\''), 200);
        const card = await value('SELECT fn_growth_referral_card($1,$2)', [owner, 'friends1']);
        assert.equal(card.successful_invites, 100);
        for (const role of ['anon','authenticated','service_role']) {
            assert.equal(await value("SELECT has_function_privilege($1, 'public.fn_growth_bind_arena_invite(uuid,text,integer)', 'execute')", [role]), role === 'service_role');
        }
    } finally {
        if (pool) {
            await pool.end();
            await Promise.all(closedConnections);
        }
        if (started) run('pg_ctl', ['-D', data, '-m', 'smart', '-w', 'stop']);
        rmSync(dir, { recursive: true, force: true });
    }
});
