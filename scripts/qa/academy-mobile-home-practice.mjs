import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

async function checkDiagram(region, boardSize, opponentShown = false) {
  const table = region.locator('[data-arena-table]');
  await table.waitFor();
  await table.scrollIntoViewIfNeeded();
  const sections = [['hero-cards', 2], ['board', boardSize], ['villain-cards', opponentShown ? 2 : 0]];
  const result = {};
  for (const [area, count] of sections) {
    const cards = table.locator(`[data-arena-${area}] [data-arena-card]`);
    if (count) await cards.nth(count - 1).waitFor();
    assert.equal(await cards.count(), count, area);
    result[area] = await cards.evaluateAll(async nodes => {
      const values = [];
      for (const node of nodes) {
        const image = node.querySelector('img');
        if (!image) throw new Error('Missing Arena card image: ' + node.dataset.arenaCard);
        await image.decode();
        if (!image.currentSrc.includes('/hub/club-arena/cards/4color/') || !image.naturalWidth) {
          throw new Error('Expected Arena four-color card for ' + node.dataset.arenaCard);
        }
        const card = node.getBoundingClientRect();
        const frame = node.closest('[data-arena-table]').getBoundingClientRect();
        if (card.left < frame.left - 1 || card.right > frame.right + 1) throw new Error('Card outside frame');
        values.push(node.dataset.arenaCard);
      }
      return values;
    });
  }
  const values = Object.values(result).flat();
  assert.equal(new Set(values).size, values.length);
  return result;
}

async function completeDuel(page, floor) {
  const duel = page.locator('section[aria-labelledby="friend-duel-h"]');
  if (floor) await duel.getByRole('button', { name: 'Floor Ruling Mode' }).tap();
  for (let round = 1; round <= 5; round++) {
    if (floor) {
      assert.equal(await duel.locator('[data-arena-table]').count(), 0);
      await duel.getByRole('group', { name: 'Floor Ruling Answers' }).getByRole('button').first().tap();
    } else {
      await checkDiagram(duel, 5, true);
      await duel.getByRole('button', { name: 'Hero Wins', exact: true }).tap();
    }
    await duel.getByRole('button', { name: round === 5 ? 'See Final Score' : floor ? 'Next Ruling' : 'Next Hand' }).tap();
  }
  await duel.getByRole('heading', { name: /^You Scored \d\/5/i }).waitFor();
}

export async function auditAcademyHomePractice({ page, baseURL, report, saveEvidence }) {
  const results = report.homePractice = { daily: [], duelRounds: 0, introQuestions: 0 };
  assert.ok(await page.evaluate(() => navigator.maxTouchPoints > 0));
  const midnight = new Date().setUTCHours(0, 0, 0, 0);
  for (let offset = 0; offset < 14; offset++) {
    const date = new Date(midnight + (offset + 0.5) * 86400000);
    if (offset) await page.clock.setFixedTime(date);
    await page.goto(baseURL + '/hub/poker-academy', {waitUntil: 'domcontentloaded', timeout: 60000});
    await page.getByRole('navigation', { name: 'Poker Academy', exact: true }).getByRole('link', { name: 'Practice', exact: true }).tap();
    if (offset === 0) {
      const intro = page.getByRole('region', { name: 'Test Your Poker Instinct' });
      assert.equal(await intro.locator('[data-arena-table]').count(), 0);
      await intro.getByRole('button', {name:'Call 15'}).tap();
      assert.match(await intro.getByRole('status').innerText(), /85 chips/i);
      await intro.getByRole('button', {name:'Try The Other Question'}).tap();
      const cards = await checkDiagram(intro, 5, true);
      assert.deepEqual(cards['hero-cards'], ['Ah','Kd']);
      assert.deepEqual(cards['villain-cards'], ['As','Js']);
      assert.deepEqual(cards.board, ['Ac','8d','8s','4c','2h']);
      await intro.getByRole('button', {name:'My King Wins'}).tap();
      await intro.getByRole('status').filter({hasText: /kicker/i}).waitFor();
      results.introQuestions = 2;
      await page.getByRole('button', {name:'5-Hand Friend Duel'}).tap();
      await completeDuel(page, false);
      await completeDuel(page, true);
      results.duelRounds = 10;
      await page.getByRole('button', {name:'Close Friend Duel'}).tap();
    }
    const daily = page.locator('section[aria-labelledby="daily-hand-card-heading"]');
    const dateKey = date.toISOString().slice(0,10);
    await daily.getByText(new RegExp(dateKey + ' UTC')).waitFor();
    const title = await daily.locator('#daily-hand-card-heading').innerText();
    const boards = [];
    for (let street = 0; street < 3; street++) {
      const label = await daily.getByRole('button', {name:new RegExp('^Street ' + (street+1) + ':')}).innerText();
      const boardSize = /preflop/i.test(label) ? 0 : /flop/i.test(label) ? 3 : /turn/i.test(label) ? 4 : 5;
      boards.push((await checkDiagram(daily, boardSize)).board);
      await daily.getByRole('group', {name:'Daily Hand Answers'}).getByRole('button').first().tap();
      if (street < 2) await daily.getByRole('button', {name:/^Continue To/i}).tap();
    }
    await daily.getByLabel(/Result grid \d of 3/i).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    results.daily.push({dateKey, title, boards, clock: offset ? 'simulated UTC date' : 'current UTC date'});
    await saveEvidence?.();
  }
  assert.equal(new Set(results.daily.map(d => d.title)).size, 14);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [baseURL, output, channel] = process.argv.slice(2);
  assert.ok(baseURL && output, 'Pass the deployment URL and report path');
  const browser = await chromium.launch(channel ? {channel} : {});
  const page = await browser.newPage({viewport:{width:360,height:780},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  const report = {baseURL, status:'running'};
  const saveEvidence = () => writeFile(output, JSON.stringify(report, null, 2));
  try {
    await auditAcademyHomePractice({page,baseURL,report,saveEvidence});
    report.status = 'passed';
  } catch (error) {
    report.status = 'failed';
    report.error = error.message;
    throw error;
  } finally {
    await saveEvidence();
    await browser.close();
  }
}
