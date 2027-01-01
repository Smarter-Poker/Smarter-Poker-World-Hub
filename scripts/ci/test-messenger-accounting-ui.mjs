import assert from 'node:assert/strict';
import { build } from 'esbuild';
import puppeteer from 'puppeteer';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'../..');
const parent=process.env.MESSENGER_UI_ROOT||process.env.RUNNER_TEMP;
assert(parent,'Task-owned external or hosted runner scratch required');
if(process.platform==='darwin') assert.notEqual(statSync(parent).dev,statSync('/').dev,'External disk required');
const scratch=mkdtempSync(path.join(parent,'messenger-ui-'));let browser,server;
try {
 await build({entryPoints:[path.join(root,'__tests__/fixtures/messenger-accounting-ui.jsx')],outfile:path.join(scratch,'fixture.js'),bundle:true,format:'iife',loader:{'.js':'jsx'},plugins:[{name:'isolated-transport',setup(b){
  b.onResolve({filter:/lib\/authUtils$/},()=>({path:'auth-fixture',namespace:'fixture'}));b.onResolve({filter:/^next\/head$/},()=>({path:'head-fixture',namespace:'fixture'}));
  b.onLoad({filter:/.*/,namespace:'fixture'},args=>({contents:args.path==='head-fixture'?'export default function Head(){return null;}':"export const getAccessToken=()=> 'synthetic-local-fixture'; export async function authedFetch(url,options){const response=await window.testRequest(url,JSON.parse(options.body));return {ok:response.status<400,status:response.status,json:async()=>response.body};}"}));
 }}]});
 server=createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/fixture.js'?'text/javascript':'text/html');res.end(req.url==='/fixture.js'?readFileSync(path.join(scratch,'fixture.js')):'<!doctype html><html><meta name="viewport" content="width=device-width, initial-scale=1"><body style="margin:0;background:#18191b;color:white;font-family:system-ui"><div id="root"></div><script src="/fixture.js"></script></body></html>');});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const executablePath=process.env.CHROME_BIN||['/usr/bin/google-chrome','/usr/bin/chromium'].find(existsSync)||puppeteer.executablePath();
 browser=await puppeteer.launch({executablePath,headless:true,userDataDir:path.join(scratch,'profile'),args:process.platform==='linux'?['--no-sandbox']:[]});
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const week='2026-11-16T08:00:00Z';let records=[],failOnce=false,deleted=false,bulk=false,statusVariant='disputed',cardPaid=false;
 const receiptId='66666666-6666-4666-8666-666666666666';
 const attempts=[];const reports=[];const branches=[];let correction=null,viewerSide='payee';
 const doc={scope:'agent',club_name:'Fixture Club',message_id:'statement-1',conversation_id:'conversation-1',period_end:week,payload:{period_start:'2026-11-09T08:00:00Z',period_end:week,agent_user_id:'fixture',totals:{poker_net:10,fees:100,player_rakeback:5,agent_net:45},people:[]}};
 const ids=['22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333'];
 const row=(id,n,extra={})=>({id,number:'TEST-'+n,kind:'credit',title:'Agent Wallet Top-Up',payer_name:'Downline Agent '+n,payee_name:'Fixture Club',purpose:'Chips Added To The Agent Wallet.',details:[{label:'Chips Added',amount:100}],
  period_start:'2026-11-09T08:00:00Z',period_end:week,due_at:'2026-11-18T08:00:00Z',owed:100,paid:0,remaining:100,status:'overdue',nothing_owed:false,can_mark_paid:true,receipts:[],club_id:'11111111-1111-4111-8111-111111111111',club_name:'Fixture Club',...extra});
 const paidIds=()=>new Set(records.map(r=>r.invoice_id));
 const weekly=[];let folderUnion=false;let remindersOn=true;
 await page.exposeFunction('testRequest',async(url,body)=>{
  if(url.endsWith('/agent-statement')){
   branches.push(body.membersOf||null);
   if(body.membersOf)return {status:200,body:{success:true,members_of:body.membersOf,members:Array.from({length:300},(_,n)=>({user_id:'person'+n,name:'Downline Player '+n,role:'player',level:3,rake:n,rakeback:1,win_loss:-n,hands:5,tournaments:0}))}};
   return {status:200,body:{success:true,available:true,agent:{name:'Big Agent'},club:{id:'11111111-1111-4111-8111-111111111111',name:'Fixture Club'},week:{period_start:'2026-12-21T08:00:00Z',period_end:'2026-12-28T08:00:00Z'},
    lines:[{user_id:'99999999-9999-4999-8999-999999999999',name:'Big Agent',kind:'self',people:1,rake:10,rakeback:0,member_count:0,members:[]},{user_id:'88888888-8888-4888-8888-888888888888',name:'Sub Agent One',kind:'sub_agent',role:'agent',people:300,rake:44850,rakeback:300,member_count:300,members:[]}],
    totals:{win_loss:-44850,total_rake:44860,rakeback_earned:900,net_kept:600},previous:{win_loss:1200,total_rake:39000,rakeback_earned:800,net_kept:500},bottom_line:{direction:'none',amount:0}}};
  }
  if(['week_book','running_week','history','resend','set_reminders'].includes(body.action)){weekly.push(body);
   if(body.action==='resend')return weekly.filter(b=>b.action==='resend').length===1?{status:200,body:{success:true,outcome:'delivered',people:1}}:{status:409,body:{success:false}};
   if(body.action==='set_reminders'){remindersOn=body.on;return {status:200,body:{success:true}};}
   const C1='11111111-1111-4111-8111-111111111111';
   if(body.action==='history')return {status:200,body:{success:true,kind:'union',weeks:Array.from({length:12},(_,n)=>({period_end:new Date(Date.parse('2026-10-12T08:00:00Z')+n*6048e5).toISOString(),rake:9000+n*n*310,win_loss:n%3?-4200-n*100:1800,rakeback:5100+n*90,net:n%4?1400+n*30:-900}))}};
   if(body.action==='running_week')return {status:200,body:{success:true,final:false,as_of:'2026-12-31T20:00:00Z',is_union:true,flags_ready:true,clubs:[{club_id:C1,club_name:'Fixture Club',people:214,rake:10412.55,win_loss:-20810.4,estimate:3127.18,direction:'owes_union'},{club_id:C1+'x',club_name:'Quiet Club',people:58,rake:2205.1,win_loss:3120,estimate:-880.25,direction:'union_owes'}],
    flags:[{kind:'club_low',club_name:'Quiet Club',rake:2205.1,usual:6900},{kind:'agent_high',club_name:'Fixture Club',name:'Agent Three',rake:4100,usual:1250}],agents:{count:0,list:[]}}};
   const st=(n,x)=>({kind:'statement',club_id:C1,club_name:'Fixture Club',agent_user_id:'agent-'+n,name:'Downline Agent '+n,role:'agent',people:5+n,rake:320.5*n+90,win_loss:-210*n,rakeback_earned:100,paid_to_players:20,passed_to_agents:5,net_kept:75.25+n*10,sent_at:'2026-12-28T16:02:00Z',can_resend:true,...x});
   return {status:200,body:{success:true,is_union:true,scope_name:'Fixture Union',week:{period_start:'2026-12-21T08:00:00Z',period_end:'2026-12-28T08:00:00Z'},
    invoices:[{kind:'invoice',invoice_id:'44444444-4444-4444-8444-444444444444',number:'FIX-2',name:'Fixture Club',club_name:'Fixture Club',direction:'club owes union',owed:4231.18,paid:0,remaining:4231.18,status:'unpaid',rake:12000,win_loss:-18000,rakeback:6500,can_resend:true,recipients:[{name:'Boss',sent_at:'2026-12-28T16:01:00Z',opened_at:'2026-12-28T19:20:00Z'}]}],
    statements:[st(1,{sent_at:null}),st(2),st(3,{opened_at:'2026-12-29T02:10:00Z'}),st(4,{quiet:true,rake:0,win_loss:0}),...Array.from({length:14},(_,n)=>st(n+5,{}))],reminders:[{club_id:C1,club_name:'Fixture Club',kind:'union',on:remindersOn}]}};
  }
  if(body.action==='paid_history')return {status:200,body:{success:true,rows:[],total_count:0,next_cursor:null}};
  if(body.action==='balance_board')return {status:200,body:{success:true,as_of:'2026-12-31T20:00:00Z',union:{name:'Fixture Union'},week:{period_start:'2026-12-21T08:00:00Z',period_end:'2026-12-28T08:00:00Z'},totals:{owed_to_union:20,union_owes:0,net:20,open_count:1,overdue_count:0},
   clubs:[{club_id:'11111111-1111-4111-8111-111111111111',club_name:'Fixture Club',owes_union:20,union_owes:0,net:20,direction:'owes_union',open_count:1,week_invoice:{number:'FIX-2',owed:20,status:'unpaid',delivered:true,reported:{amount:20,by_name:'Club Boss',reported_at:'2026-12-31T18:00:00Z'}},agent_bills:{open_count:3,open_amount:1234.5,overdue_count:1},statements_sent:24},
    {club_id:'22222222-2222-4222-8222-222222222222',club_name:'Quiet Club',owes_union:0,union_owes:0,net:0,direction:'settled',open_count:0,week_invoice:null,agent_bills:{open_count:0},statements_sent:0}]}};
  if(body.action==='report_payment'){reports.push(body);return reports.length===1?{status:503,body:{success:false}}:{status:200,body:{success:true,operation_id:body.operationId}};}
  if(url.endsWith('/statements'))return {status:200,body:{success:true,documents:deleted?[]:[doc]}};
  if(url.endsWith('/delete-message')){assert.equal(body.deleteType,'for_me');deleted=true;return {status:200,body:{success:true}};}
  if(body.action==='status'){
   if(body.invoiceId!=='44444444-4444-4444-8444-444444444444')return {status:200,body:{success:true,payable:true,paid:100,remaining:0,status:statusVariant}};
   const received=cardPaid?(correction?.correctedAmount ?? 250):0;
   const invoice={...row('44444444-4444-4444-8444-444444444444',9,{kind:'credit',title:'Agent Wallet Top-Up',payer_name:'Fixture Club',payee_name:'Fixture Union',viewer_side:viewerSide,can_mark_paid:viewerSide==='payee'&&received<250,owed:250,remaining:250-received,paid:received,status:received===250?'paid':received>0?'partial':'unpaid'}),receipts:cardPaid?[{receipt_id:receiptId,original_amount:250,amount:received,can_correct:viewerSide==='payee',corrections:correction?[{previous_amount:250,corrected_amount:received,reason:correction.reason,by_name:'kingfish',corrected_at:'2026-11-19T23:31:00Z'}]:[],reference:'A-72',received_at:'2026-11-18T23:31:00Z',by_name:'kingfish'}]:[]};
   return {status:200,body:{success:true,payable:true,owed:250,paid:invoice.paid,remaining:invoice.remaining,status:invoice.status,invoice}};
  }
  if(body.action==='correct_receipt'){
   attempts.push(body);assert.equal(body.receiptId,receiptId);assert.equal(body.expectedAmount,250);assert.equal(body.expectedRemaining,0);
   if(!correction){correction=body;return {status:503,body:{success:false}};}
   assert.deepEqual(body,correction);return {status:200,body:{success:true,operation_id:body.operationId,invoice_id:body.invoiceId,receipt_id:body.receiptId,amount:body.correctedAmount,remaining:250-body.correctedAmount}};
  }
  if(body.action==='mark_paid'){
   for(const item of body.items){assert.equal(typeof item.expected_remaining,'number');if(!records.some(r=>r.operation_id===item.operation_id))records.push(item);if(item.invoice_id.startsWith('4444'))cardPaid=true;}
   if(failOnce){failOnce=false;return {status:503,body:{success:false,error:'Invoice service unavailable. Please retry.'}};}
   return {status:200,body:{success:true,payments:body.items}};
  }
  assert.equal(body.action,'outstanding');
  const open=(bulk?ids:ids.slice(0,1)).map((id,n)=>row(id,n)).filter(r=>!paidIds().has(r.id));
  const owes=[row('55555555-5555-4555-8555-555555555555',7,{kind:'union',title:'Weekly Union Settlement',payer_name:'Fixture Club',payee_name:'Fixture Union',can_mark_paid:false,status:'unpaid',can_report_payment:reports.length<2,issuer_name:'Fixture Union',payment_report:reports.length>1?{report_id:receiptId,amount:40,note:'Zelle',by_name:'Club Boss',reported_at:'2026-11-18T23:31:00Z'}:null,previous:{player_win_loss:50,rake_generated:900,rakeback_credit:800,net_after_advances:70},calculation:{weekly_collection:{version:1,player_win_loss:-20,rakeback_credit:810,net_before_advances:100,prior_advance_to_union:0,net_after_advances:100},weekly_rake:{rake_generated:950},issued_amount:100}})];
  const settled=(bulk?ids:ids.slice(0,1)).map((id,n)=>row(id,n,{status:'paid',paid:100,remaining:0,can_mark_paid:false,receipts:[{amount:100,reference:'Marked Paid',received_at:'2026-11-18T23:31:00Z',by_name:'kingfish'}]})).filter(r=>paidIds().has(r.id));
  return {status:200,body:{success:true,club:{id:'11111111-1111-4111-8111-111111111111',name:'Fixture Club',is_union:folderUnion},owed_to_club:open,club_owes:owes,recently_paid:settled,totals:{owed_to_club:open.length*100,club_owes:100}}};
 });
 await page.goto(`http://127.0.0.1:${server.address().port}`);
 const click=async text=>{await page.waitForFunction(t=>[...document.querySelectorAll('button,summary')].some(e=>e.textContent.trim().toLowerCase()===t.toLowerCase()&&!e.disabled),{},text);await page.evaluate(t=>[...document.querySelectorAll('button,summary')].findLast(e=>e.textContent.trim().toLowerCase()===t.toLowerCase()&&!e.disabled).click(),text);};
 const text=t=>page.waitForFunction(v=>document.body.textContent.includes(v),{},t);
 const shot=async name=>{if(process.env.MESSENGER_UI_EVIDENCE)await page.screenshot({path:path.join(process.env.MESSENGER_UI_EVIDENCE,name+'.png'),fullPage:true});};
 await page.setViewport({width:360,height:800});await page.evaluate(()=>window.showFixture('payments'));
 await text('Owed To Fixture Club');await text('Fixture Club Owes');await text('Downline Agent 0 Owes Fixture Club');await text('Awaiting Fixture Union To Mark This Paid');await text('Due Wed Nov 18, 2:00 AM CST');await text('Week Mon Nov 9 To Sun Nov 15, 2026');
 assert.equal(await page.$$eval('[data-invoice-action="mark-paid"]',items=>items.length),1,'The payer row offers no Mark As Paid button');
 await click('Refresh');await page.waitForFunction(()=>/Updated/.test(document.querySelector('[data-invoices-refreshed]')?.textContent||''));
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=360),'Outstanding invoices overflow a 360px phone');
 await click('I Sent This Payment');const sent=await page.$$('form[aria-label="I Sent This Payment"] input');await sent[0].click({count:3});await sent[0].type('40');await sent[1].type('Zelle');
 await click('Tell Them 40.00 Chips Was Sent');await text('Connection Problem');await click('Tell Them 40.00 Chips Was Sent');await text('Club Boss Reported 40.00 Chips Sent');
 assert.equal(reports[0].operationId,reports[1].operationId,'A retried report is the same report');assert.equal(reports[1].amount,40);await text('The Balance Stays Open Until Fixture Union Confirms It.');
 await click('Compared With The Week Before');await text('Lost 20.00');await text('Won 50.00');
 assert.equal(await page.$eval('[data-invoice-action="club-data"]',a=>a.getAttribute('href')),'/hub/club-arena/clubs/11111111-1111-4111-8111-111111111111/data?dataStart=2026-11-09&dataEnd=2026-11-15');
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=360),'Payment report or comparison overflows a 360px phone');
 await shot('invoices-mobile');
 await click('Mark As Paid');failOnce=true;await click('Confirm 100.00 Chips Received From Downline Agent 0');await text('Connection Problem');
 assert.equal(records.length,1);await click('Confirm 100.00 Chips Received From Downline Agent 0');await text('Invoice TEST-0 Marked Paid.');
 assert.equal(records.length,1,'Unknown outcome retry must reuse the same operation');assert.equal(records[0].expected_remaining,100);
 await click('Recently Paid (1)');await text('kingfish Confirmed 100.00 Chips Received');
 bulk=true;records=[];await page.evaluate(()=>window.showFixture('payments',1));await click('Mark All Paid (2)');await click('Confirm 2 Invoices Received · 200.00 Chips');await text('2 Invoices Marked Paid.');assert.equal(records.length,2);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=360),'Outstanding invoices overflow after marking paid');
 await page.evaluate(()=>window.showFixture('card'));await text('Fixture Club Owes Fixture Union');await text('250.00');await click('Mark As Paid');await click('Confirm 250.00 Chips Received From Fixture Club');await text('kingfish Confirmed 250.00 Chips Received');await text('Fixture Club Paid Fixture Union');
 await text('Nothing Owed');
 await page.click('[data-receipt-details] summary');await text('Reference: A-72');await click('Correct Receipt');
 const fields=await page.$$('form[aria-label="Correct Receipt"] input');await fields[0].click({count:3});await fields[0].type('100');await fields[1].type('Duplicate entry');
 await text('Remaining After Correction: 150.00 Chips');await click('Confirm Correction');await text('Correction Unconfirmed');await click('Retry Correction');
 await text("You're Owed 150.00 Chips");await text('Corrected To 100.00 Chips');await text('Duplicate entry');assert.equal(attempts.length,2);
 await click('Undo Payment');assert.equal(await page.$eval('form[aria-label="Correct Receipt"] input',input=>input.value),'0');await text('Confirm Undo');await shot('undo-mobile');await click('Cancel');
 viewerSide='payer';await page.evaluate(()=>window.showFixture('card',2));await text('You Owe 150.00 Chips');
 assert.equal(await page.$$eval('button',items=>items.filter(button=>['Undo Payment','Correct Receipt','Mark As Paid'].includes(button.textContent.trim())).length),0);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=360),'Invoice card overflows a 360px phone');
 await page.evaluate(()=>window.showFixture('board'));await text('FIX-2 · 20.00 · Unpaid');await text('Club Boss Reported 20.00 Chips Sent');await text('Agents Owe 1,234.50 On 3 Bills · 1 Overdue');await text('24 Agent Statements Sent');await text('No Union Invoice For This Week');
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=360),'The owner week overflows a 360px phone');await shot('owner-week-mobile');
 folderUnion=true;await page.evaluate(()=>window.showFixture('folder'));await text('FIX-2 · 20.00 · Unpaid');await shot('folder-board-mobile');await click('Outstanding');await click('How This Was Calculated');await shot('folder-outstanding-mobile');await click('Weekly');await text('Worth A Look (2)');await text('Not Sent');await shot('weekly-mobile');
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=360),'The weekly view overflows a 360px phone');
 assert.equal(await page.$eval('[data-delivery]',e=>e.dataset.delivery),'not_sent','A statement nobody was sent is first');
 await click('Send');assert.equal(weekly.filter(b=>b.action==='resend').length,0,'One tap never sends');await click('Confirm Send To Downline Agent 1');
 await page.waitForFunction(()=>document.querySelector('[data-send-again="statement:11111111-1111-4111-8111-111111111111:agent-1"]')?.textContent==='Send');
 assert.deepEqual(weekly.find(b=>b.action==='resend'),{action:'resend',kind:'statement',clubId:'11111111-1111-4111-8111-111111111111',agentId:'agent-1',periodEnd:'2026-12-28T08:00:00Z'});
 await page.click('[data-delivery-filter="opened"]');assert.equal(await page.$$eval('[data-delivery]',items=>items.every(e=>e.dataset.delivery==='opened')&&items.length),2);await page.click('[data-delivery-filter="opened"]');
 await page.click('[data-reminder-switch]');await page.waitForFunction(()=>document.querySelector('[data-reminder-switch]').textContent==='Off');
 await page.click('[data-week-nav="earlier"]');await page.waitForFunction(()=>!document.querySelector('[data-week-nav="earlier"]').disabled);assert.equal(weekly.filter(b=>b.action==='week_book').at(-1).periodEnd,'2026-12-21T20:00:00.000Z');
 await page.evaluate(()=>window.showFixture('agent-statement'));await text('Everyone Under Sub Agent One (300)');assert.deepEqual(branches,[null],'A statement opens without its downline');
 await click('Compared With The Week Before');await shot('statement-mobile');await click('Everyone Under Sub Agent One (300)');await text('Downline Player 299');assert.deepEqual(branches,[null,'88888888-8888-4888-8888-888888888888']);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=360),'A big statement overflows a 360px phone');
 const opened=new Promise(resolve=>browser.once('targetcreated',resolve));await click('Print / Save PDF');const printed=await (await opened).page();
 await printed.waitForFunction(()=>document.body.textContent.includes('Everyone In Your Downline'));assert.equal(await printed.evaluate(()=>document.body.textContent.includes('Earlier Week')),false,'Only the document prints');
 await printed.waitForFunction(()=>typeof document.querySelector('button').onclick==='function');await printed.evaluate(()=>{window.print=()=>{window.printedOnce=true;};document.querySelector('button').click();});assert.equal(await printed.evaluate(()=>window.printedOnce),true,'The Print button prints');
 if(process.env.MESSENGER_UI_EVIDENCE)await printed.screenshot({path:path.join(process.env.MESSENGER_UI_EVIDENCE,'statement-document.png')});await printed.close();
 await page.evaluate(()=>window.showFixture('statements'));await click('Delete for me');await click('Delete for me');await page.waitForFunction(()=>document.body.textContent.includes('No Saved Statements'));
 await page.evaluate(()=>window.showFixture('statements',1));await page.waitForFunction(()=>document.body.textContent.includes('No Saved Statements'));
 await page.evaluate(()=>window.showFixture('payment-status'));await page.waitForFunction(()=>document.body.textContent.includes('Disputed'));statusVariant='cancelled';await page.evaluate(()=>window.showFixture('payment-status',1));await page.waitForFunction(()=>document.body.textContent.includes('Cancelled'));
 await page.evaluate(()=>window.showFixture('large'));await page.waitForFunction(()=>document.body.textContent.includes('511,435.72'));assert(await page.evaluate(()=>document.documentElement.scrollWidth<=375),'Large club totals overflow mobile statement');assert(await page.$$eval('dd',items=>items.every(e=>e.scrollWidth<=e.clientWidth)), 'Large figures must fit their own value cells');
 await page.evaluate(()=>window.showFixture('designs'));await page.waitForFunction(()=>document.querySelectorAll('[data-document-design]').length===3);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=375),'Mobile statements overflow');
 assert(await page.$$eval('[data-document-design]', cards=>cards.every(card=>['Players Lost','Cash Rake','Tournament Rake','Total Rake','Rakeback Credit','After Rakeback, Before Advances · Club To Union','Invoice Balance · Club To Union'].every(label=>card.textContent.includes(label)))),'Every club design must show the complete weekly figures');
 await page.select('[aria-label="Statement Recipient"]','agent');await page.waitForFunction(()=>document.body.textContent.includes('You and your downline'));
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=375),'Agent design overflows');
 await page.select('[aria-label="Statement Recipient"]','club');await page.waitForFunction(()=>document.body.textContent.includes('Players Lost'));
 if(process.env.MESSENGER_UI_EVIDENCE)await page.screenshot({path:path.join(process.env.MESSENGER_UI_EVIDENCE,'statement-options-mobile.png'),fullPage:true});
 await page.setViewport({width:1440,height:1000});
 if(process.env.MESSENGER_UI_EVIDENCE)await page.screenshot({path:path.join(process.env.MESSENGER_UI_EVIDENCE,'statement-options-desktop.png'),fullPage:true});
 await click('Invoices');assert.equal(await page.$$eval('[data-document-design]',items=>items.length),3);
 if(process.env.MESSENGER_UI_EVIDENCE)await page.screenshot({path:path.join(process.env.MESSENGER_UI_EVIDENCE,'invoice-options-desktop.png'),fullPage:true});
 await page.setViewport({width:375,height:812});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=375),'Mobile invoices overflow');
 if(process.env.MESSENGER_UI_EVIDENCE)await page.screenshot({path:path.join(process.env.MESSENGER_UI_EVIDENCE,'invoice-options-mobile.png'),fullPage:true});
 assert.deepEqual(errors,[]);console.log('Real browser components passed: outstanding invoices, two-tap mark paid, unknown-outcome retry, invoice card, saved deletion/reopen, all six mobile/desktop designs.');
}finally{if(browser)await browser.close();if(server)await new Promise(resolve=>server.close(resolve));rmSync(scratch,{recursive:true,force:true});}
