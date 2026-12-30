import test from 'node:test';
import assert from 'node:assert/strict';
import { getMessengerWorkspace, searchMessengerWorkspace, readMessengerMessages } from '../src/lib/messengerWorkspace.mjs';

test('header unread total includes only reachable social, club and private invoice inboxes', async () => {
    const { getMessengerUnreadSummary } = await import('../src/lib/messengerWorkspace.mjs');
    const { db } = fixture({ role: 'owner' });
    const summary = await getMessengerUnreadSummary(db, ids.user);
    assert.equal(summary.total, 3);
    assert.equal(summary.social, 1);
    assert.deepEqual(summary.clubs[ids.club], { messages: 1, invoices: 1 });
});

test('both club tabs have counts even when only Messages is open', async () => {
    const { db } = fixture();
    const result = await getMessengerWorkspace(db, ids.user, { workspace: 'club', clubId: ids.club });
    assert.deepEqual(result.unreadCounts, { messages: 1, invoices: 1 });
});

test('hidden payee documents never become phantom header or invoice badges', async () => {
    const { getMessengerUnreadSummary } = await import('../src/lib/messengerWorkspace.mjs');
    const { db, tables } = fixture();
    tables.accounting_conversations[0].recipient_visible = false;
    const summary = await getMessengerUnreadSummary(db, ids.user);
    assert.equal(summary.total, 2);
    assert.equal(summary.clubs[ids.club].invoices, 0);
});

test('page-less club invoices are counted once and revoked clubs disappear', async () => {
    const { getMessengerUnreadSummary } = await import('../src/lib/messengerWorkspace.mjs');
    const pageLess = fixture({ page: false });
    assert.equal((await getMessengerUnreadSummary(pageLess.db, ids.user)).total, 2);
    const revoked = fixture({ member: false });
    assert.equal((await getMessengerUnreadSummary(revoked.db, ids.user)).total, 1);
});

test('failed unread authority stays unavailable rather than returning a false zero', async () => {
    const { getMessengerUnreadSummary } = await import('../src/lib/messengerWorkspace.mjs');
    await assert.rejects(() => getMessengerUnreadSummary(fixture({ broken: 'visibility' }).db, ids.user));
});

const ids = { user:'00000000-0000-4000-8000-000000000001', other:'00000000-0000-4000-8000-000000000002', club:'10000000-0000-4000-8000-000000000001', second:'10000000-0000-4000-8000-000000000002', page:'20000000-0000-4000-8000-000000000001', social:'30000000-0000-4000-8000-000000000001', chat:'30000000-0000-4000-8000-000000000002', invoice:'30000000-0000-4000-8000-000000000003', agentInvoice:'30000000-0000-4000-8000-000000000004' };
function fixture({ member=true, role='player', broken=null, cap=200, page=true }={}) {
    const tables={
        club_members: member ? [{ user_id:ids.user, club_id:ids.club, role, status:'active', membership_lifecycle_status:'active', is_active:true }] : [],
        clubs:[{ id:ids.club, name:'First Club' }],
        social_pages:page ? [{id:ids.page, linked_entity_id:ids.club, linked_entity_type:'club'}] : [],
        social_conversations:[ids.social, ids.chat, ids.invoice, ids.agentInvoice].map(id=>({id,group_name:id,is_request:false})),
        social_conversation_participants:[{conversation_id:ids.invoice,user_id:ids.user,context_entity_id:page ? ids.page:null}],
        accounting_conversations:[{conversation_id:ids.invoice,scope_id:ids.club,recipient_id:ids.user,sender_id:ids.other,issuer_type:'club'}, {conversation_id:ids.agentInvoice,scope_id:ids.club,recipient_id:ids.other,sender_id:ids.user,issuer_type:'club'}],
    };
    const calls=[];
    const db={ from(table) {
        let data=[...(tables[table] || [])], limit=Infinity, order=null, ascending=true;
        const q={select(){return q;},eq(k,v){data=data.filter(r=>r[k]===v);return q;},neq(k,v){data=data.filter(r=>r[k]!==v);return q;},contains(k,v){data=data.filter(r=>Object.entries(v).every(([key,value])=>r[k]?.[key]===value));return q;},in(k,values){data=data.filter(r=>values.includes(r[k]));return q;},gt(k,v){data=data.filter(r=>r[k]>v);return q;},not(k,op,v){data=data.filter(r=>r[k]!==v);return q;},lte(k,v){data=data.filter(r=>r[k]<=v);return q;},order(k,options={}){order=k;ascending=options.ascending!==false;return q;},limit(n){limit=n;return q;},then(resolve,reject){calls.push(table);if(order)data.sort((a,b)=>String(a[order]).localeCompare(String(b[order]))*(ascending?1:-1));return Promise.resolve({data:data.slice(0,Math.min(cap,limit)),error:broken===table?{code:'42501'}:null}).then(resolve,reject);}};
        return q;
    },async rpc(name,args){calls.push({...args,rpc:name});if(name==='fn_ca_is_cert_account')return {data:false};if(name==='fn_messenger_private_message_page')return {data:tables.messages||[],error:broken==='messages'?{code:'42883'}:null};if(name==='fn_messenger_private_search_messages')return {data:tables.searchResults||[],error:broken==='search'?{code:'57014'}:null};if(name==='fn_messenger_private_accounting_threads')return {data:tables.accounting_conversations.filter(c=>args.p_conversation_ids.includes(c.conversation_id)).map(c=>({conversation_id:c.conversation_id,recipient_visible:c.recipient_visible!==false&&c.recipient_id===args.p_user_id,last_message_preview:'Visible Document'})),error:broken==='visibility'?{code:'42501'}:null};if(name==='fn_messenger_private_invoice_attention')return {data:tables.accounting_conversations.filter(c=>args.p_conversation_ids.includes(c.conversation_id)).map(c=>({conversation_id:c.conversation_id,requires_action:c.requires_action===true})),error:broken==='attention'?{code:'42501'}:null};if(name==='fn_messenger_private_weekly_summary')return {data:Object.hasOwn(tables,'weeklyReceipt')?tables.weeklyReceipt:{contract_version:1,user_id:args.p_user_id,club_id:args.p_club_id,period_id:args.p_period_id,summary:tables.report},error:broken==='summary'?{code:'42501'}:null};if(broken==='rpc')return {data:null,error:{code:'57014'}}; const convs=args.p_context_entity_id ? [ids.chat,ids.invoice,ids.agentInvoice] : page ? [ids.social] : [ids.social,ids.invoice,ids.agentInvoice];return {data:convs.map(id=>({conversation_id:id,title:id,is_group:true,unread_count:tables.unread_counts?.[id]??1})),error:null};}};
    return {db,tables,calls};
}

