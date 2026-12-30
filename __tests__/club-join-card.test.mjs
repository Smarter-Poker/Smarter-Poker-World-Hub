import test from 'node:test';
import assert from 'node:assert/strict';
import { enrichClubJoinNotices, membershipState } from '../src/lib/notifications/clubJoinNotice.mjs';

const club = 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const player = id(1), viewer = id(2), ticket = id(3);
const joined = { id: id(4), type:'club_invite_joined', actor_id: player, user_id: viewer,
    data: {club_id: club, referee_id: player, inviter_id: viewer, membership_status:'active'} };
const queue = {id:ticket, user_id:player, club_id:club, inviter_id:viewer, invite_code:'ABC', ticket_status:'pending',
    offer_type:'ticket35', utm_source:'Referral', utm_campaign:'Friday Night', risk_level:'private' };
function db({ admin=true, fail='', tickets=[queue], issued=[], context={} }={}) {
    const calls = [];
    const tables = {
        profiles:[{id:viewer, is_admin:admin}], clubs:[{id:club,name:'KINGS CLUB'}],
        club_members:[{club_id:club, user_id:player, status:'active'}, {club_id:club,user_id:viewer,status:'active',role:'admin'}],
        club_invite_ticket_queue:tickets, tournament_tickets:issued,
        club_invite_attributions:[{user_id:player,club_id:club,inviter_id:viewer,code:'ABC',status:'joined'}],
        club_invite_chip_offers:[{user_id:player,club_id:club,status:'claimed'}],
    };
    return { calls, async rpc(name, args) {
        calls.push(name);
        assert.equal(name,'club_join_follow_up_context');
        assert.equal(args.p_viewer,viewer);
        assert.equal(args.p_details,false);
        if (fail===name) return {error:{code:'unavailable'}};
        return {data:context === null ? [] : args.p_notices.map(notification_id => ({
            notification_id, club_id:club, player_id:player, player_number:'10017',
            player_name:'NewAlias',avatar_url:'/updated.png',can_manage:true,welcomed:false,
            agent_name:'My Agent',referrer_name:'Host',first_login:true,first_game:false,first_tournament:false,
            ...context,
        }))};
    }, from(table) {
        calls.push(table);
        let rows = tables[table] || [];
        const read = () => fail===table ? {error:{code:'unavailable'}} : {data:rows};
        return {
            select(){return this;}, eq(k,v){return this.in(k,[v]);}, in(k,values){rows=rows.filter(x=>values.includes(x[k])); return this;},
            or(filter) {
                rows = rows.filter(t => filter.includes(`and(user_id.eq.${t.user_id},invite_code.eq.${t.invite_code})`));
                return this;
            },
            limit(n){ rows=rows.slice(0,n); return this; },
            maybeSingle(){ return {data:read().data?.[0],error:read().error}; },
            then(done){ return Promise.resolve(read()).then(done); },
        };
    }};
}
const one = async (fixture, row=joined) => (await enrichClubJoinNotices(fixture,[row],viewer))[0].joinNotice;
test('only operational memberships enable actions, including automatic admissions', () => {
    assert.equal(membershipState({status:'automatic'}),'active');
    assert.equal(membershipState({status:'pending',is_active:false}),'pending');
    for (const fields of [{is_active:false},{departed_at:'2026-12-18'},{membership_lifecycle_status:'suspended'}]) {
        assert.notEqual(membershipState({status:'active',...fields}),'active');
    }
});

