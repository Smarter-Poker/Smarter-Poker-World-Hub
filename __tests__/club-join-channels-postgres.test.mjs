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
CREATE TABLE public.club_members(user_id uuid,club_id uuid,status text,is_active boolean DEFAULT true,role text DEFAULT 'member',
  departed_at timestamptz,membership_lifecycle_status text);
CREATE FUNCTION smarter_private.club_invite_join_notification_recipient(uuid,uuid) RETURNS uuid LANGUAGE sql AS
 $$ SELECT '00000000-0000-4000-8000-000000000003'::uuid $$;
CREATE FUNCTION smarter_private.club_invite_join_upline_recipients(uuid,uuid,uuid) RETURNS TABLE(recipient_user_id uuid,upline_role text)
 LANGUAGE sql AS $$ SELECT NULL::uuid,NULL::text WHERE false $$;

CREATE TABLE public.push_subscriptions(id uuid,user_id uuid,device_id text,is_active boolean,
  transport text DEFAULT 'webpush',rotation_revision bigint DEFAULT 1,last_receipt_at timestamptz,created_at timestamptz DEFAULT now(),endpoint text,p256dh text,auth text);
CREATE TABLE smarter_private.push_device_receipts(subscription_id uuid,recipient_user_id uuid,displayed_at timestamptz,
  push_outbox_id uuid,token_sha256 text,event text,received_at timestamptz,minted_at timestamptz DEFAULT now(),UNIQUE(push_outbox_id,subscription_id));
CREATE TABLE public.push_outbox(id uuid,related_entity_id uuid,recipient_user_id uuid,event text,created_at timestamptz DEFAULT now(),
  claimed_at timestamptz DEFAULT date_trunc('second',now()),status text DEFAULT 'processing');
GRANT SELECT ON public.club_members,public.push_subscriptions TO service_role;
CREATE TABLE public.notification_preferences(
 quiet_hours_start int,quiet_hours_end int,quiet_hours_tz text,
 user_id uuid PRIMARY KEY, preferences jsonb DEFAULT '{}', email_enabled boolean DEFAULT true,
 push_enabled boolean DEFAULT true,mute_all boolean DEFAULT false, push_type_prefs jsonb DEFAULT '{}', updated_at timestamptz);