test('social entry ignores saved or forged club context and reports actual memberships',async()=>{
 const {db,calls}=fixture(); const result=await getMessengerWorkspace(db,ids.user,{workspace:'social',contextEntityId:ids.page,clubId:ids.club,folder:'invoices'});
 assert.deepEqual(result.conversations.map(c=>c.id),[ids.social]); assert.equal(result.clubs.length,1);assert.equal(result.workspace,'social');assert.equal(result.clubs[0].canManage,false);assert.ok(calls.some(c=>c.p_context_entity_id===null));
});
test('nonmembers receive no Club Arena widget data',async()=>{const {db}=fixture({member:false});const r=await getMessengerWorkspace(db,ids.user,{workspace:'social'});assert.deepEqual(r.clubs,[]);});
test('a forged club URL cannot grant membership',async()=>{const {db}=fixture({member:false});await assert.rejects(getMessengerWorkspace(db,ids.user,{workspace:'club',clubId:ids.club}),e=>e.status===403);});
test('membership in a different club does not grant access',async()=>{const {db}=fixture();await assert.rejects(getMessengerWorkspace(db,ids.user,{workspace:'club',clubId:ids.second}),e=>e.status===403);});
test('club messages exclude all accounting threads',async()=>{const {db}=fixture();const r=await getMessengerWorkspace(db,ids.user,{workspace:'club',clubId:ids.club});assert.deepEqual(r.conversations.map(c=>c.id),[ids.chat]);});
test('invoice tab includes recipient documents and discussions, not every issuer-to-agent thread',async()=>{const {db}=fixture({role:'owner'});const r=await getMessengerWorkspace(db,ids.user,{workspace:'club',clubId:ids.club,folder:'invoices'});assert.deepEqual(r.conversations.map(c=>c.id),[ids.invoice]);assert.equal(r.conversations[0].isAccounting,true);});
test('a read invoice keeps its tab attention only when the private reader reports explicit action',async()=>{
 const {db,tables,calls}=fixture();
 tables.unread_counts={[ids.invoice]:0};
 tables.accounting_conversations[0].requires_action=true;
 const r=await getMessengerWorkspace(db,ids.user,{workspace:'club',clubId:ids.club,folder:'invoices'});
 assert.equal(r.unreadCounts.invoices,0);
 assert.equal(r.attentionCounts.invoices,1);
 assert.equal(r.conversations[0].requiresAction,true);
 assert.ok(calls.some(c=>c.rpc==='fn_messenger_private_invoice_attention'&&c.p_user_id===ids.user));
});
test('invoice attention retains every unread message and adds no duplicate marker for that thread',async()=>{
 const {db,tables}=fixture();
 tables.unread_counts={[ids.invoice]:2};
 tables.accounting_conversations[0].requires_action=true;
 const r=await getMessengerWorkspace(db,ids.user,{workspace:'club',clubId:ids.club,folder:'invoices'});
 assert.equal(r.unreadCounts.invoices,2);
 assert.equal(r.attentionCounts.invoices,2);
});
test('an invoice action-reader outage is unavailable rather than treated as no action',async()=>{
 const {db}=fixture({broken:'attention'});
 await assert.rejects(getMessengerWorkspace(db,ids.user,{workspace:'club',clubId:ids.club,folder:'invoices'}),e=>e.status===503);
});
test('invoice notification resolves its workspace even from social entry',async()=>{const {db}=fixture();const r=await getMessengerWorkspace(db,ids.user,{workspace:'resolve',conversationId:ids.invoice});assert.equal(r.clubId,ids.club);assert.equal(r.folder,'invoices');assert.equal(r.conversation.id,ids.invoice);});
test('notification cannot resolve a conversation without participation',async()=>{const {db}=fixture();await assert.rejects(getMessengerWorkspace(db,ids.user,{workspace:'resolve',conversationId:ids.agentInvoice}),e=>e.status===403);});
test('removed club membership cannot be restored by a notification',async()=>{const {db}=fixture({member:false});await assert.rejects(getMessengerWorkspace(db,ids.user,{workspace:'resolve',conversationId:ids.invoice}),e=>e.status===403);});
test('accounting classification outages never put invoices into social messages',async()=>{const {db}=fixture({broken:'accounting_conversations',page:false});await assert.rejects(getMessengerWorkspace(db,ids.user,{workspace:'social'}),e=>e.status===503);});
test('membership outage is distinct from no memberships',async()=>{const {db}=fixture({broken:'club_members'});await assert.rejects(getMessengerWorkspace(db,ids.user,{workspace:'social'}),e=>e.status===503);});
test('RPC outage does not fall back to unclassified messages',async()=>{const {db}=fixture({broken:'rpc'});await assert.rejects(getMessengerWorkspace(db,ids.user,{workspace:'social'}),e=>e.status===503);});
test('ordinary member access never grants club representative identity',async()=>{const {db}=fixture();const r=await getMessengerWorkspace(db,ids.user,{workspace:'club',clubId:ids.club});assert.equal(r.clubs[0].canManage,false);});
// 2026-12-05: a page shorter than PAGE_ROWS ends the read (no trailing empty
// request). Production's gateway cap is 1,000 rows, above PAGE_ROWS, so a cap-1
// gateway is no longer modelled; __tests__/messenger-request-volume.test.mjs pins
// both the cap relation and that a FULL page still continues to the next.
test('every joined club loads, with one membership read for a short page',async()=>{const {db,tables,calls}=fixture();tables.club_members.push({...tables.club_members[0],club_id:ids.second});tables.clubs.push({id:ids.second,name:'Second Club'});const r=await getMessengerWorkspace(db,ids.user,{workspace:'social'});assert.equal(r.clubs.length,2);assert.equal(calls.filter(c=>c==='club_members').length,1);});
test('page-less club invoices never mix with personal messages',async()=>{const {db}=fixture({page:false});const social=await getMessengerWorkspace(db,ids.user,{workspace:'social'});assert.deepEqual(social.conversations.map(c=>c.id),[ids.social]);const club=await getMessengerWorkspace(db,ids.user,{workspace:'club',clubId:ids.club});assert.deepEqual(club.conversations,[]);const invoice=await getMessengerWorkspace(db,ids.user,{workspace:'club',clubId:ids.club,folder:'invoices'});assert.deepEqual(invoice.conversations.map(c=>c.id),[ids.invoice]);});

test('client metadata cannot forge an accounting receipt',async()=>{
 const {verifyAccountingMessage}=await import('../src/lib/accountingMessage.mjs');
 const message={id:'fake',message_type:'invoice',content:'Pay 1000',media_metadata:{kind:'accounting_invoice',accounting_verified:true,status:'paid'}};
 const result=verifyAccountingMessage(message,null);
 assert.equal(result.message_type,'text');assert.equal(result.media_metadata.accounting_verified,false);
});
test('current invoice status is read from its real delivery link while issued status remains recorded',async()=>{
 const {verifyAccountingMessage}=await import('../src/lib/accountingMessage.mjs');
 const message={id:'real',message_type:'invoice',media_metadata:{kind:'accounting_invoice',invoice_id:'forged',status:'pending'}};
 const result=verifyAccountingMessage(message,{id:'real-invoice',status:'paid',chips_transferred:true});
 assert.equal(result.media_metadata.accounting_verified,true);assert.equal(result.media_metadata.invoice_id,'real-invoice');assert.equal(result.media_metadata.status,'paid');assert.equal(result.media_metadata.issued_status,'pending');
});


