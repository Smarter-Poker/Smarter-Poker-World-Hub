import * as windowRules from '../src/lib/poker-near-me/alertWindow.mjs';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import React from 'react';
import renderer from 'react-test-renderer';
import * as value from '../src/lib/poker-near-me/tournamentValue.mjs';
import * as games from '../src/components/poker-near-me/normalize-game.js';
import * as discovery from '../src/lib/poker-near-me/localDiscovery.mjs';
import * as foreground from '../src/lib/poker-near-me/showTournamentMatch.mjs';

function load(file, imports, globals = {}) {
    const code = ts.transpileModule(readFileSync(file,'utf8'), {fileName:file, compilerOptions:{
        jsx:ts.JsxEmit.React, esModuleInterop:true, target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.CommonJS,
    }}).outputText;
    const out = {};
    Function('exports','require',...Object.keys(globals),code)(out,
        key => imports[key.split('/').pop()] || {}, ...Object.values(globals));
    return out.default;
}

const digest = 'abcd4321-abcd-4abc-8abc-123456789abc';
const stamp = '2026-12-28T14:00:00Z';
const sent = '2026-12-28T14:00:19Z';

test('history uses the authenticated account on every query and never treats a bell row as a push receipt', async () => {
    const tables = new Set();
    const rows = {
        pnm_follow_alert_deliveries:[
            {notification_id:'one',alert_key:'tournament-digest:'+digest,delivered_at:stamp},
            {notification_id:'two',alert_key:'tournament-digest:other',delivered_at:stamp},
        ],
        notifications:[
            {id:'one',digest,venue:'123',total:'4',message:'Tournament Name',metadata:'private'},
            {id:'two',digest,venue:'../../private',total:'1'},
        ],
        push_outbox:[{related_entity_id:'one',status:'sent',sent_at:sent,failure_reason:'private'}],
        push_subscriptions:[{id:'private'}],
    };
    let fail;
    const db = {from(name){
        tables.add(name);
        const filters = {};
        return {
            select(){return this;},eq(k,v){filters[k]=v;return this;},like(k,v){filters[k]=v;return this;},
            order(){return this;},limit(n){filters.limit=n;return this;},in(k,v){filters[k]=v;return this;},
            then(resolve,reject){
                try {
                    assert.equal(filters[name==='push_outbox'?'recipient_user_id':'user_id'],'player');
                    if(name==='pnm_follow_alert_deliveries'){
                        assert.equal(filters.limit,10);
                        assert.equal(filters.alert_key,'tournament-digest:%');
                    } else if(name==='push_subscriptions') assert.equal(filters.is_active,true);
                    else {
                        assert.equal(filters.type || filters.event,'pnm_follow_update');
                        assert.deepEqual(filters.id || filters.related_entity_id,rows.pnm_follow_alert_deliveries.slice(0,10).map(row=>row.notification_id));
                    }
                    resolve(name===fail?{error:{message:'private'}}:{data:rows[name]});
                } catch(error){reject(error);}
            },
        };
    }};
    const handler=load('pages/api/poker/tournament-alerts.js',{
        serviceRoleKey:{requireServiceRoleKey:()=>''},supabaseServerClient:{createClient:()=>db},
        serverAuth:{getServerUserWithFallback:async()=>({user:{id:'player'}})},
        apiRateLimit:{applyRateLimit:()=>true,LIMITS:{read:{}}},cors:{applyCors:()=>true},
    });
    async function get(auth=true){
        const res={setHeader(k,v){if(k==='Cache-Control')assert.equal(v,'private, no-store');},
            status(code){this.code=code;return this;},json(body){this.body=body;}};
        await handler({method:'GET',query:{history:'true',account:'other'},headers:auth?{authorization:'Bearer test'}:{}},res);
        return res;
    }
    assert.equal((await get(false)).code,401);
    assert.equal(tables.size,0);
    assert.deepEqual((await get()).body,{success:true,account:'player',registered:true,
        items:[{digest,total:4,venue:'123',message:'Tournament Name',created:stamp,sent,status:'sent'}]});
    assert.equal(tables.size,4);
    rows.pnm_follow_alert_deliveries[0].digest_horizon_hours=168;
    const removed = rows.notifications.shift();
    const cleared = (await get()).body;
    assert.equal(cleared.weeklyUntil,'2027-01-04T14:00:00.000Z');
    assert.deepEqual(cleared.items,[]);
    rows.notifications.unshift(removed);
    assert.equal((await get()).body.items[0].frequency,'weekly');
    rows.push_outbox[0].status='failed';
    rows.notifications[0].venue='../../private';
    const [failed]=(await get()).body.items;
    assert.equal(failed.status,'failed');
    assert.equal(failed.sent,null);
    assert.equal(failed.venue,null);
    fail='push_outbox';
    assert.equal((await get()).body.items[0].status,'unknown');
    fail='pnm_follow_alert_deliveries';
    assert.equal((await get()).code,503);
    fail=null;
    // Deliberately over-return from the database. Both downstream reads and
    // the response must stay bounded even if the upstream limit is missed.
    const first=rows.pnm_follow_alert_deliveries[0];
    rows.pnm_follow_alert_deliveries=Array.from({length:16},(_,i)=>({...first,notification_id:String(i)}));
    rows.notifications=rows.pnm_follow_alert_deliveries.map(({notification_id})=>({...rows.notifications[0],id:notification_id}));
    assert.equal((await get()).body.items.length,10);
    rows.pnm_follow_alert_deliveries=[];
    assert.deepEqual((await get()).body.items,[]);
});

