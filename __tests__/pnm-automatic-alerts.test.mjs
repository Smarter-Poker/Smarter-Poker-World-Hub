import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import React from 'react';
import renderer from 'react-test-renderer';

function load(file, imports, globals={}) {
    const js = ts.transpileModule(readFileSync(file,'utf8'), {fileName:file, compilerOptions:{
        jsx:ts.JsxEmit.React, esModuleInterop:true, target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.CommonJS
    }}).outputText;
    const out = {};
    Function('exports','require',...Object.keys(globals),js)(out, key => imports[key.split('/').pop()] || {},...Object.values(globals));
    return out.default;
}
const valid = {account:'me', background_enabled:true, enabled:true,push_enabled:true, center_lat:41,center_lng:-88,
    distance_mi:50,days:['Tue'],game_types:['NLH'],min_buyin:0,max_buyin:100};
test('only an authenticated, explicitly enrolled device can arm fixed-center push and stale writes fail closed',async()=>{
    let saved, enrolled=false, conflict=false;
    const db={from(table){
        let write;
        return {select(){return this;}, limit(){return this;}, eq(k,v){
            if(k==='user_id')assert.equal(v,'me');
            if(k==='updated_at')assert.equal(v,saved.updated_at);
            return this;
        },insert(row){write=row;return this;},update(row){write=row;return this;},
        async maybeSingle(){
            if(table==='push_subscriptions') return {data:enrolled?{id:1}:null};
            assert.equal(table,'tournament_alert_preferences');
            if(write && conflict)return {data:null};
            if(write)saved={...saved,...write};
            return {data:saved};
        }};
    }};
    const handler = load('pages/api/poker/tournament-alerts.js',{
        serviceRoleKey:{requireServiceRoleKey:()=>''}, serverAuth:{getServerUserWithFallback:async()=>({user:{id:'me'}})},
        supabaseServerClient:{createClient:()=>db},apiRateLimit:{applyRateLimit:()=>true,LIMITS:{}},
        'pacedRouteBudget.mjs':{TOURNAMENT_ALERTS_SAVE:{limit:1}},cors:{applyCors:()=>true},
        apiErrorHandler:{reportApiError(e){throw e;}}
    });
    async function post(body,auth=true){
        const response={setHeader(){},status(code){this.code=code;return this;},json(data){this.data=data;}};
        await handler({method:'POST',headers:auth?{authorization:'Bearer fixture'}:{},body},response);
        return response.code;
    }
    assert.equal(await post(valid,false),401);
    assert.equal(await post({...valid,account:'other'}),403);
    assert.equal(await post(valid),409);
    enrolled=true;
    for(const invalid of [{center_lat:null},{center_lng:181},{days:['Funday']},{game_types:['any']},
        {distance_mi:151},{distance_mi:0},{max_buyin:-1},{min_buyin:101},{push_enabled:false}]){
        assert.equal(await post({...valid,...invalid}),400);
    }
    assert.equal(saved,undefined);
    assert.equal(await post({...valid,user_id:'another'}),200);
    assert.equal(saved.user_id,'me');
    assert.equal(saved.min_buyin,0);
    assert.deepEqual(saved.days,['Tue']);
    assert.equal(await post({push_enabled:false}),409);
    assert.equal(await post(valid),409);
    conflict=true;
    assert.equal(await post({...valid,version:saved.updated_at}),409);
    conflict=false;
    enrolled=false;
    assert.equal(await post({account:'me',background_enabled:false}),200);
    assert.equal(saved.center_lat,null);
    assert.equal(saved.center_lng,null);
    assert.equal(saved.enabled,false);
});
test('signed-in Alerts waits for enrollment and confirmed save, restores without writing and supports opt-out',async()=>{
    const calls=[];
    let row=null,ok=false, registered=false;
    const Alerts=load('src/components/poker-near-me/TournamentAlerts.jsx',{
        'alertSchedule.mjs':{alertDates:()=>['2026-12-28'],loadAlertSchedule:async()=>[]},
        react:React, 'push-client':{enablePush:async()=>({ok:registered})},
        authUtils:{getFreshAccessToken:async()=>'session'},
        PokerNearMeConsole:{PokerNearMePanelShell:'section',PokerNearMeConsoleIcon:()=>null}
    },{window:{addEventListener(){},removeEventListener(){}},localStorage:{getItem(){return null;},setItem(){}},
        fetch:async(url,options)=>{
            assert.equal(url,'/api/poker/tournament-alerts');
            if(options.method==='POST'){
                const body=JSON.parse(options.body);
                calls.push(body);
                if(!ok)return {ok:false,json:async()=>({error:'Save failed'})};
                row={...body,notify_via_push:body.push_enabled,user_id:'me',updated_at:'stamp',preferred_formats:[]};
            }
            return {ok:true,json:async()=>({prefs:row,synced:true})};
        }});
    let tree;
    const mount=()=>renderer.act(async()=>{tree=renderer.create(React.createElement(Alerts,{
        userId:'me',authToken:'session',userLocation:{lat:41,lng:-88}
    }));});
    const click=label=>renderer.act(async()=>{await tree.root.findAllByType('button').find(b=>b.children.includes(label)).props.onClick();});
    await mount();
    const toggle = tree.root.findByProps({className:'ta-toggle'});
    assert.deepEqual(toggle.children,['Off']);
    assert.equal(toggle.props['aria-pressed'],false);
    await click('Enable Automatic Push');
    assert.equal(calls.length,0);
    registered=true;
    await click('Enable Automatic Push');
    assert.equal(tree.root.findByProps({role:'alert'}).children[0],'Save failed');
    ok=true;
    await click('Enable Automatic Push');
    assert.equal(calls[1].center_lat,41);
    assert.equal(calls[1].distance_mi,50);
    assert.equal(calls[1].background_enabled,true);
    renderer.act(()=>tree.unmount());
    await mount();
    assert.equal(calls.length,2);
    await click('On');
    assert.equal(calls[2].background_enabled,false);
    assert.equal(calls[2].center_lat,null);
    renderer.act(()=>tree.unmount());
});