test('human invoice questions appear for the issuer and resolve in the invoice tab',async()=>{
 const {db,tables}=fixture({role:'owner'});
 tables.accounting_conversations[1].last_discussion_at='2026-09-14T12:00:00Z';
 tables.social_conversation_participants.push({conversation_id:ids.agentInvoice,user_id:ids.user,context_entity_id:ids.page});
 const result=await getMessengerWorkspace(db,ids.user,{workspace:'club',clubId:ids.club,folder:'invoices'});
 assert.deepEqual(result.conversations.map(c=>c.id),[ids.invoice,ids.agentInvoice]);
 const resolved=await getMessengerWorkspace(db,ids.user,{workspace:'resolve',conversationId:ids.agentInvoice});
 assert.equal(resolved.folder,'invoices'); assert.equal(resolved.conversation.id,ids.agentInvoice);
});
test('an unanswered issuer thread cannot be reopened through a forged link',async()=>{
 const {db,tables}=fixture({role:'owner'});tables.social_conversation_participants.push({conversation_id:ids.agentInvoice,user_id:ids.user,context_entity_id:ids.page});
 await assert.rejects(getMessengerWorkspace(db,ids.user,{workspace:'resolve',conversationId:ids.agentInvoice}),e=>e.status===403);
});
test('direct message paging and search refuse a hidden payee thread before calling a message reader',async()=>{
 const {db,tables,calls}=fixture({role:'owner'});
 tables.social_conversation_participants.push({conversation_id:ids.agentInvoice,user_id:ids.user,context_entity_id:ids.page});
 await assert.rejects(readMessengerMessages(db,ids.user,{conversationId:ids.agentInvoice,limit:10}),e=>e.status===403);
 await assert.rejects(searchMessengerWorkspace(db,ids.user,{conversationId:ids.agentInvoice,query:'invoice'}),e=>e.status===403);
 assert.ok(!calls.some(c=>c.rpc==='fn_messenger_private_message_page'||c.rpc==='fn_messenger_private_search_messages'));
});
test('genuine issuer discussion can be paged but only through the private database contract',async()=>{
 const {db,tables,calls}=fixture({role:'owner'});
 tables.accounting_conversations[1].last_discussion_at='2026-09-14T12:00:00Z';
 tables.social_conversation_participants.push({conversation_id:ids.agentInvoice,user_id:ids.user,context_entity_id:ids.page});
 tables.messages=[{id:'question',message_type:'text',content:'Please explain the statement.'}];
 const result=await readMessengerMessages(db,ids.user,{conversationId:ids.agentInvoice,limit:10,before:'2026-09-14T12:00:00.123456Z'});
 assert.deepEqual(result,tables.messages);
 const read=calls.find(c=>c.rpc==='fn_messenger_private_message_page');
 assert.equal(read.p_user_id,ids.user);assert.equal(read.p_conversation_id,ids.agentInvoice);assert.equal(read.p_before,'2026-09-14T12:00:00.123456Z');
});
test('uninstalled private reader and revoked membership are unavailable, never legacy page fallbacks',async()=>{
 const absent=fixture({broken:'messages'});
 await assert.rejects(readMessengerMessages(absent.db,ids.user,{conversationId:ids.invoice,limit:10}),e=>e.status===503);
 assert.ok(!absent.calls.some(c=>c.rpc==='fn_messenger_message_page'));
 const removed=fixture({member:false});
 await assert.rejects(readMessengerMessages(removed.db,ids.user,{conversationId:ids.invoice,limit:10}),e=>e.status===403);
 assert.ok(!removed.calls.some(c=>c.rpc==='fn_messenger_private_message_page'));
});
function reportFixture(options={}) {
 const f=fixture({role:'owner',...options});f.tables.settlement_periods=[{id:'40000000-0000-4000-8000-000000000001',club_id:ids.club,union_id:ids.second,start_at:'2026-08-31T07:00:00Z',end_at:'2026-09-07T07:00:00Z'}];
 const p=f.tables.settlement_periods[0];
 f.tables.report={accounting_version:3,scope_kind:'union',scope_id:p.union_id,period_id:p.id,club_id:p.club_id,union_id:p.union_id,
  period_start:p.start_at,period_end:p.end_at,currency:'CHIPS',status:'needs_reconciliation',run_status:'blocked',rake_received:'100.29'};return f;
}
test('club manager receives one unresolved weekly preview without individual transfer IDs',async()=>{
 const {db}=reportFixture();const result=await getMessengerWorkspace(db,ids.user,{workspace:'club',clubId:ids.club,folder:'invoices'});
 assert.equal(result.weeklySummary.rake_received,'100.29');assert.equal(result.weeklySummary.source_ledger_ids,undefined);
});
test('ordinary players and social entry never receive club totals',async()=>{
 const {db,calls}=reportFixture({role:'player'});const player=await getMessengerWorkspace(db,ids.user,{workspace:'club',clubId:ids.club,folder:'invoices'});assert.equal(player.weeklySummary,null);assert.ok(!calls.includes('settlement_periods'));
 const owner=reportFixture();const social=await getMessengerWorkspace(owner.db,ids.user,{workspace:'social'});assert.equal(social.weeklySummary,null);assert.ok(!owner.calls.includes('settlement_periods'));
});
test('a failed or wrongly scoped summary does not display a false total',async()=>{
 const f=reportFixture({broken:'summary'});await assert.rejects(getMessengerWorkspace(f.db,ids.user,{workspace:'club',clubId:ids.club,folder:'invoices'}),e=>e.status===503);
 const g=reportFixture();g.tables.report.club_id=ids.second;await assert.rejects(getMessengerWorkspace(g.db,ids.user,{workspace:'club',clubId:ids.club,folder:'invoices'}),e=>e.status===503);
});
test('an already complete weekly statement does not duplicate the delivered invoice',async()=>{
 const {db,tables}=reportFixture();tables.report.status='complete';const r=await getMessengerWorkspace(db,ids.user,{workspace:'club',clubId:ids.club,folder:'invoices'});assert.equal(r.weeklySummary,null);
});
test('an unresolved standalone week uses its exact recorded club scope and preserves unknown amounts',async()=>{
 const {db,tables,calls}=reportFixture();tables.settlement_periods[0].union_id=null;
 Object.assign(tables.report,{union_id:null,scope_kind:'club',scope_id:ids.club,rake_received:'0.00',private_rake_banked:null,ready_to_issue:false});
 const r=await getMessengerWorkspace(db,ids.user,{workspace:'club',clubId:ids.club,folder:'invoices',userId:ids.other});
 assert.equal(r.weeklySummary.scope_kind,'club');assert.equal(r.weeklySummary.union_id,null);
 assert.equal(r.weeklySummary.status,'needs_reconciliation');assert.equal(r.weeklySummary.run_status,'blocked');
 assert.equal(r.weeklySummary.private_rake_banked,null);assert.equal(r.weeklySummary.ready_to_issue,false);
 assert.deepEqual(calls.find(c=>c.rpc==='fn_messenger_private_weekly_summary'),{rpc:'fn_messenger_private_weekly_summary',p_user_id:ids.user,p_club_id:ids.club,p_period_id:tables.report.period_id});
 assert.ok(!calls.some(c=>c.rpc==='fn_club_weekly_accounting_summary'||c.rpc==='fn_accounting_party_users'));
});
test('a former union club selects the newer standalone period instead of an older union or foreign club book',async()=>{
 const {db,tables,calls}=reportFixture();const prior=tables.settlement_periods[0];
 const latest={...prior,id:'40000000-0000-4000-8000-000000000002',union_id:null,start_at:prior.end_at,end_at:'2026-09-14T07:00:00Z'};
 tables.settlement_periods.push(latest,{...latest,id:'40000000-0000-4000-8000-000000000003',club_id:ids.second,end_at:'2026-09-14T08:00:00Z'});
 Object.assign(tables.report,{period_id:latest.id,union_id:null,scope_kind:'club',scope_id:ids.club,period_start:latest.start_at,period_end:latest.end_at});
 const r=await getMessengerWorkspace(db,ids.user,{workspace:'club',clubId:ids.club,folder:'invoices'});
 assert.equal(r.weeklySummary.period_id,latest.id);assert.equal(calls.find(c=>c.rpc==='fn_messenger_private_weekly_summary').p_period_id,latest.id);
});
test('a recorded union period stays a union book regardless of missing current-union metadata',async()=>{
 const {db,tables}=reportFixture();assert.equal(tables.clubs[0].union_id,undefined);
 const r=await getMessengerWorkspace(db,ids.user,{workspace:'club',clubId:ids.club,folder:'invoices'});
 assert.equal(r.weeklySummary.scope_kind,'union');assert.equal(r.weeklySummary.scope_id,ids.second);
});
test('two books ending together are unavailable instead of an arbitrary or locally added total',async()=>{
 const {db,tables,calls}=reportFixture();tables.settlement_periods.push({...tables.settlement_periods[0],id:'40000000-0000-4000-8000-000000000002',union_id:null});
 await assert.rejects(getMessengerWorkspace(db,ids.user,{workspace:'club',clubId:ids.club,folder:'invoices'}),e=>e.status===503);
 assert.ok(!calls.some(c=>c.rpc==='fn_messenger_private_weekly_summary'));
});
test('completed standalone summary does not duplicate the delivered weekly invoice',async()=>{
 const {db,tables}=reportFixture();tables.settlement_periods[0].union_id=null;
 Object.assign(tables.report,{union_id:null,scope_kind:'club',scope_id:ids.club,status:'complete',run_status:'complete',ready_to_issue:true});
 const r=await getMessengerWorkspace(db,ids.user,{workspace:'club',clubId:ids.club,folder:'invoices'});
 assert.equal(r.weeklySummary,null);assert.deepEqual(r.conversations.map(c=>c.id),[ids.invoice]);
});
test('wrong period, recorded scope, version or status cannot be presented as a weekly summary',async()=>{
 for(const patch of [{period_id:'different'},{union_id:null},{scope_kind:'club'},{scope_id:ids.club},{accounting_version:2},
  {period_start:'2026-08-30T07:00:00Z'},{period_end:'2026-09-08T07:00:00Z'},{currency:'USD'},{status:'paid'},{status:null}]) {
  const {db,tables}=reportFixture();Object.assign(tables.report,patch);
  await assert.rejects(getMessengerWorkspace(db,ids.user,{workspace:'club',clubId:ids.club,folder:'invoices'}),e=>e.status===503);
 }
});
test('missing, wrong-actor and stale-scope wrapper receipts are unavailable with no privileged fallback',async()=>{
 for(const patch of [null,{contract_version:0},{user_id:ids.other},{club_id:ids.second},{period_id:'other-period'}]) {
  const {db,tables,calls}=reportFixture();tables.weeklyReceipt=patch===null?null:{contract_version:1,user_id:ids.user,club_id:ids.club,period_id:tables.report.period_id,summary:tables.report,...patch};
  await assert.rejects(getMessengerWorkspace(db,ids.user,{workspace:'club',clubId:ids.club,folder:'invoices'}),e=>e.status===503);
  assert.ok(!calls.some(c=>c.rpc==='fn_club_weekly_accounting_summary'));
 }
});

