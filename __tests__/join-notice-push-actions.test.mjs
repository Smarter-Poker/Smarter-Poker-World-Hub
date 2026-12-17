/**
 * A REQUEST-TO-JOIN PUSH CARRIES APPROVE / DENY THAT ONLY OPEN THE APPLICANTS
 * PAGE (Dan, 2026-12-11). Both service workers route an action to its own
 * same-origin page and nothing else; the page asks and decides under the
 * operator's own session.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { joinRequestPushActions, applicantsReviewUrl } from '../src/lib/push/push-actions.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLUB = 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
const PLAYER = '3c13fd58-f130-4ebe-9c70-880da3541835';

test('a single request-to-join push carries Approve and Deny that open the Applicants page', () => {
    const row = {
        event: 'club_invite_joined', title: 'Your Invite Requested To Join',
        url: `/hub/club-arena/clubs/${CLUB}`, tag: `club_invite_joined:${PLAYER}`,
    };
    const a = joinRequestPushActions(row);
    assert.deepEqual(a.actions.map((x) => x.action), ['approve', 'deny']);
    assert.equal(a.actionUrls.approve, applicantsReviewUrl(CLUB, PLAYER, 'approve'));
    assert.equal(a.actionUrls.deny, `/hub/club-arena/clubs/${CLUB}/applicants?review=${PLAYER}&decision=deny`);
    assert.equal(joinRequestPushActions({ ...row, title: 'Your Invite Joined The Club' }), null);
    assert.equal(joinRequestPushActions({ ...row, tag: `digest:club_invite_joined:requested:${PLAYER}` }), null);
    const dispatch = fs.readFileSync(path.join(ROOT, 'pages/api/cron/push-dispatch.js'), 'utf8');
    assert.match(dispatch, /payload\.data\.actionUrls = joinActions\.actionUrls/);
});

for (const worker of ['worker/index.js', 'public/push/sw.js']) {
    test(`${worker} opens an action's own same-origin page and nothing else`, () => {
        const src = fs.readFileSync(path.join(ROOT, worker), 'utf8');
        const start = src.indexOf('function pickActionUrls');
        const end = src.indexOf('\n}', start) + 2;
        assert.ok(start > -1, 'pickActionUrls missing');
        const pick = new Function(`${src.slice(start, end)}; return pickActionUrls;`)();
        assert.deepEqual(pick({ approve: '/hub/a?x=1', deny: 'https://evil.example/', other: '/x' }), { approve: '/hub/a?x=1' });
        assert.equal(pick({ approve: '//evil.example' }), null);
        assert.equal(pick(null), null);
        assert.match(src, /actionUrls: pickActionUrls\(details\.actionUrls \?\? data\.actionUrls\)/);
        assert.match(src, /const actionUrl = event\.action && actionUrls \? actionUrls\[event\.action\] : null;/);
    });
}

test('Home Game actions preserve one exact event and cannot submit an RSVP on tap', async () => {
    const { homeGamePushActions } = await import('../src/lib/push/push-actions.mjs');
    const base = '/hub/home-games/friday-game?lineupEvent=' + PLAYER;
    const row = {event:'home_game_new',url:base+'#lineup'};
    const result = homeGamePushActions(row);
    assert.deepEqual(result.actionUrls,{yes:base+'&rsvpAction=yes#lineup',no:base+'&rsvpAction=no#lineup'});
    assert.equal(homeGamePushActions({...row,event:'home_game_seat'}).actions.length,1);
    for (const url of ['//other.example'+row.url,base+'&redirect=other#lineup',base+'#other']) {
        assert.equal(homeGamePushActions({...row,url}),null);
    }
    assert.equal(homeGamePushActions({...row,tag:'digest:games'}),null);
});

test('targeted Home Game messages keep the request key through a timeout and never widen the audience', async () => {
    const { sendAnnouncement } = await import('../src/components/home-games/sendAnnouncement.mjs');
    const calls = [];
    const client = {rpc: async (name, args) => {
        calls.push([name,args]);
        if (calls.length===1) throw new Error('unknown');
        return {data:{success:true,total:1,members_notified:1,followers_notified:0}};
    }};
    const draft = {client,token:'test',groupId:CLUB,gameId:PLAYER,audience:'table',push:true,message:' Hello '};
    const state = {};
    await assert.rejects(sendAnnouncement(draft,state),/audience/);
    assert.equal(calls.length,0);
    draft.tableId=CLUB;
    await assert.rejects(sendAnnouncement(draft,state),/unconfirmed/);
    assert.equal((await sendAnnouncement(draft,state)).total,1);
    assert.deepEqual(calls[0],calls[1]);
    assert.equal(calls[0][0],'hg_target_announcement');
    assert.equal(calls[0][1].p_table,CLUB);
    await sendAnnouncement({...draft,audience:'unanswered'},state);
    assert.equal(calls[2][1].p_table,null);
    assert.notEqual(calls[2][1].p_request,calls[0][1].p_request);
});

test('roster imports retain only reviewed names and handle Excel, quotes and duplicates', async () => {
    const { importNames, readRosterFile } = await import('../src/components/home-games/rosterImport.mjs');
    const csv = 'Email,Full Name,Phone\r\nprivate@example.invalid,"Doe,  Ava",5555555555\nignored,"Doe, Ava",1\nignored,,2';
    assert.deepEqual(importNames(csv),{names:[{name:'Doe, Ava'}],duplicates:1,rejected:1,overlaps:0});
    assert.deepEqual(importNames('First Name\tLast Name\nDan\tB\nAlex\tHost',[{name:'Dan B',guest:true},{name:'Alex Host'}]),
        {names:[{name:'Alex Host'}],duplicates:1,rejected:0,overlaps:1});
    assert.equal(importNames('=HYPERLINK(A)\n5555555\ntest@example.invalid').names.length,0);
    assert.throws(()=>importNames('"broken'),/Quotation/);
    await assert.rejects(readRosterFile({size:512001}),/Small/);
    await assert.rejects(readRosterFile({name:'file.xlsx',size:3,arrayBuffer:async()=>new ArrayBuffer(3)}),/Small/);
});

test('tag and standby audiences keep an exact request identity and cannot broaden to members', async () => {
    const { sendAnnouncement } = await import('../src/components/home-games/sendAnnouncement.mjs');
    const calls=[];
    const draft={client:{rpc:async(name,args)=>{
        assert.equal(name,'hg_roster');
        calls.push(args);
        return {data:{success:true,total:1,members_notified:1,followers_notified:0}};
    }},token:'test',groupId:CLUB,gameId:PLAYER,push:false,audience:'tag',message:'A game'};
    const attempt={};
    await assert.rejects(sendAnnouncement(draft,attempt),/audience/);
    for (const tag of ['Riders','Riders','Dealers']) await sendAnnouncement({...draft,tag},attempt);
    await sendAnnouncement({...draft,tag:'Private',audience:'standby'},attempt);
    assert.deepEqual(calls[0],calls[1]);
    assert.notEqual(calls[1].p_data.request,calls[2].p_data.request);
    assert.equal(calls[3].p_data.tag,null);
    assert.equal(calls[3].p_data.audience,'standby');
    assert.equal(calls[3].p_data.push,false);
    assert.equal(calls[3].p_action,'send');
});

test('Smart Fill requires a reviewed roster and replays the same operation on unknown outcomes', async () => {
    const {sendAnnouncement} = await import('../src/components/home-games/sendAnnouncement.mjs');
    const requests=[];
    const attempt={};
    const draft={token:'test',groupId:CLUB,gameId:PLAYER,push:true,audience:'smart',message:'Open seats',limit:8,
        client:{rpc:async(name,args)=>{
            assert.equal(name,'hg_smart_fill');
            requests.push(args);
            if (requests.length===1) throw new Error('timeout');
            if (requests.length===3) return {error:{message:'Preview changed'}};
            return {data:{success:true,total:1,members_notified:1,followers_notified:0}};
        }}};
    await assert.rejects(sendAnnouncement(draft,attempt),/audience/);
    draft.revision='reviewed';
    await assert.rejects(sendAnnouncement({...draft,limit:51},attempt),/audience/);
    await assert.rejects(sendAnnouncement(draft,attempt),/unconfirmed/);
    assert.equal((await sendAnnouncement(draft,attempt)).total,1);
    assert.deepEqual(requests[0],requests[1]);
    assert.equal(requests[0].p_input.revision,'reviewed');
    await assert.rejects(sendAnnouncement({...draft,revision:'another'},attempt),e=>e.code==='STALE_PREVIEW');
    assert.notEqual(requests[2].p_input.request,requests[0].p_input.request);
    assert.equal((await sendAnnouncement({...draft,audience:'return'},attempt)).total,1);
    assert.equal(requests[3].p_input.audience,'return');
    assert.notEqual(requests[3].p_input.request,requests[0].p_input.request);
});

test('Home Game push buttons follow the server-verified alert intent and strict local URLs',async()=>{
    const {homeGamePushActions:actions}=await import('../src/lib/push/push-actions.mjs');
    const base='/hub/home-games/room?lineupEvent='+PLAYER;
    const cases={preferred:['seat','pass'],available:['seat','pass'],promoted:['accept','decline'],
        '2h':['confirm','late'],reconfirm:['confirm','late'],confirmed:['view','calendar'],
        location:['details'],friend:['view'],table:['seat'],cancelled:['ack'],announcement:['yes','seat']};
    for(const [homeIntent,ids] of Object.entries(cases)) {
        const arg={event:'home_game_reminder',homeIntent,url:base+(homeIntent==='cancelled'?'&rsvpAction=ack':'')+'#lineup'};
        const entry=actions(arg);
        assert.deepEqual(entry.actions.map(a=>a.action),ids);
        for(const id of ids) assert.equal(entry.actionUrls[id],
            base+(['view','details'].includes(id)?'':'&rsvpAction='+id)+'#lineup');
        assert.equal(actions({...arg,url:base+'&rsvpAction=confirm#lineup'}),null);
    }
    const live={event:'home_game_live',url:'/room-live?group='+CLUB};
    assert.equal(actions(live).actionUrls.watch,live.url);
    assert.equal(actions({...live,url:live.url+'&publisher=true'}),null);
    const deadline={event:'home_game_reminder',homeIntent:'deadline',url:'/hub/commander/home-games/'+CLUB+'/manage?tab=night'};
    assert.equal(actions(deadline).actionUrls.manage,deadline.url);
    assert.equal(actions({...deadline,url:'//evil.example'+deadline.url}),null);
    assert.match(fs.readFileSync(path.join(ROOT,'pages/api/cron/push-dispatch.js'),'utf8'),/row\.homeIntent = allowed\.intent/);
});