test('one active card, one specific ticket, one welcome identity and no risk data', async () => {
    const f = db({tickets:[{...queue,id:id(7),invite_code:'OTHER'}, queue]});
    const [row] = await enrichClubJoinNotices(f,Array.from({length:30},(_,n)=>({...joined, id:id(4+n)})),viewer);
    assert.equal(f.calls.filter(t=>t==='club_invite_ticket_queue').length,1);
    assert.equal(f.calls.filter(t=>t==='club_join_follow_up_context').length,1);
    assert.equal(row.actor_name,'NewAlias');
    assert.equal(row.actor_avatar_url,'/updated.png');
    assert.equal(row.joinNotice.playerNumber,'10017');
    assert.equal(row.joinNotice.ticket.campaign,'Friday Night');
    assert.equal(row.joinNotice.referrerName,'Host');
    assert.equal(row.joinNotice.agentName,'My Agent');
    assert.equal(row.joinNotice.canWelcome,true);
    assert.equal(row.joinNotice.needsOnboarding,true);
    assert.deepEqual(row.joinNotice.onboarding,{firstLogin:true,firstGame:false,firstTournament:false});
    assert.equal(row.joinNotice.ticket.url,'/admin/signup-health?ticket='+ticket+'#kings-club-tickets');
    assert.equal(row.joinNotice.ticket.status,'Pending');
    assert.equal(row.joinNotice.ticket.source,'Referral / Friday Night');
    assert.equal(row.joinNotice.bonusStatus,'Claimed');
    assert.ok(!JSON.stringify(row).includes('private'));
    const link = new URL(row.joinNotice.welcomeLink,'https://smarter.poker');
    assert.equal(link.searchParams.get('welcomeNotice'),joined.id);
    assert.equal(link.searchParams.get('recipientId'),player);
});
test('lost access or a missing receipt cannot expose staff fields or authorize messaging', async()=>{
    for (const config of [{context:null},{fail:'club_join_follow_up_context'},{context:{player_id:id(55)}},
        {context:{club_id:id(55)}},{context:{notification_id:id(55)}}]) {
        const fixture=db(config);
        const card=await one(fixture);
        assert.equal(card.state,'active');
        assert.equal(card.canWelcome,false);
        assert.equal(card.welcomeLink,null);
        assert.ok(!card.onboarding && !card.referrerName && !card.agentName && !card.ticket);
        assert.ok(!fixture.calls.includes('club_invite_ticket_queue'));
    }
    const regular=await one(db({context:{can_manage:false}}));
    assert.ok(regular.canWelcome && !regular.agentName && !regular.referrerName && !regular.ticket && !regular.onboarding);
    const player=await one(db({context:{first_game:true,welcomed:true}}));
    assert.ok(!player.needsOnboarding && player.welcomed && !player.welcomeLink);
});
test('only a current platform admin gets acquisition fields. Club reviewer alone is insufficient', async () => {
    for (const opts of [{admin:false},{fail:'profiles'}]) {
        const f=db(opts);
        const card=await one(f);
        assert.equal(card.state,'active');
        assert.ok(!card.ticket && !card.bonusStatus);
        assert.ok(!f.calls.includes('club_invite_ticket_queue'));
    }
    for (const opts of [{fail:'club_invite_attributions'},{tickets:[{...queue,inviter_id:id(9)}]},
        {tickets:[{...queue,invite_code:'OTHER'}]},{tickets:[{...queue,club_id:id(8)}]}]) {
        const card=await one(db(opts));
        assert.equal(card.state,'active');
        assert.ok(!card.ticket);
    }
});
test('only a confirmed send or closed membership retires the welcome action, including generic admin joins',async()=>{
    const generic=await one(db(),{...joined,type:'member_joined'});
    assert.equal(generic.playerId,player);
    assert.ok(generic.welcomeLink);
    assert.equal((await one(db({tickets:[{...queue,ticket_status:'issued',auto_payout_status:'expired'}]}))).ticket.status,'Expired');
    assert.equal((await one(db({tickets:[{...queue,auto_payout_status:'manual_review'}]}))).ticket.status,'Review Needed');
    assert.equal((await one(db({fail:'club_invite_ticket_queue'}))).benefitsUnavailable,true);
    const sent=await one(db({tickets:[{...queue,ticket_status:'issued',utm_source:'person@example.org'}]}),
        {...joined,data:{...joined.data,welcome_sent_at:'2026-12-20T20:30:00Z'}});
    assert.equal(sent.welcomed,true);
    assert.equal(sent.welcomeLink,null);
    assert.equal(sent.ticket.status,'Issued');
    assert.ok(!sent.ticket.source.includes('@'));
    const old=await one(db(),{...joined,data:{...joined.data,join_closed:true}});
    assert.notEqual(old.state,'active');
    assert.ok(!old.ticket && !old.welcomeLink);
    const requested=await one(db(),{...joined,data:{...joined.data,membership_status:'pending'}});
    assert.equal(requested.welcomeLink,null);
});

import {readFileSync} from 'node:fs';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';
import * as noticeView from '../src/lib/notifications/joinNoticeView.mjs';
import { canUseWelcome, welcomeDraftKey } from '../src/lib/notifications/joinWelcome.mjs';

function load(file, dependencies){
    const source = readFileSync(file, 'utf8');
    const {outputText} = ts.transpileModule(source, {fileName:file,compilerOptions:{
        jsx:ts.JsxEmit.ReactJSX, module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,
    }});
    const exports={};
    new Function('exports','require','process', outputText)(exports, dependencies, {env:{
        NEXT_PUBLIC_SUPABASE_URL:'https://local.invalid',NEXT_PUBLIC_SUPABASE_ANON_KEY:'fixture',
        SUPABASE_SERVICE_ROLE_KEY:'fixture',
    }});
    return exports.default;
}