test('archived club copies do not leave empty individual-payout threads in the invoice tab',async()=>{
 const {db,tables}=fixture({role:'owner'});tables.accounting_conversations[0].recipient_visible=false;
 const result=await getMessengerWorkspace(db,ids.user,{workspace:'club',clubId:ids.club,folder:'invoices'});assert.deepEqual(result.conversations,[]);
 await assert.rejects(getMessengerWorkspace(db,ids.user,{workspace:'resolve',conversationId:ids.invoice}),e=>e.status===403);
});
test('receipt visibility failure cannot restore archived invoice copies',async()=>{
 const {db}=fixture({role:'owner',broken:'visibility'});await assert.rejects(getMessengerWorkspace(db,ids.user,{workspace:'club',clubId:ids.club,folder:'invoices'}),e=>e.status===503);
});
test('accounting preview text comes from the latest visible message',async()=>{
 const {db,tables}=fixture();tables.social_conversations.find(c=>c.id===ids.invoice).last_message_preview='Archived Individual Payout';
 const r=await getMessengerWorkspace(db,ids.user,{workspace:'club',clubId:ids.club,folder:'invoices'});assert.equal(r.conversations[0].last_message_preview,'Visible Document');
});


test('legacy search without a workspace is restricted to social conversations',async()=>{
 const {db,calls,tables}=fixture({page:false});tables.searchResults=[{id:'result',conversation_id:ids.social,content:'Social Match'}];
 const result=await searchMessengerWorkspace(db,ids.user,{query:'Match',clubId:ids.club,folder:'invoices'},30);
 assert.deepEqual(result,tables.searchResults);assert.deepEqual(calls.find(call=>call.p_query).p_conversation_ids,[ids.social]);
});
test('invoice search resolves current membership and the exact visible invoice conversation',async()=>{
 const {db,calls}=fixture();await searchMessengerWorkspace(db,ids.user,{conversationId:ids.invoice,query:' 100%_ '});
 const search=calls.find(call=>call.p_query);assert.equal(search.p_user_id,ids.user);assert.deepEqual(search.p_conversation_ids,[ids.invoice]);assert.equal(search.p_query,'100%_');
 const removed=fixture({member:false});await assert.rejects(searchMessengerWorkspace(removed.db,ids.user,{conversationId:ids.invoice,query:'invoice'}),e=>e.status===403);assert.ok(!removed.calls.some(call=>call.p_query));
});
test('search does not reopen archived-only threads or treat unavailable search as empty',async()=>{
 const archived=fixture();archived.tables.accounting_conversations[0].recipient_visible=false;
 await assert.rejects(searchMessengerWorkspace(archived.db,ids.user,{conversationId:ids.invoice,query:'invoice'}),e=>e.status===403);
 const unavailable=fixture({broken:'search'});await assert.rejects(searchMessengerWorkspace(unavailable.db,ids.user,{query:'match'}),e=>e.status===503);
});
test('search validates query size and result limits before any database call',async()=>{
 const {db,calls}=fixture();for(const query of ['x',' '.repeat(3),'x'.repeat(501)])await assert.rejects(searchMessengerWorkspace(db,ids.user,{query}),e=>e.status===400);
 await assert.rejects(searchMessengerWorkspace(db,ids.user,{query:'valid'},101),e=>e.status===400);assert.equal(calls.length,0);
});


