import test from 'node:test';
import assert from 'node:assert/strict';
import { createMessengerSendOperation as create, saveMessengerSendOperation as save,
    restoreMessengerSendOperations as restore, performMessengerSend as perform,
    messengerOperationMessage as row, acknowledgeMessengerSend as acknowledge, forgetMessengerSendOperation as forget,
    reconcileMessengerMessage as reconcile, mergeMessengerPendingMessages as merge,
    takeClearedDraftRevision as takeCleared } from '../src/lib/messengerSendOperation.mjs';

const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const actor = uuid(1), conversation = uuid(2);
const operation = (extra={}) => create({ actorId:actor, conversationId:conversation, content:'Original Reply', requestId:uuid(3), metadata:{reply_to:uuid(5)}, ...extra });
function storage() {
    const data = new Map();
    return {get length(){return data.size},key:i=>[...data.keys()][i], getItem:k=>data.get(k)??null,
        setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
}
const response = op => ({ok:true,json:async()=>({success:true,msgId:uuid(6),requestId:op.requestId,content:JSON.parse(op.body).content})});
test('lost response retry retains exact sender, destination and original payload', async()=>{
    const op=operation(), disk=storage(), bodies=[];
    const deps={storage:disk,currentActor:()=>actor,changed:()=>{},send:async body=>{bodies.push(body);if(bodies.length===1)throw Error('response lost');return response(op)}};
    assert.equal(await perform(op,deps),null);
    const [recovered]=restore(disk,actor);
    assert.equal(recovered.status,'failed');
    assert.equal(await perform(recovered,deps).then(r=>r.id),uuid(6));
    assert.deepEqual(bodies,[op.body,op.body]); assert.equal(disk.length,0);
});
test('simultaneous explicit retries share one network operation',async()=>{
    const op=operation(),disk=storage();let release,sends=0;
    const deps={storage:disk,currentActor:()=>actor,changed:()=>{},send:async()=>{sends++;await new Promise(r=>release=r);return response(op)}};
    const a=perform(op,deps),b=perform(op,deps);await Promise.resolve();release();
    assert.equal(a,b);await Promise.all([a,b]);assert.equal(sends,1);
});
test('Realtime before failed HTTP supplies the authoritative receipt without duplicate row',async()=>{
    const op=operation(),disk=storage();let rows=[];
    const actual={...row(op),id:uuid(6),status:'sent'};
    const result=await perform(op,{storage:disk,currentActor:()=>actor,changed:o=>rows=reconcile(rows,o.receipt||row(o)),send:async()=>{
        acknowledge(op,actual,disk);rows=reconcile(rows,actual);throw Error('lost');
    }});
    assert.equal(result.id,actual.id);assert.equal(rows.length,1);assert.equal(rows[0].status,'sent');assert.equal(disk.length,0);
});
test('denied and malformed responses preserve retry record without claiming sent',async()=>{
    for(const reply of [{ok:false,json:async()=>({error:'denied'})},{ok:true,json:async()=>({success:true,msgId:uuid(6),requestId:uuid(99)})}]){
        const op=operation(),disk=storage();assert.equal(await perform(op,{storage:disk,currentActor:()=>actor,changed:()=>{},send:async()=>reply}),null);
        assert.equal(op.status,'failed');assert.equal(restore(disk,actor).length,1);
    }
});
test('account changes never send an operation as the new actor',async()=>{
    const op=operation(),disk=storage();let current=actor,calls=0;
    const result=perform(op,{storage:disk,currentActor:()=>current,changed:()=>{current=uuid(9)},send:async()=>{calls++;return response(op)}});
    assert.equal(await result,null);assert.equal(calls,0);assert.equal(restore(disk,uuid(9)).length,0);
});
test('storage failure prevents network send',()=>{
    const op=operation();let called=false;
    assert.throws(()=>perform(op,{storage:{getItem:()=>null,length:0,setItem:()=>{throw Error('quota')}},currentActor:()=>actor,changed:()=>{},send:()=>{called=true}}),/quota/);
    assert.equal(called,false);
});
test('receipt cleanup failure does not turn committed message into failure',async()=>{
    const op=operation(),disk=storage();disk.removeItem=()=>{throw Error('quota')};
    assert.equal((await perform(op,{storage:disk,currentActor:()=>actor,changed:()=>{},send:async()=>response(op)})).id,uuid(6));
    assert.equal(op.status,'sent');assert.equal(disk.length,1);
});
test('reload reconciliation and delayed receipt preserve one sent/read row',()=>{
    const op=operation(),actual={...row(op),id:uuid(6),status:'read'};
    let rows=merge([actual],[op],actor,conversation);assert.equal(rows.length,1);
    rows=reconcile(rows,{...actual,status:'sent'});assert.equal(rows[0].status,'read');
    rows=reconcile(rows,row(op));assert.equal(rows.length,1);assert.equal(rows[0].id,uuid(6));
    assert.equal(merge([], [op],uuid(9),conversation).length,0);
});
test('recovery rejects corrupted or cross-account operation identity',()=>{
    const disk=storage(),op=operation();save(disk,op);
    const key=disk.key(0),value=JSON.parse(disk.getItem(key));value.actorId=uuid(9);disk.setItem(key,JSON.stringify(value));
    assert.deepEqual(restore(disk,actor),[]);
    disk.setItem(key,'broken');assert.deepEqual(restore(disk,actor),[]);
});
test('pending limit refuses new work without evicting ambiguous sends',()=>{
    const disk=storage();for(let n=0;n<100;n++)save(disk,operation({requestId:uuid(100+n)}));
    assert.throws(()=>save(disk,operation()),/Resolve Pending/);assert.equal(disk.length,100);
    save(disk,operation({requestId:uuid(100)}));assert.equal(disk.length,100);
});
test('a server-rejected long reply retains its original text for recovery',async()=>{
    const content='[REPLY:Original] '+ 'a'.repeat(2000),op=operation({content}),disk=storage();
    assert.equal(await perform(op,{storage:disk,currentActor:()=>actor,changed:()=>{},
        send:async()=>({ok:false,json:async()=>({error:'Payload Too Large'})})}),null);
    const [restored]=restore(disk,actor);
    assert.equal(JSON.parse(restored.body).content,content);
    assert.equal(restored.status,'failed');
});

// A SEND CLEARS ITS DRAFT (2026-12-20). The draft's revision travels with one
// attempt and is never part of the stored operation, so a stored operation
// written before this change and one written after it are the same record.
test('the draft revision goes with the attempt only and the stored record keeps its old shape',async()=>{
    const op=operation(),disk=storage(),bodies=[];
    const answer=extra=>({ok:true,json:async()=>({success:true,msgId:uuid(6),requestId:op.requestId,content:'Original Reply',replayed:false,...extra})});
    const sent=perform(op,{storage:disk,currentActor:()=>actor,changed:()=>{},draftRevision:4,send:async body=>{bodies.push(body);return answer({draftRevision:5});}});
    const stored=JSON.parse(disk.getItem(disk.key(0)));
    assert.deepEqual(Object.keys(stored),['actorId','requestId','conversationId','createdAt','profile','body']);
    assert.deepEqual(Object.keys(JSON.parse(stored.body)),['requestId','conversationId','content','message_type','media_metadata']);
    assert.equal(stored.body,op.body);
    await sent;
    assert.deepEqual(JSON.parse(bodies[0]),{...JSON.parse(op.body),expectedDraftRevision:4});
    assert.equal(takeCleared(op),5);assert.equal(takeCleared(op),null,'read once');
});
test('a stored operation retried later carries no draft revision and its body is sent as it was stored',async()=>{
    // An old record (written by the code before this change) and a new one are identical.
    const op=operation(),disk=storage(),bodies=[];
    const deps={storage:disk,currentActor:()=>actor,changed:()=>{},draftRevision:2,send:async body=>{bodies.push(body);throw Error('response lost');}};
    assert.equal(await perform(op,deps),null);
    const [recovered]=restore(disk,actor);
    await perform(recovered,{storage:disk,currentActor:()=>actor,changed:()=>{},send:async body=>{bodies.push(body);
        return {ok:true,json:async()=>({success:true,msgId:uuid(6),requestId:op.requestId,replayed:true,draftRevision:9})};}});
    assert.equal(bodies[1],op.body,'the retry is the stored payload, byte for byte');
    assert.equal(takeCleared(recovered),null,'a replayed send never reports a cleared draft');
});
test('only a whole, non-negative draft revision is sent or reported',async()=>{
    for(const draftRevision of [undefined,null,-1,1.5,'3',{}]){
        const op=operation({requestId:uuid(30)}),bodies=[];
        await perform(op,{storage:storage(),currentActor:()=>actor,changed:()=>{},draftRevision,send:async body=>{bodies.push(body);
            return {ok:true,json:async()=>({success:true,msgId:uuid(6),requestId:op.requestId,draftRevision})};}});
        assert.equal(bodies[0],op.body);assert.equal(takeCleared(op),null);
    }
});

test('a refused destination survives reload without another send, even if retry is invoked directly', async()=>{
    for (const status of [403,404,409,413,400]) {
        const disk=storage(), op=operation();
        let sends=0;
        const deps={storage:disk,currentActor:()=>actor,changed:()=>{},send:async()=>{
            sends++;return {ok:false,status,json:async()=>({success:false,error:'Private diagnostic'})};
        }};
        await perform(op,deps);
        const [saved]=restore(disk,actor);
        assert.equal(saved.refusal,status);
        assert.equal(row(saved).content,'Original Reply');
        assert.doesNotMatch(row(saved).sendProblem,/Private diagnostic|Retry/i);
        await perform(saved,deps);
        assert.equal(sends,1);
        assert.equal(restore(disk,uuid(9)).length,0);
        assert.ok(acknowledge(saved,{...row(saved),id:uuid(8)},disk));
        assert.equal(disk.length,0);
    }
});
test('a temporary failure and an unreadable 404 can still retry the original operation',async()=>{
    for (const status of [429,503,404]) {
        const disk=storage(),op=operation();
        const deps={storage:disk,currentActor:()=>actor,changed:()=>{},send:async()=>({ok:false,status,json:async()=>status===404?{}:{success:false}})};
        await perform(op,deps);
        const [saved]=restore(disk,actor);
        assert.ok(!saved.refusal);
        await perform(saved,{...deps,send:async body=>{assert.equal(body,op.body);return response(op)}});
        assert.equal(saved.status,'sent');
    }
});
test('a committed automatic welcome is distinguished from an unrelated request conflict',async()=>{
    const disk=storage(),op=operation();
    await perform(op,{storage:disk,currentActor:()=>actor,changed:()=>{},send:async()=>({
        ok:false,status:409,json:async()=>({success:false,code:'already_welcomed'})
    })});
    assert.match(row(restore(disk,actor)[0]).sendProblem,/Already Been Welcomed/);
});

test('an already open tab cannot overwrite a refusal learned by the dock',async()=>{
    const disk=storage(),op=operation();
    save(disk,op);
    const [stale]=restore(disk,actor);
    let sends=0;
    const deps={storage:disk,currentActor:()=>actor,changed:()=>{},send:async()=>{
        sends++;return {ok:false,status:404,json:async()=>({success:false})};
    }};
    await perform(op,deps);
    await perform(stale,deps);
    assert.equal(sends,1);
    assert.equal(stale.refusal,404);
    assert.equal(restore(disk,actor)[0].refusal,404);
});
test('removing a refused message frees its words for a new request',async()=>{
    const disk=storage(),refused=operation();let status=403;const sent=[];
    const deps={storage:disk,currentActor:()=>actor,changed:()=>{},send:async body=>{const id=JSON.parse(body).requestId;sent.push(id);
        return status===403?{ok:false,status,json:async()=>({success:false,error:'Blocked'})}:{ok:true,status,json:async()=>({success:true,msgId:uuid(6),requestId:id,content:'Original Reply'})}}};
    assert.equal(await perform(refused,deps),null);
    assert.equal(await perform(restore(disk,actor)[0],deps),null);
    assert.equal(sent.length,1,'a refused request is never repeated');
    forget(disk,refused); assert.equal(restore(disk,actor).length,0);
    status=200; const again=operation({requestId:uuid(7)});
    assert.ok(await perform(again,deps)); assert.deepEqual(sent,[refused.requestId,uuid(7)]);
});