GRANT SELECT,INSERT,UPDATE ON public.notification_preferences TO service_role;
CREATE TABLE public.user_notification_preferences(user_id uuid PRIMARY KEY,club_updates boolean);
CREATE TABLE public.profiles(id uuid PRIMARY KEY,app_settings jsonb DEFAULT '{}');
CREATE TABLE public.notifications(
 id uuid PRIMARY KEY,user_id uuid,actor_id uuid,type text,data jsonb,created_at timestamptz DEFAULT now(),read boolean DEFAULT false,is_read boolean DEFAULT false);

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
        const insert = async (who, metadata = {}, status = 'queued', age = '0 min', actor = member) => {
            const data = { club_id: club, membership_status: 'active', join_delivery: true, ...metadata };
            const { rows: [n] } = await a.query(`INSERT INTO notifications
                VALUES (gen_random_uuid(),$1,$2,'club_invite_joined',$3,date_trunc('minute',now())-$4::interval)
                RETURNING id`, [who, actor, data, age]);
            await a.query(`INSERT INTO public.club_join_deliveries(notification_id,recipient_user_id,member_user_id,club_id,state,admission_id,recipient_role,queued_at) VALUES($1,$2,$3,$4,$5,gen_random_uuid(),$6,CASE WHEN $5='queued' THEN now() END)`,
                [n.id, who, actor, club, status, metadata.recipient_role || 'inviter']);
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
        // Exercise the installed function pins against the original definitions,
        // then use unchanged delivery receipts to test the new triggers.
        for (const file of ['20261220224001_join_delivery_preferences', '20261220224002_join_delivery_options',
            '20261220224003_join_delivery_gate','20261220224600_join_summary_members','20261220224601_join_alert_eligibility',
            '20261221014001_join_device_controls','20261221014002_join_device_attempts','20261221014003_join_device_delivery',
            '20261221031959_join_preference_history','20261221032000_join_device_choices','20261221032001_join_device_routing']) {
            await a.query(readFileSync(new URL('../supabase/migrations/' + file + '.sql', import.meta.url), 'utf8'));
        }
        const option = (key, value, scope='global', id='') => b.query(
            'SELECT set_join_delivery_option($1,$2,$3,$4,$5)', [viewer, scope, id, key, JSON.stringify(value)]);
        await option('reset', true);
        await assert.rejects(option('primaryDevice', id), /unknown enrollment/);
        await assert.rejects(option('favorite', true, 'clubs', club), /unknown club/);
        await a.query("INSERT INTO club_members VALUES ($1,$2,'active')", [viewer,club]);
        await a.query("INSERT INTO push_subscriptions VALUES ($1,$2,'fixture-phone',true)", [id,viewer]);
        await assert.rejects(option('singleDevice',true), /active primary/);
        await option('primaryDevice', id);
        await option('singleDevice',false);
        const deviceStatus = async (user=viewer) => (await b.query(
            'SELECT join_device_status($1) result',[user])).rows[0].result;
        await assert.rejects(option('name','Unknown','device',club),/unknown enrollment/);
        await assert.rejects(option('name','x'.repeat(41),'device',id),/invalid device name/);
        const renamed = (await option('name','Home Phone','device',id)).rows[0].set_join_delivery_option;
        assert.equal(renamed.deviceNames[id],'Home Phone');
        const changed = await deviceStatus();
        assert.equal(changed.changes[0].setting,'name');
        assert.doesNotMatch(JSON.stringify(changed),/Home Phone|fixture-phone/);
        await option('name','Home Phone','device',id);
        assert.deepEqual(await deviceStatus(),changed,'retried idempotent edits do not alter history');
        assert.deepEqual(await deviceStatus(other),{quality:[],changes:[]});
        const cleared = (await option('name','','device',id)).rows[0].set_join_delivery_option;
        assert.equal(cleared.deviceNames[id],undefined);
        await assert.rejects(option('failover',true), /single device/);
        await option('singleDevice',true);
        await option('privatePreview',true);
        await option('failover',true);
        await option('volume', 58);
        await option('favorite', true, 'clubs', club);
        await option('feed', false, 'events', 'inviter');
        await option('mutedUntil', 15);
        const notice = async noticeId => (await a.query('SELECT read,data FROM notifications WHERE id=$1',[noticeId])).rows[0];
        const repeat = await notice(await insert(viewer,{recipient_role:'inviter',referee_id:member}));
        assert.equal(repeat.data.join_suppression,'rapid_rejoin');
        assert.equal(repeat.read,true);
        assert.equal(repeat.data.join_push_off,true);
        const ageReceipts = () => a.query("UPDATE club_join_deliveries SET queued_at=now()-interval '1 hour' WHERE state='queued'");
        await ageReceipts();
        const muted = await notice(await insert(viewer,{recipient_role:'inviter',referee_id:member}));
        assert.equal(muted.data.join_favorite,true);
        assert.equal(muted.data.join_volume,58);
        assert.equal(muted.data.join_primary_device,'fixture-phone');
        assert.equal(muted.data.join_push_off,true);
        assert.equal(muted.read,true);
        await ageReceipts();
        await option('mutedUntil', 0);
        await option('daily',true);
        await set(b,'email',true);
        await a.query("UPDATE notification_preferences SET quiet_hours_tz='America/Chicago' WHERE user_id=$1", [viewer]);
        const notices = [];
        await a.query("UPDATE club_members SET role='admin' WHERE user_id=$1",[viewer]);
        for(const actor of [member, other]) {
            await ageReceipts();
            const id = await insert(viewer,{recipient_role:'admin',referee_id:actor},'queued','0 min',actor);
            notices.push(id);
            await a.query("INSERT INTO club_members(user_id,club_id,status) VALUES($1,$2,'active')",[actor,club]);
            await a.query("INSERT INTO club_join_admissions(club_id,member_user_id,admission_id) SELECT club_id,member_user_id,admission_id FROM club_join_deliveries WHERE notification_id=$1",[id]);
            const n = await notice(id);
            assert.equal(n.read,false);
            assert.equal(n.data.join_push_off,false);
        }
        const daily = (await a.query("SELECT summary_count,extract(hour from slot at time zone 'America/Chicago')::int AS hour FROM club_join_email_receipts WHERE summary_count IS NOT NULL")).rows;
        assert.deepEqual(daily,[{summary_count:2,hour:9}]);
        assert.deepEqual((await b.query('SELECT * FROM claim_join_delivery_mail()')).rows,[]);
        const eligible = async () => (await b.query('SELECT * FROM club_join_alert_eligible($1)',[notices])).rows;
        assert.equal((await eligible()).length,2);
        await a.query("UPDATE club_members SET role='member' WHERE user_id=$1",[viewer]);
        assert.deepEqual(await eligible(),[]);
        await a.query("UPDATE club_members SET role='admin' WHERE user_id=$1",[viewer]);
        await a.query("UPDATE notifications SET read=true WHERE id=$1",[notices[0]]);
        assert.deepEqual((await eligible()).map(n=>n.notification_id),[notices[1]]);
        await a.query('UPDATE club_join_email_receipts SET next_attempt=now(),slot=now() WHERE summary_count IS NOT NULL');
        assert.equal((await b.query('SELECT * FROM claim_join_delivery_mail()')).rows[0].summary_count,1);
        assert.deepEqual(await claim(b),[]);

        // Two dispatchers and a browser race for one visible alert.
        await a.query("INSERT INTO push_subscriptions VALUES ($1,$2,'fixture-tablet',true)" ,[club,viewer]);
        const key = notices[1];
        const stamp = (await a.query("INSERT INTO push_outbox VALUES($1,$1,$2,'member_joined') RETURNING claimed_at", [key,viewer])).rows[0].claimed_at;
        const candidates = [id,club].map((id,i)=>({id,revision:1,token_hash:String(i).repeat(64),open_hash:String(i+2).repeat(64)}));
        const reserve = async (conn,backup=false) => (await conn.query(
            "SELECT reserve_join_push($1,$2,$3,'immediate',$4,$5) AS result", [key,viewer,stamp,JSON.stringify(candidates),backup])).rows[0].result;
        const fg = async () => (await b.query("SELECT reserve_join_foreground($1,$2,'fixture-phone') ok",[viewer,key])).rows[0].ok;
        // Isolated transactions restore the initial preference set for the
        // two-dispatcher race below. No production credentials or listeners.
        const stage = async (index=0) => (await a.query('SELECT record_join_device($1,$2,$3) value',
            [key,candidates[index].token_hash,'present'])).rows[0].value.stage;
        const scenario = async check => {
            await a.query('BEGIN');
            try {
                await a.query("UPDATE notification_preferences SET preferences='{}' WHERE user_id=$1",[viewer]);
                await a.query("UPDATE push_subscriptions SET last_receipt_at=now() WHERE id=$1",[id]);
                await check();
            } finally { await a.query('ROLLBACK'); }
        };
        await scenario(async () => {
            const decision = await reserve(a);
            assert.deepEqual(decision.ids,[id], 'a new account alerts only one confirmed device');
            assert.equal(decision.single,true);
            assert.equal(decision.failover,false);
            assert.equal(await stage(),'present');
            assert.equal(await stage(),'suppressed');
        });
        await scenario(async () => {
            await a.query("UPDATE push_outbox SET created_at=now()-interval '60 seconds'");
            assert.equal((await reserve(a)).reason,'join_expired');
        });
        await scenario(async () => {
            await reserve(a);
            await a.query("UPDATE push_outbox SET created_at=now()-interval '61 seconds'");
            assert.equal(await stage(),'suppressed');
        });
        await scenario(async () => {
            await reserve(a);
            await a.query("SELECT set_join_delivery_option($1,'global','','privatePreview','true')",[viewer]);
            assert.equal(await stage(),'suppressed','a more private choice cancels a pending display');
        });
        await scenario(async () => {
            // A delayed phone posted the newest receipt, but the other device
            // reported display promptly on the same old pre-upgrade join.
            await a.query("UPDATE push_subscriptions SET created_at=now()-interval '1 day'");
            await a.query(`INSERT INTO smarter_private.push_device_receipts
                (subscription_id,recipient_user_id,push_outbox_id,event,minted_at,displayed_at)
                VALUES ($1,$3,$4,'member_joined',now()-interval '5 minutes',now()-interval '34 seconds'),
                       ($2,$3,$4,'member_joined',now()-interval '5 minutes',now()-interval '299 seconds')`,
                [id,club,viewer,notices[0]]);
            const samples = (await a.query('SELECT * FROM join_device_quality($1) ORDER BY priority',[viewer])).rows;
            assert.deepEqual(samples.map(q=>[q.subscription_id,Number(q.display_ms)]),[[club,1000],[id,266000]]);
            assert.deepEqual((await reserve(a)).ids,[club]);
        });
        await scenario(async () => {
            await a.query("UPDATE push_subscriptions SET is_active=false WHERE id=$1",[id]);
            await a.query('UPDATE notification_preferences SET preferences=$1 WHERE user_id=$2',
                [{club_join:{primaryDevice:'fixture-phone',singleDevice:true}},viewer]);
            assert.equal((await reserve(a)).reason,'join_primary_unavailable');
        });
        const phoneOptOuts = [
            "INSERT INTO user_notification_preferences SELECT user_id,false FROM notification_preferences",
            "UPDATE notification_preferences SET push_type_prefs=jsonb_build_object('club_announcement',false)",
            "UPDATE notification_preferences SET push_type_prefs=jsonb_build_object('phone:club_announcement',false)",
            "UPDATE notification_preferences SET quiet_hours_tz='UTC',quiet_hours_start=extract(hour from now()),quiet_hours_end=(extract(hour from now())::int+1)%24",
        ];
        for (const sql of phoneOptOuts) await scenario(async () => {
            await a.query(sql);
            assert.equal((await reserve(a)).reason,'join_preferences_disabled',sql);
        });
        for (const sql of [
            ...phoneOptOuts,
            "UPDATE push_subscriptions SET is_active=false",
            "UPDATE push_subscriptions SET user_id=gen_random_uuid()",
            "UPDATE push_subscriptions SET p256dh='rotated'",
            "UPDATE notification_preferences SET mute_all=true",
            "UPDATE notifications SET is_read=true",
            "UPDATE club_join_push_attempts SET outcome='expired'",
            "UPDATE club_join_push_attempts SET outcome='rejected'",
            "UPDATE notification_preferences SET preferences=jsonb_build_object('club_join',jsonb_build_object('singleDevice',true,'primaryDevice','fixture-tablet'))",
        ]) await scenario(async () => {
            await reserve(a);
            await a.query(sql);
            assert.equal(await stage(),'suppressed',sql);
        });
        for (const opts of [{primaryDevice:null}, {singleDevice:false}, {primaryDevice:'fixture-tablet'}]) {
            await scenario(async () => {
                await a.query('UPDATE notification_preferences SET preferences=$1 WHERE user_id=$2',[{club_join:opts},viewer]);
                assert.deepEqual((await reserve(a)).ids.sort(),[id,club].sort(),'legacy multi-device choices survive');
            });
        }
        const race = await Promise.all([reserve(a),reserve(b)]);
        assert.deepEqual(race.find(x=>x.ids).ids,[id]);
        assert.equal(race.find(x=>x.ids).privacy,true);
        assert.equal(race.find(x=>x.reason).reason,'join_attempt_exists');
        assert.equal(await fg(),false);
        assert.equal((await reserve(b,true)).reason,'join_backup_ineligible');
        const finish = async (outcome) => (await b.query('SELECT finish_join_push($1,$2) ok',
            [key,JSON.stringify([{id,outcome}])])).rows[0].ok;
        assert.equal(await finish('expired'),true);
        assert.equal(await finish('accepted'),false);
        assert.deepEqual((await reserve(b,true)).ids,[club]);
        assert.equal((await reserve(b,true)).reason,'join_backup_ineligible');
        const proof = async (token,stage) => (await b.query('SELECT record_join_device($1,$2,$3) value',[key,token,stage])).rows[0].value;
        // Any send or receipt increments the revision, but only material
        // credential changes may invalidate an already issued proof.
        await a.query('UPDATE push_subscriptions SET rotation_revision=rotation_revision+1');
        assert.equal((await proof('wrong','present')).ok,false);
        assert.equal((await proof(candidates[1].token_hash,'present')).stage,'present');
        assert.equal((await proof(candidates[1].token_hash,'present')).stage,'suppressed');
        assert.equal((await proof(candidates[1].token_hash,'opened')).ok,false);
        assert.equal((await proof(candidates[1].open_hash,'opened')).result,'recorded');
        assert.equal((await proof(candidates[1].open_hash,'opened')).result,'duplicate');
        await a.query('UPDATE notifications SET read=true WHERE id=$1',[key]);
        assert.equal((await proof(candidates[0].token_hash,'present')).stage,'suppressed');
        await option('primaryDevice','all');
        const options = (await a.query("SELECT preferences->'club_join' opts FROM notification_preferences WHERE user_id=$1",[viewer])).rows[0].opts;
        assert.equal(options.failover,undefined);
        assert.equal(options.singleDevice,undefined);
        assert.equal(options.privatePreview,true);
        const automatic = (await option('primaryDevice','auto')).rows[0].set_join_delivery_option;
        assert.equal(Object.hasOwn(automatic,'primaryDevice'),false);
        assert.equal((await deviceStatus()).changes.length,8);
        await a.query('SET ROLE authenticated');
        await assert.rejects(reserve(a), /permission denied/);
        await assert.rejects(a.query('SELECT join_device_status($1)',[viewer]),/permission denied/);
        await assert.rejects(a.query('SELECT * FROM club_join_preference_events'),/permission denied/);
        await assert.rejects(a.query('SELECT join_device_quality($1)',[viewer]),/permission denied/);
        await a.query('RESET ROLE');
        const pins = (await a.query("SELECT proname,md5(pg_get_functiondef(oid)) digest FROM pg_proc WHERE proname IN ('record_join_device','reserve_join_push','set_join_delivery_option','join_device_quality','join_device_status','join_phone_enabled') ORDER BY proname")).rows;
        assert.equal(pins.length,6);
        console.info('Device migration definitions',JSON.stringify(pins));
        for (const file of ['20261221032001_join_device_routing','20261221032000_join_device_choices','20261221031959_join_preference_history']) {
            const sql=readFileSync(new URL('../supabase/migrations/' + file + '.sql', import.meta.url), 'utf8');
            const rollback=sql.slice(sql.indexOf('-- BEGIN;')).replace(/^-- /gm,'');
            await a.query(rollback);
        }
        assert.equal((await a.query("SELECT to_regprocedure('public.join_device_quality(uuid)') retired")).rows[0].retired,null);
        assert.equal((await a.query('SELECT count(*)::int n FROM club_join_push_attempts')).rows[0].n,2);
        assert.ok((await a.query('SELECT count(*)::int n FROM retired_club_join_preference_events')).rows[0].n>0);
        const oldPins = (await a.query("SELECT md5(pg_get_functiondef(oid)) digest FROM pg_proc WHERE proname IN ('record_join_device','reserve_join_push','set_join_delivery_option') ORDER BY proname")).rows;
        assert.deepEqual(oldPins.map(row=>row.digest),['abc4d638c5a439eaabbb63b03a4e56be','a0e617fa909d10ffb4ef921949f5d3d1','ae664e12044f34d2ecae5c052fd76023']);
    } finally {
        await Promise.all(clients.map(c => c.end()));
        if (started) run('pg_ctl', ['-D', data, '-m', 'immediate', 'stop']);
        // Local Mac scratch is cleaned by the owner's guarded task cleanup.
        if (process.platform !== 'darwin') rmSync(root, { recursive: true, force: true });
    }
});