test('invoice deep links select only the requested joined club and supported folder',async()=>{
 const {resolveMessengerClubEntry}=await import('../src/lib/messengerClubEntry.mjs');
 const clubs=[{id:'club-a',pageId:'page-a'},{id:'club-b'}];
 assert.deepEqual(resolveMessengerClubEntry(clubs,{clubId:'club-b',folder:'invoices'}),{club:clubs[1],folder:'invoices'});
 assert.equal(resolveMessengerClubEntry(clubs,{clubId:'not-joined',folder:'invoices'}),null);
 assert.equal(resolveMessengerClubEntry([],{clubId:'club-b',folder:'invoices'}),null);
 assert.equal(resolveMessengerClubEntry(clubs,{clubId:['club-a'],folder:'invoices'}),null);
 assert.equal(resolveMessengerClubEntry(clubs,{clubId:'club-a',conversation:'explicit-thread'}),null);
 assert.equal(resolveMessengerClubEntry(clubs,{clubId:'club-a',c:'explicit-thread'}),null);
 assert.equal(resolveMessengerClubEntry(clubs,{forceIdentity:'page-a',folder:'unknown'}).folder,'messages');
});

function emptyThreadFixture({ context=null, request=false, sender=ids.user, existing=false, member=true }={}) {
 const setup=fixture({member});const emptyId='40000000-0000-4000-8000-000000000001';
 setup.tables.social_conversations.push({id:emptyId,group_name:'New Conversation',is_group:true,is_request:request,request_sender_id:sender});
 setup.tables.social_conversation_participants.push({conversation_id:emptyId,user_id:ids.user,context_entity_id:context},{conversation_id:emptyId,user_id:ids.other,context_entity_id:null});
 setup.tables.profiles=[{id:ids.other,username:'Other Player'}];
 setup.tables.social_messages=existing?[{id:'deleted-message',conversation_id:emptyId,is_deleted:true}]:[];
 return {...setup,emptyId};
}
test('a newly created empty authorized conversation resolves before its first message',async()=>{
 const {db,emptyId}=emptyThreadFixture();const result=await getMessengerWorkspace(db,ids.user,{workspace:'resolve',conversationId:emptyId});
 assert.equal(result.conversation.id,emptyId);assert.equal(result.conversation.title,'New Conversation');assert.equal(result.conversation.unreadCount,0);assert.equal(result.conversation.otherUser,null);assert.equal(result.conversation.isAccounting,false);
});
test('empty resolution never resurrects a thread that has message rows, including deleted rows',async()=>{
 const {db,emptyId}=emptyThreadFixture({existing:true});await assert.rejects(getMessengerWorkspace(db,ids.user,{workspace:'resolve',conversationId:emptyId}),error=>error.status===404);
});
test('an incoming unaccepted empty message request cannot open a popup',async()=>{
 const {db,emptyId}=emptyThreadFixture({request:true,sender:ids.other});await assert.rejects(getMessengerWorkspace(db,ids.user,{workspace:'resolve',conversationId:emptyId}),error=>error.status===404);
});
test('empty club conversations still require current membership and correct context',async()=>{
 const removed=emptyThreadFixture({context:ids.page,member:false});await assert.rejects(getMessengerWorkspace(removed.db,ids.user,{workspace:'resolve',conversationId:removed.emptyId}),error=>error.status===403);
 const active=emptyThreadFixture({context:ids.page});const result=await getMessengerWorkspace(active.db,ids.user,{workspace:'resolve',conversationId:active.emptyId});assert.equal(result.clubId,ids.club);
});
test('a failed empty-thread proof stays unavailable instead of granting first-send access',async()=>{
 const setup=emptyThreadFixture();const from=setup.db.from;setup.db.from=table=>{const query=from(table);if(table==='social_messages'){const select=query.select;query.select=columns=>columns==='id,sender_id,media_metadata'?{eq(){return this;},limit(){return Promise.resolve({data:null,error:{code:'57014'}});}}:select(columns);}return query;};
 await assert.rejects(getMessengerWorkspace(setup.db,ids.user,{workspace:'resolve',conversationId:setup.emptyId}),error=>error.status===503);
});


test('global dock reconnect includes authorized social, club and private invoice discussions',async()=>{
 const {db}=fixture();const result=await getMessengerWorkspace(db,ids.user,{workspace:'dock'});
 assert.deepEqual(new Set(result.conversations.map(c=>c.id)),new Set([ids.social,ids.chat,ids.invoice]));
 assert.deepEqual(result.conversations.find(c=>c.id===ids.chat).dockWorkspace,{workspace:'club',clubId:ids.club,folder:'messages'});
 assert.equal(result.conversations.find(c=>c.id===ids.invoice).dockWorkspace.folder,'invoices');
});
test('global dock never includes revoked club or hidden private documents',async()=>{
 const revoked=fixture({member:false});assert.deepEqual((await getMessengerWorkspace(revoked.db,ids.user,{workspace:'dock'})).conversations.map(c=>c.id),[ids.social]);
 const hidden=fixture();hidden.tables.accounting_conversations[0].recipient_visible=false;
 assert.deepEqual(new Set((await getMessengerWorkspace(hidden.db,ids.user,{workspace:'dock'})).conversations.map(c=>c.id)),new Set([ids.social,ids.chat]));
});
test('global dock authority failure never returns a partial inbox or fabricated zero',async()=>{
 await assert.rejects(getMessengerWorkspace(fixture({broken:'visibility'}).db,ids.user,{workspace:'dock'}),e=>e.status===503);
});

test('dock inbox refresh retains authoritative relationship labels without changing header count reads',async()=>{
 const {db}=fixture(); const baseRpc=db.rpc.bind(db);let labels=0;
 db.rpc=async(name,args)=>{
  if(name==='fn_messenger_club_relationships'){labels++;return{data:[{peer_user_id:ids.other,club_id:ids.club,club_name:'First Club',role:'agent',is_upline:true,label:'Your Agent In First Club'}]};}
  const result=await baseRpc(name,args);
  if(name==='fn_get_user_conversations')result.data=result.data.map(row=>row.conversation_id===ids.social?{...row,is_group:false,other_user_id:ids.other}:row);
  return result;
 };
 const {getMessengerUnreadSummary}=await import('../src/lib/messengerWorkspace.mjs');
 await getMessengerUnreadSummary(db,ids.user);assert.equal(labels,0);
 const result=await getMessengerWorkspace(db,ids.user,{workspace:'dock'});
 assert.equal(result.conversations.find(row=>row.id===ids.social).relationshipTags[0].label,'Your Agent In First Club');assert.equal(labels,1);
});
test('a promoted staff member sees their empty native Notice Board group without a synthetic post',async()=>{
 const {db,tables}=fixture();
 const group='00000000-0000-4000-8000-000000000990';
 tables.club_messenger_staff_notice_groups=[{club_id:ids.club,conversation_id:group}];
 tables.social_conversations.push({id:group,is_request:false,group_name:'First Club - Notice Board'});
 tables.social_conversation_participants.push({conversation_id:group,user_id:ids.user,context_entity_id:null});
 const result=await getMessengerWorkspace(db,ids.user,{workspace:'social'});
 assert.equal(result.conversations.find(c=>c.id===group)?.title,'First Club - Notice Board');
 tables.social_conversation_participants=tables.social_conversation_participants.filter(p=>p.conversation_id!==group);
 const revoked=await getMessengerWorkspace(db,ids.user,{workspace:'social'});
 assert.ok(!revoked.conversations.some(c=>c.id===group));
});