test('real Alerts component limits history to its account, explains distance and clears old matches on radius change',async()=>{
    let reads=0, owner='me';
    const Alerts=load('src/components/poker-near-me/TournamentAlerts.jsx',{
        'alertSchedule.mjs':{alertDates:()=>['2026-12-28'],loadAlertSchedule:async()=>[{id:528,venue_id:12,tournament_name:'Deepstack',buy_in:60,
            timezone:'Etc/UTC',event_date:new Date(Date.now()+3600000).toISOString().slice(0,10),
            start_time:new Date(Date.now()+3600000).toISOString().slice(11,16)}]},
        react:React,'alertPrompt.mjs':{rememberAlerts(){}}, authUtils:{getFreshAccessToken:async()=>'session'},
        'alertWindow.mjs':windowRules,'tournamentValue.mjs':value,'normalize-game':games,
        'showTournamentMatch.mjs':foreground,'localDiscovery.mjs':discovery,
        PokerNearMeConsole:{PokerNearMePanelShell:'section',PokerNearMeConsoleIcon:()=>null},
    },{window:new EventTarget(),localStorage:{getItem:()=>null,setItem(){}},
        fetch:async(url,opts)=>{
            assert.ok(!opts.method);
            if(url.endsWith('?history=true')){
                reads++;
                assert.equal(opts.cache,'no-store');
                return {ok:true,json:async()=>({account:owner,registered:true,items:[
                    {digest,total:4,venue:'123',status:'sent',created:stamp,sent},
                    {digest:'cfbd23',total:2,status:'failed',created:stamp,frequency:'weekly'},
                ]})};
            }
            return {ok:true,json:async()=>({prefs:{user_id:'me',enabled:true,notify_via_push:true,
                distance_mi:25,days:[],center_lat:41,center_lng:-87,updated_at:stamp}})};
        }});
    const element=(radius,userId='me')=>React.createElement(Alerts,{
        userId,authToken:'session',userLocation:{lat:41,lng:-87},searchRadius:radius,
        venues:[{id:12,latitude:41.25,longitude:-87}],
    });
    let tree;
    const text=()=>JSON.stringify(tree.toJSON());
    const press=label=>renderer.act(async()=>{tree.root.findAllByType('button').find(b=>b.children.some(child=>typeof child==='string' && child.trim()===label)).props.onClick();});
    await renderer.act(async()=>{tree=renderer.create(element(25));});
    assert.match(text(),/Deepstack/);
    assert.match(text(),/tournament_ids=528%7E/);
    assert.doesNotMatch(text(),/calendar-feed\?venue_id=12/);
    assert.match(text(),/17\.3/);
    assert.equal(reads,0);
    await press('Alert History');
    assert.equal(reads,1);
    assert.match(text(),/Push Sent/);
    assert.match(text(),/Weekly Digest/);
    const recovery=tree.root.findAllByType('a').find(a=>a.children.join('').includes('Check Devices And Quiet Hours'));
    assert.equal(recovery.props.href,'/hub/settings/notifications');
    assert.ok(text().includes('/hub/venues/123?pnm_digest='+digest));
    await renderer.act(async()=>{tree.update(element(10));});
    assert.doesNotMatch(text(),/Deepstack/);
    assert.match(text(),/No Tournaments Match/);
    owner='another-account';
    await press('Refresh History');
    assert.match(text(),/Could Not Load Alert History/);
    assert.ok(!text().includes(digest));
    await renderer.act(async()=>{tree.update(element(10,null));});
    assert.doesNotMatch(text(),/Alert History/);
    await renderer.act(async()=>tree.unmount());
});

