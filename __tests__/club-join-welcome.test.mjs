import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {isUuid} from '../src/lib/security/postgrestInput.mjs';
import {
    welcomeRecipients, welcomePreview, validPreview, sendWelcomePreview,
} from '../src/lib/notifications/joinWelcomeBatch.mjs';

const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12,'0');
const actor = id(1000);
const join = n => ({id:id(n),user_id:actor,actor_name:'Player'+n,joinNotice:{
    playerId:id(n+100),playerNumber:String(n),clubName:'Club',clubId:id(1111),
    state:'active',canWelcome:true,welcomeLink:'/hub/messenger',
}});
const preview = rows => welcomePreview(welcomeRecipients(rows,actor),'Hi {player} from {club}');
const ok = payload => ({ok:true,status:200,json:async()=>({success:true,...payload})});
const failure = (status,code) => ({ok:false,status,json:async()=>({success:false,code})});
function transport(rows,{start,send}={}) {
    const starts = [], messages = [], reads = [];
    let signedIn = actor;
    const request = async (url,options) => {
        if (url.startsWith('/api/notifications/feed?ids=')) {
            assert.equal(options.cache,'no-store');
            reads.push(url.split('=')[1].split(','));
            return ok({notifications:rows});
        }
        assert.equal(options.method,'POST');
        const body=JSON.parse(options.body);
        if (url==='/api/messenger/start-conversation') {
            starts.push(body);
            return start ? start(body) : ok({conversationId:id(88)});
        }
        assert.equal(url,'/api/messenger/send-message');
        messages.push(body);
        return send ? send(body) : ok({msgId:id(999),requestId:body.requestId,replayed:false});
    };
    return {starts,messages,reads,request,currentActor:()=>signedIn,switchUser:()=>{signedIn=id(999);}};
}

test('preview excludes requests, closed or welcomed members, other viewers, duplicate players and unapproved rows',()=>{
    const row = join(1);
    const invalid = [{state:'pending'},{requested:true},{welcomed:true},{canWelcome:false},{playerId:'bad'}]
        .map(patch=>({...row,joinNotice:{...row.joinNotice,...patch}}));
    assert.deepEqual(preview([...invalid,{...row,user_id:id(11)}]),[]);
    const people = welcomeRecipients([row,{...row,id:id(99)},join(2)],actor);
    assert.equal(people.length,2);
    people[0].player = '$1 {club}';
    assert.equal(welcomePreview(people,'{player} · {club}')[0].text,'$1 {club} · Club');
    assert.equal(validPreview(welcomePreview(people,'   ')),false);
    assert.equal(validPreview(welcomePreview(people,'{player}'.repeat(250))),false);
    assert.equal(preview(Array.from({length:45},(_,i)=>join(i+1))).length,30);
});

test('each approved preview uses its own exact operation and only once per admission',async()=>{
    const rows=[join(1),join(2)];
    const io=transport([...rows,join(3)]);
    const confirmed=preview(rows);
    assert.deepEqual(io.messages,[]);
    const results=await sendWelcomePreview(confirmed,io);
    assert.deepEqual(results.map(r=>r.status),['Sent','Sent']);
    assert.deepEqual(io.reads,[[id(1),id(2)]]);
    assert.deepEqual(io.starts,rows.map(r=>({otherUserId:r.joinNotice.playerId,welcomeNotice:r.id})));
    assert.deepEqual(io.messages.map(m=>[m.requestId,m.content,m.conversationId]),[
        [id(1),'Hi Player1 from Club',id(88)], [id(2),'Hi Player2 from Club',id(88)],
    ]);
    await assert.rejects(sendWelcomePreview([...confirmed,confirmed[0]],io));
    assert.equal(io.messages.length,2);
});

test('recheck the whole selection before opening any DM, never send as a switched account',async()=>{
    const pending=join(1);
    for (const changed of [{...pending,user_id:id(999)},{...pending,actor_name:'Renamed'},join(2),
        ...[{state:'none'},{welcomed:true},{canWelcome:false},{playerId:id(999)},{clubId:id(999)}]
            .map(patch=>({...pending,joinNotice:{...pending.joinNotice,...patch}}))]) {
        const io=transport([changed]);
        await sendWelcomePreview(preview([pending]),io);
        assert.equal(io.starts.length,0);
    }
    const io=transport([pending],{start:()=>{io.switchUser();return ok({conversationId:id(7)});}});
    await sendWelcomePreview(preview([pending]),io);
    assert.equal(io.messages.length,0);
    await assert.rejects(sendWelcomePreview(preview([pending]),io),/Account Changed/);
});