// Owner rule 2026-10-24: no "Unknown" threads, unread always on top.
function withInbox(rows) {
    const made = fixture();
    const original = made.db.rpc.bind(made.db);
    made.db.rpc = async (name, args) => {
        if (name === 'fn_messenger_club_relationships') return { data: [], error: null };
        return name === 'fn_get_user_conversations' && !args.p_context_entity_id
            ? { data: rows, error: null } : original(name, args);
    };
    made.tables.social_conversations.push(...rows.filter(r => !made.tables.social_conversations.some(c => c.id === r.conversation_id))
        .map(r => ({ id: r.conversation_id, group_name: null, is_request: false })));
    return made;
}
const orphanId = '30000000-0000-4000-8000-000000000009';
const namedId = '30000000-0000-4000-8000-000000000008';
const unreadId = '30000000-0000-4000-8000-000000000007';
test('club and union groups show their own identities beside a direct chat with the same sender', async () => {
    const participant = { other_user_id: ids.other, other_user_username: 'KingFish', other_user_avatar: '/kingfish.png' };
    const { db } = withInbox([
        { ...participant, conversation_id: namedId, is_group: true, title: 'KINGS CLUB Accounting', unread_count: 6 },
        { ...participant, conversation_id: unreadId, is_group: true, title: 'Midway Union Accounting', unread_count: 4 },
        { ...participant, conversation_id: orphanId, is_group: false, unread_count: 2 },
    ]);
    const result = await getMessengerWorkspace(db, ids.user, { workspace: 'feed' });
    for (const [id, name, count] of [[namedId, 'KINGS CLUB Accounting', 6], [unreadId, 'Midway Union Accounting', 4]]) {
        const group = result.conversations.find(row => row.id === id);
        assert.equal(group.title, name);
        assert.equal(group.otherUser, null);
        assert.equal(group.unreadCount, count);
    }
    const chat = result.conversations.find(row => row.id === orphanId);
    assert.equal(chat.otherUser.display_name, 'KingFish');
    assert.equal(chat.unreadCount, 2);
});
test('a one-to-one thread whose other account was deleted is neither listed nor counted', async () => {
    const { db } = withInbox([
        { conversation_id: orphanId, is_group: false, unread_count: 2, last_message_at: '2026-10-24T19:30:00Z', other_user_id: null, other_user_username: null },
        { conversation_id: namedId, is_group: false, unread_count: 0, last_message_at: '2026-10-20T00:00:00Z', other_user_id: ids.other, other_user_username: 'Player #1250' },
    ]);
    const r = await getMessengerWorkspace(db, ids.user, { workspace: 'social' });
    assert.deepEqual(r.conversations.map(c => c.id), [namedId]);
    assert.equal(r.unreadCounts.messages, 0);
});
test('the global dock lists unread threads first, then by recency', async () => {
    const { db } = withInbox([
        { conversation_id: namedId, is_group: false, unread_count: 0, last_message_at: '2026-10-24T00:00:00Z', other_user_id: ids.other, other_user_username: 'Newest Read' },
        { conversation_id: unreadId, is_group: false, unread_count: 1, last_message_at: '2026-10-01T00:00:00Z', other_user_id: ids.other, other_user_username: 'Older Unread' },
    ]);
    const r = await getMessengerWorkspace(db, ids.user, { workspace: 'dock' });
    assert.equal(r.conversations[0].id, unreadId);
});


test('main feed keeps read accounting documents alongside social history', async () => {
    const { db, tables } = fixture();
    tables.unread_counts = { [ids.social]: 0, [ids.chat]: 2, [ids.invoice]: 1 };
    const result = await getMessengerWorkspace(db, ids.user, { workspace: 'feed' });
    assert.deepEqual(result.conversations.map(c => c.id), [ids.chat, ids.invoice, ids.social]);
    assert.equal(result.conversations[0].unreadCount, 2);
    assert.equal(result.conversations[0].dockWorkspace.clubId, ids.club);
    tables.unread_counts[ids.chat] = 0;
    tables.unread_counts[ids.invoice] = 0;
    tables.accounting_conversations[0].requires_action = false;
    for (let reopen = 0; reopen < 2; reopen++) {
        const refreshed = await getMessengerWorkspace(db, ids.user, { workspace: 'feed' });
        assert.deepEqual(new Set(refreshed.conversations.map(c => c.id)), new Set([ids.social, ids.invoice]));
        const document = refreshed.conversations.find(c => c.id === ids.invoice);
        assert.equal(document.unreadCount, 0);
        assert.equal(document.requiresAction, false);
        assert.equal(document.dockWorkspace.folder, 'invoices');
        assert.equal(document.dockWorkspace.clubId, ids.club);
    }
    const reopened = await getMessengerWorkspace(db, ids.user, { workspace: 'resolve', conversationId: ids.invoice });
    assert.equal(reopened.conversation.id, ids.invoice);
});

test('main feed respects revoked memberships and hidden private invoices', async () => {
    const revoked = fixture({ member: false });
    assert.deepEqual((await getMessengerWorkspace(revoked.db, ids.user, { workspace: 'feed' })).conversations.map(c => c.id), [ids.social]);
    const hidden = fixture();
    hidden.tables.accounting_conversations[0].recipient_visible = false;
    assert.deepEqual(new Set((await getMessengerWorkspace(hidden.db, ids.user, { workspace: 'feed' })).conversations.map(c => c.id)), new Set([ids.social, ids.chat]));
    await assert.rejects(getMessengerWorkspace(fixture({ broken: 'visibility' }).db, ids.user, { workspace: 'feed' }), e => e.status === 503);
});

// 2026-11-06: read receipts, sends, history and per-thread search authorize ONE
// conversation without loading the whole inbox. That fast path must reach the
// same decision as the full resolve in every scenario this file pins.
async function outcome(run){try{const r=await run();return {id:r.conversation?.id,clubId:r.clubId,folder:r.folder};}catch(e){return {status:e.status};}}
test('authorize-only resolve reaches the same decision as the full inbox resolve in every scenario',async()=>{
 const scenarios=[
  ['social chat',()=>fixture(),ids.social],
  ['own invoice',()=>fixture(),ids.invoice],
  ['no participation',()=>fixture(),ids.agentInvoice],
  ['revoked membership',()=>fixture({member:false}),ids.invoice],
  ['hidden payee copy',()=>{const s=fixture({role:'owner'});s.tables.accounting_conversations[0].recipient_visible=false;return s;},ids.invoice],
  ['issuer discussion',()=>{const s=fixture({role:'owner'});s.tables.accounting_conversations[1].last_discussion_at='2026-09-14T12:00:00Z';s.tables.social_conversation_participants.push({conversation_id:ids.agentInvoice,user_id:ids.user,context_entity_id:ids.page});return s;},ids.agentInvoice],
  ['unanswered issuer thread',()=>{const s=fixture({role:'owner'});s.tables.social_conversation_participants.push({conversation_id:ids.agentInvoice,user_id:ids.user,context_entity_id:ids.page});return s;},ids.agentInvoice],
  ['page-less club invoice',()=>fixture({page:false}),ids.invoice],
  ['empty new thread',()=>emptyThreadFixture(),'40000000-0000-4000-8000-000000000001'],
  ['empty thread with deleted rows',()=>emptyThreadFixture({existing:true}),'40000000-0000-4000-8000-000000000001'],
  ['incoming empty request',()=>emptyThreadFixture({request:true,sender:ids.other}),'40000000-0000-4000-8000-000000000001'],
  ['empty club thread, removed member',()=>emptyThreadFixture({context:ids.page,member:false}),'40000000-0000-4000-8000-000000000001'],
  ['empty club thread, member',()=>emptyThreadFixture({context:ids.page}),'40000000-0000-4000-8000-000000000001'],
  ['broken accounting reader',()=>fixture({broken:'visibility'}),ids.invoice],
  ['broken inbox rpc',()=>fixture({broken:'rpc'}),ids.social],
 ];
 for(const [name,make,conversationId] of scenarios){
  const full=await outcome(()=>getMessengerWorkspace(make().db,ids.user,{workspace:'resolve',conversationId}));
  const fast=await outcome(()=>getMessengerWorkspace(make().db,ids.user,{workspace:'resolve',conversationId},{authorizeOnly:true}));
  assert.deepEqual(fast,full,name);
 }
});

