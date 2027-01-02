// Manual production smoke test. No service key, session files in artifacts,
// screenshots, console capture, or external destination supplied by dispatch.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright';
import {
  AUTH_ORIGIN, pendingWalkthroughRequest, assertHomeGamesQaUser, HOME_GAMES_QA_GROUP_NAME, SITE_ORIGIN, isWalkthrough,
} from '../ci/home-games-qa-identity.mjs';

const steps = [];
let stage = 'validate walkthrough identities';
let browser;
try {
  assert.ok(isWalkthrough(process.env));
  const sessions = JSON.parse(readFileSync(join(process.env.RUNNER_TEMP, 'home-games-sessions.json'), 'utf8'));
  assert.match(sessions.groupId, /^[a-f0-9-]{36}$/i);
  for (const role of ['host', 'player']) assertHomeGamesQaUser(sessions[role].user, role);
  assert.notEqual(sessions.host.user.id, sessions.player.user.id);
  const room = SITE_ORIGIN + '/hub/commander/home-games/' + sessions.groupId;
  stage = 'open browser';
  browser = await chromium.launch({channel:'chrome'});
  for (const role of ['host','player']) {
    const context = await browser.newContext({
      viewport:{width:role === 'host' ? 390 : 320,height:844},
      storageState:{cookies:[],origins:[{origin:SITE_ORIGIN,localStorage:[
        {name:'smarter-poker-auth',value:JSON.stringify(sessions[role])},
      ]}]},
    });
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    async function check(name, action) {
      stage = role + ' ' + name;
      await action();
      assert.equal(new URL(page.url()).origin,SITE_ORIGIN);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1));
      steps.push({name:stage,ok:true});
    }
    const control = page.locator(role === 'host' ? '[aria-label="Manage Home Game"]' : '[aria-label="Message Host"]');
    await check('private room', async()=>{
      await page.goto(room,{waitUntil:'domcontentloaded'});
      await page.locator('h1').filter({hasText:HOME_GAMES_QA_GROUP_NAME}).first().waitFor();
      await control.first().waitFor();
      assert.ok(await control.first().isEnabled());
    });
    await check('reload', async()=>{
      await page.reload({waitUntil:'domcontentloaded'});
      await control.first().waitFor();
    });
    const capacity = page.locator('#hg-setting-capacity');
    if (role === 'host') {
      await check('open management',async()=>{
        await control.first().click();
        await page.waitForURL(room+'/manage**');
      });
      await check('settings',async()=>{
        await page.goto(room+'/manage?tab=settings',{waitUntil:'domcontentloaded'});
        await capacity.waitFor();
      });
      await check('automatic schedule clock review and discard',async()=>{
        // Stage a mismatch only in the isolated host form. Never enable
        // recurring games or save a change to the production fixture.
        const zone=page.locator('#hg-setting-zone');
        const original=await zone.inputValue();
        const calendar=page.locator('#hg-setting-automatic');
        const confirm=page.locator('#hg-confirm-room-clock');
        const save=page.locator('#hg-review button[type="submit"]');
        assert.equal(await calendar.isChecked(),false);
        await zone.fill('America/New_York');
        await page.locator('#hg-setting-frequency').selectOption('weekly');
        await page.locator('#hg-setting-days').fill('Friday');
        await page.locator('#hg-setting-time').fill('19:00');
        await page.locator('summary').filter({hasText:/Automatic Scheduling/i}).click();
        await calendar.check();
        await confirm.waitFor();
        assert.ok(await save.isDisabled());
        await confirm.check();
        assert.ok(await save.isEnabled());
        await page.locator('#hg-setting-days').fill('Thursday');
        assert.ok(await save.isDisabled());
        await page.locator('#hg-use-area-zone').click();
        assert.equal(await zone.inputValue(),'America/Chicago');
        assert.equal(await confirm.count(),0);
        await page.getByRole('button',{name:/^Discard Edits$/i}).click();
        assert.equal(await zone.inputValue(),original);
        assert.equal(await calendar.isChecked(),false);
        assert.ok(await save.isDisabled());
      });
      await check('paste an ad into a new listing without saving it',async()=>{
        // Fills the real form on this device only. Any request that would create
        // or change a group is refused here and fails the check.
        const writes=[];
        await page.route(url=>/\/api\/.*(?:home|group)/.test(url.pathname),route=>{
          if(route.request().method()==='GET') return route.continue();
          writes.push(route.request().method());
          return route.abort();
        });
        await page.goto(SITE_ORIGIN+'/hub/commander/home-games/create',{waitUntil:'domcontentloaded'});
        await page.getByText(/^Drafts Save On This Device/i).waitFor();
        await page.getByRole('button',{name:/^Paste Your Ad Or Import A File$/i}).click();
        const ad=page.getByLabel('Paste Your Ad');
        await ad.fill('Every Sunday at 8 PM $2/$4 PLO 8-max. Call 312-555-0142.');
        await page.getByRole('button',{name:/^Review Details$/i}).click();
        await page.getByText(/^Left Out Of Your Listing/i).waitFor();
        await page.getByRole('checkbox',{name:/Player Limit.*8/i}).waitFor();
        await page.getByRole('button',{name:/^Use Selected Settings$/i}).click();
        await page.getByText(/^Applied To Setup/i).waitFor();
        const draft=await page.evaluate(()=>Object.keys(localStorage)
          .filter(key=>key.startsWith('home-game-setup:')).map(key=>localStorage.getItem(key)).join());
        assert.match(draft,/"max_players":8/);
        assert.match(draft,/"game_type":"plo"/);
        assert.doesNotMatch(draft,/555-0142/);
        await page.getByRole('button',{name:/^Undo Import$/i}).click();
        // The link a listing's owner follows brings that night along. A saved draft would win,
        // so both copies are kept out of the way, and one typed letter writes the new one here only.
        await page.route(/\/rpc\/hg_setup_draft_/,route=>route.fulfill({status:200,contentType:'application/json',body:'null'}));
        await page.evaluate(()=>Object.keys(localStorage).filter(key=>key.startsWith('home-game-setup:')).forEach(key=>localStorage.removeItem(key)));
        await page.goto(SITE_ORIGIN+'/hub/commander/home-games/create?from=listing&name=Journey+Check+Night&city=Oak+Lawn&state=IL&days=friday&time=19.00',{waitUntil:'domcontentloaded'});
        const name=page.getByPlaceholder('Friday Night Poker Club');
        await name.waitFor();
        assert.equal(await name.inputValue(),'Journey Check Night');
        await name.fill('Journey Check Nights');
        await page.waitForFunction(()=>Object.keys(localStorage).some(key=>key.startsWith('home-game-setup:')&&localStorage.getItem(key).includes('Journey Check Nights')));
        const brought=await page.evaluate(()=>Object.keys(localStorage)
          .filter(key=>key.startsWith('home-game-setup:')).map(key=>localStorage.getItem(key)).join());
        for (const part of [/"city":"Oak Lawn"/,/"state":"IL"/,/"schedule_days":\["friday"\]/,/"start_time":"19:00"/]) assert.match(brought,part);
        await page.evaluate(()=>Object.keys(localStorage).filter(key=>key.startsWith('home-game-setup:')).forEach(key=>localStorage.removeItem(key)));
        assert.deepEqual(writes,[]);
        await page.unrouteAll({behavior:'ignoreErrors'});
      });
    } else {
      // Only an explicit private walkthrough can write a message. Obtain
      // the thread from the actual room button. Never accept a recipient
      // from a workflow parameter or follow a redirect with a bearer token.
      let conversationId;
      await check('open host conversation',async()=>{
        const pending=page.waitForResponse(r=>r.url()===SITE_ORIGIN+'/api/messenger/start-conversation' &&
          r.request().method()==='POST');
        await control.first().click();
        const response=await pending;
        assert.equal(response.request().postDataJSON().otherUserId,sessions.host.user.id);
        assert.equal(response.status(),200);
        const result=await response.json();
        assert.equal(result.success,true);
        conversationId=result.conversationId;
        assert.match(conversationId,/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i);
        await page.waitForURL(url=>url.pathname==='/hub/messenger' && url.searchParams.get('conversation')===conversationId);
      });
      const messages=async (session,operation,body={})=>{
        const res=await fetch(SITE_ORIGIN+'/api/messenger/'+operation,{
          method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
          headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},
          body:JSON.stringify({conversationId,...body}),
        });
        if(!res.ok) { stage+=' HTTP '+res.status; throw Error(); }
        const result=await res.json();
        assert.equal(result.success,true);
        return result;
      };
      const requestId=randomUUID();
      const content='Home Games QA delivery check '+requestId.slice(0,12);
      let receipt;
      // Use the host's ordinary RLS-scoped view, just like Message
      // Requests. A missing row or unexpected sender stops the test.
      let pendingRequest;
      await check('verify the host request and player thread',async()=>{
        const hostDb=createClient(AUTH_ORIGIN,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{
          auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
          global:{headers:{Authorization:'Bearer '+sessions.host.access_token}},
        });
        const participant=await hostDb.from('social_conversation_participants').select('user_id')
          .eq('user_id',sessions.host.user.id).eq('conversation_id',conversationId).single();
        assert.equal(participant.data?.user_id,sessions.host.user.id);
        const thread=await hostDb.from('social_conversations').select('id,is_group,is_request,request_sender_id')
          .eq('id',conversationId).single();
        pendingRequest=pendingWalkthroughRequest(thread.data,conversationId,sessions.player.user.id);
        const read=await messages(sessions.player,'get-messages');
        assert.ok(Array.isArray(read.messages));
      });
      await check('send one private message',async()=>{
        receipt=await messages(sessions.player,'send-message',{requestId,content,message_type:'text'});
        assert.ok(receipt.msgId);
      });
      if(pendingRequest) await check('host accepts the player request',async()=>{
        const result=await messages(sessions.host,'request-action',{requestId:conversationId,action:'accept'});
        assert.equal(result.action,'accepted');
      });
      await check('host reads the matching player message',async()=>{
        const read=await messages(sessions.host,'get-messages');
        const matches=read.messages.filter(m=>m.text===content && m.sender_id===sessions.player.user.id);
        assert.equal(matches.length,1);
        assert.equal(matches[0].id,receipt.msgId);
      });
      await check('management refused',async()=>{
        assert.equal(await page.locator('[aria-label="Manage Home Game"]').count(),0);
        await page.goto(room+'/manage?tab=settings',{waitUntil:'domcontentloaded'});
        await page.getByText(/You Do Not Manage This Game/i).first().waitFor();
        assert.equal(await capacity.count(),0);
      });
    }
    await context.close();
  }
} catch {
  steps.push({name:stage,ok:false});
  process.exitCode=1;
} finally {
  await browser?.close();
  console.log(JSON.stringify(steps));
  if (isWalkthrough(process.env)) writeFileSync(join(process.env.RUNNER_TEMP,'home-games-live','browser.json'),JSON.stringify({steps}));
}
