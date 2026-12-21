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
    await q('ANALYZE club_members');
    for (const size of [100,500,1000]) {
        const ids = Array.from({ length:size },()=>randomUUID());
        await q('INSERT INTO profiles(id) SELECT unnest($1::uuid[])',[ids]);
        const start = performance.now();
        await q('INSERT INTO club_members(club_id,user_id,invited_by) SELECT $1,unnest($2::uuid[]),$3',[club,ids,host]);
        const stats=(await q(`SELECT count(*)::int AS rows,count(distinct d.member_user_id)::int AS players
            FROM club_join_deliveries d JOIN notifications n ON n.id=d.notification_id
            JOIN push_outbox o ON o.id=n.id AND o.recipient_user_id=n.user_id
            WHERE d.member_user_id=ANY($1) AND d.recipient_user_id=$2`,[ids,host])).rows[0];
        assert.deepEqual(stats,{rows:size,players:size});
        const end = performance.now();
        assert.equal((await report()).timeline.length,40);
        console.log('Confirmed joins',size,'insert + verify ms',Math.round(end-start),'report ms',Math.round(performance.now()-end));
    }
    for (const sql of release.reverse()) await q(sql.slice(sql.indexOf('-- BEGIN;')).replace(/^-- ?/gm,''));
}