test('preserve partial results, stale roles, lost acknowledgments, conflicting sends and rate limits',async()=>{
    const rows=[join(1),join(2)];
    for (const [fn,status,count] of [
        [()=>failure(403),'Skipped',2],
        [()=>failure(429),'Skipped',1],
        [()=>failure(409,'already_welcomed'),'Already Welcomed',2],
        [()=>ok({msgId:id(998),requestId:id(999)}),'Unconfirmed',2],
        [body=>ok({msgId:id(998),requestId:body.requestId,replayed:true}),'Already Welcomed',2],
        [()=>{throw Error('response lost');},'Unconfirmed',1],
    ]) {
        const io=transport(rows,{send:fn});
        const results=await sendWelcomePreview(preview(rows),io);
        assert.equal(results[0].status,status);
        assert.equal(io.messages.length,count);
    }
    const concurrent=transport(rows,{start:()=>failure(409,'already_welcomed')});
    assert.ok((await sendWelcomePreview(preview(rows),concurrent)).every(r=>r.status==='Already Welcomed'));
    assert.equal(concurrent.messages.length,0);
});

test('start-conversation verifies the authenticated receipt and exact target before changing a DM', async()=>{
    const source=readFileSync('pages/api/messenger/start-conversation.js','utf8');
    const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
    let record, lastRpc, touched=0;
    const db={
        rpc(name,args){lastRpc=[name,args]; return record;},
        from(){touched++; throw Error('Unexpected DM Lookup');},
    };
    const mocks={isUuid,createClient:()=>db,getServerUserWithFallback:async()=>({user:{id:actor}}),
        applyRateLimit:()=>true,LIMITS:{write:{}}};
    const exports={};
    new Function('require','exports','process','console',code)(()=>mocks,exports,{env:{SUPABASE_SERVICE_ROLE_KEY:'fixture'}},{warn(){}});
    const call=async(response,welcomeNotice=id(1))=>{
        record=response;
        const res={status(code){this.code=code;return this;},json(payload){this.payload=payload;}};
        await exports.default({method:'POST',body:{welcomeNotice,otherUserId:id(101),userId:id(999)}},res);
        return res.code;
    };
    assert.equal(await call(null,'bad'),400);
    assert.equal(await call({error:{code:'unavailable'}}),503);
    assert.deepEqual(lastRpc,['club_join_card_context',{p_viewer:actor,p_notices:[id(1)]}]);
    assert.equal(await call({data:[]}),403);
    assert.equal(await call({data:[{notification_id:id(1),player_id:id(999)}]}),403);
    assert.equal(await call({data:[{notification_id:id(1),player_id:id(101),welcomed:true}]}),409);
    assert.equal(touched,0);
});

