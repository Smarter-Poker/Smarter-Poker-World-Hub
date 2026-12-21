import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const viewer = randomUUID(), notificationId = randomUUID(), other = randomUUID();
const valid = {notificationId, operationId:randomUUID(), status:'handling', revision:2, assigneeId:viewer, note:'  Call Later  '};
const source = readFileSync(new URL('../pages/api/notifications/join-follow-up.js',import.meta.url),'utf8')
    .replace(/^import .+$/gm,'').replace(/^export (default )?/gm,'');
function fixture() {
    const calls = [];
    const db = {
        result:{data:'saved'},
        async rpc(name,args) { calls.push([name,args]); return this.result; },
    };
    const route = new Function('createClient','applyRateLimit','getServerUserWithFallback',source+'\nreturn handler;')(
        ()=>db,()=>true,async req=>({user:req.auth ? {id:viewer} : null}),
    );
    return { db, calls, async call(method,input=valid,auth=true) {
        const res = { setHeader(key,value){this[key]=value;},status(code){this.code=code;return this;},json(data){this.body=data;} };
        await route({method,body:input,query:input,auth},res);
        assert.equal(res['Cache-Control'],'private, no-store');
        return res;
    }};
}

test('only the authenticated current recipient can open a staff editor, and only the explicit private projection returns',async()=>{
    const {call,db,calls}=fixture();
    assert.equal((await call('PUT')).code,405);
    assert.equal((await call('GET',valid,false)).code,401);
    assert.equal((await call('GET',{notificationId:[notificationId]})).code,400);
    assert.equal(calls.length,0);
    const row = {can_manage:true, notification_id:notificationId, phone_verified:true,
        events:[{note:'Private Staff Note'}], staff:[{id:viewer}], follow_up:{revision:1,status:'open'}};
    for (const bad of [null,{...row,can_manage:false},{...row,notification_id:other}]) {
        db.result={data:bad ? [bad] : []};
        const result = await call('GET');
        assert.equal(result.code,403);
        assert.doesNotMatch(JSON.stringify(result.body),/Private Staff Note/);
    }
    db.result={data:[row]};
    const result=await call('GET',{notificationId,viewerId:other});
    assert.deepEqual(result.body,{viewerId:viewer,followUp:row.follow_up,events:row.events,staff:row.staff});
    assert.deepEqual(calls.at(-1),['club_join_follow_up_context',{p_viewer:viewer,p_notices:[notificationId],p_details:true}]);
});

test('staff save refuses stale or ambiguous requests and cannot accept caller authority or log private errors',async()=>{
    const {call,db,calls}=fixture();
    assert.equal((await call('POST',valid,false)).code,401);
    for (const change of [{operationId:''},{notificationId:123},{revision:-1},{revision:0.1},{status:'approved'},
        {status:'open'},{assigneeId:null},{assigneeId:{}},{note:'x'.repeat(501)},{note:'\0'},{note:123}]) {
        assert.equal((await call('POST',{...valid,...change})).code,400);
    }
    assert.equal(calls.length,0);
    const result = await call('POST',{...valid,viewerId:other,actorId:other,playerId:other,role:'admin'});
    assert.deepEqual(result.body,{saved:true,viewerId:viewer});
    assert.deepEqual(calls[0],['save_club_join_follow_up',{p_viewer:viewer,p_notice:notificationId,
        p_revision:2,p_operation:valid.operationId,p_status:'handling',p_assignee:viewer,p_note:'Call Later'}]);
    for(const [data,code] of [['forbidden',403],['invalid',400],['stale',409],[null,503],['queued',503]]) {
        db.result={data};
        assert.equal((await call('POST')).code,code);
    }
    db.result={error:new Error('PRIVATE NOTE')};
    for(const method of ['GET','POST']) {
        const failed=await call(method);
        assert.equal(failed.code,503);
        assert.doesNotMatch(JSON.stringify(failed.body),/PRIVATE NOTE/);
    }
});

test('mounted staff escalation requires another eligible operator and a reason, then blocks a stale retry',async()=>{
    const React=await import('react');
    const jsx=await import('react/jsx-runtime');
    const {create,act}=await import('react-test-renderer');
    const {transformSync}=await import('esbuild');
    const component=readFileSync(new URL('../src/components/notifications/JoinFollowUp.jsx',import.meta.url),'utf8');
    const {code}=transformSync(component,{loader:'jsx',jsx:'automatic',format:'cjs'});
    const module={exports:{}};
    const mocks={react:React,'react/jsx-runtime':jsx,
        '../../lib/authUtils':{getAuthUser:()=>({id:viewer}),getAccessToken:async()=>'fixture'}};
    const events=[],writes=[];
    const summary={status:'open',revision:2,assigneeId:null};
    const runtime={addEventListener(){},removeEventListener(){},dispatchEvent:e=>events.push(e.detail.id)};
    const fetch=async(url,options)=>{
        assert.equal(options.cache,'no-store');
        if (options.method==='GET') return Response.json({viewerId:viewer,followUp:summary,events:[],staff:[
            {id:viewer,name:'Current'},{id:other,name:'Another'}]});
        writes.push(JSON.parse(options.body));
        return Response.json({}, {status:409});
    };
    new Function('require','module','window','document','fetch',code)(key=>mocks[key],module,runtime,runtime,fetch);
    let view;
    await act(async()=>{view=create(React.createElement(module.exports.default,{summary,notificationId,viewerId:viewer}));});
    const field=name=>view.root.findAllByType(name)[0];
    const edit=(name,values)=>act(()=>field(name).props.onChange({target:values}));
    await act(async()=>field('details').props.onToggle({currentTarget:{open:true}}));
    edit('input',{checked:true});
    assert.deepEqual(field('select').findAllByType('option').map(o=>o.props.value),['',other]);
    edit('select',{value:other});
    assert.equal(field('button').props.disabled,true);
    edit('textarea',{value:'Need Help'});
    assert.equal(field('button').props.disabled,false);
    const save=field('button').props.onClick;
    await act(async()=>Promise.all([save(),save()]));
    assert.equal(writes.length,1);
    assert.deepEqual(writes[0],{notificationId,revision:2,operationId:writes[0].operationId,status:'handling',
        assigneeId:other,note:'Escalated · Need Help'});
    assert.ok(writes[0].operationId);
    assert.equal(field('fieldset').props.disabled,true);
    assert.deepEqual(events,[notificationId]);
    act(()=>view.unmount());
});
