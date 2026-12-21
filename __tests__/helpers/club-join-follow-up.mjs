import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

// Same real admission, roles, parallel Messenger sends and rejoin as the
// owning test. No fabricated grant or redirect of a production player.
export async function verifyJoinFollowUp({ q, value, migration, host, admin, member, newId, adminJoin, agent, agentNotice, id }) {
    const ledger = migration('20261221014500_club_join_follow_up_ledger');
    const functions = migration('20261221014501_club_join_follow_up');
    const rollback = sql => sql.slice(sql.indexOf('-- BEGIN;')).replace(/^-- ?/gm,'');
    await q(`ALTER TABLE profiles ADD COLUMN use_avatar_as_profile_pic boolean, ADD COLUMN arena_avatar_url text,
        ADD COLUMN phone_verified boolean, ADD COLUMN onboarding_complete boolean;`);
    await q(ledger);
    await q(functions);
    const receipts=migration('20261221032201_join_follow_up_evidence');
    await q(receipts);
    await q("UPDATE profiles SET use_avatar_as_profile_pic=true,arena_avatar_url='/live-avatar.png',phone_verified=true WHERE id=$1", [member]);
    const cards = async (viewer,ids,details) => (await q('SELECT * FROM club_join_follow_up_context($1,$2,$3)',[viewer,ids,details])).rows.map(row=>Object.values(row)[0]);
    const card = async (viewer=host,notice=newId,details=true) => (await cards(viewer,[notice],details))[0];
    const save = (viewer,notice,assignee,rev=0,operation=randomUUID(),note='Followed Up',status='handling') =>
        value('SELECT save_club_join_follow_up($1,$2,$3,$4,$5,$6,$7)',[viewer,notice,rev,operation,status,assignee,note]);
    const audit = () => value('SELECT count(*)::int FROM public.club_join_follow_up_events');
    const counts = () => value('SELECT jsonb_build_array((SELECT count(*) FROM notifications),(SELECT count(*) FROM push_outbox))');
    const before = await counts();
    assert.equal(await card(host,id),undefined);
    assert.equal(await card(host,adminJoin),undefined);
    assert.equal(await card(agent,agentNotice),undefined);
    const limited = await card(agent,agentNotice,false);
    assert.ok(limited && !limited.can_manage);
    for (const field of ['events','staff','history','follow_up','welcomed_by','phone_verified','onboarding_complete']) {
        assert.equal(field in limited,false,field);
    }
    assert.equal((await cards(host,[newId,id],true)).length,0);
    const first = await card();
    assert.ok(first.welcomed_at && first.welcomed_by && first.phone_verified);
    assert.equal(first.avatar_url,'/live-avatar.png');
    assert.ok(first.history.length && first.history[0].closed_at);
    assert.equal(first.follow_up.revision,0);
    assert.equal(first.follow_up.updatedAt,null);
    const {sender_id,conversation_id}=(await q('SELECT sender_id,conversation_id FROM messenger_send_requests WHERE request_id IN ($1,$2)',[newId,adminJoin])).rows[0];
    for (const [viewer,notice] of [[host,newId],[admin,adminJoin]]) {
        assert.equal((await card(viewer,notice,false)).welcome_thread,viewer===sender_id?conversation_id:null);
    }
    await q('UPDATE social_conversations SET is_group=true WHERE id=$1',[conversation_id]);
    assert.equal((await card(sender_id,sender_id===host?newId:adminJoin)).welcome_thread,null);
    await q('UPDATE social_conversations SET is_group=false WHERE id=$1',[conversation_id]);
    assert.deepEqual(new Set(first.staff.map(s=>s.id)),new Set([admin,host]));
    assert.equal(await save(agent,agentNotice,agent),'forbidden');
    assert.equal(await save(host,adminJoin,host),'forbidden');
    assert.equal(await save(host,id,host),'forbidden');
    assert.equal(await save(host,newId,agent),'stale');
    assert.equal(await save(host,newId,null),'invalid');
    assert.equal(await save(host,newId,host,0,randomUUID(),'x'.repeat(501)),'invalid');
    assert.equal(await audit(),0);
    const request=randomUUID();
    const race = [() => save(host,newId,host,0,request), () => save(admin,adminJoin,admin,0,request)];
    const results = await Promise.all(race.map(run=>run()));
    const winner=results.indexOf('saved');
    assert.deepEqual([...results].sort(),['saved','stale']);
    assert.equal(await race[winner](),'saved','lost acknowledgement cannot duplicate an edit');
    assert.equal(await audit(),1);
    const next=await card();
    assert.ok(next.follow_up.updatedAt);
    assert.equal(next.follow_up.assigneeId,[host,admin][winner]);
    assert.equal(next.events[0].note,'Followed Up');
    const preview=await card(admin,adminJoin,false);
    assert.deepEqual(preview.follow_up,next.follow_up);
    assert.ok(!('events' in preview) && !('staff' in preview));
    assert.equal(await value("SELECT count(*)::int FROM notifications WHERE data::text LIKE '%Followed Up%'"),0);
    await q("UPDATE club_members SET role='player' WHERE user_id=$1",[admin]);
    assert.equal(await card(admin,adminJoin),undefined);
    assert.equal(await save(admin,adminJoin,admin,1),'forbidden');
    assert.equal(await save(host,newId,admin,1),'stale');
    await q("UPDATE club_members SET role='admin' WHERE user_id=$1",[admin]);
    assert.equal(await save(host,newId,admin,1),'saved');
    assert.equal(await save(host,newId,admin,2,randomUUID(),'','closed'),'saved');
    assert.equal((await card()).events.length,3);
    assert.equal((await card()).follow_up.status,'closed');
    assert.equal(await audit(),3);
    assert.deepEqual(await counts(),before);
    await q(rollback(receipts));
    await q(rollback(functions));
    await q(rollback(ledger));
}