test('read financial history remains private and manual conversation deletion stays respected', async () => {
    const { db, tables } = fixture();
    tables.unread_counts = { [ids.invoice]: 0, [ids.chat]: 0 };
    const originalRpc = db.rpc.bind(db);
    db.rpc = async (name, args) => {
        const result = await originalRpc(name, args);
        if (name === 'fn_get_user_conversations') {
            result.data = result.data.filter(row => row.conversation_id !== ids.invoice ||
                tables.social_conversation_participants.some(participant =>
                    participant.conversation_id === ids.invoice && participant.user_id === args.p_user_id));
        }
        return result;
    };
    const before = await getMessengerWorkspace(db, ids.user, { workspace: 'feed' });
    assert.ok(before.conversations.some(row => row.id === ids.invoice));
    assert.ok(!before.conversations.some(row => row.id === ids.agentInvoice));
    // The explicit delete-conversation operation removes only this participation.
    tables.social_conversation_participants = [];
    const after = await getMessengerWorkspace(db, ids.user, { workspace: 'feed' });
    assert.ok(!after.conversations.some(row => row.id === ids.invoice));
    await assert.rejects(getMessengerWorkspace(db, ids.user,
        { workspace: 'resolve', conversationId: ids.invoice }), error => error.status === 403);
});

test('Statements workspace retains club authorization without duplicating invoice conversations or counts', async () => {
 const {db}=fixture();
 const result=await getMessengerWorkspace(db,ids.user,{workspace:'club',clubId:ids.club,folder:'statements'});
 assert.equal(result.folder,'statements');assert.equal(result.clubId,ids.club);assert.deepEqual(result.conversations,[]);
 assert.deepEqual(result.unreadCounts,{messages:1,invoices:1});assert.equal(result.weeklySummary,null);
 await assert.rejects(getMessengerWorkspace(fixture({member:false}).db,ids.user,{workspace:'club',clubId:ids.club,folder:'statements'}),e=>e.status===403);
});

// An earlier inbox reader omitted outgoing-only welcomes. Keep deep links available
// while a deployment still uses that reader.
const welcomeThread='30000000-0000-4000-8000-000000000009';
function welcomeFixture(messages,{profile=true}={}){
    const made=fixture();
    made.tables.social_conversations.push({id:welcomeThread,is_group:false,group_name:null,is_request:false});
    made.tables.social_conversation_participants.push({conversation_id:welcomeThread,user_id:ids.user,context_entity_id:null},{conversation_id:welcomeThread,user_id:ids.other,context_entity_id:null});
    made.tables.profiles=profile?[{id:ids.other,username:'Welcomed Member',display_name:'Welcomed Member',avatar_url:null}]:[];
    made.tables.social_messages=messages.map((message,index)=>({id:`m${index}`,conversation_id:welcomeThread,...message}));
    const rpc=made.db.rpc; made.db.rpc=(name,args)=>name==='fn_messenger_club_relationships'?Promise.resolve({data:[],error:null}):rpc(name,args);
    return made;
}
const ownWelcome={sender_id:ids.user,media_metadata:{club_welcome:true,welcome_kind:'downline'}};
test('a first unanswered welcome returned by the personal inbox appears in the main feed', async () => {
    const { db, tables } = welcomeFixture([ownWelcome]);
    const originalRpc = db.rpc.bind(db);
    const sentAt = '2026-12-03T19:10:00.000Z';
    tables.social_conversations.find(row => row.id === welcomeThread).last_message_preview = 'Your agent introduction';
    db.rpc = async (name, args) => {
        const result = await originalRpc(name, args);
        if (name === 'fn_get_user_conversations' && args.p_context_entity_id === null) {
            result.data.push({ conversation_id: welcomeThread, other_user_id: ids.other, other_user_username: 'Welcomed Member',
                is_group: false, unread_count: 0, last_message_at: sentAt });
        }
        return result;
    };
    const feed = await getMessengerWorkspace(db, ids.user, { workspace: 'feed' });
    const thread = feed.conversations.find(row => row.id === welcomeThread);
    assert.equal(thread?.otherUser?.id, ids.other);
    assert.equal(thread.unreadCount, 0);
    assert.equal(thread.last_message_at, sentAt);
    assert.equal(thread.last_message_preview, 'Your agent introduction');
});
test('a thread holding only the sender\'s own club welcomes still opens for the sender',async()=>{
    const {db}=welcomeFixture([ownWelcome,{...ownWelcome,media_metadata:{club_welcome:true,welcome_kind:'club_owner'}}]);
    const listed=await getMessengerWorkspace(db,ids.user,{workspace:'social'});
    assert.equal(listed.conversations.some(c=>c.id===welcomeThread),false);
    for (const internal of [{},{authorizeOnly:true},{countsOnly:true,authorizeOnly:true}]) {
        const resolved=await getMessengerWorkspace(db,ids.user,{workspace:'resolve',conversationId:welcomeThread},internal);
        assert.equal(resolved.conversation.id,welcomeThread);
        assert.equal(resolved.conversation.otherUser.id,ids.other);
        assert.equal(resolved.folder,'messages');
    }
});
test('a thread the inbox omits for any other reason is not reopened by the welcome proof',async()=>{
    const unavailable=e=>e.status===404;
    for (const messages of [
        [ownWelcome,{sender_id:ids.other,media_metadata:null}],
        [ownWelcome,{sender_id:ids.user,media_metadata:null}],
        [{sender_id:ids.user,media_metadata:{club_welcome:false}}],
        [{sender_id:ids.other,media_metadata:{club_welcome:true}}],
        [{sender_id:ids.user,media_metadata:{club_welcome:'true'}}],
    ]) {
        const {db,tables}=welcomeFixture(messages);
        if (!messages.length) tables.messenger_conversation_state=[{conversation_id:welcomeThread,user_id:ids.user,draft_text:'unsent'}];
        await assert.rejects(getMessengerWorkspace(db,ids.user,{workspace:'resolve',conversationId:welcomeThread},{authorizeOnly:true}),unavailable);
    }
    const nameless=welcomeFixture([ownWelcome],{profile:false});
    await assert.rejects(getMessengerWorkspace(nameless.db,ids.user,{workspace:'resolve',conversationId:welcomeThread},{authorizeOnly:true}),unavailable);
    const unbounded=welcomeFixture(Array.from({length:200},()=>ownWelcome));
    await assert.rejects(getMessengerWorkspace(unbounded.db,ids.user,{workspace:'resolve',conversationId:welcomeThread},{authorizeOnly:true}),unavailable);
});
test('a stranger cannot use the welcome proof: participation is still required',async()=>{
    const {db,tables}=welcomeFixture([ownWelcome]);
    tables.social_conversation_participants=tables.social_conversation_participants.filter(p=>!(p.conversation_id===welcomeThread&&p.user_id===ids.user));
    await assert.rejects(getMessengerWorkspace(db,ids.user,{workspace:'resolve',conversationId:welcomeThread},{authorizeOnly:true}),e=>e.status===403);
});

