// The service-only consent RPC and opt-in receipts run on a disposable cluster.
// No public listener, provider credentials, production IDs or external sends.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import test from 'node:test';
import { postgresEnv } from './helpers/postgres-scratch.mjs';

const migration = readFileSync(new URL('../supabase/migrations/20261220205500_club_join_channels.sql', import.meta.url), 'utf8');
const fixture = `
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE SCHEMA smarter_private;
CREATE TABLE public.notification_preferences(
 user_id uuid PRIMARY KEY, preferences jsonb DEFAULT '{}', email_enabled boolean DEFAULT true,
 mute_all boolean DEFAULT false, push_type_prefs jsonb DEFAULT '{}', updated_at timestamptz);
GRANT SELECT,INSERT,UPDATE ON public.notification_preferences TO service_role;
CREATE TABLE public.user_notification_preferences(user_id uuid PRIMARY KEY,club_updates boolean);
CREATE TABLE public.profiles(id uuid PRIMARY KEY,app_settings jsonb DEFAULT '{}');
CREATE TABLE public.notifications(
 id uuid PRIMARY KEY,user_id uuid,actor_id uuid,type text,data jsonb,created_at timestamptz DEFAULT now());

CREATE FUNCTION public.fn_notification_pref_off(jsonb,timestamptz DEFAULT now()) RETURNS boolean LANGUAGE sql AS
 $$ SELECT $1 IS NOT DISTINCT FROM 'false'::jsonb $$;
CREATE FUNCTION smarter_private.weekly_rakeback_email_destination(uuid,uuid,text) RETURNS text LANGUAGE sql AS
 $$ SELECT 'verified@example.test'::text $$;
`;
const member = '00000000-0000-4000-8000-000000000001';
const club = '00000000-0000-4000-8000-000000000002';
const viewer = '00000000-0000-4000-8000-000000000003';
const other = '00000000-0000-4000-8000-000000000004';

test('PostgreSQL merges independent switches, isolates recipients and claims consent-bound email once', async () => {
    const bin = [process.env.PG_BINDIR, process.env.PG17_BINDIR, '/opt/homebrew/opt/postgresql@17/bin',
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
        await a.query(fixture);
        await a.query(readFileSync(new URL('../supabase/migrations/20261220205300_club_join_delivery_tables.sql', import.meta.url), 'utf8'));
        await a.query(migration);
        const triggers=readFileSync(new URL('../supabase/migrations/20261220205600_club_join_delivery_signals.sql',import.meta.url),'utf8');
        await a.query(triggers.match(/CREATE TRIGGER club_join_opted_in_email[^;]+;/)[0]);
        await a.query('INSERT INTO public.profiles(id) VALUES ($1),($2)', [viewer, other]);
        await a.query("SET ROLE authenticated");
        await assert.rejects(a.query("SELECT set_club_join_channel($1,'email',true)", [viewer]), /permission denied/);
        await assert.rejects(a.query('SELECT * FROM claim_club_join_email()'), /permission denied/);
        await a.query('SET ROLE service_role');
        await b.query('SET ROLE service_role');
        await assert.rejects(a.query("SELECT set_club_join_channel($1,'sms',true)", [viewer]), /invalid club join preference/);
        const set = (conn, key, value, user = viewer) => conn.query('SELECT set_club_join_channel($1,$2,$3)', [user, key, value]);
        await Promise.all([set(a, 'feed', false), set(b, 'push', false)]);
        await Promise.all([set(a, 'sound', false), set(b, 'email', true)]);
        const { rows: prefs } = await a.query("SELECT preferences->'club_join' AS channels FROM notification_preferences");
        assert.deepEqual(prefs, [{ channels: { feed: false, push: false, sound: false, email: true } }]);
        await a.query('RESET ROLE');
        const insert = async (who, metadata = {}, status = 'queued', age = '0 min') => {
            const data = { club_id: club, membership_status: 'active', join_delivery: true, ...metadata };
            const { rows: [n] } = await a.query(`INSERT INTO notifications
                VALUES (gen_random_uuid(),$1,$2,'club_invite_joined',$3,date_trunc('minute',now())-$4::interval)
                RETURNING id`, [who, member, data, age]);
            await a.query(`INSERT INTO public.club_join_deliveries(notification_id,recipient_user_id,member_user_id,club_id,state,admission_id,recipient_role,queued_at) VALUES($1,$2,$3,$4,$5,gen_random_uuid(),'inviter',CASE WHEN $5='queued' THEN now() END)`,
                [n.id, who, member, club, status]);
            return n.id;
        };
        const claim = async conn => (await conn.query('SELECT * FROM claim_club_join_email()')).rows;
        await insert(other);
        await insert(viewer, { membership_status: 'pending' });
        await insert(viewer, { join_delivery: false });
        await insert(viewer, { recovered: true });
        await insert(viewer, {}, 'failed');
        await insert(viewer, {}, 'queued', '40 min');
        assert.deepEqual(await claim(b), []);
        const id = await insert(viewer);
        await insert(viewer);
        await a.query("UPDATE public.club_join_deliveries SET state='queued' WHERE notification_id=$1", [id]);
        const batch = (await Promise.all([claim(a), claim(b)])).flat();
        assert.equal(batch.length, 1);
        assert.equal(batch[0].notification_id, id);
        const ack = async (nonce, provider) => (await b.query('SELECT finish_club_join_email($1,$2,$3) AS ok', [id, nonce, provider])).rows[0].ok;
        assert.equal(await ack(member, 'wrong'), false);
        assert.equal(await ack(batch[0].claim, null), true);
        assert.deepEqual(await claim(b), []);
        await a.query('UPDATE public.club_join_email_receipts SET next_attempt=now()');
        const [retry] = await claim(b);
        assert.equal(retry.notification_id, id);
        assert.notEqual(retry.claim, batch[0].claim);
        assert.equal(await ack(retry.claim, 'accepted'), true);
        assert.equal(await ack(retry.claim, 'duplicate'), false);
        await set(b, 'email', true, other);
        await insert(other);
        await set(b, 'email', false, other);
        assert.deepEqual(await claim(b), []);
        const statuses = await a.query('SELECT status FROM public.club_join_email_receipts ORDER BY status');
        assert.deepEqual(statuses.rows, [{ status: 'sent' }, { status: 'skipped' }]);
    } finally {
        await Promise.all(clients.map(c => c.end()));
        if (started) run('pg_ctl', ['-D', data, '-m', 'immediate', 'stop']);
        // Local Mac scratch is cleaned by the owner's guarded task cleanup.
        if (process.platform !== 'darwin') rmSync(root, { recursive: true, force: true });
    }
});
