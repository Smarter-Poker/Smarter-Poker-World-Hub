import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, validSettings, validView, safeDestination, matchesInbox } from '../src/lib/notifications/center.mjs';
import { joinHistoryScope } from '../src/lib/notificationFeedGroups.mjs';
import { orderFeedRows } from '../src/lib/notifications/feedSync.mjs';
import { changeNotificationCenter } from '../src/lib/notificationReads.mjs';
import { closeJoinBanners } from '../src/lib/notifications/joinSeen.mjs';

const id='11111111-1111-1111-1111-111111111111';
test('center accepts bounded saved inbox views and rejects stale profile and staff snapshots',()=>{
    const view={filter:'all',query:'North & East',clubId:''};
    const folder={name:'Clubs',view};
    assert.ok(validSettings({...defaults,folders:[folder],pins:[id],priority:['club:'+id]}));
    for (const patch of [
        {historyDays:-1},{snooze:{[id]:Infinity}},{snooze:{bad:100}},{pins:Array(31).fill(id)},
        {folders:[folder,{...folder,name:' CLUBS '}]},{folders:[{...folder,members:[{}]}]},
        {saved:{...view,joinNotice:{canManage:true}}},{previews:'false'},{ticket:'private'},
    ]) assert.equal(Boolean(validSettings({...defaults,...patch})),false);
    for (const patch of [{filter:['all']},{filter:'constructor'},{clubId:id},{query:'*'},{query:'X'.repeat(81)}])
        assert.equal(Boolean(validView({...view,...patch})),false);
    assert.equal(joinHistoryScope({...view,query:''}), '');
    assert.equal(joinHistoryScope(view),'&inbox=all&search=North+%26+East');
    assert.equal(joinHistoryScope({...view,filter:'pages'}),'&inbox=pages&search=North+%26+East');
});

test('retention is reversible and never removes an unread, pinned or snoozed item from the main inbox',()=>{
    const now=Date.parse('2026-12-20T00:00:00Z');
    const old={id,created_at:'2026-01-01T00:00:00Z',read:true,_source:'social'};
    const settings={...defaults,historyDays:7};
    assert.equal(matchesInbox(old,'all',settings,now),false);
    assert.equal(matchesInbox(old,'older',settings,now),true);
    assert.equal(matchesInbox({...old,read:false},'all',settings,now),true);
    assert.equal(matchesInbox(old,'all',{...settings,pins:[id]},now),true);
    assert.equal(matchesInbox(old,'all',{...settings,snooze:{[id]:now+1}},now),true);
    assert.equal(matchesInbox(old,'all',defaults,now),true);
    assert.equal(matchesInbox(old,'pages',defaults,now),false);
    assert.equal(matchesInbox({...old,_source:'poker'},'personal',defaults,now),false);
});

test('local destinations preserve the exact query and fragment and reject untrusted targets',()=>{
    const origin='https://smarter.poker';
    const path='/hub/club-arena?club=123&player=54#member';
    assert.equal(safeDestination(origin+path,origin).href,origin+path);
    assert.equal(safeDestination(path,origin).href,origin+path);
    for(const value of ['javascript:alert(1)','//evil.invalid','/\\evil.invalid','/api/push',
        '/a/..//evil.invalid','https://user@smarter.poker/hub','https://smarter.poker.evil.invalid/',
        'https://smarter.poker:9443/hub','/%2f%2fevil.invalid','/\n/evil.invalid',{},null]){
        assert.equal(safeDestination(value,origin),null);
    }
});

test('socket insert and refresh use the same microsecond, source and descending UUID order',()=>{
    const row=(id,source,us='111111')=>({id,_source:source,created_at:'2026-12-20T00:00:00.'+us+'Z'});
    const rows=[row('poker-b','poker'),row('c','social'),row('a','social'),row('poker-d','poker','111112')];
    assert.deepEqual(orderFeedRows(rows).map(r=>r.id),['poker-d','c','a','poker-b']);
});

test('logout withdraws only the join family on every worker, and a read targets exactly one tag',async()=>{
    const removed=[];
    const tags=['club-join:'+id,'club-join:'+id.replace('1','2'),'club-join:invalid','seat-open:'+id];
    const reg={getNotifications:async()=>tags.map(tag=>({tag,close:()=>removed.push(tag)}))};
    const browser={navigator:{serviceWorker:{getRegistrations:async()=>[reg,{},reg]}}};
    await closeJoinBanners([id],browser);
    assert.deepEqual(removed,[tags[0],tags[0]]);
    removed.length=0;
    await closeJoinBanners(null,browser);
    assert.deepEqual(removed,tags.slice(0,2).concat(tags.slice(0,2)));
});

test('the browser refuses an ambiguous success, receives current state on revision conflict and never blindly retries',async()=>{
    const change={command:'mark',revision:2};
    let writes=0;
    const request=(status,body)=>async(url,opts)=>{
        writes++;
        assert.equal(url,'/api/notifications/center');
        assert.equal(opts.cache,'no-store');
        assert.deepEqual(JSON.parse(opts.body),change);
        return {ok:status===200,status,json:async()=>body};
    };
    await assert.rejects(changeNotificationCenter('fixture',change,request(200,{revision:2,conflict:false})));
    await assert.rejects(changeNotificationCenter('fixture',change,request(503,{revision:3,conflict:false})));
    const conflict={revision:4,conflict:true};
    assert.deepEqual(await changeNotificationCenter('fixture',change,request(409,conflict)),conflict);
    assert.equal(writes,3);
});