test('a message-less conversation with a saved draft appears in its matching workspace only, never resurrecting non-empty or wrong-context threads',async()=>{
    const draftThread='30000000-0000-4000-8000-000000000099';
    const hiddenWithMsgs='30000000-0000-4000-8000-000000000098';
    const {db,tables}=welcomeFixture([]);
    tables.social_conversations.push(
        {id:draftThread,is_group:false,group_name:null,is_request:false},
        {id:hiddenWithMsgs,is_group:false,group_name:null,is_request:false}
    );
    tables.social_conversation_participants.push(
        {conversation_id:draftThread,user_id:ids.user,context_entity_id:null},
        {conversation_id:draftThread,user_id:ids.other,context_entity_id:null},
        {conversation_id:hiddenWithMsgs,user_id:ids.user,context_entity_id:null},
        {conversation_id:hiddenWithMsgs,user_id:ids.other,context_entity_id:null}
    );
    tables.social_messages.push({id:'m-hidden',conversation_id:hiddenWithMsgs,sender_id:ids.other,content:'deleted thread'});
    tables.messenger_conversation_state=[
        {user_id:ids.user,conversation_id:draftThread,draft_text:'See you at the 2/5 table',updated_at:'2026-11-25T20:00:00Z'},
        {user_id:ids.user,conversation_id:hiddenWithMsgs,draft_text:'Must not resurrect',updated_at:'2026-11-25T20:01:00Z'},
    ];
    const social=await getMessengerWorkspace(db,ids.user,{workspace:'social'});
    const found=social.conversations.find(c=>c.id===draftThread);
    assert.ok(found,'message-less social draft thread should appear');
    assert.equal(found.draftPreview,'See you at the 2/5 table');
    assert.equal(found.otherUser.id,ids.other);
    assert.equal(social.conversations.some(c=>c.id===hiddenWithMsgs),false,'thread with messages must not be resurrected by draft');
    const club=await getMessengerWorkspace(db,ids.user,{workspace:'club',clubId:ids.club});
    assert.equal(club.conversations.some(c=>c.id===draftThread),false,'personal draft must never leak into a club inbox');
    // Deep-linking or reloading directly onto a message-less draft thread must resolve cleanly.
    const resolved=await getMessengerWorkspace(db,ids.user,{workspace:'resolve',conversationId:draftThread});
    assert.equal(resolved.conversation?.id,draftThread,'resolving a message-less draft thread should succeed');
    assert.equal(resolved.conversation?.draftPreview,'See you at the 2/5 table');
    assert.ok(resolved.conversations.some(c=>c.id===draftThread),'resolved draft thread must appear in returned conversation list');
});

test('invoice questions reuse visible original deliveries and keep withheld documents and unopened issuer threads private', async () => {
    const { db, tables } = fixture();
    const invoiceId = '55555555-0000-4000-8000-000000000001';
    const messageId = '66666666-0000-4000-8000-000000000001';
    const original = db.rpc.bind(db);
    db.rpc = async (name, args) => {
        if (name !== 'fn_messenger_invoice_payment_status') return original(name, args);
        assert.deepEqual(args, { p_user: ids.user, p_invoice: invoiceId });
        return { data: { success: true, payable: true, invoice: { id: invoiceId, number: 'MIDWAY-55',
            period_start: '2026-11-23T08:00:00Z', period_end: '2026-11-30T08:00:00Z' } } };
    };
    tables.accounting_invoice_deliveries = [{ invoice_id: invoiceId, recipient_id: ids.user, message_id: messageId }];
    tables.social_messages = [{ id: messageId, conversation_id: ids.invoice, media_metadata: { invoice_id: invoiceId } }];
    tables.messenger_hidden_messages = [];
    const request = { workspace: 'invoice-question', invoiceId };
    const result = await getMessengerWorkspace(db, ids.user, request);
    assert.equal(result.conversation.id, ids.invoice);
    assert.equal(result.question.messageId, messageId);
    assert.match(result.question.text, /MIDWAY-55.*Mon Nov 23 To Sun Nov 29, 2026/);
    await assert.rejects(getMessengerWorkspace(db, ids.user, { ...request, conversationId: ids.chat }), e => e.status === 404);
    tables.messenger_hidden_messages.push({ user_id: ids.user, message_id: messageId });
    await assert.rejects(getMessengerWorkspace(db, ids.user, request), e => e.status === 404);
    tables.messenger_hidden_messages = [];
    tables.social_messages[0].is_deleted = true;
    await assert.rejects(getMessengerWorkspace(db, ids.user, request), e => e.status === 404);
    tables.social_messages[0].is_deleted = false;
    tables.accounting_conversations[0].recipient_visible = false;
    await assert.rejects(getMessengerWorkspace(db, ids.user, request), e => e.status === 404);
});

test('empty and welcome-only fallback cannot revive a retired DM after it disappears from the inbox',async()=>{
    for (const messages of [[],[ownWelcome]]) {
        const {db,tables}=welcomeFixture(messages);
        if (!messages.length) tables.messenger_conversation_state=[{conversation_id:welcomeThread,user_id:ids.user,draft_text:'unsent'}];
        const rpc=db.rpc;
        db.rpc=(name,args)=>name==='fn_ca_is_cert_account'?{data:args.p_user_id===ids.other}:rpc(name,args);
        await assert.rejects(getMessengerWorkspace(db,ids.user,{workspace:'resolve',conversationId:welcomeThread}),e=>e.status===404);
    }
});

test('a send to an older thread filters the private inbox before the gateway row limit',async()=>{
    const {db,tables}=fixture();
    const rpc=db.rpc;
    const filters=[];
    db.rpc=(name,args)=>name!=='fn_get_user_conversations'?rpc(name,args):{
        then(resolve){resolve({data:[]});},
        eq(column,id){filters.push([column,id]);return {data:[{conversation_id:ids.social,is_group:true}]};}
    };
    tables.social_conversation_participants.push({conversation_id:ids.social,user_id:ids.user,context_entity_id:null});
    tables.social_messages=[{id:'prior',conversation_id:ids.social,sender_id:ids.other}];
    const {authorizeMessengerConversation}=await import('../src/lib/messengerWorkspace.mjs');
    const result=await authorizeMessengerConversation(db,ids.user,ids.social);
    assert.equal(result.conversation.id,ids.social);
    assert.deepEqual(filters,[['conversation_id',ids.social]]);
});
