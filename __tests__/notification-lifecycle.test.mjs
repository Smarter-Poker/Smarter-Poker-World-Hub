import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import ts from 'typescript';
import * as gate from '../src/lib/push/push-gate.js';
import * as operationalCopy from '../src/lib/notifications/operationalCopy.mjs';
import { allowRead } from '../scripts/ci/notification-read-live.mjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
function load(path,dependencies) {
    const js=ts.transpileModule(read(path),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
    const exports={};
    Function('exports','require',js)(exports,key=>dependencies[key.split('/').at(-1)]);
    return exports;
}
const user=randomUUID(),id=randomUUID();
const options={focus:true,reminders:5,social:30,streams:60};
// Quiet hours off: these cases are about pacing, at any time of day.
const prefs={quiet_hours_start:0,quiet_hours_end:0,preferences:{attention:options}};

test('optional interruptions alone have pacing and missing decisions never grant it', async()=>{
    for (const event of ['new_message','accounting_invoice','diamond_received','security_alert','club_invite_joined','incoming_call','tournament_cash','waitlist_seat_open']) {
        assert.equal(gate.gateDecision({prefs},event).topic,undefined);
    }
    assert.equal(gate.gateDecision({prefs},'comment').topic,'social');
    assert.equal(gate.gateDecision({prefs},'live').topic,'streams');
    assert.equal(gate.gateDecision({prefs},'daily_challenge').topic,'reminders');
    assert.equal(gate.gateDecision({unavailable:true},'like').allowed,false);
    assert.equal(gate.gateDecision({prefs:{...prefs,mute_all:true}},'like').allowed,false);
    const results=await gate.reserveOptionalPush({rpc:async()=>{throw Error();}},[{id,topic:'social'}]);
    assert.equal(results.get(id),'attention_unconfirmed');
});

test('no inline transport without the processing row or during optional focus', async()=>{
    let provider=0, response, decision;
    const written=[];
    const {enqueuePush}=load('src/lib/push/push-enqueue.js',{
        'deliveryPolicy.mjs':{mayDeliverNotification:()=>true,isRoutedToProductionAlerts:()=>false},
        'operationalCopy.mjs':operationalCopy,
        'operational-push-routing.mjs':{isOwnerOperationalPush:()=>false},
        'push-gate':{...gate,loadGateContext:async()=>new Map([[user,{prefs}]])},
        'web-push':{isPushConfigured:()=>true},
        'push-deliver':{deliverPushNow:async()=>{provider++;return {accepted:1};}},
    });
    const db={
        from:()=>({insert(){return this;},select(){return this;},maybeSingle:()=>response,
            update(data){written.push(data);return this;},eq(){return this;}}),
        rpc:async(name,body)=>{
            assert.equal(name,'reserve_optional_push');
            assert.deepEqual(body.p_items,[{id,topic:'social'}]);
            return {data:{[id]:decision}};
        },
    };
    const send=()=>enqueuePush(db,{userId:user,event:'comment'});
    for(const r of [{error:{message:'uncertain'}},{data:null},{data:{id}},{data:{id,status:'skipped'}}]) {
        response=r;
        assert.equal((await send()).sent,false);
    }
    response={data:{id,status:'processing'}};
    decision='playing_focus';
    assert.equal((await send()).reason,'playing_focus');
    assert.equal(written.at(-1).status,'skipped');
    assert.equal(provider,0);
    decision='allow';
    assert.equal((await send()).sent,true);
    assert.equal(provider,1);
});

test('settings and check calls are bounded to the signed-in user with exact input',async()=>{
    let actor=null, called=0;
    const db={rpc:async(name,args)=>{
        called++;
        assert.equal(args.p_user,user);
        if(name==='run_inbox_delivery_check') return {data:id};
        assert.equal(name,'set_notification_attention');
        return {data:args.p_settings};
    }};
    const {default:handler}=load('pages/api/notifications/attention.js',{
        supabaseServerClient:{createClient:()=>db}, serverAuth:{getServerUserWithFallback:async()=>({user:actor})},
        apiRateLimit:{applyRateLimit:()=>true,LIMITS:{}},
    });
    async function run(body,method='POST') {
        const res={setHeader(){},status(n){this.code=n;return this;},json(v){this.body=v;}};
        await handler({method,body},res);
        return res;
    }
    assert.equal((await run({operation:id})).code,401);
    actor={id:user};
    assert.equal((await run({operation:id,userId:randomUUID()})).code,400);
    assert.equal((await run({settings:{...options,social:1},previous:null},'PATCH')).code,400);
    assert.equal(called,0);
    assert.equal((await run({operation:id})).body.id,id);
    assert.deepEqual((await run({settings:options,previous:null},'PATCH')).body.settings,options);
    assert.equal(called,2);
});

test('live proof admits only the exact visible self-test receipt and pins readback after reload',()=>{
    const url='https://smarter.poker/api/notifications/mark-read';
    const body={ids:[id]};
    assert.ok(allowRead('POST',url,body,id,true));
    assert.ok(!allowRead('POST',url,body,id,false));
    assert.ok(!allowRead('POST',url,{ids:[id,user]},id,true));
    assert.ok(!allowRead('POST',url,{...body,all:true},id,true));
    assert.ok(!allowRead('POST',url+'/other',body,id,true));
    assert.ok(!allowRead('POST',url.replace('smarter.poker','invalid.example'),body,id,true));
    assert.ok(!allowRead('POST',url,body,user,true));
    const live=read('scripts/ci/notification-read-live.mjs');
    assert.match(live,/await verify\(false\)[\s\S]+await verifyBell\(report\.before\)[\s\S]+await verifyBell\(report\.before-1\)[\s\S]+await Promise\.all\(\[page\.reload[\s\S]+await verify\(true\)[\s\S]+await verifyBell\(report\.after\)/);
    assert.match(live,/report\.before-1/);
    assert.match(read('.github/workflows/e2e-tests.yml'),/inputs.suite == 'notification-read-live' \}\}\s+run: node scripts\/ci\/notification-read-live.mjs/);
    const dispatcher=read('pages/api/cron/push-dispatch.js');
    const safe=dispatcher.match(/const DIGEST_SAFE = new Set\(\[([\s\S]*?)\]\)/)[1];
    assert.doesNotMatch(safe,/cashout|invoice|diamond|security|ticket|waitlist|tournament/);
    assert.match(dispatcher,/if \(!DIGEST_SAFE.has\(row.event\) \|\| row.confirmedJoin\) continue/);
    assert.match(dispatcher,/reserveOptionalPush\(supabase, optional\)/);
});