test('area-only updates require a current active account and preserve all tournament filters',async()=>{
    let row={user_id:'me',enabled:true,notify_via_push:true,days:['Thu'],preferred_formats:['PLO'],
        max_buyin:150,updated_at:'2026-01-01T00:00:00Z'};
    const db={from(name){
        assert.equal(name,'tournament_alert_preferences');
        let matched=true,patch;
        return {update(changes){patch=changes;return this;},select(){return this;},
            eq(field,value){matched=matched && row[field]===value;return this;},
            async maybeSingle(){if(!matched)return {data:null}; row={...row,...patch};return {data:row};}};
    }};
    const handler=load('pages/api/poker/tournament-alerts.js',{
        serviceRoleKey:{requireServiceRoleKey:()=>''},serverAuth:{getServerUserWithFallback:async()=>({user:{id:'me'}})},
        supabaseServerClient:{createClient:()=>db},apiRateLimit:{applyRateLimit:()=>true,LIMITS:{}},
        'pacedRouteBudget.mjs':{TOURNAMENT_ALERTS_SAVE:{limit:1}},cors:{applyCors:()=>true},
        apiErrorHandler:{reportApiError(e){throw e;}}
    });
    const post=async body=>{
        const res={setHeader(){},status(n){this.code=n;return this;},json(){}};
        await handler({method:'POST',headers:{authorization:'Bearer fixture'},body},res);
        return res.code;
    };
    const body={search_area:true,account:'me',version:row.updated_at,center_lat:40,center_lng:-80,distance_mi:10,days:[],max_buyin:0};
    assert.equal(await post({...body,account:'other'}),403);
    assert.equal(await post({...body,distance_mi:151}),400);
    assert.equal(await post({...body,center_lat:null}),400);
    assert.equal(await post(body),200);
    assert.deepEqual([row.center_lat,row.center_lng,row.distance_mi,row.max_buyin,row.days,row.preferred_formats],[40,-80,10,150,['Thu'],['PLO']]);
    assert.equal(await post(body),409);
    row.enabled=false;
    assert.equal(await post({...body,version:row.updated_at}),409);
    assert.equal(row.enabled,false);
});

test('automatic area sync sends only the latest choice, and never arms an inactive account',async()=>{
    const {syncAlertArea}=await import('../src/lib/poker-near-me/syncAlertArea.mjs');
    let point={source:'pin',lat:41,lng:-87,time:Date.now(),account:'owner',radius:50};
    let prefs={user_id:'owner',updated_at:'2026-01-01T00:00:00Z',enabled:false,notify_via_push:false};
    const writes=[], notices=[];
    const sync=()=>syncAlertArea({account:'owner', read:()=>point,token:async()=>'fixture',notify:r=>notices.push(r),
        send:async(url,options)=>{
            if (options.method==='POST'){
                const update=JSON.parse(options.body);
                writes.push(update);
                prefs={...prefs,...update};
            }
            return {ok:true,json:async()=>({prefs,synced:true})};
        }});
    await sync();
    assert.equal(writes.length,0);
    prefs.enabled=prefs.notify_via_push=true;
    point={...point,radius:25};
    const first=sync();
    point={...point,radius:10};
    await Promise.all([first,sync()]);
    await sync();
    assert.equal(writes.length,1);
    assert.equal(writes[0].distance_mi,10);
    assert.equal(notices[0].center_lat,41);
    assert.equal('background_enabled' in writes[0],false);
    point={...point,account:'different',lat:40};
    await sync();
    assert.equal(writes.length,1);
});
