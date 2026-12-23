import { selectInBatches } from '../src/lib/inBatches.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isWithinQuietHours } from '../src/lib/push/push-prefs.js';
import * as gate from '../src/lib/push/push-gate.js';
import { markJoinSeenInWorker } from '../src/lib/notifications/joinSeen.mjs';
import { formatNotificationDisplayText } from '../src/lib/notifications/operationalCopy.mjs';
import { changePushSubscription } from '../src/lib/push/subscription-ownership.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const id = i => '00000000-0000-4000-8000-' + String(i).padStart(12,'0');
const viewer = id(1);
function execute(path, entry, mocks) {
    delete mocks.default;
    const body = read(path).replace(/^import[^\n]+;\s*$/gm, '')
        .replace(/^export default \{.*$/gm, '').replace(/^export default /gm, '').replace(/^export /gm, '');
    return new Function(...Object.keys(mocks),body + '\nreturn ' + entry)(...Object.values(mocks));
}

function fixture() {
    const tables = {
        notification_preferences: [{ user_id: viewer, preferences: { club_join: { volume: 20 } } }],
        user_notification_preferences: [], club_members: [{ user_id: viewer, club_id: id(6), status: 'active' }],
        clubs: [{ id: id(6), name: 'Club A' }, { id: id(7), name: 'PRIVATE' }],
        club_join_deliveries: [{ recipient_user_id: viewer, member_user_id: id(8), state: 'queued' }],
        profiles: [{ id: id(8), display_name: 'Member' }, { id: id(9), username: 'PRIVATE' }],
        push_subscriptions: [2,3,4].map(i => ({
            id: id(i), device_id:'device00'+i, user_id:i===4 ? id(9) : viewer, is_active:true,
            user_agent:'PRIVATE browser signature', endpoint:'PRIVATE-'+i, auth:'PRIVATE',
            device_label:i===4?'PRIVATE':'Phone', platform:'web', transport:'webpush',
        })),
    };
    const calls = [], sent = [];
    const db = {
        from(name) {
            assert.ok(tables[name], 'unexpected table ' + name);
            let rows = tables[name];
            const q = {
                select: () => q, limit: n => { rows = rows.slice(0, n); return q; }, order: () => q, update: () => q,
                eq(key,value) { rows = rows.filter(r => r[key] === value); return q; },
                in(key,values) { assert.ok(values.length <= 100); rows = rows.filter(r => values.includes(r[key])); return q; },
                then(resolve) { resolve({ data:rows }); },
                maybeSingle: async () => ({ data:rows[0] }),
            };
            return q;
        },
        async rpc(name, args) {
            calls.push({name,args});
            if (name === 'join_device_receipts') return { data:[{subscription_id:id(2),last_displayed:'2026-12-20'}] };
            if (name === 'join_device_status') return { data:{
                quality:[{ subscription_id:id(2), outcome:'displayed', display_ms:266000, last_attempt:'2026-12-20' }],
                changes:[{scope:'device',setting:'name',changed_at:'2026-12-20'}],
            } };
            if (name === 'set_join_delivery_option') return {data:{[args.p_key]:args.p_value}};
            if (name === 'fn_change_push_subscription_ownership') return {data:{
                success:true, schema_version:1, user_id:args.p_user_id, enabled:false,
                endpoint:args.p_subscription.endpoint, displaced_user_ids:[],
            }};
            throw new Error('Unexpected RPC');
        },
    };
    const common = {
        ...gate, selectInBatches, createClient:()=>db, getServerUserWithFallback: async req => ({user:req.auth?{id:viewer}:null}),
        changePushSubscription, applyRateLimit:()=>true, isPushConfigured:()=>true, isReceiptEvent:()=>false,
        isOwnerOperationalPush:()=>false, isRoutedToProductionAlerts:()=>false, mayDeliverNotification:()=>true,
        formatNotificationDisplayText,
        SUBSCRIPTION_COLUMNS:'id', notePushAccepted:async()=>false, withDeviceReceipt:p=>p,
        sendPush:async(sub,payload,opts)=>{sent.push({id:sub.id,payload,ttl:opts.ttl});return {ok:true};},
    };
    const deliverPushNow=execute('src/lib/push/push-deliver.js','deliverPushNow',common);
    const enqueuePush=execute('src/lib/push/push-enqueue.js','enqueuePush',{...common,deliverPushNow});
    const settings=execute('pages/api/notifications/join-settings.js','handler',common);
    const selfTest=execute('pages/api/push/test.js','handler',{...common,enqueuePush});
    const request=async (method,body,auth=true)=>{
        const res={setHeader(){},status(code){this.code=code;return this;},json(data){this.body=data;}};
        await (method==='POST'?selfTest:settings)({method,body,auth},res);
        return res;
    };
    return {request,tables,calls,sent};
}

test('settings scope clubs, players and devices to the session and never expose endpoints, keys or signatures',async()=>{
    const {request,calls}=fixture();
    assert.equal((await request('GET',{},false)).code,401);
    const result=await request('GET');
    assert.equal(result.code,200);
    const {devices,clubs,players}=result.body;
    assert.equal(result.body.userId, viewer);
    assert.equal(devices[0].elapsed,266000);
    assert.equal(devices[0].outcome,'displayed');
    assert.equal(devices[1].elapsed,null);
    assert.equal(calls.find(c=>c.name==='join_device_status').args.p_user, viewer);
    assert.equal(result.body.changes[0].setting,'name');
    assert.equal(devices.length,2);
    assert.equal(devices[0].displayed,'2026-12-20');
    assert.ok(devices.every(d=>d.duplicate));
    assert.equal(clubs.length,1);
    assert.equal(players.length,1);
    assert.doesNotMatch(JSON.stringify(result.body),/PRIVATE/);
    assert.equal(calls[0].args.p_user_id,viewer);
});

test('validated preference saves and explicit retirement cannot target a different account',async()=>{
    const {request,calls}=fixture();
    for(const body of [
        {scope:'device',key:'name',id:id(2),value:'x'.repeat(41)}, {scope:'device',key:'name',id:id(2),value:'a\n'},
        {scope:'device',key:'name',id:id(2),value:'a\u202e'}, {scope:'device',key:'name',id:'fake',value:'Phone'},
        {scope:'global',key:'privatePreview',value:'true'}, {scope:'global',key:'failover',value:1},
        {scope:'global',key:'singleDevice',value:1}, {scope:'global',key:'volume',value:101}, {scope:'global',key:'mutedUntil',value:-1},
        {scope:'global',key:'email',value:true}, {scope:'events',id:'__proto__',key:'feed',value:false},
        {scope:'clubs',id:id(6),key:'email',value:'false'}, {scope:'players',id:'corrupt',key:'favorite',value:true},
    ]) assert.equal((await request('PATCH',body)).code,400);
    assert.equal((await request('DELETE',{id:id(4)})).code,404);
    assert.equal((await request('PATCH',{accountId:id(9),scope:'global',key:'reset',value:true})).code,409);
    assert.equal((await request('DELETE',{accountId:id(9),id:id(2)})).code,409);
    assert.equal(calls.length,0);
    for (const body of [
        {scope:'device',key:'name',id:id(2),value:'Home Phone'},
        {scope:'global',key:'primaryDevice',value:'all'}, {scope:'global',key:'primaryDevice',value:'auto'},
        {scope:'global',key:'volume',value:50}, {scope:'events',id:'inviter',key:'push',value:false},
        {scope:'clubs',id:id(6),key:'favorite',value:true}, {scope:'players',id:id(8),key:'favorite',value:true},
        {scope:'global',key:'singleDevice',value:true}, {scope:'global',key:'failover',value:false},
        {scope:'global',key:'privatePreview',value:true}, {scope:'global',key:'mutedUntil',value:15}, {scope:'global',key:'primaryDevice',value:id(2)},
    ]) {
        assert.equal((await request('PATCH',{...body,userId:id(9)})).code,200);
        assert.equal(calls.at(-1).args.p_user_id,viewer);
    }
    assert.equal((await request('DELETE',{id:id(2)})).code,200);
    assert.deepEqual(calls.at(-1).args,{p_user_id:viewer,p_enabled:false,p_subscription:{endpoint:'PRIVATE-2'}});
});

test('self-test reaches one matching active endpoint and has no fallback, queue or retry fanout',async()=>{
    const {request,sent,tables}=fixture();
    for(const endpoint of [undefined,'PRIVATE-4','removed']) {
        const result=await request('POST',{endpoint});
        assert.equal(result.body.providerAccepted,false);
        assert.equal(result.body.queued,false);
    }
    assert.equal(sent.length,0);
    const result=await request('POST',{endpoint:'PRIVATE-3'});
    assert.equal(result.body.providerAccepted,true);
    assert.equal(result.body.presentationUnknown,true);
    assert.equal(sent.length,1);
    assert.equal(sent[0].id,id(3));
    assert.equal(sent[0].ttl,60);
    assert.doesNotMatch(JSON.stringify(sent),/PRIVATE/);
    tables.notification_preferences[0].mute_all=true;
    assert.equal((await request('POST',{endpoint:'PRIVATE-3'})).body.reason,'mute_all');
    assert.equal(sent.length,1);
});

test('quiet hours follow both sides of DST gaps and repeated local hours',()=>{
    const prefs={quiet_hours_start:22,quiet_hours_end:3,quiet_hours_tz:'America/Chicago'};
    for(const [now,expected] of [
        ['2026-03-08T07:59:59Z',true],['2026-03-08T08:00:00Z',false],
        ['2026-11-01T06:30:00Z',true],['2026-11-01T07:30:00Z',true],['2026-11-01T09:00:00Z',false],
    ]) assert.equal(isWithinQuietHours(prefs,new Date(now)),expected,now);
});

test('a visible card closes only its own banner and shares a single worker read receipt',async()=>{
    let state, lock=Promise.resolve(), closed=0;
    const browser={
        navigator:{
            locks:{request:(_,fn)=>(lock=lock.then(fn))},
            serviceWorker:{getRegistrations:async()=>[{getNotifications:async()=>[
                {tag:'club-join:'+id(2),close:()=>closed++},{tag:'unrelated',close:()=>closed+=100},
            ]}]},
        },
        caches:{open:async()=>({match:async()=>state?.clone(),put:async(_,r)=>{state=r;}})},
    };
    await Promise.all([markJoinSeenInWorker(id(2),browser),markJoinSeenInWorker(id(2),browser)]);
    assert.equal(closed,2);
    assert.deepEqual((await state.json()).map(r=>r.id),[id(2)]);
    await markJoinSeenInWorker(id(2),{navigator:{serviceWorker:{}}});
});

test('the player picker keeps 100 recent and 100 older favorites in bounded requests with no foreign players', async () => {
    const { request, tables } = fixture();
    const players = Array.from({length: 200}, (_, i) => id(i + 100));
    tables.club_join_deliveries = players.map(member_user_id => ({ recipient_user_id: viewer, member_user_id, state: 'queued' }));
    tables.notification_preferences[0].preferences.club_join.players =
        Object.fromEntries(players.slice(100).map(key => [key, { favorite: true }]));
    tables.profiles.push(...players.map(key => ({ id: key, username: key })));
    const result = await request('GET');
    assert.equal(result.code, 200);
    assert.deepEqual(result.body.players.map(player => player.id), players);
});

test('visible Hub sound requests one authenticated claim and rechecks the account after acknowledgement', async()=>{
    const {playJoinSound}=await import('../src/lib/notifications/joinSound.mjs');
    const hook=read('src/hooks/useUnreadCount.jsx');
    assert.match(hook,/playJoinSound\(payload.new, \(\) => identityRef.current, window, Date.now\(\), getAccessToken\)/);
    const now=Date.now(), row={id:id(10),user_id:viewer,type:'member_joined',data:{join_delivery:true},created_at:new Date(now).toISOString()};
    for (const outcome of ['allowed','denied','switched','offline','unauthenticated']) {
        const requests=[],claims=[],played=[];
        let account=viewer;
        const route=execute('pages/api/notifications/join-settings.js','handler',{
            createClient:()=>({rpc:async(name,args)=>{claims.push([name,args]);return {data:outcome!=='denied'};}}),
            getServerUserWithFallback:async req=>({user:req.headers.Authorization==='Bearer fixture'?{id:viewer}:null}),
            applyRateLimit:()=>true,
        });
        const browser={
            document:{visibilityState:'visible',hasFocus:()=>true},navigator:{onLine:true},location:{pathname:'/hub'},
            localStorage:{getItem:key=>key==='smarter-poker-push-device-id'?'device002':null,setItem(){}},
            Audio:class {play(){played.push(1);}},
            fetch:async(path,init)=>{
                requests.push(path);
                if(outcome==='offline')throw new Error('interrupted');
                const res={setHeader(){},status(code){this.ok=code===200;return this;},json(body){this.body=body;}};
                await route({...init,body:JSON.parse(init.body)},res);
                if(outcome==='switched') account=id(2);
                return {ok:res.ok,json:async()=>res.body};
            },
        };
        assert.equal(await playJoinSound(row,()=>account,browser,now,()=>outcome==='unauthenticated'?null:'fixture'),outcome==='allowed');
        assert.equal(played.length,outcome==='allowed'?1:0);
        if(outcome!=='unauthenticated')assert.deepEqual(requests,['/api/notifications/join-settings']);
        if(!['offline','unauthenticated'].includes(outcome))assert.deepEqual(claims,[['reserve_join_foreground',{p_user:viewer,p_id:id(10),p_device:'device002'}]]);
    }
});

test('join display and click permissions use distinct hashes, private response scope and one proof per display',async()=>{
    const {createDeliveryReceiptHandler}=await import('../src/lib/push/delivery-receipt-handler.js');
    const {hashReceiptToken}=await import('../src/lib/push/device-receipt.js');
    const token='a'.repeat(64), calls=[];
    const handler=createDeliveryReceiptHandler({rateLimit:()=>true,getClient:()=>({rpc:async(name,args)=>{
        calls.push([name,args]);
        return {data:{ok:true,stage:args.p_stage,result:'recorded'}};
    }})});
    const request=async(stage,token)=>{
        const res={setHeader(){},status(code){this.code=code;return this;},json(body){this.body=body;}};
        await handler({method:'POST',body:{id:id(10),stage,token}},res);
        assert.equal(res.code,200);
        return res.body;
    };
    const {click}=await request('present',token);
    assert.notEqual(click,token);
    assert.equal(click,hashReceiptToken('join-open:'+token));
    const ack=await request('opened',click);
    assert.equal(ack.click,undefined);
    assert.deepEqual(calls.map(([name,args])=>[name,args.p_token_sha256]),[
        ['record_join_device',hashReceiptToken(token)],['record_join_device',hashReceiptToken(click)],
    ]);
});

test('foreground tones are account-local and only use the verified cue', async () => {
    const {readJoinTone,saveJoinTone,joinAudio,playJoinSound}=await import('../src/lib/notifications/joinSound.mjs');
    const items=new Map(),played=[];
    const browser={
        document:{visibilityState:'visible',hasFocus:()=>true},navigator:{onLine:true},location:{pathname:'/hub'},
        localStorage:{getItem:k=>items.get(k),setItem:(k,v)=>items.set(k,v)},
        Audio:class {constructor(url){this.url=url;}play(){played.push([this.url,this.volume,this.playbackRate]);}},
        fetch:async()=>({ok:true,json:async()=>({claimed:true})}),
    };
    assert.equal(readJoinTone(viewer,browser).id,'classic');
    assert.equal(saveJoinTone(viewer,'https://example.invalid/',browser),false);
    assert.equal(saveJoinTone(viewer,'low',browser),true);
    assert.equal(joinAudio(viewer,35,browser).playbackRate,0.8);
    assert.equal(readJoinTone(id(9),browser).id,'classic');
    assert.equal(saveJoinTone(viewer,'bright',browser),true);
    const now=Date.now(), row={id:id(10),user_id:viewer,type:'member_joined',data:{join_delivery:true},created_at:new Date(now).toISOString()};
    assert.equal(await playJoinSound(row,()=>viewer,browser,now,()=> 'fixture'),true);
    assert.deepEqual(played,[['/audio/club-join.wav',0.35,1.25]]);
    assert.equal(saveJoinTone(viewer,'classic',{localStorage:{setItem(){throw new Error('blocked');}}}),false);
});
