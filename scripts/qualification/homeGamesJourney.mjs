// Manual production smoke test. No service key, session files in artifacts,
// screenshots, console capture, or external destination supplied by dispatch.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import {
  assertHomeGamesQaUser, HOME_GAMES_QA_GROUP_NAME, SITE_ORIGIN, isWalkthrough,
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
    } else {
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
