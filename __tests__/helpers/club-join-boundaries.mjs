import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

export async function verifyBoundaries({q,value,migration,club,host,admin,freshProbe}) {
    const guard = migration('20261221015102_join_notification_authority');
    const release = [migration('20261221015059_join_entry_point'),migration('20261221015100_confirmed_join_boundaries'),
        migration('20261221015101_hub_join_by_code'),guard];
    const rollback = sql => sql.slice(sql.indexOf('-- BEGIN;')).replace(/^-- ?/gm,'');
    // Existing database contracts, including the production ban on naked inserts.
    await q(rollback(guard));
    await q(`
        ALTER TABLE clubs ADD COLUMN club_id integer DEFAULT 25450, ADD COLUMN union_id uuid;
        CREATE TABLE blacklists(user_id uuid,club_id uuid,union_id uuid,expires_at timestamptz);
        CREATE FUNCTION fn_club_recorded_upline(uuid,uuid) RETURNS uuid LANGUAGE sql AS 'SELECT NULL::uuid';
        ALTER TABLE notifications ADD COLUMN link text;
        REVOKE ALL ON FUNCTION fn_club_invite_emit_joined(uuid,uuid) FROM PUBLIC;
        CREATE FUNCTION fn_is_platform_operational_alert(text,text,jsonb) RETURNS boolean LANGUAGE sql AS 'SELECT false';
        CREATE FUNCTION fn_is_platform_alert_recipient(uuid) RETURNS boolean LANGUAGE sql AS 'SELECT false';
        CREATE TRIGGER aa_notification_delivery_guard BEFORE INSERT OR UPDATE ON notifications
          FOR EACH ROW EXECUTE FUNCTION fn_notification_delivery_guard();
        CREATE FUNCTION fn_club_membership_lock(uuid) RETURNS void LANGUAGE sql AS 'SELECT pg_advisory_xact_lock(hashtext($1::text))';
        CREATE FUNCTION require_explicit() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF current_setting('app.club_membership_source',true) IS DISTINCT FROM 'join_club'
          THEN RAISE EXCEPTION 'MEMBERSHIP_REQUIRES_JOIN'; END IF;
          RETURN NEW;
        END $$;
        CREATE TRIGGER require_explicit BEFORE INSERT ON club_members FOR EACH ROW EXECUTE FUNCTION require_explicit();
        CREATE FUNCTION fn_join_club_atomic(code text, request_id uuid, referral text) RETURNS jsonb LANGUAGE plpgsql SET search_path=public AS $$
        DECLARE target uuid; BEGIN
          IF referral IS NOT NULL THEN RAISE EXCEPTION 'an agent must not supply an invite'; END IF;
          SELECT id INTO target FROM clubs WHERE club_id=code::integer;
          PERFORM set_config('app.club_membership_source','join_club',true);
          INSERT INTO club_members(club_id,user_id,status) VALUES(target,auth.uid(),'active');
          RETURN jsonb_build_object('success',true,'club',jsonb_build_object('id',target));
        END $$;
    `);
    const [real,imported,incomplete,broken] = Array.from({length:4},()=>randomUUID());
    await q('INSERT INTO profiles(id) SELECT unnest($1::uuid[])',[[real,imported,incomplete,broken]]);
    await assert.rejects(q('select fn_hub_insert_club_member($1,$2,null,false)',[club,real]),/MEMBERSHIP_REQUIRES_JOIN/);
    const fixture = (actor,type) => q("INSERT INTO notifications(user_id,actor_id,type) VALUES($1,$2,$3)",[host,actor,type]);
    assert.equal((await fixture(freshProbe,'reaction')).rowCount,1,'old cross-category leak');
    for (const source of release) await q(source);
    for (const kind of ['reaction','friend_request','member_joined','club_invite_joined']) {
        assert.equal((await fixture(freshProbe,kind)).rowCount,0);
    }
    assert.equal((await fixture(real,'reaction')).rowCount,1);
    assert.equal((await fixture(real,'member_joined')).rowCount,0);
    assert.equal((await q("INSERT INTO notifications(user_id,type,data) VALUES($1,'club_invite_joined',jsonb_build_object('userId',$2::text,'inviteCode','ZG9YGMZ','riskLevel','CLEAN'))",[host,real])).rowCount,0);
    assert.equal((await q("INSERT INTO notifications(user_id,type,data) VALUES($1,'club_invite_joined','{\"source\":\"club_host_auto_welcome\"}')",[real])).rowCount,1);
    // Exercise the authenticated caller under RLS in a single statement.
    const join = () => value("WITH v AS MATERIALIZED (SELECT set_config('test.uid',$1,true)) SELECT hub_join_by_code('25450',null) FROM v",[real]);
    await q('UPDATE ca_cert_accounts SET active=false WHERE user_id=$1',[admin]);
    await q('INSERT INTO blacklists(user_id,club_id) VALUES ($1,$2)',[real,club]);
    assert.equal((await join()).status,'banned');
    await q('UPDATE blacklists SET expires_at=now()');
    const attempts = await Promise.all([join(),join()]);
    assert.deepEqual(attempts.map(r=>r.status).sort(),['active','existing']);
    const count = player=>value('SELECT count(*)::int FROM club_join_deliveries WHERE member_user_id=$1',[player]);
    assert.equal(await count(real),2,'one per current administrator');
    await q('DROP TRIGGER require_explicit ON club_members');
    await q("INSERT INTO club_members(club_id,user_id,invited_by,created_at) VALUES ($1,$2,$3,now()-interval '3 days')",[club,imported,host]);
    await q("INSERT INTO club_members(club_id,user_id,invited_by,is_active) VALUES ($1,$2,$3,NULL)",[club,incomplete,host]);
    for (const player of [imported,incomplete]) {
        assert.equal(await value('SELECT fn_club_invite_emit_joined($1,$2)',[club,player]),null);
        assert.equal(await count(player),0);
    }
    await q("UPDATE club_members SET status='pending' WHERE user_id=$1",[real]);
    await q("UPDATE club_members SET status='approved' WHERE user_id=$1",[real]);
    await q("UPDATE club_members SET agent_id=$2, joined_at=now() WHERE user_id=$1",[real,admin]);
    assert.equal(await count(real),2,'corrections do not recreate the admission');
    await q('ALTER TABLE club_join_deliveries ADD CONSTRAINT receipt_outage CHECK(false) NOT VALID');
    await q("INSERT INTO club_members(club_id,user_id,invited_by) VALUES ($1,$2,$3)",[club,broken,host]);
    assert.equal(await count(broken),0);
    await q("ALTER TABLE club_join_deliveries DROP CONSTRAINT receipt_outage");
    await q("SELECT fn_club_invite_emit_joined($1,$2)",[club,broken]);
    assert.equal(await count(broken),1);
    await q("ALTER TABLE notifications ADD CONSTRAINT signal_outage CHECK(false) NOT VALID");
    await q("INSERT INTO club_invite_ticket_queue(club_id,user_id) VALUES ($1,$2)",[club,broken]);
    await q("ALTER TABLE notifications DROP CONSTRAINT signal_outage");
    return async () => { for (const sql of release.reverse()) await q(rollback(sql)); };
}
