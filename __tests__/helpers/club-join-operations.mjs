import { verifyBoundaries } from './club-join-boundaries.mjs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

// The same PostgreSQL instance that exercised the legacy migration, rejoin
// and real Messenger trigger now takes the remaining release migrations.
export async function verifyJoinOperations({ q, value, migration, club, host, admin, member, freshProbe, newId }) {
    await q(`
        ALTER TABLE push_outbox ADD COLUMN attempts int DEFAULT 0, ADD COLUMN claimed_at timestamptz,
          ADD COLUMN sent_at timestamptz, ADD COLUMN next_attempt_at timestamptz, ADD COLUMN accounting_notification_id uuid;
        ALTER TABLE notification_preferences ADD COLUMN quiet_hours_start int, ADD COLUMN quiet_hours_end int, ADD COLUMN quiet_hours_tz text;
        CREATE TABLE push_subscriptions(id uuid PRIMARY KEY,user_id uuid,device_id text,is_active boolean,transport text,platform text);
        CREATE TABLE smarter_private.push_device_receipts(push_outbox_id uuid,subscription_id uuid,recipient_user_id uuid,
          received_at timestamptz,displayed_at timestamptz,PRIMARY KEY(push_outbox_id,subscription_id));
        ALTER TABLE club_invite_attributions ADD COLUMN code text;
        ALTER TABLE club_invite_ticket_queue ADD COLUMN inviter_id uuid, ADD COLUMN invite_code text, ADD COLUMN first_hand_played boolean,
          ADD COLUMN created_at timestamptz DEFAULT now();
    `);
    const release = [
        '20261220223600_claim_recent_club_join_pushes','20261220224001_join_delivery_preferences',
        '20261220224002_join_delivery_options','20261220224003_join_delivery_gate',
        '20261220224101_restore_dismissed_join','20261220224301_club_join_interactions',
        '20261220224302_retry_failed_club_join','20261220224303_club_join_operations',
        '20261220224600_join_summary_members','20261220224601_join_alert_eligibility',
    ].map(migration);
    for (const sql of release) await q(sql);
    const claim = (player, id = null) => q('select * from claim_recent_club_join_pushes($1,$2)', [player,id]);
    assert.equal((await claim(freshProbe)).rowCount,0);
    assert.equal((await claim(member,randomUUID())).rowCount,0);
    const claims = (await Promise.all(Array.from({ length: 10 }, () => claim(member,club)))).flatMap(r=>r.rows);
    assert.deepEqual(claims.map(r=>r.id),[newId], 'only the current admission and a non-fixture recipient');
    assert.equal(claims[0].attempts,1);
    assert.equal(claims[0].status,'processing');
    assert.equal((await claim(member)).rowCount,0,'interrupted delivery must not be claimed again');
    const interact = (viewer, action) => value('SELECT record_club_join_interaction($1,$2,$3)',[viewer,[newId],action]);
    assert.equal(await interact(admin,'opened'),0);
    assert.equal(await interact(host,'dismissed'),0);
    assert.equal(await interact(host,'opened'),1);
    assert.equal(await interact(host,'opened'),0);
    await q("UPDATE notifications SET data=data||'{\"join_dismissed\":true}' WHERE id=$1",[newId]);
    assert.equal(await interact(host,'dismissed'),1);
    const broken=randomUUID();
    await q("INSERT INTO profiles(id) VALUES ($1)",[broken]);
    await q('ALTER TABLE push_outbox ADD CONSTRAINT transport_down CHECK(false) NOT VALID');
    await q("INSERT INTO club_members(club_id,user_id,invited_by) VALUES($1,$2,$3)",[club,broken,host]);
    const receipt=(await q("SELECT notification_id,attempts FROM club_join_deliveries WHERE member_user_id=$1 AND state='failed'",[broken])).rows[0];
    assert.ok(receipt,'membership committed independently of a failed notification');
    await q('ALTER TABLE push_outbox DROP CONSTRAINT transport_down');
    const retry = () => value('SELECT retry_failed_club_join($1,$2)',[receipt.notification_id,receipt.attempts]);
    assert.deepEqual((await Promise.all([retry(),retry()])).sort(),['queued','stale']);
    assert.equal(await retry(),'stale');
    await q('UPDATE push_outbox SET next_attempt_at=now()+interval \'1 hour\' WHERE id=$1',[receipt.notification_id]);
    assert.equal((await claim(broken)).rowCount,0);
    await q("INSERT INTO push_subscriptions VALUES ($1,$2,'device-id',true,'webpush','desktop')",[admin,host]);
    await q("INSERT INTO smarter_private.push_device_receipts VALUES ($1,$2,$3,now(),now())",[newId,admin,host]);
    await q("INSERT INTO club_invite_ticket_queue(club_id,user_id,inviter_id,invite_code,utm_source,ticket_status) VALUES ($1,$2,$3,'MATCH','source','pending'),($1,$2,$3,'BAD','other','pending')",[club,broken,host]);
    await q("INSERT INTO club_invite_attributions(club_id,user_id,inviter_id,code,status) VALUES($1,$2,$3,'MATCH','joined')",[club,broken,host]);
    const report = () => value('select club_join_operations()');
    const ops = await report();
    assert.ok(ops.channels[0].displayed===1 && ops.welcomed>0);
    const detail=ops.timeline.find(r=>r.id===newId);
    assert.ok(detail.opened_at && detail.dismissed_at && detail.displayed_at);
    assert.equal(ops.campaigns.find(r=>r.source==='source').joins,1);
    assert.equal(ops.campaigns.find(r=>r.source==='other').joins,0);
    assert.equal(ops.tickets,1);
    const rollbackBoundaries = await verifyBoundaries({q,value,migration,club,host,admin,freshProbe});
    const locking=migration('20261221032303_join_membership_lock');
    await q(locking);
    assert.equal(await value("SELECT position('pg_advisory_xact_lock' in pg_get_functiondef('fn_club_invite_emit_joined(uuid,uuid)'::regprocedure))"),0);
    const lookup=migration('20261221032304_join_member_lookup');
    await q(lookup);
    const routing=migration('20261221014002_join_device_attempts');
    const explorer=migration('20261221015103_club_join_report');
    await q(routing);
    await q(`ALTER TABLE push_outbox ADD COLUMN failure_reason text;
      CREATE TABLE ca_session_bindings(user_id uuid, bound_at timestamptz);
      CREATE INDEX bindings_lookup ON ca_session_bindings(user_id);
      CREATE INDEX players_lookup ON tournament_players(user_id);`);
    await q(explorer);
    const evidence = migration('20261221032200_join_report_evidence');
    await q(`ALTER TABLE notifications ADD COLUMN read_at timestamptz;
      ALTER TABLE smarter_private.push_device_receipts ADD COLUMN ack_count int DEFAULT 0;
      UPDATE smarter_private.push_device_receipts SET ack_count=2;`);
    await q('UPDATE notifications SET read_at=now() WHERE id=$1',[newId]);
    await q(evidence);
    await q("INSERT INTO public.club_join_push_attempts(notification_id,subscription_id,recipient_user_id,route,transport,rotation_revision,registration_hash,is_backup,single_device,outcome) VALUES($1,$2,$3,'immediate','webpush',1,sha256('fixture'::bytea),false,true,'accepted')",[newId,admin,host]);
    await q("UPDATE club_invite_attributions SET joined_at=now()-interval '1 hour' WHERE code='MATCH'");
    const tournament=randomUUID();
    await q("INSERT INTO tournaments VALUES ($1,$2,'completed',now())",[tournament,club]);
    await q("INSERT INTO tournament_players VALUES ($1,$2,'eliminated')",[broken,tournament]);
    const browse=(search='',at=null,cursor=null)=>value("SELECT club_join_report((now() AT TIME ZONE 'UTC')::date-45,(now() AT TIME ZONE 'UTC')::date+1,'25450',$1,$2,$3)",[search,at,cursor]);
    const detailReport=await browse(member);
    assert.equal(detailReport.players,1);
    const current=detailReport.rows.find(e=>e.closed_at==null);
    const displayed=current.deliveries.find(d=>d.notification_id===newId).devices[0];
    assert.ok(current.deliveries.find(d=>d.notification_id===newId).read_at);
    assert.ok(detailReport.observedAt);
    assert.equal(displayed.ack_count,2);
    assert.equal(displayed.receipt_expected,true);
    assert.equal(displayed.route,'immediate');
    assert.equal(displayed.outcome,'accepted');
    assert.ok(displayed.displayed_at && !JSON.stringify(displayed).includes(admin));
    // A native device or an unminted receipt cannot corroborate a worker miss.
    const web=randomUUID(),native=randomUUID(),noToken=randomUUID();
    for (const sub of [web,native,noToken]) {
        await q(`INSERT INTO club_join_push_attempts(notification_id,subscription_id,recipient_user_id,route,transport,
          rotation_revision,registration_hash,is_backup,single_device,outcome,started_at,finished_at)
          SELECT d.notification_id,$1,d.recipient_user_id,'scheduled',$2,1,sha256('fixture'::bytea),false,false,
          'accepted',now()-interval '8 minutes',now()-interval '7 minutes'
          FROM club_join_deliveries d JOIN club_join_admissions a USING(club_id,member_user_id,admission_id)
          WHERE d.recipient_user_id=$3 AND d.notification_id<>$4 AND a.reason<>'certification'
            AND d.club_id=$5 AND a.confirmed_at>now()-interval '44 days' LIMIT 2`,[sub,sub===native?'fcm':'webpush',host,newId,club]);
        if (sub!==noToken) await q(`INSERT INTO smarter_private.push_device_receipts(push_outbox_id,subscription_id,recipient_user_id)
          SELECT notification_id,subscription_id,recipient_user_id FROM club_join_push_attempts WHERE subscription_id=$1`,[sub]);
    }
    const gaps=(await browse()).missing;
    assert.deepEqual(gaps,[{registration:await value('SELECT left(md5($1::text),10)',[web]),missing:2}]);
    await q('UPDATE smarter_private.push_device_receipts SET received_at=now() WHERE subscription_id=$1',[web]);
    assert.deepEqual((await browse()).missing,[]);
    const campaign=(await browse()).campaigns.find(c=>c.source==='source');
    assert.equal(campaign.tournament,1);
    assert.equal(campaign.joined,1);
    await assert.rejects(q("SELECT club_join_report('2024-01-01','2025-01-01','','',null,null)"),{code:'22023'});
    await q("UPDATE club_join_admissions SET confirmed_at=now()-interval '32 days' WHERE member_user_id=$1",[broken]);
    await q("INSERT INTO ca_session_bindings SELECT $1,now()-interval '32 days'+day*interval '1 day'+interval '10 minutes' FROM unnest(ARRAY[0,1,7,30]) day",[broken]);
    const sessions=(await browse(broken)).sessions;
    assert.deepEqual(sessions,{first:1,second:1,d1:1,d7:1,d30:1,n1:1,n7:1,n30:1});
    await q('ANALYZE club_members');
    const sizes = process.env.JOIN_SCALE_PROOF === '1' ? [25000,50000,100000] : [100,500,1000,5000,10000];
    for (const size of sizes) {
        const ids = Array.from({ length:size },()=>randomUUID());
        await q('INSERT INTO profiles(id) SELECT unnest($1::uuid[])',[ids]);
        const start = performance.now();
        // Eight independent transactions contend for the same recipient. The
        // small release cases also verify bulk ingestion in one transaction.
        const lanes = size >= 5000 ? 8 : 1;
        await Promise.all(Array.from({length:lanes},(_,i)=>q(
            'INSERT INTO club_members(club_id,user_id,invited_by) SELECT $1,unnest($2::uuid[]),$3',
            [club,ids.slice(i*size/lanes,(i+1)*size/lanes),host])));
        await q('ANALYZE club_join_deliveries; ANALYZE club_join_admissions; ANALYZE club_members; ANALYZE notifications; ANALYZE push_outbox');
        const stats=(await q(`SELECT count(*)::int AS rows,count(distinct d.member_user_id)::int AS players
            FROM club_join_deliveries d JOIN notifications n ON n.id=d.notification_id
            JOIN push_outbox o ON o.id=n.id AND o.recipient_user_id=n.user_id
            WHERE d.member_user_id=ANY($1) AND d.recipient_user_id=$2`,[ids,host])).rows[0];
        assert.deepEqual(stats,{rows:size,players:size});
        const end = performance.now();
        assert.equal((await report()).timeline.length,40);
        console.log('Confirmed joins',size,'insert + verify ms',Math.round(end-start),'report ms',Math.round(performance.now()-end));
    }
    const started=performance.now();
    const page=await browse();
    assert.equal(page.rows.length,100);
    assert.ok(page.hasMore);
    const last=page.rows.at(-1);
    const next=await browse('',last.confirmed_at,last.admission_id);
    assert.equal(new Set([...page.rows,...next.rows].map(r=>r.admission_id)).size,200);
    console.log('Two pages, full cohort and retention ms',Math.round(performance.now()-started));
    for (const source of [evidence,explorer,routing,lookup,locking]) await q(source.slice(source.indexOf('-- BEGIN;')).replace(/^-- ?/gm,''));
    await rollbackBoundaries();
    for (const sql of release.reverse()) await q(sql.slice(sql.indexOf('-- BEGIN;')).replace(/^-- ?/gm,''));
}