test('the current join renders the exact player, ticket and welcome links. Completion replaces the send action.',async()=>{
    const jsx = await import('react/jsx-runtime');
    const Actions = load('src/components/notifications/JoinNoticeActions.jsx', key=>({
        react:React, 'react/jsx-runtime':jsx,'../../lib/notifications/joinNoticeView.mjs':noticeView,
    })[key] || {});
    const render = notice => renderToStaticMarkup(React.createElement(Actions,{notice}));
    const active = await one(db());
    const html = render(active);
    assert.ok(html.includes('/members/'+player));
    assert.ok(html.includes('href="/hub/club-arena/clubs/'+club+'"'));
    for (const label of ['Player ID · 10017','Source · Referral','Campaign · Friday Night','Assigned Agent · My Agent',
        'Referred By · Host','Onboarding Help Needed','First Login · Complete','First Game · Pending','First Tournament · Pending']) {
        assert.ok(html.includes(label),label);
    }
    assert.ok(html.includes('welcomeNotice='+joined.id));
    assert.ok(html.includes('?ticket='+ticket+'#kings-club-tickets'));
    assert.ok(html.includes('Tournament Ticket') && html.includes('Pending'));
    const promoHtml = render(await one(db({tickets:[{...queue, offer_type:null}]})));
    assert.ok(promoHtml.includes('Promo Chips') && !promoHtml.includes('Tournament Ticket'));
    const chipsHtml = render(await one(db({tickets:[{...queue, offer_type:'chips25'}]})));
    assert.ok(chipsHtml.includes('Promo Chips') && !chipsHtml.includes('Tournament Ticket'));
    const sent=render({...active,welcomed:true});
    assert.ok(!sent.includes('Send Welcome') && sent.includes('Already Welcomed'));
    assert.ok(!render(await one(db({admin:false}))).includes('Open Ticket Queue'));
    const closed=render({...active,state:'none'});
    assert.ok(!closed.includes('Welcome') && !closed.includes('Ticket'));
});

test('linked dashboard uses the exact ticket ID, validates it, and refuses non-admin access', async () => {
    let staff=false, unavailable=false;
    const tickets = Array.from({length:100},(_,n)=>({id:id(n+10)})).concat([queue]);
    const db = {
        auth: {getUser:async()=>({data:{user:{id:viewer}}})},
        from(table){
            let rows=table==='club_invite_ticket_queue'?tickets:[];
            return {
                select(){return this;},order(){return this;},gte(){return this;},
                eq(k,v){rows=rows.filter(r=>r[k]===v);return this;},
                maybeSingle:async()=>({data:table==='profiles'?{is_admin:staff}:null}),
                limit:async n=>table==='club_invite_ticket_queue'&&unavailable?{error:{code:'denied'}}:{data:rows.slice(0,n)},
            };
        }
    };
    const admin=load('pages/api/admin/auth-health-data.js',key=>{
        if(key.endsWith('adminSecondFactor.js'))return {withAdminSecondFactor:handler=>handler};
        if(key.endsWith('supabaseServerClient'))return {createClient:()=>db};
        if(key.endsWith('apiRateLimit'))return {applyRateLimit:()=>true,LIMITS:{read:{}}};
        if(key.endsWith('operationalAlerts.mjs'))return {authorizedAlert:()=>false};
        return {reportApiError(){}};
    });
    async function call(ticketId){
        const res={setHeader(){},status(n){this.code=n;return this;},json(value){this.body=value;}};
        await admin({method:'GET',headers:{authorization:'Bearer fixture'},query:{view:'signup',section:'core',ticket:ticketId}},res);
        return res;
    }
    assert.equal((await call(ticket)).code,403);
    staff=true;
    assert.equal((await call('invalid')).code,400);
    assert.equal((await call()).body.kingsClubTickets.length,50);
    assert.deepEqual((await call(ticket)).body.kingsClubTickets,[queue]);
    assert.deepEqual((await call(id(999))).body.kingsClubTickets,[]);
    unavailable=true;
    assert.equal((await call(ticket)).code,503);
});