test('the mounted toolbar requires review and explicit confirmation, permits deselection and locks repeated clicks', async()=>{
    const React=await import('react');
    const jsx=await import('react/jsx-runtime');
    const {create,act}=await import('react-test-renderer');
    const batch=await import('../src/lib/notifications/joinWelcomeBatch.mjs');
    const source=readFileSync('src/components/notifications/JoinWelcomeToolbar.jsx','utf8');
    const code=ts.transpileModule(source,{fileName:'JoinWelcomeToolbar.jsx',compilerOptions:{
        jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,
    }}).outputText;
    const rows=[join(1),join(2)];
    const io=transport(rows);
    const storage=new Map();
    const mocks={
        react:React,'react/jsx-runtime':jsx,'../../lib/notifications/joinWelcomeBatch.mjs':batch,
        '../../lib/authUtils':{authedFetch:io.request,getAuthUser:()=>({id:actor})},
    };
    const exports={};
    new Function('require','exports','window',code)(key=>mocks[key],exports,{localStorage:{
        getItem:key=>storage.get(key), setItem:(key,value)=>storage.set(key,value),
    }});
    let view;
    const refresh=[];
    await act(async()=>{view=create(React.createElement(exports.default,{notifications:rows,onSent:ids=>refresh.push(ids)}));});
    const button=name=>view.root.findAllByType('button').find(node=>node.children.join('')===name);
    const field=()=>view.root.findByType('textarea');
    const click=label=>act(()=>button(label).props.onClick());
    click('Welcome All (2)');
    act(()=>field().props.onChange({target:{value:'Hi {player}'}}));
    click('Save Template');
    click('Cancel');
    click('Welcome All (2)');
    assert.equal(field().props.value,'Hi {player}');
    act(()=>view.root.findAllByType('input')[1].props.onChange());
    assert.equal(io.starts.length,0);
    const update=notifications=>act(()=>view.update(React.createElement(exports.default,
        {notifications,onSent:ids=>refresh.push(ids)})));
    update([rows[1]]);
    assert.equal(button('Confirm And Send (1)').props.disabled,true);
    await act(async()=>button('Confirm And Send (1)').props.onClick());
    assert.equal(io.starts.length,0);
    update(rows);
    const confirm=button('Confirm And Send (1)').props.onClick;
    await act(async()=>{await Promise.all([confirm(),confirm()]);});
    assert.deepEqual(io.starts,[{otherUserId:id(101),welcomeNotice:id(1)}]);
    assert.deepEqual(io.messages.map(m=>m.content),['Hi Player1']);
    assert.deepEqual(refresh,[[id(1)]]);
    act(()=>view.unmount());
});

test('a single-card draft validates the receipt before opening a personal DM, ordinary club messages keep their context', async()=>{
    const page=readFileSync('pages/hub/messenger.js','utf8');
    const begin=page.indexOf('    const handleStartConversation =');
    const code=page.slice(begin,page.indexOf('\n    };',begin)+7);
    const calls=[];
    const context={user:{id:actor},getAccessToken:()=>null,authGenerationRef:{current:1},authIdentityRef:{current:actor},
        setSearchQuery(){},setSearchResults(){},setConversations(){},selectedClub:{pageId:id(555)},conversationsRef:{current:[]},
        authedFetch:async(url,{body})=>{assert.equal(url,'/api/messenger/start-conversation');calls.push(JSON.parse(body));return ok({conversationId:id(99)});},
        handleSelectConversation(){},setToast(){}};
    const open=new Function(...Object.keys(context),code+';return handleStartConversation;')(...Object.values(context));
    await open({id:id(101)},'',id(1));
    await open({id:id(102)});
    assert.deepEqual(calls,[{otherUserId:id(101),welcomeNotice:id(1)},
        {otherUserId:id(102),contextEntityId:id(555),contextEntityType:'club'}]);
    assert.match(page,/await handleStartConversation\(data, '', welcomeNotice\)/);
});

test('recheck campaign, stale and dismissed receipts before sending scoped welcomes',async()=>{
    const item=join(4);
    item.joinNotice.campaign='December';
    const before=preview([item]);
    assert.equal(before[0].campaign,'December');
    for(const changed of [{...item, data:{join_dismissed:true}}, {...item,data:{join_closed:true}},
        {...item,joinNotice:{...item.joinNotice,campaign:'January'}},
        {...item,joinNotice:{...item.joinNotice,stale:true}}]){
        const io=transport([changed]);
        await sendWelcomePreview(before,io);
        assert.equal(io.starts.length,0);
    }
});

test('bulk welcomes recheck staff ownership and revision without consuming a changed case',async()=>{
    const row=join(1);
    const assigned=(status,revision,assigneeId=actor)=>({...row,joinNotice:{...row.joinNotice,followUp:{status,revision,assigneeId}}});
    const mine=assigned('handling',2);
    const eligible=preview([mine]);
    assert.equal(eligible.length,1);
    for (const other of [assigned('closed',3),assigned('handling',3,id(90))]) {
        assert.equal(preview([other]).length,0);
    }
    for (const changed of [assigned('closed',3),assigned('handling',3,id(90)),assigned('handling',3)]) {
        const io=transport([changed]);
        assert.equal((await sendWelcomePreview(eligible,io))[0].status,'Skipped');
        assert.equal(io.starts.length,0);
    }
});
