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