test('Messenger verifies the selected recipient and active admission before accepting an edited draft',async()=>{
    const source=readFileSync('pages/hub/messenger.js','utf8');
    const begin=source.indexOf('    const handleSendMessage =');
    const code=source.slice(begin,source.indexOf('    // Only the saved original operation',begin));
    const activeConversation={id:id(8),otherUser:{id:player}};
    const linkSuggestion={noticeId:joined.id,text:'Welcome!',recipientId:player};
    const welcomeKey=welcomeDraftKey(linkSuggestion,activeConversation,viewer);
    assert.ok(welcomeKey);
    assert.equal(welcomeDraftKey(linkSuggestion,{...activeConversation,is_group:true},viewer),null);
    assert.equal(welcomeDraftKey(linkSuggestion,{...activeConversation,otherUser:{id:id(42)}},viewer),null);
    const active={...joined,joinNotice:await one(db())};
    const requests=[],toasts=[];
    let row=active;
    const ctx={messages:[],user:{id:viewer}, activeConversation, activeConversationRef:{current:activeConversation}, authIdentityRef:{current:viewer},
        selectedWelcome:{current:welcomeKey}, linkSuggestion,welcomeKey,canUseWelcome,replyToMessage:null,
        sendLockRef:{current:null},sendOperationsRef:{current:new Map()}, continuity:{state:()=>({draft:{}})},
        authedFetch:async url=>({ok:url==='/api/notifications/feed?ids='+joined.id,json:async()=>({notifications:[row]})}),
        queueMessengerSend:async(text,options)=>requests.push(options.requestId),setToast:t=>toasts.push(t)};
    const send=new Function(...Object.keys(ctx),code+';return handleSendMessage;')(...Object.values(ctx));
    for(const bad of [null,{...active,user_id:id(12)},{...active,id:id(11)},
        {...active,joinNotice:{...active.joinNotice,playerId:id(22)}},
        {...active,joinNotice:{...active.joinNotice,welcomed:true}},
        {...active,joinNotice:{...active.joinNotice,canWelcome:false}},
        {...active,joinNotice:{...active.joinNotice,state:'none'}}]){
        row=bad;
        await send('Hi',{consumeDraft:true});
    }
    assert.equal(toasts.length,7);
    assert.deepEqual(requests,[]);
    row=active;
    await Promise.all([send('Edited welcome',{consumeDraft:true}),send('Edited welcome',{consumeDraft:true})]);
    assert.deepEqual(requests,[joined.id]);
    ctx.selectedWelcome.current=null;
    ctx.messages.push({sender_id:viewer,conversation_id:activeConversation.id,status:'failed',content:'Blocked',sendProblem:'Unavailable'});
    await send('Blocked',{consumeDraft:true});
    assert.equal(toasts.at(-1).message,'Unavailable');
    assert.equal(ctx.sendLockRef.current,null);
    await send('Unrelated text',{consumeDraft:true});
    assert.deepEqual(requests,[joined.id,undefined]);
});

test('feed includes staff summary only and marks actual usable tickets for the exact holder', async()=>{
    const item={...queue,offer_type:'ticket35',ticket_status:'issued',auto_payout_ticket_id:id(99),utm_medium:'cpc'};
    const activeTicket={id:id(99),status:'active',holder_id:player,club_id:club};
    const details={onboarding_complete:false,phone_verified:true,welcomed_by:'Helper',welcomed:true,
        events:[{note:'Private'}],history:[{confirmed_at:'2026-02-03'}],follow_up:{status:'handling',revision:1}};
    const active = await one(db({context:details, tickets:[item],issued:[activeTicket]}));
    assert.equal(active.ticket.unused,true);
    assert.equal(active.needsOnboarding,true);
    assert.equal(active.phoneVerified,true);
    assert.equal(active.welcomedBy,'Helper');
    assert.equal(active.returning,true);
    assert.equal(active.acquisition,'Ad');
    assert.equal(active.followUp.status,'handling');
    assert.doesNotMatch(JSON.stringify(active),/Private/);
    for (const bad of [{holder_id:id(9)},{club_id:id(22)},{status:'redeemed'},{redeemed_at:'now'},{cancelled_at:'now'}]) {
        const card=await one(db({tickets:[item],issued:[{...activeTicket,...bad}]}));
        assert.equal(card.ticket.unused,false);
    }
    assert.equal((await one(db({tickets:[{...item,auto_payout_expires_at:'2026-01-01'}],issued:[activeTicket]}))).ticket.unused,false);
    assert.equal((await one(db({context:null}))).stale,true);
    const regular=await one(db({context:{...details,can_manage:false}}));
    assert.ok(!regular.phoneVerified && !regular.welcomedBy && !regular.followUp && !regular.history && !regular.ticket);
});