test('a delayed preference read cannot put the digest back on yesterday’s radius',async()=>{
    let resolveRead;
    const data=new Promise(resolve=>{resolveRead=resolve;});
    const events=new EventTarget();
    const Alerts=load('src/components/poker-near-me/TournamentAlerts.jsx',{
        'alertSchedule.mjs':{alertDates:()=>['2026-12-28'],loadAlertSchedule:async()=>[]},
        react:React,'alertPrompt.mjs':{rememberAlerts(){}}, authUtils:{getFreshAccessToken:async()=>'session'},
        PokerNearMeConsole:{PokerNearMePanelShell:'section',PokerNearMeConsoleIcon:()=>null},
    },{window:events,localStorage:{getItem:()=>null,setItem(){}},
        fetch:async()=>({ok:true,json:()=>data})});
    let tree;
    await renderer.act(async()=>{tree=renderer.create(React.createElement(Alerts,{
        userId:'me',authToken:'session',userLocation:{lat:41,lng:-87},searchRadius:25,
    }));});
    const prefs={user_id:'me',enabled:true,notify_via_push:true,days:[],
        center_lat:41,center_lng:-87,distance_mi:50,updated_at:stamp};
    await renderer.act(async()=>{
        const event=new Event('pnm:alert-area-saved');
        event.detail={...prefs,distance_mi:25,updated_at:sent};
        events.dispatchEvent(event);
        resolveRead({prefs});
    });
    assert.match(JSON.stringify(tree.toJSON()),/Automatic Alerts On · 25 Mi/);
    assert.match(JSON.stringify(tree.toJSON()),/No Schedule Available To Preview/);
    await renderer.act(async()=>tree.unmount());
});

test('weekly preview respects named and numeric venue restrictions, shows every match and restores saved push filters without a write',async()=>{
    const at = new Date(Date.now()+3*86400000);
    const rows = Array.from({length:12},(_,i)=>({
        id:100+i,venue_id:i<10?12:i===10?13:14,venue_name:i===10?'East Room':'Other',
        tournament_name:'Weekly Event '+i,game_type:'NLH',buy_in:60,timezone:'Etc/UTC',
        event_date:at.toISOString().slice(0,10),start_time:at.toISOString().slice(11,16),
    }));
    const writes=[];
    const Alerts=load('src/components/poker-near-me/TournamentAlerts.jsx',{
        'alertSchedule.mjs':{alertDates:(_,cadence)=>[cadence],loadAlertSchedule:async()=>rows},
        react:React,'alertPrompt.mjs':{rememberAlerts(){}}, authUtils:{getFreshAccessToken:async()=>'session'},
        'alertWindow.mjs':windowRules,'tournamentValue.mjs':value,'normalize-game':games,
        'showTournamentMatch.mjs':foreground,'localDiscovery.mjs':discovery,
        PokerNearMeConsole:{PokerNearMePanelShell:'section',PokerNearMeConsoleIcon:()=>null},
    },{window:new EventTarget(),localStorage:{getItem:()=>null,setItem(){}},
        fetch:async(url,opts)=>{
            if(opts.method) writes.push(opts.method);
            return {ok:true,json:async()=>({prefs:{user_id:'me',enabled:true,notify_via_push:true,
                distance_mi:25,days:[],preferred_formats:['NLH'],digest_frequency:'weekly',
                venues_filter:['12',' east ROOM '],center_lat:41,center_lng:-87,updated_at:stamp}})};
        }});
    let tree;
    const text=()=>JSON.stringify(tree.toJSON());
    const press=label=>renderer.act(async()=>{tree.root.findAllByType('button').find(b=>b.children.some(child=>typeof child==='string' && child.trim()===label)).props.onClick();});
    try {
        await renderer.act(async()=>{tree=renderer.create(React.createElement(Alerts,{
            userId:'me',authToken:'session',userLocation:{lat:41,lng:-87},searchRadius:25,
            venues:[12,13,14].map(id=>({id,latitude:41.25,longitude:-87})),
        }));});
        assert.match(text(),/Saved Push Filters/);
        assert.match(text(),/Show All 11 Matches/);
        assert.doesNotMatch(text(),/Weekly Event 10/);
        await press('Show All 11 Matches');
        assert.match(text(),/Weekly Event 10/);
        assert.doesNotMatch(text(),/Weekly Event 11/);
        await press('Show First 10');
        assert.doesNotMatch(text(),/Weekly Event 10/);
        await press('Daily');
        assert.match(text(),/Preview Changes Only/);
        assert.doesNotMatch(text(),/Weekly Event/);
        await press('Restore Saved Filters');
        assert.match(text(),/Show All 11 Matches/);
        assert.doesNotMatch(text(),/Preview Changes Only/);
        assert.deepEqual(writes,[]);
    } finally { await renderer.act(async()=>tree?.unmount()); }
});
