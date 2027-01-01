import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dockAccount, dockAccountLabel, dockCapacity, dockLayout, dockNotificationLayout, dockHasSurface, dockPreviewLayout, isDockResolutionCurrent, updateDockPreviews, restoreDock, updateDock, DOCK_MAX_CHATS } from '../src/components/messenger/dock/dockState.mjs';
import { messengerAccounts } from '../src/lib/server/messengerAccounts.mjs';
import { organizeConversations } from '../src/lib/messengerOrganization.mjs';

const id = n => `00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const open = (rows,n,options={}) => updateDock(rows,{type:'open',conversation:{id:id(n),title:`Player ${n}`},...options});
test('idle has no launcher; a new authorized notice is dismissible without opening or marking read',()=>{
 const chats=[];let previews=[];
 assert.equal(dockHasSurface(chats,previews),false);
 previews=updateDockPreviews(previews,{type:'receive',conversation:{id:id(1),title:'Player 1',unreadCount:1,last_message_preview:'Hello'}});
 assert.equal(dockHasSurface(chats,previews),true);assert.equal(chats.length,0);
 previews=updateDockPreviews(previews,{type:'receive',conversation:{id:id(1),last_message_preview:'Latest',unreadCount:2}});
 assert.equal(previews.length,1);assert.equal(previews[0].last_message_preview,'Latest');
 const before=previews[0];previews=updateDockPreviews(previews,{type:'dismiss',id:id(1)});
 assert.equal(dockHasSurface(chats,previews),false);assert.equal(before.unreadCount,2);
 const opened=open(chats,1);assert.equal(dockHasSurface(opened,previews),true);
 assert.equal(dockHasSurface(updateDock(opened,{type:'close',id:id(1)}),previews),false);
});
test('notice queue is bounded, actor-cleared, and cannot accept an invalid conversation',()=>{
 let previews=[];for(let n=1;n<=8;n++)previews=updateDockPreviews(previews,{type:'receive',conversation:{id:id(n)}});
 assert.equal(previews.length,3);assert.equal(previews.at(-1).id,id(8));
 assert.equal(updateDockPreviews(previews,{type:'receive',conversation:{id:'not-authorized'}}),previews);
 assert.deepEqual(updateDockPreviews(previews,{type:'clear'}),[]);
 for(const [height,bottom,window] of [[568,76,false],[844,76,false],[900,140,true],[568,296,true]]){
  const placement=dockPreviewLayout(height,bottom,window);assert.ok(placement.bottom>=bottom);assert.ok(placement.maxHeight>=60);assert.ok(placement.bottom+placement.maxHeight<=height-12);
 }
});
test('incoming notice requires a click to open and X dismissal invalidates pending resolution',()=>{
 const source=readFileSync(new URL('../src/components/messenger/dock/MessengerDock.jsx',import.meta.url),'utf8');
 const incoming=source.slice(source.indexOf('if (incoming) {'),source.indexOf("previewAction({ type: 'dismiss', id });"));
 assert.match(incoming,/previewAction\(\{ type: 'receive', conversation \}\)/);assert.doesNotMatch(incoming,/type: 'open'/);
 assert.match(source,/aria-label=\{`Open Message From/);assert.match(source,/aria-label=\{`Dismiss Message From/);
 assert.match(source,/!dockHasSurface\(chats, previews, inbox\)/);assert.match(source,/isDockResolutionCurrent\(incoming, resolution, resolutions.current.get\(id\)\)/);
 assert.match(source,/interactions.current.set\(id, \(interactions.current.get\(id\) \|\| 0\) \+ 1\);\s+previewAction\(\{ type: 'dismiss', id \}\)/);
});
test('a new incoming notice cannot cancel the explicit click opening its conversation',()=>{
 assert.equal(isDockResolutionCurrent(true,1,2),false);
 assert.equal(isDockResolutionCurrent(true,2,2),true);
 assert.equal(isDockResolutionCurrent(false,1,2),true);
});
test('new message opens once, keeps explicitly minimized thread minimized, and highlights unread',()=>{
 let rows=open([],1,{incoming:true}); rows=updateDock(rows,{type:'minimize',id:id(1)}); rows=open(rows,1,{incoming:true});
 assert.equal(rows.length,1);assert.equal(rows[0].minimized,true);assert.equal(rows[0].unread,true);
 rows=open(rows,1);assert.equal(rows[0].minimized,false);rows=updateDock(rows,{type:'read',id:id(1)});assert.equal(rows[0].unread,false);
});
test('incoming messages can preserve a focused composer at capacity',()=>{
 const rows=open(open([],1),2,{incoming:true,minimized:true});assert.equal(rows[0].minimized,false);assert.equal(rows[1].minimized,true);
});
test('desktop slots grow from one to three; mobile always has one slot',()=>{
 for(const width of [320,375,390,767]) assert.equal(dockCapacity(width),1);
 assert.equal(dockCapacity(800),2);assert.equal(dockCapacity(1440),3);
 const rows=[1,2,3,4].reduce((state,n)=>open(state,n),[]);
 for(const width of [320,375,390,768,1024,1440]) {
  const layout=dockLayout(rows,{width,height:844});assert.ok(layout.width<=width-16);assert.ok(layout.height<=744);
  assert.equal(layout.expanded.length+layout.bubbles.length,4);assert.ok(layout.expanded.length<=dockCapacity(width));
 }
});
test('window restore admits only bounded unique UUIDs and no content or actor identity',()=>{
 assert.deepEqual(restoreDock('broken'),[]);assert.deepEqual(restoreDock('{}'),[]);
 const rows=restoreDock(JSON.stringify([{id:id(1),content:'private',actorId:id(4),minimized:true},{id:'javascript:bad'},{id:id(1),minimized:false}]));
 assert.deepEqual(rows,[{id:id(1),minimized:false}]);
 assert.equal(restoreDock(JSON.stringify(Array.from({length:30},(_,i)=>({id:id(i+1)})))).length,DOCK_MAX_CHATS);
});
test('closing never deletes a message and bounded overflow retains newest window',()=>{
 let rows=[];for(let i=1;i<=12;i++)rows=open(rows,i);assert.equal(rows.length,DOCK_MAX_CHATS);assert.equal(rows.at(-1).id,id(12));
 rows=updateDock(rows,{type:'close',id:id(12)});assert.equal(rows.length,DOCK_MAX_CHATS-1);
});
test('durable send and continuity algorithms are exact copies of the established Messenger owners',()=>{
 for(const file of ['messengerSendOperation.mjs','messengerContinuity.mjs'])assert.equal(readFileSync(new URL(`../src/components/messenger/dock/${file}`,import.meta.url),'utf8'),readFileSync(new URL(`../src/lib/${file}`,import.meta.url),'utf8'));
});
test('native dock has no iframe bridge, polling, forced focus or alternate send path',()=>{
 const root=readFileSync(new URL('../src/components/messenger/dock/MessengerDock.jsx',import.meta.url),'utf8');
 const panel=readFileSync(new URL('../src/components/messenger/dock/MessengerChat.jsx',import.meta.url),'utf8');
 assert.doesNotMatch(root+panel,/<iframe|postMessage|setInterval|autoFocus/);
 assert.match(root,/event === 'SIGNED_OUT'.*if \(!identity.current\) \+\+generation.current/);assert.match(root,/let firstRead = setTimeout\(\(\) => \{ firstRead = null; requestRefresh\(true\); \}, DOCK_FIRST_READ_FALLBACK_MS\);/);assert.match(root,/status === 'SUBSCRIBED' \|\| \(firstRead && \(status === 'CHANNEL_ERROR' \|\| status === 'TIMED_OUT'\)\)\) subscribed\(\)/);assert.match(root,/workspace: 'resolve'/);assert.match(root,/generation\.current !== epoch/);assert.match(root,/table: 'social_messages'/);
 assert.match(panel,/onMinimize\(\); services.openMessenger\(id\)/);assert.match(panel,/performMessengerSend/);assert.match(panel,/visibleMessageBoundary/);
 // The draft is cleared by the send; the owner keeps the old clearing save only as the fallback.
 assert.match(panel,/continuityOwner\.endSend\(continuity, id, ticket, capturedDraft/);assert.match(readFileSync(new URL('../src/components/messenger/dock/dockContinuityOwner.mjs',import.meta.url),'utf8'),/clearDraftIfUnchanged/);
 assert.match(panel,/nativeEvent\.isComposing/);assert.match(panel,/pending.*ops\.current/);
});

test('notification stacks stay in the viewport above the composer on short phones and keyboards',()=>{
 for(const [height,bottom,panel] of [[568,76,468],[667,76,567],[844,76,680],[900,76,500],[568,296,180]]){
  const placement=dockNotificationLayout(height,bottom,panel);
  assert.ok(height-placement.bottom<=height-bottom-116-12);
  assert.ok(height-placement.bottom-placement.maxHeight>=0);
  assert.ok(placement.maxHeight>=60);
 }
});

test('measured footer and keyboard clearances bound the window without double counting the keyboard',()=>{
 const rows=open([],1);
 const desktop=dockLayout(rows,{width:1440,height:900,clearance:140});assert.equal(desktop.height,500);
 const short=dockLayout(rows,{width:800,height:400,clearance:140});assert.ok(short.height+140+24<=400);
 const keyboard=dockLayout(rows,{width:320,height:280,clearance:8});assert.equal(keyboard.height,248);
 const root=readFileSync(new URL('../src/components/messenger/dock/MessengerDock.jsx',import.meta.url),'utf8');
 assert.match(root,/--sp-footer-height/);assert.match(root,/--ca-bottom-chrome-h/);assert.match(root,/next !== measuredFooter/);
});


test('async token acquisition cannot send an old actor payload as the new account',async()=>{
 const {requestForDockActor}=await import('../src/components/messenger/dock/bindDockRequest.mjs');
 const actor=id(1),other=id(2);let current=actor,calls=0,release;
 const token=user=>`test.${btoa(JSON.stringify({sub:user}))}.test`;
 const pending=requestForDockActor('/api/messenger/send-message',{method:'POST',body:'immutable',actorId:actor,currentActor:()=>current},()=>new Promise(resolve=>{release=resolve;}),()=>{calls++;});
 current=other;release(token(other));await assert.rejects(pending,/Account Changed/);assert.equal(calls,0);
 current=actor;
 await requestForDockActor('/api/messenger/send-message',{method:'POST',body:'immutable',actorId:actor,currentActor:()=>current},async()=>token(actor),async(url,options)=>{calls++;assert.equal(options.body,'immutable');assert.equal(options.headers.Authorization,`Bearer ${token(actor)}`);assert.equal(options.actorId,undefined);return {ok:true};});
 assert.equal(calls,1);
 await assert.rejects(requestForDockActor('/api/messenger/continuity',{actorId:actor,currentActor:()=>actor},async()=>token(other),()=>{calls++;}),/Account Changed/);assert.equal(calls,1);
});

test('quick native unmount flushes draft for the same actor and remains invalid after an account switch',async()=>{
 const {createContinuityController}=await import('../src/components/messenger/dock/messengerContinuity.mjs');
 let actor=id(1),mounted=true,writes=0,notices=0;
 const map=new Map();const storage={getItem:key=>map.get(key)||null,setItem:(key,value)=>map.set(key,value),removeItem:key=>map.delete(key),get length(){return map.size;},key:index=>[...map.keys()][index]};
 const controller=createContinuityController({actorId:id(1),workspace:{workspace:'social'},storage,isCurrent:()=>actor===id(1),changed:()=>{if(mounted)notices++;},request:async body=>{writes++;return {ok:true,status:200,body:{success:true,revision:1,value:body.value}};}});
 controller.edit(id(10),'draft',{text:'Draft Before Minimize',replyToId:null});const queued=controller.write(id(10),'draft');mounted=false;const before=notices;
 await queued;assert.equal(writes,1);assert.equal(notices,before);
 actor=id(2);await controller.write(id(10),'draft');assert.equal(writes,1);
 const source=readFileSync(new URL('../src/components/messenger/dock/MessengerChat.jsx',import.meta.url),'utf8');assert.match(source,/continuityOwner.get\(actorId/);
});

test('an authoritative zero clears a minimized unread flag after the panel unmounts',()=>{
 let chats=open([],1,{incoming:true});chats=updateDock(chats,{type:'minimize',id:id(1)});
 chats=updateDock(chats,{type:'refresh',conversation:{id:id(1),unreadCount:0}});assert.equal(chats[0].unread,false);assert.equal(chats[0].minimized,true);
 const source=readFileSync(new URL('../src/components/messenger/dock/MessengerChat.jsx',import.meta.url),'utf8');
 const section=source.slice(source.indexOf("const saved = await persistReadWithRetry(() => request('mark-read'"),source.indexOf('const prefs = await services.getPreferences'));
 assert.ok(section.indexOf("broadcastSync('smarter_poker_unread_sync'")<section.indexOf('!mounted.current'));
 assert.match(section,/identity.current !== actorId/);
});

test('minimize/restore reuses one continuity owner so late receipts retain the newer draft',async()=>{
 const {createDockContinuityOwner}=await import('../src/components/messenger/dock/dockContinuityOwner.mjs');
 let actor=id(1),notices=0,finish;
 const map=new Map();const storage={getItem:key=>map.get(key)||null,setItem:(key,value)=>map.set(key,value),removeItem:key=>map.delete(key),get length(){return map.size;},key:index=>[...map.keys()][index]};
 const owner=createDockContinuityOwner({getIdentity:()=>actor,notify:()=>notices++});
 const options={storage,request:()=>new Promise(resolve=>{finish=resolve;})};
 const first=owner.get(actor,{workspace:'social'},options);first.edit(id(10),'draft',{text:'First Draft',replyToId:null});
 // Two turns: a save waits one turn for the conversation's other field (continuitySaveBatch.mjs, 2026-12-21).
 const writing=first.write(id(10),'draft');await Promise.resolve();await Promise.resolve();
 const restored=owner.get(actor,{workspace:'social'},options);assert.equal(restored,first);
 restored.edit(id(10),'draft',{text:'Newer Restored Draft',replyToId:null});
 finish({ok:true,status:200,body:{success:true,revision:1}});await writing;
 assert.equal(restored.state(id(10)).draft.text,'Newer Restored Draft');assert.equal(restored.state(id(10)).draft.dirty,true);
 assert.equal(JSON.parse([...map.values()][0]).draft.text,'Newer Restored Draft');
 const reading=restored.read(id(10));await Promise.resolve();const before=notices;owner.clear();
 finish({ok:true,status:200,body:{success:true,state:{draft:{text:'Old',replyToId:null,revision:2},position:{messageId:null,offset:0,revision:0},pin:{value:false,revision:0}}}});await reading;
 assert.equal(notices,before);actor=id(2);const other=owner.get(actor,{workspace:'social'},options);assert.equal(other.state(id(10)).draft.text,'');
});

// 2026-11-18: "signal timed out" was printed in red over the poker table.
test('a failed dock request is said plainly, and a background refresh never floats over the page', async () => {
 const { dockFailureText } = await import('../src/components/messenger/dock/dockState.mjs');
 assert.equal(dockFailureText(Object.assign(new Error('signal timed out'), { name: 'TimeoutError' })), 'Messages Are Taking Too Long. Try Again');
 assert.equal(dockFailureText(new TypeError('Failed to fetch')), 'Messages Are Unavailable. Check Your Connection');
 assert.equal(dockFailureText(new Error('Messenger Is Temporarily Unavailable')), 'Messenger Is Temporarily Unavailable');
 const dock = readFileSync(new URL('../src/components/messenger/dock/MessengerDock.jsx', import.meta.url), 'utf8');
 assert.ok(dock.includes('setInboxError(dockFailureText(failure));'));
 assert.ok(!dock.includes('setError(failure.message)'));
 assert.ok(dock.includes('{error && <p role="alert" className="dock-preview-error">{error}</p>}'));
});

test('MessengerChat, messengerSendOperation and messenger.js normalize raw timeout/abort transport errors', async () => {
 const { createMessengerSendOperation, performMessengerSend } = await import('../src/components/messenger/dock/messengerSendOperation.mjs');
 const map = new Map();
 const storage = { getItem: k => map.get(k) || null, setItem: (k, v) => map.set(k, v), removeItem: k => map.delete(k), get length() { return map.size; }, key: i => [...map.keys()][i] };
 const op = createMessengerSendOperation({ actorId: id(1), conversationId: id(10), content: 'Hello' });
 await performMessengerSend(op, {
  storage,
  currentActor: () => id(1),
  send: async () => { throw Object.assign(new Error('signal timed out'), { name: 'TimeoutError' }); },
  changed: () => {},
 });
 assert.equal(op.status, 'failed');
 assert.equal(op.error, 'Messages Are Taking Too Long. Try Again');
 const chat = readFileSync(new URL('../src/components/messenger/dock/MessengerChat.jsx', import.meta.url), 'utf8');
 assert.ok(!chat.includes('setError(failure.message)'), 'MessengerChat must not render raw failure.message');
 assert.ok(chat.includes('setError(dockFailureText(failure))'));
 const page = readFileSync(new URL('../pages/hub/messenger.js', import.meta.url), 'utf8');
 assert.ok(page.includes('setInboxError(dockFailureText(error));'));
 assert.ok(!page.includes("setInboxError(error.message || 'Inbox Unavailable. Please Retry.')"));
});

const peer = { id: 'peer', display_name: 'Cody' };
async function account(allowed, error = null) {
    const conversation = { id: 'chat', otherUser: peer };
    const excluded = [{ is_group: true }, { isAccounting: true }, { club: true }].map(row =>
        ({ ...row, otherUser: { ...peer, is_club_identity: !!row.club } }));
    const workspace = { conversation, conversations: [conversation, ...excluded] };
    let fields;
    const caller = { rpc(name) {
        assert.equal(name, 'fn_is_platform_admin');
        return { data: allowed, error };
    } };
    const db = { from(table) {
        assert.equal(table, 'profiles');
        return { select(columns) {
            fields = columns;
            return { in(key, ids) {
                assert.equal(key, 'id');
                assert.deepEqual(ids, ['peer']);
                return { data: [{ id: 'peer', username: 'RiverAce', full_name: 'Cody Example', email: 'private' }] };
            } };
        } };
    } };
    await messengerAccounts(db, caller, 'viewer', workspace);
    for (const row of excluded) {
        assert.equal(row.pokerAlias, undefined);
        assert.equal(row.staffName, undefined);
    }
    assert.equal(conversation.otherUser.username, 'RiverAce');
    assert.equal(conversation.pokerAlias, 'RiverAce');
    assert.equal(JSON.stringify(conversation.otherUser).includes('Example'), false);
    assert.equal(JSON.stringify(workspace).includes('private'), false);
    return { workspace, fields };
}

test('players, club roles and uncertain permission never query or receive real names', async () => {
    for (const [allowed, error] of [[false], [null], ['true'], [true, { code: '42501' }]]) {
        const { workspace, fields } = await account(allowed, error);
        assert.equal(fields, 'id,username,alias');
        assert.equal(JSON.stringify(workspace).includes('Example'), false);
        assert.equal(organizeConversations(workspace.conversations, { query: 'Example' }).length, 0);
    }
});

test('only the verified staff viewer gets the real name for lookup alongside the poker alias', async () => {
    const { workspace, fields } = await account(true);
    assert.match(fields, /full_name/);
    assert.equal(dockAccountLabel(workspace.conversation, 'viewer'), 'Cody Example @RiverAce');
    assert.equal(dockAccountLabel(workspace.conversation, 'other'), 'Cody @RiverAce');
    assert.equal(dockAccount({ ...workspace.conversation, pokerAlias: 'CODY' }, 'other').alias, null);
    assert.deepEqual(workspace.conversation.staffName, { viewerId: 'viewer', realName: 'Cody Example' });
    for (const query of ['example', '@riverace', 'RIVERACE']) {
        assert.deepEqual(organizeConversations(workspace.conversations, { query, viewerId: 'viewer' }), [workspace.conversation]);
    }
    assert.deepEqual(organizeConversations(workspace.conversations, { query: 'example', viewerId: 'another' }), []);
});

test('account projection follows workspace authorization and uses the request token', () => {
    const route = readFileSync(new URL('../pages/api/messenger/get-conversations.js', import.meta.url), 'utf8');
    assert.match(route, /await getMessengerWorkspace[^;]+;\s*try \{\s*await messengerAccounts\(getSupabase\(\), callerSupabase\(req\), userId, workspace\)/);
    assert.match(route, /private, no-store/);
});

test('the alias opens the exact Hub account, never a display name or fallback alias', async () => {
    const { dockProfilePath } = await import('../src/components/messenger/dock/dockState.mjs');
    const { workspace: { conversation } } = await account(true);
    assert.equal(dockProfilePath(conversation), '/hub/user/RiverAce');
    const peer = username => ({ pokerAlias: username, otherUser: { username } });
    assert.equal(dockProfilePath(peer('Ace + 5')), '/hub/user/Ace%20%2B%205');
    for (const invalid of [null, '', '.', '..', 'a/b', 'a?b', 'a#b', 'a'.repeat(65)]) {
        assert.equal(dockProfilePath(peer(invalid)), null);
    }
    for (const overrides of [{ is_group: true }, { isAccounting: true }, { otherUser: {} },
        { pokerAlias: 'Stale' }, { otherUser: { username: 'RiverAce', is_club_identity: true } }]) {
        assert.equal(dockProfilePath({ ...conversation, ...overrides }), null);
    }
});

test('the rendered alias is an independent profile link, even when it doubles as the name', async () => {
    const { default: { AccountLabel } } = await import('./helpers/messengerAlias.mjs');
    const { createElement } = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const render = conversation => renderToStaticMarkup(createElement(AccountLabel, {
        conversation, account: dockAccount(conversation, 'viewer'),
    }));
    const dm = { pokerAlias: 'RiverAce', otherUser: { username: 'RiverAce' } };
    const html = render(dm);
    assert.match(html, /<a href="\/hub\/user\/RiverAce" target="_blank" rel="noopener noreferrer"[^>]*>RiverAce<\/a>/);
    assert.match(render({ ...dm, title: 'Jamie' }), /Jamie .*<a [^>]*>@RiverAce<\/a>/);
    assert.doesNotMatch(render({ ...dm, is_group: true }), /<a /);
    assert.doesNotMatch(render({ ...dm, pokerAlias: 'Stale' }), /<a /);
});

test('a name in a chat opens the record in the club chosen there, and nobody else gets one', async () => {
    const { default: { AccountLabel } } = await import('./helpers/messengerAlias.mjs');
    const { createElement } = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const row = { otherUser: { id: id(3), username: 'Ace' }, clubId: null };
    const db = { from: () => ({ select: () => ({ in: () => ({ data: [row.otherUser] }) }) }) };
    await messengerAccounts(db, { rpc: async () => ({ data: false }) }, id(1), { conversations: [row],
        clubs: [{ id: 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4', canManage: true }] });
    assert.equal(row.kingsManager, undefined, 'no club is singled out by the server');
    const chosen = { viewerId: id(1), playerId: id(3), clubId: id(21) };
    const html = (conversation, viewer = id(1), club = chosen) => renderToStaticMarkup(createElement(AccountLabel,
        { conversation, account: dockAccount(conversation, viewer, undefined, club) }));
    assert.ok(html(row).includes(`href="/hub/club-arena/clubs/${id(21)}/members/${id(3)}"`));
    assert.ok(html(row, id(1), { ...chosen, clubId: id(22) }).includes(`/clubs/${id(22)}/members/`));
    assert.ok(html(row, id(1), null).includes('/hub/user/Ace'), 'no club chosen, and the chat list');
    assert.ok(html(row, id(2)).includes('/hub/user/Ace'), 'another viewer');
    assert.ok(!html({ ...row, otherUser: { ...row.otherUser, id: id(6) } }).includes('/members/'), 'another peer');
    assert.ok(!html({ ...row, is_group: true }).includes('<a '));
    for (const path of ['pages/hub/messenger.js', 'src/components/messenger/dock/MessengerChat.jsx']) {
        const source = readFileSync(new URL('../' + path, import.meta.url), 'utf8');
        assert.match(source, /onClub=\{setRecordClub\} \/>/, path);
        assert.match(source, /= dockAccount\([^)]+, recordClub\)/, path);
        // Declared in the component that uses it: in any other one the chat would crash as it opens.
        const owner = found => source.slice(0, source.search(found)).match(/^(?:export default )?function \w+/gm).at(-1);
        assert.equal(owner(/const \[recordClub, setRecordClub\] = useState\(null\)/), owner(/onClub=\{setRecordClub\}/), path);
    }
});

test('Messenger opens the same club cashier in both direct-message views', async () => {
    for (const path of ['pages/hub/messenger.js','src/components/messenger/dock/MessengerChat.jsx']) {
        const source = readFileSync(new URL('../' + path, import.meta.url), 'utf8');
        assert.match(source, /<MessengerChips db=\{[^}]+\} viewer=\{[^}]+\} conversation=\{[^}]+\}/);
    }
    const { chipAmount, loadCashier, sendChips, claimChips, claimDestinations } = await import('../src/components/messenger/dock/messengerChipTransfer.mjs');
    for (const input of ['0', '-1', '1e3', '1.001', '1000000001', '', '1,000']) assert.equal(chipAmount(input), null);
    const club = 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
    const viewer = id(1), recipient = id(2);
    const kings = { id: club, name: 'KINGS CLUB', role: 'owner' };
    const live = () => true;
    const row = { user_id: recipient, player_wallet: 0, agent_wallet: null, promo_wallet: null };
    let sessionId = viewer, staff = true, success = false;
    let balanceOnly = false;
    let wrongDestination = false;
    let alternate;
    const writes = [];
    const db = {
        auth: { getSession: async () => ({ data: { session: { user: { id: sessionId }, access_token: 'test' } } }) },
        rpc(name, args) {
            assert.equal(args.p_club_id, club);
            return { setHeader(key, value) {
                assert.equal(key, 'Authorization');
                assert.equal(value, 'Bearer test');
                return { abortSignal: async () => {
                    if (name === 'fn_can_use_club_bank') return { data: staff };
                    if (name === 'fn_club_money_panel') return { data: { authorized: true, club_id: club, club_treasury: 500, club_promo_wallet: 40 } };
                    if (name === 'fn_cashier_recipient_wallet_balances') {
                        assert.deepEqual(args.p_user_ids, balanceOnly ? [recipient] : [recipient, viewer]);
                        return { data: balanceOnly ? [row] : [
                            { user_id: viewer, agent_wallet: 25, player_wallet: 15, promo_wallet: 30 }, row,
                        ] };
                    }
                    if (name === 'fn_club_wallet_claim_back') {
                        writes.push(args);
                        return { data: { success: true, op_id: args.p_op_id, transaction_id: id(5),
                            amount: args.p_amount, source: args.p_source, destination: wrongDestination ? "club_bank" : args.p_destination,
                            returned_amount: success ? args.p_amount : 0, credit_repaid: 0,
                            holder_balance_after: 3.5, destination_balance_after: 200 } };
                    }
                    if (alternate) {
                        assert.equal(name, alternate.rpc);
                        writes.push(args);
                        return { data: { success: true, transaction_id: id(5), amount: args.p_amount,
                            source: alternate.source, [alternate.after]: 0, recipient_balance_after: 30,
                            destination: args.p_destination } };
                    }
                    assert.equal(name, 'fn_club_bank_send');
                    writes.push(args);
                    return { data: { success: true, transaction_id: id(5), amount: 10.25, bank_after: 489.75,
                        recipient_balance_after: 10.25, destination: success ? 'player_wallet' : 'agent_wallet' } };
                } };
            } };
        },
    };
    const cashier = await loadCashier(db, viewer, recipient, kings, live);
    assert.deepEqual(cashier.wallets, ['player_wallet']);
    staff = false;
    await assert.rejects(loadCashier(db, viewer, recipient, kings, live));
    staff = true;
    await assert.rejects(loadCashier(db, viewer, viewer, kings, live));
    await assert.rejects(loadCashier(db, viewer, recipient, kings, () => false));
    const send = (text = '10.25', dest = 'player_wallet') => sendChips(db, viewer, recipient, live, cashier, text, dest);
    assert.throws(() => send('501'));
    assert.throws(() => send('10', 'agent_wallet'));
    assert.equal(writes.length, 0);

    const storage = () => {
        const map = new Map();
        return { getItem: key => map.get(key) ?? null, removeItem: key => map.delete(key),
            setItem: (key, value) => map.set(key, value) };
    };
    const prior = globalThis.window, locks = Object.getOwnPropertyDescriptor(navigator, 'locks');
    globalThis.window = { localStorage: storage(), sessionStorage: storage() };
    Object.defineProperty(navigator, 'locks', { configurable: true, value: { request: async (_key, _opts, fn) => fn() } });
    try {
        sessionId = id(3);
        await assert.rejects(send(), /Account Changed/);
        assert.equal(writes.length, 0);
        sessionId = viewer;
        const first = send();
        assert.equal(first, send());
        await assert.rejects(first, /Not Confirmed/);
        assert.equal(writes.length, 1);
        assert.equal(writes[0].p_reason, 'Kings Club Messenger', 'a retry saved before every club had the buttons still matches');
        assert.equal(writes[0].p_to_user_id, recipient);
        assert.equal(writes[0].p_amount, 10.25);
        assert.equal(writes[0].p_destination, 'player_wallet');
        const { createHash } = await import('node:crypto');
        const key = 'smarter-poker:agent-wallet-operation:v1:' + createHash('sha256').update(
            JSON.stringify([viewer, club, recipient, 'club_bank_send', 'club_chips', '10.25'])).digest('hex');
        assert.equal(window.localStorage.getItem(key), writes[0].p_op_id);
        success = true;
        await send();
        assert.deepEqual(writes[1], writes[0]);
        assert.equal(window.localStorage.getItem(key), null);
        await send();
        assert.notEqual(writes[2].p_op_id, writes[0].p_op_id);

        row.player_wallet = 13.75;
        row.promo_wallet = 15;
        balanceOnly = true;
        const bar = await loadCashier(db, viewer, recipient, kings, live, false);
        assert.deepEqual(bar.sources, {});
        balanceOnly = false;
        const snapshot = await loadCashier(db, viewer, recipient, kings, live);
        const claim = (text = '10.25', source = 'player_wallet', into = 'club_bank') =>
            claimChips(db, viewer, recipient, live, snapshot, text, source, into);
        assert.throws(() => claimChips(db, viewer, recipient, live, bar, '1', 'player_wallet', 'club_bank'));
        assert.throws(() => claimChips(db, viewer, recipient, live, snapshot, '1', 'player_wallet'));
        assert.throws(() => claim('1', 'promo_wallet', 'club_bank'));
        assert.throws(() => claim('1', 'promo_wallet', 'player_wallet'));
        assert.throws(() => claim('1', 'player_wallet', 'unknown'));
        assert.deepEqual(claimDestinations(snapshot, 'promo_wallet'), ['promo_wallet', 'club_promo_wallet']);
        const admin = { ...snapshot, sources: { ...snapshot.sources, player_wallet: null, agent_wallet: 0 } };
        assert.deepEqual(claimDestinations(admin, 'player_wallet'),
            ['club_bank', 'agent_wallet', 'promo_wallet', 'club_promo_wallet']);
        assert.throws(() => claimChips(db, viewer, recipient, live, admin, '1', 'player_wallet', 'player_wallet'));
        assert.throws(() => claim('13.76'));
        assert.throws(() => claim('1', 'agent_wallet'));
        assert.throws(() => claimChips(db, viewer, id(3), live, snapshot, '1', 'promo_wallet', 'club_promo_wallet'));
        assert.throws(() => claimChips(db, viewer, recipient, () => false, snapshot, '1', 'promo_wallet', 'club_promo_wallet'));
        sessionId = id(3);
        await assert.rejects(claim(), /Account Changed/);
        assert.equal(writes.length, 3);
        sessionId = viewer;
        success = false;
        const pending = claim();
        assert.equal(claim(), pending);
        await assert.rejects(pending, /Not Confirmed/);
        assert.equal(writes[3].p_source, 'player_wallet');
        assert.equal(writes[3].p_from_user_id, recipient);
        assert.equal(writes[3].p_destination, 'club_bank');
        assert.notEqual(writes[3].p_op_id, writes[2].p_op_id);
        success = true;
        const oldKey = 'smarter-poker:agent-wallet-operation:v1:' + createHash('sha256').update(
            JSON.stringify([viewer, club, recipient, 'club_bank_claim', 'club_chips', '10.25'])).digest('hex');
        assert.equal(window.localStorage.getItem(oldKey), writes[3].p_op_id);
        await claim('10.25', 'promo_wallet', 'club_promo_wallet');
        assert.equal(writes[4].p_destination, 'club_promo_wallet');
        assert.notEqual(writes[3].p_op_id, writes[4].p_op_id);
        await claim();
        assert.deepEqual(writes[5], writes[3]);
        wrongDestination = true;
        const intoAgent = claim('1', 'player_wallet', 'agent_wallet');
        const intoPlayer = claim('1', 'player_wallet', 'player_wallet');
        assert.notEqual(intoAgent, intoPlayer);
        await Promise.all([assert.rejects(intoAgent, /Not Confirmed/), assert.rejects(intoPlayer, /Not Confirmed/)]);
        const uncertain = writes.slice(-2);
        assert.notEqual(uncertain[0].p_op_id, uncertain[1].p_op_id);
        wrongDestination = false;
        for (const operation of uncertain) {
            await claim('1', 'player_wallet', operation.p_destination);
            assert.deepEqual(writes.at(-1), operation);
        }
        await claim('1', 'promo_wallet', 'promo_wallet');
        assert.equal(writes.at(-1).p_destination, 'promo_wallet');
        assert.deepEqual(cashier.sources, { club_bank: 500, club_promo_wallet: 40,
            player_wallet: 15, agent_wallet: 25, promo_wallet: 30 });
        const both = await loadCashier(db, viewer, recipient, kings, live);
        const pay = (source, amount = '10.25') => sendChips(db, viewer, recipient, live, both, amount, 'promo_wallet', source);
        assert.throws(() => pay('player_wallet', '15.01'));
        assert.throws(() => pay('unavailable'));
        const ids = new Set();
        for (const [source, rpc, after, destination] of [
            ['player_wallet', 'fn_cashier_player_wallet_send', 'player_wallet_after', 'promo_wallet'],
            ['agent_wallet', 'fn_agent_wallet_send', 'agent_wallet_after', 'promo_wallet'],
            ['promo_wallet', 'fn_promo_wallet_send', 'sender_promo_after', 'cashier_promo_wallet'],
            ['club_promo_wallet', 'fn_club_promo_wallet_send', 'pot_after', 'cashier_promo_wallet'],
        ]) {
            alternate = { source, rpc, after: 'bank_after' };
            await assert.rejects(pay(source), /Not Confirmed/);
            const pending = writes.at(-1);
            assert.equal(pending.p_destination, destination);
            ids.add(pending.p_op_id);
            alternate.after = after;
            await pay(source);
            assert.deepEqual(writes.at(-1), pending);
        }
        assert.equal(ids.size, 4);
    } finally {
        if (prior === undefined) delete globalThis.window; else globalThis.window = prior;
        if (locks) Object.defineProperty(navigator, 'locks', locks); else delete navigator.locks;
    }
});
test('a refused dock message can be removed, so the same words are not blocked for good', () => {
 const source=readFileSync(new URL('../src/components/messenger/dock/MessengerChat.jsx',import.meta.url),'utf8');
 const remove=source.slice(source.indexOf('const removeRefused = requestId'),source.indexOf('const send = (content = draft.text'));
 // Only a definite refusal: an unknown outcome keeps its request and its Retry.
 assert.match(remove,/if \(!operation\?\.refusal \|\| operation\.receipt \|\| operation\.inFlight\) return;/);
 assert.match(remove,/forgetMessengerSendOperation\(window\.localStorage, operation\)/);
 assert.match(remove,/ops\.current\.delete\(requestId\)/);
 assert.doesNotMatch(remove,/performMessengerSend|attempt\(|services\.request/,'removing sends nothing');
 assert.match(source,/message\.sendProblem \? <span key="status-refused"><span role="alert">\{message\.sendProblem\}<\/span>.*?removeRefused\(message\.request_id\)\}>Remove<\/button>/);
});