test('only the welcome sender gets a direct, validated conversation link and no read data', async()=>{
    const receipt={welcomed:true,welcome_thread:id(81),read_at:'private',welcomed_at:'2026-12-21T00:00:00Z'};
    const sent=await one(db({context:receipt}));
    assert.equal(sent.welcomeConversation,'/hub/messenger?conversation='+id(81));
    assert.equal(sent.canWelcome,false);
    assert.doesNotMatch(JSON.stringify(sent),/private/);
    for (const context of [{...receipt,welcome_thread:'bad?id'}, {...receipt,welcome_thread:null}, {...receipt,welcomed:false}]) {
        assert.ok(!(await one(db({context}))).welcomeConversation);
    }
});

test('unresolved actions follow current authorizations, first hand, staff resolution and reopening', async()=>{
    const unresolved=noticeView.hasUnresolvedActions;
    const terminal={welcomed:true,first_game:true,onboarding_complete:true,follow_up:{revision:0,status:'open'}};
    const card=await one(db({context:terminal,tickets:[]}));
    assert.equal(unresolved(card),false);
    assert.equal(unresolved({...card,followUp:{revision:2,status:'open'}}),true);
    assert.equal(unresolved({...card,followUp:{revision:3,status:'handling',assigneeId:viewer}}),true);
    assert.equal(unresolved({...card,followUp:{revision:4,status:'closed'}}),false);
    assert.equal(unresolved({...card,needsOnboarding:true}),true);
    assert.equal(unresolved({...card,bonusStatus:'Pending'}),true);
    assert.equal(unresolved({...card,ticket:{status:'Review Needed'}}),true);
    assert.equal(unresolved({...card,ticket:{status:'Expired'}}),false);
    assert.equal(unresolved({...card,needsOnboarding:true,stale:true}),false);
    assert.equal(unresolved({...card,needsOnboarding:true,state:'none'}),false);
    assert.equal(unresolved({requested:true,state:'pending',canReview:true}),true);
    assert.equal(unresolved({requested:true,state:'pending',canReview:false}),false);
    const played=await one(db({context:{...terminal,first_game:false},tickets:[{...queue,first_hand_played:true}]}));
    assert.equal(played.firstHand,true);
    assert.equal(played.needsOnboarding,false);
    const noMatch=await one(db({context:{...terminal,first_game:null},tickets:[{...queue,first_hand_played:true,invite_code:'OTHER'}]}));
    assert.equal(noMatch.firstHand,null);
});

test('current ticket outcomes use the linked holder and club while payout decisions stay in the queue',async()=>{
    const item={...queue,offer_type:'ticket35',ticket_status:'issued',auto_payout_ticket_id:id(98)};
    const issued={id:id(98),holder_id:player,club_id:club};
    for (const [evidence,status] of [
        [{status:'redeemed'},'Redeemed'],[{cancelled_at:'2026-12-17T12:00:00Z'},'Cancelled'],
        [{status:'expired'},'Expired'],[{holder_id:id(91),status:'redeemed'},'Issued'],
    ]) {
        const card=await one(db({tickets:[item],issued:[{...issued,...evidence}]}));
        assert.equal(card.ticket.status,status);
        assert.equal(card.ticket.unused,false);
        assert.equal(card.ticket.url,'/admin/signup-health?ticket='+ticket+'#kings-club-tickets');
    }
    for (const auto_payout_status of ['paused','insufficient_promo_balance']) {
        const card=await one(db({tickets:[{...queue,auto_payout_status}]}));
        assert.equal(card.ticket.status,'Review Needed');
    }
});

test('automatic welcome evidence without a manual notice timestamp retires both welcome prompts but preserves other work', async () => {
    const { welcomeRecipients } = await import('../src/lib/notifications/joinWelcomeBatch.mjs');
    const { memberActions } = await import('../src/lib/notifications/joinNoticeView.mjs');
    const { canUseWelcome } = await import('../src/lib/notifications/joinWelcome.mjs');
    const [row] = await enrichClubJoinNotices(db({ context: {
        welcomed:true, welcomed_at:'2026-12-30T17:20:57Z', welcome_thread:id(11), onboarding_complete:false,
    }}), [joined], viewer);
    assert.equal(row.data.welcome_sent_at, undefined);
    assert.equal(row.joinNotice.welcomed, true);
    assert.equal(row.joinNotice.canWelcome, false);
    assert.equal(row.joinNotice.welcomeLink, null);
    assert.equal(row.joinNotice.welcomeConversation, '/hub/messenger?conversation='+id(11));
    assert.equal(canUseWelcome(row,viewer,player,joined.id),false);
    assert.deepEqual(welcomeRecipients([row],viewer),[]);
    assert.ok(!memberActions(row.joinNotice).includes('Welcome Player'));
    assert.ok(memberActions(row.joinNotice).includes('Help With Onboarding'));
});
